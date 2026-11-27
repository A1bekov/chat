// Точка входа бэкенда: REST API + WebSocket + раздача файлов и стикеров
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { q } from './db.js';
import { HttpError, sendJson } from './http.js';
import { userIdByToken, tokenFromRequest } from './auth.js';
import { router, onSocketMessage } from './routes.js';
import { acceptUpgrade, registerClient } from './ws.js';
import { loadStickers } from './stickers.js';

fs.mkdirSync(config.uploadsDir, { recursive: true });
loadStickers();

function setCors(req, res) {
  const origin = req.headers.origin;
  const allowed = config.corsOrigin === '*' ? (origin || '*')
    : config.corsOrigin.split(',').map((s) => s.trim()).includes(origin) ? origin : '';
  if (allowed) res.setHeader('Access-Control-Allow-Origin', allowed);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,X-File-Name');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function serveFile(res, filePath, headers = {}) {
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Не найдено');
    }
    res.writeHead(200, {
      'Content-Length': st.size,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function serveUpload(res, name) {
  const f = q('SELECT * FROM files WHERE stored_name = ?').get(name);
  if (!f) { res.writeHead(404); return res.end(); }
  const inline = /^image\/(png|jpeg|gif|webp)$/.test(f.mime) || /^(audio|video)\//.test(f.mime);
  serveFile(res, path.join(config.uploadsDir, f.stored_name), {
    'Content-Type': f.mime,
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
  });
}

const server = http.createServer(async (req, res) => {
  setCors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  const url = new URL(req.url, 'http://localhost');
  const { pathname } = url;

  try {
    if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
      return serveUpload(res, path.basename(pathname));
    }
    if (req.method === 'GET' && pathname.startsWith('/stickers/')) {
      const rel = path.normalize(decodeURIComponent(pathname.slice('/stickers/'.length)));
      if (rel.startsWith('..') || path.isAbsolute(rel) || !rel.endsWith('.svg')) throw new HttpError(404, 'Не найдено');
      return serveFile(res, path.join(config.stickersDir, rel), { 'Content-Type': 'image/svg+xml' });
    }
    if (pathname === '/' || pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, name: 'Messenger API', time: Date.now() });
    }

    const found = router.match(req.method, pathname);
    if (!found) throw new HttpError(404, 'Маршрут не найден');
    if (found.notAllowed) throw new HttpError(405, 'Метод не поддерживается');

    const ctx = { url, params: found.params, token: tokenFromRequest(req, null), userId: null };
    if (!found.route.opts.public) {
      ctx.userId = userIdByToken(ctx.token);
      if (!ctx.userId) throw new HttpError(401, 'Требуется вход');
    }

    const result = await found.route.handler(req, ctx);
    if (result && typeof result === 'object' && 'status' in result && 'body' in result) {
      sendJson(res, result.status, result.body);
    } else {
      sendJson(res, 200, result ?? { ok: true });
    }
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    if (!res.headersSent) sendJson(res, e.status || 500, { error: e instanceof HttpError ? e.message : 'Ошибка сервера' });
  }
});

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/ws') return socket.destroy();
  const userId = userIdByToken(tokenFromRequest(req, url));
  if (!userId) {
    socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
    return;
  }
  const ws = acceptUpgrade(req, socket);
  if (ws) registerClient(userId, ws, onSocketMessage);
});

server.listen(config.port, config.host, () => {
  console.log(`✅ Бэкенд запущен: http://localhost:${config.port}  (WebSocket: ws://localhost:${config.port}/ws)`);
  console.log(`   База данных: ${config.dbPath}`);
});
