-- Read only. A missing identity cannot be inferred from a numeric product ID.
WITH catalog AS (
  SELECT json_extract(product.value, '$.id') AS pid,
         json_extract(product.value, '$.inventoryKey') AS identity_key
  FROM app_state, json_each(app_state.value) AS product
  WHERE app_state.name = 'products'
), lines AS (
  SELECT o.order_no, o.status, i.key AS line_no,
         json_extract(i.value, '$.pid') AS pid,
         json_extract(i.value, '$.inventoryKey') AS identity_key
  FROM orders o, json_each(CASE WHEN json_valid(o.payload) THEN o.payload ELSE '{}' END, '$.items') AS i
)
SELECT lines.order_no, lines.status, lines.line_no, lines.pid,
       CASE WHEN catalog.pid IS NULL THEN 'missing product'
            WHEN lines.identity_key IS NULL THEN 'no historical identity'
            ELSE 'identity mismatch' END AS reason
FROM lines LEFT JOIN catalog ON lines.pid = catalog.pid
WHERE lines.identity_key IS NULL OR lines.identity_key IS NOT catalog.identity_key;
