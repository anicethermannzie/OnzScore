/**
 * Data shaping for the shareable match image (/og/match/[id]).
 *
 * Kept free of JSX and I/O so it can be unit-tested: the route only fetches
 * today's prediction, passes it here, and draws what comes back.
 */

export type ShareLang = 'fr' | 'en';
export type Outcome = 'HOME_WIN' | 'DRAW' | 'AWAY_WIN';

export interface ShareCardPrediction {
  fixture_id: number;
  home_team: string;
  away_team: string;
  home_win: number;
  draw: number;
  away_win: number;
  home_market_odds?: number | null;
  draw_market_odds?: number | null;
  away_market_odds?: number | null;
  prediction: Outcome;
  confidence: 'high' | 'medium' | 'low';
}

export interface ShareCardMeta {
  league?: string | null;
  /** ISO kick-off time. */
  kickoff?: string | null;
}

export interface ShareCardColumn {
  key: Outcome;
  code: '1' | 'X' | '2';
  label: string;
  percent: number;
  picked: boolean;
}

export interface ShareCardModel {
  home: string;
  away: string;
  homeInitials: string;
  awayInitials: string;
  eyebrow: string;
  context: string;
  leanLabel: string;
  leanValue: string;
  probabilitiesTitle: string;
  columns: ShareCardColumn[];
  modelOddsLabel: string;
  modelOdds: string;
  marketOddsLabel: string;
  /** Null when no bookmaker quoted all three outcomes. */
  marketOdds: string | null;
  confidence: string;
  disclaimer: string;
  cta: string;
}

const COPY = {
  fr: {
    eyebrow: 'LE MATCH DU JOUR',
    lean: 'Le modèle penche pour',
    draw: 'Match nul',
    probabilities: 'Probabilités du modèle',
    home: 'Domicile', drawCol: 'Nul', away: 'Extérieur',
    modelOdds: 'Cote modèle',
    marketOdds: 'Cote marché',
    confidence: { high: 'Confiance élevée', medium: 'Confiance moyenne', low: 'Confiance faible' },
    disclaimer: "Analyse statistique, pas un conseil de pari. Aucun résultat n'est garanti. 18+",
    cta: 'Analyse complète sur',
  },
  en: {
    eyebrow: 'MATCH OF THE DAY',
    lean: 'The model leans towards',
    draw: 'A draw',
    probabilities: 'Model probabilities',
    home: 'Home', drawCol: 'Draw', away: 'Away',
    modelOdds: 'Model price',
    marketOdds: 'Market price',
    confidence: { high: 'High confidence', medium: 'Medium confidence', low: 'Low confidence' },
    disclaimer: 'Statistical analysis, not betting advice. No outcome is guaranteed. 18+',
    cta: 'Full analysis on',
  },
} as const;

/** Whole percentages that always add up to 100 (largest remainder). */
export function roundPercents(values: number[]): number[] {
  const total = values.reduce((sum, v) => sum + Math.max(0, v), 0);
  if (total <= 0) return values.map(() => 0);
  const raw = values.map((v) => (Math.max(0, v) / total) * 100);
  const floored = raw.map(Math.floor);
  let left = 100 - floored.reduce((a, b) => a + b, 0);
  const order = raw
    .map((v, i) => ({ i, rest: v - Math.floor(v) }))
    .sort((a, b) => b.rest - a.rest);
  for (const { i } of order) {
    if (left <= 0) break;
    floored[i] += 1;
    left -= 1;
  }
  return floored;
}

/** Two-letter monogram drawn instead of a club crest (no third-party logos). */
export function initials(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !/^(fc|cf|sc|ac|as|afc|cd|sd|ud|club|de|del|la|le|les|of|the|real)$/i.test(w));
  const pick = words.length ? words : name.split(/\s+/).filter(Boolean);
  if (!pick.length) return '?';
  const letters = pick.length === 1 ? pick[0].slice(0, 2) : pick[0][0] + pick[1][0];
  return letters.toUpperCase();
}

/** Keeps very long club names on the card. */
export function clampName(name: string, max = 24): string {
  const clean = name.trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/** Fair decimal price implied by a probability: 1 / p. */
export function fairOdds(probability: number): string {
  if (!(probability > 0)) return '—';
  return (1 / probability).toFixed(2);
}

/** "20:00 GMT" — Côte d'Ivoire runs on GMT all year. */
export function kickoffLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} GMT`;
}

/** Share images exist only for today's (UTC) fixtures. */
export function isTodayUtc(iso: string | null | undefined, now: Date = new Date()): boolean {
  return typeof iso === 'string' && iso.slice(0, 10) === now.toISOString().slice(0, 10);
}

export function buildShareCard(p: ShareCardPrediction, meta: ShareCardMeta, lang: ShareLang): ShareCardModel {
  const c = COPY[lang];
  const [home, draw, away] = roundPercents([p.home_win, p.draw, p.away_win]);
  const homeName = clampName(p.home_team);
  const awayName = clampName(p.away_team);
  const probability = p.prediction === 'HOME_WIN' ? p.home_win : p.prediction === 'AWAY_WIN' ? p.away_win : p.draw;
  const market = p.prediction === 'HOME_WIN' ? p.home_market_odds : p.prediction === 'AWAY_WIN' ? p.away_market_odds : p.draw_market_odds;
  const hasMarket = [p.home_market_odds, p.draw_market_odds, p.away_market_odds].every((o) => typeof o === 'number' && o > 1);

  return {
    home: homeName,
    away: awayName,
    homeInitials: initials(p.home_team),
    awayInitials: initials(p.away_team),
    eyebrow: c.eyebrow,
    context: [meta.league?.trim() || null, kickoffLabel(meta.kickoff)].filter(Boolean).join('  ·  '),
    leanLabel: c.lean,
    leanValue: p.prediction === 'HOME_WIN' ? homeName : p.prediction === 'AWAY_WIN' ? awayName : c.draw,
    probabilitiesTitle: c.probabilities,
    columns: [
      { key: 'HOME_WIN', code: '1', label: c.home, percent: home, picked: p.prediction === 'HOME_WIN' },
      { key: 'DRAW', code: 'X', label: c.drawCol, percent: draw, picked: p.prediction === 'DRAW' },
      { key: 'AWAY_WIN', code: '2', label: c.away, percent: away, picked: p.prediction === 'AWAY_WIN' },
    ],
    modelOddsLabel: c.modelOdds,
    modelOdds: fairOdds(probability),
    marketOddsLabel: c.marketOdds,
    marketOdds: hasMarket && typeof market === 'number' ? market.toFixed(2) : null,
    confidence: c.confidence[p.confidence] ?? c.confidence.medium,
    disclaimer: c.disclaimer,
    cta: c.cta,
  };
}
