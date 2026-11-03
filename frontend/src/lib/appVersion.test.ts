import { describe, expect, it } from 'vitest';
import { isChunkLoadError, shouldReload, RELOAD_GUARD_MS } from './appVersion';

describe('appVersion', () => {
  it('recognises the errors of a missing older-build file', () => {
    expect(isChunkLoadError('ChunkLoadError: Loading chunk 812 failed.')).toBe(true);
    expect(isChunkLoadError('Loading chunk app/page-3f2a failed.')).toBe(true);
    expect(isChunkLoadError('Failed to fetch dynamically imported module: /_next/static/x.js')).toBe(true);
    expect(isChunkLoadError('Importing a module script failed.')).toBe(true);
    expect(isChunkLoadError('Network Error')).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });

  it('reloads once, then not again within the guard window', () => {
    expect(shouldReload(null, 1000)).toBe(true);
    expect(shouldReload(1000, 1000 + RELOAD_GUARD_MS - 1)).toBe(false);
    expect(shouldReload(1000, 1000 + RELOAD_GUARD_MS + 1)).toBe(true);
  });
});
