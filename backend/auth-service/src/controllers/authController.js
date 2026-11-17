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

// One message for every way a sign-in can fail (unknown address, wrong password,
// locked address), so the response never tells an attacker which one it was.
const INVALID_CREDENTIALS = 'Invalid email or password';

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
  };
}

/**
 * POST /api/auth/register
 * Body: { username, email, password, ageConfirmed: true }
 * The validator rejects the request unless ageConfirmed is true; the model
 * records when the user confirmed being 18 or older (users.age_confirmed_at).
 */
async function register(req, res) {
  try {
    const { username, email, password } = req.body;

    const existing = await userModel.findByEmail(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await hashPassword(password);
    const user = await userModel.create({ username, email, passwordHash,
      trialEmailHash: require('../utils/trialIdentity').emailHash(email), trialDeviceHash: req.trialDeviceHash });
    // Best effort: a broken referral must never cost us the signup.
    if (req.body.referralCode) {
      try { await referralModel.attachReferrer(user.id, req.body.referralCode); }
      catch (err) { logger.warn('Referral not recorded', { error: err.message, userId: user.id }); }
    }

    res.status(201).json({
      message: 'Account created successfully',
      user: publicUser(user),
    });
    // Deliver after responding: a slow mail provider must not turn a created
    // account into a browser timeout followed by a confusing duplicate error.
    try { await require('./emailVerificationController').send(user, req.body.locale); }
    catch { logger.error('Could not send signup verification email; resend remains available'); }
    return undefined;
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

    const session = await sessions.create(user.id);
    const accessToken = generateAccessToken({
      id: user.id, email: user.email, role: user.role, sid: session.id, ...claimsFor(user),
    });
    cookie.set(res, session);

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
    const session = await sessions.resolve(cookie.read(req), true);
    if (!session) { cookie.clear(res); return res.status(401).json({ error: 'Invalid session' }); }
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
  try { return res.sendStatus(await sessions.resolve(cookie.read(req)) ? 204 : 401); }
  catch (err) { logger.error('Session check failed', { error: err.message }); return res.sendStatus(503); }
}

async function logout(req, res) {
  try {
    await sessions.revoke(cookie.read(req));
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
    await attempts.clear(key);

    return res.status(200).json({ message: 'Your password has been changed.' });
  } catch (err) {
    logger.error('Password change failed', { error: err.message, userId: req.user?.id });
    return res.status(500).json({ error: 'Could not change your password. Please try again.' });
  }
}

module.exports = { register, login, refreshToken, getProfile, session, logout, deleteAccount, changePassword };
