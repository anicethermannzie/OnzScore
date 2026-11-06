'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CreditCard, Loader2 } from 'lucide-react';
import { billingApi, type CardPassOffer } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/i18n/LocaleProvider';
import { logger, userMessage } from '@/lib/logger';
import { tk } from '@/i18n/translate';
import { cn } from '@/lib/utils';

let offerRequest: Promise<CardPassOffer> | null = null;
function loadOffer(): Promise<CardPassOffer> {
  offerRequest ??= billingApi.passOffer()
    .then(({ data }) => data)
    .catch(() => { offerRequest = null; return { enabled: false } as const; });
  return offerRequest;
}

/**
 * The card VIP pass: the server's offer (null while loading) and the call that starts its Stripe
 * Checkout. Shared by the button below and by the VIP page's own layout.
 */
export function useCardPass() {
  const [offer, setOffer] = useState<CardPassOffer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void loadOffer().then((o) => { if (alive) setOffer(o); });
    return () => { alive = false; };
  }, []);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await billingApi.createPassCheckoutSession();
      window.location.href = data.url;
    } catch (err) {
      logger.error('Failed to start card pass checkout', err);
      setError(userMessage(err, tk("Couldn't start checkout. Please try again.")));
      setBusy(false);
    }
  };

  return { offer, busy, error, start };
}

/**
 * A few days of VIP for a one-off card payment (Stripe Checkout), no
 * subscription. Hidden until the server says the pass is offered
 * (STRIPE_PASS_PRICE_ID set): price and length come from the server, never
 * from this file. Signed-out visitors go to registration first.
 */
export function CardPassButton({ className }: { className?: string }) {
  const { t, intlLocale } = useLocale();
  const { isAuthenticated } = useAuth();
  const { offer, busy, error, start } = useCardPass();

  if (!offer?.enabled) return null;

  const price = new Intl.NumberFormat(intlLocale, { style: 'currency', currency: offer.currency }).format(offer.amount);
  const label = t('{days}-day VIP pass · {price}', { days: offer.days, price });
  const base = 'inline-flex items-center justify-center gap-2 rounded border border-vip/60 px-4 h-11 text-sm font-semibold text-gold-text transition-colors hover:border-vip hover:bg-vip/10 disabled:opacity-60';

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      {isAuthenticated ? (
        <button type="button" onClick={() => void start()} disabled={busy} className={base}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CreditCard className="h-4 w-4" aria-hidden="true" />}
          {label}
        </button>
      ) : (
        <Link href="/register" className={base}>
          <CreditCard className="h-4 w-4" aria-hidden="true" /> {label}
        </Link>
      )}
      <p className="text-xs text-muted-foreground">{t('One payment by card, no subscription, nothing renews.')}</p>
      {error && <p role="alert" className="text-xs text-down">{t(error)}</p>}
    </div>
  );
}
