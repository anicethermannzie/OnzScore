'use strict';
const users = require('../models/userModel');
const tokens = require('../models/emailVerificationModel');
const attempts = require('../models/authAttemptModel');
const { sendTrialVerificationLink } = require('../services/mailer');
const { frontendOrigin } = require('../utils/frontendOrigin');
const { digest } = require('../utils/trialIdentity');
const { describeError } = require('../utils/emailAddress');
const logger = require('../utils/logger');

async function send(user, locale) {
  const count = await attempts.hit(`verify-email:${digest(user.email)}`, 3600);
  if (count > 3) return;
  const token = await tokens.createToken(user.id);
  // URL fragments never reach access logs or Referer headers.
  await sendTrialVerificationLink(user, `${frontendOrigin()}/verify-email#token=${token}`, locale);
}
async function resend(req, res) {
  res.json({ message: 'If verification is needed, an email will be sent.' });
  try {
    const count = await attempts.hit(`verify-ip:${digest(req.ip || 'unknown')}`, 3600);
    if (count > 20) return;
    const user = await users.findByEmail(req.body.email);
    if (user?.email_verification_required) await send(user, req.body.locale);
  } catch (err) { logger.error('Could not send verification email', describeError(err)); }
}
async function verify(req, res) {
  try {
    const result = await tokens.consume(req.body.token);
    if (!result) return res.status(400).json({ error: 'This verification link is invalid or has expired.' });
    return res.json(result);
  } catch { return res.status(503).json({ error: 'Email verification is temporarily unavailable. Please try again.' }); }
}
module.exports = { send, resend, verify };
