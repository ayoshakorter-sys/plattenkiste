// Spotify liefert privaten Apps keine Genres mehr. Quelle ist deshalb MusicBrainz (max. 1 Anfrage/Sekunde).
import { mb, searchDown } from './mbrainz.js';
import { db, norm, sleep } from './util.js';
import { KNOWN } from './genrelist.js';

const MAP = [
  ['Hip-Hop', /hip.?hop|\brap\b|trap|boom bap|grime|drill|g-funk/],
  ['R&B & Soul', /r&b|rnb|soul|funk|motown|disco|rhythm and blues/],
  ['Metal', /metal|grindcore|djent/],
  ['Punk', /(?<!post.)punk|hardcore|\bemo\b/],
  ['Jazz', /jazz|bebop|\bbop\b|big band|swing/],
  ['Klassik', /classical|baroque|opera|orchestra|romantic|composer|chamber/],
  ['Soundtrack', /soundtrack|score|musical/],
  ['Ambient', /ambient|drone|new age/],
  ['Electronic', /electro|techno|house|trance|edm|\bidm\b|drum and bass|dubstep|downtempo|trip.?hop|(uk|future|speed) garage|2-step|synthwave|breakbeat|jungle|\bdance\b|\bbass\b/],
  ['Karibik', /kompa|konpa|compas|zouk|soca\b|calypso|cadence|haiti|caribbean|biguine|gwo ka|mento|méringue|\brara\b/],
  ['Reggae', /reggae(?!ton)|\bdub\b|\bska\b|dancehall/],
  ['Latin', /latin|salsa|reggaeton|bossa|samba|cumbia|\bmpb\b|tango/],
  ['Afro & Global', /afro|african|highlife|kizomba|kuduro|amapiano|singeli|gqom|soukous|mbalax|semba|world|\braï\b|k-pop|j-pop/],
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

/** Einheitliche Schreibweise: „Konpa“, „Compas“ und „kompa music“ sind dasselbe. */
const SAME = { konpa: 'kompa', compas: 'kompa', 'compas direct': 'kompa', 'konpa dirèk': 'kompa', 'intelligent dance music': 'idm', 'hip-hop': 'hip hop', rap: 'hip hop', 'hip-hop/rap': 'hip hop', 'r&b': 'r&b', 'rhythm and blues': 'r&b', 'rnb': 'r&b', 'música popular brasileira': 'mpb', "jungle/drum'n'bass": 'drum and bass', "drum'n'bass": 'drum and bass', 'afro-beat': 'afrobeat', 'zouk-love': 'zouk love', soca: 'soca', 'electronic music': 'electronic', 'worldwide': 'world', 'world music': 'world' };
export const canon = g => { const x = g.toLowerCase().trim().replace(/\s+/g, ' '); return SAME[x] || SAME[x.replace(/ music$/, '')] || x.replace(/ music$/, ''); };
export const pretty = g => /^(idm|mpb|edm|ebm|uk|r&b)\b/.test(g) ? g.replace(/^\S+/, x => x.toUpperCase()) : g[0].toUpperCase() + g.slice(1);
/** Alle Schreibweisen eines Genres für Suchen in anderen Diensten */
export const variants = g => [...new Set([canon(g), ...Object.keys(SAME).filter(k => SAME[k] === canon(g) && k.length > 3)])];
export const allGenres = () => [...new Set([...KNOWN].map(canon))];
const uniq = l => [...new Set(l)];

/** Führt MusicBrainz-Tags (mit Gewicht) und Wikidata-Genres zusammen. */
function merge(e) {
  const mb = e.mbw || (e.tags || []).map((t, i) => [t, 5 - i]);
  e.main = classify([...mb, ...(e.wd || []).map(g => [g, 5]), ...(e.sp || []).map(g => [g, 3]), ...(e.ap || []).map(g => [g, 4])]);
  e.sub = uniq([...(e.wd || []).map(canon), ...(e.sp || []), ...mb.map(t => canon(t[0])).filter(t => KNOWN.has(t) || t === 'kompa'), ...(e.ap || []).filter(t => KNOWN.has(t))]).slice(0, 14);
  return e;
}

export const genres = {
  artists: {}, overrides: {}, albums: {}, raw: {}, mine: {}, open: {}, pending: 0,
  async load() {
    for (const [k, f] of [['genres', 'artists'], ['overrides', 'overrides'], ['albumGenres', 'albums'], ['albumRaw', 'raw'], ['mySubs', 'mine'], ['openGenres', 'open']]) this[f] = await db.get(k) || {};
    Object.values(this.artists).forEach(e => { if (!e.sub) { if (!e.wdDone) e.mbDone = true; merge(e); } });
  },
  of(a) { const m = this.artists[a.artists[0]?.id]?.main; return this.overrides[a.id] || this.albums[a.id] || (m && m !== NONE ? m : '') || (this.open[a.id] || a.gs ? classify((this.open[a.id] || a.gs).map((g, i) => [g, 9 - i])) : NONE); },
  /** Genres aus den offenen Quellen merken, die zum Album selbst gehören */
  learn(id, gs) { const l = uniq((gs || []).map(canon)); if (!l.length || this.open[id]?.join() === l.join()) return; delete this.open[id]; this.open[id] = l; const k = Object.keys(this.open); k.slice(0, Math.max(0, k.length - 3000)).forEach(x => delete this.open[x]); clearTimeout(this.saving); this.saving = setTimeout(() => db.set('openGenres', this.open).catch(() => {}), 1500); },
  /** Subgenres eines Albums: automatisch gefundene, aus Apple Musik und eigene */
  subs(a) {
    const id = a.artists[0]?.id, m = this.mine[id], r = this.raw[a.id], l = [...(m?.add || []), ...(this.open[a.id] || a.gs || []).map(canon).filter(g => KNOWN.has(g)), ...(this.artists[id]?.sub || []), ...(r ? [r] : [])];
    return uniq(m?.off?.length ? l.filter(x => !m.off.includes(x)) : l);
  },
  country(a) { return this.artists[a.artists[0]?.id]?.cc || ''; },
  async set(id, g) { if (g) this.overrides[id] = g; else delete this.overrides[id]; await db.set('overrides', this.overrides); },
  async setSub(artistId, sub, on) {
    const m = this.mine[artistId] ||= { add: [], off: [] }, s = canon(sub), auto = this.artists[artistId]?.sub?.includes(s);
    m.add = m.add.filter(x => x !== s); m.off = m.off.filter(x => x !== s);
    if (on && !auto) m.add.push(s); if (!on) m.off.push(s);
    await db.set('mySubs', this.mine);
  },
};
export async function addSpotifyGenre(ids, g) {
  let n = 0;
  ids.forEach(id => { const e = genres.artists[id] ||= {}; if (!e.sp?.includes(g)) { e.sp = [...(e.sp || []), g]; merge(e); n++; } });
  if (n) await db.set('genres', genres.artists);
}
/** subs: { name: 1 (nur) | -1 (ohne) } */
export function subMatch(a, subs) {
  const e = Object.entries(subs || {}); if (!e.length) return true;
  const have = genres.subs(a), want = e.filter(x => x[1] > 0);
  return !e.some(([s, v]) => v < 0 && have.includes(s)) && (!want.length || want.some(([s]) => have.includes(s)));
}

/** Genres und Herkunft aus Wikidata, exakt über die Spotify-ID, viele Künstler pro Anfrage */
async function wikidata(ids) {
  const v = ids.filter(x => /^\w+$/.test(x)).map(x => `"${x}"`).join(' ');
  const q = `SELECT ?sp (GROUP_CONCAT(DISTINCT ?gl;separator="|") AS ?g) (GROUP_CONCAT(DISTINCT ?iso;separator="|") AS ?c) (SAMPLE(?m) AS ?mb) WHERE { VALUES ?sp { ${v} } ?a wdt:P1902 ?sp. OPTIONAL { ?a wdt:P434 ?m } OPTIONAL { ?a wdt:P136 ?x. ?x rdfs:label ?gl FILTER(LANG(?gl) IN ("en","mul")) } OPTIONAL { ?a (wdt:P495|wdt:P27)/wdt:P297 ?iso } } GROUP BY ?sp`;
  const r = await fetch('https://query.wikidata.org/sparql?' + new URLSearchParams({ query: q }), { headers: { Accept: 'application/sparql-results+json' } });
  if (!r.ok) throw new Error('Wikidata ' + r.status);
  return new Map((await r.json()).results.bindings.map(b => [b.sp.value, { wd: uniq((b.g?.value || '').split('|').filter(Boolean).map(canon)), cc: (b.c?.value || '').split('|')[0], mbid: b.mb?.value || '' }]));
}
/** MusicBrainz-Tags für viele Künstler auf einmal, über ListenBrainz */
async function tagsOf(mbids) {
  const m = new Map(); if (!mbids.length) return m;
  const r = await fetch('https://api.listenbrainz.org/1/metadata/artist/?' + new URLSearchParams({ artist_mbids: mbids.join(), inc: 'tag' }));
  if (!r.ok) throw new Error('ListenBrainz ' + r.status);
  (await r.json()).forEach(a => m.set(a.artist_mbid || a.mbid, (a.tag?.artist || []).filter(t => t.count > 0).sort((x, y) => y.count - x.count).slice(0, 14).map(t => [t.tag.toLowerCase(), t.count])));
  return m;
}
/** Letzte Quelle: das Genre, unter dem Apple Musik die Alben führt */
async function apple(name) {
  const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term: name, entity: 'album', attribute: 'artistTerm', limit: 12, country: 'us' }));
  if (!r.ok) throw new Error('Apple ' + r.status);
  const n = new Map(); (await r.json()).results.filter(x => norm(x.artistName) === norm(name) && x.primaryGenreName && x.primaryGenreName !== 'Music').forEach(x => { const g = canon(x.primaryGenreName); n.set(g, (n.get(g) || 0) + 1); });
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]);
}
async function batch(ids) {
  const m = await wikidata(ids), t = await tagsOf([...new Set([...m.values()].map(x => x.mbid).filter(Boolean))]).catch(() => new Map());
  ids.forEach(id => {
    const e = genres.artists[id] || {}, x = m.get(id), tags = t.get(x?.mbid);
    genres.artists[id] = merge({ ...e, wd: x?.wd || e.wd || [], cc: x?.cc || e.cc || e.mcc || '', wdDone: 2, ...(tags && { mbw: tags, mbid: x.mbid, mbDone: true }) });
  });
  await db.set('genres', genres.artists);
}
const bare = id => (genres.artists[id]?.main || NONE) === NONE;
const looking = new Map();
/** Genre eines gerade geöffneten Künstlers sofort holen, ohne auf den Hintergrundlauf zu warten */
export function genreNow(a) {
  if (!a?.id || !bare(a.id) || genres.artists[a.id]?.apDone) return null;
  if (!looking.has(a.id)) looking.set(a.id, (async () => {
    if (genres.artists[a.id]?.wdDone !== 2) await batch([a.id]).catch(() => {});
    if (bare(a.id) && !genres.artists[a.id]?.mbDone) await lookup(a.name).then(r => { const e = genres.artists[a.id]; genres.artists[a.id] = merge({ ...e, ...r, cc: e?.cc || r.mcc || '' }); }).catch(() => {});
    if (bare(a.id)) await apple(a.name).then(ap => { genres.artists[a.id] = merge({ ...genres.artists[a.id], ap, apDone: true }); }).catch(() => {});
    await db.set('genres', genres.artists);
    return !bare(a.id);
  })().finally(() => looking.delete(a.id)));
  return looking.get(a.id);
}

async function lookup(name, bg) {
  const q = `artist:"${name.replace(/["\\]/g, '\\$&')}"`;
  const d = await mb('artist?' + new URLSearchParams({ query: q, limit: 8 }), 1, bg); if (!d) throw new Error('MusicBrainz antwortet nicht');
  const n = norm(name), sum = a => (a.tags || []).reduce((s, t) => s + Math.max(0, t.count), 0);
  const hit = (d.artists || [])
    .filter(a => norm(a.name) === n || (a.aliases || []).some(x => norm(x.name) === n))
    .sort((a, b) => sum(b) - sum(a))[0];
  const tags = (hit?.tags || []).filter(t => t.count > 0).sort((a, b) => b.count - a.count).slice(0, 12).map(t => [t.name.toLowerCase(), t.count]);
  return { mbw: tags, mbid: hit?.id || '', mbDone: true, ...(hit?.country && { mcc: hit.country }) };
}

export async function artistMbid(a, bg) {
  const known = genres.artists[a.id];
  if (known?.mbid !== undefined) return known.mbid;
  for (let i = 0; i < 6; i++) {
    try { const r = await lookup(a.name, bg); genres.artists[a.id] = merge({ ...known, ...r, cc: known?.cc || r.mcc || '' }); await db.set('genres', genres.artists); return r.mbid; }
    catch { if (searchDown()) return ''; await sleep(1800); }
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
    albums.forEach(a => { const x = a.artists[0]; const e = genres.artists[x?.id]; if (x?.id && (!(e?.mbDone && e.wdDone) || (bare(x.id) && !e.apDone))) { const c = count.get(x.id) || { ...x, n: 0 }; c.n++; count.set(x.id, c); } });
    const open = [...count.values()].sort((a, b) => b.n - a.n), wd = open.filter(a => { const e = genres.artists[a.id]; return !e?.wdDone || (!e.mbDone && e.wdDone !== 2); });
    for (let i = 0; i < wd.length; i += 80) {
      const part = wd.slice(i, i + 80).map(a => a.id);
      try {
        await batch(part); onUpdate();
      } catch { break; } // beim nächsten Abgleich weiter
      await sleep(1000);
    }
    // MusicBrainz ergänzt, zuerst dort, wo noch gar nichts bekannt ist
    const todo = open.filter(a => !genres.artists[a.id]?.mbDone).sort((a, b) => !!genres.artists[a.id]?.sub?.length - !!genres.artists[b.id]?.sub?.length || b.n - a.n);
    let fails = 0;
    for (let i = 0; i < todo.length; i++) {
      genres.pending = todo.length - i;
      try { const id = todo[i].id, r = await lookup(todo[i].name, true), e = genres.artists[id]; genres.artists[id] = merge({ ...e, ...r, cc: e?.cc || r.mcc || '' }); fails = 0; }
      catch { if (++fails >= 20) break; await sleep(fails < 8 ? 2000 : 15000); i--; continue; }
      if (i % 5 === 4) { await db.set('genres', genres.artists); onUpdate(); }
    }
    // Was jetzt noch ohne Genre ist, bei Apple nachsehen (erlaubt etwa 20 Anfragen pro Minute)
    const rest = open.filter(a => bare(a.id) && !genres.artists[a.id]?.apDone);
    for (let i = 0, bad = 0; i < rest.length && bad < 3; i++) {
      genres.pending = rest.length - i;
      try { const ap = await apple(rest[i].name); genres.artists[rest[i].id] = merge({ ...genres.artists[rest[i].id], ap, apDone: true }); bad = 0; } catch { bad++; await sleep(20000); continue; }
      if (i % 5 === 4) { await db.set('genres', genres.artists); onUpdate(); }
      await sleep(3300);
    }
    await db.set('genres', genres.artists);
  } finally { genres.pending = 0; running = false; onUpdate(); }
}
