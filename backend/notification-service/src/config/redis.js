'use strict';

/**
 * Three separate ioredis connections are required:
 *
 *  redis      — general key/value operations (GET, SET, SETEX …)
 *  subscriber — enters subscriber mode; can ONLY run subscribe commands
 *  publisher  — used by internal endpoints to publish events to other services
 *
 * ioredis automatically moves a connection into subscriber mode when
 * .subscribe() is called, which is why we cannot reuse one connection for
 * both pub/sub and normal commands.
 */

const Redis = require('ioredis');
const logger = require('../utils/logger');
const { resolveRedisPassword, isRedisAuthError } = require('./redisAuth');

const BASE_CONFIG = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT, 10) || 6379,
  // Plain string (never a URL), from REDIS_PASSWORD_FILE or REDIS_PASSWORD.
  password: resolveRedisPassword(),
  // Exponential back-off: 100ms → 200ms … capped at 3s
  retryStrategy: (times) => Math.min(times * 100, 3000),
  maxRetriesPerRequest: 3,
  enableOfflineQueue: false,
  lazyConnect: false,
};

function createClient(role) {
  const client = new Redis(BASE_CONFIG);

  client.on('connect', () =>
    logger.info('Redis connection established', { role })
  );
  client.on('ready', () =>
    logger.info('Redis ready', { role })
  );
  client.on('error', (err) =>
    isRedisAuthError(err)
      ? logger.error('Redis authentication failed - check REDIS_PASSWORD_FILE / REDIS_PASSWORD', { role, error: err.message })
      : logger.error('Redis error', { role, error: err.message })
  );
  client.on('close', () =>
    logger.warn('Redis connection closed', { role })
  );
  client.on('reconnecting', (ms) =>
    logger.warn('Redis reconnecting', { role, delayMs: ms })
  );

  return client;
}

const redis      = createClient('client');
const subscriber = createClient('subscriber');
const publisher  = createClient('publisher');

/**
 * Resolve once a client has finished its initial connection handshake.
 *
 * Needed because enableOfflineQueue is false: ioredis auto-connects
 * asynchronously as soon as a client is constructed, but a command issued
 * before that handshake completes is rejected immediately ("Stream isn't
 * writeable") rather than queued. server.js calls redis.ping() right at
 * boot — with nothing awaiting readiness first, that ping almost always lost
 * the race against the TCP handshake to the `redis` container and crashed
 * the service on every cold start.
 */
function waitUntilReady(client) {
  if (client.status === 'ready') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onReady = () => { cleanup(); resolve(); };
    const onError = (err) => { cleanup(); reject(err); };
    function cleanup() {
      client.off('ready', onReady);
      client.off('error', onError);
    }
    client.once('ready', onReady);
    client.once('error', onError);
  });
}

// Explicit lifecycle hook: importing this module retains existing production behavior.
// Tests and other owners can stop all three clients, including reconnect timers.
let shutdownPromise;
function shutdown() {
  if (!shutdownPromise) {
    shutdownPromise = Promise.all([redis, subscriber, publisher].map(async (client) => {
      let timer;
      try {
        if (client.status === 'ready') {
          // A broken connection must not make teardown wait indefinitely for QUIT.
          await Promise.race([
            Promise.resolve().then(() => client.quit()),
            new Promise(resolve => { timer = setTimeout(resolve, 1000); }),
          ]);
        }
      } catch {
        // Always stop reconnecting even if QUIT is rejected or unavailable.
      } finally {
        clearTimeout(timer);
        client.disconnect();
      }
    })).then(() => undefined);
  }
  return shutdownPromise;
}

module.exports = { redis, subscriber, publisher, waitUntilReady, shutdown };
