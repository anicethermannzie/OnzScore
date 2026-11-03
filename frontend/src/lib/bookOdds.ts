/**
 * Bookmaker prices for the same options the model prices, so the match page can
 * show both side by side. Read from API-Football /odds; only the first bookmaker
 * that quotes the 1x2 market is used (the same one the 1x2 comparison names),
 * so every price on the page comes from one source.
 *
 * Keys are the market option keys of lib/markets.ts (home_win, over_2_5, ...).
 * A price is never invented: an option the bookmaker does not quote has none.
 */

interface OddsValue { value: string | number; odd: string }
interface OddsBet { id?: number; name: string; values: OddsValue[] }
interface OddsBookmaker { id?: number; name: string; bets: OddsBet[] }
interface OddsEntry { bookmakers?: OddsBookmaker[] }

export interface BookmakerPrices { bookmaker: string; prices: Record<string, number> }

const SIDE: Record<string, string> = { home: 'home', draw: 'draw', away: 'away' };
const line = (v: string) => v.replace('.', '_');

/** API-Football bet name (lower case) → option key for a value, or null. */
const BETS: Record<string, (value: string) => string | null> = {
  'match winner': (v) => ({ home: 'home_win', draw: 'draw', away: 'away_win' } as Record<string, string>)[v] ?? null,
  'double chance': (v) => ({ 'home/draw': 'dc_1x', 'home/away': 'dc_12', 'draw/away': 'dc_x2' } as Record<string, string>)[v] ?? null,
  'both teams score': (v) => ({ yes: 'btts_yes', no: 'btts_no' } as Record<string, string>)[v] ?? null,
  'goals over/under': (v) => {
    const m = /^(over|under) (1\.5|2\.5|3\.5)$/.exec(v);
    return m ? `${m[1]}_${line(m[2])}` : null;
  },
  'first half winner': (v) => ({ home: 'home_win_ht', draw: 'draw_ht', away: 'away_win_ht' } as Record<string, string>)[v] ?? null,
  'ht/ft double': (v) => {
    const [ht, ft] = v.split('/');
    return SIDE[ht] && SIDE[ft] ? `htft_${ht}_${ft}` : null;
  },
  // API-Football calls draw no bet "Home/Away".
  'home/away': (v) => ({ home: 'home_dnb', away: 'away_dnb' } as Record<string, string>)[v] ?? null,
  'draw no bet': (v) => ({ home: 'home_dnb', away: 'away_dnb' } as Record<string, string>)[v] ?? null,
  'total - home': (v) => {
    const m = /^(over|under) (0\.5|1\.5|2\.5)$/.exec(v);
    return m ? `home_${m[1]}_${line(m[2])}` : null;
  },
  'total - away': (v) => {
    const m = /^(over|under) (0\.5|1\.5|2\.5)$/.exec(v);
    return m ? `away_${m[1]}_${line(m[2])}` : null;
  },
  'results/both teams score': (v) => {
    const [result, btts] = v.split('/');
    return SIDE[result] && (btts === 'yes' || btts === 'no') ? `btts_${btts}_${result}` : null;
  },
  'clean sheet - home': (v) => ({ yes: 'home_clean_sheet', no: 'home_clean_sheet_no' } as Record<string, string>)[v] ?? null,
  'clean sheet - away': (v) => ({ yes: 'away_clean_sheet', no: 'away_clean_sheet_no' } as Record<string, string>)[v] ?? null,
  'win both halves': (v) => ({ home: 'home_win_both', away: 'away_win_both' } as Record<string, string>)[v] ?? null,
};

export function toBookmakerPrices(oddsResponse: OddsEntry[] | undefined): BookmakerPrices | null {
  if (!Array.isArray(oddsResponse)) return null;
  for (const entry of oddsResponse) {
    for (const bookmaker of entry.bookmakers ?? []) {
      if (!bookmaker.bets?.some((b) => b.name?.toLowerCase() === 'match winner')) continue;
      const prices: Record<string, number> = {};
      for (const bet of bookmaker.bets) {
        const toKey = BETS[bet.name?.toLowerCase()];
        if (!toKey) continue;
        for (const { value, odd } of bet.values ?? []) {
          const key = toKey(String(value).trim().toLowerCase());
          const price = Number.parseFloat(odd);
          if (key && Number.isFinite(price) && price > 1 && !(key in prices)) prices[key] = price;
        }
      }
      return { bookmaker: bookmaker.name, prices };
    }
  }
  return null;
}
