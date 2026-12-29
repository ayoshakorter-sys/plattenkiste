// Wer bucht wen? Liest einmal in der Woche die öffentlichen Künstlerlisten der Agenturen aus tools/agenturen.txt und ordnet sie dem eigenen Verzeichnis zu.
// Aufruf: node tools/build-booking.mjs [Teil des Namens …]. Mit ZEIG=1 wird nur gezeigt, was gelesen wurde, mit NEU=1 gilt auch eine stark geschrumpfte Liste.
// Regeln: robots.txt gilt immer, wenige Abrufe mit Pausen, keine Umgehung von Sperren. Veröffentlicht wird nur, wer in data/k oder data/s ohnehin steht,
// dazu allgemeine Adressen der Agenturen. Namen, Durchwahlen und Adressen einzelner Personen kommen nicht hinein.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { bare, shardOf, numShard } from '../js/shard.js';
import { text } from './klubs.mjs';
import { sleep } from './lib.mjs';

const UA = 'MusicLibraryBot/1.0 (weekly roster check)', BOT = 'musiclibrarybot', OUT = 'data/booking.json', today = new Date().toISOString().slice(0, 10);
const RICHTUNG = ['elektronik', 'indie', 'jazz', 'hiphop', 'global', 'pop', 'metal'];
// ---- Pflegedatei ----
const ALLGEMEIN = /^(info|infos|booking|bookings|book|office|buero|mail|email|post|hq|contact|kontakt|contacto|contatti|contato|hello|hallo|hi|enquiries|enquiry|inquiries|general|agency|agentur|team|artists?|agents|sol|live|konzerte|concerts?|music|musik|roster|touring|tour|management|welcome|studio|service|reception|bookingfrance|worldwide)$/i;
/** Nur Sammeladressen: das Postfach heißt wie seine Aufgabe oder wie die Agentur selbst */
export const allgemein = (mail, name) => { const [p, d] = String(mail || '').trim().toLowerCase().split('@'); if (!p || !/^[\w.-]+\.[a-z]{2,}$/.test(d || '')) return ''; const flat = s => bare(s).replace(/ /g, ''), n = flat(name); return ALLGEMEIN.test(p) || (n.length > 3 && (flat(p) === n || flat(p) === flat(d.replace(/\.[^.]+$/, '')))) ? p + '@' + d : ''; };
export const lies = t => t.split('\n').filter(l => l.trim() && l[0] !== '#').map(l => {
  const [name, ort, richtung, roster, kontakt, mail, ...regel] = l.split(' | ').map(x => x.trim()), [stadt, land = ''] = ort.split(/\s*,\s*/), r = richtung.split(/\s*,\s*/), post = allgemein(mail, name);
  if (mail && mail !== '-' && !post) console.warn(`${name}: ${mail} sieht nach einer Person aus, wird weggelassen`);
  const falsch = r.filter(x => x !== 'underground' && !RICHTUNG.includes(x)); if (falsch.length || !regel.length) throw new Error(`${name}: Zeile stimmt nicht (${falsch.join() || 'Leseregel fehlt'})`);
  return { id: bare(name).replace(/ /g, '-'), name, stadt: stadt.replace(/^-$/, ''), land: land.replace(/^-$/, ''), r: r.filter(x => x !== 'underground'), ug: r.includes('underground'), roster, kontakt: kontakt === '-' ? '' : kontakt, mail: post, regel: regel.join(' | ') };
});
// ---- Abrufen ----
/** Was robots.txt für uns erlaubt; der längste passende Pfad gilt */
export function robots(t, path) {
  const g = []; let last = '', wait = 0, best = ['allow', ''];
  for (const l of t.split(/\r?\n/)) { const m = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(l); if (!m) continue; const k = m[1].toLowerCase(), v = m[2].trim(); if (k === 'user-agent') { if (last !== k) g.push({ a: [], r: [] }); g.at(-1).a.push(v.toLowerCase()); } else if (!/^(allow|disallow|crawl-delay)$/.test(k)) continue; else g.at(-1)?.r.push([k, v]); last = k; }
  const own = g.filter(x => x.a.some(a => a !== '*' && a && BOT.includes(a)));
  for (const [k, v] of (own.length ? own : g.filter(x => x.a.includes('*'))).flatMap(x => x.r)) { if (k === 'crawl-delay') { wait = Math.min(30, +v || 0); continue; } if (!v) continue; const re = new RegExp('^' + v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')); if (re.test(path) && (v.length > best[1].length || (v.length === best[1].length && k === 'allow'))) best = [k, v]; }
  return { ok: best[0] === 'allow', wait };
}
const roh = async u => { const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'text/html,application/json,*/*' }, signal: AbortSignal.timeout(40000) }); if (!r.ok) throw Object.assign(new Error('Antwort ' + r.status), { status: r.status }); return { t: await r.text(), u: r.url }; };
const regeln = new Map(); // robots.txt je Host
async function hol(u) {
  const x = new URL(u); if (!regeln.has(x.origin)) { regeln.set(x.origin, await roh(x.origin + '/robots.txt').then(r => /^\s*</.test(r.t) ? '' : r.t, e => { if (e.status >= 400 && e.status < 500 && ![401, 403, 429].includes(e.status)) return ''; throw new Error('robots.txt: ' + e.message); })); await sleep(1500); }
  const r = robots(regeln.get(x.origin), x.pathname + x.search); if (!r.ok) throw new Error('robots.txt erlaubt es nicht'); await sleep(Math.max(1500, r.wait * 1000)); return roh(u);
}
/** …/seite/{1-13}/ oder …?l={A,B,C} */
const seiten = u => { const m = /\{(?:(\d+)-(\d+)|([^}]+))\}/.exec(u); return !m ? [u] : (m[3] ? m[3].split(',') : Array.from({ length: m[2] - m[1] + 1 }, (_, i) => +m[1] + i)).map(x => u.replace(m[0], x)); };
// ---- Lesen ----
const MENU = new Set('about,about us,account,agb,agency,agents,all,all artists,archive,artist,artists,awards,back,blog,book,book now,booking,bookings,brands,calendar,careers,cart,close,club,company,concerts,contact,contact us,cookies,credits,dates,datenschutz,deutsch,directory,dj,djs,download,downloads,english,en,de,fr,es,events,facebook,faq,festivals,follow us,français,gallery,genre,genres,go back,home,house,impressum,imprint,info,instagram,jobs,kontakt,kunstler,label,legal,links,linkedin,list,live,load more,login,logo,mailing list,management,media,menu,mixcloud,more,more info,music,news,newsletter,next,on tour,open,our team,partners,photos,play,playlist,podcast,policy,press,previous,privacy,privacy policy,profile,projects,publishing,read more,records,register,releases,roster,scroll,search,services,shop,show all,shows,sign up,sitemap,skip to content,soundcloud,special projects,spotify,staff,start,store,submit,team,techno,terms,the agency,tickets,tiktok,tour,tour dates,touring,tours,twitter,upcoming,video,videos,view,view all,view profile,website,welcome,whatsapp,work,world,youtube,worldwide,europe,germany,berlin,london,uk,usa,read,untitled,test,image,photo,picture,artist image,comedy,podcasts,speakers,new signings,all events,agenda,special events,overview,details,undefined,main,radio,spain,new york,no thanks,agent,uncategorized,artist request,brands,dj live,the,studio,us,avails,projects,tourdates,home page,latest,stories,catalog,add,submit an offer,read bio,roster page,tour poster,special,show more,learn more,location,address,how to find us,socials,support,partner,join,presse,termine,newsletter anmelden,manage,menü,kunstler innen,brand,biography,bio,kunstler a z'.split(','));
const slug = p => { try { p = decodeURIComponent(p); } catch {} return p.replace(/\/$/, '').split('/').pop().replace(/\.\w+$/, '').replace(/[-_+]+/g, ' ').trim(); };
const STRICH = { acute: '\u0301', grave: '\u0300', circ: '\u0302', uml: '\u0308', tilde: '\u0303', cedil: '\u0327', ring: '\u030a', caron: '\u030c' };
const nackt = h => h.replace(/<(script|style|svg|head|noscript)\b.*?<\/\1>/gis, '').replace(/&([a-z])(acute|grave|circ|uml|tilde|cedil|ring|caron);/gi, (_, a, b) => (a + STRICH[b.toLowerCase()]).normalize('NFC')).replace(/&(o)slash;/gi, (_, o) => o === 'O' ? 'Ø' : 'ø');
/** „region-de region-at“, „DE/AT“, „WORLDWIDE“ → „DE, AT“, „weltweit“ */
const ORTE = { ww: 'weltweit', worldwide: 'weltweit', world: 'weltweit', eu: 'Europa', europe: 'Europa', germany: 'DE', austria: 'AT', switzerland: 'CH', netherlands: 'NL' };
const gebiet = s => { const l = [...new Set(String(s || '').replace(/region-/g, '').split(/\s*[,/+&]\s*|\s+(?=\w\w\b)|(?<=^\w\w|\s\w\w)\s+/).map(x => ORTE[x.toLowerCase().trim()] || (x.trim().length < 4 ? x.trim().toUpperCase() : x.trim())).filter(Boolean))]; return (l.includes('weltweit') ? ['weltweit'] : l).join(', '); };
/** Beiwerk am Namen, das nicht zum Namen gehört */
const pur = s => s.replace(/^(.+), (the|die)$/i, '$2 $1').replace(/^(?:on tour|featured|en tournée !?|termine)\s+/i, '').replace(/\s*(?:see more|view profile|open artist page|termine|(?:new &|electronic &)? ?on tour|\bab \d\d?\.\d\d?\..*)$/i, '').replace(/\s*[([][^)\]]*[)\]]\s*$/g, '').replace(/\s*(?:[–—|•·*:]|\s-)\s*(?:live|dj|dj set|dj-set|live set|solo|band|hybrid|new|a\/v|live a\/v|live & dj|dj & live|official|booking)\b.*$/i, '').replace(/\s+(?:live|dj set|dj-set|live\/dj|live a\/v)$/i, '').trim();
/** Alle Einträge einer Seite: { n: mögliche Schreibweisen, u: Link, g: Gebiet } */
export function lesen(h, regel, base) {
  const out = new Map(), put = (k, n, u, g) => { u = (u || '').replace(/^http:/, 'https:'); const o = out.get(k) || out.set(k, { n: [], u, g: '' }).get(k); n.filter(Boolean).forEach(x => o.n.push(x)); if (g) o.g = g; };
  const art = regel.split(' ')[0], rest = regel.slice(art.length + 1); h = nackt(h);
  if (art === 're') { for (const m of h.matchAll(new RegExp(rest, 'gis'))) { const n = text(m.groups?.n ?? m[1]); let u = ''; try { const x = m.groups?.u && new URL(m.groups.u.replace(/&amp;/g, '&'), base); if (/^https?:$/.test(x?.protocol)) u = x.href; } catch {} put(n.toLowerCase(), [n], u, gebiet(text(m.groups?.g))); } }
  else if (art === 'link') {
    const re = new RegExp('^' + rest + '/?$', 'i');
    for (const m of h.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gis)) {
      const l = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[1]); let u; try { u = new URL((l?.[1] ?? l?.[2] ?? l?.[3] ?? '').replace(/&amp;/g, '&'), base); } catch { continue; }
      if (u.host.replace('www.', '') !== new URL(base).host.replace('www.', '') || !re.test(u.pathname + (/\\\?/.test(rest) ? u.search : ''))) continue; u.hash = '';
      const inner = [...m[2].matchAll(/<(h\d|strong|b)\b[^>]*>(.*?)<\/\1>/gis)].map(x => text(x[2])), parts = m[2].split(/<(?:br|\/?(?:div|p|span|h\d|figure|small))\b[^>]*>/i).map(text).filter(Boolean);
      put(u.href, [...inner, text(m[2]), parts[0], text(/title="([^"]+)"/i.exec(m[1])?.[1])].filter(x => x && x.length < 70), u.href); out.get(u.href).s = u.search.length > 1 && !/[a-z]{3}/i.test(slug(u.pathname)) ? '' : slug(u.pathname + (/\\\?/.test(rest) ? u.search : ''));
    }
  } else throw new Error('unbekannte Leseregel ' + art);
  return [...out.values()].map(o => ({ ...o, n: [...new Set(o.n)].filter(x => !MENU.has(bare(x)) || !bare(x)) })).filter(o => o.n.length || o.s);
}
// ---- Zuordnen ----
const kf = new Map(), sf = new Map(), kat = k => { const f = shardOf(k); if (!kf.has(f)) kf.set(f, JSON.parse(readFileSync(`data/k/${f}.json`, 'utf8'))); return kf.get(f)[k]; };
const num = k => { const f = numShard(k); if (!sf.has(f)) sf.set(f, new Set([...readFileSync(`data/s/${f}.txt`, 'utf8').matchAll(/^#([^\t\n]+)\t/gm)].map(m => m[1]))); return sf.get(f).has(k); };
const kennt = k => !!k && !MENU.has(k) && k.length > 1 && !/^various|^\d+$/.test(k) && (kat(k) || num(k));
export const finde = o => { for (const n of [...o.n, ...o.n.map(pur), o.s || '']) if (bare(n).length > 1 && !MENU.has(bare(n))) for (const k of [bare(n), bare(n.replace(/&/g, ' and ')), bare('the ' + n), bare(n.replace(/^the /i, ''))]) if (kennt(k)) return { k, n }; return null; };
const klein = n => /\p{Ll}/u.test(n) || !/\p{Lu}{4}/u.test(n) ? n : n.toLowerCase().replace(/(^|[\s\-/&.(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\bDj\b/g, 'DJ').replace(/\bMc\b/g, 'MC');
/** Wörter, die in vielen Albumtiteln stehen, taugen allein nicht als eindeutiger Name */
let haeufig; const wort = k => { if (!haeufig) { haeufig = new Map(); for (let i = 0; i < 1024; i += 2) { const f = i.toString(16).padStart(3, '0'); for (const [, l] of Object.values(JSON.parse(readFileSync(`data/k/${f}.json`, 'utf8')))) for (const a of l) for (const w of new Set(bare(a[0]).split(' '))) haeufig.set(w, (haeufig.get(w) || 0) + 1); } } return haeufig.get(k) || 0; };
const ELEKTRO = /electro|techno|house|ambient|bass|dub|idm|synth|noise|experimental|drone|garage|jungle|drum and bass|trance|club|industrial|downtempo|breakbeat|disco|leftfield|juke|footwork|grime|hip hop|trip hop|krautrock|dance|acid|wave/;
const unklar = (k, a) => { const x = kat(k); if (!k.includes(' ') && (k.length < 5 || wort(k) > 4)) return true; const g = x?.[1].flatMap(y => y[5] || []) || []; return (a.ug || a.r[0] === 'elektronik') && (g.length ? g.length > 3 && !g.some(t => ELEKTRO.test(t)) : !k.includes(' ')); };

async function agentur(a, alt) {
  const l = []; let erst = ''; for (const u of seiten(a.roster)) { const r = await hol(u).catch(e => { if (l.length && e.status === 404) return null; throw e; }); if (!r) break; erst ||= r.u; l.push(...lesen(r.t, a.regel, r.u)); }
  const m = new Map(), offen = []; for (const o of l) { const f = finde(o); if (!f) { offen.push(o.n[0] || o.s); continue; } if (!m.has(f.k)) m.set(f.k, { ...o, ...f }); }
  const n = m.size + new Set(offen).size; if (!m.size) throw new Error('keine Namen erkannt'); if (!process.env.NEU && alt?.n && n < alt.n * 0.5) throw new Error(`nur noch ${n} statt ${alt.n} Namen`);
  if (process.env.ZEIG) console.log(`\n== ${a.name}: ${n} gelesen, ${m.size} zugeordnet\n   ja: ${[...m.values()].map(x => x.n + (x.g ? ` [${x.g}]` : '') + (unklar(x.k, a) ? '?' : '')).join('; ')}\n   offen: ${[...new Set(offen)].slice(0, 60).join('; ')}`);
  const pre = [...m.values()].map(x => x.u).filter(Boolean).reduce((p, u) => { while (!u.startsWith(p)) p = p.slice(0, -1); return p; }, [...m.values()].find(x => x.u)?.u || '');
  // [Schlüssel, Name, Link ohne gemeinsamen Anfang, Gebiet, 1 = bitte prüfen]
  return { n, at: today, p: pre, l: [...m.values()].map(x => { const e = [x.k, kat(x.k)?.[0] || (x.n === x.s ? klein(x.n.toUpperCase()) : klein(pur(x.n) || x.n)), x.u ? x.u.slice(pre.length) : '', x.g.slice(0, 60), unklar(x.k, a) ? 1 : 0]; while (e.length > 2 && !e.at(-1)) e.pop(); return e; }).sort((x, y) => x[0] < y[0] ? -1 : 1) };
}
if (process.argv[1]?.endsWith('build-booking.mjs')) {
  const alle = lies(readFileSync('tools/agenturen.txt', 'utf8')), nur = process.argv.slice(2).map(x => x.toLowerCase()), wahl = alle.filter(a => !nur.length || nur.some(x => a.name.toLowerCase().includes(x)));
  const alt = new Map((existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')).a : []).map(x => [x.id, x])), neu = new Map(), probleme = [];
  if (new Set(alle.map(a => a.id)).size !== alle.length) throw new Error('Eine Agentur steht doppelt in tools/agenturen.txt');
  let i = 0; await Promise.all(Array.from({ length: 6 }, async () => { while (i < wahl.length) { const a = wahl[i++]; try { neu.set(a.id, await agentur(a, alt.get(a.id))); console.log(`${a.name}: ${neu.get(a.id).l.length} von ${neu.get(a.id).n}`); } catch (e) { probleme.push(`${a.name}: ${e.cause?.code || e.message}${alt.has(a.id) ? `, Stand vom ${alt.get(a.id).at} bleibt` : ''}`); } } }));
  const a = alle.map(x => { const d = neu.get(x.id) || alt.get(x.id); return d && { id: x.id, name: x.name, ort: x.stadt, land: x.land, r: x.r, ...(x.ug && { ug: 1 }), web: seiten(x.roster)[0], ...(x.kontakt && { kontakt: x.kontakt }), ...(x.mail && { mail: x.mail }), n: d.n, at: d.at, p: d.p, l: d.l }; }).filter(Boolean);
  if (!process.env.ZEIG) { mkdirSync('data', { recursive: true }); writeFileSync(OUT, `{"stand":"${today}","a":[\n${a.map(x => JSON.stringify(x)).join(',\n')}\n]}\n`); }
  console.log(`${a.length} Agenturen, ${new Set(a.flatMap(x => x.l.map(y => y[0]))).size} Künstler`); probleme.forEach(p => console.log((process.env.GITHUB_ACTIONS ? '::warning::' : 'Achtung: ') + p));
}
