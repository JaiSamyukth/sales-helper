// A tiny local web server. It only listens on this computer (127.0.0.1); nothing is sent anywhere.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nm = path.join(root, 'node_modules');

// URL prefix -> folder or file on disk
const routes = [
  ['/vendor/pdf.mjs', path.join(nm, 'pdfjs-dist/build/pdf.min.mjs')],
  ['/vendor/pdf.worker.mjs', path.join(nm, 'pdfjs-dist/build/pdf.worker.min.mjs')],
  ['/vendor/cmaps/', path.join(nm, 'pdfjs-dist/cmaps/')],
  ['/vendor/standard_fonts/', path.join(nm, 'pdfjs-dist/standard_fonts/')],
  ['/vendor/minisearch.js', path.join(nm, 'minisearch/dist/es/index.js')],
  ['/vendor/vosk.js', path.join(nm, 'vosk-browser/dist/vosk.js')],
  ['/models/', path.join(root, 'models/')],
  ['/', path.join(root, 'public/')],
];

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.gz': 'application/gzip',
  '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.bcmap': 'application/octet-stream',
};

function resolve(urlPath) {
  for (const [prefix, target] of routes) {
    if (prefix.endsWith('/')) {
      if (!urlPath.startsWith(prefix)) continue;
      const file = path.join(target, urlPath.slice(prefix.length) || 'index.html');
      if (file.startsWith(target)) return file;
      return null;
    }
    if (urlPath === prefix) return target;
  }
  return null;
}

export function createServer() {
  return http.createServer((req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (urlPath === '/api/models') {
      const dir = path.join(root, 'models');
      const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.tar.gz')) : [];
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(list));
    }
    const file = resolve(urlPath);
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('Not found');
    }
    res.writeHead(200, {
      'content-type': types[path.extname(file)] || 'application/octet-stream',
      'content-length': fs.statSync(file).size,
      'cache-control': urlPath.startsWith('/models/') ? 'max-age=31536000' : 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  });
}

function openBrowser(url) {
  if (process.env.NO_OPEN) return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch {}
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createServer();
  let port = Number(process.env.PORT) || 4173;
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && port < 4190) server.listen(++port, '127.0.0.1');
    else throw err;
  });
  server.on('listening', () => {
    const url = `http://localhost:${port}/`;
    console.log(`\n  Sales Helper is running:  ${url}\n  Keep this window open while you use it. Close it to stop.\n`);
    openBrowser(url);
  });
  server.listen(port, '127.0.0.1');
}
