import { create } from 'zustand';
import { wellbeingApi } from '@/lib/api';
import { logger, userMessage } from '@/lib/logger';
import { tk } from '@/i18n/translate';
import type { BudgetCurrency, WellbeingSummary } from '@/types';

/**
 * Monthly budget reminder and "mode calme". The server is the source of truth
 * (auth-service /wellbeing), so a pause set on the phone applies on the PC.
 */
interface WellbeingState {
  data: WellbeingSummary | null;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  fetch: () => Promise<void>;
  setBudget: (amount: number | null, currency?: BudgetCurrency) => Promise<boolean>;
  addSpend: (amount: number, note?: string) => Promise<boolean>;
  deleteSpend: (id: number) => Promise<boolean>;
  startCalm: (days: 1 | 3 | 7 | 30) => Promise<boolean>;
  reset: () => void;
}

const INITIAL = { data: null, loaded: false, loading: false, error: null };

export const useWellbeingStore = create<WellbeingState>((set, get) => {
  // Every write returns the fresh summary: one place to store it.
  const write = async (call: () => Promise<{ data: WellbeingSummary }>, fallback: string): Promise<boolean> => {
    set({ error: null });
    try {
      const { data } = await call();
      set({ data, loaded: true });
      return true;
    } catch (err) {
      logger.error('Wellbeing update failed', err);
      set({ error: userMessage(err, fallback) });
      return false;
    }
  };

  return {
    ...INITIAL,
    fetch: async () => {
      if (get().loading) return;
      set({ loading: true });
      try {
        const { data } = await wellbeingApi.get();
        set({ data, loaded: true, error: null });
      } catch (err) {
        // Not fatal: without the summary nothing is hidden and no reminder shows.
        logger.error('Failed to load wellbeing settings', err);
        set({ loaded: true });
      } finally {
        set({ loading: false });
      }
    },
    setBudget: (amount, currency) => write(() => wellbeingApi.setBudget(amount, currency), tk('Could not save your budget.')),
    addSpend: (amount, note) => write(() => wellbeingApi.addSpend(amount, note), tk('Could not save this amount.')),
    deleteSpend: (id) => write(() => wellbeingApi.deleteSpend(id), tk('Could not delete this amount.')),
    startCalm: (days) => write(() => wellbeingApi.startCalm(days), tk('Could not start the pause.')),
    reset: () => set({ ...INITIAL }),
  };
});

/** True while a pause the user chose is running. */
export function isCalm(data: WellbeingSummary | null, now: number = Date.now()): boolean {
  return Boolean(data?.calmUntil && new Date(data.calmUntil).getTime() > now);
}

/** "15 000 FCFA" / "$150": whole units, in the budget's own currency. */
export function formatBudget(amount: number, currency: BudgetCurrency, intlLocale: string): string {
  return new Intl.NumberFormat(intlLocale, { style: 'currency', currency, currencyDisplay: currency === 'USD' ? 'narrowSymbol' : 'symbol', maximumFractionDigits: 0 }).format(amount);
}

/** Short label shown in inputs and on the currency switch. */
export const CURRENCY_LABEL: Record<BudgetCurrency, string> = { XOF: 'FCFA', USD: '$' };
