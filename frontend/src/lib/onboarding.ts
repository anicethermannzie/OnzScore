/**
 * Two-question welcome shown once after sign-up (/welcome).
 * Answers are a per-device convenience (localStorage): nothing depends on
 * them server-side, and a blocked or empty storage simply skips the extras.
 */
const KEY = 'mw.onboarding';

export type Goal = 'free_pick' | 'analyse' | 'train' | 'coupon';

export interface OnboardingAnswers { league: number | null; goal: Goal; at: number }

export function saveOnboarding(answers: Omit<OnboardingAnswers, 'at'>): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...answers, at: Date.now() })); } catch { /* private mode */ }
}

export function readOnboarding(): OnboardingAnswers | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as OnboardingAnswers) : null;
  } catch {
    return null;
  }
}

/** Where each answer leads: the page that does what the user said they want. */
export function destinationFor(goal: Goal, league: number | null): string {
  switch (goal) {
    case 'free_pick': return '/#free-pick';
    case 'analyse': return league ? `/matches?league=${league}` : '/matches';
    case 'train': return '/my-picks';
    case 'coupon': return '/picks#signal-set-builder';
  }
}
