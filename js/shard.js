// Gemeinsam für App und tools/build-catalog.mjs: in welcher Datei des Katalogs ein Künstler steht
import { norm } from './util.js';
export const SHARDS = 1024;
export const bare = s => norm(s).replace(/\s*[([].*?[)\]]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const hash = key => { let h = 2166136261; for (const c of new TextEncoder().encode(key)) h = Math.imul(h ^ c, 16777619) >>> 0; return h; };
export const shardOf = key => (hash(key) % SHARDS).toString(16).padStart(3, '0');
/** Dasselbe für das Nummern-Verzeichnis (data/s, tools/build-nummern.mjs) */
export const numShard = key => (hash(key) % 4096).toString(16).padStart(3, '0');

// ---- Gleiches Album, andere Ausgabe ----
const words = s => norm(s).replace(/&/g, ' and ').replace(/['’`´]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const EDITION = /\b(deluxe|remaster(ed)?|edition|expanded|bonus|anniversary|mono|stereo|re ?issue|soundtrack|motion picture|ost|(album|original|extended|explicit|clean) version)\b/, WHOLE = /^(the )?(lp|single|album|clean|explicit|digital)$|^(feat|ft|featuring|with) /;
const OTHER = /\b(live|remix(es|ed)?|instrumentals?|acoustic|demos?|dub|unplugged|sessions?|taylors|vol(ume)?|part|pt|score)\b/;
const only = s => { const w = words(s); return !w || ((EDITION.test(w) || WHOLE.test(w)) && !OTHER.test(w)); };
const TAIL = / (((super )?deluxe|expanded|(\d+(th|st|nd|rd) )?anniversary|remastered|special|limited|collectors)( edition| version)|super deluxe|deluxe|(\d{4} )?remaster(ed)?( \d{4})?|original (motion picture )?soundtrack)$/;
/** Titel ohne Angaben zur Ausgabe (Deluxe, Remaster, Soundtrack …). Was wirklich ein anderes Album ist, bleibt: „(Live)“, „(II)“, „(Rise)“. */
export const twin = title => {
  let s = String(title || '').replace(/\s*[([]([^)\]]*)[)\]]/g, (m, x) => only(x) ? '' : ' ' + x + ' ').replace(/\s+[-–—/:]\s*([^-–—/:]+)$/, (m, x) => only(x) ? '' : m), w = words(s);
  for (let k; (k = w.replace(TAIL, '')) !== w && k;) w = k;
  return w || words(title) || norm(title);
};
const VARIOUS = /^(various( artists)?|verschiedene interpreten|va)$/i;
/** Künstlername zum Vergleichen: „Beatles, The“, „The Beatles“ und „Nena (2)“ von Discogs meinen dasselbe */
export const who = s => { s = String(s || '').replace(/\s\(\d+\)$/, '').replace(/^(.*), (the|die|der|das)$/i, '$1'); return VARIOUS.test(s.trim()) ? 'various artists' : (bare(s.replace(/^the /i, '')) || norm(s)).replace(/ (and|und) /g, ' '); };
/** Einzelne Namen aus „A, B & C“, der ganze zuerst */
export const parts = s => [...new Set([s, ...String(s || '').split(/\s*(?:,|&|\+|\/| feat\.? | x | und | and | with )\s*/i)])].filter(Boolean);
/** Label-Verzeichnis (data/l, tools/build-labels.mjs): „Hyperdub Records“ und „Hyperdub“ sind dasselbe Haus */
export const labelKey = s => norm(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/ (records|recordings|recording co|recording company|music|ltd|llc|inc)$/, '');
export const labelShard = key => (hash(key) % 64).toString(16).padStart(2, '0');
