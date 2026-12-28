// Was besitze ich wirklich? Discogs-Sammlung, lokale Dateien und eigene Markierungen, abgeglichen mit den Spotify-Alben.
import { IS_APP } from './config.js';
import { drip, findAll, putAll } from './import.js';
import { ownedBy } from './library.js';
import { twin, who } from './shard.js';
import { db, sleep } from './util.js';

export const KINDS = { vinyl: 'Vinyl', cd: 'CD', tape: 'Kassette', file: 'Datei', bandcamp: 'Bandcamp' };
export const own = { user: '', discogs: [], files: [], marks: {}, dirs: [], t: 0, busy: '' };
const TOKEN = 'pk.discogs';
export const connected = () => !!localStorage.getItem(TOKEN);
let map = new Map();
const key = (artist, album) => who(artist) + '|' + twin(album);
const persist = () => db.set('own', { user: own.user, discogs: own.discogs, files: own.files, marks: own.marks, dirs: own.dirs, t: own.t });
function index() {
  map = new Map();
  const add = (k, kind, x) => { const o = map.get(k) || {}; o[kind] = x; map.set(k, o); };
  own.discogs.forEach(d => d.kinds.forEach(k => add(key(d.artist, d.title), k, d)));
  own.files.forEach(f => add(key(f.artist, f.album), 'file', f));
}
export async function loadOwn() { Object.assign(own, await db.get('own') || {}); index(); }
export const restoreMarks = async m => { Object.assign(own.marks, m || {}); await persist(); };

/** { vinyl: Discogs-Eintrag | true, file: {...} } */
export function has(a) {
  const o = {}; a.artists.forEach(x => Object.assign(o, map.get(key(x.name, a.name)))); if (a.type === 'compilation') Object.assign(o, map.get(key('Various Artists', a.name)));
  Object.entries(own.marks[a.id] || {}).forEach(([k, v]) => { if (v) o[k] ||= true; else delete o[k]; });
  return o;
}
export const badge = (k, x) => k === 'file' && x?.ext ? x.ext.toUpperCase() : KINDS[k];
export async function mark(id, kind, on) { (own.marks[id] ||= {})[kind] = on; await persist(); }
export function matches(a, want) { if (!want) return true; const h = has(a); return want === 'any' ? !!Object.keys(h).length : want === 'physical' ? !!(h.vinyl || h.cd || h.tape) : want === 'none' ? !Object.keys(h).length : !!h[want]; }
/** Album in der Spotify-Mediathek zu einem Eintrag */
export const inLibrary = ownedBy;

// ---- Discogs ----
async function dg(path, method = 'GET', tries = 0) {
  const r = await fetch('https://api.discogs.com' + path, { method, headers: { Authorization: 'Discogs token=' + localStorage.getItem(TOKEN) } });
  if (r.status === 429 && tries < 3) { await sleep(15000); return dg(path, method, tries + 1); }
  if (r.status === 401) throw new Error('Discogs hat den Zugangsschlüssel abgelehnt.');
  if (!r.ok) throw new Error(`Discogs antwortet nicht richtig (${r.status}).`);
  return r.status === 204 ? null : r.json().catch(() => null);
}
const kindsOf = f => { const n = (f || []).map(x => (x.name || x).toLowerCase()); const k = []; if (n.some(x => /vinyl|lathe|shellac|flexi/.test(x))) k.push('vinyl'); if (n.some(x => /^cd|sacd/.test(x))) k.push('cd'); if (n.some(x => /cassette/.test(x))) k.push('tape'); return k; };
export async function connectDiscogs(token) {
  const old = localStorage.getItem(TOKEN); localStorage.setItem(TOKEN, token.trim());
  try { own.user = (await dg('/oauth/identity')).username; await persist(); }
  catch (e) { old ? localStorage.setItem(TOKEN, old) : localStorage.removeItem(TOKEN); throw e; }
}
export async function disconnectDiscogs() { localStorage.removeItem(TOKEN); own.user = ''; own.discogs = []; own.t = 0; index(); await persist(); }
export async function syncDiscogs(onUpdate, force) {
  if (!connected() || own.busy || (!force && own.t > Date.now() - 6 * 36e5)) return;
  own.busy = 'Lade Discogs …'; onUpdate();
  try {
    const out = [], old = new Map(own.discogs.map(d => [d.id, d]));
    for (let p = 1; ; p++) {
      const r = await dg(`/users/${encodeURIComponent(own.user)}/collection/folders/0/releases?per_page=100&page=${p}&sort=added&sort_order=desc`);
      r.releases.forEach(x => { const b = x.basic_information; out.push({ id: x.id, artist: b.artists?.[0]?.name.replace(/\s\(\d+\)$/, '') || '', title: b.title, year: b.year || 0, img: b.cover_image || b.thumb || '', label: b.labels?.[0]?.name || '', kinds: kindsOf(b.formats), format: b.formats?.[0]?.name || '', ...(old.get(x.id)?.hit ? { st: old.get(x.id).st, hit: old.get(x.id).hit } : old.get(x.id)?.st === 'none' && { st: 'none' }) }); });
      own.busy = `Lade Discogs: ${out.length} von ${r.pagination.items}`; onUpdate();
      if (p >= r.pagination.pages) break;
      await sleep(1000);
    }
    own.discogs = out; own.t = Date.now(); index(); await persist();
    await matchRecords(onUpdate);
  } finally { own.busy = ''; onUpdate(); }
}
/** Platten, die noch nicht in der Spotify-Mediathek sind, im Nummern-Verzeichnis nachschlagen. Die Liste verlässt dieses Gerät nicht. */
const missing = () => own.discogs.filter(d => !inLibrary(d.artist, d.title));
async function matchRecords(onUpdate) {
  const l = missing().filter(d => !d.st).map(d => ({ d, artist: d.artist, name: d.title, year: d.year, n: 0 })); if (!l.length) return;
  // Ist das Verzeichnis gerade nicht erreichbar, geht es beim nächsten Abgleich weiter
  await findAll(l, () => connected(), async n => { l.forEach(r => { if (r.st) { r.d.st = r.st; r.d.hit = r.hit || null; } }); own.busy = `Suche deine Platten auf Spotify: ${n} von ${l.length}`; await persist(); onUpdate(); }).catch(e => { if (!e.offline) throw e; });
}
export async function dripRecords(onUpdate) {
  const l = missing().filter(d => d.st === 'later').map(d => ({ d, artist: d.artist, name: d.title, year: d.year, n: 0, st: 'later' }));
  await drip(l, async () => { l.forEach(r => { r.d.st = r.st; r.d.hit = r.hit || null; }); await persist(); onUpdate(); });
}
/** Platten auf Spotify gefunden, aber noch nicht in der Mediathek; jede nur einmal */
export const addable = kind => [...new Map(missing().filter(d => d.hit && (!kind || d.kinds.includes(kind))).map(d => [d.hit.id, d])).values()];
export async function addRecords(kind, onStep) { const l = addable(kind).reverse(); await putAll(l, async (_, n) => onStep(n, l.length)); return l.length; }
export async function searchDiscogs(artist, title, format) {
  const r = await dg('/database/search?' + new URLSearchParams({ type: 'release', artist, release_title: title, ...(format && { format }), per_page: 30 }));
  return r.results.map(x => ({ id: x.id, title: x.title, year: x.year || '', country: x.country || '', label: x.label?.[0] || '', cat: x.catno || '', img: x.thumb || '', formats: x.format || [], kinds: kindsOf(x.format) }));
}
/** Günstigstes Angebot und Zahl der Angebote für eine Pressung */
export async function pressPrice(id) {
  const r = await dg(`/marketplace/stats/${+id}?curr_abbr=EUR`); return { price: r?.lowest_price?.value ?? null, cur: /^[A-Z]{3}$/.test(r?.lowest_price?.currency || '') ? r.lowest_price.currency : 'EUR', n: r?.num_for_sale || 0 };
}
/** Bild und Beschreibung eines Labels; die Auszeichnungen aus Discogs-Texten kommen weg */
export async function discogsLabel(id) {
  const r = await dg('/labels/' + id);
  return { img: r.images?.[0]?.uri || r.images?.[0]?.uri150 || '', text: (r.profile || '').replace(/\[(?:a|l|r|m)=?([^\]]*?)\]/g, (_, x) => /^\d*$/.test(x) ? '' : x).replace(/\[url=[^\]]*\](.*?)\[\/url\]/g, '$1').replace(/\[\/?[a-z]+\]/g, '').replace(/\s+\n/g, '\n').trim().slice(0, 700) };
}
export async function addDiscogs(x, a, want) {
  await dg(want ? `/users/${encodeURIComponent(own.user)}/wants/${x.id}` : `/users/${encodeURIComponent(own.user)}/collection/folders/1/releases/${x.id}`, want ? 'PUT' : 'POST');
  if (want) return;
  own.discogs.unshift({ id: x.id, artist: a.artists[0].name, title: a.name, year: +x.year || a.year, img: a.img, label: x.label, kinds: x.kinds, format: x.formats[0] || '' });
  index(); await persist();
}

// ---- Lokale Dateien (nur Mac-App) ----
export async function scanFiles(pick, onUpdate) {
  if (!IS_APP) throw new Error('Ordner lesen kann nur die Mac-App.');
  if (own.busy) return;
  window.pkScan = (n, t) => { own.busy = `Lese Dateien: ${n} von ${t}`; onUpdate(); };
  own.busy = 'Suche Musikdateien …'; onUpdate();
  try {
    const r = await window.webkit.messageHandlers.pk.postMessage({ cmd: 'scan', pick });
    if (!r) return false;
    own.files = r.albums; own.dirs = r.dirs; index(); await persist();
    return own.files.length;
  } finally { own.busy = ''; onUpdate(); }
}
export const reveal = path => window.webkit.messageHandlers.pk.postMessage({ cmd: 'reveal', path });
export async function forgetFiles() { own.files = []; own.dirs = []; index(); await persist(); if (IS_APP) await window.webkit.messageHandlers.pk.postMessage({ cmd: 'unscan' }); }
