import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const config = {
  port: Number(process.env.PORT) || 3000,
  host: process.env.HOST || '0.0.0.0',
  // Откуда разрешены запросы (адрес фронтенда). '*' — с любого.
  corsOrigin: process.env.CORS_ORIGIN || '*',
  dbPath: process.env.DB_PATH || path.join(root, 'data', 'messenger.db'),
  uploadsDir: process.env.UPLOADS_DIR || path.join(root, 'uploads'),
  stickersDir: path.join(root, 'stickers'),
  maxUploadBytes: (Number(process.env.MAX_UPLOAD_MB) || 20) * 1024 * 1024,
  sessionDays: 30,
};
