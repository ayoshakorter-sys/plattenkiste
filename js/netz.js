// Künstler-Netz: wer mit wem gespielt, produziert und Bands geteilt hat (MusicBrainz). Kostet bei Spotify nichts.
import { mb, artistEntry } from './catalog.js';
import { credits, works, cachedCredits } from './credits.js';
import { mbidOf } from './bio.js';
import { who } from './shard.js';
import { db } from './util.js';

const TYPE = { 'member of band': ['Mitglied', 'Band'], subgroup: ['Nebenprojekt', 'Hauptband'], collaboration: ['Projekt', 'Projekt'], 'is person': ['Auch bekannt als', 'Bürgerlich'], 'supporting musician': ['Begleitung', 'Begleitet'], 'instrumental supporting musician': ['Begleitung', 'Begleitet'], 'vocal supporting musician': ['Begleitung', 'Begleitet'], founder: ['Gegründet von', 'Gegründet'], sibling: ['Geschwister', 'Geschwister'], parent: ['Elternteil', 'Kind'], married: ['Verheiratet', 'Verheiratet'], teacher: ['Lehrer', 'Schüler'], 'conductor position': ['Leitung', 'Leitet'] };
let store; const jobs = new Map(), load = async () => store ||= await db.get('netz').catch(() => null) || {};
const keep = () => { Object.entries(store).sort((a, b) => b[1].t - a[1].t).slice(400).forEach(([k]) => delete store[k]); return db.set('netz', store).catch(() => {}); };
/** Direkte Verbindungen: { name, person, l: [{ id, name, x }] }, null bei Störung */
export async function links(id) {
  await load(); const old = store[id]; if (old && old.t > Date.now() - 90 * 864e5) return old; if (jobs.has(id)) return jobs.get(id);
  const p = (async () => {
    const d = await mb(`artist/${id}?inc=artist-rels`, 5); if (!d) return old || null; const m = new Map();
    for (const r of d.relations || []) { const t = TYPE[r.type]; if (!t || !r.artist || r.artist.id === id) continue; const e = m.get(r.artist.id) || m.set(r.artist.id, { id: r.artist.id, name: r.artist.name, x: new Set(), w: 0 }).get(r.artist.id), back = r.direction === 'backward', y = (r.begin || '').slice(0, 4), z = (r.end || '').slice(0, 4);
      // „is person“ zeigt von der Person auf den Künstlernamen
      e.x.add(r.type === 'is person' ? (back ? 'Bürgerlich' : 'Künstlername') : t[back ? 0 : 1]); e.w += r.type === 'member of band' ? 3 : /support/.test(r.type) ? 0.5 : 2; if (y || z) e.y ||= z && z !== y ? `${y || '?'} bis ${z}` : y && !r.ended ? `seit ${y}` : y; }
    store[id] = { t: Date.now(), name: d.name, person: d.type === 'Person', l: [...m.values()].sort((a, b) => b.w - a.w).slice(0, 40).map(({ id, name, x, y }) => ({ id, name, x: [...x][0], y: y || '' })) }; await keep(); return store[id];
  })().finally(() => jobs.delete(id)); jobs.set(id, p); return p;
}
export const findId = (id, name, titles) => mbidOf(id, name, titles);
/** Mitwirkende der wichtigsten Alben, häufigste zuerst: [{ id, name, x }]. Schon Bekanntes sofort, sonst höchstens zwei Alben nachladen */
export async function studio(albums) {
  const got = albums.map(cachedCredits).filter(Boolean); for (const a of albums.filter(a => !cachedCredits(a)).slice(0, Math.max(0, 2 - got.length))) { const c = await credits(a); if (c) got.push(c); }
  const m = new Map(); got.flatMap(c => c.people).filter(p => p.id[0] !== 'd').forEach(p => { const e = m.get(p.id) || m.set(p.id, { id: p.id, name: p.name, x: p.r[0] || '', w: 0 }).get(p.id); e.w += Math.min(6, p.n) + (p.r.includes('Produktion') ? 8 : 0); if (p.r.includes('Produktion')) e.x = 'Produktion'; });
  return [...m.values()].sort((a, b) => b.w - a.w);
}
/** Für wen hat diese Person gespielt oder produziert? [{ name, x, title }] */
export async function playedFor(id, name) {
  const w = await works(id), m = new Map(); (w?.l || []).filter(x => x.artist && who(x.artist) !== who(name)).forEach(x => { const k = who(x.artist), e = m.get(k) || m.set(k, { id: '', name: x.artist, x: x.r[0] || 'Dabei', title: x.title, img: x.img, w: 0 }).get(k); e.w += x.n; }); return [...m.values()].sort((a, b) => b.w - a.w);
}
/** Ein Bild zum Namen: Cover aus dem eigenen Katalog */
export const picture = async name => (await artistEntry(name).catch(() => null))?.albums?.find(a => a.img)?.img || '';
/** Punkte auf der Karte verteilen. kids: Kinder je Punkt. Gibt { size, p: [{ x, y }], k: [[{ x, y }]] } */
export function layout(nodes, kids) {
  const w = nodes.map((_, i) => 1 + (kids[i]?.length || 0) * 0.55), sum = w.reduce((a, b) => a + b, 0) || 1, r1 = Math.max(165, Math.min(420, sum * 118 / (2 * Math.PI))), any = kids.some(k => k?.length), r2 = r1 + 150, size = Math.round(2 * ((any ? r2 : r1) + 80)), c = size / 2, p = [], k = []; let a = -Math.PI / 2 - (w[0] || 1) / sum * Math.PI;
  nodes.forEach((_, i) => { const span = w[i] / sum * 2 * Math.PI, mid = a + span / 2, n = kids[i]?.length || 0, at = (r, t) => ({ x: Math.round(c + r * Math.cos(t)), y: Math.round(c + r * Math.sin(t)) }); p.push(at(r1, mid)); k.push(Array.from({ length: n }, (_, j) => at(r2 + (n > 1 && j % 2 ? 34 : 0), mid + (j - (n - 1) / 2) * Math.min(span / n, 100 / r2)))); a += span; });
  return { size, c, p, k };
}
