import { afterEach, describe, expect, it, vi } from 'vitest';
import { startVisiblePolling } from './visiblePolling';

function setup(state = 'visible') {
  vi.useFakeTimers();
  const target = new EventTarget();
  Object.defineProperty(target, 'visibilityState', { get: () => state });
  vi.stubGlobal('document', target);
  return (next: string) => { state = next; target.dispatchEvent(new Event('visibilitychange')); };
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('visible polling', () => {
  it('makes no calls while hidden, refreshes immediately on return and cleans up', async () => {
    const visible = setup();
    const load = vi.fn().mockResolvedValue(undefined);
    const stop = startVisiblePolling(load, 30000);
    await vi.advanceTimersByTimeAsync(30000);
    expect(load).toHaveBeenCalledTimes(2);
    visible('hidden');
    await vi.advanceTimersByTimeAsync(5 * 60000);
    expect(load).toHaveBeenCalledTimes(2);
    visible('visible');
    expect(load).toHaveBeenCalledTimes(3);
    stop();
    visible('visible');
    await vi.advanceTimersByTimeAsync(60000);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('does not overlap slow requests', async () => {
    setup();
    let resolve!: () => void;
    const load = vi.fn(() => new Promise<void>((done) => { resolve = done; }));
    const stop = startVisiblePolling(load, 30000);
    await vi.advanceTimersByTimeAsync(90000);
    expect(load).toHaveBeenCalledTimes(1);
    resolve();
    await vi.advanceTimersByTimeAsync(30000);
    expect(load).toHaveBeenCalledTimes(2);
    resolve();
    stop();
  });

  it('defers an initially hidden page and only loads non-live data once', async () => {
    const visible = setup('hidden');
    const load = vi.fn().mockResolvedValue(undefined);
    const stop = startVisiblePolling(load, 30000, false);
    await vi.advanceTimersByTimeAsync(60000);
    expect(load).not.toHaveBeenCalled();
    visible('visible');
    await vi.advanceTimersByTimeAsync(60000);
    visible('hidden'); visible('visible');
    expect(load).toHaveBeenCalledTimes(1);
    stop();
  });
});
