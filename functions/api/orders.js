import { dbFrom, ensureSchema, json, error, makeOrderNo } from '../_lib.js';
import { randomHex, sessionUser, sha256 } from '../_auth.js';
import { validReceiptToken, receiptHash, expiryDate, orderSummary, orderDate } from '../_order-receipt.js';
import { readCatalog, createStockOrder } from '../_inventory.js';

function cleanText(value, max = 300) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

export async function onRequestPost(context) {
  let retry;
  try {
    const body = await context.request.json();
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length || items.length > 30) return error('At least one valid item is required.');

    const db = dbFrom(context);
    await ensureSchema(db);
    const account = await sessionUser(db, context.request);
    const clientToken = body.requestKey;
    if (clientToken != null && !validReceiptToken(clientToken)) return error('Захиалгын хүсэлтийн код буруу байна.');
    const token = clientToken || randomHex();
    const request = {
      requestHash: await receiptHash(token),
      userId: account?.id || null,
      bodyHash: await sha256(JSON.stringify([items, body.customer || {}, body.shipping, body.method])),
      expiresAt: expiryDate(),
    };
    const result = (summary, status, replayed = false) => json({
      ok: true, order: summary, member: Boolean(account), replayed,
      ...(account ? {} : { receiptToken: token }),
    }, status);
    retry = async () => {
      const row = await db.prepare(`SELECT r.user_id,r.body_hash,r.expires_at,o.status,o.payload
        FROM order_requests r JOIN orders o ON o.order_no=r.order_no WHERE r.request_hash=?`)
        .bind(request.requestHash).first();
      if (!row) return null;
      if (row.user_id !== request.userId || row.body_hash !== request.bodyHash || row.expires_at <= new Date().toISOString()) {
        return error('Энэ хүсэлтийг дахин ашиглах боломжгүй байна. Сагсаа шалгана уу.', 409);
      }
      return result({ ...orderSummary(row), inventoryDeducted: true }, 200, true);
    };
    const previous = await retry();
    if (previous) return previous;

    const settingsRow = await db.prepare("SELECT value FROM app_state WHERE name='settings'").first();
    const settingsRaw = settingsRow?.value ?? null;
    const snapshot = await readCatalog(db);
    const products = snapshot.products;
    const settings = JSON.parse(settingsRaw) || {};
    if (!products.length) return error('The product catalog has not been initialized.', 503);

    const normalizedItems = [];
    const quantities = new Map();
    let subtotal = 0;
    for (const requested of items) {
      if (!requested || typeof requested !== 'object') return error('Барааны мэдээлэл буруу байна.');
      const id = Number(requested.id);
      if (!Number.isSafeInteger(id) || id < 1) return error('Барааны дугаар буруу байна.');
      const product = products.find((item) => Number(item.id) === id);
      const qty = Number(requested.qty ?? 1);
      if (!Number.isSafeInteger(qty) || qty < 1 || qty > 99) return error('Барааны тоо ширхэг буруу байна.');
      if (!product || product.draft) return error('Бараа худалдаанд байхгүй байна.', 409);
      const combinedQty = (quantities.get(Number(product.id)) || 0) + qty;
      if (!Number.isSafeInteger(product.stock) || product.stock < combinedQty) return (await retry()) || error(`Үлдэгдэл хүрэлцэхгүй байна: ${product.title}`);
      quantities.set(Number(product.id), combinedQty);
      const options = Array.isArray(product.options) ? product.options.filter((option) => option && option.label) : [];
      let optionIndex = Number(requested.optionIndex ?? 0);
      if (options.length && requested.optionLabel) {
        optionIndex = options.findIndex(o => o.label === requested.optionLabel);
        if (optionIndex < 0 || options.filter(o => o.label === requested.optionLabel).length !== 1)
          return error('Сонголт өөрчлөгдсөн. Дахин сонгоно уу.', 409);
      }
      if (!Number.isSafeInteger(optionIndex) || optionIndex < 0 || optionIndex > Math.max(0, options.length - 1)) {
        return error('Барааны сонголт өөрчлөгдсөн. Сагсаа шинэчилнэ үү.');
      }
      const option = options[optionIndex] || null;
      const basePrice = Number(product.price);
      const add = option ? Number(option.add ?? 0) : 0;
      const unit = basePrice + add;
      if (!Number.isSafeInteger(basePrice) || !Number.isSafeInteger(add) || !Number.isSafeInteger(unit) || unit < 0) {
        return error('Барааны үнийн мэдээллийг дахин шалгана уу.', 409);
      }
      subtotal += unit * qty;
      if (!Number.isSafeInteger(subtotal)) return error('Захиалгын дүнг тооцох боломжгүй байна.');
      if (requested.unit !== unit || requested.optionLabel !== (option?.label || '') ||
          requested.basePrice !== basePrice) {
        return error('Үнэ эсвэл сонголт өөрчлөгдсөн. Шинэ үнэ ' + unit + '₮. Дахин шалгана уу.', 409);
      }
      product.inventoryKey ||= crypto.randomUUID();
      normalizedItems.push({ pid: id, inventoryKey: product.inventoryKey, qty, optionIndex,
        optionLabel: option?.label || '', unit, title: product.title, category: product.category });
    }

    const customer = body.customer || {};
    const name = cleanText(customer.name, 120);
    const phone = cleanText(customer.phone, 40);
    const email = account ? account.email : cleanText(customer.email, 160);
    const address = cleanText(customer.address, 500);
    let location = null;
    if (customer.location) {
      const lat = Number(customer.location.lat), lng = Number(customer.location.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 41.5 || lat > 52.2 || lng < 87.7 || lng > 119.9) return error('Choose a valid delivery location in Mongolia.');
      location = { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, label: cleanText(customer.location.label, 350) };
    }
    if (!/^(?:\+?976[ -]?)?\d{4}[ -]?\d{4}$/.test(String(customer.phone ?? '').trim()))
      return error('Утасны дугаараа 8 оронтой оруулна уу.');
    if (!name || !address) return error('Name and delivery address are required.');

    const shippingFee = Math.max(0, Number(String(settings.shippingFee || '').replace(/[^\d]/g, '')) || 0);
    const freeThreshold = Math.max(0, Number(String(settings.freeThreshold || '').replace(/[^\d]/g, '')) || 0);
    const shipping = shippingFee > 0 && !(freeThreshold > 0 && subtotal >= freeThreshold) ? shippingFee : 0;
    if (!Number.isSafeInteger(shipping) || !Number.isSafeInteger(subtotal + shipping)) return error('Захиалгын дүнг тооцох боломжгүй байна.');
    if (body.shipping !== shipping) return error('Хүргэлтийн төлбөр өөрчлөгдсөн: ' + shipping + '₮. Дахин шалгана уу.', 409);
    const now = new Date();
    const date = orderDate({createdAt:now.toISOString()});
    const order = {
      no: makeOrderNo(date),
      customer: name,
      email,
      phone,
      address,
      location,
      note: cleanText(customer.note, 500),
      date,
      createdAt: now.toISOString(),
      hour: Number(new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Ulaanbaatar', hour:'2-digit',hourCycle:'h23'}).format(now)),
      minute: now.getUTCMinutes(),
      method: 'Данс шилжүүлэг',
      items: normalizedItems,
      subtotal,
      shipping,
      total: subtotal + shipping,
      status: 'pending',
      inventoryDeducted: true,
    };

    await createStockOrder(db, snapshot, order, request, settingsRaw);
    return result({ ...orderSummary({ payload: JSON.stringify(order), status: order.status }), inventoryDeducted: true }, 201);
  } catch (cause) {
    // D1 batch rolls back on a duplicate key; if the earlier submit committed use that receipt.
    try {
      const previous = retry && await retry();
      if (previous) return previous;
    } catch (ignored) {}
    if (cause instanceof SyntaxError) return error('Захиалгын мэдээлэл буруу байна.');
    if (cause && cause.status) return error(cause.message, cause.status);
    if (cause && cause.message && cause.message.includes('UNIQUE')) return error('Захиалгаа дахин шалгана уу.', 409);
    return error('Захиалга үүсгэж чадсангүй.', 500);
  }
}
