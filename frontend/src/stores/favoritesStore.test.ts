import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PL = { id: 39, name: 'Premier League', country: 'England', flag: '🏴', logo: 'https://media.api-sports.io/football/leagues/39.png' };
const LIGUE_1 = { id: 61, name: 'Ligue 1', country: 'France' };

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

async function freshStore() {
  vi.resetModules();
  return import('./favoritesStore');
}

describe('favoritesStore', () => {
  let storage: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('starts empty: nothing is pre-selected for a new visitor', async () => {
    const { useFavoritesStore } = await freshStore();
    expect(useFavoritesStore.getState().leagues).toEqual([]);
  });

  it('adds a league, and removes it when toggled again', async () => {
    const { useFavoritesStore } = await freshStore();
    useFavoritesStore.getState().toggleLeague(PL);
    expect(useFavoritesStore.getState().leagues).toEqual([PL]);
    useFavoritesStore.getState().toggleLeague(PL);
    expect(useFavoritesStore.getState().leagues).toEqual([]);
  });

  it('keeps several leagues in the order they were starred, without duplicates', async () => {
    const { useFavoritesStore } = await freshStore();
    useFavoritesStore.getState().toggleLeague(LIGUE_1);
    useFavoritesStore.getState().toggleLeague(PL);
    useFavoritesStore.getState().toggleLeague({ ...PL });
    useFavoritesStore.getState().toggleLeague({ ...PL });
    expect(useFavoritesStore.getState().leagues.map((l) => l.id)).toEqual([61, 39]);
  });

  it('removeLeague drops only that league, and ignores one that is not there', async () => {
    const { useFavoritesStore } = await freshStore();
    useFavoritesStore.getState().toggleLeague(PL);
    useFavoritesStore.getState().toggleLeague(LIGUE_1);
    useFavoritesStore.getState().removeLeague(39);
    useFavoritesStore.getState().removeLeague(12345);
    expect(useFavoritesStore.getState().leagues.map((l) => l.id)).toEqual([61]);
  });

  it('reset clears everything (called on logout so a shared browser does not leak favourites)', async () => {
    const { useFavoritesStore } = await freshStore();
    useFavoritesStore.getState().toggleLeague(PL);
    useFavoritesStore.getState().reset();
    expect(useFavoritesStore.getState().leagues).toEqual([]);
  });

  it('persists only the leagues, under the legacy storage key', async () => {
    const { useFavoritesStore, FAVORITES_STORAGE_KEY } = await freshStore();
    expect(FAVORITES_STORAGE_KEY).toBe('betaction_favorites');
    useFavoritesStore.getState().toggleLeague(PL);
    const saved = JSON.parse(storage.data.get('betaction_favorites') ?? 'null');
    expect(saved.state).toEqual({ leagues: [PL] }); // no functions, nothing else
    expect(saved.version).toBe(1);
  });

  it('restores the favourites saved by an earlier visit', async () => {
    storage.setItem('betaction_favorites', JSON.stringify({ state: { leagues: [LIGUE_1] }, version: 1 }));
    const { useFavoritesStore } = await freshStore();
    expect(useFavoritesStore.getState().leagues).toEqual([LIGUE_1]);
  });
});
