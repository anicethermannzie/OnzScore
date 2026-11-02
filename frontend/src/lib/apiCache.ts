import type { ApiFixture } from '@/types';

/**
 * Small in-memory cache for read-only API calls.
 *
 * Why: the home screen, the match list, the picks page and every match page
 * each ask for the same "today" data. Without this, every screen change
 * waits on the network again. Here a second caller gets the same answer at
 * once (or joins the request already in flight).
 *
 * Only responses that are identical for every visitor, or that are keyed by
 * the signed-in session, belong here. Errors are never cached.
 */

interface Entry {
  at: number;
  value?: unknown;
  pending?: Promise<unknown>;
}

const MAX_ENTRIES = 200;
const store = new Map<string, Entry>();

function trim() {
  while (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
}

export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, now: () => number = Date.now): Promise<T> {
  const hit = store.get(key);
  if (hit) {
    if (hit.pending) return hit.pending as Promise<T>;
    if (now() - hit.at < ttlMs) return Promise.resolve(hit.value as T);
  }
  const pending: Promise<T> = load().then(
    (value) => {
      store.set(key, { at: now(), value });
      trim();
      return value;
    },
    (error: unknown) => {
      if (store.get(key)?.pending === pending) store.delete(key);
      throw error;
    },
  );
  store.set(key, { at: now(), pending });
  return pending;
}

export function clearApiCache() {
  store.clear();
  seeds.clear();
}

// ── Fixtures seen in a list ───────────────────────────────────────────────────
// A match list already carries each match's teams, league, time and score.
// Remembering them lets the match page draw its header at once while the
// fresh copy loads, instead of showing an empty skeleton.

const SEED_TTL_MS = 10 * 60_000;
const MAX_SEEDS = 500;
const seeds = new Map<number, { at: number; fixture: ApiFixture }>();

function isFixture(value: unknown): value is ApiFixture {
  const f = value as Partial<ApiFixture> | null;
  return Boolean(
    f && typeof f.fixture?.id === 'number' && f.fixture.status && f.teams?.home && f.teams?.away && f.league && f.goals,
  );
}

export function seedFixtures(data: unknown, now: number = Date.now()) {
  const d = data as { response?: unknown[]; club?: unknown[]; international?: unknown[] } | null;
  const lists = [d?.response, d?.club, d?.international];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!isFixture(item)) continue;
      seeds.set(item.fixture.id, { at: now, fixture: item });
    }
  }
  while (seeds.size > MAX_SEEDS) {
    const oldest = seeds.keys().next().value;
    if (oldest === undefined) break;
    seeds.delete(oldest);
  }
}

export function peekSeedFixture(id: number, now: number = Date.now()): ApiFixture | null {
  const hit = seeds.get(id);
  if (!hit) return null;
  if (now - hit.at > SEED_TTL_MS) {
    seeds.delete(id);
    return null;
  }
  return hit.fixture;
}
