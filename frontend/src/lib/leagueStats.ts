import type { FormResult } from '@/components/brand';

/** Shapes returned by match-service GET /leagues/:id/stats and /teams/:id/summary. */
export type Outcome = 'W' | 'D' | 'L';
export type HalfFull = 'W/W' | 'W/D' | 'W/L' | 'D/W' | 'D/D' | 'D/L' | 'L/W' | 'L/D' | 'L/L';

export interface TeamSeasonStats {
  id: number;
  name: string;
  logo: string | null;
  played: number;
  form: Outcome[];
  streaks: { wins: number; unbeaten: number; over25: number; btts: number };
  goals: {
    avgTotal: number | null; avgFor: number | null; avgAgainst: number | null;
    over15: number | null; over25: number | null; over35: number | null; btts: number | null;
  };
  halfTime: { matches: number; counts: Record<HalfFull, number> };
}

export interface LeagueStats {
  success: boolean;
  /** False until the server has loaded that league's season at least once. */
  ready: boolean;
  builtAt: string | null;
  league: { id: number; name: string; country: string };
  season: number;
  matches: number;
  teams: TeamSeasonStats[];
}

export interface TeamSummary {
  success: boolean;
  ready: boolean;
  team: { id: number; name: string; logo: string | null };
  competitions: { league: { id: number; name: string; country: string }; stats: TeamSeasonStats | null }[];
  next: { id: number; date: string; league: { id: number; name: string }; home: { id: number; name: string; logo?: string }; away: { id: number; name: string; logo?: string } }[];
}

// ── Streaks ──────────────────────────────────────────────────────────────────

export type StreakKind = 'wins' | 'unbeaten' | 'over25' | 'btts';
export const STREAK_KINDS: StreakKind[] = ['wins', 'unbeaten', 'over25', 'btts'];

/** A run shorter than this is not a streak worth listing. */
export const MIN_STREAK = 2;

/** Teams on a streak of the chosen kind, longest first (ties: more matches played, then name). */
export function teamsOnStreak(teams: TeamSeasonStats[], kind: StreakKind, min = MIN_STREAK): TeamSeasonStats[] {
  return teams
    .filter((team) => team.streaks[kind] >= min)
    .sort((a, b) => b.streaks[kind] - a.streaks[kind] || b.played - a.played || a.name.localeCompare(b.name));
}

export const toFormResult = (o: Outcome): FormResult => (o === 'W' ? 'V' : o === 'D' ? 'N' : 'D');

// ── Goals ────────────────────────────────────────────────────────────────────

export type GoalColumn = 'avgTotal' | 'over15' | 'over25' | 'over35' | 'btts';
export const GOAL_COLUMNS: GoalColumn[] = ['avgTotal', 'over15', 'over25', 'over35', 'btts'];

/** Teams with at least `minPlayed` matches, sorted by one goal figure, highest first. Teams without it go last. */
export function sortByGoals(teams: TeamSeasonStats[], column: GoalColumn, minPlayed = 3): TeamSeasonStats[] {
  return teams
    .filter((team) => team.played >= minPlayed)
    .sort((a, b) => (b.goals[column] ?? -1) - (a.goals[column] ?? -1) || a.name.localeCompare(b.name));
}

// ── Half-time / full time ────────────────────────────────────────────────────

export const HALF_FULL: HalfFull[] = ['W/W', 'W/D', 'W/L', 'D/W', 'D/D', 'D/L', 'L/W', 'L/D', 'L/L'];

/** The nine outcomes as shares of the matches that have a half-time score. Null when there is none. */
export function halfFullShares(team: TeamSeasonStats): { key: HalfFull; count: number; share: number }[] | null {
  const total = team.halfTime.matches;
  if (total <= 0) return null;
  return HALF_FULL.map((key) => ({ key, count: team.halfTime.counts[key] ?? 0, share: (team.halfTime.counts[key] ?? 0) / total }));
}

/** The league as a whole: the same nine outcomes, summed over every team's own point of view. */
export function leagueHalfFull(teams: TeamSeasonStats[]): { matches: number; counts: Record<HalfFull, number> } {
  const counts = Object.fromEntries(HALF_FULL.map((k) => [k, 0])) as Record<HalfFull, number>;
  let matches = 0;
  for (const team of teams) {
    matches += team.halfTime.matches;
    for (const key of HALF_FULL) counts[key] += team.halfTime.counts[key] ?? 0;
  }
  return { matches, counts };
}
