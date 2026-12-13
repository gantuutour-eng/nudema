const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decodeWebp, preflight, apply } = require('./admin-bulk-detail.js');

const file = { name: '720x2.webp', base64: 'UklGRkoAAABXRUJQVlA4ID4AAABQBQCdASrQAgIAPpFIoUylpCMiIMgAsBIJaQoWoAE99G1DnGUA91N9G1DnGUA91N9GxAAA/v8nMAAAAAAAAA==' };
const row = (sku = '101') => ({ sku, pc: file, mobile: file });
const product = (sku = '101', id = '1') => ({ sku, id, title: 'Sample', block: { id: 3, index: 0, pc: '/old-pc', mobile: '/old-mobile' } });
const read = async () => {};
const auth = { email: 'editor@example.invalid' };
const oldPc = '/api/images/1734000000000-' + 'a'.repeat(32) + '.webp';
const oldMobile = '/api/images/1734000000000-' + 'b'.repeat(32) + '.webp';

test('valid WebP dims, minimum width, invalid signature and payload', () => {
  const actual = decodeWebp(file);
  assert.equal(actual.width, 720);
  assert.equal(actual.height, 2);
  assert.equal(actual.blob.type, 'image/webp');
  for (const invalid of [{ ...file, name: 'wrong.png' }, { ...file, base64: 'not base64' }, { ...file, base64: 'AA' + file.base64.slice(2) }]) {
    assert.throws(() => decodeWebp(invalid));
  }
  const narrow = Buffer.from(file.base64, 'base64'); narrow.writeUInt16LE(719, 26);
  assert.throws(() => decodeWebp({ ...file, base64: narrow.toString('base64') }), /720/);
});

test('preflight validates exact SKU, duplicate and missing image blocks, both files', async () => {
  const good = await preflight({ rows: [row()] }, [product()], read);
  assert.equal(good[0].title, 'Sample');
  assert.equal(good[0].pc.width, 720);
  for (const [rows, manifest] of [
    [[row('0101')], [product()]],
    [[row('101 ')], [product()]],
    [[row()], [product(), product('101', '2')]],
    [[row(), row()], [product()]],
    [[row()], [{ ...product(), block: null }]],
    [[{ ...row(), mobile: null }], [product()]],
  ]) assert.ok((await preflight({ rows }, manifest, read)).some(x => x.error));
});

test('apply uses two uploads followed by exact SKU PATCH and continues on ordinary failure', async () => {
  const manifest = [product(), product('102', '2'), product('103', '3')];
  const rows = await preflight({ rows: manifest.map(p => row(p.sku)) }, manifest, read);
  let calls = [], results = [];
  let uploads = 0;
  await apply(rows, (i, _text, ok) => results.push([i, ok]), {
    latest: async () => manifest, upload: async () => {
      calls.push('upload');
      if (++uploads === 3) throw new Error('selected stub failure');
      return '/image-' + uploads;
    }, request: async (_path, init) => {
      assert.equal(init.method, 'PATCH');
      const x = JSON.parse(init.body);
      calls.push(x.sku);
      assert.deepEqual(Object.keys(x), ['sku', 'id', 'expected', 'pc', 'mobile']);
      return { ok: true, ...x };
    },
  });
  assert.deepEqual(calls, ['upload', 'upload', '101', 'upload', 'upload', 'upload', '103']);
  assert.deepEqual(results, [[0, true], [1, false], [2, true]]);
});

test('stale or bad manifest does not upload any art', async () => {
  const [planned] = await preflight([row()], [product()], read);
  let uploads = 0, result;
  const io = { latest: async () => [{ ...product(), block: { ...product().block, mobile: '/changed' } }], upload: async () => { uploads++; } };
  await apply([planned], (_i, _text, ok) => { result = ok; }, io);
  assert.equal(uploads, 0); assert.equal(result, false);
  await assert.rejects(() => apply([{ ...planned, error: 'bad' }], () => {}, io));
});

test('403 stops later uploads and uncertain PATCH can be verified by readback', async () => {
  const manifest = [product(), product('102', '2')];
  const rows = await preflight(manifest.map(p => row(p.sku)), manifest, read);
  let uploads = 0;
  await apply(rows, () => {}, {
    latest: async () => manifest,
    upload: async () => { uploads++; return uploads === 1 ? oldPc : oldMobile; },
    request: async () => { throw Object.assign(new Error('expired'), { status: 403 }); },
  });
  assert.equal(uploads, 2);
  let latestCalls = 0, saved;
  uploads = 0;
  await apply([rows[0]], (_i, _text, ok) => { saved = ok; }, {
    latest: async () => ++latestCalls === 1 ? manifest : [{ ...manifest[0], block: { ...manifest[0].block, pc: oldPc, mobile: oldMobile } }],
    upload: async () => ++uploads === 1 ? oldPc : oldMobile,
    request: async () => { throw new Error('No response'); },
  });
  assert.equal(latestCalls, 2); assert.equal(saved, true);
});

test('server patch plan preserves latest stock, price and unrelated product and block data', async () => {
  const { planPatch, detailBlock } = await import('./functions/api/admin/detail-art.js');
  const original = { sku: '101', id: 1, title: 'Changed title', stock: 7, price: 24700, images: ['/cover'],
    detailBlocks: [{ type: 'text', text: 'Keep' }, { id: 3, type: 'image', img: '/previous-pc', mobileImg: '/previous-mobile', marker: 'keep' }] };
  const other = { sku: '102', id: 2, stock: 33, price: 44400 };
  const expected = detailBlock(original);
  const input = { sku: original.sku, id: '1', expected, pc: oldPc, mobile: oldMobile };
  const { next } = planPatch([original, other], input);
  assert.deepEqual(next[0], { ...original, detailBlocks: [original.detailBlocks[0], { ...original.detailBlocks[1], img: oldPc, mobileImg: oldMobile }] });
  assert.equal(next[1], other);
  assert.equal(planPatch([original, original], input).status, 409);
  assert.equal(planPatch([original], { ...input, expected: { ...expected, mobile: '/stale' } }).status, 409);
  assert.equal(planPatch([original], { ...input, id: 'other' }).status, 409);
});

test('authorized PATCH performs a compare-and-set and preserves a simultaneous stock change', async () => {
  const { onRequestPatch } = await import('./functions/api/admin/detail-art.js');
  let raw = JSON.stringify([{ sku: '101', id: 1, title: 'Example', stock: 7, price: 24200,
    detailBlocks: [{ id: 3, type: 'image', img: '/previous-pc', mobileImg: '/previous-mobile' }] }]);
  let writes = 0;
  const db = {
    batch: async () => [],
    prepare(sql) {
      return {
        first: async () => ({ value: raw }),
        bind(next, expected) {
          return { run: async () => {
            assert.match(sql, /WHERE name='products' AND value=\?/);
            if (++writes === 1) {
              const latest = JSON.parse(raw);
              latest[0].stock = 6;
              raw = JSON.stringify(latest);
            }
            if (expected !== raw) return { meta: { changes: 0 } };
            raw = next;
            return { meta: { changes: 1 } };
          } };
        },
      };
    },
  };
  const request = () => new Request('https://test.invalid/api/admin/detail-art', { method: 'PATCH', body: JSON.stringify({
    sku: '101', id: '1', expected: { index: 0, id: 3, pc: '/previous-pc', mobile: '/previous-mobile' }, pc: oldPc, mobile: oldMobile,
  }) });
  const env = { DB: db, IMAGES: { head: async () => ({ httpMetadata: { contentType: 'image/webp' },
    customMetadata: { profile: 'detail-v3', uploadedBy: auth.email } }) } };
  const bad = await onRequestPatch({ env, data: { admin: { ...auth, status: 'active', permissions: [] } }, request: request() });
  assert.equal(bad.status, 403);
  assert.equal(writes, 0);
  const good = await onRequestPatch({ env, data: { admin: { ...auth, role: 'owner', status: 'active' } }, request: request() });
  assert.equal(good.status, 200);
  assert.deepEqual(await good.json(), { ok: true, sku: '101', id: '1', pc: oldPc, mobile: oldMobile });
  assert.equal(writes, 2);
  const [final] = JSON.parse(raw);
  assert.equal(final.stock, 6);
  assert.equal(final.price, 24200);
  assert.equal(final.detailBlocks[0].img, oldPc);
});
