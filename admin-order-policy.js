(function (root) {
  'use strict';
  const TIME_ZONE = 'Asia/Ulaanbaatar';
  const PAID = new Set(['paid', 'shipping', 'done']);
  const valid = new Set(['pending', ...PAID, 'cancel']);
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const pad = n => String(n).padStart(2, '0');
  const orderStatus = (order, legacy = {}) => {
    // The stored order is authoritative; the old map is only a fallback for old drafts.
    const status = order.status || legacy[order.no];
    return status === 'cancelled' ? 'cancel' : valid.has(status) ? status : 'pending';
  };
  const isPaid = status => PAID.has(status);
  const matches = (status, filter) => !valid.has(filter) || status === filter;
  function civilTime(date) {
    const p = Object.fromEntries(fmt.formatToParts(date).map(({ type, value }) => [type, value]));
    return { date: p.year + '-' + p.month + '-' + p.day, year: Number(p.year), month: Number(p.month), day: Number(p.day), hour: p.hour, minute: p.minute };
  }
  function orderTime(order) {
    const createdAt = typeof order.createdAt === 'string' ? order.createdAt : '';
    if (/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/i.test(createdAt)) {
      const date = new Date(createdAt);
      if (Number.isFinite(date.valueOf())) return civilTime(date);
    }
    // Historical records without a zoned timestamp keep their recorded date and time.
    const date = String(order.date || '');
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!match) return { date };
    return { date, year: Number(match[1]), month: Number(match[2]), day: Number(match[3]),
      hour: pad(order.hour || 0), minute: pad(order.minute || 0) };
  }
  function orderDateLabel(order, t = orderTime(order)) {
    return t.day ? t.month + '-р сар ' + t.day + ', ' + t.hour + ':' + t.minute : t.date;
  }
  function reportingCalendar(now = new Date()) {
    const time = civilTime(now);
    const start = Date.UTC(time.year, time.month - 1, time.day);
    return { ...time, weekday: new Date(start).getUTCDay(),
      dayKey(n) { return new Date(start - n * 86400000).toISOString().slice(0, 10); } };
  }
  function matchesOrder(o, q, from, to) {
    if ((from && o.rawDate < from) || (to && o.rawDate > to)) return false;
    const fields = [o.no, o.customer, o.user, o.phone, o.cust?.phone, ...o.items.map(i => i.title || i.name)];
    const normalize = text => String(text || '').toLowerCase().replace(/[\s-]/g,'');
    return fields.some(value => normalize(value).includes(normalize(q)));
  }
  function returnQuantities(order) {
    const counts = [];
    for (const item of order.items) {
      const value = root.prompt([item.title, item.optionLabel, 'Хүлээн авсан, дахин борлуулах боломжтой тоо (0–' + item.qty + ')'].filter(Boolean).join(' · '), '0');
      if (value === null) return;
      if (!/^\d+$/.test(value) || Number(value) > item.qty) return root.alert('Тоо буруу байна.');
      counts.push(Number(value));
    }
    if (root.confirm('Буцаалтыг нэг удаа батлах уу? ' + counts.join(', '))) return counts;
  }
  const api = Object.freeze({ matchesOrder, returnQuantities, orderStatus, isPaid, matches, orderTime, orderDateLabel, reportingCalendar });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NudemaAdminOrderPolicy = api;
})(typeof window === 'object' ? window : globalThis);
