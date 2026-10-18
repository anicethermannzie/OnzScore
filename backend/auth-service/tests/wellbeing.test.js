/**
 * Wellbeing controller (model stubbed): input validation and responses.
 * The SQL runs against real PostgreSQL in wellbeing.postgres.cjs.
 */

jest.mock('../src/models/wellbeingModel', () => ({
  CALM_DAYS: [1, 3, 7, 30],
  CURRENCIES: { XOF: { minBudget: 100 }, USD: { minBudget: 1 } },
  summary: jest.fn(),
  setBudget: jest.fn(),
  addSpend: jest.fn(),
  deleteSpend: jest.fn(),
  startCalm: jest.fn(),
}));

const wellbeing = require('../src/models/wellbeingModel');
const controller = require('../src/controllers/wellbeingController');

const SUMMARY = { monthlyBudget: 10000, spentThisMonth: 8500, usedRatio: 0.85, calmUntil: null, entries: [] };

function makeRes() {
  return {
    statusCode: 200, body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}
const req = (body = {}, params = {}) => ({ user: { id: 7 }, body, params });

beforeEach(() => {
  jest.clearAllMocks();
  wellbeing.summary.mockResolvedValue(SUMMARY);
});

test('returns the summary', async () => {
  const res = makeRes();
  await controller.getWellbeing(req(), res);
  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual(SUMMARY);
  expect(wellbeing.summary).toHaveBeenCalledWith(7);
});

test('budget: a whole amount in FCFA or US dollars, or null', async () => {
  let res = makeRes();
  await controller.setBudget(req({ amount: 15000, currency: 'XOF' }), res);
  expect(res.statusCode).toBe(200);
  expect(wellbeing.setBudget).toHaveBeenCalledWith(7, 15000, 'XOF');

  res = makeRes();
  await controller.setBudget(req({ amount: 50, currency: 'USD' }), res);
  expect(res.statusCode).toBe(200);
  expect(wellbeing.setBudget).toHaveBeenLastCalledWith(7, 50, 'USD');

  res = makeRes();
  await controller.setBudget(req({ amount: null }), res);
  expect(wellbeing.setBudget).toHaveBeenLastCalledWith(7, null, undefined);

  for (const body of [{ amount: 50, currency: 'XOF' }, { amount: 12.5 }, { amount: 'abc' }, { amount: -1 }, { amount: 10, currency: 'EUR' }]) {
    res = makeRes();
    await controller.setBudget(req(body), res);
    expect(res.statusCode).toBe(400);
  }
});

test('spend: positive amount, short note', async () => {
  let res = makeRes();
  await controller.addSpend(req({ amount: 2000, note: 'samedi' }), res);
  expect(res.statusCode).toBe(200);
  expect(wellbeing.addSpend).toHaveBeenCalledWith(7, 2000, 'samedi');

  res = makeRes();
  await controller.addSpend(req({ amount: 0 }), res);
  expect(res.statusCode).toBe(400);
  res = makeRes();
  await controller.addSpend(req({ amount: 100, note: 'x'.repeat(61) }), res);
  expect(res.statusCode).toBe(400);
});

test('delete spend: 404 when not the user\'s entry', async () => {
  wellbeing.deleteSpend.mockResolvedValue(false);
  const res = makeRes();
  await controller.deleteSpend(req({}, { id: '12' }), res);
  expect(res.statusCode).toBe(404);
  expect(wellbeing.deleteSpend).toHaveBeenCalledWith(7, 12);
});

test('calm: only 1, 3, 7 or 30 days', async () => {
  let res = makeRes();
  await controller.startCalm(req({ days: 7 }), res);
  expect(res.statusCode).toBe(200);
  expect(wellbeing.startCalm).toHaveBeenCalledWith(7, 7);

  res = makeRes();
  await controller.startCalm(req({ days: 2 }), res);
  expect(res.statusCode).toBe(400);
});
