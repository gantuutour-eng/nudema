import { sha256 } from './_auth.js';

export const validOrderNumber = (value) => typeof value === 'string' && /^NDM-[A-Za-z0-9-]{4,64}$/.test(value);
export const validReceiptToken = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
export const receiptHash = (token) => sha256('nudema-order-v1:' + token);
export const expiryDate = () => new Date(Date.now() + 7 * 86400000).toISOString();

export function orderDate(order) {
  const stamp = order.createdAt;
  if (!/T.+(?:Z|[+-]\d\d:\d\d)$/i.test(stamp) || !Number.isFinite(Date.parse(stamp))) return order.date;
  return new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Ulaanbaatar'}).format(new Date(stamp));
}

// Only verified receipt and account views include the original purchase lines.
export function orderSummary(row, includeItems = false) {
  const order = JSON.parse(row.payload);
  return {
    no: order.no,
    date: orderDate(order),
    ...(includeItems ? {items: (order.items || []).map(({title, optionLabel, qty, unit}) =>
      ({title, optionLabel, qty, unit}))} : {}),
    status: row.status || order.status,
    subtotal: order.subtotal,
    shipping: order.shipping,
    total: order.total,
  };
}
