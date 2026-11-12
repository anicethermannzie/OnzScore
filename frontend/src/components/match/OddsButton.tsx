import React from 'react';
import { BadgeCheck, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLocale } from '@/i18n/LocaleProvider';

interface OddsButtonProps {
  label: string;
  /** Kept for the selection it creates; never displayed: the interface shows probabilities only. */
  odds: number;
  isSelected: boolean;
  onClick: () => void;
  /** Unused since v3 (no price is displayed). Kept so existing callers compile. */
  decimalMode?: boolean;
  /** The model's probability for this option (0-1). */
  probability?: number;
  /** The model's favourite in its group of options. */
  recommended?: boolean;
  /** Unused since v3: bookmaker prices are not shown. */
  bookOdds?: number;
}

/**
 * One option of a market: its name and the model's probability in percent.
 * No price, no bookmaker figure. Tapping it adds the option to "My selections".
 */
export function OddsButton({ label, isSelected, onClick, probability, recommended = false }: OddsButtonProps) {
  const { t, locale } = useLocale();
  const gap = locale === 'fr' ? ' ' : '';
  return (
    <button
      onClick={onClick}
      type="button"
      aria-pressed={isSelected}
      className={cn(
        'flex min-h-[52px] w-full items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-left text-[15px] transition-colors motion-reduce:transition-none',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch',
        isSelected ? 'border-pitch bg-tint text-pitch' : recommended ? 'border-pitch/40 bg-tint-strong text-ink' : 'border-chalk bg-surface text-ink',
      )}
    >
      <span className="min-w-0">
        <span className="block truncate">{label}</span>
        {recommended && (
          <span className="mt-0.5 flex items-center gap-1 text-[12.5px] font-semibold text-pitch">
            <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> {t('Model pick')}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {probability !== undefined && (
          <span className={cn('tabular-nums', recommended || isSelected ? 'font-bold text-pitch' : 'font-semibold text-ink')}>
            {Math.round(probability * 100)}{gap}%
          </span>
        )}
        {isSelected && <Check className="h-4 w-4 text-pitch" strokeWidth={2.4} aria-hidden="true" />}
      </span>
    </button>
  );
}
