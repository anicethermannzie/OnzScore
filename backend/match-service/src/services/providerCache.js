'use strict';

const { createHash } = require('node:crypto');

// Share source data across route caches, scheduled jobs and prediction callers.
function ttlFor(path, params) {
  // Do not add another freshness window to scores, fixture state or prices.
  // These reads only share work that is currently in flight.
  if (path === '/fixtures') return params.live || params.id ? 0 : params.league ? 300 : 60;
  return {
    '/fixtures/events': 15, '/fixtures/statistics': 30,
    '/fixtures/lineups': 300, '/fixtures/headtohead': 86400,
    '/teams/statistics': 3600, '/odds': 0, '/standings': 3600, '/leagues': 3600,
  }[path] ?? null;
}

function createProviderCache(client, cache) {
  const pending = new Map();
  let counters = {};
  const count = (path, field) => {
    const row = counters[path] ||= { hits: 0, shared: 0, outbound: 0, errors: 0 };
    row[field]++;
  };

  async function get(path, config = {}) {
    const params = Object.fromEntries(Object.entries(config.params || {})
      .filter(([, value]) => value !== undefined && value !== null)
      .sort(([a], [b]) => a.localeCompare(b)));
    const ttl = ttlFor(path, params);
    if (ttl === null) return client.get(path, config);
    const identity = [path, Object.entries(params).map(([name, value]) => [name, String(value)])];
    const key = 'provider:v1:' + createHash('sha256').update(JSON.stringify(identity)).digest('hex');
    if (pending.has(key)) {
      count(path, 'shared');
      return { data: structuredClone(await pending.get(key)) };
    }
    const load = (async () => {
      if (ttl > 0) {
        try {
          const raw = await cache.get(key);
          if (raw !== null) {
            const data = JSON.parse(raw);
            count(path, 'hits');
            return data;
          }
        } catch { /* Redis failure must not prevent a provider request. */ }
      }
      count(path, 'outbound');
      try {
        const { data } = await client.get(path, config);
        if (data?.errors && Object.keys(data.errors).length) throw new Error('API-Football returned errors');
        if (ttl > 0) {
          try { await cache.setex(key, ttl, JSON.stringify(data)); } catch { /* Fail open. */ }
        }
        return data;
      } catch (error) {
        count(path, 'errors');
        throw error;
      }
    })();
    pending.set(key, load);
    try {
      // Controllers add fields/filter results. Never let one mutate another's copy.
      return { data: structuredClone(await load) };
    } finally { if (pending.get(key) === load) pending.delete(key); }
  }

  return {
    get,
    takeUsage() { const snapshot = counters; counters = {}; return snapshot; },
  };
}

let instance;
module.exports = {
  get(...args) {
    instance ||= createProviderCache(require('../config/apiFootball'), require('../config/redis'));
    return instance.get(...args);
  },
  takeUsage: () => instance?.takeUsage() || {},
  createProviderCache, ttlFor,
};
