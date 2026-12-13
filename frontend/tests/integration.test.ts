import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { draftFor, mergeDraft } from '../src/lib/product-editor';
import type { Product, Taxonomy } from '../src/types';

const require = createRequire(import.meta.url);
const { createPreviewServer } = require('../../tools/react-dev-api.cjs');
const taxonomy: Taxonomy = {
  departments: ['Гоо сайхан'],
  categories: ['Арчилгаа'],
  categoryDepartments: { Арчилгаа: 'Гоо сайхан' },
  badges: [],
};
const product: Product = {
  id: 1,
  title: 'Серум',
  category: 'Арчилгаа',
  productType: 'beauty',
  price: 10000,
  original: 12000,
  stock: 5,
  img: '/assets/test.webp',
  desc: 'Серум',
  showOnHome: true,
  sold: 2,
};
test('React product edits persist through the real admin API and appear in the public read projection', async (t) => {
  const { server } = await createPreviewServer({
    data: {
      products: [{ ...product, pointsRate: 2 }],
      taxonomy,
      settings: { shippingFee: '5000' },
      reviews: [],
      content: { slides: [] },
    },
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve) => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const admin = await fetch(origin + '/api/admin/state').then((r) => r.json());
  assert.equal(admin.identity.role, 'owner');
  assert.equal('pointsRate' in admin.data.products[0], false);
  const draft = draftFor(admin.data.products[0], taxonomy);
  draft.price = '11000';
  draft.brand = 'Nudema';
  draft.stock = '8';
  draft.stockEdited = true;
  const response = await fetch(origin + '/api/admin/store/products', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      value: mergeDraft(draft, admin.data.products, 1),
      productsBefore: admin.data.products,
    }),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.products[0].stock, 8);
  const publicState = await fetch(origin + '/api/storefront').then((r) => r.json());
  assert.equal(publicState.data.products[0].price, 11000);
  assert.equal(publicState.data.products[0].brand, 'Nudema');
  assert.equal(publicState.data.products[0].stock, 8);
  assert.equal(publicState.identity, undefined);
  assert.equal('pointsRate' in publicState.data.products[0], false);
  const invalid = await fetch(origin + '/api/admin/store/products', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      value: [{ ...body.products[0], price: 0 }],
      productsBefore: body.products,
    }),
  });
  assert.equal(invalid.status, 400);
  const unchanged = await fetch(origin + '/api/admin/state').then((r) => r.json());
  assert.equal(unchanged.identity.role, 'owner');
  assert.equal(unchanged.data.products[0].price, 11000);
});
test('preview route is opt-in, preserves defaults, and cannot replace the existing checkout', async () => {
  const { requestsReactUi, serveReactUi } = await import('../../functions/_react-ui.js');
  for (const route of ['/', '/search', '/product', '/admin', '/design-system']) {
    assert.equal(requestsReactUi(new Request('https://shop.invalid' + route + '?ui=react')), true);
    assert.equal(requestsReactUi(new Request('https://shop.invalid' + route)), false);
  }
  assert.equal(requestsReactUi(new Request('https://shop.invalid/checkout?ui=react')), false);
  let asset = '';
  const request = new Request('https://shop.invalid/product?id=1&ui=react');
  const response = await serveReactUi({
    request,
    env: {
      ASSETS: {
        fetch: async (req: Request) => {
          asset = req.url;
          return new Response('<div id="root"></div>');
        },
      },
    },
  });
  assert.equal(asset, 'https://shop.invalid/react-ui/');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Location'), '/product');
  assert.match(response.headers.get('Cache-Control')!, /no-cache/);
  assert.match(response.headers.get('X-Robots-Tag')!, /noindex/);
});
