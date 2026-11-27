// Связь с бэкендом: REST + WebSocket с автопереподключением
const cfg = window.APP_CONFIG || {};
export const API_URL = (cfg.API_URL || `${location.protocol}//${location.hostname}:3000`).replace(/\/$/, '');

let token = localStorage.getItem('token') || null;
export const getToken = () => token;
export function setToken(t) {
  token = t;
  if (t) localStorage.setItem('token', t);
  else localStorage.removeItem('token');
}

// Абсолютный адрес для файлов, аватаров, стикеров
export const abs = (url) => (!url ? '' : /^https?:/.test(url) ? url : API_URL + url);

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function api(method, path, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(API_URL + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError(0, 'Нет связи с сервером');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) window.dispatchEvent(new Event('auth:expired'));
    throw new ApiError(res.status, data.error || `Ошибка ${res.status}`);
  }
  return data;
}

export function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', API_URL + '/api/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'file'));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* пусто */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new ApiError(xhr.status, data.error || 'Не удалось загрузить файл'));
    };
    xhr.onerror = () => reject(new ApiError(0, 'Нет связи с сервером'));
    xhr.send(file);
  });
}

// ───────── WebSocket ─────────
export class Socket {
  constructor(onEvent, onStatus) {
    this.onEvent = onEvent;
    this.onStatus = onStatus;
    this.delay = 1000;
    this.stopped = false;
    this.connect();
  }

  connect() {
    if (this.stopped) return;
    const url = API_URL.replace(/^http/, 'ws') + '/ws?token=' + encodeURIComponent(token);
    const ws = (this.ws = new WebSocket(url));
    this.onStatus?.('connecting');
    ws.onopen = () => {
      this.delay = 1000;
      this.onStatus?.('online');
    };
    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      this.onEvent(msg);
    };
    ws.onclose = () => {
      if (this.stopped) return;
      this.onStatus?.('offline');
      setTimeout(() => this.connect(), this.delay);
      this.delay = Math.min(this.delay * 2, 15000);
    };
  }

  send(obj) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }

  close() {
    this.stopped = true;
    this.ws?.close();
  }
}
