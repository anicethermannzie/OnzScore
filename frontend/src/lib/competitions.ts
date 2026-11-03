import { tk } from '@/i18n/translate';

export interface CompetitionEntry { id: number; name: string; country: string; flag: string }

const logo = (id: number) => `https://media.api-sports.io/football/leagues/${id}.png`;
export const competitionLogo = logo;

/** Shown first everywhere: the competition OnzScore users follow most. */
export const FEATURED_COMPETITION: CompetitionEntry = { id: 2, name: 'UEFA Champions League', country: 'Europe', flag: '🏆' };

// Mirrors backend/match-service/src/config/leagues.js (the competitions the
// backend serves); the order is the one users see.
export const CLUB_COMPETITIONS: CompetitionEntry[] = [
  FEATURED_COMPETITION,
  { id: 3, name: 'UEFA Europa League', country: 'Europe', flag: '🏆' },
  { id: 39, name: 'Premier League', country: 'England', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  { id: 140, name: 'La Liga', country: 'Spain', flag: '🇪🇸' },
  { id: 135, name: 'Serie A', country: 'Italy', flag: '🇮🇹' },
  { id: 78, name: 'Bundesliga', country: 'Germany', flag: '🇩🇪' },
  { id: 61, name: 'Ligue 1', country: 'France', flag: '🇫🇷' },
  { id: 94, name: 'Liga Portugal', country: 'Portugal', flag: '🇵🇹' },
  { id: 88, name: 'Eredivisie', country: 'Netherlands', flag: '🇳🇱' },
  { id: 71, name: 'Brazilian Serie A', country: 'Brazil', flag: '🇧🇷' },
  { id: 253, name: 'MLS', country: 'USA', flag: '🇺🇸' },
  { id: 848, name: 'UEFA Conference League', country: 'Europe', flag: '🏆' },
  { id: 40, name: 'Championship', country: 'England', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  { id: 141, name: 'La Liga 2', country: 'Spain', flag: '🇪🇸' },
  { id: 136, name: 'Serie B', country: 'Italy', flag: '🇮🇹' },
  { id: 79, name: '2. Bundesliga', country: 'Germany', flag: '🇩🇪' },
  { id: 62, name: 'Ligue 2', country: 'France', flag: '🇫🇷' },
  { id: 144, name: 'Jupiler Pro League', country: 'Belgium', flag: '🇧🇪' },
  { id: 203, name: 'Süper Lig', country: 'Turkey', flag: '🇹🇷' },
  { id: 179, name: 'Scottish Premiership', country: 'Scotland', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿' },
  { id: 218, name: 'Austrian Bundesliga', country: 'Austria', flag: '🇦🇹' },
  { id: 207, name: 'Swiss Super League', country: 'Switzerland', flag: '🇨🇭' },
  { id: 197, name: 'Greek Super League', country: 'Greece', flag: '🇬🇷' },
  { id: 119, name: 'Danish Superliga', country: 'Denmark', flag: '🇩🇰' },
  { id: 345, name: 'Czech First League', country: 'Czech Republic', flag: '🇨🇿' },
  { id: 106, name: 'Ekstraklasa', country: 'Poland', flag: '🇵🇱' },
  { id: 283, name: 'Liga I', country: 'Romania', flag: '🇷🇴' },
  { id: 210, name: 'HNL', country: 'Croatia', flag: '🇭🇷' },
  { id: 286, name: 'Serbian SuperLiga', country: 'Serbia', flag: '🇷🇸' },
  { id: 333, name: 'Ukrainian Premier League', country: 'Ukraine', flag: '🇺🇦' },
  { id: 113, name: 'Allsvenskan', country: 'Sweden', flag: '🇸🇪' },
  { id: 103, name: 'Eliteserien', country: 'Norway', flag: '🇳🇴' },
  { id: 307, name: 'Saudi Pro League', country: 'Saudi Arabia', flag: '🇸🇦' },
];

export const INTERNATIONAL_COMPETITIONS: CompetitionEntry[] = [
  { id: 1, name: 'FIFA World Cup', country: 'World', flag: '🌍' },
  { id: 6, name: 'Africa Cup of Nations', country: 'Africa', flag: '🌍' },
  { id: 4, name: 'UEFA Euro', country: 'Europe', flag: '🇪🇺' },
  { id: 9, name: 'Copa America', country: 'South America', flag: '🌎' },
  { id: 5, name: 'UEFA Nations League', country: 'Europe', flag: '🇪🇺' },
  { id: 34, name: 'World Cup Qualifiers - Africa', country: 'Africa', flag: '🌍' },
  { id: 32, name: 'World Cup Qualifiers - Europe', country: 'Europe', flag: '🇪🇺' },
  { id: 33, name: 'World Cup Qualifiers - South America', country: 'South America', flag: '🌎' },
  { id: 35, name: 'World Cup Qualifiers - Asia', country: 'Asia', flag: '🌏' },
  { id: 36, name: 'World Cup Qualifiers - CONCACAF', country: 'North America', flag: '🌎' },
  { id: 7, name: 'CONCACAF Gold Cup', country: 'North America', flag: '🌎' },
  { id: 8, name: 'Asian Cup', country: 'Asia', flag: '🌏' },
  { id: 481, name: 'CONCACAF Nations League', country: 'North America', flag: '🌎' },
];

export const ALL_COMPETITIONS = [...CLUB_COMPETITIONS, ...INTERNATIONAL_COMPETITIONS];

const ROUND_LABELS: Record<string, string> = {
  'knockout round play-offs': tk('Knockout play-offs'),
  'round of 32': tk('Round of 32'),
  'round of 16': tk('Round of 16'),
  '8th finals': tk('Round of 16'),
  'quarter-finals': tk('Quarter-finals'),
  'semi-finals': tk('Semi-finals'),
  '3rd place final': tk('Third-place play-off'),
  'final': tk('Final'),
};

/** English UI label for a provider round name (translate with t()). */
export function roundLabel(round: string): string {
  return ROUND_LABELS[round.trim().toLowerCase()] ?? round;
}

export type Zone = 'top' | 'playoff' | 'europe' | 'conference' | 'relegation' | null;

/**
 * Colour zone for a table row from the provider's description, e.g.
 * "Promotion - Champions League (Round of 16)" in the Champions League,
 * "Promotion - Champions League (Group Stage: )" in a domestic league,
 * "Relegation - Championship".
 */
export function zoneOf(description?: string | null, leagueId?: number): Zone {
  const d = (description ?? '').toLowerCase();
  if (!d) return null;
  if (d.includes('relegation')) return 'relegation';
  if (leagueId === 2 || leagueId === 3) {
    if (/round of 16|1\/8/.test(d)) return 'top';
    if (/play ?-?offs|1\/16/.test(d)) return 'playoff';
    return 'europe';
  }
  if (d.includes('champions league')) return 'top';
  if (d.includes('europa')) return 'europe';
  if (d.includes('conference')) return 'conference';
  if (/play ?-?offs|promotion/.test(d)) return 'playoff';
  return null;
}
