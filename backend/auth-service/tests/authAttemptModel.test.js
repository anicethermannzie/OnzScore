/**
 * authAttemptModel: lockout policy and SQL contract. The pool is mocked; the
 * policy (when to lock, for how long) is what matters here, plus that locking
 * and counting go through single atomic statements.
 */

jest.mock('../src/config/database', () => ({ pool: { query: jest.fn() } }));

const { pool } = require('../src/config/database');
const attempts = require('../src/models/authAttemptModel');

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Math, 'random').mockReturnValue(0.5);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('lockMinutesFor', () => {
  test('no lock below 5 failures, 15 minutes at the 5th, then doubling up to a 4 hour cap', () => {
    expect([1, 2, 3, 4].map(attempts.lockMinutesFor)).toEqual([0, 0, 0, 0]);
    expect([5, 6, 7, 8, 9, 10, 50].map(attempts.lockMinutesFor)).toEqual([15, 30, 60, 120, 240, 240, 240]);
  });
});

describe('registerFailure', () => {
  test('can purge stale rows without changing the failure count', async () => {
    Math.random.mockReturnValue(0);
    pool.query.mockResolvedValueOnce({ rows: [{ count: 4 }] }).mockResolvedValueOnce({ rows: [] });

    await expect(attempts.registerFailure('login:a@example.com')).resolves.toEqual({ failures: 4, lockedMinutes: 0 });
    expect(pool.query).toHaveBeenCalledTimes(2);
    expect(pool.query.mock.calls[1][0]).toMatch(/DELETE FROM auth_attempts/);
  });

  test('counts the failure and does not lock before the threshold', async () => {
    pool.query.mockResolvedValueOnce({ rows: [{ count: 4 }] });

    const result = await attempts.registerFailure('login:a@example.com');

    expect(result).toEqual({ failures: 4, lockedMinutes: 0 });
    expect(pool.query).toHaveBeenCalledTimes(1);
    expect(pool.query.mock.calls[0][1]).toEqual(['login:a@example.com', 86400]);
  });

  test('locks for 15 minutes on the 5th failure', async () => {
    pool.query.mockResolvedValueOnce({ rows: [{ count: 5 }] }).mockResolvedValueOnce({ rows: [] });

    const result = await attempts.registerFailure('login:a@example.com');

    expect(result).toEqual({ failures: 5, lockedMinutes: 15 });
    expect(pool.query.mock.calls[1][0]).toMatch(/UPDATE auth_attempts SET locked_until/);
    expect(pool.query.mock.calls[1][1]).toEqual(['login:a@example.com', 15]);
  });

  test('doubles the lock on the next failure after a lock expired', async () => {
    pool.query.mockResolvedValueOnce({ rows: [{ count: 6 }] }).mockResolvedValueOnce({ rows: [] });

    const result = await attempts.registerFailure('login:a@example.com');

    expect(result.lockedMinutes).toBe(30);
  });
});

describe('hit', () => {
  test('returns the new count from one atomic upsert', async () => {
    pool.query.mockResolvedValueOnce({ rows: [{ count: 2 }] });

    expect(await attempts.hit('forgot:a@example.com', 3600)).toBe(2);
    expect(pool.query.mock.calls[0][0]).toMatch(/ON CONFLICT \(key\) DO UPDATE/);
    expect(pool.query.mock.calls[0][1]).toEqual(['forgot:a@example.com', 3600]);
  });
});

describe('isLocked', () => {
  test('is true only when a row has a lock still in the future', async () => {
    pool.query.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
    expect(await attempts.isLocked('login:a@example.com')).toBe(true);
    expect(pool.query.mock.calls[0][0]).toMatch(/locked_until > NOW\(\)/);

    pool.query.mockResolvedValueOnce({ rows: [] });
    expect(await attempts.isLocked('login:b@example.com')).toBe(false);
  });
});

describe('clear', () => {
  test('forgets the key', async () => {
    pool.query.mockResolvedValueOnce({ rows: [] });

    await attempts.clear('login:a@example.com');

    expect(pool.query).toHaveBeenCalledWith('DELETE FROM auth_attempts WHERE key = $1', ['login:a@example.com']);
  });
});
