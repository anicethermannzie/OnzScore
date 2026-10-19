import { POPULAR_LEAGUES } from '@/types';
import { ALL_COMPETITIONS } from '@/lib/competitions';
import { tk } from '@/i18n/translate';

/**
 * How competitions are ordered on the matches page, 1 = shown first.
 *
 *   1 FAVORITE  the leagues the user starred
 *   2 POPULAR   the leagues in POPULAR_LEAGUES, plus the flagship international tournaments
 *   3 EUROPE    the other European club and national-team competitions
 *   4 OTHER     every other competition the backend serves (competitions.ts)
 *   5 REST      anything else; collapsed behind "Show more leagues" on the matches page
 *
 * The flagship tournaments (World Cup, Euro, Africa Cup of Nations, Copa America) sit in
 * POPULAR because they are rarely on at the same time as one another, and burying a
 * World Cup match under a domestic league would be the wrong default.
 */
export const LEAGUE_TIER = { FAVORITE: 1, POPULAR: 2, EUROPE: 3, OTHER: 4, REST: 5 } as const;
export type LeagueTier = (typeof LEAGUE_TIER)[keyof typeof LEAGUE_TIER];

const FLAGSHIP_TOURNAMENTS = [1, 4, 6, 9];
const EUROPE = [3, 94, 88, 5, 32];

const POPULAR_IDS = new Set<number>([...POPULAR_LEAGUES.map((league) => league.id), ...FLAGSHIP_TOURNAMENTS]);
const EUROPE_IDS = new Set<number>(EUROPE);
const KNOWN_IDS = new Set<number>(ALL_COMPETITIONS.map((competition) => competition.id));

/** Lowest tier wins: a starred league is tier 1 even when it is also a popular one. */
export function getLeaguePriority(leagueId: number, favoriteIds: readonly number[] = []): LeagueTier {
  if (favoriteIds.includes(leagueId)) return LEAGUE_TIER.FAVORITE;
  if (POPULAR_IDS.has(leagueId)) return LEAGUE_TIER.POPULAR;
  if (EUROPE_IDS.has(leagueId)) return LEAGUE_TIER.EUROPE;
  if (KNOWN_IDS.has(leagueId)) return LEAGUE_TIER.OTHER;
  return LEAGUE_TIER.REST;
}

/** English heading for a tier; pass it through t() where it is rendered. */
export function tierHeading(tier: LeagueTier): string {
  switch (tier) {
    case LEAGUE_TIER.FAVORITE: return tk('Your favorites');
    case LEAGUE_TIER.POPULAR: return tk('Popular');
    case LEAGUE_TIER.EUROPE: return tk('Europe');
    case LEAGUE_TIER.OTHER: return tk('Other competitions');
    default: return tk('More leagues');
  }
}

export interface PrioritizedGroup { tier: LeagueTier; hasLive: boolean; name: string }

/** Tier first, then groups with a live match, then alphabetical. */
export function compareByPriority(a: PrioritizedGroup, b: PrioritizedGroup): number {
  if (a.tier !== b.tier) return a.tier - b.tier;
  if (a.hasLive !== b.hasLive) return a.hasLive ? -1 : 1;
  return a.name.localeCompare(b.name);
}
