// Gemerkte Termine: gleich auf allen Geräten (private Playlist „⭐ Termine“, nur Datum und Kurzzeichen), dazu ein Abzug auf dem Gerät,
// damit ein Termin auch dann noch dasteht, wenn er aus dem Programm verschwindet. Und der Weg in den Kalender.
import * as merk from './merk.js';
import { gigs, art, upcoming } from './concerts.js';
import { headliner } from './acts.js';
import { bare } from './shard.js';
import { db } from './util.js';

const K = 'termine', hash = s => { let h = 2166136261; for (const c of new TextEncoder().encode(s)) h = Math.imul(h ^ c, 16777619) >>> 0; return h.toString(36); };
const hall = g => hash(bare(g.p || '').slice(0, 8)).slice(0, 4), ids = new WeakMap();
/** Kennung: Tag, Name und Ort */
export const idOf = g => { let i = ids.get(g); if (!i) ids.set(g, i = g.d.slice(2).replace(/-/g, '') + '-' + hash(bare(art(g) === 'k' ? headliner(g) : g.n)).slice(0, 5) + hall(g)); return i; };
let saved = {};
export const loadTermine = async () => { saved = await db.get(K) || {}; };
const day = () => new Date().toLocaleDateString('sv').slice(2).replace(/-/g, '');
export const has = g => merk.list(K).has(idOf(g));
/** Alle kommenden gemerkten Termine. Wurde nur der Titel geändert, zählt derselbe Tag im selben Haus. */
export function marked() {
  const m = merk.list(K); if (!m.size) return []; const now = upcoming(), by = new Map(now.map(g => [idOf(g), g])), out = [];
  for (const id of m.keys()) {
    const same = by.get(id) || (l => l.length === 1 ? l[0] : null)(now.filter(g => id.startsWith(g.d.slice(2).replace(/-/g, '')) && id.endsWith(hall(g)) && !m.has(idOf(g)))), g = same || saved[id];
    if (g && (same || (g.e || g.d).slice(2).replace(/-/g, '') >= day())) out.push(same ? g : { ...g, weg: gigs.at > 0 });
  }
  return [...new Set(out)].sort((a, b) => (a.d + a.h).localeCompare(b.d + b.h));
}
export async function toggle(g) {
  const m = merk.list(K), id = [...m.keys()].find(i => i === idOf(g) || saved[i] === g || (saved[i] && idOf(saved[i]) === idOf(g))) || idOf(g), on = !m.has(id);
  if (on) { const { who, names, weg, ...rest } = g; saved[id] = rest; } else delete saved[id];
  for (const i of Object.keys(saved)) if ((saved[i].e || saved[i].d).slice(2).replace(/-/g, '') < day()) delete saved[i];
  await db.set(K, saved); await merk.put(K, id, on ? '' : null);
  if (on) for (const i of [...m.keys()].filter(i => i.slice(0, 6) < day() && !saved[i]).slice(0, 5)) await merk.put(K, i, null); // Vergangenes räumt sich nebenbei auf
  return on;
}

// ---- Kalender ----
const esc = s => String(s || '').replace(/[\\;,]/g, x => '\\' + x).replace(/\r?\n/g, '\\n');
const fold = l => { const b = new TextEncoder().encode(l); if (b.length <= 73) return l; const out = []; let cur = ''; for (const c of l) { if (new TextEncoder().encode(cur + c).length > 72) { out.push(cur); cur = ''; } cur += c; } return [...out, cur].join('\r\n '); };
const plus = (d, n) => { const t = new Date(d + 'T12:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }, flat = s => s.replace(/[-:]/g, '');
const ZONE = ['BEGIN:VTIMEZONE', 'TZID:Europe/Berlin', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT', 'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'];
/** Beginn und Ende: Konzerte drei Stunden, Clubnächte sechs, ohne Uhrzeit und bei Festivals ganze Tage */
export function span(g) {
  if (!g.h || g.f) return { day: true, a: g.d, b: plus(g.e || g.d, 1) };
  const [h, m] = g.h.split(':').map(Number), end = h * 60 + m + (g.c ? 360 : 180); // 23:59 heißt Mitternacht des Abends, bleibt also am selben Tag
  return { day: false, a: `${g.d}T${g.h}:00`, b: `${plus(g.d, Math.floor(end / 1440))}T${String(Math.floor(end / 60) % 24).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}:00` };
}
export const place = g => [g.p, g.f ? '' : 'Berlin'].filter(Boolean).join(', ');
export const about = g => [(g.a || []).length ? g.a.slice(0, 40).join(', ') : g.x || '', /^https:/.test(g.u) ? g.u : ''].filter(Boolean).join('\n');
export function ics(g) {
  const s = span(g), t = (k, v) => s.day ? `${k};VALUE=DATE:${flat(v)}` : `${k};TZID=Europe/Berlin:${flat(v)}`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Plattenkiste//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...(s.day ? [] : ZONE), 'BEGIN:VEVENT', `UID:${idOf(g)}@plattenkiste`, `DTSTAMP:${flat(new Date().toISOString().slice(0, 19))}Z`, t('DTSTART', s.a), t('DTEND', s.b), 'SUMMARY:' + esc(g.n), 'LOCATION:' + esc(place(g)), 'DESCRIPTION:' + esc(about(g)), ...(/^https:/.test(g.u) ? ['URL:' + g.u.replace(/[\r\n]/g, '')] : []), 'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
export const google = g => { const s = span(g); return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: g.n, dates: flat(s.a) + '/' + flat(s.b), ctz: 'Europe/Berlin', location: place(g), details: about(g) }); };
const file = g => new File([ics(g)], idOf(g) + '.ics', { type: 'text/calendar' });
export const canShare = g => { try { return !!navigator.canShare?.({ files: [file(g)] }); } catch { return false; } };
export const share = g => navigator.share({ files: [file(g)], title: g.n }).catch(e => { if (e.name !== 'AbortError') throw e; });
/** Als Web-App auf dem iPhone gehen Downloads ins Leere. Kommt der Termin dagegen als richtige Adresse, öffnet iOS sein Kalenderblatt: der Service Worker liefert sie (sw.js). */
export async function open(g) {
  if (window.webkit?.messageHandlers?.pk) return window.webkit.messageHandlers.pk.postMessage({ cmd: 'ics', text: ics(g) });
  const touch = navigator.maxTouchPoints > 0 && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent), u = new URL('termin/' + idOf(g) + '.ics', document.baseURI).href;
  if (touch && navigator.serviceWorker?.controller) {
    await (await caches.open('termin-1')).put(u, new Response(ics(g), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline' } }));
    const r = await fetch(u).catch(() => null); if (r?.ok && /calendar/.test(r.headers.get('content-type') || '')) { location.assign(u); return true; }
  }
  if (touch && canShare(g)) return share(g);
  const b = URL.createObjectURL(file(g)), a = Object.assign(document.createElement('a'), { href: b, download: idOf(g) + '.ics' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(b), 60000); return true;
}
