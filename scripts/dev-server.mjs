import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const root = path.resolve(process.cwd(), 'public');
const port = 1420;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon'
};

function send(res, code, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url || '/');
  const requestPath = decodeURIComponent(parsed.pathname || '/');
  const filePath = path.join(root, requestPath === '/' ? 'index.html' : requestPath.slice(1));

  if (!filePath.startsWith(root)) {
    send(res, 403, 'Forbidden');
    return;
  }

  let target = filePath;
  if (!existsSync(target)) {
    target = path.join(root, 'index.html');
  }

  if (!existsSync(target)) {
    send(res, 404, 'Not Found');
    return;
  }

  const ext = path.extname(target).toLowerCase();
  const type = types[ext] || 'application/octet-stream';
  const size = statSync(target).size;
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': size,
    'Cache-Control': 'no-store'
  });
  createReadStream(target).pipe(res);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`static server ready at http://127.0.0.1:${port}`);
});

