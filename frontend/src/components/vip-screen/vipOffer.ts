import { format, parseISO, type Locale } from 'date-fns';
import type { SubscriptionDetail } from '@/types';

/** Monthly VIP price, USD. The same figure the Stripe price carries (see docs/deploy). */
export const MONTHLY_PRICE_USD = 5.99;

/**
 * A price in the reader's format: "5,99 $" in French, "$5.99" in English. `narrowSymbol` keeps the
 * bare "$" (the default French rendering is "5,99 $US").
 */
export function formatPrice(amount: number, currency: string, intlLocale: string): string {
  return new Intl.NumberFormat(intlLocale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(amount);
}

/**
 * When the member's VIP ends: the later of the subscription's current period and a pass, or null
 * when neither is known (VIP granted by hand).
 */
export function vipUntil(subscription: SubscriptionDetail | null, vipPassUntil: string | null): string | null {
  const ends = [subscription?.currentPeriodEnd, vipPassUntil].filter((d): d is string => !!d && !Number.isNaN(Date.parse(d)));
  if (ends.length === 0) return null;
  return ends.reduce((latest, d) => (Date.parse(d) > Date.parse(latest) ? d : latest));
}

export const formatLongDate = (iso: string, locale: Locale) => format(parseISO(iso), 'd MMMM yyyy', { locale });
