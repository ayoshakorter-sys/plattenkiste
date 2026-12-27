import { db } from './util.js';
// Notizen liegen nur auf diesem Gerät (und im Backup): Spotify hat keinen Platz für Texte pro Album.
export const notes = { all: {}, async load() { this.all = await db.get('notes') || {}; }, of(id) { return this.all[id] || ''; },
  async set(id, t) { if (t.trim()) this.all[id] = t.trim(); else delete this.all[id]; await db.set('notes', this.all); } };
