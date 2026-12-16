import './build.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const types = { html: 'text/html', css: 'text/css', js: 'text/javascript' };
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const allowed = /^\/(?:[a-f0-9]{32}\/)?(?:index\.html)?$|^\/(?:sound\.js|paper\.js|invitation\.(?:js|css))$/;
  const path = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
  try {
    const body = await readFile(allowed.test(pathname) ? 'dist' + path : 'dist/404.html');
    const mime = types[path.split('.').pop()] || types.html;
    response.writeHead(allowed.test(pathname) ? 200 : 404, {
      'Content-Type': mime + '; charset=utf-8', 'Cache-Control': 'no-store'
    });
    response.end(body);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});
server.listen(Number(process.env.PORT ?? 4173), '127.0.0.1', () => {
  console.log('Preview at http://127.0.0.1:' + server.address().port + '/');
});
