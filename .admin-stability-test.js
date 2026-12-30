const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const owner = { role: 'owner', status: 'active', email: 'owner@example.invalid', permissions: ['products'] };
function component(file, extra = {}) {
  const store = { remoteStatus: { enabled: true, identity: owner, ready: true }, read: key => ['settings', 'content', 'taxonomy', 'statuses'].includes(key) ? {} : [], ...extra };
  const context = vm.createContext({ window: { location: { search: '' }, NudemaAdminAccess: require('./admin-team.js') }, URLSearchParams, Promise, NudemaStore: store, DCLogic: class { setState(p) { Object.assign(this.state, p); } } });
  const script = fs.readFileSync(file, 'utf8').match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];
  const admin = vm.runInContext(`(function(){${script};return new Component({});})()`, context);
  Object.assign(admin.state, { authed: true, sessionVerified: true, authLoading: false, adminIdentity: owner, taxDraft: 'My category', taxEdit: 'categories:-1', form: { title: 'Unsaved product' } });
  return { admin, store, context };
}
for (const file of ['Nudema Admin.dc.html', 'Nudema Admin Mobile.dc.html']) {
  test(`${file}: remote order status waits for the single-order server response`, async () => {
    let settle, target; const { admin } = component(file, { updateOrderStatus: (no, status) => { target = { no, status }; return new Promise(resolve => { settle = resolve; }); } });
    const old = [{ no: 'A', status: 'pending' }]; admin.state.orders = old;
    const request = admin.setStatus('A', 'paid');
    assert.deepEqual(target, { no: 'A', status: 'paid' }); assert.equal(admin.state.orderSaving, true);
    assert.equal(admin.state.orders, old); settle(false); await request;
    assert.equal(admin.state.orderSaving, false); assert.equal(admin.state.authed, true);
  });
  for (const status of [0, 400, 403, 503]) test(`${file}: HTTP ${status} preserves login and unsaved category/product edits`, () => {
    const { admin } = component(file);
    admin.handleRemoteError({ detail: { status, authExpired: false, message: 'Save failed', operation: 'save' } });
    assert.equal(admin.state.authed, true); assert.equal(admin.state.sessionVerified, true);
    assert.equal(admin.state.taxDraft, 'My category'); assert.equal(admin.state.form.title, 'Unsaved product');
    assert.equal(admin.state.remoteNotice, 'Save failed'); assert.equal(admin.state.loginError, '');
  });
  test(`${file}: only an actual HTTP 401 returns to sign-in`, () => {
    const { admin } = component(file);
    admin.handleRemoteError({ detail: { status: 401, authExpired: true, message: 'Unauthorized' } });
    assert.equal(admin.state.authed, false); assert.equal(admin.state.sessionVerified, false);
    assert.equal(admin.state.adminIdentity, null);
  });
  test(`${file}: initial data failure offers retry without asking for Google login again`, async () => {
    const { admin, store } = component(file, { sync: async () => false });
    Object.assign(store.remoteStatus, { errorStatus: 503, error: 'Network error' });
    await admin.finishAuthentication(owner);
    assert.equal(admin.state.sessionVerified, true); assert.equal(admin.state.authed, false);
    assert.ok(admin.state.dataError); assert.equal(admin.state.loginError, '');
  });
  test(`${file}: taxonomy is committed only after server confirmation and rejected drafts stay editable`, async () => {
    let settle; const { admin } = component(file, { catalog: { saveAsync: () => new Promise(resolve => { settle = resolve; }) } });
    const result = { taxonomy: { categories: ['New category'] }, products: [] };
    const first = admin.persistTaxonomy(result);
    assert.equal(admin.state.taxSaving, true); assert.equal(admin.state.taxDraft, 'My category'); assert.equal(admin.state.taxEdit, 'categories:-1');
    settle(false); await first;
    assert.equal(admin.state.taxSaving, false); assert.equal(admin.state.taxDraft, 'My category'); assert.equal(admin.state.authed, true);
    const second = admin.persistTaxonomy(result); settle(true); await second;
    assert.equal(admin.state.taxDraft, ''); assert.equal(admin.state.taxEdit, ''); assert.deepEqual(admin.state.taxonomy, result.taxonomy);
  });
  test(`${file}: raw templates and provisional screens stay hidden until an authentication verdict`, () => {
    const { admin, context } = component(file); let revealed = 0;
    context.window.NudemaAdminAccess = { reveal() { revealed++; } };
    admin.state.authLoading = true; admin.componentDidUpdate(); assert.equal(revealed, 0);
    admin.state.authLoading = false; admin.componentDidUpdate(); assert.equal(revealed, 1);
    const html = fs.readFileSync(file, 'utf8');
    assert.ok(html.indexOf('id="nd-admin-startup"') < html.indexOf('<x-dc>'));
    assert.match(html.split('</head>')[0], /nd-admin-booting #dc-root\{visibility:hidden!important\}/);
  });
}
function remoteStore(fetcher) {
  const memory = new Map(), events = [];
  const localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };
  const window = { location: { hostname: 'shop.example.invalid', port: '', protocol: 'https:', pathname: '/admin' }, addEventListener() {}, removeEventListener() {}, dispatchEvent: e => events.push(e) };
  const context = vm.createContext({ window, localStorage, fetch: fetcher, Promise, console, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } }, setTimeout() {}, setInterval() {} });
  vm.runInContext(fs.readFileSync('nudema-store.js', 'utf8'), context);
  return { store: window.NudemaStore, events, memory };
}
test('polling failures retain last good data and identity; 401 clears privileged data', async () => {
  let status = 200;
  const { store, events } = remoteStore(async () => status === 200 ? Response.json({ identity: owner, data: { products: [{ id: 1 }], orders: [{ no: 'private-order' }] } }) : Response.json({ error: 'Request failed' }, { status }));
  await store.sync(); const first = JSON.stringify(store.read('products'));
  status = 503; assert.equal(await store.sync(), false);
  assert.equal(store.remoteStatus.ready, true); assert.equal(store.remoteStatus.identity.email, owner.email); assert.equal(JSON.stringify(store.read('products')), first);
  assert.equal(events.at(-1).detail.authExpired, false); assert.equal(events.at(-1).detail.status, 503);
  status = 401; await store.sync();
  assert.equal(store.remoteStatus.ready, false); assert.equal(store.remoteStatus.identity, null); assert.equal(store.read('orders').length, 0);
  assert.equal(events.at(-1).detail.authExpired, true);
});
test('failed category saves preserve the previously confirmed catalog and session', async () => {
  const { store, events } = remoteStore(async (url, options) => options?.method === 'PUT' ? Response.json({ error: 'Invalid category' }, { status: 400 }) : Response.json({ identity: owner, data: { products: [{ id: 1, category: 'Existing' }], taxonomy: { categories: ['Existing'], badges: [] } } }));
  await store.sync();
  assert.equal(await store.catalog.saveAsync({ categories: ['Invalid'] }, []), false);
  assert.deepEqual(JSON.parse(JSON.stringify(store.read('taxonomy').categories)), ['Existing']);
  assert.equal(store.remoteStatus.identity.email, owner.email); assert.equal(store.remoteStatus.ready, true);
  const failure = events.findLast(event => event.type === 'nudema:remote-error');
  assert.equal(failure.detail.operation, 'save'); assert.equal(failure.detail.status, 400);
});
test('an older poll cannot overwrite a category that was just saved', async () => {
  let resolvePoll, reads = 0;
  const response = categories => Response.json({ identity: owner, data: { products: [], taxonomy: { categories, badges: [] } } });
  const { store } = remoteStore(async (_url, options) => {
    if (options?.method === 'PUT') return Response.json({ ok: true });
    if (++reads === 1) return response(['Old']);
    return new Promise(resolve => { resolvePoll = resolve; });
  });
  await store.sync(); const oldPoll = store.sync();
  assert.equal(await store.catalog.saveAsync({ categories: ['Old', 'New'], badges: [] }, []), true);
  resolvePoll(response(['Old'])); await oldPoll;
  assert.deepEqual(JSON.parse(JSON.stringify(store.read('taxonomy').categories)), ['Old', 'New']);
});
test('legacy empty taxonomy is reconstructed from existing product categories without changing products', async () => {
  const { reconcileTaxonomy, validateTaxonomy } = await import('./functions/_catalog.js');
  const products = [{ id: 1, category: 'Арьс арчилгааны багц', productType: 'beauty' }], original = JSON.stringify(products);
  const taxonomy = reconcileTaxonomy({ categories: [], badges: ['Эрэлттэй'] }, products);
  assert.deepEqual(taxonomy.categories, ['Арьс арчилгааны багц']); assert.equal(taxonomy.categoryDepartments[taxonomy.categories[0]], 'Гоо сайхан');
  assert.equal(validateTaxonomy(taxonomy), ''); assert.equal(JSON.stringify(products), original);
  const { store } = remoteStore(async () => Response.json({ identity: owner, data: { products, taxonomy: { categories: [], badges: [] } } }));
  await store.sync(); assert.equal(store.read('taxonomy').categories[0], 'Арьс арчилгааны багц');
});

for (const file of ['Nudema Admin.dc.html', 'Nudema Admin Mobile.dc.html']) {
  test(`${file}: product submit locks until server confirms, then uses server values`, async () => {
    let settle, calls = 0, saved;
    const previous = [{ id: 40, title: 'Other' }];
    const { admin } = component(file, {
      catalog: { validateProduct: () => '', productFields: () => ({}) },
      nextId: () => 41,
      saveProductsAsync: next => { calls++; saved = next; return new Promise(resolve => { settle = resolve; }); },
      read: key => key === 'products' ? saved : [],
    });
    admin.taxonomy = () => ({});
    admin.state.products = previous;
    admin.state.form = { title: 'Serum', price: '110000', stock: '0', desc: '', detailBlocks: [{ type: 'image', img: '/desktop.webp', mobileImg: '/mobile.webp' }] };
    const attempt = admin.saveProduct();
    await admin.saveProduct();
    assert.equal(calls, 1);
    assert.equal(admin.state.productSaving, true);
    assert.equal(admin.state.products, previous);
    assert.equal(saved[0].detailBlocks[0].mobileImg, '/mobile.webp');
    settle(true);
    await attempt;
    assert.equal(admin.state.productSaving, false);
    assert.equal(admin.state.productSaved, true);
    assert.equal(admin.state.products[0].id, 41);
    await admin.saveProduct();
    assert.equal(calls, 1);
  });
  test(`${file}: product failure stays in the editor and permits explicit retry`, async () => {
    let calls = 0;
    const { admin, store } = component(file, {
      catalog: { validateProduct: () => '', productFields: () => ({}) },
      nextId: () => 41,
      saveProductsAsync: async () => (++calls > 1),
    });
    store.remoteStatus.error = 'Server has not acknowledged this product';
    admin.taxonomy = () => ({});
    admin.state.pView = 'new';
    admin.state.form = { title: 'Serum', price: '110000', stock: '0', desc: '' };
    await admin.saveProduct();
    assert.equal(admin.state.productSaving, false);
    assert.equal(admin.state.pView, 'new');
    assert.equal(admin.state.form.title, 'Serum');
    assert.equal(admin.state.formError, store.remoteStatus.error);
    await admin.saveProduct();
    assert.equal(calls, 2);
    assert.equal(admin.state.productSaved, true);
  });
}

for (const file of ['Nudema Admin.dc.html', 'Nudema Admin Mobile.dc.html']) {
  function uploadEditor() {
    let calls = 0;
    let settle;
    const { admin } = component(file, {
      catalog: { validateProduct: () => '', productFields: () => ({}) },
      nextId: () => 41,
      saveProductsAsync: async () => { calls++; return true; },
    });
    admin.taxonomy = () => ({});
    Object.assign(admin.state, { pView: 'new', editId: null, productSaved: false });
    admin.state.form = {
      title: 'Product', price: '110,000', stock: '0', desc: '', detailBlocks: [
        { id: 1, type: 'image', img: '/desktop.webp', mobileImg: '/old-mobile.webp' },
        { id: 2, type: 'image', img: '/another-desktop.webp' },
      ],
    };
    admin.readImageFile = (_file, cb) => { settle = cb; };
    const change = () => ({ target: { files: [{ name: 'detail.webp' }], value: 'detail.webp' } });
    return { admin, change, settle: (...x) => settle(...x), calls: () => calls };
  }
  test(file + ': save waits for the selected image, and moving a block preserves the upload target', async () => {
    const { admin, change, settle, calls } = uploadEditor();
    const event = change();
    admin.onBlockImage(0, 'mobileImg', event);
    assert.equal(event.target.value, '');
    assert.equal(admin.state.productUploading, true);
    await admin.saveProduct();
    assert.equal(calls(), 0);
    // Structural removal would reuse numeric block IDs; it is intentionally blocked.
    admin.removeBlock(0);
    assert.equal(admin.blocks().length, 2);
    admin.moveBlock(0, 1);
    settle(null, '/new-mobile.webp');
    assert.equal(admin.state.productUploading, false);
    assert.equal(admin.blocks()[0].id, 2);
    assert.equal(admin.blocks()[0].mobileImg, undefined);
    assert.equal(admin.blocks()[1].mobileImg, '/new-mobile.webp');
    await admin.saveProduct();
    assert.equal(calls(), 1);
  });
  test(file + ': a rejected image keeps the previous image and blocks save until retried or dismissed', async () => {
    const { admin, change, settle, calls } = uploadEditor();
    admin.onBlockImage(0, 'mobileImg', change());
    settle('Upload rejected');
    assert.match(admin.state.imageUploadError, /Upload rejected/);
    assert.equal(admin.state.productUploading, false);
    assert.equal(admin.blocks()[0].mobileImg, '/old-mobile.webp');
    await admin.saveProduct();
    assert.equal(calls(), 0);
    admin.onBlockImage(0, 'mobileImg', change());
    settle(null, '/retry.webp');
    assert.equal(admin.state.imageUploadError, '');
    assert.equal(admin.blocks()[0].mobileImg, '/retry.webp');
    await admin.saveProduct();
    assert.equal(calls(), 1);
  });
  test(file + ': localized integers are accepted but invalid prices, inventory and mobile-only images are rejected', async () => {
    const { admin, calls } = uploadEditor();
    const form = admin.state.form;
    assert.equal(admin.productNumberError(form, false), '');
    assert.equal(admin.productNumberError({ ...form, price: '110 000' }, false), '');
    for (const price of ['-5000', '1.5', '1e3', '55000₮', '12,34', '999999999999999999']) {
      assert.ok(admin.productNumberError({ ...form, price }, false), price);
    }
    assert.ok(admin.productNumberError({ ...form, stock: '-2' }, false));
    assert.equal(admin.productNumberError({ ...form, pointsRate: '101' }, false), '');
    assert.ok(admin.productNumberError({ ...form, options: [{ label: '', add: '5000' }] }, false));
    assert.equal(admin.productNumberError({ ...form, stock: '' }, true), '');
    admin.state.form = { ...form, detailBlocks: [{ type: 'image', img: '', mobileImg: '/mobile.webp' }] };
    await admin.saveProduct();
    assert.equal(calls(), 0);
    assert.match(admin.state.formError, /Блок 1/);
  });
}

test('status updates keep the joined member identifier for customer totals', async () => {
  const {store} = remoteStore(async url => url === '/api/admin/state'
    ? Response.json({identity:owner,data:{orders:[{no:'A',customerId:'member',status:'pending'}],statuses:{}}})
    : Response.json({ok:true,order:{no:'A',status:'paid'}}));
  await store.sync();
  assert.equal(await store.updateOrderStatus('A','paid'),true);
  const [order] = store.read('orders');
  assert.equal(order.status,'paid');
  assert.equal(order.customerId,'member');
});

test('mobile product tab and back restore the correct unsaved editor and order search', () => {
  const { admin } = component('Nudema Admin Mobile.dc.html');
  admin.setState({ screen: 'orders', q: 'NDM-2', filter: 'paid', fromDate: '2026-01-01' });
  admin.go('products', { pView: 'list' });
  assert.equal(admin.state.q, '');
  admin.go('products', { pView: 'edit', editId: 42, form: { title: 'Edited', options: [{ add: 1200 }] } });
  admin.go('products', { pView: 'list', editId: null, form: null });
  admin.goBack();
  assert.equal(admin.state.pView, 'edit');
  assert.equal(admin.state.editId, 42);
  assert.equal(admin.state.form.title, 'Edited');
  assert.equal(admin.state.form.options[0].add, 1200);
  admin.goBack();
  admin.goBack();
  assert.equal(admin.state.screen, 'orders');
  assert.equal(admin.state.q, 'NDM-2');
  assert.equal(admin.state.filter, 'paid');
  assert.equal(admin.state.fromDate, '2026-01-01');
});

test('desktop order shortcuts recheck permissions and reset stale filters', () => {
  const { admin, store } = component('Nudema Admin.dc.html');
  admin.setState({ section: 'products', q: 'soap', ofilter: 'paid', fromDate: '2026-01-01', expanded: 'A' });
  store.remoteStatus.identity = { ...owner, role: 'operator' };
  admin.showOrders('', 'pending');
  assert.equal(admin.state.section, 'products');
  assert.equal(admin.state.q, 'soap');
  store.remoteStatus.identity = owner;
  admin.showOrders('  NDM-2 ');
  assert.equal(admin.state.section, 'orders');
  assert.equal(admin.state.q, 'NDM-2');
  assert.equal(admin.state.ofilter, 'all');
  assert.equal(admin.state.fromDate, '');
  assert.equal(admin.state.expanded, '');
});
