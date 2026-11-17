'use strict';

const logger = require('../utils/logger');

/**
 * ACCOUNT_EMAIL_CODES_ENABLED: are the e-mailed codes required?
 *
 *   false (default, also when the variable is absent or empty): sign-in and registration work exactly as
 *     before this feature: a correct password opens the session, nothing is e-mailed.
 *   true: a new account must verify its address and an unknown device must enter a code (migrations
 *     016-018, services/challengeService.js). This needs working e-mail (AWS_REGION and EMAIL_FROM with
 *     SES out of sandbox): without it, nobody can sign in from a new device.
 *
 * Only the exact word `true` (any case) turns it on. `1`, `yes` or a typo mean false: a switch that
 * guards a lock-out risk must never be turned on by accident.
 *
 * Read at every call, so tests (and a restart after changing the variable) see the current value.
 * Turning it off again needs no migration: accounts keep their verification state, and accounts created
 * while it was off are simply asked to verify the first time it is on.
 */
function emailCodesEnabled(env = process.env) {
  return String(env.ACCOUNT_EMAIL_CODES_ENABLED || '').trim().toLowerCase() === 'true';
}

/** One line at boot that says which mode the service is in, and warns when the value looks like a typo. */
function logEmailCodesState(env = process.env) {
  const raw = String(env.ACCOUNT_EMAIL_CODES_ENABLED || '').trim();
  const enabled = emailCodesEnabled(env);
  if (raw && !['true', 'false'].includes(raw.toLowerCase())) {
    logger.warn('ACCOUNT_EMAIL_CODES_ENABLED has an unexpected value and is treated as false: use exactly true or false', { value: raw });
  }
  const missing = ['AWS_REGION', 'EMAIL_FROM'].filter((name) => !env[name]);
  if (enabled && missing.length > 0 && !['development', 'test'].includes(env.NODE_ENV)) {
    logger.error('E-mail codes are REQUIRED but e-mail is not configured: new accounts and new devices cannot sign in', { missing });
  }
  logger.info('Account e-mail codes', { enabled });
}

module.exports = { emailCodesEnabled, logEmailCodesState };
