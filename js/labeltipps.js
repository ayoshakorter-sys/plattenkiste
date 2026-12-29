// „Kennst du schon?“: unabhängige Labels, die zum eigenen Geschmack passen. Die Auswahl steht in tools/labeltipps.txt,
// gerechnet wird nur auf diesem Gerät. Dazu kommen Labels aus der Mediathek, denen man noch nicht folgt.
import { shelf } from './library.js';
import { key, isFollowed, myLabels, entryOf } from './labels.js';
import { grobOf } from './grob.js';
import { bare } from './shard.js';

const LIVE = 'https://raw.githubusercontent.com/ayoshakorter-sys/plattenkiste/main/data/labeltipps.json'; // im Netz immer neu, die mitgelieferte Liste nur für den Notfall
const get = u => fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.json() : Promise.reject(new Error('Labels laden gerade nicht.')));
let tips = null, job = null, near = [], turn = 0;
export const loadTips = () => job ||= get(LIVE).catch(() => get('data/labeltipps.json')).then(l => tips = l).catch(e => { job = null; throw e; });
export const tipOf = name => tips?.find(x => key(x.n) === key(name));
export const another = () => { turn++; };
const noise = /^(\[?no label\]?|unknown|self.?released|independent|distrokid|cd baby|tunecore|believe|the orchard|ditto|awal|amuse|recordjet|various)\b|^\d+$|\b(universal|sony|warner|emi|bmg|virgin|capitol|columbia|atlantic|interscope|polydor)\b/i;
/** Eigene Labels ohne Konzern im Rücken, die das Verzeichnis kennt */
export async function loadNear() {
  const l = myLabels().filter(x => !noise.test(x.name) && !isFollowed(x.name)).slice(0, 80), d = await Promise.all(l.map(x => entryOf(x.name).catch(() => null)));
  near = l.filter((x, i) => d[i] && !d[i][11] && !(+d[i][4] > 1900));
}
const luck = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return (h % 1000) / 1000; };
export function suggest(n) {
  if (!tips) return []; const mine = shelf(), taste = new Map(), have = new Map(), own = new Map(myLabels().map(x => [key(x.name), x.albums]));
  for (const a of mine) { grobOf(a).forEach(g => taste.set(g, (taste.get(g) || 0) + 1)); a.artists.slice(0, 2).forEach(x => have.set(bare(x.name), x.name)); }
  const top = Math.max(1, ...taste.values()), like = g => Math.sqrt((taste.get(g) || 0) / top), day = new Date().toDateString() + turn, out = [];
  for (const t of tips) {
    if (isFollowed(t.n)) continue; const o = own.get(key(t.n)) || [], who = [...new Set(t.a.map(x => have.get(bare(x[1]))).filter(Boolean))], g = t.g.map(like);
    out.push({ name: t.n, g: t.g, place: t.p, own: o.length, who, img: [...o.map(a => a.img), ...t.a.map(x => x[4])].slice(0, 4), logo: t.l, score: Math.max(...g) * .7 + g.reduce((a, b) => a + b, 0) / g.length * .3 + Math.min(who.length, 2) * .25 + (o.length ? .2 : 0) - (t.z ? .2 : 0) + luck(t.n + day) * .5 });
  }
  const seen = new Set(out.map(x => key(x.name)));
  for (const l of near) if (!seen.has(key(l.name)) && !isFollowed(l.name)) out.push({ name: l.name, g: [], place: '', own: l.albums.length, who: [], albums: l.albums, img: l.albums.slice(0, 4).map(a => a.img), logo: '', score: .6 + Math.min(l.albums.length, 5) * .08 + luck(l.name + day) * .5 });
  // Bunt gemischt: höchstens ein Drittel steht schon in der Mediathek, kein Genre füllt alles
  const pick = [], per = new Map(); let known = 0;
  for (const x of out.sort((a, b) => b.score - a.score)) { const g = x.g[0] || ''; if (pick.length >= n) break; if (x.own && known >= Math.ceil(n / 3)) continue; if (g && (per.get(g) || 0) >= Math.ceil(n / 4)) continue; if (x.own) known++; per.set(g, (per.get(g) || 0) + 1); pick.push(x); }
  return pick;
}
