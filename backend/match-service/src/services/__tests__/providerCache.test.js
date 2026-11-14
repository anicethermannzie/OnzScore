jest.mock('../../config/apiFootball', () => ({ get: jest.fn() }));
jest.mock('../../config/redis', () => ({ get: jest.fn(), setex: jest.fn() }));
const { createProviderCache } = require('../providerCache');

function setup() {
  let now = 0;
  const entries = new Map();
  const cache = {
    get: jest.fn(async (key) => {
      const entry = entries.get(key);
      return entry && entry.until > now ? entry.value : null;
    }),
    setex: jest.fn(async (key, ttl, value) => { entries.set(key, { value, until: now + ttl }); }),
  };
  const client = { get: jest.fn(async () => ({ data: { response: [{ fixture: { id: 1 } }] } })) };
  return { source: createProviderCache(client, cache), client, cache, advance: (seconds) => { now += seconds; } };
}

test('twenty concurrent consumers cause one provider call; warm reads cause none', async () => {
  const { source, client } = setup();
  await Promise.all(Array.from({ length: 20 }, () => source.get('/fixtures/events', { params: { fixture: 1 } })));
  await source.get('/fixtures/events', { params: { fixture: '1' } });
  expect(client.get).toHaveBeenCalledTimes(1);
  expect(source.takeUsage()['/fixtures/events']).toEqual({ hits: 1, shared: 19, outbound: 1, errors: 0 });
});

test('live event data expires after 15 seconds and refreshes', async () => {
  const { source, client, advance } = setup();
  await source.get('/fixtures/events', { params: { fixture: 1 } });
  advance(14);
  await source.get('/fixtures/events', { params: { fixture: 1 } });
  expect(client.get).toHaveBeenCalledTimes(1);
  advance(2);
  await source.get('/fixtures/events', { params: { fixture: 1 } });
  expect(client.get).toHaveBeenCalledTimes(2);
});

test('live scores, individual fixture state and prices have no extra temporal cache', async () => {
  const { source, client, cache } = setup();
  for (const [path, params] of [
    ['/fixtures', { live: 'all' }], ['/fixtures', { id: 1 }], ['/odds', { fixture: 1 }],
  ]) {
    await Promise.all([source.get(path, { params }), source.get(path, { params })]);
    await source.get(path, { params });
  }
  expect(client.get).toHaveBeenCalledTimes(6);
  expect(cache.setex).not.toHaveBeenCalled();
});

test('keys ignore parameter order but isolate dates, fixture IDs and time zones', async () => {
  const { source, client } = setup();
  await source.get('/fixtures', { params: { date: '2026-11-14', timezone: 'America/New_York' } });
  await source.get('/fixtures', { params: { timezone: 'America/New_York', date: '2026-11-14' } });
  await source.get('/fixtures', { params: { date: '2026-11-14', timezone: 'Asia/Tokyo' } });
  await source.get('/fixtures', { params: { date: '2026-11-15', timezone: 'America/New_York' } });
  expect(client.get).toHaveBeenCalledTimes(3);
});

test('a caller cannot mutate another consumer or a cached response', async () => {
  const { source } = setup();
  const [one, two] = await Promise.all([source.get('/fixtures'), source.get('/fixtures')]);
  one.data.response[0].fixture.id = 99;
  expect(two.data.response[0].fixture.id).toBe(1);
  expect((await source.get('/fixtures')).data.response[0].fixture.id).toBe(1);
});

test('failures and provider error bodies are not cached; the next request can recover', async () => {
  const { source, client, cache } = setup();
  client.get.mockRejectedValueOnce(new Error('outage'));
  await expect(source.get('/fixtures')).rejects.toThrow('outage');
  client.get.mockResolvedValueOnce({ data: { errors: { requests: 'quota' } } });
  await expect(source.get('/fixtures')).rejects.toThrow('API-Football returned errors');
  expect(cache.setex).not.toHaveBeenCalled();
  await source.get('/fixtures');
  expect(client.get).toHaveBeenCalledTimes(3);
});

test('a cache outage still allows provider reads', async () => {
  const { source, cache, client } = setup();
  cache.get.mockRejectedValue(new Error('cache offline'));
  cache.setex.mockRejectedValue(new Error('cache offline'));
  await source.get('/fixtures');
  expect(client.get).toHaveBeenCalledTimes(1);
});
