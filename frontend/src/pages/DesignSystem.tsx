import { useState } from 'react';
import { AppLink, Button, Field, Icon, Notice, SelectField, useToast } from '../components/ui';
import { ProductCard } from '../components/ProductCard';
import { useCatalog } from '../lib/store';

const colors = [
  ['Primary', '#00A1FF'],
  ['Text', '#2F3438'],
  ['Muted', '#828C94'],
  ['Line', '#EAEDEF'],
  ['Surface', '#F7F9FA'],
  ['Benefit', '#FF7777'],
];
export default function DesignSystem() {
  const [tab, setTab] = useState('Бүгд'),
    toast = useToast();
  const { products } = useCatalog();
  return (
    <div className="nu-container nu-system-page">
      <div className="nu-system-intro">
        <span className="nu-eyebrow">NUDEMA DESIGN SYSTEM · 01</span>
        <h1>
          Энгийн. Цэгцтэй.
          <br />
          <span>Өдөр бүрт ойр.</span>
        </h1>
        <p>
          Нэг өнгө, нэг хэмнэл, нэг туршлага.
          <br />
          Дэлгүүр болон админд зориулсан нийтлэг React компонентууд.
        </p>
        <div className="nu-system-links">
          <AppLink to="/" className="nu-button nu-button--primary">
            Дэлгүүр үзэх
            <Icon name="chevron" size={17} />
          </AppLink>
          <a href="/admin?ui=react" className="nu-button nu-button--secondary">
            Админ үзэх
            <Icon name="external" size={17} />
          </a>
        </div>
      </div>
      <section className="nu-system-section">
        <div className="nu-system-section-title">
          <span>01</span>
          <h2>Өнгө</h2>
          <p>Цагаан суурь. Тодорхой нэг акцент.</p>
        </div>
        <div className="nu-swatches">
          {colors.map(([label, color]) => (
            <div key={label}>
              <span style={{ background: color }} />
              <strong>{label}</strong>
              <code>{color}</code>
            </div>
          ))}
        </div>
      </section>
      <section className="nu-system-section">
        <div className="nu-system-section-title">
          <span>02</span>
          <h2>Үсэг ба зай</h2>
          <p>Manrope · 4px суурьтай зай</p>
        </div>
        <div className="nu-type-specimen">
          <div>
            <small>32 / 40 · 800</small>
            <h2>Таны өдөр тутмын сонголт</h2>
          </div>
          <div>
            <small>24 / 32 · 800</small>
            <h3>Чанартай бүтээгдэхүүн, нэг дор</h3>
          </div>
          <div>
            <small>16 / 26 · 400</small>
            <p>Гоо сайхан, эрүүл мэнд, гэр ахуйн хэрэгцээнд.</p>
          </div>
          <div className="nu-spacing-scale">
            {[4, 8, 12, 16, 24, 32, 48].map((space) => (
              <div key={space}>
                <i style={{ width: space, height: space }} />
                <code>{space}</code>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="nu-system-section">
        <div className="nu-system-section-title">
          <span>03</span>
          <h2>Товч ба цэс</h2>
          <p>48px өндөр · 8px булан</p>
        </div>
        <div className="nu-system-button-row">
          <Button onClick={() => toast('Компонентийн жишээ: үндсэн үйлдэл')}>Үндсэн үйлдэл</Button>
          <Button variant="secondary" onClick={() => toast('Компонентийн жишээ: туслах үйлдэл')}>
            Туслах үйлдэл
          </Button>
          <Button variant="ghost" onClick={() => toast('Компонентийн жишээ: холбоос')}>
            Текст товч
            <Icon name="chevron" size={15} />
          </Button>
          <Button disabled>Идэвхгүй</Button>
        </div>
        <div className="nu-system-tabs">
          {['Бүгд', 'Гоо сайхан', 'Гэр ахуй'].map((label) => (
            <button
              key={label}
              className={tab === label ? 'is-active' : ''}
              aria-pressed={tab === label}
              onClick={() => setTab(label)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="nu-hint">Сонгосон: {tab}</p>
      </section>
      <section className="nu-system-section">
        <div className="nu-system-section-title">
          <span>04</span>
          <h2>Мэдээлэл оруулах</h2>
          <p>Нэг хүрээ. Тодорхой фокус.</p>
        </div>
        <div className="nu-form-grid">
          <Field
            label="Бүтээгдэхүүний нэр"
            placeholder="Нэрээ оруулна уу"
            hint="Хэрэглэгчид харагдах нэр"
          />
          <SelectField label="Дээд бүлэг">
            <option>Гоо сайхан</option>
            <option>Гэр ахуй</option>
          </SelectField>
          <Field label="Зарах үнэ" defaultValue="65000" inputMode="numeric" />
          <Field label="Нөөцийн тоо" defaultValue="" error="Нөөцийн тоог оруулна уу." required />
        </div>
      </section>
      <section className="nu-system-section">
        <div className="nu-system-section-title">
          <span>05</span>
          <h2>Төлөв ба мэдэгдэл</h2>
          <p>Хүлээлт, амжилт, алдааг ялгаж харуулна.</p>
        </div>
        <div className="nu-system-notices">
          <Notice>Өөрчлөлтийг серверт хадгалж байна…</Notice>
          <Notice tone="success">Бүтээгдэхүүн амжилттай хадгалагдлаа.</Notice>
          <Notice tone="error">Хадгалж чадсангүй. Оруулсан мэдээлэл хэвээр байна.</Notice>
        </div>
      </section>
      <section className="nu-system-section">
        <div className="nu-system-section-title">
          <span>06</span>
          <h2>Бүтээгдэхүүний карт</h2>
          <p>Бодит мэдээлэлтэй нийтлэг компонент</p>
        </div>
        <div className="nu-product-grid">
          {products.slice(0, 4).map((product) => (
            <ProductCard product={product} key={product.id} />
          ))}
        </div>
      </section>
      <section className="nu-system-section">
        <div className="nu-system-section-title">
          <span>07</span>
          <h2>Дүрс</h2>
          <p>24px · 1.7px зураас</p>
        </div>
        <div className="nu-system-icons">
          {[
            'home',
            'menu',
            'search',
            'bag',
            'user',
            'grid',
            'box',
            'upload',
            'check',
            'plus',
            'settings',
            'chart',
          ].map((name) => (
            <div key={name}>
              <Icon name={name} />
              <code>{name}</code>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
