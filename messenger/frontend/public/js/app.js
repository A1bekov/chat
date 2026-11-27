// Главный модуль мессенджера «Пульс»
import { api, abs, uploadFile, Socket, getToken, setToken } from './api.js';
import {
  h, icon, avatar, shortTime, dayLabel, hhmm, lastSeenText, fileSize, plural, richText,
  toast, modal, confirmDialog, popup,
} from './ui.js';
import { QUICK_REACTIONS, isEmojiOnly } from './emoji.js';
import { composerPicker, emojiGrid } from './pickers.js';

const APP_NAME = 'Пульс';
const state = {
  me: null,
  chats: new Map(),
  activeId: null,
  messages: new Map(),   // chatId -> [message]
  hasMore: new Map(),    // chatId -> bool
  loadingOlder: false,
  typing: new Map(),     // chatId -> Map(userId -> {name, until})
  stickers: [],
  replyTo: null,
  editing: null,
  search: '',
  searchResults: null,
  socket: null,
  everConnected: false,
  drafts: new Map(),
};
const ui = {};
const nodeCache = new Map();
const root = document.getElementById('app');
const isMobile = () => matchMedia('(max-width: 768px)').matches;
const meId = () => state.me?.id;

// ───────────────────────── Тема ─────────────────────────
function applyTheme() {
  const saved = localStorage.getItem('theme');
  const theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
}
function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('theme', next);
  applyTheme();
}

// ───────────────────────── Запуск ─────────────────────────
async function boot() {
  applyTheme();
  if (!getToken()) return renderAuth();
  try {
    state.me = await api('GET', '/api/me');
  } catch (e) {
    if (e.status === 401) { setToken(null); return renderAuth(); }
    return renderFatal(e.message);
  }
  startMessenger();
}

function renderFatal(text) {
  root.replaceChildren(h('div.auth', h('div.auth-card',
    h('div.logo', '⚡'), h('h2', 'Не удаётся подключиться'),
    h('p.muted', text + '. Проверьте, что бэкенд запущен.'),
    h('button.btn.primary.block', { onclick: boot }, 'Повторить'))));
}

window.addEventListener('auth:expired', () => logout(true));

// ───────────────────────── Вход / регистрация ─────────────────────────
function renderAuth() {
  let mode = 'login';
  const err = h('div.form-error');
  const username = h('input', { placeholder: 'например, ivan_petrov', autocomplete: 'username', maxlength: 32, required: true });
  const displayName = h('input', { placeholder: 'Иван Петров', maxlength: 64, autocomplete: 'name' });
  const password = h('input', { type: 'password', placeholder: 'минимум 6 символов', autocomplete: 'current-password', required: true });
  const nameField = h('label.field.hidden', h('span', 'Имя'), displayName);
  const submit = h('button.btn.primary.block', { type: 'submit' }, 'Войти');
  const tabLogin = h('button.auth-tab.active', { type: 'button', onclick: () => setMode('login') }, 'Вход');
  const tabReg = h('button.auth-tab', { type: 'button', onclick: () => setMode('register') }, 'Регистрация');

  function setMode(m) {
    mode = m;
    tabLogin.classList.toggle('active', m === 'login');
    tabReg.classList.toggle('active', m === 'register');
    nameField.classList.toggle('hidden', m === 'login');
    submit.textContent = m === 'login' ? 'Войти' : 'Создать аккаунт';
    password.autocomplete = m === 'login' ? 'current-password' : 'new-password';
    err.textContent = '';
  }

  const form = h('form.auth-form', {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      submit.disabled = true;
      try {
        const res = await api('POST', mode === 'login' ? '/api/auth/login' : '/api/auth/register', {
          username: username.value, password: password.value, displayName: displayName.value || username.value,
        });
        setToken(res.token);
        state.me = res.user;
        startMessenger();
      } catch (ex) {
        err.textContent = ex.message;
      } finally {
        submit.disabled = false;
      }
    },
  },
  h('label.field', h('span', 'Логин'), username), nameField,
  h('label.field', h('span', 'Пароль'), password), err, submit);

  root.replaceChildren(h('div.auth',
    h('div.auth-card',
      h('div.logo', '⚡'),
      h('h1', APP_NAME),
      h('p.muted', 'Мессенджер для друзей и команд: чаты, группы, стикеры'),
      h('div.auth-tabs', tabLogin, tabReg),
      form),
    h('button.theme-corner.icon-btn', { title: 'Сменить тему', onclick: toggleTheme }, icon('moon'))));
  username.focus();
}

async function logout(expired = false) {
  if (!expired) api('POST', '/api/auth/logout').catch(() => {});
  state.socket?.close();
  setToken(null);
  Object.assign(state, { me: null, activeId: null, socket: null, everConnected: false, replyTo: null, editing: null, search: '' });
  state.chats.clear(); state.messages.clear(); state.typing.clear(); nodeCache.clear();
  history.replaceState(null, '', location.pathname);
  renderAuth();
  if (expired) toast('Сессия истекла, войдите снова');
}

// ───────────────────────── Основной экран ─────────────────────────
async function startMessenger() {
  renderShell();
  try {
    const [chats, stickers] = await Promise.all([api('GET', '/api/chats'), api('GET', '/api/stickers').catch(() => [])]);
    state.stickers = stickers;
    state.chats.clear();
    chats.forEach(upsertChat);
  } catch (e) {
    return renderFatal(e.message);
  }
  renderChatList();
  state.socket = new Socket(onEvent, onConnStatus);
  const m = location.hash.match(/chat=(\d+)/);
  if (m && state.chats.has(Number(m[1]))) openChat(Number(m[1]));
  else if (m) api('GET', '/api/chats/' + m[1]).then((c) => { upsertChat(c); openChat(c.id); }).catch(() => {});
}

function renderShell() {
  ui.search = h('input.search-input', { type: 'search', placeholder: 'Поиск чатов и людей', oninput: onSearch,
    onkeydown: (e) => { if (e.key === 'Escape') clearSearch(); } });
  ui.list = h('div.chat-list');
  ui.conn = h('div.conn-status.hidden');
  ui.sidebar = h('aside.sidebar',
    h('div.side-head',
      h('button.icon-btn', { title: 'Меню', onclick: openMenu }, icon('menu')),
      h('label.search-box', icon('search', 18), ui.search)),
    ui.conn,
    ui.list,
    h('button.fab', { title: 'Новый чат или группа', onclick: openNewMenu }, icon('pencil')));
  ui.main = h('main.main');
  ui.layout = h('div.layout', ui.sidebar, ui.main);
  root.replaceChildren(ui.layout);
  renderEmptyMain();
}

function renderEmptyMain() {
  ui.header = null;
  ui.msgs = null;
  ui.main.replaceChildren(h('div.empty-main',
    h('div.empty-bubble', h('div.empty-emoji', '💬'), h('h2', 'Выберите чат'),
      h('p', 'или начните новую переписку'),
      h('div.empty-actions',
        h('button.btn.primary', { onclick: openNewChat }, icon('user', 18), 'Новый чат'),
        h('button.btn', { onclick: openNewGroup }, icon('group', 18), 'Создать группу')))));
}

function onConnStatus(s) {
  if (s === 'online') {
    if (state.everConnected) resync();
    state.everConnected = true;
    ui.conn.classList.add('hidden');
  } else if (state.everConnected) {
    ui.conn.textContent = s === 'connecting' ? 'Подключение…' : 'Нет соединения. Переподключаемся…';
    ui.conn.classList.remove('hidden');
  }
}

async function resync() {
  try {
    const chats = await api('GET', '/api/chats');
    chats.forEach(upsertChat);
    if (state.activeId) {
      const msgs = await api('GET', `/api/chats/${state.activeId}/messages?limit=50`);
      state.messages.set(state.activeId, mergeMessages(state.messages.get(state.activeId) || [], msgs));
      renderMessages();
      renderHeader();
    }
    renderChatList();
  } catch { /* повторим при следующем переподключении */ }
}

// ───────────────────────── Данные ─────────────────────────
function upsertChat(c) {
  const old = state.chats.get(c.id);
  const merged = { ...old, ...c };
  if (!c.members && old?.members) merged.members = old.members;
  if (merged.type === 'private' && merged.peer?.id === meId()) merged.title = 'Избранное';
  state.chats.set(c.id, merged);
  return merged;
}

function mergeMessages(a, b) {
  const map = new Map();
  for (const m of a) map.set(m.id, m);
  for (const m of b) map.set(m.id, m);
  return [...map.values()].sort((x, y) => x.id - y.id);
}

function upsertMessage(msg) {
  const list = state.messages.get(msg.chatId);
  if (list) {
    const i = list.findIndex((x) => x.id === msg.id);
    if (i >= 0) list[i] = msg;
    else { list.push(msg); list.sort((a, b) => a.id - b.id); }
  }
  const c = state.chats.get(msg.chatId);
  if (c && (!c.lastMessage || c.lastMessage.id <= msg.id)) c.lastMessage = msg;
  if (state.replyTo?.id === msg.id && msg.deleted) cancelBar();
  if (msg.chatId === state.activeId) renderMessages();
  renderChatList();
}

function updateUserEverywhere(userId, patch) {
  for (const c of state.chats.values()) {
    if (c.peer?.id === userId) {
      c.peer = { ...c.peer, ...patch };
      if (c.type === 'private' && userId !== meId()) {
        c.title = c.peer.displayName; c.avatarUrl = c.peer.avatarUrl;
      }
    }
    if (c.members) c.members = c.members.map((m) => (m.id === userId ? { ...m, ...patch } : m));
  }
  if (state.searchResults) state.searchResults = state.searchResults.map((u) => (u.id === userId ? { ...u, ...patch } : u));
}

// ───────────────────────── События реального времени ─────────────────────────
function onEvent(ev) {
  switch (ev.type) {
    case 'message:new': onNewMessage(ev.message); break;
    case 'message:updated': upsertMessage(ev.message); break;
    case 'chat:updated':
      upsertChat(ev.chat);
      if (ev.chat.id === state.activeId) { renderHeader(); renderMessages(); }
      renderChatList();
      ui.refreshInfo?.();
      break;
    case 'chat:removed': removeChat(ev.chatId); break;
    case 'typing': setTyping(ev); break;
    case 'read': onRead(ev); break;
    case 'presence':
      updateUserEverywhere(ev.userId, { online: ev.online, lastSeen: ev.lastSeen });
      renderChatList();
      renderHeader();
      break;
    case 'user:updated':
      if (ev.user.id === meId()) state.me = ev.user;
      updateUserEverywhere(ev.user.id, ev.user);
      renderChatList();
      renderHeader();
      break;
  }
}

async function onNewMessage(m) {
  let c = state.chats.get(m.chatId);
  let fresh = false;
  if (!c) {
    try { c = upsertChat(await api('GET', '/api/chats/' + m.chatId)); fresh = true; } catch { return; }
  }
  const known = fresh || (state.messages.get(m.chatId) || []).some((x) => x.id === m.id)
    || (c.lastMessage && c.lastMessage.id >= m.id);
  state.typing.get(m.chatId)?.delete(m.senderId);
  const fromOther = m.senderId && m.senderId !== meId();
  const viewing = m.chatId === state.activeId && document.visibilityState === 'visible';
  if (!known && fromOther && !viewing) c.unread = (c.unread || 0) + 1;
  if (!known && fromOther && !c.muted && !(viewing && document.hasFocus())) notify(c, m);
  upsertMessage(m);
  if (m.chatId === state.activeId) { renderHeader(); markRead(); }
}

function removeChat(chatId) {
  const c = state.chats.get(chatId);
  state.chats.delete(chatId);
  state.messages.delete(chatId);
  if (state.activeId === chatId) closeChat();
  renderChatList();
  if (c) toast(`Вы больше не участник «${c.title}»`);
}

function onRead(ev) {
  const c = state.chats.get(ev.chatId);
  if (!c) return;
  if (ev.userId === meId()) {
    c.lastReadId = Math.max(c.lastReadId || 0, ev.messageId);
    const list = state.messages.get(c.id);
    if (list) c.unread = list.filter((m) => m.id > c.lastReadId && m.senderId && m.senderId !== meId() && !m.deleted).length;
    else if (c.lastMessage && c.lastMessage.id <= ev.messageId) c.unread = 0;
  } else {
    c.othersReadId = Math.max(c.othersReadId || 0, ev.messageId);
    if (c.members) c.members = c.members.map((m) => (m.id === ev.userId ? { ...m, lastReadId: ev.messageId } : m));
    if (c.id === state.activeId) renderMessages();
  }
  renderChatList();
}

function setTyping(ev) {
  let map = state.typing.get(ev.chatId);
  if (!map) state.typing.set(ev.chatId, (map = new Map()));
  map.set(ev.userId, { name: ev.name, until: Date.now() + 5000 });
  renderChatList();
  if (ev.chatId === state.activeId) renderHeader();
  setTimeout(() => {
    const t = map.get(ev.userId);
    if (t && t.until <= Date.now()) {
      map.delete(ev.userId);
      renderChatList();
      if (ev.chatId === state.activeId) renderHeader();
    }
  }, 5100);
}

function typingText(chatId) {
  const map = state.typing.get(chatId);
  if (!map) return '';
  const now = Date.now();
  const names = [...map.entries()].filter(([id, t]) => id !== meId() && t.until > now).map(([, t]) => t.name.split(' ')[0]);
  if (!names.length) return '';
  const c = state.chats.get(chatId);
  if (c?.type === 'private') return 'печатает…';
  if (names.length === 1) return `${names[0]} печатает…`;
  if (names.length === 2) return `${names[0]} и ${names[1]} печатают…`;
  return `${plural(names.length, 'человек', 'человека', 'человек')} печатают…`;
}

// ───────────────────────── Уведомления ─────────────────────────
let audioCtx;
function beep() {
  try {
    audioCtx ||= new AudioContext();
    const t = audioCtx.currentTime;
    [880, 1320].forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = f;
      o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.18);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + i * 0.09);
      o.stop(t + i * 0.09 + 0.2);
    });
  } catch { /* звук недоступен */ }
}

function notify(c, m) {
  if (m.type === 'system') return;
  beep();
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible' && document.hasFocus()) return;
  const who = c.type === 'group' ? `${m.sender?.displayName}: ` : '';
  const n = new Notification(c.title, { body: who + previewText(m), tag: 'chat' + c.id });
  n.onclick = () => { window.focus(); openChat(c.id); n.close(); };
}

function askNotifications() {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
}

function updateTitle() {
  const n = [...state.chats.values()].reduce((s, c) => s + (c.muted ? 0 : c.unread || 0), 0);
  document.title = n ? `(${n}) ${APP_NAME}` : APP_NAME;
}

// ───────────────────────── Список чатов ─────────────────────────
function previewText(m) {
  if (!m) return '';
  if (m.deleted) return 'Сообщение удалено';
  if (m.type === 'system') return systemText(m);
  if (m.type === 'sticker') return `${m.meta?.emoji || ''} Стикер`;
  if (m.type === 'image') return '🖼 Фото' + (m.text ? ' · ' + m.text : '');
  if (m.type === 'file') return '📎 ' + (m.meta?.file?.name || 'Файл');
  return m.text;
}

function systemText(m) {
  const x = m.meta || {};
  const me = x.actorId === meId();
  const who = me ? 'Вы' : x.actorName || 'Кто-то';
  const v = (a, b) => (me ? b : a);
  switch (x.action) {
    case 'created': return `${who} ${v('создал(а)', 'создали')} группу «${x.title}»`;
    case 'added': return `${who} ${v('добавил(а)', 'добавили')} ${(x.names || []).join(', ')}`;
    case 'removed': return `${who} ${v('удалил(а)', 'удалили')} ${x.name}`;
    case 'left': return `${x.userId === meId() ? 'Вы покинули' : x.name + ' покинул(а)'} группу`;
    case 'renamed': return `${who} ${v('изменил(а)', 'изменили')} название на «${x.title}»`;
    default: return 'Событие';
  }
}

function sortedChats() {
  return [...state.chats.values()]
    .filter((c) => c.type === 'group' || c.lastMessage || c.id === state.activeId)
    .sort((a, b) => (b.lastMessage?.createdAt || b.createdAt) - (a.lastMessage?.createdAt || a.createdAt));
}

function ticks(read) {
  return h('span.ticks', { class: read ? 'read' : '' }, icon(read ? 'checks' : 'check', 16));
}

function chatItem(c) {
  const m = c.lastMessage;
  const typing = typingText(c.id);
  const own = m && m.senderId === meId() && m.type !== 'system' && !m.deleted;
  let prefix = '';
  if (m && !m.deleted && m.type !== 'system') {
    if (own) prefix = 'Вы: ';
    else if (c.type === 'group' && m.sender) prefix = m.sender.displayName.split(' ')[0] + ': ';
  }
  const isSelf = c.type === 'private' && c.peer?.id === meId();
  return h('div.chat-item', { class: c.id === state.activeId ? 'active' : '', onclick: () => openChat(c.id) },
    isSelf ? h('div.avatar.saved', { style: { width: '52px', height: '52px' } }, '🔖')
      : avatar(c, 52, { online: c.type === 'private' && c.peer?.online }),
    h('div.chat-item-body',
      h('div.row',
        h('div.chat-title', c.type === 'group' ? icon('group', 15) : null, h('span', c.title)),
        h('div.chat-time', own && !isSelf ? ticks(m.id <= (c.othersReadId || 0)) : null, shortTime(m?.createdAt || c.createdAt))),
      h('div.row',
        typing ? h('div.chat-preview.typing', typing)
          : h('div.chat-preview', prefix ? h('span.prefix', prefix) : null, m ? previewText(m) : 'Нет сообщений'),
        c.unread ? h('div.badge', { class: c.muted ? 'muted' : '' }, c.unread > 99 ? '99+' : c.unread)
          : c.muted ? h('span.muted-icon', icon('bellOff', 15)) : null)));
}

function renderChatList() {
  if (!ui.list) return;
  updateTitle();
  if (state.search) return renderSearch();
  const items = sortedChats().map(chatItem);
  ui.list.replaceChildren(...(items.length ? items : [h('div.empty-list',
    h('div.empty-emoji', '👋'),
    h('p', 'Здесь появятся ваши чаты'),
    h('p.muted', 'Найдите друга через поиск сверху или создайте группу кнопкой ✎'))]));
}

let searchTimer;
function onSearch() {
  state.search = ui.search.value.trim();
  clearTimeout(searchTimer);
  state.searchResults = null;
  if (!state.search) return renderChatList();
  renderSearch();
  const q = state.search;
  searchTimer = setTimeout(async () => {
    try {
      const users = await api('GET', '/api/users/search?q=' + encodeURIComponent(q));
      if (q === state.search) { state.searchResults = users; renderSearch(); }
    } catch (e) { toast(e.message, 'error'); }
  }, 250);
}

function clearSearch() {
  ui.search.value = '';
  state.search = '';
  state.searchResults = null;
  renderChatList();
}

function userRow(u, onclick, right) {
  return h('div.chat-item.user-item', { onclick },
    avatar(u, 46, { online: u.online }),
    h('div.chat-item-body',
      h('div.row', h('div.chat-title', h('span', u.displayName))),
      h('div.row', h('div.chat-preview', '@' + u.username + (u.online ? ' · в сети' : '')))),
    right);
}

function renderSearch() {
  const ql = state.search.toLowerCase();
  const chats = sortedChats().filter((c) => c.title.toLowerCase().includes(ql) || c.peer?.username?.includes(ql));
  const nodes = [];
  if (chats.length) nodes.push(h('div.list-section', 'Чаты'), ...chats.map(chatItem));
  nodes.push(h('div.list-section', 'Люди'));
  if (!state.searchResults) nodes.push(h('div.list-note', 'Ищем…'));
  else if (!state.searchResults.length) nodes.push(h('div.list-note', 'Никого не нашли'));
  else nodes.push(...state.searchResults.map((u) => userRow(u, () => { clearSearch(); openPrivate(u.id); })));
  ui.list.replaceChildren(...nodes);
}

// ───────────────────────── Открытие чата ─────────────────────────
async function openPrivate(userId) {
  try {
    const chat = upsertChat(await api('POST', '/api/chats/private', { userId }));
    openChat(chat.id);
  } catch (e) { toast(e.message, 'error'); }
}

function saveDraft() {
  if (state.activeId && ui.input && !state.editing) state.drafts.set(state.activeId, ui.input.value);
}

async function openChat(id) {
  if (state.activeId !== id) {
    saveDraft();
    nodeCache.clear();
    state.replyTo = null;
    state.editing = null;
  }
  state.activeId = id;
  history.replaceState(null, '', '#chat=' + id);
  ui.layout.classList.add('chat-open');
  renderChatList();
  renderChatView();
  if (!state.messages.has(id)) {
    try { await loadMessages(id); } catch (e) { toast(e.message, 'error'); }
  }
  const c = state.chats.get(id);
  if (c && !c.members) {
    api('GET', '/api/chats/' + id).then((full) => { upsertChat(full); if (state.activeId === id) renderHeader(); }).catch(() => {});
  }
  markRead();
}

function closeChat() {
  saveDraft();
  state.activeId = null;
  history.replaceState(null, '', location.pathname);
  ui.layout?.classList.remove('chat-open');
  renderEmptyMain();
  renderChatList();
}

async function loadMessages(id, older = false) {
  const list = state.messages.get(id) || [];
  const before = older && list.length ? list[0].id : 0;
  const msgs = await api('GET', `/api/chats/${id}/messages?limit=50${before ? '&before=' + before : ''}`);
  state.hasMore.set(id, msgs.length === 50);
  state.messages.set(id, mergeMessages(state.messages.get(id) || [], msgs));
  if (state.activeId === id) renderMessages(older ? { preserve: true } : { toBottom: true });
}

let readTimer;
function markRead() {
  clearTimeout(readTimer);
  readTimer = setTimeout(() => {
    const c = state.chats.get(state.activeId);
    if (!c || document.visibilityState !== 'visible') return;
    const list = state.messages.get(c.id) || [];
    const last = list[list.length - 1];
    if (!last) return;
    if (c.unread || (c.lastReadId || 0) < last.id) {
      c.unread = 0;
      c.lastReadId = last.id;
      state.socket?.send({ type: 'read', chatId: c.id, messageId: last.id });
      renderChatList();
    }
  }, 250);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') markRead(); });
window.addEventListener('focus', () => markRead());

// ───────────────────────── Окно чата ─────────────────────────
function renderChatView() {
  ui.header = h('header.chat-head');
  ui.msgInner = h('div.messages-inner');
  ui.msgs = h('div.messages', { onscroll: onMsgsScroll }, ui.msgInner);
  ui.downBadge = h('span.down-badge.hidden');
  ui.downBtn = h('button.down-btn.hidden', { title: 'Вниз', onclick: () => scrollToBottom(true) }, icon('down'), ui.downBadge);
  ui.dropZone = h('div.drop-zone', h('div', icon('attach', 40), h('p', 'Отпустите, чтобы отправить')));
  ui.composer = buildComposer();
  const wrap = h('div.messages-wrap', ui.msgs, ui.downBtn, ui.dropZone);
  ui.main.replaceChildren(ui.header, wrap, ui.composer);

  let dragDepth = 0;
  ui.main.ondragenter = (e) => { if (e.dataTransfer?.types.includes('Files')) { dragDepth++; wrap.classList.add('dragging'); } };
  ui.main.ondragleave = () => { if (--dragDepth <= 0) { dragDepth = 0; wrap.classList.remove('dragging'); } };
  ui.main.ondragover = (e) => e.preventDefault();
  ui.main.ondrop = (e) => {
    e.preventDefault();
    dragDepth = 0;
    wrap.classList.remove('dragging');
    if (e.dataTransfer?.files.length) sendFiles([...e.dataTransfer.files]);
  };

  renderHeader();
  ui.stick = true;
  renderMessages({ toBottom: true });
  ui.input.value = state.drafts.get(state.activeId) || '';
  autoresize();
  renderBar();
  if (!isMobile()) ui.input.focus();
}

function renderHeader() {
  const c = state.chats.get(state.activeId);
  if (!c || !ui.header) return;
  const typing = typingText(c.id);
  const isSelf = c.type === 'private' && c.peer?.id === meId();
  let sub;
  if (typing) sub = h('span.typing', typing);
  else if (isSelf) sub = h('span', 'заметки для себя');
  else if (c.type === 'private') sub = h('span', { class: c.peer?.online ? 'accent' : '' }, c.peer ? lastSeenText(c.peer) : '');
  else {
    const online = (c.members || []).filter((m) => m.online).length;
    sub = h('span', plural(c.membersCount, 'участник', 'участника', 'участников') + (online > 1 ? `, ${online} в сети` : ''));
  }
  ui.header.replaceChildren(
    h('button.icon-btn.back-btn', { title: 'Назад', onclick: closeChat }, icon('back')),
    h('div.chat-head-info', { onclick: openChatInfo },
      isSelf ? h('div.avatar.saved', { style: { width: '42px', height: '42px' } }, '🔖')
        : avatar(c, 42, { online: c.type === 'private' && c.peer?.online }),
      h('div.chat-head-text', h('div.chat-head-title', c.title), h('div.chat-head-sub', sub))),
    h('button.icon-btn', { title: c.muted ? 'Включить звук' : 'Без звука', onclick: () => toggleMute(c) }, icon(c.muted ? 'bellOff' : 'bell')),
    h('button.icon-btn', { title: 'Информация', onclick: openChatInfo }, icon('info')));
}

async function toggleMute(c) {
  try {
    upsertChat(await api('PATCH', `/api/chats/${c.id}`, { muted: !c.muted }));
    renderHeader();
    renderChatList();
    ui.refreshInfo?.();
    toast(c.muted ? 'Уведомления включены' : 'Чат без звука');
  } catch (e) { toast(e.message, 'error'); }
}

function onMsgsScroll() {
  const el = ui.msgs;
  const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
  ui.stick = dist < 120;
  updateDownBtn();
  if (el.scrollTop < 300 && state.hasMore.get(state.activeId) && !state.loadingOlder) {
    state.loadingOlder = true;
    loadMessages(state.activeId, true).catch(() => {}).finally(() => { state.loadingOlder = false; });
  }
}

function updateDownBtn() {
  if (!ui.msgs) return;
  const dist = ui.msgs.scrollHeight - ui.msgs.scrollTop - ui.msgs.clientHeight;
  ui.downBtn.classList.toggle('hidden', dist < 300);
  const c = state.chats.get(state.activeId);
  ui.downBadge.textContent = c?.unread || '';
  ui.downBadge.classList.toggle('hidden', !c?.unread);
}

function scrollToBottom(smooth = false) {
  if (!ui.msgs) return;
  ui.stick = true;
  ui.msgs.scrollTo({ top: ui.msgs.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
}

function emptyChatNote(c) {
  const hello = state.stickers[0]?.stickers[0];
  return h('div.empty-chat',
    h('div.empty-chat-card',
      h('p', c.type === 'group' ? 'Группа создана! Напишите первое сообщение 🎉' : 'Здесь пока пусто.'),
      hello ? h('button.hello-sticker', { title: 'Отправить стикер', onclick: () => sendSticker(hello) },
        h('img', { src: abs(hello.url), alt: '' })) : null,
      hello ? h('p.muted', 'Нажмите на стикер, чтобы поздороваться') : null));
}

function renderMessages({ toBottom = false, preserve = false } = {}) {
  if (!ui.msgs) return;
  const c = state.chats.get(state.activeId);
  if (!c) return;
  const list = state.messages.get(c.id) || [];
  const el = ui.msgs;
  const fromBottom = el.scrollHeight - el.scrollTop;
  const nodes = [];
  // Служебные узлы кэшируем, чтобы не пересоздавать их при каждой отрисовке
  const stable = (key, make) => {
    let n = nodeCache.get(key);
    if (!n) nodeCache.set(key, (n = { node: make() }));
    return n.node;
  };
  if (state.hasMore.get(c.id)) nodes.push(stable('loading', () => h('div.loading-older', 'Загрузка истории…')));
  else if (state.messages.has(c.id) && !list.filter((m) => m.type !== 'system').length) nodes.push(stable('empty', () => emptyChatNote(c)));

  const gap = (a, b) => !a || !b || a.senderId !== b.senderId || a.type === 'system' || b.type === 'system'
    || dayLabel(a.createdAt) !== dayLabel(b.createdAt) || Math.abs(b.createdAt - a.createdAt) > 5 * 60000;

  list.forEach((m, i) => {
    const prev = list[i - 1];
    const next = list[i + 1];
    if (!prev || dayLabel(prev.createdAt) !== dayLabel(m.createdAt)) {
      const label = dayLabel(m.createdAt);
      nodes.push(stable('day:' + label, () => h('div.day-sep', h('span', label))));
    }
    const opts = {
      first: gap(prev, m),
      last: gap(m, next),
      read: m.senderId === meId() && m.id <= (c.othersReadId || 0),
      group: c.type === 'group',
      self: c.type === 'private' && c.peer?.id === meId(),
    };
    const sig = JSON.stringify([m, opts]);
    let cached = nodeCache.get(m.id);
    if (!cached || cached.sig !== sig) {
      const node = messageNode(m, opts);
      // анимация появления — только для только что пришедших сообщений
      if (!cached && Date.now() - m.createdAt < 10000) {
        node.classList.add('appear');
        node.addEventListener('animationend', () => node.classList.remove('appear'), { once: true });
      }
      cached = { sig, node };
      nodeCache.set(m.id, cached);
    }
    nodes.push(cached.node);
  });
  reconcile(ui.msgInner, nodes);

  if (toBottom || ui.stick) el.scrollTop = el.scrollHeight;
  else if (preserve) el.scrollTop = el.scrollHeight - fromBottom;
  updateDownBtn();
}

// Обновляет детей контейнера, не трогая узлы, которые остались на месте
function reconcile(parent, nodes) {
  const want = new Set(nodes);
  let cur = parent.firstChild;
  for (const n of nodes) {
    while (cur && !want.has(cur)) { const next = cur.nextSibling; cur.remove(); cur = next; }
    if (cur === n) { cur = cur.nextSibling; continue; }
    parent.insertBefore(n, cur);
  }
  while (cur) { const next = cur.nextSibling; cur.remove(); cur = next; }
}

function onMediaLoad() {
  if (ui.stick && ui.msgs) ui.msgs.scrollTop = ui.msgs.scrollHeight;
}

function replyQuote(r, onclick) {
  let text = r.text;
  if (r.deleted) text = 'Сообщение удалено';
  else if (r.type === 'sticker') text = 'Стикер';
  else if (r.type === 'image') text = '🖼 Фото' + (r.text ? ' · ' + r.text : '');
  else if (r.type === 'file') text = '📎 ' + (r.fileName || 'Файл');
  return h('div.reply-quote', { onclick },
    r.stickerUrl ? h('img.reply-thumb', { src: abs(r.stickerUrl), alt: '' }) : null,
    h('div.reply-body', h('div.reply-name', r.senderName), h('div.reply-text', text)));
}

function messageNode(m, { first, last, read, group, self }) {
  if (m.type === 'system') return h('div.sys-msg', { 'data-id': m.id }, h('span', systemText(m)));
  const own = m.senderId === meId();
  const row = h('div.msg-row', { 'data-id': m.id, class: [own ? 'own' : '', first ? 'first' : '', last ? 'last' : ''].join(' ') });

  if (group && !own) {
    row.append(last
      ? h('div.msg-avatar', { onclick: () => openUserProfile(m.senderId) }, avatar(m.sender || { displayName: '?' }, 34))
      : h('div.msg-avatar.spacer'));
  }

  const sticker = m.type === 'sticker' && !m.deleted;
  const jumbo = m.type === 'text' && !m.deleted ? isEmojiOnly(m.text) : 0;
  const bubble = h('div.bubble', {
    class: [sticker ? 'sticker' : '', jumbo ? `jumbo jumbo-${jumbo}` : '', m.type === 'image' && !m.deleted ? 'media' : '',
      m.deleted ? 'deleted' : '', last ? 'tail' : ''].join(' '),
  });

  if (group && !own && first && !sticker && !jumbo) {
    bubble.append(h('div.msg-sender', { style: { color: m.sender?.color }, onclick: () => openUserProfile(m.senderId) },
      m.sender?.displayName || 'Удалённый пользователь'));
  }
  if (m.replyTo) bubble.append(replyQuote(m.replyTo, (e) => { e.stopPropagation(); jumpTo(m.replyTo.id); }));

  const time = h('span.msg-time', m.editedAt && !m.deleted ? 'изм. ' : '', hhmm(m.createdAt),
    own && !m.deleted && !self ? ticks(read) : null);

  if (m.deleted) {
    bubble.append(h('div.msg-text.deleted-text', '🚫 Сообщение удалено', time));
  } else if (sticker) {
    bubble.append(h('img.sticker-img', { src: abs(m.meta.url), alt: m.meta.emoji, draggable: 'false', onload: onMediaLoad }), time);
  } else if (m.type === 'image') {
    bubble.append(h('img.photo', { src: abs(m.meta.file.url), alt: m.meta.file.name, onload: onMediaLoad, onclick: () => openLightbox(m.meta.file) }));
    bubble.append(m.text ? h('div.msg-text', richText(m.text), time) : h('div.media-time', time));
  } else if (m.type === 'file') {
    const f = m.meta.file;
    bubble.append(h('a.file-card', { href: abs(f.url), target: '_blank', rel: 'noopener', download: f.name },
      h('div.file-icon', icon('file')),
      h('div.file-info', h('div.file-name', f.name), h('div.file-size', fileSize(f.size)))));
    bubble.append(h('div.msg-text', m.text ? richText(m.text) : null, time));
  } else {
    bubble.append(h('div.msg-text', richText(m.text), time));
  }

  if (m.reactions.length) {
    const chat = state.chats.get(m.chatId);
    const nameOf = (id) => chat?.members?.find((x) => x.id === id)?.displayName || (id === meId() ? 'Вы' : '');
    bubble.append(h('div.reactions', m.reactions.map((r) => h('button.reaction', {
      class: r.users.includes(meId()) ? 'mine' : '',
      title: r.users.map(nameOf).filter(Boolean).join(', '),
      onclick: (e) => { e.stopPropagation(); react(m, r.emoji); },
    }, h('span.r-emoji', r.emoji), h('span.r-count', r.users.length)))));
  }

  if (!m.deleted) {
    bubble.addEventListener('contextmenu', (e) => { e.preventDefault(); openMsgMenu(m, e.clientX, e.clientY); });
    bubble.addEventListener('dblclick', (e) => { if (!e.target.closest('a,button,img.photo')) startReply(m); });
    let pressTimer;
    bubble.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      pressTimer = setTimeout(() => openMsgMenu(m, t.clientX, t.clientY), 450);
    }, { passive: true });
    bubble.addEventListener('touchend', () => clearTimeout(pressTimer));
    bubble.addEventListener('touchmove', () => clearTimeout(pressTimer));
    row.append(bubble, h('button.msg-more', {
      title: 'Действия',
      onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); openMsgMenu(m, r.left, r.bottom + 4); },
    }, '⋯'));
  } else {
    row.append(bubble);
  }
  return row;
}

async function jumpTo(id) {
  for (let i = 0; i < 20; i++) {
    const node = ui.msgInner?.querySelector(`[data-id="${id}"]`);
    if (node) {
      node.scrollIntoView({ block: 'center', behavior: 'smooth' });
      node.classList.remove('flash');
      void node.offsetWidth;
      node.classList.add('flash');
      return;
    }
    if (!state.hasMore.get(state.activeId)) break;
    await loadMessages(state.activeId, true);
  }
  toast('Сообщение не найдено');
}

// ───────────────────────── Действия с сообщениями ─────────────────────────
function openMsgMenu(m, x, y) {
  const own = m.senderId === meId();
  const c = state.chats.get(m.chatId);
  const admin = c?.type === 'group' && (c.myRole === 'owner' || c.myRole === 'admin');
  let close;
  const item = (ic, label, fn, cls = '') => h('button.menu-item', { class: cls, onclick: () => { close(); fn(); } }, icon(ic, 18), label);
  const quick = h('div.quick-reactions',
    QUICK_REACTIONS.map((e) => h('button.qr', { title: e, onclick: () => { close(); react(m, e); } }, e)),
    h('button.qr.more', { title: 'Другие реакции', onclick: () => { close(); openReactionPicker(m, x, y); } }, icon('plus', 18)));
  close = popup(h('div.menu',
    quick,
    item('reply', 'Ответить', () => startReply(m)),
    m.text ? item('copy', 'Копировать текст', () => navigator.clipboard?.writeText(m.text).then(() => toast('Скопировано'))) : null,
    own && (m.type === 'text' || m.type === 'image' || m.type === 'file') ? item('edit', 'Изменить', () => startEdit(m)) : null,
    own || admin ? item('trash', 'Удалить', () => deleteMessage(m), 'danger') : null), x, y);
}

function openReactionPicker(m, x, y) {
  let close;
  close = popup(emojiGrid((e) => { close(); react(m, e); }, { compact: true }), x, y, { className: 'emoji-pop' });
}

async function react(m, emoji) {
  try { upsertMessage(await api('POST', `/api/messages/${m.id}/reactions`, { emoji })); }
  catch (e) { toast(e.message, 'error'); }
}

async function deleteMessage(m) {
  if (!(await confirmDialog('Удалить сообщение у всех участников?', 'Удалить'))) return;
  try { upsertMessage(await api('DELETE', `/api/messages/${m.id}`)); }
  catch (e) { toast(e.message, 'error'); }
}

function startReply(m) {
  if (state.editing) ui.input.value = state.drafts.get(state.activeId) || '';
  state.editing = null;
  state.replyTo = m;
  renderBar();
  ui.input.focus();
}

function startEdit(m) {
  saveDraft();
  state.replyTo = null;
  state.editing = m;
  ui.input.value = m.text;
  autoresize();
  renderBar();
  ui.input.focus();
}

function cancelBar() {
  if (state.editing) {
    state.editing = null;
    ui.input.value = state.drafts.get(state.activeId) || '';
    autoresize();
  }
  state.replyTo = null;
  renderBar();
}

function renderBar() {
  if (!ui.bar) return;
  const m = state.editing || state.replyTo;
  if (!m) { ui.bar.classList.add('hidden'); ui.bar.replaceChildren(); return; }
  ui.bar.classList.remove('hidden');
  ui.bar.replaceChildren(
    h('div.bar-icon', icon(state.editing ? 'edit' : 'reply')),
    h('div.bar-body', { onclick: () => jumpTo(m.id) },
      h('div.bar-title', state.editing ? 'Редактирование' : `Ответ ${m.sender?.displayName || ''}`),
      h('div.bar-text', previewText(m))),
    h('button.icon-btn', { title: 'Отмена', onclick: cancelBar }, icon('close', 18)));
}

// ───────────────────────── Поле ввода ─────────────────────────
function buildComposer() {
  ui.bar = h('div.composer-bar.hidden');
  ui.upload = h('div.upload-progress.hidden');
  ui.input = h('textarea.input', {
    rows: 1, placeholder: 'Сообщение…', maxlength: 4000,
    oninput: onInput, onkeydown: onKeyDown, onpaste: onPaste,
  });
  ui.fileInput = h('input', { type: 'file', multiple: true, hidden: true,
    onchange: (e) => { sendFiles([...e.target.files]); e.target.value = ''; } });
  ui.pickerBtn = h('button.icon-btn.picker-btn', { type: 'button', title: 'Смайлики и стикеры', onclick: togglePicker }, icon('smile'));
  ui.pickerWrap = h('div.picker-wrap.hidden');
  ui.picker = null;
  return h('div.composer',
    ui.pickerWrap, ui.upload, ui.bar,
    h('div.composer-row',
      h('button.icon-btn', { type: 'button', title: 'Прикрепить фото или файл', onclick: () => ui.fileInput.click() }, icon('attach')),
      ui.fileInput,
      h('div.input-wrap', ui.input, ui.pickerBtn),
      h('button.send-btn', { type: 'button', title: 'Отправить (Enter)', onclick: send }, icon('send'))));
}

function togglePicker() {
  if (!ui.picker) {
    ui.picker = composerPicker(() => state.stickers, {
      onEmoji: insertEmoji,
      onSticker: (s) => { sendSticker(s); if (isMobile()) hidePicker(); },
    });
    ui.pickerWrap.append(ui.picker);
  }
  const hidden = ui.pickerWrap.classList.toggle('hidden');
  ui.pickerBtn.classList.toggle('active', !hidden);
  if (!hidden) {
    setTimeout(() => document.addEventListener('mousedown', pickerOutside, true));
  }
}
function hidePicker() {
  ui.pickerWrap?.classList.add('hidden');
  ui.pickerBtn?.classList.remove('active');
  document.removeEventListener('mousedown', pickerOutside, true);
}
function pickerOutside(e) {
  if (!ui.pickerWrap?.isConnected) return document.removeEventListener('mousedown', pickerOutside, true);
  if (!ui.pickerWrap.contains(e.target) && !ui.pickerBtn.contains(e.target)) hidePicker();
}

function insertEmoji(e) {
  const el = ui.input;
  const s = el.selectionStart ?? el.value.length;
  const t = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, s) + e + el.value.slice(t);
  el.selectionStart = el.selectionEnd = s + e.length;
  autoresize();
  if (!isMobile()) el.focus();
}

function autoresize() {
  const el = ui.input;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 180) + 'px';
}

let lastTyping = 0;
function onInput() {
  autoresize();
  if (ui.input.value.trim() && !state.editing && Date.now() - lastTyping > 3000) {
    lastTyping = Date.now();
    state.socket?.send({ type: 'typing', chatId: state.activeId });
  }
}

function onKeyDown(e) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !isMobile()) {
    e.preventDefault();
    send();
  } else if (e.key === 'Escape') {
    if (!ui.pickerWrap.classList.contains('hidden')) hidePicker();
    else if (state.replyTo || state.editing) cancelBar();
  } else if (e.key === 'ArrowUp' && !ui.input.value) {
    const mine = (state.messages.get(state.activeId) || []).filter((m) => m.senderId === meId() && !m.deleted && m.type === 'text');
    if (mine.length) { e.preventDefault(); startEdit(mine[mine.length - 1]); }
  }
}

function onPaste(e) {
  const files = [...(e.clipboardData?.files || [])];
  if (files.length) { e.preventDefault(); sendFiles(files); }
}

let askedNotif = false;
async function send() {
  if (!askedNotif) { askedNotif = true; askNotifications(); }
  const text = ui.input.value.trim();
  const chatId = state.activeId;
  if (state.editing) {
    const m = state.editing;
    if (!text && m.type === 'text') return;
    cancelBar();
    try { upsertMessage(await api('PATCH', `/api/messages/${m.id}`, { text })); }
    catch (e) { toast(e.message, 'error'); }
    return;
  }
  if (!text) return;
  hidePicker();
  const replyToId = state.replyTo?.id;
  state.replyTo = null;
  renderBar();
  ui.input.value = '';
  autoresize();
  state.drafts.delete(chatId);
  try {
    const msg = await api('POST', `/api/chats/${chatId}/messages`, { type: 'text', text, replyToId });
    upsertMessage(msg);
    if (chatId === state.activeId) scrollToBottom();
  } catch (e) {
    toast(e.message, 'error');
    if (!ui.input.value) { ui.input.value = text; autoresize(); }
  }
}

async function sendSticker(s) {
  const chatId = state.activeId;
  const replyToId = state.replyTo?.id;
  state.replyTo = null;
  renderBar();
  try {
    upsertMessage(await api('POST', `/api/chats/${chatId}/messages`, { type: 'sticker', stickerId: s.id, replyToId }));
    scrollToBottom();
  } catch (e) { toast(e.message, 'error'); }
}

async function sendFiles(files) {
  const chatId = state.activeId;
  if (!chatId) return;
  for (const file of files) {
    if (file.size > 20 * 1024 * 1024) { toast(`«${file.name}» больше 20 МБ`, 'error'); continue; }
    const isImage = /^image\/(png|jpeg|gif|webp)$/.test(file.type);
    const caption = ui.input.value.trim();
    ui.upload.classList.remove('hidden');
    const bar = h('div.upload-fill');
    ui.upload.replaceChildren(h('div.upload-label', `Загрузка: ${file.name}`), h('div.upload-track', bar));
    try {
      const f = await uploadFile(file, (p) => { bar.style.width = Math.round(p * 100) + '%'; });
      const replyToId = state.replyTo?.id;
      const msg = await api('POST', `/api/chats/${chatId}/messages`, { type: isImage ? 'image' : 'file', fileId: f.id, text: caption, replyToId });
      if (caption && chatId === state.activeId) { ui.input.value = ''; autoresize(); }
      state.replyTo = null;
      renderBar();
      upsertMessage(msg);
      scrollToBottom();
    } catch (e) {
      toast(e.message, 'error');
    }
  }
  ui.upload.classList.add('hidden');
}

function openLightbox(file) {
  const close = () => { box.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const box = h('div.lightbox', { onclick: (e) => { if (e.target === box || e.target.tagName === 'IMG') close(); } },
    h('img', { src: abs(file.url), alt: file.name }),
    h('div.lightbox-bar',
      h('span', file.name),
      h('a.btn', { href: abs(file.url), download: file.name, target: '_blank', rel: 'noopener' }, 'Скачать'),
      h('button.icon-btn', { onclick: close, title: 'Закрыть' }, icon('close'))));
  document.body.append(box);
  document.addEventListener('keydown', esc);
}

// ───────────────────────── Меню ─────────────────────────
function openMenu(e) {
  const r = e.currentTarget.getBoundingClientRect();
  let close;
  const item = (ic, label, fn, cls = '') => h('button.menu-item', { class: cls, onclick: () => { close(); fn(); } }, icon(ic, 18), label);
  const dark = document.documentElement.dataset.theme === 'dark';
  close = popup(h('div.menu.main-menu',
    h('div.menu-profile', { onclick: () => { close(); openMyProfile(); } },
      avatar(state.me, 44),
      h('div', h('div.menu-name', state.me.displayName), h('div.muted', '@' + state.me.username))),
    item('user', 'Мой профиль', openMyProfile),
    item('group', 'Создать группу', openNewGroup),
    item('sticker', 'Избранное', () => openPrivate(meId())),
    item('moon', dark ? 'Светлая тема' : 'Тёмная тема', toggleTheme),
    'Notification' in window && Notification.permission !== 'granted'
      ? item('bell', 'Включить уведомления', () => Notification.requestPermission().then((p) => toast(p === 'granted' ? 'Уведомления включены' : 'Уведомления запрещены в браузере')))
      : null,
    item('logout', 'Выйти', async () => { if (await confirmDialog('Выйти из аккаунта?', 'Выйти')) logout(); }, 'danger')), r.left, r.bottom + 6);
}

function openNewMenu(e) {
  const r = e.currentTarget.getBoundingClientRect();
  let close;
  close = popup(h('div.menu',
    h('button.menu-item', { onclick: () => { close(); openNewChat(); } }, icon('user', 18), 'Новый чат'),
    h('button.menu-item', { onclick: () => { close(); openNewGroup(); } }, icon('group', 18), 'Новая группа')),
  r.left - 150, r.top - 110);
}

function knownContacts() {
  const map = new Map();
  for (const c of state.chats.values()) {
    if (c.peer && c.peer.id !== meId()) map.set(c.peer.id, c.peer);
    for (const m of c.members || []) if (m.id !== meId()) map.set(m.id, m);
  }
  return [...map.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
}

function openNewChat() {
  const results = h('div.pick-list');
  const show = (users, note) => results.replaceChildren(...(users.length
    ? users.map((u) => userRow(u, () => { close(); openPrivate(u.id); }))
    : [h('div.list-note', note)]));
  let timer;
  const input = h('input.text-input', {
    placeholder: 'Имя или @логин',
    oninput: () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (!q) return show(knownContacts(), 'Найдите собеседника по имени или логину');
      timer = setTimeout(async () => {
        try { show(await api('GET', '/api/users/search?q=' + encodeURIComponent(q)), 'Никого не нашли'); }
        catch (e) { toast(e.message, 'error'); }
      }, 250);
    },
  });
  show(knownContacts(), 'Найдите собеседника по имени или логину');
  const close = modal({ title: 'Новый чат', body: h('div', input, results) });
}

// Выбор участников (для создания группы и добавления людей)
function memberPicker(excludeIds = []) {
  const selected = new Map();
  const chips = h('div.chips');
  const results = h('div.pick-list');
  let lastUsers = [];
  const renderChips = () => chips.replaceChildren(...[...selected.values()].map((u) =>
    h('button.chip', { type: 'button', onclick: () => { selected.delete(u.id); renderChips(); renderResults(lastUsers); } },
      avatar(u, 22), u.displayName, icon('close', 14))));
  const renderResults = (users) => {
    lastUsers = users;
    const list = users.filter((u) => !excludeIds.includes(u.id) && u.id !== meId());
    results.replaceChildren(...(list.length ? list.map((u) => {
      const on = selected.has(u.id);
      return userRow(u, () => {
        if (on) selected.delete(u.id); else selected.set(u.id, u);
        renderChips();
        renderResults(lastUsers);
      }, h('div.check', { class: on ? 'on' : '' }, on ? icon('check', 16) : null));
    }) : [h('div.list-note', 'Найдите людей по имени или логину')]));
  };
  let timer;
  const input = h('input.text-input', {
    placeholder: 'Кого добавить? Имя или @логин',
    oninput: () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (!q) return renderResults(knownContacts());
      timer = setTimeout(async () => {
        try { renderResults(await api('GET', '/api/users/search?q=' + encodeURIComponent(q))); } catch { /* пусто */ }
      }, 250);
    },
  });
  renderResults(knownContacts());
  return { el: h('div.member-picker', chips, input, results), ids: () => [...selected.keys()] };
}

function photoPicker(initial, entity) {
  let fileId;
  const preview = h('div.photo-pick-preview');
  const setPreview = (url) => preview.replaceChildren(url ? h('img', { src: url, alt: '' }) : avatar(entity, 84));
  setPreview(initial ? abs(initial) : null);
  const input = h('input', {
    type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', hidden: true,
    onchange: async () => {
      const file = input.files[0];
      if (!file) return;
      setPreview(URL.createObjectURL(file));
      try { fileId = (await uploadFile(file)).id; } catch (e) { toast(e.message, 'error'); }
    },
  });
  const el = h('button.photo-pick', { type: 'button', title: 'Выбрать фото', onclick: () => input.click() },
    preview, h('div.photo-pick-cam', icon('camera', 20)), input);
  return { el, fileId: () => fileId };
}

function openNewGroup() {
  const title = h('input.text-input', { placeholder: 'Название группы', maxlength: 64 });
  const desc = h('input.text-input', { placeholder: 'Описание (необязательно)', maxlength: 300 });
  const photo = photoPicker(null, { displayName: '👥', color: '#6c7bff' });
  const picker = memberPicker();
  modal({
    title: 'Новая группа',
    wide: true,
    body: h('div.group-form', h('div.group-top', photo.el, h('div.grow', title, desc)), h('div.field-label', 'Участники'), picker.el),
    actions: [
      { label: 'Отмена', onClick: (c) => c() },
      {
        label: 'Создать', kind: 'primary',
        onClick: async (close) => {
          if (!title.value.trim()) { title.focus(); return toast('Введите название группы', 'error'); }
          try {
            const chat = upsertChat(await api('POST', '/api/chats/group', {
              title: title.value, description: desc.value, memberIds: picker.ids(), avatarFileId: photo.fileId(),
            }));
            close();
            openChat(chat.id);
          } catch (e) { toast(e.message, 'error'); }
        },
      },
    ],
  });
}

// ───────────────────────── Профили и информация о чате ─────────────────────────
async function openUserProfile(userId) {
  if (!userId) return;
  if (userId === meId()) return openMyProfile();
  let u;
  try { u = await api('GET', '/api/users/' + userId); } catch (e) { return toast(e.message, 'error'); }
  const privateChat = [...state.chats.values()].find((c) => c.type === 'private' && c.peer?.id === userId);
  const close = modal({
    title: 'Профиль',
    body: h('div.profile',
      h('div.profile-head', avatar(u, 96, { online: u.online }),
        h('h2', u.displayName), h('div', { class: u.online ? 'accent' : 'muted' }, lastSeenText(u))),
      h('div.info-rows',
        h('div.info-row', h('div.info-label', 'Логин'), h('div', '@' + u.username)),
        u.bio ? h('div.info-row', h('div.info-label', 'О себе'), h('div.pre', u.bio)) : null),
      privateChat && privateChat.id === state.activeId ? muteRow(privateChat) : null,
      privateChat?.id !== state.activeId
        ? h('button.btn.primary.block', { onclick: () => { close(); openPrivate(u.id); } }, 'Написать сообщение') : null),
  });
}

function muteRow(c) {
  const sw = h('input', { type: 'checkbox', checked: !c.muted, onchange: () => toggleMute(state.chats.get(c.id)) });
  return h('label.switch-row', icon('bell', 20), h('span.grow', 'Уведомления'), h('span.switch', sw, h('span.slider')));
}

function openChatInfo() {
  const c = state.chats.get(state.activeId);
  if (!c) return;
  if (c.type === 'private') {
    if (c.peer?.id === meId()) return toast('Избранное — личные заметки. Пересылайте сюда что угодно');
    return openUserProfile(c.peer.id);
  }
  openGroupInfo(c.id);
}

function openGroupInfo(chatId) {
  const body = h('div.profile');
  const render = () => {
    const c = state.chats.get(chatId);
    if (!c) { close(); return; }
    const admin = c.myRole === 'owner' || c.myRole === 'admin';
    const members = c.members || [];
    const roleLabel = { owner: 'владелец', admin: 'админ' };
    body.replaceChildren(...[
      h('div.profile-head', avatar(c, 96), h('h2', c.title),
        h('div.muted', plural(c.membersCount, 'участник', 'участника', 'участников'))),
      c.description ? h('div.info-rows', h('div.info-row', h('div.info-label', 'Описание'), h('div.pre', c.description))) : null,
      admin ? h('button.btn.block', { onclick: () => editGroup(c) }, icon('edit', 18), 'Изменить группу') : null,
      muteRow(c),
      h('div.section-head', h('span', 'Участники'),
        h('button.btn.small', { onclick: () => addMembers(c) }, icon('plus', 16), 'Добавить')),
      h('div.member-list', members.map((m) => {
        const canManage = m.id !== meId() && m.role !== 'owner' && (c.myRole === 'owner' || (c.myRole === 'admin' && m.role === 'member'));
        return h('div.chat-item.user-item', { onclick: () => openUserProfile(m.id) },
          avatar(m, 42, { online: m.online }),
          h('div.chat-item-body',
            h('div.row', h('div.chat-title', h('span', m.id === meId() ? `${m.displayName} (вы)` : m.displayName)),
              roleLabel[m.role] ? h('span.role', { class: m.role }, roleLabel[m.role]) : null),
            h('div.row', h('div.chat-preview', { class: m.online ? 'accent' : '' }, lastSeenText(m)))),
          canManage ? h('button.icon-btn.small', {
            title: 'Действия',
            onclick: (e) => { e.stopPropagation(); memberMenu(c, m, e.currentTarget.getBoundingClientRect()); },
          }, '⋯') : null);
      })),
      h('button.btn.danger.block', { onclick: () => leaveGroup(c) }, icon('door', 18), 'Выйти из группы')].filter(Boolean));
  };
  const close = modal({ title: 'Информация о группе', body, onClose: () => { ui.refreshInfo = null; } });
  ui.refreshInfo = render;
  render();
  api('GET', '/api/chats/' + chatId).then((full) => { upsertChat(full); render(); }).catch(() => {});
}

function memberMenu(c, m, rect) {
  let close;
  const item = (ic, label, fn, cls = '') => h('button.menu-item', { class: cls, onclick: () => { close(); fn(); } }, icon(ic, 18), label);
  const call = async (method, body) => {
    try {
      const res = await api(method, `/api/chats/${c.id}/members/${m.id}`, body);
      if (res.id) upsertChat(res);
      else upsertChat(await api('GET', '/api/chats/' + c.id));
      ui.refreshInfo?.();
      renderHeader();
    } catch (e) { toast(e.message, 'error'); }
  };
  close = popup(h('div.menu',
    c.myRole === 'owner' ? item('shield', m.role === 'admin' ? 'Снять администратора' : 'Сделать администратором',
      () => call('PATCH', { role: m.role === 'admin' ? 'member' : 'admin' })) : null,
    item('trash', 'Удалить из группы', async () => {
      if (await confirmDialog(`Удалить ${m.displayName} из группы?`, 'Удалить')) call('DELETE');
    }, 'danger')), rect.left - 180, rect.bottom);
}

function addMembers(c) {
  const picker = memberPicker((c.members || []).map((m) => m.id));
  modal({
    title: 'Добавить участников',
    body: picker.el,
    actions: [
      { label: 'Отмена', onClick: (x) => x() },
      {
        label: 'Добавить', kind: 'primary',
        onClick: async (close) => {
          if (!picker.ids().length) return toast('Выберите хотя бы одного человека');
          try {
            upsertChat(await api('POST', `/api/chats/${c.id}/members`, { userIds: picker.ids() }));
            ui.refreshInfo?.();
            renderHeader();
            close();
          } catch (e) { toast(e.message, 'error'); }
        },
      },
    ],
  });
}

function editGroup(c) {
  const title = h('input.text-input', { value: c.title, maxlength: 64, placeholder: 'Название' });
  const desc = h('textarea.text-input', { value: c.description, maxlength: 300, rows: 3, placeholder: 'Описание' });
  const photo = photoPicker(c.avatarUrl, c);
  modal({
    title: 'Изменить группу',
    body: h('div.group-form', h('div.group-top', photo.el, h('div.grow', title)), desc),
    actions: [
      { label: 'Отмена', onClick: (x) => x() },
      {
        label: 'Сохранить', kind: 'primary',
        onClick: async (close) => {
          try {
            const body = { title: title.value, description: desc.value };
            if (photo.fileId()) body.avatarFileId = photo.fileId();
            upsertChat(await api('PATCH', `/api/chats/${c.id}`, body));
            ui.refreshInfo?.();
            renderHeader();
            renderChatList();
            close();
          } catch (e) { toast(e.message, 'error'); }
        },
      },
    ],
  });
}

async function leaveGroup(c) {
  if (!(await confirmDialog(`Выйти из группы «${c.title}»?`, 'Выйти'))) return;
  try {
    await api('DELETE', `/api/chats/${c.id}/members/${meId()}`);
    document.querySelectorAll('.overlay').forEach((o) => o.remove());
    ui.refreshInfo = null;
    state.chats.delete(c.id);
    if (state.activeId === c.id) closeChat();
    renderChatList();
  } catch (e) { toast(e.message, 'error'); }
}

function openMyProfile() {
  const me = state.me;
  const photo = photoPicker(me.avatarUrl, me);
  const name = h('input.text-input', { value: me.displayName, maxlength: 64, placeholder: 'Имя' });
  const bio = h('textarea.text-input', { value: me.bio || '', maxlength: 300, rows: 3, placeholder: 'Пара слов о себе' });
  const oldPass = h('input.text-input', { type: 'password', placeholder: 'Текущий пароль', autocomplete: 'current-password' });
  const newPass = h('input.text-input', { type: 'password', placeholder: 'Новый пароль (мин. 6 символов)', autocomplete: 'new-password' });
  const passBox = h('div.pass-box.hidden', oldPass, newPass);
  modal({
    title: 'Мой профиль',
    body: h('div.group-form',
      h('div.profile-head', photo.el, h('div.muted', '@' + me.username)),
      h('label.field', h('span', 'Имя'), name),
      h('label.field', h('span', 'О себе'), bio),
      me.avatarUrl ? h('button.btn.small.ghost', {
        type: 'button',
        onclick: async () => {
          try { state.me = await api('PATCH', '/api/me', { avatarFileId: null }); toast('Фото удалено'); } catch (e) { toast(e.message, 'error'); }
        },
      }, 'Удалить фото') : null,
      h('button.btn.small.ghost', { type: 'button', onclick: () => passBox.classList.toggle('hidden') }, icon('lock', 16), 'Сменить пароль'),
      passBox),
    actions: [
      { label: 'Отмена', onClick: (x) => x() },
      {
        label: 'Сохранить', kind: 'primary',
        onClick: async (close) => {
          try {
            const body = { displayName: name.value, bio: bio.value };
            if (photo.fileId()) body.avatarFileId = photo.fileId();
            if (newPass.value) { body.oldPassword = oldPass.value; body.newPassword = newPass.value; }
            state.me = await api('PATCH', '/api/me', body);
            updateUserEverywhere(state.me.id, state.me);
            renderChatList();
            renderHeader();
            close();
            toast('Профиль сохранён');
          } catch (e) { toast(e.message, 'error'); }
        },
      },
    ],
  });
}

window.addEventListener('resize', () => { if (!isMobile()) ui.layout?.classList.toggle('chat-open', !!state.activeId); });

boot();
