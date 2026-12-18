/* Offline support: tries the network first so updates show up, and falls back to the saved copy when offline. */
const CACHE = 'frontier-command-v1';
const FILES = ["./", "index.html", "manifest.json", "apple-touch-icon.png", "icon-512.png", "js/data.js", "js/engine.js", "js/render.js", "js/missions-whiteout.js", "js/ui.js"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
