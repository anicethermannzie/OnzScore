'use client';

import { BadgeCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { MatchOdds, Prediction } from '@/types';
import { toDecimal } from '@/lib/markets';
import { useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';

interface PredictionChartProps {
  prediction: Prediction;
  /** Bookmaker 1X2 prices, shown next to the model's own; null when none quote the match. */
  odds?: MatchOdds | null;
}

const OUTCOME_LABEL: Record<Prediction['prediction'], string> = {
  HOME_WIN: tk('Home Win'),
  DRAW:     tk('Draw'),
  AWAY_WIN: tk('Away Win'),
};

// 1X2 probabilities as a market readout: a stacked hard-edged bar + a big
// monospace call. Clearer than a donut and on-language with the rest of the app.
export function PredictionChart({ prediction, odds = null }: PredictionChartProps) {
  const t = useT();
  const rows = [
    { key: 'home', code: '1', name: prediction.home_team, p: prediction.home_win, color: 'text-primary', bar: 'bg-primary', market: odds?.homeWin },
    { key: 'draw', code: 'X', name: t('Draw'),                p: prediction.draw,     color: 'text-hold',    bar: 'bg-hold',    market: odds?.draw },
    { key: 'away', code: '2', name: prediction.away_team, p: prediction.away_win, color: 'text-down',    bar: 'bg-down',    market: odds?.awayWin },
  ];
  const price = (value: number | null | undefined) => (value ? value.toFixed(2) : '–');

  const pick = prediction.prediction;
  const pickProb =
    pick === 'HOME_WIN' ? prediction.home_win :
    pick === 'AWAY_WIN' ? prediction.away_win :
    prediction.draw;
  const pickColor =
    pick === 'HOME_WIN' ? 'text-primary' :
    pick === 'AWAY_WIN' ? 'text-down' : 'text-hold';

  return (
    <div className="space-y-4">
      {/* The call */}
      <div className="flex items-end justify-between">
        <div>
          <p className="label mb-1">{t('Model call')}</p>
          <p className="text-sm text-foreground">{t(OUTCOME_LABEL[pick])}</p>
        </div>
        <p className={cn('num text-3xl font-bold leading-none', pickColor)}>
          {(pickProb * 100).toFixed(1)}<span className="text-lg">%</span>
        </p>
      </div>

      {/* Stacked probability bar — three abutting segments */}
      <div className="h-2 w-full overflow-hidden bg-muted flex">
        {rows.map((r) => (
          <div key={r.key} className={r.bar} style={{ width: `${r.p * 100}%` }} />
        ))}
      </div>

      {/* One card per outcome, like the market buttons: name and probability, then
          the model's price and the bookmaker's side by side. */}
      <div className="grid grid-cols-3 gap-1.5">
        {rows.map((r) => {
          const isPick = (r.key === 'home' && pick === 'HOME_WIN') || (r.key === 'draw' && pick === 'DRAW') || (r.key === 'away' && pick === 'AWAY_WIN');
          return (
            <div key={r.key} className={cn('flex min-w-0 flex-col rounded border p-1.5 text-sm',
              isPick ? 'border-primary/40 bg-primary/[0.04]' : 'border-border bg-card')}>
              <span className="flex min-w-0 items-center gap-1 px-0.5">
                {isPick && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-label={t('Model pick')} />}
                <span className="truncate text-[13px] text-foreground">{r.name}</span>
              </span>
              <span className={cn('num px-0.5 text-sm font-semibold', r.color)}>{(r.p * 100).toFixed(1)}%</span>
              <div className="mt-auto grid grid-cols-2 gap-1 pt-1.5 text-center">
                <span className={cn('rounded-sm border py-1', isPick ? 'border-primary/40' : 'border-border')}>
                  <span className="block text-[8.5px] uppercase text-muted-foreground">{t('Model')}</span>
                  <span className="num block text-xs font-semibold text-foreground">{price(toDecimal(r.p))}</span>
                </span>
                <span className="rounded-sm bg-muted/40 py-1">
                  <span className="block text-[8.5px] uppercase text-muted-foreground">{t('Market')}</span>
                  <span className="num block text-xs text-foreground/80">{price(r.market)}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        {odds
          ? t('Model: the price from the model’s own probability. Market: {bookmaker}. A gap between the two is not a sign of value.', { bookmaker: odds.bookmaker })
          : t('Model: the price from the model’s own probability. No bookmaker price is available for this match yet.')}
      </p>
    </div>
  );
}

