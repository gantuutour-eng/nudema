const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const policy = require('./admin-order-policy.js');

test('only explicitly paid/fulfilling orders are revenue', () => {
  for (const status of ['paid', 'shipping', 'done']) assert.equal(policy.isPaid(status), true);
  for (const status of ['pending', 'cancel', 'cancelled', '', 'unknown', undefined]) assert.equal(policy.isPaid(status), false);
  assert.equal(policy.orderStatus({ no: '1', status: 'pending' }, { '1': 'paid' }), 'pending');
  assert.equal(policy.orderStatus({ no: '1' }, { '1': 'paid' }), 'paid');
  assert.equal(policy.orderStatus({ no: '1', status: 'cancelled' }), 'cancel');
  assert.equal(policy.matches('pending', 'paid'), false);
  assert.equal(policy.matches('paid', 'pending'), false);
  assert.equal(policy.matches('shipping', 'paid'), false);
  assert.equal(policy.matches('paid', 'all'), true);
});

test('Ulaanbaatar day boundary, midnight label, and legacy fallback', () => {
  const instant = new Date('2027-01-31T16:05:00Z'); // 00:05 on 1 February in Ulaanbaatar
  const calendar = policy.reportingCalendar(instant);
  assert.equal(calendar.date, '2027-02-01');
  assert.equal(calendar.dayKey(1), '2027-01-31');
  assert.equal(calendar.weekday, 1);
  assert.equal(policy.orderDateLabel({ date: '2027-01-31', createdAt: instant.toISOString() }), '2-р сар 1, 00:05');
  assert.equal(policy.orderDateLabel({ date: '2027-01-31', createdAt: '2027-01-31T17:20:00+08:00' }), '1-р сар 31, 17:20');
  assert.equal(policy.orderDateLabel({ date: '2027-01-31', hour: 17, minute: 20 }), '1-р сар 31, 17:20');
});

function component(file) {
  const mem = new Map();
  const localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  const window = { localStorage, location: { search: '' }, addEventListener() {}, dispatchEvent() {} };
  class FixedDate extends Date { constructor(...p) { super(...(p.length ? p : ['2027-02-01T01:00:00Z'])); } }
  const context = vm.createContext({
    window, localStorage, URLSearchParams, Date: FixedDate, console,
    DCLogic: class { setState(patch) { Object.assign(this.state, patch); } },
  });
  vm.runInContext(fs.readFileSync('nudema-store.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('admin-order-policy.js', 'utf8'), context);
  context.NudemaStore = window.NudemaStore;
  const script = fs.readFileSync(file, 'utf8').match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];
  return vm.runInContext('(function(){' + script + ';return new Component({});})()', context);
}

for (const file of ['Nudema Admin.dc.html', 'Nudema Admin Mobile.dc.html']) {
  test(file + ': pending/dropped orders excluded from chart and sales, filters remain distinct', () => {
    const admin = component(file);
    const mobile = file.includes('Mobile');
    const product = (id, title) => ({ id, title, price: 1000, stock: 10, category: 'Category' });
    const base = { date: '2027-01-31', createdAt: '2027-01-31T16:05:00.000Z', customer: 'Buyer', email: 'a@example.invalid' };
    const order = (no, status, pid, total) => ({ ...base, no, status, items: [{ pid, title: pid === 2 ? "Confirmed" : "Other", qty: 1, unit: total }], subtotal: total, total });
    Object.assign(admin.state, {
      products: [product(1, 'Unpaid'), product(2, 'Confirmed'), product(3, 'Cancelled')],
      orders: [order('p', 'pending', 1, 900000), order('x', 'cancelled', 3, 400000),
        order('a', 'paid', 2, 7000), order('b', 'shipping', 2, 6000), order('c', 'done', 2, 5000)],
      statuses: { p: 'paid' },
    });
    let values = admin.renderVals();
    assert.equal((mobile ? values.stats : values.kpis)[0].value, '₮ 18,000');
    assert.equal((mobile ? values.stats : values.kpis)[1].value, '3');
    assert.equal(values.weekTotal, '₮ 18,000');
    assert.equal(values.topProducts.length, 1);
    assert.equal(values.topProducts[0][mobile ? 'name' : 'title'], 'Confirmed');
    assert.equal(values.bars[6].h, '100%');
    assert.equal(values.bars[5].h, '0%');
    if (!mobile) {
      assert.equal(values.customers[0].spent, '₮ 18,000');
      assert.equal(values.monthBars[5].amount, '₮ 18,000');
      assert.equal(values.monthBars[4].amount, '₮ 0');
    }
    const pending = (mobile ? values.filters : values.orderFilters).find(f => f.label === 'Төлбөр хүлээгдэж буй');
    const paid = (mobile ? values.filters : values.orderFilters).find(f => f.label === 'Төлбөр төлөгдсөн');
    pending[mobile ? 'select' : 'onClick']();
    values = admin.renderVals();
    let shown = mobile ? values.shownOrders : values.ordersFull;
    assert.equal(shown.length, 1); assert.equal(shown[0].no, 'p');
    assert.equal(shown[0].date, '2-р сар 1, 00:05');
    paid[mobile ? 'select' : 'onClick']();
    values = admin.renderVals();
    shown = mobile ? values.shownOrders : values.ordersFull;
    assert.equal(shown.length, 1); assert.equal(shown[0].no, 'a');
  });
}

for (const file of ['Nudema Admin.dc.html','Nudema Admin Mobile.dc.html']) test(file+' QA12/15 snapshot, note and date filters',()=>{
  const admin=component(file), mobile=file.includes('Mobile');
  const item={pid:1,title:'Cream',optionLabel:'50ml',unit:100,qty:1};
  const order={no:'Test',customer:'Buyer',note:'Evening',phone:'1234-5678',date:'2026-12-13',status:'pending',items:[item]};
  admin.setState({orders:[order],products:[{id:1,title:'New',price:200}],q:'cream',fromDate:'2026-12-13'});
  const rows=()=>admin.renderVals()[mobile?'shownOrders':'ordersFull'];
  assert.equal(rows()[0].note,'Evening');
  assert.match(rows()[0].items[0][mobile?'name':'title'],/Cream · 50ml/);
  admin.setState({q:'12345678'});assert.equal(rows().length,1);
  admin.setState({toDate:'2026-12-12'});assert.equal(rows().length,0);
  admin.renderVals().clearOrders();assert.equal(rows().length,1);
  admin.setState({orders:[{...order,items:[{pid:1,qty:1}]}]});
  assert.match(rows()[0].items[0][mobile?'name':'title'],/шалгах/);
});

test('shipping amounts preserve whole MNT and reject ambiguous or unsafe input', () => {
  for (const input of ['5000', '5,000.00', '5 000₮', '5,000 ₮', 5000]) assert.equal(policy.shippingAmount(input),5000);
  for (const input of ['-5000','5,0','5000.01','5e3','123₮456','9007199254740992']) assert.equal(policy.shippingAmount(input),null);
  assert.equal(policy.shippingAmount(''),0);
});

test('admin settings API rejects invalid prices before persisting', async () => {
  const db = require('./.test-db.cjs')();
  const {onRequestPut} = await import('./functions/api/admin/store/[name].js');
  const save = shippingFee => onRequestPut({env:{DB:db},params:{name:'settings'},
    request:new Request('https://example.invalid/api/admin/store/settings',
      {method:'PUT',body:JSON.stringify({value:{shippingFee,freeThreshold:'50,000₮'}})})});
  assert.equal((await save('5,000₮')).status,200);
  for (const input of [-1,'5,000.00','5000.50','wrong']) assert.equal((await save(input)).status,400);
  const row = await db.prepare("SELECT value FROM app_state WHERE name='settings'").first();
  assert.equal(JSON.parse(row.value).shippingFee,'5,000₮');
  db.sqlite.close();
});

test('member ID survives contact changes, guests without contact stay separate', () => {
  assert.equal(policy.customerKey({customerId:'a',phone:'1'}),policy.customerKey({customerId:'a',phone:'2'}));
  assert.notEqual(policy.customerKey({customerId:'a'}),policy.customerKey({customerId:'b'}));
  assert.notEqual(policy.customerKey({no:'a'}),policy.customerKey({no:'b'}));
  assert.equal(policy.customerKey({phone:'+976 9911-2233'}),policy.customerKey({phone:'99112233'}));
});

for (const file of ['Nudema Admin.dc.html','Nudema Admin Mobile.dc.html']) {
  test(file+' separates namesakes, groups product variants and blocks draft promotion', () => {
    const admin = component(file), mobile = file.includes('Mobile');
    const order = (no, phone, unit, optionLabel, status='paid') => ({
      no, phone, status, customer:'Sam', email:no+'@example.invalid', date:'2027-02-01', total:unit,
      items:[{pid:1,title:'Roll',category:'Care',qty:1,unit,optionLabel}]
    });
    admin.setState({products:[{id:1,title:'Roll',stock:10,price:65000,draft:true,showOnHome:false}],
      orders:[order('A','99112233',95000,'7'),order('B','99112234',70000,'5'),order('C','99112235',70000,'5','pending')]});
    const v = admin.renderVals();
    assert.equal(v.topProducts.length,1);
    assert.equal(v.topProducts[0][mobile?'name':'title'],'Roll');
    assert.equal(v.topProducts[0][mobile?'price':'revenue'],'₮ 165,000');
    assert.equal(v.productList[0].homeLabel,'Ноорог');
    admin.toggleHome(1);
    assert.equal(admin.products()[0].showOnHome,false);
    if (mobile) return;
    assert.equal(v.customers.length,3);
    assert.equal(v.categories[0].amount,'₮ 165,000');
    for (const value of ['9911-2234','B@example.invalid']) {
      v.onSearch({target:{value}});
      const rows=admin.renderVals().customers;
      assert.equal(rows.length,1);
      assert.equal(rows[0].spent,'₮ 70,000');
    }
    admin.setState({q:'missing',fromDate:'2026-01-01',toDate:'2026-01-02'});
    assert.equal(admin.renderVals().noCustomers,true);
    v.goPending();
    assert.equal(admin.renderVals().ordersFull[0].no,'C');
  });
}
