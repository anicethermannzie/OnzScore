jest.mock('../src/services/pushService', () => ({ sendToAll: jest.fn(), isEnabled: () => false, config: {} }));
const push = require('../src/services/pushService');
const { messagesFor, runCouponPush } = require('../src/services/couponPush');
const now = Date.parse('2026-12-06T23:00:00Z');
const event = { id: 'daily-2026-12-06-ultra_safe-safe', kind: 'daily', date: '2026-12-06', won: 2,
  total: 4, pending: 1, tiers: ['ultra_safe', 'safe'], settled_at: '2026-12-06T22:30:00Z' };

test('positive results name real tiers, denominator and pending results in French and English', () => {
  const messages = messagesFor(event, now);
  expect(messages.fr.body).toContain('2 coupon(s) réussi(s) sur 4');
  expect(messages.fr.body).toContain('Steady, Balanced');
  expect(messages.fr.body).toContain('résultats en cours');
  expect(messages.en.body).toContain('2 of 4');
  expect(messages.en.url).toBe('/analyses#coupon-results');
});

test.each([{ won: 0 }, { total: 1 }, { tiers: ['unknown', 'safe'] }, { settled_at: '2026-12-01T00:00:00Z' },
  { settled_at: '2026-12-07T00:00:00Z' }, { pending: 4 }, { id: 'invented' }])('rejects false or stale summaries: %j', (patch) => {
  expect(messagesFor({ ...event, ...patch }, now)).toBeNull();
});

test('Week Ticket success describes exactly nine confirmed selections', () => {
  expect(messagesFor({ id: 'week-ticket-2026-12-04', kind: 'week_ticket', date: '2026-12-04',
    won: 1, total: 1, tiers: [], settled_at: event.settled_at }, now).fr.body).toContain('9 sélections');
});

test('uses the event ID for per-browser deduplication and releases only its own worker lease', async () => {
  const redis = { set: jest.fn(async () => 'OK'), eval: jest.fn(async () => 1) };
  push.sendToAll.mockResolvedValue({ sent: 3 });
  expect(await runCouponPush(redis, { fetchResults: async () => [event], now })).toEqual({ sent: 3 });
  expect(push.sendToAll).toHaveBeenCalledWith(redis, expect.any(Object), undefined, event.id);
  expect(redis.eval).toHaveBeenCalledWith(expect.stringContaining('ARGV[1]'), 1, expect.any(String), expect.any(String));
});

test('upstream failure releases the lease for a subsequent retry', async () => {
  const redis = { set: jest.fn(async () => 'OK'), eval: jest.fn(async () => 1) };
  await expect(runCouponPush(redis, { fetchResults: async () => { throw Error('down'); }, now })).rejects.toThrow('down');
  expect(redis.eval).toHaveBeenCalledTimes(1);
});
