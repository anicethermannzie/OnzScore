'use strict';

/**
 * Entitlement claims embedded in the access token.
 *
 * prediction-service verifies the token locally with JWT_ACCESS_SECRET and reads
 * these claims to decide how much of a response to build. No network hop and no
 * shared database: the 15-minute token lifetime is the propagation delay for a
 * plan change, which is an acceptable trade for keeping the services decoupled.
 *
 * Claim names are snake_case because the consumer is Python — keep them stable,
 * they are a cross-service contract. Any change here must ship with a matching
 * change in prediction-service/src/middleware/auth.py.
 *
 * PRODUCT DECISION (2026-10-31, reverses 2026-09-14): every new account gets a
 * 3-day VIP trial, no card. During the trial the user sees everything a VIP
 * sees; the authoritative check is sessionModel.activeForClaims. `plan` in
 * claims and in /billing/status stays the PAID plan, so a trial user is still
 * offered checkout.
 */

const TRIAL_GRANTS_VIP = true;

/**
 * Build the entitlement half of a token payload from a user row.
 * @param {object} user - row from userModel (needs plan, trial_ends_at)
 */
function claimsFor(user) {
  const trialEndsAt = user.trial_ends_at ? new Date(user.trial_ends_at).toISOString() : null;
  return { plan: planFor(user), trial_ends_at: trialEndsAt };
}

/**
 * The user's plan for display and token claims: users.plan (Stripe) or an
 * active Mobile Money VIP pass (user.vip_pass_until, see userModel). The
 * authoritative check is sessionModel.activeForClaims, which applies the same
 * rule in SQL.
 * @returns {'vip'|'free'}
 */
function planFor(user, now = new Date()) {
  if (user.plan === 'vip') return 'vip';
  if (user.vip_pass_until && new Date(user.vip_pass_until) > now) return 'vip';
  return 'free';
}

/**
 * Resolve what a set of claims is actually allowed to see right now.
 * Mirrored by resolve_plan() in prediction-service/src/middleware/auth.py.
 * @returns {'vip'|'free'}
 */
function effectivePlan({ plan, trial_ends_at: trialEndsAt } = {}) {
  if (plan === 'vip') return 'vip';
  if (TRIAL_GRANTS_VIP && trialEndsAt && new Date(trialEndsAt) > new Date()) return 'vip';
  return 'free';
}

module.exports = { claimsFor, planFor, effectivePlan, TRIAL_GRANTS_VIP };
