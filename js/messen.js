// Tempo und Tonart aus einer Hörprobe berechnen (30 Sekunden, mono, 22.050 Werte je Sekunde). Läuft als Worker, damit nichts ruckelt.
export const RATE = 22050;

/** Schnelle Fourier-Transformation, an Ort und Stelle. n ist eine Zweierpotenz */
function fft(n) {
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  for (let i = 0; i < n; i++) rev[i] = rev[i >> 1] >> 1 | (i & 1) << bits - 1;
  return (re, im) => {
    for (let i = 0; i < n; i++) if (rev[i] > i) { const j = rev[i]; let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    for (let s = 2; s <= n; s *= 2) for (let h = s / 2, step = n / s, i = 0; i < n; i += s) for (let k = 0; k < h; k++) {
      const c = cos[k * step], d = sin[k * step], a = i + k, b = a + h, x = re[b] * c + im[b] * d, y = im[b] * c - re[b] * d;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  };
}
const hann = n => Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));

// ---------- Tempo ----------
const HOP = 256, FPS = RATE / HOP;
/** Wie stark setzt gerade etwas ein? Eine Kurve je Tonlage, damit Bass und Becken gleich viel zählen */
function einsaetze(x) {
  const N = 1024, f = fft(N), w = hann(N), re = new Float32Array(N), im = new Float32Array(N), T = Math.floor((x.length - N) / HOP), edge = [1, 3, 6, 10, 16, 26, 44, 76, 130, 220, 372], B = edge.length - 1;
  const last = new Float32Array(N / 2), out = Array.from({ length: B }, () => new Float32Array(T));
  for (let t = 0; t < T; t++) {
    for (let i = 0; i < N; i++) { re[i] = x[t * HOP + i] * w[i]; im[i] = 0; } f(re, im);
    for (let b = 0; b < B; b++) { let s = 0; for (let k = edge[b]; k < edge[b + 1]; k++) { const m = Math.log1p(100 * Math.hypot(re[k], im[k]) / N * 4), d = m - last[k]; if (d > 0 && t) s += d; last[k] = m; } out[b][t] = s / (edge[b + 1] - edge[b]); }
  }
  const sum = new Float32Array(T), R = Math.round(FPS * 0.4);
  for (const o of out) {
    let q = 0, n = 0; const y = new Float32Array(T); for (let t = -R; t < T; t++) { if (t + R < T) { q += o[t + R]; n++; } if (t - R - 1 >= 0) { q -= o[t - R - 1]; n--; } if (t >= 0) y[t] = Math.max(0, o[t] - q / n); }
    let e = 0; for (const v of y) e += v * v; e = Math.sqrt(e / T); /* Dauertöne liegen unter 0,006, die ruhigste echte Musik über 0,03 */ if (e > 0.01) for (let t = 0; t < T; t++) sum[t] += y[t] / e;
  }
  return sum;
}
export function tempoVon(x) {
  const o = einsaetze(x), T = o.length; let m = 0; for (const v of o) m += v; m /= T; for (let t = 0; t < T; t++) o[t] -= m;
  // Selbstähnlichkeit: nach welcher Zeit wiederholt sich das Muster?
  const L = Math.min(T - 1, Math.ceil(FPS * 8.2)), ac = new Float32Array(L + 1); for (let l = 0; l <= L; l++) { let s = 0; for (let t = l; t < T; t++) s += o[t] * o[t - l]; ac[l] = s / (T - l); }
  const at = l => { const i = Math.floor(l), f = l - i; return i + 1 > L ? 0 : ac[i] * (1 - f) + ac[i + 1] * f; }, z = ac[0] || 1;
  const kamm = bpm => { const p = 60 * FPS / bpm; let s = 0, n = 0; for (const [k, g] of [[1, 1], [2, 1], [3, .5], [4, 1.2], [6, .4], [8, 1]]) if (k * p < L) { s += g * at(k * p); n += g; } return s / n / z; };
  let best = 0, top = -1; const punkte = [];
  for (let b = 60; b < 200; b *= 1.002) { const s = kamm(b) * Math.exp(-0.5 * (Math.log2(b / 122) / 0.75) ** 2); punkte.push([b, s]); if (s > top) { top = s; best = b; } }
  // Feinheit: wie gut passt ein gleichmäßiger Puls über die ganze Probe?
  let fein = best, stark = -1; for (let b = best * 0.98; b < best * 1.02; b += 0.02) { let s = 0; for (const h of [1, 2, 4]) { let c = 0, d = 0; const w = 2 * Math.PI * b * h / 60 / FPS; for (let t = 0; t < T; t++) { c += o[t] * Math.cos(w * t); d += o[t] * Math.sin(w * t); } s += Math.hypot(c, d); } if (s > stark) { stark = s; fein = b; } }
  // Sicherheit: Abstand zum besten anderen Tempo (halb und doppelt zählen nicht als anders)
  const fremd = Math.max(0, ...punkte.filter(([b]) => [0.5, 1, 2].every(f => Math.abs(b / (best * f) - 1) > 0.04)).map(p => p[1]));
  return { bpm: Math.round(fein * 10) / 10, puls: top, klar: top > 0 ? 1 - fremd / top : 0 };
}

// ---------- Tonart ----------
const DUR = [6.6, 2, 3.5, 2.3, 4.6, 4, 2.5, 5.2, 2.4, 3.7, 2.3, 3.4], MOLL = [6.5, 2.7, 3.5, 5.4, 2.6, 3.5, 2.5, 5.2, 4, 2.7, 4.3, 3.2]; // Gewichte nach Sha'ath (KeyFinder)
const norm = a => { const m = a.reduce((x, y) => x + y) / 12, b = a.map(x => x - m), s = Math.hypot(...b) || 1; return b.map(x => x / s); };
export function tonartVon(x) {
  const N = 8192, H = 4096, f = fft(N), w = hann(N), re = new Float32Array(N), im = new Float32Array(N), fein = new Float32Array(36);
  const lo = Math.ceil(60 * N / RATE), hi = Math.floor(2200 * N / RATE), mag = new Float32Array(hi + 2);
  for (let p = 0; p + N <= x.length; p += H) {
    for (let i = 0; i < N; i++) { re[i] = x[p + i] * w[i]; im[i] = 0; } f(re, im); let max = 0;
    for (let k = lo - 1; k <= hi + 1; k++) { mag[k] = Math.hypot(re[k], im[k]); if (mag[k] > max) max = mag[k]; } if (max < 1e-3) continue;
    const c = new Float32Array(36);
    for (let k = lo; k <= hi; k++) if (mag[k] > mag[k - 1] && mag[k] >= mag[k + 1] && mag[k] > max * 0.01) { // nur Spitzen, Rauschen und Trommeln verteilen sich
      const a = mag[k - 1], b = mag[k], d = mag[k + 1], off = 0.5 * (a - d) / (a - 2 * b + d || 1), hz = (k + off) * RATE / N, mid = 12 * Math.log2(hz / 440) + 69;
      const v = b / max, i = ((Math.round(mid * 3) % 36) + 36) % 36; c[i] += v;
      [[19.02, .3], [27.86, .15]].forEach(([o, g]) => { c[((Math.round((mid - o) * 3) % 36) + 36) % 36] += v * g; }); // Obertöne ihrem Grundton zurechnen
    }
    let s = 0; for (const v of c) s += v; if (s) for (let i = 0; i < 36; i++) fein[i] += c[i] / s;
  }
  // Stimmung: liegt die Musik zwischen den Tönen, verschiebt sich das Raster um einen Drittelton
  const dreh = [-1, 0, 1].map(d => { let s = 0; for (let i = 0; i < 12; i++) s += fein[(i * 3 + d + 36) % 36]; return s; }), d = dreh.indexOf(Math.max(...dreh)) - 1;
  const c = norm(Array.from({ length: 12 }, (_, i) => fein[(i * 3 + d + 36) % 36] + 0.5 * (fein[(i * 3 + d + 35) % 36] + fein[(i * 3 + d + 37) % 36]))), l = [];
  for (const [m, p] of [[1, norm(DUR)], [0, norm(MOLL)]]) for (let k = 0; k < 12; k++) { let s = 0; for (let i = 0; i < 12; i++) s += c[(i + k) % 12] * p[i]; l.push([s, k, m]); }
  l.sort((a, b) => b[0] - a[0]); return { key: l[0][1], mode: l[0][2], passt: l[0][0], klar: l[0][0] - l[1][0] };
}
/** sicher: beide Hälften ergeben dasselbe Tempo, oder der Takt ist kräftig und eindeutig. Geprüft an 121 Titeln: 84 von 100 stimmen dann */
export function messen(x) {
  const r = tempoVon(x), h = x.length >> 1, gleich = [x.subarray(0, h), x.subarray(h)].every(y => Math.abs(tempoVon(y).bpm / r.bpm - 1) < 0.012);
  return { ...r, sicher: (gleich && r.puls > 0.03) || (r.klar >= 0.1 && r.puls > 0.2), ton: tonartVon(x) };
}
if (typeof WorkerGlobalScope !== 'undefined') onmessage = e => { let r = null; try { r = messen(e.data.x); } catch { /* zählt als nicht messbar */ } postMessage({ id: e.data.id, r }); };
