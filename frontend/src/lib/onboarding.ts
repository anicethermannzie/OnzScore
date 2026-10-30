/**
 * Two-question welcome shown once after sign-up (/welcome).
 * Answers are a per-device convenience (localStorage): nothing depends on
 * them server-side, and a blocked or empty storage simply skips the extras.
 */
const KEY = 'mw.onboarding';

export type Goal = 'free_pick' | 'analyse' | 'train' | 'coupon';

export interface OnboardingAnswers { leagues: number[]; goal: Goal; at: number }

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
export function destinationFor(goal: Goal, leagues: readonly number[] = []): string {
  switch (goal) {
    case 'free_pick': return '/#free-pick';
    // One league chosen: open it directly. Several: the matches page already shows
    // favourite leagues first.
    case 'analyse': return leagues.length === 1 ? `/matches?league=${leagues[0]}` : '/matches';
    case 'train': return '/my-picks';
    case 'coupon': return '/picks#signal-set-builder';
  }
}
