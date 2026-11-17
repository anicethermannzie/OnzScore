'use strict';

// The "remember this device" cookie. It holds a random token; the database keeps only its SHA-256,
// so reading the table does not let anyone pose as a remembered device.
const name = 'betaction-device';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// HttpOnly (no script can read it), Secure (HTTPS only, except in local development) and
// SameSite=Strict (never sent on a request started from another site).
const options = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV !== 'development',
  sameSite: 'strict',
  path: '/',
});

function read(req) {
  const value = ((req.headers && req.headers.cookie) || '').split(';').map((v) => v.trim()).find((v) => v.startsWith(`${name}=`));
  const token = value ? value.slice(name.length + 1) : null;
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}

function set(res, device) {
  res.cookie(name, device.token, { ...options(), expires: new Date(device.expiresAt || Date.now() + THIRTY_DAYS_MS) });
}

function clear(res) {
  res.clearCookie(name, options());
}

module.exports = { name, THIRTY_DAYS_MS, read, set, clear };
