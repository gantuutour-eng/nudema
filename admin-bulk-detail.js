(function (root) {
  'use strict';
  const MiB = 1024 * 1024;
  const limits = { rows: 40, jsonBytes: 65 * MiB, allBytes: 48 * MiB, imageBytes: 6 * MiB };

  function decodeWebp(source) {
    const base64 = source?.base64;
    if (typeof source?.name !== 'string' || source.name.length > 120 ||
        !/^[^/\\\x00-\x1f]+\.webp$/iu.test(source.name) || typeof base64 !== 'string' ||
        !base64.length || base64.length % 4 || base64.length > Math.ceil(limits.imageBytes / 3) * 4 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new Error('WebP файлын нэр буюу base64 өгөгдөл буруу байна.');
    const binary = atob(base64);
    const n = binary.length;
    if (n < 30 || n > limits.imageBytes) throw new Error('Нэг зураг 6 MB-аас ихгүй байна.');
    const u = i => binary.charCodeAt(i);
    const u16 = i => u(i) + 256 * u(i + 1);
    const u24 = i => u16(i) + 65536 * u(i + 2);
    const u32 = i => u24(i) + 16777216 * u(i + 3);
    if (binary.slice(0, 4) !== 'RIFF' || binary.slice(8, 12) !== 'WEBP' || u32(4) + 8 !== n ||
        u32(16) + (u32(16) % 2) + 20 > n) throw new Error('Зургийн WebP бүтэц буруу байна.');
    let width, height;
    switch (binary.slice(12, 16)) {
      case 'VP8X':
        if (u32(16) !== 10 || (u(20) & 2)) throw new Error('Хөдөлгөөнт зураг дэмжихгүй.');
        width = u24(24) + 1; height = u24(27) + 1;
        break;
      case 'VP8 ':
        if (u(23) !== 0x9d || u(24) !== 0x01 || u(25) !== 0x2a) throw new Error('WebP өгөгдөл гэмтсэн байна.');
        width = u16(26) & 0x3fff; height = u16(28) & 0x3fff;
        break;
      case 'VP8L':
        if (u(20) !== 0x2f) throw new Error('WebP өгөгдөл гэмтсэн байна.');
        width = (u16(21) & 0x3fff) + 1;
        height = ((u(22) >> 6) | (u(23) << 2) | ((u(24) & 15) << 10)) + 1;
        break;
      default: throw new Error('WebP зураг танигдсангүй.');
    }
    if (width < 720 || width > 2000 || height < 1 || height > 30000 || width * height > 32000000) {
      throw new Error('Зургийн өргөн 720–2,000 px, өндөр 30,000 px-аас ихгүй байна (дээд хэмжээ 32 мегапиксел).');
    }
    return { name: source.name, blob: new Blob([Uint8Array.from(binary, s => s.charCodeAt(0))], { type: 'image/webp' }), width, height };
  }

  async function checkReadable(image) {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(image.blob);
      try {
        if (bitmap.width !== image.width || bitmap.height !== image.height) throw new Error('Зургийн хэмжээ буруу байна.');
      } finally { bitmap.close(); }
      return;
    }
    const url = URL.createObjectURL(image.blob);
    try {
      const loaded = await new Promise((resolve, reject) => {
        const node = new Image();
        node.onload = () => resolve(node);
        node.onerror = () => reject(new Error('WebP зургийг уншиж чадсангүй.'));
        node.src = url;
      });
      if (loaded.naturalWidth !== image.width || loaded.naturalHeight !== image.height) throw new Error('Зургийн хэмжээ буруу байна.');
    } finally { URL.revokeObjectURL(url); }
  }

  async function preflight(doc, manifest, readable = checkReadable) {
    const list = Array.isArray(doc) ? doc : doc?.rows;
    if (!Array.isArray(list) || !list.length || list.length > limits.rows) throw new Error('JSON файлд 1–40 бүтээгдэхүүн оруулна уу.');
    if (!Array.isArray(manifest)) throw new Error('Бүтээгдэхүүний жагсаалт олдсонгүй.');
    const seen = new Set();
    let bytes = 0;
    // Check source budget before decoding any of the images.
    for (const source of list) {
      for (const detail of [source?.pc, source?.mobile]) {
        bytes += typeof detail?.base64 === 'string' ? detail.base64.length * 0.75 : 0;
      }
    }
    if (bytes > limits.allBytes) throw new Error('Бүх зургийн нийт хэмжээ 48 MB-аас их байна.');
    const rows = [];
    for (const source of list) {
      const sku = typeof source?.sku === 'string' && source.sku.length <= 100 ? source.sku : '';
      const row = { sku, title: '', error: '' };
      rows.push(row);
      try {
        if (!sku || sku !== sku.trim()) throw new Error('SKU-г өөрчлөлтгүй текстээр оруулна уу.');
        if (seen.has(sku)) throw new Error('SKU файлд давхардсан байна.');
        seen.add(sku);
        const products = manifest.filter(p => p.sku === sku);
        if (products.length !== 1) throw new Error('SKU яг нэг бүтээгдэхүүнтэй таарах ёстой.');
        const p = products[0];
        row.title = p.title || '';
        if (!p.block) throw new Error('Өмнө нь оруулсан нэг үндсэн зургийн блок шаардлагатай.');
        row.id = p.id;
        row.expected = p.block;
        try { row.pc = decodeWebp(source.pc); await readable(row.pc); } catch (e) { throw new Error('PC: ' + e.message); }
        try { row.mobile = decodeWebp(source.mobile); await readable(row.mobile); } catch (e) { throw new Error('Гар утас: ' + e.message); }
      } catch (e) { row.error = e.message; }
    }
    return rows;
  }

  const endpoint = '/api/admin/detail-art';
  async function request(url, init) {
    const options = { credentials: 'same-origin', cache: 'no-store', ...init };
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') options.signal ||= AbortSignal.timeout(45000);
    const response = await fetch(url, options);
    let data;
    try { data = await response.json(); } catch {}
    if (!response.ok || !data || data.ok === false) {
      throw Object.assign(new Error(data?.error || 'Холболтын алдаа (' + response.status + ').'), { status: response.status });
    }
    return data;
  }
  const latest = async () => (await request(endpoint)).products;

  async function upload(image) {
    const form = new FormData();
    form.append('file', image.blob, image.name);
    form.append('profile', 'detail-v3');
    form.append('width', String(image.width));
    form.append('height', String(image.height));
    const { url } = await request('/api/admin/images', { method: 'POST', body: form });
    if (typeof url !== 'string' || !url.startsWith('/api/images/')) throw new Error('Зургийн URL олдсонгүй.');
    return url;
  }

  function hasSaved(products, row, pc, mobile) {
    const matched = products.filter(p => p.sku === row.sku);
    return matched.length === 1 && matched[0].id === row.id &&
        matched[0].block?.pc === pc && matched[0].block?.mobile === mobile;
  }

  async function apply(rows, report, io = { upload, latest, request }) {
    if (!Array.isArray(rows) || !rows.length || rows.some(row => row.error || !row.pc || !row.mobile)) {
      throw new Error('Эхлээд файлын бүх мөрийг шалгана уу.');
    }
    const manifest = await io.latest();
    let stop = false;
    for (const [index, row] of rows.entries()) {
      if (stop) { report(index, 'Хийгдээгүй: нэвтрэх эрхийг дахин шалгана уу.', false); continue; }
      if (!hasSaved(manifest, row, row.expected.pc, row.expected.mobile)) {
        report(index, 'Жагсаалтад өөрчлөлт орсон. Файлыг дахин шалгана уу.', false);
        continue;
      }
      let pc, mobile;
      let attempted = false;
      try {
        pc = await io.upload(row.pc);
        mobile = await io.upload(row.mobile);
        attempted = true;
        const saved = await io.request(endpoint, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sku: row.sku, id: row.id, expected: row.expected, pc, mobile }),
        });
        if (saved.ok !== true || saved.sku !== row.sku || saved.id !== row.id || saved.pc !== pc || saved.mobile !== mobile) {
          throw new Error('Хадгалсан мэдээллийг баталгаажуулж чадсангүй.');
        }
        report(index, 'Амжилттай хадгалсан', true);
      } catch (e) {
        let recovered = false;
        if (attempted && ![400, 401, 403, 409, 413].includes(e.status)) {
          try { recovered = hasSaved(await io.latest(), row, pc, mobile); } catch {}
        }
        if (recovered) report(index, 'Амжилттай хадгалсныг дахин шалгав', true);
        else if (attempted && ![400, 401, 403, 409, 413].includes(e.status)) {
          report(index, 'Хадгалсан эсэх нь баталгаажаагүй. Дахин шалгана уу.', false);
        } else report(index, 'Хадгалаагүй: ' + e.message, false);
        stop = e.status === 401 || e.status === 403;
      }
    }
  }

  function setup() {
    const file = document.getElementById('batch-file');
    if (!file) return;
    const button = document.getElementById('batch-apply');
    const live = document.getElementById('batch-status');
    const table = document.getElementById('batch-rows');
    let rows = [], cells = [];
    function lock(value) { file.disabled = value; button.disabled = value || !rows.length || rows.some(r => r.error); }
    function draw() {
      table.replaceChildren();
      cells = rows.map(row => {
        const tr = document.createElement('tr');
        const describe = img => img ? img.name + ' · ' + img.width + ' × ' + img.height : '—';
        for (const value of [row.sku, row.title, describe(row.pc), describe(row.mobile), row.error || 'Бэлэн']) {
          const td = document.createElement('td');
          td.textContent = value;
          tr.append(td);
        }
        table.append(tr);
        return tr.lastElementChild;
      });
    }
    file.addEventListener('change', async () => {
      const picked = file.files[0];
      if (!picked) return;
      lock(true); rows = []; draw();
      try {
        if (picked.size > limits.jsonBytes) throw new Error('JSON файлын хэмжээ 65 MB-аас ихгүй байна.');
        live.textContent = 'Файл болон SKU шалгаж байна…';
        rows = await preflight(JSON.parse(await picked.text()), await latest());
        draw();
        const ready = rows.filter(r => !r.error).length;
        live.textContent = 'Шалгасан: ' + rows.length + ' · Бэлэн: ' + ready + ' · Алдаатай: ' + (rows.length - ready) +
          '. Одоогоор өөрчлөлт хийгээгүй.';
      } catch (e) {
        live.textContent = 'Шалгаж чадсангүй: ' + e.message;
      } finally { lock(false); file.value = ''; }
    });
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      lock(true);
      let ok = 0, failed = 0;
      live.textContent = 'Байршуулж байна. Энэ хуудсыг нээлттэй байлгана уу.';
      try {
        await apply(rows, (i, message, success) => {
          cells[i].textContent = message;
          success ? ok++ : failed++;
          live.textContent = 'Хадгалсан: ' + ok + ' · Хадгалаагүй эсвэл баталгаажаагүй: ' + failed + ' / ' + rows.length;
        });
      } catch (e) {
        live.textContent = 'Байршуулалт эхлээгүй: ' + e.message;
      } finally { rows = []; lock(false); }
    });
    latest().then(() => { file.disabled = false; live.textContent = 'JSON файл сонгоно уу.'; }).catch(e => {
      live.textContent = 'Эхлээд админ хуудсанд зөв эрхтэйгээр нэвтэрнэ үү. ' + e.message;
    });
    window.addEventListener('beforeunload', event => {
      if (rows.length && file.disabled) { event.preventDefault(); event.returnValue = ''; }
    });
  }

  if (typeof module === 'object' && module.exports) module.exports = { decodeWebp, preflight, apply };
  else if (root.document) setup();
})(typeof window === 'object' ? window : globalThis);
