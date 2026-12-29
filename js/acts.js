// Gemeinsam für App und tools/build-gigs.mjs: welche Namen in einem Konzerttitel stecken
import { bare } from './shard.js';
const SKIP = new Set(['live', 'support', 'tour', 'berlin', 'festival', 'special guest', 'special guests', 'guest', 'guests', 'gaste', 'friends', 'party', 'concert', 'konzert', 'dj', 'djs', 'tba', 'band', 'trio', 'quartet', 'die', 'the', 'de', 'uk', 'us', 'usa', 'ausverkauft', 'sold out', 'zusatzshow', 'open air', 'night', 'music', 'musik', 'more', 'and more', 'winter', 'summer', 'various', 'various artists']);
// Erst grob trennen, dann fein: „Nick Cave & The Bad Seeds“ bleibt als Ganzes erhalten und wird zusätzlich geteilt
const BIG = /\s*(?:\+|\||\/|•|·|\*|;|: )\s*|\s+[-–—]\s+|\s+(?:live|presents?|präsentiert|pres\.|w\/|with|mit|feat\.?|ft\.?|featuring|support(?:ed by)?:?|special guests?:?|vs\.?|meets|performing|plays?|spielt)\s+|\s+live$/i, FINE = /\s*,\s*|\s+(?:&|and|und|x|×)\s+/i;
const clean = s => s.replace(/[„“”"«»‚‘][^„“”"«»‚‘]*[“”"«»‘’]/g, ' + ').replace(/\b(?:\w+\s+)?tour\s*(?:20\d\d)?\b.*$/i, '').replace(/^[^:]{1,40} (?:presents|präsentiert):/i, '').replace(/\b20\d\d\b/g, '');
const SERIES = /#\s?\d|\bday ?\d|\bvol\b|\bnight\b|\bnacht\b|\bfestival\b|^ctm$|^transmediale$/i, cache = new WeakMap(); // Reihen: der Künstler steht dahinter
/** Alle Namen, die gemeint sein können, das Ganze vor seinen Teilen. Bei Festivals (f) zählt nur das Line-up, nie ihr Name */
export function acts(g) {
  if (cache.has(g)) return cache.get(g); const out = new Set(), put = s => { const k = bare(s); if (k.length > 1 && !SKIP.has(k)) out.add(k); };
  (g.a || []).forEach(put); for (const s of g.f ? [] : [g.n, g.x]) if (s) { put(s); const l = clean(s).split(BIG).filter(Boolean); l.forEach(put); l.forEach(x => { const f = x.split(FINE); if (f.length > 1) f.filter(y => y.length > 3).forEach(put); }); const inner = /\(([^)]{3,60})\)/.exec(s)?.[1]; inner?.split(FINE).forEach(put); }
  cache.set(g, [...out]); return cache.get(g);
}
/** Der wahrscheinlichste Hauptname, so wie er geschrieben steht */
export const headliner = g => g.a?.[0] || clean(g.n).replace(/\s*\([^)]*\)/g, '').split(BIG).map(x => x.trim()).filter(x => x && !SKIP.has(bare(x))).sort((a, b) => SERIES.test(a) - SERIES.test(b))[0] || g.n;
