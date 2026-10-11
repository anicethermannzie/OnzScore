const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('fs');
const { join } = require('path');
const { Pool } = require('pg');

// Explicit opt-in to a disposable database. Never load application .env files.
if (!process.env.H1_TEST_PG_PORT || !process.env.H1_TEST_PG_PASSWORD) {
  throw new Error('An isolated H1 PostgreSQL fixture is required');
}
const pool = new Pool({ host: '127.0.0.1', port: Number(process.env.H1_TEST_PG_PORT),
  user: 'postgres', password: process.env.H1_TEST_PG_PASSWORD, database: 'matchwise_h1',
  connectionTimeoutMillis: 2000 });
const sessionPool = new Pool({ ...pool.options, password: pool.options.password, max: 2, connectionTimeoutMillis: 250,
  statement_timeout: 750, query_timeout: 1000 });
require.cache[require.resolve('../src/config/database')] = { exports: { pool, sessionPool } };
const sessions = require('../src/models/sessionModel');
let userId;

before(async () => {
  const { rows } = await pool.query('SELECT current_database() AS name');
  assert.equal(rows[0].name, 'matchwise_h1');
  const directory = join(__dirname, '../migrations');
  for (const file of readdirSync(directory).filter(name => name.endsWith('.sql')).sort()) {
    await pool.query(readFileSync(join(directory, file), 'utf8'));
  }
  const result = await pool.query(`INSERT INTO users(username,email,password_hash)
    VALUES ('synthetic','synthetic@example.com','synthetic-unused-hash') RETURNING id`);
  userId = result.rows[0].id;
});
after(async () => { await Promise.all([pool.end(), sessionPool.end()]); });

test('real PostgreSQL session query enforces ownership and existing users', async () => {
  const s = await sessions.create(userId);
  assert.deepEqual(await sessions.activeForClaims([{ sid: s.id, id: userId }]), [{ id: s.id, user_id: userId }]);
  assert.deepEqual(await sessions.activeForClaims([{ sid: s.id, id: userId + 1 }]), []);
});

test('logout revokes the active session in PostgreSQL', async () => {
  const s = await sessions.create(userId);
  await sessions.revoke(s.token);
  assert.deepEqual(await sessions.activeForClaims([{ sid: s.id, id: userId }]), []);
});

test('expired database sessions are rejected independently of JWT expiry', async () => {
  const s = await sessions.create(userId);
  await pool.query("UPDATE auth_sessions SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1", [s.id]);
  assert.deepEqual(await sessions.activeForClaims([{ sid: s.id, id: userId }]), []);
});

test('password-reset revocation removes all sessions for that user', async () => {
  const a = await sessions.create(userId), b = await sessions.create(userId);
  await sessions.revokeAllForUser(userId);
  assert.deepEqual(await sessions.activeForClaims([{ sid: a.id, id: userId }, { sid: b.id, id: userId }]), []);
});

test('refresh rotation preserves the session; replay revokes it', async () => {
  const s = await sessions.create(userId);
  const rotated = await sessions.resolve(s.token, true);
  assert.notEqual(rotated.token, s.token);
  assert.equal(rotated.id, s.id);
  assert.equal((await sessions.activeForClaims([{ sid: s.id, id: userId }])).length, 1);
  assert.equal(await sessions.resolve(s.token, true), null);
  assert.deepEqual(await sessions.activeForClaims([{ sid: s.id, id: userId }]), []);
  assert.equal(await sessions.resolve(rotated.token, true), null);
});

test('account deletion cascades and invalidates its sessions', async () => {
  const s = await sessions.create(userId);
  await pool.query('DELETE FROM users WHERE id=$1', [userId]);
  assert.deepEqual(await sessions.activeForClaims([{ sid: s.id, id: userId }]), []);
  assert.equal(await sessions.resolve(s.token), null);
});

test('introspection statement deadlines leave the critical pool responsive', async () => {
  const result = await pool.query(`INSERT INTO users(username,email,password_hash)
    VALUES ('load-synthetic','load-synthetic@example.com','synthetic-unused-hash') RETURNING id`);
  const loadUser = result.rows[0].id;
  const slow = Promise.allSettled([sessionPool.query('SELECT pg_sleep(5)'), sessionPool.query('SELECT pg_sleep(5)')]);
  await new Promise(resolve => setTimeout(resolve, 30));
  await assert.rejects(sessionPool.query('SELECT 1'), /timeout/);
  const started = Date.now();
  const s = await sessions.create(loadUser);
  const rotated = await sessions.resolve(s.token, true);
  await sessions.revokeAllForUser(loadUser);
  const latency = Date.now() - started;
  assert.ok(latency < 500, `Critical operations took ${latency}ms`);
  const results = await slow;
  assert.ok(results.every(r => r.status === 'rejected' && r.reason.code === '57014'));
  assert.deepEqual(await sessions.activeForClaims([{ sid: s.id, id: loadUser }]), []);
  assert.equal(await sessions.resolve(rotated.token, true), null);
  console.log(JSON.stringify({ criticalOperationsMs: latency, introspectionQueryTimeoutMs: 750, terminatedSlowQueries: results.length }));
});
