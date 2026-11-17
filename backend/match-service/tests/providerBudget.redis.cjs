'use strict';
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const Redis = require('ioredis');
const { createProviderBudget } = require('../src/services/providerBudget');
const { createProviderCache } = require('../src/services/providerCache');
const redis = new Redis({ host: process.env.REDIS_HOST || '127.0.0.1', port: Number(process.env.REDIS_PORT || 6379), maxRetriesPerRequest: 1 });
const identity = 'lab-budget-' + randomUUID();
const key = 'provider:budget:24h:' + createHash('sha256').update(identity).digest('hex');
const wrapper = { evalStrict: (...args) => redis.eval(...args) };
(async () => {
  await redis.ping();
  const options = { limit: 7, apiKey: identity, logger: { warn() {} } };
  const replicas = [createProviderBudget(wrapper, options), createProviderBudget(wrapper, options)];
  const results = await Promise.allSettled(Array.from({ length: 40 }, (_, i) => replicas[i % 2]()));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 7);
  assert(results.filter(result => result.status === 'rejected').every(result => result.reason.status === 429));
  assert.equal(await redis.zcard(key), 7);
  assert((await redis.ttl(key)) > 86400);
  // A new process shares the same durable allowance.
  await assert.rejects(createProviderBudget(wrapper, options)(), error => error.status === 429);
  // Sliding expiry drops old entries without a burst at midnight.
  await redis.zadd(key, Date.now() - 86400001, 'old-test-entry');
  await assert.rejects(replicas[0](), error => error.status === 429);
  assert.equal(await redis.zcard(key), 7);
  // Cache hits still work while spending is denied.
  let outbound = 0;
  const client = { get: async () => { outbound++; await replicas[0](); return { data: {} }; } };
  const cache = createProviderCache(client, { get: async () => JSON.stringify({ response: ['cached'] }) });
  assert.deepEqual((await cache.get('/teams/statistics', { params: { team: 1 } })).data.response, ['cached']);
  assert.equal(outbound, 0);
  console.log('PASS: real Redis atomic multi-replica budget, restart persistence, 24h expiry and zero-cost cache hits');
})().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(async () => {
  await redis.del(key); await redis.quit();
});
