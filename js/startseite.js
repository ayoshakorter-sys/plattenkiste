// Reihenfolge und Auswahl der Bereiche auf der Startseite, je Gerät: { order: [Kennungen], off: [Kennungen], art: { Kennung: 'i' immer | 'w' im Wechsel } }
/** Eigene Reihenfolge. Bereiche, die seitdem dazukamen, stehen hinter ihrem Nachbarn aus der Standardreihenfolge. */
export function ordered(all, saved) {
  const l = [...new Set(saved?.order || [])].filter(x => all.includes(x)); if (!l.length) return [...all];
  all.forEach((x, i) => { if (!l.includes(x)) l.splice(i ? l.indexOf(all[i - 1]) + 1 : 0, 0, x); }); return l;
}
/** Wie beim Ziehen: vor den Platz to (nach alter Zählung) */
export const moved = (l, from, to) => { const r = [...l], [x] = r.splice(from, 1); r.splice(to > from ? to - 1 : to, 0, x); return r; };
/** 'i' immer da, 'w' im täglichen Wechsel, 'a' aus. fest: was ab Werk immer da ist */
export const artOf = (k, saved, fest) => saved?.off?.includes(k) ? 'a' : saved?.art?.[k] || (fest.includes(k) ? 'i' : 'w');
/** Was zu merken ist, null: alles wie ab Werk. arten: { Kennung: 'i' | 'w' | 'a' } */
export function keep(all, order, arten, fest) {
  const same = order.every((x, i) => x === all[i]), off = all.filter(k => arten[k] === 'a'), art = Object.fromEntries(all.filter(k => arten[k] !== 'a' && arten[k] !== (fest.includes(k) ? 'i' : 'w')).map(k => [k, arten[k]]));
  return same && !off.length && !Object.keys(art).length ? null : { order: same ? [] : order, off, ...(Object.keys(art).length && { art }) };
}
/** Die wechselnden Bereiche für heute: n Stück aus der gemischten Liste, leere werden übersprungen */
export const today = (mix, voll, n) => new Set(mix.filter(voll).slice(0, n));
