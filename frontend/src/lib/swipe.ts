/**
 * Swipe navigation between the bottom-bar pages, like a native app.
 *
 * Finger to the left: the next page of the bar (Today → Matches → Coupons →
 * Competitions → Profile). Finger to the right: the previous one. On any other
 * page (a match, a competition), finger to the right goes back.
 */
export const SWIPE_TABS = ['/', '/matches', '/picks', '/leagues', '/profile'] as const;

export const MIN_DISTANCE = 70;      // px of horizontal travel
export const MAX_DURATION = 700;     // ms: slower is a drag or a scroll, not a swipe

export type SwipeDirection = 'left' | 'right';
export type SwipeTarget = { kind: 'go'; href: string } | { kind: 'back' } | null;

/** A clear horizontal swipe, or null (too short, too slow, or mostly vertical). */
export function swipeDirection(dx: number, dy: number, durationMs: number): SwipeDirection | null {
  if (durationMs > MAX_DURATION) return null;
  if (Math.abs(dx) < MIN_DISTANCE) return null;
  if (Math.abs(dx) < 2 * Math.abs(dy)) return null;
  return dx < 0 ? 'left' : 'right';
}

export function swipeTarget(pathname: string, direction: SwipeDirection): SwipeTarget {
  const index = (SWIPE_TABS as readonly string[]).indexOf(pathname);
  if (index === -1) return direction === 'right' ? { kind: 'back' } : null;
  const next = direction === 'left' ? index + 1 : index - 1;
  if (next < 0 || next >= SWIPE_TABS.length) return null;
  return { kind: 'go', href: SWIPE_TABS[next] };
}
