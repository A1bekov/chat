// Запуск бэкенда и фронтенда одной командой: node start.js
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const run = (name, dir) => {
  const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', dir === 'backend' ? 'src/server.js' : 'server.js'], {
    cwd: path.join(root, dir), stdio: 'inherit', env: process.env,
  });
  p.on('exit', (code) => { console.log(`[${name}] завершился с кодом ${code}`); process.exit(code ?? 1); });
  return p;
};

const procs = [run('backend', 'backend'), run('frontend', 'frontend')];
const stop = () => { procs.forEach((p) => p.kill()); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
