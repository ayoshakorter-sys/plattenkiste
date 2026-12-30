// Baut data/listen.json: die Jahresbestenlisten der Musikmagazine mit Rang, kurzem Anreißer und Link zum ganzen Text.
// Aufruf: node tools/build-lists.mjs (läuft von November bis Januar täglich mit, nur Neues wird nachgeschlagen)
// Übernommen werden nur Künstler, Titel, Rang und ein kurzer Anfang des Textes, gelesen wird beim Magazin.
import { readFile, writeFile } from 'node:fs/promises';
import { bare } from '../js/shard.js';
import { canon, allGenres } from '../js/genres.js';
import { sleep, get, text, short, items, day, tag, walk, clean, alike, near, who, ask, musicbrainz, mixmag } from './lib.mjs';

const now = new Date(process.env.NOW || Date.now()), Y = now.getMonth() < 6 ? now.getFullYear() - 1 : now.getFullYear(), FILE = new URL('../data/listen.json', import.meta.url);
if (![10, 11, 0].includes(now.getMonth()) && !process.env.NOW) { console.log('Gerade keine Zeit für Bestenlisten'); process.exit(); }
const old = JSON.parse(await readFile(FILE, 'utf8').catch(() => '{}')), prev = old.y === Y ? old : { y: Y, lists: [], l: [] };
const entries = (h, re) => { const hit = [...h.matchAll(re)]; return hit.map((m, i) => [m, h.slice(m.index + m[0].length, hit[i + 1]?.index ?? m.index + m[0].length + 40000)]); };
/** Auszeichnungen im Satz spurlos entfernen, sonst entstehen Lücken vor Kommas */
const tight = h => String(h).replace(/<\/?(a|b|i|em|strong|span)\b[^>]*>/g, '');
const paras = h => (h.match(/<p[ >][\s\S]*?<\/p>/g) || []).map(p => text(tight(p))).filter(t => t.length > 60);
const unhtml = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** „The Best Contemporary Classical Music of 2026“ → „Contemporary Classical“ */
const NAMES = { 'Video Game': 'Videospiele', 'Contemporary Classical': 'Zeitgenössische Klassik', Rap: 'Hip-Hop' };
const topic = t => (g => NAMES[g] || g)(text(t).replace(/^the (\d+ )?best /i, '').replace(/\s*(music|albums|records)?\s+of \d{4}.*$/i, '').replace(/^(albums|records)$/i, '').trim());

const SOURCES = {
  /** Bandcamp Daily: eine Übersicht, darunter viele Listen nach Genre. Die Zwischenstände der Jahreszeiten bleiben draußen. */
  async bc() {
    const h = await get(`https://daily.bandcamp.com/best-of-${Y}`), out = [];
    const links = new Map([...h.matchAll(new RegExp(`<a class="title" href="(/best-of-${Y}/[\\w-]+)"[^>]*>([\\s\\S]*?)</a>`, 'g'))].map(m => [m[1], text(m[2])]));
    for (const [p, t] of links) {
      if (/(winter|spring|summer|fall|autumn)-\d{4}$/.test(p)) continue;
      await sleep(2000); const u = 'https://daily.bandcamp.com' + p, x = await get(u).catch(e => (console.warn(e.message), '')), l = [];
      const infos = new Map([...x.matchAll(/data-player-infos="([^"]+)"/g)].flatMap(m => { try { return JSON.parse(unhtml(m[1])); } catch { return []; } }).map(i => [i.tralbum_url?.split('?')[0], i]));
      for (const [m, rest] of entries(x, /<h3[^>]*>((?:(?!<\/h3>)[\s\S])*?)<\/h3>/g)) {
        const w = m[1].match(/href="(https?:\/\/[^"?]+\/album\/[^"?]+)/)?.[1], k = m[1].search(/<br/); if (!w || k < 0) continue;
        const i = infos.get(w), artist = text(tight(m[1].slice(0, k))), title = text(tight(m[1].match(/<a [\s\S]*?<\/a>/)[0]));
        if (artist && title) l.push({ artist, title: title === 'S/T' ? artist : title, w, ...(i?.art_id && { img: `https://f4.bcbits.com/img/a${String(i.art_id).padStart(10, '0')}_16.jpg` }), x: short(paras(rest)[0]) });
      }
      const notable = /notable/i.test(t), g = notable ? '' : topic(t); out.push({ s: 'bc', u, t: notable ? 'Weitere wichtige Alben' : /prog is/i.test(t) ? 'Prog' : g || 'Die besten Alben', g: /prog is/i.test(t) ? 'Prog' : g, l });
    }
    return out;
  },
  /** Pitchfork: Feed der Features, die Artikel nennen Apple- und Spotify-Nummern gleich mit */
  async pf() {
    const f = await get('https://pitchfork.com/feed/feed-features/rss'), out = [], urls = new Set([`https://pitchfork.com/story/best-albums-${Y}/`, ...prev.lists.filter(x => x.s === 'pf').map(x => x.u)]);
    items(f).forEach(i => { const u = text(tag(i, 'link')).replace(/\/?$/, '/'); if (new RegExp(`best-([\\w-]+-)?(albums|records)-(of-)?${Y}`).test(u)) urls.add(u); });
    for (const u of urls) {
      await sleep(2000); const h = await get(u).catch(e => (console.warn(e.message), '')), m = h.match(/__PRELOADED_STATE__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/); if (!m) continue;
      const art = JSON.parse(m[1]).transformed?.article, l = []; let cur = null, img = '', rank = 0;
      const flat = n => typeof n === 'string' ? n : Array.isArray(n) ? n.slice(1).map(k => k && typeof k === 'object' && !Array.isArray(k) ? '' : flat(k)).join('') : '';
      const visit = n => {
        if (!Array.isArray(n)) return; const [k, p] = n;
        if (k === 'inline-embed') walk(p, o => { if (o.contentType === 'photo') img = o.sources?.lg?.url || o.sources?.md?.url || o.sources?.sm?.url || img; });
        if (k === 'div' && p?.class === 'heading-h3') { rank = parseInt(flat(n)) || 0; return; }
        if (k === 'h2' || k === 'h3') { const e = n.find(y => Array.isArray(y) && y[0] === 'em'), title = e ? text(flat(e)) : '', raw = text(flat(n)), a = (/:\s/.test(raw) ? raw.split(/:\s/)[0] : raw.replace(title, '')).replace(/[:,\s“”"]+$/, ''); if (title && a) { cur = { artist: a, title, ...(rank && { n: rank }), ...(img && { img: img.replace(/\/w_\d+,/, '/w_640,') }), x: '' }; l.push(cur); } rank = 0; return; }
        if (cur && k === 'a') { const h = p?.href || '', ap = h.match(/music\.apple\.com\/\w+\/album\/(?:[^/]+\/)?(\d+)/)?.[1], sp = h.match(/open\.spotify\.com\/(?:intl-\w+\/)?album\/(\w{22})/)?.[1], bc = h.match(/^https:\/\/[\w-]+\.bandcamp\.com\/album\/[\w-]+/)?.[0]; if (ap) cur.ap ||= ap; if (sp) cur.sp ||= sp; if (bc) cur.w ||= bc; }
        if (cur && k === 'p' && !cur.x) { const t = text(flat(n)); if (t.length > 60 && !/^Listen\/Buy/.test(t)) cur.x = short(t); }
        n.slice(1).forEach(visit);
      };
      visit(art?.body); const t = text(art?.headerProps?.dangerousHed || h.match(/<title>([\s\S]*?)<\/title>/)?.[1]).replace(/ \| Pitchfork$/, ''), rest = /didn.t make/i.test(t + u), g = rest ? '' : topic(t);
      out.push({ s: 'pf', u, t: rest ? 'Knapp nicht dabei' : g || 'Die besten Alben', g, l });
    }
    return out;
  },
  /** Resident Advisor: die Serie „Poll“ */
  async ra() {
    const grab = async u => JSON.parse((await get(u)).match(/__NEXT_DATA__[^>]*>([\s\S]*?)<\/script>/)?.[1] || '{}').props?.apolloState || {}, out = [], urls = new Map(prev.lists.filter(x => x.s === 'ra').map(x => [x.u, x.t]));
    walk(await grab('https://ra.co/features/series/poll'), o => { if (o.__typename === 'Feature' && o.contentUrl && new RegExp(`best (records|albums|electronic records).*${Y}`, 'i').test(o.title || '')) urls.set('https://ra.co' + o.contentUrl, o.title); });
    for (const [u] of urls) {
      await sleep(2000); const f = (await grab(u))[`Feature:${u.split('/').pop()}`], c = String(f?.content || '').replace(/<(style|script)[\s\S]*?<\/\1>/g, ''), l = [];
      for (const [m, rest] of entries(c, /<li class="[^"]*entry[^"]*"[^>]*data-rank="(\d+)"[^>]*>/g)) {
        const at = k => tight(rest).match(new RegExp(`class="[^"]*_${k}"[^>]*>([\\s\\S]*?)</(h3|p|div)>`))?.[1], w = rest.match(/https:\/\/[\w-]+\.bandcamp\.com\/album\/[\w-]+/)?.[0], img = rest.match(/<img src="(https:[^"]+)"/)?.[1];
        const artist = text(at('artist')), title = text(at('title')); if (artist && title) l.push({ artist, title, n: +m[1], ...(img && { img }), ...(w && { w }), x: short(paras(rest)[0]) });
      }
      out.push({ s: 'ra', u, t: 'Die besten Platten', g: '', l });
    }
    return out;
  },
  /** Musikexpress: Überschriften „Künstler – TITEL“ */
  async me() {
    const urls = new Set(prev.lists.filter(x => x.s === 'me').map(x => x.u)), out = [];
    for (const p of ['tag/jahresrueckblick/', 'feed/']) { const h = await get('https://www.musikexpress.de/' + p).catch(() => ''); for (const m of h.matchAll(/https:\/\/www\.musikexpress\.de\/[\w-]+\//g)) if (/alben/.test(m[0]) && m[0].includes(String(Y)) && /best|jahr|highlight/.test(m[0])) urls.add(m[0]); }
    for (const u of [...urls].slice(0, 6)) {
      await sleep(2000); const h = await get(u).catch(() => ''), l = [];
      for (const [m, rest] of entries(h, /<h[23][^>]*>([\s\S]*?)<\/h[23]>/g)) { const v = text(m[1]).match(/^(?:(\d+)\.\s*)?(.{2,60}?)\s+[–-]\s+[„“"]?(.{1,80}?)[“”"]?$/), x = paras(rest)[0]; if (v && x) l.push({ artist: v[2], title: v[3] === v[3].toUpperCase() ? v[3].toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : v[3], ...(v[1] && { n: +v[1] }), x: short(x) }); }
      out.push({ s: 'me', u, t: 'Die besten Alben', g: '', l });
    }
    return out;
  },
  /** Mixmag: alle Monate zusammen sind die Auswahl des Jahres */
  async mm() { const p = await mixmag('alben', Y); return [{ s: 'mm', u: p.length ? `https://mixmag.net/feature/best-dance-electronic-rap-albums-eps-mixtapes-${Y}` : '', t: 'Die besten Alben', g: '', l: p.flatMap(x => x.l) }]; },
  /** The Needle Drop: die „Loved List“, alles ab 8 von 10 Punkten */
  async nd() {
    const u = `https://theneedledrop.com/loved-list/${Y}/`, h = await get(u), b = h.match(/8\/10\+ Albums[\s\S]*?<\/h3>\s*<p>([\s\S]*?)<\/p>/)?.[1] || '';
    return [{ s: 'nd', u, t: 'Ab 8 von 10 Punkten', g: '', l: b.split(/<br\s*\/?>/).map(z => text(z).match(/^(.+?)\s+[-–—]\s+(.+)$/)).filter(Boolean).map(m => ({ artist: m[1], title: m[2], x: '' })) }];
  },
};
/** Songs des Jahres: eigene Listen, weil hier einzelne Titel stehen und keine Alben */
const SONGS = {
  async me() {
    const urls = new Set((prev.songs || []).filter(x => x.s === 'me').map(x => x.u)), out = [];
    for (const p of ['tag/jahresrueckblick/', 'feed/', 'tag/jahresbestenliste/']) { const h = await get('https://www.musikexpress.de/' + p).catch(() => ''); for (const m of h.matchAll(/https:\/\/www\.musikexpress\.de\/[\w-]+\//g)) if (new RegExp(`beste-(songs|lieder)-(des-jahres-)?${Y}`).test(m[0])) urls.add(m[0]); }
    if (Y === 2026) urls.add('https://www.musikexpress.de/beste-songs-2026-jahresbestenliste-3273263/');
    for (const u of [...urls].slice(0, 3)) {
      await sleep(2000); const h = await get(u).catch(() => ''), l = [];
      for (const [m, rest] of entries(h, /<(?:h[23]|p)[^>]*>\s*(\d{1,3}\.\s[\s\S]*?)<\/(?:h[23]|p)>/g)) { const v = text(m[1]).match(/^(\d+)\.\s*(.{1,90}?)\s+[–—-]\s+(.{1,90})$/); if (v && !l.some(e => e.n === +v[1])) l.push({ artist: v[2], title: v[3], n: +v[1], x: /^<h/.test(m[0]) ? short(paras(rest)[0] || '') : '' }); }
      out.push({ s: 'me', u, t: 'Die besten Songs', l: l.sort((a, b) => a.n - b.n) });
    }
    return out;
  },
  async mm() { const p = await mixmag('titel', Y); return [{ s: 'mm', u: p.length ? `https://mixmag.net/feature/best-dance-electronic-club-tracks-${Y}` : '', t: 'Die besten Tracks', l: p.flatMap(x => x.l.map(({ artist, title, x: t }) => ({ artist, title, x: t }))) }]; },
};
const only = process.env.ONLY?.split(','), found = await Promise.all(Object.entries(SOURCES).filter(([s]) => !only || only.includes(s)).map(([s, f]) => f().catch(e => (console.warn(s, 'übersprungen:', e.message), []))));
// Was eine Quelle gerade nicht hergibt, bleibt aus dem letzten Lauf stehen
const fresh = found.flat().filter(x => x.l.length > 5), lists = [...prev.lists.filter(x => !fresh.some(y => y.u === x.u)).map(x => ({ ...x, keep: true })), ...fresh];
lists.forEach(x => console.log(x.s, x.t, x.keep ? '(vom letzten Mal)' : x.l.length + ' Alben, mit Text ' + x.l.filter(e => e.x).length + ', mit Bild ' + x.l.filter(e => e.img).length));
if (process.env.DRY) { for (const [k, f] of Object.entries(SONGS)) if (!only || only.includes(k)) (await f()).forEach(x => console.log('Songs', k, x.l.length, JSON.stringify([x.l[0], x.l.at(-1)]))); console.log(JSON.stringify(fresh.map(x => [x.t, x.l[0], x.l.at(-1)]), null, 1)); process.exit(); }

const key = (a, t) => bare(a.split(/ [&/+] |, /)[0]) + '|' + bare(clean(t).replace(/\$/g, 's')), by = new Map();
const ORD = ['pf', 'bc', 'ra', 'me', 'mm', 'nd'];
lists.sort((a, b) => ORD.indexOf(a.s) - ORD.indexOf(b.s) || !!a.g - !!b.g || (a.t === 'Die besten Alben' ? -1 : b.t === 'Die besten Alben' ? 1 : a.t.localeCompare(b.t)));
const known = new Map(prev.l.map(a => [key(a.artist, a.title), a]));
lists.forEach((x, i) => {
  const l = x.keep ? prev.l.flatMap(a => a.r.filter(r => prev.lists[r.l]?.u === x.u).map(r => ({ artist: a.artist, title: a.title, n: r.n, x: r.x }))) : x.l;
  l.forEach((e, k) => {
    const id = key(e.artist, e.title), o = known.get(id), a = by.get(id) || by.set(id, { artist: e.artist, title: e.title, ...(o && Object.fromEntries(['id', 'img', 'sp', 'w', 'g', 'n', 'rel'].filter(f => o[f]).map(f => [f, o[f]]))), r: [] }).get(id);
    a.ap ||= e.ap; a.spx ||= e.sp; a.w ||= e.w; a.alt ||= e.img; if (!a.r.some(r => r.l === i)) a.r.push({ l: i, ...(e.n && { n: e.n }), p: k, x: e.x });
  });
});
// Songs des Jahres: Reihenfolge des Magazins, dazu ein Cover von Apple. Gefunden wird der Titel auf Spotify erst beim Antippen in der App.
const skey = e => bare(e.artist) + '|' + bare(e.title), kannte = new Map((prev.songs || []).flatMap(x => x.l.map(e => [skey(e), e]))), neueSongs = (await Promise.all(Object.entries(SONGS).filter(([s]) => !only || only.includes(s)).map(([s, f]) => f().catch(e => (console.warn('Songs', s, 'übersprungen:', e.message), []))))).flat().filter(x => x.u && x.l.length > 5);
const songs = [...neueSongs, ...(prev.songs || []).filter(x => !neueSongs.some(y => y.u === x.u))]; songs.forEach(x => { x.l = x.l.map(e => { const o = kannte.get(skey(e)); return { ...e, ...(o?.img && { img: o.img }), ...(o?.k && { k: o.k }) }; }); });
const all = [...by.values()], KNOWN = new Set(allGenres()), art = m => m.artworkUrl100?.replace('100x100', '600x600');
const take = (a, m) => { a.id = 'ap' + m.collectionId; a.img = art(m) || a.alt; a.rel = day(m.releaseDate); a.tn = m.trackCount; const g = (m.primaryGenreName || '').split('/').map(canon).filter(t => KNOWN.has(t)); if (g.length && !a.g) a.g = g.slice(0, 2); };
// Nummern, die Pitchfork gleich mitliefert: 150 auf einmal nachsehen
const open = all.filter(a => !a.id && a.ap); for (let i = 0; i < open.length; i += 150) { const part = open.slice(i, i + 150); for (const country of ['DE', 'US']) { const need = part.filter(a => !a.id); if (!need.length) break; await sleep(3000); const r = (await get('https://itunes.apple.com/lookup?' + new URLSearchParams({ id: need.map(a => a.ap).join(), country, lang: 'en_us' }), true).catch(e => (console.warn(e.message), {}))).results || []; need.forEach(a => { const m = r.find(x => String(x.collectionId) === a.ap); if (m) take(a, m); }); } }
let asked = 0, broke = 0; const MAX = +(process.env.MAX || 260);
const pick = (l, a) => l.filter(x => x.collectionName && alike(x.collectionName, a.title) && who(x.artistName, a.artist)).sort((x, y) => (bare(clean(y.collectionName)) === bare(clean(a.title))) - (bare(clean(x.collectionName)) === bare(clean(a.title))) || y.trackCount - x.trackCount)[0];
const write = () => { const l = all.map(({ ap, alt, spx, tn, ...a }) => ({ ...a, ...(spx && !a.sp && { sp: [spx, tn || 0] }), img: a.img || alt || '', r: a.r })); return writeFile(FILE, JSON.stringify({ y: Y, t: new Date().toISOString(), songs, lists: lists.map(({ l, keep, ...x }) => ({ ...x, c: all.filter(a => a.r.some(r => lists[r.l].u === x.u)).length })), l })); };
for (const a of all.sort((x, y) => (x.n || 0) - (y.n || 0) || y.r.length - x.r.length)) {
  if (a.id || (a.n || 0) > 3 || asked >= MAX || broke > 3) continue;
  try { asked++; const m = pick(await ask({ term: a.artist + ' ' + clean(a.title), limit: 10, lang: 'en_us' }), a); if (m) take(a, m); else { await musicbrainz(a); a.img ||= a.alt; } if (a.id) delete a.n; else a.n = (a.n || 0) + 1; }
  catch (e) { broke++; console.warn('Apple:', e.message); }
  if (asked % 25 === 0) { console.log('  nachgesehen:', asked); await write(); }
}
let lied = 0; for (const e of songs.flatMap(x => x.l)) {
  if (e.img || (e.k || 0) > 2 || lied >= +(process.env.SONGS || 40) || broke > 3) continue;
  try { lied++; const t = clean(e.title).replace(/\s+(feat|ft)\.? .*$/i, ''), m = (await ask({ entity: 'song', term: e.artist.replace(/\s+(feat|ft)\.? .*$/i, '') + ' ' + t, limit: 10, lang: 'en_us' })).find(x => near(clean(x.trackName || ''), t) && who(x.artistName, e.artist.replace(/\s+(feat|ft)\.? .*$/i, ''))); if (m) { e.img = art(m); delete e.k; } else e.k = (e.k || 0) + 1; } catch (x) { broke++; console.warn('Apple:', x.message); }
  if (lied % 20 === 0) await write();
}
all.sort((x, y) => y.r.length - x.r.length || x.r[0].l - y.r[0].l || x.r[0].p - y.r[0].p); await write();
console.log('Fertig:', lists.length, 'Listen,', all.length, 'Alben,', all.filter(a => a.id).length, 'gefunden,', all.filter(a => a.r.length > 1).length, 'mehrfach genannt');
