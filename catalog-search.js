(function () {
  'use strict';
  var input = document.getElementById('searchInput');
  var results = document.getElementById('results'), empty = document.getElementById('empty'), summary = document.getElementById('summary');
  var group = document.getElementById('departmentSelect'), category = document.getElementById('categoryFilter');
  var sort = document.getElementById('orderBy');
  var available = document.getElementById('availableOnly');
  var tax, products, brand;
  function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]; }); }
  function options(values, selected, label) {
    return '<option value="">' + label + '</option>' + values.map(function (v) { return '<option value="' + esc(v) + '"' + (v === selected ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('');
  }
  function categories(selected) {
    category.innerHTML = options(tax.categories.filter(function (c) { return !group.value || tax.categoryDepartments[c] === group.value; }), selected, 'Бүх ангилал');
  }
  function load() {
    var query = new URLSearchParams(location.search);
    products = NudemaStore.read('products') || [];
    tax = NudemaStore.catalog.normalizeTaxonomy(NudemaStore.read('taxonomy'));
    sort.value = query.get('sort') || '';
    available.checked = query.get('available') === '1';
    brand = NudemaStore.catalog.brand({brand:query.get('brand')});
    input.value = brand || query.get('q') || '';
    group.innerHTML = options(tax.departments, query.get('department') || '', 'Бүх бүлэг');
    categories(query.get('category') || '');
    render(false);
  }
  function render(updateUrl) {
    var filtered = NudemaStore.catalog.filterProducts(products, tax, { brand: brand, q: brand ? '' : input.value, department: group.value, category: category.value });
    if (available.checked) filtered = filtered.filter(window.NudemaStorefront.inStock);
    if (sort.value === 'sale') filtered = filtered.filter(p => Number(p.original) > Number(p.price))
      .sort((a,b) => a.price/a.original - b.price/b.original);
    if (sort.value === 'low' || sort.value === 'high') filtered.sort((a,b) => (a.price-b.price)*(sort.value === 'low' ? 1 : -1));
    if (!sort.value) filtered = window.NudemaStorefront.prioritizeStock(filtered);
    results.innerHTML = filtered.map(function (p) {
      return '<nudema-product-card product-id="' + esc(p.id) + '"></nudema-product-card>';
    }).join('');
    summary.textContent = filtered.length + ' бүтээгдэхүүн'; empty.style.display = filtered.length ? 'none' : 'block'; results.style.display = filtered.length ? 'grid' : 'none';
    if (updateUrl) {
      var url = new URL(location.href);
      [['sort',sort.value], ['available', available.checked ? '1' : ''], ['brand', brand], ['q', brand ? '' : input.value.trim()], ['department', group.value], ['category', category.value]].forEach(function (pair) { if (pair[1]) url.searchParams.set(pair[0], pair[1]); else url.searchParams.delete(pair[0]); });
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }
  sort.addEventListener('change', function () { render(true); });
  available.addEventListener('change', function () { render(true); });
  input.addEventListener('input', function () { brand = ''; render(true); });
  group.addEventListener('change', function () { categories(''); render(true); });
  category.addEventListener('change', function () { render(true); });
  window.addEventListener('popstate', load);
  NudemaStore.subscribe(function (name) { if (!name || name === 'products' || name === 'taxonomy') load(); });
  load();
})();
