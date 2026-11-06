'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Check, Loader2, Lock } from 'lucide-react';
import { GoldBall, GoldButton, PitchBackground } from '@/components/brand';
import { useCardPass } from '@/components/billing/CardPassButton';
import { MobileMoneyButton } from '@/components/billing/MobileMoneyButton';
import { useAuth } from '@/hooks/useAuth';
import { useHydrated } from '@/hooks/useHydrated';
import { useLocale } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { cn } from '@/lib/utils';
import { MONTHLY_PRICE_USD, formatLongDate, formatPrice, vipUntil } from './vipOffer';

type Cell = boolean | string;
const ROWS: { label: string; free: Cell; vip: Cell }[] = [
  { label: tk('Picks of the day'), free: '1', vip: tk('Unlimited') },
  { label: tk('Signals per pick'), free: '3', vip: '10' },
  { label: tk('Markets analysed'), free: '2', vip: tk('All 18') },
  { label: tk('Detailed match analysis'), free: false, vip: true },
  { label: tk('Copy, save, share'), free: false, vip: true },
  { label: tk('Build your own analysis'), free: false, vip: true },
  { label: tk('Priority support'), free: false, vip: true },
];

const actionBase =
  'inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-btn px-6 text-[16px] font-bold transition-colors ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60';
const outlineAction = cn(actionBase, 'border-2 border-pitch bg-white text-pitch hover:bg-pitch/5 focus-visible:outline-pitch');

/** A formula as a ticket: the offer on top, a dashed tear line with a notch on each side, the action below. */
function Ticket({ tone, title, note, price, unit, children }: {
  tone: 'gold' | 'plain';
  title: string;
  note: string;
  price: string;
  unit: string;
  children: React.ReactNode;
}) {
  const gold = tone === 'gold';
  const edge = gold ? 'border-gold' : 'border-chalk-strong';
  return (
    <section
      aria-label={title}
      className={cn('relative overflow-hidden rounded-block border-[1.5px]', edge, gold ? 'bg-gold-bg shadow-gold' : 'bg-white')}
    >
      <div className="px-5 pb-5 pt-5">
        <h2 className="text-[18px] font-bold leading-tight text-ink">{title}</h2>
        <p className="mt-0.5 text-[14px] leading-snug text-ink-muted">{note}</p>
        <p className="mt-3 flex items-baseline gap-2">
          <span className="font-display text-[30px] font-bold leading-none tabular-nums text-pitch">{price}</span>
          <span className="text-[14px] text-ink-muted">{unit}</span>
        </p>
      </div>
      <div className="relative h-0" aria-hidden="true">
        <span className={cn('absolute -left-2 -top-2 h-4 w-4 rounded-full border-[1.5px] bg-white', edge)} />
        <span className={cn('absolute -right-2 -top-2 h-4 w-4 rounded-full border-[1.5px] bg-white', edge)} />
        <div className={cn('mx-4 border-t-[1.5px] border-dashed', edge)} />
      </div>
      <div className="px-5 pb-5 pt-5">{children}</div>
    </section>
  );
}

function Mark({ value }: { value: Cell }) {
  const { t } = useLocale();
  if (value === true) {
    return (
      <>
        <Check className="mx-auto h-5 w-5 text-gold-text" strokeWidth={2.4} aria-hidden="true" />
        <span className="sr-only">{t('included')}</span>
      </>
    );
  }
  if (value === false) {
    return (
      <>
        <span aria-hidden="true" className="text-ink-muted">–</span>
        <span className="sr-only">{t('not included')}</span>
      </>
    );
  }
  return <>{t(value)}</>;
}

/** The VIP page: what it adds, the two formulas, the comparison with the free plan. */
export function VipScreen() {
  const { t, intlLocale, dateLocale } = useLocale();
  const mounted = useHydrated();
  const { isAuthenticated } = useAuth();
  const { plan, loaded, subscription, vipPassUntil, isRedirecting, error, fetchStatus, startCheckout, openPortal, clearError } =
    useSubscriptionStore();
  const pass = useCardPass();

  // Only a signed-in visitor has a plan to check: an anonymous one always sees the formulas.
  useEffect(() => {
    if (isAuthenticated && !loaded) void fetchStatus();
  }, [isAuthenticated, loaded, fetchStatus]);

  const isVip = isAuthenticated && plan === 'vip';
  const checking = !mounted || (isAuthenticated && !loaded);
  const until = isVip ? vipUntil(subscription, vipPassUntil) : null;
  const canManage = isVip && !!subscription;
  const failure = error ?? pass.error;
  const passOffer = pass.offer?.enabled ? pass.offer : null;

  return (
    <div className="mx-auto w-full max-w-[560px] px-5 pb-10 pt-4">
      <PitchBackground className="h-[196px] rounded-hero shadow-hero">
        <div className="flex h-full items-center justify-center">
          <GoldBall size={156} />
        </div>
      </PitchBackground>

      <h1 className="mt-6 font-display text-[30px] font-bold leading-[1.12] text-ink">
        {t('All the analysis of every match, without limits.')}
      </h1>
      <p className="mt-2 text-[16px] leading-snug text-ink-muted">
        {t('The 18 markets, every signal and the detailed analysis, for every match of the day.')}
      </p>

      <div className="mt-6 flex flex-col gap-4">
        {checking ? (
          <div aria-hidden="true" className="h-[250px] animate-pulse rounded-block bg-muted" />
        ) : isVip ? (
          <section aria-label={t('Your VIP')} className="rounded-block border-[1.5px] border-gold bg-gold-bg p-5 shadow-gold">
            <p className="text-[18px] font-bold leading-snug text-ink">
              {until ? t('Your VIP is active until {date}.', { date: formatLongDate(until, dateLocale) }) : t('Your VIP is active.')}
            </p>
            {canManage && (
              <button
                type="button"
                onClick={() => void openPortal()}
                disabled={isRedirecting}
                className="mt-2 flex min-h-11 items-center gap-2 text-[16px] font-bold text-gold-text underline underline-offset-2 disabled:opacity-60"
              >
                {isRedirecting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {t('Manage my subscription')}
              </button>
            )}
          </section>
        ) : (
          <>
            <Ticket
              tone="gold"
              title={t('Monthly subscription')}
              note={t('Renewed every month, cancel anytime')}
              price={formatPrice(MONTHLY_PRICE_USD, 'USD', intlLocale)}
              unit={t('per month')}
            >
              {isAuthenticated ? (
                <GoldButton className="w-full" onClick={() => void startCheckout()} disabled={isRedirecting}>
                  {isRedirecting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : t('Upgrade to VIP')}
                </GoldButton>
              ) : (
                <GoldButton className="w-full" href="/register">{t('Upgrade to VIP')}</GoldButton>
              )}
            </Ticket>

            {passOffer && (
              <Ticket
                tone="plain"
                title={t('{days}-day pass', { days: passOffer.days })}
                note={t('One-off payment, no renewal')}
                price={formatPrice(passOffer.amount, passOffer.currency, intlLocale)}
                unit={t('one time')}
              >
                {isAuthenticated ? (
                  <button type="button" onClick={() => void pass.start()} disabled={pass.busy} className={outlineAction}>
                    {pass.busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    {t('Get the {days}-day pass', { days: passOffer.days })}
                  </button>
                ) : (
                  <Link href="/register" className={outlineAction}>{t('Get the {days}-day pass', { days: passOffer.days })}</Link>
                )}
              </Ticket>
            )}

            <MobileMoneyButton className="empty:hidden" />
          </>
        )}

        {failure && (
          <div role="alert" className="flex items-start justify-between gap-3 rounded-block border border-destructive/30 bg-destructive/10 p-4 text-[14px] text-destructive">
            <span>{t(failure)}</span>
            {error && (
              <button type="button" onClick={clearError} className="flex min-h-11 shrink-0 items-center font-bold underline">
                {t('Dismiss')}
              </button>
            )}
          </div>
        )}
      </div>

      <section aria-label={t('What is included')} className="mt-8">
        <table className="w-full border-collapse text-[15px]">
          <thead>
            <tr className="border-b border-ink text-left">
              <th scope="col" className="pb-2.5 text-[16px] font-bold text-ink">{t('What is included')}</th>
              <th scope="col" className="w-[76px] pb-2.5 text-center text-[14px] font-bold text-ink-muted">{t('Free')}</th>
              <th scope="col" className="w-[76px] pb-2.5 text-center text-[14px] font-bold text-gold-text">VIP</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.label} className="border-b border-chalk">
                <th scope="row" className="min-h-12 py-3 pr-2 text-left font-medium text-ink">{t(row.label)}</th>
                <td className="py-3 text-center font-medium tabular-nums text-ink-muted"><Mark value={row.free} /></td>
                <td className="py-3 text-center font-bold tabular-nums text-gold-text"><Mark value={row.vip} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <footer className="mt-6">
        <p className="flex items-center justify-center gap-2 text-[14px] font-medium text-ink">
          <Lock className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          {t('Secure payment by Stripe')}
        </p>
        <p className="mt-3 text-center text-[13px] leading-relaxed text-ink-muted">
          {t('Cancel any time: your VIP stays active until the end of the period you have paid for. 18+ only. Statistics for information only; OnzScore is not a betting service.')}
        </p>
      </footer>
    </div>
  );
}
