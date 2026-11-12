'use strict';

const { pool } = require('../config/database');
const { getStripeClient, getPriceId, getWebhookSecret, getPassPriceId, getPassDays, APP_TAG, isTaxEnabled } = require('../config/stripe');
const vipPassModel = require('../models/vipPassModel');
const { grantRewardForFirstPayment } = require('../models/referralModel');
const subscriptionModel = require('../models/subscriptionModel');
const userModel = require('../models/userModel');
const logger = require('../utils/logger');
const { frontendOrigin } = require('../utils/frontendOrigin');
const { planFor } = require('../utils/entitlements');

// Subscription transitions and persisted retry deadlines are enforced by the
// model inside the signature-verified webhook transaction.

/**
 * Stripe Subscription objects moved current_period_end from the subscription
 * itself onto its first item in more recent API versions. Neither this
 * environment nor the sandbox that built it can make a live Stripe test call
 * to confirm which shape the configured API version actually returns, so this
 * checks both rather than assuming one. Verify against a real test-mode event
 * (Stripe CLI: `stripe trigger customer.subscription.updated`) before
 * shipping — see the PR description for exactly this caveat.
 */
function extractCurrentPeriodEnd(subscription) {
  // Returns null, never a guess, unless the period is verifiable. Current API
  // versions (dahlia) expose it only per subscription item; older ones put it on
  // the subscription. A present-but-malformed top-level value is not retried on
  // the items, and with several items every item must be valid: the earliest end
  // is the conservative reading (Stripe filters on the minimum item end as well).
  const toDate = (seconds) => {
    if (!Number.isSafeInteger(seconds) || seconds <= 0) return null;
    const date = new Date(seconds * 1000);
    return Number.isFinite(date.getTime()) ? date : null;
  };
  if (subscription.current_period_end !== undefined && subscription.current_period_end !== null) {
    return toDate(subscription.current_period_end);
  }
  const items = subscription.items?.data;
  if (!Array.isArray(items) || items.length === 0) return null;
  const ends = items.map((item) => toDate(item?.current_period_end));
  return ends.every(Boolean) ? new Date(Math.min(...ends.map((date) => date.getTime()))) : null;
}

/**
 * Whether the subscription is scheduled to end (cancelled but still active until
 * the period closes). Classic billing mode flags this with cancel_at_period_end;
 * under Stripe's "flexible" billing mode (the default on current API versions,
 * and what the Customer Portal uses) cancelling at period end sets `cancel_at`
 * to the period end and leaves cancel_at_period_end false. Either means the
 * subscription will not renew.
 */
function isCancellationScheduled(subscription) {
  if (subscription.cancel_at_period_end) return true;
  return Number.isSafeInteger(subscription.cancel_at) && subscription.cancel_at > 0;
}

/**
 * Stripe's Invoice → Subscription link has moved at least once across API
 * versions (a top-level `subscription` string vs. a nested
 * `parent.subscription_details.subscription`). Same caveat as above: checked
 * defensively, not verified against a live event in this environment.
 */
function extractInvoiceSubscriptionId(invoice) {
  const raw = invoice.subscription ?? invoice.parent?.subscription_details?.subscription ?? null;
  if (!raw) return null;
  return typeof raw === 'string' ? raw : raw.id;
}

// A second Checkout would create a second subscription and charge twice. A
// past_due subscription is still live: its owner fixes the card in the portal.
const LIVE_SUBSCRIPTION_STATUSES = ['active', 'trialing', 'past_due'];

/**
 * Whether a Stripe object's metadata marks it as OnzScore's. The account is
 * shared with other ZahTech activities. Objects created before the tag existed
 * only carry userId, so that still counts; an explicit other `app` never does.
 */
function isOurs(metadata) {
  if (metadata?.app) return metadata.app === APP_TAG;
  return Boolean(metadata?.userId);
}

/**
 * An event we cannot map to a user. If it is ours that is a real problem
 * (error); if it belongs to another activity on the shared account it is
 * expected traffic and must not drown the real alerts.
 */
function logUnrecognised(message, fields, metadata) {
  if (isOurs(metadata)) {
    logger.error(message, fields);
  } else {
    logger.info(`${message} - no OnzScore tag, treated as another activity on the shared Stripe account`, fields);
  }
}

/** Metadata of the subscription an invoice belongs to (location moved across API versions). */
function invoiceSubscriptionMetadata(invoice) {
  return invoice.parent?.subscription_details?.metadata ?? invoice.subscription_details?.metadata;
}

// ── POST /billing/create-checkout-session ────────────────────────────────────

async function createCheckoutSession(req, res) {
  let stripe;
  try {
    stripe = getStripeClient();
  } catch (err) {
    logger.error('Checkout requested but billing is not configured', { error: err.message });
    return res.status(503).json({ error: 'Billing is temporarily unavailable' });
  }

  try {
    const user = await userModel.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const existing = await subscriptionModel.findLatestByUserId(user.id);
    if (existing && LIVE_SUBSCRIPTION_STATUSES.includes(existing.status)) {
      return res.status(409).json({
        error: 'You already have a subscription. Manage it from your profile.',
        code: 'ALREADY_SUBSCRIBED',
      });
    }

    let customerId = await subscriptionModel.getStripeCustomerId(user.id);
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { userId: String(user.id), app: APP_TAG },
      });
      customerId = await subscriptionModel.setStripeCustomerIdIfUnset(user.id, customer.id);
      if (!customerId) return res.status(404).json({ error: 'User not found' });
      if (customerId !== customer.id) {
        // A concurrent request stored its own customer first: ours is an orphan.
        try {
          await stripe.customers.del(customer.id);
        } catch (err) {
          logger.warn('Could not delete orphan Stripe customer', { error: err.message, stripeCustomerId: customer.id });
        }
      }
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      // The price is fixed server-side — never accept a price id from the
      // client, or a request could ask to "subscribe" at an arbitrary price.
      line_items: [{ price: getPriceId(), quantity: 1 }],
      success_url: `${frontendOrigin()}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${frontendOrigin()}/billing/cancel`,
      // Belt-and-suspenders alongside `customer`: if a webhook event only
      // carries the customer id and, for whatever reason, that customer id
      // predates our stripe_customer_id column being set, this is a second
      // path back to the right user.
      metadata: { userId: String(user.id), app: APP_TAG },
      subscription_data: { metadata: { userId: String(user.id), app: APP_TAG } },
      ...(isTaxEnabled() && {
        automatic_tax: { enabled: true },
        // Required with an existing customer so Stripe can store the address it collects.
        customer_update: { address: 'auto', name: 'auto' },
        billing_address_collection: 'required',
        tax_id_collection: { enabled: true },
      }),
    });

    return res.status(200).json({ url: session.url });
  } catch (err) {
    logger.error('Failed to create checkout session', { error: err.message, userId: req.user.id });
    return res.status(502).json({ error: 'Could not start checkout. Please try again.' });
  }
}

// ── Card VIP pass: a one-off payment for a few days of VIP ─────────────────
//
// Mobile Money is not live yet, so a card is the only way to pay; a pass lets
// someone try VIP for a weekend without a subscription. The price lives in
// Stripe (STRIPE_PASS_PRICE_ID, a one-time Price) and is never taken from the
// client. The pass itself is granted by the signed webhook below, never by the
// redirect back from Checkout.

const PASS_KIND = 'vip_pass';
const PASS_OFFER_TTL_MS = 10 * 60 * 1000;
const passOfferCache = { at: 0, value: null };

/** GET /billing/pass/offer (public): price and length of the card pass, or { enabled: false }. */
async function getPassOffer(req, res) {
  const priceId = getPassPriceId();
  if (!priceId) return res.status(200).json({ enabled: false });
  try {
    if (!passOfferCache.value || Date.now() - passOfferCache.at > PASS_OFFER_TTL_MS) {
      const price = await getStripeClient().prices.retrieve(priceId);
      if (!price.active || price.type !== 'one_time' || !Number.isInteger(price.unit_amount) || !price.currency) {
        logger.error('Card VIP pass price is not an active one-time price', { priceId });
        return res.status(200).json({ enabled: false });
      }
      passOfferCache.value = {
        enabled: true, amount: price.unit_amount / 100, currency: price.currency.toUpperCase(), days: getPassDays(),
      };
      passOfferCache.at = Date.now();
    }
    return res.status(200).json(passOfferCache.value);
  } catch (err) {
    logger.error('Card VIP pass offer unavailable', { error: err.message });
    return res.status(200).json({ enabled: false });
  }
}

/** POST /billing/pass/checkout: Stripe Checkout for one card VIP pass. */
async function createPassCheckoutSession(req, res) {
  let stripe;
  try {
    stripe = getStripeClient();
  } catch (err) {
    logger.error('Pass checkout requested but billing is not configured', { error: err.message });
    return res.status(503).json({ error: 'Billing is temporarily unavailable' });
  }
  const priceId = getPassPriceId();
  if (!priceId) return res.status(503).json({ error: 'The VIP pass is not available right now' });

  try {
    const user = await userModel.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    // A live subscription already includes everything a pass gives.
    const subscription = await subscriptionModel.findLatestByUserId(user.id);
    if (subscription && LIVE_SUBSCRIPTION_STATUSES.includes(subscription.status)) {
      return res.status(409).json({ error: 'Your VIP subscription is already active.' });
    }

    let customerId = await subscriptionModel.getStripeCustomerId(user.id);
    if (!customerId) {
      const customer = await stripe.customers.create({ email: user.email, metadata: { userId: String(user.id), app: APP_TAG } });
      customerId = await subscriptionModel.setStripeCustomerIdIfUnset(user.id, customer.id);
      if (!customerId) return res.status(404).json({ error: 'User not found' });
      if (customerId !== customer.id) {
        try {
          await stripe.customers.del(customer.id);
        } catch (err) {
          logger.warn('Could not delete orphan Stripe customer', { error: err.message, stripeCustomerId: customer.id });
        }
      }
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${frontendOrigin()}/billing/success?pass=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${frontendOrigin()}/billing/cancel`,
      client_reference_id: String(user.id),
      metadata: { userId: String(user.id), kind: PASS_KIND, app: APP_TAG },
      payment_intent_data: { metadata: { userId: String(user.id), kind: PASS_KIND, app: APP_TAG } },
      ...(isTaxEnabled() && {
        automatic_tax: { enabled: true },
        customer_update: { address: 'auto', name: 'auto' },
        billing_address_collection: 'required',
        tax_id_collection: { enabled: true },
      }),
    });
    return res.status(200).json({ url: session.url });
  } catch (err) {
    logger.error('Failed to create pass checkout session', { error: err.message, userId: req.user.id });
    return res.status(502).json({ error: 'Could not start checkout. Please try again.' });
  }
}

/** Signed checkout.session.completed for a card pass: grant it once per session. */
async function onPassPaid(client, session) {
  if (session.payment_status !== 'paid') {
    logger.warn('Card VIP pass session completed without payment', { sessionId: session.id, status: session.payment_status });
    return;
  }
  const userId = await resolveUserId(client, {
    metadataUserId: session.metadata?.userId,
    metadataApp: session.metadata?.app,
    stripeCustomerId: session.customer,
  });
  if (userId === null) {
    logger.error('Card VIP pass paid by an unrecognised customer', { sessionId: session.id });
    return;
  }
  if (await vipPassModel.hasPassForStripeSession(client, session.id)) return;
  const pass = await vipPassModel.grantPass(client, userId, getPassDays(), { stripeSessionId: session.id });
  await grantRewardForFirstPayment(client, userId, 'stripe', session.id);
  logger.info('Card VIP pass granted', { userId, sessionId: session.id, endsAt: pass?.ends_at });
}

// ── POST /billing/create-portal-session ──────────────────────────────────────

async function createPortalSession(req, res) {
  let stripe;
  try {
    stripe = getStripeClient();
  } catch (err) {
    logger.error('Portal requested but billing is not configured', { error: err.message });
    return res.status(503).json({ error: 'Billing is temporarily unavailable' });
  }

  try {
    const customerId = await subscriptionModel.getStripeCustomerId(req.user.id);
    if (!customerId) {
      return res.status(404).json({ error: 'No billing account found for this user' });
    }

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${frontendOrigin()}/profile`,
    });

    return res.status(200).json({ url: portalSession.url });
  } catch (err) {
    logger.error('Failed to create portal session', { error: err.message, userId: req.user.id });
    return res.status(502).json({ error: 'Could not open billing management. Please try again.' });
  }
}

// ── GET /billing/status ───────────────────────────────────────────────────────

/**
 * Entitlement + subscription detail for the current user.
 *
 * Deliberately client-agnostic: no Stripe ids, no web-specific fields (a
 * portal URL is fetched on demand via create-portal-session, not embedded
 * here). A future mobile client can call this exact endpoint read-only to
 * show plan state, even though it can never call create-checkout-session or
 * create-portal-session itself (Apple/Google forbid linking to external
 * payment from inside the app; the user manages billing on the web).
 */
async function getStatus(req, res) {
  try {
    const user = await userModel.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const subscription = await subscriptionModel.findLatestByUserId(user.id);

    return res.status(200).json({
      // VIP through Stripe or through a Mobile Money pass (vipPassUntil).
      plan: planFor(user),
      vipPassUntil: user.vip_pass_until ?? null,
      trialEndsAt: user.trial_ends_at ?? null,
      subscription: subscription && {
        status: subscription.status,
        currentPeriodEnd: subscription.current_period_end,
        cancelAtPeriodEnd: subscription.cancel_at_period_end,
      },
    });
  } catch (err) {
    logger.error('Failed to load billing status', { error: err.message, userId: req.user.id });
    return res.status(500).json({ error: 'Could not load billing status' });
  }
}

// ── POST /billing/webhook ─────────────────────────────────────────────────────

/**
 * Verify the signature, then run the event's handler inside one transaction
 * that also claims the event id (subscriptionModel.claimWebhookEvent). If the
 * claim finds the event already processed, everything else is skipped and we
 * still answer 200 — Stripe redelivers on anything other than a 2xx, so an
 * already-handled event must look like success, not be reprocessed and not
 * error.
 */
async function webhook(req, res) {
  let event;
  try {
    const stripe = getStripeClient();
    const signature = req.headers['stripe-signature'];
    // express.raw() (mounted ahead of the JSON body parser — see app.js) hands
    // this handler the exact bytes Stripe signed. Anything that touched
    // req.body as JSON first would invalidate the signature.
    event = stripe.webhooks.constructEvent(req.body, signature, getWebhookSecret());
  } catch (err) {
    logger.warn('Webhook signature verification failed', { error: err.message });
    return res.status(400).json({ error: 'Invalid signature' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const claimed = await subscriptionModel.claimWebhookEvent(client, event.id, event.type);
    if (!claimed) {
      await client.query('COMMIT');
      logger.debug('Webhook event already processed, skipping', { eventId: event.id, type: event.type });
      return res.sendStatus(200);
    }

    await handleEvent(client, event);

    await client.query('COMMIT');
    return res.sendStatus(200);
  } catch (err) {
    await client.query('ROLLBACK');
    // The event claim rolled back too, so Stripe's retry will see this as
    // unprocessed and try again — which is what we want for a transient
    // failure (a dropped DB connection, a momentary Stripe API hiccup on the
    // subscription-retrieve call below).
    logger.error('Webhook processing failed — will be retried by Stripe', {
      error: err.message, eventId: event.id, type: event.type,
    });
    return res.status(500).json({ error: 'Webhook processing failed' });
  } finally {
    client.release();
  }
}

/** @param {import('pg').PoolClient} client */
async function handleEvent(client, event) {
  switch (event.type) {
    case 'checkout.session.completed':
      return onCheckoutSessionCompleted(client, event);
    case 'customer.subscription.updated':
      return onSubscriptionUpdated(client, event);
    case 'customer.subscription.deleted':
      return onSubscriptionDeleted(client, event);
    case 'invoice.payment_failed':
      return onInvoicePaymentFailed(client, event);
    case 'invoice.paid':
      return onInvoicePaid(client, event);
    default:
      // Any other event type reaching here means it was selected in the
      // Stripe dashboard webhook config but has no handler — acknowledge it
      // (200, via the caller) rather than erroring, so Stripe does not retry
      // an event we intentionally do not act on.
      logger.debug('Unhandled webhook event type, acknowledging without action', { type: event.type });
  }
}

async function onCheckoutSessionCompleted(client, event) {
  const session = event.data.object;
  if (session.mode === 'payment' && session.metadata?.kind === PASS_KIND) return onPassPaid(client, session);
  if (session.mode !== 'subscription' || !session.subscription) return;

  const userId = await resolveUserId(client, {
    metadataUserId: session.metadata?.userId,
    metadataApp: session.metadata?.app,
    stripeCustomerId: session.customer,
  });
  if (userId === null) {
    logUnrecognised('checkout.session.completed for an unrecognised customer', {
      stripeCustomerId: session.customer, sessionId: session.id,
    }, session.metadata);
    return;
  }

  // The Checkout Session confirms payment happened; the Subscription object
  // is the source of truth for status/period, so it is fetched fresh here
  // rather than trusted from the session payload.
  const stripe = getStripeClient();
  const subscription = await stripe.subscriptions.retrieve(session.subscription);

  await subscriptionModel.applyBillingEvent(client, {
    userId, created: event.created, kind: 'updated',
    stripeCustomerId: session.customer,
    stripeSubscriptionId: subscription.id,
    status: subscription.status,
    currentPeriodEnd: extractCurrentPeriodEnd(subscription),
    cancelAtPeriodEnd: isCancellationScheduled(subscription),
  });
}

async function onSubscriptionUpdated(client, event) {
  const subscription = event.data.object;

  const userId = await subscriptionModel.findUserIdByStripeSubscriptionId(client, subscription.id)
    ?? await resolveUserId(client, {
      metadataUserId: subscription.metadata?.userId,
      metadataApp: subscription.metadata?.app,
      stripeCustomerId: subscription.customer,
    });
  if (userId === null) {
    logUnrecognised('customer.subscription.updated for an unrecognised subscription', {
      stripeSubscriptionId: subscription.id,
    }, subscription.metadata);
    return;
  }

  await subscriptionModel.applyBillingEvent(client, {
    userId, created: event.created, kind: 'updated',
    stripeCustomerId: subscription.customer,
    stripeSubscriptionId: subscription.id,
    status: subscription.status,
    currentPeriodEnd: extractCurrentPeriodEnd(subscription),
    cancelAtPeriodEnd: isCancellationScheduled(subscription),
  });

}

async function onSubscriptionDeleted(client, event) {
  const subscription = event.data.object;

  const userId = await subscriptionModel.findUserIdByStripeSubscriptionId(client, subscription.id)
    ?? await resolveUserId(client, {
      metadataUserId: subscription.metadata?.userId,
      metadataApp: subscription.metadata?.app,
      stripeCustomerId: subscription.customer,
    });
  if (userId === null) {
    logUnrecognised('customer.subscription.deleted for an unrecognised subscription', {
      stripeSubscriptionId: subscription.id,
    }, subscription.metadata);
    return;
  }

  await subscriptionModel.applyBillingEvent(client, {
    userId, created: event.created, kind: 'deleted',
    stripeCustomerId: subscription.customer,
    stripeSubscriptionId: subscription.id,
    status: 'canceled',
    currentPeriodEnd: extractCurrentPeriodEnd(subscription),
    cancelAtPeriodEnd: isCancellationScheduled(subscription),
  });
}

async function onInvoicePaymentFailed(client, event) {
  const invoice = event.data.object;
  const stripeSubscriptionId = extractInvoiceSubscriptionId(invoice);
  if (!stripeSubscriptionId) return; // a one-off invoice, not a subscription payment

  const userId = await subscriptionModel.findUserIdByStripeSubscriptionId(client, stripeSubscriptionId);
  if (userId === null) {
    logUnrecognised('invoice.payment_failed for an unrecognised subscription', { stripeSubscriptionId },
      invoiceSubscriptionMetadata(invoice));
    return;
  }

  await subscriptionModel.applyBillingEvent(client, {
    userId, stripeSubscriptionId, created: event.created, kind: 'failed',
    billingReason: invoice.billing_reason, attemptCount: invoice.attempt_count,
    invoiceId: invoice.id, stripeCustomerId: invoice.customer,
  });
}

/**
 * Resolve a Stripe event to an internal user id via, in order: the metadata
 * we attach at checkout/subscription creation, then the stripe_customer_id
 * column on users. Two paths because metadata can be absent on objects
 * created outside our own checkout flow (e.g. a subscription added manually
 * in the Stripe dashboard for support purposes).
 */
async function resolveUserId(client, { metadataUserId, metadataApp, stripeCustomerId }) {
  // Another activity on the shared account may use its own userId numbering:
  // metadata explicitly tagged for a different app must never map to our users.
  if (metadataApp && metadataApp !== APP_TAG) return null;
  if (metadataUserId) {
    const parsed = Number.parseInt(metadataUserId, 10);
    if (Number.isInteger(parsed)) return parsed;
  }
  if (stripeCustomerId) {
    const { rows } = await client.query('SELECT id FROM users WHERE stripe_customer_id = $1', [stripeCustomerId]);
    if (rows[0]) return rows[0].id;
  }
  return null;
}

module.exports = { createCheckoutSession, createPortalSession, getStatus, webhook, getPassOffer, createPassCheckoutSession };
// Signed paid-invoice evidence plus current subscription state ends retry grace.
/**
 * Current Stripe invoices report payment as status === 'paid' (no boolean);
 * older API versions send paid === true. Either is accepted, but a payload
 * that contradicts itself (open status with paid:true, paid:false with a paid
 * status) or still shows an outstanding amount is never treated as paid.
 */
function isPaidInvoice(invoice) {
  if (invoice.paid === false) return false;
  if (invoice.amount_remaining !== undefined && invoice.amount_remaining !== 0) return false;
  return typeof invoice.status === 'string' ? invoice.status === 'paid' : invoice.paid === true;
}

async function onInvoicePaid(client, event) {
  const invoice = event.data.object;
  const stripeSubscriptionId = extractInvoiceSubscriptionId(invoice);
  if (!stripeSubscriptionId || !isPaidInvoice(invoice)) return;
  const userId = await subscriptionModel.findUserIdByStripeSubscriptionId(client, stripeSubscriptionId);
  if (userId === null) return;
  const subscription = await getStripeClient().subscriptions.retrieve(stripeSubscriptionId);
  if (subscription.id !== stripeSubscriptionId || subscription.customer !== invoice.customer) {
    throw new Error('Inconsistent paid subscription');
  }
  await subscriptionModel.applyBillingEvent(client, {
    userId, stripeSubscriptionId, created: event.created, kind: 'paid',
    stripeCustomerId: invoice.customer, invoiceId: invoice.id, billingReason: invoice.billing_reason,
    status: subscription.status, currentPeriodEnd: extractCurrentPeriodEnd(subscription),
    cancelAtPeriodEnd: isCancellationScheduled(subscription),
  });
}

module.exports = { createCheckoutSession, createPortalSession, getStatus, webhook, getPassOffer, createPassCheckoutSession };
