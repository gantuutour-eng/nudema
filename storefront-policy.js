// Shared rules for public recommendations, review display and the checkout receipt.
(function (window) {
  'use strict';

  const RECEIPT_KEY = 'nudema.checkout.receipt.v2';
  const RECEIPT_TTL = 7 * 24 * 60 * 60 * 1000;
  const inStock = (p) => Number(p && p.stock) > 0;
  const complements = {
    cleanser: ['toner','serum','cream','sun'], toner: ['serum','cream'],
    serum: ['cream','sun'], cream: ['serum','sun','toner'], sun: ['cleanser','cream'],
    mask: ['toner','cream','serum'], shampoo: ['treatment'], treatment: ['shampoo'],
    bodyWash: ['lotion'], lotion: ['bodyWash']
  };

  function routineStep(p) {
    const title = p.title || '';
    if (/шампун|shampoo/i.test(title)) return 'shampoo';
    if (/үс, хуйх|үс арчил|үсний|хуйх/i.test(p.category + ' ' + title))
      return /зайлдаг|ангижруулагч|маск|treatment|conditioner/i.test(title) ? 'treatment' : '';
    if (/бие арчил/i.test(p.category)) return /лосьон|тос/i.test(title) ? 'lotion' : /угаагч|шүршүүр/i.test(title) ? 'bodyWash' : '';
    if (/нарны хамгаал|spf/i.test(title)) return 'sun';
    if (/цэвэрл|нүүр угаагч|cleanser/i.test(title)) return 'cleanser';
    if (/тонер|toner/i.test(title)) return 'toner';
    if (/маск|mask/i.test(title)) return 'mask';
    if (/крем|тос|cream/i.test(title)) return 'cream';
    if (/серум|ампул|эссенс|serum|ampoule/i.test(title)) return 'serum';
    return '';
  }

  function discover(products, current, {recent=[], cart=[], previous=[], popular=[], random=Math.random} = {}) {
    const available = new Map(products.filter(p => !p.draft && inStock(p)).map(p => [Number(p.id), p]));
    available.delete(Number(current.id));
    cart.forEach(id => available.delete(Number(id)));
    // Every shelf consumes its choices so no product is shown twice.
    function take(ids, limit) {
      const result = [];
      for (const id of ids) {
        if (result.length >= limit) break;
        if (!available.has(Number(id))) continue;
        result.push(available.get(Number(id)));
        available.delete(Number(id));
      }
      return result;
    }
    const history = take(recent, 10);
    recent.forEach(id => available.delete(Number(id)));
    const paired = take(current.pairIds || [], 4);
    const interest = new Set([current, ...history].map(p => p.category));
    const shown = new Set(previous.map(Number));
    const pool = Array.from(available.values(), p => ({
      id: p.id, step: routineStep(p),
      score: (shown.has(Number(p.id)) ? -8 : 0) + (p.category === current.category ? 2 : 0)
        + (interest.has(p.category) ? 1 : 0) + random()
    })).sort((a,b) => b.score - a.score);
    const steps = complements[routineStep(current)] || [];
    const matches = pool.filter(p => steps.includes(p.step));
    const used = new Set(paired.map(routineStep));
    // Offer different steps first, then alternatives within a step.
    for (const match of matches) {
      if (paired.length === 4 || used.has(match.step)) continue;
      paired.push(...take([match.id], 1));
      used.add(match.step);
    }
    paired.push(...take(matches.map(p => p.id), 4 - paired.length));
    const trending = take(popular, Math.min(6, Math.floor(available.size / 2)));
    const personal = take(pool.map(p => p.id), 10);
    return { paired, personal, trending, recent: history };
  }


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

  window.NudemaStorefront = { discover, inStock, prioritizeStock, recommend, reviewSummary, reviewsFor, saveReceipt, readReceipt, receipts, clearReceipt, orderRequestKey };
})(window);
