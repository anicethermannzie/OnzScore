import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (...args: unknown[]) => void;
const harness = vi.hoisted(() => ({ client: {} as Record<string, unknown>, refresh: vi.fn() }));
vi.mock('socket.io-client', () => ({ io: () => harness.client }));
vi.mock('@/lib/api', () => ({ authApi: { refreshToken: harness.refresh } }));
vi.mock('@/lib/logger', () => ({ logger: { debug() {}, warn() {} } }));

describe('bounded socket authentication recovery', () => {
  let tokens: typeof import('./authTokens')['authTokens'];
  let socketModule: typeof import('./socket');
  let connected: boolean;
  let events: Map<string, Handler[]>;
  let connect: ReturnType<typeof vi.fn>;
  let send: ReturnType<typeof vi.fn>;
  const trigger = (event: string, ...args: unknown[]) => events.get(event)?.forEach(fn => fn(...args));
  const fail = () => { connected = false; trigger('disconnect', 'io server disconnect'); };

  beforeEach(async () => {
    vi.useFakeTimers(); vi.setSystemTime(0); vi.resetModules();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    connected = false; events = new Map();
    connect = vi.fn(() => { connected = true; trigger('connect'); return harness.client; });
    send = vi.fn(() => harness.client);
    harness.client = {
      get connected() { return connected; }, recovered: false, auth: {},
      connect, emit: send,
      disconnect: vi.fn(() => {
        if (connected) { connected = false; trigger('disconnect', 'io client disconnect'); }
        return harness.client;
      }),
      on(event: string, fn: Handler) { events.set(event, [...(events.get(event) ?? []), fn]); return this; },
      removeAllListeners() { events.clear(); },
    };
    tokens = (await import('./authTokens')).authTokens;
    tokens.setAccess('synthetic-initial');
    harness.refresh.mockReset().mockImplementation(async () => {
      const accessToken = `synthetic-refreshed-${harness.refresh.mock.calls.length}`;
      tokens.setAccess(accessToken, 'refresh');
      return { data: { accessToken } };
    });
    socketModule = await import('./socket');
    socketModule.getSocket();
  });
  afterEach(() => { socketModule.disconnectSocket(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it.each([0, 0.999999])('bounds short-lived handshakes and exponential backoff with jitter %s', async jitter => {
    vi.mocked(Math.random).mockReturnValue(jitter);
    const client = socketModule.getSocket();
    client.emit('subscribe:match', { matchId: 1 });
    client.emit('subscribe:predictions', { matchId: 1 });
    for (const base of [500, 1000, 2000]) {
      fail();
      await vi.advanceTimersByTimeAsync(0);
      const delay = base + Math.floor(jitter * (base / 2 + 1));
      const count = connect.mock.calls.length;
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(connect).toHaveBeenCalledTimes(count);
      expect(connected).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(connected).toBe(true);
      expect(connect).toHaveBeenCalledTimes(count + 1);
    }
    fail();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(harness.refresh).toHaveBeenCalledTimes(3);
    expect(connect).toHaveBeenCalledTimes(5); // Initial, three retries, anonymous.
    expect(tokens.getAccess()).toBeNull();
    expect(harness.client.auth).toEqual({});
    expect(send.mock.calls.filter(([event]) => event === 'subscribe:match')).toHaveLength(5);
    expect(send.mock.calls.filter(([event]) => event === 'subscribe:predictions')).toHaveLength(4);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resets the exhausted attempt allowance after 30 seconds of authenticated stability', async () => {
    for (const delay of [500, 1000, 2000]) { fail(); await vi.advanceTimersByTimeAsync(delay); }
    await vi.advanceTimersByTimeAsync(30_000);
    fail(); // A later server JWT-expiration disconnect.
    await vi.advanceTimersByTimeAsync(499);
    expect(connected).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(harness.refresh).toHaveBeenCalledTimes(4);
    expect(connected).toBe(true);
    expect(tokens.getAccess()).not.toBeNull();
  });

  it('does not replenish the allowance before the stability threshold or on HTTP token rotation', async () => {
    for (const delay of [500, 1000, 2000]) {
      fail(); await vi.advanceTimersByTimeAsync(delay);
      tokens.setAccess(`synthetic-http-rotation-${delay}`, 'refresh');
    }
    await vi.advanceTimersByTimeAsync(29_999);
    fail(); await vi.advanceTimersByTimeAsync(0);
    expect(harness.refresh).toHaveBeenCalledTimes(3);
    expect(tokens.getAccess()).toBeNull();
  });

  it('ordinary HTTP token publication cannot bypass a recovery backoff', async () => {
    fail(); await vi.advanceTimersByTimeAsync(0);
    tokens.setAccess('synthetic-other-http-refresh', 'refresh');
    expect(connect).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(harness.client.auth).toEqual({ token: 'synthetic-other-http-refresh' });
  });

  it('logout cancels pending backoff and stability timers without reconnecting later', async () => {
    fail(); await vi.advanceTimersByTimeAsync(0);
    tokens.clear(); socketModule.disconnectSocket();
    const count = connect.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(harness.refresh).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledTimes(count);
    expect(tokens.getAccess()).toBeNull();
    expect(connected).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('logout before recovery dispatch prevents an HTTP refresh entirely', async () => {
    fail(); tokens.clear(); socketModule.disconnectSocket();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(harness.refresh).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a fenced refresh response does not strand newly published credentials or skip backoff', async () => {
    let reject!: (error: Error) => void;
    harness.refresh.mockImplementationOnce(() => new Promise((_resolve, failRefresh) => { reject = failRefresh; }));
    fail(); await vi.advanceTimersByTimeAsync(0);
    tokens.setAccess('synthetic-explicit-credential-change', 'refresh');
    reject(new Error('Authentication changed during refresh'));
    await vi.advanceTimersByTimeAsync(499);
    expect(connect).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(harness.client.auth).toEqual({ token: 'synthetic-explicit-credential-change' });
  });

  it('authentication rejection during attempt completion schedules one subsequent attempt', async () => {
    connect.mockImplementationOnce(() => {
      connected = false;
      trigger('connect_error', new Error('Authentication unavailable or invalid'));
      return harness.client;
    });
    fail(); await vi.advanceTimersByTimeAsync(500);
    expect(harness.refresh).toHaveBeenCalledTimes(2);
    expect(connected).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(harness.refresh).toHaveBeenCalledTimes(2);
    expect(connected).toBe(true);
  });

  it('simultaneous failure events share one recovery attempt', async () => {
    fail(); fail(); trigger('connect_error', new Error('Authentication unavailable or invalid'));
    await vi.advanceTimersByTimeAsync(500);
    expect(harness.refresh).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(harness.refresh).toHaveBeenCalledTimes(1);
  });

  it('a rejected refresh falls back anonymously without retrying', async () => {
    harness.refresh.mockRejectedValue(new Error('synthetic invalid session'));
    fail(); await vi.advanceTimersByTimeAsync(60_000);
    expect(harness.refresh).toHaveBeenCalledTimes(1);
    expect(tokens.getAccess()).toBeNull();
    expect(harness.client.auth).toEqual({});
    expect(vi.getTimerCount()).toBe(0);
  });

  it('an explicitly new anonymous-to-authenticated lifecycle receives a new allowance', async () => {
    for (const delay of [500, 1000, 2000]) { fail(); await vi.advanceTimersByTimeAsync(delay); }
    fail(); await vi.advanceTimersByTimeAsync(0);
    expect(tokens.getAccess()).toBeNull();
    tokens.setAccess('synthetic-new-login');
    fail(); await vi.advanceTimersByTimeAsync(500);
    expect(harness.refresh).toHaveBeenCalledTimes(4);
    expect(tokens.getAccess()).not.toBeNull();
    expect(connected).toBe(true);
  });

  it('HTTP refresh after exhaustion cannot restart authenticated socket attempts', async () => {
    for (const delay of [500, 1000, 2000]) { fail(); await vi.advanceTimersByTimeAsync(delay); }
    fail(); await vi.advanceTimersByTimeAsync(0);
    const count = connect.mock.calls.length;
    tokens.setAccess('synthetic-later-http-refresh', 'refresh');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(connect).toHaveBeenCalledTimes(count);
    expect(harness.refresh).toHaveBeenCalledTimes(3);
    expect(harness.client.auth).toEqual({});
    expect(connected).toBe(true);
  });

  it('explicit authentication cancels an older lifecycle backoff', async () => {
    fail(); await vi.advanceTimersByTimeAsync(0);
    tokens.setAccess('synthetic-explicit-login');
    const count = connect.mock.calls.length;
    expect(harness.client.auth).toEqual({ token: 'synthetic-explicit-login' });
    await vi.advanceTimersByTimeAsync(500);
    expect(connect).toHaveBeenCalledTimes(count);
    fail(); await vi.advanceTimersByTimeAsync(500);
    expect(harness.refresh).toHaveBeenCalledTimes(2);
    expect(connected).toBe(true);
  });
});
