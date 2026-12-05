const matchController = require('../matchController');
const apiFootballService = require('../../services/apiFootballService');
const oddsTracker = require('../../services/oddsTracker');

jest.mock('../../services/apiFootballService');
jest.mock('../../services/oddsTracker');

describe('matchController', () => {
  let req, res;

  beforeEach(() => {
    req = {
      params: {},
      query: {},
    };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis()
    };
    jest.clearAllMocks();
  });

  describe('getMatchesByDate', () => {
    test('forwards the visitor time zone to the fixture provider', async () => {
      req.params.date = '2026-11-13';
      req.query.tz = 'America/New_York';
      apiFootballService.getMatchesByDate.mockResolvedValue({ response: [] });
      await matchController.getMatchesByDate(req, res);
      expect(apiFootballService.getMatchesByDate).toHaveBeenCalledWith('2026-11-13', 'America/New_York');
      expect(res.status).toHaveBeenCalledWith(200);
    });

    test('rejects invalid zones before fetching upstream data', async () => {
      req.params.date = '2026-11-13';
      req.query.tz = 'Mars/Olympus';
      await matchController.getMatchesByDate(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(apiFootballService.getMatchesByDate).not.toHaveBeenCalled();
    });

    test('groups matches into club and international lists', async () => {
      req.params.date = '2026-06-04';
      apiFootballService.getMatchesByDate.mockResolvedValue({
        response: [
          { fixture: { id: 101 }, league: { id: 39, name: 'Premier League' } }, // Club (39)
          { fixture: { id: 102 }, league: { id: 1, name: 'FIFA World Cup' } },   // International (1)
          { fixture: { id: 103 }, league: { id: 999, name: 'Unsupported League' } } // Unsupported
        ]
      });

      await matchController.getMatchesByDate(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        success: true,
        club: [
          expect.objectContaining({
            fixture: { id: 101 },
            competition_type: 'club'
          })
        ],
        international: [
          expect.objectContaining({
            fixture: { id: 102 },
            competition_type: 'international'
          })
        ]
      }));
    });

    test('returns 400 for invalid date format', async () => {
      req.params.date = 'invalid-date';

      await matchController.getMatchesByDate(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Invalid date format. Use YYYY-MM-DD.' });
    });
  });

  describe('getLeagues endpoints', () => {
    test('getLeagues returns all leagues', async () => {
      await matchController.getLeagues(req, res);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        success: true,
        leagues: expect.any(Array)
      }));
    });
  });

  describe('getMatchEvents', () => {
    test('forwards the raw events envelope', async () => {
      req.params.id = '101';
      apiFootballService.getMatchEvents.mockResolvedValue({
        response: [{ time: { elapsed: 34 }, type: 'Goal' }],
      });

      await matchController.getMatchEvents(req, res);

      expect(apiFootballService.getMatchEvents).toHaveBeenCalledWith('101');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        success: true,
        response: [{ time: { elapsed: 34 }, type: 'Goal' }],
      }));
    });

    test('502s when the upstream call fails', async () => {
      apiFootballService.getMatchEvents.mockRejectedValue(new Error('upstream down'));

      await matchController.getMatchEvents(req, res);

      expect(res.status).toHaveBeenCalledWith(502);
    });
  });

  describe('getMatchLineups', () => {
    test('forwards the raw lineups envelope', async () => {
      req.params.id = '101';
      apiFootballService.getMatchLineups.mockResolvedValue({
        response: [{ team: { id: 1 }, formation: '4-3-3', startXI: [], substitutes: [] }],
      });

      await matchController.getMatchLineups(req, res);

      expect(apiFootballService.getMatchLineups).toHaveBeenCalledWith('101');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        success: true,
        response: [{ team: { id: 1 }, formation: '4-3-3', startXI: [], substitutes: [] }],
      }));
    });

    test('502s when the upstream call fails', async () => {
      apiFootballService.getMatchLineups.mockRejectedValue(new Error('upstream down'));

      await matchController.getMatchLineups(req, res);

      expect(res.status).toHaveBeenCalledWith(502);
    });
  });

  describe('getMatchMomentum', () => {
    test('combines the fixture and its events into a momentum payload', async () => {
      req.params.id = '101';
      apiFootballService.getMatchById.mockResolvedValue({
        response: [{
          fixture: { status: { elapsed: 40 } },
          teams: { home: { id: 1 }, away: { id: 2 } },
        }],
      });
      apiFootballService.getMatchEvents.mockResolvedValue({
        response: [{ time: { elapsed: 34, extra: null }, team: { id: 1 }, player: { name: 'Scorer' }, type: 'Goal', detail: 'Normal Goal' }],
      });

      await matchController.getMatchMomentum(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      const [body] = res.json.mock.calls[0];
      expect(body.success).toBe(true);
      expect(body.markers).toEqual([{ minute: 34, type: 'goal', team: 'home', player: 'Scorer' }]);
      expect(body.windows.find((w) => w.minute === 34).home_score).toBe(10);
    });

    test('404s when the fixture does not exist', async () => {
      req.params.id = '999';
      apiFootballService.getMatchById.mockResolvedValue({ response: [] });
      apiFootballService.getMatchEvents.mockResolvedValue({ response: [] });

      await matchController.getMatchMomentum(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('getLiveOdds', () => {
    const oddsEnvelope = (home, draw, away) => ({
      response: [{
        bookmakers: [{
          name: 'Bet365',
          bets: [{
            name: 'Match Winner',
            values: [
              { value: 'Home', odd: String(home) },
              { value: 'Draw', odd: String(draw) },
              { value: 'Away', odd: String(away) },
            ],
          }],
        }],
      }],
    });

    test('returns odds plus movement from the tracker', async () => {
      req.params.id = '101';
      apiFootballService.getMatchOdds.mockResolvedValue(oddsEnvelope(1.80, 3.40, 4.20));
      oddsTracker.trackOddsSnapshot.mockResolvedValue({ home: 'down', draw: 'up', away: 'up' });

      await matchController.getLiveOdds(req, res);

      expect(oddsTracker.trackOddsSnapshot).toHaveBeenCalledWith(
        '101', { home_odds: 1.80, draw_odds: 3.40, away_odds: 4.20, bookmaker: 'Bet365' }
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        home_odds: 1.80, draw_odds: 3.40, away_odds: 4.20,
        movement: { home: 'down', draw: 'up', away: 'up' },
      }));
    });

    test('404s when no bookmaker has priced the Match Winner market', async () => {
      apiFootballService.getMatchOdds.mockResolvedValue({ response: [] });

      await matchController.getLiveOdds(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(oddsTracker.trackOddsSnapshot).not.toHaveBeenCalled();
    });
  });
});

describe('getCompetition', () => {
  const competitionService = require('../../services/competitionService');
  const res = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() });

  test('unknown competitions are 404 without an upstream call', async () => {
    const spy = jest.spyOn(competitionService, 'build');
    const r = res();
    await matchController.getCompetition({ params: { leagueId: '999999' }, query: {} }, r);
    expect(r.status).toHaveBeenCalledWith(404);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  test('invalid season is 400', async () => {
    const r = res();
    await matchController.getCompetition({ params: { leagueId: '2' }, query: { season: 'abc' } }, r);
    expect(r.status).toHaveBeenCalledWith(400);
  });

  test('returns the built competition', async () => {
    const spy = jest.spyOn(competitionService, 'build').mockResolvedValue({ season: 2026, standings: [], knockout: [] });
    const r = res();
    await matchController.getCompetition({ params: { leagueId: '2' }, query: {} }, r);
    expect(spy).toHaveBeenCalledWith(2, null);
    expect(r.status).toHaveBeenCalledWith(200);
    spy.mockRestore();
  });
});

describe('searchTeams', () => {
  const searchService = require('../../services/searchService');
  const mkRes = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() });

  test('distinguishes a cold team index from an unknown team', () => {
    const previous = { ...searchService._state };
    try {
      searchService._state.teams = new Map();
      searchService._state.fixturesByLeague = new Map();
      searchService._state.builtAt = null;
      const cold = mkRes();
      matchController.getTeamSummary({ params: { teamId: '999999' } }, cold);
      expect(cold.status).toHaveBeenCalledWith(503);
      searchService._state.builtAt = '2099-01-01T00:00:00Z';
      const unknown = mkRes();
      matchController.getTeamSummary({ params: { teamId: '999999' } }, unknown);
      expect(unknown.status).toHaveBeenCalledWith(404);
    } finally { Object.assign(searchService._state, previous); }
  });

  test('rejects queries shorter than 2 letters', async () => {
    const r = mkRes();
    await matchController.searchTeams({ query: { q: ' é' } }, r);
    expect(r.status).toHaveBeenCalledWith(400);
  });

  test('answers from the index without calling API-Football', async () => {
    jest.clearAllMocks();
    searchService._state.teams = searchService.buildIndex(new Map([[135, [{
      fixture: { id: 9, date: '2099-01-01T18:00:00Z', status: { short: 'NS' } },
      league: { id: 135, name: 'Serie A', logo: 'l.png' },
      teams: { home: { id: 496, name: 'Juventus', logo: 'j.png' }, away: { id: 505, name: 'Inter', logo: 'i.png' } },
    }]]]));
    searchService._state.builtAt = '2099-01-01T00:00:00Z';
    const r = mkRes();
    await matchController.searchTeams({ query: { q: 'juve' } }, r);
    expect(r.status).toHaveBeenCalledWith(200);
    const body = r.json.mock.calls[0][0];
    expect(body.ready).toBe(true);
    expect(body.teams[0]).toMatchObject({ id: 496, name: 'Juventus', next: [expect.objectContaining({ id: 9 })] });
    expect(apiFootballService.getLeagueFixtures).not.toHaveBeenCalled();
  });
});
