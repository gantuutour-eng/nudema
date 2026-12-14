import { dbFrom, ensureSchema, error, json } from '../../_lib.js';
import { orderSummary, receiptHash, validReceiptToken } from '../../_order-receipt.js';

import { sessionUser } from '../../_auth.js';

export async function onRequestPost(context) {
  const notFound = () => error('Захиалгын мэдээлэл олдсонгүй эсвэл үзэх хугацаа дууссан байна.', 404);
  try {
    const { token, recover } = (await context.request.json()) || {};
    if (!validReceiptToken(token)) return notFound();
    const db = dbFrom(context);
    await ensureSchema(db);
    const account = recover ? await sessionUser(db, context.request) : null;
    const row = await db.prepare(`SELECT o.status,o.payload FROM order_requests r
      JOIN orders o ON o.order_no=r.order_no
      WHERE r.request_hash=? AND r.user_id IS ? AND r.expires_at>?`)
      .bind(await receiptHash(token), account?.id || null, new Date().toISOString()).first();
    return row ? json({ ok: true, member: !!account, order: orderSummary(row, !recover) }) : notFound();
  } catch (cause) {
    if (cause instanceof SyntaxError) return notFound();
    return error('Захиалгын мэдээллийг ачаалж чадсангүй.', 500);
  }
}
