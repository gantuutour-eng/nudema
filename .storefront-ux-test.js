const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
function harness() {
  let now = 500000000;
  let memory = new Map();
  const window = {
    crypto,
    sessionStorage: {
      getItem: key => memory.get(key),
      setItem: (key, value) => memory.set(key, value),
      removeItem: key => memory.delete(key),
    },
    location: { search: '', hash: '', pathname: '/checkout' },
    history: { replaceState(_a, _b, path) { window.location.hash = new URL(path, 'https://test.example').hash; } },
    scrollTo() {},
  };
  const ctx = vm.createContext({
    window, URLSearchParams, Date: { now: () => now }, setTimeout, clearTimeout,
    fetch: async () => ({ ok: true, json: async () => ({ order: { no: 'NDM-TEST-84A6', status: 'pending' } }) }),
    NudemaStore: {
      money: n => String(n), read: key => key === 'settings' ? { bankAccounts: [{ bank: 'test bank', number: 'test' }] } : [],
      subscribe: () => () => {}, delivery: () => ({ shipping: 0, total: 0 }),
      createOrder: () => Promise.resolve({ no: 'NDM-TEST-84A6', subtotal: 15000, shipping: 5000, total: 20000, receiptToken: '1'.repeat(64) }),
    },
    NudemaCart: { details: () => [], clear() {} },
  });
  vm.runInContext(readFileSync('storefront-policy.js', 'utf8'), ctx);
  const checkoutHtml = readFileSync('Nudema Checkout.dc.html', 'utf8');
  const impl = checkoutHtml.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];
  vm.runInContext('class DCLogic { setState(patch) { Object.assign(this.state, patch); } }\n' + impl, ctx);
  return { window, memory, policy: window.NudemaStorefront, age: millis => { now += millis; },
    newCheckout: () => vm.runInContext('new Component()', ctx) };
}
test('out-of-stock recommendations are excluded when a relevant item is available', () => {
  const { policy } = harness(), p = [{ id: 1, stock: 0 }, { id: 2, stock: '4' }, { id: 3, stock: 2 }];
  assert.deepEqual(policy.recommend(p).map(p => p.id), [2, 3]);
  assert.deepEqual(Array.from(policy.prioritizeStock(p), p => p.id), [2, 3, 1]);
  assert.equal(policy.recommend(p.slice(0, 1)).length, 1);
  assert.deepEqual(p.map(p => p.id), [1, 2, 3]);
});
test('retains genuine counts, hides default 5.0 when no rating, rejects mismatched review IDs', () => {
  const { policy } = harness();
  const p = { id: 3, title: 'Тест серум', rating: '5.0', count: 0 };
  assert.equal(policy.reviewSummary(p).rating, 0);
  assert.equal(policy.reviewSummary({ ...p, rating: '4.8', count: '12,450' }).count, 12450);
  const reviews = [{ product: p.title, productId: 6, rating: 4 }, { product: 'Хуучин серум', rating: 5 },
    { product: p.title, productId: 3, rating: 4 }, { product: p.title, rating: 0 }, { product: p.title, rating: 4, hidden: true }];
  assert.equal(policy.reviewsFor(p, reviews).length, 1);
});
test('shared words and duplicate titles cannot leak reviews across SKUs', () => {
  const { policy } = harness();
  const first = { id: 11, title: 'Витамин С серум 50 мл', rating: '4.8', count: 40 };
  const second = { id: 12, title: 'Витамин С серум 100 мл', rating: '4.7', count: 20 };
  const legacy = { product: '  ВИТАМИН С   серум 100 МЛ ', rating: 5 };
  const anchored = { product: first.title, productId: second.id, rating: 4 };
  assert.equal(policy.reviewsFor(first, [legacy, anchored], [first, second]).length, 0);
  assert.equal(policy.reviewsFor(second, [legacy, anchored], [first, second]).length, 2);
  const duplicate = { ...second, id: 13 };
  assert.equal(policy.reviewsFor(second, [legacy, anchored], [first, second, duplicate]).length, 1);
  assert.equal(policy.reviewsFor(duplicate, [legacy, anchored], [first, second, duplicate]).length, 0);
});
test('receipt persists only payment summary, expires and stops on invalid amounts', () => {
  const { policy, age, memory } = harness();
  const original = { no: 'NDM-TEST-84A6', subtotal: 15000, shipping: 5000, total: 20000, phone: '01234', address: 'DO NOT CACHE' };
  assert.equal(policy.saveReceipt({ ...original, total: 30000 }), null);
  assert.equal(policy.saveReceipt(original).total, 20000);
  assert.doesNotMatch([...memory.values()].join(''), /phone|address|01234|DO NOT CACHE/);
  assert.equal(policy.readReceipt().no, original.no);
  age(7 * 24 * 60 * 60 * 1000);
  assert.equal(policy.readReceipt(), null);
  assert.equal(memory.size, 0);
});
test('mocked order completion and same-tab refresh retain server amount and exact reference', async () => {
  const { window, newCheckout } = harness();
  const checkout = newCheckout();
  checkout.setState({ customerName: 'test', phone: '123', district: 'Баянгол', khoroo: '1-р хороо', address: 'test' });
  checkout.submitOrder({ items: [{}] }, { subtotal: 25000, shipping: 6000, total: 31000 });
  await Promise.resolve();
  assert.equal(checkout.state.orderTotal, 20000);
  assert.equal(window.location.hash, '#receipt');
  const refreshed = newCheckout();
  refreshed.componentDidMount();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(refreshed.state.restoredReceipt, true);
  assert.equal(refreshed.renderVals().total, '20000₮');
  let copied = '';
  refreshed.copy = val => { copied = val; };
  refreshed.renderVals().copyReference();
  assert.equal(copied, 'NDM-TEST-84A6');
  assert.match(refreshed.renderVals().transferIntro, /дахин бүү шилжүүл/);
});
test('bank instructions are visible only under the completed receipt and not before creating an order', () => {
  const checkout = readFileSync('Nudema Checkout.dc.html', 'utf8');
  const beforeOrder = checkout.split('<!-- order complete -->')[0];
  assert.doesNotMatch(beforeOrder, /{{ b.number }}|QPay/);
  assert.match(checkout.split('<!-- order complete -->')[1], /{{ b.number }}/);
});
