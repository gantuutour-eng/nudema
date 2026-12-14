const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = [...fs.readFileSync('Nudema Account.dc.html', 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];

async function account(api, localPreview = false, { search = '', hash = '', receipt = null } = {}) {
  const elements = new Map();
  function node(id) {
    if (elements.has(id)) return elements.get(id);
    const classes = new Set(id === 'accountLoading' ? [] : ['hidden']);
    const element = { textContent: '', innerHTML: '', value: '', classList: {
      add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value),
    }, addEventListener() {}, children: [], append(...nodes) { this.children.push(...nodes); }, appendChild(child) { this.children.push(child); } };
    elements.set(id, element); return element;
  }
  vm.runInNewContext(source, {
    URLSearchParams, location: { search, hash, reload() {} },
    window: { NudemaStorefront: { readReceipt: () => receipt }, addEventListener() {} },
    document: { getElementById: node, createElement: () => node(Math.random()) },
    NudemaStore: { localPreview, read: () => [] },
    NudemaAuth: { api, showOauthError() {}, showMessage: (element, message) => { element.textContent = message; }, money: v => String(v), statusLabel: v => v, setBusy() {} },
  });
  await new Promise(resolve => setImmediate(resolve));
  return node;
}

for (const status of [401, 404, 503]) test(`account HTTP ${status} displays login instead of an empty error screen`, async () => {
  const node = await account(() => Promise.reject(Object.assign(new Error('Unavailable'), { status })), status === 404);
  assert.equal(node('accountLoading').classList.contains('hidden'), true);
  assert.equal(node('loginSection').classList.contains('hidden'), false);
  if (status === 404) assert.match(node('accountError').textContent, /Локал/);
});

test('signed-in account still displays the real customer profile', async () => {
  const node = await account(() => Promise.resolve({ user: { name: 'QA', email: 'qa@example.invalid' }, orders: [], stats: { orders: 0, spent: 0 } }));
  assert.equal(node('profileSection').classList.contains('hidden'), false);
  assert.equal(node('loginSection').classList.contains('hidden'), true);
  assert.equal(node('accountName').textContent, 'QA');
});

test('when signed in, member order link uses live account API rather than browser cache', async () => {
  let call;
  const node = await account(path => {
    call = path;
    const order = { no: 'NDM-TEST-ORDER', status: 'paid', total: 143000 };
    return Promise.resolve({ user: { name: 'QA', email: 'qa@example.invalid' }, orders: [order], stats: {}, selectedOrder: order });
  }, false, { search: '?order=NDM-TEST-ORDER' });
  assert.equal(call, '/api/auth/account?order=NDM-TEST-ORDER');
  assert.equal(node('profileSection').classList.contains('hidden'), false);
  assert.equal(node('guestOrderSection').classList.contains('hidden'), true);
});
test('guest receipt can only load using the local high-entropy capability', async () => {
  const receipt = { guestToken: '1'.repeat(64) };
  let hit;
  const node = await account((path, options) => {
    hit = { path, options };
    return Promise.resolve({ order: { no: 'NDM-TEST-GUEST', status: 'cancel', total: 265000, items: [
      {title:'Roll',optionLabel:'7 дугаар',unit:95000,qty:2},
      {title:'Roll',optionLabel:'5 дугаар',unit:70000,qty:1}
    ] } });
  }, false, { hash: '#receipt', receipt });
  assert.equal(hit.path, '/api/orders/receipt');
  assert.equal(JSON.parse(hit.options.body).token, receipt.guestToken);
  assert.equal(node('guestOrderSection').classList.contains('hidden'), false);
  const details = node('guestOrderList').children.at(-1);
  assert.equal(details.open,true);
  assert.equal(details.children[1].textContent,'Roll · 7 дугаар · 2 × 95000 = 190000');
  assert.equal(details.children[2].textContent,'Roll · 5 дугаар · 1 × 70000 = 70000');
  let unauthHit = false;
  await account(() => { unauthHit = true; }, false, { hash: '#receipt' });
  assert.equal(unauthHit, false);
});
