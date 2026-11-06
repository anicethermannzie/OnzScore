'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { Check, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { useLocale, useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import { MobileMoneyButton, useMobileMoneyOffer } from '@/components/billing/MobileMoneyButton';
import { CardPassButton } from '@/components/billing/CardPassButton';

type Row = { label: string; free: boolean | string; vip: boolean | string };

const ROWS: Row[] = [
  { label: tk('AI signal sets per day'),          free: '1',  vip: tk('Unlimited') },
  { label: tk('Signals per set'),           free: '3',  vip: '10' },
  { label: tk('Markets'),                   free: '2',  vip: tk('All 18') },
  { label: tk('Match analysis breakdown'),  free: false, vip: true },
  { label: tk('Copy · save · share'),       free: false, vip: true },
  { label: tk('Build your own analysis'),    free: false, vip: true },
  { label: tk('Priority support'),          free: false, vip: true },
  { label: tk('Early access to new sports'), free: false, vip: true },
];

function Cell({ v }: { v: boolean | string }) {
  const t = useT();
  if (v === true) return <Check className="h-4 w-4 text-primary" aria-label={t('included')} />;
  // De-emphasized via a lighter stroke, not opacity: muted-foreground at /40
  // computed to ~1.9:1 against the panel, well under the 3:1 WCAG 1.4.11 floor
  // for a graphic that's actually conveying "not included," not decoration.
  // Full-opacity muted-foreground is ~6.2:1; the thinner stroke still reads as
  // the lesser mark next to Check's bolder, colored default weight.
  if (v === false) return <X className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} aria-label={t('not included')} />;
  return <span className="num text-xs text-foreground">{t(v)}</span>;
}

export function PricingSection() {
  const { t, intlLocale, locale } = useLocale();
  const { isAuthenticated } = useAuth();
  const { plan, loaded, isRedirecting, fetchStatus, startCheckout, error, clearError } = useSubscriptionStore();

  // Only a signed-in visitor has a plan to check — an anonymous one always
  // sees the sign-up CTA regardless of store state.
  useEffect(() => {
    if (isAuthenticated && !loaded) void fetchStatus();
  }, [isAuthenticated, loaded, fetchStatus]);

  const isVip = isAuthenticated && plan === 'vip';
  // Mobile Money first: most visitors in Côte d'Ivoire pay that way, in FCFA.
  const offer = useMobileMoneyOffer();
  const mmPrice = offer?.enabled
    ? new Intl.NumberFormat(intlLocale, { style: 'currency', currency: offer.currency, maximumFractionDigits: 0 }).format(offer.amount)
    : null;
  const mmDays = offer?.enabled ? offer.days : 0;

  return (
    <section id="pricing" className="py-20 bg-card border-t border-border scroll-mt-14">
      <div className="max-w-3xl mx-auto px-4 md:px-6">

        <div className="mb-10 space-y-2">
          <p className="section-title">{t('Pricing')}</p>
          <h2 className="font-mono text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            {t('Two tiers. Cancel anytime.')}
          </h2>
        </div>

        <div className="panel overflow-hidden">
          {/* header */}
          <div className="grid grid-cols-[1fr_auto_auto] items-end gap-4 border-b border-border p-4">
            <span className="label">{t('Plan')}</span>
            <div className="w-24 text-center">
              <p className="label mb-1">{t('Free')}</p>
              <p className="num text-lg font-bold text-foreground">0<span className="text-[11px] text-muted-foreground"> · {t('forever')}</span></p>
            </div>
            <div className="w-24 text-center">
              <p className="label mb-1 text-gold-text">VIP</p>
              {mmPrice && locale === 'en' ? (
                // English readers think in dollars: card price first, Mobile Money second.
                <>
                  <p className="num text-base font-bold leading-tight text-foreground">$5.99<span className="text-[11px] text-muted-foreground"> / {t('mo')}</span></p>
                  <p className="text-[10px] text-muted-foreground">{t('by card')}</p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">{t('or {price} · {days} days by Mobile Money', { price: mmPrice, days: mmDays })}</p>
                </>
              ) : mmPrice ? (
                <>
                  <p className="num text-base font-bold leading-tight text-foreground">{mmPrice}</p>
                  <p className="text-[10px] text-muted-foreground">{t('{days} days · Mobile Money', { days: mmDays })}</p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">{t('or $5.99/mo by card')}</p>
                </>
              ) : (
                <p className="num text-lg font-bold text-foreground">$5.99<span className="text-[11px] text-muted-foreground"> / {t('mo')}</span></p>
              )}
            </div>
          </div>

          {/* rows */}
          <div className="divide-y divide-border">
            {ROWS.map((r) => (
              <div key={r.label} className="grid grid-cols-[1fr_auto_auto] items-center gap-4 px-4 py-2.5">
                <span className="text-[13px] text-foreground/85">{t(r.label)}</span>
                <span className="w-24 flex justify-center"><Cell v={r.free} /></span>
                <span className={cn('w-24 flex justify-center', r.vip && 'bg-vip/[0.05]')}><Cell v={r.vip} /></span>
              </div>
            ))}
          </div>

          {/* actions */}
          <div className="grid grid-cols-[1fr_auto_auto] gap-4 border-t border-border p-4">
            <span />
            <Link
              href="/register"
              className="w-24 inline-flex items-center justify-center h-11 border border-border hover:border-muted-foreground/40 text-foreground font-mono text-[10px] uppercase tracking-label rounded transition-colors"
            >
              {t('Try free')}
            </Link>
            {isVip ? (
              <span className="w-24 inline-flex items-center justify-center h-11 bg-vip/10 text-gold-text border border-vip/40 font-semibold text-[10px] uppercase tracking-wider rounded">
                {t('Current plan')}
              </span>
            ) : isAuthenticated ? (
              // Signed in and on the free plan: skip registration and go
              // straight to Stripe Checkout. Payment happens only on the web
              // — see billingController.js — so this button has no mobile
              // equivalent; a future app links out to this same page instead.
              <button
                type="button"
                onClick={() => void startCheckout()}
                disabled={isRedirecting}
                className="w-24 inline-flex items-center justify-center h-11 bg-vip hover:brightness-110 disabled:opacity-60 text-vip-foreground font-semibold text-[10px] uppercase tracking-wider rounded transition"
              >
                {isRedirecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : t('Get VIP')}
              </button>
            ) : (
              <Link
                href="/register"
                className="w-24 inline-flex items-center justify-center h-11 bg-vip hover:brightness-110 text-vip-foreground font-semibold text-[10px] uppercase tracking-wider rounded transition"
              >
                {t('Get VIP')}
              </Link>
            )}
          </div>
          {error && (
            // A failed checkout used to fail silently: the button just came back.
            <div role="alert" className="flex items-start justify-between gap-3 border-t border-down/30 bg-down/10 p-4 text-sm text-down">
              <span>{t(error)}</span>
              <button type="button" onClick={clearError} className="shrink-0 text-xs underline">{t('Dismiss')}</button>
            </div>
          )}
          {!isVip && (
            // Not ready for a subscription? A one-off payment buys a few days of
            // VIP: by card now, by Mobile Money once it is live. Each button
            // hides itself while its offer is not configured.
            <div className="flex flex-col items-end gap-4 border-t border-border p-4">
              <CardPassButton className="items-end text-right" />
              <MobileMoneyButton className="items-end text-right" />
            </div>
          )}
        </div>

      </div>
    </section>
  );
}


