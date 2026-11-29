const { pool } = require('../config/database');

// Every read returns the entitlement columns: the access token embeds them, so a
// query that omits them silently issues a token with no plan claim.
// vip_pass_until: end of the user's Mobile Money VIP pass (migration 010), or
// NULL. Passes are stacked back to back, so the latest end is the end of cover.
const PUBLIC_COLUMNS = `id, username, email, role, plan, trial_ends_at, created_at, email_verified_at, locale,
  (email_verification_required AND email_verified_at IS NULL) AS email_verification_required,
  (SELECT MAX(p.ends_at) FROM vip_passes p
    WHERE p.user_id = users.id AND p.revoked_at IS NULL AND p.ends_at > NOW()) AS vip_pass_until`;

/**
 * Create a new user record.
 *
 * New accounts remain free until email verification atomically claims an
 * eligible trial. Existing trials are never moved by a subsequent signup.
 *
 * @param {object} p
 * @param {string} p.username
 * @param {string} p.email
 * @param {string} p.passwordHash  - bcrypt hash
 * @param {'fr'|'en'} [p.locale]   - language of the e-mails sent to the account (default 'fr')
 * @returns {Promise<object>} Created user row (without password_hash)
 */
async function create({ username, email, passwordHash, locale = 'fr', trialEmailHash, trialDeviceHash }) {
  const { rows } = await pool.query(
    `INSERT INTO users (username, email, password_hash, plan, trial_ends_at, age_confirmed_at, locale, created_at, updated_at,
       email_verification_required, trial_email_hash, trial_device_hash)
     VALUES ($1, $2, $3, 'free', NULL, NOW(), $4, NOW(), NOW(), TRUE, $5, $6)
     RETURNING ${PUBLIC_COLUMNS}`,
    [username, email, passwordHash, locale === 'en' ? 'en' : 'fr', trialEmailHash, trialDeviceHash]
  );
  return rows[0];
}

/**
 * The owner proved they can read the mailbox (code entered, verification link, or reset link followed).
 * Keeps the first date if it was already set. For an account that is waiting for its trial
 * (email_verification_required) the same step claims the eligible trial, once, whichever way the
 * address was proven.
 */
async function markEmailVerified(id) {
  return require('./emailVerificationModel').verifyUser(id);
}

/**
 * Find a user by email (includes password_hash for verification).
 * @param {string} email
 * @returns {Promise<object|null>}
 */
async function findByEmail(email) {
  const { rows } = await pool.query(
    `SELECT ${PUBLIC_COLUMNS}, password_hash
     FROM users
     WHERE email = $1`,
    [email]
  );
  return rows[0] || null;
}

/**
 * Find a user by id (excludes password_hash).
 * @param {string|number} id
 * @returns {Promise<object|null>}
 */
async function findById(id) {
  const { rows } = await pool.query(
    `SELECT ${PUBLIC_COLUMNS}, updated_at
     FROM users
     WHERE id = $1`,
    [id]
  );
  return rows[0] || null;
}

/**
 * Permanently delete a user row.
 *
 * `auth_sessions`, `auth_refresh_tokens` and `subscriptions` all declare
 * `ON DELETE CASCADE` on their user_id/session_id foreign keys (migrations
 * 002 and 004), so this one statement is enough to remove every row that
 * belongs to the account. It does NOT touch Stripe — the caller is
 * responsible for canceling any live subscription first (see
 * authController.deleteAccount), since an orphaned DB row can't be
 * cancelled after the fact.
 *
 * @param {string|number} id
 * @returns {Promise<boolean>} true if a row was deleted, false if the id
 *   didn't exist (already deleted, or never existed).
 */
async function remove(id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // prediction-service keeps a user's own picks in user_picks (no foreign key
    // across services). Deleting an account must delete them too; the table
    // exists only once prediction-service has migrated, hence the check.
    // Same for "Mes coupons" (user_coupons).
    for (const table of ['user_picks', 'user_coupons']) {
      const { rows } = await client.query('SELECT to_regclass($1) AS t', [`public.${table}`]);
      if (rows[0] && rows[0].t) {
        await client.query(`DELETE FROM ${table} WHERE user_id = $1`, [id]);
      }
    }
    const { rowCount } = await client.query('DELETE FROM users WHERE id = $1', [id]);
    await client.query('COMMIT');
    return rowCount > 0;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Set a new password hash — the only writer of password_hash outside create().
 * Used by passwordResetController once a reset token has been consumed.
 *
 * @param {string|number} id
 * @param {string} passwordHash - bcrypt hash
 */
async function updatePassword(id, passwordHash) {
  await pool.query('UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1', [id, passwordHash]);
}

module.exports = { create, findByEmail, findById, remove, updatePassword, markEmailVerified };
