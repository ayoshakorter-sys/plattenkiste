// Baut data/land/*.json: spielbare Alben des Katalogs (data/k) nach Herkunftsland des Künstlers und Jahrzehnt. Aufruf: node tools/build-laender.mjs
// Herkunft: ListenBrainz (MusicBrainz, CC0), wo dort nur eine Stadt steht, Wikidata über die Spotify-Nummer (CC0). Beliebtheit: ListenBrainz.
import { readFile, writeFile, readdir, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
const UA = 'Plattenkiste/3.0 (private music library app)', K = new URL('../data/k/', import.meta.url), OUT = new URL('../data/land/', import.meta.url), MEMO = (process.env.MEMO || tmpdir()) + '/plattenkiste-laender.json', sleep = ms => new Promise(r => setTimeout(r, ms));
const JE = 90; // Alben je Land und Jahrzehnt
const memo = JSON.parse(await readFile(MEMO, 'utf8').catch(() => '{"area":{},"wd":{},"pop":{}}')); memo.leute ||= {}; memo.platten ||= {}; memo.titel ||= {}; const cut = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
const uuid = s => Buffer.from(s, 'base64url').toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
async function ask(u, body, h = {}) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(u, { headers: { 'User-Agent': UA, ...h, ...(body && { 'Content-Type': 'application/json' }) }, signal: AbortSignal.timeout(90000), ...(body && { method: 'POST', body: JSON.stringify(body) }) }).catch(() => null);
    if (r?.ok) { const j = await r.json().catch(() => null); if (j) { if (+r.headers.get('x-ratelimit-remaining') === 0) await sleep(1000 * (+r.headers.get('x-ratelimit-reset-in') || 1)); return j; } }
    await sleep(1000 * (+r?.headers.get('x-ratelimit-reset-in') || +r?.headers.get('retry-after') || 2 * (i + 1)));
  }
  return null;
}
async function run(name, parts, n, f) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { for (let p; (p = parts.shift());) { await f(p); if (++i % 50 === 0) { console.log(name, i, 'noch', parts.length); await writeFile(MEMO, JSON.stringify(memo)); } } })); await writeFile(MEMO, JSON.stringify(memo)); }
const A = {}; for (const f of (await readdir(K)).filter(x => x.endsWith('.json'))) Object.assign(A, JSON.parse(await readFile(new URL(f, K), 'utf8')));
const spielbar = a => (a[8] || []).filter(t => typeof t[2] === 'string' && t[2].length === 22), keys = Object.keys(A).filter(k => k !== 'various artists' && A[k][1].some(a => spielbar(a).length)); console.log('Künstler', keys.length);
const rg = new Map(keys.map(k => [uuid(A[k][1][0][3]), k]));
await run('Herkunft', cut([...rg].filter(([, k]) => memo.area[k] === undefined).map(x => x[0]), 50), 3, async c => { const r = await ask('https://api.listenbrainz.org/1/metadata/release_group/?' + new URLSearchParams({ release_group_mbids: c.join(), inc: 'artist' })); if (r) c.forEach(id => { memo.area[rg.get(id)] = r[id]?.artist?.artists?.[0]?.area || ''; }); });
// Ländernamen von MusicBrainz in Kürzel
const en = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' }), CODE = new Map(); for (let i = 0; i < 676; i++) { const c = String.fromCharCode(65 + (i / 26 | 0), 65 + i % 26), n = !/^(EU|EZ|UN|XA|XB|ZZ|QO|DD|SU|YU|CS|FX|TP|ZR|BU|UK|NT|YD|VD|AN|HV|DY|NH|RH|AC|CP|CQ|DG|EA|IC|TA)$/.test(c) && en.of(c); if (n) CODE.set(n.toLowerCase(), c); }
Object.entries({ england: 'GB', scotland: 'GB', wales: 'GB', 'northern ireland': 'GB', turkey: 'TR', 'türkiye': 'TR', "côte d'ivoire": 'CI', 'czech republic': 'CZ', 'democratic republic of the congo': 'CD', 'republic of the congo': 'CG', congo: 'CG', 'north macedonia': 'MK', macedonia: 'MK', 'trinidad and tobago': 'TT', 'bosnia and herzegovina': 'BA', 'antigua and barbuda': 'AG', 'são tomé and príncipe': 'ST', 'saint kitts and nevis': 'KN', 'russian federation': 'RU', 'hong kong': 'HK', macao: 'MO', palestine: 'PS', 'state of palestine': 'PS', myanmar: 'MM', eswatini: 'SZ', 'cabo verde': 'CV', 'east germany': 'DE', 'soviet union': 'RU', yugoslavia: 'RS', czechoslovakia: 'CZ', 'serbia and montenegro': 'RS', 'south korea': 'KR', 'republic of korea': 'KR', 'viet nam': 'VN', 'the netherlands': 'NL' }).forEach(([k, v]) => CODE.set(k, v));
Object.entries({ US: 'los angeles,new york,brooklyn,chicago,seattle,portland,atlanta,philadelphia,california,san francisco,austin,nashville,boston,detroit,dallas,san diego,minneapolis,new jersey,washington\, d.c.,miami,houston,new orleans,baltimore,oakland,orlando,salt lake city,denver,rochester,richmond,kansas city', GB: 'london,manchester,bristol,brighton,glasgow,leeds,edinburgh', CA: 'toronto,montréal,vancouver,québec', AU: 'melbourne,sydney,brisbane,perth', DE: 'berlin,hamburg,köln', FR: 'paris', SE: 'stockholm,gothenburg', JP: 'tokyo,osaka', ES: 'barcelona', RU: 'moscow', DK: 'copenhagen', GR: 'athens', NO: 'oslo', NL: 'amsterdam', FI: 'helsinki', IE: 'dublin' }).forEach(([k, v]) => v.split(/(?<!\\),/).forEach(x => CODE.has(x) || CODE.set(x.replace('\\,', ','), k)));
const code = k => CODE.get((memo.area[k] || '').toLowerCase()) || '', offen = keys.filter(k => !code(k) && A[k][2] && memo.wd[k] === undefined), bySp = new Map(offen.map(k => [A[k][2], k])); console.log('mit Land', keys.filter(code).length, 'bei Wikidata fragen', offen.length);
await run('Wikidata', cut([...bySp.keys()], 300), 2, async c => {
  const r = await ask('https://query.wikidata.org/sparql?' + new URLSearchParams({ format: 'json', query: `SELECT ?s (GROUP_CONCAT(DISTINCT ?o;separator="|") AS ?op) (GROUP_CONCAT(DISTINCT ?c;separator="|") AS ?cp) WHERE { VALUES ?s { ${c.map(x => `"${x}"`).join(' ')} } ?a wdt:P1902 ?s . OPTIONAL { ?a wdt:P495/wdt:P297 ?o } OPTIONAL { ?a wdt:P27/wdt:P297 ?c } } GROUP BY ?s` }));
  if (!r) return; const m = new Map(r.results.bindings.map(b => [b.s.value, (b.op?.value || b.cp?.value || '').split('|')[0]])); c.forEach(s => { memo.wd[bySp.get(s)] = m.get(s) || ''; });
});
const land = k => code(k) || memo.wd[k] || '';
const alle = keys.filter(land).flatMap(k => A[k][1].filter(a => +a[1].slice(0, 4) >= 1920 && spielbar(a).length).map(a => ({ k, a })));
await run('Hörer', cut(alle.map(x => x.a[3]).filter(id => memo.pop[id] === undefined), 500), 3, async c => { const r = await ask('https://api.listenbrainz.org/1/popularity/release-group', { release_group_mbids: c.map(uuid) }); if (r) { const m = new Map(r.map(x => [x.release_group_mbid, x.total_user_count || 0])); c.forEach(id => { memo.pop[id] = m.get(uuid(id)) || 0; }); } });
const T = {}, dazu = x => { const d = Math.max(1950, Math.floor(+x.a[1].slice(0, 4) / 10) * 10); ((T[x.l || land(x.k)] ||= {})[d] ||= []).push(x); }; alle.forEach(dazu);
// Der Katalog kennt vor allem, was im Westen viel gehört wird. Für alle anderen Länder: Musiker laut Wikidata, davon die meistgehörten, mit ihren Alben
const GROSS = new Set(['US', 'GB', 'DE', 'CA', 'AU', 'FR', 'SE', 'JP', 'KR', 'IT', 'NL', 'NO', 'FI']), LISTEN = 'https://api.listenbrainz.org/1/', ENDE = Date.now() + 60000 * +(process.env.MINUTEN ?? 40), codes = [...new Set(CODE.values())].filter(c => !GROSS.has(c));
await run('Musiker', codes.filter(c => !memo.leute[c]), 2, async c => {
  const m = new Map(); for (const w of ['wdt:P495', 'wdt:P27']) { const r = await ask('https://query.wikidata.org/sparql?' + new URLSearchParams({ format: 'json', query: `SELECT DISTINCT ?m ?s WHERE { ?c wdt:P297 "${c}" . ?a ${w} ?c ; wdt:P434 ?m ; wdt:P1902 ?s . } LIMIT 4000` })); if (!r) return; r.results.bindings.forEach(b => m.set(b.m.value, b.s.value)); }
  const pop = new Map(); for (const p of cut([...m.keys()], 500)) { const r = await ask(LISTEN + 'popularity/artist', { artist_mbids: p }); r?.forEach(x => pop.set(x.artist_mbid, x.total_user_count || 0)); }
  memo.leute[c] = [...m].map(([id, s]) => [id, s, pop.get(id) || 0]).filter(x => x[2]).sort((a, b) => b[2] - a[2]).slice(0, 70);
});
// Reihum je Land, damit bei Zeitmangel jedes Land etwas abbekommt
const frag = []; for (let i = 0; i < 70; i++) for (const c of codes) { const x = memo.leute[c]?.[i]; if (x && !memo.platten[x[0]]) frag.push(x[0]); } console.log('Künstler nachschlagen', frag.length);
await run('Platten', frag, 3, async id => { if (Date.now() > ENDE) return; const r = await ask(LISTEN + 'popularity/top-release-groups-for-artist/' + id); if (r) memo.platten[id] = r.filter(x => x.release_group?.type !== 'Single').slice(0, 12).map(x => x.release_group_mbid); });
const kurz = id => Buffer.from(id.replace(/-/g, ''), 'hex').toString('base64url'), schon = new Set(alle.map(x => x.a[3])), wer = new Map(); for (const c of codes) for (const [id, s] of memo.leute[c] || []) for (const rg of memo.platten[id] || []) if (!schon.has(kurz(rg)) && !wer.has(rg)) wer.set(rg, { c, id, s });
await run('Titel', cut([...wer.keys()].filter(x => memo.titel[x] === undefined), 50), 3, async c => {
  const r = await ask(LISTEN + 'metadata/release_group/?' + new URLSearchParams({ release_group_mbids: c.join(), inc: 'artist release recording tag' })); if (!r) return; const rec = new Map();
  c.forEach(id => { const v = r[id], tr = (v?.recording?.mediums || []).flatMap(m => m.tracks).filter(t => (t.length || 1e6) > 80000), i = tr.length; rec.set(id, { v, tr: i > 5 ? [tr[0], tr[1], tr[2], tr[i >> 1], tr[(i >> 1) + 1]] : tr }); });
  const l = [...new Set([...rec.values()].flatMap(x => x.tr.map(t => t.recording_mbid)))], sp = new Map(); for (const p of cut(l, 500)) (await ask('https://labs.api.listenbrainz.org/spotify-id-from-mbid/json', p.map(recording_mbid => ({ recording_mbid }))) || []).forEach(x => x.spotify_track_ids?.[0] && sp.set(x.recording_mbid, x.spotify_track_ids[0]));
  rec.forEach(({ v, tr }, id) => { const g = v?.release_group, t = tr.filter(x => sp.has(x.recording_mbid)).slice(0, 3).map(x => [sp.get(x.recording_mbid), x.name]), d = g?.date || v?.release?.date || ''; memo.titel[id] = t.length && d ? [g?.name || v.release?.name, d, v.artist?.name || '', t, (v.tag?.release_group || []).concat(v.tag?.artist || []).sort((a, b) => b.count - a.count).map(x => x.tag).filter(x => x.length < 24).slice(0, 2)] : 0; });
});
for (const [rg, { c, id, s }] of wer) { const t = memo.titel[rg]; if (t && +t[1].slice(0, 4) >= 1920) dazu({ l: c, k: id, sp: s, name: t[2], fertig: t[3], a: [t[0], t[1], 'album', kurz(rg), 0, t[4], 0] }); }
{ const l = Object.values(T).flatMap(x => Object.values(x).flat()).filter(x => x.fertig).map(x => x.a[3]).filter(id => memo.pop[id] === undefined); await run('Hörer dazu', cut(l, 500), 3, async c => { const r = await ask(LISTEN + 'popularity/release-group', { release_group_mbids: c.map(uuid) }); if (r) { const m = new Map(r.map(x => [x.release_group_mbid, x.total_user_count || 0])); c.forEach(id => { memo.pop[id] = m.get(uuid(id)) || 0; }); } }); }
await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true }); const index = {}; let size = 0, n = 0;
for (const [l, ds] of Object.entries(T)) {
  const f = {}; for (const [d, xs] of Object.entries(ds)) {
    const je = new Map(), top = xs.sort((p, q) => (memo.pop[q.a[3]] || 0) - (memo.pop[p.a[3]] || 0)).filter(x => { const c = je.get(x.k) || 0; je.set(x.k, c + 1); return c < 4; }).slice(0, JE);
    // [Titel, Künstler, Jahr, MusicBrainz-Nummer, Spotify-Künstler, Genres, [Spotify-Titel, Name] höchstens drei]
    f[d] = top.map(({ k, a, sp, name, fertig }) => { if (fertig) return [a[0], name, +a[1].slice(0, 4), a[3], sp || 0, a[5], fertig]; const t = spielbar(a).filter(x => x[1] > 80 && !x[3]), p = t.length ? t : spielbar(a), i = p.length > 3 ? [0, Math.floor(p.length / 2), 1] : p.map((_, j) => j); return [a[0], a[6] || A[k][0], +a[1].slice(0, 4), a[3], A[k][2] || 0, a[5].slice(0, 2), i.map(j => [p[j][2], p[j][0]])]; }); n += f[d].length;
  }
  if (Object.values(f).flat().length < 3) continue; index[l] = Object.fromEntries(Object.entries(f).map(([d, x]) => [d, x.length])); const t = JSON.stringify(f); size += t.length; await writeFile(new URL(l + '.json', OUT), t);
}
await writeFile(new URL('index.json', OUT), JSON.stringify(index)); const un = {}; keys.filter(k => !land(k)).forEach(k => { const a = memo.area[k] || '(leer)'; un[a] = (un[a] || 0) + 1; });
console.log('Länder', Object.keys(index).length, 'Alben', n, Math.round(size / 1e3), 'KB; ohne Land', Object.entries(un).sort((a, b) => b[1] - a[1]).slice(0, 60).map(x => x.join(' ')).join(', '));
