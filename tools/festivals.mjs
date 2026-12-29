// Festivals in Berlin und bis etwa zwei Stunden drumherum, gelesen von deren eigenen öffentlichen Seiten (robots.txt beachtet, ein bis zwei Abrufe je Festival).
// Übernommen werden Name, Tage, Ort, Link und das Line-up als einzelne Namen. Steht es noch nicht fest, bleibt es leer.
import { text, month, date } from './klubs.mjs';
const plain = h => text(h.replace(/<(script|style|svg|noscript)\b.*?<\/\1>/gis, ' ').replace(/<[^>]+>/g, '$& '));
const all = (h, re) => [...h.matchAll(re)].map(m => m[1]);
const today = () => new Date().toISOString().slice(0, 10), days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;

// „17.+18. Juli 2027“, „24.–29.8.27“, „29. July to 2. August 2027“, „May 14th - 16th 2027“: der erste Zeitraum, der noch nicht vorbei ist
const D = '(\\d{1,2})(?:st|nd|rd|th)?\\.?', M = '(\\d{1,2}\\.|[A-Za-zä]{3,9}\\.?)', TO = '\\s*(?:[-–—+/&]|bis|und|to|and)\\s*', Y = "\\s*(20\\d\\d|\\d\\d)(?!\\d)";
const DAYS = new RegExp(`(?<![\\d.])${D}(?:\\s*${M})?(?:\\s*20\\d\\d)?${TO}${D}\\s*${M}${Y}`, 'gi'), ENGLISH = new RegExp(`\\b([A-Z][a-z]{2,8}) ${D}${TO}(?:([A-Z][a-z]{2,8}) )?${D},?${Y}`, 'g');
const mon = s => /^\d/.test(s) ? parseInt(s) : month(s);
export function span(s) {
  const l = [...[...s.matchAll(DAYS)].map(m => [m.index, m[1], m[2] || m[4], m[3], m[4], m[5]]), ...[...s.matchAll(ENGLISH)].map(m => [m.index, m[2], m[1], m[4], m[3] || m[1], m[5]])].sort((a, b) => a[0] - b[0]);
  for (const [, d1, m1, d2, m2, y] of l) { const d = date(d1, mon(m1), y), e = date(d2, mon(m2), y); if (d && e && e >= today() && days(d, e) > 0 && days(d, e) < 32) return { d, e }; }
  return null;
}

// Was im Line-up steht, aber niemand ist
const NOBODY = /^(?:tb[ac]|to be announced|coming soon|and many more.*|und (?:viele )?(?:mehr|weitere).*|many more.*|noch geheim.*|secret (?:act|guest).*|special guests?|surprise.*|line-?up|\W*)$/i;
const names = l => {
  const seen = new Set(); return l.flatMap(s => { s = text(s).replace(/^\[\W*(.*?)\W*\]$/, '$1'); const in_ = /\(([^)]*,[^)]*)\)/.exec(s)?.[1]; return [...s.replace(/\s*\([^)]*\)/g, ' ').split(/\s+(?:b2b|feat(?:uring|\.)?|ft\.?)\s+/i), ...(in_ ? in_.split(',') : [])]; }) // „Gruppe (Eins, Zwei, Drei)“: die Leute zählen auch
    .map(s => s.replace(/\s*[*+]?\b(?:live|dj[ -]set)\W*$/i, '').replace(/\s+(?:&|and|und) friends$/i, '').replace(/\s+/g, ' ').trim()).filter(s => s && s.length < 60 && !NOBODY.test(s) && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
};
const caps = s => s === s.toLowerCase() ? s.replace(/(^|[\s&.])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : s;
const near = (h, re) => re.exec(h)?.[1] ?? '';
const FEST = 'https://www.berlinerfestspiele.de/';

/** n Name, p Ort, u Seite mit dem Termin, l Seite des Line-ups (sonst dieselbe; Funktion: aus Seite und Jahr), t wo der Termin steht (sonst der erste im Text), a liest die Namen */
export const FESTIVALS = {
  lolla: { n: 'Lollapalooza Berlin', p: 'Olympiapark Berlin', u: 'https://www.lollapaloozade.com/lineup', a: h => all(h, /<div class="[^"]*\bartist-title\b[^"]*">(.*?)<\/div>/gs) },
  ctm: { n: 'CTM Festival', p: 'Berlin, mehrere Orte', u: 'https://www.ctm-festival.de/', l: (h, y) => `https://www.ctm-festival.de/festival-${y}/programme/artists`, a: h => all(h, /"title":"((?:[^"\\]|\\.)*)","subtitle":"[^"]*","link":"\\\/festival-\d+\\\/programme\\\/artists\\\//g).map(s => JSON.parse(`"${s}"`).replace(/\s*\(([^)]*)\)/, ' feat $1').replace(/ with /, ' feat ')) },
  desert: { n: 'Desertfest Berlin', p: 'Columbiahalle und Columbia Theater', u: 'https://www.desertfest.de/', l: () => 'https://www.desertfest.de/lineup/', a: h => all(h.split('<footer')[0], /class="esm_name">(.*?)<\/span>/gs) },
  splash: { n: 'splash! Festival', p: 'Ferropolis, Gräfenhainichen', u: 'https://splash-festival.de/lineup', a: h => all(h, /data-billing-artist="[^"]*"[^>]*>\s*<a [^>]*>(.*?)<\/a>/gs) },
  frenzy: { n: 'Metal Frenzy', p: 'Gardelegen', u: 'https://www.metal-frenzy.de/', a: (h, y) => all(h.slice(h.indexOf(`Bands ${y}`) >>> 0), /av-image-caption-overlay-center["'][^>]*><p>(.*?)<\/p>/gs).map(s => text(s)).filter(s => /\s–\s.*\([A-Z]{2,3}\)$/.test(s)).map(s => s.replace(/\s–\s.*$/, '')) },
  blankit: { n: 'Blankit Festival', p: 'Natursportpark Blankenfelde', u: 'https://www.blankit.de/', a: h => all(near(h, /"performer":\[(.*?\])\s*\}?\s*\]/s) || near(h, /"performer":(\[.*?\}\])/s), /"@type":"(?:MusicGroup|Person)","name":"((?:[^"\\]|\\.)*)"/g).map(s => JSON.parse(`"${s}"`)) },
  helene: { n: 'Helene Beach Open Air', p: 'Helenesee, Frankfurt (Oder)', u: 'https://www.helenebeach.de/', l: () => 'https://www.helenebeach.de/artist-lineup', a: (h, y) => new RegExp(`acts\\s*<span[^>]*>${y}`).test(h) ? near(h, /acts\s*<span.*?<span>([^<]*\|[^<]*)<\/span>/s).split('|').map(s => caps(text(s))) : [] },
  airbeat: { n: 'Airbeat One', p: 'Flugplatz Neustadt-Glewe', u: 'https://airbeat-one.de/line-up/', a: h => all(h, /class="lineup-artist [^"]*" title="([^"]*)"/g) },
  // Die Namen stehen nur auf den Bildern, die aber einheitlich heißen: „Weekender27-SuicideCommando.jpg“
  weekender: { n: 'Out Of Line Weekender', p: 'Astra Kulturhaus', u: 'https://www.outofline.de/weekender-festival', a: (h, y) => all(h, new RegExp(`"fileName":"Weekender${y.slice(2)}-([A-Za-z0-9]+)\\.\\w+"`, 'g')).map(s => s.replace(/([a-z])([A-Z])/g, '$1 $2')) },
  darknights: { n: 'Berlin Darknights', p: 'Festsaal Kreuzberg', u: 'https://berlin-dark-nights.de/', a: h => all(h.split('Running Order')[0], /accordion__header-title">(.*?)<\/span>/gs) },
  insel: { n: 'Inselleuchten', p: 'Gutshof Börnicke, Bernau', u: 'https://www.inselleuchten.de/', a: h => all(h, /<h2[^>]*>\s*[\d.]+ Uhr\s*<br[^>]*>(.*?)<\/h2>/gs) },
  ultraschall: { n: 'Ultraschall Berlin', p: 'Berlin, mehrere Orte', u: 'https://ultraschallberlin.de/', l: () => 'https://ultraschallberlin.de/konzerte/interpreten/', a: h => all(h, /<h3 class="wpgb-block-1">(.*?)<\/h3>/gs) },
  wgt: { n: 'Wave-Gotik-Treffen', p: 'Leipzig, mehrere Orte', u: 'https://www.wave-gotik-treffen.de/info/info.php', l: () => 'https://www.wave-gotik-treffen.de/bands.php', a: h => all(h, /<div class="artist">(.*?)<\/div>/gs).map(s => text(s).replace(/\s*\([^()]*\)[^()]*$/, '')) },
  musikfest: { n: 'Musikfest Berlin', p: 'Philharmonie Berlin', u: FEST + 'musikfest-berlin', l: (h, y) => `${FEST}musikfest-berlin/programm/${y}/kuenstlerinnen`, a: h => all(h, /href="\/artist\/[^"]*">(.*?)<\/a>/gs) },
  elbenwald: { n: 'Elbenwald Festival', p: 'Spreeauenpark Cottbus', u: 'https://elbenwald-festival.de/pages/line-up', a: h => h.split('<li data-kategorie="').filter(b => /^musik"/.test(b)).map(b => near(b, /<h\d[^>]*>(.*?)<\/h\d>/s)) },
  // Ab hier noch ohne auslesbares Line-up: nur Termin und Link
  transmediale: { n: 'transmediale', p: 'silent green', u: 'https://transmediale.de/en', l: h => 'https://transmediale.de' + all(h, /href="(\/en\/20\d\d\/tm\d\d)"/g).sort().pop(), t: (h, l) => { const y = near(l, /<title>[^<]*?(20\d\d)/), s = plain(l); return `${near(s, /(\d+ [A-Z][a-z]{2}) Festival Opening/)} – ${near(s, /– (\d+ [A-Z][a-z]{2}) Festival days/)} ${y}`; } },
  maerz: { n: 'MaerzMusik', p: 'Haus der Berliner Festspiele', u: FEST + 'maerzmusik' }, // nennt ein paar Namen, mischt aber Auftretende mit Komponistinnen und Komponisten von früher
  jazzfest: { n: 'Jazzfest Berlin', p: 'Berlin, mehrere Orte', u: FEST + 'jazzfest-berlin', t: h => { const m = /Jazzfest Berlin (20\d\d) findet vom (.{5,40}?) statt/.exec(plain(h)) || []; return `${m[2]} ${m[1]}`; } },
  popkultur: { n: 'Pop-Kultur', p: 'Festsaal Kreuzberg', u: 'https://www.pop-kultur.berlin/' },
  atonal: { n: 'Berlin Atonal', p: 'Berlin', u: 'https://berlin-atonal.com/', t: h => near(h, /<meta name="description" content="([^"]*)"/) },
  karneval: { n: 'Karneval der Kulturen', p: 'Berlin', u: 'https://www.karneval.berlin/' },
  parade: { n: 'Rave The Planet', p: 'Straße des 17. Juni', u: 'https://www.ravetheplanet.com/events/', t: h => near(plain(h), /(\d\d\.\d\d\.20\d\d) Rave The Planet Parade/) },
  rocktreff: { n: 'Rocktreff', p: 'Volkspark Mariendorf', u: 'https://rocktreff.de/' },
  classic: { n: 'Classic Open Air', p: 'Gendarmenmarkt', u: 'https://classicopenair.de/' },
  garbicz: { n: 'Garbicz Festival', p: 'Garbicz (Polen)', u: 'https://garbiczfestival.com/' },
  feel: { n: 'Feel Festival', p: 'Bergheider See', u: 'https://feel-festival.de/' }, // hält das Line-up bis zum Start geheim
  gondwana: { n: 'Nation of Gondwana', p: 'Grünefeld', u: 'https://www.nationofgondwana.de/' },
  moehre: { n: 'Wilde Möhre', p: 'Drebkau', u: 'https://wildemoehrefestival.de/' }, // zeigt noch das Programm vom Vorjahr
  jenseits: { n: 'Jenseits von Millionen', p: 'Burg Friedland', u: 'https://jenseitsvonmillionen.de/', t: h => (/Freitag den (\d+\. \S+ 20\d\d).{0,40}?Samstag den (\d+\. \S+ 20\d\d)/.exec(plain(h)) || []).slice(1).join(' – ') },
  bergfunk: { n: 'Bergfunk Open Air', p: 'Funkerberg, Königs Wusterhausen', u: 'https://bergfunk-openair.de/' },
  whole: { n: 'WHOLE Festival', p: 'Ferropolis, Gräfenhainichen', u: 'https://www.wholefestival.com/germany/en' },
  hive: { n: 'HIVE Festival', p: 'Ferropolis, Gräfenhainichen', u: 'https://www.hive-festival.de/' }, // das Line-up dort gehört zur Halle in Leipzig
  detect: { n: 'detect classic festival', p: 'Schloss Bröllin', u: 'https://detectclassic.com/festival' },
};

/** Der nächste Termin eines Festivals mit Line-up. Ohne Termin ein Fehler, dann bleibt in build-gigs.mjs der alte Stand. */
export async function readFestival(key, get) {
  const f = FESTIVALS[key], h = await get(f.u); let l = h;
  const link = y => typeof f.l === 'function' ? f.l(h, y) : null;
  if (f.t?.length > 1) l = await get(link());
  const s = f.t ? f.t(h, l) : plain(h), one = /^\s*(\d\d)\.(\d\d)\.(20\d\d)\s*$/.exec(s), when = one ? { d: date(one[1], one[2], one[3]), e: date(one[1], one[2], one[3]) } : span(s);
  if (!when || when.e < today()) throw Error('kein kommender Termin');
  const y = when.d.slice(0, 4); if (f.a && f.l) l = await get(link(y), true);
  return [{ n: f.n, a: f.a && l ? names(f.a(l, y)) : [], ...when, h: '', p: f.p, u: f.a && f.l && l ? link(y) : f.u, s: key, f: 1 }];
}
