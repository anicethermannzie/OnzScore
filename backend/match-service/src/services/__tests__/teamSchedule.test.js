jest.mock('../../config/redis', () => ({ get: jest.fn(async () => null), setex: jest.fn(async () => 'OK') }));
jest.mock('../apiFootballService', () => ({ getLeagueFixtures: jest.fn() }));
jest.mock('../../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
const redis = require('../../config/redis');
const provider = require('../apiFootballService');
const search = require('../searchService');
const stats = require('../leagueStatsService');
const NOW = Date.parse('2026-12-04T12:00:00Z');
const fixture = (id, offset = 2, league = 1) => ({
  fixture: { id, date: new Date(NOW + offset * 86400000 + 3600000).toISOString(), status: { short: 'NS' } },
  league: { id: league, name: 'Competition' }, teams: { home: { id: 10, name: 'Tunisie' }, away: { id: 20, name: 'Demo United' } },
});
beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  redis.get.mockResolvedValue(null);
  search._state.teams = new Map();
  search._state.fixturesByLeague = new Map();
  search._state.builtAt = null;
});
afterEach(async () => { await jest.runOnlyPendingTimersAsync(); jest.useRealTimers(); });

test('an observed international team is searchable without playing today and has a team calendar', async () => {
  search.rememberFixtures([fixture(101)]);
  const result = await search.search('Tunisie');
  expect(result.teams[0].next[0].id).toBe(101);
  expect(result.teams[0].today).toBeNull();
  expect(stats.teamSummary(10)).toMatchObject({ team: { name: 'Tunisie' }, next: [{ id: 101 }] });
  expect(provider.getLeagueFixtures).not.toHaveBeenCalled();
});

test('the calendar includes the whole seven-day window rather than three fixtures', () => {
  search.rememberFixtures([0, 1, 2, 4, 6, 8].map((offset, i) => fixture(i + 1, offset)));
  expect(search.teamSchedule(10).map((f) => f.id)).toEqual([1, 2, 3, 4, 5]);
});

test('a finished observed game is removed without losing the next future fixture', () => {
  search.rememberFixtures([fixture(101, 0), fixture(102, 2)]);
  const finished = fixture(101, 0);
  finished.fixture.status.short = 'FT';
  search.rememberFixtures([finished]);
  expect(search.teamSchedule(10).map((game) => game.id)).toEqual([102]);
});

test('a restart restores team names and fixtures even if the provider refresh fails', async () => {
  search.rememberFixtures([fixture(101)]);
  await search.persistSnapshot();
  const snapshot = redis.setex.mock.calls[0][2];
  search._state.teams = new Map(); search._state.builtAt = null;
  redis.get.mockResolvedValue(snapshot);
  await search.loadSnapshot();
  provider.getLeagueFixtures.mockRejectedValue(Error('quota'));
  await search.refresh([{ id: 39 }]);
  expect(search._state.teams.get(10).name).toBe('Tunisie');
  expect(search.teamSchedule(10)).toHaveLength(1);
});

test('cached future day responses seed teams without another provider request', async () => {
  redis.get.mockImplementation(async (key) => key.includes('2026-12-06') ? JSON.stringify({ club: [], international: [fixture(101)] }) : null);
  await search.loadCachedSchedules(NOW);
  expect(search._state.teams.get(10).next.map((f) => f.id)).toEqual([101]);
  expect(provider.getLeagueFixtures).not.toHaveBeenCalled();
});

test('snapshot restoration preserves newly observed fixtures and restores other teams', async () => {
  search.rememberFixtures([fixture(101)]);
  await search.persistSnapshot();
  const snapshot = redis.setex.mock.calls[0][2];
  search._state.teams = new Map();
  const fresh = fixture(102, 3);
  fresh.teams.away = { id: 30, name: 'Fresh Team' };
  search.rememberFixtures([fresh]);
  redis.get.mockResolvedValue(snapshot);
  await search.loadSnapshot();
  expect(search._state.teams.has(20)).toBe(true);
  expect(search._state.teams.has(30)).toBe(true);
  expect(search.teamSchedule(10).map((game) => game.id)).toEqual([102]);
});

test('a completely failed cold refresh does not claim the index is ready', async () => {
  provider.getLeagueFixtures.mockRejectedValue(Error('quota'));
  await search.refresh([{ id: 39 }]);
  expect((await search.search('Tunisie')).ready).toBe(false);
});
