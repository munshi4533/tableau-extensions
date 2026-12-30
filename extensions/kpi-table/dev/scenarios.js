/* Sample data for previewing KPI Table without Tableau. Open dev/preview.html?scenario=<name>&cfg={...} */
/* global MockTableau */
(function () {
  function rng (seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const PARAMS = [
    { name: 'Date Duration', value: 'Monthly', list: ['Monthly', 'Weekly', 'Daily'] },
    { name: 'Dimension 1', value: 'All', list: ['All', 'Nationality Group', 'Salary Tier', 'Employer Bank', 'Age Group', 'Gender'] },
    { name: 'Dimension 2', value: 'All', list: ['All', 'Employment Status', 'Income Source'] },
    { name: 'Month Basis', value: 'Calendar', list: ['Calendar', 'Salary cycle'] }
  ];
  const SPLIT = { 'Nationality Group': ['Saudi', 'Expat'], 'Salary Tier': ['< 5K', '5K–10K', '> 10K'], 'Employer Bank': ['Bank A', 'Bank B', 'Bank C'], 'Age Group': ['18–29', '30–44', '45+'], Gender: ['Female', 'Male'], 'Employment Status': ['Government', 'Private'], 'Income Source': ['Salary', 'Other'] };
  function build (M, opt) {
    const r = rng(7); const now = new Date();
    const dur = M.param('Date Duration', 'Monthly'); const d1 = M.param('Dimension 1', 'All');
    // the periods (labels like the Formatted Date field)
    const periods = [];
    if (dur === 'Monthly') { const y0 = now.getUTCFullYear() - 1; for (let i = 0; i < 24; i++) { const y = y0 + Math.floor(i / 12); if (y === now.getUTCFullYear() && i % 12 > now.getUTCMonth()) break; periods.push({ label: `${MON[i % 12]}-${y}`, f: (i + 1) / 24, part: y === now.getUTCFullYear() && i % 12 === now.getUTCMonth() ? now.getUTCDate() / 31 : 1 }); } }
    if (dur === 'Weekly') for (let i = 0; i < 20; i++) { const w = ((now.getUTCMonth() * 4 + 33 + i) % 52) + 1; periods.push({ label: `W${w}-${now.getUTCFullYear()}`, f: (i + 4) / 24, part: i === 19 ? 0.5 : 1 / 4.3 }); }
    if (dur === 'Daily') for (let i = 0; i < 21; i++) { const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 20 + i)); periods.push({ label: `${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}`, f: 0.95, part: (i === 20 ? 0.4 : 1) / 30 * (t.getUTCDate() >= 25 && t.getUTCDate() <= 28 ? 3 : 0.8) }); }
    const segs = d1 === 'All' ? ['All'] : SPLIT[d1];
    const cols = ['Formatted Date', 'Dimension 1', 'Dimension 2', 'Dimension 3', 'AGG(No. of Salary Customers)', 'AGG(New Customers)', 'AGG(Retained Customers)', 'AGG(Retention Rate)', 'AGG(Customers with No Salary Received)', 'AGG(Total Salary Transfers)', 'AGG(Avg Transfers per Customer)', 'AGG(Total Salary Amount (SAR))', 'AGG(Avg Salary per Customer (SAR))', 'AGG(Lending Customers)'];
    const data = [];
    periods.forEach((p) => segs.forEach((s, si) => {
      const share = segs.length === 1 ? 1 : (si === 0 ? 0.62 : 0.38 / (segs.length - 1));
      const c = Math.max(1, 900 * Math.pow(6, p.f) * share * p.part * (0.85 + r() * 0.3));
      const tx = c * (1.1 + r() * 0.2); const amt = c * (4200 + p.f * 900) * (0.9 + r() * 0.2);
      const n = (v) => M.dv(v, v, Math.round(v).toLocaleString('en-US'));
      const d = (v, k) => M.dv(v, v, v.toFixed(k));
      const pc = (v) => M.dv(v, v, (v * 100).toFixed(1) + '%');
      const t = (v) => M.dv(v, v, v);
      data.push([t(p.label), t(s), t('All'), t('All'), n(c), n(c * (0.3 + r() * 0.2)), n(c * (0.5 + r() * 0.15)), pc(0.55 + r() * 0.25), n(c * (0.08 + r() * 0.12)), n(tx), d(tx / c, 1), n(amt), n(amt / c), n(c * (0.003 + r() * 0.002))]);
    }));
    const metrics = cols.slice(4).filter((x, i) => !opt.few || i < 3);
    return {
      columns: cols, types: cols.map((x, i) => (i < 4 ? 'string' : 'float')), data, params: PARAMS,
      encodings: [{ id: 'period', field: M.field('Formatted Date') }, ...metrics.map((n) => ({ id: 'metrics', field: M.field(n) })), ...['Dimension 1', 'Dimension 2', 'Dimension 3'].map((n) => ({ id: 'breakdown', field: M.field(n) }))]
    };
  }
  MockTableau.scenario('salary', (M) => build(M, {}));
  MockTableau.scenario('few', (M) => build(M, { few: true }));
  // like the loans dashboard: parameters created out of order, a bucket breakdown that arrives in a mixed order
  MockTableau.scenario('tenor', (M) => {
    const t = (v) => M.dv(v, v, v); const n = (v) => M.dv(v, v, Math.round(v).toLocaleString('en-US'));
    const B = ['60+ Months', 'Unknown', '36 to 60 Months', '12 to 24 Months', '3 to 9 Months'];
    const W = { '60+ Months': 0.08, Unknown: 0.04, '36 to 60 Months': 0.36, '12 to 24 Months': 0.32, '3 to 9 Months': 0.2 };
    const data = []; const now = new Date();
    for (let i = 5; i >= 0; i--) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)); const lab = `${MON[d.getUTCMonth()]}-${d.getUTCFullYear()}`; B.forEach((b) => { const loans = 3000 * (1 + (5 - i) * 0.2) * W[b]; data.push([t(lab), t(b), n(loans), n(loans * 31000)]); }); }
    return {
      columns: ['Formatted Date', 'Dimension 2', 'AGG(Total Disbursed Loans)', 'AGG(Total Disbursed Amount (SAR))'], types: ['string', 'string', 'float', 'float'], data,
      params: [{ name: 'Dimension 2 Selector', value: 'Tenor Bucket', list: ['All', 'Tenor Bucket', 'Product'] }, { name: 'Dimension 3 Selector', value: 'All', list: ['All', 'Gender', 'Region'] }, { name: 'Dimension 1 Selector', value: 'All', list: ['All', 'Nationality', 'Channel'] }, { name: 'Date Duration', value: 'Monthly', list: ['Monthly', 'Weekly', 'Daily', 'Quarterly', 'Yearly'] }],
      encodings: [{ id: 'period', field: M.field('Formatted Date') }, { id: 'metrics', field: M.field('AGG(Total Disbursed Loans)') }, { id: 'metrics', field: M.field('AGG(Total Disbursed Amount (SAR))') }, { id: 'breakdown', field: M.field('Dimension 2') }]
    };
  });
  // remittances by receiving country: many rows (try the Top N button)
  MockTableau.scenario('countries', (M) => {
    const r = rng(21); const now = new Date(); const t = (v) => M.dv(v, v, v); const n = (v) => M.dv(v, v, Math.round(v).toLocaleString('en-US'));
    const C = ['Afghanistan', 'Albania', 'Argentina', 'Australia', 'Austria', 'Bahrain', 'Bangladesh', 'Belgium', 'Brazil', 'Canada', 'China', 'Egypt', 'France', 'Germany', 'India', 'Indonesia', 'Italy', 'Jordan', 'Kenya', 'Lebanon', 'Malaysia', 'Morocco', 'Nepal', 'Nigeria', 'Pakistan', 'Philippines', 'Sri Lanka', 'Sudan', 'Turkey', 'UAE', 'UK', 'USA', 'Yemen'];
    const W = {}; C.forEach((c, i) => { W[c] = Math.pow(0.82, i % 17) * (0.4 + r()) * (['Pakistan', 'India', 'Bangladesh', 'Egypt', 'Philippines'].includes(c) ? 30 : 1); });
    const data = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)); const lab = `${MON[d.getUTCMonth()]}-${d.getUTCFullYear()}`; const same = M.param('Period Basis', 'Full month') === 'Same days'; const endDay = +String(M.param('End Date', '')).slice(8, 10) || now.getUTCDate(); const part = i === 0 ? Math.max(0.2, (same ? Math.min(endDay, now.getUTCDate()) : now.getUTCDate()) / 31) : same ? Math.min(1, endDay / 30) : 1;
      C.forEach((c) => { const cu = Math.round(900 * W[c] * part * (0.8 + r() * 0.4)); if (!cu) return; data.push([t(lab), t(c), t('All'), n(cu), n(cu * (2100 + r() * 900))]); });
    }
    return {
      columns: ['Formatted Date', 'Dimension 1', 'Dimension 2', 'AGG(No. of Transacting Customers)', 'AGG(Transfer Amount (SAR))'], types: ['string', 'string', 'string', 'float', 'float'], data,
      params: [{ name: 'Dimension 1 Selector', value: 'Receiving Country', list: ['All', 'Receiving Country', 'Channel'] }, { name: 'Period Basis', value: 'Full month', list: ['Full month', 'Same days'] }, { name: 'Start Date', value: '2026-06-01', dataType: 'date' }, { name: 'End Date', value: new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), dataType: 'date' }],
      encodings: [{ id: 'period', field: M.field('Formatted Date') }, { id: 'metrics', field: M.field('AGG(No. of Transacting Customers)') }, { id: 'metrics', field: M.field('AGG(Transfer Amount (SAR))') }, { id: 'breakdown', field: M.field('Dimension 1') }, { id: 'breakdown', field: M.field('Dimension 2') }]
    };
  });
  // short number formats (K / M / B): the tooltip shows the full amount
  MockTableau.scenario('short', (M) => {
    const t = (v) => M.dv(v, v, v); const L = ['Oct-2026', 'Nov-2026', 'Dec-2026'];
    const R = [['Customers', [226412, 234100, 198765], (v) => Math.round(v / 1e3) + 'K'], ['Amount (SAR)', [821456789.4, 1172345678.9, 1034567890.1], (v) => (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : Math.round(v / 1e6) + 'M')],
      ['Spread', [5912345.67, 6312345.2, 4123456], (v) => 'SAR ' + (v / 1e6).toFixed(1) + ' Mn'], ['Net flow', [-1234567, 2345678, -345678], (v) => (v < 0 ? '-' : '') + 'SAR ' + (Math.abs(v) / 1e6).toFixed(1) + 'M'],
      ['In millions', [1.234567, 2.345678, 3.1], (v) => v.toFixed(1) + ' Mn'], ['Rate', [0.444, 0.518, 0.534], (v) => (v * 100).toFixed(1) + '%'], ['Per customer', [2.7412, 2.5, 2.52], (v) => v.toFixed(2)], ['Average', [3628.4, 3736.2, 4400], (v) => Math.round(v).toLocaleString('en-US')]];
    return { columns: ['Formatted Date'].concat(R.map((r) => `AGG(${r[0]})`)), types: ['string'].concat(R.map(() => 'float')), data: L.map((l, i) => [t(l)].concat(R.map((r) => M.dv(r[1][i], r[1][i], r[2](r[1][i]))))),
      encodings: [{ id: 'period', field: M.field('Formatted Date') }].concat(R.map((r) => ({ id: 'metrics', field: M.field(`AGG(${r[0]})`) }))) };
  });
  MockTableau.scenario('empty', () => ({ columns: [], data: [], encodings: [] }));
})();
