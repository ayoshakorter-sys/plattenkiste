// „Vorhören“: von jeder Band, die demnächst in Berlin spielt, ein Titel. Titel: data/hoeren.json (tools/gig-tracks.mjs) und der Katalog
import * as G from './concerts.js';
import * as P from './player.js';
import { player } from './player.js';
import { artistEntry } from './catalog.js';
import { size } from './geschmack.js';
import { bill, headliner } from './acts.js';
import { bare } from './shard.js';
import { html } from './util.js';
import { I } from './icons.js';

const URL0 = 'https://raw.githubusercontent.com/ayoshakorter-sys/plattenkiste/main/data/hoeren.json';
let file; const load = () => file ||= fetch(URL0, { signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.json() : null, () => null).then(x => { if (!x) file = null; return x || {}; });
const iso = d => d.toLocaleDateString('sv'), plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
/** Zeiträume auf der Konzertseite: [von, bis] als Tage */
export function range(k) {
  const t = new Date().getDay() || 7; // Montag 1 … Sonntag 7
  return k === 'h' ? [plus(0), plus(0)] : k === 'we' ? [plus(Math.max(0, 5 - t)), plus(7 - t)] : k === 'wo' ? [plus(0), plus(6)] : ['', '9999'];
}
export const inRange = (g, k) => { const [a, b] = range(k); return !k || ((g.e || g.d) >= a && g.d <= b); };
export function vorhoeren(ui) {
  const { head, trackRow, empty, spinner, toast } = ui, st = { l: [], n: 0, busy: false, titel: '' }; // l: [{ t: Titel, g: Termin }]
  const mix = l => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  /** Ein Titel zu einem der Namen des Abends, der erste, zu dem es Musik gibt */
  async function einer(g, f) {
    const names = (bill(g).length ? bill(g) : [headliner(g)]).slice(0, 8), l = g.c ? mix(names) : names;
    for (const n of l) { const x = f[bare(n)]; if (x?.[0]) return { n, t: { uri: 'spotify:track:' + x[0], name: x[1], ms: 0, artists: n, album: { id: '', name: '', img: '', artists: [{ id: '', name: n }] } } }; }
    for (const n of l.slice(0, 3)) { const e = await artistEntry(n).catch(() => null), a = mix((e?.albums || []).filter(y => y.tracks?.some(t => t.uri))).slice(0, 1)[0], t = a && mix(a.tracks.filter(y => y.uri && (y.ms > 9e4 || !y.ms)))[0]; if (t) return { n, t: { ...t, artists: n, album: { ...a, tracks: null } } }; }
    return null;
  }
  async function start(list, titel) {
    if (st.busy) return; P.prime(); st.busy = true; st.titel = titel; st.n = list.length; st.l = []; location.hash = '#/gigs/vor'; if (ui.route()[1] === 'vor') ui.render(true);
    try {
      const f = await load(), seen = new Set(), out = []; const part = list.slice(0, 160);
      for (let i = 0; i < part.length && out.length < 60; i += 10) (await Promise.all(part.slice(i, i + 10).map(g => einer(g, f).then(x => x && { ...x, g })))).forEach(x => { const k = x && bare(x.n); if (x && !seen.has(k)) { seen.add(k); out.push(x); } });
      st.l = out;
    } finally { st.busy = false; }
    if (ui.route()[0] === 'gigs' && ui.route()[1] === 'vor') ui.render(true);
    if (st.l.length) await P.playList(st.l.map(x => x.t.uri)); else toast('Zu diesen Abenden finde ich gerade keine Musik');
  }
  /** Knopf: erst fragen, ob alles oder nur die kleinen Läden */
  function ask(list, x, y, titel) {
    const l = list.filter(g => !g.f), k = l.filter(g => size(g.p) === 0); if (!l.length) return toast('In dieser Auswahl gibt es keinen Abend');
    ui.openMenu(x, y, [{ title: 'Ein Titel von jeder Band' }, { t: `Nur kleine Läden (${k.length} ${k.length === 1 ? 'Abend' : 'Abende'})`, do: () => start(k, titel + ', kleine Läden') }, { t: `Alles (${l.length} ${l.length === 1 ? 'Abend' : 'Abende'})`, do: () => start(l, titel) }]);
  }
  /** Was gerade läuft, gehört zu diesem Abend */
  const jetzt = () => st.l.find(x => x.t.uri === player.track?.uri || x.t.uri === player.track?.from);
  function view() {
    const day = g => new Date(g.d + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
    return html`${head('Vorhören', '', 'zurück')}${st.busy ? html`<p class="hint slim">Ich suche von jeder Band einen Titel …</p>${spinner}` : st.l.length ? html`<p class="hint slim">${st.titel}: ${st.l.length} ${st.l.length === 1 ? 'Band' : 'Bands'} aus ${st.n} Abenden. Zu den übrigen finde ich keine Musik.</p><div class="tracks vor" id="ex">${st.l.map(({ t, g, n }) => html`<div class="vorz" data-gig="${ui.gigKey(g)}">${ui.cal(g.d)}${trackRow(t, 0, '', { act: 'play-one', artist: false, right: html`<span class="vo"><a href="#/artist/${encodeURIComponent('~' + n)}">${n}</a><small>${day(g)}${g.h ? ', ' + g.h : ''} · <button data-act="gig-p" data-p="${g.p}">${g.p}</button></small></span>${ui.markBtn(g)}` })}</div>`)}</div>` : empty('Noch nichts ausgesucht', 'Tippe auf der Konzertseite auf „Vorhören“. Dann läuft von jeder Band ein Titel, und hier steht, wo sie spielt.', html`<a class="primary" href="#/gigs/all">Zu den Konzerten</a>`)}`;
  }
  return { view, ask, jetzt, busy: () => st.busy, acts: {} };
}
