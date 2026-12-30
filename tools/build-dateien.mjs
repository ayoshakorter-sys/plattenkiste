// Liste aller Dateien der Oberfläche mit Prüfsumme (dateien.json). Danach erneuert sich die Mac-App: node tools/build-dateien.mjs
// Dieselbe Auswahl wie in native/build.sh. icon-512.png fehlt, weil der Mac dort sein eigenes Logo hat.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const skip = f => /(^|\/)\.|^data\/(s|g|logo)\/|^icons\/icon-512\.png$/.test(f), files = {};
for (const top of ['index.html', 'version.json', 'style.css', 'sw.js', 'manifest.webmanifest']) files[top] = 1;
for (const d of ['js', 'icons', 'data', 'lib']) for (const e of readdirSync(d, { recursive: true, withFileTypes: true })) if (e.isFile()) files[`${e.parentPath}/${e.name}`] = 1;
const out = {}; for (const f of Object.keys(files).filter(f => !skip(f)).sort()) out[f] = createHash('sha256').update(readFileSync(f)).digest('hex');
writeFileSync('dateien.json', JSON.stringify({ build: JSON.parse(readFileSync('version.json', 'utf8')).build, files: out }));
console.log(Object.keys(out).length + ' Dateien');
