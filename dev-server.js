// Local development server. On Vercel, public/ and api/ are served directly.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const ROUTES = ['transcribe', 'polish', 'translate', 'speak', 'card', 'open', 'still', 'portrait'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const port = process.env.PORT || 3000;

async function serve(req, res) {
  const url = new URL(req.url, `http://localhost:${port}`);
  const shared = url.pathname.match(/^\/c\/([\w-]+)$/);
  if (shared) url.href = `${url.origin}/api/open?id=${shared[1]}`;

  if (url.pathname.startsWith('/api/')) {
    const name = url.pathname.slice(5);
    const handler = ROUTES.includes(name) && (await import(`./api/${name}.js`))[req.method];
    if (!handler) return res.writeHead(404).end('Not found');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const hasBody = !['GET', 'HEAD'].includes(req.method) && chunks.length;
    const out = await handler(new Request(url, { method: req.method, headers: req.headers, body: hasBody ? Buffer.concat(chunks) : undefined }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    return res.end(Buffer.from(await out.arrayBuffer()));
  }

  const file = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!/^\/[\w-]+\.\w+$/.test(file)) return res.writeHead(404).end('Not found');
  const data = await readFile(new URL(`./public${file}`, import.meta.url)).catch(() => null);
  if (!data) return res.writeHead(404).end('Not found');
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }).end(data);
}

createServer((req, res) => serve(req, res).catch((err) => {
  console.error(err);
  res.writeHead(500).end('Server error');
})).listen(port, '127.0.0.1', () => console.log(`BolChitthi: http://localhost:${port}`));
