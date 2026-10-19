const competitionService = require('../competitionService');
const apiFootballService = require('../apiFootballService');

jest.mock('../apiFootballService');

let nextId = 1;
function fx(round, date, home, away, status = 'NS', goals = [null, null], winner = null) {
  return {
    fixture: { id: nextId++, date, status: { short: status } },
    league: { round },
    teams: {
      home: { id: home, name: `T${home}`, logo: '', winner: winner === null ? null : winner === home },
      away: { id: away, name: `T${away}`, logo: '', winner: winner === null ? null : winner === away },
    },
    goals: { home: goals[0], away: goals[1] },
    score: { penalty: { home: null, away: null } },
  };
}

// Champions League shape: qualifying "Play-offs" BEFORE the league stage.
const UCL = [
  fx('2nd Qualifying Round', '2026-07-22T19:00:00Z', 90, 91, 'FT', [1, 0]),
  fx('Play-offs', '2026-08-19T19:00:00Z', 92, 93, 'FT', [2, 0]),
  fx('League Stage - 1', '2026-09-16T19:00:00Z', 1, 2, 'FT', [1, 1]),
  fx('League Stage - 8', '2027-01-28T20:00:00Z', 3, 4, 'FT', [0, 2]),
  fx('Knockout Round Play-offs', '2027-02-17T20:00:00Z', 1, 2, 'FT', [2, 1]),
  fx('Knockout Round Play-offs', '2027-02-25T20:00:00Z', 2, 1, 'FT', [1, 0], 2),
  fx('Round of 16', '2027-03-10T20:00:00Z', 3, 4),
  fx('Round of 16', '2027-03-18T20:00:00Z', 4, 3),
];

describe('competitionService', () => {
  test('current season is the one flagged current', () => {
    expect(competitionService.currentSeason({ response: [{ seasons: [{ year: 2025 }, { year: 2026, current: true }, { year: 2027 }] }] })).toBe(2026);
    expect(competitionService.currentSeason({ response: [{ seasons: [{ year: 2024 }, { year: 2025 }] }] })).toBe(2025);
    expect(competitionService.currentSeason({ response: [] })).toBeNull();
  });

  test('knockout rounds come after the league stage, not the qualifying play-offs', () => {
    expect(competitionService.knockoutRounds(UCL)).toEqual(['Knockout Round Play-offs', 'Round of 16']);
  });

  test('tournaments without a league stage keep real knockout rounds only', () => {
    const cup = [
      fx('Preliminary Round', '2026-01-01T00:00:00Z', 5, 6),
      fx('Quarter-finals', '2026-02-01T00:00:00Z', 1, 2),
      fx('Semi-finals', '2026-03-01T00:00:00Z', 1, 3),
      fx('Final', '2026-04-01T00:00:00Z', 1, 4),
    ];
    expect(competitionService.knockoutRounds(cup)).toEqual(['Quarter-finals', 'Semi-finals', 'Final']);
  });

  test('two legs make one tie with aggregate and winner', () => {
    const [tie] = competitionService.buildTies(UCL.filter((f) => f.league.round === 'Knockout Round Play-offs'));
    expect(tie.teamA.id).toBe(1);
    expect(tie.aggregate).toEqual({ a: 2, b: 2 });
    expect(tie.winnerId).toBe(2); // e.g. on penalties: the provider's flag decides
    expect(tie.legs).toHaveLength(2);
  });

  test('unplayed ties have no aggregate and no winner', () => {
    const [tie] = competitionService.buildTies(UCL.filter((f) => f.league.round === 'Round of 16'));
    expect(tie.aggregate).toBeNull();
    expect(tie.winnerId).toBeNull();
  });

  test('build: cup -> tables and bracket for the current season', async () => {
    apiFootballService.getLeagueInfo.mockResolvedValue({ response: [{ league: { id: 2, name: 'UEFA Champions League', type: 'Cup', logo: 'l' }, country: { name: 'World' }, seasons: [{ year: 2026, current: true }] }] });
    apiFootballService.getStandings.mockResolvedValue({ response: [{ league: { standings: [[{ rank: 1 }]] } }] });
    apiFootballService.getLeagueFixtures.mockResolvedValue({ response: UCL });
    const data = await competitionService.build(2);
    expect(apiFootballService.getStandings).toHaveBeenCalledWith(2, 2026);
    expect(data.season).toBe(2026);
    expect(data.standings).toEqual([[{ rank: 1 }]]);
    expect(data.knockout.map((r) => r.name)).toEqual(['Knockout Round Play-offs', 'Round of 16']);
  });

  test('build: a league format fetches no fixtures', async () => {
    apiFootballService.getLeagueInfo.mockResolvedValue({ response: [{ league: { id: 39, name: 'Premier League', type: 'League' }, country: { name: 'England' }, seasons: [{ year: 2026, current: true }] }] });
    apiFootballService.getStandings.mockResolvedValue({ response: [] });
    apiFootballService.getLeagueFixtures.mockClear();
    const data = await competitionService.build(39);
    expect(apiFootballService.getLeagueFixtures).not.toHaveBeenCalled();
    expect(data).toMatchObject({ standings: [], knockout: [] });
  });
});
