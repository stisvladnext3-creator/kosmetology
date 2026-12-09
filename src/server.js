import express from 'express';
import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { bookingHref, cleanContent, InputError, withStudioServices } from './content.js';
import { initialContent } from './initial-content.js';
import { adminPage, bookingResult, renderPage } from './views.js';

const app = express();
const env = process.env;
const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const adminAssetsDir = fileURLToPath(new URL('./admin/', import.meta.url));
const dataDir = resolve(env.DATA_DIR || 'data');
const uploadsDir = resolve(dataDir, 'uploads');
await mkdir(uploadsDir, { recursive: true, mode: 0o700 });

const db = new DatabaseSync(resolve(dataDir, 'studio.sqlite'));
db.exec(`
  PRAGMA busy_timeout = 5000;
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS content (
    id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin (
    id INTEGER PRIMARY KEY CHECK (id = 1), username TEXT NOT NULL, password TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin_route (
    id INTEGER PRIMARY KEY CHECK (id = 1), path TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, csrf TEXT NOT NULL, expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL,
    service TEXT NOT NULL, created INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS request_limits (
    key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL
  );
`);
const sql = (statement) => db.prepare(statement);
sql('INSERT OR IGNORE INTO admin_route (id, path) VALUES (1, ?)').run(`/studio-${randomBytes(24).toString('hex')}`);
const { path: storedAdminPath } = sql('SELECT path FROM admin_route WHERE id = 1').get();
const adminPath = env.ADMIN_PATH || storedAdminPath;
if (!/^\/(?:s\/|studio-)[a-z0-9][a-z0-9-]{23,63}$/.test(adminPath)) {
  throw new Error('ADMIN_PATH must start with /s/ or /studio- followed by 24–64 lowercase letters, digits or hyphens.');
}
if (process.argv.includes('--show-admin-path')) {
  console.log(adminPath);
  db.close();
  process.exit(0);
}
sql('INSERT OR IGNORE INTO content (id, revision, data) VALUES (1, 1, ?)').run(JSON.stringify(cleanContent(initialContent)));

const derive = promisify(scrypt);
const randomToken = () => randomBytes(32).toString('hex');
const digest = (value) => createHash('sha256').update(value).digest('hex');

async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return `${salt}:${(await derive(password, salt, 64)).toString('hex')}`;
}

async function passwordMatches(password, stored) {
  const [salt] = stored.split(':');
  const attempted = await passwordHash(password, salt);
  return timingSafeEqual(Buffer.from(attempted), Buffer.from(stored));
}

if (!sql('SELECT id FROM admin WHERE id = 1').get() && env.ADMIN_INITIAL_PASSWORD) {
  if (env.ADMIN_INITIAL_PASSWORD.length < 12 || env.ADMIN_INITIAL_PASSWORD.length > 128) {
    throw new Error('ADMIN_INITIAL_PASSWORD must contain 12–128 characters.');
  }
  const hash = await passwordHash(env.ADMIN_INITIAL_PASSWORD);
  sql('INSERT OR IGNORE INTO admin (id, username, password) VALUES (1, ?, ?)').run(env.ADMIN_USERNAME || 'admin_studio', hash);
}

const dummyHash = await passwordHash(randomToken());
const cookieName = 'studio_session';
const sessionAge = 1000 * 60 * 60 * 12;
const cookieOptions = (req) => ({
  httpOnly: true, sameSite: 'strict', path: adminPath,
  secure: env.SECURE_COOKIES === 'true' || req.secure || req.get('x-forwarded-proto') === 'https',
});

function createSession() {
  const token = randomToken();
  const csrf = randomToken();
  const now = Date.now();
  sql('DELETE FROM sessions WHERE expires <= ?').run(now);
  sql('INSERT INTO sessions (id, csrf, expires) VALUES (?, ?, ?)').run(digest(token), csrf, now + sessionAge);
  return { token, csrf };
}

function setSessionCookie(req, res, token) {
  res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: sessionAge });
}

function limit(key, max, interval) {
  const now = Date.now();
  sql('DELETE FROM request_limits WHERE expires <= ?').run(now);
  const { count } = sql(`
    INSERT INTO request_limits (key, count, expires) VALUES (?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET count = count + 1
    RETURNING count
  `).get(key, now + interval);
  return count <= max;
}

function authenticated(req, res, next) {
  const token = req.headers.cookie?.split(';').map((item) => item.trim()).find((item) => item.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return res.status(401).json({ error: 'Войдите в админку.' });
  const id = digest(token);
  const session = sql('SELECT csrf FROM sessions WHERE id = ? AND expires > ?').get(id, Date.now());
  if (!session) return res.status(401).json({ error: 'Сессия истекла. Войдите снова.' });
  if (req.method !== 'GET' && req.get('x-studio-csrf') !== session.csrf) {
    return res.status(403).json({ error: 'Обновите страницу и повторите запрос.' });
  }
  req.adminSession = { id, csrf: session.csrf };
  next();
}

function loadContent() {
  const { data, revision } = sql('SELECT data, revision FROM content WHERE id = 1').get();
  return { content: withStudioServices(JSON.parse(data)), revision };
}

const imageTypes = {
  'image/jpeg': { extension: 'jpg', matches: (file) => file.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) },
  'image/png': { extension: 'png', matches: (file) => file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  'image/webp': { extension: 'webp', matches: (file) => file.toString('ascii', 0, 4) === 'RIFF' && file.toString('ascii', 8, 12) === 'WEBP' },
  'video/mp4': { extension: 'mp4', matches: (file) => file.toString('ascii', 4, 8) === 'ftyp' },
  'video/webm': { extension: 'webm', matches: (file) => file.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) },
};

app.disable('x-powered-by');
const proxyHops = Number(env.TRUST_PROXY_HOPS || 0);
if (Number.isInteger(proxyHops) && proxyHops > 0) app.set('trust proxy', proxyHops);
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' https:; media-src 'self' https:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
  });
  next();
});
app.use(adminPath, (req, res, next) => {
  res.set({
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
  });
  next();
});
app.use(express.static(publicDir, { maxAge: '1h', index: false }));
app.use('/uploads', express.static(uploadsDir, { maxAge: '1y', immutable: true, index: false }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '16kb' }));

const adminRouter = express.Router();
adminRouter.use('/assets', express.static(adminAssetsDir, { index: false, cacheControl: false }));
adminRouter.get('/', (req, res) => res.type('html').send(adminPage(adminPath)));
adminRouter.post('/api/login', async (req, res) => {
  if (req.get('x-studio-request') !== 'admin') return res.status(403).json({ error: 'Обновите страницу и повторите запрос.' });
  const key = `login:${req.ip}`;
  if (!limit(key, 8, 15 * 60 * 1000)) return res.status(429).json({ error: 'Слишком много попыток. Попробуйте через 15 минут.' });
  const admin = sql('SELECT username, password FROM admin WHERE id = 1').get();
  if (!admin) return res.status(503).json({ error: 'Задайте первоначальный пароль на сервере.' });
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string' || password.length > 128) {
    return res.status(400).json({ error: 'Введите логин и пароль.' });
  }
  const correct = username === admin.username;
  const valid = await passwordMatches(password, correct ? admin.password : dummyHash);
  if (!correct || !valid || sql('SELECT password FROM admin WHERE id = 1').get().password !== admin.password) {
    return res.status(401).json({ error: 'Неверный логин или пароль.' });
  }
  sql('DELETE FROM request_limits WHERE key = ?').run(key);
  const { token, csrf } = createSession();
  setSessionCookie(req, res, token);
  res.json({ csrf });
});

adminRouter.use('/api', authenticated);
adminRouter.get('/api/content', (req, res) => res.json({ ...loadContent(), csrf: req.adminSession.csrf }));
adminRouter.put('/api/content', (req, res) => {
  const content = cleanContent(req.body?.content);
  const revision = req.body?.revision;
  if (!Number.isSafeInteger(revision)) throw new InputError('Обновите страницу и повторите запрос.');
  const update = sql('UPDATE content SET data = ?, revision = revision + 1 WHERE id = 1 AND revision = ?').run(JSON.stringify(content), revision);
  if (!update.changes) return res.status(409).json({ error: 'Кто-то уже обновил сайт. Откройте админку заново, чтобы увидеть изменения.' });
  res.json({ content, revision: revision + 1 });
});

adminRouter.post('/api/logout', (req, res) => {
  sql('DELETE FROM sessions WHERE id = ?').run(req.adminSession.id);
  res.clearCookie(cookieName, cookieOptions(req)).sendStatus(204);
});

adminRouter.post('/api/password', async (req, res) => {
  const { current, password } = req.body ?? {};
  if (typeof current !== 'string' || current.length > 128 || typeof password !== 'string' || password.length < 12 || password.length > 128 || current === password) {
    throw new InputError('Введите новый пароль длиной от 12 до 128 символов. Он должен отличаться от текущего.');
  }
  const key = `password:${req.adminSession.id}`;
  if (!limit(key, 6, 15 * 60 * 1000)) return res.status(429).json({ error: 'Слишком много попыток. Попробуйте через 15 минут.' });
  const { password: stored } = sql('SELECT password FROM admin WHERE id = 1').get();
  if (!await passwordMatches(current, stored)) throw new InputError('Текущий пароль введён неверно.');
  const hash = await passwordHash(password);
  db.exec('BEGIN IMMEDIATE');
  let session;
  try {
    const updated = sql('UPDATE admin SET password = ? WHERE id = 1 AND password = ?').run(hash, stored);
    if (!updated.changes) throw new InputError('Пароль уже изменён. Войдите в админку заново.');
    db.exec('DELETE FROM sessions');
    session = createSession();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  setSessionCookie(req, res, session.token);
  res.json({ csrf: session.csrf });
});

adminRouter.post('/api/media', express.raw({ type: Object.keys(imageTypes), limit: '40mb' }), async (req, res) => {
  const type = imageTypes[req.get('content-type')?.split(';')[0].toLowerCase()];
  if (!type || !Buffer.isBuffer(req.body) || !type.matches(req.body)) {
    throw new InputError('Поддерживаются JPG, PNG, WebP, MP4 и WebM.');
  }
  if (type.extension !== 'mp4' && type.extension !== 'webm' && req.body.length > 8 * 1024 * 1024) {
    throw new InputError('Размер изображения не должен превышать 8 МБ.');
  }
  const file = `${randomUUID()}.${type.extension}`;
  await writeFile(resolve(uploadsDir, file), req.body, { flag: 'wx', mode: 0o600 });
  res.status(201).json({ url: `/uploads/${file}` });
});

adminRouter.get('/api/bookings', (req, res) => {
  const cursor = Number(req.query.before);
  const before = Number.isSafeInteger(cursor) && cursor > 0 ? cursor : Number.MAX_SAFE_INTEGER;
  const rows = sql('SELECT rowid AS cursor, * FROM bookings WHERE rowid < ? ORDER BY rowid DESC LIMIT 101').all(before);
  const bookings = rows.slice(0, 100);
  res.json({ bookings, next: rows.length > 100 ? bookings.at(-1).cursor : null });
});

adminRouter.patch('/api/bookings/:id', (req, res) => {
  if (typeof req.body?.done !== 'boolean') throw new InputError('Укажите статус заявки.');
  const changed = sql('UPDATE bookings SET done = ? WHERE id = ?').run(Number(req.body.done), req.params.id);
  if (!changed.changes) return res.status(404).json({ error: 'Заявка не найдена.' });
  res.sendStatus(204);
});

adminRouter.use('/api', (req, res) => res.status(404).json({ error: 'Адрес не найден.' }));
app.use(adminPath, adminRouter);

app.get('/booking', (req, res) => {
  const { content } = loadContent();
  const link = bookingHref(content);
  if (link !== '/booking') return res.redirect(link);
  const title = 'Онлайн-запись пока недоступна';
  return res.type('html').send(renderPage(content, {
    title,
    blocks: [{ id: 'booking-info', type: 'contact', title, visible: true, button: 'На главную', href: '/' }],
  }, { notFound: true }));
});

app.post('/booking', (req, res) => {
  const { content } = loadContent();
  const data = req.body ?? {};
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
  const respond = (ok, message, status = 200) => {
    if (req.accepts(['html', 'json']) === 'json') {
      return res.status(status).json(ok ? { message } : { error: message });
    }
    return res.status(status).type('html').send(bookingResult(content, message, ok));
  };
  if (data.website) return respond(true, content.site.booking.success);
  if (name.length < 2 || name.length > 100 || phone.length > 32 || !/^[+()\d .-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, '')) || data.consent !== 'yes') {
    return respond(false, 'Проверьте имя, номер телефона и согласие на обработку данных.', 400);
  }
  if (!limit(`booking:${req.ip}`, 8, 10 * 60 * 1000)) {
    return respond(false, 'Слишком много заявок. Попробуйте чуть позже.', 429);
  }
  const service = content.services.find((item) => item.visible && item.slug === data.service);
  sql('INSERT INTO bookings (id, name, phone, service, created) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), name, phone, service?.title || '', Date.now());
  return respond(true, content.site.booking.success || 'Заявка отправлена.');
});

app.get('/services/:slug', (req, res, next) => {
  const { content } = loadContent();
  const service = content.services.find((item) => item.visible && item.slug === req.params.slug);
  if (!service) return next();
  res.type('html').send(renderPage(content, service, { service, pathname: req.path }));
});

app.get(['/', '/:slug'], (req, res, next) => {
  const { content } = loadContent();
  const page = content.pages.find((item) => item.visible && item.slug === (req.params.slug || ''));
  if (!page) return next();
  res.type('html').send(renderPage(content, page, { pathname: req.path }));
});

app.use((req, res) => {
  const { content } = loadContent();
  return res.status(404).type('html').send(renderPage(content, {
    title: 'Страница не найдена',
    blocks: [{ type: 'intro', id: 'not-found', visible: true, eyebrow: '404', title: 'Страница не найдена', button: 'На главную', href: '/' }],
  }, { notFound: true }));
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof InputError) return res.status(400).json({ error: error.message });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Файл или данные слишком большие.' });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Неверный формат запроса.' });
  console.error(error);
  return res.status(500).json({ error: 'Произошла ошибка. Повторите попытку.' });
});

app.listen(Number(env.PORT || 3000), env.HOST || '0.0.0.0', () => console.info(`Luméa запущена на порту ${env.PORT || 3000}`));
