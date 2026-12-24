/* Sample data for previewing Time Chart without Tableau. Open dev/preview.html?scenario=<name>&cfg={...} */
/* global MockTableau */
(function () {
  function rng (seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
  // daily funding by type, 1 Dec 2025 – 2 Dec 2026 (amounts in SAR, shown like Tableau "1,857.9M")
  function daily (M, withColor) {
    const rnd = rng(11);
    const columns = ['DAY(effective_dt)', ...(withColor ? ['Transaction Sub-Type for Group'] : []), 'SUM(Total Amount)'];
    const types = ['date', ...(withColor ? ['string'] : []), 'float'];
    const data = [];
    for (let t = Date.UTC(2025, 11, 1); t <= Date.UTC(2026, 11, 2); t += 864e5) {
      const d = new Date(t); const mi = (d.getUTCFullYear() - 2025) * 12 + d.getUTCMonth() - 11; const growth = 1 + mi * 0.035;
      const wk = [0.8, 1.15, 1.1, 1.05, 1.0, 0.75, 0.7][d.getUTCDay()];
      const sal = d.getUTCDate() >= 24 && d.getUTCDate() <= 28 ? 2.6 : 0.75;
      const a = 51e6 * growth * wk * sal * (0.85 + rnd() * 0.3); const b = 62e6 * growth * 1.05 * wk * (0.85 + rnd() * 0.3);
      const fmt = (v) => (v / 1e6).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'M';
      const dd = M.dv(M.iso(d), d, M.fmtDay(d));
      if (withColor) { data.push([dd, M.dv('Salary transfer', 'Salary transfer', 'Salary transfer'), M.dv(a, a, fmt(a))]); data.push([dd, M.dv('Other incoming', 'Other incoming', 'Other incoming'), M.dv(b, b, fmt(b))]); } else { const v = a + b; data.push([dd, M.dv(v, v, fmt(v))]); }
    }
    const encodings = [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[columns.length - 1]) }];
    if (withColor) encodings.push({ id: 'color', field: M.field(columns[1]) });
    // parameters, to try the parameter bar, {Param} in the title and a reference line from a parameter
    const params = [{ name: 'Date Duration', value: 'Daily', list: ['Daily', 'Weekly', 'Monthly'] }, { name: 'Daily Target', value: 150000000, formatted: '150,000,000', dataType: 'float' }];
    return { columns, types, data, encodings, params };
  }
  MockTableau.scenario('funding', (M) => daily(M, true));
  MockTableau.scenario('single', (M) => daily(M, false));
  // a text date like "Formatted Date": shown as it is (no Day / Week / Month buttons)
  MockTableau.scenario('textDate', (M) => {
    const MONTHS = ['December-2025', 'January-2026', 'February-2026', 'March-2026', 'April-2026', 'May-2026', 'June-2026', 'July-2026', 'August-2026', 'September-2026', 'October-2026', 'November-2026', 'December-2026'];
    const A = [1538.1, 1692.9, 1492.0, 1824.4, 1783.3, 1949.6, 1895.6, 2256.1, 2095.0, 2138.8, 2043.5, 1945.3, 144.0];
    const B = [1857.9, 2140.1, 1923.1, 2470.9, 2384.9, 2535.9, 2533.3, 3051.0, 2915.8, 3332.7, 3276.1, 3326.7, 270.4];
    const columns = ['Formatted Date', 'Transaction Sub-Type for Group', 'SUM(Total Amount)'];
    const data = [];
    MONTHS.forEach((m, i) => [['Salary transfer', A[i]], ['Other incoming', B[i]]].forEach(([g, v]) => { const x = v * 1e6; data.push([M.dv(m, m, m), M.dv(g, g, g), M.dv(x, x, v.toLocaleString('en-US', { minimumFractionDigits: 1 }) + 'M')]); }));
    return { columns, types: ['string', 'string', 'float'], data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'color', field: M.field(columns[1]) }, { id: 'value', field: M.field(columns[2]) }] };
  });
  // several measures on Value (each a series): Principal + Profit + Fee paid, and the Total as a line
  MockTableau.scenario('measures', (M) => {
    const rnd = rng(5);
    const columns = ['DAY(Paid Date)', 'Product', 'SUM(Principal Paid (SAR))', 'SUM(Profit Paid (SAR))', 'SUM(Managment Fee (SAR))', 'SUM(Total Paid (SAR))'];
    const data = [];
    for (let t = Date.UTC(2026, 5, 1); t <= Date.UTC(2026, 11, 14); t += 864e5) {
      const d = new Date(t); const g = 1 + ((t - Date.UTC(2026, 5, 1)) / 864e5) * 0.004;
      const pr = 700e3 * g * (0.7 + rnd() * 0.6); const pf = pr * (0.17 + rnd() * 0.04); const fe = pr * (0.025 + rnd() * 0.01); const tot = pr + pf + fe;
      const f = (v) => M.dv(v, v, (v / 1e6).toFixed(1) + 'M');
      data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv('Personal', 'Personal', 'Personal'), f(pr), f(pf), f(fe), f(tot)]);
    }
    return { columns, types: ['date', 'string', 'float', 'float', 'float', 'float'], data,
      encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'color', field: M.field(columns[1]) }, ...columns.slice(2).map((c) => ({ id: 'value', field: M.field(c) }))] };
  });
  // amount, unique customers and transactions on Value, split by Channel (switch with the measure buttons)
  MockTableau.scenario('customers', (M) => {
    const rnd = rng(9);
    const columns = ['DAY(Txn Date)', 'Channel', 'SUM(Transaction Amount)', 'CNTD(Customer ID)', 'SUM(Transactions)'];
    const data = [];
    for (let t = Date.UTC(2026, 6, 1); t <= Date.UTC(2026, 11, 20); t += 864e5) {
      const d = new Date(t);
      [['App', 0.65], ['Web', 0.35]].forEach(([ch, sh]) => {
        const c = Math.round(9000 * sh * (0.8 + rnd() * 0.4)); const tx = Math.round(c * (1.3 + rnd() * 0.4)); const amt = tx * (850 + rnd() * 300);
        data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(ch, ch, ch), M.dv(amt, amt, 'SAR ' + Math.round(amt).toLocaleString('en-US')), M.dv(c, c, c.toLocaleString('en-US')), M.dv(tx, tx, tx.toLocaleString('en-US'))]);
      });
    }
    return { columns, types: ['date', 'string', 'float', 'int', 'int'], data,
      encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'color', field: M.field(columns[1]) }, ...columns.slice(2).map((c) => ({ id: 'value', field: M.field(c) }))] };
  });
  // approvals by how fast they were booked (several counts that add up to the total)
  MockTableau.scenario('booking', (M) => {
    const rnd = rng(13);
    const columns = ['DAY(approved_date)', 'SUM(same_day)', 'SUM(same_week)', 'SUM(same_month)', 'SUM(later_month)', 'SUM(not_booked)'];
    const data = [];
    for (let t = Date.UTC(2025, 1, 1); t <= Date.UTC(2025, 5, 30); t += 864e5) {
      if (rnd() < 0.35) continue;
      const k = [rnd() * 3, rnd() * 2, rnd() * 1.4, rnd() * 0.8, rnd() * 4].map(Math.floor);
      data.push([M.dv(M.iso(new Date(t)), new Date(t), M.fmtDay(new Date(t))), ...k.map((v) => M.dv(v, v, String(v)))]);
    }
    return { columns, types: ['date', 'int', 'int', 'int', 'int', 'int'], data, encodings: [{ id: 'date', field: M.field(columns[0]) }, ...columns.slice(1).map((c) => ({ id: 'value', field: M.field(c) }))] };
  });
  MockTableau.scenario('empty', () => ({ columns: [], data: [], encodings: [] }));
})();
