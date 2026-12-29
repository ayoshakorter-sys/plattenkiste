// Reihenfolge und Auswahl der Bereiche auf der Startseite, je Gerät: { order: [Kennungen], off: [Kennungen] }
/** Eigene Reihenfolge. Bereiche, die seitdem dazukamen, stehen hinter ihrem Nachbarn aus der Standardreihenfolge. */
export function ordered(all, saved) {
  const l = [...new Set(saved?.order || [])].filter(x => all.includes(x)); if (!l.length) return [...all];
  all.forEach((x, i) => { if (!l.includes(x)) l.splice(i ? l.indexOf(all[i - 1]) + 1 : 0, 0, x); }); return l;
}
/** Wie beim Ziehen: vor den Platz to (nach alter Zählung) */
export const moved = (l, from, to) => { const r = [...l], [x] = r.splice(from, 1); r.splice(to > from ? to - 1 : to, 0, x); return r; };
/** Was zu merken ist. null: alles wie ab Werk */
export function keep(all, order, off) { const same = order.every((x, i) => x === all[i]), o = off.filter(x => all.includes(x)); return same && !o.length ? null : { order: same ? [] : order, off: o }; }
