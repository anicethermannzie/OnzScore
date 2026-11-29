jest.mock('../src/models/authAttemptModel', () => ({ hit: jest.fn(), purgeStale: jest.fn().mockResolvedValue() }));
const attempts = require('../src/models/authAttemptModel');
const identity = require('../src/utils/trialIdentity');
const { guard } = require('../src/middleware/signupGuard');

function response() {
  return { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis(), set: jest.fn(), cookie: jest.fn() };
}
beforeEach(() => {
  jest.clearAllMocks();
  process.env.JWT_REFRESH_SECRET = 'test-only-signing-key'.repeat(4);
  delete process.env.TURNSTILE_SITE_KEY; delete process.env.TURNSTILE_SECRET_KEY;
  attempts.hit.mockResolvedValue(1);
  process.env.NODE_ENV = 'test';
});

test('Gmail aliases share trial eligibility; other domains are not rewritten', () => {
  expect(identity.emailHash('test.person+second@gmail.com')).toBe(identity.emailHash('testperson@googlemail.com'));
  expect(identity.emailHash('test.person@example.invalid')).not.toBe(identity.emailHash('testperson@example.invalid'));
});

test('signed browser identity is stable and tampering never supplies a chosen hash', () => {
  const res = response();
  const first = identity.deviceIdentity({ headers: {} }, res);
  const [name, value, options] = res.cookie.mock.calls[0];
  expect(options.httpOnly).toBe(true);
  expect(identity.deviceIdentity({ headers: { cookie: `${name}=${value}` } }, response())).toBe(first);
  expect(identity.deviceIdentity({ headers: { cookie: `${name}=${value.slice(0, -1)}x` } }, response())).not.toBe(first);
  expect(() => identity.deviceIdentity({ headers: { cookie: `${name}=${'a'.repeat(48)}.${'ü'.repeat(64)}` } }, response())).not.toThrow();
});

test('successful submissions are counted; over-limit requests never reach account creation', async () => {
  const next = jest.fn(), req = { ip: '127.0.0.1', headers: {}, body: {} };
  await guard(req, response(), next);
  expect(next).toHaveBeenCalledTimes(1);
  attempts.hit.mockResolvedValue(21);
  const res = response();
  await guard(req, res, next);
  expect(res.status).toHaveBeenCalledWith(429);
  expect(next).toHaveBeenCalledTimes(1);
  expect(attempts.hit.mock.calls[0][0]).not.toContain('127.0.0.1');
});

test('Turnstile verifies action and hostname on the server, and fails closed', async () => {
  process.env.TURNSTILE_SITE_KEY = 'test-site'; process.env.TURNSTILE_SECRET_KEY = 'test-secret';
  const mock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ success: true, action: 'register', hostname: 'wrong.invalid' }) });
  const req = { ip: '127.0.0.1', headers: {}, body: { turnstileToken: 'test-response' } }, next = jest.fn();
  const res = response(); await guard(req, res, next);
  expect(res.status).toHaveBeenCalledWith(400); expect(next).not.toHaveBeenCalled();
  mock.mockRejectedValue(new Error('down'));
  const down = response(); await guard(req, down, next);
  expect(down.status).toHaveBeenCalledWith(503);
  mock.mockResolvedValue({ ok: true, json: async () => ({ success: true, action: 'register', hostname: new URL(require('../src/utils/frontendOrigin').frontendOrigin()).hostname }) });
  await guard(req, response(), next);
  expect(next).toHaveBeenCalledTimes(1);
  mock.mockRestore();
});

test('official dummy secrets are accepted only in tests/development, never production', async () => {
  process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA';
  const mock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
  const next = jest.fn(), req = { ip: '127.0.0.1', headers: {}, body: { turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' } };
  await guard(req, response(), next);
  expect(next).toHaveBeenCalledTimes(1);
  process.env.NODE_ENV = 'production';
  const production = response(); await guard(req, production, next);
  expect(production.status).toHaveBeenCalledWith(503);
  expect(next).toHaveBeenCalledTimes(1);
  mock.mockRestore();
});

test('missing production secret never silently disables bot protection', async () => {
  process.env.NODE_ENV = 'production';
  const next = jest.fn(), res = response();
  await guard({ ip: '127.0.0.1', headers: {}, body: {} }, res, next);
  expect(res.status).toHaveBeenCalledWith(503);
  expect(next).not.toHaveBeenCalled();
});

test('a real challenge token cannot be replayed across two signup requests', async () => {
  process.env.TURNSTILE_SECRET_KEY = 'test-private-widget-secret';
  let claims = 0;
  attempts.hit.mockImplementation(async key => key.startsWith('challenge:') ? ++claims : 1);
  const mock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ success: true, action: 'register', hostname: new URL(require('../src/utils/frontendOrigin').frontendOrigin()).hostname }) });
  const req = { ip: '127.0.0.1', headers: {}, body: { turnstileToken: 'test-response' } }, next = jest.fn();
  await guard(req, response(), next);
  const reused = response(); await guard(req, reused, next);
  expect(next).toHaveBeenCalledTimes(1);
  expect(reused.status).toHaveBeenCalledWith(400);
  expect(mock).toHaveBeenCalledTimes(1);
  mock.mockRestore();
});
