import { IS_IOS, IS_APP } from './config.js';
import { html, $, norm, cmp, sortName, time, toast, db, morph, sleep } from './util.js';
import { I } from './icons.js';
import * as sp from './spotify.js';
import * as L from './library.js';
import * as stile from './stile.js';
import { genres, allGenres, fillGenres, genreNow, subMatch, canon, pretty, MAIN, NONE } from './genres.js';
import * as P from './player.js';
import * as M from './import.js';
import * as S from './smart.js';
import * as Q from './queue.js';
import * as D from './discover.js';
import * as N from './neu.js';
import { notes } from './notes.js';
import * as B from './labels.js';
import * as W from './own.js';
import * as E from './eigen.js';
import * as Wo from './wolke.js';
import { ablage } from './ablage.js';
import * as He from './herz.js';
import * as Da from './dauer.js';
import * as Ti from './titelsuche.js';
import * as Si from './sicherung.js';
import * as X from './explore.js';
import { radio, similarArtists, cachedSimilar } from './radio.js';
import * as AP from './apple.js';
import * as C from './catalog.js';
import { swipes } from './swipe.js';
import { finger } from './finger.js';
import { booking } from './booking.js';
import { farbe, streifen, GRAU } from './farbe.js';
import * as H from './history.js';
import { share as sharePlays, wipe as wipePlays } from './verlauf.js';
import * as O from './home.js';
import * as We from './weiter.js';
import { place } from './stand.js';
import { ordered, moved, keep, artOf, today as heuteDran } from './startseite.js';
import * as K from './press.js';
import * as G from './concerts.js';
import * as Ge from './geschmack.js';
import * as Te from './termine.js';
import dj from './dj.js';
import { vorhoeren, inRange } from './vorhoeren.js';
import { laender } from './laender.js';
import { acts, bill, headliner, pieces } from './acts.js';
import * as LT from './labeltipps.js';
import { ODD } from './odd.js';
import { bio, cachedBio, noBio } from './bio.js';
import * as Y from './lists.js';
import * as V from './vinyl.js';
import { shops, hhv } from './laeden.js';
import { beliebt } from './beliebt.js';
import * as A from './alarm.js';
import * as Le from './leute.js';
import { keller } from './keller.js';
import { stoebern } from './stoebern.js';
import { needle, startNeedle, nextNeedle, stopNeedle, watchNeedle, onNeedle } from './needle.js';
import { kexp, pullKexp } from './kexp.js';
import * as F from './funk.js';
import { funkhaus } from './funkhaus.js';
import { laden as senderLaden, gemerkt } from './sender.js';
import { essentials, cachedEssentials } from './essential.js';
import { twin, parts } from './shard.js';
import { sendArtists } from './tv.js';
import * as Ei from './einrichten.js';
import './hochkant.js';
import { grobOf, grobOfArtist, grobOfTags, tonOf, fits, countGrob } from './grob.js';

const { lib } = L, { player } = P, { funk } = F;
const app = $('#app'), wide = matchMedia('(min-width: 801px) and (pointer: fine), (min-width: 801px) and (min-height: 501px)');
const prefs = { sort: 'artist', genre: '', decade: '', kind: '', fav: '', favArtists: false, relFav: '', relKind: '', subs: {}, cc: '', own: '', grob: [], shelf: 'vinyl', vSort: 'artist', vG: '', vDec: '', vHab: '', restTime: true, ...JSON.parse(localStorage.getItem('pk.prefs') || '{}') };
prefs.relFav = prefs.relFav === true ? 'true' : prefs.relFav || ''; prefs.subs ||= {};
const savePrefs = () => localStorage.setItem('pk.prefs', JSON.stringify(prefs));
let route = ['albums'], query = '', seq = 0;
const scrolls = new Map();

// ---------- Bausteine ----------
const shown = new Set(), broken = new Map(); // schon geladene Bilder stehen sofort da, kaputte werden eine Weile nicht wieder versucht
document.addEventListener('load', e => { const x = e.target; if (x.nodeName === 'IMG') { const u = x.getAttribute('src'); shown.delete(u); shown.add(u); if (x.classList.contains('ph')) x.className = x.className.replace(/ ph( ph\d)?/g, '').trim(); if (shown.size > 400) shown.delete(shown.values().next().value); } }, true);
// Mit Namen: solange das Bild lädt, steht dort eine Farbe statt Grau; fehlt es ganz, dazu der Name. Dieselbe Platte hat immer dieselbe Farbe
const tint = n => { let h = 0; for (const c of String(n)) h = (h * 31 + c.codePointAt(0)) >>> 0; return 'ph ph' + h % 10; }, initial = n => String(n).replace(/^(the|die|der|das) /i, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 2).map(x => [...x][0].toUpperCase()).join('');
const blank = (cls, n) => n ? html`<span class="cover empty ${cls} ${tint(n)}"><em>${n}</em><b>${initial(n)}</b></span>` : html`<span class="cover empty ${cls}">${I.genre}</span>`;
const cover = (src, cls = '', n = '') => src && !(broken.get(src) > Date.now()) ? html`<img class="cover ${cls} ${n && !shown.has(src) ? tint(n) : ''}" src="${src}" alt="" ${n ? html`data-n="${n}"` : ''} ${shown.has(src) ? html`decoding="sync"` : html`loading="lazy" decoding="async"`} draggable="false">` : blank(cls, n);
let sel = null, selAnchor = null, trim = false, editing = '', stars = new Map(); // Auswahl, Playlist im Sortiermodus, Bewertungen
const TR = new Map(); // angezeigte Titel für Menüs
const sugg = new Map();
let favA = new Set(), favB = new Set(), favT = new Set(); // Favoriten: Künstler, Alben, Titel, pro Render aktualisiert
const star = (kind, id, on, name = '') => html`<button class="icon tint star" data-act="fav" data-kind="${kind}" data-id="${id}" data-name="${name}" aria-pressed="${on ? 'true' : 'false'}" aria-label="Favorit">${on ? I.starOn : I.star}</button>`;
let neu = N.state(), neuNur = null; // Neues, das noch nicht wahrgenommen ist (js/neu.js); neuNur: Filter „Neues“, merkt sich, wer beim Einschalten dabei war
const dot = html`<i class="neu" role="img" aria-label="Neues" title="Neues"></i>`, neuN = () => neu.n ? html`<b class="badge" aria-label="${neu.n} neu">${neu.n > 99 ? '99+' : neu.n}</b>` : '';
const badges = a => { const h = Object.entries(W.has(a)); return h.length ? html`<span class="badges">${h.map(([k, x]) => html`<b>${W.badge(k, x)}</b>`)}</span>` : ''; };
const artistNames = a => a.artists.map(x => x.name).join(', ');
const artistLinks = as => as.map((x, i) => html`${i ? ', ' : ''}${x.id || (x.name && !/^various/i.test(x.name)) ? html`<a href="${artistUrl(x)}">${x.name}</a>` : x.name}`);
const artistUrl = x => '#/artist/' + encodeURIComponent(x.id || '~' + x.name); // „~Name“: Künstler, dessen Spotify-Nummer noch keiner kennt
const kindOf = a => a.type === 'compilation' ? 'Compilation' : a.type === 'single' ? (a.total > 3 ? 'EP' : 'Single') : 'Album';
/** Kleiner Haken auf dem Cover: dieses Album ist schon in der Mediathek. Nicht auf Seiten, wo ohnehin alles von dort kommt */
const EIGEN = new Set(['recent', 'albums', 'library', 'favorites', 'genre', 'year', 'decade', 'smart', 'crate', 'shelf', 'unheard', 'doubles']);
const inMine = a => !EIGEN.has(route[0]) && !!L.mineOf(a), hook = html`<span class="hab" title="In deiner Mediathek">${I.check}</span>`, hab = a => inMine(a) ? hook : '';
const card = (a, sub, crate, own, z, m = !own && inMine(a)) => html`<div class="card ${sel?.has(a.id) ? 'sel' : ''}" draggable="true" data-album="${a.id}" ${crate ? html`data-crate="${crate}"` : ''}>
  <a class="art" href="#/album/${a.id}" draggable="false" aria-label="${a.name}${m ? ', in deiner Mediathek' : ''}">${cover(a.img, '', a.name)}${z ? '' : badges(a)}${m ? hook : ''}<span class="nowb"><i class="eq"><b></b><b></b><b></b></i></span></a>
  <button class="fab play" data-act="play" data-ctx="${a.uri}" aria-label="${a.name} abspielen">${I.play}</button>
  <button class="fab more" data-act="album-menu" aria-label="Mehr zu ${a.name}">${I.more}</button>
  <span class="tick">${I.check}</span><a class="t" href="#/album/${a.id}" draggable="false">${favB.has(a.id) ? html`<i class="fv" title="Favorit">${I.starOn}</i>` : ''}${z ? html`<span>${a.name}</span>${badges(a)}` : a.name}</a><div class="s">${sub ?? artistLinks(a.artists)}${z && !wide.matches && a.year ? ` · ${a.year}` : ''}</div>${z && wide.matches ? html`<span class="zj">${a.year || ''}</span><span class="zg">${genres.of(a) === NONE ? '' : genres.of(a)}</span><span class="zl">${a.label ? html`<a href="#/label/${encodeURIComponent(a.label)}" draggable="false">${a.label}</a>` : ''}</span>` : ''}</div>`;
// Eigene Albumlisten gehen auch als Zeilen: dieselbe Karte, nur die Klasse am Raster ist anders (.zeilen). Die Höhe einer Zeile steht fest, deshalb stimmt der Rollbalken immer.
const LISTIG = ['recent', 'albums', 'genre', 'year', 'decade', 'crate', 'smart', 'favorites'], zeilen = () => !!prefs.zeilen && LISTIG.includes(route[0]);
const ansicht = () => LISTIG.includes(route[0]) ? html`<div class="seg ansicht" role="group" aria-label="Ansicht">${[['', 'Kacheln', I.raster], ['1', 'Liste', I.zeilen]].map(([v, t, ic]) => html`<button data-act="ansicht" data-v="${v}" class="${!!prefs.zeilen === !!v ? 'on' : ''}" aria-pressed="${!!prefs.zeilen === !!v ? 'true' : 'false'}" aria-label="${t}" title="${t}">${ic}</button>`)}</div>` : '';
// Große Raster: der sichtbare Anfang sofort, der Rest in Portionen gleich danach. Beim Zurückspringen (keep) alles auf einmal.
// Der Rest steckt in Blöcken aus vollen Reihen (.blk): was weit weg ist, überspringt der Browser so am Stück, sonst ruckelt Rollen bei tausenden Alben.
let rests = [], whole = false, colsAt = '';
const cols = () => { // Spalten, die gerade nebeneinander passen
  if (zeilen()) return 1; const v = $('#view'), w = v?.clientWidth || 0; if (cols.w === w && cols.n) return cols.n; if (!w) return 4;
  const g = document.createElement('div'); g.className = 'grid'; g.style.cssText = 'visibility:hidden;height:0;overflow:hidden'; v.append(g); cols.n = getComputedStyle(g).gridTemplateColumns.split(' ').length; cols.w = w; g.remove(); return cols.n;
};
const cards = (as, sub, crate, own, z = zeilen()) => html`${as.map(a => a.nur ? nurKarte(a) : card(a, sub?.(a), crate, own, z))}`, blk = (as, sub, crate, own) => html`<div class="blk">${cards(as, sub, crate, own)}</div>`; // own: alles aus der Mediathek, dann ohne Haken
const grid = (as, sub, crate, own) => {
  const cl = zeilen() ? 'grid zeilen' : 'grid'; L.seed(as.some(a => a.nur) ? as.filter(a => !a.nur) : as); if (as.length < 260) return html`<div class="${cl}">${cards(as, sub, crate, own)}</div>`;
  const n = cols(), first = n * Math.ceil(120 / n), size = n * Math.ceil(48 / n), rest = as.slice(first), parts = []; colsAt = n;
  if (!whole) { rests.push([rest, sub, crate, size, own]); return html`<div class="${cl}" data-rest="${rests.length - 1}">${cards(as.slice(0, first), sub, crate, own)}</div>`; }
  for (let i = 0; i < rest.length; i += size) parts.push(blk(rest.slice(i, i + size), sub, crate, own));
  return html`<div class="${cl}">${cards(as.slice(0, first), sub, crate, own)}${parts}</div>`;
};
/** Wie hoch ein Block ist, damit der Rollbalken stimmt, bevor er gezeichnet wurde */
const blkHeight = g => { const c = g?.querySelectorAll(':scope>.card'); if (!c?.length || !cols.n || !c[0].offsetHeight || g.matches('.zeilen')) return; const h = (g.firstElementChild.offsetHeight + parseFloat(getComputedStyle(g).rowGap || 0)) * Math.ceil(48 / cols.n); if (h > 100) document.documentElement.style.setProperty('--blk', Math.round(h) + 'px'); };
document.addEventListener('scroll', e => { const v = e.target; if (v.id !== 'view' || wide.matches) return; const h = $('h1', v), y = v.scrollTop; v.classList.toggle('moved', y > 6); v.classList.toggle('rolled', y > 6 && !!h && h.offsetTop + h.offsetHeight - 44 < y); }, { capture: true, passive: true });
let widthT; addEventListener('resize', () => { clearTimeout(widthT); widthT = setTimeout(() => { if ($('#view .blk') && cols() !== colsAt) render(true); }, 250); });
let rolled = 0; document.addEventListener('scroll', () => { rolled = performance.now(); }, { capture: true, passive: true });
function fillRests(me) {
  // Beim Rollen Pause, außer das Ende kommt in Sicht
  if (me !== seq) return; const v = $('#view'), near = v.scrollHeight - v.scrollTop < v.clientHeight * 5; if (!near && performance.now() - rolled < 160) return setTimeout(() => fillRests(me), 120);
  const b = $('.grid[data-rest]', v); if (!b) return; const [as, sub, crate, size, own] = rests[+b.dataset.rest]; if (!$('.blk', b)) blkHeight(b);
  for (let i = 0; i < (near ? 3 : 1) && as.length; i++) b.insertAdjacentHTML('beforeend', blk(as.splice(0, size), sub, crate, own)); if (!as.length) { b.removeAttribute('data-rest'); paint(); } setTimeout(() => fillRests(me), 24);
}
/** Alles auf einmal, wenn jemand weit nach unten springt */
function fillAll() { const b = $('#view .grid[data-rest]'); if (!b) return; if (!$('.blk', b)) blkHeight(b); const [as, sub, crate, size, own] = rests[+b.dataset.rest], h = []; while (as.length) h.push(String(blk(as.splice(0, size), sub, crate, own))); b.insertAdjacentHTML('beforeend', h.join('')); b.removeAttribute('data-rest'); paint(); }
const empty = (t, s, btn) => html`<div class="empty-state"><h3>${t}</h3><p>${s}</p>${btn}</div>`;
const spinner = html`<div class="spinner" role="status" aria-label="Lädt"></div>`;
const backTo = back => html`${back === 'zurück' ? html`<button class="back" data-act="back">${I.back}<span>Zurück</span></button>` : back ? html`<a class="back" href="#/${back}">${I.back}<span>${{ library: 'Mediathek', artists: 'Künstler', genres: 'Genres', years: 'Jahre', crates: 'Crates', playlists: 'Playlists', labels: 'Labels', press: 'Kritiken', home: 'Start' }[back] || 'Zurück'}</span></a>` : ''}`;
/** Leiste oben am iPhone: bleibt beim Rollen stehen und zeigt den Seitentitel, sobald die Überschrift weg ist */
const navBar = (t, back, right = '') => html`<div class="kopf">${backTo(back)}<button class="nt" data-act="top" tabindex="-1" aria-hidden="true">${t}</button><div class="actions">${right}</div></div>`;
const head = (t, right, back) => {
  const act = html`${SELECTABLE.includes(route[0]) ? html`<button class="link" data-act="select">${sel ? 'Fertig' : 'Auswählen'}</button>` : ''}${right}`;
  return html`${kopf(t, act, back)}${route[0] === 'home' || sp.abgelaufen() ? hinweis() : ''}`;
};
/** Läuft die Spotify-Anmeldung bald ab, steht es auf der Startseite. Ist sie abgelaufen, auf jeder Seite, und die Sammlung bleibt trotzdem da */
function hinweis() {
  const knopf = html`<button class="primary" data-act="renew">${sp.abgelaufen() ? 'Neu anmelden' : 'Jetzt verlängern'}</button>`;
  if (sp.abgelaufen()) return html`<div class="offbar ablauf"><p><b>Deine Spotify-Anmeldung ist abgelaufen.</b> Deine Sammlung ist noch vollständig da. Zum Abspielen und Abgleichen melde dich einmal neu an.</p>${knopf}</div>`;
  const a = sp.anmeldung(); if (!a || a.tage > 21 || +localStorage.getItem('pk.spaeter') > Date.now()) return '';
  return html`<div class="offbar ablauf"><p><b>Deine Spotify-Anmeldung läuft ${a.tage < 1 ? 'heute' : a.tage < 2 ? 'morgen' : `in ${a.tage} Tagen`} ab.</b> Spotify verlangt das alle sechs Monate. Verlängern dauert einen Tipp, deine Sammlung bleibt, wie sie ist.</p>${knopf}<button class="link" data-act="renew-later">Später</button></div>`;
}
const kopf = (t, act, back) => {
  return back && !wide.matches ? html`${navBar(t, back, act)}<header class="head"><div class="headrow"><h1>${t}</h1>${route[0] === 'recent' ? '' : ansicht()}</div>${reiter()}</header>` : html`<header class="head">${backTo(back)}<div class="headrow"><h1>${t}</h1><div class="actions">${ansicht()}${act}</div></div>${reiter()}</header>`;
};
const pills = ctx => html`<div class="pills"><button class="pill" data-act="play" data-ctx="${ctx}" data-shuffle="0">${I.play}Wiedergabe</button><button class="pill" data-act="play" data-ctx="${ctx}" data-shuffle="1">${I.shuffle}Zufällig</button></div>`;
const backBar = { toString: () => String(wide.matches ? html`<header class="head">${backTo('zurück')}</header>` : navBar('', 'zurück')) };
const gear = html`<button class="icon" data-act="settings" aria-label="Einstellungen">${I.gear}</button>`;

// Seitenmenü: nur das Wichtigste, Verwandtes liegt als Reiter auf derselben Seite (GROUPS)
const NAV = [['recent', 'Zuletzt hinzugefügt', I.added], ['artists', 'Künstler', I.artist], ['albums', 'Alben', I.album], ['labels', 'Labels', I.label], ['shelf', 'Sammlung', I.disc], ['history', 'Verlauf', I.clock]];
const DIG = [['dig', 'Entdecken', I.compass], ['genres', 'Genres', I.genre], ['releases', 'Neuerscheinungen', I.fresh], ['press', 'Kritiken', I.press], ['gigs', 'Konzerte in Berlin', I.gig], ['sender', 'Radio', I.funk]];
const GROUPS = [[['shelf', 'Sammlung'], ['wish', 'Wunschliste'], ['scan', 'Scannen'], ['alarm', 'Preisalarm'], ['worth', 'Wert']], [['gigs', 'Konzerte'], ['agencies', 'Agenturen']], [['history', 'Verlauf'], ['review', 'Rückblick'], ['unheard', 'Ungehört']], [['dig', 'Kiste'], ['time', 'Zeitmaschine'], ['land', 'Länder'], ['gaps', 'Dir fehlt']], [['sender', 'Sender'], ['sendungen', 'NTS-Archiv'], ['kexp', 'KEXP']], [['press', 'Kritiken'], ['best', 'Best of']]];
const groupOf = r => GROUPS.find(g => g.some(x => x[0] === r)), PARENT = { artist: 'artists', label: 'labels', genre: 'genres', explore: 'genres', start: 'home', station: 'sender', sendung: 'sender', folge: 'sender' };
const reiter = () => { const g = groupOf(route[0])?.filter(x => x[0] !== 'best' || Y.open()); return g?.length > 1 && route[0] !== 'gigs' ? html`<div class="seg reiter">${g.map(([r, t]) => html`<a href="#/${r}" class="${route[0] === r ? 'on' : ''}">${t}</a>`)}</div>` : ''; };
const SELECTABLE = ['recent', 'albums', 'genre', 'year', 'decade', 'crate', 'smart', 'favorites', 'releases', 'label'];
const TABS = [['home', 'Start', I.home], ['library', 'Mediathek', I.album], ['crates', 'Crates', I.crate], ['playlists', 'Playlists', I.list], ['search', 'Suchen', I.search]];

const St = stoebern({ head: (...x) => head(...x), row: (...x) => row(...x), card: (...x) => card(...x), hab: a => hab(a), cover: (...x) => cover(...x), shelfCard: x => shelfCard(x), artistLinks: x => artistLinks(x), pretty, exp: g => exp(g), empty: (...x) => empty(...x), spinner, wide, toast, longTime: x => longTime(x), nAlb: n => nAlb(n), trackStar: t => trackStar(t),
  route: () => route, setRoute: r => { route = r; }, idle: () => idle(), render: k => render(k), taste: () => subCounts(L.shelf()).map(x => x[0]), seedCard: (id, v) => { const a = lib.byId.get(id) || L.peek(id) || { id, uri: /^\w{22}$/.test(id) ? 'spotify:album:' + id : '', name: v[1], artists: [{ id: v[4] || '', name: v[2] }], img: v[3], big: '', date: '', year: 0, label: '', type: 'album', total: 0, added: '', tracks: null }; return seedCard(a, html`${artistLinks(a.artists)}<br>${v[0]} Stücke gehört`); } });
const Ke = keller({ head: (...x) => head(...x), row: (...x) => row(...x), card: (...x) => card(...x), cover: (...x) => cover(...x), shelfCard: x => shelfCard(x), artistLinks: x => artistLinks(x), artistNames: a => artistNames(a), pretty, empty: (...x) => empty(...x), spinner, wide, toast, nAlb: n => nAlb(n), face: id => face(id), ask: (...x) => ask(...x), openMenu: (...x) => openMenu(...x), openWeb: u => openWeb(u), addLater: id => St.addLater(id), route: () => route, idle: () => idle(), render: k => render(k), grobBtn: () => grobBtn(), grobChips: () => grobChips(), grobFilter: l => l.filter(a => fits(grobOf(a), prefs.grob)) });
const Bo = booking({ head: (...x) => head(...x), wide, empty: (...x) => empty(...x), spinner, artistRow: a => artistRow(a), fold: (...x) => fold(...x), web: (...x) => web(...x), route: () => route, render: k => render(k), idle: () => idle(), prefs, savePrefs, get dlg() { return $('#dlg'); } });
const Dj = dj({ head: (...x) => head(...x), trackRow: (...x) => trackRow(...x), empty: (...x) => empty(...x), spinner, toast, TR, prefs, route: () => route, idle: () => idle(), render: k => render(k), copy: (...x) => copy(...x), play: u => { P.prime(); return P.playList(u); }, prompt: (t, v) => ask(t, { value: v, ok: 'Speichern' }) });
const Vo = vorhoeren({ head: (...x) => head(...x), trackRow: (...x) => trackRow(...x), empty: (...x) => empty(...x), spinner, toast, cal: d => cal(d), markBtn: g => markBtn(g), gigKey: g => gigKey(g), route: () => route, render: k => render(k), openMenu: (...x) => openMenu(...x) });
const La = laender({ head: (...x) => head(...x), shelfCard: x => shelfCard(x), empty: (...x) => empty(...x), spinner, land: c => land(c), pretty, exp: g => exp(g), artistLinks: x => artistLinks(x), route: () => route, setRoute: r => { route = r; }, render: k => render(k), toast });
const Ab = ablage({ html, dlg: () => dlg, ask: (...x) => ask(...x), toast, guard: f => guard(f), render: k => render(k), cover: (...x) => cover(...x), nAlb: n => nAlb(n), route: () => route, openWeb: u => openWeb(u), idle: () => idle(), waehle: v => { prefs.shelf = 'file'; prefs.vNeu = v; prefs.vG = prefs.vDec = ''; regalQ = ''; savePrefs(); sel = new Set(); selAnchor = null; if (route[0] !== 'shelf') location.hash = '#/shelf'; else render(); } });
const Fu = funkhaus({ head: (...x) => head(...x), row: (...x) => row(...x), cover: (...x) => cover(...x), empty: (...x) => empty(...x), spinner, wide, toast, TR, trackStar: t => trackStar(t), land: c => land(c), eq: () => eq, route: () => route, setRoute: r => { route = r; }, idle: () => idle(), render: k => render(k), ask: (...x) => ask(...x), meine: () => [...new Set([...favArtists().map(a => a.name), ...[...L.artistShelf()].sort((a, b) => (b.count || 0) - (a.count || 0)).map(a => a.name)])], prime: () => P.prime(), play: u => P.playList(u), toggle: () => P.toggle(),
  search: q => { query = q; location.hash = '#/search'; }, leise: () => { stopNeedle(); funk.vol = +(localStorage.getItem('pk.vol') ?? 80); if (player.playing) guard(P.toggle); } });
// ---------- Rahmen ----------
function shell() {
  if (!sp.loggedIn() && !(sp.abgelaufen() && lib.albums.length)) {
    app.innerHTML = Ei.page();
    return false;
  }
  app.innerHTML = html`<div class="shell">
    <nav class="side" aria-label="Mediathek"><label class="searchbox">${I.search}<input id="q-side" type="search" placeholder="Suchen" autocomplete="off" spellcheck="false" aria-label="Suchen"></label><div id="side"></div></nav>
    <section class="content"><div class="player" id="bar"></div><main id="view" tabindex="-1"></main></section>
    <button id="mini" data-act="now" aria-label="Aktuelle Wiedergabe öffnen" hidden></button>
    <nav class="tabs" id="tabs" aria-label="Hauptmenü"></nav></div>
    <div id="now" role="dialog" aria-label="Aktuelle Wiedergabe" inert></div>`;
  return true;
}
function drawSide() {
  neu = N.state(); const cur = '#/' + route.join('/'), item = (h, t, ic, x) => html`<a href="${h}" class="${cur === h || '#/' + (PARENT[route[0]] || groupOf(route[0])?.[0][0] || route[0]) === h ? 'on' : ''}" ${x}>${ic}<span>${t}</span></a>`;
  const line = ([r, t, ic]) => item('#/' + r, r === 'releases' && neu.n ? html`${t}${neuN()}` : r === 'shelf' && A.hits().length ? html`${t}<b class="badge">${A.hits().length}</b>` : t, ic);
  $('#side').innerHTML = html`${item('#/home', 'Start', I.home)}<h2>Mediathek</h2>${NAV.map(line)}<h2>Stöbern</h2>${DIG.map(line)}
    <h2>Crates<button class="icon" data-act="new-crate" aria-label="Neue Crate">${I.plus}</button></h2>
    ${kisten().map(p => item('#/crate/' + p.id, L.crateName(p), I.crate, html`data-drop="${p.id}"`))}${S.smarts().map(p => item('#/smart/' + p.id, S.smartName(p), I.smart))}
    ${L.crates().length + S.smarts().length ? '' : html`<button class="ghost" data-act="new-crate">Erste Crate anlegen</button>`}
    <h2>Playlists<button class="icon" data-act="new-playlist" aria-label="Neue Playlist">${I.plus}</button></h2>${favT.size ? item('#/favorites', 'Favoriten', I.star) : ''}${listenSort().map(p => item('#/playlist/' + p.id, p.name, I.list, L.editable(p) ? html`data-drop="${p.id}"` : ''))}
    ${!Ei.update ? '' : Ei.update.s === 'dmg' ? html`<a class="neuv" href="${Ei.GUIDE}#neu" target="_blank" rel="noopener">Version ${Ei.update.version} laden</a>` : html`<button class="neuv" data-act="update-now">Jetzt auf ${Ei.update.version} wechseln</button>`}<div class="foot">${lib.progress ? `Lade Alben: ${lib.progress[0]} von ${lib.progress[1]}` : W.own.busy ? W.own.busy : L.stuck() ? stuckText() : lateText() || (genres.pending ? `Genres: noch ${genres.pending} Künstler` : lib.me?.name)}${gear}</div>`;
  const tab = { smart: 'crates', crate: 'crates', crates: 'crates', playlist: 'playlists', playlists: 'playlists', search: 'search', home: 'home', start: 'home' }[route[0]] || 'library';
  $('#tabs').innerHTML = html`${TABS.map(([r, t, ic]) => html`<a href="#/${r}" class="${tab === r ? 'on' : ''}">${ic}<span>${t}</span>${r === 'library' && neu.n ? dot : ''}</a>`)}`;
}

// ---------- Sortieren und Filtern ----------
const byArtist = (a, b) => cmp(sortName(a.artists[0]?.name), sortName(b.artists[0]?.name)) || cmp(a.date, b.date);
const SORT = {
  artist: ['Künstler', byArtist], title: ['Titel', (a, b) => cmp(a.name, b.name)],
  added: ['Zuletzt hinzugefügt', (a, b) => cmp(b.added, a.added)],
  new: ['Jahr, neueste zuerst', (a, b) => cmp(b.date, a.date)], old: ['Jahr, älteste zuerst', (a, b) => cmp(a.date, b.date)],
  stars: ['Bewertung', (a, b) => (stars.get(b.id) || 0) - (stars.get(a.id) || 0) || byArtist(a, b)],
  genre: ['Genre', (a, b) => cmp(genres.of(a), genres.of(b)) || byArtist(a, b)], label: ['Label', (a, b) => cmp(a.label || 'zzz', b.label || 'zzz') || byArtist(a, b)],
};
const AZ = { artist: a => sortName(a.artists[0]?.name), title: a => a.name, label: a => a.label || 'zzz' };
const GROUP = { new: a => a.year || 'Unbekannt', old: a => a.year || 'Unbekannt', genre: a => genres.of(a), stars: a => { const n = stars.get(a.id); return n ? '★'.repeat(n) : 'Ohne Bewertung'; } };
const decade = a => a.year ? Math.floor(a.year / 10) * 10 : 0;
const decName = d => +d ? (d >= 2000 ? `${d}er` : `${d % 100}er`) : 'Unbekannt';
const select = (k, label, opts) => html`<select data-pref="${k}" aria-label="${label}" class="${!['sort', 'vSort'].includes(k) && prefs[k] ? 'set' : ''}">${opts.map(([v, t]) => html`<option value="${v}" ${prefs[k] === String(v) ? html`selected` : ''}>${t}</option>`)}</select>`;
const groupBy = (as, f) => { const m = new Map(); as.forEach(a => { const k = f(a); m.has(k) ? m.get(k).push(a) : m.set(k, [a]); }); return m; };
const genreList = () => { const g = groupBy(L.shelf(), a => genres.of(a)); return [...g.keys()].sort((a, b) => (a === NONE) - (b === NONE) || g.get(b).length - g.get(a).length).map(k => [k, g.get(k)]); };

let lands; try { lands = new Intl.DisplayNames(['de'], { type: 'region' }); } catch { /* ältere Browser zeigen das Kürzel */ }
const land = c => { try { return lands?.of(c) || c; } catch { return c; } };
const countryList = () => [...new Set(L.shelf().map(a => genres.country(a)).filter(Boolean))].map(c => [c, land(c)]).sort((a, b) => cmp(a[1], b[1]));
const subCounts = as => { const m = new Map(); as.forEach(a => genres.subs(a).forEach(s => m.set(s, (m.get(s) || 0) + 1))); return [...m].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0])); };
/** Auswahl mit drei Zuständen: aus, nur, ohne. state wird direkt geändert. */
function subPicker(box, state, onChange) {
  const all = subCounts(L.shelf()); Object.keys(state).forEach(s => { if (!all.some(x => x[0] === s)) all.unshift([s, 0]); });
  box.innerHTML = html`<input type="search" class="subq" placeholder="Subgenre suchen, z. B. Kompa" autocomplete="off" aria-label="Subgenre suchen"><div class="chips subs"></div><p class="hint">Einmal tippen: nur das. Zweimal: ausschließen.</p>`;
  const q = $('.subq', box), list = $('.subs', box);
  const draw = () => { const n = norm(canon(q.value || ' ')), hit = all.filter(([s]) => !q.value || norm(s).includes(norm(q.value)) || norm(s).includes(n || '\u0000')).sort((a, b) => !!state[b[0]] - !!state[a[0]]);
    list.innerHTML = html`${hit.slice(0, 80).map(([s, c]) => html`<button type="button" data-s="${s}" class="${state[s] > 0 ? 'yes' : state[s] < 0 ? 'no' : ''}">${state[s] < 0 ? 'ohne ' : ''}${pretty(s)} <small>${c}</small></button>`)}${hit.length ? '' : html`<p class="hint">Nichts gefunden. Du kannst Subgenres auch selbst vergeben, im Menü ••• am Album.</p>`}`; };
  q.addEventListener('input', e => { e.stopPropagation(); draw(); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
  list.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s, y = list.scrollTop; if (!state[s]) state[s] = 1; else if (state[s] > 0) state[s] = -1; else delete state[s]; draw(); list.scrollTop = y; onChange(); });
  draw();
}
function subsDialog() {
  const s = { ...prefs.subs };
  dlg.innerHTML = html`<form method="dialog" class="smart"><h3>Nach Subgenre filtern</h3><div class="pick"></div><p class="live"></p><div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button class="ok" value="ok">Anwenden</button></div></form>`;
  const live = () => { $('.live', dlg).textContent = `Passt gerade: ${nAlb(L.shelf().filter(a => subMatch(a, s)).length)}`; };
  subPicker($('.pick', dlg), s, live); live(); dlg.returnValue = ''; dlg.showModal();
  dlg.addEventListener('close', () => { if (dlg.returnValue === 'ok') { prefs.subs = s; savePrefs(); render(); } }, { once: true });
}
/** Subgenres eines oder mehrerer Künstler bearbeiten */
function editSubs(albums) {
  const who = new Map(albums.map(a => [a.artists[0].id, a.artists[0].name])), one = who.size === 1, id = [...who.keys()][0], ids = [...who.keys()];
  const now = () => one ? genres.subs({ id: '', artists: [{ id }] }) : [];
  dlg.innerHTML = html`<form method="dialog" class="smart"><h3>Subgenres</h3><p>${one ? `Gilt für alle Alben von ${who.get(id)}.` : `Wird ${who.size} Künstlern zugewiesen.`}</p><div class="chips subs mine"></div><div class="addrow"><input class="subq" list="sublist" placeholder="z. B. Kompa" autocomplete="off" maxlength="40" aria-label="Subgenre hinzufügen"><button type="button" class="addsub">Hinzufügen</button></div><datalist id="sublist">${subCounts(L.shelf()).slice(0, 300).map(([s]) => html`<option value="${pretty(s)}">`)}</datalist><div class="btns"><button class="ok" value="ok">Fertig</button></div></form>`;
  const added = new Set(), draw = () => { $('.mine', dlg).innerHTML = html`${(one ? now() : [...added]).map(s => html`<button type="button" class="yes" data-s="${s}" aria-label="${s} entfernen">${pretty(s)} ${I.close}</button>`)}`; }, q = $('.subq', dlg);
  const set = async (s, on) => { for (const x of ids) await genres.setSub(x, s, on); on ? added.add(canon(s)) : added.delete(canon(s)); draw(); };
  const add = () => { if (q.value.trim()) guard(() => set(q.value, true)); q.value = ''; q.focus(); };
  $('.addsub', dlg).onclick = add; q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
  $('.mine', dlg).onclick = e => { const b = e.target.closest('[data-s]'); if (b) guard(() => set(b.dataset.s, false)); };
  draw(); dlg.showModal(); dlg.addEventListener('close', () => render(true), { once: true });
}

// ---------- Grober Genre-Filter, gilt für Künstler und Alben zusammen ----------
const grobBtn = kurz => html`<button class="chip grob ${prefs.grob.length ? 'on' : ''}" data-act="grob" aria-label="Nach Genre filtern" title="Nach Genre filtern">${I.filt}${kurz ? '' : 'Genre'}${prefs.grob.length ? html`<b>${prefs.grob.length}</b>` : ''}</button>`;
const grobChips = () => prefs.grob.length ? html`<div class="chips subs small gchips">${prefs.grob.map(g => html`<button class="yes" data-act="grob-off" data-g="${g}" aria-label="Filter ${g} entfernen">${g} ${I.close}</button>`)}</div>` : '';
function grobBy() { const m = new Map(); L.shelf().forEach(a => { const k = a.artists[0]?.id || '~' + a.artists[0]?.name; (m.get(k) || m.set(k, []).get(k)).push(a); }); return a => grobOfArtist(a.id, [...new Set([a.id, ...(a.ids || [])])].flatMap(i => m.get(i) || [])); }
function grobMenu() {
  const who = route[0] === 'artists' || route[0] === 'artist', n = countGrob(who ? (prefs.favArtists ? favArtists() : L.artistShelf()).map(grobBy()) : L.shelf().map(grobOf)); prefs.grob.forEach(g => { if (!n.some(x => x[0] === g)) n.push([g, 0]); });
  return html`<h4>${who ? 'Künstler' : 'Alben'} nach Genre</h4><div class="chips subs grobs"><button data-grob="" class="${prefs.grob.length ? '' : 'yes'}">Alle</button>${n.map(([g, c]) => html`<button data-grob="${g}" aria-pressed="${prefs.grob.includes(g) ? 'true' : 'false'}" class="${prefs.grob.includes(g) ? 'yes' : ''}">${g} <small>${c}</small></button>`)}</div>${genres.pending ? html`<p>Genres werden noch ergänzt, es kommen noch welche dazu.</p>` : ''}${who ? Bo.menu() : ''}`;
}
function setGrob(g) { prefs.grob = !g ? [] : prefs.grob.includes(g) ? prefs.grob.filter(x => x !== g) : [...prefs.grob, g]; savePrefs(); return render(true); }

function albumsView() {
  const kinds = { Album: 'Alben', EP: 'EPs', Single: 'Singles', Compilation: 'Compilations' };
  let as = L.shelf().filter(a => fits(grobOf(a), prefs.grob) && (!prefs.decade || decade(a) === +prefs.decade) && (!prefs.kind || kindOf(a) === prefs.kind) && (!prefs.fav || favB.has(a.id)) && subMatch(a, prefs.subs) && (!prefs.cc || genres.country(a) === prefs.cc) && W.matches(a, prefs.own));
  as.sort(SORT[prefs.sort][1]);
  const decs = [...new Set(L.shelf().map(decade))].sort((a, b) => b - a), g = GROUP[prefs.sort];
  return html`${head('Alben', html`${grobBtn()}${gear}`, wide.matches ? '' : 'library')}${grobChips()}
    <div class="filters">${select('sort', 'Sortieren', Object.entries(SORT).map(([k, v]) => [k, v[0]]))}${select('decade', 'Jahrzehnt', [['', 'Alle Jahre'], ...decs.map(d => [d, decName(d)])])}${select('kind', 'Art', [['', 'Alle Arten'], ...Object.entries(kinds)])}
    <button class="chip" data-act="subs">Subgenres</button>${Object.entries(prefs.subs).map(([s, v]) => html`<button class="chip on" data-act="sub-off" data-s="${s}" aria-label="Filter ${s} entfernen">${v < 0 ? 'ohne ' : ''}${pretty(s)}${I.close}</button>`)}${countryList().length ? select('cc', 'Herkunft', [['', 'Alle Länder'], ...countryList()]) : ''}
    ${select('own', 'Besitz', [['', 'Besitz: egal'], ...S.OWN.slice(1)])}
    <button class="chip ${prefs.fav ? 'on' : ''}" data-act="fav-albums" aria-pressed="${prefs.fav ? 'true' : 'false'}">${prefs.fav ? I.starOn : I.star}Favoriten</button>
    <button class="link" data-act="random">Zufallsalbum</button><a class="link" href="#/dj">Nach Tempo</a><span class="count">${as.length} ${as.length === 1 ? 'Album' : 'Alben'}</span></div>
    ${!as.length ? (lib.albums.length ? empty('Keine Treffer', 'Mit diesen Filtern ist nichts dabei.', html`<button class="primary" data-act="reset">Filter zurücksetzen</button>`) : lib.synced ? empty('Noch keine Alben', 'Speichere Alben in Spotify, dann tauchen sie hier auf.') : spinner)
      : g ? [...groupBy(as, g)].map(([k, v]) => html`<h2 class="group">${k}</h2>${grid(v)}`) : html`${grid(as, prefs.sort === 'label' ? a => !zeilen() ? a.label || 'Ohne Label' : wide.matches ? null : html`${artistLinks(a.artists)} · ${a.label || 'Ohne Label'}` : null)}${wide.matches || as.length < 40 || !AZ[prefs.sort] ? '' : azBar([...groupBy(as, a => letterOf(AZ[prefs.sort](a)))].map(([k, v]) => [k, v[0].id]))}`}`;
}

// ---------- Ansichten ----------
const faces = new Map(); // ohne Foto: Cover eines Albums
const face = id => { if (faces.n !== lib.albums.length) { faces.clear(); faces.n = lib.albums.length; lib.albums.forEach(a => { const y = a.artists[0], x = y && (y.id || '~' + y.name); if (x && !faces.has(x)) faces.set(x, a.img); }); } return lib.images[id] || faces.get(id) || ''; };
const faceOf = a => face(a.id) || (a.ids || []).map(face).find(Boolean) || a.img;
const artistRow = a => html`<a class="arow ${route[0] === 'artist' && (route[1] === a.id || a.ids?.includes(route[1])) ? 'on' : ''}" href="${artistUrl(a)}" data-id="${a.id}">${trim && a.albums ? html`<button class="rm" data-act="artist-drop" data-id="${a.id}" aria-label="${a.name} entfernen" title="Entfernen">${I.minus}</button>` : ''}${cover(faceOf(a), 'round', a.name)}<span>${a.name}</span>${neu.kuenstler.has(a.id) ? dot : ''}${favA.has(a.id) ? html`<i class="fv" title="Favorit">${I.starOn}</i>` : ''}</a>`;
const favSwitch = () => html`<div class="seg" role="group" aria-label="Künstler filtern"><button data-act="fav-artists" data-on="" class="${neuNur || prefs.favArtists ? '' : 'on'}">Alle</button><button data-act="fav-artists" data-on="1" class="${!neuNur && prefs.favArtists ? 'on' : ''}">Favoriten</button>${neuNur || neuList().length ? html`<button data-act="neu-nur" class="${neuNur ? 'on' : ''}">Neues</button>` : ''}</div>`;
const neuList = () => [...new Set([...L.artistShelf(), ...favArtists()])].filter(a => neu.kuenstler.has(a.id) || neuNur?.has(a.id));
function favArtists() { return [...new Set(L.favArtistList().map(a => L.inLibrary(a.id) || a))]; }
const trimBtn = () => lib.albums.length ? html`<button class="link" data-act="artist-trim">${trim ? 'Fertig' : 'Bearbeiten'}</button>` : '';
function artistList() {
  if (!neuNur && prefs.favArtists && !favA.size) return html`<p class="hint pad">Noch keine Favoriten. Öffne einen Künstler und tippe auf den Stern.</p>`;
  const of = prefs.grob.length ? grobBy() : null, as = (neuNur ? neuList() : prefs.favArtists ? favArtists() : L.artistShelf()).filter(a => !of || fits(of(a), prefs.grob)).filter(Bo.passt()).sort((a, b) => cmp(sortName(a.name), sortName(b.name)));
  if (!as.length && Bo.aktiv()) return html`<p class="hint pad">Von dieser Agentur ist hier niemand dabei.</p>`;
  if (!as.length && of) return html`<p class="hint pad">Niemand passt zu diesem Genre.${genres.pending ? ' Genres werden noch ergänzt.' : ''}</p>`;
  const letter = a => letterOf(sortName(a.name));
  const g = [...groupBy(as, letter)];
  return html`<div class="alist">${g.map(([k, v]) => html`<h3 data-letter="${k}">${k}</h3>${v.map(artistRow)}`)}</div>${wide.matches ? '' : azBar(g.map(([k]) => [k]))}`;
}
const letterOf = s => { const c = norm(s)[0]?.toUpperCase() || '#'; return c >= 'A' && c <= 'Z' ? c : '#'; };
/** Buchstaben am rechten Rand, zum Tippen und Drüberfahren (js/finger.js). l: [Buchstabe, Album-Nummer] */
const azBar = l => html`<div class="az" aria-hidden="true">${l.map(([k, id]) => html`<button data-act="letter" data-l="${k}" ${id ? html`data-id="${id}"` : ''} tabindex="-1">${k}</button>`)}</div>`;
function jumpTo(b) {
  const id = b.dataset.id, find = () => id ? $(`#view .card[data-album="${id}"]`) : $(`h3[data-letter="${b.dataset.l}"]`)?.nextElementSibling; if (id && !find()) fillAll();
  const v = $('#view'), go = () => { const el = find(); if (!el) return; let y = 0; for (let x = el; x && x !== v && v.contains(x); x = x.offsetParent) y += x.offsetTop; v.scrollTop = y - parseFloat(getComputedStyle(el).scrollMarginTop || 0); }; go(); // selbst gerechnet, denn scrollIntoView verrechnet sich, wenn die Seite zurückgedreht ist
  if (id) requestAnimationFrame(() => { go(); requestAnimationFrame(go); }); // Blöcke bekommen ihre echte Höhe erst, wenn sie in Sicht kommen
}
// ---------- Neues von einem Künstler oder Label ----------
/** „Erscheint am 15. Januar“. Das Jahr steht nur dabei, wenn es ein anderes und noch eine Weile hin ist */
const wann = d => {
  const x = new Date(d.slice(0, 7) + (d.slice(7) || '-15') + 'T12:00'), n = -daysAgo(x), y = x.getFullYear() !== new Date().getFullYear() && n > 92 ? ' ' + x.getFullYear() : ''; if (d.length > 7) return n === 1 ? 'Erscheint morgen' : `Erscheint am ${day(d)}${y}`;
  const m = x.toLocaleDateString('de-DE', { month: 'long' }); return d === new Date().toLocaleDateString('sv').slice(0, 7) ? `Im ${m}, Tag offen` : `Erscheint im ${m}${y}`;
};
const since2 = d => { const n = daysAgo(new Date(d + 'T12:00')); return n < 0 ? wann(d).replace('E', 'e') : n < 1 ? 'heute erschienen' : n < 2 ? 'gestern erschienen' : n < 8 ? `vor ${n} Tagen` : `erschienen am ${day(d)}`; };
let neuHier = { page: '', l: new Map() }; // was beim Öffnen der Seite neu war, bleibt stehen, bis man sie verlässt
/** Schmale Zeilen ganz oben auf der Künstler- oder Labelseite */
function neuZeilen(page, l = [], bald, by) {
  if (neuHier.page !== page) neuHier = { page, l: new Map() }; l.forEach(a => neuHier.l.set(a.id, a));
  const as = [...neuHier.l.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3); if (!as.length && !bald) return '';
  const line = (a, da) => { if (!lib.byId.has(a.id) && !L.peek(a.id)) L.seed([a]); return html`<div class="neuz" data-album="${a.id}">${cover(a.img)}<span class="tt"><a href="#/album/${a.id}">${da && neu.hat(a) ? dot : ''}${a.name}</a><small>${[by && artistNames(a), !a.total && a.type === 'single' ? (wide.matches ? 'Single oder EP' : 'Single') : (kindOf(a) !== 'Album' || wide.matches) && kindOf(a), by && !wide.matches && since2(a.date).startsWith('erschienen') ? shortDay(a.date) : since2(a.date)].filter(Boolean).join(' · ')}</small></span>${da ? html`<button class="icon zu" data-act="neu-weg" aria-label="${a.name} als gesehen abhaken" title="Gesehen">${I.check}</button><button class="icon tint" data-act="neu-play" aria-label="${a.name} abspielen">${I.play}</button>` : ''}</div>`; };
  return html`<div class="neus">${as.map(a => line(a, true))}${bald ? line(bald, false) : ''}</div>`;
}
/** Punkte und Zahl nachziehen, ohne die Seite neu zu bauen */
function neuTick() {
  if (!$('#side')) return; const old = neu; drawSide(); if (neu.z === old.z) return; if ((['labels', 'library'].includes(route[0]) || (route[0].startsWith('artist') && !old.kuenstler.size !== !neu.kuenstler.size)) && idle()) return render(true);
  document.querySelectorAll('.arow[data-id]').forEach(x => { const on = neu.kuenstler.has(x.dataset.id), d = $('.neu', x); if (on && !d) { const f = $('.fv', x); f ? f.insertAdjacentHTML('beforebegin', dot) : x.insertAdjacentHTML('beforeend', dot); } else if (!on) d?.remove(); });
}
const BROAD = new Set(['electronic', 'rock', 'pop', 'dance', 'alternative', 'world', 'vocal', 'experimental', 'classical', 'indie']);
/** Womit ein Künstler am meisten verbunden wird: Stimmen bei MusicBrainz, Wikidata und die eigenen Alben zusammen */
function topTags(id, albums, name = id[0] === '~' ? id.slice(1) : L.artistName(id)) {
  const e = genres.artists[id], m = genres.mine[id], b = cachedBio(id), w = new Map(), add = (l, f) => { const top = Math.max(1, ...l.map(x => x[1])); l.forEach(([g, n]) => { g = canon(g); w.set(g, (w.get(g) || 0) + n / top * f); }); };
  if (b) add(Object.entries(b.g), 1); else if (e?.mbw) add(e.mbw.filter(([t]) => e.sub?.includes(canon(t))), 1);
  if (e?.wd) add(e.wd.map(g => [g, 1]), 0.7); if (albums.length) add(subCounts(albums.map(a => ({ ...a, id: '', artists: [{ id: '' }] }))), 0.6);
  const st = name ? stile.von([{ name }]) : []; if (st.length) add(st.map((g, i) => [g, 6 - i]), 0.8);
  if (!w.size && e?.sub) add(e.sub.map((g, i) => [g, 9 - i]), 1); (m?.add || []).forEach(g => w.set(canon(g), 9)); (m?.off || []).forEach(g => w.delete(canon(g)));
  return [...w].map(([g, n]) => [g, BROAD.has(g) ? n * 0.5 : n]).sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => x[0]);
}
const artistTags = (id, albums) => topTags(id, albums).map(g => html`<a href="${exp(g)}">${pretty(g)}</a>`);
const bioOpen = new Set();
/** Infoblock: Text aus Wikipedia, Eckdaten und Links; verwandte Projekte zum Weiterklicken */
function bioBlock(id, name) {
  const b = cachedBio(id); if (!b) return ''; const names = (t, l) => l.length ? html`<p class="bl"><span>${t}</span>${l.map((n, i) => html`${i ? ', ' : ''}<a href="#/artist/${encodeURIComponent(L.artistId(n) || '~' + n)}">${n}</a>`)}</p>` : '';
  const when = b.person ? (b.from ? (b.to ? `${b.from} bis ${b.to}` : `Jahrgang ${b.from}`) : b.to ? `gestorben ${b.to}` : '') : b.from ? (b.to ? `${b.from} bis ${b.to}` : `seit ${b.from}`) : '', cc = b.cc.length === 2 && !/^X/.test(b.cc) ? land(b.cc) : '';
  const facts = [[b.place, cc].filter((x, i) => x && (i === 0 || norm(x) !== norm(b.place))).filter((x, i, l) => !(i === 0 && l.length > 1 && COUNTRY.has(x))).join(', '), when].filter(Boolean).join(' · '), text = b.text || (b.kurz ? b.kurz[0].toUpperCase() + b.kurz.slice(1) + '.' : ''), long = text.length > 260, all = bioOpen.has(id);
  if (!text && !facts && !b.links.length) return '';
  return html`<section class="bio"><h2>Über ${name}</h2>${facts ? html`<p class="bf">${facts}</p>` : ''}${text ? html`<p class="bt ${long && !all ? 'cut' : ''}">${text}</p>${long ? html`<button class="link" data-act="bio-more" data-id="${id}">${all ? 'Weniger' : 'Mehr lesen'}</button>` : ''}` : ''}${names('Bürgerlich', b.real && norm(b.real) !== norm(name) ? [b.real] : [])}${names('Auch bekannt als', b.also)}${names('Mitglieder', b.with)}${names('Spielt auch bei', b.bands)}${b.links.length ? html`<p class="links">${b.links.map(([t, u]) => web(u, t, 'link'))}</p>` : ''}</section>`;
}
const COUNTRY = new Set(['United States', 'United Kingdom', 'Germany', 'France', 'Netherlands', 'Japan', 'Brazil', 'Italy', 'Spain', 'Sweden', 'Norway', 'Denmark', 'Finland', 'Belgium', 'Austria', 'Switzerland', 'Canada', 'Australia', 'Ireland', 'Poland', 'Portugal', 'Turkey', 'South Africa', 'Nigeria', 'Ghana', 'Mexico', 'Colombia', 'Argentina', 'Jamaica', 'Iceland', 'Greece', 'Russia', 'China', 'South Korea', 'India', 'New Zealand', 'Israel', 'Egypt', 'Ethiopia', 'Mali', 'Senegal', 'Kenya', 'Uganda', 'Tanzania', 'Haiti', 'Cuba', 'Peru', 'Chile']);
const newest = (a, b) => cmp(String(b.date || b.year || ''), String(a.date || a.year || ''));
const COMP = /\b(greatest hits|best of|very best|anthology|collection|essentials?|hits|compilation|retrospective)\b/i, isComp = a => a.type === 'compilation' || (a.type !== 'single' && COMP.test(a.name) && !/\blive\b/i.test(a.name));
const LIVE = /\b(live|greatest hits|best of|very best|anthology|collection|essentials?|unplugged|hits|bootleg|concert)\b/i;
/** Aufklapper. key: worunter er offen bleibt, n: Anzahl hinter der Überschrift */
const folds = new Set(), fold = (k, t, inner, key = k, n = 0) => html`<details class="fold" id="f-${k}" data-fold="${key}" ${folds.has(key) ? html`open` : ''}><summary><span>${t}</span>${n ? html`<small>${n}</small>` : ''}${I.down}</summary><div id="${k}">${inner}</div></details>`;
document.addEventListener('toggle', e => { const k = e.target.dataset?.fold; if (k) e.target.open ? folds.add(k) : folds.delete(k); if (k?.startsWith('kauf') && e.target.open && W.connected() && route[0] === 'album' && !vinylOpen.has(route[1])) guard(() => vinylLoad(route[1])); }, true); // Preise erst laden, wenn jemand nachsieht
/** Die wichtigsten Alben, damit man bei großen Diskografien weiß, wo man anfängt. Nur was noch fehlt, das Neueste zuerst */
const missing = (id, name, own) => (cachedEssentials(id)?.top || []).filter(x => !own.has(twin(x.title)) && !L.mineOf({ name: x.title, artists: [{ name }], lp: true })).sort((a, b) => (b.year || 0) - (a.year || 0));
const mustCard = (name, real) => x => { const a = real.get(twin(x.title)), sub = String(x.year || a?.year || ''); return a ? card(a, sub) : shelfCard({ ...x, artist: name, sub }); };
const mustRow = (t, l, name, real) => row(t, l.map(mustCard(name, real)), { hint: 'Ausgewählt nach Bewertungen und Hörerzahlen bei MusicBrainz und ListenBrainz, die neuesten zuerst.' });
/** Kommen Daten nach, bleibt stehen, was gerade im Bild ist. what: worum es geht; ändert es sich, wird nicht festgehalten */
function still(box, what, f) {
  const same = box.dataset.was === what, up = box.getBoundingClientRect().top, a = same && box.scrollTop > 0 ? [...box.querySelectorAll('.card,.fold,h2')].find(x => x.getBoundingClientRect().top >= up && !x.closest('.fold:not([open])>div')) : null, y = a?.getBoundingClientRect().top;
  f(); box.dataset.was = what; if (a?.isConnected) { const d = a.getBoundingClientRect().top - y; if (Math.abs(d) > 1) box.scrollTop += d; }
}
/** Ähnliche Künstler nach dem, was andere zusammen hören. Eigene stehen mit dabei und sind markiert */
const likeBlock = id => { const l = (cachedSimilar(id) || []).map(x => { const own = L.artistId(x.name), i = own || x.id; return { id: i || '~' + x.name, name: x.name, img: (i && (lib.images[i] || face(i))) || x.img, own: own && L.inLibrary(own) }; });
  return l.length > 3 ? html`<h2>Ähnliche Künstler</h2><div class="shelf faces" data-shelf="aehnlich">${l.map(a => html`<a class="facet" href="${artistUrl(a)}">${a.img ? cover(a.img, 'round') : html`<span class="cover round empty">${I.artist}</span>`}<span>${a.name}</span>${a.own ? html`<small aria-label="In deiner Mediathek">${I.check}${a.own.count ? nAlb(a.own.count) : 'Gefolgt'}</small>` : ''}</a>`)}</div>` : ''; };
// Alles, was man von einem gesammelten Künstler noch nicht hat, in einer Reihe: oben wählt man die Art, „Alle ansehen“ macht daraus ein Raster
const moreSel = new Map(); let moreDraw = null; // Künstler → { k: Art, all }
function moreOf(id, name, l, item) {
  if (!l.length) return ''; const s = moreSel.get(id) || {}, [k, , x] = l.find(y => y[0] === s.k) || l[0], cards = x.map(a => item(k, a));
  return html`<h2 class="rowh">Mehr von ${name}${x.length > (wide.matches ? 4 : 2) ? html`<button class="link" data-act="more-all" aria-expanded="${s.all ? 'true' : 'false'}">${s.all ? 'Als Reihe' : 'Alle ansehen'}</button>` : ''}</h2>
    <div class="chips subs nav mehrt" role="group" aria-label="Art">${l.map(([v, t, y]) => html`<button data-act="more-tab" data-k="${v}" class="${v === k ? 'yes' : ''}" aria-pressed="${v === k ? 'true' : 'false'}">${t} <small>${y.length}</small></button>`)}</div>
    <div id="mehr" data-k="${k}" data-id="${id}">${s.all ? html`<div class="grid">${cards}</div>` : html`<div class="shelf" data-shelf="mehr-${id}-${k}">${cards}</div>`}</div>`;
}
const moreSet = o => { const id = $('#mehr')?.dataset.id; if (!id) return; moreSel.set(id, { ...moreSel.get(id), ...o }); moreDraw?.(); const s = $('#mehr>.shelf'); if (s) s.scrollLeft = 0; };
const gesucht = new Map(); // Nummer → Name, unter dem jemand angetippt wurde
async function artistDetail(id, put) {
  const loose = id.startsWith('~'), entry = L.inLibrary(id), known = !loose && entry; if (known && known.id !== id) return location.replace(artistUrl(known)); // derselbe Künstler unter einer zweiten Nummer
  const ids = L.artistIds(id); let name = loose ? id.slice(1) : known?.name || gesucht.get(id) || L.artistName(id);
  if (loose) { const r = L.artistId(name); if (r) gesucht.set(r, name); if (r) return location.replace('#/artist/' + r); }
  const mine = L.shelf().filter(a => a.artists.some(x => loose || !x.id ? norm(x.name) === norm(name) : ids.includes(x.id))).sort((a, b) => cmp(b.date, a.date));
  const have = loose ? [] : L.albumsBy(id), real = new Map(have.map(a => [twin(a.name), a])), own = new Set(mine.map(a => twin(a.name))), ownLp = new Set(mine.filter(a => a.type !== 'single' || a.total > 3).map(a => twin(a.name))); // wer nur die Single hat, dem fehlt das gleichnamige Album noch
  let cat0 = []; // Alben aus dem Katalog, daraus kommen Genres, wenn sonst nichts bekannt ist
  let bioWait = true; // Platz für den Infoblock freihalten, solange er noch kommt
  let last = null; const redraw = () => draw(...last); moreDraw = () => { if (last && route[1] === id) redraw(); };
  const draw = (disc, o = {}) => {
    const { busy, more, note } = o; last = [disc, o]; const shows = name ? G.gigsOf(name) : [], must = missing(id, name, ownLp), top = new Set(must.map(x => twin(x.title))), rest = (disc || []).map(a => real.get(twin(a.name)) || a).filter((a, i, l) => !(a.type === 'single' ? own : ownLp).has(twin(a.name)) && !(a.type !== 'single' && top.has(twin(a.name))) && l.indexOf(a) === i).sort(newest), other = new Set(cachedEssentials(id)?.other || []), side = a => a.type === 'compilation' || LIVE.test(a.name) || other.has(twin(a.name));
    // Mit eigenen Alben ist alles andere zugeklappt, beim Stöbern steht es offen da. Jedes Album kommt nur einmal vor.
    const mein = mine.length > 0, zu = (k, t, inner, n) => fold(k, t, inner, `${k}/${id}`, n), year = a => String(a.year || '');
    const teile = [['weitere', mein || must.length ? 'Weitere Alben' : 'Alben', a => a.type !== 'single' && !side(a) && !isComp(a)], ['live', 'Livealben', a => a.type !== 'single' && side(a) && !isComp(a)], ['singles', 'Singles und EPs', a => a.type === 'single'], ['comps', 'Compilations', isComp]].map(([k, t, f]) => [k, t, rest.filter(f)]).filter(x => x[2].length);
    const parts = mein ? moreOf(id, name, [...(must.length ? [['must', 'Wichtige Alben', must]] : []), ...teile], (k, a) => k === 'must' ? mustCard(name, real)(a) : card(a, year(a))) : teile.map(([, t, x]) => html`<h2>${t}</h2>${grid(x, year)}`), about = wide.matches ? '' : zu('bio', `Über ${name}`, bioBlock(id, name));
    still(rolle(), 'artist/' + id + mein, () => put(html`${wide.matches ? '' : navBar(name, 'artists')}<div class="ahead">${lib.images[id] ? cover(lib.images[id], 'round') : ''}<div><h1>${name}</h1><div class="chips subs small tops" id="tops">${artistTags(id, cat0)}</div><div class="pills"><button class="pill" data-act="${loose ? 'play-artist' : 'play'}" data-name="${name}" data-ctx="spotify:artist:${id}">${I.play}Wiedergabe</button><button class="pill" data-act="radio-artist" data-id="${id}" data-name="${name}">${I.radio}Radio</button>${star('artist', id, favA.has(id), name)}${wide.matches && !loose ? html`<button class="pill follow ${L.folgt(id) ? 'on' : ''}" data-act="folgen" data-id="${id}" data-name="${name}" aria-pressed="${L.folgt(id) ? 'true' : 'false'}" title="Auch auf Spotify">${L.folgt(id) ? I.check : I.plus}${L.folgt(id) ? 'Gefolgt' : 'Folgen'}</button>` : ''}<a class="icon tint" href="${Ke.netUrl('', name).replace('~', encodeURIComponent(id))}" title="Künstler-Netz" aria-label="Künstler-Netz">${I.net}</a><button class="icon tint" data-act="artist-menu" data-id="${id}" data-name="${name}" aria-label="Mehr">${I.more}</button></div></div></div>${neuZeilen(id, neu.von.get(id), neu.bald.get(id))}
      ${wide.matches ? html`<div id="bio" class="${mein ? 'knapp' : ''} ${bioWait && !cachedBio(id) && !noBio(id) && (mein || cat0.length) ? 'wart' : ''}">${bioBlock(id, name)}</div>` : ''}
      ${shows.length ? html`<h2>Live in Berlin</h2><div class="gigs">${shows.map(g => gigRow({ ...g, a: [name] }, true))}</div>` : ''}
      ${mine.length ? html`<h2>In deiner Mediathek</h2>${grid(mine, a => `${a.year} · ${genres.of(a)}`, '', true)}
      <div class="folds oben">${Be.popFold(id, name)}</div>${parts}`
      : html`<div class="folds oben">${Be.popFold(id, name)}</div><div id="must">${mustRow('Wichtige Alben', must, name, real)}</div>${parts}`}
      ${busy ? spinner : note ? html`<p class="hint">${note}</p>` : ''}${more ? html`<button class="pill wide" data-act="disco" data-full="1" data-id="${id}">Alle Veröffentlichungen laden</button>` : ''}
      <div id="nts">${name ? Fu.ntsBlock(name) : ''}</div>
      <div id="like">${likeBlock(id)}</div>
      ${about ? html`<div class="folds">${about}</div>` : ''}
      ${Bo.block(id, name)}`));
  };
  if (name) Promise.all([known && genreNow(known), stile.nachsehen([{ name }])]).then(r => r.some(Boolean)).then(ok => { if (ok && route[1] === id && idle()) render(true); });
  if (!loose && (!name || !lib.images[id])) { const v = sp.preview('artist', id).then(v => { if (v) { name ||= v.name; if (v.img && !lib.images[id]) { lib.images[id] = v.img; const h = $('.ahead'); if (h && route[1] === id && !$('.cover', h)) h.insertAdjacentHTML('afterbegin', cover(v.img, 'round')); } } }); if (!name) await v; } // kostet kein Kontingent
  const disc = L.cachedDiscography(id);
  draw(disc, { busy: true });
  name ||= (await L.artist(id)).name;
  // Erst der eigene Katalog (sofort da), dann Apples vollständige Liste. Spotify wird nur gefragt, wenn beide den Künstler nicht sicher kennen.
  const e = await C.artistEntry(name).catch(() => null), titles = new Set(have.map(a => AP.bare(a.name))), mineToo = e && (loose || !e.aid || e.aid === id || e.albums.some(a => titles.has(AP.bare(a.name))));
  if (loose && e?.aid && route[1] === id) gesucht.set(e.aid, name); if (loose && e?.aid && route[1] === id) return location.replace('#/artist/' + e.aid);
  const files = mineToo ? e.albums.sort((a, b) => cmp(b.date, a.date)) : []; cat0 = files;
  const page = route[1], here = () => route[0] === 'artist' && route[1] === page, known4 = [...mine, ...have, ...files].map(a => a.name).filter((x, i, l) => l.indexOf(x) === i);
  // Die Auswahl liegt für bekannte Künstler fertig bereit. Einen Moment darauf warten, dann rutscht sie nicht nachträglich über die anderen Alben
  const tops = mine.length + files.length > 4 || loose || !files.length ? essentials(id, name, known4).catch(() => null) : null;
  if (files.length) { if (tops && !cachedEssentials(id)) await Promise.race([tops, sleep(300)]); draw(files, { busy: true }); }
  // Beides fragt MusicBrainz, das nur eine Anfrage pro Sekunde mag: erst die wichtigen Alben, dann der Infoblock
  (async () => {
    if (await tops && last && here()) redraw();
    if (!here()) return; const ok = await bio(id, name, known4); bioWait = false; if (!here()) return; const t = $('#tops'), b = $('#bio'); if (!ok) return b?.classList.remove('wart'); if (t) morph(t, artistTags(id, cat0)); if (b) still(rolle(), rolle().dataset.was, () => { morph(b, bioBlock(id, name)); b.classList.remove('wart'); });
  })().catch(() => {});
  Fu.ntsVon(name, () => { const n = $('#nts'); if (n && here()) { morph(n, String(Fu.ntsBlock(name))); Fu.malen(); } }).catch(() => {});
  similarArtists(id, name, known4, () => { const l = $('#like'); if (l && here()) morph(l, likeBlock(id)); }).catch(() => {});
  const cat = await AP.catalog(name, [...have, ...(e?.aid === id || loose ? files : [])].map(a => a.name)).catch(() => null);
  if (!cat0.length && cat?.list.length) cat0 = cat.list; // auch Apple nennt ein Genre
  if (cat?.sure) return draw(loose ? cat.list : cat.list.map(a => norm(a.artists[0].name) === norm(name) ? { ...a, artists: [{ id, name }] } : a));
  if (files.length) return draw(files, { more: !loose });
  if (loose) return draw(cat?.list || [], { note: cat?.list.length ? 'Mehrere Künstler heißen so, hier können falsche Alben dabei sein.' : 'Dazu habe ich keine Alben gefunden.' });
  try { const l = await L.discography(id); draw(l, { more: L.hasMore(id) }); }
  catch (e) {
    if (cat?.list.length) draw(cat.list, { note: 'Mehrere Künstler heißen so, hier können falsche Alben dabei sein.' });
    else if (soft(e)) { later(e); draw(disc, { note: PAUSED }); } else if (mine.length) draw(disc, { note: e.message }); else throw e;
  }
}
// Spotify spielt manchmal eine andere Fassung mit eigener Nummer, deshalb zählen auch Name, Künstler und Album
const isNow = t => { const p = funk.on ? null : player.track; return !!p && !!t && ((!!t.uri && (p.uri === t.uri || p.from === t.uri)) || (norm(p.name) === norm(t.name) && norm(t.artists).includes(norm(p.artists[0]?.name)) && (t.funk || t.album?.id === p.album.id || norm(t.album?.name) === norm(p.album.name)))); };
/** Stern an einem Titel. Der Titel selbst steht in ST, weil graue Titel noch keine Nummer haben. */
const ST = new Map();
const trackStar = (t, cls = '') => { const k = L.trackKey(t.artists || '', t.name), on = favT.has(k); ST.set(k, t); return html`<button class="icon ts ${cls}" data-act="fav-track" data-k="${k}" aria-pressed="${on ? 'true' : 'false'}" aria-label="Lieblingstitel">${on ? I.starOn : I.star}</button>`; };
/** Alle sichtbaren Sterne zu diesem Titel nachziehen, ohne die Seite neu zu zeichnen */
const paintStars = () => document.querySelectorAll('.ts[data-k]').forEach(b => { const on = favT.has(b.dataset.k); if ((b.getAttribute('aria-pressed') === 'true') !== on) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.innerHTML = on ? I.starOn : I.star; } });
/** Titel aus dem Radio haben noch keine Spotify-Nummer, die kommt erst, wenn jemand etwas damit vorhat */
const echt = async t => t?.funk && !t.uri ? Fu.finde(t) : t;
async function favTrack(t) { if (t.funk && !favT.has(L.trackKey(t.artists || '', t.name))) t = { ...await echt(t), name: t.name, artists: t.artists }; const on = await L.toggleFavTrack(t); favT = L.favTrackIds(); paintStars(); toast(on ? 'Zu den Lieblingstiteln hinzugefügt' : 'Aus den Lieblingstiteln entfernt'); if (route[0] === 'favorites') render(true); }
const nowTrack = () => { const t = player.track; return t && { ...t, artists: t.artists.map(a => a.name).join(', '), aid: t.artists[0]?.id, album: { ...t.album, artists: t.artists, img: t.img } }; };
const eq = html`<i class="eq" aria-label="Läuft gerade"><b></b><b></b><b></b></i>`;
/** Wie sicher ist es dieser Titel? 3 gleiche Nummer, 2 gleicher Name im selben Album, 1 gleich bis auf Zusätze wie „Remastered“ */
const howNow = t => { const p = funk.on ? null : player.track; if (!p || !t) return 0; if (t.uri && (p.uri === t.uri || p.from === t.uri)) return 3; if (isNow(t)) return 2; const by = Array.isArray(t.artists) ? artistNames(t) : t.artists; return AP.bare(p.name) === AP.bare(t.name) && AP.bare(by || '').includes(AP.bare(p.artists[0]?.name || '-')) && twin(t.album?.name || '') === twin(p.album.name) ? 1 : 0; };
/** Dasselbe Album, auch wenn es hier aus einer offenen Quelle kommt und eine andere Nummer hat */
const albumNow = id => { const p = funk.on ? null : player.track; if (!p || !id) return false; if (id === p.album.id) return true; const a = lib.byId.get(id) || L.peek(id); return !!a && !!a.name && twin(a.name) === twin(p.album.name) && p.artists.some(x => a.artists?.some(y => norm(x.name) === norm(y.name))); };
const trackRow = (t, i, ctx, opts = {}) => { TR.set(t.uri, { ...t, album: t.album || opts.album }); return html`<div class="track ${opts.art ? 'wa' : ''} ${isNow(TR.get(t.uri)) ? 'on' : ''}" data-uri="${t.uri}" data-i="${opts.i ?? ''}" data-list="${opts.list}"><button class="tmain" data-act="${opts.act || 'play'}" data-ctx="${ctx}" data-uri="${t.uri}" ${opts.pos === undefined ? '' : html`data-pos="${opts.pos}"`}>${opts.art ? html`<span class="ca">${cover(t.album?.img)}${opts.hab ? hab({ ...t.album, artists: t.album?.artists || [{ name: t.artists }] }) : ''}${eq}</span>` : html`<span class="n"><span>${i}</span>${eq}</span>`}<span class="tt"><span>${t.name}${t.explicit ? html`<i class="ex" title="Explicit">E</i>` : ''}</span>${opts.artist ? html`<small>${t.artists}</small>` : ''}</span>${opts.art ? html`<span class="ta">${t.album?.name}</span>` : ''}<time>${t.ms ? time(t.ms) : ''}${Dj.mark(t)}</time></button>${opts.right ?? html`${trackStar(TR.get(t.uri))}<button class="icon tm" data-act="track-menu" aria-label="Mehr zu ${t.name}">${I.more}</button>`}${opts.grip ? html`<span class="grip" aria-hidden="true">${I.grip}</span>` : ''}</div>`; };
const Be = beliebt({ TR, fold, folds, cover, trackStar, isNow, favTrack, startRadio: (...x) => startRadio(...x), eq: () => eq, openMenu: (...x) => openMenu(...x), route: () => route, paint: () => paint() });
const longTime = ms => { const m = Math.round(ms / 60000); return m > 59 ? `${Math.floor(m / 60)} Std. ${m % 60} Min.` : `${m} Min.`; };

async function albumView(id, put) {
  const real = L.linked(id) || (E.istEigen(id) && !lib.byId.has(id) && E.jetzt(id) !== id ? E.jetzt(id) : ''); if (real) return location.replace('#/album/' + real);
  const have = lib.byId.get(id) || L.peek(id); let a = have;
  if (!L.complete(have)) {
    if (have) drawAlbum(id, { ...have, tracks: have.tracks || [] }, put, true); else put(spinner); // Kopf und Abspielen sofort
    try { a = await L.openAlbum(id, x => drawAlbum(id, x, put, x.busy)); }
    catch (e) {
      if (!gone(e)) throw e; // Nummer veraltet: dasselbe Album unter neuer Nummer suchen
      const neu = have && await B.findOnSpotify(have.artists[0]?.name || '', have.name).catch(() => null);
      if (neu && neu !== id && route[1] === id) return location.replace('#/album/' + neu); throw e;
    }
    if (a.wait) later(a.wait);
  }
  drawAlbum(id, a, put, false, a.tracks.length ? '' : html`<p class="hint">${a.wait ? PAUSED : 'Zu diesem Album habe ich keine Titelliste gefunden.'}</p>`);
  St.quiet(id, morph);
  Promise.all([genreNow(a.artists[0]), stile.nachsehen(a.artists)]).then(r => { if (r.some(Boolean) && route[1] === id && idle()) render(true); });
  wake(id, a);
}
// ---------- Graue Titel von selbst spielbar machen ----------
const woke = new Map(); // Album → { t, n, none, until }
const playable = a => !!a?.uri; // Nummer bekannt: jeder Titel lässt sich über das Album starten
const grey = a => !!a?.tracks?.length && !(a.open === 1 && a.uri) && a.tracks.some(t => !t.uri);
/** Kein offenes Verzeichnis kennt die Nummern dieser Titel. Ein Mal leise nachschlagen, während die Seite offen ist, bei einer Pause später noch einmal. */
async function wake(id, a) {
  const w = woke.get(id) || { n: 0 }, here = () => route[0] === 'album' && route[1] === id; if (!grey(a) || w.none || w.busy || w.n > 6) return;
  w.busy = true; woke.set(id, w); let e = null;
  // Das Nummern-Verzeichnis kostet nichts, deshalb sofort. Erst danach in Ruhe Spotify.
  try { const free = await L.freeId(id); if (free && free !== id) { if (here()) await reveal(id); return; } } catch { /* dann eben über Spotify */ }
  await new Promise(r => setTimeout(r, w.until > Date.now() ? w.until - Date.now() + 500 : 1200));
  try { if (!here()) return; w.n++; await wakeUp(id, true); if (here()) await reveal(id); }
  catch (x) { e = x; w.none = !!x.none; w.until = soft(x) ? Math.max(x.until || 0, Date.now() + 15000 * w.n) : 0; if (here()) greyNote(id); }
  finally { w.busy = false; if (e && soft(e) && here()) wake(id, a); }
}
const wakeUp = async (id, bg) => { const real = await L.realId(id, bg), x = L.peek(real) || lib.byId.get(real); return x?.open === 1 || (x?.tracks?.length && !grey(x)) ? x : L.album(real, bg); };
/** Seite auf die gefundene Spotify-Nummer umstellen, ohne dass etwas springt */
async function reveal(id) { const real = L.linked(id); if (!idle()) { setTimeout(() => { if (route[1] === id) reveal(id); }, 4000); return; } if (real) { history.replaceState(history.state, '', '#/album/' + real); route = ['album', real]; $('#view').dataset.at = route.join('/'); } await render(true); }
function greyText(id) {
  const w = woke.get(id), a = L.peek(id) || lib.byId.get(id), q = [a?.artists?.[0]?.name, a?.name].filter(Boolean).join(' '), open = html` <a class="link" href="https://open.spotify.com/search/${encodeURIComponent(q)}/albums" target="_blank" rel="noopener">Auf Spotify suchen</a>`;
  if (w?.none) return html`Dieses Album finde ich auf Spotify nicht, deshalb lassen sich die Titel nicht abspielen.${open}`;
  const m = w?.until > Date.now() ? Math.ceil((w.until - Date.now()) / 60000) : 0;
  return m ? html`Graue Titel kann ich noch nicht abspielen: Spotify beantwortet gerade keine Suchen. Ich versuche es ${m > 1 ? `in etwa ${m} Min.` : 'gleich'} von selbst noch einmal.${open}` : html`Graue Titel suche ich gerade auf Spotify, das dauert nur einen Moment.`;
}
const greyNote = id => { const x = $('#grey'); if (x && route[1] === id) x.innerHTML = greyText(id); };
// ---------- Wenn Spotify gerade nichts herausgibt ----------
const soft = e => e.status === 429 || e.offline, gone = e => e.status === 404 || e.status === 400;
let againT;
/** Seite von selbst auffrischen, sobald Spotify wieder antwortet */
function later(e) { clearTimeout(againT); const r = route.join('/'); againT = setTimeout(function go() { if (route.join('/') !== r) return; if (!idle()) { againT = setTimeout(go, 5000); return; } render(true); }, Math.max(5000, (e.until || Date.now() + 20000) - Date.now() + 1500)); }
const PAUSED = 'Spotify macht gerade kurz Pause. Der Rest erscheint hier von selbst, abspielen geht trotzdem.';
// ---------- Vinyl-Preise von Discogs ----------
const num = n => n.toLocaleString('de-DE'), openWeb = u => { if (IS_APP) location.href = u; else window.open(u, '_blank', 'noopener'); };
const vinylOpen = new Set(), vinylBusy = new Set(), money = (v, c) => v.toLocaleString('de-DE', { style: 'currency', currency: c });
const DLAND = { UK: 'Großbritannien', US: 'USA', Germany: 'Deutschland', Europe: 'Europa', France: 'Frankreich', Italy: 'Italien', Netherlands: 'Niederlande', Spain: 'Spanien', Belgium: 'Belgien', Sweden: 'Schweden', Canada: 'Kanada', Australia: 'Australien', Brazil: 'Brasilien', Switzerland: 'Schweiz', Austria: 'Österreich', Worldwide: 'weltweit' };
/** Kurz neben „Kaufen“: was die günstigste Platte kostet, sobald es bekannt ist */
const vinylLine = a => { const l = V.cachedVinyl(a.id)?.all.filter(r => r.price != null) || [], b = l.sort((p, q) => p.price - q.price)[0]; return b ? `gebraucht ab ${money(b.price, b.cur)}` : 'Neu und gebraucht'; };
const shopBlock = a => html`<h3 class="sm">Neu</h3><div class="shops">${shops(a.artists[0]?.name || '', a.name).map(s => html`<a href="${s.url}" target="_blank" rel="noopener"><b>${s.name}</b><small>${s.info}</small></a>`)}</div>`;
const wishBtn = a => { const on = W.connected() && W.wished(a); return html`<button class="chipb wunsch" data-act="wish" data-id="${a.id}" aria-pressed="${on ? 'true' : 'false'}">${on ? I.check : I.plus}${on ? 'Auf deiner Wunschliste' : 'Auf die Wunschliste'}</button>`; };
const buyBlock = a => html`${wishBtn(a)}${shopBlock(a)}${vinylOpen.has(a.id) ? vinylBlock(a) : html`<h3 class="sm">Gebraucht</h3><button class="pill" data-act="vinyl" data-id="${a.id}">${I.disc}Preise bei Discogs zeigen</button>`}`;
function vinylBlock(a) {
  const x = V.cachedVinyl(a.id), busy = vinylBusy.has(a.id), url = V.searchUrl(a.artists[0]?.name, a.name), top = html`<h3 class="sm rowh">Gebraucht<a class="link" href="${url}" target="_blank" rel="noopener">Auf Discogs suchen</a></h3>`;
  if (!x) return html`${top}${busy ? spinner : ''}`;
  if (!x.all.length) return html`${top}<p class="hint slim">${x.other.length ? `Bei Discogs gibt es das nicht auf Vinyl, nur als ${x.other.map(k => W.KINDS[k]).join(' und ')}.` : 'Bei Discogs finde ich davon keine Vinyl-Ausgabe.'}</p>`;
  const l = x.all.filter(r => r.asked).sort((p, q) => (p.price ?? 1e9) - (q.price ?? 1e9)), best = l.find(r => r.price !== null), n = l.reduce((s, r) => s + r.n, 0);
  return html`${top}<p class="vsum">${best ? html`<b>ab ${money(best.price, best.cur)}</b> ${num(n)} ${n === 1 ? 'Angebot' : 'Angebote'} für ${l.length} ${l.length === 1 ? 'Pressung' : 'Pressungen'}` : busy ? 'Frage Preise ab …' : 'Gerade verkauft das niemand.'}</p>
    <div class="irows">${l.map(r => html`<a class="irow" href="https://www.discogs.com/${r.n ? 'sell/release' : 'release'}/${+r.id}" target="_blank" rel="noopener">${cover(r.img)}<span class="tt"><span>${[r.year, DLAND[r.country] || r.country, r.formats.filter(f => f !== 'Vinyl').slice(0, 3).join(', ')].filter(Boolean).join(' · ') || r.title}</span><small>${[r.label, r.cat].filter(Boolean).join(' · ')}</small></span><span class="vp">${r.price !== null ? html`<b>ab ${money(r.price, r.cur)}</b><small>${num(r.n)} ${r.n === 1 ? 'Angebot' : 'Angebote'}</small>` : html`<small>kein Angebot</small>`}</span></a>`)}</div>
    ${(() => { const k = V.keysOf(x), al = A.alarmOf(k); return html`<button class="chipb al" data-act="alarm-set" data-id="${a.id}" data-now="${best?.price ?? ''}" aria-pressed="${al ? 'true' : 'false'}">${I.euro}${al ? `Alarm unter ${money(al.limit, 'EUR')}` : 'Preisalarm'}</button>`; })()}${busy ? spinner : x.upto < x.all.length ? html`<button class="link" data-act="vinyl-more" data-id="${a.id}">Weitere Pressungen</button>` : ''}<p class="hint slim">Günstigstes Angebot bei Discogs, egal in welchem Zustand, ohne Versand.</p>`;
}
async function vinylLoad(id, more) {
  if (!W.connected() && !await discogsDialog()) return; if (vinylBusy.has(id)) return;
  const a = await L.meta(id), draw = () => { const b = $('#vin'); if (b && route[0] === 'album' && route[1] === id) { morph(b, buyBlock(a)); $('#vink').textContent = vinylLine(a); } }; vinylOpen.add(id); vinylBusy.add(id); draw();
  try { await V.vinyl(a, more, draw); } catch (e) { if (!V.cachedVinyl(id)) vinylOpen.delete(id); throw e; } finally { vinylBusy.delete(id); draw(); }
}
function drawAlbum(id, a, put, busy, note = '') {
  const discs = new Set(a.tracks.map(t => t.d)).size > 1, inC = L.crates().filter(c => L.crateAlbums(c).some(x => L.sameAlbum(x, a)));
  // Passt die offene Titelliste genau zu Spotifys Ausgabe, wird nach Position gespielt, sonst nach Titelnummern
  const byPos = a.open === 1 && !!a.uri, bareRow = t => html`<span class="n"><span>${t.n}</span>${eq}</span><span class="tt"><span>${t.name}</span></span><time>${t.ms ? time(t.ms) : ''}</time>`;
  let d = 0; const rein = needle.on && needle.id === id; Dj.look(a.tracks, { name: a.name });
  put(html`${wide.matches ? html`<header class="head">${backTo('zurück')}</header>` : navBar(a.name, 'zurück', html`<button class="icon tint" data-act="album-menu" data-album="${id}" aria-label="Mehr">${I.more}</button>`)}
    <div class="hero" data-album="${id}">${cover(a.big || a.img, '', a.name)}<div class="info"><h1>${a.name}</h1><div class="by">${artistLinks(a.artists)}</div>
      <div class="meta"><button data-act="genre" title="Genre ändern">${genres.of(a)}</button>${a.year ? ` · ${a.year}` : ''} · ${kindOf(a)}${genres.country(a) ? ` · ${land(genres.country(a))}` : ''}${Object.entries(W.has(a)).map(([k, x]) => html` <b class="tagb">${W.badge(k, x)}</b>`)}${a.label ? html` · <a href="#/label/${encodeURIComponent(a.label)}">${a.label}</a>` : ''}</div>
      ${genres.subs(a).length ? html`<div class="chips subs nav small">${genres.subs(a).slice(0, wide.matches ? 5 : 3).map(s => html`<a href="${exp(s)}">${pretty(s)}</a>`)}</div>` : ''}
      <div class="row albr">${pills(a.uri)}${star('album', id, favB.has(id))}${html`<button class="icon tint" data-act="save" aria-label="${L.saved(id) ? 'Aus Mediathek entfernen' : 'Zur Mediathek hinzufügen'}" title="${L.saved(id) ? 'In deiner Mediathek' : 'Zur Mediathek hinzufügen'}">${L.saved(id) ? I.check : I.plus}</button>`}${wide.matches ? html`<button class="icon tint" data-act="album-menu" aria-label="Mehr">${I.more}</button>` : ''}</div>${rein || weiterBtn(id) ? html`<div class="row row2">${weiterBtn(id)}${rein ? html`<button class="chipb" data-act="needle" data-id="${id}" aria-pressed="true">${I.pause}Reinhören beenden</button>` : ''}</div>` : ''}</div></div>
    ${quelle(a)}${note}<div class="tracks" ${a.open && !byPos ? html`id="ex"` : ''}>${a.tracks.map((t, i) => html`${discs && t.d !== d ? (d = t.d, html`<h3>CD ${t.d}</h3>`) : ''}${t.uri ? trackRow(t, t.n, a.open && !byPos ? '' : a.uri, { artist: t.artists !== artistNames(a), album: { ...a, tracks: null }, ...(byPos ? { act: 'play-at', pos: i } : a.open ? { act: 'play-one' } : {}) }) : busy ? html`<div class="off">${bareRow(t)}</div>` : html`<div class="offw" data-ms="${t.ms || 0}" data-name="${t.name}"><button class="off can ${playable(a) ? 'ok' : ''}" data-act="${byPos ? 'play-at' : 'play-name'}" data-ctx="${a.uri}" data-pos="${i}" data-name="${t.name}">${bareRow(t)}</button>${trackStar({ ...t, artists: t.artists || artistNames(a), aid: a.artists[0]?.id, album: { ...a, tracks: null } })}</div>`}`)}${busy ? spinner : ''}</div>${!busy && a.open && !playable(a) && a.tracks.some(t => !t.uri) ? html`<p class="hint slim" id="grey">${greyText(id)}</p>` : ''}
    ${a.date || a.tracks.length ? html`<div class="fine">${dateOf(a)}${a.tracks.length ? html`<br>${a.tracks.length} Titel, ${longTime(a.tracks.reduce((s, t) => s + t.ms, 0))}` : ''}</div>` : ''}
    ${busy ? '' : html`<div class="ratew"><span>Deine Bewertung</span><div class="rate" role="group" aria-label="Bewertung">${[1, 2, 3, 4, 5].map(n => html`<button data-act="rate" data-album="${id}" data-n="${n}" class="${n <= (stars.get(id) || 0) ? 'on' : ''}" aria-label="${n} ${n === 1 ? 'Stern' : 'Sterne'}" aria-pressed="${n === stars.get(id) ? 'true' : 'false'}">${n <= (stars.get(id) || 0) ? I.starOn : I.star}</button>`)}</div></div>${pressBlock(a)}<div class="folds">
      ${afold('cred', 'Wer steckt dahinter?', html`<i id="credk">${St.creditLine(a)}</i>`, St.creditBlock(a))}
      ${afold('kauf' + id, 'Kaufen', html`<i id="vink">${vinylLine(a)}</i>`, buyBlock(a), 'vin')}
      ${afold('info', 'Infos', '', infoBlock(id, a, inC))}
      ${afold('note' + id, 'Notiz', notes.of(id) && !folds.has('note' + id) ? notes.of(id).split('\n')[0].slice(0, 60) : '', html`<label class="note"><textarea data-note="${id}" rows="3" aria-label="Notiz" placeholder="Was verbindest du mit diesem Album?">${notes.of(id)}</textarea></label>`)}</div>`}`);
  Be.albumBars(id, a, busy);
}
/** Dasselbe Album bei Spotify und als Datei: hier umschalten, woher es spielt */
function quelle(a) {
  const d = a.eigen ? a : L.dateiZu(a), s = a.eigen ? L.spotifyZu(a) : a; if (!d || !s) return ''; const teil = s.total && d.total < s.total ? ` · ${d.total} von ${s.total} Titeln` : '';
  return html`<div class="woher"><span>Spielen von</span><div class="seg" role="group" aria-label="Spielen von">${[[s, 'Spotify', !a.eigen], [d, html`${d.ext.toUpperCase()}${d.eigen.f && !d.eigen.s ? ' auf diesem Mac' : d.eigen.s ? ' auf der Synology' : ''}${teil}`, !!a.eigen]].map(([x, t, an]) => html`<button data-act="quelle" data-id="${x.id}" class="${an ? 'on' : ''}" aria-pressed="${an ? 'true' : 'false'}">${t}</button>`)}</div></div>`;
}
const dateOf = a => a.date.length === 10 ? new Date(a.date + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) : a.date;
/** Ausklapper auf der Albumseite. sub: was man schon im zugeklappten Zustand wissen will */
const afold = (k, t, sub, inner, box = k) => html`<details class="fold af" data-fold="${k}" ${folds.has(k) ? html`open` : ''}><summary><span>${t}${sub ? html`<small>${sub}</small>` : ''}</span>${I.down}</summary><div id="${box}">${inner}</div></details>`;
function infoBlock(id, a, inC) {
  const row = (t, x) => x ? html`<div><dt>${t}</dt><dd>${x}</dd></div>` : '', links = (l, f) => l.map((x, i) => html`${i ? ', ' : ''}${f(x)}`), tw = L.saved(id) ? L.twins(id) : [];
  return html`<dl class="afacts">${row('Liegt auf', a.eigen && [a.eigen.f && 'diesem Mac', a.eigen.s && 'der Synology'].filter(Boolean).join(' und '))}${row('Label', a.label && html`<a href="${labelUrl(a.label)}">${a.label}</a>`)}${row('Erschienen', dateOf(a))}${row('Herkunft', genres.country(a) && land(genres.country(a)))}${row('Genre', html`<button class="link" data-act="genre">${genres.of(a)}</button>`)}
    ${row('In Crates', inC.length && links(inC, c => html`<a href="#/crate/${c.id}">${L.crateName(c)}</a>`))}${row('Auch in deiner Mediathek', tw.length && links(tw, t => html`<a href="#/album/${t.id}">${t.name}${t.year ? ` (${t.year}, ${nTit(t.total)})` : ''}</a>`))}</dl>`;
}
const mosaic = as => { const x = as.filter(a => a.img); return html`<span class="mosaic ${x.length > 3 ? 'four' : ''}">${x.length ? x.slice(0, x.length > 3 ? 4 : 1).map(a => cover(a.img)) : cover('')}</span>`; };
const tile = (href, art, t, s, drop) => html`<a class="card tile" href="${href}" ${drop ? html`data-drop="${drop}"` : ''}><span class="art">${art}</span><span class="t">${t}</span><span class="s">${s}</span></a>`;
const nAlb = n => `${n} ${n === 1 ? 'Album' : 'Alben'}`;
/** Crates und Playlists in der gewählten Reihenfolge, überall gleich */
const kisten = () => { const l = L.crates(), n = new Map(prefs.crSort === 'n' ? l.map(p => [p.id, L.crateAlbums(p).length]) : []); return prefs.crSort === 'name' ? l.sort((a, b) => cmp(L.crateName(a), L.crateName(b))) : prefs.crSort === 'n' ? l.sort((a, b) => n.get(b.id) - n.get(a.id)) : l; };
const listenSort = () => { const l = L.plainPlaylists(); return prefs.plSort === 'name' ? l.sort((a, b) => cmp(a.name, b.name)) : prefs.plSort === 'n' ? l.sort((a, b) => b.total - a.total) : prefs.plSort === 'meine' ? l.sort((a, b) => L.editable(b) - L.editable(a)) : l; };
const plPlus = html`<button class="icon tint" data-act="new-playlist" aria-label="Neue Playlist">${I.plus}</button>`;
const plusBtn = html`<button class="icon tint" data-act="new-crate" aria-label="Neue Crate">${I.plus}</button>`;
const recent = n => L.shelf().sort(SORT.added[1]).slice(0, n);
let recentMax = 200;
/** Neu in der Mediathek, nach Zeit gegliedert */
function recentView() {
  const all = recent(1e5), l = all.slice(0, recentMax), parts = new Map(), now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (!all.length) return html`${head('Zuletzt hinzugefügt', gear, wide.matches ? '' : 'library')}${lib.progress || !lib.me ? spinner : empty('Noch nichts da', 'Alben, die du mit + zu deiner Mediathek hinzufügst, stehen hier oben.')}`;
  for (const a of l) {
    const d = new Date(a.added || 0), t = d.getTime(), k = !a.added ? 'Früher' : t >= start ? 'Heute' : t >= start - 6 * 864e5 ? 'In den letzten 7 Tagen' : t >= start - 29 * 864e5 ? 'In den letzten 30 Tagen' : d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
    parts.has(k) ? parts.get(k).push(a) : parts.set(k, [a]);
  }
  return html`${head('Zuletzt hinzugefügt', gear, wide.matches ? '' : 'library')}${[...parts].map(([k, x], i) => html`<h2 class="${i ? '' : 'first'} ${i || wide.matches ? '' : 'rowh'}">${k}${i || wide.matches ? '' : ansicht()}</h2>${grid(x)}`)}${all.length > l.length ? html`<button class="pill" data-act="recent-more">Ältere anzeigen</button>` : ''}`;
}

const exp = g => '#/explore/' + encodeURIComponent(canon(g));
const genreChips = () => { const c = subCounts(L.shelf()).slice(0, 40); return c.length ? html`<h2>Deine Subgenres</h2><div class="chips subs nav">${c.map(([s, n]) => html`<a href="${exp(s)}">${pretty(s)} <small>${n}</small></a>`)}</div>` : ''; };
function genreResults(v) {
  const n = norm(v), c = canon(v || ' '), box = $('#gres'); if (!n) { box.innerHTML = ''; return; }
  const hit = [...new Set([...allGenres(), ...subCounts(L.shelf()).map(x => x[0])])].filter(g => norm(g).includes(n) || g === c).sort((a, b) => (b === c) - (a === c) || norm(b).startsWith(n) - norm(a).startsWith(n) || a.length - b.length).slice(0, 24);
  box.innerHTML = html`${hit.map(g => html`<a href="${exp(g)}">${pretty(g)}</a>`)}${hit.includes(c) ? '' : html`<a href="${exp(v)}">„${v.trim()}“ suchen</a>`}`;
}
/** Album aus dem offenen Katalog: eigenes Album, bekannte Spotify-Nummer oder Suche beim Antippen */
function shelfCard(x) {
  const a = x.sp && lib.byId.get(x.sp) || L.mineOf({ name: x.title, artists: [{ name: x.artist }], lp: true }), sub = x.sub ?? html`${x.artist}<br>${x.year || ''}`;
  if (a) return card(a, sub);
  const id = x.sp || (x.rg ? 'rg' + x.rg : '');
  if (!id) return html`<button class="card tile cat" data-act="find" data-artist="${x.artist}" data-title="${x.title}"><span class="art">${cover(x.img, '', x.title)}</span><span class="t">${x.title}</span><span class="s">${sub}</span></button>`;
  if (!L.peek(id)) L.seed([{ id, rg: x.rg || '', uri: x.sp ? 'spotify:album:' + x.sp : '', name: x.title, artists: [{ id: x.aid || '', name: x.artist }], main: x.main, img: x.img, big: '', date: String(x.year || ''), year: x.year, label: '', type: 'album', total: 0, added: '', tracks: null }]);
  return card({ ...L.peek(id), img: x.img || L.peek(id).img }, x.sub ?? html`${artistLinks([{ id: x.aid, name: x.artist }])}<br>${x.year || ''}`);
}
const row = (t, cards, { more, hint, cls = '', extra = '' } = {}) => cards.length ? html`<h2 class="rowh">${t}${more ? html`<a class="link" href="${more[0]}">${more[1]}</a>` : ''}</h2>${hint ? html`<p class="hint slim">${hint}</p>` : ''}<div class="shelf ${cls}" data-shelf="${String(t)}">${cards}</div>${extra ? html`<div class="row rext">${extra}</div>` : ''}` : '';
const shelf = (t, l, hint) => l?.length > 2 ? html`<h2>${t}</h2>${hint ? html`<p class="hint slim">${hint}</p>` : ''}<div class="shelf" data-shelf="${t}">${l.map(shelfCard)}</div>` : '';
// ---------- Alles oder nur Eigenes ----------
const sicht = {}; // je Seitentyp, gilt bis zum Neustart
const nurMeine = (k, n) => n > 0 && !!sicht[k];
const wahl = (k, n) => n ? html`<div class="seg wahl" role="group" aria-label="Was gezeigt wird">${[['', 'Alles'], ['1', html`Meine <small>${n}</small>`]].map(([v, t]) => html`<button data-act="sicht" data-k="${k}" data-v="${v}" class="${!!v === !!sicht[k] ? 'on' : ''}" aria-pressed="${!!v === !!sicht[k] ? 'true' : 'false'}">${t}</button>`)}</div>` : '';
// ---------- Genres entdecken ----------
const FAMILY = ['electronic', 'house', 'techno', 'drum and bass', 'trance', 'ambient', 'hip hop', 'r&b', 'soul', 'funk', 'disco', 'jazz', 'blues', 'reggae', 'latin', 'folk', 'country', 'rock', 'indie rock', 'punk', 'metal', 'pop', 'classical', 'experimental'];
const deepMax = {}, dice = { g: '', past: [] }; let oddTurn = 0;
/** Cover, das für ein Genre steht; auf einer Seite kommt jedes nur einmal vor */
const genreArt = (T, g, used) => { const l = T.albums(g, 12).filter(x => x.img && !(broken.get(x.img) > Date.now())), x = l.find(y => !used.has(y.img)) || l[0]; if (x) used.add(x.img); return x?.img || ''; };
function genreTile(T, g, used) { const img = genreArt(T, g, used), n = T.kids(g).length; return html`<a class="gtile ${img ? '' : 'plain'} ${tint(g)}" href="${exp(g)}">${img ? cover(img) : ''}<span><b>${pretty(g)}</b>${n ? html`<small>${n} ${n === 1 ? 'Unterart' : 'Unterarten'}</small>` : ''}</span></a>`; }
/** Zufälliges Genre mit genug Musik zum Reinhören, möglichst keins, das schon in der Mediathek vorkommt */
function roll(T) {
  const mine = new Set(subCounts(L.shelf()).map(x => x[0])), l = T.names.filter(g => T.size(g) > 4 && !mine.has(g) && !dice.past.includes(g) && !FAMILY.includes(g) && (T.of(g).t || ODD[g]));
  dice.g = l[Math.floor(Math.random() * l.length)] || 'zeuhl'; dice.past = [...dice.past, dice.g].slice(-200); return dice.g;
}
function diceBox(T) {
  const g = dice.g || roll(T), x = T.of(g) || {}, way = T.path(g), l = T.albums(g, 12).filter(y => y.img && !(broken.get(y.img) > Date.now())).slice(0, 4);
  return html`<div class="di"><p class="path">${way.map((y, i) => html`${i ? html`<i>›</i>` : ''}<a href="${exp(y)}">${pretty(y)}</a>`)}${x.l ? html`${way.length ? html`<i>·</i>` : ''}<a href="#/genres/${x.l}">${land(x.l)}</a>` : ''}</p><a class="dn" href="${exp(g)}">${pretty(g)}</a><p class="dt">${ODD[g] || x.t}</p><div class="dp"><button class="pill" data-act="genre-play" data-g="${g}">${I.play}Reinhören</button><button class="pill" data-act="dice">${I.shuffle}Nächstes</button></div></div><div class="dc">${l.map(y => shelfCard(y))}</div>`;
}
const oddCard = (T, g, used) => { const img = genreArt(T, g, used); return html`<a class="oddc" href="${exp(g)}">${cover(img, '', pretty(g))}<span><b>${pretty(g)}</b><small>${ODD[g]}</small></span></a>`; };
/** Jeden Tag andere schräge Ecken, auf Knopfdruck die nächsten */
function oddOnes(T, n) { const all = Object.keys(ODD).filter(g => T.of(g)), full = all.filter(g => T.size(g)), l = O.daily(full.length ? full : all, 999, 'schraeg'); return Array.from({ length: n }, (_, i) => l[(oddTurn * n + i) % l.length]); }
const landCounts = T => { const m = new Map(); T.names.forEach(g => { const c = T.of(g).l; if (c) m.set(c, (m.get(c) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1] || cmp(land(a[0]), land(b[0]))); };
const landChips = l => html`<div class="chips subs">${l.map(([c, n]) => html`<a href="#/genres/${c}">${land(c)} <small>${n}</small></a>`)}</div>`;
async function genresView(arg, put) {
  if (!$('#view .gtile') && !$('#view .oddc') && !$('#gq')) put(html`${head('Genres', gear, wide.matches ? '' : 'library')}${spinner}`);
  const T = await X.tree().catch(() => null), used = new Set();
  if (T && arg === 'welt') return put(html`${head('Rund um die Welt', '', 'genres')}<p class="hint slim">Woher ein Genre kommt, laut Wikidata.</p>${landChips(landCounts(T).sort((a, b) => cmp(land(a[0]), land(b[0]))))}`);
  if (T && arg) {
    const l = T.names.filter(g => T.of(g).l === arg).sort((a, b) => T.size(b) - T.size(a) || cmp(a, b)), have = l.filter(g => T.size(g) > 2), rest = l.filter(g => T.size(g) < 3);
    return put(html`${head(land(arg), html`<span class="count">${l.length} Genres</span>`, 'genres')}${have.length ? html`<div class="gtiles">${have.slice(0, deepMax[arg] || 60).map(g => genreTile(T, g, used))}</div>${have.length > (deepMax[arg] || 60) ? html`<button class="pill wide slim" data-act="deep-more" data-g="${arg}">Alle zeigen</button>` : ''}` : ''}${rest.length ? html`<h2>${have.length ? 'Noch seltener' : 'Genres'}</h2><div class="chips subs">${rest.map(g => html`<a href="${exp(g)}">${pretty(g)}</a>`)}</div>` : ''}`);
  }
  const gl = genreList(), mine = nurMeine('genres', gl.length);
  put(html`${head('Genres', gear, wide.matches ? '' : 'library')}${wahl('genres', gl.length)}<label class="searchbox big">${I.search}<input id="gq" type="search" placeholder="${T ? T.names.length.toLocaleString('de-DE') + ' Genres, z. B. Kompa' : 'Genre suchen, z. B. Kompa'}" autocomplete="off" spellcheck="false" aria-label="Genre suchen"></label><div id="gres" class="chips subs nav"></div>
    ${T && !mine ? html`<div class="dice" id="dice">${diceBox(T)}</div>
    <h2 class="rowh">Schräge Ecken<button class="link" data-act="odd-more">Andere zeigen</button></h2><div class="odds">${oddOnes(T, wide.matches ? 9 : 6).map(g => oddCard(T, g, used))}</div>
    <h2>Große Richtungen</h2><p class="hint slim">Antippen und dann immer tiefer in die Unterarten.</p><div class="gtiles">${FAMILY.map(g => genreTile(T, g, used))}</div>
    <h2 class="rowh">Rund um die Welt<a class="link" href="#/genres/welt">Alle Länder</a></h2>${landChips(landCounts(T).slice(0, 24))}` : ''}
    ${mine ? html`${genres.pending ? html`<p class="hint">Genres werden ergänzt, noch ${genres.pending} Künstler.</p>` : ''}<div class="grid gmein">${gl.map(([g, as]) => tile('#/genre/' + encodeURIComponent(g), mosaic(as), g, nAlb(as.length)))}</div>${genreChips()}` : ''}`);
}
async function exploreView(raw, put, fresh) {
  const g = canon(raw), T = await X.tree().catch(() => null), like = await X.similar(g).catch(() => []), rel = (t, l) => l?.length ? html`<h3 class="rel">${t}</h3><div class="chips subs">${l.map(x => html`<a href="${exp(x)}">${pretty(x)}</a>`)}</div>` : '';
  const kids = T?.kids(g) || [], way = T?.path(g) || [], used = new Set();
  await X.explore(g, p => {
    const mine = L.shelf().filter(a => genres.subs(a).includes(g) || canon(genres.of(a)) === g).sort(byArtist), i = p.info, b = p.best, few = b.old.length + b.mid.length + b.late.length < 6, child = kids.length ? kids : i?.child || []; used.clear();
    const near = [...new Set([...(i?.near || []), ...like])].filter(x => x !== g && !child.includes(x) && !way.includes(x)).slice(0, 14), up = (i?.parent || []).filter(x => !way.includes(x) && x !== 'popular');
    put(html`<header class="head"><button class="back" data-act="back">${I.back}<span>Zurück</span></button></header>
      <div class="path"><a href="#/genres">Genres</a>${way.map(x => html`<i>›</i><a href="${exp(x)}">${pretty(x)}</a>`)}</div>
      <div class="gtop"><h1>${pretty(g)}</h1>${i?.land ? html`<a class="count" href="#/genres/${i.land}">${land(i.land)}</a>` : ''}<button class="pill follow" data-act="dice-go">${I.shuffle}Überrasch mich</button></div>${wahl('explore', mine.length)}
      ${nurMeine('explore', mine.length) ? grid(mine, null, '', true) : html`${ODD[g] ? html`<p class="odd1">${ODD[g]}</p>` : ''}
      ${i?.text ? html`<p class="lead">${i.text} ${i.url ? html`<a class="link" href="${i.url}" target="_blank" rel="noopener">Wikipedia</a>` : ''}</p>` : ''}
      ${child.length ? html`<h2>Tiefer rein</h2>${kids.length ? html`<div class="gtiles">${child.slice(0, deepMax[g] || 12).map(x => genreTile(T, x, used))}</div>${child.length > (deepMax[g] || 12) ? html`<button class="pill wide slim" data-act="deep-more" data-g="${g}">Alle ${child.length} Unterarten zeigen</button>` : ''}` : rel('Unterarten', child)}` : ''}
      ${rel('Klingt ähnlich', near)}${rel('Gehört auch zu', up)}
      ${shelf('Bahnbrechende Alben', b.top, 'Nach Stimmen und Hörerzahlen bei MusicBrainz und ListenBrainz.')}${few ? '' : html`${shelf('Klassiker', b.old)}${shelf('90er und 2000er', b.mid)}${shelf('Seit 2010', b.late)}`}
      ${shelf('Neu erschienen', p.fresh)}
      <h2>Reinhören</h2>${p.tracks.length ? html`<div class="pills trio"><button class="pill" data-act="ex-play">${I.play}Alle abspielen</button><button class="pill" data-act="ex-list">${I.list}Als Playlist</button><button class="pill" data-act="ex-more" ${p.busy ? html`disabled` : ''}>${I.shuffle}Andere Titel</button></div><div class="tracks" id="ex">${p.tracks.map(t => trackRow(t, 0, '', { art: true, artist: true, act: 'play-one', hab: true }))}</div>` : p.busy ? '' : html`<p class="hint">${p.until ? PAUSED : p.error || 'Dazu habe ich auf Spotify nichts gefunden.'}</p>`}
      ${p.busy ? html`<p class="hint">Suche Musik …</p>` : ''}
      ${p.artists.length ? html`<h2>Künstler</h2><div class="arows">${p.artists.map(a => { if (a.img && !a.cov) lib.images[a.id] ||= a.img; return artistRow(a); })}</div>` : ''}`}`);
    if (!p.busy && p.until && route[0] === 'explore' && canon(route[1]) === g) later({ until: p.until });
  }, fresh);
}
// ---------- Start und Verlauf ----------
/** Verlaufseintrag als Album; Eigenes und Bekanntes hat Vorrang */
const albUri = id => (E.istEigen(id) ? 'eigen:album:' : 'spotify:album:') + id;
const histAlbum = x => lib.byId.get(x.album.id) || L.peek(x.album.id) || { id: x.album.id, uri: albUri(x.album.id), name: x.album.name, artists: x.artists.slice(0, 1), img: x.img, date: '', year: 0, label: '', type: 'album', total: 0, tracks: null };
const seedCard = (a, sub) => { if (!lib.byId.has(a.id) && !L.peek(a.id)) L.seed([a]); return card(a, sub); };
const since = t => { const m = Math.round((Date.now() - t) / 60000), d = daysAgo(t); return m < 60 ? (m < 2 ? 'gerade eben' : `vor ${m} Min.`) : d < 1 ? `vor ${Math.round(m / 60)} Std.` : d < 2 ? 'gestern' : `vor ${d} Tagen`; };
const midnight = t => new Date(t).setHours(0, 0, 0, 0), daysAgo = t => Math.round((midnight(Date.now()) - midnight(t)) / 864e5);
let today = { day: '', g: '', list: [] }; // Genre des Tages
async function genreOfDay() {
  if (today.day === O.day()) return; const cs = subCounts(L.shelf()).slice(0, 25).map(x => x[0]); if (!cs.length) return;
  for (const g of O.daily(cs, 8, 'genre')) { const m = await X.landmarks(g), l = [...m.top, ...m.old, ...m.mid, ...m.late].filter(x => !L.ownedBy(x.artist, x.title)); if (l.length > 5) { today = { day: O.day(), g, list: l.slice(0, 14) }; homeTick(); return; } }
}
const liveTick = () => { if ((route[0] === 'home' || (route[0] === 'gigs' && route[1] === 'tipps')) && idle()) render(true); };
const homeTick = () => { if (route[0] === 'home' && idle()) render(true); };
/** Kleine Kachel: Cover links, Text rechts */
const quick = (href, art, name, sub, attr = '') => html`<a class="quick" href="${href}" ${attr}>${art}<span><b>${name}</b><small>${sub}</small></span></a>`;
const quickAlbum = (a, sub) => { if (!lib.byId.has(a.id) && !L.peek(a.id)) L.seed([a]); return quick('#/album/' + a.id, cover(a.img, '', a.name), a.name, sub, html`data-album="${a.id}"`); };
const listTiles = () => [...L.plainPlaylists().map(p => tile('#/playlist/' + p.id, cover(p.img), p.name, p.ownerName)), ...S.smarts().map(p => tile('#/smart/' + p.id, mosaic(smartAlbums(p)), S.smartName(p), 'Smarte Crate')), ...L.crates().map(p => tile('#/crate/' + p.id, mosaic(L.crateAlbums(p)), L.crateName(p), 'Crate', p.id))].slice(0, 30);
/** Wo es weitergeht, bei mehreren CDs mit CD */
const weiterAt = w => { const t = w.tracks[w.next]; return w.tracks.some(x => x.d > 1) ? `CD ${t.d}, Titel ${t.n}` : `Titel ${w.next + 1}`; };
const weiterCard = w => {
  const a = histAlbum(w.x); if (!lib.byId.has(a.id) && !L.peek(a.id)) L.seed([a]);
  return html`<div class="card wtr" draggable="true" data-album="${a.id}"><a class="art" href="#/album/${a.id}" draggable="false" aria-label="${a.name}">${cover(a.img)}</a><button class="fab play" data-act="weiter" aria-label="${a.name} ab ${weiterAt(w)} weiterhören">${I.play}</button><button class="fab more" data-act="album-menu" aria-label="Mehr zu ${a.name}">${I.more}</button>
    <span class="tick">${I.check}</span><span class="wb" aria-hidden="true"><i style="width:${Math.round(w.share * 100)}%"></i></span><a class="t" href="#/album/${a.id}" draggable="false">${a.name}</a><div class="s">${artistLinks(a.artists)}</div><div class="s">${w.mixed ? `${w.heard} von ${w.n} gehört` : `Titel ${w.pos} von ${w.n}`}</div></div>`;
};
/** Knopf auf der Albumseite */
const weiterBtn = id => { const w = We.of(id); return w ? html`<button class="pill weiter" data-act="weiter">${I.play}Ab ${weiterAt(w)} weiter</button>` : ''; };
/** Album ab dem nächsten ungehörten Titel, danach folgt der Rest in Album-Reihenfolge */
async function goOn(id) {
  const w = We.of(id); if (!w) return playAlbum(id);
  const ctx = albUri(w.id), t = w.tracks[w.next];
  return w.open === 2 ? P.playByName(ctx, t.name, w.next, { shuffle: false }) : P.play(ctx, { ...(w.open ? { at: w.next } : { uri: t.uri }), shuffle: false });
}
// Bereiche der Startseite in Standardreihenfolge: [Kennung, Name in „Startseite anpassen“, Hinweis dort, Inhalt, was dafür geladen wird]
const pullPlays = () => H.pull().then(ok => { if (ok) homeTick(); }).catch(() => {}), warmLabels = () => labelWarm(homeTick), suggest = () => O.suggestAlbums(homeTick).catch(e => console.warn(e.message));
const whyRow = i => { const r = O.home.rows[i]; return r ? row(html`Weil du ${r.name} hörst`, r.items.map(shelfCard), { more: ['#/artist/' + r.id, 'Zum Künstler'] }) : ''; };
const pullLive = () => G.pullGigs(homeTick).catch(() => {}).then(() => Ge.pullTipps(liveTick)).catch(e => console.warn(e.message));
const HOME = [
  ['weiter', 'Weiterhören', 'Angefangene Alben', () => row('Weiterhören', We.items().map(weiterCard), { cls: 'wtrs' }), pullPlays, () => We.fill(homeTick).catch(e => console.warn(e.message))],
  ['zuletzt', 'Zuletzt gehört', '', () => { const last = H.recentAlbums(wide.matches ? 8 : 6); return html`${last.length ? html`<h2 class="rowh">Zuletzt gehört<a class="link" href="#/history">Verlauf</a></h2><div class="quicks">${last.map(x => quickAlbum(histAlbum(x), `${x.artists[0]?.name || ''} · ${since(x.t)}`))}</div>` : ''}${H.hist.denied ? histAsk : ''}`; }, pullPlays],
  ['funk', 'Dein Radio', 'Gemerkte Sender und neue Folgen von NTS', () => Fu.startReihe(), () => Fu.startLaden(homeTick)],
  ['preis', 'Unter deinem Preis', 'Nur wenn ein Preisalarm anschlägt', () => Ke.alarmHome()],
  ['kritik', 'Von der Kritik besprochen', '', () => row('Von der Kritik besprochen', K.picks().map(pressCard), { more: ['#/press', 'Alle Kritiken'], cls: 'feats' }), () => K.pullPress(homeTick).catch(e => console.warn(e.message))],
  ['neu', 'Neu von deinen Künstlern', '', () => row('Neu von deinen Künstlern', D.fresh(18).map(a => seedCard(a.big ? { ...a, img: a.big } : a, html`${artistLinks(a.artists)}<br>${kindOf(a)} · ${new Date(a.date + (a.date.length === 10 ? 'T12:00' : '')).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}`)), { more: ['#/releases', 'Alle'], cls: 'big' })],
  ['neulabel', 'Neu auf deinen Labels', '', () => row('Neu auf deinen Labels', D.labelNews(16).map(a => seedCard(a, html`${artistLinks(a.artists)}<br><a href="#/label/${encodeURIComponent(a.label)}">${a.label}</a> · ${shortDay(a.date)}`)), { more: ['#/releases/labels', 'Alle'], cls: 'big' }), () => D.checkLabels(homeTick).catch(e => console.warn(e.message))],
  ['best', 'Best of des Jahres', 'Mitte November bis Mitte Januar', () => bestRow('Alle Listen')],
  ['termine', 'Gemerkte Termine', 'Konzerte', () => { const l = Te.marked().slice(0, wide.matches ? 6 : 10); return l.length ? html`<h2 class="rowh">Gemerkte Termine<a class="link" href="#/gigs/merk">Alle</a></h2><div class="gigs wisch" data-shelf="termine">${l.map(g => gigRow(g))}</div>` : ''; }],
  ['gigs', 'Deine Künstler in Berlin', 'Konzerte', () => { const live = jeBand(G.mine()).slice(0, wide.matches ? 6 : 10); return live.length ? html`<h2 class="rowh">Deine Künstler in Berlin<a class="link" href="#/gigs">Alle Konzerte</a></h2><div class="gigs wisch" data-shelf="konzerte">${live.map(([g, ...rest]) => gigRow(g, undefined, rest))}</div>` : ''; }, () => G.pullGigs(homeTick).catch(e => console.warn(e.message))],
  ['live', 'Live in Berlin, passt zu dir', 'Konzerte von Künstlern, die du noch nicht kennst', () => row('Live in Berlin, passt zu dir', Ge.current().slice(0, 16).map(liveCard), { more: ['#/gigs/tipps', 'Alle'], cls: 'big live', extra: html`<button class="chip" data-act="gig-vor">${I.play}Diese Woche in Berlin vorhören</button>` }), pullLive],
  ['weil1', 'Weil du … hörst', 'Vorschläge, erste Reihe', () => whyRow(0), suggest],
  ['labels', 'Kennst du diese Labels?', '', () => row('Kennst du diese Labels?', LT.suggest(10).map(tipTile), { more: ['#/labels', 'Alle Labels'] }), warmLabels],
  ['playlists', 'Deine Playlists', '', () => row('Deine Playlists', listTiles(), { more: ['#/playlists', 'Alle'], cls: 'small' })],
  ['genre', 'Genre des Tages', '', () => { const g = today.list; return g.length ? html`<h2 class="rowh">Genre des Tages: ${pretty(today.g)}<a class="link" href="${exp(today.g)}">Entdecken</a></h2><div class="lead-grid">${g.slice(0, 9).map(shelfCard)}</div>` : ''; }, () => genreOfDay().catch(() => {})],
  ['kuenstler', 'Deine Künstler gerade', '', () => { const top = H.most(30).artists.slice(0, 14); return top.length > 3 ? html`<h2>Deine Künstler gerade</h2><div class="shelf faces" data-shelf="kuenstler">${top.map(([a]) => html`<a class="facet" href="${artistUrl(a)}">${cover(face(a.id), 'round', a.name)}<span>${a.name}</span></a>`)}</div>` : ''; }, pullPlays],
  ['weil2', 'Weil du … hörst', 'Vorschläge, zweite Reihe', () => whyRow(1), suggest],
  ['lange', 'Lange nicht gehört', '', () => { const old = O.forgotten(wide.matches ? 12 : 8); return old.length ? html`<h2>Lange nicht gehört</h2><p class="hint slim">Aus deiner Mediathek, jeden Tag neu gemischt.</p><div class="quicks">${old.map(a => quickAlbum(a, artistNames(a)))}</div>` : ''; }, pullPlays],
  ['weil3', 'Weil du … hörst', 'Vorschläge, dritte Reihe', () => whyRow(2), suggest],
  ['jahre', 'Diese Woche vor Jahren erschienen', '', () => row('Diese Woche vor Jahren erschienen', O.anniversaries(14).map(([a, n]) => card(a, html`${artistLinks(a.artists)}<br>vor ${n} ${n === 1 ? 'Jahr' : 'Jahren'}`, '', true)))],
  ['hinzu', 'Zuletzt hinzugefügt', '', () => row('Zuletzt hinzugefügt', recent(20).map(a => card(a, undefined, '', true)), { more: ['#/recent', 'Alle'], cls: 'small' })],
];
// Ab Werk immer da; alles andere wechselt sich ab, drei Bereiche am Tag. In „Startseite anpassen“ stellt man das um.
const HOMES = HOME.map(x => x[0]), FEST = ['weiter', 'funk', 'preis', 'kritik', 'neu', 'neulabel', 'best', 'termine', 'gigs', 'live'], JE_TAG = 3, homeArt = k => artOf(k, prefs.home, FEST), arten = () => Object.fromEntries(HOMES.map(k => [k, homeArt(k)])), bereich = k => HOME.find(x => x[0] === k);
/** Die drei von heute. Was nachlädt, gilt als gefüllt, sonst würde die Seite beim Laden springen */
const heute = () => heuteDran(O.daily(HOMES, HOMES.length, 'bereiche').filter(k => homeArt(k) === 'w'), k => k === 'best' ? !!Y.season() : bereich(k).length > 4 || !lib.albums.length || !!String(bereich(k)[3]()), JE_TAG);
function homeView() {
  const dran = heute(), l = ordered(HOMES, prefs.home).filter(k => homeArt(k) === 'i' || dran.has(k)).map(bereich), why = l.filter(x => x[0].startsWith('weil')).map(x => x[0]);
  new Set(l.flatMap(x => x.slice(4))).forEach(f => f()); // Ausgeblendetes lädt auch nichts
  return html`${head('Start', wide.matches ? '' : gear)}
    ${l.map(([k, , , show]) => html`${show()}${k === why[0] && O.home.busy ? html`<p class="hint">Stelle Vorschläge zusammen …</p>` : ''}${k === why.at(-1) && O.home.rows.length && !O.home.busy ? html`<button class="pill wide" data-act="home-mix">${I.shuffle}Andere Vorschläge</button>` : ''}`)}
    ${!l.length ? empty('Alles ausgeblendet', 'Unten holst du die Bereiche wieder zurück.') : lib.albums.length || H.hist.list.length ? '' : lib.synced ? empty('Noch nichts da', 'Speichere Alben in Spotify oder spiel etwas ab, dann füllt sich diese Seite.') : spinner}
    <p class="hmore">${dran.size ? 'Morgen stehen hier andere Bereiche. ' : ''}<a class="link" href="#/start">Startseite anpassen</a></p>`;
}
/** Bereiche der Startseite umsortieren, festhalten, wechseln lassen oder ausblenden, je Gerät */
function startView() {
  const l = ordered(HOMES, prefs.home);
  return html`${head('Startseite anpassen', prefs.home ? html`<button class="link" data-act="home-reset">Zurücksetzen</button>` : '', 'home')}<p class="hint slim"><b>Immer</b> steht jeden Tag da. Von allem unter <b>Wechsel</b> siehst du täglich drei andere Bereiche. Am Griff ziehst du sie in deine Reihenfolge. Das gilt nur für dieses Gerät.</p>
    <div class="tracks hset" data-sort="home">${l.map((k, i) => { const [, t, sub] = bereich(k), art = homeArt(k), name = sub.startsWith('Vorschläge') ? `${t} (${sub})` : t; return html`<div class="track ${art === 'a' ? 'aus' : ''}" data-id="${k}" data-i="${i}"><span class="tt"><span>${t}</span>${sub ? html`<small>${sub}</small>` : ''}</span><div class="seg har" role="group" aria-label="${name}">${[['i', 'Immer'], ['w', 'Wechsel'], ['a', 'Aus']].map(([v, n]) => html`<button data-act="home-art" data-v="${v}" class="${art === v ? 'on' : ''}" aria-pressed="${art === v ? 'true' : 'false'}">${n}</button>`)}</div><button class="grip" data-act="home-move" aria-label="${name} verschieben, Platz ${i + 1} von ${l.length}">${I.grip}</button></div>`; })}</div>`;
}
function setHome(order, art, focus) { const h = keep(HOMES, order, art, FEST); if (h) prefs.home = h; else delete prefs.home; savePrefs(); render(true); if (focus) $(`.hset [data-id="${focus}"] .grip`)?.focus({ preventScroll: true }); }
const moveHome = (from, to) => { const l = ordered(HOMES, prefs.home); if (to < 0 || to > l.length || from < 0) return; setHome(moved(l, from, to), arten(), l[from]); $(`.hset [data-id="${l[from]}"]`)?.scrollIntoView({ block: 'nearest' }); };
// ---------- Kritiken ----------
const web = (u, t, cls = '') => /^https:\/\//.test(u || '') ? html`<a class="${cls}" href="${u}" target="_blank" rel="noopener">${t}</a>` : t;
const VERDICT = { mm: () => 'Empfohlen', ra: r => r.b ? 'Empfohlen' : 'Besprochen', bc: () => 'Album des Tages', bf: () => 'Album der Woche' };
/** Wertung eines Magazins, immer auf dessen eigener Skala */
const score = r => html`<span class="score">${r.v ? html`<b>${(r.m === 10 ? r.v.toFixed(1) : String(r.v)).replace('.', ',')}<i>/${r.m}</i></b>` : html`<b class="word">${VERDICT[r.s]?.(r) || 'Besprochen'}</b>`}<small>${K.SRC[r.s] || r.s}</small></span>`;
/** Besprochenes Album als Album der App: eigenes zuerst, sonst das aus Apples Katalog */
function pressAlbum(x) {
  const a = L.ownedBy(x.artist, x.title); if (a) return a; if (!x.id) return null;
  if (!L.peek(x.id)) L.seed([{ id: x.id, rg: x.id.startsWith('rg') ? x.id.slice(2) : '', uri: '', name: x.title, artists: [{ id: '', name: x.artist }], img: x.img || '', big: x.img || '', date: x.rel || '', year: +(x.rel || '').slice(0, 4) || 0, label: '', type: 'album', total: 0, added: '', tracks: null }]);
  return L.peek(x.id);
}
const pressLink = (x, a, cls, inner) => a ? html`<a class="${cls}" href="#/album/${a.id}" draggable="false">${inner}</a>` : html`<button class="${cls}" data-act="find" data-artist="${x.artist}" data-title="${x.title}">${inner}</button>`;
function pressCard(x) {
  const a = pressAlbum(x), r = x.r.find(y => y.x) || x.r[0];
  return html`<article class="feat" ${a ? html`data-album="${a.id}"` : ''}>${pressLink(x, a, 'fart', html`${cover(x.img || a?.img, '', x.title)}${hab(a)}`)}<div class="fb">${pressLink(x, a, 't', x.title)}<div class="s">${artistLinks([{ name: x.artist, id: a?.artists[0]?.id }])} · ${shortDay(K.newest(x))}</div>${pressTags(x, a)}<div class="scores">${x.r.slice(0, 2).map(score)}</div><p>${r.x}</p></div></article>`;
}
const pressTags = (x, a) => { const g = x.g?.length ? x.g : a ? genres.subs(a) : []; return g.length ? html`<div class="gl">${g.slice(0, 3).map(s => html`<a href="${exp(s)}">${pretty(s)}</a>`)}</div>` : ''; };
const pressText = r => html`<div class="crit">${score(r)}<p>${r.x} ${web(r.u, 'Weiterlesen', 'link')}</p></div>`;
const shortDay = d => new Date(d + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
const day = d => new Date(d + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
let pressMax = 40, favMax = 12;
function pressView() {
  K.pullPress(() => { if (route[0] === 'press' && idle()) render(true); }).catch(e => console.warn(e.message));
  const src = prefs.pressSrc || '', by = prefs.pressBy || 'new', pg = prefs.pressG || '', gc = new Map(); K.press.l.forEach(x => (x.g || []).forEach(g => gc.set(g, (gc.get(g) || 0) + 1)));
  const all = K.press.l.filter(x => !pg || x.g?.includes(pg)).filter(x => src === 'more' ? x.r.length > 1 : !src || x.r.some(r => r.s === src));
  const l = by === 'best' ? [...all].sort((a, b) => K.worth(b) - K.worth(a)) : all, seg = (k, o, cur) => html`<div class="seg">${o.map(([v, t]) => html`<button data-act="press-set" data-k="${k}" data-v="${v}" class="${cur === v ? 'on' : ''}">${t}</button>`)}</div>`;
  return html`${head('Kritiken', '', wide.matches ? '' : 'library')}<div class="filters">${seg('pressBy', [['new', 'Neueste'], ['best', 'Beste']], by)}${gc.size ? html`<select data-pref="pressG" aria-label="Genre" class="${pg ? 'set' : ''}"><option value="">Genre</option>${[...gc].filter(x => x[1] > 1 || x[0] === pg).sort((a, b) => b[1] - a[1] || cmp(a[0], b[0])).map(([g, n]) => html`<option value="${g}" ${pg === g ? html`selected` : ''}>${pretty(g)} (${n})</option>`)}</select>` : ''}</div>
    <div class="chips subs nav srcs">${[['', 'Alle Magazine'], ...Object.entries(K.SRC), ['more', 'Mehrfach besprochen']].map(([v, t]) => { const n = !v ? 0 : K.press.l.filter(x => v === 'more' ? x.r.length > 1 : x.r.some(r => r.s === v)).length; return html`<button data-act="press-set" data-k="pressSrc" data-v="${v}" class="${src === v ? 'yes' : ''}" aria-pressed="${src === v ? 'true' : 'false'}">${t}${n ? html` <small>${n}</small>` : ''}</button>`; })}</div>
    ${!src && !pg ? bestRow('Alle Listen') : ''}
    ${l.length ? html`<div class="reviews">${l.slice(0, pressMax).map(x => { const a = pressAlbum(x); return html`<article class="prow" ${a ? html`data-album="${a.id}"` : ''}>${pressLink(x, a, 'fart', html`${cover(x.img || a?.img, '', x.title)}${hab(a)}`)}<div class="fb">${pressLink(x, a, 't', x.title)}<div class="s">${artistLinks([{ name: x.artist, id: a?.artists[0]?.id }])} · besprochen am ${day(K.newest(x))}</div>${pressTags(x, a)}<div class="crits">${x.r.map(pressText)}</div></div></article>`; })}</div>${l.length > pressMax ? html`<button class="pill wide" data-act="press-more">Mehr anzeigen</button>` : ''}` : K.press.l.length ? empty('Nichts dabei', 'Mit dieser Auswahl gibt es gerade keine Kritik.') : spinner}`;
}
// ---------- Bestenlisten zum Jahresende ----------
const pullBest = () => Y.pullBest(() => { if (['press', 'best', 'home'].includes(route[0]) && idle()) render(true); else if ($('#side')) drawSide(); }).catch(e => console.warn(e.message));
const listName = i => { const x = Y.best.lists[i]; return x ? (x.g ? `${x.t}` : x.t) : ''; }, rankOf = r => { const x = Y.best.lists[r.l]; return `${K.SRC[x.s]}: ${r.n ? `Platz ${r.n}${x.g ? ` in ${x.t}` : ''}` : x.t}`; };
const bestCard = i => x => { const a = pressAlbum(x), r = i === undefined ? null : Y.place(x, i), sub = html`${artistLinks([{ name: x.artist, id: a?.artists[0]?.id }])}<br>${r ? (r.n ? `Platz ${r.n}` : genres1(x)) : [...new Set(x.r.map(y => K.SRC[Y.best.lists[y.l].s]))].join(', ')}`; return a ? card({ ...a, img: a.img || x.img }, sub) : html`<button class="card tile cat" data-act="find" data-artist="${x.artist}" data-title="${x.title}"><span class="art">${cover(x.img, '', x.title)}</span><span class="t">${x.title}</span><span class="s">${sub}</span></button>`; };
const genres1 = x => x.g?.[0] ? pretty(x.g[0]) : '';
/** Reihe für Start und Kritiken: worauf sich mehrere Magazine einigen */
const bestRow = more => { pullBest(); if (!Y.open()) return ''; const l = Y.agreed(); return row(`Best of ${Y.best.y}`, (l.length > 5 ? l : Y.best.l).slice(0, 20).map(bestCard()), { more: ['#/best', more], hint: 'Von mehreren Magazinen unter die besten Alben des Jahres gewählt.' }); };
let bestMax = 30;
// Songs des Jahres: einzelne Titel, gesucht wird jeder erst beim Antippen
const songRow = t => Fu.liedZeile(t, t.n ? `Platz ${t.n}` : ''), songAll = new Set();
const songList = (x, i) => html`<h2 class="rowh">${K.SRC[x.s] || x.s}: ${x.t}<span class="count">${x.l.length}</span></h2><div class="pills"><button class="pill" data-act="song-list" data-i="${i}">${I.list}Als Playlist</button></div><p class="hint slim">Antippen spielt den Titel auf Spotify. ${web(x.u, 'Ganze Liste lesen', 'link')}</p><div class="tracks">${x.l.slice(0, songAll.has(x.u) ? 999 : 20).map(songRow)}</div>${x.l.length > 20 && !songAll.has(x.u) ? html`<button class="pill wide" data-act="song-all" data-u="${x.u}">Alle ${x.l.length} zeigen</button>` : ''}`;
function bestView(pick = '') {
  pullBest(); const y = Y.season(), back = 'press'; if (!Y.open()) return html`${head('Bestenlisten', '', back)}${y ? spinner : empty('Gerade keine Saison', 'Die Bestenlisten der Magazine erscheinen hier von November bis 15. Januar.')}`;
  const { lists } = Y.best, tops = Y.topics(), mine = prefs.bestNew, main = lists.map((x, i) => i).filter(i => !lists[i].g), url = v => '#/best' + (v === '' ? '' : '/' + encodeURIComponent(v));
  const chip = (v, t, n) => html`<a href="${url(v)}" class="${pick === String(v) ? 'yes' : ''}">${t}${n ? html` <small>${n}</small>` : ''}</a>`, keep = l => mine ? l.filter(x => !L.ownedBy(x.artist, x.title)) : l;
  const bar = html`<div class="chips subs nav srcs">${chip('', 'Überblick')}${chip('einig', 'Mehrfach genannt', Y.agreed().length)}${Y.best.songs?.length ? chip('songs', 'Songs') : ''}${main.map(i => chip(i, `${K.SRC[lists[i].s]}${lists[i].t === 'Die besten Alben' ? '' : ': ' + lists[i].t}`, lists[i].c))}</div><div class="chips subs nav srcs">${tops.map(([g, is]) => chip(g, g, new Set(is.flatMap(i => Y.albumsOf(i))).size))}</div>`;
  const top = html`${head(`Best of ${y}`, html`<button class="link nobr" data-act="best-new" aria-pressed="${mine ? 'true' : 'false'}">${mine ? 'Alles zeigen' : 'Nur Neues für mich'}</button>`, back)}${bar}`;
  if (pick === 'songs') return html`${top}${(Y.best.songs || []).map((x, i) => songList(x, i))}`;
  if (!pick) return html`${top}${(Y.best.songs || []).length ? html`<h2 class="rowh">Songs des Jahres<a class="link" href="#/best/songs">Alle Listen</a></h2><div class="tracks">${Y.best.songs[0].l.slice(0, 5).map(songRow)}</div>` : ''}${row('Mehrfach genannt', keep(Y.agreed()).slice(0, 24).map(bestCard()), { more: ['#/best/einig', 'Mit Texten'], cls: 'big' })}${main.map(i => row(`${K.SRC[lists[i].s]}: ${lists[i].t}`, keep(Y.albumsOf(i)).slice(0, 24).map(bestCard(i)), { more: [url(i), 'Mit Texten'] }))}${tops.map(([g, is]) => row(g, keep([...new Set(is.flatMap(i => Y.albumsOf(i)))]).slice(0, 24).map(x => bestCard(is.find(i => Y.place(x, i)))(x)), { more: [url(g), 'Mit Texten'] }))}<p class="hint">Zu sehen bis 15. Januar, danach räumt sich diese Seite selbst weg.</p>`;
  const is = pick === 'einig' ? null : tops.find(([g]) => g === pick)?.[1] || (lists[+pick] ? [+pick] : []), l = keep(is ? [...new Set(is.flatMap(i => Y.albumsOf(i)))] : Y.agreed());
  return html`${top}${is?.length ? html`<p class="hint slim">${is.map((i, k) => html`${k ? ' · ' : ''}${web(lists[i].u, `${K.SRC[lists[i].s]}: ganze Liste lesen`, 'link')}`)}</p>` : ''}
    ${l.length ? html`<div class="reviews">${l.slice(0, bestMax).map(x => { const a = pressAlbum(x), r = [...x.r].sort((m, n) => (is?.includes(n.l) || 0) - (is?.includes(m.l) || 0)); return html`<article class="prow" ${a ? html`data-album="${a.id}"` : ''}>${pressLink(x, a, 'fart', html`${cover(x.img || a?.img, '', x.title)}${hab(a)}`)}<div class="fb">${pressLink(x, a, 't', x.title)}<div class="s">${artistLinks([{ name: x.artist, id: a?.artists[0]?.id }])}</div>${pressTags(x, a)}<div class="crits">${r.slice(0, is ? 1 : 3).map(bestText)}</div>${is && r.length > 1 ? html`<p class="also">Auch bei ${r.slice(1).map(rankOf).join(', ')}</p>` : ''}${x.w ? html`<p class="also">${web(x.w, 'Auf Bandcamp anhören', 'link')}</p>` : ''}</div></article>`; })}</div>${l.length > bestMax ? html`<button class="pill wide" data-act="best-more">Mehr anzeigen</button>` : ''}` : empty('Nichts dabei', 'Aus dieser Liste hast du schon alles.')}`;
}
const bestText = r => html`<div class="crit"><span class="score"><b class="${r.n ? '' : 'word'}">${r.n ? html`${r.n}<i>. Platz</i>` : listName(r.l)}</b><small>${K.SRC[Y.best.lists[r.l].s]}${r.n && Y.best.lists[r.l].g ? ` · ${listName(r.l)}` : ''}</small></span><p>${r.x} ${web(Y.best.lists[r.l].u, 'Weiterlesen', 'link')}</p></div>`;
/** Kritiken auf der Albumseite, mehrere nebeneinander */
const pressBlock = a => { const x = K.pressOf(a), b = Y.bestOf(a); return html`${x ? html`<h2>${x.r.length > 1 ? 'Kritiken' : 'Kritik'}</h2><div class="crits">${x.r.map(pressText)}</div>` : ''}${b ? html`<h2>Unter den besten Alben ${Y.best.y}</h2><div class="crits">${b.r.slice(0, 4).map(bestText)}</div>` : ''}`; };
// ---------- Konzerte ----------
const gigWhen = g => { const t = d => new Date(d + 'T12:00'); return g.e > g.d ? 'bis ' + t(g.e).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }) : t(g.d).toLocaleDateString('de-DE', { weekday: 'long' }) + (g.h ? ', ' + g.h + ' Uhr' : ''); };
const cal = d => { const t = new Date(d + 'T12:00'); return html`<span class="cal"><i>${t.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '')}</i><b>${t.getDate()}</b></span>`; };
// Aufgeklappt: Anriss aus der Quelle, sonst wer das überhaupt ist (Wikipedia), dazu der Weg zu Musik und Künstlerseite
const gigOpen = new Map(), gigKey = g => g.d + '|' + g.n, gigWho = g => g.who?.[0]?.name || headliner(g), gigId = n => L.artistId(n) || '~' + n;
/** Alle Auftretenden zum Anhören und Anklicken, own: eigene Künstler nach Name */
const actList = (l, own) => html`<div class="acts">${l.map(x => { const o = own?.get(AP.bare(x)); return html`<span><button class="icon tint" data-act="play-artist" data-name="${x}" aria-label="${x} anhören" title="Anhören">${I.play}</button><a href="${artistUrl({ id: o?.id || L.artistId(x), name: x })}" class="${o ? 'own' : ''}">${x}</a></span>`; })}</div>`;
const gigLinks = g => html`<p class="links">${/^https:/.test(g.u) ? web(g.u, g.s === 'tm' || g.s === 'so36' ? 'Tickets' : 'Infos vom Haus', 'link') : ''}<button class="link" data-act="gig-cal">${I.kal}In den Kalender</button></p>`;
const markBtn = g => { const on = Te.has(g); return html`<button class="icon tint mk ${on ? 'on' : ''}" data-act="gig-mark" aria-pressed="${on ? 'true' : 'false'}" aria-label="${on ? 'Nicht mehr merken' : 'Merken'}" title="${on ? 'Gemerkt' : 'Merken'}">${on ? I.markOn : I.mark}</button>`; };
const gigInfo = g => {
  const n = gigWho(g), b = cachedBio(gigId(n)), st = gigOpen.get(gigKey(g)), text = b?.text || b?.kurz || '';
  if (G.art(g) !== 'k') { const own = new Map((g.who || []).map(x => [AP.bare(x.name), x])); return html`<div class="gi">${g.a.length && g.a.length < 13 ? actList(g.a, own) : g.a.length ? html`<p class="lu">${g.a.map((n, i) => { const o = own.get(AP.bare(n)); return html`${i ? ', ' : ''}<a href="${artistUrl({ id: o?.id || L.artistId(n), name: n })}" class="${o ? 'own' : ''}">${n}</a>`; })}</p>` : html`<p class="hint">Das Line-up steht noch nicht fest.</p>`}${gigLinks(g)}</div>`; }
  return html`<div class="gi">${g.t ? html`<p>${g.t} ${web(g.tu || g.u, 'Digital in Berlin', 'link')}</p>` : ''}${text ? html`<p>${text.length > 320 ? text.slice(0, 320).replace(/\s\S*$/, '') + ' …' : text} ${web(b.links.find(x => x[0] === 'Wikipedia')?.[1], 'Wikipedia', 'link')}</p>` : st === 'busy' ? html`<p class="hint">Ich schaue nach, wer das ist …</p>` : g.t ? '' : html`<p class="hint">Zu ${n} finde ich keinen Text. Hör einfach mal rein.</p>`}${actList([...new Map([n, ...bill(g)].map(x => [AP.bare(x), x])).values()])}${gigLinks(g)}</div>`;
};
/** Genres zum Abend: bei eigenen Künstlern, was die App über sie weiß, sonst aus dem gesammelten Programm */
const GIGART = { k: 'Konzerte', c: 'Club', f: 'Festivals' }, GIGONE = { c: 'Club', f: 'Festival' };
const gigBy = k => G.mine().find(x => gigKey(x) === k) || G.gigs.list.find(x => gigKey(x) === k) || Te.marked().find(x => gigKey(x) === k);
const gigTags = g => { const x = g.who?.[0], own = x?.id ? topTags(x.id, [], x.name) : []; return (own.length ? own : !x || acts({ n: headliner(g) }).includes(AP.bare(x.name)) ? g.g || [] : []).slice(0, 3); };
/** Ankündigung mit einzeln anklickbaren Namen, auch Vorprogramm */
const billed = (s, g, zeile) => pieces(s, g.p, zeile).map(x => x.n ? html`<a href="${artistUrl({ id: L.artistId(x.n), name: x.n })}">${x.t}</a>` : x.t);
/** [[erster Termin, weitere Termine derselben Leute …], …] */
const jeBand = l => [...groupBy(l, g => AP.bare(g.who?.[0]?.name || headliner(g)) + (G.art(g) === 'k' ? '' : g.n)).values()];
const gigRow = (g, here, rest0 = [], tag = false) => {
  const k = gigKey(g), who = g.who || g.a.map(name => ({ id: '', name })), art = G.art(g), fest = art === 'f' && !g.who && here !== true, plain = s => AP.bare((s || '').replace(/\b(tour|live|berlin|20\d\d)\b/gi, '')), names = who.slice(0, 3).map(x => plain(x.name)), rest = art !== 'k' && here !== true && who.length > 3 ? `+${who.length - 3}` : '', more = (fest ? [who.slice(0, 3).map(x => x.name).join(', '), rest] : [who.length && !names.includes(plain(g.n)) ? art === 'k' ? billed(g.n, g) : g.n : '', g.x && billed(g.x, g, true)]).filter(Boolean).map((x, i) => html`${i ? fest ? ' ' : ' · ' : ''}${x}`), tags = here === true ? [] : gigTags(g);
  return html`<div class="gig" data-gig="${k}">${tag ? '' : cal(g.d)}<span class="tt"><span><span class="gn">${fest ? g.n : who.length ? artistLinks(who.slice(0, 3)) : g.c ? g.n : billed(g.n, g)}${who[0]?.w > 1 ? html` <i class="fv" title="${who[0].w === 3 ? 'Favorit' : 'Du folgst'}">${I.starOn}</i>` : ''}${rest && !fest ? html` <i class="mehr">${rest}</i>` : ''}</span>${tags.length ? html` <span class="gg">${tags.map(t => html`<a class="${tonOf(t) && 'ton-' + tonOf(t)}" href="${exp(t)}">${pretty(t)}</a> `)}</span>` : ''}</span>${more.length ? html`<small class="gx">${more}</small>` : ''}<small>${g.weg ? html`<b class="weg">Steht nicht mehr im Programm</b> · ` : ''}${[GIGONE[art], g.p, tag && !(g.e > g.d) ? g.h && g.h + ' Uhr' : gigWhen(g)].filter(Boolean).join(' · ')}</small>${rest0.length ? html`<small class="auch">Auch ${rest0.slice(0, 3).map((x, i) => html`${i ? ', ' : ''}${shortDay(x.d)}`)}${rest0.length > 3 ? ` und ${rest0.length - 3} weitere` : ''}</small>` : ''}</span>${markBtn(g)}${here === true ? '' : html`<button class="icon tint" data-act="gig-info" aria-expanded="${gigOpen.has(k) ? 'true' : 'false'}" aria-label="${art === 'k' ? 'Wer ist das?' : 'Line-up zeigen'}" title="${art === 'k' ? 'Wer ist das?' : 'Line-up zeigen'}">${I.down}</button>`}${/^https:/.test(g.u) ? web(g.u, g.s === 'tm' || g.s === 'so36' ? 'Tickets' : 'Infos', 'link') : ''}${here !== true && gigOpen.has(k) ? gigInfo(g) : ''}</div>`;
};
/** Vorschlag als Kachel: Bild mit Datum und Abspielknopf, darunter wer, wo und warum */
const gigTone = l => l.map(t => html`<a class="${tonOf(t) && 'ton-' + tonOf(t)}" href="${exp(t)}">${pretty(t)}</a> `);
const liveCard = x => {
  const g = x.gig, url = artistUrl({ id: x.aid || L.artistId(x.n), name: x.n }), t = new Date(g.d + 'T12:00'), tags = (g.g?.length ? g.g : x.g || []).slice(0, 2);
  return html`<div class="card lv" data-gig="${gigKey(g)}"><a class="art" href="${url}" draggable="false" aria-label="${x.n}">${cover(x.img, '', x.n)}${cal(g.d)}</a><button class="fab play" data-act="play-artist" data-name="${x.n}" data-ap="${x.ap || ''}" aria-label="${x.n} anhören">${I.play}</button>${markBtn(g)}
    <a class="t" href="${url}" draggable="false">${x.n}</a><div class="s"><button data-act="gig-p" data-p="${g.p}">${g.p}</button> · ${t.toLocaleDateString('de-DE', { weekday: 'short' })}${g.h ? ' ' + g.h : ''}</div>${x.wie ? html`<div class="s">Ähnlich wie <a href="${artistUrl(x.wie)}">${x.wie.name}</a></div>` : ''}${tags.length ? html`<div class="gg">${gigTone(tags)}</div>` : ''}</div>`;
};
function tippsView() {
  pullLive(); const l = Ge.current().sort((a, b) => (a.gig.d + a.gig.h).localeCompare(b.gig.d + b.gig.h));
  return html`${l.length ? html`<p class="hint slim">Künstler, die du noch nicht sammelst, die aber zu deiner Musik passen. Jeden Tag neu, kleine Läden zuerst ausgesucht.</p><div class="grid live">${l.map(liveCard)}</div>` : Ge.tipps.busy || G.gigs.busy ? html`${spinner}<p class="hint">Ich vergleiche das Berliner Programm mit deiner Musik …</p>` : empty('Noch keine Vorschläge', 'Sobald ein paar Alben in deiner Mediathek sind, suche ich hier passende Konzerte aus.')}`;
}
let gigMax = 60, gigG = '', gigK = '';
// Ein Club zeigt immer sein ganzes Programm, eigene Künstler tragen darin den Stern
function showClub(p) { prefs.gigP = p; if (p) prefs.gigPs = [p, ...(prefs.gigPs || []).filter(x => x !== p)].slice(0, 4); gigMax = 60; savePrefs(); if (route[1] === 'all') render(); else location.hash = '#/gigs/all'; setTimeout(() => $('.srcs .yes')?.scrollIntoView({ inline: 'center', block: 'nearest' }), 150); }
let gigZ = '', gigAuf = false; // Zeitraum: '' alles, h heute, we Wochenende, wo sieben Tage; gigAuf: Filter am iPhone aufgeklappt
const ZEIT = [['', 'Alle'], ['h', 'Heute'], ['we', 'Wochenende'], ['wo', '7 Tage']];
const tagName = d => { const n = Math.round((new Date(d + 'T12:00') - new Date(new Date().toLocaleDateString('sv') + 'T12:00')) / 864e5), t = new Date(d + 'T12:00'); return `${n === 0 ? 'Heute, ' : n === 1 ? 'Morgen, ' : ''}${t.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', ...(t.getFullYear() !== new Date().getFullYear() && n > 45 && { year: 'numeric' }) })}`; };
/** Was die Konzertseite gerade zeigt, auch für „Vorhören“ */
let gigL = [];
function gigsView(tab) {
  if (tab === 'vor') return Vo.view();
  const tick = () => { if (route[0] === 'gigs' && idle()) render(true); }; G.pullGigs(tick).catch(e => console.warn(e.message));
  const all = tab === 'all', kept = Te.marked(), own = tab === 'merk', tip = tab === 'tipps', base = (own ? kept : all ? G.upcoming() : G.mine()).filter(g => own || inRange(g, gigZ)), arts = ['k', 'c', 'f'].filter(k => base.some(g => G.art(g) === k)), art = arts.length > 1 && arts.includes(gigK) ? gigK : '', places = G.places(art), at = all && places.some(x => x[0] === prefs.gigP) ? prefs.gigP : '', near = [...new Set([...(prefs.gigPs || []).filter(p => places.some(x => x[0] === p)), ...[...places].sort((a, b) => b[1] - a[1]).map(x => x[0])])].slice(0, 8).map(p => places.find(x => x[0] === p)), l0 = base.filter(g => (!at || g.p === at) && (!art || G.art(g) === art)), kinds = countGrob(l0.map(g => grobOfTags(gigTags(g)))), kind = kinds.some(x => x[0] === gigG) ? gigG : '', l = kind ? l0.filter(g => grobOfTags(gigTags(g)).has(kind)) : l0; gigL = l;
  const jetzt = new Date().toLocaleDateString('sv'), part = l.slice(0, gigMax), an = [art, at, kind].filter(Boolean).length, klein = !wide.matches && !own, zu = klein && !gigAuf;
  const top = html`${head('Konzerte in Berlin', html`<a class="link" href="#/agencies">Agenturen</a>`, wide.matches ? '' : 'library')}<div class="filters"><div class="seg gtab"><a href="#/gigs" class="${all || own || tip ? '' : 'on'}">Deine Künstler</a><a href="#/gigs/tipps" class="${tip ? 'on' : ''}">Für dich</a><a href="#/gigs/all" class="${all ? 'on' : ''}">Ganz Berlin</a><a href="#/gigs/merk" class="${own ? 'on' : ''}">Gemerkt${kept.length ? html` <small>${kept.length}</small>` : ''}</a></div>${tip || own ? '' : html`<div class="seg gzeit" role="group" aria-label="Zeitraum">${ZEIT.map(([v, t]) => html`<button data-act="gig-z" data-v="${v}" class="${gigZ === v ? 'on' : ''}" aria-pressed="${gigZ === v ? 'true' : 'false'}">${t}</button>`)}</div>`}</div>`;
  if (tip) return html`${top}${tippsView()}`;
  const wer = !own && arts.length > 1 ? html`<div class="seg gart" role="group" aria-label="Art"><button data-act="gig-k" data-k="" aria-pressed="${art ? 'false' : 'true'}" class="${art ? '' : 'on'}">Alles</button>${arts.map(k => html`<button data-act="gig-k" data-k="${k}" aria-pressed="${art === k ? 'true' : 'false'}" class="${art === k ? 'on' : ''}">${GIGART[k]}</button>`)}</div>` : '';
  const wo = !own && (places.length || kinds.length > 1) ? html`<div class="chips subs nav srcs">${kinds.length > 1 ? html`<select data-pref="gigG" aria-label="Nach Genre filtern" class="${kind ? 'set' : ''}"><option value="">Genre</option>${kinds.map(([k, n]) => html`<option value="${k}" ${k === kind ? html`selected` : ''}>${k} (${n})</option>`)}</select>` : ''}${places.length > 8 ? html`<select data-pref="gigP" aria-label="Ort wählen" class="${at ? 'set' : ''}"><option value="">Ort</option>${places.map(([p, n]) => html`<option value="${p}" ${at === p ? html`selected` : ''}>${p} (${n})</option>`)}</select>` : ''}<button data-act="gig-p" data-p="" class="${all && !at ? 'yes' : ''}">Alle Orte</button>${near.map(([p, n]) => html`<button data-act="gig-p" data-p="${p}" class="${at === p ? 'yes' : ''}">${p} <small>${n}</small></button>`)}</div>` : '';
  const vor = l.some(g => !g.f) ? html`<button class="chip" data-act="gig-vor">${I.play}Vorhören</button>` : '', werk = html`<div class="row gwerk">${klein ? html`<button class="chip ${an ? 'on' : ''}" data-act="gig-auf" aria-expanded="${gigAuf ? 'true' : 'false'}">${I.filt}Filter${an ? html`<b>${an}</b>` : ''}</button>` : ''}${vor}<span class="count">${l.length.toLocaleString('de-DE')} ${l.length === 1 ? 'Termin' : 'Termine'}</span></div>`;
  const tage = all || (gigZ && !own), monat = m => new Date(m + '-15').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  return html`${top}${zu ? '' : wer ? html`<div class="filters">${wer}</div>` : ''}${zu ? '' : wo}${werk}
    ${G.gigs.error ? html`<p class="hint">${G.gigs.error}</p>` : ''}${kind && all ? html`<p class="hint">Abende, zu denen ich kein Genre kenne, fehlen in dieser Auswahl.</p>` : ''}
    ${tage ? [...groupBy(part, g => g.d < jetzt ? jetzt : g.d)].map(([d, x]) => html`<h2 class="tagh">${tagName(d)}</h2><div class="gigs">${x.map(g => gigRow(g, undefined, [], true))}</div>`) : [...groupBy(part, g => g.d.slice(0, 7))].map(([m, x]) => html`<h2>${monat(m)}</h2><div class="gigs">${x.map(g => gigRow(g))}</div>`)}${l.length > gigMax ? html`<button class="pill wide" data-act="gig-more">Mehr anzeigen</button>` : ''}
    ${l.length ? '' : G.gigs.busy ? spinner : own ? empty('Noch nichts gemerkt', 'Tippe bei einem Termin auf das Lesezeichen. Er steht dann hier und auf der Startseite, auf allen deinen Geräten.') : gigZ ? empty('In dieser Zeit nichts', all ? 'Mit dieser Auswahl steht kein Termin im Programm.' : 'Von deinen Künstlern spielt da niemand in Berlin.', html`<button class="primary" data-act="gig-z" data-v="">Alle Termine</button>`) : empty('Gerade kein Termin', all ? 'Ich habe keine kommenden Konzerte gefunden.' : `Von Künstlern, denen du folgst oder die in deiner Mediathek sind, kenne ich gerade keinen Termin${at ? ' an diesem Ort' : ' in Berlin'}.`)}
    <p class="hint">Gesammelt aus den Programmen der Clubs, von ${web('https://www.digitalinberlin.de/', 'Digital in Berlin', 'link')} und MusicBrainz, die freie Szene aus dem ${web('https://radar.squat.net/en/events/city/Berlin', 'Radar', 'link')}, jeden Tag frisch. Verglichen wird nur auf diesem Gerät, niemand erfährt, wen du hörst. Noch mehr Überblick: ${web('https://www.tip-berlin.de/event/musik+konzert/', 'tip Berlin', 'link')} und für Clubs ${web('https://de.ra.co/events/de/berlin', 'Resident Advisor', 'link')}. ${G.hasKey() ? html`<button class="link" data-act="tm-off">Ticketmaster trennen</button>` : html`<button class="link" data-act="tm-connect">Ticketmaster dazunehmen</button>`}</p>`;
}
async function ticketDialog() {
  dlg.innerHTML = html`<form method="dialog"><h3>Ticketmaster verbinden</h3><p>Leg auf <a class="link" href="https://developer-account.ticketmaster.com/user/register" target="_blank" rel="noopener">developer.ticketmaster.com</a> ein kostenloses Konto an. Unter „My Apps“ steht dann ein „Consumer Key“, den du hier einfügst. Er bleibt auf diesem Gerät.</p><input name="v" type="password" required autocomplete="off" aria-label="Ticketmaster-Schlüssel" placeholder="Consumer Key"><div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button class="ok" value="ok">Verbinden</button></div></form>`;
  dlg.returnValue = ''; dlg.showModal(); await new Promise(r => dlg.addEventListener('close', r, { once: true }));
  const v = $('input', dlg)?.value.trim(), ok = dlg.returnValue === 'ok'; dlg.innerHTML = ''; if (!ok || !v) return;
  await G.connect(v); toast('Verbunden. Ich hole die Termine …'); G.pullGigs(() => { if (['gigs', 'home'].includes(route[0]) && idle()) render(true); }, true).catch(e => toast(e.message)); render(true);
}
const histAsk = html`<p class="hint">Was du auf anderen Geräten hörst, zeigt Spotify erst nach einer kurzen Bestätigung. <button class="link" data-act="hist-allow">Erlauben</button></p>`;
let histMax = 300;
function historyView(tab) {
  H.pull().then(ok => { if (ok && route[0] === 'history' && idle()) render(true); }).catch(() => {});
  const l = H.hist.list, tabs = [['', 'Titel'], ['albums', 'Alben'], ['top', 'Meistgehört']], k = tab || '';
  const dayName = t => { const d = daysAgo(t); return d < 1 ? 'Heute' : d < 2 ? 'Gestern' : new Date(t).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }); };
  const asTrack = x => ({ uri: x.uri, name: x.name, ms: x.ms, artists: x.artists.map(a => a.name).join(', '), aid: x.artists[0]?.id, album: x.album?.id ? { ...histAlbum(x), tracks: null, img: x.img } : null });
  const top = k === 'top' ? H.most(30) : null;
  return html`${head('Verlauf', l.length ? html`<button class="link" data-act="hist-clear">Leeren</button>` : '', wide.matches ? '' : 'library')}
    <div class="filters"><div class="seg">${tabs.map(([v, t]) => html`<a href="#/history${v ? '/' + v : ''}" class="${k === v ? 'on' : ''}">${t}</a>`)}</div></div>${H.hist.denied ? histAsk : ''}
    ${!l.length ? empty('Noch kein Verlauf', 'Sobald du etwas hörst, steht es hier.')
      : k === 'albums' ? html`<div class="grid">${H.recentAlbums(120).map(x => seedCard(histAlbum(x), html`${artistLinks(x.artists.slice(0, 1))}<br>${since(x.t)}`))}</div>`
      : k === 'top' ? html`<p class="hint">Die letzten 30 Tage.</p>${top.artists.length ? html`<h2>Künstler</h2><div class="arows">${top.artists.slice(0, 12).map(([a]) => artistRow(a))}</div>` : ''}<h2>Alben</h2><div class="grid">${top.albums.slice(0, 30).map(([x, n]) => seedCard(histAlbum(x), html`${artistLinks(x.artists.slice(0, 1))}<br>${nTit(n)} gehört`))}</div>`
      : [...groupBy(l.slice(0, histMax), x => dayName(x.t))].map(([d, v]) => html`<h2 class="group">${d}</h2><div class="tracks">${v.map(x => trackRow(asTrack(x), 0, '', { art: true, artist: true, act: 'play-one' }))}</div>`)}${!k && l.length > histMax ? html`<button class="pill wide" data-act="hist-more">Ältere zeigen</button>` : ''}`;
}
// ---------- Radio ----------
const radios = new Map(), radioKey = () => route.slice(1, 5).join('/');
let radioGo = false;
function startRadio(artist, aid, title, uri) { P.prime(); radioGo = true; const h = '#/radio/' + [artist, aid, title, uri].map(x => encodeURIComponent(x || '')).join('/'); if (location.hash === h) render(); else location.hash = h; }
async function radioView(put) {
  const [, artist, aid, title, uri] = route, k = radioKey(), h = head(title || artist, '', 'zurück'), go = radioGo; radioGo = false;
  const sub = html`<p class="lead sub">${title ? html`Radio zu diesem Titel von <a class="link" href="${artistUrl({ id: aid, name: artist })}">${artist}</a>` : 'Künstler-Radio'}</p>`;
  let list = radios.get(k); const mine = n => { const i = L.artistId(n); return !!(i && (L.inLibrary(i) || favA.has(i))); };
  if (!list) { put(html`${h}${sub}${spinner}`); list = await radio({ artist, aid, title, mine, n: IS_IOS ? 60 : 40 }); radios.set(k, list); if (radioKey() !== k || route[0] !== 'radio') return; }
  const seed = uri && !list.some(t => t.uri === uri) ? [TR.get(uri) || { uri, name: title, artists: artist, ms: 0 }] : [];
  put(html`${h}${sub}<div class="pills trio"><button class="pill" data-act="ex-play">${I.play}Alle abspielen</button><button class="pill" data-act="ex-list">${I.list}Als Playlist</button><button class="pill" data-act="radio-more">${I.shuffle}Neu mischen</button></div>
    <div class="tracks" id="ex">${[...seed, ...list].map(t => trackRow(t, 0, '', { art: true, artist: true, act: 'play-one', hab: true }))}</div><p class="hint">Zusammengestellt aus dem, was andere zusammen hören (ListenBrainz), und dem, was du sammelst. Geht es zu Ende, kommen von selbst neue Titel dazu${IS_IOS ? ', solange du die App ab und zu öffnest' : ''}.${/^spotify:track:/.test(uri || '') ? html` Spotifys eigenes Song-Radio dürfen andere Apps nicht abrufen: <a class="link" href="${uri}">Titel in Spotify öffnen</a>, dort ••• und Song-Radio. Läuft es, steuerst du es hier weiter.` : ''}</p>`);
  // Läuft der Titel schon, spielt er ungestört zu Ende; das Radio startet sonst sofort
  radioOf = { k, l: [...seed, ...list], seed: { artist, aid, title }, mine };
  if (go) guard(async () => { if (!(player.playing && isNow(seed[0]))) return radioPlay(); await Q.enqueue(list.slice(0, 40).map(t => ({ ...t, funkt: 1 }))); Da.beginne(k, list.slice(0, 40), radioOf.seed, mine); toast('Radio kommt nach diesem Titel'); });
}
let radioOf = null; // das Radio, das gerade zu sehen ist
/** Ab diesem Titel, und danach ohne Ende */
async function radioPlay(uri) { const r = radioOf, i = Math.max(0, r.l.findIndex(t => t.uri === uri)), l = r.l.slice(i); await P.playList(l.map(t => t.uri), { radio: 1 }); Da.beginne(r.k, l, r.seed, r.mine); }
Da.onNachschub((k, l) => { radios.get(k)?.push(...l); if (route[0] === 'radio' && radioKey() === k && idle()) render(true); });
// ---------- Label-Logo ----------
function logoMenu(name, x, y) {
  openMenu(x, y, [{ t: 'Eigenes Logo wählen …', do: () => { const f = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' }); f.onchange = () => guard(async () => { await B.setLogo(name, f.files[0]); render(true); }); f.click(); } },
    B.hasOwnLogo(name) && { t: 'Eigenes Logo entfernen', red: true, do: async () => { await B.setLogo(name); render(true); } }, !W.connected() && { t: 'Logos über Discogs laden …', do: async () => { await discogsDialog(); render(true); } }]);
}
// ---------- Sammlung: Discogs und Dateien ----------
// Alles, was im Regal steht, in EINER Liste: egal ob in der Mediathek, nur auf Spotify gefunden oder gar nicht dort.
let regalQ = ''; const REGAL = {
  artist: ['Künstler', byArtist], at: ['Neu im Regal', (a, b) => cmp(b.at, a.at)], new: ['Jahr, neueste zuerst', (a, b) => (b.year || 0) - (a.year || 0) || byArtist(a, b)],
  old: ['Jahr, älteste zuerst', (a, b) => (a.year || 9999) - (b.year || 9999) || byArtist(a, b)], title: ['Titel', (a, b) => cmp(a.name, b.name)], label: ['Label', (a, b) => cmp(a.vl || 'zzz', b.vl || 'zzz') || byArtist(a, b)],
};
/** Platte ohne Album in der App: Antippen sucht sie auf Spotify */
const nurKarte = a => html`<button class="card tile cat" data-act="find" data-artist="${a.artists[0].name}" data-title="${a.name}"><span class="art">${cover(a.img, '', a.name)}</span><span class="t">${a.name}</span><span class="s">${regalZeile(a)}</span></button>`;
const regalZeile = a => html`${a.nur ? a.artists[0].name : artistLinks(a.artists)}<br>${[a.year || '', a.vl].filter(Boolean).join(' · ')}`;
/** Discogs nennt Stile und Genres; die groben („Funk / Soul“) zählen nur, wenn kein Stil passt */
const regalGrob = g => { const l = (g || []).map(x => x === 'Folk, World, & Country' ? 'folk' : x.toLowerCase()), fein = grobOfTags(l.filter(x => !/[/,]/.test(x))); return fein.size ? fein : grobOfTags(l); };
function regal(k) {
  const m = new Map(), list = k === 'file' ? W.dateien().map(f => ({ artist: f.artist, title: f.album, img: '', year: f.year || 0, label: '', at: f.at || '', id: f.id })) : W.own.discogs.filter(d => d.kinds.includes(k));
  list.forEach((d, i) => {
    const a = d.id && lib.byId.get(d.id) || W.inLibrary(d.artist, d.title), h = !a && d.hit, id = a?.id || h?.id || `nur|${norm(d.artist)}|${norm(d.title)}`; if (m.has(id)) return; // zweite Pressung derselben Platte
    const g = a ? grobOf(a) : new Set(); m.set(id, { ...(a || (h ? { ...h, name: d.title, img: h.img || d.img } : { nur: 1, id, uri: '', name: d.title, artists: [{ id: '', name: d.artist }], img: d.img, date: '' })), year: a?.year || d.year || 0, vl: a?.label || d.label || '', at: d.at || String(9e6 - i), g: g.size ? g : regalGrob(d.g) });
  });
  L.shelf().forEach(a => { if (W.own.marks[a.id]?.[k] && !m.has(a.id)) m.set(a.id, { ...a, vl: a.label || '', at: a.added || '', g: grobOf(a) }); });
  return [...m.values()];
}
/** Auswahl nach Suchfeld und Filtern. vNeu: was aus einem großen Ordner noch nicht in der Mediathek steht (Ab.sorte) */
const regalNeu = () => prefs.shelf === 'file' && E.eigen.alben.some(a => a.still);
function regalWahl(k = prefs.shelf) {
  const w = norm(regalQ).split(/\s+/).filter(Boolean);
  return regal(k).filter(a => (!prefs.vG || a.g.has(prefs.vG)) && (!prefs.vDec || decade(a) === +prefs.vDec) && (!prefs.vHab || (prefs.vHab === 'nur') === !!a.nur) && (!prefs.vNeu || !regalNeu() || (prefs.vNeu === 'neu' ? ['ganz', 'einzeln'].includes(Ab.sorte(a)) : Ab.sorte(a) === prefs.vNeu)) && (!w.length || (t => w.every(x => t.includes(x)))(norm(`${a.name} ${a.artists.map(x => x.name).join(' ')} ${a.vl} ${a.year || ''}`)))).sort((REGAL[prefs.vSort] || REGAL.artist)[1]);
}
const regalListe = l => !l.length ? empty('Keine Treffer', 'Mit dieser Auswahl ist nichts dabei.', html`<button class="primary" data-act="regal-reset">Alles zeigen</button>`) : ['new', 'old'].includes(prefs.vSort) && !regalQ
  ? html`${[...groupBy(l, decade)].map(([d, v]) => html`<h2 class="group">${decName(d)}</h2>${grid(v, regalZeile)}`)}` : grid(l, regalZeile);
function shelfView() {
  const { own } = W, tabs = [['vinyl', 'Vinyl'], ['cd', 'CD'], ['tape', 'Kassette'], ['file', 'Dateien']], k = prefs.shelf, alle = regal(k), l = regalWahl(k), can = k === 'file' ? [] : W.addable(k), stumm = alle.filter(a => a.nur).length;
  const gs = countGrob(alle.map(a => a.g)), decs = [...new Set(alle.map(decade))].sort((a, b) => b - a), wort = { vinyl: ['Platte', 'Platten'], cd: ['CD', 'CDs'], tape: ['Kassette', 'Kassetten'], file: ['Album', 'Alben'] }[k];
  const src = k === 'file' ? Ab.quellen()
    : W.connected() ? html`<p class="hint slim">${own.busy || `Discogs: ${own.user}, ${own.discogs.length} Einträge.`} <button class="link" data-act="dg-sync">Aktualisieren</button> <button class="link" data-act="dg-off">Trennen</button></p>` : html`<p class="lead">Verbinde Discogs, dann stehen deine Platten hier. Die App sucht sie automatisch auf Spotify, und du kannst alle gefundenen mit einem Klick in deine Mediathek holen.</p><div class="ibar"><button class="primary" data-act="dg-connect">Discogs verbinden</button></div><p class="hint">Passende Alben bekommen überall ein Vinyl-Etikett. Du kannst Alben auch ohne Discogs markieren.</p>`;
  return html`${head('Sammlung', '', wide.matches ? '' : 'library')}<div class="filters"><div class="seg">${tabs.map(([v, t]) => html`<button data-act="shelf" data-v="${v}" class="${k === v ? 'on' : ''}">${t}</button>`)}</div><a class="chipb" href="#/scan">${I.scan}Platten scannen</a></div>
    ${alle.length ? html`<label class="searchbox big">${I.search}<input id="regal-q" type="search" value="${regalQ}" placeholder="In deinen ${wort[1]} suchen" autocomplete="off" spellcheck="false" aria-label="Sammlung durchsuchen"></label>
    <div class="filters">${select('vSort', 'Sortieren', Object.entries(REGAL).filter(([x]) => k !== 'file' || x !== 'label').map(([v, x]) => [v, x[0]]))}${gs.length ? select('vG', 'Genre', [['', 'Alle Genres'], ...gs.map(([g, c]) => [g, `${g} (${c})`])]) : ''}${decs.length > 1 ? select('vDec', 'Jahrzehnt', [['', 'Alle Jahre'], ...decs.map(d => [d, decName(d)])]) : ''}${stumm && stumm < alle.length ? select('vHab', 'Auf Spotify', [['', 'Alles im Regal'], ['da', 'Zum Anhören'], ['nur', 'Nicht auf Spotify gefunden']]) : ''}${regalNeu() ? select('vNeu', 'Mediathek', [['', 'Alle Dateien'], ['neu', 'Nicht in Mediathek'], ['ganz', 'Davon Alben'], ['einzeln', 'Davon einzelne Titel'], ['dop', 'Schon über Spotify da'], ['in', 'In Mediathek']]) : ''}<span class="count" id="regal-n">${l.length} ${wort[l.length === 1 ? 0 : 1]}</span>${k === 'file' ? html`<button class="link" data-act="select">${sel ? 'Fertig' : 'Auswählen'}</button>` : ''}</div>
    ${k === 'file' ? Ab.frageNeu() : ''}<div class="pills"><button class="pill" data-act="regal-mix">${I.shuffle}Zufällig hören</button><button class="pill" data-act="regal-zieh">${I.disc}${k === 'vinyl' ? 'Platte ziehen' : 'Zufallsalbum'}</button></div>` : ''}
    ${alle.length && k !== 'file' ? '' : src}
    ${can.length ? html`<p class="notice"><span>${can.length === 1 ? 'Eine davon ist' : `${can.length} davon sind`} auf Spotify, aber noch nicht in deiner Mediathek.</span><button class="link" data-act="dg-save" ${own.busy ? html`disabled` : ''}>${can.length === 1 ? 'Hinzufügen' : `Alle ${can.length} hinzufügen`}</button></p>` : ''}
    <div id="regal">${alle.length ? regalListe(l) : ''}</div>${alle.length && k !== 'file' ? src : ''}`;
}
// ---------- Wunschliste: liegt bei Discogs, also überall gleich ----------
const wPreis = new Map(); let wLauf = null; // Pressung → { t, price, cur, n }, nur im Arbeitsspeicher
const wAlt = w => (wPreis.get(w.id)?.t || 0) < Date.now() - 36e5;
/** Die ersten 40 abfragen, drei auf einmal: Discogs erlaubt 60 Anfragen pro Minute */
const wPreise = () => wLauf ||= (async () => { const l = W.own.wants.slice(0, 40).filter(wAlt); let i = 0, bad = 0; await Promise.all([0, 1, 2].map(async () => { while (i < l.length && bad < 3 && route[0] === 'wish') { const w = l[i++]; try { wPreis.set(w.id, { t: Date.now(), ...await W.pressPrice(w.id) }); const e = $(`[data-wp="${w.id}"]`); if (e) e.innerHTML = String(wPreisText(w)); } catch { bad++; } await sleep(300); } })); })().finally(() => { wLauf = null; });
const wPreisText = w => { const p = wPreis.get(w.id); return !p ? '' : p.price === null ? html`<small>kein Angebot</small>` : html`<b>ab ${money(p.price, p.cur)}</b><small>${num(p.n)} ${p.n === 1 ? 'Angebot' : 'Angebote'}</small>`; };
function wishView() {
  const l = W.own.wants, top = head('Wunschliste', l.length ? html`<span class="count">${l.length} ${l.length === 1 ? 'Platte' : 'Platten'}</span>` : '', wide.matches ? '' : 'library');
  if (!W.connected()) return html`${top}<p class="lead">Deine Wunschliste liegt bei Discogs. Verbinde deinen Zugang, dann legst du Platten von jedem Album aus direkt darauf.</p><div class="ibar"><button class="primary" data-act="dg-connect">Discogs verbinden</button></div>`;
  if (!l.length) return html`${top}${W.own.busy ? spinner : empty('Noch nichts gewünscht', 'Öffne bei einem Album das Menü ••• und wähle „Auf die Vinyl-Wunschliste“.')}`;
  setTimeout(() => wPreise().catch(() => {}), 300);
  return html`${top}<div class="irows wl">${l.map(w => { const a = W.inLibrary(w.artist, w.title) || w.hit, zu = x => a ? html`<a href="#/album/${a.id}">${x}</a>` : html`<button data-act="find" data-artist="${w.artist}" data-title="${w.title}">${x}</button>`; return html`<div class="irow">${zu(cover(w.img || a?.img, '', w.title))}<span class="tt">${zu(html`<span>${w.title}</span>`)}<small>${[w.artist, w.year || '', w.label].filter(Boolean).join(' · ')}</small></span><a class="vp" data-wp="${w.id}" href="https://www.discogs.com/sell/release/${w.id}" target="_blank" rel="noopener">${wPreisText(w)}</a><a class="chipb" href="${hhv(w.artist, w.title)}" target="_blank" rel="noopener">HHV</a><button class="icon" data-act="wish-weg" data-id="${w.id}" aria-label="${w.title} von der Wunschliste nehmen" title="Von der Wunschliste nehmen">${I.close}</button></div>`; })}</div><p class="hint slim">Preise: günstigstes Angebot bei Discogs für diese Pressung, ohne Versand. „HHV“ öffnet dort die Suche im Browser, wo du angemeldet bist.${W.own.busy ? ` ${W.own.busy}` : ''} <button class="link" data-act="dg-sync">Aktualisieren</button></p>`;
}
async function toggleWish(a) {
  if (!W.connected() && !await discogsDialog()) return; const ids = W.wishIds(a);
  if (ids.length) { await W.unwish(ids); toast('Von der Wunschliste genommen'); }
  else { toast('Suche die Platte bei Discogs …'); toast(await W.wish(a) ? 'Auf deiner Discogs-Wunschliste' : 'Bei Discogs gibt es davon keine Vinyl-Ausgabe'); }
  const b = $('#vin'); if (b && route[0] === 'album') morph(b, buyBlock(a)); else render(true);
}
/** Beim Tippen nur die Liste tauschen, das Suchfeld bleibt, wie es ist */
let regalT; document.addEventListener('input', e => { if (e.target.id !== 'regal-q') return; regalQ = e.target.value; clearTimeout(regalT); regalT = setTimeout(() => { const b = $('#regal'); if (!b) return; const l = regalWahl(); b.innerHTML = String(regalListe(l)); $('#regal-n').textContent = String(l.length); paint(); fillRests(seq); }, 140); });
/** Quer durch die Auswahl: ein paar Titel aus jeder von bis zu zwölf Platten */
async function regalMix() {
  const l = mixed(regalWahl().filter(a => !a.nur)), out = []; let frag = 0; if (!l.length) throw new Error('In dieser Auswahl ist nichts, das es auf Spotify gibt.');
  for (const a of l) {
    if (out.length > 59) break; let t = (a.tracks || []).map(x => x.uri).filter(Boolean);
    if (!t.length) { if (frag++ > 5) continue; t = (await L.albumTracks(a.id).catch(() => [])).map(x => x.uri).filter(Boolean); } out.push(...mixed(t).slice(0, 5));
  }
  if (!out.length) return playAlbum(l[0].id); return P.playList(mixed(out));
}
async function discogsDialog() {
  dlg.innerHTML = html`<form method="dialog"><h3>Discogs verbinden</h3><ol class="steps"><li>Öffne <a class="link" href="https://www.discogs.com/settings/developers" target="_blank" rel="noopener">discogs.com/settings/developers</a> und melde dich dort an.</li><li>Klick auf „Generate new token“.</li><li>Kopiere den Schlüssel und füge ihn hier ein.</li></ol><p>Er bleibt auf diesem Gerät.</p><input name="v" type="password" required autocomplete="off" aria-label="Discogs-Schlüssel" placeholder="Schlüssel"><div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button class="ok" value="ok">Verbinden</button></div></form>`;
  dlg.returnValue = ''; dlg.showModal();
  await new Promise(r => dlg.addEventListener('close', r, { once: true }));
  const v = $('input', dlg)?.value.trim(), ok = dlg.returnValue === 'ok'; dlg.innerHTML = '';
  if (!ok || !v) return false;
  await W.connectDiscogs(v); toast(`Verbunden als ${W.own.user}. Deine Platten werden geladen.`); guard(() => W.syncDiscogs(ownTick, true)); return true;
}
// ---------- Doppelte Alben ----------
const drops = new Map(); // Album → entfernen? Vorschlag: alles außer der ersten Ausgabe
const dropIds = () => L.doubles().flatMap(g => { const off = g.filter((a, i) => drops.get(a.id) ?? i > 0); return off.length < g.length ? off : off.slice(1); }).map(a => a.id);
const dropLabel = () => { const n = dropIds().length; return n ? `${nAlb(n)} entfernen` : 'Nichts ausgewählt'; };
function doublesView() {
  const gs = L.doubles(); if (!gs.length) return html`${head('Doppelte Alben', '', 'zurück')}${empty('Alles aufgeräumt', 'In deiner Mediathek ist kein Album doppelt.')}`;
  return html`${head('Doppelte Alben', '', 'zurück')}<p class="lead">Spotify führt manche Alben mehrfach, zum Beispiel als Neuauflage oder von einem anderen Label. Diese hast du mehr als einmal gespeichert. In der App siehst du davon ohnehin nur eine Ausgabe. Mit Haken wird aus deiner Spotify-Mediathek entfernt, ohne Haken bleibt.</p>
    <div class="ibar"><button class="primary" data-act="dup-off" ${dropIds().length ? '' : html`disabled`}>${dropLabel()}</button></div>
    ${gs.map(g => html`<h2>${g[0].name}</h2><p class="hint slim">${artistNames(g[0])}</p><div class="irows">${g.map((a, i) => html`<label class="irow"><input type="checkbox" data-dup="${a.id}" ${(drops.get(a.id) ?? i > 0) ? html`checked` : ''}>${cover(a.img)}<span class="tt"><span>${a.name}</span><small>${[a.year, a.label, kindOf(a), favB.has(a.id) && 'Favorit', stars.has(a.id) && 'bewertet'].filter(Boolean).join(' · ')}</small></span><time>${nTit(a.total)}</time></label>`)}</div>`)}`;
}
/** Woher die Daten kommen */
function sourcesDialog() {
  const a = (u, t) => html`<a class="link" href="${u}" target="_blank" rel="noopener">${t}</a>`;
  dlg.innerHTML = html`<form method="dialog"><h3>Quellen</h3><p>Alben, Bewertungen und Nummern: ${a('https://musicbrainz.org', 'MusicBrainz')} und ${a('https://listenbrainz.org', 'ListenBrainz')} (CC0), ${a('https://zenodo.org/records/5002584', 'Playlist2vec: Spotify Million Playlist Dataset')} (${a('https://creativecommons.org/licenses/by/4.0/deed.de', 'CC BY 4.0')}, für die App umgeformt und gekürzt), Apple iTunes.</p><p>Cover: Cover Art Archive. Texte: Wikipedia (CC BY-SA). Herkunft und Verbindungen: Wikidata (CC0). Songtexte: ${a('https://lrclib.net', 'LRCLIB')}. Radio: ${a('https://www.nts.live', 'NTS')} mit Titellisten, ${a('https://www.kexp.org', 'KEXP')}, Senderliste nach dem ${a('https://community-radio-index.com', 'Community Radio Index')}, weltweite Suche von ${a('https://www.radio-browser.info', 'radio-browser.info')}, Sendungen zum Nachhören über den Player von ${a('https://soundcloud.com', 'SoundCloud')}. Pressungen und Preise: ${a('https://www.discogs.com', 'Discogs')}, Stile der Künstler aus dem ${a('https://data.discogs.com', 'freien Datensatz von Discogs')} (CC0). Tempo und Tonart: ${a('https://reccobeats.com', 'ReccoBeats')}, was dort fehlt, aus Hörproben von Apple Music berechnet. Texterkennung: ${a('https://github.com/naptha/tesseract.js', 'Tesseract')} (Apache-2.0). Konzerte: die Programmseiten der Berliner Clubs und ${a('https://www.digitalinberlin.de/', 'Digital in Berlin')}. Eigene Musik: deine Dateien, auf der Synology über ${a('https://www.navidrome.org', 'Navidrome')}, fehlende Cover von Apple.</p><p>Kritiken und Bestenlisten: kurze Auszüge mit Link zum Magazin, die Rechte liegen dort.</p><div class="btns"><button class="ok" value="ok">Gut</button></div></form>`;
  dlg.returnValue = ''; dlg.showModal();
}
/** Passende Pressung aussuchen und bei Discogs eintragen */
async function addToDiscogs(a, want) {
  if (!W.connected() && !await discogsDialog()) return;
  toast('Suche auf Discogs …');
  let r = await W.searchDiscogs(a.artists[0].name, a.name.replace(/\s*[([].*$/, ''), 'Vinyl'); const vinyl = r.length; if (!vinyl) r = await W.searchDiscogs(a.artists[0].name, a.name.replace(/\s*[([].*$/, ''));
  if (!r.length) throw new Error('Auf Discogs habe ich dieses Album nicht gefunden.');
  dlg.innerHTML = html`<form method="dialog" class="smart"><h3>${want ? 'Auf die Wunschliste' : 'Welche Ausgabe hast du?'}</h3>${vinyl ? '' : html`<p>Keine Vinyl-Ausgabe gefunden, hier sind andere Formate.</p>`}<div class="irows press">${r.map((x, i) => html`<button class="irow" value="${i}">${cover(x.img)}<span class="tt"><span>${x.title}</span><small>${[x.year, x.country, x.label, x.cat, x.formats.slice(0, 3).join(', ')].filter(Boolean).join(' · ')}</small></span></button>`)}</div><div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button></div></form>`;
  dlg.returnValue = ''; dlg.showModal(); await new Promise(res => dlg.addEventListener('close', res, { once: true }));
  if (dlg.returnValue === '') return;
  await W.addDiscogs(r[+dlg.returnValue], a, want); toast(want ? 'Auf deiner Discogs-Wunschliste' : 'In deiner Discogs-Sammlung'); render(true);
}
const ownMenu = (a, x, y) => { const h = W.has(a); openMenu(x, y, [{ title: 'Ich besitze das als' }, ...Object.entries(W.KINDS).map(([k, t]) => ({ t, on: !!h[k], do: async () => { await W.mark(a.id, k, !h[k]); render(true); } })), '-', { t: 'Zur Discogs-Sammlung hinzufügen …', do: () => addToDiscogs(a) }, { t: 'Bestimmte Pressung auf die Wunschliste …', do: () => addToDiscogs(a, true) }, h.file?.path && IS_APP && { t: 'Im Finder zeigen', do: () => W.reveal(h.file.path) }]); };
/** Bandcamp hat keine offene Schnittstelle: bekannte Künstlerseite öffnen, sonst die Suche dort */
async function bandcamp(a) {
  const win = IS_APP ? null : window.open('about:blank', '_blank'), go = u => { if (win) { win.opener = null; win.location = u; } else location.href = u; };
  let url = 'https://bandcamp.com/search?' + new URLSearchParams({ q: `${artistNames(a)} ${a.name}` });
  try {
    const id = genres.artists[a.artists[0].id]?.mbid; if (id) { const u = (await Promise.race([C.mb(`artist/${id}?inc=url-rels`, 1), sleep(4000)]))?.relations?.find(k => /^https:\/\/[\w-]+\.bandcamp\.com\/?$/.test(k.url?.resource)); if (u) url = u.url.resource; }
  } catch { /* dann eben die Suche */ }
  go(url);
}

const VIEWS = {
  start: startView,
  library: () => html`${head('Mediathek', gear)}<div class="rows">${[...NAV, ['favorites', 'Favoriten', I.star]].map(([r, t, ic]) => html`<a href="#/${r}">${ic}<span>${t}</span></a>`)}</div><h2>Stöbern</h2><div class="rows">${DIG.map(([r, t, ic]) => html`<a href="#/${r}">${ic}<span>${t}</span>${r === 'releases' ? neuN() : ''}</a>`)}</div>${lib.progress ? html`<p class="hint">Lade Alben: ${lib.progress[0]} von ${lib.progress[1]}</p>` : ''}${L.stuck() ? html`<p class="hint">${stuckText()}. Lass die App kurz offen, dann sehen es auch deine anderen Geräte.</p>` : lateText() ? html`<p class="hint">${lateText()}. Spotify bremst gerade, es geht von selbst weiter.</p>` : ''}<h2>Zuletzt hinzugefügt</h2>${lib.albums.length ? grid(recent(40)) : spinner}`,
  recent: recentView,
  albums: albumsView,
  favorites: () => {
    const as = favArtists().sort((a, b) => cmp(sortName(a.name), sortName(b.name))), al = L.favAlbums().map(a => lib.byId.get(a.id) || a).sort(byArtist), ts = L.favTracks(), n = favMax;
    return html`${head('Favoriten', '', wide.matches ? '' : 'library')}${ts.length ? html`<h2 class="rowh">Titel<button class="link" data-act="fav-play">Alle abspielen</button></h2>${L.herzAn() ? html`<p class="hint slim">Dasselbe wie „Gefällt mir“ in Spotify.</p>` : ''}<div class="tracks" id="ex">${ts.slice(0, n).map(t => t.uri ? trackRow(t, 0, '', { art: true, artist: true, act: 'play-one' }) : html`<div class="track wa"><a class="tmain" href="#/album/${t.album.id}"><span class="ca">${cover(t.album.img)}</span><span class="tt"><span>${t.name}</span><small>${t.artists}</small></span><span class="ta">${t.album.name}</span><time>${t.ms ? time(t.ms) : ''}</time></a>${trackStar(t)}</div>`)}</div>${ts.length > n ? html`<button class="pill wide" data-act="fav-more">${ts.length > n + 300 ? `Mehr zeigen (${ts.length} insgesamt)` : `Alle ${ts.length} Titel zeigen`}</button>` : ''}` : ''}
      ${as.length ? html`<h2>Künstler</h2><div class="arows">${as.map(artistRow)}</div>` : ''}${al.length ? html`<h2>Alben</h2>${grid(al)}` : ''}${as.length + al.length + ts.length ? '' : empty('Noch keine Favoriten', 'Tippe bei Titeln, Alben oder Künstlern auf den Stern. Titel bekommen auch in Spotify ein Herz, Alben und Künstler liegen dort als private Playlists. So ist auf allen Geräten alles gleich.')}`;
  },
  home: homeView, history: historyView, press: pressView, best: bestView, kexp: St.kexpView, review: St.reviewView, gigs: gigsView, agencies: Bo.view, import: importView, releases: releasesView, queue: queueView,
  genre: (g, sub) => {
    const all = L.shelf().filter(a => genres.of(a) === g), as = all.filter(a => !sub || genres.subs(a).includes(sub)).sort(byArtist), u = '#/genre/' + encodeURIComponent(g);
    const cs = subCounts(all).filter(([s, c]) => s === sub || (c < all.length && s !== canon(g)));
    return html`${head(sub ? pretty(sub) : g, html`<a class="pill follow" href="${exp(sub || g)}">${I.compass}Entdecken</a><span class="count">${nAlb(as.length)}</span>`, 'genres')}${cs.length ? html`<div class="chips subs nav"><a href="${u}" class="${sub ? '' : 'yes'}">Alle</a>${cs.slice(0, 60).map(([s, c]) => html`<a href="${u}/${encodeURIComponent(s)}" class="${s === sub ? 'yes' : ''}">${pretty(s)} <small>${c}</small></a>`)}</div>` : ''}${grid(as)}`;
  },
  shelf: shelfView, wish: wishView, doubles: doublesView, alarm: Ke.alarmView, worth: Ke.worthView, unheard: Ke.unheardView,
  labels: () => {
    const f = B.followed(), my = B.myLabels().sort(B.byName), abc = [...groupBy(my, l => letterOf(sortName(l.name)))], tick = () => { if (route[0] === 'labels' && idle()) render(true); }; labelWarm(tick);
    const of = n => my.find(x => B.key(x.name) === B.key(n))?.albums || [], new_ = LT.suggest(wide.matches ? 12 : 8);
    const has = l => neu.labels.has(B.key(l.name)) || neuNur?.has(B.key(l.name)), top = html`${head('Labels', '', wide.matches ? '' : 'library')}${neuNur || neu.labels.size ? html`<div class="filters"><div class="seg" role="group" aria-label="Labels filtern"><button data-act="neu-nur" data-off="1" class="${neuNur ? '' : 'on'}">Alle</button><button data-act="neu-nur" class="${neuNur ? 'on' : ''}">Neues</button></div></div>` : ''}`;
    if (neuNur) return html`${top}<div class="grid">${f.filter(has).map(l => labelTile(l.name, of(l.name), { img: l.img }))}</div>`;
    return html`${top}${f.length ? html`<h2>Du folgst</h2><div class="grid">${f.map(l => labelTile(l.name, of(l.name), { img: l.img }))}</div>` : html`<p class="hint">Öffne ein Label und tippe auf „Folgen“. Neues von dort erscheint dann unter Neuerscheinungen.</p>`}
      ${new_.length ? html`<h2 class="rowh">Kennst du schon?<button class="link" data-act="label-mix">Andere zeigen</button></h2><p class="hint slim">Unabhängige Labels, die zu deiner Musik passen.</p><div class="grid">${new_.map(tipTile)}</div>` : ''}
      <h2>In deiner Mediathek</h2>${my.length ? html`<div class="labs">${abc.map(([k, v]) => html`<h3 class="group" data-letter="${k}">${k}</h3><div class="grid">${v.map(l => labelTile(l.name, l.albums))}</div>`)}</div>${wide.matches || my.length < 40 ? '' : azBar(abc.map(([k]) => [k]))}` : spinner}`;
  },
  years: () => html`${head('Jahre', gear, wide.matches ? '' : 'library')}${[...groupBy(L.shelf().sort(SORT.new[1]), decade)].map(([d, as]) => html`<h2><a href="#/decade/${d}">${decName(d)}</a></h2><div class="grid">${[...groupBy(as, a => a.year)].map(([y, v]) => tile('#/year/' + y, mosaic(v), y || 'Unbekannt', nAlb(v.length)))}</div>`)}`,
  year: y => html`${head(+y || 'Unbekannt', '', 'years')}${grid(L.shelf().filter(a => a.year === +y).sort(byArtist))}`,
  decade: d => html`${head(decName(d), '', 'years')}${grid(L.shelf().filter(a => decade(a) === +d).sort(SORT.old[1]))}`,
  crates: () => html`${head('Crates', plusBtn)}${listHint()}${L.crates().length > 1 ? html`<div class="filters">${select('crSort', 'Crates sortieren', [['', 'Wie in Spotify'], ['name', 'Name'], ['n', 'Meiste Alben']])}</div>` : ''}${L.crates().length + S.smarts().length ? html`<div class="grid">${S.smarts().map(p => { const as = smartAlbums(p); return tile('#/smart/' + p.id, mosaic(as), S.smartName(p), `Smart · ${nAlb(as.length)}`); })}${kisten().map(p => { const as = L.crateAlbums(p); return tile('#/crate/' + p.id, mosaic(as), L.crateName(p), nAlb(as.length), p.id); })}</div>` : empty('Noch keine Crates', 'Eine Crate ist eine Kiste für Alben. In Spotify erscheint sie als private Playlist mit 📦 im Namen.', html`<button class="primary" data-act="new-crate">Crate anlegen</button>`)}`,
  playlists: () => { const l = listenSort(); return html`${head('Playlists', html`${plPlus}${wide.matches ? '' : gear}`)}${listHint()}${l.length > 1 ? html`<div class="filters">${select('plSort', 'Playlists sortieren', [['', 'Wie in Spotify'], ['name', 'Name'], ['meine', 'Eigene zuerst'], ['n', 'Meiste Titel']])}</div>` : ''}${l.length ? html`<div class="grid">${l.map(p => tile('#/playlist/' + p.id, cover(p.img), p.name, html`${p.ownerName}${p.coll ? ' · gemeinsam' : ''}`))}</div>` : empty('Noch keine Playlists', 'Leg hier eine an, sie steht dann auch in Spotify.', html`<button class="primary" data-act="new-playlist">Playlist anlegen</button>`)}`; },
};
/** Zwei, drei Genres, die ein Label am besten beschreiben: aus den eigenen Alben, sonst aus der Vorschlagsliste */
function labelGenres(name, albums) {
  const n = new Map(); [...albums, ...B.pageAlbums(name)].slice(0, 80).forEach(a => genres.subs(a).slice(0, 3).forEach((g, i) => n.set(g, (n.get(g) || 0) + 3 - i)));
  return n.size ? [...n].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => pretty(x[0])) : LT.tipOf(name)?.g || [];
}
/** Logo über den Covern: lädt es nicht, bleiben die Cover stehen */
const labelArt = (name, imgs, logo = B.logoOf(name)) => html`<span class="lart">${mosaic(imgs.map(img => ({ img })))}${logo ? html`<img class="llogo" src="${logo}" data-l="${name}" alt="Logo von ${name}" loading="lazy">` : ''}</span>`;
document.addEventListener('error', e => { const t = e.target; if (!t.classList?.contains('llogo')) return; const u = t.getAttribute('src'), n = (B.deadLogo(u), B.logoOf(t.dataset.l)); if (n && n !== u) t.src = n; else t.remove(); }, true);
const withYou = () => wide.matches ? 'in deiner Mediathek' : 'bei dir';
const labelUrl = n => '#/label/' + encodeURIComponent(n);
const labelTile = (name, albums, { img = '' } = {}) => tile(labelUrl(name), labelArt(name, albums.length ? albums.map(a => a.img) : [img]), neu.labels.has(B.key(name)) ? html`${dot}${name}` : name, html`${labelGenres(name, albums).slice(0, 2).join(', ')}<br>${albums.length ? `${nAlb(albums.length)} ${withYou()}` : ''}`);
const tipTile = x => tile(labelUrl(x.name), labelArt(x.name, x.img), x.name, html`${(x.g.length ? x.g : labelGenres(x.name, x.albums || [])).slice(0, 2).join(', ')}${x.place ? ` · ${x.place}` : ''}<br>${x.own ? `${nAlb(x.own)} ${withYou()}` : x.who.length ? `Mit ${x.who.slice(0, 2).join(' und ')}` : 'Neu für dich'}`);
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 2 ? 'gerade eben' : m < 60 ? `vor ${m} Minuten` : m < 1440 ? `vor ${Math.round(m / 60)} Std.` : `vor ${Math.round(m / 1440)} ${m < 2160 ? 'Tag' : 'Tagen'}`; };
/** Kommt der Abgleich länger nicht durch, soll das zu sehen sein */
const lateText = () => { const l = L.listsLate(); return l ? `Crates und Listen: Stand ${l.at ? ago(l.at) : 'unbekannt'}` : lateAll(); };
const uhr = t => new Date(Math.max(t, Date.now() + 6e4)).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
/** Auf den Crate-Seiten: warum gerade etwas vom anderen Gerät fehlen kann */
const listHint = () => { const l = L.listsLate(), n = L.stuck(); return l || n ? html`<p class="hint slim">${l ? `Spotify lässt gerade keine Playlists abfragen, und Crates sind Playlists. Neues vom anderen Gerät kommt danach von selbst, nächster Versuch gegen ${uhr(l.wait)}.` : ''} ${n ? `${stuckText()}.` : ''}</p>` : ''; };
const lateAll = () => lib.synced && lib.tried > lib.synced && Date.now() - lib.synced > 36e5 ? `Letzter Abgleich ${ago(lib.synced)}` : '';
const stuckText = () => { const n = L.stuck(); return `${n === 1 ? 'Eine Änderung wartet' : `${n} Änderungen warten`} auf Spotify`; };
let labelsWarm = 0;
/** Vorschläge, Infos und Logos im Hintergrund, höchstens einmal pro Stunde */
function labelWarm(tick) {
  B.quickLogos([...B.followed(), ...B.myLabels()].map(l => l.name), tick).catch(() => {});
  if (Date.now() - labelsWarm < 36e5 || !lib.albums.length) return; labelsWarm = Date.now(); let t = 0;
  LT.loadTips().then(() => { tick(); return LT.loadNear(); }).then(tick).catch(e => { labelsWarm = 0; console.warn(e.message); });
  B.warmInfos(() => { clearTimeout(t); t = setTimeout(tick, 700); }).catch(e => console.warn(e.message));
}
const smartAlbums = p => S.matching(S.decode(p.desc), kindOf).sort(byArtist);
function smartView(id) {
  const p = S.smarts().find(x => x.id === id);
  if (!p) return lib.synced ? empty('Crate nicht gefunden', 'Vielleicht wurde sie in Spotify gelöscht.') : spinner;
  if (!S.hasRules(p)) return html`${head(S.smartName(p), '', 'crates')}${empty('Regeln fehlen auf diesem Gerät', 'Spotify hat sie nicht mitgeliefert. Leg sie hier noch einmal fest.', html`<button class="primary" data-act="smart-edit" data-id="${id}">Regeln festlegen</button>`)}`;
  const as = smartAlbums(p);
  return html`${head(S.smartName(p), html`<button class="icon tint" data-act="smart-menu" data-id="${id}" aria-label="Mehr">${I.more}</button>`, 'crates')}<p class="lead sub">${S.describe(S.decode(p.desc), pretty, land)} · ${nAlb(as.length)}${genres.pending ? '. Genres werden noch ergänzt.' : ''}</p>
    ${as.length ? html`<div class="pills"><button class="pill" data-act="smart-play" data-id="${id}">${I.play}Wiedergabe</button><button class="pill" data-act="smart-play" data-id="${id}" data-shuffle="1">${I.shuffle}Zufällig</button></div>${grid(as)}` : empty('Noch nichts dabei', 'Kein Album passt zu diesen Regeln.', html`<button class="primary" data-act="smart-edit" data-id="${id}">Regeln ändern</button>`)}`;
}
async function labelView(name, put) {
  const on = () => B.isFollowed(name);
  const draw = p => {
    // Eigene stehen mit in der Liste, auch die unter anderer Nummer oder noch ohne Spotify-Nummer
    const got = new Set(), k = B.key(p.name), all = [...new Map([...L.shelf().filter(a => a.label && B.key(a.label) === k), ...p.albums.map(a => L.mineOf(a) || a)].map(a => [a.id, a])).values()], more = p.more.filter(r => { const a = L.mineOf({ name: r.title, artists: [{ name: r.artist }] }); if (a) got.add(a); return !a; });
    got.forEach(a => { if (!all.some(x => x.id === a.id)) all.push(a); }); all.sort((a, b) => cmp(b.date, a.date));
    const own = all.filter(a => L.saved(a.id)), nur = nurMeine('label', own.length), l = nur ? own : all, sub = a => html`${artistLinks(a.artists)}<br>${kindOf(a)} · ${a.year || ''}`;
    still($('#view'), 'label' + nur, () => put(html`${head(p.name, html`<button class="pill follow ${on() ? 'on' : ''}" data-act="follow-label" data-name="${p.name}" aria-pressed="${on() ? 'true' : 'false'}">${on() ? I.check : I.plus}${on() ? 'Gefolgt' : 'Folgen'}</button>`, 'labels')}
      ${labelHead(p, all.length)}${neuZeilen('l' + B.key(name), neu.label.get(B.key(name)), neu.bald.get('l' + B.key(name)), true)}${wahl('label', own.length)}
      ${l.length ? html`${own.length ? '' : html`<h2>Veröffentlichungen</h2>`}${grid(l, sub, '', nur)}` : ''}
      ${nur ? '' : html`${more.length ? html`<h2>Mehr aus dem Labelkatalog</h2><p class="hint">Laut MusicBrainz ebenfalls hier erschienen. Beim Antippen suche ich es auf Spotify.</p><div class="grid">${more.slice(0, 200).map(r => html`<button class="card tile cat" data-act="find" data-artist="${r.artist}" data-title="${r.title}"><span class="art">${cover(r.img)}</span><span class="t">${r.title}</span><span class="s">${r.artist}<br>${[r.type, r.date.slice(0, 4)].filter(Boolean).join(' · ')}</span></button>`)}</div>` : ''}
      ${p.busy ? spinner : l.length + more.length ? '' : empty('Nichts gefunden', 'Zu diesem Label gibt es weder bei MusicBrainz noch auf Spotify Einträge.')}`}`));
  };
  let last; const step = p => { last = p; draw(p); }; B.quickLogos([name], () => { if (last && route[0] === 'label' && route[1] === name) draw(last); }).catch(() => {});
  B.labelInfo(name).then(() => { if (last && route[0] === 'label' && route[1] === name) { const y = $('#view').scrollTop; draw(last); $('#view').scrollTop = y; } }).catch(() => {});
  step(await B.labelPage(name, step));
}
function labelHead(p, count) {
  const i = B.cachedInfo(p.name) || B.cachedInfo(route[1]), n = route[1], logo = B.logoOf(n) || B.logoOf(p.name), web = (u, t) => u ? html`<a class="link" href="${u}" target="_blank" rel="noopener">${t}</a>` : '';
  const facts = [labelGenres(n, p.albums).join(', '), i?.since && (i.until ? `${i.since} bis ${i.until}` : `Seit ${i.since}`), i?.place || (i?.cc ? land(i.cc) : ''), `${nAlb(count)}${p.busy ? ', Katalog wird geladen …' : ''}`].filter(Boolean).join(' · ');
  return html`<div class="lhead"><button class="logo ${logo ? '' : 'none'}" data-act="logo-menu" data-name="${n}" title="Logo ändern" aria-label="Logo ändern">${logo ? labelArt(p.name, p.albums.map(a => a.img), logo) : mosaic(p.albums)}</button>
    <div><p class="sub">${facts}</p>${i?.text ? html`<p class="lead">${i.text}</p>` : ''}<p class="links">${web(i?.site, 'Website')}${web(i?.bandcamp, 'Bandcamp')}${web(i?.link, i?.link?.includes('discogs') ? 'Discogs' : 'Wikipedia')}</p></div></div>`;
}
async function crateView(id, put) {
  const p = L.crates().find(x => x.id === id);
  if (!p) return put(lib.synced ? empty('Crate nicht gefunden', 'Vielleicht wurde sie in Spotify gelöscht.') : spinner);
  await L.playlistItems(p).catch(e => { if (!soft(e)) throw e; later(e); });
  const as = L.crateAlbums(p); if (SORT[prefs.inSort]) as.sort(SORT[prefs.inSort][1]);
  put(html`${head(L.crateName(p), html`<button class="icon tint" data-act="crate-menu" data-id="${id}" aria-label="Mehr">${I.more}</button>`, 'crates')}${as.length ? html`${pills(p.uri)}${prefs.tempo === false ? '' : html`<p class="hint slim"><a class="link" href="#/dj/${id}">Titel nach Tempo und Tonart</a></p>`}${listHint()}${offlineBar(p)}${St.isLater(p) ? St.laterBar(as) : ''}${as.length > 1 ? html`<div class="filters">${select('inSort', 'Alben sortieren', [['', 'Wie hineingelegt'], ...['artist', 'title', 'new', 'old', 'stars', 'genre'].map(k => [k, SORT[k][0]])])}</div>` : ''}${grid(as, null, id)}` : empty('Diese Crate ist leer', wide.matches ? 'Zieh Alben auf ihren Namen in der Seitenleiste oder nutze das Menü am Album.' : 'Tippe bei einem Album auf ••• und dann auf „Zu Crate hinzufügen“.')}`);
}
const plSort = new Map(); // Playlist → '' | bpm | ton, gilt bis zum Neustart; bei Spotify bleibt die Reihenfolge, wie sie ist
async function playlistView(id, put) {
  const p = lib.playlists.find(x => x.id === id);
  if (!p) return put(lib.synced ? empty('Playlist nicht gefunden', 'Vielleicht wurde sie in Spotify gelöscht.') : spinner);
  if (lib.items[id]?.snap !== p.snap) put(spinner);
  let ts, wait = ''; try { ts = await L.playlistItems(p); } catch (e) { if (soft(e)) { ts = lib.items[id]?.items; wait = html`<p class="hint">${PAUSED}</p>`; later(e); } else if (![403, 404].includes(e.status)) throw e; }
  const dl = html`<button class="chip" data-act="offline-pl" data-id="${id}">${I.load}Offline</button><button class="icon tint" data-act="pl-menu" data-id="${id}" aria-label="Mehr zu ${p.name}">${I.more}</button>`, top = html`${wide.matches ? '' : navBar(p.name, 'playlists')}<div class="hero">${cover(p.img)}<div class="info"><h1>${p.name}</h1><div class="meta">${p.ownerName}${p.coll ? ' · gemeinsam' : ''}${ts ? ` · ${ts.length} Titel, ${longTime(ts.reduce((s, t) => s + t.ms, 0))}` : ''}</div>${pills(p.uri)}${ts && L.editable(p) ? html`<div class="row"><button class="chip ${editing === id ? 'on' : ''}" data-act="pl-edit" data-id="${id}">${I.grip}${editing === id ? 'Fertig' : 'Sortieren'}</button><button class="chip" data-act="share-pl" data-id="${id}">${I.share}Teilen</button>${dl}</div>` : html`<div class="row"><button class="chip" data-act="share-pl" data-id="${id}">${I.share}Teilen</button>${dl}</div>`}</div></div>`;
  const by = prefs.tempo === false ? '' : plSort.get(id) || '', ed = editing === id && !by, list = ts && Dj.sorted(ts, by); if (ts) { await Dj.loadTempo(); Dj.look(ts); }
  put(html`${top}${wait}${ts?.length > 1 && prefs.tempo !== false ? html`<div class="filters plf">${Dj.sortSeg(by, 'pl-sort', id)}${by ? html`<button class="link" data-act="pl-save" data-id="${id}">So als neue Playlist speichern</button>` : ''}<a class="link" href="#/dj/${id}">Filtern</a></div>` : ''}${ts ? html`<div class="tracks" ${by ? html`id="ex"` : html`data-sort="playlist"`} data-id="${id}">${list.map((t, i) => trackRow(t, i + 1, by ? '' : p.uri, { art: true, artist: true, i, list: L.editable(p) ? id : '', grip: ed, ...(by && { act: 'play-one' }) }))}</div>${L.editable(p) ? suggestBox(p) : ''}` : wait ? '' : empty('Titel nicht verfügbar', 'Spotify gibt den Inhalt dieser Playlist nicht an private Apps weiter. Abspielen geht trotzdem.')}`);
}

function suggestBox(p) {
  const s = sugg.get(p.id);
  return html`<section id="sugg"><h2>Vorschläge</h2>${!s ? html`<p class="hint">Neue Musik, die zu dieser Playlist passt, und Vergessenes aus deiner Mediathek.</p><button class="pill" data-act="suggest" data-id="${p.id}">Vorschläge laden</button>`
    : s.busy ? html`<p class="hint" id="sugg-step">${s.busy}</p>` : html`<div class="tracks">${s.list.map(t => trackRow(t, 0, '', { art: true, artist: true, act: 'play-one', right: html`<button class="icon tint" data-act="sugg-add" data-id="${p.id}" data-uri="${t.uri}" aria-label="${t.name} hinzufügen">${I.plus}</button>` }))}</div><button class="pill wide" data-act="suggest" data-id="${p.id}">Andere Vorschläge</button>`}</section>`;
}
// ---------- Neuerscheinungen und Warteschlange ----------
function releasesView(only) {
  if (only === 'labels') { prefs.relFav = 'labels'; prefs.relKind = ''; savePrefs(); route = ['releases']; history.replaceState(null, '', '#/releases'); }
  Le.pullLeute(() => { if (route[0] === 'releases' && idle()) render(true); }, false).catch(e => console.warn(e.message));
  const { rel } = D, day = d => new Date(Date.now() - d * 864e5).toLocaleDateString('sv'), ok = a => !rel.seen[a.id] && (!prefs.relKind || (prefs.relKind === 'album') === (a.type === 'album')), as = D.releases(prefs.relFav).filter(ok), bald = D.demnaechst(prefs.relFav).filter(ok);
  if (!document.hidden && N.gezeigt(as)) setTimeout(drawSide);
  const tag = a => a.date + (a.date.length === 7 ? '-15' : a.date.length < 7 ? '-01-01' : ''), g = [['Diese Woche', a => tag(a) > day(7)], ['Letzte 30 Tage', a => tag(a) <= day(7) && tag(a) > day(30)], ['Davor', a => tag(a) <= day(30)]].map(([t, f]) => [t, as.filter(f)]).filter(x => x[1].length); if (bald.length) g.splice(1, 0, ['', bald]); // Kommendes als eine Reihe unter dem ersten Abschnitt, das wirklich Neue bleibt oben
  const herkunft = a => html`${a.label && B.isFollowed(a.label) ? html`<br><a href="#/label/${encodeURIComponent(a.label)}">${a.label}</a>` : ''}${a.von ? html`<br><a class="von" href="#/person/${a.wer}/${encodeURIComponent(a.von.replace(/ \(.*$/, ''))}">mit ${a.von}</a>` : ''}`;
  const seg = (k, o) => html`<div class="seg">${o.map(([v, t]) => html`<button data-act="rel-set" data-k="${k}" data-v="${v}" class="${String(prefs[k] || '') === v ? 'on' : ''}">${t}</button>`)}</div>`;
  return html`${head('Neuerscheinungen', '', wide.matches ? '' : 'library')}<div class="filters">${seg('relFav', [['', 'Alles'], ['true', 'Lieblingskünstler'], ['labels', 'Labels'], ['leute', 'Leute']])}${seg('relKind', [['', 'Jede Art'], ['album', 'Alben'], ['single', 'Singles und EPs']])}${neu.punkte ? html`<button class="link" data-act="rel-seen">Alles gesehen</button>` : ''}</div>
    <p class="hint">${rel.running ? `Prüfe Künstler: ${rel.total - rel.running} von ${rel.total}` : rel.busy ? `Prüfe Labels: noch ${rel.busy}` : rel.error || 'Von Künstlern, die du sammelst oder viel hörst, und Labels, denen du folgst. Neueste zuerst.'}${neu.punkte && !rel.running && !rel.busy && !rel.error ? ' Mit Punkt: noch nicht geöffnet, gehört oder gespeichert.' : ''}</p>${sp.may('user-top-read') ? '' : html`<p class="hint">Spotify weiß, wen du am meisten hörst. Mit einer kurzen Bestätigung zählen auch diese Künstler hier mit. <button class="link" data-act="top-allow">Erlauben</button></p>`}
    ${g.map(([t, x]) => t ? html`<h2>${t}</h2>${grid(x, a => html`${artistLinks(a.artists)}<br>${neu.hat(a) ? dot : ''}${kindOf(a)} · ${new Date(a.date + (a.date.length === 10 ? 'T12:00' : '')).toLocaleDateString('de-DE', a.date.length === 10 ? { day: 'numeric', month: 'short' } : a.date.length === 7 ? { month: 'long' } : { year: 'numeric' })}${herkunft(a)}`)}` : row('Demnächst', x.slice(0, 40).map(a => seedCard(a, html`${artistLinks(a.artists)}<br>${wann(a.date)}${herkunft(a)}`)), { cls: 'kommt' }))}
    ${prefs.relFav === 'leute' && Le.followed().length ? html`<h2>Du folgst</h2><div class="chips subs nav">${Le.followed().map(p => html`<a href="#/person/${p.id}/${encodeURIComponent(p.name)}">${p.name || 'Lade …'}</a>`)}</div>` : ''}
    ${g.length || rel.running || rel.busy ? '' : empty('Gerade nichts Neues', prefs.relFav === 'leute' ? 'Folge Produzenten und Musikern: auf einer Albumseite unter „Wer steckt dahinter?“ antippen, dann „Folgen“. Neues mit ihnen steht dann hier.' : prefs.relFav === 'labels' ? 'Folge Labels über ihre Seite, dann erscheint ihr Neues hier.' : prefs.relFav ? 'Von deinen Lieblingskünstlern kam in den letzten vier Monaten nichts.' : 'Sobald deine Künstler etwas veröffentlichen, steht es hier.')}`;
}
function queueView() {
  const q = Q.queue, all = Q.rest(), row = (t, o) => trackRow(t, 0, '', { art: true, artist: true, act: 'q-play', ...o });
  return html`${head('Warteschlange', q.list.length ? html`<button class="link" data-act="q-clear">Leeren</button>` : '', wide.matches ? '' : 'zurück')}
    ${player.track ? html`<h2>Läuft gerade</h2><div class="tracks">${row({ ...player.track, artists: player.track.artists.map(a => a.name).join(', '), album: { ...player.track.album, img: player.track.img } })}</div>` : ''}
    ${q.pushed || q.list.length ? html`<h2>Als Nächstes</h2><div class="tracks" data-sort="queue">${q.pushed ? row(q.pushed, { pos: 'q-1' }) : ''}${q.list.map((t, i) => row(t, { i, pos: 'q' + i, grip: true, right: html`<button class="icon tm" data-act="q-drop" data-i="${i}" aria-label="${t.name} entfernen">${I.close}</button>` }))}</div>` : ''}
    ${all.length ? html`<h2>Danach</h2><div class="tracks">${all.map((t, i) => row(t, { pos: 'd' + i }))}</div>` : ''}
    ${player.track || q.list.length ? '' : empty('Nichts in der Warteschlange', 'Starte ein Album oder reihe Titel über das Menü ••• ein.')}
    ${q.managed ? '' : html`<p class="hint">Am iPhone lässt Spotify die Reihenfolge nur in der Spotify-App ändern.</p>`}`;
}
async function openQueue() { try { await Q.fetchQueue(); } catch { /* ohne aktives Gerät leer */ } if (route[0] === 'queue') render(true); }

// ---------- Import ----------
const selected = () => M.eligible().filter(r => r.on && r.hit && r.st !== 'have');
const saveLabel = () => { const n = selected().length; return n ? `${nAlb(n)} auf Spotify speichern` : 'Nichts ausgewählt'; };
const impTick = () => { if (route[0] === 'import') render(true); };
function importView() {
  const { imp } = M, rows = M.eligible(), left = M.open().length, done = rows.length - left, by = st => rows.filter(r => r.st === st);
  const src = html`<div class="pills">${IS_APP ? html`<button class="pill" data-act="imp-apple">${I.import}${imp.rows.length ? 'Neu einlesen' : 'Mediathek einlesen'}</button>` : ''}<button class="pill" data-act="imp-xml">${I.import}XML-Datei wählen</button></div>`;
  if (!imp.rows.length) return html`${head('Import aus Apple Musik', '', wide.matches ? '' : 'library')}<p class="lead">Deine Alben aus der Musik-App werden im offenen Nummern-Verzeichnis nachgeschlagen, das kostet bei Spotify nichts. Du siehst erst eine Vorschau und entscheidest, was gespeichert wird. In Apple Musik ändert sich nichts.</p>${src}<p class="hint">XML-Datei: in der Musik-App über Ablage › Mediathek › Mediathek exportieren.</p>`;
  const row = r => { const i = imp.rows.indexOf(r); return html`<label class="irow">${r.hit && r.st !== 'have' ? html`<input type="checkbox" data-imp="${i}" ${r.on ? html`checked` : ''}>${cover(r.hit.img)}` : ''}<span class="tt"><span>${r.name}</span><small>${r.artist}${r.st === 'maybe' ? ` → ${r.hit.name}, ${artistNames(r.hit)}` : ''}</small></span><time>${r.n} Titel</time></label>`; };
  const sec = (t, s, x) => x.length ? html`<h2>${t} <span class="count">${x.length}</span></h2>${s ? html`<p class="hint">${s}</p>` : ''}<div class="irows">${x.slice(0, imp.limit).map(row)}</div>${x.length > imp.limit ? html`<button class="link" data-act="imp-more">Mehr anzeigen</button>` : ''}` : '';
  return html`${head('Import aus Apple Musik', '', wide.matches ? '' : 'library')}<div class="ibar"><label>Nur Alben ab <select id="imp-min">${[1, 2, 4, 8].map(n => html`<option value="${n}" ${imp.min === n ? html`selected` : ''}>${n} Titel${n > 1 ? 'n' : ''}</option>`)}</select></label><span class="count">${nAlb(rows.length)}, davon ${by('have').length} schon in Spotify</span></div>
    <progress max="${rows.length || 1}" value="${done}"></progress><p class="hint">${imp.running ? `Schlage nach: ${done} von ${rows.length}` : imp.error ? `${imp.error} Der Stand ist gespeichert.` : left ? `${left} noch nicht gesucht` : 'Suche abgeschlossen'}</p>
    <div class="ibar">${imp.running ? html`<button class="pill" data-act="imp-pause">${I.pause}Pause</button>` : left ? html`<button class="pill" data-act="imp-run">${I.search}${done > by('have').length ? 'Weitersuchen' : 'Alben suchen'}</button>` : ''}<button class="primary" data-act="imp-save" ${selected().length && !imp.running ? '' : html`disabled`}>${saveLabel()}</button></div>
    ${sec('Bitte prüfen', 'Ähnlicher Treffer, vielleicht eine andere Ausgabe. Hak an, was passt.', by('maybe'))}${sec('Gefunden', '', by('ok'))}${sec('Noch nicht gefunden', 'Diese Alben stehen in keinem offenen Verzeichnis. Die Mac-App sucht jeden Tag ein paar davon leise bei Spotify, damit Spotify nicht wieder sperrt. Was sie findet, rückt nach oben zu „Gefunden“.', by('later'))}${sec('Nicht auf Spotify gefunden', '', by('none'))}
    <h2>Quelle</h2>${src}`;
}

// ---------- Suche ----------
let titelMax = { q: '', n: 6 }; // so viele eigene Titel zeigt die Suche
let st, moreQ = '', found = null; // found: zuletzt gezeigtes Ergebnis, zum Auffrischen ohne neue Suche
function searchView() {
  $('#view').dataset.at = '';
  $('#view').innerHTML = html`${head('Suchen')}<label class="searchbox big">${I.search}<input id="q-main" type="search" placeholder="Alben, Künstler, Songs, Playlists" value="${query}" autocomplete="off" spellcheck="false" aria-label="Suchen"></label><div id="results"></div>`;
  results();
}
/** Was zuletzt gesucht und auch geöffnet wurde, nur auf diesem Gerät */
const asked = () => { try { return JSON.parse(localStorage.getItem('pk.gesucht')) || []; } catch { return []; } };
const askedAdd = q => { q = q.trim(); if (q.length > 1) localStorage.setItem('pk.gesucht', JSON.stringify([q, ...asked().filter(x => norm(x) !== norm(q))].slice(0, 8))); };
/** Leeres Suchfeld: letzte Suchen und die eigenen Genres zum Antippen */
function searchIdle(box, me) {
  senderLaden().catch(() => {});
  const l = asked(), mine = subCounts(L.shelf()).slice(0, 8).map(x => x[0]), gs = mine.length < 4 ? [...new Set([...mine, ...FAMILY])].slice(0, 8) : mine, draw = tiles => morph(box, html`${l.length ? html`<h2 class="rowh first">Zuletzt gesucht<button class="link" data-act="asked-clear">Löschen</button></h2><div class="gesucht">${l.map(x => html`<button data-act="asked" data-q="${x}">${I.clock}<span>${x}</span></button>`)}</div>` : html`<p class="hint">Durchsucht deine Mediathek und den ganzen Katalog.</p>`}${gs.length ? html`<h2>${gs === mine ? 'Deine Genres' : 'Genres'}</h2>${tiles || html`<div class="chips subs">${gs.map(g => html`<a href="${exp(g)}">${pretty(g)}</a>`)}</div>`}` : ''}`);
  draw(); X.tree().then(T => { if (me === seq && route[0] === 'search' && !norm(query)) { const used = new Set(); draw(html`<div class="gtiles">${gs.map(g => genreTile(T, g, used))}</div>`); } }).catch(() => {});
}
/** Wie gut ein Name zur Eingabe passt: genau, beginnt so, ein Wort beginnt so, steckt irgendwo drin */
const treff = (n, q) => { n = norm(n); const k = AP.bare(n), b = AP.bare(q); return !b ? 0 : k === b || k === 'the ' + b ? 100 : k.startsWith(b + ' ') || norm(sortName(n)).startsWith(q) ? 80 : (' ' + k).includes(' ' + b) ? 55 : 0; };
/** „A & B“ ist nur eine Zusammenarbeit, wenn A oder B auch für sich in der Liste steht */
const zusammen = l => { const k = new Set(l.map(a => AP.bare(a.name))), mit = a => parts(a.name).length > 2 && parts(a.name).slice(1).some(x => k.has(AP.bare(x))); return [l.filter(a => !mit(a)), l.filter(mit)]; };
/** Bester Treffer: groß ganz oben */
const besterTreffer = x => html`<h2 class="first">Bester Treffer</h2><div class="best1" ${x.album ? html`data-album="${x.album}"` : ''}><a class="b1" href="${x.url}">${cover(x.img, x.rund ? 'round' : '', x.t)}<span><b>${x.t}</b><small>${x.s}</small></span></a>${x.play || ''}</div>`;
function results() {
  const box = $('#results'), q = norm(query), me = ++seq; found = null; if (!box) return;
  clearTimeout(st);
  if (!q) { searchIdle(box, me); return; }
  const words = q.split(/\s+/), hit = s => { const n = norm(s); return words.every(w => n.includes(w)); };
  const ar = L.artistShelf().filter(a => hit(a.name)).sort((a, b) => treff(b.name, q) - treff(a.name, q)).slice(0, 8), al = L.shelf().filter(a => hit(`${a.name} ${artistNames(a)} ${a.label} ${notes.of(a.id)} ${genres.subs(a).join(' ')}`)).slice(0, 40), lb = [...new Map([...B.followed(), ...B.myLabels()].map(l => [B.key(l.name), l])).values()].filter(l => hit(l.name)).slice(0, 8);
  // Playlists und Crates nach Name, dazu Playlists, in denen ein passender Titel steckt
  const byName = L.plainPlaylists().filter(p => hit(p.name)), song = p => (lib.items[p.id]?.items || []).find(t => hit(`${t.name} ${t.artists}`)), pl = [...byName.map(p => [p, p.ownerName]), ...(q.length > 2 ? L.plainPlaylists().filter(p => !byName.includes(p)).map(p => [p, song(p)]).filter(x => x[1]).map(([p, t]) => [p, `mit „${t.name}“`]) : [])];
  const pls = [...pl.map(([p, s]) => tile('#/playlist/' + p.id, cover(p.img, '', p.name), p.name, s)), ...S.smarts().filter(p => hit(S.smartName(p))).map(p => tile('#/smart/' + p.id, mosaic(smartAlbums(p)), S.smartName(p), 'Smarte Crate')), ...L.crates().filter(p => hit(L.crateName(p))).map(p => tile('#/crate/' + p.id, mosaic(L.crateAlbums(p)), L.crateName(p), 'Crate', p.id))].slice(0, 24);
  const live = q.length > 2 ? G.upcoming().filter(g => hit(`${g.n} ${g.a.join(' ')} ${g.x || ''}`) || treff(g.p, q) > 60) : [], own = al.filter(a => L.saved(a.id)), datei = E.eigen.alben.filter(a => a.still && Ab.sorte(a) !== 'dop' && hit(`${a.name} ${artistNames(a)}`)).slice(0, 24); let gen = [];
  const dt = Ti.eigeneTitel(q, treff), dk = new Set(dt.map(t => L.trackKey(t.artists || '', t.name))); if (titelMax.q !== q) titelMax = { q, n: 6 }; let lieder = [];
  const spielA = a => html`<button class="fab play" data-act="${a.id[0] === '~' ? 'play-artist' : 'play'}" data-name="${a.name}" data-ctx="spotify:artist:${a.id}" aria-label="${a.name} abspielen">${I.play}</button>`, alsA = (a, da) => ({ w: treff(a.name, q) + (da ? 12 : 6), key: 'a' + a.id, t: a.name, s: da ? 'Künstler in deiner Mediathek' : 'Künstler', img: faceOf(a) || a.img, rund: 1, url: artistUrl(a), play: spielA(a) });
  const alsB = (a, da) => ({ w: treff(a.name, q) + (da ? 8 : 0), key: 'b' + a.id, t: a.name, s: `${kindOf(a)} von ${artistNames(a)}`, img: a.img, url: '#/album/' + a.id, album: a.id, play: html`<button class="fab play" data-act="play" data-ctx="${a.uri}" aria-label="${a.name} abspielen">${I.play}</button>` });
  const hier = [...ar.map(a => alsA(a, true)), ...own.slice(0, 20).map(a => alsB(a, true)), ...lb.map(l => ({ w: treff(l.name, q) + 4, key: 'l' + l.name, t: l.name, s: 'Label', url: '#/label/' + encodeURIComponent(l.name) })), ...byName.map(p => ({ w: treff(p.name, q) + 5, key: 'p' + p.id, t: p.name, s: 'Playlist', img: p.img, url: '#/playlist/' + p.id })), ...Fu.treffer(q).map(s => ({ w: treff(s.n, q) + 3, key: 'r' + s.i, t: s.n, s: `Radiosender${s.o ? ` aus ${s.o}` : ''}`, img: s.b, url: '#/station/' + s.i, play: html`<button class="fab play" data-act="funk-live" data-id="${s.i}" aria-label="${s.n} anhören">${I.play}</button>` }))];
  const krone = l => [...l].sort((a, b) => b.w - a.w).find(x => x.w >= 55);
  const alsG = g => ({ w: treff(g, q) === 100 ? 108 : 0, key: 'g' + g, g, t: pretty(g), s: 'Genre', url: exp(g) });
  const draw = (r, mehr = [], ende = '') => { const b = krone([...hier, ...mehr, ...gen.map(alsG)]), gen2 = gen.filter(g => g !== b?.g), ar2 = ar.filter(a => 'a' + a.id !== b?.key), own2 = own.filter(a => 'b' + a.id !== b?.key); return morph(box, html`${b ? besterTreffer(b) : ''}${ar2.length ? html`<h2>Künstler in deiner Mediathek</h2><div class="arows">${ar2.map(artistRow)}</div>` : ''}${own2.length ? html`<h2>Alben in deiner Mediathek</h2>${grid(own2, null, '', true)}` : ''}${datei.length ? html`<h2>In deinen Dateien</h2>${grid(datei, null, '', true)}` : ''}${dt.length ? html`<h2>Titel in deiner Mediathek</h2><div class="tracks">${dt.slice(0, titelMax.n).map(t => trackRow(t, 0, '', { art: true, artist: true, act: 'play-one' }))}</div>${dt.length > titelMax.n ? html`<button class="pill wide" data-act="titel-mehr">${dt.length > titelMax.n + 60 ? 'Mehr Titel zeigen' : `Alle ${dt.length} Titel zeigen`}</button>` : ''}` : ''}${row('Playlists und Crates', pls, { cls: 'small' })}${(l => l.length ? html`<h2>Radiosender</h2><div class="tracks">${l.map(Fu.senderZeile)}</div>` : '')(Fu.treffer(q).filter(s => 'r' + s.i !== b?.key))}${typeof r === 'function' ? r(b) : r}
    ${live.length ? html`<h2 class="rowh">Konzerte in Berlin</h2><div class="gigs">${live.slice(0, 6).map(g => gigRow(g))}</div>` : ''}${gen2.length ? html`<h2>Genres</h2><div class="chips subs nav">${gen2.map(g => html`<a href="${exp(g)}">${pretty(g)}</a>`)}</div>` : ''}
    ${lb.length || (ende && q.length > 2) ? html`<h2>Labels</h2><div class="chips subs nav">${lb.map(l => html`<a href="#/label/${encodeURIComponent(l.name)}">${l.name}</a>`)}${lb.some(l => B.key(l.name) === B.key(query)) || q.length < 3 ? '' : html`<a href="#/label/${encodeURIComponent(query.trim())}">Label „${query.trim()}“ öffnen</a>`}</div>` : ''}${ende}`); };
  draw(spinner);
  X.tree().then(T => { if (!T) return; gen = T.names.filter(g => treff(g, q) > 50).sort((a, b) => treff(b, q) - treff(a, q) || T.size(b) - T.size(a)).slice(0, 8); if (gen.length && me === seq && found) found.draw(); }).catch(() => {});
  st = setTimeout(async () => {
    const full = moreQ === query, asked4 = query; Ti.katalogTitel(query).then(l => { lieder = l; if (l.length && me === seq && found) found.draw(); }).catch(() => {});
    try {
      // Der offene Katalog reicht fast immer; ganz Spotify nur auf Knopfdruck
      const [l, e, s] = await Promise.all([C.search(query).catch(x => { if (full) return []; throw x; }), C.artistEntry(query).catch(() => null), full ? L.searchSpotify(query) : null]); L.seed(l); s?.artists.forEach(a => { lib.images[a.id] ||= a.img; });
      const who = new Map(ar.map(a => [norm(a.name), null])); if (e && !who.has(norm(e.name))) who.set(norm(e.name), { id: e.aid || '~' + e.name, name: e.name, img: e.albums[0]?.img });
      s?.artists.forEach(a => { if (!ar.some(x => x.id === a.id)) who.set(norm(a.name), a); });
      l.forEach(a => { const n = a.main || a.artists[0].name; if (hit(n) && !who.has(norm(n))) who.set(norm(n), { id: L.artistId(n) || '~' + n, name: n, img: a.img }); });
      const key = a => AP.bare(a.artists[0]?.name) + '|' + AP.bare(a.name), seen = new Set(al.map(key)), a2 = [...(s?.albums || []), ...l].filter(a => !seen.has(key(a)) && seen.add(key(a)));
      const alle = [...who.values()].filter(Boolean), n = new Map(); l.forEach(a => { const k = AP.bare(a.main || a.artists[0].name); n.set(k, (n.get(k) || 0) + 1); }); const eigen = ar.map(a => ({ ...a, da: 1 })), [solo, duo] = zusammen([...eigen, ...alle]), r2 = solo.filter(a => !a.da).slice(0, 12), d2 = duo.filter(a => !a.da).slice(0, 8);
      const mehr = [...r2.map(a => { const x = alsA(a); return { ...x, w: x.w && x.w + Math.min(5, n.get(AP.bare(a.name)) || 0) }; }), ...a2.slice(0, 12).map(a => alsB(a))];
      const lk = new Set(dk), sl = (s?.tracks || []).filter(t => { const k = L.trackKey(t.artists, t.name); return !lk.has(k) && lk.add(k); }), titelNeu = () => { const l = lieder.filter(x => !lk.has(L.trackKey(x.artist, x.title))).sort((x, y) => treff(y.title, q) - treff(x.title, q)).slice(0, sl.length ? 4 : 8); return sl.length + l.length ? html`<h2>${dt.length ? 'Weitere Titel' : 'Titel'}</h2><div class="tracks">${sl.map(t => trackRow(t, 0, '', { art: true, artist: true, act: 'play-one' }))}${l.map(x => Fu.liedZeile(x))}</div>` : ''; };
      const list = b => { const r3 = r2.filter(a => 'a' + a.id !== b?.key), a3 = a2.filter(a => 'b' + a.id !== b?.key); return html`${r3.length ? html`<h2>${ar.length || b?.rund ? 'Weitere Künstler' : 'Künstler'}</h2><div class="arows">${r3.map(artistRow)}</div>` : ''}${d2.length ? html`<h2>Gemeinsam mit anderen</h2><div class="chips subs nav">${d2.map(a => html`<a href="${artistUrl(a)}">${a.name}</a>`)}</div>` : ''}${titelNeu()}${a3.length ? html`<h2>Alben</h2>${grid(a3)}` : ''}${lieder.length + sl.length + a2.length + r2.length + al.length + ar.length + pls.length + live.length + dt.length ? '' : empty('Nichts gefunden', `Keine Treffer für „${query}“.`)}`; };
      const ende = full ? '' : html`<button class="pill wide" data-act="more-search">${I.search}Auch direkt bei Spotify suchen</button>`;
      if (me === seq) { found = { q: asked4, draw: () => draw(list, mehr, ende || ' ') }; found.draw(); }
    } catch (e) { if (me === seq) draw(html`<p class="hint">${/^(Cannot|undefined)/.test(e.message) ? 'Die Suche antwortet gerade nicht. Bitte gleich noch einmal versuchen.' : e.message}</p>`, [], ' '); }
    if (me === seq) L.artistImages(faces4, [...box.querySelectorAll('.arow')].map(x => x.dataset.id)).catch(() => {});
  }, 700);
}

// ---------- Routing ----------
/** Was gerade rollt: am Mac hat die Künstlerseite rechts ihren eigenen Rollbalken */
const rolle = () => $('#view>.split>.right') || $('#view');
let hand = 0; for (const t of ['wheel', 'touchmove']) document.addEventListener(t, () => { hand = performance.now(); }, { capture: true, passive: true });
async function render(keep) {
  const v = $('#view'); if (!v) return;
  const me = ++seq, [r, arg] = route, top = v.scrollTop, at = performance.now(); rests = []; whole = !!keep;
  stars = L.ratings(); document.body.classList.toggle('selecting', !!sel); drawSel();
  favA = L.favArtistIds(); favB = L.favAlbumIds(); favT = L.favTrackIds(); L.preferring(id => (favB.has(id) ? 4 : 0) + (stars.has(id) ? 2 : 0) + (W.own.marks[id] ? 1 : 0));
  drawSide();
  document.body.dataset.route = r;
  // Lädt oder hakt eine Seite, führt trotzdem immer ein Knopf zurück
  const back = h => arg && /^\s*<div class="(spinner|empty-state)"/.test(h) ? backBar + h : String(h);
  // Dieselbe Seite noch einmal: nur Geändertes austauschen. Beim Auffrischen bleibt das Alte stehen, bis das Neue vollständig ist.
  const page = route.join('/'), set = (el, h, k) => { if (me !== seq) return; h = String(h); if (el.dataset.at !== k) { el.innerHTML = h; el.dataset.at = k; el.scrollTop = 0; return; } if (keep === true && h.includes('class="spinner"') && el.childElementCount && !$('.spinner', el)) return; morph(el, h); };
  const put = h => set(v, back(h), page);
  try {
    if (r === 'search') keep === true && found && found.q === query && $('#results') ? found.draw() : searchView();
    else if (r === 'album') await albumView(arg, put);
    else if (r === 'explore') await exploreView(arg, put);
    else if (r === 'genres') await genresView(arg, put);
    else if (r === 'radio') await radioView(put);
    else if (r === 'label') await labelView(arg, put);
    else if (r === 'smart') put(smartView(arg));
    else if (r === 'crate') await crateView(arg, put);
    else if (r === 'playlist') await playlistView(arg, put);
    else if (r === 'dig') await St.digView(put, arg, route[2]);
    else if (r === 'time') await St.timeView(put, arg, route[2]);
    else if (r === 'gaps') await St.gapsView(put);
    else if (r === 'sender') await Fu.senderView(put, arg);
    else if (r === 'station') await Fu.stationView(put, arg);
    else if (r === 'sendungen') await Fu.archivView(put, arg, route[2]);
    else if (r === 'sendung') await Fu.sendungView(put, arg);
    else if (r === 'folge') await Fu.folgeView(put, arg, route[2]);
    else if (r === 'dj') await Dj.djView(put, arg, route[2]);
    else if (r === 'land') await La.view(put, arg, route[2]);
    else if (r === 'person') await St.personView(arg, route[2] || '', put);
    else if (r === 'lyrics') await St.lyricsView(put);
    else if (r === 'scan') await Ke.scanView(put);
    else if (r === 'net') put(Ke.netView(arg, route[2] || ''));
    else if ((r === 'artists' || r === 'artist') && wide.matches) {
      const old = v.dataset.at === 'kuenstler', list = html`<div class="headrow"><h1>Künstler</h1><div class="actions">${trimBtn()}${grobBtn(true)}</div></div>${favSwitch()}${grobChips()}${Bo.chip()}${lib.albums.length ? artistList() : spinner}`;
      if (old) morph($('.left', v), list); else { v.innerHTML = html`<div class="split"><div class="left">${list}</div><div class="right"></div></div>`; v.dataset.at = 'kuenstler'; $('.arow.on', v)?.scrollIntoView({ block: 'center' }); }
      const right = $('.right', v);
      if (arg) await artistDetail(arg, h => set(right, h, page));
      else set(right, empty('Wähle einen Künstler', 'Links stehen alle, von denen du Alben gespeichert hast oder denen du folgst.'), page);
    }
    else if (r === 'artists') put(html`${head('Künstler', html`${trimBtn()}${grobBtn()}`, 'library')}${favSwitch()}${grobChips()}${Bo.chip()}${artistList()}`);
    else if (r === 'artist') await artistDetail(arg, put);
    else put((VIEWS[r] || VIEWS.albums)(arg, route[2]));
  } catch (e) { if (me === seq && e.auth && sp.abgelaufen()) put(html`${head('', '', 'zurück')}${empty('Dafür fehlt die Anmeldung', 'Was schon auf dem Gerät liegt, siehst du weiter. Diese Seite lädt erst nach der neuen Anmeldung.')}`); if (me === seq && !e.auth) { const t = r.startsWith('artist') && $('.right', v) || v; if (soft(e)) later(e); t.dataset.at = ''; t.innerHTML = back(soft(e) ? empty(e.offline ? 'Keine Verbindung' : 'Spotify macht kurz Pause', 'Diese Seite lädt von selbst, sobald es weitergeht.') : empty('Das hat nicht geklappt', e.message, html`<button class="primary" data-act="retry">Erneut versuchen</button>`)); } }
  if (me === seq) {
    const b = rolle(); if (hand > at && !(keep !== true && keep > 0)) { /* wer schon selbst rollt, wird nicht zurückgeworfen */ } else if (b === v) v.scrollTop = keep === true ? top : keep || 0; else if (keep !== true && keep > 0) b.scrollTop = keep;
    paint(); if (rests.length) setTimeout(() => fillRests(me), 24); }
  L.artistImages(faces4, [...v.querySelectorAll('.arow')].map(x => x.dataset.id)).catch(() => {});
}
/** Neue Künstlerfotos einsetzen, ohne die Seite neu zu bauen */
function faces4() { document.querySelectorAll('.arow').forEach(x => { const u = lib.images[x.dataset.id], c = $('.cover', x); if (u && c && c.src !== u) c.outerHTML = cover(u, 'round', x.textContent.trim()); }); }
let popped = false;
addEventListener('popstate', () => { popped = true; });
addEventListener('hashchange', () => {
  const was = route.join('/'); if ($('#view')) scrolls.set(was, rolle().scrollTop);
  parse(); closeMenu(); showNow(false); sel = null; editing = ''; if (!/^artists?$/.test(route[0])) trim = false; Ke.leave(route[0]);
  if (route[0] === 'queue') openQueue();
  if (route[0] === 'releases') D.checkReleases(relTick);
  if (route[0] === 'album') N.geoeffnet(route[1]); neuHier.page = ''; if (neuNur && route[0] !== 'album' && !neuNur.gilt.test(route[0])) neuNur = null;
  if (ausPlayer && location.hash !== ausPlayer) { if (popped && !clicked && player.track && !wide.matches) setTimeout(() => showNow(true), 30); ausPlayer = ''; }
  render(popped && !clicked ? scrolls.get(route.join('/')) : 0); popped = clicked = false;
});
let clicked = false, ausPlayer = ''; // aus dem Player geöffnet (Songtext, Warteschlange, Album): „Zurück“ führt wieder in den Player
function parse() {
  const p = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  route = p[0] ? p : ['home'];
}
wide.addEventListener('change', () => render(true));

// ---------- Player ----------
let warAn = false, warFunk = false, lastUri, lastNow, lastArt = { key: '', img: '' };
const redraw = (el, h) => { h = String(h); if (el.drawn !== h) { el.drawn = h; el.innerHTML = h; } };
/** Spotify nennt für dasselbe Album mal die eine, mal die andere Bildgröße oder gar keine: beim ersten Bild bleiben */
function artNow(t) { const key = norm(t.album.name) + '|' + norm(t.artists[0]?.name); if (key !== lastArt.key || !lastArt.img) lastArt = { key, img: t.img || '' }; return lastArt.img; }
/** Cover erst austauschen, wenn das neue fertig geladen ist */
function setArt(box, src) {
  if (box.dataset.src === src && box.firstChild) return; box.dataset.src = src; if (!src) { box.innerHTML = cover(''); return; }
  const n = new Image(); n.className = 'cover'; n.alt = ''; n.draggable = false; n.src = src; if (!box.firstChild) { box.append(n); return; }
  const swap = () => { if (box.dataset.src === src) box.replaceChildren(n); };
  n.decode().then(swap, () => { if (box.dataset.src === src) box.innerHTML = cover(''); });
}
/** Regler gelten immer für das, was gerade läuft: Radio oder Spotify */
const volume = { get v() { return funk.on ? funk.vol : player.vol; }, can: () => funk.on ? !IS_IOS : P.canVolume(), set: v => funk.on ? F.laut(v) : P.volume(v) }; let stummVor = 40;
const volBar = () => html`<div class="vrow"><button class="icon" data-act="mute" aria-label="Ton aus oder an">${I.vol}</button><input class="vol" type="range" min="0" max="100" value="${volume.v}" aria-label="Lautstärke"><output>${volume.v} %</output></div>`;
/** Alle Lautstärkeregler (Leiste, Player am iPhone, Gerätemenü) zeigen dasselbe */
function drawVol() {
  const can = volume.can(), wert = volume.v;
  document.querySelectorAll('.vrow').forEach(r => { const s = $('.vol', r); if (!s.classList.contains('dragging')) s.value = wert; s.style.setProperty('--p', s.value + '%'); s.disabled = !can; r.classList.toggle('fix', !can); redraw($('button', r), html`${wert ? I.vol : I.mut}`); $('output', r).textContent = s.value + ' %'; });
}
function drawPlayer() {
  Q.advance(); H.watch(player, () => { Wo.gehoert(); if (H.unsent(0).length > 7) sharePlays().catch(e => console.warn(e.message)); if (['home', 'history'].includes(route[0]) && idle()) render(true); else neuTick(); }, needle.on); Da.schaue().catch(e => console.warn(e.message));
  if (IS_APP && funk.on) { const f = Fu.anzeige(), n = JSON.stringify([f.titel, f.zeile, f.von, f.bild, funk.playing]); if (n !== lastNow) { lastNow = n; window.webkit.messageHandlers.pk.postMessage({ cmd: 'now', title: f.titel, artist: [f.zeile, f.von].filter(Boolean).join(' · '), album: '', img: f.bild, playing: funk.playing }); } }
  else if (IS_APP) { const t = player.track, n = JSON.stringify([t?.uri, player.playing, t && favB.has(t.album.id)]); if (n !== lastNow) { lastNow = n; window.webkit.messageHandlers.pk.postMessage({ cmd: 'now', title: t?.name || '', artist: t?.artists.map(a => a.name).join(', ') || '', album: t?.album.name || '', img: t?.img || '', playing: player.playing }); } }
  const bar = $('#bar'); if (!bar) return; if (funk.on && player.playing && !warAn && Date.now() - funk.seit > 6000) { warAn = true; return F.stop(); } warAn = player.playing;
  if (warFunk && !funk.on && player.vol !== funk.vol && (P.here() || !player.device)) guard(() => P.volume(funk.vol)); warFunk = funk.on;
  const t = player.track, f = funk.on ? Fu.anzeige() : null, an = f ? funk.playing || funk.laedt : player.playing, now = $('#now'), pp = an ? I.pause : I.play, b = (act, ic, l, on) => html`<button class="icon ${on ? 'on' : ''}" data-act="${act}" aria-label="${l}">${ic}</button>`;
  const ctl = f ? html`${b('funk-zu', I.close, 'Radio beenden')}${b('prev', I.prev, f.live ? 'Voriger gemerkter Sender' : 'Voriger Titel')}<button class="icon pp ${funk.laedt ? 'wait' : ''}" data-act="toggle" aria-label="${an ? 'Pause' : 'Wiedergabe'}">${pp}</button>${b('next', I.next, f.live ? 'Nächster gemerkter Sender' : 'Nächster Titel')}${b('now-menu', I.more, 'Mehr')}` : html`${b('shuffle', I.shuffle, 'Zufällig', player.shuffle)}${b('prev', I.prev, 'Zurück')}<button class="icon pp" data-act="toggle" aria-label="${player.playing ? 'Pause' : 'Wiedergabe'}">${pp}</button>${b('next', I.next, 'Weiter')}<button class="icon ${player.repeat !== 'off' ? 'on' : ''}" data-act="repeat" aria-label="Wiederholen">${I.repeat}${player.repeat === 'track' ? html`<sup>1</sup>` : ''}</button>`;
  const seek = html`<input class="seek" type="range" min="0" max="1" value="0" aria-label="Position">`, rem = html`<button class="rem" data-act="time-mode" title="Zwischen Restzeit und Gesamtlänge wechseln"></button>`;
  // Das Gerüst entsteht nur einmal. Danach ändert sich nur, was wirklich anders ist, sonst flackern Cover und Knöpfe bei jeder Meldung von Spotify.
  if (!$('.lcd', bar)) bar.innerHTML = html`<div class="ctl"></div><div class="lcd"><span class="idle">Plattenkiste</span><a class="lart" hidden></a><div class="lt" hidden><b></b><span></span><div class="bar"><time class="el"></time>${seek}${rem}</div></div></div>
      <div class="right-ctl">${volBar()}<a class="icon" href="#/queue" aria-label="Warteschlange">${I.queue}</a><span class="lstar"></span>${b('lyrics', I.text, 'Songtext')}${b('radio', I.radio, 'Radio zu diesem Titel')}${b('devices', I.device, 'Gerät wählen')}</div>`;
  if (!t && !f) now.innerHTML = ''; else if (!$('.np', now)) now.innerHTML = html`<div class="bg"></div><button class="grab" data-act="now-close" aria-label="Schließen"><i></i></button>
      <div class="np"><div class="big"></div><div class="tih"><div class="ti"></div><span class="nstar"></span><button class="icon" data-act="now-menu" aria-label="Mehr">${I.more}</button></div>${seek}<div class="times"><time class="el"></time>${rem}</div><div class="ctl"></div>${volBar()}<div class="npf"><button class="dev" data-act="lyrics" aria-label="Songtext">${I.text}</button><button class="dev" data-act="radio" aria-label="Radio zu diesem Titel">${I.radio}</button><button class="dev wo" data-act="devices">${I.device}<span></span></button><a class="dev" href="#/queue" aria-label="Warteschlange">${I.queue}</a></div></div>`;
  const m = $('#mini'); if (!$('.mart', m)) m.innerHTML = html`<span class="mart"></span><span class="mt"></span><i data-act="toggle" role="button" aria-label="Wiedergabe oder Pause"></i><i data-act="next" role="button" aria-label="Weiter">${I.next}</i>`;
  m.hidden = !t && !f; for (const [k, y] of [['has-track', t || f], ['funkt', f], ['live', f?.live]]) document.body.classList.toggle(k, !!y);
  for (const x of [$('.lart', bar), $('.big', now), $('.mart', m)]) x?.classList.toggle('slogo', !!f?.logo);
  redraw($('.ctl', bar), ctl); $('.idle', bar).hidden = !!(t || f); $('.lart', bar).hidden = $('.lt', bar).hidden = !t && !f; $('[data-act=devices]', bar).classList.toggle('on', !!player.device && !P.here() && !P.eigenAn());
  if (f) {
    const img = f.bild, st = f.track ? trackStar(f.track) : Fu.stern(f.merk, f.name), unter = html`${f.zeile}${f.zeile && f.von ? ' · ' : ''}${f.von ? html`<a href="${f.url}">${f.von}</a>` : ''}`;
    setArt($('.lart', bar), img); $('.lart', bar).href = f.url; redraw($('.lt b', bar), html`${f.titel}`); redraw($('.lt span', bar), html`${f.live ? html`<i class="liv">Live</i>` : ''}${unter}`);
    setArt($('.big', now), img); $('.big', now).classList.toggle('paused', !an); $('.bg', now).dataset.src = $('.bg', now).style.backgroundImage = '';
    redraw($('.ti', now), html`<a href="${f.url}">${f.titel}</a><div>${unter}</div>`); redraw($('.ctl', now), ctl); redraw($('.nstar', now), html`${st}`); redraw($('.lstar', bar), html`${st}`);
    setArt($('.mart', m), img); redraw($('.mt', m), html`<b>${f.titel}</b><small>${f.live ? 'Live · ' : ''}${f.zeile || f.von}</small>`); redraw($('[data-act=toggle]', m), html`${pp}`);
    if (!wide.matches) farbe(img).then(c => { if (!funk.on) return; nowCol = c; now.style.setProperty('--np', c); if (now.classList.contains('open') && !now.classList.contains('zieht')) streifen(c); });
    document.querySelectorAll('.seek').forEach(s => { if (!s.classList.contains('dragging')) s.max = funk.ms || 1; });
  } else if (t) {
    const img = artNow(t), album = '#/album/' + t.album.id;
    setArt($('.lart', bar), img); $('.lart', bar).href = album; redraw($('.lt b', bar), html`${t.name}`); redraw($('.lt span', bar), html`${artistLinks(t.artists)} – <a href="${album}">${t.album.name}</a>`);
    setArt($('.big', now), img); $('.big', now).classList.toggle('paused', !player.playing); const bg = img.startsWith('https://') ? `url("${encodeURI(img)}")` : ''; if ($('.bg', now).dataset.src !== bg) { $('.bg', now).dataset.src = bg; $('.bg', now).style.backgroundImage = bg; }
    redraw($('.ti', now), html`<a href="${album}">${t.name}</a><div>${artistLinks(t.artists)}</div>`); redraw($('.ctl', now), ctl); const st = trackStar(nowTrack()); redraw($('.nstar', now), st); redraw($('.lstar', bar), st); redraw($('.npf [data-act=devices] span', now), html`${player.device?.name || 'Gerät wählen'}`);
    setArt($('.mart', m), img); redraw($('.mt', m), html`<b>${t.name}</b><small>${t.artists.map(a => a.name).join(', ')}</small>`); if (!wide.matches) farbe(img).then(c => { if (lastArt.img !== img) return; nowCol = c; now.style.setProperty('--np', c); if (now.classList.contains('open') && !now.classList.contains('zieht')) streifen(c); }); redraw($('[data-act=toggle]', m), html`${pp}`);
    document.querySelectorAll('.seek').forEach(s => { if (!s.classList.contains('dragging')) s.max = t.ms || 1; });
  }
  if (lastUri !== t?.uri) { lastUri = t?.uri; if (route[0] === 'queue') openQueue(); if (route[0] === 'lyrics') render(true); }
  drawVol(); watchNeedle(); paint(); Fu.malen();
  tick();
}
/** Zeigt in Listen, auf Covern und Knöpfen, was gerade läuft */
const ctxNow = c => !!c && !!player.track && (c === player.context || c === albUri(player.track.album.id));
function paint() {
  document.body.classList.toggle('paused', !(funk.on ? funk.playing : player.playing));
  // Je Liste gilt nur die sicherste Übereinstimmung, sonst leuchten „Song“ und „Song (Live)“ zusammen
  const boxes = new Map(), here = route[0] === 'album' && (lib.byId.get(route[1]) || L.peek(route[1]));
  document.querySelectorAll('.track, .offw').forEach(x => { const t = x.dataset.name === undefined ? TR.get(x.dataset.uri) : here && { uri: '', name: x.dataset.name, artists: artistNames(here), album: here }, n = howNow(t), k = x.parentNode; (boxes.get(k) || boxes.set(k, []).get(k)).push([x, n]); });
  boxes.forEach(l => { const top = Math.max(...l.map(x => x[1])); l.forEach(([x, n]) => x.classList.toggle('on', n > 0 && n === top)); });
  document.querySelectorAll('.card[data-album]').forEach(x => x.classList.toggle('now', albumNow(x.dataset.album)));
  document.querySelectorAll('[data-act=weiter]').forEach(b => {
    const now = albumNow(b.closest('[data-album]').dataset.album); if (b.classList.contains('pill')) { b.hidden = now; return; }
    const s = now && player.playing ? 'an' : ''; if ((b.dataset.state || '') !== s) { b.dataset.state = s; b.innerHTML = s ? I.pause : I.play; }
  });
  document.querySelectorAll('.neuz').forEach(x => { const on = albumNow(x.dataset.album), b = $('[data-act=neu-play]', x), s = on && player.playing ? 'an' : ''; x.classList.toggle('on', on); if (b && (b.dataset.state || '') !== s) { b.dataset.state = s; b.innerHTML = s ? I.pause : I.play; } });
  document.querySelectorAll('.pills [data-act=play][data-shuffle="0"]').forEach(b => {
    const s = (ctxNow(b.dataset.ctx) || albumNow(b.closest('.hero')?.dataset.album)) && player.playing ? 'an' : ''; if ((b.dataset.state || '') === s) return;
    b.dataset.state = s; b.innerHTML = s ? html`${I.pause}Pause` : html`${I.play}Wiedergabe`;
  });
}
function tick() {
  const p = funk.on ? funk.pos : P.position(), ms = funk.on ? funk.ms : player.track?.ms || 0;
  document.querySelectorAll('.seek').forEach(s => { if (!s.classList.contains('dragging')) s.value = p; s.style.setProperty('--p', (s.value / (ms || 1) * 100) + '%'); });
  document.querySelectorAll('time.el').forEach(e => { const d = e.parentNode.querySelector('.seek.dragging') || $('#now .seek.dragging'); e.textContent = time(d ? +d.value : p); });
  St.lyTick();
  document.querySelectorAll('.rem').forEach(e => { e.textContent = prefs.restTime ? '-' + time(ms - p) : time(ms); });
}
setInterval(() => { if (player.playing && !funk.on && !document.hidden) tick(); }, 500);
let nowCol = '';
let stripT = 0;
/** Der Streifen mit der Uhrzeit trägt die Farbe des Players nur, solange der ihn wirklich bedeckt: beim Öffnen erst, wenn er oben ankommt, beim Wegziehen sofort nicht mehr */
function strip() { clearTimeout(stripT); const n = $('#now'); if (wide.matches || !n?.classList.contains('open') || n.classList.contains('zieht')) return streifen(''); stripT = setTimeout(() => streifen(nowCol || GRAU), 300); }
function showNow(on) { const n = $('#now'); if (!n || n.classList.contains('open') === !!on) return; n.classList.toggle('open', on); n.inert = !on; strip(); }
let dragT = 0;
/** Player hängt am Finger: runde Ecken, dahinter die Seite */
function dragNow(on) { const n = $('#now'); clearTimeout(dragT); if (on) { n.classList.add('zieht'); return strip(); } dragT = setTimeout(() => { n.classList.remove('zieht'); }, 380); if (n.classList.contains('open')) { clearTimeout(stripT); stripT = setTimeout(() => { if (n.classList.contains('open')) streifen(nowCol || GRAU); }, 300); } }

/** Leiste beim Reinhören: welcher Titel gerade angespielt wird */
onNeedle(() => {
  let b = $('#needle'); if (!needle.on) { b?.remove(); if (route[0] === 'dig' || (route[0] === 'album' && idle())) render(true); return; }
  if (!b) { b = document.createElement('div'); b.id = 'needle'; app.append(b); if (route[0] === 'dig' || (route[0] === 'album' && idle())) render(true); }
  morph(b, html`<span><b>${needle.list[needle.i]?.name || ''}</b><small>${needle.i + 1} von ${needle.list.length} aus ${needle.name}</small></span><button data-act="needle-keep">Ganz hören</button><button class="icon" data-act="needle-next" aria-label="Nächsten Titel anspielen">${I.next}</button><button class="icon" data-act="needle-stop" aria-label="Reinhören beenden">${I.close}</button>`);
});
// ---------- Menüs und Dialoge ----------
const menu = $('#menu'), dlg = $('#dlg'); if (!wide.matches) dlg.setAttribute('autofocus', '');
let actions = [], opener;
function openMenu(x, y, items) {
  if (menu.hidden) opener = document.activeElement;
  actions = items.filter(Boolean);
  menu.innerHTML = html`${actions.map((a, i) => a === '-' ? html`<hr>` : a.title ? html`<h4>${a.title}</h4>` : a.vol ? volBar() : a.grob ? html`<div class="gmenu">${grobMenu()}</div>` : a.note ? html`<p>${a.note}</p>` : html`<button role="menuitem" data-i="${i}" class="${a.red ? 'red' : ''}">${a.t}${a.on ? I.check : ''}</button>`)}`;
  menu.hidden = false;
  if (wide.matches) { const r = menu.getBoundingClientRect(); menu.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; menu.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px'; }
  else menu.removeAttribute('style');
  drawVol();
  $('button', menu)?.focus({ preventScroll: true });
}
function closeMenu() { if (menu.hidden) return; menu.hidden = true; opener?.focus?.({ preventScroll: true }); }
menu.addEventListener('click', e => { const gr = e.target.closest('[data-grob]'); if (gr) { e.stopPropagation(); guard(async () => { await setGrob(gr.dataset.grob); const box = $('.gmenu', menu); if (box) morph(box, grobMenu()); }); return; } const b = e.target.closest('[data-i]'); if (!b) return; e.stopPropagation(); const a = actions[b.dataset.i], r = menu.getBoundingClientRect(); closeMenu(); guard(() => a.do(r.left, r.top)); });
menu.addEventListener('keydown', e => { const b = [...menu.querySelectorAll('button')], i = b.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus(); } });

function ask(title, { value, text, ok = 'Fertig', no = 'Abbrechen', red } = {}) {
  dlg.innerHTML = html`<form method="dialog"><h3>${title}</h3>${text ? html`<p>${text}</p>` : ''}${value !== undefined ? html`<input name="v" value="${value}" maxlength="80" required autocomplete="off" aria-label="${title}">` : ''}<div class="btns"><button type="button" data-act="dlg-cancel">${no}</button><button class="ok ${red ? 'red' : ''}" value="ok">${ok}</button></div></form>`;
  dlg.returnValue = ''; dlg.showModal(); $('input', dlg)?.select();
  return new Promise(res => dlg.addEventListener('close', () => res(dlg.returnValue === 'ok' ? ($('input', dlg)?.value.trim() || value === undefined) : null), { once: true }));
}
/** Frage mit mehreren Antworten: [[Wert, Text, Klasse]]. '' heißt abgebrochen */
function wahlDlg(title, text, l, no = 'Abbrechen') {
  dlg.innerHTML = html`<form method="dialog"><h3>${title}</h3><p>${text}</p><div class="btns vier"><button value="">${no}</button>${l.map(([v, t, c]) => html`<button class="${c === 'red' ? 'rot' : c || ''}" value="${v}">${t}</button>`)}</div></form>`;
  dlg.returnValue = ''; dlg.showModal(); return new Promise(res => dlg.addEventListener('close', () => res(dlg.returnValue), { once: true }));
}
/** Wie bei Spotify: startet etwas Neues und es ist noch etwas eingereiht, entscheidet der Nutzer */
Q.askBefore(n => {
  dlg.innerHTML = html`<form method="dialog"><h3>Warteschlange leeren?</h3><p>${n === 1 ? 'Dort wartet noch ein Titel.' : `Dort warten noch ${n} Titel.`} Behältst du sie, ${n === 1 ? 'kommt er' : 'kommen sie'} gleich nach diesem Song dran.</p><div class="btns"><button value="keep">Behalten</button><button class="ok" value="clear">Leeren</button></div></form>`;
  dlg.returnValue = ''; dlg.showModal(); return new Promise(res => dlg.addEventListener('close', () => { P.prime(); res(dlg.returnValue); }, { once: true }));
});
/** iPhone: Spotify ist nicht wach. Das Öffnen braucht einen echten Tipp, danach startet die Musik bei der Rückkehr. */
P.onNeedApp(uri => {
  if (dlg.open) dlg.close();
  dlg.innerHTML = html`<form method="dialog"><h3>Spotify kurz öffnen</h3><p>Spotify schläft auf diesem iPhone. Öffne es einmal und komm hierher zurück, dann startet die Musik.</p><div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button type="button" class="ok" data-act="open-spotify" data-uri="${uri}">Spotify öffnen</button></div></form>`;
  dlg.showModal();
});
/** Dialog für die Regeln einer smarten Crate, mit laufender Vorschau */
function smartDialog(p) {
  const r = p ? S.decode(p.desc) : S.EMPTY, gs = [...new Set([...r.genres, ...genreList().map(x => x[0])])];
  const opts = (cur, o) => o.map(([v, t]) => html`<option value="${v}" ${String(cur || '') === String(v) ? html`selected` : ''}>${t}</option>`);
  dlg.innerHTML = html`<form method="dialog" class="smart"><h3>${p ? 'Smarte Crate bearbeiten' : 'Neue smarte Crate'}</h3>
    <input name="name" value="${p ? S.smartName(p) : ''}" placeholder="Name, z. B. Jazz vor 1970" maxlength="80" required autocomplete="off" aria-label="Name">
    <fieldset><legend>Genres (keins = alle)</legend><div class="chips">${gs.map(g => html`<label><input type="checkbox" name="g" value="${g}" ${r.genres.includes(g) ? html`checked` : ''}><span>${g}</span></label>`)}</div></fieldset>
    <details ${r.sub.length + r.not.length ? html`open` : ''}><summary>Subgenres</summary><div class="pick"></div></details>
    <div class="frow"><label>Herkunft<select name="cc">${opts(r.cc, [['', 'Alle Länder'], ...countryList(), ...(r.cc && !countryList().some(c => c[0] === r.cc) ? [[r.cc, land(r.cc)]] : [])])}</select></label><label>Besitz<select name="own">${opts(r.own, S.OWN)}</select></label></div>
    <div class="frow"><label>Jahr von<input name="from" type="number" inputmode="numeric" min="1900" max="2100" value="${r.from || ''}" placeholder="egal"></label><label>bis<input name="to" type="number" inputmode="numeric" min="1900" max="2100" value="${r.to || ''}" placeholder="egal"></label></div>
    <div class="frow"><label>Art<select name="kind">${opts(r.kind, [['', 'Alle'], ['Album', 'Alben'], ['EP', 'EPs'], ['Single', 'Singles'], ['Compilation', 'Compilations']])}</select></label><label>Hinzugefügt<select name="days">${opts(r.days, [['', 'Egal wann'], [30, 'Letzte 30 Tage'], [90, 'Letzte 90 Tage'], [365, 'Letztes Jahr']])}</select></label></div>
    <div class="frow"><label>Favoriten<select name="fav">${opts(r.fav, [['', 'Egal'], ['artists', 'Nur von Lieblingskünstlern'], ['alben', 'Nur Lieblingsalben']])}</select></label><label>Bewertung<select name="stars">${opts(r.stars, [['', 'Egal'], [3, 'Ab 3 Sternen'], [4, 'Ab 4 Sternen'], [5, '5 Sterne']])}</select></label></div>
    <p class="live" aria-live="polite"></p><div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button class="ok" value="ok">${p ? 'Sichern' : 'Anlegen'}</button></div></form>`;
  const f = $('form', dlg), subs = S.toSubs(r);
  const rules = () => { const d = new FormData(f); return { genres: d.getAll('g'), from: +d.get('from') || 0, to: +d.get('to') || 0, kind: d.get('kind'), days: +d.get('days') || 0, fav: d.get('fav'), stars: +d.get('stars') || 0, cc: d.get('cc'), own: d.get('own'), sub: Object.keys(subs).filter(k => subs[k] > 0), not: Object.keys(subs).filter(k => subs[k] < 0) }; };
  const live = () => { $('.live', dlg).textContent = `Passt gerade: ${nAlb(S.matching(rules(), kindOf).length)}`; };
  f.addEventListener('input', live); subPicker($('.pick', dlg), subs, live); live();
  dlg.returnValue = ''; dlg.showModal();
  return new Promise(res => dlg.addEventListener('close', () => { const name = f.elements.name.value.trim(); res(dlg.returnValue === 'ok' && name ? { name, rules: rules() } : null); }, { once: true }));
}
async function editSmart(p) {
  const x = await smartDialog(p); if (!x) return;
  const q = await S.saveSmart(p, x.name, x.rules);
  if (route[1] === q.id) render(true); else location.hash = '#/smart/' + q.id;
}
async function neuePlaylist() { const n = await ask('Neue Playlist', { value: '', ok: 'Anlegen' }); if (!n) return; const p = await L.createList(n, ''); location.hash = '#/playlist/' + p.id; render(true); }
async function newCrate(albumId) {
  const name = await ask('Neue Crate', { value: '', ok: 'Anlegen' }); if (!name) return;
  const p = await L.createCrate(name);
  if (albumId) await put(p, albumId); else location.hash = '#/crate/' + p.id;
  render(true);
}
// ---------- Offline: eine Crate, die Spotify aufs Gerät lädt. Selbst laden kann die App nichts, das darf nur Spotify. ----------
const OFFLINE = 'Offline', offCrate = () => L.crates().find(c => L.crateName(c) === OFFLINE), offHit = (c, a) => c && a && L.crateAlbums(c).find(x => L.sameAlbum(x, a)), isOffline = id => !!offHit(offCrate(), lib.byId.get(id) || L.peek(id));
let offMaking = null;
/** Erklärt den einen Handgriff in Spotify. Danach hält Spotify die Playlist selbst aktuell. */
async function offlineHow(p, name = p.name) {
  localStorage.setItem('pk.offline', '1');
  if (await ask('Fürs Flugzeug laden', { text: `Herunterladen darf nur die Spotify-App selbst. Öffne die Playlist „${name}“ dort auf dem Gerät, das mitfliegt, und tippe auf den Pfeil nach unten. Das machst du nur einmal, spätere Änderungen holt Spotify im WLAN nach. Ohne Netz hörst du sie dann in der Spotify-App.`, ok: 'In Spotify öffnen', no: 'Später' })) location.href = p.uri;
}
async function addOffline(ids) {
  const c = offCrate() || await (offMaking ||= L.createCrate(OFFLINE).finally(() => { offMaking = null; })); let n = 0;
  for (const id of ids) if (await L.addToCrate(c, id)) n++;
  toast(n ? (ids.length === 1 ? 'Liegt in „Offline“' : `${nAlb(n)} in „Offline“ gelegt`) : 'Liegt schon in „Offline“'); await render(true);
  if (n && !localStorage.getItem('pk.offline')) await offlineHow(c);
}
async function toggleOffline(id) { const c = offCrate(), x = offHit(c, await L.meta(id)); if (!x) return addOffline([id]); await L.removeFromCrate(c, x.id); toast('Aus „Offline“ genommen'); render(true); }
const offlineBar = p => L.crateName(p) === OFFLINE ? html`<div class="offbar">${I.load}<p><b>Für unterwegs.</b> Einmal in Spotify öffnen und dort auf den Pfeil nach unten tippen. Neues lädt Spotify im WLAN nach, im Flugzeug spielst du die Alben dort ab. <a class="link" href="${p.uri}">In Spotify öffnen</a></p></div>` : '';
async function put(p, id) { const ok = await L.addToCrate(p, id); toast(ok ? `Zu „${L.crateName(p)}“ hinzugefügt` : 'Ist schon in dieser Crate'); render(true); }
const crateMenu = (id, x, y) => openMenu(x, y, [{ title: 'Zu Crate hinzufügen' }, ...L.crates().map(c => ({ t: L.crateName(c), do: () => put(c, id) })), '-', { t: 'Neue Crate …', do: () => newCrate(id) }]);
// Zu Playlist, Warteschlange, Teilen: gleich für Titel, Alben und Mehrfachauswahl
const tracksOf = async ids => { const out = []; for (const id of ids) out.push(...await L.albumTracks(id)); return out; };
const nTit = n => `${n} Titel`;
async function toPlaylist(p, get) { const t = await get(), n = await L.addTracks(p, t); toast(n ? `${nTit(n)} zu „${p.name}“ hinzugefügt${n < t.length ? `, ${t.length - n} schon drin` : ''}` : 'Alles schon in dieser Playlist'); if (route[1] === p.id) render(true); else drawSide(); }
const playlistMenu = (get, x, y) => openMenu(x, y, [{ title: 'Zu Playlist hinzufügen' }, ...L.ownPlaylists().map(p => ({ t: p.name, do: () => toPlaylist(p, get) })), '-', { t: 'Neue Playlist …', do: async () => { const n = await ask('Neue Playlist', { value: '', ok: 'Anlegen' }); if (n) await toPlaylist(await L.createList(n, ''), get); } }]);
async function toQueue(t, next) { toast(await Q.enqueue(t, next) ? (t.length === 1 ? 'In der Warteschlange' : `${nTit(t.length)} in der Warteschlange`) : 'Wiedergabe gestartet'); }
const queueItems = get => [Q.queue.managed && { t: 'Als Nächstes spielen', do: async () => toQueue(await get(), true) }, { t: 'Zur Warteschlange hinzufügen', do: async () => toQueue(await get()) }];
const webUrl = uri => 'https://open.spotify.com/' + uri.split(':').slice(1).join('/');
/** Weiter zum Spotify-Login. In der Mac-App läuft er im Browser, das Fenster wartet so lange */
async function enter() { Ei.open(''); shell(); await sp.login(); if (IS_APP) toast('Bestätige die Anmeldung im Browser.'); }
async function copy(text, ok = 'Kopiert') { await navigator.clipboard.writeText(text); toast(ok); }
async function share(title, uri, text) {
  const url = uri && webUrl(uri);
  if (IS_APP) return window.webkit.messageHandlers.pk.postMessage({ cmd: 'share', text: text || url });
  if (!navigator.share) return copy(text || url);
  try { await navigator.share(text ? { title, text } : { title, url }); } catch (e) { if (!['AbortError', 'InvalidStateError'].includes(e.name)) throw e; }
}
const crateText = (name, as) => `${name}\n\n${as.map(a => `${artistNames(a)} – ${a.name}\n${webUrl(a.uri)}`).join('\n\n')}`;
function trackMenu(t, x, y, list, at = -1) {
  const get = async () => [t], p = list && lib.playlists.find(k => k.id === list);
  const main = typeof t.artists === 'string' ? t.artists.split(', ')[0] : '';
  openMenu(x, y, [{ t: favT.has(L.trackKey(t.artists || '', t.name)) ? 'Aus den Lieblingstiteln entfernen' : 'Zu den Lieblingstiteln', do: () => favTrack(t) }, { t: 'Radio zu diesem Titel', do: () => startRadio(main, t.aid, t.name, t.uri) }, /^spotify:track:\w{22}$/.test(t.uri || '') && prefs.tempo !== false && { t: 'Was passt dazu? (Tempo, Tonart)', do: () => { TR.set(t.uri, t); location.hash = '#/dj/mix/' + t.uri.split(':')[2]; } }, ...queueItems(get), !E.istEigen(t.uri) && { t: 'Zu Playlist hinzufügen …', do: (mx, my) => playlistMenu(get, mx, my) }, p && { t: 'Aus dieser Playlist entfernen', do: async () => { await L.removeTrack(p, t.uri, plSort.get(p.id) ? -1 : at); render(true); } }, '-',
    t.album?.id && { t: 'Zum Album', do: () => { location.hash = '#/album/' + t.album.id; } }, t.album?.id && { t: 'Album zu Crate hinzufügen …', do: (mx, my) => crateMenu(t.album.id, mx, my) }, '-',
    { t: 'Kaufen: Bandcamp', do: () => openWeb('https://bandcamp.com/search?' + new URLSearchParams({ q: `${main} ${t.name}`, item_type: 't' })) }, { t: 'Kaufen: Beatport', do: () => openWeb('https://www.beatport.com/search?' + new URLSearchParams({ q: `${main} ${t.name}` })) }, '-',
    { t: 'In welcher NTS-Sendung lief das?', do: () => { location.hash = '#/sendungen/suche/' + encodeURIComponent(`${main} ${t.name.replace(/\s*[([].*$|\s+-\s.*$/, '')}`); } }, !E.istEigen(t.uri) && { t: 'Teilen …', do: () => share(t.name, t.uri) }, !E.istEigen(t.uri) && { t: 'Link kopieren', do: () => copy(webUrl(t.uri)) }]);
}
// ---------- Mehrfachauswahl ----------
function drawSel() {
  let b = $('#selbar'); if (!sel) { b?.remove(); return; }
  if (!b) { b = document.createElement('div'); b.id = 'selbar'; app.append(b); }
  b.innerHTML = html`<span>${sel.size ? nAlb(sel.size) : 'Alben antippen'}</span><button data-act="sel-all">Alle</button>${route[0] === 'shelf' ? html`<button data-act="sel-rein" ${[...sel].some(id => lib.byId.get(id)?.still) ? '' : html`disabled`}>${I.plus}<em>Mediathek</em></button>` : ''}<button data-act="sel-crate" ${sel.size ? '' : html`disabled`}>${I.crate}<em>Crate</em></button><button data-act="sel-playlist" ${sel.size ? '' : html`disabled`}>${I.list}<em>Playlist</em></button><button data-act="sel-drop" class="red" ${sel.size ? '' : html`disabled`} aria-label="Aus Mediathek entfernen" title="Aus Mediathek entfernen">${I.bin}</button><button data-act="sel-more" ${sel.size ? '' : html`disabled`} aria-label="Mehr">${I.more}</button><button data-act="select" aria-label="Auswahl beenden">${I.close}</button>`;
}
function pickCard(c, range) {
  const id = c.dataset.album, cards = [...document.querySelectorAll('#view .card[data-album]')];
  if (range && selAnchor) { const ids = cards.map(k => k.dataset.album), [a, b] = [ids.indexOf(selAnchor), cards.indexOf(c)].sort((m, n) => m - n); if (a >= 0) ids.slice(a, b + 1).forEach(k => sel.add(k)); }
  else if (sel.has(id)) sel.delete(id); else sel.add(id);
  selAnchor = id; paintSel();
}
function paintSel() { document.body.classList.toggle('selecting', !!sel); document.querySelectorAll('#view .card[data-album]').forEach(k => k.classList.toggle('sel', !!sel?.has(k.dataset.album))); drawSel(); }
async function bulk(ids, label, f) { let i = 0; try { for (const id of ids) { if (ids.length > 1) toast(`${label}: ${++i} von ${ids.length}`); await f(id); } } finally { sel = null; await render(true); } toast('Fertig'); }
const bulkCrate = (ids, x, y) => openMenu(x, y, [{ title: `${nAlb(ids.length)} zu Crate hinzufügen` }, ...L.crates().map(c => ({ t: L.crateName(c), do: () => bulk(ids, 'Crate', id => L.addToCrate(c, id)) })), '-', { t: 'Neue Crate …', do: async () => { const n = await ask('Neue Crate', { value: '', ok: 'Anlegen' }); if (n) { const c = await L.createCrate(n); await bulk(ids, 'Crate', id => L.addToCrate(c, id)); } } }]);
// ---------- Sortieren per Ziehen, Maus und Finger ----------
document.addEventListener('pointerdown', e => {
  const g = e.target.closest?.('.grip'); if (!g) return;
  e.preventDefault();
  const row = g.closest('.track'), box = row.closest('[data-sort]'), v = $('#view'), from = +row.dataset.i; let to = from, y = e.clientY, raf;
  row.classList.add('moving');
  const mark = () => {
    const r = v.getBoundingClientRect(); if (y < r.top + 60) v.scrollTop -= 9; else if (y > r.bottom - 90) v.scrollTop += 9;
    box.querySelectorAll('.ins,.insa').forEach(k => k.classList.remove('ins', 'insa'));
    const rows = [...box.querySelectorAll('.track[data-i]:not([data-i=""])')]; let lo = 0, hi = rows.length;
    while (lo < hi) { const m = (lo + hi) >> 1, b = rows[m].getBoundingClientRect(); if (y > b.top + b.height / 2) lo = m + 1; else hi = m; }
    to = lo; (rows[to] ? rows[to].classList.add('ins') : rows.at(-1)?.classList.add('insa'));
    raf = requestAnimationFrame(mark);
  };
  raf = requestAnimationFrame(mark);
  const mv = k => { y = k.clientY; }, end = k => {
    cancelAnimationFrame(raf); removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    row.classList.remove('moving'); box.querySelectorAll('.ins,.insa').forEach(q => q.classList.remove('ins', 'insa'));
    if (k.type === 'pointercancel' || to === from || to === from + 1) return;
    guard(async () => { if (box.dataset.sort === 'queue') return Q.moveQueue(from, to); if (box.dataset.sort === 'home') return moveHome(from, to); const w = L.moveTrack(lib.playlists.find(p => p.id === box.dataset.id), from, to); render(true); try { await w; } finally { render(true); } });
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
});

const genreMenu = (a, x, y) => openMenu(x, y, [{ title: 'Genre' }, ...MAIN.map(g => ({ t: g, on: genres.of(a) === g, do: async () => { await genres.set(a.id, g); render(true); } })), '-', { t: 'Eigenes Genre …', do: async () => { const g = await ask('Eigenes Genre', { value: '' }); if (g) { await genres.set(a.id, g); render(true); } } }, genres.overrides[a.id] && { t: 'Automatisch bestimmen', do: async () => { await genres.set(a.id, null); render(true); } }]);
const mixed = l => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const uriOf = async a => a.uri || 'spotify:album:' + await L.realId(a.id);
/** Album spielen. Alben aus offenen Quellen laufen über ihre Titelnummern, erst wenn die fehlen, wird bei Spotify gesucht. */
async function playAlbum(id, shuffle) {
  const a = await L.meta(id), real = L.linked(id); if (a.uri || real) return P.play(a.uri || 'spotify:album:' + real, { shuffle });
  const free = await L.freeId(id); if (free) return P.play('spotify:album:' + free, { shuffle });
  const x = await L.openAlbum(id), u = x.tracks.filter(t => t.uri).map(t => t.uri);
  if (u.length && u.length >= x.tracks.length * 0.7) return P.playList(shuffle ? mixed(u) : u);
  try { return await P.play('spotify:album:' + await L.realId(id), { shuffle }); } catch (e) { if (!u.length || !soft(e)) throw e; toast('Einige Titel fehlen gerade, der Rest spielt.'); return P.playList(shuffle ? mixed(u) : u); }
}
/** Nummer, unter der ein Album gespeichert ist: Kataloge führen es unter einer eigenen */
const savedAs = id => L.saved(id) ? id : L.saved(L.linked(id)) ? L.linked(id) : '';
async function toggleSave(id) {
  id = savedAs(id) || id;
  if (!L.saved(id)) { const a = await L.meta(id), o = L.ownedBy(a.artists[0]?.name || '', a.name); if (o && !await ask('Das Album hast du schon', { text: `„${o.name}“${o.year ? ` von ${o.year}` : ''} mit ${nTit(o.total)} ist in deiner Mediathek. Diese Ausgabe trotzdem dazu?`, ok: 'Hinzufügen' })) return; }
  if (L.saved(id) && !await ask('Aus Mediathek entfernen?', { text: E.istEigen(id) ? 'Die Dateien bleiben. Du findest das Album weiter unter Sammlung, Dateien.' : 'Das Album verschwindet auch aus deiner Spotify-Mediathek.', ok: 'Entfernen', red: true })) return;
  toast(await L.toggleSaved(id) ? 'Zur Mediathek hinzugefügt' : 'Aus der Mediathek entfernt'); render(true); fillGenres(lib.albums, genreTick);
}
async function needleOn(id) { P.prime(); Da.ende(); toast('Ich spiele jedes Stück kurz an'); const a = await L.openAlbum(id); if (!a.tracks.length) throw new Error('Zu diesem Album habe ich keine Titelliste gefunden.'); await startNeedle(a, a.uri || await uriOf(a), id); render(true); }
/** Zum Abschnitt „Kaufen“ auf der Albumseite, auch von anderen Seiten aus */
function buyGo(id) { folds.add('kauf' + id); const go = (n = 0) => { const d = $(`[data-fold="kauf${id}"]`); if (d) ACT.buy({ dataset: { id } }); else if (n < 40) setTimeout(go, 150, n + 1); }; if (route[0] !== 'album' || route[1] !== id) location.hash = '#/album/' + id; go(); }
async function albumMenu(id, x, y, crate) {
  const a = await L.meta(id), c = L.crates().find(k => k.id === crate);
  const eig = !!a.eigen, datei = L.dateiZu(a), sp = L.spotifyZu(a);
  const da = !D.kommt(a.date); // Angekündigtes lässt sich noch nicht abspielen
  openMenu(x, y, [da && { t: 'Wiedergabe', do: () => playAlbum(id) }, da && { t: 'Zufällig', do: () => playAlbum(id, true) }, datei && { t: `Aus deiner Datei spielen (${datei.ext.toUpperCase()})`, do: () => P.play(datei.uri) }, sp && { t: 'Über Spotify spielen', do: () => playAlbum(sp.id) }, da && { t: 'Reinhören', do: () => needleOn(id) }, { t: St.inLater(id) ? 'Von „Noch hören“ nehmen' : 'Noch hören', do: () => St.toggleLater(id) }, route[0] === 'home' && We.items().some(w => w.id === id) && { t: 'Aus „Weiterhören“ nehmen', do: async () => { await We.drop(id); render(true); toast('Kommt wieder, sobald du es hörst'); } }, a.artists[0]?.name && { t: `Radio zu ${a.artists[0].name}`, do: () => startRadio(a.artists[0].name, a.artists[0].id) }, ...(da ? queueItems(() => L.albumTracks(id)) : []), '-',
    da && !eig && { t: 'Zu Playlist hinzufügen …', do: (mx, my) => playlistMenu(() => L.albumTracks(id), mx, my) },
    { t: favB.has(id) ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen', do: () => fav('album', id) }, { t: 'Zu Crate hinzufügen …', do: (mx, my) => crateMenu(id, mx, my) }, da && !eig && { t: isOffline(id) ? 'Aus „Offline“ entfernen' : 'Offline hören', do: () => toggleOffline(id) }, c && L.crateName(c) !== OFFLINE && { t: `Aus „${L.crateName(c)}“ entfernen`, do: async () => { await L.removeFromCrate(c, id); render(true); } },
    E.kannAendern(a) && { t: 'Angaben ändern …', do: () => Ab.aendern(a.id) }, { t: 'Genre ändern …', do: (mx, my) => genreMenu(a, mx, my) }, { t: 'Subgenres …', do: () => editSubs([a]) }, { t: 'Besitz: Vinyl, CD, Datei …', do: (mx, my) => ownMenu(a, mx, my) }, { t: W.connected() && W.wished(a) ? 'Von der Vinyl-Wunschliste nehmen' : 'Auf die Vinyl-Wunschliste', do: () => toggleWish(a) }, { t: 'Kaufen …', do: () => buyGo(id) }, { t: 'Auf Bandcamp suchen', do: () => bandcamp(a) }, { t: 'Auf Discogs suchen', do: () => openWeb(V.searchUrl(a.artists[0]?.name, a.name)) }, '-',
    a.label && { t: 'Zum Label', do: () => { location.hash = '#/label/' + encodeURIComponent(a.label); } },
    a.artists[0]?.name && { t: 'Zum Künstler', do: () => { location.hash = artistUrl(a.artists[0]); } }, !eig && { t: 'Teilen …', do: async () => share(a.name, await uriOf(a)) }, !eig && { t: 'Link kopieren', do: async () => copy(webUrl(await uriOf(a))) }, !eig && { t: 'In Spotify öffnen', do: async () => { location.href = await uriOf(a); } }, IS_APP && a.eigen?.f && { t: 'Im Finder zeigen', do: () => W.reveal(a.tracks.find(t => t.wo.f).wo.f) }, '-',
    route[0] === 'releases' && { t: 'Ausblenden', do: async () => { await D.markSeen([id]); render(true); } },
    eig && { t: a.still ? 'Zur Mediathek hinzufügen' : 'Aus Mediathek entfernen', red: !a.still, do: () => toggleSave(id) },
    eig ? a.still && { t: 'Hier ausblenden', do: async () => { await E.verstecke(id); toast('Ausgeblendet. Die Dateien bleiben, wo sie sind'); if (route[0] === 'album') location.hash = '#/shelf'; else render(true); } } : savedAs(id) ? { t: 'Aus Mediathek entfernen', red: true, do: () => toggleSave(id) } : { t: 'Zur Mediathek hinzufügen', do: () => toggleSave(id) }]);
}
/** Einen Künstler ganz entfernen: alle Alben, das Folgen und den Stern */
let askedFollow = false;
async function dropArtist(id) {
  const e = L.inLibrary(id); if (!e) return; const as = L.shelf().filter(a => e.albums.includes(a)), n = as.length, few = as.slice(0, 5).map(a => `„${a.name}“`).join(', ') + (n > 5 ? ` und ${n - 5} ${n === 6 ? "weiteres" : "weitere"}` : ''), follows = lib.followed.some(a => e.ids.includes(a.id));
  if (!await ask(`${e.name} entfernen?`, { text: `${n ? `${nAlb(n)} ${n === 1 ? 'verschwindet' : 'verschwinden'} aus deiner Mediathek, auch bei Spotify: ${few}. ` : ''}${follows ? 'Du folgst diesem Künstler dann nicht mehr. ' : ''}Crates und Playlists bleiben, wie sie sind.`, ok: 'Entfernen', red: true })) return;
  const r = await L.dropArtist(id); toast(`${e.name} ist aus der Mediathek entfernt`); await render(true);
  if (r.rest && !askedFollow) { askedFollow = true; if (await ask('Auch bei Spotify entfolgen?', { text: `Hier ist ${e.name} weg. Damit du auch bei Spotify nicht mehr folgst, braucht die App einmal eine neue Erlaubnis. Danach geht das immer von selbst.`, ok: 'Erlauben' })) await sp.login(); }
}
function artistMenu(id, name, x, y) {
  const e = L.inLibrary(id); name = e?.name || name; const loose = id[0] === '~';
  openMenu(x, y, [{ title: name }, { t: 'Radio', do: () => startRadio(name, id) }, { t: favA.has(id) ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen', do: () => fav('artist', id, name) }, !loose && { t: L.folgt(id) ? 'Auf Spotify nicht mehr folgen' : 'Auf Spotify folgen', do: () => folgeKnopf(id, name) }, { t: 'In NTS-Sendungen suchen', do: () => { location.hash = '#/sendungen/suche/' + encodeURIComponent(name); } }, { t: 'Auf Discogs suchen', do: () => openWeb(V.searchUrl(name)) }, !loose && { t: 'Teilen …', do: () => share(name, 'spotify:artist:' + id) }, !loose && { t: 'Link kopieren', do: () => copy(webUrl('spotify:artist:' + id)) }, e && '-', e && { t: 'Aus Mediathek entfernen …', red: true, do: () => dropArtist(id) }]);
}
async function folgeKnopf(id, name) { const on = await L.toggleFolgen(id, name); toast(on ? `Du folgst ${name}, auch auf Spotify` : `Du folgst ${name} nicht mehr`); await render(true); }
async function dropAlbums(ids) {
  const mine = ids.filter(id => L.saved(id)); if (!mine.length) return toast('Davon ist nichts in deiner Mediathek.');
  const eig = mine.filter(E.istEigen), sp = mine.filter(id => !E.istEigen(id));
  if (await ask(`${nAlb(mine.length)} entfernen?`, { text: sp.length ? 'Sie verschwinden auch aus deiner Spotify-Mediathek.' : 'Die Dateien bleiben. Du findest die Alben weiter unter Sammlung, Dateien.', ok: 'Entfernen', red: true })) { if (eig.length) await L.aufnehmen(eig, false); await bulk(sp, 'Entfernen', id => L.toggleSaved(id)); }
}
async function fav(kind, id, name) { const on = await (kind === 'album' ? L.toggleFavAlbum : L.toggleFavArtist)(id, name); toast(on ? 'Zu Favoriten hinzugefügt' : 'Aus Favoriten entfernt'); await render(true); }
const tageText = n => n > 60 ? `${Math.floor(n / 30.4)} Monate` : n < 1 ? 'heute' : n < 2 ? 'einen Tag' : `${n} Tage`;
/** Neue Anmeldung bei Spotify. Wer dort angemeldet ist, muss nur bestätigen */
async function renew() { await Si.beiseite(sichUi).catch(e => console.warn(e.message)); await sp.login(); if (IS_APP) toast('Bestätige die Anmeldung im Browser.'); }
async function renewAsk() { const a = sp.anmeldung(); if (await ask('Spotify-Anmeldung', { text: `Sie gilt bis etwa ${new Date(a.bis).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}. Spotify beendet jede Anmeldung nach sechs Monaten. Du kannst jetzt schon verlängern, deine Sammlung bleibt dabei, wie sie ist.`, ok: 'Verlängern', no: 'Fertig' })) await renew(); }
async function folgenDlg() {
  const an = He.folgenAn(), n = an ? He.nochNicht().length : 0, wer = sp.may('user-follow-modify');
  const w = await wahlDlg('Künstlern automatisch folgen', !wer ? 'Dafür braucht die App einmal eine neue Erlaubnis von Spotify.' : `Wer in deiner Mediathek steht, dem folgst du auch auf Spotify. ${an ? n ? `${n === 1 ? 'Einer fehlt' : `${n} fehlen`} noch. Die App folgt höchstens 200 am Tag, sonst bremst Spotify.` : 'Gerade fehlt niemand.' : 'Das ist ausgeschaltet.'} Wem du selbst entfolgst, dem folgt die App nicht wieder.`, wer ? [an ? ['aus', 'Ausschalten', ''] : ['an', 'Einschalten', 'ok']] : [['neu', 'Erlauben', 'ok']], wer && an ? 'So lassen' : 'Abbrechen');
  if (w === 'neu') return renew(); if (!w) return; He.setzeFolgen(w === 'an'); toast(w === 'an' ? 'Die App folgt deinen Künstlern' : 'Ausgeschaltet. Wem du schon folgst, dem folgst du weiter.'); if (w === 'an') await He.folgeAllen(true);
}
/** Abmelden löscht den Speicher der App. Vorher kommt alles in eine Kopie, die nach der nächsten Anmeldung von selbst zurückkehrt */
async function abmelden() {
  const w = await wahlDlg('Abmelden?', 'Alben, Crates und Lieblingstitel bleiben in Spotify. Verlauf, Rückblick, Notizen und eigene Genres hebt die App als Kopie auf diesem Gerät auf und setzt sie wieder ein, sobald du dich neu anmeldest. Gib das Gerät jemand anderem nur mit „Alles löschen“.', [['alles', 'Alles löschen', 'red'], ['ok', 'Abmelden', 'ok']]); if (!w) return;
  if (w === 'ok') { try { await Si.beiseite(sichUi); } catch (e) { if (!await ask('Kopie klappt nicht', { text: `${e.message}. Ohne Kopie gehen Verlauf, Rückblick, Notizen und eigene Genres auf diesem Gerät verloren.`, ok: 'Trotzdem abmelden', red: true })) return; } await Si.sichere(sichUi, true).catch(() => {}); } else await Si.wegDamit().catch(() => {});
  sp.forget(); ['pk.discogs', 'pk.ticketmaster', 'pk.gesucht', 'pk.nas', 'pk.nas.ablage', 'pk.wolke', 'pk.wolke.neu', 'pk.dropbox', 'pk.dbx', 'pk.sicher', 'pk.ende', 'pk.seit', 'pk.pruef', 'pk.spaeter'].forEach(k => localStorage.removeItem(k)); await db.clear(); location.reload();
}
const sichUi = { html, toast, ask: (...x) => ask(...x), render: k => render(k), ago: t => ago(t), guard: f => guard(f), dlg: () => dlg, prefs, booking: { own: () => Bo.own(), restore: j => Bo.restore(j) }, nimmPrefs: p => { for (const k of ['home', 'zeilen', 'tempo', 'plSort', 'crSort', 'inSort', 'sort']) if (p[k] !== undefined && prefs[k] === undefined) prefs[k] = p[k]; savePrefs(); } };
const Sich = Si.sicherung(sichUi);

// ---------- Ereignisse ----------
let gefragt = 0;
async function guard(f) { try { await f(); } catch (e) { console.error(e); if (e.auth) { if (sp.abgelaufen() && !dlg.open && Date.now() - gefragt > 5000) { gefragt = Date.now(); if (await ask('Neu bei Spotify anmelden', { text: 'Deine Anmeldung ist abgelaufen, das macht Spotify alle sechs Monate. Einmal bestätigen, dann geht es weiter. Deine Sammlung ist noch da.', ok: 'Anmelden', no: 'Später' })) await renew().catch(x => toast(x.message)); } } else toast(e.message || 'Das hat nicht geklappt.'); } }
const ACT = {
  ...Dj.acts, ...Vo.acts, ...La.acts,
  'pl-sort': b => { plSort.set(b.dataset.id, b.dataset.v); editing = ''; render(true); }, 'pl-save': b => { const p = lib.playlists.find(x => x.id === b.dataset.id); return Dj.saveList(Dj.sorted(lib.items[p.id]?.items || [], plSort.get(p.id)), p.name); },
  login: () => sp.login(),
  setup: b => { Ei.open(b.dataset.v); shell(); $('main.login')?.scrollTo(0, 0); },
  'setup-copy': b => copy(b.dataset.v),
  'setup-login': () => { const id = Ei.readField(); if (!id) return; Ei.setId(id); Ei.newcomer(); return enter(); },
  'setup-default': () => { Ei.keepId(); Ei.newcomer(); return enter(); },
  help: () => { dlg.close(); openWeb(Ei.GUIDE + '#spotify'); }, 'update-now': () => Ei.restart(),
  second: () => { dlg.innerHTML = Ei.second(); dlg.returnValue = ''; dlg.showModal(); },
  retry: () => render(), back: () => history.length > 1 ? history.back() : (location.hash = '#/home'),
  play: b => {
    const { uri, ctx, shuffle: s } = b.dataset, row = b.closest('.track'), el = row || b;
    if (!uri && s !== '1' && albumNow(b.closest('.hero')?.dataset.album)) return P.toggle();
    if (!uri && !ctx) { P.prime(); b.classList.add('wait'); return playAlbum(b.closest('[data-album]').dataset.album, s === undefined ? undefined : s === '1').finally(() => b.classList.remove('wait')); }
    // Noch ein Klick auf das, was schon läuft: Pause und weiter
    if (uri ? row?.classList.contains('on') : s !== '1' && ctxNow(ctx)) return P.toggle();
    document.querySelectorAll('.wait').forEach(x => x.classList.remove('wait')); el.classList.add('wait');
    const kiste = !uri && L.crates().find(c => c.uri === ctx), inh = kiste ? L.crateAlbums(kiste) : [], vorher = inh.filter(a => a.eigen).flatMap(a => a.tracks.map(t => t.uri)), sh = s === undefined ? undefined : s === '1';
    return (vorher.length && inh.every(a => a.eigen) ? P.playList(sh ? mixed(vorher) : vorher) : P.play(ctx, { uri, shuffle: sh, ...(vorher.length && { vorher }) })).finally(() => el.classList.remove('wait'));
  },
  // Titelliste aus offenen Quellen: nach Position im Album, damit genau Spotifys Ausgabe läuft
  'play-at': b => { const row = b.closest('.track, .offw'), el = row || b; if (row?.classList.contains('on')) return P.toggle(); el.classList.add('wait'); return P.play(b.dataset.ctx, { at: +b.dataset.pos }).finally(() => el.classList.remove('wait')); },
  // Titel ohne bekannte Nummer: jetzt erst das Album bei Spotify nachschlagen
  'play-name': async b => {
    if (b.closest('.offw')?.classList.contains('on')) return P.toggle();
    P.prime(); b.classList.add('wait'); const id = route[1];
    try {
      const known = await L.freeId(id); let a; try { a = await wakeUp(id); } catch (e) { if (!known || !soft(e)) throw e; await P.playByName('spotify:album:' + known, b.dataset.name, +b.dataset.pos); if (route[1] === id && known !== id) reveal(id); return; } const n = AP.bare(b.dataset.name); let i = a.tracks.findIndex(x => AP.bare(x.name) === n); if (i < 0) i = a.tracks.findIndex(x => AP.bare(x.name).startsWith(n)); if (i < 0) throw new Error('Diesen Titel gibt es auf Spotify leider nicht.');
      await P.play(a.uri, a.tracks[i].uri ? { uri: a.tracks[i].uri } : { at: i }); if (route[1] === id) reveal(id);
    } catch (e) { if (!e.none && !soft(e)) throw e; const w = woke.get(id) || { n: 0 }; woke.set(id, w); if (e.none) w.none = true; else w.until = Math.max(e.until || 0, Date.now() + 15000); if (!$('#grey')) throw e; greyNote(id); $('#grey').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); const x = L.peek(id); if (x && !e.none) wake(id, x); }
    finally { b.classList.remove('wait'); }
  },
  'play-artist': async b => { P.prime(); const e = await C.artistEntry(b.dataset.name).catch(() => null), t = (e?.albums || []).flatMap(a => a.tracks.filter(x => x.uri)); if (!t.length) { if (b.dataset.ap) try { return await playAlbum(b.dataset.ap); } catch (e) { if (!e.none && !/nicht gefunden/.test(e.message)) throw e; } return startRadio(b.dataset.name, '~' + b.dataset.name); } return P.playList(mixed(t).slice(0, 60).map(x => x.uri)); },
  'titel-mehr': () => { titelMax.n += 60; if (found) found.draw(); else results(); },
  'more-search': () => { moreQ = query; results(); },
  toggle: () => funk.on ? funk.playing || funk.laedt ? F.toggle() : (player.playing && P.toggle(), F.toggle()) : P.toggle(), next: () => funk.on ? F.weiter(1) : P.next(), prev: () => funk.on ? F.weiter(-1) : P.prev(), shuffle: () => P.setShuffle(), repeat: () => P.setRepeat(),
  now: () => showNow(true), 'now-close': () => showNow(false),
  mute: () => { if (!funk.on) return P.muteToggle(); if (funk.vol) stummVor = funk.vol; return F.laut(funk.vol ? 0 : stummVor); },
  grob: (b, x, y) => { const r = b.getBoundingClientRect(); openMenu(Math.max(x, r.right - 330), y, [{ grob: true }]); },
  'grob-off': b => setGrob(b.dataset.g),
  devices: async (b, x, y) => { const d = await P.devices(), an = player.device; openMenu(x, y, [...(an ? [{ title: `Lautstärke: ${an.name}` }, P.canVolume() ? { vol: true } : { note: IS_IOS && P.here() ? 'Hier regelst du mit den Tasten am Gerät.' : 'Lässt sich nur direkt am Gerät regeln.' }, '-'] : []), { title: 'Wiedergabe auf' }, ...d.map(v => ({ t: v.name, on: player.device?.id === v.id, do: () => P.transfer(v.id) })), (!d.length || (IS_IOS && !d.some(v => v.type === 'Smartphone' && !v.here))) && { t: 'Spotify-App öffnen', do: () => { location.href = 'spotify:'; } }]); },
  'open-spotify': b => { P.playOnReturn(); location.href = b.dataset.uri; dlg.close(); },
  'album-menu': (b, x, y) => { const c = b.closest('[data-album]'); return albumMenu(c.dataset.album, x, y, c.dataset.crate); },
  save: b => toggleSave(b.closest('[data-album]').dataset.album),
  genre: async (b, x, y) => genreMenu(await L.meta(b.closest('[data-album]').dataset.album), x, y),
  'new-crate': (b, x, y) => openMenu(x, y, [{ t: 'Neue Crate …', do: () => newCrate() }, { t: 'Neue smarte Crate …', do: () => editSmart() }]),
  'smart-edit': b => editSmart(S.smarts().find(p => p.id === b.dataset.id)),
  'smart-play': b => {
    let as = smartAlbums(S.smarts().find(p => p.id === b.dataset.id));
    const mix = l => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
    const t = as.flatMap(a => (a.tracks || []).map(x => x.uri).filter(Boolean));
    if (!t.length) throw new Error('Hier gibt es noch nichts abzuspielen.');
    return P.playList(b.dataset.shuffle ? mix(t) : t);
  },
  'smart-menu': (b, x, y) => { const p = S.smarts().find(c => c.id === b.dataset.id); openMenu(x, y, [{ t: 'Regeln ändern …', do: () => editSmart(p) }, '-',
    { t: 'Crate löschen', red: true, do: async () => { if (await ask(`„${S.smartName(p)}“ löschen?`, { text: 'Deine Alben bleiben gespeichert.', ok: 'Löschen', red: true })) { await S.deleteSmart(p); location.hash = '#/crates'; } } }]); },
  'crate-menu': (b, x, y) => { const p = L.crates().find(c => c.id === b.dataset.id); openMenu(x, y, [
    { t: 'Umbenennen …', do: async () => { const n = await ask('Crate umbenennen', { value: L.crateName(p) }); if (n) { await L.renameCrate(p, n); render(true); } } },
    { t: 'Albumliste teilen …', do: () => share(L.crateName(p), '', crateText(L.crateName(p), L.crateAlbums(p))) }, { t: 'In Spotify öffnen', do: () => { location.href = p.uri; } }, '-',
    { t: 'Crate löschen', red: true, do: async () => { if (await ask(`„${L.crateName(p)}“ löschen?`, { text: 'Die Playlist verschwindet auch aus Spotify. Deine Alben bleiben gespeichert.', ok: 'Löschen', red: true })) { await L.deleteCrate(p); location.hash = '#/crates'; } } }]); },
  disco: async b => { b.disabled = true; b.textContent = 'Lädt …'; try { await L.discography(b.dataset.id, !!b.dataset.full); } catch (e) { render(true); throw e; } render(true); },
  asked: b => { query = b.dataset.q; ['#q-main', '#q-side'].forEach(s => { if ($(s)) $(s).value = query; }); results(); }, 'asked-clear': () => { localStorage.removeItem('pk.gesucht'); results(); },
  /** Kacheln oder Zeilen */
  ansicht: async b => { const z = b.dataset.v; if (!!prefs.zeilen === !!z) return; prefs.zeilen = z; savePrefs(); scrolls.clear(); $('#view').dataset.at = ''; await render(true); $(`.ansicht [data-v="${z}"]`)?.focus({ preventScroll: true }); },
  letter: b => jumpTo(b), top: () => $('#view').scrollTo({ top: 0, behavior: 'smooth' }),
  reset: () => { Object.assign(prefs, { grob: [], decade: '', kind: '', fav: '', subs: {}, cc: '', own: '' }); savePrefs(); render(); },
  random: () => { const links = [...document.querySelectorAll('#view .card[data-album]')]; if (links.length) location.hash = '#/album/' + links[Math.floor(Math.random() * links.length)].dataset.album; },
  fav: async b => { b.disabled = true; b.innerHTML = b.getAttribute('aria-pressed') === 'true' ? I.star : I.starOn; try { await fav(b.dataset.kind, b.dataset.id, b.dataset.name); } catch (e) { render(true); throw e; } },
  'fav-track': b => favTrack(ST.get(b.dataset.k)),
  'recent-more': () => { recentMax += 300; render(true); },
  'fav-more': () => { favMax += 300; render(true); },
  'fav-play': () => P.playList(L.favTracks().map(t => t.uri).filter(Boolean)),
  'track-menu': async (b, x, y) => { const r = b.closest('.track'), t = TR.get(r.dataset.uri); if (t.funk) r.classList.add('wait'); try { trackMenu(await echt(t), x, y, r.dataset.list, r.dataset.i === '' ? -1 : +r.dataset.i); } finally { if (t.funk) r.classList.remove('wait'); } },
  'now-menu': (b, x, y) => { if (!funk.on) return trackMenu(nowTrack(), x, y); const f = Fu.anzeige(); openMenu(x, y, [f.track && { title: `${f.track.name} von ${f.track.artists}` }, f.track && { t: 'Auf Spotify abspielen', do: async () => { P.prime(); await P.playList([(await Fu.finde(f.track)).uri]); } }, f.track && { t: 'Mehr zu diesem Titel …', do: async (mx, my) => trackMenu(await echt(f.track), mx, my) }, f.track && '-', { t: `${f.live ? 'Sender' : 'Sendung'} ${gemerkt(f.merk) ? 'nicht mehr merken' : 'merken'}`, do: () => ACT['funk-merk']({ dataset: { id: f.merk, name: f.name } }) }, { t: f.live ? 'Zum Sender' : 'Zur Folge mit Titelliste', do: () => { showNow(false); location.hash = f.url; } }, { t: 'Radio beenden', do: () => F.stop() }]); },
  // In der Warteschlange: zum angetippten Titel springen
  'q-play': b => { const row = b.closest('.track'), k = b.dataset.pos || ''; if (!k) return P.toggle(); P.prime(); row.classList.add('wait'); return (k[0] === 'q' ? Q.jumpTo(+k.slice(1)) : Q.jumpAfter(+k.slice(1))).finally(() => row.classList.remove('wait')); },
  'play-one': b => {
    const t = TR.get(b.dataset.uri), row = b.closest('.track'), list = b.closest('#ex');
    if (row.classList.contains('on')) return P.toggle();
    row.classList.add('wait');
    if (route[0] === 'radio' && list && radioOf?.k === radioKey()) return radioPlay(t.uri).finally(() => row.classList.remove('wait'));
    if (route[0] === 'favorites' && list) { const l = L.favTracks().map(x => x.uri).filter(Boolean); return P.playList(l.slice(Math.max(0, l.indexOf(t.uri)))).finally(() => row.classList.remove('wait')); }
    const all = list && [...list.querySelectorAll('.track')].map(x => x.dataset.uri); // in Entdecken-Listen läuft es danach weiter
    return (all ? P.playList(all.slice(all.indexOf(t.uri))) : t.album?.id ? P.play(albUri(t.album.id), { uri: t.uri }) : P.playList([t.uri])).finally(() => row.classList.remove('wait'));
  },
  radio: b => { const t = player.track; if (t) startRadio(t.artists[0]?.name, t.artists[0]?.id, t.name, t.uri); },
  'radio-artist': b => startRadio(b.dataset.name, b.dataset.id),
  'radio-more': () => { radios.delete(radioKey()); return render(); },
  'logo-menu': (b, x, y) => logoMenu(b.dataset.name, x, y),
  'share-album': async b => { const a = await L.meta(b.closest('[data-album]').dataset.album); return share(a.name, await uriOf(a)); },
  'new-playlist': () => neuePlaylist(),
  'pl-menu': (b, x, y) => { const p = lib.playlists.find(k => k.id === b.dataset.id), mein = L.meine(p); openMenu(x, y, [mein && { t: 'Umbenennen …', do: async () => { const n = await ask('Playlist umbenennen', { value: p.name }); if (n && n !== p.name) { await L.renameList(p, n); render(true); } } }, { t: 'In Spotify öffnen', do: () => { location.href = p.uri; } }, '-',
    { t: mein ? 'Playlist löschen' : 'Aus deiner Mediathek nehmen', red: true, do: async () => { if (await ask(mein ? `„${p.name}“ löschen?` : `„${p.name}“ entfernen?`, { text: mein ? 'Sie verschwindet auch aus Spotify. In deinem Konto auf spotify.com lässt sie sich noch 90 Tage lang wiederherstellen.' : `Die Playlist gehört ${p.ownerName || 'jemand anderem'} und bleibt dort bestehen. Du folgst ihr dann nicht mehr.`, ok: mein ? 'Löschen' : 'Entfernen', red: true })) { await L.deleteCrate(p); toast(mein ? 'Playlist gelöscht' : 'Entfernt'); location.hash = '#/playlists'; } } }]); },
  'share-pl': b => { const p = lib.playlists.find(k => k.id === b.dataset.id); return share(p.name, p.uri); },
  'pl-edit': b => { editing = editing === b.dataset.id ? '' : b.dataset.id; render(true); },
  rate: async b => { const id = b.dataset.album, n = +b.dataset.n; b.parentNode.querySelectorAll('button').forEach((k, i) => { k.disabled = true; k.innerHTML = i < n && n !== stars.get(id) ? I.starOn : I.star; }); try { await L.rate(id, n === stars.get(id) ? 0 : n); } finally { render(true); } },
  suggest: async b => { const p = lib.playlists.find(k => k.id === b.dataset.id), old = sugg.get(p.id); sugg.set(p.id, { busy: 'Suche Vorschläge …' }); render(true);
    try { sugg.set(p.id, { list: await D.suggest(p, s => { sugg.set(p.id, { busy: s }); const e = $('#sugg-step'); if (e) e.textContent = s; }) }); } catch (e) { old?.list ? sugg.set(p.id, old) : sugg.delete(p.id); throw e; } finally { if (route[1] === p.id) render(true); } },
  'sugg-add': async b => { const p = lib.playlists.find(k => k.id === b.dataset.id), s = sugg.get(p.id), t = s.list.find(k => k.uri === b.dataset.uri); b.disabled = true; await L.addTracks(p, [t]); s.list = s.list.filter(k => k !== t); toast(`„${t.name}“ hinzugefügt`); render(true); },
  sicht: b => { sicht[b.dataset.k] = b.dataset.v; return render($('#view').scrollTop); },
  'rel-set': b => { const { k, v } = b.dataset; prefs[k] = v; savePrefs(); render(); },
  'rel-seen': async () => { await N.allesGesehen(); render(true); },
  'neu-nur': b => { const l = route[0] === 'labels'; neuNur = b.dataset.off ? null : Object.assign(new Set(l ? neu.labels : neu.kuenstler), { gilt: l ? /^labels?$/ : /^artists?$/ }); render(); },
  'neu-play': b => albumNow(b.closest('.neuz').dataset.album) ? P.toggle() : ACT.play(b),
  'neu-weg': async b => { const { album } = b.closest('.neuz').dataset; neuHier.l.delete(album); await N.geoeffnet(album); render(true); },
  'q-drop': b => Q.dropQueue(+b.dataset.i), 'q-clear': () => Q.clearQueue(),
  'artist-trim': () => { trim = !trim; render(true); }, 'artist-drop': b => dropArtist(b.dataset.id), 'artist-menu': (b, x, y) => artistMenu(b.dataset.id, b.dataset.name, x, y), 'sel-drop': () => dropAlbums([...sel]),
  select: () => { sel = sel ? null : new Set(); selAnchor = null; render(true); },
  'sel-all': () => { const c = [...document.querySelectorAll('#view .card[data-album]')].map(k => k.dataset.album); sel = c.every(id => sel.has(id)) ? new Set() : new Set(c); paintSel(); },
  quelle: b => { if (b.dataset.id !== route[1]) location.replace('#/album/' + b.dataset.id); },
  'sel-crate': (b, x, y) => bulkCrate([...sel], x, y),
  'sel-rein': async () => { const l = [...sel].filter(id => lib.byId.get(id)?.still); sel = null; await L.aufnehmen(l); await E.sagNichts(); await render(true); toast(`${nAlb(l.length)} in deiner Mediathek`); },
  'sel-playlist': (b, x, y) => { const ids = [...sel]; playlistMenu(async () => { const t = await tracksOf(ids); sel = null; render(true); return t; }, x, y); },
  'sel-more': (b, x, y) => { const ids = [...sel], done = f => async () => { await f(); sel = null; render(true); }; openMenu(x, y, [...queueItems(async () => { const t = await tracksOf(ids); sel = null; render(true); return t; }), { t: 'Offline hören', do: async () => { sel = null; paintSel(); await addOffline(ids); } }, { t: 'Zu Favoriten hinzufügen', do: () => bulk(ids.filter(id => !favB.has(id)), 'Favoriten', id => L.toggleFavAlbum(id)) }, { t: 'Subgenre zuweisen …', do: async () => { const as = await Promise.all(ids.map(L.meta)); sel = null; paintSel(); editSubs(as.filter(a => a.artists[0]?.id)); } }, { t: 'Links kopieren', do: done(async () => copy(crateText('Alben', await Promise.all(ids.map(async id => { const a = await L.meta(id); return { ...a, uri: await uriOf(a) }; }))))) }, '-',
    { t: 'In Mediathek speichern', do: () => bulk(ids.filter(id => !L.saved(id)), 'Speichern', id => L.toggleSaved(id)) },
    { t: 'Aus Mediathek entfernen', red: true, do: () => dropAlbums(ids) }]); },
  own: async (b, x, y) => ownMenu(await L.meta(b.closest('[data-album]').dataset.album), x, y),
  shelf: b => { const q = $('#regal-q'); if (q) q.value = ''; prefs.shelf = b.dataset.v; prefs.vG = prefs.vDec = prefs.vHab = prefs.vNeu = ''; if (prefs.shelf === 'file' && !['artist', 'title'].includes(prefs.vSort)) prefs.vSort = 'artist'; regalQ = ''; savePrefs(); render(); },
  wish: async b => { b.disabled = true; try { await toggleWish(await L.meta(b.dataset.id)); } finally { b.disabled = false; } }, 'wish-weg': async b => { const w = W.own.wants.find(x => x.id === +b.dataset.id); await W.unwish([+b.dataset.id]); toast(`${w ? `„${w.title}“` : 'Die Platte'} ist von der Wunschliste`); render(true); },
  'regal-reset': () => { const q = $('#regal-q'); if (q) q.value = ''; prefs.vG = prefs.vDec = prefs.vHab = prefs.vNeu = ''; regalQ = ''; savePrefs(); render(); }, 'regal-mix': async b => { b.classList.add('wait'); try { await regalMix(); } finally { b.classList.remove('wait'); } },
  'regal-zieh': () => { const l = regalWahl().filter(a => !a.nur), a = l[Math.floor(Math.random() * l.length)]; if (!a) throw new Error('In dieser Auswahl ist nichts, das es auf Spotify gibt.'); location.hash = '#/album/' + a.id; },
  scan: async () => { const n = await W.scanFiles(true, ownTick); if (n !== false && n !== undefined) toast(`${nAlb(n)} in deinen Dateien gefunden`); }, rescan: async () => { const n = await W.scanFiles(false, ownTick); if (n) toast(`${nAlb(n)} in deinen Dateien gefunden`); },
  unscan: async () => { if (await ask('Dateiliste entfernen?', { text: 'Deine Dateien bleiben unberührt.', ok: 'Entfernen' })) { await W.forgetFiles(); render(); } },
  'dg-connect': async () => { if (await discogsDialog() && !['shelf', 'wish'].includes(route[0])) location.hash = '#/shelf'; else render(true); },
  'dg-save': async b => {
    const k = prefs.shelf, n = W.addable(k).length; if (!n || !await ask(`${nAlb(n)} hinzufügen?`, { text: 'Sie kommen in deine Spotify-Mediathek. Auf Discogs ändert sich nichts.', ok: 'Hinzufügen' })) return;
    b.disabled = true; try { await W.addRecords(k, (i, t) => { b.textContent = `Speichere ${i} von ${t}`; }); } finally { await syncNow(true); render(true); }
    toast(`${nAlb(n)} hinzugefügt`);
  },
  'dup-off': async b => {
    const ids = dropIds(), n = ids.length; if (!n || !await ask(`${nAlb(n)} entfernen?`, { text: 'Sie verschwinden auch aus deiner Spotify-Mediathek. Von jedem Album bleibt mindestens eine Ausgabe.', ok: 'Entfernen', red: true })) return;
    b.disabled = true; const keep = new Map(L.doubles().flatMap(g => { const k = g.find(a => !ids.includes(a.id)); return g.map(a => [a.id, k?.id]); }));
    for (const id of ids) { if (keep.get(id)) await L.carry(id, keep.get(id)); if (L.saved(id)) await L.toggleSaved(id); } drops.clear(); toast(`${nAlb(n)} entfernt`); render(true);
  }, 'dg-sync': () => W.syncDiscogs(ownTick, true),
  'dg-off': async () => { if (await ask('Discogs trennen?', { text: 'Auf Discogs ändert sich nichts.', ok: 'Trennen' })) { await W.disconnectDiscogs(); render(); } },
  'ex-play': () => route[0] === 'radio' && radioOf?.k === radioKey() ? radioPlay() : P.playList([...document.querySelectorAll('#ex .track')].map(t => t.dataset.uri)),
  'ex-list': async () => { const ts = [...document.querySelectorAll('#ex .track')].map(t => TR.get(t.dataset.uri)), n = await ask('Als Playlist sichern', { value: route[0] === 'radio' ? `Radio: ${route[3] || route[1]}` : `${pretty(route[1])} entdecken`, ok: 'Sichern' }); if (n) await toPlaylist(await L.createList(n, 'Aus Plattenkiste'), async () => ts); },
  'ex-more': () => { const g = route[1], v = $('#view'), me = ++seq; return exploreView(g, h => { if (me === seq) morph(v, h); }, true); },
  subs: () => subsDialog(), 'sub-off': b => { delete prefs.subs[b.dataset.s]; savePrefs(); render(); },
  'edit-subs': async b => editSubs([await L.meta(b.closest('[data-album]').dataset.album)]),
  folgen: b => folgeKnopf(b.dataset.id, b.dataset.name),
  'follow-label': async b => { b.disabled = true; try { const on = await B.toggleLabel(b.dataset.name); toast(on ? `Du folgst ${b.dataset.name}` : `Du folgst ${b.dataset.name} nicht mehr`); if (on) D.checkReleases(relTick); } finally { render(true); } },
  find: async b => { b.classList.add('busy'); const { artist, title } = b.dataset; try { const id = (await AP.match({ id: artist + title, name: title, artists: [{ name: artist }] }).catch(() => null))?.id || await B.findOnSpotify(artist, title); if (id) location.hash = '#/album/' + id; else toast('Das habe ich leider nicht gefunden.'); } finally { b.classList.remove('busy'); } },
  'bio-more': b => { const id = b.dataset.id; bioOpen.has(id) ? bioOpen.delete(id) : bioOpen.add(id); morph($('#bio'), bioBlock(id, $('.ahead h1')?.textContent || '')); },
  dice: async () => { const T = await X.tree(), b = $('#dice'); roll(T); if (b) morph(b, diceBox(T)); },
  'dice-go': async () => { location.hash = exp(roll(await X.tree())); },
  'genre-play': async b => { P.prime(); b.classList.add('wait'); try { const l = await X.sample(b.dataset.g); if (!l.length) { location.hash = exp(b.dataset.g); return; } await P.playList(l.map(t => t.uri)); } finally { b.classList.remove('wait'); } },
  'odd-more': () => { oddTurn++; render(true); },
  'deep-more': b => { deepMax[b.dataset.g] = 999; render(true); },
  vinyl: b => vinylLoad(b.dataset.id), buy: b => { const d = $(`[data-fold="kauf${b.dataset.id}"]`); if (!d) return; d.open = true; d.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }, 'vinyl-more': b => vinylLoad(b.dataset.id, true),
  'alarm-set': async b => { const a = await L.meta(b.dataset.id), x = V.cachedVinyl(a.id); if (!x) return; const k = V.keysOf(x), al = A.alarmOf(k), info = { title: a.name, artist: artistNames(a), img: a.img, year: a.year, album: a.id }; await Ke.setAlarm(al?.key || k[0], info, +b.dataset.now || 0, al?.limit); },
  'follow-person': async b => { const { id, name } = b.dataset, on = await Le.toggle(id, name); toast(on ? `Neues mit ${name} steht jetzt bei den Neuerscheinungen` : `Du folgst ${name} nicht mehr`); await render(true); if (on) Le.pullLeute(() => {}).catch(() => {}); },
  'dg-connect-here': async () => { await discogsDialog(); render(true); }, ...Ke.ACT, ...Be.ACT, ...Bo.ACT, ...Fu.ACT,
  credits: b => St.loadCredits(b.dataset.id, morph), 'credits-all': b => St.moreCredits(b.dataset.id, morph),
  sample: async b => { b.classList.add('wait'); try { const id = await St.albumOfRec(b.dataset.rec); location.hash = id ? '#/album/' + id : '#/artist/' + encodeURIComponent('~' + b.dataset.artist); } finally { b.classList.remove('wait'); } },
  needle: b => { const id = b.dataset.id; if (needle.on && needle.id === id) { stopNeedle(); render(true); return P.toggle(); } return needleOn(id); },
  'needle-next': () => nextNeedle(), 'needle-stop': () => { stopNeedle(); if (player.playing) return P.toggle(); }, 'needle-keep': () => { stopNeedle(); return P.seek(0); },
  'dig-skip': () => St.digStep(false), 'dig-keep': () => St.digStep(true), 'dig-fresh': () => St.freshDeck(),
  offline: b => toggleOffline(b.closest('[data-album]').dataset.album), 'offline-pl': b => offlineHow(lib.playlists.find(p => p.id === b.dataset.id)),
  later: b => St.toggleLater(b.closest('[data-album]').dataset.album), 'later-clear': () => St.clearHeard(), 'gaps-more': () => St.moreGaps(),
  'time-dice': () => { location.hash = '#/time/' + (1955 + Math.floor(Math.random() * (new Date().getFullYear() - 1955))); },
  lyrics: () => { showNow(false); location.hash = '#/lyrics'; }, lyr: b => P.seek(+b.dataset.t),
  'kexp-more': async b => { b.disabled = true; await pullKexp(() => render(true), true); },
  'kexp-play': async b => {
    const { id, name, artist, title } = b.dataset; P.prime(); b.classList.add('wait');
    try {
      if (!id) return void await ACT.find(b); const a = await L.openAlbum(id), i = a.tracks.findIndex(t => twin(t.name) === twin(name)), t = a.tracks[i]; if (t?.uri) return await P.playList([t.uri]);
      const real = await L.realId(id).catch(e => { throw e.none ? new Error(`„${title}“ von ${artist} gibt es auf Spotify leider nicht.`) : e; }); await P.playByName('spotify:album:' + real, name, Math.max(0, i));
    } finally { b.classList.remove('wait'); }
  },
  'best-new': () => { prefs.bestNew = !prefs.bestNew; savePrefs(); render(true); }, 'best-more': () => { bestMax += 40; render(true); },
  'more-tab': b => moreSet({ k: b.dataset.k }), 'more-all': b => moreSet({ all: b.getAttribute('aria-expanded') !== 'true' }),
  'song-all': b => { songAll.add(b.dataset.u); render(true); }, 'song-list': b => { const x = Y.best.songs[b.dataset.i]; return Fu.alsPlaylist(x.l, `${K.SRC[x.s]}: ${x.t} ${Y.best.y}`, 'Liste: ' + x.u, b); },
  'press-set': b => { prefs[b.dataset.k] = b.dataset.v; pressMax = 40; savePrefs(); render(); }, 'press-more': () => { pressMax += 40; render(true); }, 'label-mix': () => { LT.another(); render(true); }, 'gig-p': b => showClub(b.dataset.p), 'gig-k': b => { gigK = b.dataset.k; gigMax = 60; render(true); }, 'gig-more': () => { gigMax += 60; render(true); }, 'gig-z': b => { gigZ = b.dataset.v; gigMax = 60; render(true); }, 'gig-auf': () => { gigAuf = !gigAuf; render(true); }, 'gig-vor': (b, x, y) => Vo.ask(route[0] === 'home' ? G.upcoming().filter(g => inRange(g, 'wo')) : gigL, x, y, route[0] === 'home' ? 'Nächste sieben Tage' : { h: 'Heute', we: 'Wochenende', wo: 'Nächste sieben Tage' }[gigZ] || 'Auswahl'),
  'gig-mark': async b => { const g = gigBy(b.closest('[data-gig]').dataset.gig); if (!g) return; const on = !Te.has(g); document.querySelectorAll('[data-gig]').forEach(r => { if (r.dataset.gig === gigKey(g)) { const x = r.querySelector('.mk'); x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); x.innerHTML = String(on ? I.markOn : I.mark); } }); await Te.toggle(g); toast(on ? 'Gemerkt' : 'Nicht mehr gemerkt'); if (route[0] === 'gigs') render(true); },
  'gig-cal': (b, x, y) => { const g = gigBy(b.closest('.gig').dataset.gig); if (!g) return; if (IS_APP) return Te.open(g); openMenu(x, y, [{ t: 'Apple Kalender', do: () => Te.open(g) }, { t: 'Google Kalender', do: () => window.open(Te.google(g), '_blank', 'noopener') }, Te.canShare(g) && { t: 'Als Datei teilen', do: () => Te.share(g) }].filter(Boolean)); },
  'gig-info': async b => {
    const row = b.closest('.gig'), k = row.dataset.gig, find = () => gigBy(k) || G.gigs.list.find(x => gigKey(x) === k), show = () => { document.querySelectorAll('.gig').forEach(r => { if (r.dataset.gig === k) { r.querySelector('.gi')?.remove(); const g = find(); if (g && gigOpen.has(k)) r.insertAdjacentHTML('beforeend', String(gigInfo(g))); r.querySelector('[data-act=gig-info]')?.setAttribute('aria-expanded', gigOpen.has(k)); } }); };
    if (gigOpen.has(k)) { gigOpen.delete(k); return show(); }
    const g = find(); if (!g) return; if (G.art(g) !== 'k') { gigOpen.set(k, 'done'); return show(); } const n = gigWho(g), id = gigId(n); gigOpen.set(k, 'busy'); show();
    await bio(id, n, id[0] === '~' ? [] : L.albumsBy(id).slice(0, 3).map(a => a.name)).catch(() => null); if (gigOpen.has(k)) gigOpen.set(k, 'done'); show();
  },
  'tm-connect': () => ticketDialog(), 'tm-off': async () => { if (await ask('Ticketmaster trennen?', { text: 'Die Termine von dort verschwinden auf diesem Gerät.', ok: 'Trennen' })) { await G.disconnect(); render(true); } },
  weiter: b => {
    const id = b.closest('[data-album]').dataset.album, w = We.of(id);
    if (albumNow(id) && (player.playing || !w || w.mixed || Math.abs(place(w.tracks, player.track, w.next - 1) - w.next) < 2)) return P.toggle(); // steht noch im Player: auf die Sekunde genau weiter
    P.prime(); b.classList.add('wait'); return goOn(id).finally(() => b.classList.remove('wait'));
  },
  'home-art': b => setHome(ordered(HOMES, prefs.home), { ...arten(), [b.closest('[data-id]').dataset.id]: b.dataset.v }),
  'home-move': (b, x, y) => { const i = +b.closest('[data-i]').dataset.i, n = HOMES.length; openMenu(x, y, [i > 0 && { t: 'Ganz nach oben', do: () => moveHome(i, 0) }, i > 0 && { t: 'Eins nach oben', do: () => moveHome(i, i - 1) }, i < n - 1 && { t: 'Eins nach unten', do: () => moveHome(i, i + 2) }, i < n - 1 && { t: 'Ganz nach unten', do: () => moveHome(i, n) }]); },
  'home-reset': () => { delete prefs.home; savePrefs(); render(true); toast('Alles wieder wie am Anfang'); },
  'home-mix': () => O.suggestAlbums(homeTick, true),
  'top-allow': () => sp.login(),
  'hist-allow': async () => { await H.allowAgain(); return sp.login(); },
  'hist-clear': async () => { const w = await wahlDlg('Verlauf leeren?', 'Die Liste wird hier und im gemeinsamen Verlauf geleert. Was ein anderes Gerät schon geholt hat, bleibt dort stehen. Dein Rückblick zählt getrennt und bleibt, wenn du nichts anderes sagst.', [['auch', 'Rückblick auch löschen', 'red'], ['nur', 'Nur Verlauf', 'ok']]); if (w) { await wipePlays(); await H.clearHistory(w === 'auch'); render(); } }, 'hist-more': () => { histMax += 700; render(true); },
  'time-mode': () => { prefs.restTime = !prefs.restTime; savePrefs(); tick(); },
  'fav-albums': () => { prefs.fav = prefs.fav ? '' : '1'; savePrefs(); render(); },
  'fav-artists': b => { neuNur = null; prefs.favArtists = !!b.dataset.on; savePrefs(); render(); },
  'imp-apple': async b => { b.disabled = true; b.textContent = 'Lese ein, dauert etwa 10 Sekunden …'; try { await M.readApple(); } finally { render(); } },
  'imp-xml': () => { const f = Object.assign(document.createElement('input'), { type: 'file', accept: '.xml,text/xml' }); f.onchange = () => guard(async () => { await M.readXML(f.files[0]); render(); }); f.click(); },
  'imp-run': () => { M.search(impTick); }, 'imp-pause': () => { M.pause(); impTick(); },
  'imp-more': () => { M.imp.limit += 200; render(true); },
  'imp-save': async b => {
    const n = selected().length; if (!await ask(`${nAlb(n)} speichern?`, { text: 'Sie werden deiner Spotify-Mediathek hinzugefügt.', ok: 'Speichern' })) return;
    b.disabled = true; try { await M.save((i, t) => { b.textContent = `Speichere ${i} von ${t}`; }); } finally { await syncNow(true); render(true); }
    toast(`${nAlb(n)} gespeichert`);
  },
  ...Ab.acts, ...Sich.acts, 'dlg-cancel': () => dlg.close(), renew: () => renew(), 'renew-later': () => { localStorage.setItem('pk.spaeter', Date.now() + 3 * 864e5); render(true); },
  settings: (b, x, y) => openMenu(x, y, [{ title: lib.synced ? 'Abgeglichen: ' + ago(lib.synced) : lib.me?.name || 'Plattenkiste' }, { t: 'Jetzt synchronisieren', do: () => { toast('Synchronisiere …'); return syncNow(true); } }, { t: 'Startseite anpassen …', do: () => { location.hash = '#/start'; } }, { t: 'Auflegen: nach Tempo und Tonart', do: () => { location.hash = '#/dj'; } }, { t: prefs.tempo === false ? 'Tempo und Tonart anzeigen' : 'Tempo und Tonart ausblenden', do: () => { prefs.tempo = prefs.tempo === false; savePrefs(); render(true); } }, { t: 'Aus Apple Musik importieren …', do: () => { location.hash = '#/import'; } }, W.connected() ? { t: `Discogs: ${W.own.user}`, do: () => { location.hash = '#/shelf'; } } : { t: 'Discogs verbinden …', do: () => ACT['dg-connect']() }, { t: E.nasDa() ? `Synology: ${E.nasName()} …` : 'Synology verbinden …', do: () => Ab.synology() }, { t: `Abgleich: ${{ dropbox: 'Dropbox', nas: 'Synology' }[Wo.wolke.ort] || 'Spotify'} …`, do: () => Ab.abgleich() }, L.doubles().length && { t: `Doppelte Alben aufräumen (${L.doubles().length}) …`, do: () => { location.hash = '#/doubles'; } }, '-', { t: 'Sicherung …', do: () => Sich.dialog() }, sp.anmeldung() && { t: `Spotify-Anmeldung: noch ${tageText(sp.anmeldung().tage)} …`, do: renewAsk }, { t: `Künstlern folgen: ${He.folgenAn() ? 'automatisch' : 'nur von Hand'} …`, do: folgenDlg }, '-',
    { t: 'Spotify-Verbrauch heute …', do: () => { const u = Object.entries(sp.usage()).sort((a, b) => b[1] - a[1]); return ask(`${u.reduce((n, x) => n + x[1], 0)} Anfragen heute`, { text: (u.map(([k, n]) => `${k}: ${n}`).join(', ') || 'Noch keine.') + '. Spotify zählt Mac und iPhone zusammen und nennt keine genaue Grenze.' + (L.waiting() ? ` Noch nicht bei Spotify angekommen: ${L.waiting()} ${L.waiting() === 1 ? 'Änderung' : 'Änderungen'}. Das geht von selbst raus.` : ''), ok: 'Gut' }); } },
    { t: 'Zweites Gerät einrichten …', do: () => ACT.second() }, { t: 'Hilfe und Funktionen …', do: () => openWeb(Ei.GUIDE) }, { t: 'Quellen …', do: sourcesDialog }, { t: 'Abmelden', red: true, do: abmelden }]),
};
// Fehlt ein Cover im offenen Archiv, kommt der Platzhalter
document.addEventListener('error', e => { const x = e.target; if (x.matches?.('img.cover')) { broken.set(x.getAttribute('src'), Date.now() + 6e5); const o = document.createElement('template'); o.innerHTML = blank(x.className.replace(/\bcover\b| ph( ph\d)?/g, '').trim(), x.dataset.n || ''); x.replaceWith(o.content); } }, true);
document.addEventListener('click', e => {
  if (!menu.hidden && !menu.contains(e.target)) { closeMenu(); e.preventDefault(); return; }
  const pc = e.target.closest('#view .card[data-album]');
  if (pc && (sel || e.metaKey)) { e.preventDefault(); sel ||= new Set(); pickCard(pc, e.shiftKey); return; }
  if (e.target.closest('#results a[href^="#"]') && query) askedAdd(query);
  const link = e.target.closest('a[href^="#"]'); if (e.target.closest('#now a,#now [data-act=lyrics]')) ausPlayer = link?.hash || '#/lyrics';
  if (link) { clicked = true; showNow(false); if (link.closest('.tabs') && link.hash === (location.hash || '#/home')) $('#view').scrollTo({ top: 0, behavior: 'smooth' }); }
  const b = e.target.closest('[data-act]'); if (!b || !ACT[b.dataset.act]) return;
  e.preventDefault(); const r = b.getBoundingClientRect(); guard(() => ACT[b.dataset.act](b, r.left, r.bottom + 6));
});
document.addEventListener('contextmenu', e => { const tr = e.target.closest('.track'); if (tr && !IS_IOS && TR.has(tr.dataset.uri)) { e.preventDefault(); guard(async () => trackMenu(await echt(TR.get(tr.dataset.uri)), e.clientX, e.clientY, tr.dataset.list)); return; } const ar = !IS_IOS && e.target.closest('.arow[data-id]'); if (ar) { e.preventDefault(); artistMenu(ar.dataset.id, ar.textContent.trim(), e.clientX, e.clientY); return; } const c = e.target.closest('.card[data-album]'); if (!c || IS_IOS) return; e.preventDefault(); guard(() => albumMenu(c.dataset.album, e.clientX, e.clientY, c.dataset.crate)); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!menu.hidden) closeMenu(); else if (sel) { sel = null; paintSel(); render(true); } else showNow(false); }
  if (route[0] === 'dig' && !e.target.closest('input,select,textarea,dialog') && menu.hidden && ['ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) { e.preventDefault(); if (e.repeat) return; if (e.code === 'Space') $('.deck [data-act=needle]')?.click(); else guard(() => St.digStep(e.code === 'ArrowRight')); return; }
  if (e.code === 'Space' && !e.target.closest('input,select,textarea,button,a,dialog') && (player.track || funk.on)) { e.preventDefault(); guard(ACT.toggle); }
  if ((e.metaKey || e.ctrlKey) && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.target.closest('input:not([type=range]),textarea,select,dialog') && volume.can()) { e.preventDefault(); guard(() => volume.set(volume.v + (e.key === 'ArrowUp' ? 6 : -6))); }
  if ((e.metaKey || e.ctrlKey) && e.key === 'f' && wide.matches && $('#q-side')) { e.preventDefault(); $('#q-side').focus(); }
});
/** Künstlerliste: lostippen springt zum Namen, wie im Finder. Enter öffnet, Escape bricht ab. */
const tipp = { q: '', t: 0, row: null };
function tippEnd() { tipp.q = ''; tipp.row?.classList.remove('tipp'); tipp.row = null; $('#tipp')?.remove(); }
document.addEventListener('keydown', e => {
  if (!['artists', 'artist'].includes(route[0]) || !$('.alist') || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || !menu.hidden || dlg.open || e.target.closest?.('input,textarea,select,dialog')) return;
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (tipp.row && e.key === 'Enter') { stop(); const u = tipp.row.getAttribute('href'); tippEnd(); location.hash = u; return; }
  if (tipp.row && e.key === 'Escape') { stop(); return tippEnd(); }
  if (e.key === 'Backspace' && tipp.q) { stop(); tipp.q = tipp.q.slice(0, -1); if (!tipp.q) return tippEnd(); } else if (e.key.length !== 1 || (e.key === ' ' && !tipp.q)) return; else { stop(); tipp.q += e.key; }
  clearTimeout(tipp.t); tipp.t = setTimeout(() => { tipp.q = ''; $('#tipp')?.remove(); }, 1300);
  const rows = [...document.querySelectorAll('.alist .arow')], nm = x => [...x.children].find(y => y.tagName === 'SPAN' && !y.classList.contains('cover'))?.textContent || '', q = norm(tipp.q);
  // Erst der Anfang des Namens, mit und ohne „The“, dann ein Wort mittendrin, sonst der nächste im Alphabet
  const hit = rows.find(x => norm(sortName(nm(x))).startsWith(q)) || rows.find(x => norm(nm(x)).startsWith(q)) || rows.find(x => norm(nm(x)).split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(q))) || rows.find(x => { const c = norm(sortName(nm(x))); return /^\p{L}/u.test(c) && c > q; }) || rows.at(-1);
  if (hit) { tipp.row?.classList.remove('tipp'); tipp.row = hit; hit.classList.add('tipp'); hit.scrollIntoView({ block: 'center' }); }
  let b = $('#tipp'); if (!b) { b = document.createElement('div'); b.id = 'tipp'; app.append(b); } b.textContent = tipp.q;
}, true);
document.addEventListener('pointerdown', () => { if (tipp.row) tippEnd(); }, true);
document.addEventListener('keydown', e => { const g = e.target.closest?.('.hset .grip'); if (!g || e.metaKey || e.ctrlKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return; e.preventDefault(); const i = +g.closest('.track').dataset.i; moveHome(i, e.key === 'ArrowUp' ? i - 1 : i + 2); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'cid') { e.preventDefault(); guard(() => ACT['setup-login']()); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'scq') { e.preventDefault(); e.target.blur(); guard(() => Ke.submit(e.target.value)); } });
document.addEventListener('input', e => {
  if (e.target.matches('[data-years]')) { $('#ty').textContent = e.target.value; return; }
  const t = e.target;
  if (t.matches('#q-side,#q-main')) { query = t.value; const o = t.id === 'q-side' ? $('#q-main') : $('#q-side'); if (o) o.value = query; if (route[0] === 'search') results(); else if (query) location.hash = '#/search'; }
  if (t.id === 'gq') genreResults(t.value);
  if (t.matches('.seek')) { t.classList.add('dragging'); t.style.setProperty('--p', t.value / t.max * 100 + '%'); tick(); }
  if (t.matches('.vol')) { t.classList.add('dragging'); guard(() => volume.set(+t.value)); }
});
document.addEventListener('change', e => {
  if (e.target.matches('[data-years]')) { location.hash = `#/time/${e.target.value}${route[2] ? '/' + encodeURIComponent(route[2]) : ''}`; return; }
  const t = e.target;
  if (t.dataset.dup) { drops.set(t.dataset.dup, t.checked); const b = $('[data-act=dup-off]'); if (b) { b.textContent = dropLabel(); b.disabled = !dropIds().length; } }
  if (t.dataset.imp) guard(() => { const p = M.toggleRow(+t.dataset.imp), b = $('[data-act=imp-save]'); if (b) { b.textContent = saveLabel(); b.disabled = M.imp.running || !selected().length; } return p; });
  if (t.id === 'imp-min') guard(async () => { await M.setMin(+t.value); render(true); });
  if (t.dataset.note) guard(() => notes.set(t.dataset.note, t.value));
  if (t.dataset.pref === 'gigP') return showClub(t.value);
  if (t.dataset.pref === 'gigG') { gigG = t.value; gigMax = 60; return render(true); }
  if (t.dataset.pref) { prefs[t.dataset.pref] = t.value; savePrefs(); render(); }
  if (t.matches('.seek')) { t.classList.remove('dragging'); t.blur(); guard(() => funk.on ? F.springe(+t.value) : P.seek(+t.value)); }
  if (t.matches('.vol')) { t.classList.remove('dragging'); t.blur(); if (+t.value !== volume.v) guard(() => volume.set(+t.value)); }
});
const dropT = e => e.target.closest?.('[data-drop]');
document.addEventListener('dragstart', e => { const c = e.target.closest?.('.card[data-album]'); if (!c) return; e.dataTransfer.setData('text/x-album', c.dataset.album); e.dataTransfer.effectAllowed = 'copy'; const i = $('img', c); if (i) e.dataTransfer.setDragImage(i, 40, 40); });
document.addEventListener('dragover', e => { const d = dropT(e); document.querySelectorAll('.drop').forEach(x => x !== d && x.classList.remove('drop')); if (d && e.dataTransfer.types.includes('text/x-album')) { e.preventDefault(); d.classList.add('drop'); } });
document.addEventListener('drop', e => { const d = dropT(e); if (!d) return; e.preventDefault(); d.classList.remove('drop'); const id = e.dataTransfer.getData('text/x-album'), ids = sel?.has(id) ? [...sel] : [id], p = lib.playlists.find(c => c.id === d.dataset.drop); if (!id || !p) return;
  guard(() => !L.isCrate(p) ? toPlaylist(p, async () => { const t = await tracksOf(ids); if (sel) { sel = null; render(true); } return t; }) : ids.length > 1 ? bulk(ids, 'Crate', k => L.addToCrate(p, k)) : put(p, id)); });
document.addEventListener('dragend', () => document.querySelectorAll('.drop').forEach(x => x.classList.remove('drop')));

// ---------- Wischgesten ----------
swipes({
  active: () => !wide.matches, blocked: () => !menu.hidden || dlg.open || !!sel || !!$('.moving'),
  canBack: () => !TABS.some(t => t[0] === route[0]), back: () => ACT.back(), open: showNow, drag: dragNow,
  next: () => guard(ACT.next), prev: () => guard(ACT.prev), queue: uri => TR.has(uri) && guard(async () => toQueue([await echt(TR.get(uri))])), dig: keep => guard(() => St.digStep(keep)),
});

finger({ active: () => !wide.matches, jump: jumpTo });

// ---------- Start ----------
const LISTY = ['home', 'favorites', 'library', 'recent', 'albums', 'artists', 'artist', 'genres', 'years', 'crates', 'crate', 'smart', 'labels', 'playlists', 'playlist', 'sender', 'sendungen'];
const ownTick = () => { if (['shelf', 'albums', 'wish'].includes(route[0]) && idle()) render(true); else if ($('#side')) drawSide(); };
const relTick = got => { if ((route[0] === 'releases' || (got && route[0] === 'home')) && idle()) render(true); else neuTick(); };
const idle = () => menu.hidden && !dlg.open && !sel && !$('.moving') && !document.activeElement?.matches('textarea,#gq') && !document.activeElement?.matches('select');
function onSync(onlySide) { if (!$('#side')) return; if (onlySide === true && lib.albums.length) drawSide(); else if (LISTY.includes(route[0]) && idle()) render(true); else drawSide(); }
function genreTick() { if (!$('#side')) return; if (idle() && (['genres', 'genre', 'smart', 'crates'].includes(route[0]) || (route[0] === 'albums' && (prefs.grob.length || prefs.cc || Object.keys(prefs.subs).length || prefs.sort === 'genre')) || (route[0] === 'artists' && prefs.grob.length))) render(true); else drawSide(); }
const FRESH = 3 * 60000;
async function syncNow(force, old = FRESH, ruhe) {
  if (sp.abgelaufen()) { if (force) throw Object.assign(new Error('Nicht angemeldet'), { auth: true }); return; }
  // Mit gespeichertem Stand ist ein misslungener Abgleich kein Drama: weiter anzeigen, später erneut
  if (force || !lib.albums.length || sp.neuAngemeldet() || Date.now() - lib.synced > old) try { await L.sync(force, onSync, ruhe); } catch (e) { if (force || !lib.albums.length || e.auth) throw e; console.warn(e.message); if (!e.offline) await B.resolveLabels().catch(() => {}); onSync(); return; } // was ankam, trotzdem zeigen
  nachher(force).catch(e => console.warn(e.message)); sendArtists(); H.pull().catch(() => {}).then(() => sharePlays(true)).then(ok => { if (ok && ['home', 'history'].includes(route[0]) && idle()) render(true); else neuTick(); }).catch(e => console.warn(e.message));
  try { await B.resolveLabels(); if (M.imp.rows.length) await M.markOwned(); onSync(); if (force) toast('Alles aktuell'); fillGenres(lib.albums, genreTick); setTimeout(() => stile.alle([...lib.albums, ...L.shelf()], genreTick).catch(() => {}), IS_IOS ? 15000 : 4000); setTimeout(() => Wo.bereit().then(() => D.checkReleases(relTick)), IS_IOS ? 5000 : 0); await W.syncDiscogs(ownTick).catch(e => console.warn(e.message)); if (!IS_IOS) { await M.dripImport(); await W.dripRecords(ownTick); impTick(); await B.warmLabels(); } // das Handy lädt Labels erst beim Öffnen
  } catch (e) { if (e.auth || force) throw e; console.warn(e.message); }
}

/** Nach dem Abgleich, ohne dass jemand darauf wartet: was nur in der Kopie lag, „Gefällt mir“, Folgen und die tägliche Sicherung */
let nachT = null; const nachher = force => nachT ||= (async () => {
  await Wo.bereit(); if (await Si.vonSelbst(sichUi)) { toast('Verlauf, Notizen und Genres sind wieder da'); if (idle()) render(true); }
  if (await He.holeHerzen(force).catch(e => { if (e.auth) throw e; console.warn('Gefällt mir: ' + e.message); return false; })) { favT = L.favTrackIds(); paintStars(); if (route[0] === 'favorites' && idle()) render(true); else drawSide(); }
  await He.folgeAllen();
  if (Date.now() - gesichert > 36e5) { gesichert = Date.now(); if (!sp.knapp() && !sp.resting()) for (const p of L.plainPlaylists().filter(p => L.meine(p) && p.total && lib.items[p.id]?.snap !== p.snap).slice(0, 6)) await L.playlistItems(p, { bg: 'sync' }).catch(() => {}); await Si.sichere(sichUi); }
})().finally(() => { nachT = null; });
let gesichert = 0;

(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  let err, dbx; try { if (!(dbx = await Wo.rueckkehr())) await sp.handleRedirect(); } catch (e) { err = e; }
  await L.loadCache(); await E.ladeEigen(); await genres.load(); L.neuEigen(); await stile.laden(); await M.loadImport(); await notes.load(); await B.loadLabels(); await D.loadReleases(); await H.loadHistory(); await O.loadHome(); await We.loadWeiter(); await K.loadPress(); await Y.loadBest(); await G.loadGigs(); await Ge.loadTipps(); await Te.loadTermine(); await W.loadOwn(); await Wo.ladeWolke(); await Le.loadLeute(); await Ke.load(); await Bo.load();
  await Q.loadQueue(() => { if (route[0] === 'queue' && !$('.moving')) render(true); else if ($('#side')) drawSide(); });
  if (IS_APP) document.body.classList.add('macapp');
  addEventListener('pk:anderes', async () => { await db.clear(); location.reload(); }); Si.fest();
  addEventListener('pk:logout', e => { if (sp.abgelaufen() && lib.albums.length) { if ($('#side')) render(true); return; } shell(); toast(e.detail || 'Bitte melde dich neu bei Spotify an.'); });
  if (sp.loggedIn()) Ei.keepId();
  const da = shell(); Ei.ready(); if (dbx) toast('Dropbox ist verbunden');
  // Neue Fassung der Mac-App: lädt im Hintergrund und kommt beim nächsten Start, oder sobald die App eine halbe Stunde unbenutzt ist
  if (IS_APP) {
    let used = Date.now(); const fresh = () => Ei.checkUpdate().then(y => { if (y && $('#side')) drawSide(); });
    for (const t of ['focus', 'blur', 'pointerdown', 'keydown']) addEventListener(t, () => { used = Date.now(); }, true);
    setTimeout(fresh, 8000); setInterval(fresh, 6 * 36e5);
    setInterval(() => { if (P.player.playing || funk.playing) used = Date.now(); else if (Ei.update?.s === 'bereit' && !document.hasFocus() && !dlg.open && Date.now() - used > 18e5) Ei.restart(); }, 60000);
  }
  if (err) toast(err.message); if (!da) return; if (sp.neuAngemeldet() && lib.me) toast('Angemeldet. Das gilt jetzt wieder sechs Monate.');
  // Hat ein Album seine Spotify-Nummer bekommen, wandern eigene Angaben mit
  L.onLink(async (a, b) => { if (genres.overrides[a] && !genres.overrides[b]) { await genres.set(b, genres.overrides[a]); await genres.set(a, null); } if (notes.of(a) && !notes.of(b)) { await notes.set(b, notes.of(a)); await notes.set(a, ''); } for (const [k, v] of Object.entries(W.own.marks[a] || {})) await W.mark(b, k, v); });
  L.onFlush(() => { if ($('#side')) { if (idle()) render(true); else drawSide(); } }, e => toast(e.message));
  E.onEigen(() => { L.neuEigen(); W.index(); if (!$('#side')) return; if ((LISTY.includes(route[0]) || route[0] === 'shelf') && idle()) render(true); else drawSide(); });
  Wo.onNeu(neu => { if (neu && $('#side')) { if (idle() && (LISTY.includes(route[0]) || route[0] === 'history')) render(true); else drawSide(); } });
  parse(); if (route[0] === 'album') N.geoeffnet(route[1]); document.addEventListener('visibilitychange', () => { if (!document.hidden && route[0] === 'releases' && idle()) render(true); }); render(); drawPlayer(); P.initPlayer(drawPlayer); F.onFunk(drawPlayer, tick); P.onLaut(() => F.stop());
  if (route[0] === 'queue') openQueue();
  const send = () => { if (!document.hidden && sp.loggedIn()) L.flush().catch(() => {}); else if (document.hidden && sp.loggedIn() && H.unsent(Date.now() - 36e5).length) sharePlays().catch(() => {}); }; send(); addEventListener('online', send); document.addEventListener('visibilitychange', send); // Gemerktes gleich abschicken
  guard(() => syncNow()); Wo.starte(); Ab.starte();
  if (Ei.isNew()) { dlg.innerHTML = Ei.welcome(); dlg.returnValue = ''; dlg.showModal(); }
  setTimeout(() => { Ke.check().catch(e => console.warn(e.message)); Le.pullLeute(() => { if (['home', 'releases'].includes(route[0]) && idle()) render(true); }).catch(e => console.warn(e.message)); }, 25000); // ganz am Ende, das hat keine Eile
  // Zurück aus einer anderen App oder vom Handy: nachsehen, ob dort etwas dazukam
  const again = (ms, ruhe) => { if (!document.hidden && sp.loggedIn() && lib.albums.length && !sp.resting() && Date.now() - Math.max(lib.synced, lib.tried) > ms) syncNow(false, ms, ruhe).catch(e => console.warn(e.message)); };
  for (const [t, n] of [[document, 'visibilitychange'], [window, 'focus'], [window, 'pk:active']]) t.addEventListener(n, () => again(60000)); setInterval(() => again(9.5 * 60000, 30 * 60000), 60000); // pk:active kommt von der Mac-App
})();
