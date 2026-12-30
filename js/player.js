import { IS_IOS, IS_APP } from './config.js';
import { api, token, loggedIn, paused } from './spotify.js';
import { bare } from './shard.js';
import * as T from './ton.js';
import { istEigen, titelListe } from './eigen.js';
import { sleep, toast } from './util.js';

export const player = { track: null, playing: false, pos: 0, at: 0, shuffle: false, repeat: 'off', device: null, vol: +(localStorage.getItem('pk.vol') ?? 80), context: null };
const HERE = IS_APP ? 'Plattenkiste (dieser Mac)' : !IS_IOS ? 'Dieser Mac' : /iPhone/.test(navigator.userAgent) ? 'Dieses iPhone' : 'Dieses iPad';
let mine = player.vol, volAt = 0, volWant = null, volRun = null, loud = player.vol || 40; const mute = new Set(); // mine: Lautstärke von diesem Gerät, die der anderen merkt sich Spotify
let broken = false, why = ''; // eingebauter Player klappt nicht: Spotify-App nehmen
let chosen, wish, pending, needApp = () => {}; // chosen: vom Nutzer im Gerätemenü gewählt
export const onNeedApp = f => { needApp = f; };
/** Erst wenn Spotify wirklich geöffnet wird, startet bei der Rückkehr der gewünschte Titel */
export const playOnReturn = () => { pending = wish && { ...wish, t: Date.now() }; };
let due = 0, sdk, sdkId, notify = () => {}, timer;
const REPEAT = ['off', 'context', 'track'];
export const position = () => Math.min(player.track?.ms || 0, player.pos + (player.playing ? Date.now() - player.at : 0));
export const here = () => !!sdkId && player.device?.id === sdkId;
/** Läuft gerade eine eigene Datei (js/ton.js)? Dann schweigt Spotify, und Meldungen von dort zählen nicht */
export const eigenAn = T.an;
let amEnde = null; /** f(): Spotify ist mit seiner Liste fertig. js/queue.js hängt dort eigene Titel an */
export const onEnde = f => { amEnde = f; };
let danach = null; // was nach einem kurzen Ausflug zu Spotify weiterläuft
const update = o => { Object.assign(player, o, { at: Date.now() }); notify(); };
const slim = t => t && ({ uri: t.uri, from: t.linked_from?.uri || '', name: t.name, ms: t.duration_ms, artists: (t.artists || []).map(a => ({ id: a.id || a.uri?.split(':')[2], name: a.name })), album: { id: t.album?.id || t.album?.uri?.split(':')[2], name: t.album?.name || '' }, img: t.album?.images?.[0]?.url || t.images?.[0]?.url || '' });

export function initPlayer(cb) {
  notify = cb; T.anmelden(o => update({ ...o, vol: mine, device: { id: 'eigen', name: HERE } }), toast); T.laut(mine);
  poll();
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (sdk && !sdkId) sdk.connect(); if (pending) resume(); else poll(); });
  window.onSpotifyWebPlaybackSDKReady = () => {
    sdk = new Spotify.Player({ name: IS_IOS ? 'Plattenkiste auf dem ' + HERE.slice(7) : IS_APP ? 'Plattenkiste (Mac)' : 'Plattenkiste', enableMediaSession: true, getOAuthToken: ok => token().then(ok).catch(() => {}), volume: mine / 100 });
    sdk.addListener('ready', ({ device_id }) => { sdkId = device_id; notify(); });
    sdk.addListener('not_ready', () => { sdkId = null; notify(); });
    sdk.addListener('player_state_changed', s => {
      if (T.an()) { if (!s || s.paused || Date.now() - seit < 4000) return; T.aus(); } // jemand hat Spotify hier gestartet
      if (!s) { if (here()) { player.device = null; poll(); } return; }
      const rest = player.playing && here() ? (player.track?.ms || 0) - position() : 1e9, fertig = s.paused && !s.position && rest < 4000;
      update({ track: slim(s.track_window.current_track), playing: !s.paused, pos: s.position, shuffle: s.shuffle, repeat: REPEAT[s.repeat_mode], context: s.context?.uri, vol: mine, device: { id: sdkId, name: HERE } });
      if (fertig) { const d = danach; danach = null; if (d) d(); else amEnde?.(); }
    });
    sdk.addListener('account_error', () => toast('Abspielen geht nur mit Spotify Premium.'));
    sdk.addListener('playback_error', ({ message }) => { why = message; console.warn(message); });
    sdk.addListener('initialization_error', ({ message }) => { sdkId = null; why = message; broken = true; if (!IS_IOS && !IS_APP) toast('Dieser Browser unterstützt den Player nicht. Die Spotify-App lässt sich trotzdem steuern.'); });
    sdk.addListener('autoplay_failed', () => toast('Tippe noch einmal auf Wiedergabe.'));
    sdk.addListener('authentication_error', ({ message }) => { why = message; console.warn(message); });
    sdk.connect();
  };
  const s = document.createElement('script'); s.src = 'https://sdk.scdn.co/spotify-player.js'; document.head.append(s);
}

async function refresh() {
  if (T.an()) return; const s = await api('/me/player'); if (T.an()) return;
  if (!s) { if (!here() || !player.playing) update({ playing: false, device: null }); return; }
  update({ track: slim(s.item) || player.track, playing: s.is_playing, pos: s.progress_ms || 0, shuffle: s.shuffle_state, repeat: s.repeat_state, context: s.context?.uri, vol: Date.now() - volAt < 4000 ? player.vol : s.device?.volume_percent ?? player.vol, device: s.device && { id: s.device.id, fix: s.device.supports_volume === false, type: s.device.type, name: s.device.id === sdkId ? HERE : s.device.name } });
}
async function poll() {
  clearTimeout(timer);
  if (!loggedIn() || T.an()) return;
  let wait = document.hidden ? (player.playing ? 60000 : 180000) : player.playing ? 10000 : 30000;
  if ((!document.hidden || IS_APP) && !here()) { try { await refresh(); } catch (e) { if (e.auth) return; wait = paused() ? 120000 : 60000; } }
  clearTimeout(timer);
  // Die Zeit läuft hier selbst weiter, gefragt wird nur ab und zu und genau zum Titelende
  if (player.playing && player.track) wait = Math.min(wait, Math.max(2500, player.track.ms - position() + 1200));
  due = Date.now() + wait;
  timer = setTimeout(poll, wait);
}
// Die Mac-App tickt von außen, weil macOS Timer in verdeckten Fenstern bremst
window.pkTick = () => { if (due && Date.now() > due + 500) { due = 0; poll(); } };

export async function devices() { return (await api('/me/player/devices')).devices.filter(d => d.id && !d.is_restricted).map(d => ({ ...d, here: d.id === sdkId, name: d.id === sdkId ? HERE : d.name })); }
export async function transfer(id) { if (T.an()) throw new Error('Eigene Dateien spielen nur auf diesem Gerät. Über AirPlay am Gerät selbst geht der Ton trotzdem an andere Lautsprecher.'); sdk?.activateElement?.(); chosen = id; const on = player.playing; volAt = 0; volWant = null; await api('/me/player', { method: 'PUT', body: { device_ids: [id], play: on } }); await sleep(600); if (on && id === sdkId) await sdk.resume(); await refresh(); poll(); }

/** iPhone: erst das gewählte Gerät, dann eins, das gerade spielt, dann Spotify auf dem iPhone, dann dieser Player hier.
    Nie still auf einem anderen Gerät starten, das nur zuletzt benutzt wurde. */
async function targetIOS(skipApp) {
  const d = await devices(), by = f => d.find(f)?.id;
  return (chosen && by(x => x.id === chosen)) || (player.playing && by(x => x.is_active)) || (!skipApp && by(x => x.type === 'Smartphone' && !x.here)) || sdkId || null;
}
export const prime = () => sdk?.activateElement?.();
async function target(skipApp) {
  if (IS_IOS) return targetIOS(skipApp);
  if (IS_APP) {
    if (chosen) return chosen;
    if (player.playing && player.device?.id && !here()) return player.device.id; // spielt schon woanders: dort bleiben
    for (let i = 0; i < 12 && !sdkId && !broken; i++) await sleep(400); // direkt nach dem Start noch nicht bereit
    if (sdkId && !broken) return sdkId;
    player.device = null;
  }
  if (player.device?.id) return player.device.id;
  if (sdkId && !IS_APP) return sdkId;
  const pick = all => { const d = all.filter(x => !IS_APP || !x.here); return (d.find(x => x.is_active) || d.find(x => x.type === (IS_APP ? 'Computer' : IS_IOS ? 'Smartphone' : '')) || (!IS_APP && d[0]))?.id; };
  let id = pick(await devices());
  if (!id && IS_APP && await window.webkit.messageHandlers.pk.postMessage({ cmd: 'spotify' })) {
    toast('Spotify startet im Hintergrund …');
    for (let i = 0; i < 10 && !id; i++) { await sleep(1500); id = pick(await devices()); }
  }
  return id;
}

/** Spielt eine feste Titelliste (für smarte Crates) */
export const playList = (uris, o) => play(null, { ...o, uris: uris.slice(0, 500) });

/** ctx: spotify:album:… / spotify:playlist:…  uri: Starttitel */
let before = async () => true;
/** Vor jedem neuen Start durch den Nutzer, js/queue.js fragt hier nach der Warteschlange. false: doch nicht abspielen */
export const onStart = f => { before = f; };
let laut = () => {};
/** Spotify legt gleich los: das Radio muss schweigen */
export const onLaut = f => { laut = f; };
/** intern: kein neuer Wunsch des Nutzers, also nicht nachfragen */
export async function play(ctx, o = {}) { if (!o.intern) { if (await before() === false) return; neues(o); } return start(ctx, o); }
let neues = () => {}; /** f(o): der Nutzer hat etwas Neues gestartet, js/dauer.js erkennt daran das Ende des Radios */
export const onNeues = f => { neues = f; };
/** Springt n Titel weiter, auf diesem Gerät ohne Ton. Gibt zurück, womit der Ton wieder angeht. */
export async function skip(n, still) {
  const local = here(), quiet = still && local; if (quiet) await sdk.setVolume(0);
  try { for (let i = 0; i < n; i++) { const old = player.track?.uri; if (local) await sdk.nextTrack(); else await api('/me/player/next', { method: 'POST' }); for (let k = 0; k < (local ? 12 : 3) && player.track?.uri === old; k++) await sleep(110); } }
  catch (e) { if (quiet) sdk.setVolume(mine / 100); throw e; }
  return () => { if (quiet) sdk.setVolume(mine / 100); };
}
export const sync = async () => { if (!here()) await refresh(); poll(); };
let seit = 0;
/** Eigene Musik. Gestartet wird sofort, noch im Klick, sonst verweigert iOS den Ton. Spotify hält dann an */
function eigen(uris, o) {
  const lief = !T.an() && player.playing ? player.device?.id : null, da = here(); seit = Date.now(); danach = null; laut(); T.start(uris, o); clearTimeout(timer);
  if (lief) (da ? sdk.pause() : api('/me/player/pause?device_id=' + lief, { method: 'PUT' })).catch(() => {});
}
/** Erst Spotify, danach f. Geht nur mit dem eingebauten Player, weil nur der sein Ende meldet */
export const undDann = f => { danach = f; };
export const eigenStart = eigen;
async function start(ctx, { uri, uris, shuffle, again, pos, skipApp, at, vorher } = {}) {
  sdk?.activateElement?.();
  if (istEigen(ctx)) { const l = titelListe(ctx); return eigen(l, { uri: uri || (at !== undefined ? l[at] : null), shuffle, pos, ctx }); }
  if (vorher?.length) return eigen(vorher, { shuffle, dann: () => start(ctx, { shuffle }).catch(e => toast(e.message)) });
  if (uris?.some(istEigen)) { // gemischte Liste: in Abschnitten, jeder mit seinem Player
    const i = uris.findIndex(x => istEigen(x) !== istEigen(uris[0])), jetzt = i < 0 ? uris : uris.slice(0, i), rest = i < 0 ? null : () => start(null, { uris: uris.slice(i), intern: true }).catch(e => toast(e.message));
    if (istEigen(uris[0])) return eigen(jetzt, { pos, shuffle: false, dann: rest });
    if (rest) { await start(null, { uris: jetzt, pos }); danach = rest; return; }
  }
  if (T.an()) { T.aus(); Object.assign(player, { playing: false, device: null, context: null }); }
  if (!again) danach = null; laut();
  const open = () => {
    if (IS_IOS) { wish = { ctx, o: { uri, uris, shuffle, pos, at, skipApp: false }, t: Date.now() }; return needApp(uri || ctx || uris[0]); }
    toast('Spotify wird geöffnet. Danach steuerst du alles von hier.'); location.href = uri || ctx || uris[0]; };
  try {
    const id = await target(skipApp);
    if (!id) return open();
    const q = '?device_id=' + id;
    if (shuffle !== undefined && shuffle !== player.shuffle) await api(`/me/player/shuffle?state=${shuffle}&device_id=${id}`, { method: 'PUT' }).catch(() => {});
    await api('/me/player/play' + q, { method: 'PUT', body: uris ? { uris } : { context_uri: ctx, ...(uri ? { offset: { uri } } : at !== undefined ? { offset: { position: at } } : {}), ...(pos && { position_ms: Math.round(pos) }) } });
    pending = null;
    if (shuffle !== undefined) player.shuffle = shuffle;
    if (IS_APP && id === sdkId) return await confirm(id, null, () => {
      broken = true; chosen = null; player.device = null;
      toast('Direkt abspielen klappt gerade nicht, ich nehme die Spotify-App.' + (why ? ` (${why})` : ''));
      return start(ctx, { uri, uris, shuffle, pos, at, again: true });
    });
    if (IS_IOS) return await confirm(id, () => start(ctx, { uri, uris, shuffle, pos, at, again, skipApp: true }), open);
    await sleep(600); if (!here()) { await refresh(); poll(); }
  } catch (e) {
    if (e.status === 404) { player.device = null; chosen = null; if (!again && sdkId) await sleep(1200); return again ? open() : start(ctx, { uri, uris, shuffle, pos, at, again: true, skipApp: IS_IOS }); }
    throw e;
  }
}
/** Titel in einem Album starten, wenn dessen genaue Reihenfolge unbekannt ist: an der vermuteten Stelle anfangen, nachsehen, sonst über die Warteschlange finden.
    Braucht nur die Wiedergabe-Befehle, die Spotify auch dann beantwortet, wenn alles andere gesperrt ist. */
export async function playByName(ctx, name, guess = 0, o = {}) {
  const same = t => { const a = bare(t?.name || ''), b = bare(name); return a === b || (Math.min(a.length, b.length) > 3 && (a.startsWith(b + ' ') || b.startsWith(a + ' '))); };
  const fine = async () => { for (let i = 0; i < 6; i++) { if (!here()) await refresh(); if (player.context === ctx && player.track) return same(player.track); await sleep(400); } return true; }; // keine Auskunft: laufen lassen
  if (await before() === false) return; neues(o);
  for (const at of guess ? [guess, 0] : [0]) {
    try { await start(ctx, { ...o, at }); } catch (e) { if (!at || e.status === 429 || e.offline || e.auth) throw e; continue; } // Album kürzer als gedacht
    if (await fine()) return;
    const q = (await api('/me/player/queue').catch(() => null))?.queue || [], t = q.find(same); if (t) return start(ctx, { uri: t.uri });
  }
  if (player.playing) await toggle(); throw new Error('Diesen Titel finde ich in Spotifys Ausgabe nicht. Das ganze Album lässt sich abspielen.');
}
/** iOS lässt Spotify einschlafen: der Befehl wird dann angenommen, aber nichts spielt. Deshalb nachsehen. */
async function confirm(id, viaSdk, open) {
  if (id === sdkId) {
    for (let i = 0; i < 12; i++) {
      await sleep(500); const s = await sdk.getCurrentState();
      if (s && !s.paused) return;
      if (s && i % 4 === 2) await sdk.resume();
    }
    return open();
  }
  for (const ms of [800, 1500, 2000]) {
    await sleep(ms); await refresh();
    if (player.playing && player.device?.id === id) { if (player.device.type !== 'Smartphone') toast('Spielt auf: ' + player.device.name); return poll(); }
  }
  return sdkId ? viaSdk() : open();
}
/** Rückkehr aus der Spotify-App: jetzt ist sie wach, also den gewünschten Titel starten */
async function resume() {
  const p = pending; pending = null;
  if (Date.now() - p.t > 180000) return poll();
  for (let i = 0; i < 3; i++) {
    const id = (await devices().catch(() => [])).find(d => d.type === 'Smartphone' && !d.here)?.id;
    if (id) { chosen = null; player.playing = false; return start(p.ctx, { ...p.o, again: true }).catch(e => toast(e.message)); }
    await sleep(1200);
  }
  toast('Spotify ist auf diesem iPhone noch nicht erreichbar. Starte dort kurz einen Titel.'); poll();
}
async function cmd(path, method, viaSdk, optimistic) {
  if (here() && viaSdk) return viaSdk();
  if (optimistic) update(optimistic);
  try { await api(path, { method }); } finally { await sleep(400); await refresh().catch(() => {}); poll(); }
}
export const toggle = () => { sdk?.activateElement?.(); if (!player.playing) laut(); if (T.an()) return T.toggle();
  // Pausiert auf einem anderen Gerät oder gar keins aktiv: hier auf dem iPhone weiterspielen
  if ((IS_IOS || (IS_APP && !broken)) && !player.playing && player.track && !here() && (!chosen || player.device?.id !== chosen)) {
    const c = /:(album|playlist):/.test(player.context || '') ? player.context : null, uri = player.track.uri;
    return c ? start(c, { uri, pos: position() }) : start(null, { uris: [uri], pos: position() });
  }
  return player.playing ? cmd('/me/player/pause', 'PUT', () => sdk.pause(), { playing: false, pos: position() }) : cmd('/me/player/play', 'PUT', () => sdk.resume(), { playing: true }); };
export const next = () => T.an() ? T.vor() : cmd('/me/player/next', 'POST', () => sdk.nextTrack());
export const prev = () => T.an() ? T.zurueck() : cmd('/me/player/previous', 'POST', () => sdk.previousTrack());
export const seek = ms => T.an() ? T.springe(ms) : cmd('/me/player/seek?position_ms=' + Math.round(ms), 'PUT', () => sdk.seek(Math.round(ms)), { pos: ms });
export const setShuffle = () => T.an() ? T.mischen() : cmd('/me/player/shuffle?state=' + !player.shuffle, 'PUT', null, { shuffle: !player.shuffle, pos: position() });
export const setRepeat = () => { const r = REPEAT[(REPEAT.indexOf(player.repeat) + 1) % 3]; if (T.an()) return T.wiederhole(r); return cmd('/me/player/repeat?state=' + r, 'PUT', null, { repeat: r, pos: position() }); };
/** Lässt sich das Gerät, auf dem es gerade spielt, von hier aus lauter und leiser machen? iPhones erlauben das nicht. */
export const canVolume = () => here() || T.an() ? !IS_IOS : !player.device || (!player.device.fix && !mute.has(player.device.id));
/** Beim Ziehen kommen viele Werte: es ist immer nur ein Befehl unterwegs, danach geht der neueste raus. */
export function volume(v) {
  v = Math.max(0, Math.min(100, Math.round(v))); player.vol = v; if (v) loud = v; volAt = Date.now();
  if (here() || T.an() || !player.device) { mine = v; localStorage.setItem('pk.vol', v); T.laut(v); notify(); return sdk?.setVolume(v / 100); }
  volWant = v; notify();
  return volRun ||= (async () => {
    const id = player.device.id;
    try { while (volWant !== null) { const n = volWant; volWant = null; await api(`/me/player/volume?volume_percent=${n}&device_id=${id}`, { method: 'PUT' }); volAt = Date.now(); if (volWant !== null) await sleep(300); } }
    catch (e) { volWant = null; volAt = 0; if (e.status !== 403) throw e; mute.add(id); notify(); throw new Error(`„${player.device?.name || 'Dieses Gerät'}“ lässt sich nur direkt am Gerät lauter und leiser stellen.`); }
    finally { volRun = null; }
  })();
}
export const louder = d => volume(player.vol + d);
export const muteToggle = () => volume(player.vol ? 0 : loud);
