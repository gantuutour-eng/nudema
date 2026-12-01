import type { Product } from '../types';
import { money, percentOff, productImage, remainingStock } from '../lib/catalog';
import { addToCart, useCart } from '../lib/store';
import { AppLink, Icon, useToast } from './ui';

export function ProductCard({ product }: { product: Product }) {
  const cart = useCart();
  const toast = useToast();
  const discount = percentOff(product.price, product.original);
  const reviewCount = Number(String(product.count || 0).replaceAll(',', ''));
  const stock = remainingStock(product, cart);
  return (
    <article className="nu-product-card">
      <div className="nu-card-visual">
        <AppLink to={'/product?id=' + product.id} className="nu-card-image">
          <img
            src={productImage(product)}
            alt={product.title}
            width="500"
            height="500"
            loading="lazy"
            decoding="async"
          />
          {product.badge ? <span className="nu-product-badge">{product.badge}</span> : null}
          {product.stock <= 0 ? <span className="nu-sold-out">Дууссан</span> : null}
        </AppLink>
        <button
          className="nu-card-cart"
          aria-label={product.title + ' — сагсанд нэмэх'}
          disabled={!stock}
          onClick={() =>
            toast(
              addToCart(product.id, 1, 0)
                ? 'Сагсанд нэмлээ'
                : 'Сагсанд нэмж чадсангүй. Дахин оролдоно уу.',
            )
          }
        >
          <Icon name="bag" size={20} />
        </button>
      </div>
      <div className="nu-card-info">
        {product.brand ? <span className="nu-card-brand">{product.brand}</span> : null}
        <AppLink className="nu-card-title" to={'/product?id=' + product.id}>
          {product.title}
        </AppLink>
        <div className="nu-card-price">
          {discount ? <span className="nu-discount">{discount}%</span> : null}
          <strong>{money(product.price)}</strong>
        </div>
        {reviewCount > 0 ? (
          <p className="nu-card-rating">
            <span>★ {product.rating}</span> Сэтгэгдэл {reviewCount.toLocaleString('en-US')}
          </p>
        ) : null}
        {product.shipping ? <span className="nu-card-shipping">{product.shipping}</span> : null}
      </div>
    </article>
  );
}
