'use strict';

const { randomUUID } = require('crypto');
const { pool } = require('../config/database');
const otp = require('../utils/otp');

/**
 * Pending e-mail codes (migration 018). One row is one request: "verify this address" or
 * "approve this sign-in from a new device". The code itself is never stored, only its keyed hash.
 *
 * A code: valid 15 minutes, 5 wrong attempts, usable once. Everything that decides that happens
 * in one transaction holding the row lock, so two simultaneous requests cannot both succeed.
 */

/** Open a new request. Older open requests of the same kind for this account stop working. */
async function create(userId, purpose) {
  const id = randomUUID();
  const code = otp.generateCode();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'UPDATE auth_challenges SET consumed_at = NOW() WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL',
      [userId, purpose]
    );
    const { rows } = await client.query(
      `INSERT INTO auth_challenges (id, user_id, purpose, code_hash, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + make_interval(mins => $5))
       RETURNING expires_at`,
      [id, userId, purpose, otp.hashCode(id, purpose, code), otp.CODE_TTL_MINUTES]
    );
    await client.query('COMMIT');
    return { id, code, expiresAt: rows[0].expires_at };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Who a request belongs to, without touching it. null when it does not exist. */
async function ownerOf(id) {
  const { rows } = await pool.query('SELECT user_id FROM auth_challenges WHERE id = $1', [id]);
  return rows[0] ? rows[0].user_id : null;
}

/**
 * Check a code.
 * @returns {Promise<
 *   {ok: true, userId: number, purpose: string} |
 *   {ok: false, reason: 'not_found'|'used'|'expired'|'too_many_attempts'|'invalid', userId?: number, attemptsLeft?: number}>}
 */
async function verify(id, code) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM auth_challenges WHERE id = $1 FOR UPDATE', [id]);
    const row = rows[0];
    let outcome;
    if (!row) {
      outcome = { ok: false, reason: 'not_found' };
    } else if (row.consumed_at) {
      outcome = { ok: false, reason: 'used', userId: row.user_id };
    } else if (new Date(row.expires_at) <= new Date()) {
      outcome = { ok: false, reason: 'expired', userId: row.user_id };
    } else if (row.attempts >= otp.MAX_ATTEMPTS) {
      outcome = { ok: false, reason: 'too_many_attempts', userId: row.user_id };
    } else if (otp.hashesMatch(row.code_hash, otp.hashCode(row.id, row.purpose, String(code)))) {
      // Used up in the same transaction as the check: a second request with the same code finds it consumed.
      await client.query('UPDATE auth_challenges SET consumed_at = NOW() WHERE id = $1', [id]);
      outcome = { ok: true, userId: row.user_id, purpose: row.purpose };
    } else {
      const { rows: updated } = await client.query(
        'UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = $1 RETURNING attempts', [id]
      );
      outcome = {
        ok: false, reason: 'invalid', userId: row.user_id,
        attemptsLeft: Math.max(0, otp.MAX_ATTEMPTS - updated[0].attempts),
      };
    }
    await client.query('COMMIT');
    return outcome;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Issue a fresh code for an open request ("Renvoyer le code"): at most one per minute, at most 6
 * per request. The new code replaces the old one and the attempts start again.
 * @returns {Promise<
 *   {ok: true, code: string, userId: number, purpose: string, email: string, locale: string} |
 *   {ok: false, reason: 'not_found'|'used'|'expired'|'too_soon'|'too_many_sends', retryAfter?: number}>}
 */
async function resend(id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT c.*, u.email, u.locale, EXTRACT(EPOCH FROM (NOW() - c.last_sent_at)) AS since_sent,
              (c.created_at < NOW() - INTERVAL '1 day') AS too_old
         FROM auth_challenges c JOIN users u ON u.id = c.user_id
        WHERE c.id = $1 FOR UPDATE OF c`,
      [id]
    );
    const row = rows[0];
    let outcome;
    if (!row) outcome = { ok: false, reason: 'not_found' };
    else if (row.consumed_at) outcome = { ok: false, reason: 'used' };
    else if (row.too_old) outcome = { ok: false, reason: 'expired' };
    else if (row.sends >= otp.MAX_SENDS) outcome = { ok: false, reason: 'too_many_sends' };
    else if (Number(row.since_sent) < otp.RESEND_SECONDS) {
      outcome = { ok: false, reason: 'too_soon', retryAfter: Math.ceil(otp.RESEND_SECONDS - Number(row.since_sent)) };
    } else {
      const code = otp.generateCode();
      await client.query(
        `UPDATE auth_challenges
            SET code_hash = $2, expires_at = NOW() + make_interval(mins => $3),
                attempts = 0, sends = sends + 1, last_sent_at = NOW()
          WHERE id = $1`,
        [id, otp.hashCode(row.id, row.purpose, code), otp.CODE_TTL_MINUTES]
      );
      outcome = { ok: true, code, userId: row.user_id, purpose: row.purpose, email: row.email, locale: row.locale };
    }
    await client.query('COMMIT');
    return outcome;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** The e-mail did not leave: let the person ask again at once instead of waiting a minute. */
async function markSendFailed(id) {
  await pool.query("UPDATE auth_challenges SET last_sent_at = NOW() - INTERVAL '1 hour' WHERE id = $1", [id]);
}

/** Housekeeping without a scheduler (same approach as authAttemptModel): old rows are useless. */
async function purgeOld() {
  await pool.query("DELETE FROM auth_challenges WHERE created_at < NOW() - INTERVAL '2 days'");
}

module.exports = { create, ownerOf, verify, resend, markSendFailed, purgeOld };
