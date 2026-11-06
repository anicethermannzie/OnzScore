import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { BottomBar, bottomTabFor } from '@/components/home-screen/BottomBar';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ProfileWorkspace } from '@/components/profile/ProfileWorkspace';
import type { User } from '@/types';

vi.mock('@/components/referral/ReferralCard', () => ({ ReferralCard: () => null }));
vi.mock('@/components/wellbeing/WellbeingCard', () => ({ WellbeingCard: () => null }));
vi.mock('@/components/pwa/PushOptIn', () => ({ PushOptIn: () => null }));
vi.mock('@/components/billing/MobileMoneyButton', () => ({ MobileMoneyButton: () => null }));

const fr = (node: React.ReactElement) => renderToStaticMarkup(<LocaleProvider initialLocale="fr">{node}</LocaleProvider>);
const source = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8');

describe('the logo', () => {
  it('is one light-background logo: black "Onz", never the white-"Onz" dark variant', () => {
    const full = renderToStaticMarkup(<BrandLogo />);
    expect(full).toContain('onzscore-logo.png');
    expect(full).not.toMatch(/dark/);
    expect(renderToStaticMarkup(<BrandLogo compact />)).toContain('onzscore-mark.png');
    expect(renderToStaticMarkup(<BrandLogo compact />)).not.toMatch(/dark/);
  });
  it('is not given a dark variant anywhere in the source', () => {
    for (const file of ['components/common/BrandLogo.tsx', 'components/common/Wordmark.tsx', 'components/layout/Navbar.tsx', 'components/auth/AuthForm.tsx']) {
      // the dark PNGs, or a `light` switch to choose between variants (comments may still say so)
      expect(source(file), file).not.toMatch(/onzscore-[a-z-]*dark|\blight\b\s*[=?:,>]/);
    }
  });
});

describe('bottomTabFor: one bar for every signed-in page', () => {
  it.each([
    ['/', 'matches'], ['/matches', 'matches'],
    ['/analyses', 'analyses'], ['/picks', 'analyses'], ['/predictions', 'analyses'], ['/predictions/1001', 'analyses'], ['/my-coupons', 'analyses'], ['/my-picks', 'analyses'],
    ['/vip', 'vip'], ['/billing/success', 'vip'],
    ['/profile', 'profile'],
    ['/leagues', null], ['/leagues/39', null], ['/contact', null],
  ])('%s → %s', (path, tab) => {
    expect(bottomTabFor(path)).toBe(tab);
  });
});

describe('BottomBar on a page of its own', () => {
  it('has the four tabs of the new bar and none of the old ones', () => {
    const out = fr(<BottomBar active="vip" className="md:hidden" />);
    for (const label of ['Matchs', 'Analyses', 'VIP', 'Profil']) expect(out).toContain(`>${label}</a>`);
    for (const old of ['Aujourd’hui', 'Coupons', 'Compétitions']) expect(out).not.toContain(old);
    expect(out).toContain('md:hidden');
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
  });
  it('highlights nothing on a page without a tab', () => {
    expect(fr(<BottomBar active={null} />)).not.toContain('aria-current');
  });
  it('replaces the old bar in the layout: the Navbar no longer draws one, MainLayout draws this one', () => {
    const navbar = source('components/layout/Navbar.tsx');
    expect(navbar).not.toMatch(/fixed bottom-0/);
    expect(navbar).not.toMatch(/tk\('(Today|Coupons)'\)/);
    expect(source('components/layout/MainLayout.tsx')).toMatch(/<BottomBar active=\{bottomTabFor\(pathname\)\}/);
  });
  it('keeps the swipe order equal to the bar', async () => {
    const { SWIPE_TABS } = await import('@/lib/swipe');
    expect([...SWIPE_TABS]).toEqual(['/', '/analyses', '/vip', '/profile']);
  });
});

describe('the top bar and the dropdown use normal case', () => {
  it('has no spaced capitals, no monospace', () => {
    expect(source('components/layout/Navbar.tsx')).not.toMatch(/\buppercase\b|tracking-(label|wide|wider)|font-mono/);
    expect(source('components/ui/button.tsx')).not.toMatch(/\buppercase\b/);
  });
});

describe('the profile, in light', () => {
  const user: User = { id: 7, username: 'amara diallo', email: 'amara@example.test', role: 'user', createdAt: '2026-11-01T00:00:00Z', plan: 'free' };
  const props = {
    user, plan: 'free' as const, planLabel: 'Formule gratuite', planDetail: 'Détail', trialActive: false, subscription: null,
    billingError: null, paymentFailed: false, isRedirecting: false,
    onLogout: vi.fn(), onUpgrade: vi.fn(), onManage: vi.fn(), onClearBillingError: vi.fn(), onDeleteAccount: vi.fn(),
  };

  it('has a pitch avatar with the initial in white, no coloured avatar', () => {
    const out = fr(<ProfileWorkspace {...props} />);
    expect(out).toMatch(/rounded-full bg-pitch text-\[24px\] font-bold text-white">AD</);
    expect(out).not.toMatch(/bg-(blue|violet|rose)-/);
  });
  it('shows the VIP badge in gold-text on gold-bg, a free plan in plain muted', () => {
    expect(fr(<ProfileWorkspace {...props} plan="vip" planLabel="VIP" />)).toMatch(/bg-gold-bg text-gold-text">.*VIP/);
    expect(fr(<ProfileWorkspace {...props} />)).toMatch(/bg-muted text-ink">.*Formule gratuite/);
  });
  it('is made of chalk-ruled rows, with no stacked cards', () => {
    const out = fr(<ProfileWorkspace {...props} />);
    expect(out).toContain('border-t border-chalk');
    expect(out).not.toMatch(/rounded-2xl|bg-card/);
  });
  it('lets a free member upgrade (gold button) and a VIP manage the subscription', () => {
    expect(fr(<ProfileWorkspace {...props} />)).toContain('Passer au VIP');
    const sub = { status: 'active', currentPeriodEnd: '2026-12-15T00:00:00Z', cancelAtPeriodEnd: false } as never;
    const vip = fr(<ProfileWorkspace {...props} plan="vip" planLabel="VIP" subscription={sub} />);
    expect(vip).toContain('Gérer l&#x27;abonnement');
    expect(vip).not.toContain('Passer au VIP');
  });
  it.each([
    'components/profile/ProfileWorkspace.tsx', 'components/wellbeing/WellbeingCard.tsx', 'components/referral/ReferralCard.tsx', 'app/profile/page.tsx',
  ])('%s has no hard-coded dark colour, upper-case label or monospace', (file) => {
    expect(source(file)).not.toMatch(/white\/\d|#[0-9a-fA-F]{6}\b|bg-black|text-(red|amber|emerald|blue|violet|rose)-\d|bg-(blue|violet|rose|emerald)-\d|\buppercase\b|tracking-\[0\.1|font-mono/);
  });
});
