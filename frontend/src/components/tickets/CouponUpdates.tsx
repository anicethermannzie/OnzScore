'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ticketApi, type CouponAnnouncement, type WeekendTicket } from '@/lib/api';
import { useLocale } from '@/i18n/LocaleProvider';
import { cn } from '@/lib/utils';
import { PushOptIn } from '@/components/pwa/PushOptIn';

/** Public summaries always link to the complete record, including losses. */
export function CouponUpdates({ history = false, compact = false, invite = true }: { history?: boolean; compact?: boolean; invite?: boolean }) {
  const { t } = useLocale();
  const [event, setEvent] = useState<CouponAnnouncement | null>(null);
  const [results, setResults] = useState<WeekendTicket[]>([]);
  const [historyFailed, setHistoryFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      void ticketApi.announcements().then(({ data }) => {
      if (active) setEvent(data.events[0] ?? null);
    }).catch(() => {});
    if (history) void ticketApi.weekendResults().then(({ data }) => {
      if (active) { setResults(data.results); setHistoryFailed(false); }
    }).catch(() => { if (active) setHistoryFailed(true); });
    };
    refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [history]);
  return (
    <section className={cn('mx-3.5 mt-3 space-y-2 p-4', compact ? 'border-y border-chalk' : 'rounded-xl border border-chalk bg-surface')} aria-label={t('Combo updates')}>
      <h2 className="text-sm font-semibold text-ink">{t('Combo updates')}</h2>
      {event && <p className="text-sm text-ink-muted">
        {event.date} UTC · {event.kind === 'week_ticket' ? t('Week Ticket: all 9 selections confirmed.') :
          t('{won} of {total} combos completed successfully.', { won: event.won, total: event.total })}
      </p>}
      {!!event?.pending && <p className="text-sm text-ink-muted">{t('Other results are still pending.')}</p>}
      <Link href="/analyses#coupon-results" className="inline-flex min-h-11 items-center text-sm text-pitch underline underline-offset-4">
        {t('See the complete record, wins and losses')}
      </Link>
      {invite && <PushOptIn welcome={compact} compact={compact} />}
      {history && <div id="week-ticket-results" className="scroll-mt-24 border-t border-chalk pt-3">
        <h3 className="text-sm font-semibold text-ink">{t('Week Ticket results')}</h3>
        {results.length === 0 && <p className="mt-2 text-sm text-ink-muted">{t(historyFailed ? 'Week Ticket is unavailable right now.' : 'No settled Week Ticket yet.')}</p>}
        <ul className="divide-y divide-chalk">
          {results.map((result) => <li key={result.weekend_start} className="py-3 text-sm text-ink-muted">
            <p>{result.weekend_start} – {result.weekend_end} UTC</p>
            <p className="mt-1 font-semibold text-ink">{t(result.status === 'won' ? 'Won' : result.status === 'lost' ? 'Lost' : 'Void')} · {result.legs_won}/{result.legs_total}</p>
            <ul className="mt-2 space-y-1">{result.days.flatMap((day) => day.ticket?.legs ?? []).map((leg) =>
              <li key={leg.fixture_id}>{leg.match} · {t(leg.result === 'won' ? 'Won' : leg.result === 'lost' ? 'Lost' : 'Void')}</li>)}</ul>
          </li>)}
        </ul>
      </div>}
    </section>
  );
}
