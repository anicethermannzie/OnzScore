'use strict';

const userModel = require('../models/userModel');
const passwordResetModel = require('../models/passwordResetModel');
const sessions = require('../models/sessionModel');
const attempts = require('../models/authAttemptModel');
const trustedDevices = require('../models/trustedDeviceModel');
const { sendPasswordResetEmail } = require('../services/mailer');
const { frontendOrigin } = require('../utils/frontendOrigin');
const { hashPassword } = require('../utils/passwordHash');
const logger = require('../utils/logger');

// At most this many reset e-mails per address per hour. The count includes
// addresses with no account, so the limit behaves the same for every address.
const FORGOT_MAX_PER_HOUR = 3;
const FORGOT_WINDOW_SECONDS = 60 * 60;

/**
 * POST /api/auth/forgot-password
 * Body: { email }
 *
 * Always responds 200 with the same generic message, whether or not the
 * email belongs to an account and whether or not sending the email actually
 * succeeded. Any difference there — a 404 for an unknown email, a 503 when
 * SES is misconfigured — is an account-enumeration side channel: an attacker
 * could tell which emails have accounts just by watching which responses
 * differ. Failures are logged for ops visibility instead of surfaced to the
 * caller.
 */
async function forgotPassword(req, res) {
  const { email } = req.body;

  // The answer goes out BEFORE any lookup, token write or e-mail send, so its
  // timing cannot depend on whether the address has an account. The work runs
  // after it; the returned promise is only there so tests can wait for it
  // (Express ignores a handler's return value).
  res.status(200).json({ message: 'If that email is registered, a password reset link has been sent.' });
  return sendResetEmailIfDue(email);
}

async function sendResetEmailIfDue(email) {
  try {
    const requests = await attempts.hit(`forgot:${email}`, FORGOT_WINDOW_SECONDS);
    if (requests > FORGOT_MAX_PER_HOUR) {
      logger.warn('forgot-password limit reached for an address; no e-mail sent');
      return;
    }

    const user = await userModel.findByEmail(email);
    if (!user) return;
    const token = await passwordResetModel.createToken(user.id);
    const resetUrl = `${frontendOrigin()}/reset-password?token=${token}`;
    await sendPasswordResetEmail(user, resetUrl);
  } catch (err) {
    // The mailer has already written the explicit cause of a failed send (never the address or the
    // link); this line says which request it was, and a failure before sending is visible too.
    logger.error('Failed to process forgot-password request', { error: err.message, errorName: err.name });
  }
}

/**
 * POST /api/auth/reset-password
 * Body: { token, password }
 *
 * Consuming the token also invalidates every other outstanding token for the
 * account (passwordResetModel.consume) and revokes every existing session
 * (sessionModel.revokeAllForUser) — a password reset is as much "kick out
 * whoever might currently hold this account" as it is "set a new password".
 */
async function resetPassword(req, res) {
  try {
    const { token, password } = req.body;

    const userId = await passwordResetModel.consume(token);
    if (userId === null) {
      return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
    }

    const passwordHash = await hashPassword(password);
    await userModel.updatePassword(userId, passwordHash);
    await sessions.revokeAllForUser(userId);
    // Remembered devices were approved with the old password. And a reset link is proof of the mailbox.
    await trustedDevices.revokeAllForUser(userId);
    await userModel.markEmailVerified(userId);

    return res.status(200).json({ message: 'Your password has been reset. Please sign in.' });
  } catch (err) {
    logger.error('Password reset failed', { error: err.message });
    return res.status(500).json({ error: 'Could not reset your password. Please try again.' });
  }
}

module.exports = { forgotPassword, resetPassword };
