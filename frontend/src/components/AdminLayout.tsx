import type { ReactNode } from 'react';
import { refreshCatalog, useCatalog } from '../lib/store';
import { canEditProducts } from '../lib/catalog';
import { Button, EmptyState, Icon, Loading, Notice } from './ui';

const links = [
  ['orders', 'bag', 'Захиалга'],
  ['customers', 'user', 'Хэрэглэгчид'],
  ['reviews', 'check', 'Сэтгэгдэл'],
  ['content', 'image', 'Контент'],
  ['analytics', 'chart', 'Статистик'],
  ['settings', 'settings', 'Тохиргоо'],
];
const loginErrors: Record<string, string> = {
  not_configured: 'Google нэвтрэлт хараахан тохируулагдаагүй байна.',
  invalid_state: 'Нэвтрэх хүсэлт хүчингүй. Дахин Google-ээр нэвтэрнэ үү.',
  expired: 'Нэвтрэх хүсэлтийн хугацаа дууслаа. Дахин оролдоно уу.',
  cancelled: 'Google нэвтрэлтийг цуцаллаа.',
  google_failed: 'Google нэвтрэлт амжилтгүй боллоо. Дахин оролдоно уу.',
  unverified: 'Gmail эсвэл баталгаажсан Google Workspace бүртгэл ашиглана уу.',
  not_invited: 'Энэ Google бүртгэлд администраторын урилга байхгүй байна.',
  invitation_expired: 'Урилгын хугацаа дууссан. Администратороос урилгаа шинэчлүүлэхийг хүснэ үү.',
  suspended: 'Таны администраторын эрх зогсоогдсон байна.',
  unavailable: 'Нэвтрэх үйлчилгээнд түр холбогдож чадсангүй. Дахин оролдоно уу.',
};
export function AdminLayout({ children }: { children: ReactNode }) {
  const { remote } = useCatalog();
  const loginError =
    loginErrors[new URLSearchParams(window.location.search).get('admin_error') || ''];
  if (!remote.ready)
    return (
      <div className="nu-admin-gate">
        <div className="nu-admin-login">
          <img src="/assets/brand/nudema-logo.svg" alt="Nudema Mongolia" width="155" height="62" />
          <span className="nu-admin-label">ADMIN</span>
          {!remote.error ? (
            <Loading label="Нэвтрэх эрхийг шалгаж байна…" />
          ) : remote.errorStatus === 401 ? (
            <>
              <h1>Админ нэвтрэх</h1>
              <p>Уригдсан Google бүртгэлээрээ нэвтэрнэ үү.</p>
              {loginError ? <Notice tone="error">{loginError}</Notice> : null}
              <a
                href="/api/admin-auth/google/start?ui=react"
                className="nu-button nu-button--primary"
              >
                Google-ээр нэвтрэх
              </a>
              <a className="nu-text-link" href="/admin">
                Урилга болон нэвтрэх тусламж
              </a>
            </>
          ) : (
            <>
              <Notice tone="error">Админ өгөгдлийг ачаалж чадсангүй. Дахин оролдоно уу.</Notice>
              <Button onClick={refreshCatalog}>Дахин оролдох</Button>
            </>
          )}
          <a href="/?ui=react">← Дэлгүүр рүү буцах</a>
        </div>
      </div>
    );
  if (!canEditProducts(remote.identity))
    return (
      <EmptyState
        title="Бүтээгдэхүүн удирдах эрхгүй"
        action={
          <a className="nu-button nu-button--secondary" href="/admin">
            Админ самбар руу очих
          </a>
        }
      >
        Үндсэн администратортой холбогдоно уу.
      </EmptyState>
    );
  const identity = remote.identity!;
  return (
    <div className="nu-admin-shell">
      <aside className="nu-admin-sidebar">
        <a href="/admin?ui=react" className="nu-admin-logo">
          <img src="/assets/brand/nudema-logo.svg" alt="Nudema Mongolia" width="145" height="58" />
          <span className="nu-admin-label">ADMIN WORKSPACE</span>
        </a>
        <nav aria-label="Админ цэс">
          {['owner', 'admin'].includes(identity.role) ||
          identity.permissions?.includes('orders') ? (
            <a href="/admin?section=dashboard">
              <Icon name="chart" size={20} />
              Хяналтын самбар
              <Icon name="external" size={12} />
            </a>
          ) : null}
          <a href="/admin?ui=react" className="is-active" aria-current="page">
            <Icon name="box" size={20} />
            Бүтээгдэхүүн
          </a>
          {links
            .filter(
              ([section]) =>
                ['owner', 'admin'].includes(identity.role) ||
                identity.permissions?.includes(section),
            )
            .map(([section, icon, label]) => (
              <a key={section} href={'/admin?section=' + section}>
                <Icon name={icon} size={20} />
                {label}
                <Icon name="external" size={12} />
              </a>
            ))}
        </nav>
        <div className="nu-admin-sidebar-bottom">
          <a href="/?ui=react">
            <Icon name="external" size={18} />
            Дэлгүүр харах
          </a>
          <a href="/design-system?ui=react">
            <Icon name="grid" size={18} />
            Дизайн систем
          </a>
          <div className="nu-admin-identity">
            <span>{identity.name?.charAt(0) || 'N'}</span>
            <div>
              <strong>{identity.role === 'owner' ? 'Үндсэн админ' : 'Администратор'}</strong>
              <small>{identity.email}</small>
            </div>
          </div>
        </div>
      </aside>
      <div className="nu-admin-main">
        <header className="nu-admin-topbar">
          <div>
            <span className="nu-eyebrow">NUDEMA ADMIN</span>
            <h1>Бүтээгдэхүүний удирдлага</h1>
          </div>
          <div className="nu-admin-top-actions">
            <span className="nu-admin-online">
              <span />
              Сервертэй холбогдсон
            </span>
            <a href="/admin" className="nu-button nu-button--secondary">
              Үндсэн админ <Icon name="external" size={14} />
            </a>
          </div>
        </header>
        <main id="main-content" className="nu-admin-workspace">
          <div className="nu-admin-preview-note">
            <Icon name="grid" size={16} />
            <span>Бүтээгдэхүүний шинэ удирдлага. Бусад хэсэг үндсэн админд нээгдэнэ.</span>
          </div>
          {remote.error && remote.errorStatus !== 401 ? (
            <Notice tone="error">{remote.error}</Notice>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
