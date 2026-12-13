const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('customer pages use one release of the store before rendering and expose install metadata', () => {
  for (const file of fs.readdirSync('.').filter(f => /^Nudema .*\.html$/.test(f) && !f.includes('Admin'))) {
    const html = fs.readFileSync(file, 'utf8'), head = html.split('</head>')[0];
    assert.match(head, /src="\/nudema-store\.js\?v=20261213-r5"/, file);
    assert.match(head, /rel="manifest" href="\/manifest.webmanifest"/, file);
    assert.match(head, /src="\/pwa-install\.js\?v=20261116-r3"/, file);
    assert.match(head, /href="\/pwa-install\.css\?v=20261116-r3"/, file);
    for (const match of html.matchAll(/(?:src|href)="[^"?]*\/(nudema-store|storefront-ui|user-ui)\.js(?:\?([^"#]*))?"/g)) assert.equal(match[2], match[1] === 'user-ui' ? 'v=20261117-r9' : match[1] === 'nudema-store' ? 'v=20261213-r5' : file === 'Nudema Product.dc.html' ? 'v=20261213-r6' : 'v=20261213-r4', file);
  }
});
test('manifest includes valid PNG icons, home scope and standalone launch', () => {
  const manifest = JSON.parse(fs.readFileSync('manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone'); assert.equal(manifest.scope, '/');
  for (const icon of manifest.icons) {
    const png = fs.readFileSync('.' + icon.src), size = Number(icon.sizes.split('x')[0]);
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), size); assert.equal(png.readUInt32BE(20), size);
  }
  assert.ok(manifest.icons.some(icon => icon.sizes === '192x192'));
  assert.ok(manifest.icons.some(icon => icon.sizes === '512x512' && icon.purpose === 'maskable'));
});
function installHarness({ standalone = false, footerInitiallyPresent = true } = {}) {
  const events = {}, mem = new Map(), created = [], bodyChildren = [], footerChildren = [];
  let mutationCallback, footerPresent = footerInitiallyPresent;
  const element = tag => {
    const listeners = {}, children = new Map();
    const el = { tag, hidden: false, dataset: {}, listeners, setAttribute() {}, addEventListener: (name, fn) => { listeners[name] = fn; }, querySelector: selector => children.get(selector) || null };
    if (tag === 'aside') for (const selector of ['.nd-install-close', '.nd-install-button']) children.set(selector, element('button'));
    created.push(el); return el;
  };
  const footer = { querySelector: selector => selector === 'nav' ? { appendChild: button => footerChildren.push(button) } : footerChildren.find(b => b.dataset.installLauncher) };
  const document = {
    readyState: 'complete',
    createElement: element,
    querySelector: selector => selector.startsWith('footer') && footerPresent ? footer : null,
    querySelectorAll: () => footerChildren,
    body: { prepend: el => bodyChildren.unshift(el) }
  };
  const window = { addEventListener: (name, fn) => { events[name] = fn; }, matchMedia: () => ({ matches: standalone, addEventListener() {} }), isSecureContext: false };
  vm.runInNewContext(fs.readFileSync('pwa-install.js', 'utf8'), { window, navigator: {}, document, localStorage: { getItem: key => mem.get(key), setItem: (key, value) => mem.set(key, value) }, Date, setTimeout() {}, MutationObserver: class { constructor(fn) { mutationCallback = fn; } observe() {} } });
  return { window, events, mem, created, banner: bodyChildren[0], footerChildren, addFooter() { footerPresent = true; mutationCallback(); } };
}
test('no install buttons or fallback dialog appear without an actual browser install prompt', async () => {
  const { window, banner, footerChildren, created } = installHarness();
  assert.equal(banner.hidden, true); assert.equal(footerChildren.length, 0);
  const count = created.length;
  assert.equal(await window.NudemaInstall.open(), false);
  assert.equal(created.length, count); assert.equal(banner.hidden, true);
});
for (const outcome of ['accepted', 'dismissed']) test(`native install prompt is user-triggered and handles ${outcome}`, async () => {
  const { window, events, mem, banner, footerChildren } = installHarness(); let prompts = 0, prevented = false;
  events.beforeinstallprompt({ preventDefault: () => { prevented = true; }, prompt: async () => { prompts++; }, userChoice: Promise.resolve({ outcome }) });
  assert.equal(prompts, 0); assert.equal(prevented, true);
  assert.equal(banner.hidden, false); assert.equal(footerChildren.length, 1);
  const result = banner.querySelector('.nd-install-button').listeners.click();
  assert.equal(prompts, 1, 'prompt must run synchronously in the click handler');
  assert.equal(banner.hidden, true); assert.equal(footerChildren[0].hidden, true);
  assert.equal(await result, outcome === 'accepted');
  assert.equal(mem.has('nudema_install_dismissed_until'), outcome === 'dismissed');
  await window.NudemaInstall.open(); assert.equal(prompts, 1, 'consumed prompts cannot be reused');
  if (outcome === 'dismissed') {
    events.beforeinstallprompt({ preventDefault() {}, prompt: async () => { prompts++; }, userChoice: Promise.resolve({ outcome: 'accepted' }) });
    assert.equal(banner.hidden, true, 'dismissed banner stays hidden for seven days');
    assert.equal(footerChildren[0].hidden, false, 'a fresh native prompt can still be requested from the footer');
    await footerChildren[0].listeners.click(); assert.equal(prompts, 2);
  }
});
test('prompt failures never open instructions; a fresh browser event can recover', async () => {
  const { window, events, banner, created } = installHarness();
  events.beforeinstallprompt({ preventDefault() {}, prompt() { throw new Error('no activation'); } });
  const count = created.length;
  assert.equal(await window.NudemaInstall.open(), false);
  assert.equal(created.length, count); assert.equal(banner.hidden, true);
  events.beforeinstallprompt({ preventDefault() {}, prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'accepted' }) });
  assert.equal(banner.hidden, false); assert.equal(await window.NudemaInstall.open(), true);
});
test('installed apps stay hidden and asynchronous footer rendering retains the native install action', () => {
  const installed = installHarness({ standalone: true });
  installed.events.beforeinstallprompt({ preventDefault() {}, prompt() {} });
  assert.equal(installed.banner.hidden, true); assert.equal(installed.footerChildren.length, 0);
  const later = installHarness({ footerInitiallyPresent: false });
  later.events.beforeinstallprompt({ preventDefault() {}, prompt() {} }); later.addFooter();
  assert.equal(later.footerChildren.length, 1); assert.equal(later.banner.hidden, false);
  later.events.appinstalled();
  assert.equal(later.banner.hidden, true); assert.equal(later.footerChildren[0].hidden, true);
});
test('service worker never intercepts customer/admin APIs, auth, foreign requests or POSTs', () => {
  const listeners = {};
  vm.runInNewContext(fs.readFileSync('sw.js', 'utf8'), { self: { location: { origin: 'https://shop.example.invalid' }, addEventListener: (name, fn) => { listeners[name] = fn; } }, URL });
  for (const path of ['/api/storefront', '/api/orders', '/api/auth/google/callback?code=private', '/admin', '/account', '/login', '/Nudema%20Admin.dc.html', '/Nudema%20Account.dc']) {
    let intercepted = false;
    listeners.fetch({ request: { url: 'https://shop.example.invalid' + path, mode: 'navigate', method: 'GET' }, respondWith() { intercepted = true; } });
    assert.equal(intercepted, false, path);
  }
  for (const request of [{ url: 'https://foreign.example.invalid/', method: 'GET', mode: 'navigate' }, { url: 'https://shop.example.invalid/checkout', method: 'POST', mode: 'navigate' }, { url: 'https://shop.example.invalid/private.json', method: 'GET', mode: 'cors' }]) listeners.fetch({ request, respondWith() { assert.fail('private/foreign request intercepted'); } });
});
test('offline fallback is used only when a shopping page network request fails; live content is not cached', async () => {
  const listeners = {}, offline = { offline: true }; let offlineReads = 0, isOffline = false;
  vm.runInNewContext(fs.readFileSync('sw.js', 'utf8'), { self: { location: { origin: 'https://shop.example.invalid' }, addEventListener: (name, fn) => { listeners[name] = fn; } }, URL, Response, fetch: async () => { if (isOffline) throw new Error('offline'); return { fresh: true }; }, caches: { match: async () => { offlineReads++; return offline; } } });
  const event = () => ({ request: { url: 'https://shop.example.invalid/product?id=1', mode: 'navigate', method: 'GET' }, respondWith(promise) { this.result = promise; } });
  const online = event(); listeners.fetch(online); assert.equal((await online.result).fresh, true); assert.equal(offlineReads, 0);
  isOffline = true; const disconnected = event(); listeners.fetch(disconnected); assert.equal(await disconnected.result, offline);
});

function productComponent() {
  const mem = new Map();
  const window = { location: { hostname: 'localhost', protocol: 'http:', search: '?id=1', hash: '' }, addEventListener() {}, removeEventListener() {}, localStorage: { getItem: key => mem.get(key) ?? null, setItem: (key, value) => mem.set(key, value) } };
  const context = vm.createContext({ window, localStorage: window.localStorage, URLSearchParams, setInterval() {}, setTimeout() {}, clearTimeout() {}, console });
  vm.runInContext(fs.readFileSync('nudema-store.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('storefront-policy.js', 'utf8'), context);
  context.NudemaStore = window.NudemaStore;
  vm.runInContext('class DCLogic {setState(p){Object.assign(this.state,typeof p === "function" ? p(this.state):p)}}', context);
  const js = fs.readFileSync('Nudema Product.dc.html', 'utf8').match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];
  return { product: vm.runInContext(`(function(){${js};return new Component({});})()`, context), store: window.NudemaStore };
}
test('product waits for remote data and reports a network error without claiming the product was deleted', () => {
  const { product, store } = productComponent(); product.state.products = [];
  Object.assign(store.remoteStatus, { enabled: true, ready: false, error: '' });
  assert.equal(product.renderVals().loadingProduct, true); assert.equal(product.renderVals().notFound, false);
  store.remoteStatus.error = 'network'; assert.equal(product.renderVals().productLoadError, true); assert.equal(product.renderVals().notFound, false);
  store.remoteStatus.ready = true; assert.equal(product.renderVals().notFound, true);
});
test('long product details render three blocks at a time and preserve quantity interaction', () => {
  const { product, store } = productComponent();
  const products = store.read('products'); products[0].detailBlocks = Array.from({ length: 100 }, (_, i) => ({ type: 'image', img: '/api/images/' + i + '.webp' })); store.write('products', products);
  let values = product.renderVals(); assert.equal(values.detailBlocks.length, 3); assert.equal(values.hasMoreDetailBlocks, true);
  values.inc(); assert.equal(product.renderVals().qty, 2);
  values.moreDetails(); values = product.renderVals(); assert.equal(values.detailBlocks.length, 6); assert.equal(values.qty, 2);
});

test('installed home opens the product cover only on fresh standalone navigation', () => {
  for (const page of ['Mobile', 'Mongolia']) {
    const html = fs.readFileSync('Nudema ' + page + '.dc.html', 'utf8');
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m => m[1].includes('/pwa-launch.js'))[1];
    function requests(search, standalone, type) {
      const urls = [];
      vm.runInNewContext(script, {
        URLSearchParams, location: {search}, navigator: {}, matchMedia: () => ({matches: standalone}),
        performance: {getEntriesByType: () => [{type}]},
        document: {createElement: () => ({}), head: {append: node => urls.push(node.src)}}
      });
      return urls;
    }
    assert.deepEqual(requests('?source=pwa', true, 'navigate'), ['/pwa-launch.js']);
    assert.deepEqual(requests('?source=pwa', false, 'navigate'), []);
    assert.deepEqual(requests('', true, 'navigate'), []);
    for (const type of ['reload', 'back_forward']) assert.deepEqual(requests('?source=pwa', true, type), []);
  }
});

test('mobile installation previews use both local launch photos', () => {
  const { screenshots } = JSON.parse(fs.readFileSync('manifest.webmanifest'));
  assert.deepEqual(screenshots.map(s => s.src), ['/assets/pwa/rose.jpg', '/assets/pwa/aqua.jpg']);
  for (const shot of screenshots) {
    assert.equal(shot.form_factor, 'narrow');
    assert.equal(fs.readFileSync('.' + shot.src).readUInt16BE(0), 0xffd8);
  }
});

test('homepage link previews expose a public JPEG before any scripts run', () => {
  for (const file of ['index.html', 'Nudema Mongolia.dc.html', 'Nudema Mobile.dc.html']) {
    const head = fs.readFileSync(file, 'utf8').split(/<script|<\/head>/i)[0];
    const tags = [...head.matchAll(/<meta property="og:image" content="([^"]+)"/g)];
    assert.equal(tags.length, 1, file);
    const url = new URL(tags[0][1]);
    assert.equal(url.origin, 'https://nudema-mongolia.com');
    assert.match(url.pathname, /^\/assets\/brand\/.+\.jpg$/);
    assert.equal(fs.readFileSync('.' + url.pathname).readUInt16BE(0), 0xffd8);
    assert.match(head, /property="og:image:width" content="1200"/);
    assert.match(head, /property="og:image:height" content="630"/);
    assert.ok(head.includes('name="twitter:image" content="' + url.href + '"'));
  }
});

test('shopper and product editor templates do not advertise member rewards', () => {
  const pages = fs.readdirSync('.').filter(file => file.endsWith('.dc.html'));
  for (const file of [...pages, 'index.html', 'frontend/src/pages/Admin.tsx']) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /pointCount|hasPoints|pointsRate|Гишүүний оноо|Урамшууллын хувь|купон|гишүүн болоод онцгой хямдрал/i, file);
  }
  const account = fs.readFileSync('Nudema Account.dc.html','utf8');
  assert.equal(account.match(/class="account-stat"/g).length, 2);
  assert.match(account, /id="orderCount"/);
  assert.match(account, /id="spentTotal"/);
});
