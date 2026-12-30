// Abgleich zwischen den Geräten über einen eigenen Speicher: ein Ordner in Dropbox oder der Musikserver auf der Synology (js/eigen.js).
// Kleine Texte: „merkzettel“ (Änderungen an Crates, Favoriten, Bewertungen, Labels, Terminen, Notizen), „listen“ (Stand der Crates, damit nicht
// jedes Gerät Spotify fragen muss), „verlauf“, dazu „tempo“ und „neuheiten“, damit nur ein Gerät die Arbeit macht. Bei jedem Eintrag gilt die jüngste Änderung. Spotify bekommt weiter eine Kopie, sobald es sie annimmt.
import { DROPBOX, REDIRECT, IS_APP } from './config.js';
import * as L from './library.js';
import { hist, merge } from './history.js';
import { ueberWolke, vermerk, nimmVermerk } from './verlauf.js';
import { notes, onNote } from './notes.js';
import { nasDa, ruf, istEigen, nimmWahl, eigen } from './eigen.js';
import * as Tempo from './tempo.js';
import * as Neu from './discover.js';
import { db } from './util.js';

const NEU = 'pk.wolke.neu', ORT = 'pk.wolke', TOK = 'pk.dropbox', KEY = 'pk.dropbox.key', TAG = 864e5;
export const wolke = { ort: localStorage.getItem(ORT) || '', at: 0, fehler: '', busy: false };
let zettel = new Map(), revs = {}, dirty = new Set(), tell = () => {}, timer, lauf = null, nochmal = false;
export const an = () => !!wolke.ort;
export const onNeu = f => { tell = f; };
export const dropboxKey = () => localStorage.getItem(KEY) || DROPBOX;
const key = o => [o.k, o.c || '', o.id].join('|'), KENNT = new Set(['crate', 'fava', 'favr', 'favt', 'rate', 'label', 'merk', 'liste', 'notiz', 'gesehen', 'eig']);
const sichern = () => db.set('wolke', { zettel: [...zettel.values()], revs, dirty: [...dirty, ...Object.keys(spaeter)] }).catch(() => {});

// ---------- Dropbox: nur der eigene App-Ordner, Anmeldung ohne Secret (PKCE) ----------
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), tok = () => JSON.parse(localStorage.getItem(TOK) || 'null');
export async function dropboxAnmelden(k) {
  if (k) { if (!/^[a-z0-9]{10,20}$/.test(k)) throw new Error('Das ist kein App key. Er besteht aus etwa 15 kleinen Buchstaben und Ziffern.'); localStorage.setItem(KEY, k); }
  const v = b64(crypto.getRandomValues(new Uint8Array(64))), state = (IS_APP ? 'app.' : '') + 'dbx.' + b64(crypto.getRandomValues(new Uint8Array(16))); localStorage.setItem('pk.dbx', JSON.stringify({ v, state }));
  const url = 'https://www.dropbox.com/oauth2/authorize?' + new URLSearchParams({ client_id: dropboxKey(), response_type: 'code', redirect_uri: REDIRECT, state, token_access_type: 'offline', code_challenge_method: 'S256', code_challenge: b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))) });
  if (IS_APP) await window.webkit.messageHandlers.pk.postMessage({ cmd: 'open', url }); else location.href = url;
}
/** Rückkehr von Dropbox. Gibt true zurück, wenn die Adresse von dort kam */
export async function rueckkehr() {
  const q = new URLSearchParams(location.search), st = q.get('state') || ''; if (!/^(app\.)?dbx\./.test(st)) return false;
  const s = JSON.parse(localStorage.getItem('pk.dbx') || 'null'); localStorage.removeItem('pk.dbx'); history.replaceState(null, '', REDIRECT + '#/home');
  if (q.has('error')) throw new Error('Dropbox-Anmeldung abgebrochen.'); if (s?.state !== st) throw new Error('Dropbox-Anmeldung ungültig, bitte noch einmal versuchen.');
  await dbxToken({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT, code_verifier: s.v }); setzeOrt('dropbox'); return true;
}
async function dbxToken(p) {
  const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams({ client_id: dropboxKey(), ...p }), signal: AbortSignal.timeout(20000) }), j = await r.json().catch(() => ({}));
  if (!r.ok) { if (p.refresh_token && r.status === 400) { localStorage.removeItem(TOK); throw Object.assign(new Error('Dropbox möchte, dass du dich neu anmeldest.'), { neu: true }); } throw new Error('Dropbox-Anmeldung fehlgeschlagen: ' + (j.error_description || r.status)); }
  localStorage.setItem(TOK, JSON.stringify({ a: j.access_token, r: j.refresh_token || p.refresh_token, exp: Date.now() + (j.expires_in - 120) * 1000 }));
}
async function dbx(host, was, arg, body, nochmal) { // host: api oder content
  let t = tok(); if (!t) throw Object.assign(new Error('Dropbox ist nicht verbunden.'), { neu: true }); if (t.exp < Date.now()) { await dbxToken({ grant_type: 'refresh_token', refresh_token: t.r }); t = tok(); }
  const inhalt = host === 'content', H = { authorization: 'Bearer ' + t.a, ...(inhalt ? { 'dropbox-api-arg': JSON.stringify(arg) } : { 'content-type': 'application/json' }), ...(body !== undefined && { 'content-type': 'application/octet-stream' }) };
  const r = await fetch(`https://${host}.dropboxapi.com/2/files/${was}`, { method: 'POST', headers: H, body: inhalt ? body : JSON.stringify(arg), signal: AbortSignal.timeout(30000) });
  if (r.status === 401 && !nochmal) { localStorage.setItem(TOK, JSON.stringify({ ...t, exp: 0 })); return dbx(host, was, arg, body, true); }
  if (r.status === 409) throw Object.assign(new Error('Dropbox: ' + (await r.json().catch(() => null))?.error_summary), { konflikt: true });
  if (!r.ok) throw new Error(`Dropbox antwortet nicht richtig (${r.status}).`); return r;
}
const inDropbox = {
  async staende() { const j = await (await dbx('api', 'list_folder', { path: '' })).json(); return Object.fromEntries(j.entries.filter(x => x['.tag'] === 'file' && /\.json$/.test(x.name)).map(x => [x.name.slice(0, -5), x.rev])); },
  lies: async n => (await dbx('content', 'download', { path: `/${n}.json` })).text(),
  schreib: async (n, text, rev) => (await (await dbx('content', 'upload', { path: `/${n}.json`, mode: rev ? { '.tag': 'update', update: rev } : 'add', mute: true }, new Blob([text]))).json()).rev,
};

// ---------- Sicherungen (js/sicherung.js): in Dropbox eine Datei je Tag, auf der Synology ein Text, der alle paar Tage neu geschrieben wird ----------
const SI = '/Sicherungen', fehlt = e => { if (e.konflikt) return null; throw e; };
export const kopien = {
  async liste() {
    if (wolke.ort === 'nas') return (await Promise.all(['Sicherung', 'Sicherung alt'].map(async n => { const k = /^(\d{4}-\d\d-\d\d)\n/.exec(await text(n)); return k && { id: n, tag: k[1] }; }))).filter(Boolean);
    const r = await dbx('api', 'list_folder', { path: SI }).catch(fehlt); return r ? (await r.json()).entries.map(x => ({ id: x.name, tag: /(\d{4}-\d\d-\d\d)\.json/.exec(x.name)?.[1] || '' })).filter(x => x.tag) : [];
  },
  /** Gepackt zurück, als Bytes */
  lies: async id => wolke.ort === 'nas' ? Uint8Array.from(atob((await text(id)).split('\n')[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)) : new Uint8Array(await (await dbx('content', 'download', { path: `${SI}/${id}` })).arrayBuffer()),
  async schreib(tag, bytes, id = `plattenkiste-${tag}.json.gz`) {
    if (wolke.ort !== 'nas') return void await dbx('content', 'upload', { path: `${SI}/${id}`, mode: 'overwrite', mute: true }, new Blob([bytes]));
    let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); await ruf('updatePlaylist', { playlistId: await platz(id, true), comment: `${tag}\n${b64s(s)}`, public: 'false' }, 60000);
  },
  weg: async id => { if (wolke.ort !== 'nas') await dbx('api', 'delete_v2', { path: `${SI}/${id}` }).catch(fehlt); },
};
const b64s = s => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// ---------- Synology: Navidrome merkt sich zu jeder Playlist einen Text. Leere, private Playlists dienen als Ablage ----------
const VOR = 'Plattenkiste ', IDS = 'pk.nas.ablage';
const platz = async (n, neu) => {
  const ids = JSON.parse(localStorage.getItem(IDS) || '{}'); if (ids[n]) return ids[n];
  const such = async () => ((await ruf('getPlaylists')).playlists?.playlist || []).filter(x => x.name === VOR + n).sort((a, b) => (a.created || '').localeCompare(b.created || '') || a.id.localeCompare(b.id))[0]?.id;
  let id = await such(); if (!id && neu) { await ruf('createPlaylist', { name: VOR + n }); await new Promise(r => setTimeout(r, 400)); id = await such(); } // legen zwei Geräte gleichzeitig an, nehmen beide die ältere
  if (id) localStorage.setItem(IDS, JSON.stringify({ ...JSON.parse(localStorage.getItem(IDS) || '{}'), [n]: id })); return id;
};
const text = async n => { const id = await platz(n); if (!id) return ''; try { return (await ruf('getPlaylist', { id }, 30000)).playlist?.comment || ''; } catch (e) { if (e.code === 70) { localStorage.removeItem(IDS); return ''; } throw e; } };
/** Navidrome kennt kein „nur wenn unverändert“. Darum trägt jeder Text eine Kennung, dieselbe steht daneben im Stand. Nach dem Schreiben wird gegengelesen:
    War ein anderes Gerät im selben Moment dran, gilt das als Konflikt, und die nächste Runde legt beides zusammen */
const aufNas = {
  staende: async () => Object.fromEntries(await Promise.all(Object.keys(DOKS).map(async n => [n, await text('Stand ' + n)]))),
  lies: async n => (await text(n)).replace(/^#\w+\n/, ''),
  async schreib(n, t, rev) {
    const stand = 'Stand ' + n, halt = () => { throw Object.assign(new Error('Inzwischen geändert'), { konflikt: true }); }; if ((await text(stand) || '') !== (rev || '')) halt();
    const neu = Math.random().toString(36).slice(2), leg = async (p, comment) => ruf('updatePlaylist', { playlistId: await platz(p, true), comment, public: 'false' }, 60000);
    await leg(n, `#${neu}\n${t}`); await leg(stand, neu); await new Promise(r => setTimeout(r, 250)); if (!(await text(n)).startsWith(`#${neu}\n`)) halt(); return neu;
  },
};
const lager = () => wolke.ort === 'nas' ? aufNas : inDropbox;
export function setzeOrt(o) { wolke.ort = o; wolke.fehler = ''; wolke.at = 0; o ? localStorage.setItem(ORT, o) : localStorage.removeItem(ORT); revs = {}; zettel.clear(); spiele.clear(); listen = {}; dirty = new Set(); if (o) localStorage.setItem(NEU, '1'); }
/** Neu verbunden: alles mitnehmen, was dieses Gerät schon weiß. Notizen gelten als alt, damit sie nichts Neueres überschreiben */
export async function saat() {
  if (!localStorage.getItem(NEU)) return; localStorage.removeItem(NEU); dirty = new Set(Object.keys(DOKS));
  for (const o of L.nachWolke()) zettel.set(key(o), schmal(o)); for (const [id, a] of Object.entries(notes.all)) zettel.set(`notiz||${id}`, { k: 'notiz', id, v: true, a, t: 1 }); for (const [id, o] of Object.entries(eigen.wahl)) zettel.set('eig||' + id, { k: 'eig', id, ...o }); await sichern();
}
export async function trennen() { setzeOrt(''); [TOK, IDS].forEach(k => localStorage.removeItem(k)); zettel.clear(); sichern(); }

// ---------- Inhalte ----------
const schmal = o => { const { busy, solo, n, nur, ...x } = o; return x; };
function mischZettel(l) { let n = 0; for (const o of l) { if (!KENNT.has(o?.k)) continue; const k = key(o), a = zettel.get(k); if (!a || o.t > a.t || (o.t === a.t && o.d && !a.d)) { zettel.set(k, o); n++; } } return n; }
/** Was Spotify seit Wochen kennt, muss hier nicht mehr stehen */
const aufraeumen = () => { const alt = Date.now() - 45 * TAG; for (const [k, o] of zettel) if ((o.d && o.d < alt) || (!o.v && o.t < Date.now() - 200 * TAG)) zettel.delete(k); };
const A = ['id', 'uri', 'name', 'artists', 'img', 'big', 'date', 'year', 'label', 'type', 'total'], T = ['uri', 'name', 'n', 'd', 'ms', 'artists', 'aid', 'pos'];
const packe = ({ p, t, items, raw }) => { const al = [], nr = new Map(); return { p, t, raw, it: items.map(x => { const a = x.album; let i = -1; if (a?.id) { i = nr.get(a.id) ?? -1; if (i < 0) { i = al.push(A.map(k => a[k] ?? null)) - 1; nr.set(a.id, i); } } return [i, ...T.map(k => x[k] ?? null)]; }), al }; };
const entpacke = ({ p, t, raw, it, al }) => { const as = al.map(v => ({ ...Object.fromEntries(A.map((k, i) => [k, v[i]])), added: '', tracks: null })); return { p, t, raw, items: it.map(([i, ...v]) => ({ ...Object.fromEntries(T.map((k, j) => [k, v[j]])), album: as[i] || null })) }; };
let listen = {}; // Playlist → gepackter Stand, so wie er im Speicher liegt
const zeile = x => [x.t, x.uri, x.name, x.ms, (x.artists || []).map(a => [a.id || '', a.name]), x.album?.id || '', x.album?.name || '', x.album?.total || 0, istEigen(x.uri) ? '' : x.img || ''], ausZeile = ([t, uri, name, ms, ar, id, al, total, img]) => ({ t, uri, name, ms, artists: ar.map(([i, n]) => ({ id: i, name: n })), album: { id, name: al, total }, img });
let spiele = new Map(); // Verlauf im Speicher: Zeit|Titel → Zeile
const DOKS = {
  merkzettel: {
    async rein(j) {
      for (const o of j.e || []) if (o.k === 'notiz' && o.t === 1 && o.a) { const x = zettel.get(key(o)); if (x?.t === 1 && x.a && !x.a.includes(o.a)) { x.a = o.a.includes(x.a) ? o.a : o.a + '\n' + x.a; x.t = 2; } } // zwei Geräte, zwei Notizen: beide behalten
      const n = mischZettel(j.e || []); await L.ueberholt(zettel); let m = await L.nimmListen([...zettel.values()].filter(o => o.k === 'liste'));
      for (const o of zettel.values()) if (o.k === 'notiz') m += await notes.nimm(o.id, o.v ? o.a : ''); const g = zettel.get('gesehen||n'); if (g) nimmVermerk(g.a); m += await nimmWahl([...zettel.values()].filter(o => o.k === 'eig'));
      if ([...zettel.values()].some(o => !(j.e || []).some(x => key(x) === key(o) && x.t >= o.t && (!o.d || x.d)))) dirty.add('merkzettel'); return n + m;
    },
    raus() { aufraeumen(); const g = vermerk(), a = zettel.get('gesehen||n'); if (g && a?.a !== g) zettel.set('gesehen||n', { k: 'gesehen', id: 'n', v: true, a: g, t: Date.now() }); return { v: 1, e: [...zettel.values()] }; },
  },
  listen: {
    async rein(j) { const l = Object.values(j.l || {}).filter(x => x?.p?.id), n = await L.nimmStand(l.map(entpacke)); listen = j.l || {}; return n; },
    raus() { const l = {}; for (const x of L.listenStand()) l[x.p.id] = packe(x); for (const [id, x] of Object.entries(listen)) if (L.lib.playlists.some(p => p.id === id) && !(l[id]?.t >= x.t)) l[id] = x; listen = l; return { v: 1, l }; },
  },
  tempo: { rein: j => Tempo.rein(j.z), raus: async () => ({ v: 1, z: await Tempo.raus() }) },
  neuheiten: { rein: j => Neu.nimm(j), raus: () => ({ v: 1, ...Neu.teilen() }) },
  verlauf: {
    async rein(j) { const l = j.h || []; l.forEach(z => spiele.set(z[0] + '|' + z[1], z)); const da = new Set(hist.list.map(x => x.t + '|' + x.uri)), neu = l.filter(z => !da.has(z[0] + '|' + z[1])).map(ausZeile); return neu.length && merge(neu) ? 1 : 0; },
    raus() { for (const x of hist.list) if (x.t > Date.now() - 60 * TAG) { const k = x.t + '|' + x.uri; if (!spiele.has(k) && ![...spiele.values()].some(z => z[1] === x.uri && Math.abs(z[0] - x.t) < 6e5)) spiele.set(k, zeile(x)); } const h = [...spiele.values()].filter(z => z[0] > Date.now() - 60 * TAG).sort((a, b) => b[0] - a[0]).slice(0, 2000); spiele = new Map(h.map(z => [z[0] + '|' + z[1], z])); return { v: 1, h }; },
  },
};
/** Eine Runde: holen, was sich geändert hat, einarbeiten, eigene Änderungen ablegen. Kam jemand dazwischen, noch einmal */
async function runde() {
  let neu = 0; const l = lager(), st = await l.staende();
  for (const n of Object.keys(DOKS)) if (st[n] && st[n] !== revs[n]) { const j = JSON.parse(await l.lies(n) || '{}'); if (j.v > 1) throw new Error('Ein anderes Gerät nutzt schon eine neuere Fassung der App. Bitte hier aktualisieren.'); neu += await DOKS[n].rein(j); revs[n] = st[n]; }
  for (const n of [...dirty]) { dirty.delete(n); try { revs[n] = await l.schreib(n, JSON.stringify(await DOKS[n].raus()), st[n]); } catch (e) { dirty.add(n); if (e.konflikt) { nochmal = true; continue; } throw e; } }
  return neu;
}
export const abgleich = () => !an() ? Promise.resolve(false) : lauf ||= (async () => {
  clearTimeout(timer); wolke.busy = true; let neu = 0, i = 0;
  try { do { nochmal = false; neu += await runde(); if (nochmal) await new Promise(r => setTimeout(r, 300 + Math.random() * 900)); } while (nochmal && ++i < 5); wolke.at = Date.now(); wolke.fehler = ''; return neu > 0; }
  catch (e) { wolke.fehler = e.name === 'TimeoutError' || e.name === 'TypeError' || e.nas ? (wolke.ort === 'nas' ? 'Die Synology ist gerade nicht zu erreichen.' : 'Dropbox ist gerade nicht zu erreichen.') : e.message; return false; }
  finally { wolke.busy = false; await sichern(); if (dirty.size) bald(wolke.fehler ? 60000 : 3000); }
})().finally(() => { lauf = null; }).then(neu => { tell(neu); return neu; });
const bald = (ms = 700) => { clearTimeout(timer); timer = setTimeout(abgleich, ms); };
const schmutz = n => { if (!an()) return; dirty.add(n); bald(); };
/** Große Texte gehen nicht bei jeder Kleinigkeit raus, sondern gesammelt */
const spaeter = {}, zuletzt = {}; const faul = (n, ms) => { if (!an() || spaeter[n]) return; spaeter[n] = setTimeout(() => { delete spaeter[n]; zuletzt[n] = Date.now(); schmutz(n); }, Math.max(4000, (zuletzt[n] || 0) + ms - Date.now())); sichern(); };
Tempo.onTempo(() => faul('tempo', 9e5)); Neu.onGeprueft(() => faul('neuheiten', 6e5));
/** Erst nachsehen, was die anderen Geräte schon wissen, dann selbst suchen */
export const bereit = () => an() && !wolke.at ? abgleich().catch(() => {}) : Promise.resolve();

const nach = o => an() && zettel.get(key(o))?.t || 0;
L.onWolke({
  an, nach, fern: k => an() ? [...zettel.values()].filter(o => o.k === k) : [],
  merke(o) { if (!an()) return; zettel.set(key(o), schmal(o)); schmutz('merkzettel'); },
  erledigt(o) { const x = an() && zettel.get(key(o)); if (x && x.t === o.t) { zettel.set(key(o), { ...x, d: Date.now() }); schmutz('merkzettel'); } },
  listen: () => { if (an() && L.listenStand().some(x => !(listen[x.p.id]?.t >= x.t) && listen[x.p.id]?.p.snap !== x.p.snap)) schmutz('listen'); },
});
ueberWolke(an);
onNote((id, t) => { if (!an()) return; const o = { k: 'notiz', id, v: !!t, a: t, t: 0 }; o.t = Math.max(Date.now(), nach(o) + 1); zettel.set(key(o), o); schmutz('merkzettel'); });
/** Es wurde etwas gehört: gesammelt weitergeben */
export const gehoert = () => { if (an()) { dirty.add('verlauf'); bald(4000); } };
export async function ladeWolke() { const c = await db.get('wolke'); if (c && an()) { zettel = new Map(c.zettel.map(o => [key(o), o])); revs = { ...c.revs, listen: '', verlauf: '' }; dirty = new Set(c.dirty); } if (an()) await saat(); }
/** Regelmäßig nachsehen, solange die App zu sehen ist. Auf dem Mac auch im Hintergrund, aber seltener */
export function starte() { const los = () => { if (an() && (!document.hidden || IS_APP)) abgleich(); }; los(); setInterval(() => { if (an() && Date.now() - wolke.at > (document.hidden ? 3e5 : 4e4) && !lauf && (!document.hidden || IS_APP)) abgleich(); }, 10000); for (const [t, n] of [[document, 'visibilitychange'], [window, 'focus'], [window, 'online'], [window, 'pk:active']]) t.addEventListener(n, () => { if (Date.now() - wolke.at > 4000) los(); else if (document.hidden && dirty.size) abgleich(); }); }
