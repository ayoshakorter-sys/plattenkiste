// Baut data/k/*.json: Titellisten, Genres und Spotify-Nummern der meistgehörten Alben, damit Stöbern keine Spotify-Anfragen braucht.
// Aufruf: erst tools/build-albums.mjs (legt rg.json und spot.json an), dann node tools/build-catalog.mjs [Zahl der Alben]
// Quellen: MusicBrainz und ListenBrainz (CC0). Bricht der Lauf ab, geht er beim nächsten Mal dort weiter.
import { writeFile, readFile, mkdir, appendFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { canon, allGenres } from '../js/genres.js';
import { bare, shardOf } from '../js/shard.js';
const MAX = +process.argv[2] || 70000, UA = 'Plattenkiste/1.9 (private music library app)', DIR = tmpdir() + '/plattenkiste-build/', sleep = ms => new Promise(r => setTimeout(r, ms));
const read = async n => JSON.parse(await readFile(DIR + n, 'utf8')), lines = async n => (await readFile(DIR + n, 'utf8').catch(() => '')).split('\n').filter(Boolean).map(l => JSON.parse(l));
const cut = (l, n) => { const o = []; for (let i = 0; i < l.length; i += n) o.push(l.slice(i, i + n)); return o; };
async function ask(url, body) {
  for (let i = 0; i < 8; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(90000), ...(body && { method: 'POST', body: JSON.stringify(body) }) }).catch(() => null);
    if (r?.ok) { const j = await r.json().catch(() => null); if (j) { if (+r.headers.get('x-ratelimit-remaining') === 0) await sleep(1000 * (+r.headers.get('x-ratelimit-reset-in') || 1)); return j; } }
    await sleep(1000 * (+r?.headers.get('x-ratelimit-reset-in') || 2 * (i + 1)));
  }
  return null; // dieses Paket fehlt dann, beim nächsten Lauf wird es nachgeholt
}
async function run(name, parts, n, f) { let i = 0; const t = Date.now(); await Promise.all(Array.from({ length: n }, async () => { for (let p; (p = parts.shift());) { await f(p); if (++i % 100 === 0) console.log(name, i, 'noch', parts.length, Math.round((Date.now() - t) / 1000) + ' s'); } })); }

const all = await read('rg.json'), sp = new Map(await read('spot.json')), byId = new Map(all.map(x => [x[0], x]));
const pop = new Map((await lines('popall.jsonl')).flat());
await run('Hörer', cut(all.map(x => x[0]).filter(id => !pop.has(id)), 500), 3, async c => {
  const r = await ask('https://api.listenbrainz.org/1/popularity/release-group', { release_group_mbids: c }); if (!r) return;
  const m = new Map(r.map(x => [x.release_group_mbid, x.total_user_count || 0])), l = c.map(id => [id, m.get(id) || 0]); l.forEach(([k, v]) => pop.set(k, v)); await appendFile(DIR + 'popall.jsonl', JSON.stringify(l) + '\n');
});
const must = new Set(JSON.parse(await readFile(new URL('../data/albums.json', import.meta.url), 'utf8')).a.map(x => { const h = Buffer.from(x[4], 'base64url').toString('hex'); return h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'); }));
const pick = [...must, ...[...pop].filter(([k]) => !must.has(k)).sort((a, b) => b[1] - a[1]).map(x => x[0])].slice(0, MAX);
console.log('Alben:', pick.length, 'wenigste Hörer:', pop.get(pick.at(-1)));

const meta = new Map((await lines('meta.jsonl')).map(x => [x[0], x]));
await run('Titellisten', cut(pick.filter(id => !meta.has(id)), 50), 3, async c => {
  const r = await ask('https://api.listenbrainz.org/1/metadata/release_group/?' + new URLSearchParams({ release_group_mbids: c.join(), inc: 'artist release recording' })); if (!r) return;
  const l = Object.entries(r).map(([id, v]) => [id, v.artist?.artists?.[0]?.name || '', v.artist?.name || '', v.release_group?.date || v.release?.date || '', v.release_group?.type || v.release?.type || '',
    (v.recording?.mediums || []).map(m => m.tracks.map(t => { const a = (t.artists || []).map(y => y.artist_credit_name + (y.join_phrase || '')).join(''); return [t.name, t.length || 0, t.recording_mbid, a === v.artist?.name ? 0 : a]; }))]);
  l.forEach(x => meta.set(x[0], x)); if (l.length) await appendFile(DIR + 'meta.jsonl', l.map(x => JSON.stringify(x)).join('\n') + '\n');
});
const spot = new Map((await lines('spottracks.jsonl')).flat());
await run('Spotify-Nummern', cut([...new Set(pick.flatMap(id => (meta.get(id)?.[5] || []).flat().map(t => t[2])))].filter(id => id && !spot.has(id)), 500), 3, async c => {
  const r = await ask('https://labs.api.listenbrainz.org/spotify-id-from-mbid/json', c.map(id => ({ recording_mbid: id }))); if (!r) return;
  const m = new Map(r.map(x => [x.recording_mbid, x.spotify_track_ids?.[0] || ''])), l = c.map(id => [id, m.get(id) || '']); l.forEach(([k, v]) => spot.set(k, v)); await appendFile(DIR + 'spottracks.jsonl', JSON.stringify(l) + '\n');
});

// Spotify-Nummern der Künstler (Wikidata), damit Künstlerseiten ohne Suche gehen
const who = new Map(await read('artistspot.json')), known = new Set(allGenres()), out = {}; let n = 0, tracks = 0, linked = 0;
const short = id => Buffer.from(id.replace(/-/g, ''), 'hex').toString('base64url');
for (const id of pick) {
  const m = meta.get(id), x = byId.get(id), l = (m?.[5] || []).flat(); if (!l.length || !x) continue;
  const name = m[1] || x[2], key = bare(name), g = new Map(); if (!key) continue;
  x[4].forEach(([t, c]) => { const k = canon(t); if (known.has(k)) g.set(k, Math.max(g.get(k) || 0, c)); });
  // [Titel, Datum, Art, MusicBrainz-Nummer, Spotify-Album, Genres, Künstlerzeile falls abweichend, Titel je CD, [Name, Sekunden, Spotify-Titel, Künstler]]
  const rec = [x[1], m[3] || String(x[3] || ''), (m[4] || 'Album').toLowerCase(), short(id), sp.get(id) || 0, [...g].sort((a, b) => b[1] - a[1]).slice(0, 6).map(y => y[0]), m[2] && m[2] !== name ? m[2] : 0, m[5].length > 1 ? m[5].map(d => d.length) : 0,
    l.map(t => { const s = spot.get(t[2]) || 0; tracks++; if (s) linked++; const r = [t[0], Math.round(t[1] / 1000), s, t[3]]; while (r.length > 2 && !r.at(-1)) r.pop(); return r; })];
  const s = out[shardOf(key)] ||= {}; (s[key] ||= [name, [], who.get(x[6]) || 0])[1].push(rec); n++;
}
const dir = new URL('../data/k/', import.meta.url); await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
let size = 0, big = 0; for (const [k, v] of Object.entries(out)) { const t = JSON.stringify(v); size += t.length; big = Math.max(big, t.length); await writeFile(new URL(k + '.json', dir), t); }
console.log('Fertig:', n, 'Alben,', tracks, 'Titel,', Math.round(100 * linked / tracks) + ' % mit Spotify-Nummer,', Object.keys(out).length, 'Dateien,', Math.round(size / 1e6), 'MB, größte', Math.round(big / 1e3), 'KB');
