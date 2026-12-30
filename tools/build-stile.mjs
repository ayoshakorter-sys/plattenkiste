// Baut data/g/*.json: Künstler → Stile, aus dem freien Gesamtdatensatz von Discogs (CC0, data.discogs.com, „masters“, rund 600 MB).
// Aufruf: node tools/build-stile.mjs [20261201] – einmal im Halbjahr genügt. Geladen wird im Durchlauf, auf der Platte bleibt nichts liegen.
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { shardOf, who } from '../js/shard.js';
import { NAMED } from './lib.mjs';
const tag = process.argv[2] || new Date().toISOString().slice(0, 8).replace(/-/g, '') + '01', DIR = new URL('../data/g/', import.meta.url), PROBE = +process.env.PROBE || 0;
const r = await fetch(`https://data.discogs.com/?download=data%2F${tag.slice(0, 4)}%2Fdiscogs_${tag}_masters.xml.gz`, { headers: { 'User-Agent': 'Plattenkiste/3.0 (private music library app)' } }); if (!r.ok) throw Error('Discogs: ' + r.status);
/** Eigene Kopie: ein Ausschnitt hielte sonst den ganzen gelesenen Block im Speicher */
const frei = s => Buffer.from(s).toString();
const klar = s => s.replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&(\w+);/g, (m, n) => NAMED[n] ?? m), GROB = { 'Folk, World, & Country': 'Folk', 'Funk / Soul': 'Soul' };
/** Discogs-Nummer → { n: Name, z: Platten, s: Stil → Anzahl } */
const by = new Map(), STILE = [], nr = new Map(), stil = s => { let i = nr.get(s); if (i === undefined) { s = frei(s); nr.set(s, i = STILE.length); STILE.push(s); } return i; }; let rest = '', n = 0; const start = Date.now();
const satz = x => {
  n++; const l = [...x.matchAll(/<style>([^<]+)<\/style>/g)].map(m => klar(m[1])), g = l.length ? l : [...x.matchAll(/<genre>([^<]+)<\/genre>/g)].map(m => klar(m[1])).map(y => GROB[y] || y).filter(y => !/[/,&]/.test(y)); if (!g.length) return;
  const kopf = x.slice(0, x.indexOf('</artists>')); for (const m of kopf.matchAll(/<artist><id>(\d+)<\/id><name>([^<]*)<\/name>/g)) { if (m[1] === '194' || m[1] === '355') continue; const id = +m[1]; let a = by.get(id); if (!a) by.set(id, a = { n: frei(klar(m[2])), z: 0, s: [] }); a.z++; for (const y of g) { const i = stil(y), k = a.s.findIndex((_, j) => j % 2 === 0 && a.s[j] === i); if (k < 0) a.s.push(i, 1 / Math.sqrt(g.length)); else a.s[k + 1] += 1 / Math.sqrt(g.length); } }
};
const dec = new TextDecoder();
for await (const c of Readable.fromWeb(r.body).pipe(createGunzip())) {
  rest += dec.decode(c, { stream: true }); let i, p = 0; while ((i = rest.indexOf('</master>', p)) >= 0) { satz(rest.slice(p, i)); p = i + 9; } rest = rest.slice(p); if (PROBE && n > PROBE) break; if (n % 250000 < 20 && n > 1000) process.stdout.write(`${Math.round(n / 1000)}k ${Math.round((Date.now() - start) / 1000)}s · `);
}
// Gleicher Name, verschiedene Leute („Nena (2)“): nur wenn einer klar überwiegt, sonst als unsicher markiert
const names = new Map(); for (const a of by.values()) { const k = who(a.n); if (k.length > 1) names.has(k) ? names.get(k).push(a) : names.set(k, [a]); }
const files = new Map();
for (const [k, l] of names) {
  l.sort((a, b) => b.z - a.z); const sum = l.reduce((x, a) => x + a.z, 0), a = l[0], sicher = a.z >= sum * .75, t = a.s.flatMap((x, i) => i % 2 ? [] : [[x, a.s[i + 1]]]).sort((x, y) => y[1] - x[1]), max = t[0][1], top = t.filter(x => x[1] >= max * .22).slice(0, 6).map(x => x[0].toString(36)).join();
  const f = shardOf(k); if (!files.has(f)) files.set(f, {}); files.get(f)[k] = (sicher ? '' : '?') + top;
}
console.log(`\n${n} Platten, ${names.size} Künstler, ${STILE.length} Stile`); if (n < 1e6 && !PROBE) throw Error('Datensatz unvollständig, alte Dateien bleiben');
await rm(DIR, { recursive: true, force: true }); await mkdir(DIR, { recursive: true });
await writeFile(new URL('stile.json', DIR), JSON.stringify(STILE)); for (const [f, o] of files) await writeFile(new URL(f + '.json', DIR), JSON.stringify(o));
