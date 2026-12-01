import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useCart, useCatalog } from '../lib/store';
import { previewUrl } from '../lib/catalog';
import { AppLink, Drawer, Icon } from './ui';

export function StorefrontLayout() {
  const { taxonomy, settings } = useCatalog();
  const cart = useCart();
  const location = useLocation();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(location.hash === '#departmentFilter');
  const [query, setQuery] = useState('');
  const home = location.pathname === '/';
  const product = location.pathname === '/product';
  const productId = product ? new URLSearchParams(location.search).get('id') : '';
  const count = cart.reduce((sum, row) => sum + row.qty, 0);
  useEffect(() => {
    setMenu(location.hash === '#departmentFilter');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.pathname, productId, location.hash]);
  const closeMenu = () => {
    setMenu(false);
    if (location.hash) navigate(location.pathname + location.search, { replace: true });
  };
  const [department, setDepartment] = useState('');
  const selected = new URLSearchParams(location.search).get('department') || '';
  return (
    <div className={`nu-storefront ${product ? 'nu-storefront--product' : ''}`}>
      <div className="nu-preview-strip">
        <span>NUDEMA MONGOLIA</span>
        <AppLink to="/design-system">
          Дизайн систем <Icon name="chevron" size={12} />
        </AppLink>
      </div>
      <header className="nu-header">
        <div className="nu-header-inner">
          <button
            className="nu-icon-button nu-mobile-only"
            aria-label="Ангиллын цэс нээх"
            onClick={() => setMenu(true)}
          >
            <Icon name="menu" />
          </button>
          <AppLink to="/" className="nu-logo" aria-label="Nudema нүүр">
            <img
              src="/assets/brand/nudema-logo.svg"
              alt="Nudema Mongolia"
              width="140"
              height="56"
            />
          </AppLink>
          <nav className="nu-header-links" aria-label="Үндсэн цэс">
            <AppLink to="/" className={home ? 'is-active' : ''}>
              Нүүр
            </AppLink>
            <AppLink to="/search" className={!home ? 'is-active' : ''}>
              Дэлгүүр
            </AppLink>
          </nav>
          {home ? (
            <form
              className="nu-header-search"
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                navigate(previewUrl('/search?q=' + encodeURIComponent(query)));
              }}
            >
              <Icon name="search" size={20} />
              <input
                aria-label="Бүтээгдэхүүн хайх"
                placeholder="Бүтээгдэхүүн, брэнд хайх"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </form>
          ) : (
            <span className="nu-header-spacer" />
          )}
          <div className="nu-header-actions">
            <AppLink
              to="/search"
              className={home ? 'nu-icon-button nu-mobile-only' : 'nu-icon-button'}
              aria-label="Хайх"
            >
              <Icon name="search" />
            </AppLink>
            <a href="/cart" className="nu-icon-button nu-cart-link" aria-label={`Сагс (${count})`}>
              <Icon name="bag" />
              {count ? <span className="nu-cart-count">{count > 99 ? '99+' : count}</span> : null}
            </a>
            <a href="/account" className="nu-desktop-account">
              Миний хуудас
            </a>
            <a className="nu-desktop-account nu-support-link" href="mailto:help@nudema.mn">
              Тусламж
            </a>
          </div>
        </div>
      </header>
      {!product ? (
        <div className="nu-nav-wrap">
          <nav className="nu-category-nav" aria-label="Дэлгүүрийн ангилал">
            <AppLink to="/" className={home ? 'is-active' : ''}>
              Санал болгох
            </AppLink>
            <button onClick={() => setMenu(true)}>
              <Icon name="menu" size={17} />
              Ангилал
            </button>
            {taxonomy.departments.map((name) => (
              <AppLink
                key={name}
                to={'/search?department=' + encodeURIComponent(name)}
                className={selected === name ? 'is-active' : ''}
              >
                {name}
              </AppLink>
            ))}
          </nav>
        </div>
      ) : null}
      <main id="main-content">
        <Outlet />
      </main>
      <footer className="nu-footer">
        <div className="nu-container nu-footer-inner">
          <div>
            <img
              src="/assets/brand/nudema-logo.svg"
              alt="Nudema Mongolia"
              width="125"
              height="50"
            />
            <p>
              {settings.shopName || 'Nudema Mongolia'}
              <br />
              Өдөр тутмын сайхан сонголт.
            </p>
          </div>
          <div>
            <h3>Хэрэглэгчийн төв</h3>
            {settings.phone ? <a href={'tel:' + settings.phone}>{settings.phone}</a> : null}
            {settings.email ? <a href={'mailto:' + settings.email}>{settings.email}</a> : null}
            <span>Даваа–Баасан 09:00–18:00</span>
          </div>
          <nav aria-label="Дэлгүүрийн мэдээлэл">
            <a href="/terms">Үйлчилгээний нөхцөл</a>
            <a href="/privacy">Хувийн мэдээлэл</a>
            <a href="/account">Захиалгаа харах</a>
            <a href="/admin?ui=react">Админ</a>
          </nav>
        </div>
      </footer>
      {!product ? (
        <nav className="nu-bottom-nav" aria-label="Гар утасны цэс">
          <AppLink to="/" className={home ? 'is-active' : ''}>
            <Icon name="home" />
            <span>Нүүр</span>
          </AppLink>
          <button onClick={() => setMenu(true)} aria-label="Ангилал">
            <Icon name="grid" />
            <span>Ангилал</span>
          </button>
          <AppLink to="/search" className={location.pathname === '/search' ? 'is-active' : ''}>
            <Icon name="search" />
            <span>Хайх</span>
          </AppLink>
          <a href="/cart" className="nu-cart-link">
            <Icon name="bag" />
            {count ? <span className="nu-cart-count">{count > 99 ? '99+' : count}</span> : null}
            <span>Сагс</span>
          </a>
          <a href="/account">
            <Icon name="user" />
            <span>Профайл</span>
          </a>
        </nav>
      ) : null}
      <Drawer open={menu} onClose={closeMenu} title="Бүх ангилал">
        <a href="/account" className="nu-menu-account">
          <span className="nu-menu-avatar">
            <Icon name="user" />
          </span>
          <span>
            Миний хуудас<small>Захиалга, бүртгэлийн мэдээлэл</small>
          </span>
          <Icon name="chevron" size={18} />
        </a>
        <AppLink to="/search" className="nu-menu-all" onClick={closeMenu}>
          Бүх бүтээгдэхүүн
          <Icon name="chevron" size={18} />
        </AppLink>
        {taxonomy.departments.map((name, index) => (
          <div className="nu-menu-group" key={name}>
            <button
              aria-expanded={department === name}
              onClick={() => setDepartment(department === name ? '' : name)}
            >
              <Icon name={['box', 'plus', 'home', 'grid'][index % 4]} size={21} />
              {name}
              <span className="nu-menu-caret">{department === name ? '−' : '+'}</span>
            </button>
            {department === name ? (
              <div className="nu-menu-children">
                <AppLink to={'/search?department=' + encodeURIComponent(name)} onClick={closeMenu}>
                  Бүгдийг үзэх
                </AppLink>
                {taxonomy.categories
                  .filter((category) => taxonomy.categoryDepartments[category] === name)
                  .map((category) => (
                    <AppLink
                      key={category}
                      to={
                        '/search?department=' +
                        encodeURIComponent(name) +
                        '&category=' +
                        encodeURIComponent(category)
                      }
                      onClick={closeMenu}
                    >
                      {category}
                    </AppLink>
                  ))}
              </div>
            ) : null}
          </div>
        ))}
        <div className="nu-menu-footer">
          <a href="/account">Миний захиалга</a>
          <a href="/terms">Үйлчилгээний нөхцөл</a>
          <a href="mailto:help@nudema.mn">Хэрэглэгчийн төв</a>
        </div>
      </Drawer>
    </div>
  );
}
