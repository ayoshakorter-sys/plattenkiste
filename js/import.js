// Import aus Apple Musik: Alben lesen, auf Spotify suchen, nach Bestätigung speichern.
import { IS_APP } from './config.js';
import { api } from './spotify.js';
import { lib, slimAlbum } from './library.js';
import { genres, classify, canon, NONE } from './genres.js';
import { db, norm, sleep } from './util.js';

const GENERIC = new Set(['alternative', 'pop', 'rock', 'electronic', 'dance', 'world', 'hip hop', 'jazz', 'soundtrack', 'classical', 'holiday', 'r&b/soul', 'other', 'unknown', 'music']);
export const imp = { rows: [], min: 4, running: false, error: '', limit: 60 };
export const clean = s => norm(s).replace(/\s*[([][^)\]]*(deluxe|remaster|edition|expanded|bonus|version|explicit|anniversary|mono|stereo|reissue)[^)\]]*[)\]]/g, '').replace(/\s+-\s+(ep|single)$/, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const key = (artist, album) => clean(artist) + '|' + clean(album);
const persist = () => db.set('import', { rows: imp.rows, min: imp.min });
export const loadImport = async () => Object.assign(imp, await db.get('import') || {});
export const eligible = () => imp.rows.filter(r => r.n >= imp.min);
export const open = () => eligible().filter(r => !r.st);

function owned() {
  const m = new Map();
  lib.albums.forEach(a => a.artists.forEach(x => m.set(key(x.name, a.name), a)));
  return m;
}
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
  const have = owned();
  let changed = false;
  imp.rows.forEach(r => { const a = have.get(key(r.artist, r.name)) || (r.hit && lib.byId.get(r.hit.id)); if (a) { r.st = 'have'; r.on = false; changed = setGenre(a.id, r.genre) || changed; } else if (r.st === 'have') delete r.st; });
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

async function match(r) {
  const a = clean(r.name), who = clean(r.artist), va = who === 'various artists';
  const s = await api('/search?' + new URLSearchParams({ q: va ? a : `${a} ${who}`, type: 'album', limit: 10 }));
  const c = s.albums.items.filter(Boolean).map(x => slimAlbum(x)).map(x => {
    const names = x.artists.map(y => clean(y.name)), sameA = names.includes(who), nearA = sameA || names.some(n => n && (n.includes(who) || who.includes(n)));
    const t = clean(x.name), sameT = t === a, nearT = sameT || (t && (t.startsWith(a) || a.startsWith(t)));
    return { x, score: !nearA || !nearT ? 0 : (sameA ? 4 : 0) + (sameT ? 4 : 0) + (x.total >= r.n ? 1 : 0) };
  }).sort((p, q) => q.score - p.score)[0];
  if (!c?.score) { r.st = 'none'; return; }
  r.hit = { ...c.x, tracks: null }; r.st = c.score >= 8 ? 'ok' : 'maybe'; r.on = r.st === 'ok';
  if (lib.byId.has(r.hit.id)) { r.st = 'have'; r.on = false; }
}
export async function search(onUpdate) {
  if (imp.running) return;
  imp.running = true; imp.error = ''; onUpdate();
  try {
    await markOwned();
    let i = 0;
    for (const r of open()) {
      if (!imp.running) break;
      await match(r);
      if (++i % 10 === 0) { await persist(); onUpdate(); }
      await sleep(250);
    }
  } catch (e) { imp.error = e.message; }
  finally { imp.running = false; await persist(); onUpdate(); }
}
export const pause = () => { imp.running = false; };
export async function save(onStep) {
  const seen = new Set(), rows = eligible().filter(r => r.on && r.hit && r.st !== 'have');
  // älteste Auswahl zuerst, damit die größten Alben in Spotify oben landen
  const ids = rows.filter(r => !seen.has(r.hit.id) && seen.add(r.hit.id)).reverse();
  for (let i = 0; i < ids.length; i += 40) {
    const part = ids.slice(i, i + 40);
    await api('/me/library?uris=' + encodeURIComponent(part.map(r => r.hit.uri).join()), { method: 'PUT' });
    part.forEach(r => { r.st = 'have'; r.on = false; setGenre(r.hit.id, r.genre); });
    onStep(Math.min(i + 40, ids.length), ids.length);
    await persist(); await db.set('albumGenres', genres.albums);
  }
  return ids.length;
}
export const toggleRow = i => { imp.rows[i].on = !imp.rows[i].on; return persist(); };
export const setMin = async n => { imp.min = n; await persist(); };
