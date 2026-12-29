// Label-Logos: 1. verkleinerte Fassungen von Wikimedia Commons nach data/logo (Wikimedia sperrt, sobald eine Seite viele Logos auf einmal lädt),
// 2. für Labels ohne Logo das Lesezeichen-Zeichen ihrer Website (nur die Adresse, Feld 12 in data/l; '0' = nichts Passendes gefunden).
// Aufruf: node tools/build-logos.mjs [Höchstzahl Dateien] [Höchstzahl Websites]. Holt nur, was fehlt.
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { labelKey, logoFile } from '../js/shard.js';
import { setMaxListeners } from 'node:events';
import { siteLogo } from './lib.mjs';
setMaxListeners(0);
const [MAX, SITES] = [+(process.argv[2] ?? 4000), +(process.argv[3] ?? 8000)], at = p => new URL('../data/' + p, import.meta.url), sleep = ms => new Promise(r => setTimeout(r, ms)), UA = 'LabelLogoFetcher/1.0 (small non-commercial music library app)';
await mkdir(at('logo/'), { recursive: true });
const have = new Set(await readdir(at('logo/'))), shards = new Map(await Promise.all((await readdir(at('l/'))).map(async f => [f, JSON.parse(await readFile(at('l/' + f), 'utf8'))]))), all = [...shards.values()].flatMap(Object.values);
const want = [...new Set(all.map(e => e[2]).filter(s => s && logoFile(s) && !have.has(logoFile(s))))].slice(0, MAX);
let ok = 0, bad = 0, wait = 700;
async function file(s) {
  const n = s.split('/').pop(), base = 'https://upload.wikimedia.org/wikipedia/commons/';
  for (const u of [`${base}thumb/${s}/250px-${n}${/\.svg$/i.test(n) ? '.png' : ''}`, /\.svg$/i.test(n) ? '' : base + s]) for (let i = 0; u && i < 6; i++) {
    await sleep(wait); const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (r?.ok) { const b = Buffer.from(await r.arrayBuffer()); if (b.length > 3e5 || !/^image\//.test(r.headers.get('content-type') || '')) break; return b; }
    if (r && r.status !== 429 && r.status < 500) break; // zu klein für eine Verkleinerung oder gelöscht
    wait = Math.min(3000, wait + 150); await sleep(Math.min(120, +r?.headers.get('retry-after') || 10 * (i + 1)) * 1000);
  }
}
const ende = Date.now() + 100 * 60000;
for (const s of want) { if (Date.now() > ende) break; const b = await file(s); if (b) { await writeFile(at('logo/' + logoFile(s)), b); ok++; } else bad++; if ((ok + bad) % 200 === 0) console.log(`Commons ${ok + bad}/${want.length}, ohne ${bad}, Pause ${wait} ms`); }
console.log('Commons: neu', ok, 'ohne', bad);

const open = all.filter(e => !e[2] && e[6] && !e[12]).slice(0, SITES), seen = new Map(all.filter(e => e[12]?.length > 1).map(e => [e[12], e])); let i = 0, hit = 0, done = 0;
await Promise.all([...Array(24)].map(async () => { for (let e; (e = open[i++]);) {
  const u = await Promise.race([siteLogo(e[6], labelKey(e[0])).catch(() => ''), sleep(40000).then(() => '')]), same = u && seen.get(u); while (e.length < 12) e.push('');
  if (same && labelKey(same[0]) !== labelKey(e[0])) { if (same[12] === u) { same[12] = '0'; hit--; } e[12] = '0'; } // dasselbe Bild bei mehreren Labels: Zeichen des Konzerns oder des Baukastens
  else { e[12] = u || '0'; if (u) { seen.set(u, e); hit++; } }
  if (++done % 500 === 0) console.log(`Websites ${done}/${open.length}, Treffer ${hit}`);
} }));
console.log('Websites:', open.length, 'Treffer', hit);
await Promise.all([...shards].map(([f, o]) => writeFile(at('l/' + f), JSON.stringify(o))));
process.exit(0);
