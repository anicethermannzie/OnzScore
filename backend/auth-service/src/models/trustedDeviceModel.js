'use strict';

const { randomBytes, randomUUID, createHash } = require('crypto');
const { pool } = require('../config/database');

/**
 * Devices a person chose to remember for 30 days (migration 018). The browser keeps a random
 * token in an HttpOnly cookie; this table keeps only its SHA-256.
 */

const TTL_DAYS = 30;
// A person does not have more than a handful of browsers: older entries make way for new ones.
const MAX_PER_USER = 10;

const hash = (token) => createHash('sha256').update(token).digest('hex');

/** Remember a device. @returns {Promise<{token: string, expiresAt: Date}>} the raw token goes into the cookie, once. */
async function issue(userId, deviceLabel) {
  const token = randomBytes(32).toString('hex');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO auth_trusted_devices (id, user_id, token_hash, device_label, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + make_interval(days => $5)) RETURNING expires_at`,
      [randomUUID(), userId, hash(token), deviceLabel || null, TTL_DAYS]
    );
    await client.query(
      `DELETE FROM auth_trusted_devices WHERE user_id = $1 AND id NOT IN (
         SELECT id FROM auth_trusted_devices WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2)`,
      [userId, MAX_PER_USER]
    );
    await client.query('COMMIT');
    return { token, expiresAt: rows[0].expires_at };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Is this cookie a remembered, unexpired device of this account? Also notes the visit. */
async function isTrusted(userId, token) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  const { rowCount } = await pool.query(
    `UPDATE auth_trusted_devices SET last_seen_at = NOW()
      WHERE user_id = $1 AND token_hash = $2 AND expires_at > NOW()`,
    [userId, hash(token)]
  );
  return rowCount > 0;
}

/** Forget every remembered device of an account (after a password change or reset). */
async function revokeAllForUser(userId) {
  await pool.query('DELETE FROM auth_trusted_devices WHERE user_id = $1', [userId]);
}

/** Forget expired entries. */
async function purgeExpired() {
  await pool.query('DELETE FROM auth_trusted_devices WHERE expires_at < NOW()');
}

module.exports = { TTL_DAYS, MAX_PER_USER, issue, isTrusted, revokeAllForUser, purgeExpired };
