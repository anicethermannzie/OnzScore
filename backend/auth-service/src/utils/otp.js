'use strict';

const { createHmac, randomInt, timingSafeEqual } = require('crypto');

// One policy for every e-mail code (verify the address, approve a new device).
const CODE_TTL_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
// A code can be sent again at most this many times for one pending request.
const MAX_SENDS = 6;
// And this many code e-mails per account per hour, all requests together.
const MAX_CODE_EMAILS_PER_HOUR = 10;

/** A random 6-digit code, zero-padded ("004217"). Uses the OS random source. */
function generateCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/**
 * The key that protects the stored hashes. It is derived from the refresh secret that every
 * deployment already has, so there is no new secret to provision, and it is only ever used for
 * this purpose (a different label gives an unrelated key).
 */
function hashKey() {
  const secret = process.env.JWT_REFRESH_SECRET;
  if (!secret) throw new Error('JWT_REFRESH_SECRET is not configured');
  return createHmac('sha256', secret).update('onzscore:e-mail-code:v1').digest();
}

/**
 * Keyed hash of a code. A plain hash of a 6-digit number can be reversed by trying a million
 * values, so a database leak alone would expose every code; with the key it cannot. The request
 * id and the purpose are part of the input, so a hash is useless anywhere else.
 */
function hashCode(challengeId, purpose, code) {
  return createHmac('sha256', hashKey()).update(`v1:${challengeId}:${purpose}:${code}`).digest('hex');
}

/** Constant-time comparison of two hex hashes. */
function hashesMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

module.exports = {
  CODE_TTL_MINUTES, MAX_ATTEMPTS, RESEND_SECONDS, MAX_SENDS, MAX_CODE_EMAILS_PER_HOUR,
  generateCode, hashCode, hashesMatch,
};
