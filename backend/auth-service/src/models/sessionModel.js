const { randomBytes, randomUUID, createHash } = require('crypto');
const { pool, sessionPool } = require('../config/database');
const hash = token => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('hex');
// Schema lives in migrations/002_create_sessions.sql — see config/migrate.js.
async function create(userId) {
  const id = randomUUID(), token = newToken();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query("INSERT INTO auth_sessions (id,user_id,expires_at) VALUES ($1,$2,NOW()+INTERVAL '7 days') RETURNING *", [id,userId]);
    await client.query('INSERT INTO auth_refresh_tokens (token_hash,session_id) VALUES ($1,$2)', [hash(token),id]);
    await client.query('COMMIT');
    return { ...rows[0], token };
  } catch (err) { await client.query('ROLLBACK'); throw err; }
  finally { client.release(); }
}
async function resolve(token, rotate = false) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`SELECT s.*, t.consumed FROM auth_refresh_tokens t
      JOIN auth_sessions s ON s.id=t.session_id WHERE t.token_hash=$1 FOR UPDATE OF s,t`, [hash(token)]);
    const session = rows[0];
    if (!session || session.revoked || new Date(session.expires_at) <= new Date()) {
      await client.query('COMMIT'); return null;
    }
    if (session.consumed) {
      await client.query('UPDATE auth_sessions SET revoked=TRUE WHERE id=$1', [session.id]);
      await client.query('COMMIT'); return null;
    }
    if (rotate) {
      session.token = newToken();
      await client.query('UPDATE auth_refresh_tokens SET consumed=TRUE WHERE token_hash=$1', [hash(token)]);
      await client.query('INSERT INTO auth_refresh_tokens (token_hash,session_id) VALUES ($1,$2)', [hash(session.token),session.id]);
    }
    await client.query('COMMIT'); return session;
  } catch (err) { await client.query('ROLLBACK'); throw err; }
  finally { client.release(); }
}
async function revoke(token) {
  if (token) await pool.query(`UPDATE auth_sessions SET revoked=TRUE WHERE id IN
    (SELECT session_id FROM auth_refresh_tokens WHERE token_hash=$1)`, [hash(token)]);
}
/**
 * Revoke every session for a user — used after a password reset, so a
 * session an attacker already holds (e.g. from before the owner noticed their
 * password was compromised) doesn't survive the reset meant to shut them out.
 */
async function revokeAllForUser(userId) {
  await pool.query('UPDATE auth_sessions SET revoked=TRUE WHERE user_id=$1', [userId]);
}
/**
 * Revoke every session for a user except one — used after a password change,
 * where the session that made the change must stay signed in.
 */
async function revokeOthers(userId, keepSessionId) {
  await pool.query('UPDATE auth_sessions SET revoked=TRUE WHERE user_id=$1 AND id<>$2', [userId, keepSessionId]);
}
async function active(id) {
  const { rows } = await pool.query('SELECT id FROM auth_sessions WHERE id=$1 AND revoked=FALSE AND expires_at>NOW()', [id]);
  return rows.length > 0;
}
// One query for a batch of already signature-verified token claims. Bind the
// session to its user and require the user to still exist, even without cascades.
async function activeForClaims(claims) {
  if (!claims.length) return [];
  // VIP = an active pass (Mobile Money, referral: migrations 010-011) OR the
  // 3-day VIP trial every new account gets (users.trial_ends_at, see
  // userModel.create) OR the Stripe rules below.
  const { rows } = await sessionPool.query(`SELECT s.id, s.user_id,
    CASE WHEN EXISTS (SELECT 1 FROM vip_passes p WHERE p.user_id=u.id AND p.revoked_at IS NULL
        AND p.starts_at<=NOW() AND p.ends_at>NOW())
    THEN 'vip'
    WHEN u.trial_ends_at IS NOT NULL AND isfinite(u.trial_ends_at) AND u.trial_ends_at>NOW()
    THEN 'vip'
    WHEN u.plan='vip' AND NOT subscription.entitlement_revoked AND (
      (subscription.status IN ('active','trialing') AND isfinite(subscription.current_period_end)
        AND subscription.current_period_end>NOW())
      OR (subscription.status='past_due' AND subscription.retry_eligible
        AND isfinite(subscription.first_payment_failed_at) AND isfinite(subscription.payment_grace_until)
        AND subscription.first_payment_failed_at<=NOW()
        AND subscription.payment_grace_until>NOW()
        AND subscription.payment_grace_until=subscription.first_payment_failed_at+INTERVAL '72 hours'
        AND length(subscription.grace_invoice_id)>0)
    ) THEN 'vip' ELSE 'free' END AS plan
    FROM auth_sessions s
    JOIN users u ON u.id=s.user_id
    LEFT JOIN LATERAL (
      SELECT status, current_period_end, retry_eligible, first_payment_failed_at,
        payment_grace_until, grace_invoice_id, entitlement_revoked FROM subscriptions WHERE user_id=u.id
      ORDER BY created_at DESC, id DESC LIMIT 1
    ) subscription ON TRUE
    JOIN unnest($1::uuid[], $2::integer[]) AS requested(id,user_id)
      ON requested.id=s.id AND requested.user_id=s.user_id
    WHERE s.revoked=FALSE AND s.expires_at>NOW()`,
  [claims.map(c => c.sid), claims.map(c => c.id)]);
  return rows;
}
module.exports = { create, resolve, revoke, revokeAllForUser, revokeOthers, active, activeForClaims };
