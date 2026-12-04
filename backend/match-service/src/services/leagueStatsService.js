'use strict';

/**
 * Season statistics per team: streaks, goal figures and the half-time / full-time split.
 *
 * Everything here is computed from the season fixtures the search index already keeps in
 * memory (one /fixtures call per league, refreshed on the index's own schedule). No request
 * to this module ever calls API-Football, so these pages cost no quota.
 *
 * Only finished matches count. A statistic that needs a score the feed does not carry
 * (the half-time score, for instance) is counted on the matches that have it, and the
 * number of matches behind every figure is returned so the screen can say so.
 */

const searchService = require('./searchService');
const { CLUB_LEAGUES } = require('../config/leagues');

const FINISHED = new Set(['FT', 'AET', 'PEN']);

/** Goals after 90 minutes: extra time and shoot-outs are not part of a "match result" statistic. */
function fullTimeGoals(fixture) {
  const ft = fixture.score?.fulltime;
  if (Number.isInteger(ft?.home) && Number.isInteger(ft?.away)) return { home: ft.home, away: ft.away };
  if (Number.isInteger(fixture.goals?.home) && Number.isInteger(fixture.goals?.away)) {
    return { home: fixture.goals.home, away: fixture.goals.away };
  }
  return null;
}

const outcome = (own, other) => (own > other ? 'W' : own < other ? 'L' : 'D');

/** Length of the run at the end of `flags` (most recent last) where every entry is true. */
function currentRun(flags) {
  let n = 0;
  for (let i = flags.length - 1; i >= 0 && flags[i]; i -= 1) n += 1;
  return n;
}

const share = (count, total) => (total > 0 ? Math.round((count / total) * 1000) / 1000 : null);
const average = (sum, total) => (total > 0 ? Math.round((sum / total) * 100) / 100 : null);

const HTFT_KEYS = ['W/W', 'W/D', 'W/L', 'D/W', 'D/D', 'D/L', 'L/W', 'L/D', 'L/L'];

/**
 * @param {object[]} fixtures API-Football fixtures of one league and season (any status)
 * @returns {{ matches: number, teams: object[] }} teams sorted by name
 */
function computeLeagueStats(fixtures) {
  const finished = (fixtures || [])
    .filter((f) => FINISHED.has(f.fixture?.status?.short) && fullTimeGoals(f) && f.teams?.home?.id && f.teams?.away?.id)
    .sort((a, b) => String(a.fixture.date).localeCompare(String(b.fixture.date)));

  const teams = new Map();
  const entry = (team) => {
    if (!teams.has(team.id)) {
      teams.set(team.id, { id: team.id, name: team.name, logo: team.logo || null, games: [] });
    }
    return teams.get(team.id);
  };

  for (const f of finished) {
    const ft = fullTimeGoals(f);
    const ht = f.score?.halftime;
    const hasHalf = Number.isInteger(ht?.home) && Number.isInteger(ht?.away);
    const sides = [
      { team: f.teams.home, own: ft.home, other: ft.away, ownHt: ht?.home, otherHt: ht?.away },
      { team: f.teams.away, own: ft.away, other: ft.home, ownHt: ht?.away, otherHt: ht?.home },
    ];
    for (const s of sides) {
      entry(s.team).games.push({
        result: outcome(s.own, s.other),
        scored: s.own,
        conceded: s.other,
        total: s.own + s.other,
        htft: hasHalf ? `${outcome(s.ownHt, s.otherHt)}/${outcome(s.own, s.other)}` : null,
      });
    }
  }

  const out = [...teams.values()].map((team) => {
    const g = team.games;
    const played = g.length;
    const count = (test) => g.filter(test).length;
    const withHalf = g.filter((x) => x.htft);
    const htft = Object.fromEntries(HTFT_KEYS.map((key) => [key, withHalf.filter((x) => x.htft === key).length]));
    return {
      id: team.id,
      name: team.name,
      logo: team.logo,
      played,
      form: g.slice(-5).map((x) => x.result),
      streaks: {
        wins: currentRun(g.map((x) => x.result === 'W')),
        unbeaten: currentRun(g.map((x) => x.result !== 'L')),
        over25: currentRun(g.map((x) => x.total >= 3)),
        btts: currentRun(g.map((x) => x.scored > 0 && x.conceded > 0)),
      },
      goals: {
        avgTotal: average(g.reduce((sum, x) => sum + x.total, 0), played),
        avgFor: average(g.reduce((sum, x) => sum + x.scored, 0), played),
        avgAgainst: average(g.reduce((sum, x) => sum + x.conceded, 0), played),
        over15: share(count((x) => x.total >= 2), played),
        over25: share(count((x) => x.total >= 3), played),
        over35: share(count((x) => x.total >= 4), played),
        btts: share(count((x) => x.scored > 0 && x.conceded > 0), played),
      },
      halfTime: { matches: withHalf.length, counts: htft },
    };
  });

  out.sort((a, b) => a.name.localeCompare(b.name));
  return { matches: finished.length, teams: out };
}

/**
 * Statistics of one supported league, or null when the league is not one the index follows.
 * `ready` is false until the index has loaded that league at least once.
 */
function leagueStats(leagueId) {
  const id = Number(leagueId);
  const league = CLUB_LEAGUES.find((l) => l.id === id);
  if (!league) return null;
  const state = searchService._state;
  const fixtures = state.fixturesByLeague.get(id);
  return {
    ready: Array.isArray(fixtures),
    builtAt: state.builtAt,
    league: { id: league.id, name: league.name, country: league.country },
    season: searchService.currentSeason(id),
    ...computeLeagueStats(fixtures || []),
  };
}

/**
 * One team across the leagues the index follows: its statistics in each competition and
 * its next matches. Null when the team plays in none of them.
 */
function teamSummary(teamId) {
  const id = Number(teamId);
  const state = searchService._state;
  const competitions = [];
  let team = null;
  for (const league of CLUB_LEAGUES) {
    const fixtures = state.fixturesByLeague.get(league.id);
    if (!Array.isArray(fixtures)) continue;
    const mine = fixtures.filter((f) => f.teams?.home?.id === id || f.teams?.away?.id === id);
    if (mine.length === 0) continue;
    const stats = computeLeagueStats(mine).teams.find((t) => t.id === id);
    const side = mine[0].teams.home.id === id ? mine[0].teams.home : mine[0].teams.away;
    team = team || { id, name: side.name, logo: side.logo || null };
    competitions.push({ league: { id: league.id, name: league.name, country: league.country }, stats: stats || null });
  }
  const indexed = state.teams.get(id);
  if (!team && indexed) {
    team = { id, name: indexed.name, logo: indexed.logo || null };
    for (const [leagueId, name] of indexed.leagues) {
      competitions.push({ league: { id: leagueId, name, country: '' }, stats: null });
    }
  }
  if (!team) return null;
  return { ready: state.builtAt !== null, builtAt: state.builtAt, team, competitions, next: searchService.teamSchedule(id) };
}

module.exports = { computeLeagueStats, leagueStats, teamSummary, currentRun, HTFT_KEYS };
