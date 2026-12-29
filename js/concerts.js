// Konzerte in Berlin. Geladen wird immer das ganze Berliner Programm und erst auf dem Gerät mit den eigenen Künstlern verglichen,
// so erfährt keiner der Anbieter, wen man hört. Quellen: die Programme der Clubs und MusicBrainz (tools/build-gigs.mjs), auf Wunsch dazu Ticketmaster (eigener Schlüssel, bleibt auf dem Gerät).
import { lib, favArtistList } from './library.js';
import { bare } from './shard.js';
import { acts } from './acts.js';
import { db, sleep } from './util.js';

const LIVE = 'https://raw.githubusercontent.com/ayoshakorter-sys/plattenkiste/main/data/gigs.json', CITY = 'Berlin', KEY = 'pk.ticketmaster', DAY = 864e5;
export const gigs = { at: 0, list: [], busy: false, error: '' }; // Termin: { n: Name, x: Support, a: [Künstler], d: Tag, h: Uhrzeit, p: Ort, u: Link, s: Quelle, t: Anriss, tu: Link dazu, g: [Genres], c: 1 Clubnacht, f: 1 Festival, e: letzter Tag }
export const hasKey = () => !!localStorage.getItem(KEY);
export const loadGigs = async () => { const x = await db.get('gigs') || {}; Object.assign(gigs, x, { at: x.v === 3 ? x.at : 0, busy: false, error: '' }); };
const today = (plus = 0) => new Date(Date.now() + plus * DAY).toLocaleDateString('sv');
const json = async u => { const r = await fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Object.assign(new Error('Die Konzerttermine laden gerade nicht.'), { status: r.status }); return r.json(); };

/** Das Berliner Programm sammelt tools/build-gigs.mjs zweimal am Tag */
const program = () => json(LIVE).catch(() => json('data/gigs.json'));
async function ticketmaster(key) {
  const out = [], iso = d => new Date(Date.now() + d * DAY).toISOString().slice(0, 19) + 'Z';
  // Mehr als 1000 Termine gibt eine Anfrage nicht her, deshalb in Abschnitten
  for (const [a, b] of [[0, 45], [45, 100], [100, 180], [180, 400]]) for (let page = 0; page < 5; page++) {
    const r = await json('https://app.ticketmaster.com/discovery/v2/events.json?' + new URLSearchParams({ apikey: key, city: CITY, countryCode: 'DE', classificationName: 'music', startDateTime: iso(a), endDateTime: iso(b), size: 199, page, sort: 'date,asc', locale: '*' }));
    (r._embedded?.events || []).forEach(e => { if (!e.dates?.start?.localDate || /cancel/.test(e.dates.status?.code || '')) return; out.push({ n: e.name, a: (e._embedded?.attractions || []).map(x => x.name).filter(Boolean), d: e.dates.start.localDate, h: e.dates.start.timeTBA ? '' : (e.dates.start.localTime || '').slice(0, 5), p: e._embedded?.venues?.[0]?.name || '', u: e.url || '', s: 'tm' }); });
    await sleep(250); if (page + 1 >= (r.page?.totalPages || 0)) break;
  }
  return out;
}
/** Einmal am Tag das Programm holen. Fällt eine Quelle aus, bleibt ihr alter Stand. */
export async function pullGigs(onUpdate, force) {
  if (gigs.busy || (!force && Date.now() - gigs.at < 20 * 36e5)) return;
  gigs.busy = true; gigs.error = ''; const key = localStorage.getItem(KEY), keep = tm => gigs.list.filter(x => (x.s === 'tm') === tm);
  try {
    const [m, t] = await Promise.all([program().catch(e => { gigs.error = e.message; return keep(false); }), key ? ticketmaster(key).catch(e => { gigs.error = e.status === 401 ? 'Ticketmaster nimmt den Schlüssel nicht mehr an.' : e.message; return keep(true); }) : []]);
    const club = m.filter(x => x.s !== 'mb'), dup = g => { const k = acts(g); return club.some(x => x.d === g.d && acts(x).some(n => k.includes(n))); }; // das Haus selbst weiß es am besten
    gigs.list = [...t.filter(g => !dup(g)), ...m].sort((a, b) => (a.d + a.h).localeCompare(b.d + b.h)); gigs.at = gigs.error ? Date.now() - 17 * 36e5 : Date.now(); await db.set('gigs', { v: 3, at: gigs.at, list: gigs.list });
  } finally { gigs.busy = false; onUpdate(); }
}
export async function connect(key) {
  await json('https://app.ticketmaster.com/discovery/v2/events.json?' + new URLSearchParams({ apikey: key, city: CITY, size: 1 })).catch(e => { throw new Error(e.status === 401 ? 'Diesen Schlüssel kennt Ticketmaster nicht. Ein neuer braucht manchmal ein paar Minuten.' : 'Ticketmaster antwortet gerade nicht. Bitte gleich noch einmal versuchen.'); });
  localStorage.setItem(KEY, key);
}
export async function disconnect() { localStorage.removeItem(KEY); gigs.list = gigs.list.filter(x => x.s !== 'tm'); await db.set('gigs', { v: 3, at: gigs.at, list: gigs.list }); }

/** Eigene Künstler nach Name: Favoriten vor Gefolgten vor Mediathek */
function known() {
  const m = new Map(), put = (a, w) => { const k = bare(a?.name || ''); if (k && !/^various/.test(k) && !(m.get(k)?.w >= w)) m.set(k, { id: a.id, name: a.name, w }); };
  lib.albums.forEach(a => a.artists.slice(0, 2).forEach(x => put(x, 1))); lib.followed.forEach(a => put(a, 2)); favArtistList().forEach(a => put(a, 3)); return m;
}
const same = (a, b) => a.d === b.d && art(a) === art(b) && a.names.some(x => b.names.includes(x));
export const upcoming = () => gigs.list.filter(x => (x.e || x.d) >= today());
/** k Konzert, c Clubnacht, f Festival */
export const art = g => g.f ? 'f' : g.c ? 'c' : 'k';
/** Orte mit den meisten Terminen zuerst */
export const places = kind => { const c = new Map(); upcoming().forEach(g => g.p && (!kind || art(g) === kind) && c.set(g.p, (c.get(g.p) || 0) + 1)); return [...c].filter(x => x[1] > 1).sort((a, b) => a[0].localeCompare(b[0], 'de')); };
/** Termine eigener Künstler: { ...Termin, who: [{ id, name, w }] } */
export function mine() {
  const m = known(), out = [];
  for (const g of upcoming()) {
    const hits = acts(g).filter(k => m.has(k)), who = [...new Map(hits.filter(k => !hits.some(o => o !== k && ` ${o} `.includes(` ${k} `))).map(k => m.get(k)).map(x => [x.id + x.name, x])).values()]; if (!who.length) continue; // „Nick Cave“ zählt nicht extra, wenn schon „Nick Cave & The Bad Seeds“ passt
    const e = { ...g, who: who.sort((a, b) => b.w - a.w), names: who.map(x => x.name) }; if (!out.some(x => same(x, e))) out.push(e);
  }
  return out;
}
export const gigsOf = name => { const k = bare(name), l = upcoming().filter(g => acts(g).includes(k)); return l.filter((g, i) => l.findIndex(x => x.d === g.d && art(x) === art(g)) === i); };
