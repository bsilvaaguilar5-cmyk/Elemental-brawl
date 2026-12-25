// Keeps the last played version on the phone so the game also starts offline.
// Built files have a hash in their name, so a cached one never goes stale.
const CACHE = 'elemental-brawl';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const hashed = url.pathname.includes('/assets/');
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const saved = await cache.match(e.request, { ignoreSearch: true });
      if (saved && hashed) return saved;
      try {
        const fresh = await fetch(e.request);
        if (fresh.ok) {
          await cache.put(e.request, fresh.clone());
          if (e.request.mode === 'navigate') e.waitUntil(prune(cache, await fresh.clone().text()));
        }
        return fresh;
      } catch (err) {
        if (saved) return saved;
        throw err;
      }
    })(),
  );
});

/** Drop files of older versions: scripts the new page no longer names. */
async function prune(cache, html) {
  const entry = html.match(/assets\/index-[\w-]+\.js/)?.[0];
  if (!entry) return;
  const keys = await cache.keys();
  if (keys.some((k) => k.url.endsWith(entry))) return;
  await Promise.all(keys.filter((k) => k.url.includes('/assets/')).map((k) => cache.delete(k)));
}
