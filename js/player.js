import { IS_IOS, IS_APP } from './config.js';
import { api, token, loggedIn } from './spotify.js';
import { sleep, toast } from './util.js';

export const player = { track: null, playing: false, pos: 0, at: 0, shuffle: false, repeat: 'off', device: null, vol: 60, context: null };
let due = 0, sdk, sdkId, notify = () => {}, timer;
const REPEAT = ['off', 'context', 'track'];
export const position = () => Math.min(player.track?.ms || 0, player.pos + (player.playing ? Date.now() - player.at : 0));
export const here = () => !!sdkId && player.device?.id === sdkId;
const update = o => { Object.assign(player, o, { at: Date.now() }); notify(); };
const slim = t => t && ({ uri: t.uri, name: t.name, ms: t.duration_ms, artists: (t.artists || []).map(a => ({ id: a.id || a.uri?.split(':')[2], name: a.name })), album: { id: t.album?.id || t.album?.uri?.split(':')[2], name: t.album?.name || '' }, img: t.album?.images?.[0]?.url || t.images?.[0]?.url || '' });

export function initPlayer(cb) {
  notify = cb;
  poll();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  if (IS_IOS || IS_APP) return; // dort spielt die Spotify-App im Hintergrund, wir steuern sie fern
  window.onSpotifyWebPlaybackSDKReady = () => {
    sdk = new Spotify.Player({ name: 'Plattenkiste', getOAuthToken: ok => token().then(ok).catch(() => {}), volume: player.vol / 100 });
    sdk.addListener('ready', ({ device_id }) => { sdkId = device_id; notify(); });
    sdk.addListener('not_ready', () => { sdkId = null; notify(); });
    sdk.addListener('player_state_changed', s => {
      if (!s) { if (here()) poll(); return; }
      update({ track: slim(s.track_window.current_track), playing: !s.paused, pos: s.position, shuffle: s.shuffle, repeat: REPEAT[s.repeat_mode], context: s.context?.uri, device: { id: sdkId, name: 'Dieser Mac' } });
    });
    sdk.addListener('account_error', () => toast('Abspielen geht nur mit Spotify Premium.'));
    sdk.addListener('initialization_error', () => toast('Dieser Browser unterstützt den Player nicht. Die Spotify-App lässt sich trotzdem steuern.'));
    sdk.addListener('authentication_error', ({ message }) => console.warn(message));
    sdk.connect();
  };
  const s = document.createElement('script'); s.src = 'https://sdk.scdn.co/spotify-player.js'; document.head.append(s);
}

async function refresh() {
  const s = await api('/me/player');
  if (!s) { if (!here() || !player.playing) update({ playing: false, device: null }); return; }
  update({ track: slim(s.item) || player.track, playing: s.is_playing, pos: s.progress_ms || 0, shuffle: s.shuffle_state, repeat: s.repeat_state, context: s.context?.uri, vol: s.device?.volume_percent ?? player.vol, device: s.device && { id: s.device.id, name: s.device.id === sdkId ? 'Dieser Mac' : s.device.name } });
}
async function poll() {
  clearTimeout(timer);
  if (!loggedIn()) return;
  let wait = player.playing ? 5000 : 20000;
  if ((!document.hidden || IS_APP) && !here()) { try { await refresh(); } catch (e) { if (e.auth) return; wait = 60000; } }
  clearTimeout(timer);
  // Im Hintergrund sparsam: erst wieder zum Titelende nachfragen, spätestens nach 30 Sekunden
  if (document.hidden && wait === 5000) wait = Math.min(30000, Math.max(2000, (player.track?.ms || 0) - position() + 1200));
  due = Date.now() + wait;
  timer = setTimeout(poll, wait);
}
// Die Mac-App tickt von außen, weil macOS Timer in verdeckten Fenstern bremst
window.pkTick = () => { if (due && Date.now() > due + 500) { due = 0; poll(); } };

export async function devices() { return (await api('/me/player/devices')).devices.filter(d => d.id && !d.is_restricted).map(d => ({ ...d, name: d.id === sdkId ? 'Dieser Mac' : d.name })); }
export async function transfer(id) { sdk?.activateElement?.(); await api('/me/player', { method: 'PUT', body: { device_ids: [id], play: player.playing } }); await sleep(600); await refresh(); poll(); }

async function target() {
  if (player.device?.id) return player.device.id;
  if (sdkId) return sdkId;
  const pick = d => (d.find(x => x.is_active) || d.find(x => x.type === (IS_APP ? 'Computer' : IS_IOS ? 'Smartphone' : '')) || (!IS_APP && d[0]))?.id;
  let id = pick(await devices());
  if (!id && IS_APP && await window.webkit.messageHandlers.pk.postMessage({ cmd: 'spotify' })) {
    toast('Spotify startet im Hintergrund …');
    for (let i = 0; i < 10 && !id; i++) { await sleep(1500); id = pick(await devices()); }
  }
  return id;
}

/** Spielt eine feste Titelliste (für smarte Crates) */
export const playList = uris => play(null, { uris: uris.slice(0, 500) });

/** ctx: spotify:album:… / spotify:playlist:…  uri: Starttitel */
export async function play(ctx, { uri, uris, shuffle, again } = {}) {
  sdk?.activateElement?.();
  const open = () => { toast('Spotify wird geöffnet. Danach steuerst du alles von hier.'); location.href = uri || ctx || uris[0]; };
  try {
    const id = await target();
    if (!id) return open();
    const q = '?device_id=' + id;
    if (shuffle !== undefined && shuffle !== player.shuffle) await api(`/me/player/shuffle?state=${shuffle}&device_id=${id}`, { method: 'PUT' }).catch(() => {});
    await api('/me/player/play' + q, { method: 'PUT', body: uris ? { uris } : { context_uri: ctx, ...(uri && { offset: { uri } }) } });
    if (shuffle !== undefined) player.shuffle = shuffle;
    await sleep(600); if (!here()) { await refresh(); poll(); }
  } catch (e) {
    if (e.status === 404) { player.device = null; return again ? open() : play(ctx, { uri, uris, shuffle, again: true }); }
    throw e;
  }
}
async function cmd(path, method, viaSdk, optimistic) {
  if (here() && viaSdk) return viaSdk();
  if (optimistic) update(optimistic);
  try { await api(path, { method }); } finally { await sleep(400); await refresh().catch(() => {}); poll(); }
}
export const toggle = () => { sdk?.activateElement?.(); return player.playing ? cmd('/me/player/pause', 'PUT', () => sdk.pause(), { playing: false, pos: position() }) : cmd('/me/player/play', 'PUT', () => sdk.resume(), { playing: true }); };
export const next = () => cmd('/me/player/next', 'POST', () => sdk.nextTrack());
export const prev = () => cmd('/me/player/previous', 'POST', () => sdk.previousTrack());
export const seek = ms => cmd('/me/player/seek?position_ms=' + Math.round(ms), 'PUT', () => sdk.seek(Math.round(ms)), { pos: ms });
export const setShuffle = () => cmd('/me/player/shuffle?state=' + !player.shuffle, 'PUT', null, { shuffle: !player.shuffle, pos: position() });
export const setRepeat = () => { const r = REPEAT[(REPEAT.indexOf(player.repeat) + 1) % 3]; return cmd('/me/player/repeat?state=' + r, 'PUT', null, { repeat: r, pos: position() }); };
export const volume = v => { player.vol = v; return here() ? sdk.setVolume(v / 100) : api('/me/player/volume?volume_percent=' + v, { method: 'PUT' }); };
