'use client';

import { useEffect, useState } from 'react';
import { Check, ChevronDown, Clock3, Minus, X } from 'lucide-react';
import { ticketApi, type CouponResult } from '@/lib/api';
import { useLocale } from '@/i18n/LocaleProvider';
import { TIER_LABELS } from '@/lib/tiers';
import type { TicketTierKey } from '@/types';
import { useSelectionLabel } from '@/i18n/selections';
import { cn } from '@/lib/utils';

const STYLE = {
  won: { icon: Check, cls: 'text-primary border-primary/40 bg-primary/[0.06]' },
  lost: { icon: X, cls: 'text-down border-down/40 bg-down/[0.06]' },
  void: { icon: Minus, cls: 'text-muted-foreground border-border' },
  pending: { icon: Clock3, cls: 'text-muted-foreground border-border' },
} as const;

function useStatusLabel() {
  const { t } = useLocale();
  return (s: keyof typeof STYLE) => (s === 'won' ? t('Won') : s === 'lost' ? t('Lost') : s === 'void' ? t('Void') : t('Pending'));
}

/**
 * Past coupons and how they ended — losses included. Coupons are locked at
 * their first kick-off and graded from the final score, so this is the
 * record of exactly what was published.
 */
export function CouponResults({ days = 7, compact = false }: { days?: number; compact?: boolean }) {
  const { t, intlLocale } = useLocale();
  const selection = useSelectionLabel();
  const statusLabel = useStatusLabel();
  const [results, setResults] = useState<CouponResult[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    ticketApi.results(days).then(({ data }) => { if (alive) setResults(data.results); }).catch(() => { if (alive) setResults([]); });
    return () => { alive = false; };
  }, [days]);

  if (!results || results.length === 0) return null;
  const settled = results.filter((r) => r.status === 'won' || r.status === 'lost');
  const won = settled.filter((r) => r.status === 'won').length;
  const shown = compact ? results.slice(0, 4) : results;

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title">{t('Results of our last coupons')}</h2>
        {settled.length > 0 && <p className="text-xs text-muted-foreground">{t('{won} won out of {total}', { won, total: settled.length })}</p>}
      </div>
      <ul className="mt-3 space-y-2">
        {shown.map((r) => {
          const S = STYLE[r.status];
          const key = `${r.date}-${r.ticket.tier}`;
          const day = new Date(`${r.date}T12:00:00Z`).toLocaleDateString(intlLocale, { weekday: 'short', day: 'numeric', month: 'short' });
          return (
            <li key={key} className={cn('rounded-lg border', S.cls)}>
              <button type="button" onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key}
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm">
                <S.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="font-semibold">{statusLabel(r.status)}</span>
                <span className="text-foreground">{t(TIER_LABELS[r.ticket.tier as TicketTierKey] ?? r.ticket.name)}</span>
                <span className="num text-xs text-muted-foreground">{t('odds {odds}', { odds: r.ticket.combined_odds.toFixed(2) })}</span>
                <span className="ml-auto text-xs text-muted-foreground">{day}</span>
                <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', open === key && 'rotate-180')} aria-hidden="true" />
              </button>
              {open === key && (
                <ul className="space-y-1 border-t border-border/60 px-3 py-2 text-xs">
                  {r.ticket.legs.map((leg) => {
                    const L = STYLE[leg.result];
                    return (
                      <li key={leg.fixture_id} className="flex items-center gap-2">
                        <L.icon className={cn('h-3.5 w-3.5 shrink-0', L.cls.split(' ')[0])} aria-label={statusLabel(leg.result)} />
                        <span className="truncate text-foreground">{leg.match}</span>
                        <span className="ml-auto truncate text-muted-foreground">{selection(leg.selection)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
