// Das iPhone lässt sich als Web-App nicht im Hochformat festhalten. Liegt es quer, wird die Seite deshalb zurückgedreht (style.css, data-dreh).
// Damit dabei nichts neu umbricht, gelten quer genau die Maße und Ränder, die hochkant gemessen wurden.
const root = document.documentElement, quer = matchMedia('(max-height: 500px) and (pointer: coarse) and (orientation: landscape)'), home = navigator.standalone || matchMedia('(display-mode: standalone)').matches, KEY = 'pk.hoch';
let hoch = null, zu = 0; try { hoch = JSON.parse(localStorage.getItem(KEY)); } catch { /* dann eben neu messen */ }
const tippt = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.nodeName);
function messen() {
  if (quer.matches || innerWidth > innerHeight || innerWidth > 500 || tippt()) return;
  const p = document.createElement('div'); p.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)'; document.body.append(p);
  const c = getComputedStyle(p); hoch = { w: innerWidth, h: innerHeight, o: parseFloat(c.paddingTop) || 0, u: parseFloat(c.paddingBottom) || 0 }; p.remove(); try { localStorage.setItem(KEY, JSON.stringify(hoch)); } catch { /* geht auch ohne */ }
}
function lage() {
  const s = root.style, set = (k, v) => v == null ? s.removeProperty(k) : s.setProperty(k, v + 'px');
  if (!quer.matches) { delete root.dataset.dreh; ['--pw', '--ph', '--off', '--sat', '--sab'].forEach(k => set(k)); return; }
  const a = screen.orientation?.angle ?? window.orientation, fest = home && hoch && Math.abs(innerHeight - hoch.w) < 3 && innerWidth >= hoch.h - 1; // im Safari-Fenster nehmen die Leisten Platz weg, dort zählt, was da ist
  set('--pw', fest ? hoch.w : innerHeight); set('--ph', fest ? hoch.h : innerWidth); set('--off', fest ? innerWidth - hoch.h : 0); set('--sat', fest ? hoch.o : null); set('--sab', fest ? hoch.u : null);
  root.dataset.dreh = a === 270 || a === -90 ? 'r' : 'l';
}
// Während iOS dreht, kurz ausblenden: Maße und Richtung stehen erst nach und nach fest
function wechsel() { root.classList.remove('dreht'); void root.offsetWidth; root.classList.add('dreht'); lage(); clearTimeout(zu); zu = setTimeout(() => { root.classList.remove('dreht'); lage(); scrollTo(0, 0); messen(); }, 520); [60, 250].forEach(t => setTimeout(lage, t)); }
lage(); setTimeout(messen, 1500);
quer.addEventListener('change', wechsel); screen.orientation?.addEventListener?.('change', () => { if (root.dataset.dreh || quer.matches) wechsel(); }); addEventListener('orientationchange', () => setTimeout(lage, 0)); addEventListener('resize', () => { if (quer.matches) lage(); });
/** Fingerposition so, als läge die Ansicht hochkant */
export const punkt = t => { const d = root.dataset.dreh, v = k => parseFloat(root.style.getPropertyValue(k)) || 0; return d === 'l' ? { x: v('--pw') - t.clientY, y: t.clientX - v('--off') } : d === 'r' ? { x: t.clientY, y: v('--ph') - t.clientX } : { x: t.clientX, y: t.clientY }; };
