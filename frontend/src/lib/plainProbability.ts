/**
 * Probabilities in words a beginner reads at a glance: "about 2 times out of
 * 3" rather than "66.4 %". A 65 % pick still loses one time in three, and
 * three 70 % picks together win about one time in three: saying so is the
 * point.
 */

export interface Fraction { a: number; b: number }

const DENOMINATORS = [2, 3, 4, 5, 10];

/** The simple fraction closest to p (ties go to the smaller denominator). */
export function simpleFraction(p: number): Fraction {
  const x = Math.min(Math.max(p, 0), 1);
  // Rare events read better as "1 chance in N".
  if (x < 0.18 && x > 0) return { a: 1, b: Math.max(6, Math.round(1 / x)) };
  if (x >= 0.95) return { a: 19, b: 20 };
  let best: Fraction = { a: 1, b: 2 };
  let bestErr = Infinity;
  for (const b of DENOMINATORS) {
    for (let a = 1; a < b; a++) {
      const err = Math.abs(a / b - x);
      if (err < bestErr - 0.015) { best = { a, b }; bestErr = err; }
    }
  }
  return best;
}

/** For a single pick: how often it should win, and lose. */
export function winLose(p: number): { win: Fraction; lose: Fraction } {
  const win = simpleFraction(p);
  return { win, lose: { a: win.b - win.a, b: win.b } };
}
