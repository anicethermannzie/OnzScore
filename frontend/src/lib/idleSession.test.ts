import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-13T12:00:00Z'));
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('inactivity deadline', () => {
  it('expires after 30 minutes and cannot be revived by a late interaction', async () => {
    const { idleSession, IDLE_TIMEOUT_MS } = await import('./idleSession');
    idleSession.start();
    vi.advanceTimersByTime(IDLE_TIMEOUT_MS);
    expect(idleSession.remaining()).toBe(0);
    expect(idleSession.touch()).toBe(false);
  });
  it('extends from actual interaction, not initialization or background refresh', async () => {
    const { idleSession, IDLE_TIMEOUT_MS, IDLE_WARNING_MS } = await import('./idleSession');
    idleSession.start();
    vi.advanceTimersByTime(IDLE_TIMEOUT_MS - IDLE_WARNING_MS);
    idleSession.ensureStarted();
    expect(idleSession.remaining()).toBe(IDLE_WARNING_MS);
    expect(idleSession.touch()).toBe(true);
    expect(idleSession.remaining()).toBe(IDLE_TIMEOUT_MS);
  });
  it('keeps the deadline across reloads and shares another tab’s activity', async () => {
    const { idleSession, IDLE_TIMEOUT_MS, IDLE_STORAGE_KEY } = await import('./idleSession');
    idleSession.start();
    vi.advanceTimersByTime(10 * 60 * 1000);
    vi.resetModules();
    const reloaded = (await import('./idleSession')).idleSession;
    expect(reloaded.remaining()).toBe(20 * 60 * 1000);
    localStorage.setItem(IDLE_STORAGE_KEY, JSON.stringify({ lastActivity: Date.now(), expired: false }));
    expect(idleSession.remaining()).toBe(IDLE_TIMEOUT_MS);
  });
  it('preserves forced expiration offline/across reloads until a fresh login', async () => {
    const { idleSession, IDLE_TIMEOUT_MS } = await import('./idleSession');
    idleSession.start();
    idleSession.expire();
    vi.resetModules();
    const reloaded = (await import('./idleSession')).idleSession;
    reloaded.ensureStarted();
    expect(reloaded.remaining()).toBe(0);
    reloaded.start();
    expect(reloaded.remaining()).toBe(IDLE_TIMEOUT_MS);
  });
  it('uses wall time after sleep instead of counting interval callbacks', async () => {
    const { idleSession, IDLE_TIMEOUT_MS } = await import('./idleSession');
    idleSession.start();
    vi.setSystemTime(Date.now() + IDLE_TIMEOUT_MS + 1000);
    expect(idleSession.touch()).toBe(false);
  });
  it('still expires when browser storage is unavailable', async () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
    const { idleSession, IDLE_TIMEOUT_MS } = await import('./idleSession');
    idleSession.start();
    vi.advanceTimersByTime(IDLE_TIMEOUT_MS);
    expect(idleSession.remaining()).toBe(0);
  });
});
