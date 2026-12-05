'use strict';

const { createHash } = require('node:crypto');

// Share source data across route caches, scheduled jobs and prediction callers.
function ttlFor(path, params) {
  // Keep in-play data short-lived, but let jobs and readers share one update.
  if (path === '/fixtures') return params.live ? 15 : params.id ? 30 : params.league ? 300 : 60;
  return {
    '/fixtures/events': 15, '/fixtures/statistics': 30,
    '/fixtures/lineups': 300, '/fixtures/headtohead': 86400,
    '/teams/statistics': 3600, '/odds': 300, '/standings': 3600, '/leagues': 3600,
  }[path] ?? null;
}

function createProviderCache(client, cache) {
  const pending = new Map();
  let counters = {};
  const count = (path, field) => {
    const row = counters[path] ||= { hits: 0, shared: 0, outbound: 0, errors: 0 };
    row[field]++;
  };
  const cacheKey = (path, params) => {
    const identity = [path, Object.entries(params).sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => [name, String(value)])];
    return 'provider:v1:' + createHash('sha256').update(JSON.stringify(identity)).digest('hex');
  };

  function fixtureTtl(fixture) {
    const status = fixture?.fixture?.status?.short;
    const kickoff = Date.parse(fixture?.fixture?.date);
    if (['NS', 'TBD'].includes(status) && Number.isFinite(kickoff) && kickoff > Date.now()) {
      return Math.max(1, Math.min(300, Math.floor((kickoff - Date.now()) / 1000)));
    }
    return 30;
  }

  async function seedFixtures(path, data) {
    if (path !== '/fixtures' || !Array.isArray(data?.response)) return;
    await Promise.all(data.response.filter(f => {
      const kickoff = Date.parse(f?.fixture?.date);
      return Number.isInteger(f?.fixture?.id) && (data.response.length === 1 ||
        (kickoff >= Date.now() - 3 * 3600000 && kickoff < Date.now() + 7 * 86400000));
    }).map(async fixture => {
      try {
        await cache.setex(cacheKey('/fixtures', { id: fixture.fixture.id }), fixtureTtl(fixture),
          JSON.stringify({ ...data, results: 1, response: [fixture] }));
      } catch { /* Source caching remains best effort. */ }
    }));
  }

  async function get(path, config = {}) {
    const params = Object.fromEntries(Object.entries(config.params || {})
      .filter(([, value]) => value !== undefined && value !== null)
      .sort(([a], [b]) => a.localeCompare(b)));
    const ttl = ttlFor(path, params);
    if (ttl === null) return client.get(path, config);
    const key = cacheKey(path, params);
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
        await seedFixtures(path, data);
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
