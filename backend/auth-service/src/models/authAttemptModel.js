'use strict';

const { pool } = require('../config/database');

// Lockout policy for failed password checks: from the 5th failure inside the
// window the key is locked for 15 minutes, doubling with every further failure
// (30, 60, 120) up to a 4 hour cap. A cap keeps a stranger who spams someone's
// address from locking the owner out for days.
const MAX_FAILURES = 5;
const BASE_LOCK_MINUTES = 15;
const MAX_LOCK_MINUTES = 240;
const FAILURE_WINDOW_SECONDS = 24 * 60 * 60;

function lockMinutesFor(failures) {
  if (failures < MAX_FAILURES) return 0;
  return Math.min(BASE_LOCK_MINUTES * 2 ** (failures - MAX_FAILURES), MAX_LOCK_MINUTES);
}

/**
 * Count one event for a key inside a fixed window and return the new count.
 * One statement, so concurrent requests cannot lose an increment.
 */
async function hit(key, windowSeconds) {
  const { rows } = await pool.query(
    `INSERT INTO auth_attempts (key, count, window_started_at) VALUES ($1, 1, NOW())
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN auth_attempts.window_started_at <= NOW() - make_interval(secs => $2)
                    THEN 1 ELSE auth_attempts.count + 1 END,
       window_started_at = CASE WHEN auth_attempts.window_started_at <= NOW() - make_interval(secs => $2)
                    THEN NOW() ELSE auth_attempts.window_started_at END
     RETURNING count`,
    [key, windowSeconds]
  );
  return rows[0].count;
}

/** @returns {Promise<boolean>} whether the key is currently locked */
async function isLocked(key) {
  const { rows } = await pool.query(
    'SELECT 1 FROM auth_attempts WHERE key = $1 AND locked_until > NOW()',
    [key]
  );
  return rows.length > 0;
}

/**
 * Record one failed password check. Locks the key once the policy says so.
 * Callers must not call this while the key is already locked, otherwise an
 * attacker keeps extending (and escalating) the lock for free.
 * @returns {Promise<{failures: number, lockedMinutes: number}>}
 */
async function registerFailure(key) {
  const failures = await hit(key, FAILURE_WINDOW_SECONDS);
  const lockedMinutes = lockMinutesFor(failures);
  if (lockedMinutes > 0) {
    await pool.query(
      'UPDATE auth_attempts SET locked_until = NOW() + make_interval(mins => $2) WHERE key = $1',
      [key, lockedMinutes]
    );
  }
  // Housekeeping without a scheduler: rows for addresses nobody retried vanish.
  if (Math.random() < 0.01) void purgeStale().catch(() => {});
  return { failures, lockedMinutes };
}

/** Forget a key (after a successful sign-in or password change). */
async function clear(key) {
  await pool.query('DELETE FROM auth_attempts WHERE key = $1', [key]);
}

async function purgeStale() {
  await pool.query(
    `DELETE FROM auth_attempts
      WHERE window_started_at < NOW() - INTERVAL '2 days'
        AND (locked_until IS NULL OR locked_until < NOW())`
  );
}

module.exports = {
  MAX_FAILURES, BASE_LOCK_MINUTES, MAX_LOCK_MINUTES, FAILURE_WINDOW_SECONDS,
  lockMinutesFor, hit, isLocked, registerFailure, clear, purgeStale,
};
