// Archiv von NTS: rund 90.000 Sendungen mit Titellisten, offen über die Schnittstelle von nts.live. Der Ton liegt bei SoundCloud.
import { sauber } from './sender.js';
import { who } from './shard.js';
const API = 'https://www.nts.live/api/v2', memo = new Map(), MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
async function hole(path, ttl = 6e5) {
  const c = memo.get(path); if (c && Date.now() - c.t < ttl) return c.p;
  const p = fetch(API + path, { signal: AbortSignal.timeout(15000) }).then(r => { if (r.status === 404) throw new Error('Das gibt es bei NTS nicht mehr.'); if (!r.ok) throw new Error('NTS antwortet gerade nicht. Bitte gleich noch einmal versuchen.'); return r.json(); }, () => { throw new Error('NTS ist gerade nicht erreichbar.'); });
  memo.set(path, { t: Date.now(), p }); p.catch(() => memo.delete(path)); if (memo.size > 200) memo.delete(memo.keys().next().value); return p;
}
export const GENRES = [['', 'Alle'], ['electronicadowntempo', 'Electronica'], ['housetechno', 'House und Techno'], ['ambientnewage', 'Ambient'], ['jazz', 'Jazz'], ['soulrhythm', 'Soul und Funk'], ['discoboogie', 'Disco und Boogie'], ['hiphoprandb', 'Hip-Hop und R&B'], ['ukdance', 'UK Dance'], ['newclub', 'New Club'], ['africanmiddleeast', 'Afrika und Nahost'], ['latinbrazil', 'Latin und Brasilien'], ['caribbean', 'Karibik'], ['asia', 'Asien'], ['postpunkwave', 'Post-Punk und Wave'], ['altrockpunk', 'Indie und Punk'], ['rock', 'Rock'], ['metal', 'Metal'], ['avantgarde', 'Avantgarde'], ['classicalopera', 'Klassik']];
const tag = s => { const m = /^(\d{1,2}) (\w{3})\w* (\d{4})$/.exec(s || ''); return m ? `${m[3]}-${String(MON.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` : (s || '').slice(0, 10); };
const ton = l => (l || []).find(a => a.source === 'soundcloud' && /^https:\/\/soundcloud\.com\//.test(a.url))?.url.split('?')[0] || '';
const pfad = s => /\/shows\/([\w-]+)(?:\/episodes\/([\w-]+))?/.exec(s || '') || [];
const ausSuche = x => { const [, a, e] = pfad(x.article?.path); return { a, e, n: sauber(x.title), d: tag(x.local_date), o: x.location || '', g: (x.genres || []).map(g => g.name), b: x.image?.medium_large || x.image?.medium || '', klein: x.image?.small || '', u: ton(x.audio_sources) }; };
const ausFolge = x => ({ a: x.show_alias, e: x.episode_alias, n: sauber(x.name), d: (x.broadcast || '').slice(0, 10), o: x.location_long || '', g: (x.genres || []).map(g => g.value), b: x.media?.picture_medium_large || x.media?.picture_medium || '', klein: x.media?.picture_small || '', u: ton(x.audio_sources), x: sauber(x.description) });
const zahl = d => d.metadata?.resultset?.count || 0, gut = l => l.filter(x => x.a);
/** Neueste Folgen, auch je Genre */
export const neu = async (genre = '', off = 0) => { const d = await hole(`/search/episodes?offset=${off}&limit=24${genre ? '&genres[]=' + genre : ''}`); return { l: gut(d.results.map(ausSuche)), n: Math.min(5000, zahl(d)) }; };
export const tipps = async () => gut((await hole('/collections/nts-picks?limit=12', 36e5)).results.map(ausFolge));
const suche = (q, art, off, n) => hole(`/search?${new URLSearchParams({ q, version: 2, offset: off, limit: n })}&types[]=${art}`);
export const sendungen = async q => gut((await suche(q, 'show', 0, 12)).results.map(ausSuche));
export const folgenSuche = async (q, off = 0) => { const d = await suche(q, 'episode', off, 24); return { l: gut(d.results.map(ausSuche)), n: zahl(d) }; };
/** In welchen Sendungen lief das? Treffer aus den Titellisten */
export const gespielt = async (q, off = 0) => { const d = await suche(q, 'track', off, 40); return { l: d.results.map(x => { const [, a, e] = pfad(x.article?.path); return { a, e, s: sauber(x.article?.title), d: tag(x.local_date), title: sauber(x.title), artist: (x.artists || []).map(y => sauber(y.name)).join(', ') }; }).filter(x => x.a && x.e && x.title), n: zahl(d) }; };
/** Sendung mit ihren neuesten Folgen (zwölf stecken schon in der Antwort) */
export const sendung = async a => { const d = await hole('/shows/' + encodeURIComponent(a), 3 * 36e5), l = d.embeds?.episodes; return { a, n: sauber(d.name), x: sauber(d.description), b: d.media?.picture_medium_large || '', klein: d.media?.picture_small || '', o: d.location_long || '', g: (d.genres || []).map(g => g.value), wann: sauber(d.frequency).toLowerCase(), l: (l?.results || []).map(ausFolge), n2: l?.metadata?.resultset?.count || 0 }; };
export const folgen = async (a, off) => (await hole(`/shows/${encodeURIComponent(a)}/episodes?offset=${off}&limit=12`)).results.map(ausFolge);
const zahlOder = (...l) => l.find(x => Number.isFinite(x));
export const folge = async (a, e) => { const d = await hole(`/shows/${encodeURIComponent(a)}/episodes/${encodeURIComponent(e)}`, 36e5), f = ausFolge(d); f.t = (d.embeds?.tracklist?.results || []).filter(t => t.title).map(t => { const at = zahlOder(t.offset, t.offset_estimate); return { artist: sauber(t.artist), title: sauber(t.title), isrc: t.isrc_id || '', at: at ?? null, etwa: !Number.isFinite(t.offset) }; }); if (f.t.every(t => t.at !== null)) f.t.sort((x, y) => x.at - y.at); return f; };

// ---------- Sendungen von Künstlern ----------
// data/nts.json nennt alle Sendungen. Verglichen wird auf dem Gerät, die Namen eigener Künstler gehen dafür nirgendwohin.
const GAST = /\s+w\/\s*|\s+with\s+|\s+feat\.?\s+/i, TEIL = /\s*(?:,|&|\+|\/|\band\b|\bund\b|\bb2b\b|\bx\b|\bvs\.?\s)\s*/i, REST = /\s+(?:radio|show|and friends|& friends|and guests|& guests|takeover|residency|mix|live|dj set|special|guest mix)$/i, NUR = /^(guests?|friends|special guests?|live|dj|various|tba)$/i;
/** Wer eine Sendung macht, nach ihrem Namen: „Nightwind w/ Legowelt“ ist von Legowelt, „Moxie“ von Moxie */
export function macher(name, streng) { // streng: „Elements: Air“ meint nicht die Band Air
  const [vorn, ...gast] = String(name || '').replace(/\s*\((?:r|repeat|live|part \d+)\)/gi, '').split(GAST), echt = gast.filter(g => !NUR.test(g.trim())), roh = echt.length ? echt : streng ? [vorn] : vorn.split(/\s*[:|–—]\s+|\s+-\s+|\s+presents?:?\s+|\s+by\s+/i), s = new Set();
  for (let t of roh) { t = t.trim(); for (let i = 0; i < 2; i++) t = t.replace(REST, ''); for (const x of [t, ...t.split(TEIL)]) { const y = x.replace(REST, '').trim(); if (y.length > 1 && !NUR.test(y)) s.add(who(y)); } } return s;
}
let verz; const verzeichnis = () => verz ||= fetch('data/nts.json').then(r => { if (!r.ok) throw new Error('Das NTS-Verzeichnis lädt gerade nicht.'); return r.json(); }).then(({ l }) => { const m = new Map(); for (const [a, n, b] of l) { const x = { a, n, b: b ? 'https://media.ntslive.co.uk/resize/400x400/' + b : '', g: [] }; for (const k of macher(n)) m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; }).catch(e => { verz = null; throw e; });
/** Eigene Sendungen dieser Künstler: [{ a, n, b, von }], jede nur einmal */
export async function vonKuenstlern(namen) { const m = await verzeichnis(), out = new Map(); for (const n of namen) for (const x of m.get(who(n)) || []) if (!out.has(x.a)) out.set(x.a, { ...x, von: n }); return [...out.values()]; }
/** Einzelne Folgen, in denen jemand zu Gast war oder selbst auflegt */
export async function gastspiele(name, ohne = []) { const k = who(name), { l } = await folgenSuche(name); return l.filter(f => f.e && !ohne.includes(f.a) && macher(f.n.replace(/\s*[-–]?\s*\d{1,2}(st|nd|rd|th)?\s+\w+\s+\d{4}$/i, ''), k.length < 5).has(k)); }
