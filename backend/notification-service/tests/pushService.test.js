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

const sub = (n) => ({ endpoint: `https://push.example.com/send/${n}`, keys: { p256dh: 'BPk', auth: 'aut' } });
const PICK = { date: '2026-10-14', fixture_id: 42, home_team: 'Arsenal', away_team: 'Chelsea' };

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
