const { randomBytes, randomUUID, createHash } = require('crypto');
const { pool, sessionPool } = require('../config/database');
const hash = token => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('hex');
// Schema lives in migrations/002_create_sessions.sql and 017 — see config/migrate.js.
// An account can be open on at most this many devices at once; a further sign-in pushes the oldest out.
const MAX_ACTIVE_SESSIONS = 2;
// Why a session ended. 'replaced' is the only one the person is told about ("opened on another device").
const REASONS = ['replaced', 'logout', 'user', 'password', 'reuse'];
const LOCK_NAMESPACE = 4837202; // pg_advisory_xact_lock(namespace, user id): one sign-in per account at a time

async function create(userId, { deviceLabel = null } = {}) {
  const id = randomUUID(), token = newToken();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Two sign-ins of the same account at the same moment must not both see "only one active session".
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [LOCK_NAMESPACE, userId]);
    await client.query(`UPDATE auth_sessions SET revoked=TRUE, revoked_reason='replaced'
      WHERE id IN (SELECT id FROM auth_sessions WHERE user_id=$1 AND revoked=FALSE AND expires_at>NOW()
                   ORDER BY created_at DESC, id OFFSET $2)`, [userId, MAX_ACTIVE_SESSIONS - 1]);
    const { rows } = await client.query("INSERT INTO auth_sessions (id,user_id,expires_at,device_label) VALUES ($1,$2,NOW()+INTERVAL '7 days',$3) RETURNING *", [id,userId,deviceLabel]);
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
      await client.query("UPDATE auth_sessions SET revoked=TRUE, revoked_reason='reuse' WHERE id=$1", [session.id]);
      await client.query('COMMIT'); return null;
    }
    if (rotate) {
      session.token = newToken();
      await client.query('UPDATE auth_refresh_tokens SET consumed=TRUE WHERE token_hash=$1', [hash(token)]);
      await client.query('INSERT INTO auth_refresh_tokens (token_hash,session_id) VALUES ($1,$2)', [hash(session.token),session.id]);
      await client.query('UPDATE auth_sessions SET last_seen_at=NOW() WHERE id=$1', [session.id]);
    }
    await client.query('COMMIT'); return session;
  } catch (err) { await client.query('ROLLBACK'); throw err; }
  finally { client.release(); }
}
async function revoke(token, reason = 'logout') {
  if (token) await pool.query(`UPDATE auth_sessions SET revoked=TRUE, revoked_reason=COALESCE(revoked_reason,$2) WHERE id IN
    (SELECT session_id FROM auth_refresh_tokens WHERE token_hash=$1)`, [hash(token), reason]);
}
/**
 * Revoke every session for a user — used after a password reset, so a
 * session an attacker already holds (e.g. from before the owner noticed their
 * password was compromised) doesn't survive the reset meant to shut them out.
 */
async function revokeAllForUser(userId, reason = 'password') {
  await pool.query('UPDATE auth_sessions SET revoked=TRUE, revoked_reason=COALESCE(revoked_reason,$2) WHERE user_id=$1 AND revoked=FALSE', [userId, reason]);
}
/**
 * Revoke every session for a user except one — used after a password change,
 * where the session that made the change must stay signed in, and by "sign out
 * all the other devices" in the profile.
 * @returns {Promise<number>} how many sessions were ended
 */
async function revokeOthers(userId, keepSessionId, reason = 'password') {
  const { rowCount } = await pool.query(
    'UPDATE auth_sessions SET revoked=TRUE, revoked_reason=COALESCE(revoked_reason,$3) WHERE user_id=$1 AND id<>$2 AND revoked=FALSE',
    [userId, keepSessionId, reason]);
  return rowCount;
}
/** End one session of this user ("Déconnecter cet appareil"). @returns {Promise<boolean>} false if it is not theirs or already over. */
async function revokeOne(userId, sessionId, reason = 'user') {
  const { rowCount } = await pool.query(
    'UPDATE auth_sessions SET revoked=TRUE, revoked_reason=COALESCE(revoked_reason,$3) WHERE id=$2 AND user_id=$1 AND revoked=FALSE',
    [userId, sessionId, reason]);
  return rowCount > 0;
}
/** The user's open sessions, newest first, for the profile. */
async function list(userId) {
  const { rows } = await pool.query(
    `SELECT id, device_label, created_at, last_seen_at FROM auth_sessions
      WHERE user_id=$1 AND revoked=FALSE AND expires_at>NOW() ORDER BY last_seen_at DESC, id`, [userId]);
  return rows;
}
/**
 * Why the session behind a refresh credential (or a session id) is over, so the client can
 * explain it. null when it is unknown or still open.
 */
async function endReason(token) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const { rows } = await pool.query(`SELECT s.revoked, s.revoked_reason FROM auth_refresh_tokens t
    JOIN auth_sessions s ON s.id=t.session_id WHERE t.token_hash=$1`, [hash(token)]);
  return rows[0] && rows[0].revoked ? rows[0].revoked_reason : null;
}
async function endReasonBySid(sid) {
  const { rows } = await pool.query('SELECT revoked, revoked_reason FROM auth_sessions WHERE id=$1', [sid]);
  return rows[0] && rows[0].revoked ? rows[0].revoked_reason : null;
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
module.exports = {
  MAX_ACTIVE_SESSIONS, REASONS, create, resolve, revoke, revokeAllForUser, revokeOthers, revokeOne, list,
  endReason, endReasonBySid, active, activeForClaims,
};
