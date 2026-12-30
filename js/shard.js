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
/** Alle Beteiligten, einzeln und vergleichbar: „A meets B“ → a, b */
export const namen = s => [...new Set(String(s || '').split(/\s*(?:[,;&+/]| (?:meets|vs\.?|versus|feat\.?|ft\.?|featuring|presents|pres\.|x|with|mit|and|und)(?= ))\s*/i).map(who).filter(Boolean))];
/** Dieselben Leute, egal wie verbunden und in welcher Reihenfolge: „Jeff X Trio“ und „Jeff X, Trio“ */
const BINDE = new Set(['meets', 'vs', 'versus', 'feat', 'ft', 'featuring', 'presents', 'pres', 'with', 'mit', 'and', 'und', 'x']);
export const bund = s => bare(String(s || '').replace(/[,;&+/]/g, ' ')).split(' ').filter(w => w && !BINDE.has(w)).sort().join(' ');
/** Label-Verzeichnis (data/l, tools/build-labels.mjs): „Hyperdub Records“ und „Hyperdub“ sind dasselbe Haus */
export const labelKey = s => norm(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/ (records|recordings|recording co|recording company|music|ltd|llc|inc)$/, '');
const LEGAL = /[,\s]+(ltd|limited|llc|inc|corp|gmbh( & co\.? kg)?|s\.?r\.?l|s\.?a\.?s|b\.?v|pty)\.?$/i, NOISE = /[℗©]|^an? .+ release\b|\brelease\.?[;,]|\bdist(ributed|\.) by\b|marketed by|all rights reserved|exclusive|licen[sc]e|\bdivisions? of\b|originally released|\bt\/a\b|^\(?[pc]\) ?\d{4}|this compilation/i, HOUSE = /^(ume|umg|umle|umc|universal music enterprises)$/i;
/** Reiner Label-Name. Apple und manche Vertriebe liefern ganze Rechtezeilen („A Verve Records release; ℗ 2026 Verve Label Group, a Division of …“). Ohne erkennbares Label: '' */
export const labelName = raw => {
  let s = String(raw || '').replace(/\s+/g, ' ').trim(), cut = s.length === 60 && !/^[℗©]/.test(s); // früher auf 60 Zeichen gekürzt gespeichert
   if (/^\d+ Records DK\d*$/i.test(s)) return ''; // Selbstverlag über DistroKid
  if (NOISE.test(s)) {
    const first = x => x.split(/\s*\/\s*/).find(y => y && !HOUSE.test(y.trim())) || x, to = /(?:exclusive(?:ly)?|under) licen[sc]ed? (?:to|from) (.+)$/i;
    let m = /^(?:an? )?([^,;℗©]+?) release\b\.?\s*(?:[;,.℗©]|$)/i.exec(s) || /^(?!this compilation|under |originally)([^;℗©]+);/i.exec(s) || /^(?:marketed|distributed) by ([^;,℗©]+)/i.exec(s) || /^under exclusive licen[sc]e to ([^;,.℗©]+)/i.exec(s);
    if (m) s = first(m[1]);
    else {
      s = s.replace(/^.*(this compilation |(?=\([pc]\) ?\d{4}))/i, '').replace(/^.*?all rights reserved by /i, '').replace(/^(?:(?:[℗©]|\([pc]\)|\/|&|,|\s|\d{4}\b)+)/i, '').replace(/^originally released \d{4}\W+/i, ''); m = to.exec(s);
      if (m) s = cut ? '' : m[1]; else if (cut && /under exclus|licen/i.test(s)) s = '';
      s = s.replace(/\s*[;℗©].*$/, '').replace(/\s*[,/]\s*(an?|division|divisions|local licensing|all rights)\b.*$/i, '').replace(/ (an? division of|formerly|t\/a|originally released|under exclusive)\b.*$/i, '')
        .replace(/[\s,.|]+(\d{4} |(exclusively |manufactured and )*(marketed|distributed|dist\.) by|distribu[ée] par|exclusivement|under licensed|sob licença|in cooperation|ein geschäftsbereich|for the united states|licensed courtesy|all rights).*$/i, '').replace(/(?<=\S)\s*\([^)]*\)?$/, '');
    }
    s = s.replace(/[\s.,;:/–-]+$/, m => m === '.' ? '.' : '').trim();
  }
  for (let k; (k = s.replace(LEGAL, '')) !== s && k;) s = k;
  return s;
};
/** Verkleinertes Logo im eigenen Speicher (data/logo, tools/build-logos.mjs), s ist der Platz der Datei bei Wikimedia */
export const logoFile = s => { const x = /\.(svg|png|jpe?g|gif|webp)$/i.exec(s)?.[1].toLowerCase(); return x ? hash(s).toString(16).padStart(8, '0') + '.' + (x === 'svg' ? 'png' : x) : ''; };
export const labelShard = key => (hash(key) % 64).toString(16).padStart(2, '0');
