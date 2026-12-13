const mockGuardedSend = jest.fn(async () => ({ statusCode: 201 }));
jest.mock('node:dns', () => ({ promises: { lookup: jest.fn() } }));
jest.mock('axios', () => ({ get: jest.fn(() => { throw new Error('Unexpected external fetch'); }) }));
jest.mock('node-cron', () => ({ schedule: jest.fn(() => ({ stop: jest.fn() })) }));
jest.mock('web-push', () => ({ setVapidDetails: jest.fn(), sendNotification: jest.fn(() => { throw new Error('Unsafe direct sender'); }) }));
jest.mock('../src/services/pushTransport', () => ({ createPushTransport: jest.fn(() => ({ send: mockGuardedSend })) }));
jest.mock('../src/utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
const lookup = require('node:dns').promises.lookup;
const transport = require('../src/services/pushTransport');
const webpush = require('web-push');
const cron = require('node-cron');
const logger = require('../src/utils/logger');
beforeEach(() => {
  lookup.mockReset().mockResolvedValue([{ address: '8.8.8.8', family: 4 }]);
  mockGuardedSend.mockReset().mockResolvedValue({ statusCode: 201 });
  jest.clearAllMocks();
});
/**
 * Web Push: subscription validation, storage, the daily free-pick send, and
 * cleanup of endpoints the push service reports as gone.
 */
process.env.VAPID_PUBLIC_KEY = '';
const push = require('../src/services/pushService');

class FakeRedis {
  constructor() { this.hash = {}; this.kv = {}; }
  async hset(_k, field, value) { this.hash[field] = value; return 1; }
  async hgetall() { return { ...this.hash }; }
  async hdel(_k, field) { const had = field in this.hash; delete this.hash[field]; return had ? 1 : 0; }
  async set(key, value, _ex, _ttl, nx) { if (nx === 'NX' && key in this.kv) return null; this.kv[key] = value; return 'OK'; }
  async del(key) { delete this.kv[key]; return 1; }
}

const sub = (n) => ({ endpoint: `https://fcm.googleapis.com/wp/${n}`, keys: { p256dh: 'BPk', auth: 'aut' } });
const PICK = { date: '2026-10-14', fixture_id: 42, home_team: 'Arsenal', away_team: 'Chelsea' };

test('result receipts prevent duplicate delivery and failed subscriptions can retry independently', async () => {
  const redis = new FakeRedis();
  await push.saveSubscription(redis, sub(1), 'en');
  await push.saveSubscription(redis, sub(2), 'fr');
  const messages = push.buildFreePickMessages(PICK);
  let failSecond = true;
  const send = jest.fn(async (subscription) => {
    if (subscription.endpoint.endsWith('/2') && failSecond) throw Error('temporary');
  });
  expect(await push.sendToAll(redis, messages, send, 'daily-test')).toMatchObject({ sent: 1, failed: 1 });
  failSecond = false;
  expect(await push.sendToAll(redis, messages, send, 'daily-test')).toMatchObject({ sent: 1, failed: 0 });
  expect(await push.sendToAll(redis, messages, send, 'daily-test')).toMatchObject({ sent: 0, failed: 0 });
  expect(send).toHaveBeenCalledTimes(3);
});

describe('validateSubscription', () => {
  test('accepts a normal subscription', () => expect(push.validateSubscription(sub(1))).toBeNull());
  test.each([
    ['nothing', undefined],
    ['http endpoint', { endpoint: 'http://x.com/a', keys: { p256dh: 'a', auth: 'b' } }],
    ['bad url', { endpoint: 'not a url', keys: { p256dh: 'a', auth: 'b' } }],
    ['missing keys', { endpoint: 'https://x.com/a' }],
    ['huge endpoint', { endpoint: `https://x.com/${'a'.repeat(2000)}`, keys: { p256dh: 'a', auth: 'b' } }],
  ])('rejects %s', (_l, value) => expect(push.validateSubscription(value)).not.toBeNull());
});

describe('storage', () => {
  test('the same browser subscribing twice is stored once, with its language', async () => {
    const redis = new FakeRedis();
    await push.saveSubscription(redis, sub(1), 'fr');
    await push.saveSubscription(redis, sub(1), 'fr');
    await push.saveSubscription(redis, sub(2), 'xx');
    const records = Object.values(redis.hash).map((r) => JSON.parse(r));
    expect(records).toHaveLength(2);
    expect(records.map((r) => r.locale).sort()).toEqual(['en', 'fr']);
    await push.removeSubscription(redis, sub(1).endpoint);
    expect(Object.keys(redis.hash)).toHaveLength(1);
  });
});

describe('daily free-pick push', () => {
  test('sends each subscriber the message in their language and drops gone endpoints', async () => {
    const redis = new FakeRedis();
    await push.saveSubscription(redis, sub(1), 'fr');
    await push.saveSubscription(redis, sub(2), 'en');
    await push.saveSubscription(redis, sub(3), 'en');
    const sent = [];
    const send = async (subscription, payload) => {
      if (subscription.endpoint.endsWith('/3')) { const e = new Error('gone'); e.statusCode = 410; throw e; }
      sent.push({ endpoint: subscription.endpoint, payload: JSON.parse(payload) });
    };
    const counts = await push.runDailyFreePick(redis, { fetchPick: async () => PICK, send });
    expect(counts).toEqual({ sent: 2, removed: 1, failed: 0 });
    const fr = sent.find((s) => s.endpoint.endsWith('/1')).payload;
    const en = sent.find((s) => s.endpoint.endsWith('/2')).payload;
    expect(fr.title).toBe('Pronostic gratuit du jour');
    expect(en.title).toBe('Free pick of the day');
    expect(fr.url).toBe('/predictions/42');
    expect(Object.keys(redis.hash)).toHaveLength(2);
  });

  test('runs once per day even if triggered twice', async () => {
    const redis = new FakeRedis();
    await push.saveSubscription(redis, sub(1), 'en');
    const send = jest.fn(async () => {});
    await push.runDailyFreePick(redis, { fetchPick: async () => PICK, send });
    const second = await push.runDailyFreePick(redis, { fetchPick: async () => PICK, send });
    expect(second).toEqual({ skipped: 'already sent' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  test('no pick today sends nothing; a failed lookup can be retried', async () => {
    const redis = new FakeRedis();
    await push.saveSubscription(redis, sub(1), 'en');
    const send = jest.fn(async () => {});
    expect(await push.runDailyFreePick(redis, { fetchPick: async () => { throw new Error('down'); }, send }))
      .toEqual({ skipped: 'pick unavailable' });
    expect(await push.runDailyFreePick(redis, { fetchPick: async () => null, send }))
      .toEqual({ skipped: 'no pick today' });
    expect(send).not.toHaveBeenCalled();
  });
});


describe('SSRF-safe registration and dispatch', () => {
  test('registration refuses unsupported or unsafe destinations without Redis writes', async () => {
    const redis = new FakeRedis(); const store = jest.spyOn(redis, 'hset');
    await expect(push.saveSubscription(redis, { ...sub(1), endpoint: 'https://attacker.example/a' }, 'en')).rejects.toMatchObject({ code: 'INVALID_SUBSCRIPTION' });
    expect(lookup).not.toHaveBeenCalled();
    lookup.mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
    await expect(push.saveSubscription(redis, sub(1), 'en')).rejects.toMatchObject({ code: 'NON_PUBLIC_DNS_ANSWER' });
    expect(store).not.toHaveBeenCalled();
  });
  test('registration snapshots fields before DNS and preserves the opaque identity', async () => {
    const redis = new FakeRedis(); let release;
    lookup.mockImplementation(() => new Promise(resolve => { release = resolve; }));
    const input = sub(1); const original = input.endpoint;
    const saving = push.saveSubscription(redis, input, 'fr');
    await Promise.resolve();
    input.endpoint = 'https://attacker.example/changed'; input.keys.auth = 'changed';
    release([{ address: '8.8.8.8', family: 4 }]); await saving;
    const record = JSON.parse(redis.hash[push.endpointId(original)]);
    expect(record.subscription.endpoint).toBe(original); expect(record.subscription.keys.auth).toBe('aut');
    expect(record.locale).toBe('fr');
  });
  test('unsafe, unapproved, malformed and structurally invalid historical records are retained and never sent', async () => {
    const redis = new FakeRedis(); const send = jest.fn();
    redis.hash.one = JSON.stringify({ subscription: { ...sub(1), endpoint: 'https://127.0.0.1/a' } });
    redis.hash.two = JSON.stringify({ subscription: { ...sub(2), endpoint: 'https://attacker.example/a' } });
    redis.hash.three = 'not JSON'; redis.hash.four = 'null';
    redis.hash.five = JSON.stringify({ subscription: sub(5) });
    lookup.mockResolvedValue([{ address: '10.0.0.1', family: 4 }]);
    const remove = jest.spyOn(redis, 'hdel');
    expect(await push.sendToAll(redis, push.buildFreePickMessages(PICK), send)).toEqual({ sent: 0, removed: 0, failed: 5 });
    expect(send).not.toHaveBeenCalled(); expect(remove).not.toHaveBeenCalled(); expect(Object.keys(redis.hash)).toHaveLength(5);
  });
  test('safe historical records use guarded delivery with TTL and never the direct library sender', async () => {
    const redis = new FakeRedis(); await push.saveSubscription(redis, sub(1), 'fr');
    lookup.mockClear(); const guarded = mockGuardedSend;
    expect(await push.sendToAll(redis, push.buildFreePickMessages(PICK))).toEqual({ sent: 1, removed: 0, failed: 0 });
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(guarded).toHaveBeenCalledWith(sub(1), JSON.stringify(push.buildFreePickMessages(PICK).fr), { TTL: 21600 });
    expect(webpush.sendNotification).not.toHaveBeenCalled();
  });
  test.each([404, 410])('preserves provider %s removal', async statusCode => {
    const redis = new FakeRedis(); await push.saveSubscription(redis, sub(1), 'en');
    const guarded = mockGuardedSend;
    guarded.mockRejectedValue(Object.assign(new Error('sanitized'), { statusCode, code: 'HTTP_STATUS' }));
    expect(await push.sendToAll(redis, push.buildFreePickMessages(PICK))).toEqual({ sent: 0, removed: 1, failed: 0 });
    expect(Object.keys(redis.hash)).toHaveLength(0);
  });
  test.each([302, 429, 500, undefined])('retains subscriptions on other delivery failure %s', async statusCode => {
    const redis = new FakeRedis(); await push.saveSubscription(redis, sub(1), 'en');
    const guarded = mockGuardedSend;
    guarded.mockRejectedValue(Object.assign(new Error('sensitive endpoint detail'), { statusCode }));
    const remove = jest.spyOn(redis, 'hdel');
    expect(await push.sendToAll(redis, push.buildFreePickMessages(PICK))).toEqual({ sent: 0, removed: 0, failed: 1 });
    expect(remove).not.toHaveBeenCalled(); expect(JSON.stringify(logger.error.mock.calls)).not.toContain('sensitive');
  });
  test('retains records on dispatch DNS failure', async () => {
    const redis = new FakeRedis(); await push.saveSubscription(redis, sub(1), 'en'); lookup.mockRejectedValue(new Error('DNS failure'));
    const guarded = mockGuardedSend;
    expect(await push.sendToAll(redis, push.buildFreePickMessages(PICK))).toEqual({ sent: 0, removed: 0, failed: 1 });
    expect(guarded).not.toHaveBeenCalled(); expect(Object.keys(redis.hash)).toHaveLength(1);
  });
  test('preserves maximum batch size of ten using synchronization barriers', async () => {
    const redis = new FakeRedis(); for (let i = 0; i < 11; i++) await push.saveSubscription(redis, sub(i), 'en');
    let entered; const firstBatch = new Promise(resolve => { entered = resolve; }); const releases = [];
    const send = jest.fn(() => new Promise(resolve => { releases.push(resolve); if (releases.length === 10) entered(); }));
    const running = push.sendToAll(redis, push.buildFreePickMessages(PICK), send);
    await firstBatch; expect(send).toHaveBeenCalledTimes(10);
    let lastEntered; const lastBatch = new Promise(resolve => { lastEntered = resolve; });
    send.mockImplementation(async () => { lastEntered(); });
    releases.forEach(release => release()); await lastBatch;
    expect(await running).toEqual({ sent: 11, removed: 0, failed: 0 });
  });
  test('preserves optional enablement and UTC daily scheduling without starting a timer', () => {
    const old = { publicKey: push.config.publicKey, privateKey: push.config.privateKey };
    try {
      push.config.publicKey = ''; push.config.privateKey = ''; expect(push.startDailyPush(new FakeRedis())).toBeNull();
      expect(cron.schedule).not.toHaveBeenCalled();
      push.config.publicKey = 'synthetic'; push.config.privateKey = 'synthetic'; push.startDailyPush(new FakeRedis());
      expect(cron.schedule).toHaveBeenCalledWith(push.config.dailyCron, expect.any(Function), { timezone: 'UTC' });
    } finally { Object.assign(push.config, old); }
  });
});
