import type { ApiFixture, Prediction, UserCouponLegInput } from '@/types';
import { toDecimal } from '@/lib/markets';

export type ProbabilityMarket = 'over' | 'btts' | 'win';
export interface ProbabilityMatch {
  fixture: ApiFixture;
  probability: number;
  leg: UserCouponLegInput;
}

/** Only probabilities actually supplied by the server; no missing-market inference. */
export function probabilityMatches(fixtures: ApiFixture[], predictions: Map<number, Prediction>,
  market: ProbabilityMarket, minimum: number, now = Date.now()): ProbabilityMatch[] {
  if (!Number.isFinite(minimum) || minimum < 1 || minimum > 100) return [];
  const rows: ProbabilityMatch[] = [];
  for (const fixture of fixtures) {
    if (!['NS', 'TBD'].includes(fixture.fixture.status.short) || Date.parse(fixture.fixture.date) <= now ||
      !Number.isFinite(Date.parse(fixture.fixture.date))) continue;
    const prediction = predictions.get(fixture.fixture.id);
    if (!prediction || prediction.after_kickoff) continue;
    const home = prediction.home_win >= prediction.away_win;
    const probability = market === 'over' ? prediction.goals?.over_2_5
      : market === 'btts' ? prediction.goals?.btts_yes : home ? prediction.home_win : prediction.away_win;
    if (probability == null || !Number.isFinite(probability) || probability < minimum / 100 || probability > 1) continue;
    const odds = toDecimal(probability);
    if (odds === null) continue;
    rows.push({ fixture, probability, leg: {
      fixture_id: fixture.fixture.id,
      match: `${fixture.teams.home.name} – ${fixture.teams.away.name}`,
      market: market === 'over' ? 'Total Goals' : market === 'btts' ? 'Both Teams to Score' : 'Match Result (1X2)',
      market_key: market === 'over' ? 'over_2_5' : market === 'btts' ? 'btts_yes' : home ? 'home_win' : 'away_win',
      selection: market === 'over' ? 'Over 2.5' : market === 'btts' ? 'Yes' : home ? fixture.teams.home.name : fixture.teams.away.name,
      odds,
    } });
  }
  return rows.sort((a, b) => b.probability - a.probability ||
    Date.parse(a.fixture.fixture.date) - Date.parse(b.fixture.fixture.date) || a.leg.fixture_id - b.leg.fixture_id);
}
