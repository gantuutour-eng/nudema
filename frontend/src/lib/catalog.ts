import type { CartRow, DetailBlock, Identity, Product, Taxonomy } from '../types';

export const money = (value: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value) + '₮';
export const percentOff = (price: number, original: number) =>
  original > price && original > 0 ? Math.round((1 - price / original) * 100) : 0;
export const productImage = (p: Product) =>
  p.img ||
  p.images?.[0] ||
  '/assets/storefront/' +
    (p.productType === 'medical'
      ? 'medical'
      : p.productType === 'household'
        ? 'household'
        : 'care') +
    '.svg';
export const previewUrl = (href: string) => {
  const url = new URL(href, 'https://nudema.invalid');
  url.searchParams.set('ui', 'react');
  return url.pathname + url.search + url.hash;
};
export const canEditProducts = (identity: Identity | null) =>
  !!identity &&
  identity.status === 'active' &&
  (['owner', 'admin'].includes(identity.role) || !!identity.permissions?.includes('products'));
export const remainingStock = (product: Product, cart: CartRow[]) =>
  Math.max(
    0,
    Number(product.stock) -
      cart
        .filter((row) => Number(row.productId) === Number(product.id))
        .reduce((sum, row) => sum + row.qty, 0),
  );
export function videoEmbed(value = '') {
  const id =
    value.match(/(?:[?&]v=|youtu\.be\/|embed\/)([\w-]{11})/)?.[1] ||
    (/^[\w-]{11}$/.test(value) ? value : '');
  return id ? 'https://www.youtube-nocookie.com/embed/' + id + '?rel=0&playsinline=1' : '';
}
export function detailBlocks(product: Product): DetailBlock[] {
  const source: DetailBlock[] = product.detailBlocks?.length
    ? product.detailBlocks
    : (product.detailImages || []).map((img) => ({ type: 'image', img }));
  return source.filter(
    (block) =>
      block.type === 'divider' ||
      !!block.img ||
      !!block.img2 ||
      !!block.text?.trim() ||
      (block.type === 'video' && !!videoEmbed(block.url)),
  );
}
export function filterCatalog(
  products: Product[],
  taxonomy: Taxonomy,
  query: string,
  department: string,
  category: string,
) {
  const search = query.trim().toLocaleLowerCase();
  return products.filter(
    (p) =>
      (!department || taxonomy.categoryDepartments[p.category] === department) &&
      (!category || p.category === category) &&
      (!search ||
        [
          p.title,
          p.category,
          p.brand,
          p.sku,
          p.desc,
          p.badge,
          p.manufacturer,
          p.country,
          taxonomy.categoryDepartments[p.category],
          ...(p.specifications || []).flatMap((s) => [s.name, s.value]),
        ]
          .join(' ')
          .toLocaleLowerCase()
          .includes(search)),
  );
}
