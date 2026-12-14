const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');

function environment(location = { hostname: 'localhost', port: '4321', protocol: 'http:' }) {
  const mem = new Map(), listeners = {}, timers = new Set();
  const localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  const window = { location, localStorage, addEventListener: (n, f) => (listeners[n] ||= []).push(f), removeEventListener: (n, f) => { listeners[n] = (listeners[n] || []).filter(listener => listener !== f); }, dispatchEvent: e => (listeners[e.type] || []).forEach(f => f(e)) };
  const context = vm.createContext({ window, localStorage, console, URLSearchParams, CustomEvent: class { constructor(type, data) { this.type = type; this.detail = data.detail; } }, setTimeout: f => { timers.add(f); return 0; }, clearTimeout() {}, setInterval() {}, clearInterval() {} });
  vm.runInContext(fs.readFileSync('nudema-store.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('admin-order-policy.js', 'utf8'), context);
  context.NudemaStore = window.NudemaStore;
  vm.runInContext('class DCLogic { constructor() {this.props={};} setState(p) {Object.assign(this.state, typeof p === "function" ? p(this.state) : p);} }', context);
  return { context, mem, store: window.NudemaStore };
}
function component(env, file) {
  const source = fs.readFileSync(file, 'utf8');
  const script = source.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];
  return vm.runInContext(`(function(){${script};return new Component({});})()`, env.context);
}

function categoryMenu(env) {
  const classes = {};
  class Element {
    closest() { return null; }
    querySelectorAll(selector) {
      assert.equal(selector, '[data-menu-department]');
      this.buttons = Array.from(this.innerHTML.matchAll(/data-menu-department="([^"]*)"/g), match => ({
        dataset: { menuDepartment: match[1] },
        addEventListener(_name, listener) { this.click = listener; }
      }));
      return this.buttons;
    }
  }
  Object.assign(env.context, {
    HTMLElement: Element,
    customElements: { get: name => classes[name], define: (name, value) => { classes[name] = value; } },
    document: { readyState: 'loading', activeElement: null, addEventListener() {} }
  });
  vm.runInContext(fs.readFileSync('storefront-ui.js', 'utf8'), env.context);
  const menu = new classes['nudema-category-menu']();
  menu.connectedCallback();
  return menu;
}

test('category menu selects a department and links its real categories/products to existing routes', () => {
  const env = environment(), menu = categoryMenu(env), tax = env.store.read('taxonomy');
  const name = tax.departments[0], category = tax.categories[0], product = env.store.read('products')[0];
  menu.buttons.find(button => button.dataset.menuDepartment === name).click();
  assert.equal(menu.department, name);
  assert.ok(menu.innerHTML.includes('/search?category=' + encodeURIComponent(category) + '&amp;department=' + encodeURIComponent(name)));
  assert.ok(menu.innerHTML.includes('/product?id=' + product.id));
  menu.buttons.find(button => button.dataset.menuDepartment === tax.departments[1]).click();
  assert.match(menu.innerHTML, /Энэ бүлэгт бүтээгдэхүүн хараахан нэмэгдээгүй байна/);
  assert.equal(menu.innerHTML.includes('/product?id=' + product.id), false);
});

test('admin taxonomy/product updates refresh the open category menu without losing its selection', () => {
  const env = environment(), menu = categoryMenu(env), store = env.store;
  const department = store.read('taxonomy').departments[1];
  menu.buttons.find(button => button.dataset.menuDepartment === department).click();
  const result = store.catalog.editTaxonomy(store.read('taxonomy'), store.read('products'), 'categories', -1, 'Анхны тусламж', department);
  store.write('taxonomy', result.taxonomy);
  const product = { ...store.read('products')[0], id: 999, title: 'Ариун боолт', category: 'Анхны тусламж', cat: 'Анхны тусламж', department, productType: 'medical' };
  store.write('products', store.read('products').concat(product));
  assert.equal(menu.department, department);
  assert.ok(menu.innerHTML.includes('/product?id=999'));
  assert.ok(menu.innerHTML.includes(encodeURIComponent('Анхны тусламж')));
  assert.equal(menu.innerHTML.includes('Энэ бүлэгт бүтээгдэхүүн хараахан нэмэгдээгүй байна'), false);
  menu.disconnectedCallback();
  const html = menu.innerHTML;
  store.write('products', []);
  assert.equal(menu.innerHTML, html);
});

test('legacy categories migrate without losing products; all departments remain extensible', () => {
  const { store } = environment();
  const catalog = store.catalog, original = store.read('products');
  let tax = store.read('taxonomy');
  assert.equal(tax.categories.length, 6);
  assert.equal(tax.categoryDepartments[tax.categories[0]], 'Гоо сайхан');
  let result = catalog.editTaxonomy(tax, original, 'categories', -1, 'Анхны тусламж', 'Эмнэлгийн хэрэгсэл');
  assert.equal(result.error, undefined);
  assert.equal(result.taxonomy.categoryDepartments['Анхны тусламж'], 'Эмнэлгийн хэрэгсэл');
  assert.equal(result.products, original);
  assert.ok(catalog.editTaxonomy(result.taxonomy, original, 'categories', -1, 'АНХНЫ ТУСЛАМЖ', 'Гэр ахуй').error);
  assert.ok(catalog.removeTaxonomy(result.taxonomy, original, 'departments', 1).error);
  result = catalog.editTaxonomy(result.taxonomy, original, 'departments', 1, 'Эрүүл мэнд');
  assert.equal(result.taxonomy.categoryDepartments['Анхны тусламж'], 'Эрүүл мэнд');
  result = catalog.editTaxonomy(result.taxonomy, original, 'categories', 0, 'Арчилгааны багц', 'Гоо сайхан');
  assert.equal(result.products[0].category, 'Арчилгааны багц');
  assert.equal(result.products[0].cat, 'Арчилгааны багц');
  assert.ok(catalog.removeTaxonomy(result.taxonomy, result.products, 'categories', 0).error);
  assert.ok(catalog.editTaxonomy(result.taxonomy, original, 'departments', -1, 'Хүнс').taxonomy.departments.includes('Хүнс'));
});

for (const file of ['Nudema Admin.dc.html', 'Nudema Admin Mobile.dc.html']) {
  test(`${file}: category → medical product → edit preserves metadata → customer search/detail`, async () => {
    const env = environment(), { store } = env, admin = component(env, file);
    admin.reload();
    admin.startTaxEdit('categories', -1);
    admin.setState({ taxDraft: 'Анхны тусламж', taxDepartment: 'Эмнэлгийн хэрэгсэл' });
    admin.commitTaxEdit();
    assert.equal(admin.state.taxError, '');
    admin.setState({ form: admin.blankForm(), editId: null });
    let values = admin.renderVals();
    values.onFDepartment({ target: { value: 'Эмнэлгийн хэрэгсэл' } });
    assert.equal(admin.form().category, 'Анхны тусламж');
    assert.equal(admin.form().productType, 'medical');
    admin.updForm({ title: 'Ариун боолт TEST', price: '4,500', stock: '12', sku: 'MED-001', brand: 'Test Brand', manufacturer: 'Test Maker', country: 'KR', unit: 'хайрцаг', expiryDate: '2028-12-31', specifications: [{ name: 'Бүртгэлийн дугаар', value: 'TEST-123' }] });
    await admin.saveProduct();
    assert.equal(admin.state.formError, '');
    let product = store.read('products').find(p => p.sku === 'MED-001');
    assert.ok(product);
    assert.equal(product.specifications[0].value, 'TEST-123');
    assert.equal(product.productType, 'medical');
    admin.openEditProduct(product.id);
    assert.equal(admin.form().manufacturer, 'Test Maker');
    admin.updForm({ title: 'Ариун боолт TEST edited' });
    await admin.saveProduct();
    product = store.read('products').find(p => p.sku === 'MED-001');
    assert.equal(product.expiryDate, '2028-12-31');
    assert.equal(store.catalog.productInfo(product).some(s => s.name === 'Бүртгэлийн дугаар' && s.value === 'TEST-123'), true);
    const tax = store.read('taxonomy');
    assert.equal(store.catalog.filterProducts(store.read('products'), tax, { department: 'Эмнэлгийн хэрэгсэл' }).length, 1);
    assert.equal(store.catalog.filterProducts(store.read('products'), tax, { q: 'MED-001' }).length, 1);
    assert.equal(store.catalog.filterProducts(store.read('products'), tax, { q: 'TEST-123' }).length, 1);
    assert.equal(store.catalog.filterProducts(store.read('products'), tax, { department: 'Гэр ахуй', q: 'MED-001' }).length, 0);
    admin.setState({ q: 'MED-001', pDepartment: 'Эмнэлгийн хэрэгсэл' });
    assert.equal(admin.renderVals().productList.length, 1);
    admin.setState({ q: '', pDepartment: '' });
    admin.setState({ form: { ...admin.blankForm(), title: 'Duplicate', price: '100', stock: '1', sku: 'med-001' }, editId: null, productSaved: false });
    await admin.saveProduct();
    assert.match(admin.state.formError, /SKU/);
    admin.updForm({ sku: '', price: '-100' }); await admin.saveProduct(); assert.ok(admin.state.formError);
    admin.updForm({ price: '100', stock: '1.5' }); await admin.saveProduct(); assert.ok(admin.state.formError);
    admin.updForm({ stock: '0', category: 'Missing' }); await admin.saveProduct(); assert.ok(admin.state.formError);
  });
}

test('server rejects malformed catalog data and duplicate SKUs', async () => {
  const { validateProducts, validateTaxonomy } = await import('./functions/_catalog.js');
  const { store } = environment();
  assert.equal(validateProducts(store.read('products')), '');
  assert.equal(validateTaxonomy(store.read('taxonomy')), '');
  assert.ok(validateProducts([{ id: 1, title: 'x', price: -1, stock: 0 }]));
  assert.ok(validateProducts([{ id: 1, title: 'x', price: 1, stock: 0, sku: 'A' }, { id: 2, title: 'y', price: 1, stock: 1, sku: 'a' }]));
  assert.ok(validateTaxonomy({ categories: ['x'], badges: [], departments: ['A'], categoryDepartments: { x: 'unknown' } }));
});

test('local demo entry is unavailable on deployed hosts', () => {
  const env = environment({ hostname: 'nudema-mongolia.com', port: '', protocol: 'https:' });
  const admin = component(env, 'Nudema Admin.dc.html');
  admin.openLocalPreview();
  assert.equal(admin.state.authed, false);
  assert.equal(env.store.localPreview, false);
});

test('quota failures roll back taxonomy and products together', () => {
  const env = environment(), { store } = env;
  store.write('products', store.read('products'));
  store.write('taxonomy', store.read('taxonomy'));
  const before = [...env.mem.entries()];
  const storage = env.context.localStorage, realSet = storage.setItem;
  let failOnce = true;
  storage.setItem = (key, value) => { if (failOnce && key === store.KEYS.products) { failOnce = false; throw new Error('quota'); } realSet(key, value); };
  assert.equal(store.catalog.save({ categories: ['New'] }, []), false);
  assert.deepEqual([...env.mem.entries()], before);
});

test('catalog endpoint batches linked category renames and rejects orphan products', async () => {
  const { onRequestPut } = await import('./functions/api/admin/catalog.js');
  const { store } = environment();
  const db = require('./.test-db.cjs')();
  const context = payload => ({ env: { DB: db }, request: new Request('https://example.com/api/admin/catalog', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }) });
  const products = store.read('products'), taxonomy = store.read('taxonomy');
  for (const p of products) p.draft = true;
  const result = await onRequestPut(context({ products, taxonomy }));
  assert.equal(result.status, 200);
  const rows = db.sqlite.prepare('SELECT name,value FROM app_state ORDER BY name').all();
  assert.deepEqual(rows.map(row => row.name), ['products', 'taxonomy']);
  assert.deepEqual(JSON.parse(rows[0].value).map(({inventoryKey,...p}) => p), JSON.parse(JSON.stringify(products)));
  assert.deepEqual(JSON.parse(rows[1].value), JSON.parse(JSON.stringify(taxonomy)));
  const rejected = await onRequestPut(context({ taxonomy, products: [{ ...products[0], category: 'Orphan' }] }));
  assert.equal(rejected.status, 400);
  assert.deepEqual(db.sqlite.prepare('SELECT name,value FROM app_state ORDER BY name').all(), rows);
  db.sqlite.close();
});

test('QA16/17/18/20 publication, normalized duplicates, brand alias, grouped amounts',async()=>{
  const {store}=environment(), tax=store.read('taxonomy');
  const products=store.read('products'), p=products[0];
  const form={...store.catalog.formFields(p,tax),category:p.category,stock:'1',draft:false,images:['/p.webp'],desc:'Detail',options:[]};
  const validate=patch=>store.catalog.validateProduct({...form,...patch},[],null,tax);
  for(const price of ['69000','69 000','69,000']) assert.equal(validate({price}),'');
  for(const price of ['69 00','-1','1.5','','6,90,00']) assert.ok(validate({price}));
  assert.ok(validate({price:'10',images:[]}));
  const options=[{label:' 50ml',add:0},{label:'50ML ',add:100}];
  const {validateProducts}=await import('./functions/_catalog.js');
  assert.equal(validate({price:'100',options}),validateProducts([{...p,options}]));
  assert.ok(validateProducts([{...p,options}]));
  assert.equal(store.catalog.filterProducts([{...p,brand:'SP SKIN'}],tax,{q:'spskin'}).length,1);
});

test('QA16 search toggles between one available and all 29 matching products',()=>{
  const {context,store}=environment();
  const product=store.read('products')[0];
  store.write('products',Array.from({length:29},(_,id)=>({...product,id:id+1,brand:id%2?'SPSKIN':'SP SKIN',stock:id===0?1:0})));
  const nodes={};
  context.document={getElementById:id=>nodes[id]||=( {style:{}, value:'',addEventListener(name,fn){this[name]=fn}} )};
  context.URL=URL;
  context.location=new URL('https://example.invalid/search?q=spskin');
  context.history={replaceState(){}};
  test('storefront search combines price sorting, discount and availability with URL state',()=>{
  const {context,store}=environment();
  const product=store.read('products')[0];
  store.write('products',[{id:1,stock:1,price:500,original:1000},{id:2,stock:0,price:200,original:800},{id:3,stock:1,price:300,original:300}].map(p=>({...product,...p})));
  const nodes={};
  context.document={getElementById:id=>nodes[id]||={style:{},value:'',addEventListener(name,fn){this[name]=fn}}};
  context.URL=URL;
  context.location=new URL('https://example.invalid/search?sort=sale');
  context.history={replaceState(_,title,url){context.location=new URL(url,context.location)}};
  for(const file of ['storefront-policy.js','catalog-search.js']) vm.runInContext(fs.readFileSync(file,'utf8'),context);
  const ids=()=>Array.from(nodes.results.innerHTML.matchAll(/product-id="(\d+)"/g),m=>Number(m[1]));
  assert.deepEqual(ids(),[2,1]);
  nodes.availableOnly.checked=true;nodes.availableOnly.change();
  assert.deepEqual(ids(),[1]);
  nodes.orderBy.value='low';nodes.orderBy.change();
  assert.deepEqual(ids(),[3,1]);
  assert.equal(context.location.searchParams.get('sort'),'low');
  assert.equal(context.location.searchParams.get('available'),'1');
  nodes.availableOnly.checked=false;nodes.availableOnly.change();
  nodes.orderBy.value='high';nodes.orderBy.change();
  assert.deepEqual(ids(),[1,3,2]);
});

for (const file of ['storefront-policy.js','catalog-search.js']) vm.runInContext(fs.readFileSync(file,'utf8'),context);
  const count=()=>nodes.results.innerHTML.match(/product-id=/g).length;
  assert.equal(count(),29);
  nodes.availableOnly.checked=true;nodes.availableOnly.change();assert.equal(count(),1);
  nodes.availableOnly.checked=false;nodes.availableOnly.change();assert.equal(count(),29);
});

for (const file of ['Nudema Admin.dc.html','Nudema Admin Mobile.dc.html']) test(file+' QA17/18/20 editor validation and price round trip',async()=>{
  const env=environment(),admin=component(env,file);
  admin.reload();
  admin.setState({pView:'new',editId:null,form:admin.blankForm(),productSaved:false});
  assert.equal(admin.form().draft,true);
  admin.updForm({draft:false,title:'Test',stock:'3',price:'69 000',original:'70,000'});
  await admin.saveProduct();assert.match(admin.state.formError,/зураг/);
  admin.updForm({images:['/test.webp'],desc:'Detail',options:[{label:'50ml',add:'1 000'},{label:'50ML',add:''}]});
  await admin.saveProduct();assert.match(admin.state.formError,/давхардсан/);
  admin.updForm({options:[{label:'50ml',add:'1 000'}]});
  await admin.saveProduct();
  const saved=env.store.read('products')[0];
  assert.equal(saved.price,69000);assert.equal(saved.options[0].add,1000);
  assert.equal(admin.formFromProduct(saved).price,'69,000');
});

test('brand cards, exact brand searches and editor use a shared canonical name', () => {
  const { store } = environment(), catalog = store.catalog, tax = store.read('taxonomy');
  const rows = [
    { title: 'Serum', brand: ' SPSskin ' },
    { title: 'SP SKIN маск' },
    { title: 'ЭСПИСКИН — маск' },
    { title: 'Newderma Intensive PDRN' },
    { title: 'Newderma accessory', brand: 'Other' },
    { title: 'Newdermax cream' },
    { title: 'Serum', brand: 'SP SKIN' }
  ];
  assert.deepEqual(rows.map(catalog.brand), ['SPSKIN','SPSKIN','SPSKIN','Newderma','Other','','SPSKIN']);
  assert.equal(catalog.filterProducts(rows, tax, {brand:'spskin'}).length, 4);
  assert.equal(catalog.filterProducts(rows, tax, {q:'SPSskin'}).length, 4);
  assert.deepEqual(catalog.filterProducts(rows, tax, {brand:'Newderma'}), [rows[3]]);
  assert.equal(catalog.productInfo(rows[3])[0].value, 'Newderma');
  assert.equal(catalog.formFields(rows[0], tax).brand, 'SPSKIN');
  assert.equal(rows[0].brand, ' SPSskin ');
});

for (const file of ['Nudema Admin.dc.html','Nudema Admin Mobile.dc.html']) {
  test(file + ' recommendation priority saves with the published product', async () => {
    const env = environment(), admin = component(env, file);
    admin.reload();
    admin.setState({pView:'new',editId:null,form:admin.blankForm()});
    admin.updForm({title:'Newderma Serum',draft:false,price:'5000',stock:'1',desc:'Details',images:['/test.webp']});
    env.store.catalog.adminValues(admin).onHomePriority({target:{value:'2'}});
    await admin.saveProduct();
    const saved = env.store.read('products')[0];
    assert.equal(saved.homePriority,2);
    assert.equal(saved.showOnHome,true);
    assert.equal(saved.brand,'Newderma');
    assert.equal(admin.formFromProduct(saved).homePriority,2);
    const items = [{id:1},{id:2,homePriority:2},{id:3,homePriority:1},{id:4,homePriority:2}];
    assert.deepEqual(items.sort(env.store.catalog.byHomePriority).map(p=>p.id),[3,2,4,1]);
    const {validateProducts}=await import('./functions/_catalog.js');
    for (const homePriority of [-1,7,1.5,'1']) assert.match(validateProducts([{...saved,homePriority}]),/priority/);
  });
}

for (const file of ['Nudema Admin.dc.html','Nudema Admin Mobile.dc.html']) test(file+' product pair editor',async()=>{
  const env=environment(),admin=component(env,file);
  admin.reload();
  admin.setState({pView:'new',editId:null,form:admin.blankForm()});
  admin.updForm({title:'Pair test',draft:false,price:'5000',stock:'1',desc:'Details',images:['/test.webp']});
  const fields=()=>env.store.catalog.adminValues(admin);
  for (const value of ['2','2','3']) fields().addPair({target:{value}});
  assert.equal(fields().pairCount,2);
  fields().pairRows[0].remove();
  await admin.saveProduct();
  assert.deepEqual(Array.from(env.store.read('products')[0].pairIds),[3]);
});

for (const file of ['Nudema Admin.dc.html','Nudema Admin Mobile.dc.html']) test(file+' persists optional variant media',async()=>{
  const env=environment(),admin=component(env,file);
  admin.reload();
  const option={label:'Pink 40mm', add:5000, img:'/api/images/qa.webp', desc:'40 mm'};
  admin.setState({pView:'new',editId:null,form:admin.blankForm()});
  admin.updForm({title:'Roll',draft:false,price:'65000',stock:'3',desc:'Common',images:['/common.webp'],options:[option]});
  await admin.saveProduct();
  const saved=env.store.read('products')[0];
  assert.deepEqual(JSON.parse(JSON.stringify(saved.options[0])),option);
  const reopened=admin.formFromProduct(saved).options[0];
  assert.equal(reopened.img,option.img);
  assert.equal(reopened.desc,option.desc);
  const {validateProducts}=await import('./functions/_catalog.js');
  assert.equal(validateProducts([saved]),'');
  assert.ok(validateProducts([{...saved,options:[{...option,img:'https://example.invalid/a.webp'}]}]));
});

test('draft promotion cannot be enabled by a stale product editor', async () => {
  const {saveProducts} = await import('./functions/_inventory.js');
  const {ensureSchema} = await import('./functions/_lib.js');
  const db = require('./.test-db.cjs')();
  await ensureSchema(db);
  const draft = {...environment().store.read('products')[0],draft:true,showOnHome:false};
  const products = await saveProducts(db,[draft],[]);
  const next = await saveProducts(db,[{...products[0],showOnHome:true}],products);
  assert.equal(next[0].showOnHome,false);
  db.sqlite.close();
});
