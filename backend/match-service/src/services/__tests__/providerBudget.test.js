const { configuredLimit, createProviderBudget } = require('../providerBudget');

test('production and staging allocations leave 1000 calls out of 7500 untouched', () => {
  expect(configuredLimit({})).toBe(6000);
  expect(configuredLimit({ APP_ENV: 'staging' })).toBe(500);
  expect(() => configuredLimit({ API_FOOTBALL_DAILY_BUDGET: '7500' })).toThrow();
  expect(() => configuredLimit({ API_FOOTBALL_DAILY_BUDGET: '0' })).toThrow();
});

test('charges at the outbound boundary and never falls back when Redis is down', async () => {
  const redis = { evalStrict: jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(-1).mockRejectedValueOnce(new Error('offline')) };
  const reserve = createProviderBudget(redis, { limit: 10, apiKey: 'test-only', logger: { warn: jest.fn() } });
  await expect(reserve()).resolves.toBe(1);
  await expect(reserve()).rejects.toMatchObject({ status: 429 });
  await expect(reserve()).rejects.toMatchObject({ status: 503 });
  expect(redis.evalStrict.mock.calls[0][2]).not.toContain('test-only');
});
