'use client';

import { ArrowUp, ArrowDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { MatchOdds, Prediction } from '@/types';
import { useT } from '@/i18n/LocaleProvider';

interface OddsComparisonProps {
  odds:       MatchOdds;
  prediction: Prediction;
  className?: string;
}

const impliedProb = (decimalOdds: number) => 1 / decimalOdds;

interface OddsRowProps {
  code:    string;
  label:   string;
  odds:    number;
  implied: number;
  ourProb: number;
  tone:    string;
}

function OddsRow({ code, label, odds, implied, ourProb, tone }: OddsRowProps) {
  const delta    = ourProb - implied;
  // The gap is shown neutrally: betting where the model and the market disagree
  // lost money in the backtest (docs/engine-v2.md), so it is not a "value" signal.
  const positive = delta > 0;

  return (
    <div className="grid grid-cols-[auto_1fr_auto_auto_auto_auto] gap-x-3 items-center py-2 border-b border-border last:border-0">
      <span className={cn('num text-[11px] w-4 text-center opacity-60', tone)}>{code}</span>
      <span className="text-[13px] text-foreground/85 truncate">{label}</span>
      <span className="num text-[12px] font-semibold w-12 text-right">{odds.toFixed(2)}</span>
      <span className="num text-[12px] w-14 text-right text-muted-foreground">{(implied * 100).toFixed(1)}%</span>
      <span className={cn('num text-[12px] font-semibold w-14 text-right', tone)}>{(ourProb * 100).toFixed(1)}%</span>
      <span className={cn(
        'num text-[10px] font-semibold w-14 text-right flex items-center justify-end gap-0.5',
        'text-muted-foreground'
      )}>
        {positive ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
        {(Math.abs(delta) * 100).toFixed(1)}
      </span>
    </div>
  );
}

export function OddsComparison({ odds, prediction, className }: OddsComparisonProps) {
  const t = useT();
  const rows: OddsRowProps[] = [
    { code: '1', label: prediction.home_team, odds: odds.homeWin, implied: impliedProb(odds.homeWin), ourProb: prediction.home_win, tone: 'text-primary' },
    { code: 'X', label: t('Draw'),                odds: odds.draw,    implied: impliedProb(odds.draw),    ourProb: prediction.draw,     tone: 'text-hold' },
    { code: '2', label: prediction.away_team, odds: odds.awayWin, implied: impliedProb(odds.awayWin), ourProb: prediction.away_win, tone: 'text-down' },
  ];


  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex items-center justify-between">
        <p className="label">{t('Market odds')} · {odds.bookmaker}</p>
      </div>

      <div className="grid grid-cols-[auto_1fr_auto_auto_auto_auto] gap-x-3 pb-1 border-b border-border label">
        <span className="w-4" />
        <span>{t('Outcome')}</span>
        <span className="w-12 text-right">{t('Odds')}</span>
        <span className="w-14 text-right">{t('Impl')}</span>
        <span className="w-14 text-right">{t('Model')}</span>
        <span className="w-14 text-right">{t('Gap')}</span>
      </div>

      {rows.map((row) => <OddsRow key={row.code} {...row} />)}

      <p className="label pt-1">{t('Market odds are indicative only · not advice')}</p>
    </div>
  );
}

