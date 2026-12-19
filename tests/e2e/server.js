'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { once } = require('node:events');

const root = path.resolve(__dirname, '../..');
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2'
};

async function serve(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    const type = types[path.extname(file)];
    if (!type || !file.startsWith(root + path.sep)) throw new Error('资源不可用');
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': type });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
}

async function ensureServer(base) {
  try {
    const response = await fetch(base, { signal: AbortSignal.timeout(2000) });
    await response.body?.cancel();
    return null;
  } catch (error) {
    if (new URL(base).origin !== 'http://127.0.0.1:18813') throw error;
  }
  const server = http.createServer(serve);
  server.listen(18813, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

module.exports = { ensureServer };
