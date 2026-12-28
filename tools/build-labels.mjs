// Baut data/l/*.json (Label-Verzeichnis: MusicBrainz-Nummer, Logo, Gründung, Land, Links; aus Wikidata, CC0)
// und data/labeltipps.json (Vorschläge aus tools/labeltipps.txt mit Ort, Logo und ein paar Alben).
// Aufruf: node tools/build-labels.mjs [nur-verzeichnis | nur-tipps]. Einmal pro Woche genügt.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { labelKey, labelShard, bare, shardOf } from '../js/shard.js';
import { uuid } from './lib.mjs';
const UA = 'Plattenkiste/2.5 (private music library app)', sleep = ms => new Promise(r => setTimeout(r, ms)), at = p => new URL('../data/' + p, import.meta.url), only = process.argv[2] || '', FRESH = process.argv.includes('fehlende'); // „nur-tipps fehlende“ holt nur, was noch nicht in der Datei steht
const QUERY = `SELECT ?l ?name ?mb (SAMPLE(?lo) AS ?logo) (MIN(YEAR(?i)) AS ?since) (MAX(YEAR(?e)) AS ?until) (SAMPLE(?cc) AS ?land) (SAMPLE(?site) AS ?web) (SAMPLE(?b) AS ?bc) (SAMPLE(?dc) AS ?discogs) (SAMPLE(?de) AS ?dewiki) (SAMPLE(?en) AS ?enwiki) WHERE {
 ?l wdt:P966 ?mb . ?l rdfs:label ?name . FILTER(LANG(?name) IN ("en","mul","de"))
 OPTIONAL{?l wdt:P154 ?lo} OPTIONAL{?l wdt:P571 ?i} OPTIONAL{?l wdt:P576 ?e} OPTIONAL{?l wdt:P17 ?c . ?c wdt:P297 ?cc} OPTIONAL{?l wdt:P856 ?site} OPTIONAL{?l wdt:P3283 ?b} OPTIONAL{?l wdt:P1955 ?dc}
 OPTIONAL{?de schema:about ?l; schema:isPartOf <https://de.wikipedia.org/>} OPTIONAL{?en schema:about ?l; schema:isPartOf <https://en.wikipedia.org/>}
} GROUP BY ?l ?name ?mb`;
const json = async (u, o = {}, tries = 5) => { for (let i = 0; i < tries; i++) { const r = await fetch(u, { ...o, headers: { 'User-Agent': UA, ...o.headers }, signal: AbortSignal.timeout(90000) }).catch(() => null); if (r?.ok) return r.json(); if (r?.status === 404) return null; await sleep(2500 * (i + 1)); } return null; };
const last = u => decodeURIComponent((u || '').split('/').pop()), https = u => /^https?:\/\//.test(u || '') ? u.replace(/^http:/, 'https:') : '';
/** Fester Platz einer Datei bei Wikimedia, so geht kein Bild über eine Umleitung und das Gerät darf es behalten */
const spot = f => { if (!f) return ''; const n = f.replace(/ /g, '_'), h = createHash('md5').update(n).digest('hex'); return `${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(n)}`; };
const picture = s => { const n = s.split('/').pop(), base = 'https://upload.wikimedia.org/wikipedia/commons/'; return /\.svg$/i.test(n) ? `${base}thumb/${s}/500px-${n}.png` : base + s; };
// Universal, Sony, Warner, EMI, BMG und alles, was ihnen (auch über Zwischenfirmen) gehört
const MAJOR = 'SELECT DISTINCT ?mb WHERE { VALUES ?m { wd:Q38903 wd:Q56760250 wd:Q330629 wd:Q21077 wd:Q183412 wd:Q770103 } ?l (wdt:P749|wdt:P127)* ?m . ?l wdt:P966 ?mb }';
const sparql = async query => (await json('https://query.wikidata.org/sparql', { method: 'POST', body: new URLSearchParams({ query }), headers: { Accept: 'application/sparql-results+json' } }))?.results?.bindings;
async function directory() {
  const r = await sparql(QUERY), big = new Set((await sparql(MAJOR) || []).map(b => b.mb.value)); if (!(r?.length > 9000 && big.size > 300)) throw Error('Wikidata antwortet nicht vollständig, das alte Verzeichnis bleibt');
  const best = new Map(), full = x => (x[8] ? 3 : 0) + (x[9] ? 4 : 0) + (x[2] ? 2 : 0) + (x[7] ? 1 : 0) + (x[6] ? 1 : 0) + (x[3] ? 1 : 0);
  for (const b of r) { const v = k => b[k]?.value || '', x = [v('name'), v('mb'), spot(last(v('logo'))), v('since'), v('until'), v('land'), https(v('web')), v('discogs'), last(v('dewiki')), last(v('enwiki')), v('bc'), big.has(v('mb')) ? 1 : ''], k = labelKey(x[0]); if (k && !(best.has(k) && full(best.get(k)) >= full(x))) best.set(k, x); }
  const shards = {}; for (const [k, x] of [...best].sort((a, b) => a[0] < b[0] ? -1 : 1)) { while (!x.at(-1)) x.pop(); (shards[labelShard(k)] ||= {})[k] = x; }
  await mkdir(at('l/'), { recursive: true }); await Promise.all(Object.entries(shards).map(([s, o]) => writeFile(at(`l/${s}.json`), JSON.stringify(o)))); console.log('Verzeichnis:', best.size, 'Labels, mit Logo', [...best.values()].filter(x => x[2]).length); return best;
}
/** Das Zeichen, das die Labelseite selbst für Lesezeichen anbietet */
async function siteLogo(site) {
  if (!site) return ''; const r = await fetch(site, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) }).catch(() => null); if (!r?.ok) return ''; const h = await r.text().catch(() => '');
  const l = [...h.matchAll(/<link\b[^>]*rel=["']?(?:apple-touch-icon(?:-precomposed)?|icon)["']?[^>]*>/gi)].map(m => ({ u: /href=["']?([^"' >]+)/i.exec(m[0])?.[1], s: +(/sizes=["']?(\d+)/i.exec(m[0])?.[1] || (/apple/i.test(m[0]) ? 150 : 0)) })).filter(x => x.u && x.s >= 120).sort((a, b) => b.s - a.s);
  for (const x of l.slice(0, 2)) { let u; try { u = new URL(x.u.replace(/&amp;/g, '&'), r.url).href.replace(/^http:/, 'https:'); } catch { continue; } const t = await fetch(u, { method: 'HEAD', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) }).catch(() => null); if (t?.ok && /^image\//.test(t.headers.get('content-type') || '')) return u; }
  return '';
}
const GENRE = { elektronik: 'Electronic', ambient: 'Ambient', afro: 'Afro & Global', jazz: 'Jazz', soul: 'R&B & Soul', hiphop: 'Hip-Hop', indie: 'Indie', folk: 'Folk', rock: 'Rock', punk: 'Punk', metal: 'Metal', latin: 'Latin', reggae: 'Reggae & Dub', klassik: 'Klassik', experimentell: 'Experimental', blues: 'Blues' };
/** Die Alben dieser Künstler im eigenen Katalog durchgehen, bis eines auf dem Label erschienen ist */
async function byArtists(t) {
  for (const a of t.by) {
    const k = bare(a), e = JSON.parse(await readFile(at(`k/${shardOf(k)}.json`), 'utf8').catch(() => '{}'))[k]; if (!e) continue;
    for (const x of e[1].filter(x => x[3]).slice(0, 6)) {
      await sleep(1100); const d = await json(`https://musicbrainz.org/ws/2/release?release-group=${uuid(x[3])}&inc=labels&limit=50&fmt=json`, {}, 3), hit = (d?.releases || []).flatMap(r => r['label-info'] || []).find(y => y.label && labelKey(y.label.name) === labelKey(t.n)); if (hit) return hit.label.id;
    }
  }
}
async function tips(dir) {
  dir ||= new Map((await Promise.all([...Array(64)].map((_, i) => readFile(at(`l/${i.toString(16).padStart(2, '0')}.json`), 'utf8').then(JSON.parse).catch(() => ({}))))).flatMap(Object.entries));
  const old = new Map(JSON.parse(await readFile(at('labeltipps.json'), 'utf8').catch(() => '[]')).map(x => [x.n, x])), out = [], miss = [];
  const list = (await readFile(new URL('labeltipps.txt', import.meta.url), 'utf8')).split('\n').filter(l => l.includes('|') && l[0] !== '#').map(l => { const [n, g, by = ''] = l.split('|').map(x => x.trim()); return { n, by: by.split(/\s*;\s*/).filter(Boolean), g: g.split(/\s*,\s*/).map(x => { if (!GENRE[x]) throw Error('Genre? ' + x); return GENRE[x]; }) }; });
  const logos = new Map(); for (let i = 0; i < list.length; i += 12) await Promise.all(list.slice(i, i + 12).map(async t => { const d = dir.get(labelKey(t.n)); logos.set(t.n, d?.[2] ? picture(d[2]) : await siteLogo(d?.[6])); }));
  for (const t of list) {
    const d = dir.get(labelKey(t.n)); let id = d?.[1] || old.get(t.n)?.id;
    if (FRESH && old.get(t.n)?.a.length) { out.push({ ...old.get(t.n), g: t.g, l: logos.get(t.n) || old.get(t.n).l }); continue; }
    if (!id) id = await byArtists(t);
    if (!id) { await sleep(1100); const f = await json('https://musicbrainz.org/ws/2/label?' + new URLSearchParams({ query: `label:"${t.n}"`, limit: 5, fmt: 'json' }), {}, 3); id = (f?.labels || []).find(x => labelKey(x.name) === labelKey(t.n))?.id; }
    if (!id) { miss.push(t.n); if (old.has(t.n)) out.push(old.get(t.n)); continue; }
    await sleep(1100); const l = await json(`https://musicbrainz.org/ws/2/label/${id}?fmt=json`), rel = []; let n = 0;
    for (const o of [0, 1]) { if (o && n <= 100) break; await sleep(1100); const r = await json(`https://musicbrainz.org/ws/2/release?label=${id}&inc=artist-credits+release-groups&status=official&limit=100&offset=${o ? Math.max(100, n - 100) : 0}&fmt=json`); if (!r) break; n = r['release-count']; rel.push(...r.releases); }
    const seen = new Set(), a = rel.filter(r => r['cover-art-archive']?.front && r['release-group'] && r['release-group']['primary-type'] !== 'Single').sort((x, y) => (y.date || '').localeCompare(x.date || '')).filter(r => { const k = r['release-group'].id; return !seen.has(k) && seen.add(k); }).slice(0, 8)
      .map(r => [r.title, (r['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join(''), r.date || '', 'rg' + Buffer.from(r['release-group'].id.replace(/-/g, ''), 'hex').toString('base64url'), `https://coverartarchive.org/release/${r.id}/front-250`]);
    if (!a.length && !l) { if (old.has(t.n)) out.push(old.get(t.n)); else miss.push(t.n + ' (keine Antwort)'); continue; }
    out.push({ n: t.n, id, g: t.g, p: l?.area?.name || '', y: l?.['life-span']?.begin?.slice(0, 4) || d?.[3] || '', ...(l?.['life-span']?.ended ? { z: 1 } : {}), l: logos.get(t.n) || '', c: n, a });
  }
  if (out.length < 60) throw Error('zu wenig gefunden, die alte Datei bleibt'); await writeFile(at('labeltipps.json'), JSON.stringify(out)); console.log('Tipps:', out.length, 'mit Logo', out.filter(x => x.l).length, 'ohne Cover', out.filter(x => !x.a.length).map(x => x.n).join(', ') || '–', '\nnicht gefunden:', miss.join(', ') || '–');
}
const dir = only === 'nur-tipps' ? null : await directory(); if (only !== 'nur-verzeichnis') await tips(dir);
