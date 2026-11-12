/**
 * Runs authAttemptModel against a REAL Postgres (the jest unit tests mock the
 * pool, so they cannot catch a typo in the SQL). Same convention as the other
 * *.postgres.cjs files: run by hand with the DB_* variables pointing at a
 * disposable database, e.g.
 *   DB_HOST=localhost DB_PORT=54329 DB_NAME=t DB_USER=postgres DB_PASSWORD=t \
 *     node tests/authAttempts.postgres.cjs
 */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { pool } = require('../src/config/database');
const attempts = require('../src/models/authAttemptModel');

(async () => {
  await pool.query(readFileSync(join(__dirname, '..', 'migrations', '015_auth_attempts.sql'), 'utf8'));
  await pool.query('TRUNCATE auth_attempts');

  // Failures 1-4: counted, no lock. The 5th locks for 15 minutes.
  for (let i = 1; i <= 4; i++) {
    assert.deepEqual(await attempts.registerFailure('login:a@example.com'), { failures: i, lockedMinutes: 0 });
  }
  assert.equal(await attempts.isLocked('login:a@example.com'), false);
  assert.deepEqual(await attempts.registerFailure('login:a@example.com'), { failures: 5, lockedMinutes: 15 });
  assert.equal(await attempts.isLocked('login:a@example.com'), true);
  const { rows: [locked] } = await pool.query(
    "SELECT EXTRACT(EPOCH FROM (locked_until - NOW())) AS secs FROM auth_attempts WHERE key = 'login:a@example.com'");
  assert.ok(locked.secs > 14 * 60 && locked.secs <= 15 * 60, `lock is ~15 min, got ${locked.secs}s`);

  // Another key is independent.
  assert.equal(await attempts.isLocked('login:b@example.com'), false);

  // An expired lock stops applying, and the next failure escalates to 30 minutes.
  await pool.query("UPDATE auth_attempts SET locked_until = NOW() - INTERVAL '1 second' WHERE key = 'login:a@example.com'");
  assert.equal(await attempts.isLocked('login:a@example.com'), false);
  assert.deepEqual(await attempts.registerFailure('login:a@example.com'), { failures: 6, lockedMinutes: 30 });

  // clear() forgets everything.
  await attempts.clear('login:a@example.com');
  assert.equal(await attempts.isLocked('login:a@example.com'), false);
  assert.deepEqual(await attempts.registerFailure('login:a@example.com'), { failures: 1, lockedMinutes: 0 });

  // A fixed window: counts up, then restarts when the window has elapsed.
  assert.equal(await attempts.hit('forgot:c@example.com', 3600), 1);
  assert.equal(await attempts.hit('forgot:c@example.com', 3600), 2);
  assert.equal(await attempts.hit('forgot:c@example.com', 3600), 3);
  await pool.query("UPDATE auth_attempts SET window_started_at = NOW() - INTERVAL '2 hours' WHERE key = 'forgot:c@example.com'");
  assert.equal(await attempts.hit('forgot:c@example.com', 3600), 1);

  // Concurrent hits do not lose increments (one atomic statement).
  await attempts.clear('forgot:d@example.com');
  const counts = await Promise.all(Array.from({ length: 10 }, () => attempts.hit('forgot:d@example.com', 3600)));
  assert.deepEqual([...counts].sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  // purgeStale removes old unlocked rows only.
  await pool.query("INSERT INTO auth_attempts (key, count, window_started_at) VALUES ('old:unlocked', 1, NOW() - INTERVAL '3 days')");
  await pool.query("INSERT INTO auth_attempts (key, count, window_started_at, locked_until) VALUES ('old:locked', 9, NOW() - INTERVAL '3 days', NOW() + INTERVAL '1 hour')");
  await attempts.purgeStale();
  const { rows } = await pool.query("SELECT key FROM auth_attempts WHERE key LIKE 'old:%' ORDER BY key");
  assert.deepEqual(rows.map((r) => r.key), ['old:locked']);

  console.log('authAttemptModel against Postgres: OK');
  await pool.end();
})().catch((err) => { console.error(err); process.exit(1); });
