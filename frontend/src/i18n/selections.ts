import type { Locale } from './config';
import { useLocale } from './LocaleProvider';

/**
 * prediction-service writes pick labels in English with the team names baked
 * in ("Arsenal to Win", "BTTS Yes & Over 2.5 Goals" — see _SELECTION_LABELS in
 * services/ticket_generator.py). These ordered rules rewrite them into French.
 * Team names are captured and kept as-is; anything unmatched stays English.
 */
type Rule = [RegExp, string];

const PHRASES: Rule[] = [
  [/^Correct Score (\S+)$/, 'Score exact $1'],
  [/^(.+) vs (.+) - Draw$/, '$1 vs $2 - Match nul'],
  [/^Any Team to Win From Behind$/, 'Une équipe gagne après avoir été menée'],
  [/^(.+) to Win From Behind$/, '$1 gagne après avoir été mené'],
  [/^(.+) to Win 1st Half$/, '$1 gagne la 1re mi-temps'],
  [/^1st Half Draw$/, 'Nul à la mi-temps'],
  [/^(.+) to Win Both Halves$/, '$1 gagne les deux mi-temps'],
  [/^(.+) to Win Either Half$/, '$1 gagne au moins une mi-temps'],
  [/^(.+) to Lead at Anytime$/, '$1 mène au moins une fois'],
  [/^(.+) Draw No Bet$/, '$1 (remboursé si nul)'],
  [/^(.+) Clean Sheet$/, '$1 sans encaisser de but'],
  [/^Handicap Tie ([+-]\d) Goals?$/, 'Handicap nul $1'],
  [/^(.+) ([+-]\d) Goals?$/, '$1 handicap $2'],
  [/^(.+) or Draw \(1X\)$/, '$1 ou nul (1X)'],
  [/^Draw or (.+) \(X2\)$/, 'Nul ou $1 (X2)'],
  [/^(.+) or (.+) \(12\)$/, '$1 ou $2 (12)'],
  [/^(.+) to Win$/, 'Victoire $1'],
];

// Applied after the whole-string rules, for compound and HT/FT labels.
const FRAGMENTS: Rule[] = [
  [/Both Teams to Score - Yes/g, 'Les deux équipes marquent - Oui'],
  [/Both Teams to Score - No/g, 'Les deux équipes marquent - Non'],
  [/BTTS Yes/g, 'Les deux marquent'],
  [/BTTS No/g, 'Pas les deux qui marquent'],
  [/& (.+?) Win\b/g, '& victoire $1'],
  [/\bOver (\d+(?:\.\d)?) Goals\b/g, 'Plus de $1 buts'],
  [/\bUnder (\d+(?:\.\d)?) Goals\b/g, 'Moins de $1 buts'],
  [/\bOver (\d+(?:\.\d)?) Corners\b/g, 'Plus de $1 corners'],
  [/\bUnder (\d+(?:\.\d)?) Corners\b/g, 'Moins de $1 corners'],
  [/\(HT\/FT\)/g, '(MT/FT)'],
  [/(^|\/|& )Draw(?=\/| |$)/g, '$1Nul'],
];

export function translateSelectionFor(locale: Locale, selection: string): string {
  if (locale !== 'fr' || !selection) return selection;
  let out = selection;
  for (const [pattern, replacement] of PHRASES) {
    if (pattern.test(out)) { out = out.replace(pattern, replacement); break; }
  }
  for (const [pattern, replacement] of FRAGMENTS) out = out.replace(pattern, replacement);
  // A team's own line ("Arsenal Plus de 1.5 buts") reads better with a colon.
  if (!out.includes('&')) out = out.replace(/^(.+?) (Plus|Moins) de (\d)/, '$1 : $2 de $3');
  return out;
}

/** Hook: const sel = useSelectionLabel(); sel(leg.selection) */
export function useSelectionLabel(): (selection: string) => string {
  const { locale } = useLocale();
  return (selection) => translateSelectionFor(locale, selection);
}
