// Offene Quellen für Alben: eigener Katalog auf GitHub (data/k, tools/build-catalog.mjs), Apple und MusicBrainz/ListenBrainz.
// Damit braucht Stöbern keine Spotify-Anfragen. Hier wird nichts gespeichert, das macht library.js.
import * as AP from './apple.js';
import { api, preview } from './spotify.js';
import { bare, shardOf, twin } from './shard.js';
import * as N from './nummern.js';
import { canon, allGenres } from './genres.js';
import { norm, sleep } from './util.js';

const json = async (u, o) => { const r = await fetch(u, { signal: AbortSignal.timeout(20000), ...o }).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };
const post = b => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
export const mb = async (path, tries = 5) => { for (let i = 0; i < tries; i++) { const d = await json('https://musicbrainz.org/ws/2/' + path + '&fmt=json'); if (d) return d; await sleep(1100 + i * 400); } return null; };
/** Nummern: Spotify hat 22 Zeichen, „ap…“ ist ein Album bei Apple, „rg…“ eins bei MusicBrainz */
export const isOpen = id => /^(ap\d+|rg[\w-]{22})$/.test(id || '');
export const uuid = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return [...b].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'); };
export const rgId = id => 'rg' + btoa(String.fromCharCode(...id.replace(/-/g, '').match(/../g).map(x => parseInt(x, 16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const rgCover = (id, n = 250) => `https://coverartarchive.org/release-group/${id}/front-${n}`;
const kind = t => /^(single|ep)$/i.test(t || '') ? 'single' : /^compilation$/i.test(t || '') ? 'compilation' : 'album';

// ---- Eigener Katalog: eine kleine Datei enthält alle Alben eines Künstlers samt Titeln ----
const files = new Map();
const file = k => { if (!files.has(k)) { files.set(k, json('data/k/' + k + '.json').then(x => { if (!x) files.delete(k); return x || {}; })); if (files.size > 60) files.delete(files.keys().next().value); } return files.get(k); };
const album = (who, aid) => ([name, date, type, rg, sp, gs, credit, discs, tracks]) => {
  let d = 1, left = discs ? discs[0] : 0, n = 0;
  const l = tracks.map(([t, s, id, a]) => { if (discs && !left) { d++; left = discs[d - 1]; n = 0; } left--; return { uri: id ? 'spotify:track:' + id : '', name: t, n: ++n, d, ms: s * 1000, artists: a || credit || who, explicit: false }; });
  return { id: sp || 'rg' + rg, rg, uri: sp ? 'spotify:album:' + sp : '', name, artists: [{ id: aid || '', name: credit || who }], main: who, img: rgCover(uuid(rg)), big: rgCover(uuid(rg), 500), date, year: +date.slice(0, 4) || 0, label: '', type: kind(type), total: l.length, added: '', tracks: l, gs };
};
/** { name, aid, albums } eines Künstlers oder null */
export async function artistEntry(name) { const k = bare(name || ''); if (!k) return null; const e = (await file(shardOf(k)))[k]; return e ? { name: e[0], aid: e[2] || '', albums: e[1].map(album(e[0], e[2])) } : null; }

const plain = s => bare(s).replace(/\b(the|a|die|der|das|and|und)\b/g, '').replace(/\s+/g, ' ').trim() || bare(s);
/** Passt ein Titel zum gesuchten? 0 nein, 1 ähnlich (Zusatz wie Deluxe), 2 gleich */
const alike = (x, y) => { const a = plain(x), b = plain(y); return !a || !b ? +(norm(x) === norm(y)) * 2 : a === b ? 2 : Math.min(a.length, b.length) > 3 && (a.startsWith(b + ' ') || b.startsWith(a + ' ') || a.endsWith(' ' + b) || b.endsWith(' ' + a)) ? 1 : 0; };
const best = (l, a) => l.map(x => ({ x, s: alike(x.name, a.name) * 4 + (a.total && x.total === a.total ? 3 : 0) - (a.year && x.year && Math.abs(x.year - a.year) > 1 ? 1 : 0), ok: alike(x.name, a.name) })).filter(y => y.ok).sort((p, q) => q.s - p.s)[0]?.x || null;
const split = s => [...new Set([s, s.split(/\s*(?:,|&|\+| feat\.? | x | und | and | with )\s*/i)[0]])].filter(Boolean);
async function fromFiles(a) { for (const n of new Set([a.main, ...a.artists.flatMap(x => split(x.name))].filter(Boolean))) { const e = await artistEntry(n), x = e && (a.rg && e.albums.find(y => y.rg === a.rg) || best(e.albums, a)); if (x) return x; } return null; }

// ---- MusicBrainz und ListenBrainz: alles, was nicht im eigenen Katalog steht ----
async function numbers(tracks) {
  const need = tracks.filter(t => t.rec && !t.uri); if (!need.length) return;
  const m = new Map((await json('https://labs.api.listenbrainz.org/spotify-id-from-mbid/json', post(need.map(t => ({ recording_mbid: t.rec }))))  || []).map(x => [x.recording_mbid, x.spotify_track_ids?.[0]]));
  need.forEach(t => { const s = m.get(t.rec); if (/^\w{22}$/.test(s || '')) t.uri = 'spotify:track:' + s; });
}
let known;
async function byRg(rg, onStep) {
  const v = (await json('https://api.listenbrainz.org/1/metadata/release_group/?' + new URLSearchParams({ release_group_mbids: rg, inc: 'artist tag release recording' })))?.[rg]; if (!v) return null;
  known ||= new Set(allGenres());
  const who = v.artist?.name || '', media = v.recording?.mediums || [], date = v.release_group?.date || v.release?.date || '', short = rgId(rg);
  const tracks = media.flatMap((m, i) => m.tracks.map((t, n) => ({ uri: '', rec: t.recording_mbid, name: t.name, n: n + 1, d: i + 1, ms: t.length || 0, artists: (t.artists || []).map(y => y.artist_credit_name + (y.join_phrase || '')).join('') || who, explicit: false })));
  const tag = k => (v.tag?.[k] || []).filter(t => t.count > 0).sort((x, y) => y.count - x.count).map(t => canon(t.tag)).filter(t => known.has(t)), own = tag('release_group');
  const a = { id: short, rg: short.slice(2), uri: '', name: v.release_group?.name || v.release?.name || '', artists: [{ id: '', name: who }], main: v.artist?.artists?.[0]?.name || who, img: rgCover(rg), big: rgCover(rg, 500), date, year: +date.slice(0, 4) || 0, label: '', type: kind(v.release_group?.type || v.release?.type), total: tracks.length, added: '', tracks, gs: [...new Set(own.length ? own : tag('artist'))].slice(0, 6) };
  onStep?.({ ...a, busy: true }); await numbers(tracks); return a;
}
const quote = s => s.replace(/["\\]/g, ' ');
async function fromMB(a, onStep) {
  const l = (await mb('release-group?' + new URLSearchParams({ query: `releasegroup:"${quote(a.name.replace(/\s*[([].*$/, '') || a.name)}" AND artist:"${quote(split(a.artists[0].name).at(-1))}"`, limit: 15 }), 3))?.['release-groups'] || [];
  const x = best(l.map(r => ({ rg: r.id, name: r.title, year: +(r['first-release-date'] || '').slice(0, 4) || 0 })), a); return x ? byRg(x.rg, onStep) : null;
}
async function fromApple(a, onStep) { const m = AP.isApple(a.id) ? a : await AP.match(a); if (!m) return null; let got; try { return await AP.albumById(m.id, x => { got = x; onStep?.(x); }); } catch (e) { if (got) return got; throw e; } } // ohne Nummern ist besser als gar nicht

const fits = (x, a) => !!x?.tracks?.length && (!a.total || x.tracks.length === a.total);
/** Titelliste und Genres eines Albums. onStep bekommt Zwischenstände. Gibt null zurück, wenn es das nirgends gibt. */
export async function details(a, onStep) {
  const quiet = () => null, soon = f => Promise.race([f.catch(quiet), sleep(9000).then(quiet)]), step = x => { if (fits(x, a)) onStep?.(x); };
  const own = await fromFiles(a).catch(quiet); if (fits(own, a)) return own; if (own) onStep?.(own);
  // „rg…“ ist eindeutig, sonst ist Apple am nächsten an Spotifys Ausgabe
  const first = a.rg ? await byRg(uuid(a.rg), step).catch(quiet) : await fromApple(a, step).catch(quiet); if (fits(first, a)) return merge(first, own);
  const second = a.rg ? await fromApple(a, step).catch(quiet) : AP.isApple(a.id) ? null : await soon(fromMB(a, step)); if (fits(second, a)) return merge(second, own);
  const l = [own, first, second].filter(x => x?.tracks?.length).sort((x, y) => Math.abs(x.tracks.length - a.total) - Math.abs(y.tracks.length - a.total)); return l.length ? merge(l[0], own || second || first) : null;
}
const merge = (x, o) => ({ ...x, gs: x.gs?.length ? x.gs : o?.gs || [], label: x.label || o?.label || '' });

/** Album allein aus seiner offenen Nummer */
export const fromId = id => AP.isApple(id) ? AP.albumById(id) : byRg(uuid(id.slice(2)));
/** Name und Künstler zu einer Spotify-Nummer, über die noch nichts bekannt ist */
export async function identify(id, onName) {
  const look = preview('album', id); look.then(v => { if (v) onName(v); });
  const [v, u] = await Promise.all([look, mb('url?' + new URLSearchParams({ resource: 'https://open.spotify.com/album/' + id, inc: 'release-rels' }), 2)]), r = u?.relations?.[0]?.release;
  const x = r && await mb(`release/${r.id}?inc=artist-credits+release-groups`, 3), rg = x?.['release-group'];
  return { id, uri: 'spotify:album:' + id, rg: rg ? rgId(rg.id).slice(2) : '', name: v?.name || x?.title || '', artists: [{ id: '', name: (x?.['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join('') }], img: v?.img || (rg ? rgCover(rg.id) : ''), date: x?.date || '', year: +(x?.date || '').slice(0, 4) || 0, label: '', type: kind(rg?.['primary-type']), total: 0, added: '', tracks: null };
}
const credit = l => (l || []).map(c => c.name + (c.joinphrase || '')).join('');
const byLink = new Map(); // was MusicBrainz über ein Album schon verraten hat
/** Spotify-Nummern aus MusicBrainz: { album: [Nummer, Titelzahl] oder null, artist: Nummer oder '' }. Kostet bei Spotify nichts. */
function viaLinks(a) {
  if (!byLink.has(a.id)) byLink.set(a.id, (async () => {
    let rg = a.rg ? uuid(a.rg) : '', who = '';
    if (!rg) { const l = (await mb('release-group?' + new URLSearchParams({ query: `releasegroup:"${quote(a.name.replace(/\s*[([].*$/, '') || a.name)}" AND artist:"${quote(split(a.artists[0]?.name || '')[0] || '')}"`, limit: 10 }), 3))?.['release-groups']; if (!l) return null; const x = best(l.filter(r => (r['artist-credit'] || []).some(c => bare(c.name) === bare(a.artists[0]?.name || '')) || bare(credit(r['artist-credit'])) === bare(a.artists[0]?.name || '')).map(r => ({ name: r.title, year: +(r['first-release-date'] || '').slice(0, 4) || 0, raw: r })), a)?.raw; if (!x) return { album: null, artist: '' }; rg = x.id; who = x['artist-credit']?.[0]?.artist?.id || ''; }
    const d = await mb(`release?release-group=${rg}&inc=url-rels+media+artist-credits&limit=100`, 3); if (!d) return null;
    const hit = []; for (const x of d.releases || []) { who ||= x['artist-credit']?.[0]?.artist?.id || ''; for (const l of x.relations || []) { const m = l.url?.resource.match(/open\.spotify\.com\/album\/(\w{22})/); if (m) hit.push([m[1], (x.media || []).reduce((n, y) => n + (y['track-count'] || 0), 0)]); } }
    const album = hit.find(h => h[1] === a.total) || hit[0] || null; if (album) return { album, artist: '' };
    const p = who && await mb(`artist/${who}?inc=url-rels`, 3); return { album, artist: (p?.relations || []).map(r => r.url?.resource.match(/open\.spotify\.com\/artist\/(\w{22})/)?.[1]).find(Boolean) || '' };
  })().then(x => { if (!x) byLink.delete(a.id); return x; }));
  return byLink.get(a.id);
}
/** Spotify-Nummer aus dem eigenen Katalog oder dem Nummern-Verzeichnis: { id, total }. Fragt Spotifys Suche nie. */
export async function number(a) {
  const own = await fromFiles(a).catch(() => null), good = own?.uri && twin(own.name) === twin(a.name) && own.total >= (a.min || 0) * 0.6, x = good && { id: own.id, total: own.total, img: own.img, name: own.name };
  if (x && (!a.total || own.total === a.total)) return x;
  return await N.find(a).catch(e => { if (x) return null; throw e; }) || x || null;
}
/** Das Album auf Spotify. Zuerst das eigene Verzeichnis. Steht es dort nicht, fragen Klicks die Suche, das ist am schnellsten. Im Hintergrund kommen erst die kostenlosen Wege. */
export async function onSpotify(a, bg) {
  const free = async () => { const m = await viaLinks(a).catch(() => null); return m?.album && { id: m.album[0], total: m.album[1] }; };
  const n = await number(a).catch(() => null); if (n) return n;
  if (bg) { const m = await free(); if (m) return m; }
  const who = a.artists[0]?.name || '', pick = l => best(l.filter(Boolean).filter(x => !who || /^various/i.test(who) || x.artists.some(y => bare(y.name) === bare(who) || split(who).some(n => bare(n) === bare(y.name)))).map(x => ({ name: x.name, total: x.total_tracks, year: +(x.release_date || '').slice(0, 4), raw: x })), a)?.raw || null;
  try { return pick((await api('/search?' + new URLSearchParams({ q: `${/^various/i.test(who) ? '' : who} ${a.name}`.trim(), type: 'album', limit: 10 }), { bg })).albums.items); }
  catch (e) {
    if (e.status !== 429 && !e.offline) throw e;
    // Die Suche macht Pause: MusicBrainz kennt oft den Link, sonst steht das Album unter den neuesten des Künstlers
    const m = bg ? null : await free(); if (m) return m;
    const id = /^\w{22}$/.test(a.artists[0]?.id || '') ? a.artists[0].id : (await viaLinks(a).catch(() => null))?.artist;
    const x = id && await api(`/artists/${id}/albums?include_groups=album,single&limit=10`, { bg }).then(r => pick(r.items), () => null); if (x) return x; throw e;
  }
}
/** Alben suchen: Apple, bei einer Störung MusicBrainz */
export async function search(q) {
  const l = await AP.searchAlbums(q).catch(() => null); if (l) return l;
  const d = await mb('release-group?' + new URLSearchParams({ query: q.replace(/[^\p{L}\p{N}\s]/gu, ' '), limit: 24 }), 3); if (!d) throw new Error('Die Suche antwortet gerade nicht. Bitte gleich noch einmal versuchen.');
  return d['release-groups'].map(fromGroup);
}
/** Ein Eintrag von MusicBrainz als Album, das sich ohne Spotify öffnen lässt */
export const fromGroup = r => { const id = rgId(r.id), date = r['first-release-date'] || r.date || '', who = (r['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join(''); return { id, rg: id.slice(2), uri: '', name: r.title, artists: [{ id: '', name: who }], main: r['artist-credit']?.[0]?.name || who, img: r.img || rgCover(r.id), big: rgCover(r.id, 500), date, year: +date.slice(0, 4) || 0, label: r.label || '', type: kind(r['primary-type']), total: 0, added: '', tracks: null }; };
