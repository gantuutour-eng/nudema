export type Specification = { name: string; value: string };
export type DetailBlock = {
  id?: number | string;
  type: string;
  text?: string;
  img?: string;
  img2?: string;
  url?: string;
  align?: string;
};
export type Product = {
  id: number;
  title: string;
  category: string;
  cat?: string;
  productType: string;
  price: number;
  original: number;
  stock: number;
  sold?: number;
  img: string;
  images?: string[];
  detailImages?: string[];
  detailBlocks?: DetailBlock[];
  options?: { label: string; add: number }[];
  specifications?: Specification[];
  brand?: string;
  sku?: string;
  manufacturer?: string;
  country?: string;
  unit?: string;
  expiryDate?: string;
  desc?: string;
  badge?: string;
  rating?: number | string;
  count?: number | string;
  showOnHome?: boolean;
  shipping?: string;
  pointsRate?: number;
  [key: string]: unknown;
};
export type Taxonomy = {
  departments: string[];
  categories: string[];
  categoryDepartments: Record<string, string>;
  badges: string[];
  [key: string]: unknown;
};
export type Settings = {
  shopName?: string;
  phone?: string;
  email?: string;
  shippingFee?: string;
  freeThreshold?: string;
  [key: string]: unknown;
};
export type Identity = {
  email: string;
  name?: string;
  role: string;
  status: string;
  permissions?: string[];
};
export type RemoteStatus = {
  enabled: boolean;
  ready: boolean;
  syncing: boolean;
  error: string;
  errorStatus?: number;
  identity: Identity | null;
  saveState?: string;
  pendingWrites?: number;
  retryableWrites?: number;
};
export type Review = {
  id?: number;
  product: string;
  name: string;
  text: string;
  rating: number;
  hidden?: boolean;
  reply?: string;
};
export type Slide = { id?: number; img?: string; line1?: string; sub?: string };
export type Content = {
  slides?: Slide[];
  brandVideo?: string;
  [key: string]: unknown;
};
export type CatalogSnapshot = {
  products: Product[];
  taxonomy: Taxonomy;
  settings: Settings;
  content: Content;
  reviews: Review[];
  remote: RemoteStatus;
};
export type CartRow = { productId: number; qty: number; optionIndex: number };
export type Store = {
  read(name: string): unknown;
  subscribe(listener: (name?: string) => void): () => void;
  sync(): Promise<boolean>;
  saveProductsAsync(products: Product[]): Promise<boolean>;
  remoteStatus: RemoteStatus;
  localPreview: boolean;
  money(value: number): string;
  nextId(products: Product[]): number;
  delivery(
    amount: number,
    settings: Settings,
  ): { shipping: number; total: number; remaining: number; qualifies: boolean };
  uploadImage(
    file: Blob,
    filename: string,
    metadata: { profile: string; width: number; height: number },
  ): Promise<{ url: string }>;
  catalog: {
    normalizeTaxonomy(value: unknown): Taxonomy;
    filterProducts(
      products: Product[],
      taxonomy: Taxonomy,
      filters: { q?: string; department?: string; category?: string },
    ): Product[];
    saveAsync(taxonomy: Taxonomy, products: Product[]): Promise<boolean>;
    productInfo(product: Product): Specification[];
    validateProduct(
      form: Record<string, unknown>,
      products: Product[],
      id: number | null,
      taxonomy: Taxonomy,
    ): string;
    formFields(product: Partial<Product>, taxonomy: Taxonomy): Record<string, unknown>;
    productFields(form: Record<string, unknown>): Record<string, unknown>;
  };
};
declare global {
  interface Window {
    NudemaStore: Store;
    NudemaCart: {
      read(): CartRow[];
      add(id: number, qty: number, option: number): boolean;
      count(): number;
    };
  }
}
