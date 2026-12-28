// Start aus dem Speicher: die App liegt komplett auf dem Gerät und öffnet auch bei schlechtem Netz sofort.
// Bei jeder Veröffentlichung CACHE hochzählen, sonst sehen Geräte die neue Version nicht (tools/check-sw.mjs prüft die Liste).
const CACHE = 'pk-23';
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-180.png', 'data/genres.json', ...['acts', 'alarm', 'app', 'apple', 'barcode', 'bio', 'catalog', 'concerts', 'config', 'credits', 'discover', 'essential', 'explore', 'farbe', 'finger', 'genrelist', 'genres', 'grob', 'history', 'hochkant', 'home', 'icons', 'import', 'keller', 'kexp', 'labels', 'labeltipps', 'leute', 'library', 'lists', 'lyrics', 'mbrainz', 'merk', 'needle', 'netz', 'notes', 'nummern', 'odd', 'own', 'player', 'press', 'queue', 'radio', 'rank', 'shard', 'smart', 'spotify', 'stoebern', 'swipe', 'tv', 'util', 'vinyl'].map(f => `js/${f}.js`)];
const LOCAL = self.location.hostname === '127.0.0.1'; // Mac-App: Dateien liegen ohnehin lokal, immer frisch nehmen
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('pk-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Cover und Fotos bleiben auf dem Gerät. Jede Adresse gehört fest zu einem Bild, deshalb muss nie nachgefragt werden.
const PICS = 'bilder-1', MAXPICS = 2500, HOSTS = /^(coverartarchive\.org|i\.scdn\.co|mosaic\.scdn\.co|image-cdn-[\w-]+\.spotifycdn\.com|is\d-ssl\.mzstatic\.com|upload\.wikimedia\.org)$/;
let put = 0;
async function picture(req) {
  const c = await caches.open(PICS), old = await c.match(req.url); if (old) return old;
  const r = await fetch(req.url, { mode: 'cors', credentials: 'omit' }).catch(() => null); if (!r) return fetch(req); // Anbieter erlaubt kein Speichern
  if (r.ok) { const n = r.clone(); c.put(req.url, n).then(async () => { if (++put % 60 === 1) { const k = await c.keys(); await Promise.all(k.slice(0, Math.max(0, k.length - MAXPICS)).map(x => c.delete(x))); } }).catch(() => caches.delete(PICS)); }
  return r;
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'GET' && e.request.destination === 'image' && HOSTS.test(u.hostname)) return e.respondWith(picture(e.request));
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const key = (u.origin + u.pathname).replace(/index\.html$/, ''); // ohne ?code=… vom Login
  const hit = () => caches.open(CACHE).then(c => c.match(key));
  e.respondWith(LOCAL ? fetch(e.request).catch(async () => (await hit()) || Response.error()) : hit().then(async r => { if (r) return r; const n = await fetch(e.request); if (n.ok && u.pathname.endsWith('/data/albums.json')) { const c = n.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(key, c))); } return n; })); // Albumkatalog erst laden, wenn er gebraucht wird
});
