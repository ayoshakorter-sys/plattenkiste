// Import aus Apple Musik: Alben lesen, auf Spotify suchen, nach Bestätigung speichern.
import { IS_APP } from './config.js';
import { api } from './spotify.js';
import { lib, ownedBy } from './library.js';
import { number, onSpotify } from './catalog.js';
import { twin, who } from './shard.js';
import { genres, classify, canon, NONE } from './genres.js';
import { db } from './util.js';

const GENERIC = new Set(['alternative', 'pop', 'rock', 'electronic', 'dance', 'world', 'hip hop', 'jazz', 'soundtrack', 'classical', 'holiday', 'r&b/soul', 'other', 'unknown', 'music']);
export const imp = { rows: [], min: 4, running: false, error: '', limit: 60 };
const key = (artist, album) => who(artist) + '|' + twin(album);
const persist = () => db.set('import', { rows: imp.rows, min: imp.min });
export const loadImport = async () => Object.assign(imp, await db.get('import') || {});
export const eligible = () => imp.rows.filter(r => r.n >= imp.min);
export const open = () => eligible().filter(r => !r.st);

/** Zeilen: [{album, artist, genre}] pro Titel → Alben */
async function takeTracks(list) {
  const m = new Map(), old = new Map(imp.rows.map(r => [key(r.artist, r.name), r]));
  for (const t of list) {
    if (!t.album || !t.artist) continue;
    const k = key(t.artist, t.album), r = m.get(k) || { name: t.album, artist: t.artist, genre: t.genre || '', n: 0 };
    r.n += t.n || 1; r.genre ||= t.genre || ''; m.set(k, r);
  }
  if (!m.size) throw new Error('In dieser Mediathek habe ich keine Alben gefunden.');
  imp.rows = [...m].map(([k, r]) => { const o = old.get(k); return o?.st ? { ...r, st: o.st, hit: o.hit, on: o.on } : r; }).sort((a, b) => b.n - a.n);
  await markOwned();
}
export async function markOwned() {
  let changed = false;
  imp.rows.forEach(r => { const a = ownedBy(r.artist, r.name) || (r.hit && lib.byId.get(r.hit.id)); if (a) { r.st = 'have'; r.on = false; changed = setGenre(a.id, r.genre) || changed; } else if (r.st === 'have') delete r.st; });
  if (changed) await db.set('albumGenres', genres.albums);
  await persist();
}
function setGenre(id, g) { const s = canon(g || ''); if (s && !GENERIC.has(s) && genres.raw[id] !== s) { genres.raw[id] = s; db.set('albumRaw', genres.raw); } const c = g ? classify([[g.toLowerCase(), 1]]) : NONE; if (c === NONE || genres.albums[id] === c) return false; genres.albums[id] = c; return true; }

export async function readApple() {
  if (!IS_APP) throw new Error('Das geht nur in der Mac-App.');
  await takeTracks(await window.webkit.messageHandlers.pk.postMessage({ cmd: 'library' }));
}
export async function readXML(file) {
  const doc = new DOMParser().parseFromString(await file.text(), 'text/xml'), top = doc.querySelector('plist > dict');
  if (!top || doc.querySelector('parsererror')) throw new Error('Das ist keine Mediathek-Datei aus der Musik-App.');
  const get = (d, k) => { for (let e = d.firstElementChild; e; e = e.nextElementSibling) if (e.tagName === 'key' && e.textContent === k) return e.nextElementSibling; };
  const out = [];
  for (const t of get(top, 'Tracks')?.querySelectorAll(':scope > dict') || []) {
    const v = k => get(t, k)?.textContent || '';
    if (get(t, 'Podcast') || get(t, 'Movie') || get(t, 'TV Show')) continue;
    out.push({ album: v('Album'), artist: get(t, 'Compilation')?.tagName === 'true' ? 'Various Artists' : v('Album Artist') || v('Artist'), genre: v('Genre') });
  }
  await takeTracks(out);
}

const LATER = 'later'; // steht in keinem offenen Verzeichnis, wird nach und nach bei Spotify gesucht
const hitOf = (r, x) => ({ id: x.id, uri: 'spotify:album:' + x.id, name: x.name || r.name, artists: [{ id: '', name: r.artist }], img: x.img || '', big: '', date: '', year: r.year || 0, label: '', type: 'album', total: x.total || x.total_tracks || 0, added: '', tracks: null });
const asked = r => ({ id: 'imp' + key(r.artist, r.name), name: r.name, artists: [{ id: '', name: r.artist }], total: 0, min: r.n, type: '' });
function take(r, x) {
  r.hit = hitOf(r, x); r.st = 'ok'; r.on = true;
  if (lib.byId.has(x.id)) { r.st = 'have'; r.on = false; }
}
/** Ein Album im Nummern-Verzeichnis nachschlagen. Kostet bei Spotify nichts. r: { artist, name, n } */
export async function find(r) {
  if (ownedBy(r.artist, r.name)) { r.st = 'have'; r.on = false; return; }
  const x = await number(asked(r)); if (x) take(r, x); else { r.st = LATER; r.on = false; }
}
/** Mehrere auf einmal, fünf nebeneinander. go() sagt, ob es weitergehen soll. */
export async function findAll(list, go, onStep) {
  let i = 0, n = 0;
  await Promise.all(Array.from({ length: 5 }, async () => { while (go() && i < list.length) { const r = list[i++]; await find(r); if (++n % 10 === 0) await onStep(n); } })); await onStep(n);
}
/** Was kein Verzeichnis kennt: höchstens ein paar pro Tag leise bei Spotify suchen, damit es uns nicht aussperrt */
let dripping = false;
export async function drip(list, save) {
  const day = new Date().toDateString(), c = JSON.parse(localStorage.getItem('pk.drip') || '{}'); let n = c.day === day ? c.n : 0; if (dripping) return; dripping = true;
  try {
    for (const r of list.filter(r => r.st === LATER)) {
      if (n >= 20) break; localStorage.setItem('pk.drip', JSON.stringify({ day, n: ++n }));
      const x = await onSpotify(asked(r), true); if (x) take(r, { ...x, name: x.name || r.name, img: x.images?.find(y => y.width <= 320)?.url || x.images?.[0]?.url || '' }); else r.st = 'none'; await save();
    }
  } catch (e) { if (e.status !== 429 && !e.offline) throw e; } finally { dripping = false; }
}
export const dripImport = () => drip(eligible(), persist);
export async function search(onUpdate) {
  if (imp.running) return;
  imp.running = true; imp.error = ''; onUpdate();
  try { await markOwned(); await findAll(open(), () => imp.running, async () => { await persist(); onUpdate(); }); }
  catch (e) { imp.error = e.message; }
  finally { imp.running = false; await persist(); onUpdate(); }
}
export const pause = () => { imp.running = false; };
export async function save(onStep) {
  const seen = new Set(), rows = eligible().filter(r => r.on && r.hit && r.st !== 'have');
  // älteste Auswahl zuerst, damit die größten Alben in Spotify oben landen
  const ids = rows.filter(r => !seen.has(r.hit.id) && seen.add(r.hit.id)).reverse();
  await putAll(ids, async (part, n) => { part.forEach(r => { r.st = 'have'; r.on = false; setGenre(r.hit.id, r.genre); }); onStep(n, ids.length); await persist(); await db.set('albumGenres', genres.albums); });
  return ids.length;
}
/** Gefundene Alben in der Spotify-Mediathek speichern, 40 je Anfrage */
export async function putAll(rows, onPart) {
  for (let i = 0; i < rows.length; i += 40) {
    const part = rows.slice(i, i + 40);
    await api('/me/library?uris=' + encodeURIComponent(part.map(r => r.hit.uri).join()), { method: 'PUT' });
    await onPart(part, Math.min(i + 40, rows.length));
  }
}
export const toggleRow = i => { imp.rows[i].on = !imp.rows[i].on; return persist(); };
export const setMin = async n => { imp.min = n; await persist(); };
