'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { CalendarDays, Check, Clock3, Crown, Lock, Minus, X } from 'lucide-react';
import { VipText } from '@/components/common/VipText';
import { CardPassButton } from '@/components/billing/CardPassButton';
import { ticketApi, type WeekendDayStatus, type WeekendLeg, type WeekendTicket } from '@/lib/api';
import { useLocale } from '@/i18n/LocaleProvider';
import { useSelectionLabel } from '@/i18n/selections';
import { cn } from '@/lib/utils';

const LEG = {
  won: { icon: Check, cls: 'text-primary' },
  lost: { icon: X, cls: 'text-down' },
  void: { icon: Minus, cls: 'text-muted-foreground' },
  pending: { icon: Clock3, cls: 'text-muted-foreground' },
} as const;

const OVERALL: Record<WeekendTicket['status'], { label: string; cls: string }> = {
  on_track: { label: 'On track', cls: 'border-primary/40 bg-primary/10 text-primary' },
  won: { label: 'Won', cls: 'border-primary/40 bg-primary/10 text-primary' },
  lost: { label: 'Lost', cls: 'border-down/40 bg-down/10 text-down' },
  pending: { label: 'In play', cls: 'border-border text-muted-foreground' },
  void: { label: 'Void', cls: 'border-border text-muted-foreground' },
  none: { label: 'No ticket', cls: 'border-border text-muted-foreground' },
};

const DAY: Record<WeekendDayStatus, { label: string; cls: string }> = {
  won: { label: 'All 3 won', cls: 'text-primary' },
  lost: { label: 'Lost', cls: 'text-down' },
  void: { label: 'Void', cls: 'text-muted-foreground' },
  pending: { label: 'In play', cls: 'text-muted-foreground' },
  upcoming: { label: 'Published before the first kick-off', cls: 'text-muted-foreground' },
  none: { label: 'Not enough matches that day', cls: 'text-muted-foreground' },
};

/**
 * The weekend ticket: 3 matches a day, Friday to Sunday. Each day is published
 * the same day, frozen at its first kick-off and graded from the final scores,
 * so the user comes back each day to see if the ticket is still on track.
 */
export function WeekendTicketCard() {
  const { t, dateLocale } = useLocale();
  const selection = useSelectionLabel();
  const [data, setData] = useState<WeekendTicket | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let alive = true;
    ticketApi.weekend()
      .then(({ data: d }) => { if (alive) setData(d); })
      .catch(() => { if (alive) setUnavailable(true); });
    return () => { alive = false; };
  }, []);

  if (!data) return <p className="py-4 text-sm text-muted-foreground" role="status">{t(unavailable ? 'Week Ticket is unavailable right now.' : 'Loading...')}</p>;
  const overall = OVERALL[data.status];

  return (
    <section className="space-y-3" id="weekend-ticket">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="section-title flex items-center gap-2"><CalendarDays className="h-4 w-4 text-vip" aria-hidden="true" />Week Ticket<span className="rounded bg-vip/15 px-1.5 py-0.5 tabular-nums text-[13px] font-semibold text-vip">VIP</span></h2>
          <p className="mt-1 text-xs text-muted-foreground">{t('9 selections, Friday to Sunday (UTC): a win, both teams to score and over 2.5 goals each day. Frozen before the first kick-off.')}</p>
        </div>
        <span className={cn('shrink-0 rounded-full border px-2.5 py-1 text-[13px] font-semibold  ', overall.cls)}>{t(overall.label)}</span>
      </div>

      <div className="rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 text-xs text-muted-foreground">
          <span>{t('{won} of {total} matches won', { won: data.legs_won, total: data.legs_total })}</span>
          {data.combined_probability !== null && (
            <span>{t('All legs: {p}% chance', { p: (data.combined_probability * 100).toFixed(1) })}</span>
          )}
        </div>

        <ol className="divide-y divide-border">
          {data.days.map((day) => {
            const ds = DAY[day.status];
            return (
              <li key={day.date} className="px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold first-letter:">{format(parseISO(day.date), t('EEEE d MMMM'), { locale: dateLocale })}</span>
                  <span className={cn('text-xs font-medium', ds.cls)}>{t(ds.label)}</span>
                </div>
                {day.ticket && data.limited && day.ticket.legs.length === 0 && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Lock className="h-3.5 w-3.5 text-vip" aria-hidden="true" />
                    {t('{n} matches · {won} won so far', { n: day.ticket.leg_count ?? 0, won: day.ticket.legs_won ?? 0 })}
                  </p>
                )}
                {day.ticket && day.ticket.legs.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {day.ticket.legs.map((leg) => <LegRow key={leg.fixture_id} leg={leg} selection={selection(leg.selection)} />)}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
        {data.limited && (
          <div className="border-t border-border p-4">
            <p className="text-sm text-muted-foreground"><VipText>{t('The matches and picks of the weekend ticket are reserved for VIP.')}</VipText></p>
            <Link href="/vip" className="mt-3 inline-flex items-center gap-2 rounded-lg bg-vip px-4 py-2.5 text-sm font-semibold text-vip-foreground transition hover:brightness-110">
              <Crown className="h-4 w-4" aria-hidden="true" /> {t('See the weekend ticket')}
            </Link>
            <CardPassButton className="mt-3" />
          </div>
        )}
      </div>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        {t('Model estimates, not a sure thing: the more matches in a ticket, the lower the chance that all of them come in.')}
      </p>
    </section>
  );
}

function LegRow({ leg, selection }: { leg: WeekendLeg; selection: string }) {
  const { t } = useLocale();
  const L = LEG[leg.result] ?? LEG.pending;
  return (
    <li>
      <Link href={`/predictions/${leg.fixture_id}`} className="flex min-h-11 items-center gap-2 rounded-md px-1 py-2 text-sm hover:bg-muted/50">
        <L.icon className={cn('h-4 w-4 shrink-0', L.cls)} aria-label={t(leg.result === 'won' ? 'Won' : leg.result === 'lost' ? 'Lost' : leg.result === 'void' ? 'Void' : 'Pending')} />
        <span className="min-w-0 flex-1 break-words">
          <span className="block">{leg.match}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{selection}</span>
        </span>
        <span className="num w-9 shrink-0 text-right text-xs text-muted-foreground">{Math.round(leg.probability * 100)}%</span>
      </Link>
    </li>
  );
}
