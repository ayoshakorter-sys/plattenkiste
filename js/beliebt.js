// Beliebte Titel: auf der Künstlerseite Apples Reihenfolge und das selbst Meistgehörte, auf der Albumseite ein kleiner Balken je Titel (Hörerzahlen von ListenBrainz).
// Beim Ansehen wird Spotify nicht gefragt. Die Spotify-Nummern kommen aus der Mediathek, dem eigenen Katalog und ListenBrainz, was dort fehlt, wird erst beim Antippen gesucht.
import * as L from './library.js';
import * as C from './catalog.js';
import * as AP from './apple.js';
import * as P from './player.js';
import * as H from './history.js';
import { rel } from './discover.js';
import { api, may } from './spotify.js';
import { bare, parts, twin, who } from './shard.js';
import { I } from './icons.js';
import { $, db, html, norm, morph, time } from './util.js';

const DAY = 864e5, ask = async (u, o) => { const r = await fetch(u, { signal: AbortSignal.timeout(20000), ...o }).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };
const post = b => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });

// ---- Welche Titel sind dasselbe Stück? ----
const SAME = /^((original|album|single|lp|explicit|clean|stereo|mono)( (mix|version))?|(\d{4} )?remaster(ed)?( \d{4})?( version)?|(\d{4} )?(digital )?remaster(ed)?|bonus( track)?|(feat|ft|featuring|with|from)\b.*)$/;
const OTHER = /\b(remix(es|ed)?|mix|edit|rework(ed)?|live|acoustic|unplugged|demo|instrumental|a ?cappella|karaoke|dub|sessions?|version|extended|slowed|sped up|take \d+)\b/;
/** k: das Stück ohne Angaben zur Fassung, v: die Fassung („live acoustic“, „radio edit“), leer beim Original */
export function song(name) {
  const v = [], keep = x => { const w = bare(x.replace(/[([\])]/g, ' ')); if (SAME.test(w)) return ''; if (OTHER.test(w)) { v.push(w); return ''; } return ' ' + w; };
  const cut = x => x.replace(/\s*[([]([^()[\]]*)[)\]]/g, (m, y) => keep(y)), s = cut(cut(String(name || ''))).replace(/^(.*\S)\s+[-–—]\s+(.+)$/, (m, h, x) => keep(x) ? m : h);
  const k = (bare(s) || bare(name) || norm(name)).replace(/ /g, ''); return { k, v: v.join(' '), f: k + '|' + v.join(' ') };
}
const COMP = /\b(greatest hits|best of|very best|anthology|collection|essentials?|hits|compilation|retrospective|playlist|classics|ultimate|gems)\b/i, VA = /^(various artists|verschiedene interpret)/i;
/** Je kleiner, desto eher ist es die Fassung, die man meint: Original vor Remix, Studioalbum vor Zusammenstellung */
const rough = (s, a) => (s.v ? (/^radio edit$|^edit$/.test(s.v) ? 4 : 8) : 0) + (a.va ? 3 : 0) + (a.type === 'compilation' || COMP.test(a.name) ? 2 : 0) + (a.type === 'single' ? 1 : 0);
/** Apples Liste zu einzelnen Stücken zusammenfassen: [{ k, l: Fassungen, die beste zuerst }]. Titel anderer, auf denen der Künstler nur Gast ist, fallen weg */
export function gather(rows, aid, name) {
  const m = new Map(), me = who(name);
  rows.forEach((x, i) => {
    if (x.artistId !== aid && !(parts(x.artistName).length < 5 && parts(x.artistName).some(y => who(y) === me))) return;
    const s = song(x.trackName), a = AP.albumOf(x); a.va = VA.test(x.collectionArtistName || ''); if (!m.has(s.k)) m.set(s.k, []); m.get(s.k).push({ x, s, a, w: rough(s, a) + i / 1000 });
  });
  return [...m].map(([k, l]) => ({ k, l: l.sort((p, q) => p.w - q.w) }));
}
const near = (a, b) => !a || !b || Math.abs(a - b) <= Math.max(9000, 0.07 * Math.max(a, b));

// ---- Speicher ----
let store, own, bars; const load = async () => { [store, own, bars] = await Promise.all([store || db.get('beliebt').catch(() => null), own || db.get('meinetop').catch(() => null), bars || db.get('albumhoerer').catch(() => null)]).then(l => l.map(x => x || {})); };
const ready = load(), trim = (o, n) => { Object.entries(o).sort((a, b) => b[1].t - a[1].t).slice(n).forEach(([k]) => delete o[k]); return o; };
const keep = () => db.set('beliebt', trim(store, 200)).catch(() => {});
const slim = a => ({ id: a.id, uri: a.uri || '', name: a.name, artists: a.artists, img: a.img, date: a.date || '', year: a.year || 0, type: a.type || 'album' });

// ---- Beliebt bei allen ----
/** { t, l: Titel, unsure } oder null, wenn gerade niemand antwortet */
async function build(id, name) {
  const loose = id.startsWith('~'), have = loose ? [] : L.albumsBy(id), e = await C.artistEntry(name).catch(() => null), titles = new Set(have.map(a => AP.bare(a.name)));
  const files = e && (loose || !e.aid || e.aid === id || e.albums.some(a => titles.has(AP.bare(a.name)))) ? e.albums : []; let aid = rel.ap[id] > 0 ? rel.ap[id] : 0;
  const names = [...have, ...(e?.aid === id || loose ? files : [])].map(a => a.name), known = new Map(); let sure = aid > 0;
  const learn = (a, w) => (a.tracks || []).forEach(t => { const s = song(t.name); if (!known.has(s.k)) known.set(s.k, []); known.get(s.k).push({ t, s, a, w: w + rough({ v: '' }, a) }); });
  have.forEach(a => learn(a, L.lib.byId.has(a.id) ? 0 : 1)); files.forEach(a => learn(a, 1));
  // Dieselben Angaben wie die Künstlerseite, damit Apple nur einmal gefragt wird
  if (!aid) { const c = await AP.catalog(name, names).catch(() => null); if (!c) return null; aid = c.id; sure = c.sure; if (!aid) return { l: [] }; }
  const raw = await AP.songsOf(aid).catch(() => null); if (!raw) return null; const rows = gather(raw, aid, name), want = new Set(names.map(twin));
  // Gleich heißende Künstler: ein bekanntes Album oder drei bekannte Stücke müssen dabei sein
  if (!sure && !raw.some(x => want.has(twin(AP.albumOf(x).name))) && rows.filter(x => known.has(x.k)).length < 3) return { l: [], unsure: true };
  const all = rows.slice(0, 10);
  const l = all.map(({ l }) => {
    const c = l[0], hit = (known.get(c.s.k) || []).filter(h => /^spotify:track:\w{22}$/.test(h.t.uri || '') && (h.s.v === c.s.v ? near(h.t.ms, c.x.trackTimeMillis) : !h.s.v)).sort((p, q) => p.w - (twin(p.a.name) === twin(c.a.name) ? 2 : 0) - q.w + (twin(q.a.name) === twin(c.a.name) ? 2 : 0))[0], x = c.x, main = x.artistId === aid;
    const t = { uri: '', name: x.trackName, artists: x.artistName, ms: x.trackTimeMillis || 0, n: x.trackNumber, d: x.discNumber, explicit: x.trackExplicitness === 'explicit', aid: main && !loose ? id : '', album: slim(c.a) };
    return { t: hit ? { ...t, uri: hit.t.uri, name: hit.t.name, artists: hit.s.v === c.s.v ? t.artists : hit.t.artists || name, ms: hit.t.ms || t.ms, n: hit.t.n, d: hit.t.d, album: slim({ ...hit.a, img: (!L.lib.byId.has(hit.a.id) && twin(hit.a.name) === twin(c.a.name) && c.a.img) || hit.a.img || c.a.img }) } : t, l: l.filter(y => y.s.f === c.s.f).slice(0, 4) };
  });
  // Den Rest kennt oft ListenBrainz, auch unter dem Namen einer anderen Ausgabe
  const open = l.filter(y => !y.t.uri), q = [], add = (artist_name, release_name, track_name) => { if (!q.some(y => y.artist_name === artist_name && y.release_name === release_name && y.track_name === track_name)) q.push({ artist_name, release_name, track_name }); }, short = s => s.replace(/\s*[([].*$/, '') || s;
  // Spotify schreibt Gäste und Fassungen anders als Apple: „A, B“, „Titel (feat. B)“, „Titel - Live“
  const tries = ({ x, a, s }) => { const cast = parts(x.artistName).slice(1), z = short(x.trackName), l = [[x.artistName, a.name, x.trackName], [name, short(a.name), s.v ? x.trackName : z]]; if (cast.length > 1) l.push([cast.join(', '), short(a.name), z], [cast.join(', '), short(a.name), `${z} (feat. ${cast.slice(1).join(' & ')})`]); if (s.v) l.push([name, short(a.name), `${z} - ${/\blive\b/.test(s.v) ? 'Live' : /[([]([^()[\]]+)[)\]]/.exec(x.trackName)?.[1] || ''}`]); return l; }; open.forEach(y => y.l.forEach(c => tries(c).forEach(z => add(...z))));
  const got = q.length ? await ask('https://labs.api.listenbrainz.org/spotify-id-from-metadata/json', post(q)) : [], num = z => (got || []).find(y => y.artist_name === z[0] && y.release_name === z[1] && y.track_name === z[2])?.spotify_track_ids?.[0];
  open.forEach(y => { for (const c of y.l) for (const z of tries(c)) { const s = num(z); if (/^\w{22}$/.test(s || '')) { y.t.uri = 'spotify:track:' + s; Object.assign(y.t, { ms: c.x.trackTimeMillis || y.t.ms, n: c.x.trackNumber, d: c.x.discNumber, album: slim(c.a) }); return; } } });
  return { l: l.map(y => y.t), aid };
}

// ---- Von dir ----
let idx = null, idxAt = '';
/** Eigene Zahlen nach Künstler, aus dem Verlauf beider Geräte */
function plays(name) {
  const at = H.hist.list.length + '|' + (H.hist.list[0]?.t || 0) + '|' + H.months().length; if (at !== idxAt) { idxAt = at; idx = new Map(); const r = H.review(''), al = new Map(r.al); r.tr.forEach(([, v]) => { const k = who(v[2]); if (!idx.has(k)) idx.set(k, []); idx.get(k).push({ v, al: al.get(v[4]) }); }); idx.from = r.from; }
  return idx.get(who(name)) || [];
}
const RANGE = ['long_term', 'medium_term', 'short_term'];
/** Spotifys Auswertung der eigenen Lieblingstitel: eine Anfrage am Tag, reihum für ein Jahr, ein halbes Jahr und vier Wochen */
async function pullOwn() {
  await ready; if (!may('user-top-read') || own.t > Date.now() - DAY) return false; const time_range = RANGE[(own.n || 0) % 3]; own.t = Date.now();
  try {
    const r = await api('/me/top/tracks?' + new URLSearchParams({ limit: 50, time_range }), { bg: 'sync' }); own.n = (own.n || 0) + 1;
    (own.r ||= {})[time_range] = (r?.items || []).filter(t => /^spotify:track:/.test(t?.uri || '')).map(t => ({ ...L.slimTrack(t), aid: t.artists?.[0]?.id || '', album: t.album?.id ? slim(L.slimAlbum(t.album)) : null })); return true;
  } catch (e) { own.t = Date.now() - DAY * 0.9; console.warn(e.message); return false; } finally { db.set('meinetop', own).catch(() => {}); }
}
/** Was von diesem Künstler hier am meisten lief: [{ …Titel, plays }], leer, wenn es noch nichts zu sagen gibt */
function mine(id, name) {
  const m = new Map(), up = (t, w, n) => { const k = song(t.name).k, o = m.get(k); if (!o) m.set(k, { ...t, w, plays: n, top: n }); else { o.w += w; o.plays += n; if (n > o.top) Object.assign(o, t, { top: n }); } };
  plays(name).forEach(({ v: [n, title, artist, uri, alb, img, ms], al }) => { if (!/^spotify:track:/.test(uri)) return; const a = L.lib.byId.get(alb) || L.peek(alb); up({ uri, name: title, artists: artist, ms, aid: id.startsWith('~') ? '' : id, album: alb ? { id: alb, uri: 'spotify:album:' + alb, name: a?.name || al?.[1] || '', artists: a?.artists || [{ id: al?.[4] || '', name: artist }], img: img || a?.img || '' } : null }, n, n); });
  Object.values(own?.r || {}).forEach(l => l.forEach((t, i) => { if (t.aid === id || parts(t.artists).some(y => who(y) === who(name))) up(t, (50 - i) / 5, 0); }));
  const l = [...m.values()].filter(t => t.plays > 1 || t.w > t.plays).sort((a, b) => b.w - a.w || b.plays - a.plays).slice(0, 10); return l.length > 1 ? l : [];
}

// ---- Balken auf der Albumseite ----
/** Hörer je Titel (0 heißt unbekannt), null, wenn die Zahlen zu dünn sind. Schwellen aus Stichproben: einzelne Aufnahmen zählt ListenBrainz manchmal doppelt geführt und dann fast leer */
export function solid(v) {
  if (v.length < 4) return null; const top = Math.max(...v), s = [...v].sort((a, b) => a - b), ok = v.filter(n => n >= top * 0.02).length;
  return s[Math.floor(s.length / 2)] < 20 || ok <= v.length * 0.75 ? null : v.map(n => n >= top * 0.02 ? n : 0);
}
const barKey = a => who(a.artists[0]?.name || '') + '|' + twin(a.name) + '|' + a.tracks.length, asked = new Map();
/** MusicBrainz-Nummern der Titel: schon dabei, sonst eine Anfrage, wenn das Album dort bekannt ist */
async function recsOf(a) {
  if (a.tracks.filter(t => t.rec).length > a.tracks.length * 0.75) return a.tracks.map(t => t.rec || ''); const main = a.main || a.artists[0]?.name || '';
  const rg = a.rg || (/^rg/.test(a.id) ? a.id.slice(2) : (await C.artistEntry(main).catch(() => null))?.albums.find(x => twin(x.name) === twin(a.name))?.rg); if (!rg) return [];
  const u = C.uuid(rg), d = await ask('https://api.listenbrainz.org/1/metadata/release_group/?' + new URLSearchParams({ release_group_mbids: u, inc: 'recording' })); if (!d) return null;
  const l = (d[u]?.recording?.mediums || []).flatMap(m => m.tracks || []), by = new Map(l.map(t => [song(t.name).f, t.recording_mbid]));
  return a.tracks.map((t, i) => by.get(song(t.name).f) || (l.length === a.tracks.length ? l[i].recording_mbid : ''));
}
async function pullBars(a) {
  const ids = await recsOf(a); if (!ids) return null; const some = [...new Set(ids.filter(Boolean))]; if (some.length <= ids.length * 0.75) return { v: null };
  const d = await ask('https://api.listenbrainz.org/1/popularity/recording', post({ recording_mbids: some })); if (!d) return null;
  const m = new Map(d.map(x => [x.recording_mbid, x.total_user_count || 0])); return { v: solid(ids.map(x => m.get(x) || 0)) };
}

export function beliebt(ui) {
  const { TR, fold, folds, cover, eq, trackStar, openMenu, favTrack, startRadio, route, isNow } = ui, tab = new Map(), wide = new Set(), busy = new Set(), failed = new Set(), late = new Set();
  const here = id => route()[0] === 'artist' && route()[1] === id, fresh = x => x && x.t > Date.now() - (x.l.length ? 7 : 1) * DAY;
  /** Welche Liste gerade zu sehen ist: Beliebt, oder Von dir, wenn es nur die gibt */
  const view = (id, name) => { const p = store?.[id]?.l || [], m = mine(id, name), k = m.length && (tab.get(id) === 'own' || (!p.length && store?.[id])) ? 'own' : ''; return { p, m, k, l: k ? m : p }; };
  const line = (t, i, name, own) => {
    if (t.uri) TR.set(t.uri, t); const small = [own && t.plays > 1 ? html`${t.plays}-mal gehört` : '', norm(t.artists) !== norm(name) ? t.artists : ''].filter(Boolean), al = t.album?.name;
    return html`<div class="track wa ${t.uri && isNow(t) ? 'on' : ''}" ${t.uri ? html`data-uri="${t.uri}"` : ''} data-i="${i}"><button class="tmain" data-act="pop-play"><span class="ca">${cover(t.album?.img)}${eq()}</span><span class="tt"><span>${t.name}${t.explicit ? html`<i class="ex" title="Explicit">E</i>` : ''}</span>${small.length || al ? html`<small>${small.map((x, i) => html`${i ? ' · ' : ''}${x}`)}${al ? html`<i class="pal">${small.length ? ' · ' : ''}${al}</i>` : ''}</small>` : ''}</span><span class="ta">${al || ''}</span><time>${t.ms ? time(t.ms) : ''}</time></button>${trackStar(t)}<button class="icon tm" data-act="${t.uri ? 'track-menu' : 'pop-menu'}" aria-label="Mehr zu ${t.name}">${I.more}</button></div>`;
  };
  function block(id, name) {
    const x = store?.[id], { p, m, k, l } = view(id, name), box = h => html`<div class="pop" data-id="${id}" data-name="${name}">${h}</div>`;
    if (!l.length && !failed.has(id) && !late.has(id) && !fresh(x)) return box(html`<div class="pwait" role="status" aria-label="Lädt">${Array.from({ length: 5 }, () => html`<div></div>`)}</div>`);
    if (!l.length) return !failed.has(id) && !late.has(id) ? '' : box(html`<p class="hint">${failed.has(id) ? 'Apple Music antwortet gerade nicht. Bitte gleich noch einmal versuchen.' : x?.unsure ? 'Mehrere Künstler heißen so, deshalb lasse ich die Liste hier weg.' : 'Dazu habe ich leider nichts gefunden.'}</p>`);
    const all = wide.has(id + k), n = all ? 10 : 5, since = H.review('').from, top = Object.values(own?.r || {}).some(r => r.length);
    return box(html`<div class="filters">${m.length && p.length ? html`<div class="seg" role="group" aria-label="Beliebte Titel">${[['', 'Beliebt'], ['own', 'Von dir']].map(([v, t]) => html`<button data-act="pop-tab" data-v="${v}" class="${k === v ? 'on' : ''}" aria-pressed="${k === v ? 'true' : 'false'}">${t}</button>`)}</div>` : ''}${l.filter(t => t.uri).length > 1 ? html`<button class="link" data-act="pop-all">Alle abspielen</button>` : ''}</div>
      <div class="tracks">${l.slice(0, n).map((t, i) => line(t, i, name, k))}</div>${l.length > 5 ? html`<button class="link pmore" data-act="pop-more" aria-expanded="${all ? 'true' : 'false'}">${all ? 'Weniger' : `${l.length - 5} weitere`}</button>` : ''}
      <p class="hint slim">${k ? `Aus deinem Verlauf${since ? ` seit ${new Date(since).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}${top ? ' und Spotifys Auswertung deiner Lieblingstitel' : ''}` : 'Reihenfolge nach Apple Music'}</p>`);
  }
  const draw = (id, name) => { const b = $('#pop'); if (b && here(id)) { morph(b, block(id, name)); ui.paint(); } };
  async function open(id, name) {
    await ready; if (busy.has(id)) return; busy.add(id); failed.delete(id);
    try {
      if (store[id]) draw(id, name);
      const top = pullOwn().then(ok => { if (ok) draw(id, name); }).catch(() => {});
      if (!fresh(store[id])) { const x = await build(id, name).catch(e => { console.warn(e.message); return null; }); if (x) { store[id] = { ...x, t: Date.now() }; x.l.length ? late.delete(id) : late.add(id); keep(); } else if (!store[id]?.l.length) failed.add(id); }
      draw(id, name); await top;
    } finally { busy.delete(id); }
  }
  /** Nur was aufgeklappt ist, wird geladen */
  const look = () => { const b = $('details[data-fold=pop][open] .pop'); if (b && here(b.dataset.id) && !(fresh(store?.[b.dataset.id]) && own?.t > Date.now() - DAY) && !failed.has(b.dataset.id)) open(b.dataset.id, b.dataset.name); };
  document.addEventListener('toggle', e => { if (e.target.dataset?.fold !== 'pop' || !e.target.open) return; const b = $('.pop', e.target); if (b) failed.delete(b.dataset.id); look(); }, true);
  let lookT; const popFold = (id, name) => { if (!name) return ''; clearTimeout(lookT); if (folds.has('pop')) lookT = setTimeout(look, 60); return html`<div class="popf">${fold('pop', 'Beliebte Titel', block(id, name))}</div>`; };

  const at = b => { const { id, name } = b.closest('.pop').dataset, v = view(id, name); return { id, name, ...v, t: v.l[+b.closest('.track')?.dataset.i] }; };
  const list = (l, t) => P.playList(l.slice(t ? l.indexOf(t) : 0).filter(x => x.uri).map(x => x.uri));
  /** Titel ohne Nummer: Album finden (steht es in keinem offenen Verzeichnis, ist das eine Suche), dann nach Namen */
  async function find({ id, name, l, t }) {
    const real = await L.realId(t.album.id), s = song(t.name), x = (L.lib.byId.get(real) || L.peek(real))?.tracks?.find(y => /^spotify:track:/.test(y.uri || '') && song(y.name).f === s.f);
    if (x) t.uri = x.uri; else { await P.playByName('spotify:album:' + real, t.name, t.d > 1 ? 0 : Math.max(0, (t.n || 1) - 1)); const y = P.player.track; if (y && /^spotify:track:/.test(y.uri) && song(y.name).k === s.k) t.uri = y.uri; }
    if (t.uri) { t.album = { ...t.album, id: real, uri: 'spotify:album:' + real }; keep(); draw(id, name); } if (x) await list(l, t);
  }
  const ACT = {
    'pop-tab': b => { const { id, name } = at(b); tab.set(id, b.dataset.v); draw(id, name); },
    'pop-more': b => { const { id, name, k } = at(b), y = id + k; wide.has(y) ? wide.delete(y) : wide.add(y); draw(id, name); },
    'pop-all': b => list(at(b).l),
    'pop-play': async b => { const row = b.closest('.track'), x = at(b); if (row.classList.contains('on')) return P.toggle(); P.prime(); row.classList.add('wait'); try { await (x.t.uri ? list(x.l, x.t) : find(x)); } finally { row.classList.remove('wait'); } },
    'pop-menu': (b, x, y) => { const { t, name } = at(b); openMenu(x, y, [{ t: 'Lieblingstitel an oder aus', do: () => favTrack(t) }, { t: 'Radio zu diesem Titel', do: () => startRadio(name, t.aid, t.name, '') }, t.album?.id && { t: 'Zum Album', do: () => { location.hash = '#/album/' + t.album.id; } }]); },
  };

  /** Balken in die schon gezeichnete Titelliste setzen. Sie liegen unter der Dauer und brauchen keinen Platz, deshalb springt nichts */
  function paintBars(a, v, neu) {
    const rows = [...document.querySelectorAll('#view .tracks > :not(h3)')].filter(x => x.matches('.track,.offw,.off')); if (rows.length !== v.length) return; const top = Math.max(...v), rank = [...v].sort((x, y) => y - x), n = v.length;
    rows.forEach((r, i) => { const el = $('time', r); if (!el || !v[i] || $('.pb', el)) return; const p = rank.indexOf(v[i]) + 1, x = document.createElement('i'); x.className = 'pb' + (neu ? ' neu' : ''); x.style.setProperty('--p', Math.max(0.06, v[i] / top).toFixed(2)); x.title = p === 1 ? 'Meistgehört auf diesem Album' : `Platz ${p} von ${n} auf diesem Album, nach Hörern bei ListenBrainz`; if (p === 1) { x.setAttribute('role', 'img'); x.setAttribute('aria-label', x.title); } else x.setAttribute('aria-hidden', 'true'); el.append(x); });
  }
  /** Nach jedem Zeichnen der Albumseite aufrufen: Bekanntes steht sofort, Neues wird in Ruhe geholt */
  function albumBars(id, a, wait) {
    if (!a.tracks?.length || !a.name || !a.artists[0]?.name) return; const k = barKey(a), x = bars?.[k]; if (x?.v) paintBars(a, x.v); if (wait || (x && x.t > Date.now() - 30 * DAY) || asked.get(k) > Date.now() - 6e5 || a.tracks.length < 4) return;
    asked.set(k, Date.now()); const on = () => route()[0] === 'album' && [id, L.linked(id)].includes(route()[1]);
    setTimeout(async () => { if (!on()) return asked.delete(k); await ready; const y = fine(bars[k]) || await pullBars(a).catch(() => null); if (!y) return; if (y !== bars[k]) { bars[k] = { ...y, t: Date.now() }; db.set('albumhoerer', trim(bars, 300)).catch(() => {}); } if (y.v && on()) paintBars(a, y.v, !x); }, 500);
  }
  const fine = x => x && x.t > Date.now() - 30 * DAY ? x : null;
  return { popFold, albumBars, ACT };
}
