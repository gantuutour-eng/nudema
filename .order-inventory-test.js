const { test } = require('node:test');
const assert = require('node:assert/strict');
const database = require('./.test-db.cjs');
const origin = 'https://example.invalid';
const product = { id: 1, title: 'Test', price: 100, stock: 2, category: 'A' };
async function fixture(stock = 2) {
  const db = database(), lib = await import('./functions/_lib.js'); await lib.ensureSchema(db);
  await lib.writeState(db, 'products', [{ ...product, stock }]);
  return { db, lib, env: { DB: db } };
}
async function order(f, qty = 1) {
  const { onRequestPost } = await import('./functions/api/orders.js');
  const response = await onRequestPost({ env: f.env, request: new Request(origin + '/api/orders', { method: 'POST', body: JSON.stringify({ shipping:0, items: [{ basePrice:100, unit:100, optionLabel:'', id: 1, qty }], customer: { name: 'Test', phone: '00000000', address: 'Local test' } }) }) });
  return { status: response.status, body: await response.json() };
}
const catalog = f => JSON.parse(f.db.sqlite.prepare("SELECT value FROM app_state WHERE name='products'").get().value);
async function patch(f, no, status) {
  const { onRequestPatch } = await import('./functions/api/admin/orders/[no].js');
  const response = await onRequestPatch({ env: f.env, params: { no }, request: new Request(origin + '/api/admin/orders/' + no, { method: 'PATCH', body: JSON.stringify({ status }) }) });
  return { status: response.status, body: await response.json() };
}
test('order creation deducts stock and cannot sell the same remaining unit twice', async () => {
  const f = await fixture(1); const first = await order(f); assert.equal(first.status, 201);
  assert.equal(first.body.order.inventoryDeducted, true); assert.equal(catalog(f)[0].stock, 0);
  assert.equal((await order(f)).status, 400);
  assert.equal(f.db.sqlite.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 1); f.db.sqlite.close();
});
test('two checkouts using the same catalog snapshot cannot both deduct the last unit', async () => {
  const f = await fixture(1), { readCatalog, createStockOrder } = await import('./functions/_inventory.js');
  const snapshot = await readCatalog(f.db);
  const make = no => ({ no, status: 'pending', email: '', phone: '', createdAt: '2026-11-17', inventoryDeducted: true, items: [{ pid: 1, qty: 1 }] });
  const results = await Promise.allSettled([createStockOrder(f.db, snapshot, make('A')), createStockOrder(f.db, snapshot, make('B'))]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.status === 'rejected').reason.status, 409);
  assert.equal(catalog(f)[0].stock, 0); assert.equal(f.db.sqlite.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 1); f.db.sqlite.close();
});
test('updating order A preserves a newer order B and the member link of A', async () => {
  const f = await fixture(5), a = (await order(f)).body.order, b = (await order(f)).body.order;
  f.db.sqlite.exec("INSERT INTO users(id,email,phone,name,password_hash,password_salt) VALUES('user','test@example.invalid','0','Test','','')");
  f.db.sqlite.prepare("INSERT INTO user_orders(order_no,user_id) VALUES(?,'user')").run(a.no);
  assert.equal((await patch(f, a.no, 'paid')).status, 200);
  assert.ok(f.db.sqlite.prepare('SELECT 1 FROM orders WHERE order_no=?').get(b.no));
  assert.ok(f.db.sqlite.prepare('SELECT 1 FROM user_orders WHERE order_no=?').get(a.no));
  assert.equal(catalog(f)[0].stock, 3); f.db.sqlite.close();
});
test('cancel restores once; reopening consumes once and checks remaining stock', async () => {
  const f = await fixture(1), a = (await order(f)).body.order;
  assert.equal((await patch(f, a.no, 'cancel')).status, 200); assert.equal(catalog(f)[0].stock, 1);
  assert.equal((await patch(f, a.no, 'cancel')).status, 200); assert.equal(catalog(f)[0].stock, 1);
  assert.equal((await patch(f, a.no, 'paid')).status, 200); assert.equal(catalog(f)[0].stock, 0);
  await patch(f, a.no, 'cancel'); await order(f);
  assert.equal((await patch(f, a.no, 'paid')).status, 409); assert.equal(catalog(f)[0].stock, 0);
  assert.equal(JSON.parse(f.db.sqlite.prepare('SELECT payload FROM orders WHERE order_no=?').get(a.no).payload).status, 'cancel'); f.db.sqlite.close();
});
test('legacy orders never add unrecorded deductions back into stock', async () => {
  const f = await fixture(2); await f.lib.replaceOrders(f.db, [{ no: 'LEGACY', status: 'pending', items: [{ pid: 1, qty: 20 }] }]);
  assert.equal((await patch(f, 'LEGACY', 'cancel')).status, 200); assert.equal(catalog(f)[0].stock, 2); f.db.sqlite.close();
});
test('legacy bulk order/status writes are rejected without deleting new orders', async () => {
  const f = await fixture(2); await order(f); const { onRequestPut } = await import('./functions/api/admin/store/[name].js');
  for (const name of ['orders','statuses']) {
    const response = await onRequestPut({ env: f.env, params: { name }, request: new Request(origin + '/api/admin/store/' + name, { method: 'PUT', body: JSON.stringify({ value: [] }) }) });
    assert.equal(response.status, 409);
  }
  assert.equal(f.db.sqlite.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 1); f.db.sqlite.close();
});
test('a product description save preserves stock already sold by a new order', async () => {
  const f = await fixture(2), before = catalog(f); await order(f);
  const { onRequestPut } = await import('./functions/api/admin/store/[name].js');
  const put = value => onRequestPut({ env: f.env, params: { name: 'products' }, request: new Request(origin + '/api/admin/store/products', { method: 'PUT', body: JSON.stringify(value) }) });
  assert.equal((await put({ value: [{ ...before[0], title: 'Edited' }], productsBefore: before })).status, 200);
  assert.equal(catalog(f)[0].stock, 1); assert.equal(catalog(f)[0].title, 'Edited');
  assert.equal((await put({ value: [{ ...product, stock: 10 }], productsBefore: before })).status, 409);
  assert.equal(catalog(f)[0].stock, 1);
  assert.equal((await put({ value: [{ ...product, stock: 10 }], productsBefore: catalog(f) })).status, 200); assert.equal(catalog(f)[0].stock, 10); f.db.sqlite.close();
});
test('category rename preserves sold stock and commits the matching taxonomy', async () => {
  const f = await fixture(2), before = catalog(f); await order(f);
  const { onRequestPut } = await import('./functions/api/admin/catalog.js');
  const response = await onRequestPut({ env: f.env, request: new Request(origin + '/api/admin/catalog', { method: 'PUT', body: JSON.stringify({ products: [{ ...before[0], category: 'B' }], taxonomy: { categories: ['B'], badges: [] }, productsBefore: before }) }) });
  assert.equal(response.status, 200); assert.equal(catalog(f)[0].stock, 1); assert.equal(catalog(f)[0].category, 'B');
  assert.deepEqual(JSON.parse(f.db.sqlite.prepare("SELECT value FROM app_state WHERE name='taxonomy'").get().value).categories, ['B']); f.db.sqlite.close();
});
test('known unimplemented default promises are corrected while custom copy is retained', async () => {
  const { storeCopy } = await import('./functions/_store-copy.js');
  for (const separator of ['\n','\\n']) {
    const result = storeCopy('content', { membershipBanner: { title: 'Гишүүн болоод' + separator + 'бүх захиалгад 15% хямдрал', description: 'Бүртгэл үнэгүй · Төрсөн өдрийн купон · Үнэгүй хүргэлт' } });
    assert.doesNotMatch(result.membershipBanner.title, /15%/); assert.doesNotMatch(result.membershipBanner.description, /купон/);
  }
  const custom = { membershipBanner: { title: 'Custom promotion', description: 'Custom terms' } }; assert.deepEqual(storeCopy('content', custom), custom);
  const settings = storeCopy('settings', { bankNote: 'Гүйлгээний утгад захиалагчийн нэрийг заавал бичнэ үү. Төлбөр 24 цагийн дотор баталгаажаагүй бол захиалга автоматаар цуцлагдана.', orderNotify: true });
  assert.doesNotMatch(settings.bankNote, /24/); assert.equal(settings.orderNotify, false);
});

test('QA13 shipped cancellation waits for one explicit, bounded restock', async () => {
  const f=await fixture(10), sale=(await order(f,3)).body.order;
  const {updateOrder}=await import('./functions/_inventory.js');
  for (const status of ['done','paid','cancel','cancel']) await updateOrder(f.db,sale.no,status);
  assert.equal(catalog(f)[0].stock,7);
  await assert.rejects(updateOrder(f.db,sale.no,'cancel',[4]),{status:409});
  await updateOrder(f.db,sale.no,'cancel',[2]);
  await updateOrder(f.db,sale.no,'cancel',[2]);
  assert.equal(catalog(f)[0].stock,9);
  f.db.sqlite.close();
});

test('QA14 replacement with reused numeric ID cannot receive another product’s stock', async () => {
  const f=await fixture(), sale=(await order(f)).body.order;
  await f.lib.writeState(f.db,'products',[{...product,title:'Toner',stock:8,inventoryKey:'different'}]);
  const result=await patch(f,sale.no,'cancel');
  assert.equal(result.body.order.inventoryReview,true);
  assert.equal(catalog(f)[0].stock,8);
  f.db.sqlite.close();
});

test('QA17/19 stale edits preserve simultaneous sales, merge distinct fields and reject overlapping prices', async () => {
  const f=await fixture(5), base=catalog(f);
  const {saveProducts}=await import('./functions/_inventory.js');
  await order(f);
  await saveProducts(f.db,[{...product,stock:5,price:70000}],base);
  await saveProducts(f.db,[{...base[0],title:'Renamed'}],base);
  const current=catalog(f)[0];
  assert.equal(current.title,'Renamed');assert.equal(current.price,70000);assert.equal(current.stock,4);
  await assert.rejects(saveProducts(f.db,[{...base[0],price:75000}],base),{status:409});
  const draft={...product,id:2,draft:true};
  await saveProducts(f.db,[current,draft],[current]);
  const {onRequestGet}=await import('./functions/api/storefront.js');
  const body=await (await onRequestGet({env:f.env})).json();
  assert.deepEqual(body.data.products.map(p=>p.id),[1]);
  const list=catalog(f);
  await assert.rejects(saveProducts(f.db,[current,{...list[1],draft:false}],list),{status:400});
  f.db.sqlite.close();
});

test('legacy reward rates are ignored on catalogue reads, edits and deletes', async () => {
  const f = await fixture();
  const legacy = [{...product,pointsRate:2}];
  await f.db.prepare("UPDATE app_state SET value=? WHERE name='products'").bind(JSON.stringify(legacy)).run();
  const {saveProducts} = await import('./functions/_inventory.js');
  const state = await f.lib.readState(f.db,['products']);
  assert.deepEqual(state.data.products,[product]);
  const changed = await saveProducts(f.db,[{...product,price:120,pointsRate:7}],legacy);
  assert.deepEqual(changed,[{...product,price:120}]);
  await saveProducts(f.db,[],changed);
  assert.deepEqual(catalog(f),[]);
  f.db.sqlite.close();
});
