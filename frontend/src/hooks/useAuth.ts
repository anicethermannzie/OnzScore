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
      await store.login(email, password);
      router.replace('/');
    },
    [store, router]
  );

  // ── Register → sign in → welcome ─────────────────────────────────────────────

  const register = useCallback(
    async (username: string, email: string, password: string, ageConfirmed: boolean, referralCode?: string | null) => {
      await store.register(username, email, password, ageConfirmed, referralCode);
      // Sign straight in: making a new user retype what they just typed loses
      // people. If that fails for any reason, the login page still works.
      try {
        await store.login(email, password);
        // New account: two quick questions, then the page the user wants.
        router.replace('/welcome');
      } catch {
        router.replace('/login?registered=1');
      }
    },
    [store, router]
  );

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
