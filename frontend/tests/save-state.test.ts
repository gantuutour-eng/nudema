import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('server-confirmed product save keeps admin identity and cached data on failure, then allows retry', async () => {
  const memory = new Map<string, string>(),
    requests: { url: string; body: unknown }[] = [];
  const original = { id: 1, title: 'Серум', category: 'Арчилгаа', price: 10000, stock: 5, img: '' };
  const identity = { email: 'owner@example.invalid', role: 'owner', status: 'active' };
  let fail = true;
  const win = {
    location: { hostname: 'shop.invalid', protocol: 'https:', pathname: '/admin', port: '' },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    NudemaStore: undefined as any,
  };
  vm.runInNewContext(fs.readFileSync('nudema-store.js', 'utf8'), {
    window: win,
    Promise,
    CustomEvent: class {
      constructor(
        public type: string,
        public detail: unknown,
      ) {}
    },
    localStorage: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => memory.set(key, value),
      removeItem: (key: string) => memory.delete(key),
    },
    setTimeout() {},
    setInterval() {},
    fetch: async (url: string, options?: RequestInit) => {
      if (options?.method !== 'PUT')
        return Response.json({
          ok: true,
          identity,
          data: {
            products: [original],
            settings: {},
            taxonomy: { categories: ['Арчилгаа'], badges: [] },
          },
        });
      const body = JSON.parse(String(options.body));
      requests.push({ url, body });
      return fail
        ? Response.json({ ok: false, error: 'Temporary save failure' }, { status: 503 })
        : Response.json({ ok: true, products: body.value });
    },
  });
  const store = win.NudemaStore;
  await store.sync();
  const draft = [{ ...original, price: 11000, stock: 8 }];
  assert.equal(await store.saveProductsAsync(draft), false);
  assert.equal(store.remoteStatus.ready, true);
  assert.equal(store.remoteStatus.identity.email, identity.email);
  assert.equal(store.read('products')[0].price, 10000);
  assert.equal(draft[0].price, 11000);
  fail = false;
  assert.equal(await store.saveProductsAsync(draft), true);
  assert.equal(store.read('products')[0].price, 11000);
  assert.equal(store.read('products')[0].stock, 8);
  assert.equal(store.remoteStatus.error, '');
  assert.equal(requests[0].url, '/api/admin/store/products');
  assert.deepEqual(requests[0].body, { value: draft, productsBefore: [original] });
});
