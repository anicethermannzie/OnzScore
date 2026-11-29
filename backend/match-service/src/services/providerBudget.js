'use strict';

const { createHash, randomUUID } = require('node:crypto');

// A rolling 24h window also covers provider accounts whose reset is not midnight.
const RESERVE = `
local clock = redis.call('TIME')
local now = clock[1] * 1000 + math.floor(clock[2] / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - 86400000)
local used = redis.call('ZCARD', KEYS[1])
if used >= tonumber(ARGV[1]) then return -1 end
redis.call('ZADD', KEYS[1], now, ARGV[2])
redis.call('EXPIRE', KEYS[1], 86460)
return used + 1
`;

function configuredLimit(env = process.env) {
  const ceiling = env.APP_ENV === 'staging' ? 500 : 6000;
  const value = Number(env.API_FOOTBALL_DAILY_BUDGET ?? ceiling);
  if (!Number.isInteger(value) || value < 1 || value > ceiling) {
    throw new Error(`API_FOOTBALL_DAILY_BUDGET must be between 1 and ${ceiling}`);
  }
  return value;
}

function createProviderBudget(redis, { limit, apiKey, logger }) {
  const identity = createHash('sha256').update(apiKey || 'unconfigured').digest('hex');
  const key = `provider:budget:24h:${identity}`;
  return async function reserve() {
    let used;
    try { used = Number(await redis.evalStrict(RESERVE, 1, key, limit, randomUUID())); }
    catch {
      const error = new Error('Provider usage counter unavailable; cached results remain available');
      error.status = 503;
      throw error;
    }
    if (used < 0) {
      const error = new Error('Provider request budget reached; cached results remain available');
      error.status = 429;
      throw error;
    }
    if (used === Math.floor(limit * 0.8) || used === limit) {
      logger.warn('API-Football rolling request budget', { used, limit });
    }
    return used;
  };
}

module.exports = { configuredLimit, createProviderBudget, RESERVE };
