// Titel aus dem Radio auf Spotify finden. Erst kostenlos über den ISRC (ReccoBeats), nur sonst mit einer Spotify-Suche.
import { api } from './spotify.js';
import { slimTrack, slimAlbum } from './library.js';
import { bare } from './shard.js';
import { db, norm, sleep } from './util.js';

let memo; const key = t => norm(t.artist) + '|' + norm(t.title), load = async () => memo ||= await db.get('titelfund').catch(() => null) || {};
const keep = () => { const k = Object.keys(memo); if (k.length > 3000) k.slice(0, 800).forEach(x => delete memo[x]); return db.set('titelfund', memo).catch(() => {}); };
const glatt = s => norm(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), ohneFeat = s => String(s).replace(/\s*[([](feat|ft|with)\b.*?[)\]]/gi, '').replace(/\s+(feat|ft)\.?\s.*$/i, ''), kern = s => glatt(ohneFeat(s)), kurz = s => glatt(ohneFeat(s).replace(/\s*[([].*$/, '').replace(/\s+-\s.*$/, ''));
const zusatz = s => kern(s).slice(kurz(s).length).trim(), EGAL = /^$|remaster|original|album version|single version|radio edit|extended|mono|stereo|deluxe|^\d{4}$|soundtrack|^from\b/; // „(Remastered)“ ist dasselbe Stück, „(Kim Remix)“ nicht
const namen = s => String(s).split(/\s*(?:,|&| x | and | und |\/| feat\.? | ft\.? | vs\.? )\s*/i).map(bare).filter(Boolean);
/** Passt Künstler und Titel? 2: genau, 1: andere Fassung */
export function passt(t, x) {
  const who = x.artists.map(a => bare(a.name)), hit = namen(t.artist).some(n => who.some(w => w === n || (n.length > 3 && w.includes(n)) || (w.length > 3 && n.includes(w)))) || who.includes(bare(t.artist)); if (!hit) return 0;
  return kern(x.name) === kern(t.title) ? 2 : kurz(t.title) && kurz(x.name) === kurz(t.title) && EGAL.test(zusatz(x.name)) && EGAL.test(zusatz(t.title)) ? 1 : 0;
}
async function perIsrc(l) {
  const m = new Map(); for (let i = 0; i < l.length; i += 40) {
    const r = await fetch('https://api.reccobeats.com/v1/track?ids=' + l.slice(i, i + 40).map(t => t.isrc).join(), { signal: AbortSignal.timeout(12000) }).catch(() => null); if (!r?.ok) break;
    for (const x of (await r.json()).content || []) { const id = /track\/(\w{22})/.exec(x.href || '')?.[1]; if (id && x.isrc) m.set(x.isrc, { uri: 'spotify:track:' + id, name: x.trackTitle, artists: (x.artists || []).map(a => a.name).join(', '), aid: /artist\/(\w{22})/.exec(x.artists?.[0]?.href || '')?.[1] || '', ms: x.durationMs || 0 }); }
  } return m;
}
async function perSuche(t) {
  const frag = async q => ((await api('/search?' + new URLSearchParams({ q, type: 'track', limit: 10 }))).tracks?.items || []).filter(Boolean), rein = s => s.replace(/[":]/g, ' ');
  const wahl = l => { const g = l.map(x => [passt(t, x), x]).filter(x => x[0]).sort((a, b) => b[0] - a[0]); return g[0]?.[1]; };
  const x = wahl(await frag(`track:"${rein(t.title.replace(/\s*[([].*$/, ''))}" artist:"${rein(namen(t.artist)[0] ? t.artist.split(/,| feat| ft\.| & /i)[0] : t.artist)}"`)) || wahl(await frag(rein(`${t.artist} ${t.title}`)));
  return x ? { ...slimTrack(x), aid: x.artists[0]?.id, album: { ...slimAlbum(x.album), tracks: null } } : null;
}
export const fehlt = t => new Error(`„${t.title}“ von ${t.artist} gibt es auf Spotify leider nicht.`);
/** Ein Titel, auf Tipp */
export async function finde(t) {
  await load(); const k = key(t); if (memo[k]) return memo[k]; if (memo[k] === 0) throw fehlt(t);
  const r = (t.isrc && [...(await perIsrc([t])).values()][0]) || await perSuche(t); memo[k] = r || 0; await keep(); if (!r) throw fehlt(t); return r;
}
/** Eine ganze Titelliste. step(gefunden, geprüft, alle). Bremst Spotify, zählt, was bis dahin da ist */
export async function alle(l, step = () => {}) {
  await load(); const isrc = await perIsrc(l.filter(t => t.isrc && !(key(t) in memo))), out = []; let i = 0, zu = null;
  for (const t of l) {
    const k = key(t); let x = memo[k];
    if (x === undefined) { x = isrc.get(t.isrc); if (!x && !zu) try { x = await perSuche(t) || 0; await sleep(350); } catch (e) { if (e.auth) throw e; if (e.status === 429 || e.offline) zu = e; } if (x !== undefined) memo[k] = x; }
    if (x && !out.some(y => y.uri === x.uri)) out.push(x); step(out.length, ++i, l.length);
  }
  await keep(); if (!out.length && zu) throw zu; return { l: out, ab: !!zu };
}
