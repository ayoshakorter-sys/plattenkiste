// Smarte Crates: eine leere private Playlist, deren Beschreibung die Regeln trägt. So sind sie auf allen Geräten gleich.
import { SMART_PREFIX } from './config.js';
import { lib, createList, updateList, deleteCrate, favAlbumIds, favArtistIds, ratings } from './library.js';
import { genres } from './genres.js';

const TAG = 'Plattenkiste-Regeln:';
const FIELDS = { genres: 'g', from: 'von', to: 'bis', kind: 'art', days: 'tage', fav: 'fav', stars: 'sterne' };
export const EMPTY = { genres: [], from: 0, to: 0, kind: '', days: 0, fav: '', stars: 0 };

export function encode(r) {
  const v = Object.entries(FIELDS).filter(([k]) => Array.isArray(r[k]) ? r[k].length : r[k])
    .map(([k, s]) => s + '=' + (Array.isArray(r[k]) ? r[k].map(encodeURIComponent).join(',') : encodeURIComponent(r[k])));
  return `${TAG} ${v.join('; ')}`;
}
export function decode(desc) {
  const m = Object.fromEntries((desc || '').slice(TAG.length).split(';').map(x => x.trim().split('=')).filter(x => x.length === 2));
  const s = k => { try { return decodeURIComponent(m[k] || ''); } catch { return ''; } };
  return { genres: (m.g || '').split(',').filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch { return x; } }), from: +s('von') || 0, to: +s('bis') || 0, kind: s('art'), days: +s('tage') || 0, fav: s('fav'), stars: +s('sterne') || 0 };
}
export const isSmart = p => p.owner === lib.me?.id && p.name.startsWith(SMART_PREFIX) && !p.total;
export const hasRules = p => !!p.desc?.startsWith(TAG);
export const smarts = () => lib.playlists.filter(isSmart);
export const smartName = p => p.name.slice(SMART_PREFIX.length);

export function matching(r, kindOf) {
  const since = r.days ? new Date(Date.now() - r.days * 864e5).toISOString() : '', fb = r.fav && favAlbumIds(), fa = r.fav && favArtistIds(), rt = r.stars && ratings();
  return lib.albums.filter(a => (!r.genres.length || r.genres.includes(genres.of(a)))
    && (!r.from || a.year >= r.from) && (!r.to || (a.year && a.year <= r.to))
    && (!r.kind || kindOf(a) === r.kind) && (!since || a.added >= since) && (!r.stars || (rt.get(a.id) || 0) >= r.stars)
    && (!r.fav || (r.fav === 'alben' ? fb.has(a.id) : a.artists.some(x => fa.has(x.id)))));
}
export function describe(r) {
  const y = r.from && r.to ? (r.from === r.to ? `${r.from}` : `${r.from} bis ${r.to}`) : r.from ? `ab ${r.from}` : r.to ? `bis ${r.to}` : '';
  return [r.genres.join(', '), y, { Album: 'nur Alben', EP: 'nur EPs', Single: 'nur Singles', Compilation: 'nur Compilations' }[r.kind], r.days && `in den letzten ${r.days} Tagen hinzugefügt`, { alben: 'Lieblingsalben', artists: 'von Lieblingskünstlern' }[r.fav], r.stars && (r.stars === 5 ? '5 Sterne' : `ab ${r.stars} ${r.stars === 1 ? 'Stern' : 'Sternen'}`)].filter(Boolean).join(' · ') || 'Alle Alben';
}
export async function saveSmart(p, name, rules) {
  const desc = encode(rules);
  if (desc.length > 300) throw new Error('Das sind zu viele Genres für eine Crate. Bitte weniger auswählen.');
  if (p) { await updateList(p, SMART_PREFIX + name, desc); return p; }
  return createList(SMART_PREFIX + name, desc);
}
export const deleteSmart = deleteCrate;
