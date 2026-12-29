// „Nummer fotografieren“: liest die Katalognummer von Rückseite, Rücken oder Label. Texterkennung: Tesseract (Apache-2.0) in lib/ocr,
// läuft ganz auf dem Gerät und lädt erst beim ersten Mal (rund 7 MB). Was gelesen wurde, bestätigt danach erst die Suche bei Discogs oder MusicBrainz.
const LIB = new URL('../lib/ocr/', import.meta.url).href;
let bereit;
export const vorladen = () => bereit ||= import(LIB + 'tesseract.esm.min.js').then(m => (m.createWorker || m.default.createWorker)('eng', 1, { workerPath: LIB + 'worker.min.js', corePath: LIB + 'tesseract-core-simd-lstm.wasm.js', langPath: LIB.slice(0, -1), workerBlobURL: false, gzip: true })).catch(() => { bereit = null; throw new Error('Die Texterkennung lädt gerade nicht. Tippe die Nummer bitte ein.'); });
/** Nur Buchstaben und Ziffern, zum Vergleichen */
export const nackt = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const ZIFFER = { O: 0, Q: 0, D: 0, I: 1, L: 1, Z: 2, S: 5, G: 6, B: 8 }, NIE = /^(SIDE|SEITE|STEREO|MONO|LC|LP|EP|CD|RPM|TEL|FAX|WWW|HTTP|MADE|PRINTED|SACEM|GEMA|BIEM|MCPS|BPM|VOL|MIN|SEC|DEC|NOV|OCT|SEP|AUG|JUL|JUN|APR|MAR|FEB|JAN)$/;
/** Aus erkanntem Text die Stellen, die eine Katalognummer sein können, das Wahrscheinlichste zuerst */
export function nummern(text) {
  const out = new Map(), add = (s, w) => { s = s.replace(/^[\s.\-/:]+|[\s.\-/:]+$/g, '').replace(/\s+/g, ' '); const k = nackt(s); if (k.length < 3 || k.length > 16 || !/\d/.test(k) || /^(19|20)\d\d$/.test(k) || NIE.test(k.replace(/\d+$/, ''))) return; if ((out.get(k)?.w ?? -1) < w) out.set(k, { s, w }); };
  for (const z0 of String(text).toUpperCase().split('\n')) {
    const z = z0.replace(/[^A-Z0-9 .\-/]/g, ' ').replace(/\b(CAT(ALOG(UE)?)?|BEST(ELL)?|ORDER)[ .\-]*(NO|NR|NUMMER|NUMBER)?\b[ .:]*/g, ' ').replace(/\bLC[ -]?\d{4,5}\b/g, ' ').trim(); if (!z) continue;
    // Am Ende steht fast immer eine Zahl: verwechselte Buchstaben dort zurücktauschen (HDBLPOO1 → HDBLP001)
    const mit = (s, w) => { add(s, w); if (/O0|0O/.test(s)) add(s.replace(/O+0|0O+/g, '0'), w - 1); /* eine Null wird gern doppelt gelesen */ const m = /[OQDILZSGB\d]{2,}$/.exec(s); if (m && /[A-Z]/.test(m[0]) && /\d/.test(s)) add(s.slice(0, m.index) + [...m[0]].map(c => ZIFFER[c] ?? c).join(''), w - 1); };
    if (z.length <= 20) mit(z, 6);
    for (const m of z.matchAll(/\b[A-Z]{1,9}[ .\-]{0,2}(?:(?:LP|EP|CD|DLP|X)[ .\-]?)?\d[\dOILSB]{0,6}[ ]?[A-Z]{0,3}\b/g)) mit(m[0], 5);
    for (const m of z.matchAll(/\b[A-Z]{2,9}[ .\-]?\d{1,4}[ .\-]\d{2,7}[A-Z]{0,2}\b/g)) mit(m[0], 5);
    for (const m of z.matchAll(/\b\d[\d .\-/]{4,14}\d\b/g)) mit(m[0], 3);
    for (const m of z.matchAll(/\b[A-Z0-9]{4,14}\b/g)) if (/[A-Z]/.test(m[0])) mit(m[0], 2);
  }
  return [...out.values()].sort((a, b) => b.w - a.w || nackt(b.s).length - nackt(a.s).length).map(x => x.s).slice(0, 6);
}
/** Bildausschnitt lesen, zwei Lesarten: als Block und als verstreuten Text */
export async function lesen(canvas) { const w = await vorladen(); let t = ''; for (const psm of ['6', '11']) { await w.setParameters({ tessedit_pageseg_mode: psm }); t += (await w.recognize(canvas)).data.text + '\n'; } return nummern(t); }
