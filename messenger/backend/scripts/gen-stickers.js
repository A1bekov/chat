// Генератор оригинальных стикерпаков (SVG). Запуск: npm run stickers
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'stickers');

const svg = (inner, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<defs>
  <filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#000" flood-opacity=".25"/></filter>
  ${defs}
</defs>
${inner}
</svg>`;

// ───────── Глаза и рты (общие для колобков и котиков) ─────────
const eyes = {
  dot: (cx, cy, s = 1) => `<ellipse cx="${cx - 52 * s}" cy="${cy}" rx="${16 * s}" ry="${22 * s}" fill="#2b2b38"/><ellipse cx="${cx + 52 * s}" cy="${cy}" rx="${16 * s}" ry="${22 * s}" fill="#2b2b38"/>
    <circle cx="${cx - 46 * s}" cy="${cy - 9 * s}" r="${6 * s}" fill="#fff"/><circle cx="${cx + 58 * s}" cy="${cy - 9 * s}" r="${6 * s}" fill="#fff"/>`,
  happy: (cx, cy, s = 1) => `<path d="M${cx - 76 * s} ${cy + 8} q${24 * s} ${-36 * s} ${48 * s} 0 M${cx + 28 * s} ${cy + 8} q${24 * s} ${-36 * s} ${48 * s} 0" stroke="#2b2b38" stroke-width="${12 * s}" fill="none" stroke-linecap="round"/>`,
  closed: (cx, cy, s = 1) => `<path d="M${cx - 76 * s} ${cy} q${24 * s} ${22 * s} ${48 * s} 0 M${cx + 28 * s} ${cy} q${24 * s} ${22 * s} ${48 * s} 0" stroke="#2b2b38" stroke-width="${11 * s}" fill="none" stroke-linecap="round"/>`,
  heart: (cx, cy, s = 1) => [cx - 52 * s, cx + 52 * s].map((x) =>
    `<path transform="translate(${x} ${cy}) scale(${1.5 * s})" d="M0 14 C-28 -6 -18 -26 0 -14 C18 -26 28 -6 0 14Z" fill="#ff3d6e"/>`).join(''),
  star: (cx, cy, s = 1) => [cx - 52 * s, cx + 52 * s].map((x) =>
    `<path transform="translate(${x} ${cy}) scale(${1.3 * s})" d="M0 -22 L6 -7 L22 -7 L9 3 L14 19 L0 9 L-14 19 L-9 3 L-22 -7 L-6 -7Z" fill="#ffc400" stroke="#2b2b38" stroke-width="3" stroke-linejoin="round"/>`).join(''),
  wink: (cx, cy, s = 1) => `<ellipse cx="${cx - 52 * s}" cy="${cy}" rx="${16 * s}" ry="${22 * s}" fill="#2b2b38"/><circle cx="${cx - 46 * s}" cy="${cy - 9 * s}" r="${6 * s}" fill="#fff"/>
    <path d="M${cx + 28 * s} ${cy + 4} q${24 * s} ${-26 * s} ${48 * s} 0" stroke="#2b2b38" stroke-width="${12 * s}" fill="none" stroke-linecap="round"/>`,
  wide: (cx, cy, s = 1) => [cx - 52 * s, cx + 52 * s].map((x) =>
    `<circle cx="${x}" cy="${cy}" r="${28 * s}" fill="#fff" stroke="#2b2b38" stroke-width="${6 * s}"/><circle cx="${x}" cy="${cy + 2}" r="${12 * s}" fill="#2b2b38"/>`).join(''),
  angry: (cx, cy, s = 1) => `<path d="M${cx - 84 * s} ${cy - 34 * s} L${cx - 24 * s} ${cy - 14 * s} M${cx + 84 * s} ${cy - 34 * s} L${cx + 24 * s} ${cy - 14 * s}" stroke="#2b2b38" stroke-width="${12 * s}" stroke-linecap="round"/>
    <ellipse cx="${cx - 50 * s}" cy="${cy + 6}" rx="${14 * s}" ry="${16 * s}" fill="#2b2b38"/><ellipse cx="${cx + 50 * s}" cy="${cy + 6}" rx="${14 * s}" ry="${16 * s}" fill="#2b2b38"/>`,
  sad: (cx, cy, s = 1) => `<path d="M${cx - 80 * s} ${cy - 22 * s} L${cx - 30 * s} ${cy - 36 * s} M${cx + 80 * s} ${cy - 22 * s} L${cx + 30 * s} ${cy - 36 * s}" stroke="#2b2b38" stroke-width="${9 * s}" stroke-linecap="round"/>
    <ellipse cx="${cx - 52 * s}" cy="${cy + 4}" rx="${15 * s}" ry="${20 * s}" fill="#2b2b38"/><ellipse cx="${cx + 52 * s}" cy="${cy + 4}" rx="${15 * s}" ry="${20 * s}" fill="#2b2b38"/>
    <circle cx="${cx - 47 * s}" cy="${cy - 4 * s}" r="${6 * s}" fill="#fff"/><circle cx="${cx + 57 * s}" cy="${cy - 4 * s}" r="${6 * s}" fill="#fff"/>`,
  shades: (cx, cy, s = 1) => `<path d="M${cx - 100 * s} ${cy - 22 * s} H${cx + 100 * s}" stroke="#1a1a22" stroke-width="${10 * s}" stroke-linecap="round"/>
    <path d="M${cx - 96 * s} ${cy - 22 * s} h${78 * s} q0 ${50 * s} ${-40 * s} ${50 * s} q${-38 * s} 0 ${-38 * s} ${-50 * s}Z M${cx + 18 * s} ${cy - 22 * s} h${78 * s} q0 ${50 * s} ${-40 * s} ${50 * s} q${-38 * s} 0 ${-38 * s} ${-50 * s}Z" fill="#1a1a22"/>
    <path d="M${cx - 80 * s} ${cy - 12 * s} l${18 * s} 0 M${cx + 34 * s} ${cy - 12 * s} l${18 * s} 0" stroke="#7a7a99" stroke-width="${6 * s}" stroke-linecap="round"/>`,
  x: (cx, cy, s = 1) => [cx - 52 * s, cx + 52 * s].map((x) =>
    `<path d="M${x - 16 * s} ${cy - 16 * s} l${32 * s} ${32 * s} M${x + 16 * s} ${cy - 16 * s} l${-32 * s} ${32 * s}" stroke="#2b2b38" stroke-width="${11 * s}" stroke-linecap="round"/>`).join(''),
};

const mouths = {
  smile: (cx, cy, s = 1) => `<path d="M${cx - 36 * s} ${cy} q${36 * s} ${34 * s} ${72 * s} 0" stroke="#2b2b38" stroke-width="${11 * s}" fill="none" stroke-linecap="round"/>`,
  grin: (cx, cy, s = 1) => `<path d="M${cx - 48 * s} ${cy - 6} h${96 * s} q0 ${56 * s} ${-48 * s} ${56 * s} q${-48 * s} 0 ${-48 * s} ${-56 * s}Z" fill="#2b2b38"/>
    <path d="M${cx - 28 * s} ${cy + 34 * s} q${28 * s} ${-22 * s} ${56 * s} 0 q${-28 * s} ${18 * s} ${-56 * s} 0Z" fill="#ff6f8e"/>`,
  laugh: (cx, cy, s = 1) => `<path d="M${cx - 60 * s} ${cy - 10} h${120 * s} q0 ${76 * s} ${-60 * s} ${76 * s} q${-60 * s} 0 ${-60 * s} ${-76 * s}Z" fill="#2b2b38"/>
    <path d="M${cx - 34 * s} ${cy + 48 * s} q${34 * s} ${-30 * s} ${68 * s} 0 q${-34 * s} ${22 * s} ${-68 * s} 0Z" fill="#ff6f8e"/>
    <rect x="${cx - 44 * s}" y="${cy - 10}" width="${88 * s}" height="${14 * s}" rx="${4 * s}" fill="#fff"/>`,
  sad: (cx, cy, s = 1) => `<path d="M${cx - 34 * s} ${cy + 20 * s} q${34 * s} ${-30 * s} ${68 * s} 0" stroke="#2b2b38" stroke-width="${11 * s}" fill="none" stroke-linecap="round"/>`,
  o: (cx, cy, s = 1) => `<ellipse cx="${cx}" cy="${cy + 14 * s}" rx="${22 * s}" ry="${28 * s}" fill="#2b2b38"/>`,
  flat: (cx, cy, s = 1) => `<path d="M${cx - 30 * s} ${cy + 10 * s} h${60 * s}" stroke="#2b2b38" stroke-width="${11 * s}" stroke-linecap="round"/>`,
  tongue: (cx, cy, s = 1) => `<path d="M${cx - 40 * s} ${cy} q${40 * s} ${30 * s} ${80 * s} 0" stroke="#2b2b38" stroke-width="${11 * s}" fill="none" stroke-linecap="round"/>
    <path d="M${cx + 4 * s} ${cy + 14 * s} q${2 * s} ${40 * s} ${24 * s} ${36 * s} q${18 * s} ${-4 * s} ${8 * s} ${-44 * s}Z" fill="#ff6f8e" stroke="#2b2b38" stroke-width="${6 * s}" stroke-linejoin="round"/>`,
  kiss: (cx, cy, s = 1) => `<path d="M${cx - 8 * s} ${cy - 4} q${26 * s} ${8 * s} 0 ${18 * s} q${26 * s} ${8 * s} 0 ${18 * s}" stroke="#2b2b38" stroke-width="${10 * s}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  wavy: (cx, cy, s = 1) => `<path d="M${cx - 44 * s} ${cy + 16 * s} q${11 * s} ${-16 * s} ${22 * s} 0 t${22 * s} 0 t${22 * s} 0 t${22 * s} 0" stroke="#2b2b38" stroke-width="${10 * s}" fill="none" stroke-linecap="round"/>`,
};

const extras = {
  blush: (cx, cy, s = 1) => `<ellipse cx="${cx - 96 * s}" cy="${cy}" rx="${24 * s}" ry="${14 * s}" fill="#ff7a9a" opacity=".55"/><ellipse cx="${cx + 96 * s}" cy="${cy}" rx="${24 * s}" ry="${14 * s}" fill="#ff7a9a" opacity=".55"/>`,
  tears: (cx, cy) => `<path d="M${cx - 60} ${cy} q-16 40 0 60 q16 -20 0 -60Z M${cx + 60} ${cy} q-16 40 0 60 q16 -20 0 -60Z" fill="#5cc8ff" stroke="#2b8ac4" stroke-width="4"/>`,
  bigTears: (cx, cy) => `<path d="M${cx - 66} ${cy} q-12 60 -30 120 h40 q-6 -60 -10 -120Z M${cx + 66} ${cy} q12 60 30 120 h-40 q6 -60 10 -120Z" fill="#5cc8ff" opacity=".9"/>`,
  sweat: () => `<path d="M372 120 q-26 44 0 62 q26 -18 0 -62Z" fill="#7fd6ff" stroke="#2b8ac4" stroke-width="5"/>`,
  zzz: () => `<g font-family="Arial Black, Arial, sans-serif" font-weight="900" fill="#5a6cff" stroke="#fff" stroke-width="6" paint-order="stroke">
    <text x="360" y="130" font-size="64">Z</text><text x="410" y="80" font-size="46">z</text><text x="446" y="44" font-size="32">z</text></g>`,
  anger: () => `<g transform="translate(380 110)" stroke="#e8264a" stroke-width="12" stroke-linecap="round" fill="none">
    <path d="M-30 -8 q12 0 14 -16 M8 -30 q0 12 16 14 M30 8 q-12 0 -14 16 M-8 30 q0 -12 -16 -14"/></g>`,
  confetti: () => {
    const c = ['#ff4d6d', '#ffc400', '#3ad29f', '#4d8bff', '#b65cff'];
    let out = '';
    const pts = [[70, 90], [120, 50], [420, 70], [460, 140], [60, 200], [450, 260], [100, 420], [430, 410], [250, 40], [40, 320]];
    pts.forEach(([x, y], i) => {
      out += i % 2 ? `<circle cx="${x}" cy="${y}" r="10" fill="${c[i % 5]}"/>`
        : `<rect x="${x}" y="${y}" width="16" height="30" rx="4" fill="${c[i % 5]}" transform="rotate(${i * 37} ${x} ${y})"/>`;
    });
    return out;
  },
  hearts: () => [[400, 110, 1.6], [440, 190, 1], [90, 130, 1.2]].map(([x, y, k]) =>
    `<path transform="translate(${x} ${y}) scale(${k * 1.6})" d="M0 14 C-28 -6 -18 -26 0 -14 C18 -26 28 -6 0 14Z" fill="#ff3d6e" stroke="#fff" stroke-width="3"/>`).join(''),
  sparkles: () => [[90, 110, 1.2], [420, 90, 1], [440, 380, .8]].map(([x, y, k]) =>
    `<path transform="translate(${x} ${y}) scale(${k})" d="M0 -40 Q6 -6 40 0 Q6 6 0 40 Q-6 6 -40 0 Q-6 -6 0 -40Z" fill="#ffd43b" stroke="#fff" stroke-width="4"/>`).join(''),
  question: () => `<text x="380" y="150" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="120" fill="#4d8bff" stroke="#fff" stroke-width="8" paint-order="stroke">?</text>`,
  thumb: () => `<g transform="translate(372 340) rotate(-12)">
    <rect x="-46" y="-6" width="40" height="78" rx="10" fill="#4d8bff" stroke="#2b2b38" stroke-width="7"/>
    <path d="M-6 -6 q14 -6 20 -30 q6 -28 22 -24 q16 4 10 34 l-4 20 h44 q22 0 18 22 l-10 48 q-4 18 -24 18 h-76Z" fill="#ffcf7a" stroke="#2b2b38" stroke-width="7" stroke-linejoin="round"/></g>`,
  hat: () => `<g transform="translate(0 36)"><path d="M196 112 L262 -2 L322 110Z" fill="#ff4d6d" stroke="#fff" stroke-width="8" stroke-linejoin="round" transform="rotate(10 260 60)"/>
    <circle cx="276" cy="-2" r="18" fill="#ffc400" stroke="#fff" stroke-width="6" transform="rotate(10 260 60)"/>
    <path d="M206 98 l30 -6 M226 62 l28 -4" stroke="#ffc400" stroke-width="10" stroke-linecap="round" transform="rotate(10 260 60)"/></g>`,
};

// ───────── Колобки ─────────
function blob(color, light, face) {
  const body = `<path d="M256 70 C370 70 440 150 440 270 C440 380 360 450 256 450 C150 450 72 382 72 270 C72 150 142 70 256 70Z"`;
  return svg(`
    <g filter="url(#sh)">${body} fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round"/></g>
    ${body} fill="url(#g)"/>
    <ellipse cx="190" cy="150" rx="46" ry="26" fill="#fff" opacity=".45" transform="rotate(-25 190 150)"/>
    ${face}`,
  `<radialGradient id="g" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${color}"/></radialGradient>`);
}

const blobs = [
  { id: 'hello', emoji: '👋', c: ['#ffb627', '#ffe07a'], e: 'happy', m: 'grin', x: ['blush', 'sparkles'] },
  { id: 'love', emoji: '😍', c: ['#ff5c8a', '#ffb3c8'], e: 'heart', m: 'smile', x: ['blush', 'hearts'] },
  { id: 'lol', emoji: '😂', c: ['#ffb627', '#ffe07a'], e: 'closed', m: 'laugh', x: ['bigTears'] },
  { id: 'sad', emoji: '😢', c: ['#5aa9ff', '#b9dcff'], e: 'sad', m: 'sad', x: ['tears'] },
  { id: 'angry', emoji: '😡', c: ['#ff4b3a', '#ff9a7a'], e: 'angry', m: 'flat', x: ['anger'] },
  { id: 'wow', emoji: '😮', c: ['#a37bff', '#d8c6ff'], e: 'wide', m: 'o', x: ['sparkles'] },
  { id: 'cool', emoji: '😎', c: ['#2fc98f', '#9cf0cc'], e: 'shades', m: 'smile', x: [] },
  { id: 'sleep', emoji: '😴', c: ['#7b8cff', '#c7cdff'], e: 'closed', m: 'o', x: ['zzz'] },
  { id: 'wink', emoji: '😉', c: ['#ff8a3d', '#ffc79c'], e: 'wink', m: 'tongue', x: ['blush'] },
  { id: 'party', emoji: '🥳', c: ['#ff5ca8', '#ffb3d9'], e: 'happy', m: 'grin', x: ['confetti', 'hat'] },
  { id: 'ok', emoji: '👍', c: ['#2fc98f', '#9cf0cc'], e: 'dot', m: 'smile', x: ['thumb'] },
  { id: 'hmm', emoji: '🤔', c: ['#9aa7b8', '#dbe3ec'], e: 'dot', m: 'wavy', x: ['question'] },
  { id: 'nervous', emoji: '😅', c: ['#ffd23f', '#fff0a6'], e: 'happy', m: 'grin', x: ['sweat'] },
  { id: 'kiss', emoji: '😘', c: ['#ff7aa8', '#ffc3d8'], e: 'wink', m: 'kiss', x: ['blush', 'hearts'] },
  { id: 'dead', emoji: '😵', c: ['#8fd16a', '#d3f3bf'], e: 'x', m: 'wavy', x: [] },
  { id: 'star', emoji: '🤩', c: ['#ffb627', '#ffe07a'], e: 'star', m: 'grin', x: ['sparkles'] },
];

// ───────── Котики ─────────
function cat(fur, inner, face) {
  const head = `<path d="M110 170 L120 60 Q124 40 142 52 L214 108 Q256 98 298 108 L370 52 Q388 40 392 60 L402 170 Q448 230 430 320 Q404 446 256 446 Q108 446 82 320 Q64 230 110 170Z"`;
  return svg(`
    <g filter="url(#sh)">${head} fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round"/></g>
    ${head} fill="${fur}" stroke="#2b2b38" stroke-width="8" stroke-linejoin="round"/>
    <path d="M138 80 L196 118 L144 150Z M374 80 L316 118 L368 150Z" fill="${inner}"/>
    <path d="M226 118 l10 34 M256 110 v38 M286 118 l-10 34" stroke="#2b2b38" stroke-opacity=".25" stroke-width="10" stroke-linecap="round"/>
    <path d="M70 300 l96 -10 M74 340 l94 -24 M442 300 l-96 -10 M438 340 l-94 -24" stroke="#2b2b38" stroke-width="6" stroke-linecap="round"/>
    <path d="M240 300 h32 l-16 16Z" fill="#ff7a9a" stroke="#2b2b38" stroke-width="5" stroke-linejoin="round"/>
    ${face}`);
}

const cats = [
  { id: 'hi', emoji: '😺', fur: '#ffa94d', in: '#ffd6a8', e: 'happy', m: 'smile', x: ['blush'] },
  { id: 'love', emoji: '😻', fur: '#f1f3f5', in: '#ffc9d6', e: 'heart', m: 'smile', x: ['blush', 'hearts'] },
  { id: 'lol', emoji: '😹', fur: '#ffa94d', in: '#ffd6a8', e: 'closed', m: 'laugh', x: ['bigTears'] },
  { id: 'cry', emoji: '😿', fur: '#adb5bd', in: '#e9ecef', e: 'sad', m: 'sad', x: ['tears'] },
  { id: 'angry', emoji: '😾', fur: '#495057', in: '#868e96', e: 'angry', m: 'flat', x: ['anger'] },
  { id: 'shock', emoji: '🙀', fur: '#f1f3f5', in: '#ffc9d6', e: 'wide', m: 'o', x: ['sweat'] },
  { id: 'cool', emoji: '😼', fur: '#9aa7b8', in: '#dbe3ec', e: 'shades', m: 'smile', x: ['sparkles'] },
  { id: 'sleep', emoji: '😪', fur: '#ffa94d', in: '#ffd6a8', e: 'closed', m: 'wavy', x: ['zzz'] },
  { id: 'kiss', emoji: '😽', fur: '#f1f3f5', in: '#ffc9d6', e: 'closed', m: 'kiss', x: ['blush', 'hearts'] },
  { id: 'ok', emoji: '👍', fur: '#ffa94d', in: '#ffd6a8', e: 'wink', m: 'tongue', x: ['thumb'] },
];

// ───────── Фразы ─────────
function word(text, bg, fg, rot, size = 92, emoji = '') {
  const lines = text.split('\n');
  const tspans = lines.map((l, i) => `<tspan x="256" dy="${i === 0 ? -(lines.length - 1) * size * 0.55 : size * 1.1}">${l}</tspan>`).join('');
  return svg(`
    <g transform="rotate(${rot} 256 256)">
      <g filter="url(#sh)"><rect x="48" y="128" width="416" height="256" rx="72" fill="#fff"/></g>
      <rect x="64" y="144" width="384" height="224" rx="60" fill="${bg}"/>
      <path d="M140 368 l-30 70 l90 -70Z" fill="${bg}" stroke="#fff" stroke-width="16" stroke-linejoin="round"/>
      <rect x="64" y="144" width="384" height="224" rx="60" fill="${bg}"/>
      <text x="256" y="${290}" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="${size}" fill="${fg}"
        stroke="rgba(0,0,0,.18)" stroke-width="6" paint-order="stroke">${tspans}</text>
    </g>
    ${emoji ? `<text x="420" y="150" font-size="96" text-anchor="middle">${emoji}</text>` : ''}`);
}

const words = [
  { id: 'privet', emoji: '👋', t: 'Привет!', bg: '#4d8bff', fg: '#fff', r: -6 },
  { id: 'spasibo', emoji: '🙏', t: 'Спасибо!', bg: '#2fc98f', fg: '#fff', r: 4, s: 80 },
  { id: 'ok', emoji: '👌', t: 'ОК', bg: '#ffb627', fg: '#2b2b38', r: -4, s: 130 },
  { id: 'haha', emoji: '😂', t: 'ХА-ХА', bg: '#ff5ca8', fg: '#fff', r: 6, s: 104 },
  { id: 'love', emoji: '❤️', t: 'Люблю', bg: '#ff3d6e', fg: '#fff', r: -5 },
  { id: 'poka', emoji: '👋', t: 'Пока!', bg: '#a37bff', fg: '#fff', r: 5 },
  { id: 'wait', emoji: '⏳', t: 'Секунду', bg: '#495057', fg: '#fff', r: -3, s: 76 },
  { id: 'yes', emoji: '✅', t: 'ДА!', bg: '#2fc98f', fg: '#fff', r: -7, s: 130 },
  { id: 'no', emoji: '❌', t: 'НЕТ', bg: '#ff4b3a', fg: '#fff', r: 6, s: 120 },
  { id: 'gn', emoji: '🌙', t: 'Спокойной\nночи', bg: '#3b3f8f', fg: '#ffe07a', r: -4, s: 62 },
];

// ───────── Сборка ─────────
function face(e, m, x, { ey = 250, my = 318, s = 1 } = {}) {
  return (x.includes('blush') ? extras.blush(256, ey + 46, s) : '') +
    eyes[e](256, ey, s) + mouths[m](256, my, s) +
    x.filter((k) => k !== 'blush').map((k) => (k === 'tears' || k === 'bigTears' ? extras[k](256, ey + 26) : extras[k]())).join('');
}

const packs = [
  {
    id: 'blobs', title: 'Колобки',
    items: blobs.map((b) => ({ id: b.id, emoji: b.emoji, svg: blob(b.c[0], b.c[1], face(b.e, b.m, b.x)) })),
  },
  {
    id: 'cats', title: 'Котики',
    items: cats.map((c) => ({ id: c.id, emoji: c.emoji, svg: cat(c.fur, c.in, face(c.e, c.m, c.x, { ey: 232, my: 322, s: 0.9 })) })),
  },
  {
    id: 'words', title: 'Фразы',
    items: words.map((w) => ({ id: w.id, emoji: w.emoji, svg: word(w.t, w.bg, w.fg, w.r, w.s) })),
  },
];

const manifest = [];
for (const p of packs) {
  const dir = path.join(outDir, p.id);
  fs.mkdirSync(dir, { recursive: true });
  for (const it of p.items) fs.writeFileSync(path.join(dir, `${it.id}.svg`), it.svg);
  manifest.push({ id: p.id, title: p.title, stickers: p.items.map((it) => ({ id: it.id, emoji: it.emoji, file: `${it.id}.svg` })) });
}
fs.writeFileSync(path.join(outDir, 'packs.json'), JSON.stringify(manifest, null, 2));
console.log(`Готово: ${manifest.reduce((n, p) => n + p.stickers.length, 0)} стикеров в ${manifest.length} паках → ${outDir}`);
