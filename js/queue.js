// Eigene, sortierbare Warteschlange. Spotify kann seine nur ergänzen, nicht umsortieren. Deshalb wird immer
// nur der nächste Titel an Spotify übergeben, der Rest bleibt hier. Am iPhone geht alles direkt an Spotify,
// weil die App dort im Hintergrund schläft.
import { IS_IOS } from './config.js';
import { api } from './spotify.js';
import { player, playList } from './player.js';
import { db, sleep } from './util.js';

export const queue = { list: [], pushed: null, after: [], managed: !IS_IOS };
let last, busy = false, changed = () => {};
const save = () => db.set('queue', { list: queue.list, pushed: queue.pushed });
export async function loadQueue(cb) { changed = cb; const q = await db.get('queue'); if (q && queue.managed) Object.assign(queue, q); }
const slim = t => ({ uri: t.uri, name: t.name, ms: t.duration_ms ?? t.ms, artists: Array.isArray(t.artists) ? t.artists.map(a => a.name).join(', ') : t.artists, aid: t.aid || t.artists?.[0]?.id, album: t.album && { id: t.album.id, name: t.album.name, img: t.album.img || t.album.images?.at(-1)?.url || '' } });
// Spotify ersetzt Titel manchmal durch eine andere Fassung, deshalb zählt auch gleicher Name
const same = (a, b) => a && b && (a.uri === b.uri || (a.name === b.name && a.album?.name === b.album?.name));
const post = uri => api('/me/player/queue?uri=' + encodeURIComponent(uri) + (player.device?.id ? '&device_id=' + player.device.id : ''), { method: 'POST' });

export async function fetchQueue() { const r = await api('/me/player/queue'); queue.after = (r?.queue || []).filter(t => t?.type === 'track').map(slim); return queue.after; }

/** Bei jeder Player-Änderung: ist der übergebene Titel dran oder weg, den nächsten übergeben. */
export async function advance() {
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
  if (!player.device || !player.track) { await playList(tracks.map(t => t.uri)); return false; }
  if (queue.managed) { const s = tracks.map(slim); next ? queue.list.unshift(...s) : queue.list.push(...s); await save(); await advance(); }
  else for (const t of tracks.slice(0, 100)) await post(t.uri);
  changed();
  return true;
}
export async function moveQueue(from, to) { const [t] = queue.list.splice(from, 1); queue.list.splice(to > from ? to - 1 : to, 0, t); await save(); changed(); }
export async function dropQueue(i) { queue.list.splice(i, 1); await save(); changed(); }
export async function clearQueue() { queue.list = []; await save(); changed(); }
export const rest = () => { const a = [...queue.after], i = a.findIndex(t => same(t, queue.pushed)); if (i >= 0) a.splice(i, 1); return a; };
