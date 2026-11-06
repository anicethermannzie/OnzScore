import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { VipScreen } from './VipScreen';
import { MONTHLY_PRICE_USD, formatPrice, vipUntil } from './vipOffer';

// Server rendering reads a zustand store's initial state: the hooks that touch stores or the network
// are replaced by values this file can change.
const mocks = vi.hoisted(() => ({
  signedIn: false,
  billing: { plan: 'free' as 'free' | 'vip', loaded: true, subscription: null as unknown, vipPassUntil: null as string | null },
  pass: null as null | { enabled: true; amount: number; currency: string; days: number },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: mocks.signedIn }) }));
vi.mock('@/hooks/useHydrated', () => ({ useHydrated: () => true }));
vi.mock('@/stores/subscriptionStore', () => ({
  useSubscriptionStore: () => ({
    ...mocks.billing, isRedirecting: false, error: null,
    fetchStatus: vi.fn(), startCheckout: vi.fn(), openPortal: vi.fn(), clearError: vi.fn(),
  }),
}));
vi.mock('@/components/billing/CardPassButton', () => ({
  useCardPass: () => ({ offer: mocks.pass, busy: false, error: null, start: vi.fn() }),
}));
vi.mock('@/components/billing/MobileMoneyButton', () => ({ MobileMoneyButton: () => null }));

const render = (locale: 'fr' | 'en') => renderToStaticMarkup(<LocaleProvider initialLocale={locale}><VipScreen /></LocaleProvider>);
const NBSP = ' ';

beforeEach(() => {
  mocks.signedIn = false;
  mocks.billing = { plan: 'free', loaded: true, subscription: null, vipPassUntil: null };
  mocks.pass = null;
});

describe('prices follow the language', () => {
  it('writes 5,99 $ in French and $5.99 in English', () => {
    expect(formatPrice(MONTHLY_PRICE_USD, 'USD', 'fr-FR')).toBe(`5,99${NBSP}$`);
    expect(formatPrice(MONTHLY_PRICE_USD, 'USD', 'en-GB')).toBe('$5.99');
    expect(formatPrice(2.99, 'USD', 'fr-FR')).toBe(`2,99${NBSP}$`);
  });
});

describe('vipUntil', () => {
  it('is the later of the subscription period and a pass, or null', () => {
    const sub = { status: 'active', currentPeriodEnd: '2026-12-15T00:00:00Z', cancelAtPeriodEnd: false } as never;
    expect(vipUntil(sub, null)).toBe('2026-12-15T00:00:00Z');
    expect(vipUntil(null, '2026-11-20T00:00:00Z')).toBe('2026-11-20T00:00:00Z');
    expect(vipUntil(sub, '2027-01-01T00:00:00Z')).toBe('2027-01-01T00:00:00Z');
    expect(vipUntil(null, null)).toBeNull();
    expect(vipUntil({ ...(sub as object), currentPeriodEnd: 'not a date' } as never, null)).toBeNull();
  });
});

describe('VIP page, free member and visitor', () => {
  it('opens on the pitch with the gold ball, then the title and subtitle', () => {
    const out = render('fr');
    expect(out).toContain('h-[196px] rounded-hero');
    for (const stop of ['#FFF3CC', '#E2BC5E', '#9C7016', '#5E420B']) expect(out).toContain(stop);
    expect(out).toContain('font-display text-[30px] font-bold');
    expect(out).toContain('Toute l’analyse de chaque match, sans limite.');
    expect(out).toContain('Les 18 marchés, tous les signaux et l’analyse détaillée, pour chaque rencontre du jour.');
  });

  it('shows the monthly ticket: gold-bg, gold border and shadow, price in pitch 30px, gold button', () => {
    const out = render('fr');
    expect(out).toContain('Abonnement mensuel');
    expect(out).toContain('Renouvelé chaque mois, annulable à tout moment');
    expect(out).toMatch(/rounded-block border-\[1\.5px\] border-gold bg-gold-bg shadow-gold/);
    expect(out).toMatch(/text-\[30px\] font-bold leading-none tabular-nums text-pitch">5,99.\$</);
    expect(out).toContain('par mois');
    expect(out).toContain('border-dashed');
    expect(out).toContain('>Passer au VIP</a>');
  });

  it('sends a visitor to registration, a member to checkout (a button, not a link)', () => {
    expect(render('fr')).toMatch(/<a [^>]*href="\/register"[^>]*>Passer au VIP<\/a>/);
    mocks.signedIn = true;
    const out = render('fr');
    expect(out).toMatch(/<button[^>]*>Passer au VIP<\/button>/);
    expect(out).not.toMatch(/<a [^>]*href="\/register"/);
  });

  it('writes the English price as $5.99', () => {
    const out = render('en');
    expect(out).toContain('>$5.99<');
    expect(out).toContain('Upgrade to VIP');
  });

  it('adds the 7-day pass only when the server offers it, with the server price', () => {
    expect(render('fr')).not.toContain('Pass 7 jours');
    mocks.pass = { enabled: true, amount: 2.99, currency: 'USD', days: 7 };
    const out = render('fr');
    expect(out).toContain('Pass 7 jours');
    expect(out).toContain('Paiement unique, sans renouvellement');
    expect(out).toContain(`2,99${NBSP}$`);
    expect(out).toContain('une seule fois');
    expect(out).toContain('border-chalk-strong bg-white');
    expect(out).toContain('>Prendre le pass 7 jours<');
    expect(out).toContain('border-2 border-pitch bg-white');
  });

  it('lists what is included as table rows: ruled header, free vs VIP, VIP in gold-text', () => {
    const out = render('fr');
    expect(out).toContain('<table');
    expect(out).toContain('border-b border-ink');
    for (const text of ['Ce qui est inclus', 'Gratuit', 'Sélections du jour', 'Illimité', 'Signaux par sélection', 'Marchés analysés', 'Les 18',
      'Analyse détaillée du match', 'Copier, enregistrer, partager', 'Composer votre propre analyse', 'Support prioritaire']) {
      expect(out).toContain(text);
    }
    expect(out.match(/<tr /g)).toHaveLength(8); // header + 7 rows
    expect(out.match(/<svg[^>]*lucide-check/g)).toHaveLength(4); // the four VIP-only rows
    expect(out).toMatch(/<th scope="col"[^>]*text-gold-text">VIP<\/th>/);
  });

  it('ends with the secure-payment line and the legal notice', () => {
    const out = render('fr');
    expect(out).toContain('Paiement sécurisé par Stripe');
    expect(out).toContain('Annulable à tout moment');
    expect(out).toContain('18 ans et plus');
    expect(out).toContain('informatif');
  });

  it('keeps the page free of upper-case labels and of monospace', () => {
    const src = ['VipScreen.tsx', 'vipOffer.ts'].map((f) => readFileSync(fileURLToPath(new URL(`./${f}`, import.meta.url)), 'utf8')).join('\n');
    expect(src).not.toMatch(/\buppercase\b|tracking-\[|tracking-(wide|label)|font-mono/);
    expect(render('fr')).not.toMatch(/\buppercase\b|font-mono/);
  });
});

describe('VIP page, VIP member', () => {
  it('replaces the formulas with the end date and a link to manage the subscription', () => {
    mocks.signedIn = true;
    mocks.billing = {
      plan: 'vip', loaded: true, vipPassUntil: null,
      subscription: { status: 'active', currentPeriodEnd: '2026-12-15T12:00:00Z', cancelAtPeriodEnd: false },
    };
    const out = render('fr');
    expect(out).toContain('Votre VIP est actif jusqu’au 15 décembre 2026.');
    expect(out).toMatch(/<button[^>]*text-gold-text[^>]*>Gérer mon abonnement<\/button>/);
    expect(out).not.toContain('Passer au VIP');
    expect(out).not.toContain('Abonnement mensuel');
  });

  it('offers no portal link to a member who only holds a pass', () => {
    mocks.signedIn = true;
    mocks.billing = { plan: 'vip', loaded: true, subscription: null, vipPassUntil: '2026-11-20T12:00:00Z' };
    const out = render('fr');
    expect(out).toContain('jusqu’au 20 novembre 2026');
    expect(out).not.toContain('Gérer mon abonnement');
  });

  it('shows a placeholder, never the buy buttons, while the status loads', () => {
    mocks.signedIn = true;
    mocks.billing = { plan: 'free', loaded: false, subscription: null, vipPassUntil: null };
    const out = render('fr');
    expect(out).toContain('animate-pulse');
    expect(out).not.toContain('Passer au VIP');
  });
});
