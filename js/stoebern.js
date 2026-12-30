// Seiten zum Stöbern: Kiste durchblättern, Zeitmaschine, Lücken, Radio, Mitwirkende, Songtext, Rückblick.
// Die Bausteine der Oberfläche (Karten, Köpfe, Reihen) kommen aus app.js herein.
import * as L from './library.js';
import * as X from './explore.js';
import * as K from './press.js';
import * as Y from './lists.js';
import * as H from './history.js';
import * as E from './essential.js';
import { credits, cachedCredits, cachedWorks, works, albumOfRec } from './credits.js';
import { lyrics } from './lyrics.js';
import { kexp, pullKexp } from './kexp.js';
import * as P from './leute.js';
import { needle } from './needle.js';
import { daily } from './home.js';
import { genres } from './genres.js';
import { player, position } from './player.js';
import { uuid, rgCover } from './catalog.js';
import { bare, who } from './shard.js';
import { I } from './icons.js';
import { $, db, html } from './util.js';

export function stoebern(ui) {
  const { head, row, card, cover, shelfCard, artistLinks, pretty, exp, empty, spinner, route, idle, render, nAlb, wide, seedCard, taste, trackStar, longTime, hab } = ui;
  const num = n => n.toLocaleString('de-DE'), back = () => wide.matches ? '' : 'library', here = r => route()[0] === r, again = r => () => { if (here(r) && idle()) render(true); };

  // ---------- 1/2 Mitwirkende und Samples ----------
  const crOpen = new Set();
  const personUrl = p => `#/person/${p.id}/${encodeURIComponent(p.name)}`;
  /** Block auf der Albumseite. Lädt erst, wenn man danach fragt, denn MusicBrainz antwortet langsam. */
  function creditBlock(a) {
    const c = cachedCredits(a), busy = crOpen.has(a.id); if (!c) return html`<button class="pill" data-act="credits" data-id="${a.id}" ${busy ? html`disabled` : ''}>${I.artist}${busy ? 'Suche Mitwirkende …' : 'Mitwirkende und Samples zeigen'}</button>`;
    const made = c.people.filter(p => p.r.includes('Produktion')).slice(0, 4);
    const all = crOpen.has(a.id + '+'), l = all ? c.people : c.people.slice(0, 12), smp = (t, l) => l.length ? html`<h3 class="sm">${t}</h3><div class="smps">${l.map(s => html`<button data-act="sample" data-rec="${s.rec}" data-artist="${s.artist}" data-title="${s.title}"><b>${s.title}</b><span>${s.artist}</span><small>in „${s.t}“</small></button>`)}</div>` : '';
    return html`${made.length ? html`<p class="made">Produziert von ${made.map((p, i) => html`${i ? (i === made.length - 1 ? ' und ' : ', ') : ''}<a href="${personUrl(p)}">${p.name}</a>`)}</p>` : ''}${l.length ? html`<div class="creds">${l.map(p => html`<a href="${personUrl(p)}"><b>${p.name}</b><span>${p.r.join(', ')}</span></a>`)}</div>${c.people.length > l.length ? html`<button class="link" data-act="credits-all" data-id="${a.id}">Alle ${c.people.length} zeigen</button>` : ''}` : html`<p class="hint">Zu diesem Album hat bei MusicBrainz noch niemand Mitwirkende eingetragen.</p>`}${c.dg ? html`<p class="hint slim">Mitwirkende laut Discogs.</p>` : ''}${smp('Darin gesampelt', c.from)}${smp('Von anderen gesampelt', c.by)}${leads(c).map(p => alsoBy(p, a))}`;
  }
  /** Eine Zeile für den zugeklappten Zustand */
  const creditLine = a => { const c = cachedCredits(a), m = c?.people.filter(p => p.r.includes('Produktion')).slice(0, 2).map(p => p.name) || []; return m.length ? 'Produziert von ' + m.join(' und ') : c?.people.length ? `${c.people.length} Mitwirkende` : ''; };
  /** Die zwei, von denen man am ehesten mehr hören will: wer produziert hat und wer am meisten mitspielt */
  const leads = c => [...new Set([c.people.find(p => p.r.includes('Produktion')), c.people.find(p => p.p && !p.r.includes('Produktion'))].filter(Boolean))];
  function alsoBy(p, a) {
    const w = cachedWorks(p.id); if (!w) return ''; const me = new Set(a.artists.map(x => who(x.name))), l = w.l.filter(x => !me.has(who(x.artist)) && who(x.artist) !== who(p.name)).slice(0, 12); if (l.length < 2) return '';
    return row(html`Auch mit ${p.name}`, l.map(x => shelfCard({ ...x, sp: '', sub: html`${artistLinks([{ name: x.artist }])}<br>${[x.year, x.r[0]].filter(Boolean).join(' · ')}` })), { more: [personUrl(p), 'Alles'] });
  }
  /** Beim Lesen einer Albumseite von selbst nachladen, aber erst nach einem Moment und ohne Fehlermeldung */
  let quietT; function quiet(id, morph) {
    clearTimeout(quietT); quietT = setTimeout(async () => {
      const on = () => here('album') && route()[1] === id; if (!on()) return; const a = await L.meta(id); if (!a.name) return;
      try { if (!cachedCredits(a)) await loadCredits(id, morph); const c = cachedCredits(a); if (!c) return; for (const p of leads(c)) { if (!on()) return; if (!cachedWorks(p.id)) await works(p.id); if (on()) paintCred(a, morph); } } catch { /* dann eben auf Knopfdruck */ }
    }, 1400);
  }
  const paintCred = (a, m) => { const b = $('#cred'), k = $('#credk'); if (!b) return; m(b, creditBlock(a)); if (k) k.textContent = creditLine(a); };
  async function loadCredits(id, morph) {
    const a = await L.meta(id), draw = () => { if (route()[1] === id) paintCred(a, morph); };
    crOpen.add(id); draw(); try { if (!await credits(a)) throw new Error('MusicBrainz antwortet gerade nicht. Bitte gleich noch einmal versuchen.'); } finally { crOpen.delete(id); draw(); }
  }
  async function personView(id, name, put) {
    const mbz = id[0] !== 'd', fo = mbz && P.isFollowed(id), top = n => html`${head(n || 'Mitwirkende', mbz ? html`<button class="pill follow ${fo ? 'on' : ''}" data-act="follow-person" data-id="${id}" data-name="${n}" aria-pressed="${fo ? 'true' : 'false'}">${fo ? I.check : I.plus}${fo ? 'Gefolgt' : 'Folgen'}</button>` : '', 'zurück')}<div class="chips subs nav"><a href="#/artist/${encodeURIComponent('~' + n)}">Eigene Alben</a>${mbz ? html`<a href="#/net/m${id}/${encodeURIComponent(n)}">Künstler-Netz</a>` : ''}</div>`;
    put(html`${top(name)}${spinner}`); const w = await works(id); if (!w) return put(html`${top(name)}${empty('Gerade keine Antwort', 'MusicBrainz ist überlastet. Bitte gleich noch einmal versuchen.')}`);
    const many = w.l.filter(x => x.n > 1), one = w.l.filter(x => x.n < 2), sub = x => html`${artistLinks([{ name: x.artist }])}<br>${x.year || ''}${x.r.length ? ` · ${x.r.join(', ')}` : ''}`, grid = l => html`<div class="grid">${l.map(x => shelfCard({ ...x, sp: '', sub: sub(x) }))}</div>`;
    put(html`${top(w.name || name)}<p class="hint slim">${w.r.join(', ')}${w.total ? ` · auf ${num(w.total)} Aufnahmen` : ''}</p>${w.l.length ? html`${many.length ? html`<h2>Auf diesen Alben dabei</h2>${grid(many)}` : ''}${one.length ? html`<h2>Mit einem Stück dabei</h2>${grid(one)}` : ''}` : empty('Nichts eingetragen', 'Zu dieser Person kennt MusicBrainz keine weiteren Aufnahmen.')}<p class="hint">Aus MusicBrainz und ListenBrainz, zusammengetragen von Freiwilligen.</p>`);
  }

  // ---------- 4 Kiste durchblättern ----------
  const deck = { src: null, l: [], i: 0, busy: false }; let dug = null;
  const mixed = l => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const dkey = x => bare(x.artist) + '|' + bare(x.title);
  const fromPress = x => ({ artist: x.artist, title: x.title, id: x.id, img: x.img, g: x.g || [], x: x.r.find(r => r.x)?.x || '', why: 'Besprochen von ' + K.SRC[x.r[0].s], u: x.r[0].u }), fromBest = x => ({ artist: x.artist, title: x.title, id: x.id, img: x.img, g: x.g || [], x: x.r.find(r => r.x)?.x || '', why: `Best of ${Y.best.y}: ${K.SRC[Y.best.lists[x.r[0].l].s]}`, u: Y.best.lists[x.r[0].l].u });
  const fromMark = (x, why, g) => ({ artist: x.artist, title: x.title, year: x.year, sp: x.sp, aid: x.aid, id: x.sp || (x.rg ? 'rg' + x.rg : ''), rg: x.rg, img: x.rg ? rgCover(uuid(x.rg), 500) : x.img, g: g || x.g || [], x: '', why });
  const DECKS = [['', 'Alles gemischt'], ['deins', 'Nach deinem Geschmack'], ['best', 'Best of'], ['press', 'Kritiken'], ['radio', 'Aus dem Radio'], ['wild', 'Weit weg von dir']];
  async function fill(src, arg) {
    // Beim direkten Sprung hierher sind Kritiken und Bestenlisten vielleicht noch nicht geladen
    if (!src || src === 'best' || src === 'press') await Promise.allSettled([Y.pullBest(() => {}), K.pullPress(() => {})]);
    const T = await X.tree(), mine = taste(), pickG = (gs, n, k = 1) => mixed(gs).slice(0, n).flatMap(g => mixed(T.albums(g, 40)).slice(0, k).map(x => fromMark(x, pretty(g), [g])));
    const wild = () => pickG(T.names.filter(g => T.size(g) > 5 && !mine.includes(g)), 40), own = () => pickG(mine.filter(g => T.size(g) > 3).slice(0, 40), 40, 2), press = () => K.press.l.slice(0, 120).map(fromPress), best = () => Y.open() ? Y.best.l.map(fromBest) : [];
    const radio = async () => { await pullKexp(() => {}).catch(() => {}); return kexp.list.filter(x => x.rg && !x.live).map(x => ({ ...fromMark(x, 'Lief gerade bei KEXP: ' + x.song), x: x.x })); };
    if (src === 'jahr') return (await X.fromYear(+arg)).map(x => fromMark(x, String(arg))); if (src === 'genre') return [arg, ...mixed([...T.under(arg)]).slice(0, 12)].flatMap(g => T.albums(g, 40).map(x => fromMark(x, pretty(g), [g])));
    if (src === 'best') return best(); if (src === 'press') return press(); if (src === 'radio') return radio(); if (src === 'deins') return own(); if (src === 'wild') return wild();
    return [...mixed(own()).slice(0, 25), ...mixed(wild()).slice(0, 12), ...mixed(press()).slice(0, 15), ...mixed(best()).slice(0, 20)];
  }
  async function digView(put, src = '', arg = '', fresh) {
    const key = src + '/' + arg; dug ||= new Set(await db.get('dug') || []);
    if (deck.src !== key || fresh) {
      put(html`${digHead(src, arg)}${spinner}`); const all = await fill(src, arg), seen = new Set();
      const ok = x => { const k = dkey(x); if (seen.has(k) || !x.img) return false; seen.add(k); return !L.ownedBy(x.artist, x.title); }, l = mixed(all.filter(ok));
      Object.assign(deck, { src: key, i: 0, l: [...l.filter(x => !dug.has(dkey(x))), ...l.filter(x => dug.has(dkey(x)))].slice(0, 120) });
    }
    put(drawDeck(src, arg));
  }
  const digHead = (src, arg) => html`${head('Kiste durchblättern', '', back())}<div class="chips subs nav srcs">${DECKS.filter(d => d[0] !== 'best' || Y.open()).map(([v, t]) => html`<a href="#/dig${v ? '/' + v : ''}" class="${src === v ? 'yes' : ''}">${t}</a>`)}${['jahr', 'genre'].includes(src) ? html`<a class="yes" href="#/dig/${src}/${encodeURIComponent(arg)}">${src === 'jahr' ? arg : pretty(arg)}</a>` : ''}</div>`;
  function drawDeck(src, arg) {
    const x = deck.l[deck.i]; if (!x) return html`${digHead(src, arg)}${empty(deck.l.length ? 'Kiste durch' : 'Diese Kiste ist leer', deck.l.length ? 'Du hast alles durchgesehen.' : 'Hier habe ich gerade nichts Neues für dich.', html`<button class="primary" data-act="dig-fresh">Neu mischen</button>`)}`;
    const id = x.id || '', next = deck.l.slice(deck.i + 1, deck.i + 3), saved = later() && id && inLater(id);
    if (id && !L.peek(id)) L.seed([{ id, rg: x.rg || (id.startsWith('rg') ? id.slice(2) : ''), uri: x.sp ? 'spotify:album:' + x.sp : '', name: x.title, artists: [{ id: x.aid || '', name: x.artist }], img: x.img, big: x.img, date: String(x.year || ''), year: x.year || 0, label: '', type: 'album', total: 0, added: '', tracks: null }]);
    return html`${digHead(src, arg)}<div class="deck" data-dig="${id}"><div class="pile">${[...next].reverse().map((n, k) => html`<span class="und u${next.length - k}">${cover(n.img)}</span>`)}<a class="top" id="dtop" href="${id ? '#/album/' + id : '#/dig'}" draggable="false">${cover(x.img)}</a></div>
      <div class="dinf"><p class="why">${x.why}</p><h2>${x.title}</h2><div class="by">${artistLinks([{ id: x.aid || '', name: x.artist }])}${x.year ? html` <small>${x.year}</small>` : ''}</div>${x.g.length ? html`<div class="gl">${[...new Set(x.g.map(pretty))].slice(0, 4).map(n => html`<a href="${exp(x.g.find(g => pretty(g) === n))}">${n}</a>`)}</div>` : ''}${x.x ? html`<p class="dx">${x.x}</p>` : ''}
      <div class="dbtns"><button class="pill" data-act="dig-skip">${I.close}Weiter</button><button class="pill" data-act="needle" data-id="${id}" ${id ? '' : html`disabled`}>${needle.on && needle.id === id ? html`${I.pause}Stopp` : html`${I.play}Reinhören`}</button><button class="pill" data-act="dig-keep" ${id ? '' : html`disabled`}>${saved ? I.check : I.plus}Merken</button></div>
      <p class="hint">${wide.matches ? 'Pfeil links: weiter. Pfeil rechts: merken. Leertaste: reinhören.' : 'Nach links wischen: weiter. Nach rechts: merken.'}</p></div></div>`;
  }
  async function digStep(keep) {
    const x = deck.l[deck.i]; if (!x) return; dug.add(dkey(x)); db.set('dug', [...dug].slice(-4000)).catch(() => {});
    const t = $('#dtop'); if (t && !matchMedia('(prefers-reduced-motion: reduce)').matches) { t.style.transition = 'transform .22s ease-in, opacity .22s'; t.style.transform = `translateX(${keep ? 120 : -120}%) rotate(${keep ? 9 : -9}deg)`; t.style.opacity = '0'; await new Promise(r => setTimeout(r, 190)); }
    deck.i++; if (here('dig')) render(true); if (keep && x.id) await addLater(x.id);
  }

  // ---------- 5 Merkliste „Noch hören“: eine Crate mit festem Namen ----------
  const LATER = 'Noch hören', later = () => L.crates().find(c => L.crateName(c) === LATER), inLater = id => { const c = later(), a = L.lib.byId.get(id) || L.peek(id); return !!c && !!a && L.crateAlbums(c).some(x => L.sameAlbum(x, a)); };
  let making = null;
  async function addLater(id) { const c = later() || await (making ||= L.createCrate(LATER).finally(() => { making = null; })), ok = await L.addToCrate(c, id); ui.toast(ok ? L.listsLate() ? 'Steht auf „Noch hören“. Auf dem anderen Gerät erscheint es, sobald Spotify wieder mitmacht.' : 'Steht auf „Noch hören“' : 'Steht schon auf „Noch hören“'); return ok; }
  async function toggleLater(id) { const c = later(), a = await L.meta(id), x = c && L.crateAlbums(c).find(y => L.sameAlbum(y, a)); if (x) { await L.removeFromCrate(c, x.id); ui.toast('Von „Noch hören“ genommen'); } else await addLater(id); render(true); }
  /** Gehört heißt: in den letzten 60 Tagen mindestens vier Stücke oder die Hälfte davon */
  const heardOf = as => { const m = new Map(), from = Date.now() - 60 * 864e5; H.hist.list.filter(x => x.t > from && x.album?.name).forEach(x => { const k = bare(x.artists[0]?.name || '') + '|' + bare(x.album.name); (m.get(k) || m.set(k, new Set()).get(k)).add(x.name); }); return as.filter(a => (m.get(bare(a.artists[0]?.name || '') + '|' + bare(a.name))?.size || 0) >= Math.min(4, Math.ceil((a.total || 8) / 2))); };
  const laterBar = as => { const n = heardOf(as).length; return n ? html`<p class="hint slim">${nAlb(n)} davon hast du inzwischen gehört. <button class="link" data-act="later-clear">Gehörte abhaken</button></p>` : ''; };
  async function clearHeard() { const c = later(); if (!c) return; for (const a of heardOf(L.crateAlbums(c))) await L.removeFromCrate(c, a.id); render(true); }

  // ---------- 6 Zeitmaschine ----------
  async function timeView(put, y, g = '') {
    const now = new Date().getFullYear(); y = Math.min(now, Math.max(1950, +y || 1950 + Math.floor(Math.random() * (now - 1955)))); if (!+route()[1]) { history.replaceState(history.state, '', '#/time/' + y); ui.setRoute(['time', String(y)]); }
    const all = await X.fromYear(y), gc = new Map(); all.forEach(x => x.g.forEach(k => gc.set(k, (gc.get(k) || 0) + 1))); const l = daily(g ? all.filter(x => x.g.includes(g)) : all, 60, y + g), own = L.shelf().filter(a => a.year === y && (!g || genres.subs(a).includes(g))), url = (v, k = '') => `#/time/${v}${k ? '/' + encodeURIComponent(k) : ''}`;
    put(html`${head('Zeitmaschine', html`<button class="link" data-act="time-dice">Zufälliges Jahr</button>`, back())}<div class="tm-y"><a class="icon tint" href="${url(y - 1, g)}" aria-label="Ein Jahr zurück">${I.back}</a><b id="ty">${y}</b><a class="icon tint fwd" href="${url(Math.min(now, y + 1), g)}" aria-label="Ein Jahr weiter">${I.back}</a></div><input class="years" type="range" min="1950" max="${now}" value="${y}" data-years aria-label="Jahr">
      <div class="chips subs nav srcs">${g && !gc.has(g) ? html`<a class="yes" href="${url(y)}">${pretty(g)}</a>` : ''}${[...gc].sort((a, b) => (b[0] === g) - (a[0] === g) || b[1] - a[1]).slice(0, 24).map(([k, n]) => html`<a href="${k === g ? url(y) : url(y, k)}" class="${k === g ? 'yes' : ''}">${pretty(k)} <small>${n}</small></a>`)}</div>
      ${l.length ? html`<h2 class="rowh">Das erschien ${y}<a class="link" href="#/dig/jahr/${y}">Durchblättern</a></h2><div class="grid">${l.map(x => shelfCard({ ...x, sub: html`${artistLinks([{ id: x.aid, name: x.artist }])}${x.g[0] ? html`<br>${pretty(x.g[0])}` : ''}` }))}</div>` : empty('Nichts gefunden', 'Aus diesem Jahr kenne ich mit dieser Auswahl kein Album.')}
      ${own.length ? html`<h2>Aus deiner Mediathek</h2><div class="grid">${own.map(a => card(a, undefined, '', true))}</div>` : ''}`);
  }

  // ---------- 7 Dir fehlt ----------
  let gaps = null, gapMax = 12;
  async function gapsView(put) {
    const top = head('Dir fehlt', '', back()), hint = html`<p class="hint slim">Wichtige Alben von Künstlern, die du sammelst, aber noch nicht hast.</p>`; if (!gaps || gaps.n !== L.lib.albums.length) {
      put(html`${top}${hint}${spinner}`); const fav = L.favArtistIds(), pl = new Map(H.most(60).artists.map(([a, n]) => [a.id, n])), by = new Map(); L.shelf().forEach(a => { const k = L.artistIds(a.artists[0]?.id)[0]; if (k) (by.get(k) || by.set(k, []).get(k)).push(a.name); });
      const as = L.artists().filter(a => by.has(a.id) && !/^various|^verschiedene/i.test(a.name)).sort((a, b) => (fav.has(b.id) * 6 + b.count + (pl.get(b.id) || 0) / 5) - (fav.has(a.id) * 6 + a.count + (pl.get(a.id) || 0) / 5)).slice(0, 160), l = [];
      for (const a of as) { const e = await E.quick(a.id, a.name, by.get(a.id)); const miss = (e?.top || []).filter(x => !L.ownedBy(a.name, x.title)); if (miss.length) l.push({ a, have: e.top.length - miss.length, all: e.top.length, miss }); }
      gaps = { n: L.lib.albums.length, l };
    }
    put(html`${top}${hint}${gaps.l.slice(0, gapMax).map(({ a, have, all, miss }) => row(a.name, miss.slice(0, 8).map(x => shelfCard({ ...x, artist: a.name, aid: a.id, sp: '' })), { more: ['#/artist/' + a.id, `${have} von ${all} hast du`] }))}${gaps.l.length > gapMax ? html`<button class="pill wide" data-act="gaps-more">Mehr Künstler</button>` : ''}${gaps.l.length ? '' : empty('Keine Lücken gefunden', 'Von deinen Künstlern hast du alles Wichtige, oder ich kenne sie noch nicht gut genug.')}`);
  }

  // ---------- 9 Radio ----------
  function kexpView() {
    pullKexp(again('kexp')).catch(e => { if (!kexp.list.length) ui.toast(e.message); }); const l = kexp.list, clock = t => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    const line = x => { const id = x.rg ? 'rg' + x.rg : ''; if (id && !L.peek(id)) L.seed([{ id, rg: x.rg, uri: '', name: x.title, artists: [{ id: '', name: x.artist }], img: x.img || rgCover(uuid(x.rg)), big: '', date: String(x.year || ''), year: x.year, label: x.label, type: 'album', total: 0, added: '', tracks: null }]);
      return html`<div class="track wa kx"><button class="tmain" data-act="kexp-play" data-id="${id}" data-artist="${x.artist}" data-title="${x.title}" data-name="${x.song}"><span class="ca">${cover(x.img)}${hab({ id, name: x.title, artists: [{ name: x.artist }] })}</span><span class="tt"><span>${x.song}</span><small>${x.artist}</small>${x.x ? html`<em>${x.x}</em>` : ''}</span><span class="ta">${x.title}${x.year ? ` (${x.year})` : ''}</span><time>${clock(x.t)}</time></button>${trackStar({ uri: '', name: x.song, artists: x.artist, ms: 0, album: { id, name: x.title, img: x.img, artists: [{ id: '', name: x.artist }] } })}<a class="icon" href="${id ? '#/album/' + id : '#/search'}" aria-label="Zum Album">${I.album}</a></div>`; };
    return html`${head('KEXP', html`<a class="link" href="#/dig/radio">Durchblättern</a>`, back())}<p class="hint slim">Was bei <a class="link" href="https://www.kexp.org" target="_blank" rel="noopener">KEXP</a> in Seattle läuft, ausgesucht von Menschen.${kexp.show ? ` Gerade: ${kexp.show}${kexp.host ? ` mit ${kexp.host}` : ''}.` : ''} Antippen spielt das Stück.</p>${l.length ? html`<div class="tracks">${l.map(line)}</div><button class="pill wide" data-act="kexp-more">Früher</button>` : spinner}`;
  }

  // ---------- 8 Songtext ----------
  let ly = { uri: '', d: null };
  async function lyricsView(put) {
    const t = player.track; if (!t) return put(html`${head('Songtext', '', back() || 'zurück')}${empty('Gerade läuft nichts', 'Starte ein Stück, dann steht hier der Text dazu.')}`);
    const top = html`${head(t.name, '', 'zurück')}<p class="by lyby">${artistLinks(t.artists)}</p>`; if (ly.uri !== t.uri) { ly = { uri: t.uri, d: null }; put(html`${top}${spinner}`); ly.d = await lyrics({ name: t.name, artists: t.artists.map(a => a.name).join(', '), album: t.album.name, ms: t.ms }).catch(e => ({ err: e.message })); if (player.track?.uri !== t.uri || !here('lyrics')) return; }
    const d = ly.d; if (!d) return;
    put(html`${top}${d.sync?.length ? html`<div class="lyr" id="lyr">${d.sync.map((z, i) => html`<button data-act="lyr" data-t="${z.t}" data-i="${i}">${z.x || '♪'}</button>`)}</div>` : d.text ? html`<div class="lyr still">${d.text.split('\n').map(z => html`<p>${z || ' '}</p>`)}</div>` : d.inst ? empty('Ohne Gesang', 'Dieses Stück ist instrumental.') : d.err ? empty('Gerade keine Antwort', 'Die Textsammlung ist nicht erreichbar. Bitte gleich noch einmal versuchen.') : empty('Kein Text gefunden', 'Für dieses Stück hat noch niemand einen Text eingetragen.')}<p class="hint">Songtexte: LRCLIB, eine offene Sammlung.</p>`); if (d.err) ly.uri = ''; lyTick(true);
  }
  let lyAt = -1, lyHand = 0; const touch = () => { lyHand = Date.now(); }; ['wheel', 'touchmove'].forEach(e => addEventListener(e, touch, { passive: true }));
  function lyTick(first) {
    const box = $('#lyr'); if (!box || !ly.d?.sync) return; const p = position() + 250; let i = -1; ly.d.sync.forEach((z, k) => { if (z.t <= p) i = k; }); if (i === lyAt && !first && box.querySelector('.on')) return; lyAt = i;
    box.querySelectorAll('.on').forEach(x => x.classList.remove('on')); const el = box.children[i]; if (!el) return; el.classList.add('on'); if (first || Date.now() - lyHand > 4000) el.scrollIntoView({ block: 'center', behavior: first ? 'auto' : 'smooth' });
  }

  // ---------- 10 Rückblick ----------
  function reviewView(p) {
    const ms = H.months(), y = String(new Date().getFullYear()), cur = p ?? ms[0] ?? y, r = H.review(cur === 'alles' ? '' : cur), name = k => k === 'alles' ? 'Alles' : k.length === 4 ? k : new Date(k + '-15').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }), yrs = [...new Set(ms.map(m => m.slice(0, 4)))];
    const best = r.h.indexOf(Math.max(...r.h)), when = best < 5 ? 'nachts' : best < 11 ? 'morgens' : best < 14 ? 'mittags' : best < 18 ? 'nachmittags' : best < 23 ? 'abends' : 'nachts', gc = new Map(); r.al.forEach(([id, v]) => { const a = L.lib.byId.get(id) || L.peek(id); if (a) genres.subs(a).slice(0, 3).forEach(g => gc.set(g, (gc.get(g) || 0) + v[0])); });
    const fresh = r.ar.filter(([, v]) => !L.inLibrary(v[1])).length;
    return html`${head('Rückblick', '', back())}<div class="chips subs nav srcs">${[...ms.slice(0, 12), ...yrs, 'alles'].map(k => html`<a href="#/review/${k}" class="${k === cur ? 'yes' : ''}">${name(k)}</a>`)}</div>
      ${r.n ? html`<div class="facts"><div><b>${longTime(r.ms)}</b><span>Musik gehört</span></div><div><b>${num(r.n)}</b><span>Stücke</span></div><div><b>${num(r.ar.length)}</b><span>Künstler, ${num(fresh)} davon nicht in deiner Mediathek</span></div><div><b>${when}</b><span>hörst du am meisten, um ${best} Uhr</span></div></div>
      ${row('Meistgehörte Alben', r.al.slice(0, 20).map(([id, v]) => seedCard(id, v)), { cls: 'big' })}
      <div class="two"><div><h2>Künstler</h2><ol class="rank">${r.ar.slice(0, 15).map(([n, v]) => html`<li><a href="#/artist/${encodeURIComponent(v[1] || '~' + n)}">${n}</a><span>${v[0]}</span></li>`)}</ol></div><div><h2>Stücke</h2><ol class="rank">${r.tr.slice(0, 15).map(([, v]) => html`<li><a href="${v[4] ? '#/album/' + v[4] : '#/history'}">${v[1]}<small>${v[2]}</small></a><span>${v[0]}</span></li>`)}</ol></div></div>
      ${gc.size ? html`<h2>Deine Genres</h2><div class="chips subs nav">${[...gc].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([g, n]) => html`<a href="${exp(g)}">${pretty(g)} <small>${n}</small></a>`)}</div>` : ''}` : empty('Noch nichts gezählt', 'Sobald du Musik hörst, füllt sich dein Rückblick.')}
      <p class="hint">Gezählt wird seit ${new Date(r.from).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}, auf jedem Gerät für sich.</p>`;
  }

  return {
    creditBlock, creditLine, quiet, loadCredits, personView, digView, digStep, timeView, gapsView, kexpView, lyricsView, lyTick, reviewView, laterBar, clearHeard, toggleLater, inLater, addLater, isLater: p => L.crateName(p) === LATER,
    moreCredits: (id, morph) => { crOpen.add(id + '+'); return L.meta(id).then(a => { const b = $('#cred'); if (b) morph(b, creditBlock(a)); }); }, moreGaps: () => { gapMax += 12; render(true); }, albumOfRec, freshDeck: () => { deck.src = null; render(); },
  };
}
