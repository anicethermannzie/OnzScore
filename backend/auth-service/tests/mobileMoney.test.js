/**
 * Mobile Money (CinetPay): config, API calls (fetch stubbed) and controller
 * (model stubbed). The SQL in mobileMoneyModel and the VIP rule in
 * sessionModel.activeForClaims run against real PostgreSQL in
 * mobileMoney.postgres.cjs.
 */

jest.mock('../src/models/mobileMoneyModel');
jest.mock('../src/models/userModel');

const cinetpay = require('../src/config/cinetpay');
const mobileMoneyModel = require('../src/models/mobileMoneyModel');
const userModel = require('../src/models/userModel');
const controller = require('../src/controllers/mobileMoneyController');
const { planFor } = require('../src/utils/entitlements');

const ENV = { ...process.env };
const TX = 'MWABCDEF123456789A';

function makeRes() {
  return {
    statusCode: 200, body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
}

function mockFetch(...responses) {
  const calls = [];
  global.fetch = jest.fn(async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    const next = responses.shift();
    return { status: 200, json: async () => next };
  });
  return calls;
}

beforeEach(() => {
  jest.resetAllMocks();
  process.env = { ...ENV, CINETPAY_API_KEY: 'key', CINETPAY_SITE_ID: '105', CINETPAY_NOTIFY_URL: 'https://api.example.test/api/auth/billing/mobile-money/notify', CORS_ORIGIN: 'https://app.example.test' };
  delete process.env.CINETPAY_VIP_PRICE;
  delete process.env.CINETPAY_CURRENCY;
  delete process.env.CINETPAY_VIP_DAYS;
});
afterAll(() => { process.env = ENV; });

describe('config', () => {
  test('defaults: 5000 XOF for 30 days', () => {
    expect(cinetpay.offer()).toEqual({ amount: 5000, currency: 'XOF', days: 30 });
  });

  test('disabled without credentials', () => {
    delete process.env.CINETPAY_API_KEY;
    expect(cinetpay.offer()).toBeNull();
    expect(() => cinetpay.getConfig()).toThrow(cinetpay.CinetPayError);
  });

  test('rejects amounts CinetPay refuses', () => {
    process.env.CINETPAY_VIP_PRICE = '5001';
    expect(cinetpay.offer()).toBeNull();
  });
});

describe('checkPayment', () => {
  test('only code 00 + ACCEPTED is accepted', async () => {
    mockFetch(
      { code: '00', message: 'SUCCES', data: { status: 'ACCEPTED', amount: '5000', currency: 'XOF', payment_method: 'OM', operator_id: 'op1' } },
      { code: '627', message: 'TRANSACTION_CANCEL', data: { status: 'REFUSED', amount: '5000', currency: 'XOF' } },
      { code: '662', message: 'WAITING_CUSTOMER_PAYMENT', data: { status: 'WAITING_FOR_CUSTOMER' } },
      { code: '00', data: { status: 'PENDING' } },
    );
    expect(await cinetpay.checkPayment(TX)).toMatchObject({ outcome: 'accepted', amount: 5000, currency: 'XOF', paymentMethod: 'OM', operatorId: 'op1' });
    expect((await cinetpay.checkPayment(TX)).outcome).toBe('refused');
    expect((await cinetpay.checkPayment(TX)).outcome).toBe('pending');
    expect((await cinetpay.checkPayment(TX)).outcome).toBe('pending');
    expect(global.fetch.mock.calls[0][0]).toBe('https://api-checkout.cinetpay.com/v2/payment/check');
  });
});

describe('createCheckout', () => {
  test('records a pending payment and returns CinetPay\'s page', async () => {
    userModel.findById.mockResolvedValue({ id: 7 });
    mobileMoneyModel.createPayment.mockImplementation(async (p) => ({ transaction_id: p.transactionId, ...p }));
    const calls = mockFetch({ code: '201', message: 'CREATED', data: { payment_token: 'tok', payment_url: 'https://checkout.cinetpay.com/payment/tok' } });

    const res = makeRes();
    await controller.createCheckout({ user: { id: 7 }, body: { lang: 'en' } }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.url).toBe('https://checkout.cinetpay.com/payment/tok');
    expect(res.body.transactionId).toMatch(controller.TRANSACTION_ID);
    const created = mobileMoneyModel.createPayment.mock.calls[0][0];
    expect(created).toMatchObject({ userId: 7, amount: 5000, currency: 'XOF', passDays: 30 });
    const sent = calls[0].body;
    expect(sent).toMatchObject({
      apikey: 'key', site_id: '105', amount: 5000, currency: 'XOF', channels: 'MOBILE_MONEY', lang: 'en',
      transaction_id: res.body.transactionId,
      notify_url: 'https://api.example.test/api/auth/billing/mobile-money/notify',
      return_url: `https://app.example.test/billing/mobile-money?tx=${res.body.transactionId}`,
    });
    expect(sent.description).not.toMatch(/[#$_&]/);
  });

  test('503 when CinetPay is not configured', async () => {
    delete process.env.CINETPAY_SITE_ID;
    const res = makeRes();
    await controller.createCheckout({ user: { id: 7 }, body: {} }, res);
    expect(res.statusCode).toBe(503);
    expect(mobileMoneyModel.createPayment).not.toHaveBeenCalled();
  });

  test('a refused init closes the pending payment', async () => {
    userModel.findById.mockResolvedValue({ id: 7 });
    mobileMoneyModel.createPayment.mockImplementation(async (p) => ({ transaction_id: p.transactionId }));
    mobileMoneyModel.markFailedToStart.mockResolvedValue();
    mockFetch({ code: '608', message: 'MINIMUM_REQUIRED_FIELDS' });
    const res = makeRes();
    await controller.createCheckout({ user: { id: 7 }, body: {} }, res);
    expect(res.statusCode).toBe(502);
    expect(mobileMoneyModel.markFailedToStart).toHaveBeenCalledWith(expect.stringMatching(/^MW/), 'init_failed');
  });
});

describe('notify', () => {
  const pending = { transaction_id: TX, user_id: 7, status: 'pending', amount: 5000, currency: 'XOF', created_at: new Date() };

  test('GET answers 200 (CinetPay tests the URL)', async () => {
    const res = makeRes();
    await controller.notify({ method: 'GET', body: {} }, res);
    expect(res.statusCode).toBe(200);
  });

  test('never trusts the notification: settles from /check', async () => {
    mobileMoneyModel.findPayment.mockResolvedValue(pending);
    mobileMoneyModel.applyCheck.mockResolvedValue({ ...pending, status: 'accepted' });
    mockFetch({ code: '00', data: { status: 'ACCEPTED', amount: '5000', currency: 'XOF' } });
    const res = makeRes();
    await controller.notify({ method: 'POST', body: { cpm_trans_id: TX, cpm_site_id: '105', cpm_result: '00' } }, res);
    expect(res.statusCode).toBe(200);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(mobileMoneyModel.applyCheck).toHaveBeenCalledWith(TX, expect.objectContaining({ outcome: 'accepted', amount: 5000 }));
  });

  test('already settled payments are not re-checked', async () => {
    mobileMoneyModel.findPayment.mockResolvedValue({ ...pending, status: 'accepted' });
    global.fetch = jest.fn();
    const res = makeRes();
    await controller.notify({ method: 'POST', body: { cpm_trans_id: TX } }, res);
    expect(res.statusCode).toBe(200);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('unknown or malformed ids are acknowledged without work', async () => {
    global.fetch = jest.fn();
    mobileMoneyModel.findPayment.mockResolvedValue(null);
    for (const id of ['', 'x; DROP', TX]) {
      const res = makeRes();
      await controller.notify({ method: 'POST', body: { cpm_trans_id: id } }, res);
      expect(res.statusCode).toBe(200);
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('500 when the check fails, so CinetPay retries', async () => {
    mobileMoneyModel.findPayment.mockResolvedValue(pending);
    global.fetch = jest.fn(async () => { throw new Error('timeout'); });
    const res = makeRes();
    await controller.notify({ method: 'POST', body: { cpm_trans_id: TX } }, res);
    expect(res.statusCode).toBe(500);
    expect(mobileMoneyModel.applyCheck).not.toHaveBeenCalled();
  });
});

describe('getPayment', () => {
  test('another user\'s transaction is a 404', async () => {
    mobileMoneyModel.findPayment.mockResolvedValue({ transaction_id: TX, user_id: 8, status: 'accepted' });
    const res = makeRes();
    await controller.getPayment({ user: { id: 7 }, params: { transactionId: TX } }, res);
    expect(res.statusCode).toBe(404);
  });

  test('a pending payment is checked with CinetPay on the return page', async () => {
    const pending = { transaction_id: TX, user_id: 7, status: 'pending', amount: 5000, currency: 'XOF', pass_days: 30, created_at: new Date() };
    mobileMoneyModel.findPayment.mockResolvedValue(pending);
    mobileMoneyModel.applyCheck.mockResolvedValue({ ...pending, status: 'accepted', pass_ends_at: '2026-11-13T00:00:00.000Z' });
    mockFetch({ code: '00', data: { status: 'ACCEPTED', amount: '5000', currency: 'XOF' } });
    const res = makeRes();
    await controller.getPayment({ user: { id: 7 }, params: { transactionId: TX } }, res);
    expect(res.body).toMatchObject({ status: 'accepted', passEndsAt: '2026-11-13T00:00:00.000Z', passDays: 30 });
  });
});

describe('planFor', () => {
  test('VIP from Stripe or from an unexpired pass', () => {
    const now = new Date('2026-10-14T12:00:00Z');
    expect(planFor({ plan: 'vip' }, now)).toBe('vip');
    expect(planFor({ plan: 'free', vip_pass_until: '2026-10-20T00:00:00Z' }, now)).toBe('vip');
    expect(planFor({ plan: 'free', vip_pass_until: '2026-10-01T00:00:00Z' }, now)).toBe('free');
    expect(planFor({ plan: 'free', vip_pass_until: null }, now)).toBe('free');
  });
});
