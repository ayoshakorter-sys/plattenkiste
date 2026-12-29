// Baut data/gigs.json: kommende Konzerte in Berlin von den Seiten der Clubs (tools/klubs.mjs), Clubnächte mit Line-up (tools/nacht.mjs, c: 1) und MusicBrainz (CC0).
// Aufruf: node tools/build-gigs.mjs (täglich genügt). Fällt eine Quelle aus, bleibt ihr letzter Stand.
import { readFile, writeFile } from 'node:fs/promises';
import { KLUBS, read, ort, lesbar } from './klubs.mjs';
import { FESTIVALS, readFestival } from './festivals.mjs';
import { acts } from '../js/acts.js';
import { addGenres } from './gig-genres.mjs';
import { NAECHTE, readNacht } from './nacht.mjs';
import { bare } from '../js/shard.js';
const FILE = new URL('../data/gigs.json', import.meta.url), UA = 'Plattenkiste/2.6 (private music library app)', sleep = ms => new Promise(r => setTimeout(r, ms)), day = plus => new Date(Date.now() + plus * 864e5).toISOString().slice(0, 10);
const old = JSON.parse(await readFile(FILE, 'utf8').catch(() => '[]'));
const got = new Map(), page = (u, optional) => got.get(u) || got.set(u, load(u, optional)).get(u); // Konzerte und Nächte desselben Hauses stehen oft auf einer Seite
async function load(u, optional) {
  let why; for (let i = 0; i < 3; i++) { if (i) await sleep(4000 * i); const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }).catch(e => ({ ok: false, status: e.message })); if (r.ok) return lesbar(new Uint8Array(await r.arrayBuffer()), r.headers.get('content-type') || ''); why = r.status; if ([401, 403, 404, 410].includes(why)) break; }
  if (optional) return ''; throw Error(why);
}
async function musicbrainz() {
  const out = [];
  for (let o = 0; o < 1000; o += 100) {
    let r; for (let i = 1; i < 12; i++) { r = await fetch('https://musicbrainz.org/ws/2/event?' + new URLSearchParams({ query: `begin:[${day(0)} TO ${day(400)}] AND area:Berlin`, fmt: 'json', limit: 100, offset: o }), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }).catch(() => null); if (r?.ok) break; await sleep(2000 * i); }
    if (!r?.ok) throw Error('antwortet nicht'); const j = await r.json();
    for (const e of j.events || []) { const rel = e.relations || [], d = e['life-span']?.begin, end = e['life-span']?.end; if (e.cancelled || d?.length !== 10) continue; out.push({ n: e.name, a: rel.filter(x => x.artist).map(x => x.artist.name), d, h: (e.time || '').slice(0, 5), p: rel.find(x => x.place)?.place.name || '', u: 'https://musicbrainz.org/event/' + e.id, s: 'mb', ...(e.type === 'Festival' && end > d ? { e: end, f: 1 } : {}) }); }
    if (o + 100 >= j.count) break; await sleep(1200);
  }
  return out;
}
const from = day(0), kept = s => old.filter(x => x.s === s && (x.e || x.d) >= from);
async function source(s, f) {
  const was = kept(s); if (KLUBS[s]?.selten && was.length && new Date().getUTCHours() > 11) { console.log(s.padEnd(16), was.length, 'vom Morgen'); return was; } try { const l = await f(); if (!l.length && was.length > 3) throw Error('nichts gefunden, Seite umgebaut?'); console.log(s.padEnd(16), l.length); return l; }
  catch (e) { console.log(s.padEnd(16), 'FEHLER:', e.message, '- behalte', was.length); return was; }
}
// Fehlt nur das Line-up (Seite umgebaut), bleibt das vom letzten Mal
const festival = async k => { const l = await readFestival(k, page); for (const g of l) if (!g.a.length) g.a = kept(k).find(x => x.d === g.d)?.a || []; return l; };
const lists = await Promise.all([...Object.keys(NAECHTE).map(k => source(k, () => readNacht(k, page, old))), ...Object.keys(KLUBS).map(k => source(k, () => read(k, page))), ...Object.keys(FESTIVALS).map(k => source(k, () => festival(k))), source('mb', musicbrainz)]);
// Derselbe Abend aus zwei Quellen: der erste (das Haus selbst) bleibt und übernimmt, was der zweite mehr weiß
const days = new Map(), sicher = new Set(), out = [], hall = s => ort(s).toLowerCase().replace(/[^a-zäöüß0-9]/g, ''), same = (a, b) => { const x = hall(a), y = hall(b); return x.startsWith(y) || y.startsWith(x); }, viele = s => s === 'mb' || KLUBS[s]?.sammel;
// Sammelstellen nennen denselben Abend oft anders („Dustown XVIII“ statt „Dustown Fest“): hat das Haus an dem Tag genau ein Konzert, ist es das
const only = (l, g) => { const h = viele(g.s) && g.p ? l.filter(x => !x.c && !viele(x.s) && x.s !== 'dib' && same(x.p, g.p)) : []; return h.length === 1 ? h[0] : null; };
const place = (x, g) => !x.p || !g.p || same(x.p, g.p) || g.s === 'dib', hour = x => +x.h.slice(0, 2) + (x.h < '08' ? 24 : 0);
// Konzert am Abend und Clubnacht danach bleiben zwei Einträge, auch wenn jemand auf beiden spielt. Dieselbe Nacht ist es bei gleicher Seite, gleichem Namen oder zwei gemeinsamen Namen
const dieselbe = (x, g, mine) => { const both = acts(x).filter(k => mine.includes(k)).length; return !x.c === !g.c ? place(x, g) && both > 0 : x.u === g.u || (place(x, g) && !(x.h && g.h && Math.abs(hour(x) - hour(g)) > 2) && (both > 1 || bare(x.n) === bare(g.n))); };
for (const g of lists.flat()) {
  if (g.p) g.p = ort(g.p);
  if (g.f) { if (g.s !== 'mb' || !out.some(x => x.f && x.d === g.d && hall(x.n) === hall(g.n))) out.push(g); continue; } // Festivals stehen für sich
  const l = days.get(g.d) || days.set(g.d, []).get(g.d), mine = acts(g), twin = l.find(x => x.s !== g.s && dieselbe(x, g, mine)) || only(l, g);
  if (KLUBS[g.s]?.sammel && !KLUBS[g.s].lose) sicher.add(twin || g);
  if (!twin) { l.push(g); out.push(g); continue; }
  if (g.a.length > twin.a.length && (!twin.a.length || g.c)) twin.a = g.a; if (g.c || twin.c) { twin.c = 1; delete twin.x; } else if (g.x) twin.x ||= g.x; if (g.t) Object.assign(twin, { t: g.t, tu: g.u }); twin.h ||= g.h; twin.p ||= g.p;
}
// Verlegt: steht derselbe Abend noch in einem zweiten Haus, gilt der Ort, den der Veranstalter nennt
const alt = new Set(); for (const l of days.values()) for (const g of l) if (sicher.has(g)) for (const x of l) if (!sicher.has(x) && !x.c === !g.c && x.p && g.p && !same(x.p, g.p) && acts(x)[0] === acts(g)[0] && !/fest/i.test(x.n)) alt.add(x);
for (const x of alt) out.splice(out.indexOf(x), 1); if (alt.size) console.log('verlegt:', [...alt].map(x => `${x.d} ${x.n} (${x.p})`).join(', '));
// Die Häuser nennen ein Festival oft noch einmal je Tag, ohne Namen („DESERTFEST“): dann genügt der Festival-Eintrag
const core = n => n.toLowerCase().replace(/[^a-zäöüß ]/g, '').replace(/\b(festival|berlin|open air)\b/g, '').replace(/ /g, ''), fests = out.filter(x => x.f), again = g => !g.f && !g.a.length && !g.x && core(g.n) && fests.some(f => g.d >= f.d && g.d <= f.e && (core(f.n) === core(g.n) || (core(g.n).length > 4 && core(f.n).includes(core(g.n)))));
for (let i = out.length; i--;) if (again(out[i])) out.splice(i, 1);
out.sort((a, b) => (a.d + a.h).localeCompare(b.d + b.h) || a.p.localeCompare(b.p)); if (!out.length) throw Error('gar nichts gefunden, die alte Datei bleibt');
await addGenres(out).catch(e => console.log('Genres:', e.message)); // ohne Genres ist die Liste trotzdem gut
await writeFile(FILE, JSON.stringify(out)); console.log('Konzerte:', out.filter(x => !x.c).length, 'Clubnächte:', out.filter(x => x.c).length, 'davon mit Line-up:', out.filter(x => x.c && x.a.length).length, 'an', new Set(out.map(x => x.p)).size, 'Orten');
