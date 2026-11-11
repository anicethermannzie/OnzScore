'use client';

import { usePathname } from 'next/navigation';
import { useHydrated } from '@/hooks/useHydrated';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { BetSlip } from '../betslip/BetSlip';
import { ToastHost } from '@/components/common/ToastHost';
import { useAuth } from '@/hooks/useAuth';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { SwipeNavigator } from './SwipeNavigator';
import { AppShell } from '@/components/shell/AppShell';
import { hasShell } from '@/components/shell/screens';

interface MainLayoutProps {
  children: React.ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const { isAuthenticated } = useAuth();
  const mounted = useHydrated();

  const showAppShell = mounted && isAuthenticated;
  const pathname = usePathname() ?? '/';

  // Every screen of the app, for members and visitors, sits in the v3 shell.
  if (hasShell(pathname)) {
    return (
      <>
        {showAppShell && <SwipeNavigator />}
        <AppShell
          overlays={showAppShell ? <ErrorBoundary fallback={null}><BetSlip /></ErrorBoundary> : null}
        >
          {children}
        </AppShell>
        <ToastHost />
      </>
    );
  }

  // The public page draws its own header and legal footer: no app chrome around it.
  if (pathname === '/decouvrir') {
    return (
      <>
        <ErrorBoundary>{children}</ErrorBoundary>
        <ToastHost />
      </>
    );
  }

  // The welcome flow keeps its own chrome.
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <div className="flex flex-1 overflow-hidden">
        <main className="flex-1 overflow-y-auto relative pb-28 md:pb-20">
          {/*
            Page content is boundaried separately from the shell so a crash in a
            page leaves the navbar and sidebar usable — the user can navigate
            away instead of staring at a blank screen. app/error.tsx covers the
            same ground for route-level errors; this also catches components
            rendered outside the route tree, such as the bet slip below.
          */}
          <ErrorBoundary>{children}</ErrorBoundary>
        </main>
      </div>
      <Footer />
      <ToastHost />
    </div>
  );
}

