// Local development server. On Vercel, public/ and api/ are served directly.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const ROUTES = ['transcribe', 'polish', 'translate', 'speak'];
const port = process.env.PORT || 3000;

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(await readFile(new URL('./public/index.html', import.meta.url)));
  }
  const name = pathname.replace('/api/', '');
  if (req.method !== 'POST' || !ROUTES.includes(name)) {
    res.statusCode = 404;
    return res.end('Not found');
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const { POST } = await import(`./api/${name}.js`);
  const out = await POST(new Request(`http://localhost${pathname}`, {
    method: 'POST',
    headers: { 'content-type': req.headers['content-type'] || '' },
    body: Buffer.concat(chunks),
  }));
  res.writeHead(out.status, { 'Content-Type': 'application/json' });
  res.end(await out.text());
}).listen(port, '127.0.0.1', () => console.log(`Voice Postcard: http://localhost:${port}`));
