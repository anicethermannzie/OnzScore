'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { Lock } from 'lucide-react';
import { ListSkeleton } from '@/components/home-screen/HomeStates';
import { useTickets } from '@/hooks/useTickets';
import { ticketApi, type CouponResult, type WeekendDayStatus, type WeekendTicket } from '@/lib/api';
import { TIER_LABELS, ticketLabel } from '@/lib/tiers';
import { useLocale } from '@/i18n/LocaleProvider';
import { useSelectionLabel } from '@/i18n/selections';
import { cn } from '@/lib/utils';
import type { TicketTierKey } from '@/types';

const TIERS: TicketTierKey[] = ['ultra_safe', 'safe', 'moderate', 'risky'];
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const rowLink =
  'flex min-h-[72px] items-center gap-3 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pitch';

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="px-5 pb-2 pt-6">
      <h2 className="text-[16px] font-bold leading-tight text-ink">{title}</h2>
      {hint && <p className="mt-0.5 text-[13.5px] leading-tight text-ink-muted">{hint}</p>}
      <ul className="mt-2 border-t border-chalk">{children}</ul>
    </section>
  );
}

const Row = ({ children }: { children: React.ReactNode }) => <li className="border-b border-chalk last:border-b-0">{children}</li>;

/** A coupon's chance that every pick comes in, as a figure on the right of a row. */
function Chance({ pct }: { pct: number }) {
  const { t, locale } = useLocale();
  return (
    <span className="shrink-0 text-right">
      <span className="block text-[20px] font-bold leading-none tabular-nums text-pitch">{pct}{locale === 'fr' ? ' ' : ''}%</span>
      <span className="mt-1 block text-[13px] leading-none text-ink-muted">{t('all picks together')}</span>
    </span>
  );
}

/** Today's ready-made coupons: one row per tier. Tiers the plan does not include link to /vip. */
export function TodayCoupons({ signedIn }: { signedIn: boolean }) {
  const { t } = useLocale();
  const { tickets, isLoading, lockedTiers } = useTickets();
  if (isLoading) return <ListSkeleton groups={1} rows={3} />;
  const locked = TIERS.filter((tier) => lockedTiers.includes(tier) && !tickets.some((x) => x.tier === tier));
  if (tickets.length === 0 && locked.length === 0) return null;
  const href = signedIn ? '/picks' : '/register';

  return (
    <Section title={t("Today's coupons")} hint={t('Today’s picks, from the most cautious to the boldest.')}>
      {tickets.slice(0, 4).map((ticket) => (
        <Row key={ticket.id}>
          <Link href={href} className={rowLink}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold text-ink">{t(ticketLabel(ticket))}</span>
              <span className="block truncate text-[13.5px] text-ink-muted">
                {t('{n} picks', { n: ticket.legs.length })}
                {ticket.legs.length > 0 ? ` · ${ticket.legs.slice(0, 2).map((leg) => leg.match).join(' · ')}` : ''}
              </span>
            </span>
            <Chance pct={Math.round(ticket.combined_probability * 100)} />
          </Link>
        </Row>
      ))}
      {locked.map((tier) => (
        <Row key={tier}>
          <Link href="/vip" className={rowLink}>
            <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-ink">{t(TIER_LABELS[tier])}</span>
            <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-bold text-gold-text">
              <Lock className="h-4 w-4" aria-hidden="true" />VIP
            </span>
          </Link>
        </Row>
      ))}
    </Section>
  );
}

const OVERALL: Record<WeekendTicket['status'], string> = {
  on_track: 'On track', won: 'Won', lost: 'Lost', pending: 'In play', void: 'Void', none: 'No ticket',
};
const DAY: Record<WeekendDayStatus, string> = {
  won: 'All 3 won', lost: 'Lost', void: 'Void', pending: 'In play', upcoming: 'Published that day', none: 'Not enough matches that day',
};

/** The Friday-to-Sunday ticket: a header row, then one row per day with its matches. VIP only in full. */
export function WeekendRows({ signedIn }: { signedIn: boolean }) {
  const { t, dateLocale } = useLocale();
  const selection = useSelectionLabel();
  const [data, setData] = useState<WeekendTicket | null>(null);

  useEffect(() => {
    let alive = true;
    ticketApi.weekend().then(({ data: d }) => { if (alive) setData(d); }).catch(() => { /* the section simply stays hidden */ });
    return () => { alive = false; };
  }, []);

  if (!data || data.status === 'none') return null;
  const pct = data.combined_probability !== null ? Math.round(data.combined_probability * 100) : null;
  const limited = data.limited || !signedIn;
  // "0 won out of 0" says nothing: until a day has been graded, say when the first result comes.
  const hasResult = data.days.some((day) => day.status === 'won' || day.status === 'lost');

  return (
    <Section title={t('Weekend ticket')} hint={t('3 matches a day, Friday to Sunday. Come back each day to follow it.')}>
      <Row>
        <Link href={limited ? '/vip' : '/picks'} className={rowLink}>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-[15px] font-bold text-ink">
              {t(OVERALL[data.status])}
              <span className="text-[13.5px] font-bold text-gold-text">VIP</span>
            </span>
            <span className="block text-[13.5px] text-ink-muted">
              {hasResult ? t('{won} won out of {total}', { won: data.legs_won, total: data.legs_total }) : t('First results on Friday evening.')}
            </span>
          </span>
          {pct !== null && <Chance pct={pct} />}
        </Link>
      </Row>
      {data.days.map((day) => (
        <Row key={day.date}>
          <div className="flex min-h-[72px] items-start gap-3 py-3">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold text-ink">{capitalize(format(parseISO(day.date), 'EEEE d MMM', { locale: dateLocale }))}</span>
              <span className="block text-[13.5px] text-ink-muted">{t(DAY[day.status])}</span>
              {day.ticket?.legs.map((leg) => (
                <span key={leg.fixture_id} className="mt-1 block truncate text-[13.5px] text-ink">
                  {leg.match} <span className="text-ink-muted">· {selection(leg.selection)}</span>
                </span>
              ))}
            </span>
          </div>
        </Row>
      ))}
    </Section>
  );
}

const RESULT_LABEL = { won: 'Won', lost: 'Lost', void: 'Void', pending: 'Pending' } as const;
const RESULT_COLOR = { won: 'text-pitch', lost: 'text-destructive', void: 'text-ink-muted', pending: 'text-ink-muted' } as const;

/** Past coupons and how they ended, losses included. */
export function ResultRows({ days = 3 }: { days?: number }) {
  const { t, intlLocale } = useLocale();
  const [results, setResults] = useState<CouponResult[] | null>(null);

  useEffect(() => {
    let alive = true;
    ticketApi.results(days).then(({ data }) => { if (alive) setResults(data.results); }).catch(() => { if (alive) setResults([]); });
    return () => { alive = false; };
  }, [days]);

  if (!results || results.length === 0) return null;
  const settled = results.filter((r) => r.status === 'won' || r.status === 'lost');
  const won = settled.filter((r) => r.status === 'won').length;

  return (
    <Section
      title={t('Results of our last coupons')}
      hint={settled.length > 0 ? t('{won} won out of {total}', { won, total: settled.length }) : undefined}
    >
      {results.slice(0, 6).map((r) => (
        <Row key={`${r.date}-${r.ticket.tier}`}>
          <div className="flex min-h-[72px] items-center gap-3 py-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold text-ink">{t(TIER_LABELS[r.ticket.tier as TicketTierKey] ?? r.ticket.name)}</span>
              <span className="block truncate text-[13.5px] text-ink-muted">
                {new Date(`${r.date}T12:00:00Z`).toLocaleDateString(intlLocale, { weekday: 'short', day: 'numeric', month: 'short' })}
                {` · ${r.ticket.legs.map((leg) => leg.match).slice(0, 2).join(' · ')}`}
              </span>
            </span>
            <span className={cn('shrink-0 text-[15px] font-bold', RESULT_COLOR[r.status])}>{t(RESULT_LABEL[r.status])}</span>
          </div>
        </Row>
      ))}
    </Section>
  );
}
