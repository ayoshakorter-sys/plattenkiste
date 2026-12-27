// Label-Seiten: Spotify-Suche nach Label, ergänzt um den Katalog aus MusicBrainz. Gefolgte Labels liegen als
// private Playlist „⭐ Labels“ in Spotify (ein Titel pro Label).
import { LABELS } from './config.js';
import { api, paused } from './spotify.js';
import { lib, slimAlbum, favItems, toggleRef, albumTracks } from './library.js';
import { connected, discogsLabel } from './own.js';
import { db, norm, sleep } from './util.js';

const DAY = 864e5, store = { of: {}, pages: {}, info: {}, logos: {}, works: undefined };
export const loadLabels = async () => Object.assign(store, await db.get('labels') || {});
const persist = () => db.set('labels', store);
const strip = s => norm(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const key = s => strip(s).replace(/ (records|recordings|recording co|music|ltd|llc|inc)$/, '');
const tkey = (artist, title) => strip(artist) + '|' + strip(title.replace(/\s*[([].*?[)\]]/g, ''));
const quote = s => s.replace(/"/g, '');

/** Alben samt Label nachladen (die Suche liefert keins) */
async function details(ids, bg) {
  const out = [];
  for (let i = 0; i < ids.length; i += 20) out.push(...(await api('/albums?ids=' + ids.slice(i, i + 20).join(), { bg })).albums.filter(Boolean));
  return out.map(a => { store.of[a.id] = a.label || ''; return { ...slimAlbum(a), tracks: null }; });
}
async function viaSpotify(name, years, max, bg, onPart) {
  const k = key(name), out = [];
  let trust = null; // passt der Label-Filter bei einer Stichprobe, wird den übrigen Treffern geglaubt
  for (let off = 0; off < max; off += 10) {
    const r = (await api('/search?' + new URLSearchParams({ q: `label:"${quote(name)}"${years ? ' year:' + years : ''}`, type: 'album', limit: 10, offset: off }), { bg })).albums, items = r.items.filter(Boolean);
    if (!items.length) break;
    // Jedes nachgeladene Album kostet Kontingent, bekannte Labels deshalb aus dem Speicher
    const news = items.filter(a => !(a.id in store.of)).map(a => a.id);
    if (trust === null && news.length) await details(news.slice(0, 5), bg);
    if (trust === null) { const known = items.filter(a => a.id in store.of); trust = known.length > 0 && known.every(a => key(store.of[a.id]) === k); if (!trust && news.length > 5) await details(news.slice(5), bg); }
    else if (!trust && news.length) await details(news, bg);
    const good = items.map(a => ({ ...slimAlbum(a), label: store.of[a.id] ?? (trust ? name : ''), tracks: null })).filter(a => key(a.label) === k);
    out.push(...good); onPart?.(out);
    // Trefferseite ohne ein einziges passendes Label: ab hier kommt nur noch Beifang
    if (!good.length || !r.next) break;
    await sleep(120);
  }
  return out;
}
async function mb(path) {
  for (let i = 0; i < 8; i++) {
    const r = await fetch('https://musicbrainz.org/ws/2/' + path + '&fmt=json').catch(() => null);
    if (r?.ok) return r.json();
    await sleep(i < 4 ? 1500 : 4000);
  }
  return null;
}
async function mbLabel(name) {
  const f = await mb('label?' + new URLSearchParams({ query: `label:"${quote(name)}" OR alias:"${quote(name)}" OR label:"${key(name)}"`, limit: 25 })), l = (f?.labels || []).filter(x => key(x.name) === key(name) || (x.aliases || []).some(y => key(y.name) === key(name)));
  // Oft gibt es leere Namensvettern: der am besten gepflegte Eintrag ist das bekannte Label
  const full = x => (x['life-span']?.begin ? 2 : 0) + (x['label-code'] ? 2 : 0) + (x.area ? 1 : 0) + (x.aliases?.length ? 1 : 0) + (x.tags?.length ? 2 : 0) + (norm(x.name) === norm(name) ? 1 : 0) - (x.type === 'Holding' ? 4 : 0);
  return l.sort((a, b) => full(b) - full(a))[0];
}
const get = async u => { const r = await fetch(u).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };
const wiki = async s => { if (!s?.url) return null; const u = new URL(s.url), r = await get(`${u.origin}/api/rest_v1/page/summary/${u.pathname.replace('/wiki/', '')}`); return r?.extract ? { text: r.extract, url: s.url, img: r.thumbnail?.source || '' } : null; };
/** Logo, Beschreibung, Gründung und Links eines Labels (MusicBrainz, Wikidata, Wikipedia, Discogs) */
export async function labelInfo(name) {
  const k = key(name), old = store.info[k], full = connected();
  if (old && old.t > Date.now() - 60 * DAY && (old.full || !full)) return old;
  const l = await mbLabel(name); if (!l) return old || null;
  await sleep(1100);
  const d = await mb(`label/${l.id}?inc=url-rels`); if (!d) return old || null;
  const urls = d.relations.filter(r => !r.ended), url = t => urls.find(r => r.type === t)?.url.resource || '', dcs = urls.filter(r => r.type === 'discogs').map(r => r.url.resource.match(/label\/(\d+)/)?.[1]).filter(Boolean);
  const i = { t: Date.now(), full, name: l.name, since: d['life-span']?.begin?.slice(0, 4) || '', until: d['life-span']?.end?.slice(0, 4) || '', place: d.area?.name || '', site: url('official site').replace(/^http:/, 'https:'), bandcamp: url('bandcamp'), text: '', link: '', logo: '' };
  const q = url('wikidata').match(/Q\d+/)?.[0];
  if (q) {
    const e = (await get('https://www.wikidata.org/w/api.php?' + new URLSearchParams({ action: 'wbgetentities', ids: q, props: 'claims|sitelinks/urls', format: 'json', origin: '*' })))?.entities?.[q];
    const file = e?.claims?.P154?.[0]?.mainsnak?.datavalue?.value; if (file) i.logo = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(file) + '?width=400';
    // Deutsch, außer der deutsche Artikel ist nur ein Einzeiler
    const de = await wiki(e?.sitelinks?.dewiki), en = de?.text.length > 140 ? null : await wiki(e?.sitelinks?.enwiki), w = (en?.text.length || 0) > (de?.text.length || 0) ? en : de;
    if (w) Object.assign(i, { text: w.text, link: w.url });
  }
  if (full) for (const id of dcs.slice(0, 2)) {
    try { const x = await discogsLabel(id); i.logo ||= x.img; if (!i.text && x.text) Object.assign(i, { text: x.text, link: 'https://www.discogs.com/label/' + id }); if (i.logo && i.text) break; } catch { i.full = false; }
  }
  store.info[k] = i; await persist();
  return i;
}
export const cachedInfo = name => store.info[key(name)];
export const logoOf = name => store.logos[key(name)] || store.info[key(name)]?.logo || '';
/** Eigenes Logo, verkleinert auf diesem Gerät gespeichert; ohne Datei wird es entfernt */
export async function setLogo(name, file) {
  if (!file) delete store.logos[key(name)];
  else {
    const b = await createImageBitmap(file).catch(() => { throw new Error('Dieses Bild lässt sich nicht lesen.'); }), s = Math.min(1, 480 / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.round(b.width * s); c.height = Math.round(b.height * s); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
    store.logos[key(name)] = c.toDataURL('image/png');
  }
  await persist();
}
export const hasOwnLogo = name => !!store.logos[key(name)];
async function viaMusicBrainz(name) {
  const l = await mbLabel(name);
  if (!l) return [];
  const m = new Map();
  for (let off = 0; off < 500; off += 100) {
    await sleep(1100);
    const d = await mb(`release?label=${l.id}&inc=artist-credits+release-groups&limit=100&offset=${off}`); if (!d) break;
    d.releases.forEach(r => {
      const who = (r['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join(''), id = r['release-group'].id, o = m.get(id), front = r['cover-art-archive']?.front;
      m.set(id, { title: r.title, artist: who, date: [o?.date, r.date].filter(Boolean).sort()[0] || '', type: r['release-group']['primary-type'] || '', img: o?.img || (front ? `https://coverartarchive.org/release/${r.id}/front-250` : '') });
    });
    if (off + 100 >= d['release-count']) break;
  }
  return [...m.values()];
}
/** Vollständige Label-Seite, eine Woche zwischengespeichert. onStep bekommt Zwischenstände. */
export async function labelPage(name, onStep) {
  const k = key(name), c = store.pages[k];
  if (c) { if (c.t < Date.now() - 7 * DAY) build(name, k, () => {}, true).then(onStep).catch(() => {}); return c; } // sofort zeigen, still auffrischen
  return build(name, k, onStep);
}
/** Seiten gefolgter Labels vorab laden, höchstens eine pro Tag */
export async function warmLabels() { for (const l of followed()) { const k = key(l.name); if (!(store.pages[k]?.t > Date.now() - 7 * DAY)) { if (paused()) return; await build(l.name, k, () => {}, true).catch(() => {}); return; } } }
const jobs = new Map();
// Wer die Seite öffnet, wartet nicht auf einen gemächlichen Hintergrundlauf
function build(name, k, onStep, bg) { const j = (bg ? 'bg ' : '') + k; if (!jobs.has(j)) jobs.set(j, load(name, k, onStep, bg).finally(() => jobs.delete(j))); return jobs.get(j); }
async function load(name, k, onStep, bg) {
  const mine = lib.albums.filter(a => key(a.label) === k).map(a => ({ ...a, tracks: null }));
  onStep({ name, albums: mine, more: [], busy: true });
  let sp = [], err; try { sp = await viaSpotify(name, '', 60, bg, l => onStep({ name, albums: [...new Map([...mine, ...l].map(a => [a.id, a])).values()], more: [], busy: true })); } catch (e) { err = e; }
  const byId = new Map([...mine, ...sp].map(a => [a.id, a])), seen = new Map();
  byId.forEach(a => { const t = tkey(a.artists[0]?.name, a.name), o = seen.get(t); if (!o || (!lib.byId.has(o.id) && (lib.byId.has(a.id) || a.total > o.total))) seen.set(t, a); });
  const albums = [...seen.values()].sort((a, b) => b.date.localeCompare(a.date));
  onStep({ name, albums, more: [], busy: true });
  const cat = await viaMusicBrainz(name), have = new Set(seen.keys()), titles = new Set(albums.map(a => strip(a.name)));
  const more = cat.filter(r => !have.has(tkey(r.artist, r.title)) && !titles.has(strip(r.title))).sort((a, b) => b.date.localeCompare(a.date));
  if (err && !cat.length && !mine.length) throw err;
  const page = { name: mine[0]?.label || sp[0]?.label || name, albums, more, t: err ? 0 : Date.now() };
  if (err && store.pages[k]) return store.pages[k]; // lieber den alten vollständigen Stand behalten
  store.pages[k] = page;
  const old = Object.entries(store.pages).sort((a, b) => b[1].t - a[1].t).slice(80); old.forEach(([x]) => delete store.pages[x]);
  await persist();
  return page;
}
/** Sucht eine Katalog-Veröffentlichung auf Spotify */
export async function findOnSpotify(artist, title, bg) {
  const r = await api('/search?' + new URLSearchParams({ q: `${/^various/i.test(artist) ? '' : artist} ${title}`.trim(), type: 'album', limit: 10 }), { bg });
  return r.albums.items.filter(Boolean).find(a => strip(a.name) === strip(title) || tkey('', a.name) === tkey('', title))?.id;
}
/** Neues eines Labels seit einem Datum */
export async function labelRecent(name, since) {
  const y = new Date().getFullYear(), from = +since.slice(0, 4);
  const sp = (await viaSpotify(name, from === y ? `${y}` : `${from}-${y}`, 50, true)).filter(a => a.date >= since);
  if (sp.length) return sp;
  const ids = [];
  for (const r of (await viaMusicBrainz(name)).filter(r => r.date >= since).slice(0, 8)) { const id = await findOnSpotify(r.artist, r.title, true); if (id) ids.push(id); }
  return ids.length ? details(ids, true) : [];
}

/** Label-Namen zu den Stellvertreter-Titeln auflösen (nötig auf einem neuen Gerät) */
export async function resolveLabels() {
  const miss = [...new Set(favItems(LABELS).map(t => t.album?.id).filter(id => id && !(id in store.of)))];
  if (miss.length) { await details(miss, true); await persist(); }
}
export const followed = () => { const m = new Map(); favItems(LABELS).forEach(t => { const n = store.of[t.album?.id]; if (n) m.set(key(n), { name: n, img: t.album.img }); }); return [...m.values()]; };
export const isFollowed = name => followed().some(l => key(l.name) === key(name));
export const myLabels = () => { const m = new Map(); lib.albums.forEach(a => { if (!a.label) return; const k = key(a.label), o = m.get(k) || { name: a.label, albums: [] }; o.albums.push(a); m.set(k, o); }); return [...m.values()].sort((a, b) => b.albums.length - a.albums.length); };
export function toggleLabel(name) {
  const k = key(name), match = t => key(store.of[t.album?.id] || '') === k;
  return toggleRef(LABELS, 'Gefolgte Labels aus Plattenkiste, ein Titel pro Label', match, async () => {
    const a = [...lib.albums, ...(store.pages[k]?.albums || [])].find(x => key(x.label) === k);
    if (!a) throw new Error('Von diesem Label habe ich auf Spotify noch nichts gefunden, deshalb kann ich ihm nicht folgen.');
    store.of[a.id] = a.label; await persist();
    return (await albumTracks(a.id))[0];
  });
}
