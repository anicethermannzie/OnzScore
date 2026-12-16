'use strict';

const { createHash } = require('crypto');

/** "jean.dupont@gmail.com" -> "j***@gmail.com": enough for a person to recognise their own address. */
function maskEmail(email) {
  const [local = '', domain = ''] = String(email || '').split('@');
  if (!domain) return '***';
  return `${local.slice(0, 1)}***@${domain}`;
}

/**
 * A short fingerprint of an address for the logs: two lines about the same address can be matched
 * without the address itself ever being written down.
 */
function recipientTag(email) {
  return createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex').slice(0, 10);
}

/** Remove every e-mail address from a piece of text (SES error messages quote the address). */
function stripAddresses(text) {
  return String(text || '').replace(/[^\s@<>"',;()]+@[^\s@<>"',;()]+/g, '[address]');
}

/**
 * What may be written to a log about a failure: the error's name and its message with every e-mail
 * address (through stripAddresses), link and long hexadecimal token (a verification token, a reset
 * token) removed. Never the address, the link or the token themselves.
 */
function describeError(err) {
  const message = stripAddresses(err && err.message)
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/\b[0-9a-f]{32,}\b/gi, '[token]')
    .slice(0, 300);
  return { errorName: (err && err.name) || 'Error', message };
}

module.exports = { maskEmail, recipientTag, stripAddresses, describeError };
