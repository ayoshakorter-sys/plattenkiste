// Was besitze ich wirklich? Discogs-Sammlung, lokale Dateien und eigene Markierungen, abgeglichen mit den Spotify-Alben.
import { IS_APP } from './config.js';
import { drip, findAll, putAll } from './import.js';
import { ownedBy, dateiZu } from './library.js';
import { twin, who } from './shard.js';
import { eigen, setzeDateien } from './eigen.js';
import { db, sleep } from './util.js';

export const KINDS = { vinyl: 'Vinyl', cd: 'CD', tape: 'Kassette', file: 'Datei', bandcamp: 'Bandcamp' };
export const own = { user: '', discogs: [], wants: [], files: [], marks: {}, dirs: [], t: 0, wt: 0, busy: '' };
const TOKEN = 'pk.discogs';
export const connected = () => !!localStorage.getItem(TOKEN);
let map = new Map();
const key = (artist, album) => who(artist) + '|' + twin(album);
const persist = () => db.set('own', { user: own.user, discogs: own.discogs, wants: own.wants, files: own.files, marks: own.marks, dirs: own.dirs, t: own.t, wt: own.wt });
/** Eigene Alben aus js/eigen.js; ältere Mac-Apps und Sicherungen kennen nur own.files */
export const dateien = () => eigen.alben.length ? eigen.alben.map(a => ({ artist: a.wer, album: a.name, ext: a.ext, n: a.total, year: a.year, id: a.id, at: a.added, path: (a.tracks[0].wo.f || '').split('/').slice(0, -1).join('/') })) : own.files;
export function index() {
  map = new Map();
  const add = (k, kind, x) => { const o = map.get(k) || {}; o[kind] = x; map.set(k, o); };
  own.discogs.forEach(d => d.kinds.forEach(k => add(key(d.artist, d.title), k, d)));
  dateien().forEach(f => add(key(f.artist, f.album), 'file', f));
}
export async function loadOwn() { Object.assign(own, await db.get('own') || {}); index(); }
export const restoreMarks = async m => { Object.assign(own.marks, m || {}); await persist(); };

/** { vinyl: Discogs-Eintrag | true, file: {...} } */
export function has(a) {
  const o = {}; a.artists.forEach(x => Object.assign(o, map.get(key(x.name, a.name)))); if (a.type === 'compilation') Object.assign(o, map.get(key('Various Artists', a.name)));
  const d = a.eigen ? a : dateiZu(a); if (d) o.file ||= { ext: d.ext, id: d.id }; Object.entries(own.marks[a.id] || {}).forEach(([k, v]) => { if (v) o[k] ||= true; else delete o[k]; });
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
export async function disconnectDiscogs() { localStorage.removeItem(TOKEN); own.user = ''; own.discogs = []; own.wants = []; own.t = own.wt = 0; index(); await persist(); }
export async function syncDiscogs(onUpdate, force) {
  if (!connected() || own.busy || (!force && own.t > Date.now() - 6 * 36e5 && own.wt > Date.now() - 6 * 36e5 && own.discogs.every(d => d.g))) return;
  own.busy = 'Lade Discogs …'; onUpdate();
  try {
    const alles = async (path, feld, old, was) => { const out = []; for (let p = 1; ; p++) {
      const r = await dg(`/users/${encodeURIComponent(own.user)}/${path}?per_page=100&page=${p}&sort=added&sort_order=desc`);
      (r[feld] || []).forEach(x => { const b = x.basic_information; out.push({ id: x.id, artist: b.artists?.[0]?.name.replace(/\s\(\d+\)$/, '') || '', title: b.title, year: b.year || 0, img: b.cover_image || b.thumb || '', label: b.labels?.[0]?.name || '', kinds: kindsOf(b.formats), format: b.formats?.[0]?.name || '', at: x.date_added || '', g: [...(b.styles || []), ...(b.genres || [])].slice(0, 8), ...(old.get(x.id)?.hit ? { st: old.get(x.id).st, hit: old.get(x.id).hit } : old.get(x.id)?.st === 'none' && { st: 'none' }) }); });
      own.busy = `Lade ${was}: ${out.length} von ${r.pagination?.items || out.length}`; onUpdate();
      if (p >= (r.pagination?.pages || 1)) return out;
      await sleep(1000);
    } }, kennt = l => new Map(l.map(d => [d.id, d]));
    try { own.wants = (await alles('wants', 'wants', kennt(own.wants), 'Wunschliste')).filter(w => !weg.has(w.id)); } catch (e) { console.warn(e.message); } own.wt = Date.now(); await persist(); onUpdate();
    own.discogs = await alles('collection/folders/0/releases', 'releases', kennt(own.discogs), 'Discogs'); own.t = Date.now(); index(); await persist();
    await matchRecords(onUpdate);
  } finally { own.busy = ''; onUpdate(); }
}
/** Platten, die noch nicht in der Spotify-Mediathek sind, im Nummern-Verzeichnis nachschlagen. Die Liste verlässt dieses Gerät nicht. */
const missing = () => own.discogs.filter(d => !inLibrary(d.artist, d.title));
async function matchRecords(onUpdate) {
  const l = [...missing(), ...own.wants.filter(d => !inLibrary(d.artist, d.title))].filter(d => !d.st).map(d => ({ d, artist: d.artist, name: d.title, year: d.year, n: 0 })); if (!l.length) return;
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
  return r.results.map(x => ({ id: x.id, title: x.title, year: x.year || '', country: x.country || '', label: x.label?.[0] || '', cat: x.catno || '', g: [...(x.style || []), ...(x.genre || [])], img: x.thumb || '', formats: x.format || [], kinds: kindsOf(x.format), master: x.master_id || 0, have: x.community?.have || 0 }));
}
const rowOf = x => ({ id: x.id, artist: (x.title.split(' - ')[0] || '').replace(/\s\(\d+\)$/, '').replace(/\*$/, ''), title: x.title.split(' - ').slice(1).join(' - ') || x.title, year: x.year || '', country: x.country || '', label: x.label?.[0] || '', cat: x.catno || '', g: [...(x.style || []), ...(x.genre || [])], img: x.cover_image || x.thumb || '', formats: x.format || [], kinds: kindsOf(x.format), master: x.master_id || 0 });
/** Freie Suche nach Strichcode oder Worten (Titel, Künstler, Katalognummer) */
export const discogsCode = async code => (await dg('/database/search?' + new URLSearchParams({ type: 'release', barcode: code, per_page: 10 }))).results.map(rowOf);
/** Suche nach Katalognummer, in der üblichen Schreibweise und am Stück */
export async function discogsCat(nr) { const l = [...new Set([nr, nr.replace(/[\s.\-/]+/g, ''), nr.replace(/[\s.\-/]+/g, '').replace(/([A-Za-z])(\d)/, '$1 $2')])], o = new Map(); for (const catno of l) { (await dg('/database/search?' + new URLSearchParams({ type: 'release', catno, per_page: 25 }))).results.forEach(x => o.set(x.id, rowOf(x))); if (o.size) break; } return [...o.values()]; }
/** Steht genau diese Pressung schon in der Sammlung? Direkt nachgefragt, falls sie auf einem anderen Gerät dazukam */
export async function inCollection(id) { if (own.discogs.some(d => d.id === +id)) return true; const r = await dg(`/users/${encodeURIComponent(own.user)}/collection/releases/${+id}`); return !!r?.releases?.length; }
/** Eine Platte, die der offene Katalog nicht kennt, im Nummern-Verzeichnis nachschlagen: { id, uri, … } oder null */
export async function findOne(artist, name, year) { const l = [{ artist, name, year, n: 0 }]; await findAll(l, () => true, () => {}); return l[0].hit || null; }
export const discogsWords = async q => (await dg('/database/search?' + new URLSearchParams({ type: 'release', q, format: 'Vinyl', per_page: 25 }))).results.map(rowOf);
/** Alle Vinyl-Pressungen einer Platte, die verbreitetsten zuerst. key: „m“ + Master oder „r“ + Pressung */
export async function pressings(key) {
  if (key[0] === 'r') { const r = await dg('/releases/' + +key.slice(1)); return { title: r.title, artist: (r.artists || []).map(a => a.name.replace(/\s\(\d+\)$/, '')).join(', '), year: r.year || 0, img: r.images?.[0]?.uri150 || r.thumb || '', ids: [r.id] }; }
  const id = +key.slice(1), m = await dg('/masters/' + id), v = await dg(`/masters/${id}/versions?format=Vinyl&per_page=100`);
  return { title: m.title, artist: (m.artists || []).map(a => a.name.replace(/\s\(\d+\)$/, '')).join(', '), year: m.year || 0, img: m.images?.[0]?.uri150 || '', ids: (v.versions || []).sort((a, b) => (b.stats?.community?.in_collection || 0) - (a.stats?.community?.in_collection || 0)).map(x => x.id) };
}
/** Schätzung von Discogs für die ganze Sammlung, als fertiger Text in deiner Währung */
export async function collectionValue() { const r = await dg(`/users/${encodeURIComponent(own.user)}/collection/value`); const geld = x => { const m = /^([^\d\s]+)\s?([\d,]+)(\.\d+)?$/.exec(x || ''); return m ? `${(+m[2].replace(/,/g, '')).toLocaleString('de-DE')} ${m[1]}` : x || ''; }; return { min: geld(r?.minimum), mid: geld(r?.median), max: geld(r?.maximum) }; }
/** Mitwirkende laut Discogs, für Platten, die MusicBrainz nicht kennt */
export async function discogsCredits(artist, title) {
  const l = await searchDiscogs(artist, title), t = twin(title), x = l.filter(r => twin(r.title.split(' - ').slice(1).join(' - ')) === t).sort((a, b) => b.have - a.have)[0]; if (!x) return [];
  const r = await dg('/releases/' + x.id); return [...(r.extraartists || []).map(a => ({ ...a, all: 1 })), ...(r.tracklist || []).flatMap(q => q.extraartists || [])].map(a => ({ id: a.id, name: (a.anv || a.name).replace(/\s\(\d+\)$/, ''), role: a.role || '', all: a.all || 0 }));
}
export async function discogsWorks(id) {
  const r = await dg(`/artists/${+id}/releases?per_page=100&sort=year&sort_order=desc`);
  return (r.releases || []).map(x => ({ artist: (x.artist || '').replace(/\s\(\d+\)$/, ''), title: x.title || '', year: x.year || 0, role: x.role || '', img: x.thumb || '' }));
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
// ---- Wunschliste bei Discogs ----
const weg = new Set(); // gerade entfernt, falls Discogs beim nächsten Laden noch die alte Liste schickt
const wunsch = (artist, title) => { const k = key(artist, title); return own.wants.filter(w => key(w.artist, w.title) === k); };
export const wished = a => a.artists.some(x => wunsch(x.name, a.name).length);
/** Album auf die Wunschliste legen: die verbreitetste passende Vinyl-Pressung. Gibt null zurück, wenn es keine gibt */
export async function wish(a) {
  const kurz = a.name.replace(/\s*[([].*$/, '').trim() || a.name, name = a.artists[0]?.name || '', t = twin(a.name), l = await searchDiscogs(/^(various|verschiedene)/i.test(name) ? '' : name, kurz, 'Vinyl'), fit = l.filter(r => twin(r.title.split(' - ').slice(1).join(' - ')) === t);
  const x = fit.sort((p, q) => q.have - p.have)[0]; if (!x) return null; await addDiscogs(x, a, true); return x;
}
export async function unwish(ids) { for (const id of ids) { await dg(`/users/${encodeURIComponent(own.user)}/wants/${+id}`, 'DELETE').catch(e => { if (!/\(404\)/.test(e.message)) throw e; }); weg.add(+id); own.wants = own.wants.filter(w => w.id !== +id); } await persist(); }
export const wishIds = a => [...new Set(a.artists.flatMap(x => wunsch(x.name, a.name)).map(w => w.id))];
export async function addDiscogs(x, a, want) {
  await dg(want ? `/users/${encodeURIComponent(own.user)}/wants/${x.id}` : `/users/${encodeURIComponent(own.user)}/collection/folders/1/releases/${x.id}`, want ? 'PUT' : 'POST');
  if (want) { weg.delete(+x.id); own.wants = [{ id: +x.id, artist: a.artists[0].name, title: a.name, year: +x.year || a.year || 0, img: a.img || x.img || '', label: x.label || '', cat: x.cat || '', kinds: x.kinds || [], format: x.formats?.[0] || '', at: new Date().toISOString(), g: x.g || [], ...(/^spotify:album:/.test(a.uri || '') && { st: 'ok', hit: { ...a, tracks: null } }) }, ...own.wants.filter(w => w.id !== +x.id)]; return persist(); }
  own.discogs.unshift({ id: x.id, artist: a.artists[0].name, title: a.name, year: +x.year || a.year, img: a.img, label: x.label, kinds: x.kinds, format: x.formats[0] || '', at: new Date().toISOString(), g: x.g || [] });
  index(); await persist();
}

// ---- Lokale Dateien (nur Mac-App) ----
export async function scanFiles(pick, onUpdate) {
  if (!IS_APP) throw new Error('Ordner lesen kann nur die Mac-App.');
  if (own.busy) return;
  window.pkScan = (n, t) => { own.busy = t ? `Lese die Angaben: ${n} von ${t} Titeln` : `Suche Musik: ${n} Titel gefunden`; onUpdate(); };
  own.busy = 'Suche Musikdateien …'; onUpdate();
  try {
    const r = await window.webkit.messageHandlers.pk.postMessage({ cmd: 'scan', pick });
    if (!r) return false;
    await nimm(r); return dateien().length;
  } finally { own.busy = ''; onUpdate(); }
}
/** gewollt: selbst hereingezogen, kommt ohne Nachfrage in die Mediathek */
export async function nimm(r, gewollt) { own.dirs = r.dirs; if (r.rows) { own.files = []; await setzeDateien(r.rows, gewollt); } else own.files = r.albums; index(); await persist(); }
export const reveal = path => window.webkit.messageHandlers.pk.postMessage({ cmd: 'reveal', path });
export async function forgetFiles() { own.files = []; await setzeDateien([]); own.dirs = []; index(); await persist(); if (IS_APP) await window.webkit.messageHandlers.pk.postMessage({ cmd: 'unscan' }); }
