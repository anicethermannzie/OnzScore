const stats = require('../leagueStatsService');
const searchService = require('../searchService');

const A = { id: 1, name: 'Alpha', logo: 'a.png' };
const B = { id: 2, name: 'Beta', logo: 'b.png' };
const C = { id: 3, name: 'Gamma', logo: 'c.png' };

let n = 0;
const fx = (day, home, away, ft, ht, status = 'FT') => ({
  fixture: { id: ++n, date: `2026-10-${String(day).padStart(2, '0')}T18:00:00Z`, status: { short: status } },
  teams: { home, away },
  goals: { home: ft ? ft[0] : null, away: ft ? ft[1] : null },
  score: { halftime: { home: ht ? ht[0] : null, away: ht ? ht[1] : null }, fulltime: { home: ft ? ft[0] : null, away: ft ? ft[1] : null } },
});

// Alpha: W 2-0, W 3-1, D 1-1, W 2-2? no: keep it simple and checkable.
const FIXTURES = [
  fx(1, A, B, [2, 0], [1, 0]),   // A win, B loss
  fx(2, C, A, [1, 3], [0, 1]),   // A win away
  fx(3, A, C, [1, 1], [0, 1]),   // draw, A was behind at half-time
  fx(4, B, C, [0, 0], [0, 0]),   // goalless draw
  fx(5, A, B, null, null, 'NS'), // not played: ignored
  fx(6, B, A, [2, 1], [0, 0], 'PST'), // postponed: ignored
];

describe('computeLeagueStats', () => {
  const out = stats.computeLeagueStats(FIXTURES);
  const team = (id) => out.teams.find((t) => t.id === id);

  it('counts finished matches only', () => {
    expect(out.matches).toBe(4);
    expect(team(1).played).toBe(3);
    expect(team(2).played).toBe(2);
  });

  it('reads the current streaks from the most recent match backwards', () => {
    // Alpha: W, W, D -> unbeaten 3, wins 0 (the last one is a draw)
    expect(team(1).streaks.wins).toBe(0);
    expect(team(1).streaks.unbeaten).toBe(3);
    // Alpha's totals: 2, 4, 2 -> only the last two are not over 2.5 -> over25 run is 0
    expect(team(1).streaks.over25).toBe(0);
    // BTTS: 2-0 no, 3-1 yes, 1-1 yes -> run of 2
    expect(team(1).streaks.btts).toBe(2);
    // Gamma: L, D(1-1), D(0-0) -> unbeaten 0? last two are draws, before that a loss: run 2
    expect(team(3).streaks.unbeaten).toBe(2);
  });

  it('computes goal averages and shares from whole matches', () => {
    const g = team(1).goals;
    expect(g.avgTotal).toBe(2.67);          // (2 + 4 + 2) / 3
    expect(g.avgFor).toBe(2);               // (2 + 3 + 1) / 3
    expect(g.avgAgainst).toBe(0.67);        // (0 + 1 + 1) / 3
    expect(g.over15).toBe(1);               // 2, 4, 2 goals: all at least two
    expect(g.over25).toBe(0.333);           // only the 3-1
    expect(g.over35).toBe(0.333);
    expect(g.btts).toBe(0.667);
  });

  it('counts the nine half-time / full-time outcomes from the team\'s own point of view', () => {
    const h = team(1).halfTime;
    expect(h.matches).toBe(3);
    expect(h.counts['W/W']).toBe(2);        // ahead at half-time and won, twice
    expect(h.counts['L/D']).toBe(1);        // behind at half-time, drew
    expect(Object.values(h.counts).reduce((a, b) => a + b, 0)).toBe(3);
  });

  it('keeps the last five results, most recent last', () => {
    expect(team(1).form).toEqual(['W', 'W', 'D']);
  });

  it('never invents a figure: no finished match gives nulls, not zeros', () => {
    const empty = stats.computeLeagueStats([fx(9, A, B, null, null, 'NS')]);
    expect(empty.matches).toBe(0);
    expect(empty.teams).toEqual([]);
  });

  it('skips the half-time counts of a match whose half-time score is missing', () => {
    const out2 = stats.computeLeagueStats([fx(1, A, B, [1, 0], null)]);
    expect(out2.teams.find((t) => t.id === 1).halfTime.matches).toBe(0);
    expect(out2.teams.find((t) => t.id === 1).goals.avgFor).toBe(1);
  });
});

describe('currentRun', () => {
  it('is the number of trailing true values', () => {
    expect(stats.currentRun([true, false, true, true])).toBe(2);
    expect(stats.currentRun([true, true])).toBe(2);
    expect(stats.currentRun([false])).toBe(0);
    expect(stats.currentRun([])).toBe(0);
  });
});

describe('leagueStats and teamSummary (from the in-memory index)', () => {
  const saved = { map: searchService._state.fixturesByLeague, teams: searchService._state.teams, built: searchService._state.builtAt };
  beforeAll(() => {
    searchService._state.fixturesByLeague = new Map([[39, FIXTURES]]);
    searchService._state.teams = new Map();
    searchService._state.builtAt = '2026-11-10T00:00:00.000Z';
  });
  afterAll(() => {
    searchService._state.fixturesByLeague = saved.map;
    searchService._state.teams = saved.teams;
    searchService._state.builtAt = saved.built;
  });

  it('returns null for a league the index does not follow', () => {
    expect(stats.leagueStats(999999)).toBeNull();
  });

  it('says whether the league has been loaded yet', () => {
    expect(stats.leagueStats(39).ready).toBe(true);
    expect(stats.leagueStats(39).league.name).toBe('Premier League');
    expect(stats.leagueStats(140).ready).toBe(false);
    expect(stats.leagueStats(140).teams).toEqual([]);
  });

  it('summarises one team across competitions, and returns null for an unknown one', () => {
    const summary = stats.teamSummary(1);
    expect(summary.team.name).toBe('Alpha');
    expect(summary.competitions).toHaveLength(1);
    expect(summary.competitions[0].stats.played).toBe(3);
    expect(stats.teamSummary(424242)).toBeNull();
  });
});
