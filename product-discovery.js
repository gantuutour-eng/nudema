(() => {
  'use strict';
  const historyKey = 'nudema_recent_products';
  const shownKey = 'nudema_previous_suggestions';
  const headings = {
    paired: 'Хамт хэрэглэвэл тохиромжтой бүтээгдэхүүн',
    personal: 'Танд санал болгох бүтээгдэхүүн',
    trending: 'Одоо эрэлттэй бүтээгдэхүүн',
    recent: 'Сүүлд үзсэн бүтээгдэхүүн'
  };
  function ids(storage, key) {
    try { return JSON.parse(window[storage].getItem(key) || '[]').map(Number); }
    catch { return []; }
  }
  function save(storage, key, list) {
    try { window[storage].setItem(key, JSON.stringify(list)); } catch {}
  }

  async function ranking(id) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const key = 'nudema_views_' + new Date().toISOString().slice(0,10);
    const viewed = ids('sessionStorage', key);
    const record = !viewed.includes(id);
    try {
      const response = await fetch('/api/product-views', {
        signal: controller.signal, credentials: 'omit',
        ...(record ? { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({id}) } : {})
      });
      if (!response.ok) return [];
      const data = await response.json();
      if (record) save('sessionStorage', key, [...viewed, id]);
      return Array.isArray(data.ids) ? data.ids : [];
    } catch { return []; }
    finally { clearTimeout(timer); }
  }

  class Discovery extends HTMLElement {
    connectedCallback() {
      if (this.closest('x-dc')) return;
      this.refresh = () => this.render();
      this.unsubscribe = NudemaStore.subscribe(name => { if (!name || name === 'products') this.render(); });
      this.events = ['nudema:remote','nudema:cart-change','pageshow','storage'];
      this.events.forEach(name => window.addEventListener(name, this.refresh));
      this.render();
    }
    disconnectedCallback() {
      this.unsubscribe?.();
      this.events?.forEach(name => window.removeEventListener(name, this.refresh));
    }
    render() {
      if (!this.isConnected) return;
      const id = Number(this.getAttribute('product-id'));
      const products = NudemaStore.read('products');
      const current = products.find(p => Number(p.id) === id && !p.draft);
      if (!current || !Number.isSafeInteger(id)) return this.replaceChildren();
      const recent = ids('localStorage', historyKey).filter(n => n !== id);
      if (!this.started) {
        this.started = true;
        this.seed = Math.floor(Math.random() * 4294967296);
        this.previous = ids('sessionStorage', shownKey);
        save('localStorage', historyKey, [id, ...new Set(recent)].slice(0,11));
        if (NudemaStore.remoteStatus.enabled) {
          ranking(id).then(list => { this.popular = list; this.render(); });
        } else this.popular = [];
      }
      if (!this.popular) return;
      let seed = this.seed;
      const shelves = NudemaStorefront.discover(products, current, {
        recent, previous: this.previous, popular: this.popular,
        cart: NudemaCart.read().map(row => row.productId),
        random: () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
      });
      const signature = JSON.stringify(Object.values(shelves).map(list => list.map(p => p.id)));
      if (signature === this.signature && this.children.length) return;
      this.signature = signature;
      save('sessionStorage', shownKey, [...shelves.paired,...shelves.personal].map(p => p.id));
      const offsets = new Map(Array.from(this.querySelectorAll('.nd-track'), el => [el.id,el.scrollLeft]));
      this.innerHTML = Object.entries(shelves).map(([key, items]) => !items.length ? '' :
        '<section class="nd-shelf" data-shelf="' + key + '"><div class="nd-shelf-head"><h2>' + headings[key] + '</h2>' +
        (items.length > 5 ? '<button type="button" aria-label="Өмнөх">‹</button><button type="button" aria-label="Дараах">›</button>' : '') +
        '</div><div class="nd-track" tabindex="0" role="group" aria-label="' + headings[key] + '" id="nd-' + key + '">' +
        items.filter(p => Number.isSafeInteger(Number(p.id))).map(p => '<nudema-product-card product-id="' + Number(p.id) + '"></nudema-product-card>').join('') +
        '</div></section>').join('');
      this.querySelectorAll('.nd-track').forEach(track => {
        track.scrollLeft = offsets.get(track.id) || 0;
        track.previousElementSibling.querySelectorAll('button').forEach((button, i) => {
          button.onclick = () => track.scrollBy({left: (i ? 1 : -1) * track.clientWidth * .9, behavior:'smooth'});
        });
      });
    }
  }
  customElements.define('nudema-discovery', Discovery);
})();
