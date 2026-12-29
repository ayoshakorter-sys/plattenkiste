// „Auflegen“: Titel der Mediathek, einer Crate oder Playlist nach Tempo und Tonart, dazu was zu einem Titel passt. Werte: js/tempo.js
import * as L from './library.js';
import * as T from './tempo.js';
import { lib } from './library.js';
import { genres } from './genres.js';
import { grobOfTags } from './grob.js';
import { html, $ } from './util.js';
import { I } from './icons.js';

const TEMPI = [['', 'Jedes Tempo'], ['0-90', 'unter 90'], ['90-105', '90 bis 105'], ['105-118', '105 bis 118'], ['118-124', '118 bis 124'], ['124-128', '124 bis 128'], ['128-134', '128 bis 134'], ['134-142', '134 bis 142'], ['142-160', '142 bis 160'], ['160-999', 'über 160']];
const ART = [['', 'Eigene'], ['bpm', 'Tempo'], ['ton', 'Tonart']];
export default function dj(ui) {
  const { head, trackRow, empty, spinner, toast, TR } = ui, st = { bpm: '', ton: '', g: '', sort: 'bpm', max: 100 }; let last = 0, tickT, shown = [], name = '';
  const tick = r => () => { clearTimeout(tickT); tickT = setTimeout(() => { if (ui.route().join('/') === r && ui.idle()) { last = Date.now(); ui.render(true); } }, T.tempo.left() ? Math.max(0, 1500 - (Date.now() - last)) : 0); };
  /** Tempo und Tonart in einer Titelzeile */
  const mark = t => { if (ui.prefs.tempo === false) return ''; const x = T.of(t.uri); return x ? html`<i class="tpo" title="${x.exakt.toLocaleString('de-DE')} BPM${x.ton ? `, ${x.ton}` : ''}${x.selbst ? ', aus der Hörprobe berechnet' : ''}"><b>${x.selbst ? '~' : ''}${x.bpm}</b>${x.rad ? html` ${x.rad}` : ''}</i>` : ''; };
  /** Für die Titel einer offenen Seite nachsehen, sie zeichnet sich dann selbst neu */
  const look = (ts, album) => { if (ui.prefs.tempo !== false) T.want(album ? ts.map(t => ({ ...t, album })) : ts, tick(ui.route().join('/'))).catch(() => {}); };
  const mine = () => { const seen = new Set(), out = []; for (const a of L.shelf()) for (const t of a.tracks || []) { if (!T.idOf(t.uri)) continue; const k = L.trackKey(t.artists || '', t.name); if (seen.has(k)) continue; seen.add(k); out.push({ ...t, album: { ...a, tracks: null } }); } return out; };
  const lib0 = { n: -1, l: [] }, all = () => { if (lib0.n !== lib.albums.length) { lib0.l = mine(); lib0.n = lib.albums.length; } return lib0.l; };
  const tagsOf = t => { const a = t.album && (lib.byId.get(t.album.id) || t.album); return a?.artists ? grobOfTags(genres.subs(a)) : new Set(); };
  const sorted = (l, by) => by === 'bpm' ? [...l].sort(T.nachTempo) : by === 'ton' ? [...l].sort(T.nachTon) : l;
  const sortSeg = (cur, act, id = '') => html`<div class="seg" role="group" aria-label="Reihenfolge">${ART.map(([v, t]) => html`<button data-act="${act}" data-v="${v}" data-id="${id}" class="${cur === v ? 'on' : ''}" aria-pressed="${cur === v ? 'true' : 'false'}">${t}</button>`)}</div>`;
  const rows = l => html`<div class="tracks djt" id="ex">${l.map(t => trackRow(t, 0, '', { art: true, artist: true, act: 'play-one' }))}</div>`;
  const stand = l => { const n = l.filter(t => T.of(t.uri)).length, q = l.filter(t => !T.known(t.uri)).length; return T.tempo.error ? 'Die Quelle für Tempo und Tonart antwortet gerade nicht. Ich versuche es beim nächsten Öffnen wieder.' : q ? `Tempo und Tonart: ${n.toLocaleString('de-DE')} von ${l.length.toLocaleString('de-DE')} Titeln, ${T.tempo.messen() ? `${q.toLocaleString('de-DE')} rechnet die App gerade aus Hörproben aus` : 'der Rest kommt gerade dazu'}.` : `Zu ${n.toLocaleString('de-DE')} von ${l.length.toLocaleString('de-DE')} Titeln sind Tempo und Tonart bekannt.`; };
  /** #/dj: ganze Mediathek, #/dj/<Playlist>: Crate oder Playlist, #/dj/mix/<Titel>: was dazu passt */
  async function djView(put, id, arg) {
    await T.loadTempo(); if (id === 'mix') return mixView(put, arg);
    const p = id && lib.playlists.find(x => x.id === id); if (id && !p) return put(lib.synced ? empty('Liste nicht gefunden', 'Vielleicht wurde sie in Spotify gelöscht.') : spinner);
    if (p && lib.items[id]?.snap !== p.snap) { put(html`${head('Auflegen', '', 'zurück')}${spinner}`); await L.playlistItems(p); }
    const l0 = p ? (lib.items[id]?.items || []).filter(t => T.idOf(t.uri)) : all(); name = p ? (L.isCrate(p) ? L.crateName(p) : p.name) : 'Mediathek';
    T.want(l0, tick(ui.route().join('/')), !!p).catch(() => {});
    const [von, bis] = st.bpm ? st.bpm.split('-').map(Number) : [0, 0], im = t => { const x = T.of(t.uri); return (!st.bpm || (x && x.exakt >= von && x.exakt < bis)) && (!st.ton || (x && T.harmonie(x, { nr: parseInt(st.ton), seite: st.ton.at(-1), rad: st.ton }))); };
    const gc = new Map(); if (!p) l0.forEach(t => tagsOf(t).forEach(g => gc.set(g, (gc.get(g) || 0) + 1))); const g = gc.has(st.g) ? st.g : '';
    const l = sorted(l0.filter(t => im(t) && (!g || tagsOf(t).has(g))), st.sort || (p ? '' : 'bpm')).filter(t => p || T.of(t.uri)); shown = l;
    const sel = (k, o, t) => html`<select data-dj="${k}" aria-label="${t}" class="${st[k] ? 'set' : ''}">${o.map(([v, n]) => html`<option value="${v}" ${st[k] === v ? html`selected` : ''}>${n}</option>`)}</select>`;
    put(html`${head('Auflegen', '', 'zurück')}<p class="hint slim">${p ? html`Aus „${name}“. ` : ''}${stand(l0)}</p>
      <div class="filters djf">${sel('bpm', TEMPI, 'Tempo')}${sel('ton', [['', 'Jede Tonart'], ...Array.from({ length: 24 }, (_, i) => { const k = (i >> 1) + 1 + (i % 2 ? 'B' : 'A'); return [k, 'passt zu ' + k]; })], 'Tonart')}${gc.size > 1 ? sel('g', [['', 'Jedes Genre'], ...[...gc].sort((a, b) => b[1] - a[1]).map(([x, n]) => [x, `${x} (${n})`])], 'Genre') : ''}${sortSeg(st.sort, 'dj-sort')}</div>
      ${l.length ? html`<div class="row djb"><button class="chip" data-act="dj-play">${I.play}Abspielen</button><button class="chip" data-act="dj-save">${I.list}Als Playlist speichern</button><button class="chip" data-act="dj-copy">${I.share}Liste kopieren</button><span class="count">${l.length.toLocaleString('de-DE')} Titel</span></div>${rows(l.slice(0, st.max))}${l.length > st.max ? html`<button class="pill wide" data-act="dj-more">Mehr anzeigen</button>` : ''}` : l0.length ? T.tempo.left() ? spinner : empty('Nichts dabei', 'Mit dieser Auswahl gibt es keinen Titel.') : empty('Noch keine Titel', 'Sobald Alben in deiner Mediathek sind, stehen ihre Titel hier.')}
      <p class="hint">Die Tonart steht wie in rekordbox als Zahl und Buchstabe da. Gut zusammen passen gleiche oder benachbarte Zahlen. Ein ~ heißt: aus einer Hörprobe berechnet. Das Tempo stimmt dann bei Musik mit klarem Beat meistens, die Tonart ist eher ein Anhaltspunkt. Quellen: Hörproben von Apple Music und <a class="link" href="https://reccobeats.com" target="_blank" rel="noopener">ReccoBeats</a>.</p>`);
  }
  async function mixView(put, id) {
    const uri = 'spotify:track:' + id, r = ui.route().join('/'), t = TR.get(uri) || all().find(x => x.uri === uri); T.want([t || { uri }, ...all()], tick(r), false).catch(() => {});
    const a = T.of(uri), top = html`${head('Passt dazu', '', 'zurück')}${t ? html`<div class="tracks djt">${trackRow(t, 0, '', { art: true, artist: true, act: 'play-one' })}</div>` : ''}`;
    if (!a) return put(html`${top}${T.known(uri) ? empty('Tempo unbekannt', 'Zu diesem Titel gibt es weder Angaben noch eine brauchbare Hörprobe.') : spinner}`);
    const l = all().filter(x => x.uri !== uri).map(x => [x, T.of(x.uri)]).filter(([, y]) => y).map(([x, y]) => ({ x, h: T.harmonie(a, y), p: T.pitch(a.exakt, y.exakt) })).filter(y => y.h && Math.abs(y.p) <= 6).sort((x, y) => y.h - Math.abs(y.p) / 3 - (x.h - Math.abs(x.p) / 3)); shown = [...(t ? [t] : []), ...l.map(y => y.x)]; name = 'Passt zu ' + (t?.name || 'Titel');
    put(html`${top}<p class="hint slim">Aus deiner Mediathek: Tonart passt, Tempo höchstens 6 % daneben. ${T.tempo.left() ? 'Es kommen gerade noch Titel dazu.' : ''}</p>${l.length ? html`<div class="row djb"><button class="chip" data-act="dj-save">${I.list}Als Playlist speichern</button><button class="chip" data-act="dj-copy">${I.share}Liste kopieren</button><span class="count">${l.length} Titel</span></div>${rows(l.slice(0, st.max).map(y => y.x))}` : T.tempo.left() ? spinner : empty('Nichts Passendes', 'In deiner Mediathek kenne ich keinen Titel, der in Tempo und Tonart dazu passt.')}`);
  }
  /** In dieser Reihenfolge als neue Playlist, das Original bleibt, wie es ist */
  async function saveList(l = shown, n = name) {
    if (!l.length) return; l = l.slice(0, 500); const titel = await ui.prompt('Als Playlist speichern', n + (n.includes('Tempo') ? '' : ' nach Tempo')); if (!titel) return;
    const p = await L.createList(titel, 'Nach Tempo und Tonart sortiert mit Plattenkiste'); await L.addTracks(p, l); toast(`„${titel}“ ist gespeichert, ${l.length} Titel`); location.hash = '#/playlist/' + p.id;
  }
  const asText = l => l.map(t => { const x = T.of(t.uri); return [t.artists?.map ? t.artists.map(a => a.name).join(', ') : t.artists, t.name, x ? x.bpm + ' BPM' : '', x?.rad || ''].filter(Boolean).join(' – '); }).join('\n');
  document.addEventListener('change', e => { const k = e.target.dataset?.dj; if (!k) return; st[k] = e.target.value; st.max = 100; e.target.blur(); ui.render(true); });
  return { djView, mark, look, sorted, sortSeg, saveList, loadTempo: T.loadTempo,
    acts: { 'dj-sort': b => { st.sort = b.dataset.v; st.max = 100; ui.render(true); }, 'dj-more': () => { st.max += 200; ui.render(true); }, 'dj-play': () => ui.play(shown.slice(0, 300).map(t => t.uri)), 'dj-save': () => saveList(), 'dj-copy': () => ui.copy(asText(shown.slice(0, 1000)), 'Liste kopiert') } };
}
