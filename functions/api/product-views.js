import { dbFrom, error, json } from '../_lib.js';

// Only daily product totals are stored, never a customer or device identifier.
async function ranking(context, id) {
  try {
    const db = dbFrom(context);
    const statements = [db.prepare(`CREATE TABLE IF NOT EXISTS product_views (
      day TEXT NOT NULL, product_id INTEGER NOT NULL, views INTEGER NOT NULL,
      PRIMARY KEY(day, product_id))`)];
    if (id) {
      statements.push(db.prepare(`INSERT INTO product_views(day,product_id,views)
        SELECT date('now'), ?, 1 WHERE EXISTS (
          SELECT 1 FROM app_state s, json_each(s.value) p
          WHERE s.name='products' AND p.value ->> '$.id' = ?
            AND coalesce(p.value ->> '$.draft',0)=0)
        ON CONFLICT(day, product_id) DO UPDATE SET views=views+1`).bind(id,id));
      statements.push(db.prepare("DELETE FROM product_views WHERE day < date('now','-29 days')"));
    }
    // Paid units determine rank, with views breaking ties and surfacing new products.
    await db.batch(statements);
    const result = await db.prepare(`WITH activity AS (
      SELECT i.value ->> '$.pid' AS pid, sum(i.value ->> '$.qty') AS units, 0 AS hits
      FROM orders o, json_each(CASE WHEN json_valid(o.payload) THEN o.payload ELSE '{}' END,'$.items') i
      WHERE o.status IN ('paid','shipping','done') AND o.created_at >= date('now','-29 days')
      GROUP BY pid
      UNION ALL
      SELECT product_id, 0, sum(views) FROM product_views
      WHERE day >= date('now','-29 days') GROUP BY product_id
    ), published AS (
      SELECT p.value ->> '$.id' AS id FROM app_state s, json_each(s.value) p
      WHERE s.name='products' AND coalesce(p.value ->> '$.draft',0)=0 AND p.value ->> '$.stock' > 0
    )
    SELECT id FROM published JOIN activity ON pid=id GROUP BY id
    ORDER BY sum(units) DESC,sum(hits) DESC,id DESC LIMIT 50`).all();
    return json({ ids: result.results.map(row => row.id) });
  } catch {
    return error('Ranking temporarily unavailable', 503);
  }
}

export function onRequestGet(context) {
  return ranking(context);
}

export async function onRequestPost(context) {
  const {request} = context;
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type') !== 'application/json') return error('Invalid request',403);
  const body = await request.json().catch(() => null);
  if (!Number.isSafeInteger(body?.id) || body.id <= 0) return error('Invalid product');
  return ranking(context, body.id);
}
