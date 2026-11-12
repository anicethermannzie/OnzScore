'use strict';

const { pool } = require('../config/database');
const logger = require('../utils/logger');
const { grantRewardForFirstPayment } = require('./referralModel');

/**
 * DB access for billing. Kept separate from userModel because it is read/
 * written only by billingController — nothing else in the request lifecycle
 * touches these tables.
 */

/** Set (or confirm) the Stripe customer id for a user. Idempotent. */
async function setStripeCustomerId(userId, stripeCustomerId) {
  await pool.query(
    `UPDATE users SET stripe_customer_id = $2, updated_at = NOW() WHERE id = $1`,
    [userId, stripeCustomerId]
  );
}

/**
 * Store the Stripe customer id only if the user has none yet, and return the id
 * that is stored afterwards. Two concurrent checkouts both create a customer;
 * the second write must not overwrite the first, or one customer is orphaned
 * and the user's history splits across two.
 * @returns {Promise<string|null>} null when the user does not exist
 */
async function setStripeCustomerIdIfUnset(userId, stripeCustomerId) {
  const { rows } = await pool.query(
    `UPDATE users SET stripe_customer_id = COALESCE(stripe_customer_id, $2), updated_at = NOW()
      WHERE id = $1 RETURNING stripe_customer_id`,
    [userId, stripeCustomerId]
  );
  return rows[0]?.stripe_customer_id ?? null;
}

/** @returns {Promise<string|null>} */
async function getStripeCustomerId(userId) {
  const { rows } = await pool.query(
    `SELECT stripe_customer_id FROM users WHERE id = $1`,
    [userId]
  );
  return rows[0]?.stripe_customer_id ?? null;
}

/**
 * Find the internal user id for a Stripe customer id.
 * Used by webhook handlers, which only carry Stripe ids.
 */
async function findUserIdByStripeCustomerId(stripeCustomerId) {
  const { rows } = await pool.query(
    `SELECT id FROM users WHERE stripe_customer_id = $1`,
    [stripeCustomerId]
  );
  return rows[0]?.id ?? null;
}

/** Explicit plan changes; a downgrade also fences existing subscriptions. */
async function setPlan(client, userId, plan) {
  await client.query(
    `UPDATE users SET plan = $2, updated_at = NOW() WHERE id = $1`,
    [userId, plan]
  );
  if (plan === 'free') await client.query(`UPDATE subscriptions SET entitlement_revoked=TRUE,retry_eligible=FALSE,
    first_payment_failed_at=NULL,payment_grace_until=NULL,grace_invoice_id=NULL WHERE user_id=$1`, [userId]);
  // An explicit downgrade also ends any Mobile Money VIP pass.
  if (plan === 'free') await client.query(`UPDATE vip_passes SET revoked_at=NOW()
    WHERE user_id=$1 AND revoked_at IS NULL AND ends_at>NOW()`, [userId]);
}

/** Signature-verified billing transitions, inside the webhook transaction.
 * Lock user before subscription so concurrent events share one ordering fence.
 * Equal-second status/failure events are conservatively ignored; terminal events
 * win ties. A missed first-attempt event never receives a new 72-hour window.
 */
async function applyBillingEvent(client, change) {
  const { userId, stripeSubscriptionId, created, kind } = change;
  if (!Number.isSafeInteger(created) || created <= 0) throw new Error('Missing billing event ordering data');
  const { rows: users } = await client.query('SELECT plan,clock_timestamp() AS now FROM users WHERE id=$1 FOR UPDATE', [userId]);
  if (!users.length) return;
  const now = new Date(users[0].now);
  if (created * 1000 > now.getTime()) throw new Error('Invalid billing event time');
  const { rows } = await client.query('SELECT * FROM subscriptions WHERE stripe_subscription_id=$1 FOR UPDATE', [stripeSubscriptionId]);
  const previous = rows[0];
  if (previous && previous.user_id !== userId) throw new Error('Subscription ownership mismatch');
  if (previous && change.stripeCustomerId !== previous.stripe_customer_id) return;
  const terminal = kind === 'deleted' || ['canceled', 'unpaid'].includes(change.status);
  const validPeriod = change.currentPeriodEnd instanceof Date && Number.isFinite(change.currentPeriodEnd.getTime());
  if (!terminal && kind !== 'failed' && ['active', 'trialing'].includes(change.status) && !validPeriod) {
    // Unverifiable period: this is incomplete evidence, never a downgrade. Change
    // nothing, and leave the ordering fence alone so a later valid event applies.
    // A paid confirmation, or the first row for a subscription, is retried by
    // Stripe (rollback releases the event claim) instead of being acknowledged.
    if (kind === 'paid' || !previous) throw new Error('Subscription period is not verifiable');
    logger.warn('Ignored subscription update without a verifiable period', { stripeSubscriptionId });
    return;
  }
  // Stripe emits the past_due update and the first renewal failure in one second,
  // in either delivery order. Exactly one equal-second failure is admitted: the
  // subscription's last applied event must be a nonterminal past_due update that
  // left it eligible with no grace yet, and nothing may have revoked it. Paid,
  // terminal, revoked, already-graced and unrecorded (NULL) states never qualify.
  const sameSecondFirstFailure = kind === 'failed' && previous?.billing_event_kind === 'updated' &&
    previous.status === 'past_due' && previous.retry_eligible === true && !previous.entitlement_revoked &&
    !previous.first_payment_failed_at && !previous.payment_grace_until && !previous.grace_invoice_id;
  if (previous?.billing_event_created && (created < Number(previous.billing_event_created) ||
      (created === Number(previous.billing_event_created) && !terminal && kind !== 'paid' && !sameSecondFirstFailure))) return;
  if (previous && ['canceled', 'unpaid'].includes(previous.status) && !terminal) return;
  if (previous?.entitlement_revoked && !terminal) return;
  // users.plan = 'free' is an explicit downgrade unless billing itself wrote it:
  // billing_plan records what the state machine last wrote (migration 008). NULL
  // (legacy or older writers) is ambiguous and keeps the fail-closed reading.
  if (previous && users[0].plan === 'free' && previous.billing_plan !== 'free' &&
      (['active', 'trialing'].includes(previous.status) || previous.retry_eligible) && !terminal) {
    // A manual authoritative downgrade cannot be undone by subscription traffic.
    await client.query('UPDATE subscriptions SET entitlement_revoked=TRUE WHERE stripe_subscription_id=$1', [stripeSubscriptionId]);
    return;
  }
  // Never let an old subscription change the current subscription's user plan.
  const { rows: latest } = await client.query('SELECT stripe_subscription_id,billing_event_created,created_at FROM subscriptions WHERE user_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1', [userId]);
  if (previous && latest[0]?.stripe_subscription_id !== stripeSubscriptionId) return;
  if (!previous && latest.length) {
    const fence = latest[0].billing_event_created ? Number(latest[0].billing_event_created)
      : Math.floor(new Date(latest[0].created_at).getTime() / 1000);
    if (created <= fence) return;
  }

  let status = change.status, period = change.currentPeriodEnd;
  let eligible = previous?.retry_eligible || false;
  let first = previous?.first_payment_failed_at || null;
  let deadline = previous?.payment_grace_until || null;
  let invoice = previous?.grace_invoice_id || null;
  let plan = users[0].plan;
  const authorizedBefore = plan === 'vip' && previous && previous.current_period_end &&
    Number.isFinite(new Date(previous.current_period_end).getTime()) &&
    (['active', 'trialing'].includes(previous.status) || previous.retry_eligible);
  if (kind === 'failed') {
    if (change.stripeCustomerId !== previous?.stripe_customer_id) return;
    if (change.invoiceId === previous?.last_paid_invoice_id) return;
    if (!previous || !authorizedBefore || !previous.current_period_end || change.billingReason !== 'subscription_cycle') return;
    status = 'past_due'; period = previous.current_period_end;
    eligible = true;
    if (!first) {
      // A legacy past_due row cannot retroactively acquire grace.
      if (previous.status === 'past_due' && !previous.retry_eligible) return;
      if (change.attemptCount !== 1 || typeof change.invoiceId !== 'string' || !change.invoiceId) return;
      first = new Date(created * 1000);
      deadline = new Date(first.getTime() + 72 * 60 * 60 * 1000);
      invoice = change.invoiceId;
    }
  } else if (terminal) {
    status = kind === 'deleted' ? 'canceled' : status;
    eligible = false; first = deadline = invoice = null; plan = 'free';
  } else if (status === 'past_due') {
    // Preserve prior eligibility across an update arriving before first failure.
    // Absence of grace still denies access in authoritative introspection.
    eligible = Boolean(authorizedBefore);
  } else if (['active', 'trialing'].includes(status)) {
    // The period was verified above (unverifiable active/trialing never reaches here).
    // A status update alone is not proof of successful renewal during grace.
    if (previous?.status === 'past_due' && kind !== 'paid') return;
    // An explicit authoritative downgrade fences recovery on this subscription.
    if (previous?.retry_eligible && plan !== 'vip') return;
    if (kind === 'paid' && (!previous || change.billingReason !== 'subscription_cycle' ||
        typeof change.invoiceId !== 'string' || !change.invoiceId ||
        (previous.grace_invoice_id && change.invoiceId !== previous.grace_invoice_id))) return;
    eligible = false; first = deadline = invoice = null; plan = period > now ? 'vip' : 'free';
  } else {
    eligible = false; first = deadline = invoice = null; plan = 'free';
  }
  // Never replace a stored period with an unverifiable one (past_due, terminal and
  // other nonterminal events may legitimately arrive without it).
  if (!(period instanceof Date) || !Number.isFinite(period.getTime())) period = previous?.current_period_end ?? null;
  await upsertSubscription(client, { ...change, status, currentPeriodEnd: period,
    cancelAtPeriodEnd: kind === 'failed' ? previous.cancel_at_period_end : change.cancelAtPeriodEnd });
  await client.query(`UPDATE subscriptions SET first_payment_failed_at=$2,payment_grace_until=$3,
    grace_invoice_id=$4,billing_event_created=$5,retry_eligible=$6,entitlement_revoked=$7,
    last_paid_invoice_id=CASE WHEN $8::text IS NOT NULL THEN $8 ELSE last_paid_invoice_id END,
    billing_event_kind=$9,billing_plan=$10
    WHERE stripe_subscription_id=$1`,
  [stripeSubscriptionId, first, deadline, invoice, created, eligible, terminal, kind === 'paid' ? change.invoiceId : null, kind, plan]);
  if (plan !== users[0].plan) await client.query('UPDATE users SET plan=$2,updated_at=NOW() WHERE id=$1', [userId, plan]);
  // A paid, active subscription is a first payment for referral purposes
  // (trialing is not: nothing was paid). Rewards once per referred user.
  if (plan === 'vip' && status === 'active') {
    await grantRewardForFirstPayment(client, userId, 'stripe', stripeSubscriptionId);
  }
}

/**
 * Insert or update the subscription row for a Stripe subscription id.
 * Must be called with a client already inside the webhook's transaction —
 * see billingController.webhook for why (atomic with the idempotency claim).
 */
async function upsertSubscription(client, {
  userId, stripeCustomerId, stripeSubscriptionId, status, currentPeriodEnd, cancelAtPeriodEnd,
}) {
  await client.query(
    `INSERT INTO subscriptions
       (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, cancel_at_period_end, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     ON CONFLICT (stripe_subscription_id) DO UPDATE
       SET status = EXCLUDED.status,
           current_period_end = EXCLUDED.current_period_end,
           cancel_at_period_end = EXCLUDED.cancel_at_period_end,
           updated_at = NOW()`,
    [userId, stripeCustomerId, stripeSubscriptionId, status, currentPeriodEnd, cancelAtPeriodEnd]
  );
}

/** Find the internal user id owning a Stripe subscription. */
async function findUserIdByStripeSubscriptionId(client, stripeSubscriptionId) {
  const { rows } = await client.query(
    `SELECT user_id FROM subscriptions WHERE stripe_subscription_id = $1`,
    [stripeSubscriptionId]
  );
  return rows[0]?.user_id ?? null;
}

/**
 * Mark a subscription past_due without touching current_period_end or
 * cancel_at_period_end — invoice.payment_failed carries no reliable value for
 * either, unlike the subscription-object-driven upsertSubscription above.
 */
async function markPastDue(client, stripeSubscriptionId) {
  await client.query(
    `UPDATE subscriptions SET status = 'past_due', updated_at = NOW()
     WHERE stripe_subscription_id = $1`,
    [stripeSubscriptionId]
  );
}

/**
 * Most recent subscription for a user — what GET /billing/status shows.
 * A user with no Stripe history at all gets null, which is a valid state
 * (free plan, never subscribed), not an error.
 */
async function findLatestByUserId(userId) {
  const { rows } = await pool.query(
    `SELECT status, current_period_end, cancel_at_period_end
       FROM subscriptions
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 1`,
    [userId]
  );
  return rows[0] ?? null;
}

/**
 * The Stripe subscription id for this user's most recent subscription row,
 * but only if it is still live at Stripe (not already canceled on our side —
 * a stale 'canceled' row would make deleteAccount call stripe.subscriptions
 * .cancel() on something Stripe will 404 on). Used only by
 * authController.deleteAccount to know what to cancel before removing the
 * account.
 */
async function findActiveStripeSubscriptionId(userId) {
  const { rows } = await pool.query(
    `SELECT stripe_subscription_id
       FROM subscriptions
      WHERE user_id = $1 AND status != 'canceled'
      ORDER BY created_at DESC
      LIMIT 1`,
    [userId]
  );
  return rows[0]?.stripe_subscription_id ?? null;
}

// ── Webhook idempotency ────────────────────────────────────────────────────

/**
 * Claim a Stripe event id inside the given transaction.
 * @returns {Promise<boolean>} true if this call claimed it (process it),
 *   false if it was already processed (skip — this is a Stripe retry).
 */
async function claimWebhookEvent(client, eventId, eventType) {
  const { rows } = await client.query(
    `INSERT INTO stripe_webhook_events (id, type) VALUES ($1, $2)
     ON CONFLICT (id) DO NOTHING
     RETURNING id`,
    [eventId, eventType]
  );
  return rows.length > 0;
}

module.exports = {
  setStripeCustomerId,
  setStripeCustomerIdIfUnset,
  getStripeCustomerId,
  findUserIdByStripeCustomerId,
  setPlan,
  upsertSubscription,
  findUserIdByStripeSubscriptionId,
  markPastDue,
  findLatestByUserId,
  findActiveStripeSubscriptionId,
  claimWebhookEvent,
  applyBillingEvent,
};
