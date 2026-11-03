jest.mock('../src/config/database', () => { const pool = { query: jest.fn() }; return { pool, sessionPool: pool }; });
const { pool } = require('../src/config/database');
const jwt = require('jsonwebtoken');
const express = require('express');
const router = require('../src/routes/sessionStatusRoutes');
const { activeForClaims } = require('../src/models/sessionModel');
const { randomBytes, randomUUID } = require('crypto');

let server, base;
const sid = randomUUID();
const secret = randomBytes(32).toString('hex');
const originalSecret = process.env.JWT_ACCESS_SECRET;
const originalKey = process.env.INTERNAL_API_KEY;
const internalKey = randomBytes(32).toString('hex');
const token = (claims = {}) => jwt.sign({ id: 7, sid, ...claims }, secret, { expiresIn: '15m' });
const check = async tokens => {
  const response = await fetch(`${base}/internal/session-status`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Internal-Api-Key': internalKey }, body: JSON.stringify({ tokens }),
  });
  return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') };
};

beforeAll(async () => {
  process.env.JWT_ACCESS_SECRET = secret;
  process.env.INTERNAL_API_KEY = internalKey;
  const app = express();
  app.use('/internal', router);
  server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
  if (originalSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
  else process.env.JWT_ACCESS_SECRET = originalSecret;
  if (originalKey === undefined) delete process.env.INTERNAL_API_KEY;
  else process.env.INTERNAL_API_KEY = originalKey;
});
beforeEach(() => { pool.query.mockReset(); });

test('valid signed tokens are checked in one ownership-bound query', async () => {
  pool.query.mockResolvedValue({ rows: [{ id: sid, user_id: 7, plan: 'free' }] });
  const result = await check([token(), token({ id: 8 })]);
  expect(result).toEqual({ status: 200, body: { active: [true, false], plans: ['free', null] }, cache: 'no-store' });
  expect(pool.query).toHaveBeenCalledTimes(1);
  const [sql, args] = pool.query.mock.calls[0];
  expect(sql).toMatch(/JOIN users/);
  expect(sql).toMatch(/requested.user_id=s.user_id/);
  expect(sql).toMatch(/s.revoked=FALSE AND s.expires_at>NOW\(\)/);
  expect(args).toEqual([[sid, sid], [7, 8]]);
});

test.each(['revoked', 'expired session', 'deleted user'])('%s is denied', async () => {
  pool.query.mockResolvedValue({ rows: [] });
  expect((await check([token()])).body).toEqual({ active: [false], plans: [null] });
});

test('expired, forged and incomplete tokens never query PostgreSQL', async () => {
  const expired = jwt.sign({ id: 7, sid, exp: 1 }, secret);
  const incomplete = jwt.sign({ id: 7, sid }, secret);
  const missingSid = jwt.sign({ id: 7 }, secret, { expiresIn: '15m' });
  expect((await check([expired, incomplete, missingSid, 'invalid'])).body.active).toEqual([false, false, false, false]);
  expect(pool.query).not.toHaveBeenCalled();
});

test('database failure fails closed with a generic response', async () => {
  pool.query.mockRejectedValue(new Error('synthetic database failure'));
  expect(await check([token()])).toMatchObject({ status: 503, body: { error: 'Session validation unavailable' } });
});

test('batch size and credential shape are bounded', async () => {
  for (const tokens of [[], Array(101).fill('invalid'), [null], ['x'.repeat(4097)]]) {
    expect((await check(tokens)).status).toBe(400);
  }
  expect(pool.query).not.toHaveBeenCalled();
});

test('an empty verified batch avoids a database query', async () => {
  expect(await activeForClaims([])).toEqual([]);
  expect(pool.query).not.toHaveBeenCalled();
});

test('authoritative plans override stale JWT and registration-trial claims', async () => {
  pool.query.mockResolvedValue({ rows: [{ id: sid, user_id: 7, plan: 'free' }] });
  expect((await check([token({ plan: 'vip', trial_ends_at: '2099-01-01' })])).body.plans).toEqual(['free']);
  pool.query.mockResolvedValue({ rows: [{ id: sid, user_id: 7, plan: 'vip' }] });
  expect((await check([token({ plan: 'free' })])).body.plans).toEqual(['vip']);
  const [sql] = pool.query.mock.calls[0];
  expect(sql).toMatch(/u.plan='vip'/);
  expect(sql).toMatch(/status IN \('active','trialing'\)/);
  expect(sql).toMatch(/u.trial_ends_at>NOW\(\)/);
  expect(sql).toMatch(/subscription.current_period_end>NOW\(\)/);
});

test('direct access and spoofed forwarding headers do not replace service credentials', async () => {
  for (const key of [undefined, 'synthetic-wrong-key']) {
    const response = await fetch(`${base}/internal/session-status`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '127.0.0.1',
        ...(key ? { 'X-Internal-Api-Key': key } : {}) }, body: JSON.stringify({ tokens: [token()] }),
    });
    expect(response.status).toBe(401);
  }
  expect(pool.query).not.toHaveBeenCalled();
});

test('missing service configuration fails closed before database access', async () => {
  delete process.env.INTERNAL_API_KEY;
  try { expect((await check([token()])).status).toBe(503); }
  finally { process.env.INTERNAL_API_KEY = internalKey; }
  expect(pool.query).not.toHaveBeenCalled();
});

test('admission bounds active queries and does not release aborted work early', async () => {
  let release;
  pool.query.mockImplementation(() => new Promise(resolve => { release = () => resolve({ rows: [] }); }));
  const controller = new AbortController();
  const first = fetch(`${base}/internal/session-status`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Internal-Api-Key': internalKey },
    body: JSON.stringify({ tokens: [token()] }), signal: controller.signal,
  }).catch(() => null);
  while (pool.query.mock.calls.length < 1) await new Promise(setImmediate);
  // Each held query needs a distinct release function.
  let releaseSecond;
  pool.query.mockImplementation(() => new Promise(resolve => { releaseSecond = () => resolve({ rows: [] }); }));
  const second = check([token()]);
  while (pool.query.mock.calls.length < 2) await new Promise(setImmediate);
  controller.abort(); await first;
  expect((await check([token()])).status).toBe(503);
  expect(pool.query).toHaveBeenCalledTimes(2);
  release(); releaseSecond(); await second;
  pool.query.mockResolvedValue({ rows: [] });
  expect((await check([token()])).status).toBe(200);
});
