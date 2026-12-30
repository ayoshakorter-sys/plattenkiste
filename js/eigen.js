// Eigene Musik: Dateien auf diesem Mac und auf der Synology (Navidrome, Subsonic-Schnittstelle). Beides wird zu ganz normalen Alben,
// die zwischen denen von Spotify stehen. Die Nummer eines Albums entsteht aus Künstler und Titel, ist also auf jedem Gerät dieselbe.
import { IS_APP } from './config.js';
import { who, twin, parts, bund } from './shard.js';
import { db, norm, sleep } from './util.js';

export const istEigen = x => /^eigen[-:]/.test(x || '');
const RANG = { flac: 5, alac: 5, wav: 4, aif: 4, aiff: 4, m4a: 3, aac: 2, opus: 2, ogg: 2, mp3: 1 }, NAS = 'pk.nas';
export const eigen = { alben: [], dateien: [], nas: [], weg: [], bilder: {}, um: {}, seit: {}, neu: {}, still: [], wahl: {}, gesehen: null, schub: 0, gefragt: true, stand: '', at: 0, fehler: '', busy: false, liest: 0 };
let nachUri = new Map(), basis = '', tell = () => {};
export const onEigen = f => { tell = f; };
const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (const c of s) { const k = c.codePointAt(0); a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0'); };
export const kennung = (artist, album) => 'eigen-' + hash(who(artist) + '|' + twin(album));

// ---------- Aus Dateien werden Titel ----------
const EXT = /\.[a-z0-9]{2,4}$/i, letzter = p => p.split('/').filter(Boolean).at(-1) || '', putz = s => s.replace(/_/g, ' ').replace(/\s*[[{][^\]}]*[\]}]/g, '').replace(/\s*\((flac|mp3|wav|320|v0|web|vinyl|\d+ ?k?bps?)[^)]*\)/gi, '').replace(/\s+/g, ' ').trim();
const SAMMEL = /^(downloads|musik|music|mp3s?|flac|desktop|schreibtisch|lose|singles|unsortiert|neu)$/i; // heißt so ein Ordner, ist er weder Künstler noch Album
/** Fehlen Etiketten, hilft der Dateiname („03 Künstler - Titel.mp3“) und der Ordner („Künstler - Album (1998) [FLAC]“ oder „Künstler/Album“). r: { a, b, al, t, n, d, y, g, ms, p, root } */
export function deute(r) {
  r = { ...r, p: (r.p || '').replace(/^\/private\//, '/'), root: (r.root || '').replace(/^\/private\//, '/') }; const o = { ...r, a: (r.a || '').trim(), b: (r.b || '').trim(), al: (r.al || '').trim(), t: (r.t || '').trim() }, wege = (r.p || '').split('/'), name = putz(letzter(r.p || '').replace(EXT, ''));
  let rest = name, m = /^(?:(?:cd|disc) ?(\d)[ ._-]+)?(\d{1,3}(?=\s*[-._)])|[0-3]\d(?=\s))\s*[-._)]?\s*(?=\S)/i.exec(name) || /^(\d)-(\d{2})\s+/.exec(name); if (m && !/^\d{1,3} ?(-|–)? ?$/.test(name)) { rest = name.slice(m[0].length); o.n ||= +m[2]; if (m[1]) o.d ||= +m[1]; }
  const st = rest.split(/\s+[-–—]\s+/), frei = !o.t; if (frei) { if (st.length > 1) { o.t = st.at(-1); o.a ||= st[0]; } else o.t = rest || name; }
  let dir = wege.slice(0, -1); if (/^(cd|disc|disk|side|seite) ?\w{1,2}$/i.test(dir.at(-1) || '')) { o.d ||= +/\d+/.exec(dir.at(-1))?.[0] || 0; dir = dir.slice(0, -1); }
  const lose = !dir.length || dir.join('/') === (r.root || '').replace(/\/$/, '') || SAMMEL.test(dir.at(-1) || '');
  if (!o.al && !lose) {
    let f = putz(dir.at(-1)); const y = /\s*[([]?\b((?:19|20)\d\d)\b[)\]]?\s*$/.exec(f) || /^\(?((?:19|20)\d\d)\)?\s*[-–]?\s*/.exec(f); if (y && f.length > y[0].length) { o.y ||= +y[1]; f = f.replace(y[0], ' ').trim(); }
    const p = f.split(/\s+[-–—]\s+/), oben = putz(dir.at(-2) || ''), ganz = SAMMEL.test(oben) || dir.slice(0, -1).join('/') === (r.root || '').replace(/\/$/, '');
    if (p.length > 1) { o.al = p.slice(1).join(' - '); o.b ||= p[0]; o.a ||= p[0]; } else { o.al = f; if (oben && !ganz) { o.a ||= oben; o.b ||= oben; } }
  }
  o.lose = !o.al; o.al ||= o.t; return o;
}
/** Zeilen einer Quelle zu Alben bündeln. q: 'f' (Datei) oder 's' (Synology) */
export function buendel(rows, q) { // der echte Pfad bleibt im Titel stehen, deute() rechnet nur damit
  const m = new Map(), out = new Map();
  for (const r0 of rows) { const r = q === 'f' ? { ...deute(r0), p: r0.p } : r0, k = r.aid || (r.b ? norm(r.b) : r.lose ? norm(r.a) : (r.p || '').split('/').slice(0, -1).join('/').replace(/\/(cd|disc|disk) ?\d+$/i, '')) + '|' + norm(r.al); (m.get(k) || m.set(k, []).get(k)).push(r); }
  for (const l of m.values()) {
    let artist = l.find(r => r.b)?.b; if (!artist) { const n = new Map(); l.forEach(r => { const x = parts(r.a.replace(/\s*[([]?(feat|ft)\b.*$/i, ''))[0] || r.a; n.set(who(x), [x, (n.get(who(x))?.[1] || 0) + 1]); }); const [x, c] = [...n.values()].sort((a, b) => b[1] - a[1])[0]; artist = c >= l.length * 0.6 ? x : 'Various Artists'; }
    artist ||= 'Unbekannt'; if (/^(\[?unknown artist\]?|)$/i.test(artist)) artist = 'Unbekannt';
    const name = l[0].al, id = kennung(artist, name), a = out.get(id) || out.set(id, { id, uri: 'eigen:album:' + id, name, artist, leute: null, tracks: new Map(), year: 0, g: '', at: '', label: '', bild: null }).get(id);
    for (const r of l) {
      const k = `${r.d || 1}|${r.n || 0}|${twin(r.t)}`, alt = a.tracks.get(k), t = { t: r.t, n: r.n || 0, d: r.d || 1, ms: r.ms || 0, a: r.a || artist, ext: r.ext || '', weg: !!r.weg, [q]: q === 'f' ? r.p : r.id };
      if (!alt || (alt.weg && !t.weg) || (alt.weg === t.weg && (RANG[t.ext] || 0) > (RANG[alt.ext] || 0))) a.tracks.set(k, { ...alt, ...t }); const x = a.tracks.get(k); if (q === 'f') x.ps = [...alt?.ps || [], r.p]; // jede Kopie, auch die auf der anderen Platte
      x.at = alt?.at && alt.at < r.at ? alt.at : r.at || alt?.at || '';
      if (!a.leute && r.wer?.length > 1 && bund(r.wer.join(', ')) === bund(artist)) a.leute = r.wer; a.year ||= r.y || 0; a.g ||= r.g || ''; if (r.c && (!a.bild || (a.bild.weg && !r.weg))) a.bild = { [q]: q === 'f' ? r.p : r.c, ...(r.weg && { weg: 1 }) };
    }
  }
  for (const a of out.values()) a.at = [...a.tracks.values()].reduce((x, t) => t.at > x ? t.at : x, '');
  return [...out.values()];
}
/** Beide Quellen zusammenlegen: dasselbe Album auf Mac und Synology steht nur einmal da, jeder Titel kennt alle Orte, an denen er liegt */
export function mische(f, s) {
  const m = new Map(); for (const a of [...f, ...s]) {
    const o = m.get(a.id); if (!o) { m.set(a.id, { ...a, tracks: [...a.tracks.values()], orte: { [f.includes(a) ? 'f' : 's']: 1 } }); continue; }
    o.orte.s = 1; o.leute ||= a.leute; o.year ||= a.year; o.g ||= a.g; o.bild = { ...a.bild, ...o.bild }; if (a.at && (!o.at || a.at < o.at)) o.at = a.at;
    for (const t of a.tracks.values()) { const x = o.tracks.find(y => y.d === t.d && y.n === t.n && twin(y.t) === twin(t.t)) || o.tracks.find(y => twin(y.t) === twin(t.t) && !y.s); if (x) Object.assign(x, { s: t.s, ms: x.ms || t.ms }); else o.tracks.push(t); }
  }
  return [...m.values()];
}
/** „A meets B“, „A feat. B“, „A vs. B“ sind zwei. „A & B“ kann auch eine Band sein, das entscheiden die Etiketten oder dasselbe Album bei Spotify (js/library.js) */
const einzeln = s => s.split(/\s+[([]?(?:meets|vs\.?|versus|feat\.?|ft\.?|featuring)\s+/i).map(x => x.replace(/^\s+|[)\]\s]+$/g, '')).filter(Boolean);
const besteEndung = a => a.tracks.map(t => t.ext).sort((x, y) => (RANG[y] || 0) - (RANG[x] || 0))[0] || '';
function form(a) {
  const tr = a.tracks.sort((x, y) => x.d - y.d || (x.n || 999) - (y.n || 999) || x.t.localeCompare(y.t, 'de', { numeric: true })), hat = new Set();
  const tracks = tr.map((t, i) => { let uri = `eigen:${a.id.slice(6)}:${hash(`${t.d}|${t.n}|${twin(t.t)}`)}`; while (hat.has(uri)) uri += 'x'; hat.add(uri); return { uri, name: t.t, n: t.n || i + 1, d: t.d, ms: t.ms, artists: t.a, wo: { f: t.f, s: t.s, weg: t.weg, ps: t.ps || [] }, a: t.a, ext: t.ext }; });
  const img = bildUrl(a);
  return { id: a.id, uri: a.uri, name: a.name, artists: (a.leute || einzeln(a.artist)).map(name => ({ id: '', name })), wer: a.artist, img, big: img, date: a.year ? String(a.year) : '', year: a.year, label: '', type: who(a.artist) === 'various artists' ? 'compilation' : tr.length > 2 ? 'album' : 'single', total: tr.length, added: eigen.seit[a.id] || a.at || '', tracks, gs: a.g ? a.g.split(/\s*[;,/]\s*/).filter(Boolean).slice(0, 4) : [], eigen: a.orte, still: istStill(a.id), ext: besteEndung(a) };
}
// ---------- Was davon in die Mediathek kommt ----------
/** „Still“: spielbar und zu finden, steht aber nur unter Sammlung, Dateien. Eine Entscheidung (wahl) gilt auf allen Geräten, sonst zählt, wie das Album hier ankam */
let stille = new Set();
const istStill = id => eigen.wahl[id] ? !eigen.wahl[id].v : stille.has(id);
/** Kommen auf einmal viele Alben dazu, etwa ein ganzer Musikordner, wird erst gefragt. Einzelne und selbst Hereingezogenes stehen gleich in der Mediathek */
const VIELE = 20, TAGE = 864e5;
function sichten(ids, gewollt) {
  if (!eigen.gesehen) { eigen.gesehen = ids; return; } const da = new Set(eigen.gesehen), frisch = ids.filter(x => !da.has(x)); if (!frisch.length) return;
  if (!gewollt && (frisch.length > VIELE || Date.now() - eigen.schub < TAGE)) { if (frisch.length > VIELE) eigen.schub = Date.now(); eigen.still = [...new Set([...eigen.still, ...frisch])]; eigen.gefragt = false; }
  eigen.gesehen = [...new Set([...eigen.gesehen, ...ids])];
}
/** l: [{ id, v: in die Mediathek?, t }], das Jüngste gilt. Gibt zurück, wie viele sich geändert haben */
export async function nimmWahl(l) {
  let n = 0; for (const o of l) { const a = eigen.wahl[o.id]; if (!o.id || (a && a.t >= o.t)) continue; if (!a || a.v !== !!o.v) n++; eigen.wahl[o.id] = { v: !!o.v, t: o.t }; }
  if (n) bauen(); if (l.length) await persist(); return n;
}
export async function sagNichts() { eigen.gefragt = true; await persist(); }

/** Alles neu zusammensetzen, danach steht es in eigen.alben */
let quellen = { f: [], s: [] };
function bauen(neu, gewollt) {
  if (neu) quellen = { f: IS_APP ? buendel(eigen.dateien, 'f') : [], s: buendel(eigen.nas, 's') };
  const weg = new Set(eigen.weg), alles = mische(quellen.f, quellen.s); if (neu) sichten(alles.map(a => a.id), gewollt); stille = new Set(eigen.still); eigen.alben = alles.filter(a => !weg.has(a.id)).map(form); nachUri = new Map(eigen.alben.flatMap(a => a.tracks.map(t => [t.uri, [t, a]]))); tell();
}
const persist = () => db.set('eigen', { dateien: eigen.dateien, nas: eigen.nas, weg: eigen.weg, bilder: eigen.bilder, um: eigen.um, seit: eigen.seit, neu: eigen.neu, still: eigen.still, wahl: eigen.wahl, gesehen: eigen.gesehen, schub: eigen.schub, gefragt: eigen.gefragt, stand: eigen.stand, at: eigen.at });
export const albumVon = id => eigen.alben.find(a => a.id === id);
/** Umbenannte Alben haben eine neue Nummer. Verlauf und alte Links finden trotzdem hin */
export const jetzt = x => { const m = /^(eigen:album:)?(eigen[-:])([a-z0-9]+)(:.*)?$/.exec(x || ''); if (!m) return x; let k = m[3]; for (let i = 0; i < 9 && eigen.um[k]; i++) k = eigen.um[k]; return (m[1] || '') + m[2] + k + (m[4] || ''); };
const eintrag = uri => nachUri.get(uri) || nachUri.get(jetzt(uri));
/** Titel samt Album, so wie der Player ihn zeigt */
export const titelVon = uri => { const x = eintrag(uri); if (!x) return null; const [t, a] = x; return { uri, name: t.name, ms: t.ms, artists: [{ id: '', name: t.artists }], album: { id: a.id, name: a.name }, img: a.img }; };
export const titelListe = uri => { const id = /^eigen:album:(.+)$/.exec(uri)?.[1]; return (id ? (albumVon(id) || albumVon(jetzt(id)))?.tracks : null)?.map(t => t.uri) || []; };
export async function verstecke(id, an = true) { eigen.weg = an ? [...new Set([...eigen.weg, id])] : eigen.weg.filter(x => x !== id); await persist(); bauen(); }
export async function zeigeAlle() { eigen.weg = []; await persist(); bauen(); }

// ---------- Angaben ändern ----------
/** Liegt die Datei in einem Ordner, den die App angelegt hat? Nur dort benennt und verschiebt sie */
export const imHaus = p => haus.some(h => p.startsWith(h + '/'));
export const kannAendern = a => stufe > 1 && !!a?.eigen?.f && a.tracks.some(t => t.wo.f);
/** Die Dateien sind geändert: Nummer, Datum und Einträge der Synology nachziehen, bis Navidrome selbst nachgesehen hat */
export async function umbenannt(alt, neu, { artist, name, year }) {
  const war = albumVon(alt), k = alt.slice(6), n = neu.slice(6); if (alt !== neu && (war?.still || eigen.wahl[alt])) eigen.wahl[neu] = { v: !war?.still, t: Date.now() };
  if (war?.added) eigen.seit[neu] = war.added; delete eigen.bilder[neu];
  const ids = new Set(war?.tracks.map(t => t.wo.s).filter(Boolean)); eigen.nas = eigen.nas.map(r => ids.has(r.id) ? { ...r, aid: '', a: !r.a || who(r.a) === who(war.wer) ? artist : r.a, b: artist, al: name, y: year || r.y } : r);
  if (k !== n) { delete eigen.um[n]; eigen.um[k] = n; delete eigen.seit[alt]; if (eigen.bilder[alt]) { eigen.bilder[neu] = eigen.bilder[alt]; } delete eigen.bilder[alt]; }
}
/** Neues Cover: die Adresse ändert sich, sonst zeigt der Zwischenspeicher das alte */
export const neuesBild = id => { eigen.neu[id] = Date.now().toString(36); delete eigen.bilder[id]; };

// ---------- Dateien auf diesem Mac ----------
const nativ = m => window.webkit.messageHandlers.pk.postMessage(m);
let kann = null, haus = [], stufe = 0; /** Ältere Mac-Apps können eigene Dateien nur zählen */
export const kannDateien = () => kann ||= !IS_APP ? Promise.resolve(null) : nativ({ cmd: 'eigen' }).then(r => { if (!r?.basis) return null; basis = r.basis; eigen.ziel = r.ziel; haus = r.haus || []; stufe = r.kann || 1; return r; }, () => null);
export async function setzeDateien(rows, gewollt) { eigen.dateien = rows; bauen(true, gewollt); await persist(); }
/** Nach einem neuen Ablageort noch einmal fragen, welche Ordner der App gehören */
export const frisch = () => { kann = null; return kannDateien(); };
export const kannOrdner = () => stufe > 1;
/** Vorschaubild für gerade Hereingezogenes */
export const vorschau = p => lokal('bild', p);
const lokal = (art, p) => basis && p ? `${basis}${art}?p=${encodeURIComponent(p)}` : '';

// ---------- Synology (Navidrome) ----------
const zugang = () => JSON.parse(localStorage.getItem(NAS) || 'null');
export const nasDa = () => !!zugang();
const nackt = u => (u || '').replace(/^https?:\/\//, '');
export const nasName = () => nackt(zugang()?.url);
/** Zwei Wege zur selben Synology: zu Hause direkt, unterwegs über Tailscale. url ist der, der gerade geht */
const wege = z => [...new Set([z.haus, z.fern, z.url].filter(Boolean))];
export const nasHaus = () => nackt(zugang()?.haus || zugang()?.url);
export const nasFern = () => { const z = zugang(); return z?.fern || (/\.ts\.net/.test(z?.url) ? z.url : ''); };
export const nasUnterwegs = () => { const z = zugang(); return !!z?.haus && !!z.fern && z.url === z.fern; };
const lebt = (z, u, ms) => fetch(`${u}/rest/ping.view?${anhang(z)}`, { signal: AbortSignal.timeout(ms) }).then(r => r.json()).then(j => j['subsonic-response']?.status === 'ok', () => false);
let sucheWeg = null, geprueft = 0;
/** Welcher Weg geht gerade? Der zu Hause hat Vorrang. true: es hat sich etwas geändert */
export const nasWeg = () => sucheWeg ||= (async () => {
  const z = zugang(); if (!z || wege(z).length < 2) return false; const l = wege(z), da = l.map(u => lebt(z, u, 6000)); geprueft = Date.now();
  for (let i = 0; i < l.length; i++) if (await da[i]) { const n = zugang(); if (!n || n.token !== z.token || n.url === l[i]) return false; localStorage.setItem(NAS, JSON.stringify({ ...n, url: l[i] })); eigen.fehler = ''; bauen(); return true; }
  return false;
})().finally(() => { sucheWeg = null; });
/** Beim Zurückkehren in die App, höchstens einmal in der Minute */
export const nasWegPruefen = () => Date.now() - geprueft > 6e4 ? nasWeg() : Promise.resolve(false);
/** Adresse für unterwegs. Es muss dieselbe Synology sein, sonst passt der Schlüssel nicht */
export async function nasFernSetzen(s) {
  const z = zugang(); if (!z) throw new Error('Die Synology ist nicht verbunden.'); if (!s.trim()) { const n = { ...z, url: z.haus || z.url }; delete n.fern; localStorage.setItem(NAS, JSON.stringify(n)); bauen(); return ''; }
  let u; try { u = adresse(s); } catch { throw new Error('Die Adresse verstehe ich nicht. Beispiel: https://name.xyz.ts.net'); }
  if (!await lebt(z, u, 15000)) throw new Error(`Unter ${nackt(u)} antwortet dein Navidrome nicht. Ist Tailscale auf der Synology und auf diesem Gerät eingeschaltet?`);
  localStorage.setItem(NAS, JSON.stringify({ ...z, haus: z.haus || z.url, fern: u })); return u;
}
const anhang = (z = zugang()) => new URLSearchParams({ u: z.user, t: z.token, s: z.salt, v: '1.16.1', c: 'Plattenkiste', f: 'json' }).toString();
export async function ruf(was, werte = {}, ms = 15000) {
  const z = zugang(); if (!z) throw new Error('Die Synology ist nicht verbunden.'); let r;
  const los = z => fetch(`${z.url}/rest/${was}.view`, { method: 'POST', body: new URLSearchParams([...new URLSearchParams(anhang(z)), ...Object.entries(werte)]), signal: AbortSignal.timeout(ms) });
  try { r = await los(z).catch(async e => { if (await nasWeg()) return los(zugang()); throw e; }); }
  catch { throw Object.assign(new Error('Die Synology ist gerade nicht zu erreichen.'), { offline: true, nas: true }); }
  const j = (await r.json().catch(() => null))?.['subsonic-response']; if (!j) throw Object.assign(new Error('Die Synology antwortet nicht richtig.'), { offline: true, nas: true });
  if (j.status !== 'ok') throw Object.assign(new Error(j.error?.code === 40 ? 'Benutzername oder Passwort stimmen nicht mehr. Verbinde die Synology neu.' : `Synology: ${j.error?.message || 'Fehler'}`), { code: j.error?.code }); return j;
}
/** „192.168.1.20“ genügt: Protokoll und Anschluss werden ergänzt */
export const adresse = s => { s = s.trim().replace(/\/+$/, '').replace(/\/app(\/.*)?$/, ''); const https = /^https:/i.test(s), blank = !/^https?:/i.test(s); if (blank) s = (/\.ts\.net/i.test(s) ? 'https://' : 'http://') + s; const u = new URL(s); if (!u.port && !https && u.protocol === 'http:') u.port = '4533'; return u.href.replace(/\/+$/, ''); };
export async function nasVerbinden(url, user, pass) {
  let u; try { u = adresse(url); } catch { throw new Error('Die Adresse verstehe ich nicht. Beispiel: 192.168.1.20'); }
  if (location.protocol === 'https:' && u.startsWith('http:')) throw new Error('Auf dem iPhone geht nur eine Adresse mit https://, zum Beispiel die von Tailscale.');
  let r; try { r = await fetch(u + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: user.trim(), password: pass }), signal: AbortSignal.timeout(12000) }); } catch { throw new Error(`Unter ${u} antwortet nichts. Ist die Synology an und Navidrome gestartet?`); }
  if (r.status === 401 || r.status === 403) throw new Error('Benutzername oder Passwort stimmen nicht.');
  const j = await r.json().catch(() => null); if (!r.ok || !j?.subsonicToken) throw new Error('Dort antwortet etwas, aber kein Navidrome. Stimmt die Zahl hinter dem Doppelpunkt (4533)?');
  localStorage.setItem(NAS, JSON.stringify({ url: u, user: j.username || user.trim(), salt: j.subsonicSalt, token: j.subsonicToken, ...(!/\.ts\.net/.test(u) && { haus: u }) })); eigen.stand = ''; await echtePfade(j.token).catch(() => {}); return nasHolen(true); // das Passwort selbst bleibt nirgends liegen
}
// ---------- Weitere Ordner in Navidrome ----------
/** Verwaltung von Navidrome. Den Schlüssel dafür gibt es nur mit Passwort, er wird nicht gespeichert */
async function verwalten(weg, schluessel, method = 'GET', body) {
  const r = await fetch(zugang().url + '/api/' + weg, { method, headers: { 'content-type': 'application/json', 'x-nd-authorization': 'Bearer ' + schluessel }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => null); if (!r.ok) throw Object.assign(new Error('Navidrome lehnt das ab.'), { status: r.status, grund: Object.values(j?.errors || {})[0] || j?.error || '' }); return j;
}
/** Navidrome nennt sonst erfundene Pfade. Die echten braucht es, um Künstler und Album aus den Ordnern zu lesen, wenn Etiketten fehlen */
async function echtePfade(schluessel) {
  await ruf('ping'); for (const p of await verwalten('player', schluessel)) if (p.client === 'Plattenkiste' && !p.reportRealPath) await verwalten('player/' + p.id, schluessel, 'PUT', { ...p, reportRealPath: true });
  const l = await verwalten('library', schluessel).catch(() => null); if (l) localStorage.setItem(NAS, JSON.stringify({ ...zugang(), wurzeln: l.map(x => x.path) }));
}
/** „smb://nas/Medien/Musik“, „/Volumes/Medien/Musik“ und „Medien/Musik“ heißen auf der Synology „/volume1/Medien/Musik“ */
export function pfade(s) {
  s = s.trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/'); if (/^(smb|afp):\/\//i.test(s)) { try { s = decodeURIComponent(s); } catch {} s = s.replace(/^\w+:\/\/[^/]*/, ''); } else if (s.startsWith('//')) s = s.replace(/^\/\/[^/]*/, '');
  s = s.replace(/\/+$/, ''); if (/^\/volume\d+\//i.test(s)) return [s]; const mac = /^\/Volumes\//.test(s), rest = (mac ? s.slice(9) : s).replace(/^\/+/, ''); if (!rest) return [];
  return [...[1, 2, 3].map(n => `/volume${n}/${rest}`), ...(s.startsWith('/') && !mac ? [s] : [])];
}
/** Einen weiteren Ordner lesen lassen. Navidrome kopiert nichts und ändert nichts daran */
export async function nasDazu(ordner, pass) {
  const l = pfade(ordner), z = zugang(); if (!l.length) throw new Error('Bitte den Ordner angeben, zum Beispiel Medien/Musik.');
  let r; try { r = await fetch(z.url + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: z.user, password: pass }), signal: AbortSignal.timeout(12000) }); } catch { throw new Error('Die Synology ist gerade nicht zu erreichen.'); }
  const j = await r.json().catch(() => null); if (!r.ok || !j?.token) throw new Error('Das Passwort stimmt nicht. Gemeint ist das von Navidrome.');
  if (j.isAdmin === false) throw new Error('Das darf nur der Benutzer, den du in Navidrome als ersten angelegt hast.');
  let zu = false, da = ''; for (const path of l) {
    try { await verwalten('library', j.token, 'POST', { name: letzter(path) + (l[0] === path ? '' : ' 2'), path }); da = path; break; }
    catch (e) { if (e.status === 401 || e.status === 403) throw new Error('Das darf nur der Benutzer, den du in Navidrome als ersten angelegt hast.'); if (/unique/.test(e.grund)) { const v = (await verwalten('library', j.token)).find(x => x.path === path); if (v) { da = path; break; } try { await verwalten('library', j.token, 'POST', { name: path.slice(1).replace(/\//g, ' '), path }); da = path; break; } catch (e) { zu ||= /Accessible/.test(e.grund); } } else if (/Accessible/.test(e.grund)) zu = true; else if (!/pathNotFound|pathInvalid|NotDir/.test(e.grund)) throw e.status ? new Error('Navidrome nimmt den Ordner nicht an. Ist es auf dem neuesten Stand?') : new Error('Die Synology ist gerade nicht zu erreichen.'); }
  }
  if (!da) throw Object.assign(new Error(zu ? 'Navidrome darf diesen Ordner noch nicht öffnen.' : `Navidrome findet „${l[0]}“ nicht, oder es darf ihn nicht öffnen.`), { rechte: true });
  await echtePfade(j.token).catch(() => {}); eigen.stand = ''; return da;
}
const UNBEK = /^\[?unknown (artist|album)\]?$/i, ohne = s => !s || UNBEK.test(s) ? '' : s;
/** Ein Titel aus Navidrome. Fehlen Etiketten, sagen Ordner und Dateiname, was es ist */
export function nasZeile(x, wurzeln = []) {
  const p = /^\//.test(x.path || '') ? x.path : '', r = { id: x.id, aid: x.albumId, a: ohne(x.artist), b: ohne(x.displayAlbumArtist || x.albumArtists?.map(y => y.name).join(', ')), al: ohne(x.album), t: x.title || '', n: x.track || 0, d: x.discNumber || 1, y: x.year || 0, g: (x.genres?.map(y => y.name) || [x.genre]).filter(Boolean).join(';'), ms: (x.duration || 0) * 1000, ext: (x.suffix || '').toLowerCase(), wer: x.albumArtists?.length > 1 ? x.albumArtists.map(y => y.name) : x.artists?.length > 1 ? x.artists.map(y => y.name) : undefined, c: x.coverArt || '', at: x.created || '' };
  const fehlt = !r.al || !(r.a || r.b), nackt = p && r.t === letzter(p).replace(EXT, '');
  if (p && (fehlt || nackt)) { const { a, b, al, t, n, d, y, lose } = deute({ ...r, p, root: wurzeln.filter(w => p.startsWith(w + '/')).sort((a, b) => b.length - a.length)[0] || '', t: nackt ? '' : r.t, d: x.discNumber || 0 }); if (fehlt) Object.assign(r, { aid: '', p, lose, c: /^mf-/.test(r.c) ? r.c : '' }); // Unbenanntes teilt sich dort ein einziges Album und damit ein fremdes Cover
    Object.assign(r, { a, b, al, t, n, d: d || 1, y }); }
  else if (!r.al) { r.al = r.t; r.aid = ''; }
  return r;
}
export async function nasTrennen() { localStorage.removeItem(NAS); Object.assign(eigen, { nas: [], stand: '', at: 0, fehler: '' }); await persist(); bauen(true); }
let lauf = null;
/** Liste von der Synology holen, wenn sich dort etwas getan hat. Gibt die Zahl der Titel zurück */
export const nasHolen = force => lauf ||= (async () => {
  if (!nasDa() || (!force && Date.now() - eigen.at < 6e5)) return eigen.nas.length; eigen.busy = true;
  try {
    const st = (await ruf('getScanStatus')).scanStatus || {}, stand = `${st.lastScan}|${st.count}`; eigen.at = Date.now(); eigen.fehler = '';
    if (st.scanning) { eigen.liest = st.count || 1; folgen().then(() => nasHolen(true)).catch(() => {}); return eigen.nas.length; } // halb Eingelesenes nicht zeigen, sonst kommt es stückweise
    if (stand === eigen.stand && !force) return eigen.nas.length;
    const alt = new Map(eigen.nas.filter(r => r.p).map(r => [r.id, r])), l = []; for (let off = 0; off < 60000; off += 1000) {
      const s = (await ruf('search3', { query: '', songCount: 1000, songOffset: off, albumCount: 0, artistCount: 0 }, 40000)).searchResult3?.song || [];
      l.push(...s.map(x => nasZeile(x, zugang()?.wurzeln))); if (s.length < 1000) break;
    }
    l.forEach((r, i) => { const w = !r.p && !r.aid && alt.get(r.id); if (w) l[i] = { ...w, c: r.c, wer: r.wer }; }); // meldet Navidrome einmal keine echten Pfade, bleibt, was schon erkannt war
    eigen.nas = l; eigen.stand = stand; bauen(true); await persist(); return l.length;
  } catch (e) { eigen.fehler = e.message; throw e; } finally { eigen.busy = false; }
})().finally(() => { lauf = null; });
/** Neue Dateien auf der Synology sofort einlesen lassen */
export async function nasSuchen() { await ruf('startScan'); await folgen(); return nasHolen(true); }
let folgt = null;
/** Warten, bis Navidrome fertig ist. Ein großer Ordner kann beim ersten Mal eine Stunde brauchen */
const folgen = () => folgt ||= (async () => {
  for (let i = 0, fehler = 0; i < 3000 && nasDa(); i++) {
    await sleep(i < 40 ? 1500 : 8000); let s; try { s = (await ruf('getScanStatus')).scanStatus || {}; fehler = 0; } catch (e) { if (++fehler > 5) throw e; continue; }
    if (!s.scanning) break; eigen.liest = s.count || 1; window.dispatchEvent(new Event('pk-liest'));
  }
})().finally(() => { folgt = null; eigen.liest = 0; });
const vonNas = (was, id, w = {}) => { const z = zugang(); return z && id ? `${z.url}/rest/${was}.view?${new URLSearchParams({ id, ...w })}&${anhang(z)}` : ''; };
const mitStand = (u, id) => u && eigen.neu[id] ? `${u}&v=${eigen.neu[id]}` : u;
const bildUrl = a => !(a.bild?.weg && a.bild.s) && mitStand(lokal('bild', a.bild?.f), a.id) || vonNas('getCoverArt', a.bild?.s, { size: 600 }) || eigen.bilder[a.id] || '';
/** Alle Orte, an denen ein Titel liegt, der beste zuerst: erst die Datei hier, dann die Synology */
export const orte = uri => { const w = eintrag(uri)?.[0].wo; if (!w) return []; const l = [lokal('ton', w.f), vonNas('stream', w.s, { format: 'raw' })]; return (w.weg ? l.reverse() : l).filter(Boolean); };

/** Cover für Alben ohne eigenes Bild. suche(Künstler, Album) → Adresse oder '' */
export async function bilderSuchen(suche) {
  let n = 0; for (const a of eigen.alben.filter(x => !x.img && !(x.id in eigen.bilder)).sort((a, b) => !!a.still - !!b.still).slice(0, 25)) { try { eigen.bilder[a.id] = await suche(a) || ''; if (eigen.bilder[a.id]) n++; } catch { break; } await sleep(3200); }
  if (n) { await persist(); bauen(); } return n;
}
export async function ladeEigen() { const c = await db.get('eigen'); if (c) Object.assign(eigen, c); if (!c?.um) for (const k in eigen.bilder) if (!eigen.bilder[k]) delete eigen.bilder[k]; /* die Suche versteht jetzt mehr, einmal neu versuchen */ if (!c) eigen.gesehen = []; await kannDateien(); bauen(true, !!c && !c.gesehen); if (c && !c.gesehen) await persist(); }
