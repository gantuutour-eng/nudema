import { publicUser, sessionUser } from '../../_auth.js';
import { dbFrom, ensureSchema, error, json } from '../../_lib.js';
import { orderSummary, validOrderNumber } from '../../_order-receipt.js';

export async function onRequestGet(context) {
  try {
    const db = dbFrom(context);
    await ensureSchema(db);
    const user = await sessionUser(db, context.request);
    if (!user) return error('Нэвтрэх шаардлагатай.', 401);
    const params = new URL(context.request.url).searchParams;
    const offset = Number(params.get('offset'));
    if (!Number.isSafeInteger(offset) || offset < 0) return error('Invalid offset');
    const orderNo = params.get('order');
    const query = `FROM orders o JOIN user_orders uo ON uo.order_no=o.order_no WHERE uo.user_id=?`;
    const result = await db.prepare(`SELECT o.status,o.payload ${query} ORDER BY o.created_at DESC,o.order_no DESC LIMIT 11 OFFSET ?`)
      .bind(user.id, offset).all();
    const orders = (result.results || []).slice(0,10).flatMap(row => {
      try { return [orderSummary(row, true)]; } catch (cause) { return []; }
    });
    const totals = await db.prepare(`SELECT COUNT(*) AS count,COALESCE(SUM(CASE
      WHEN o.status IN ('paid','shipping','done') AND json_valid(o.payload)
      THEN MAX(0,CAST(json_extract(o.payload,'$.total') AS REAL)) ELSE 0 END),0) AS spent ${query}`)
      .bind(user.id).first();
    let selectedOrder = null;
    if (validOrderNumber(orderNo)) {
      const row = await db.prepare(`SELECT o.status,o.payload ${query} AND o.order_no=?`)
        .bind(user.id, orderNo).first();
      if (row) selectedOrder = orderSummary(row, true);
    }
    const spent = Number(totals.spent) || 0;
    return json({
      ok: true,
      user: publicUser(user),
      stats: { orders: Number(totals.count) || 0, spent, points: Math.floor(spent * 0.02) },
      orders, selectedOrder, nextOffset: result.results.length > 10 ? offset + 10 : null,
    });
  } catch (cause) {
    return error('Бүртгэлийн мэдээллийг ачаалж чадсангүй.', 500);
  }
}
