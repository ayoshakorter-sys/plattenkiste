// Genre-Seiten: Beschreibung und Verwandtes (Wikidata, Wikipedia), Künstler und Titel zum Hören (Spotify, ListenBrainz)
import { api } from './spotify.js';
import { lib, slimAlbum, slimTrack } from './library.js';
import { canon, variants, addSpotifyGenre } from './genres.js';
import { toTracks } from './radio.js';
import { artistEntry, uuid, rgId } from './catalog.js';
import { bare } from './shard.js';
import { db, sleep } from './util.js';

const cache = new Map(), WEEK = 7 * 864e5;
let ready, catalog, marks;
const restore = () => ready ||= db.get('explore').then(l => (l || []).forEach(p => cache.set(p.name, { ...p, done: true, busy: false })));
const persist = () => db.set('explore', [...cache.values()].filter(p => p.done && p.artists).sort((a, b) => b.t - a.t).slice(0, 80).map(({ name, info, artists, tracks, heard, fresh, total, t }) => ({ name, info, artists, tracks, heard, fresh, total, t })));
const mix = l => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const track = t => ({ ...slimTrack(t), aid: t.artists[0]?.id, album: { ...slimAlbum(t.album), tracks: null } });
const json = async (u, o) => { const r = await fetch(u, o).catch(() => null); return r?.ok ? r.json() : null; };

async function summary(url) {
  if (!url) return '';
  const u = new URL(url), s = await json(`${u.origin}/api/rest_v1/page/summary/${u.pathname.replace('/wiki/', '')}`);
  return s?.extract || '';
}
async function about(name) {
  // Vorberechneter Katalog (tools/build-genres.mjs), nur Unbekanntes wird live gesucht
  const c = (await (catalog ||= json('data/genres.json').then(x => x || (catalog = null, {}))))[name];
  if (c) return { text: c.t || await summary(c.u), url: c.u, land: c.l || '', parent: (c.p || []).filter(x => !/^music of /i.test(x)), child: c.c, near: c.n };
  const ids = new Set();
  for (const v of variants(name).slice(0, 3)) (await json('https://www.wikidata.org/w/api.php?' + new URLSearchParams({ action: 'wbsearchentities', search: v, language: 'en', type: 'item', limit: 8, format: 'json', origin: '*' })))?.search.forEach(x => ids.add(x.id));
  if (!ids.size) return {};
  const q = `SELECT ?g ?rel ?l ?w WHERE { VALUES ?g { ${[...ids].map(i => 'wd:' + i).join(' ')} } ?g wdt:P31/wdt:P279* wd:Q188451 . { BIND("self" AS ?rel) BIND(?g AS ?x) } UNION { ?g wdt:P279 ?x BIND("parent" AS ?rel) } UNION { ?x wdt:P279 ?g BIND("child" AS ?rel) } UNION { ?g wdt:P737 ?x BIND("near" AS ?rel) } UNION { ?x wdt:P737 ?g BIND("near" AS ?rel) } UNION { ?g wdt:P495/wdt:P297 ?w BIND("land" AS ?rel) } UNION { ?w schema:about ?g; schema:isPartOf ?p BIND("wiki" AS ?rel) FILTER(?p IN (<https://de.wikipedia.org/>, <https://en.wikipedia.org/>)) } OPTIONAL { ?x rdfs:label ?l FILTER(LANG(?l) IN ("en","mul")) } } LIMIT 300`;
  const d = await json('https://query.wikidata.org/sparql?' + new URLSearchParams({ query: q }), { headers: { Accept: 'application/sparql-results+json' } });
  const b = d?.results.bindings || [], rank = [...ids], g = rank.find(i => b.some(x => x.g.value.endsWith('/' + i))), mine = b.filter(x => x.g.value.endsWith('/' + g));
  const pick = r => [...new Set(mine.filter(x => x.rel.value === r && x.l).map(x => canon(x.l.value)))].filter(x => x !== canon(name) && !/^(music|genre|popular|music of .*|electronic music genre|q\d+)$/.test(x)).slice(0, 14);
  const urls = mine.filter(x => x.rel.value === 'wiki').map(x => x.w.value), url = urls.find(u => u.includes('//de.')) || urls[0];
  return { text: await summary(url), url, land: mine.filter(x => x.rel.value === 'land').map(x => x.w.value)[0] || '', parent: pick('parent'), child: pick('child'), near: pick('near') };
}
/** Albumkatalog (tools/build-albums.mjs). Die MusicBrainz-Nummer steht verkürzt darin. */
const marksFile = () => marks ||= json('data/albums.json').then(x => x || (marks = null, { a: [], g: {} }));
export const mark = ([title, artist, year, sp, rg, aid]) => ({ title, artist, year, sp, rg, aid, img: rg ? `https://coverartarchive.org/release-group/${uuid(rg)}/front-250` : '' });
/** Wichtige Alben eines Genres: erst die bekanntesten, dann nach Zeit */
export async function landmarks(raw) {
  const c = await marksFile(), l = (c.g[canon(raw)] || []).map(i => mark(c.a[i])), top = l.slice(0, 12), rest = l.slice(12);
  return { top, old: rest.filter(x => x.year < 1990), mid: rest.filter(x => x.year >= 1990 && x.year < 2010), late: rest.filter(x => x.year >= 2010) };
}
let artistsOf;
/** Alle Alben des Katalogs nach Künstler, noch in Rohform (siehe mark) */
export const marksByArtist = async () => artistsOf ||= (await marksFile()).a.reduce((m, x) => { const k = bare(x[1]); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); return m; }, new Map());
async function mb(q) { for (let i = 0; i < 6; i++) { const d = await json('https://musicbrainz.org/ws/2/release-group?' + new URLSearchParams({ query: q, fmt: 'json', limit: 100 })); if (d) return d['release-groups'] || []; await sleep(1500); } return null; }
/** Neue Alben des Genres, die schon viele hören (MusicBrainz, ListenBrainz). Kostet bei Spotify nichts. */
async function recent(name) {
  const y = new Date().getFullYear(), tags = variants(name).slice(0, 3).map(v => `tag:"${v.replace(/"/g, '')}"`).join(' OR ');
  const l = (await mb(`(${tags}) AND primarytype:album AND firstreleasedate:[${y - 1} TO ${y}]`) || []).filter(x => !x['secondary-types']?.length); if (!l.length) return [];
  const pop = await json('https://api.listenbrainz.org/1/popularity/release-group', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ release_group_mbids: l.map(x => x.id) }) }), of = new Map((pop || []).map(x => [x.release_group_mbid, x.total_user_count || 0]));
  return l.sort((a, b) => (of.get(b.id) || 0) - (of.get(a.id) || 0)).slice(0, 14).map(x => ({ title: x.title, artist: (x['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join(''), year: +(x['first-release-date'] || '').slice(0, 4) || y, sp: '', rg: rgId(x.id).slice(2), main: x['artist-credit']?.[0]?.name, img: `https://coverartarchive.org/release-group/${x.id}/front-250` }));
}
/** Künstler des Genres aus dem eigenen Katalog, die wichtigsten zuerst */
function players(best, old) {
  const m = new Map(); (old || []).filter(a => !a.cov).forEach(a => m.set(bare(a.name), a));
  [...best.top, ...best.old, ...best.mid, ...best.late].forEach(x => { const k = bare(x.artist); if (k && !m.has(k) && !/^various/i.test(x.artist)) m.set(k, { id: x.aid || '~' + x.artist, name: x.artist, img: x.img, cov: 1 }); });
  return [...m.values()].slice(0, 36);
}
/** Titel aus den wichtigen Alben, falls die Hörer zu wenige genannt haben */
async function fromAlbums(best, n) {
  const l = mix([...best.top, ...best.old, ...best.mid, ...best.late]).slice(0, n), r = await Promise.all(l.map(async x => { const a = (await artistEntry(x.artist))?.albums.find(y => y.rg === x.rg), t = a && mix(a.tracks.filter(y => y.uri))[0]; return t && { ...t, aid: a.artists[0].id, album: { ...a, tracks: null } }; })); return r.filter(Boolean);
}
/** Künstler und Titel aus Spotifys Genre-Suche, nur für Genres, die im Katalog fehlen */
async function spotify(name, fresh) {
  const artists = new Map(), tracks = new Map(), old = cache.get(name);
  const get = (v, type, offset) => api('/search?' + new URLSearchParams({ q: `genre:"${v}"`, type, limit: 10, offset }));
  for (const v of variants(name).slice(0, 3)) {
    if (!(fresh && old?.artists?.length)) {
      const a = (await get(v, 'artist', 0)).artists, b = a.total > 10 ? (await get(v, 'artist', 10)).artists.items : [];
      [...a.items, ...b].filter(Boolean).forEach(a => artists.set(a.id, { id: a.id, name: a.name, img: [...(a.images || [])].reverse().find(i => i.width >= 100)?.url || a.images?.[0]?.url || '' }));
    }
    const max = fresh ? Math.min(20, Math.max(1, Math.floor((old?.total || 10) / 10))) : 1, t = (await get(v, 'track', fresh ? Math.floor(Math.random() * max) * 10 : 0)).tracks;
    t.items.filter(x => x?.album).forEach(x => tracks.set(x.uri, track(x)));
    cache.set(name, { ...cache.get(name), total: Math.max(t.total, cache.get(name)?.total || 0) });
    if (tracks.size > 7) break; // andere Schreibweisen nur fragen, wenn die erste wenig bringt
  }
  return { artists: artists.size ? [...artists.values()] : old?.artists || [], tracks: [...tracks.values()] };
}
/** Titel, die Hörer mit dem Genre versehen haben, auf Spotify wiederfinden */
async function listenbrainz(name, n) {
  const ids = new Set();
  for (const v of variants(name).slice(0, 3)) { (await json('https://api.listenbrainz.org/1/lb-radio/tags?' + new URLSearchParams({ tag: v, pop_begin: 0, pop_end: 100, count: 40 })))?.forEach(x => ids.add(x.recording_mbid)); await sleep(700); }
  return (await toTracks(mix(ids).slice(0, n * 3))).slice(0, n);
}
// ---- Stöbern: Stammbaum, Länder, Zufall ----
let kin;
/** Der ganze Stammbaum: of(g) = Eintrag, kids(g) = Unterarten, alle vollständig */
export const tree = () => kin ||= (async () => {
  const d = (await (catalog ||= json('data/genres.json').then(x => x || (catalog = null, {})))), c = await marksFile(), kids = new Map(), size = g => c.g[g]?.length || 0; if (!Object.keys(d).length) { kin = null; return null; }
  Object.entries(d).forEach(([g, x]) => (x.p || []).forEach(p => { if (!kids.has(p)) kids.set(p, []); kids.get(p).push(g); }));
  kids.forEach(l => l.sort((a, b) => size(b) - size(a) || a.localeCompare(b)));
  const hollow = g => /^music of /.test(g) || ['popular', 'art', 'folk music by region'].includes(g), deep = new Map();
  const under = g => { if (!deep.has(g)) { const s = new Set(), go = x => (kids.get(x) || []).forEach(y => { if (y !== g && !s.has(y)) { s.add(y); go(y); } }); go(g); deep.set(g, s); } return deep.get(g); };
  /** Weg von der großen Richtung bis hierher, ohne g selbst */
  const path = g => { const l = [], seen = new Set([g]); for (let x = g; l.length < 5;) { const p = (d[x]?.p || []).filter(y => d[y] && !hollow(y) && !seen.has(y)).sort((a, b) => under(a).size - under(b).size)[0]; if (!p) break; seen.add(p); l.unshift(p); x = p; } return l; };
  return { d, of: g => d[g], kids: g => (kids.get(g) || []).filter(x => !hollow(x)), size, under: g => under(g).size, path, names: Object.keys(d).filter(g => !hollow(g)), albums: (g, n = 99) => (c.g[g] || []).slice(0, n).map(i => mark(c.a[i])) };
})();
let years;
/** Alle Alben des Katalogs aus einem Jahr, jedes mit seinen Genres */
export async function fromYear(y) {
  const c = await marksFile(); if (!c.a.length) return []; if (!years) { const g = c.a.map(() => []); Object.entries(c.g).forEach(([k, l]) => l.forEach(i => g[i].push(k))); years = new Map(); c.a.forEach((x, i) => { const l = years.get(x[2]) || years.set(x[2], []).get(x[2]); l.push([x, g[i]]); }); }
  return (years.get(y) || []).map(([x, g]) => ({ ...mark(x), g }));
}
/** Genres, die sich viele Alben teilen, also ähnlich klingen */
export async function similar(g, n = 10) {
  const c = await marksFile(), mine = new Set(c.g[g] || []); if (mine.size < 4) return [];
  return Object.entries(c.g).filter(([k]) => k !== g).map(([k, l]) => [k, l.filter(i => mine.has(i)).length / Math.sqrt(l.length)]).filter(x => x[1] > 0.15).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
}
/** Ein Titel aus jedem wichtigen Album, zum Reinhören. Ohne Anfrage bei Spotify. */
export const sample = async (g, n = 14) => fromAlbums(await landmarks(g), n);
/** Baut die Seite stückweise auf; onStep bekommt jeden Zwischenstand. */
export async function explore(raw, onStep, fresh) {
  await restore();
  const name = canon(raw), old = cache.get(name), best = await landmarks(name);
  if (old?.done && !fresh) {
    old.artists = players(best, old.artists); onStep({ ...old, best });
    if (old.t < Date.now() - 4 * WEEK) { old.t = Date.now(); explore(name, () => {}, true).catch(() => {}); } // für das nächste Mal auffrischen
    else if (!old.fresh) recent(name).then(l => { old.fresh = l; persist(); if (l.length) onStep({ ...old, best }); }).catch(() => {});
    return;
  }
  const p = { name, best, info: old?.info, artists: players(best, old?.artists), tracks: [], fresh: old?.fresh, busy: true, done: false, total: old?.total };
  cache.set(name, p); onStep(p);
  const step = o => { Object.assign(p, o, { total: cache.get(name)?.total }); cache.set(name, p); onStep(p); };
  const infoJob = p.info ? null : about(name).catch(() => ({})).then(info => step({ info }));
  const newJob = p.fresh && !(old?.t < Date.now() - WEEK) ? null : recent(name).then(l => step({ fresh: l })).catch(() => {});
  let error = '', until = 0;
  const put = l => { const have = new Set(p.tracks.map(t => t.uri)); step({ tracks: [...p.tracks, ...l.filter(t => !have.has(t.uri) && have.add(t.uri))].slice(0, 30) }); };
  const spJob = p.artists.length > 4 ? null : spotify(name, fresh).then(async s => {
    // Umgekehrt nutzen: Künstler aus der eigenen Mediathek bekommen dieses Subgenre
    const mine = new Set(lib.albums.map(a => a.artists[0]?.id)); await addSpotifyGenre(s.artists.filter(a => mine.has(a.id)).map(a => a.id), name);
    step({ artists: players(best, s.artists) }); put(mix(s.tracks));
  }).catch(e => { error = e.message; until = e.until || 0; });
  await Promise.all([spJob, listenbrainz(name, 20).catch(() => []).then(async l => { put(l); if (l.length < 10) put(await fromAlbums(best, 14 - l.length)); }).catch(() => {}), infoJob, newJob]);
  step({ busy: false, done: !error, error, until, t: Date.now() });
  if (!error) await persist();
}
