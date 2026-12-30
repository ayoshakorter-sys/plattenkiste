// Baut data/nts.json: alle Sendungen von NTS mit Namen und Bild. Damit findet die App Sendungen eigener Künstler auf dem Gerät,
// ohne deren Namen irgendwohin zu schicken. Aufruf: node tools/build-nts.mjs (wöchentlich genügt, nur Neues wird nachgeschlagen)
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { sleep, get } from './lib.mjs';
const FILE = new URL('../data/nts.json', import.meta.url), WEB = 'https://www.nts.live', old = JSON.parse(await readFile(FILE, 'utf8').catch(() => '{"l":[]}'));
const UA = { 'User-Agent': 'Plattenkiste/3.0 (private music library app)' };
const karte = async u => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw Error(u + ' ' + r.status); const b = Buffer.from(await r.arrayBuffer()); return [...(b[0] === 0x1f ? gunzipSync(b) : b).toString('utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]); };
/** Bilder liegen alle unter derselben Adresse, gespeichert wird nur der Dateiname */
const bild = m => /\/([\w-]+\.\w+)$/.exec(m?.picture_medium || m?.picture_small || '')?.[1] || '';
const by = new Map(old.l.map(x => [x[0], x])), seit = new Map();
for (const u of await karte(WEB + '/sitemap.xml.gz')) for (const x of await karte(u)) { const m = /\/shows\/([\w-]+)/.exec(x)?.[1]; if (m) seit.set(m, (seit.get(m) || 0) + 1); }
if (seit.size < 1000) throw Error('Zu wenig Sendungen im Verzeichnis, alte Datei bleibt');
const nimm = d => { if (d?.show_alias && d.name) by.set(d.show_alias, [d.show_alias, d.name.replace(/\s+/g, ' ').trim(), bild(d.media)]); };
// Die Liste reicht nur bis Platz 1000, der Rest kommt einzeln
if (!old.l.length || process.env.ALLES) for (let o = 0; o < 1000; o += 12) { (await get(`${WEB}/api/v2/shows?offset=${o}&limit=12`, true).catch(() => null))?.results?.forEach(nimm); await sleep(120); }
const offen = [...seit.keys()].filter(a => !by.has(a)); console.log('In der Liste:', by.size, '· einzeln:', offen.length);
let i = 0, weg = 0; await Promise.all([0, 1, 2].map(async () => { while (i < offen.length) { const d = await get(`${WEB}/api/v2/shows/${offen[i++]}`, true).catch(() => null); if (d) nimm(d); else weg++; await sleep(150); } }));
const l = [...by.values()].filter(x => seit.has(x[0])).sort((a, b) => a[0] < b[0] ? -1 : 1);
if (l.length < old.l.length * .8) throw Error('Zu wenig Sendungen, alte Datei bleibt');
await writeFile(FILE, JSON.stringify({ t: new Date().toISOString(), l })); console.log('Fertig:', l.length, 'Sendungen,', weg, 'nicht gefunden');
