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
  return { ctx, window, memory, policy: window.NudemaStorefront, age: millis => { now += millis; },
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
  checkout.setState({ customerName: 'test', phone: '12345678', district: 'Баянгол', khoroo: '1-р хороо', address: 'test' });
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

test('QA01/03/11 direct purchase, quantity and district boundaries, original cart retained', async () => {
  const {ctx,window,newCheckout}=harness();
  const catalog=[{id:1,title:'Cream',stock:10,price:35900},{id:3,title:'Ampoule',stock:120,price:65000}];
  window.NudemaStore=ctx.NudemaStore;
  const read=ctx.NudemaStore.read;
  ctx.NudemaStore.read=k=>k==='products'?catalog:read(k);
  ctx.NudemaStore.delivery=n=>({shipping:5000,total:n+5000});
  ctx.localStorage=window.sessionStorage;
  ctx.document={querySelectorAll:()=>[]};ctx.CustomEvent=class {};
  window.dispatchEvent=window.addEventListener=()=>{};
  vm.runInContext(readFileSync('nudema-cart.js','utf8'),ctx);
  const cart=ctx.NudemaCart=window.NudemaCart;
  cart.add(1,1,0);
  window.location.search='?add=3&qty=1&option=0&label=&base=65000&unit=65000&shipping=5000';
  const checkout=newCheckout();
  checkout.componentDidMount();
  checkout.setState({customerName:'QA',phone:'12345678',district:'Баянзүрх',khoroo:'43-р хороо',address:'Street'});
  const quote=checkout.renderVals();
  assert.equal(quote.total,'70000₮');assert.ok(quote.khoroos.includes('43-р хороо'));
  assert.equal(quote.payDisabled,false);
  const create=ctx.NudemaStore.createOrder;
  let sent;
  ctx.NudemaStore.createOrder=body=>{sent=body;return create()};
  quote.pay();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(sent.items.length,1);assert.equal(sent.items[0].id,3);
  assert.equal(cart.count(),1);assert.equal(cart.read()[0].productId,1);
  quote.onDistrict({target:{value:'Баянгол'}});assert.equal(checkout.state.khoroo,'');
  assert.equal(cart.add(3,100,0),false);
  catalog[1].options=[{label:'Small'},{label:'Large',add:1000}];
  cart.add(3,2,1);cart.add(3,2,0);
  catalog[1].options.reverse();catalog[1].stock=3;
  assert.equal(cart.details(catalog)[1].optionIndex,0);
  assert.equal(cart.details(catalog)[1].invalid,true);
  catalog[1].stock=10;catalog[1].options.shift();
  assert.equal(cart.details(catalog)[1].invalid,true);
});

test('QA04/08 page reload preserves pending request key and previous guest receipts', async () => {
  const {ctx,newCheckout,policy}=harness();
  const keys=[];
  ctx.NudemaStore.createOrder=async body=>{keys.push(body.requestKey);throw new Error('offline')};
  for(let i=0;i<2;i++){
    const c=newCheckout();
    c.setState({customerName:'QA',phone:'12345678',district:'A',khoroo:'B',address:'C'});
    c.submitOrder({items:[{}]},100);
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
  for(const digit of ['1','2']) policy.saveReceipt({no:'NDM-TEST-'+digit,guestToken:digit.repeat(64),subtotal:100,shipping:0,total:100});
  assert.equal(policy.receipts().length,2);assert.equal(policy.readReceipt('NDM-TEST-1').guestToken,'1'.repeat(64));
});

test('QA02 checkout requires acceptance again for each changed shipping fee',()=>{
  const {ctx,newCheckout}=harness();
  ctx.NudemaCart.details=()=>[{id:1,title:'Cream',qty:1,unit:70000,basePrice:70000,previous:69000,previousBase:69000}];
  let shipping=5000;
  ctx.NudemaStore.delivery=n=>({shipping,total:n+shipping});
  const c=newCheckout();
  assert.equal(c.renderVals().payDisabled,true);
  c.renderVals().acceptQuote();
  assert.equal(c.renderVals().payDisabled,false);
  shipping=6000;
  assert.equal(c.renderVals().payDisabled,true);
  assert.match(c.renderVals().quoteWarning,/5000₮ → 6000₮/);
});
