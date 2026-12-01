import { useRef, useState } from 'react';
import { useCatalog } from '../lib/store';
import { productImage } from '../lib/catalog';
import { AppLink, EmptyState, Icon, Loading } from '../components/ui';
import { ProductCard } from '../components/ProductCard';

export default function Home() {
  const { products, taxonomy, content, remote } = useCatalog();
  const [slide, setSlide] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const slides = (content.slides || []).filter((s) => s.img || s.line1);
  const featured = products.filter((p) => p.showOnHome).slice(0, 8);
  const visible = featured.length ? featured : products.slice(0, 8);
  const best = [...products].sort((a, b) => (b.sold || 0) - (a.sold || 0)).slice(0, 4);
  const advance = (step: number) => {
    const element = track.current;
    if (!element) return;
    const card = element.firstElementChild as HTMLElement;
    const stride = card.clientWidth + parseFloat(getComputedStyle(element).gap || '0');
    const max = element.scrollWidth - element.clientWidth;
    let next = element.scrollLeft + step * stride;
    if (next > max + 1) next = 0;
    if (next < 0) next = max;
    element.scrollTo({ left: next, behavior: 'smooth' });
  };
  return (
    <div className="nu-home">
      <section className="nu-container nu-home-hero" aria-label="Онцлох санал">
        {slides.length ? (
          <>
            <div
              className={`nu-promotion-grid nu-promotion-grid--${Math.min(slides.length, 3)}`}
              ref={track}
              onScroll={() => {
                if (track.current)
                  setSlide(
                    Math.round(
                      track.current.scrollLeft /
                        ((track.current.firstElementChild as HTMLElement).clientWidth +
                          parseFloat(getComputedStyle(track.current).gap || '0')),
                    ),
                  );
              }}
            >
              {slides.map((item, index) => (
                <AppLink className="nu-promotion" key={item.id || index} to="/search">
                  {item.img ? (
                    <img
                      src={item.img}
                      alt=""
                      width="800"
                      height="800"
                      loading={index ? 'lazy' : 'eager'}
                      decoding="async"
                    />
                  ) : (
                    <div className="nu-promotion-placeholder">
                      <Icon name="box" size={100} />
                    </div>
                  )}
                  <div className="nu-promotion-shade" />
                  <div className="nu-promotion-copy">
                    <small>NUDEMA MONGOLIA</small>
                    <h1>{item.line1}</h1>
                    <p>{item.sub}</p>
                  </div>
                </AppLink>
              ))}
            </div>
            {slides.length > 1 ? (
              <div
                className={
                  'nu-promotion-controls ' +
                  (slides.length <= 3 ? 'nu-promotion-controls--short' : '')
                }
              >
                <span>
                  {slide + 1} / {slides.length}
                </span>
                <button aria-label="Өмнөх санал" onClick={() => advance(-1)}>
                  <Icon name="back" size={17} />
                </button>
                <button aria-label="Дараах санал" onClick={() => advance(1)}>
                  <Icon name="chevron" size={17} />
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <div className="nu-welcome">
            <span>NUDEMA MONGOLIA</span>
            <h1>
              Өдөр тутмын
              <br />
              сайхан сонголт.
            </h1>
            <p>Гоо сайхан, эрүүл мэнд, гэр ахуй — нэг дор.</p>
            <AppLink to="/search" className="nu-button nu-button--primary">
              Дэлгүүр үзэх <Icon name="chevron" size={17} />
            </AppLink>
          </div>
        )}
      </section>
      <nav className="nu-container nu-category-shortcuts" aria-label="Дээд бүлэг">
        {taxonomy.departments.map((name, index) => {
          const first = products.find((p) => taxonomy.categoryDepartments[p.category] === name);
          return (
            <AppLink key={name} to={'/search?department=' + encodeURIComponent(name)}>
              <span className={`nu-category-art nu-category-art--${index % 4}`}>
                {first ? (
                  <img src={productImage(first)} alt="" loading="lazy" decoding="async" />
                ) : (
                  <Icon name={['box', 'plus', 'home', 'grid'][index % 4]} size={31} />
                )}
              </span>
              <span>{name}</span>
            </AppLink>
          );
        })}
        <AppLink to="/search#departmentFilter">
          <span className="nu-category-art">
            <Icon name="grid" size={29} />
          </span>
          <span>Бүх ангилал</span>
        </AppLink>
      </nav>
      <section className="nu-container nu-section">
        <div className="nu-section-heading">
          <div>
            <h2>Танд санал болгох</h2>
            <p>Өдөр бүр хэрэглэх чанартай бүтээгдэхүүн</p>
          </div>
          <AppLink to="/search">
            Бүгдийг үзэх <Icon name="chevron" size={16} />
          </AppLink>
        </div>
        {!remote.ready && !products.length ? (
          remote.error ? (
            <EmptyState title="Мэдээлэл түр хугацаанд боломжгүй байна" />
          ) : (
            <Loading />
          )
        ) : visible.length ? (
          <div className="nu-product-grid">
            {visible.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <EmptyState title="Бүтээгдэхүүн хараахан нэмэгдээгүй байна" />
        )}
      </section>
      {best.length ? (
        <section className="nu-section nu-best-section">
          <div className="nu-container">
            <div className="nu-section-heading">
              <div>
                <h2>Хамгийн эрэлттэй</h2>
                <p>Таны дараагийн сонголт</p>
              </div>
              <AppLink to="/search">
                Бүгдийг үзэх <Icon name="chevron" size={16} />
              </AppLink>
            </div>
            <div className="nu-product-grid">
              {best.map((product, index) => (
                <div className="nu-ranked-card" key={product.id}>
                  <span className="nu-rank">{index + 1}</span>
                  <ProductCard product={product} />
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}
      <section className="nu-container nu-membership-section">
        <div className="nu-membership-card">
          <div className="nu-membership-icon">
            <Icon name="user" size={40} />
          </div>
          <div>
            <h2>Нэг бүртгэлээр захиалгаа хянаарай</h2>
            <p>Бүртгэл үнэгүй · Захиалгын мэдээллээ нэг дор</p>
          </div>
          <a href="/account" className="nu-button nu-button--primary">
            Миний хуудас <Icon name="chevron" size={17} />
          </a>
        </div>
      </section>
    </div>
  );
}
