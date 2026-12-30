// Radio ohne Ende: Gehen die Titel zur Neige, sucht es von selbst neue. Ausgangspunkt ist mal der erste Titel, mal einer, der gerade lief.
// Spotify kann eine laufende Liste nicht verlängern. Deshalb kommen die neuen Titel in die Warteschlange, am Mac erst mit dem letzten Stück.
import { player, onNeues, playList } from './player.js';
import { queue, enqueue, onLeer } from './queue.js';
import { radio, liedKey } from './radio.js';
import { norm } from './util.js';

const KNAPP = 10; let jetzt = null, tell = () => {}; // jetzt: { k, seed, mine, l: Titel, weg: gespielte Schlüssel, schon, reif: Nachschub, sucht, ab }
export const onNachschub = f => { tell = f; };
export const laeuft = () => jetzt?.k || '';
const key = t => liedKey({ artists: norm(Array.isArray(t.artists) ? t.artists[0]?.name : String(t.artists || '').split(', ')[0]), name: t.name });
/** Ein Radio spielt los. l: seine Titel, seed: { artist, aid, title } */
export function beginne(k, l, seed, mine) { jetzt = { k, seed, mine, l: [...l], weg: new Set(), schon: new Set(l.flatMap(t => [key(t), liedKey(t)])), reif: [], n: 0, ab: 0, i: -1 }; }
onNeues(o => { if (!o.radio) jetzt = null; });
/** Was noch kommt: alles hinter dem laufenden Titel, auch wenn vorher welche übersprungen wurden. Nur beim Mischen zählt, was schon dran war */
const offen = r => player.shuffle ? r.l.filter(t => !r.weg.has(key(t))) : r.l.slice(r.i + 1);
async function suche(r) {
  const zuletzt = r.l.filter(t => r.weg.has(key(t))).slice(-12), t = r.n++ % 3 && zuletzt.length ? zuletzt[Math.floor(Math.random() * zuletzt.length)] : null;
  const von = t ? { artist: String(t.artists).split(', ')[0], aid: t.aid, title: t.name } : r.seed; let l = await radio({ ...von, mine: r.mine, schon: r.schon, n: 25 }).catch(() => []);
  if (l.length < 5 && von.title) l = [...l, ...await radio({ artist: von.artist, aid: von.aid, mine: r.mine, schon: r.schon, n: 25 }).catch(() => [])];
  return l.filter(x => { const k = key(x); if (r.schon.has(k)) return false; r.schon.add(k).add(liedKey(x)); return true; });
}
/** Bei jeder Änderung im Player */
export async function schaue() {
  const r = jetzt; if (!r || !player.track) return; const k = key(player.track); const wo = r.l.findLastIndex(t => key(t) === k); if (wo >= 0) { r.weg.add(k); r.i = wo; } const rest = offen(r).length;
  if (rest <= KNAPP && !r.sucht && !r.reif.length && Date.now() > r.ab) {
    r.sucht = true; try { const l = await suche(r); if (r !== jetzt) return; r.reif = l.map(t => ({ ...t, funkt: 1 })); if (!l.length) r.ab = Date.now() + 6e4; } finally { r.sucht = false; }
    if (r.fertig && r.reif.length) return weiter(r);
  }
  // Am iPhone schläft die App im Hintergrund, dort geht der Nachschub sofort an Spotify
  if (r === jetzt && r.reif.length && (!queue.managed || !offen(r).length || queue.pushed?.funkt || queue.list.some(t => t.funkt))) {
    const l = r.reif.splice(0, queue.managed ? 99 : 15); r.l.push(...l);
    try { await enqueue(l); tell(r.k, l); } catch (e) { console.warn('Radio: ' + e.message); r.l = r.l.filter(t => !l.includes(t)); r.reif.unshift(...l); r.ab = Date.now() + 6e4; }
  }
}
export const ende = () => { jetzt = null; };
async function weiter(r) { const l = r.reif; r.reif = []; r.fertig = false; r.l.push(...l); tell(r.k, l); await playList(l.map(t => t.uri), { intern: true }); }
/** Schneller am Ende als der Nachschub, etwa nach viel Weiterdrücken */
onLeer(() => { const r = jetzt; if (!r) return; if (r.reif.length) weiter(r).catch(() => {}); else { r.fertig = true; r.ab = 0; schaue().catch(() => {}); } });
