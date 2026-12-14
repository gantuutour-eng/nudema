import { storeCopy } from './_store-copy.js';
import { validateProducts, publishable } from './_catalog.js';

export function inventoryError(message, status = 409) {
  const cause = new Error(message); cause.status = status; return cause;
}

export async function readCatalog(db) {
  const row = await db.prepare("SELECT value FROM app_state WHERE name='products'").first();
  return { raw: row ? row.value : null, products: row ? storeCopy('products', JSON.parse(row.value)) : [] };
}

const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const conflict = () => inventoryError('Бараа өөрчлөгдсөн. Өөрчлөлтөө шалгаад хуудсаа шинэчилнэ үү.');

// Merge only fields changed since the editor opened. The conditional write below
// also protects against a sale or edit between this read and the batch.
export async function saveProducts(db, incoming, base, taxonomy) {
  const snapshot = await readCatalog(db);
  if (snapshot.raw !== null && !Array.isArray(base)) throw conflict();
  // Compare legacy admin submissions against the same projection used for reads.
  incoming = storeCopy('products', incoming);
  base = storeCopy('products', base);
  const byId = rows => new Map(rows.map(p => [String(p.id),p]));
  const original = byId(base || []), live = byId(snapshot.products), submitted = byId(incoming);
  const products = incoming.flatMap(p => {
    const id = String(p.id), old = original.get(id), current = live.get(id);
    // Category-only saves must preserve unrelated product fields.
    if (!taxonomy && p.draft && p.showOnHome && (!old?.draft || !old.showOnHome)) {
      p = { ...p, showOnHome: false };
    }
    if (!old) {
      if (current) throw conflict();
      if (!p.draft && !publishable(p)) throw inventoryError('Гол зураг болон тайлбар оруулна уу.',400);
      return [{ ...p, inventoryKey: crypto.randomUUID() }];
    }
    if (!current) {
      if (!same(old,p)) throw conflict();
      return [];
    }
    if (old.inventoryKey && old.inventoryKey !== current.inventoryKey) throw conflict();
    const merged = {...current};
    for (const key of new Set([...Object.keys(old), ...Object.keys(p)])) {
      if (['id','inventoryKey','__proto__'].includes(key) || (taxonomy && key === 'stock') || same(p[key],old[key])) continue;
      if (!same(current[key],old[key]) && (key === 'stock' || !same(current[key],p[key]))) throw conflict();
      if (Object.hasOwn(p,key)) merged[key] = p[key];
      else delete merged[key];
    }
    if (!merged.draft && !publishable(merged) && (current.draft || publishable(current) || (!current.showOnHome && merged.showOnHome)))
      throw inventoryError('Гол зураг болон тайлбар оруулна уу.',400);
    return [merged];
  });
  for (const [id,current] of live) {
    if (submitted.has(id)) continue;
    if (!original.has(id)) products.push(current);
    else if (!same(original.get(id),current)) throw conflict();
  }
  const remaining = new Set(products.map(p => p.id));
  for (const product of products) {
    if (Array.isArray(product.pairIds)) product.pairIds = product.pairIds.filter(id => remaining.has(id));
  }
  const issue = validateProducts(products);
  if (issue) throw inventoryError(issue,400);
  if (taxonomy && products.some(p => !taxonomy.categories.includes(p.category))) throw conflict();
  const value = JSON.stringify(products);
  const write = snapshot.raw === null
    ? db.prepare("INSERT OR IGNORE INTO app_state (name,value) VALUES ('products',?)").bind(value)
    : db.prepare("UPDATE app_state SET value=?,updated_at=datetime('now') WHERE name='products' AND value=?").bind(value, snapshot.raw);
  const statements = [write];
  if (taxonomy) statements.push(db.prepare(`INSERT INTO app_state (name,value,updated_at)
    SELECT 'taxonomy',?,datetime('now') WHERE changes()>0
    ON CONFLICT(name) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`).bind(JSON.stringify(taxonomy)));
  const result = await db.batch(statements);
  if (!result[0].meta.changes) throw inventoryError('Үлдэгдэл өөрчлөгдсөн. Хуудсыг шинэчлээд дахин хадгална уу.');
  return products;
}

export function adjustStock(products, items, direction) {
  const totals = new Map();
  for (const item of items) totals.set(String(item.pid), (totals.get(String(item.pid)) || 0) + Number(item.qty));
  const next = products.map(p => {
    const qty = totals.get(String(p.id)) || 0;
    const stock = Number(p.stock) + direction * qty;
    if (stock < 0) throw inventoryError('Барааны үлдэгдэл хүрэлцэхгүй байна.');
    totals.delete(String(p.id));
    return qty ? { ...p, stock } : p;
  });
  // A deleted product cannot be sold again; cancellation still works for it.
  if (direction < 0 && totals.size) throw inventoryError('Захиалгын бараа олдсонгүй.');
  return next;
}

export async function createStockOrder(db, snapshot, order, request = null, settingsRaw = null) {
  const products = adjustStock(snapshot.products, order.items, -1);
  const statements = [
    db.prepare("UPDATE app_state SET value=?,updated_at=datetime('now') WHERE name='products' AND value=? AND (SELECT value FROM app_state WHERE name='settings') IS ?")
      .bind(JSON.stringify(products), snapshot.raw, settingsRaw),
    db.prepare(`INSERT INTO orders (order_no,status,customer_email,customer_phone,payload,created_at,updated_at)
      SELECT ?,?,?,?,?,?,datetime('now') WHERE changes()>0`)
      .bind(order.no, order.status, order.email, order.phone, JSON.stringify(order), order.createdAt),
  ];
  // Same transaction as stock and order; a conflict must not leave an unlinked order.
  if (request?.userId) statements.push(db.prepare(`INSERT INTO user_orders (order_no,user_id)
    SELECT ?,? WHERE changes()>0`).bind(order.no, request.userId));
  if (request) statements.push(db.prepare(`INSERT INTO order_requests (request_hash,order_no,user_id,body_hash,expires_at)
    SELECT ?,?,?,?,? WHERE changes()>0`).bind(request.requestHash, order.no, request.userId, request.bodyHash, request.expiresAt));
  const result = await db.batch(statements);
  if (!result[1].meta.changes) throw inventoryError('Үлдэгдэл эсвэл үнэ өөрчлөгдсөн. Сагсаа шинэчлээд дахин оролдоно уу.');
}

const cancelled = status => status === 'cancel' || status === 'cancelled';
export async function updateOrder(db, no, status, returns) {
  if (!['pending','paid','shipping','done','cancel','cancelled'].includes(status)) throw inventoryError('Захиалгын төлөв буруу байна.', 400);
  const row = await db.prepare('SELECT payload FROM orders WHERE order_no=?').bind(no).first();
  if (!row) throw inventoryError('Захиалга олдсонгүй.', 404);
  const order = JSON.parse(row.payload);
  const next = { ...order, status: cancelled(status) ? 'cancel' : status };
  const shipped = order.shipped || ['shipping','done'].includes(order.status);
  next.shipped = !!shipped || ['shipping','done'].includes(next.status);
  const tracked = typeof order.inventoryDeducted === 'boolean';
  const confirming = returns !== undefined;
  if (confirming && (!tracked || !shipped || !cancelled(order.status) || !cancelled(next.status) ||
      !Array.isArray(returns) || returns.length !== order.items.length)) throw inventoryError('Буцаалтын мэдээлэл буруу байна.');
  if (next.status === order.status && (!confirming || order.returned)) return { order };
  if (cancelled(order.status) && !cancelled(next.status) && (shipped || order.inventoryReview))
    throw inventoryError('Буцаалттай захиалгыг сэргээх боломжгүй.');
  const stockChange = tracked && (confirming || (order.inventoryDeducted === cancelled(next.status) && !shipped));
  let products;
  let result;
  if (stockChange) {
    const snapshot = await readCatalog(db);
    const matched = [];
    for (const [i, item] of (order.items || []).entries()) {
      const qty = confirming ? returns[i] : item.qty;
      if (!Number.isSafeInteger(qty) || qty < 0 || qty > item.qty) throw inventoryError('Буцаах тоог шалгана уу.');
      if (!qty) continue;
      if (!item.inventoryKey || !snapshot.products.some(p => p.id === item.pid && p.inventoryKey === item.inventoryKey)) {
        if (!cancelled(next.status)) throw inventoryError('Барааны холбоосыг шалгана уу.');
        next.inventoryReview = true;
        continue;
      }
      matched.push({ ...item, qty });
    }
    if (confirming) next.returned = returns;
    products = adjustStock(snapshot.products, matched, cancelled(next.status) ? 1 : -1);
    next.inventoryDeducted = !cancelled(next.status);
    result = await db.batch([
      db.prepare(`UPDATE app_state SET value=?,updated_at=datetime('now') WHERE name='products' AND value=?
        AND EXISTS (SELECT 1 FROM orders WHERE order_no=? AND payload=?)`)
        .bind(JSON.stringify(products), snapshot.raw, no, row.payload),
      db.prepare(`UPDATE orders SET status=?,payload=?,updated_at=datetime('now')
        WHERE order_no=? AND payload=? AND changes()>0`).bind(next.status, JSON.stringify(next), no, row.payload),
    ]);
    if (!result[1].meta.changes) throw inventoryError('Захиалга эсвэл үлдэгдэл өөрчлөгдсөн. Дахин шинэчилнэ үү.');
  } else {
    result = await db.prepare("UPDATE orders SET status=?,payload=?,updated_at=datetime('now') WHERE order_no=? AND payload=?")
      .bind(next.status, JSON.stringify(next), no, row.payload).run();
    if (!result.meta.changes) throw inventoryError('Захиалга өөрчлөгдсөн. Дахин шинэчилнэ үү.');
  }
  return { order: next, ...(products ? { products } : {}) };
}
