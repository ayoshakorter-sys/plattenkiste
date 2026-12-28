// Besprochene Alben: Bewertungen, Anreißer und Links aus data/reviews.json (gebaut mit tools/build-reviews.mjs).
import { bare } from './shard.js';
import { db } from './util.js';

const LIVE = 'https://raw.githubusercontent.com/ayoshakorter-sys/plattenkiste/main/data/reviews.json', HOUR = 36e5;
export const SRC = { pf: 'Pitchfork', me: 'Musikexpress', ra: 'Resident Advisor', bc: 'Bandcamp Daily', bf: 'ByteFM' };
export const press = { t: '', at: 0, l: [] };
const plain = t => bare(String(t).replace(/\$/g, 's').replace(/\s+(EP|LP)$/i, '')), key = (a, t) => plain(a) + '|' + plain(t);
let byKey = new Map(), byId = new Map(), busy = false;
const index = () => { byKey = new Map(press.l.map(x => [key(x.artist, x.title), x])); byId = new Map(press.l.filter(x => x.id).map(x => [x.id, x])); };
export async function loadPress() { Object.assign(press, await db.get('press') || {}); index(); }
/** Neue Kritiken holen, höchstens alle drei Stunden. Die Fassung aus dem Netz ist immer die neueste, die mitgelieferte nur für den Notfall. */
export async function pullPress(onUpdate) {
  if (busy || Date.now() - press.at < 3 * HOUR) return; busy = true;
  const get = async u => { const r = await fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error('Kritiken: ' + r.status); return r.json(); };
  try {
    const j = await get(LIVE).catch(() => get('data/reviews.json')); if (!Array.isArray(j?.l) || !j.l.length) return;
    const neu = j.t !== press.t; Object.assign(press, { t: j.t, at: Date.now(), l: j.l }); index(); await db.set('press', { t: press.t, at: press.at, l: press.l }); if (neu) onUpdate();
  } finally { busy = false; }
}
/** Kritiken zu einem Album, sonst undefined */
export const pressOf = a => byId.get(a.id) || byKey.get(key(a.artists[0]?.name || '', a.name));
export const newest = x => x.r.reduce((m, r) => r.d > m ? r.d : m, '');
/** Vergleichbare Wertung von 0 bis 1. Magazine ohne Zahl zählen über ihre Empfehlung. */
export const worth = x => { const v = x.r.map(r => r.v ? r.v / r.m : r.b ? 0.8 : 0.55); return v.reduce((a, b) => a + b, 0) / v.length + 0.04 * (v.length - 1); };
const since = days => new Date(Date.now() - days * 24 * HOUR).toISOString().slice(0, 10);
/** Auswahl für die Startseite, jeden Tag eine andere: erst mehrfach Besprochenes, dann Benotetes, dann Empfehlungen ohne Note */
export function picks(daily) {
  const old = since(75), l = press.l.filter(x => x.id && x.img && newest(x) >= (x.r.length > 1 ? since(240) : old) && worth(x) > 0.6), top = f => l.filter(f).sort((a, b) => worth(b) - worth(a)), noted = x => x.r.some(r => r.v);
  return [...daily(top(x => x.r.length > 1), 3, 'mehrfach'), ...daily(top(x => x.r.length < 2 && noted(x)).slice(0, 16), 5, 'noten'), ...daily(top(x => x.r.length < 2 && !noted(x) && x.r[0].b).slice(0, 10), 3, 'tipps')];
}
