'use client';

import { Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TIER_LABELS } from '@/lib/tiers';
import type { Ticket, TicketTierKey } from '@/types';
import { useT } from '@/i18n/LocaleProvider';
import { tk } from '@/i18n/translate';

// ── Tier config — one signal colour per confidence band ─────────────────────

export const TIER_META: Record<TicketTierKey, {
  label:        string;
  range:        string;
  dot:          string;   // colour chip
  color:        string;
  emoji:        string;    // kept for back-compat (ticket copy text, legacy views)
  activeColor:  string;
  activeBorder: string;
}> = {
  ultra_safe: { label: TIER_LABELS.ultra_safe, range: tk('~2x combined odds'), dot: 'bg-up',            color: 'text-up',        emoji: '🟢', activeColor: 'bg-up/10',        activeBorder: 'border-b-2 border-up' },
  safe:       { label: TIER_LABELS.safe, range: tk('~6x combined odds'), dot: 'bg-foreground/60', color: 'text-foreground', emoji: '🔵', activeColor: 'bg-muted',       activeBorder: 'border-b-2 border-foreground/40' },
  moderate:   { label: TIER_LABELS.moderate, range: tk('~12x combined odds'), dot: 'bg-hold',          color: 'text-hold',      emoji: '🟡', activeColor: 'bg-hold/10',      activeBorder: 'border-b-2 border-hold' },
  risky:      { label: TIER_LABELS.risky, range: tk('12x+ combined odds'), dot: 'bg-down',          color: 'text-down',      emoji: '🔴', activeColor: 'bg-down/10',      activeBorder: 'border-b-2 border-down' },
};

interface TierSelectorProps {
  tickets:      Ticket[];
  selectedTier: TicketTierKey | 'all';
  onSelect:     (tier: TicketTierKey | 'all') => void;
  /** Tiers shown with a VIP lock instead of a count (free viewers). */
  lockedTiers?: TicketTierKey[];
}

export function TierSelector({ tickets, selectedTier, onSelect, lockedTiers = [] }: TierSelectorProps) {
  const t = useT();
  const countForTier = (tier: TicketTierKey) => tickets.filter((t) => t.tier === tier).length;

  const tiers: Array<{ key: TicketTierKey | 'all'; label: string; sub: string; dot?: string; color?: string; count?: number }> = [
    { key: 'all', label: t('All profiles'), sub: t('{n} signal sets', { n: tickets.length }) },
    ...Object.entries(TIER_META).map(([key, m]) => ({
      key:   key as TicketTierKey,
      label: t(m.label),
      sub:   t(m.range),
      dot:   m.dot,
      color: m.color,
      count: countForTier(key as TicketTierKey),
    })),
  ];

  return (
    <div className="overflow-x-auto -mx-4 px-4 scrollbar-none">
      <div className="flex min-w-max border border-border rounded-lg divide-x divide-border overflow-hidden">
        {tiers.map(({ key, label, sub, dot, color, count }) => {
          const isActive = selectedTier === key;
          return (
            <button
              key={key}
              onClick={() => onSelect(key)}
              className={cn(
                'flex flex-col items-start gap-1 px-4 py-2.5 min-w-[128px] text-left transition-colors',
                isActive ? 'bg-muted' : 'bg-card hover:bg-muted/40'
              )}
            >
              <span className="flex items-center gap-1.5">
                {dot && <span className={cn('h-1.5 w-1.5 rounded-sm', dot)} />}
                <span className={cn('font-mono text-[11px] font-semibold uppercase tracking-wide', isActive && color ? color : 'text-foreground')}>
                  {label}
                </span>
                {key !== 'all' && lockedTiers.includes(key) ? (
                  <span className="inline-flex items-center gap-0.5 rounded bg-vip/15 px-1 font-mono text-[9px] font-semibold text-gold-text"><Lock className="h-2.5 w-2.5" />VIP</span>
                ) : typeof count === 'number' && (
                  <span className="num text-[10px] text-muted-foreground">({count})</span>
                )}
              </span>
              <span className="label normal-case tracking-normal text-muted-foreground/70">{sub}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

