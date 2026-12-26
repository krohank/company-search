// Serves public/ on this computer with the same headers Vercel will send, so a
// blocked script shows up here and not after publishing.
//
//   npm start                  uses the project in public/js/firebase-config.js
//   npm run start:local        uses a pretend Firebase on this computer
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const PORT = Number(process.env.PORT ?? 4173);
const pretend = process.argv.includes('--emulators');
const root = path.resolve(import.meta.dirname, '../public');
const { headers: rules } = JSON.parse(await readFile(path.join(root, '../vercel.json'), 'utf8'));
const TYPES = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  csv: 'text/csv; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', txt: 'text/plain',
};
const PRETEND_CONFIG = `export const firebaseConfig = {
  apiKey: 'pretend', projectId: 'demo-company-search', authDomain: 'localhost',
  emulators: { auth: 'http://127.0.0.1:9099', firestore: ['127.0.0.1', 8080] },
};`;

createServer(async (request, response) => {
  const address = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  const file = path.join(root, address.endsWith('/') ? `${address}index.html` : address);
  const headers = { 'Cache-Control': 'public, max-age=0, must-revalidate' };
  for (const rule of rules) {
    if (new RegExp(`^${rule.source}$`).test(address)) rule.headers.forEach(({ key, value }) => { headers[key] = value; });
  }
  if (pretend) {
    headers['Content-Security-Policy'] = headers['Content-Security-Policy']
      .replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:9099 http://127.0.0.1:8080")
      .replace('frame-src', 'frame-src http://127.0.0.1:9099');
  }
  try {
    if (!file.startsWith(root + path.sep)) throw new Error('outside the folder');
    const type = path.extname(file).slice(1);
    let body = pretend && address === '/js/firebase-config.js' ? Buffer.from(PRETEND_CONFIG) : await readFile(file);
    if (/^(html|css|js|csv|svg)$/.test(type)) { body = gzipSync(body); headers['Content-Encoding'] = 'gzip'; }
    response.writeHead(200, { ...headers, 'Content-Type': TYPES[type] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404, { ...headers, 'Content-Type': 'text/plain' }).end('Nothing is here.');
  }
}).listen(PORT, () => console.log(`Open http://localhost:${PORT}${pretend ? ' (pretend Firebase, nothing is kept)' : ''}`));
