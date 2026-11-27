// Панель смайликов и стикеров
import { h } from './ui.js';
import { abs } from './api.js';
import { EMOJI_CATEGORIES, getRecent, pushRecent } from './emoji.js';

export function emojiGrid(onPick, { compact = false } = {}) {
  const scroller = h('div.emoji-scroll');
  const bar = h('div.cat-bar');
  const sections = [];

  const recent = getRecent();
  const cats = [...(recent.length ? [{ icon: '🕘', title: 'Недавние', list: recent }] : []), ...EMOJI_CATEGORIES];

  for (const cat of cats) {
    const grid = h('div.emoji-grid');
    for (const e of cat.list) {
      grid.append(h('button.emoji-cell', { type: 'button', title: e, onclick: () => { pushRecent(e); onPick(e); } }, e));
    }
    const sec = h('section', h('div.emoji-title', cat.title), grid);
    sections.push(sec);
    scroller.append(sec);
    bar.append(h('button.cat-btn', { type: 'button', title: cat.title, onclick: () => { scroller.scrollTop = sec.offsetTop - scroller.offsetTop; } }, cat.icon));
  }
  scroller.addEventListener('scroll', () => {
    let idx = 0;
    sections.forEach((s, i) => { if (s.offsetTop - scroller.offsetTop <= scroller.scrollTop + 10) idx = i; });
    [...bar.children].forEach((b, i) => b.classList.toggle('active', i === idx));
  });
  bar.firstChild?.classList.add('active');
  return h('div.emoji-picker', { class: compact ? 'compact' : '' }, bar, scroller);
}

export function stickerGrid(packs, onPick) {
  const scroller = h('div.emoji-scroll');
  const bar = h('div.cat-bar');
  if (!packs.length) scroller.append(h('div.empty-note', 'Стикеры не найдены'));
  for (const pack of packs) {
    const grid = h('div.sticker-grid');
    for (const s of pack.stickers) {
      grid.append(h('button.sticker-cell', { type: 'button', title: s.emoji, onclick: () => onPick(s) },
        h('img', { src: abs(s.url), alt: s.emoji, loading: 'lazy', draggable: 'false' })));
    }
    const sec = h('section', h('div.emoji-title', pack.title), grid);
    scroller.append(sec);
    bar.append(h('button.cat-btn.pack-btn', { type: 'button', title: pack.title, onclick: () => { scroller.scrollTop = sec.offsetTop - scroller.offsetTop; } },
      h('img', { src: abs(pack.cover), alt: '' })));
  }
  return h('div.emoji-picker', bar, scroller);
}

// Панель с вкладками "Смайлы / Стикеры" для поля ввода
export function composerPicker(packs, { onEmoji, onSticker }) {
  const body = h('div.picker-body');
  let current = '';
  const tabs = h('div.picker-tabs');
  const show = (name) => {
    if (current === name) return;
    current = name;
    body.replaceChildren(name === 'emoji' ? emojiGrid(onEmoji) : stickerGrid(packs(), onSticker));
    [...tabs.children].forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  };
  tabs.append(
    h('button.picker-tab', { type: 'button', 'data-tab': 'emoji', onclick: () => show('emoji') }, '😊 Смайлы'),
    h('button.picker-tab', { type: 'button', 'data-tab': 'stickers', onclick: () => show('stickers') }, '🐱 Стикеры'),
  );
  const el = h('div.composer-picker', body, tabs);
  el.show = show;
  el.refresh = () => { const c = current; current = ''; show(c || 'emoji'); };
  show('emoji');
  return el;
}
