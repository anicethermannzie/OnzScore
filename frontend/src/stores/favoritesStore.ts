import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * The leagues the user starred.
 *
 * Enough of the league is kept to draw a pill and link to its page without a fetch.
 * Persisted to localStorage, so it is per-device; `reset()` is called on logout (see
 * stores/resetStores.ts) so one person's favourites are not shown to the next person
 * on a shared browser.
 *
 * It starts empty. An earlier version was seeded with demo favourites, which showed
 * every new visitor leagues they had never chosen.
 */
export interface FavoriteLeague {
  id: number;
  name: string;
  country?: string | null;
  flag?: string;
  logo?: string;
}

/** A match the user starred. Enough is kept to list it without a fetch, even on another day. */
export interface FavoriteMatch {
  id: number;
  /** Kick-off, ISO. */
  date: string;
  home: { name: string; logo?: string };
  away: { name: string; logo?: string };
  league: { id: number; name: string };
}

interface FavoritesState {
  leagues: FavoriteLeague[];
  matches: FavoriteMatch[];
  /** Adds the match, or removes it when it is already a favourite. */
  toggleMatch: (match: FavoriteMatch) => void;
  removeMatch: (id: number) => void;
  /** Adds the league, or removes it when it is already a favourite. */
  toggleLeague: (league: FavoriteLeague) => void;
  removeLeague: (id: number) => void;
  reset: () => void;
}

// The storage key keeps the legacy "betaction" prefix: renaming it would silently drop every
// user's saved favourites.
export const FAVORITES_STORAGE_KEY = 'betaction_favorites';

export const useFavoritesStore = create<FavoritesState>()(
  persist(
    (set) => ({
      leagues: [],
      matches: [],
      toggleMatch: (match) =>
        set((state) =>
          state.matches.some((item) => item.id === match.id)
            ? { matches: state.matches.filter((item) => item.id !== match.id) }
            : { matches: [...state.matches, match] },
        ),
      removeMatch: (id) => set((state) => ({ matches: state.matches.filter((item) => item.id !== id) })),
      toggleLeague: (league) =>
        set((state) =>
          state.leagues.some((item) => item.id === league.id)
            ? { leagues: state.leagues.filter((item) => item.id !== league.id) }
            : { leagues: [...state.leagues, league] },
        ),
      removeLeague: (id) => set((state) => ({ leagues: state.leagues.filter((item) => item.id !== id) })),
      reset: () => set({ leagues: [], matches: [] }),
    }),
    {
      name: FAVORITES_STORAGE_KEY,
      version: 1,
      partialize: (state) => ({ leagues: state.leagues, matches: state.matches }),
    },
  ),
);
