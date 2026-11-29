'use strict';

const { createHash, randomBytes } = require('node:crypto');
const { pool } = require('../config/database');
const { emailHash } = require('../utils/trialIdentity');
const hash = token => createHash('sha256').update(token).digest('hex');

async function createToken(userId) {
  const token = randomBytes(32).toString('hex');
  await pool.query(`INSERT INTO email_verification_tokens(token_hash,user_id,expires_at)
    VALUES($1,$2,NOW()+INTERVAL '24 hours')`, [hash(token), userId]);
  return token;
}

/**
 * Mark the address verified inside an open transaction and, for an account that is waiting for its
 * trial (email_verification_required), claim the trial exactly once. The caller holds the row lock.
 * Shared by the verification link and by the e-mailed code, so either way of proving the mailbox
 * gives the same result. Returns {trialGranted}.
 */
async function verifyLocked(client, user) {
  let trialGranted = false;
  if (user.email_verification_required && !user.email_verified_at && user.trial_email_hash && user.trial_device_hash) {
    await client.query('SAVEPOINT trial_claim');
    const claims = await client.query(`INSERT INTO trial_claims(kind,identity_hash) VALUES ('email',$1),('device',$2)
      ON CONFLICT DO NOTHING RETURNING kind`, [user.trial_email_hash, user.trial_device_hash]);
    trialGranted = claims.rows.length === 2;
    if (!trialGranted) await client.query('ROLLBACK TO SAVEPOINT trial_claim');
    await client.query('RELEASE SAVEPOINT trial_claim');
  }
  await client.query(`UPDATE users SET email_verified_at=COALESCE(email_verified_at,NOW()),
    trial_ends_at=CASE WHEN $2 THEN NOW()+INTERVAL '3 days' ELSE trial_ends_at END, updated_at=NOW() WHERE id=$1`, [user.id, trialGranted]);
  return { trialGranted };
}

/** The mailbox was proven by a means other than the link (e-mailed code, password reset). */
async function verifyUser(userId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const user = (await client.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [userId])).rows[0];
    const result = user ? await verifyLocked(client, user) : { trialGranted: false };
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK'); throw err;
  } finally { client.release(); }
}

async function consume(token) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query('SELECT user_id FROM email_verification_tokens WHERE token_hash=$1', [hash(token)]);
    if (!found.rows.length) { await client.query('COMMIT'); return null; }
    const userId = found.rows[0].user_id;
    // Lock the user first: two different links for one user cannot grant twice.
    const user = (await client.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [userId])).rows[0];
    const link = (await client.query(`SELECT * FROM email_verification_tokens
      WHERE token_hash=$1 AND used_at IS NULL AND expires_at>NOW() FOR UPDATE`, [hash(token)])).rows[0];
    if (!user || !link || user.email_verified_at || !user.email_verification_required) {
      await client.query('COMMIT'); return null;
    }
    const { trialGranted } = await verifyLocked(client, user);
    await client.query('UPDATE email_verification_tokens SET used_at=NOW() WHERE user_id=$1 AND used_at IS NULL', [userId]);
    await client.query('COMMIT');
    return { verified: true, trialGranted };
  } catch (err) {
    await client.query('ROLLBACK'); throw err;
  } finally { client.release(); }
}

async function backfillTrialClaims() {
  // Preserve eligibility history for existing trials, without retaining plain emails in the claim ledger.
  for (;;) {
    const { rows } = await pool.query(`SELECT id,email FROM users
      WHERE trial_ends_at IS NOT NULL AND trial_email_hash IS NULL LIMIT 250`);
    if (!rows.length) break;
    const hashes = rows.map(user => emailHash(user.email));
    await pool.query(`INSERT INTO trial_claims(kind,identity_hash)
      SELECT 'email', identity FROM unnest($1::text[]) AS identity ON CONFLICT DO NOTHING`, [hashes]);
    await pool.query(`UPDATE users SET trial_email_hash=batch.identity
      FROM unnest($1::int[],$2::text[]) AS batch(id,identity) WHERE users.id=batch.id`, [rows.map(user => user.id), hashes]);
  }
  await pool.query("DELETE FROM email_verification_tokens WHERE expires_at<NOW()-INTERVAL '7 days'");
}

module.exports = { createToken, consume, verifyUser, backfillTrialClaims };
