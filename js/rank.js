// Gemeinsam für App und tools/build-wichtig.mjs: welche Alben eines Künstlers wichtig sind
import { twin } from './shard.js';
const second = r => (r['secondary-types'] || []).filter(t => t !== 'Soundtrack');
/** all: Alben eines Künstlers von MusicBrainz mit Bewertungen, users: Map von Nummer auf Hörer bei ListenBrainz.
    Gibt { top: [[Nummer, Jahr, Titel]], other: Titel von Livealben und Zusammenstellungen } */
export function rank(all, users) {
  const studio = all.filter(r => !second(r).length), other = [...new Set(all.filter(r => second(r).length).map(r => twin(r.title)))]; if (studio.length < 7) return { top: [], other };
  const votes = r => (r.rating?.['votes-count'] || 0) * (r.rating?.value || 0), heard = r => users.get(r.id) || 0;
  const maxV = Math.max(1, ...studio.map(votes)), maxU = Math.max(1, ...studio.map(heard)), w = !users.size ? 1 : maxV < 12 ? 0.2 : 0.55; // wenige Stimmen sagen wenig, dann zählen die Hörer
  const top = studio.map(r => ({ r, s: votes(r) / maxV * w + heard(r) / maxU * (1 - w) })).filter(x => x.s > 0.02).sort((a, b) => b.s - a.s).slice(0, Math.min(12, Math.max(4, Math.round(studio.length * 0.35))));
  return { other, top: top.map(({ r }) => [r.id, +(r['first-release-date'] || '').slice(0, 4) || 0, r.title]) };
}
export const askMB = (m, off) => 'release-group?' + new URLSearchParams({ artist: m, type: 'album', 'release-group-status': 'website-default', inc: 'ratings', limit: 100, offset: off });
export const POP = 'https://api.listenbrainz.org/1/popularity/top-release-groups-for-artist/';
