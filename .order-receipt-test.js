const { test } = require('node:test');
const assert = require('node:assert/strict');
const database = require('./.test-db.cjs');
const origin = 'https://example.invalid';
const customer = {name:'Fixture Person', email:'fixture@example.invalid', phone:'00000000', address:'Fixture Address'};
const payload = key => ({ requestKey: key, items: [{ id: 1, qty: 1 }], customer });
const req = (path, body, cookie = '') => new Request(origin + path, {
  method: body ? 'POST' : 'GET', headers: { Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}),
});
async function fixture() {
  const db=database(), env={DB:db};
  const lib=await import('./functions/_lib.js');
  const auth=await import('./functions/_auth.js');
  await lib.ensureSchema(db);
  await lib.writeState(db,'products',[{id:1,title:'Fixture',price:69000,stock:3}]);
  await lib.writeState(db,'settings',{shippingFee:'5,000₮'});
  for (const [id, phone] of [['owner','0'], ['other','1']]) {
    await db.prepare('INSERT INTO users (id,email,phone,name,password_hash,password_salt) VALUES (?,?,?,?,?,?)')
      .bind(id,id+'@example.invalid',phone,id,'','').run();
  }
  const cookies = Object.fromEntries(await Promise.all(['owner','other'].map(async id => [id,(await auth.createSession(db,req('/'),id)).split(';')[0]])));
  const {onRequestPost:place}=await import('./functions/api/orders.js');
  const {onRequestPost:receipt}=await import('./functions/api/orders/receipt.js');
  const {onRequestGet:account}=await import('./functions/api/auth/account.js');
  const {updateOrder}=await import('./functions/_inventory.js');
  return {
    db,cookies,updateOrder,
    order:(body,cookie)=>place({env,request:req('/api/orders',body,cookie)}),
    view:(body)=>receipt({env,request:req('/api/orders/receipt',body)}),
    my:(path,cookie)=>account({env,request:req(path,null,cookie)}),
  };
}
test('duplicate submissions share an order, and changed details cannot reuse the request', async () => {
  const f=await fixture();
  const values=await Promise.all([f.order(payload('1'.repeat(64))),f.order(payload('1'.repeat(64)))]);
  assert.deepEqual(values.map(r=>r.status).sort(),[200,201]);
  const results=await Promise.all(values.map(r=>r.json()));
  assert.equal(results[0].order.no,results[1].order.no);
  assert.equal(f.db.sqlite.prepare('SELECT COUNT(*) AS n FROM orders').get().n,1);
  assert.equal(JSON.parse(f.db.sqlite.prepare("SELECT value FROM app_state WHERE name='products'").get().value)[0].stock,2);
  assert.equal((await f.order({...payload('1'.repeat(64)),items:[{id:1,qty:2}]})).status,409);
  f.db.sqlite.close();
});
test('guest capability only returns live non-PII receipt, and expires; order number alone is insufficient', async () => {
  const f=await fixture();
  const response=await f.order(payload('2'.repeat(64)));
  assert.equal(response.status,201);
  const data=await response.json();
  assert.equal(data.order.total,74000);
  assert.equal(data.order.address,undefined); assert.equal(data.order.phone,undefined);
  assert.equal((await f.view({token:data.order.no})).status,404);
  const pending=await (await f.view({token:data.receiptToken})).json();
  assert.equal(pending.order.status,'pending');
  await f.updateOrder(f.db,data.order.no,'paid');
  const paid=await (await f.view({token:data.receiptToken})).json();
  assert.equal(paid.order.status,'paid');
  assert.deepEqual(Object.keys(paid.order).sort(),['date','no','shipping','status','subtotal','total']);
  const row=f.db.sqlite.prepare('SELECT request_hash FROM order_requests').get();
  assert.notEqual(row.request_hash,data.receiptToken);
  f.db.sqlite.prepare("UPDATE order_requests SET expires_at='2000-01-01T00:00:00Z'").run();
  assert.equal((await f.view({token:data.receiptToken})).status,404);
  f.db.sqlite.close();
});
test('members must own a receipt, paid status drives spend and points, and guest receipt endpoint excludes member orders', async () => {
  const f=await fixture(), key='3'.repeat(64);
  const response=await f.order(payload(key),f.cookies.owner);
  assert.equal(response.status,201);
  const data=await response.json(), path='/api/auth/account?order='+data.order.no;
  assert.equal(data.member,true); assert.equal(data.receiptToken,undefined);
  assert.equal((await f.view({token:key})).status,404);
  assert.equal((await f.my(path)).status,401);
  assert.equal((await (await f.my(path,f.cookies.other)).json()).selectedOrder,null);
  assert.equal((await f.order(payload(key),f.cookies.other)).status,409);
  const pending=await (await f.my(path,f.cookies.owner)).json();
  assert.equal(pending.selectedOrder.status,'pending');
  assert.equal(pending.stats.spent,0); assert.equal(pending.stats.points,0);
  await f.updateOrder(f.db,data.order.no,'paid');
  const paid=await (await f.my(path,f.cookies.owner)).json();
  assert.equal(paid.selectedOrder.status,'paid');
  assert.equal(paid.stats.spent,74000); assert.equal(paid.stats.points,1480);
  assert.equal(paid.selectedOrder.customer,undefined);
  await f.updateOrder(f.db,data.order.no,'cancel');
  const cancelled=await (await f.my(path,f.cookies.owner)).json();
  assert.equal(cancelled.stats.spent,0);
  f.db.sqlite.close();
});

test('malformed quantities and option indices never change stock or create an order', async () => {
  const f=await fixture(), key='4'.repeat(64);
  for (const item of [{id:1,qty:1.5},{id:1,qty:2,optionIndex:0.1},{id:1,qty:1,optionIndex:1},{id:1,qty:-1}]) {
    assert.equal((await f.order({...payload(key),items:[item]})).status,400);
  }
  assert.equal(f.db.sqlite.prepare('SELECT COUNT(*) AS n FROM orders').get().n,0);
  assert.equal(JSON.parse(f.db.sqlite.prepare("SELECT value FROM app_state WHERE name='products'").get().value)[0].stock,3);
  const response=await f.order({...payload(key),items:[{id:1,qty:2,optionIndex:0}]});
  assert.equal(response.status,201);
  assert.equal((await response.json()).order.total,143000);
  f.db.sqlite.close();
});
