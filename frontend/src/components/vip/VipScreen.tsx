'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Loader2, Lock, Minus } from 'lucide-react';
import { TodayCoupons } from '@/components/analyses-screen/CouponRows';
import { WeekendTicketCard } from '@/components/tickets/WeekendTicketCard';
import { VipText } from '@/components/common/VipText';
import { MobileMoneyButton } from '@/components/billing/MobileMoneyButton';
import { BallIcon, GoldButton, PitchBackground } from '@/components/brand';
import { CalmNoticeGate } from '@/components/home-screen/CalmLine';
import { ListSkeleton, LoadError } from '@/components/home-screen/HomeStates';
import { MatchList } from '@/components/home-screen/MatchList';
import { buildDayTabs, groupByCompetition, type DayTab } from '@/components/home-screen/homeModel';
import { useHomeFeed } from '@/components/home-screen/useHomeFeed';
import { Block, StateBlock } from '@/components/screens/Block';
import { useAuth } from '@/hooks/useAuth';
import { useTickets } from '@/hooks/useTickets';
import { useLocale } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';
import { billingApi, type CardPassOffer } from '@/lib/api';
import { logger, userMessage } from '@/lib/logger';
import { cn } from '@/lib/utils';
import { useSubscriptionStore } from '@/stores/subscriptionStore';

type Tab = 'matches' | 'combos' | 'week';
const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch';
const pill = (active: boolean) => cn(
  'h-11 whitespace-nowrap rounded-full px-4 text-[15px] transition-colors motion-reduce:transition-none',
  focusRing,
  active ? 'bg-pitch font-bold text-white' : 'bg-sage font-medium text-ink-muted',
);
const sectionPill = 'h-auto min-h-11 min-w-0 whitespace-normal px-2 py-2 text-[13px] leading-tight sm:px-4 sm:text-[15px]';

/** How many analysed matches a free member sees before the plans. */
const FREE_EXAMPLES = 2;

type Row = { label: string; free: string | false; vip: string | true };
const ROWS: Row[] = [
  { label: tk('Selections of the day'), free: '1', vip: tk('Unlimited') },
  { label: tk('Signals per selection'), free: '3', vip: '10' },
  { label: tk('Markets analysed'), free: '2', vip: tk('All 18') },
  { label: tk('Detailed analysis of the match'), free: false, vip: true },
  { label: tk('Copy, save, share'), free: false, vip: true },
  { label: tk('Build your own analysis'), free: false, vip: true },
  { label: tk('Priority support'), free: false, vip: true },
];

/** The one-off pass, when the server offers it. Price and length always come from the server. */
function usePassOffer(): CardPassOffer | null {
  const [offer, setOffer] = useState<CardPassOffer | null>(null);
  useEffect(() => {
    let alive = true;
    billingApi.passOffer().then(({ data }) => { if (alive) setOffer(data); }).catch(() => { if (alive) setOffer({ enabled: false }); });
    return () => { alive = false; };
  }, []);
  return offer;
}

function Plans() {
  const { t, intlLocale } = useLocale();
  const { isAuthenticated } = useAuth();
  const { isRedirecting, startCheckout, error, clearError } = useSubscriptionStore();
  const pass = usePassOffer();
  const [passBusy, setPassBusy] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);
  const money = (amount: number, currency: string) => new Intl.NumberFormat(intlLocale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(amount);

  const buyPass = async () => {
    setPassBusy(true);
    setPassError(null);
    try {
      const { data } = await billingApi.createPassCheckoutSession();
      window.location.href = data.url;
    } catch (err) {
      logger.error('Failed to start card pass checkout', err);
      setPassError(userMessage(err, tk("Couldn't start checkout. Please try again.")));
      setPassBusy(false);
    }
  };

  const outline = cn('flex h-[52px] w-full items-center justify-center gap-2 rounded-btn border-[1.5px] border-gold bg-surface text-[16px] font-bold text-gold-text disabled:opacity-60', focusRing);

  return (
    <div id="plans" className="scroll-mt-20">
      <div className="mx-3.5 mt-3 overflow-hidden rounded-block shadow-hero">
        <PitchBackground orientation="wide" className="flex h-[176px] items-center justify-center">
          <div className="flex h-full items-center justify-center">
            <BallIcon size={92} fill="#E3BE62" patch="#7A5716" stroke="#7A5716" className="drop-shadow-[0_10px_14px_rgba(0,0,0,.35)]" />
          </div>
        </PitchBackground>
      </div>

      <div className="px-4 pt-5">
        <h2 className="font-display text-[28px] font-bold leading-[1.12] text-ink">{t('All the analysis of every match, without limit.')}</h2>
        <p className="mt-2 text-[16px] leading-relaxed text-ink-muted">{t('The 18 markets, all the signals and the detailed analysis, for every match of the day.')}</p>
      </div>

      {/* Monthly: the gold block */}
      <section aria-label={t('Monthly subscription')} className="mx-3.5 mt-4 overflow-hidden rounded-card border border-gold bg-gold-bg">
        <div className="flex items-start justify-between gap-3 px-4 pb-4 pt-4">
          <div className="min-w-0">
            <h3 className="text-[18px] font-bold text-gold-text">{t('Monthly subscription')}</h3>
            <p className="mt-0.5 text-[14.5px] leading-snug text-ink-muted">{t('Renewed every month, cancel at any time')}</p>
          </div>
          <p className="shrink-0 text-right">
            <span className="block text-[28px] font-bold leading-none tabular-nums text-gold-text">{money(5.99, 'USD')}</span>
            <span className="mt-1 block text-[13.5px] text-ink-muted">{t('per month')}</span>
          </p>
        </div>
        <div className="border-t border-dashed border-gold px-4 pb-4 pt-4">
          {isAuthenticated ? (
            <GoldButton onClick={() => void startCheckout()} disabled={isRedirecting} className="w-full">
              {isRedirecting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {t('Go VIP')}
            </GoldButton>
          ) : (
            <GoldButton href="/register" className="w-full">{t('Go VIP')}</GoldButton>
          )}
          {error && (
            <p role="alert" className="mt-3 text-[14px] text-down">
              {t(error)} <button type="button" onClick={clearError} className="underline">{t('Dismiss')}</button>
            </p>
          )}
        </div>
      </section>

      {/* One-off pass, only when the server offers it */}
      {pass?.enabled && (
        <section aria-label={t('{days}-day pass', { days: pass.days })} className="mx-3.5 mt-3 overflow-hidden rounded-card border border-[#B9C7C0] bg-surface">
          <div className="flex items-start justify-between gap-3 px-4 pb-4 pt-4">
            <div className="min-w-0">
              <h3 className="text-[18px] font-bold text-ink">{t('{days}-day pass', { days: pass.days })}</h3>
              <p className="mt-0.5 text-[14.5px] leading-snug text-ink-muted">{t('One payment, nothing renews')}</p>
            </div>
            <p className="shrink-0 text-right">
              <span className="block text-[28px] font-bold leading-none tabular-nums text-pitch">{money(pass.amount, pass.currency)}</span>
              <span className="mt-1 block text-[13.5px] text-ink-muted">{t('one time')}</span>
            </p>
          </div>
          <div className="border-t border-dashed border-[#B9C7C0] px-4 pb-4 pt-4">
            {isAuthenticated ? (
              <button type="button" onClick={() => void buyPass()} disabled={passBusy} className={outline}>
                {passBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {t('Take the {days}-day pass', { days: pass.days })}
              </button>
            ) : (
              <Link href="/register" className={outline}>{t('Take the {days}-day pass', { days: pass.days })}</Link>
            )}
            {passError && <p role="alert" className="mt-3 text-[14px] text-down">{t(passError)}</p>}
          </div>
        </section>
      )}

      {/* Mobile Money: shows itself only when the server has it configured */}
      <div className="mx-3.5 mt-3 empty:hidden"><MobileMoneyButton /></div>

      {/* What is included */}
      <section className="px-4 pt-6">
        <table className="w-full border-collapse text-[15.5px]">
          <thead>
            <tr className="border-b-[1.5px] border-ink text-left">
              <th scope="col" className="py-3 pr-2 text-[14.5px] font-bold text-ink">{t('What is included')}</th>
              <th scope="col" className="w-[76px] py-3 text-center text-[14.5px] font-bold text-ink">{t('Free')}</th>
              <th scope="col" className="w-[84px] py-3 text-center text-[14.5px] font-bold text-gold-text">VIP</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.label} className="border-b border-chalk">
                <th scope="row" className="py-4 pr-2 text-left font-normal text-ink">{t(row.label)}</th>
                <td className="py-4 text-center font-bold tabular-nums text-ink">
                  {row.free === false ? <><Minus className="mx-auto h-4 w-4 text-ink-muted" aria-hidden="true" /><span className="sr-only">{t('not included')}</span></> : row.free}
                </td>
                <td className="py-4 text-center font-bold tabular-nums text-gold-text">
                  {row.vip === true ? <><Check className="mx-auto h-5 w-5" strokeWidth={2.4} aria-hidden="true" /><span className="sr-only">{t('included')}</span></> : t(row.vip)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="px-5 pb-2 pt-6 text-center">
        <p className="flex items-center justify-center gap-2 text-[15px] font-bold text-pitch"><Lock className="h-4 w-4" aria-hidden="true" /> {t('Secure payment by Stripe')}</p>
        <p className="mx-auto mt-2 max-w-[40ch] text-[13.5px] leading-relaxed text-ink-muted">
          {t('You can cancel at any time from your profile. VIP stays active until the end of the paid period. 18+ only. Statistics for information only, with no guaranteed result.')}
        </p>
      </div>
    </div>
  );
}

/** The matches the model analysed, like the Matches list. A free member sees a few, then the plans. */
function VipMatches({ vip, signedIn }: { vip: boolean; signedIn: boolean }) {
  const { t } = useLocale();
  const tabs = useMemo(() => buildDayTabs().filter((tab) => tab.offset <= 1), []);
  const [offset, setOffset] = useState<DayTab['offset']>(0);
  const selected = tabs.find((tab) => tab.offset === offset) ?? tabs[1];
  const isToday = offset === 0;
  const feed = useHomeFeed(selected.date, isToday);
  const analysed = useMemo(() => feed.fixtures.filter((f) => feed.predictions.has(f.fixture.id)), [feed.fixtures, feed.predictions]);
  const shown = vip ? analysed : analysed.slice(0, FREE_EXAMPLES);
  const groups = useMemo(() => groupByCompetition(shown), [shown]);
  const label = (tab: DayTab) => (tab.offset === -1 ? t('Yesterday') : tab.offset === 0 ? t('Today') : t('Tomorrow'));

  return (
    <>
      <div role="group" aria-label={t('Choose a day')} className="flex gap-2 px-3.5 pt-3">
        {tabs.map((tab) => (
          <button key={tab.offset} type="button" aria-pressed={tab.offset === offset} onClick={() => setOffset(tab.offset)} className={pill(tab.offset === offset)}>
            {label(tab)}
          </button>
        ))}
      </div>

      {!isToday ? (
        // The model publishes its readings on the day of the match: nothing to list for another day.
        <StateBlock
          title={t('The model publishes its readings on the day of the match.')}
          text={offset < 0 ? t('Past results are in the model record.') : t('Come back tomorrow to see them.')}
          action={offset < 0 ? { label: t('See the model record'), href: '/track-record' } : { label: t('Back to today'), onClick: () => setOffset(0) }}
        />
      ) : feed.status === 'loading' ? <ListSkeleton groups={2} />
        : feed.status === 'error' ? <LoadError onRetry={feed.retry} />
          : analysed.length === 0 ? (
            <StateBlock title={t('No match analysed yet today.')} text={t('Readings appear as soon as the day’s matches have been studied.')} action={{ label: t("See today's matches"), href: '/' }} />
          ) : (
            <>
              <MatchList groups={groups} predictions={feed.predictions} hrefFor={(id) => (signedIn ? `/predictions/${id}` : '/register')} vip={vip} />
              {!vip && analysed.length > shown.length && (
                <p className="px-5 pt-2 text-[14.5px] leading-snug text-ink-muted">
                  {t('These are {shown} examples out of {total} matches analysed today. VIP members see them all.', { shown: shown.length, total: analysed.length })}
                </p>
              )}
            </>
          )}
    </>
  );
}

/**
 * VIP tab. Two views on top (the analysed matches, the day's combinations); below them, for anyone
 * who is not VIP, the plans as in the mock-up. A VIP member sees their plan instead of an offer.
 */
export function VipScreen() {
  const { t } = useLocale();
  const { isAuthenticated, user } = useAuth();
  const { plan, loaded, fetchStatus } = useSubscriptionStore();
  const [tab, setTab] = useState<Tab>('matches');
  const tickets = useTickets();

  useEffect(() => {
    if (isAuthenticated && !loaded) void fetchStatus();
  }, [isAuthenticated, loaded, fetchStatus]);

  const vip = isAuthenticated && (plan === 'vip' || user?.plan === 'vip');

  return (
    <div className="text-ink">
      <div role="group" aria-label={t('VIP sections')} className="grid grid-cols-2 gap-2 px-3.5 pt-3 sm:grid-cols-3">
        <button type="button" aria-pressed={tab === 'matches'} onClick={() => setTab('matches')} className={cn(pill(false), sectionPill, 'border border-gold text-gold-text', tab === 'matches' && 'bg-gold-bg font-bold')}><VipText>{t('VIP matches')}</VipText></button>
        <button type="button" aria-pressed={tab === 'combos'} onClick={() => setTab('combos')} className={cn(pill(tab === 'combos'), sectionPill)}>{t('Combinations of the day')}</button>
        <button type="button" aria-pressed={tab === 'week'} onClick={() => setTab('week')} className={cn(pill(false), sectionPill, 'col-span-2 border border-gold text-gold-text sm:col-span-1', tab === 'week' && 'bg-gold-bg font-bold')}>Week Ticket</button>
      </div>

      {tab === 'matches' && <VipMatches vip={vip} signedIn={isAuthenticated} />}
      {tab === 'week' && <div className="p-4"><WeekendTicketCard /></div>}
      {tab === 'combos' && (
        !tickets.isLoading && tickets.tickets.length === 0 && tickets.lockedTiers.length === 0 ? (
          <StateBlock title={t('No combination today.')} text={t('A combination only appears when enough of the day’s matches are clear enough for the model.')} action={{ label: t("See today's matches"), href: '/' }} />
        ) : (
          <Block as="div">
            <CalmNoticeGate><TodayCoupons signedIn={isAuthenticated} /></CalmNoticeGate>
          </Block>
        )
      )}

      {vip ? (
        <Block as="div" className="flex items-center justify-between gap-3 border-gold bg-gold-bg px-4 py-4">
          <p className="text-[15.5px] font-semibold text-ink"><VipText>{t('You are a VIP member: everything is open.')}</VipText></p>
          <Link href="/profile" className={cn('shrink-0 text-[15px] font-bold text-gold-text underline underline-offset-2', focusRing)}>{t('My plan')}</Link>
        </Block>
      ) : <Plans />}
    </div>
  );
}
