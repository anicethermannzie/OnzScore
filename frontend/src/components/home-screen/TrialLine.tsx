'use client';

import { useState } from 'react';
import Link from 'next/link';
import { formatDistance } from 'date-fns';
import { X } from 'lucide-react';
import { VipText } from '@/components/common/VipText';
import { useAuthStore } from '@/stores/authStore';
import { useLocale } from '@/i18n/LocaleProvider';

const DISMISS_KEY = 'onz-trial-line-dismissed';

function wasDismissed(): boolean {
  try { return sessionStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
}

/**
 * One thin line under the day tabs while the free VIP trial runs: how long is left (the real end
 * date) and a link to VIP. Only for accounts whose trial is running (not paying VIPs, not expired).
 * The cross closes it for the rest of the visit.
 */
export function TrialLine() {
  const { t, dateLocale } = useLocale();
  const user = useAuthStore((s) => s.user);
  const [now] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState(wasDismissed);

  if (dismissed || !user || user.plan === 'vip' || !user.trialEndsAt) return null;
  const ends = new Date(user.trialEndsAt);
  if (!(ends.getTime() > now)) return null;

  const close = () => {
    setDismissed(true);
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* storage may be disabled: it just shows again next visit */ }
  };

  return (
    <div role="note" className="flex min-h-11 items-center gap-3 bg-gold-bg pl-4 text-[13.5px] text-ink">
      <p className="min-w-0 flex-1 leading-snug"><VipText>{t('VIP trial: {left} left', { left: formatDistance(ends, now, { locale: dateLocale }) })}</VipText></p>
      <Link href="/vip" className="flex min-h-11 shrink-0 items-center font-bold text-gold-text underline underline-offset-2">
        {t('Try VIP')}
      </Link>
      <button type="button" onClick={close} aria-label={t('Dismiss')} className="flex h-11 w-11 shrink-0 items-center justify-center text-ink">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
