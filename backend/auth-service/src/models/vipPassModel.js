'use strict';

/**
 * Grant a VIP pass of `days` days, inside the caller's transaction. The user
 * row is locked first so two passes granted at once cannot both start "now":
 * a pass starts when it is granted, or when the user's current pass ends.
 *
 * @param {import('pg').PoolClient} client - inside BEGIN
 * @param {number} userId
 * @param {number} days
 * @param {{transactionId?: string|null, referralRewardId?: number|null}} source - exactly one
 */
async function grantPass(client, userId, days, { transactionId = null, referralRewardId = null } = {}) {
  await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
  const { rows } = await client.query(
    `INSERT INTO vip_passes (user_id, transaction_id, referral_reward_id, starts_at, ends_at)
     SELECT $1, $2, $3, s.start, s.start + make_interval(days => $4)
       FROM (SELECT GREATEST(NOW(), COALESCE(MAX(ends_at), NOW())) AS start
               FROM vip_passes WHERE user_id = $1 AND revoked_at IS NULL) s
     RETURNING starts_at, ends_at`,
    [userId, transactionId, referralRewardId, days]
  );
  return rows[0];
}

module.exports = { grantPass };
