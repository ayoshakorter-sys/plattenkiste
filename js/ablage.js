// Oberfläche für eigene Musik: Dateien hereinziehen und einsortieren, Synology verbinden, Speicher für den Abgleich wählen.
import { IS_APP, IS_IOS, REDIRECT } from './config.js';
import * as E from './eigen.js';
import * as W from './own.js';
import * as L from './library.js';
import * as Wo from './wolke.js';
import * as AP from './apple.js';
import { twin, who, parts } from './shard.js';
import { I } from './icons.js';
import { BACK, GUIDE } from './einrichten.js';

const nativ = m => window.webkit.messageHandlers.pk.postMessage(m), AUDIO = /\.(mp3|m4a|aac|flac|wav|aiff?|alac|ogg|opus|zip)$/i;
export function ablage({ html, dlg, ask, toast, guard, render, cover, nAlb, route, openWeb, idle }) {
  const $ = s => dlg().querySelector(s), zeig = h => { const d = dlg(); if (d.open) d.close(); d.innerHTML = h; d.returnValue = ''; d.showModal(); }, zu = () => new Promise(r => dlg().addEventListener('close', r, { once: true }));
  const kurz = p => (p || '').replace(/^\/Users\/[^/]+/, '~').replace(/^\/Volumes\//, '');
  const appleCover = async (artist, album) => (await AP.searchAlbums(`${artist} ${album}`)).find(a => twin(a.name) === twin(album) && a.artists.some(x => who(x.name) === who(artist)));

  // ---------- Hereinziehen ----------
  let fund = null; // { alben: [{ an, artist, name, year, g, rows, bild, kenn }], ziel, zip, bad }
  const roh = new Map(); // Pfad → was wirklich in der Datei steht
  function lies(r) {
    roh.clear(); r.rows.forEach(x => roh.set(x.p, x)); const pic = dir => r.pics.find(p => p.startsWith(dir + '/'));
    fund = { ziel: r.ziel, zip: r.zip, bad: r.bad, alben: E.buendel(r.rows, 'f').map(a => {
      const rows = [...a.tracks.values()], dir = rows[0].f.split('/').slice(0, -1).join('/'), known = L.ownedBy(a.artist, a.name);
      return { an: true, artist: a.artist === 'Unbekannt' ? '' : a.artist, alt: a.artist, name: a.name, year: a.year || '', g: a.g, rows, dir, pic: pic(dir) || '', bild: a.bild ? E.vorschau(a.bild.f) : pic(dir) ? E.vorschau(pic(dir)) : '', url: '', known };
    }) };
  }
  /** Was die App über dieses Album schon weiß: gehört es zu etwas in der Mediathek, ist der Künstler bekannt? */
  function kennt(a) {
    if (!a.artist.trim()) return html`<em class="fehlt">Von wem ist das? Bitte eintragen.</em>`; const k = L.ownedBy(a.artist, a.name);
    if (k) return k.eigen ? 'Liegt schon bei deinen Dateien, neue Titel kommen dazu' : html`Gehört zu „${k.name}“ in deiner Mediathek`;
    const f = L.artistShelf().find(x => who(x.name) === who(a.artist)); return f ? html`Kommt zu ${f.name}, ${nAlb(f.count)} hast du schon` : 'Neuer Künstler in deiner Mediathek';
  }
  const kopf = a => html`${a.rows.length} Titel · ${[...new Set(a.rows.map(t => t.ext.toUpperCase()))].join(', ')}`;
  function maske() {
    const { alben: l, ziel, zip, bad } = fund, n = l.filter(a => a.an).length;
    return html`<form method="dialog" class="smart rein"><h3>${l.length === 1 ? 'Album hinzufügen' : `${nAlb(l.length)} hinzufügen`}</h3>
      <div class="reinl">${l.map((a, i) => html`<div class="reina ${a.an ? '' : 'aus'}" data-i="${i}">${l.length > 1 ? html`<input type="checkbox" data-rein="an" ${a.an ? html`checked` : ''} aria-label="${a.name} hinzufügen">` : ''}<span class="rb">${cover(a.bild || a.url, '', a.name)}</span><div class="rf"><input data-rein="name" value="${a.name}" aria-label="Album" placeholder="Album"><input data-rein="artist" value="${a.artist}" aria-label="Künstler" placeholder="Künstler"><div class="rz"><input data-rein="year" value="${a.year}" inputmode="numeric" maxlength="4" aria-label="Jahr" placeholder="Jahr"><small>${kopf(a)}</small></div><small class="rk">${kennt(a)}</small></div></div>`)}</div>
      ${bad.length ? html`<p class="hint slim">Damit kann ich nichts anfangen: ${bad.slice(0, 4).join(', ')}${bad.length > 4 ? ` und ${bad.length - 4} weitere` : ''}</p>` : ''}
      <p class="ziel">Kopie nach <b>${kurz(ziel)}</b><button type="button" class="link" data-act="rein-ziel">Ändern</button></p><p class="hint slim">Sortiert nach Künstler und Album. Fehlende Angaben trage ich in die Kopie ein, WAV und AIFF ohne Angaben werden dabei zu FLAC in gleicher Qualität. Deine Originale bleiben unverändert.</p>
      <div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button>${zip ? '' : html`<button type="button" data-act="rein-link">Nur verknüpfen</button>`}<button type="button" class="ok" data-act="rein-los" ${n ? '' : html`disabled`}>Hinzufügen</button></div></form>`;
  }
  window.pkDrop = r => guard(async () => {
    if (!r) return toast('Sehe mir die Dateien an …'); if (!r.rows?.length) throw new Error(r.bad?.length ? 'Darin finde ich keine Musik.' : 'Dort sind keine Musikdateien.');
    await E.kannDateien(); lies(r); zeig(maske()); const me = fund;
    // Fehlt Cover oder Jahr, hilft Apples Katalog
    for (const [i, a] of fund.alben.entries()) if (a.artist && (!a.bild || !a.year) && i < 12) { const x = await appleCover(a.artist, a.name).catch(() => null); if (fund !== me || !$('.rein')) return; if (!x) continue; const z = $(`.reina[data-i="${i}"]`); if (!a.bild && x.big) { a.url = x.big; z.querySelector('.rb').innerHTML = String(cover(x.big, '', a.name)); } const y = z.querySelector('[data-rein=year]'); if (!a.year && x.year && !y.value) { a.year = y.value = x.year; } }
  });
  document.addEventListener('input', e => { const k = e.target.dataset?.rein; if (!k || !fund) return; const z = e.target.closest('.reina'), a = fund.alben[+z.dataset.i]; if (k === 'an') { a.an = e.target.checked; z.classList.toggle('aus', !a.an); $('[data-act=rein-los]').disabled = !fund.alben.some(x => x.an); return; } a[k] = k === 'year' ? e.target.value.replace(/\D/g, '') : e.target.value; if (k !== 'year') z.querySelector('.rk').innerHTML = String(html`${kennt(a)}`); });
  /** Zielname und fehlende Etiketten je Titel */
  function plan(a) {
    const artist = a.artist.trim(), name = a.name.trim() || 'Ohne Titel', va = who(artist) === 'various artists', cd = new Set(a.rows.map(t => t.d)).size > 1, ord = [artist, a.year ? `${name} (${a.year})` : name], rows = [...a.rows].sort((x, y) => x.d - y.d || (x.n || 999) - (y.n || 999) || x.t.localeCompare(y.t, 'de', { numeric: true }));
    const cov = { dir: ord.join('/'), ...(a.pic ? { p: a.pic } : a.url ? { url: a.url } : {}) };
    return { cov, items: rows.map((t, i) => {
      const n = t.n || (rows.length > 1 ? i + 1 : 0), wer = !t.a || t.a === a.alt || who(t.a) === who(a.alt) ? artist : t.a, r = roh.get(t.f), y = +a.year || 0;
      const richtig = r.t === t.t && r.a === wer && r.al === name && (!n || r.n === n) && (!r.b ? !va && who(parts(wer)[0]) === who(artist) : r.b === artist);
      return { p: t.f, to: [...ord, `${cd ? t.d + '-' : ''}${n ? String(n).padStart(2, '0') + ' ' : ''}${va ? wer + ' - ' : ''}${t.t}`], ...(!richtig && { tags: { a: wer, b: artist, al: name, t: t.t, n, d: t.d || 1, y, g: a.g || '' } }) };
    }) };
  }
  async function los(link) {
    const l = fund.alben.filter(a => a.an), leer = l.find(a => !a.artist.trim()); if (leer && !link) { toast(`Von wem ist „${leer.name}“?`); $(`.reina[data-i="${fund.alben.indexOf(leer)}"] [data-rein=artist]`)?.focus(); return; }
    const p = l.map(plan), items = p.flatMap(x => x.items); dlg().close(); toast(link ? 'Verknüpfe …' : `Kopiere ${items.length} Titel …`); window.pkImport = (n, t) => { if (n % 5 === 0) toast(`Kopiere ${n} von ${t} …`); };
    const r = await nativ({ cmd: 'import', items, covers: p.map(x => x.cov), link: !!link }); fund = null; await W.nimm(r); toast(`${nAlb(l.length)} hinzugefügt`);
    const id = l.length === 1 && [E.kennung(l[0].artist || l[0].alt, l[0].name)].find(k => E.albumVon(k)); if (id) location.hash = '#/album/' + id; else { location.hash = '#/shelf'; render(true); }
    if (E.nasDa()) E.nasSuchen().catch(() => {}); bilder();
  }

  // ---------- Reiter „Dateien“ in der Sammlung ----------
  function quellen() {
    const { own } = W, nas = E.nasDa(), weg = E.eigen.weg.length;
    return html`${IS_APP ? html`<div class="ibar">${E.eigen.ziel ? html`<button class="pill" data-act="rein-wahl">${I.plus}Musik hinzufügen</button>` : ''}<button class="pill" data-act="scan">Ordner einlesen</button>${own.dirs.length ? html`<button class="link" data-act="rescan">Neu einlesen</button> <button class="link" data-act="unscan">Entfernen</button>` : ''}</div>${E.eigen.ziel ? html`<p class="hint">Zieh Musikdateien, Ordner oder eine ZIP von Bandcamp einfach ins Fenster. Ich sortiere sie ein und verbinde sie mit deiner Mediathek.</p>` : html`<p class="hint">Abspielen und Hereinziehen kann erst die neue Mac-App, ein Mal neu laden genügt.</p>`}${own.busy || own.dirs.length ? html`<p class="hint slim">${own.busy || own.dirs.map(kurz).join(', ')}</p>` : ''}` : ''}
      <p class="hint slim">${nas ? html`Synology: ${E.eigen.busy ? 'lese die Titel ein …' : E.eigen.fehler || `${E.eigen.nas.length} Titel`} <button class="link" data-act="nas">Einstellen</button>` : html`${IS_APP ? 'Mit einer Synology hörst du dieselben Dateien auch auf dem iPhone. ' : 'Eigene Musik hörst du hier über deine Synology. '}<button class="link" data-act="nas">Synology verbinden</button>`}${weg ? html` · ${weg} ausgeblendet <button class="link" data-act="eigen-alle">Wieder zeigen</button>` : ''}</p>`;
  }

  // ---------- Synology ----------
  async function synology() {
    if (E.nasDa()) {
      zeig(html`<form method="dialog" class="smart"><h3>Synology</h3><p>${E.nasName()}: ${E.eigen.fehler || `${E.eigen.nas.length} Titel`}</p><div class="btns drei"><button value="weg">Trennen</button><button value="neu">Neu einlesen</button><button class="ok" value="">Fertig</button></div></form>`); await zu();
      if (dlg().returnValue === 'neu') { toast('Die Synology sucht nach neuer Musik …'); const n = await E.nasSuchen(); toast(`${n} Titel auf der Synology`); }
      if (dlg().returnValue === 'weg' && await ask('Synology trennen?', { text: 'Ihre Alben verschwinden hier. Auf der Synology bleibt alles, wie es ist.', ok: 'Trennen', red: true })) { if (Wo.wolke.ort === 'nas') await Wo.trennen(); await E.nasTrennen(); render(true); } return;
    }
    zeig(html`<form method="dialog" class="smart nasf"><h3>Synology verbinden</h3><p>Dafür muss auf der Synology einmal Navidrome laufen, ein kostenloser Musikserver. <button type="button" class="link" data-act="nas-hilfe">So richtest du ihn ein</button></p>
      <label>Adresse<input name="u" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="${IS_IOS ? 'https://name.xyz.ts.net' : '192.168.178.20'}"></label><label>Benutzername<input name="n" required autocomplete="off" autocapitalize="none" spellcheck="false"></label><label>Passwort<input name="p" type="password" required autocomplete="off"></label><p class="iderr" role="alert"></p>
      <p class="hint slim">${IS_IOS ? 'Auf dem iPhone geht nur die Adresse mit https von Tailscale. ' : ''}Benutzer und Passwort sind die, die du in Navidrome angelegt hast. Das Passwort wird nicht gespeichert, nur ein Schlüssel daraus, und der bleibt auf diesem Gerät.</p><div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button type="button" class="ok" data-act="nas-los">Verbinden</button></div></form>`);
  }
  async function nasLos(b) {
    const v = k => $(`[name=${k}]`).value, err = $('.iderr'); if (!v('u').trim() || !v('n').trim() || !v('p')) { err.textContent = 'Bitte alle drei Felder ausfüllen.'; return; }
    b.disabled = true; b.textContent = 'Verbinde …'; err.textContent = '';
    try { const n = await E.nasVerbinden(v('u'), v('n'), v('p')); dlg().close(); toast(n ? `Verbunden, ${n} Titel gefunden` : 'Verbunden. Dort liegt noch keine Musik.'); location.hash = '#/shelf'; render(true); bilder(); }
    catch (e) { if ($('.iderr')) { err.textContent = e.message; b.disabled = false; b.textContent = 'Verbinden'; } else throw e; }
  }

  // ---------- Abgleich zwischen den Geräten ----------
  const vor = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : `vor ${Math.round(m / 60)} Std.`; };
  function abgleich() {
    const w = Wo.wolke, r = (v, t, s, x = '') => html`<button type="button" class="ortw ${w.ort === v ? 'on' : ''}" data-act="ort" data-v="${v}" aria-pressed="${w.ort === v ? 'true' : 'false'}"><b>${t}</b><small>${s}</small>${x}</button>`;
    zeig(html`<form method="dialog" class="smart"><h3>Abgleich zwischen deinen Geräten</h3><p>Hier liegen Crates, Favoriten, Bewertungen, Labels, gemerkte Konzerte, Notizen und der Verlauf. Über Dropbox oder Synology teilen sich die Geräte auch die Suche nach Neuheiten und Tempo, und die tägliche Sicherung liegt dort mit. Stell es auf jedem Gerät gleich ein.</p>
      ${r('', 'Nur Spotify', 'Wie bisher über Playlists. Kann dauern, wenn Spotify bremst.')}${r('dropbox', 'Dropbox', 'Kommt in Sekunden an, überall. Die App sieht nur ihren eigenen Ordner.')}${r('nas', 'Synology', E.nasDa() ? 'Bleibt ganz bei dir. Am iPhone unterwegs nur mit Tailscale.' : 'Erst die Synology verbinden.')}
      ${w.ort ? html`<p class="hint slim">${w.fehler || (w.at ? `Abgeglichen ${vor(w.at)}.` : 'Gleiche ab …')} Spotify bekommt weiter eine Kopie deiner Crates.</p>` : ''}<div class="btns"><button value="">Fertig</button></div></form>`);
  }
  async function ort(v) {
    if (v === Wo.wolke.ort) return; if (v === 'nas' && !E.nasDa()) return synology(); if (v === 'dropbox') return dropbox();
    if (!v) { if (!await ask('Wieder nur über Spotify?', { text: 'Dieses Gerät gleicht dann nicht mehr über den gemeinsamen Speicher ab. Was dort liegt, bleibt liegen.', ok: 'Umstellen' })) return; await Wo.trennen(); toast('Abgleich läuft wieder über Spotify'); return render(true); }
    Wo.setzeOrt('nas'); await Wo.saat(); await Wo.abgleich(); toast(Wo.wolke.fehler || 'Abgleich läuft über die Synology'); render(true); abgleich();
  }
  const zeile = v => html`<div class="cp"><span><code>${v}</code></span><button type="button" class="kopie" data-act="setup-copy" data-v="${v}">Kopieren</button></div>`;
  function dropbox() {
    if (Wo.dropboxKey()) return dbxLos('');
    zeig(html`<form method="dialog" class="smart"><h3>Dropbox verbinden</h3><p>Dropbox möchte einmal einen eigenen Zugang für die App, so wie Spotify.</p><ol class="steps"><li>Öffne <a class="link" href="https://www.dropbox.com/developers/apps/create" target="_blank" rel="noopener">dropbox.com/developers/apps</a> und melde dich an.</li><li>Wähle „Scoped access“, dann „App folder“, und gib einen Namen ein.</li><li>Unter „Permissions“ <b>files.content.read</b> und <b>files.content.write</b> anhaken und speichern.</li><li>Unter „Settings“ bei „Redirect URIs“ beide Adressen hinzufügen:${BACK.map(zeile)}</li><li>Den „App key“ hier einfügen. Das „App secret“ brauchst du nicht.</li></ol><input id="dbk" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="App key" placeholder="App key"><p class="iderr" role="alert"></p><div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button type="button" class="ok" data-act="dbx-los">Weiter</button></div></form>`);
  }
  async function dbxLos(k) { try { await Wo.dropboxAnmelden(k); if (IS_APP) { dlg().close(); toast('Bestätige die Anmeldung im Browser.'); } } catch (e) { const x = dlg().open && $('.iderr'); if (x) x.textContent = e.message; else throw e; } }

  // ---------- Regelmäßig nachsehen ----------
  let sucht = false; const bilder = async () => { if (sucht) return; sucht = true; try { await E.bilderSuchen(async (a, b) => (await appleCover(a, b))?.big || ''); } finally { sucht = false; } };
  async function schau() {
    if (E.nasDa()) await E.nasHolen().catch(() => {});
    if (IS_APP && W.own.dirs.length && E.eigen.ziel && Date.now() - zuletzt > 9e5 && !W.own.busy) { zuletzt = Date.now(); const r = await nativ({ cmd: 'scan' }).catch(() => null), sig = r && JSON.stringify(r.rows.map(x => [x.p, x.t, x.a, x.al])); if (r && sig !== stand) { stand = sig; await W.nimm(r); } }
    bilder().catch(() => {});
  }
  let zuletzt = 0, stand = '';
  function starte() { setTimeout(() => schau().catch(() => {}), 4000); for (const [t, n] of [[document, 'visibilitychange'], [window, 'focus'], [window, 'pk:active']]) t.addEventListener(n, () => { if (!document.hidden) schau().catch(() => {}); }); }
  if (IS_APP) document.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });

  return { quellen, synology, abgleich, starte, acts: {
    nas: synology, 'nas-los': nasLos, 'nas-hilfe': () => openWeb(GUIDE + '#synology'), ort: b => ort(b.dataset.v), abgleich, 'dbx-los': () => dbxLos($('#dbk').value.trim()),
    'rein-wahl': () => nativ({ cmd: 'waehlen' }), 'rein-los': () => los(false), 'rein-link': () => los(true), 'rein-ziel': async () => { const z = await nativ({ cmd: 'ziel' }); if (z) { E.eigen.ziel = fund.ziel = z; $('.ziel b').textContent = kurz(z); } }, 'eigen-alle': async () => { await E.zeigeAlle(); render(true); },
  } };
}
