// Mobile Money SQL against real PostgreSQL: migrations, pass settlement and
// stacking, idempotency, and the VIP rule in the authoritative session query.
// Run: TEST_DATABASE_URL=postgresql://user@host/db node --test tests/mobileMoney.postgres.cjs
// The database is wiped and rebuilt from migrations/ — use a throwaway one.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs'), path = require('node:path');
const { Pool } = require('pg');

const url = process.env.TEST_DATABASE_URL;
const pool = url ? new Pool({ connectionString: url, max: 4 }) : null;
const databasePath = require.resolve('../src/config/database');
require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: { pool, sessionPool: pool } };
const model = require('../src/models/mobileMoneyModel');
const userModel = require('../src/models/userModel');
const { activeForClaims } = require('../src/models/sessionModel');
const { setPlan } = require('../src/models/subscriptionModel');

const accepted = { outcome: 'accepted', amount: 5000, currency: 'XOF', paymentMethod: 'OM', operatorId: 'op' };
const sid = randomUUID();
const plan = async () => (await activeForClaims([{ sid, id: 7 }]))[0].plan;

before(async () => {
  if (!pool) return;
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  for (const f of fs.readdirSync(path.join(__dirname, '../migrations')).filter(f => f.endsWith('.sql')).sort()) {
    await pool.query(fs.readFileSync(path.join(__dirname, '../migrations', f), 'utf8'));
  }
  await pool.query(`INSERT INTO users (id,username,email,password_hash) VALUES (7,'u7','u7@example.test','x'),(8,'u8','u8@example.test','x');
    INSERT INTO auth_sessions (id,user_id,expires_at) VALUES ('${sid}',7,NOW()+INTERVAL '1 hour');`);
});
after(async () => { if (pool) await pool.end(); });

test('pending until CinetPay accepts; then one pass, VIP everywhere', { skip: !pool }, async () => {
  await model.createPayment({ transactionId: 'MWTEST000000000001', userId: 7, amount: 5000, currency: 'XOF', passDays: 30 });
  assert.equal(await plan(), 'free');
  let p = await model.applyCheck('MWTEST000000000001', { outcome: 'pending' });
  assert.equal(p.status, 'pending');

  p = await model.applyCheck('MWTEST000000000001', accepted);
  assert.equal(p.status, 'accepted');
  const days = (new Date(p.pass_ends_at) - new Date(p.pass_starts_at)) / 86400000;
  assert.equal(days, 30);
  assert.equal(await plan(), 'vip');
  const user = await userModel.findById(7);
  assert.equal(user.plan, 'free'); // users.plan stays Stripe's
  assert.equal(new Date(user.vip_pass_until).getTime(), new Date(p.pass_ends_at).getTime());

  // Replayed / concurrent checks grant nothing more.
  await Promise.all([model.applyCheck('MWTEST000000000001', accepted), model.applyCheck('MWTEST000000000001', accepted)]);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM vip_passes WHERE user_id=7');
  assert.equal(rows[0].n, 1);
});

test('a second pass starts when the first ends', { skip: !pool }, async () => {
  await model.createPayment({ transactionId: 'MWTEST000000000002', userId: 7, amount: 5000, currency: 'XOF', passDays: 30 });
  const first = await model.findPayment('MWTEST000000000001');
  const second = await model.applyCheck('MWTEST000000000002', accepted);
  assert.equal(new Date(second.pass_starts_at).getTime(), new Date(first.pass_ends_at).getTime());
  assert.equal(new Date((await userModel.findById(7)).vip_pass_until).getTime(), new Date(second.pass_ends_at).getTime());
});

test('wrong amount or refusal grants nothing', { skip: !pool }, async () => {
  await model.createPayment({ transactionId: 'MWTEST000000000003', userId: 8, amount: 5000, currency: 'XOF', passDays: 30 });
  await model.createPayment({ transactionId: 'MWTEST000000000004', userId: 8, amount: 5000, currency: 'XOF', passDays: 30 });
  const cheap = await model.applyCheck('MWTEST000000000003', { ...accepted, amount: 100 });
  assert.deepEqual([cheap.status, cheap.failure_reason, cheap.pass_ends_at], ['refused', 'amount_mismatch', null]);
  const refused = await model.applyCheck('MWTEST000000000004', { outcome: 'refused' });
  assert.equal(refused.status, 'refused');
  // A refused payment never reopens.
  assert.equal((await model.applyCheck('MWTEST000000000004', accepted)).status, 'refused');
  assert.equal((await userModel.findById(8)).vip_pass_until, null);
});

test('an explicit downgrade revokes passes', { skip: !pool }, async () => {
  const client = await pool.connect();
  try { await setPlan(client, 7, 'free'); } finally { client.release(); }
  assert.equal(await plan(), 'free');
  assert.equal((await userModel.findById(7)).vip_pass_until, null);
});

test('deleting the user removes payments and passes', { skip: !pool }, async () => {
  await userModel.remove(7);
  const { rows } = await pool.query('SELECT (SELECT count(*) FROM vip_passes WHERE user_id=7)::int AS p, (SELECT count(*) FROM mobile_money_payments WHERE user_id=7)::int AS m');
  assert.deepEqual(rows[0], { p: 0, m: 0 });
});
