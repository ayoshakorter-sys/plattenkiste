// Oberfläche für eigene Musik: Dateien hereinziehen und einsortieren, Synology verbinden, Speicher für den Abgleich wählen.
import { IS_APP, IS_IOS, REDIRECT } from './config.js';
import * as E from './eigen.js';
import * as W from './own.js';
import * as L from './library.js';
import * as Wo from './wolke.js';
import * as AP from './apple.js';
import { rgCover } from './catalog.js';
import { mb } from './mbrainz.js';
import { twin, who, parts, namen } from './shard.js';
import { I } from './icons.js';
import { BACK, GUIDE } from './einrichten.js';

const nativ = m => window.webkit.messageHandlers.pk.postMessage(m), AUDIO = /\.(mp3|m4a|aac|flac|wav|aiff?|alac|ogg|opus|zip)$/i;
export function ablage({ html, dlg, ask, toast, guard, render, cover, nAlb, route, openWeb, idle, waehle }) {
  const $ = s => dlg().querySelector(s), zeig = h => { const d = dlg(); if (d.open) d.close(); d.innerHTML = h; d.returnValue = ''; d.showModal(); }, zu = () => new Promise(r => { const d = dlg(), f = () => { if (d.open) return; d.removeEventListener('close', f); r(); }; d.addEventListener('close', f); }); // das Schließen des vorigen Dialogs meldet sich manchmal erst jetzt
  const kurz = p => (p || '').replace(/^\/Users\/[^/]+/, '~').replace(/^\/Volumes\//, '');
  /** „A meets B“, „A & B“ und „A feat. B“ sind dieselben Leute. Der Titel muss stimmen, dann genügt ein gemeinsamer Name; der mit den meisten gewinnt */
  const passt = (artist, l) => { const n = new Set(namen(artist)), z = x => who(x) === who(artist) ? 99 : namen(x).filter(y => n.has(y)).length; return l.map(a => [z(a.artist), a]).filter(x => x[0]).sort((x, y) => y[0] - x[0])[0]?.[1]; };
  const appleCover = async (artist, album) => { const l = (await AP.searchAlbums(`${artist} ${album}`)).filter(a => twin(a.name) === twin(album)); return passt(artist, l.map(a => ({ artist: a.artists.map(x => x.name).join(' & '), big: a.big, year: a.year, name: a.name }))); };
  /** Was Apple nicht hat, kennt oft MusicBrainz mit dem Cover Art Archive */
  async function archivCover(artist, album) {
    const q = `releasegroup:"${album.replace(/["\\]/g, ' ')}" AND artist:(${namen(artist).map(x => `"${x.replace(/["\\]/g, ' ')}"`).join(' OR ')})`, r = await mb('release-group?limit=10&query=' + encodeURIComponent(q));
    const g = passt(artist, (r?.['release-groups'] || []).filter(g => twin(g.title) === twin(album)).map(g => ({ artist: (g['artist-credit'] || []).map(c => c.name).join(' & '), id: g.id, year: +(g['first-release-date'] || '').slice(0, 4) || 0 }))); if (!g) return null;
    const big = rgCover(g.id, 500); return await new Promise(ok => { const i = new Image(); i.onload = () => ok(true); i.onerror = () => ok(false); i.src = big; setTimeout(ok, 15000, false); }) ? { ...g, big } : null;
  }
  const findeCover = async (artist, album) => { const a = await appleCover(artist, album).catch(() => null); return a?.big ? a : await archivCover(artist, album).catch(() => null) || a; };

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
    for (const [i, a] of fund.alben.entries()) if (a.artist && (!a.bild || !a.year) && i < 12) { const x = await findeCover(a.artist, a.name); if (fund !== me || !$('.rein')) return; if (!x) continue; const z = $(`.reina[data-i="${i}"]`); if (!a.bild && x.big) { a.url = x.big; z.querySelector('.rb').innerHTML = String(cover(x.big, '', a.name)); } const y = z.querySelector('[data-rein=year]'); if (!a.year && x.year && !y.value) { a.year = y.value = x.year; } }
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
    const r = await nativ({ cmd: 'import', items, covers: p.map(x => x.cov), link: !!link }); fund = null; await W.nimm(r, !link); toast(`${nAlb(l.length)} hinzugefügt`);
    const id = l.length === 1 && [E.kennung(l[0].artist || l[0].alt, l[0].name)].find(k => E.albumVon(k)); if (id) location.hash = '#/album/' + id; else { location.hash = '#/shelf'; render(true); }
    if (E.nasDa()) E.nasSuchen().catch(() => {}); bilder();
  }

  // ---------- Angaben ändern ----------
  let auf = null; // { a, artist, name, year, bild, cov, fremd }
  async function aendern(id) {
    const a = E.albumVon(id); if (!a) return; const ps = a.tracks.flatMap(t => t.wo.ps), fremd = ps.filter(p => !E.imHaus(p)), nurNas = a.eigen.s && !ps.some(p => p.startsWith('/Volumes/')) && !!E.nasDa();
    auf = { a, artist: a.wer, name: a.name, year: a.year || '', bild: a.big, cov: null, fremd: fremd.length > 0 };
    zeig(html`<form method="dialog" class="smart rein"><h3>Angaben ändern</h3><div class="reinl"><div class="reina"><span class="rb">${cover(auf.bild, '', a.name)}</span><div class="rf"><input data-auf="name" value="${a.name}" aria-label="Album" placeholder="Album"><input data-auf="artist" value="${auf.artist}" aria-label="Künstler" placeholder="Künstler"><div class="rz"><input data-auf="year" value="${auf.year}" inputmode="numeric" maxlength="4" aria-label="Jahr" placeholder="Jahr"><small>${a.total} Titel · ${a.ext.toUpperCase()}</small></div><small class="rk"></small></div></div></div>
      ${fremd.length ? '' : html`<p class="covz"><button type="button" class="link" data-act="auf-suchen">Cover suchen</button><button type="button" class="link" data-act="auf-bild">Eigenes Bild …</button></p>`}
      <p class="hint slim">${fremd.length ? 'Die Angaben kommen in deine Dateien. Sie bleiben, wo sie liegen, und behalten ihren Namen.' : 'Die Angaben kommen in die Dateien, und Ordner und Dateinamen ziehen mit. Stern, Bewertung, Crates und Notizen bleiben dran.'}${nurNas ? ' Auf der Synology liegt es auch. Dort kann ich es erst ändern, wenn neue Dateien direkt auf die Synology gehen.' : ''}</p><p class="iderr" role="alert"></p>
      <div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button type="button" class="ok" data-act="auf-los">Speichern</button></div></form>`);
  }
  document.addEventListener('input', e => { const k = e.target.dataset?.auf; if (k && auf) auf[k] = k === 'year' ? e.target.value.replace(/\D/g, '') : e.target.value; });
  const zeigBild = (u, sag) => { $('.rb').innerHTML = String(cover(u, '', auf.name)); $('.rk').textContent = sag; };
  async function aufSuchen(b) {
    const me = auf; b.disabled = true; $('.rk').textContent = 'Suche ein Cover …';
    try { const x = await findeCover(me.artist, me.name); if (auf !== me || !$('.rb')) return; if (!x?.big) { $('.rk').textContent = 'Kein Cover gefunden. Stimmen Künstler und Album?'; return; } me.cov = { url: x.big }; zeigBild(x.big, `Gefunden bei „${x.artist}“`); if (!me.year && x.year) me.year = $('[data-auf=year]').value = x.year; } finally { b.disabled = false; }
  }
  async function aufBild() { const me = auf, p = await nativ({ cmd: 'bildwahl' }); if (!p || auf !== me) return; me.cov = { p }; zeigBild(E.vorschau(p), 'Eigenes Bild'); }
  async function aufLos(b) {
    const me = auf, { a } = me, artist = me.artist.trim(), name = me.name.trim(), year = +me.year || 0, war = a.wer, err = $('.iderr'); err.textContent = '';
    if (!artist || !name) { err.textContent = artist ? 'Wie heißt das Album?' : 'Von wem ist das Album?'; return; }
    const neu = E.kennung(artist, name), gleich = artist === war && name === a.name && year === (a.year || 0); if (gleich && !me.cov) return dlg().close();
    const da = neu !== a.id && E.albumVon(neu); b.disabled = true; b.textContent = 'Speichere …'; window.pkImport = (n, t) => { if (auf === me) b.textContent = `Speichere ${n} von ${t} …`; };
    try {
      const leute = String(namen(artist).sort()) !== String(namen(war).sort()), x = L.anhang(a.id), va = who(artist) === 'various artists', cd = new Set(a.tracks.map(t => t.d)).size > 1, ordner = [artist, year ? `${name} (${year})` : name];
      const items = a.tracks.flatMap(t => t.wo.ps.map(p => { const wer = !t.a || who(t.a) === who(war) ? artist : t.a; return { p, to: [...ordner, `${cd ? t.d + '-' : ''}${String(t.n).padStart(2, '0')} ${va ? wer + ' - ' : ''}${t.name}`], tags: { a: wer, b: artist, al: name, t: t.name, n: t.n, d: t.d || 1, ...(year !== (a.year || 0) && { y: year }), ...(leute && { wer: true }) } }; }));
      const r = await nativ(gleich ? { cmd: 'cover', ps: items.map(i => i.p), cover: me.cov } : { cmd: 'aendern', items, cover: me.cov || undefined });
      if (!gleich) await E.umbenannt(a.id, neu, { artist, name, year }); if (me.cov) E.neuesBild(neu); await W.nimm(r, true); await L.haengeUm(a.id, neu, x);
      auf = null; dlg().close(); toast(da ? `Mit „${da.name}“ zusammengelegt` : 'Geändert'); if (route()[0] === 'album' && route()[1] === a.id && neu !== a.id) location.replace('#/album/' + neu); else render(true);
      if (E.nasDa()) E.nasSuchen().catch(() => {}); bilder();
    } catch (e) { if ($('.iderr')) { $('.iderr').textContent = e.message; b.disabled = false; b.textContent = 'Speichern'; } else throw e; }
  }

  // ---------- Neue Dateien direkt auf die Synology ----------
  const mbText = n => n < 1000 ? `${n} MB` : `${(n / 1000).toFixed(1).replace('.', ',')} GB`, aufNas = () => (E.eigen.ziel || '').startsWith('/Volumes/');
  const frage = async (t, text, ok, nein) => { zeig(html`<form method="dialog" class="smart"><h3>${t}</h3><p>${text}</p><div class="btns"><button value="">${nein}</button><button class="ok" value="ok">${ok}</button></div></form>`); await zu(); return dlg().returnValue === 'ok'; };
  async function nasOrdner(gefragt) {
    if (!E.nasDa()) return synology();
    if (gefragt !== true && !await frage('Neue Musik direkt auf die Synology?', 'Dann landet alles, was du hier hereinziehst, gleich dort und läuft auch auf dem iPhone. Dein Mac fragt dafür einmal nach dem Login der Synology selbst, nicht nach dem von Navidrome. Setz das Häkchen beim Schlüsselbund und wähle den Musikordner.', 'Weiter', 'Später')) return;
    toast('Verbinde den Musikordner …'); const r = await nativ({ cmd: 'ordner', host: new URL('http://' + E.nasHaus()).hostname }); if (!r) return; await E.frisch(); render(true);
    if (!r.n) return toast(`Neue Musik landet jetzt in „${kurz(r.p)}“ auf der Synology`);
    if (!await frage(r.alben === 1 ? 'Ein Album mitnehmen?' : `${nAlb(r.alben)} mitnehmen?`, `${r.n} Titel (${mbText(r.mb)}) liegen bisher nur auf diesem Mac. Ich kopiere sie auf die Synology. Die Originale bleiben hier.`, 'Mitnehmen', 'Nur Neues')) return toast('Neue Musik landet jetzt auf der Synology');
    await mitnehmen(r.n);
  }
  async function mitnehmen(n) {
    toast(`Kopiere ${n} Titel auf die Synology …`); window.pkImport = (i, t) => { if (i % 2 === 0 || i === t) toast(`Kopiere auf die Synology: ${i} von ${t} …`); };
    const r = await nativ({ cmd: 'mitnehmen' }); await W.nimm(r, true); toast('Alles kopiert. Navidrome liest es ein …'); await E.nasSuchen(); render(true);
    // Liest Navidrome wirklich diesen Ordner?
    const dort = E.eigen.alben.filter(a => a.tracks.some(t => t.wo.ps.some(p => p.startsWith(E.eigen.ziel + '/')))), da = dort.filter(a => a.eigen.s).length;
    if (dort.length && !da) return void await frage('Kopiert, aber Navidrome sieht es nicht', `Die Dateien liegen jetzt in „${kurz(E.eigen.ziel)}“ auf der Synology. Navidrome liest offenbar einen anderen Ordner oder darf diesen nicht öffnen. Wie du das einstellst, steht in der Anleitung unter Synology.`, 'Verstanden', 'Schließen');
    toast(r.n ? `${r.n} Titel liegen jetzt auf der Synology` : 'War schon alles dort'); bilder();
  }
  window.pkOrdner = () => { zuletzt = 0; stand = ''; schau().catch(() => {}); };

  // ---------- Ein ganzer Musikordner auf einmal ----------
  /** in: steht in der Mediathek, dop: dort schon über Spotify, ganz: Album, einzeln: nur ein paar Titel davon */
  const sorte = a => !a.eigen || !a.still ? 'in' : L.spotifyZu(a) ? 'dop' : a.total > 3 || (a.total > 1 && Math.max(...a.tracks.map(t => t.n)) === a.total) ? 'ganz' : 'einzeln';
  const offen = () => { const m = { dop: [], ganz: [], einzeln: [], in: [] }; E.eigen.alben.forEach(a => { if (a.still) m[sorte(a)].push(a.id); }); return m; };
  const mal = (n, e, m) => `${n.toLocaleString('de-DE')} ${n === 1 ? e : m}`;
  function frageNeu() {
    if (E.eigen.gefragt) return ''; const m = offen(), g = m.ganz.length, e = m.einzeln.length, d = m.dop.length; if (!g && !e) return '';
    return html`<div class="neuq"><b>${mal(g + e + d, 'neues Album', 'neue Alben')} in deinen Dateien</b><p>${d ? `${mal(d, 'davon hast', 'davon hast')} du schon über Spotify. ` : ''}${[g && mal(g, 'ganzes Album', 'ganze Alben'), e && `${g ? e.toLocaleString('de-DE') : mal(e, 'Album', 'Alben')} mit nur einzelnen Titeln`].filter(Boolean).join(' und ')} ${g + e === 1 ? 'fehlt' : 'fehlen'} in deiner Mediathek. Hören und suchen kannst du alles, auch ohne es aufzunehmen.</p>
      <div class="ibar">${g ? html`<button class="primary" data-act="neu-rein" data-v="ganz">${mal(g, 'Album', 'Alben')} aufnehmen</button>` : ''}${e ? html`<button class="${g ? 'pill' : 'primary'}" data-act="neu-rein" data-v="alles">Alles aufnehmen</button>` : ''}<button class="pill" data-act="neu-wahl">Selbst aussuchen</button><button class="link" data-act="neu-nein">So lassen</button></div></div>`;
  }
  async function neuRein(v) { const m = offen(), l = v === 'alles' ? [...m.ganz, ...m.einzeln] : m.ganz; await L.aufnehmen(l); await E.sagNichts(); render(true); toast(`${mal(l.length, 'Album', 'Alben')} in deiner Mediathek`); }

  // ---------- Reiter „Dateien“ in der Sammlung ----------
  function quellen() {
    const { own } = W, nas = E.nasDa(), weg = E.eigen.weg.length;
    return html`${IS_APP ? html`<div class="ibar">${E.eigen.ziel ? html`<button class="pill" data-act="rein-wahl">${I.plus}Musik hinzufügen</button>` : ''}<button class="pill" data-act="scan">Ordner einlesen</button>${own.dirs.length ? html`<button class="link" data-act="rescan">Neu einlesen</button> <button class="link" data-act="unscan">Entfernen</button>` : ''}</div>${E.eigen.ziel ? html`<p class="hint">Zieh Musikdateien, Ordner oder eine ZIP von Bandcamp einfach ins Fenster. Ich sortiere sie ein und verbinde sie mit deiner Mediathek.</p>` : html`<p class="hint">Abspielen und Hereinziehen kann erst die neue Mac-App, ein Mal neu laden genügt.</p>`}${own.busy || own.dirs.length ? html`<p class="hint slim">${own.busy || own.dirs.map(kurz).join(', ')}</p>` : ''}` : ''}
      <p class="hint slim">${nas ? html`Synology: <span class="liest">${nasStand()}</span> <button class="link" data-act="nas">Einstellen</button>` : html`${IS_APP ? 'Mit einer Synology hörst du dieselben Dateien auch auf dem iPhone. ' : 'Eigene Musik hörst du hier über deine Synology. '}<button class="link" data-act="nas">Synology verbinden</button>`}${weg ? html` · ${weg} ausgeblendet <button class="link" data-act="eigen-alle">Wieder zeigen</button>` : ''}</p>`;
  }

  // ---------- Synology ----------
  const nasStand = () => E.eigen.liest ? `Navidrome liest gerade ein, ${E.eigen.liest.toLocaleString('de-DE')} Titel bisher` : E.eigen.busy ? 'lese die Titel ein …' : E.eigen.fehler || `${E.eigen.nas.length.toLocaleString('de-DE')} Titel`;
  addEventListener('pk-liest', () => document.querySelectorAll('.liest').forEach(e => { e.textContent = nasStand(); }));
  async function synology() {
    if (E.nasDa()) {
      zeig(html`<form method="dialog" class="smart"><h3>Synology</h3><p>${E.nasName()}: <span class="liest">${nasStand()}</span></p>${E.nasHaus() !== E.nasFern().replace(/^https?:\/\//, '') ? html`<p class="ziel">${E.nasFern() ? html`Unterwegs <b>${E.nasFern().replace(/^https?:\/\//, '')}</b><button type="button" class="link" data-act="nas-fern">Ändern</button>` : html`Unterwegs geht es noch nicht. <button type="button" class="link" data-act="nas-fern">Einrichten</button>`}</p>` : ''}${E.kannOrdner() ? html`<p class="ziel">Neue Dateien landen in <b>${kurz(E.eigen.ziel)}</b><button type="button" class="link" data-act="nas-ordner">${aufNas() ? 'Alben vom Mac mitnehmen' : 'Auf die Synology legen'}</button></p>` : ''}<p class="ziel">Liegt noch mehr Musik auf der Synology? <button type="button" class="link" data-act="nas-dazu">Ordner dazunehmen</button></p><div class="btns drei"><button value="weg">Trennen</button><button value="neu">Neu einlesen</button><button class="ok" value="">Fertig</button></div></form>`); await zu();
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
    try { const n = await E.nasVerbinden(v('u'), v('n'), v('p')); dlg().close(); toast(E.eigen.liest ? 'Verbunden. Navidrome liest gerade noch ein.' : n ? `Verbunden, ${n} Titel gefunden` : 'Verbunden. Dort liegt noch keine Musik.'); location.hash = '#/shelf'; render(true); bilder(); if (E.kannOrdner() && !aufNas()) await nasOrdner(); }
    catch (e) { if ($('.iderr')) { err.textContent = e.message; b.disabled = false; b.textContent = 'Verbinden'; } else throw e; }
  }

  /** Noch ein Ordner für Navidrome, etwa die große alte Musiksammlung */
  function dazu() {
    const vor = W.own.dirs.find(d => d.startsWith('/Volumes/') && !(E.eigen.ziel + '/').startsWith(d + '/')) || '';
    zeig(html`<form method="dialog" class="smart nasf"><h3>Musikordner dazunehmen</h3><p>Navidrome liest dann auch diesen Ordner. Nichts wird kopiert oder verändert, und du hörst alles auf Mac und iPhone.</p>
      <label>Ordner<input name="o" value="${vor}" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Medien/Musik"></label><label>Passwort von Navidrome<input name="p" type="password" autocomplete="off"></label><p class="iderr" role="alert"></p>
      <p class="hint slim">Der Ordner so, wie er im Finder heißt, oder die ganze Adresse mit smb://. Navidrome muss ihn öffnen dürfen. <button type="button" class="link" data-act="nas-rechte">So gibst du das Recht</button></p><div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button type="button" class="ok" data-act="dazu-los">Dazunehmen</button></div></form>`);
  }
  async function dazuLos(b) {
    const err = $('.iderr'), v = k => $(`[name=${k}]`).value; if (!v('o').trim() || !v('p')) { err.textContent = 'Bitte beide Felder ausfüllen.'; return; } b.disabled = true; b.textContent = 'Prüfe …'; err.textContent = '';
    try { await E.nasDazu(v('o'), v('p')); } catch (e) { if (!$('.iderr')) throw e; err.textContent = e.message; b.disabled = false; b.textContent = 'Dazunehmen'; return; }
    dlg().close(); toast('Navidrome liest den Ordner ein. Beim ersten Mal kann das dauern, du kannst weiterhören.'); location.hash = '#/shelf'; const n = await E.nasSuchen(); render(true); bilder(); toast(`Fertig, ${n.toLocaleString('de-DE')} Titel auf der Synology`);
  }

  /** Zweite Adresse, über die dieses Gerät die Synology von überall erreicht */
  function fern() {
    zeig(html`<form method="dialog" class="smart nasf"><h3>Von unterwegs hören</h3><p>Dafür laufen auf der Synology und auf diesem Gerät Tailscale, beides mit demselben Konto. <button type="button" class="link" data-act="nas-hilfe">So richtest du es ein</button></p>
      <label>Adresse von Tailscale<input name="f" value="${E.nasFern()}" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="https://name.xyz.ts.net"></label><p class="iderr" role="alert"></p><p class="hint slim">Zu Hause bleibt die App beim direkten Weg, unterwegs nimmt sie von selbst diesen.</p><div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button type="button" class="ok" data-act="fern-los">Speichern</button></div></form>`);
  }
  async function fernLos(b) {
    const err = $('.iderr'), v = $('[name=f]').value; b.disabled = true; b.textContent = 'Prüfe …'; err.textContent = '';
    try { const u = await E.nasFernSetzen(v); dlg().close(); toast(u ? 'Deine Musik läuft jetzt auch unterwegs' : 'Adresse für unterwegs entfernt'); render(true); }
    catch (e) { if ($('.iderr')) { err.textContent = e.message; b.disabled = false; b.textContent = 'Speichern'; } else throw e; }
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
  let sucht = false; const bilder = async () => { if (sucht) return; sucht = true; try { await E.bilderSuchen(async a => {
    const x = await findeCover(a.wer, a.name); if (!x?.big) return ''; const ps = a.tracks.flatMap(t => t.wo.ps).filter(E.imHaus); // im eigenen Ordner gleich dazulegen, dann hat es auch die Synology
    if (ps.length && !a.tracks[0].wo.weg && E.kannOrdner() && !(auf || fund)) { const r = await nativ({ cmd: 'cover', ps, cover: { url: x.big } }).catch(() => null); if (r) { await W.nimm(r); if (E.nasDa()) E.nasSuchen().catch(() => {}); } } return x.big;
  }); } finally { sucht = false; } };
  async function schau() {
    if (E.nasDa()) { await E.nasWegPruefen().catch(() => {}); await E.nasHolen().catch(() => {}); }
    if (IS_APP && W.own.dirs.length && E.eigen.ziel && Date.now() - zuletzt > 9e5 && !W.own.busy) { zuletzt = Date.now(); const r = await nativ({ cmd: 'scan', still: true }).catch(() => null), sig = r && JSON.stringify(r.rows.map(x => [x.p, x.t, x.a, x.al])); if (r && sig !== stand) { stand = sig; await W.nimm(r); } }
    bilder().catch(() => {});
  }
  let zuletzt = 0, stand = '';
  function starte() { setTimeout(() => schau().catch(() => {}), 4000); for (const [t, n] of [[document, 'visibilitychange'], [window, 'focus'], [window, 'pk:active']]) t.addEventListener(n, () => { if (!document.hidden) schau().catch(() => {}); }); }
  if (IS_APP) document.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });

  return { quellen, synology, abgleich, starte, aendern, sorte, frageNeu, acts: {
    'neu-rein': b => neuRein(b.dataset.v), 'neu-wahl': async () => { await E.sagNichts(); waehle('neu'); }, 'neu-nein': async () => { await E.sagNichts(); render(true); toast('Alles bleibt unter Dateien, dort kannst du es jederzeit aufnehmen'); },
    nas: synology, 'nas-los': nasLos, 'nas-hilfe': () => openWeb(GUIDE + '#synology'), ort: b => ort(b.dataset.v), abgleich, 'dbx-los': () => dbxLos($('#dbk').value.trim()),
    aendern: b => aendern(b.dataset.id), 'auf-suchen': aufSuchen, 'auf-bild': aufBild, 'auf-los': aufLos, 'nas-ordner': async () => { dlg().close(); await nasOrdner(aufNas()); },
    'nas-dazu': dazu, 'dazu-los': dazuLos, 'nas-rechte': () => openWeb(GUIDE + '#rechte'), 'nas-fern': fern, 'fern-los': fernLos,
    'rein-wahl': () => nativ({ cmd: 'waehlen' }), 'rein-los': () => los(false), 'rein-link': () => los(true), 'rein-ziel': async () => { const z = await nativ({ cmd: 'ziel' }); if (z) { await E.frisch(); E.eigen.ziel = fund.ziel = z; $('.ziel b').textContent = kurz(z); } }, 'eigen-alle': async () => { await E.zeigeAlle(); render(true); },
  } };
}
