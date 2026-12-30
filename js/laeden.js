// Plattenläden mit Neuware. Die App liest dort nichts aus, sie öffnet nur die Suche des Ladens mit Künstler und Album.
// Kein Laden erlaubt dem Browser, Preise direkt zu lesen. Reihenfolge: erst Berlin, dann die großen Kataloge.
const L = [
  ['HHV', 'Berlin, fast alles', q => 'https://www.hhv.de/katalog/filter/suche-S11?term=' + q],
  ['Dodo Beach', 'Berlin, Indie und Jazz', q => 'https://dodobeach.de/search?search=' + q],
  ['Hard Wax', 'Berlin, Techno und Dub', q => 'https://hardwax.com/?find=' + q],
  ['Bis Aufs Messer', 'Berlin, Indie und Punk', q => 'https://bisaufsmesser.com/search?q=' + q],
  ['jpc', 'Versand, sehr breit', q => 'https://www.jpc.de/s/' + q],
  ['Bandcamp', 'Direkt vom Künstler', q => 'https://bandcamp.com/search?item_type=a&q=' + q],
];
const kurz = s => s.replace(/\s*[([].*$/, '').trim() || s;
export const hhv = (artist, title) => shops(artist, title)[0].url;
/** [{ name, info, url }] */
export function shops(artist, title) { const q = encodeURIComponent([/^(various|verschiedene)/i.test(artist) ? '' : artist, kurz(title)].filter(Boolean).join(' ')); return L.map(([name, info, f]) => ({ name, info, url: f(q) })); }
