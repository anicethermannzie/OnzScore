'use strict';

/**
 * Team search across dates.
 *
 * The match pages only ever load one day, so "Juventus" found nothing unless the
 * user had already picked the day Juventus plays. This index holds every club of
 * the supported leagues with its upcoming fixtures, built from one /fixtures call
 * per league season (refreshed every 6 hours), so a search costs no API call.
 *
 * Matching ignores case, accents and filler words ("Real de Madrid" finds
 * "Real Madrid", "atletico" finds "Atlético"), accepts the first letters of each
 * word ("man u") and one typo per word of 4 letters or more ("juventsu").
 *
 * Each result also carries the team's match of the day with its score (live or
 * finished), read from the today and live caches the match jobs already refresh
 * every 5 minutes and 30 seconds: still no API call per search.
 */

const apiFootballService = require('./apiFootballService');
const { CLUB_LEAGUES } = require('../config/leagues');
const logger = require('../utils/logger');
const redis = require('../config/redis');
const cacheKeys = require('../utils/cacheKeys');

const REFRESH_MS = 6 * 60 * 60 * 1000;
const CONCURRENCY = 3;
// Leagues whose season is the calendar year (season 2026 = Jan-Dec 2026).
const CALENDAR_YEAR = new Set([71, 103, 113, 253]);
const UPCOMING = new Set(['TBD', 'NS', 'PST', '1H', 'HT', '2H', 'ET', 'BT', 'P', 'SUSP', 'INT', 'LIVE']);
const STOPWORDS = new Set(['de', 'del', 'des', 'da', 'do', 'di', 'la', 'le', 'les', 'el', 'the',
  'fc', 'cf', 'afc', 'sc', 'ac', 'as', 'cd', 'sd', 'ud', 'sv', 'fk', 'sk', 'club']);
const MAX_NEXT = 3;
// One more is kept in the index: today's match moves to `today`, the rest stay in `next`.
const INDEX_NEXT = MAX_NEXT + 1;
const TODAY_KEYS = ['matches:club:today', 'matches:international:today'];

/** Lower case, no accents, letters and digits only. */
function normalize(text) {
  return String(text ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Significant words; falls back to all words when every word is a filler. */
function words(text) {
  const all = normalize(text).split(' ').filter(Boolean);
  const kept = all.filter((w) => !STOPWORDS.has(w));
  return kept.length ? kept : all;
}

/** Damerau (optimal string alignment) distance, capped: true when <= 1. */
function withinOneEdit(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length] <= 1;
}

/** 2 = prefix, 1 = one typo, 0 = no match. */
function wordScore(query, word) {
  if (word.startsWith(query)) return 2;
  if (query.length >= 4 && (withinOneEdit(query, word) || withinOneEdit(query, word.slice(0, query.length)))) return 1;
  return 0;
}

/** Score of a team name for a query; 0 when some query word matches nothing. */
function scoreName(queryWords, name) {
  const nameWords = words(name);
  let total = 0;
  for (const q of queryWords) {
    let best = 0;
    for (const w of nameWords) best = Math.max(best, wordScore(q, w));
    if (best === 0) return 0;
    total += best;
  }
  // Exact first word and shorter names rank first ("Real Madrid" before "Real Madrid Castilla").
  if (nameWords[0] === queryWords[0]) total += 1;
  return total * 100 - nameWords.length;
}

/** API-Football season currently being played for a league. */
function currentSeason(leagueId, now = new Date()) {
  const year = now.getUTCFullYear();
  if (CALENDAR_YEAR.has(leagueId)) return year;
  return now.getUTCMonth() >= 6 ? year : year - 1;
}

function side(team) {
  return { id: team?.id, name: team?.name, logo: team?.logo };
}

/** Teams with their upcoming fixtures, from per-league fixture lists. */
function buildIndex(fixturesByLeague, now = Date.now()) {
  const teams = new Map();
  for (const fixtures of fixturesByLeague.values()) {
    for (const item of fixtures) {
      const kickoff = Date.parse(item.fixture?.date);
      const upcoming = UPCOMING.has(item.fixture?.status?.short) && kickoff >= now - 3 * 60 * 60 * 1000;
      for (const team of [item.teams?.home, item.teams?.away]) {
        if (!team?.id || !team.name) continue;
        if (!teams.has(team.id)) teams.set(team.id, { ...side(team), leagues: new Map(), next: [] });
        const entry = teams.get(team.id);
        entry.leagues.set(item.league.id, item.league.name);
        if (upcoming) {
          entry.next.push({
            id: item.fixture.id,
            date: item.fixture.date,
            status: item.fixture.status.short,
            league: { id: item.league.id, name: item.league.name, logo: item.league.logo },
            home: side(item.teams.home),
            away: side(item.teams.away),
          });
        }
      }
    }
  }
  for (const entry of teams.values()) {
    const seen = new Set();
    entry.next = entry.next
      .filter((f) => !seen.has(f.id) && seen.add(f.id))
      .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
      .slice(0, INDEX_NEXT);
  }
  return teams;
}

/** A fixture of the day, with what the team page needs: score, minute, status. */
function todaySummary(item) {
  return {
    id: item.fixture.id,
    date: item.fixture.date,
    status: item.fixture.status?.short,
    elapsed: item.fixture.status?.elapsed ?? null,
    goals: { home: item.goals?.home ?? null, away: item.goals?.away ?? null },
    league: { id: item.league?.id, name: item.league?.name, logo: item.league?.logo },
    home: side(item.teams?.home),
    away: side(item.teams?.away),
  };
}

/**
 * Put each team's match of the day first, and keep at most MAX_NEXT others.
 * `todayFixtures` are API-Football fixtures (today's list, live list merged).
 */
function attachToday(hits, todayFixtures) {
  const byTeam = new Map();
  for (const item of todayFixtures) {
    for (const team of [item.teams?.home, item.teams?.away]) {
      if (team?.id && !byTeam.has(team.id)) byTeam.set(team.id, todaySummary(item));
    }
  }
  return hits.map((hit) => {
    const today = byTeam.get(hit.id) ?? null;
    const next = hit.next.filter((f) => !today || f.id !== today.id).slice(0, MAX_NEXT);
    return { ...hit, today, next };
  });
}

/** Today's fixtures from the caches the match jobs keep warm; live data wins. */
async function readTodayFixtures() {
  const byId = new Map();
  const read = async (key) => {
    try {
      const raw = await redis.get(key);
      const body = raw ? JSON.parse(raw) : null;
      return Array.isArray(body?.response) ? body.response : [];
    } catch (err) {
      logger.warn('Search: today cache unreadable', { key, error: err.message });
      return [];
    }
  };
  for (const key of TODAY_KEYS) for (const item of await read(key)) byId.set(item.fixture?.id, item);
  for (const item of await read(cacheKeys.liveMatches())) byId.set(item.fixture?.id, item);
  return [...byId.values()].filter((item) => item.fixture?.id);
}

function searchIndex(teams, query, limit = 8) {
  const queryWords = words(query);
  if (!queryWords.length || normalize(query).replace(/ /g, '').length < 2) return [];
  const hits = [];
  for (const team of teams.values()) {
    const score = scoreName(queryWords, team.name);
    if (score > 0) hits.push({ team, score });
  }
  hits.sort((a, b) => b.score - a.score || a.team.name.localeCompare(b.team.name));
  return hits.slice(0, limit).map(({ team }) => ({
    id: team.id,
    name: team.name,
    logo: team.logo,
    leagues: [...team.leagues.values()],
    next: team.next,
  }));
}

// ── Runtime index ────────────────────────────────────────────────────────────

const state = { fixturesByLeague: new Map(), teams: new Map(), builtAt: null, timer: null };

async function refresh(leagues = CLUB_LEAGUES) {
  const queue = [...leagues];
  async function worker() {
    while (queue.length) {
      const league = queue.shift();
      try {
        const data = await apiFootballService.getLeagueFixtures(league.id, currentSeason(league.id));
        state.fixturesByLeague.set(league.id, data?.response || []);
      } catch (err) {
        // Keep the previous list for this league; one failure must not empty the index.
        logger.warn('Search index: league fetch failed', { leagueId: league.id, error: err.message });
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  state.teams = buildIndex(state.fixturesByLeague);
  state.builtAt = new Date().toISOString();
  logger.info('Search index built', { leagues: state.fixturesByLeague.size, teams: state.teams.size });
}

async function search(query, limit) {
  const hits = searchIndex(state.teams, query, limit);
  const today = hits.length ? await readTodayFixtures() : [];
  return {
    ready: state.builtAt !== null,
    builtAt: state.builtAt,
    teams: attachToday(hits, today),
  };
}

function startSearchIndex() {
  if (process.env.ENABLE_SEARCH_INDEX === 'false' || state.timer) return;
  const run = () => refresh().catch((err) => logger.error('Search index refresh failed', { error: err.message }));
  setTimeout(run, 15000).unref();
  state.timer = setInterval(run, REFRESH_MS);
  state.timer.unref();
}

module.exports = {
  normalize, words, withinOneEdit, scoreName, currentSeason, buildIndex, searchIndex, attachToday,
  refresh, search, startSearchIndex, _state: state,
};
