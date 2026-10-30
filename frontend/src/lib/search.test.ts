import { describe, expect, it } from 'vitest';
import { isSearchable, normalize, score, searchCompetitions, todayState } from './search';

describe('search helpers', () => {
  it('ignores case, accents and punctuation', () => {
    expect(normalize('Atlético-Madrid')).toBe('atletico madrid');
  });

  it('matches first letters, filler words and one typo', () => {
    expect(score('ju', 'Juventus')).toBeGreaterThan(0);
    expect(score('Real de Madrid', 'Real Madrid')).toBeGreaterThan(0);
    expect(score('juventsu', 'Juventus')).toBeGreaterThan(0);
    expect(score('zzzz', 'Juventus')).toBe(0);
  });

  it('needs at least 2 letters', () => {
    expect(isSearchable('é')).toBe(false);
    expect(isSearchable('ju')).toBe(true);
  });

  it('tells live, finished, called-off and upcoming matches apart', () => {
    expect(todayState('2H')).toBe('live');
    expect(todayState('HT')).toBe('live');
    expect(todayState('FT')).toBe('finished');
    expect(todayState('PEN')).toBe('finished');
    expect(todayState('PST')).toBe('off');
    expect(todayState('NS')).toBe('upcoming');
  });

  it('finds competitions by name or by country in English or French', () => {
    expect(searchCompetitions('turquie').map((c) => c.id)).toContain(203);
    expect(searchCompetitions('turkey').map((c) => c.id)).toContain(203);
    expect(searchCompetitions('autriche').map((c) => c.id)).toContain(218);
    expect(searchCompetitions('serie a').map((c) => c.id)[0]).toBe(135);
    expect(searchCompetitions('premier').map((c) => c.id)).toContain(39);
  });
});
