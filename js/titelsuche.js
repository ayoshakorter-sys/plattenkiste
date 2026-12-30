// Songs suchen: erst alles, was schon auf dem Gerät ist (gespeicherte Alben, eigene Dateien, Playlists, Lieblingstitel), dann der offene Katalog von Apple.
import { lib, shelf, favTracks, plainPlaylists, trackKey } from './library.js';
import { eigen } from './eigen.js';
import { songs } from './apple.js';
import { norm } from './util.js';

let index = [], sig = '';
function bauen() {
  const pl = plainPlaylists(), s = [lib.albums.length, lib.synced, eigen.alben.length, eigen.alben[0]?.id, lib.herz?.l.length, lib.herz?.t, pl.length, pl.reduce((n, p) => n + (lib.items[p.id]?.items.length || 0), 0)].join(); if (s === sig) return index; sig = s; index = [];
  const put = (t, a) => { if (t?.uri && t.name) index.push({ n: norm(t.name), s: norm(`${t.name} ${t.artists}`), t, a }); };
  for (const a of shelf()) { const { tracks, ...kopf } = a; tracks?.forEach(t => put(t, { ...kopf, tracks: null })); }
  favTracks().forEach(t => put(t)); for (const p of pl) lib.items[p.id]?.items.forEach(t => put(t)); return index;
}
/** Titel aus der eigenen Sammlung, jeder einmal. treff(Name, Suche) sagt, wie gut es passt */
export function eigeneTitel(q, treff) {
  const w = q.split(/\s+/).filter(Boolean), m = new Map(); if (q.length < 3) return [];
  for (const x of bauen()) if (w.every(y => x.s.includes(y)) && w.some(y => x.n.includes(y))) { const k = trackKey(x.t.artists || '', x.t.name); if (!m.has(k)) m.set(k, { ...x.t, album: x.a || x.t.album, w: treff(x.t.name, q) }); }
  return [...m.values()].sort((a, b) => b.w - a.w || a.name.length - b.name.length);
}
const fund = new Map();
/** Titel aus Apples Katalog. Die Nummer bei Spotify wird erst beim Antippen gesucht (js/titelfund.js), so kostet das Suchen dort nichts */
export async function katalogTitel(q) {
  const k = norm(q); if (k.length < 3) return []; if (fund.has(k)) return fund.get(k);
  const seen = new Set(), l = (await songs(q, 25)).filter(x => { const y = trackKey(x.artistName, x.trackName); return !seen.has(y) && seen.add(y); }).map(x => ({ title: x.trackName, artist: x.artistName, album: x.collectionName || '', img: (x.artworkUrl100 || '').replace('100x100', '300x300'), ms: x.trackTimeMillis || 0 }));
  if (fund.size > 60) fund.clear(); fund.set(k, l); return l;
}
