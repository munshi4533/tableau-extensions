/* Sample data for previewing Trend Explorer without Tableau (see shared/dev/mock-tableau.js).
 * The first scenario is the default. Open dev/preview.html?scenario=<name>
 */
/* global MockTableau */

MockTableau.scenario('single', (M) => {
  let v = 1200000;
  const columns = ['MONTH(Txn Date)', 'SUM(Transfer Amount)', 'SUM(Transfers)'];
  const data = M.months(18).map((d, i) => {
    v = v * (1.035 + Math.sin(i * 1.3) * 0.07);
    const cnt = Math.round(v / 950);
    return [M.dv(M.iso(d), d, M.fmtMonth(d)), M.dv(v, v, M.fmtMoney(v)), M.dv(cnt, cnt, M.fmtInt(cnt))];
  });
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }, { id: 'tooltip', field: M.field(columns[2]) }] };
});

MockTableau.scenario('down', (M) => {
  let v = 1200000;
  const columns = ['MONTH(Txn Date)', 'SUM(Transfer Amount)'];
  const data = M.months(18).map((d, i) => {
    v = v * (0.97 + Math.sin(i * 1.3) * 0.07);
    return [M.dv(M.iso(d), d, M.fmtMonth(d)), M.dv(v, v, M.fmtMoney(v))];
  });
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }] };
});

MockTableau.scenario('multi', (M) => {
  const columns = ['MONTH(Txn Date)', 'Segment', 'SUM(Deposits)'];
  const data = [];
  Object.entries({ Retail: 520000, SME: 300000, Corporate: 160000 }).forEach(([s, base], si) => {
    let v = base;
    M.months(14).forEach((d, i) => {
      v = v * (1 + 0.02 * (si === 2 ? -1 : 1) + Math.cos(i + si) * 0.05);
      data.push([M.dv(M.iso(d), d, M.fmtMonth(d)), M.dv(s, s, s), M.dv(v, v, M.fmtMoney(v))]);
    });
  });
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'series', field: M.field(columns[1]) }, { id: 'value', field: M.field(columns[2]) }] };
});

MockTableau.scenario('daily', (M) => {
  const columns = ['DAY(Txn Date)', 'SUM(Transfer Amount)'];
  const data = [];
  for (let t = Date.UTC(2025, 0, 1), i = 0; t <= Date.UTC(2026, 9, 25); t += 864e5, i++) {
    const d = new Date(t);
    const v = 40000 + i * 35 + Math.sin(i / 9) * 6000 + (d.getUTCDay() === 5 ? -15000 : 0);
    data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(v, v, M.fmtMoney(v))]);
  }
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }] };
});

MockTableau.scenario('dpd', (M) => {
  // like Tableau's Color shelf: dpd_bucket splits the count into two lines; DPD 180+ starts later
  const columns = ['DAY(Snap Dt)', 'dpd_bucket', 'AGG(No of Contracts)'];
  const data = [];
  for (let t = Date.UTC(2026, 6, 1), i = 0; t <= Date.UTC(2026, 9, 24); t += 864e5, i++) {
    const d = new Date(t);
    const a = Math.round(30 + i * 0.28 + Math.sin(i / 6) * 4);
    data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv('DPD 90-179', 'DPD 90-179', 'DPD 90-179'), M.dv(a, a, M.fmtInt(a))]);
    if (i >= 40) {
      const b = Math.round(4 + (i - 40) * 0.17 + Math.cos(i / 5) * 1.5);
      data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv('DPD 180+', 'DPD 180+', 'DPD 180+'), M.dv(b, b, M.fmtInt(b))]);
    }
  }
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'series', field: M.field(columns[1]) }, { id: 'value', field: M.field(columns[2]) }] };
});

MockTableau.scenario('monthraw', (M) => {
  // monthly data on an exact-date pill: Tableau formats it as a full date
  let v = 152000;
  const columns = ['Month Start', 'SUM(Active Customers)'];
  const data = M.months(7, Date.UTC(2026, 3, 1)).map((d, i) => {
    v = v * (1.02 + Math.sin(i) * 0.03);
    return [M.dv(M.iso(d), d, `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} 12:00:00 AM`), M.dv(v, v, M.fmtInt(v))];
  });
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }] };
});

MockTableau.scenario('kpi', (M) => {
  let v = 900000;
  const columns = ['MONTH(Txn Date)', 'SUM(Transfer Amount)', 'AGG(MTD Transfers)', 'AGG(LMTD Transfers)'];
  const data = M.months(12, Date.UTC(2025, 10, 1)).map((d, i) => {
    v = v * (1.03 + Math.sin(i) * 0.05);
    return [M.dv(M.iso(d), d, M.fmtMonth(d)), M.dv(v, v, M.fmtMoney(v)), M.dv(812345, 812345, M.fmtMoney(812345)), M.dv(760100, 760100, M.fmtMoney(760100))];
  });
  return {
    columns,
    data,
    encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }, { id: 'kpi', field: M.field(columns[2]) }, { id: 'kpi', field: M.field(columns[3]) }]
  };
});

MockTableau.scenario('ordinal', (M) => {
  const qs = ['Q1 2024', 'Q2 2024', 'Q3 2024', 'Q4 2024', 'Q1 2025', 'Q2 2025', 'Q3 2025'];
  const vals = [0.412, 0.438, 0.425, 0.47, 0.502, 0.488, 0.531];
  const columns = ['QUARTER(Onboard Date)', 'AGG(Funding Ratio)'];
  const data = qs.map((q, i) => [M.dv(q, q, q), M.dv(vals[i], vals[i], (vals[i] * 100).toFixed(1) + '%')]);
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }] };
});

MockTableau.scenario('overdraft', (M) => {
  // all-negative daily balance, like an overdraft: -3.67M drifting to -3.84M
  const columns = ['snap_dt', 'SUM(rtl_od_bal)'];
  const data = [];
  let v = -3670000;
  for (let i = 0; i < 33; i++) {
    const d = new Date(Date.UTC(2026, 9, 1 + i));
    v += -5200 - Math.max(0, Math.sin(i / 3)) * 9000 + (i === 25 ? 15000 : 0);
    data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(v, v, v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))]);
  }
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }] };
});

MockTableau.scenario('target', (M) => {
  // monthly sales with a monthly target on Detail and a parameter "Sales Goal"
  const columns = ['MONTH(Order Date)', 'SUM(Sales)', 'SUM(Target)', 'AGG(Budget Line)'];
  let v = 1100000;
  const data = M.months(14, Date.UTC(2025, 8, 1)).map((d, i) => {
    v = v * (1.03 + Math.sin(i * 1.1) * 0.06);
    const t = 1150000 + i * 45000; const b = 1500000;
    return [M.dv(M.iso(d), d, M.fmtMonth(d)), M.dv(v, v, M.fmtMoney(v)), M.dv(t, t, M.fmtMoney(t)), M.dv(b, b, M.fmtMoney(b))];
  });
  return {
    columns, data,
    encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }, { id: 'detail', field: M.field(columns[2]) }, { id: 'detail', field: M.field(columns[3]) }],
    params: [{ name: 'Sales Goal', value: 1800000, formatted: 'SAR 1,800,000' }]
  };
});

MockTableau.scenario('overdraftYear', (M) => {
  // 306 days, -2.74M stepping down to -3.84M (like the real OD Total sheet)
  const columns = ['snap_dt', 'SUM(Total Overdrawn Amount (SAR))'];
  const data = [];
  let v = -2740000;
  for (let i = 0; i < 306; i++) {
    const d = new Date(Date.UTC(2026, 0, 1 + i));
    v += -3600 + Math.sin(i / 2.3) * 2500 + (i % 40 === 20 ? -120000 : 0);
    data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(v, v, v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))]);
  }
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }] };
});

MockTableau.scenario('profitloss', (M) => {
  // crosses zero: monthly profit/loss
  const columns = ['MONTH(Date)', 'SUM(Net Profit)'];
  const vals = [-420000, -310000, -150000, -60000, 40000, 120000, 90000, 210000, 330000, 280000, 410000, 520000];
  const data = M.months(12, Date.UTC(2025, 10, 1)).map((d, i) => [M.dv(M.iso(d), d, M.fmtMonth(d)), M.dv(vals[i], vals[i], M.fmtMoney(vals[i]))]);
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }] };
});

MockTableau.scenario('empty', () => ({ columns: [], data: [], encodings: [] }));

MockTableau.scenario('bigdaily', (M) => {
  // stress test: 3 years of daily data
  const columns = ['DAY(Txn Date)', 'SUM(Transfer Amount)'];
  const data = [];
  for (let t = Date.UTC(2023, 9, 1), i = 0; t <= Date.UTC(2026, 9, 25); t += 864e5, i++) {
    const d = new Date(t); const v = 40000 + i * 35 + Math.sin(i / 9) * 6000;
    data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(v, v, M.fmtMoney(v))]);
  }
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }] };
});

MockTableau.scenario('biggroups', (M) => {
  // stress test: 3 years of daily data split into 6 groups
  const columns = ['DAY(Snap Dt)', 'dpd_bucket', 'AGG(No of Contracts)'];
  const data = [];
  ['DPD 0', 'DPD 1-29', 'DPD 30-59', 'DPD 60-89', 'DPD 90-179', 'DPD 180+'].forEach((g, gi) => {
    for (let t = Date.UTC(2023, 9, 1), i = 0; t <= Date.UTC(2026, 9, 25); t += 864e5, i++) {
      const d = new Date(t); const v = Math.round((600 - gi * 90) + Math.sin(i / 11 + gi) * 40 + i * 0.05);
      data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(g, g, g), M.dv(v, v, M.fmtInt(v))]);
    }
  });
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'series', field: M.field(columns[1]) }, { id: 'value', field: M.field(columns[2]) }] };
});

MockTableau.scenario('mn', (M) => {
  // values with a Tableau custom number format like "892 Mn"; a KPI-shelf calc too; optional Series
  const columns = ['MONTH(Txn Date)', 'SUM(Disbursed Amount)', 'MTD Disbursed', 'Product'];
  const fmtMn = (v) => Math.round(v / 1e6).toLocaleString('en-US') + ' Mn';
  const data = [];
  M.months(14).forEach((d, i) => {
    [['Cash', 0.62], ['BNPL', 0.38]].forEach(([g, sh]) => {
      const v = (700e6 + i * 14e6) * sh; const k = 892e6 * sh;
      data.push([M.dv(M.iso(d), d, M.fmtMonth(d)), M.dv(v, v, fmtMn(v)), M.dv(k, k, fmtMn(k)), M.dv(g, g, g)]);
    });
  });
  const grouped = new URLSearchParams(location.search).get('grouped') === '1';
  const enc = [{ id: 'date', field: M.field(columns[0]) }, { id: 'value', field: M.field(columns[1]) }, { id: 'kpi', field: M.field(columns[2]) }];
  if (grouped) enc.push({ id: 'series', field: M.field(columns[3]) });
  else { // one row per month, like Tableau without the dimension
    const by = new Map(); data.forEach((r) => { const k = r[0].value; const o = by.get(k); if (!o) by.set(k, r.slice(0, 3).map((x) => ({ ...x }))); else { o[1] = M.dv(o[1].value + r[1].value, o[1].value + r[1].value, fmtMn(o[1].value + r[1].value)); o[2] = M.dv(o[2].value + r[2].value, o[2].value + r[2].value, fmtMn(o[2].value + r[2].value)); } });
    return { columns: columns.slice(0, 3), data: [...by.values()], encodings: enc };
  }
  return { columns, data, encodings: enc };
});

MockTableau.scenario('yoy', (M) => {
  // year-over-year trick: "Date for Axis" moves every date to the year 2000, YEAR(snap_dt) on Series
  const columns = ['Date for Axis', 'YEAR(snap_dt)', 'SUM(pct_act_30d)'];
  const data = [];
  [['2025', Date.UTC(2000, 11, 31), 0.515], ['2026', Date.UTC(2000, 10, 9), 0.505]].forEach(([yr, end, base], yi) => {
    for (let t = Date.UTC(2000, 0, 2), i = 0; t <= end; t += 864e5, i++) {
      const d = new Date(t);
      let v = base + Math.sin(i / 23 + yi) * 0.012 - (yi ? i * 0.00012 : 0);
      if (!yi && i < 30) v -= (30 - i) * 0.004;
      data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(+yr, +yr, yr), M.dv(v, v, (v * 100).toFixed(2) + '%')]);
    }
  });
  return { columns, data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'series', field: M.field(columns[1]) }, { id: 'value', field: M.field(columns[2]) }] };
});

// 2.0: daily data up to today by corridor (Series), with workbook parameters
MockTableau.scenario('corridors', (M) => {
  const columns = ['DAY(Transfer Date)', 'Corridor', 'SUM(Transfer Amount)'];
  const data = []; const DAY = 864e5; let seed = 5; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const now = new Date(); const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const C = { Pakistan: 1, India: 0.7, Philippines: 0.45, Egypt: 0.3 };
  for (let t = Date.UTC(now.getUTCFullYear() - 1, 0, 1); t <= today; t += DAY) {
    const d = new Date(t); const dom = d.getUTCDate(); const peak = dom >= 25 && dom <= 28 ? 2 : dom <= 3 ? 1.7 : 1;
    Object.entries(C).forEach(([c, w], i) => { const v = 160000 * w * peak * (1 + 0.15 * Math.sin(t / DAY / 60 + i)) * (0.8 + r() * 0.4) * (t === today ? 0.3 : 1); data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(c, c, c), M.dv(v, v, M.fmtMoney(v))]); });
  }
  return {
    columns, data,
    params: [{ name: 'Measure', value: 'Amount', list: ['Amount', 'Transfers', 'Customers'] }, { name: 'Channel', value: 'All', list: ['All', 'App', 'Web', 'Branch', 'Partner', 'API'] }],
    encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'series', field: M.field(columns[1]) }, { id: 'value', field: M.field(columns[2]) }]
  };
});

// like the loans dashboard: a "Formatted Date" label field, and "Measure 1" switched by the P-Measure parameter
MockTableau.scenario('pmeasure', (M) => {
  const pm = M.param('P-Measure', 'Total Disbursed Amount (SAR)');
  const base = { 'Total Disbursed Amount (SAR)': 469e6, 'Total Disbursed Loans': 9900, 'Loan Book (SAR)': 394e6 }[pm] || 1000;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const now = new Date(); const columns = ['Formatted Date', 'AGG(Measure 1)']; const data = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)); const lab = `${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`; const v = base * (1 + (6 - i) * 0.17); data.push([M.dv(lab, lab, lab), M.dv(v, v, v.toLocaleString('en-US', { maximumFractionDigits: 2 }))]); }
  return {
    columns, data, types: ['string', 'float'],
    params: [{ name: 'Date Duration', value: 'Monthly', list: ['Monthly', 'Weekly', 'Daily'] }, { name: 'P-Measure', value: 'Total Disbursed Amount (SAR)', list: ['Total Disbursed Amount (SAR)', 'Total Disbursed Loans', 'Loan Book (SAR)'] }],
    encodings: [{ id: 'date', field: M.field('Formatted Date') }, { id: 'value', field: M.field('AGG(Measure 1)') }]
  };
});

// several measures (Amount, Transactions, CNTD Customers) and dimensions on Detail to filter the chart
MockTableau.scenario('multi', (M) => {
  let seed = 9; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const cols = ['DAY(effective_dt)', 'Transaction Type', 'Channel', 'SUM(Transaction Amount)', 'SUM(Transactions)', 'CNTD(Customers)'];
  const data = []; const end = Date.UTC(2026, 11, 15);
  for (let t = end - 200 * 864e5; t <= end; t += 864e5) {
    const d = new Date(t);
    [['Mada', 1], ['Visa', 0.4], ['Transfers', 0.7]].forEach(([ty, f]) => [['App', 0.8], ['Web', 0.2]].forEach(([ch, g]) => {
      const n = Math.round(9000 * f * g * (0.8 + rnd() * 0.4) * (1 + (t - end) / 864e5 / 600)); const a = n * 310 * (0.9 + rnd() * 0.2); const c = Math.round(n * 0.6);
      data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(ty, ty, ty), M.dv(ch, ch, ch), M.dv(a, a, 'SAR ' + Math.round(a).toLocaleString('en-US')), M.dv(n, n, n.toLocaleString('en-US')), M.dv(c, c, c.toLocaleString('en-US'))]);
    }));
  }
  return { columns: cols, types: ['date', 'string', 'string', 'float', 'float', 'float'], data, encodings: [{ id: 'date', field: M.field(cols[0]) }, { id: 'value', field: M.field(cols[3]) }, { id: 'value', field: M.field(cols[4]) }, { id: 'value', field: M.field(cols[5]) }, { id: 'filters', field: M.field(cols[1]) }, { id: 'filters', field: M.field(cols[2]) }] };
});

// an already aggregated daily number (e.g. a FIXED daily customer count) repeated on every row of the day
MockTableau.scenario('preagg', (M) => {
  const cols = ['DAY(effective_dt)', 'Transaction Type', 'SUM(Transaction Amount)', 'AGG(Daily Customers)'];
  const data = []; const end = Date.UTC(2026, 11, 15); let seed = 4; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let t = end - 120 * 864e5; t <= end; t += 864e5) {
    const d = new Date(t); const cu = Math.round(20000 + rnd() * 5000 + (t - end) / 864e5 * 20);
    ['Mada', 'Visa', 'Transfers'].forEach((ty, i) => { const a = (3 - i) * 1e6 * (0.8 + rnd() * 0.4); data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(ty, ty, ty), M.dv(a, a, 'SAR ' + Math.round(a).toLocaleString('en-US')), M.dv(cu, cu, cu.toLocaleString('en-US'))]); });
  }
  return { columns: cols, types: ['date', 'string', 'float', 'float'], data, encodings: [{ id: 'date', field: M.field(cols[0]) }, { id: 'value', field: M.field(cols[2]) }, { id: 'value', field: M.field(cols[3]) }, { id: 'filters', field: M.field(cols[1]) }] };
});

// two related filters: Transaction Type › Sub Type
MockTableau.scenario('cascade', (M) => {
  const T = { 'Incoming Funds': ['Topup', 'IPS Transfer', 'RTGS Transfer'], 'Mada Card': ['ATM Withdrawal', 'POS Purchase'], 'Sadad': ['Bill Payment'] };
  const cols = ['DAY(effective_dt)', 'Transaction Type', 'Transaction Sub Type', 'SUM(Transaction Amount)']; const data = []; const end = Date.UTC(2026, 11, 15);
  for (let t = end - 60 * 864e5; t <= end; t += 864e5) { const d = new Date(t); Object.entries(T).forEach(([ty, subs]) => subs.forEach((s, i) => { const a = (i + 1) * 1e6; data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(ty, ty, ty), M.dv(s, s, s), M.dv(a, a, String(a))]); })); }
  return { columns: cols, types: ['date', 'string', 'string', 'float'], data, encodings: [{ id: 'date', field: M.field(cols[0]) }, { id: 'value', field: M.field(cols[3]) }, { id: 'filters', field: M.field(cols[1]) }, { id: 'filters', field: M.field(cols[2]) }] };
});

// breakdown: Type and Sub Type on Breakdown (one line until one is picked), both also filters
MockTableau.scenario('breakdown', (M) => {
  const T = { 'Incoming Funds': ['Topup', 'IPS Transfer', 'RTGS Transfer'], 'Mada Card': ['ATM Withdrawal', 'POS Purchase'], 'Sadad': ['Bill Payment'] };
  const cols = ['DAY(effective_dt)', 'Transaction Type', 'Transaction Sub Type', 'SUM(Transaction Amount)']; const data = []; const end = Date.UTC(2026, 11, 15); let seed = 3; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let t = end - 90 * 864e5; t <= end; t += 864e5) { const d = new Date(t); Object.entries(T).forEach(([ty, subs], j) => subs.forEach((s, i) => { const a = (3 - j) * (i + 1) * 1e6 * (0.8 + rnd() * 0.4); data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(ty, ty, ty), M.dv(s, s, s), M.dv(a, a, 'SAR ' + Math.round(a).toLocaleString('en-US'))]); })); }
  return { columns: cols, types: ['date', 'string', 'string', 'float'], data, encodings: [{ id: 'date', field: M.field(cols[0]) }, { id: 'value', field: M.field(cols[3]) }, { id: 'series', field: M.field(cols[1]) }, { id: 'series', field: M.field(cols[2]) }, { id: 'filters', field: M.field(cols[1]) }] };
});
