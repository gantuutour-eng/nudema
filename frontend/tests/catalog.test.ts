import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canEditProducts,
  detailBlocks,
  filterCatalog,
  previewUrl,
  remainingStock,
  videoEmbed,
} from '../src/lib/catalog';
import { draftFor, mergeDraft, validateDraft } from '../src/lib/product-editor';
import { imagePlan } from '../src/lib/images';
import type { Product, Taxonomy } from '../src/types';

const taxonomy: Taxonomy = {
  departments: ['Гоо сайхан', 'Гэр ахуй'],
  categories: ['Арчилгаа', 'Гал тогоо'],
  categoryDepartments: { Арчилгаа: 'Гоо сайхан', 'Гал тогоо': 'Гэр ахуй' },
  badges: [],
};
const product: Product = {
  id: 7,
  title: 'Nudema серум',
  category: 'Арчилгаа',
  productType: 'beauty',
  price: 65000,
  original: 100000,
  stock: 10,
  img: '/api/images/original.webp',
  brand: 'Nudema',
  sku: 'ND-7',
  rating: '4.9',
  count: '18',
  sold: 9,
  medicalLicense: 'existing-metadata',
  specifications: [{ name: 'Хэмжээ', value: '30 мл' }],
  detailBlocks: [{ id: 1, type: 'image', img: '/api/images/detail.webp' }],
};

test('preview navigation preserves product/filter query and hash', () => {
  assert.equal(previewUrl('/product?id=7'), '/product?id=7&ui=react');
  const result = new URL(
    previewUrl('/search?department=home&q=soap#departmentFilter'),
    'https://shop.invalid',
  );
  assert.equal(result.searchParams.get('department'), 'home');
  assert.equal(result.searchParams.get('q'), 'soap');
  assert.equal(result.searchParams.get('ui'), 'react');
  assert.equal(result.hash, '#departmentFilter');
});
test('catalog filters combine department, category and real searchable metadata', () => {
  const products = [
    product,
    {
      ...product,
      id: 8,
      title: 'Таваг',
      brand: 'Other',
      sku: 'OTHER',
      category: 'Гал тогоо',
    },
  ];
  assert.deepEqual(
    filterCatalog(products, taxonomy, 'nd-7', 'Гоо сайхан', 'Арчилгаа').map((p) => p.id),
    [7],
  );
  assert.equal(filterCatalog(products, taxonomy, '30 мл', 'Гоо сайхан', '').length, 1);
  assert.equal(filterCatalog(products, taxonomy, 'ND-7', 'Гэр ахуй', '').length, 0);
});
test('cart stock is shared across options, including existing legacy rows', () => {
  assert.equal(
    remainingStock(product, [
      { productId: 7, qty: 3, optionIndex: 0 },
      { productId: 7, qty: 4, optionIndex: 1 },
      { productId: 8, qty: 20, optionIndex: 0 },
    ]),
    3,
  );
  assert.equal(remainingStock(product, [{ productId: 7, qty: 11, optionIndex: 0 }]), 0);
});
test('editing price preserves current stock, sales and metadata from the latest server snapshot', () => {
  const draft = draftFor(product, taxonomy);
  draft.price = '66,000';
  const changed = mergeDraft(draft, [{ ...product, stock: 8, sold: 11 }], 7)[0];
  assert.equal(changed.price, 66000);
  assert.equal(changed.stock, 8);
  assert.equal(changed.sold, 11);
  assert.equal(changed.rating, '4.9');
  assert.equal(changed.medicalLicense, 'existing-metadata');
  assert.deepEqual(changed.detailBlocks, product.detailBlocks);
  assert.equal(product.price, 65000);
});
test('explicit stock edits are intentional and new products have distinct IDs without invented reviews', () => {
  const draft = draftFor(product, taxonomy);
  draft.stock = '12';
  draft.stockEdited = true;
  assert.equal(mergeDraft(draft, [product], 7)[0].stock, 12);
  const created = mergeDraft(draft, [product], null)[0];
  assert.equal(created.id, 8);
  assert.equal(created.count, '0');
  assert.equal(created.rating, '0');
  assert.equal(created.sold, 0);
});
test('product draft rejects missing categories, invalid prices, fractional stock and duplicate SKU', () => {
  const draft = draftFor(product, taxonomy);
  assert.equal(validateDraft(draft, [product], taxonomy, 7), '');
  for (const patch of [
    { category: 'Missing' },
    { price: '0' },
    { price: '1.5' },
    { stock: '-1' },
    { stock: '1.5' },
    { pointsRate: '101' },
  ])
    assert.notEqual(
      validateDraft({ ...draft, ...patch }, [product], taxonomy, 7),
      '',
      JSON.stringify(patch),
    );
  assert.notEqual(validateDraft({ ...draft, sku: ' nd-7 ' }, [product], taxonomy, null), '');
});
test('legacy details remain readable and only supported YouTube embeds are rendered', () => {
  assert.deepEqual(
    detailBlocks({
      ...product,
      detailBlocks: [],
      detailImages: ['/legacy.webp'],
    }),
    [{ type: 'image', img: '/legacy.webp' }],
  );
  assert.equal(
    detailBlocks({
      ...product,
      detailBlocks: [{ type: 'text', text: '   ' }, { type: 'divider' }],
    }).length,
    1,
  );
  assert.match(
    videoEmbed('https://youtu.be/dQw4w9WgXcQ'),
    /^https:\/\/www.youtube-nocookie.com\/embed\/dQw4w9WgXcQ/,
  );
  assert.equal(videoEmbed('javascript:alert(1)'), '');
});
test('same admin permission contract gates products and inactive accounts', () => {
  assert.equal(
    canEditProducts({
      email: 'owner@example.invalid',
      role: 'owner',
      status: 'active',
    }),
    true,
  );
  assert.equal(
    canEditProducts({
      email: 'operator@example.invalid',
      role: 'operator',
      status: 'active',
      permissions: ['products'],
    }),
    true,
  );
  assert.equal(
    canEditProducts({
      email: 'operator@example.invalid',
      role: 'operator',
      status: 'active',
      permissions: ['orders'],
    }),
    false,
  );
  assert.equal(
    canEditProducts({
      email: 'owner@example.invalid',
      role: 'owner',
      status: 'revoked',
      permissions: ['products'],
    }),
    false,
  );
  assert.equal(canEditProducts(null), false);
});
test('WebP resize profiles retain the established gallery/detail quality and pixel limits', () => {
  assert.deepEqual(imagePlan(4000, 3000, false), {
    width: 1600,
    height: 1200,
    quality: 0.82,
  });
  assert.deepEqual(imagePlan(3000, 12000, true), {
    width: 2000,
    height: 8000,
    quality: 0.96,
  });
  assert.deepEqual(imagePlan(800, 600, false), {
    width: 800,
    height: 600,
    quality: 0.82,
  });
  const long = imagePlan(2000, 30000, true);
  assert.ok(long.width * long.height <= 32000000 + 30000);
  assert.ok(long.height <= 30000);
});
