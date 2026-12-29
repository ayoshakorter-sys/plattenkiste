// „Weiterhören“ auf der Startseite: angefangene Alben aus dem gemeinsamen Verlauf (js/history.js). Gerechnet wird in js/stand.js.
// Titellisten kommen aus dem Speicher oder dem offenen Katalog, nie von Spotify, und nur für Alben, die gerade in Frage kommen.
import { hist } from './history.js';
import { lib, peek, complete, isOpen } from './library.js';
import { details } from './catalog.js';
import { groups, stand, albumKey, WEEKS } from './stand.js';
import { db } from './util.js';

const box = { off: {}, lists: {} }, AGAIN = 3 * 864e5, MAX = 25; // off: Album → aus der Reihe genommen am, lists: Album → { t, tracks, open }
let memo = { r: [], missing: [], all: [] }, ver = 0, busy = false, asked = 0;
export const loadWeiter = async () => { Object.assign(box, await db.get('weiter') || {}); };
const save = () => { const old = Date.now() - WEEKS; for (const m of [box.off, box.lists]) for (const [k, v] of Object.entries(m)) if ((v.t || v) < old) delete m[k]; return db.set('weiter', box).catch(() => {}); };
/** Titelliste: { tracks, open }, null: gibt es nirgends, undefined: noch nicht nachgesehen */
const known = id => { const a = lib.byId.get(id) || peek(id); if (complete(a)) return a; const l = box.lists[id]; return l?.tracks ? l : l && Date.now() - l.t < AGAIN ? null : undefined; };
const entry = (g, l, id, open = l.open || 0) => { const s = stand(l.tracks, g.plays); return s && s.at > Date.now() - WEEKS ? { ...s, id, x: g.last, tracks: l.tracks, open } : null; };
/** Angefangene Alben, das neueste zuerst: { id, x: letzter Eintrag, tracks, open, next, pos, n, mixed, share } */
export function items(n = 10) {
  if (memo.list === hist.list && memo.ver === ver && Date.now() - memo.t < 5 * 6e4) return memo.r;
  const r = [], missing = [], all = groups(hist.list);
  for (const g of all) {
    if (r.length >= n) break; if (g.ids.some(id => box.off[id] >= g.last.t)) continue;
    const id = g.last.album.id, l = known(id); if (l === undefined) missing.push(g); const e = l && entry(g, l, id); if (e) r.push(e);
  }
  r.sort((a, b) => b.at - a.at); memo = { list: hist.list, ver, t: Date.now(), r, missing, all }; return r;
}
/** Fehlende Titellisten holen, eine nach der anderen. tick, sobald dadurch ein Album dazukommt */
export async function fill(tick) {
  items(); if (busy || !memo.missing.length || !navigator.onLine) return; busy = true;
  try {
    for (let g; (g = memo.missing[0]) && asked < MAX && navigator.onLine; items()) {
      const { album: { id, name }, artists } = g.last, a = peek(id), total = a?.total || g.total; asked++;
      const x = await details({ id, name, artists: a?.artists?.[0]?.name ? a.artists : artists.slice(0, 1), total, year: a?.year || 0 }).catch(() => null), l = x?.tracks || [];
      box.lists[id] = { t: Date.now(), tracks: l.length ? l.map(t => ({ uri: t.uri, name: t.name, n: t.n, d: t.d })) : null, open: total && total === l.length ? 1 : 2 }; ver++;
      if (items().some(w => w.id === id)) tick();
    }
    await save();
  } finally { busy = false; }
}
/** Stand eines Albums für seine Seite und zum Abspielen, auch in anderer Ausgabe. null: nicht angefangen */
export function of(id) {
  items(); const a = lib.byId.get(id) || peek(id), k = a?.name && albumKey(a.artists[0]?.name, a.name), g = memo.all.find(x => x.ids.includes(id)) || memo.all.find(x => x.key === k); if (!g) return null;
  const l = known(id) || known(g.last.album.id); if (!l) return null;
  return isOpen(id) ? entry(g, l, g.last.album.id, 2) : entry(g, l, id); // ohne eigene Nummer läuft die Ausgabe von neulich, gesucht nach Namen
}
/** Aus der Reihe nehmen, bis das Album wieder läuft */
export function drop(id) { const g = memo.all.find(x => x.ids.includes(id)); (g?.ids || [id]).forEach(i => { box.off[i] = Date.now(); }); ver++; return save(); }
