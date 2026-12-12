import { describe, expect, it } from 'vitest';
import { probabilityMatches } from './probabilitySearch';
import type { ApiFixture, Prediction } from '@/types';

const now = Date.parse('2026-12-05T10:00:00Z');
const fixture = (id: number, status = 'NS', date = '2026-12-05T15:00:00Z') => ({
  fixture: { id, date, status: { short: status } },
  teams: { home: { name: `Home ${id}` }, away: { name: `Away ${id}` } }, league: { name: 'League' },
} as ApiFixture);
const prediction = (id: number, p = .7, overrides: Partial<Prediction> = {}) => ({
  fixture_id: id, home_win: .7, draw: .2, away_win: .1,
  goals: { over_2_5: p, under_2_5: 1 - p, btts_yes: .75 }, ...overrides,
} as Prediction);

describe('probability finder', () => {
  it('includes the exact threshold and higher values, excludes values rounded up from below', () => {
    const predictions = new Map([prediction(1, .7), prediction(2, .69999), prediction(3, .81)].map(p => [p.fixture_id, p]));
    expect(probabilityMatches([fixture(1), fixture(2), fixture(3)], predictions, 'over', 70, now).map(r => r.leg.fixture_id)).toEqual([3, 1]);
    expect(probabilityMatches([fixture(1), fixture(2), fixture(3)], predictions, 'over', 50, now)).toHaveLength(3);
  });
  it('does not derive withheld goal probabilities for a free response', () => {
    const predictions = new Map([[1, prediction(1, .9, { goals: null })]]);
    expect(probabilityMatches([fixture(1)], predictions, 'btts', 70, now)).toEqual([]);
    expect(probabilityMatches([fixture(1)], predictions, 'over', 70, now)).toEqual([]);
    expect(probabilityMatches([fixture(1)], predictions, 'win', 70, now)).toHaveLength(1);
  });
  it('uses the strongest team victory, not the draw, and supplies its correct grading key', () => {
    const predictions = new Map([[1, prediction(1, .5, { home_win: .12, draw: .15, away_win: .73 })]]);
    const [row] = probabilityMatches([fixture(1)], predictions, 'win', 70, now);
    expect(row.leg.market_key).toBe('away_win');
    expect(row.leg.selection).toBe('Away 1');
    expect(row.probability).toBe(.73);
  });
  it('only includes not-started upcoming matches with a real prediction', () => {
    const fixtures = [fixture(1, 'FT'), fixture(2, '1H'), fixture(3, 'NS', '2026-12-05T09:00:00Z'), fixture(4), fixture(5), fixture(6, 'NS', 'invalid')];
    const predictions = new Map([1, 2, 3, 4, 6].map(id => [id, prediction(id, .9, id === 4 ? { after_kickoff: true } : {})]));
    expect(probabilityMatches(fixtures, predictions, 'over', 70, now)).toEqual([]);
  });
  it('rejects invalid thresholds and malformed probabilities', () => {
    const predictions = new Map([[1, prediction(1, NaN)], [2, prediction(2, 1.2)]]);
    for (const threshold of [NaN, 0, -1, 101]) expect(probabilityMatches([fixture(1)], predictions, 'over', threshold, now)).toEqual([]);
    expect(probabilityMatches([fixture(1), fixture(2)], predictions, 'over', 70, now)).toEqual([]);
  });
  it('supports BTTS and resolves equal probabilities by kick-off', () => {
    const predictions = new Map([prediction(1), prediction(2)].map(p => [p.fixture_id, p]));
    const rows = probabilityMatches([fixture(1), fixture(2, 'NS', '2026-12-05T12:00:00Z')], predictions, 'btts', 75, now);
    expect(rows.map(r => r.leg.fixture_id)).toEqual([2, 1]);
    expect(rows[0].leg.market_key).toBe('btts_yes');
  });
});
