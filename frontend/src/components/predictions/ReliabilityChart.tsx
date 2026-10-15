'use client';

import { useLocale } from '@/i18n/LocaleProvider';
import type { CalibrationBucket } from '@/types';

// Below this many graded picks in a band, its hit rate is too noisy to show.
const MIN_PER_BAND = 10;

/**
 * "When we say 70 %, how often does it happen?" One row per announced
 * probability band: what the model said next to what really happened. A
 * trustworthy model keeps the two close; this is the proof, losses included.
 */
export function ReliabilityChart({ buckets, compact = false }: { buckets: CalibrationBucket[]; compact?: boolean }) {
  const { t } = useLocale();
  const rows = buckets.filter((b) => b.graded > 0);
  if (rows.length === 0) return null;
  const pct = (x: number) => Math.round(x * 100);

  return (
    <div className="space-y-3">
      {rows.map((b) => {
        const enough = b.graded >= MIN_PER_BAND && b.hit_rate !== null;
        const said = b.avg_predicted_prob ?? (b.low + b.high) / 2;
        return (
          <div key={b.low}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span>{t('Announced {low}–{high} %', { low: pct(b.low), high: pct(b.high) })}</span>
              <span className={enough ? 'num font-semibold' : 'text-xs text-muted-foreground'}>
                {enough ? t('happened {hit} %', { hit: pct(b.hit_rate!) }) : t('not enough matches yet')}
              </span>
            </div>
            <div className="relative mt-1.5 h-2.5 overflow-hidden rounded-sm bg-muted" role="img"
              aria-label={t('Model said {said} %, happened {hit} %', { said: pct(said), hit: enough ? pct(b.hit_rate!) : '—' })}>
              {enough && <span className="absolute inset-y-0 left-0 bg-primary" style={{ width: `${b.hit_rate! * 100}%` }} />}
              <span className="absolute inset-y-[-2px] w-0.5 bg-foreground" style={{ left: `calc(${said * 100}% - 1px)` }} />
            </div>
            {!compact && <p className="mt-1 text-[11px] text-muted-foreground">{t('{correct} correct out of {graded} matches', { correct: b.correct, graded: b.graded })}</p>}
          </div>
        );
      })}
      <p className="text-xs text-muted-foreground">{t('Green bar: how often it really happened. White line: what we had announced. Close together means our percentages can be trusted.')}</p>
    </div>
  );
}
