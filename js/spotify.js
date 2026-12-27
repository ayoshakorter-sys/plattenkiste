import { CLIENT_ID, REDIRECT, SCOPES, IS_APP } from './config.js';
import { sleep } from './util.js';

const KEY = 'pk.token';
const read = () => JSON.parse(localStorage.getItem(KEY) || 'null');
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const loggedIn = () => !!read();
export const forget = () => localStorage.removeItem(KEY);

export async function login() {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(64))), state = (IS_APP ? 'app.' : '') + b64(crypto.getRandomValues(new Uint8Array(16)));
  localStorage.setItem('pk.pkce', JSON.stringify({ verifier, state }));
  const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const url = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
    client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES, state, code_challenge_method: 'S256', code_challenge: challenge,
  });
  if (IS_APP) await window.webkit.messageHandlers.pk.postMessage({ cmd: 'open', url }); // Login im normalen Browser
  else location.href = url;
}

async function tokenRequest(params) {
  const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', body: new URLSearchParams({ client_id: CLIENT_ID, ...params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error_description || `Anmeldung fehlgeschlagen (${r.status})`), { code: j.error });
  localStorage.setItem(KEY, JSON.stringify({ access: j.access_token, refresh: j.refresh_token || params.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000 }));
}

/** Verarbeitet die Rückkehr vom Spotify-Login. */
export async function handleRedirect() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return;
  const saved = JSON.parse(localStorage.getItem('pk.pkce') || 'null');
  localStorage.removeItem('pk.pkce');
  history.replaceState(null, '', REDIRECT + '#/albums');
  if (q.has('error')) throw new Error('Spotify-Anmeldung abgebrochen.');
  if (!saved || saved.state !== q.get('state')) throw new Error('Anmeldung ungültig, bitte noch einmal versuchen.');
  await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT, code_verifier: saved.verifier });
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
      if (e.code === 'invalid_grant') { forget(); window.dispatchEvent(new Event('pk:logout')); e.auth = true; }
      throw e;
    } finally { refreshing = null; }
  })();
  await refreshing;
  return read().access;
}

/** Aufruf der Spotify Web API. body wird als JSON gesendet. */
export async function api(path, { method = 'GET', body, tries = 0 } = {}) {
  const url = path.startsWith('http') ? path : 'https://api.spotify.com/v1' + path;
  if (!url.startsWith('https://api.spotify.com/')) throw new Error('Unerwartete Adresse');
  const r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + await token(), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  if (r.status === 401 && tries < 1) { await token(true); return api(path, { method, body, tries: tries + 1 }); }
  if (r.status === 429) {
    const wait = +(r.headers.get('Retry-After') || 5);
    if (wait <= 20 && tries < 4) { await sleep((wait + 1) * 1000); return api(path, { method, body, tries: tries + 1 }); }
    throw Object.assign(new Error(`Spotify bremst gerade. Bitte in ${Math.ceil(wait / 60)} Min. erneut versuchen.`), { status: 429 });
  }
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch { /* manche Antworten sind leer */ }
  if (!r.ok) throw Object.assign(new Error(j?.error?.message || `Spotify-Fehler ${r.status}`), { status: r.status, reason: j?.error?.reason });
  return j;
}

export async function all(path, onPage) {
  const out = [];
  for (let next = path; next;) { const p = await api(next); out.push(...p.items); onPage?.(out.length, p.total); next = p.next; }
  return out;
}
