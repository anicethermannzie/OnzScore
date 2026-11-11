'use client';

import { useHydrated } from '@/hooks/useHydrated';
import { useAuth } from '@/hooks/useAuth';
import { LandingPage } from '@/components/landing/LandingPage';
import { ListScreen } from './ListScreen';

/**
 * The front door: a visitor sees the public page, a signed-in member the match list.
 * `visitorHint` comes from the server (no session cookie) so the first paint is already right;
 * once the client knows the real state, it wins.
 */
export function HomeSwitch({ visitorHint }: { visitorHint: boolean }) {
  const { isAuthenticated, isLoading } = useAuth();
  const mounted = useHydrated();
  if (!mounted || isLoading) return visitorHint ? <LandingPage /> : <ListScreen />;
  return isAuthenticated ? <ListScreen /> : <LandingPage />;
}
