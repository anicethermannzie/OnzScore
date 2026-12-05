const { createSessionValidator } = require('../src/services/sessionValidation');
const { randomBytes } = require('crypto');
const tick = () => new Promise(setImmediate);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let previous;
beforeAll(() => { previous = process.env.INTERNAL_API_KEY; process.env.INTERNAL_API_KEY = randomBytes(32).toString('hex'); });
afterAll(() => { if (previous === undefined) delete process.env.INTERNAL_API_KEY; else process.env.INTERNAL_API_KEY = previous; });

test('1001 synthetic tokens retain batching with at most two requests in flight', async () => {
  let concurrent = 0, peak = 0;
  const validator = createSessionValidator({ fetchStatus: async (_url, options) => {
    peak = Math.max(peak, ++concurrent);
    expect(options.headers['X-Internal-Api-Key']).toBe(process.env.INTERNAL_API_KEY);
    await delay(5);
    concurrent--;
    return { ok: true, json: async () => ({ active: JSON.parse(options.body).tokens.map(() => true) }) };
  } });
  const started = Date.now();
  const results = await Promise.all(Array.from({ length: 1001 }, (_, i) => validator.validateSession(`synthetic-${i}`)));
  expect(results.every(Boolean)).toBe(true);
  expect(peak).toBe(2);
  expect(validator.stats()).toMatchObject({ requests: 11, peakActive: 2, peakPending: 1001, active: 0, pending: 0 });
  console.log(JSON.stringify({ syntheticTokens: 1001, requests: 11, peakConcurrent: peak, elapsedMs: Date.now() - started }));
});

test('a full queue rejects excess work immediately and expires queued work without dispatch', async () => {
  jest.useFakeTimers();
  try {
  let release;
  const validator = createSessionValidator({ maxConcurrent: 1, maxPending: 2, queueTimeoutMs: 20,
    fetchStatus: () => new Promise(resolve => { release = () => resolve({ ok: true, json: async () => ({ active: [true] }) }); }) });
  const first = validator.validateSession('first');
  await jest.advanceTimersByTimeAsync(0);
  const started = Date.now();
  const queued = [validator.validateSession('second'), validator.validateSession('third')];
  expect(await validator.validateSession('fourth')).toBe(false);
  expect(validator.stats().pending).toBe(2);
  await jest.advanceTimersByTimeAsync(20);
  expect(await Promise.all(queued)).toEqual([false, false]);
  expect(Date.now() - started).toBeLessThan(250);
  expect(validator.stats()).toMatchObject({ saturated: 1, queueExpired: 2, requests: 1, pending: 0 });
  release(); expect(await first).toBe(true);
  } finally {
    jest.useRealTimers();
  }
});

test('request deadlines fail closed and free concurrency for the next generation', async () => {
  const validator = createSessionValidator({ requestTimeoutMs: 25,
    fetchStatus: (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('synthetic timeout')), { once: true })) });
  const started = Date.now();
  expect(await validator.validateSession('first')).toBe(false);
  expect(Date.now() - started).toBeLessThan(250);
  expect(validator.stats()).toMatchObject({ active: 0, pending: 0 });
  expect(await validator.validateSession('first')).toBe(false);
  expect(validator.stats().requests).toBe(2);
});

test('queued operations never join an already dispatched positive snapshot', async () => {
  let release;
  const validator = createSessionValidator({ maxConcurrent: 1, fetchStatus: jest.fn()
    .mockImplementationOnce(() => new Promise(resolve => { release = () => resolve({ ok: true, json: async () => ({ active: [true] }) }); }))
    .mockResolvedValue({ ok: true, json: async () => ({ active: [false] }) }) });
  const older = validator.validateSession('same'); await tick();
  const later = validator.validateSession('same');
  expect(later).not.toBe(older);
  expect(validator.validateSession('same')).toBe(later);
  release(); expect(await older).toBe(true); expect(await later).toBe(false);
});
