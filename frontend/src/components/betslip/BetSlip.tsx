'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { useT } from '@/i18n/LocaleProvider';
import { useMarketLabel } from '@/i18n/marketLabels';
import { X, Copy, Check, ChevronUp, Trash2 } from 'lucide-react';
import { useBetSlipStore } from '@/stores/betSlipStore';
import { useWellbeing } from '@/hooks/useWellbeing';
import { CouponAdvice } from '@/components/coupons/CouponAdvice';

// Component and store keep their internal names (see README "Naming"); the
// user-facing surface is "My Picks". There is no stake or payout here — a pick
// list is analysis, not a wager, so the old stake/payout/place-bet controls
// are gone rather than reworded.
export function BetSlip() {
  const pathname = usePathname();
  const t = useT();
  const ml = useMarketLabel();
  const {
    selections,
    isExpanded,
    removeSelection,
    clearAll,
    toggleExpanded,
    calculateCombinedOdds,
    copySelectionsToClipboard,
    saveTicketToHistory,
    isSaving,
  } = useBetSlipStore();

  const [copied, setCopied] = useState(false);
  const { calm } = useWellbeing();

  const count = selections.length;

  // The picks page has its own signal set builder.
  if (pathname === '/picks') return null;
  if (count === 0) return null;
  if (calm) return null; // mode calme: no coupon building

  const combinedOdds = calculateCombinedOdds();
  // The model's own probabilities, not 1/price (which includes a margin).
  const combinedProbability = useBetSlipStore.getState().combinedProbability();


  const handleCopy = () => {
    copySelectionsToClipboard();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = () => {
    // saveTicketToHistory() raises a toast that outlives this panel, which
    // closes the instant the selection list it was called from empties.
    void saveTicketToHistory();
  };

  return (
    <>
      {/* ── COLLAPSED BAR ── */}
      {!isExpanded && (
        <div
          onClick={toggleExpanded}
          className="fixed bottom-[calc(96px+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 w-[92%] max-w-lg z-50 bg-card border border-primary/40 hover:border-primary/60 rounded-lg cursor-pointer p-4 flex items-center justify-between text-sm transition-colors select-none"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              {count}
            </span>
            <span className="font-bold text-foreground uppercase tracking-wider text-xs">{t('My coupon')}</span>
          </div>

          <div className="text-foreground text-xs font-semibold">
            {t('Combined probability')}{' '}
            <span className="font-bold text-primary">{(combinedProbability * 100).toFixed(0)}%</span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className="px-2 py-0.5 rounded border border-primary/40 bg-primary/15 text-xs font-bold text-primary"
              title={t('Combined model profile')}
            >
              {combinedOdds.toFixed(2)}
            </span>
            <ChevronUp className="h-4 w-4 text-primary" />
          </div>
        </div>
      )}

      {/* ── EXPANDED PANEL ── */}
      {isExpanded && (
        <div className="fixed inset-0 z-50 bg-background flex items-end justify-center">
          <div className="absolute inset-0 cursor-pointer" onClick={toggleExpanded} />

          <div className="relative w-full max-w-lg bg-card border-t border-border rounded-t-3xl flex flex-col max-h-[85vh] animate-in slide-in-from-bottom duration-250">

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-foreground tracking-wide">{t('My coupon')}</h2>
                <span className="text-xs bg-muted text-foreground/80 font-bold px-2 py-0.5 rounded-sm">
                  {t(count > 1 ? '{n} picks' : '{n} pick', { n: count })}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={clearAll}
                  className="text-xs font-bold text-muted-foreground hover:text-down flex items-center gap-1 transition-colors"
                >
                  <Trash2 className="h-3 w-3" /> {t('Clear All')}
                </button>
                <button
                  onClick={toggleExpanded}
                  className="p-1 rounded-full hover:bg-muted text-muted-foreground transition-colors"
                  aria-label={t('Close my coupon')}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Picks list */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {selections.map((s) => (
                <div
                  key={s.id}
                  className="bg-card border border-border p-3.5 rounded-lg flex items-center justify-between gap-3 hover:border-border transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-bold text-foreground truncate">{s.matchName}</p>
                    <p className="text-[11px] font-medium text-muted-foreground">
                      {ml(s.market)} · <span className="text-primary font-semibold">{ml(s.selection)}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className="text-xs font-bold text-primary border border-primary/20 bg-primary/5 px-2 py-0.5 rounded"
                      title={t('Market odds')}
                    >
                      {s.odds.toFixed(2)}
                    </span>
                    <button
                      onClick={() => removeSelection(s.id)}
                      className="p-1 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                      aria-label={t('Remove {item}', { item: ml(s.selection) })}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {/* The model reads the coupon while it is built. */}
              <CouponAdvice />
            </div>

            {/* Summary */}
            <div className="border-t border-border bg-background p-6 space-y-4 shrink-0">
              <div className="space-y-2 text-xs font-bold text-muted-foreground px-1">
                <div className="flex justify-between">
                  <span>{t('Combined odds')}</span>
                  <span className="text-foreground font-bold text-sm">{combinedOdds.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-baseline">
                  <span>{t('Combined probability')}</span>
                  <span className="text-primary font-bold text-base">{(combinedProbability * 100).toFixed(0)}%</span>
                </div>
              </div>

              <div className="grid grid-cols-5 gap-2 pt-2">
                <button
                  onClick={handleCopy}
                  type="button"
                  className="col-span-1 flex items-center justify-center p-3 rounded-lg border border-border hover:bg-muted text-foreground/80 transition-colors"
                  title={t('Copy picks as text')}
                >
                  {copied ? <Check className="h-4 w-4 text-primary" /> : <Copy className="h-4 w-4" />}
                </button>
                <button
                  onClick={handleSave}
                  type="button"
                  disabled={isSaving}
                  className="col-span-4 py-3 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-60 text-primary-foreground font-bold tracking-wide text-sm uppercase transition-colors"
                >
                  {isSaving ? t('Saving…') : t('Save my coupon')}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </>
  );
}


