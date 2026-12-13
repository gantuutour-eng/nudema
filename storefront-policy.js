// Shared rules for public recommendations, review display and the checkout receipt.
(function (window) {
  'use strict';

  const RECEIPT_KEY = 'nudema.checkout.receipt.v2';
  const RECEIPT_TTL = 7 * 24 * 60 * 60 * 1000;
  const inStock = (p) => Number(p && p.stock) > 0;

  function prioritizeStock(products) {
    return products.filter(inStock).concat(products.filter(p => !inStock(p)));
  }

  function recommend(products) {
    const available = products.filter(inStock);
    return available.length ? available : products.slice();
  }

  function reviewSummary(product) {
    const count = Number(String(product.count ?? '').replace(/[\s,]/g, ''));
    const rating = Number(product.rating);
    const valid = Number.isSafeInteger(count) && count > 0 && Number.isFinite(rating) && rating >= 1 && rating <= 5;
    return valid ? { count, rating } : { count: 0, rating: 0 };
  }

  function reviewsFor(product, reviews, catalog = [product]) {
    const norm = (value) => String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
    const title = norm(product.title);
    // Free-text legacy reviews are safe to show only when the whole title identifies one SKU.
    const uniqueTitle = Boolean(title) && !catalog.some(p => String(p.id) !== String(product.id) && norm(p.title) === title);
    return reviews.filter(r => {
      const rating = Number(r.rating);
      if (r.hidden || !Number.isFinite(rating) || rating < 1 || rating > 5) return false;
      const reviewProductId = String(r.productId ?? '').trim();
      if (reviewProductId) return reviewProductId === String(product.id);
      return uniqueTitle && norm(r.product) === title;
    });
  }

  function safeReceipt(receipt, now) {
    if (!receipt || !/^NDM-[A-Za-z0-9-]{4,64}$/.test(receipt.no || '')) return null;
    if (!Number.isFinite(receipt.savedAt) || receipt.savedAt > now || now - receipt.savedAt >= RECEIPT_TTL) return null;
    const amounts = [receipt.subtotal, receipt.shipping, receipt.total];
    if (!amounts.every(value => Number.isSafeInteger(value) && value >= 0) || amounts[0] + amounts[1] !== amounts[2]) return null;
    const guestToken = receipt.member === true ? '' : String(receipt.guestToken || '');
    if (guestToken && !/^[0-9a-f]{64}$/.test(guestToken)) return null;
    return { no: receipt.no, subtotal: amounts[0], shipping: amounts[1], total: amounts[2], savedAt: receipt.savedAt, member: receipt.member === true, guestToken };
  }

  function receipts() {
    try {
      const raw = JSON.parse(window.sessionStorage.getItem(RECEIPT_KEY));
      const list = (Array.isArray(raw) ? raw : [raw]).map(r => safeReceipt(r, Date.now())).filter(Boolean);
      if (!list.length) window.sessionStorage.removeItem(RECEIPT_KEY);
      else window.sessionStorage.setItem(RECEIPT_KEY, JSON.stringify(list));
      return list;
    } catch { return []; }
  }

  function saveReceipt(receipt) {
    const now = Date.now();
    const safe = safeReceipt(receipt && { ...receipt, savedAt: now }, now);
    if (safe) {
      try {
        const list = [safe, ...receipts().filter(r => r.no !== safe.no)];
        window.sessionStorage.setItem(RECEIPT_KEY, JSON.stringify(list));
      } catch { return null; }
    }
    return safe;
  }

  function readReceipt(no) {
    return receipts().find(r => !no || r.no === no) || null;
  }

  function clearReceipt() {
    try {
      window.sessionStorage.removeItem(RECEIPT_KEY);
      window.sessionStorage.removeItem('nudema.checkout.receipt.v1');
    } catch (cause) {}
  }

  function orderRequestKey() {
    try {
      const bytes = window.crypto.getRandomValues(new Uint8Array(32));
      return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    } catch (cause) {
      return '';
    }
  }

  window.NudemaStorefront = { inStock, prioritizeStock, recommend, reviewSummary, reviewsFor, saveReceipt, readReceipt, receipts, clearReceipt, orderRequestKey };
})(window);
