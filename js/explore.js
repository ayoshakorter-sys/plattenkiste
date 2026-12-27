// Genre-Seiten: Beschreibung und Verwandtes (Wikidata, Wikipedia), Künstler und Titel zum Hören (Spotify, ListenBrainz)
import { api } from './spotify.js';
import { lib, slimAlbum, slimTrack } from './library.js';
import { canon, variants, addSpotifyGenre } from './genres.js';
import { db, norm, sleep } from './util.js';

const cache = new Map(), WEEK = 7 * 864e5;
let ready, catalog;
const restore = () => ready ||= db.get('explore').then(l => (l || []).forEach(p => cache.set(p.name, { ...p, done: true, busy: false })));
const persist = () => db.set('explore', [...cache.values()].filter(p => p.done && p.artists).sort((a, b) => b.t - a.t).slice(0, 80).map(({ name, info, artists, tracks, total, t }) => ({ name, info, artists, tracks, total, t })));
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
async function spotify(name, fresh) {
  const artists = new Map(), tracks = new Map();
  for (const v of variants(name).slice(0, 3)) {
    const q = `genre:"${v}"`, get = (type, offset) => api('/search?' + new URLSearchParams({ q, type, limit: 10, offset }));
    const a0 = (await get('artist', 0)).artists, a1 = a0.total > 10 ? (await get('artist', 10)).artists.items : [];
    [...a0.items, ...a1].filter(Boolean).forEach(a => artists.set(a.id, { id: a.id, name: a.name, img: [...(a.images || [])].reverse().find(i => i.width >= 100)?.url || a.images?.[0]?.url || '' }));
    const max = fresh ? Math.min(20, Math.max(1, Math.floor((cache.get(name)?.total || 10) / 10))) : 1, o = fresh ? Math.floor(Math.random() * max) * 10 : 0;
    const t = (await get('track', o)).tracks, t2 = t.total > o + 10 ? (await get('track', o + 10)).tracks.items : [];
    [...t.items, ...t2].filter(x => x?.album).forEach(x => tracks.set(x.uri, track(x)));
    cache.set(name, { ...cache.get(name), total: Math.max(t.total, cache.get(name)?.total || 0) });
  }
  return { artists: [...artists.values()], tracks: [...tracks.values()] };
}
/** Titel, die Hörer mit dem Genre versehen haben, auf Spotify wiederfinden */
async function listenbrainz(name, n) {
  const ids = new Set();
  for (const v of variants(name).slice(0, 3)) { (await json('https://api.listenbrainz.org/1/lb-radio/tags?' + new URLSearchParams({ tag: v, pop_begin: 0, pop_end: 100, count: 40 })))?.forEach(x => ids.add(x.recording_mbid)); await sleep(700); }
  const pick = mix(ids).slice(0, n + 4); if (!pick.length) return [];
  const meta = await json('https://api.listenbrainz.org/1/metadata/recording/?' + new URLSearchParams({ recording_mbids: pick.join(), inc: 'artist' })), out = [];
  for (const m of Object.values(meta || {}).slice(0, n)) {
    const who = m.artist?.artists?.[0]?.name || m.artist?.name, what = m.recording?.name; if (!who || !what) continue;
    const r = await api('/search?' + new URLSearchParams({ q: `track:"${what.replace(/"/g, '')}" artist:"${who.replace(/"/g, '')}"`, type: 'track', limit: 3 }));
    const t = r.tracks.items.find(x => x && x.artists.some(a => norm(a.name) === norm(who))); if (t) out.push(track(t));
  }
  return out;
}
/** Baut die Seite stückweise auf; onStep bekommt jeden Zwischenstand. */
export async function explore(raw, onStep, fresh) {
  await restore();
  const name = canon(raw), old = cache.get(name);
  if (old?.done && !fresh) {
    onStep(old);
    if (old.t < Date.now() - WEEK) { old.t = Date.now(); explore(name, () => {}, true).catch(() => {}); } // für das nächste Mal auffrischen
    return;
  }
  const p = { name, info: old?.info, artists: old?.artists || [], tracks: [], busy: true, done: false, total: old?.total };
  cache.set(name, p); onStep(p);
  const step = o => { Object.assign(p, o, { total: cache.get(name)?.total }); cache.set(name, p); onStep(p); };
  const infoJob = p.info ? null : about(name).catch(() => ({})).then(info => step({ info }));
  let error = '';
  try {
    const s = await spotify(name, fresh);
    // Umgekehrt nutzen: Künstler aus der eigenen Mediathek bekommen dieses Subgenre
    const mine = new Set(lib.albums.map(a => a.artists[0]?.id)); await addSpotifyGenre(s.artists.filter(a => mine.has(a.id)).map(a => a.id), name);
    step({ artists: s.artists, tracks: mix(s.tracks).slice(0, 24) });
    const lb = await listenbrainz(name, p.tracks.length > 14 ? 5 : 12), have = new Set(p.tracks.map(t => t.uri));
    step({ tracks: [...p.tracks, ...lb.filter(t => !have.has(t.uri) && have.add(t.uri))] });
  } catch (e) { error = e.message; }
  await infoJob;
  step({ busy: false, done: !error, error, t: Date.now() });
  if (!error) await persist();
}
