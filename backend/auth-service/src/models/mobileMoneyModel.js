'use strict';

const { pool } = require('../config/database');
const { grantPass } = require('./vipPassModel');
const { grantRewardForFirstPayment } = require('./referralModel');

async function createPayment({ transactionId, userId, amount, currency, passDays }) {
  const { rows } = await pool.query(
    `INSERT INTO mobile_money_payments (transaction_id, user_id, amount, currency, pass_days)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [transactionId, userId, amount, currency, passDays]
  );
  return rows[0];
}

/** The payment, with the pass it bought (if any). */
async function findPayment(transactionId) {
  const { rows } = await pool.query(
    `SELECT m.*, p.starts_at AS pass_starts_at, p.ends_at AS pass_ends_at
       FROM mobile_money_payments m
       LEFT JOIN vip_passes p ON p.transaction_id = m.transaction_id
      WHERE m.transaction_id = $1`,
    [transactionId]
  );
  return rows[0] || null;
}

async function markFailedToStart(transactionId, reason) {
  await pool.query(
    `UPDATE mobile_money_payments SET status = 'refused', failure_reason = $2, settled_at = NOW()
      WHERE transaction_id = $1 AND status = 'pending'`,
    [transactionId, reason]
  );
}

/**
 * Apply CinetPay's authoritative check result. Idempotent: only a pending
 * payment changes, under a row lock, so a notification and a status poll
 * racing each other grant one pass at most.
 *
 * @param {string} transactionId
 * @param {{outcome:string, amount:number|null, currency:string|null, paymentMethod:string|null, operatorId:string|null}} check
 * @returns {Promise<object|null>} the payment after settlement (null when unknown)
 */
async function applyCheck(transactionId, check) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'SELECT * FROM mobile_money_payments WHERE transaction_id = $1 FOR UPDATE', [transactionId]);
    const payment = rows[0];
    if (!payment || payment.status !== 'pending' || check.outcome === 'pending') {
      await client.query('COMMIT');
      return payment ? findPayment(transactionId) : null;
    }

    if (check.outcome === 'accepted') {
      if (check.amount !== payment.amount || check.currency !== payment.currency) {
        await client.query(
          `UPDATE mobile_money_payments SET status = 'refused', failure_reason = 'amount_mismatch',
             payment_method = $2, operator_id = $3, settled_at = NOW() WHERE transaction_id = $1`,
          [transactionId, check.paymentMethod, check.operatorId]);
      } else {
        await grantPass(client, payment.user_id, payment.pass_days, { transactionId });
        await client.query(
          `UPDATE mobile_money_payments SET status = 'accepted', payment_method = $2, operator_id = $3,
             settled_at = NOW() WHERE transaction_id = $1`,
          [transactionId, check.paymentMethod, check.operatorId]);
        // First payment of a referred user: the referrer earns VIP days.
        await grantRewardForFirstPayment(client, payment.user_id, 'mobile_money', transactionId);
      }
    } else {
      await client.query(
        `UPDATE mobile_money_payments SET status = 'refused', failure_reason = 'refused',
           payment_method = $2, settled_at = NOW() WHERE transaction_id = $1`,
        [transactionId, check.paymentMethod]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return findPayment(transactionId);
}

module.exports = { createPayment, findPayment, markFailedToStart, applyCheck };
