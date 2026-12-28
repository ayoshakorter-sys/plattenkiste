// Verzeichnis der Spotify-Nummern (data/s, gebaut mit tools/build-nummern.mjs). Damit muss die App Spotify nicht mehr nach Alben durchsuchen.
import { bare, numShard, parts, twin, who } from './shard.js';
import { look } from './spotify.js';

const BASE = 'https://ayoshakorter-sys.github.io/plattenkiste/data/s/', files = new Map();
/** Text einer Datei, null wenn niemand antwortet. Alle 4096 Dateien gibt es immer; fehlt eine, ist das Verzeichnis (noch) nicht da. */
function file(k) {
  if (!files.has(k)) {
    files.set(k, fetch(BASE + k + '.txt', { signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.text() : null, () => null).then(t => { if (t === null) files.delete(k); return t; }));
    if (files.size > 80) files.delete(files.keys().next().value);
  }
  return files.get(k);
}
function entry(t, key) {
  const h = '#' + key + '\t', i = t.startsWith(h) ? 0 : t.indexOf('\n' + h) + 1; if (!i && !t.startsWith(h)) return null;
  const end = t.indexOf('\n#', i + 1), l = t.slice(i, end < 0 ? undefined : end).trim().split('\n');
  return { artist: l[0].slice(h.length), l: l.slice(1).map(x => ({ id: x.slice(0, 22), total: +x.slice(22, x.indexOf(' ')) || 0, title: x.slice(x.indexOf(' ') + 1) })) };
}
/** Unter welchen Namen ein Künstler stehen kann */
const keys = names => [...new Set(names.filter(Boolean).flatMap(n => who(n) === 'various artists' ? ['various artists'] : [bare(n), bare(n.replace(/&/g, ' and ')), bare(n.replace(/^(.*), the$/i, 'the $1')), bare(n.replace(/^the /i, '')), bare(parts(n)[1] || '')]).filter(Boolean))];
const plain = s => s.replace(/ (ep|lp)$/, '').replace(/\b(the|a|die|der|das|and|und)\b/g, '').replace(/\s+/g, ' ').trim() || s;
/** Passende Einträge, der beste zuerst. a.total: Titelzahl der gesuchten Ausgabe, a.min: so viele Titel muss sie ungefähr haben */
export function choose(l, a) {
  const want = String(a.name).split(' = ').map(twin), short = a.type === 'single' || (a.total && a.total <= 3), out = [];
  for (const x of l) {
    const s = want.includes(x.title) ? 4 : want.some(w => plain(w) === plain(x.title)) ? 2 : 0; if (!s) continue;
    if (short ? !x.total || x.total > (a.total || 3) + 3 : x.total && x.total < Math.max(a.total || 0, a.min || 0) * 0.6) continue;
    out.push({ ...x, s: s + (a.total && x.total === a.total ? 3 : 0), off: !a.total ? (x.total > 5 ? 0 : x.total ? 60 - x.total : 30) : x.total ? Math.abs(x.total - a.total) : 50 }); // ohne bekannte Titelzahl lieber das Album als die gleichnamige Single
  }
  return out.sort((p, q) => q.s - p.s || p.off - q.off);
}
/** { id, total, img, name } oder null. Wirft offline, wenn das Verzeichnis nicht erreichbar ist. */
export async function find(a) {
  let down = false;
  for (const k of keys([a.main, ...(a.artists || []).map(x => x.name)])) {
    const t = await file(numShard(k)); if (t === null) { down = true; continue; }
    const e = entry(t, k); if (!e) continue;
    for (const x of choose(e.l, a).slice(0, 3)) { const v = await look('album', x.id); if (v !== false) return { id: x.id, total: x.total, img: v?.img || '', name: v?.name || '' }; } // Nummern, die es nicht mehr gibt, überspringen
  }
  if (down) throw Object.assign(new Error('Das Nummern-Verzeichnis antwortet gerade nicht. Bitte gleich noch einmal versuchen.'), { offline: true });
  return null;
}
