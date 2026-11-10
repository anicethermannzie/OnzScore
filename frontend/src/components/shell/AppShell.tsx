'use client';

import { usePathname } from 'next/navigation';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { AppHeader } from './AppHeader';
import { FloatingBar } from './FloatingBar';
import { MenuContent, SideMenu } from './SideMenu';
import { screenFor } from './screens';

/**
 * The v3 shell, shared by members and visitors: pitch header, side menu, floating bottom bar,
 * on the pale field. Content is one column, 560px at most, centred.
 * From 1280px the menu stays open as a left rail and the drawer is not used.
 */
export function AppShell({ children, overlays }: { children: React.ReactNode; overlays?: React.ReactNode }) {
  const pathname = usePathname() ?? '/';
  const screen = screenFor(pathname);

  return (
    <div className="min-h-screen bg-field text-ink xl:pl-[306px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[306px] border-r border-chalk xl:block">
        <MenuContent />
      </aside>
      <SideMenu />
      <AppHeader screen={screen} railVisible />
      <main className="mx-auto w-full max-w-[560px] pb-[calc(104px+env(safe-area-inset-bottom))]">
        {/* A crash in a page leaves the header, the menu and the bar usable. */}
        <ErrorBoundary>{children}</ErrorBoundary>
        {overlays}
      </main>
      <FloatingBar active={screen.tab} railVisible />
    </div>
  );
}
