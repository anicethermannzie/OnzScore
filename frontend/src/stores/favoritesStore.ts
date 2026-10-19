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

interface FavoritesState {
  leagues: FavoriteLeague[];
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
      toggleLeague: (league) =>
        set((state) =>
          state.leagues.some((item) => item.id === league.id)
            ? { leagues: state.leagues.filter((item) => item.id !== league.id) }
            : { leagues: [...state.leagues, league] },
        ),
      removeLeague: (id) => set((state) => ({ leagues: state.leagues.filter((item) => item.id !== id) })),
      reset: () => set({ leagues: [] }),
    }),
    {
      name: FAVORITES_STORAGE_KEY,
      version: 1,
      partialize: (state) => ({ leagues: state.leagues }),
    },
  ),
);
