'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Smartphone } from 'lucide-react';
import { billingApi, type MobileMoneyOffer } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/i18n/LocaleProvider';
import { logger, userMessage } from '@/lib/logger';
import { tk } from '@/i18n/translate';
import { cn } from '@/lib/utils';

// One request per page load, shared by every button on the page.
let offerRequest: Promise<MobileMoneyOffer> | null = null;
function loadOffer(): Promise<MobileMoneyOffer> {
  offerRequest ??= billingApi.mobileMoneyOffer()
    .then(({ data }) => data)
    .catch(() => { offerRequest = null; return { enabled: false } as const; });
  return offerRequest;
}

export function useMobileMoneyOffer(): MobileMoneyOffer | null {
  const [offer, setOffer] = useState<MobileMoneyOffer | null>(null);
  useEffect(() => {
    let alive = true;
    void loadOffer().then((o) => { if (alive) setOffer(o); });
    return () => { alive = false; };
  }, []);
  return offer;
}

/**
 * "Pay with Mobile Money" (Orange Money, MTN MoMo, Moov, Wave… via CinetPay):
 * a one-off payment for a VIP pass, next to the Stripe subscription. Hidden
 * when the server has no CinetPay configuration. Signed-out visitors are sent
 * to registration first.
 */
export function MobileMoneyButton({ className }: { className?: string }) {
  const { t, locale, intlLocale } = useLocale();
  const { isAuthenticated } = useAuth();
  const offer = useMobileMoneyOffer();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!offer?.enabled) return null;

  const price = new Intl.NumberFormat(intlLocale, { style: 'currency', currency: offer.currency, maximumFractionDigits: 0 }).format(offer.amount);
  const detail = t('{price} for {days} days, no auto-renewal', { price, days: offer.days });
  const base = 'inline-flex items-center justify-center gap-2 rounded border border-primary/40 px-4 h-11 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:bg-primary/10 disabled:opacity-60';

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await billingApi.mobileMoneyCheckout(locale);
      window.location.href = data.url;
    } catch (err) {
      logger.error('Failed to start Mobile Money checkout', err);
      setError(userMessage(err, tk('Could not start Mobile Money payment. Please try again.')));
      setBusy(false);
    }
  };

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      {isAuthenticated ? (
        <button type="button" onClick={() => void start()} disabled={busy} className={base}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Smartphone className="h-4 w-4" aria-hidden="true" />}
          {t('Pay with Mobile Money')}
        </button>
      ) : (
        <Link href="/register" className={base}>
          <Smartphone className="h-4 w-4" aria-hidden="true" /> {t('Pay with Mobile Money')}
        </Link>
      )}
      <p className="text-xs text-muted-foreground">{detail} · Orange Money, MTN MoMo, Moov, Wave</p>
      {error && <p role="alert" className="text-xs text-down">{t(error)}</p>}
    </div>
  );
}
