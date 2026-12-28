// Seiten für Plattensammler: Plattenladen (Strichcode), Preisalarm, Wert, Ungehört, Plattenregal und Künstler-Netz.
import * as L from './library.js';
import * as W from './own.js';
import * as A from './alarm.js';
import * as N from './netz.js';
import * as R from './regal.js';
import * as H from './history.js';
import * as C from './catalog.js';
import { scanImage, valid } from './barcode.js';
import { notes } from './notes.js';
import { genres } from './genres.js';
import { daily } from './home.js';
import { bare, twin, who } from './shard.js';
import { IS_APP } from './config.js';
import { I } from './icons.js';
import { $, cmp, db, html, sleep, sortName } from './util.js';

export function keller(ui) {
  const { head, row, card, cover, shelfCard, artistLinks, artistNames, pretty, empty, spinner, route, idle, render, nAlb, wide, toast, ask, face } = ui;
  const back = () => wide.matches ? '' : 'library', here = r => route()[0] === r, tick = r => () => { if (here(r) && idle()) render(true); };
  const money = (v, c = 'EUR') => v.toLocaleString('de-DE', { style: 'currency', currency: c }), num = n => n.toLocaleString('de-DE');
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 2 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 1440 ? `vor ${Math.round(m / 60)} Std.` : `vor ${Math.round(m / 1440)} Tagen`; };
  const connect = text => empty('Erst Discogs verbinden', text, html`<button class="primary" data-act="dg-connect-here">Discogs verbinden</button>`);

  // ---------- 1 Plattenladen ----------
  const cam = { on: false, stream: null, last: '', n: 0, t: 0 }, shop = { busy: '', r: null, l: null, a: null, q: '', err: '' }; let past = null;
  const loadPast = async () => past ||= await db.get('scans').catch(() => null) || [];
  const canCam = () => !IS_APP && !!navigator.mediaDevices?.getUserMedia;
  function stopCam() { cam.stream?.getTracks().forEach(t => t.stop()); cam.stream = null; cam.on = false; clearTimeout(cam.timer); }
  async function startCam() {
    shop.err = ''; try { cam.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
    catch (e) { throw new Error(e.name === 'NotAllowedError' ? 'Die Kamera ist nicht freigegeben. Erlaube sie in den Einstellungen oder tippe die Nummer unter dem Strichcode ein.' : 'Die Kamera lässt sich gerade nicht öffnen. Tippe die Nummer unter dem Strichcode ein.'); }
    if (!here('scan')) return stopCam(); Object.assign(cam, { on: true, last: '', n: 0 }); Object.assign(shop, { r: null, l: null, a: null }); await render(true); look();
  }
  const cv = document.createElement('canvas'), detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['ean_13', 'upc_a'] }) : null;
  async function look() {
    if (!cam.on) return; const v = $('#camv'); let c = '';
    if (v?.videoWidth) {
      // Der sichtbare Ausschnitt in der Mitte; hochkant gehaltene Codes findet scanImage auch
      const vw = v.videoWidth, vh = v.videoHeight, s = Math.min(vw, vh), sw = Math.min(vw, s * 1.3), sh = s * 0.6, w = Math.min(1000, Math.round(sw)), h = Math.round(w * sh / sw); cv.width = w; cv.height = h; const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h);
      c = scanImage(x.getImageData(0, 0, w, h), 13); if (!c && detector) { const r = await detector.detect(cv).catch(() => []); c = r[0]?.rawValue?.padStart(13, '0') || ''; }
    }
    // Erst zwei gleiche Lesungen kurz hintereinander zählen
    if (c && valid(c)) { cam.n = c === cam.last && Date.now() - cam.t < 2500 ? cam.n + 1 : 1; cam.last = c; cam.t = Date.now(); if (cam.n >= 2) { stopCam(); navigator.vibrate?.(60); return find(c).catch(e => toast(e.message)); } }
    cam.timer = setTimeout(look, 90);
  }
  const code13 = q => { const d = q.replace(/[\s-]/g, ''); return /^\d{12,13}$/.test(d) && valid(d.padStart(13, '0')) ? d.padStart(13, '0') : ''; };
  async function byCode(code) {
    const alt = code[0] === '0' ? code.slice(1) : '', dg = async () => { if (!W.connected()) return []; const l = await W.discogsCode(alt || code); return l.length || !alt ? l : W.discogsCode(code); };
    const [m, d] = await Promise.all([C.mb('release?' + new URLSearchParams({ query: `barcode:${alt ? `(${code} OR ${alt})` : code}`, limit: 10 }), 5), dg().catch(() => null)]);
    const l = m?.releases || [], x = l.find(r => (r.media || []).some(y => /vinyl/i.test(y.format || ''))) || l[0], g = d?.find(r => r.kinds.includes('vinyl')) || d?.[0]; if (!x && !g) { if (!m && !d?.length) throw new Error('MusicBrainz antwortet gerade nicht. Bitte gleich noch einmal versuchen.'); return null; }
    const id = x?.['release-group']?.id; return { code, t: Date.now(), title: x?.title || g.title, artist: x ? (x['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join('') : g.artist, year: +(x?.date || '').slice(0, 4) || +g?.year || 0, rg: id ? C.rgId(id).slice(2) : '', img: id ? C.rgCover(id, 500) : g?.img || '', label: x?.['label-info']?.[0]?.label?.name || g?.label || '', format: (x?.media || []).map(y => y.format).filter(Boolean)[0] || g?.formats?.[0] || '', dg: g || null };
  }
  /** Kennt MusicBrainz nur die Platte bei Discogs, sucht der eigene Katalog nach dem Album */
  async function rgFor(r) { if (r.rg) return; const e = await C.artistEntry(r.artist).catch(() => null), x = e?.albums.find(y => twin(y.name) === twin(r.title)); if (x?.rg) r.rg = x.rg; }
  async function price(r) { if (!r.dg || !W.connected()) return; r.price = await W.pressPrice(r.dg.id).catch(() => null); }
  async function remember(r) { const l = await loadPast(); past = [{ code: r.code || '', t: Date.now(), title: r.title, artist: r.artist, rg: r.rg, img: r.img, year: r.year, dg: r.dg }, ...l.filter(x => x.title !== r.title || x.artist !== r.artist)].slice(0, 60); await db.set('scans', past).catch(() => {}); }
  async function show(r) { await rgFor(r); shop.busy = ''; shop.r = r; if (here('scan')) await render(true); await remember(r); await price(r); if (here('scan')) render(true); }
  async function find(q) {
    q = q.trim(); if (!q) return; const code = code13(q); Object.assign(shop, { busy: code ? 'Suche die Platte …' : 'Suche …', r: null, l: null, a: null, q, err: '' }); await render(true);
    try {
      if (code) { const r = await byCode(code); if (r) return await show(r); shop.err = 'Diesen Strichcode kennt noch niemand. Versuch es mit Titel oder Katalognummer.'; return; }
      const [a, l] = await Promise.all([C.search(q).catch(() => null), W.connected() ? W.discogsWords(q).catch(() => null) : null]); shop.a = (a?.albums || a || []).slice(0, 14); shop.l = l || []; if (!shop.a.length && !shop.l.length) shop.err = 'Dazu habe ich nichts gefunden.';
    } finally { shop.busy = ''; if (here('scan')) await render(true); }
  }
  const albumId = r => { const o = L.ownedBy(r.artist, r.title); if (o) return o.id; if (!r.rg) return ''; const id = 'rg' + r.rg; if (!L.peek(id)) L.seed([{ id, rg: r.rg, uri: '', name: r.title, artists: [{ id: '', name: r.artist }], img: r.img, big: '', date: String(r.year || ''), year: r.year || 0, label: r.label || '', type: 'album', total: 0, added: '', tracks: null }]); return id; };
  function found(r) {
    const id = albumId(r), mine = L.ownedBy(r.artist, r.title), has = W.has({ id: id || '-', name: r.title, artists: [{ name: r.artist }], type: '' }), kinds = Object.keys(has).map(k => W.KINDS[k]), p = r.price;
    return html`<div class="fund"><a href="${id ? '#/album/' + id : '#/scan'}">${cover(r.img)}</a><div><p class="have ${kinds.length ? 'yes' : ''}">${kinds.length ? html`${I.check}Hast du schon: ${kinds.join(', ')}` : mine ? html`${I.check}Nur gestreamt, noch nicht als Platte` : 'Hast du noch nicht'}</p><h2>${r.title}</h2><div class="by">${artistLinks([{ id: '', name: r.artist }])}</div>
      <p class="hint slim">${[r.year, r.label, r.dg?.cat, r.format].filter(Boolean).join(' · ')}</p>
      ${r.dg ? p ? html`<p class="vsum">${p.price !== null ? html`<b>ab ${money(p.price, p.cur)}</b> ${num(p.n)} ${p.n === 1 ? 'Angebot' : 'Angebote'} für diese Pressung` : 'Diese Pressung bietet gerade niemand an.'} <a class="link" href="https://www.discogs.com/${p.n ? 'sell/release' : 'release'}/${+r.dg.id}" target="_blank" rel="noopener">Discogs</a></p>` : p === null ? '' : html`<p class="vsum">Frage den Preis ab …</p>` : W.connected() ? '' : html`<p class="hint slim">Mit <button class="link" data-act="dg-connect-here">Discogs</button> siehst du hier auch den Preis.</p>`}
      <div class="row fbtns">${id ? html`<a class="chipb" href="#/album/${id}">${I.album}Zum Album</a><button class="chipb" data-act="needle" data-id="${id}">${I.disc}Reinhören</button><button class="chipb" data-act="scan-later" data-id="${id}">${I.clock}Noch hören</button>` : html`<button class="chipb" data-act="find" data-artist="${r.artist}" data-title="${r.title}">${I.search}Auf Spotify suchen</button>`}${has.vinyl ? '' : html`<button class="chipb" data-act="scan-own">${I.plus}Gekauft</button>`}</div></div></div>`;
  }
  async function scanView(put) {
    await loadPast(); const line = (r, i, act) => html`<button class="irow" data-act="${act}" data-i="${i}">${cover(r.img)}<span class="tt"><span>${r.title}</span><small>${[r.artist, r.year, r.country, r.label, r.cat].filter(Boolean).join(' · ')}</small></span></button>`;
    put(html`${head('Plattenladen', '', back())}<div class="lad">${cam.on ? html`<div class="cam"><video id="camv" playsinline muted autoplay></video><i></i></div><button class="pill wide" data-act="scan-stop">Kamera schließen</button>` : canCam() ? html`<button class="primary big" data-act="scan-start">${I.scan}Strichcode scannen</button>` : html`<p class="hint slim">Scannen geht mit der Kamera auf dem iPhone. Hier kannst du die Nummer eintippen.</p>`}
      <label class="searchbox big">${I.search}<input id="scq" type="search" placeholder="Strichcode, Titel oder Katalognummer" value="${shop.q}" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="Platte suchen"></label></div>
      ${shop.busy ? html`<p class="hint">${shop.busy}</p>${spinner}` : ''}${shop.err ? html`<p class="hint">${shop.err}</p>` : ''}${shop.r ? found(shop.r) : ''}
      ${shop.a?.length ? row('Alben', shop.a.map(a => { if (!L.peek(a.id) && !L.lib.byId.has(a.id)) L.seed([a]); return card(a, html`${artistNames(a)}<br>${a.year || ''}`); })) : ''}${shop.l?.length ? html`<h2>Vinyl bei Discogs</h2><div class="irows">${shop.l.map((r, i) => line(r, i, 'scan-pick'))}</div>` : ''}
      ${!shop.busy && !shop.r && !shop.l && past.length ? html`<h2 class="rowh">Zuletzt angesehen<button class="link" data-act="scan-clear">Leeren</button></h2><div class="irows">${past.slice(0, 20).map((r, i) => line(r, i, 'scan-past'))}</div>` : ''}`);
    const v = $('#camv'); if (v && cam.stream && v.srcObject !== cam.stream) { v.srcObject = cam.stream; v.play().catch(() => {}); }
  }
  async function bought() { const r = shop.r, a = { id: albumId(r), name: r.title, artists: [{ name: r.artist }], year: r.year, img: r.img }; if (r.dg && W.connected()) await W.addDiscogs(r.dg, a); else if (a.id) await W.mark(a.id, 'vinyl', true); else throw new Error('Diese Platte lässt sich ohne Discogs nicht eintragen.'); toast(r.dg && W.connected() ? 'In deiner Discogs-Sammlung' : 'Als Vinyl markiert'); render(true); }

  // ---------- 2 Preisalarm ----------
  const link = x => `https://www.discogs.com/${x.n ? 'sell/release' : 'release'}/${+x.rel}`;
  function alarmView() {
    const top = head('Preisalarm', A.alarms().length && W.connected() ? html`<button class="link" data-act="alarm-check" ${A.checking() ? html`disabled` : ''}>${A.checking() ? 'Prüfe …' : 'Jetzt prüfen'}</button>` : '', back()); A.checkAlarms(tick('alarm')).catch(e => console.warn(e.message));
    const l = A.alarms(); if (!W.connected()) return html`${top}${connect('Die Preise kommen von Discogs. Mit deinem Zugang sage ich dir Bescheid, sobald eine Platte unter deinem Preis zu haben ist.')}`;
    if (!l.length) return html`${top}${empty('Noch kein Alarm', 'Öffne ein Album, tippe auf „Vinyl-Preise“ und dann auf „Preisalarm“.')}`;
    return html`${top}<p class="hint slim">Geprüft wird, während die App offen ist, höchstens alle sechs Stunden. Preise ohne Versand.</p><div class="irows al">${l.map(x => html`<div class="irow ${x.hit ? 'hit' : ''}"><a href="${x.album ? '#/album/' + x.album : x.rel ? link(x) : '#/alarm'}">${cover(x.img)}</a><span class="tt"><span>${x.title || 'Lade …'}</span><small>${[x.artist, x.year].filter(Boolean).join(' · ')}</small></span><span class="vp">${x.t ? x.price !== null ? html`<b>${money(x.price, x.cur)}</b><small>${x.hit ? 'unter ' : 'dein Preis: '}${money(x.limit)}</small>` : html`<b>kein Angebot</b><small>dein Preis: ${money(x.limit)}</small>` : html`<small>wird geprüft</small>`}</span>${x.hit ? html`<a class="chipb" href="${link(x)}" target="_blank" rel="noopener">Ansehen</a>` : ''}<button class="icon" data-act="alarm-edit" data-key="${x.key}" aria-label="Preis ändern">${I.more}</button></div>`)}</div>${l[0].t ? html`<p class="hint">Stand ${ago(Math.min(...l.filter(x => x.t).map(x => x.t)))}.</p>` : ''}`;
  }
  const alarmHome = () => { const h = A.hits(); return h.length ? html`<h2 class="rowh">Unter deinem Preis<a class="link" href="#/alarm">Preisalarm</a></h2><div class="quicks">${h.slice(0, 6).map(x => html`<a class="quick" href="${link(x)}" target="_blank" rel="noopener">${cover(x.img)}<span><b>${x.title}</b><small>${money(x.price, x.cur)} statt höchstens ${money(x.limit)}</small></span></a>`)}</div>` : ''; };
  async function setAlarm(key, info, now, cur) {
    const v = await ask(cur ? 'Preis ändern' : 'Preisalarm', { value: cur ? String(cur).replace('.', ',') : now ? String(Math.max(1, Math.floor(now * 0.85))) : '', text: `${info?.title ? `„${info.title}“: ` : ''}Bis wie viel Euro soll ich Bescheid sagen?${now ? ` Gerade gibt es sie ab ${money(now)}.` : ''}`, ok: 'Merken' }); if (!v) return;
    const n = +String(v).replace(/[^\d.,]/g, '').replace(',', '.'); await A.setAlarm(key, n, info); toast('Preisalarm gemerkt'); render(true); A.checkAlarms(tick('alarm')).catch(() => {});
  }

  // ---------- 9 Wert der Sammlung ----------
  function worthView() {
    const top = head('Wert deiner Sammlung', '', back()); if (!W.connected()) return html`${top}${connect('Discogs schätzt den Wert deiner Sammlung aus echten Verkäufen.')}`;
    const w = A.cachedWorth(), own = W.own.discogs; if (own.length) A.pullSum(W.collectionValue).then(() => { if (!sumOnce) { sumOnce = true; tick('worth')(); } }).catch(() => {});
    if (!own.length) return html`${top}${empty(W.own.busy || 'Noch keine Platten', 'Sobald deine Discogs-Sammlung geladen ist, steht hier ihr Wert.')}`;
    const l = own.filter(d => w.p[d.id]?.price != null).map(d => ({ ...d, ...w.p[d.id] })).sort((a, b) => b.price - a.price), done = own.filter(d => w.p[d.id]).length, s = w.sum;
    return html`${top}${s?.mid ? html`<div class="facts three"><div><b>${s.mid}</b><span>mittlere Schätzung</span></div><div><b>${s.min}</b><span>vorsichtig</span></div><div><b>${s.max}</b><span>bester Zustand</span></div></div><p class="hint">Schätzung von Discogs aus früheren Verkäufen, für ${num(own.length)} Einträge.</p>` : spinner}
      <h2 class="rowh">Deine teuersten Stücke${A.isCounting() ? html`<button class="link" data-act="worth-stop">Anhalten</button>` : ''}</h2>${A.isCounting() ? html`<p class="hint slim">Frage Preise ab: ${num(done)} von ${num(own.length)}</p>` : done < own.length ? html`<div class="ibar"><button class="pill" data-act="worth-count">${I.euro}${done ? 'Weiter abfragen' : 'Preise abfragen'}</button></div><p class="hint slim">Discogs erlaubt etwa eine Anfrage pro Sekunde${own.length - done > 90 ? `, das dauert ungefähr ${Math.ceil((own.length - done) * 1.4 / 60)} Minuten` : ''}. Du kannst dabei weiterstöbern.</p>` : ''}
      ${l.length ? html`<div class="irows">${l.slice(0, 60).map((d, i) => html`<a class="irow" href="https://www.discogs.com/${d.n ? 'sell/release' : 'release'}/${+d.id}" target="_blank" rel="noopener"><span class="rk">${i + 1}</span>${cover(d.img)}<span class="tt"><span>${d.title}</span><small>${[d.artist, d.year, d.label].filter(Boolean).join(' · ')}</small></span><span class="vp"><b>ab ${money(d.price, d.cur)}</b><small>${num(d.n)} ${d.n === 1 ? 'Angebot' : 'Angebote'}</small></span></a>`)}</div><p class="hint">Günstigstes Angebot für genau deine Pressung, egal in welchem Zustand.</p>` : ''}`;
  }
  let sumOnce = false;

  // ---------- 3 Ungehört ----------
  let known = new Set(); const loadKnown = async () => { known = new Set(await db.get('known') || []); }, ukey = (a, t) => who(a) + '|' + twin(t);
  /** Gehört: im Verlauf mit genug Stücken, bewertet, Favorit, mit Notiz, als Platte im Schrank oder selbst abgehakt */
  function unheard() {
    const n = H.albumPlays(ukey), fav = L.favAlbumIds(), st = L.ratings(), ft = new Set(L.favTracks().map(t => t.album?.id));
    return L.shelf().filter(a => { if (known.has(a.id) || fav.has(a.id) || st.has(a.id) || ft.has(a.id) || notes.of(a.id)) return false; const h = W.has(a); if (h.vinyl || h.cd || h.tape || h.bandcamp) return false; return (n.get(ukey(a.artists[0]?.name || '', a.name)) || 0) < Math.min(4, Math.max(1, Math.ceil((a.total || 8) / 2))); });
  }
  const week = () => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.toLocaleDateString('sv'); };
  let pick = { w: '', id: '' }; const loadPick = async () => { pick = await db.get('week') || pick; };
  /** Album der Woche: bleibt die ganze Woche, bis es gehört oder abgehakt ist */
  function weekly(l) {
    const cur = l.find(a => a.id === pick.id); if (pick.w === week() && cur) return cur; if (pick.w === week() && pick.id && !pick.skip) return null;
    const love = new Map(); H.most(60).artists.forEach(([a, n]) => love.set(who(a.name), n)); const fa = L.favArtistIds(), pool = l.filter(a => a.type === 'album' && a.total > 5), good = pool.filter(a => fa.has(a.artists[0]?.id) || love.has(who(a.artists[0]?.name || ''))), from = good.length > 8 && Math.random() < 0.6 ? good : pool, a = daily(from.length ? from : l, 1, 'woche' + week() + (pick.skip || ''))[0]; if (!a) return null; pick = { w: week(), id: a.id }; db.set('week', pick).catch(() => {}); return a;
  }
  const weekBlock = a => html`<div class="fund woche"><a href="#/album/${a.id}">${cover(a.big || a.img)}</a><div><p class="have">Dein Album der Woche</p><h2>${a.name}</h2><div class="by">${artistLinks(a.artists)}</div><p class="hint slim">${[a.year, genres.of(a), a.added && `gespeichert ${new Date(a.added).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}`].filter(Boolean).join(' · ')}</p><div class="row fbtns"><button class="chipb" data-act="play" data-ctx="${a.uri}" data-album="${a.id}">${I.play}Anhören</button><button class="chipb" data-act="needle" data-id="${a.id}">${I.disc}Reinhören</button><button class="chipb" data-act="week-next">${I.shuffle}Anderes</button><button class="chipb" data-act="known" data-id="${a.id}">${I.check}Kenne ich</button></div></div></div>`;
  let unMax = 40;
  function unheardView(by = '') {
    const all = L.shelf(), l = unheard(), w = l.length ? weekly(l) : null, S = { '': ['Zuletzt gespeichert', (a, b) => cmp(b.added, a.added)], alt: ['Am längsten gespeichert', (a, b) => cmp(a.added, b.added)], kurz: ['Kurze zuerst', (a, b) => (a.total || 99) - (b.total || 99)], artist: ['Künstler', (a, b) => cmp(sortName(a.artists[0]?.name), sortName(b.artists[0]?.name))] }, cur = S[by] ? by : '', s = [...l].sort(S[cur][1]), n = all.length - l.length;
    if (!all.length) return html`${head('Ungehört', '', back())}${spinner}`;
    return html`${head('Ungehört', '', back())}${w ? weekBlock(w) : ''}<div class="bar2"><i style="width:${Math.round(n / all.length * 100)}%"></i></div><p class="hint slim">${num(n)} von ${nAlb(all.length)} kennst du. Die App zählt erst mit, seit du sie benutzt, deshalb sind es am Anfang viele. Hake ab, was du schon kennst.</p>
      <div class="chips subs nav srcs">${Object.entries(S).map(([k, [t]]) => html`<a href="#/unheard${k ? '/' + k : ''}" class="${k === cur ? 'yes' : ''}">${t}</a>`)}</div>
      ${l.length ? html`<div class="grid un">${s.slice(0, unMax).map(a => html`<div class="unc">${card(a)}<button class="kn" data-act="known" data-id="${a.id}" title="Kenne ich schon" aria-label="${a.name} kenne ich schon">${I.check}</button></div>`)}</div>${s.length > unMax ? html`<div class="pills"><button class="pill" data-act="known-page">${I.check}Diese ${unMax} kenne ich alle</button><button class="pill" data-act="un-more">Mehr anzeigen</button></div>` : ''}` : empty('Alles gehört', 'Es gibt kein Album in deiner Mediathek, das du noch nicht kennst.')}`;
  }
  async function know(ids) { ids.forEach(id => known.add(id)); if (ids.includes(pick.id)) pick = { w: week(), id: '', skip: Date.now() }; await db.set('known', [...known]); toast(ids.length > 1 ? `${nAlb(ids.length)} abgehakt` : 'Abgehakt'); render(true); }
  const weekHome = () => { const l = unheard(), w = l.length > 3 ? weekly(l) : null; return w ? html`<h2 class="rowh">Gespeichert, aber nie gehört<a class="link" href="#/unheard">Alle ${num(l.length)}</a></h2>${weekBlock(w)}` : ''; };

  // ---------- 10 Plattenregal ----------
  const width = a => a.type === 'single' || a.total < 7 ? 15 : a.total > 40 ? 40 : a.total > 22 ? 31 : 21;
  function spinesView(by) {
    const all = ui.grobFilter(L.shelf()), S = [['', 'Genre'], ['artist', 'Künstler'], ['year', 'Jahr'], ['farbe', 'Farbe']], cur = S.some(x => x[0] === by) ? by : '', nm = a => sortName(a.artists[0]?.name || ''), hue = a => { const t = R.toneOf(a.id); if (!t) return 999; const c = R.hsl(t); return c.s < 0.16 || c.l < 0.12 || c.l > 0.92 ? 500 + (1 - c.l) * 100 : c.h; };
    const box = f => { const m = new Map(); all.forEach(a => { const k = f(a); (m.get(k) || m.set(k, []).get(k)).push(a); }); return [...m]; }, az = (a, b) => cmp(nm(a), nm(b)) || cmp(a.date, b.date);
    const g = cur === 'farbe' ? [['', [...all].sort((a, b) => hue(a) - hue(b))]] : cur === 'year' ? box(a => a.year ? Math.floor(a.year / 10) * 10 : 0).sort((a, b) => a[0] - b[0]).map(([d, l]) => [d ? `${d >= 2000 ? d : d % 100}er` : 'Ohne Jahr', l.sort((a, b) => cmp(a.date, b.date))]) : cur === 'artist' ? [['', [...all].sort(az)]] : box(a => genres.of(a)).sort((a, b) => b[1].length - a[1].length).map(([k, l]) => [k, l.sort(az)]);
    const sp = a => { const t = R.toneOf(a.id); return html`<a class="sp" href="#/album/${a.id}" data-sp="${a.id}" data-album="${a.id}" title="${artistNames(a)}: ${a.name}" style="width:${width(a)}px;--h:${(92 + (a.name.length * 7 + a.total) % 9) / 100}${t ? `;background:${t};color:${R.ink(t)}` : ''}"><span><b>${artistNames(a)}</b> ${a.name}</span></a>`; };
    setTimeout(() => { R.loadTones().then(() => R.paintTones(all, (id, t) => { const e = document.querySelector(`[data-sp="${CSS.escape(id)}"]`); if (e) { e.style.background = t; e.style.color = R.ink(t); } })).then(n => { if (n && here('spines')) render(true); }).catch(() => {}); }, 300);
    return html`${head('Plattenregal', html`<span class="count">${nAlb(all.length)}</span>${ui.grobBtn()}`, back())}${ui.grobChips()}<div class="chips subs nav srcs">${S.map(([k, t]) => html`<a href="#/spines${k ? '/' + k : ''}" class="${k === cur ? 'yes' : ''}">${t}</a>`)}</div>${all.length ? g.map(([t, l]) => html`${t ? html`<h2>${t}</h2>` : ''}<div class="brett">${l.map(sp)}</div>`) : L.shelf().length ? html`<p class="hint">Nichts passt zu diesem Genre.</p>` : spinner}`;
  }

  // ---------- 5 Künstler-Netz ----------
  const net = { key: '', name: '', id: '', l: [], kids: [], err: '', busy: false, pics: new Map() }, netUrl = (id, name) => `#/net/${encodeURIComponent(id ? 'm' + id : '~')}/${encodeURIComponent(name)}`;
  const same = (a, b) => who(a) === who(b);
  async function netLoad(k, start, name) {
    const live = () => net.key === k && here('net'), draw = () => { if (live()) render(true); }, mine = L.shelf().filter(a => a.artists.some(x => same(x.name, name)));
    try {
      let id = /^m[0-9a-f-]{36}$/.test(start) ? start.slice(1) : ''; if (!id) id = await N.findId(start === '~' ? '~' + name : start, name, mine.map(a => a.name)); if (id === null) throw 0; if (!id) { net.err = 'none'; return; } net.id = id; if (!live()) return;
      const d = await N.links(id); if (!d) throw 0; if (!live()) return; const seen = new Set([who(name)]), add = (l, n, kind) => { for (const x of l) { if (n <= 0) break; const w = who(x.name); if (!w || seen.has(w)) continue; seen.add(w); net.l.push({ ...x, kind }); n--; } };
      add(d.l, wide.matches ? 12 : 9, 'band'); draw();
      const labels = new Map(); mine.forEach(a => a.label && labels.set(a.label, (labels.get(a.label) || 0) + 1));
      if (!d.person || mine.length) { const own = (mine.length ? mine : ((await C.artistEntry(name).catch(() => null))?.albums || [])).filter(a => a.type !== 'single').slice(0, 6); if (own.length) add(await N.studio(own).catch(() => []), Math.max(3, 14 - net.l.length), 'studio'); }
      if (net.l.length < 14 && live()) add(await N.playedFor(id, name).catch(() => []), Math.min(7, 15 - net.l.length), 'gast'); add([...labels].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => ({ id: '', name: n, x: 'Label' })), 2, 'label'); net.busy = false; draw();
      for (const x of net.l) N.picture(x.name).then(u => { if (u) { net.pics.set(x.name, u); clearTimeout(net.pt); net.pt = setTimeout(draw, 250); } });
      // Zweiter Ring: wo die Nachbarn sonst noch dabei sind
      const near = net.l.map((x, i) => [x, i]).filter(([x]) => x.id && x.kind === 'band').slice(0, 7); for (const [x, i] of near) { if (!live()) return; await sleep(500); const e = await N.links(x.id); if (!e) continue; const kids = []; for (const y of e.l) { if (kids.length > 2) break; const w = who(y.name); if (seen.has(w) || y.x === 'Künstlername' || y.x === 'Bürgerlich') continue; seen.add(w); kids.push(y); } if (kids.length) { net.kids[i] = kids; draw(); kids.forEach(y => N.picture(y.name).then(u => { if (u) { net.pics.set(y.name, u); clearTimeout(net.pt); net.pt = setTimeout(draw, 250); } })); } }
    } catch { net.err ||= 'net'; } finally { if (net.key === k) { net.busy = false; draw(); } }
  }
  function netView(start, name) {
    const k = start + '/' + name; if (net.key !== k) { Object.assign(net, { key: k, name, id: '', l: [], kids: [], err: '', busy: true, at: false }); netLoad(k, start, name); }
    const top = html`${head('Künstler-Netz', '', 'zurück')}<p class="hint slim">Wer mit wem gespielt und produziert hat. Tippe auf jemanden, um von dort weiterzugehen.</p>`; if (!net.l.length) return html`${top}${net.err === 'net' ? empty('Gerade keine Antwort', 'MusicBrainz ist überlastet. Bitte gleich noch einmal versuchen.', html`<button class="primary" data-act="net-again">Erneut versuchen</button>`) : net.busy ? spinner : empty('Keine Verbindungen gefunden', `Zu ${name} hat bei MusicBrainz noch niemand Bands oder Mitwirkende eingetragen.`)}`;
    const m = N.layout(net.l, net.kids), pic = n => net.pics.get(n) || face(L.artistId(n)), dot = (x, p, cls) => { const u = pic(x.name); return html`<a class="nd ${cls} ${x.kind || ''}" href="${x.kind === 'label' ? '#/label/' + encodeURIComponent(x.name) : netUrl(x.id, x.name)}" style="left:${p.x}px;top:${p.y}px" draggable="false">${u ? cover(u, 'round') : html`<span class="cover round empty"><em>${x.name.replace(/^(the|die|der|das) /i, '').slice(0, 1).toUpperCase()}</em></span>`}<b>${x.name}</b><small>${[x.x, x.y].filter(Boolean).join(', ')}</small></a>`; };
    setTimeout(() => { const b = $('.net'); if (b && !net.at) { net.at = true; } if (b && b.dataset.m !== String(m.size)) { b.dataset.m = m.size; b.scrollLeft = (m.size - b.clientWidth) / 2; b.scrollTop = (m.size - b.clientHeight) / 2; } }, 0);
    const u = pic(name);
    return html`${top}<div class="net" data-id="netz"><div class="map" style="width:${m.size}px;height:${m.size}px"><svg viewBox="0 0 ${m.size} ${m.size}" style="width:${m.size}px;height:${m.size}px" aria-hidden="true">${m.p.map((p, i) => html`<line x1="${m.c}" y1="${m.c}" x2="${p.x}" y2="${p.y}" class="${net.l[i].kind}"/>${m.k[i].map(q => html`<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="fern"/>`)}`)}</svg>
      <a class="nd mitte" href="#/artist/${encodeURIComponent(L.artistId(name) || '~' + name)}" style="left:${m.c}px;top:${m.c}px" draggable="false">${u ? cover(u, 'round') : html`<span class="cover round empty">${I.artist}</span>`}<b>${name}</b><small>Zur Seite</small></a>${net.l.map((x, i) => dot(x, m.p[i], ''))}${net.l.flatMap((x, i) => (net.kids[i] || []).map((y, j) => dot(y, m.k[i][j], 'klein')))}</div></div>
      <p class="hint nleg"><i class="band"></i>Bands und Projekte <i class="studio"></i>Im Studio dabei <i class="gast"></i>Bei anderen dabei <i class="label"></i>Label${net.busy ? html` · suche weiter …` : ''}</p>`;
  }

  return {
    scanView, alarmView, worthView, unheardView, spinesView, netView, netUrl, alarmHome, weekHome, setAlarm, load: () => Promise.all([loadKnown(), loadPick(), A.loadAlarm(), A.loadWorth(), R.loadTones()]),
    leave: r => { if (r !== 'scan') stopCam(); if (r !== 'unheard') unMax = 40; if (r !== 'worth') sumOnce = false; }, submit: q => find(q),
    check: () => A.checkAlarms(() => { if (['home', 'alarm'].includes(route()[0]) && idle()) render(true); }),
    ACT: {
      'scan-start': () => startCam(), 'scan-stop': () => { stopCam(); render(true); }, 'scan-pick': b => { const r = shop.l[+b.dataset.i]; return show({ code: '', title: r.title, artist: r.artist, year: +r.year || 0, rg: '', img: r.img, label: r.label, format: r.formats[0] || '', dg: r }); }, 'scan-past': b => { const r = { ...past[+b.dataset.i] }; delete r.price; return show(r); }, 'scan-clear': async () => { past = []; await db.set('scans', past); render(true); }, 'scan-later': b => ui.addLater(b.dataset.id), 'scan-own': () => bought(),
      'alarm-check': () => A.checkAlarms(tick('alarm'), true), 'alarm-edit': (b, x, y) => { const k = b.dataset.key, i = A.alarms().find(z => z.key === k); ui.openMenu(x, y, [{ title: i.title || 'Preisalarm' }, { t: 'Preis ändern …', do: () => setAlarm(k, null, i.price, i.limit) }, i.rel && { t: 'Auf Discogs ansehen', do: () => ui.openWeb(link(i)) }, { t: 'Alarm löschen', red: true, do: async () => { await A.setAlarm(k, null); render(true); } }]); },
      'worth-count': () => { A.countWorth(W.own.discogs.map(d => d.id), tick('worth')).catch(e => toast(e.message)); render(true); }, 'worth-stop': () => A.stopCounting(),
      known: b => know([b.dataset.id]), 'known-page': () => know([...document.querySelectorAll('.unc .kn')].map(b => b.dataset.id)), 'un-more': () => { unMax += 60; render(true); }, 'week-next': async () => { pick = { w: week(), id: '', skip: Date.now() }; await render(true); },
      'net-again': () => { net.key = ''; render(true); },
    },
  };
}
