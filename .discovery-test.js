const assert = require('node:assert/strict');
const { test } = require('node:test');
const window = {};
require('node:vm').runInNewContext(require('node:fs').readFileSync('storefront-policy.js','utf8'), {window});
const { discover } = window.NudemaStorefront;
const products = Array.from({length:36}, (_,i) => ({id:i+1, stock:1, title:'Тос', category:'Арьс арчилгаа'}));
products[0].title = 'Ампул-тонерын диск';
products[1].title = 'Серум';
products[2].stock = 0;
products[3].draft = true;

test('manual priority, exclusions, unique history and shelf limits', () => {
  const s = discover(products, {...products[0],pairIds:[3,4,6,5]}, {
    recent:[7,7,1,8,9,10,11,12,13,14,15,16], cart:[6], popular:[1,7,5,18,19]
  });
  assert.equal(s.paired[0].id,5);
  assert.ok(s.paired.some(p=>p.id===2));
  assert.equal(s.personal.length,10);
  assert.equal(s.recent.length,10);
  assert.equal(s.recent[0].id,7);
  const ids = Object.values(s).flat().map(p=>p.id);
  assert.equal(new Set(ids).size,ids.length);
  assert.ok(ids.every(id=>![1,3,4,6].includes(id)));
});
test('fresh products on navigation and only relevant haircare pairings', () => {
  const current = {...products[0], title:'Шампунь',category:'Үс, хуйх арчилгаа'};
  const catalog = [...products,{...current,id:40,title:'Зайлдаг үс арчилгаа'}];
  const a = discover(catalog,current);
  assert.equal(a.paired.length,1);
  assert.equal(a.paired[0].id,40);
  const previous = a.personal.map(p=>p.id);
  assert.ok(discover(catalog,current,{previous}).personal.every(p=>!previous.includes(p.id)));
  assert.equal(a.trending.length,0);
});
test('ranking counts only paid units and recent public activity', async () => {
  const db = require('./.test-db.cjs')();
  await (await import('./functions/_lib.js')).ensureSchema(db);
  await db.prepare("INSERT INTO app_state(name,value) VALUES('products',?)").bind(JSON.stringify(products)).run();
  const {onRequestGet,onRequestPost} = await import('./functions/api/product-views.js');
  const ctx = {env:{DB:db}};
  const get = async () => (await (await onRequestGet(ctx)).json()).ids;
  assert.deepEqual(await get(),[]);
  for (const [pid,status,days] of [[1,'paid',0],[2,'pending',0],[3,'done',0],[4,'paid',0],[5,'shipping',31]]) {
    await db.prepare("INSERT INTO orders(order_no,status,payload,created_at) VALUES(?,?,?,datetime('now',?))")
      .bind(String(pid),status,JSON.stringify({items:[{pid,qty:2}]}),'-'+days+' days').run();
  }
  const post = (id,origin='https://example.org') => onRequestPost({...ctx,request:new Request('https://example.org/api/product-views',{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({id})
  })});
  assert.equal((await post(8,'https://other.org')).status,403);
  for (const id of [6,7,6,4,999]) assert.equal((await post(id)).status,200);
  assert.deepEqual(await get(),[1,6,7]);
});
