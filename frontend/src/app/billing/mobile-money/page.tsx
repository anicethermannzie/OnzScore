'use client';

import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { billingApi, type MobileMoneyPayment } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useAuthStore } from '@/stores/authStore';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { useLocale } from '@/i18n/LocaleProvider';
import { logger } from '@/lib/logger';
import { formatFullDate } from '@/lib/utils';
import { VipText } from '@/components/common/VipText';

const POLL_INTERVAL_MS = 4000;
const MAX_ATTEMPTS = 30; // ~2 minutes: Mobile Money confirmations can take a while

/**
 * CinetPay sends the customer back here (return_url) with ?tx=<transaction>.
 * The server asks CinetPay for the real status on each poll; nothing here is
 * trusted for entitlement. Once accepted, the access token is refreshed so the
 * VIP pass applies immediately.
 */
function MobileMoneyReturn() {
  const { t, dateLocale } = useLocale();
  const { isAuthenticated, initialized } = useAuth();
  const tx = useSearchParams().get('tx') ?? '';
  const [payment, setPayment] = useState<MobileMoneyPayment | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [notFound, setNotFound] = useState(false);
  const refreshed = useRef(false);

  useEffect(() => {
    if (!initialized || !isAuthenticated || !tx) return;
    let cancelled = false;
    async function poll() {
      for (let i = 0; i < MAX_ATTEMPTS && !cancelled; i++) {
        setAttempts(i + 1);
        try {
          const { data } = await billingApi.mobileMoneyPayment(tx);
          if (cancelled) return;
          setPayment(data);
          if (data.status === 'accepted') {
            if (!refreshed.current) {
              refreshed.current = true;
              try { await useAuthStore.getState().refreshAccessToken(); }
              catch (err) { logger.warn('Post-payment token refresh failed', { error: String(err) }); }
              void useSubscriptionStore.getState().fetchStatus();
            }
            return;
          }
          if (data.status === 'refused') return;
        } catch (err) {
          if ((err as { response?: { status?: number } })?.response?.status === 404) { setNotFound(true); return; }
        }
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      }
    }
    void poll();
    return () => { cancelled = true; };
  }, [initialized, isAuthenticated, tx]);

  if (initialized && !isAuthenticated) {
    return <Shell><p className="text-muted-foreground">{t('Sign in to see your payment.')}</p><Button asChild><Link href="/login">{t('Sign in')}</Link></Button></Shell>;
  }
  if (!tx || notFound) {
    return <Shell><XCircle className="h-12 w-12 text-down" aria-hidden="true" /><p className="text-muted-foreground">{t('We could not find this payment.')}</p><Button asChild variant="outline"><Link href="/profile">{t('Go to your profile')}</Link></Button></Shell>;
  }
  if (payment?.status === 'accepted') {
    return (
      <Shell>
        <CheckCircle2 className="h-12 w-12 text-primary" aria-hidden="true" />
        <h1 className="text-2xl font-semibold"><VipText>{t('Payment received. You are VIP!')}</VipText></h1>
        {payment.passEndsAt && <p className="text-muted-foreground"><VipText>{t('Your VIP pass is valid until {date}.', { date: formatFullDate(payment.passEndsAt, dateLocale) })}</VipText></p>}
        <Button asChild><Link href="/matches">{t('See today’s matches')}</Link></Button>
      </Shell>
    );
  }
  if (payment?.status === 'refused') {
    return (
      <Shell>
        <XCircle className="h-12 w-12 text-down" aria-hidden="true" />
        <h1 className="text-2xl font-semibold">{t('Payment not completed')}</h1>
        <p className="text-muted-foreground"><VipText>{t('No money was taken for VIP. You can try again from your profile.')}</VipText></p>
        <Button asChild variant="outline"><Link href="/profile">{t('Go to your profile')}</Link></Button>
        <Link href="/contact" className="text-sm text-primary hover:underline">{t('Money was taken? Contact support')}</Link>
      </Shell>
    );
  }
  return (
    <Shell>
      <Loader2 className="h-10 w-10 animate-spin text-primary" aria-hidden="true" />
      <h1 className="text-2xl font-semibold">{t('Confirming your Mobile Money payment…')}</h1>
      <p className="max-w-md text-muted-foreground">
        {attempts >= MAX_ATTEMPTS
          ? t('Still waiting for the operator. If you approved the payment, VIP will be activated automatically within a few minutes.')
          : t('Approve the payment on your phone if you have not done so yet. This page updates by itself.')}
      </p>
      {attempts >= MAX_ATTEMPTS && <Link href="/contact" className="text-sm text-primary hover:underline">{t('Money was taken? Contact support')}</Link>}
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="flex min-h-[70vh] flex-col items-center justify-center gap-5 px-4 text-center">{children}</div>;
}

export default function MobileMoneyReturnPage() {
  return <Suspense fallback={<Shell><Loader2 className="h-10 w-10 animate-spin text-primary" aria-hidden="true" /></Shell>}><MobileMoneyReturn /></Suspense>;
}
