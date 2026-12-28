// Songtexte aus LRCLIB, einer offenen Sammlung ohne Anmeldung. Mit Zeitmarken laufen sie mit.
import { bare, twin } from './shard.js';
import { db } from './util.js';
let store; const jobs = new Map(), load = async () => store ||= await db.get('lyrics').catch(() => null) || {};
const get = async (p, q) => { const r = await fetch(`https://lrclib.net/api/${p}?` + new URLSearchParams(q), { signal: AbortSignal.timeout(20000) }); if (r.status === 404) return null; if (!r.ok) throw Error('LRCLIB: ' + r.status); return r.json(); };
/** „[01:02.50] Zeile“ → [{ t: Millisekunden, x }] */
export function parse(s) { const l = []; for (const z of String(s || '').split('\n')) { const m = [...z.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)], x = z.replace(/\[[^\]]*\]/g, '').trim(); m.forEach(k => l.push({ t: Math.round((+k[1] * 60 + +k[2]) * 1000), x })); } return l.sort((a, b) => a.t - b.t); }
const slim = d => ({ sync: d.syncedLyrics ? parse(d.syncedLyrics) : null, text: d.plainLyrics || '', inst: !!d.instrumental });
async function find(t) {
  const artist = t.artists.split(', ')[0], s = t.ms / 1000, d = await get('get', { artist_name: artist, track_name: t.name, album_name: t.album || '', duration: Math.round(s) }).catch(e => { if (/: 4/.test(e.message)) return null; throw e; }); if (d && (d.syncedLyrics || d.instrumental)) return slim(d);
  const name = t.name.replace(/\s+-\s+.*$|\s*[([].*?[)\]]/g, '') || t.name, l = (await get('search', { artist_name: artist, track_name: name }) || []).filter(x => bare(x.artistName).includes(bare(artist)) && (twin(x.trackName) === twin(t.name) || bare(x.trackName) === bare(name)) && Math.abs(x.duration - s) < 12);
  const best = l.sort((a, b) => !!b.syncedLyrics - !!a.syncedLyrics || Math.abs(a.duration - s) - Math.abs(b.duration - s))[0]; return best ? slim(best) : d ? slim(d) : { none: true };
}
/** { sync: Zeilen mit Zeit | null, text, inst: ohne Gesang, none: gibt es nicht } */
export async function lyrics(t) {
  await load(); const k = bare(t.artists) + '|' + bare(t.name) + '|' + Math.round(t.ms / 3000); if (store[k] && !(store[k].none && store[k].at < Date.now() - 14 * 864e5)) return store[k];
  if (!jobs.has(k)) jobs.set(k, find(t).then(x => { store[k] = { ...x, at: Date.now() }; Object.entries(store).sort((a, b) => b[1].at - a[1].at).slice(300).forEach(([i]) => delete store[i]); db.set('lyrics', store).catch(() => {}); return store[k]; }).finally(() => jobs.delete(k)));
  return jobs.get(k);
}
