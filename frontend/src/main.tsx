import { Component, Suspense, lazy } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { StorefrontLayout } from './components/StorefrontLayout';
import { AppLink, Button, EmptyState, Loading, Notice, ToastProvider } from './components/ui';
import { refreshCatalog, useCatalog } from './lib/store';
import Home from './pages/Home';
import Search from './pages/Search';
import Product from './pages/Product';
import './styles.css';

const Admin = lazy(() => import('./pages/Admin'));
const DesignSystem = lazy(() => import('./pages/DesignSystem'));

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <div className="nu-container nu-section">
          <EmptyState
            title="Хуудсыг нээж чадсангүй"
            action={<Button onClick={() => window.location.reload()}>Дахин ачаалах</Button>}
          >
            Дахин оролдох эсвэл{' '}
            <a className="nu-text-link" href="/">
              үндсэн дэлгүүр рүү буцах
            </a>{' '}
            боломжтой.
          </EmptyState>
        </div>
      );
    return this.props.children;
  }
}
function CatalogStatus() {
  const { remote } = useCatalog();
  if (!remote.error || window.location.pathname === '/admin') return null;
  return (
    <div className="nu-container nu-catalog-status">
      <Notice tone="error">
        Мэдээллийг шинэчилж чадсангүй.{' '}
        <Button variant="ghost" disabled={remote.syncing} onClick={refreshCatalog}>
          Дахин оролдох
        </Button>
      </Notice>
    </div>
  );
}

if (window.location.pathname === '/admin') void refreshCatalog();
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <BrowserRouter>
      <ToastProvider>
        <a className="nu-skip-link" href="#main-content">
          Үндсэн агуулга руу шилжих
        </a>
        <CatalogStatus />
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route element={<StorefrontLayout />}>
              <Route index element={<Home />} />
              <Route path="search" element={<Search />} />
              <Route path="product" element={<Product />} />
              <Route path="design-system" element={<DesignSystem />} />
              <Route
                path="*"
                element={
                  <EmptyState
                    title="Хуудас олдсонгүй"
                    action={<AppLink to="/">Нүүр хуудас руу буцах</AppLink>}
                  />
                }
              />
            </Route>
            <Route path="admin" element={<Admin />} />
          </Routes>
        </Suspense>
      </ToastProvider>
    </BrowserRouter>
  </ErrorBoundary>,
);
