import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Display preferences, remembered per person on this device.
 *
 * They are keyed by user id ("guest" for a visitor) so two people sharing a browser each
 * keep their own choice. Preferences are not private data, so they are not wiped on logout:
 * signing back in finds them again.
 */
interface Preferences {
  /** Match list: show the probability bar and the six figures under each match. */
  showProbabilities: boolean;
}

const DEFAULTS: Preferences = { showProbabilities: true };

interface PreferencesState {
  byUser: Record<string, Partial<Preferences>>;
  set: (userKey: string, patch: Partial<Preferences>) => void;
}

// "betaction" prefix kept, like the other storage keys (see CLAUDE.md).
export const PREFERENCES_STORAGE_KEY = 'betaction_prefs';

export const userKeyOf = (userId: number | string | null | undefined) => (userId == null ? 'guest' : String(userId));

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      byUser: {},
      set: (userKey, patch) =>
        set((state) => ({ byUser: { ...state.byUser, [userKey]: { ...state.byUser[userKey], ...patch } } })),
    }),
    { name: PREFERENCES_STORAGE_KEY, version: 1 },
  ),
);

export function preferencesOf(state: Pick<PreferencesState, 'byUser'>, userKey: string): Preferences {
  return { ...DEFAULTS, ...state.byUser[userKey] };
}
