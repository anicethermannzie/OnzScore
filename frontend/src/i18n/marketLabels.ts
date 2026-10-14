import type { Locale } from './config';
import { useLocale } from './LocaleProvider';

/**
 * Market titles and option names are built in English in lib/markets.ts, with
 * team names interpolated ("Arsenal or Tie (1X)", "Chelsea Total Goals"). They
 * also double as identifiers in the bet slip, so they stay English in state and
 * are translated only when displayed.
 */
const TITLES: Record<string, string> = {
  'Match Result (1X2)': 'Résultat du match (1X2)',
  '1st Half Result': 'Résultat de la 1re mi-temps',
  'Halftime / Fulltime': 'Mi-temps / Fin de match',
  'To Win Both Halves': 'Gagner les deux mi-temps',
  'To Win Either Half': 'Gagner au moins une mi-temps',
  'Double Chance': 'Double chance',
  'Both Teams to Score': 'Les deux équipes marquent',
  'Match Result and Both Teams to Score': 'Résultat et les deux équipes marquent',
  'Total Goals': 'Total de buts',
  'Total Corners': 'Total de corners',
  'Spreads (Handicap)': 'Handicap',
  'Draw No Bet': 'Remboursé si nul',
  'Correct Score': 'Score exact',
  'Clean Sheet': 'Clean sheet',
  'To Win From Behind': 'Gagner après avoir été mené',
  'To Lead At Any Time': 'Mener au moins une fois',
  'Either team': "L'une ou l'autre équipe",
  'Over/Under 2.5 Goals': 'Plus/Moins de 2.5 buts',
  'Correct Score (Top 3 Likely)': 'Score exact (3 plus probables)',
};

const RULES: [RegExp, string][] = [
  [/^BTTS & Total Goals (\S+)$/, 'Les deux marquent & total de buts $1'],
  [/^(.+) Total Goals$/, '$1 : total de buts'],
  [/\bOver (\d)/g, 'Plus de $1'],
  [/\bUnder (\d)/g, 'Moins de $1'],
  [/\bTie\b/g, 'Nul'],
  [/\bDraw\b/g, 'Nul'],
  [/(^|& |\s)Yes$/g, '$1Oui'],
  [/(^|& |\s)No$/g, '$1Non'],
  [/^Yes &/g, 'Oui &'],
  [/^No &/g, 'Non &'],
  [/ or /g, ' ou '],
];

export function translateMarketText(locale: Locale, text: string): string {
  if (locale !== 'fr' || !text) return text;
  if (TITLES[text]) return TITLES[text];
  let out = text;
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement);
  return out;
}

/** Hook: const ml = useMarketLabel(); ml(market.name) */
export function useMarketLabel(): (text: string) => string {
  const { locale } = useLocale();
  return (text) => translateMarketText(locale, text);
}
