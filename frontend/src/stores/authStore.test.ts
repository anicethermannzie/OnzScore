import { beforeEach, afterEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', () => ({ authApi: { logout: vi.fn(), login: vi.fn(), refreshToken: vi.fn() } }));
vi.mock('@/lib/socket', () => ({ disconnectSocket: vi.fn() }));
vi.mock('@/stores/resetStores', () => ({ resetUserState: vi.fn() }));

beforeEach(() => {
  vi.resetModules();
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value), removeItem: (key: string) => data.delete(key) });
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('clears credentials immediately when idle revocation cannot reach the server', async () => {
  const { authApi } = await import('@/lib/api');
  vi.mocked(authApi.logout).mockRejectedValue(new Error('offline'));
  const { useAuthStore } = await import('./authStore');
  const { authTokens } = await import('@/lib/authTokens');
  const { resetUserState } = await import('./resetStores');
  const { disconnectSocket } = await import('@/lib/socket');
  useAuthStore.getState().setAccessToken('private-access');
  useAuthStore.setState({ isAuthenticated: true });
  const done = useAuthStore.getState().expireSession();
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  expect(authTokens.getAccess()).toBe(null);
  expect(resetUserState).toHaveBeenCalledOnce();
  expect(disconnectSocket).toHaveBeenCalledOnce();
  await done;
});

it('does not restore an idle cookie on reload or call refresh after expiration', async () => {
  const { idleSession } = await import('@/lib/idleSession');
  const { authApi } = await import('@/lib/api');
  vi.mocked(authApi.logout).mockRejectedValue(new Error('offline'));
  idleSession.expire();
  const { useAuthStore } = await import('./authStore');
  await useAuthStore.getState().initialize();
  expect(authApi.refreshToken).not.toHaveBeenCalled();
  expect(useAuthStore.getState().initialized).toBe(true);
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  await expect(useAuthStore.getState().refreshAccessToken()).rejects.toThrow('inactivity');
});

it('waits for old cookie revocation before accepting a fresh login', async () => {
  const { authApi } = await import('@/lib/api');
  let finish!: () => void;
  vi.mocked(authApi.logout).mockReturnValue(new Promise(resolve => { finish = () => resolve({} as Awaited<ReturnType<typeof authApi.logout>>); }));
  vi.mocked(authApi.login).mockResolvedValue({ data: { user: { id: 1, username: 'fresh', email: 'fresh@example.invalid', role: 'user', createdAt: '2026-11-13' }, accessToken: 'new-token' } } as Awaited<ReturnType<typeof authApi.login>>);
  const { useAuthStore } = await import('./authStore');
  const revocation = useAuthStore.getState().expireSession();
  const login = useAuthStore.getState().login('fresh@example.invalid', 'TestPassword123');
  expect(authApi.login).not.toHaveBeenCalled();
  finish();
  await revocation;
  await login;
  expect(useAuthStore.getState().isAuthenticated).toBe(true);
  const { idleSession, IDLE_TIMEOUT_MS } = await import('@/lib/idleSession');
  expect(idleSession.remaining()).toBeGreaterThan(IDLE_TIMEOUT_MS - 1000);
});
