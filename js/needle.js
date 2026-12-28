// Reinhören wie im Plattenladen: Nadel in die Mitte jedes Titels setzen, nach einer halben Minute zum nächsten.
import { player, play, position } from './player.js';
export const needle = { on: false, i: 0, list: [], name: '', id: '' };
const LEN = 25000; let timer, tell = () => {}, ctx = '', busy = false, since = 0;
export const onNeedle = f => { tell = f; };
export function stopNeedle() { if (!needle.on) return; needle.on = false; clearTimeout(timer); tell(); }
async function drop() {
  const me = needle.i, t = needle.list[me]; if (!t) return stopNeedle(); busy = true; tell();
  try { await play(ctx, { intern: true, at: me, pos: Math.min(t.ms * 0.35, Math.max(0, t.ms - LEN - 5000)) }); } catch (e) { stopNeedle(); throw e; } finally { busy = false; }
  if (!needle.on || needle.i !== me) return; since = Date.now(); clearTimeout(timer); timer = setTimeout(() => { if (needle.on) nextNeedle().catch(() => {}); }, LEN);
}
export const nextNeedle = () => { clearTimeout(timer); needle.i++; return drop(); };
/** a: Album mit tracks, uri: seine Adresse bei Spotify */
export function startNeedle(a, uri, id) { clearTimeout(timer); ctx = uri; Object.assign(needle, { on: true, i: 0, list: a.tracks, name: a.name, id }); return drop(); }
/** Hat jemand selbst gedrückt oder etwas anderes gestartet, hört das Springen auf */
export function watchNeedle() { if (needle.on && !busy && Date.now() - since > 4000 && (!player.playing || (player.context && player.context !== ctx) || position() < 1500 && needle.list[needle.i]?.ms > 60000)) stopNeedle(); }
