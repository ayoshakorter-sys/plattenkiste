import { clientId, OWN, REDIRECT, SCOPES, IS_APP } from './config.js';
import { sleep } from './util.js';

const KEY = 'pk.token';
const read = () => JSON.parse(localStorage.getItem(KEY) || 'null');
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const loggedIn = () => !!read();
/** Hat die Anmeldung diese Erlaubnis? Ältere Anmeldungen kennen neu dazugekommene noch nicht. */
export const may = s => (read()?.scope || '').split(' ').includes(s);
export const forget = () => localStorage.removeItem(KEY);
// ---- Spotify beendet jede Anmeldung nach sechs Monaten, Verlängern geht nur mit einer neuen. Wann, verrät es nicht, deshalb merkt sich die App den Tag selbst ----
const SEIT = 'pk.seit', ENDE = 'pk.ende', PRUEF = 'pk.pruef', ANFANG = Date.parse('2026-12-27T11:00:00Z'); // älter als die App selbst kann keine Anmeldung sein
/** { bis: Zeitpunkt, tage: so viele noch } oder null, wenn niemand angemeldet ist */
export function anmeldung() { if (!loggedIn()) return null; const d = new Date(+localStorage.getItem(SEIT) || ANFANG); d.setMonth(d.getMonth() + 6); d.setDate(d.getDate() - 1); return { bis: +d, tage: Math.floor((d - Date.now()) / 864e5) }; }
/** Die Anmeldung ist abgelaufen, aber die Sammlung liegt noch auf dem Gerät und bleibt sichtbar */
export const abgelaufen = () => !loggedIn() && !!localStorage.getItem(ENDE);
export const neuAngemeldet = () => !!localStorage.getItem(PRUEF), geprueft = () => localStorage.removeItem(PRUEF);

export async function login() {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(64))), state = (IS_APP ? 'app.' : '') + b64(crypto.getRandomValues(new Uint8Array(16)));
  localStorage.setItem('pk.pkce', JSON.stringify({ verifier, state }));
  const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const url = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
    client_id: clientId(), response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES, state, code_challenge_method: 'S256', code_challenge: challenge,
  });
  if (IS_APP) await window.webkit.messageHandlers.pk.postMessage({ cmd: 'open', url }); // Login im normalen Browser
  else location.href = url;
}

async function tokenRequest(params) {
  const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', body: new URLSearchParams({ client_id: clientId(), ...params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error_description || `Anmeldung fehlgeschlagen (${r.status})`), { code: j.error });
  localStorage.setItem(KEY, JSON.stringify({ access: j.access_token, refresh: j.refresh_token || params.refresh_token, scope: j.scope || '', exp: Date.now() + (j.expires_in - 60) * 1000 }));
}

/** Verarbeitet die Rückkehr vom Spotify-Login. */
export async function handleRedirect() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return;
  const saved = JSON.parse(localStorage.getItem('pk.pkce') || 'null');
  localStorage.removeItem('pk.pkce');
  history.replaceState(null, '', REDIRECT + '#/home');
  if (q.has('error')) throw new Error('Spotify-Anmeldung abgebrochen.');
  if (!saved || saved.state !== q.get('state')) throw new Error('Anmeldung ungültig, bitte noch einmal versuchen.');
  await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT, code_verifier: saved.verifier });
  localStorage.setItem(SEIT, Date.now()); localStorage.setItem(PRUEF, '1'); localStorage.removeItem(ENDE);
}

let refreshing;
export async function token(force = false) {
  const t = read();
  if (!t) throw Object.assign(new Error('Nicht angemeldet'), { auth: true });
  if (!force && t.exp > Date.now()) return t.access;
  refreshing ||= (async () => {
    const job = async () => {
      const now = read(); // ein anderer Tab war evtl. schneller
      if (now && now.access !== t.access && now.exp > Date.now()) return;
      await tokenRequest({ grant_type: 'refresh_token', refresh_token: (now || t).refresh });
    };
    try { await (navigator.locks ? navigator.locks.request('pk.refresh', job) : job()); }
    catch (e) {
      if (e.code === 'invalid_grant') { forget(); localStorage.setItem(ENDE, Date.now()); window.dispatchEvent(new Event('pk:logout')); e.auth = true; }
      throw e;
    } finally { refreshing = null; }
  })();
  await refreshing;
  return read().access;
}

// Spotify zählt alle Anfragen eines Entwicklerkontos zusammen (Mac und iPhone) und bremst bei zu vielen. Deshalb:
// Klicks haben Vorrang, Hintergrundarbeit (bg) läuft einzeln in den Pausen und hört bei einer Bremse sofort auf.
const PAUSE = 'pk.pause', lim = { fg: 0, bg: 0, sync: 0, step: 0, ...JSON.parse(localStorage.getItem(PAUSE) || '{}') };
let active = 0, lastFg = 0, bgLine = Promise.resolve();
const running = new Map();
export const paused = () => Date.now() < lim.bg;
/** Der Abgleich zwischen den Geräten ruht nur kurz. Ist das Kontingent einer Gruppe leer, betrifft ihn das nur dort */
export const resting = () => Date.now() < lim.sync;
// Spotify führt getrennte Kontingente für Gruppen von Anfragen. Ist eins leer, wird nur diese Gruppe eine Weile nicht gefragt.
const group = url => { const p = new URL(url).pathname.replace('/v1/', ''); return p.startsWith('me/player') ? 'player' : p.startsWith('artists/') && p.endsWith('/albums') ? 'artist-albums' : p.split('/').slice(0, p.startsWith('me/') ? 2 : 1).join('/') + (url.includes('ids=') ? '-many' : ''); };
const shut = JSON.parse(localStorage.getItem('pk.shut') || '{}');
/** Tagesbudget für Hintergrundarbeit; Anfragen mit vielen Nummern zählen pro Nummer */
const BUDGET = 80;
function spend(url) {
  const day = new Date().toDateString(), b = JSON.parse(localStorage.getItem('pk.used') || '{}'), n = (b.day === day ? b.n : 0) + (new URL(url).searchParams.get('ids')?.split(',').length || 1);
  if (n > BUDGET) return false;
  localStorage.setItem('pk.used', JSON.stringify({ day, n })); return true;
}
/** Hat Spotify Playlists in den letzten zwölf Stunden wegen eines leeren Kontingents abgelehnt? Dann geht nur noch das Wichtigste dorthin */
export const knapp = () => Date.now() - (+localStorage.getItem('pk.knapp') || 0) < 432e5;
const limited = until => { const m = Math.ceil((until - Date.now()) / 60000); return Object.assign(new Error(until > Date.now() ? `Spotify macht gerade Pause, in etwa ${m} Min. geht es weiter.` : 'Spotify macht gerade kurz Pause.'), { status: 429, until: until > Date.now() ? until : Date.now() + 20000 }); };
const offline = () => Object.assign(new Error('Keine stabile Verbindung zu Spotify. Bitte gleich noch einmal versuchen.'), { offline: true });
async function calm(sync) {
  for (let i = 0; i < 40 && (active || Date.now() - lastFg < 1200); i++) await sleep(250);
  if (sync ? resting() : paused()) throw limited(sync ? lim.sync : 0);
  await sleep(250);
}

/** Aufruf der Spotify Web API. body wird als JSON gesendet. bg: Hintergrundarbeit, lässt Klicks den Vortritt. */
export function api(path, { method = 'GET', body, bg } = {}) {
  const url = path.startsWith('http') ? path : 'https://api.spotify.com/v1' + path;
  if (!url.startsWith('https://api.spotify.com/')) return Promise.reject(new Error('Unerwartete Adresse'));
  const go = () => request(url, method, body, bg);
  const start = () => { if (!bg) return go(); const p = bgLine.then(async () => { await calm(bg === 'sync'); if (bg !== 'sync' && !spend(url)) throw limited(0); return go(); }); bgLine = p.catch(() => {}); return p; };
  if (method !== 'GET') return start();
  const k = (bg ? 'bg ' : '') + url; // gleiche Anfrage nicht doppelt stellen
  if (!running.has(k)) running.set(k, start().finally(() => running.delete(k)));
  return running.get(k);
}
async function request(url, method, body, bg) {
  const read = method === 'GET', g = group(url);
  for (let tries = 0, fresh = false; ; tries++) {
    // Auch Änderungen warten eine Bremse ab: jeder weitere Versuch würde sie nur verlängern
    if ((read || g !== 'player') && Date.now() < lim.fg) throw limited(lim.fg);
    if (g !== 'player' && shut[g]?.until > Date.now()) throw Object.assign(limited(shut[g].until), { voll: true });
    const access = await token().catch(e => { throw e instanceof TypeError ? offline() : e; });
    let r, txt;
    if (!bg) { active++; lastFg = Date.now(); }
    count(g, url);
    try {
      r = await fetch(url, { method, signal: AbortSignal.timeout(read ? 12000 : 20000), headers: { Authorization: 'Bearer ' + access, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
      txt = await r.text();
    } catch { if (read && tries < 1) { await sleep(600); continue; } throw offline(); }
    finally { if (!bg) { active--; lastFg = Date.now(); } }
    if (r.status === 401 && !fresh) { fresh = true; await token(true); continue; }
    let j = null; try { j = JSON.parse(txt); } catch { /* manche Antworten sind leer */ }
    if (r.status === 429) {
      // Retry-After ist im Browser meist nicht lesbar, dann wird die Pause selbst geschätzt und jedes Mal verdoppelt
      const quota = (j?.error?.reason || j?.reason) === 'QUOTA_EXCEEDED', after = +r.headers.get('Retry-After') || 0;
      if (!quota) lim.sync = Date.now() + Math.max(after * 1000, 45000);
      if (!paused()) lim.bg = Date.now() + Math.max(after * 1000, quota ? 36e5 : Math.min(18e5, 6e4 * 2 ** lim.step++));
      if (quota || tries >= 2) { const n = Math.min(5, (shut[g]?.n || 0) + 1); shut[g] = { n, until: Date.now() + (after * 1000 || (quota ? 12e4 : 3e4) * 2 ** (n - 1)) }; localStorage.setItem('pk.shut', JSON.stringify(shut)); if (quota && /playlists/.test(g)) localStorage.setItem('pk.knapp', String(Date.now())); }
      else if (after > 5) lim.fg = Date.now() + after * 1000;
      localStorage.setItem(PAUSE, JSON.stringify(lim));
      if (!bg && !quota && after <= 5 && tries < 2) { await sleep(1000 * Math.max(after, 1 + tries * 2)); continue; }
      throw Object.assign(limited(shut[g]?.until || lim.fg), { voll: shut[g]?.until > Date.now() });
    }
    if (r.ok && shut[g]) { delete shut[g]; localStorage.setItem('pk.shut', JSON.stringify(shut)); }
    // Anmelden klappt bei Spotify auch ohne Freischaltung, erst danach kommt die Absage
    if (r.status === 403 && /not (be )?registered/i.test(txt)) { forget(); localStorage.removeItem(OWN); const m = 'Dieses Spotify-Konto passt nicht zu dieser Client ID. Melde dich mit dem Konto an, mit dem du sie angelegt hast.'; window.dispatchEvent(new CustomEvent('pk:logout', { detail: m })); throw Object.assign(new Error(m), { auth: true, status: 403 }); }
    if (r.status === 403 && g !== 'player' && /premium/i.test(txt)) throw Object.assign(new Error('Spotify verlangt dafür ein Premium-Konto.'), { status: 403 });
    if (!r.ok) throw Object.assign(new Error(j?.error?.message || `Spotify-Fehler ${r.status}`), { status: r.status, reason: j?.error?.reason });
    if (bg && lim.step) { lim.step = 0; localStorage.setItem(PAUSE, JSON.stringify(lim)); }
    return j;
  }
}

/** Name und Bild zu einem Spotify-Link aus Spotifys offener Vorschau (oEmbed). Zählt nicht zum Kontingent. */
export const preview = async (type, id) => await look(type, id) || null;
/** Wie preview, aber false, wenn es die Nummer nicht mehr gibt */
export async function look(type, id) {
  if (!/^\w+$/.test(id)) return false;
  const r = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent(`https://open.spotify.com/${type}/${id}`), { signal: AbortSignal.timeout(8000) }).catch(() => null); if (r?.status === 404) return false; const j = r?.ok ? await r.json().catch(() => null) : null;
  return j?.title ? { name: j.title, img: /^https:/.test(j.thumbnail_url || '') ? j.thumbnail_url : '' } : null;
}
/** Verbrauch von heute je Bereich, zum Nachsehen in den Einstellungen */
function count(g, url) {
  const day = new Date().toDateString(), c = JSON.parse(localStorage.getItem('pk.count') || '{}'), n = c.day === day ? c.n : {};
  const q = new URL(url).searchParams; n[g] = (n[g] || 0) + ((q.get('ids') || q.get('uris'))?.split(',').length || 1); localStorage.setItem('pk.count', JSON.stringify({ day, n }));
}
export const usage = () => { const c = JSON.parse(localStorage.getItem('pk.count') || '{}'); return c.day === new Date().toDateString() ? c.n : {}; };

export async function all(path, opts) {
  const out = [];
  for (let next = path; next;) { const p = await api(next, opts); out.push(...p.items); next = p.next; }
  return out;
}
