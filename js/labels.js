// Label-Seiten aus dem Katalog von MusicBrainz; Spotify wird nur gefragt, wenn es dort nichts gibt. Gefolgte Labels liegen als
// private Playlist „⭐ Labels“ in Spotify (ein Titel pro Label).
import { LABELS } from './config.js';
import { api, paused } from './spotify.js';
import { lib, shelf, slimAlbum, favItems, favList, updateList, setRef, onRef, queueRef, pending, strictTracks } from './library.js';
import { fromGroup, number, artistEntry, uuid } from './catalog.js';
import { labelKey, labelName, labelShard, logoFile, bare } from './shard.js';
import { mb } from './mbrainz.js';
import { connected, discogsLabel } from './own.js';
import { loadTips, tipOf } from './labeltipps.js';
import { db, norm, sleep, sortName } from './util.js';

const V = 3, DAY = 864e5, store = { of: {}, sp: {}, pages: {}, info: {}, logos: {}, works: undefined };
export const loadLabels = async () => {
  Object.assign(store, await db.get('labels') || {});
  for (const k of Object.keys(store.logos)) { const n = key(k); if (n && n !== k) { store.logos[n] ||= store.logos[k]; delete store.logos[k]; } } // eigene Logos zu den gesäuberten Namen mitnehmen
};
const persist = () => db.set('labels', store);
const strip = s => norm(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const keys = new Map(), nice = s => labelName(s) || s;
/** Gleiches Haus, gleicher Schlüssel, egal wie der Vertrieb den Namen schreibt */
export const key = s => { s = String(s || ''); let k = keys.get(s); if (k === undefined) keys.set(s, k = labelKey(labelName(s))); return k; };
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
/** Eigenes Label-Verzeichnis (tools/build-labels.mjs): [Name, MusicBrainz-Nummer, Logo, von, bis, Land, Website, Discogs, Wikipedia de, en, Bandcamp, Konzern] */
const dir = new Map();
const look = async k => { const s = labelShard(k); if (!dir.has(s)) dir.set(s, fetch(`data/l/${s}.json`).then(r => r.ok ? r.json() : {}).catch(() => { dir.delete(s); return {}; })); return (await dir.get(s))[k] || null; };
export async function entryOf(name) { const k = key(name), raw = labelKey(name); return (k ? await look(k) : null) || (raw && raw !== k ? look(raw) : null); }
// ---- Logos: erst die eigene kleine Fassung (data/logo), dann das Original. Was nicht lädt, bekommt nach zehn Minuten eine neue Chance ----
const LOGOS = 'https://ayoshakorter-sys.github.io/plattenkiste/data/logo/', dead = new Map(), quick = new Map();
const both = u => { const p = /\/wikipedia\/commons\/(?:thumb\/)?(\w\/\w\w\/[^/?]+)/.exec(u || '')?.[1], f = p && logoFile(p); return f ? [LOGOS + f, u] : u ? [u] : []; };
const entryLogo = e => e?.[2] ? both(wikimedia(e[2])) : e?.[12]?.length > 1 ? [e[12]] : [];
const alive = u => !(dead.get(u) > Date.now() - 10 * 60000);
export const deadLogo = u => { dead.set(u, Date.now()); };
/** Logos vieler Labels sofort aus dem Verzeichnis, ohne ein Label einzeln nachzuschlagen */
export async function quickLogos(names, onFound) {
  const miss = names.filter(n => key(n) && !quick.has(key(n))); if (!miss.length) return; let hit = false;
  await Promise.all(miss.map(async n => { const e = await entryOf(n); if (!e && !dir.has(labelShard(key(n)))) return; const l = entryLogo(e); quick.set(key(n), l); if (l.length) hit = true; }));
  if (hit) onFound?.();
}
const wikimedia = s => { const n = s.split('/').pop(), base = 'https://upload.wikimedia.org/wikipedia/commons/'; return /\.svg$/i.test(n) ? `${base}thumb/${s}/500px-${n}.png` : base + s; };
/** Über ein eigenes Album dieses Labels: der direkte Weg geht auch, wenn die Suche von MusicBrainz überlastet ist */
async function byAlbum(name, bg) {
  const k = key(name);
  for (const a of shelf().filter(x => key(x.label) === k).slice(0, 3)) {
    const rg = (await artistEntry(a.artists[0]?.name).catch(() => null))?.albums.find(x => x.rg && bare(x.name) === bare(a.name))?.rg; if (!rg) continue;
    const d = await mb(`release?release-group=${uuid(rg)}&inc=labels&limit=50`, 3, bg), hit = (d?.releases || []).flatMap(r => r['label-info'] || []).find(x => x.label && key(x.label.name) === k)?.label; if (hit) return hit;
  }
}
async function mbLabel(name, bg) {
  const e = await entryOf(name); if (e) return { id: e[1], name: e[0] };
  const t = await loadTips().then(() => tipOf(name)).catch(() => null) || await byAlbum(name, bg); if (t) return { id: t.id, name: t.n || t.name };
  const f = await mb('label?' + new URLSearchParams({ query: `label:"${quote(name)}" OR alias:"${quote(name)}" OR label:"${key(name)}"`, limit: 25 }), 4, bg), l = (f?.labels || []).filter(x => key(x.name) === key(name) || (x.aliases || []).some(y => key(y.name) === key(name)));
  // Oft gibt es leere Namensvettern: der am besten gepflegte Eintrag ist das bekannte Label
  const full = x => (x['life-span']?.begin ? 2 : 0) + (x['label-code'] ? 2 : 0) + (x.area ? 1 : 0) + (x.aliases?.length ? 1 : 0) + (x.tags?.length ? 2 : 0) + (norm(x.name) === norm(name) ? 1 : 0) - (x.type === 'Holding' ? 4 : 0);
  return l.sort((a, b) => full(b) - full(a))[0];
}
const get = async u => { const r = await fetch(u).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };
const wiki = async s => { if (!s?.url) return null; const u = new URL(s.url), r = await get(`${u.origin}/api/rest_v1/page/summary/${u.pathname.replace('/wiki/', '')}`); return r?.extract ? { text: r.extract, url: s.url, img: r.thumbnail?.source || '' } : null; };
/** Logo, Beschreibung, Gründung und Links eines Labels: erst das eigene Verzeichnis, dann MusicBrainz, Wikidata, Wikipedia und Discogs. Bleibt zwei Monate auf dem Gerät. */
export async function labelInfo(name, bg) {
  const k = key(name), old = store.info[k], full = connected();
  if (old?.v === V && old.t > Date.now() - 60 * DAY && (old.full || !full)) return old;
  const e = await entryOf(name), tip = await loadTips().then(() => tipOf(name)).catch(() => null); if (e) return fromDirectory(k, e, tip, full);
  const l = await mbLabel(name, bg); if (!l) return old || null;
  const d = await mb(`label/${l.id}?inc=url-rels`, 5, bg); if (!d) return old || null;
  const urls = (d.relations || []).filter(r => !r.ended), url = t => urls.find(r => r.type === t)?.url.resource || '', dcs = urls.filter(r => r.type === 'discogs').map(r => r.url.resource.match(/label\/(\d+)/)?.[1]).filter(Boolean);
  const i = { v: V, t: Date.now(), full, name: l.name, since: d['life-span']?.begin?.slice(0, 4) || '', until: d['life-span']?.end?.slice(0, 4) || '', place: d.area?.name || '', site: url('official site').replace(/^http:/, 'https:'), bandcamp: url('bandcamp'), text: '', link: '', logo: tip?.l || '' };
  const q = url('wikidata').match(/Q\d+/)?.[0];
  if (q) {
    const e = (await get('https://www.wikidata.org/w/api.php?' + new URLSearchParams({ action: 'wbgetentities', ids: q, props: 'claims|sitelinks/urls', format: 'json', origin: '*' })))?.entities?.[q];
    const file = e?.claims?.P154?.[0]?.mainsnak?.datavalue?.value; if (file) i.logo = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(file) + '?width=400';
    // Deutsch, außer der deutsche Artikel ist nur ein Einzeiler
    const de = await wiki(e?.sitelinks?.dewiki), en = de?.text.length > 140 ? null : await wiki(e?.sitelinks?.enwiki), w = (en?.text.length || 0) > (de?.text.length || 0) ? en : de;
    if (w) Object.assign(i, { text: w.text, link: w.url, alt: logoish(w.img) });
  }
  return finish(k, i, dcs, full);
}
/** Das Bild eines Wikipedia-Artikels ist meist das Logo, manchmal aber ein Gebäude oder der Gründer */
const logoish = u => { let n = ''; try { n = decodeURIComponent(u || ''); } catch { /* kaputte Adresse */ } return /logo|label|records|\.svg/i.test(n) ? u : ''; };
async function fromDirectory(k, e, tip, full) {
  const page = (l, t) => t ? wiki({ url: `https://${l}.wikipedia.org/wiki/${encodeURIComponent(t)}` }) : null, de = await page('de', e[8]), en = de?.text.length > 140 ? null : await page('en', e[9]), w = (en?.text.length || 0) > (de?.text.length || 0) ? en : de;
  return finish(k, { v: V, t: Date.now(), full, name: e[0], since: e[3] || '', until: e[4] || '', place: tip?.p || '', cc: e[5] || '', site: e[6] || '', bandcamp: e[10] ? `https://${e[10]}.bandcamp.com` : '', text: w?.text || '', link: w?.url || '', logo: e[2] ? wikimedia(e[2]) : tip?.l || '', alt: logoish(w?.img) || entryLogo(e)[0] || '' }, e[7] ? [e[7]] : [], full);
}
async function finish(k, i, dcs, full) {
  if (full && !(i.logo && i.text)) for (const id of dcs.slice(0, 2)) {
    try { const x = await discogsLabel(id); i.logo ||= x.img; if (!i.text && x.text) Object.assign(i, { text: x.text, link: 'https://www.discogs.com/label/' + id }); if (i.logo && i.text) break; } catch { i.full = false; }
  }
  i.logo ||= i.alt || ''; delete i.alt; store.info[k] = i; await persist();
  return i;
}
export const cachedInfo = name => store.info[key(name)];
export const logoOf = name => { const k = key(name); return store.logos[k] || [...both(store.info[k]?.logo), ...(quick.get(k) || []), ...both(tipOf(name)?.l)].find(alive) || ''; };
export const pageAlbums = name => store.pages[key(name)]?.albums || [];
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
// Neu Eingetragenes steht bei MusicBrainz hinten. Große Labels: erste Seite und die letzten, sonst fehlte ausgerechnet das Neueste. fresh: nur das Nötigste, null bei Störung
async function viaMusicBrainz(name, onPart, bg, fresh) {
  const l = await mbLabel(name, bg);
  if (!l) return fresh ? null : [];
  const m = new Map(), offs = [0];
  for (let i = 0; i < offs.length; i++) {
    const off = offs[i];
    const d = await mb(`release?label=${l.id}&inc=artist-credits+release-groups&limit=100&offset=${off}`, 6, bg); if (!d) { if (fresh) return null; break; }
    if (!i) { const c = d['release-count'] || 0, n = fresh ? 2 : 4; if (c > 100 + n * 100) for (let k = n; k > 0; k--) offs.push(c - k * 100); else for (let o = 100; o < c; o += 100) offs.push(o); }
    (d.releases || []).forEach(r => {
      const id = r['release-group'].id, o = m.get(id), front = r['cover-art-archive']?.front, img = (front ? `https://coverartarchive.org/release/${r.id}/front-250` : '');
      m.set(id, { ...fromGroup({ ...r['release-group'], id, title: r.title, 'artist-credit': r['artist-credit'], date: [o?.date, r.date].filter(Boolean).sort()[0] || '', 'first-release-date': '', label: l.name }), img: o?.img || img, front: o?.front || !!front });
    });
    onPart?.([...m.values()]);
  }
  return [...m.values()];
}
/** Vollständige Label-Seite, eine Woche zwischengespeichert. onStep bekommt Zwischenstände. */
export async function labelPage(name, onStep) {
  name = nice(name); const k = key(name), c = store.pages[k];
  if (c) { if (c.t < Date.now() - 7 * DAY) build(name, k, () => {}, true).then(onStep).catch(() => {}); return c; } // sofort zeigen, still auffrischen
  return build(name, k, onStep);
}
/** Infos und Logos im Hintergrund holen: gefolgte Labels zuerst, dann die häufigsten aus der Mediathek */
let warming = false;
export async function warmInfos(onEach) {
  if (warming) return; warming = true;
  try {
    const f = followed().map(l => l.name), want = [...f, ...myLabels().slice(0, 80).map(l => l.name)].filter((n, i, l) => l.findIndex(x => key(x) === key(n)) === i && key(n) && !(store.info[key(n)]?.v === V && (store.info[key(n)].full || !connected())));
    for (const n of want) { if (!f.includes(n) && !await entryOf(n)) continue; await labelInfo(n, true).catch(() => null); onEach?.(); await sleep(300); }
  } finally { warming = false; }
}
/** Seiten gefolgter Labels vorab laden, höchstens eine pro Tag */
export async function warmLabels() { for (const l of followed()) { const k = key(l.name); if (!(store.pages[k]?.t > Date.now() - 7 * DAY)) { if (paused()) return; await build(l.name, k, () => {}, true).catch(() => {}); return; } } }
const jobs = new Map();
// Wer die Seite öffnet, wartet nicht auf einen gemächlichen Hintergrundlauf
function build(name, k, onStep, bg) { const j = (bg ? 'bg ' : '') + k; if (!jobs.has(j)) jobs.set(j, load(name, k, onStep, bg).finally(() => jobs.delete(j))); return jobs.get(j); }
async function load(name, k, onStep, bg) {
  const mine = shelf().filter(a => key(a.label) === k).map(a => ({ ...a, tracks: null })), old = store.pages[k];
  const join = l => { const seen = new Map(); [...mine, ...l].forEach(a => { const t = tkey(a.artists[0]?.name || '', a.name); if (!seen.has(t)) seen.set(t, a); }); return [...seen.values()].sort((a, b) => b.date.localeCompare(a.date)); };
  onStep({ name, albums: mine, more: [], busy: true });
  let l = await viaMusicBrainz(name, x => onStep({ name, albums: join(x), more: [], busy: true }), bg), err;
  if (!l.length) try { l = await viaSpotify(name, '', 60, bg, x => onStep({ name, albums: join(x), more: [], busy: true })); } catch (e) { err = e; }
  if (err && old) return old; if (err && !mine.length) throw err;
  const page = { name: nice(mine[0]?.label || l[0]?.label || name), albums: join(l), more: [], t: err ? 0 : Date.now() };
  store.pages[k] = page;
  Object.entries(store.pages).sort((a, b) => b[1].t - a[1].t).slice(80).forEach(([x]) => delete store.pages[x]);
  await persist();
  return page;
}
/** Sucht eine Katalog-Veröffentlichung auf Spotify */
export async function findOnSpotify(artist, title, bg) {
  const n = await number({ name: title, artists: [{ id: '', name: artist }], total: 0 }).catch(() => null); if (n) return n.id;
  const r = await api('/search?' + new URLSearchParams({ q: `${/^various/i.test(artist) ? '' : artist} ${title}`.trim(), type: 'album', limit: 10 }), { bg });
  return r.albums.items.filter(Boolean).find(a => strip(a.name) === strip(title) || tkey('', a.name) === tkey('', title))?.id;
}
/** Neues eines Labels seit einem Datum */
export const labelRecent = async (name, since) => { const l = await viaMusicBrainz(name, null, true, true); return l && l.filter(a => a.date >= since); };

/** Label-Namen zu den Stellvertreter-Titeln auflösen (nötig auf einem neuen Gerät) */
export async function resolveLabels() {
  const ids = [...new Set(favItems(LABELS).map(t => t.album?.id).filter(Boolean))], miss = ids.filter(id => !(id in store.sp)); if (!ids.length) return;
  for (let i = 0; i < miss.length; i += 20) {
    const part = miss.slice(i, i + 20), l = (await api('/albums?ids=' + part.join(), { bg: 'sync' })).albums; part.forEach((id, j) => { store.sp[id] = l[j]?.label || ''; store.of[id] ||= store.sp[id]; });
  }
  if (miss.length) await persist();
  // Hier unter anderem Namen gefolgt, als Spotify ihn führt: das müssen auch die anderen Geräte wissen
  const n = names(); await tell(ids.filter(id => !n.has(short(id)) && store.of[id] && key(store.of[id]) !== key(store.sp[id])).map(id => [id, store.of[id]]));
}
// Spotify merkt sich nur einen Titel je Label. Heißt das Label dort anders, steht der Name in der Beschreibung der Playlist (Anfang der Albumnummer=Name).
const TEXT = 'Gefolgte Labels aus Plattenkiste, ein Titel pro Label', MARK = '. Namen: ', short = id => id.slice(0, 5);
const names = () => new Map((favList(LABELS)?.desc?.split(MARK)[1] || '').split('; ').map(x => [x.slice(0, 5), x.slice(6)]).filter(x => x[1]));
async function tell(l) {
  const p = favList(LABELS); if (!l.length || !p) return; const have = new Set(favItems(LABELS).map(t => short(t.album?.id || ''))), m = names(); l.forEach(([id, n]) => m.set(short(id), nice(n).replace(/[;=]/g, ' ').trim()));
  let d = TEXT + MARK, sep = ''; for (const [k, n] of m) if (have.has(k) && d.length + sep.length + n.length + 6 <= 290) { d += `${sep}${k}=${n}`; sep = '; '; }
  if (d !== p.desc) await updateList(p, p.name, d);
}
const labelOf = (t, n = names()) => { const id = t.album?.id || ''; return n.get(short(id)) || store.of[id] || lib.byId.get(id)?.label || ''; };
export const followed = () => { const m = new Map(), all = names(); favItems(LABELS).forEach(t => { const n = labelOf(t, all); if (n) m.set(key(n), { name: nice(n), img: t.album.img }); }); pending('label').forEach(o => { if (o.v) m.set(o.id, o.a); else m.delete(o.id); }); return [...m.values()].sort(byName); };
export const byName = (a, b) => sortName(a.name).localeCompare(sortName(b.name), 'de', { sensitivity: 'base', numeric: true });
export const isFollowed = name => followed().some(l => key(l.name) === key(name));
export const myLabels = () => { const m = new Map(); shelf().forEach(a => { const k = a.label && key(a.label); if (!k) return; const o = m.get(k) || { name: a.label, albums: [] }; o.albums.push(a); m.set(k, o); }); return [...m.values()].sort((a, b) => b.albums.length - a.albums.length); };
const refs = k => t => key(labelOf(t)) === k;
export async function toggleLabel(name) {
  const k = key(name), on = !isFollowed(name), img = [...lib.albums, ...(store.pages[k]?.albums || [])].find(x => key(x.label) === k)?.img || '';
  if (on && !img && !store.pages[k]?.albums.length) throw new Error('Von diesem Label habe ich noch nichts gefunden, deshalb kann ich ihm nicht folgen.');
  await queueRef('label', k, on, favItems(LABELS).some(refs(k)), { name, img }); return on;
}
onRef('label', async o => {
  await setRef(LABELS, TEXT, o.v, refs(o.id), async () => {
    let last, spare; for (const a of [...lib.albums, ...(store.pages[o.id]?.albums || [])].filter(x => key(x.label) === o.id).slice(0, 4)) {
      try { const t = (await strictTracks(a.id))[0]; if (key(t.album.label) === o.id) { spare = t; break; } spare ||= t; } catch (e) { if (e.status === 429 || e.offline || e.auth) { if (spare) break; throw e; } last = e; }
    }
    if (!spare) throw last || new Error('Von diesem Label gibt es auf Spotify nichts, deshalb kann ich ihm nicht folgen.');
    const id = spare.album.id; store.of[id] = o.a.name; delete store.sp[id]; await persist(); return spare;
  });
  if (o.v) resolveLabels().catch(e => console.warn(e.message)); // prüft den Namen bei Spotify; klappt es jetzt nicht, dann beim nächsten Abgleich
});

