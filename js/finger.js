// Mit dem Finger drüberfahren: Buchstabenleiste und Regler auf dem iPhone.
// iOS verschiebt Regler von sich aus nur, wenn man genau den Knopf trifft. Hier reicht es, irgendwo auf die Leiste zu fassen.
import { $ } from './util.js';
const root = document.documentElement, clamp = n => Math.max(0, Math.min(1, n));
/** Wo liegt der Finger auf dem Element, 0 bis 1? Rechnet mit, wenn die Seite zurückgedreht ist (js/hochkant.js) */
const quer = (t, r) => clamp(root.dataset.dreh === 'l' ? (r.bottom - t.clientY) / r.height : root.dataset.dreh === 'r' ? (t.clientY - r.top) / r.height : (t.clientX - r.left) / r.width);
const lang = (t, r) => clamp(root.dataset.dreh === 'l' ? (t.clientX - r.left) / r.width : root.dataset.dreh === 'r' ? (r.right - t.clientX) / r.width : (t.clientY - r.top) / r.height);

/** o: { active(), jump(buchstabe) } */
export function finger(o) {
  let g = null;
  const blase = (az, b) => { let x = $('.azb', az); if (!x) { x = document.createElement('i'); x.className = 'azb'; az.append(x); } x.textContent = b.dataset.l; x.style.top = b.offsetTop + b.offsetHeight / 2 + 'px'; };
  const letter = t => {
    const l = [...g.el.querySelectorAll('button')]; if (!l.length) return; const a = l[0].getBoundingClientRect(), z = l.at(-1).getBoundingClientRect();
    const r = { left: Math.min(a.left, z.left), top: Math.min(a.top, z.top), right: Math.max(a.right, z.right), bottom: Math.max(a.bottom, z.bottom) }; r.width = r.right - r.left; r.height = r.bottom - r.top;
    const b = l[Math.min(l.length - 1, Math.floor(lang(t, r) * l.length))]; if (b === g.b) return; g.b?.classList.remove('an'); g.b = b; b.classList.add('an'); blase(g.el, b); o.jump(b);
  };
  const slide = t => { const e = g.el, lo = +e.min, hi = +e.max, v = String(Math.round(lo + quer(t, e.getBoundingClientRect()) * (hi - lo))); if (v === e.value) return; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
  const move = t => g.az ? letter(t) : slide(t);
  document.addEventListener('touchstart', e => {
    if (!o.active() || e.touches.length > 1) return; const el = e.target.closest?.('.az,.seek,.vol'); if (!el || el.disabled) return;
    if (e.cancelable) e.preventDefault(); g = { el, az: el.matches('.az') }; el.classList.add('fasst'); move(e.touches[0]);
  }, { passive: false });
  document.addEventListener('touchmove', e => { if (!g) return; if (e.cancelable) e.preventDefault(); move(e.touches[0]); }, { passive: false });
  const end = () => { if (!g) return; const { el, az, b } = g; g = null; el.classList.remove('fasst'); if (az) { b?.classList.remove('an'); setTimeout(() => { if (!g) $('.azb', el)?.remove(); }, 180); } else el.dispatchEvent(new Event('change', { bubbles: true })); };
  document.addEventListener('touchend', end); document.addEventListener('touchcancel', end);
}
