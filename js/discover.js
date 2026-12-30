// Neuerscheinungen der eigenen Künstler und Vorschläge für Playlists
import { news } from './leute.js';
import { api, may } from './spotify.js';
import { hist, most } from './history.js';
import { artistEntry } from './catalog.js';
import { IS_IOS } from './config.js';
import { lib, inLibrary, artists, favArtistIds, favArtistList, albumsBy, seed, playlistItems } from './library.js';
import * as AP from './apple.js';
import { toTracks } from './radio.js';
import { artistMbid } from './genres.js';
import { followed, labelRecent, key } from './labels.js';
import { loadTips, tipOf } from './labeltipps.js';
import { fromGroup } from './catalog.js';
import { who } from './shard.js';
import { db, norm, sleep } from './util.js';

export const rel = { by: {}, labels: {}, seen: {}, ap: {}, top: null, running: 0, busy: 0, total: 0, error: '', auf: {}, da: {}, bis: null, n: 0 }; // auf, da, bis: was schon wahrgenommen ist (js/neu.js); n zählt jede Änderung
const DAY = 864e5, RUN = IS_IOS ? 80 : 400; // so viele unbekannte Künstler sucht ein Durchgang bei Apple
export const loadReleases = async () => { const x = await db.get('releases') || {}; Object.assign(rel, x, { running: 0, busy: 0, error: '', n: rel.n + 1, bis: x.bis || (x.visited ? { v: x.visited, s: '' } : null) }); };
// ---- Austausch mit den anderen Geräten (js/wolke.js): wer schon nachgesehen hat, erspart es den anderen ----
let fertig = () => {}; export const onGeprueft = f => { fertig = f; };
const knappA = a => Object.fromEntries(Object.entries(a).filter(([k, v]) => v && k !== 'tracks' && !(Array.isArray(v) && !v.length)));
export const teilen = () => ({ by: Object.fromEntries(Object.entries(rel.by).filter(([, r]) => r.t > Date.now() - 14 * DAY).map(([id, r]) => [id, { t: r.t, i: r.items.map(knappA) }])), labels: Object.fromEntries(Object.entries(rel.labels).map(([k, r]) => [k, { t: r.t, i: r.items.map(knappA) }])), ap: rel.ap, seen: Object.keys(rel.seen), top: rel.top });
export async function nimm(j) {
  let n = 0; const voll = r => ({ t: r.t, items: (r.i || []).map(a => ({ uri: '', img: '', big: '', date: '', year: 0, label: '', type: 'album', total: 0, added: '', tracks: null, ...a })) });
  for (const f of ['by', 'labels']) for (const [k, r] of Object.entries(j[f] || {})) if (r?.t > (rel[f][k]?.t || 0) && r.t < Date.now() + DAY) { rel[f][k] = voll(r); if (r.i?.length) { seed(rel[f][k].items); n++; } }
  for (const [k, v] of Object.entries(j.ap || {})) if (!(rel.ap[k] > 0) && (v > 0 || v < (rel.ap[k] || 0))) rel.ap[k] = v;
  for (const id of j.seen || []) if (!rel.seen[id]) { rel.seen[id] = 1; n++; } if (j.top?.t > (rel.top?.t || 0)) rel.top = j.top; await persist(); return n;
}
export const persist = () => { rel.n++; return db.set('releases', { by: rel.by, labels: rel.labels, ap: rel.ap, top: rel.top, seen: rel.seen, auf: rel.auf, da: rel.da, bis: rel.bis }); };

/** Wen ich viel höre: Spotifys eigene Auswertung (wenn erlaubt) und der Verlauf. Karte Nummer → { id, name, w } */
export function heard() {
  const m = new Map(), put = (a, w) => { if (!/^\w{22}$/.test(a?.id || '') || !a.name) return; const i = inLibrary(a.id)?.id || a.id; if (!(m.get(i)?.w >= w)) m.set(i, { id: i, name: a.name, w }); };
  (rel.top?.l || []).forEach((a, i) => put(a, 400 - i)); most(60).artists.filter(x => x[1] > 1).forEach(([a, n]) => put(a, 100 + Math.min(n, 200))); return m;
}
async function pullTop() {
  if (!may('user-top-read') || rel.top?.t > Date.now() - DAY) return; const m = new Map();
  for (const time_range of ['short_term', 'medium_term', 'long_term']) (await api('/me/top/artists?' + new URLSearchParams({ limit: 50, time_range }), { bg: 'sync' })).items.forEach((a, i) => { const e = m.get(a.id) || { id: a.id, name: a.name, n: 0 }; e.n += 60 - i; m.set(a.id, e); });
  rel.top = { t: Date.now(), l: [...m.values()].sort((a, b) => b.n - a.n).map(({ id, name }) => ({ id, name })) }; await persist();
}
/** Alle, deren Neues zählt: Lieblingskünstler, viel Gehörte, Gefolgte, dann die Mediathek */
export function wanted() {
  const fav = favArtistIds(), fol = new Set(lib.followed.map(a => a.id)), h = heard(), m = new Map(); [...artists(), ...favArtistList(), ...h.values()].forEach(a => { if (a.id && a.name && norm(a.name) !== 'various artists' && !m.has(a.id)) m.set(a.id, a); });
  const w = a => (fav.has(a.id) ? 1e6 : 0) + (h.get(a.id)?.w || 0) * 1e3 + (fol.has(a.id) ? 5e4 : 0) + (a.count || 0); return [...m.values()].map(a => ({ id: a.id, name: a.name, w: w(a) })).sort((a, b) => b.w - a.w);
}
/** Titel, an denen sich der richtige Künstler unter Namensvettern erkennen lässt */
async function titlesOf(a) {
  const own = albumsBy(a.id).map(x => x.name); if (own.length) return own; const e = await artistEntry(a.name).catch(() => null);
  return [...new Set([...(e && (!e.aid || e.aid === a.id) ? e.albums.map(x => x.name) : []), ...hist.list.filter(x => x.artists[0]?.id === a.id).map(x => x.album?.name)].filter(Boolean))];
}
let checking = false;
/** Neues aller Künstler bei Apple, jeden höchstens einmal am Tag. Bekannte gehen in Zwanzigergruppen, wer dort noch keine Nummer hat, wird einmalig gesucht (etwa 20 Anfragen pro Minute erlaubt) */
export async function checkReleases(onUpdate) {
  checkLabels(onUpdate).catch(e => console.warn(e.message)); if (checking) return; checking = true;
  try {
    await pullTop().catch(e => console.warn(e.message)); const all = wanted(), has = a => rel.ap[a.id] > 0, soon = ago(-120), since = ago(120);
    const known = all.filter(a => has(a) && !(rel.by[a.id]?.t > Date.now() - DAY)), open = all.filter(a => !has(a) && !(-(rel.ap[a.id] || 0) > Date.now() - 14 * DAY)).slice(0, RUN); if (!known.length && !open.length) return;
    rel.running = rel.total = known.length + open.length; rel.error = ''; onUpdate(); let next = 0;
    const calm = async ms => { const d = next - Date.now(); if (d > 0) await sleep(d); next = Date.now() + ms; };
    const ask = async part => {
      await calm(3300); const m = await AP.recentOf(part.map(a => rel.ap[a.id]));
      // Gastauftritte auf fremden Singles und Sampler sind nichts Neues von diesem Künstler
      part.forEach(a => { rel.by[a.id] = { t: Date.now(), items: seed((m.get(rel.ap[a.id]) || []).filter(x => x.date >= since && x.date <= soon && norm(x.artists[0].name).includes(norm(a.name))).map(x => ({ ...x, artists: [{ id: a.id, name: x.artists[0].name }] }))) }; });
      await persist(); onUpdate(true);
    };
    for (let i = 0; i < known.length; i += 20) { await ask(known.slice(i, i + 20)); rel.running = Math.max(1, rel.total - Math.min(i + 20, known.length)); }
    let bad = 0, part = [];
    for (const a of open) {
      const titles = await titlesOf(a); await calm(4500);
      try { const c = await AP.artistOf(a.name, titles); rel.ap[a.id] = c.sure && c.id ? c.id : -Date.now(); bad = 0; if (has(a)) part.push(a); } catch { if (++bad > 2) break; }
      rel.running = Math.max(1, rel.running - 1); if (part.length >= 10) await ask(part.splice(0)); else onUpdate();
    }
    if (part.length) await ask(part); if (bad > 2) throw new Error('Apple antwortet gerade nicht');
  } catch (e) { rel.error = 'Neues lässt sich gerade nicht prüfen, ich versuche es später wieder.'; console.warn(e.message); }
  finally { rel.running = 0; checking = false; await persist(); fertig(); onUpdate(true); }
}
/** Für die Startseite: Neuestes zuerst, je Künstler höchstens zwei */
export function fresh(n) { const per = new Map(); return releases('kuenstler').filter(a => { if (rel.seen[a.id]) return false; const k = norm(a.artists[0]?.name || ''), c = per.get(k) || 0; per.set(k, c + 1); return c < 2; }).slice(0, n); }
const ago = d => new Date(Date.now() - d * DAY).toLocaleDateString('sv'); // Datum hier vor Ort, nicht in Greenwich
/** Schon draußen? Ist nur der Monat oder das Jahr bekannt, erst wenn er oder es vorbei ist */
const raus = (d, now = ago(0)) => !!d && d.slice(0, 10) <= now && !(d.length < 10 && now.startsWith(d));
/** Kommt innerhalb des nächsten halben Jahres. Nur ein Jahr als Angabe sagt zu wenig */
export const kommt = d => d?.length >= 7 && !raus(d) && d <= ago(-183);
const labWait = new Set(), labTick = () => labWait.forEach(f => f());
/** Neues aller gefolgten Labels, jedes höchstens alle zwei Tage. Läuft im Hintergrund, auch auf dem iPhone: es braucht Spotify nicht */
export async function checkLabels(onUpdate) {
  if (onUpdate) labWait.add(onUpdate); if (rel.busy) return; const todo = followed().filter(l => !(rel.labels[key(l.name)]?.t > Date.now() - 2 * DAY)).sort((a, b) => (rel.labels[key(a.name)]?.t || 0) - (rel.labels[key(b.name)]?.t || 0)); if (!todo.length) return labWait.clear();
  rel.busy = todo.length; let bad = 0;
  try {
    await loadTips().catch(() => {}); labTick();
    for (const l of todo) { const x = await labelRecent(l.name, ago(120)).catch(() => null); rel.busy--; if (x) { rel.labels[key(l.name)] = { t: Date.now(), items: x }; bad = 0; await persist(); } else if (++bad > 5) break; labTick(); }
  } finally { rel.busy = 0; labTick(); labWait.clear(); fertig(); }
}
/** Schon erschienen auf gefolgten Labels, Neuestes zuerst, höchstens vier je Label. Bis das Label geprüft ist, zählt der Stand aus den Label-Tipps */
export function labelNews(n) {
  const now = ago(0), from = ago(120), seen = new Set(), per = new Map(), all = followed().flatMap(l => (rel.labels[key(l.name)]?.items || (tipOf(l.name)?.a || []).map(([title, artist, date, id, img]) => fromGroup({ id, title, 'artist-credit': [{ name: artist }], 'first-release-date': date, img }))).map(a => ({ ...a, label: l.name })));
  return all.filter(a => a.date.length === 10 && a.date <= now && a.date >= from).sort((a, b) => b.date.localeCompare(a.date)).filter(a => { const k = norm(a.name) + '|' + norm(a.artists[0]?.name || ''), c = per.get(a.label) || 0; if (seen.has(k) || c > 3) return false; seen.add(k); per.set(a.label, c + 1); return true; }).slice(0, n);
}
/** Alles Geladene, dessen Datum passt. mode: '' alles, 'true' nur Lieblingskünstler, 'labels' nur gefolgte Labels, 'kuenstler' alles außer Labels */
function sammeln(mode, passt) {
  const fav = favArtistIds(), h = heard(), m = new Map(), lab = new Set(followed().map(l => key(l.name)));
  const src = [...(!mode || mode === 'leute' || mode === 'kuenstler' ? [['', { items: news() }]] : []), ...Object.entries(rel.labels).filter(([k]) => mode !== 'true' && mode !== 'leute' && mode !== 'kuenstler' && lab.has(k)), ...Object.entries(rel.by).filter(([id]) => mode !== 'labels' && mode !== 'leute' && (fav.has(id) || ((!mode || mode === 'kuenstler') && (inLibrary(id) || h.has(id)))))];
  src.forEach(([, r]) => { r.items.forEach(a => {
    if (!passt(a.date)) return; const k = norm(a.name) + '|' + who(a.artists[0]?.name), o = m.get(k); if (!o) return m.set(k, a);
    const [x, y] = a.total > o.total ? [a, o] : [o, a]; m.set(k, (y.von && !x.von) || (y.label && !x.label) ? { ...x, label: x.label || y.label, von: x.von || y.von, wer: x.wer || y.wer } : x); // clean/explicit und dasselbe Album aus mehreren Quellen zusammenfassen
  }); });
  return m;
}
/** Bis heute Erschienenes, das Neueste zuerst */
export const releases = mode => { const now = ago(0); return [...sammeln(mode, d => raus(d, now)).values()].sort((a, b) => b.date.localeCompare(a.date)); };
/** Angekündigtes, das Nächste zuerst. Ohne genauen Tag ans Ende des Monats */
export function demnaechst(mode) { const da = sammeln('', d => raus(d)), t = a => a.date.length > 7 ? a.date : a.date + '-99'; return [...sammeln(mode, kommt)].filter(([k, a]) => da.get(k)?.type !== a.type).map(x => x[1]).sort((a, b) => t(a).localeCompare(t(b))); }
export async function markSeen(ids) { ids.forEach(id => { rel.seen[id] = 1; }); await persist(); }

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
