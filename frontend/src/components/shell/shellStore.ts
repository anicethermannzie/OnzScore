'use client';

import { useEffect, type ReactNode } from 'react';
import { create } from 'zustand';

/**
 * What a page may change in the shared header: its title (a competition name, a team),
 * and one extra button on the right (the favourite star on a match page).
 * Everything else comes from the route (see screens.ts).
 */
export interface HeaderOverride {
  title?: string;
  action?: ReactNode;
}

interface ShellState {
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
  header: HeaderOverride | null;
  setHeader: (header: HeaderOverride | null) => void;
}

export const useShellStore = create<ShellState>((set) => ({
  menuOpen: false,
  setMenuOpen: (menuOpen) => set({ menuOpen }),
  header: null,
  setHeader: (header) => set({ header }),
}));

/** Call from a page to set the header title and/or its extra button while the page is shown. */
export function useShellHeader(title: string | undefined, action?: ReactNode): void {
  const setHeader = useShellStore((s) => s.setHeader);
  useEffect(() => {
    setHeader({ title, action });
    return () => setHeader(null);
  }, [setHeader, title, action]);
}
