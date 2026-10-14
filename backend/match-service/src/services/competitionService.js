/**
 * Competition view: the current season's tables (every group) plus, for cup
 * formats (Champions League, Europa League, World Cup, AFCON…), the knockout
 * bracket built from the season's fixtures.
 *
 * Pure helpers are exported for tests; build() does the upstream calls.
 */

const apiFootballService = require('./apiFootballService');

const FINISHED = new Set(['FT', 'AET', 'PEN', 'AWD', 'WO']);
const STAGE_ROUND = /league stage|league phase|group|regular season/i;
const KNOCKOUT_ROUND = /play-?offs|round of \d+|\d+(st|nd|rd|th) finals|quarter-?finals?|semi-?finals?|3rd place|^final$|knockout/i;
const QUALIFYING = /qualif|preliminary/i;

/** The season flagged current by the provider; else the latest one. */
function currentSeason(leagueInfo) {
  const seasons = leagueInfo?.response?.[0]?.seasons || [];
  const current = seasons.find((s) => s.current) || seasons.reduce((a, b) => (!a || b.year > a.year ? b : a), null);
  return current ? current.year : null;
}

/** Earliest kick-off of each round, rounds in chronological order. */
function roundsInOrder(fixtures) {
  const first = new Map();
  for (const f of fixtures) {
    const round = f.league?.round;
    if (!round) continue;
    const t = new Date(f.fixture?.date).getTime();
    if (!first.has(round) || t < first.get(round)) first.set(round, t);
  }
  return [...first.entries()].sort((a, b) => a[1] - b[1]).map(([round]) => round);
}

/**
 * Knockout rounds: everything after the last league/group-stage round when
 * the competition has one (so the Champions League qualifying "Play-offs"
 * are not mistaken for the knockout play-offs), else rounds that look like
 * knockout rounds and are not qualifying.
 */
function knockoutRounds(fixtures) {
  const rounds = roundsInOrder(fixtures);
  let lastStage = -1;
  rounds.forEach((r, i) => { if (STAGE_ROUND.test(r)) lastStage = i; });
  const candidates = lastStage >= 0 ? rounds.slice(lastStage + 1) : rounds;
  return candidates.filter((r) => KNOCKOUT_ROUND.test(r) && !QUALIFYING.test(r));
}

function slimFixture(f) {
  return {
    id: f.fixture.id,
    date: f.fixture.date,
    status: f.fixture.status?.short ?? 'NS',
    home: { id: f.teams.home.id, name: f.teams.home.name, logo: f.teams.home.logo },
    away: { id: f.teams.away.id, name: f.teams.away.name, logo: f.teams.away.logo },
    goals: { home: f.goals?.home ?? null, away: f.goals?.away ?? null },
    penalty: { home: f.score?.penalty?.home ?? null, away: f.score?.penalty?.away ?? null },
  };
}

/**
 * Group a round's fixtures into ties (one or two legs between the same two
 * teams). Aggregate counts only finished legs; the winner comes from the
 * provider's winner flag on the deciding (last) leg once it is finished.
 */
function buildTies(fixtures) {
  const ties = new Map();
  for (const f of fixtures) {
    const ids = [f.teams.home.id, f.teams.away.id].sort((a, b) => a - b).join('-');
    if (!ties.has(ids)) ties.set(ids, []);
    ties.get(ids).push(f);
  }
  return [...ties.values()].map((legs) => {
    legs.sort((a, b) => new Date(a.fixture.date) - new Date(b.fixture.date));
    const first = legs[0];
    const teamA = first.teams.home;
    const teamB = first.teams.away;
    const aggregate = { a: 0, b: 0 };
    let played = 0;
    for (const leg of legs) {
      if (!FINISHED.has(leg.fixture.status?.short)) continue;
      played += 1;
      const aHome = leg.teams.home.id === teamA.id;
      aggregate.a += (aHome ? leg.goals.home : leg.goals.away) ?? 0;
      aggregate.b += (aHome ? leg.goals.away : leg.goals.home) ?? 0;
    }
    const last = legs[legs.length - 1];
    let winnerId = null;
    if (FINISHED.has(last.fixture.status?.short)) {
      if (last.teams.home.winner === true) winnerId = last.teams.home.id;
      else if (last.teams.away.winner === true) winnerId = last.teams.away.id;
    }
    return {
      teamA: { id: teamA.id, name: teamA.name, logo: teamA.logo },
      teamB: { id: teamB.id, name: teamB.name, logo: teamB.logo },
      aggregate: played > 0 ? aggregate : null,
      winnerId,
      legs: legs.map(slimFixture),
    };
  }).sort((x, y) => new Date(x.legs[0].date) - new Date(y.legs[0].date));
}

function buildBracket(fixtures) {
  return knockoutRounds(fixtures).map((round) => ({
    name: round,
    ties: buildTies(fixtures.filter((f) => f.league?.round === round)),
  }));
}

/**
 * @param {number} leagueId
 * @param {number|null} season - null = the provider's current season
 */
async function build(leagueId, season = null) {
  const info = await apiFootballService.getLeagueInfo(leagueId);
  const meta = info?.response?.[0];
  if (!meta) return null;
  const year = season || currentSeason(info);
  const [standingsRes, fixturesRes] = await Promise.allSettled([
    apiFootballService.getStandings(leagueId, year),
    meta.league?.type === 'Cup' ? apiFootballService.getLeagueFixtures(leagueId, year) : Promise.resolve(null),
  ]);
  if (standingsRes.status === 'rejected' && fixturesRes.status === 'rejected') throw standingsRes.reason;
  const standings = standingsRes.status === 'fulfilled'
    ? standingsRes.value?.response?.[0]?.league?.standings || []
    : null;
  const fixtures = fixturesRes.status === 'fulfilled' ? fixturesRes.value?.response || [] : null;
  return {
    league: {
      id: meta.league.id, name: meta.league.name, type: meta.league.type, logo: meta.league.logo,
      country: meta.country?.name ?? null,
    },
    season: year,
    // null = that part could not be loaded; [] = nothing published yet.
    standings,
    knockout: fixtures === null ? (meta.league?.type === 'Cup' ? null : []) : buildBracket(fixtures),
  };
}

module.exports = { build, currentSeason, knockoutRounds, buildTies, buildBracket, roundsInOrder };
