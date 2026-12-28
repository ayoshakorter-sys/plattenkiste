// Produzenten und Musikern folgen und Neues finden, an dem sie beteiligt waren (MusicBrainz, ListenBrainz).
import { mb, uuid, rgId, rgCover } from './catalog.js';
import { recMeta, rolesOf } from './credits.js';
import { list, put } from './merk.js';
import { db, sleep } from './util.js';

const DAY = 864e5; let store = {}, busy = false;
export const loadLeute = async () => { store = await db.get('leute') || {}; };
const key = mbid => rgId(mbid).slice(2);
/** [{ id, name }] */
export const followed = () => [...list('leute').keys()].map(k => { const id = uuid(k); return { id, name: store[id]?.name || '' }; });
export const isFollowed = id => /^[0-9a-f-]{36}$/.test(id) && list('leute').has(key(id));
export async function toggle(id, name) { const on = !isFollowed(id); if (on) store[id] = { ...store[id], name }; else delete store[id]; await db.set('leute', store); await put('leute', key(id), on ? '' : null); return on; }
/** Neue Alben mit Beteiligung: { id, name, artists, img, date, …, von: „Name (Aufgabe)“ } */
export const news = () => followed().flatMap(p => store[p.id]?.items || []);
async function newsOf(id) {
  const now = new Date(), day = d => new Date(Date.now() - d * DAY).toISOString().slice(0, 10), from = day(180), to = day(0), y0 = +from.slice(0, 4), out = new Map();
  const d = await mb(`artist/${id}?inc=recording-rels`, 5); if (!d) return null; const name = d.name, rec = new Map();
  (d.relations || []).filter(r => r.recording).forEach(r => { const l = rolesOf(r); if (l.length) rec.set(r.recording.id, new Set([...(rec.get(r.recording.id) || []), ...l])); });
  const ids = [...rec.keys()].slice(-3000), found = new Map(); // neu Eingetragenes steht meist hinten
  for (let i = 0; i < ids.length; i += 600) for (const m of await Promise.all([0, 200, 400].map(k => ids.slice(i + k, i + k + 200)).filter(x => x.length).map(recMeta))) for (const [k, x] of Object.entries(m || {})) {
    const r = x.release; if (!r?.release_group_mbid || !(r.year >= y0)) continue; const e = found.get(r.release_group_mbid) || found.set(r.release_group_mbid, { title: r.name, artist: r.album_artist_name || x.artist?.name || '', r: new Set() }).get(r.release_group_mbid); rec.get(k)?.forEach(q => e.r.add(q));
  }
  const add = (g, artist, roles) => { const date = g['first-release-date'] || ''; if (date.length < 7 || date < from || date.slice(0, 10) > to) return; const rg = rgId(g.id).slice(2); out.set(rg, { id: 'rg' + rg, rg, uri: '', name: g.title, artists: [{ id: '', name: artist }], img: rgCover(g.id), big: '', date, year: +date.slice(0, 4), label: '', type: (g['primary-type'] || 'Album').toLowerCase() === 'album' ? 'album' : 'single', total: 0, added: '', tracks: null, von: name + (roles.length ? ` (${roles.slice(0, 2).join(', ')})` : ''), wer: id }); };
  for (const [g, e] of [...found].slice(0, 12)) { await sleep(1000); const x = await mb(`release-group/${g}?`, 3); if (x) add(x, e.artist, [...e.r]); }
  await sleep(1000); const own = await mb('release-group?' + new URLSearchParams({ query: `arid:${id} AND firstreleasedate:[${from} TO ${to}]`, limit: 25 }), 3);
  (own?.['release-groups'] || []).forEach(g => { if (!out.has(rgId(g.id).slice(2))) add(g, (g['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join(''), []); });
  return { name, items: [...out.values()], t: now.getTime() };
}
/** Bis zu vier Leute auffrischen, jeden höchstens alle drei Tage */
export async function pullLeute(onUpdate) {
  if (busy) return; const todo = followed().filter(p => !(store[p.id]?.t > Date.now() - 3 * DAY)).slice(0, 4); if (!todo.length) return; busy = true;
  try { for (const p of todo) { const x = await newsOf(p.id); if (!x) break; store[p.id] = x; await db.set('leute', store); onUpdate(); await sleep(1500); } } finally { busy = false; }
}
