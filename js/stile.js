// Stile je Künstler aus dem freien Gesamtdatensatz von Discogs (data/g, gebaut mit tools/build-stile.mjs). Deckt auch Nischen ab, die sonst niemand verschlagwortet.
import { shardOf, who, parts } from './shard.js';
import { db } from './util.js';
import { KNOWN } from './genrelist.js';

/** Discogs schreibt vieles anders als MusicBrainz, hier die gemeinsame Schreibweise */
const NAME = { 'drum n bass': 'drum and bass', 'prog rock': 'progressive rock', 'goth rock': 'gothic rock', 'post rock': 'post-rock', 'future jazz': 'nu jazz', 'jazz-rock': 'jazz rock', 'soul-jazz': 'soul jazz', 'psy-trance': 'psytrance', 'doo wop': 'doo-wop', 'rock & roll': 'rock and roll', 'rhythm & blues': 'r&b', 'rnb/swing': 'contemporary r&b', 'swingbeat': 'new jack swing', 'fusion': 'jazz fusion', 'bop': 'bebop', 'post bop': 'post-bop', 'hi nrg': 'hi-nrg', 'nu-disco': 'nu disco', 'p.funk': 'p-funk', 'neo-classical': 'modern classical', 'gangsta': 'gangsta rap', 'conscious': 'conscious hip hop', 'jazzy hip-hop': 'jazz rap', 'hip-house': 'hip house', 'darkwave': 'dark wave', 'berlin-school': 'berlin school', 'minimal': 'minimal techno', 'tribal': 'tribal house', 'avantgarde': 'avant-garde', 'hardcore': 'hardcore punk', 'crust': 'crust punk', 'thrash': 'thrash metal', 'power violence': 'powerviolence', 'afro-cuban': 'afro-cuban jazz', 'bossanova': 'bossa nova', 'cha-cha': 'chachachá', 'cubano': 'son cubano', 'son': 'son cubano', 'danzon': 'danzón', 'compas': 'kompa', 'space-age': 'space age pop', 'ndw': 'neue deutsche welle', 'favela funk': 'funk carioca', 'andean music': 'andean', 'nueva cancion': 'nueva canción', 'mo lam': 'mor lam', 'laïkó': 'laiko', 'italodance': 'italo dance', 'euro trance': 'euro-trance', 'contemporary': 'contemporary classical', 'modern': 'modern classical', 'acid': 'acid house', 'hindustani': 'hindustani classical', 'carnatic': 'carnatic classical', 'antifolk': 'anti-folk', 'boogie woogie': 'boogie-woogie', 'balearic': 'balearic beat', 'beguine': 'biguine', 'hardcore hip-hop': 'hardcore hip hop', 'ragga hiphop': 'ragga hip-hop', 'freetekno': 'free tekno', 'rhythmic noise': 'power noise', 'toasting': 'deejay', 'future pop': 'futurepop', 'horror rock': 'horror punk', 'screw': 'chopped and screwed', 'modern electric blues': 'electric blues', 'sea shanties': 'sea shanty', 'appalachian music': 'appalachian folk', 'bollywood': 'filmi', 'volksmusik': 'volkstümliche musik', 'neo-classical metal': 'neoclassical metal', 'twelve-tone': 'serialism', 'quechua': 'huayno', 'thug rap': 'gangsta rap', 'bubblegum': 'bubblegum pop', 'bass music': 'uk bass', 'sámi music': 'joik', 'synthpunk': 'synth punk' };
/** Keine Musikrichtung, sondern Beiwerk */
const WEG = /^(orchestra|theme with variations|marimba|harpsichord|classical guitar|cuatro|tone poem|rhapsody|divertimento|etude|magnificat|te deum|passion|incidental music|vocal|theme|acoustic|abstract|leftfield|ballad|comedy|parody|novelty|spoken word|poetry|interview|speech|monolog|dialogue|audiobook|radioplay|education(al)?|story|sport|karaoke|promotional|holiday|religious|political|erotic|therapy|medical|health-fitness|instrumental|modal|solo|piano|organ|keyboard|special effects|movie effects|music video|concert film|dj battle tool|break-in|public .*|non-music|cut-up\/dj|early|light music|military|marches|occult|ghetto|bounce|technical|nordic|ethereal|post-modern|dances|children's|nursery rhymes|score|bleep|suite|serial|program music|.* instrument|.* ensemble|twist|beat|field recording|sermon)$/i;
const norm = s => { const x = s.toLowerCase(), y = NAME[x] || x; return WEG.test(x) ? '' : y; };
/** Künstler → { l: Stile, s: sicher }. Bleibt auf dem Gerät, damit Listen und Filter sofort stimmen */
let memo = {}, namen = null, spart, stand = 0; const dateien = new Map(), offen = new Map();
export const laden = async () => { memo = await db.get('stile2').catch(() => null) || {}; };
// Die Mac-App bringt die vielen kleinen Dateien nicht mit, sie holt sie wie das Nummern-Verzeichnis aus dem Netz
const BASE = (globalThis.webkit?.messageHandlers?.pk ? 'https://ayoshakorter-sys.github.io/plattenkiste/' : '') + 'data/g/';
const hole = async u => { const r = await fetch(BASE + u + '.json'); if (r.status === 404) return {}; if (!r.ok) throw new Error('Stile: ' + r.status); return r.json(); };
const datei = f => { if (!dateien.has(f)) { const p = hole(f); dateien.set(f, p); p.catch(() => dateien.delete(f)); if (dateien.size > 40) dateien.delete(dateien.keys().next().value); } return dateien.get(f); };
async function einer(k) {
  if (memo[k]) return false; if (offen.has(k)) return offen.get(k);
  const p = (async () => { const st = await (namen ||= hole('stile').catch(e => { namen = null; throw e; })), v = (await datei(shardOf(k)))[k]; memo[k] = v ? { l: [...new Set(v.replace('?', '').split(',').map(c => norm(st[parseInt(c, 36)] || '')).filter(Boolean))], s: v[0] !== '?' } : { l: [], s: true }; stand++; return !!memo[k].l.length; })().finally(() => offen.delete(k));
  offen.set(k, p); return p;
}
const schluessel = new WeakMap(), fertig = new WeakMap();
const keys = l => { if (!l) return []; let k = schluessel.get(l); if (!k) schluessel.set(l, k = teile(l)); return k; };
const teile = l => [...new Set(l.slice(0, 4).flatMap(a => parts(a.name).slice(0, 4)).map(who))].filter(k => k && k !== 'various artists');
const sichern = () => { clearTimeout(spart); spart = setTimeout(() => db.set('stile2', memo).catch(() => {}), 1500); };
/** Fehlende Künstler nachschlagen. Gibt true zurück, wenn etwas dazukam */
export async function nachsehen(artists) { const r = await Promise.all(keys(artists).filter(k => !memo[k]).map(k => einer(k).catch(() => false))); if (r.length) sichern(); return r.some(Boolean); }
/** Ganze Mediathek in Ruhe durchgehen */
export async function alle(albums, tick = () => {}) {
  const l = [...new Set(albums.flatMap(a => keys(a.artists)))].filter(k => !memo[k]).sort((a, b) => shardOf(a) < shardOf(b) ? -1 : 1); let i = 0, neu = 0, bad = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { while (i < l.length && bad < 8) { const k = l[i++]; try { if (await einer(k)) neu++; } catch { bad++; } if (i % 60 === 0) { sichern(); if (neu) { neu = 0; tick(); } } await new Promise(r => setTimeout(r, 90)); } }));
  if (l.length) sichern(); if (neu) tick();
}
/** Stile aller Beteiligten: zuerst, was bei mehreren vorkommt und sicher zugeordnet ist */
export function von(artists) {
  if (!artists) return []; const alt = fertig.get(artists); if (alt?.n === stand) return alt.l; // wird für Filter tausendfach gefragt
  const n = new Map(), l = keys(artists).map(k => memo[k]).filter(x => x?.l.length), sicher = l.filter(x => x.s); (sicher.length ? sicher : l.slice(0, 1)).forEach(x => x.l.forEach((g, i) => n.set(g, (n.get(g) || 0) + 6 - i)));
  const aus = [...n].sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => x[0]); fertig.set(artists, { n: stand, l: aus }); return aus;
}
/** Für Tests und die Pflege der Liste oben: welche Namen kennt auch die Genre-Seite? */
export const kennt = s => { const x = norm(s); return !x || KNOWN.has(x); };
