import { describe, expect, it } from 'vitest';
import { headToHead } from './whyThisPick';

const m = (homeTeam: string, awayTeam: string, homeGoals: number, awayGoals: number) =>
  ({ date: '2026-01-01', competition: 'PL', homeTeam, awayTeam, homeGoals, awayGoals });

describe('headToHead', () => {
  it('counts from the home side, whoever hosted each meeting', () => {
    const r = headToHead([m('Arsenal', 'Chelsea', 2, 0), m('Chelsea', 'Arsenal', 1, 1), m('Chelsea', 'Arsenal', 2, 1)], 'Arsenal', 'Chelsea');
    expect(r).toEqual({ played: 3, homeWins: 1, draws: 1, awayWins: 1 });
  });
  it('ignores other fixtures and returns null with no meetings', () => {
    expect(headToHead([m('Arsenal', 'Spurs', 1, 0)], 'Arsenal', 'Chelsea')).toBeNull();
  });
});
