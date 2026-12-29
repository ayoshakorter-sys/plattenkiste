// Radio-Wiedergabe: Live-Sender über ein eigenes Tonelement, Sendungen aus dem Archiv über den eingebetteten SoundCloud-Player.
// Läuft neben Spotify. app.js sorgt dafür, dass immer nur eins von beiden zu hören ist.
import { IS_APP, IS_IOS } from './config.js';
import { sender, meineSender, laeuft, erkenne, platz, sichern, behalte } from './sender.js';

export const funk = { on: false, art: '', id: '', name: '', st: null, ep: null, playing: false, laedt: false, tipp: false, fehler: '', jetzt: null, titel: null, pos: 0, ms: 0, seit: 0, vol: +(localStorage.getItem('pk.vol') ?? 80) };
/** Was in dieser Sitzung auf welchem Sender lief */
export const gehoert = new Map();
let tell = () => {}, nurPos = () => {}, will = false, lauf = 0, versuch = 0, retry, poll;
export const onFunk = (f, g) => { tell = f; nurPos = g; };
const setze = o => { Object.assign(funk, o); tell(); };

// ---------- Live ----------
const ton = new Audio(); ton.preload = 'none';
const los = () => { will = true; ton.src = funk.st.u; if (!IS_IOS) ton.volume = funk.vol / 100; ton.play().catch(e => { if (e.name === 'NotAllowedError') { will = false; setze({ playing: false, laedt: false, fehler: 'Tippe noch einmal auf Wiedergabe.' }); } }); };
const still = () => { will = false; clearTimeout(retry); ton.pause(); if (ton.hasAttribute('src')) { ton.removeAttribute('src'); ton.load(); } };
function nochmal() {
  if (!will || funk.art !== 'live') return; clearTimeout(retry);
  if (++versuch > 3) { still(); return setze({ playing: false, laedt: false, fehler: `${funk.name} ist gerade nicht zu erreichen.` }); }
  setze({ playing: false, laedt: true }); retry = setTimeout(() => { if (will) los(); }, 1500 * versuch);
}
ton.addEventListener('playing', () => { if (!will) return; versuch = 0; setze({ playing: true, laedt: false, fehler: '' }); });
ton.addEventListener('waiting', () => { if (will && funk.playing) setze({ laedt: true }); });
ton.addEventListener('timeupdate', () => { if (will && funk.laedt && funk.playing) setze({ laedt: false }); });
ton.addEventListener('error', () => { if (ton.hasAttribute('src')) nochmal(); }); ton.addEventListener('ended', nochmal);
ton.addEventListener('pause', () => { if (will && ton.paused && !ton.ended && !ton.error) { will = false; setze({ playing: false, laedt: false }); } }); // Anruf, Kopfhörer raus, Sperrbildschirm
/** Laufenden Titel nachsehen, solange der Sender spielt */
async function horch() {
  clearTimeout(poll); const me = lauf, s = funk.st; if (!funk.on || funk.art !== 'live') return;
  if (will) {
    const r = await laeuft(s).catch(() => null); if (me !== lauf) return; const alt = funk.jetzt?.titel?.text, t = r?.titel; funk.jetzt = r;
    if (t?.text && t.text !== alt) { funk.titel = null; const l = gehoert.get(s.i) || [], x = { ...t, t: Date.now() }; if (l[0]?.text !== t.text) { gehoert.set(s.i, [x, ...l].slice(0, 60)); } tell(); const k = await erkenne(t); if (me !== lauf) return; if (k) { x.fund = k; if (funk.jetzt?.titel?.text === t.text) funk.titel = k; } } else if (!t) funk.titel = null;
    tell(); sperre();
  }
  poll = setTimeout(horch, 25000);
}
export function live(s) {
  if (funk.on && funk.id === s.i) return funk.playing || funk.laedt ? undefined : toggle();
  weg(); lauf++; versuch = 0; Object.assign(funk, { on: true, art: 'live', id: s.i, name: s.n, st: s, ep: null, playing: false, laedt: true, fehler: '', jetzt: null, titel: null, pos: 0, ms: 0, seit: Date.now() });
  if (s.h && !ton.canPlayType('application/vnd.apple.mpegurl')) return setze({ laedt: false, fehler: 'Diesen Sender spielt nur Safari oder die Mac-App.' });
  los(); tell(); sperre(); poll = setTimeout(horch, 1200); behalte(s); merkZuletzt({ k: 's', id: s.i });
}

// ---------- Archiv ----------
const SC = 'https://w.soundcloud.com/player/'; let box, bild, da = false, start = 0, warte, gemeldet = 0;
const sag = (method, value) => bild?.contentWindow?.postMessage(JSON.stringify({ method, value }), SC);
/** Ältere Mac-Apps lassen fremde Fenster nicht zu */
export const kannArchiv = (() => { let p; return () => p ||= !IS_APP ? Promise.resolve(true) : window.webkit.messageHandlers.pk.postMessage({ cmd: 'frames' }).then(() => true, () => false); })();
function rahmen(url) {
  if (!box) { box = document.createElement('div'); box.id = 'funkbox'; document.body.append(box); }
  da = false; bild = document.createElement('iframe'); bild.allow = 'autoplay; encrypted-media'; bild.title = 'SoundCloud-Player';
  bild.src = SC + '?' + new URLSearchParams({ url, auto_play: 'true', hide_related: 'true', show_comments: 'false', show_reposts: 'false', show_teaser: 'false', visual: 'false', buying: 'false', sharing: 'false', download: 'false' });
  const p = document.createElement('p'); p.textContent = 'Tippe hier auf den Abspielknopf von SoundCloud. Danach steuerst du alles wieder in Plattenkiste.'; box.replaceChildren(p, bild); box.className = '';
}
const zeig = on => { box?.classList.toggle('zeig', on); if (funk.tipp !== on) setze({ tipp: on }); };
addEventListener('message', e => {
  if (!bild || e.source !== bild.contentWindow || e.origin !== 'https://w.soundcloud.com') return; let d; try { d = JSON.parse(e.data); } catch { return; } const v = d.value;
  if (d.method === 'ready') {
    if (!da) { da = true; for (const x of ['play', 'pause', 'finish', 'playProgress', 'error']) sag('addEventListener', x); if (!IS_IOS) sag('setVolume', funk.vol); sag('getDuration'); if (will) sag('play'); clearTimeout(warte); warte = setTimeout(() => { if (will && !funk.playing) { setze({ laedt: false }); zeig(true); } }, 4500); }
  } else if (d.method === 'getDuration') { if (v > 0) setze({ ms: v }); }
  else if (d.method === 'play') { will = true; clearTimeout(warte); if (start) { sag('seekTo', start); funk.pos = start; start = 0; } if (!funk.ms) sag('getDuration'); setze({ playing: true, laedt: false, fehler: '' }); zeig(false); }
  else if (d.method === 'pause') { if (funk.playing) { will = false; setze({ playing: false }); merkPos(); } }
  else if (d.method === 'finish') { will = false; funk.pos = 0; setze({ playing: false }); merkPos(); }
  else if (d.method === 'playProgress' && v) { if (start) return; const p = v.currentPosition; if (Number.isFinite(p)) { const alt = jetztTitel(); funk.pos = p; if (!funk.playing && will) setze({ playing: true, laedt: false }); if (jetztTitel() !== alt) tell(); else nurPos(); if (Date.now() - gemeldet > 15000) merkPos(); } }
  else if (d.method === 'error') { will = false; clearTimeout(warte); setze({ playing: false, laedt: false, fehler: 'SoundCloud spielt diese Folge hier nicht ab.' }); }
});
/** ep: Folge aus js/nts.js, at: Stelle in Millisekunden */
export async function folge(ep, at) {
  const id = `${ep.a}/${ep.e}`, alt = platz.zuletzt.find(x => x.k === 'f' && x.id === id);
  if (funk.on && funk.id === id && !funk.fehler) { if (at !== undefined) return springe(at, true); return funk.playing || funk.laedt ? undefined : toggle(); }
  if (!ep.u) throw new Error('Zu dieser Folge gibt es bei NTS keinen Ton zum Nachhören.');
  weg(); lauf++; start = at ?? (alt?.pos > 20000 ? alt.pos : 0); will = true; Object.assign(funk, { on: true, art: 'folge', id, name: ep.n, st: null, ep, playing: false, laedt: true, fehler: '', jetzt: null, titel: null, pos: start, ms: alt?.ms || 0, seit: Date.now() }); tell();
  rahmen(ep.u); merkZuletzt({ k: 'f', id, n: ep.n, b: ep.klein || ep.b, d: ep.d, pos: start, ms: funk.ms });
}
/** Welcher Titel der Liste läuft an dieser Stelle? -1: keiner oder ohne Zeiten */
export const jetztTitel = () => { const l = funk.ep?.t || []; let n = -1; if (funk.art === 'folge') l.forEach((t, i) => { if (t.at !== null && t.at * 1000 <= funk.pos + 500) n = i; }); return n; };

// ---------- Gemeinsames ----------
function weg() { still(); clearTimeout(poll); clearTimeout(warte); if (funk.art === 'folge' && funk.on) merkPos(); if (bild) { box.replaceChildren(); box.className = ''; bild = null; } funk.tipp = false; }
export function stop() { if (!funk.on) return; weg(); lauf++; Object.assign(funk, { on: false, art: '', id: '', st: null, ep: null, playing: false, laedt: false, fehler: '', jetzt: null, titel: null }); sperre(); tell(); }
/** Spotify fängt an: Radio anhalten, die Stelle bleibt gemerkt */
export const pause = () => { if (funk.on && (funk.playing || funk.laedt)) toggle(); };
export function toggle() {
  if (!funk.on) return;
  if (funk.art === 'live') { if (will) { still(); return setze({ playing: false, laedt: false }); } versuch = 0; setze({ laedt: true, fehler: '' }); los(); funk.seit = Date.now(); poll = setTimeout(horch, 1200); return; }
  if (funk.fehler) return; funk.seit = Date.now();
  if (will && !funk.tipp) { will = false; sag('pause'); clearTimeout(warte); setze({ playing: false, laedt: false }); merkPos(); } else { will = true; sag('play'); setze({ laedt: true }); warte = setTimeout(() => { if (will && !funk.playing) { setze({ laedt: false }); zeig(true); } }, 3500); }
}
export function springe(ms, an) { if (funk.art !== 'folge') return; ms = Math.max(0, funk.ms ? Math.min(ms, funk.ms - 2000) : ms); if (da && !start) sag('seekTo', ms); else start = ms; if (an && !will) toggle(); setze({ pos: ms }); }
/** Vor und zurück: beim Sender der nächste gemerkte, in einer Sendung der nächste Titel */
export function weiter(d) {
  if (funk.art === 'live') { const l = meineSender(), i = l.findIndex(s => s.i === funk.id); if (!l.length || (l.length === 1 && i === 0)) throw new Error('Merk dir noch einen Sender, dann springst du hier zwischen ihnen.'); return live(l[(i < 0 ? 0 : i + d + l.length) % l.length]); }
  const l = (funk.ep.t || []).filter(t => t.at !== null), i = l.findLastIndex(t => t.at * 1000 <= funk.pos + 500); if (l.length < 2) return springe(funk.pos + d * 60000);
  const z = d > 0 ? l[i + 1] : funk.pos - (l[i]?.at || 0) * 1000 > 5000 ? l[i] : l[i - 1]; return springe(z ? z.at * 1000 : d > 0 ? funk.pos + 60000 : 0);
}
export function laut(v) { funk.vol = Math.max(0, Math.min(100, Math.round(v))); localStorage.setItem('pk.vol', funk.vol); if (!IS_IOS) ton.volume = funk.vol / 100; sag('setVolume', funk.vol); tell(); }

// ---------- Zuletzt gehört, mit Stelle ----------
function merkZuletzt(x) { platz.zuletzt = [{ ...x, t: Date.now() }, ...platz.zuletzt.filter(y => y.k !== x.k || y.id !== x.id)].slice(0, 40); sichern().catch(() => {}); }
function merkPos() { gemeldet = Date.now(); const x = platz.zuletzt.find(y => y.k === 'f' && y.id === funk.id); if (!x) return; Object.assign(x, { pos: funk.ms && funk.pos > funk.ms - 60000 ? 0 : Math.round(funk.pos), ms: funk.ms, t: Date.now() }); sichern().catch(() => {}); }
addEventListener('pagehide', () => { if (funk.art === 'folge') merkPos(); });

/** Anzeige und Tasten auf dem Sperrbildschirm. Bei Sendungen macht das SoundCloud selbst */
function sperre() {
  const m = navigator.mediaSession; if (!m) return; const an = funk.on && funk.art === 'live';
  try {
    m.metadata = an ? new MediaMetadata({ title: funk.titel?.title || funk.jetzt?.titel?.text || funk.jetzt?.sendung || funk.name, artist: funk.titel ? `${funk.titel.artist} · ${funk.name}` : funk.name, artwork: [funk.titel?.img, funk.st.b].filter(Boolean).map(src => ({ src })) }) : null;
    for (const [k, f] of [['play', () => { if (!will) toggle(); }], ['pause', () => { if (will) toggle(); }], ['stop', () => { if (will) toggle(); }], ['nexttrack', () => { try { weiter(1); } catch { /* nur einer gemerkt */ } }], ['previoustrack', () => { try { weiter(-1); } catch { /* nur einer gemerkt */ } }]]) m.setActionHandler(k, an ? f : null);
  } catch { /* ältere Browser kennen einzelne Tasten nicht */ }
}
