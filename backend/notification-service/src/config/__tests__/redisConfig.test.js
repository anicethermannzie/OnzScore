'use strict';

jest.mock('../../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock('ioredis', () => {
  const { EventEmitter: Emitter } = require('events');
  return jest.fn().mockImplementation((options) => {
    const client = new Emitter();
    client.options = options;
    return client;
  });
});

const NASTY = 'Sp3c!@#%^&*()_+-=[]{}|;:\'",.<>/?~`$x \\ ünï €';

function load(env = {}) {
  const saved = { ...process.env };
  for (const key of ['REDIS_PASSWORD', 'REDIS_PASSWORD_FILE', 'NODE_ENV']) delete process.env[key];
  Object.assign(process.env, env);
  let clients, logger;
  jest.isolateModules(() => {
    const Redis = require('ioredis');
    Redis.mockClear();
    logger = require('../../utils/logger');
    require('../redis');
    clients = Redis.mock.results.map((r) => r.value);
  });
  process.env = saved;
  return { clients, logger };
}

describe('notification-service Redis clients', () => {
  test('all three connections (client, subscriber, publisher) use the password as a plain string', () => {
    const { clients } = load({ REDIS_PASSWORD: NASTY });
    expect(clients).toHaveLength(3);
    for (const client of clients) expect(client.options.password).toBe(NASTY);
  });

  test('no password configured outside production leaves auth unset (the server will reject it)', () => {
    const { clients } = load();
    for (const client of clients) expect(client.options.password).toBeUndefined();
  });

  test('refuses to start in production without a password', () => {
    expect(() => load({ NODE_ENV: 'production' })).toThrow(/required in production/);
  });

  test('a rejected credential is logged as an authentication failure, without the password', () => {
    const { clients, logger } = load({ REDIS_PASSWORD: NASTY });
    clients[0].emit('error', new Error('WRONGPASS invalid username-password pair or user is disabled.'));
    clients[1].emit('error', new Error('connect ECONNREFUSED 172.18.0.2:6379'));
    const [authMessage, authMeta] = logger.error.mock.calls[0];
    expect(authMessage).toMatch(/Redis authentication failed/);
    expect(JSON.stringify([authMessage, authMeta])).not.toContain(NASTY);
    expect(logger.error.mock.calls[1][0]).toBe('Redis error');
  });
});
