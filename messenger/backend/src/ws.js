// Минимальная реализация WebSocket-сервера (RFC 6455) на встроенных модулях Node.js
// + "хаб" реального времени: кто онлайн, рассылка событий пользователям и чатам.
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { q } from './db.js';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME = 1024 * 1024; // 1 МБ на одно сообщение по сокету

class WsConnection extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.fragments = [];
    this.fragOp = 0;
    this.closed = false;
    this.alive = true;
    socket.setNoDelay(true);
    socket.on('data', (d) => this.#onData(d));
    socket.on('close', () => this.#finish());
    socket.on('error', () => this.#finish());
  }

  #onData(chunk) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    while (this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0;
      const op = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let off = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        const big = this.buf.readBigUInt64BE(2);
        if (big > BigInt(MAX_FRAME)) return this.close(1009);
        len = Number(big);
        off = 10;
      }
      if (!masked) return this.close(1002); // клиент обязан маскировать кадры
      if (len > MAX_FRAME) return this.close(1009);
      if (this.buf.length < off + 4 + len) return;
      const mask = this.buf.subarray(off, off + 4);
      const payload = Buffer.from(this.buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      this.buf = this.buf.subarray(off + 4 + len);
      this.#onFrame(fin, op, payload);
      if (this.closed) return;
    }
  }

  #onFrame(fin, op, payload) {
    if (op === 0x8) return this.close(1000);             // close
    if (op === 0x9) return this.#write(0xa, payload);     // ping -> pong
    if (op === 0xa) { this.alive = true; return; }        // pong
    if (op === 0x1 || op === 0x2) { this.fragments = [payload]; this.fragOp = op; }
    else if (op === 0x0) this.fragments.push(payload);
    else return;
    if (!fin) return;
    const data = Buffer.concat(this.fragments);
    this.fragments = [];
    if (this.fragOp === 0x1) this.emit('message', data.toString('utf8'));
  }

  #write(op, payload) {
    if (this.closed || this.socket.destroyed) return;
    const len = payload.length;
    let header;
    if (len < 126) header = Buffer.from([0x80 | op, len]);
    else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | op; header[1] = 126; header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | op; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2);
    }
    this.socket.write(Buffer.concat([header, payload]));
  }

  send(obj) {
    this.#write(0x1, Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj)));
  }

  ping() { this.#write(0x9, Buffer.alloc(0)); }

  close(code = 1000) {
    if (this.closed) return;
    const p = Buffer.alloc(2);
    p.writeUInt16BE(code);
    this.#write(0x8, p);
    this.socket.end();
    this.#finish();
  }

  #finish() {
    if (this.closed) return;
    this.closed = true;
    this.socket.destroy();
    this.emit('close');
  }
}

export function acceptUpgrade(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    return null;
  }
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  return new WsConnection(socket);
}

// ───────────────────────── Хаб ─────────────────────────

const clients = new Map(); // userId -> Set<WsConnection>

export const isOnline = (userId) => clients.has(userId);

export function sendToUser(userId, event) {
  const set = clients.get(userId);
  if (!set) return;
  const data = JSON.stringify(event);
  for (const ws of set) ws.send(data);
}

export function sendToUsers(userIds, event, exceptUserId) {
  for (const id of new Set(userIds)) if (id !== exceptUserId) sendToUser(id, event);
}

export function chatMemberIds(chatId) {
  return q('SELECT user_id FROM chat_members WHERE chat_id = ?').all(chatId).map((r) => r.user_id);
}

export function sendToChat(chatId, event, exceptUserId) {
  sendToUsers(chatMemberIds(chatId), event, exceptUserId);
}

// Все, у кого есть общий чат с пользователем (им показываем онлайн-статус)
function contactsOf(userId) {
  return q(`SELECT DISTINCT m2.user_id AS id FROM chat_members m1
            JOIN chat_members m2 ON m2.chat_id = m1.chat_id
            WHERE m1.user_id = ? AND m2.user_id != ?`).all(userId, userId).map((r) => r.id);
}

function broadcastPresence(userId, online) {
  const lastSeen = Date.now();
  if (!online) q('UPDATE users SET last_seen = ? WHERE id = ?').run(lastSeen, userId);
  sendToUsers(contactsOf(userId), { type: 'presence', userId, online, lastSeen });
}

export function registerClient(userId, ws, onMessage) {
  let set = clients.get(userId);
  const first = !set;
  if (!set) clients.set(userId, (set = new Set()));
  set.add(ws);
  if (first) broadcastPresence(userId, true);

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    try { onMessage(userId, msg, ws); } catch (e) { if (!e.status) console.error('ws handler error', e); }
  });
  ws.on('close', () => {
    set.delete(ws);
    if (set.size === 0) {
      clients.delete(userId);
      broadcastPresence(userId, false);
    }
  });
  ws.send({ type: 'hello', userId });
}

// Проверка "живости" соединений
setInterval(() => {
  for (const set of clients.values()) {
    for (const ws of set) {
      if (!ws.alive) { ws.close(1001); continue; }
      ws.alive = false;
      ws.ping();
    }
  }
}, 30000).unref();
