import { describe, expect, it } from 'vitest';
import { swipeDirection, swipeTarget } from './swipe';

describe('swipe navigation', () => {
  it('only takes clear, quick, horizontal swipes', () => {
    expect(swipeDirection(-120, 10, 250)).toBe('left');
    expect(swipeDirection(120, -20, 250)).toBe('right');
    expect(swipeDirection(-40, 0, 200)).toBeNull();     // too short
    expect(swipeDirection(-120, 90, 200)).toBeNull();   // mostly vertical: a scroll
    expect(swipeDirection(-120, 0, 1200)).toBeNull();   // too slow: a drag
  });

  it('moves between the bottom-bar pages in their order', () => {
    expect(swipeTarget('/', 'left')).toEqual({ kind: 'go', href: '/live' });
    expect(swipeTarget('/live', 'left')).toEqual({ kind: 'go', href: '/vip' });
    expect(swipeTarget('/vip', 'right')).toEqual({ kind: 'go', href: '/live' });
    expect(swipeTarget('/', 'right')).toBeNull();           // nothing before Matches
    expect(swipeTarget('/analyses', 'left')).toBeNull();    // nothing after Analyses
  });

  it('goes back from any other page with a swipe to the right', () => {
    expect(swipeTarget('/predictions/1553900', 'right')).toEqual({ kind: 'back' });
    expect(swipeTarget('/predictions/1553900', 'left')).toBeNull();
  });
});
