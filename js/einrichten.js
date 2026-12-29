// Erster Start: Anmeldung mit eigener Client-ID. So hat jeder sein eigenes Spotify-Kontingent und niemand muss freigeschaltet werden.
import { CLIENT_ID, OWN, clientId, IS_APP, IS_IOS } from './config.js';
import { html } from './util.js';

const STEP = 'pk.setup', $ = s => document.querySelector(s);
export const WEB = 'https://ayoshakorter-sys.github.io/plattenkiste/', GUIDE = WEB + 'anleitung.html', DASH = 'https://developer.spotify.com/dashboard';
/** Beide Adressen, an die Spotify nach dem Login zurückschickt: Mac-App und iPhone */
export const BACK = ['http://127.0.0.1:5173/', WEB];
/** Zieht die ID auch aus einem eingefügten Satz oder einer Zeile mit Leerzeichen */
export const findId = t => /(?<![0-9a-z])[0-9a-f]{32}(?![0-9a-z])/i.exec(t || '')?.[0].toLowerCase() || '';
export const setId = id => localStorage.setItem(OWN, id);
/** Geräte, die schon vor Version 3.3 angemeldet waren, behalten ihre ID */
export const keepId = () => { if (!localStorage.getItem(OWN)) setId(CLIENT_ID); };
export const open = s => s ? localStorage.setItem(STEP, s) : localStorage.removeItem(STEP);

const copyRow = (label, v) => html`<div class="cp"><span><small>${label}</small><code>${v}</code></span><button class="kopie" data-act="setup-copy" data-v="${v}" aria-label="${label} kopieren">Kopieren</button></div>`;
const field = () => html`<div class="idf"><input id="cid" type="text" placeholder="Client ID einfügen" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" aria-label="Client ID"><button class="primary" data-act="setup-login">Anmelden</button></div><p class="iderr" id="iderr" role="alert"></p>`;
const back = html`<button class="link" data-act="setup" data-v="">Zurück</button>`;

export function page() {
  const step = localStorage.getItem(STEP), logo = html`<img src="icons/icon-512.png" alt="">`;
  if (step === 'id') return html`<main class="login">${logo}<h1>Client ID eingeben</h1><p>Die 32 Zeichen aus deinem Spotify-Dashboard. ${IS_IOS ? 'Auf dem Mac findest du sie in der Plattenkiste unter dem Zahnrad bei „Zweites Gerät einrichten“.' : ''}</p>${field()}
    <div class="emore"><button class="link" data-act="setup" data-v="neu">Ich habe noch keine</button><button class="link" data-act="setup-default">Ich bin freigeschaltet und brauche keine</button>${back}</div></main>`;
  if (step === 'neu') return html`<main class="login setup"><div><h1>Einmal einrichten</h1><p>Spotify möchte, dass du dir für die Plattenkiste einen eigenen Zugang anlegst. Das kostet nichts extra und ist nur einmal nötig, dauert aber ein paar Minuten. Voraussetzung ist Spotify Premium.</p>
    <ol>
      <li><h2>Spotify-Dashboard öffnen</h2><p>Melde dich mit deinem normalen Spotify-Konto an und klicke auf <b>Create app</b>.</p><a class="kopie" href="${DASH}" target="_blank" rel="noopener">Dashboard öffnen</a></li>
      <li><h2>Name und Beschreibung</h2><p>Was du hier einträgst, siehst nur du.</p>${copyRow('App name', 'Plattenkiste')}${copyRow('App description', 'Meine Alben')}</li>
      <li><h2>Redirect URIs</h2><p>Trage beide Adressen ein, jede einzeln mit <b>Add</b>. Sie müssen Zeichen für Zeichen stimmen, auch der Schrägstrich am Ende.</p>${copyRow('Für die Mac-App', BACK[0])}${copyRow('Für das iPhone', BACK[1])}</li>
      <li><h2>Speichern</h2><p>Wirst du nach APIs gefragt, kreuze <b>Web API</b> und <b>Web Playback SDK</b> an. Dann den Bedingungen zustimmen und auf <b>Save</b> klicken.</p></li>
      <li><h2>Client ID einfügen</h2><p>Auf der nächsten Seite steht deine <b>Client ID</b>. Kopiere sie hierher. Das <b>Client secret</b> brauchst du nicht, gib es niemandem.</p>${field()}</li>
    </ol>${back}</div></main>`;
  const known = localStorage.getItem(OWN);
  return html`<main class="login">${logo}<h1>Plattenkiste</h1><p>Deine Spotify-Alben, endlich sortiert wie im Plattenregal.</p>${known
    ? html`<button class="primary" data-act="login">Mit Spotify anmelden</button><div class="emore"><button class="link" data-act="setup" data-v="id">Andere Client ID verwenden</button></div>`
    : html`<button class="primary" data-act="setup" data-v="neu">Einrichten</button><div class="emore"><button class="link" data-act="setup" data-v="id">Ich habe schon eine Client ID</button></div>`}</main>`;
}

/** Prüft das Feld. Liefert die ID oder zeigt, was nicht stimmt */
export function readField() {
  const t = $('#cid')?.value.trim() || '', id = findId(t);
  if (id) return id;
  $('#iderr').textContent = !t ? 'Füge zuerst deine Client ID ein.' : 'Das ist keine Client ID. Sie hat genau 32 Zeichen, nur Ziffern und die Buchstaben a bis f.';
  $('#cid').focus(); return '';
}

/** ⚙ „Zweites Gerät einrichten“ */
export const second = () => html`<h3>Zweites Gerät einrichten</h3><p class="sub">Dort die Plattenkiste öffnen, „Ich habe schon eine Client ID“ wählen und diese einfügen:</p>${copyRow('Deine Client ID', clientId())}
  <p class="sub">${IS_APP ? 'iPhone: diese Adresse in Safari öffnen, dann Teilen und „Zum Home-Bildschirm“. Erst danach vom Home-Bildschirm aus anmelden.' : 'Auf dem Mac zuerst die App laden, der Link steht in der Anleitung.'}</p>${IS_APP ? copyRow('Adresse für das iPhone', WEB) : copyRow('Anleitung', GUIDE)}
  <div class="btns"><button data-act="dlg-cancel">Fertig</button></div>`;

// ---------- Neue Version der Mac-App ----------
/** Die Mac-App lädt Neues selbst (Update in native/main.swift). s: 'bereit' gilt ab dem nächsten Start, 'dmg' braucht einmal eine neue App */
export let update = null;
const native = m => window.webkit.messageHandlers.pk.postMessage(m);
export const ready = () => { if (IS_APP) native({ cmd: 'ready' }).catch(() => {}); };
export const restart = () => native({ cmd: 'restart' });
export async function checkUpdate() {
  if (!IS_APP || update?.s === 'dmg') return false;
  const r = await native({ cmd: 'update' }).catch(() => null), old = update?.version; if (['bereit', 'dmg'].includes(r?.s)) update = r;
  return update?.version !== old;
}
// ---------- Erster Tag ----------
const FIRST = 'pk.neu';
export const newcomer = () => localStorage.setItem(FIRST, '1');
export const isNew = () => { const y = !!localStorage.getItem(FIRST); localStorage.removeItem(FIRST); return y; };
export const welcome = () => html`<h3>Schön, dass du da bist</h3><p>Die App holt jetzt deine Alben von Spotify. Am ersten Tag kann das haken, denn Spotify lässt nur eine begrenzte Zahl von Anfragen zu.</p><p>Steht da „Spotify macht gerade Pause“, ist nichts kaputt. Nach ein paar Minuten geht es von selbst weiter. Kritiken, Konzerte und Genres kannst du so lange schon anschauen.</p>
  <div class="btns"><button type="button" data-act="help">Mehr erfahren</button><button type="button" class="ok" data-act="dlg-cancel" autofocus>Los geht’s</button></div>`;
