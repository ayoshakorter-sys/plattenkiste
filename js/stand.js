// Rechnet aus dem Verlauf, welche Alben angefangen sind und bei welchem Titel es weitergeht. Fragt nichts ab.
// - Angefangen: zwei Titel direkt nacheinander in Album-Reihenfolge oder drei verschiedene am Stück (Zufallswiedergabe).
//   Was Radio oder Playlist einzeln einstreuen, zählt nicht und verschiebt auch einen Stand nicht.
// - Durch: letzter Titel gehört oder 90 % des Albums. Wer danach oder wieder bei Titel 1 beginnt, fängt neu an.
// - Zufallswiedergabe: der letzte Titel sagt dort nichts. Gezählt wird, wie viel gehört ist, weiter geht es beim ersten fehlenden Titel.
import { bare, twin, who } from './shard.js';
import { norm } from './util.js';

export const SHORT = 5, WEEKS = 42 * 864e5; // unter fünf Titeln ist es eine Single oder EP
const PAUSE = 3 * 36e5, NEARLY = 0.9;

/** Dasselbe Album, egal in welcher Ausgabe */
export const albumKey = (artist, name) => who(artist) + '|' + twin(name);
/** Verlauf (neueste zuerst) → mögliche Alben, zuletzt gehörtes zuerst: { key, ids, last, total, plays: [{ uri, name, t, at }] }, plays älteste zuerst */
export function groups(list, now = Date.now()) {
  const byId = new Map(), byKey = new Map(), n = list.length;
  for (let i = n - 1; i >= 0; i--) {
    const x = list[i], id = x.album?.id; if (!id) continue;
    let g = byId.get(id);
    // Andere Ausgabe desselben Albums zählt mit. Bei Samplern wechselt der Künstler, da hält die Nummer es zusammen.
    if (!g) { const k = albumKey(x.artists?.[0]?.name, x.album.name); g = byKey.get(k); if (!g) byKey.set(k, g = { key: k, ids: [], last: x, totals: {}, plays: [] }); byId.set(id, g); g.ids.push(id); }
    g.last = x; if (x.album.total) g.totals[id] = x.album.total; g.plays.push({ uri: x.uri, name: x.name, t: x.t, at: n - 1 - i });
  }
  byKey.forEach(g => { g.total = g.totals[g.last.album.id] || 0; });
  return [...byKey.values()].filter(g => g.last.t > now - WEEKS && !(g.total && g.total < SHORT) && g.plays.some((p, i) => i && p.at - g.plays[i - 1].at < 3 && p.uri !== g.plays[i - 1].uri && p.t - g.plays[i - 1].t < PAUSE)).sort((a, b) => b.last.t - a.last.t);
}
/** Platz eines gehörten Titels im Album oder -1. Spotify nennt denselben Titel mal unter anderer Nummer oder mit Zusatz wie „Remastered“. */
export function place(tracks, x, last = -1) {
  const i = x.uri ? tracks.findIndex(t => t.uri && t.uri === x.uri) : -1; if (i >= 0) return i;
  const n = norm(x.name), b = bare(x.name || '');
  for (const f of [t => norm(t.name) === n, t => b && bare(t.name) === b, t => { const c = bare(t.name); return Math.min(b.length, c.length) > 3 && (b.startsWith(c + ' ') || c.startsWith(b + ' ')); }]) {
    const l = []; tracks.forEach((t, k) => { if (f(t)) l.push(k); }); if (l.length) return l.find(k => k > last) ?? l[0]; // „Interlude“ gibt es oft mehrmals
  }
  return -1;
}
/** Stand in einem Album: { at, n, heard, next, pos, mixed, share }, next ab 0 gezählt. null: nicht angefangen oder schon durch */
export function stand(tracks, plays) {
  const n = tracks?.length || 0; if (n < SHORT) return null;
  const neu = () => ({ heard: new Set(), order: [], last: -1, run: new Set(), ok: false, done: false, at: 0 });
  const near = (a, b) => !!a && !!b && b.at - a.at < 3 && b.t - a.t < PAUSE; // höchstens ein fremder Titel dazwischen
  let p = neu();
  for (let k = 0; k < plays.length; k++) {
    const x = plays[k], before = plays[k - 1], joined = near(before, x), i = place(tracks, x, p.last); if (i < 0) continue;
    const step = i - p.last === 1 || i - p.last === 2;
    if (!joined && !near(x, plays[k + 1]) && !(p.ok && step)) continue; // einzeln eingestreut
    if (p.done) { if (i === p.last) continue; if (p.heard.has(i) || x.t - p.at > PAUSE) p = neu(); }
    else if (i === 0 && p.last > 0 && p.heard.has(0)) p = neu();
    if (!joined || x.at - before.at > 1) p.run = new Set(); p.run.add(i);
    p.ok ||= (joined && p.last >= 0 && step) || p.run.size > 2;
    if (!p.heard.has(i)) { p.heard.add(i); p.order.push(i); } p.last = i; p.at = x.t;
    const steps = p.order.slice(1).filter((v, j) => v - p.order[j] === 1 || v - p.order[j] === 2).length;
    p.mixed = p.order.length > 2 && steps * 2 < p.order.length - 1;
    p.done ||= p.heard.size >= Math.ceil(n * NEARLY) || (p.ok && !p.mixed && i === n - 1);
  }
  if (!p.ok || p.done) return null;
  let next = p.mixed ? 0 : p.last + 1; while (next < n && p.heard.has(next)) next++;
  if (next >= n) return null; const pos = p.mixed ? p.heard.size : next;
  return { at: p.at, n, heard: p.heard.size, next, pos, mixed: p.mixed, share: pos / n };
}
