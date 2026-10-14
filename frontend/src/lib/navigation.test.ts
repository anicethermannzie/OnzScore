import { describe, expect, it, vi, beforeEach } from 'vitest';

const back = vi.fn();
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ back, push }), usePathname: () => '/' }));
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), useCallback: (fn: unknown) => fn }));

import { resetInAppHistory, useGoBack } from './navigation';

describe('useGoBack', () => {
  beforeEach(() => { back.mockReset(); push.mockReset(); });

  it('goes back in history after an in-app navigation', () => {
    resetInAppHistory(true);
    useGoBack('/matches')();
    expect(back).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
  });

  it('falls back to a fixed page when the page was opened directly', () => {
    resetInAppHistory(false);
    useGoBack('/matches')();
    expect(push).toHaveBeenCalledWith('/matches');
    expect(back).not.toHaveBeenCalled();
  });
});
