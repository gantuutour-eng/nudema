import { reconcileTaxonomy } from './_catalog.js';
import { storeCopy } from './_store-copy.js';
const PUBLIC_STATE_NAMES = ['products', 'settings', 'taxonomy', 'reviews', 'content'];
const ADMIN_STATE_NAMES = [...PUBLIC_STATE_NAMES, 'orders', 'statuses'];

export { PUBLIC_STATE_NAMES, ADMIN_STATE_NAMES };

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

export function error(message, status = 400, details) {
  return json({ ok: false, error: message, ...(details ? { details } : {}) }, status);
}

export function dbFrom(context) {
  const db = context.env && context.env.DB;
  if (!db) throw new Error('D1 binding "DB" is not configured.');
  return db;
}

export async function ensureSchema(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS app_state (
      name TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS orders (
      order_no TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'pending',
      customer_email TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      marketing INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_user_sessions_expiry ON user_sessions(expires_at)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS user_orders (
      order_no TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_no) REFERENCES orders(order_no) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_user_orders_user ON user_orders(user_id)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS order_requests (
      request_hash TEXT PRIMARY KEY,
      order_no TEXT NOT NULL UNIQUE,
      user_id TEXT,
      body_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (order_no) REFERENCES orders(order_no) ON DELETE CASCADE
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS oauth_identities (
      provider TEXT NOT NULL,
      provider_user_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (provider, provider_user_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_oauth_identities_user ON oauth_identities(user_id)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS oauth_states (
      state_hash TEXT PRIMARY KEY,
      code_verifier TEXT NOT NULL,
      return_to TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_oauth_states_expiry ON oauth_states(expires_at)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS admin_login_attempts (
      client_key TEXT PRIMARY KEY,
      failures INTEGER NOT NULL DEFAULT 0,
      blocked_until INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_admin_login_attempts_updated ON admin_login_attempts(updated_at)'),
  ]);
}

export function isLocalRequest(request) {
  const host = new URL(request.url).hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

export async function readState(db, names) {
  const placeholders = names.map(() => '?').join(',');
  const result = await db.prepare(
    `SELECT name, value, updated_at FROM app_state WHERE name IN (${placeholders})`,
  ).bind(...names).all();

  const data = {};
  const updatedAt = {};
  for (const row of result.results || []) {
    try {
      data[row.name] = storeCopy(row.name, JSON.parse(row.value));
      updatedAt[row.name] = row.updated_at;
    } catch {
      // Ignore a damaged row so one bad value does not take down the storefront.
    }
  }
  if (names.includes('taxonomy') && Array.isArray(data.products)) data.taxonomy = reconcileTaxonomy(data.taxonomy, data.products);
  return { data, updatedAt };
}

export async function readOrders(db) {
  const result = await db.prepare(
    `SELECT o.payload, u.user_id FROM orders o LEFT JOIN user_orders u ON u.order_no=o.order_no
     ORDER BY o.created_at DESC, o.order_no DESC`,
  ).all();
  return (result.results || []).flatMap((row) => {
    try { return [{ ...JSON.parse(row.payload), customerId: row.user_id }]; } catch { return []; }
  });
}

// Демо сэтгэгдлүүд — nudema-store.js-ийн DEFAULTS.reviews-тэй ижил.
// D1-д reviews мөр огт байхгүй үед л нэг удаа бичигдэнэ; админ бүх
// сэтгэгдлээ устгавал мөр "[]" болж үлдэх тул дахин сэргэхгүй.
const SEED_REVIEWS = [
  { id: 1, name: 'Отгонцэцэг Б.', color: '#2a54e6', tag: 'Хуурай арьс', rating: 5, text: 'Хэрэглээд 2 долоо хоног болж байна. Арьс минь өдөржин чийгшилтэй, огт татахаа больсон. Дахин авна!', product: 'Гүн чийгшлийн багц', date: '2 хоногийн өмнө', hidden: false, reply: '' },
  { id: 2, name: 'Мөнхзул Г.', color: '#e0730a', tag: 'Мэдрэмтгий', rating: 5, text: 'Мэдрэмтгий арьстай болохоор их болгоомжилдог байсан. Ямар ч улайлт өгсөнгүй, зөөлөн шимэгддэг.', product: 'Тайвшруулах тонер', date: '5 хоногийн өмнө', hidden: false, reply: '' },
  { id: 3, name: 'Сарантуяа Д.', color: '#12934f', tag: 'Гэрэлтүүлэг', rating: 5, text: 'Амин С серумыг өглөө хэрэглэхэд царай тод, гэрэлтэй болсон гэж хамт олон хэлдэг боллоо 😊', product: 'Амин С серум', date: '1 долоо хоногийн өмнө', hidden: false, reply: '' },
  { id: 4, name: 'Батбаяр Т.', color: '#7360f2', tag: 'Эрэгтэй', rating: 4, text: 'Эхлээд эргэлзэж байсан ч одоо өдөр бүр хэрэглэдэг болсон. Тослог биш, хөнгөн мэдрэмж.', product: 'Шөнийн крем', date: '1 долоо хоногийн өмнө', hidden: false, reply: '' },
  { id: 5, name: 'Энхжаргал Б.', color: '#d63384', tag: 'Настай арьс', rating: 5, text: 'Нүдний эргэн тойрны нарийн үрчлээ багассан. 40-өөс дээш насныханд санал болгож байна.', product: 'Ретинол серум', date: '2 долоо хоногийн өмнө', hidden: false, reply: '' },
  { id: 6, name: 'Тэмүүлэн О.', color: '#0a7cff', tag: 'Багц', rating: 5, text: 'Багцаар авахад хямд бас бүрэн арчилгаа болдог. Бэлэг болгож ээждээ авч өгсөн, их таалагдсан.', product: 'Арчилгааны багц', date: '3 долоо хоногийн өмнө', hidden: false, reply: '' },
];

export async function ensureReviewsSeeded(db, data) {
  if (data.reviews !== undefined) return;
  // Цоо шинэ (хоосон) D1 дээр seed хийхгүй — admin-ий анхны bootstrap
  // "empty" төлөвт тулгуурладаг тул түүнийг эвдэхгүй.
  const hasOtherState = Object.keys(data).some((name) => name !== 'reviews' && name !== 'orders');
  if (!hasOtherState) return;
  await writeState(db, 'reviews', SEED_REVIEWS);
  data.reviews = SEED_REVIEWS;
}

export async function writeState(db, name, value) {
  await db.prepare(
    `INSERT INTO app_state (name, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).bind(name, JSON.stringify(storeCopy(name, value))).run();
}

export async function replaceOrders(db, orders) {
  // Updating a status must not DELETE the parent of user_orders (ON DELETE CASCADE).
  const ids = orders.map(order => String(order.no || ''));
  if (ids.some(id => !id) || new Set(ids).size !== ids.length) throw new Error('Order numbers must be present and unique.');
  const statements = [];
  for (const order of orders) {
    statements.push(db.prepare(
      `INSERT INTO orders
       (order_no, status, customer_email, customer_phone, payload, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(order_no) DO UPDATE SET status = excluded.status,
         customer_email = excluded.customer_email, customer_phone = excluded.customer_phone,
         payload = excluded.payload, updated_at = excluded.updated_at`,
    ).bind(
      String(order.no || ''),
      String(order.status || 'pending'),
      String(order.email || ''),
      String(order.phone || ''),
      JSON.stringify(order),
      order.createdAt || (order.date ? `${order.date}T00:00:00.000Z` : new Date().toISOString()),
    ));
  }
  // Keep the existing replacement contract: only genuinely omitted orders are removed.
  // JSON avoids D1's SQL parameter limit for large order lists.
  statements.push(db.prepare('DELETE FROM orders WHERE order_no NOT IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)));
  await db.batch(statements);
}

export function makeOrderNo(localDate) {
  const date = localDate.replaceAll('-', '');
  const suffix = crypto.getRandomValues(new Uint32Array(1))[0].toString().slice(-6).padStart(6, '0');
  return `NDM-${date}-${suffix}`;
}
