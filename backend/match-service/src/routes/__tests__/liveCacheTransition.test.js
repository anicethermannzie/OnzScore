jest.mock('../../config/redis', () => ({ get: jest.fn(), setex: jest.fn() }));
jest.mock('../../controllers/matchController');
const redis = require('../../config/redis');
const router = require('../matchRoutes');

function response() {
  return {
    statusCode: 200,
    setHeader: jest.fn(),
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test.each(['/matches/:id/events', '/matches/:id/momentum', '/matches/:id/odds/live'])(
  '%s does not reuse the long pre-match entry once live', async (path) => {
    const entries = new Map();
    redis.get.mockImplementation(async (key) => entries.get(key) ?? null);
    redis.setex.mockImplementation(async (key, _ttl, value) => { entries.set(key, value); });
    const middleware = router.stack.find((layer) => layer.route?.path === path).route.stack[0].handle;
    const before = response();
    await middleware({ params: { id: '123' }, query: {} }, before, () => before.json({ phase: 'before' }));
    const live = response();
    await middleware({ params: { id: '123' }, query: { live: 'true' } }, live, () => live.json({ phase: 'live' }));
    expect(live.body).toEqual({ phase: 'live' });
    const again = response();
    const next = jest.fn();
    await middleware({ params: { id: '123' }, query: { live: 'true' } }, again, next);
    expect(next).not.toHaveBeenCalled();
    expect(again.body).toEqual({ phase: 'live' });
  },
);
