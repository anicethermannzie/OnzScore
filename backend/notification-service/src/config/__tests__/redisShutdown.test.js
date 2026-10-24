'use strict';

jest.mock('../../utils/logger', () => ({
  info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(),
}));
jest.mock('../redisAuth', () => ({
  resolveRedisPassword: () => undefined, isRedisAuthError: () => false,
}));
jest.mock('ioredis', () => {
  const { EventEmitter } = require('events');
  return jest.fn().mockImplementation(() => {
    const client = new EventEmitter();
    client.status = 'ready';
    client.quit = jest.fn().mockResolvedValue('OK');
    client.disconnect = jest.fn(() => { client.status = 'end'; });
    return client;
  });
});

let config, clients;
beforeEach(() => {
  jest.useFakeTimers(); jest.resetModules();
  config = require('../redis');
  clients = [config.redis, config.subscriber, config.publisher];
});
afterEach(() => {
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});

test('gracefully quits and disconnects all three clients once', async () => {
  const first = config.shutdown();
  expect(config.shutdown()).toBe(first);
  await first;
  for (const client of clients) {
    expect(client.quit).toHaveBeenCalledTimes(1);
    expect(client.disconnect).toHaveBeenCalledTimes(1);
    expect(client.status).toBe('end');
  }
});
test('connecting and reconnecting clients disconnect without queuing QUIT', async () => {
  clients[0].status = 'connecting'; clients[1].status = 'reconnecting'; clients[2].status = 'end';
  await config.shutdown();
  for (const client of clients) {
    expect(client.quit).not.toHaveBeenCalled();
    expect(client.disconnect).toHaveBeenCalledTimes(1);
  }
});
test('rejected QUIT still disconnects every client', async () => {
  for (const client of clients) client.quit.mockRejectedValue(new Error('synthetic failure'));
  await expect(config.shutdown()).resolves.toBeUndefined();
  for (const client of clients) expect(client.disconnect).toHaveBeenCalledTimes(1);
});
test('unresponsive QUIT is bounded to one second', async () => {
  for (const client of clients) client.quit.mockImplementation(() => new Promise(() => {}));
  const pending = config.shutdown();
  await jest.advanceTimersByTimeAsync(999);
  for (const client of clients) expect(client.disconnect).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(1); await pending;
  for (const client of clients) expect(client.disconnect).toHaveBeenCalledTimes(1);
});
