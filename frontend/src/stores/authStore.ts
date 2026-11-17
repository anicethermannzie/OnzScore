import { create } from 'zustand';
import { authApi } from '@/lib/api';
import { authTokens } from '@/lib/authTokens';
import { idleSession } from '@/lib/idleSession';
import { disconnectSocket } from '@/lib/socket';
import { resetUserState } from '@/stores/resetStores';
import type { User } from '@/types';
import { tk } from '@/i18n/translate';
function message(err: unknown, fallback: string) {
  const data = (err as { response?: { data?: { error?: string; message?: string } } })?.response?.data;
  return data?.error ?? data?.message ?? fallback;
}
interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  initialized: boolean;
  error: string | null;
  setAuth: (user: User, access: string) => void;
  setAccessToken: (token: string) => void;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string, ageConfirmed: boolean, referralCode?: string | null, security?: { locale: string; turnstileToken: string }) => Promise<void>;
  logout: () => Promise<void>;
  expireSession: () => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (token: string, password: string) => Promise<void>;
  refreshAccessToken: () => Promise<void>;
  initialize: () => Promise<void>;
  clearError: () => void;
}
let initialization: Promise<void> | null = null;
let idleRevocation: Promise<void> | null = null;
export const useAuthStore = create<AuthState>((set, get) => ({
  user: null, isAuthenticated: false, isLoading: false, initialized: false, error: null,
  setAuth: (user, access) => { idleSession.ensureStarted(); authTokens.setAccess(access); set({ user, isAuthenticated: true, initialized: true, error: null }); },
  setAccessToken: authTokens.setAccess,
  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try { if (initialization) await initialization; if (idleRevocation) await idleRevocation; const { data } = await authApi.login(email, password); idleSession.start(); get().setAuth(data.user, data.accessToken); }
    catch (err) { const error = message(err, 'Login failed. Please try again.'); set({ error }); throw new Error(error); }
    finally { set({ isLoading: false }); }
  },
  register: async (username, email, password, ageConfirmed, referralCode, security) => {
    set({ isLoading: true, error: null });
    try { await authApi.register(username, email, password, ageConfirmed, referralCode, security); }
    catch (err) { const error = message(err, 'Registration failed. Please try again.'); set({ error }); throw new Error(error); }
    finally { set({ isLoading: false }); }
  },
  logout: async () => {
    try { await authApi.logout(); }
    catch (err) { set({ error: tk('Logout failed. Please retry.') }); throw err; }
    authTokens.clear(); set({ user: null, isAuthenticated: false, error: null });
  },
  expireSession: async () => {
    // Clear private UI immediately, even offline. The persisted marker prevents
    // the HttpOnly cookie from silently restoring this session on reload.
    idleSession.expire();
    disconnectSocket();
    authTokens.clear();
    set({ user: null, isAuthenticated: false, error: null });
    resetUserState();
    if (!idleRevocation) idleRevocation = authApi.logout().then(() => undefined, () => undefined).finally(() => { idleRevocation = null; });
    await idleRevocation;
  },
  deleteAccount: async (password) => {
    set({ isLoading: true, error: null });
    try { await authApi.deleteAccount(password); }
    catch (err) { const error = message(err, 'Could not delete account. Please try again.'); set({ error }); throw new Error(error); }
    finally { set({ isLoading: false }); }
    authTokens.clear(); set({ user: null, isAuthenticated: false, error: null });
  },
  forgotPassword: async (email) => {
    set({ isLoading: true, error: null });
    // The endpoint always responds 200 regardless of whether the email exists
    // (see passwordResetController.forgotPassword) — a thrown error here means
    // a genuine failure (service unreachable, rate-limited), not "not found".
    try { await authApi.forgotPassword(email); }
    catch (err) { const error = message(err, 'Could not send the reset email. Please try again.'); set({ error }); throw new Error(error); }
    finally { set({ isLoading: false }); }
  },
  resetPassword: async (token, password) => {
    set({ isLoading: true, error: null });
    try { await authApi.resetPassword(token, password); }
    catch (err) { const error = message(err, 'Could not reset your password. Please try again.'); set({ error }); throw new Error(error); }
    finally { set({ isLoading: false }); }
  },
  refreshAccessToken: async () => {
    if (idleSession.remaining() <= 0) throw new Error('Session expired after inactivity');
    const { data } = await authApi.refreshToken();
    // A logout may clear credentials between refresh publication and this
    // continuation. Do not republish a response from the previous identity.
    if (authTokens.getAccess() === data.accessToken) get().setAuth(data.user, data.accessToken);
  },
  initialize: () => {
    if (!initialization) initialization = (async () => {
      try { localStorage.removeItem('betaction-auth'); } catch { /* Storage may be disabled. */ }
      try {
        if (idleSession.remaining() <= 0) await get().expireSession();
        else await get().refreshAccessToken();
      }
      catch { authTokens.clear(); set({ user: null, isAuthenticated: false }); }
      finally { set({ initialized: true }); }
    })();
    return initialization;
  },
  clearError: () => set({ error: null }),
}));
