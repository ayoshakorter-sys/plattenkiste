// Baut data/w/*.json: die wichtigsten Alben aller Künstler mit großer Diskografie aus dem eigenen Katalog (data/k).
// Quellen: MusicBrainz (Bewertungen) und ListenBrainz (Hörerzahlen), beide CC0. Aufruf: node tools/build-wichtig.mjs [Zahl der Künstler]
// MusicBrainz erlaubt eine Anfrage pro Sekunde, der ganze Lauf dauert deshalb etwa eine Stunde.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { bare, numShard } from '../js/shard.js';
import { askMB, POP, rank } from '../js/rank.js';
const MAX = +process.argv[2] || 1e9, ROOT = new URL('../data/', import.meta.url).pathname, OUT = process.env.OUT || ROOT + 'w', UA = 'Plattenkiste/2.2 (private music library app)', sleep = ms => new Promise(r => setTimeout(r, ms));
const long = s => Buffer.from(s, 'base64url').toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'), short = s => Buffer.from(s.replace(/-/g, ''), 'hex').toString('base64url');
const json = async (u, n = 6) => { for (let i = 0; i < n; i++) { const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) }).catch(() => null); if (r?.ok) { const j = await r.json().catch(() => null); if (j) return j; } await sleep(1500 * (i + 1)); } return null; };
const who = []; for (const f of await readdir(ROOT + 'k')) for (const [k, e] of Object.entries(JSON.parse(await readFile(ROOT + 'k/' + f, 'utf8')))) { const l = e[1].filter(a => !/^(single|ep|compilation)$/i.test(a[2] || '')); if (l.length > 5 && k !== 'various artists') who.push({ k, name: e[0], n: l.length, rg: l.slice(0, 3).map(a => long(a[3])) }); }
who.sort((a, b) => b.n - a.n).splice(MAX); console.log('Künstler', who.length);
// Künstlernummern über ihre Alben, viele auf einmal
for (let i = 0; i < who.length; i += 16) { const part = who.slice(i, i + 16), r = await json('https://api.listenbrainz.org/1/metadata/release_group/?' + new URLSearchParams({ release_group_mbids: part.flatMap(x => x.rg).join(), inc: 'artist' })) || {}; part.forEach(x => { x.id = x.rg.flatMap(g => r[g]?.artist?.artists || []).find(a => bare(a.name) === x.k)?.artist_mbid; }); }
console.log('mit Nummer', who.filter(x => x.id).length);
const out = {}; let n = 0, miss = 0;
for (const x of who.filter(x => x.id)) {
  const pop = json(POP + x.id, 3), all = []; let ok = true;
  for (let off = 0; off < 300; off += 100) { const t = Date.now(), d = await json('https://musicbrainz.org/ws/2/' + askMB(x.id, off) + '&fmt=json'); await sleep(Math.max(0, 1050 - (Date.now() - t))); if (!d) { ok = false; break; } all.push(...d['release-groups']); if (all.length >= d['release-group-count'] || !d['release-groups'].length) break; }
  const p = await pop; if (!ok) { miss++; continue; }
  const { top } = rank(all, new Map((p || []).map(y => [y.release_group_mbid, y.total_user_count || 0]))); if (top.length) out[x.k] = top.map(([id, y, t]) => [short(id), y, t]);
  if (++n % 100 === 0) console.log(n, 'fertig,', miss, 'ohne Antwort');
}
await mkdir(OUT, { recursive: true }); const files = Object.fromEntries([...'0123456789abcdef'].map(c => [c, {}])); for (const [k, v] of Object.entries(out)) files[numShard(k).at(-1)][k] = v;
if (Object.keys(out).length < 500 && !process.env.OUT) throw Error('Zu wenig gefunden, nichts geschrieben');
for (const [c, v] of Object.entries(files)) await writeFile(`${OUT}/${c}.json`, JSON.stringify(v)); console.log('Fertig:', Object.keys(out).length, 'Künstler,', miss, 'ohne Antwort');
