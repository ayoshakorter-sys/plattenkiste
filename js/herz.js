// Lieblingstitel sind dasselbe wie „Gefällt mir“ bei Spotify, und wer in der Mediathek steht, dem folgt auch das Spotify-Konto.
// Beides läuft nach dem normalen Abgleich und in kleinen Schritten, denn Spotify zählt jede Nummer einzeln.
import { FAV_TRACKS } from './config.js';
import { api, may, paused } from './spotify.js';
import { lib, slimTrack, slimAlbum, herzAn, herzRein, inBib, playlistItems, favList, trackKey, pending, merken, dazuGefolgt, offeneFolg, artistIds, favArtistList } from './library.js';
import * as merk from './merk.js';
import { db, norm } from './util.js';

const RUHE = 9e5, TAG = 864e5, AUS = 'pk.folgen.aus';
const bekommen = i => { const t = i.track || i.item; return t?.uri && /^spotify:track:/.test(t.uri) ? { ...slimTrack(t), aid: t.artists?.[0]?.id, added: i.added_at || '', album: t.album ? { ...slimAlbum(t.album), tracks: null } : null } : null; };
let teil = {}; // halb Geladenes, falls Spotify mittendrin bremst
/** Was in Spotify ein Herz bekommen oder verloren hat. Gibt true zurück, wenn sich etwas geändert hat */
export async function holeHerzen(force) {
  if (!herzAn()) return false; const h = lib.herz; if (!force && h?.um && Date.now() - h.t < RUHE) return false;
  const o = { bg: force ? false : 'sync' }, von = Date.now(), first = await api('/me/tracks?limit=50', o), kopf = first.items.map(bekommen).filter(Boolean); let neu = null;
  const gleich = h && first.total === h.total && kopf.map(t => t.uri).join() === h.l.slice(0, kopf.length).map(t => t.uri).join();
  if (!gleich) {
    // Meist kam nur vorn etwas dazu. Geht die Rechnung nicht auf, wird alles gelesen
    const ids = new Set(kopf.map(t => t.uri)), tief = first.items.at(-1)?.added_at || '', rest = h ? h.l.filter(t => !ids.has(t.uri) && first.next && t.added <= tief) : [], ohne = h ? h.total - h.l.length : 0;
    if (h && (kopf.length + rest.length + ohne === first.total)) neu = [...kopf, ...rest];
    else {
      const sig = first.total + kopf.map(t => t.uri).join(); if (teil.sig !== sig) teil = { sig, l: kopf, off: first.items.length };
      while (teil.off < first.total) { const p = await api(`/me/tracks?limit=50&offset=${teil.off}`, o); if (!p.items?.length) break; teil.l.push(...p.items.map(bekommen).filter(Boolean)); teil.off += p.items.length; }
      neu = [...new Map(teil.l.map(t => [t.uri, t])).values()]; teil = {};
    }
  }
  lib.herz = { l: neu || h.l, total: first.total, t: von, um: h?.um }; lib.frisch.herz = von; await db.set('herz', lib.herz); await umziehen(o); await merken(); return !!neu || !h?.um;
}
/** Einmalig: die bisherigen Sterne bekommen auch bei Spotify ein Herz. Dass es geschehen ist, steht auf „⭐ Stand“, sonst käme auf dem nächsten Gerät zurück, was inzwischen weg soll */
async function umziehen(o) {
  if (lib.herz.um || !lib.lists.got) return; const p = favList(FAV_TRACKS);
  if (p && !merk.list('stand').has('herz')) {
    const da = new Set(lib.herz.l.map(t => trackKey(t.artists, t.name))), ab = new Set(pending('favt').filter(x => !x.v).map(x => x.id)), fehlt = (await playlistItems(p, o)).filter(t => { const k = trackKey(t.artists, t.name); return /^spotify:track:\w{22}$/.test(t.uri) && !ab.has(k) && !da.has(k) && da.add(k); });
    for (let i = 0; i < fehlt.length; i += 40) { const l = fehlt.slice(i, i + 40); await inBib(l.map(t => t.uri), true, o); await herzRein([...l].reverse()); }
    await merk.put('stand', 'herz', '1');
  }
  lib.herz.um = true; await db.set('herz', lib.herz);
}

// ---------- Künstlern folgen ----------
export const folgenAn = () => !localStorage.getItem(AUS);
export const setzeFolgen = on => on ? localStorage.removeItem(AUS) : localStorage.setItem(AUS, '1');
const minuten = t => Math.round(t / 6e4).toString(36), STUECK = 40, AMTAG = 200;
/** Wem noch nicht gefolgt wird: alle Hauptkünstler gespeicherter Alben und die Lieblingskünstler */
export function nochNicht() {
  const da = new Set(lib.followed.map(a => a.id)), offen = offeneFolg(), m = new Map(), marke = merk.list('stand').get('folgen') || '', ab = marke && marke !== lib.lauf.marke ? new Date(parseInt(marke, 36) * 6e4).toISOString() : '';
  // Hat schon ein anderes Gerät alle übernommen, geht es hier nur noch um neu dazugekommene Alben. So kommt niemand zurück, dem inzwischen entfolgt wurde
  const put = (x, added = '') => { if (!/^\w{22}$/.test(x?.id || '') || !x.name || /^(various|verschiedene)/i.test(norm(x.name)) || m.has(x.id) || offen.has(x.id) || (ab && added < ab) || artistIds(x.id).some(i => da.has(i) || lib.nicht[i])) return; m.set(x.id, { id: x.id, name: x.name }); };
  [...lib.albums].sort((a, b) => b.added.localeCompare(a.added)).forEach(a => put(a.artists[0], a.added)); favArtistList().forEach(a => put(a)); return [...m.values()];
}
let laeuft = false;
/** Höchstens 40 auf einmal, alle 20 Minuten, 200 am Tag. Gibt zurück, wie vielen gerade neu gefolgt wurde */
export async function folgeAllen(sofort) {
  const l = lib.lauf, heute = new Date().toDateString(); if (laeuft || !folgenAn() || !may('user-follow-modify') || !lib.followedAt || !lib.lists.got || Date.now() < (l.ab || 0) || paused()) return 0;
  if (l.tag !== heute) Object.assign(l, { tag: heute, n: 0 }); if (l.n >= AMTAG || (!sofort && Date.now() - (l.at || 0) < 12e5)) return 0; const alle = nochNicht(), jetzt = alle.slice(0, Math.min(STUECK, AMTAG - l.n)); if (!jetzt.length) return 0;
  laeuft = true;
  try {
    if (!merk.list('stand').has('folgen')) { l.marke = minuten(Date.now()); await merk.put('stand', 'folgen', l.marke); }
    l.at = Date.now(); await inBib(jetzt.map(a => 'spotify:artist:' + a.id), true, { bg: 'sync' }); l.n += jetzt.length; await dazuGefolgt(jetzt); return jetzt.length;
  } catch (e) { l.ab = Math.max(e.until || 0, Date.now() + (e.voll ? TAG / 4 : 36e5)); await merken(); if (e.auth) throw e; console.warn('Folgen: ' + e.message); return 0; }
  finally { laeuft = false; }
}
