// Booking: welche Agentur einen Künstler vertritt. Das Verzeichnis baut tools/build-booking.mjs einmal in der Woche aus den öffentlichen Künstlerlisten der Agenturen.
// Geladen wird es immer ganz und erst auf dem Gerät verglichen. Was man selbst einträgt, bleibt in IndexedDB und im Backup.
import * as L from './library.js';
import { cachedBio } from './bio.js';
import { bare } from './shard.js';
import { I } from './icons.js';
import { $, cmp, db, html, morph, norm, sortName, toast } from './util.js';

const LIVE = 'https://raw.githubusercontent.com/ayoshakorter-sys/plattenkiste/main/data/booking.json', DAY = 864e5;
const R = { elektronik: 'Elektronik', underground: 'Club und Experimentelles', indie: 'Indie', jazz: 'Jazz', hiphop: 'Hip-Hop', global: 'Global', pop: 'Pop', metal: 'Metal' };
const LAND = { DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz', NL: 'Niederlande', BE: 'Belgien', GB: 'Großbritannien', UK: 'Großbritannien', FR: 'Frankreich', ES: 'Spanien', PT: 'Portugal', IT: 'Italien', SE: 'Schweden', US: 'USA', AU: 'Australien' };
const DRIN = /weltweit|Europa|\bDE\b/;

export function booking(ui) {
  const { head, wide, empty, spinner, artistRow, fold, web, route, render, idle, prefs, dlg } = ui;
  let data = null, by = new Map(), own = {}, busy = null, fehler = false, zeig = { id: '', name: '' }, q = '', richtung = '', nurMeine = false;

  // ---------- Daten ----------
  function setze(x) {
    if (!Array.isArray(x?.a)) return; data = x; by = new Map();
    x.a.forEach(a => a.l.forEach(([k, name, u, g, p]) => (by.get(k) || by.set(k, []).get(k)).push({ a, name, u: u ? a.p + u : '', g: g || '', p })));
  }
  const json = async u => { const r = await fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('Die Agenturen laden gerade nicht.'); return r.json(); };
  /** Erst der Stand vom Gerät, dann alle drei Tage der neue. Geladen wird nur, wenn eine Seite es braucht. */
  function brauche() {
    return busy ||= (async () => {
      const alt = await db.get('booking').catch(() => null); if (alt?.d) { setze(alt.d); neu(); if (Date.now() - alt.at < 3 * DAY) return; }
      try { const d = await json(LIVE).catch(() => json('data/booking.json')); setze(d); fehler = false; await db.set('booking', { at: Date.now(), d }); } catch { fehler = !data; if (fehler) setTimeout(() => { busy = null; }, 30000); }
      neu();
    })();
  }
  function neu() { paint(); const r = route()[0]; if ((r === 'agencies' || (prefs.agentur && /^artists?$/.test(r))) && idle()) render(true); }
  const load = async () => { own = await db.get('bookingOwn').catch(() => null) || {}; if (prefs.agentur) await db.get('booking').then(x => setze(x?.d)).catch(() => {}); };

  // ---------- Zuordnen ----------
  const idOf = name => bare(name).replace(/ /g, '-'), agentur = id => data?.a.find(a => a.id === id);
  /** Alle Agenturen samt selbst eingetragenen: { id, name, …, mine: [eigene Künstler] } */
  function alle() {
    const m = new Map((data?.a || []).map(a => [a.id, { ...a, mine: [] }])), put = (id, a) => { const x = m.get(id); if (x && !x.mine.includes(a)) x.mine.push(a); };
    for (const a of L.artistShelf()) {
      const k = bare(a.name), e = own[k]; by.get(k)?.forEach(x => put(x.a.id, a));
      if (e?.ag) { const id = idOf(e.ag); if (!m.has(id)) m.set(id, { id, name: e.ag, ort: '', land: '', r: [], l: [], mine: [], selbst: true }); put(id, a); }
    }
    return [...m.values()].sort((a, b) => cmp(sortName(a.name), sortName(b.name)));
  }
  const ort = a => [a.ort, a.ort === 'Berlin' ? '' : LAND[a.land] || ''].filter(Boolean).join(', ');
  const arten = a => [...a.r.map(x => R[x]), a.ug ? R.underground : ''].filter(Boolean).join(', ');
  const gebiet = g => g ? 'Zuständig für ' + g.split(', ').map(x => LAND[x] || x).join(', ') : 'Gebiet nicht angegeben, bitte prüfen';
  const tag = d => new Date(d + 'T12:00').toLocaleDateString('de-DE');
  const mailto = (m, name) => `mailto:${encodeURIComponent(m).replace('%40', '@')}${name ? '?subject=' + encodeURIComponent('Booking-Anfrage: ' + name) : ''}`;
  const knopf = (u, t) => /^https:/.test(u || '') ? web(u, t, 'pill') : '';

  // ---------- Künstlerseite ----------
  /** Zuerst, wer hier zuständig ist, dann wer in Deutschland sitzt */
  const rang = x => (DRIN.test(x.g) ? 0 : x.g ? 3 : 1) + (x.a.land === 'DE' ? 0 : 1);
  function eigenes(e, name) {
    return html`<div class="bk"><h3>${e.ag ? html`<a href="#/agencies/${encodeURIComponent(idOf(e.ag))}">${e.ag}</a>` : 'Dein Eintrag'}</h3>${e.who ? html`<p>${e.who}</p>` : ''}${e.note ? html`<p class="bknote">${e.note}</p>` : ''}
      <p class="bkmail">${[e.mail, e.tel].filter(Boolean).join(' · ')}</p><div class="bkb">${e.mail ? html`<a class="pill" href="${mailto(e.mail, name)}">E-Mail</a>` : ''}${e.tel ? html`<a class="pill" href="tel:${e.tel.replace(/[^\d+]/g, '')}">Anrufen</a>` : ''}</div><p class="bks">Dein Eintrag, bleibt auf diesem Gerät</p></div>`;
  }
  function block(id, name) {
    if (!name) return ''; zeig = { id, name }; brauche(); return html`<div class="folds bkf" id="booking-f">${innen()}</div>`;
  }
  function innen() {
    const { id, name } = zeig, k = bare(name), e = own[k], l = [...(by.get(k) || [])].sort((a, b) => rang(a) - rang(b)), namen = [...new Set([e?.ag, ...l.map(x => x.a.name)].filter(Boolean))];
    const site = cachedBio(id)?.links.find(x => x[0] === 'Website')?.[1], kurz = namen.length > 2 ? `${namen[0]} und ${namen.length - 1} weitere` : namen.join(', ') || (e ? 'Dein Eintrag' : data ? 'Keine Agentur gefunden' : '');
    return fold('booking', html`<span class="bkt">Booking${kurz ? html`<small>${kurz}</small>` : ''}</span>`, html`${e ? eigenes(e, name) : ''}${l.map(x => html`<div class="bk"><h3><a href="#/agencies/${x.a.id}">${x.a.name}</a></h3><p>${[ort(x.a), gebiet(x.g)].filter(Boolean).join(' · ')}</p>
      ${x.p ? html`<p>Der Name ist nicht eindeutig. Schau kurz, ob dieser Künstler gemeint ist.</p>` : ''}${x.a.mail ? html`<p class="bkmail">${x.a.mail}</p>` : ''}
      <div class="bkb">${knopf(x.u || x.a.web, 'Website')}${x.a.mail ? html`<a class="pill" href="${mailto(x.a.mail, name)}">E-Mail</a>` : knopf(x.a.kontakt, 'Kontakt')}</div><p class="bks">Stand ${tag(x.a.at)}</p></div>`)}
      ${l.length || e ? '' : !data ? (fehler ? html`<p class="hint">Die Agenturen laden gerade nicht.</p>` : spinner) : html`<p class="hint slim">In den Künstlerlisten, die ich kenne, steht ${name} nicht.${site ? html` Oft hilft die ${web(site, 'eigene Website', 'link')}.` : ''}</p>`}
      <p class="bke"><button class="link" data-act="bk-edit">${e ? 'Eintrag ändern' : l.length ? 'Eigenen Kontakt ergänzen' : 'Selbst eintragen'}</button></p>`);
  }
  function paint() { const el = $('#booking-f'); if (el && route()[0] === 'artist') morph(el, String(innen())); }
  document.addEventListener('toggle', e => { if (e.target.dataset?.fold === 'booking' && e.target.open) setTimeout(paint); }, true); // die Website kennt die Biografie oft erst später

  async function eintragen() {
    const { name } = zeig, k = bare(name), e = own[k] || {}, feld = (n, t, x = '') => html`<label>${t}<input name="${n}" value="${e[n] || ''}" maxlength="120" autocomplete="off" ${x}></label>`;
    dlg.innerHTML = html`<form method="dialog" class="bkform"><h3>Booking für ${name}</h3><p>Bleibt auf diesem Gerät und in deinem Backup.</p>${feld('ag', 'Agentur', html`list="bk-ag"`)}<datalist id="bk-ag">${(data?.a || []).map(a => html`<option value="${a.name}"></option>`)}</datalist>${feld('who', 'Ansprechpartner')}${feld('mail', 'E-Mail', html`type="email" autocapitalize="off"`)}${feld('tel', 'Telefon', html`type="tel"`)}
      <label>Notiz<textarea name="note" rows="3" maxlength="600">${e.note || ''}</textarea></label>${own[k] ? html`<button class="link rot" value="weg">Eintrag löschen</button>` : ''}<div class="btns"><button type="button" data-act="dlg-cancel">Abbrechen</button><button class="ok" value="ok">Sichern</button></div></form>`;
    dlg.returnValue = ''; dlg.showModal(); await new Promise(r => dlg.addEventListener('close', r, { once: true }));
    const was = dlg.returnValue, x = Object.fromEntries(['ag', 'who', 'mail', 'tel', 'note'].map(n => [n, dlg.querySelector(`[name=${n}]`)?.value.trim() || ''])); dlg.innerHTML = ''; if (was !== 'ok' && was !== 'weg') return;
    if (was === 'ok' && Object.values(x).some(Boolean)) own[k] = { name, ...x, t: Date.now() }; else delete own[k];
    await db.set('bookingOwn', own); toast(own[k] ? 'Eingetragen' : 'Eintrag gelöscht'); await render(true); paint();
  }
  async function restore(j) {
    if (!j || typeof j !== 'object') return; for (const [k, e] of Object.entries(j)) if (e && typeof e === 'object') own[k] = Object.fromEntries(['name', 'ag', 'who', 'mail', 'tel', 'note'].map(n => [n, String(e[n] || '').slice(0, 600)]).concat([['t', +e.t || Date.now()]]));
    await db.set('bookingOwn', own);
  }

  // ---------- Seite Agenturen ----------
  function liste() {
    const l = alle(), s = norm(q), treffer = a => { if (!s || norm(a.name).includes(s) || norm(a.ort || '').includes(s)) return ' '; const m = a.mine.find(x => norm(x.name).includes(s)); return m?.name || a.l.find(x => norm(x[1]).includes(s))?.[1] || ''; };
    const zeilen = l.filter(a => (!nurMeine || a.mine.length) && (!richtung || (richtung === 'underground' ? a.ug : a.r.includes(richtung)))).map(a => [a, treffer(a)]).filter(x => x[1]);
    return html`${zeilen.length ? html`<div class="agl">${zeilen.map(([a, t]) => html`<a href="#/agencies/${encodeURIComponent(a.id)}"><span><b>${a.name}</b><small>${t !== ' ' ? `mit ${t}` : a.selbst ? 'Selbst eingetragen' : [ort(a), arten(a)].filter(Boolean).join(' · ')}</small></span>${a.mine.length ? html`<em>${a.mine.length} von dir</em>` : ''}</a>`)}</div>` : html`<p class="hint">Keine Agentur passt dazu.</p>`}`;
  }
  function view(id) {
    brauche(); if (id) return seite(id);
    const da = new Set((data?.a || []).flatMap(a => [...a.r, a.ug ? 'underground' : '']));
    return html`${head('Agenturen', '', wide.matches ? '' : 'library')}${!data ? (fehler ? empty('Gerade keine Verbindung', 'Die Agenturen laden, sobald du wieder online bist.') : spinner) : html`
      <label class="searchbox agq">${I.search}<input id="agq" type="search" value="${q}" placeholder="Agentur, Stadt oder Künstler" autocomplete="off" spellcheck="false" aria-label="Agenturen durchsuchen"></label>
      <div class="chips subs nav agr"><button data-act="bk-mine" aria-pressed="${nurMeine ? 'true' : 'false'}" class="${nurMeine ? 'yes' : ''}">Mit meinen Künstlern</button>${Object.entries(R).filter(([k]) => da.has(k)).map(([k, t]) => html`<button data-act="bk-art" data-k="${k}" aria-pressed="${richtung === k ? 'true' : 'false'}" class="${richtung === k ? 'yes' : ''}">${t}</button>`)}</div>
      <div id="agl">${liste()}</div>
      <p class="hint">Aus den öffentlichen Künstlerlisten der Agenturen, jede Woche neu. Stand ${tag(data.stand)}. Verglichen wird nur auf diesem Gerät.</p>`}`;
  }
  function seite(id) {
    const a = alle().find(x => x.id === id); if (!a) return html`${head('Agentur', '', 'agencies')}${data || fehler ? empty('Nicht gefunden', 'Diese Agentur steht nicht mehr im Verzeichnis.') : spinner}`;
    const mein = new Set(a.mine.map(x => bare(x.name))), rest = a.l.filter(x => !mein.has(x[0])).sort((x, y) => cmp(sortName(x[1]), sortName(y[1])));
    return html`${head(a.name, '', 'agencies')}<p class="agi">${[ort(a), arten(a)].filter(Boolean).join(' · ') || 'Selbst eingetragen'}</p>
      ${a.selbst ? '' : html`<div class="bkb">${knopf(a.web, 'Website')}${a.mail ? html`<a class="pill" href="${mailto(a.mail)}">E-Mail</a>` : ''}${knopf(a.kontakt, 'Kontakt')}</div>${a.mail ? html`<p class="bkmail">${a.mail}</p>` : ''}`}
      ${a.mine.length ? html`<h2>Deine Künstler</h2><div class="arows">${[...a.mine].sort((x, y) => cmp(sortName(x.name), sortName(y.name))).map(artistRow)}</div>` : ''}
      ${rest.length ? html`<h2>${a.mine.length ? 'Weitere Künstler' : 'Künstler'}</h2><div class="agn">${rest.map(x => html`<a href="#/artist/${encodeURIComponent('~' + x[1])}">${x[1]}</a>`)}</div>` : ''}
      ${a.selbst ? '' : html`<p class="hint">Auf der Seite der Agentur stehen ${a.n} Namen, hier siehst du die ${a.l.length}, die ich kenne. Stand ${tag(a.at)}.</p>`}`;
  }
  let tippt; document.addEventListener('input', e => { if (e.target.id !== 'agq') return; q = e.target.value; clearTimeout(tippt); tippt = setTimeout(() => { const el = $('#agl'); if (el) morph(el, String(liste())); }, 120); });

  // ---------- Filter in der Künstlerliste ----------
  const wahl = () => prefs.agentur && data ? agentur(prefs.agentur) || Object.values(own).map(e => ({ id: idOf(e.ag), name: e.ag })).find(e => e.id && e.id === prefs.agentur) : null;
  /** Prüft Künstler gegen die gewählte Agentur, die Menge entsteht einmal je Aufbau */
  function passt() {
    if (prefs.agentur) brauche(); const a = wahl(); if (!a) return () => true;
    const s = new Set(agentur(a.id)?.l.map(x => x[0]) || []); Object.entries(own).forEach(([k, e]) => { if (idOf(e.ag) === a.id) s.add(k); }); return x => s.has(bare(x.name));
  }
  const chip = () => { const a = wahl(); return a ? html`<div class="chips subs small gchips"><button class="yes" data-act="bk-filter-off" aria-label="Filter ${a.name} entfernen">${a.name} ${I.close}</button></div>` : ''; };
  function menu() {
    brauche(); const l = alle().filter(a => a.mine.length); if (!l.length) return '';
    return html`<h4>Nach Agentur</h4><div class="agsel"><select data-pref="agentur" aria-label="Nach Agentur filtern"><option value="">Alle Agenturen</option>${l.map(a => html`<option value="${a.id}" ${prefs.agentur === a.id ? html`selected` : ''}>${a.name} (${a.mine.length})</option>`)}</select></div>`;
  }

  return { load, block, view, passt, chip, menu, restore, own: () => own, aktiv: () => !!wahl(),
    ACT: {
      'bk-edit': () => eintragen(), 'bk-mine': () => { nurMeine = !nurMeine; return render(true); }, 'bk-art': b => { richtung = richtung === b.dataset.k ? '' : b.dataset.k; return render(true); },
      'bk-filter-off': () => { prefs.agentur = ''; ui.savePrefs(); return render(true); },
    } };
}
