// Gemeinsames Werkzeug der Sammler für Kritiken und Bestenlisten
import { bare } from '../js/shard.js';
export const UA = 'Plattenkiste/2.0 (private music library app)', sleep = ms => new Promise(r => setTimeout(r, ms));
export const get = async (url, json) => { const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw Error(r.status + ' ' + url); return json ? r.json() : r.text(); };
export const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß' };
export const text = s => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&(\w+);/g, (m, n) => NAMED[n] ?? m).replace(/\*+([^*]+)\*+/g, '$1').replace(/\\([!*_.])/g, '$1').replace(/\s+/g, ' ').trim();
export const short = s => { s = text(s); if (s.length <= 260) return s; const c = s.slice(0, 260), p = c.lastIndexOf('. '); return p > 90 ? c.slice(0, p + 1) : c.replace(/\s\S*$/, '') + ' …'; };
export const tag = (i, n) => i.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`))?.[1] || '';
export const items = x => x.match(/<item[ >][\s\S]*?<\/item>/g) || [], day = d => { const t = new Date(d); return isNaN(t) ? '' : t.toISOString().slice(0, 10); };
export function walk(o, f) { if (!o || typeof o !== 'object') return; f(o); Object.values(o).forEach(v => walk(v, f)); }
export const clean = t => t.replace(/\s*[([].*?[)\]]|\s+(EP|LP)$|\s+-\s+(Single|EP)$/g, ''), words = t => new Set(bare(clean(t).replace(/\$/g, 's').replace(/&/g, ' und ')).split(' ').map(w => w === 'and' ? 'und' : w).filter(Boolean));
export const near = (a, b) => { a = bare(a); b = bare(b); return a && b && (a === b || a.startsWith(b + ' ') || b.startsWith(a + ' ')); };
/** Titel stimmen überein, wenn sie gleich beginnen oder fast alle Wörter teilen */
export const alike = (x, y) => { if (near(clean(x), clean(y))) return true; const a = words(x), b = words(y), n = [...a].filter(w => b.has(w)).length; return n > 1 && n / Math.max(a.size, b.size) >= 0.75; };
export const who = (x, a) => near(x, a) || a.split(/ [&/+] |, | und | and /).some(n => near(x, n)) || x.split(/ [&/+] |, | und | and /).some(n => near(n, a));
export const ask = async p => { await sleep(3100); return (await get('https://itunes.apple.com/search?' + new URLSearchParams({ entity: 'album', country: 'DE', ...p }), true)).results; };
export const q = s => '"' + s.replace(/["\\]/g, ' ') + '"';
export async function musicbrainz(a) {
  await sleep(1200); const r = (await get('https://musicbrainz.org/ws/2/release-group?' + new URLSearchParams({ query: `releasegroup:${q(clean(a.title))} AND artist:${q(a.artist.split(/ [&/+] |, /)[0])}`, fmt: 'json', limit: 10 }), true).catch(() => null))?.['release-groups'] || [];
  const m = r.filter(x => alike(x.title, a.title) && who((x['artist-credit'] || []).map(c => c.name + (c.joinphrase || '')).join(''), a.artist)).sort((x, y) => (y['primary-type'] === 'Album') - (x['primary-type'] === 'Album'))[0]; if (!m) return;
  a.id = 'rg' + Buffer.from(m.id.replace(/-/g, ''), 'hex').toString('base64url'); a.rel = m['first-release-date'] || ''; const c = `https://coverartarchive.org/release-group/${m.id}/front-500`;
  a.img = await fetch(c, { method: 'HEAD', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) }).then(r => r.ok ? c : '').catch(() => '');
}
export const uuid = s => Buffer.from(s, 'base64url').toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
/** Das Zeichen, das die Labelseite selbst für Lesezeichen anbietet */
export async function siteLogo(site, key) {
  if (!site) return ''; const r = await fetch(site, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) }).catch(() => null); if (!r?.ok) return ''; const h = await r.text().catch(() => '');
  if (key && !bare(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').slice(0, 4e5)).replace(/ /g, '').includes(key.replace(/ /g, ''))) return ''; // Adresse gehört inzwischen jemand anderem
  const l = [...h.matchAll(/<link\b[^>]*rel=["']?(?:apple-touch-icon(?:-precomposed)?|icon)["']?[^>]*>/gi)].map(m => ({ u: /href=["']?([^"' >]+)/i.exec(m[0])?.[1], s: +(/sizes=["']?(\d+)/i.exec(m[0])?.[1] || (/apple/i.test(m[0]) ? 150 : 0)) })).filter(x => x.u && x.s >= 120).sort((a, b) => b.s - a.s);
  for (const x of l.slice(0, 2)) { let u; try { u = new URL(x.u.replace(/&amp;|&#0?38;/g, '&'), r.url).href.replace(/^http:/, 'https:'); } catch { continue; } const t = await fetch(u, { method: 'HEAD', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) }).catch(() => null); if (t?.ok && /^image\//.test(t.headers.get('content-type') || '')) return u; }
  return '';
}

const MM = 'https://mixmag.net/feature/', MONATE = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** Mixmags Auswahl des Jahres („alben“ oder „titel“): Startseite der Reihe, dahinter je Monat eine Seite. kennt(u): dieser Monat ist schon gelesen */
export async function mixmag(art, y, kennt = () => false) {
  const out = []; let u = MM + (art === 'alben' ? `best-dance-electronic-rap-albums-eps-mixtapes-${y}` : `best-dance-electronic-club-tracks-${y}`), h = await get(u).catch(e => { if (/^404/.test(e.message)) return ''; throw e; }); const next = x => x.match(/href="(https:\/\/mixmag\.net\/feature\/[^"]+)" id="js-next"/)?.[1]?.split('?')[0];
  for (let i = 0; i < 13 && h; i++) {
    u = next(h); const m = u && MONATE.findIndex(n => u.endsWith('-' + n)); if (!u || m < 0 || !u.includes('-' + y) || out.some(x => x.u === u)) break; if (i > 1 && kennt(u)) break; // die beiden neuesten Monate immer, sie wachsen noch
    await sleep(6000); h = await get(u).catch(e => (console.warn('Mixmag:', e.message), '')); const t = [...h.matchAll(/<h3 class="sub-title[^>]*>([\s\S]*?)<\/h3>/g)], l = [];
    t.forEach((x, k) => { const v = text(x[1]).match(/^(.+?)\s+[‘'“"](.+)[’'”"](?:\s*\(([^()]*(?:\([^()]*\))?[^()]*)\))?$/), rest = h.slice(x.index + x[0].length, t[k + 1]?.index ?? x.index + 6000); if (v) l.push({ artist: v[1], title: v[2], x: short(tag(rest, 'p')), w: rest.match(/https:\/\/[\w-]+\.bandcamp\.com\/(?:album|track)\/[\w-]+/)?.[0], ap: rest.match(/music\.apple\.com\/\w+\/album\/(?:[^/"]+\/)?(\d+)/)?.[1] }); });
    const ende = new Date(Date.UTC(y, m + 1, 0)), jetzt = new Date(); out.push({ u, d: day(ende > jetzt ? jetzt : ende), l });
  }
  return out;
}
