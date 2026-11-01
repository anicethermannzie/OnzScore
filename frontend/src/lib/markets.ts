import type { MarketCategory, PredictionMarkets } from '@/types';

/**
 * Builds the betting-market grid from prediction-service output.
 *
 * This replaces `generateMarketsForMatch` in the old lib/mockData.ts, which
 * seeded prices from `Math.sin(fixtureId)` and only overwrote them where the API
 * happened to supply a probability. Markets the API never returns — the
 * btts/total-goals combinations, 2nd-half result, "pre-built SGPs" — kept the
 * invented numbers all the way to the bet slip. Users could stake real money on
 * a sine wave.
 *
 * The rule here: **every price traces back to a probability the model produced.**
 * A market with no probability is not rendered. Fewer markets is the correct
 * outcome; an invented one is not.
 *
 * The prices are model-implied, not bookmaker quotes: probability is converted
 * with a fixed margin so the figures are comparable to a book's. They are an
 * estimate of fair value, which is what the product is selling.
 */

export interface MarketOption {
  name: string;
  /**
   * Grading key understood by prediction-service (ticket_record.evaluate_leg),
   * e.g. "home_win", "over_2_5". Absent for markets that cannot be checked
   * from the final score (corners, comebacks, leads).
   */
  key?: string;
  /** The model's own probability for this option (0-1), before any margin. */
  probability: number;
  odds: string;          // American format, for display
  decimalOdds: number;   // Decimal, used for payout maths
}

export interface Market {
  id: string;
  name: string;
  category: MarketCategory;
  sgpBadge: boolean;
  options: MarketOption[];
}

/** Margin applied when turning a model probability into a displayed price. */
const MODEL_MARGIN = 0.05;

/** Longest price shown; beyond this the estimate is not meaningful. */
const MAX_ODDS = 99.0;

/** The model's price for a probability, with the same margin as every model price in the app. */
export function toDecimal(probability: number | undefined | null): number | null {
  if (probability === undefined || probability === null) return null;
  if (!Number.isFinite(probability) || probability <= 0) return null;

  const margined = probability * (1 - MODEL_MARGIN);
  if (margined <= 0) return null;

  const decimal = Number((1 / margined).toFixed(2));
  if (decimal <= 1) return null;
  return Math.min(decimal, MAX_ODDS);
}

/** Exported for LiveOddsBar.tsx, which formats a decimal odds value the same way. */
export function toAmerican(decimal: number): string {
  return decimal >= 2
    ? `+${Math.round((decimal - 1) * 100)}`
    : `${Math.round(-100 / (decimal - 1))}`;
}

/** Build one option, or null when the probability behind it is missing. */
function option(name: string, probability: number | undefined | null, key?: string): MarketOption | null {
  const decimal = toDecimal(probability);
  if (decimal === null) return null;
  return { name, probability: probability as number, odds: toAmerican(decimal), decimalOdds: decimal, ...(key ? { key } : {}) };
}

/**
 * Options of a market that exclude each other. Picking the favourite only
 * makes sense inside such a group: "Over 2.5" competes with "Under 2.5", not
 * with "Over 1.5".
 */
export function optionGroup(marketId: string, o: Pick<MarketOption, 'key' | 'name'>): string {
  const k = o.key ?? '';
  let m = k.match(/^(?:btts_(?:yes|no)_)?(over|under)_(\d)_5$/);
  if (m) return `${k.startsWith('btts_') ? 'bttsou' : 'ou'}_${m[2]}`;
  m = k.match(/^(home|away)_(?:over|under)_(\d)_5$/);
  if (m) return `${m[1]}_${m[2]}`;
  m = k.match(/^(?:home_minus|tie_minus|away_plus)_(\d)$/);
  if (m) return `hc_${m[1]}`;
  m = k.match(/^(home|away)_clean_sheet(?:_no)?$/);
  if (m) return `cs_${m[1]}`;
  if (marketId === 'total_corners') {
    const c = o.name.match(/(\d+\.5)/);
    if (c) return `corners_${c[1]}`;
  }
  return marketId;
}

/** Names of the model's favourite option in each exclusive group of a market. */
export function modelPicks(market: Market): Set<string> {
  const best = new Map<string, MarketOption>();
  for (const o of market.options) {
    const g = optionGroup(market.id, o);
    const cur = best.get(g);
    if (!cur || o.probability > cur.probability) best.set(g, o);
  }
  return new Set(Array.from(best.values()).map((o) => o.name));
}

/** The single most likely option of a market: its headline "model view". */
export function mostLikely(market: Market): MarketOption {
  return market.options.reduce((a, b) => (b.probability > a.probability ? b : a));
}

/** What the coupon advisor needs to know about a clicked option. */
export interface SelectionInsight {
  marketKey?: string;
  probability?: number;
  /** The model's favourite in the same exclusive group, when it is another option. */
  better?: { name: string; odds: number; probability: number; key?: string };
}

export function selectionInsight(markets: Market[], marketName: string, selectionName: string): SelectionInsight {
  const market = markets.find((m) => m.name === marketName);
  const option = market?.options.find((o) => o.name === selectionName);
  if (!market || !option) return {};
  const group = optionGroup(market.id, option);
  const fav = market.options
    .filter((o) => optionGroup(market.id, o) === group)
    .reduce((a, b) => (b.probability > a.probability ? b : a));
  return {
    marketKey: option.key,
    probability: option.probability,
    ...(fav.name !== option.name
      ? { better: { name: fav.name, odds: fav.decimalOdds, probability: fav.probability, ...(fav.key ? { key: fav.key } : {}) } }
      : {}),
  };
}

/** Grading key of the option the user clicked, looked up by display names. */
export function marketKeyFor(markets: Market[], marketName: string, selectionName: string): string | undefined {
  return markets.find((m) => m.name === marketName)?.options.find((o) => o.name === selectionName)?.key;
}

/**
 * Assemble a market from its options, dropping any that lack data.
 * Returns null if nothing priceable is left — the market is then not displayed.
 */
function market(
  id: string,
  name: string,
  category: MarketCategory,
  sgpBadge: boolean,
  options: (MarketOption | null)[],
): Market | null {
  const priced = options.filter((o): o is MarketOption => o !== null);
  if (priced.length === 0) return null;
  return { id, name, category, sgpBadge, options: priced };
}

/**
 * Convert prediction-service markets into the display model.
 *
 * @param markets  `prediction.markets` — undefined when the prediction failed to
 *                 load or when the caller's plan does not include markets.
 * @returns        Only the markets backed by real probabilities. Possibly empty.
 */
export function buildMarkets(
  markets: PredictionMarkets | undefined,
  homeTeam: string,
  awayTeam: string,
): Market[] {
  if (!markets) return [];

  const built: (Market | null)[] = [];

  // ── Match result ──────────────────────────────────────────────────────────
  const oneXTwo = markets['1x2'];
  if (oneXTwo) {
    built.push(market('match_result_1x2', 'Match Result (1X2)', 'SGP', true, [
      option(homeTeam, oneXTwo.home_win, 'home_win'),
      option('Draw', oneXTwo.draw, 'draw'),
      option(awayTeam, oneXTwo.away_win, 'away_win'),
    ]));
  }

  // ── Halftime ──────────────────────────────────────────────────────────────
  const ht = markets.halftime_result;
  if (ht) {
    built.push(market('match_result_1st_half', '1st Half Result', 'Halftime', true, [
      option(homeTeam, ht.home_win_ht, 'home_win_ht'),
      option('Draw', ht.draw_ht, 'draw_ht'),
      option(awayTeam, ht.away_win_ht, 'away_win_ht'),
    ]));
  }

  // NOTE: there is deliberately no 'match_result_2nd_half'. The algorithm does
  // not model second-half-only results; the old code faked it by multiplying the
  // full-time price by 1.4.

  const htft = markets.halftime_fulltime;
  if (htft) {
    built.push(market('halftime_fulltime', 'Halftime / Fulltime', 'Halftime', false, [
      option(`${homeTeam} / ${homeTeam}`, htft.home_home, 'htft_home_home'),
      option(`Draw / ${homeTeam}`, htft.draw_home, 'htft_draw_home'),
      option(`${awayTeam} / ${homeTeam}`, htft.away_home, 'htft_away_home'),
      option(`${homeTeam} / Draw`, htft.home_draw, 'htft_home_draw'),
      option('Draw / Draw', htft.draw_draw, 'htft_draw_draw'),
      option(`${awayTeam} / Draw`, htft.away_draw, 'htft_away_draw'),
      option(`${homeTeam} / ${awayTeam}`, htft.home_away, 'htft_home_away'),
      option(`Draw / ${awayTeam}`, htft.draw_away, 'htft_draw_away'),
      option(`${awayTeam} / ${awayTeam}`, htft.away_away, 'htft_away_away'),
    ]));
  }

  const wbh = markets.win_both_halves;
  if (wbh) {
    built.push(market('win_both_halves', 'To Win Both Halves', 'SGP', true, [
      option(homeTeam, wbh.home_win_both, 'home_win_both'),
      option(awayTeam, wbh.away_win_both, 'away_win_both'),
    ]));
  }

  const weh = markets.win_either_half;
  if (weh) {
    built.push(market('win_either_half', 'To Win Either Half', 'All', false, [
      option(homeTeam, weh.home_win_either, 'home_win_either'),
      option(awayTeam, weh.away_win_either, 'away_win_either'),
    ]));
  }

  // ── Double chance ─────────────────────────────────────────────────────────
  const dc = markets.double_chance;
  if (dc) {
    built.push(market('double_chance', 'Double Chance', 'SGP', true, [
      option(`${homeTeam} or Draw (1X)`, dc.dc_1x, 'dc_1x'),
      option(`${homeTeam} or ${awayTeam} (12)`, dc.dc_12, 'dc_12'),
      option(`Draw or ${awayTeam} (X2)`, dc.dc_x2, 'dc_x2'),
    ]));
  }

  // ── Both teams to score ───────────────────────────────────────────────────
  const btts = markets.btts;
  if (btts) {
    built.push(market('both_teams_to_score', 'Both Teams to Score', 'SGP', true, [
      option('Yes', btts.btts_yes, 'btts_yes'),
      option('No', btts.btts_no, 'btts_no'),
    ]));
  }

  const bttsResult = markets.btts_result;
  if (bttsResult) {
    built.push(market('match_result_btts', 'Match Result and Both Teams to Score', 'SGP', true, [
      option(`${homeTeam} & Yes`, bttsResult.btts_yes_home, 'btts_yes_home'),
      option(`${homeTeam} & No`, bttsResult.btts_no_home, 'btts_no_home'),
      option('Draw & Yes', bttsResult.btts_yes_draw, 'btts_yes_draw'),
      option('Draw & No', bttsResult.btts_no_draw, 'btts_no_draw'),
      option(`${awayTeam} & Yes`, bttsResult.btts_yes_away, 'btts_yes_away'),
      option(`${awayTeam} & No`, bttsResult.btts_no_away, 'btts_no_away'),
    ]));
  }

  // BTTS + total goals combinations, one market per line.
  const bttsTotals = markets.btts_total_goals;
  if (bttsTotals) {
    for (const line of ['2_5', '3_5', '4_5', '5_5']) {
      const label = line.replace('_', '.');
      built.push(market(`btts_total_${line}`, `BTTS & Total Goals ${label}`, 'SGP', true, [
        option(`Yes & Over ${label}`, bttsTotals[`btts_yes_over_${line}`], `btts_yes_over_${line}`),
        option(`Yes & Under ${label}`, bttsTotals[`btts_yes_under_${line}`], `btts_yes_under_${line}`),
        option(`No & Over ${label}`, bttsTotals[`btts_no_over_${line}`], `btts_no_over_${line}`),
        option(`No & Under ${label}`, bttsTotals[`btts_no_under_${line}`], `btts_no_under_${line}`),
      ]));
    }
  }

  // ── Totals ────────────────────────────────────────────────────────────────
  const ou = markets.over_under;
  if (ou) {
    built.push(market('total_goals_match', 'Total Goals', 'Totals', false, [
      option('Over 1.5', ou.over_1_5, 'over_1_5'),
      option('Under 1.5', ou.under_1_5, 'under_1_5'),
      option('Over 2.5', ou.over_2_5, 'over_2_5'),
      option('Under 2.5', ou.under_2_5, 'under_2_5'),
      option('Over 3.5', ou.over_3_5, 'over_3_5'),
      option('Under 3.5', ou.under_3_5, 'under_3_5'),
    ]));
  }

  const ttg = markets.team_total_goals;
  if (ttg) {
    built.push(market('total_goals_home', `${homeTeam} Total Goals`, 'Totals', false, [
      option('Over 0.5', ttg.home_over_0_5, 'home_over_0_5'),
      option('Under 0.5', ttg.home_under_0_5, 'home_under_0_5'),
      option('Over 1.5', ttg.home_over_1_5, 'home_over_1_5'),
      option('Under 1.5', ttg.home_under_1_5, 'home_under_1_5'),
      option('Over 2.5', ttg.home_over_2_5, 'home_over_2_5'),
      option('Under 2.5', ttg.home_under_2_5, 'home_under_2_5'),
    ]));

    built.push(market('total_goals_away', `${awayTeam} Total Goals`, 'Totals', false, [
      option('Over 0.5', ttg.away_over_0_5, 'away_over_0_5'),
      option('Under 0.5', ttg.away_under_0_5, 'away_under_0_5'),
      option('Over 1.5', ttg.away_over_1_5, 'away_over_1_5'),
      option('Under 1.5', ttg.away_under_1_5, 'away_under_1_5'),
      option('Over 2.5', ttg.away_over_2_5, 'away_over_2_5'),
      option('Under 2.5', ttg.away_under_2_5, 'away_under_2_5'),
    ]));
  }

  // ── Corners ───────────────────────────────────────────────────────────────
  const corners = markets.corners;
  if (corners) {
    built.push(market('total_corners', 'Total Corners', 'Corners', false, [
      option('Over 8.5', corners.over_8_5),
      option('Under 8.5', corners.under_8_5),
      option('Over 9.5', corners.over_9_5),
      option('Under 9.5', corners.under_9_5),
      option('Over 10.5', corners.over_10_5),
      option('Under 10.5', corners.under_10_5),
    ]));
  }

  // ── Spreads ───────────────────────────────────────────────────────────────
  const handicap = markets.handicap;
  if (handicap) {
    built.push(market('spreads', 'Spreads (Handicap)', 'Spreads', false, [
      option(`${homeTeam} (-1)`, handicap.home_minus_1, 'home_minus_1'),
      option('Draw (-1)', handicap.tie_minus_1, 'tie_minus_1'),
      option(`${awayTeam} (+1)`, handicap.away_plus_1, 'away_plus_1'),
      option(`${homeTeam} (-2)`, handicap.home_minus_2, 'home_minus_2'),
      option('Draw (-2)', handicap.tie_minus_2, 'tie_minus_2'),
      option(`${awayTeam} (+2)`, handicap.away_plus_2, 'away_plus_2'),
      option(`${homeTeam} (-3)`, handicap.home_minus_3, 'home_minus_3'),
      option('Draw (-3)', handicap.tie_minus_3, 'tie_minus_3'),
      option(`${awayTeam} (+3)`, handicap.away_plus_3, 'away_plus_3'),
    ]));
  }

  const dnb = markets.draw_no_bet;
  if (dnb) {
    built.push(market('draw_no_bet', 'Draw No Bet', 'All', false, [
      option(homeTeam, dnb.home_dnb, 'home_dnb'),
      option(awayTeam, dnb.away_dnb, 'away_dnb'),
    ]));
  }

  // ── Correct score ─────────────────────────────────────────────────────────
  const correctScore = markets.correct_score;
  if (correctScore) {
    built.push(market(
      'correct_score',
      'Correct Score',
      'Correct Score',
      false,
      Object.entries(correctScore)
        .sort(([, a], [, b]) => b - a)
        .map(([score, probability]) => option(score.replace('_', '-'), probability, /^\d+_\d+$/.test(score) ? `correct_score_${score}` : undefined)),
    ));
  }

  // ── Clean sheet ───────────────────────────────────────────────────────────
  const cs = markets.clean_sheet;
  if (cs) {
    built.push(market('clean_sheet', 'Clean Sheet', 'All', false, [
      option(`${homeTeam} Yes`, cs.home_clean_sheet, 'home_clean_sheet'),
      option(`${homeTeam} No`, 1 - cs.home_clean_sheet, 'home_clean_sheet_no'),
      option(`${awayTeam} Yes`, cs.away_clean_sheet, 'away_clean_sheet'),
      option(`${awayTeam} No`, 1 - cs.away_clean_sheet, 'away_clean_sheet_no'),
    ]));
  }

  // ── Comebacks & leads ─────────────────────────────────────────────────────
  const wfb = markets.win_from_behind;
  if (wfb) {
    built.push(market('win_from_behind', 'To Win From Behind', 'All', false, [
      option(homeTeam, wfb.home_comeback),
      option(awayTeam, wfb.away_comeback),
      option('Either team', wfb.any_comeback),
    ]));
  }

  const laa = markets.lead_at_anytime;
  if (laa) {
    built.push(market('lead_at_anytime', 'To Lead At Any Time', 'All', false, [
      option(homeTeam, laa.home_lead_anytime),
      option(awayTeam, laa.away_lead_anytime),
    ]));
  }

  return built.filter((m): m is Market => m !== null);
}
