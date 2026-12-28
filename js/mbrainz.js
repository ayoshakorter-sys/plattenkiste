// Eine Schlange für alle Fragen an MusicBrainz: dort ist eine Anfrage pro Sekunde erlaubt. Was gerade auf dem Bildschirm
// gebraucht wird, kommt zuerst (erst die offene Seite der Reihe nach, dann das Neueste), Hintergrundarbeit nur, wenn sonst nichts wartet. War länger Ruhe,
// dürfen bis zu drei sichtbare Anfragen direkt hintereinander los; im Schnitt bleibt es bei einer pro Sekunde.
// Gemessen mit performance.now(), damit eine verstellte Uhr nichts aufhält.
const clock = () => performance.now(), GAP = 1050, BURST = 3, front = [], back = [], same = new Map(); let next = 0, flying = 0, timer = 0;
// Die Suche dort ist oft überlastet, direkte Abrufe gehen dann trotzdem. Nach mehreren Absagen eine Minute gar nicht erst warten.
const search = { fails: 0, until: 0 }, isSearch = p => /[?&]query=/.test(p), down = () => search.until > clock();
const here = () => globalThis.location?.hash;
export const searchDown = down;

/** JSON zu einem Pfad wie „artist/…?inc=…“, null wenn niemand antwortet oder es das nicht gibt */
export function mb(path, tries = 5, bg = false) {
  const old = same.get(path); if (old) { if (!bg && old.job.bg) lift(old.job); return old.promise; }
  const job = { path, left: isSearch(path) ? Math.min(tries, 3) : tries, n: 0, bg, at: here() }, promise = new Promise(r => { job.done = r; }).finally(() => same.delete(path));
  same.set(path, { job, promise }); (bg ? back : front).push(job); pump(); return promise;
}
function lift(job) { job.bg = false; job.at = here(); const i = back.indexOf(job); if (i >= 0) { back.splice(i, 1); front.push(job); pump(); } }
function pump() {
  if (timer && front.length) { clearTimeout(timer); timer = 0; } // wartete vielleicht nur für den Hintergrund
  if (timer || flying > 2 || !(front.length + back.length)) return;
  const wait = next - (front.length ? (BURST - 1) * GAP : 0) - clock(); if (wait > 0) { timer = setTimeout(() => { timer = 0; pump(); }, wait); return; }
  const i = front.findIndex(j => j.at === here()), job = (i >= 0 ? front.splice(i, 1)[0] : front.pop()) || back.shift(); if (isSearch(job.path) && down()) { job.done(null); return pump(); }
  next = Math.max(next, clock()) + GAP; flying++; ask(job).finally(() => { flying--; pump(); }); pump();
}
async function ask(job) {
  const r = await fetch('https://musicbrainz.org/ws/2/' + job.path + '&fmt=json', { signal: AbortSignal.timeout(20000) }).catch(() => null), s = isSearch(job.path);
  if (r?.ok) { if (s) search.fails = search.until = 0; return job.done(await r.json().catch(() => null)); }
  if (r && r.status >= 400 && r.status < 500 && r.status !== 429) return job.done(null); // gibt es nicht, noch einmal fragen hilft nicht
  if (s && ++search.fails >= 4) { search.fails = 0; search.until = clock() + 60000; }
  if (--job.left <= 0 || (s && down())) return job.done(null);
  setTimeout(() => { (job.bg ? back : front).push(job); pump(); }, 1200 + 800 * job.n++);
}
