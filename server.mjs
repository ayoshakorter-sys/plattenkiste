// Kleiner lokaler Server ohne Abhängigkeiten. Start: node server.mjs
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = 5173; // muss zur Redirect URI im Spotify Dashboard passen
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (req.headers.host?.startsWith('localhost')) {
      res.writeHead(302, { Location: url.href }).end();
      return;
    }
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).slice(1);
    const file = path.resolve(root, rel);
    if (!file.startsWith(root + path.sep) || rel.split('/').some(p => p.startsWith('.')) || !types[path.extname(file)]) throw 0;
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] + '; charset=utf-8', 'Cache-Control': 'no-cache' }).end(body);
  } catch {
    res.writeHead(404).end('Nicht gefunden');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Plattenkiste läuft: http://127.0.0.1:${PORT}/`))
  .on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} ist schon belegt. Läuft die App bereits?` : e); process.exit(1); });
