// Jahresbestenlisten der Musikmagazine aus data/listen.json (gebaut mit tools/build-lists.mjs).
// Zu sehen von Mitte November bis 15. Januar, danach verschwinden sie von selbst bis zum nächsten Jahr.
import { bare } from './shard.js';
import { db } from './util.js';

const LIVE = 'https://raw.githubusercontent.com/ayoshakorter-sys/plattenkiste/main/data/listen.json', HOUR = 36e5;
export const best = { y: 0, t: '', at: 0, lists: [], l: [], songs: [] };
let byKey = new Map(), byId = new Map(), busy = false;
const key = (a, t) => bare(String(a).split(/ [&/+] |, /)[0]) + '|' + bare(String(t).replace(/\$/g, 's'));
const index = () => { byKey = new Map(best.l.map(x => [key(x.artist, x.title), x])); byId = new Map(best.l.filter(x => x.id).map(x => [x.id, x])); };
/** Um welches Jahr es gerade geht, 0 außerhalb der Saison (15. November bis 15. Januar) */
export function season(d = new Date()) { const m = d.getMonth(), t = d.getDate(); return m === 11 || (m === 10 && t > 14) ? d.getFullYear() : m === 0 && t < 16 ? d.getFullYear() - 1 : 0; }
/** Gibt es gerade etwas zu zeigen? */
export const open = () => !!best.l.length && best.y === season();
export async function loadBest() { Object.assign(best, await db.get('best') || {}); index(); }
export async function pullBest(onUpdate) {
  const y = season(); if (!y || busy || (best.y === y && Date.now() - best.at < 6 * HOUR) || Date.now() - best.at < HOUR / 6) return; busy = true;
  const get = async u => { const r = await fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error('Bestenlisten: ' + r.status); return r.json(); };
  try {
    const j = await get(LIVE).catch(() => best.y === y ? null : get('data/listen.json')); best.at = Date.now(); if (j?.y !== y || !Array.isArray(j.l) || !j.l.length) return;
    const neu = j.t !== best.t; Object.assign(best, { y, t: j.t, lists: j.lists, l: j.l, songs: j.songs || [] }); index(); await db.set('best', { ...best }); if (neu) onUpdate();
  } finally { busy = false; }
}
/** Nennungen eines Albums, sonst undefined */
export const bestOf = a => byId.get(a.id) || byKey.get(key(a.artists[0]?.name || '', a.name));
export const bestSp = id => byId.get(id)?.sp;
/** Platz eines Albums in einer Liste; Magazine ohne Zählung nennen ihre Alben ungeordnet */
export const place = (x, i) => x.r.find(r => r.l === i);
export const albumsOf = i => best.l.filter(x => place(x, i)).sort((a, b) => { const p = place(a, i), q = place(b, i); return (p.n || 0) - (q.n || 0) || p.p - q.p; });
/** Von mehreren Magazinen genannt: das zählt am meisten, danach der beste Platz */
const mags = x => new Set(x.r.map(r => best.lists[r.l]?.s)).size, rank = x => Math.min(99, ...x.r.map(r => r.n || 30));
export const agreed = () => best.l.filter(x => mags(x) > 1).sort((a, b) => mags(b) - mags(a) || b.r.length - a.r.length || rank(a) - rank(b));
/** Themen über alle Magazine hinweg: „Electronic“ von Pitchfork und Bandcamp gehören zusammen */
export function topics() { const m = new Map(); best.lists.forEach((x, i) => { if (x.g) m.has(x.g) ? m.get(x.g).push(i) : m.set(x.g, [i]); }); return [...m].sort((a, b) => a[0].localeCompare(b[0])); }
