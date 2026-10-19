// Referral SQL against real PostgreSQL: codes, attaching a referrer, the
// reward on a referee's first payment, idempotency, the monthly cap, and what
// survives account deletion.
// Run: TEST_DATABASE_URL=postgresql://user@host/db node --test tests/referral.postgres.cjs
// The database is wiped and rebuilt from migrations/ — use a throwaway one.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { Pool } = require('pg');

const url = process.env.TEST_DATABASE_URL;
const pool = url ? new Pool({ connectionString: url, max: 4 }) : null;
const databasePath = require.resolve('../src/config/database');
require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: { pool, sessionPool: pool } };
const referrals = require('../src/models/referralModel');
const mobileMoney = require('../src/models/mobileMoneyModel');
const userModel = require('../src/models/userModel');

const accepted = { outcome: 'accepted', amount: 5000, currency: 'XOF', paymentMethod: 'OM', operatorId: 'op' };
const passDays = async (userId) => (await pool.query(
  `SELECT COALESCE(SUM(EXTRACT(EPOCH FROM ends_at - starts_at) / 86400), 0)::int AS d
     FROM vip_passes WHERE user_id = $1 AND revoked_at IS NULL`, [userId])).rows[0].d;

async function inTx(fn) {
  const client = await pool.connect();
  try { await client.query('BEGIN'); const r = await fn(client); await client.query('COMMIT'); return r; }
  catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}

before(async () => {
  if (!pool) return;
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  for (const f of fs.readdirSync(path.join(__dirname, '../migrations')).filter(f => f.endsWith('.sql')).sort()) {
    await pool.query(fs.readFileSync(path.join(__dirname, '../migrations', f), 'utf8'));
  }
  for (const id of [1, 2, 3, 4]) {
    await pool.query(`INSERT INTO users (id, username, email, password_hash) VALUES ($1, $2, $3, 'x')`, [id, `u${id}`, `u${id}@x.test`]);
  }
});
after(async () => { if (pool) await pool.end(); });

test('codes are stable, readable and unique', { skip: !pool }, async () => {
  const a = await referrals.getOrCreateCode(1);
  assert.match(a, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(await referrals.getOrCreateCode(1), a);
  assert.notEqual(await referrals.getOrCreateCode(2), a);
});

test('a referrer is attached once; unknown codes and self-referral are ignored', { skip: !pool }, async () => {
  const code1 = await referrals.getOrCreateCode(1);
  assert.equal(await referrals.attachReferrer(2, ` ${code1.toLowerCase()} `), true);
  assert.equal(await referrals.attachReferrer(2, await referrals.getOrCreateCode(3)), false); // already set
  assert.equal(await referrals.attachReferrer(3, 'NOPE99'), false);
  assert.equal(await referrals.attachReferrer(1, code1), false); // self
  const { rows } = await pool.query('SELECT id, referred_by FROM users ORDER BY id');
  assert.deepEqual(rows.map(r => r.referred_by), [null, 1, null, null]);
});

test('the referee\'s first Mobile Money payment gives the referrer 7 days, once', { skip: !pool }, async () => {
  await mobileMoney.createPayment({ transactionId: 'MWREF0000000000001', userId: 2, amount: 5000, currency: 'XOF', passDays: 30 });
  await mobileMoney.applyCheck('MWREF0000000000001', accepted);
  assert.equal(await passDays(2), 30);
  assert.equal(await passDays(1), 7);
  // A second payment and a later Stripe activation do not pay out again.
  await mobileMoney.createPayment({ transactionId: 'MWREF0000000000002', userId: 2, amount: 5000, currency: 'XOF', passDays: 30 });
  await mobileMoney.applyCheck('MWREF0000000000002', accepted);
  assert.equal(await inTx(c => referrals.grantRewardForFirstPayment(c, 2, 'stripe', 'sub_1')), null);
  assert.equal(await passDays(1), 7);
  const s = await referrals.summary(1);
  assert.deepEqual([s.invited, s.paid, s.daysEarned], [1, 1, 7]);
});

test('a referred user who never pays earns the referrer nothing', { skip: !pool }, async () => {
  await referrals.attachReferrer(3, await referrals.getOrCreateCode(1));
  await mobileMoney.createPayment({ transactionId: 'MWREF0000000000003', userId: 3, amount: 5000, currency: 'XOF', passDays: 30 });
  await mobileMoney.applyCheck('MWREF0000000000003', { outcome: 'refused' });
  const s = await referrals.summary(1);
  assert.deepEqual([s.invited, s.paid, s.daysEarned], [2, 1, 7]);
});

test('over the monthly cap the reward is recorded but grants no days', { skip: !pool }, async () => {
  process.env.REFERRAL_MONTHLY_CAP = '1';
  try {
    const r = await inTx(c => referrals.grantRewardForFirstPayment(c, 3, 'stripe', 'sub_3'));
    assert.deepEqual(r, { referrerId: 1, granted: false, days: 7 });
    assert.equal(await passDays(1), 7);
  } finally { delete process.env.REFERRAL_MONTHLY_CAP; }
});

test('the referrer keeps earned days when the friend deletes their account', { skip: !pool }, async () => {
  await userModel.remove(2);
  assert.equal(await passDays(1), 7);
  const { rows } = await pool.query('SELECT referee_id FROM referral_rewards WHERE referrer_id = 1 ORDER BY id');
  assert.equal(rows[0].referee_id, null);
});
