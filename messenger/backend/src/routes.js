import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, q, tx } from './db.js';
import { config } from './config.js';
import { Router, fail, readJson, readBody, str, int } from './http.js';
import { hashPassword, verifyPassword, createSession, deleteSession, randomColor } from './auth.js';
import { isOnline, sendToUser, sendToUsers, sendToChat, chatMemberIds } from './ws.js';
import { findSticker, stickerPacks } from './stickers.js';

export const router = new Router();

// ───────────────────────── Сериализация ─────────────────────────

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    bio: u.bio,
    avatarUrl: u.avatar_url,
    color: u.color,
    online: isOnline(u.id),
    lastSeen: u.last_seen,
  };
}

const getUser = (id) => q('SELECT * FROM users WHERE id = ?').get(id);

const placeholders = (n) => Array(n).fill('?').join(',');

function serializeMessages(rows) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const replyIds = [...new Set(rows.map((r) => r.reply_to_id).filter(Boolean))];

  const reactions = new Map();
  for (const r of db.prepare(`SELECT message_id, emoji, user_id FROM reactions
      WHERE message_id IN (${placeholders(ids.length)}) ORDER BY created_at`).all(...ids)) {
    let list = reactions.get(r.message_id);
    if (!list) reactions.set(r.message_id, (list = []));
    let item = list.find((x) => x.emoji === r.emoji);
    if (!item) list.push((item = { emoji: r.emoji, users: [] }));
    item.users.push(r.user_id);
  }

  const replies = new Map();
  if (replyIds.length) {
    for (const r of db.prepare(`SELECT m.id, m.type, m.text, m.meta, m.deleted_at, m.sender_id, u.display_name
        FROM messages m LEFT JOIN users u ON u.id = m.sender_id
        WHERE m.id IN (${placeholders(replyIds.length)})`).all(...replyIds)) {
      const meta = r.meta ? JSON.parse(r.meta) : null;
      replies.set(r.id, {
        id: r.id,
        senderId: r.sender_id,
        senderName: r.display_name || 'Удалённый пользователь',
        type: r.type,
        deleted: !!r.deleted_at,
        text: r.deleted_at ? '' : r.text.slice(0, 200),
        stickerUrl: !r.deleted_at && r.type === 'sticker' ? meta?.url : undefined,
        fileName: !r.deleted_at && meta?.file ? meta.file.name : undefined,
      });
    }
  }

  return rows.map((m) => ({
    id: m.id,
    chatId: m.chat_id,
    senderId: m.sender_id,
    sender: m.sender_id
      ? { id: m.sender_id, displayName: m.sender_name, avatarUrl: m.sender_avatar, color: m.sender_color }
      : null,
    type: m.type,
    text: m.deleted_at ? '' : m.text,
    meta: m.deleted_at ? null : (m.meta ? JSON.parse(m.meta) : null),
    replyTo: m.reply_to_id ? replies.get(m.reply_to_id) || null : null,
    reactions: reactions.get(m.id) || [],
    editedAt: m.edited_at,
    deleted: !!m.deleted_at,
    createdAt: m.created_at,
  }));
}

const MSG_SELECT = `SELECT m.*, u.display_name AS sender_name, u.avatar_url AS sender_avatar, u.color AS sender_color
  FROM messages m LEFT JOIN users u ON u.id = m.sender_id`;

const getMessage = (id) => serializeMessages(q(`${MSG_SELECT} WHERE m.id = ?`).all(id))[0] || null;

function serializeChat(chatId, userId, { withMembers = false } = {}) {
  const c = q(`SELECT c.*, cm.role, cm.last_read_id, cm.muted FROM chats c
      JOIN chat_members cm ON cm.chat_id = c.id AND cm.user_id = ? WHERE c.id = ?`).get(userId, chatId);
  if (!c) return null;

  const lastRow = q(`${MSG_SELECT} WHERE m.chat_id = ? ORDER BY m.id DESC LIMIT 1`).all(chatId);
  const lastMessage = serializeMessages(lastRow)[0] || null;
  const unread = q(`SELECT COUNT(*) AS n FROM messages WHERE chat_id = ? AND id > ?
      AND sender_id IS NOT NULL AND sender_id != ? AND deleted_at IS NULL`).get(chatId, c.last_read_id, userId).n;
  const membersCount = q('SELECT COUNT(*) AS n FROM chat_members WHERE chat_id = ?').get(chatId).n;
  // До какого сообщения прочитали другие участники (для галочек ✓✓)
  const othersReadId = q('SELECT MAX(last_read_id) AS id FROM chat_members WHERE chat_id = ? AND user_id != ?')
    .get(chatId, userId).id || 0;

  const chat = {
    id: c.id,
    type: c.type,
    title: c.title,
    description: c.description,
    avatarUrl: c.avatar_url,
    color: c.color,
    createdBy: c.created_by,
    createdAt: c.created_at,
    myRole: c.role,
    muted: !!c.muted,
    lastReadId: c.last_read_id,
    othersReadId,
    unread,
    membersCount,
    lastMessage,
    peer: null,
  };

  const needMembers = withMembers || c.type === 'private';
  if (needMembers) {
    const members = q(`SELECT u.*, cm.role, cm.last_read_id FROM chat_members cm
        JOIN users u ON u.id = cm.user_id WHERE cm.chat_id = ?
        ORDER BY CASE cm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.display_name`).all(chatId);
    chat.members = members.map((m) => ({ ...publicUser(m), role: m.role, lastReadId: m.last_read_id }));
    if (c.type === 'private') {
      chat.peer = chat.members.find((m) => m.id !== userId) || chat.members[0];
      chat.title = chat.peer.displayName;
      chat.avatarUrl = chat.peer.avatarUrl;
      chat.color = chat.peer.color;
    }
  }
  return chat;
}

function membership(chatId, userId) {
  const m = q(`SELECT cm.*, c.type FROM chat_members cm JOIN chats c ON c.id = cm.chat_id
      WHERE cm.chat_id = ? AND cm.user_id = ?`).get(chatId, userId);
  if (!m) fail(404, 'Чат не найден');
  return m;
}

const isAdmin = (m) => m.role === 'owner' || m.role === 'admin';

function insertMessage({ chatId, senderId, type, text = '', meta = null, replyToId = null }) {
  const r = q(`INSERT INTO messages (chat_id, sender_id, type, text, meta, reply_to_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(chatId, senderId, type, text, meta ? JSON.stringify(meta) : null, replyToId, Date.now());
  return Number(r.lastInsertRowid);
}

function systemMessage(chatId, actorId, action, extra = {}) {
  const actor = getUser(actorId);
  const id = insertMessage({
    chatId, senderId: null, type: 'system',
    meta: { action, actorId, actorName: actor?.display_name, ...extra },
  });
  const message = getMessage(id);
  sendToChat(chatId, { type: 'message:new', message });
  return message;
}

function notifyChatUpdated(chatId) {
  for (const uid of chatMemberIds(chatId)) {
    sendToUser(uid, { type: 'chat:updated', chat: serializeChat(chatId, uid, { withMembers: true }) });
  }
}

function fileById(fileId, userId) {
  const f = q('SELECT * FROM files WHERE id = ?').get(String(fileId || ''));
  if (!f) fail(400, 'Файл не найден');
  if (userId && f.user_id !== userId) fail(403, 'Чужой файл');
  return f;
}

const fileJson = (f) => ({
  id: f.id, url: `/uploads/${f.stored_name}`, name: f.name, mime: f.mime, size: f.size,
});

// ───────────────────────── Авторизация ─────────────────────────

router.post('/api/auth/register', async (req) => {
  const body = await readJson(req);
  const username = str(body.username, { min: 3, max: 32, name: 'Логин' }).toLowerCase();
  if (!/^[a-z0-9_.]+$/.test(username)) fail(400, 'Логин: только латиница, цифры, _ и .');
  const displayName = str(body.displayName || username, { min: 1, max: 64, name: 'Имя' });
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 6) fail(400, 'Пароль: минимум 6 символов');
  if (q('SELECT 1 FROM users WHERE username = ?').get(username)) fail(409, 'Такой логин уже занят');

  const r = q(`INSERT INTO users (username, display_name, password_hash, color, created_at)
      VALUES (?, ?, ?, ?, ?)`).run(username, displayName, hashPassword(password), randomColor(), Date.now());
  const userId = Number(r.lastInsertRowid);
  return { status: 201, body: { token: createSession(userId), user: publicUser(getUser(userId)) } };
}, { public: true });

router.post('/api/auth/login', async (req) => {
  const body = await readJson(req);
  const username = str(body.username, { max: 32, name: 'Логин' }).toLowerCase();
  const u = q('SELECT * FROM users WHERE username = ?').get(username);
  if (!u || !verifyPassword(String(body.password || ''), u.password_hash)) fail(401, 'Неверный логин или пароль');
  return { token: createSession(u.id), user: publicUser(u) };
}, { public: true });

router.post('/api/auth/logout', async (req, ctx) => {
  deleteSession(ctx.token);
  return { ok: true };
});

// ───────────────────────── Профиль и пользователи ─────────────────────────

router.get('/api/me', (req, ctx) => publicUser(getUser(ctx.userId)));

router.patch('/api/me', async (req, ctx) => {
  const body = await readJson(req);
  const u = getUser(ctx.userId);
  const displayName = body.displayName !== undefined ? str(body.displayName, { min: 1, max: 64, name: 'Имя' }) : u.display_name;
  const bio = body.bio !== undefined ? str(body.bio, { max: 300, name: 'О себе' }) : u.bio;
  let avatar = u.avatar_url;
  if (body.avatarFileId === null) avatar = null;
  else if (body.avatarFileId) {
    const f = fileById(body.avatarFileId, ctx.userId);
    if (!f.mime.startsWith('image/')) fail(400, 'Аватар должен быть картинкой');
    avatar = fileJson(f).url;
  }
  q('UPDATE users SET display_name = ?, bio = ?, avatar_url = ? WHERE id = ?').run(displayName, bio, avatar, ctx.userId);

  if (body.newPassword) {
    if (!verifyPassword(String(body.oldPassword || ''), u.password_hash)) fail(400, 'Старый пароль неверный');
    if (String(body.newPassword).length < 6) fail(400, 'Пароль: минимум 6 символов');
    q('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(body.newPassword)), ctx.userId);
  }

  const user = publicUser(getUser(ctx.userId));
  const contacts = q(`SELECT DISTINCT m2.user_id AS id FROM chat_members m1
      JOIN chat_members m2 ON m2.chat_id = m1.chat_id WHERE m1.user_id = ?`).all(ctx.userId).map((r) => r.id);
  sendToUsers(contacts, { type: 'user:updated', user });
  return user;
});

router.get('/api/users/search', (req, ctx) => {
  const term = (ctx.url.searchParams.get('q') || '').trim().replace(/^@/, '');
  if (!term) return [];
  const like = `%${term.replace(/[%_\\]/g, (c) => '\\' + c)}%`;
  return q(`SELECT * FROM users WHERE id != ? AND (username LIKE ? ESCAPE '\\' OR display_name LIKE ? ESCAPE '\\')
      ORDER BY username LIMIT 30`).all(ctx.userId, like, like).map(publicUser);
});

router.get('/api/users/:id', (req, ctx) => {
  const u = getUser(int(ctx.params.id));
  if (!u) fail(404, 'Пользователь не найден');
  return publicUser(u);
});

// ───────────────────────── Чаты ─────────────────────────

router.get('/api/chats', (req, ctx) => {
  const ids = q('SELECT chat_id FROM chat_members WHERE user_id = ?').all(ctx.userId).map((r) => r.chat_id);
  return ids
    .map((id) => serializeChat(id, ctx.userId))
    .filter((c) => c.type === 'group' || c.lastMessage)
    .sort((a, b) => (b.lastMessage?.createdAt || b.createdAt) - (a.lastMessage?.createdAt || a.createdAt));
});

router.get('/api/chats/:id', (req, ctx) => {
  const chatId = int(ctx.params.id);
  membership(chatId, ctx.userId);
  return serializeChat(chatId, ctx.userId, { withMembers: true });
});

router.post('/api/chats/private', async (req, ctx) => {
  const body = await readJson(req);
  const otherId = int(body.userId, 'userId');
  if (!getUser(otherId)) fail(404, 'Пользователь не найден');
  const key = [ctx.userId, otherId].sort((a, b) => a - b).join(':');
  let chat = q('SELECT id FROM chats WHERE private_key = ?').get(key);
  if (!chat) {
    const chatId = tx(() => {
      const now = Date.now();
      const id = Number(q(`INSERT INTO chats (type, private_key, created_by, created_at) VALUES ('private', ?, ?, ?)`)
        .run(key, ctx.userId, now).lastInsertRowid);
      const add = q('INSERT OR IGNORE INTO chat_members (chat_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)');
      add.run(id, ctx.userId, 'member', now);
      add.run(id, otherId, 'member', now);
      return id;
    });
    chat = { id: chatId };
  }
  return serializeChat(chat.id, ctx.userId, { withMembers: true });
});

router.post('/api/chats/group', async (req, ctx) => {
  const body = await readJson(req);
  const title = str(body.title, { min: 1, max: 64, name: 'Название' });
  const description = str(body.description || '', { max: 300, name: 'Описание' });
  const memberIds = [...new Set((Array.isArray(body.memberIds) ? body.memberIds : []).map(Number))]
    .filter((id) => id !== ctx.userId && getUser(id));
  let avatar = null;
  if (body.avatarFileId) avatar = fileJson(fileById(body.avatarFileId, ctx.userId)).url;

  const chatId = tx(() => {
    const now = Date.now();
    const id = Number(q(`INSERT INTO chats (type, title, description, avatar_url, color, created_by, created_at)
        VALUES ('group', ?, ?, ?, ?, ?, ?)`).run(title, description, avatar, randomColor(), ctx.userId, now).lastInsertRowid);
    const add = q('INSERT INTO chat_members (chat_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)');
    add.run(id, ctx.userId, 'owner', now);
    for (const uid of memberIds) add.run(id, uid, 'member', now);
    return id;
  });
  systemMessage(chatId, ctx.userId, 'created', { title });
  notifyChatUpdated(chatId);
  return { status: 201, body: serializeChat(chatId, ctx.userId, { withMembers: true }) };
});

router.patch('/api/chats/:id', async (req, ctx) => {
  const chatId = int(ctx.params.id);
  const m = membership(chatId, ctx.userId);
  const body = await readJson(req);

  if (body.muted !== undefined) {
    q('UPDATE chat_members SET muted = ? WHERE chat_id = ? AND user_id = ?').run(body.muted ? 1 : 0, chatId, ctx.userId);
  }
  const wantsEdit = body.title !== undefined || body.description !== undefined || body.avatarFileId !== undefined;
  if (wantsEdit) {
    if (m.type !== 'group') fail(400, 'Личный чат нельзя переименовать');
    if (!isAdmin(m)) fail(403, 'Только администраторы могут менять группу');
    const c = q('SELECT * FROM chats WHERE id = ?').get(chatId);
    const title = body.title !== undefined ? str(body.title, { min: 1, max: 64, name: 'Название' }) : c.title;
    const description = body.description !== undefined ? str(body.description, { max: 300, name: 'Описание' }) : c.description;
    let avatar = c.avatar_url;
    if (body.avatarFileId === null) avatar = null;
    else if (body.avatarFileId) avatar = fileJson(fileById(body.avatarFileId, ctx.userId)).url;
    q('UPDATE chats SET title = ?, description = ?, avatar_url = ? WHERE id = ?').run(title, description, avatar, chatId);
    if (title !== c.title) systemMessage(chatId, ctx.userId, 'renamed', { title });
    notifyChatUpdated(chatId);
  }
  return serializeChat(chatId, ctx.userId, { withMembers: true });
});

router.post('/api/chats/:id/members', async (req, ctx) => {
  const chatId = int(ctx.params.id);
  const m = membership(chatId, ctx.userId);
  if (m.type !== 'group') fail(400, 'Это не группа');
  const body = await readJson(req);
  const ids = [...new Set((Array.isArray(body.userIds) ? body.userIds : []).map(Number))].filter((id) => getUser(id));
  const added = [];
  const now = Date.now();
  for (const uid of ids) {
    const r = q('INSERT OR IGNORE INTO chat_members (chat_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)')
      .run(chatId, uid, 'member', now);
    if (r.changes) added.push(uid);
  }
  if (added.length) {
    const names = added.map((id) => getUser(id).display_name);
    systemMessage(chatId, ctx.userId, 'added', { userIds: added, names });
    notifyChatUpdated(chatId);
  }
  return serializeChat(chatId, ctx.userId, { withMembers: true });
});

router.patch('/api/chats/:id/members/:userId', async (req, ctx) => {
  const chatId = int(ctx.params.id);
  const targetId = int(ctx.params.userId);
  const m = membership(chatId, ctx.userId);
  if (m.role !== 'owner') fail(403, 'Только владелец назначает администраторов');
  const target = membership(chatId, targetId);
  if (target.role === 'owner') fail(400, 'Нельзя изменить роль владельца');
  const body = await readJson(req);
  const role = body.role === 'admin' ? 'admin' : 'member';
  q('UPDATE chat_members SET role = ? WHERE chat_id = ? AND user_id = ?').run(role, chatId, targetId);
  notifyChatUpdated(chatId);
  return serializeChat(chatId, ctx.userId, { withMembers: true });
});

router.delete('/api/chats/:id/members/:userId', (req, ctx) => {
  const chatId = int(ctx.params.id);
  const targetId = int(ctx.params.userId);
  const m = membership(chatId, ctx.userId);
  if (m.type !== 'group') fail(400, 'Из личного чата выйти нельзя');
  const target = membership(chatId, targetId);
  const self = targetId === ctx.userId;
  if (!self) {
    if (!isAdmin(m)) fail(403, 'Удалять участников могут только администраторы');
    if (target.role === 'owner' || (target.role === 'admin' && m.role !== 'owner')) fail(403, 'Недостаточно прав');
  }

  q('DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?').run(chatId, targetId);
  sendToUser(targetId, { type: 'chat:removed', chatId });

  const left = q('SELECT user_id, role FROM chat_members WHERE chat_id = ? ORDER BY joined_at').all(chatId);
  if (!left.length) {
    q('DELETE FROM chats WHERE id = ?').run(chatId);
    return { ok: true };
  }
  if (target.role === 'owner') {
    const heir = left.find((x) => x.role === 'admin') || left[0];
    q("UPDATE chat_members SET role = 'owner' WHERE chat_id = ? AND user_id = ?").run(chatId, heir.user_id);
  }
  systemMessage(chatId, ctx.userId, self ? 'left' : 'removed', { userId: targetId, name: getUser(targetId).display_name });
  notifyChatUpdated(chatId);
  return { ok: true };
});

// ───────────────────────── Сообщения ─────────────────────────

router.get('/api/chats/:id/messages', (req, ctx) => {
  const chatId = int(ctx.params.id);
  membership(chatId, ctx.userId);
  const before = Number(ctx.url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
  const limit = Math.min(Number(ctx.url.searchParams.get('limit')) || 50, 100);
  const rows = q(`${MSG_SELECT} WHERE m.chat_id = ? AND m.id < ? ORDER BY m.id DESC LIMIT ?`).all(chatId, before, limit);
  return serializeMessages(rows.reverse());
});

router.post('/api/chats/:id/messages', async (req, ctx) => {
  const chatId = int(ctx.params.id);
  membership(chatId, ctx.userId);
  const body = await readJson(req);
  const type = String(body.type || 'text');
  let text = '';
  let meta = null;

  if (type === 'text') {
    text = str(body.text, { min: 1, max: 4000, name: 'Сообщение' });
  } else if (type === 'sticker') {
    const s = findSticker(String(body.stickerId || ''));
    if (!s) fail(400, 'Стикер не найден');
    meta = { stickerId: s.id, url: s.url, emoji: s.emoji, packId: s.packId };
  } else if (type === 'image' || type === 'file') {
    const f = fileById(body.fileId, ctx.userId);
    text = str(body.text || '', { max: 4000, name: 'Подпись' });
    meta = { file: fileJson(f) };
  } else fail(400, 'Неизвестный тип сообщения');

  let replyToId = null;
  if (body.replyToId) {
    const r = q('SELECT chat_id FROM messages WHERE id = ?').get(int(body.replyToId, 'replyToId'));
    if (!r || r.chat_id !== chatId) fail(400, 'Сообщение для ответа не найдено');
    replyToId = int(body.replyToId);
  }

  const id = insertMessage({ chatId, senderId: ctx.userId, type, text, meta, replyToId });
  // своё сообщение сразу считается прочитанным
  q('UPDATE chat_members SET last_read_id = ? WHERE chat_id = ? AND user_id = ?').run(id, chatId, ctx.userId);
  const message = getMessage(id);
  sendToChat(chatId, { type: 'message:new', message });
  return { status: 201, body: message };
});

function editableMessage(messageId, userId) {
  const msg = q('SELECT * FROM messages WHERE id = ?').get(messageId);
  if (!msg || msg.deleted_at) fail(404, 'Сообщение не найдено');
  const m = membership(msg.chat_id, userId);
  return { msg, m };
}

router.patch('/api/messages/:id', async (req, ctx) => {
  const { msg } = editableMessage(int(ctx.params.id), ctx.userId);
  if (msg.sender_id !== ctx.userId) fail(403, 'Можно редактировать только свои сообщения');
  if (msg.type === 'sticker' || msg.type === 'system') fail(400, 'Это сообщение нельзя редактировать');
  const body = await readJson(req);
  const text = str(body.text, { min: msg.type === 'text' ? 1 : 0, max: 4000, name: 'Сообщение' });
  q('UPDATE messages SET text = ?, edited_at = ? WHERE id = ?').run(text, Date.now(), msg.id);
  const message = getMessage(msg.id);
  sendToChat(msg.chat_id, { type: 'message:updated', message });
  return message;
});

router.delete('/api/messages/:id', (req, ctx) => {
  const { msg, m } = editableMessage(int(ctx.params.id), ctx.userId);
  if (msg.sender_id !== ctx.userId && !(m.type === 'group' && isAdmin(m))) fail(403, 'Нельзя удалить чужое сообщение');
  q("UPDATE messages SET deleted_at = ?, text = '', meta = NULL WHERE id = ?").run(Date.now(), msg.id);
  q('DELETE FROM reactions WHERE message_id = ?').run(msg.id);
  const message = getMessage(msg.id);
  sendToChat(msg.chat_id, { type: 'message:updated', message });
  return message;
});

router.post('/api/messages/:id/reactions', async (req, ctx) => {
  const { msg } = editableMessage(int(ctx.params.id), ctx.userId);
  const body = await readJson(req);
  const emoji = str(body.emoji, { min: 1, max: 16, name: 'Реакция' });
  const exists = q('SELECT 1 FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').get(msg.id, ctx.userId, emoji);
  if (exists) q('DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').run(msg.id, ctx.userId, emoji);
  else q('INSERT INTO reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)').run(msg.id, ctx.userId, emoji, Date.now());
  const message = getMessage(msg.id);
  sendToChat(msg.chat_id, { type: 'message:updated', message });
  return message;
});

export function markRead(chatId, userId, messageId) {
  membership(chatId, userId);
  const max = q('SELECT MAX(id) AS id FROM messages WHERE chat_id = ?').get(chatId).id || 0;
  const id = Math.min(Number(messageId) || max, max);
  const r = q('UPDATE chat_members SET last_read_id = ? WHERE chat_id = ? AND user_id = ? AND last_read_id < ?')
    .run(id, chatId, userId, id);
  if (r.changes) sendToChat(chatId, { type: 'read', chatId, userId, messageId: id });
  return id;
}

router.post('/api/chats/:id/read', async (req, ctx) => {
  const body = await readJson(req);
  return { lastReadId: markRead(int(ctx.params.id), ctx.userId, body.messageId) };
});

// ───────────────────────── Файлы и стикеры ─────────────────────────

const ALLOWED_EXT = /^\.(png|jpe?g|gif|webp|pdf|txt|zip|rar|7z|docx?|xlsx?|pptx?|mp3|ogg|wav|mp4|webm|mov|csv|json)$/i;

router.post('/api/upload', async (req, ctx) => {
  const name = decodeURIComponent(String(req.headers['x-file-name'] || 'file')).replace(/[\\/\0]/g, '_').slice(0, 200);
  let ext = path.extname(name).toLowerCase();
  if (!ALLOWED_EXT.test(ext)) ext = '.bin';
  const data = await readBody(req, config.maxUploadBytes);
  if (!data.length) fail(400, 'Пустой файл');
  let mime = String(req.headers['content-type'] || 'application/octet-stream').split(';')[0].trim();
  // Картинкой считаем только безопасные растровые форматы
  if (mime.startsWith('image/') && !/^image\/(png|jpeg|gif|webp)$/.test(mime)) mime = 'application/octet-stream';

  const id = crypto.randomBytes(12).toString('hex');
  const stored = id + ext;
  fs.writeFileSync(path.join(config.uploadsDir, stored), data);
  q('INSERT INTO files (id, user_id, stored_name, name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, ctx.userId, stored, name, mime, data.length, Date.now());
  return { status: 201, body: fileJson(fileById(id)) };
}, { rawBody: true });

router.get('/api/stickers', () => stickerPacks());

// ───────────────────────── WebSocket события от клиента ─────────────────────────

export function onSocketMessage(userId, msg) {
  if (msg.type === 'typing') {
    const chatId = int(msg.chatId);
    membership(chatId, userId);
    const u = getUser(userId);
    sendToChat(chatId, { type: 'typing', chatId, userId, name: u.display_name }, userId);
  } else if (msg.type === 'read') {
    markRead(int(msg.chatId), userId, msg.messageId);
  }
}
