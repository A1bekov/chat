// Стикерпаки лежат в backend/stickers/<pack>/ и описаны в stickers/packs.json
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

let packs = [];
const byId = new Map();

export function loadStickers() {
  const file = path.join(config.stickersDir, 'packs.json');
  if (!fs.existsSync(file)) {
    console.warn('Нет stickers/packs.json — запустите: npm run stickers');
    return;
  }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  packs = raw.map((p) => ({
    id: p.id,
    title: p.title,
    cover: `/stickers/${p.id}/${p.stickers[0].file}`,
    stickers: p.stickers.map((s) => ({
      id: `${p.id}/${s.id}`,
      packId: p.id,
      emoji: s.emoji,
      url: `/stickers/${p.id}/${s.file}`,
    })),
  }));
  byId.clear();
  for (const p of packs) for (const s of p.stickers) byId.set(s.id, s);
}

export const stickerPacks = () => packs;
export const findSticker = (id) => byId.get(id);
