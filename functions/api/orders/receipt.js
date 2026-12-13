import { dbFrom, ensureSchema, error, json } from '../../_lib.js';
import { orderSummary, receiptHash, validReceiptToken } from '../../_order-receipt.js';

export async function onRequestPost(context) {
  const notFound = () => error('Захиалгын мэдээлэл олдсонгүй эсвэл үзэх хугацаа дууссан байна.', 404);
  try {
    const { token } = (await context.request.json()) || {};
    if (!validReceiptToken(token)) return notFound();
    const db = dbFrom(context);
    await ensureSchema(db);
    const row = await db.prepare(`SELECT o.status,o.payload FROM order_requests r
      JOIN orders o ON o.order_no=r.order_no
      WHERE r.request_hash=? AND r.user_id IS NULL AND r.expires_at>?`)
      .bind(await receiptHash(token), new Date().toISOString()).first();
    return row ? json({ ok: true, order: orderSummary(row) }) : notFound();
  } catch (cause) {
    if (cause instanceof SyntaxError) return notFound();
    return error('Захиалгын мэдээллийг ачаалж чадсангүй.', 500);
  }
}
