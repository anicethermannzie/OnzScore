'use strict';

const { randomInt } = require('crypto');
const { pool } = require('../config/database');
const { grantPass } = require('./vipPassModel');

// No 0/O, 1/I/L: codes are read aloud and typed from WhatsApp screenshots.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const CODE_PATTERN = /^[A-Z0-9]{4,12}$/;

function rewardDays() {
  const days = Number(process.env.REFERRAL_REWARD_DAYS || 7);
  return Number.isInteger(days) && days > 0 && days <= 366 ? days : 7;
}

function monthlyCap() {
  const cap = Number(process.env.REFERRAL_MONTHLY_CAP || 30);
  return Number.isInteger(cap) && cap >= 0 ? cap : 30;
}

function newCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/** Normalise what a user typed or what came in a link; null if it cannot be a code. */
function normaliseCode(raw) {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/** The user's code, created on first request. */
async function getOrCreateCode(userId) {
  const { rows } = await pool.query('SELECT referral_code FROM users WHERE id = $1', [userId]);
  if (!rows.length) return null;
  if (rows[0].referral_code) return rows[0].referral_code;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const { rows: set } = await pool.query(
        `UPDATE users SET referral_code = $2 WHERE id = $1 AND referral_code IS NULL RETURNING referral_code`,
        [userId, newCode()]
      );
      if (set.length) return set[0].referral_code;
      // Another request set it first.
      const { rows: again } = await pool.query('SELECT referral_code FROM users WHERE id = $1', [userId]);
      return again[0]?.referral_code ?? null;
    } catch (err) {
      if (err.code !== '23505') throw err; // code already taken: draw another
    }
  }
  throw new Error('Could not allocate a referral code');
}

/**
 * Record who referred a brand-new account. Unknown codes and self-referral
 * are ignored; an account's referrer is set once and never changed.
 * @returns {Promise<boolean>} true when a referrer was recorded
 */
async function attachReferrer(userId, rawCode) {
  const code = normaliseCode(rawCode);
  if (!code) return false;
  const { rowCount } = await pool.query(
    `UPDATE users u SET referred_by = r.id
       FROM users r
      WHERE u.id = $1 AND r.referral_code = $2 AND r.id <> u.id AND u.referred_by IS NULL`,
    [userId, code]
  );
  return rowCount > 0;
}

/**
 * Reward the referrer of `refereeId` for that user's first payment. Call it
 * inside the payment's own transaction, after the payment is confirmed; any
 * later payment is a no-op (one reward per referee, ever).
 *
 * @param {import('pg').PoolClient} client - inside BEGIN
 * @param {number} refereeId
 * @param {'mobile_money'|'stripe'} source
 * @param {string} sourceRef - transaction or subscription id, for audit
 * @returns {Promise<{referrerId:number, granted:boolean, days:number}|null>}
 */
async function grantRewardForFirstPayment(client, refereeId, source, sourceRef) {
  const { rows } = await client.query('SELECT referred_by FROM users WHERE id = $1', [refereeId]);
  const referrerId = rows[0]?.referred_by;
  if (!referrerId) return null;
  const days = rewardDays();
  // Lock the referrer so the monthly cap is counted consistently.
  await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [referrerId]);
  const { rows: recent } = await client.query(
    `SELECT count(*)::int AS n FROM referral_rewards
      WHERE referrer_id = $1 AND granted AND created_at > NOW() - INTERVAL '30 days'`,
    [referrerId]
  );
  const granted = recent[0].n < monthlyCap();
  const { rows: inserted } = await client.query(
    `INSERT INTO referral_rewards (referrer_id, referee_id, source, source_ref, days, granted)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (referee_id) DO NOTHING RETURNING id`,
    [referrerId, refereeId, source, String(sourceRef).slice(0, 255), days, granted]
  );
  if (!inserted.length) return null; // already rewarded for this referee
  if (granted) await grantPass(client, referrerId, days, { referralRewardId: inserted[0].id });
  return { referrerId, granted, days };
}

/** What the referral card on the profile shows. */
async function summary(userId) {
  const code = await getOrCreateCode(userId);
  const { rows } = await pool.query(
    `SELECT
       (SELECT count(*)::int FROM users WHERE referred_by = $1) AS invited,
       (SELECT count(*)::int FROM referral_rewards WHERE referrer_id = $1) AS paid,
       (SELECT COALESCE(SUM(days), 0)::int FROM referral_rewards WHERE referrer_id = $1 AND granted) AS days_earned`,
    [userId]
  );
  return { code, invited: rows[0].invited, paid: rows[0].paid, daysEarned: rows[0].days_earned, rewardDays: rewardDays() };
}

module.exports = {
  getOrCreateCode, attachReferrer, grantRewardForFirstPayment, summary, normaliseCode, rewardDays, monthlyCap,
};
