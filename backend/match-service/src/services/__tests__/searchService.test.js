const search = require('../searchService');

const fx = (id, date, status, league, home, away) => ({
  fixture: { id, date, status: { short: status } },
  league: { id: league.id, name: league.name, logo: 'l.png' },
  teams: { home, away },
});
const SERIE_A = { id: 135, name: 'Serie A' };
const LIGA = { id: 140, name: 'La Liga' };
const JUVE = { id: 496, name: 'Juventus', logo: 'j.png' };
const INTER = { id: 505, name: 'Inter', logo: 'i.png' };
const REAL = { id: 541, name: 'Real Madrid', logo: 'r.png' };
const ATM = { id: 530, name: 'Atlético Madrid', logo: 'a.png' };
const BETIS = { id: 543, name: 'Real Betis', logo: 'b.png' };
const NOW = Date.parse('2026-10-30T12:00:00Z');

function index() {
  return search.buildIndex(new Map([
    [135, [
      fx(1, '2026-10-20T18:00:00Z', 'FT', SERIE_A, JUVE, INTER),
      fx(2, '2026-11-02T19:45:00Z', 'NS', SERIE_A, INTER, JUVE),
      fx(3, '2026-11-09T19:45:00Z', 'NS', SERIE_A, JUVE, INTER),
    ]],
    [140, [
      fx(4, '2026-11-01T20:00:00Z', 'NS', LIGA, REAL, ATM),
      fx(5, '2026-11-08T20:00:00Z', 'NS', LIGA, BETIS, REAL),
    ]],
  ]), NOW);
}

describe('searchService', () => {
  it('normalizes accents, case and punctuation', () => {
    expect(search.normalize('Atlético-Madrid')).toBe('atletico madrid');
    expect(search.words('Real de Madrid')).toEqual(['real', 'madrid']);
  });

  it('finds a team across dates, with its next fixtures in order and past ones excluded', () => {
    const [hit] = search.searchIndex(index(), 'juventus');
    expect(hit.name).toBe('Juventus');
    expect(hit.next.map((f) => f.id)).toEqual([2, 3]);
    expect(hit.leagues).toEqual(['Serie A']);
  });

  it('suggests from the first letters', () => {
    expect(search.searchIndex(index(), 'ju').map((t) => t.name)).toEqual(['Juventus']);
    expect(search.searchIndex(index(), 'real').map((t) => t.name)).toEqual(['Real Betis', 'Real Madrid']);
  });

  it('ignores accents and filler words', () => {
    expect(search.searchIndex(index(), 'atletico')[0].name).toBe('Atlético Madrid');
    expect(search.searchIndex(index(), 'Real de Madrid')[0].name).toBe('Real Madrid');
  });

  it('tolerates one typo per word of 4+ letters', () => {
    expect(search.searchIndex(index(), 'juventsu')[0].name).toBe('Juventus');
    expect(search.searchIndex(index(), 'madird').map((t) => t.name)).toContain('Real Madrid');
  });

  it('returns nothing for unrelated or too short queries', () => {
    expect(search.searchIndex(index(), 'zzzz')).toEqual([]);
    expect(search.searchIndex(index(), 'j')).toEqual([]);
  });

  it('uses the calendar year for calendar-year leagues and Jul-Jun otherwise', () => {
    const oct = new Date('2026-10-30T00:00:00Z');
    const mar = new Date('2027-03-01T00:00:00Z');
    expect(search.currentSeason(135, oct)).toBe(2026);
    expect(search.currentSeason(135, mar)).toBe(2026);
    expect(search.currentSeason(253, mar)).toBe(2027);
  });

  it('puts the match of the day first, with its score, and keeps 3 others', () => {
    const hits = search.searchIndex(index(), 'juventus');
    const live = {
      fixture: { id: 2, date: '2026-11-02T19:45:00Z', status: { short: '2H', elapsed: 67 } },
      goals: { home: 1, away: 2 },
      league: { id: 135, name: 'Serie A', logo: 'l.png' },
      teams: { home: INTER, away: JUVE },
    };
    const [hit] = search.attachToday(hits, [live]);
    expect(hit.today).toMatchObject({ id: 2, status: '2H', elapsed: 67, goals: { home: 1, away: 2 } });
    expect(hit.next.map((f) => f.id)).toEqual([3]);
  });

  it('leaves today empty when the team does not play today', () => {
    const [hit] = search.attachToday(search.searchIndex(index(), 'juventus'), []);
    expect(hit.today).toBeNull();
    expect(hit.next.map((f) => f.id)).toEqual([2, 3]);
  });
});
