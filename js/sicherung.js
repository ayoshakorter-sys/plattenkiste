// Sicherung der ganzen Sammlung: Albumliste, Künstler, Lieblingstitel, Crates, Playlists, Bewertungen, Notizen, Genres, Verlauf und Rückblick.
// Einmal am Tag von selbst: am Mac als Datei auf der Festplatte, auf jedem Gerät in Dropbox oder auf der Synology, wenn verbunden. Zugangsdaten sind nie dabei.
import { IS_APP } from './config.js';
import { loggedIn } from './spotify.js';
import * as L from './library.js';
import * as H from './history.js';
import * as S from './smart.js';
import * as B from './labels.js';
import * as W from './own.js';
import * as Wo from './wolke.js';
import * as merk from './merk.js';
import { genres } from './genres.js';
import { notes } from './notes.js';
import { istEigen } from './eigen.js';
import { db, sleep } from './util.js';

const { lib } = L, ZULETZT = 'pk.sicher', LISTEN = ['leute', 'alarm', 'termine', 'sender'], nativ = m => window.webkit.messageHandlers.pk.postMessage({ cmd: 'sicher', ...m });
const tag = (t = Date.now()) => new Date(t).toLocaleDateString('sv'), A = ['id', 'name', 'artists', 'date', 'year', 'label', 'type', 'total', 'added', 'img', 'big', 'uri'];
const nur = (o, ks) => Object.fromEntries(ks.filter(k => o?.[k]).map(k => [k, o[k]])), titel = t => nur(t, ['uri', 'name', 'artists', 'ms', 'aid', 'added']);

export function packe(ui) {
  const plain = L.plainPlaylists().filter(L.meine);
  return {
    // Diese Felder kannte schon die frühere Backup-Datei
    overrides: genres.overrides, artists: genres.artists, albums: genres.albums, raw: genres.raw, mine: genres.mine, notes: notes.all, booking: ui.booking.own(), marks: W.own.marks, files: W.own.files.map(({ path, ...f }) => f),
    v: 2, t: Date.now(), konto: lib.me?.id || '', prefs: ui.prefs, verlauf: H.sichern(),
    sammlung: {
      alben: lib.albums.map(a => nur(a, A)), gefolgt: lib.followed, nicht: lib.nicht, gefolgtAm: lib.gefolgt, lauf: lib.lauf, herzen: L.favTracks().map(titel),
      kuenstler: L.favArtistList().map(a => nur(a, ['id', 'name'])), lieblinge: L.favAlbums().map(a => nur(a, A)), sterne: [...L.ratings()].map(([id, n]) => [id, n, nur(lib.byId.get(id) || L.peek(id), A)]), labels: B.followed().map(l => l.name),
      crates: L.crates().map(p => ({ name: L.crateName(p), alben: L.crateAlbums(p).map(a => nur(a, A)) })), smart: S.smarts().map(p => ({ name: S.smartName(p), regeln: p.desc })),
      playlists: plain.map(p => ({ name: p.name, desc: p.desc, titel: (lib.items[p.id]?.items || []).map(titel), n: p.total })), merk: Object.fromEntries(LISTEN.map(k => [k, [...merk.list(k)]])),
    },
  };
}
const presse = async (s, S) => new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(S)).arrayBuffer());
const packen = s => presse(s, new CompressionStream('gzip')), entpacken = async b => new TextDecoder().decode(b[0] === 0x1f && b[1] === 0x8b ? await presse(b, new DecompressionStream('gzip')) : b);
export function lies(s) { let j; try { j = JSON.parse(s); } catch { /* unten */ } if (!j || typeof j.overrides !== 'object' || typeof j.artists !== 'object') throw new Error('Das ist keine gültige Backup-Datei.'); return j; }

// ---------- Kopie im Gerät, die das Abmelden übersteht ----------
const lager = (mode, f) => new Promise((ok, no) => { const r = indexedDB.open('plattenkiste-sicherung', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => no(r.error); r.onsuccess = () => { const tx = r.result.transaction('kv', mode), q = f(tx.objectStore('kv')); tx.oncomplete = () => { r.result.close(); ok(q.result); }; tx.onerror = tx.onabort = () => { r.result.close(); no(tx.error); }; }; });
export const beiseite = async ui => { if (lib.me) await lager('readwrite', s => s.put(JSON.parse(JSON.stringify(packe(ui))), 'letzte')); };
export const wegDamit = () => lager('readwrite', s => s.clear());

// ---------- Orte ----------
const macDa = async () => IS_APP ? nativ({ was: 'liste' }).catch(() => null) : null; // ältere Mac-Apps kennen den Befehl nicht
/** Behalten: die letzten zehn und aus jedem Monat die erste */
export const ueber = tage => { const l = [...tage].sort().reverse(), monat = new Map(); l.forEach(t => monat.set(t.slice(0, 7), t)); const halten = new Set([...l.slice(0, 10), ...[...monat.values()].slice(0, 24)]); return l.filter(t => !halten.has(t)); };
/** Alle Kopien, die neueste zuerst: [{ ort, id, tag }] */
export async function kopien() {
  const mac = await macDa(), cloud = Wo.an() ? await Wo.kopien.liste().catch(() => null) : null;
  return { mac: mac && mac.map(id => ({ ort: 'mac', id, tag: id.slice(13, 23) })).reverse(), cloud: cloud && cloud.map(x => ({ ort: 'cloud', ...x })).sort((a, b) => b.tag.localeCompare(a.tag)) };
}
export const hole = async k => lies(k.ort === 'mac' ? await nativ({ was: 'lies', name: k.id }) : await entpacken(await Wo.kopien.lies(k.id)));
let busy = false;
/** Einmal am Tag, nach einem gelungenen Abgleich. sofort: jetzt gleich. Gibt zurück, wo jetzt eine Kopie liegt */
export async function sichere(ui, sofort) {
  const z = JSON.parse(localStorage.getItem(ZULETZT) || '{}'), heute = tag(); if (busy || !lib.me || !lib.albums.length || !lib.synced || (!sofort && z.mac === heute && (z.cloud === heute || !Wo.an()))) return []; busy = true; const wo = [];
  try {
    const { mac, cloud } = await kopien(), text = JSON.stringify(packe(ui));
    if (mac && (sofort || z.mac !== heute)) { const weg = ueber(new Set([...mac.map(x => x.tag), heute])); await nativ({ was: 'schreib', name: `plattenkiste-${heute}.json`, text, weg: weg.map(t => `plattenkiste-${t}.json`) }); z.mac = heute; wo.push('mac'); }
    else if (!mac) z.mac = heute;
    if (cloud && (sofort || z.cloud !== heute)) {
      if (sofort || !cloud.some(x => x.tag === heute)) {
        if (Wo.wolke.ort === 'nas') { const alt = cloud.find(x => x.id === 'Sicherung alt'), neu = cloud.find(x => x.id === 'Sicherung'); if (neu && (!alt || Date.parse(heute) - Date.parse(alt.tag) > 30 * 864e5)) await Wo.kopien.schreib(neu.tag, await Wo.kopien.lies('Sicherung'), 'Sicherung alt'); await Wo.kopien.schreib(heute, await packen(text), 'Sicherung'); }
        else { await Wo.kopien.schreib(heute, await packen(text)); const weg = new Set(ueber(new Set([...cloud.map(x => x.tag), heute]))); for (const x of cloud) if (weg.has(x.tag)) await Wo.kopien.weg(x.id); }
      }
      z.cloud = heute; wo.push('cloud');
    }
    localStorage.setItem(ZULETZT, JSON.stringify(z)); return wo;
  } finally { busy = false; }
}

// ---------- Zurückholen ----------
/** Was nur auf dem Gerät liegt: Genres, Notizen, Besitz, Verlauf und Rückblick. Kommt dazu, ohne etwas zu löschen */
export async function lokal(j, ui, still) {
  const zu = (a, b) => { for (const [k, v] of Object.entries(b || {})) if (!still || !(k in a)) a[k] = v; };
  zu(genres.overrides, j.overrides); zu(genres.artists, j.artists); zu(genres.albums, j.albums); zu(genres.raw, j.raw); zu(genres.mine, j.mine); for (const [id, t] of Object.entries(j.notes || {})) if (t && (!still || !notes.of(id))) await notes.set(id, t);
  await ui.booking.restore(j.booking); if (!IS_APP && Array.isArray(j.files)) W.own.files = j.files; await W.restoreMarks(j.marks); await W.loadOwn();
  for (const [k, f] of [['overrides', 'overrides'], ['genres', 'artists'], ['albumGenres', 'albums'], ['albumRaw', 'raw'], ['mySubs', 'mine']]) await db.set(k, genres[f]);
  const n = await H.zurueck(j.verlauf), s = j.sammlung; if (s && (!j.konto || j.konto === lib.me?.id)) { for (const [k, v] of Object.entries(s.nicht || {})) if (!L.folgt(k)) lib.nicht[k] ||= v; for (const [k, v] of Object.entries(s.gefolgtAm || {})) lib.gefolgt[k] ||= v; if (!lib.lauf.marke && s.lauf) lib.lauf.marke = s.lauf.marke; await L.merken(); }
  return n;
}
const key = a => (a.artists?.[0]?.name || '') + '|' + a.name;
const EINS = { Alben: 'Album', Crates: 'Crate', Playlists: 'Playlist', 'Smarte Crates': 'smarte Crate', Lieblingsalben: 'Lieblingsalbum', Bewertungen: 'Bewertung', 'Labels, denen du folgst': 'Label, dem du folgst' };
/** Was in der Sicherung steht und jetzt fehlt */
export function fehlendes(j) {
  const s = j.sammlung; if (!s) return []; const hat = a => lib.byId.has(a.id) || L.ownedBy(a.artists?.[0]?.name || '', a.name), echt = l => (l || []).filter(a => a?.id && a.name && a.artists?.length && !istEigen(a.id)), out = [], put = (k, t, l) => { if (l.length) out.push({ k, t, l }); };
  put('alben', 'Alben', echt(s.alben).filter(a => !hat(a)));
  const fol = new Set(lib.followed.map(a => a.id)); put('gefolgt', 'Künstler, denen du folgst', (s.gefolgt || []).filter(a => /^\w{22}$/.test(a.id || '') && !fol.has(a.id) && !lib.nicht[a.id]));
  const herz = L.favTrackIds(); put('herzen', 'Lieblingstitel', (s.herzen || []).filter(t => /^spotify:track:/.test(t.uri || '') && !herz.has(L.trackKey(t.artists, t.name))));
  put('crates', 'Crates', (s.crates || []).map(c => { const p = L.crates().find(x => L.crateName(x) === c.name), da = new Set(p ? L.crateAlbums(p).flatMap(a => [a.id, key(a)]) : []); return { ...c, alben: echt(c.alben).filter(a => !da.has(a.id) && !da.has(key(a))), neu: !p }; }).filter(c => c.neu || c.alben.length));
  put('smart', 'Smarte Crates', (s.smart || []).filter(c => !S.smarts().some(p => S.smartName(p) === c.name)));
  put('playlists', 'Playlists', (s.playlists || []).filter(p => p.titel?.length && !lib.playlists.some(x => L.meine(x) && x.name === p.name)));
  const ka = L.favArtistIds(), fa = L.favAlbumIds(), st = L.ratings(); put('kuenstler', 'Lieblingskünstler', (s.kuenstler || []).filter(a => !ka.has(a.id))); put('lieblinge', 'Lieblingsalben', echt(s.lieblinge).filter(a => !fa.has(a.id))); put('sterne', 'Bewertungen', (s.sterne || []).filter(([id]) => !st.has(id) && !istEigen(id)));
  put('labels', 'Labels, denen du folgst', (s.labels || []).filter(n => !B.isFollowed(n))); const m = LISTEN.flatMap(k => { const da = merk.list(k); return (s.merk?.[k] || []).filter(([id]) => !da.has(id)).map(x => [k, ...x]); }); put('merk', 'Gemerkte Konzerte, Sender und Preisalarme', m.filter(x => x[0] !== 'termine' || x[1].slice(0, 6) >= tag().slice(2).replace(/-/g, '')));
  return out;
}
const voll = a => ({ uri: '', img: '', big: '', date: '', year: 0, label: '', type: 'album', total: 0, added: '', tracks: null, ...a });
/** l: ausgewählte Teile aus fehlendes(). step(Text) meldet den Fortschritt. Gibt zurück, was nicht ging */
export async function holeZurueck(l, step = () => {}) {
  const bad = []; const tu = async (x, f) => { try { await f(); } catch (e) { if (e.auth) throw e; bad.push(x + ': ' + e.message); if (e.offline || e.status === 429) await sleep(1500); } };
  for (const { k, t, l: xs } of l) {
    step(`${t} …`); if (['alben', 'lieblinge'].includes(k)) L.seed(xs.map(voll)); if (k === 'sterne') L.seed(xs.filter(x => x[2]?.name).map(x => voll(x[2]))); if (k === 'crates') L.seed(xs.flatMap(c => c.alben.map(voll)));
    if (k === 'alben') await L.nachtragen('save', xs.map(voll)); if (k === 'gefolgt') await L.nachtragen('folg', xs); if (k === 'herzen') await L.nachtragen('favt', [...xs].reverse());
    if (k === 'crates') for (const c of xs) await tu(c.name, async () => { const p = L.crates().find(x => L.crateName(x) === c.name) || await L.createCrate(c.name); for (const a of c.alben) await L.addToCrate(p, a.id); });
    if (k === 'smart') for (const c of xs) await tu(c.name, () => S.saveSmart(null, c.name, S.decode(c.regeln)));
    if (k === 'playlists') for (const p of xs) await tu(p.name, async () => { await L.addTracks(await L.createList(p.name, p.desc || ''), p.titel); });
    if (k === 'kuenstler') for (const a of xs) await tu(a.name, () => L.toggleFavArtist(a.id, a.name)); if (k === 'lieblinge') for (const a of xs) await tu(a.name, () => L.toggleFavAlbum(a.id)); if (k === 'sterne') for (const [id, n] of xs) await tu(id, () => L.rate(id, n));
    if (k === 'labels') for (const n of xs) await tu(n, () => B.toggleLabel(n)); if (k === 'merk') for (const [w, id, v] of xs) await tu(w, () => merk.put(w, id, v ?? ''));
  }
  return bad;
}
/** Nach einer neuen Anmeldung oder auf einem neuen Gerät: Verlauf, Notizen und Genres kommen von selbst zurück. Gibt true zurück, wenn etwas kam */
export async function vonSelbst(ui) {
  if (!H.leer() || !lib.me || !loggedIn()) return false; let j = await lager('readonly', s => s.get('letzte')).catch(() => null); if (j?.konto !== lib.me.id) j = null;
  if (!j) { const { mac, cloud } = await kopien(); for (const k of [...(cloud || []).slice(0, 1), ...(mac || []).slice(0, 1)]) { const x = await hole(k).catch(() => null); if (x?.konto === lib.me.id && !(j?.t > x.t)) j = x; } }
  if (!j) return false; const n = await lokal(j, ui, true); if (j.prefs) ui.nimmPrefs(j.prefs); return !!n || Object.values(j.notes || {}).some(Boolean);
}
/** Bittet den Browser, den Speicher nicht von sich aus zu leeren */
export const fest = () => navigator.storage?.persist?.().catch(() => {});

// ---------- Oberfläche ----------
export function sicherung(ui) {
  const { html, toast, ask, render, ago } = ui, $ = s => ui.dlg().querySelector(s), zeig = h => { const d = ui.dlg(); if (d.open) d.close(); d.innerHTML = h; d.returnValue = ''; d.showModal(); }; let liste = [], offen = null;
  const wann = t => { const n = Math.round((Date.parse(tag()) - Date.parse(t)) / 864e5); return n < 1 ? 'heute' : n < 2 ? 'gestern' : new Date(t + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }); };
  async function dialog() {
    const { mac, cloud } = await kopien(), ort = { dropbox: 'Dropbox', nas: 'Synology' }[Wo.wolke.ort]; liste = [...(mac || []), ...(cloud || [])].sort((a, b) => b.tag.localeCompare(a.tag));
    const z = (t, s, x = '') => html`<div class="sir"><span><b>${t}</b><small>${s}</small></span>${x}</div>`, stand = l => l.length ? `Zuletzt ${wann(l[0].tag)}, ${l.length} ${l.length === 1 ? 'Kopie' : 'Kopien'}` : 'Noch keine Kopie';
    zeig(html`<form method="dialog" class="smart sich"><h3>Sicherung</h3><p>Einmal am Tag sichert die App von selbst, was deine Sammlung ausmacht: Alben, Crates, Playlists, Favoriten, Bewertungen, Notizen, Verlauf und Rückblick. Passwörter und Anmeldungen sind nicht dabei.</p>
      ${IS_APP ? z('Dieser Mac', mac ? stand(mac) : 'Dafür brauchst du einmal die neue Mac-App aus der Anleitung.', mac ? html`<button type="button" class="link" data-act="si-ordner">Ordner zeigen</button>` : '') : ''}
      ${ort ? z(ort, cloud ? stand(cloud) : 'Gerade nicht zu erreichen') : z('Dropbox oder Synology', IS_APP ? 'Nicht verbunden. Dann gibt es eine zweite Kopie, falls dem Mac etwas passiert.' : 'Nicht verbunden. Auf diesem Gerät geht die tägliche Sicherung nur damit.', html`<button type="button" class="link" data-act="abgleich">Verbinden</button>`)}
      ${liste.length ? html`<div class="sir"><label><b>Zurückholen</b><select name="kopie" aria-label="Welche Sicherung">${liste.map((k, i) => html`<option value="${i}">${wann(k.tag)}, ${k.ort === 'mac' ? 'dieser Mac' : ort}${k.id === 'Sicherung alt' ? ' (älter)' : ''}</option>`)}</select></label><button type="button" class="link" data-act="si-ansehen">Ansehen</button></div>` : ''}
      <div class="btns vier"><button type="button" data-act="si-datei">Aus Datei holen …</button><button type="button" data-act="si-export">Als Datei sichern</button>${mac || cloud ? html`<button type="button" data-act="si-jetzt">Jetzt sichern</button>` : ''}<button class="ok" value="">Fertig</button></div></form>`);
  }
  /** Zeigt, was seit dieser Sicherung verloren ging, und holt zurück, was angehakt bleibt */
  function vergleich(j) {
    const l = fehlendes(j), fremd = j.konto && lib.me && j.konto !== lib.me.id, name = x => x.name || (Array.isArray(x) ? x[2]?.name : typeof x === 'string' ? x : ''); offen = { j, l };
    const bsp = x => { const n = x.l.map(name).filter(Boolean); return n.slice(0, 3).join(', ') + (n.length > 3 ? ' …' : ''); }, d = j.t ? new Date(j.t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    zeig(html`<form method="dialog" class="smart sich"><h3>${d ? `Sicherung vom ${d}` : 'Frühere Sicherung'}</h3>${fremd ? html`<p>Sie stammt von einem anderen Spotify-Konto.</p>` : ''}
      <p>${l.length ? 'Das steht darin und fehlt gerade. Hak ab, was nicht zurück soll.' : 'Aus deiner Sammlung fehlt nichts, was darin steht.'} Verlauf, Notizen und eigene Genres werden ergänzt, gelöscht wird nichts.</p>
      ${l.map((x, i) => html`<label class="sil"><input type="checkbox" name="t" value="${i}" ${fremd ? '' : html`checked`}><span><b>${x.l.length} ${x.l.length > 1 ? x.t : EINS[x.t] || x.t}</b><small>${bsp(x)}</small></span></label>`)}
      <div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button type="button" class="ok" data-act="si-holen">Zurückholen</button></div></form>`);
  }
  async function holen(b) {
    const { j, l } = offen, w = [...ui.dlg().querySelectorAll('[name=t]:checked')].map(x => l[+x.value]); b.disabled = true; const n = await lokal(j, ui); const bad = await holeZurueck(w, t => { b.textContent = t; }); ui.dlg().close(); offen = null; await render(true);
    if (bad.length) return void await ask('Fast alles ist zurück', { text: `Das ging nicht: ${bad.slice(0, 5).join('; ')}${bad.length > 5 ? ` und ${bad.length - 5} weitere` : ''}. Du kannst es später noch einmal versuchen.`, ok: 'Gut' }); toast(w.length || n ? 'Zurückgeholt. Spotify bekommt es nach und nach.' : 'Sicherung übernommen');
  }
  const jetzt = async b => { b.disabled = true; b.textContent = 'Sichere …'; const wo = await sichere(ui, true); toast(wo.length ? 'Gesichert' : 'Das ging gerade nicht. Bitte gleich noch einmal.'); await dialog(); };
  function datei() { const f = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,.gz,application/json,application/gzip' }); f.onchange = () => ui.guard(async () => vergleich(lies(await entpacken(new Uint8Array(await f.files[0].arrayBuffer()))))); f.click(); }
  function exportiere() { const u = URL.createObjectURL(new Blob([JSON.stringify(packe(ui))], { type: 'application/json' })); Object.assign(document.createElement('a'), { href: u, download: 'plattenkiste-backup.json' }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
  return { dialog, vergleich, acts: { sicherung: dialog, 'si-jetzt': jetzt, 'si-ansehen': async b => { b.disabled = true; vergleich(await hole(liste[+$('[name=kopie]').value])); }, 'si-datei': datei, 'si-export': exportiere, 'si-holen': holen, 'si-ordner': () => nativ({ was: 'zeig' }) } };
}
