// Baut data/sender.json aus einer Senderliste: node tools/build-sender.mjs <radios.json>
// Fragt jeden Sender einmal so ab, wie es ein Browser täte: Kommt Ton? Und welcher Weg liefert von hier aus lesbar den laufenden Titel?
// Wege: at Airtime, rc radio.co, ra RadioCult, az AzuraCast, nts, kexp, rf Radio France, ic Icecast-Status, sc Shoutcast, i Titel im Tonstrom (ICY)
import { readFileSync, writeFileSync } from 'node:fs';
const O = 'https://ayoshakorter-sys.github.io', UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 Plattenkiste/3.6', Origin: O };
const ERSATZ = { kexp: 'https://kexp.streamguys1.com/kexp160.aac' };
const src = JSON.parse(readFileSync(process.argv[2], 'utf8')).stations.map(s => ({ ...s, url: ERSATZ[s.id] || s.url })), NOT = new Set(['cri-thf-radio', 'cri-best-frequencies-forever-bfffm', // doppelt
  // im Verzeichnis mit dem Strom eines fremden Senders verknüpft
  'cri-lower-grand-radio', 'cri-radio-bollwerk', 'cri-radio-cazimi', 'cri-radio-papesse', 'cri-rmr-radio', 'cri-summer-camp-radio', 'cri-vers-libre', 'cri-western-front']), CC = { UK: 'GB', FX: 'FR', EN: 'GB' };
const clean = u => { const z = u.match(/^https:\/\/stream-\d+\.zeno\.fm\/(\w+)/); if (z) return 'https://stream.zeno.fm/' + z[1]; const x = new URL(u); for (const k of ['rj-ttl', 'rj-tok', '_ga', '_gl', '_ic2', 'cache', 'ver', 't302', 'icy', 'zt', 'aw_0_1st.playerid', 'ar-distributor']) x.searchParams.delete(k); return x.href; };
const open = r => { const a = r.headers.get('access-control-allow-origin'); return a === '*' || a === O; };
const json = async u => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(9000) }); return r.ok && open(r) ? r.json() : null; };
/** Ton: Status, Art und die ersten Bytes. Mit icy: steht ein Titel darin? */
async function sound(u, icy) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), icy ? 11000 : 9000);
  try {
    const r = await fetch(u, { headers: { ...UA, ...(icy && { 'Icy-MetaData': '1' }) }, signal: c.signal }), type = r.headers.get('content-type') || '', out = { ok: r.ok, type, cors: open(r), n: 0 };
    if (!r.ok || !r.body) return out; let s = ''; const rd = r.body.getReader();
    while (out.n < (icy ? 2e5 : 2000)) { const { done, value } = await rd.read(); if (done) break; out.n += value.length; if (icy) { s = (s + Buffer.from(value).toString('latin1')).slice(-60000); const m = /StreamTitle='([\s\S]*?)';/.exec(s); if (m) { out.title = Buffer.from(m[1], 'latin1').toString('utf8'); break; } } }
    return out;
  } catch (e) { return { ok: false, err: e.name, n: 0 }; } finally { clearTimeout(t); c.abort(); }
}
const preflight = async u => { try { const r = await fetch(u, { method: 'OPTIONS', headers: { ...UA, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'icy-metadata' }, signal: AbortSignal.timeout(8000) }); await r.body?.cancel(); const h = (r.headers.get('access-control-allow-headers') || '').toLowerCase(); return r.ok && open(r) && (h === '*' || h.includes('icy-metadata')); } catch { return false; } };
async function ways(st, u) {
  const t = st.meta?.type, m = [];
  if (t === 'nts') return ['nts:' + st.meta.channel]; if (t === 'kexp') return ['kexp']; if (t === 'radiofrance') return ['rf:' + st.meta.id];
  if (t === 'azuracast') return [`az:${new URL(st.meta.host).host}/${st.meta.station}`];
  let x;
  if (x = u.match(/^https:\/\/([\w-]+)\.out\.airtime\.pro/)) { if (await json(`https://${x[1]}.airtime.pro/api/live-info-v2`).catch(() => 0)) m.push('at:' + x[1]); }
  else if (x = u.match(/radio\.co\/(s\w+)/)) { if (await json(`https://public.radio.co/stations/${x[1]}/status`).catch(() => 0)) m.push('rc:' + x[1]); }
  else if (x = u.match(/^https:\/\/([\w-]+)\.radiocult\.fm/)) { if (await json(`https://api.radiocult.fm/api/station/${x[1]}/schedule/live`).catch(() => 0)) m.push('ra:' + x[1]); }
  return m;
}
async function test(st) {
  const u = clean(st.url); let a = await sound(u); if (!a.ok || !a.n) a = await sound(u); // zweiter Versuch
  const m = await ways(st, u); let title = '';
  if (a.ok && !st.hls && !m.some(x => /^(nts|kexp|rf|az)/.test(x))) {
    if (await preflight(u)) { const i = await sound(u, true); if (i.title !== undefined && i.cors) { m.push('i'); title = i.title; } }
    if (!m.includes('i') && !/radiocult|airtime|radio\.co/.test(u)) { const p = new URL(u), s = await json(p.origin + '/status-json.xsl').catch(() => 0), l = [s?.icestats?.source || []].flat(), e = l.find(k => { try { return new URL(k.listenurl, p.origin).pathname === p.pathname; } catch { return false; } }); if (e) { m.push('ic'); title = e.title || ''; } }
  }
  return { st, u, a, m, title };
}
const todo = src.filter(s => !NOT.has(s.id)), out = []; let at = 0;
await Promise.all(Array.from({ length: 28 }, async () => { while (at < todo.length) { const s = todo[at++]; out.push(await test(s)); } }));
const reg = s => s.city === 'Berlin' ? 'b' : s.region === 'Germany' || s.country === 'DE' ? 'd' : { Europe: 'e', Africa: 'a' }[s.region] || (s.region === 'THF' ? 'b' : 'w');
const good = out.filter(x => x.a.ok && x.a.n && !/text\/html/.test(x.a.type)), bad = out.filter(x => !good.includes(x));
const list = good.map(({ st, u, m }) => ({ i: st.id, n: st.name.replace(/\s+/g, ' ').trim(), o: st.city, l: CC[st.country] || st.country, r: reg(st), u, f: st.color, ...(st.logo && { b: st.logo }), ...((st.hls || /\.m3u8/.test(u)) && { h: 1 }), ...(m.length && { m }) })).sort((a, b) => a.n.localeCompare(b.n, 'de', { sensitivity: 'base' }));
writeFileSync('data/sender.json', '[\n' + list.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
if (process.env.LOG) writeFileSync(process.env.LOG, JSON.stringify(out.map(x => ({ i: x.st.id, u: x.u, a: x.a, m: x.m, t: x.title })), null, 1));
const c = {}; list.forEach(x => (x.m || ['-']).forEach(k => { c[k.split(':')[0]] = (c[k.split(':')[0]] || 0) + 1; }));
console.log(list.length, 'Sender,', bad.length, 'ohne Ton:', bad.map(x => `${x.st.id} (${x.a.status || x.a.err || x.a.type || '?'})`).join(', ')); console.log(c);
