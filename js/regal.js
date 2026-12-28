// Farben für das Plattenregal: die auffälligste Farbe jedes Covers, einmal berechnet und gemerkt.
import { db } from './util.js';
let tones; const load = async () => tones ||= await db.get('tones').catch(() => null) || {};
export const loadTones = load; export const toneOf = id => tones?.[id] || '';
const cv = document.createElement('canvas'); cv.width = cv.height = 16;
export function hsl(hex) { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2; return { h: !d ? 0 : M === r ? ((g - b) / d + 6) % 6 * 60 : M === g ? (b - r) / d * 60 + 120 : (r - g) / d * 60 + 240, s: !d ? 0 : d / (1 - Math.abs(2 * l - 1)), l }; }
/** Schwarzer oder weißer Text darauf? */
export const ink = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#111' : '#fff'; };
async function tone(src) {
  const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async'; im.src = src; await im.decode(); const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data, box = new Map();
  for (let i = 0; i < d.length; i += 4) { const [r, g, b] = [d[i], d[i + 1], d[i + 2]], k = (r >> 5) + '|' + (g >> 5) + '|' + (b >> 5), M = Math.max(r, g, b), sat = M ? (M - Math.min(r, g, b)) / M : 0, e = box.get(k) || box.set(k, { n: 0, w: 0, r: 0, g: 0, b: 0 }).get(k); e.n++; e.w += 1 + sat * 1.6; e.r += r; e.g += g; e.b += b; }
  const t = [...box.values()].sort((p, q) => q.w - p.w)[0]; return '#' + [t.r, t.g, t.b].map(v => Math.round(v / t.n).toString(16).padStart(2, '0')).join('');
}
let busy = false;
/** Fehlende Farben nachrechnen. onTone(id, farbe) nach jedem Cover */
export async function paintTones(albums, onTone) {
  await load(); if (busy) return false; const todo = albums.filter(a => a.img && !tones[a.id]); if (!todo.length) return false; busy = true; let i = 0, n = 0;
  try { await Promise.all(Array.from({ length: 6 }, async () => { while (i < todo.length) { const a = todo[i++]; try { tones[a.id] = await tone(a.img); onTone(a.id, tones[a.id]); if (++n % 80 === 0) await db.set('tones', tones); } catch { /* ohne Farbe bleibt der graue Rücken */ } } })); } finally { busy = false; if (n) await db.set('tones', tones).catch(() => {}); } return n > 0;
}
