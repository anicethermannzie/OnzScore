'use strict';

const challenges = require('../models/challengeModel');
const attempts = require('../models/authAttemptModel');
const mailer = require('./mailer');
const otp = require('../utils/otp');
const { maskEmail } = require('../utils/emailAddress');
const logger = require('../utils/logger');

const CODES_WINDOW_SECONDS = 60 * 60;

/** Too many code e-mails for one account in an hour: the same cap whatever asks for them. */
class CodeLimitError extends Error {
  constructor() { super('Too many codes requested'); this.name = 'CodeLimitError'; }
}

/** Count one code e-mail for this account; throw once the hourly cap is passed. */
async function takeCodeBudget(userId) {
  const sent = await attempts.hit(`codes:${userId}`, CODES_WINDOW_SECONDS);
  if (sent > otp.MAX_CODE_EMAILS_PER_HOUR) throw new CodeLimitError();
}

/** Send the e-mail that matches a request. Throws if it cannot leave. */
function sendCode(user, purpose, code, device) {
  return purpose === 'verify_email'
    ? mailer.sendEmailVerificationCode(user, code)
    : mailer.sendDeviceCode(user, code, device);
}

/**
 * Open a request ("verify this address" / "approve this device"), e-mail the code, and describe it
 * for the client. If the e-mail cannot be sent the request still exists and `emailSent` is false:
 * the client shows "we could not send the code" with "Resend the code", which works at once.
 *
 * @param {{id: number, email: string, locale?: string}} user
 * @param {'verify_email'|'new_device'} purpose
 * @param {{device?: string|null}} [options] device label shown in the e-mail
 */
async function issue(user, purpose, { device = null } = {}) {
  await takeCodeBudget(user.id);
  const challenge = await challenges.create(user.id, purpose);
  let emailSent = true;
  try {
    await sendCode(user, purpose, challenge.code, device);
  } catch (err) {
    // The mailer already wrote the explicit cause; the code is not in this line, nor is the address.
    emailSent = false;
    await challenges.markSendFailed(challenge.id);
    logger.warn('Code e-mail not sent; the person can ask for it again', { purpose, userId: user.id });
  }
  if (Math.random() < 0.01) void challenges.purgeOld().catch(() => {});
  return {
    status: 'verification_required',
    purpose,
    challengeId: challenge.id,
    emailHint: maskEmail(user.email),
    emailSent,
    expiresInSeconds: otp.CODE_TTL_MINUTES * 60,
    resendAfterSeconds: emailSent ? otp.RESEND_SECONDS : 0,
  };
}

module.exports = { CodeLimitError, takeCodeBudget, sendCode, issue };
