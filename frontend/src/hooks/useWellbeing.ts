'use client';

import { useEffect } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { isCalm, useWellbeingStore } from '@/stores/wellbeingStore';

/** Wellbeing summary for the signed-in user, loaded once per session. */
export function useWellbeing() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const store = useWellbeingStore();
  const { loaded, loading, fetch } = store;

  useEffect(() => {
    if (isAuthenticated && !loaded && !loading) void fetch();
  }, [isAuthenticated, loaded, loading, fetch]);

  return { ...store, calm: isAuthenticated && isCalm(store.data) };
}
