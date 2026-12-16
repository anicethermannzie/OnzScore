'use strict';

const { SendEmailCommand } = require('@aws-sdk/client-ses');
const { getSesClient, getSenderEmail } = require('../config/email');
const { render } = require('./emailTemplates');
const { recipientTag, describeError } = require('../utils/emailAddress');
const logger = require('../utils/logger');

/**
 * The one place that sends e-mail: password reset, address verification and new-device codes.
 * Controllers ask for a message by kind; the language comes from the account.
 *
 * Two transports:
 *   - development and tests: the message is written to the log and nothing is sent. This is the
 *     only place a code may appear in a log, and only because nothing leaves the machine.
 *   - everywhere else (staging, production): Amazon SES.
 * A failed send throws after writing an explicit error line (see explain) so the cause is visible
 * in production. Callers decide what the visitor sees; the line never holds the address or a code.
 */

const useLogTransport = () => ['development', 'test'].includes(process.env.NODE_ENV);

/** Best guess at why a send failed, and what to look at. Never includes the address. */
function explain(err) {
  const name = err && err.name ? String(err.name) : 'Error';
  const message = String((err && err.message) || '');
  if (/is not configured/i.test(message)) {
    return { cause: 'config_missing', hint: 'AWS_REGION or EMAIL_FROM is missing from the environment of auth-service.' };
  }
  if (/not verified|MessageRejected|sandbox/i.test(`${name} ${message}`)) {
    return { cause: 'ses_rejected', hint: 'SES refused the message: the sender (EMAIL_FROM) or, in sandbox mode, the recipient is not a verified identity in this region.' };
  }
  if (/credentials|CredentialsProviderError|AccessDenied|UnrecognizedClient|InvalidClientTokenId|SignatureDoesNotMatch/i.test(`${name} ${message}`)) {
    return { cause: 'credentials', hint: 'The task has no usable AWS credentials or its role may not send with SES.' };
  }
  if (/Throttl|Rate exceeded|Sending quota|DailyQuota/i.test(`${name} ${message}`)) {
    return { cause: 'throttled', hint: 'SES is throttling or the sending quota is used up.' };
  }
  if (/ENOTFOUND|ETIMEDOUT|ECONNREFUSED|ECONNRESET|EAI_AGAIN|socket hang up/i.test(message)) {
    return { cause: 'network', hint: 'auth-service could not reach the SES endpoint.' };
  }
  return { cause: 'unknown', hint: 'See errorName and detail.' };
}

async function deliver(kind, to, { subject, text }) {
  if (useLogTransport()) {
    logger.info('E-mail not sent (log transport)', { kind, to, subject, text });
    return;
  }
  try {
    await getSesClient().send(new SendEmailCommand({
      Source: getSenderEmail(),
      Destination: { ToAddresses: [to] },
      Message: { Subject: { Data: subject }, Body: { Text: { Data: text } } },
    }));
  } catch (err) {
    const { cause, hint } = explain(err);
    logger.error('E-mail send failed', {
      kind,
      cause,
      hint,
      recipient: recipientTag(to),
      errorName: err && err.name,
      errorCode: err && (err.Code || err.code),
      httpStatus: err && err.$metadata && err.$metadata.httpStatusCode,
      detail: describeError(err).message, // no address, no link, no token
    });
    throw err;
  }
}

const languageOf = (user) => (user && user.locale === 'en' ? 'en' : 'fr');

/** @param {{email: string, locale?: string}} user */
function sendEmailVerificationCode(user, code) {
  return deliver('verify_email', user.email, render('verify_email', languageOf(user), { code }));
}

/** Signup link that starts the free trial (used while e-mailed codes are off). @param {{email: string, locale?: string}} user */
function sendTrialVerificationLink(user, url, locale) {
  return deliver('verify_link', user.email, render('verify_link', locale === 'en' || locale === 'fr' ? locale : languageOf(user), { url }));
}

/** @param {{email: string, locale?: string}} user @param {string|null} device e.g. "iPhone · Safari" */
function sendDeviceCode(user, code, device) {
  return deliver('new_device', user.email, render('new_device', languageOf(user), { code, device }));
}

/** @param {{email: string, locale?: string}} user */
function sendPasswordResetEmail(user, resetUrl) {
  return deliver('password_reset', user.email, render('password_reset', languageOf(user), { url: resetUrl }));
}

module.exports = { sendEmailVerificationCode, sendTrialVerificationLink, sendDeviceCode, sendPasswordResetEmail, explain };
