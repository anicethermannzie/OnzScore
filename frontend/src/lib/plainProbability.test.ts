import { describe, expect, it } from 'vitest';
import { simpleFraction, winLose } from './plainProbability';

describe('simpleFraction', () => {
  it('turns common probabilities into simple fractions', () => {
    expect(simpleFraction(0.5)).toEqual({ a: 1, b: 2 });
    expect(simpleFraction(0.66)).toEqual({ a: 2, b: 3 });
    expect(simpleFraction(0.343)).toEqual({ a: 1, b: 3 });   // three 70 % legs
    expect(simpleFraction(0.75)).toEqual({ a: 3, b: 4 });
    expect(simpleFraction(0.8)).toEqual({ a: 4, b: 5 });
    expect(simpleFraction(0.7)).toEqual({ a: 7, b: 10 });
  });

  it('reads rare and near-certain events sensibly', () => {
    expect(simpleFraction(0.083)).toEqual({ a: 1, b: 12 });
    expect(simpleFraction(0.97)).toEqual({ a: 19, b: 20 });
  });

  it('gives the losing side too', () => {
    expect(winLose(0.66)).toEqual({ win: { a: 2, b: 3 }, lose: { a: 1, b: 3 } });
  });
});
