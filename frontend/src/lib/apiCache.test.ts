import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiFixture } from '@/types';
import { cached, clearApiCache, peekSeedFixture, seedFixtures } from './apiCache';

const fx = (id: number) => ({
  fixture: { id, date: '2026-11-02T20:00:00+00:00', status: { short: 'NS', elapsed: null } },
  league: { id: 61, name: 'Ligue 1', country: 'France' },
  teams: { home: { id: 1, name: 'A' }, away: { id: 2, name: 'B' } },
  goals: { home: null, away: null },
}) as unknown as ApiFixture;

describe('cached()', () => {
  beforeEach(() => clearApiCache());

  it('shares one request between simultaneous callers', async () => {
    const load = vi.fn().mockResolvedValue('x');
    const [a, b] = await Promise.all([cached('k', 1000, load), cached('k', 1000, load)]);
    expect([a, b]).toEqual(['x', 'x']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('answers from memory until the time is up, then asks again', async () => {
    let t = 0;
    const load = vi.fn().mockResolvedValueOnce('one').mockResolvedValueOnce('two');
    expect(await cached('k', 1000, load, () => t)).toBe('one');
    t = 999;
    expect(await cached('k', 1000, load, () => t)).toBe('one');
    t = 1001;
    expect(await cached('k', 1000, load, () => t)).toBe('two');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('never keeps an error', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce('back');
    await expect(cached('k', 1000, load)).rejects.toThrow('down');
    expect(await cached('k', 1000, load)).toBe('back');
  });

  it('keeps different keys apart', async () => {
    expect(await cached('a', 1000, async () => 1)).toBe(1);
    expect(await cached('b', 1000, async () => 2)).toBe(2);
  });
});

describe('fixture seeds', () => {
  beforeEach(() => clearApiCache());

  it('remembers fixtures from grouped and flat lists', () => {
    seedFixtures({ club: [fx(1)], international: [fx(2)] });
    seedFixtures({ response: [fx(3)] });
    expect(peekSeedFixture(1)?.fixture.id).toBe(1);
    expect(peekSeedFixture(2)?.fixture.id).toBe(2);
    expect(peekSeedFixture(3)?.fixture.id).toBe(3);
    expect(peekSeedFixture(4)).toBeNull();
  });

  it('ignores malformed entries and forgets old ones', () => {
    seedFixtures({ club: [{ fixture: { id: 9 } }, null, 'x', fx(5)] }, 0);
    expect(peekSeedFixture(9)).toBeNull();
    expect(peekSeedFixture(5, 5 * 60_000)?.fixture.id).toBe(5);
    expect(peekSeedFixture(5, 11 * 60_000)).toBeNull();
  });
});
