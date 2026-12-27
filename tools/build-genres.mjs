// Baut data/genres.json: Beschreibung, Herkunft und Verwandtschaft aller Genres. Aufruf: node tools/build-genres.mjs
// Quellen: Wikidata (CC0), Wikipedia (CC BY-SA, verlinkt), Genre-Namen aus MusicBrainz (CC0).
import { readFile, writeFile } from 'node:fs/promises';
import { canon, allGenres } from '../js/genres.js';
const UA = { 'User-Agent': 'Plattenkiste/1.4 (private music library app)' }, sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, headers = {}) { for (let i = 0; i < 5; i++) { const r = await fetch(url, { headers: { ...UA, ...headers } }).catch(() => null); if (r?.ok) { try { return await r.json(); } catch { /* abgebrochen, noch einmal */ } } await sleep(+(r?.headers.get('retry-after') || 0) * 1000 || 2000 * (i + 1)); } throw new Error('Keine Antwort: ' + url.slice(0, 90)); }
const sparql = async q => (await get('https://query.wikidata.org/sparql?' + new URLSearchParams({ query: q }), { Accept: 'application/sparql-results+json' })).results.bindings.map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value.replace('http://www.wikidata.org/entity/', '')])));
const G = '?g wdt:P31 wd:Q188451 .';
const [names, alts, rel, land, wiki] = await Promise.all([
  sparql(`SELECT ?g ?l WHERE { ${G} ?g rdfs:label ?l FILTER(LANG(?l) IN ("en","mul")) }`),
  sparql(`SELECT ?g ?l WHERE { ${G} ?g skos:altLabel ?l FILTER(LANG(?l) IN ("en","mul")) }`),
  Promise.all(['P279', 'P737'].map(async p => (await sparql(`SELECT ?g ?x WHERE { ${G} ?g wdt:${p} ?x }`)).map(x => ({ ...x, r: p === 'P279' ? 'p' : 'n' })))).then(x => x.flat()),
  sparql(`SELECT ?g ?c WHERE { ${G} ?g wdt:P495/wdt:P297 ?c }`),
  sparql(`SELECT ?g ?w WHERE { ${G} ?w schema:about ?g; schema:isPartOf ?p FILTER(?p IN (<https://de.wikipedia.org/>, <https://en.wikipedia.org/>)) }`),
]);
const known = new Set(allGenres()), label = new Map(), id = new Map();
names.forEach(({ g, l }) => { if (!label.has(g)) label.set(g, canon(l)); if (known.has(canon(l)) && !id.has(canon(l))) id.set(canon(l), g); });
alts.forEach(({ g, l }) => { const n = canon(l); if (known.has(n) && !id.has(n)) id.set(n, g); });
const show = new Map([...id].map(([n, g]) => [g, n]).reverse()), by = (l, k) => { const m = new Map(); l.forEach(x => m.set(x[k], [...(m.get(x[k]) || []), x])); return m; };
const relG = by(rel, 'g'), relX = by(rel, 'x'), landG = by(land, 'g'), wikiG = by(wiki, 'g'), out = {}, titles = { de: new Map(), en: new Map() };
const nm = g => show.get(g) || label.get(g);
for (const [n, g] of [...id].sort()) {
  const l = f => [...new Set(f.map(nm).filter(x => x && x !== n))].slice(0, 14), r = relG.get(g) || [], x = relX.get(g) || [], urls = (wikiG.get(g) || []).map(w => w.w), u = urls.find(k => k.includes('//de.')) || urls[0];
  out[n] = { ...(u && { u }), ...(landG.has(g) && { l: landG.get(g)[0].c }), p: l(r.filter(k => k.r === 'p').map(k => k.x)), c: l(x.filter(k => k.r === 'p').map(k => k.g)), n: l([...r.filter(k => k.r === 'n').map(k => k.x), ...x.filter(k => k.r === 'n').map(k => k.g)]) };
  if (u) { const t = decodeURIComponent(u.split('/wiki/')[1]).replace(/_/g, ' '), m = titles[u.includes('//de.') ? 'de' : 'en']; m.set(t, [...(m.get(t) || []), n]); }
}
const file = new URL('../data/genres.json', import.meta.url), old = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'));
Object.entries(out).forEach(([n, o]) => { ['p', 'c', 'n'].forEach(k => o[k].length || delete o[k]); if (old[n]?.t && old[n].u === o.u) o.t = old[n].t; });
const save = () => writeFile(file, JSON.stringify(out));
await save();
console.log('Katalog ohne neue Texte gespeichert:', Object.keys(out).length, 'von', known.size);
// Texte langsam nachladen (Wikipedia begrenzt Anfragen); ein Abbruch schadet nicht, der nächste Lauf macht weiter
for (const [lang, m] of Object.entries(titles)) {
  const t = [...m.keys()].filter(k => m.get(k).some(n => !out[n].t));
  for (let i = 0; i < t.length; i += 20) {
    const d = await get(`https://${lang}.wikipedia.org/w/api.php?` + new URLSearchParams({ action: 'query', prop: 'extracts', exintro: 1, explaintext: 1, exlimit: 20, redirects: 1, titles: t.slice(i, i + 20).join('|'), format: 'json' }));
    const back = new Map([...(d.query.normalized || []), ...(d.query.redirects || [])].map(x => [x.to, x.from]));
    Object.values(d.query.pages).forEach(p => { let k = p.title; while (!m.has(k) && back.has(k)) k = back.get(k); let s = (p.extract || '').replace(/\s+/g, ' ').trim(); if (s.length > 420) s = s.slice(0, 420).replace(/[^.!?]*$/, '').trim() || s.slice(0, 400) + ' …'; if (s) (m.get(k) || []).forEach(n => { out[n].t = s; }); });
    await save(); await sleep(3000);
  }
}
console.log('Fertig, mit Text:', Object.values(out).filter(o => o.t).length);
