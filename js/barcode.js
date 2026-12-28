// Liest EAN-13 und UPC-A aus Bildzeilen. Safari kann das nicht von selbst, deshalb hier zu Fuß.
const L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map(s => [...s].map(Number)), G = L.map(x => [...x].reverse());
const FIRST = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
export const valid = c => /^\d{13}$/.test(c) && [...c].reduce((s, d, i) => s + d * (i % 2 ? 3 : 1), 0) % 10 === 0;
/** Kanten einer Helligkeitszeile, auf Bruchteile eines Bildpunkts genau: [[Stelle, wird dunkel]] */
function edges(g) {
  const n = g.length, w = Math.max(12, Math.round(n / 24)), lo = [], hi = []; for (let i = 0; i < n; i += w) { let a = 255, b = 0; for (let k = i; k < Math.min(n, i + w); k++) { if (g[k] < a) a = g[k]; if (g[k] > b) b = g[k]; } lo.push(a); hi.push(b); }
  const mid = i => { const k = Math.min(lo.length - 1, Math.floor(i / w)), a = Math.min(lo[k], lo[k - 1] ?? 255, lo[k + 1] ?? 255), b = Math.max(hi[k], hi[k - 1] ?? 0, hi[k + 1] ?? 0); return b - a < 28 ? -1 : (a + b) / 2; };
  const out = []; let dark = false; for (let i = 1; i < n; i++) { const m = mid(i), d = m >= 0 && g[i] < m; if (d !== dark) { const p = g[i - 1], q = g[i]; out.push([m < 0 || p === q ? i : i - 1 + Math.min(1, Math.max(0, (m - p) / (q - p))), d]); dark = d; } } return out;
}
function digit(r, i, sets) { const t = r[i] + r[i + 1] + r[i + 2] + r[i + 3]; let best = null, e0 = 9; sets.forEach((set, s) => set.forEach((p, d) => { let e = 0; for (let k = 0; k < 4; k++) e += Math.abs(r[i + k] * 7 / t - p[k]); if (e < e0) { e0 = e; best = [d, s]; } })); return e0 < 1.6 ? [...best, e0] : null; }
/** g: Graustufen einer Zeile. Gibt den geprüften Code oder '' zurück. */
export function scanLine(g, turned) {
  const e = edges(g);
  for (let s = 0; s + 59 < e.length; s++) {
    if (!e[s][1]) continue; const r = []; for (let k = 0; k < 59; k++) r.push(e[s + k + 1][0] - e[s + k][0]);
    const m = (e[s + 59][0] - e[s][0]) / 95; if (m < 0.9) continue; const one = k => r[k] > m * 0.35 && r[k] < m * 1.9; if (![0, 1, 2, 27, 28, 29, 30, 31, 56, 57, 58].every(one)) continue;
    let par = '', c = '', bad = 0; for (let k = 0; k < 6 && !bad; k++) { const d = digit(r, 3 + k * 4, [L, G]); if (!d) bad = 1; else { c += d[0]; par += 'LG'[d[1]]; } } for (let k = 0; k < 6 && !bad; k++) { const d = digit(r, 32 + k * 4, [L]); if (!d) bad = 1; else c += d[0]; }
    const f = FIRST.indexOf(par); if (!bad && f >= 0 && valid(f + c)) return f + c;
  }
  return turned ? '' : scanLine(Uint8Array.from(g).reverse(), true);
}
/** Bild (ImageData) absuchen: mehrere Zeilen, jede aus drei gemittelt; steht der Code hochkant, dann Spalten */
export function scanImage({ data, width: w, height: h }, n = 17) {
  const at = (x, y) => { const i = (y * w + x) * 4; return (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10; };
  for (const [len, wide, px] of [[w, h, (i, j) => at(i, j)], [h, w, (i, j) => at(j, i)]]) for (let k = 0; k < n; k++) {
    const j = Math.round(wide * (0.5 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) / (n + 3))); if (j < 1 || j > wide - 2) continue;
    const g = new Uint8Array(len); for (let i = 0; i < len; i++) g[i] = (px(i, j - 1) + px(i, j) + px(i, j + 1)) / 3; const c = scanLine(g); if (c) return c;
  }
  return '';
}
