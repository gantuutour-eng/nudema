import { useDeferredValue } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCatalog } from '../lib/store';
import { filterCatalog } from '../lib/catalog';
import { AppLink, EmptyState, Icon, Loading } from '../components/ui';
import { ProductCard } from '../components/ProductCard';

export default function Search() {
  const { products, taxonomy, remote } = useCatalog();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '',
    department = params.get('department') || '',
    category = params.get('category') || '';
  const deferredQuery = useDeferredValue(q);
  const filtered = filterCatalog(products, taxonomy, deferredQuery, department, category);
  const categories = taxonomy.categories.filter(
    (name) => !department || taxonomy.categoryDepartments[name] === department,
  );
  function set(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'department') next.delete('category');
    setParams(next, { replace: true });
  }
  return (
    <div className="nu-container nu-search-page">
      <div className="nu-breadcrumb">
        <AppLink to="/">Нүүр</AppLink>
        <Icon name="chevron" size={12} />
        <span>{department || 'Бүх бүтээгдэхүүн'}</span>
      </div>
      <h1>{department || 'Бүх бүтээгдэхүүн'}</h1>
      <p className="nu-page-subtitle">Өөрт хэрэгтэй сонголтоо олоорой.</p>
      <label className="nu-search-field">
        <Icon name="search" size={22} />
        <input
          type="search"
          aria-label="Бүтээгдэхүүн хайх"
          placeholder="Бүтээгдэхүүн, брэнд, SKU хайх"
          value={q}
          onChange={(event) => set('q', event.target.value)}
        />
      </label>
      <div className="nu-search-filters">
        <select
          aria-label="Дээд бүлэг"
          value={department}
          onChange={(event) => set('department', event.target.value)}
        >
          <option value="">Бүх бүлэг</option>
          {taxonomy.departments.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <select
          aria-label="Ангилал"
          value={category}
          onChange={(event) => set('category', event.target.value)}
        >
          <option value="">Бүх ангилал</option>
          {categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        {q || department || category ? (
          <button
            className="nu-filter-reset"
            onClick={() => setParams({ ui: 'react' }, { replace: true })}
          >
            Цэвэрлэх
          </button>
        ) : null}
      </div>
      <div className="nu-results-count">
        <strong>{filtered.length}</strong> бүтээгдэхүүн
      </div>
      {!remote.ready && !products.length ? (
        remote.error ? (
          <EmptyState title="Мэдээлэл түр хугацаанд боломжгүй байна" />
        ) : (
          <Loading />
        )
      ) : filtered.length ? (
        <div className="nu-product-grid">
          {filtered.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      ) : (
        <EmptyState
          title="Тохирох бүтээгдэхүүн олдсонгүй"
          action={
            <AppLink to="/search" className="nu-button nu-button--secondary">
              Бүх бүтээгдэхүүн үзэх
            </AppLink>
          }
        >
          Хайлтын үг эсвэл ангиллаа өөрчлөөд үзээрэй.
        </EmptyState>
      )}
    </div>
  );
}
