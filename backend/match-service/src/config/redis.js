const Redis = require('ioredis');
const logger = require('../utils/logger');
const { resolveRedisPassword, isRedisAuthError } = require('./redisAuth');

const redis = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT, 10) || 6379,
  // Plain string (never a URL), from REDIS_PASSWORD_FILE or REDIS_PASSWORD.
  password: resolveRedisPassword(),
  // Exponential backoff: wait up to 3s between retries
  retryStrategy: (times) => Math.min(times * 100, 3000),
  maxRetriesPerRequest: 3,
  enableOfflineQueue: false, // fail fast if Redis is down
});

let isRedisConnected = false;
// A rejected credential is a configuration error, not an outage: it must be
// loud and must stop startup instead of quietly running on the in-memory cache.
let redisAuthFailed = false;
const AUTH_FAILURE_MESSAGE = 'Redis authentication failed - check REDIS_PASSWORD_FILE / REDIS_PASSWORD';

redis.on('connect', () => {
  isRedisConnected = true;
  logger.info('Redis connected');
});
redis.on('ready', () => {
  isRedisConnected = true;
  redisAuthFailed = false;
  logger.info('Redis ready');
});
redis.on('error', (err) => {
  isRedisConnected = false;
  if (isRedisAuthError(err)) {
    redisAuthFailed = true;
    logger.error(AUTH_FAILURE_MESSAGE, { error: err.message });
  } else {
    logger.error('Redis error', { error: err.message });
  }
});
redis.on('close', () => {
  isRedisConnected = false;
  logger.warn('Redis connection closed');
});

// ── In-memory fallback ───────────────────────────────────────────────────────
// Keeps the service serving while Redis is unreachable. Bounded and LRU-evicting:
// expiry was previously only checked on read, so keys written and never read
// again accumulated for the lifetime of the process.
//
// Each entry is one API-Football response (a few KB), so this caps the fallback
// at roughly a few tens of MB. It is per-process, meaning replicas each hold
// their own copy — acceptable for a cache, and part of why this is a fallback
// rather than the design.
const MAX_FALLBACK_ENTRIES = 1000;
const inMemoryCache = new Map();

function fallbackSet(key, value, ttlSeconds) {
  // Re-inserting moves the key to the end of Map iteration order, which is what
  // makes the eviction below least-recently-used.
  inMemoryCache.delete(key);
  inMemoryCache.set(key, { value, expiry: Date.now() + ttlSeconds * 1000 });

  while (inMemoryCache.size > MAX_FALLBACK_ENTRIES) {
    const oldest = inMemoryCache.keys().next().value;
    inMemoryCache.delete(oldest);
  }
}

function fallbackGet(key) {
  const item = inMemoryCache.get(key);
  if (!item) return null;
  if (item.expiry && Date.now() > item.expiry) {
    inMemoryCache.delete(key);
    return null;
  }
  inMemoryCache.delete(key);
  inMemoryCache.set(key, item);
  return item.value;
}

// enableOfflineQueue is false, so a command issued before the connection
// handshake finishes is rejected outright. Give the handshake (including AUTH) a
// moment to succeed or fail before judging Redis.
const HANDSHAKE_WAIT_MS = 3000;

function settleHandshake(timeoutMs) {
  return new Promise((resolve) => {
    if (redis.status === 'ready') return resolve();
    const done = () => {
      clearTimeout(timer);
      redis.off('ready', done);
      redis.off('error', done);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    redis.on('ready', done);
    redis.on('error', done);
  });
}

const wrapper = {
  // Spending limits must never fall back to per-process memory.
  async evalStrict(...args) {
    if (!isRedisConnected) await settleHandshake(HANDSHAKE_WAIT_MS);
    if (!isRedisConnected || redisAuthFailed) throw new Error('Usage counter unavailable');
    return redis.eval(...args);
  },
  async ping() {
    if (!isRedisConnected) {
      await settleHandshake(HANDSHAKE_WAIT_MS);
      if (redisAuthFailed) throw new Error(AUTH_FAILURE_MESSAGE);
      try {
        await redis.ping();
      } catch (err) {
        if (isRedisAuthError(err)) throw new Error(AUTH_FAILURE_MESSAGE);
        logger.warn('Redis ping failed, using in-memory fallback', { error: err.message });
      }
    }
    return 'PONG';
  },

  async get(key) {
    if (isRedisConnected) {
      try {
        return await redis.get(key);
      } catch (err) {
        logger.error('Redis GET error', { error: err.message, key });
      }
    }
    return fallbackGet(key);
  },

  async setex(key, ttl, value) {
    if (isRedisConnected) {
      try {
        return await redis.setex(key, ttl, value);
      } catch (err) {
        logger.error('Redis SETEX error', { error: err.message, key });
      }
    }
    fallbackSet(key, value, ttl);
    return 'OK';
  },

  on(event, handler) {
    redis.on(event, handler);
  },
};

module.exports = wrapper;
