// Archiv von NTS: rund 90.000 Sendungen mit Titellisten, offen über die Schnittstelle von nts.live. Der Ton liegt bei SoundCloud.
import { sauber } from './sender.js';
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
