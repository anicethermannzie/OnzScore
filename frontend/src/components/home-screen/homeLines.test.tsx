import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocaleProvider } from '@/i18n/LocaleProvider';
import { TodayCoupons } from '@/components/analyses-screen/CouponRows';
import { BudgetLine } from './BudgetLine';
import { CalmNoticeGate } from './CalmLine';
import { HomeScreen } from './HomeScreen';
import { TrialLine } from './TrialLine';
import type { Ticket, User, WellbeingSummary } from '@/types';

// Server rendering always reads a zustand store's initial state, so the three hooks that read
// stores are replaced by a state this file can change.
const mocks = vi.hoisted(() => ({
  auth: { user: null as unknown, isAuthenticated: false },
  wellbeing: null as { calmUntil: string | null } | null,
  tickets: { tickets: [] as unknown[], lockedTiers: [] as string[] },
}));
vi.mock('@/stores/authStore', () => ({ useAuthStore: (select: (s: typeof mocks.auth) => unknown) => select(mocks.auth) }));
vi.mock('@/hooks/useWellbeing', () => ({
  useWellbeing: () => ({
    data: mocks.auth.isAuthenticated ? mocks.wellbeing : null, // a visitor never has a summary
    calm: mocks.auth.isAuthenticated && Boolean(mocks.wellbeing?.calmUntil && new Date(mocks.wellbeing.calmUntil).getTime() > Date.now()),
  }),
}));
vi.mock('@/hooks/useTickets', () => ({ useTickets: () => ({ ...mocks.tickets, isLoading: false }) }));

const fr = (node: React.ReactElement) => renderToStaticMarkup(<LocaleProvider initialLocale="fr">{node}</LocaleProvider>);
const anchors = (html: string) => html.match(/<a [^>]*>/g) ?? [];
const DAY = 24 * 60 * 60 * 1000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

const user = (over: Partial<User> = {}): User => ({ id: 7, username: 'demo', email: 'd@example.test', role: 'user', createdAt: '2026-11-01T00:00:00Z', plan: 'free', ...over });
const wellbeing = (over: Partial<WellbeingSummary> = {}): WellbeingSummary => ({ monthlyBudget: 100, currency: 'USD', spentThisMonth: 40, usedRatio: 0.4, calmUntil: null, entries: [], ...over });

const signIn = (u: User | null) => { mocks.auth = { user: u, isAuthenticated: Boolean(u) }; };
const setWellbeing = (data: WellbeingSummary | null) => { mocks.wellbeing = data; };
const setTickets = (tickets: Ticket[], lockedTiers: string[] = []) => { mocks.tickets = { tickets, lockedTiers }; };

beforeEach(() => { signIn(null); setWellbeing(null); setTickets([]); });

describe('TrialLine', () => {
  it('is one thin gold-bg line with a gold-text link and a closable cross, while the trial runs', () => {
    signIn(user({ trialEndsAt: inDays(2) }));
    const out = fr(<TrialLine />);
    expect(out).toContain('bg-gold-bg');
    expect(out).toContain('text-ink');
    expect(out).toMatch(/Essai VIP : .*2 jours.* restants/);
    const link = anchors(out).find((a) => a.includes('href="/vip"'));
    expect(link).toContain('text-gold-text');
    expect(link).toContain('min-h-11');
    expect(out).toContain('>Essayer le VIP</a>');
    expect(out).toMatch(/<button[^>]*aria-label="Fermer"[^>]*h-11 w-11|<button[^>]*h-11 w-11[^>]*aria-label="Fermer"/);
  });
  it.each([
    ['a paying VIP', user({ plan: 'vip', trialEndsAt: inDays(2) })],
    ['an expired trial', user({ trialEndsAt: inDays(-1) })],
    ['an account without trial', user({ trialEndsAt: null })],
    ['a visitor', null],
  ])('is not shown for %s', (_label, u) => {
    signIn(u);
    expect(fr(<TrialLine />)).toBe('');
  });
});

describe('BudgetLine', () => {
  it('stays on the home while a budget is set, discreet below 80%: secondary text, no link', () => {
    signIn(user());
    setWellbeing(wellbeing({ usedRatio: 0.4 }));
    const out = fr(<BudgetLine />);
    expect(out).toContain('border-t border-chalk');
    expect(out).toContain('text-ink-muted');
    expect(out).toContain('40\u00A0%');
    expect(out).not.toContain('font-bold');
    expect(anchors(out)).toHaveLength(0);
    expect(out).toContain('role="status"');
  });
  it('from 80% the percentage is bold ink and the link to the tracking appears', () => {
    signIn(user());
    setWellbeing(wellbeing({ usedRatio: 0.85, spentThisMonth: 85 }));
    const out = fr(<BudgetLine />);
    expect(out).toContain('<span class="font-bold text-ink">85\u00A0%</span>');
    expect(anchors(out).find((a) => a.includes('href="/profile#wellbeing"'))).toContain('min-h-11');
    expect(out).toContain('>Voir mon suivi</a>');
  });
  it('switches on exactly at 80%', () => {
    signIn(user());
    setWellbeing(wellbeing({ usedRatio: 0.79 }));
    expect(anchors(fr(<BudgetLine />))).toHaveLength(0);
    setWellbeing(wellbeing({ usedRatio: 0.8 }));
    expect(anchors(fr(<BudgetLine />))).toHaveLength(1);
  });
  it('says so, in bold ink, when the budget is reached', () => {
    signIn(user());
    setWellbeing(wellbeing({ usedRatio: 1.2, spentThisMonth: 120 }));
    const out = fr(<BudgetLine />);
    expect(out).toContain('font-bold text-ink');
    expect(out).toContain('atteint');
    expect(anchors(out)).toHaveLength(1);
  });
  it('is absent without a budget, for a visitor, and during a pause', () => {
    signIn(user());
    setWellbeing(wellbeing({ monthlyBudget: null, usedRatio: null }));
    expect(fr(<BudgetLine />)).toBe('');
    setWellbeing(wellbeing({ calmUntil: inDays(2) }));
    expect(fr(<BudgetLine />)).toBe('');
    signIn(null);
    setWellbeing(wellbeing());
    expect(fr(<BudgetLine />)).toBe('');
  });
});

describe('CalmNoticeGate', () => {
  it('shows its content normally', () => {
    signIn(user());
    setWellbeing(wellbeing());
    expect(fr(<CalmNoticeGate><p>le contenu</p></CalmNoticeGate>)).toContain('le contenu');
  });
  it('replaces it with the notice during a pause, with a link to the pauses', () => {
    signIn(user());
    setWellbeing(wellbeing({ calmUntil: inDays(2) }));
    const out = fr(<CalmNoticeGate><p>le contenu</p></CalmNoticeGate>);
    expect(out).not.toContain('le contenu');
    expect(out).toContain('data-testid="calm-notice"');
    expect(out).toMatch(/Mode calme jusqu(&#x27;|')au/);
    expect(anchors(out).find((a) => a.includes('href="/profile#wellbeing"'))).toBeDefined();
  });
  it('never hides anything from a visitor', () => {
    setWellbeing(wellbeing({ calmUntil: inDays(2) }));
    expect(fr(<CalmNoticeGate><p>le contenu</p></CalmNoticeGate>)).toContain('le contenu');
  });
});

describe('TodayCoupons rows', () => {
  const ticket = (id: string, tier: Ticket['tier'], p: number): Ticket => ({
    id, tier, name: tier, emoji: '', description: '', legs: [{ fixture_id: 1, match: 'Manchester City vs Arsenal', league: 'PL', kickoff: null, market: 'h2h', selection: 'HOME_WIN', probability: 0.5, odds: 2 }],
    combined_odds: 2, combined_probability: p, potential_return_per_unit: 2, confidence: 'high', generated_at: '',
  });

  it('are plain rows (no card): tier, picks, the chance that all come in', () => {
    setTickets([ticket('a', 'ultra_safe', 0.62), ticket('b', 'safe', 0.31)]);
    const out = fr(<TodayCoupons signedIn />);
    expect(out).toContain('border-b border-chalk');
    expect(out).not.toMatch(/rounded-(lg|xl|block)|shadow|bg-card/);
    expect(out).toContain('>Prudent<');
    expect(out).toContain('62 %');
    expect(out).toContain('chance que tout passe');
    expect(out.match(/min-h-\[72px\]/g)).toHaveLength(2);
    expect(anchors(out).every((a) => a.includes('href="/picks"'))).toBe(true);
  });
  it('sends a visitor to sign up and a locked tier to /vip, in gold text', () => {
    setTickets([ticket('a', 'ultra_safe', 0.62)], ['risky']);
    const out = fr(<TodayCoupons signedIn={false} />);
    expect(anchors(out).filter((a) => a.includes('href="/register"'))).toHaveLength(1);
    const vip = anchors(out).find((a) => a.includes('href="/vip"'));
    expect(vip).toBeDefined();
    expect(out).toContain('text-gold-text');
    expect(out).toContain('>Très audacieux<');
  });
  it('is absent when there is nothing to show', () => {
    setTickets([]);
    expect(fr(<TodayCoupons signedIn />)).toBe('');
  });
});

describe('HomeScreen: visitor and member', () => {
  it('visitor: "Se connecter" at the top, no trial line, profile tab goes to /login', () => {
    const out = fr(<HomeScreen />);
    expect(out).toContain('>Se connecter</a>');
    expect(out).not.toContain('Essayer le VIP');
    expect(anchors(out).find((a) => a.includes('href="/login"') && a.includes('aria-current')) ?? '').toBe('');
    expect(anchors(out).filter((a) => a.includes('href="/login"')).length).toBeGreaterThanOrEqual(2);
    expect(out).toContain('OnzScore n’est pas un service de paris');
  });
  it('member: avatar to the profile, trial line, profile tab goes to /profile', () => {
    signIn(user({ trialEndsAt: inDays(2) }));
    const out = fr(<HomeScreen />);
    expect(out).not.toContain('>Se connecter</a>');
    expect(out).toContain('aria-label="Ouvrir votre profil"');
    expect(out).toContain('Essayer le VIP');
    expect(anchors(out).filter((a) => a.includes('href="/profile"')).length).toBeGreaterThanOrEqual(2);
  });
  it('shows the budget line under the tabs while loading, for a member with a budget', () => {
    signIn(user());
    setWellbeing(wellbeing());
    expect(fr(<HomeScreen />)).toContain('role="status"');
    setWellbeing(wellbeing({ usedRatio: 0.9 }));
    expect(fr(<HomeScreen />)).toContain('Voir mon suivi');
  });
});
