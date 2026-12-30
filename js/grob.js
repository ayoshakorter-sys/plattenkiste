// Grobe Genres für den Filter bei Künstlern und Alben. Ein Album kann in mehreren stehen: Indie Folk ist Indie und Folk.
import { genres, NONE } from './genres.js';

const MAP = [
  ['Ambient', /ambient|\bdrone\b|new age/],
  ['Folk', /folk(?!lore)|singer.?songwriter|americana/],
  ['Indie', /indie|shoegaze|dream pop|\balternative|lo-?fi|slowcore|post-punk|new wave|post-rock|grunge/],
  ['Electronic', /electro|techno|house|trance|\bedm\b|\bidm\b|drum and bass|dubstep|downtempo|trip.?hop|(uk|future|speed) garage|2-step|synth|breakbeat|jungle|\bbass\b|ambient/],
  ['House & Techno', /house|techno|trance|\bacid\b|(uk|future|speed) garage/],
  ['Hip-Hop', /hip.?hop|\brap\b|trap\b|boom bap|grime|drill|g-funk/],
  ['R&B & Soul', /r&b|rnb|soul|motown|rhythm and blues/],
  ['Funk & Disco', /(?<!g-)funk|disco|boogie/],
  ['Jazz', /jazz|\w*bop\b|big band|swing/],
  ['Klassik', /classical|baroque|opera|orchestra|romantic|chamber|minimalism/],
  ['Rock', /(?<!indie |alternative |post-|punk |folk )rock(?!steady)|psychedelic|krautrock/],
  ['Punk', /(?<!post.)punk|hardcore|\bemo\b/],
  ['Metal', /metal|grindcore|djent/],
  ['Pop', /(?<!indie |dream |k-|j-|hip |afro)pop\b|schlager|chanson/],
  ['Reggae & Dub', /reggae(?!ton)|\bdub\b|\bska\b|dancehall|rocksteady/],
  ['Karibik', /kompa|zouk|\bsoca\b|calypso|cadence|haiti|caribbean|biguine|gwo ka|mento\b|méringue|\brara\b|beguine|junkanoo|rapso|steel ?(band|pan)|kaseko|chutney|bouyon/],
  ['Latin', /latin|salsa|reggaeton|bossa|samba|cumbia|\bmpb\b|tango|bolero|son cubano|son montuno|\bson\b|guaguanc|guaracha|guajira|porro|vallenato|bullerengue|champeta|currulao|\bgaita\b|merengue|bachata|mambo|rumba|cha-?cha|pachanga|boogaloo|descarga|timba|charanga|danz[oó]n|\bplena\b|\bbomba\b|ranchera|mariachi|norte[nñ]o|corrido|banda\b|tejano|conjunto|huayno|chicha|andean|quechua|forr[oó]|choro|bai[aã]o|pagode|sertanejo|\baxé|batucada|carimb|frevo|brega|lambada|candombe|milonga|joropo|zamba|chacarera|chamam|nueva canci|nueva trova|\btrova\b|cubano|afro-cuban|música criolla|bambuco|baile funk|sonero/],
  ['Afro & Global', /afro|africa|highlife|kizomba|kuduro|amapiano|singeli|gqom|soukous|mbalax|semba|\bworld\b|\braï\b|k-pop|j-pop|ethio|ethio|gnawa|gnaoua|j[uù]j[uú]\b|fuji|benga\b|mbaqanga|marabi|kwaito|morna|coladeira|funan|zouglou|coup[eé].d[eé]cal|bongo flava|hiplife|griot|mande|taarab|chimurenga|salegy|s[eé]ga\b|maloya|azonto|yoruba|batida|zamrock|arab|shaabi|dabke|khaliji|ghazal|qawwali|hindustani|carnatic|bollywood|raga\b|bhangra|gamelan|dangdut|kroncong|keroncong|molam|mo lam|luk thung|luk krung|enka|kay[oō]ky|city pop|min'y[oō]|gagaku|fado|flamenco|rebetiko|la[iï]k[oó]|klezmer|sephardic|mizrahi|mugham|ottoman|turk|anatol|balkan|romani|pacific|hawaiian|aboriginal|ethnic|fourth world/],
  ['Country', /country|bluegrass/],
  ['Blues', /(?<!rhythm and )blues/],
  ['Experimental', /experimental|avant|noise|industrial|musique concrète|free improvisation/],
  ['Soundtrack', /soundtrack|\bscore\b|musical/],
];
const FROM = { 'Country & Folk': ['Folk', 'Country'], 'Indie & Alternative': ['Indie'], Reggae: ['Reggae & Dub'] }, NAMES = new Set(MAP.map(m => m[0]));
const seen = new Map(), ofTag = t => { let l = seen.get(t); if (!l) seen.set(t, l = MAP.filter(m => m[1].test(t)).map(m => m[0])); return l; };
const ofMain = m => FROM[m] || (NAMES.has(m) ? [m] : []);

/** Nur die fünf stärksten Schlagworte zählen, sonst wäre am Ende alles auch „Rock“ */
export function grobOf(a) {
  const o = genres.overrides[a.id]; if (o) return new Set(ofMain(o));
  const mine = genres.mine[a.artists[0]?.id]?.add?.length || 0, s = new Set(genres.subs(a).slice(0, 5 + mine).flatMap(ofTag)), m = genres.of(a);
  if (m !== NONE && !(FROM[m]?.length > 1 && FROM[m].some(x => s.has(x)))) ofMain(m).forEach(x => s.add(x)); return s;
}
/** Künstler: was mindestens ein Drittel der eigenen Alben ausmacht, ohne Alben sein eigenes Genre */
export function grobOfArtist(id, albums) {
  if (!albums.length) return grobOf({ id: '', artists: [{ id }] });
  const n = new Map(); albums.forEach(a => grobOf(a).forEach(g => n.set(g, (n.get(g) || 0) + 1))); return new Set([...n].filter(x => x[1] * 3 >= albums.length).map(x => x[0]));
}
export const grobOfTags = l => new Set(l.flatMap(ofTag));
/** Farbfamilie für die Etiketten an den Konzerten (style.css, .gg) */
const TON = { Ambient: 'el', Electronic: 'el', 'House & Techno': 'el', Experimental: 'el', Folk: 'fo', Country: 'fo', Indie: 'ro', Rock: 'ro', Punk: 'ro', Metal: 'ro', 'Hip-Hop': 'hi', 'R&B & Soul': 'hi', 'Funk & Disco': 'hi', Jazz: 'ja', Blues: 'ja', Klassik: 'ja', Soundtrack: 'ja', Pop: 'po', 'Reggae & Dub': 'wo', Karibik: 'wo', Latin: 'wo', 'Afro & Global': 'wo' };
const REST = [['el', /^dance|\bebm\b|aggrotech|glitch|breakcore|chiptune|chillwave|new beat|big beat|leftfield|schranz|halftime|digicore|new rave|field recording/], ['ro', /wave|deutsche|core\b|goth|\boi\b|\baor\b|billy|d-beat|prog\b|psych|riot|pigfuck/], ['hi', /turntab|crunk|beatbox|gospel/], ['ja', /brass|waltz|symphony|\blied\b|chant|medieval|creative|easy listening|cabaret/], ['fo', /liedermacher|celtic|klezmer|humppa/], ['wo', /ragga|flamenco|bolero|canción|throat/]];
export const tonOf = t => TON[ofTag(t)[0]] || REST.find(x => x[1].test(t))?.[0] || '';
export const fits = (set, want) => !want.length || want.some(g => set.has(g));
export const countGrob = sets => { const n = new Map(); sets.forEach(s => s.forEach(g => n.set(g, (n.get(g) || 0) + 1))); return [...n].sort((a, b) => b[1] - a[1]); };
