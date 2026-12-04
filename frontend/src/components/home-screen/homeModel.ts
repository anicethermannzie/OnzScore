import { addDays, format, parseISO } from 'date-fns';
import { compareByPriority, getLeaguePriority, LEAGUE_TIER, type LeagueTier } from '@/lib/leaguePriority';
import { isMatchFinished, isMatchInProgress } from '@/lib/utils';
import type { ApiFixture, FreePickResponse, Prediction } from '@/types';

export type HomeFilter = 'all' | 'live' | 'favorites' | 'vip';

// ── Day tabs ─────────────────────────────────────────────────────────────────

export interface DayTab {
  /** Yesterday plus today and the next six days. */
  offset: -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** yyyy-MM-dd, the format matchApi.byDate expects. */
  date: string;
  day: Date;
}

export function buildDayTabs(now: Date = new Date()): DayTab[] {
  return ([-1, 0, 1, 2, 3, 4, 5, 6] as const).map((offset) => {
    const day = addDays(now, offset);
    return { offset, date: format(day, 'yyyy-MM-dd'), day };
  });
}

// ── Probabilities ────────────────────────────────────────────────────────────

export interface Percentages { home: number; draw: number; away: number }

/** Predictions carry fractions (0.52); the screen shows whole percent. */
export function percentagesOf(prediction: Prediction): Percentages {
  return {
    home: Math.round(prediction.home_win * 100),
    draw: Math.round(prediction.draw * 100),
    away: Math.round(prediction.away_win * 100),
  };
}

// ── The six figures under a match ────────────────────────────────────────────

export type MarketKey = 'home' | 'draw' | 'away' | 'under' | 'over' | 'btts';

export interface MarketPill {
  key: MarketKey;
  /** Whole percent, or null when there is no figure to show. */
  value: number | null;
  /** Highlighted: the most likely result, and any goal figure the model is clear about. */
  strong: boolean;
  /** Reserved for VIP: a padlock that leads to the plans. */
  locked: boolean;
}

/** From this probability a goal figure is highlighted. Below it the model has no clear lean. */
export const STRONG_GOAL_FIGURE = 55;

/**
 * 1, draw, 2, under 2.5, over 2.5, both teams to score. Always model probabilities in percent,
 * never a price. The goal figures come with the prediction for VIP members only; for anyone else
 * they are locked. A VIP member whose prediction has no goal figures (published before kick-off,
 * before the figures existed) sees a dash, not a padlock.
 */
export function marketPills(prediction: Prediction, vip: boolean): MarketPill[] {
  const p = percentagesOf(prediction);
  const top = Math.max(p.home, p.draw, p.away);
  const topKey: MarketKey = p.home === top ? 'home' : p.away === top ? 'away' : 'draw';
  const goals = prediction.goals ?? null;
  const pct = (fraction: number) => Math.round(fraction * 100);
  const goal = (key: MarketKey, fraction: number | undefined): MarketPill => {
    const value = fraction === undefined ? null : pct(fraction);
    return { key, value, strong: value !== null && value >= STRONG_GOAL_FIGURE, locked: value === null && !vip };
  };
  return [
    ...(['home', 'draw', 'away'] as const).map((key) => ({ key, value: p[key], strong: key === topKey, locked: false })),
    goal('under', goals?.under_2_5),
    goal('over', goals?.over_2_5),
    goal('btts', goals?.btts_yes),
  ];
}

// ── Search ───────────────────────────────────────────────────────────────────

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Matches of the day whose home team, away team or competition contains the query (accents ignored). */
export function searchFixtures(fixtures: ApiFixture[], query: string): ApiFixture[] {
  const q = fold(query);
  if (!q) return fixtures;
  return fixtures.filter((f) => [f.teams.home.name, f.teams.away.name, f.league.name].some((name) => fold(name).includes(q)));
}

const topOf = (p: Prediction) => Math.max(p.home_win, p.draw, p.away_win);

// ── Match to watch ───────────────────────────────────────────────────────────

export interface HeroPick {
  fixture: ApiFixture;
  /** Null when the model has no prediction for it: the hero then shows no figures. */
  prediction: Prediction | null;
}

/**
 * The match to watch, in this order:
 *  1. today's free pick (the existing "match of the day" logic, GET /predictions/free-pick/today),
 *     when that fixture is in the day's list;
 *  2. otherwise the highest top probability of the day among the leading leagues
 *     (favourites, then the popular leagues and flagship tournaments), matches not yet finished.
 * Nothing when neither exists: a day without predictions has no hero.
 */
export function pickHero(
  fixtures: ApiFixture[],
  predictions: Map<number, Prediction>,
  freePick: FreePickResponse | null,
  favoriteIds: readonly number[] = [],
): HeroPick | null {
  const freeId = freePick?.pick?.fixture_id;
  if (freeId !== undefined) {
    const fixture = fixtures.find((f) => f.fixture.id === freeId);
    if (fixture) return { fixture, prediction: predictions.get(freeId) ?? freePick?.prediction ?? null };
  }

  let best: HeroPick | null = null;
  let bestTop = -1;
  for (const fixture of fixtures) {
    const prediction = predictions.get(fixture.fixture.id);
    if (!prediction || isMatchFinished(fixture.fixture.status.short)) continue;
    if (getLeaguePriority(fixture.league.id, favoriteIds) > LEAGUE_TIER.POPULAR) continue;
    const top = topOf(prediction);
    const earlier = best !== null && top === bestTop && fixture.fixture.date < best.fixture.fixture.date;
    if (top > bestTop || earlier) { best = { fixture, prediction }; bestTop = top; }
  }
  return best;
}

// ── Filters ──────────────────────────────────────────────────────────────────

/**
 * all: everything. live: in progress. favorites: the user's starred leagues.
 * vip: the matches the model has analysed (the analysis is what VIP unlocks in depth).
 */
export function filterFixtures(
  fixtures: ApiFixture[],
  filter: HomeFilter,
  predictions: Map<number, Prediction>,
  favoriteIds: ReadonlySet<number>,
): ApiFixture[] {
  switch (filter) {
    case 'live': return fixtures.filter((f) => isMatchInProgress(f.fixture.status.short));
    case 'favorites': return fixtures.filter((f) => favoriteIds.has(f.league.id));
    case 'vip': return fixtures.filter((f) => predictions.has(f.fixture.id));
    default: return fixtures;
  }
}

// ── Groups ───────────────────────────────────────────────────────────────────

export interface CompetitionGroup {
  leagueId: number;
  name: string;
  country: string;
  flag: string | null;
  tier: LeagueTier;
  hasLive: boolean;
  fixtures: ApiFixture[];
}

/** One group per competition: starred first, then the existing tier order, kick-off order inside. */
export function groupByCompetition(fixtures: ApiFixture[], favoriteIds: readonly number[] = []): CompetitionGroup[] {
  const groups = new Map<number, CompetitionGroup>();
  for (const fixture of fixtures) {
    const { league } = fixture;
    let group = groups.get(league.id);
    if (!group) {
      group = {
        leagueId: league.id,
        name: league.name,
        country: league.country,
        flag: (league as { flag?: string | null }).flag ?? null,
        tier: getLeaguePriority(league.id, favoriteIds),
        hasLive: false,
        fixtures: [],
      };
      groups.set(league.id, group);
    }
    group.fixtures.push(fixture);
    if (isMatchInProgress(fixture.fixture.status.short)) group.hasLive = true;
  }
  const list = Array.from(groups.values());
  for (const group of list) group.fixtures.sort((a, b) => a.fixture.date.localeCompare(b.fixture.date));
  return list.sort(compareByPriority);
}

// ── Hero caption ─────────────────────────────────────────────────────────────

export type KickoffCaption =
  | { kind: 'live' }
  | { kind: 'finished' }
  | { kind: 'tonight' }
  | { kind: 'today' }
  | { kind: 'date'; date: Date };

/** What the centre disc says under the time: live, finished, tonight (from 18:00), today, or the date. */
export function kickoffCaption(fixture: ApiFixture, now: Date = new Date()): KickoffCaption {
  const status = fixture.fixture.status.short;
  if (isMatchInProgress(status)) return { kind: 'live' };
  if (isMatchFinished(status)) return { kind: 'finished' };
  const kickoff = parseISO(fixture.fixture.date);
  if (format(kickoff, 'yyyy-MM-dd') !== format(now, 'yyyy-MM-dd')) return { kind: 'date', date: kickoff };
  return kickoff.getHours() >= 18 ? { kind: 'tonight' } : { kind: 'today' };
}

/** Normalises the two shapes matchApi.byDate answers with (flat list, or club + international). */
export function fixturesFromResponse(data: unknown): ApiFixture[] {
  const d = data as { response?: unknown; club?: unknown; international?: unknown } | null | undefined;
  if (!d) return [];
  if (Array.isArray(d.response)) return d.response as ApiFixture[];
  return [
    ...(Array.isArray(d.club) ? (d.club as ApiFixture[]) : []),
    ...(Array.isArray(d.international) ? (d.international as ApiFixture[]) : []),
  ];
}

export function predictionsFromResponse(data: unknown): Prediction[] {
  if (Array.isArray(data)) return data as Prediction[];
  const inner = (data as { data?: unknown } | null | undefined)?.data;
  return Array.isArray(inner) ? (inner as Prediction[]) : [];
}
