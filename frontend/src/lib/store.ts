import { useSyncExternalStore } from 'react';
import type {
  CatalogSnapshot,
  CartRow,
  Content,
  Product,
  Review,
  Settings,
  Taxonomy,
} from '../types';

const store = window.NudemaStore;
let snapshot: CatalogSnapshot;
const listeners = new Set<() => void>();
function update() {
  snapshot = {
    products: store.read('products') as Product[],
    taxonomy: store.catalog.normalizeTaxonomy(store.read('taxonomy')),
    settings: store.read('settings') as Settings,
    content: store.read('content') as Content,
    reviews: store.read('reviews') as Review[],
    remote: { ...store.remoteStatus },
  };
  listeners.forEach((listener) => listener());
}
update();
store.subscribe(update);
['nudema:remote', 'nudema:remote-error', 'nudema:save-state'].forEach((event) =>
  window.addEventListener(event, update),
);
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const useCatalog = () => useSyncExternalStore(subscribe, () => snapshot);
export async function refreshCatalog() {
  const ok = await store.sync();
  update();
  return ok;
}

let cart: CartRow[] = window.NudemaCart.read();
const cartListeners = new Set<() => void>();
const updateCart = () => {
  cart = window.NudemaCart.read();
  cartListeners.forEach((listener) => listener());
};
window.addEventListener('nudema:cart-change', updateCart);
window.addEventListener('storage', (event) => {
  if (event.key === 'nudema_cart_v1') updateCart();
});
export const useCart = () =>
  useSyncExternalStore(
    (listener) => {
      cartListeners.add(listener);
      return () => {
        cartListeners.delete(listener);
      };
    },
    () => cart,
  );
export function addToCart(id: number, qty: number, option: number) {
  const ok = window.NudemaCart.add(id, qty, option);
  updateCart();
  return ok;
}
