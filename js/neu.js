// Neues, das noch nicht wahrgenommen wurde: der Punkt bei Künstlern und Labels, die Zahl an den Neuerscheinungen.
// Fragt nirgends nach, sondern rechnet nur mit dem, was js/discover.js ohnehin geladen hat.
// Der Punkt geht weg, wenn das Album geöffnet, gehört oder gespeichert ist. Mediathek und Verlauf sind auf allen Geräten gleich, Geöffnetes merkt sich jedes Gerät selbst.
// Die Zahl geht weg, sobald die Seite Neuerscheinungen das Album gezeigt hat. Bis zu welchem Tag alles gezeigt (v) oder als gesehen abgehakt (s) ist,
// reist in der Beschreibung der Playlist „⭐ Verlauf“ mit (js/verlauf.js), damit Mac und iPhone dasselbe zeigen.
import { rel, heard, wanted, persist, kommt } from './discover.js';
import { lib, inLibrary, favArtistIds, ownedBy, peek } from './library.js';
import { hist } from './history.js';
import { followed, key as labelKey } from './labels.js';
import { news } from './leute.js';
import { beilage } from './verlauf.js';
import { parts, twin, who } from './shard.js';

const DAY = 864e5, ALBEN = 28, SINGLES = 14, OFT = 105; // Tage; OFT: ab fünfmal gehört oder unter Spotifys Meistgehörten (heard in js/discover.js)
const day = n => new Date(Date.now() - n * DAY).toLocaleDateString('sv');
const memo = (f, m = new Map()) => s => { let v = m.get(s); if (v === undefined) m.set(s, v = f(s)); return v; };
const W = memo(who), T = memo(twin), P = memo(parts);
const single = a => a.type === 'single', art = a => single(a) ? '#s' : '#a';
/** Woran man ein Album in allen Quellen wiedererkennt: jeder beteiligte Name mit dem Titel */
const keys = a => [...new Set(a.artists.flatMap(x => P(x.name || '')).map(n => W(n) + '|' + T(a.name) + art(a)))];
const empty = { n: 0, z: '', punkte: 0, kuenstler: new Set(), labels: new Set(), offen: [], von: new Map(), label: new Map(), bald: new Map(), hat: () => false };
let now = empty, sig = '', by = null;

/** Was seit fünf Wochen lief: Alben und einzelne Titel */
function played() {
  const al = new Map(), tr = new Set(), from = Date.now() - 35 * DAY;
  for (const x of hist.list) { if (x.t < from) break; for (const a of x.artists || []) { const w = W(a.name || ''); tr.add(w + '|' + T(x.name)); if (x.album?.name) { const k = w + '|' + T(x.album.name); (al.get(k) || al.set(k, []).get(k)).push(x); } } }
  return { al, tr };
}
/** Geöffnet, gehört, gespeichert, ausgeblendet oder abgehakt? Die Single vor dem gleichnamigen Album zählt nicht für das Album */
function known(c, h) {
  const { a, k } = c; if (rel.seen[a.id] || a.date <= (rel.bis?.s || '') || k.some(x => rel.auf[x]) || lib.byId.has(a.id)) return true;
  const o = ownedBy(a.artists[0]?.name || '', a.name); if (o && (single(a) || !single(o))) return true;
  const from = Date.parse(a.date) - DAY; return k.some(x => { const y = x.slice(0, -2); return (single(a) && h.tr.has(y)) || h.al.get(y)?.some(e => e.t > from && (single(a) || !single(lib.byId.get(e.album.id) || peek(e.album.id) || {}))); });
}
/** Stand von jetzt. Gerechnet wird nur, wenn sich etwas geändert hat */
export function state() {
  const f = followed(), fav = favArtistIds(), s = [rel.n, hist.list.length, hist.list[0]?.t, day(0), fav.size, f.map(l => l.name).join()].join('|'); if (s === sig && by === lib.byId) return now; sig = s; by = lib.byId;
  const today = day(0), from = day(ALBEN), late = day(SINGLES), oft = heard(), all = [], bald = new Map();
  const add = (a, o) => { if (a.date?.length !== 10 || a.date < from) return; if (a.date > today) { if (!kommt(a.date)) return; const k = o.id || 'l' + o.l; if (!(bald.get(k)?.date <= a.date)) bald.set(k, a); } else all.push({ a, k: keys(a), ...o }); };
  for (const [id, r] of Object.entries(rel.by)) { const e = inLibrary(id); if (e || fav.has(id) || oft.has(id)) r.items.forEach(a => add(a, { id: e?.id || id, lieb: fav.has(id) || oft.get(e?.id || id)?.w >= OFT })); }
  for (const l of f) { const k = labelKey(l.name); rel.labels[k]?.items.forEach(a => add(a, { l: k })); }
  news().forEach(a => add(a, { p: 1 }));
  const h = all.length ? played() : null, offen = all.filter(c => c.k.length && !known(c, h)), von = new Map(), label = new Map(), kuenstler = new Set(), labels = new Set(), punkt = new Set(), zahl = new Set();
  for (const c of offen) {
    const { a } = c, kurz = single(a) && a.total < 4, m = c.id ? von : label, k = c.id || c.l; if (k) (m.get(k) || m.set(k, []).get(k)).push(a);
    // Singles nur von Leuten, die ihm wichtig sind, und nur zwei Wochen lang. Bei Labels sind Singles und EPs das Eigentliche, zählen aber nicht in die Zahl
    c.punkt = c.l ? true : c.id ? !kurz || (c.lieb && a.date >= late) : !single(a); if (!c.punkt) continue;
    punkt.add(c.k[0]); if (c.id) kuenstler.add(c.id); if (c.l) labels.add(c.l);
    if (!(c.l && single(a)) && a.date > (rel.bis?.v || '') && !c.k.some(x => rel.da[x])) { c.zahl = true; zahl.add(c.k[0]); }
  }
  return now = { n: zahl.size, z: [zahl.size, ...kuenstler, '', ...labels].join(), punkte: punkt.size, kuenstler, labels, offen, von, label, bald, hat: a => punkt.has(keys(a)[0]) };
}
const mark = (o, l) => { l.forEach(c => c.k.forEach(k => { o[k] = day(0); })); for (const k in o) if (o[k] < day(60)) delete o[k]; };
/** Albumseite geöffnet */
export function geoeffnet(id) {
  const a = lib.byId.get(id) || peek(id); if (!a?.name) return; const k = new Set(keys(a)), l = state().offen.filter(c => c.a.id === id || c.k.some(x => k.has(x))); if (!l.length) return;
  mark(rel.auf, l); return persist();
}
/** Bis zu diesem Tag wurde bei allen bekannten Künstlern schon nachgesehen, da kommt nichts mehr nach */
function grenze() { const t = wanted().filter(a => rel.ap[a.id] > 0).map(a => rel.by[a.id]?.t || 0), m = t.reduce((x, y) => Math.min(x, y), Infinity); return m < Infinity && m > Date.now() - 2 * DAY ? new Date(m).toLocaleDateString('sv') : ''; }
const bis = (v, s) => { const o = rel.bis || {}, n = { v: [o.v || '', v, s].sort().at(-1), s: [o.s || '', s].sort().at(-1) }; if (n.v === (o.v || '') && n.s === (o.s || '')) return false; rel.bis = n; return true; };
let nach = false; // gezeigt, aber noch nicht für die anderen Geräte vermerkt, weil die Prüfung noch läuft
/** Diese Alben standen gerade auf der Seite Neuerscheinungen. true: die Zahl hat sich geändert */
export function gezeigt(as) {
  const k = new Set(as.flatMap(keys)), l = state().offen.filter(c => c.zahl && c.k.some(x => k.has(x))); if (!l.length && !nach) return false;
  mark(rel.da, l); if (l.length) { nach = true; rel.n++; } const g = !state().n && grenze(); if (g) { nach = false; bis(g, ''); } if (l.length || g) persist(); return !!l.length;
}
export function allesGesehen() { const l = state().offen; mark(rel.auf, l); mark(rel.da, l); bis('', grenze()); return persist(); }
// Zwei Tage als kurze Zahlen, „n=gezeigt.gesehen“
const kurz = d => d ? Math.round(Date.parse(d) / DAY).toString(36) : '0', lang = s => { const n = parseInt(s, 36); return n > 2e4 && n * DAY <= Date.now() ? new Date(n * DAY).toISOString().slice(0, 10) : ''; };
beilage({
  raus: () => rel.bis?.v || rel.bis?.s ? `n=${kurz(rel.bis.v)}.${kurz(rel.bis.s)}` : '',
  rein: x => { const m = /^n=([0-9a-z]+)\.([0-9a-z]+)$/.exec(x); if (m && bis(lang(m[1]), lang(m[2]))) persist(); },
});
