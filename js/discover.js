// Neuerscheinungen der eigenen Künstler und Vorschläge für Playlists
import { news } from './leute.js';
import { lib, inLibrary, artists, favArtistIds, favArtistList, albumsBy, seed, playlistItems } from './library.js';
import * as AP from './apple.js';
import { toTracks } from './radio.js';
import { artistMbid } from './genres.js';
import { followed, labelRecent, key } from './labels.js';
import { loadTips, tipOf } from './labeltipps.js';
import { fromGroup } from './catalog.js';
import { db, norm, sleep } from './util.js';

export const rel = { by: {}, labels: {}, seen: {}, ap: {}, running: 0, busy: 0, total: 0, error: '', visited: '' };
const DAY = 864e5, RUN = 60;
export const loadReleases = async () => Object.assign(rel, await db.get('releases') || {}, { running: 0, busy: 0, error: '' });
const persist = () => db.set('releases', { by: rel.by, labels: rel.labels, ap: rel.ap, seen: rel.seen, visited: rel.visited });

/** Lieblingskünstler zuerst, dann gefolgte, dann die mit den meisten Alben. */
function wanted(onlyFav) {
  const fav = favArtistIds(), fol = new Set(lib.followed.map(a => a.id)), w = a => (fav.has(a.id) ? 1e6 : 0) + (fol.has(a.id) ? 1e5 : 0) + (a.count || 0);
  const all = artists().filter(a => norm(a.name) !== 'various artists'), known = new Set(all.map(a => a.id));
  favArtistList().forEach(a => { if (!known.has(a.id)) all.push({ ...a, count: 0 }); });
  return all.filter(a => (onlyFav ? fav.has(a.id) : w(a) >= 2) && a.name && !(rel.by[a.id]?.t > Date.now() - 2 * DAY))
    .sort((a, b) => w(b) - w(a) - ((rel.by[b.id]?.t || 0) - (rel.by[a.id]?.t || 0)) / DAY);
}
export async function checkReleases(onUpdate, onlyFav) {
  if (rel.running) return; checkLabels(onUpdate).catch(e => console.warn(e.message));
  const todo = wanted(onlyFav).slice(0, RUN);
  if (!todo.length) return;
  rel.running = todo.length; rel.total = rel.running; rel.error = ''; onUpdate();
  try {
    const since = new Date(Date.now() - 120 * DAY).toISOString().slice(0, 10);
    // Künstlernummern bei Apple einmalig suchen (etwa 20 Anfragen pro Minute erlaubt), danach viele Künstler auf einmal fragen
    let bad = 0;
    for (const a of todo) if (rel.ap[a.id] === undefined) {
      try { const c = await AP.artistOf(a.name, albumsBy(a.id).map(x => x.name)); rel.ap[a.id] = c.sure ? c.id : 0; bad = 0; } catch { if (++bad > 2) break; }
      rel.running--; onUpdate(); await sleep(4500);
    } else rel.running--;
    await persist();
    const ask = todo.filter(a => rel.ap[a.id]);
    for (let i = 0; i < ask.length; i += 20) {
      const part = ask.slice(i, i + 20), m = await AP.recentOf(part.map(a => rel.ap[a.id]));
      part.forEach(a => { rel.by[a.id] = { t: Date.now(), items: seed((m.get(rel.ap[a.id]) || []).filter(x => x.date >= since && x.date <= new Date().toISOString().slice(0, 10)).map(x => ({ ...x, artists: [{ id: a.id, name: x.artists[0].name }] }))) }; });
      await persist(); onUpdate(); await sleep(3300);
    }
    todo.filter(a => rel.ap[a.id] === 0).forEach(a => { rel.by[a.id] = { t: Date.now(), items: rel.by[a.id]?.items || [] }; });
  } catch (e) { rel.error = 'Neues lässt sich gerade nicht prüfen, ich versuche es später wieder.'; console.warn(e.message); }
  finally { rel.running = 0; await persist(); onUpdate(); }
}
const ago = d => new Date(Date.now() - d * DAY).toISOString().slice(0, 10);
const labWait = new Set(), labTick = () => labWait.forEach(f => f());
/** Neues aller gefolgten Labels, jedes höchstens alle zwei Tage. Läuft im Hintergrund, auch auf dem iPhone: es braucht Spotify nicht */
export async function checkLabels(onUpdate) {
  if (onUpdate) labWait.add(onUpdate); if (rel.busy) return; const todo = followed().filter(l => !(rel.labels[key(l.name)]?.t > Date.now() - 2 * DAY)).sort((a, b) => (rel.labels[key(a.name)]?.t || 0) - (rel.labels[key(b.name)]?.t || 0)); if (!todo.length) return labWait.clear();
  rel.busy = todo.length; let bad = 0;
  try {
    await loadTips().catch(() => {}); labTick();
    for (const l of todo) { const x = await labelRecent(l.name, ago(120)).catch(() => null); rel.busy--; if (x) { rel.labels[key(l.name)] = { t: Date.now(), items: x }; bad = 0; await persist(); } else if (++bad > 5) break; labTick(); }
  } finally { rel.busy = 0; labTick(); labWait.clear(); }
}
/** Schon erschienen auf gefolgten Labels, Neuestes zuerst, höchstens vier je Label. Bis das Label geprüft ist, zählt der Stand aus den Label-Tipps */
export function labelNews(n) {
  const now = ago(0), from = ago(120), seen = new Set(), per = new Map(), all = followed().flatMap(l => (rel.labels[key(l.name)]?.items || (tipOf(l.name)?.a || []).map(([title, artist, date, id, img]) => fromGroup({ id, title, 'artist-credit': [{ name: artist }], 'first-release-date': date, img }))).map(a => ({ ...a, label: l.name })));
  return all.filter(a => a.date.length === 10 && a.date <= now && a.date >= from).sort((a, b) => b.date.localeCompare(a.date)).filter(a => { const k = norm(a.name) + '|' + norm(a.artists[0]?.name || ''), c = per.get(a.label) || 0; if (seen.has(k) || c > 3) return false; seen.add(k); per.set(a.label, c + 1); return true; }).slice(0, n);
}
/** mode: '' alles, 'true' nur Lieblingskünstler, 'labels' nur gefolgte Labels, 'kuenstler' alles außer Labels */
export function releases(mode) {
  const fav = favArtistIds(), m = new Map(), lab = new Set(followed().map(l => key(l.name)));
  const src = [...(!mode || mode === 'leute' || mode === 'kuenstler' ? [['', { items: news() }]] : []), ...Object.entries(rel.labels).filter(([k]) => mode !== 'true' && mode !== 'leute' && mode !== 'kuenstler' && lab.has(k)), ...Object.entries(rel.by).filter(([id]) => mode !== 'labels' && mode !== 'leute' && (fav.has(id) || ((!mode || mode === 'kuenstler') && inLibrary(id))))];
  src.forEach(([, r]) => { r.items.forEach(a => {
    const k = norm(a.name) + '|' + a.artists.map(x => x.id).join(), o = m.get(k);
    if (!o || a.total > o.total) m.set(k, o?.von ? { ...a, von: o.von, wer: o.wer } : a); else if (a.von) o.von ||= a.von; // clean/explicit und Doppelungen zusammenfassen
  }); });
  return [...m.values()].sort((a, b) => b.date.localeCompare(a.date));
}
export const unseen = () => releases().filter(a => !rel.seen[a.id] && a.date > rel.visited).length;
export async function markSeen(ids) { ids.forEach(id => { rel.seen[id] = 1; }); await persist(); }
export async function visit() { rel.visited = new Date().toISOString().slice(0, 10); await persist(); }

const pickSome = (l, n) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
/** Vorschläge: überwiegend Neues von ähnlichen Künstlern (ListenBrainz), dazu Titel aus der eigenen Mediathek. */
export async function suggest(p, onStep) {
  const items = await playlistItems(p), uris = new Set(items.map(t => t.uri)), names = new Set(items.map(t => norm(t.name)));
  const count = new Map();
  items.forEach(t => { if (t.aid) { const c = count.get(t.aid) || { id: t.aid, name: t.artists.split(', ')[0], n: 0 }; c.n++; count.set(t.aid, c); } });
  if (!count.size) throw new Error('Füge zuerst ein paar Titel hinzu, dann kann ich etwas Passendes vorschlagen.');
  const top = [...count.values()].sort((a, b) => b.n - a.n).slice(0, 25), have = new Set([...count.values()].map(a => norm(a.name)));
  const own = pickSome(lib.albums.filter(a => count.has(a.artists[0]?.id) && a.tracks).flatMap(a => a.tracks.filter(t => t.uri && !uris.has(t.uri) && !names.has(norm(t.name))).map(t => ({ ...t, aid: a.artists[0].id, album: { ...a, tracks: null } }))), 3);
  const similar = new Map();
  for (const x of pickSome(top, 3)) {
    onStep(`Suche Ähnliches wie ${x.name} …`);
    try {
      const id = await artistMbid(x); if (!id) continue;
      const r = await fetch(`https://api.listenbrainz.org/1/lb-radio/artist/${id}?mode=easy&max_similar_artists=14&max_recordings_per_artist=2&pop_begin=0&pop_end=100`);
      if (r.ok) Object.values(await r.json()).flat().forEach(y => { const n = norm(y.similar_artist_name || ''); if (n && !have.has(n)) similar.set(n, [...(similar.get(n) || []), y.recording_mbid]); });
    } catch { /* nächster Künstler */ }
    await sleep(600);
  }
  onStep('Suche passende Titel …');
  // Die Spotify-Nummern liefert ListenBrainz gleich mit
  const found = pickSome((await toTracks(pickSome(similar.values(), 24).map(l => pickSome(l, 1)[0]))).filter(t => !uris.has(t.uri) && !names.has(norm(t.name))), 8);
  const out = pickSome([...found, ...own], 11);
  if (!out.length) throw new Error('Gerade habe ich nichts Passendes gefunden. Versuch es gleich noch einmal.');
  return out;
}
