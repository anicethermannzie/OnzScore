// Wellbeing SQL against real PostgreSQL: monthly budget, spend this month,
// and a pause that can be extended but never shortened.
// Run: TEST_DATABASE_URL=postgresql://user@host/db node --test tests/wellbeing.postgres.cjs
// The database is wiped and rebuilt from migrations/ — use a throwaway one.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { Pool } = require('pg');

const url = process.env.TEST_DATABASE_URL;
const pool = url ? new Pool({ connectionString: url, max: 4 }) : null;
const databasePath = require.resolve('../src/config/database');
require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: { pool, sessionPool: pool } };
const wellbeing = require('../src/models/wellbeingModel');

before(async () => {
  if (!pool) return;
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  for (const f of fs.readdirSync(path.join(__dirname, '../migrations')).filter(f => f.endsWith('.sql')).sort()) {
    await pool.query(fs.readFileSync(path.join(__dirname, '../migrations', f), 'utf8'));
  }
  for (const id of [1, 2]) {
    await pool.query(`INSERT INTO users (id, username, email, password_hash) VALUES ($1, $2, $3, 'x')`, [id, `u${id}`, `u${id}@x.test`]);
  }
});
after(async () => { if (pool) await pool.end(); });

test('budget and spend this month', { skip: !pool }, async () => {
  let s = await wellbeing.summary(1);
  assert.equal(s.monthlyBudget, null);
  assert.equal(s.usedRatio, null);

  await wellbeing.setBudget(1, 10000, 'XOF');
  await wellbeing.addSpend(1, 3000, 'samedi');
  await wellbeing.addSpend(1, 5500);
  // Last month's spend does not count.
  await pool.query(`INSERT INTO budget_spend (user_id, amount, created_at) VALUES (1, 9999, now() - interval '40 days')`);
  // Another user's spend does not count.
  await wellbeing.addSpend(2, 7000);

  s = await wellbeing.summary(1);
  assert.equal(s.spentThisMonth, 8500);
  assert.equal(s.usedRatio, 0.85);
  assert.equal(s.entries.length, 2);

  assert.equal(await wellbeing.deleteSpend(2, s.entries[0].id), false); // not theirs
  assert.equal(await wellbeing.deleteSpend(1, s.entries[0].id), true);
  assert.equal((await wellbeing.summary(1)).entries.length, 1);

  await wellbeing.setBudget(1, null);
  assert.equal((await wellbeing.summary(1)).monthlyBudget, null);
});

test('switching to dollars never mixes FCFA amounts into the total', { skip: !pool }, async () => {
  await wellbeing.setBudget(1, 100, 'USD');
  let s = await wellbeing.summary(1);
  assert.equal(s.currency, 'USD');
  assert.equal(s.spentThisMonth, 0);          // the FCFA notes are not dollars
  await wellbeing.addSpend(1, 30);
  s = await wellbeing.summary(1);
  assert.equal(s.spentThisMonth, 30);
  assert.equal(s.entries[0].currency, 'USD');
  assert.equal(s.usedRatio, 0.3);

  await wellbeing.setBudget(1, 10000, 'XOF');  // back to FCFA: the FCFA notes count again
  assert.equal((await wellbeing.summary(1)).spentThisMonth, 3000);
  await assert.rejects(pool.query(`UPDATE users SET budget_currency = 'EUR' WHERE id = 1`));
});

test('a pause can be extended, never shortened', { skip: !pool }, async () => {
  const week = await wellbeing.startCalm(2, 7);
  const day = await wellbeing.startCalm(2, 1);
  assert.equal(day.getTime(), week.getTime()); // asking for 1 day keeps the 7
  const month = await wellbeing.startCalm(2, 30);
  assert.ok(month > week);
  assert.ok((await wellbeing.summary(2)).calmUntil);
  await assert.rejects(wellbeing.startCalm(2, 2));

  // An ended pause reads as none.
  await pool.query(`UPDATE users SET calm_until = now() - interval '1 minute' WHERE id = 2`);
  assert.equal((await wellbeing.summary(2)).calmUntil, null);
});

test('account deletion removes the spend entries', { skip: !pool }, async () => {
  await wellbeing.addSpend(2, 100);
  await pool.query('DELETE FROM users WHERE id = 2');
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM budget_spend WHERE user_id = 2');
  assert.equal(rows[0].n, 0);
});
