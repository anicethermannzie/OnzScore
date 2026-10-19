const http = require('http');
const express = require('express');
const { healthRouter } = require('../src/health');

function listen(options) {
  const app = express();
  app.use(healthRouter({ service: 'test-service', ...options }));
  return new Promise((resolve) => {
    const server = http.createServer(app).listen(0, '127.0.0.1', () => {
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

describe('healthRouter', () => {
  let ctx;
  afterEach(() => new Promise((resolve) => (ctx ? ctx.server.close(resolve) : resolve())));

  test('/health answers without touching any dependency', async () => {
    const pgPool = { query: jest.fn() };
    ctx = await listen({ pgPool });
    const res = await fetch(`${ctx.base}/health`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ status: 'ok', service: 'test-service' });
    expect(pgPool.query).not.toHaveBeenCalled();
  });

  test('/ready is 200 when every dependency answers', async () => {
    ctx = await listen({
      pgPool: { query: jest.fn().mockResolvedValue({ rows: [] }) },
      redis: { ping: jest.fn().mockResolvedValue('PONG') },
    });
    const res = await fetch(`${ctx.base}/ready`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.status).toBe('ready');
    expect(body.checks.postgres.ok).toBe(true);
    expect(body.checks.redis.ok).toBe(true);
  });

  test('/ready is 503 when Postgres fails, and says which check failed', async () => {
    ctx = await listen({
      pgPool: { query: jest.fn().mockRejectedValue(new Error('connection refused')) },
      redis: { ping: jest.fn().mockResolvedValue('PONG') },
    });
    const res = await fetch(`${ctx.base}/ready`);
    const body = await res.json();
    expect(res.status).toBe(503);
    expect(body.status).toBe('not_ready');
    expect(body.checks.postgres).toEqual({ ok: false, error: 'connection refused' });
    expect(body.checks.redis.ok).toBe(true);
  });

  test('/ready is 503 when a dependency hangs past the timeout', async () => {
    ctx = await listen({
      redis: { ping: () => new Promise(() => {}) },
      timeoutMs: 50,
    });
    const res = await fetch(`${ctx.base}/ready`);
    const body = await res.json();
    expect(res.status).toBe(503);
    expect(body.checks.redis.error).toMatch(/timeout/);
  });

  test('/ready is 503 on an unexpected Redis reply', async () => {
    ctx = await listen({ redis: { ping: jest.fn().mockResolvedValue('NOPE') } });
    const res = await fetch(`${ctx.base}/ready`);
    expect(res.status).toBe(503);
  });
});
