'use client';

import { useHydrated } from '@/hooks/useHydrated';
import { useAuth } from '@/hooks/useAuth';
import { HeroSkeleton, ListSkeleton } from './HomeStates';
import { HomeScreen } from './HomeScreen';

/** The match list. Shown at /matches for everyone and at / for signed-in members. */
export function ListScreen() {
  const { isLoading } = useAuth();
  const mounted = useHydrated();

  // Before hydration: the shape of the list, so the screen does not jump when it arrives.
  if (!mounted || isLoading) {
    return (
      <>
        <HeroSkeleton />
        <ListSkeleton />
      </>
    );
  }

  return <HomeScreen />;
}
