'use client';

import { useLocale } from '@/i18n/LocaleProvider';
import { simpleFraction, winLose } from '@/lib/plainProbability';
import { cn } from '@/lib/utils';

/** "Wins about 2 times out of 3, loses 1 time out of 3." */
export function WinsInWords({ p, className }: { p: number; className?: string }) {
  const { t } = useLocale();
  const { win, lose } = winLose(p);
  return (
    <p className={cn('text-xs text-muted-foreground', className)}>
      {t('In plain words: wins about {a} times out of {b}, loses {c} out of {b}.', { a: win.a, b: win.b, c: lose.a })}
    </p>
  );
}

/** Combined chance of a whole coupon, said plainly. */
export function CouponChance({ p, legs, className }: { p: number; legs: number; className?: string }) {
  const { t } = useLocale();
  const f = simpleFraction(p);
  return (
    <p className={cn('text-xs text-muted-foreground', className)}>
      {f.a === 1
        ? t('{n} picks together: about 1 chance in {b} that the whole coupon wins.', { n: legs, b: f.b })
        : t('{n} picks together: about {a} chances in {b} that the whole coupon wins.', { n: legs, a: f.a, b: f.b })}
    </p>
  );
}
