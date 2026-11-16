import type { H2HMatch } from '@/types';
import type { FormResult } from '@/components/brand';

export interface WhyReason { key: string; text: string }

/** Same oldest-to-newest sample as the prediction service, never extrapolated to five. */
export function recentForm(raw: string) {
  const results = raw.toUpperCase().replace(/[^WDL]/g, '').slice(-5).split('');
  const points = results.reduce((sum, result) => sum + (result === 'W' ? 3 : result === 'D' ? 1 : 0), 0);
  const map: Record<string, FormResult> = { W: 'V', D: 'N', L: 'D' };
  return { results: results.map(result => map[result]), points, played: results.length, max: results.length * 3 };
}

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
