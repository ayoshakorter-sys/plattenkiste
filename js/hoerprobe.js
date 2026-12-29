// Tempo und Tonart für Titel, die ReccoBeats nicht kennt: Hörprobe von Apple laden, auf dem Gerät ausrechnen (js/messen.js), wieder vergessen.
import { norm, sleep } from './util.js';
import { songs, ruhe } from './apple.js';

const RATE = 22050, TAKT = 4000; // Apple erlaubt etwa 20 Suchen in der Minute, der Rest bleibt fürs Stöbern
const eng = s => norm(s).replace(/\s*[([](feat|ft|with)\b.*?[)\]]/g, '').replace(/\s-\s(feat|ft)\b.*$/, '').replace(/[^\p{L}\p{N}]+/gu, '');
const wer = s => Array.isArray(s) ? s.map(a => a.name).join(', ') : s || '';
const cache = new Map(); // Künstler|Titel → [{ url, ms }], damit ein Album mit einer Suche auskommt
const getan = new Set(); let last = 0;

async function suche(term, limit) {
  await sleep(Math.max(0, last + TAKT - Date.now(), ruhe() + 1500 - Date.now())); last = Date.now();
  for (const x of await songs(term, limit)) { const k = eng(x.trackName), l = cache.get(k) || []; if (!l.some(y => y.url === x.previewUrl)) l.push({ url: x.previewUrl, ms: x.trackTimeMillis, who: norm(x.artistName) }); cache.set(k, l); }
  if (cache.size > 3000) cache.clear();
}
/** Passt Name, Künstler und Länge? Andere Fassungen (Live, Remix) haben ein anderes Tempo */
function treffer(t) {
  const names = wer(t.artists).split(', ').map(norm).filter(Boolean), l = (cache.get(eng(t.name)) || []).filter(x => names.some(n => x.who.includes(n) || (n.length > 3 && n.includes(x.who))) && (!t.ms || !x.ms || Math.abs(x.ms - t.ms) < 5000));
  return l.sort((a, b) => Math.abs(a.ms - t.ms) - Math.abs(b.ms - t.ms))[0]?.url || '';
}
/** viele: von diesem Album fehlen mehrere Titel, dann zuerst das ganze Album suchen */
export async function finde(t, viele) {
  let u = treffer(t); if (u) return u; const main = wer(t.artists).split(', ')[0];
  const alb = `${main} ${t.album?.name}`;
  if (viele && t.album?.name && !getan.has(alb)) { getan.add(alb); await suche(alb, 60); u = treffer(t); if (u) return u; }
  await suche(`${main} ${t.name.replace(/\s[-–]\s/g, ' ')}`, 15); return treffer(t);
}

let worker, jobs = new Map(), nr = 0;
function rechne(x) {
  if (!worker) { worker = new Worker(new URL('./messen.js', import.meta.url), { type: 'module' }); worker.onmessage = e => { jobs.get(e.data.id)?.(e.data.r); jobs.delete(e.data.id); }; worker.onerror = () => { jobs.forEach(f => f(null)); jobs.clear(); worker = null; }; }
  return new Promise(res => { const id = ++nr; jobs.set(id, res); setTimeout(() => { if (jobs.delete(id)) res(null); }, 30000); worker.postMessage({ id, x }, [x.buffer]); });
}
/** [BPM, Tonart, Dur, 1] oder null, wenn kein klarer Takt da ist */
export async function miss(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('Hörprobe: ' + r.status);
  const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, b = await new C(1, 1, RATE).decodeAudioData(await r.arrayBuffer()), x = new Float32Array(b.length);
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] += d[i] / b.numberOfChannels; }
  const m = b.duration > 8 ? await rechne(x) : null; return m?.sicher ? [m.bpm, m.ton.key, m.ton.mode, 1] : null;
}
