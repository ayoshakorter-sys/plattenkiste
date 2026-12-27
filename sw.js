// Network-first: online immer die neueste Version, offline die letzte gespeicherte.
const CACHE = 'pk-2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const key = u.origin + u.pathname; // ohne ?code=… vom Login
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(key, c))); }
    return r;
  }).catch(async () => (await caches.match(key)) || Response.error()));
});
