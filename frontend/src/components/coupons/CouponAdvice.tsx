'use client';
import { BrandText } from '@/components/common/BrandText';


import { AlertTriangle, ArrowRightLeft, Sparkles, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLocale } from '@/i18n/LocaleProvider';
import { useMarketLabel } from '@/i18n/marketLabels';
import { tk } from '@/i18n/translate';
import { simpleFraction } from '@/lib/plainProbability';
import { useBetSlipStore, type BetSelection } from '@/stores/betSlipStore';

/** How solid one pick is, from the model's probability. */
export function pickLevel(p: number) {
  if (p >= 0.65) return { label: tk('Solid'), className: 'border-up/40 bg-up/10 text-up' };
  if (p >= 0.5) return { label: tk('Fair'), className: 'border-primary/40 bg-primary/10 text-primary' };
  if (p >= 0.35) return { label: tk('Risky'), className: 'border-hold/40 bg-hold/10 text-hold' };
  return { label: tk('Very risky'), className: 'border-down/40 bg-down/10 text-down' };
}

const prob = (s: BetSelection) => s.probability ?? (s.odds > 0 ? 1 / s.odds : 0);
// A switch is suggested only when the favourite is clearly more likely.
const BETTER_BY = 0.08;

/**
 * "Conseils OnzScore": the model reads the coupon as it is built — how solid
 * each pick is, a more likely option on the same market, the pick that costs
 * the most, and picks on the same match that depend on each other.
 */
export function CouponAdvice({ className }: { className?: string }) {
  const { t } = useLocale();
  const ml = useMarketLabel();
  const { selections, switchToBetterPick, removeSelection, combinedProbability } = useBetSlipStore();
  if (selections.length === 0) return null;

  const total = combinedProbability();
  const f = simpleFraction(total);
  const switches = selections.filter((s) => s.better && s.better.probability - prob(s) >= BETTER_BY);

  // The pick whose removal helps most (only worth saying with 2+ picks).
  const weakest = selections.length >= 2 ? selections.reduce((a, b) => (prob(b) < prob(a) ? b : a)) : null;
  const without = weakest ? total / Math.max(prob(weakest), 0.0001) : 0;
  const showWeakest = weakest && prob(weakest) < 0.6 && without >= total * 1.5;

  const matches = new Map<number, number>();
  selections.forEach((s) => matches.set(s.matchId, (matches.get(s.matchId) ?? 0) + 1));
  const sameMatch = Array.from(matches.values()).some((n) => n > 1);

  return (
    <section className={cn('rounded-lg border border-primary/30 bg-primary/[0.04] p-4', className)} aria-label={t('OnzScore advice')}>
      <h4 className="flex items-center gap-2 text-sm font-bold"><Sparkles className="h-4 w-4 text-primary" aria-hidden="true" /> <BrandText>{t('OnzScore advice')}</BrandText></h4>

      <p className="mt-2 text-sm">
        {t('According to the model, this combo wins about {a} time(s) in {b}.', { a: f.a, b: f.b })}{' '}
        <span className="num text-muted-foreground">({Math.round(total * 100)}%)</span>
      </p>

      <ul className="mt-3 space-y-2">
        {selections.map((s) => {
          const lvl = pickLevel(prob(s));
          return (
            <li key={s.id} className="flex items-center gap-2 text-xs">
              <span className={cn('shrink-0 rounded border px-1.5 py-0.5 font-semibold', lvl.className)}>{t(lvl.label)}</span>
              <span className="min-w-0 flex-1 truncate">{ml(s.selection)} <span className="text-muted-foreground">· {s.matchName}</span></span>
              <span className="num shrink-0 text-muted-foreground">{Math.round(prob(s) * 100)}%</span>
            </li>
          );
        })}
      </ul>

      {switches.map((s) => (
        <div key={`sw-${s.id}`} className="mt-3 rounded-md border border-border bg-card/60 p-2.5 text-xs">
          <p>
            {t('{match}: the model prefers “{better}” ({pb}%) to “{pick}” ({pp}%).', {
              match: s.matchName, better: ml(s.better!.name), pb: Math.round(s.better!.probability * 100), pick: ml(s.selection), pp: Math.round(prob(s) * 100),
            })}
          </p>
          <button type="button" onClick={() => switchToBetterPick(s.id)} className="mt-2 inline-flex items-center gap-1.5 rounded border border-primary/50 px-2 py-1 font-semibold text-primary hover:bg-primary/10">
            <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" /> {t('Use the model pick')}
          </button>
        </div>
      ))}

      {showWeakest && weakest && (
        <div className="mt-3 rounded-md border border-border bg-card/60 p-2.5 text-xs">
          <p>{t('Without “{pick}”, your chances go from {from}% to {to}%.', { pick: ml(weakest.selection), from: Math.round(total * 100), to: Math.round(without * 100) })}</p>
          <button type="button" onClick={() => removeSelection(weakest.id)} className="mt-2 inline-flex items-center gap-1.5 rounded border border-border px-2 py-1 font-semibold hover:bg-muted">
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> {t('Remove this pick')}
          </button>
        </div>
      )}

      {sameMatch && (
        <p className="mt-3 flex gap-2 text-xs text-muted-foreground">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-hold" aria-hidden="true" />
          {t('Several picks on the same match depend on each other: the real chance can differ from this estimate.')}
        </p>
      )}
      {selections.length >= 4 && total < 0.15 && (
        <p className="mt-3 flex gap-2 text-xs text-muted-foreground">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-hold" aria-hidden="true" />
          {t('Each extra pick lowers your chances. Two or three solid picks win far more often.')}
        </p>
      )}
    </section>
  );
}
