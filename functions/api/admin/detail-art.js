import { canAdmin } from '../../_admin-auth.js';
import { dbFrom, ensureSchema, error, json } from '../../_lib.js';
import { readCatalog } from '../../_inventory.js';

const imageKey = value => typeof value === 'string' && value.match(/^\/api\/images\/(\d{13}-[a-f0-9]{32}\.webp)$/i)?.[1];
const exactSku = value => typeof value === 'string' && value.length > 0 && value.length <= 100 && value === value.trim();

export function detailBlock(product) {
  const blocks = product?.detailBlocks;
  if (!Array.isArray(blocks)) return null;
  const plain = blocks.map((b, index) => ({ b, index })).filter(({ b }) => b?.type === 'image');
  if (plain.length !== 1 || typeof plain[0].b.img !== 'string' || !plain[0].b.img) return null;
  const { b, index } = plain[0];
  return { index, id: b.id ?? null, pc: b.img, mobile: b.mobileImg || '' };
}

export function planPatch(products, input) {
  const matches = products.map((p, index) => ({ p, index })).filter(({ p }) => p.sku === input.sku);
  if (matches.length !== 1 || String(matches[0].p.id) !== input.id) {
    return { error: 'SKU таараагүй эсвэл давхардсан байна.', status: 409 };
  }
  const { p, index } = matches[0];
  const block = detailBlock(p);
  if (!block || block.index !== input.expected.index || block.id !== input.expected.id ||
      block.pc !== input.expected.pc || block.mobile !== input.expected.mobile) {
    return { error: 'Дэлгэрэнгүй зураг өөрчлөгдсөн байна. JSON-оо дахин шалгана уу.', status: 409 };
  }
  const detailBlocks = p.detailBlocks.map((b, i) => i === block.index ? { ...b, img: input.pc, mobileImg: input.mobile } : b);
  return { next: products.map((product, i) => i === index ? { ...p, detailBlocks } : product) };
}

// Only the catalog manifest is returned, not the order data or inventory.
export async function onRequestGet(context) {
  if (!canAdmin(context.data.admin, 'products')) return error('Энэ үйлдлийг хийх эрхгүй.', 403);
  try {
    const db = dbFrom(context);
    await ensureSchema(db);
    const { products } = await readCatalog(db);
    return json({ products: products.filter(p => exactSku(p.sku)).map(p => ({
      id: String(p.id), sku: p.sku, title: p.title, block: detailBlock(p),
    })) }, 200, { 'Cache-Control': 'no-store' });
  } catch {
    return error('Бүтээгдэхүүний жагсаалтыг ачаалж чадсангүй.', 503);
  }
}

export async function onRequestPatch(context) {
  if (!canAdmin(context.data.admin, 'products')) return error('Энэ үйлдлийг хийх эрхгүй.', 403);
  let input;
  try {
    const raw = await context.request.text();
    if (raw.length > 8192) return error('Request is too large.', 413);
    input = JSON.parse(raw);
  } catch { return error('Invalid JSON.'); }
  const ex = input?.expected;
  const pcKey = imageKey(input?.pc), mobileKey = imageKey(input?.mobile);
  if (!exactSku(input?.sku) || typeof input?.id !== 'string' || !input.id || input.id.length > 100 ||
      !ex || !Number.isSafeInteger(ex.index) || ex.index < 0 ||
      !(ex.id === null || typeof ex.id === 'string' || Number.isSafeInteger(ex.id)) ||
      typeof ex.pc !== 'string' || typeof ex.mobile !== 'string' || !pcKey || !mobileKey || pcKey === mobileKey) {
    return error('SKU, одоогийн блок болон хоёр WebP зураг шаардлагатай.');
  }
  try {
    const bucket = context.env.IMAGES;
    if (!bucket) return error('Image storage is temporarily unavailable.', 503);
    const [pc, mobile] = await Promise.all([bucket.head(pcKey), bucket.head(mobileKey)]);
    const valid = obj => obj?.httpMetadata?.contentType === 'image/webp' &&
      obj?.customMetadata?.profile === 'detail-v3' &&
      obj?.customMetadata?.uploadedBy === context.data.admin.email;
    if (!valid(pc) || !valid(mobile)) return error('Энэ админы байршуулсан хоёр дэлгэрэнгүй зураг олдсонгүй.', 409);
    const db = dbFrom(context);
    await ensureSchema(db);
    // Retry only if an unrelated concurrent catalog write changed the snapshot.
    // planPatch always rechecks the SKU, product id and original detail art.
    for (let n = 0; n < 3; n++) {
      const snapshot = await readCatalog(db);
      const plan = planPatch(snapshot.products, input);
      if (plan.error) return error(plan.error, plan.status);
      const result = await db.prepare("UPDATE app_state SET value=?,updated_at=datetime('now') WHERE name='products' AND value=?")
        .bind(JSON.stringify(plan.next), snapshot.raw).run();
      if (result.meta.changes === 1) {
        return json({ ok: true, sku: input.sku, id: input.id, pc: input.pc, mobile: input.mobile });
      }
    }
    return error('Жагсаалт өөрчлөгдсөн байна. Файлаа дахин шалгана уу.', 409);
  } catch {
    return error('Дэлгэрэнгүй зургийг хадгалж чадсангүй.', 503);
  }
}
