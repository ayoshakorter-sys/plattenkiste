// Gemeinsam für App und tools/build-gigs.mjs: welche Namen in einem Konzerttitel stecken
import { bare } from './shard.js';
const SKIP = new Set(['live', 'support', 'tour', 'berlin', 'festival', 'special guest', 'special guests', 'guest', 'guests', 'gaste', 'friends', 'party', 'concert', 'konzert', 'dj', 'djs', 'tba', 'band', 'trio', 'quartet', 'die', 'the', 'de', 'uk', 'us', 'usa', 'ausverkauft', 'sold out', 'zusatzshow', 'open air', 'night', 'music', 'musik', 'more', 'and more', 'winter', 'summer', 'various', 'various artists', 'ctm']);
// Erst grob trennen, dann fein: „Nick Cave & The Bad Seeds“ bleibt als Ganzes erhalten und wird zusätzlich geteilt
const BIG = /\s*(?:\+|\||\/|•|·|\*|;|: )\s*|\s+[-–—]\s+|\s+(?:live|presents?|präsentiert|pres\.|w\/|with|mit|feat\.?|ft\.?|featuring|support(?:ed by)?:?|special guests?:?|vs\.?|meets|performing|plays?|spielt)\s+|\s+live$/i, FINE = /\s*,\s*|\s+(?:&|and|und|x|×)\s+/i;
const clean = s => s.replace(/[„“”"«»‚‘][^„“”"«»‚‘]*[“”"«»‘’]/g, ' + ').replace(/\b(?:\w+\s+)?tour\s*(?:20\d\d)?\b.*$/i, '').replace(/^[^:]{1,40} (?:presents|präsentiert):/i, '').replace(/\b20\d\d\b/g, '');
const SERIES = /#\s?\d|\bday ?\d|\bvol\b|\bnight\b|\bnacht\b|\bfestival\b|^ctm$|^transmediale$/i, cache = new WeakMap(); // Reihen: der Künstler steht dahinter
/** Alle Namen, die gemeint sein können, das Ganze vor seinen Teilen. Bei Festivals (f) zählt nur das Line-up, nie ihr Name */
export function acts(g) {
  if (cache.has(g)) return cache.get(g); const out = new Set(), put = s => { const k = bare(s); if (k.length > 1 && !SKIP.has(k)) out.add(k); };
  (g.a || []).forEach(put);
  // Clubnacht (c): nur das Line-up zählt, die Reihe („Klubnacht“, „Reverse“) ist kein Künstler. „VRIL & Cecilia Tosh“ sind zwei Leute, „Blasha & Allatt“ ein Duo
  if (g.c) { (g.a || []).forEach(s => { const f = s.split(/\s+(?:&|and|und|x)\s+/i); if (f.length > 1 && f.some(y => /\s/.test(y))) f.forEach(put); }); cache.set(g, [...out]); return cache.get(g); }
  for (const s of g.f ? [] : [g.n, g.x]) if (s) { put(s); const l = clean(s).split(BIG).filter(Boolean); l.forEach(put); l.forEach(x => { const f = x.split(FINE); if (f.length > 1) f.filter(y => y.length > 3).forEach(put); }); const inner = /\(([^)]{3,60})\)/.exec(s)?.[1]; inner?.split(FINE).forEach(put); }
  cache.set(g, [...out]); return cache.get(g);
}
/** Der wahrscheinlichste Hauptname, so wie er geschrieben steht */
export const headliner = g => g.a?.[0] || clean(g.n).replace(/\s*\([^)]*\)/g, '').split(BIG).map(x => x.trim()).filter(x => x && !SKIP.has(bare(x))).sort((a, b) => SERIES.test(a) - SERIES.test(b))[0] || g.n;
// Nur zusätzliche Wörter wie „with“ trennen nicht: „Sleeping With Sirens“ ist eine Band. Klammern bleiben ganz.
const PART = /(\s*[([][^)\]]*[)\]]\s*|\s*(?:\+|\||(?<=\s)\/|\/(?=\s)|(?<=\p{L}{5})\/(?=\p{L}{4})|•|·|\*|;)\s*|\s+[-–—]\s*|:\s+|,\s+|\s+(?:w\/|mit|feat\.?|ft\.?|featuring|support(?:ed by)?:?|special guests?:?|vs\.?|meets|x|×)\s+)/iu, LISTE = /^\s*[+,/|•·;]/;
const ZUSATZ = /\b(?:\w*tour(?:nee)?|\w*release\w*|aftershow|ausverkauft|sold out|verschoben|zusatz\w*|presents|präsentiert|edition|support|opener|guests?|20\d\d)\b|#\s?\d|^\W*\d+\W*$/i, NOISE = /\b(?:\w*show|album|ep|party|\w*fest(?:ival|spiele)?|\w*night|\w*nacht|abend|jahre|years?|anniversary|jubiläum|konzerte?|concerts?|session|residency|berlin|vol|teil|part|tba|gäste|friends|more|open air|matinee|special|day ?\d)\b/i;
/** Zerlegt eine Ankündigung für die Anzeige: [{ t: Text, n: Künstlername oder '' }]; aneinandergehängt ergibt t wieder das Original.
 *  zeile: Untertitel, dort stehen oft nur Tourneenamen. Verlinkt wird dann nur, was als Vorprogramm oder Aufzählung zu erkennen ist. */
export function pieces(s, place = '', zeile = false) {
  s = String(s || ''); const out = [], raw = s.split(PART), put = (t, n = '') => { if (t) out.push({ t, n }); }, here = bare(place), list = raw.some((x, i) => i % 2 && LISTE.test(x)), firm = !zeile || list || /support|guest|opener|\bmit\b|feat/i.test(s);
  let lead = false; // in dieser Gruppe stand schon ein Name: was hinter „–“ oder „:“ folgt, ist dann nur ein Zusatz
  raw.forEach((x, i) => {
    if (i % 2) { if (LISTE.test(x) || /\w/.test(x)) lead = false; return put(x); }
    for (const p of list ? x.split(/(\s+(?:&|and|und)\s+(?!(?:the|band|die|his|her|their|friends|co)\b))/i) : [x]) {
      const m = /^(\s*(?:(?:support|special guests?|guests?|gäste|opener)\s*:?\s+)?)(.*?)(\s+live\b.*|\s*)$/is.exec(p), name = m[2].trim(), k = bare(name);
      if (firm && !lead && k.length > 1 && name.length < 60 && !SKIP.has(k) && k !== here && !ZUSATZ.test(name) && !(NOISE.test(name) && !list) && !/^[„“"«'‘]/.test(name) && !/^(?:&|and|und)$/i.test(name)) { put(m[1]); put(m[2], name.replace(/\s*[„“"«].*$/, '')); put(m[3]); lead = true; } else { put(p); if (/^\s*(?:&|and|und)\s*$/i.test(p)) lead = false; }
    }
  });
  if (!zeile && !out.some(x => x.n)) { const h = headliner({ n: s }), at = out.find(x => x.t.includes(h)); if (at && bare(h)) out.splice(out.indexOf(at), 1, ...[[at.t.slice(0, at.t.indexOf(h))], [h, h], [at.t.slice(at.t.indexOf(h) + h.length)]].filter(x => x[0]).map(([t, n = '']) => ({ t, n }))); }
  return out;
}
/** Die Namen des Abends in der Reihenfolge der Ankündigung */
export const bill = g => { const seen = new Set(); return [...(g.a || []), ...(g.c || g.f ? [] : [...pieces(g.n, g.p), ...pieces(g.x, g.p, true)].map(x => x.n))].filter(n => { const k = bare(n || ''); return k && !seen.has(k) && seen.add(k); }); };
