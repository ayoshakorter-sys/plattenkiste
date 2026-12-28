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
