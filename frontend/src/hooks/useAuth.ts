'use client';

import { useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/stores/authStore';
import { disconnectSocket } from '@/lib/socket';
import { resetUserState } from '@/stores/resetStores';

export function useAuth() {
  const router = useRouter();
  const store  = useAuthStore();
  useEffect(() => { void useAuthStore.getState().initialize(); }, []);

  // Auth redirects use router.replace, not push: the login/register form (or
  // a page the user may no longer see) must not stay in history, otherwise
  // Back lands on a form that immediately sends the user forward again.

  // ── Login → redirect to Picks, where today's signal sets are waiting ─────

  const login = useCallback(
    async (email: string, password: string) => {
      // 'verify': the password was right but a code was e-mailed (new device, or address not verified yet).
      const result = await store.login(email, password);
      router.replace(result === 'verify' ? '/verify' : '/');
    },
    [store, router]
  );

  // ── Register → sign in → welcome ─────────────────────────────────────────────

  const register = useCallback(
    async (username: string, email: string, password: string, ageConfirmed: boolean, referralCode?: string | null, security?: { locale: 'fr' | 'en'; turnstileToken: string }) => {
      const result = await store.register(username, email, password, ageConfirmed, referralCode, security);
      if (result === 'verify') {
        // The account cannot open a session until the address is verified: a code was e-mailed,
        // and after it is entered the verification screen sends the new user to /welcome.
        router.replace('/verify');
        return;
      }
      // Codes switched off on the server: sign straight in, as before. Making a new user retype what
      // they just typed loses people. The signup link (trial verification) was e-mailed; the layout
      // shows a reminder with a link to /verify-email until it is used. If sign-in fails for any
      // reason, the login page still works.
      try {
        const signedIn = await store.login(email, password);
        router.replace(signedIn === 'verify' ? '/verify' : '/welcome');
      } catch {
        router.replace('/login?registered=1');
      }
    },
    [store, router]
  );

  // ── E-mailed code (new account, or sign-in from a new device) ───────────────

  const verifyCode = useCallback(async (code: string, rememberDevice: boolean) => {
    const next = useAuthStore.getState().challenge?.next ?? '/';
    await store.verifyCode(code, rememberDevice);
    router.replace(next);
  }, [store, router]);

  // ── Logout → disconnect socket, clear store, send to /login ──────────────

  const logout = useCallback(async () => {
    try { await store.logout(); } catch { return; }
    // Order matters: drop the socket (which carries the old token) before
    // clearing the stores that components are still subscribed to.
    disconnectSocket();
    resetUserState();
    router.replace('/login');
  }, [store, router]);

  // ── Delete account → disconnect socket, clear store, send to / ───────────

  const deleteAccount = useCallback(async (password: string) => {
    await store.deleteAccount(password);
    // Order matters: drop the socket (which carries the old token) before
    // clearing the stores that components are still subscribed to — same as
    // logout above.
    disconnectSocket();
    resetUserState();
    router.replace('/');
  }, [store, router]);

  // ── Forgot password → stays on the page; caller shows its own success UI ──

  const forgotPassword = useCallback(async (email: string) => {
    await store.forgotPassword(email);
  }, [store]);

  // ── Reset password → redirect to /login?reset=1 ───────────────────────────

  const resetPassword = useCallback(async (token: string, password: string) => {
    await store.resetPassword(token, password);
    router.replace('/login?reset=1');
  }, [store, router]);

  // ── Guard: redirect unauthenticated users to /login ───────────────────────

  const requireAuth = useCallback(() => {
    if (store.initialized && !store.isAuthenticated) router.replace('/login');
  }, [store.initialized, store.isAuthenticated, router]);

  return {
    user:            store.user,
    challenge:       store.challenge,
    verifyCode,
    resendCode:      store.resendCode,
    abandonVerification: store.abandonVerification,
    isAuthenticated: store.isAuthenticated,
    isLoading:       store.isLoading,
    initialized:     store.initialized,
    error:           store.error,
    login,
    register,
    logout,
    deleteAccount,
    forgotPassword,
    resetPassword,
    requireAuth,
    clearError:      store.clearError,
  };
}
