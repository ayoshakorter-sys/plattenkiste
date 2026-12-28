// Eigene, sortierbare Warteschlange. Spotify kann seine nur ergänzen, nicht umsortieren. Deshalb wird immer
// nur der nächste Titel an Spotify übergeben, der Rest bleibt hier. Am iPhone geht alles direkt an Spotify,
// weil die App dort im Hintergrund schläft.
import { IS_IOS } from './config.js';
import { api } from './spotify.js';
import { player, play, playList, skip, onStart, sync } from './player.js';
import { db, sleep } from './util.js';

export const queue = { list: [], pushed: null, after: [], sent: [], managed: !IS_IOS }; // sent: am iPhone direkt an Spotify gegebene Titel
let last, busy = false, changed = () => {}, kept = false; // kept: der Nutzer wollte sie schon behalten
const save = () => db.set('queue', { list: queue.list, pushed: queue.pushed, sent: queue.sent });
export async function loadQueue(cb) { changed = cb; const q = await db.get('queue'); if (q) Object.assign(queue, queue.managed ? { list: q.list || [], pushed: q.pushed || null } : { sent: q.sent || [] }); }
const slim = t => ({ uri: t.uri, name: t.name, ms: t.duration_ms ?? t.ms, artists: Array.isArray(t.artists) ? t.artists.map(a => a.name).join(', ') : t.artists, aid: t.aid || t.artists?.[0]?.id, album: t.album && { id: t.album.id, name: t.album.name, img: t.album.img || t.album.images?.at(-1)?.url || '' } });
// Spotify ersetzt Titel manchmal durch eine andere Fassung, deshalb zählt auch gleicher Name
const same = (a, b) => a && b && (a.uri === b.uri || (a.name === b.name && a.album?.name === b.album?.name));
const post = uri => api('/me/player/queue?uri=' + encodeURIComponent(uri) + (player.device?.id ? '&device_id=' + player.device.id : ''), { method: 'POST' });

export async function fetchQueue() { const r = await api('/me/player/queue'); queue.after = (r?.queue || []).filter(t => t?.type === 'track').map(slim); return queue.after; }

/** Bei jeder Player-Änderung: ist der übergebene Titel dran oder weg, den nächsten übergeben. */
export async function advance() {
  if (!queue.managed && player.track && last !== player.track.uri) { last = player.track.uri; const i = queue.sent.findIndex(t => same(t, player.track)); if (i >= 0) { queue.sent.splice(0, i + 1); save(); } }
  if (!queue.managed || busy || !player.track || !player.device || (!queue.list.length && !queue.pushed)) return;
  const moved = last !== player.track.uri;
  if (!moved && (queue.pushed || !queue.list.length)) return;
  busy = true;
  try {
    last = player.track.uri;
    if (queue.pushed && (same(queue.pushed, player.track) || !(await fetchQueue()).some(t => same(t, queue.pushed)))) queue.pushed = null;
    if (!queue.pushed && queue.list.length) { await post(queue.list[0].uri); queue.pushed = queue.list.shift(); }
    await save();
  } catch { last = null; await sleep(3000); } finally { busy = false; changed(); }
}
/** Gibt zurück, ob eingereiht (true) oder gleich abgespielt wurde (false). */
export async function enqueue(tracks, next) {
  if (!tracks.length) return true;
  if (!player.device || !player.track) { await playList(tracks.map(t => t.uri), { intern: true }); return false; }
  kept = false;
  if (queue.managed) { const s = tracks.map(slim); next ? queue.list.unshift(...s) : queue.list.push(...s); await save(); await advance(); }
  else for (const t of tracks.slice(0, 100)) { await post(t.uri); queue.sent.push(slim(t)); await save(); }
  changed();
  return true;
}
export async function moveQueue(from, to) { const [t] = queue.list.splice(from, 1); queue.list.splice(to > from ? to - 1 : to, 0, t); await save(); changed(); }
export async function dropQueue(i) { queue.list.splice(i, 1); await save(); changed(); }
export async function clearQueue() { queue.list = []; await save(); changed(); }

// ---------- Wie bei Spotify ----------
/** Eigene Titel, die schon bei Spotify liegen. Sie stehen dort immer ganz vorn. */
async function waiting() {
  const mine = queue.managed ? (queue.pushed ? [queue.pushed] : []) : queue.sent; if (!mine.length || !player.device) return 0;
  const l = await fetchQueue().catch(() => null); if (!l) return queue.managed ? 1 : 0;
  let n = 0; while (n < l.length && n < 40 && mine.some(t => same(t, l[n]))) n++; return n;
}
/** Etwas Neues startet, während noch Eingereihtes wartet: behalten (kommt nach dem ersten Titel) oder leeren? fragen(n) antwortet 'keep', 'clear' oder ''. */
export function askBefore(fragen) {
  onStart(async () => {
    if (kept || !(queue.list.length || queue.pushed || queue.sent.length)) return true;
    let there = await waiting(); const n = queue.list.length + there;
    if (!n) { queue.pushed = null; queue.sent = []; await save(); return true; }
    const a = await fragen(n); if (!a) return false; if (a === 'keep') { kept = true; return true; }
    // Aus Spotifys eigener Warteschlange lässt sich nichts löschen. Übersprungen ist es aber weg, bevor das Neue startet.
    busy = true;
    try { queue.list = []; there = await waiting(); if (there) { const an = await skip(there, true); setTimeout(an, 1500); } queue.pushed = null; queue.sent = []; await save(); }
    finally { busy = false; changed(); }
    return true;
  });
}
/** Klick auf einen eingereihten Titel: dorthin springen, was davor stand fällt weg, danach geht es normal weiter. i = -1 ist der schon übergebene. */
export async function jumpTo(i) {
  busy = true;
  try {
    let n = await waiting(); const t = queue.list[i];
    if (t) { await post(t.uri); n++; queue.list = queue.list.slice(i + 1); }
    queue.pushed = null; await save(); await skip(Math.max(1, n)); last = null;
  } finally { busy = false; changed(); }
  await sync(); await advance(); await fetchQueue().catch(() => {}); changed();
}
/** Klick auf einen Titel unter „Danach“: im laufenden Album oder der Playlist dorthin, Eingereihtes bleibt */
export async function jumpAfter(i) {
  const l = rest(), t = l[i]; if (!t) return;
  if (!queue.managed) { await skip(queue.after.indexOf(t) + 1); return sync(); }
  const c = /:(album|playlist):/.test(player.context || '') ? player.context : null;
  return c ? play(c, { uri: t.uri, intern: true }) : playList(l.slice(i).map(x => x.uri), { intern: true });
}
export const rest = () => { const a = [...queue.after], i = a.findIndex(t => same(t, queue.pushed)); if (i >= 0) a.splice(i, 1); return a; };
