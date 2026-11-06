'use client';

import { useHydrated } from '@/hooks/useHydrated';
import { useAuth } from '@/hooks/useAuth';
import { WordmarkText } from '@/components/common/Wordmark';
import { LandingPage } from '@/components/landing/LandingPage';
import { HomeScreen } from '@/components/home-screen/HomeScreen';

export default function HomePage() {
  const { isAuthenticated, isLoading } = useAuth();
  const mounted = useHydrated();


  // Hydration / initial loading fallback
  if (!mounted || isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] gap-3 bg-background">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-sm bg-primary animate-live-pulse" />
          <WordmarkText className="font-mono text-lg" />
        </div>
        <div className="label">loading matches</div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <HomeScreen />;
  }

  return <LandingPage />;
}


