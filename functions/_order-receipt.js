import { sha256 } from './_auth.js';

export const validOrderNumber = (value) => typeof value === 'string' && /^NDM-[A-Za-z0-9-]{4,64}$/.test(value);
export const validReceiptToken = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
export const receiptHash = (token) => sha256('nudema-order-v1:' + token);
export const expiryDate = () => new Date(Date.now() + 7 * 86400000).toISOString();

// Allowlist receipt fields so names, contact info, addresses and notes never reach the receipt.
export function orderSummary(row) {
  const order = JSON.parse(row.payload);
  return {
    no: order.no,
    date: order.date,
    status: row.status || order.status,
    subtotal: order.subtotal,
    shipping: order.shipping,
    total: order.total,
  };
}
