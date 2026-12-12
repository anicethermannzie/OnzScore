const apiFootball = require('./providerCache');
const { CLUB_LEAGUES, INTERNATIONAL_COMPETITIONS, ALL_LEAGUES } = require('../config/leagues');

const CLUB_LEAGUE_IDS = new Set(CLUB_LEAGUES.map(l => l.id));
const INTERNATIONAL_COMPETITION_IDS = new Set(INTERNATIONAL_COMPETITIONS.map(l => l.id));
const ALL_LEAGUE_IDS = new Set(ALL_LEAGUES.map(l => l.id));

/**
 * All API-Football v3 calls are centralised here.
 * Controllers never import the axios instance directly.
 *
 * Every method returns the full parsed response body from API-Football
 * (including `response`, `results`, `paging` fields) so controllers can
 * forward it as-is or reshape it as needed.
 */

const apiFootballService = {
  /**
   * One live request for the competitions the product actually follows.
   */
  getLiveMatches: async () => {
    const { data } = await apiFootball.get('/fixtures', {
      params: { live: ALL_LEAGUES.map(l => l.id).join('-') },
    });
    const response = (data.response || []).filter(f => ALL_LEAGUE_IDS.has(f.league?.id));
    return { ...data, response, results: response.length };
  },

  /**
   * GET /fixtures?date=YYYY-MM-DD
   * Returns all fixtures scheduled for a given date.
   * @param {string} date - Format: YYYY-MM-DD
   */
  getMatchesByDate: async (date, tz = null) => {
    const { data } = await apiFootball.get('/fixtures', {
      params: tz ? { date, timezone: tz } : { date },
    });
    return data;
  },

  /**
   * Fetches all today's matches for ALL configured leagues (club + international)
   */
  fetchTodayMatches: async () => {
    const today = new Date().toISOString().split('T')[0];
    const { data } = await apiFootball.get('/fixtures', {
      params: { date: today },
    });
    const result = { ...data };
    if (data && data.response) {
      result.response = data.response.filter(item => ALL_LEAGUE_IDS.has(item.league?.id));
      result.results = result.response.length;
    }
    return result;
  },

  /**
   * Fetches only international matches for a given date
   * @param {string} date - Format: YYYY-MM-DD
   */
  fetchInternationalMatches: async (date) => {
    const { data } = await apiFootball.get('/fixtures', {
      params: { date },
    });
    const result = { ...data };
    if (data && data.response) {
      result.response = data.response.filter(item => INTERNATIONAL_COMPETITION_IDS.has(item.league?.id));
      result.results = result.response.length;
    }
    return result;
  },

  /**
   * Fetches matches by competition type for a given date
   * @param {string} date - Format: YYYY-MM-DD
   * @param {string} type - "club" or "international"
   */
  fetchMatchesByCompetitionType: async (date, type) => {
    const { data } = await apiFootball.get('/fixtures', {
      params: { date },
    });
    const result = { ...data };
    if (data && data.response) {
      const allowedIds = type === 'club' ? CLUB_LEAGUE_IDS : INTERNATIONAL_COMPETITION_IDS;
      result.response = data.response.filter(item => allowedIds.has(item.league?.id));
      result.results = result.response.length;
    }
    return result;
  },

  /**
   * GET /fixtures?id={fixtureId}
   * Returns details for a single fixture.
   * @param {string|number} fixtureId
   */
  getMatchById: async (fixtureId) => {
    const { data } = await apiFootball.get('/fixtures', {
      params: { id: fixtureId },
    });
    return data;
  },

  /**
   * GET /standings?league={leagueId}&season={season}
   * Returns the full standings table for a league season.
   * @param {string|number} leagueId
   * @param {string|number} season - 4-digit year, e.g. 2024
   */
  /**
   * GET /leagues?id={leagueId}
   * League metadata with every season (one flagged current: true).
   */
  getLeagueInfo: async (leagueId) => {
    const { data } = await apiFootball.get('/leagues', { params: { id: leagueId } });
    return data;
  },

  /**
   * GET /fixtures?league={leagueId}&season={season}
   * Every fixture of a league season (used for knockout brackets).
   */
  getLeagueFixtures: async (leagueId, season) => {
    const { data } = await apiFootball.get('/fixtures', { params: { league: leagueId, season } });
    return data;
  },

  getStandings: async (leagueId, season) => {
    const { data } = await apiFootball.get('/standings', {
      params: { league: leagueId, season },
    });
    return data;
  },

  /**
   * GET /teams/statistics?league={leagueId}&season={season}&team={teamId}
   * Returns aggregated statistics for a team within a league season.
   * @param {string|number} leagueId
   * @param {string|number} season
   * @param {string|number} teamId
   */
  getTeamStats: async (leagueId, season, teamId) => {
    const { data } = await apiFootball.get('/teams/statistics', {
      params: { league: leagueId, season, team: teamId },
    });
    return data;
  },

  /**
   * GET /fixtures/headtohead?h2h={team1Id}-{team2Id}
   * Returns the historical head-to-head fixture list between two teams.
   * @param {string|number} team1Id
   * @param {string|number} team2Id
   */
  getHeadToHead: async (team1Id, team2Id) => {
    const { data } = await apiFootball.get('/fixtures/headtohead', {
      params: { h2h: `${team1Id}-${team2Id}` },
    });
    return data;
  },

  /**
   * GET /odds?fixture={fixtureId}
   * Returns bookmaker odds for a fixture.
   * @param {string|number} fixtureId
   */
  getMatchOdds: async (fixtureId) => {
    const { data } = await apiFootball.get('/odds', {
      params: { fixture: fixtureId },
    });
    return data;
  },

  /**
   * GET /fixtures/statistics?fixture={fixtureId}
   * Returns detailed in-match statistics (shots, possession, passes, etc.).
   * @param {string|number} fixtureId
   */
  getMatchStatistics: async (fixtureId) => {
    const { data } = await apiFootball.get('/fixtures/statistics', {
      params: { fixture: fixtureId },
    });
    return data;
  },

  /**
   * GET /fixtures/events?fixture={fixtureId}
   * Returns the chronological event log for a fixture: goals, cards,
   * substitutions and VAR decisions, each with the minute, team, player,
   * assist (where applicable) and any referee comments.
   * @param {string|number} fixtureId
   */
  getMatchEvents: async (fixtureId) => {
    const { data } = await apiFootball.get('/fixtures/events', {
      params: { fixture: fixtureId },
    });
    return data;
  },

  /**
   * GET /fixtures/lineups?fixture={fixtureId}
   * Starting XI, substitutes, formation and coach for each team. The provider
   * publishes them roughly 20-40 minutes before kick-off; before that the
   * `response` array is empty, which is a normal state, not an error.
   * @param {string|number} fixtureId
   */
  getMatchLineups: async (fixtureId) => {
    const { data } = await apiFootball.get('/fixtures/lineups', {
      params: { fixture: fixtureId },
    });
    return data;
  },
};

module.exports = apiFootballService;
