'use client';

import { useHydrated } from '@/hooks/useHydrated';
import { useAuth } from '@/hooks/useAuth';
import { HeroSkeleton, ListSkeleton } from '@/components/home-screen/HomeStates';
import { HomeScreen } from '@/components/home-screen/HomeScreen';

export default function HomePage() {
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


