// Actual signed webhook handlers, models, transactions and PostgreSQL. Local
// synthetic data only; disposable loopback-only PostgreSQL, never production.
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID, randomBytes } = require('node:crypto');
const fs = require('node:fs'), path = require('node:path');
const { Pool } = require('pg');
const Stripe = require('stripe');
const name = 'matchwise-grace-test-' + randomUUID(), sid = randomUUID();
const secret = randomBytes(32).toString('hex');
const stripe = new Stripe('sk_test_' + randomBytes(24).toString('hex'));
let pool, scoped, created = false, clock;
const databasePath = require.resolve('../src/config/database');
require.cache[databasePath] = { exports: {
  pool: { connect: () => pool.connect() },
  sessionPool: { query: (...args) => (scoped || pool).query(...args) },
} };
require.cache[require.resolve('../src/config/stripe')] = { exports: {
  getStripeClient: () => stripe, getWebhookSecret: () => secret, getPriceId: () => 'synthetic-unused',
} };
const model = require('../src/models/subscriptionModel');
const { activeForClaims } = require('../src/models/sessionModel');
const { webhook } = require('../src/controllers/billingController');
stripe.subscriptions.retrieve = async () => ({ id: 'sub_test', customer: 'cus_test', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 3600 });
before(async () => {
  execFileSync('docker', ['run', '--pull', 'never', '--rm', '-d', '--name', name,
    '-p', '127.0.0.1::5432', '--tmpfs', '/var/lib/postgresql/data',
    '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:16-alpine'], { stdio: 'pipe' });
  created = true;
  const port = Number(execFileSync('docker', ['port', name, '5432/tcp'], { encoding: 'utf8' }).trim().split(':').pop());
  pool = new Pool({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres', max: 4 });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try { await pool.query('SELECT 1'); ready = true; break; } catch { await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  assert(ready);
  for (const file of fs.readdirSync(path.join(__dirname, '../migrations')).filter(file => file.endsWith('.sql')).sort()) {
    await pool.query(fs.readFileSync(path.join(__dirname, '../migrations', file), 'utf8'));
  }
});
after(async () => { await pool?.end(); if (created) execFileSync('docker', ['rm', '-f', name], { stdio: 'pipe' }); });
beforeEach(async () => {
  await pool.query('TRUNCATE users,subscriptions,auth_sessions,auth_refresh_tokens,password_reset_tokens,stripe_webhook_events RESTART IDENTITY CASCADE');
  await pool.query(`INSERT INTO users(id,username,email,password_hash,plan) VALUES(7,'synthetic','synthetic@example.test','unused','vip');
    INSERT INTO subscriptions(user_id,stripe_customer_id,stripe_subscription_id,status,current_period_end) VALUES(7,'cus_test','sub_test','active',NOW()+INTERVAL '1 hour');`);
  await pool.query("INSERT INTO auth_sessions(id,user_id,expires_at) VALUES($1,7,NOW()+INTERVAL '1 hour')", [sid]);
  clock = Math.floor(Date.now() / 1000) - 100;
});
const plan = async () => (await activeForClaims([{ sid, id: 7 }]))[0]?.plan;
const row = async () => (await pool.query("SELECT * FROM subscriptions WHERE stripe_subscription_id='sub_test'")).rows[0];
function event(type, object, time = clock++) { return { id: 'evt_' + randomUUID(), created: time, type, data: { object } }; }
const failure = (overrides = {}, time) => event('invoice.payment_failed', { id: 'in_test', subscription: 'sub_test', customer: 'cus_test', billing_reason: 'subscription_cycle', attempt_count: 1, ...overrides }, time);
const update = (status, time) => event('customer.subscription.updated', { id: 'sub_test', customer: 'cus_test', status, current_period_end: Math.floor(Date.now() / 1000) + 3600, cancel_at_period_end: false }, time);
async function deliver(e) {
  const raw = Buffer.from(JSON.stringify(e));
  const req = { body: raw, headers: { 'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload: raw, secret }) } };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json() { return this; }, sendStatus(code) { this.statusCode = code; return this; } };
  await webhook(req, res); assert.equal(res.statusCode, 200);
}
test('actual first failed renewal retains VIP and persists exactly 72 hours', async () => {
  const e = failure(); await deliver(e); const s = await row();
  assert.equal(s.first_payment_failed_at.getTime(), e.created * 1000);
  assert.equal(s.payment_grace_until - s.first_payment_failed_at, 72 * 3600000);
  assert.equal(await plan(), 'vip');
});
test('duplicate and subsequent failures cannot extend the original deadline', async () => {
  const e = failure(); await deliver(e); const original = (await row()).payment_grace_until;
  await deliver(e); await deliver(failure({ attempt_count: 2 }));
  assert.equal((await row()).payment_grace_until.getTime(), original.getTime());
});
test('past_due update retains existing grace and expired paid period does not truncate it', async () => {
  await deliver(failure()); await deliver(update('past_due'));
  await pool.query("UPDATE subscriptions SET current_period_end=NOW()-INTERVAL '1 day'");
  assert.equal(await plan(), 'vip');
});
test('subscription update before first failure preserves eligibility, not unbacked access', async () => {
  await deliver(update('past_due')); assert.equal(await plan(), 'free');
  await deliver(failure()); assert.equal(await plan(), 'vip');
});
test('71h59m is VIP; exact 72-hour boundary and later checks are Free without webhook', async () => {
  await deliver(failure()); scoped = await pool.connect();
  try {
    await scoped.query('BEGIN');
    await scoped.query("UPDATE subscriptions SET first_payment_failed_at=NOW()-INTERVAL '71 hours 59 minutes',payment_grace_until=NOW()+INTERVAL '1 minute'");
    assert.equal(await plan(), 'vip');
    await scoped.query("UPDATE subscriptions SET first_payment_failed_at=NOW()-INTERVAL '72 hours',payment_grace_until=NOW()");
    assert.equal(await plan(), 'free'); await scoped.query('COMMIT');
  } finally { await scoped.query('ROLLBACK'); scoped.release(); scoped = null; }
  assert.equal(await plan(), 'free');
});
test('signed successful renewal clears grace and restores normal authorization', async () => {
  await deliver(failure()); await deliver(event('invoice.paid', { id: 'in_test', subscription: 'sub_test', customer: 'cus_test', billing_reason: 'subscription_cycle', paid: true }));
  assert.equal((await row()).payment_grace_until, null); assert.equal(await plan(), 'vip');
});
test('cancellation and unpaid immediately end grace and reject later resurrection', async () => {
  for (const status of ['canceled', 'unpaid']) {
    await pool.query("UPDATE subscriptions SET status='active',entitlement_revoked=FALSE,billing_event_created=NULL; UPDATE users SET plan='vip'");
    await deliver(failure()); await deliver(update(status)); assert.equal(await plan(), 'free');
    await deliver(failure()); await deliver(update('active')); assert.equal(await plan(), 'free');
  }
});
test('explicit model downgrade clears grace and fences later payment recovery', async () => {
  await deliver(failure()); const client = await pool.connect();
  try { await client.query('BEGIN'); await model.setPlan(client, 7, 'free'); await client.query('COMMIT'); } finally { client.release(); }
  await deliver(event('invoice.paid', { id: 'in_test', subscription: 'sub_test', customer: 'cus_test', billing_reason: 'subscription_cycle', paid: true }));
  assert.equal(await plan(), 'free');
});
test('delayed failure and past_due updates after recovery cannot resurrect grace', async () => {
  const failed = failure(); await deliver(failed);
  await deliver(event('invoice.paid', { id: 'in_test', subscription: 'sub_test', customer: 'cus_test', billing_reason: 'subscription_cycle', paid: true }));
  await deliver(failure({}, failed.created)); await deliver(update('past_due', failed.created));
  await deliver(failure()); // A later event for the already-paid invoice is fenced too.
  assert.equal((await row()).status, 'active'); assert.equal((await row()).payment_grace_until, null);
});
test('direct authoritative downgrade cannot be reversed by an active status update', async () => {
  await pool.query("UPDATE users SET plan='free'"); await deliver(update('active'));
  assert.equal(await plan(), 'free'); assert.equal((await row()).entitlement_revoked, true);
});
test('direct downgrade during grace remains fenced across status and paid events', async () => {
  await deliver(failure()); await pool.query("UPDATE users SET plan='free'");
  await deliver(update('past_due'));
  await deliver(event('invoice.paid', { id: 'in_test', subscription: 'sub_test', customer: 'cus_test', billing_reason: 'subscription_cycle', paid: true }));
  assert.equal(await plan(), 'free'); assert.equal((await row()).entitlement_revoked, true);
});
test('legacy past_due, missed first attempt, and missing period fail closed', async () => {
  await pool.query("UPDATE subscriptions SET status='past_due'"); await deliver(failure()); assert.equal(await plan(), 'free');
  await pool.query("UPDATE subscriptions SET status='active'"); await deliver(failure({ attempt_count: 2 })); assert.equal((await row()).payment_grace_until, null);
  await pool.query('UPDATE subscriptions SET current_period_end=NULL'); await deliver(failure()); assert.equal(await plan(), 'free');
});
test('free and registration-trial accounts cannot start grace', async () => {
  await pool.query("UPDATE users SET plan='free',trial_ends_at=NOW()+INTERVAL '7 days'");
  await deliver(failure()); assert.equal((await row()).payment_grace_until, null); assert.equal(await plan(), 'free');
});
test('active, Stripe trialing and scheduled cancellation remain authorized', async () => {
  assert.equal(await plan(), 'vip'); await pool.query("UPDATE subscriptions SET status='trialing',cancel_at_period_end=TRUE");
  assert.equal(await plan(), 'vip'); await pool.query("UPDATE subscriptions SET status='active',current_period_end=NOW()-INTERVAL '1 second'"); assert.equal(await plan(), 'free');
});
test('revoked session remains denied during valid grace', async () => {
  await deliver(failure()); await pool.query('UPDATE auth_sessions SET revoked=TRUE'); assert.equal(await plan(), undefined);
});
test('concurrent first and subsequent failures serialize without extending grace', async () => {
  const first = failure(), next = failure({ attempt_count: 2 });
  const results = await Promise.allSettled([deliver(first), deliver(next)]);
  for (const result of results) assert.equal(result.status, 'fulfilled');
  assert.equal((await row()).payment_grace_until.getTime(), (first.created + 72 * 3600) * 1000);
});
test('database rejects inconsistent grace metadata', async () => {
  await assert.rejects(pool.query("UPDATE subscriptions SET payment_grace_until=NOW()+INTERVAL '1 hour'"));
  await pool.query("UPDATE subscriptions SET current_period_end='infinity'"); assert.equal(await plan(), 'free');
});
test('same-second terminal event wins over payment grace', async () => {
  const e = failure(); await deliver(e); await deliver(update('unpaid', e.created));
  assert.equal(await plan(), 'free');
});
test('same-second paid invoice evidence clears the matching grace window', async () => {
  const e = failure(); await deliver(e);
  await deliver(event('invoice.paid', { id: 'in_test', subscription: 'sub_test', customer: 'cus_test', billing_reason: 'subscription_cycle', paid: true }, e.created));
  assert.equal((await row()).payment_grace_until, null); assert.equal(await plan(), 'vip');
});
test('unverified renewal or mismatched customer cannot create grace', async () => {
  await deliver(failure({ billing_reason: 'subscription_create' }));
  await deliver(failure({ customer: 'cus_other' }));
  await deliver(failure({ id: null }));
  assert.equal((await row()).payment_grace_until, null);
});
test('expired grace cannot be restarted by later first-attempt claims', async () => {
  await deliver(failure());
  await pool.query("UPDATE subscriptions SET first_payment_failed_at=NOW()-INTERVAL '73 hours',payment_grace_until=NOW()-INTERVAL '1 hour'");
  const deadline = (await row()).payment_grace_until;
  await deliver(failure({ id: 'in_later' }));
  assert.equal((await row()).payment_grace_until.getTime(), deadline.getTime()); assert.equal(await plan(), 'free');
});
test('an unknown historical subscription event cannot supersede a newer terminal state', async () => {
  await deliver(update('canceled'));
  const old = update('active', clock - 10); old.data.object.id = 'sub_historical'; old.data.object.metadata = { userId: '7' };
  await deliver(old); assert.equal(await plan(), 'free');
  assert.equal((await pool.query('SELECT COUNT(*)::integer AS count FROM subscriptions')).rows[0].count, 1);
});

// ── invoice.paid payload contract (HIGH-1) ──────────────────────────────────
// Current Stripe invoices carry status:'paid' and no `paid` boolean; the
// subscription link is parent.subscription_details.subscription.
async function status(e) {
  const raw = Buffer.from(JSON.stringify(e));
  const req = { body: raw, headers: { 'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload: raw, secret }) } };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json() { return this; }, sendStatus(code) { this.statusCode = code; return this; } };
  await webhook(req, res); return res.statusCode;
}
const modernPaid = (overrides = {}, time) => event('invoice.paid', {
  id: 'in_test', customer: 'cus_test', status: 'paid', amount_remaining: 0, billing_reason: 'subscription_cycle',
  parent: { subscription_details: { subscription: 'sub_test' } }, ...overrides,
}, time);
const graceCleared = async () => { const s = await row(); return s.status === 'active' && s.payment_grace_until === null && s.first_payment_failed_at === null; };

test('invoice.paid with status paid and no paid boolean clears grace and restores VIP', async () => {
  await deliver(failure()); assert.equal((await row()).status, 'past_due');
  await deliver(modernPaid()); assert.ok(await graceCleared()); assert.equal(await plan(), 'vip');
});
test('legacy paid:true payload without status still recovers', async () => {
  await deliver(failure());
  await deliver(event('invoice.paid', { id: 'in_test', subscription: 'sub_test', customer: 'cus_test', billing_reason: 'subscription_cycle', paid: true }));
  assert.ok(await graceCleared()); assert.equal(await plan(), 'vip');
});
test('successful payment after grace expiry restores VIP through authorized recovery', async () => {
  await deliver(failure());
  await pool.query("UPDATE subscriptions SET first_payment_failed_at=NOW()-INTERVAL '73 hours',payment_grace_until=NOW()-INTERVAL '1 hour'");
  assert.equal(await plan(), 'free');
  await deliver(modernPaid()); assert.ok(await graceCleared()); assert.equal(await plan(), 'vip');
});
test('unpaid or self-contradicting invoices presented as paid change nothing', async () => {
  await deliver(failure()); const before = await row();
  for (const overrides of [{ status: 'open' }, { status: 'open', paid: true }, { status: 'draft' }, { status: 'uncollectible' },
    { status: 'void' }, { status: 'paid', paid: false }, { status: 'paid', amount_remaining: 500 },
    { status: undefined }, { status: 'PAID' }]) {
    await deliver(modernPaid(overrides));
    const after = await row();
    assert.equal(after.status, 'past_due', JSON.stringify(overrides));
    assert.equal(after.payment_grace_until.getTime(), before.payment_grace_until.getTime(), JSON.stringify(overrides));
  }
  assert.equal(await plan(), 'vip'); // still inside the original window, not restored or extended
});
test('paid invoice for a different customer is rejected and rolled back; unknown subscription is ignored', async () => {
  await deliver(failure()); const before = await row();
  assert.equal(await status(modernPaid({ customer: 'cus_other' })), 500);
  await deliver(modernPaid({ parent: { subscription_details: { subscription: 'sub_unknown' } } }));
  await deliver(modernPaid({ parent: { subscription_details: { subscription: null } } }));
  const after = await row();
  assert.equal(after.status, 'past_due'); assert.equal(after.payment_grace_until.getTime(), before.payment_grace_until.getTime());
  // Only the two acknowledged no-ops are claimed; the customer mismatch rolled back its claim so Stripe retries it.
  assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM stripe_webhook_events WHERE type='invoice.paid'")).rows[0].n, 2);
});
test('paid invoice that is not the grace invoice or not a renewal does not clear grace', async () => {
  await deliver(failure());
  await deliver(modernPaid({ id: 'in_other_old_invoice' }));
  await deliver(modernPaid({ billing_reason: 'manual' }));
  assert.equal((await row()).status, 'past_due'); assert.notEqual((await row()).payment_grace_until, null);
});
test('duplicate invoice.paid event id is processed once', async () => {
  await deliver(failure()); const paid = modernPaid(); await deliver(paid); const first = await row();
  await pool.query("UPDATE subscriptions SET cancel_at_period_end=TRUE"); await deliver(paid);
  assert.equal((await row()).cancel_at_period_end, true); // second delivery did not rewrite state
  assert.equal(first.last_paid_invoice_id, 'in_test');
  assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM stripe_webhook_events WHERE type='invoice.paid'")).rows[0].n, 1);
});
test('delayed modern success cannot resurrect a canceled or unpaid subscription', async () => {
  for (const terminal of ['canceled', 'unpaid']) {
    await pool.query("UPDATE subscriptions SET status='active',entitlement_revoked=FALSE,billing_event_created=NULL,retry_eligible=FALSE,first_payment_failed_at=NULL,payment_grace_until=NULL,grace_invoice_id=NULL,last_paid_invoice_id=NULL; UPDATE users SET plan='vip'");
    await deliver(failure()); await deliver(update(terminal)); assert.equal(await plan(), 'free');
    await deliver(modernPaid()); // retrieve() stub still says active: Stripe-side state must not override our terminal fence
    assert.equal((await row()).status, terminal); assert.equal(await plan(), 'free'); assert.equal((await pool.query('SELECT plan FROM users')).rows[0].plan, 'free');
  }
});
test('delayed modern success cannot undo an explicit downgrade', async () => {
  await deliver(failure()); const client = await pool.connect();
  try { await client.query('BEGIN'); await model.setPlan(client, 7, 'free'); await client.query('COMMIT'); } finally { client.release(); }
  await deliver(modernPaid()); await deliver(update('active'));
  assert.equal(await plan(), 'free'); assert.equal((await pool.query('SELECT plan FROM users')).rows[0].plan, 'free');
});
test('delayed failure after confirmed modern payment cannot restart grace', async () => {
  const failed = failure(); await deliver(failed); await deliver(modernPaid());
  await deliver(failure({}, failed.created)); await deliver(failure({ attempt_count: 1 }));
  assert.ok(await graceCleared()); assert.equal(await plan(), 'vip');
});

// ── Same-second ordering (MEDIUM-1) ─────────────────────────────────────────
// Stripe emits customer.subscription.updated(past_due) and invoice.payment_failed
// within one second, in either delivery order. The first eligible renewal failure
// must start exactly one 72-hour window in both orders, and only that failure.
const sameSecond = () => clock++;
async function assertGraceFrom(t, invoiceId = 'in_test') {
  const s = await row();
  assert.equal(s.status, 'past_due'); assert.equal(s.grace_invoice_id, invoiceId);
  assert.equal(s.first_payment_failed_at.getTime(), t * 1000);
  assert.equal(s.payment_grace_until.getTime(), (t + 72 * 3600) * 1000);
  assert.equal(await plan(), 'vip');
}
const resetBilling = () => pool.query(`UPDATE subscriptions SET status='active',retry_eligible=FALSE,entitlement_revoked=FALSE,
  first_payment_failed_at=NULL,payment_grace_until=NULL,grace_invoice_id=NULL,last_paid_invoice_id=NULL,billing_event_created=NULL,billing_event_kind=NULL,billing_plan=NULL;
  UPDATE users SET plan='vip'`);
test('same-second past_due update before the first failure still starts the 72h grace', async () => {
  const t = sameSecond(); await deliver(update('past_due', t)); assert.equal(await plan(), 'free');
  await deliver(failure({}, t)); await assertGraceFrom(t);
});
test('same-second first failure before the past_due update starts and keeps the 72h grace', async () => {
  const t = sameSecond(); await deliver(failure({}, t)); await deliver(update('past_due', t)); await assertGraceFrom(t);
});
test('one-second separation works in both orders', async () => {
  let t = sameSecond(); await deliver(update('past_due', t)); await deliver(failure({}, t + 1)); await assertGraceFrom(t + 1);
  await resetBilling();
  t = sameSecond() + 10; await deliver(failure({}, t)); await deliver(update('past_due', t + 1)); await assertGraceFrom(t);
});
test('duplicate and later failures after a same-second start cannot restart or extend grace', async () => {
  const t = sameSecond() - 400; await deliver(update('past_due', t)); const first = failure({}, t); await deliver(first);
  await deliver(first); await deliver(failure({}, t)); await deliver(failure({ attempt_count: 2 }, t)); await deliver(failure({ id: 'in_2' }, t + 60));
  await deliver(failure({ attempt_count: 2 }, t + 120)); await deliver(update('past_due', t + 130)); await assertGraceFrom(t);
});
test('same-second failure cannot override a paid state', async () => {
  const t = sameSecond(); await deliver(failure({}, t - 10)); await deliver(modernPaid({}, t));
  assert.ok(await graceCleared());
  await deliver(failure({}, t)); await deliver(failure({ id: 'in_next' }, t));
  assert.ok(await graceCleared()); assert.equal(await plan(), 'vip');
});
test('same-second failure after a paid event that leaves the subscription past_due fails closed', async () => {
  const original = stripe.subscriptions.retrieve;
  stripe.subscriptions.retrieve = async () => ({ id: 'sub_test', customer: 'cus_test', status: 'past_due', current_period_end: Math.floor(Date.now() / 1000) + 3600 });
  try {
    await pool.query("UPDATE subscriptions SET status='past_due',retry_eligible=TRUE");
    const t = sameSecond(); await deliver(modernPaid({ id: 'in_older' }, t));
    assert.equal((await row()).billing_event_kind, 'paid');
    await deliver(failure({ id: 'in_next' }, t));
    assert.equal((await row()).payment_grace_until, null); assert.equal(await plan(), 'free');
  } finally { stripe.subscriptions.retrieve = original; }
});
test('same-second failure cannot override canceled or unpaid terminal states', async () => {
  for (const terminal of ['canceled', 'unpaid']) {
    await resetBilling();
    const t = sameSecond(); await deliver(update('past_due', t)); await deliver(update(terminal, t));
    assert.equal(await plan(), 'free');
    await deliver(failure({}, t)); await deliver(failure({ id: 'in_next' }, t + 1));
    const s = await row(); assert.equal(s.status, terminal); assert.equal(s.payment_grace_until, null); assert.equal(await plan(), 'free');
  }
});
test('same-second failure cannot override an explicit downgrade', async () => {
  const t = sameSecond(); await deliver(update('past_due', t));
  const client = await pool.connect();
  try { await client.query('BEGIN'); await model.setPlan(client, 7, 'free'); await client.query('COMMIT'); } finally { client.release(); }
  await deliver(failure({}, t)); await deliver(failure({ id: 'in_next' }, t + 1));
  assert.equal((await row()).payment_grace_until, null); assert.equal(await plan(), 'free');
  await pool.query("UPDATE users SET plan='vip'"); // even if the plan were re-set, the revocation fence holds
  assert.equal(await plan(), 'free');
});
test('direct SQL downgrade after a same-second update is not undone by the failure', async () => {
  const t = sameSecond(); await deliver(update('past_due', t)); await pool.query("UPDATE users SET plan='free'");
  await deliver(failure({}, t)); assert.equal((await row()).payment_grace_until, null); assert.equal(await plan(), 'free');
});
test('legacy or ambiguous state (no recorded event kind) fails closed for a same-second failure', async () => {
  const t = sameSecond(); await deliver(update('past_due', t));
  await pool.query('UPDATE subscriptions SET billing_event_kind=NULL');
  await deliver(failure({}, t)); assert.equal((await row()).payment_grace_until, null); assert.equal(await plan(), 'free');
});
test('delayed same-second failure after confirmed payment cannot restart grace', async () => {
  const t = sameSecond(); await deliver(failure({}, t)); await deliver(modernPaid({}, t + 5));
  await deliver(failure({}, t + 5)); await deliver(failure({}, t));
  assert.ok(await graceCleared()); assert.equal(await plan(), 'vip');
});
test('five concurrent workers on same-second events produce exactly one exact deadline', async () => {
  for (let i = 0; i < 5; i++) {
    await pool.query('TRUNCATE stripe_webhook_events'); await resetBilling();
    const t = sameSecond() + i * 10;
    const results = await Promise.allSettled([update('past_due', t), failure({}, t), failure({}, t), failure({ attempt_count: 2 }, t), update('past_due', t)].map(deliver));
    for (const r of results) assert.equal(r.status, 'fulfilled');
    await assertGraceFrom(t);
  }
});
test('no premium access after the exact deadline of a same-second-started grace', async () => {
  const t = sameSecond(); await deliver(update('past_due', t)); await deliver(failure({}, t));
  scoped = await pool.connect();
  try {
    await scoped.query('BEGIN');
    await scoped.query("UPDATE subscriptions SET first_payment_failed_at=NOW()-INTERVAL '71 hours 59 minutes',payment_grace_until=NOW()+INTERVAL '1 minute'");
    assert.equal(await plan(), 'vip');
    await scoped.query("UPDATE subscriptions SET first_payment_failed_at=NOW()-INTERVAL '72 hours',payment_grace_until=NOW()");
    assert.equal(await plan(), 'free'); await scoped.query('COMMIT');
  } finally { await scoped.query('ROLLBACK'); scoped.release(); scoped = null; }
  assert.equal(await plan(), 'free'); assert.equal((await pool.query('SELECT plan FROM users')).rows[0].plan, 'vip'); // expiry needs no webhook
});

// ── Incomplete subscription updates (MEDIUM-2) ──────────────────────────────
// customer.subscription.updated whose period cannot be verified must neither
// demote a paying customer, erase a stored period, nor be mistaken later for an
// explicit downgrade. Current API versions (dahlia) carry the period only on
// subscription items; legacy versions carry it on the subscription itself.
const soon = () => Math.floor(Date.now() / 1000) + 7200;
const subscriptionEvent = (status, fields = {}, time) => event('customer.subscription.updated',
  { id: 'sub_test', customer: 'cus_test', status, cancel_at_period_end: false, ...fields }, time);
const dahlia = (end, status = 'active', time) => subscriptionEvent(status, { items: { data: [{ id: 'si_1', current_period_end: end }] } }, time);
const state = async () => { const s = await row(); const u = (await pool.query('SELECT plan FROM users WHERE id=7')).rows[0].plan;
  return { status: s.status, revoked: s.entitlement_revoked, plan: u, period: (await pool.query('SELECT current_period_end FROM subscriptions')).rows[0].current_period_end?.getTime() ?? null }; };

test('active update missing current_period_end cannot demote or revoke; a later healthy update restores state', async () => {
  const before = await state(); assert.equal(before.plan, 'vip');
  await deliver(subscriptionEvent('active', {}));
  const incomplete = await state();
  assert.deepEqual(incomplete, before); assert.equal(await plan(), 'vip'); // plan, period and revocation untouched
  const end = soon(); await deliver(dahlia(end));
  const healthy = await state();
  assert.equal(healthy.revoked, false); assert.equal(healthy.plan, 'vip'); assert.equal(healthy.period, end * 1000); assert.equal(await plan(), 'vip');
});
test('malformed, ambiguous or empty period data is ignored without side effects', async () => {
  const before = await state();
  const bad = [{ current_period_end: 'soon' }, { current_period_end: -5 }, { current_period_end: 0 }, { current_period_end: 1.5 },
    { current_period_end: null }, { current_period_end: {} }, { current_period_end: true }, { current_period_end: Number.MAX_SAFE_INTEGER },
    { items: { data: [] } }, { items: { data: [{ current_period_end: 'x' }] } },
    { items: { data: [{ current_period_end: soon() }, { current_period_end: null }] } }, { items: {} }];
  for (const fields of bad) {
    await deliver(subscriptionEvent('active', fields)); await deliver(subscriptionEvent('trialing', fields));
    assert.deepEqual(await state(), before, JSON.stringify(fields)); assert.equal(await plan(), 'vip', JSON.stringify(fields));
  }
});
test('incomplete events are not recorded in the ordering fence, so a same-second valid update still applies', async () => {
  const t = sameSecond(); await deliver(subscriptionEvent('active', {}, t));
  assert.equal((await row()).billing_event_created, null);
  const end = soon(); await deliver(dahlia(end, 'active', t)); assert.equal((await state()).period, end * 1000);
});
test('valid period in the API-version-specific location: legacy top-level and dahlia item, minimum across items', async () => {
  const legacy = soon() + 100; await deliver(subscriptionEvent('active', { current_period_end: legacy })); assert.equal((await state()).period, legacy * 1000);
  const a = soon() + 5000, b = soon() + 300; await deliver(subscriptionEvent('active', { items: { data: [{ current_period_end: a }, { current_period_end: b }] } }));
  assert.equal((await state()).period, b * 1000); assert.equal(await plan(), 'vip');
});
test('an incomplete event cannot create VIP from Free and is retried instead of acknowledged when no row exists', async () => {
  await pool.query("DELETE FROM subscriptions; UPDATE users SET plan='free'");
  const e = subscriptionEvent('active', { metadata: { userId: '7' } });
  assert.equal(await status(e), 500);
  assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM subscriptions')).rows[0].n, 0);
  assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM stripe_webhook_events')).rows[0].n, 0); // claim rolled back: Stripe may retry
  assert.equal((await pool.query('SELECT plan FROM users')).rows[0].plan, 'free');
});
test('an incomplete event cannot set entitlement_revoked even if the stored plan is already Free', async () => {
  await pool.query("UPDATE users SET plan='free'");
  await deliver(subscriptionEvent('active', {})); assert.equal((await row()).entitlement_revoked, false);
});
test('nonterminal incomplete updates keep an authorized grace and its stored period', async () => {
  await deliver(failure()); const before = await state(); const grace = (await row()).payment_grace_until.getTime();
  await deliver(subscriptionEvent('past_due', {})); await deliver(subscriptionEvent('past_due', { current_period_end: 'x' }));
  await deliver(subscriptionEvent('active', {}));
  const after = await state(); assert.deepEqual(after, before);
  assert.equal((await row()).payment_grace_until.getTime(), grace); assert.equal(await plan(), 'vip');
});
test('same-second first failure still starts exactly one 72h deadline after an incomplete past_due update', async () => {
  const t = sameSecond(); await deliver(subscriptionEvent('past_due', {}, t)); await deliver(failure({}, t)); await assertGraceFrom(t);
  assert.notEqual((await state()).period, null);
});
test('successful renewal after incomplete updates clears grace', async () => {
  await deliver(failure()); await deliver(subscriptionEvent('active', {})); await deliver(modernPaid()); assert.ok(await graceCleared()); assert.equal(await plan(), 'vip');
});
test('paid invoice whose subscription lacks a verifiable period is retried, never half-applied', async () => {
  await deliver(failure()); const original = stripe.subscriptions.retrieve; const before = await state();
  stripe.subscriptions.retrieve = async () => ({ id: 'sub_test', customer: 'cus_test', status: 'active' });
  try { assert.equal(await status(modernPaid()), 500); } finally { stripe.subscriptions.retrieve = original; }
  assert.deepEqual(await state(), before); assert.equal((await row()).status, 'past_due');
  assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM stripe_webhook_events WHERE type='invoice.paid'")).rows[0].n, 0);
  await deliver(modernPaid()); assert.ok(await graceCleared()); // the retry succeeds once the period is verifiable
});
test('explicit downgrade, cancellation and unpaid still revoke immediately, even without period data', async () => {
  const client = await pool.connect();
  try { await client.query('BEGIN'); await model.setPlan(client, 7, 'free'); await client.query('COMMIT'); } finally { client.release(); }
  await deliver(subscriptionEvent('active', {})); await deliver(dahlia(soon()));
  assert.equal(await plan(), 'free'); assert.equal((await state()).plan, 'free');
  for (const terminal of ['canceled', 'unpaid']) {
    await resetBilling(); const before = await state();
    await deliver(subscriptionEvent(terminal, {}));
    const after = await state(); assert.equal(after.status, terminal); assert.equal(after.plan, 'free'); assert.equal(await plan(), 'free');
    assert.equal(after.period, before.period); // a terminal event without a period does not erase it
  }
});
test('delayed incomplete or valid events cannot resurrect terminal subscriptions', async () => {
  await deliver(subscriptionEvent('canceled', {})); await deliver(subscriptionEvent('active', {})); await deliver(dahlia(soon())); await deliver(modernPaid());
  assert.equal((await row()).status, 'canceled'); assert.equal(await plan(), 'free');
});
test('duplicate and concurrent incomplete and healthy updates converge without demotion', async () => {
  const dup = subscriptionEvent('active', {}); await deliver(dup); await deliver(dup);
  const end = soon() + 600;
  const results = await Promise.allSettled([subscriptionEvent('active', {}), dahlia(end), subscriptionEvent('active', { current_period_end: 'x' }), dahlia(end), subscriptionEvent('active', {})].map(deliver));
  for (const r of results) assert.equal(r.status, 'fulfilled');
  const s = await state(); assert.equal(s.status, 'active'); assert.equal(s.revoked, false); assert.equal(s.plan, 'vip'); assert.equal(await plan(), 'vip');
});
test('realtime entitlement fails closed when authoritative period metadata is unavailable', async () => {
  assert.equal(await plan(), 'vip');
  for (const sql of ['NULL', "'infinity'", "'-infinity'"]) {
    await pool.query(`UPDATE subscriptions SET current_period_end=${sql}`); assert.equal(await plan(), 'free', sql);
  }
  await pool.query("UPDATE subscriptions SET current_period_end=NOW()+INTERVAL '1 hour'"); assert.equal(await plan(), 'vip');
});

// ── Free-plan provenance (explicit downgrade vs automatic billing expiry) ───
const expiredActive = (time) => subscriptionEvent('active', { current_period_end: Math.floor(Date.now() / 1000) - 3600 }, time);
const userPlan = async () => (await pool.query('SELECT plan FROM users WHERE id=7')).rows[0].plan;
test('expired-period active update is automatic Free, creates no revocation, and a later healthy update restores VIP', async () => {
  await deliver(expiredActive());
  assert.equal(await plan(), 'free'); assert.equal(await userPlan(), 'free'); // expired period never grants VIP
  assert.equal((await row()).entitlement_revoked, false);                     // automatic, not an explicit downgrade
  const end = soon(); await deliver(dahlia(end));
  assert.equal((await row()).entitlement_revoked, false); assert.equal(await userPlan(), 'vip'); assert.equal(await plan(), 'vip');
  assert.equal((await state()).period, end * 1000);
});
const billingPlan = async () => (await row()).billing_plan ?? (await pool.query('SELECT billing_plan FROM subscriptions')).rows[0].billing_plan;
const setPlanFree = async () => { const c = await pool.connect(); try { await c.query('BEGIN'); await model.setPlan(c, 7, 'free'); await c.query('COMMIT'); } finally { c.release(); } };
test('billing records the plan it wrote, and automatic Free is distinguishable from operator Free', async () => {
  await deliver(dahlia(soon())); assert.equal(await billingPlan(), 'vip');
  await deliver(expiredActive()); assert.equal(await billingPlan(), 'free'); assert.equal(await userPlan(), 'free');
});
test('explicit user downgrade (setPlan) stays Free through later healthy active, paid and update events', async () => {
  await deliver(expiredActive()); // even after an automatic Free state
  await setPlanFree(); assert.equal((await row()).entitlement_revoked, true);
  await deliver(dahlia(soon())); await deliver(modernPaid()); await deliver(subscriptionEvent('active', { current_period_end: soon() + 5 }));
  assert.equal(await plan(), 'free'); assert.equal(await userPlan(), 'free'); assert.equal((await row()).entitlement_revoked, true);
});
test('administrative SQL downgrade after billing wrote VIP is detected, revoked and not undone', async () => {
  await deliver(dahlia(soon())); assert.equal(await billingPlan(), 'vip');
  await pool.query("UPDATE users SET plan='free'");
  await deliver(dahlia(soon() + 10)); await deliver(subscriptionEvent('active', { current_period_end: soon() + 20 }));
  assert.equal(await userPlan(), 'free'); assert.equal(await plan(), 'free'); assert.equal((await row()).entitlement_revoked, true);
});
test('legacy rows without provenance fail closed: Free on a live subscription is treated as a downgrade', async () => {
  assert.equal((await pool.query('SELECT billing_plan FROM subscriptions')).rows[0].billing_plan, null);
  await pool.query("UPDATE users SET plan='free'"); await deliver(dahlia(soon()));
  assert.equal(await plan(), 'free'); assert.equal((await row()).entitlement_revoked, true);
  await resetBilling(); // legacy row with VIP behaves normally and gains provenance on the first applied event
  await deliver(dahlia(soon())); assert.equal(await plan(), 'vip'); assert.equal(await billingPlan(), 'vip');
});
test('cancellation and terminal unpaid cannot be reversed from an automatic Free state', async () => {
  for (const terminal of ['canceled', 'unpaid']) {
    await resetBilling(); await deliver(expiredActive()); assert.equal(await billingPlan(), 'free');
    await deliver(subscriptionEvent(terminal, {})); assert.equal((await row()).status, terminal);
    await deliver(dahlia(soon())); await deliver(modernPaid()); await deliver(subscriptionEvent('active', { current_period_end: soon() + 5 }));
    assert.equal((await row()).status, terminal); assert.equal(await plan(), 'free'); assert.equal(await userPlan(), 'free'); assert.equal((await row()).entitlement_revoked, true);
  }
});
test('grace expiry without a webhook is not a manual downgrade; renewal afterwards restores VIP', async () => {
  await deliver(failure());
  await pool.query("UPDATE subscriptions SET first_payment_failed_at=NOW()-INTERVAL '73 hours',payment_grace_until=NOW()-INTERVAL '1 hour'");
  assert.equal(await plan(), 'free'); assert.equal(await userPlan(), 'vip'); assert.equal((await row()).entitlement_revoked, false);
  await deliver(subscriptionEvent('past_due', {})); assert.equal((await row()).entitlement_revoked, false); assert.equal(await plan(), 'free');
  await deliver(modernPaid()); assert.ok(await graceCleared()); assert.equal(await plan(), 'vip'); assert.equal((await row()).entitlement_revoked, false);
});
test('after an automatic expiry a new renewal failure receives only the approved single 72h window', async () => {
  await deliver(expiredActive()); await deliver(dahlia(soon())); assert.equal(await plan(), 'vip');
  const t = sameSecond(); await deliver(subscriptionEvent('past_due', {}, t)); await deliver(failure({}, t)); await assertGraceFrom(t);
  await deliver(failure({ attempt_count: 2 }, t + 60)); await deliver(failure({ id: 'in_next' }, t + 90)); await assertGraceFrom(t);
});
test('incomplete updates preserve an automatic Free state without revoking or restoring it', async () => {
  await deliver(expiredActive()); const before = await state();
  await deliver(subscriptionEvent('active', {})); await deliver(subscriptionEvent('active', { current_period_end: 'x' }));
  assert.deepEqual(await state(), before); assert.equal(before.revoked, false); assert.equal(await plan(), 'free');
});
test('duplicate and concurrent stale and healthy updates converge to VIP without revocation', async () => {
  const stale = expiredActive(); await deliver(stale); await deliver(stale);
  const end = soon() + 900;
  const results = await Promise.allSettled([expiredActive(), dahlia(end), expiredActive(), dahlia(end), expiredActive()].map(deliver));
  for (const r of results) assert.equal(r.status, 'fulfilled');
  const s = await state(); assert.equal(s.revoked, false);
  // Whichever order the workers took, a newer healthy event decides; a newer stale one leaves Free but never revokes.
  assert.equal(await plan(), s.plan === 'vip' ? 'vip' : 'free');
  await deliver(dahlia(end + 1)); assert.equal(await plan(), 'vip'); assert.equal((await row()).entitlement_revoked, false);
});
test('a stale VIP JWT claim never overrides the authoritative automatic or explicit Free state', async () => {
  const claim = { sid, id: 7, plan: 'vip', trial_ends_at: '2099-01-01' };
  await deliver(expiredActive()); assert.equal((await activeForClaims([claim]))[0].plan, 'free');
  await deliver(dahlia(soon())); assert.equal((await activeForClaims([claim]))[0].plan, 'vip');
  await setPlanFree(); assert.equal((await activeForClaims([claim]))[0].plan, 'free');
});
test('registration trial stays Free regardless of subscription provenance', async () => {
  await pool.query("DELETE FROM subscriptions; UPDATE users SET plan='free',trial_ends_at=NOW()+INTERVAL '7 days'");
  assert.equal(await plan(), 'free');
});
