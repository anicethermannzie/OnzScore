'use strict';

const { SESClient } = require('@aws-sdk/client-ses');
const logger = require('../utils/logger');

/**
 * SES client, initialized lazily — same reasoning as config/stripe.js: a
 * missing/misconfigured mailer should only break forgot-password, not take
 * down login and session handling for everyone. Each caller handles a thrown
 * error itself rather than this module crashing the process.
 *
 * No explicit credentials are passed to the SESClient constructor — the AWS
 * SDK's default credential provider chain resolves them: an IAM task role in
 * ECS (the production target per the Terraform modules), or
 * AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY from the environment for local dev.
 * Hardcoding a credentials block here would be a second, easier-to-leak path
 * to the same secret.
 */

let client = null;

function getSesClient() {
  if (client) return client;

  const region = process.env.AWS_REGION;
  if (!region) {
    throw new Error('AWS_REGION is not configured');
  }

  client = new SESClient({ region });
  return client;
}

/** The SES-verified "From" address. Must be a verified identity in the configured SES account/region. */
function getSenderEmail() {
  const sender = process.env.EMAIL_FROM;
  if (!sender) {
    throw new Error('EMAIL_FROM is not configured');
  }
  return sender;
}

/**
 * Log (not throw) at boot if email is unconfigured — same pattern as
 * stripe.warnIfUnconfigured, called alongside it in server.js. Sending itself
 * lives in services/mailer.js (one module for every e-mail the service sends).
 */
function warnIfUnconfigured() {
  if (['development', 'test'].includes(process.env.NODE_ENV)) return; // the log transport needs no SES
  const missing = ['AWS_REGION', 'EMAIL_FROM'].filter((name) => !process.env[name]);
  if (missing.length > 0) {
    logger.warn('E-mail is not configured: password reset (and, when ACCOUNT_EMAIL_CODES_ENABLED=true, address verification and new-device codes) cannot be sent', { missing });
  }
}

module.exports = { getSesClient, getSenderEmail, warnIfUnconfigured };
