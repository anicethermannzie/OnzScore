/* eslint-env jest */
// Actual auth introspection, notification REST router and Socket.IO transport.
// Only the PostgreSQL adapter is synthetic; no production data or publishers.
const { randomBytes, randomUUID } = require('crypto');
let mockPlan, mockStatus, mockPeriod, mockActive, mockExists, mockOutage, mockHold, mockGrace;
const mockSids = new Set();
const mockQuery = jest.fn(async (_sql, args) => {
  if (mockOutage) throw new Error('synthetic outage');
  const rows = mockActive && mockExists ? args[0].flatMap((sid, index) => mockSids.has(sid) && args[1][index] === 7
    ? [{ id: sid, user_id: 7, plan: mockPlan === 'vip' &&
      ((['active', 'trialing'].includes(mockStatus) && mockPeriod > Date.now()) ||
        (mockStatus === 'past_due' && mockGrace > Date.now())) ? 'vip' : 'free' }] : []) : [];
  const held = mockHold; mockHold = null;
  if (held) { held.started(); await held.response; }
  return { rows };
});
jest.mock('../../auth-service/src/config/database', () => ({ pool: { query: mockQuery }, sessionPool: { query: mockQuery } }));
const express = require('express');
const jwt = require('jsonwebtoken');
const { io: connect } = require('../../../frontend/node_modules/socket.io-client');
const authRoutes = require('../../auth-service/src/routes/sessionStatusRoutes');
const { httpServer, io } = require('../src/app');
const { shutdown: shutdownRedis } = require('../src/config/redis');
const { initSocketService } = require('../src/services/socketService');
const { validateEntitlement, createSessionValidator } = require('../src/services/sessionValidation');
const { forwardRedisMessage } = require('../src/services/redisForwarding');
const { ROOMS, REDIS_CHANNELS } = require('../src/services/notificationTypes');
const { FREE_MARKETS, predictionPayload } = require('../src/services/realtimePolicy');
const secret = randomBytes(32).toString('hex'), key = randomBytes(32).toString('hex');
const previous = { secret: process.env.JWT_ACCESS_SECRET, key: process.env.INTERNAL_API_KEY, url: process.env.AUTH_SERVICE_URL };
let authServer, base;
const clients = new Set();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(predicate) {
  const start = Date.now();
  while (!predicate()) { if (Date.now() - start > 2000) throw new Error('Synthetic condition timed out'); await sleep(5); }
}
const premiumNames = ['correct_score', 'halftime_fulltime', 'halftime_result', 'team_total_goals', 'win_both_halves',
  'win_either_half', 'win_from_behind', 'draw_no_bet', 'handicap', 'btts_result', 'btts_total_goals', 'lead_at_anytime'];
function richPrediction() {
  const markets = Object.fromEntries(Object.entries(FREE_MARKETS).map(([name, fields]) => [name,
    { ...Object.fromEntries(fields.map(field => [field, 0.5])), reasoning: 'SYNTHETIC_PRIVATE', raw: { hidden: true } }]));
  for (const name of premiumNames) markets[name] = { probability: 0.7, reasoning: 'SYNTHETIC_PRIVATE' };
  return { fixture_id: 1, home_team: 'Home', away_team: 'Away', home_win: 0.5, draw: 0.2, away_win: 0.3,
    prediction: 'HOME_WIN', confidence: 'high', markets, factors: { private: true }, reasoning: 'SYNTHETIC_PRIVATE',
    all_markets: [{ hidden: true }], original_match: { private: true }, unknown: { reasoning: 'SYNTHETIC_PRIVATE' } };
}
const publicData = { score: { home: 1, away: 0, reasoning: 'SYNTHETIC_PRIVATE' }, minute: 12, status: '1H', reasoning: 'SYNTHETIC_PRIVATE' };
function token(claims = {}) {
  const sid = randomUUID(); mockSids.add(sid);
  return jwt.sign({ id: 7, sid, plan: 'vip', ...claims }, secret, { expiresIn: '15m' });
}
async function socket(access, rooms = ['predictions']) {
  const client = connect(base, { auth: access ? { token: access } : {}, transports: ['websocket'], reconnection: false });
  clients.add(client);
  await new Promise((resolve, reject) => { client.once('connect', resolve); client.once('connect_error', reject); });
  for (const room of rooms) client.emit(`subscribe:${room}`, room === 'league' ? { leagueId: 9 } : { matchId: 1 });
  await waitFor(() => rooms.every(room => room === 'predictions' && !access || io.sockets.sockets.get(client.id)?.rooms.has(room === 'league' ? ROOMS.league(9) : `${room}:1`)));
  return client;
}
async function rest(type, data, headers = {}) {
  return fetch(base + '/notify/match-event', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Internal-Api-Key': key, ...headers },
    body: JSON.stringify({ type, matchId: 1, leagueId: 9, data }) });
}
function redis(type, data) {
  return forwardRedisMessage(io, REDIS_CHANNELS.NOTIFICATIONS, JSON.stringify({ type, matchId: 1, leagueId: 9, data }));
}
function assertFree(data) {
  expect(data.plan).toBe('free'); expect(data.limited).toBe(true);
  expect(Object.keys(data.prediction.markets).sort()).toEqual(Object.keys(FREE_MARKETS).sort());
  expect(Object.keys(data.prediction).sort()).toEqual(['fixture_id', 'home_team', 'away_team', 'home_win', 'draw', 'away_win', 'prediction', 'confidence', 'markets'].sort());
  expect(JSON.stringify(data)).not.toMatch(/SYNTHETIC_PRIVATE|factors|all_markets|original_match|reasoning|unknown/);
  for (const [name, fields] of Object.entries(FREE_MARKETS)) expect(Object.keys(data.prediction.markets[name]).sort()).toEqual([...fields].sort());
}
beforeAll(async () => {
  process.env.JWT_ACCESS_SECRET = secret; process.env.INTERNAL_API_KEY = key;
  const app = express(); app.use('/internal', authRoutes);
  authServer = await new Promise(resolve => { const server = app.listen(0, '127.0.0.1', () => resolve(server)); });
  process.env.AUTH_SERVICE_URL = `http://127.0.0.1:${authServer.address().port}`;
  initSocketService(io); await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${httpServer.address().port}`;
});
beforeEach(async () => {
  // Pace sequential profiles within the real authority admission budget.
  // Saturation is tested separately; it must not mask entitlement assertions.
  await sleep(100);
  mockPlan = 'vip'; mockStatus = 'active'; mockPeriod = Date.now() + 600000;
  mockActive = true; mockExists = true; mockOutage = false; mockHold = null;
  mockGrace = null;
  mockSids.clear(); mockQuery.mockClear();
});
afterEach(async () => { for (const client of clients) client.disconnect(); clients.clear(); await waitFor(() => io.sockets.sockets.size === 0); });
afterAll(async () => {
  try {
    await new Promise(resolve => io.close(resolve)); await new Promise(resolve => authServer.close(resolve));
  } finally {
    try {
      await shutdownRedis();
    } finally {
      for (const [name, value] of [['JWT_ACCESS_SECRET', previous.secret], ['INTERNAL_API_KEY', previous.key], ['AUTH_SERVICE_URL', previous.url]]) {
        if (value === undefined) delete process.env[name]; else process.env[name] = value;
      }
    }
  }
});

const profiles = ['anonymous', 'free', 'registration-trial', 'expired-trial', 'vip', 'stripe-trial', 'downgraded', 'expired-vip'];
test.each(profiles.flatMap(profile => ['REST', 'Redis'].map(path => [profile, path])))('%s receives its approved %s payload', async (profile, path) => {
  if (['free', 'registration-trial', 'expired-trial', 'downgraded'].includes(profile)) mockPlan = 'free';
  if (profile === 'stripe-trial') mockStatus = 'trialing';
  if (profile === 'expired-vip') mockPeriod = Date.now() - 1000;
  const claims = { plan: profile === 'downgraded' ? 'vip' : mockPlan,
    trial_ends_at: profile === 'registration-trial' ? '2099-01-01' : '2000-01-01' };
  const client = await socket(profile === 'anonymous' ? null : token(claims), ['match', 'league', 'predictions']);
  const received = jest.fn(); client.on('prediction:updated', received);
  const source = richPrediction(), original = structuredClone(source);
  if (path === 'REST') expect((await rest('prediction:updated', { prediction: source, unknown: { private: true } })).status).toBe(200);
  else expect(await redis('prediction:updated', source)).toBe(true);
  if (profile === 'anonymous') { await sleep(30); expect(received).not.toHaveBeenCalled(); }
  else {
    await waitFor(() => received.mock.calls.length === 1); await sleep(15); expect(received).toHaveBeenCalledTimes(1);
    const body = received.mock.calls[0][0];
    if (['vip', 'stripe-trial'].includes(profile)) { expect(body.prediction).toEqual(source); expect(Object.keys(body.prediction.markets)).toHaveLength(18); }
    else assertFree(body);
  }
  expect(source).toEqual(original);
});
test.each(['match', 'league', 'predictions'])('REST enforces free shaping when only the %s room is joined', async room => {
  mockPlan = 'free'; const client = await socket(token(), [room]);
  const received = new Promise(resolve => client.once('prediction:updated', resolve));
  expect((await rest('prediction:updated', { prediction: richPrediction() })).status).toBe(200);
  assertFree(await received);
});
test('cross-room fanout performs one recipient validation and one server send', async () => {
  const client = await socket(token(), ['match', 'league', 'predictions']); mockQuery.mockClear();
  const send = jest.spyOn(io.sockets.sockets.get(client.id), 'emit');
  try {
    await rest('prediction:updated', { prediction: richPrediction() });
    expect(send.mock.calls.filter(([event]) => event === 'prediction:updated')).toHaveLength(1);
    expect(mockQuery).toHaveBeenCalledTimes(1);
  } finally { send.mockRestore(); }
});
test.each(['REST', 'Redis'])('%s public events strip nested private context even during auth outage', async path => {
  const client = await socket(null, ['match', 'league']); mockOutage = true;
  const received = new Promise(resolve => client.once('live:score', resolve));
  if (path === 'REST') expect((await rest('live:score', publicData)).status).toBe(200);
  else expect(await redis('match:event', { event: 'live:score', eventData: publicData })).toBe(true);
  expect(await received).toEqual({ matchId: 1, score: { home: 1, away: 0 }, minute: 12, status: '1H' });
  expect(mockQuery).not.toHaveBeenCalled();
});
test.each(['unknown:event', 'prediction:updated', '__proto__'])('Redis rejects public-event classification abuse: %s', async event => {
  const client = await socket(null, ['match']); const send = jest.fn(); client.onAny(send);
  expect(await redis('match:event', { event, eventData: richPrediction() })).toBe(false);
  await sleep(20); expect(send).not.toHaveBeenCalled();
});
test('REST rejects unknown and malformed public events and unauthorized publishers', async () => {
  expect((await rest('unknown:event', {})).status).toBe(400);
  expect((await rest('live:score', { ...publicData, score: { home: { private: true }, away: 0 } })).status).toBe(400);
  expect((await rest('prediction:updated', {}, { 'X-Internal-Api-Key': 'synthetic-invalid' })).status).toBe(401);
});
test('Redis rejects unknown message classifications and malformed JSON', async () => {
  expect(await redis('unknown', {})).toBe(false);
  expect(await forwardRedisMessage(io, REDIS_CHANNELS.NOTIFICATIONS, '{')).toBe(false);
  expect(await forwardRedisMessage(io, REDIS_CHANNELS.NOTIFICATIONS, 'null')).toBe(false);
});
test.each(['revoked', 'deleted', 'unavailable'])('%s session cannot receive a protected prediction', async state => {
  const client = await socket(token()); const send = jest.fn(); client.on('prediction:updated', send);
  if (state === 'revoked') mockActive = false;
  if (state === 'deleted') mockExists = false;
  if (state === 'unavailable') mockOutage = true;
  await redis('prediction:updated', richPrediction()); await waitFor(() => !client.connected);
  expect(send).not.toHaveBeenCalled();
});
test('expired and invalid JWTs cannot handshake', async () => {
  for (const access of [jwt.sign({ id: 7, sid: randomUUID(), exp: 1 }, secret), 'invalid']) {
    const client = connect(base, { auth: { token: access }, transports: ['websocket'], reconnection: false }); clients.add(client);
    const error = await new Promise(resolve => client.once('connect_error', resolve));
    expect(error.message).toBe('Authentication unavailable or invalid'); expect(client.connected).toBe(false);
  }
  expect(mockQuery).not.toHaveBeenCalled();
});
test('downgrade changes an established socket despite its VIP JWT', async () => {
  const access = token(); const client = await socket(access);
  let received = new Promise(resolve => client.once('prediction:updated', resolve));
  await redis('prediction:updated', richPrediction()); expect((await received).prediction.reasoning).toBe('SYNTHETIC_PRIVATE');
  mockPlan = 'free'; received = new Promise(resolve => client.once('prediction:updated', resolve));
  await redis('prediction:updated', richPrediction()); assertFree(await received); expect(client.connected).toBe(true);
});

test('grace expiry shapes subsequent realtime delivery as Free without a webhook', async () => {
  mockStatus = 'past_due'; mockPeriod = Date.now() - 1000; mockGrace = Date.now() + 60000;
  const client = await socket(token());
  let received = new Promise(resolve => client.once('prediction:updated', resolve));
  await redis('prediction:updated', richPrediction());
  expect((await received).prediction.reasoning).toBe('SYNTHETIC_PRIVATE');
  mockGrace = Date.now() - 1;
  received = new Promise(resolve => client.once('prediction:updated', resolve));
  await redis('prediction:updated', richPrediction()); assertFree(await received);
});
test('post-commit delivery never joins a dispatched pre-downgrade validation', async () => {
  const access = token(); const client = await socket(access);
  let started, release; const dispatched = new Promise(resolve => { started = resolve; });
  mockHold = { started, response: new Promise(resolve => { release = resolve; }) };
  const older = validateEntitlement(access); await dispatched;
  try {
    mockPlan = 'free';
    const later = validateEntitlement(access); expect(later).not.toBe(older);
    expect(await later).toEqual({ plan: 'free' });
    const received = new Promise(resolve => client.once('prediction:updated', resolve));
    await redis('prediction:updated', richPrediction()); assertFree(await received);
  } finally { release(); }
  // This earlier snapshot is the documented in-flight consistency boundary.
  expect(await older).toEqual({ plan: 'vip' });
});
test('recovery does not replay premium packets and subsequent delivery uses downgraded state', async () => {
  const client = await socket(token());
  const offset = new Promise(resolve => client.once('synthetic:offset', resolve)); io.to(client.id).emit('synthetic:offset', {}); await offset;
  client.io.engine.close(); await waitFor(() => !client.connected && io.sockets.sockets.size === 0);
  mockPlan = 'free'; await redis('prediction:updated', richPrediction());
  const received = jest.fn(); client.on('prediction:updated', received);
  const recovered = new Promise(resolve => client.once('connect', resolve)); client.connect(); await recovered;
  expect(client.recovered).toBe(true); await sleep(20); expect(received).not.toHaveBeenCalled();
  await redis('prediction:updated', richPrediction()); await waitFor(() => received.mock.calls.length === 1); assertFree(received.mock.calls[0][0]);
});
test('malformed room identifiers cannot create arbitrary memberships; unsubscribe works', async () => {
  const client = await socket(token(), ['match']); const server = io.sockets.sockets.get(client.id);
  for (const matchId of ['predictions:1', {}, [], -1, 1.2]) client.emit('subscribe:predictions', { matchId, plan: 'vip' });
  client.emit('subscribe:predictions', null); await sleep(30);
  expect([...server.rooms].sort()).toEqual([client.id, 'match:1'].sort());
  client.emit('subscribe:predictions', { matchId: 1 }); await waitFor(() => server.rooms.has('predictions:1'));
  client.emit('unsubscribe:predictions', { matchId: 1 }); await waitFor(() => !server.rooms.has('predictions:1'));
});
test('free shaping is immutable, supports HTTP 1x2 alias and rejects nested scalar injection', () => {
  const source = richPrediction(); source.markets['1x2'] = source.markets.one_x_two; delete source.markets.one_x_two;
  source.home_team = { reasoning: 'SYNTHETIC_PRIVATE' }; source.home_win = { private: true };
  const before = structuredClone(source);
  const free = predictionPayload({ prediction: source }, 'free', 1);
  expect(free.prediction.markets['1x2']).toEqual({ home_win: 0.5, draw: 0.5, away_win: 0.5 });
  expect(free.prediction.home_team).toBeUndefined(); expect(free.prediction.home_win).toBeUndefined();
  expect(source).toEqual(before);
});
test.each([undefined, [null], ['unknown'], ['vip', 'free']])('unverifiable entitlement metadata fails closed: %j', async plans => {
  const validator = createSessionValidator({ fetchStatus: async () => ({ ok: true, json: async () => ({ active: [true], plans }) }) });
  expect(await validator.validateEntitlement('synthetic')).toBeNull();
});
test('entitlement queue saturation and deadlines fail closed under shared concurrency limits', async () => {
  let release;
  const validator = createSessionValidator({ maxConcurrent: 1, maxPending: 1, queueTimeoutMs: 20,
    fetchStatus: () => new Promise(resolve => { release = () => resolve({ ok: true, json: async () => ({ active: [true], plans: ['vip'] }) }); }) });
  const first = validator.validateEntitlement('first'); await new Promise(setImmediate);
  const queued = validator.validateEntitlement('queued'); expect(await validator.validateEntitlement('excess')).toBeNull();
  expect(await queued).toBeNull(); release(); expect(await first).toEqual({ plan: 'vip' });
  expect(validator.stats()).toMatchObject({ peakActive: 1, peakPending: 1, saturated: 1, queueExpired: 1 });
});
test('request timeout denies premium authorization', async () => {
  const validator = createSessionValidator({ requestTimeoutMs: 20, fetchStatus: (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('synthetic timeout')), { once: true });
  }) });
  expect(await validator.validateEntitlement('synthetic')).toBeNull(); expect(validator.stats().active).toBe(0);
});

test('session and entitlement workloads share one bounded 1001-token scheduler', async () => {
  let active = 0, peak = 0;
  const validator = createSessionValidator({ fetchStatus: async (_url, options) => {
    active++; peak = Math.max(peak, active);
    await sleep(5); const tokens = JSON.parse(options.body).tokens; active--;
    return { ok: true, json: async () => ({ active: tokens.map(() => true), plans: tokens.map(() => 'free') }) };
  } });
  const started = Date.now();
  const protectedChecks = Array.from({ length: 1001 }, (_, index) => validator.validateEntitlement(`synthetic-${index}`));
  // Same undispatched tokens share checks across both consumer contracts.
  const sessionChecks = Array.from({ length: 1001 }, (_, index) => validator.validateSession(`synthetic-${index}`));
  expect((await Promise.all(protectedChecks)).every(value => value.plan === 'free')).toBe(true);
  expect((await Promise.all(sessionChecks)).every(Boolean)).toBe(true);
  expect(peak).toBe(2); expect(validator.stats()).toMatchObject({ requests: 11, peakActive: 2, peakPending: 1001 });
  console.log(JSON.stringify({ syntheticEntitlementTokens: 1001, sharedSessionChecks: 1001, requests: 11, peakConcurrent: peak, elapsedMs: Date.now() - started }));
});

test('a pre-commit delivery may finish its snapshot while later delivery is Free', async () => {
  const client = await socket(token()); const server = io.sockets.sockets.get(client.id);
  const send = jest.spyOn(server, 'emit');
  let started, release; const dispatched = new Promise(resolve => { started = resolve; });
  mockHold = { started, response: new Promise(resolve => { release = resolve; }) };
  const older = redis('prediction:updated', richPrediction()); await dispatched;
  try {
    mockPlan = 'free'; await redis('prediction:updated', richPrediction());
    const packets = () => send.mock.calls.filter(([event]) => event === 'prediction:updated').map(([, data]) => data);
    expect(packets()).toHaveLength(1); assertFree(packets()[0]);
    release(); await older;
    expect(packets()).toHaveLength(2); expect(packets()[1].prediction.reasoning).toBe('SYNTHETIC_PRIVATE');
    // Only the earlier already-validated operation may complete with VIP.
    await redis('prediction:updated', richPrediction()); assertFree(packets()[2]);
  } finally { release(); await older; send.mockRestore(); }
});

test('unsubscribe fences a pending authorized subscription callback', async () => {
  const client = await socket(token(), ['match']); const server = io.sockets.sockets.get(client.id);
  let started, release; const dispatched = new Promise(resolve => { started = resolve; });
  mockHold = { started, response: new Promise(resolve => { release = resolve; }) };
  client.emit('subscribe:predictions', { matchId: 1 }); await dispatched;
  try {
    client.emit('unsubscribe:predictions', { matchId: 1 }); await sleep(30);
    release(); await sleep(30); expect(server.rooms.has('predictions:1')).toBe(false);
    client.emit('subscribe:predictions', { matchId: 1 }); await waitFor(() => server.rooms.has('predictions:1'));
  } finally { release(); }
});
