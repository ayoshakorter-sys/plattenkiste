// Baut data/reviews.json: besprochene Alben mit Bewertung, kurzem Anreißer und Link zur ganzen Kritik.
// Aufruf: node tools/build-reviews.mjs (täglich genügt, nur Neues wird nachgeschlagen)
// Es werden nur die Übersichtsseiten und Feeds gelesen, keine ganzen Texte übernommen.
import { readFile, writeFile } from 'node:fs/promises';
import { bare } from '../js/shard.js';
const UA = 'Plattenkiste/2.0 (private music library app)', FILE = new URL('../data/reviews.json', import.meta.url), DAYS = 400, sleep = ms => new Promise(r => setTimeout(r, ms));
const get = async (url, json) => { const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw Error(r.status + ' ' + url); return json ? r.json() : r.text(); };
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß' };
const text = s => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&(\w+);/g, (m, n) => NAMED[n] ?? m).replace(/\*+([^*]+)\*+/g, '$1').replace(/\\([!*_.])/g, '$1').replace(/\s+/g, ' ').trim();
const short = s => { s = text(s); if (s.length <= 260) return s; const c = s.slice(0, 260), p = c.lastIndexOf('. '); return p > 90 ? c.slice(0, p + 1) : c.replace(/\s\S*$/, '') + ' …'; };
const tag = (i, n) => i.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`))?.[1] || '';
const items = x => x.match(/<item[ >][\s\S]*?<\/item>/g) || [], day = d => { const t = new Date(d); return isNaN(t) ? '' : t.toISOString().slice(0, 10); };
const quoted = t => { const m = text(t).match(/^(.*?)(?:,| [–-])\s*[“„"](.+)[”“"]/); return m && { artist: m[1].trim(), title: m[2].trim() }; };
function walk(o, f) { if (!o || typeof o !== 'object') return; f(o); Object.values(o).forEach(v => walk(v, f)); }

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
  bc: async () => items(await get('https://daily.bandcamp.com/feed')).filter(i => /<category>Album of the Day/.test(i)).map(i => ({ ...quoted(tag(i, 'title')), u: text(tag(i, 'link')), d: day(text(tag(i, 'pubDate'))), x: short((tag(i, 'description').match(/<p>(?!<a)[\s\S]*?<\/p>/) || [''])[0]), b: 1 })),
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
const clean = t => t.replace(/\s*[([].*?[)\]]|\s+(EP|LP)$|\s+-\s+(Single|EP)$/g, ''), words = t => new Set(bare(clean(t).replace(/\$/g, 's').replace(/&/g, ' und ')).split(' ').map(w => w === 'and' ? 'und' : w).filter(Boolean));
const near = (a, b) => { a = bare(a); b = bare(b); return a && b && (a === b || a.startsWith(b + ' ') || b.startsWith(a + ' ')); };
/** Titel stimmen überein, wenn sie gleich beginnen oder fast alle Wörter teilen */
const alike = (x, y) => { if (near(clean(x), clean(y))) return true; const a = words(x), b = words(y), n = [...a].filter(w => b.has(w)).length; return n > 1 && n / Math.max(a.size, b.size) >= 0.75; };
const who = (x, a) => near(x, a) || a.split(/ [&/+] |, | und | and /).some(n => near(x, n)) || x.split(/ [&/+] |, | und | and /).some(n => near(n, a));
const ask = async p => { await sleep(3100); return (await get('https://itunes.apple.com/search?' + new URLSearchParams({ entity: 'album', country: 'DE', ...p }), true)).results; };
const q = s => '"' + s.replace(/["\\]/g, ' ') + '"';
async function musicbrainz(a) {
  await sleep(1200); const r = (await get('https://musicbrainz.org/ws/2/release-group?' + new URLSearchParams({ query: `releasegroup:${q(clean(a.title))} AND artist:${q(a.artist.split(/ [&/+] |, /)[0])}`, fmt: 'json', limit: 10 }), true).catch(() => null))?.['release-groups'] || [];
  const m = r.filter(x => alike(x.title, a.title) && who((x['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join(''), a.artist)).sort((x, y) => (y['primary-type'] === 'Album') - (x['primary-type'] === 'Album'))[0]; if (!m) return;
  a.id = 'rg' + Buffer.from(m.id.replace(/-/g, ''), 'hex').toString('base64url'); a.rel = m['first-release-date'] || ''; const c = `https://coverartarchive.org/release-group/${m.id}/front-500`;
  a.img = await fetch(c, { method: 'HEAD', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) }).then(r => r.ok ? c : '').catch(() => '');
}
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
const l = [...by.values()].map(a => ({ ...a, r: a.r.filter(r => r.d >= from).sort((x, y) => (y.v || 0) - (x.v || 0)) })).filter(a => a.r.length).sort((a, b) => Math.max(...b.r.map(r => +r.d.replace(/-/g, ''))) - Math.max(...a.r.map(r => +r.d.replace(/-/g, ''))));
if (l.length < old.l.length * .5) throw Error('Zu wenig Einträge, alte Datei bleibt');
await writeFile(FILE, JSON.stringify({ t: new Date().toISOString(), l }));
console.log('Fertig:', l.length, 'Alben,', l.filter(a => a.id).length, 'gefunden,', l.filter(a => a.r.length > 1).length, 'mehrfach besprochen');
