// Baut data/albums.json: wichtige Alben je Genre.
// Aufruf: curl -sL https://data.metabrainz.org/pub/musicbrainz/data/json-dumps/<Stand>/release-group.tar.xz | tar -xJOf - mbdump/release-group | node tools/build-albums.mjs
// Ob ein Album zum Genre gehört, sagen die Genre-Stimmen bei MusicBrainz. Wie wichtig es ist, ergibt sich aus Stimmen, Bewertungen,
// Hörern (ListenBrainz) und Wikipedia-Artikeln (Wikidata). Alle Quellen sind frei nutzbar. Zwischenstände liegen im temporären Ordner.
import { writeFile, readFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import readline from 'node:readline';
import { canon, allGenres } from '../js/genres.js';
const UA = 'Plattenkiste/1.8 (private music library app)', sleep = ms => new Promise(r => setTimeout(r, ms));
const DIR = tmpdir() + '/plattenkiste-build/'; await mkdir(DIR, { recursive: true });
const cached = async (name, f) => { try { return JSON.parse(await readFile(DIR + name, 'utf8')); } catch { const v = await f(); await writeFile(DIR + name, JSON.stringify(v)); return v; } };

const all = await cached('rg.json', async () => {
  const out = []; // [Nummer, Titel, Künstler, Jahr, Genre-Stimmen, Bewertungen, Künstler-Nummer]
  for await (const l of readline.createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    if (l.includes('"tags":[]')) continue;
    const x = JSON.parse(l), tags = (x.tags || []).filter(t => t.count > 0).map(t => [t.name, t.count]);
    if (!tags.length || !['Album', 'EP'].includes(x['primary-type']) || (x['secondary-types'] || []).some(t => ['Compilation', 'Audiobook', 'Spokenword', 'Interview', 'Audio drama', 'DJ-mix'].includes(t))) continue;
    out.push([x.id, x.title, (x['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join(''), +(x['first-release-date'] || '').slice(0, 4) || 0, tags, x.rating?.['votes-count'] || 0, x['artist-credit']?.[0]?.artist?.id]);
  }
  return out;
});
async function sparql(q) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ query: q }), signal: AbortSignal.timeout(90000) }).catch(() => null);
    if (r?.ok) try { return (await r.json()).results.bindings; } catch { /* abgebrochen */ }
    await sleep(+(r?.headers.get('retry-after') || 0) * 1000 || 4000 * (i + 1));
  }
  throw new Error('Wikidata antwortet nicht');
}
const [links, spot, artistSpot] = await Promise.all([
  cached('links.json', async () => (await sparql('SELECT ?r ?n WHERE { ?al wdt:P436 ?r ; wikibase:sitelinks ?n FILTER(?n > 3) }')).map(x => [x.r.value, +x.n.value])),
  cached('spot.json', async () => (await sparql('SELECT ?r ?s WHERE { ?al wdt:P436 ?r ; wdt:P2205 ?s }')).map(x => [x.r.value, x.s.value])),
  cached('artistspot.json', async () => (await sparql('SELECT ?r ?s WHERE { ?a wdt:P434 ?r ; wdt:P1902 ?s }')).map(x => [x.r.value, x.s.value])),
]);
const wiki = new Map(links), sp = new Map(spot), artist = new Map(artistSpot), known = new Set(allGenres()), by = new Map();
console.log('Alben mit Stimmen:', all.length, 'Wikipedia:', wiki.size, 'Spotify:', sp.size);
for (const x of all) {
  const m = new Map(); x[4].forEach(([t, c]) => { const g = canon(t); m.set(g, Math.max(m.get(g) || 0, c)); });
  const max = Math.max(...m.values());
  // Nur Alben, bei denen das Genre zu den stärksten Stimmen gehört
  m.forEach((c, g) => { if (known.has(g) && c >= max * 0.5) { const l = by.get(g) || []; l.push({ x, c, r: c / max / Math.pow([...m.values()].filter(v => v >= max * 0.5).length, 0.25) }); by.set(g, l); } });
}
// In gut gepflegten Genres reicht eine einzelne Stimme nicht
by.forEach((l, g) => { const two = l.filter(y => y.c > 1); if (two.length > 60) by.set(g, two); });
const note = y => Math.log(1 + y.c) + 0.5 * Math.log(1 + y.x[5]) + 0.7 * Math.log(1 + (wiki.get(y.x[0]) || 0));
by.forEach((l, g) => by.set(g, l.sort((a, b) => b.r * note(b) - a.r * note(a)).slice(0, 250)));
const need = [...new Set([...by.values()].flat().map(y => y.x[0]))]; console.log('Genres:', by.size, 'Kandidaten:', need.length);
const pop = new Map(await cached('pop.json', async () => {
  const out = [], q = []; for (let i = 0; i < need.length; i += 500) q.push(need.slice(i, i + 500));
  await Promise.all([1, 2, 3, 4].map(async () => { for (let c; (c = q.shift());) for (let i = 0; i < 6; i++) {
    const r = await fetch('https://api.listenbrainz.org/1/popularity/release-group', { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA }, body: JSON.stringify({ release_group_mbids: c }) }).catch(() => null);
    if (r?.ok) { (await r.json()).forEach(x => x.total_user_count && out.push([x.release_group_mbid, x.total_user_count])); break; } await sleep(2000 * (i + 1));
  } })); return out;
}));
const a = [], idx = new Map(), g = {};
const short = id => Buffer.from(id.replace(/-/g, ''), 'hex').toString('base64url'); // Nummern kürzer speichern
const put = x => { if (!idx.has(x[0])) { idx.set(x[0], a.length); a.push([x[1], x[2], x[3], sp.get(x[0]) || '', short(x[0]), ...(artist.has(x[6]) ? [artist.get(x[6])] : [])]); } return idx.get(x[0]); };
for (const [name, l] of [...by].sort()) {
  const s = l.map(y => ({ x: y.x, v: y.r * Math.pow(y.c / (y.c + 2), 0.8) * (1 + note(y)) * Math.log(6 + (pop.get(y.x[0]) || 0)) })).sort((p, q) => q.v - p.v), n = new Map(), top = [], rest = [];
  // Höchstens ein Album je Künstler ganz vorn, danach zwei weitere
  for (const { x } of s) { const c = n.get(x[6]) || 0; if (top.length < 12 && !c) { top.push(x); n.set(x[6], 1); } else if (c < 3) { rest.push(x); n.set(x[6], c + 1); } }
  const era = (lo, hi) => rest.filter(x => x[3] >= lo && x[3] < hi).slice(0, 12);
  const pick = [...top, ...era(1, 1990), ...era(1990, 2010), ...era(2010, 9999)]; if (pick.length > 2) g[name] = pick.map(put);
}
await writeFile(new URL('../data/albums.json', import.meta.url), JSON.stringify({ a, g }));
console.log('Fertig:', a.length, 'Alben,', Object.keys(g).length, 'Genres, mit Spotify-Nummer:', a.filter(x => x[3]).length);
for (const n of ['jazz', 'kompa', 'afrobeat', 'dub techno', 'soul', 'reggae', 'disco', 'highlife', 'trip hop', 'krautrock', 'hip hop', 'ambient', 'zouk', 'house', 'techno', 'rock', 'singeli', 'amapiano', 'cumbia', 'drum and bass']) console.log('\n' + n, '→', (g[n] || []).slice(0, 12).map(i => `${a[i][0]} (${a[i][1]} ${a[i][2]})`).join('; '));
