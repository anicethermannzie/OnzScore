'use strict';

jest.mock('node:dns', () => ({ promises: { lookup: jest.fn() } }));
jest.mock('../src/config/redis', () => ({ redis: { hset: jest.fn(), hdel: jest.fn() } }));
jest.mock('../src/utils/logger', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../src/services/pushTransport', () => ({ createPushTransport: jest.fn(() => ({ send: jest.fn(() => { throw new Error('Unexpected delivery'); }) })) }));
jest.mock('web-push', () => ({ setVapidDetails: jest.fn(), sendNotification: jest.fn(() => { throw new Error('Unsafe direct delivery'); }) }));
process.env.VAPID_PUBLIC_KEY = '';
const lookup = require('node:dns').promises.lookup;
const { redis } = require('../src/config/redis');
const logger = require('../src/utils/logger');
const push = require('../src/services/pushService');
const controller = require('../src/controllers/pushController');
const { EndpointPolicyError } = require('../src/services/pushEndpointPolicy');
const sub = () => ({ endpoint: 'https://fcm.googleapis.com/wp/synthetic?opaque=%2F', keys: { p256dh: 'BPk', auth: 'aut' } });
const response = () => { const res = {}; res.status = jest.fn(() => res); res.json = jest.fn(() => res); return res; };
let oldConfig;
beforeEach(() => {
  oldConfig = { publicKey: push.config.publicKey, privateKey: push.config.privateKey };
  push.config.publicKey = 'synthetic'; push.config.privateKey = 'synthetic';
  jest.clearAllMocks(); lookup.mockReset().mockResolvedValue([{ address: '8.8.8.8', family: 4 }]);
  redis.hset.mockReset().mockResolvedValue(1); redis.hdel.mockReset().mockResolvedValue(1);
});
afterEach(() => { Object.assign(push.config, oldConfig); jest.restoreAllMocks(); });

test('anonymous valid registration waits for DNS and stores unchanged subscription and locale', async () => {
  let complete; lookup.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
  const subscription = sub(); const res = response();
  const pending = controller.subscribe({ body: { subscription, locale: 'fr' } }, res);
  await Promise.resolve(); expect(redis.hset).not.toHaveBeenCalled(); expect(res.status).not.toHaveBeenCalled();
  complete([{ address: '8.8.8.8', family: 4 }]); await pending;
  expect(res.status).toHaveBeenCalledWith(201); expect(res.json).toHaveBeenCalledWith({ subscribed: true });
  const [key, id, raw] = redis.hset.mock.calls[0]; expect(key).toBe(push.SUBS_KEY); expect(id).toBe(push.endpointId(subscription.endpoint));
  expect(JSON.parse(raw)).toMatchObject({ subscription, locale: 'fr' });
});
test.each(['https://127.0.0.1/a','https://attacker.example/a','https://push.apple.com/a','https://evilpush.apple.com/a','https://fcm.googleapis.com:8443/a'])(
  'unsafe/unsupported registration is generic 400 without DNS or storage: %s', async endpoint => {
    const res = response(); await controller.subscribe({ body: { subscription: { ...sub(), endpoint } } }, res);
    expect(res.status).toHaveBeenCalledWith(400); expect(res.json).toHaveBeenCalledWith({ error: 'Invalid push subscription' });
    expect(lookup).not.toHaveBeenCalled(); expect(redis.hset).not.toHaveBeenCalled();
  });
test.each([
  [{ address: '10.0.0.1', family: 4 }],
  [{ address: '8.8.8.8', family: 4 }, { address: '::1', family: 6 }],
  [{ address: '::ffff:127.0.0.1', family: 6 }],
].map(answers => [answers]))('unsafe DNS result is generic 400 with no write %#', async answers => {
  lookup.mockResolvedValue(answers); const res = response(); await controller.subscribe({ body: { subscription: sub() } }, res);
  expect(res.status).toHaveBeenCalledWith(400); expect(redis.hset).not.toHaveBeenCalled();
});
test.each(['DNS_FAILURE','DNS_TIMEOUT','INVALID_CONFIGURATION','INVALID_DNS_ANSWERS'])(
  'temporary policy failure returns generic 503: %s', async code => {
    const error = new EndpointPolicyError(code); lookup.mockRejectedValue(error); const res = response();
    await controller.subscribe({ body: { subscription: sub() } }, res);
    expect(res.status).toHaveBeenCalledWith(503); expect(res.json).toHaveBeenCalledWith({ error: 'Notifications are not available right now' });
    expect(redis.hset).not.toHaveBeenCalled();
  });
test('native DNS errors and storage errors never leak their messages', async () => {
  const secret = 'https://private.example/secret?token=not-for-logs'; lookup.mockRejectedValue(new Error(secret));
  const res = response(); await controller.subscribe({ body: { subscription: sub() } }, res);
  expect(res.status).toHaveBeenCalledWith(503); expect(redis.hset).not.toHaveBeenCalled();
  lookup.mockResolvedValue([{ address: '8.8.8.8', family: 4 }]); redis.hset.mockRejectedValue(new Error(secret));
  await controller.subscribe({ body: { subscription: sub() } }, res);
  expect(JSON.stringify(logger.error.mock.calls)).not.toContain(secret); expect(JSON.stringify(res.json.mock.calls)).not.toContain(secret);
});
test.each([undefined, {}, { endpoint: 'https://fcm.googleapis.com/a' }, { ...sub(), keys: { p256dh: 'x'.repeat(201), auth: 'a' } }])(
  'preserves subscription/encryption-key validation %#', async subscription => {
    const res = response(); await controller.subscribe({ body: { subscription } }, res);
    expect(res.status).toHaveBeenCalledWith(400); expect(redis.hset).not.toHaveBeenCalled();
  });
test('disabled push remains 503 without DNS or storage', async () => {
  push.config.publicKey = ''; const res = response(); await controller.subscribe({ body: { subscription: sub() } }, res);
  expect(res.status).toHaveBeenCalledWith(503); expect(lookup).not.toHaveBeenCalled(); expect(redis.hset).not.toHaveBeenCalled();
});
test('public key and unsubscribe response shapes remain unchanged', async () => {
  const res = response(); controller.getPublicKey({}, res); expect(res.json).toHaveBeenCalledWith({ publicKey: 'synthetic' });
  await controller.unsubscribe({ body: { endpoint: sub().endpoint } }, res);
  expect(redis.hdel).toHaveBeenCalledWith(push.SUBS_KEY, push.endpointId(sub().endpoint));
  expect(res.json).toHaveBeenCalledWith({ subscribed: false });
});
