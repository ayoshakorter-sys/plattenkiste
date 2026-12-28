// Start aus dem Speicher: die App liegt komplett auf dem Gerät und öffnet auch bei schlechtem Netz sofort.
// Bei jeder Veröffentlichung CACHE hochzählen, sonst sehen Geräte die neue Version nicht (tools/check-sw.mjs prüft die Liste).
const CACHE = 'pk-10';
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-180.png', 'data/genres.json', ...['app', 'apple', 'catalog', 'concerts', 'config', 'discover', 'explore', 'genrelist', 'genres', 'history', 'home', 'icons', 'import', 'labels', 'library', 'notes', 'own', 'player', 'press', 'queue', 'radio', 'shard', 'smart', 'spotify', 'swipe', 'util'].map(f => `js/${f}.js`)];
const LOCAL = self.location.hostname === '127.0.0.1'; // Mac-App: Dateien liegen ohnehin lokal, immer frisch nehmen
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('pk-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const key = (u.origin + u.pathname).replace(/index\.html$/, ''); // ohne ?code=… vom Login
  const hit = () => caches.open(CACHE).then(c => c.match(key));
  e.respondWith(LOCAL ? fetch(e.request).catch(async () => (await hit()) || Response.error()) : hit().then(async r => { if (r) return r; const n = await fetch(e.request); if (n.ok && u.pathname.endsWith('/data/albums.json')) { const c = n.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(key, c))); } return n; })); // Albumkatalog erst laden, wenn er gebraucht wird
});
