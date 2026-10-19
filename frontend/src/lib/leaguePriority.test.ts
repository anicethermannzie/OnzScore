import { describe, expect, it } from 'vitest';
import { compareByPriority, getLeaguePriority, LEAGUE_TIER, tierHeading, type LeagueTier } from './leaguePriority';

describe('getLeaguePriority', () => {
  it('puts the popular leagues and the flagship tournaments in tier 2', () => {
    expect(getLeaguePriority(39)).toBe(LEAGUE_TIER.POPULAR);  // Premier League
    expect(getLeaguePriority(2)).toBe(LEAGUE_TIER.POPULAR);   // Champions League
    expect(getLeaguePriority(1)).toBe(LEAGUE_TIER.POPULAR);   // World Cup
    expect(getLeaguePriority(6)).toBe(LEAGUE_TIER.POPULAR);   // Africa Cup of Nations
  });

  it('puts the other European competitions in tier 3', () => {
    expect(getLeaguePriority(3)).toBe(LEAGUE_TIER.EUROPE);    // Europa League
    expect(getLeaguePriority(94)).toBe(LEAGUE_TIER.EUROPE);   // Liga Portugal
  });

  it('puts the remaining competitions the backend serves in tier 4', () => {
    expect(getLeaguePriority(71)).toBe(LEAGUE_TIER.OTHER);    // Brazilian Serie A
    expect(getLeaguePriority(7)).toBe(LEAGUE_TIER.OTHER);     // CONCACAF Gold Cup
  });

  it('puts anything unknown in the last tier', () => {
    expect(getLeaguePriority(999_999)).toBe(LEAGUE_TIER.REST);
  });

  it('lets a starred league win over its own tier, whatever it is', () => {
    expect(getLeaguePriority(999_999, [999_999])).toBe(LEAGUE_TIER.FAVORITE);
    expect(getLeaguePriority(71, [71])).toBe(LEAGUE_TIER.FAVORITE);
    expect(getLeaguePriority(39, [39])).toBe(LEAGUE_TIER.FAVORITE);
  });

  it('does not promote a league because a different one is starred', () => {
    expect(getLeaguePriority(71, [39])).toBe(LEAGUE_TIER.OTHER);
  });
});

describe('compareByPriority', () => {
  const group = (name: string, tier: LeagueTier, hasLive = false) => ({ name, tier, hasLive });

  it('orders by tier first, then live groups, then name', () => {
    const groups = [
      group('Zeta Cup', LEAGUE_TIER.REST),
      group('La Liga', LEAGUE_TIER.POPULAR),
      group('Serie A', LEAGUE_TIER.POPULAR, true),
      group('Eredivisie', LEAGUE_TIER.EUROPE),
      group('My league', LEAGUE_TIER.FAVORITE),
      group('Bundesliga', LEAGUE_TIER.POPULAR),
    ];
    expect([...groups].sort(compareByPriority).map((g) => g.name)).toEqual([
      'My league',      // favourite
      'Serie A',        // popular, live
      'Bundesliga',     // popular
      'La Liga',        // popular
      'Eredivisie',     // europe
      'Zeta Cup',       // rest
    ]);
  });

  it('keeps a live match in a low tier below a quiet group of a better tier', () => {
    const live = group('Live in tier 4', LEAGUE_TIER.OTHER, true);
    const quiet = group('Quiet in tier 2', LEAGUE_TIER.POPULAR);
    expect(compareByPriority(quiet, live)).toBeLessThan(0);
  });
});

describe('tierHeading', () => {
  it('has a distinct, non-empty heading per tier', () => {
    const tiers: LeagueTier[] = [1, 2, 3, 4, 5];
    const headings = tiers.map(tierHeading);
    expect(headings.every((h) => h.trim().length > 0)).toBe(true);
    expect(new Set(headings).size).toBe(tiers.length);
  });
});
