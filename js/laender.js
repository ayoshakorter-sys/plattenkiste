// „Länder“: ein Land und ein Jahrzehnt wählen, dann läuft Musik von dort. Daten: data/land (tools/build-laender.mjs)
import * as P from './player.js';
import { rgCover, uuid } from './catalog.js';
import { daily } from './home.js';
import { html, cmp, $ } from './util.js';
import { I } from './icons.js';

const json = u => fetch(u, { signal: AbortSignal.timeout(20000) }).then(r => r.ok ? r.json() : null, () => null), files = new Map();
let index; const idx = () => index ||= json('data/land/index.json').then(x => { if (!x) index = null; return x; });
const file = c => { if (!files.has(c)) files.set(c, json(`data/land/${c}.json`).then(x => { if (!x) files.delete(c); return x; })); return files.get(c); };
const sum = o => Object.values(o).reduce((a, b) => a + b, 0), name = d => d === '1950' ? 'bis 50er' : +d < 2000 ? d.slice(2) + 'er' : d + 'er';
export function laender(ui) {
  const { head, shelfCard, empty, spinner, land, pretty, exp, artistLinks } = ui; let max = 60, at = '';
  const url = (c, d) => `#/land/${c}${d ? '/' + d : ''}`, wahl = () => JSON.parse(localStorage.getItem('pk.land') || '["ET","1970"]');
  /** Zufall, aber lieber weit weg: die großen Popländer kommen seltener dran */
  function wurf(ix) { const l = Object.entries(ix).flatMap(([c, ds]) => Object.entries(ds).filter(([, n]) => n > 5).map(([d]) => [c, d])), weit = l.filter(([c]) => !['US', 'GB', 'DE', 'CA', 'AU', 'FR'].includes(c)), q = Math.random() < 0.9 && weit.length ? weit : l; return q[Math.floor(Math.random() * q.length)]; }
  async function view(put, c, d) {
    const top = html`${head('Länder', html`<button class="link" data-act="land-dice">Überrasch mich</button>`, '')}`; if (!$('.landw')) put(html`${top}${spinner}`);
    const ix = await idx(); if (!ix) return put(html`${top}${empty('Gerade keine Verbindung', 'Die Liste der Länder lädt nicht. Bitte gleich noch einmal versuchen.')}`);
    if (!ix[c]) { [c, d] = wahl(); if (!ix[c]) [c, d] = wurf(ix); } const ds = Object.keys(ix[c]).sort(); if (!ix[c][d]) d = ds.reduce((a, b) => ix[c][b] > ix[c][a] ? b : a);
    if (ui.route()[1] !== c || ui.route()[2] !== d) { history.replaceState(history.state, '', url(c, d)); ui.setRoute(['land', c, d]); } if (at !== c + d) { at = c + d; max = 60; } localStorage.setItem('pk.land', JSON.stringify([c, d]));
    const f = await file(c); if (ui.route()[0] !== 'land' || ui.route()[1] !== c) return; const l = f?.[d] || [], gc = new Map(); l.forEach(x => x[5].forEach(g => gc.set(g, (gc.get(g) || 0) + 1)));
    const cs = Object.keys(ix).sort((a, b) => cmp(land(a), land(b)));
    put(html`${top}<div class="filters landw"><select data-land aria-label="Land">${cs.map(x => html`<option value="${x}" ${x === c ? html`selected` : ''}>${land(x)} (${sum(ix[x])})</option>`)}</select><div class="seg" role="group" aria-label="Jahrzehnt">${ds.map(x => html`<a href="${url(c, x)}" class="${x === d ? 'on' : ''}">${name(x)}</a>`)}</div></div>
      ${l.length ? html`<div class="pills"><button class="pill" data-act="land-play">${I.play}Wiedergabe</button><button class="pill" data-act="land-dice">${I.shuffle}Anderes Land</button></div>${gc.size ? html`<div class="chips subs small">${[...gc].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([g]) => html`<a href="${exp(g)}">${pretty(g)}</a>`)}</div>` : ''}
      <div class="grid">${l.slice(0, max).map(x => shelfCard({ title: x[0], artist: x[1], year: x[2], rg: x[3], aid: x[4] || '', sp: '', img: rgCover(uuid(x[3])), sub: html`${artistLinks([{ id: x[4] || '', name: x[1] }])}<br>${x[2]}` }))}</div>${l.length > max ? html`<button class="pill wide" data-act="land-more">Mehr anzeigen</button>` : ''}` : spinner}
      <p class="hint">Herkunft der Künstler laut MusicBrainz und Wikidata. „Wiedergabe“ spielt von jedem Album ein Stück.</p>`);
  }
  const dice = async go => { const ix = await idx(); if (!ix) return; const [c, d] = wurf(ix); location.hash = url(c, d); if (go) await play(c, d); };
  async function play(c, d) { P.prime(); const l = (await file(c))?.[d] || []; if (l.length) await P.playList(daily(l, 60, String(Math.random())).map(x => 'spotify:track:' + x[6][Math.floor(Math.random() * x[6].length)][0])); }
  document.addEventListener('change', e => { if (e.target.matches?.('[data-land]')) { const v = e.target.value; e.target.blur(); location.hash = url(v, ui.route()[2]); } });
  return { view, acts: { 'land-dice': () => dice(false), 'land-play': () => play(ui.route()[1], ui.route()[2]), 'land-more': () => { max += 90; ui.render(true); } } };
}
