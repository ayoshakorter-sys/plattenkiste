// Ähnliche Titel aus ListenBrainz (was Leute zusammen hören). Die liefern Spotify-Nummern gleich mit,
// deshalb kostet das keine Anfragen bei Spotify.
import { artistMbid } from './genres.js';
import { mbidOf } from './bio.js';
import { artistEntry } from './catalog.js';
import { preview } from './spotify.js';
import { lib } from './library.js';
import { db, norm } from './util.js';

const LABS = 'https://labs.api.listenbrainz.org/', API = 'https://api.listenbrainz.org/1/';
const ALG = 'session_based_days_9000_session_300_contribution_5_threshold_15_limit_50_skip_30';
const json = async (u, o) => { const r = await fetch(u, { signal: AbortSignal.timeout(20000), ...o }).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };
const mix = l => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const plain = s => norm(s).replace(/\s*[([].*?[)\]]/g, '').replace(/ - .*(remaster|version|edit|mix|live).*$/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Aufnahmen auf Spotify wiederfinden, mit Cover und Länge. Reihenfolge bleibt erhalten. */
export async function toTracks(mbids) {
  const ids = [...new Set(mbids)].slice(0, 100); if (!ids.length) return [];
  const [sp, meta] = await Promise.all([
    json(LABS + 'spotify-id-from-mbid/json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ids.map(recording_mbid => ({ recording_mbid }))) }),
    json(API + 'metadata/recording/?' + new URLSearchParams({ recording_mbids: ids.join(), inc: 'artist release' })),
  ]);
  return (sp || []).filter(x => /^\w{22}$/.test(x.spotify_track_ids?.[0] || '')).map(x => {
    const m = meta?.[x.recording_mbid], r = m?.release;
    return { uri: 'spotify:track:' + x.spotify_track_ids[0], name: x.track_name, artists: x.artist_name, ms: m?.recording?.length || 0, album: { name: x.release_name || r?.name || '', img: r?.caa_id && r.caa_release_mbid ? `https://coverartarchive.org/release/${r.caa_release_mbid}/${r.caa_id}-250.jpg` : '' } };
  });
}

// ---- Ähnliche Künstler ----
const SIM = 'session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30', like = new Map(); let store; const load = async () => store ||= await db.get('aehnlich').catch(() => null) || {}; load();
/** Künstler, die dieselben Leute hören, die nächsten zuerst: [{ mbid, name }] */
export async function near(mbid) {
  if (!like.has(mbid)) like.set(mbid, json(LABS + 'similar-artists/json?' + new URLSearchParams({ artist_mbids: mbid, algorithm: SIM })).then(l => { if (!l) like.delete(mbid); return (l || []).filter(x => x.artist_mbid !== mbid && x.name && !/^various artists$/i.test(x.name)).sort((a, b) => b.score - a.score).map(x => ({ mbid: x.artist_mbid, name: x.name })); }));
  return like.get(mbid);
}
export const cachedSimilar = id => store?.[id]?.l || null;
/** Zwanzig ähnliche Künstler samt Spotify-Nummer und Bild, einen Monat gemerkt. Kostet bei Spotify kein Kontingent */
export async function similarArtists(id, name, titles, onUpdate) {
  await load(); if (store[id]?.t > Date.now() - 30 * 864e5) return onUpdate();
  const mbid = await mbidOf(id, name, titles); if (!mbid) return; const raw = await near(mbid); if (!raw.length) return;
  const l = await Promise.all(raw.slice(0, 20).map(async x => { const e = await artistEntry(x.name).catch(() => null); return { name: x.name, id: e?.aid || '', img: (e?.aid && lib.images[e.aid]) || e?.albums.find(a => a.img)?.img || '' }; }));
  const save = () => { store[id] = { t: Date.now(), l }; Object.entries(store).sort((a, b) => b[1].t - a[1].t).slice(300).forEach(([k]) => delete store[k]); return db.set('aehnlich', store).catch(() => {}); }; await save(); onUpdate();
  // Statt Covern echte Fotos, wo es welche gibt
  const need = l.filter(x => x.id && !lib.images[x.id]); for (let i = 0; i < need.length; i += 5) await Promise.all(need.slice(i, i + 5).map(async x => { const v = await preview('artist', x.id).catch(() => null); if (v?.img) x.img = lib.images[x.id] = v.img; }));
  if (need.length) { await save(); onUpdate(); }
}

/** Woran man einen Titel im Radio wiedererkennt. schon: Menge solcher Schlüssel, die nicht noch einmal kommen sollen */
export const liedKey = t => plain(t.artists) + plain(t.name);
/** seed: { artist, aid, title? }. Ohne Titel wird es ein Künstler-Radio. mine(name): sammle ich den? Solche Künstler kommen etwas öfter */
export async function radio({ artist, aid, title, mine = () => false, schon = new Set(), n = 40 }) {
  let who = '', close = [];
  if (title) {
    const f = await json(LABS + 'recording-search/json?' + new URLSearchParams({ query: `${artist} ${title}` }));
    const hit = f?.find(x => norm(x.artist_credit_name).includes(norm(artist)) && plain(x.recording_name) === plain(title));
    if (hit) {
      const [sim, m] = await Promise.all([json(LABS + 'similar-recordings/json?' + new URLSearchParams({ recording_mbids: hit.recording_mbid, algorithm: ALG })), json(API + 'metadata/recording/?' + new URLSearchParams({ recording_mbids: hit.recording_mbid, inc: 'artist' }))]);
      who = m?.[hit.recording_mbid]?.artist?.artists?.[0]?.artist_mbid || ''; const per = new Map();
      close = (sim || []).filter(x => x.recording_mbid && x.recording_mbid !== hit.recording_mbid).sort((a, b) => b.score - a.score).filter(x => { const k = x.artist_credit_name || x.recording_mbid, c = per.get(k) || 0; per.set(k, c + 1); return c < 2; }).map(x => x.recording_mbid);
    }
  }
  // Zu vielen Titeln abseits der Charts gibt es kaum Hördaten. Dann zählt, wie nah sich die Künstler sind: die nächsten zuerst, eigene etwas öfter
  who ||= await artistMbid({ id: aid, name: artist }); const wide = [], own = [], spare = [];
  if (who) {
    const [l, order] = await Promise.all([json(`${API}lb-radio/artist/${who}?mode=easy&max_similar_artists=40&max_recordings_per_artist=4&pop_begin=0&pop_end=100`), near(who)]), rank = new Map(order.map((x, i) => [x.mbid, i]));
    const by = Object.entries(l || {}).filter(([, r]) => r.length).map(([k, r]) => { const id = r[0].similar_artist_mbid || k, n = r[0].similar_artist_name || ''; if (id === who) { own.push(...mix(r).slice(0, 2).map(x => x.recording_mbid)); return null; } return { r: mix(r), w: 1 / (1 + (rank.get(id) ?? 60) / 12) * (mine(n) ? 1.6 : 1) * (0.75 + Math.random() * 0.5) }; }).filter(Boolean).sort((a, b) => b.w - a.w);
    // Antwortet das Radio von ListenBrainz nicht (es soll bald eine Anmeldung verlangen), kommen die Titel ähnlicher Künstler aus dem eigenen Katalog
    if (!by.length && !own.length) for (const e of await Promise.all([{ name: artist }, ...order.slice(0, 24)].map(x => artistEntry(x.name).catch(() => null)))) spare.push(...mix((e?.albums || []).filter(a => a.type === 'album').flatMap(a => a.tracks.filter(t => t.uri).map(t => ({ ...t, aid: e.aid, album: { ...a, tracks: null } })))).slice(0, 2));
    for (const i of [0, 1]) wide.push(...by.slice(0, i ? 14 : 40).map(x => x.r[i]?.recording_mbid).filter(Boolean));
  }
  const recs = []; for (let i = 0; i < 90; i++) { if (close[i]) recs.push(close[i]); if (wide[i] && (i % 2 === 0 || close.length < 25)) recs.push(wide[i]); if (i === 2 && own[0]) recs.push(own[0]); if (i === 9 && own[1]) recs.push(own[1]); }
  const per = new Map(), seen = new Set(title ? [plain(artist) + plain(title)] : []);
  const out = [...await toTracks(recs), ...mix(spare)].filter(t => {
    const a = plain(t.artists), k = a + plain(t.name); if (seen.has(k) || schon.has(k) || (per.get(a) || 0) > 1) return false;
    seen.add(k); per.set(a, (per.get(a) || 0) + 1); return true;
  });
  if (!out.length) throw new Error('Dazu gibt es leider noch zu wenig Hördaten.');
  return out.slice(0, n);
}
