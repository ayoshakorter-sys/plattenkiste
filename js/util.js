class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const val = v => v == null || v === false ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(val).join('') : esc(v);
/** Template-Tag, das alle eingesetzten Werte automatisch escaped. */
export const html = (st, ...v) => new Safe(st.reduce((a, s, i) => a + val(v[i - 1]) + s));
export const raw = s => new Safe(s);
export const $ = (s, r = document) => r.querySelector(s);
export const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const coll = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
export const cmp = (a, b) => coll.compare(a || '', b || '');
export const sortName = s => (s || '').replace(/^(the|die|der|das)\s+/i, '');
export const time = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const sleep = ms => new Promise(r => setTimeout(r, ms));
const mark = n => n.nodeType !== 1 ? '#' + n.nodeType : [n.nodeName, n.id || n.dataset?.album || n.dataset?.id || (n.dataset?.uri && n.dataset.uri + n.dataset.i) || n.getAttribute('src') || n.dataset?.shelf || n.getAttribute('href') || n.dataset?.act || (n.getAttribute('class') || '').split(' ')[0]].join('|');
/** Neuen Inhalt einsetzen und dabei alles stehen lassen, was gleich geblieben ist. So flackern Bilder nicht und Regale springen nicht. */
export function morph(el, h) { const t = document.createElement('template'); t.innerHTML = Array.isArray(h) ? h.join('') : String(h); children(el, t.content); }
function children(el, neu) {
  const pool = new Map(); for (const n of el.childNodes) { const k = mark(n); pool.has(k) ? pool.get(k).push(n) : pool.set(k, [n]); }
  let at = el.firstChild;
  for (const n of [...neu.childNodes]) {
    let m = pool.get(mark(n))?.shift(); if (!m) m = n; else if (!m.isEqualNode(n)) { const o = m; m = same(o, n); if (o === at) at = m; }
    if (m === at) at = at.nextSibling; else el.insertBefore(m, at);
  }
  for (const l of pool.values()) l.forEach(n => n.remove());
}
function same(o, n) {
  if (o.nodeType !== 1) { o.data = n.data; return o; }
  if (/^(SELECT|svg)$/.test(o.nodeName)) { o.replaceWith(n); return n; }
  if (o.nodeName === 'IMG') { o.className = n.className; return o; }
  for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
  for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
  if (o !== document.activeElement) { if (o.nodeName === 'INPUT') o.value = n.value; if (o.nodeName === 'TEXTAREA') o.value = n.textContent; }
  children(o, n); return o;
}
let tt;
export function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3800);
}

// Kleiner Schlüssel/Wert-Speicher auf IndexedDB
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('plattenkiste', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const tx = d.transaction('kv', mode), q = f(tx.objectStore('kv')); tx.oncomplete = () => ok(q.result); tx.onerror = tx.onabort = () => no(tx.error); }); };
export const db = {
  get: k => run('readonly', s => s.get(k)),
  set: (k, v) => run('readwrite', s => s.put(v, k)),
  clear: () => run('readwrite', s => s.clear()),
};
