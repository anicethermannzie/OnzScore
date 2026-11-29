import { create } from 'zustand';
import { authApi, type VerificationChallenge } from '@/lib/api';
import { toCodeError } from '@/lib/codeError';
import { sessionNotice } from '@/lib/sessionNotice';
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
/** A code is waiting to be entered. `next` is where to go once it is accepted. */
export type PendingVerification = Omit<VerificationChallenge, 'status'> & { next: '/' | '/welcome' };
const CHALLENGE_KEY = 'betaction-verification';
// Kept in sessionStorage so a reload of the code screen does not lose the request; it dies with the tab.
function readChallenge(): PendingVerification | null {
  try {
    const raw = typeof window === 'undefined' ? null : sessionStorage.getItem(CHALLENGE_KEY);
    return raw ? (JSON.parse(raw) as PendingVerification) : null;
  } catch { return null; }
}
function writeChallenge(challenge: PendingVerification | null) {
  try {
    if (challenge) sessionStorage.setItem(CHALLENGE_KEY, JSON.stringify(challenge)); else sessionStorage.removeItem(CHALLENGE_KEY);
  } catch { /* storage may be disabled: the code screen then works for this page view only */ }
}
const toPending = (c: VerificationChallenge, next: PendingVerification['next']): PendingVerification => ({
  purpose: c.purpose, challengeId: c.challengeId, emailHint: c.emailHint, emailSent: c.emailSent,
  expiresInSeconds: c.expiresInSeconds, resendAfterSeconds: c.resendAfterSeconds, next,
});

interface AuthState {
  user: User | null;
  /** Set while the server waits for an e-mailed code (after registering, or from a new device). */
  challenge: PendingVerification | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  initialized: boolean;
  error: string | null;
  setAuth: (user: User, access: string) => void;
  setAccessToken: (token: string) => void;
  /** 'ok': signed in. 'verify': a code was e-mailed, the code screen takes over. */
  login: (email: string, password: string) => Promise<'ok' | 'verify'>;
  /** 'verify': a code was e-mailed. 'created': the server runs without codes, the account is ready to sign in. */
  register: (username: string, email: string, password: string, ageConfirmed: boolean, referralCode?: string | null, security?: { locale: 'fr' | 'en'; turnstileToken: string }) => Promise<'verify' | 'created'>;
  verifyCode: (code: string, rememberDevice: boolean) => Promise<void>;
  /** Ask for a new code. Resolves with the seconds to wait before the next request. */
  resendCode: () => Promise<number>;
  abandonVerification: () => void;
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
  user: null, challenge: readChallenge(), isAuthenticated: false, isLoading: false, initialized: false, error: null,
  setAuth: (user, access) => { idleSession.ensureStarted(); authTokens.setAccess(access); set({ user, isAuthenticated: true, initialized: true, error: null }); },
  setAccessToken: authTokens.setAccess,
  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      if (initialization) await initialization;
      if (idleRevocation) await idleRevocation;
      const { data } = await authApi.login(email, password);
      if (!('accessToken' in data)) {
        // Correct password, but the address is not verified yet or this device is new: a code was e-mailed.
        const challenge = toPending(data, '/');
        writeChallenge(challenge); set({ challenge });
        return 'verify';
      }
      idleSession.start();
      get().setAuth(data.user, data.accessToken);
      return 'ok';
    }
    catch (err) { const error = message(err, 'Login failed. Please try again.'); set({ error }); throw new Error(error); }
    finally { set({ isLoading: false }); }
  },
  register: async (username, email, password, ageConfirmed, referralCode, security) => {
    set({ isLoading: true, error: null });
    try {
      const { data } = await authApi.register(username, email, password, ageConfirmed, referralCode, security);
      // The server runs without e-mailed codes (ACCOUNT_EMAIL_CODES_ENABLED is off): nothing to verify.
      if (data.status !== 'verification_required') return 'created';
      // Otherwise the account exists but cannot open a session until the address is verified.
      const challenge = toPending(data as VerificationChallenge, '/welcome');
      writeChallenge(challenge); set({ challenge });
      return 'verify';
    }
    catch (err) { const error = message(err, 'Registration failed. Please try again.'); set({ error }); throw new Error(error); }
    finally { set({ isLoading: false }); }
  },
  verifyCode: async (code, rememberDevice) => {
    const challenge = get().challenge;
    if (!challenge) throw toCodeError(null);
    set({ isLoading: true, error: null });
    try {
      const { data } = await authApi.verifyCode(challenge.challengeId, code, rememberDevice);
      writeChallenge(null); set({ challenge: null });
      idleSession.start();
      get().setAuth(data.user, data.accessToken);
    }
    catch (err) { throw toCodeError(err); }
    finally { set({ isLoading: false }); }
  },
  resendCode: async () => {
    const challenge = get().challenge;
    if (!challenge) throw toCodeError(null);
    try {
      const { data } = await authApi.resendCode(challenge.challengeId);
      const next = { ...challenge, emailSent: true, resendAfterSeconds: data.resendAfterSeconds };
      writeChallenge(next); set({ challenge: next });
      return data.resendAfterSeconds;
    }
    catch (err) { throw toCodeError(err); }
  },
  abandonVerification: () => { writeChallenge(null); set({ challenge: null }); },
  logout: async () => {
    try { await authApi.logout(); }
    catch (err) { set({ error: tk('Logout failed. Please retry.') }); throw err; }
    authTokens.clear(); writeChallenge(null); set({ user: null, challenge: null, isAuthenticated: false, error: null });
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

// A third sign-in on another device ended this session: the next refresh failed with
// `session_replaced` (see lib/api.ts). Leave the signed-in screens at once; the sign-in page
// then shows "Your account was opened on another device."
if (typeof window !== 'undefined') {
  authTokens.subscribe((token) => {
    if (token === null && useAuthStore.getState().isAuthenticated && sessionNotice.peek() === 'replaced') {
      useAuthStore.setState({ user: null, isAuthenticated: false });
      window.location.assign('/login');
    }
  });
}
