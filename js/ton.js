// Spielt eigene Dateien (js/eigen.js) mit einem eigenen Tonelement. Nach außen sieht das aus wie ein Gerät des Players (js/player.js):
// Titel, Stelle und Pause landen dort, deshalb zeigen Leiste, Menüleiste und Listen alles wie bei Spotify.
import { IS_IOS } from './config.js';
import { titelVon, orte, nasWeg } from './eigen.js';

const ton = new Audio(); ton.preload = 'auto';
const z = { an: false, liste: [], i: 0, ort: 0, will: false, shuffle: false, repeat: 'off', ctx: null, urspr: null, dann: null, fehl: 0 };
let melde = () => {}, naechster = () => null, sag = () => {}, stelle = 0;
/** m: Meldung an den Player, n: nächster Titel aus der Warteschlange oder null, s: Hinweis */
export const anmelden = (m, s) => { melde = m; sag = s; };
export const warteschlange = f => { naechster = f; };
export const an = () => z.an;
const uri = () => z.liste[z.i];
export const rest = () => z.liste.slice(z.i + 1);
const zeig = o => { if (z.an) melde({ playing: z.will && !ton.paused, pos: Math.round((stelle || ton.currentTime) * 1000), shuffle: z.shuffle, repeat: z.repeat, context: z.ctx, ...o }); };
/** iOS lässt nach dem ersten Tippen nur dasselbe Element ohne neues Tippen weiterspielen, deshalb gibt es genau eins */
let wache; // manche Dateien (etwa OGG am Mac) melden keinen Fehler, sie fangen nur nie an
function lade(pos = 0) {
  clearTimeout(wache); wache = setTimeout(() => { if (z.an && z.will && !ton.paused && !ton.currentTime && ton.readyState > 0 && !(ton.duration > 0)) daneben(); }, 6000);
  const u = orte(uri()), t = titelVon(uri()); if (!t || !u[z.ort]) return daneben(); stelle = pos / 1000; ton.src = u[z.ort]; z.will = true;
  zeig({ track: t, playing: true, pos }); sperre(t); ton.play().catch(e => { if (e.name === 'NotAllowedError') { z.will = false; zeig({ playing: false }); sag('Tippe noch einmal auf Wiedergabe.'); } });
}
function daneben() {
  const u = uri(), wo = Math.max(stelle, ton.currentTime || 0); if (orte(u)[z.ort + 1]) { z.ort++; return lade(wo * 1000); }
  // Gerade aus dem Haus gegangen? Dann geht es über den anderen Weg an derselben Stelle weiter
  if (!z.weg && orte(u).some(x => x.includes('/rest/stream'))) { z.weg = true; return void nasWeg().then(neu => { if (uri() !== u || !z.an) return; if (neu) { z.ort = 0; return lade(wo * 1000); } daneben(); }); }
  const name = titelVon(uri())?.name; if (++z.fehl > 2 || z.i >= z.liste.length - 1) { z.will = false; z.fehl = 0; zeig({ playing: false }); return sag(name ? `„${name}“ ist gerade nicht zu erreichen. Ist die Festplatte oder die Synology an?` : 'Diese Datei finde ich nicht mehr.'); }
  z.i++; z.ort = 0; lade();
}
ton.addEventListener('loadedmetadata', () => { if (stelle) { ton.currentTime = stelle; stelle = 0; } });
ton.addEventListener('playing', () => { z.fehl = 0; z.weg = false; const t = titelVon(uri()); zeig(t && !t.ms && Number.isFinite(ton.duration) ? { track: { ...t, ms: Math.round(ton.duration * 1000) } } : {}); });
ton.addEventListener('waiting', () => zeig()); ton.addEventListener('seeked', () => zeig());
ton.addEventListener('pause', () => { if (z.an && z.will && !ton.ended && !ton.error) { z.will = false; zeig({ playing: false }); } }); // Kopfhörer raus, Anruf, Sperrbildschirm
ton.addEventListener('error', () => { if (z.an && ton.hasAttribute('src')) daneben(); });
ton.addEventListener('ended', () => { if (z.repeat === 'track') { ton.currentTime = 0; ton.play(); return; } weiter(true); });
const misch = (l, erst) => { const a = l.filter(x => x !== erst); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return erst ? [erst, ...a] : a; };
/** liste: Titel, o: { uri: Startitel, pos, shuffle, ctx: Album, dann: was danach kommt } */
export function start(liste, o = {}) {
  const l = liste.filter(u => titelVon(u)); if (!l.length) throw new Error('Diese Dateien finde ich gerade nicht.');
  if (o.shuffle !== undefined) z.shuffle = o.shuffle; const erst = o.uri && l.includes(o.uri) ? o.uri : null;
  Object.assign(z, { an: true, urspr: l, liste: z.shuffle ? misch(l, erst) : l, ctx: o.ctx || null, dann: o.dann || null, ort: 0, fehl: 0 }); z.i = Math.max(0, z.liste.indexOf(erst)); lade(o.pos);
}
/** Eingereihte Titel gehen vor, danach läuft die Liste weiter */
function weiter(vonSelbst) {
  const n = naechster(); z.ort = 0;
  if (typeof n === 'function') { const l = z.liste.slice(z.i + 1), c = z.ctx, d = z.dann; return n(l.length || d ? () => l.length ? start(l, { ctx: c, dann: d, shuffle: false }) : d() : null); }
  if (n) z.liste.splice(z.i + 1, 0, n);
  if (z.i < z.liste.length - 1) { z.i++; return lade(); }
  if (z.dann) { const d = z.dann; return d(); }
  if (z.repeat === 'context') { z.i = 0; return lade(); }
  z.will = false; ton.pause(); ton.currentTime = 0; if (vonSelbst || z.i) z.i = 0; stelle = 0; const t = titelVon(uri()); zeig({ track: t, playing: false, pos: 0 }); if (t) ton.src = orte(uri())[0] || '';
}
export const vor = () => weiter(false);
export function zurueck() { if (ton.currentTime > 3 || !z.i) { ton.currentTime = 0; return zeig({ pos: 0 }); } z.i--; z.ort = 0; lade(); }
export function toggle() { if (z.will && !ton.paused) { z.will = false; ton.pause(); return zeig({ playing: false }); } z.will = true; if (!ton.getAttribute('src') || ton.error) return lade(ton.currentTime * 1000); ton.play().catch(() => daneben()); zeig({ playing: true }); }
export function springe(ms) { if (ton.readyState) ton.currentTime = ms / 1000; else stelle = ms / 1000; zeig({ pos: ms }); }
export function zuTitel(n) { const l = rest(), u = l[n]; if (!u) return; z.i += n + 1; z.ort = 0; lade(); }
export function einreihen(l, gleich) { z.liste.splice(gleich ? z.i + 1 : z.liste.length, 0, ...l); }
export function mischen() { z.shuffle = !z.shuffle; const u = uri(); z.liste = z.shuffle ? misch(z.urspr.includes(u) ? z.urspr : [u, ...z.urspr], u) : z.urspr.includes(u) ? z.urspr : [u, ...z.urspr]; z.i = Math.max(0, z.liste.indexOf(u)); zeig(); }
export function wiederhole(r) { z.repeat = r; zeig(); }
export const laut = v => { if (!IS_IOS) ton.volume = Math.max(0, Math.min(1, v / 100)); };
/** Spotify oder das Radio übernimmt */
export function aus() { if (!z.an) return; clearTimeout(wache); z.an = false; z.will = false; ton.pause(); ton.removeAttribute('src'); ton.load(); sperre(null); }
/** Anzeige und Tasten auf Sperrbildschirm und Tastatur */
function sperre(t) {
  const m = navigator.mediaSession; if (!m) return;
  try {
    m.metadata = t ? new MediaMetadata({ title: t.name, artist: t.artists[0].name, album: t.album.name, artwork: t.img ? [{ src: t.img }] : [] }) : null;
    for (const [k, f] of [['play', () => { if (!z.will || ton.paused) toggle(); }], ['pause', () => { if (z.will) toggle(); }], ['nexttrack', () => vor()], ['previoustrack', () => zurueck()], ['seekto', e => springe(e.seekTime * 1000)]]) m.setActionHandler(k, t ? f : null);
  } catch { /* ältere Browser kennen einzelne Tasten nicht */ }
}
