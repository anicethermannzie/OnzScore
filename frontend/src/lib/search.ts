import { ALL_COMPETITIONS, type CompetitionEntry } from '@/lib/competitions';

/**
 * Search helpers shared by the search box. Same rules as match-service's team
 * search (services/searchService.js): case, accents and filler words are ignored,
 * the first letters of a word are enough, and one typo is forgiven in words of
 * 4 letters or more.
 */

const STOPWORDS = new Set(['de', 'del', 'des', 'da', 'do', 'di', 'la', 'le', 'les', 'el', 'the',
  'fc', 'cf', 'afc', 'sc', 'ac', 'as', 'cd', 'sd', 'ud', 'sv', 'fk', 'sk', 'club']);

export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function words(text: string): string[] {
  const all = normalize(text).split(' ').filter(Boolean);
  const kept = all.filter((w) => !STOPWORDS.has(w));
  return kept.length ? kept : all;
}

/** True when the query is long enough to search (2 letters or digits). */
export function isSearchable(text: string): boolean {
  return normalize(text).replace(/ /g, '').length >= 2;
}

function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length] <= 1;
}

function wordScore(query: string, word: string): number {
  if (word.startsWith(query)) return 2;
  if (query.length >= 4 && (withinOneEdit(query, word) || withinOneEdit(query, word.slice(0, query.length)))) return 1;
  return 0;
}

/** 0 when some query word matches no word of the text. */
export function score(query: string, text: string): number {
  const q = words(query);
  const t = words(text);
  if (!q.length) return 0;
  let total = 0;
  for (const qw of q) {
    let best = 0;
    for (const w of t) best = Math.max(best, wordScore(qw, w));
    if (best === 0) return 0;
    total += best;
  }
  return total * 100 - t.length;
}

// French names of the countries, so "Turquie" finds the Süper Lig.
const COUNTRY_FR: Record<string, string> = {
  England: 'Angleterre', Spain: 'Espagne', Italy: 'Italie', Germany: 'Allemagne', Netherlands: 'Pays-Bas',
  Portugal: 'Portugal', Brazil: 'Brésil', USA: 'États-Unis', Belgium: 'Belgique', Turkey: 'Turquie',
  Scotland: 'Écosse', Austria: 'Autriche', Switzerland: 'Suisse', Greece: 'Grèce', Denmark: 'Danemark',
  'Czech Republic': 'Tchéquie République tchèque', Poland: 'Pologne', Romania: 'Roumanie', Croatia: 'Croatie',
  Serbia: 'Serbie', Ukraine: 'Ukraine', Sweden: 'Suède', Norway: 'Norvège', 'Saudi Arabia': 'Arabie saoudite',
  World: 'Monde', Africa: 'Afrique', Asia: 'Asie', 'South America': 'Amérique du Sud', 'North America': 'Amérique du Nord',
};

/** Competitions whose name or country matches, best first. */
export function searchCompetitions(query: string, translate: (s: string) => string = (s) => s, limit = 5): CompetitionEntry[] {
  if (!isSearchable(query)) return [];
  return ALL_COMPETITIONS
    .map((c) => {
      const haystacks = [c.name, translate(c.name), c.country, COUNTRY_FR[c.country] ?? ''];
      return { c, s: Math.max(...haystacks.map((h) => (h ? score(query, h) : 0))) };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.c);
}

export interface TeamFixture {
  id: number;
  date: string;
  status: string;
  league: { id: number; name: string; logo?: string };
  home: { id: number; name: string; logo?: string };
  away: { id: number; name: string; logo?: string };
}

/** The team's match of the day, with its score when it has started. */
export interface TodayFixture extends TeamFixture {
  elapsed: number | null;
  goals: { home: number | null; away: number | null };
}

export interface TeamSearchHit {
  id: number;
  name: string;
  logo?: string;
  leagues: string[];
  /** Match of the day (live, finished or still to come), shown first. */
  today?: TodayFixture | null;
  next: TeamFixture[];
}

const LIVE = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT', 'SUSP']);
const FINISHED = new Set(['FT', 'AET', 'PEN']);
const OFF = new Set(['PST', 'CANC', 'ABD', 'AWD', 'WO']);

export type TodayState = 'live' | 'finished' | 'off' | 'upcoming';

export function todayState(status: string): TodayState {
  if (LIVE.has(status)) return 'live';
  if (FINISHED.has(status)) return 'finished';
  if (OFF.has(status)) return 'off';
  return 'upcoming';
}

export interface TeamSearchResponse { success: boolean; ready: boolean; teams: TeamSearchHit[] }
