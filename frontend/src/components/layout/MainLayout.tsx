'use client';

import { usePathname } from 'next/navigation';
import { useHydrated } from '@/hooks/useHydrated';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';
import { Footer } from './Footer';
import { BetSlip } from '../betslip/BetSlip';
import { ToastHost } from '@/components/common/ToastHost';
import { useAuth } from '@/hooks/useAuth';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { SwipeNavigator } from './SwipeNavigator';
import { BottomBar, bottomTabFor } from '@/components/home-screen/BottomBar';

interface MainLayoutProps {
  children: React.ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const { isAuthenticated } = useAuth();
  const mounted = useHydrated();

  const showAppShell = mounted && isAuthenticated;
  // The home and the Analyses tab draw their own header and bottom bar, for visitors and members.
  const pathname = usePathname();
  const ownChrome = pathname === '/' || pathname === '/analyses';

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {!ownChrome && <Navbar />}
      {showAppShell && !ownChrome && <SwipeNavigator />}
      <div className="flex flex-1 overflow-hidden">
        {showAppShell && !ownChrome && <Sidebar />}
        <main className="flex-1 overflow-y-auto relative pb-28 md:pb-20">
          {/*
            Page content is boundaried separately from the shell so a crash in a
            page leaves the navbar and sidebar usable — the user can navigate
            away instead of staring at a blank screen. app/error.tsx covers the
            same ground for route-level errors; this also catches components
            rendered outside the route tree, such as the bet slip below.
          */}
          <ErrorBoundary>{children}</ErrorBoundary>
          {showAppShell && !ownChrome && (
            <ErrorBoundary fallback={null}>
              <BetSlip />
            </ErrorBoundary>
          )}
        </main>
      </div>
      {/* Signed-in pages share the home's bottom bar (phone only; wider screens use the top navigation). */}
      {showAppShell && !ownChrome && <BottomBar active={bottomTabFor(pathname)} className="md:hidden" />}
      {/* The home has its own legal line (HomeLegal) and leaves room for its fixed bottom bar. */}
      {ownChrome ? <div className="h-[calc(3.5rem+env(safe-area-inset-bottom))]" aria-hidden="true" /> : <Footer />}
      <ToastHost />
    </div>
  );
}

