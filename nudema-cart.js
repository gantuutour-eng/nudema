(function () {
  'use strict';

  var KEY = 'nudema_cart_v1';

  function read() {
    try {
      var parsed = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed.map(function (item) {
        return {
          productId: Number(item.productId),
          optionLabel: item.optionLabel, basePrice: item.basePrice, unit: item.unit,
          qty: Math.max(1, Math.min(99, Number(item.qty) || 1)),
          optionIndex: Math.max(0, Number(item.optionIndex) || 0),
        };
      }).filter(function (item) { return Number.isFinite(item.productId); });
    } catch (ignore) { return []; }
  }

  function write(items) {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
      window.dispatchEvent(new CustomEvent('nudema:cart-change', { detail: { items: items } }));
      updateBadges();
      return true;
    } catch (ignore) { return false; }
  }

  function fromParams(params) {
    return {
      productId: Number(params.get('add')), qty: Number(params.get('qty') || 1),
      optionIndex: Number(params.get('option') || 0), optionLabel: params.get('label') ?? undefined,
      basePrice: Number(params.get('base')), unit: Number(params.get('unit'))
    };
  }

  function add(productId, qty, optionIndex, quote) {
    const id = Number(productId), amount = Number(qty || 1), index = Number(optionIndex || 0);
    if (!Number.isSafeInteger(id) || !Number.isSafeInteger(amount) || amount < 1 || amount > 99) return false;
    const items = read();
    const p = (window.NudemaStore?.read('products') || []).find(p => Number(p.id) === id);
    const option = p?.options?.filter(o => o?.label)[index];
    const label = quote ? quote.optionLabel : option?.label || '';
    const found = items.find(i => i.productId === id && i.optionLabel === label);
    if (found) {
      if (found.qty + amount > 99) return false;
      found.qty += amount;
    } else {
      // Keep a unique local row key even when option positions have changed.
      let key = index;
      while (items.some(i => i.productId === id && i.optionIndex === key)) key++;
      items.push({ productId:id, qty:amount, optionIndex:key, optionLabel:label,
        basePrice:quote?.basePrice ?? p?.price, unit:quote?.unit ?? (Number(p?.price) + Number(option?.add || 0)) });
    }
    return write(items);
  }

  function update(productId, optionIndex, qty) {
    var id = Number(productId);
    var option = Math.max(0, Number(optionIndex) || 0);
    var items = read();
    var found = items.find(function (item) { return item.productId === id && item.optionIndex === option; });
    if (!found) return false;
    found.qty = Math.max(1, Math.min(99, Number(qty) || 1));
    return write(items);
  }

  function remove(productId, optionIndex) {
    var id = Number(productId);
    var option = Math.max(0, Number(optionIndex) || 0);
    return write(read().filter(function (item) { return !(item.productId === id && item.optionIndex === option); }));
  }

  function clear() { return write([]); }

  function count() {
    return read().reduce(function (sum, item) { return sum + item.qty; }, 0);
  }

  function details(products, lines = read()) {
    var catalog = Array.isArray(products) ? products : [];
    return lines.map(function (item) {
      const product = catalog.find(p => Number(p.id) === item.productId) ||
        {id:item.productId, title:'Бараа олдсонгүй', stock:0};
      const options = (product.options || []).filter(o => o?.label);
      const label = item.optionLabel || '';
      const optionIndex = options.findIndex(o => o.label === label);
      const option = options[optionIndex];
      const stock = Number(product.stock || 0);
      const qty = item.qty;
      const combined = lines.filter(i => i.productId === item.productId).reduce((n,i) => n+i.qty,0);
      const invalid = !Number.isSafeInteger(stock) || !Number.isInteger(qty) || qty < 1 || qty > 99 || combined > stock ||
        ((options.length || label || item.optionLabel === undefined && item.optionIndex) && !option);
      const unit = Number(product.price || 0) + Number(option?.add || 0);
      return {
        invalid: !!invalid, rowKey: item.optionIndex, basePrice: Number(product.price),
        optionLabel: label, previous: item.unit, previousBase: item.basePrice,
        productId: item.productId,
        id: product.id,
        title: product.title,
        img: product.img || (Array.isArray(product.images) ? product.images[0] : '') || '',
        optionIndex: Math.max(0, optionIndex),
        option: label || 'Стандарт',
        qty: qty,
        unit: unit,
        original: (Number(product.original) || Number(product.price) || 0) + (option ? Number(option.add) || 0 : 0),
        stock: stock,
        product: product,
      };
    });
  }

  function updateBadges() {
    var total = count();
    document.querySelectorAll('[data-cart-count]').forEach(function (badge) {
      badge.textContent = total > 99 ? '99+' : String(total);
      badge.hidden = total === 0;
    });
  }

  window.NudemaCart = { fromParams, read: read, write: write, add: add, update: update, remove: remove, clear: clear, count: count, details: details, updateBadges: updateBadges };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', updateBadges);
  else updateBadges();
  window.addEventListener('storage', function (event) { if (event.key === KEY) updateBadges(); });
}());
