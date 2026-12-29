// Genres zu den Konzerten: füllt in jedem Termin das Feld g (höchstens drei), passend zum Hauptnamen des Abends.
// Der Reihe nach: was das Haus selbst dazuschreibt, unser Katalog (data/k), MusicBrainz (CC0), Apple Music. Gemerkt wird in data/gigs-genres.json; was nur Apple beantwortet hat (dritter Wert 1), wird früher neu gefragt.
// Heißen mehrere Künstler gleich, entscheidet die Bekanntheit; steht der Name nirgends oben, bleibt das Feld leer.
import { readFile, writeFile } from 'node:fs/promises';
import { headliner } from '../js/acts.js';
import { canon } from '../js/genres.js';
import { KNOWN } from '../js/genrelist.js';
import { bare, shardOf } from '../js/shard.js';
const FILE = new URL('../data/gigs-genres.json', import.meta.url), UA = 'Plattenkiste/3.0 (private music library app)', sleep = ms => new Promise(r => setTimeout(r, ms)), today = () => Math.floor(Date.now() / 864e5);
const read = async (u, or) => JSON.parse(await readFile(u, 'utf8').catch(() => JSON.stringify(or)));
// Allerweltswörter stehen hinten, das Besondere sagt mehr
const BROAD = new Set(['electronic', 'rock', 'pop', 'dance', 'alternative', 'world', 'vocal', 'classical', 'indie', 'alternative rock', 'pop rock']), NOT = new Set(['ballet', 'futurism', 'ballad', 'worldwide', 'music', 'comedy', 'spoken word', 'christmas', 'holiday', 'children\'s', 'soundtrack', 'german pop', 'instrumental', 'live', 'remix']);
const ok = g => (KNOWN.has(g) || g === 'kompa') && !NOT.has(g), rank = l => [...l].map(([g, n]) => [g, BROAD.has(g) ? n * 0.5 : n]).sort((a, b) => b[1] - a[1]).map(x => x[0]).slice(0, 3);
// In einer Clubnacht ist das fast immer ein Namensvetter
const TAGS = new Set(['pop', 'rock', 'soft rock', 'pop rock', 'latin pop', 'new age', 'alternative pop', 'folk', 'country', 'singer-songwriter']);
/** Was im Titel in Klammern oder im Anriss steht: „Big Gainer (synth-punk)“. Einzelne Wörter wie „house“ oder „live“ täuschen zu leicht, im Fließtext zählen nur zusammengesetzte. */
const LONG = [...KNOWN].filter(g => g.length > 4).sort((a, b) => b.length - a.length);
export function fromText(g) {
  const out = [], look = (s, all) => { let t = ' ' + s.toLowerCase().replace(/[^\p{L}\p{N}&]+/gu, ' ') + ' '; for (const k of LONG) { const w = ' ' + k.replace(/[^\p{L}\p{N}&]+/gu, ' ') + ' '; if ((all || /[ -]/.test(k)) && t.includes(w)) { out.push(canon(k)); t = t.replace(w, ' · '); } } };
  for (const m of (g.n + ' ' + (g.x || '')).matchAll(/\((?!(?:von|ex|of|from|aus|feat|mit|with|members?)\b)([^)]{4,60})\)/gi)) look(m[1], true); if (g.t) look(g.t, false);
  return [...new Set(out)].filter(ok).slice(0, 3);
}
const shards = new Map();
async function fromCatalog(k) {
  const s = shardOf(k); if (!shards.has(s)) shards.set(s, await read(new URL(`../data/k/${s}.json`, import.meta.url), {})); const n = new Map();
  for (const r of shards.get(s)[k]?.[1] || []) for (const t of new Set((r[5] || []).map(canon))) if (ok(t)) n.set(t, (n.get(t) || 0) + 1); return rank(n);
}
/** Zehn Namen in einer Anfrage. Ergebnis je Name: Genres, [] = gibt es, aber ohne Genre, null = unbekannt oder nicht eindeutig */
async function fromMb(names) {
  let r; for (let i = 0; i < 14; i++) { await sleep(Math.min(6000, 1200 * (i + 1))); r = await fetch('https://musicbrainz.org/ws/2/artist?' + new URLSearchParams({ query: `artist:(${names.map(n => `"${n.replace(/["\\]/g, ' ')}"`).join(' OR ')})`, fmt: 'json', limit: 100 }), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }).catch(() => null); if (r?.ok) break; }
  if (!r?.ok) throw Error('MusicBrainz antwortet nicht'); const l = (await r.json()).artists || [], out = new Map();
  for (const n of names) {
    const c = l.filter(a => bare(a.name) === bare(n)).map(a => { const m = new Map(); (a.tags || []).forEach(t => { const g = canon(t.name); if (ok(g) && t.count > 0) m.set(g, (m.get(g) || 0) + t.count); }); return { m, n: [...m.values()].reduce((x, y) => x + y, 0) }; }).sort((a, b) => b.n - a.n);
    out.set(n, !c.length ? null : c.length === 1 || (c[0].n >= 4 && c[0].n >= 4 * c[1].n) ? rank(c[0].m) : 'mehrere');
  }
  return out;
}
const APPLE = { Alternative: 'alternative rock', 'Singer/Songwriter': 'singer-songwriter' };
async function fromApple(n) {
  await sleep(3200); const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term: n, entity: 'musicArtist', limit: 8, country: 'DE', lang: 'en_us' }), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error('Apple ' + r.status);
  const all = (await r.json()).results, x = all[0], raw = x?.primaryGenreName || '', g = APPLE[raw] || canon(raw.split('/')[0]); return x && bare(x.artistName) === bare(n) && ok(g) ? [g] : []; // Apple ordnet nach Bekanntheit: nur wenn der gesuchte Name ganz oben steht
}
const heads = g => g.c ? g.a.slice(0, 3) : [headliner(g)]; // Clubnacht: der erste aus dem Line-up, von dem man ein Genre kennt
const keep = memo => writeFile(FILE, '{\n' + Object.keys(memo).sort().map(k => JSON.stringify(k) + ':' + JSON.stringify(memo[k])).join(',\n') + '\n}\n');
/** max: so viele neue Namen auf einmal, damit der tägliche Lauf kurz bleibt; der Rest folgt beim nächsten Mal */
export async function addGenres(list, max = +(process.env.GENRES ?? 240)) {
  const memo = await read(FILE, {}), names = new Map(), now = today(), fresh = e => e && now - e[1] < (!e[0].length ? (e[2] ? 4 : 21) : e[2] ? 45 : 180);
  for (const g of list) { delete g.g; if (g.f) continue; const t = fromText(g); if (t.length) g.g = t; else for (const n of heads(g)) if (bare(n).length > 1) names.set(bare(n), n); }
  const todo = []; for (const [k, n] of names) if (!fresh(memo[k])) { const c = await fromCatalog(k); if (c.length) memo[k] = [c, now]; else todo.push(n); }
  todo.sort((a, b) => !!memo[bare(a)] - !!memo[bare(b)]); // nie gefragte Namen zuerst
  const part = todo.slice(0, max), left = [], ohneMb = new Set(); let mb = 0, ap = 0;
  let bad = 0; const weiter = l => { for (const n of l) ohneMb.add(n); left.push(...l); return []; }; // antwortet MusicBrainz nicht, geht es für alle übrigen mit Apple weiter
  for (let i = 0; i < part.length; i += 10) for (const [n, l] of bad > 2 ? weiter(part.slice(i, i + 10)) : await fromMb(part.slice(i, i + 10)).catch(e => { bad++; console.log(e.message); return weiter(part.slice(i, i + 10)); })) if (l?.length && l !== 'mehrere') { memo[bare(n)] = [l, now]; mb++; } else left.push(n);
  // Ohne MusicBrainz ist „nichts gefunden“ nur vorläufig und bekommt auch die 1
  let off = 0, done = 0; // einzelne Aussetzer sind normal, nach fünf hintereinander ist Schluss für heute
  for (const n of left) { const l = await fromApple(n).catch(e => { console.log(n, e.message); return null; }); if (!l) { if (++off > 4) break; continue; } off = 0; memo[bare(n)] = l.length || ohneMb.has(n) ? [l, now, 1] : [l, now]; if (l.length) ap++; if (++done % 40 === 0) await keep(memo); }
  let n = 0; for (const g of list) { if (g.f) continue; const gut = x => x?.filter(t => ok(t) && !(g.c && TAGS.has(t))), l = g.g || heads(g).map(n => gut(memo[bare(n)]?.[0])).find(x => x?.length); if (l?.length) { g.g = l; n++; } }
  for (const k of Object.keys(memo)) if (!names.has(k) && now - memo[k][1] > 60) delete memo[k];
  await keep(memo);
  console.log(`Genres: ${n} von ${list.length} Terminen, neu gefragt ${part.length} (MusicBrainz ${mb}, Apple ${ap}), noch offen ${todo.length - part.length}`); return list;
}
// Einzeln aufgerufen: node tools/gig-genres.mjs [Anzahl] ergänzt die vorhandene data/gigs.json
if (process.argv[1]?.endsWith('gig-genres.mjs')) { const F = new URL('../data/gigs.json', import.meta.url), l = await read(F, []); await addGenres(l, +(process.argv[2] ?? 240)); await writeFile(F, JSON.stringify(l)); }
