/* Sample data for previewing Trend Table without Tableau. Open dev/preview.html?scenario=<name>&cfg={...} */
/* global MockTableau */
(function () {
  function rng (seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
  const TYPES = [
    ['Incoming Funds', [['Topup', 62000], ['RTGS Transfer', 2100], ['IPS Transfer', 118000], ['International Incoming Transfer', 560]]],
    ['Outgoing Bank Transfer', [['RTGS Transfer', 900], ['IPS Transfer', 99000]]],
    ['Mada Card Transactions', [['ATM Withdrawal', 10500], ['E-Commerce Purchase', 108000], ['Point of Sale Purchase', 380000]]],
    ['Visa Card Transactions', [['ATM Withdrawal', 4200], ['E-Commerce Purchase', 47000], ['Point of Sale Purchase', 51000]]],
    ['International Transfer', [['Outbound Remittance', 33000]]],
    ['Sadad Payments', [['Bill Payment', 6000]]],
    ['Internal Transfer', [['Between D360 Accounts', 59000]]]
  ];
  const CHANNELS = [['App', 0.82], ['Web', 0.18]];
  // daily retail transactions, 1 Oct – today, by Type › Sub Type (and a Channel filter)
  function retail (M, opt) {
    const rnd = rng(7); const today = new Date(); const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const cols = ['DAY(effective_dt)', 'Transaction Type', 'Transaction Sub Type', 'Channel', 'SUM(Number of Transactions)', 'SUM(Amount (SAR))', 'CNTD(Customers)'];
    const data = [];
    for (let t = end - 75 * 864e5; t <= end; t += 864e5) {
      const d = new Date(t); const wk = [0.8, 1.1, 1.05, 1, 1, 0.85, 0.8][d.getUTCDay()]; const sal = d.getUTCDate() >= 25 && d.getUTCDate() <= 28 ? 1.5 : 1;
      TYPES.forEach(([ty, subs]) => subs.forEach(([s, b]) => CHANNELS.forEach(([ch, sh]) => {
        const n = Math.round(b * sh * wk * sal * (0.85 + rnd() * 0.3)); const amt = n * (s.includes('Remit') ? 1800 : s.includes('Purchase') ? 120 : 650) * (0.9 + rnd() * 0.2); const cu = Math.round(n * (0.55 + rnd() * 0.1));
        data.push([M.dv(M.iso(d), d, `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`), M.dv(ty, ty, ty), M.dv(s, s, s), M.dv(ch, ch, ch), M.dv(n, n, n.toLocaleString('en-US')), M.dv(amt, amt, 'SAR ' + Math.round(amt).toLocaleString('en-US')), M.dv(cu, cu, cu.toLocaleString('en-US'))]);
      })));
    }
    const enc = [{ id: 'date', field: M.field(cols[0]) }, { id: 'rows', field: M.field(cols[1]) }, { id: 'rows', field: M.field(cols[2]) }, { id: 'values', field: M.field(cols[4]) }];
    if (opt.multi) enc.push({ id: 'values', field: M.field(cols[5]) }, { id: 'values', field: M.field(cols[6]) });
    if (opt.filter) enc.push({ id: 'filters', field: M.field(cols[3]) });
    return { columns: cols, types: ['date', 'string', 'string', 'string', 'float', 'float', 'float'], data, encodings: enc };
  }
  MockTableau.scenario('retail', (M) => retail(M, { multi: true, filter: true }));
  MockTableau.scenario('simple', (M) => retail(M, {}));
  // a text period (Formatted Date) and one row dimension
  MockTableau.scenario('monthly', (M) => {
    const rnd = rng(3); const months = ['Jan-2026', 'Feb-2026', 'Mar-2026', 'Apr-2026', 'May-2026', 'Jun-2026', 'Jul-2026', 'Aug-2026', 'Sep-2026', 'Oct-2026', 'Nov-2026', 'Dec-2026'];
    const cols = ['Formatted Date', 'Product', 'SUM(Disbursed Amount (SAR))'];
    const data = [];
    months.forEach((m, i) => ['Personal Finance', 'Auto Finance', 'Credit Card', 'BNPL'].forEach((p, j) => { const v = (40 - j * 8) * 1e6 * (1 + i * 0.05) * (0.85 + rnd() * 0.3) * (i === 11 ? 0.45 : 1); data.push([M.dv(m, m, m), M.dv(p, p, p), M.dv(v, v, 'SAR ' + (v / 1e6).toFixed(1) + 'M')]); }));
    return { columns: cols, types: ['string', 'string', 'float'], data, encodings: [{ id: 'date', field: M.field(cols[0]) }, { id: 'rows', field: M.field(cols[1]) }, { id: 'values', field: M.field(cols[2]) }] };
  });
  // no row dimension: one row
  MockTableau.scenario('one', (M) => { const r = retail(M, {}); r.encodings = r.encodings.filter((e) => e.id !== 'rows'); return r; });
  MockTableau.scenario('cascade', (M) => { const r = retail(M, {}); r.encodings = r.encodings.filter((e) => e.id !== 'rows').concat([{ id: 'filters', field: M.field('Transaction Type') }, { id: 'filters', field: M.field('Transaction Sub Type') }]); return r; });
  MockTableau.scenario('empty', () => ({ columns: [], data: [], encodings: [] }));
})();
