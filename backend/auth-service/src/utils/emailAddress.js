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

module.exports = { maskEmail, recipientTag, stripAddresses };
