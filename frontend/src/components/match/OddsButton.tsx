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
}

export function OddsButton({ label, odds, isSelected, onClick, decimalMode = true, probability, recommended = false }: OddsButtonProps) {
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

  const formattedOdds = decimalMode ? `${odds.toFixed(2)}` : formatAmericanOdds(odds);

  return (
    <button
      onClick={onClick}
      type="button"
      className={cn(
        'w-full flex items-center justify-between gap-2 p-3 rounded border text-sm transition-colors',
        isSelected
          ? 'bg-primary/10 border-primary text-primary'
          : recommended
            ? 'bg-primary/[0.04] border-primary/40 text-foreground hover:border-primary/70'
            : 'bg-card border-border text-foreground hover:border-muted-foreground/40 hover:bg-muted/40'
      )}
    >
      <span className="min-w-0 text-left">
        <span className="block truncate">{label}</span>
        {recommended && (
          <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-primary">
            <BadgeCheck className="h-3 w-3" aria-hidden="true" /> {t('Model pick')}
          </span>
        )}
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
