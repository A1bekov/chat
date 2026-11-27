// Вспомогательные функции интерфейса
import { abs } from './api.js';

// h('div.cls#id', {attrs}, ...children) — безопасное создание элементов (текст всегда как textContent)
export function h(tag, attrs, ...children) {
  const [, name = 'div', rest = ''] = tag.match(/^([a-z0-9-]*)(.*)$/i);
  const el = document.createElement(name || 'div');
  for (const part of rest.match(/[.#][^.#]+/g) || []) {
    if (part[0] === '.') el.classList.add(part.slice(1));
    else el.id = part.slice(1);
  }
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs);
    attrs = null;
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v; // только для своих статичных иконок
    else if (k === 'value') el.value = v;
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : String(c));
  }
}

// Иконки (SVG, свои)
const P = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM21 21l-4.5-4.5',
  send: 'M4 12l16-8-6 16-2.5-6.5z',
  attach: 'M15.5 7.5l-7 7a2.1 2.1 0 0 0 3 3l7.5-7.5a4 4 0 0 0-5.7-5.7L5.8 11.8a6 6 0 0 0 8.5 8.5L20 14.5',
  smile: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2M9 9.5h.01M15 9.5h.01',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  reply: 'M10 8L4 13l6 5M4 13h10a6 6 0 0 1 6 6',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  trash: 'M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  group: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7zM2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .6 3.5 2.4 3.5 5.5',
  user: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 11v6M12 7.5h.01',
  file: 'M14 3H6v18h12V7zM14 3v4h4',
  down: 'M6 9l6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
  bellOff: 'M6 16V11a6 6 0 0 1 9-5.2M18 11v5l2 2H8M10 20a2 2 0 0 0 4 0M3 3l18 18',
  camera: 'M4 7h3l2-3h6l2 3h3v13H4zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7z',
  check: 'M4 12.5l5 5L20 6.5',
  checks: 'M2 12.5l5 5L18 6.5M10 16l1.5 1.5L22 6.5',
  sticker: 'M20 12a8 8 0 1 1-8-8h8zM20 12h-4a4 4 0 0 1-4-4V4',
  lock: 'M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  door: 'M14 4H6v16h8M10 12h10M17 9l3 3-3 3',
  shield: 'M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z',
};
export const icon = (name, size = 22) => {
  const el = h('span.icon');
  el.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${P[name]}"/></svg>`;
  return el;
};

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = (w) => (w ? [...w][0] : '');
  return ((first(parts[0]) || '?') + first(parts[1])).toUpperCase();
}

export function avatar(entity, size = 48, { online = false } = {}) {
  const el = h('div.avatar', { style: { width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.38) + 'px' } });
  const name = entity?.displayName || entity?.title || '?';
  if (entity?.avatarUrl) {
    el.append(h('img', { src: abs(entity.avatarUrl), alt: '', loading: 'lazy', draggable: 'false' }));
  } else {
    el.style.background = `linear-gradient(160deg, ${lighten(entity?.color || '#7a8899')}, ${entity?.color || '#7a8899'})`;
    el.append(initials(name));
  }
  if (online) el.append(h('span.online-dot'));
  return el;
}

function lighten(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.min(255, Math.round(v + (255 - v) * 0.35));
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

// ───────── Время ─────────
const pad = (n) => String(n).padStart(2, '0');
export const hhmm = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

export function shortTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  if (sameDay(d, now)) return hhmm(ts);
  if (now - d < 6 * 86400000) return WD[d.getDay()];
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}`;
}

export function dayLabel(ts) {
  const d = new Date(ts);
  const now = new Date();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return 'Сегодня';
  if (sameDay(d, y)) return 'Вчера';
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : ''}`;
}

export function lastSeenText(user) {
  if (user.online) return 'в сети';
  if (!user.lastSeen) return 'был(а) недавно';
  const d = new Date(user.lastSeen);
  const now = new Date();
  const mins = Math.floor((now - d) / 60000);
  if (mins < 1) return 'был(а) только что';
  if (mins < 60) return `был(а) ${mins} мин. назад`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return `был(а) сегодня в ${hhmm(d)}`;
  if (sameDay(d, y)) return `был(а) вчера в ${hhmm(d)}`;
  return `был(а) ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function fileSize(n) {
  if (n < 1024) return n + ' Б';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' КБ';
  return (n / 1024 / 1024).toFixed(1) + ' МБ';
}

export function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  const w = m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? few : many;
  return `${n} ${w}`;
}

// Текст со ссылками
const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])/g;
export function richText(text) {
  const frag = document.createDocumentFragment();
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    frag.append(h('a', { href: m[0], target: '_blank', rel: 'noopener noreferrer' }, m[0]));
    last = m.index + m[0].length;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}

// ───────── Тосты и модальные окна ─────────
export function toast(text, type = '') {
  const root = document.getElementById('toasts');
  const el = h('div.toast', { class: type }, text);
  root.append(el);
  setTimeout(() => el.classList.add('hide'), 2800);
  setTimeout(() => el.remove(), 3200);
}

export function modal({ title, body, actions = [], onClose, wide = false }) {
  const close = () => {
    overlay.classList.add('closing');
    setTimeout(() => overlay.remove(), 150);
    document.removeEventListener('keydown', onKey);
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const overlay = h('div.overlay', { onmousedown: (e) => { if (e.target === overlay) close(); } },
    h('div.modal', { class: wide ? 'wide' : '' },
      h('div.modal-head', h('h3', title), h('button.icon-btn', { title: 'Закрыть', onclick: close }, icon('close'))),
      h('div.modal-body', body),
      actions.length ? h('div.modal-actions', actions.map((a) =>
        h('button.btn', { class: a.kind || '', onclick: () => a.onClick(close) }, a.label))) : null));
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
  setTimeout(() => overlay.querySelector('input, textarea')?.focus(), 50);
  return close;
}

export function confirmDialog(text, okLabel = 'Да', danger = true) {
  return new Promise((resolve) => {
    let done = false;
    modal({
      title: 'Подтверждение',
      body: h('p.confirm-text', text),
      onClose: () => { if (!done) resolve(false); },
      actions: [
        { label: 'Отмена', onClick: (c) => { done = true; resolve(false); c(); } },
        { label: okLabel, kind: danger ? 'danger' : 'primary', onClick: (c) => { done = true; resolve(true); c(); } },
      ],
    });
  });
}

// Всплывающее меню рядом с точкой
export function popup(content, x, y, { className = '' } = {}) {
  document.querySelector('.popup')?._close?.();
  const el = h('div.popup', { class: className }, content);
  document.body.append(el);
  const r = el.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
  el.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
  const close = () => {
    el.remove();
    document.removeEventListener('mousedown', outside, true);
    document.removeEventListener('keydown', esc);
    window.removeEventListener('resize', close);
  };
  const outside = (e) => { if (!el.contains(e.target)) close(); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  setTimeout(() => {
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', close);
  });
  el._close = close;
  return close;
}
