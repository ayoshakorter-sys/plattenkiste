// Baut data/hoeren.json: zu den Namen im Berliner Programm je ein Titel zum Vorhören. { bare(Name): [Spotify-Titel, Titelname, Tag der Nachfrage] }, ohne Fund [0, '', Tag]
// Der Reihe nach: unser Katalog (data/k), sonst MusicBrainz (wer ist das?) und ListenBrainz (meistgehörter Titel samt Spotify-Nummer), alles CC0.
// Aufruf: node tools/gig-tracks.mjs [Anzahl neuer Namen], täglich nach build-gigs.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { bill, headliner } from '../js/acts.js';
import { bare, shardOf } from '../js/shard.js';
const UA = 'Plattenkiste/3.0 (private music library app)', sleep = ms => new Promise(r => setTimeout(r, ms)), today = Math.floor(Date.now() / 864e5), MAX = +(process.argv[2] ?? 300), START = Date.now(), ENDE = +(process.env.MINUTEN ?? 20) * 60000;
const at = f => new URL('../data/' + f, import.meta.url), read = async (f, or) => JSON.parse(await readFile(at(f), 'utf8').catch(() => JSON.stringify(or)));
const gigs = await read('gigs.json', []), memo = await read('hoeren.json', {}), genres = await read('gigs-genres.json', {}), names = new Map();
// Das Nächste zuerst: was heute läuft, will man heute hören
for (const g of gigs) if (!g.f) for (const n of (bill(g).length ? bill(g) : g.c ? [] : [headliner(g)]).slice(0, g.c ? 8 : 4)) { const k = bare(n); if (k.length > 1 && n.length < 60 && !names.has(k)) names.set(k, n); }
const fresh = e => e && today - e[2] < (e[0] ? 120 : 14), todo = [], shards = new Map(); let kat = 0, neu = 0;
for (const [k, n] of names) {
  if (fresh(memo[k])) continue; const s = shardOf(k); if (!shards.has(s)) shards.set(s, await read(`k/${s}.json`, {}));
  const t = (shards.get(s)[k]?.[1] || []).flatMap(a => (a[8] || []).filter(x => typeof x[2] === 'string' && x[2].length === 22 && x[1] > 100 && !x[3])); if (t.length) { const x = t[Math.min(t.length - 1, 1)]; memo[k] = [x[2], x[0], today]; kat++; } else todo.push(n);
}
const save = () => writeFile(at('hoeren.json'), '{\n' + Object.keys(memo).sort().map(k => JSON.stringify(k) + ':' + JSON.stringify(memo[k])).join(',\n') + '\n}\n');
async function json(u, body, mal = 6) {
  for (let i = 0; i < mal; i++) {
    const r = await fetch(u, { headers: { 'User-Agent': UA, ...(body && { 'Content-Type': 'application/json' }) }, signal: AbortSignal.timeout(30000), ...(body && { method: 'POST', body: JSON.stringify(body) }) }).catch(() => null);
    if (r?.ok) { if (+r.headers.get('x-ratelimit-remaining') === 0) await sleep(1000 * (+r.headers.get('x-ratelimit-reset-in') || 1)); return r.json().catch(() => null); }
    if (r && r.status >= 400 && r.status < 500 && r.status !== 429) return []; await sleep(1000 * (+r?.headers.get('x-ratelimit-reset-in') || Math.min(6, 2 * (i + 1))));
  }
  return null;
}
/** Zehn Namen auf einmal: Name → MusicBrainz-Nummern, die in Frage kommen. Bei Namensvettern nur, wer klar bekannter ist */
async function whoIs(l) {
  await sleep(1200); const r = await json('https://musicbrainz.org/ws/2/artist?' + new URLSearchParams({ query: `artist:(${l.map(n => `"${n.replace(/["\\]/g, ' ')}"`).join(' OR ')})`, fmt: 'json', limit: 100 }), null, fehl > 1 ? 2 : 10); if (!r) return null; // die Suche dort ist oft minutenlang überlastet
  return new Map(l.map(n => { const c = (r.artists || []).filter(a => bare(a.name) === bare(n)).map(a => ({ id: a.id, w: (a.tags || []).reduce((s, t) => s + Math.max(0, t.count), 0) + (/^(berlin|germany)$/i.test(a.area?.name || '') || /^berlin$/i.test(a['begin-area']?.name || '') ? 5 : 0) })).sort((a, b) => b.w - a.w); return [n, !c.length ? '' : c.length === 1 || c[0].w >= 3 + 3 * c[1].w ? c[0].id : '']; }));
}
/** Apples offener Katalog, wenn MusicBrainz nicht antwortet oder die Band nicht kennt: erster Titel, falls der Name eindeutig ist. Rund 20 Fragen in der Minute sind dort erlaubt */
let zuletzt = 0; const APPLE = +(process.env.APPLE ?? 250); let apfel = 0;
async function viaApple(n) {
  if (apfel >= APPLE) return null; apfel++; await sleep(Math.max(0, zuletzt + 3100 - Date.now())); zuletzt = Date.now();
  const r = await json('https://itunes.apple.com/search?' + new URLSearchParams({ term: n, entity: 'song', attribute: 'artistTerm', country: 'de', limit: 25 }), null, 2); if (!r?.results) return null;
  const l = r.results.filter(x => bare(x.artistName) === bare(n) && x.trackTimeMillis > 90000); if (!l.length || new Set(l.map(x => x.artistId)).size > 1) return [];
  const q = l.slice(0, 6), sp = await json('https://labs.api.listenbrainz.org/spotify-id-from-metadata/json', q.map(x => ({ artist_name: x.artistName, release_name: x.collectionName.replace(/ - (Single|EP)$/, ''), track_name: x.trackName })), 3); if (!sp) return null;
  for (const x of q) { const id = sp.find(y => y.track_name === x.trackName)?.spotify_track_ids?.[0]; if (/^\w{22}$/.test(id || '')) return [id, x.trackName]; } return [];
}
async function restApple(l) { for (const n of l) { if (Date.now() - START > ENDE) return; const x = await viaApple(n); if (!x) continue; memo[bare(n)] = x.length ? [x[0], x[1], today] : [0, '', today]; if (x.length) neu++; } }
const part = todo.slice(0, MAX); let fehl = 0;
for (let i = 0; i < part.length && Date.now() - START < ENDE; i += 20) {
  const l = part.slice(i, i + 20), ids = new Map(); let ok = true; for (const half of [l.slice(0, 10), l.slice(10)]) if (half.length) { const m = await whoIs(half); if (!m) { ok = false; break; } m.forEach((v, k) => ids.set(k, v)); }
  if (!ok) { fehl++; await restApple(l); if (apfel >= APPLE && fehl > 2) break; continue; } fehl = 0;
  const recs = new Map(); await Promise.all([0, 1, 2].map(async w => { const e = [...ids].filter(x => x[1]); for (let j = w; j < e.length; j += 3) { const r = await json('https://api.listenbrainz.org/1/popularity/top-recordings-for-artist/' + e[j][1]); if (r) recs.set(e[j][0], r.filter(x => !x.length || x.length > 90000).slice(0, 6).map(x => ({ id: x.recording_mbid, n: x.recording_name }))); else ids.delete(e[j][0]); } }));
  const all = [...recs.values()].flat(), sp = all.length ? await json('https://labs.api.listenbrainz.org/spotify-id-from-mbid/json', all.map(x => ({ recording_mbid: x.id }))) : []; if (!sp) continue;
  const num = new Map(sp.map(x => [x.recording_mbid, x.spotify_track_ids?.[0]])); for (const n of ids.keys()) { const x = recs.get(n)?.find(y => /^\w{22}$/.test(num.get(y.id) || '')); memo[bare(n)] = x ? [num.get(x.id), x.n, today] : [0, '', today]; if (x) neu++; } await restApple([...ids.keys()].filter(n => !memo[bare(n)]?.[0]));
  if (i % 60 === 0) { await save(); console.log(i, 'von', part.length, 'gefunden', neu, Math.round((Date.now() - START) / 1000) + ' s'); }
}
for (const k of Object.keys(memo)) if (!names.has(k) && today - memo[k][2] > 30) delete memo[k];
await save(); const kann = g => bill(g).some(n => memo[bare(n)]?.[0]), nah = gigs.filter(g => !g.f && g.d <= new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10));
console.log(`Vorhören: Katalog ${kat}, neu ${neu} von ${part.length}, noch offen ${todo.length - part.length}; mit Musik ${gigs.filter(kann).length} von ${gigs.length} Terminen, nächste sieben Tage ${nah.filter(kann).length} von ${nah.length}`);
