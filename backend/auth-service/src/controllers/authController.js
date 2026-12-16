const bcrypt = require('bcryptjs');
const userModel = require('../models/userModel');
const subscriptionModel = require('../models/subscriptionModel');
const referralModel = require('../models/referralModel');
const { generateAccessToken } = require('../utils/jwt');
const sessions = require('../models/sessionModel');
const cookie = require('../utils/sessionCookie');
const { claimsFor, planFor } = require('../utils/entitlements');
const { getStripeClient } = require('../config/stripe');
const logger = require('../utils/logger');
const attempts = require('../models/authAttemptModel');
const { DUMMY_HASH, hashPassword, needsRehash } = require('../utils/passwordHash');
const challenges = require('../models/challengeModel');
const trustedDevices = require('../models/trustedDeviceModel');
const challengeService = require('../services/challengeService');
const deviceCookie = require('../utils/deviceCookie');
const { deviceLabel } = require('../utils/deviceLabel');
const otp = require('../utils/otp');
const { emailCodesEnabled } = require('../config/features');
const { describeError } = require('../utils/emailAddress');

// One message for every way a sign-in can fail (unknown address, wrong password,
// locked address), so the response never tells an attacker which one it was.
const INVALID_CREDENTIALS = 'Invalid email or password';
// Shown to the person whose session a third sign-in pushed out. The client translates it.
const SESSION_REPLACED = 'Your account was opened on another device.';
const TOO_MANY_CODES = 'Too many codes were requested. Please try again later.';

/** Shape the user object returned to the client. Never leak password_hash. */
function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    plan: planFor(user),
    vipPassUntil: user.vip_pass_until ?? null,
    trialEndsAt: user.trial_ends_at ?? null,
    emailVerificationRequired: Boolean(user.email_verification_required),
    createdAt: user.created_at,
    emailVerified: Boolean(user.email_verified_at),
    locale: user.locale === 'en' ? 'en' : 'fr',
  };
}

/** The person's browser, as a short label ("iPhone · Safari"), from the User-Agent. */
const deviceOf = (req) => deviceLabel(req.headers && req.headers['user-agent']);

/**
 * Open a session for a user whose identity is fully proven (password and, when needed, e-mail code):
 * cookie, access token, and the "remember this device" cookie if they asked for it.
 */
async function openSession(req, res, user, { rememberDevice = false } = {}) {
  const label = deviceOf(req);
  const session = await sessions.create(user.id, { deviceLabel: label });
  const accessToken = generateAccessToken({
    id: user.id, email: user.email, role: user.role, sid: session.id, ...claimsFor(user),
  });
  cookie.set(res, session);
  if (rememberDevice) {
    const device = await trustedDevices.issue(user.id, label);
    deviceCookie.set(res, device);
  }
  return accessToken;
}

/**
 * POST /api/auth/register
 * Body: { username, email, password, ageConfirmed: true }
 * The validator rejects the request unless ageConfirmed is true; the model
 * records when the user confirmed being 18 or older (users.age_confirmed_at).
 */
async function register(req, res) {
  try {
    const { username, email, password, locale } = req.body;

    const existing = await userModel.findByEmail(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await hashPassword(password);
    const user = await userModel.create({ username, email, passwordHash, locale,
      trialEmailHash: require('../utils/trialIdentity').emailHash(email), trialDeviceHash: req.trialDeviceHash });
    // Best effort: a broken referral must never cost us the signup.
    if (req.body.referralCode) {
      try { await referralModel.attachReferrer(user.id, req.body.referralCode); }
      catch (err) { logger.warn('Referral not recorded', { error: err.message, userId: user.id }); }
    }

    // Codes switched off (ACCOUNT_EMAIL_CODES_ENABLED, default): no code. The account is created, and the
    // signup link (trial verification) is e-mailed after the response: a slow mail provider must not turn a
    // created account into a browser timeout followed by a confusing duplicate error. A failed send is
    // logged by the mailer (cause, never the address or the link) and "resend" stays available.
    if (!emailCodesEnabled()) {
      res.status(201).json({ message: 'Account created successfully', user: publicUser(user) });
      try { await require('./emailVerificationController').send(user, locale); }
      catch (err) { logger.error('Could not send signup verification email; resend remains available', describeError(err)); }
      return undefined;
    }

    // Codes switched on: the 6-digit code is the verification (it also claims the eligible trial, see
    // userModel.markEmailVerified), so no second e-mail with a link is sent. The account cannot reach the
    // signed-in pages until the address is verified: the client sends the person to the code screen.
    let challenge;
    try {
      challenge = await challengeService.issue(user, 'verify_email');
    } catch (err) {
      if (err instanceof challengeService.CodeLimitError) return res.status(429).json({ error: TOO_MANY_CODES, code: 'too_many_codes' });
      throw err;
    }

    return res.status(201).json({
      message: 'Account created successfully',
      user: publicUser(user),
      ...challenge,
    });
  } catch (err) {
    // The unique index is the real guard against duplicate accounts; the check
    // above can lose a race between two concurrent signups.
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account with this email or username already exists' });
    }
    logger.error('Registration failed', { error: err.message });
    return res.status(500).json({ error: 'Failed to create account' });
  }
}

/**
 * POST /api/auth/login
 * Body: { email, password }
 */
async function login(req, res) {
  try {
    const { email, password } = req.body;

    // Failures are counted per address, known or not: a lock that only existed
    // for real accounts would itself reveal which addresses are registered.
    const key = `login:${email}`;
    const locked = await attempts.isLocked(key);
    const user = await userModel.findByEmail(email);

    // Exactly one bcrypt comparison on every path, against a fixed dummy hash
    // when there is no usable account, so unknown, locked and wrong-password
    // sign-ins take the same time.
    const usable = !locked && user;
    const passwordMatch = await bcrypt.compare(password, usable ? user.password_hash : DUMMY_HASH);
    if (!usable || !passwordMatch) {
      // While locked nothing is recorded: otherwise every attempt would extend
      // and escalate the lock, handing an attacker a way to keep an owner out.
      if (!locked) await attempts.registerFailure(key);
      return res.status(401).json({ error: INVALID_CREDENTIALS });
    }

    await attempts.clear(key);
    // Progressive upgrade: this is the only moment the plaintext is available.
    // A failure here must never block a sign-in that already succeeded.
    if (needsRehash(user.password_hash)) {
      try {
        await userModel.updatePassword(user.id, await hashPassword(password));
      } catch (err) {
        logger.warn('Password rehash failed', { error: err.message, userId: user.id });
      }
    }

    // A correct password is not enough: the address must be verified (existing accounts are asked
    // now, at their next sign-in), and an unknown device must be approved with an e-mailed code.
    // A remembered device (cookie, 30 days) skips the second step only.
    // Skipped entirely while the codes are switched off (ACCOUNT_EMAIL_CODES_ENABLED).
    let purpose = null;
    if (emailCodesEnabled()) {
      if (!user.email_verified_at) purpose = 'verify_email';
      else if (!await trustedDevices.isTrusted(user.id, deviceCookie.read(req))) purpose = 'new_device';
    }
    if (purpose) {
      try {
        const challenge = await challengeService.issue(user, purpose, { device: deviceOf(req) });
        return res.status(202).json({ message: 'Verification required', ...challenge });
      } catch (err) {
        if (err instanceof challengeService.CodeLimitError) return res.status(429).json({ error: TOO_MANY_CODES, code: 'too_many_codes' });
        throw err;
      }
    }

    const accessToken = await openSession(req, res, user);
    return res.status(200).json({
      message: 'Login successful',
      user: publicUser(user),
      accessToken,
    });
  } catch (err) {
    logger.error('Login failed', { error: err.message });
    return res.status(500).json({ error: 'Login failed' });
  }
}

/**
 * POST /api/auth/refresh-token
 * Refresh credential is read only from the HttpOnly session cookie.
 */
async function refreshToken(req, res) {
  try {
    const token = cookie.read(req);
    const session = await sessions.resolve(token, true);
    if (!session) {
      const replaced = await sessions.endReason(token) === 'replaced';
      cookie.clear(res);
      return res.status(401).json(replaced ? { error: SESSION_REPLACED, code: 'session_replaced' } : { error: 'Invalid session' });
    }
    const user = await userModel.findById(session.user_id);
    if (!user) { cookie.clear(res); return res.status(401).json({ error: 'Invalid session' }); }
    cookie.set(res, session);
    // Re-read from the database rather than carrying claims forward, so a plan
    // change takes effect on the next refresh instead of the next login.
    return res.json({
      user: publicUser(user),
      accessToken: generateAccessToken({
        id: user.id, email: user.email, role: user.role, sid: session.id, ...claimsFor(user),
      }),
    });
  } catch (err) {
    logger.error('Refresh failed', { error: err.message });
    return res.status(503).json({ error: 'Session service unavailable' });
  }
}

async function session(req, res) {
  try {
    const token = cookie.read(req);
    if (await sessions.resolve(token)) return res.sendStatus(204);
    // The signed-in pages redirect to the sign-in page on a 401; this header lets them say why.
    if (await sessions.endReason(token) === 'replaced') res.set('X-Session-End', 'replaced');
    return res.sendStatus(401);
  } catch (err) { logger.error('Session check failed', { error: err.message }); return res.sendStatus(503); }
}

async function logout(req, res) {
  try {
    await sessions.revoke(cookie.read(req), 'logout');
    cookie.clear(res);
    return res.sendStatus(204);
  } catch (err) {
    logger.error('Logout failed', { error: err.message });
    return res.status(503).json({ error: 'Logout failed; please retry' });
  }
}

/**
 * GET /api/auth/profile
 * Requires: Authorization: Bearer <accessToken>
 */
async function getProfile(req, res) {
  try {
    const user = await userModel.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.status(200).json({ user: publicUser(user) });
  } catch (err) {
    logger.error('Profile lookup failed', { error: err.message });
    return res.status(500).json({ error: 'Could not retrieve profile' });
  }
}

/**
 * DELETE /api/auth/account
 * Body: { password }
 * Requires: Authorization: Bearer <accessToken>
 *
 * Permanently deletes the account. Order matters: any live Stripe
 * subscription is canceled BEFORE the user row is deleted, not after. If the
 * Stripe cancel call fails, the account is left intact and the delete fails —
 * the alternative (delete first) risks an orphaned Stripe subscription that
 * keeps charging a card with no account left to manage or cancel it from.
 */
async function deleteAccount(req, res) {
  try {
    const { password } = req.body;

    // req.user comes from the JWT, which does not carry password_hash — look
    // the row up fresh so the comparison is against the current hash, not a
    // stale claim from whenever the token was issued.
    const user = await userModel.findByEmail(req.user.email);
    if (!user) {
      return res.status(404).json({ error: 'Account not found' });
    }

    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      return res.status(401).json({ error: 'Incorrect password' });
    }

    const activeSubscriptionId = await subscriptionModel.findActiveStripeSubscriptionId(user.id);
    if (activeSubscriptionId) {
      try {
        const stripe = getStripeClient();
        await stripe.subscriptions.cancel(activeSubscriptionId);
      } catch (err) {
        logger.error('Failed to cancel Stripe subscription before account deletion', {
          error: err.message, userId: user.id, stripeSubscriptionId: activeSubscriptionId,
        });
        return res.status(502).json({
          error: 'Could not cancel your active subscription. Please try again, or manage your subscription first.',
        });
      }
    }

    await userModel.remove(user.id);
    cookie.clear(res);
    return res.sendStatus(204);
  } catch (err) {
    logger.error('Account deletion failed', { error: err.message, userId: req.user?.id });
    return res.status(500).json({ error: 'Failed to delete account' });
  }
}

/**
 * POST /api/auth/change-password
 * Body: { currentPassword, newPassword }
 * Requires: Authorization: Bearer <accessToken>
 *
 * Every other session is revoked (a session someone else may hold must not
 * survive the change); the one making the request stays signed in. Wrong
 * current passwords are counted like failed sign-ins, under their own key, so a
 * stolen access token cannot be used to guess the password, and so abusing this
 * route cannot lock the owner out of signing in.
 */
async function changePassword(req, res) {
  try {
    const { currentPassword, newPassword } = req.body;
    const key = `change:${req.user.id}`;

    if (await attempts.isLocked(key)) {
      return res.status(429).json({ error: 'Too many incorrect attempts. Please try again later.' });
    }

    const user = await userModel.findByEmail(req.user.email);
    if (!user) {
      return res.status(404).json({ error: 'Account not found' });
    }

    const passwordMatch = await bcrypt.compare(currentPassword, user.password_hash);
    if (!passwordMatch) {
      await attempts.registerFailure(key);
      return res.status(401).json({ error: 'Incorrect password' });
    }

    await userModel.updatePassword(user.id, await hashPassword(newPassword));
    await sessions.revokeOthers(user.id, req.user.sid);
    // Remembered devices were approved with the old password: every one is forgotten, this browser too.
    await trustedDevices.revokeAllForUser(user.id);
    deviceCookie.clear(res);
    await attempts.clear(key);

    return res.status(200).json({ message: 'Your password has been changed.' });
  } catch (err) {
    logger.error('Password change failed', { error: err.message, userId: req.user?.id });
    return res.status(500).json({ error: 'Could not change your password. Please try again.' });
  }
}

const CODE_ERRORS = {
  not_found: { status: 400, code: 'invalid_challenge', error: 'This request is no longer valid. Please sign in again.' },
  used: { status: 400, code: 'invalid_challenge', error: 'This request is no longer valid. Please sign in again.' },
  expired: { status: 410, code: 'expired_code', error: 'This code has expired. Ask for a new one.' },
  too_many_attempts: { status: 429, code: 'too_many_attempts', error: 'Too many incorrect attempts. Ask for a new code.' },
  invalid: { status: 400, code: 'invalid_code', error: 'Incorrect code.' },
};
const NOT_FOUND_BODY = { error: CODE_ERRORS.not_found.error, code: CODE_ERRORS.not_found.code };

/**
 * POST /api/auth/verify-code
 * Body: { challengeId, code, rememberDevice? }
 * Finishes a registration or a sign-in from a new device: a correct code opens the session (and,
 * if asked, remembers this device for 30 days). A code works once, for 15 minutes, 5 attempts.
 */
async function verifyCode(req, res) {
  try {
    const { challengeId, code, rememberDevice } = req.body;

    const ownerId = await challenges.ownerOf(challengeId);
    if (ownerId === null) return res.status(400).json(NOT_FOUND_BODY);

    // Wrong codes are also counted per account across requests, like wrong passwords: asking for a
    // fresh code does not hand an attacker a fresh set of guesses.
    const key = `verify:${ownerId}`;
    if (await attempts.isLocked(key)) {
      return res.status(429).json({ error: CODE_ERRORS.too_many_attempts.error, code: 'too_many_attempts' });
    }

    const result = await challenges.verify(challengeId, code);
    if (!result.ok) {
      if (result.reason === 'invalid') await attempts.registerFailure(key);
      const failure = CODE_ERRORS[result.reason] || CODE_ERRORS.invalid;
      return res.status(failure.status).json({
        error: failure.error, code: failure.code,
        ...(result.attemptsLeft !== undefined ? { attemptsLeft: result.attemptsLeft } : {}),
      });
    }

    await attempts.clear(key);
    if (result.purpose === 'verify_email') await userModel.markEmailVerified(result.userId);
    const user = await userModel.findById(result.userId);
    if (!user) return res.status(400).json(NOT_FOUND_BODY);

    const accessToken = await openSession(req, res, user, { rememberDevice: Boolean(rememberDevice) });
    return res.status(200).json({ message: 'Verified', user: publicUser(user), accessToken });
  } catch (err) {
    logger.error('Code verification failed', { error: err.message });
    return res.status(500).json({ error: 'Could not verify the code. Please try again.' });
  }
}

/**
 * POST /api/auth/resend-code
 * Body: { challengeId }
 * "Renvoyer le code": at most once a minute, six times per request, ten e-mails per account per hour.
 */
async function resendCode(req, res) {
  try {
    const { challengeId } = req.body;
    const ownerId = await challenges.ownerOf(challengeId);
    if (ownerId === null) return res.status(400).json(NOT_FOUND_BODY);

    const result = await challenges.resend(challengeId);
    if (!result.ok) {
      if (result.reason === 'too_soon') {
        return res.set('Retry-After', String(result.retryAfter)).status(429)
          .json({ error: 'Please wait before asking for another code.', code: 'resend_too_soon', retryAfter: result.retryAfter });
      }
      if (result.reason === 'too_many_sends') {
        return res.status(429).json({ error: 'No more codes can be sent for this request. Please sign in again.', code: 'too_many_sends' });
      }
      return res.status(400).json(NOT_FOUND_BODY);
    }

    try {
      await challengeService.takeCodeBudget(result.userId);
      await challengeService.sendCode({ email: result.email, locale: result.locale }, result.purpose, result.code, deviceOf(req));
    } catch (err) {
      await challenges.markSendFailed(challengeId);
      if (err instanceof challengeService.CodeLimitError) return res.status(429).json({ error: TOO_MANY_CODES, code: 'too_many_codes' });
      return res.status(503).json({ error: 'We could not send the code. Please try again in a few minutes.', code: 'email_unavailable' });
    }
    return res.status(200).json({ status: 'sent', resendAfterSeconds: otp.RESEND_SECONDS, expiresInSeconds: otp.CODE_TTL_MINUTES * 60 });
  } catch (err) {
    logger.error('Resend code failed', { error: err.message });
    return res.status(500).json({ error: 'Could not send a new code. Please try again.' });
  }
}

/** GET /api/auth/sessions: the devices currently signed in, for the profile. Requires a Bearer token. */
async function listSessions(req, res) {
  try {
    const rows = await sessions.list(req.user.id);
    return res.status(200).json({
      maxSessions: sessions.MAX_ACTIVE_SESSIONS,
      sessions: rows.map((row) => ({
        id: row.id,
        deviceLabel: row.device_label,
        createdAt: row.created_at,
        lastSeenAt: row.last_seen_at,
        current: row.id === req.user.sid,
      })),
    });
  } catch (err) {
    logger.error('Session list failed', { error: err.message, userId: req.user?.id });
    return res.status(500).json({ error: 'Could not load your devices.' });
  }
}

/** DELETE /api/auth/sessions/:id: sign one device out. The current one signs out with /logout. */
async function revokeSession(req, res) {
  try {
    if (req.params.id === req.user.sid) {
      return res.status(400).json({ error: 'Use sign out to end the current session.', code: 'current_session' });
    }
    const ended = await sessions.revokeOne(req.user.id, req.params.id, 'user');
    return ended ? res.sendStatus(204) : res.status(404).json({ error: 'Device not found.' });
  } catch (err) {
    logger.error('Session revoke failed', { error: err.message, userId: req.user?.id });
    return res.status(500).json({ error: 'Could not sign that device out.' });
  }
}

/** POST /api/auth/sessions/revoke-others: sign every other device out. */
async function revokeOtherSessions(req, res) {
  try {
    const revoked = await sessions.revokeOthers(req.user.id, req.user.sid, 'user');
    return res.status(200).json({ revoked });
  } catch (err) {
    logger.error('Session revoke-others failed', { error: err.message, userId: req.user?.id });
    return res.status(500).json({ error: 'Could not sign the other devices out.' });
  }
}

module.exports = {
  register, login, refreshToken, getProfile, session, logout, deleteAccount, changePassword,
  verifyCode, resendCode, listSessions, revokeSession, revokeOtherSessions,
};
