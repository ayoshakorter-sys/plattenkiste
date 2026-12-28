// Preisalarm für Vinyl: Höchstpreis je Platte, auf allen Geräten gleich. Geprüft wird bei Discogs, solange die App offen ist, höchstens alle sechs Stunden.
import { connected, pressings, pressPrice } from './own.js';
import { list, put } from './merk.js';
import { db, sleep } from './util.js';

const AGE = 6 * 36e5, WIDE = 8; // so viele der verbreitetsten Pressungen werden je Platte geprüft
let store = {}, busy = false;
export const loadAlarm = async () => { store = await db.get('alarm') || {}; };
const keep = () => db.set('alarm', store).catch(() => {});
/** [{ key, limit, title, artist, img, year, price, cur, n, rel, t, hit }], Treffer zuerst */
export const alarms = () => [...list('alarm')].map(([key, v]) => { const x = store[key] || {}; return { ...x, key, limit: +v, hit: x.price != null && x.price <= +v }; }).sort((a, b) => b.hit - a.hit || (a.title || '').localeCompare(b.title || ''));
export const hits = () => alarms().filter(x => x.hit);
export const alarmOf = keys => { const m = list('alarm'), k = keys.find(k => m.has(k)); return k ? { key: k, limit: +m.get(k) } : null; };
/** info: schon Bekanntes (Titel, Künstler, Bild), damit die Liste sofort etwas zeigt */
export async function setAlarm(key, limit, info) {
  if (limit === null) { delete store[key]; await keep(); return put('alarm', key, null); }
  if (!(limit > 0 && limit < 100000)) throw new Error('Bitte einen Preis in Euro eingeben, zum Beispiel 25.'); if (info) store[key] = { ...store[key], ...info }; await keep(); await put('alarm', key, String(Math.round(limit * 100) / 100));
}
async function check(key) {
  const x = store[key] || {}, p = await pressings(key); let best = null, n = 0;
  for (const id of p.ids.slice(0, WIDE)) { await sleep(1100); const r = await pressPrice(id); n += r.n; if (r.price !== null && (!best || r.price < best.price)) best = { ...r, rel: id }; }
  store[key] = { title: p.title || x.title, artist: p.artist || x.artist, year: p.year || x.year, img: x.img || p.img, album: x.album, price: best?.price ?? null, cur: best?.cur || 'EUR', rel: best?.rel || 0, n, t: Date.now() }; await keep();
}
export const checking = () => busy;
export async function checkAlarms(onUpdate, force) {
  if (busy || !connected()) return; const todo = [...list('alarm').keys()].filter(k => force || !(store[k]?.t > Date.now() - AGE)); if (!todo.length) return;
  busy = true; onUpdate(); try { for (const k of todo) { await check(k); onUpdate(); } } finally { busy = false; onUpdate(); }
}

// ---- Wert der eigenen Platten ----
let worth = { t: 0, sum: null, p: {} }, counting = false;
export const loadWorth = async () => { worth = await db.get('worth') || worth; };
export const cachedWorth = () => worth; export const isCounting = () => counting; let stop = false; export const stopCounting = () => { stop = true; };
export async function pullSum(collectionValue) { if (worth.sum && worth.t > Date.now() - AGE) return worth.sum; worth.sum = await collectionValue(); worth.t = Date.now(); await db.set('worth', worth); return worth.sum; }
/** Angebotspreise aller Platten holen, eine pro Sekunde */
export async function countWorth(ids, onUpdate) {
  if (counting) return; counting = true; stop = false; const todo = ids.filter(id => !(worth.p[id]?.t > Date.now() - AGE)); let i = 0;
  try { for (const id of todo) { if (stop) break; const r = await pressPrice(id); worth.p[id] = { price: r.price, cur: r.cur, n: r.n, t: Date.now() }; if (++i % 5 === 0) { await db.set('worth', worth); onUpdate(); } await sleep(1050); } }
  finally { counting = false; const have = new Set(ids.map(String)); Object.keys(worth.p).forEach(k => { if (!have.has(k)) delete worth.p[k]; }); await db.set('worth', worth); onUpdate(); }
}
