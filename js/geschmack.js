// Konzerte, die zum Geschmack passen, ohne dass man den Künstler schon kennt. Verglichen wird nur auf dem Gerät:
// ähnliche Künstler zu den eigenen (ListenBrainz) und die eigenen Genres gegen das Berliner Programm, kleine Läden zuerst.
import { shelf } from './library.js';
import { genres, artistMbid, canon } from './genres.js';
import { grobOfTags } from './grob.js';
import { gigs, upcoming, mine, art } from './concerts.js';
import { acts, headliner, bill } from './acts.js';
import { artistEntry } from './catalog.js';
import { artistOf } from './apple.js';
import { home, ranked, daily, day } from './home.js';
import { near } from './radio.js';
import { bare } from './shard.js';
import { db, sleep } from './util.js';

const DAY = 864e5, MAX = 36, FRISCH = 21 * DAY;
const GROSS = /uber arena|uber eats|velodrom|schmeling|waldbühne|olympiastadion|tempodrom|columbiahalle|admiralspalast|zitadelle|parkbühne|theater des westens|philharmonie|konzerthaus|oper\b|gärten der welt/i;
const MITTEL = /huxleys|columbia theater|astra|festsaal|kesselhaus|metropol|heimathafen|so36|hole ?44|sendesaal|tipi/i;
// Was in kleinen Häusern meistens läuft, für Abende ohne bekanntes Genre. Gezeigt wird so ein Abend erst, wenn auch die Musik gefunden ist
const HAUS = [[/a-trane|b-flat|zig zag|donau ?115|schlot|badenscher|quasimodo|orania/i, ['jazz']], [/kühlspot|exploratorium|morphine|hošek|petersburg art|errant|synthesizer|radialsystem/i, ['experimental', 'jazz']], [/silent green|berghain|volksbühne|roter salon/i, ['experimental', 'electronic', 'indie']], [/schokoladen|monarch|8mm|madame claude|badehaus|privatclub|neue zukunft|mikropol|lark|urban spree|cassiopeia|lido|bi nuu|prachtwerk|paloma/i, ['indie']], [/wild at heart|supamolly|köpi/i, ['punk']]];
const BREIT = /^(rock|pop|electronic|dance|alternative|indie|hip hop|metal|alternative rock|pop rock|dance-pop|soft rock|hard rock)$/, KEINER = /\b(?:tribute|coverband|karaoke|quiz|jam ?session|open (?:mic|stage)|lesung|comedy|session|party|cabaret|musical|fest|hommage|celebrating|show)\b/i;

export const tipps = { day: '', at: 0, list: [], busy: false }; // [{ k: Termin, n: Künstler, wie: eigener Künstler { id, name } | null, img, aid, ap, g }]
let kin = {}, bilder = {}, tried = 0;
export const loadTipps = async () => { const x = await db.get('geschmack') || {}; kin = x.kin || {}; bilder = x.bilder || {}; Object.assign(tipps, { day: x.day || '', at: x.at || 0, list: x.list || [] }); };
const save = () => db.set('geschmack', { kin, bilder, day: tipps.day, at: tipps.at, list: tipps.list }).catch(() => {});
const key = g => g.d + '|' + g.n;

/** Zu den meistgehörten Künstlern ähnliche holen, jeden Tag ein paar mehr. Gibt zurück, wie viele dazukamen */
async function learn() {
  const top = ranked().slice(0, 60), ids = new Set(top.map(a => a.id)); let leer = 0, neu = 0; Object.keys(kin).forEach(k => ids.has(k) || delete kin[k]);
  for (const a of top.filter(a => !(kin[a.id]?.t > Date.now() - FRISCH)).slice(0, 15)) {
    while (home.busy) await sleep(1500); // die Albumvorschläge fragen dieselben Quellen und gehen vor
    const id = await artistMbid(a, true).catch(() => ''); if (!id) { if (++leer > 4) break; continue; } leer = 0;
    const l = await near(id).catch(() => []); if (l.length) neu++; kin[a.id] = { t: Date.now() - (l.length ? 0 : FRISCH - 3 * DAY), l: l.slice(0, 60).map(x => bare(x.name)) }; // ohne Ergebnis in drei Tagen wieder
    await sleep(700);
  }
  return neu;
}
/** Wer meinen Künstlern ähnelt: Map Name → { id, name, w } */
function likes() {
  const top = ranked().slice(0, 60);
  const m = new Map(); top.forEach((a, i) => kin[a.id]?.l.forEach((k, j) => { const w = 1 - j / 120 - i / 150, e = m.get(k); if (!e) m.set(k, { id: a.id, name: a.name, w }); else { if (w > e.w) Object.assign(e, { id: a.id, name: a.name }); e.w = Math.max(w, e.w) + 0.15; } })); // von mehreren Seiten ähnlich zählt mehr
  return m;
}
/** Wie sehr ein Genre zur Mediathek passt, 0 bis 1. Allerweltsgenres zählen halb */
export function profile(albums) {
  const n = new Map(); albums.forEach(a => genres.subs(a).forEach(s => { const k = canon(s); n.set(k, (n.get(k) || 0) + 1); })); const top = [...n.values()].sort((a, b) => b - a), full = Math.max(3, top[4] || 0), gr = new Map();
  albums.forEach(a => grobOfTags(genres.subs(a)).forEach(g => gr.set(g, (gr.get(g) || 0) + 1))); const most = Math.max(1, ...gr.values());
  return tags => { if (!tags?.length) return 0; const l = tags.map(t => Math.min(1, (n.get(canon(t)) || 0) / full) * (BREIT.test(t) ? 0.5 : 1)).sort((a, b) => b - a), g = Math.max(0, ...[...grobOfTags(tags)].map(x => (gr.get(x) || 0) / most)); return 0.6 * l[0] + 0.15 * (l[1] || 0) + 0.25 * g; };
}
export const size = p => GROSS.test(p) ? 2 : MITTEL.test(p) ? 1 : 0;
/** Alle passenden Abende, die besten zuerst. like: Map aus likes(), fit: aus profile() */
export function rate(list, like, fit, skip = new Set()) {
  const end = new Date(Date.now() + 100 * DAY).toLocaleDateString('sv'), out = [];
  for (const g of list) {
    if (!g.p || g.d > end || art(g) === 'f' || skip.has(key(g)) || KEINER.test(g.n)) continue;
    const names = g.c ? g.a : bill(g), known = acts(g).filter(k => like.has(k)).sort((a, b) => like.get(b).w - like.get(a).w)[0], n = known && names.find(x => bare(x) === known) || (known ? '' : names[0] || (g.c ? '' : headliner(g))); if (!n || KEINER.test(n)) continue;
    const e = known && like.get(known), tags = g.g?.length ? g.g : [], haus = !tags.length && !g.c && HAUS.find(h => h[0].test(g.p))?.[1], f = tags.length ? fit(tags) : haus ? 0.55 * fit(haus) : 0;
    if (!e && f < (tags.length ? 0.45 : 0.2)) continue;
    const soon = Math.max(0, 1 - (new Date(g.d) - Date.now()) / DAY / 100), klein = size(g.p);
    out.push({ g, n, wie: e ? { id: e.id, name: e.name } : null, blind: !tags.length, w: (e ? 0.7 + 0.5 * Math.min(1.3, e.w) : 0) + 0.8 * f + [0.45, 0.2, -0.8][klein] + 0.45 * soon });
  }
  const mix = new Map(daily(out.map(x => key(x.g)), out.length, 'live').map((k, i) => [k, i / out.length])); // jeden Tag etwas anders
  return out.sort((a, b) => (b.w + 0.2 * mix.get(key(b.g))) - (a.w + 0.2 * mix.get(key(a.g))));
}
/** Bunt gemischt: höchstens zwei je Laden unter den ersten zwölf, jeder Künstler einmal, höchstens jeder vierte Abend im Club */
export function mixed(l) {
  const seen = new Set(), erst = [], rest = [], ort = new Map(); let club = 0;
  for (const x of l) { const k = bare(x.n); if (seen.has(k)) continue; seen.add(k); const o = ort.get(x.g.p) || 0; if (o < 2 && (!x.g.c || club < (erst.length + 4) / 4) && erst.length < 40) { erst.push(x); ort.set(x.g.p, o + 1); if (x.g.c) club++; } else rest.push(x); }
  return [...erst, ...rest];
}
let zuletzt = 0; // Apple verträgt rund zwanzig Anfragen in der Minute
/** Bild und Musik zu einem Namen. null: nichts Sicheres gefunden */
async function music(x) {
  const k = bare(x.n), old = bilder[k]; if (old?.t > Date.now() - 30 * DAY) return old.img ? old : null;
  const want = grobOfTags(x.g.g || []), e = await artistEntry(x.n).catch(() => null), c = e?.albums.find(a => a.img); let r = null;
  if (c && (!x.blind || x.wie)) r = { n: e.name, img: c.big || c.img, aid: e.aid, ap: '', g: [] };
  else {
    const w = zuletzt + 3100 - Date.now(); if (w > 0) await sleep(w); zuletzt = Date.now();
    let a; try { a = await artistOf(x.n, []); } catch { return undefined; }
    const y = [...a.l].sort((p, q) => (q.trackCount > 3) - (p.trackCount > 3) || (q.releaseDate || '').localeCompare(p.releaseDate || ''))[0], g = y?.primaryGenreName && y.primaryGenreName !== 'Music' ? [y.primaryGenreName.toLowerCase()] : [];
    // Namensvettern: entweder ist der Name eindeutig, oder das Genre passt zu dem, was wir vom Abend wissen
    if (y && (a.sure || [...grobOfTags(g)].some(t => want.has(t)))) r = { n: y.artistName, img: (y.artworkUrl100 || '').replace('100x100', '600x600'), aid: '', ap: 'ap' + y.collectionId, g };
  }
  bilder[k] = { t: Date.now(), ...(r || { img: '' }) }; return r?.img ? r : null;
}
async function choose(onUpdate) {
  const fit = profile(shelf()), l = mixed(rate(upcoming(), likes(), fit, new Set(mine().map(key)))), out = []; let fehl = 0;
  for (const x of l.slice(0, 90)) {
    if (out.length >= MAX) break; const m = await music(x); if (m === undefined) { if (++fehl > 2) break; continue; } if (!m) continue;
    if (x.blind && !x.wie && fit(m.g) < 0.2) continue; // der Laden passt, die Musik aber nicht
    out.push({ k: key(x.g), n: m.n && bare(m.n) === bare(x.n) ? m.n : x.n, wie: x.wie, img: m.img, aid: m.aid, ap: m.ap, g: m.g });
    if (out.length === 5 || out.length === 14) { if (out.length > tipps.list.length) tipps.list = [...out]; onUpdate(); }
  }
  if (!out.length) return; Object.assign(tipps, { list: out, day: fehl > 2 ? '' : day(), at: Date.now() });
  Object.entries(bilder).sort((a, b) => b[1].t - a[1].t).slice(400).forEach(([k]) => delete bilder[k]); await save();
}
/** Vorschläge des Tages, höchstens einmal am Tag neu. Erst mit dem, was schon bekannt ist, dann wird für morgen dazugelernt */
export async function pullTipps(onUpdate) {
  if (tipps.busy || tipps.day === day() || Date.now() - tried < (tipps.list.length ? 20 : 2) * 60000 || !gigs.list.length || shelf().length < 3) return;
  tipps.busy = true; tried = Date.now();
  try { const first = Object.keys(kin).length < 5; await choose(onUpdate); onUpdate(); const neu = await learn(); if ((first && neu) || tipps.list.length < 5) await choose(onUpdate); else await save(); } finally { tipps.busy = false; onUpdate(); }
}
/** Was gerade gilt: vorbei, abgesagt oder inzwischen selbst gesammelt fällt weg. [{ ...Vorschlag, gig }] */
export function current() {
  const own = new Set(mine().map(key)), by = new Map(upcoming().map(g => [key(g), g])); return tipps.list.filter(x => by.has(x.k) && !own.has(x.k)).map(x => ({ ...x, gig: by.get(x.k) }));
}
