// Spotify liefert privaten Apps keine Genres mehr. Quelle ist deshalb MusicBrainz (max. 1 Anfrage/Sekunde).
import { db, norm, sleep } from './util.js';

const MAP = [
  ['Hip-Hop', /hip.?hop|\brap\b|trap|boom bap|grime|drill|g-funk/],
  ['R&B & Soul', /r&b|rnb|soul|funk|motown|disco|rhythm and blues/],
  ['Metal', /metal|grindcore|djent/],
  ['Punk', /(?<!post.)punk|hardcore|\bemo\b/],
  ['Jazz', /jazz|bebop|\bbop\b|big band|swing/],
  ['Klassik', /classical|baroque|opera|orchestra|romantic|composer|chamber/],
  ['Soundtrack', /soundtrack|score|musical/],
  ['Ambient', /ambient|drone|new age/],
  ['Electronic', /electro|techno|house|trance|edm|\bidm\b|drum and bass|dubstep|downtempo|trip.?hop|(uk|future|speed) garage|2-step|synthwave|breakbeat|jungle/],
  ['Reggae', /reggae|\bdub\b|\bska\b|dancehall/],
  ['Latin', /latin|salsa|reggaeton|bossa|samba|cumbia|\bmpb\b|tango/],
  ['Afro & Global', /afro|highlife|world|\braï\b|k-pop|j-pop/],
  ['Country & Folk', /country|folk|americana|bluegrass|singer.?songwriter/],
  ['Blues', /blues/],
  ['Indie & Alternative', /indie|alternative|shoegaze|dream pop|post-rock|new wave|post-punk|grunge/],
  ['Rock', /rock|psychedelic/],
  ['Pop', /pop|schlager|chanson/],
];
export const MAIN = MAP.map(m => m[0]);
export const NONE = 'Ohne Genre';

export function classify(tags) {
  const score = {};
  tags.forEach(([n, c]) => { const m = MAP.find(([, re]) => re.test(n)); if (m) score[m[0]] = (score[m[0]] || 0) + c; });
  return Object.entries(score).sort((a, b) => b[1] - a[1])[0]?.[0] || NONE;
}

export const genres = {
  artists: {}, overrides: {}, albums: {}, pending: 0,
  async load() { this.artists = await db.get('genres') || {}; this.overrides = await db.get('overrides') || {}; this.albums = await db.get('albumGenres') || {}; },
  of(a) { return this.overrides[a.id] || this.albums[a.id] || this.artists[a.artists[0]?.id]?.main || NONE; },
  tags(a) { return this.artists[a.artists[0]?.id]?.tags || []; },
  async set(id, g) { if (g) this.overrides[id] = g; else delete this.overrides[id]; await db.set('overrides', this.overrides); },
};

async function lookup(name) {
  const q = `artist:"${name.replace(/["\\]/g, '\\$&')}"`;
  const r = await fetch('https://musicbrainz.org/ws/2/artist?' + new URLSearchParams({ query: q, limit: 8, fmt: 'json' }));
  if (!r.ok) throw new Error('MusicBrainz ' + r.status);
  const n = norm(name), sum = a => (a.tags || []).reduce((s, t) => s + Math.max(0, t.count), 0);
  const hit = ((await r.json()).artists || [])
    .filter(a => norm(a.name) === n || (a.aliases || []).some(x => norm(x.name) === n))
    .sort((a, b) => sum(b) - sum(a))[0];
  const tags = (hit?.tags || []).filter(t => t.count > 0).sort((a, b) => b.count - a.count).slice(0, 12).map(t => [t.name.toLowerCase(), t.count]);
  return { main: classify(tags), tags: tags.slice(0, 5).map(t => t[0]), mbid: hit?.id || '' };
}

export async function artistMbid(a) {
  const known = genres.artists[a.id];
  if (known?.mbid !== undefined) return known.mbid;
  for (let i = 0; i < 6; i++) {
    try { const r = await lookup(a.name); genres.artists[a.id] = known ? { ...known, mbid: r.mbid } : r; await db.set('genres', genres.artists); return r.mbid; }
    catch { await sleep(1800); }
  }
  return '';
}

let running = false;
/** Lädt fehlende Genres im Hintergrund, häufigste Artists zuerst. */
export async function fillGenres(albums, onUpdate) {
  if (running) return;
  running = true;
  try {
    const count = new Map();
    albums.forEach(a => { const x = a.artists[0]; if (x?.id && !genres.artists[x.id]) { const c = count.get(x.id) || { ...x, n: 0 }; c.n++; count.set(x.id, c); } });
    const todo = [...count.values()].sort((a, b) => b.n - a.n);
    let fails = 0;
    for (let i = 0; i < todo.length; i++) {
      genres.pending = todo.length - i;
      try { genres.artists[todo[i].id] = await lookup(todo[i].name); fails = 0; }
      catch { if (++fails >= 20) break; await sleep(fails < 8 ? 2000 : 15000); i--; continue; }
      if (i % 5 === 4) { await db.set('genres', genres.artists); onUpdate(); }
      await sleep(1100);
    }
    await db.set('genres', genres.artists);
  } finally { genres.pending = 0; running = false; onUpdate(); }
}
