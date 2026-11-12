'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { swipeDirection, swipeTarget } from '@/lib/swipe';

/** True when the touch starts on something that handles horizontal moves itself. */
function ownsHorizontalGesture(target: EventTarget | null): boolean {
  for (let el = target as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
    if (el.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"], [data-no-swipe]') === el) return true;
    const style = window.getComputedStyle(el);
    // Rows that scroll sideways (league pills, tabs, dates) keep their own swipe.
    if ((style.overflowX === 'auto' || style.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 1) return true;
  }
  return false;
}

/**
 * Phone-only swipe navigation (see lib/swipe.ts): finger left/right moves
 * between the bottom-bar pages; finger right on any other page goes back.
 * Ignored on sideways-scrolling rows, form fields and open dialogs.
 */
export function SwipeNavigator() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let start: { x: number; y: number; t: number } | null = null;

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || window.innerWidth >= 768 || document.body.style.overflow === 'hidden'
        || ownsHorizontalGesture(e.target)) {
        start = null;
        return;
      }
      const touch = e.touches[0];
      start = { x: touch.clientX, y: touch.clientY, t: Date.now() };
    };

    const onEnd = (e: TouchEvent) => {
      if (!start) return;
      const touch = e.changedTouches[0];
      const direction = swipeDirection(touch.clientX - start.x, touch.clientY - start.y, Date.now() - start.t);
      start = null;
      if (!direction) return;
      const target = swipeTarget(pathname, direction);
      if (!target) return;
      if (target.kind === 'go') router.push(target.href);
      else if (window.history.length > 1) router.back();
      else router.push('/');
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchend', onEnd);
    };
  }, [pathname, router]);

  return null;
}
