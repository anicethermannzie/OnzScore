'use strict';

const { randomBytes } = require('crypto');
const cinetpay = require('../config/cinetpay');
const mobileMoneyModel = require('../models/mobileMoneyModel');
const userModel = require('../models/userModel');
const logger = require('../utils/logger');
const { frontendOrigin } = require('../utils/frontendOrigin');

// Ours, sent to CinetPay: letters and digits only (CinetPay rejects specials).
const TRANSACTION_ID = /^MW[A-Z0-9]{12,40}$/;
// A payment nobody completed is not re-checked forever on every status poll.
const RECHECK_WINDOW_MS = 24 * 60 * 60 * 1000;

function newTransactionId() {
  return `MW${Date.now().toString(36).toUpperCase()}${randomBytes(6).toString('hex').toUpperCase()}`;
}

function publicPayment(p) {
  return {
    transactionId: p.transaction_id,
    status: p.status,
    amount: p.amount,
    currency: p.currency,
    passDays: p.pass_days,
    passEndsAt: p.pass_ends_at ?? null,
    createdAt: p.created_at,
  };
}

/** Ask CinetPay for the truth about a pending payment and record it. */
async function settle(payment) {
  if (payment.status !== 'pending') return payment;
  const check = await cinetpay.checkPayment(payment.transaction_id);
  const settled = await mobileMoneyModel.applyCheck(payment.transaction_id, check);
  if (settled?.status === 'accepted' && payment.status === 'pending') {
    logger.info('Mobile Money VIP pass granted', { userId: settled.user_id, transactionId: settled.transaction_id });
  } else if (settled?.failure_reason === 'amount_mismatch') {
    logger.error('Mobile Money amount mismatch', { transactionId: settled.transaction_id, check });
  }
  return settled ?? payment;
}

// ── GET /api/auth/billing/mobile-money/offer (public) ────────────────────────

function getOffer(req, res) {
  const offer = cinetpay.offer();
  return res.status(200).json(offer ? { enabled: true, ...offer } : { enabled: false });
}

// ── POST /api/auth/billing/mobile-money/checkout ─────────────────────────────

async function createCheckout(req, res) {
  let cfg;
  try {
    cfg = cinetpay.getConfig();
  } catch (err) {
    logger.error('Mobile Money checkout requested but CinetPay is not configured', { error: err.message });
    return res.status(503).json({ error: 'Mobile Money payment is temporarily unavailable' });
  }

  let payment;
  try {
    const user = await userModel.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const transactionId = newTransactionId();
    payment = await mobileMoneyModel.createPayment({
      transactionId, userId: user.id, amount: cfg.amount, currency: cfg.currency, passDays: cfg.days,
    });
    const lang = req.body?.lang === 'en' ? 'en' : 'fr';
    const { paymentUrl } = await cinetpay.initPayment({
      transactionId,
      description: lang === 'en' ? `MatchWise VIP ${cfg.days} days` : `MatchWise VIP ${cfg.days} jours`,
      returnUrl: `${frontendOrigin()}/billing/mobile-money?tx=${transactionId}`,
      lang,
      userId: user.id,
    });
    return res.status(200).json({ url: paymentUrl, transactionId });
  } catch (err) {
    logger.error('Failed to start Mobile Money checkout', { error: err.message, userId: req.user.id });
    if (payment) await mobileMoneyModel.markFailedToStart(payment.transaction_id, 'init_failed').catch(() => {});
    return res.status(502).json({ error: 'Could not start Mobile Money payment. Please try again.' });
  }
}

// ── GET /api/auth/billing/mobile-money/:transactionId ────────────────────────

async function getPayment(req, res) {
  const transactionId = String(req.params.transactionId || '');
  if (!TRANSACTION_ID.test(transactionId)) return res.status(404).json({ error: 'Payment not found' });
  try {
    let payment = await mobileMoneyModel.findPayment(transactionId);
    // Someone else's transaction id answers exactly like an unknown one.
    if (!payment || payment.user_id !== req.user.id) return res.status(404).json({ error: 'Payment not found' });
    if (payment.status === 'pending' && Date.now() - new Date(payment.created_at).getTime() < RECHECK_WINDOW_MS) {
      try { payment = await settle(payment); }
      catch (err) { logger.warn('Mobile Money status check failed', { error: err.message, transactionId }); }
    }
    return res.status(200).json(publicPayment(payment));
  } catch (err) {
    logger.error('Failed to load Mobile Money payment', { error: err.message, transactionId });
    return res.status(500).json({ error: 'Could not load the payment status' });
  }
}

// ── GET|POST /api/auth/billing/mobile-money/notify (CinetPay → us) ───────────

/**
 * CinetPay pings this URL (GET to test it, POST form-encoded on each payment
 * event). The body is never trusted: it only names a transaction, which is
 * then verified with /v2/payment/check. Answers 200 for anything that needs no
 * retry, 500 when the check could not be done so CinetPay tries again.
 */
async function notify(req, res) {
  if (req.method !== 'POST') return res.status(200).send('OK');
  const transactionId = String(req.body?.cpm_trans_id || '');
  if (!TRANSACTION_ID.test(transactionId)) return res.status(200).send('OK');
  try {
    const payment = await mobileMoneyModel.findPayment(transactionId);
    if (!payment) return res.status(200).send('OK');
    await settle(payment);
    return res.status(200).send('OK');
  } catch (err) {
    logger.error('Mobile Money notification could not be verified', { error: err.message, transactionId });
    return res.status(500).send('RETRY');
  }
}

module.exports = { getOffer, createCheckout, getPayment, notify, newTransactionId, TRANSACTION_ID };
