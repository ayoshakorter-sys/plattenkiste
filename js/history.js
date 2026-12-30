// Wiedergabeverlauf: was hier lief, merkt sich die App selbst; was auf anderen Geräten lief, kommt von Spotify dazu (die letzten 50 Titel).
import { api, paused } from './spotify.js';
import { slimAlbum, seed } from './library.js';
import { db } from './util.js';

export const hist = { list: [], denied: false, at: 0, from: 0 }; // list: neueste zuerst
const MAX = 6000;
export const loadHistory = async () => { Object.assign(hist, await db.get('hist') || {}); stat = await db.get('stat') || null; if (!stat) { stat = { from: hist.list.at(-1)?.t || Date.now(), m: {} }; count(hist.list); } };
// ---- Rückblick: der Verlauf ist begrenzt, deshalb zählt jeder Monat für sich mit ----
let stat = { from: 0, m: {} };
const month = t => new Date(t).toLocaleDateString('sv').slice(0, 7);
function count(items) {
  for (const x of items) {
    const m = stat.m[month(x.t)] ||= { n: 0, ms: 0, h: Array(24).fill(0), ar: {}, al: {}, tr: {} }, a = x.artists[0], k = (a?.name || '') + '|' + x.name;
    m.n++; m.ms += x.ms || 0; m.h[new Date(x.t).getHours()]++;
    if (a?.name) (m.ar[a.name] ||= [0, a.id || ''])[0]++;
    if (x.album?.id) (m.al[x.album.id] ||= [0, x.album.name, a?.name || '', x.img || '', a?.id || ''])[0]++;
    (m.tr[k] ||= [0, x.name, a?.name || '', x.uri, x.album?.id || '', x.img || '', x.ms])[0]++; stat.from = Math.min(stat.from || x.t, x.t);
  }
  db.set('stat', stat).catch(() => {});
}
/** Wie oft lief ein Album insgesamt? key(Künstler, Album) → Stücke */
export function albumPlays(key) { const n = new Map(); for (const m of Object.values(stat.m)) for (const [c, name, artist] of Object.values(m.al)) { const k = key(artist, name); n.set(k, (n.get(k) || 0) + c); } return n; }
export const months = () => Object.keys(stat.m).sort().reverse();
/** Rückblick auf einen Monat („2026-12“), ein Jahr („2026“) oder alles („“) */
export function review(p) {
  const r = { n: 0, ms: 0, h: Array(24).fill(0), from: stat.from }, sum = { ar: new Map(), al: new Map(), tr: new Map() };
  for (const [k, m] of Object.entries(stat.m)) if (k.startsWith(p)) { r.n += m.n; r.ms += m.ms; m.h.forEach((v, i) => { r.h[i] += v; }); for (const t of ['ar', 'al', 'tr']) for (const [id, v] of Object.entries(m[t])) { const e = sum[t].get(id); if (e) e[0] += v[0]; else sum[t].set(id, [...v]); } }
  for (const t of ['ar', 'al', 'tr']) r[t] = [...sum[t]].sort((a, b) => b[1][0] - a[1][0]); return r;
}
const persist = () => db.set('hist', { list: hist.list, denied: hist.denied, at: hist.at, from: hist.from, box: hist.box, probe: hist.probe }).catch(() => {});
const NEAR = 6 * 36e5; // so ungenau dürfen Zeiten vom anderen Gerät sein (g)
/** Derselbe Titel zur selben Zeit: Spotify meldet das Ende, die App den Anfang */
const twin = (a, b) => a.uri === b.uri && Math.abs(a.t - b.t) < (a.g || b.g ? NEAR : a.ms + 5 * 60000);
function add(items) {
  const news = items.filter((x, i) => x.t > hist.from && !hist.list.some(y => twin(x, y)) && !items.slice(0, i).some(y => twin(x, y))); if (!news.length) return false;
  hist.list = [...news, ...hist.list].sort((a, b) => b.t - a.t).slice(0, MAX); persist(); count(news); return true;
}
// ---- Austausch mit den anderen Geräten (js/verlauf.js): s heißt, der Eintrag steht schon in der gemeinsamen Liste ----
export const unsent = since => hist.list.filter(x => !x.s && x.t > since && /^spotify:track:\w{22}$/.test(x.uri)).sort((a, b) => a.t - b.t);
export const shared = l => { l.forEach(x => { x.s = 1; }); return persist(); };
export function merge(items) {
  const used = new Set(), news = [];
  for (const x of items) { let y = null; for (const z of hist.list) if (z.uri === x.uri && !used.has(z) && Math.abs(z.t - x.t) < NEAR && (!y || Math.abs(z.t - x.t) < Math.abs(y.t - x.t))) y = z; if (y) { used.add(y); y.s = 1; } else if (x.t > hist.from) news.push({ ...x, s: 1 }); }
  if (news.length) { hist.list = [...news, ...hist.list].sort((a, b) => b.t - a.t).slice(0, MAX); count(news); } persist(); return news.length > 0;
}
let timer, last;
/** Bei jeder Änderung im Player aufrufen. Ein Titel zählt nach 20 Sekunden. probe: es wird nur reingehört (js/needle.js), das zählt nicht als gehört */
export function watch(player, onUpdate, probe) {
  const t = player.track; if (t && probe) { const p = hist.probe ||= []; if (p[0]?.[0] !== t.uri) { p.unshift([t.uri, Date.now()]); p.length = Math.min(p.length, 60); } }
  const key = t && player.playing && !probe ? t.uri : ''; if (key === last) return;
  last = key; clearTimeout(timer); if (!key) return;
  timer = setTimeout(() => { if (player.track?.uri === key && last === key && add([{ t: Date.now() - 20000, uri: t.uri, name: t.name, ms: t.ms, artists: t.artists, album: t.album, img: t.img }])) onUpdate(); }, 20000);
}
/** Verlauf anderer Geräte nachladen, höchstens alle zehn Minuten eine Anfrage */
export async function pull(force) {
  if (!force && (hist.denied || paused() || Date.now() - hist.at < 10 * 60000)) return false;
  hist.at = Date.now();
  try {
    const r = await api('/me/player/recently-played?limit=50'); hist.denied = false;
    return add((r?.items || []).filter(x => x.track?.uri && !(hist.probe || []).some(([u, t]) => u === x.track.uri && Math.abs(Date.parse(x.played_at) - t) < 12e4)).map(({ track: t, played_at }) => {
      const a = t.album?.id ? slimAlbum(t.album) : null; if (a) seed([a]);
      return { t: Date.parse(played_at), uri: t.uri, name: t.name, ms: t.duration_ms, artists: t.artists.map(x => ({ id: x.id, name: x.name })), album: { id: a?.id || '', name: a?.name || '', total: a?.total || 0 }, img: a?.img || '' };
    }));
  } catch (e) { if (e.status === 403 || e.status === 401) hist.denied = true; else if (e.auth) throw e; return false; } finally { persist(); }
}
export const allowAgain = () => { hist.denied = false; hist.at = 0; return persist(); };
/** auch: den Rückblick dazu. Sonst bleiben die Monatszahlen stehen */
export const clearHistory = auch => { hist.list = []; hist.from = Date.now(); if (auch) { stat = { from: Date.now(), m: {} }; db.set('stat', stat).catch(() => {}); } return persist(); };
// ---------- Sicherung (js/sicherung.js) ----------
export const sichern = () => ({ list: hist.list.map(({ s, ...x }) => x), stat });
/** Aus einer Sicherung: Fehlendes kommt dazu, doppelt gezählt wird nichts. Bei jedem Monat gilt der vollere Stand */
export async function zurueck(b) {
  let n = 0; const l = (Array.isArray(b?.list) ? b.list : []).filter(x => x?.t > 0 && x.uri && x.name && Array.isArray(x.artists)), da = new Map(); hist.list.forEach(x => { const k = x.uri; (da.get(k) || da.set(k, []).get(k)).push(x); });
  const neu = l.filter(x => !(da.get(x.uri) || []).some(y => twin(x, y))); if (neu.length) { hist.list = [...neu, ...hist.list].sort((a, b) => b.t - a.t).slice(0, MAX); n += neu.length; if (hist.from) hist.from = Math.min(hist.from, neu.at(-1).t - 1); await persist(); }
  for (const [k, m] of Object.entries(b?.stat?.m || {})) if (/^\d{4}-\d\d$/.test(k) && m?.n > (stat.m[k]?.n || 0) && Array.isArray(m.h) && m.ar && m.al && m.tr) { stat.m[k] = m; n++; }
  if (b?.stat?.from) stat.from = Math.min(stat.from || Infinity, b.stat.from); await db.set('stat', stat); return n;
}
export const leer = () => !hist.list.length && !Object.keys(stat.m).length && !hist.from;
/** Zuletzt gehörte Alben, jedes einmal */
export const recentAlbums = n => [...new Map([...hist.list].reverse().filter(x => x.album?.id).map(x => [x.album.id, x])).values()].sort((a, b) => b.t - a.t).slice(0, n);
/** Meistgehörtes der letzten Tage: { albums, artists }, jeweils [Eintrag, Anzahl] */
export function most(days) {
  const from = Date.now() - days * 864e5, al = new Map(), ar = new Map(), up = (m, k, v) => { if (!k) return; const e = m.get(k) || [v, 0]; e[1]++; m.set(k, e); };
  hist.list.filter(x => x.t > from).forEach(x => { up(al, x.album?.id, x); up(ar, x.artists[0]?.id, x.artists[0]); });
  const top = m => [...m.values()].sort((a, b) => b[1] - a[1]); return { albums: top(al), artists: top(ar) };
}
