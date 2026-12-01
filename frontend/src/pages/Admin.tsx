import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { DetailBlock, Product, Taxonomy } from '../types';
import { AdminLayout } from '../components/AdminLayout';
import {
  AppLink,
  Button,
  EmptyState,
  Field,
  Icon,
  Notice,
  SelectField,
  useToast,
} from '../components/ui';
import { filterCatalog, money, previewUrl, productImage } from '../lib/catalog';
import { refreshCatalog, useCatalog } from '../lib/store';
import { draftFor, mergeDraft, validateDraft } from '../lib/product-editor';
import type { ProductDraft } from '../lib/product-editor';
import { uploadImage } from '../lib/images';

function AdminProducts() {
  const { products, taxonomy } = useCatalog();
  const [q, setQ] = useState(''),
    [department, setDepartment] = useState(''),
    [category, setCategory] = useState('');
  const filtered = filterCatalog(products, taxonomy, q, department, category);
  const categories = taxonomy.categories.filter(
    (name) => !department || taxonomy.categoryDepartments[name] === department,
  );
  return (
    <>
      <div className="nu-admin-page-heading">
        <div>
          <h2>Бүтээгдэхүүн</h2>
          <p>Бүтээгдэхүүн, үнэ, нөөцөө нэг дор удирдаарай.</p>
        </div>
        <AppLink to="/admin?edit=new" className="nu-button nu-button--primary">
          <Icon name="plus" size={18} />
          Шинэ бүтээгдэхүүн
        </AppLink>
      </div>
      <div className="nu-admin-stat-grid">
        <div className="nu-admin-stat">
          <span>Нийт бүтээгдэхүүн</span>
          <strong>{products.length}</strong>
          <Icon name="box" />
        </div>
        <div className="nu-admin-stat">
          <span>Борлуулалтад байгаа</span>
          <strong>{products.filter((p) => p.stock > 0).length}</strong>
          <Icon name="check" />
        </div>
        <div className="nu-admin-stat">
          <span>Нөөц дууссан</span>
          <strong>{products.filter((p) => p.stock <= 0).length}</strong>
          <Icon name="bag" />
        </div>
        <div className="nu-admin-stat">
          <span>Бүртгэлтэй ангилал</span>
          <strong>{taxonomy.categories.length}</strong>
          <Icon name="grid" />
        </div>
      </div>
      <section className="nu-admin-panel">
        <div className="nu-admin-list-toolbar">
          <label className="nu-admin-search">
            <Icon name="search" size={19} />
            <input
              type="search"
              aria-label="Админ бүтээгдэхүүн хайх"
              value={q}
              placeholder="Нэр, брэнд, SKU хайх"
              onChange={(event) => setQ(event.target.value)}
            />
          </label>
          <div className="nu-admin-list-filters">
            <select
              aria-label="Дээд бүлгээр шүүх"
              value={department}
              onChange={(event) => {
                setDepartment(event.target.value);
                setCategory('');
              }}
            >
              <option value="">Бүх бүлэг</option>
              {taxonomy.departments.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <select
              aria-label="Ангиллаар шүүх"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">Бүх ангилал</option>
              {categories.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="nu-admin-list-caption">
          <span>
            <strong>{filtered.length}</strong> бүтээгдэхүүн
          </span>
          <a href="/admin?section=products" className="nu-text-link">
            Бүлэг, ангилал удирдах <Icon name="external" size={13} />
          </a>
        </div>
        {filtered.length ? (
          <div className="nu-table-scroll">
            <table className="nu-product-table">
              <thead>
                <tr>
                  <th scope="col">Бүтээгдэхүүн</th>
                  <th scope="col">Ангилал</th>
                  <th scope="col">Үнэ</th>
                  <th scope="col">Нөөц</th>
                  <th scope="col">Төлөв</th>
                  <th scope="col">
                    <span className="nu-sr-only">Үйлдэл</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <a
                        href={previewUrl('/admin?edit=' + product.id)}
                        className="nu-admin-product-cell"
                      >
                        <img
                          src={productImage(product)}
                          alt=""
                          width="56"
                          height="56"
                          loading="lazy"
                        />
                        <div>
                          <strong>{product.title}</strong>
                          <small>
                            {product.sku || 'SKU —'}
                            {product.brand ? ' · ' + product.brand : ''}
                          </small>
                        </div>
                      </a>
                    </td>
                    <td>
                      <span className="nu-table-department">
                        {taxonomy.categoryDepartments[product.category]}
                      </span>
                      {product.category}
                    </td>
                    <td className="nu-table-price">
                      {money(product.price)}
                      {product.original > product.price ? <s>{money(product.original)}</s> : null}
                    </td>
                    <td>{product.stock.toLocaleString('en-US')}</td>
                    <td>
                      <span
                        className={
                          'nu-status-pill ' + (product.stock > 0 ? 'is-success' : 'is-muted')
                        }
                      >
                        {product.stock > 0 ? 'Борлуулалтад' : 'Дууссан'}
                      </span>
                    </td>
                    <td>
                      <AppLink
                        to={'/admin?edit=' + product.id}
                        className="nu-table-edit"
                        aria-label={product.title + ' — засах'}
                      >
                        Засах
                        <Icon name="chevron" size={14} />
                      </AppLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="Бүтээгдэхүүн олдсонгүй">
            Хайлтын үг эсвэл ангиллаа өөрчилнө үү.
          </EmptyState>
        )}
      </section>
    </>
  );
}

const blockTypes = [
  ['text', 'Бичвэр'],
  ['image', 'Зураг'],
  ['imageText', 'Зураг + бичвэр'],
  ['textImage', 'Бичвэр + зураг'],
  ['twoImages', 'Хоёр зураг'],
  ['video', 'Видео'],
  ['divider', 'Тусгаарлах шугам'],
];
function DetailEditor({
  blocks,
  onChange,
  onError,
  onBusy,
}: {
  blocks: DetailBlock[];
  onChange: (blocks: DetailBlock[]) => void;
  onError: (error: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState<number | null>(null);
  const patch = (index: number, value: Partial<DetailBlock>) =>
    onChange(blocks.map((block, i) => (i === index ? { ...block, ...value } : block)));
  async function file(index: number, selected: File | undefined, key: 'img' | 'img2') {
    if (!selected) return;
    setBusy(index);
    onBusy(true);
    try {
      patch(index, { [key]: await uploadImage(selected, true) });
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(null);
      onBusy(false);
    }
  }
  return (
    <>
      <div className="nu-detail-editor">
        {blocks.map((block, index) => (
          <div className="nu-block-editor" key={block.id || index}>
            <div className="nu-block-bar">
              <strong>
                {index + 1}. {blockTypes.find(([type]) => type === block.type)?.[1] || block.type}
              </strong>
              <div>
                <Button
                  variant="ghost"
                  disabled={index === 0 || busy !== null}
                  aria-label={'Блок ' + (index + 1) + ' дээш зөөх'}
                  onClick={() => {
                    const next = [...blocks];
                    [next[index - 1], next[index]] = [next[index], next[index - 1]];
                    onChange(next);
                  }}
                >
                  ↑
                </Button>
                <Button
                  variant="ghost"
                  disabled={index === blocks.length - 1 || busy !== null}
                  aria-label={'Блок ' + (index + 1) + ' доош зөөх'}
                  onClick={() => {
                    const next = [...blocks];
                    [next[index + 1], next[index]] = [next[index], next[index + 1]];
                    onChange(next);
                  }}
                >
                  ↓
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy !== null}
                  aria-label={'Блок ' + (index + 1) + ' устгах'}
                  onClick={() => onChange(blocks.filter((_, i) => i !== index))}
                >
                  <Icon name="close" size={15} />
                </Button>
              </div>
            </div>
            {['text', 'imageText', 'textImage'].includes(block.type) ? (
              <label className="nu-field">
                Бичвэр
                <textarea
                  className="nu-input"
                  rows={5}
                  value={block.text || ''}
                  onChange={(event) => patch(index, { text: event.target.value })}
                />
              </label>
            ) : null}
            {['image', 'imageText', 'textImage', 'twoImages'].includes(block.type) ? (
              <div className="nu-block-image-fields">
                {(
                  ['img', ...(block.type === 'twoImages' ? ['img2'] : [])] as ('img' | 'img2')[]
                ).map((key) => (
                  <div className="nu-block-image" key={key}>
                    {block[key] ? (
                      <img src={block[key]} alt={'Блок ' + (index + 1) + ' зураг'} loading="lazy" />
                    ) : null}
                    <label className="nu-upload-button">
                      <Icon name="upload" size={16} />
                      {busy === index ? 'Байршуулж байна…' : 'Зураг сонгох'}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={busy !== null}
                        aria-label={
                          'Блок ' +
                          (index + 1) +
                          ' ' +
                          (key === 'img2' ? 'хоёр дахь ' : '') +
                          'зураг'
                        }
                        onChange={(event) => {
                          void file(index, event.target.files?.[0], key);
                          event.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                ))}
              </div>
            ) : null}
            {block.type === 'video' ? (
              <Field
                label="YouTube холбоос"
                value={block.url || ''}
                onChange={(event) => patch(index, { url: event.target.value })}
              />
            ) : null}
            {block.type === 'divider' ? <hr className="nu-detail-divider" /> : null}
          </div>
        ))}
      </div>
      <div className="nu-add-blocks">
        {blockTypes.map(([type, label]) => (
          <Button
            key={type}
            variant="secondary"
            disabled={busy !== null}
            onClick={() =>
              onChange([...blocks, { id: crypto.randomUUID(), type, text: '', img: '', url: '' }])
            }
          >
            <Icon name="plus" size={14} />
            {label}
          </Button>
        ))}
      </div>
      <p className="nu-hint">
        Дэлгэрэнгүй зураг: хамгийн багадаа 720px өргөн. WebP хэлбэрээр хөрвүүлж байршуулна.
      </p>
    </>
  );
}

function ProductEditor({
  product,
  taxonomy,
  editId,
  onDone,
}: {
  product?: Product;
  taxonomy: Taxonomy;
  editId: number | null;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(() => draftFor(product, taxonomy));
  const [dirty, setDirty] = useState(false),
    [saving, setSaving] = useState(false),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState('');
  const submitting = useRef(false),
    toast = useToast();
  const formId = useId();
  const update = (value: Partial<ProductDraft>) => {
    setDraft((previous) => ({
      ...previous,
      ...value,
      ...(Object.hasOwn(value, 'stock') ? { stockEdited: true } : {}),
    }));
    setDirty(true);
    setError('');
  };
  useEffect(() => {
    if (!dirty && !saving && !uploading) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, saving, uploading]);
  const cancel = () => {
    if (!saving && !uploading && (!dirty || window.confirm('Хадгалаагүй өөрчлөлтөө орхих уу?')))
      onDone();
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || uploading) return;
    const store = window.NudemaStore,
      products = store.read('products') as Product[],
      tax = store.catalog.normalizeTaxonomy(store.read('taxonomy'));
    if (editId !== null && !products.some((p) => p.id === editId)) {
      setError('Энэ бүтээгдэхүүн олдсонгүй. Жагсаалтаа шинэчилнэ үү.');
      return;
    }
    const issue =
      validateDraft(draft, products, tax, editId) ||
      store.catalog.validateProduct({ ...draft }, products, editId, tax);
    if (issue) {
      setError(issue);
      document
        .getElementById('nu-editor-errors')
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    submitting.current = true;
    setSaving(true);
    setError('');
    try {
      const ok = await store.saveProductsAsync(mergeDraft(draft, products, editId));
      if (!ok) {
        setError(store.remoteStatus.error || 'Хадгалж чадсангүй. Дахин оролдоно уу.');
        return;
      }
      setDirty(false);
      toast('Серверт хадгалагдлаа');
      onDone();
    } catch (cause) {
      setError((cause as Error).message || 'Хадгалж чадсангүй.');
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  async function gallery(selected: FileList | null) {
    if (!selected?.length) return;
    if (draft.images.length + selected.length > 8) {
      setError('Гол зураг хамгийн ихдээ 8 байна.');
      return;
    }
    setUploading(true);
    setError('');
    const added: string[] = [];
    try {
      for (const file of Array.from(selected)) {
        added.push(await uploadImage(file));
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      if (added.length) {
        setDraft((previous) => ({
          ...previous,
          images: [...previous.images, ...added],
        }));
        setDirty(true);
      }
      setUploading(false);
    }
  }
  const categories = taxonomy.categories.filter(
    (name) => taxonomy.categoryDepartments[name] === draft.department,
  );
  const textField = (
    key:
      | 'title'
      | 'sku'
      | 'brand'
      | 'manufacturer'
      | 'country'
      | 'unit'
      | 'expiryDate'
      | 'ingredients'
      | 'price'
      | 'original'
      | 'stock'
      | 'shipping'
      | 'pointsRate',
    label: string,
    required = false,
  ) => (
    <Field
      label={label}
      required={required}
      value={draft[key]}
      type={key === 'expiryDate' ? 'date' : 'text'}
      inputMode={['price', 'original', 'stock', 'pointsRate'].includes(key) ? 'numeric' : undefined}
      onChange={(event) => update({ [key]: event.target.value })}
    />
  );
  return (
    <>
      <div className="nu-admin-page-heading">
        <div>
          <button className="nu-editor-back" onClick={cancel}>
            <Icon name="back" size={16} />
            Бүтээгдэхүүн
          </button>
          <h2>{editId === null ? 'Шинэ бүтээгдэхүүн' : 'Бүтээгдэхүүн засах'}</h2>
          <p>Бүтээгдэхүүний мэдээлэл, зураг, үнэ болон нөөцөө оруулна уу.</p>
        </div>
        <div className="nu-editor-heading-actions">
          <Button variant="secondary" onClick={cancel} disabled={saving || uploading}>
            Болих
          </Button>
          <Button type="submit" form={formId} disabled={saving || uploading} aria-busy={saving}>
            {saving ? 'Серверт хадгалж байна…' : uploading ? 'Зураг байршуулж байна…' : 'Хадгалах'}
          </Button>
        </div>
      </div>
      <div id="nu-editor-errors">{error ? <Notice tone="error">{error}</Notice> : null}</div>
      <div className="nu-editor-layout">
        <form id={formId} onSubmit={save} noValidate className="nu-editor-form">
          <fieldset disabled={saving || uploading} className="nu-editor-fieldset">
            <section className="nu-admin-panel nu-form-section">
              <div className="nu-form-section-heading">
                <span>01</span>
                <div>
                  <h3>Үндсэн мэдээлэл</h3>
                  <p>Хэрэглэгчид харагдах бүтээгдэхүүний мэдээлэл</p>
                </div>
              </div>
              {textField('title', 'Бүтээгдэхүүний нэр', true)}
              <div className="nu-form-grid">
                <SelectField
                  label="Дээд бүлэг"
                  value={draft.department}
                  required
                  onChange={(event) => {
                    const department = event.target.value;
                    update({
                      department,
                      category:
                        taxonomy.categories.find(
                          (c) => taxonomy.categoryDepartments[c] === department,
                        ) || '',
                    });
                  }}
                >
                  {taxonomy.departments.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </SelectField>
                <SelectField
                  label="Ангилал"
                  value={draft.category}
                  required
                  onChange={(event) => update({ category: event.target.value })}
                >
                  {!categories.length ? <option value="">Эхлээд ангилал бүртгэнэ үү</option> : null}
                  {categories.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </SelectField>
                <SelectField
                  label="Барааны төрөл"
                  value={draft.productType}
                  onChange={(event) => update({ productType: event.target.value })}
                >
                  <option value="beauty">Гоо сайхан</option>
                  <option value="medical">Эмнэлгийн хэрэгсэл</option>
                  <option value="household">Гэр ахуй</option>
                  <option value="general">Ерөнхий бараа</option>
                </SelectField>
                {textField('sku', 'SKU')}
                {textField('brand', 'Брэнд')}
                {textField('manufacturer', 'Үйлдвэрлэгч')}
                {textField('country', 'Үйлдвэрлэсэн улс')}
                {textField('unit', 'Борлуулах нэгж')}
                {textField('expiryDate', 'Дуусах хугацаа')}
                <SelectField
                  label="Тэмдэглэгээ"
                  value={draft.badge}
                  onChange={(event) => update({ badge: event.target.value })}
                >
                  <option value="">Байхгүй</option>
                  {[...new Set([...taxonomy.badges, ...(draft.badge ? [draft.badge] : [])])].map(
                    (name) => (
                      <option key={name}>{name}</option>
                    ),
                  )}
                </SelectField>
              </div>
              <label className="nu-field">
                Тайлбар
                <textarea
                  className="nu-input"
                  rows={4}
                  value={draft.desc}
                  onChange={(event) => update({ desc: event.target.value })}
                />
              </label>
              {textField('ingredients', 'Найрлага')}
              <label className="nu-check-label">
                <input
                  type="checkbox"
                  checked={draft.showOnHome}
                  onChange={(event) => update({ showOnHome: event.target.checked })}
                />
                Нүүр хуудсанд онцолж харуулах
              </label>
            </section>
            <section className="nu-admin-panel nu-form-section">
              <div className="nu-form-section-heading">
                <span>02</span>
                <div>
                  <h3>Үнэ, нөөц ба сонголт</h3>
                  <p>Үнэ нь төгрөгөөр, бүхэл тоогоор бүртгэгдэнэ</p>
                </div>
              </div>
              <div className="nu-form-grid">
                {textField('price', 'Зарах үнэ (₮)', true)}
                {textField('original', 'Үндсэн үнэ (₮)')}
                {textField('stock', 'Нөөцийн тоо', true)}
                {textField('pointsRate', 'Урамшуулал (%)')}
              </div>
              {textField('shipping', 'Хүргэлтийн нэмэлт мэдээлэл')}
              <div className="nu-subsection-heading">
                <h4>Сонголт</h4>
                <Button
                  variant="ghost"
                  disabled={draft.options.length >= 5}
                  onClick={() =>
                    update({
                      options: [...draft.options, { label: '', add: '' }],
                    })
                  }
                >
                  <Icon name="plus" size={15} />
                  Сонголт нэмэх
                </Button>
              </div>
              {draft.options.map((item, index) => (
                <div className="nu-option-editor" key={index}>
                  <Field
                    label={'Сонголт ' + (index + 1)}
                    value={item.label}
                    onChange={(event) =>
                      update({
                        options: draft.options.map((o, i) =>
                          i === index ? { ...o, label: event.target.value } : o,
                        ),
                      })
                    }
                  />
                  <Field
                    label="Нэмэлт үнэ (₮)"
                    inputMode="numeric"
                    value={item.add}
                    onChange={(event) =>
                      update({
                        options: draft.options.map((o, i) =>
                          i === index ? { ...o, add: event.target.value } : o,
                        ),
                      })
                    }
                  />
                  <Button
                    variant="ghost"
                    aria-label={'Сонголт ' + (index + 1) + ' устгах'}
                    onClick={() =>
                      update({
                        options: draft.options.filter((_, i) => i !== index),
                      })
                    }
                  >
                    <Icon name="close" size={17} />
                  </Button>
                </div>
              ))}
            </section>
            <section className="nu-admin-panel nu-form-section">
              <div className="nu-form-section-heading">
                <span>03</span>
                <div>
                  <h3>Бүтээгдэхүүний зураг</h3>
                  <p>Эхний зураг жагсаалт болон нүүр хуудсанд харагдана</p>
                </div>
              </div>
              <div className="nu-gallery-editor">
                {draft.images.map((src, index) => (
                  <div className="nu-gallery-editor-item" key={src + index}>
                    <img src={src} alt={'Бүтээгдэхүүний зураг ' + (index + 1)} loading="lazy" />
                    {index === 0 ? <span>Үндсэн</span> : null}
                    <div>
                      <Button
                        variant="ghost"
                        aria-label={'Зураг ' + (index + 1) + ' эхэнд зөөх'}
                        disabled={index === 0}
                        onClick={() =>
                          update({
                            images: [src, ...draft.images.filter((_, i) => i !== index)],
                          })
                        }
                      >
                        <Icon name="check" size={15} />
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label={'Зураг ' + (index + 1) + ' хасах'}
                        onClick={() =>
                          update({
                            images: draft.images.filter((_, i) => i !== index),
                          })
                        }
                      >
                        <Icon name="close" size={15} />
                      </Button>
                    </div>
                  </div>
                ))}
                {draft.images.length < 8 ? (
                  <label className="nu-gallery-upload">
                    <Icon name="upload" size={26} />
                    <strong>Зураг нэмэх</strong>
                    <span>{draft.images.length}/8 · 12MB хүртэл</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      aria-label="Бүтээгдэхүүний зураг нэмэх"
                      onChange={(event) => {
                        void gallery(event.target.files);
                        event.target.value = '';
                      }}
                    />
                  </label>
                ) : null}
              </div>
              <p className="nu-hint">Зургийг WebP хэлбэрээр оновчлон байршуулна.</p>
            </section>
            <section className="nu-admin-panel nu-form-section">
              <div className="nu-form-section-heading">
                <span>04</span>
                <div>
                  <h3>Дэлгэрэнгүй мэдээлэл</h3>
                  <p>Зураг, бичвэр болон видеогоор тайлбарлаарай</p>
                </div>
              </div>
              <DetailEditor
                blocks={draft.detailBlocks}
                onChange={(detailBlocks) => update({ detailBlocks })}
                onError={setError}
                onBusy={setUploading}
              />
              <div className="nu-subsection-heading">
                <h4>Бүтээгдэхүүний үзүүлэлт</h4>
                <Button
                  variant="ghost"
                  onClick={() =>
                    update({
                      specifications: [...draft.specifications, { name: '', value: '' }],
                    })
                  }
                >
                  <Icon name="plus" size={14} />
                  Мөр нэмэх
                </Button>
              </div>
              {draft.specifications.map((spec, index) => (
                <div className="nu-option-editor" key={index}>
                  <Field
                    label={'Үзүүлэлт ' + (index + 1)}
                    value={spec.name}
                    onChange={(event) =>
                      update({
                        specifications: draft.specifications.map((s, i) =>
                          i === index ? { ...s, name: event.target.value } : s,
                        ),
                      })
                    }
                  />
                  <Field
                    label="Утга"
                    value={spec.value}
                    onChange={(event) =>
                      update({
                        specifications: draft.specifications.map((s, i) =>
                          i === index ? { ...s, value: event.target.value } : s,
                        ),
                      })
                    }
                  />
                  <Button
                    variant="ghost"
                    aria-label={'Үзүүлэлт ' + (index + 1) + ' хасах'}
                    onClick={() =>
                      update({
                        specifications: draft.specifications.filter((_, i) => i !== index),
                      })
                    }
                  >
                    <Icon name="close" size={17} />
                  </Button>
                </div>
              ))}
            </section>
          </fieldset>
        </form>
        <aside className="nu-editor-preview">
          <section className="nu-admin-panel">
            <span className="nu-eyebrow">ХЭРЭГЛЭГЧИЙН ХАРАГДАЦ</span>
            <h3>Жагсаалтын урьдчилсан харагдац</h3>
            <div className="nu-editor-preview-image">
              {draft.images[0] ? (
                <img src={draft.images[0]} alt="Бүтээгдэхүүний урьдчилсан зураг" />
              ) : (
                <Icon name="image" size={50} />
              )}
            </div>
            <small>{draft.brand || 'Брэнд'}</small>
            <p>{draft.title || 'Бүтээгдэхүүний нэр'}</p>
            <strong>{money(Number(draft.price.replaceAll(',', '')) || 0)}</strong>
            <span className="nu-editor-preview-stock">
              Нөөц: {draft.stock || '0'} {draft.unit || 'ширхэг'}
            </span>
            {editId !== null ? (
              <a
                className="nu-text-link"
                href={previewUrl('/product?id=' + editId)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Дэлгүүрт харах
                <Icon name="external" size={13} />
              </a>
            ) : null}
          </section>
          <div className="nu-editor-help">
            <Icon name="check" size={18} />
            <p>
              Хадгалах товч дарсны дараа серверийн баталгаажуулалт хүлээнэ. Алдаа гарвал оруулсан
              мэдээлэл хадгалагдан үлдэнэ.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
function AdminWorkspace() {
  const { products, taxonomy } = useCatalog();
  const [params, setParams] = useSearchParams();
  const edit = params.get('edit');
  const id = edit && edit !== 'new' ? Number(edit) : null;
  const product = id !== null ? products.find((p) => p.id === id) : undefined;
  if (edit && edit !== 'new' && !product)
    return (
      <EmptyState
        title="Бүтээгдэхүүн олдсонгүй"
        action={
          <Button variant="secondary" onClick={() => setParams({ ui: 'react' })}>
            Жагсаалт руу буцах
          </Button>
        }
      />
    );
  if (edit)
    return (
      <ProductEditor
        key={edit}
        product={product}
        taxonomy={taxonomy}
        editId={id}
        onDone={() => setParams({ ui: 'react' })}
      />
    );
  return <AdminProducts />;
}
export default function Admin() {
  return (
    <AdminLayout>
      <AdminWorkspace />
    </AdminLayout>
  );
}
