// Ein Verlauf für alle Geräte. Spotify selbst verrät nur die letzten 50 Titel, den Rest tauschen Mac und iPhone über die private Playlist „⭐ Verlauf“ aus.
// Die Playlist kennt nur, wann ein Titel eingetragen wurde. Wird etwas später nachgetragen, steht das Ende des Schwungs in der Beschreibung (Platz:Minuten, Basis 36).
// Davor kann ein kurzer Vermerk stehen, bis wann Neues schon gesehen ist (n=…, js/neu.js).
import { NOTES } from './config.js';
import { api, resting, knapp } from './spotify.js';
import { lib, createList, updateList, slimAlbum, slimTrack } from './library.js';
import { hist, merge, unsent, shared } from './history.js';

const TAG = 'Plattenkiste-Verlauf: ', MIN = 6e4, LATE = 45 * MIN, GAP = 90 * MIN, FULL = 3000;
const box = () => lib.playlists.find(p => p.owner === lib.me?.id && p.name === NOTES.verlauf);
const marks = p => new Map(((p.desc || '').startsWith(TAG) ? p.desc.slice(TAG.length).split(',') : []).filter(x => /^[0-9a-z]+:[0-9a-z]+$/.test(x)).map(x => x.split(':').map(y => parseInt(y, 36))));
let extra = null; const note = p => (p.desc || '').startsWith(TAG) ? p.desc.slice(TAG.length).split(',').find(x => x.startsWith('n=')) || '' : '';
/** Vermerk, der im selben Text mitreist. o: { raus() → 'n=…', rein('n=…') } */
export const beilage = o => { extra = o; };
export const vermerk = () => extra?.raus() || '', nimmVermerk = n => extra?.rein(n);
const text = (m, n) => { let d = ''; for (const [k, v] of [...m].reverse()) { const s = k.toString(36) + ':' + v.toString(36); if (TAG.length + n.length + d.length + s.length + 2 > 290) break; d = d ? s + ',' + d : s; } return TAG + [n, d].filter(Boolean).join(','); };
const slim = t => { const a = t.album?.id ? slimAlbum(t.album) : null; return { ...slimTrack(t), artists: (t.artists || []).map(x => ({ id: x.id, name: x.name })), album: { id: a?.id || '', name: a?.name || '', total: a?.total || 0 }, img: a?.img || '' }; };
/** Startzeiten eines Schwungs rückwärts aus den Längen: der letzte Titel war beim Eintragen gerade zu Ende */
export function times(items, late) {
  const out = []; let end = 0, at = '';
  for (let i = items.length - 1; i >= 0; i--) {
    const { pos, added, ms } = items[i]; if (!end || added !== at || late.has(pos + 1)) { let s = pos; while (!late.has(s) && items[s - items[0].pos - 1]?.added === added) s--; end = late.has(s) ? late.get(s) * MIN : Date.parse(added); }
    at = added; end -= ms; out.unshift(end);
  }
  return out;
}
async function read(p) {
  if (hist.box?.id !== p.id || hist.box.seen > p.total) hist.box = { id: p.id, seen: Math.max(0, p.total - 1000) };
  const items = []; for (let more = hist.box.seen < p.total; more;) {
    const r = await api(`/playlists/${p.id}/items?limit=100&offset=${hist.box.seen}`, { bg: 'sync' }); (r.items || []).forEach((x, i) => { const t = x.item || x.track; items.push({ pos: hist.box.seen + i, added: x.added_at || new Date().toISOString(), ms: t?.duration_ms || 0, t }); });
    hist.box.seen += r.items?.length || 0; p.total = r.total ?? p.total; more = !!r.items?.length && hist.box.seen < p.total;
  }
  if (!items.length) return false; const at = times(items, marks(p));
  return merge(items.map((x, i) => x.t?.type === 'track' && x.t.uri ? { t: at[i], ...slim(x.t), g: 1 } : null).filter(Boolean));
}
async function write(p, late) {
  let l = unsent(Date.now() - 14 * 864e5); if (!l.length) return;
  if (knapp() && l[0].t > Date.now() - 216e5) return; // Kontingent fast leer: Crates und Lieblinge gehen vor, der Verlauf reist gesammelt nach
  p ||= await createList(NOTES.verlauf, TAG);
  if (p.total > FULL) { await api(`/playlists/${p.id}/items`, { method: 'PUT', body: { uris: [] }, bg: 'sync' }); p.total = 0; hist.box = { id: p.id, seen: 0 }; p.desc = TAG + note(p); }
  const groups = []; l.forEach(x => { const g = groups.at(-1), y = g?.at(-1); if (!g || g.length > 99 || x.t - y.t - y.ms > GAP) groups.push([x]); else g.push(x); });
  const m = marks(p), before = m.size;
  for (const g of groups.slice(-20)) {
    const end = Math.min(Date.now(), g.at(-1).t + g.at(-1).ms); if (Date.now() - end > (late ? 10 * MIN : LATE)) { if (!late) continue; m.set(p.total, Math.round(end / MIN)); }
    await api(`/playlists/${p.id}/items`, { method: 'POST', body: { uris: g.map(x => x.uri) }, bg: 'sync' }); p.total += g.length; shared(g);
  }
  if (late) shared(l); // was nicht mehr hineinpasst, bleibt auf diesem Gerät
  if (m.size !== before) await updateList(p, NOTES.verlauf, text(m, extra?.raus() || note(p)));
}
let anders = () => false; /** Reist der Verlauf über den gemeinsamen Merkzettel (js/wolke.js), bleibt Spotify unbehelligt */
export const ueberWolke = f => { anders = f; };
let job = null;
/** full: nach einem Abgleich, dann ist die Liste der Playlists frisch. Sonst nur gerade Gehörtes losschicken. Gibt true zurück, wenn etwas dazukam */
export const share = full => job ||= (async () => {
  if (anders() || !lib.me || resting() || hist.denied) return false; const p = box(), got = full && p ? await read(p) : false; if (p && note(p)) extra?.rein(note(p));
  if (full || p) await write(p, full); const n = extra?.raus(); if (full && p && n && n !== note(p)) await updateList(p, NOTES.verlauf, text(marks(p), n)); return got;
})().finally(() => { job = null; });
export async function wipe() { const p = box(); if (p?.total) { await api(`/playlists/${p.id}/items`, { method: 'PUT', body: { uris: [] } }); p.total = 0; } hist.box = p ? { id: p.id, seen: 0 } : null; }
