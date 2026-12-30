import { CRATE_PREFIX, SMART_PREFIX, FAV_ARTISTS, FAV_ALBUMS, FAV_TRACKS, RATINGS, LABELS, NOTES } from './config.js';
import { api, all, preview, may, knapp, neuAngemeldet, geprueft } from './spotify.js';
import * as C from './catalog.js';
import * as AP from './apple.js';
import { genres } from './genres.js';
import { spOf } from './press.js';
import { bestSp } from './lists.js';
import { parts, twin, who, labelName, namen, bund } from './shard.js';
import { eigen, istEigen, nimmWahl, jetzt } from './eigen.js';
import { db, norm, sleep } from './util.js';

export const lib = { me: null, albums: [], byId: new Map(), playlists: [], followed: [], images: {}, items: {}, synced: 0, tried: 0, lists: { at: 0, got: 0, wait: 0 }, frisch: {}, followedAt: 0, progress: null,
  herz: null, nicht: {}, gefolgt: {}, lauf: {} }; // herz: „Gefällt mir“ (js/herz.js), nicht: Künstler, denen man nicht mehr folgen will, gefolgt: wann gefolgt wurde, von Hand mit Minus, lauf: Stand dabei
const extra = new Map(), discs = new Map(), seeds = new Map(); // seeds: Alben aus Treffern, noch ohne Titel
let queue = Promise.resolve();
const serial = f => { const r = queue.then(f); queue = r.catch(() => {}); return r; }; // verhindert doppelte Playlists bei schnellen Klicks
let links = {}; // offene Nummer (Apple, MusicBrainz) → Album auf Spotify

const pick = (imgs, w) => { const s = [...(imgs || [])].sort((a, b) => (a.width || 999) - (b.width || 999)); return (s.find(i => (i.width || 999) >= w) || s.at(-1))?.url || ''; };
export const slimTrack = t => ({ uri: t.uri, name: t.name, n: t.track_number, d: t.disc_number, ms: t.duration_ms, artists: (t.artists || []).map(a => a.name).join(', '), explicit: t.explicit });
export const slimAlbum = (a, added) => ({
  id: a.id, uri: a.uri, name: a.name, artists: (a.artists || []).map(x => ({ id: x.id, name: x.name })),
  img: pick(a.images, 300), big: pick(a.images, 600), date: a.release_date || '', year: +(a.release_date || '').slice(0, 4) || 0,
  label: labelName(a.label), type: a.album_type, total: a.total_tracks, added: added || '', tracks: a.tracks?.items?.map(slimTrack) || null,
});
// Spotify liefert Beschreibungen HTML-kodiert (&amp; usw.)
const plain = s => s ? new DOMParser().parseFromString(s, 'text/html').documentElement.textContent : '';
const slimPlaylist = p => ({ id: p.id, uri: p.uri, name: p.name, img: pick(p.images, 300), owner: p.owner?.id, ownerName: p.owner?.display_name || '', total: (p.items || p.tracks)?.total ?? 0, snap: p.snapshot_id, desc: plain(p.description), ...(p.collaborative && { coll: true }) });

const soft = e => e.status === 429 || e.offline;
export const isCrate = p => p.name.startsWith(CRATE_PREFIX) && p.owner === lib.me?.id;
export const crates = () => lib.playlists.filter(isCrate);
export const plainPlaylists = () => lib.playlists.filter(p => !isCrate(p) && !isFav(p) && !(p.owner === lib.me?.id && Object.values(NOTES).includes(p.name)) && !(p.owner === lib.me?.id && p.name.startsWith(SMART_PREFIX) && !p.total));
const isFav = p => p.owner === lib.me?.id && (p.name === FAV_ARTISTS || p.name === FAV_ALBUMS || p.name === FAV_TRACKS || p.name === RATINGS || p.name === LABELS);
export const favList = name => lib.playlists.find(p => p.owner === lib.me?.id && p.name === name);
export const crateName = p => p.name.slice(CRATE_PREFIX.length);
export const sameAlbum = (a, b) => a.id === b.id || (norm(a.name) === norm(b.name) && norm(a.artists[0]?.name) === norm(b.artists[0]?.name));
export const sameName = (a, b) => who(a) === who(b);
export const saved = id => { const a = lib.byId.get(id); return !!a && !a.still; };

/** Gespeichertes bei Spotify und eigene Dateien (js/eigen.js). Nur lib.albums wird mit Spotify abgeglichen */
const alle = () => eigen.alben.length ? [...lib.albums, ...eigen.alben.filter(a => !a.still)] : lib.albums;
export const neuEigen = () => { index(); eigen.alben.forEach(a => genres.learn(a.id, a.gs)); };
const index = () => { lib.albums.forEach(a => { if (a.label) a.label = labelName(a.label); }); lib.byId = new Map([...lib.albums, ...eigen.alben].map(a => [a.id, a])); sets = mineBy = allBy = folks = spT = eiT = null; eigen.alben.forEach(a => { const s = spotifyZu(a); a.leute ||= a.artists; a.artists = s ? s.artists : a.leute; }); };
// ---- Dasselbe Album bei Spotify und als Datei: gezeigt wird es einmal, die Künstler kommen dann von Spotify ----
let spT = null, eiT = null; const nachTitel = l => { const m = new Map(); l.forEach(a => { const k = title(a.name), x = m.get(k); x ? x.push(a) : m.set(k, [a]); }); return m; };
function dasselbe(e, s) {
  const x = namen(e.wer), y = new Set(s.artists.flatMap(z => [who(z.name), ...namen(z.name)])); if (!x.some(n => y.has(n)) && !y.has(who(e.wer)) && bund(e.wer) !== bund(s.artists.map(z => z.name).join(', '))) return false;
  const t = title(e.name); return !(VAGUE.test(t) || y.has(t)) || e.total === s.total || !!e.year && !!s.year && Math.abs(e.year - s.year) < 2; // „Live“ oder „Weezer“ gibt es mehrmals
}
/** Zu einer eigenen Datei das Album aus der Spotify-Mediathek, und umgekehrt zu irgendeinem Album die eigene Datei */
export const spotifyZu = a => a?.eigen ? (spT ||= nachTitel(lib.albums)).get(title(a.name))?.find(s => dasselbe(a, s)) : undefined;
export const dateiZu = a => !a?.name || a.eigen || !a.artists?.length ? undefined : (eiT ||= nachTitel(eigen.alben)).get(title(a.name))?.find(e => dasselbe(e, a));
// ---- Doppelte: Spotify führt dasselbe Album oft unter mehreren Nummern (andere Ausgabe, anderes Land). Gezeigt wird nur eine. ----
let sets = null, mineBy = null, allBy = null, prefer = () => 0; const names = new Map();
const title = s => { if (!names.has(s)) names.set(s, twin(s)); return names.get(s); }, crew = a => new Set(a.artists.map(x => who(x.name)));
const VAGUE = /\b(greatest hits|best of|hits|live|collection|anthology|essentials?|volume|vol|requiem|symphon\w+|concerto\w*|sonatas?)\b/;
/** Gleicher Titel, gleiche Künstler. Bei Allerweltstiteln („Greatest Hits“, „Weezer“) muss auch die Titelzahl stimmen. */
function alike(a, b) {
  const x = crew(a), y = crew(b), [s, l] = x.size < y.size ? [x, y] : [y, x]; if (![...s].every(n => l.has(n))) return false;
  const t = title(a.name); return !(norm(a.name) === norm(b.name) && a.total !== b.total && a.type !== 'single' && b.type !== 'single' && (VAGUE.test(t) || x.has(t) || x.has(who(t))));
}
function group() {
  if (sets) return sets; const m = new Map(), bei = new Map(); sets = { all: [], of: new Map() };
  for (const a of alle()) { const sp = spotifyZu(a), mit = sp && bei.get(sp.id); if (mit) { mit.push(a); continue; } const k = who(a.artists[0]?.name) + '|' + title(a.name), l = m.get(k) || m.set(k, []).get(k), g = l.find(g => alike(g[0], a)); if (g) { g.push(a); bei.set(a.id, g); } else { const n = [a]; l.push(n); sets.all.push(n); bei.set(a.id, n); } }
  for (const g of sets.all) { if (g.length > 1) g.sort((a, b) => prefer(b.id) - prefer(a.id) || !!a.eigen - !!b.eigen || (a.type === 'single') - (b.type === 'single') || b.total - a.total || a.added.localeCompare(b.added)); g.forEach(a => sets.of.set(a.id, g)); }
  return sets;
}
/** Die Mediathek zum Anzeigen: jedes Album einmal */
export const shelf = () => group().all.map(g => g[0]);
/** Andere Ausgaben desselben Albums in der Mediathek */
export const twins = id => (group().of.get(id) || []).filter(a => a.id !== id);
/** Alle mehrfach gespeicherten Alben, die behaltenswerte Ausgabe zuerst */
export const doubles = () => group().all.map(g => g.filter(a => !a.eigen)).filter(g => g.length > 1);
/** f(id): wie wichtig eine Ausgabe ist (Favorit, Sterne); davon hängt ab, welche gezeigt wird */
export const preferring = f => { prefer = f; if (sets?.all.some(g => g.length > 1)) sets = mineBy = null; };
/** Schon in der Mediathek, egal in welcher Ausgabe? */
export function ownedBy(artist, name) {
  if (!mineBy) { mineBy = new Map(); for (const a of [...shelf()].reverse()) for (const x of [...a.artists].reverse()) mineBy.set(who(x.name) + '|' + title(a.name), a); }
  for (const n of parts(artist)) { const a = mineBy.get(who(n) + '|' + title(name)); if (a) return a; }
}
const heads = new Map(), headsOf = s => { if (!heads.has(s)) { if (heads.size > 6000) heads.clear(); heads.set(s, parts(s).map(who)); } return heads.get(s); };
/** Dieses Album aus der Mediathek, auch wenn a aus einer offenen Quelle kommt und eine andere Nummer hat. Die Schlüssel entstehen einmal je Stand der Mediathek.
 *  Genauer als ownedBy: die gleichnamige Single oder ein anderes „Greatest Hits“ zählt nicht. a.lp: sicher ein Album, auch wenn die Titelzahl fehlt */
export function mineOf(a) {
  if (!a?.name) return; const { of } = group(), own = of.get(a.id) || of.get(links[a.id]); if (own) return own[0];
  if (!allBy) { allBy = new Map(); for (const o of alle()) for (const x of o.artists) { const k = who(x.name) + '|' + title(o.name), l = allBy.get(k); l ? l.push(o) : allBy.set(k, [o]); } }
  const t = title(a.name), far = (x, y) => x.lp && y.type === 'single' && y.total < 4 || x.total && y.total && x.total !== y.total && ((x.total < 4) !== (y.total < 4) || ((VAGUE.test(t) || crew(y).has(t)) && x.year && y.year && Math.abs(x.year - y.year) > 1));
  for (const n of headsOf(a.artists?.[0]?.name || '')) { const o = allBy.get(n + '|' + t)?.find(o => !far(a, o)); if (o) return of.get(o.id)[0]; }
}

export async function loadCache() {
  const c = await db.get('lib');
  if (c) Object.assign(lib, c);
  lib.items = await db.get('items') || {}; lib.herz = await db.get('herz') || null;
  const s = await db.get('seen');
  s?.albums?.forEach(a => extra.set(a.id, a)); s?.discs?.forEach(([id, d]) => discs.set(id, d));
  (await db.get('seeds') || []).forEach(a => seeds.set(a.id, a));
  links = await db.get('apmap') || {}; ops = await db.get('ops') || []; ops.forEach(o => { delete o.busy; });
  index();
}
const persist = () => db.set('lib', { me: lib.me, albums: lib.albums, playlists: lib.playlists, followed: lib.followed, images: lib.images, synced: lib.synced, lists: lib.lists, frisch: lib.frisch, followedAt: lib.followedAt, nicht: lib.nicht, gefolgt: lib.gefolgt, lauf: lib.lauf });
export const merken = persist;
// Zuletzt geöffnete fremde Alben und Künstlerseiten, damit sie beim nächsten Mal sofort da sind
const keep = () => db.set('seen', { albums: [...extra.values()].slice(-600), discs: [...discs].slice(-80) }).catch(() => {});

let syncing, part = {};
export const sync = (force, onUpdate, ruhe) => syncing ||= doSync(force, onUpdate, ruhe).finally(() => { syncing = null; lib.progress = null; onUpdate(); });

/** Playlists haben bei Spotify ein eigenes, kleines Kontingent, und Crates, Lieblinge und Labels hängen daran. Deshalb werden sie seltener abgefragt als die Alben.
    Ist es leer, laufen die Alben weiter, und lib.lists.wait nennt den nächsten Versuch. */
export const listsLate = () => lib.lists.wait > lib.lists.at && Date.now() - lib.lists.at > 18e5 ? lib.lists : null;
async function doSync(force, onUpdate, ruhe = 18e4) {
  lib.tried = Date.now(); if (!neuAngemeldet() || !lib.me) await flush(); // erst eigene Änderungen, sonst holt der Abgleich den alten Stand zurück
  const o = { bg: !force && lib.albums.length ? 'sync' : false }, firstPage = api('/me/albums?limit=50', o); firstPage.catch(() => {});
  if (!lib.me || force || neuAngemeldet()) {
    const u = await api('/me', o); if (lib.me && lib.me.id !== u.id) { firstPage.catch(() => {}); window.dispatchEvent(new Event('pk:anderes')); throw Object.assign(new Error('Das ist ein anderes Spotify-Konto.'), { auth: true }); } // die Sammlung hier gehört jemand anderem
    lib.me = { id: u.id, name: u.display_name || u.id }; if (neuAngemeldet()) { geprueft(); await flush(); }
  }
  // Klemmt ein Teil, kommen die anderen trotzdem an: Labels und Favoriten sollen nicht auf die Alben warten müssen
  let bad; const step = async f => { try { await f(); } catch (e) { if (e.auth || e.offline) throw e; bad ||= e; } };
  // Falls Spotify eine Beschreibung nicht mitliefert, die bekannte behalten (Regeln der smarten Crates)
  const descs = new Map(lib.playlists.map(p => [p.id, p.desc]));
  if (wolke.an()) ruhe = Math.max(ruhe, 18e5); // Crates und Favoriten kommen schneller über den gemeinsamen Merkzettel, Spotify wird dafür geschont
  const jetzt = Date.now(), dran = force || (jetzt > lib.lists.wait && jetzt - lib.lists.at > (knapp() ? Math.max(ruhe, 27e5) : ruhe)); let voll = null;
  const listen = f => step(() => f().catch(e => { if (!e.voll) throw e; voll = e; if (force) throw e; }));
  if (dran) await listen(async () => {
    if (force || lib.lists.at >= lib.lists.got || jetzt - lib.lists.got > 6e5) { // sonst kam zuletzt nur der Inhalt nicht durch
      lib.playlists = (await all('/me/playlists?limit=50', o)).filter(Boolean).map(slimPlaylist); lib.lists.got = Date.now(); }
    lib.playlists.forEach(p => { p.desc ||= descs.get(p.id) || ''; const e = edits.get(p.id); if (e && e.until > Date.now()) Object.assign(p, e.v); });
    for (const c of lib.playlists.filter(p => isFav(p) && !(p.name === FAV_TRACKS && lib.herz?.um))) await listen(async () => { await playlistItems(c, o); lib.frisch[c.id] = lib.lists.got; });
  });
  await persist(); onUpdate();

  // Nur neu laden, wenn sich an den gespeicherten Alben etwas geändert hat
  await step(async () => {
  const first = await firstPage, wait = ops.filter(o => o.k === 'save');
  const head = first.items.map(i => i.album.id).join(), mine = [...lib.albums].sort((a, b) => b.added.localeCompare(a.added)).slice(0, 50).map(a => a.id).join();
  if (!force && !wait.length && (first.total !== lib.albums.length || head !== mine) && mergeFirst(first)) { index(); await persist(); onUpdate(); }
  else if (force || (!wait.length && (first.total !== lib.albums.length || head !== mine))) {
    // Drei Seiten gleichzeitig. Bricht die Verbindung ab, geht es beim nächsten Mal mit den fehlenden Seiten weiter.
    const sig = first.total + head; if (part.sig !== sig) part = { sig, pages: new Map() };
    const open = []; for (let off = first.items.length; first.next && off < first.total; off += 50) if (!part.pages.has(off)) open.push(off);
    const show = () => { lib.progress = [Math.min(first.total, 50 * (part.pages.size + 1)), first.total]; onUpdate(true); };
    show();
    const work = async () => { for (let off; (off = open.shift()) !== undefined;) { part.pages.set(off, (await api(`/me/albums?limit=50&offset=${off}`, o)).items); show(); } };
    const done = await Promise.allSettled([work(), work(), work()]), bad = done.find(d => d.status === 'rejected');
    if (bad) throw bad.reason;
    const out = [...first.items, ...[...part.pages].sort((a, b) => a[0] - b[0]).flatMap(x => x[1])];
    part = {};
    lib.albums = [...new Map(out.filter(i => i.album).map(i => [i.album.id, slimAlbum(i.album, i.added_at)])).values()];
    wait.forEach(o => { lib.albums = lib.albums.filter(a => a.id !== o.id); if (o.v) lib.albums.push(o.a); });
    index(); await persist();
    lib.progress = null; onUpdate();
  }
  });

  if (dran) for (const c of crates()) if (!voll) await listen(async () => { await playlistItems(c, o); lib.frisch[c.id] = lib.lists.got; });
  if (dran) { if (voll) lib.lists.wait = voll.until; else if (!bad) Object.assign(lib.lists, { at: Date.now(), wait: 0 }); }
  onUpdate();
  if (force || Date.now() - lib.followedAt > 864e5) await step(async () => {
    const f = [];
    for (let next = '/me/following?type=artist&limit=50'; next;) { const { artists } = await api(next, o); f.push(...artists.items); next = artists.next; }
    // Wem jemand in Spotify entfolgt ist, dem folgt die App nicht von selbst wieder. Gerade erst Gefolgte kennt Spotifys Liste manchmal noch nicht
    const da = new Set(f.map(a => a.id)), jung = a => Math.abs(lib.gefolgt[a.id] || 0) > Date.now() - 36e5, offenF = v => ops.filter(o => o.k === 'folg' && o.v === v).map(o => o.id), weg = new Set(offenF(false)), dazu = new Set(offenF(true));
    const bleibt = lib.followed.filter(a => !da.has(a.id) && (dazu.has(a.id) || jung(a))); if (lib.followedAt) lib.followed.forEach(a => { if (!da.has(a.id) && !bleibt.includes(a)) lib.nicht[a.id] = Date.now(); }); da.forEach(id => { if (!weg.has(id)) delete lib.nicht[id]; });
    lib.followed = [...f.map(a => ({ id: a.id, name: a.name })).filter(a => !weg.has(a.id)), ...bleibt]; folks = null; lib.followedAt = Date.now();
    f.forEach(a => { lib.images[a.id] = pick(a.images, 160); });
  });
  if (dran) wolke.listen();
  if (!bad || bad.voll) lib.synced = Date.now();
  await persist(); if (bad) throw bad;
}
/** Neues und Entferntes schon aus der ersten Seite ablesen. Geht die Rechnung nicht auf, wird alles neu geladen */
function mergeFirst(first) {
  const l = first.items.filter(i => i.album).map(i => slimAlbum(i.album, i.added_at)), ids = new Set(l.map(a => a.id)), low = first.items.at(-1)?.added_at || '';
  const rest = lib.albums.filter(a => !ids.has(a.id) && first.next && a.added <= low); if (ids.size + rest.length !== first.total) return false;
  lib.albums = [...l, ...rest]; return true;
}

/** Künstlerfotos aus Spotifys offener Vorschau (zählt nicht zum Kontingent), wenn eine Künstlerliste offen ist */
let imaging = false;
export async function artistImages(onUpdate, ids = lib.albums.map(a => a.artists[0]?.id)) {
  const need = [...new Set(ids)].filter(id => /^\w{22}$/.test(id || '') && !(id in lib.images)); if (imaging || !need.length) return;
  imaging = true;
  try {
    for (let i = 0, bad = 0; i < Math.min(need.length, 120) && bad < 3; i += 6) {
      const part = need.slice(i, i + 6), r = await Promise.all(part.map(id => preview('artist', id)));
      part.forEach((id, k) => { if (r[k]) lib.images[id] = r[k].img; }); bad = r.some(Boolean) ? 0 : bad + 1;
      onUpdate(); await sleep(400);
    }
    await persist();
  } finally { imaging = false; }
}

// Spotify führt manche Künstler unter mehreren Nummern (ein Album hängt dann an einem zweiten Eintrag). Gleicher Name in der Mediathek = ein Künstler.
let folks = null;
function folk() {
  if (folks) return folks; const m = new Map(), key = new Map(), of = new Map();
  const add = (x, a) => {
    if (!x?.name && !x?.id) return; const k = key.get(x.id) || norm(x.name) || x.id; if (x.id) key.set(x.id, k);
    const e = m.get(k) || m.set(k, { name: x.name, n: new Map(), l: [] }).get(k); if (a) e.l.push(a); if (x.id) { const c = e.n.get(x.id) || { n: 0, f: 0, name: x.name }; a ? c.n++ : c.f = 1; e.n.set(x.id, c); }
  };
  alle().forEach(a => add(a.artists[0], a)); lib.followed.forEach(a => add(a));
  const all = [...m.values()].map(e => {
    const ids = [...e.n].sort(([, a], [, b]) => b.n - a.n || b.f - a.f).map(x => x[0]), id = ids[0] || '~' + e.name, r = { id, name: e.n.get(id)?.name || e.name, count: e.l.length, ids: ids.length ? ids : [id], albums: e.l };
    r.ids.forEach(i => of.set(i, r)); return r;
  });
  return folks = { all, of };
}
/** Alle Künstler der Mediathek, auch solche, deren Spotify-Nummer noch keiner kennt („~Name“) */
export const artistShelf = () => [...folk().all];
export const artists = () => folk().all.filter(a => a.id[0] !== '~');
/** Alle Nummern eines Künstlers; die erste ist die, unter der er hier läuft */
export const artistIds = id => folk().of.get(id)?.ids || [id];
export const inLibrary = id => folk().of.get(id);

/** Titel einer Playlist; wird nur neu geladen, wenn Spotify eine andere Version meldet. */
export async function playlistItems(p, opts) {
  const c = lib.items[p.id];
  // Nach einer eigenen Änderung nennt Spotify die Version der ganzen Liste. Kam vorher auf einem anderen Gerät etwas dazu, fehlt es hier trotzdem:
  // deshalb zählt auch die Länge, und der nächste Abgleich lädt eine hier geänderte Liste einmal nach.
  if (c && c.snap === p.snap && c.raw !== undefined && (c.total ?? c.raw) === p.total && !(opts && c.mine && Date.now() - c.mine > 60000)) return c.items;
  const raw = await all(`/playlists/${p.id}/items?limit=100`, opts);
  const items = raw.map((i, pos) => ({ t: i.item || i.track, pos })).filter(({ t }) => t?.type === 'track' && t.uri)
    .map(({ t, pos }) => ({ pos, ...slimTrack(t), aid: t.artists?.[0]?.id, album: t.album ? slimAlbum(t.album) : null }));
  lib.items[p.id] = { snap: p.snap, items, raw: raw.length, total: p.total };
  await db.set('items', lib.items);
  return items;
}

/** Alben einer Crate, samt Änderungen, die Spotify noch nicht kennt */
export function crateAlbums(p) {
  const l = inCrate(p), w = offen('crate').filter(o => o.c === p.id); if (!w.length) return l;
  const off = new Set(w.filter(o => !o.v).map(o => o.id)); return [...l.filter(a => !off.has(a.id)), ...w.filter(o => o.v && !l.some(a => a.id === o.id)).map(o => lib.byId.get(o.id) || o.a)];
}
function inCrate(p) {
  const m = new Map();
  (lib.items[p.id]?.items || []).forEach(t => { if (t.album?.id && !m.has(t.album.id)) m.set(t.album.id, lib.byId.get(t.album.id) || t.album); });
  return [...m.values()];
}

export async function album(id, bg) {
  const have = lib.byId.get(id) || extra.get(id);
  if (have?.tracks && !have.open && have.tracks.length >= have.total) return have;
  const a = await api('/albums/' + id, { bg }), s = slimAlbum(a, have?.added);
  if (a.tracks.next) s.tracks.push(...(await all(a.tracks.next, { bg })).map(slimTrack));
  if (lib.byId.has(id)) { Object.assign(lib.byId.get(id), { tracks: s.tracks, total: s.tracks.length, open: 0 }); await persist(); return lib.byId.get(id); }
  extra.set(id, s); keep();
  return s;
}

/** Alles, was über ein Album schon bekannt ist, notfalls ohne Titel */
export const peek = id => { const x = extra.get(id); return (x?.tracks?.length ? x : null) || seeds.get(id) || x || AP.peek(id) || (C.isOpen(id) ? undefined : Object.values(lib.items).flatMap(y => y.items || []).find(t => t.album?.id === id)?.album); };
/** Was für Menüs und Teilen reicht: Bekanntes ohne Anfrage, sonst das ganze Album */
export const meta = async id => lib.byId.get(id) || lib.byId.get(jetzt(id)) || peek(id) || openAlbum(id);
export const isOpen = C.isOpen;
export const linked = id => links[id];
const keepLinks = () => db.set('apmap', links).catch(() => {});
/** Fertig zum Anzeigen? open: 1 = Titelliste aus offenen Quellen, passt genau; 2 = andere Ausgabe möglich */
export const complete = a => !!a?.tracks?.length && (!!a.open || a.tracks.length >= a.total);
const asked = new Map(); // schon nachgeschlagene Namen zu Spotify-Nummern
/** Album zum Ansehen. Fragt offene Quellen und nur dann Spotify, wenn die nichts Passendes haben. */
export async function openAlbum(id, onStep) {
  if (istEigen(id)) id = jetzt(id); const known = lib.byId.get(id) || peek(id); if (complete(known)) return known;
  let a = known, wait = null; if (!a?.name && C.isOpen(id)) { const x = await C.fromId(id); if (!x) throw new Error('Dieses Album habe ich nicht gefunden.'); a = { ...x, tracks: null }; } // Link aus einer früheren Sitzung
  if (!C.isOpen(id) && (!a?.name || !a.artists[0]?.name)) { const x = asked.get(id) || await C.identify(id, v => onStep?.({ id, uri: 'spotify:album:' + id, name: a?.name || v.name, artists: a?.artists?.[0]?.name ? a.artists : [{ id: '', name: '' }], img: a?.img || v.img, big: a?.big || v.img, date: '', year: 0, label: '', type: 'album', total: 0, tracks: [], busy: true })); if (x.name) asked.set(id, x); a = { ...x, ...Object.fromEntries(Object.entries(a || {}).filter(([k, v]) => v && !['name', 'artists'].includes(k))), name: x.name || a?.name || '', artists: x.artists[0].name ? x.artists : a?.artists || x.artists }; }
  const mix = x => { const n = x?.tracks?.length || 0, own = a.tracks?.length > n && !a.open; return { ...a, id, uri: a.uri || (C.isOpen(id) ? '' : 'spotify:album:' + id), rg: a.rg || x?.rg, artists: a.artists[0]?.name ? a.artists.map((y, i) => i || y.id ? y : { ...y, id: x?.artists?.[0]?.id || '' }) : x?.artists || a.artists, img: a.img || x?.img || '', big: a.big || x?.big || a.img || '', date: a.date || x?.date || '', year: a.year || x?.year || 0, label: a.label || x?.label || '', total: a.total || n, tracks: own ? a.tracks : x?.tracks || [], gs: x?.gs?.length ? x.gs : a.gs || [], open: a.total && a.total === n ? 1 : 2, busy: !!x?.busy }; };
  const got = a.name && a.artists[0]?.name ? await C.details(a, x => onStep?.(mix(x))).catch(() => null) : null;
  if (got) genres.learn(id, got.gs);
  if (!C.isOpen(id) && (!got || (a.total && got.tracks.length !== a.total))) try { return await album(id); } catch (e) { if (!soft(e)) { if (!got) throw e; } else wait = e; }
  const res = mix(got); if (!got) return { ...res, wait };
  if (lib.byId.has(id)) { const o = lib.byId.get(id); Object.assign(o, { tracks: res.tracks, open: res.open, big: o.big || res.big, gs: res.gs }); await persist(); return o; }
  extra.delete(id); extra.set(id, res); keep(); return res;
}
/** Nummer auf Spotify, soweit offene Quellen sie kennen, sonst ''. Fragt Spotify nie. */
export async function freeId(id) {
  if (istEigen(id)) return ''; if (!C.isOpen(id)) return id; if (links[id]) return links[id];
  const a = await meta(id), h = spOf(id) || bestSp(id), o = ownedBy(a.artists[0]?.name || '', a.name); if (o && !C.isOpen(o.id) && o.total === a.total) return link(id, a, o);
  const x = h ? { id: h[0], total: h[1] } : await C.number(a).catch(() => null); return x ? link(id, a, x) : '';
}
/** Nummer auf Spotify. Nur wenn die offenen Quellen das Album nicht kennen, kostet das einmalig eine Suche. */
export async function realId(id, bg) {
  if (istEigen(id)) throw Object.assign(new Error(`„${lib.byId.get(id)?.name || 'Dieses Album'}“ liegt nur in deinen eigenen Dateien, nicht bei Spotify.`), { none: true });
  const f = await freeId(id); if (f) return f;
  const a = await meta(id), x = await C.onSpotify(a, bg); if (!x) throw Object.assign(new Error(`„${a.name}“ gibt es auf Spotify leider nicht.`), { none: true });
  return link(id, a, x);
}
async function link(id, a, x) {
  if (x.external_urls || x.album_type) seed([{ ...slimAlbum(x), tracks: null }]); else if (!lib.byId.has(x.id)) seed([{ ...a, id: x.id, uri: 'spotify:album:' + x.id, total: x.total || a.total }]);
  // Was unter der vorläufigen Nummer gemerkt war, zieht mit um
  if (a.tracks?.length && !lib.byId.has(x.id) && !extra.get(x.id)?.tracks) { const m = seeds.get(x.id); extra.set(x.id, { ...a, ...m, id: x.id, tracks: a.tracks, big: m.big || a.big, open: (x.total || x.total_tracks) === a.tracks.length ? 1 : 2 }); keep(); }
  genres.learn(x.id, genres.open[id] || a.gs); links[id] = x.id; keepLinks(); await moved(id, x.id); return x.id;
}
/** Umbenannte eigene Alben haben eine neue Nummer. Vorher merken, was daran hängt, danach wieder anhängen */
export const anhang = id => ({ fav: favAlbumIds().has(id), stars: ratings().get(id) || 0, cs: crates().filter(c => crateAlbums(c).some(a => a.id === id)) });
export async function haengeUm(alt, neu, x) {
  if (alt === neu) return; await moved(alt, neu); if (eigen.wahl[neu]) wolke.merke({ k: 'eig', id: neu, ...eigen.wahl[neu] });
  if (x.fav) { await want({ k: 'fava', id: alt, v: false }, favAlbumBase().some(a => a.id === alt)); if (!favAlbumIds().has(neu)) await toggleFavAlbum(neu); }
  if (x.stars) { await rate(alt, 0); await rate(neu, x.stars); }
  for (const c of x.cs) { await removeFromCrate(c, alt); await addToCrate(c, neu); }
}
let moved = async () => {};
export const carry = (a, b) => moved(a, b);
/** f(alt, neu): eigene Angaben mitnehmen, wenn ein Album seine Spotify-Nummer bekommt */
export const onLink = f => { moved = f; };
let seedT;
const keepSeeds = () => { clearTimeout(seedT); seedT = setTimeout(() => db.set('seeds', [...seeds.values()]).catch(() => {}), 2500); };
export const seed = list => { list.forEach(a => { if (a?.id && !(seeds.get(a.id)?.total && !a.total)) seeds.set(a.id, a.tracks && !lib.byId.has(a.id) ? { ...a, tracks: null } : a); }); while (seeds.size > 600) seeds.delete(seeds.keys().next().value); keepSeeds(); return list; };

export async function artist(id) {
  const a = await api('/artists/' + id);
  lib.images[id] = pick(a.images, 160);
  return { id, name: a.name, big: pick(a.images, 600) };
}
export const hasMore = id => !!discs.get(id)?.more;
/** Name eines Künstlers aus allem, was schon geladen ist */
/** Name zu einer Nummer. Alben nennen Künstler auch unter Zweitnamen („KH“ für Four Tet), deshalb zählt der häufigste */
export const artistName = id => { for (const m of [lib.byId, seeds, extra]) { const n = new Map(); for (const a of m.values()) { const x = a.artists.find(y => y.id === id)?.name; if (x) n.set(x, (n.get(x) || 0) + 1); } if (n.size) return [...n].sort((a, b) => b[1] - a[1])[0][0]; } return lib.followed.find(a => a.id === id)?.name || ''; };
/** Nummer zu einem Namen, soweit schon bekannt */
export const artistId = name => { const n = norm(name); for (const m of [lib.byId, seeds, extra]) for (const a of m.values()) { const x = a.artists.find(y => y.id && norm(y.name) === n); if (x) return x.id; } return lib.followed.find(a => norm(a.name) === n)?.id || ''; };
/** Alles, was von einem Künstler schon bekannt ist, mit Spotify-Nummer */
export const albumsBy = id => { const m = new Map(), ids = artistIds(id); for (const src of [seeds.values(), extra.values(), ids.flatMap(i => discs.get(i)?.l || []), lib.albums]) for (const a of src) if (a.uri && ids.includes(a.artists[0]?.id)) m.set(a.id, a); return [...m.values()]; };
export async function discography(id, full) {
  const get = async opts => {
    // Eine Seite reicht zum Stöbern, der Rest kommt auf Knopfdruck
    const u = `/artists/${id}/albums?include_groups=album,single&limit=10`, first = full ? null : await api(u, opts);
    const l = (full ? await all(u, opts) : first.items).map(a => slimAlbum(a)); l.more = !!first?.next;
    const old = discs.get(id); if (!full && old) { l.push(...old.l.filter(x => !l.some(y => y.id === x.id))); l.more = !!old.more; }
    discs.delete(id); discs.set(id, { t: Date.now(), l, more: l.more }); keep(); return l; };
  const c = discs.get(id); if (!c || (full && c.more)) return get();
  if (c.t < Date.now() - 3 * 864e5) { c.t = Date.now(); get({ bg: true }).catch(() => {}); }
  return c.l;
}
export const cachedDiscography = id => discs.get(id)?.l;
const found = new Map(); // gleiche Suche nicht zweimal schicken
export async function searchSpotify(q) {
  const k = norm(q); if (found.has(k)) return found.get(k);
  const r = await api('/search?' + new URLSearchParams({ q, type: 'album,artist,track', limit: 10 }));
  const res = { tracks: (r.tracks?.items || []).filter(Boolean).map(t => ({ ...slimTrack(t), aid: t.artists?.[0]?.id, album: { ...slimAlbum(t.album), tracks: null } })), albums: r.albums.items.filter(Boolean).map(a => slimAlbum(a)), artists: r.artists.items.filter(Boolean).map(a => ({ id: a.id, name: a.name, img: pick(a.images, 160) })) };
  found.set(k, res); return res;
}

// ---- Merkzettel: Änderungen gelten hier sofort und gehen an Spotify, sobald es sie annimmt ----
/** Gemeinsamer Merkzettel in Dropbox oder auf der Synology (js/wolke.js). fern: Änderungen anderer Geräte, die diese Fassung der Listen noch nicht enthält */
let wolke = { an: () => false, nach: () => 0, merke() {}, erledigt() {}, fern: () => [], listen() {} };
export const onWolke = w => { wolke = w; };
const opKey = o => [o.k, o.c || '', o.id].join('|');
const listeVon = o => o.k === 'crate' ? o.c : o.k === 'favt' && lib.herz?.um ? 'herz' : favList({ fava: FAV_ALBUMS, favr: FAV_ARTISTS, favt: FAV_TRACKS, rate: RATINGS, label: LABELS }[o.k])?.id;
/** Kennt der Stand von Spotify, den dieses Gerät hat, diese Änderung schon? */
const bekannt = o => !!o.d && (o.k === 'merk' ? lib.lists.got || 0 : lib.frisch[listeVon(o)] || 0) > o.d + 60000; // eine Minute Luft, Uhren gehen nicht gleich
/** Alles, was über den Stand von Spotify hinaus gilt: von anderen Geräten, dann von hier */
const offen = k => { const l = ops.filter(o => o.k === k), f = wolke.fern(k); if (!f.length) return l; const hier = new Set(l.map(opKey)); return [...f.filter(o => !hier.has(opKey(o)) && !bekannt(o)), ...l]; };
/** Ein anderes Gerät hat es sich später anders überlegt: die eigene, ältere Änderung entfällt */
export const ueberholt = async m => { const n = ops.length; ops = ops.filter(o => o.busy || !((m.get(opKey(o))?.t || 0) > (o.t || 0))); if (ops.length !== n) await keepOps(); };
export const nachWolke = () => ops.filter(o => !['save', 'folg'].includes(o.k)).map(({ busy, solo, n, ...o }) => o);
/** Stand der Crates und ⭐-Listen zum Weitergeben, damit nicht jedes Gerät Spotify selbst fragen muss */
export const listenStand = () => lib.playlists.filter(p => (isCrate(p) || isFav(p)) && lib.items[p.id]?.raw !== undefined && lib.items[p.id].snap === p.snap && lib.frisch[p.id]).map(p => ({ p, t: lib.frisch[p.id], items: lib.items[p.id].items, raw: lib.items[p.id].raw }));
export async function nimmStand(l) {
  let n = 0; for (const { p, t, items, raw } of l) {
    if (!(t > (lib.frisch[p.id] || 0)) || (lib.items[p.id]?.mine || 0) > t) continue; const i = lib.playlists.findIndex(x => x.id === p.id); lib.frisch[p.id] = t; n++;
    if (i < 0) lib.playlists.unshift(p); else lib.playlists[i] = { ...lib.playlists[i], ...p }; lib.items[p.id] = { snap: p.snap, items, raw, total: p.total };
  }
  if (n) { await db.set('items', lib.items); await persist(); } return n;
}
/** Neue, umbenannte und gelöschte Crates von anderen Geräten */
export async function nimmListen(l) {
  let n = 0; for (const o of l) {
    if (o.t < (lib.lists.got || 0) - 60000) continue; const i = lib.playlists.findIndex(p => p.id === o.id);
    if (!o.v) { if (i >= 0) { lib.playlists.splice(i, 1); delete lib.items[o.id]; n++; } } else if (i < 0) { lib.playlists.unshift(o.a); lib.items[o.id] ||= { snap: o.a.snap, items: [], raw: 0, total: 0 }; n++; } else if (lib.playlists[i].name !== o.a.name) { lib.playlists[i].name = o.a.name; n++; }
  }
  if (n) { await db.set('items', lib.items); await persist(); } return n;
}
const liste = (p, v = true) => wolke.merke({ k: 'liste', id: p.id, v, t: Math.max(Date.now(), wolke.nach({ k: 'liste', id: p.id }) + 1), a: v ? { ...p } : null });
let ops = [], flushing = null, flushT, told = () => {}, failed = () => {}; // { k: Art, id, v: gewünschter Stand, c: Crate, a: Album }
const run = {}; // Art → führt die Änderung bei Spotify aus
const nurHier = o => istEigen(o.id) || istEigen(o.a?.uri) || !!o.nur; // Eigene Dateien kennt Spotify nicht: Stern, Crate und Bewertung bleiben hier und im Abgleich (js/wolke.js)
const held = o => nurHier(o) || o.k === 'folg' && !may('user-follow-modify'); // wartet, bis die App entfolgen darf
export const waiting = () => ops.filter(o => !held(o)).length;
/** Änderungen, die Spotify seit über 15 Sekunden nicht annimmt. Andere Geräte sehen sie erst danach */
export const stuck = () => ops.filter(o => !held(o) && Date.now() - (o.t || 0) > 15000).length;
export const onFlush = (f, g) => { told = f; failed = g; };
const keepOps = () => db.set('ops', ops.map(({ busy, solo, ...o }) => o));
const bare = a => a && { ...a, tracks: null, ...(a.eigen && { img: '', big: '' }) }; // Bildadressen eigener Dateien gelten nur für diese Sitzung
async function want(o, base) {
  o.t = Math.max(Date.now(), wolke.nach(o) + 1); // jünger als alles, was dieses Gerät schon kennt, auch wenn die Uhr eines anderen vorgeht
  const old = ops.find(x => x.k === o.k && x.id === o.id && x.c === o.c && !x.busy);
  if (old) ops = ops.filter(x => x !== old);
  // Zurück zum Stand, den Spotify schon hat: nichts zu tun. Läuft gerade eine Änderung, zählt danach die neue.
  // Hat ein anderes Gerät hier zuletzt etwas geändert, ist der eigene Stand alt: dann lieber einmal zu viel an Spotify schicken.
  if (base !== o.v || ops.some(x => x.k === o.k && x.id === o.id && x.c === o.c) || wolke.fern(o.k).some(x => opKey(x) === opKey(o) && !bekannt(x))) ops.push(o); else o.d = o.t;
  if (!['save', 'folg'].includes(o.k)) wolke.merke(o); await keepOps(); clearTimeout(flushT); flushT = setTimeout(flush, 50);
}
/** Offene Änderungen an Spotify schicken. Was gerade nicht geht, kommt später wieder dran. */
export const flush = () => flushing ||= doFlush().finally(() => { flushing = null; });
async function doFlush() {
  if (!ops.length) return; clearTimeout(flushT); let next = 0, n = 0;
  for (const o of [...ops]) {
    if (!ops.includes(o) || held(o)) continue;
    // Viele gespeicherte Alben, Künstler oder Herzen auf einmal: bis zu 40 passen in eine Anfrage
    const lot = !o.solo && adr(o) ? ops.filter(x => x.k === o.k && x.v === o.v && !x.solo && !x.busy && !held(x) && adr(x)).slice(0, 40) : [];
    if (lot.length > 1) {
      lot.forEach(x => { x.busy = true; });
      try { await serial(() => inBib(lot.map(adr), o.v)); if (o.k === 'favt') await herzRein(lot.map(x => x.a)); ops = ops.filter(x => !lot.includes(x)); lot.forEach(x => wolke.erledigt(x)); n++; }
      catch (e) { lot.forEach(x => { delete x.busy; if (!soft(e) && !e.auth) x.solo = true; }); if (e.auth) break; next = Math.min(next || Infinity, soft(e) && e.until || Date.now() + 5000); }
      await keepOps(); continue;
    }
    o.busy = true;
    try { await serial(() => run[o.k](o)); ops = ops.filter(x => x !== o); wolke.erledigt(o); n++; }
    catch (e) {
      delete o.busy; if (e.auth) break;
      if (soft(e)) next = Math.min(next || Infinity, e.until || Date.now() + 30000);
      else if (o.k === 'favr' && o.v && inLibrary(o.id)?.albums.length && inLibrary(o.id).albums.every(a => a.eigen)) { o.nur = 1; n++; } // gibt es nur in eigenen Dateien
      else if ((o.n = (o.n || 0) + 1) > 2 || e.status === 404 || !e.status) { ops = ops.filter(x => x !== o); if (o.k === 'save') { lib.albums = o.v ? lib.albums.filter(a => a.id !== o.id) : [...lib.albums, o.a]; index(); await persist(); } failed(e); n++; }
      else next = Math.min(next || Infinity, Date.now() + 30000);
    }
    await keepOps();
  }
  if (next) flushT = setTimeout(flush, Math.max(3000, next - Date.now() + 1500)); else if (waiting()) flushT = setTimeout(flush, 500);
  if (n) told();
}
/** Adresse bei Spotify, wenn sich die Änderung mit anderen zusammen schicken lässt */
const adr = o => o.k === 'save' ? (C.isOpen(o.id) ? '' : 'spotify:album:' + o.id) : o.k === 'folg' ? 'spotify:artist:' + o.id : o.k === 'favt' && o.v && herzAn() && /^spotify:track:\w{22}$/.test(o.a?.uri || '') ? o.a.uri : '';
/** In Spotifys Bibliothek legen oder herausnehmen: Alben, Titel und Künstler, höchstens 40 auf einmal */
export const inBib = (uris, on, o) => api('/me/library?uris=' + encodeURIComponent(uris.join()), { method: on ? 'PUT' : 'DELETE', ...o });
const spAlbum = async id => { const r = await realId(id); return album(r); };

/** Eigene Alben in die Mediathek stellen oder nur bei den Dateien lassen. Die Dateien selbst bleiben unberührt */
export async function aufnehmen(ids, an = true) { const t = Date.now(), l = ids.map(id => ({ k: 'eig', id, v: an, t: Math.max(t, wolke.nach({ k: 'eig', id }) + 1) })); l.forEach(o => wolke.merke(o)); await nimmWahl(l); }
/** Speichern oder entfernen, wirkt sofort. Gibt den neuen Stand zurück. */
export async function toggleSaved(id) {
  if (istEigen(id)) { const an = !!lib.byId.get(id)?.still; await aufnehmen([id], an); return an; }
  const was = saved(id), a = was ? lib.byId.get(id) : { ...await meta(id), added: new Date().toISOString().slice(0, 19) + 'Z' };
  if (was) { lib.albums = lib.albums.filter(x => x.id !== id); if (!C.isOpen(id)) extra.set(id, a); } else lib.albums.push(a);
  const pend = ops.find(o => o.k === 'save' && o.id === id && !o.busy); index(); await persist();
  await want({ k: 'save', id, v: !was, a: was ? a : bare(a) }, pend ? !pend.v : was);
  // Das letzte Album ist weg: wem nur deshalb gefolgt wurde, dem folgt die App auch nicht mehr
  const x = a.artists[0]?.id; if (was && lib.gefolgt[x] > 0 && !alle().some(b => b.artists.some(y => y.id === x)) && !favArtistIds().has(x)) await folgen(x, '', false, true); return !was;
}
run.save = async o => {
  const id = await realId(o.id); await api('/me/library?uris=' + encodeURIComponent('spotify:album:' + id), { method: o.v ? 'PUT' : 'DELETE' });
  if (id === o.id || !o.v) return;
  // Vorläufigen Eintrag durch das richtige Album ersetzen
  const x = lib.byId.get(o.id), r = peek(id); lib.albums = lib.albums.filter(a => a.id !== o.id && a.id !== id); lib.albums.push({ ...x, ...(r && { artists: r.artists, img: r.img, big: r.big, total: r.total || x?.total }), id, uri: 'spotify:album:' + id, added: x?.added || o.a.added, open: 2 }); index(); await persist();
};

/** Einen Künstler ganz aus der Mediathek nehmen: alle Alben, das Folgen und den Stern. rest: Spotify erlaubt der App das Entfolgen noch nicht. */
export async function dropArtist(id) {
  const e = inLibrary(id); if (!e) return {}; const fol = lib.followed.filter(a => e.ids.includes(a.id)), as = [...e.albums];
  if (e.ids.some(i => favArtistIds().has(i))) await toggleFavArtist(id);
  for (const a of fol) await folgen(a.id, a.name, false);
  for (const a of as) if (saved(a.id)) await toggleSaved(a.id);
  await persist(); return { n: as.length, rest: fol.length > 0 && !may('user-follow-modify') };
}
run.folg = o => inBib(['spotify:artist:' + o.id], o.v);
/** Künstlern folgen, hier und bei Spotify. still: hat sich so ergeben, zählt nicht als Absage */
async function folgen(id, name, on, still) {
  const was = lib.followed.some(a => a.id === id), pend = ops.find(o => o.k === 'folg' && o.id === id && !o.busy); lib.followed = lib.followed.filter(a => a.id !== id); if (on) lib.followed.push({ id, name });
  delete lib.nicht[id]; delete lib.gefolgt[id]; if (!on && !still) lib.nicht[id] = Date.now(); if (on) lib.gefolgt[id] = Date.now(); folks = null; await persist(); await want({ k: 'folg', id, v: on, a: { name } }, pend ? !pend.v : was);
}
export const folgt = id => artistIds(id).some(i => lib.followed.some(a => a.id === i));
export async function toggleFolgen(id, name) {
  const ids = artistIds(id).filter(i => /^\w{22}$/.test(i)), on = !folgt(id); if (!ids.length) throw new Error('Für diesen Künstler kenne ich noch keine Spotify-Nummer.');
  if (on) { await folgen(ids[0], name || artistName(ids[0]), true); lib.gefolgt[ids[0]] = -Date.now(); await persist(); } else for (const i of ids) if (lib.followed.some(a => a.id === i)) await folgen(i, name, false); return on;
}
/** Von selbst gefolgt (js/herz.js) */
export async function dazuGefolgt(l) { l.forEach(a => { if (!lib.followed.some(b => b.id === a.id)) lib.followed.push({ id: a.id, name: a.name }); lib.gefolgt[a.id] = Date.now(); }); folks = null; await persist(); }
export const offeneFolg = () => new Set(ops.filter(o => o.k === 'folg').map(o => o.id));

// ---- Crates = private Playlists mit 📦 im Namen ----
async function afterChange(p, snap, items, raw = items.length) {
  if (snap) p.snap = snap;
  p.total = raw;
  lib.items[p.id] = { snap: p.snap, items, raw, mine: Date.now() };
  await db.set('items', lib.items); await persist();
}
export const createCrate = name => createList(CRATE_PREFIX + name, 'Album-Crate aus Plattenkiste');
const edits = new Map(); // Spotify zeigt Änderungen an Beschreibungen verzögert an
export async function updateList(p, name, desc) {
  await api('/playlists/' + p.id, { method: 'PUT', body: { name, description: desc } });
  Object.assign(p, { name, desc }); edits.set(p.id, { v: { name, desc }, until: Date.now() + 300000 });
  await persist();
}
export async function createList(name, description) {
  // Eigene Sammellisten (⭐) und Crates gibt es je Name nur einmal. Vielleicht hat sie ein anderes Gerät gerade angelegt: erst nachsehen, sonst entsteht eine zweite
  if (name.startsWith('⭐') || name.startsWith(CRATE_PREFIX)) {
    const x = (await all('/me/playlists?limit=50')).filter(Boolean).map(slimPlaylist).find(p => p.owner === lib.me.id && p.name === name);
    if (x) { lib.playlists = [x, ...lib.playlists.filter(p => p.id !== x.id)]; return x; }
  }
  const p = slimPlaylist(await api('/me/playlists', { method: 'POST', body: { name, public: false, description } }));
  p.owner ||= lib.me.id; p.desc = description;
  edits.set(p.id, { v: { desc: description }, until: Date.now() + 300000 });
  lib.playlists.unshift(p);
  await afterChange(p, p.snap, []); if (name.startsWith(CRATE_PREFIX)) liste(p);
  return p;
}
export async function renameCrate(p, name) {
  await api('/playlists/' + p.id, { method: 'PUT', body: { name: CRATE_PREFIX + name } });
  p.name = CRATE_PREFIX + name; await persist(); liste(p);
}
export async function renameList(p, name) { await api('/playlists/' + p.id, { method: 'PUT', body: { name } }); p.name = name; edits.set(p.id, { v: { name }, until: Date.now() + 300000 }); await persist(); }
/** Löscht eine eigene Playlist. Eine fremde verschwindet nur aus der eigenen Mediathek, so macht es Spotify auch */
export async function deleteCrate(p) {
  await api('/me/library?uris=' + encodeURIComponent('spotify:playlist:' + p.id), { method: 'DELETE' });
  lib.playlists = lib.playlists.filter(x => x.id !== p.id);
  delete lib.items[p.id]; liste(p, false);
  await db.set('items', lib.items); await persist();
}
export async function addToCrate(p, id) {
  const a = await meta(id); if (crateAlbums(p).some(x => sameAlbum(x, a))) return false;
  const pend = ops.some(o => o.k === 'crate' && o.c === p.id && o.id === id && !o.busy); await want({ k: 'crate', c: p.id, id, v: true, a: bare(a) }, pend); return true;
}
export async function removeFromCrate(p, id) { const pend = ops.some(o => o.k === 'crate' && o.c === p.id && o.id === id && !o.busy); await want({ k: 'crate', c: p.id, id, v: false }, !pend); }
run.crate = async o => { const p = lib.playlists.find(x => x.id === o.c); if (!p) return; if (o.v) await putIn(p, o.id); else await takeOut(p, links[o.id] || o.id); };
async function putIn(p, id) {
  const items = [...await playlistItems(p)], a = await spAlbum(id);
  if (inCrate(p).some(x => sameAlbum(x, a))) return false;
  const { tracks, ...meta } = a;
  let snap;
  try {
    for (let i = 0; i < tracks.length; i += 100) {
      const part = tracks.slice(i, i + 100);
      snap = (await api(`/playlists/${p.id}/items`, { method: 'POST', body: { uris: part.map(t => t.uri) } }))?.snapshot_id;
      items.push(...part.map(t => ({ ...t, aid: a.artists[0]?.id, album: { ...meta, tracks: null } })));
    }
  } finally { if (snap) await afterChange(p, snap, items); }
  return true;
}
async function takeOut(p, id) {
  const items = await playlistItems(p), ref = inCrate(p).find(a => a.id === id);
  if (!ref) return;
  const gone = items.filter(t => t.album && t.album.id === id), uris = [...new Set(gone.map(t => t.uri))];
  let snap = p.snap;
  for (let i = 0; i < uris.length; i += 100)
    snap = (await api(`/playlists/${p.id}/items`, { method: 'DELETE', body: { items: uris.slice(i, i + 100).map(uri => ({ uri })) } }))?.snapshot_id || snap;
  await afterChange(p, snap, items.filter(t => !gone.includes(t)));
}

// ---- Favoriten = zwei private Playlists, damit sie auf allen Geräten gleich sind ----
export const favItems = name => lib.items[favList(name)?.id]?.items || [];
const overlay = (k, base) => { const w = offen(k); if (!w.length) return base; const m = new Map(base.map(a => [a.id, a])); w.forEach(o => { if (o.v) m.has(o.id) || m.set(o.id, istEigen(o.id) && lib.byId.get(o.id) || o.a); else m.delete(o.id); }); return [...m.values()]; };
const favArtistBase = () => { const m = new Map(); favItems(FAV_ARTISTS).forEach(t => { if (t.aid) m.set(t.aid, { id: t.aid, name: t.album?.artists.find(a => a.id === t.aid)?.name || t.artists.split(', ')[0], count: 0 }); }); return [...m.values()]; };
export const favArtistList = () => overlay('favr', favArtistBase());
export const favArtistIds = () => new Set(favArtistList().flatMap(a => artistIds(a.id)).concat(favArtistList().map(a => a.id)));
const favAlbumBase = () => { const p = favList(FAV_ALBUMS); return p ? inCrate(p) : []; };
export const favAlbums = () => overlay('fava', favAlbumBase());
export const favAlbumIds = () => new Set(favAlbums().map(a => a.id));

export async function toggleFavAlbum(id) {
  const on = !favAlbumIds().has(id); await want({ k: 'fava', id, v: on, a: bare(await meta(id)) }, favAlbumBase().some(a => a.id === id)); return on;
}
run.fava = async o => {
  const p = favList(FAV_ALBUMS) || await createList(FAV_ALBUMS, 'Favoriten aus Plattenkiste'); await playlistItems(p);
  if (o.v) await putIn(p, o.id); else await takeOut(p, links[o.id] || o.id);
};
/** Ein Künstler wird durch einen seiner Titel in der Playlist vertreten. Ohne Spotify-Nummer steht „~Name“. */
export async function toggleFavArtist(id, name) {
  const on = !favArtistIds().has(id), same = artistIds(id), also = on ? [] : favArtistList().filter(a => a.id !== id && same.includes(a.id)); for (const a of also) await want({ k: 'favr', id: a.id, v: false, a }, favArtistBase().some(b => b.id === a.id));
  if (also.length && !favArtistList().some(a => a.id === id)) return on;
  await want({ k: 'favr', id, v: on, a: { id, name: name || artistName(id) || id.replace(/^~/, ''), count: 0 } }, favArtistBase().some(a => a.id === id)); return on;
}
run.favr = async o => {
  const p = favList(FAV_ARTISTS) || await createList(FAV_ARTISTS, 'Favoriten aus Plattenkiste, ein Titel pro Künstler');
  const items = await playlistItems(p), gone = items.filter(t => t.aid === o.id);
  if (!o.v) {
    if (!gone.length) return;
    const r = await api(`/playlists/${p.id}/items`, { method: 'DELETE', body: { items: [...new Set(gone.map(t => t.uri))].slice(0, 100).map(uri => ({ uri })) } });
    return afterChange(p, r?.snapshot_id, items.filter(t => !gone.includes(t)));
  }
  if (gone.length) return;
  const x = await trackOf(o.id, o.a.name); if (!x) throw new Error('Für diesen Künstler habe ich keinen passenden Titel gefunden.');
  if (items.some(t => t.aid === x.aid)) return;
  const r = await api(`/playlists/${p.id}/items`, { method: 'POST', body: { uris: [x.uri] } }); await afterChange(p, r?.snapshot_id, [...items, x]);
};
/** Ein Titel, der einen Künstler vertreten kann. Bekannte Alben reichen meist, dann ohne Anfrage. */
async function trackOf(id, name) {
  const hit = t => t.uri && norm(t.artists.split(', ')[0]) === norm(name);
  if (!id.startsWith('~')) for (const a of [...lib.albums, ...extra.values()]) { const t = a.artists[0]?.id === id && !a.open && a.tracks?.find(hit); if (t) return { ...t, aid: id, album: { ...a, tracks: null } }; }
  // Aus dem offenen Katalog: dieser eine Titel verrät auch die Nummer des Künstlers
  for (const t of ((await C.artistEntry(name).catch(() => null))?.albums || []).flatMap(a => a.tracks.filter(hit).slice(0, 1)).slice(0, 3)) {
    const y = await api('/tracks/' + t.uri.split(':')[2]).catch(e => { if (soft(e)) throw e; return null; }), who = y?.artists?.[0]; if (who && (who.id === id || (id.startsWith('~') && norm(who.name) === norm(name)))) return { ...slimTrack(y), aid: who.id, album: { ...slimAlbum(y.album), tracks: null } };
  }
  if (id.startsWith('~')) { const y = (await api('/search?' + new URLSearchParams({ q: `artist:"${name.replace(/"/g, '')}"`, type: 'track', limit: 10 }))).tracks.items.find(t => t && norm(t.artists[0]?.name) === norm(name)); return y ? { ...slimTrack(y), aid: y.artists[0].id, album: { ...slimAlbum(y.album), tracks: null } } : null; }
  for (const a of await discography(id)) { const t = (await api(`/albums/${a.id}/tracks?limit=50`)).items.find(k => k.artists?.[0]?.id === id); if (t) return { ...slimTrack(t), aid: id, album: { ...a, tracks: null } }; }
  return null;
}

// ---- Lieblingstitel = private Playlist. Erkannt wird ein Titel an Künstler und Name, denn jede Ausgabe hat eigene Nummern. ----
const tkeys = new Map();
export function trackKey(artist, name) { const s = artist + '\n' + name; let k = tkeys.get(s); if (!k) { k = who(parts(artist)[0] || artist) + '|' + twin(name); if (tkeys.size > 9000) tkeys.clear(); tkeys.set(s, k); } return k; }
/** Lieblingstitel sind Spotifys „Gefällt mir“ (js/herz.js). Bis der Umzug durch ist, zählt die frühere Playlist noch mit */
export const herzAn = () => may('user-library-modify') && may('user-library-read');
let fuss = { h: 0 }; // einmal gerechnet, bis sich etwas ändert: „Gefällt mir“ kann tausende Titel haben
const favTrackBase = () => {
  const h = lib.herz?.l, alt = lib.herz?.um ? null : favItems(FAV_TRACKS); if (fuss.h === h && fuss.alt === alt && fuss.n === h?.length) return fuss.l; const m = new Map(), put = t => { const id = trackKey(t.artists, t.name); if (!m.has(id)) m.set(id, { ...t, id }); };
  alt?.forEach(put); if (h) for (let i = h.length - 1; i >= 0; i--) put(h[i]); fuss = { h, alt, n: h?.length, l: [...m.values()], ids: new Set(m.keys()) }; return fuss.l;
};
/** Lieblingstitel, der zuletzt gemerkte zuerst */
export const favTracks = () => { const l = favTrackBase(), o = overlay('favt', l); return (o === l ? [...l] : o).reverse(); };
export const favTrackIds = () => { const l = favTrackBase(), o = overlay('favt', l); return o === l ? fuss.ids : new Set(o.map(t => t.id)); };
const herzSichern = () => db.set('herz', lib.herz).catch(() => {});
/** Bei Spotify ist es angekommen: den eigenen Stand nachziehen, ohne alles neu zu laden */
export async function herzRein(l) { const h = lib.herz; if (!h) return; const da = new Set(h.l.map(t => t.uri)), neu = l.filter(t => t?.uri && !da.has(t.uri)).map(({ id, ...t }) => ({ ...t, added: new Date().toISOString().slice(0, 19) + 'Z' })); h.l = [...neu, ...h.l]; h.total += neu.length; await herzSichern(); }
async function herzRaus(uris) { const h = lib.herz; if (!h) return; const n = h.l.length; h.l = h.l.filter(t => !uris.includes(t.uri)); h.total -= n - h.l.length; await herzSichern(); }
export async function toggleFavTrack(t) {
  const id = trackKey(t.artists, t.name), on = !favTrackIds().has(id), { uri, name, artists, ms, n, aid } = t;
  await want({ k: 'favt', id, v: on, a: { id, uri, name, artists, ms, n, aid, album: bare(t.album) } }, favTrackBase().some(x => x.id === id)); return on;
}
run.favt = async o => {
  const da = t => trackKey(t.artists, t.name) === o.id, holen = () => vonSpotify(o); if (!herzAn()) return setRef(FAV_TRACKS, 'Lieblingstitel aus Plattenkiste', o.v, da, holen);
  if (o.v) { const t = await holen(); await inBib([t.uri], true); return herzRein([t]); }
  const uris = [...new Set([...(lib.herz?.l || []).filter(da).map(t => t.uri), ...(/^spotify:track:/.test(o.a?.uri || '') ? [o.a.uri] : [])])]; for (let i = 0; i < uris.length; i += 40) await inBib(uris.slice(i, i + 40), false); await herzRaus(uris);
  if (!lib.herz?.um && favList(FAV_TRACKS)) await setRef(FAV_TRACKS, '', false, da);
};
async function vonSpotify(o) {
  if (/^spotify:track:/.test(o.a.uri || '')) return { ...o.a };
  const t = (await strictTracks(o.a.album.id)).find(x => trackKey(x.artists, x.name) === o.id || twin(x.name) === twin(o.a.name)); if (!t) throw new Error(`„${o.a.name}“ finde ich auf Spotify nicht, der Stern lässt sich deshalb nicht merken.`); return t;
}

// ---- Bewertungen: private Playlist, in der ein Titel des Albums so oft steht, wie es Sterne hat ----
const ratingBase = () => { const m = new Map(); favItems(RATINGS).forEach(t => { if (t.album?.id) m.set(t.album.id, Math.min(5, (m.get(t.album.id) || 0) + 1)); }); return m; };
export function ratings() { const m = ratingBase(); offen('rate').forEach(o => { o.v ? m.set(o.id, o.v) : m.delete(o.id); }); return m; }
export const rate = (id, stars) => want({ k: 'rate', id, v: stars || 0 }, ratingBase().get(id) || 0);
run.rate = async o => {
  const stars = o.v, id = await realId(o.id), p = favList(RATINGS) || await createList(RATINGS, 'Bewertungen aus Plattenkiste: ein Titel pro Album, so oft wie Sterne');
  let items = await playlistItems(p), snap;
  const a = await album(id), old = items.filter(t => t.album?.id === id);
  if (old.length) {
    snap = (await api(`/playlists/${p.id}/items`, { method: 'DELETE', body: { items: [...new Set(old.map(t => t.uri))].map(uri => ({ uri })) } }))?.snapshot_id;
    items = items.filter(t => !old.includes(t)); await afterChange(p, snap, items);
  }
  if (!stars) return;
  const { tracks, ...meta } = a, t = tracks[0];
  if (!t) throw new Error('Dieses Album hat keine Titel.');
  snap = (await api(`/playlists/${p.id}/items`, { method: 'POST', body: { uris: Array(stars).fill(t.uri) } }))?.snapshot_id;
  await afterChange(p, snap, [...items, ...Array.from({ length: stars }, () => ({ ...t, aid: a.artists[0]?.id, album: { ...meta, tracks: null } }))]);
};

// ---- Normale Playlists bearbeiten ----
/** coll: gemeinsame Playlist, an der alle Eingeladenen arbeiten dürfen */
export const meine = p => p.owner === lib.me?.id, editable = p => meine(p) || !!p.coll;
export const ownPlaylists = () => plainPlaylists().filter(editable);
/** Titel eines Albums zum Einreihen. Reichen die offenen Nummern nicht, wird Spotify gefragt. */
export const albumTracks = async id => { let x = await openAlbum(id); if (x.tracks.some(t => !t.uri) || !x.tracks.length) x = await spAlbum(id).catch(e => { if (soft(e) && x.tracks.some(t => t.uri)) return { ...x, tracks: x.tracks.filter(t => t.uri) }; throw e; }); const { tracks, ...meta } = x; return tracks.map(t => ({ ...t, aid: meta.artists[0]?.id, album: { ...meta, tracks: null } })); };
/** Aus einer Sicherung zurückholen: Alben ('save'), Künstler ('folg') oder Lieblingstitel ('favt'). Geht gesammelt an Spotify */
export async function nachtragen(k, l) {
  const t = Date.now(); let neu;
  if (k === 'folg') { neu = l.filter(a => !lib.followed.some(b => b.id === a.id)); lib.followed.push(...neu.map(({ id, name }) => ({ id, name }))); neu.forEach(a => { delete lib.nicht[a.id]; lib.gefolgt[a.id] = -t; }); neu = neu.map(a => ({ k, id: a.id, v: true, a: { name: a.name }, t })); folks = null; }
  else if (k === 'favt') { const da = favTrackIds(); neu = l.map(a => ({ k, id: trackKey(a.artists, a.name), v: true, a, t })).filter(o => !da.has(o.id) && da.add(o.id)); neu.forEach(o => wolke.merke(o)); }
  else { neu = l.filter(a => !lib.byId.has(a.id)); lib.albums.push(...neu.map(a => ({ ...a }))); index(); neu = neu.map(a => ({ k: 'save', id: a.id, v: true, a: bare(a), t })); }
  ops.push(...neu); await persist(); await keepOps(); clearTimeout(flushT); flushT = setTimeout(flush, 50); return neu.length;
}
/** Hängt fehlende Titel an und gibt deren Anzahl zurück. */
export const addTracks = (p, tracks) => serial(async () => {
  if (tracks.some(t => istEigen(t.uri)) && !(tracks = tracks.filter(t => !istEigen(t.uri))).length) throw new Error('Eigene Dateien nimmt Spotify nicht in Playlists. In eine Crate kannst du das Album legen.');
  const items = [...await playlistItems(p)], have = new Set(items.map(t => t.uri)), add = tracks.filter(t => !have.has(t.uri) && have.add(t.uri));
  let raw = lib.items[p.id].raw, snap;
  try {
    for (let i = 0; i < add.length; i += 100) {
      const part = add.slice(i, i + 100);
      snap = (await api(`/playlists/${p.id}/items`, { method: 'POST', body: { uris: part.map(t => t.uri) } }))?.snapshot_id;
      part.forEach(t => items.push({ ...t, pos: raw++ }));
    }
  } finally { if (snap) await afterChange(p, snap, items, raw); }
  return add.length;
});
/** at: Listenplatz. Spotify löscht immer alle Vorkommen eines Titels, die übrigen kommen danach an ihre Stelle zurück */
export const removeTrack = (p, uri, at) => serial(async () => {
  const items = await playlistItems(p), all = items.filter(t => t.uri === uri), eins = all.length > 1 && items[at]?.uri === uri ? items[at] : null, raw = lib.items[p.id].raw, minus = (l, gone) => l.map(t => ({ ...t, pos: t.pos - gone.filter(g => g < t.pos).length }));
  const r = await api(`/playlists/${p.id}/items`, { method: 'DELETE', body: { items: [{ uri }] } }), weg = all.map(t => t.pos); let l = minus(items.filter(t => t.uri !== uri), weg), n = raw - all.length, snap = r?.snapshot_id; await afterChange(p, snap, l, n);
  if (eins) for (const t of all) if (t !== eins) {
    const pos = t.pos - (eins.pos < t.pos ? 1 : 0); snap = (await api(`/playlists/${p.id}/items`, { method: 'POST', body: { uris: [uri], position: pos } }))?.snapshot_id;
    l = [...l.map(x => x.pos >= pos ? { ...x, pos: x.pos + 1 } : x), { ...t, pos }].sort((x, y) => x.pos - y.pos); await afterChange(p, snap, l, ++n);
  }
});
/** Verschiebt den Titel an Listenplatz from vor den an Platz to. */
export const moveTrack = (p, from, to) => serial(async () => {
  const c = lib.items[p.id], a = c.items[from].pos, b = to < c.items.length ? c.items[to].pos : c.raw;
  if (b === a || b === a + 1) return;
  const before = c.items;
  c.items = before.map(t => ({ ...t, pos: t.pos === a ? (b > a ? b - 1 : b) : t.pos > a && t.pos < b ? t.pos - 1 : t.pos >= b && t.pos < a ? t.pos + 1 : t.pos })).sort((x, y) => x.pos - y.pos);
  try { const r = await api(`/playlists/${p.id}/items`, { method: 'PUT', body: { range_start: a, insert_before: b, range_length: 1, snapshot_id: p.snap } }); await afterChange(p, r?.snapshot_id, c.items, c.raw); }
  catch (e) { delete lib.items[p.id]; throw e; } // Stand neu von Spotify holen
});

/** Eintrag, der durch einen einzelnen Titel vertreten wird (gefolgte Labels). on: gewünschter Stand */
export const pending = k => offen(k);
export const queueRef = (k, id, on, base, a, c) => want({ k, id, v: on, a, ...(c && { c }) }, base);
export const onRef = (k, f) => { run[k] = f; };
export async function setRef(list, desc, on, match, getTrack) {
  const p = favList(list) || await createList(list, desc), items = await playlistItems(p), gone = items.filter(match);
  if (on === !!gone.length) return;
  if (!on) {
    const r = await api(`/playlists/${p.id}/items`, { method: 'DELETE', body: { items: [...new Set(gone.map(t => t.uri))].map(uri => ({ uri })) } });
    return afterChange(p, r?.snapshot_id, items.filter(t => !gone.some(g => g.uri === t.uri)));
  }
  const t = await getTrack(), r = await api(`/playlists/${p.id}/items`, { method: 'POST', body: { uris: [t.uri] } });
  await afterChange(p, r?.snapshot_id, [...items, t]);
}
/** Titel eines Albums genau so, wie Spotify sie führt */
export const strictTracks = async id => { const { tracks, ...m } = await spAlbum(id); return tracks.map(t => ({ ...t, aid: m.artists[0]?.id, album: { ...m, tracks: null } })); };
