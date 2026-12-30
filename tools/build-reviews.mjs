// Baut data/reviews.json: besprochene Alben mit Bewertung, kurzem Anreißer und Link zur ganzen Kritik.
// Aufruf: node tools/build-reviews.mjs (täglich genügt, nur Neues wird nachgeschlagen)
// Es werden nur die Übersichtsseiten und Feeds gelesen, keine ganzen Texte übernommen.
import { readFile, writeFile } from 'node:fs/promises';
import { bare, shardOf } from '../js/shard.js';
import { canon, allGenres } from '../js/genres.js';
import { sleep, get, text, short, tag, items, day, walk, clean, alike, who, ask, q, musicbrainz, uuid, mixmag } from './lib.mjs';
const FILE = new URL('../data/reviews.json', import.meta.url), DAYS = 400;
const quoted = t => { const m = text(t).match(/^(.*?)(?:,| [–-])\s*[“„"](.+)[”“"]/); return m && { artist: m[1].trim(), title: m[2].trim() }; };

const old = JSON.parse(await readFile(FILE, 'utf8').catch(() => '{"l":[]}')), seen = new Map(old.l.flatMap(a => a.r.map(r => [r.u, r])));
const SOURCES = {
  async pf() {
    const l = new Map();
    for (const u of ['https://pitchfork.com/reviews/best/albums/', 'https://pitchfork.com/reviews/albums/']) {
      const m = (await get(u)).match(/__PRELOADED_STATE__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/); if (!m) throw Error('Pitchfork: Seite anders aufgebaut');
      walk(JSON.parse(m[1]), o => { if (o.ratingValue?.score != null && o.url && o.source?.hed) l.set(o.url, { artist: text(o.subHed?.name), title: text(o.dangerousHed || o.source.hed), u: new URL(o.url, u).href, d: day(o.pubDate), v: o.ratingValue.score, m: 10, x: short(o.source.dek), b: u.includes('/best/') || o.ratingValue.isBestNewMusic || l.get(o.url)?.b ? 1 : 0 }); });
      await sleep(1500);
    }
    return [...l.values()];
  },
  async me() {
    const t = await get('https://www.musikexpress.de/reviews/'), l = [];
    for (const c of t.split('asmb-teaser-releases').slice(1)) {
      if (!/category-reviews-musik/.test(c.slice(0, 400))) continue;
      const u = c.match(/href="(https:\/\/www\.musikexpress\.de\/reviews\/[^"]+)"/)?.[1], v = +c.match(/itemprop="ratingValue" content="([\d.]+)"/)?.[1];
      const artist = text(c.match(/teaser-title">([\s\S]*?)<\/div>/)?.[1]), title = text(c.match(/teaser-subtitle">([\s\S]*?)<\/div>/)?.[1]); if (!u || !artist || !title || !v) continue;
      const s = seen.get(u); let d = s?.d, x = s?.x;
      if (!s) { await sleep(1500); const p = await get(u).catch(() => ''); d = day(p.match(/"datePublished":"([^"]+)"/)?.[1] || Date.now()); x = short(p.match(/<meta property="og:description" content="([^"]*)"/)?.[1] || p.match(/<meta name="description" content="([^"]*)"/)?.[1]); }
      l.push({ artist, title, u, d, v, m: 6, x });
    }
    return l;
  },
  async ra() {
    const m = (await get('https://ra.co/reviews/albums')).match(/__NEXT_DATA__[^>]*>([\s\S]*?)<\/script>/); if (!m) throw Error('RA: Seite anders aufgebaut');
    const l = []; walk(JSON.parse(m[1]), o => { if (o.__typename !== 'Review' || !o.contentUrl) return; const k = o.title.indexOf(' - '); if (k > 0) l.push({ artist: o.title.slice(0, k).trim(), title: o.title.slice(k + 3).trim(), u: 'https://ra.co' + o.contentUrl, d: day(o.date), x: short(o.blurb), b: o.recommended ? 1 : 0 }); }); return l;
  },
  /** Feed mit Text, dazu die Übersicht der Rubrik: was der Feed schon vergessen hat, wird einzeln nachgelesen */
  async bc() {
    const l = items(await get('https://daily.bandcamp.com/feed')).filter(i => /<category>Album of the Day/.test(i)).map(i => ({ ...quoted(tag(i, 'title')), u: text(tag(i, 'link')), d: day(text(tag(i, 'pubDate'))), x: short((tag(i, 'description').match(/<p>(?!<a)[\s\S]*?<\/p>/) || [''])[0]), b: 1 }));
    const have = new Set([...l.map(x => x.u), ...[...seen.keys()]]), more = [];
    for (let page = 1; page < ([...have].filter(u => u.includes('daily.bandcamp')).length < 60 ? 4 : 2); page++) {
      await sleep(1500); const h = await get('https://daily.bandcamp.com/album-of-the-day?page=' + page).catch(() => '');
      for (const m of h.matchAll(/&middot;<\/span>\s*([A-Z][a-z]+ \d+, \d{4})\s*<\/div>\s*<div class="title-wrapper"><a class="title" href="(\/album-of-the-day\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) { const u = 'https://daily.bandcamp.com' + m[2]; if (!have.has(u)) { have.add(u); more.push({ ...quoted(m[3]), u, d: day(m[1] + ' UTC'), b: 1 }); } }
    }
    for (const x of more.slice(0, 80)) { await sleep(1200); x.x = short((await get(x.u).catch(() => '')).match(/<p[ >](?:(?!<\/p>)[\s\S]){120,}<\/p>/)?.[0]); if (x.x) l.push(x); }
    return l;
  },
  /** The Needle Drop: der Feed nennt die Punkte als Schlagwort, ältere Kritiken stehen in der Übersicht. Eine 7/10 heißt dort „tag-710“ */
  async nd() {
    const W = 'https://theneedledrop.com', l = new Map(), split = t => { const m = text(t).match(/^(.+?)\s+[-–—]\s+(.+)$/); return m && { artist: m[1], title: m[2] }; }, put = (t, u, d, v, x) => { const k = split(t); if (k && u && d) l.set(u, { ...k, u, d, x: short(x), ...(v !== undefined && v !== null && { v, m: 10 }), ...(v >= 8 && { b: 1 }) }); };
    const known = [...seen.keys()].filter(u => u.startsWith(W)).length;
    for (let p = 1; p <= (known < 60 ? 12 : 1); p++) {
      if (p > 1) await sleep(2000); const h = await get(`${W}/album-reviews/${p > 1 ? `page/${p}/` : ''}`).catch(e => { if (p === 1) throw e; return ''; });
      for (const c of h.split('blog__item_masonry').slice(1)) { const m = c.match(/<h3><a href="(\/album-reviews\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/), n = c.slice(0, 600).split('data-short')[0].match(/ tag-(10|\d)10(?=[ "])/)?.[1]; if (m) put(m[2], W + m[1], c.match(/datetime="([\d-]+)"/)?.[1], n && +n, c.match(/<div class="desc">\s*<p>([\s\S]*?)<\/p>/)?.[1]); }
    }
    for (const i of items(await get(W + '/album-reviews/rss/').catch(() => ''))) { const n = i.match(/<category><!\[CDATA\[(\d+)\/10\]\]>/)?.[1]; put(tag(i, 'title'), text(tag(i, 'link')), day(text(tag(i, 'pubDate'))), n && +n, tag(i, 'description')); }
    return [...l.values()];
  },
  /** Mixmag: die Alben des Monats, eine Seite je Monat, untereinander verkettet. Nachgelesen wird nur, was noch fehlt. */
  mm: async () => (await mixmag('alben', new Date().getFullYear(), u => [...seen.keys()].some(k => k.startsWith(u)))).flatMap(p => p.l.map((e, i) => ({ artist: e.artist, title: e.title, u: `${p.u}#${bare(e.artist + ' ' + e.title).replace(/ /g, '-')}`, d: p.d, x: e.x, b: 1 }))),
  bf: async () => items(await get('https://www.byte.fm/blog/alben-der-woche/feed/')).map(i => ({ ...quoted(tag(i, 'title')), u: text(tag(i, 'link')), d: day(text(tag(i, 'pubDate'))), x: short(tag(i, 'description')), b: 1 }))
};

const key = (a, t) => bare(a) + '|' + bare(t.replace(/\$/g, 's').replace(/\s*[([].*?[)\]]|\s+(EP|LP)$/g, '')), by = new Map(old.l.map(a => [key(a.artist, a.title), a])), from = day(Date.now() - DAYS * 864e5);
await Promise.all(Object.entries(SOURCES).map(async ([s, f]) => {
  try {
    const l = (await f()).filter(x => x.artist && x.title && x.d >= from); console.log(s, l.length);
    for (const { artist, title, ...r } of l) { const k = key(artist, title), a = by.get(k) || { artist, title, r: [] }; a.r = [...a.r.filter(x => x.u !== r.u), { s, ...r }]; by.set(k, a); }
  } catch (e) { console.warn(s, 'übersprungen:', e.message); } // eine Quelle darf ausfallen, das Alte bleibt stehen
}));
// Album bei Apple nachschlagen: Cover und Nummer, damit ein Tipp gleich die Titelliste öffnet
let asked = 0, broke = 0;
for (const a of [...by.values()].sort((x, y) => (x.n || 0) - (y.n || 0) || y.r[0].d.localeCompare(x.r[0].d))) {
  if (a.id || (a.n || 0) > 5 || asked > 100 || broke > 2) continue;
  try {
    const pick = l => l.filter(x => x.collectionName && alike(x.collectionName, a.title) && who(x.artistName, a.artist)).sort((x, y) => (bare(clean(y.collectionName)) === bare(clean(a.title))) - (bare(clean(x.collectionName)) === bare(clean(a.title))) || y.trackCount - x.trackCount)[0];
    asked++; let m = pick(await ask({ term: a.artist + ' ' + clean(a.title), limit: 10 }));
    if (!m) { asked++; m = pick(await ask({ term: a.artist.split(/ [&/+] |, /)[0], attribute: 'artistTerm', limit: 200 })); } // sonst alles des Künstlers durchsehen
    if (m) { a.id = 'ap' + m.collectionId; a.img = m.artworkUrl100.replace('100x100', '600x600'); a.rel = day(m.releaseDate); }
    else await musicbrainz(a); // nicht alles, was besprochen wird, steht bei Apple
    if (a.id) delete a.n; else a.n = (a.n || 0) + 1;
  } catch (e) { broke++; console.warn('Apple:', e.message); }
}
// Genre (Album, sonst Künstler) und, wo MusicBrainz den Link kennt, die Spotify-Nummer samt Titelzahl
const KNOWN = new Set(allGenres()), files = new Map(), WIDE = new Set(['electronic', 'rock', 'pop', 'dance', 'alternative', 'world', 'vocal', 'experimental', 'classical', 'jazz', 'folk', 'hip hop', 'r&b', 'metal', 'indie']);
const shard = k => { const f = shardOf(k); if (!files.has(f)) files.set(f, readFile(new URL(`../data/k/${f}.json`, import.meta.url), 'utf8').then(JSON.parse, () => ({}))); return files.get(f).then(x => x[k]); };
const tags = l => [...(l || [])].filter(t => t.count > 0).sort((x, y) => y.count - x.count).map(t => canon(t.name || t.tag)).filter(t => KNOWN.has(t));
/** Genaueres zuerst, höchstens drei */
const three = l => { l = [...new Set(l)].slice(0, 6); return [...l.filter(g => !WIDE.has(g)), ...l.filter(g => WIDE.has(g))].slice(0, 3); };
const mb = async p => { for (let i = 0; i < 6; i++) { await sleep(1100 + i * 900); const d = await get('https://musicbrainz.org/ws/2/' + p + '&fmt=json', true).catch(() => null); if (d) return d; } throw Error('MusicBrainz antwortet nicht'); };
const lb = async rg => (await get('https://api.listenbrainz.org/1/metadata/release_group/?' + new URLSearchParams({ release_group_mbids: rg, inc: 'artist tag' }), true).catch(() => null))?.[rg];
const fits = (x, a) => alike(x.title, a.title) && who((x['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join('') || a.artist, a.artist);
/** Gibt false zurück, wenn MusicBrainz nicht antwortet. Genres gibt es dann aus dem eigenen Katalog oder von Apple. */
async function details(a) {
  const lead = a.artist.split(/ [&/+] |, /)[0], e = await shard(bare(lead)) || await shard(bare(a.artist)); let g = [], ok = true, rg = a.id?.startsWith('rg') ? uuid(a.id.slice(2)) : '';
  try {
    // Kennt der eigene Katalog den Künstler, geht es über dessen Nummer. Die Suche von MusicBrainz ist oft überlastet.
    const near = !rg && e?.[1]?.[0]?.[3] ? await lb(uuid(e[1][0][3])) : null, mbid = near?.artist?.artists?.[0]?.artist_mbid; g = tags(near?.tag?.artist);
    if (mbid) rg = ((await mb(`release-group?artist=${mbid}&limit=100`))['release-groups'] || []).find(x => fits(x, a))?.id || '';
    if (!rg) rg = ((await mb('release-group?' + new URLSearchParams({ query: `releasegroup:${q(clean(a.title))} AND artist:${q(lead)}`, limit: 10 })))['release-groups'] || []).find(x => fits(x, a))?.id || '';
    if (rg) {
      const v = await lb(rg); g = [...tags(v?.tag?.release_group), ...tags(v?.tag?.artist), ...g];
      const d = await mb(`release?release-group=${rg}&inc=url-rels+media&limit=100`), hit = [];
      for (const r of d.releases || []) for (const x of r.relations || []) { const id = x.url?.resource.match(/open\.spotify\.com\/album\/(\w{22})/)?.[1]; if (id) hit.push([id, (r.media || []).reduce((n, m) => n + (m['track-count'] || 0), 0)]); }
      if (hit.length) a.sp = hit.sort((x, y) => y[1] - x[1])[0];
    }
  } catch { ok = false; }
  if (!g.length) { const n = new Map(); (e?.[1] || []).forEach(x => (x[5] || []).forEach(t => n.set(canon(t), (n.get(canon(t)) || 0) + 1))); g = [...n].sort((x, y) => y[1] - x[1]).map(x => x[0]).filter(t => KNOWN.has(t)); }
  if (!g.length && !a.g && a.id?.startsWith('ap')) { const x = (await get('https://itunes.apple.com/lookup?' + new URLSearchParams({ id: a.id.slice(2), country: 'DE', lang: 'en_us' }), true).catch(() => null))?.results?.[0]?.primaryGenreName; await sleep(3000); if (x && x !== 'Music') g = x.split('/').map(canon).filter(t => KNOWN.has(t)); }
  if (g.length) a.g = three(g); return ok;
}
let sick = 0, looked = 0;
for (const a of [...by.values()].sort((x, y) => (x.gn || 0) - (y.gn || 0) || y.r[0].d.localeCompare(x.r[0].d))) {
  // Neue Alben werden oft erst Tage später verschlagwortet, deshalb mehrere Versuche
  if ((a.g && a.sp) || (a.gn || 0) >= (a.g ? 2 : 6) || looked >= +(process.env.MAX || 30)) continue;
  looked++; if (await details(a).catch(e => console.warn(a.artist, e.message))) a.gn = (a.gn || 0) + 1; else sick++; if (looked % 10 === 0) console.log('  Genres:', looked, 'nachgesehen,', sick, 'ohne Antwort');
}
const l = [...by.values()].map(a => ({ ...a, r: a.r.filter(r => r.d >= from).sort((x, y) => (y.v || 0) - (x.v || 0)) })).filter(a => a.r.length).sort((a, b) => Math.max(...b.r.map(r => +r.d.replace(/-/g, ''))) - Math.max(...a.r.map(r => +r.d.replace(/-/g, ''))));
if (l.length < old.l.length * .5) throw Error('Zu wenig Einträge, alte Datei bleibt');
await writeFile(FILE, JSON.stringify({ t: new Date().toISOString(), l }));
console.log('Fertig:', l.length, 'Alben,', l.filter(a => a.id).length, 'gefunden,', l.filter(a => a.r.length > 1).length, 'mehrfach besprochen,', l.filter(a => a.g).length, 'mit Genre,', l.filter(a => a.sp).length, 'mit Spotify-Nummer');
