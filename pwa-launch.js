// Loaded only for a fresh standalone launch. Never cover an already interactive shop.
(() => {
  const started = performance.now();
  if (started > 1800 || !document.body) return;
  const image = new Image();
  const cover = document.createElement('dialog');
  let aqua = false;
  try { aqua = localStorage.getItem('nudema.lastCover') === 'rose'; } catch {}
  const name = aqua ? 'aqua' : 'rose';
  cover.setAttribute('aria-label', 'NUDEMA Mongolia');
  cover.style.cssText = 'position:fixed;inset:0;margin:0;padding:0;border:0;outline:0;width:100%;height:100%;max-width:none;max-height:none;overflow:hidden;background:' + (aqua ? '#e1f4ff' : '#ffe3df');
  image.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain';
  image.alt = aqua ? 'Newderma PDRN · Гүн чийгшил' : 'SP Skin Collagen · Зөөлөн арчилгаа';
  cover.append(image);
  function dismiss() {
    clearTimeout(timer);
    image.onload = null;
    if (cover.open) cover.close();
    cover.remove();
    window.removeEventListener('pagehide', dismiss);
    window.removeEventListener('click', dismiss, true);
    window.removeEventListener('keydown', dismiss, true);
  }
  let timer = setTimeout(dismiss, 1000);
  window.addEventListener('pagehide', dismiss);
  window.addEventListener('click', dismiss, true);
  window.addEventListener('keydown', dismiss, true);
  image.onerror = dismiss;
  image.onload = () => {
    if (performance.now() - started > 1000 || !cover.showModal) return dismiss();
    clearTimeout(timer);
    document.body.append(cover);
    cover.showModal();
    try { localStorage.setItem('nudema.lastCover', name); } catch {}
    timer = setTimeout(dismiss, 1350);
  };
  image.fetchPriority = 'high';
  image.src = '/assets/pwa/' + name + '.jpg';
})();
