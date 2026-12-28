// Vinyl-Pressungen eines Albums bei Discogs und was sie dort gerade kosten. Preise werden nicht gespeichert, nur bis zu einer Stunde gemerkt.
import { searchDiscogs, pressPrice } from './own.js';
import { twin } from './shard.js';

const STEP = 10, seen = new Map();
const plain = s => s.replace(/\s*[([].*$/, '').trim() || s;
export const cachedVinyl = id => { const x = seen.get(id); return x && x.t > Date.now() - 36e5 ? x : null; };
/** Unter welcher Discogs-Nummer die Platte läuft: die häufigste gemeinsame, sonst eine einzelne Pressung */
export function keysOf(x) { const n = new Map(); x.all.forEach(r => { if (r.master) n.set('m' + r.master, (n.get('m' + r.master) || 0) + 1); }); const l = [...n].sort((a, b) => b[1] - a[1]).map(e => e[0]); return l.length ? l : x.all.slice(0, 1).map(r => 'r' + r.id); }
export const forgetVinyl = () => seen.clear();
/** Suchseite bei Discogs, geht auch ohne Anmeldung */
export const searchUrl = (artist, title) => 'https://www.discogs.com/search/?' + new URLSearchParams({ q: [artist, title && plain(title)].filter(Boolean).join(' '), type: title ? 'release' : 'artist', ...(title && { format_exact: 'Vinyl' }) });

/** { l: Pressungen mit price/cur/n, all: alle gefundenen, other: Formate, falls es kein Vinyl gibt } */
export async function vinyl(a, more, onStep = () => {}) {
  let x = cachedVinyl(a.id);
  if (!x) {
    const name = a.artists[0]?.name || '', who = /^(various|verschiedene)/i.test(name) ? '' : name, t = twin(a.name), fit = l => { const e = l.filter(r => twin(r.title.split(' - ').slice(1).join(' - ')) === t); return e.length ? e : l; };
    const all = fit(await searchDiscogs(who, plain(a.name), 'Vinyl')), other = all.length ? [] : [...new Set(fit(await searchDiscogs(who, plain(a.name))).flatMap(r => r.kinds))].filter(k => k !== 'vinyl');
    x = { t: Date.now(), all, other, upto: 0 }; seen.set(a.id, x);
  } else if (!more) return x;
  const from = x.upto, todo = x.all.slice(from, from + STEP); let i = 0; x.upto += todo.length; onStep(x);
  // Drei auf einmal; Discogs erlaubt 60 Anfragen pro Minute
  try { await Promise.all([0, 1, 2].map(async () => { while (i < todo.length) { const r = todo[i++]; Object.assign(r, await pressPrice(r.id), { asked: true }); onStep(x); } })); }
  catch (e) { x.upto = from; if (!x.all.some(r => r.asked)) seen.delete(a.id); throw e; }
  return x;
}
