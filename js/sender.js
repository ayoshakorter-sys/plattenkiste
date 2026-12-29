// Radiosender: eigene Liste (data/sender.json), gemerkte Sender, weltweite Suche (radio-browser.info) und was dort gerade läuft.
// Liste und Wege zum laufenden Titel stammen aus „Worldwide Radios“. Gefragt wird immer direkt der Sender, es gibt keinen Server dazwischen.
import * as merk from './merk.js';
import { songs } from './apple.js';
import { bare } from './shard.js';
import { db, norm } from './util.js';

const K = 'sender', https = u => typeof u === 'string' && /^https:\/\//.test(u) ? u : '';
let list = [], by = new Map(), got; export const platz = { st: {}, sh: {}, zuletzt: [] }; // Abzug auf dem Gerät: weltweit gefundene Sender, gemerkte Sendungen, zuletzt Gehörtes
export const sichern = () => db.set('funk', platz);
export const laden = () => got ||= Promise.all([fetch('data/sender.json').then(r => { if (!r.ok) throw new Error('Die Senderliste lädt gerade nicht.'); return r.json(); }), db.get('funk').catch(() => null)]).then(([l, p]) => { Object.assign(platz, p); list = l; by = new Map(l.map(s => [s.i, s])); }).catch(e => { got = null; throw e; });
export const alle = () => list;
export const sender = id => by.get(id) || platz.st[id] || null;

// ---------- Merken: Sender mit ihrer Kennung, Sendungen als s_<Kürzel>, weltweit gefundene als rb_<Nummer> ----------
export const gemerkt = id => merk.list(K).has(id);
export const merke = (id, on) => merk.put(K, id, on ? '' : null);
const ids = () => [...merk.list(K).keys()];
export const meineSender = () => ids().filter(i => !i.startsWith('s_')).map(i => sender(i)).filter(Boolean).sort((a, b) => a.n.localeCompare(b.n, 'de'));
export const meineSendungen = () => ids().filter(i => i.startsWith('s_')).map(i => i.slice(2));

// ---------- Weltweite Suche ----------
const HOSTS = ['de1', 'de2', 'fi1', 'at1']; let host = 0;
async function browser(path) {
  for (let i = 0; i < HOSTS.length; i++) try { const r = await fetch(`https://${HOSTS[(host + i) % HOSTS.length]}.api.radio-browser.info/json/${path}`, { signal: AbortSignal.timeout(9000) }); if (!r.ok) continue; host = (host + i) % HOSTS.length; return await r.json(); } catch { /* nächster Server */ }
  throw new Error('Das weltweite Verzeichnis antwortet gerade nicht.');
}
const ausRb = x => ({ i: 'rb_' + x.stationuuid, n: String(x.name || '').replace(/\s+/g, ' ').trim().slice(0, 80), o: String(x.state || '').slice(0, 40), l: x.countrycode || '', u: https(x.url_resolved) || https(x.url), b: https(x.favicon), h: x.hls ? 1 : 0, m: ['i'] });
/** Nur Sender mit sicherer Adresse: alles andere spielt der Browser nicht */
export async function weltweit(q) {
  const l = (await browser('stations/search?' + new URLSearchParams({ name: q, limit: 60, hidebroken: 'true', order: 'clickcount', reverse: 'true' }))).map(ausRb).filter(s => s.u && s.n), seen = new Set(list.map(s => s.u)), names = new Set();
  return l.filter(s => { const k = norm(s.n) + s.l; if (seen.has(s.u) || names.has(k)) return false; seen.add(s.u); names.add(k); return true; }).slice(0, 30);
}
export const behalte = s => { if (s.i.startsWith('rb_') && !platz.st[s.i]) { platz.st[s.i] = s; return sichern(); } };
/** Auf einem anderen Gerät gemerkt: hier fehlen noch Name und Adresse */
const weg = new Set(); // schon gefragt: gibt es ihn dort nicht mehr, nicht bei jedem Zeichnen wieder fragen
export async function fehlende() {
  const l = ids().filter(i => i.startsWith('rb_') && !sender(i) && !weg.has(i)).slice(0, 40); if (!l.length) return false; l.forEach(i => weg.add(i));
  (await browser('stations/byuuid?uuids=' + l.map(i => i.slice(3)).join()).catch(e => { l.forEach(i => weg.delete(i)); throw e; })).map(ausRb).filter(s => s.u).forEach(s => { platz.st[s.i] = s; }); await sichern(); return l.some(sender);
}

// ---------- Was läuft gerade? ----------
const entity = s => String(s ?? '').replace(/&(amp|quot|lt|gt|apos|nbsp|#39|#x27);/g, (_, k) => ({ amp: '&', quot: '"', lt: '<', gt: '>', nbsp: ' ' }[k] || "'"));
export const sauber = s => entity(s).replace(/\s+/g, ' ').trim();
const LEER = /^[-–\s]*$|^(airtime|azuracast)\b|azuracast|^radio-?offline|\boff ?(air|line)\b|^(unknown|untitled|n\/a|live|stream|no title)$|^unknown - unknown$|^\d+$/i, SENDUNG = /\bw\/|\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b|\b20\d{6}\b|\.(mp3|wav|m4a|flac)\b|\bepisode\b|\bep\.? ?\d|\(R\)|#\d+|\[archive\]|\bw\/ /i;
/** Aus „Künstler - Titel“ wird ein Titel, aus allem anderen nur ein Text. Viele kleine Sender schicken bloß den Namen der Sendung. */
export function teile(s, name = '') {
  let t = sauber(s); if (/%[0-9a-f]{2}/i.test(t)) try { t = decodeURIComponent(t); } catch { /* bleibt so */ }
  t = t.replace(/^[-–]\s+/, ''); if (LEER.test(t)) return null;
  const file = /\.(mp3|wav|m4a|flac)$/i.test(t); t = t.replace(/\.(mp3|wav|m4a|flac)$/i, ''); if (file && !t.includes(' ')) t = t.replace(/_/g, ' ');
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(t), me = bare(name); if (!m) return { text: t };
  const a = bare(m[1]); if (me && a && (a === me || me.startsWith(a + ' ') || a.startsWith(me))) return LEER.test(m[2]) ? null : { text: m[2] };
  return SENDUNG.test(t) || file ? { text: t } : { text: t, artist: m[1].trim(), title: m[2].trim() };
}
const json = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(9000) }); if (!r.ok) throw new Error(r.status); return r.json(); };
const uhr = s => Date.parse(String(s).includes('T') ? s : String(s).replace(' ', 'T') + 'Z');
/** Titel, die im Tonstrom selbst stecken: kurz mithören, bis einer vorbeikommt */
async function icy(u) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 10000);
  try {
    const r = await fetch(u, { headers: { 'Icy-MetaData': '1' }, signal: c.signal }), rd = r.body.getReader(); let s = '', n = 0;
    while (n < 400000) {
      const { done, value } = await rd.read(); if (done) break; n += value.length; let x = ''; for (let i = 0; i < value.length; i += 8192) x += String.fromCharCode(...value.subarray(i, i + 8192));
      s = (s + x).slice(-90000); const m = /StreamTitle='([\s\S]*?)';/.exec(s); if (!m) continue;
      const b = Uint8Array.from(m[1], k => k.charCodeAt(0)); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
    }
    return '';
  } finally { clearTimeout(t); c.abort(); }
}
/** Jeder Weg antwortet gleich: { titel: {text, artist, title}, sendung, bild, dann: [{t, n}], vorher: [{t, text, …}], url } */
const WEGE = {
  async nts(ch) {
    const c = (await json('https://www.nts.live/api/v2/live')).results.find(x => x.channel_name === ch), n = c?.now; if (!n) return {}; const d = n.embeds?.details, m = d?.links?.map(l => l.href).join(' ').match(/shows\/([\w-]+)\/episodes\/([\w-]+)/);
    return { sendung: sauber(n.broadcast_title), bild: https(d?.media?.picture_medium_large), url: m ? `#/folge/${m[1]}/${m[2]}` : '', dann: ['next', 'next2', 'next3', 'next4'].map(k => c[k]).filter(Boolean).map(x => ({ t: uhr(x.start_timestamp), n: sauber(x.broadcast_title) })) };
  },
  async kexp() { const l = (await json('https://api.kexp.org/v2/plays/?limit=12')).results.filter(p => p.play_type === 'trackplay' && p.song).map(p => ({ t: Date.parse(p.airdate), text: `${p.artist} - ${p.song}`, artist: p.artist, title: p.song, bild: https((p.image_uri || '').replace(/^http:/, 'https:')) })); return { titel: l[0] && Date.now() - l[0].t < 12e5 ? l[0] : null, bild: l[0]?.bild, vorher: l.slice(1) }; },
  async rf(id) { const n = Date.now() / 1000, l = Object.values((await json('https://api.radiofrance.fr/livemeta/pull/' + id)).steps || {}).filter(s => s.start <= n && s.end >= n).sort((a, b) => b.depth - a.depth), s = l.find(x => x.embedType === 'song'), show = l.find(x => x !== s && x.title); const a = s && (s.highlightedArtists?.[0] || s.authors || s.performers); return { titel: s && a ? { text: `${a} - ${s.title}`, artist: sauber(a), title: sauber(s.title) } : null, bild: https(s?.visual), sendung: sauber(show?.title) }; },
  async az(k) { const [h, s] = k.split('/'), d = await json(`https://${h}/api/nowplaying/${s}`), x = d.now_playing?.song || {}; return { titel: teile([x.artist, x.title].filter(Boolean).join(' - ')), bild: https(x.art), sendung: d.live?.is_live ? sauber(d.live.streamer_name) : '' }; },
  async at(k) {
    const d = await json(`https://${k}.airtime.pro/api/live-info-v2`), one = x => Array.isArray(x) ? x[0] : x, c = d.tracks?.current, s = one(d.shows?.current), m = c?.metadata, z = x => ({ t: uhr(x.starts), n: sauber(x.name) });
    return { sendung: sauber(s?.name), titel: c?.type === 'track' ? teile(m?.artist_name ? `${m.artist_name} - ${m.track_title}` : c.name) : null, dann: [d.shows?.next || []].flat().slice(0, 4).map(z) };
  },
  async rc(k) { const d = await json(`https://public.radio.co/stations/${k}/status`); return { titel: teile(d.current_track?.title), bild: https(d.current_track?.artwork_url_large), vorher: (d.history || []).map(h => ({ ...teile(h.title), t: 0 })).filter(h => h.text) }; },
  async ra(k) { const c = (await json(`https://api.radiocult.fm/api/station/${k}/schedule/live`)).result || {}, m = c.metadata; return { sendung: sauber(c.content?.title), titel: m?.title ? teile(m.artist ? `${m.artist} - ${m.title}` : m.title) : null, bild: https(m?.artwork?.['512x512']) }; },
  async ic(_, s) { const u = new URL(s.u), l = [(await json(u.origin + '/status-json.xsl')).icestats?.source || []].flat(), e = l.find(x => { try { return new URL(x.listenurl, u.origin).pathname === u.pathname; } catch { return false; } }); return { titel: e?.title ? teile(e.artist ? `${e.artist} - ${e.title}` : e.title, s.n) : null }; },
  async i(_, s) { return { titel: teile(await icy(s.u), s.n) }; },
};
const stumm = new Set(), memo = new Map(); // stumm: Wege, die hier nicht gehen (der Sender erlaubt es dem Browser nicht)
export const liest = s => (s.m || []).some(w => !stumm.has(s.i + w));
/** Was läuft? Höchstens alle 20 Sekunden wirklich gefragt. null: der Sender verrät es nicht */
export async function laeuft(s, alt = 20000) {
  const c = memo.get(s.i); if (c && Date.now() - c.t < alt) return c.p; const p = (async () => {
    let r = null;
    for (const w of s.m || []) {
      if (stumm.has(s.i + w)) continue; if (r?.titel || (r?.sendung && w === 'i')) break;
      const [k, x] = w.split(/:(.*)/s); try { const n = await WEGE[k](x, s); r = r ? { ...r, titel: n.titel || r.titel } : n; } catch (e) { if (k === 'i' && e.name === 'TypeError') stumm.add(s.i + w); }
    }
    if (r?.titel?.text && r.sendung && bare(r.titel.text) === bare(r.sendung)) r.titel = null; return r;
  })(); memo.set(s.i, { t: Date.now(), p }); if (memo.size > 300) memo.delete(memo.keys().next().value); return p;
}
export const zuletztGelesen = id => memo.get(id)?.p;

// ---------- Ist das wirklich ein Titel? ----------
const bekannt = new Map(), kern = s => bare(String(s).replace(/\s*[([].*$/, '').replace(/\s+(feat|ft)\.?\s.*$/i, ''));
/** Steht der Titel in Apples Katalog, dann kommen Cover und Album gleich mit. Sonst null: vermutlich nur der Name einer Sendung */
export async function erkenne(t) {
  if (!t?.artist) return null; const k = norm(t.text); if (bekannt.has(k)) return bekannt.get(k);
  const who = bare(t.artist.replace(/^(.*), the$/i, 'the $1')), l = await songs(`${t.artist} ${t.title.replace(/[([].*$/, '')}`.slice(0, 120), 8).catch(() => null); if (!l) return null;
  const x = l.find(y => { const a = bare(y.artistName), n = kern(y.trackName), w = kern(t.title); return n && w && (n === w || n.startsWith(w + ' ') || w.startsWith(n + ' ')) && (a.includes(who) || who.includes(a)); });
  const r = x ? { artist: x.artistName, title: x.trackName, album: x.collectionName || '', ms: x.trackTimeMillis || 0, img: (x.artworkUrl100 || '').replace('100x100', '600x600') } : null;
  bekannt.set(k, r); if (bekannt.size > 500) bekannt.delete(bekannt.keys().next().value); return r;
}
