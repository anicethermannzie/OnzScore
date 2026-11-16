/* eslint-env jest */
// Real auth HTTP routes and Socket.IO server; PostgreSQL is an isolated,
// synthetic adapter. No production database, Redis, Stripe, or email is used.
const { randomBytes, randomUUID, createHash } = require('crypto');
const mockSessions = new Map();
const mockRefresh = new Map();
let mockUser, mockOutage = false, mockValidationOutage = false, mockHoldNext, mockValidationBarrier;
// Remembered-device switch and pending e-mailed code requests (see the "unknown device" tests below).
let mockTrusted = true;
const mockChallenges = new Map();
const MOCK_CODE = '654321';
const mockQuery = jest.fn(async (sql, args = []) => {
  if (mockOutage) throw new Error('synthetic database outage');
  // The per-account cap on code e-mails (attempts counter) needs a real count back.
  if (sql.includes('INSERT INTO auth_attempts')) return { rows: [{ count: 1 }] };
  if (sql.includes('JOIN unnest')) {
    if (mockValidationOutage) throw new Error('synthetic introspection outage');
    const result = { rows: args[0].flatMap((sid, index) => {
      const s = mockSessions.get(sid);
      return s && mockUser && !s.revoked && s.expires_at > new Date() && s.user_id === args[1][index]
        ? [{ id: sid, user_id: s.user_id, plan: mockUser.plan }] : [];
    }) };
    // Capture the authoritative snapshot before delaying its response.
    const held = mockHoldNext;
    mockHoldNext = undefined;
    if (held) { held.started(); await held.response; }
    if (mockValidationBarrier) { mockValidationBarrier.started(); await mockValidationBarrier.response; }
    return result;
  }
  if (sql.startsWith('SELECT id FROM auth_sessions')) {
    const s = mockSessions.get(args[0]);
    return { rows: s && !s.revoked && s.expires_at > new Date() ? [{ id: s.id }] : [] };
  }
  if (sql.startsWith('SELECT s.*, t.consumed')) {
    const t = mockRefresh.get(args[0]), s = t && mockSessions.get(t.session_id);
    return { rows: s ? [{ ...s, consumed: t.consumed }] : [] };
  }
  if (sql.startsWith('INSERT INTO auth_sessions')) {
    const s = { id: args[0], user_id: args[1], expires_at: new Date(Date.now() + 86400000), revoked: false };
    mockSessions.set(s.id, s);
    return { rows: [s] };
  }
  if (sql.startsWith('INSERT INTO auth_refresh_tokens')) mockRefresh.set(args[0], { session_id: args[1], consumed: false });
  if (sql.startsWith('UPDATE auth_refresh_tokens')) mockRefresh.get(args[0]).consumed = true;
  if (sql.startsWith('UPDATE auth_sessions SET revoked=TRUE') && sql.includes("revoked_reason='replaced'")) return { rows: [], rowCount: 0 };
  if (sql.startsWith('UPDATE auth_sessions SET revoked=TRUE')) {
    if (sql.includes('WHERE user_id')) {
      for (const s of mockSessions.values()) if (s.user_id === args[0]) s.revoked = true;
    } else {
      const id = sql.includes('token_hash') ? mockRefresh.get(args[0])?.session_id : args[0];
      if (mockSessions.has(id)) mockSessions.get(id).revoked = true;
    }
  }
  if (sql.includes('FROM users') && sql.startsWith('SELECT')) return { rows: mockUser ? [{ ...mockUser }] : [] };
  if (sql.startsWith('UPDATE users SET password_hash')) mockUser.password_hash = args[1];
  if (sql.startsWith('DELETE FROM users')) { mockUser = null; mockSessions.clear(); return { rows: [], rowCount: 1 }; }
  return { rows: [] };
});
jest.mock('../../auth-service/src/config/database', () => ({ pool: {
  query: (...args) => mockQuery(...args),
  connect: async () => ({ query: (...args) => mockQuery(...args), release() {} }),
}, sessionPool: { query: (...args) => mockQuery(...args) } }));
jest.mock('../../auth-service/src/models/passwordResetModel', () => ({ consume: async () => 7 }));
// This suite is about session revocation, not the e-mailed code: the account is verified and its device is
// a remembered one, so sign-in opens a session directly (the code flow has its own tests in auth-service).
jest.mock('../../auth-service/src/models/trustedDeviceModel', () => ({
  isTrusted: async () => mockTrusted, issue: async () => ({ token: 'a'.repeat(64), expiresAt: new Date() }), revokeAllForUser: async () => {},
}));

// Pending code requests, in memory. The real rules (15 minutes, 5 attempts, keyed hash, resend limits) are tested
// against Postgres in auth-service; this stand-in keeps the contract the controller relies on: a request is
// consumed by the right code and by nothing else.
jest.mock('../../auth-service/src/models/challengeModel', () => ({
  create: async (userId, purpose) => {
    const id = require('crypto').randomUUID();
    mockChallenges.set(id, { userId, purpose, consumed: false });
    return { id, code: MOCK_CODE, expiresAt: new Date(Date.now() + 900000) };
  },
  ownerOf: async (id) => (mockChallenges.has(id) ? mockChallenges.get(id).userId : null),
  verify: async (id, code) => {
    const c = mockChallenges.get(id);
    if (!c) return { ok: false, reason: 'not_found' };
    if (c.consumed) return { ok: false, reason: 'used', userId: c.userId };
    if (code !== MOCK_CODE) return { ok: false, reason: 'invalid', userId: c.userId, attemptsLeft: 4 };
    c.consumed = true;
    return { ok: true, userId: c.userId, purpose: c.purpose };
  },
  resend: async () => ({ ok: false, reason: 'not_found' }),
  markSendFailed: async () => {},
  purgeOld: async () => {},
}));

const jwt = require('jsonwebtoken');
const bcrypt = require('../../auth-service/node_modules/bcryptjs');
const { io: connect } = require('../../../frontend/node_modules/socket.io-client');
const authApp = require('../../auth-service/src/app');
const { httpServer, io } = require('../src/app');
const { shutdown: shutdownRedis } = require('../src/config/redis');
const { initSocketService, emitToPredictionsRoom, emitToMatchRoom, emitToLeagueRoom } = require('../src/services/socketService');
const { CLIENT_EVENTS, SERVER_EVENTS, ROOMS } = require('../src/services/notificationTypes');
const { validateSession } = require('../src/services/sessionValidation');

let authServer, authBase, socketBase;
const clients = new Set();
const frontendCleanups = new Set();
const secret = randomBytes(32).toString('hex');
const previous = { secret: process.env.JWT_ACCESS_SECRET, url: process.env.AUTH_SERVICE_URL, key: process.env.INTERNAL_API_KEY };
const password = 'SyntheticPassword123';
const publicGoal = { matchId: 1, team: 'Synthetic Home', scorer: 'Synthetic Player', minute: 10, newScore: { home: 1, away: 0 } };
let sid, access, refresh;

function holdNextValidation() {
  let started, release;
  const dispatched = new Promise(resolve => { started = resolve; });
  const response = new Promise(resolve => { release = resolve; });
  mockHoldNext = { started, response };
  return { dispatched, release };
}

async function waitFor(predicate, timeout = 3000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) throw new Error('Synthetic test condition timed out');
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}
async function socket(token, fail = false) {
  const client = connect(socketBase, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false, forceNew: true });
  clients.add(client);
  await new Promise((resolve, reject) => {
    client.once('connect', () => fail ? reject(new Error('Unexpected authenticated connection')) : resolve());
    client.once('connect_error', error => fail ? resolve() : reject(error));
  });
  return client;
}
async function subscribe(client, event = CLIENT_EVENTS.SUBSCRIBE_PREDICTIONS) {
  client.emit(event, { matchId: 1 });
  const room = event === CLIENT_EVENTS.SUBSCRIBE_MATCH ? ROOMS.match(1) : ROOMS.predictions(1);
  await waitFor(() => io.sockets.sockets.get(client.id)?.rooms.has(room));
}
async function authRequest(path, body, options = {}) {
  const response = await fetch(`${authBase}/api/auth/${path}`, {
    method: options.method || 'POST', headers: {
      'Content-Type': 'application/json', 'X-Requested-With': 'BetAction',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.cookie ? { Cookie: options.cookie } : {}),
    }, body: JSON.stringify(body),
  });
  return response;
}

beforeAll(async () => {
  process.env.JWT_ACCESS_SECRET = secret;
  process.env.INTERNAL_API_KEY = randomBytes(32).toString('hex');
  authServer = await new Promise(resolve => { const server = authApp.listen(0, '127.0.0.1', () => resolve(server)); });
  authBase = `http://127.0.0.1:${authServer.address().port}`;
  process.env.AUTH_SERVICE_URL = authBase;
  initSocketService(io);
  await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve));
  socketBase = `http://127.0.0.1:${httpServer.address().port}`;
});
beforeEach(() => {
  mockTrusted = true;
  mockChallenges.clear();
  mockOutage = false;
  mockValidationOutage = false;
  mockValidationBarrier = undefined;
  mockHoldNext = undefined;
  mockSessions.clear(); mockRefresh.clear(); mockQuery.mockClear();
  mockUser = { id: 7, username: 'synthetic', email: 'synthetic@example.com', plan: 'vip', role: 'user', password_hash: bcrypt.hashSync(password, 4), email_verified_at: new Date('2026-01-01') };
  sid = randomUUID(); refresh = randomBytes(32).toString('hex');
  mockSessions.set(sid, { id: sid, user_id: 7, expires_at: new Date(Date.now() + 600000), revoked: false });
  mockRefresh.set(createHash('sha256').update(refresh).digest('hex'), { session_id: sid, consumed: false });
  access = jwt.sign({ id: 7, sid, plan: 'vip' }, secret, { expiresIn: '15m' });
});
afterEach(async () => {
  for (const cleanup of frontendCleanups) cleanup();
  frontendCleanups.clear();
  for (const client of clients) client.disconnect();
  clients.clear();
  await waitFor(() => io.sockets.sockets.size === 0);
});

// Execute the actual TypeScript client, token store and HTTP refresh module
// against the existing isolated auth/Socket.IO servers. The adapter models
// browser cookie handling with synthetic cookies; application JS never reads it.
function frontendClient(initialAccess = access, initialCookie = `betaction-session=${refresh}`) {
  const fs = require('fs'), vm = require('vm');
  const ts = require('../../../frontend/node_modules/typescript');
  const axios = require('../../../frontend/node_modules/axios/dist/node/axios.cjs');
  let cookie = initialCookie, refreshCalls = 0, holdRefresh, refreshHeld = false;
  const refreshTimes = [];
  function load(relative, dependencies) {
    const code = ts.transpileModule(fs.readFileSync(require('path').join(__dirname, '../../../frontend/src', relative), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const exports = {};
    vm.runInNewContext(code, { exports, require: name => dependencies[name],
      process: { env: { NEXT_PUBLIC_SOCKET_URL: socketBase, NEXT_PUBLIC_API_URL: `${authBase}/api` } },
      Set, Map, Promise, setTimeout, clearTimeout,
    });
    return exports;
  }
  const { authTokens } = load('lib/authTokens.ts', {});
  const { idleSession } = load('lib/idleSession.ts', {});
  authTokens.setAccess(initialAccess);
  const { authApi } = load('lib/api.ts', {
    '@/lib/authTokens': { authTokens },
    '@/lib/idleSession': { idleSession },
    axios: { create(config) {
      const instance = axios.create({ ...config, baseURL: config.baseURL === '/api' ? `${authBase}/api` : config.baseURL });
      instance.interceptors.request.use(request => { request.headers.Cookie = cookie; return request; });
      instance.interceptors.response.use(response => {
        if (response.headers['set-cookie']) cookie = response.headers['set-cookie'][0].split(';')[0];
        return response;
      });
      const post = instance.post.bind(instance);
      instance.post = async (...args) => {
        if (args[0] === '/auth/refresh-token') { refreshCalls++; refreshTimes.push(Date.now()); }
        const response = await post(...args);
        if (args[0] === '/auth/refresh-token' && holdRefresh) { refreshHeld = true; await holdRefresh; }
        return response;
      };
      return instance;
    } },
  });
  const socketModule = load('lib/socket.ts', {
    'socket.io-client': { io: connect }, '@/lib/authTokens': { authTokens }, '@/lib/api': { authApi },
    '@/lib/logger': { logger: { debug() {}, warn() {} } },
  });
  frontendCleanups.add(socketModule.disconnectSocket);
  return { ...socketModule, authTokens, authApi, idleSession, refreshCalls: () => refreshCalls, refreshTimes,
    refreshHeld: () => refreshHeld,
    holdRefresh: promise => { holdRefresh = promise; } };
}

test('frontend inactivity expiry blocks cookie refresh before any request leaves the browser', async () => {
  const frontend = frontendClient();
  frontend.idleSession.expire();
  await expect(frontend.authApi.refreshToken()).rejects.toThrow('inactivity');
  expect(frontend.refreshCalls()).toBe(0);
});

test('short-lived successful handshakes cannot restart an unbounded refresh loop', async () => {
  let authenticatedConnections = 0;
  // Handshakes read healthy authoritative state. Subsequent protected checks
  // fail, reproducing an intermittent overload without revoking the session.
  const failAfterHandshake = serverSocket => {
    if (!serverSocket.user) return;
    authenticatedConnections++;
    mockValidationOutage = true;
    serverSocket.once('disconnect', () => { mockValidationOutage = false; });
  };
  io.on('connection', failAfterHandshake);
  const frontend = frontendClient();
  const started = Date.now();
  const client = frontend.getSocket();
  client.emit(CLIENT_EVENTS.SUBSCRIBE_MATCH, { matchId: 1 });
  client.emit(CLIENT_EVENTS.SUBSCRIBE_PREDICTIONS, { matchId: 1 });
  try {
    await waitFor(() => frontend.refreshCalls() >= 2, 8000);
    expect(frontend.refreshTimes[1] - frontend.refreshTimes[0]).toBeGreaterThanOrEqual(450);
    await waitFor(() => client.connected && !frontend.authTokens.getAccess() &&
      io.sockets.sockets.get(client.id)?.rooms.has(ROOMS.match(1)), 8000);
    expect(frontend.refreshCalls()).toBe(3);
    expect(authenticatedConnections).toBe(4);
    expect(io.sockets.sockets.get(client.id).user).toBeNull();
    expect(io.sockets.adapter.rooms.has(ROOMS.predictions(1))).toBe(false);
    const publicPacket = new Promise(resolve => client.once(SERVER_EVENTS.MATCH_GOAL, resolve));
    emitToMatchRoom(io, 1, SERVER_EVENTS.MATCH_GOAL, publicGoal);
    expect(await publicPacket).toEqual(publicGoal);
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(frontend.refreshCalls()).toBe(3);
    console.log(JSON.stringify({ authenticatedConnections, refreshRequests: frontend.refreshCalls(),
      introspectionRequests: mockQuery.mock.calls.filter(([sql]) => sql.includes('JOIN unnest')).length,
      elapsedMs: Date.now() - started, refreshGapsMs: frontend.refreshTimes.slice(1).map((t, i) => t - frontend.refreshTimes[i]),
      anonymousPublicPacketReceived: true }));
    // Ordinary HTTP authentication can still refresh its cookie without silently
    // reopening an exhausted socket authentication lifecycle.
    const anonymousId = client.id;
    expect((await frontend.authApi.refreshToken()).status).toBe(200);
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(frontend.refreshCalls()).toBe(4); // Three socket recoveries + one explicit HTTP request.
    expect(frontend.authTokens.getAccess()).not.toBeNull();
    expect(client.id).toBe(anonymousId);
    expect(io.sockets.sockets.get(client.id).user).toBeNull();
  } finally {
    frontend.disconnectSocket();
    io.off('connection', failAfterHandshake);
    mockValidationOutage = false;
  }
}, 15000);

test('frontend refreshes on JWT expiry and restores protected and public subscriptions', async () => {
  const frontend = frontendClient(jwt.sign({ id: 7, sid }, secret, { expiresIn: 2 }));
  const client = frontend.getSocket();
  client.emit(CLIENT_EVENTS.SUBSCRIBE_PREDICTIONS, { matchId: 1 });
  client.emit(CLIENT_EVENTS.SUBSCRIBE_MATCH, { fixtureId: 1 });
  await waitFor(() => io.sockets.sockets.get(client.id)?.rooms.has(ROOMS.predictions(1)));
  const originalId = client.id;
  await waitFor(() => client.connected && client.id !== originalId && io.sockets.sockets.get(client.id)?.rooms.has(ROOMS.predictions(1)), 4000);
  expect(frontend.refreshCalls()).toBe(1);
  expect(io.sockets.sockets.get(client.id).rooms.has(ROOMS.match(1))).toBe(true);
  expect(frontend.getSocket()).toBe(client);
  const prediction = new Promise(resolve => client.once(SERVER_EVENTS.PREDICTION_UPDATED, resolve));
  await emitToPredictionsRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, { synthetic: true });
  expect(await prediction).toEqual({ synthetic: true });
  const publicEvent = new Promise(resolve => client.once(SERVER_EVENTS.MATCH_GOAL, resolve));
  emitToMatchRoom(io, 1, SERVER_EVENTS.MATCH_GOAL, publicGoal);
  expect(await publicEvent).toEqual(publicGoal);
}, 7000);

test.each(['revoked', 'deleted', 'invalid refresh', 'introspection outage'])('frontend %s session falls back to public access without refresh loops', async state => {
  const frontend = frontendClient(access, state === 'invalid refresh' ? 'betaction-session=synthetic-invalid' : undefined);
  const client = frontend.getSocket();
  client.emit(CLIENT_EVENTS.SUBSCRIBE_MATCH, { matchId: 1 });
  client.emit(CLIENT_EVENTS.SUBSCRIBE_PREDICTIONS, { matchId: 1 });
  await waitFor(() => io.sockets.sockets.get(client.id)?.rooms.has(ROOMS.predictions(1)));
  const serverSocket = io.sockets.sockets.get(client.id);
  if (state === 'revoked') mockSessions.get(sid).revoked = true;
  if (state === 'deleted') { mockUser = null; mockSessions.clear(); }
  if (state === 'introspection outage') mockValidationOutage = true;
  serverSocket.disconnect(true);
  await waitFor(() => client.connected && !frontend.authTokens.getAccess() && io.sockets.sockets.get(client.id)?.rooms.has(ROOMS.match(1)), 8000);
  expect(io.sockets.sockets.get(client.id).user).toBeNull();
  expect(io.sockets.sockets.get(client.id).rooms.has(ROOMS.predictions(1))).toBe(false);
  const received = new Promise(resolve => client.once(SERVER_EVENTS.MATCH_GOAL, resolve));
  emitToMatchRoom(io, 1, SERVER_EVENTS.MATCH_GOAL, publicGoal);
  expect(await received).toEqual(publicGoal);
  expect(frontend.refreshCalls()).toBe(state === 'introspection outage' ? 3 : 1);
  io.sockets.sockets.get(client.id).disconnect(true);
  await new Promise(resolve => setTimeout(resolve, 100));
  expect(frontend.refreshCalls()).toBe(state === 'introspection outage' ? 3 : 1);
}, 10000);

test('concurrent HTTP and socket refresh reuse one request and one socket', async () => {
  const frontend = frontendClient();
  const client = frontend.getSocket();
  await waitFor(() => client.connected);
  let release;
  frontend.holdRefresh(new Promise(resolve => { release = resolve; }));
  const first = frontend.authApi.refreshToken();
  const second = frontend.authApi.refreshToken();
  expect(first).toBe(second);
  io.sockets.sockets.get(client.id).disconnect(true);
  await waitFor(() => !client.connected);
  release();
  await Promise.all([first, second]);
  await waitFor(() => client.connected);
  expect(frontend.refreshCalls()).toBe(1);
  expect(frontend.getSocket()).toBe(client);
  expect(io.sockets.sockets.size).toBe(1);
});

test('logout fences a delayed refresh response and prevents protected reconnection', async () => {
  const frontend = frontendClient();
  const client = frontend.getSocket();
  await waitFor(() => client.connected);
  let release;
  frontend.holdRefresh(new Promise(resolve => { release = resolve; }));
  const pending = frontend.authApi.refreshToken();
  await waitFor(() => frontend.refreshHeld());
  await frontend.authApi.logout();
  frontend.authTokens.clear();
  frontend.disconnectSocket();
  release();
  await expect(pending).rejects.toThrow('Authentication changed during refresh');
  await waitFor(() => io.sockets.sockets.size === 0);
  expect(frontend.authTokens.getAccess()).toBeNull();
  expect(client.connected).toBe(false);
});

test('repeated reauthentication retains handlers and sends each subscription once', async () => {
  const frontend = frontendClient();
  const client = frontend.getSocket();
  let subscriptions = 0;
  client.onAnyOutgoing(event => { if (event === CLIENT_EVENTS.SUBSCRIBE_MATCH) subscriptions++; });
  client.emit(CLIENT_EVENTS.SUBSCRIBE_MATCH, { matchId: 1 });
  client.emit(CLIENT_EVENTS.SUBSCRIBE_MATCH, { matchId: 1 });
  const handler = jest.fn(); client.on(SERVER_EVENTS.MATCH_GOAL, handler);
  await waitFor(() => io.sockets.sockets.get(client.id)?.rooms.has(ROOMS.match(1)));
  for (let iteration = 0; iteration < 2; iteration++) {
    const originalId = client.id;
    io.sockets.sockets.get(originalId).disconnect(true);
    await waitFor(() => client.connected && client.id !== originalId && io.sockets.sockets.get(client.id)?.rooms.has(ROOMS.match(1)));
  }
  expect(subscriptions).toBe(3);
  expect(client.listeners(SERVER_EVENTS.MATCH_GOAL)).toHaveLength(1);
  expect(frontend.getSocket()).toBe(client);
  expect(io.sockets.sockets.size).toBe(1);
  client.emit(CLIENT_EVENTS.UNSUBSCRIBE_MATCH, { matchId: 1 });
  expect(io.sockets.sockets.get(client.id).rooms.has(ROOMS.match(1))).toBe(true);
  const received = new Promise(resolve => client.once(SERVER_EVENTS.MATCH_GOAL, resolve));
  emitToMatchRoom(io, 1, SERVER_EVENTS.MATCH_GOAL, publicGoal);
  await received;
  expect(handler).toHaveBeenCalledTimes(1);
  client.emit(CLIENT_EVENTS.UNSUBSCRIBE_MATCH, { matchId: 1 });
  await waitFor(() => !io.sockets.sockets.get(client.id)?.rooms.has(ROOMS.match(1)));
});

test('frontend recovery applies offline subscription changes without duplicate joins', async () => {
  const frontend = frontendClient();
  const client = frontend.getSocket();
  client.emit(CLIENT_EVENTS.SUBSCRIBE_MATCH, { matchId: 1 });
  await waitFor(() => io.sockets.sockets.get(client.id)?.rooms.has(ROOMS.match(1)));
  const offset = new Promise(resolve => client.once('synthetic:offset', resolve));
  io.to(client.id).emit('synthetic:offset', {}); await offset;
  client.io.engine.close();
  await waitFor(() => !client.connected && io.sockets.sockets.size === 0);
  client.emit(CLIENT_EVENTS.UNSUBSCRIBE_MATCH, { matchId: 1 });
  client.emit(CLIENT_EVENTS.SUBSCRIBE_MATCH, { matchId: 2 });
  client.connect();
  await waitFor(() => client.connected && io.sockets.sockets.get(client.id)?.rooms.has(ROOMS.match(2)));
  expect(client.recovered).toBe(true);
  expect(io.sockets.sockets.get(client.id).rooms.has(ROOMS.match(1))).toBe(false);
  expect(frontend.refreshCalls()).toBe(0);
});

test('critical auth HTTP routes and revocation remain responsive during introspection load', async () => {
  const { createSessionValidator } = require('../src/services/sessionValidation');
  const validator = createSessionValidator();
  let release, held = 0;
  mockValidationBarrier = { started() { held++; }, response: new Promise(resolve => { release = resolve; }) };
  const tokens = Array.from({ length: 1001 }, () => jwt.sign({ id: 7, sid, jti: randomUUID() }, secret, { expiresIn: '15m' }));
  const workload = Promise.all(tokens.map(token => validator.validateSession(token)));
  try {
    await waitFor(() => held === 2);
    const started = Date.now();
    const login = await authRequest('login', { email: mockUser.email, password });
    expect(login.status).toBe(200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const rotated = await authRequest('refresh-token', {}, { cookie });
    expect(rotated.status).toBe(200);
    expect((await authRequest('logout', {}, { cookie: rotated.headers.get('set-cookie').split(';')[0] })).status).toBe(204);
    expect((await authRequest('reset-password', { token: 'synthetic-reset', password: 'AnotherSynthetic123' })).status).toBe(200);
    const latency = Date.now() - started;
    expect(latency).toBeLessThan(1000);
    expect(held).toBe(2);
    mockValidationBarrier = undefined;
    release(); await workload;
    expect(validator.stats().peakActive).toBe(2);
    expect(await validateSession(access)).toBe(false);
    console.log(JSON.stringify({ syntheticTokens: 1001, criticalAuthHttpMs: latency, peakIntrospectionRequests: validator.stats().peakActive }));
  } finally { mockValidationBarrier = undefined; release(); await workload; }
}, 10000);
afterAll(async () => {
  try {
    await new Promise(resolve => io.close(resolve));
    await new Promise(resolve => authServer.close(resolve));
  } finally {
    try {
      await shutdownRedis();
    } finally {
      for (const [name, value] of [['JWT_ACCESS_SECRET', previous.secret], ['AUTH_SERVICE_URL', previous.url], ['INTERNAL_API_KEY', previous.key]]) {
        if (value === undefined) delete process.env[name]; else process.env[name] = value;
      }
    }
  }
});

test('active session subscribes and receives protected prediction updates', async () => {
  const client = await socket(access);
  await subscribe(client);
  const received = new Promise(resolve => client.once(SERVER_EVENTS.PREDICTION_UPDATED, resolve));
  await emitToPredictionsRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, { synthetic: true });
  expect(await received).toEqual({ synthetic: true });
  expect(io.sockets.adapter.packets.some(packet => packet.data[0] === SERVER_EVENTS.PREDICTION_UPDATED)).toBe(false);
});

test('logout removes existing socket access before another protected delivery', async () => {
  const client = await socket(access);
  await subscribe(client);
  const received = jest.fn(); client.on(SERVER_EVENTS.PREDICTION_UPDATED, received);
  expect((await authRequest('logout', {}, { cookie: `betaction-session=${refresh}` })).status).toBe(204);
  await emitToPredictionsRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, { synthetic: true });
  await waitFor(() => !client.connected);
  expect(received).not.toHaveBeenCalled();
  expect(await validateSession(access)).toBe(false);
});

test('password reset invalidates previous sessions and established sockets', async () => {
  const client = await socket(access); await subscribe(client);
  expect((await authRequest('reset-password', { token: 'synthetic-reset', password: 'AnotherSynthetic123' })).status).toBe(200);
  expect(await validateSession(access)).toBe(false);
  await emitToPredictionsRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, {});
  await waitFor(() => !client.connected);
});

test('account deletion invalidates previous sessions and established sockets', async () => {
  const client = await socket(access); await subscribe(client);
  expect((await authRequest('account', { password }, { method: 'DELETE', token: access })).status).toBe(204);
  expect(await validateSession(access)).toBe(false);
  await emitToPredictionsRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, {});
  await waitFor(() => !client.connected);
});

test('protected subscription is revalidated after revocation', async () => {
  const client = await socket(access);
  mockSessions.get(sid).revoked = true;
  client.emit(CLIENT_EVENTS.SUBSCRIBE_PREDICTIONS, { matchId: 1 });
  await waitFor(() => !client.connected);
  expect(io.sockets.adapter.rooms.has(ROOMS.predictions(1))).toBe(false);
});

test('JWT expiry disconnects an idle authenticated socket', async () => {
  const short = jwt.sign({ id: 7, sid }, secret, { expiresIn: 2 });
  const client = await socket(short); await subscribe(client);
  await waitFor(() => !client.connected, 3000);
  expect(io.sockets.adapter.rooms.has(ROOMS.predictions(1))).toBe(false);
});

test('idle revocation is detected by the periodic session sweep', async () => {
  const client = await socket(access); await subscribe(client);
  mockSessions.get(sid).revoked = true;
  await waitFor(() => !client.connected, 7000);
}, 10000);

test('revoked and expired tokens cannot connect', async () => {
  mockSessions.get(sid).revoked = true;
  await socket(access, true);
  await socket(jwt.sign({ id: 7, sid, exp: 1 }, secret), true);
});

test('auth database outage removes protected access and rejects handshakes', async () => {
  const client = await socket(access); await subscribe(client);
  mockOutage = true;
  await emitToPredictionsRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, {});
  await waitFor(() => !client.connected);
  await socket(access, true);
});

test('public match information remains accessible without authentication', async () => {
  const client = await socket(); await subscribe(client, CLIENT_EVENTS.SUBSCRIBE_MATCH);
  mockOutage = true;
  const received = new Promise(resolve => client.once(SERVER_EVENTS.MATCH_GOAL, resolve));
  emitToMatchRoom(io, 1, SERVER_EVENTS.MATCH_GOAL, publicGoal);
  expect(await received).toEqual(publicGoal);
});

test('prediction packets sent through public rooms still require an active session', async () => {
  const client = await socket(); await subscribe(client, CLIENT_EVENTS.SUBSCRIBE_MATCH);
  const received = jest.fn(); client.on(SERVER_EVENTS.PREDICTION_UPDATED, received);
  await emitToMatchRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, {});
  await emitToLeagueRoom(io, 39, SERVER_EVENTS.PREDICTION_UPDATED, { matchId: 1 });
  expect(received).not.toHaveBeenCalled();
});

test('concurrent checks batch into one query and completed checks are not cached', async () => {
  mockQuery.mockClear();
  const other = jwt.sign({ id: 7, sid }, secret, { expiresIn: '10m' });
  expect(await Promise.all([validateSession(access), validateSession(access), validateSession(other)])).toEqual([true, true, true]);
  expect(mockQuery).toHaveBeenCalledTimes(1);
  mockSessions.get(sid).revoked = true;
  expect(await validateSession(access)).toBe(false);
  expect(mockQuery).toHaveBeenCalledTimes(2);
});

test('concurrent protected socket deliveries still batch across rooms', async () => {
  const client = await socket(access);
  await subscribe(client);
  await subscribe(client, CLIENT_EVENTS.SUBSCRIBE_MATCH);
  mockQuery.mockClear();
  const emit = jest.spyOn(io.sockets.sockets.get(client.id), 'emit');
  const received = new Promise(resolve => client.once(SERVER_EVENTS.PREDICTION_UPDATED, resolve));
  try {
    await Promise.all([
      emitToMatchRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, { synthetic: true }),
      emitToPredictionsRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, { synthetic: true }),
    ]);
    expect(await received).toEqual({ synthetic: true });
    // Both sends authorize; the second volatile packet may be dropped under
    // transport backpressure, so assert server sends rather than two receipts.
    expect(emit.mock.calls.filter(([event]) => event === SERVER_EVENTS.PREDICTION_UPDATED)).toHaveLength(2);
    expect(mockQuery.mock.calls.filter(([sql]) => sql.includes('JOIN unnest'))).toHaveLength(1);
  } finally { emit.mockRestore(); }
});

test('only operations awaiting dispatch share a promise; later generations stay independent', async () => {
  const held = holdNextValidation();
  const first = validateSession(access);
  const samePending = validateSession(access);
  expect(samePending).toBe(first);
  await held.dispatched;
  let newer;
  try {
    mockSessions.get(sid).revoked = true;
    const later = validateSession(access);
    const sameLaterPending = validateSession(access);
    expect(later).not.toBe(first);
    expect(sameLaterPending).toBe(later);
    expect(await later).toBe(false);
    // Overlapping generations can complete out of order without sharing state.
    newer = holdNextValidation();
    const queued = validateSession(access);
    await newer.dispatched;
    held.release();
    expect(await first).toBe(true);
    const independent = validateSession(access);
    expect(independent).not.toBe(queued);
    expect(await independent).toBe(false);
    newer.release();
    expect(await queued).toBe(false);
    expect(mockQuery.mock.calls.filter(([sql]) => sql.includes('JOIN unnest'))).toHaveLength(4);
  } finally { held.release(); newer?.release(); await first; }
});

test.each(['delivery', 'subscription', 'connection'])('delayed pre-revocation result cannot authorize a later %s', async operation => {
  let client;
  if (operation !== 'connection') {
    client = await socket(access);
    if (operation === 'delivery') await subscribe(client);
  }
  const received = jest.fn();
  client?.on(SERVER_EVENTS.PREDICTION_UPDATED, received);
  const held = holdNextValidation();
  const older = validateSession(access);
  await held.dispatched;
  let work;
  try {
    expect((await authRequest('logout', {}, { cookie: `betaction-session=${refresh}` })).status).toBe(204);
    const before = mockQuery.mock.calls.filter(([sql]) => sql.includes('JOIN unnest')).length;
    if (operation === 'delivery') {
      work = emitToPredictionsRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, { synthetic: true });
    } else if (operation === 'subscription') {
      client.emit(CLIENT_EVENTS.SUBSCRIBE_PREDICTIONS, { matchId: 1 });
    } else {
      work = socket(access, true);
    }
    // The new operation must dispatch independently while the old positive
    // response is still held. The vulnerable implementation times out here.
    await waitFor(() => mockQuery.mock.calls.filter(([sql]) => sql.includes('JOIN unnest')).length > before, 500);
    if (work) await work;
    if (client) await waitFor(() => !client.connected);
    expect(received).not.toHaveBeenCalled();
    expect(io.sockets.adapter.rooms.has(ROOMS.predictions(1))).toBe(false);
  } finally {
    held.release();
    await older;
    if (work) await work;
  }
});

test('recovery runs authentication again and rejects a revoked session', async () => {
  expect(io.opts.connectionStateRecovery.skipMiddlewares).toBe(false);
  const client = await socket(access); await subscribe(client);
  const publicPacket = new Promise(resolve => client.once('synthetic:offset', resolve));
  io.to(client.id).emit('synthetic:offset', {}); await publicPacket;
  const error = new Promise(resolve => client.once('connect_error', resolve));
  client.io.engine.close();
  await waitFor(() => !client.connected && io.sockets.sockets.size === 0);
  mockSessions.get(sid).revoked = true;
  client.connect();
  expect((await error).message).toBe('Authentication unavailable or invalid');
  expect(client.connected).toBe(false);
});

test('anonymous recovery cannot restore protected rooms or prediction packets', async () => {
  const client = await socket(access); await subscribe(client);
  const offset = new Promise(resolve => client.once('synthetic:offset', resolve));
  io.to(client.id).emit('synthetic:offset', {}); await offset;
  client.io.engine.close();
  await waitFor(() => !client.connected && io.sockets.sockets.size === 0);
  await emitToPredictionsRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, { secret: 'synthetic' });
  client.auth = {};
  const recovered = new Promise(resolve => client.once('connect', resolve)); client.connect(); await recovered;
  expect(client.recovered).toBe(true);
  expect(io.sockets.sockets.get(client.id).rooms.has(ROOMS.predictions(1))).toBe(false);
});

// The two tests above sign in as a verified account on a remembered device. These prove the opposite: without
// either, a correct password alone opens nothing.
async function expectNoSessionUntilCodeEntered(purpose) {
  const sessionsBefore = mockSessions.size;
  const login = await authRequest('login', { email: mockUser.email, password });
  const body = await login.json();

  expect(login.status).toBe(202);
  expect(body).toMatchObject({ status: 'verification_required', purpose, emailSent: true });
  expect(body.challengeId).toMatch(/^[0-9a-f-]{36}$/);
  expect(body.accessToken).toBeUndefined();
  expect(login.headers.get('set-cookie')).toBeNull(); // no session cookie, no device cookie
  expect(mockSessions.size).toBe(sessionsBefore); // nothing was created in the database

  // A wrong code opens nothing either.
  const wrong = await authRequest('verify-code', { challengeId: body.challengeId, code: '000000' });
  expect(wrong.status).toBe(400);
  expect(wrong.headers.get('set-cookie')).toBeNull();
  expect(mockSessions.size).toBe(sessionsBefore);

  // The right code opens exactly one session, which the realtime service accepts.
  const ok = await authRequest('verify-code', { challengeId: body.challengeId, code: MOCK_CODE });
  expect(ok.status).toBe(200);
  expect(ok.headers.get('set-cookie')).toMatch(/^betaction-session=/);
  expect(mockSessions.size).toBe(sessionsBefore + 1);
  expect(await validateSession((await ok.json()).accessToken)).toBe(true);

  // The same code cannot be used a second time.
  const replay = await authRequest('verify-code', { challengeId: body.challengeId, code: MOCK_CODE });
  expect(replay.status).toBe(400);
  expect(replay.headers.get('set-cookie')).toBeNull();
  expect(mockSessions.size).toBe(sessionsBefore + 1);
}

// ACCOUNT_EMAIL_CODES_ENABLED is off by default (auth-service config/features.js). The tests that prove the code
// gate turn it on for their own duration; the one after them proves the default.
async function withEmailCodes(value, fn) {
  const before = process.env.ACCOUNT_EMAIL_CODES_ENABLED;
  process.env.ACCOUNT_EMAIL_CODES_ENABLED = value;
  try { await fn(); } finally {
    if (before === undefined) delete process.env.ACCOUNT_EMAIL_CODES_ENABLED; else process.env.ACCOUNT_EMAIL_CODES_ENABLED = before;
  }
}

test('codes ON: an unknown device gets no session, cookie or token until the e-mailed code is entered', async () => {
  mockTrusted = false;
  await withEmailCodes('true', () => expectNoSessionUntilCodeEntered('new_device'));
});

test('codes ON: an account whose address is not verified gets no session until the e-mailed code is entered', async () => {
  mockUser.email_verified_at = null;
  await withEmailCodes('true', () => expectNoSessionUntilCodeEntered('verify_email'));
});

test('codes OFF (the default): an unknown device and an unverified address sign in with the password alone, as before', async () => {
  mockTrusted = false;
  mockUser.email_verified_at = null;
  const sessionsBefore = mockSessions.size;
  await withEmailCodes('false', async () => {
    const login = await authRequest('login', { email: mockUser.email, password });
    const body = await login.json();
    expect(login.status).toBe(200);
    expect(body.status).toBeUndefined();
    expect(login.headers.get('set-cookie')).toMatch(/^betaction-session=/);
    expect(mockSessions.size).toBe(sessionsBefore + 1);
    expect(await validateSession(body.accessToken)).toBe(true);
    // The code routes are closed, so nothing can be "completed" with a code either.
    const verify = await authRequest('verify-code', { challengeId: '3f1b2c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', code: MOCK_CODE });
    expect(verify.status).toBe(404);
  });
});

test('login and refresh rotation still work; consumed refresh reuse revokes sockets', async () => {
  const login = await authRequest('login', { email: mockUser.email, password });
  expect(login.status).toBe(200);
  const firstCookie = login.headers.get('set-cookie').split(';')[0];
  const first = await login.json();
  const client = await socket(first.accessToken); await subscribe(client);
  const rotated = await authRequest('refresh-token', {}, { cookie: firstCookie });
  expect(rotated.status).toBe(200);
  expect(rotated.headers.get('set-cookie').split(';')[0]).not.toBe(firstCookie);
  expect(await validateSession((await rotated.json()).accessToken)).toBe(true);
  expect((await authRequest('refresh-token', {}, { cookie: firstCookie })).status).toBe(401);
  await emitToPredictionsRoom(io, 1, SERVER_EVENTS.PREDICTION_UPDATED, {});
  await waitFor(() => !client.connected);
});
