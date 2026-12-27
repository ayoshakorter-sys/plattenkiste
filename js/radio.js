// Ähnliche Titel aus ListenBrainz (was Leute zusammen hören). Die liefern Spotify-Nummern gleich mit,
// deshalb kostet das keine Anfragen bei Spotify.
import { artistMbid } from './genres.js';
import { norm } from './util.js';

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

/** seed: { artist, aid, title? }. Ohne Titel wird es ein Künstler-Radio. */
export async function radio({ artist, aid, title }) {
  const recs = [];
  let who = '';
  if (title) {
    const f = await json(LABS + 'recording-search/json?' + new URLSearchParams({ query: `${artist} ${title}` }));
    const hit = f?.find(x => norm(x.artist_credit_name).includes(norm(artist)) && plain(x.recording_name) === plain(title));
    if (hit) {
      const [sim, m] = await Promise.all([json(LABS + 'similar-recordings/json?' + new URLSearchParams({ recording_mbids: hit.recording_mbid, algorithm: ALG })), json(API + 'metadata/recording/?' + new URLSearchParams({ recording_mbids: hit.recording_mbid, inc: 'artist' }))]);
      who = m?.[hit.recording_mbid]?.artist?.artists?.[0]?.artist_mbid || '';
      recs.push(...(sim || []).filter(x => x.recording_mbid && x.recording_mbid !== hit.recording_mbid).sort((a, b) => b.score - a.score).slice(0, 60).map(x => x.recording_mbid));
    }
  }
  if (recs.length < 30) {
    who ||= await artistMbid({ id: aid, name: artist });
    const l = who && await json(`${API}lb-radio/artist/${who}?mode=easy&max_similar_artists=18&max_recordings_per_artist=3&pop_begin=0&pop_end=100`);
    if (l) recs.push(...mix(Object.values(l).flat().map(x => x.recording_mbid)));
  }
  const per = new Map(), seen = new Set(title ? [plain(artist) + plain(title)] : []);
  const out = (await toTracks(recs)).filter(t => {
    const a = plain(t.artists), k = a + plain(t.name); if (seen.has(k) || (per.get(a) || 0) > 1) return false;
    seen.add(k); per.set(a, (per.get(a) || 0) + 1); return true;
  });
  if (!out.length) throw new Error('Dazu gibt es leider noch zu wenig Hördaten.');
  return out.slice(0, 40);
}
