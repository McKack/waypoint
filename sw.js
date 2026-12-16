// Offline shell for the hosted (standalone) version. Network-first for the page so updates arrive; cache fallback offline.
const C = 'waypoint-v30';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-64.png', './vendor/leaflet.js', './vendor/leaflet.css', './vendor/jsqr.js', './vendor/qrcode.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (r.mode === 'navigate') {
    const app = /\/(index\.html)?$/.test(new URL(r.url).pathname); // only the app page is the offline fallback, not privacy/terms
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(C).then(c => c.put(app ? './index.html' : r, cp)); return res; }).catch(() => caches.match(app ? './index.html' : r)));
    return;
  }
  e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); } return res; })));
});
