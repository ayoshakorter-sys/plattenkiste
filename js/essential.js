// Welche Alben eines Künstlers muss man kennen? Stimmen von MusicBrainz und Hörerzahlen von ListenBrainz, ohne Best-ofs, Livealben und Bootlegs.
// Für bekannte Künstler liegt die Auswahl fertig in data/w (tools/build-wichtig.mjs), alle anderen werden beim Öffnen gefragt.
import { mb, rgId, rgCover, uuid } from './catalog.js';
import { mbidOf } from './bio.js';
import { askMB, POP, rank } from './rank.js';
import { bare, numShard, twin } from './shard.js';
import { db, sleep } from './util.js';

let store; const jobs = new Map(), files = new Map(), load = async () => store ||= await db.get('wichtig').catch(() => null) || {}; load();
export const cachedEssentials = id => store?.[id] || null;
const full = l => l.map(([rg, year, title]) => ({ title, year, rg: rg.length > 22 ? rgId(rg).slice(2) : rg, img: rgCover(rg.length > 22 ? rg : uuid(rg)) }));
async function ready(name, titles) {
  const k = bare(name), f = numShard(k).at(-1); if (!files.has(f)) files.set(f, fetch(`data/w/${f}.json`).then(r => r.ok ? r.json() : {}).catch(() => { files.delete(f); return {}; }));
  const l = (await files.get(f))[k]; if (!l) return null;
  // Namensvettern: mindestens ein Album muss sich mit dem decken, was über diesen Künstler schon bekannt ist
  const have = new Set(titles.map(twin)); return !have.size || l.some(x => have.has(twin(x[2]))) ? { top: full(l), other: [] } : null;
}
/** Nur was schon vorliegt, ohne jemanden zu fragen */
export const quick = async (id, name, titles) => { await load(); return store[id]?.top.length ? store[id] : ready(name, titles).catch(() => null); };
async function build(id, name, titles) {
  const done = await ready(name, titles); if (done) return done;
  const m = await mbidOf(id, name, titles); if (m === null) return null; if (!m) return { top: [], other: [] };
  const pop = fetch(POP + m, { signal: AbortSignal.timeout(20000) }).then(r => r.ok ? r.json() : null).catch(() => null), all = [];
  for (let off = 0; off < 300; off += 100) {
    const d = await mb(askMB(m, off), 5); if (!d) return null;
    all.push(...d['release-groups']); if (all.length >= d['release-group-count'] || !d['release-groups'].length) break; await sleep(1000);
  }
  const r = rank(all, new Map((await pop || []).map(x => [x.release_group_mbid, x.total_user_count || 0]))); return { ...r, top: full(r.top) };
}
/** { top: Alben, wichtigste zuerst, other: Titel von Livealben und Zusammenstellungen }. Einen Monat gemerkt, null bei Störung. */
export async function essentials(id, name, titles = []) {
  await load(); const old = store[id]; if (old && old.t > Date.now() - 30 * 864e5) return old;
  if (!jobs.has(id)) jobs.set(id, build(id, name, titles).then(async x => { if (!x) return old || null; store[id] = { ...x, t: Date.now() }; Object.entries(store).sort((a, b) => b[1].t - a[1].t).slice(300).forEach(([k]) => delete store[k]); await db.set('wichtig', store).catch(() => {}); return store[id]; }).catch(() => old || null).finally(() => jobs.delete(id)));
  return jobs.get(id);
}
