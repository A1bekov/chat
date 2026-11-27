# ⚡ Пульс — мессенджер

Веб-мессенджер в духе WhatsApp / Telegram / VK: личные чаты, группы, смайлики, стикеры, реакции, файлы и фото. Сообщения приходят мгновенно (WebSocket).

Фронтенд и бэкенд — отдельные приложения. **Внешних зависимостей нет**: не нужен `npm install`, нужен только Node.js 22.13 или новее (база данных SQLite встроена в Node).

## Быстрый старт

```bash
cd messenger
npm start            # запускает бэкенд (порт 3000) и фронтенд (порт 5173)
```

Откройте http://localhost:5173, зарегистрируйтесь. Чтобы проверить переписку, откройте второе окно в режиме инкогнито и зарегистрируйте второго пользователя.

Можно запускать части по отдельности, каждую в своём терминале:

```bash
cd backend  && npm start     # API + WebSocket → http://localhost:3000
cd frontend && npm start     # интерфейс → http://localhost:5173
```

Через Docker: `docker compose up`.

## Возможности

- Регистрация и вход (пароли хешируются scrypt, сессии по токену)
- Поиск людей по имени и @логину, личные чаты, «Избранное» (чат с собой)
- Группы: создание, фото и описание, добавление и удаление участников, администраторы, передача прав владельца при выходе
- Текст, смайлики (более 1000, по категориям, недавние), стикеры (3 пака, 36 штук), фото, файлы до 20 МБ
- Ответы на сообщения, редактирование (↑ в пустом поле — изменить последнее), удаление, реакции
- В сети / был(а) в…, «печатает…», галочки ✓ отправлено и ✓✓ прочитано, счётчики непрочитанных
- Уведомления браузера и звук, режим «без звука» для чата
- Перетаскивание файлов и вставка картинок из буфера, просмотр фото на весь экран
- Светлая и тёмная тема, мобильная версия, автопереподключение при обрыве связи

## Структура

```
messenger/
├── backend/                  Сервер (Node.js, без фреймворков)
│   ├── src/server.js         HTTP-сервер, CORS, раздача файлов, WebSocket
│   ├── src/routes.js         REST API: auth, users, chats, messages, upload
│   ├── src/db.js             Схема базы SQLite
│   ├── src/ws.js             WebSocket (RFC 6455) и рассылка событий
│   ├── src/auth.js           Пароли и сессии
│   ├── stickers/             Стикерпаки (SVG) + packs.json
│   ├── scripts/gen-stickers.js  Генератор стикеров
│   ├── data/                 Файл базы (создаётся автоматически)
│   └── uploads/              Загруженные файлы
├── frontend/                 Клиент (чистый JS, без сборки)
│   ├── server.js             Раздача статики и config.js
│   └── public/               index.html, css/, js/
├── start.js                  Запуск обеих частей
└── docker-compose.yml
```

## База данных

Таблицы: `users`, `sessions`, `chats`, `chat_members` (роль и последнее прочитанное), `messages` (text / sticker / image / file / system), `reactions`, `files`. Файл: `backend/data/messenger.db`.

## Настройки

| Переменная | Где | По умолчанию | Что это |
|---|---|---|---|
| `PORT` | backend | 3000 | Порт API |
| `CORS_ORIGIN` | backend | `*` | Адреса фронтенда через запятую |
| `DB_PATH` | backend | `data/messenger.db` | Путь к базе |
| `UPLOADS_DIR` | backend | `uploads/` | Папка для файлов |
| `MAX_UPLOAD_MB` | backend | 20 | Лимит размера файла |
| `PORT` | frontend | 5173 | Порт интерфейса |
| `API_URL` | frontend | тот же хост, порт 3000 | Адрес бэкенда для браузера |

Пример для сервера с доменом:
`API_URL=https://api.example.com npm --prefix frontend start`.

Если открыть фронтенд по IP-адресу компьютера (например, `http://192.168.1.5:5173`), к нему можно подключиться с телефона в той же Wi-Fi-сети.

## API (кратко)

Все запросы, кроме входа и регистрации, отправляются с заголовком `Authorization: Bearer <token>`.

```
POST   /api/auth/register  {username, displayName, password}
POST   /api/auth/login     {username, password}
GET    /api/me             PATCH /api/me {displayName, bio, avatarFileId, oldPassword, newPassword}
GET    /api/users/search?q=
GET    /api/chats          GET /api/chats/:id
POST   /api/chats/private  {userId}
POST   /api/chats/group    {title, description, memberIds, avatarFileId}
PATCH  /api/chats/:id      {title, description, avatarFileId, muted}
POST   /api/chats/:id/members           {userIds}
PATCH  /api/chats/:id/members/:userId   {role: admin|member}
DELETE /api/chats/:id/members/:userId   (удалить участника / выйти самому)
GET    /api/chats/:id/messages?before=&limit=
POST   /api/chats/:id/messages {type: text|sticker|image|file, text, stickerId, fileId, replyToId}
PATCH  /api/messages/:id {text}       DELETE /api/messages/:id
POST   /api/messages/:id/reactions {emoji}
POST   /api/upload   (тело — сам файл, заголовок X-File-Name)
GET    /api/stickers
WS     /ws?token=…   события: message:new, message:updated, chat:updated, chat:removed, typing, read, presence, user:updated
```

## Для работы в интернете

- Поставьте перед сервером Nginx или Caddy с HTTPS: без HTTPS браузер не покажет уведомления на чужом домене. WebSocket проксируйте на `/ws`.
- Укажите `CORS_ORIGIN=https://ваш-сайт`.
- Делайте резервные копии `backend/data/` и `backend/uploads/`.
- Под большую нагрузку SQLite можно заменить на PostgreSQL: все запросы собраны в `routes.js`.
