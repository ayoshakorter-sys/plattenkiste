import { CRATE_PREFIX, SMART_PREFIX, FAV_ARTISTS, FAV_ALBUMS, RATINGS, LABELS } from './config.js';
import { api, all } from './spotify.js';
import { db, norm } from './util.js';

export const lib = { me: null, albums: [], byId: new Map(), playlists: [], followed: [], images: {}, items: {}, synced: 0, progress: null };
const extra = new Map(), discs = new Map();

const pick = (imgs, w) => { const s = [...(imgs || [])].sort((a, b) => (a.width || 999) - (b.width || 999)); return (s.find(i => (i.width || 999) >= w) || s.at(-1))?.url || ''; };
export const slimTrack = t => ({ uri: t.uri, name: t.name, n: t.track_number, d: t.disc_number, ms: t.duration_ms, artists: (t.artists || []).map(a => a.name).join(', '), explicit: t.explicit });
export const slimAlbum = (a, added) => ({
  id: a.id, uri: a.uri, name: a.name, artists: (a.artists || []).map(x => ({ id: x.id, name: x.name })),
  img: pick(a.images, 300), big: pick(a.images, 600), date: a.release_date || '', year: +(a.release_date || '').slice(0, 4) || 0,
  label: a.label || '', type: a.album_type, total: a.total_tracks, added: added || '', tracks: a.tracks?.items?.map(slimTrack) || null,
});
// Spotify liefert Beschreibungen HTML-kodiert (&amp; usw.)
const plain = s => s ? new DOMParser().parseFromString(s, 'text/html').documentElement.textContent : '';
const slimPlaylist = p => ({ id: p.id, uri: p.uri, name: p.name, img: pick(p.images, 300), owner: p.owner?.id, ownerName: p.owner?.display_name || '', total: (p.items || p.tracks)?.total ?? 0, snap: p.snapshot_id, desc: plain(p.description) });

export const isCrate = p => p.name.startsWith(CRATE_PREFIX) && p.owner === lib.me?.id;
export const crates = () => lib.playlists.filter(isCrate);
export const plainPlaylists = () => lib.playlists.filter(p => !isCrate(p) && !isFav(p) && !(p.owner === lib.me?.id && p.name.startsWith(SMART_PREFIX) && !p.total));
const isFav = p => p.owner === lib.me?.id && (p.name === FAV_ARTISTS || p.name === FAV_ALBUMS || p.name === RATINGS || p.name === LABELS);
const favList = name => lib.playlists.find(p => p.owner === lib.me?.id && p.name === name);
export const crateName = p => p.name.slice(CRATE_PREFIX.length);
export const sameAlbum = (a, b) => a.id === b.id || (norm(a.name) === norm(b.name) && norm(a.artists[0]?.name) === norm(b.artists[0]?.name));
export const saved = id => lib.byId.has(id);

const index = () => { lib.byId = new Map(lib.albums.map(a => [a.id, a])); };
export async function loadCache() {
  const c = await db.get('lib');
  if (c) Object.assign(lib, c);
  lib.items = await db.get('items') || {};
  index();
}
const persist = () => db.set('lib', { me: lib.me, albums: lib.albums, playlists: lib.playlists, followed: lib.followed, images: lib.images, synced: lib.synced });

let syncing;
export const sync = (force, onUpdate) => syncing ||= doSync(force, onUpdate).finally(() => { syncing = null; lib.progress = null; onUpdate(); });

async function doSync(force, onUpdate) {
  const u = await api('/me');
  lib.me = { id: u.id, name: u.display_name || u.id };
  // Falls Spotify eine Beschreibung nicht mitliefert, die bekannte behalten (Regeln der smarten Crates)
  const descs = new Map(lib.playlists.map(p => [p.id, p.desc]));
  lib.playlists = (await all('/me/playlists?limit=50')).filter(Boolean).map(slimPlaylist);
  lib.playlists.forEach(p => { p.desc ||= descs.get(p.id) || ''; const e = edits.get(p.id); if (e && e.until > Date.now()) Object.assign(p, e.v); });
  onUpdate();

  // Nur neu laden, wenn sich an den gespeicherten Alben etwas geändert hat
  const first = await api('/me/albums?limit=50');
  const head = first.items.map(i => i.album.id).join(), mine = [...lib.albums].sort((a, b) => b.added.localeCompare(a.added)).slice(0, 50).map(a => a.id).join();
  if (force || first.total !== lib.albums.length || head !== mine) {
    const out = [...first.items];
    for (let next = first.next; next;) {
      lib.progress = [out.length, first.total]; onUpdate(true);
      const p = await api(next); out.push(...p.items); next = p.next;
    }
    lib.albums = out.filter(i => i.album).map(i => slimAlbum(i.album, i.added_at));
    index();
    lib.progress = null; onUpdate();
  }

  const f = [];
  for (let next = '/me/following?type=artist&limit=50'; next;) { const { artists } = await api(next); f.push(...artists.items); next = artists.next; }
  lib.followed = f.map(a => ({ id: a.id, name: a.name }));
  f.forEach(a => { lib.images[a.id] = pick(a.images, 160); });

  const need = [...new Set(lib.albums.map(a => a.artists[0]?.id).filter(id => id && !(id in lib.images)))];
  for (let i = 0; i < need.length; i += 50) {
    const ids = need.slice(i, i + 50), r = await api('/artists?ids=' + ids.join());
    ids.forEach((id, k) => { lib.images[id] = pick(r.artists[k]?.images, 160); });
  }
  for (const c of [...crates(), ...lib.playlists.filter(isFav)]) await playlistItems(c);
  lib.synced = Date.now();
  await persist();
}

export function artists() {
  const m = new Map();
  const add = (x, n) => { if (!x?.id) return; const e = m.get(x.id) || { ...x, count: 0 }; e.count += n; m.set(x.id, e); };
  lib.albums.forEach(a => add(a.artists[0], 1));
  lib.followed.forEach(a => add(a, 0));
  return [...m.values()];
}

/** Titel einer Playlist; wird nur neu geladen, wenn Spotify eine andere Version meldet. */
export async function playlistItems(p) {
  const c = lib.items[p.id];
  if (c && c.snap === p.snap && c.raw !== undefined) return c.items;
  const raw = await all(`/playlists/${p.id}/items?limit=100`);
  const items = raw.map((i, pos) => ({ t: i.item || i.track, pos })).filter(({ t }) => t?.type === 'track' && t.uri)
    .map(({ t, pos }) => ({ pos, ...slimTrack(t), aid: t.artists?.[0]?.id, album: t.album ? slimAlbum(t.album) : null }));
  lib.items[p.id] = { snap: p.snap, items, raw: raw.length };
  await db.set('items', lib.items);
  return items;
}

export function crateAlbums(p) {
  const m = new Map();
  (lib.items[p.id]?.items || []).forEach(t => { if (t.album?.id && !m.has(t.album.id)) m.set(t.album.id, lib.byId.get(t.album.id) || t.album); });
  return [...m.values()];
}

export async function album(id) {
  const have = lib.byId.get(id) || extra.get(id);
  if (have?.tracks && have.tracks.length >= have.total) return have;
  const a = await api('/albums/' + id), s = slimAlbum(a, have?.added);
  if (a.tracks.next) s.tracks.push(...(await all(a.tracks.next)).map(slimTrack));
  if (lib.byId.has(id)) { Object.assign(lib.byId.get(id), { tracks: s.tracks, total: s.tracks.length }); await persist(); return lib.byId.get(id); }
  extra.set(id, s);
  return s;
}

export async function artist(id) {
  const a = await api('/artists/' + id);
  lib.images[id] = pick(a.images, 160);
  return { id, name: a.name, big: pick(a.images, 600) };
}
export async function discography(id) {
  if (!discs.has(id)) discs.set(id, (await all(`/artists/${id}/albums?include_groups=album,single&limit=10`)).map(a => slimAlbum(a)));
  return discs.get(id);
}
export const cachedDiscography = id => discs.get(id);
export async function searchSpotify(q) {
  const r = await api('/search?' + new URLSearchParams({ q, type: 'album,artist', limit: 10 }));
  return { albums: r.albums.items.filter(Boolean).map(a => slimAlbum(a)), artists: r.artists.items.filter(Boolean).map(a => ({ id: a.id, name: a.name, img: pick(a.images, 160) })) };
}

export async function toggleSaved(id) {
  const a = await album(id), was = saved(id);
  await api('/me/library?uris=' + encodeURIComponent(a.uri), { method: was ? 'DELETE' : 'PUT' });
  if (was) { lib.albums = lib.albums.filter(x => x.id !== id); extra.set(id, a); }
  else lib.albums.push({ ...a, added: new Date().toISOString().slice(0, 19) + 'Z' });
  index(); await persist();
  return !was;
}

// ---- Crates = private Playlists mit 📦 im Namen ----
async function afterChange(p, snap, items, raw = items.length) {
  if (snap) p.snap = snap;
  p.total = raw;
  lib.items[p.id] = { snap: p.snap, items, raw };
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
  const p = slimPlaylist(await api('/me/playlists', { method: 'POST', body: { name, public: false, description } }));
  p.owner ||= lib.me.id; p.desc = description;
  edits.set(p.id, { v: { desc: description }, until: Date.now() + 300000 });
  lib.playlists.unshift(p);
  await afterChange(p, p.snap, []);
  return p;
}
export async function renameCrate(p, name) {
  await api('/playlists/' + p.id, { method: 'PUT', body: { name: CRATE_PREFIX + name } });
  p.name = CRATE_PREFIX + name; await persist();
}
export async function deleteCrate(p) {
  await api('/me/library?uris=' + encodeURIComponent('spotify:playlist:' + p.id), { method: 'DELETE' });
  lib.playlists = lib.playlists.filter(x => x.id !== p.id);
  delete lib.items[p.id];
  await db.set('items', lib.items); await persist();
}
export async function addToCrate(p, id) {
  const items = [...await playlistItems(p)], a = await album(id);
  if (crateAlbums(p).some(x => sameAlbum(x, a))) return false;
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
export async function removeFromCrate(p, id) {
  const items = await playlistItems(p), ref = crateAlbums(p).find(a => a.id === id);
  if (!ref) return;
  const gone = items.filter(t => t.album && t.album.id === id), uris = [...new Set(gone.map(t => t.uri))];
  let snap = p.snap;
  for (let i = 0; i < uris.length; i += 100)
    snap = (await api(`/playlists/${p.id}/items`, { method: 'DELETE', body: { items: uris.slice(i, i + 100).map(uri => ({ uri })) } }))?.snapshot_id || snap;
  await afterChange(p, snap, items.filter(t => !gone.includes(t)));
}

// ---- Favoriten = zwei private Playlists, damit sie auf allen Geräten gleich sind ----
export const favItems = name => lib.items[favList(name)?.id]?.items || [];
export const favArtistIds = () => new Set(favItems(FAV_ARTISTS).map(t => t.aid));
export const favArtistList = () => { const m = new Map(); favItems(FAV_ARTISTS).forEach(t => { if (t.aid) m.set(t.aid, { id: t.aid, name: t.album?.artists.find(a => a.id === t.aid)?.name || t.artists.split(', ')[0], count: 0 }); }); return [...m.values()]; };
export const favAlbums = () => { const p = favList(FAV_ALBUMS); return p ? crateAlbums(p) : []; };
export const favAlbumIds = () => new Set(favAlbums().map(a => a.id));
let queue = Promise.resolve();
const serial = f => { const r = queue.then(f); queue = r.catch(() => {}); return r; }; // verhindert doppelte Playlists bei schnellen Klicks

export const toggleFavAlbum = id => serial(async () => {
  const p = favList(FAV_ALBUMS) || await createList(FAV_ALBUMS, 'Favoriten aus Plattenkiste');
  await playlistItems(p);
  if (favAlbumIds().has(id)) { await removeFromCrate(p, id); return false; }
  await addToCrate(p, id); return true;
});
/** Ein Künstler wird durch einen seiner Titel in der Playlist vertreten. */
export const toggleFavArtist = id => serial(async () => {
  const p = favList(FAV_ARTISTS) || await createList(FAV_ARTISTS, 'Favoriten aus Plattenkiste, ein Titel pro Künstler');
  const items = await playlistItems(p), gone = items.filter(t => t.aid === id);
  if (gone.length) {
    const r = await api(`/playlists/${p.id}/items`, { method: 'DELETE', body: { items: [...new Set(gone.map(t => t.uri))].slice(0, 100).map(uri => ({ uri })) } });
    await afterChange(p, r?.snapshot_id, items.filter(t => !gone.includes(t)));
    return false;
  }
  const mine = lib.albums.filter(a => a.artists[0]?.id === id);
  for (const a of mine.length ? mine : await discography(id)) {
    const full = (await api(`/albums/${a.id}/tracks?limit=50`)).items.find(t => t.artists?.[0]?.id === id);
    if (!full) continue;
    const r = await api(`/playlists/${p.id}/items`, { method: 'POST', body: { uris: [full.uri] } });
    await afterChange(p, r?.snapshot_id, [...items, { ...slimTrack(full), aid: id, album: { ...a, tracks: null } }]);
    return true;
  }
  throw new Error('Für diesen Künstler habe ich keinen passenden Titel gefunden.');
});

// ---- Bewertungen: private Playlist, in der ein Titel des Albums so oft steht, wie es Sterne hat ----
export function ratings() { const m = new Map(); favItems(RATINGS).forEach(t => { if (t.album?.id) m.set(t.album.id, Math.min(5, (m.get(t.album.id) || 0) + 1)); }); return m; }
export const rate = (id, stars) => serial(async () => {
  const p = favList(RATINGS) || await createList(RATINGS, 'Bewertungen aus Plattenkiste: ein Titel pro Album, so oft wie Sterne');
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
});

// ---- Normale Playlists bearbeiten ----
export const editable = p => p.owner === lib.me?.id;
export const ownPlaylists = () => plainPlaylists().filter(editable);
export const albumTracks = async id => { const { tracks, ...meta } = await album(id); return tracks.map(t => ({ ...t, aid: meta.artists[0]?.id, album: { ...meta, tracks: null } })); };
/** Hängt fehlende Titel an und gibt deren Anzahl zurück. */
export const addTracks = (p, tracks) => serial(async () => {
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
export const removeTrack = (p, uri) => serial(async () => {
  const items = await playlistItems(p), gone = items.filter(t => t.uri === uri).map(t => t.pos), raw = lib.items[p.id].raw;
  const r = await api(`/playlists/${p.id}/items`, { method: 'DELETE', body: { items: [{ uri }] } });
  await afterChange(p, r?.snapshot_id, items.filter(t => t.uri !== uri).map(t => ({ ...t, pos: t.pos - gone.filter(g => g < t.pos).length })), raw - gone.length);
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

/** Schaltet einen Eintrag um, der durch einen einzelnen Titel vertreten wird (z. B. ein Label). */
export const toggleRef = (list, desc, match, getTrack) => serial(async () => {
  const p = favList(list) || await createList(list, desc), items = await playlistItems(p), gone = items.filter(match);
  if (gone.length) {
    const r = await api(`/playlists/${p.id}/items`, { method: 'DELETE', body: { items: [...new Set(gone.map(t => t.uri))].map(uri => ({ uri })) } });
    await afterChange(p, r?.snapshot_id, items.filter(t => !gone.some(g => g.uri === t.uri)));
    return false;
  }
  const t = await getTrack(), r = await api(`/playlists/${p.id}/items`, { method: 'POST', body: { uris: [t.uri] } });
  await afterChange(p, r?.snapshot_id, [...items, t]);
  return true;
});
