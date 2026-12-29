// Offener Katalog von Apple: Diskografien immer, einzelne Alben und Suche, wenn Spotify das Kontingent gesperrt hat.
// Spotify-Nummern der Titel kommen dann von ListenBrainz. Abgespielt wird weiterhin über Spotify.
import { norm } from './util.js';
import { bare, labelName } from './shard.js';

let zuletzt = 0; /** Wann wurde Apple zuletzt gefragt? Hintergrundarbeit lässt dem Stöbern den Vortritt */
export const ruhe = () => zuletzt;
const json = async (u, o) => { zuletzt = Date.now(); const r = await fetch(u, { signal: AbortSignal.timeout(20000), ...o }); if (!r.ok) throw new Error('Der Ersatzkatalog antwortet gerade nicht. Bitte gleich noch einmal versuchen.'); return r.json(); };
const memo = new Map();
const once = (k, f) => { if (!memo.has(k)) memo.set(k, f().catch(e => { memo.delete(k); throw e; })); return memo.get(k); };
const slim = x => { const m = x.collectionName.match(/ - (Single|EP)$/); return {
  id: 'ap' + x.collectionId, uri: '', name: x.collectionName.replace(/ - (Single|EP)$/, ''), artists: [{ id: '', name: x.artistName }],
  img: (x.artworkUrl100 || '').replace('100x100', '300x300'), big: (x.artworkUrl100 || '').replace('100x100', '600x600'), date: (x.releaseDate || '').slice(0, 10), year: +(x.releaseDate || '').slice(0, 4) || 0,
  label: '', type: m ? 'single' : 'album', total: x.trackCount, added: '', tracks: null, gs: x.primaryGenreName && x.primaryGenreName !== 'Music' ? [x.primaryGenreName.toLowerCase()] : [] }; };
const search = p => json('https://itunes.apple.com/search?' + new URLSearchParams({ entity: 'album', country: 'de', lang: 'en_us', ...p })).then(r => r.results.filter(x => x.collectionName));
/** Titelsuche mit Hörprobe, für js/hoerprobe.js */
export const songs = (term, limit) => json('https://itunes.apple.com/search?' + new URLSearchParams({ term, entity: 'song', country: 'de', lang: 'en_us', limit })).then(r => r.results.filter(x => x.previewUrl && x.trackName));
const uniq = l => [...new Map(l.map(a => [norm(a.name) + a.type + norm(a.artists[0].name), a])).values()];

export const isApple = id => /^ap\d+$/.test(id);
export { bare };
/** Künstler bei Apple. titles: bekannte Albumtitel, um Namensvettern auseinanderzuhalten.
    sure: false, wenn unklar bleibt, ob es der richtige ist */
export const artistOf = (name, titles) => once('w' + norm(name) + titles.length, async () => {
  const want = [...new Set(titles.map(bare))], by = new Map();
  (await search({ term: name, attribute: 'artistTerm', limit: 200 })).filter(x => norm(x.artistName) === norm(name)).forEach(x => { const g = by.get(x.artistId) || { id: x.artistId, l: [], hit: 0 }; g.l.push(x); const b = bare(slim(x).name); if (want.some(w => w === b || (w.length > 3 && b.startsWith(w + ' ')) || (b.length > 3 && w.startsWith(b + ' ')))) g.hit++; by.set(x.artistId, g); });
  const g = [...by.values()].sort((a, b) => b.hit - a.hit || b.l.length - a.l.length); if (!g.length) return { id: 0, l: [], sure: false };
  return { id: g[0].id, l: g[0].l, sure: g[0].hit > 0 || g.length === 1 || (!want.length && g[0].l.length >= 3 && g[0].l.length >= 0.8 * g.reduce((n, x) => n + x.l.length, 0)) };
});
/** Alle Veröffentlichungen eines Künstlers */
export const catalog = (name, titles) => once('k' + norm(name) + titles.length, async () => {
  const w = await artistOf(name, titles), sure = w.sure; if (!w.l.length) return { list: [], sure: false, id: 0 };
  // Die Suche ist gedeckelt, erst der Künstlereintrag selbst ist vollständig
  const all = !w.id ? w.l : await json('https://itunes.apple.com/lookup?' + new URLSearchParams({ id: w.id, entity: 'album', limit: 200, country: 'de', lang: 'en_us' })).then(r => r.results.filter(x => x.wrapperType === 'collection' && x.collectionName)).catch(() => []);
  const list = uniq((all.length ? all : w.l).map(slim)).sort((a, b) => b.date.localeCompare(a.date)); list.forEach(a => heads.set(a.id, a));
  return { list, sure, id: w.id };
});
const heads = new Map();
/** Neues vieler Künstler auf einmal: Map von Apples Künstlernummer auf Alben, neueste zuerst */
export async function recentOf(ids, n = 6) {
  const r = (await json('https://itunes.apple.com/lookup?' + new URLSearchParams({ id: ids.join(), entity: 'album', limit: n, sort: 'recent', country: 'de', lang: 'en_us' }))).results, m = new Map(); let cur;
  // Die Antwort nennt jeden Künstler und direkt danach seine Alben
  r.forEach(x => { if (x.wrapperType === 'artist') m.set(cur = x.artistId, []); else if (x.collectionName && cur) { const a = slim(x); heads.set(a.id, a); m.get(cur).push(a); } });
  return m;
}
/** Titel eines Künstlers, so wie Apple sie ordnet: das Beliebteste zuerst (nicht dokumentiert, aber geprüft). Rohform, siehe js/beliebt.js */
export const songsOf = id => once('t' + id, () => json('https://itunes.apple.com/lookup?' + new URLSearchParams({ id, entity: 'song', limit: 100, country: 'de', lang: 'en_us' })).then(r => r.results.filter(x => x.wrapperType === 'track' && x.kind === 'song' && x.trackName && x.collectionName)));
/** Das Album zu einem solchen Titel. Bei mehreren CDs nennt Apple nur die Zahl der einen, dann bleibt sie offen */
export const albumOf = x => { const a = slim({ ...x, artistName: x.collectionArtistName || x.artistName }); if (x.discCount > 1) a.total = 0; if (!heads.has(a.id)) heads.set(a.id, a); return { ...a }; };
/** Schon bekannter Kopf eines Albums, für die sofortige Anzeige */
export const peek = id => heads.get(id);
export const searchAlbums = q => once('q' + norm(q), async () => { const l = uniq((await search({ term: q, limit: 24 })).map(slim)); l.forEach(a => heads.set(a.id, a)); return l; });
/** Dasselbe Album bei Apple, zu Name und Künstler von Spotify */
export async function match(a) {
  const l = await once('m' + a.id, () => search({ term: `${a.artists[0]?.name} ${a.name}`, limit: 25 })), who = norm(a.artists[0]?.name), b = bare(a.name), same = l.filter(x => who ? norm(x.artistName).includes(who) || (who.length > 3 && who.includes(norm(x.artistName))) : true), of = x => bare(x.collectionName.replace(/ - (Single|EP)$/, ''));
  // Erst gleicher Titel, sonst andere Ausgabe (Deluxe, Remaster), wenn die Zahl der Titel passt
  const eqs = same.filter(x => of(x) === b), hit = eqs.length || !who ? eqs : same.filter(x => b.length > 3 && of(x).length > 3 && (of(x).startsWith(b) || b.startsWith(of(x))) && (!a.total || x.trackCount === a.total));
  const m = hit.sort((x, y) => a.total ? Math.abs(x.trackCount - a.total) - Math.abs(y.trackCount - a.total) : 0).map(slim)[0] || null;
  if (m) heads.set(m.id, m); return m;
}
/** Album mit Titeln. onTracks kommt zuerst ohne, dann mit Spotify-Nummern */
export async function albumById(id, onTracks) {
  const r = (await once('l' + id, () => json('https://itunes.apple.com/lookup?' + new URLSearchParams({ id: id.slice(2), entity: 'song', limit: 200, country: 'de', lang: 'en_us' })))).results;
  const head = r.find(x => x.wrapperType === 'collection'); if (!head) throw new Error('Dieses Album habe ich nicht gefunden.');
  const a = slim(head); a.label = labelName(head.copyright).slice(0, 80);
  a.tracks = r.filter(x => x.wrapperType === 'track' && x.kind === 'song').map(t => ({ uri: '', name: t.trackName, n: t.trackNumber, d: t.discNumber, ms: t.trackTimeMillis, artists: t.artistName, explicit: t.trackExplicitness === 'explicit' }));
  onTracks?.({ ...a, busy: true });
  const m = await once('s' + id, () => json('https://labs.api.listenbrainz.org/spotify-id-from-metadata/json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a.tracks.map(t => ({ artist_name: t.artists, release_name: a.name, track_name: t.name }))) }));
  a.tracks.forEach(t => { const x = m.find(y => y.track_name === t.name && y.artist_name === t.artists)?.spotify_track_ids?.[0]; if (/^\w{22}$/.test(x || '')) t.uri = 'spotify:track:' + x; });
  return a;
}
