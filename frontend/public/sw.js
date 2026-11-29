/* OnzScore service worker.
 *
 * Deliberately small:
 *   - navigation requests go to the network; when it fails (offline, dead
 *     signal) the user gets /offline.html instead of the browser's error page;
 *   - static build assets are served cache-first (they are content-hashed);
 *   - API responses are never cached here: predictions must be live or absent,
 *     never silently stale;
 *   - Web Push: shows the notification and opens its URL on tap.
 */
// New identity: invalidate legacy logos and install icons together.
const VERSION = 'onzscore-v5-eleven';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [
  OFFLINE_URL,
  '/brand/onzscore-mark.png',
  '/brand/onzscore-mark.png?v=11',
  '/brand/eleven-ball-256.png',
  '/brand/launch-stadium.webp',
  '/icons/icon-192.png', // Push notifications use the unversioned URL.
  '/icons/icon-192.png?v=11',
  '/icons/icon-512.png?v=11',
  '/icons/maskable-512.png?v=11',
  '/icons/apple-touch-icon.png?v=11',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/brand/')) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(request, copy)); }
        return res;
      })),
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || 'OnzScore';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'matchwise',
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if ('focus' in w) { w.navigate(target); return w.focus(); }
      }
      return self.clients.openWindow(target);
    }),
  );
});
