/**
 * Card VIP pass (one-off Stripe payment): offer, checkout and the signed
 * webhook that grants the pass. Same approach as billingController.test.js:
 * real Stripe signature verification, Stripe API calls stubbed.
 */

const Stripe = require('stripe');

const mockStripeClient = new Stripe('sk_test_fake_key_local_hmac_only');
mockStripeClient.customers.create = jest.fn();
mockStripeClient.customers.del = jest.fn();
mockStripeClient.checkout.sessions.create = jest.fn();
mockStripeClient.prices.retrieve = jest.fn();

const WEBHOOK_SECRET = 'whsec_test_secret';
let mockPassPrice = 'price_test_pass_299';

jest.mock('../src/config/stripe', () => ({
  getStripeClient: jest.fn(() => mockStripeClient),
  getPriceId: () => 'price_test_vip_monthly',
  getWebhookSecret: () => 'whsec_test_secret',
  getPassPriceId: () => mockPassPrice,
  getPassDays: () => 3,
  APP_TAG: 'onzscore',
  isTaxEnabled: () => false,
}));
jest.mock('../src/config/database', () => ({ pool: { connect: jest.fn() } }));
jest.mock('../src/models/subscriptionModel');
jest.mock('../src/models/userModel');
jest.mock('../src/models/vipPassModel');
jest.mock('../src/models/referralModel');

const { pool } = require('../src/config/database');
const subscriptionModel = require('../src/models/subscriptionModel');
const userModel = require('../src/models/userModel');
const vipPassModel = require('../src/models/vipPassModel');
const referralModel = require('../src/models/referralModel');
const billingController = require('../src/controllers/billingController');

function makeRes() {
  return {
    statusCode: 200, body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    sendStatus(code) { this.statusCode = code; this.body = undefined; return this; },
  };
}
function signedRequest(payload) {
  const raw = Buffer.from(JSON.stringify(payload));
  const header = Stripe.webhooks.generateTestHeaderString({ payload: raw, secret: WEBHOOK_SECRET });
  return { headers: { 'stripe-signature': header }, body: raw };
}
function passEvent(overrides = {}) {
  return {
    id: `evt_${Math.random()}`, type: 'checkout.session.completed', created: 1_800_000_000,
    data: { object: {
      id: 'cs_test_pass_1', mode: 'payment', payment_status: 'paid', customer: 'cus_1',
      metadata: { userId: '7', kind: 'vip_pass' }, ...overrides,
    } },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPassPrice = 'price_test_pass_299';
  const client = { query: jest.fn(async () => ({ rows: [] })), release: jest.fn() };
  pool.connect.mockResolvedValue(client);
  subscriptionModel.claimWebhookEvent.mockResolvedValue(true);
  vipPassModel.hasPassForStripeSession.mockResolvedValue(false);
  vipPassModel.grantPass.mockResolvedValue({ starts_at: new Date(), ends_at: new Date() });
  referralModel.grantRewardForFirstPayment.mockResolvedValue(undefined);
});

describe('getPassOffer', () => {
  test('reports price, currency and length from the Stripe one-time price', async () => {
    mockStripeClient.prices.retrieve.mockResolvedValue({ active: true, type: 'one_time', unit_amount: 299, currency: 'usd' });
    const res = makeRes();
    await billingController.getPassOffer({}, res);
    expect(res.body).toEqual({ enabled: true, amount: 2.99, currency: 'USD', days: 3 });
    expect(mockStripeClient.prices.retrieve).toHaveBeenCalledWith('price_test_pass_299');
  });

  test('is disabled when no pass price is configured', async () => {
    mockPassPrice = null;
    const res = makeRes();
    await billingController.getPassOffer({}, res);
    expect(res.body).toEqual({ enabled: false });
  });
});

describe('createPassCheckoutSession', () => {
  test('one-off payment at the server price, tagged with the user and the pass kind', async () => {
    userModel.findById.mockResolvedValue({ id: 7, email: 'u@example.test', plan: 'free' });
    subscriptionModel.findLatestByUserId.mockResolvedValue(null);
    subscriptionModel.getStripeCustomerId.mockResolvedValue('cus_1');
    mockStripeClient.checkout.sessions.create.mockResolvedValue({ url: 'https://checkout.stripe.test/s' });
    const res = makeRes();
    await billingController.createPassCheckoutSession({ user: { id: 7 }, body: { price: 'price_attacker_cheap' } }, res);
    expect(res.statusCode).toBe(200);
    const args = mockStripeClient.checkout.sessions.create.mock.calls[0][0];
    expect(args.mode).toBe('payment');
    expect(args.line_items).toEqual([{ price: 'price_test_pass_299', quantity: 1 }]);
    expect(args.metadata).toEqual({ userId: '7', kind: 'vip_pass', app: 'onzscore' });
    expect(args.payment_intent_data.metadata.app).toBe('onzscore');
    expect(args.client_reference_id).toBe('7');
  });

  test('an active subscriber is not sold a pass', async () => {
    userModel.findById.mockResolvedValue({ id: 7, email: 'u@example.test', plan: 'vip' });
    subscriptionModel.findLatestByUserId.mockResolvedValue({ status: 'active' });
    const res = makeRes();
    await billingController.createPassCheckoutSession({ user: { id: 7 } }, res);
    expect(res.statusCode).toBe(409);
    expect(mockStripeClient.checkout.sessions.create).not.toHaveBeenCalled();
  });

  test('503 when the pass is not offered', async () => {
    mockPassPrice = null;
    const res = makeRes();
    await billingController.createPassCheckoutSession({ user: { id: 7 } }, res);
    expect(res.statusCode).toBe(503);
  });
  test('reuses the winning Stripe customer and removes an orphan after a race', async () => {
    userModel.findById.mockResolvedValue({ id: 7, email: 'u@example.test', plan: 'free' });
    subscriptionModel.findLatestByUserId.mockResolvedValue(null);
    subscriptionModel.getStripeCustomerId.mockResolvedValue(null);
    mockStripeClient.customers.create.mockResolvedValue({ id: 'cus_orphan' });
    subscriptionModel.setStripeCustomerIdIfUnset.mockResolvedValue('cus_winner');
    mockStripeClient.checkout.sessions.create.mockResolvedValue({ url: 'https://checkout.stripe.com/test' });
    const res = makeRes();
    await billingController.createPassCheckoutSession({ user: { id: 7 } }, res);
    expect(res.statusCode).toBe(200);
    expect(mockStripeClient.customers.del).toHaveBeenCalledWith('cus_orphan');
    expect(mockStripeClient.checkout.sessions.create).toHaveBeenCalledWith(expect.objectContaining({ customer: 'cus_winner' }));
  });
  test('does not sell a pass to a past-due subscriber with a stale free plan', async () => {
    userModel.findById.mockResolvedValue({ id: 7, plan: 'free' });
    subscriptionModel.findLatestByUserId.mockResolvedValue({ status: 'past_due' });
    const res = makeRes();
    await billingController.createPassCheckoutSession({ user: { id: 7 } }, res);
    expect(res.statusCode).toBe(409);
    expect(mockStripeClient.checkout.sessions.create).not.toHaveBeenCalled();
  });
});

describe('webhook: card pass', () => {
  test('ignores an explicitly foreign app even when its customer matches a user', async () => {
    const client = await pool.connect();
    client.query.mockResolvedValue({ rows: [{ id: 7 }] });
    const res = makeRes();
    await billingController.webhook(signedRequest(passEvent({ metadata: { userId: '7', kind: 'vip_pass', app: 'another-app' } })), res);
    expect(res.statusCode).toBe(200);
    expect(vipPassModel.grantPass).not.toHaveBeenCalled();
    expect(referralModel.grantRewardForFirstPayment).not.toHaveBeenCalled();
  });
  test('a paid pass session grants 3 days of VIP once, and counts as a first payment for referral', async () => {
    const res = makeRes();
    await billingController.webhook(signedRequest(passEvent()), res);
    expect(res.statusCode).toBe(200);
    expect(vipPassModel.grantPass).toHaveBeenCalledWith(expect.anything(), 7, 3, { stripeSessionId: 'cs_test_pass_1' });
    expect(referralModel.grantRewardForFirstPayment).toHaveBeenCalledWith(expect.anything(), 7, 'stripe', 'cs_test_pass_1');
    expect(subscriptionModel.applyBillingEvent).not.toHaveBeenCalled();
  });

  test('a session already granted is not granted again', async () => {
    vipPassModel.hasPassForStripeSession.mockResolvedValue(true);
    const res = makeRes();
    await billingController.webhook(signedRequest(passEvent()), res);
    expect(res.statusCode).toBe(200);
    expect(vipPassModel.grantPass).not.toHaveBeenCalled();
  });

  test('an unpaid session grants nothing', async () => {
    const res = makeRes();
    await billingController.webhook(signedRequest(passEvent({ payment_status: 'unpaid' })), res);
    expect(vipPassModel.grantPass).not.toHaveBeenCalled();
  });

  test('a forged event (bad signature) grants nothing', async () => {
    const res = makeRes();
    const req = signedRequest(passEvent());
    req.headers['stripe-signature'] = 't=1,v1=forged';
    await billingController.webhook(req, res);
    expect(res.statusCode).toBe(400);
    expect(vipPassModel.grantPass).not.toHaveBeenCalled();
  });
});
