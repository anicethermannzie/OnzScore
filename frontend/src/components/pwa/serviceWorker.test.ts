import { describe, expect, it, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import manifest from '@/app/manifest';

type Event = {
  request?: { method: string; url: string; mode?: string };
  respondWith?: ReturnType<typeof vi.fn>;
  waitUntil?: (pending: Promise<unknown>) => void;
};

function worker() {
  const listeners: Record<string, (event: Event) => void> = {};
  const cache = { addAll: vi.fn().mockResolvedValue(undefined), put: vi.fn().mockResolvedValue(undefined) };
  const caches = { open: vi.fn().mockResolvedValue(cache), match: vi.fn().mockResolvedValue('cached asset') };
  const fetch = vi.fn();
  runInNewContext(readFileSync(new URL('../../../public/sw.js', import.meta.url), 'utf8'), {
    self: { location: { origin: 'https://onzscore.test' }, skipWaiting: vi.fn(),
      addEventListener: (name: string, callback: (event: Event) => void) => { listeners[name] = callback; } },
    caches, fetch, URL,
  });
  return { listeners, cache, caches, fetch };
}

describe('manual service worker', () => {
  it('precaches the splash and every icon URL used by the manifest', async () => {
    const { listeners, cache } = worker();
    let pending: Promise<unknown> | undefined;
    listeners.install({ waitUntil: (value) => { pending = value; } });
    await pending;
    const urls = cache.addAll.mock.calls[0][0] as string[];
    expect(urls).toContain('/brand/onzscore-mark.png');
    for (const icon of manifest().icons || []) expect(urls).toContain(icon.src);
    for (const url of urls) expect(existsSync(new URL(`../../../public${url.split('?')[0]}`, import.meta.url))).toBe(true);
  });

  it('keeps API requests outside the worker cache', () => {
    const { listeners, caches, fetch } = worker();
    const respondWith = vi.fn();
    listeners.fetch({ request: { method: 'GET', url: 'https://onzscore.test/api/predictions/today' }, respondWith });
    expect(respondWith).not.toHaveBeenCalled();
    expect(caches.match).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('can serve the splash logo from cache without the network', async () => {
    const { listeners, fetch } = worker();
    const respondWith = vi.fn();
    listeners.fetch({ request: { method: 'GET', url: 'https://onzscore.test/brand/onzscore-mark.png' }, respondWith });
    await expect(respondWith.mock.calls[0][0]).resolves.toBe('cached asset');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('preserves the offline navigation fallback', async () => {
    const { listeners, fetch, caches } = worker();
    fetch.mockRejectedValue(new Error('Offline'));
    const respondWith = vi.fn();
    listeners.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://onzscore.test/matches' }, respondWith });
    await expect(respondWith.mock.calls[0][0]).resolves.toBe('cached asset');
    expect(caches.match).toHaveBeenCalledWith('/offline.html');
  });
});
