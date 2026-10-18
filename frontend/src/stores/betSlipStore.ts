import { create } from 'zustand';
import { TIER_LABELS } from '@/lib/tiers';
import type { Ticket, TicketTierKey } from '@/types';
import { useToastStore } from './toastStore';
import { useAuthStore } from './authStore';
import { myCouponsApi } from '@/lib/api';
import { logger, userMessage } from '@/lib/logger';
import { tk } from '@/i18n/translate';
import type { SelectionInsight } from '@/lib/markets';

export interface BetSelection {
  id: string; // unique key in format "matchId:market"
  matchId: number;
  matchName: string;
  market: string;
  selection: string;
  odds: number; // decimal odds
  /** Grading key (see lib/markets.ts MarketOption.key); absent = not checkable. */
  marketKey?: string;
  /** The model's probability for this pick (0-1), when known. */
  probability?: number;
  /** The model's favourite in the same market group, when it is another option. */
  better?: SelectionInsight['better'];
}

interface BetSlipState {
  selections: BetSelection[];
  betAmount: number;
  isExpanded: boolean;
  addSelection: (matchId: number, matchName: string, market: string, selection: string, odds: number, insight?: SelectionInsight) => void;
  /** Swap a pick for the model's favourite in the same market (coupon advice). */
  switchToBetterPick: (selectionId: string) => void;
  /** Model probability of the whole coupon: product of the picks' probabilities. */
  combinedProbability: () => number;
  removeSelection: (selectionId: string) => void;
  clearAll: () => void;
  setBetAmount: (amount: number) => void;
  toggleExpanded: () => void;
  calculateCombinedOdds: () => number;
  calculatePayout: () => number;
  copySelectionsToClipboard: () => string;
  getEstimatedProbability: (odds: number) => number;
  calculateRiskLevel: (combinedProbability: number) => TicketTierKey;
  formatTicketAsText: () => string;
  isSaving: boolean;
  /** Bumped after each saved coupon, so lists of "Mes coupons" can refresh. */
  savedCount: number;
  /** Saves the coupon on the user's account ("Mes coupons"). */
  saveTicketToHistory: () => Promise<void>;
  loadTicketForEditing: (ticket: Ticket) => void;
}

export const useBetSlipStore = create<BetSlipState>((set, get) => ({
  selections: [],
  betAmount: 10, // default to $10.00
  isExpanded: false,
  isSaving: false,
  savedCount: 0,

  addSelection: (matchId, matchName, market, selection, odds, insight) => {
    const id = `${matchId}:${market}`;
    const newSelection: BetSelection = {
      id, matchId, matchName, market, selection, odds,
      ...(insight?.marketKey ? { marketKey: insight.marketKey } : {}),
      ...(insight?.probability !== undefined ? { probability: insight.probability } : {}),
      ...(insight?.better ? { better: insight.better } : {}),
    };

    set((state) => {
      // Cannot add two selections from same market in same match (replaces previous one)
      const filtered = state.selections.filter((s) => s.id !== id);
      
      if (filtered.length >= 15) {
        // Limit to max 15 selections
        return state;
      }

      return {
        selections: [...filtered, newSelection],
        // Automatically expand the slip on the very first selection
        isExpanded: state.selections.length === 0 ? true : state.isExpanded,
      };
    });
  },

  switchToBetterPick: (selectionId) => {
    set((state) => ({
      selections: state.selections.map((s) => (s.id === selectionId && s.better
        ? {
            ...s,
            selection: s.better.name,
            odds: s.better.odds,
            probability: s.better.probability,
            marketKey: s.better.key,
            better: undefined,
          }
        : s)),
    }));
  },

  combinedProbability: () => {
    const { selections } = get();
    if (selections.length === 0) return 0;
    // The model's own probabilities; 1/odds only for picks loaded without one.
    return selections.reduce((p, s) => p * (s.probability ?? (s.odds > 0 ? 1 / s.odds : 0)), 1);
  },

  removeSelection: (selectionId) => {
    set((state) => ({
      selections: state.selections.filter((s) => s.id !== selectionId),
    }));
  },

  clearAll: () => {
    set({ selections: [] });
  },

  setBetAmount: (amount) => {
    set({ betAmount: amount });
  },

  toggleExpanded: () => {
    set((state) => ({ isExpanded: !state.isExpanded }));
  },

  calculateCombinedOdds: () => {
    const { selections } = get();
    if (selections.length === 0) return 0;
    return selections.reduce((total, s) => total * s.odds, 1.0);
  },

  calculatePayout: () => {
    const { betAmount } = get();
    const combinedOdds = get().calculateCombinedOdds();
    return betAmount * combinedOdds;
  },

  copySelectionsToClipboard: () => {
    const { selections } = get();
    if (selections.length === 0) return 'No selections';
    
    // Format selections into readable text
    const text = selections
      .map((s, index) => {
        // Convert decimal back to American formatted string for text sharing
        let amOdds = 'EV';
        if (s.odds >= 2.0) {
          amOdds = `+${Math.round((s.odds - 1) * 100)}`;
        } else if (s.odds > 1.0) {
          amOdds = `${Math.round(-100 / (s.odds - 1))}`;
        }
        return `${index + 1}. ${s.matchName}\n   Market: ${s.market}\n   Selection: ${s.selection} (market odds ${amOdds})`;
      })
      .join('\n\n');

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
    }
    return text;
  },

  getEstimatedProbability: (odds) => {
    return odds > 0 ? 1 / odds : 0;
  },

  calculateRiskLevel: (combinedProbability) => {
    if (combinedProbability > 0.60) return 'ultra_safe';
    if (combinedProbability > 0.40) return 'safe';
    if (combinedProbability > 0.25) return 'moderate';
    return 'risky';
  },

  formatTicketAsText: () => {
    const { selections, calculateCombinedOdds, calculateRiskLevel } = get();
    if (selections.length === 0) return 'No selections';

    const combinedOdds = calculateCombinedOdds();
    const combinedProb = combinedOdds > 0 ? 1 / combinedOdds : 0;
    const riskLevel = calculateRiskLevel(combinedProb);

    const riskMeta = {
      ultra_safe: `🟢 ${TIER_LABELS.ultra_safe}`,
      safe: `🔵 ${TIER_LABELS.safe}`,
      moderate: `🟡 ${TIER_LABELS.moderate}`,
      risky: `🔴 ${TIER_LABELS.risky}`
    };

    const legsText = selections
      .map((s, index) => `#${index + 1} ${s.matchName} — ${s.market} (${s.selection}) — market odds ${s.odds.toFixed(2)}`)
      .join('\n');

    return `🎯 Matchwise Custom Combo
---
${legsText}
---
Combined market odds: ${combinedOdds.toFixed(2)}
Confidence level: ${riskMeta[riskLevel]}

Built with Matchwise 🎯`;
  },

  saveTicketToHistory: async () => {
    const { selections, clearAll, isSaving } = get();
    if (selections.length === 0 || isSaving) return;
    const toast = useToastStore.getState().showToast;

    // A coupon lives on the account so it can be checked after the matches
    // and found again on any device. Signed-out visitors are sent to log in;
    // their selections stay in place.
    if (!useAuthStore.getState().isAuthenticated) {
      toast(tk('Sign in to save your coupon and see if it wins.'), '/login', tk('Sign in'));
      return;
    }

    set({ isSaving: true });
    try {
      await myCouponsApi.create(selections.map((s) => ({
        fixture_id: s.matchId,
        match: s.matchName,
        market: s.market,
        selection: s.selection,
        odds: Number(s.odds.toFixed(2)),
        ...(s.marketKey ? { market_key: s.marketKey } : {}),
      })));
      clearAll();
      set((st) => ({ savedCount: st.savedCount + 1 }));
      // A global toast, not local state: the panel this was called from
      // empties and closes the instant clearAll() runs.
      toast(tk('Coupon saved. We will check it after the matches.'), '/my-coupons', tk('See my coupons'));
    } catch (err) {
      logger.error('Failed to save coupon', err);
      toast(userMessage(err, tk('Could not save the coupon. Please try again.')));
    } finally {
      set({ isSaving: false });
    }
  },

  // Seeds the editable builder from an AI-proposed or previously-saved
  // ticket's own legs, replacing whatever was being built. "Edit" on a
  // ticket card and the custom builder are two views onto this one store —
  // this is what connects them, rather than them being disconnected systems.
  loadTicketForEditing: (ticket) => {
    const newSelections: BetSelection[] = ticket.legs.map((leg) => ({
      id: `${leg.fixture_id}:${leg.market}`,
      matchId: leg.fixture_id,
      matchName: leg.match,
      market: leg.market,
      selection: leg.selection,
      odds: leg.odds,
      // The day's coupons carry the grading key in leg.market.
      ...(ticket.type !== 'custom' ? { marketKey: leg.market, probability: leg.probability } : {}),
    }));

    set({ selections: newSelections, isExpanded: true });
  },
}));
