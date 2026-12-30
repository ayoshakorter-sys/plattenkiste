import { db } from './util.js';
// Notizen liegen nur auf diesem Gerät (und im Backup): Spotify hat keinen Platz für Texte pro Album.
let tell = () => {}; export const onNote = f => { tell = f; };
export const notes = { all: {}, async load() { this.all = await db.get('notes') || {}; }, of(id) { return this.all[id] || ''; },
  async set(id, t) { if (t.trim()) this.all[id] = t.trim(); else delete this.all[id]; await db.set('notes', this.all); tell(id, t.trim()); },
  async nimm(id, t) { if ((this.all[id] || '') === t) return false; if (t) this.all[id] = t; else delete this.all[id]; await db.set('notes', this.all); return true; } };
