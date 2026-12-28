// Baut data/s/*.txt: zu Künstler und Album die Spotify-Nummer, damit die App Spotify nie danach suchen muss.
// Läuft bei GitHub (.github/workflows/nummern.yml), weil die Quellen zusammen rund 18 GB groß sind.
// Quellen: MusicBrainz-Abzug (CC0) und „Playlist2vec: Spotify Million Playlist Dataset“, Zenodo 5002584 (CC BY 4.0, Stand 2020).
// Aufruf: node tools/build-nummern.mjs <Ordner mit den MusicBrainz-Tabellen> <Anfang von spotifydbdumpshare.sql>
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import readline from 'node:readline';
import { bare, numShard, twin } from '../js/shard.js';
const [MB, SQL] = process.argv.slice(2), t0 = Date.now(), say = (...x) => console.log(Math.round((Date.now() - t0) / 1000) + ' s', ...x);
const rows = async (name, f) => { const p = `${MB}/${name}`; if (!existsSync(p)) throw Error('Tabelle fehlt: ' + p); let n = 0; for await (const l of readline.createInterface({ input: createReadStream(p, { highWaterMark: 1 << 20 }), crlfDelay: Infinity })) { f(l.split('\t')); n++; } say(name, n); };

/** Künstler → { id, albums: Titel ohne Ausgabe-Zusatz → [[Nummer, Titelzahl, Güte]] } */
const out = new Map();
const VA = /^(various( artists)?|verschiedene interpreten|va)$/i;
const slot = who => { const k = VA.test(who) ? 'various artists' : bare(who); if (!k) return null; let e = out.get(k); if (!e) out.set(k, e = { id: '', albums: new Map() }); return e; };
let kept = 0;
function add(who, title, id, count, rank) {
  const e = slot(who), t = twin(title); if (!e || !t || t.length > 90) return;
  const l = e.albums.get(t) || []; if (l.some(x => x[0] === id || (x[1] === count && count) || (!count && l.length))) return;
  if (l.length < 3) { l.push([id, count, rank]); e.albums.set(t, l); kept++; }
}
if (MB && MB !== '-') {
  const album = new Map(), artist = new Map(); // Adresse → Spotify-Nummer
  await rows('url', c => { const m = c[2]?.match(/open\.spotify\.com\/(?:intl-\w+\/)?(album|artist)\/(\w{22})/); if (m) (m[1] === 'album' ? album : artist).set(+c[0], m[2]); });
  say('Links', album.size, 'Alben', artist.size, 'Künstler');
  const rel = new Map(); await rows('l_release_url', c => { const s = album.get(+c[3]); if (s) { const l = rel.get(+c[2]); l ? l.push(s) : rel.set(+c[2], [s]); } });
  const who = new Map(); await rows('l_artist_url', c => { const s = artist.get(+c[3]); if (s && !who.has(+c[2])) who.set(+c[2], s); });
  const size = new Map(); await rows('medium', c => { const r = +c[1]; if (rel.has(r)) size.set(r, (size.get(r) || 0) + (+c[7] || 0)); });
  const hit = [], credits = new Set(); await rows('release', c => { const r = +c[0]; if (rel.has(r)) { hit.push([r, c[2], +c[3]]); credits.add(+c[3]); } });
  const first = new Map(), full = new Map(); await rows('artist_credit', c => { if (credits.has(+c[0])) full.set(+c[0], c[1]); }); await rows('artist_credit_name', c => { if (credits.has(+c[0]) && +c[1] === 0) first.set(+c[0], [+c[2], c[3]]); });
  for (const [r, name, ac] of hit.sort((a, b) => a[1].length - b[1].length)) for (const s of rel.get(r)) for (const n of new Set([full.get(ac), first.get(ac)?.[1]])) if (n) add(n, name, s, size.get(r) || 0, 2);
  const need = new Set(who.keys()); await rows('artist', c => { if (need.has(+c[0])) { const e = slot(c[2]); if (e && !e.id) e.id = who.get(+c[0]); } });
  say('MusicBrainz fertig', out.size, 'Künstler', kept, 'Alben');
}
if (SQL && existsSync(SQL)) {
  // Ausgeschnittene Texte halten in Node die ganze, mehrere MB lange Zeile fest. Eigene Kopien brauchen nur, was übrig bleibt; Nummern gibt es je einmal.
  const own = s => Buffer.from(s).toString(), pool = new Map(), num = s => { let x = pool.get(s); if (!x) { x = own(s); pool.set(x, x); } return x; };
  const S = `'((?:[^'\\\\]|\\\\.)*)'`, N = `(?:NULL|${S})`, un = s => own((s || '').replace(/\\(.)/g, '$1')), good = s => s && !/\?\?/.test(s);
  const A = new RegExp(`\\('(\\w{22})',${N},`, 'g'), T = new RegExp(`\\('(\\w{22})',${N},(?:\\d+|NULL),(?:[\\d.e-]+|NULL),${N},${N},${N},'(\\w{22})'\\)`, 'g'), TA = /\('(\w{22})','(\w{22})'\)/g;
  const albums = new Map(), names = new Map(), of = new Map(), votes = new Map(); let left = '';
  const eat = l => {
    const t = l.match(/^INSERT INTO `(\w+)`/)?.[1]; if (!t) return true;
    if (t === 'album') for (const m of l.matchAll(A)) albums.set(num(m[1]), un(m[2])); else if (t === 'artist') for (const m of l.matchAll(A)) names.set(num(m[1]), un(m[2]));
    else if (t === 'track') for (const m of l.matchAll(T)) of.set(own(m[1]), [num(m[6]), own(bare(un(m[2])))]);
    else if (t === 'track_artist1') for (const m of l.matchAll(TA)) { const x = of.get(m[1]); if (!x) continue; let v = votes.get(x[0]); if (!v) votes.set(x[0], v = { n: 0, one: x[1], w: new Map() }); v.n++; v.w.set(num(m[2]), (v.w.get(m[2]) || 0) + 1); }
    else if (t === 'track_playlist1') return false; return true;
  };
  for await (const b of createReadStream(SQL, { encoding: 'utf8', highWaterMark: 1 << 22 })) { const l = (left + b).split('\n'); left = l.pop(); if (!l.every(eat)) break; }
  const tracks = of.size; of.clear(); pool.clear();
  say('Datensatz', albums.size, 'Alben', names.size, 'Künstler', tracks, 'Titel', votes.size, 'mit Künstler');
  let single = 0;
  for (const [id, v] of votes) {
    const name = albums.get(id); if (!good(name)) continue; const [top, n] = [...v.w].sort((a, b) => b[1] - a[1])[0], who = n * 2 >= v.n || v.w.size < 3 ? names.get(top) : ''; if (!good(who) || VA.test(who)) continue; // Sampler nur aus MusicBrainz
    if (v.n === 1 && bare(name) === v.one) { single++; continue; } // einzelne Songs brauchen wir nicht
    add(who, name, id, 0, 1); const e = slot(who); if (e && !e.id) e.id = top;
  }
  say('ohne', single, 'Singles, Speicher', Math.round(process.memoryUsage().heapTotal / 1e6), 'MB');
}
// Je Künstler ein Absatz: erste Zeile Name und Künstler-Nummer, danach „Nummer Titelzahl Titel“
const files = new Map(); let n = 0;
for (const [k, e] of out) { if (!e.albums.size && !e.id) continue; const s = numShard(k), l = [`#${k}\t${e.id}`]; for (const [t, a] of e.albums) for (const [id, c] of a) { l.push(`${id}${c || ''} ${t}`); n++; } const f = files.get(s); f ? f.push(l.join('\n')) : files.set(s, [l.join('\n')]); }
if (n < 1000 && !process.env.TEST) throw Error('Zu wenig gefunden, nichts geschrieben');
const dir = process.env.OUT || new URL('../data/s/', import.meta.url).pathname; await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
let size = 0, big = 0; for (const [s, l] of files) { const t = l.sort().join('\n') + '\n', b = Buffer.byteLength(t); size += b; big = Math.max(big, b); await writeFile(`${dir}/${s}.txt`, t); }
say('Fertig:', n, 'Alben,', out.size, 'Künstler,', files.size, 'Dateien,', Math.round(size / 1e6), 'MB, größte', Math.round(big / 1e3), 'KB');
