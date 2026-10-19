'use strict';

jest.mock('../../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock('ioredis', () => {
  const { EventEmitter: Emitter } = require('events');
  return jest.fn().mockImplementation((options) => {
    const client = new Emitter();
    client.status = 'connecting';
    client.options = options;
    client.ping = jest.fn().mockRejectedValue(new Error("Stream isn't writeable"));
    return client;
  });
});

const NASTY = 'Sp3c!@#%^&*()_+-=[]{}|;:\'",.<>/?~`$x \\ ünï €';

function load(env = {}) {
  const saved = { ...process.env };
  for (const key of ['REDIS_PASSWORD', 'REDIS_PASSWORD_FILE', 'NODE_ENV']) delete process.env[key];
  Object.assign(process.env, env);
  let wrapper, client;
  jest.isolateModules(() => {
    const Redis = require('ioredis');
    Redis.mockClear();
    wrapper = require('../redis');
    client = Redis.mock.results[0].value;
  });
  process.env = saved;
  return { wrapper, client };
}

describe('match-service Redis client', () => {
  test('passes the password to ioredis as a plain string, special characters intact', () => {
    const { client } = load({ REDIS_PASSWORD: NASTY });
    expect(client.options.password).toBe(NASTY);
  });

  test('refuses to start in production without a password', () => {
    expect(() => load({ NODE_ENV: 'production' })).toThrow(/required in production/);
  });

  test('ping resolves immediately when Redis is ready', async () => {
    const { wrapper, client } = load();
    client.status = 'ready';
    client.emit('ready');
    await expect(wrapper.ping()).resolves.toBe('PONG');
    expect(client.ping).not.toHaveBeenCalled();
  });

  test('ping FAILS FAST when Redis rejects the credential (no silent in-memory fallback)', async () => {
    const { wrapper, client } = load({ REDIS_PASSWORD: 'wrong' });
    const pending = wrapper.ping();
    client.emit('error', new Error('WRONGPASS invalid username-password pair or user is disabled.'));
    await expect(pending).rejects.toThrow(/Redis authentication failed/);
    await expect(wrapper.ping()).rejects.toThrow(/Redis authentication failed/);
  });

  test('a missing credential (NOAUTH) fails fast too, and the error never contains the password', async () => {
    const { wrapper, client } = load();
    const pending = wrapper.ping();
    client.emit('error', new Error('NOAUTH Authentication required.'));
    const err = await pending.catch((e) => e);
    expect(err.message).toMatch(/Redis authentication failed/);
    expect(err.message).not.toContain(NASTY);
  });

  test('a plain outage keeps the existing fallback behaviour (ping resolves, cache works in memory)', async () => {
    const { wrapper, client } = load();
    const pending = wrapper.ping();
    client.emit('error', new Error('connect ECONNREFUSED 172.18.0.2:6379'));
    await expect(pending).resolves.toBe('PONG');
    await wrapper.setex('k', 30, 'v');
    await expect(wrapper.get('k')).resolves.toBe('v');
  });

  test('recovers: a later ready clears a previous authentication failure', async () => {
    const { wrapper, client } = load();
    client.emit('error', new Error('WRONGPASS invalid username-password pair or user is disabled.'));
    client.status = 'ready';
    client.emit('ready');
    await expect(wrapper.ping()).resolves.toBe('PONG');
  });
});
