// Wer ist das? Text, Herkunft, Links und verwandte Projekte eines Künstlers aus Wikidata, Wikipedia und MusicBrainz. Kostet bei Spotify nichts.
import { mb, uuid, artistEntry } from './catalog.js';
import { canon, allGenres } from './genres.js';
import { bare } from './shard.js';
import { db } from './util.js';

const DAY = 864e5, json = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(15000) }).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };
let store, known; const jobs = new Map();
const load = async () => store ||= await db.get('bios').catch(() => null) || {};
load();
/** Schon Bekanntes sofort, ohne zu warten */
export const cachedBio = id => store?.[id]?.ok ? store[id] : null;
/** Schon gesucht und nichts gefunden */
export const noBio = id => !!store?.[id] && !store[id].ok;
const wd = q => json('https://www.wikidata.org/w/api.php?' + new URLSearchParams({ format: 'json', origin: '*', ...q }));
const quote = s => String(s).replace(/["\\]/g, ' ');
const https = u => /^https?:\/\//.test(u || '') ? u.replace(/^http:/, 'https:') : '';
async function wiki(s) { if (!s?.url) return null; const u = new URL(s.url), r = await json(`${u.origin}/api/rest_v1/page/summary/${u.pathname.replace('/wiki/', '')}`); return r?.extract && r.type !== 'disambiguation' ? { text: r.extract, url: s.url } : null; }
/** Steht der Künstler im eigenen Katalog, verrät ein Album dort seine Nummer sofort und ohne MusicBrainz */
async function byCatalog(name, titles) {
  const want = new Set(titles.map(bare)), a = (await artistEntry(name).catch(() => null))?.albums.filter(x => x.rg && want.has(bare(x.name))).slice(0, 3).map(x => uuid(x.rg)); if (!a?.length) return '';
  const d = await json('https://api.listenbrainz.org/1/metadata/release_group/?' + new URLSearchParams({ release_group_mbids: a.join(), inc: 'artist' }));
  return Object.values(d || {}).flatMap(x => x.artist?.artists || []).find(x => bare(x.name) === bare(name))?.artist_mbid || '';
}
/** MusicBrainz-Nummer. Namensvettern gibt es viele, deshalb zählt der Name nur zusammen mit einem Albumtitel, sonst nur, wenn er einmalig ist. */
async function byTitles(name, titles) {
  const same = x => bare(x) === bare(name) || x.trim().toLowerCase() === name.trim().toLowerCase();
  for (const t of titles.slice(0, 2)) {
    const d = await mb('release-group?' + new URLSearchParams({ query: `releasegroup:"${quote(t.replace(/\s*[([].*$/, '') || t)}" AND artist:"${quote(name)}"`, limit: 5 }), 3); if (!d) return null;
    const hit = (d['release-groups'] || []).filter(r => bare(r.title) === bare(t)).flatMap(r => r['artist-credit'] || []).find(c => same(c.name) || same(c.artist.name)); if (hit) return hit.artist.id;
  }
  const d = await mb('artist?' + new URLSearchParams({ query: `artist:"${quote(name)}"`, limit: 10 }), 3); if (!d) return null;
  const l = (d.artists || []).filter(a => same(a.name)); return l.length === 1 ? l[0].id : '';
}
const claim = e => e?.claims?.P434?.[0]?.mainsnak?.datavalue?.value;
/** MusicBrainz-Nummer eines Künstlers, '' wenn unklar, null wenn niemand antwortet */
export const mbidOf = (id, name, titles) => { if (!ids.has(id)) ids.set(id, findMbid(id, name, titles).then(m => { if (m === null) ids.delete(id); return m; })); return ids.get(id); };
const ids = new Map();
async function findMbid(id, name, titles) {
  await load(); if (store[id]?.mbid !== undefined) return store[id].mbid;
  let m = await byCatalog(name, titles);
  if (!m && /^\w{22}$/.test(id)) { const q = (await wd({ action: 'query', list: 'search', srsearch: 'haswbstatement:P1902=' + id, srlimit: 1 }))?.query?.search?.[0]?.title; if (q) m = claim((await wd({ action: 'wbgetentities', ids: q, props: 'claims' }))?.entities?.[q]); }
  m ||= await byTitles(name, titles); if (m !== null && store[id]) { store[id].mbid = m; db.set('bios', store).catch(() => {}); } return m;
}
async function build(id, name, titles) {
  const full = /^\w{22}$/.test(id); let q = '', e = null;
  const open = async () => { e = q ? (await wd({ action: 'wbgetentities', ids: q, props: 'claims|sitelinks/urls|descriptions', languages: 'de|en' }))?.entities?.[q] : null; };
  if (full) { q = (await wd({ action: 'query', list: 'search', srsearch: 'haswbstatement:P1902=' + id, srlimit: 1 }))?.query?.search?.[0]?.title || ''; await open(); }
  let m = claim(e); const sure = !!m; if (!m) m = await mbidOf(id, name, titles); if (m === null && !e) return null;
  const a = m ? await mb(`artist/${m}?inc=url-rels+artist-rels+tags`, 4) : null; if (m && !a && !e) return null;
  const urls = (a?.relations || []).filter(r => r.url && !r.ended).map(r => ({ t: r.type, u: r.url.resource }));
  if (!q && a) { q = urls.find(x => x.t === 'wikidata')?.u.match(/Q\d+/)?.[0] || ''; await open(); }
  const de = await wiki(e?.sitelinks?.dewiki), en = de?.text.length > 160 ? null : await wiki(e?.sitelinks?.enwiki), w = (en?.text.length || 0) > (de?.text.length || 0) * 1.5 ? en : de || en;
  const pick = re => https(urls.find(x => re.test(x.u))?.u), links = [['Wikipedia', w?.url], ['Bandcamp', pick(/bandcamp\.com/)], ['Website', https(urls.find(x => x.t === 'official homepage')?.u)], ['SoundCloud', pick(/soundcloud\.com/)], ['Instagram', pick(/instagram\.com/)], ['Discogs', pick(/discogs\.com/)]].filter(x => x[1]).slice(0, 5);
  known ||= new Set(allGenres()); const g = {}; (a?.tags || []).filter(t => t.count > 0).forEach(t => { const c = canon(t.name); if (known.has(c)) g[c] = Math.max(g[c] || 0, t.count); });
  const span = a?.['life-span'] || {}, person = a ? a.type === 'Person' || a.type === 'Character' : null, area = a?.['begin-area']?.name || a?.area?.name || '';
  const rel = f => [...new Set((a?.relations || []).filter(r => r.artist && f(r)).map(r => r.artist.name))].slice(0, 10), real = (a?.relations || []).find(r => r.artist && r.type === 'is person' && r.direction === 'backward')?.artist;
  let also = rel(r => r.type === 'is person' && r.direction === 'forward');
  if (real) { const p = await mb(`artist/${real.id}?inc=artist-rels`, 3); also = [...new Set((p?.relations || []).filter(r => r.artist && r.type === 'is person' && r.direction === 'forward' && r.artist.id !== a.id).map(r => r.artist.name))].slice(0, 10); }
  return { ok: 1, sure, ...(m !== null && { mbid: m || '' }), text: w?.text || '', kurz: e?.descriptions?.de?.value || '', place: area, cc: a?.country || '', person, from: (span.begin || '').slice(0, 4), to: (span.end || '').slice(0, 4), links, g, real: real?.name || '', also, with: rel(r => r.type === 'member of band' && r.direction === 'backward'), bands: rel(r => r.type === 'member of band' && r.direction === 'forward') };
}
/** Angaben zu einem Künstler, zwei Monate zwischengespeichert. null, wenn gerade niemand antwortet. */
export async function bio(id, name, titles = []) {
  await load(); const old = store[id]; if (old && old.t > Date.now() - (old.ok && (old.text || old.links.length) ? 60 : 5) * DAY) return old.ok ? old : null;
  if (!jobs.has(id)) jobs.set(id, build(id, name, titles).then(async x => { if (!x) return old?.ok ? old : null; store[id] = { ...x, t: Date.now() }; Object.entries(store).sort((a, b) => b[1].t - a[1].t).slice(500).forEach(([k]) => delete store[k]); await db.set('bios', store).catch(() => {}); return store[id]; }).catch(() => old?.ok ? old : null).finally(() => jobs.delete(id)));
  return jobs.get(id);
}
