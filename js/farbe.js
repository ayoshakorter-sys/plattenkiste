// Farbe eines Covers für den Player am iPhone. Sie färbt auch die Statusleiste, sonst bliebe oben ein heller Streifen stehen.
const known = new Map(), metas = [...document.querySelectorAll('meta[name=theme-color]')].map(m => [m, m.content]);
const hsl = (r, g, b) => { const x = Math.max(r, g, b), n = Math.min(r, g, b), d = x - n, l = (x + n) / 2; if (!d) return [0, 0, l]; const h = x === r ? ((g - b) / d + 6) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, d / (1 - Math.abs(2 * l - 1)), l]; };
const rgb = (h, s, l) => { const f = n => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
const lum = c => { const [r, g, b] = c.map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const hex = c => '#' + c.map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
export const GRAU = '#3a3a3c';
/** Häufigste kräftige Farbe, so weit abgedunkelt, dass weiße Schrift darauf gut lesbar ist */
export function mische(d) {
  const bins = Array.from({ length: 13 }, () => [0, 0, 0, 0]); let all = 0;
  for (let i = 0; i < d.length; i += 4) { const c = [d[i] / 255, d[i + 1] / 255, d[i + 2] / 255], [h, s, l] = hsl(...c), bunt = s > 0.18 && l > 0.08 && l < 0.94, w = bunt ? 0.4 + s * (1 - Math.abs(2 * l - 1)) : 0.35, b = bins[bunt ? Math.floor(h / 30) % 12 : 12]; b[0] += w; c.forEach((x, k) => { b[k + 1] += x * w; }); all += w; }
  if (!all) return GRAU; const col = bins.slice(0, 12).sort((a, b) => b[0] - a[0])[0], b = col[0] > all * 0.12 ? col : bins[12], [h, s, l] = hsl(b[1] / b[0], b[2] / b[0], b[3] / b[0]);
  let li = Math.max(0.17, Math.min(0.38, l * 0.8)); const sa = Math.min(s, 0.6); while (1.05 / (lum(rgb(h, sa, li)) + 0.05) < 6 && li > 0.12) li -= 0.01;
  return hex(rgb(h, sa, li));
}
export function farbe(src) {
  if (!src) return Promise.resolve(GRAU); if (known.has(src)) return known.get(src);
  const p = new Promise(res => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onerror = () => { known.delete(src); res(GRAU); }; i.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0, 24, 24); res(mische(x.getImageData(0, 0, 24, 24).data)); } catch { res(GRAU); } }; i.src = src; });
  if (known.size > 60) known.clear(); known.set(src, p); return p;
}
/** Statusleiste einfärben, ohne Farbe wieder wie die Seite. Ältere iOS-Versionen lesen theme-color, neuere die Farbe der Seite dahinter */
export function streifen(c) { metas.forEach(([m, alt]) => { m.content = c || alt; }); document.documentElement.style.backgroundColor = document.body.style.backgroundColor = c || ''; }
