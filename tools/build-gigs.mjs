// Baut data/gigs.json: kommende Konzerte in Berlin aus MusicBrainz (CC0).
// Aufruf: node tools/build-gigs.mjs (täglich genügt)
import { writeFile } from 'node:fs/promises';
const CITY = 'Berlin', UA = 'Plattenkiste/2.0 (private music library app)', sleep = ms => new Promise(r => setTimeout(r, ms)), day = plus => new Date(Date.now() + plus * 864e5).toISOString().slice(0, 10), out = [];
for (let o = 0; o < 1000; o += 100) {
  let r; for (let i = 1; i < 12; i++) { r = await fetch('https://musicbrainz.org/ws/2/event?' + new URLSearchParams({ query: `begin:[${day(0)} TO ${day(400)}] AND area:${CITY}`, fmt: 'json', limit: 100, offset: o }), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }).catch(() => null); if (r?.ok) break; await sleep(2000 * i); }
  if (!r?.ok) throw Error('MusicBrainz antwortet nicht, die alte Datei bleibt'); const j = await r.json();
  for (const e of j.events || []) { const rel = e.relations || [], d = e['life-span']?.begin; if (e.cancelled || d?.length !== 10) continue; out.push({ n: e.name, a: rel.filter(x => x.artist).map(x => x.artist.name), d, h: (e.time || '').slice(0, 5), p: rel.find(x => x.place)?.place.name || '', u: 'https://musicbrainz.org/event/' + e.id, s: 'mb' }); }
  if (o + 100 >= j.count) break; await sleep(1200);
}
out.sort((a, b) => (a.d + a.h).localeCompare(b.d + b.h)); await writeFile(new URL('../data/gigs.json', import.meta.url), JSON.stringify(out)); console.log('Konzerte:', out.length);
