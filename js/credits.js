// Wer steckt hinter einem Album? Musiker, Produktion und Samples aus MusicBrainz, und was eine Person sonst noch gemacht hat. Kostet bei Spotify nichts.
import { mb, uuid, rgId, rgCover, artistEntry } from './catalog.js';
import { connected, discogsCredits, discogsWorks } from './own.js';
import { bare, twin, who } from './shard.js';
import { db } from './util.js';

const quote = s => String(s).replace(/["\\]/g, ' ');
let store; const jobs = new Map(), load = async () => store ||= await db.get('credits').catch(() => null) || {}; load();
const keep = () => { Object.entries(store).sort((a, b) => b[1].t - a[1].t).slice(250).forEach(([k]) => delete store[k]); return db.set('credits', store).catch(() => {}); };
export const cachedCredits = a => store?.[a.id] || null;
export const cachedWorks = id => store?.['p' + id] || null;

const ROLE = { 'lead vocals': 'Gesang', vocal: 'Gesang', vocals: 'Gesang', 'background vocals': 'Hintergrundgesang', 'spoken vocals': 'Sprechstimme', 'choir vocals': 'Chor', guitar: 'Gitarre', 'electric guitar': 'E-Gitarre', 'acoustic guitar': 'Akustikgitarre', 'steel guitar': 'Steel-Gitarre', 'pedal steel guitar': 'Pedal-Steel', 'bass guitar': 'Bass', 'electric bass guitar': 'Bass', bass: 'Bass', 'double bass': 'Kontrabass', 'acoustic bass guitar': 'Akustikbass', drums: 'Schlagzeug', 'drums (drum set)': 'Schlagzeug', 'drum machine': 'Drumcomputer', percussion: 'Percussion', piano: 'Klavier', keyboard: 'Keyboard', 'electric piano': 'E-Piano', 'Rhodes piano': 'Rhodes', organ: 'Orgel', 'Hammond organ': 'Hammondorgel', synthesizer: 'Synthesizer', trumpet: 'Trompete', flugelhorn: 'Flügelhorn', trombone: 'Posaune', saxophone: 'Saxofon', 'tenor saxophone': 'Tenorsaxofon', 'alto saxophone': 'Altsaxofon', 'soprano saxophone': 'Sopransaxofon', 'baritone saxophone': 'Baritonsaxofon', clarinet: 'Klarinette', flute: 'Flöte', violin: 'Geige', viola: 'Bratsche', cello: 'Cello', strings: 'Streicher', harp: 'Harfe', harmonica: 'Mundharmonika', accordion: 'Akkordeon', banjo: 'Banjo', mandolin: 'Mandoline', vibraphone: 'Vibrafon', congas: 'Congas', 'handclaps': 'Klatschen', turntable: 'Plattenspieler', horn: 'Horn', tuba: 'Tuba', 'brass': 'Bläser', instrument: 'Instrumente', performer: 'Mitwirkung', theremin: 'Theremin', brushes: 'Schlagzeug', timpani: 'Pauken', tambourine: 'Tamburin', shaker: 'Shaker', cymbals: 'Becken', 'snare drum': 'Snare', bongos: 'Bongos', marimba: 'Marimba', xylophone: 'Xylofon', glockenspiel: 'Glockenspiel', oboe: 'Oboe', bassoon: 'Fagott', 'bass clarinet': 'Bassklarinette', 'French horn': 'Waldhorn', recorder: 'Blockflöte', whistle: 'Pfeife', ukulele: 'Ukulele', sitar: 'Sitar', kora: 'Kora', lute: 'Laute', 'slide guitar': 'Slide-Gitarre', 'twelve-string guitar': 'Zwölfsaitige Gitarre', 'baritone guitar': 'Baritongitarre', wurlitzer: 'Wurlitzer', Wurlitzer: 'Wurlitzer', clavinet: 'Clavinet', harpsichord: 'Cembalo', mellotron: 'Mellotron', 'Moog synthesizer': 'Moog', 'bass synthesizer': 'Bass-Synthesizer', sampler: 'Sampler', electronics: 'Elektronik', 'electronic instruments': 'Elektronik', 'vocoder': 'Vocoder', gong: 'Gong', triangle: 'Triangel', cowbell: 'Kuhglocke',
  producer: 'Produktion', 'co-producer': 'Produktion', engineer: 'Aufnahme', recording: 'Aufnahme', mix: 'Mischung', programming: 'Programmierung', arranger: 'Arrangement', 'instrument arranger': 'Arrangement', 'vocal arranger': 'Arrangement', orchestrator: 'Arrangement', conductor: 'Leitung', remixer: 'Remix', 'performing orchestra': 'Orchester', composer: 'Komposition', writer: 'Songwriting', lyricist: 'Text' };
const SKIP = /photography|design|art direction|graphic|booklet|liner|legal|misc|mastering|phonographic|copyright|artists and repertoire|publish|editor|balance|illustration|video|creative|compiler|DJ-mix|previous attribution|translator|librettist|tribute/i;
const PLAY = r => ['instrument', 'vocal', 'performer', 'performing orchestra'].includes(r.type);
const roles = r => (PLAY(r) && r.attributes?.length ? r.attributes.filter(x => !['additional', 'guest', 'solo', 'minor', 'membranophone', 'other instruments'].includes(x)) : []).concat(PLAY(r) && r.attributes?.length ? [] : [r.type]).map(x => ROLE[x] || x[0].toUpperCase() + x.slice(1));

export const rolesOf = r => SKIP.test(r.type) ? [] : roles(r);
// Discogs schreibt Aufgaben anders: „Written-By“, „Guitar [Lead]“, „Mixed By, Producer“
const DROLE = { 'produced by': 'Produktion', 'co-producer': 'Produktion', 'mixed by': 'Mischung', 'recorded by': 'Aufnahme', 'written-by': 'Songwriting', 'written by': 'Songwriting', 'lyrics by': 'Text', 'arranged by': 'Arrangement', 'composed by': 'Komposition', 'music by': 'Komposition', 'performer': 'Mitwirkung', 'featuring': 'Gast', 'remix': 'Remix', 'backing vocals': 'Hintergrundgesang', 'voice': 'Gesang', 'programmed by': 'Programmierung', 'conductor': 'Leitung', 'double bass': 'Kontrabass', 'acoustic bass': 'Kontrabass', 'electric bass': 'Bass', keyboards: 'Keyboard', sax: 'Saxofon', 'drum programming': 'Drumcomputer', turntables: 'Plattenspieler', scratches: 'Plattenspieler' };
const DSKIP = /master|lacquer|design|photo|art|liner|layout|illustrat|executive|manage|a&r|coordinat|legal|press|cut|compiled|translat|other|film|sleeve|edited|assistant|typograph|painting|supervis/i;
const droles = s => s.split(',').map(x => x.replace(/\[.*?\]/g, '').trim().toLowerCase()).filter(x => x && (!DSKIP.test(x) || /^arrang/.test(x))).map(x => DROLE[x] || ROLE[x] || x[0].toUpperCase() + x.slice(1));
const BEHIND = new Set(['Produktion', 'Mischung', 'Aufnahme', 'Songwriting', 'Text', 'Arrangement', 'Komposition', 'Remix', 'Programmierung']);
/** Kennt MusicBrainz niemanden, steht es oft bei Discogs. Nur mit eigener Anmeldung dort. */
async function viaDiscogs(a) {
  const name = a.artists[0]?.name || '', m = new Map(); for (const p of await discogsCredits(/^various/i.test(name) ? '' : name, a.name.replace(/\s*[([].*$/, '') || a.name)) { const l = droles(p.role); if (!p.id || !l.length) continue; const e = m.get(p.id) || m.set(p.id, { id: 'd' + p.id, name: p.name, r: new Set(), n: 0, p: 0 }).get(p.id); l.forEach(x => { e.r.add(x); if (!BEHIND.has(x)) e.p = 1; }); e.n += p.all ? 99 : 1; }
  return [...m.values()].map(x => ({ ...x, r: [...x.r].slice(0, 5) })).sort((x, y) => y.p - x.p || y.n - x.n).slice(0, 60);
}
/** MusicBrainz-Nummer eines Albums: bekannt, aus dem eigenen Katalog oder gesucht. null, wenn niemand antwortet, '' wenn unbekannt */
async function groupOf(a) {
  if (a.rg) return uuid(a.rg); if (/^rg/.test(a.id)) return uuid(a.id.slice(2));
  const name = a.artists[0]?.name || '', e = await artistEntry(name).catch(() => null), x = e?.albums.find(y => twin(y.name) === twin(a.name)); if (x) return uuid(x.rg);
  const d = await mb('release-group?' + new URLSearchParams({ query: `releasegroup:"${quote(a.name.replace(/\s*[([].*$/, '') || a.name)}" AND artist:"${quote(name)}"`, limit: 8 }), 5); if (!d) return null;
  return (d['release-groups'] || []).find(r => twin(r.title) === twin(a.name) && (r['artist-credit'] || []).some(c => who(c.name) === who(name) || who(c.artist?.name || '') === who(name)))?.id || '';
}
async function build(a) {
  const rg = await groupOf(a); if (rg === null) return null; if (!rg) return { people: [], from: [], by: [] };
  const l = (await mb(`release?release-group=${rg}&inc=media&limit=100`, 6))?.releases; if (!l) return null;
  const size = r => (r.media || []).reduce((n, m) => n + (m['track-count'] || 0), 0), good = l.filter(r => size(r)).sort((x, y) => (y.status === 'Official') - (x.status === 'Official') || Math.abs(size(x) - (a.total || size(x))) - Math.abs(size(y) - (a.total || size(y))) || (x.date || '9').localeCompare(y.date || '9'));
  if (!good.length) return { people: [], from: [], by: [] };
  const d = await mb(`release/${good[0].id}?inc=recordings+artist-rels+recording-rels+recording-level-rels+work-rels+work-level-rels+artist-credits`, 6); if (!d) return null;
  const m = new Map(), band = new Set((d['artist-credit'] || []).map(c => c.artist.id)), from = [], by = [], seen = new Set();
  const up = (r, k) => { if (!r.artist || SKIP.test(r.type) || r.artist.name === '[unknown]' || r.artist.name === '[traditional]') return; const e = m.get(r.artist.id) || m.set(r.artist.id, { id: r.artist.id, name: r.artist.name, r: new Set(), n: new Set(), p: 0 }).get(r.artist.id); roles(r).forEach(x => e.r.add(x)); e.n.add(k); if (PLAY(r)) e.p = 1; };
  (d.relations || []).forEach(r => up(r, '*'));
  for (const q of d.media || []) for (const t of q.tracks || []) for (const r of t.recording?.relations || []) {
    up(r, t.id); (r.work?.relations || []).forEach(x => up(x, t.id));
    if (r.type !== 'samples material' || !r.recording) continue; const y = r.recording, artist = (y['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join(''), k = r.direction + t.title + artist + y.title.slice(0, 12);
    if (!seen.has(k)) { seen.add(k); (r.direction === 'forward' ? from : by).push({ t: t.title, title: y.title, artist, rec: y.id }); }
  }
  const people = [...m.values()].filter(x => !band.has(x.id) || x.p).map(x => ({ id: x.id, name: x.name, r: [...x.r].slice(0, 5), n: x.n.has('*') ? 99 : x.n.size, p: x.p })).sort((x, y) => y.p - x.p || y.n - x.n || x.name.localeCompare(y.name)).slice(0, 60);
  return { people, from: from.slice(0, 40), by: by.slice(0, 40) };
}
const job = (k, f) => { if (!jobs.has(k)) jobs.set(k, f().catch(() => null).finally(() => jobs.delete(k))); return jobs.get(k); };
/** { people: [{ id, name, r: Aufgaben, p: spielt mit }], from: gesampelte Stücke, by: wer dieses Album gesampelt hat }, null bei Störung */
export async function credits(a) {
  await load(); const old = store[a.id]; if (old && old.t > Date.now() - (old.people.length ? 90 : 7) * 864e5 && (old.people.length || old.dg || !connected())) return old;
  return job(a.id, async () => { const x = await build(a), dg = connected() && !x?.people.length; if (dg) { const l = await viaDiscogs(a).catch(() => null); if (l?.length) store[a.id] = { from: [], by: [], ...x, people: l, dg: 1, t: Date.now() }; else if (l && x) store[a.id] = { ...x, dg: 1, t: Date.now() }; else return old || x; await keep(); return store[a.id]; } if (!x) return old || null; store[a.id] = { ...x, t: Date.now() }; await keep(); return store[a.id]; });
}
export const recMeta = ids => meta(ids);
const meta = async ids => { const r = await fetch('https://api.listenbrainz.org/1/metadata/recording/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recording_mbids: ids, inc: 'artist release' }), signal: AbortSignal.timeout(25000) }).catch(() => null); return r?.ok ? r.json().catch(() => null) : null; };
/** Alben, auf denen jemand mitgewirkt hat, die mit den meisten Stücken zuerst. null bei Störung */
export const works = id => job('p' + id, async () => {
  await load(); const old = store['p' + id]; if (old && old.t > Date.now() - 60 * 864e5) return old;
  if (id[0] === 'd') {
    const l = await discogsWorks(id.slice(1)), m = new Map(); for (const x of l) { if (x.role === 'Main' || /^(TrackAppearance|UnofficialRelease)$/.test(x.role)) continue; const r = droles(x.role), k = who(x.artist) + '|' + twin(x.title); if (!r.length && x.role !== 'Appearance') continue; const e = m.get(k) || m.set(k, { rg: '', title: x.title, artist: x.artist, year: x.year, img: x.img, n: 2, r: new Set() }).get(k); r.forEach(y => e.r.add(y)); if (x.year && (!e.year || x.year < e.year)) e.year = x.year; }
    store['p' + id] = { t: Date.now(), name: '', r: [], l: [...m.values()].slice(0, 80).map(x => ({ ...x, r: [...x.r].slice(0, 3) })), total: 0, dg: 1 }; await keep(); return store['p' + id];
  }
  const d = await mb(`artist/${id}?inc=recording-rels`, 6); if (!d) return old || null;
  const rec = new Map(); (d.relations || []).filter(r => r.recording && !SKIP.test(r.type)).forEach(r => { const s = rec.get(r.recording.id) || rec.set(r.recording.id, new Set()).get(r.recording.id); roles(r).forEach(x => s.add(x)); });
  // Wer auf Tausenden Stücken spielt, wird gleichmäßig verteilt angesehen
  const all = [...rec.keys()], step = Math.max(1, all.length / 1200), ids = Array.from({ length: Math.min(all.length, 1200) }, (_, i) => all[Math.floor(i * step)]), part = []; for (let i = 0; i < ids.length; i += 200) part.push(ids.slice(i, i + 200));
  const got = []; for (let i = 0; i < part.length; i += 3) got.push(...await Promise.all(part.slice(i, i + 3).map(meta))); if (part.length && !got.some(Boolean)) return old || null;
  const m = new Map(); for (const [k, x] of got.flatMap(x => Object.entries(x || {}))) { const r = x.release; if (!r?.release_group_mbid || /^various artists$/i.test(r.album_artist_name || '')) continue; const e = m.get(r.release_group_mbid) || m.set(r.release_group_mbid, { rg: rgId(r.release_group_mbid).slice(2), title: r.name, artist: r.album_artist_name || x.artist?.name || '', year: r.year || 0, img: rgCover(r.release_group_mbid), n: 0, r: new Set() }).get(r.release_group_mbid); e.n++; rec.get(k)?.forEach(y => e.r.add(y)); }
  const l = [...m.values()].sort((x, y) => y.n - x.n || y.year - x.year).slice(0, 80).map(x => ({ ...x, r: [...x.r].slice(0, 3) })), count = new Map(); rec.forEach(s => s.forEach(x => count.set(x, (count.get(x) || 0) + 1)));
  store['p' + id] = { t: Date.now(), name: d.name, r: [...count].sort((x, y) => y[1] - x[1]).slice(0, 5).map(x => x[0]), l, total: all.length }; await keep(); return store['p' + id];
});
/** Album zu einem gesampelten Stück */
export async function albumOfRec(rec) { const r = (await meta([rec]))?.[rec]?.release; return r?.release_group_mbid ? rgId(r.release_group_mbid) : ''; }
