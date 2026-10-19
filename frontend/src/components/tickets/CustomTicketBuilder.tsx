'use client';

import React, { useState } from 'react';
import { Copy, Check, Trash2, Bookmark, Info, Sparkles } from 'lucide-react';
import { CouponAdvice } from '@/components/coupons/CouponAdvice';
import { useBetSlipStore } from '@/stores/betSlipStore';
import { cn } from '@/lib/utils';
import { TIER_LABELS } from '@/lib/tiers';
import { useT } from '@/i18n/LocaleProvider';
import { useMarketLabel } from '@/i18n/marketLabels';

export function CustomTicketBuilder() {
  const t = useT();
  const ml = useMarketLabel();
  const {
    selections,
    removeSelection,
    clearAll,
    calculateCombinedOdds,
    calculateRiskLevel,
    combinedProbability,
    formatTicketAsText,
    saveTicketToHistory,
    isSaving,
  } = useBetSlipStore();

  const [copied, setCopied] = useState(false);

  const legsCount = selections.length;
  const combinedOdds = calculateCombinedOdds();
  const combinedProb = combinedProbability();
  const riskLevel = calculateRiskLevel(combinedProb);

  const riskMeta = {
    ultra_safe: { label: TIER_LABELS.ultra_safe, emoji: '🟢', color: 'text-primary bg-primary/10 border-primary/20' },
    safe: { label: TIER_LABELS.safe, emoji: '🔵', color: 'text-blue-400 bg-blue-500/10 border-blue-500/20' },
    moderate: { label: TIER_LABELS.moderate, emoji: '🟡', color: 'text-hold bg-hold/10 border-hold/20' },
    risky: { label: TIER_LABELS.risky, emoji: '🔴', color: 'text-down bg-down/10 border-down/20' },
  };

  const handleCopy = () => {
    const text = formatTicketAsText();
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleSave = () => {
    // Raises a toast that outlives this component: saveTicketToHistory()
    // clears the selection list synchronously, which swaps this component to
    // its empty-state branch in the same render — any local "saved" flag
    // would never get a chance to paint.
    void saveTicketToHistory();
  };

  if (legsCount === 0) {
    return (
      <div className="bg-card/30 border-2 border-dashed border-primary/30 rounded-lg p-8 text-center flex flex-col items-center justify-center min-h-[350px] transition-colors duration-150">
        <div className="h-12 w-12 rounded-full bg-primary/10 border border-primary/25 flex items-center justify-center text-primary mb-4 animate-live-pulse">
          <Sparkles className="h-5 w-5" />
        </div>
        <h3 className="text-base font-bold text-foreground">{t('My coupon')}</h3>
        <p className="mt-2 text-xs text-muted-foreground max-w-[260px] leading-relaxed">
          {t('No selections yet. Browse matches above and add selections to build your coupon.')}
        </p>
      </div>
    );
  }

  const activeRisk = riskMeta[riskLevel];

  return (
    <div className="bg-card border border-border rounded-lg p-5 transition-colors duration-150">
      
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
        <div>
          <h3 className="text-base font-bold text-foreground tracking-wide">{t('My coupon')}</h3>
          <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider mt-0.5">
            {t(legsCount > 1 ? '{n} picks' : '{n} pick', { n: legsCount })}
          </p>
        </div>
        
        {/* Risk Badge */}
        <span className={cn('text-xs font-bold px-2.5 py-1 rounded-sm border flex items-center gap-1.5 transition-colors duration-150', activeRisk.color)}>
          <span>{activeRisk.emoji}</span>
          <span>{t(activeRisk.label)}</span>
        </span>
      </div>

      {/* Selections List */}
      <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1 mb-5 scrollbar-thin">
        {selections.map((s) => (
          <div
            key={s.id}
            className="bg-card/70 border border-border p-3.5 rounded-lg flex items-center justify-between gap-3 hover:border-primary/20 transition-colors duration-150 animate-in fade-in duration-200"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs font-bold text-foreground truncate">{s.matchName}</p>
              <p className="text-[11px] font-medium text-muted-foreground">
                {ml(s.market)} · <span className="text-primary font-semibold">{ml(s.selection)}</span>
              </p>
            </div>
            
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="text-xs font-bold text-primary border border-primary/20 bg-primary/5 px-2 py-0.5 rounded">
                {s.odds.toFixed(2)}
              </span>
              <button
                onClick={() => removeSelection(s.id)}
                className="p-1 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                title={t('Remove selection')}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* The model reads the coupon while it is built. */}
      <CouponAdvice className="mb-5" />

      {/* Calculations Summary */}
      <div className="border-t border-border bg-background/40 -mx-5 -mb-5 p-5 rounded-b-2xl space-y-4">
        
        {/* Metrics Grid */}
        <div className="grid grid-cols-2 gap-3 text-xs font-bold text-muted-foreground">
          <div className="bg-card/50 border border-border p-2.5 rounded-lg flex flex-col justify-between gap-1">
            <span>{t('Aggregate model-implied price')}</span>
            <span className="text-foreground font-bold text-base">
              {combinedOdds.toFixed(2)}
            </span>
          </div>

          <div className="bg-card/50 border border-border p-2.5 rounded-lg flex flex-col justify-between gap-1 col-span-2">
            <div className="flex items-center justify-between">
              <span>{t('Aggregate probability estimate')}</span>
              <span className="text-foreground font-bold">
                {(combinedProb * 100).toFixed(0)}%
              </span>
            </div>
            <div className="w-full bg-background rounded-full h-1.5 overflow-hidden border border-border">
              <div
                className="bg-primary h-1.5 rounded-full transition-colors duration-150"
                style={{ width: `${Math.min(100, combinedProb * 100)}%` }}
              />
            </div>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-muted-foreground/70">{t('Aggregate estimate assumes selections are independent and is not a calibrated joint probability.')}</p>

        {/* Action Buttons */}
        <div className="grid grid-cols-3 gap-2">
          {/* Copy Signal Set */}
          <button
            onClick={handleCopy}
            type="button"
            className="flex items-center justify-center gap-1.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground font-bold text-xs ] transition-colors"
            title={t('Copy signal set as text')}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-primary" />
                {t('Copied')}
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                {t('Copy')}
              </>
            )}
          </button>

          {/* Save Signal Set */}
          <button
            onClick={handleSave}
            type="button"
            className="flex items-center justify-center gap-1.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground font-bold text-xs ] transition-colors"
            title={t('Save my coupon')}
            disabled={isSaving}
          >
            <Bookmark className="h-3.5 w-3.5 text-muted-foreground" />
            {t('Save')}
          </button>

          {/* Clear All */}
          <button
            onClick={clearAll}
            type="button"
            className="flex items-center justify-center gap-1.5 py-2.5 rounded-lg border border-red-950/20 bg-card hover:bg-down/10 text-down font-bold text-xs ] transition-colors"
            title={t('Clear all selections')}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t('Clear')}
          </button>
        </div>
        <p className="text-[10px] text-muted-foreground/60">{t('Saved on your account and checked after the matches.')}</p>

      </div>

    </div>
  );
}


