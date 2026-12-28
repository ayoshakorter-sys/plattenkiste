// Baut data/w/*.json: die wichtigsten Alben aller Künstler mit großer Diskografie aus dem eigenen Katalog (data/k).
// Quellen: MusicBrainz (Bewertungen) und ListenBrainz (Hörerzahlen), beide CC0. Aufruf: node tools/build-wichtig.mjs [Zahl der Künstler]
// MusicBrainz erlaubt eine Anfrage pro Sekunde, und ihre Suche ist oft überlastet: alle Künstler dauern bis zu sechs Stunden.
// Deshalb hört ein Lauf nach MINUTEN auf und speichert. Der nächste holt zuerst, was fehlt, danach frischt er Älteres auf.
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
const out = {}, END = Date.now() + (+process.env.MINUTEN || 150) * 6e4; let n = 0, miss = 0;
for (const c of '0123456789abcdef') Object.assign(out, JSON.parse(await readFile(`${OUT}/${c}.json`, 'utf8').catch(() => '{}')));
const open = who.filter(x => x.id && !out[x.k]), known = who.filter(x => x.id && out[x.k]), turn = known.length ? Math.floor(Date.now() / 6048e5) * 700 % known.length : 0; console.log('schon da', known.length, 'offen', open.length);
for (const x of [...open, ...known.slice(turn), ...known.slice(0, turn)]) {
  if (Date.now() > END) { console.log('Zeit um, der Rest folgt beim nächsten Lauf'); break; }
  const pop = json(POP + x.id, 3), all = []; let ok = true;
  for (let off = 0; off < 300; off += 100) { const t = Date.now(), d = await json('https://musicbrainz.org/ws/2/' + askMB(x.id, off) + '&fmt=json'); await sleep(Math.max(0, 1050 - (Date.now() - t))); if (!d) { ok = false; break; } all.push(...d['release-groups']); if (all.length >= d['release-group-count'] || !d['release-groups'].length) break; }
  const p = await pop; if (!ok) { miss++; continue; }
  const { top } = rank(all, new Map((p || []).map(y => [y.release_group_mbid, y.total_user_count || 0]))); if (top.length) out[x.k] = top.map(([id, y, t]) => [short(id), y, t]);
  if (++n % 100 === 0) console.log(n, 'fertig,', miss, 'ohne Antwort');
}
await mkdir(OUT, { recursive: true }); const files = Object.fromEntries([...'0123456789abcdef'].map(c => [c, {}])); for (const [k, v] of Object.entries(out).sort((a, b) => a[0] < b[0] ? -1 : 1)) files[numShard(k).at(-1)][k] = v;
if (Object.keys(out).length < 200 && !process.env.OUT) throw Error('Zu wenig gefunden, nichts geschrieben');
for (const [c, v] of Object.entries(files)) await writeFile(`${OUT}/${c}.json`, JSON.stringify(v)); console.log('Fertig:', Object.keys(out).length, 'Künstler,', miss, 'ohne Antwort');
