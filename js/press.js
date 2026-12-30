// Besprochene Alben: Bewertungen, Anreißer und Links aus data/reviews.json (gebaut mit tools/build-reviews.mjs).
import { bare } from './shard.js';
import { db } from './util.js';

const LIVE = 'https://raw.githubusercontent.com/ayoshakorter-sys/plattenkiste/main/data/reviews.json', HOUR = 36e5;
export const SRC = { pf: 'Pitchfork', me: 'Musikexpress', ra: 'Resident Advisor', bc: 'Bandcamp Daily', bf: 'ByteFM', mm: 'Mixmag', nd: 'The Needle Drop' };
export const press = { t: '', at: 0, l: [] };
const plain = t => bare(String(t).replace(/\$/g, 's').replace(/\s+(EP|LP)$/i, '')), key = (a, t) => plain(a) + '|' + plain(t);
let byKey = new Map(), byId = new Map(), busy = false;
const index = () => { byKey = new Map(press.l.map(x => [key(x.artist, x.title), x])); byId = new Map(press.l.filter(x => x.id).map(x => [x.id, x])); };
export async function loadPress() { Object.assign(press, await db.get('press') || {}); index(); }
/** Neue Kritiken holen, höchstens alle drei Stunden. Die Fassung aus dem Netz ist immer die neueste, die mitgelieferte nur für den Notfall. */
export async function pullPress(onUpdate) {
  if (busy || Date.now() - press.at < (press.l.some(x => x.g) ? 3 : 0.1) * HOUR) return; busy = true;
  const get = async u => { const r = await fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error('Kritiken: ' + r.status); return r.json(); };
  try {
    const j = await get(LIVE).catch(() => press.l.length ? null : get('data/reviews.json')); if (!Array.isArray(j?.l) || !j.l.length) return;
    const neu = j.t !== press.t; Object.assign(press, { t: j.t, at: Date.now(), l: j.l }); index(); await db.set('press', { t: press.t, at: press.at, l: press.l }); if (neu) onUpdate();
  } finally { busy = false; }
}
/** Kritiken zu einem Album, sonst undefined */
export const pressOf = a => byId.get(a.id) || byKey.get(key(a.artists[0]?.name || '', a.name));
/** Spotify-Nummer und Titelzahl eines besprochenen Albums, soweit MusicBrainz sie kennt */
export const spOf = id => byId.get(id)?.sp;
export const newest = x => x.r.reduce((m, r) => r.d > m ? r.d : m, '');
/** Vergleichbare Wertung von 0 bis 1. Magazine ohne Zahl zählen über ihre Empfehlung. */
export const worth = x => { const v = x.r.map(r => r.v ? r.v / r.m : r.b ? 0.8 : 0.55); return v.reduce((a, b) => a + b, 0) / v.length + 0.04 * (v.length - 1); };
const days = (a, b) => (new Date(a) - new Date(b)) / (24 * HOUR);
/** Auswahl für die Startseite, das Neueste zuerst. Nur gut Besprochenes, und nur Alben, die bei der Kritik wirklich neu waren.
    Pitchfork schreibt mehr als alle anderen zusammen, deshalb bekommt jedes Magazin zuerst ein paar Plätze. */
export function picks(n = 12) {
  const l = press.l.filter(x => { const d = newest(x); return x.id && x.img && worth(x) > 0.6 && days(Date.now(), d) < 90 && !(x.rel && days(d, x.rel) > 240); }).sort((a, b) => newest(b).localeCompare(newest(a)) || worth(b) - worth(a));
  const got = new Set(); Object.keys(SRC).forEach(s => l.filter(x => x.r.some(r => r.s === s)).slice(0, Math.max(1, Math.floor(n / Object.keys(SRC).length))).forEach(x => got.add(x)));
  for (const x of l) { if (got.size >= n) break; got.add(x); } return l.filter(x => got.has(x)).slice(0, n);
}
