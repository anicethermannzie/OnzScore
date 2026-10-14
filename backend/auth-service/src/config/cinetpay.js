'use strict';

/**
 * CinetPay (Mobile Money: Orange Money, MTN MoMo, Moov, Wave… in XOF/XAF
 * countries) — configuration and the two API calls MatchWise needs.
 *
 *   POST /v2/payment        start a payment, returns the hosted payment page URL
 *   POST /v2/payment/check  the authoritative status of a transaction
 *
 * The notification CinetPay sends to notify_url is only a hint to call /check:
 * nothing is granted on the notification's own word.
 *
 * Like Stripe, a missing configuration disables only these routes (503), never
 * the service.
 */

const API_BASE = (process.env.CINETPAY_API_BASE || 'https://api-checkout.cinetpay.com').replace(/\/+$/, '');
const TIMEOUT_MS = 15000;

class CinetPayError extends Error {}

function getConfig() {
  const apiKey = process.env.CINETPAY_API_KEY;
  const siteId = process.env.CINETPAY_SITE_ID;
  const notifyUrl = process.env.CINETPAY_NOTIFY_URL;
  if (!apiKey || !siteId || !notifyUrl) throw new CinetPayError('CinetPay is not configured');
  const amount = Number(process.env.CINETPAY_VIP_PRICE || 5000);
  const currency = (process.env.CINETPAY_CURRENCY || 'XOF').toUpperCase();
  const days = Number(process.env.CINETPAY_VIP_DAYS || 30);
  // CinetPay: integer amounts, multiples of 5 (except USD).
  if (!Number.isInteger(amount) || amount <= 0 || (currency !== 'USD' && amount % 5 !== 0)) {
    throw new CinetPayError('CINETPAY_VIP_PRICE must be a positive integer (multiple of 5)');
  }
  if (!['XOF', 'XAF', 'CDF', 'GNF', 'USD'].includes(currency)) throw new CinetPayError('Unsupported CINETPAY_CURRENCY');
  if (!Number.isInteger(days) || days <= 0 || days > 366) throw new CinetPayError('CINETPAY_VIP_DAYS must be 1-366');
  return { apiKey, siteId: String(siteId), notifyUrl, amount, currency, days };
}

/** Public part of the offer (no secrets), or null when disabled. */
function offer() {
  try {
    const { amount, currency, days } = getConfig();
    return { amount, currency, days };
  } catch {
    return null;
  }
}

async function post(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  let data = null;
  try { data = await res.json(); } catch { /* handled below */ }
  if (!data || typeof data !== 'object') throw new CinetPayError(`CinetPay ${path}: HTTP ${res.status}, no JSON body`);
  return data;
}

/**
 * Start a payment. Returns { paymentUrl, paymentToken }.
 */
async function initPayment({ transactionId, description, returnUrl, lang, userId }) {
  const cfg = getConfig();
  const data = await post('/v2/payment', {
    apikey: cfg.apiKey,
    site_id: cfg.siteId,
    transaction_id: transactionId,
    amount: cfg.amount,
    currency: cfg.currency,
    description,
    notify_url: cfg.notifyUrl,
    return_url: returnUrl,
    channels: 'MOBILE_MONEY',
    lang: lang === 'en' ? 'en' : 'fr',
    metadata: `user:${userId}`,
  });
  const url = data?.data?.payment_url;
  if (String(data.code) !== '201' || typeof url !== 'string' || !url.startsWith('https://')) {
    throw new CinetPayError(`CinetPay init refused: ${data.code} ${data.message || ''}`.trim());
  }
  return { paymentUrl: url, paymentToken: data.data.payment_token ?? null };
}

/**
 * Authoritative status of a transaction:
 *   { outcome: 'accepted' | 'refused' | 'pending', amount, currency, paymentMethod, operatorId, code }
 * 'pending' covers "customer has not paid yet" and anything unrecognised: only
 * an explicit ACCEPTED grants, only an explicit refusal closes the payment.
 */
async function checkPayment(transactionId) {
  const cfg = getConfig();
  const data = await post('/v2/payment/check', { apikey: cfg.apiKey, site_id: cfg.siteId, transaction_id: transactionId });
  const d = data.data || {};
  const code = String(data.code ?? '');
  const status = String(d.status ?? '').toUpperCase();
  let outcome = 'pending';
  if (code === '00' && status === 'ACCEPTED') outcome = 'accepted';
  else if (status === 'REFUSED' || status === 'CANCELED' || status === 'CANCELLED' || code === '627') outcome = 'refused';
  return {
    outcome,
    code,
    amount: d.amount === undefined ? null : Number(d.amount),
    currency: typeof d.currency === 'string' ? d.currency.toUpperCase() : null,
    paymentMethod: typeof d.payment_method === 'string' ? d.payment_method.slice(0, 50) : null,
    operatorId: d.operator_id ? String(d.operator_id).slice(0, 100) : null,
  };
}

module.exports = { getConfig, offer, initPayment, checkPayment, CinetPayError };
