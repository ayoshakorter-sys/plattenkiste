// Tempo und Tonart zu Spotify-Titeln, aus ReccoBeats (offen, ohne Schlüssel). Einmal gefragt, bleibt es auf dem Gerät.
import { db, sleep } from './util.js';

const API = 'https://api.reccobeats.com/v1/audio-features?ids=', DAY = 864e5, NOCHMAL = 45;
let memo = {}, ready, saveT, wait = 0; // Titelnummer → [BPM, Tonart 0–11, Dur 1 / Moll 0], Unbekanntes als Zahl: Tag der Nachfrage
const queue = new Set(), listeners = new Set(); let running = false;
export const tempo = { left: () => queue.size, error: false };
export const loadTempo = () => ready ||= db.get('tempo').then(x => { memo = x || {}; }).catch(() => {});
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => db.set('tempo', memo).catch(() => {}), 1500); };
export const idOf = uri => /^spotify:track:(\w{22})$/.exec(uri || '')?.[1] || '';
// Camelot-Rad, wie es rekordbox und Traktor zeigen: Moll A, Dur B
const DUR = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1], MOLL = [5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10];
const TON = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], TONM = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm']; // international, wie in rekordbox
/** { bpm, exakt, rad: „8A“, nr, seite, ton: „Am“ } oder null */
export function of(uri) {
  const x = memo[idOf(uri)]; if (!Array.isArray(x)) return null; const [b, k, m] = x, ton = k >= 0, nr = ton ? (m ? DUR : MOLL)[k] : 0;
  return { bpm: Math.round(b), exakt: b, nr, seite: m ? 'B' : 'A', rad: ton ? nr + (m ? 'B' : 'A') : '', ton: ton ? (m ? TON : TONM)[k] : '' };
}
export const known = uri => { const x = memo[idOf(uri)]; return Array.isArray(x) || x > Date.now() / DAY - NOCHMAL; };
/** Fehlendes holen, vierzig auf einmal. onUpdate kommt nach jedem Paket, vorn: was gerade zu sehen ist, geht vor */
export async function want(uris, onUpdate, vorn = true) {
  await loadTempo(); const l = uris.filter(u => idOf(u) && !known(u)).map(idOf); if (!l.length) return false;
  if (vorn) { const alt = [...queue]; queue.clear(); l.forEach(x => queue.add(x)); alt.forEach(x => queue.add(x)); } else l.forEach(x => queue.add(x));
  if (onUpdate) listeners.add(onUpdate); pump(); return true;
}
/** Hintergrundarbeit abbrechen, wenn die Seite verlassen wird */
export const stop = () => { queue.clear(); listeners.clear(); };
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
  running = false; const f = [...listeners]; listeners.clear(); f.forEach(x => x());
}
/** Prozent, um die b schneller oder langsamer laufen müsste. Doppeltes und halbes Tempo zählen mit (87 passt zu 174) */
export const pitch = (a, b) => [1, 2, 0.5].map(f => (a / (b * f) - 1) * 100).sort((x, y) => Math.abs(x) - Math.abs(y))[0];
/** Passt die Tonart? 3 gleich, 2 Nachbar auf dem Rad oder Dur/Moll-Partner, 0 nein */
export function harmonie(a, b) { if (!a?.nr || !b?.nr) return 0; if (a.rad === b.rad) return 3; if (a.nr === b.nr) return 2; const d = Math.abs(a.nr - b.nr); return a.seite === b.seite && (d === 1 || d === 11) ? 2 : 0; }
/** Reihenfolge: erst Tempo, dann Tonart; ohne Angabe ans Ende */
export const nachTempo = (a, b) => { const x = of(a.uri), y = of(b.uri); return !x - !y || (x ? x.exakt - y.exakt || x.nr - y.nr : 0); };
export const nachTon = (a, b) => { const x = of(a.uri), y = of(b.uri), v = z => !z ? 999 : z.nr ? z.nr * 2 + (z.seite === 'B') : 998; return v(x) - v(y) || (x && y ? x.exakt - y.exakt : 0); };
