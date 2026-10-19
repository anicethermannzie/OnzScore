import { describe, expect, it } from 'vitest';
import { roundLabel, zoneOf } from './competitions';

describe('zoneOf', () => {
  it('reads Champions League league-phase zones', () => {
    expect(zoneOf('Promotion - Champions League (Round of 16)', 2)).toBe('top');
    expect(zoneOf('Promotion - Champions League (Play Offs: 1/16-finals)', 2)).toBe('playoff');
    expect(zoneOf(null, 2)).toBeNull();
  });
  it('reads domestic zones', () => {
    expect(zoneOf('Promotion - Champions League (League phase: )', 39)).toBe('top');
    expect(zoneOf('Promotion - Europa League (League phase: )', 39)).toBe('europe');
    expect(zoneOf('Promotion - Conference League (Qualification: )', 39)).toBe('conference');
    expect(zoneOf('Relegation - Championship', 39)).toBe('relegation');
  });
});

describe('roundLabel', () => {
  it('maps known rounds and keeps unknown ones', () => {
    expect(roundLabel('Knockout Round Play-offs')).toBe('Knockout play-offs');
    expect(roundLabel('Final')).toBe('Final');
    expect(roundLabel('Round 3')).toBe('Round 3');
  });
});
