import React from 'react';
import { BadgeCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useT } from '@/i18n/LocaleProvider';

interface OddsButtonProps {
  label: string;
  odds: number; // decimal odds
  isSelected: boolean;
  onClick: () => void;
  decimalMode?: boolean;
  /** The model's probability for this option (0-1): shown so the click is informed. */
  probability?: number;
  /** The model's favourite in its group of options. */
  recommended?: boolean;
  /** The bookmaker's price for the same option, shown for comparison only. */
  bookOdds?: number;
}

export function OddsButton({ label, odds, isSelected, onClick, decimalMode = true, probability, recommended = false, bookOdds }: OddsButtonProps) {
  const t = useT();
  // Format decimal to American odds
  const formatAmericanOdds = (dec: number) => {
    if (dec <= 1.0) return 'EV';
    if (dec >= 2.0) {
      return `+${Math.round((dec - 1) * 100)}`;
    } else {
      return `${Math.round(-100 / (dec - 1))}`;
    }
  };

  const format = (dec: number) => (decimalMode ? dec.toFixed(2) : formatAmericanOdds(dec));
  const formattedOdds = format(odds);

  const tone = isSelected
    ? 'bg-primary/10 border-primary text-primary'
    : recommended
      ? 'bg-primary/[0.04] border-primary/40 text-foreground hover:border-primary/70'
      : 'bg-card border-border text-foreground hover:border-muted-foreground/40 hover:bg-muted/40';

  const pick = recommended && (
    <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-primary">
      <BadgeCheck className="h-3 w-3" aria-hidden="true" /> {t('Model pick')}
    </span>
  );

  // With a bookmaker price: name on its own line, then model and market side by
  // side, so even a 3-column grid on a phone keeps the team name readable.
  if (bookOdds !== undefined) {
    return (
      <button onClick={onClick} type="button" className={cn('flex h-full w-full flex-col rounded border p-2.5 text-left text-sm transition-colors', tone)}>
        <span className="flex items-start justify-between gap-1.5">
          <span className="flex min-w-0 items-center gap-1">
            {/* Narrow cells: the model pick is an icon here, the border already marks it. */}
            {recommended && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-label={t('Model pick')} />}
            <span className="truncate">{label}</span>
          </span>
          {probability !== undefined && <span className="num shrink-0 text-xs text-muted-foreground">{Math.round(probability * 100)}%</span>}
        </span>
        <span className="mt-auto grid grid-cols-2 gap-1 pt-2 text-center">
          <span className={cn('rounded-sm border px-0.5 py-1', isSelected ? 'border-primary/40 bg-primary/10' : 'border-border')}>
            <span className="block truncate text-[9px] uppercase text-muted-foreground">{t('Model')}</span>
            <span className="num block text-xs font-semibold">{formattedOdds}</span>
          </span>
          <span className="rounded-sm bg-muted/40 px-0.5 py-1">
            <span className="block truncate text-[9px] uppercase text-muted-foreground">{t('Market')}</span>
            <span className="num block text-xs text-foreground/80">{format(bookOdds)}</span>
          </span>
        </span>
      </button>
    );
  }

  return (
    <button
      onClick={onClick}
      type="button"
      className={cn('w-full flex items-center justify-between gap-2 p-3 rounded border text-sm transition-colors', tone)}
    >
      <span className="min-w-0 text-left">
        <span className="block truncate">{label}</span>
        {pick}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {probability !== undefined && <span className="num text-xs text-muted-foreground">{Math.round(probability * 100)}%</span>}
        <span className={cn(
          'num px-1.5 py-0.5 rounded-sm text-xs border whitespace-nowrap font-semibold',
          isSelected
            ? 'border-primary/40 bg-primary/10 text-primary'
            : 'border-border text-foreground/80'
        )}>
          {formattedOdds}
        </span>
      </span>
    </button>
  );
}
