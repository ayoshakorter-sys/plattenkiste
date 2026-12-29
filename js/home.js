// Inhalte der Startseite. Vorschläge kommen aus ListenBrainz (ähnliche Künstler) und dem Albumkatalog, nicht von Spotify.
import { lib, shelf, artists, favArtistIds } from './library.js';
import { artistMbid } from './genres.js';
import { hist } from './history.js';
import { bare } from './shard.js';
import { rgId } from './catalog.js';
import { marksByArtist, mark } from './explore.js';
import { near } from './radio.js';
import { db, norm, sleep } from './util.js';

const DAY = 864e5, API = 'https://api.listenbrainz.org/1/';
export const day = () => new Date().toLocaleDateString('sv'); // 2026-12-27
/** Zufall, der einen Tag lang gleich bleibt, damit die Seite nicht bei jedem Öffnen anders aussieht */
export function daily(list, n, salt = '') {
  let h = 2166136261; for (const c of day() + salt) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 2 ** 32; };
  const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n);
}
/** Lange gespeichert und in letzter Zeit nicht gehört */
export function forgotten(n) {
  const old = new Date(Date.now() - 120 * DAY).toISOString(), played = new Set(hist.list.filter(x => x.t > Date.now() - 90 * DAY).map(x => x.album?.id));
  return daily(shelf().filter(a => a.added < old && !played.has(a.id) && a.type !== 'single'), n, 'vergessen');
}
/** Alben der Mediathek, die in den letzten sieben Tagen Jahrestag hatten, runde Zahlen zuerst */
export function anniversaries(n) {
  const now = new Date(), week = new Set(Array.from({ length: 7 }, (_, i) => new Date(now - i * DAY).toLocaleDateString('sv').slice(5)));
  return shelf().filter(a => a.date?.length === 10 && a.date.slice(5) !== '01-01' && week.has(a.date.slice(5)) && a.type !== 'single').map(a => [a, new Date(now).getFullYear() - a.year - (a.date.slice(5) > now.toLocaleDateString('sv').slice(5) ? 1 : 0)])
    .filter(x => x[1] > 0).sort((x, y) => (y[1] % 10 === 0) - (x[1] % 10 === 0) || (y[1] % 5 === 0) - (x[1] % 5 === 0) || y[1] - x[1]).slice(0, n);
}
const json = async (u, o) => { const r = await fetch(u, { signal: AbortSignal.timeout(20000), ...o }).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };
/** Künstler, zu denen Ähnliches gesucht wird: gerade Gehörtes, Favoriten und viel Gesammeltes, das Wichtigste zuerst */
export function ranked() {
  const w = new Map(), up = (a, v) => { if (!a?.id || !a.name || /^various artists$/i.test(a.name)) return; const e = w.get(a.id) || { id: a.id, name: a.name, w: 0 }; e.w += v; w.set(a.id, e); };
  hist.list.filter(x => x.t > Date.now() - 21 * DAY).forEach(x => up(x.artists[0], 1));
  const fav = favArtistIds(); artists().forEach(a => up(a, Math.min(4, a.count || 0) + (fav.has(a.id) ? 4 : 0)));
  return [...w.values()].sort((a, b) => b.w - a.w);
}
function seeds(n, mixed) {
  const top = ranked().slice(0, 40); return mixed ? top.sort(() => Math.random() - 0.5).slice(0, n) : daily(top, n, 'seeds');
}
export const home = { day: '', rows: [], busy: false };
let tried = 0; // bringt ein Versuch nichts, erst später wieder
export const loadHome = async () => Object.assign(home, await db.get('home') || {}, { busy: false });
/** Vorschläge des Tages: [{ name, id, items }]. mixed: andere Künstler als heute früh */
export async function suggestAlbums(onUpdate, mixed) {
  if (home.busy || (!mixed && Date.now() - tried < 30 * 60000) || (!mixed && home.day === day() && home.rows.length) || lib.albums.length + hist.list.length < 3) return;
  home.busy = true; tried = Date.now(); if (mixed) onUpdate();
  const rows = [], mine = new Set(lib.albums.map(a => norm(a.artists[0]?.name))), used = new Set();
  try {
    const cat = await marksByArtist();
    for (const s of seeds(6, mixed)) {
      if (rows.length > 2) break;
      const id = await artistMbid(s); if (!id) continue;
      const r = await json(`${API}lb-radio/artist/${id}?mode=easy&max_similar_artists=30&max_recordings_per_artist=2&pop_begin=0&pop_end=100`) || (await near(id)).slice(0, 40).map(x => [{ similar_artist_name: x.name }]); if (!Object.keys(r).length) { await sleep(1000); continue; }
      const items = [], open = [];
      for (const l of Object.values(r)) {
        const n = l[0]?.similar_artist_name, k = bare(n || ''); if (!k || norm(n) === norm(s.name) || mine.has(norm(n)) || used.has(k)) continue;
        const a = cat.get(k); used.add(k); if (a) items.push(mark(a[Math.floor(Math.random() * Math.min(3, a.length))])); else if (l[0].recording_mbid) open.push(l[0].recording_mbid);
      }
      // Wer nicht im Katalog steht, kommt mit dem Album seines meistgehörten Titels dazu
      if (items.length < 12 && open.length) {
        const m = await json(`${API}metadata/recording/?` + new URLSearchParams({ recording_mbids: open.slice(0, 20).join(), inc: 'artist release' }));
        Object.values(m || {}).forEach(({ release: x, artist }) => { if (x?.name && x.caa_id) items.push({ title: x.name, artist: x.album_artist_name || artist?.name || '', year: x.year || 0, sp: '', rg: x.release_group_mbid ? rgId(x.release_group_mbid).slice(2) : '', img: `https://coverartarchive.org/release/${x.caa_release_mbid}/${x.caa_id}-250.jpg` }); });
      }
      if (items.length < 4) continue;
      rows.push({ id: s.id, name: s.name, items: items.sort(() => Math.random() - 0.5).slice(0, 14) });
      Object.assign(home, { rows: [...rows] }); onUpdate();
    }
    if (rows.length) { Object.assign(home, { rows, day: day() }); await db.set('home', { rows, day: home.day }); }
  } finally { home.busy = false; onUpdate(); }
}
