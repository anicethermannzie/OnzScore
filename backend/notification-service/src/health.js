/**
 * /health and /ready for the Express services.
 *
 *  /health: the process answers (liveness). Touches nothing external.
 *  /ready:  its dependencies answer (readiness). Used by Docker, the CD
 *           pipeline (automatic rollback when it fails) and external monitoring.
 *
 * Mount BEFORE rate limiting and auth, otherwise Docker's probes get throttled.
 *
 * This file is identical in auth-service, match-service and notification-service
 * (each Docker build context is its own service folder, so it cannot be shared).
 * Keep the three copies in sync.
 */
const express = require('express');

const startedAt = Date.now();

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function healthRouter({ service, pgPool = null, redis = null, timeoutMs = 2000 } = {}) {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service,
      uptime_s: Math.round((Date.now() - startedAt) / 1000),
    });
  });

  router.get('/ready', async (_req, res) => {
    const checks = {};
    let ok = true;

    if (pgPool) {
      const t0 = Date.now();
      try {
        await withTimeout(pgPool.query('SELECT 1'), timeoutMs, 'postgres');
        checks.postgres = { ok: true, ms: Date.now() - t0 };
      } catch (err) {
        ok = false;
        checks.postgres = { ok: false, error: err.message };
      }
    }

    if (redis) {
      const t0 = Date.now();
      try {
        // Compatible with ioredis and with the match-service cache wrapper
        const pong = await withTimeout(redis.ping(), timeoutMs, 'redis');
        if (pong !== 'PONG') throw new Error(`unexpected reply: ${pong}`);
        checks.redis = { ok: true, ms: Date.now() - t0 };
      } catch (err) {
        ok = false;
        checks.redis = { ok: false, error: err.message };
      }
    }

    res.status(ok ? 200 : 503).json({ status: ok ? 'ready' : 'not_ready', service, checks });
  });

  return router;
}

module.exports = { healthRouter };
