// Wischgesten auf dem iPhone. Erkennt die Richtung nach ein paar Pixeln; was senkrecht ist, bleibt normales Scrollen.
import { $ } from './util.js';
import { punkt as at } from './hochkant.js';

const EDGE = 22, EASE = 'transform .24s cubic-bezier(.32,.72,0,1)';
/** Liegt der Finger auf etwas, das selbst seitlich scrollt? dx > 0 heißt nach rechts wischen */
const scrolls = (el, dx) => { for (let x = el; x && x.id !== 'view'; x = x.parentElement) if (x.scrollWidth > x.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(x).overflowX) && (dx > 0 ? x.scrollLeft > 2 : x.scrollLeft < x.scrollWidth - x.clientWidth - 2)) return true; return false; };
const settle = (el, to, then) => { el.style.transition = EASE; el.style.transform = to; setTimeout(() => { then?.(); if (!then) { el.style.transition = ''; el.style.transform = ''; } }, 240); };

/** o: { active(), blocked(), canBack(), back(), open(on), drag(an), next(), prev(), queue(track), dig(merken) } */
export function swipes(o) {
  let g = null, eaten = 0;
  const pick = (el, dx, dy) => {
    const side = Math.abs(dx) > Math.abs(dy) * 1.3;
    if (el.closest('#now')) return side ? (el.closest('.big') ? 'song' : '') : dy > 0 ? 'close' : '';
    if (el.closest('#mini')) return side ? 'song' : dy < 0 ? 'open' : '';
    if (!side || !el.closest('#view') || (!g.edge && scrolls(el, dx))) return '';
    if (el.closest('.deck') && !g.edge) return 'dig';
    return dx > 0 ? (o.canBack() ? 'back' : '') : el.closest('.track[data-uri]') && !el.closest('.track:has(.grip)') ? 'queue' : '';
  };
  document.addEventListener('touchstart', e => {
    g = null; if (!o.active() || o.blocked() || e.touches.length > 1 || e.target.closest('input,textarea,select,.grip,.az,#menu,dialog')) return;
    const t = at(e.touches[0]); g = { el: e.target, x: t.x, y: t.y, t: Date.now(), edge: t.x < EDGE, kind: null };
    // Am Rand würde iOS sonst zusätzlich selbst zurückgehen
    if (g.edge && e.target.closest('#view') && o.canBack() && e.cancelable) e.preventDefault();
  }, { passive: false });
  document.addEventListener('touchmove', e => {
    if (!g) return; if (e.touches.length > 1) { cancel(); return; }
    const t = at(e.touches[0]), dx = t.x - g.x, dy = t.y - g.y;
    if (g.kind === null) {
      if (Math.hypot(dx, dy) < 9) return;
      g.kind = pick(g.el, dx, dy); if (!g.kind) { g = null; return; }
      g.box = g.kind === 'back' ? $('#view') : g.kind === 'dig' ? $('#dtop') : g.kind === 'queue' ? g.el.closest('.track') : g.kind === 'close' || g.kind === 'open' ? $('#now') : g.kind === 'song' ? g.el.closest('#mini') || g.el.closest('.big') : null;
      if (g.kind === 'queue') g.box.classList.add('swiping');
      if (g.kind === 'close' || g.kind === 'open') { o.drag(true); g.h = g.box.offsetHeight; }
    }
    if (e.cancelable) e.preventDefault();
    const now = performance.now(); if (now - (g.vt || 0) > 16) { g.v = g.vt ? (dy - g.vy) / (now - g.vt) : 0; g.vt = now; g.vy = dy; } // Tempo der letzten Bewegung
    g.dx = dx; g.dy = dy; if (!g.box) return;
    g.box.style.transition = 'none';
    g.box.style.transform = g.kind === 'close' ? `translateY(${Math.max(0, dy)}px)` : g.kind === 'open' ? `translateY(${Math.min(g.h, Math.max(0, g.h + dy))}px)` : g.kind === 'dig' ? `translateX(${dx}px) rotate(${dx / 22}deg)` : `translateX(${g.kind === 'back' ? Math.max(0, dx) : g.kind === 'queue' ? Math.max(-110, Math.min(0, dx)) : dx * 0.6}px)`;
    if (g.kind === 'queue') g.box.classList.toggle('armed', dx < -70);
  }, { passive: false });
  const cancel = () => { if (g?.box) { g.box.classList.remove('swiping', 'armed'); settle(g.box, ''); if (g.kind === 'close' || g.kind === 'open') o.drag(false); } g = null; };
  document.addEventListener('touchcancel', cancel);
  document.addEventListener('touchend', () => {
    if (!g?.kind) { g = null; return; }
    const { kind, box, dx = 0, dy = 0, vt = 0 } = g, v = performance.now() - vt < 80 ? g.v || 0 : 0, fast = Date.now() - g.t < 260; g = null; eaten = Date.now();
    const far = (d, min) => d > min || (fast && d > 36);
    if (kind === 'back') return far(dx, Math.min(innerWidth, innerHeight) * 0.3) ? settle(box, 'translateX(100%)', () => { o.back(); const done = () => { box.style.transition = ''; box.style.transform = ''; }; addEventListener('hashchange', () => setTimeout(done), { once: true }); setTimeout(done, 450); }) : settle(box, '');
    if (kind === 'open' || kind === 'close') { // zählt Strecke und Schwung: wer am Ende zurückzieht, will nicht mehr
      const auf = kind === 'open', d = auf ? -dy : dy, w = auf ? -v : v, ja = w > -0.25 && (far(d, auf ? 60 : 110) || w > 0.55);
      box.style.transition = ''; void box.offsetHeight; box.style.transform = ''; if (ja) o.open(auf); return o.drag(false);
    }
    if (kind === 'dig') { if (!far(Math.abs(dx), 80)) return settle(box, ''); o.dig(dx > 0); return; }
    if (kind === 'song') { settle(box, ''); if (far(Math.abs(dx), 70)) dx < 0 ? o.next() : o.prev(); return; }
    if (kind === 'queue') { const uri = box.dataset.uri; settle(box, ''); setTimeout(() => box.classList.remove('swiping', 'armed'), 240); if (dx < -70) o.queue(uri); }
  });
  // Nach einer Geste keinen Tipper auslösen
  document.addEventListener('click', e => { if (Date.now() - eaten < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
}
