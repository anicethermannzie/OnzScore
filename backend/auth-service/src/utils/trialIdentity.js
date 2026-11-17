'use strict';

const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto');
const COOKIE = 'onzscore-trial-device';
function digest(value) {
  const secret = process.env.TRIAL_IDENTITY_SECRET || process.env.JWT_REFRESH_SECRET;
  if (!secret) throw new Error('Trial identity signing key unavailable');
  return createHmac('sha256', secret).update(value).digest('hex');
}
function emailHash(email) {
  let [local, domain] = email.trim().toLowerCase().split('@');
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    domain = 'gmail.com'; local = local.split('+')[0].replaceAll('.', '');
  }
  return digest(`email:${local}@${domain}`);
}
function deviceIdentity(req, res) {
  const raw = (req.headers?.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  const [id, signature] = (raw || '').split('.');
  const expected = id && /^[a-f0-9]{48}$/.test(id) ? digest(`device-cookie:${id}`) : '';
  const valid = expected && /^[a-f0-9]{64}$/.test(signature || '') && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  const value = valid ? id : randomBytes(24).toString('hex');
  if (!valid) res.cookie(COOKIE, `${value}.${digest(`device-cookie:${value}`)}`, {
    httpOnly: true, secure: process.env.NODE_ENV !== 'development', sameSite: 'lax', path: '/', maxAge: 180 * 86400000,
  });
  return digest(`device:${value}`);
}
module.exports = { digest, emailHash, deviceIdentity };
