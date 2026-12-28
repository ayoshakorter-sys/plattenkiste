// Was gerade bei KEXP läuft: Sender aus Seattle, bei dem Menschen auflegen und ihre Titelliste offen ins Netz stellen.
import { rgId } from './catalog.js';
export const kexp = { list: [], at: 0, show: '', host: '', busy: false };
const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error('KEXP antwortet gerade nicht.'); return r.json(); };
export async function pullKexp(onUpdate, more) {
  if (kexp.busy || (!more && Date.now() - kexp.at < 100000)) return; kexp.busy = true;
  try {
    const last = kexp.list.at(-1), d = await get('https://api.kexp.org/v2/plays/?' + new URLSearchParams({ limit: 60, ...(more && last && { airdate_before: last.raw }) }));
    const l = d.results.filter(p => p.play_type === 'trackplay' && p.song && p.artist).map(p => ({ id: p.id, raw: p.airdate, t: Date.parse(p.airdate), song: p.song, artist: p.artist, title: p.album || p.song, year: +(p.release_date || '').slice(0, 4) || 0, rg: p.release_group_id ? rgId(p.release_group_id).slice(2) : '', img: (p.thumbnail_uri || p.image_uri || '').replace(/^http:/, 'https:'), label: p.labels?.[0] || '', live: !!p.is_live, x: String(p.comment || '').replace(/https?:\/\/\S+/g, '').trim().slice(0, 400) }));
    const have = new Map([...kexp.list, ...l].map(p => [p.id, p])); kexp.list = [...have.values()].sort((a, b) => b.t - a.t).slice(0, 400);
    if (!more) { kexp.at = Date.now(); const s = d.results[0]?.show_uri && await get(d.results[0].show_uri).catch(() => null); if (s) { kexp.show = s.program_name || ''; kexp.host = (s.host_names || []).join(', '); } }
    onUpdate();
  } finally { kexp.busy = false; }
}
