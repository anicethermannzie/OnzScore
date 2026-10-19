import type { H2HMatch } from '@/types';

export interface WhyReason { key: string; text: string }

// prediction-service algorithm/weights.py: form = points from the last 5
// matches (3 a win, 1 a draw) divided by 15.
export const FORM_MAX_POINTS = 15;

/** Head-to-head tally from the home side's point of view (teams matched by name). */
export function headToHead(h2h: H2HMatch[], home: string, away: string, max = 10) {
  const games = h2h.slice(0, max).filter((m) =>
    (m.homeTeam === home && m.awayTeam === away) || (m.homeTeam === away && m.awayTeam === home));
  if (games.length === 0) return null;
  let homeWins = 0, draws = 0, awayWins = 0;
  for (const m of games) {
    const homeGoals = m.homeTeam === home ? m.homeGoals : m.awayGoals;
    const awayGoals = m.homeTeam === home ? m.awayGoals : m.homeGoals;
    if (homeGoals > awayGoals) homeWins++; else if (homeGoals < awayGoals) awayWins++; else draws++;
  }
  return { played: games.length, homeWins, draws, awayWins };
}
