// Prüft, ob sw.js alle Programmdateien kennt: node tools/check-sw.mjs
import { readFileSync, readdirSync } from 'node:fs';
const list = [...readFileSync('sw.js', 'utf8').match(/\.\.\.\[(.*?)\]/)[1].matchAll(/'(.+?)'/g)].map(m => m[1]).sort().join();
const have = readdirSync('js').filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)).sort().join();
if (list !== have) { console.error('sw.js passt nicht:\n' + list + '\n' + have); process.exit(1); }
console.log('sw.js vollständig');
