import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { DetailBlock, Product as ProductType } from '../types';
import { addToCart, refreshCatalog, useCart, useCatalog } from '../lib/store';
import {
  detailBlocks,
  money,
  percentOff,
  productImage,
  remainingStock,
  videoEmbed,
} from '../lib/catalog';
import { AppLink, Button, EmptyState, Icon, Loading, Notice, useToast } from '../components/ui';
import { ProductCard } from '../components/ProductCard';

function Detail({ block }: { block: DetailBlock }) {
  const image = (src?: string) =>
    src ? (
      <img src={src} alt="Бүтээгдэхүүний дэлгэрэнгүй зураг" loading="lazy" decoding="async" />
    ) : null;
  const text = (
    <p className={block.align === 'center' ? 'nu-detail-text is-centered' : 'nu-detail-text'}>
      {block.text}
    </p>
  );
  if (block.type === 'divider') return <hr className="nu-detail-divider" />;
  if (block.type === 'text') return text;
  if (block.type === 'video')
    return videoEmbed(block.url) ? (
      <iframe
        className="nu-detail-video"
        src={videoEmbed(block.url)}
        title="Бүтээгдэхүүний видео"
        loading="lazy"
        allowFullScreen
      />
    ) : null;
  if (block.type === 'twoImages')
    return (
      <div className="nu-detail-split">
        {image(block.img)}
        {image(block.img2)}
      </div>
    );
  if (block.type === 'imageText' || block.type === 'textImage')
    return (
      <div className="nu-detail-split">
        {block.type === 'textImage' ? (
          <>
            {text}
            {image(block.img)}
          </>
        ) : (
          <>
            {image(block.img)}
            {text}
          </>
        )}
      </div>
    );
  return image(block.img);
}
function ProductScreen({ product }: { product: ProductType }) {
  const { products, taxonomy, settings, reviews } = useCatalog();
  const cart = useCart(),
    toast = useToast();
  const [image, setImage] = useState(0),
    [option, setOption] = useState(0),
    [quantity, setQuantity] = useState(1);
  const [tab, setTab] = useState('detail'),
    [visible, setVisible] = useState(3);
  const gallery = product.images?.length ? product.images : [productImage(product)];
  const blocks = detailBlocks(product),
    options = product.options?.filter((o) => o.label) || [];
  const optionIndex = Math.min(option, Math.max(0, options.length - 1));
  const unit = product.price + (Number(options[optionIndex]?.add) || 0);
  const original =
    product.original > product.price
      ? product.original + (Number(options[optionIndex]?.add) || 0)
      : 0;
  const available = remainingStock(product, cart),
    qty = Math.min(quantity, Math.max(1, available));
  const shipping = window.NudemaStore.delivery(unit * qty, settings);
  const tokens = product.title
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 3);
  const matched = reviews.filter(
    (r) => !r.hidden && tokens.some((t) => r.product.toLocaleLowerCase().includes(t)),
  );
  const department = taxonomy.categoryDepartments[product.category] || '';
  const reviewCount = Number(String(product.count || 0).replaceAll(',', ''));
  const discount = percentOff(unit, original);
  useEffect(() => {
    const previousTitle = document.title;
    document.title = product.title + ' · Nudema';
    try {
      const ids: string[] = JSON.parse(localStorage.getItem('nudema_recent_products') || '[]');
      localStorage.setItem(
        'nudema_recent_products',
        JSON.stringify(
          [String(product.id), ...ids.filter((id) => id !== String(product.id))].slice(0, 8),
        ),
      );
    } catch {
      /* Browsing remains available when storage is unavailable. */
    }
    return () => {
      document.title = previousTitle;
    };
  }, [product.id, product.title]);
  function add(buy = false) {
    if (!available) return;
    if (!addToCart(product.id, qty, optionIndex)) {
      toast('Сагсанд нэмж чадсангүй. Дахин оролдоно уу.');
      return;
    }
    if (buy) window.location.assign('/checkout');
    else toast('Сагсанд нэмлээ');
  }
  return (
    <div className="nu-product-page">
      <div className="nu-container nu-breadcrumb">
        <AppLink to="/">Нүүр</AppLink>
        <Icon name="chevron" size={12} />
        <AppLink to={'/search?department=' + encodeURIComponent(department)}>{department}</AppLink>
        <Icon name="chevron" size={12} />
        <AppLink to={'/search?category=' + encodeURIComponent(product.category)}>
          {product.category}
        </AppLink>
      </div>
      <section className="nu-container nu-product-overview">
        <div className="nu-gallery">
          <div className="nu-thumbnails">
            {gallery.map((src, index) => (
              <button
                key={src + index}
                onClick={() => setImage(index)}
                aria-label={'Зураг ' + (index + 1)}
                aria-pressed={image === index}
              >
                <img src={src} alt="" width="64" height="64" loading="lazy" />
              </button>
            ))}
          </div>
          <div className="nu-main-image">
            <img
              src={gallery[Math.min(image, gallery.length - 1)]}
              alt={product.title}
              width="1024"
              height="1024"
              decoding="async"
            />
            <span className="nu-gallery-counter">
              {image + 1} / {gallery.length}
            </span>
          </div>
        </div>
        <div className="nu-product-info">
          <AppLink
            className="nu-product-brand"
            to={product.brand ? '/search?q=' + encodeURIComponent(product.brand) : '/search'}
          >
            {product.brand || 'Nudema Mongolia'}
            <Icon name="chevron" size={14} />
          </AppLink>
          <h1>{product.title}</h1>
          {reviewCount > 0 ? (
            <button
              className="nu-rating-link"
              onClick={() => {
                setTab('reviews');
                document.getElementById('product-info')?.scrollIntoView({ behavior: 'smooth' });
              }}
            >
              ★ {product.rating} <span>Сэтгэгдэл {reviewCount.toLocaleString('en-US')}</span>
            </button>
          ) : null}
          <div className="nu-price-block">
            {discount ? (
              <div className="nu-original-price">
                {discount}% <s>{money(original)}</s>
              </div>
            ) : null}
            <div className="nu-product-price">
              {money(unit)}
              {product.badge ? <span>{product.badge}</span> : null}
            </div>
            {discount ? (
              <p className="nu-saving">
                Хэмнэлт <strong>{money(original - unit)}</strong>
              </p>
            ) : null}
          </div>
          <dl className="nu-delivery-info">
            <div>
              <dt>Хүргэлт</dt>
              <dd>
                <strong>{shipping.shipping > 0 ? money(shipping.shipping) : 'Үнэгүй'}</strong>
                {shipping.remaining > 0 ? (
                  <span>{money(shipping.remaining)} нэмбэл хүргэлт үнэгүй</span>
                ) : null}
                {product.shipping ? <span>{product.shipping}</span> : null}
              </dd>
            </div>
            <div>
              <dt>Нөөц</dt>
              <dd className={product.stock > 0 ? 'nu-in-stock' : 'nu-out-of-stock'}>
                {product.stock > 0
                  ? Number(product.stock).toLocaleString('en-US') + ' ' + (product.unit || 'ширхэг')
                  : 'Дууссан'}
              </dd>
            </div>
          </dl>
          <div className="nu-delivery-note">
            <Icon name="truck" size={20} />
            <span>Хүргэлтийн хаяг, төлбөрийг захиалгын хуудсанд баталгаажуулна.</span>
          </div>
          {options.length ? (
            <label className="nu-option-label">
              Сонголт
              <select
                className="nu-input"
                value={optionIndex}
                onChange={(event) => setOption(Number(event.target.value))}
              >
                {options.map((item, index) => (
                  <option key={index} value={index}>
                    {item.label}
                    {item.add ? ' (+' + money(item.add) + ')' : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="nu-quantity-panel">
            <span>{options[optionIndex]?.label || 'Тоо ширхэг'}</span>
            <div className="nu-quantity-controls">
              <button
                aria-label="Тоо ширхэг хасах"
                disabled={qty <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              >
                <Icon name="minus" size={14} />
              </button>
              <output aria-label="Тоо ширхэг">{qty}</output>
              <button
                aria-label="Тоо ширхэг нэмэх"
                disabled={qty >= available}
                onClick={() => setQuantity((q) => Math.min(available, q + 1))}
              >
                <Icon name="plus" size={14} />
              </button>
            </div>
          </div>
          <div className="nu-product-total">
            <span>Барааны дүн</span>
            <strong>{money(unit * qty)}</strong>
          </div>
          {!available && product.stock > 0 ? (
            <p className="nu-hint">Энэ бүтээгдэхүүний боломжит нөөц сагсанд байна.</p>
          ) : null}
          <div className="nu-purchase-bar">
            <Button variant="secondary" disabled={!available} onClick={() => add()}>
              <Icon name="bag" size={20} />
              <span>Сагсанд нэмэх</span>
            </Button>
            <Button disabled={!available} onClick={() => add(true)}>
              {product.stock > 0 ? 'Худалдан авах' : 'Дууссан'}
            </Button>
          </div>
        </div>
      </section>
      <section id="product-info" className="nu-product-detail-section">
        <div
          className="nu-product-tabs"
          role="tablist"
          aria-label="Бүтээгдэхүүний мэдээлэл"
          onKeyDown={(event) => {
            const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
            if (!keys.includes(event.key)) return;
            const tabs = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
            );
            const current = tabs.indexOf(event.target as HTMLButtonElement);
            const next =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? tabs.length - 1
                  : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
            event.preventDefault();
            tabs[next].focus();
            tabs[next].click();
          }}
        >
          <button
            role="tab"
            aria-selected={tab === 'detail'}
            tabIndex={tab === 'detail' ? 0 : -1}
            aria-controls="nu-detail-panel"
            id="nu-tab-detail"
            onClick={() => setTab('detail')}
          >
            Бүтээгдэхүүний мэдээлэл
          </button>
          <button
            role="tab"
            aria-selected={tab === 'reviews'}
            tabIndex={tab === 'reviews' ? 0 : -1}
            aria-controls="nu-review-panel"
            id="nu-tab-reviews"
            onClick={() => setTab('reviews')}
          >
            Сэтгэгдэл {matched.length}
          </button>
          <button
            role="tab"
            aria-selected={tab === 'delivery'}
            tabIndex={tab === 'delivery' ? 0 : -1}
            aria-controls="nu-delivery-panel"
            id="nu-tab-delivery"
            onClick={() => setTab('delivery')}
          >
            Хүргэлт
          </button>
        </div>
        <div className="nu-container nu-product-detail-content">
          {tab === 'detail' ? (
            <div role="tabpanel" id="nu-detail-panel" aria-labelledby="nu-tab-detail">
              {product.desc ? <p className="nu-product-description">{product.desc}</p> : null}
              {blocks.slice(0, visible).map((block, index) => (
                <div className="nu-detail-block" key={block.id || index}>
                  <Detail block={block} />
                </div>
              ))}
              {blocks.length > visible ? (
                <Button
                  className="nu-more-details"
                  variant="secondary"
                  onClick={() => setVisible((v) => v + 3)}
                >
                  Дэлгэрэнгүйг үргэлжлүүлэн үзэх ({blocks.length - visible})
                  <Icon name="chevron" size={16} />
                </Button>
              ) : null}
              <table className="nu-specification-table">
                <caption>Бүтээгдэхүүний мэдээлэл</caption>
                <tbody>
                  {window.NudemaStore.catalog.productInfo(product).map((item, index) => (
                    <tr key={item.name + index}>
                      <th scope="row">{item.name}</th>
                      <td>{item.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : tab === 'reviews' ? (
            <div role="tabpanel" id="nu-review-panel" aria-labelledby="nu-tab-reviews">
              <h2>
                Сэтгэгдэл <span className="nu-blue">{matched.length}</span>
              </h2>
              {matched.length ? (
                matched.map((review, index) => (
                  <article className="nu-review" key={review.id || index}>
                    <strong>{review.name}</strong>
                    <span className="nu-review-stars">
                      {'★'.repeat(Number(review.rating) || 5)}
                    </span>
                    <p>{review.text}</p>
                    {review.reply ? <blockquote>{review.reply}</blockquote> : null}
                  </article>
                ))
              ) : (
                <EmptyState title="Сэтгэгдэл хараахан алга байна" />
              )}
            </div>
          ) : (
            <div role="tabpanel" id="nu-delivery-panel" aria-labelledby="nu-tab-delivery">
              <h2>Хүргэлтийн мэдээлэл</h2>
              <p className="nu-detail-text">
                {product.shipping ||
                  'Хүргэлтийн хаяг болон төлбөрөө захиалгын хуудсанд шалгана уу.'}
              </p>
              <p className="nu-detail-text">
                Хүргэлтийн төлбөр: {shipping.shipping > 0 ? money(shipping.shipping) : 'Үнэгүй'}
              </p>
              <a href="/terms" className="nu-text-link">
                Үйлчилгээний нөхцөл
              </a>
            </div>
          )}
        </div>
      </section>
      {products.length > 1 ? (
        <section className="nu-container nu-section">
          <div className="nu-section-heading">
            <h2>Танд бас таалагдаж магадгүй</h2>
            <AppLink to="/search">
              Бүгдийг үзэх <Icon name="chevron" size={15} />
            </AppLink>
          </div>
          <div className="nu-product-grid">
            {products
              .filter((p) => p.id !== product.id)
              .slice(0, 4)
              .map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
export default function Product() {
  const { products, remote } = useCatalog();
  const [params] = useSearchParams();
  const id = params.get('id');
  const product = id ? products.find((item) => String(item.id) === id) : products[0];
  if (!product && !remote.ready)
    return remote.error ? (
      <div className="nu-container nu-section">
        <Notice tone="error">Бүтээгдэхүүнийг ачаалж чадсангүй.</Notice>
        <Button variant="secondary" onClick={refreshCatalog}>
          Дахин оролдох
        </Button>
      </div>
    ) : (
      <Loading label="Бүтээгдэхүүнийг ачаалж байна…" />
    );
  if (!product)
    return (
      <EmptyState
        title="Бүтээгдэхүүн олдсонгүй"
        action={
          <AppLink to="/search" className="nu-button nu-button--primary">
            Дэлгүүр үзэх
          </AppLink>
        }
      >
        Хаягаа шалгах эсвэл бусад бүтээгдэхүүнийг үзнэ үү.
      </EmptyState>
    );
  return <ProductScreen key={product.id} product={product} />;
}
