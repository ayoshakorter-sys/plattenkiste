// Tempo und Tonart zu Spotify-Titeln, aus ReccoBeats (offen, ohne Schlüssel). Was dort fehlt, misst js/hoerprobe.js. Einmal gefragt, bleibt es auf dem Gerät.
import { db, sleep } from './util.js';
import { finde, miss } from './hoerprobe.js';
import { IS_IOS } from './config.js';

const API = 'https://api.reccobeats.com/v1/audio-features?ids=', DAY = 864e5, NOCHMAL = 45;
let memo = {}, ready, saveT, wait = 0; // Titelnummer → [BPM, Tonart 0–11, Dur 1 / Moll 0, 1 = selbst gemessen]. Unbekanntes als Zahl: Tag der Nachfrage, negativ: auch die Messung ergab nichts
const queue = new Set(), listeners = new Set(); let running = false;
const offen = new Map(); // zu messen: Nummer → Titel mit Name, Künstler, Album, Länge
export const tempo = { left: () => queue.size + offen.size, messen: () => offen.size, error: false };
export const loadTempo = () => ready ||= db.get('tempo').then(x => { memo = x || {}; }).catch(() => {});
let neues = () => {}; const save = () => { neues(); clearTimeout(saveT); saveT = setTimeout(() => db.set('tempo', memo).catch(() => {}), 1500); };
// ---- Austausch mit den anderen Geräten (js/wolke.js): nur fertige Werte, eine Zeile je Titel ----
export const onTempo = f => { neues = f; };
export const raus = async () => { await loadTempo(); return Object.entries(memo).filter(x => Array.isArray(x[1])).slice(-30000).map(([id, [b, k, m, s]]) => `${id}${Math.round(b * 10).toString(36)},${k},${m ? 1 : 0}${s ? 1 : 0}`).join('\n'); };
/** Gibt zurück, wie viele Werte neu waren. Selbst gemessene stehen hinter denen aus dem Verzeichnis zurück */
export async function rein(t) {
  await loadTempo(); let n = 0; for (const z of String(t || '').split('\n')) { const m = /^(\w{22})([0-9a-z]+),(-?\d+),([01])([01])$/.exec(z); if (!m) continue; const a = memo[m[1]], b = parseInt(m[2], 36) / 10; if (!(b > 0) || Array.isArray(a) && !(a[3] && m[5] === '0')) continue; memo[m[1]] = [b, +m[3], +m[4], ...(m[5] === '1' ? [1] : [])]; n++; }
  if (n) { clearTimeout(saveT); saveT = setTimeout(() => db.set('tempo', memo).catch(() => {}), 1500); } return n;
}
export const idOf = uri => /^spotify:track:(\w{22})$/.exec(uri || '')?.[1] || '';
// Camelot-Rad, wie es rekordbox und Traktor zeigen: Moll A, Dur B
const DUR = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1], MOLL = [5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10];
const TON = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], TONM = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm']; // international, wie in rekordbox
/** { bpm, exakt, rad: „8A“, nr, seite, ton: „Am“ } oder null */
export function of(uri) {
  const x = memo[idOf(uri)]; if (!Array.isArray(x)) return null; const [b, k, m, selbst] = x, ton = k >= 0, nr = ton ? (m ? DUR : MOLL)[k] : 0;
  return { bpm: Math.round(b), exakt: b, selbst: !!selbst, nr, seite: m ? 'B' : 'A', rad: ton ? nr + (m ? 'B' : 'A') : '', ton: ton ? (m ? TON : TONM)[k] : '' };
}
const frisch = x => Math.abs(x) > Date.now() / DAY - NOCHMAL;
/** Fertig: Werte da, oder es ist gerade nichts mehr zu erwarten */
export const known = uri => { const id = idOf(uri), x = memo[id]; return Array.isArray(x) || (frisch(x) && !offen.has(id)); };
/** Fehlendes holen, vierzig auf einmal. onUpdate kommt nach jedem Paket, vorn: was gerade zu sehen ist, geht vor */
export async function want(tracks, onUpdate, vorn = true) {
  await loadTempo(); const ts = tracks.filter(t => idOf(t.uri) && !Array.isArray(memo[idOf(t.uri)])), l = ts.filter(t => !frisch(memo[idOf(t.uri)])).map(t => idOf(t.uri));
  // Fürs Messen vormerken. Das iPhone lädt nur für überschaubare Seiten Hörproben, die ganze Mediathek kommt in Tagesportionen
  const neu = ts.filter(t => t.name && t.artists && !(memo[idOf(t.uri)] < 0 && frisch(memo[idOf(t.uri)]))).slice(0, IS_IOS ? (vorn && tracks.length <= 60 ? 60 : 0) : vorn ? 500 : portion()), alt = vorn ? [...offen] : [];
  if (vorn) offen.clear(); neu.forEach(t => offen.set(idOf(t.uri), t)); alt.forEach(([k, t]) => offen.has(k) || offen.set(k, t));
  if (!l.length) { if (!neu.length) return false; if (onUpdate) listeners.add(onUpdate); if (!running) messPump(); return true; }
  if (vorn) { const alt = [...queue]; queue.clear(); l.forEach(x => queue.add(x)); alt.forEach(x => queue.add(x)); } else l.forEach(x => queue.add(x));
  if (onUpdate) listeners.add(onUpdate); pump(); return true;
}
/** Hintergrundarbeit abbrechen, wenn die Seite verlassen wird */
export const stop = () => { queue.clear(); offen.clear(); listeners.clear(); };
/** Höchstens 300 Messungen am Tag für die ganze Mediathek */
const portion = () => { const d = new Date().toDateString(), x = JSON.parse(localStorage.getItem('pk.gemessen') || '{}'); return x.d === d ? Math.max(0, 300 - x.n) : 300; };
const zaehle = () => { const d = new Date().toDateString(), x = JSON.parse(localStorage.getItem('pk.gemessen') || '{}'); localStorage.setItem('pk.gemessen', JSON.stringify({ d, n: x.d === d ? x.n + 1 : 1 })); };
let misst = false;
async function messPump() {
  if (misst) return; misst = true; let fehl = 0;
  while (offen.size && !running) {
    const [id, t] = offen.entries().next().value; if (Array.isArray(memo[id])) { offen.delete(id); continue; }
    const viele = t.album?.name && [...offen.values()].filter(x => x.album?.name === t.album.name).length > 2;
    try { const u = await finde(t, viele); memo[id] = (u && await miss(u)) || -Math.floor(Date.now() / DAY); offen.delete(id); fehl = 0; zaehle(); save(); listeners.forEach(f => f()); }
    catch (e) { console.warn('Messen: ' + e.message); if (++fehl > 3) { offen.clear(); break; } offen.delete(id); if (fehl < 2) offen.set(id, t); await sleep(20000 * fehl); }
  }
  misst = false; if (!running) fertig();
}
const fertig = () => { const f = [...listeners]; listeners.clear(); f.forEach(x => x()); };
async function pump() {
  if (running) return; running = true; let fehl = 0;
  while (queue.size) {
    if (wait > Date.now()) await sleep(Math.min(30000, wait - Date.now())); const l = [...queue].slice(0, 40); if (!l.length) break;
    const r = await fetch(API + l.join(), { signal: AbortSignal.timeout(15000) }).catch(() => null), j = r?.ok ? await r.json().catch(() => null) : null;
    if (!j?.content) { if (++fehl > 3) { tempo.error = true; queue.clear(); break; } wait = Date.now() + 1000 * (+r?.headers.get('retry-after') || 3 * fehl); continue; }
    fehl = 0; tempo.error = false; const now = Math.floor(Date.now() / DAY); l.forEach(x => { queue.delete(x); memo[x] = now; });
    j.content.forEach(x => { const id = /(\w{22})$/.exec(x.href || '')?.[1]; if (id && x.tempo > 0) memo[id] = [Math.round(x.tempo * 10) / 10, x.key ?? -1, x.mode ? 1 : 0]; });
    save(); listeners.forEach(f => f()); await sleep(450);
  }
  running = false; if (misst) return; if (offen.size) { listeners.forEach(f => f()); messPump(); } else fertig();
}
/** Prozent, um die b schneller oder langsamer laufen müsste. Doppeltes und halbes Tempo zählen mit (87 passt zu 174) */
export const pitch = (a, b) => [1, 2, 0.5].map(f => (a / (b * f) - 1) * 100).sort((x, y) => Math.abs(x) - Math.abs(y))[0];
/** Passt die Tonart? 3 gleich, 2 Nachbar auf dem Rad oder Dur/Moll-Partner, 0 nein */
export function harmonie(a, b) { if (!a?.nr || !b?.nr) return 0; if (a.rad === b.rad) return 3; if (a.nr === b.nr) return 2; const d = Math.abs(a.nr - b.nr); return a.seite === b.seite && (d === 1 || d === 11) ? 2 : 0; }
/** Reihenfolge: erst Tempo, dann Tonart; ohne Angabe ans Ende */
export const nachTempo = (a, b) => { const x = of(a.uri), y = of(b.uri); return !x - !y || (x ? x.exakt - y.exakt || x.nr - y.nr : 0); };
export const nachTon = (a, b) => { const x = of(a.uri), y = of(b.uri), v = z => !z ? 999 : z.nr ? z.nr * 2 + (z.seite === 'B') : 998; return v(x) - v(y) || (x && y ? x.exakt - y.exakt : 0); };
