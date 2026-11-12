import { describe, expect, it } from 'vitest';
import {
  HALF_FULL, MIN_STREAK, halfFullShares, leagueHalfFull, sortByGoals, teamsOnStreak, toFormResult,
  type HalfFull, type TeamSeasonStats,
} from './leagueStats';

const zero = Object.fromEntries(HALF_FULL.map((k) => [k, 0])) as Record<HalfFull, number>;
const team = (over: Partial<TeamSeasonStats> & { id: number; name: string }): TeamSeasonStats => ({
  logo: null,
  played: 10,
  form: [],
  streaks: { wins: 0, unbeaten: 0, over25: 0, btts: 0 },
  goals: { avgTotal: 2.5, avgFor: 1.3, avgAgainst: 1.2, over15: 0.8, over25: 0.5, over35: 0.2, btts: 0.5 },
  halfTime: { matches: 0, counts: { ...zero } },
  ...over,
});

describe('teamsOnStreak', () => {
  const teams = [
    team({ id: 1, name: 'Alpha', streaks: { wins: 4, unbeaten: 6, over25: 1, btts: 0 } }),
    team({ id: 2, name: 'Beta', streaks: { wins: 4, unbeaten: 2, over25: 3, btts: 2 }, played: 12 }),
    team({ id: 3, name: 'Gamma', streaks: { wins: 1, unbeaten: 9, over25: 0, btts: 5 } }),
  ];
  it('keeps only runs of at least the minimum, longest first', () => {
    expect(MIN_STREAK).toBe(2);
    expect(teamsOnStreak(teams, 'wins').map((x) => x.name)).toEqual(['Beta', 'Alpha']); // tie: more matches first
    expect(teamsOnStreak(teams, 'unbeaten').map((x) => x.name)).toEqual(['Gamma', 'Alpha', 'Beta']);
    expect(teamsOnStreak(teams, 'btts').map((x) => x.name)).toEqual(['Gamma', 'Beta']);
  });
  it('can ask for a longer minimum', () => {
    expect(teamsOnStreak(teams, 'unbeaten', 6).map((x) => x.name)).toEqual(['Gamma', 'Alpha']);
    expect(teamsOnStreak(teams, 'over25', 5)).toEqual([]);
  });
});

describe('sortByGoals', () => {
  const teams = [
    team({ id: 1, name: 'Alpha', goals: { avgTotal: 3.1, avgFor: 2, avgAgainst: 1.1, over15: 0.9, over25: 0.7, over35: 0.4, btts: 0.6 } }),
    team({ id: 2, name: 'Beta', goals: { avgTotal: 2.0, avgFor: 1, avgAgainst: 1, over15: 0.7, over25: 0.4, over35: 0.1, btts: 0.3 } }),
    team({ id: 3, name: 'Gamma', played: 2 }),
    team({ id: 4, name: 'Delta', goals: { avgTotal: null, avgFor: null, avgAgainst: null, over15: null, over25: null, over35: null, btts: null } }),
  ];
  it('sorts by the chosen column and leaves out teams with too few matches', () => {
    expect(sortByGoals(teams, 'over25').map((x) => x.name)).toEqual(['Alpha', 'Beta', 'Delta']);
    expect(sortByGoals(teams, 'avgTotal').map((x) => x.name)[0]).toBe('Alpha');
  });
  it('puts a team without the figure last instead of treating it as zero', () => {
    expect(sortByGoals(teams, 'btts').map((x) => x.name).at(-1)).toBe('Delta');
  });
});

describe('half-time / full time', () => {
  const counts = { ...zero, 'W/W': 3, 'D/W': 1, 'L/D': 1 };
  it('gives each of the nine outcomes as a share of the matches that have a half-time score', () => {
    const rows = halfFullShares(team({ id: 1, name: 'A', halfTime: { matches: 5, counts } }))!;
    expect(rows).toHaveLength(9);
    expect(rows.find((r) => r.key === 'W/W')!.share).toBe(0.6);
    expect(rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1, 10);
  });
  it('has no shares when no match has a half-time score (never zeros posing as data)', () => {
    expect(halfFullShares(team({ id: 1, name: 'A' }))).toBeNull();
  });
  it('sums a whole competition', () => {
    const sum = leagueHalfFull([
      team({ id: 1, name: 'A', halfTime: { matches: 5, counts } }),
      team({ id: 2, name: 'B', halfTime: { matches: 2, counts: { ...zero, 'W/W': 1, 'L/L': 1 } } }),
    ]);
    expect(sum.matches).toBe(7);
    expect(sum.counts['W/W']).toBe(4);
    expect(sum.counts['L/L']).toBe(1);
  });
});

describe('toFormResult', () => {
  it('maps the server letters to the brand ones', () => {
    expect(['W', 'D', 'L'].map((o) => toFormResult(o as 'W' | 'D' | 'L'))).toEqual(['V', 'N', 'D']);
  });
});
