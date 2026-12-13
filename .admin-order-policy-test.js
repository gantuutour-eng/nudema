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
