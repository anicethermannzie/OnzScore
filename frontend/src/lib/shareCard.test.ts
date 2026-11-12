import { describe, expect, it } from 'vitest';
import { buildShareCard, clampName, fairOdds, initials, isTodayUtc, kickoffLabel, roundPercents, type ShareCardPrediction } from './shareCard';

const base: ShareCardPrediction = {
  fixture_id: 1, home_team: 'ASEC Mimosas', away_team: 'Africa Sports',
  home_win: 0.524, draw: 0.263, away_win: 0.213,
  home_market_odds: 1.95, draw_market_odds: 3.3, away_market_odds: 4.1,
  prediction: 'HOME_WIN', confidence: 'high',
};

describe('share card', () => {
  it('rounds percentages to exactly 100', () => {
    expect(roundPercents([0.333, 0.333, 0.334])).toEqual([33, 33, 34]);
    expect(roundPercents([0.524, 0.263, 0.213]).reduce((a, b) => a + b)).toBe(100);
    expect(roundPercents([0, 0, 0])).toEqual([0, 0, 0]);
  });

  it('draws monograms from names, skipping club prefixes', () => {
    expect(initials('ASEC Mimosas')).toBe('AM');
    expect(initials('FC Barcelona')).toBe('BA');
    expect(initials('Beşiktaş')).toBe('BE');
    expect(initials('Real Madrid')).toBe('MA');
  });

  it('keeps names short and prices honest', () => {
    expect(clampName('A'.repeat(40))).toHaveLength(24);
    expect(fairOdds(0.5)).toBe('2.00');
    expect(fairOdds(0)).toBe('—');
    expect(kickoffLabel('2026-10-31T20:00:00+00:00')).toBe('20:00 GMT');
    expect(kickoffLabel('nope')).toBeNull();
  });

  it('knows which fixtures are today (UTC)', () => {
    const now = new Date('2026-10-31T23:30:00Z');
    expect(isTodayUtc('2026-10-31T20:00:00+00:00', now)).toBe(true);
    expect(isTodayUtc('2026-11-01T20:00:00+00:00', now)).toBe(false);
  });

  it('highlights the model pick and its prices', () => {
    const m = buildShareCard(base, { league: 'Ligue 1', kickoff: '2026-10-31T20:00:00Z' }, 'fr');
    expect(m.leanValue).toBe('ASEC Mimosas');
    expect(m.columns.filter((c) => c.picked).map((c) => c.code)).toEqual(['1']);
    expect(m.modelOdds).toBe('1.91');
    expect(m.marketOdds).toBe('1.95');
    expect(m.context).toBe('Ligue 1  ·  20:00 GMT');
    expect(m.disclaimer).toMatch(/18\+/);
  });

  it('hides the market price when the bookmaker did not quote all outcomes', () => {
    const m = buildShareCard({ ...base, draw_market_odds: null, prediction: 'DRAW' }, {}, 'en');
    expect(m.leanValue).toBe('A draw');
    expect(m.marketOdds).toBeNull();
    expect(m.context).toBe('');
  });

  it('never uses wagering words', () => {
    for (const lang of ['fr', 'en'] as const) {
      const card = buildShareCard(base, {}, lang);
      const text = [card.eyebrow, card.leanLabel, card.probabilitiesTitle, card.modelOddsLabel, card.marketOddsLabel, card.confidence, card.cta, ...card.columns.map((c) => c.label)].join(' ').toLowerCase();
      expect(text).not.toMatch(/pari|gagn|garanti|bet|sure|win\b/);
      expect(card.disclaimer.toLowerCase()).toMatch(/aucun résultat n'est garanti|no outcome is guaranteed/);
    }
  });
});
