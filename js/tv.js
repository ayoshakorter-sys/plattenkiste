// Brücke zu WatchLog auf dem Fernseher: gibt die eigenen Künstler weiter, dort laufen ihre Musikvideos.
// Die Mac-App legt die Liste unter ~/Library/Application Support/WatchLog ab, sie verlässt das Heimnetz nicht.
import { IS_APP } from './config.js';
import { lib, artists, artistIds, favArtistList } from './library.js';

let last = '';
export async function sendArtists() {
  if (!IS_APP || !lib.albums.length) return;
  const fav = new Set(favArtistList().map(a => a.id)), fol = new Set(lib.followed.map(a => a.id)), titles = new Map();
  lib.albums.forEach(a => { const id = a.artists[0]?.id, l = titles.get(id) || []; if (l.length < 6) titles.set(id, [...l, a.name]); });
  // Ein Künstler kann bei Spotify zwei Nummern haben (artistIds)
  const all = new Map(artists().map(a => [a.id, a])), have = new Set([...all.keys()].flatMap(artistIds)); favArtistList().forEach(a => { if (!have.has(a.id)) all.set(a.id, a); });
  // albums: damit WatchLog Namensvettern auseinanderhalten kann
  const list = [...all.values()].filter(a => a.name).map(a => { const ids = artistIds(a.id); return { id: a.id, name: a.name, count: a.count || 0, fav: ids.some(i => fav.has(i)), followed: ids.some(i => fol.has(i)), albums: ids.flatMap(i => titles.get(i) || []).slice(0, 6), img: ids.map(i => lib.images[i]).find(Boolean) || '' }; });
  const s = JSON.stringify(list); if (s === last) return;
  try { await window.webkit.messageHandlers.pk.postMessage({ cmd: 'tv', artists: list }); last = s; } catch (e) { console.warn('WatchLog: ' + (e?.message || e)); }
}
