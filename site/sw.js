// The web version of Waypoint is retired. Browsers that installed it still run its old service worker:
// this one replaces it, deletes its caches and unregisters itself, so the site shows the landing page.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
})()));
