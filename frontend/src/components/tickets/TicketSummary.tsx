'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTickets } from '@/hooks/useTickets';
import { ticketLabel } from '@/lib/tiers';
import { useSelectionLabel } from '@/i18n/selections';
import { CouponChance } from '@/components/common/PlainOdds';
import type { Ticket, TicketTierKey } from '@/types';
import { useT } from '@/i18n/LocaleProvider';

// ── Tier colour map ───────────────────────────────────────────────────────────

const TIER_STYLES: Record<TicketTierKey, {
  border:  string;
  text:    string;
  badgeBg: string;
  dot:     string;
}> = {
  ultra_safe: { border: 'border-l-emerald-500', text: 'text-primary', badgeBg: 'bg-primary/10 text-primary', dot: 'bg-primary' },
  safe:       { border: 'border-l-blue-500',    text: 'text-blue-400',    badgeBg: 'bg-blue-500/10 text-blue-400',       dot: 'bg-blue-500'    },
  moderate:   { border: 'border-l-hold',   text: 'text-hold',   badgeBg: 'bg-hold/10 text-hold',     dot: 'bg-hold'   },
  risky:      { border: 'border-l-down',     text: 'text-down',     badgeBg: 'bg-down/10 text-down',         dot: 'bg-down'     },
};

// ── Props ─────────────────────────────────────────────────────────────────────

interface TicketSummaryProps {
  ticket: Ticket;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function TicketSummary({ ticket }: TicketSummaryProps) {
  const t = useT();
  const sel = useSelectionLabel();
  const s = TIER_STYLES[ticket.tier] ?? TIER_STYLES.safe;
  const combinedPct = Math.round(ticket.combined_probability * 100);

  return (
    <div className={cn(
      'rounded-lg border border-border/60 border-l-4 bg-card/60 p-4',
      'hover:border-border hover:bg-card/80 transition-colors duration-200',
      s.border,
    )}>
      {/* Level + the chance that every pick comes in */}
      <div className="flex items-center justify-between mb-3">
        <span className={cn('text-xs font-semibold px-2 py-0.5 rounded-sm', s.badgeBg)}>
          {ticket.emoji} {t(ticketLabel(ticket))}
        </span>
        <span className={cn('text-xl font-bold tabular-nums text-right', s.text)}>
          {Math.round(ticket.combined_probability * 100)}{'\u00A0'}%
          <span className="block text-[12.5px] font-medium text-muted-foreground">{t('all picks together')}</span>
        </span>
      </div>

      {/* Top 2 legs preview */}
      <div className="space-y-1.5 mb-3">
        {ticket.legs.slice(0, 2).map((leg) => (
          <div key={leg.fixture_id} className="flex items-center gap-2">
            <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', s.dot)} />
            <span className="text-xs text-muted-foreground truncate">{leg.match}</span>
            <span className={cn('text-xs font-medium shrink-0', s.text)}>{sel(leg.selection)}</span>
          </div>
        ))}
        {ticket.legs.length > 2 && (
          <p className="text-xs text-muted-foreground pl-3.5">
            {t(ticket.legs.length - 2 > 1 ? '+{n} more picks' : '+{n} more pick', { n: ticket.legs.length - 2 })}
          </p>
        )}
      </div>

      {/* Footer: combined % + legs count */}
      <div className="flex items-center justify-between">
        <div className="text-xs text-muted-foreground">
          {t('{n} picks', { n: ticket.legs.length })} · <span className={s.text}>{t('{pct}% prob', { pct: combinedPct })}</span>
        </div>
      </div>
      {ticket.legs.length > 1 && <CouponChance p={ticket.combined_probability} legs={ticket.legs.length} className="mt-2" />}
    </div>
  );
}

// ── Section wrapper for the homepage (self-contained) ────────────────────────

export function TicketSummarySection() {
  const t = useT();
  const { tickets, isLoading } = useTickets();

  if (isLoading) {
    return (
      <section>
        <div className="flex items-center justify-between mb-4">
          <div><h2 className="section-title">🎯 {t("Today's coupons")}</h2><p className="mt-1 text-xs text-muted-foreground">{t('Ready-made combinations, from cautious to bold.')}</p></div>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 rounded-lg bg-muted/30 animate-live-pulse" />
          ))}
        </div>
      </section>
    );
  }

  if (tickets.length === 0) return null;

  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <div><h2 className="section-title">🎯 {t("Today's coupons")}</h2><p className="mt-1 text-xs text-muted-foreground">{t('Ready-made combinations, from cautious to bold.')}</p></div>
        <Link
          href="/picks"
          className="flex items-center gap-1 text-xs text-primary hover:underline shrink-0"
        >
          {t('View all')} <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {tickets.slice(0, 4).map((ticket) => (
          <Link key={ticket.id} href="/picks">
            <TicketSummary ticket={ticket} />
          </Link>
        ))}
      </div>
    </section>
  );
}


