// Gemeinsam für App und tools/build-catalog.mjs: in welcher Datei des Katalogs ein Künstler steht
import { norm } from './util.js';
export const SHARDS = 1024;
export const bare = s => norm(s).replace(/\s*[([].*?[)\]]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const hash = key => { let h = 2166136261; for (const c of new TextEncoder().encode(key)) h = Math.imul(h ^ c, 16777619) >>> 0; return h; };
export const shardOf = key => (hash(key) % SHARDS).toString(16).padStart(3, '0');
/** Dasselbe für das Nummern-Verzeichnis (data/s, tools/build-nummern.mjs) */
export const numShard = key => (hash(key) % 4096).toString(16).padStart(3, '0');
