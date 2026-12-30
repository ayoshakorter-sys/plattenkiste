// Seiten zum Radio: Sender, ein Sender, NTS-Archiv, eine Sendung, eine Folge mit Titelliste. Bausteine kommen aus app.js, Ton aus js/funk.js.
import * as F from './funk.js';
import * as R from './sender.js';
import * as N from './nts.js';
import * as T from './titelfund.js';
import * as L from './library.js';
import { bare } from './shard.js';
import { I } from './icons.js';
import { $, html, morph, norm, time } from './util.js';

const { funk } = F, GEBIET = [['', 'Alle'], ['b', 'Berlin'], ['d', 'Deutschland'], ['e', 'Europa'], ['a', 'Afrika'], ['w', 'Rest der Welt']];
export function funkhaus(ui) {
  const { head, row, cover, empty, spinner, wide, toast, TR, trackStar, land, eq } = ui, back = () => wide.matches ? '' : 'library', num = n => n.toLocaleString('de-DE');
  const tag = d => d ? new Date(d + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' }) : '', uhr = t => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), ort = s => [s.o, s.l && land(s.l)].filter(Boolean).join(', ');
  const hier = (...r) => ui.route()[0] === r[0] && (r[1] === undefined || ui.route()[1] === r[1]) && (r[2] === undefined || ui.route()[2] === r[2]);
  const web = (u, t) => html`<a class="link" href="${u}" target="_blank" rel="noopener">${t}</a>`;

  // ---------- Titel aus dem Radio: abspielen, merken, einsortieren wie jeder andere ----------
  /** t: { artist, title, isrc }. In TR liegt er unter „funk:…“, bis jemand etwas damit vorhat */
  const alsTitel = t => { const x = { uri: '', funk: 1, name: t.title, artists: t.artist, isrc: t.isrc || '', ms: t.ms || 0 }, k = 'funk:' + norm(t.artist) + '|' + norm(t.title); TR.set(k, x); return [k, x]; };
  const finde = async t => ({ ...await T.finde({ artist: t.artists, title: t.name, isrc: t.isrc }) });
  const mehr = t => html`<button class="icon tm" data-act="track-menu" aria-label="Mehr zu ${t.name}">${I.more}</button>`;
  const zeile = (t, { zeit = '', at, i, bild } = {}) => {
    const [k, x] = alsTitel(t); return html`<div class="track ftl ${bild === undefined ? '' : 'wa'}" data-uri="${k}" data-i="${i ?? ''}">${at === undefined ? '' : at === null ? html`<span class="fz"></span>` : html`<button class="fz" data-act="funk-spring" data-at="${at}" title="Ab hier hören">${t.etwa ? '~' : ''}${time(at * 1000)}</button>`}
      <button class="tmain" data-act="funk-titel" title="Auf Spotify abspielen">${bild === undefined ? '' : html`<span class="ca">${cover(bild)}</span>`}<span class="tt"><span>${t.title}</span><small>${t.artist}</small></span>${zeit ? html`<time>${zeit}</time>` : ''}</button>${trackStar(x)}${mehr(x)}</div>`;
  };
  const stern = (id, name) => { const on = R.gemerkt(id); return html`<button class="icon tint ts" data-act="funk-merk" data-id="${id}" data-name="${name}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${on ? 'Nicht mehr merken' : 'Merken'}">${on ? I.starOn : I.star}</button>`; };

  // ---------- Sender ----------
  const lauft = new Map(); let q = '', max = 60, welt = { q: '', l: null, busy: false };
  const laufText = r => r?.titel?.text || r?.sendung || '';
  const senderZeile = s => html`<div class="track wa fk" data-fk="${s.i}"><button class="tmain" data-act="funk-live" data-id="${s.i}"><span class="ca slogo">${cover(s.b, '', s.n)}${eq()}</span><span class="tt"><span>${s.n}</span><small>${lauft.get(s.i) || ort(s)}</small></span><span class="ta">${lauft.get(s.i) ? ort(s) : ''}</span></button>${stern(s.i, s.n)}<a class="icon" href="#/station/${s.i}" aria-label="Mehr zu ${s.n}">${I.info}</a></div>`;
  const weltSender = new Map(), sender = id => R.sender(id) || weltSender.get(id);
  function senderListe() {
    const r = GEBIET.some(x => x[0] === ui.route()[1]) ? ui.route()[1] : '', w = norm(q).split(/\s+/).filter(Boolean), l = R.alle().filter(s => (!r || q || s.r === r) && w.every(x => norm(`${s.n} ${s.o} ${land(s.l)}`).includes(x)));
    const more = welt.q === q && welt.l;
    return html`${l.length ? html`<div class="tracks">${l.slice(0, max).map(senderZeile)}</div>${l.length > max ? html`<button class="pill wide" data-act="funk-mehr">Alle ${num(l.length)} zeigen</button>` : ''}` : html`<p class="hint">In dieser Auswahl gibt es „${q}“ nicht.</p>`}
      ${q.trim().length > 1 ? more ? html`<h2>Weltweit gefunden</h2>${more.length ? html`<div class="tracks">${more.map(senderZeile)}</div>` : html`<p class="hint">Auch weltweit habe ich dazu nichts gefunden, das hier spielt.</p>`}` : html`<button class="pill wide" data-act="funk-welt" ${welt.busy ? html`disabled` : ''}>${I.search}${welt.busy ? 'Suche weltweit …' : `„${q.trim()}“ weltweit suchen`}</button>` : ''}`;
  }
  const maleListe = () => { const e = $('#fk-liste'); if (e) { morph(e, String(senderListe())); malen(); } };
  let frisch = 0;
  /** Bei gemerkten Sendern steht dabei, was gerade läuft */
  async function schau() {
    if (Date.now() - frisch < 60000) return; frisch = Date.now(); const l = R.meineSender().slice(0, 16); let i = 0;
    await Promise.all([0, 1, 2, 3].map(async () => { while (i < l.length) { const s = l[i++], t = laufText(await R.laeuft(s, 60000).catch(() => null)); if (t && lauft.get(s.i) !== t) { lauft.set(s.i, t); document.querySelectorAll('.fk').forEach(x => { if (x.dataset.fk === s.i) { const e = $('small', x); if (e) e.textContent = t; } }); } } }));
  }
  async function senderView(put, r = '') {
    const top = head('Radio', '', back()); if (!R.alle().length) put(html`${top}${spinner}`); await R.laden(); R.fehlende().then(y => { if (y && hier('sender') && ui.idle()) ui.render(true); }).catch(() => {}); if (!hier('sender')) return;
    const mein = R.meineSender();
    put(html`${top}${mein.length ? html`<h2>Deine Sender</h2><div class="tracks">${mein.map(senderZeile)}</div>` : html`<p class="hint slim">Antippen spielt den Sender, Spotify macht solange Pause. Mit dem Stern merkst du ihn dir, auf allen Geräten.</p>`}
      ${mein.length ? html`<h2>Alle Sender</h2>` : ''}<label class="searchbox big">${I.search}<input id="fk-q" type="search" value="${q}" placeholder="Sender oder Stadt" autocomplete="off" spellcheck="false" aria-label="Sender suchen"></label>
      <div class="chips subs nav">${GEBIET.map(([k, t]) => html`<a href="#/sender${k ? '/' + k : ''}" class="${k === r ? 'yes' : ''}">${t}</a>`)}</div><div id="fk-liste">${senderListe()}</div>`);
    malen(); schau().catch(() => {});
  }

  // ---------- Ein Sender ----------
  const KEXP = 'kexp', station = { id: '', r: null, k: null };
  const spielKnopf = (key, attr, t = 'Anhören') => { const an = funk.on && funk.id === key && (funk.playing || funk.laedt); return html`<button class="pill" ${attr} data-fkp="${key}" data-t="${t}">${an ? I.pause : I.play}${an ? 'Pause' : t}</button>`; };
  function jetztBlock(s) {
    const live = funk.on && funk.id === s.i && funk.jetzt, r = live ? funk.jetzt : station.id === s.i ? station.r : null, k = live ? funk.titel : station.id === s.i ? station.k : null, t = r?.titel;
    if (!r) return R.liest(s) && station.id === s.i && station.busy ? html`<p class="hint">Sehe nach, was gerade läuft …</p>` : html`<p class="hint">Dieser Sender verrät nicht, was gerade läuft.</p>`;
    if (k) { const [key, x] = alsTitel(k); return html`<div class="fnow track" data-uri="${key}">${cover(k.img)}<div><small>Läuft gerade${r.sendung ? ` in „${r.sendung}“` : ''}</small><b>${k.title}</b><span>${k.artist}${k.album ? ` · ${k.album}` : ''}</span></div><button class="pill" data-act="funk-titel">${I.play}Auf Spotify</button>${trackStar(x)}${mehr(x)}</div>`; }
    if (!t && !r.sendung) return html`<p class="hint">Gerade kommt vom Sender kein Titel.</p>`;
    return html`<div class="fnow">${r.bild ? cover(r.bild) : ''}<div><small>Läuft gerade</small><b>${r.url ? html`<a href="${r.url}">${r.sendung || t.text}</a>` : r.sendung || t.text}</b>${t && r.sendung ? html`<span>${t.text}</span>` : ''}</div>${t?.artist ? html`<button class="link" data-act="funk-such" data-q="${t.artist} ${t.title}">Auf Spotify suchen</button>` : ''}</div>`;
  }
  function stationBlock(s) {
    const r = funk.on && funk.id === s.i && funk.jetzt || (station.id === s.i ? station.r : null), hist = [...(F.gehoert.get(s.i) || []).slice(1), ...(r?.vorher || [])], seen = new Set(), l = hist.filter(x => { const k = norm(x.text); if (!k || seen.has(k) || k === norm(r?.titel?.text)) return false; seen.add(k); return true; }).slice(0, 40), dann = (r?.dann || []).filter(x => x.t > Date.now() - 6e4);
    return html`${jetztBlock(s)}${dann.length ? html`<h2>Danach</h2><div class="fdann">${dann.map(x => html`<p><time>${uhr(x.t)}</time>${x.n}</p>`)}</div>` : ''}
      ${l.length ? html`<h2>Zuletzt hier gelaufen</h2><div class="tracks">${l.map(x => x.artist && (x.fund || x.bild) ? zeile(x.fund || x, { zeit: x.t ? uhr(x.t) : '', bild: x.fund?.img || x.bild || '' }) : html`<div class="track ftx"><span class="tt"><span>${x.text}</span></span>${x.t ? html`<time>${uhr(x.t)}</time>` : ''}</div>`)}</div>` : ''}`;
  }
  const maleStation = () => { const e = $('#fk-stn'), s = e && sender(ui.route()[1]); if (s) morph(e, String(stationBlock(s))); };
  async function stationView(put, id) {
    if (!sender(id)) { put(html`${head('Radio', '', 'zurück')}${spinner}`); await R.laden(); if (!sender(id)) await R.fehlende().catch(() => {}); } const s = sender(id); if (!hier('station', id)) return; if (!s) return put(html`${head('Radio', '', 'zurück')}${empty('Sender nicht gefunden', 'Vielleicht gibt es ihn nicht mehr.')}`);
    if (station.id !== id) Object.assign(station, { id, r: null, k: null, busy: true });
    put(html`${head(s.n, '', 'zurück')}<div class="ahead fkopf"><span class="slogo">${cover(s.b, '', s.n)}</span><div><p class="sub">${ort(s)}</p><div class="pills">${spielKnopf(s.i, html`data-act="funk-live" data-id="${s.i}"`)}${stern(s.i, s.n)}</div>${id === KEXP ? html`<p class="links"><a class="link" href="#/kexp">Alles, was bei KEXP lief</a></p>` : id.startsWith('nts-') ? html`<p class="links"><a class="link" href="#/sendungen">Ins NTS-Archiv</a></p>` : ''}</div></div><div id="fk-stn">${stationBlock(s)}</div>`); malen();
    const r = await R.laeuft(s).catch(() => null); if (station.id !== id) return; Object.assign(station, { r, busy: false }); maleStation(); const k = await R.erkenne(r?.titel); if (station.id === id && k) { station.k = k; maleStation(); }
  }

  // ---------- Archiv ----------
  const fkey = f => `${f.a}/${f.e}`, furl = f => `#/folge/${f.a}/${f.e}`;
  const folgeKarte = f => html`<div class="card fo" data-fk="${fkey(f)}"><a class="art" href="${furl(f)}" draggable="false" aria-label="${f.n}">${cover(f.b, '', f.n)}<span class="nowb">${eq()}</span></a>${f.u === '' ? '' : html`<button class="fab play" data-act="funk-folge" data-a="${f.a}" data-e="${f.e}" aria-label="${f.n} anhören">${I.play}</button>`}<a class="t" href="${furl(f)}" draggable="false">${f.n}</a><div class="s">${f.sub || html`${tag(f.d)}${f.g?.length ? html`<br>${f.g.slice(0, 2).join(', ')}` : ''}`}</div></div>`;
  const sendungKachel = s => html`<a class="card tile" href="#/sendung/${s.a}"><span class="art">${cover(s.b || s.klein, '', s.n)}</span><span class="t">${s.n}</span><span class="s">${(s.g || []).slice(0, 2).join(', ')}</span></a>`;
  let nq = '', arch = { g: null, l: [], n: 0, at: 0 }, tips = [], such = null;
  const angefangen = () => R.platz.zuletzt.filter(x => x.k === 'f' && x.pos > 60000).slice(0, 12).map(x => { const [a, e] = x.id.split('/'); return { a, e, n: x.n, b: x.b, sub: x.ms ? `noch ${Math.max(1, Math.round((x.ms - x.pos) / 60000))} Min.` : `ab ${time(x.pos)}` }; });
  /** Neueste Folge jeder gemerkten Sendung */
  const neues = { l: [], at: 0 }; async function pullNeues(tick) {
    const m = R.meineSendungen(); if (neues.n === m.join() && Date.now() - neues.at < 18e5) return; neues.at = Date.now(); neues.n = m.join(); const out = []; let i = 0;
    await Promise.all([0, 1, 2].map(async () => { while (i < m.length && i < 30) { const a = m[i++], s = await N.sendung(a).catch(() => null); if (!s) continue; R.platz.sh[a] = { n: s.n, b: s.b, g: s.g.slice(0, 2) }; if (s.l[0]) out.push(s.l[0]); } })); neues.l = out.sort((a, b) => b.d.localeCompare(a.d)); await R.sichern(); tick();
  }
  const archTick = () => { if (hier('sendungen') && ui.idle()) ui.render(true); };
  function suchErgebnis() {
    if (!such || such.q !== nq) return spinner; const { s, f, t } = such;
    return html`${s.length ? row('Sendungen', s.map(sendungKachel), { cls: 'small' }) : ''}${f.l.length ? html`<h2 class="rowh">Folgen${f.n > f.l.length ? html`<span class="count">${num(f.l.length)} von ${num(f.n)}</span>` : ''}</h2><div class="grid">${f.l.map(folgeKarte)}</div>${f.n > f.l.length ? html`<button class="pill wide" data-act="nts-mehr">Mehr Folgen</button>` : ''}` : ''}
      ${t.l.length ? html`<h2 class="rowh">In Titellisten${t.n > t.l.length ? html`<span class="count">${num(t.n)} Treffer</span>` : ''}</h2><p class="hint slim">Hier lief das Gesuchte. Antippen öffnet die Folge.</p><div class="tracks">${t.l.slice(0, 40).map(x => html`<div class="track"><a class="tmain" href="#/folge/${x.a}/${x.e}"><span class="tt"><span>${x.title}</span><small>${x.artist}</small></span><span class="ta">${x.s}</span><time>${tag(x.d)}</time></a></div>`)}</div>` : ''}
      ${s.length + f.l.length + t.l.length ? '' : empty('Nichts gefunden', 'Probier es mit einem Künstler, einem DJ oder einer Sendung.')}`;
  }
  const maleSuche = () => { const e = $('#nts-box'); if (e) { morph(e, String(suchErgebnis())); malen(); } };
  async function suche() { const w = nq.trim(), me = nq; if (w.length < 2) return; const [s, f, t] = await Promise.all([N.sendungen(w).catch(() => []), N.folgenSuche(w), N.gespielt(w).catch(() => ({ l: [], n: 0 }))]); if (nq !== me) return; such = { q: me, s, f, t }; maleSuche(); }
  async function archivView(put, g = '', wort) {
    if (!R.alle().length) { put(html`${head('NTS-Archiv', '', back())}${spinner}`); await R.laden().catch(() => {}); if (!hier('sendungen')) return; }
    if (g === 'suche') { nq = wort || ''; g = ''; } else nq = '';
    const feld = html`${head('NTS-Archiv', '', back())}<label class="searchbox big">${I.search}<input id="nts-q" type="search" value="${nq}" placeholder="Sendung, DJ oder gespielter Künstler" autocomplete="off" spellcheck="false" aria-label="NTS-Archiv durchsuchen"></label>`;
    if (nq.trim().length > 1) { put(html`${feld}<div id="nts-box">${suchErgebnis()}</div>`); malen(); if (such?.q !== nq) await suche(); return; }
    const chips = html`<div class="chips subs nav">${N.GENRES.map(([k, t]) => html`<a href="#/sendungen${k ? '/' + k : ''}" class="${k === g ? 'yes' : ''}">${t}</a>`)}</div>`;
    if (arch.g !== g || Date.now() - arch.at > 18e5) { put(html`${feld}${chips}${spinner}`); const [x, y] = await Promise.all([N.neu(g), g || tips.length ? tips : N.tipps().catch(() => [])]); arch = { g, ...x, at: Date.now() }; tips = y.length ? y : tips; if (!hier('sendungen')) return; }
    const mein = R.meineSendungen(), kach = mein.map(a => ({ a, n: R.platz.sh[a]?.n || a.replace(/-/g, ' '), b: R.platz.sh[a]?.b, g: R.platz.sh[a]?.g }));
    put(html`${feld}${chips}${g ? '' : html`${row('Weiterhören', angefangen().map(folgeKarte), { cls: 'small' })}${row('Neues aus deinen Sendungen', neues.l.slice(0, 16).map(folgeKarte))}${row('Deine Sendungen', kach.map(sendungKachel), { cls: 'small' })}${row('Von deinen Künstlern', eigene.l.slice(0, 40).map(s => sendungKachel({ ...s, g: [norm(s.n) === norm(s.von) ? 'Eigene Sendung' : s.von] })), { cls: 'small' })}${row('Von NTS empfohlen', tips.map(folgeKarte))}`}
      <h2 class="rowh">${g ? N.GENRES.find(x => x[0] === g)?.[1] || g : 'Neu im Archiv'}<span class="count">${num(arch.n)}${arch.n === 5000 ? '+' : ''} Folgen</span></h2><div class="grid">${arch.l.map(folgeKarte)}</div>${arch.l.length < arch.n ? html`<button class="pill wide" data-act="nts-mehr">Mehr Folgen</button>` : ''}
      <p class="hint">Sendungen und Titellisten: ${web('https://www.nts.live', 'NTS')}. Ton: SoundCloud.</p>`); malen(); if (mein.length) pullNeues(archTick).catch(() => {}); if (!g) pullEigene(archTick).catch(() => {});
  }
  // Auf der Künstlerseite: eigene Sendungen zuerst, dann ihre neuesten Folgen und Auftritte bei anderen
  const beiNts = new Map(); // Künstler → { s: Sendungen, f: Folgen }
  const ntsBlock = name => { const x = beiNts.get(norm(name)); return x?.s.length || x?.f.length ? row(x.s.length ? 'Eigene Sendung auf NTS' : 'Zu Gast bei NTS', [...x.s.map(s => html`<a class="card tile" href="#/sendung/${s.a}"><span class="art">${cover(s.b, '', s.n)}</span><span class="t">${s.n}</span><span class="s">${s.n2 ? `Sendung · ${num(s.n2)} ${s.n2 === 1 ? 'Folge' : 'Folgen'}` : 'Sendung'}</span></a>`), ...x.f.map(folgeKarte)]) : ''; };
  async function ntsVon(name, tick) {
    const k = norm(name); if (beiNts.has(k)) return; const x = { s: [], f: [] }; let ganz = true;
    x.s = (await N.vonKuenstlern([name])).slice(0, 4); const own = await Promise.all(x.s.map(s => N.sendung(s.a).catch(() => (ganz = false, null)))); own.forEach((d, i) => { if (d) Object.assign(x.s[i], { n2: d.n2, b: d.b || x.s[i].b }); });
    const gast = await N.gastspiele(name, x.s.map(s => s.a)).catch(() => (ganz = false, [])), neu = (a, b) => b.d.localeCompare(a.d); x.f = [...own.flatMap(d => d?.l || []).sort(neu).slice(0, 10), ...gast.sort(neu).slice(0, 12)];
    beiNts.set(k, x); if (!ganz) setTimeout(() => beiNts.delete(k), 60000); tick();
  }
  /** Sendungen von Künstlern aus der Mediathek, für das NTS-Archiv */
  const eigene = { l: [], k: '' }; async function pullEigene(tick) { const n = ui.meine(), k = n.length + '|' + n[0]; if (!n.length || eigene.k === k) return; eigene.k = k; try { eigene.l = await N.vonKuenstlern(n); } catch (e) { eigene.k = ''; throw e; } if (eigene.l.length) tick(); }
  const shows = new Map();
  async function sendungView(put, a) {
    if (!shows.has(a)) { put(html`${head(R.platz.sh[a]?.n || 'Sendung', '', 'zurück')}${spinner}`); shows.set(a, await N.sendung(a)); if (!hier('sendung', a)) return; } const s = shows.get(a);
    put(html`${head(s.n, '', 'zurück')}<div class="ahead fkopf">${cover(s.b, '', s.n)}<div><p class="sub">${[s.g.slice(0, 3).join(', '), s.o, `${num(s.n2)} ${s.n2 === 1 ? 'Folge' : 'Folgen'}`].filter(Boolean).join(' · ')}</p>${s.x ? html`<p class="lead">${s.x}</p>` : ''}<div class="pills">${s.l[0] ? spielKnopf(fkey(s.l[0]), html`data-act="funk-folge" data-a="${a}" data-e="${s.l[0].e}"`, 'Neueste Folge') : ''}${stern('s_' + a, s.n)}</div></div></div>
      <div class="grid">${s.l.map(f => folgeKarte({ ...f, sub: html`${tag(f.d)}${f.g.length ? html`<br>${f.g.slice(0, 2).join(', ')}` : ''}` }))}</div>${s.l.length < s.n2 ? html`<button class="pill wide" data-act="nts-folgen" data-a="${a}">Ältere Folgen</button>` : ''}`); malen();
  }
  const eps = new Map(), holeFolge = async (a, e) => { const k = a + '/' + e; if (!eps.has(k)) { eps.set(k, await N.folge(a, e)); if (eps.size > 40) eps.delete(eps.keys().next().value); } return eps.get(k); };
  const macHinweis = html`<p class="notice"><span>Zum Abspielen im Fenster braucht es einmal die neue Mac-App.</span>${web('https://github.com/ayoshakorter-sys/plattenkiste/releases/latest/download/Plattenkiste.dmg', 'Neue App laden')}</p>`;
  async function folgeView(put, a, e) {
    const k = a + '/' + e; if (!eps.has(k)) put(html`${head('Sendung', '', 'zurück')}${spinner}`); const [f, geht] = await Promise.all([holeFolge(a, e), F.kannArchiv()]); if (!hier('folge', a, e)) return; const z = f.t.some(t => t.at !== null);
    put(html`${head(f.n, '', 'zurück')}<div class="ahead fkopf">${cover(f.b, '', f.n)}<div><p class="sub">${[tag(f.d), f.o, f.g.slice(0, 3).join(', ')].filter(Boolean).join(' · ')}</p>${f.x ? html`<p class="lead">${f.x}</p>` : ''}
      <div class="pills">${!f.u ? '' : geht ? spielKnopf(k, html`data-act="funk-folge" data-a="${a}" data-e="${e}"`) : html`<a class="pill" href="https://www.nts.live/shows/${a}/episodes/${e}" target="_blank" rel="noopener">${I.play}Bei NTS hören</a>`}${f.t.length ? html`<button class="pill" data-act="funk-liste" data-a="${a}" data-e="${e}">${I.list}Als Playlist</button>` : ''}${stern('s_' + a, f.n)}</div>
      <p class="links"><a class="link" href="#/sendung/${a}">Alle Folgen</a>${web(`https://www.nts.live/shows/${a}/episodes/${e}`, 'nts.live')}${f.u ? web(f.u, 'SoundCloud') : ''}</p></div></div>${f.u && !geht ? macHinweis : ''}
      ${f.t.length ? html`<h2 class="rowh">Titelliste<span class="count">${num(f.t.length)} Titel</span></h2><p class="hint slim">${z ? 'Antippen spielt den Titel auf Spotify, die Zeit springt in der Sendung dorthin.' : 'Antippen spielt den Titel auf Spotify.'}${f.t.some(t => t.etwa && t.at !== null) ? ' Zeiten mit „~“ sind geschätzt.' : ''}</p><div class="tracks" id="fk-tl">${f.t.map((t, i) => zeile(t, { at: z && geht && f.u ? t.at : undefined, i }))}</div>` : empty('Keine Titelliste', 'Zu dieser Folge hat NTS keine Titel veröffentlicht.')}`); malen();
  }

  // ---------- Anzeige nachziehen, ohne die Seite neu zu bauen ----------
  function malen() {
    const an = funk.on && (funk.playing || funk.laedt);
    document.querySelectorAll('[data-fk]').forEach(x => { const on = funk.on && x.dataset.fk === funk.id; x.classList.toggle('on', on); x.classList.toggle('now', on); x.classList.toggle('wait', on && funk.laedt); });
    document.querySelectorAll('[data-fkp]').forEach(b => { const on = an && b.dataset.fkp === funk.id, s = on ? 'an' : 'aus'; if (b.dataset.state !== s) { b.dataset.state = s; b.innerHTML = String(on ? html`${I.pause}Pause` : html`${I.play}${b.dataset.t}`); } });
    const tl = $('#fk-tl'), n = tl && funk.id === `${ui.route()[1]}/${ui.route()[2]}` ? F.jetztTitel() : -1; tl?.querySelectorAll('.track').forEach((x, i) => x.classList.toggle('lauf', i === n));
    if (funk.on && funk.id === ui.route()[1]) maleStation();
  }

  let t1, t2; document.addEventListener('input', e => {
    if (e.target.id === 'fk-q') { q = e.target.value; max = 60; clearTimeout(t1); t1 = setTimeout(maleListe, 120); }
    if (e.target.id === 'nts-q') { nq = e.target.value; clearTimeout(t2); t2 = setTimeout(() => { nq = $('#nts-q')?.value ?? ''; const lang = nq.trim().length > 1; history.replaceState(null, '', lang ? '#/sendungen/suche/' + encodeURIComponent(nq) : '#/sendungen'); ui.setRoute(lang ? ['sendungen', 'suche', nq] : ['sendungen']); if (lang && $('#nts-box')) { suche().catch(x => toast(x.message)); return; } ui.render(true); }, 450); }
  });
  const ACT = {
    'funk-live': b => { const s = sender(b.dataset.id); if (funk.on && funk.id === s.i) return F.toggle(); ui.leise(); F.live(s); },
    'funk-folge': async b => { const { a, e } = b.dataset; if (funk.on && funk.id === a + '/' + e && !funk.fehler) return F.toggle(); if (!await F.kannArchiv()) { location.hash = `#/folge/${a}/${e}`; return; } b.classList.add('wait'); try { const f = await holeFolge(a, e); ui.leise(); await F.folge(f); } finally { b.classList.remove('wait'); } },
    'funk-spring': async b => { const f = await holeFolge(ui.route()[1], ui.route()[2]); ui.leise(); await F.folge(f, b.dataset.at * 1000); },
    'funk-titel': async b => { const r = b.closest('.track'), t = TR.get(r.dataset.uri); if (r.classList.contains('on') && !funk.on) return ui.toggle(); ui.prime(); r.classList.add('wait'); try { await ui.play([(await finde(t)).uri]); } finally { r.classList.remove('wait'); } },
    'funk-such': b => ui.search(b.dataset.q),
    'funk-merk': async b => { const { id, name } = b.dataset, on = !R.gemerkt(id), s = sender(id); if (on && s) await R.behalte(s); document.querySelectorAll('[data-act=funk-merk]').forEach(x => { if (x.dataset.id === id) { x.setAttribute('aria-pressed', on); x.innerHTML = String(on ? I.starOn : I.star); } }); if (on && id.startsWith('s_')) { R.platz.sh[id.slice(2)] ||= { n: name, b: '', g: [] }; } await R.merke(id, on); frisch = 0; toast(on ? id.startsWith('s_') ? 'Sendung gemerkt, neue Folgen stehen im NTS-Archiv ganz oben' : 'Sender gemerkt' : 'Nicht mehr gemerkt'); if (hier('sender')) ui.render(true); },
    'funk-mehr': () => { max = 999; maleListe(); },
    'funk-welt': async () => { const w = q; welt = { q: w, l: null, busy: true }; maleListe(); try { const l = await R.weltweit(w.trim()); l.forEach(s => weltSender.set(s.i, s)); welt = { q: w, l, busy: false }; } catch (e) { welt = { q: '', l: null, busy: false }; throw e; } finally { maleListe(); } },
    'nts-mehr': async b => { b.disabled = true; try { if (nq.trim().length > 1) { const x = await N.folgenSuche(nq.trim(), such.f.l.length); such.f.l.push(...x.l); maleSuche(); } else { const x = await N.neu(arch.g, arch.l.length); arch.l.push(...x.l); if (!x.l.length) arch.n = arch.l.length; ui.render(true); } } finally { b.disabled = false; } },
    'nts-folgen': async b => { b.disabled = true; const s = shows.get(b.dataset.a); try { const l = await N.folgen(b.dataset.a, s.l.length); if (!l.length) s.n2 = s.l.length; s.l.push(...l); } finally { ui.render(true); } },
    'funk-liste': async b => { const f = await holeFolge(b.dataset.a, b.dataset.e); await alsPlaylist(f.t, `${f.n}, ${tag(f.d)}`, `Titelliste einer NTS-Sendung: https://www.nts.live/shows/${f.a}/episodes/${f.e}`, b); },
    'funk-zu': () => F.stop(),
  };
  /** Startseite: gemerkte Sender, dazu frische Folgen gemerkter Sendungen */
  const kachel = s => html`<div class="card fo" data-fk="${s.i}"><a class="art slogo" href="#/station/${s.i}" draggable="false" aria-label="${s.n}">${cover(s.b, '', s.n)}<span class="nowb">${eq()}</span></a><button class="fab play" data-act="funk-live" data-id="${s.i}" aria-label="${s.n} anhören">${I.play}</button><a class="t" href="#/station/${s.i}" draggable="false">${s.n}</a><div class="s">${lauft.get(s.i) || s.o || ''}</div></div>`;
  const startReihe = () => { const alt = new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10), l = [...R.meineSender().map(kachel), ...neues.l.filter(f => f.d > alt).slice(0, 10).map(folgeKarte)]; return row('Dein Radio', l, { more: ['#/sender', 'Alle Sender'], cls: 'small' }); };
  let gezeigt = ''; // neu zeichnen nur, wenn sich an den gemerkten Sendern wirklich etwas geändert hat, sonst ruft sich die Startseite selbst endlos auf
  const startLaden = tick => R.laden().then(() => R.fehlende().catch(() => {})).then(() => { const k = R.meineSender().map(s => s.i).join(); if (k !== gezeigt) { gezeigt = k; tick(); } return R.meineSendungen().length ? pullNeues(tick) : null; }).catch(e => console.warn(e.message));
  /** Für die große Suche */
  const treffer = w => R.alle().filter(s => { const n = bare(s.n), x = bare(w); return x.length > 2 && (n.startsWith(x) || (' ' + n).includes(' ' + x)); }).slice(0, 5);
  /** Was Leiste, Mini-Player und großer Player zeigen */
  function anzeige() {
    const live = funk.art === 'live', s = funk.st, r = funk.jetzt, i = live ? -1 : F.jetztTitel(), t = live ? funk.titel : funk.ep.t?.[i], url = live ? '#/station/' + s.i : '#/folge/' + funk.id;
    const zeile2 = funk.fehler || (funk.tipp ? 'Tippe im SoundCloud-Fenster auf Wiedergabe' : funk.laedt && !funk.playing ? 'Verbinde …' : t ? t.artist : live ? r?.titel?.text && r.sendung ? r.titel.text : ort(s) : tag(funk.ep.d));
    return { live, url, titel: t ? t.title : live ? r?.sendung || r?.titel?.text || s.n : funk.name, zeile: zeile2, von: t || (live && (r?.sendung || r?.titel)) ? funk.name : '', bild: (live ? funk.titel?.img || r?.bild || s.b : funk.ep.b) || '', logo: live && !funk.titel?.img && !r?.bild, merk: live ? s.i : 's_' + funk.ep.a, track: t ? alsTitel(t)[1] : null, key: t ? alsTitel(t)[0] : '', name: funk.name };
  }
  /** Titelliste, die nicht aus dem Radio kommt (Songs des Jahres): Antippen sucht den Titel auf Spotify */
  const liedZeile = (t, zeit) => zeile(t, { bild: t.img || '', zeit });
  async function alsPlaylist(l, name, text, b) {
    const n = await ui.ask('Als Playlist speichern', { value: name.slice(0, 80), text: `Ich suche ${l.length === 1 ? 'den Titel' : `die ${l.length} Titel`} auf Spotify. Was es dort nicht gibt, fehlt in der Playlist.`, ok: 'Speichern' }); if (!n) return; const alt = b.innerHTML; b.disabled = true;
    try { const { l: da, ab } = await T.alle(l, (g, i, m) => { b.textContent = `Suche ${i} von ${m} …`; }); if (!da.length) throw new Error('Auf Spotify habe ich keinen dieser Titel gefunden.'); const p = await L.createList(n, text); await L.addTracks(p, da); toast(`${da.length} von ${l.length} Titeln gespeichert${ab ? ', dann hat Spotify gebremst' : ''}`); location.hash = '#/playlist/' + p.id; }
    finally { b.disabled = false; b.innerHTML = alt; }
  }
  return { ntsBlock, ntsVon, liedZeile, alsPlaylist, stern, senderView, stationView, archivView, sendungView, folgeView, malen, finde, ACT, startReihe, startLaden, treffer, senderZeile, anzeige };
}
