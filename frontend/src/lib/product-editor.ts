import type { DetailBlock, Product, Specification, Taxonomy } from '../types';

export type ProductDraft = {
  title: string;
  department: string;
  category: string;
  productType: string;
  price: string;
  original: string;
  stock: string;
  sku: string;
  brand: string;
  manufacturer: string;
  country: string;
  unit: string;
  expiryDate: string;
  ingredients: string;
  badge: string;
  desc: string;
  shipping: string;
  pointsRate: string;
  showOnHome: boolean;
  stockEdited: boolean;
  images: string[];
  detailBlocks: DetailBlock[];
  options: { label: string; add: string }[];
  specifications: Specification[];
};
export function draftFor(product: Product | undefined, taxonomy: Taxonomy): ProductDraft {
  const p = product;
  const category = p?.category || taxonomy.categories[0] || '';
  return {
    title: p?.title || '',
    category,
    department: taxonomy.categoryDepartments[category] || taxonomy.departments[0] || '',
    productType: p?.productType || 'beauty',
    price: p ? String(p.price) : '',
    original: p?.original ? String(p.original) : '',
    stock: p ? String(p.stock) : '',
    sku: p?.sku || '',
    brand: p?.brand || '',
    manufacturer: p?.manufacturer || '',
    country: p?.country || '',
    unit: p?.unit || '',
    expiryDate: p?.expiryDate || '',
    ingredients: String(p?.ingredients || ''),
    badge: p?.badge || '',
    desc: p?.desc || '',
    shipping: p?.shipping || '',
    pointsRate: p?.pointsRate ? String(p.pointsRate) : '',
    showOnHome: p?.showOnHome ?? true,
    stockEdited: false,
    images: p?.images?.length ? [...p.images] : p?.img ? [p.img] : [],
    detailBlocks: structuredClone(
      p?.detailBlocks?.length
        ? p.detailBlocks
        : (p?.detailImages || []).map((img, index) => ({
            id: index + 1,
            type: 'image',
            img,
          })),
    ),
    options: (p?.options || []).map((o) => ({
      label: o.label,
      add: String(o.add || ''),
    })),
    specifications: structuredClone(p?.specifications || []),
  };
}
export function validateDraft(
  draft: ProductDraft,
  products: Product[],
  taxonomy: Taxonomy,
  id: number | null,
): string {
  if (!draft.title.trim()) return 'Бүтээгдэхүүний нэрийг оруулна уу.';
  if (
    !taxonomy.categories.includes(draft.category) ||
    taxonomy.categoryDepartments[draft.category] !== draft.department
  )
    return 'Бүлэг болон ангиллаа сонгоно уу.';
  if (!['beauty', 'medical', 'household', 'general'].includes(draft.productType))
    return 'Барааны төрлөө сонгоно уу.';
  const number = (value: string) => Number(value.replaceAll(',', ''));
  if (!draft.price.trim() || !Number.isSafeInteger(number(draft.price)) || number(draft.price) <= 0)
    return 'Зарах үнийг эерэг бүхэл тоогоор оруулна уу.';
  if (!draft.stock.trim() || !Number.isSafeInteger(number(draft.stock)) || number(draft.stock) < 0)
    return 'Нөөцийн тоог 0 буюу түүнээс их бүхэл тоогоор оруулна уу.';
  if (
    draft.original &&
    (!Number.isSafeInteger(number(draft.original)) || number(draft.original) < 0)
  )
    return 'Үндсэн үнийг 0 буюу түүнээс их бүхэл тоогоор оруулна уу.';
  if (
    draft.sku &&
    products.some(
      (p) =>
        p.id !== id && p.sku?.trim().toLocaleLowerCase() === draft.sku.trim().toLocaleLowerCase(),
    )
  )
    return 'SKU давхардсан байна. Өөр код оруулна уу.';
  if (
    draft.options.some((o) => o.add && (!Number.isSafeInteger(number(o.add)) || number(o.add) < 0))
  )
    return 'Сонголтын нэмэлт үнийг 0 буюу түүнээс их бүхэл тоогоор оруулна уу.';
  if (
    draft.pointsRate &&
    (!Number.isFinite(number(draft.pointsRate)) ||
      number(draft.pointsRate) < 0 ||
      number(draft.pointsRate) > 100)
  )
    return 'Урамшууллын хувь 0–100 байна.';
  return '';
}
export function mergeDraft(draft: ProductDraft, products: Product[], id: number | null): Product[] {
  const existing = products.find((p) => p.id === id);
  const num = (value: string) => Number(value.replaceAll(',', '')) || 0;
  const result: Product = {
    ...(existing || {
      id: Math.max(0, ...products.map((p) => Number(p.id))) + 1,
      rating: '0',
      count: '0',
      sold: 0,
    }),
    title: draft.title.trim(),
    category: draft.category,
    cat: draft.category,
    productType: draft.productType,
    price: num(draft.price),
    original: num(draft.original),
    stock: existing && !draft.stockEdited ? existing.stock : num(draft.stock),
    sku: draft.sku.trim(),
    brand: draft.brand.trim(),
    manufacturer: draft.manufacturer.trim(),
    country: draft.country.trim(),
    unit: draft.unit.trim(),
    expiryDate: draft.expiryDate,
    ingredients: draft.ingredients.trim(),
    badge: draft.badge.trim(),
    desc: draft.desc.trim(),
    shipping: draft.shipping.trim(),
    pointsRate: num(draft.pointsRate),
    showOnHome: draft.showOnHome,
    images: [...draft.images],
    img: draft.images[0] || '',
    detailBlocks: structuredClone(draft.detailBlocks),
    options: draft.options
      .filter((o) => o.label.trim())
      .map((o) => ({ label: o.label.trim(), add: num(o.add) })),
    specifications: draft.specifications
      .filter((s) => s.name.trim() && s.value.trim())
      .map((s) => ({ name: s.name.trim(), value: s.value.trim() })),
  };
  return existing ? products.map((p) => (p.id === id ? result : p)) : [result, ...products];
}
