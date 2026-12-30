// Kleine Merklisten, die auf allen Geräten gleich sind: kurze Kennungen in der Beschreibung privater, leerer Playlists.
import { NOTES } from './config.js';
import { lib, createList, updateList, onRef, queueRef, pending } from './library.js';

const TAG = 'Plattenkiste-Liste: ', MAX = 290;
const boxes = k => lib.playlists.filter(p => p.owner === lib.me?.id && p.name === NOTES[k]);
const base = k => new Map(boxes(k).flatMap(p => (p.desc || '').startsWith(TAG) ? p.desc.slice(TAG.length).split(',').filter(Boolean).map(x => x.split('=')) : []).map(([id, v]) => [id, v || '']));
/** Map: Kennung → Wert, samt Änderungen, die Spotify noch nicht kennt */
export function list(k) { const m = base(k); pending('merk').filter(o => o.c === k).forEach(o => { if (o.v) m.set(o.id, o.a || ''); else m.delete(o.id); }); return m; }
/** value null: entfernen */
export async function put(k, id, value) {
  if (!/^[\w-]+$/.test(id) || !/^[\w.-]*$/.test(value ?? '')) throw new Error('Das lässt sich nicht merken.');
  const old = base(k); await queueRef('merk', id, value !== null, value === null ? old.has(id) : old.get(id) === value, value, k);
}
onRef('merk', async o => {
  const m = list(o.c); if (o.v) m.set(o.id, o.a || ''); else m.delete(o.id);
  const parts = ['']; for (const [id, v] of m) { const s = id + (v ? '=' + v : ''), last = parts.at(-1); if (last && TAG.length + last.length + s.length + 1 > MAX) parts.push(s); else parts[parts.length - 1] = last ? last + ',' + s : s; }
  const have = boxes(o.c); for (let i = 0; i < Math.max(parts.length, have.length); i++) { const d = TAG + (parts[i] || ''); if (!have[i]) await createList(NOTES[o.c], d); else if (have[i].desc !== d) await updateList(have[i], NOTES[o.c], d); }
});
