/* Sample data for previewing KPI Explorer without Tableau. Open dev/preview.html?scenario=<name>&cfg={...} */
/* global MockTableau */
(function () {
  function rng (seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
  const wk = (d) => [0.8, 1.1, 1.1, 1.05, 1.15, 1.25, 0.9][d.getUTCDay()];
  // [field name, daily value (i = day number, d = date, r = random), formatted]
  const M_ = (v) => (v / 1e6).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'M';
  const N_ = (v) => Math.round(v).toLocaleString('en-US');
  const P_ = (v) => (v * 100).toFixed(2) + '%';
  const BANK = [
    ['SUM(Deposit Balance)', (i, d, r) => 3.2e9 + i * 4.2e6 + Math.sin(i / 9) * 6e7 + r() * 3e7, M_],
    ['SUM(Incoming Funds)', (i, d, r) => (d.getUTCDate() >= 24 && d.getUTCDate() <= 28 ? 2.6e8 : 1.15e8) * (1 + i / 900) * (0.85 + r() * 0.3), M_],
    ['SUM(Outgoing Funds)', (i, d, r) => (d.getUTCDate() >= 25 ? 2.3e8 : 1.05e8) * (1 + i / 1000) * (0.85 + r() * 0.3), M_],
    ['AVG(Funding Ratio)', (i, d, r) => 0.42 + i / 6000 + r() * 0.02, P_],
    ['SUM(New Customers)', (i, d, r) => Math.round(900 + r() * 500), N_],
    ['SUM(Active Customers)', (i, d, r) => Math.round(410000 + i * 350 + r() * 3000), N_],
    ['SUM(Churned Customers)', (i, d, r) => Math.round(90 + r() * 60), N_],
    ['SUM(Transaction Amount (SAR))', (i, d, r) => 3.8e7 * (1 + i / 700) * wk(d) * (0.85 + r() * 0.3), M_],
    ['SUM(No of Transactions)', (i, d, r) => Math.round(310000 * (1 + i / 800) * wk(d) * (0.85 + r() * 0.3)), N_],
    ['SUM(Fee Income (SAR))', (i, d, r) => 4.1e5 * (1 + i / 800) * wk(d) * (0.85 + r() * 0.3), N_],
    ['SUM(Cost Amount (SAR))', (i, d, r) => 2.9e5 * (1 + i / 1200) * (0.9 + r() * 0.2), N_],
    ['AVG(Declined Txn %)', (i, d, r) => 0.061 - i / 30000 + r() * 0.006, P_],
    ['SUM(Loans Disbursed)', (i, d, r) => 6e6 + r() * 7e6, M_],
    ['SUM(Applications Started)', (i, d, r) => Math.round(1400 + r() * 600), N_],
    ['AVG(NPL Ratio)', (i, d, r) => 0.021 + i / 90000 + r() * 0.002, P_],
    ['SUM(Intl Transfer Amount)', (i, d, r) => (d.getUTCDate() >= 26 ? 5.5e7 : 2.8e7) * (1 + i / 600) * (0.8 + r() * 0.4), M_],
    ['SUM(Intl Transfer Count)', (i, d, r) => Math.round((d.getUTCDate() >= 26 ? 19000 : 10000) * (1 + i / 700) * (0.8 + r() * 0.4)), N_]
  ];
  function daily (M, list, rename) {
    const rnd = rng(11);
    const columns = ['DAY(Txn Date)', ...list.map((x) => (rename ? rename(x[0]) : x[0]))];
    const data = [];
    let i = 0;
    for (let t = Date.UTC(2025, 11, 1); t <= Date.UTC(2026, 11, 2); t += 864e5, i++) {
      const d = new Date(t);
      data.push([M.dv(M.iso(d), d, M.fmtDay(d)), ...list.map(([, f, fmt]) => { const v = f(i, d, rnd); return M.dv(v, v, fmt(v)); })]);
    }
    return { columns, types: ['date', ...list.map(() => 'float')], data, encodings: [{ id: 'date', field: M.field(columns[0]) }, ...columns.slice(1).map((c) => ({ id: 'kpis', field: M.field(c) }))] };
  }
  MockTableau.scenario('bank', (M) => daily(M, BANK));
  // names with a group in front ("Deposits | Balance"), as when the measures are renamed in Tableau
  const GROUP = { Deposit: 'Deposits', Incoming: 'Deposits', Outgoing: 'Deposits', Funding: 'Deposits', New: 'Customers', Active: 'Customers', Churned: 'Customers', Transaction: 'Cards', No: 'Cards', Fee: 'Revenue', Cost: 'Revenue', Declined: 'Cards', Loans: 'Lending', Applications: 'Lending', NPL: 'Lending', Intl: 'Transfers' };
  MockTableau.scenario('grouped', (M) => daily(M, BANK, (n) => n.replace(/^(\w+)\((.*)\)$/, (m, f, x) => `${f}(${GROUP[x.split(' ')[0]] || 'Other'} | ${x})`)));
  // the date at MONTH on the sheet, with a distinct count (only as on the sheet)
  MockTableau.scenario('monthly', (M) => {
    const rnd = rng(5);
    const columns = ['MONTH(Txn Date)', 'CNTD(Transacting Customer)', 'SUM(Transaction Amount (SAR))', 'SUM(No of Transactions)', 'SUM(Revenue Amount (SAR))'];
    const data = [];
    for (let m = 0; m < 12; m++) {
      const d = new Date(Date.UTC(2026, m, 1)); const part = m === 11 ? 0.08 : 1;
      const c = Math.round((290000 + m * 9000 + rnd() * 15000) * (m === 11 ? 0.24 : 1)); const a = 1.2e9 * (1 + m * 0.03) * part * (0.9 + rnd() * 0.2); const n = Math.round(9.3e6 * (1 + m * 0.025) * part); const rv = a * 0.011;
      data.push([M.dv(M.iso(d), d, M.fmtMonth(d)), M.dv(c, c, N_(c)), M.dv(a, a, M_(a)), M.dv(n, n, N_(n)), M.dv(rv, rv, N_(rv))]);
    }
    return { columns, types: ['date', 'int', 'float', 'int', 'float'], data, encodings: [{ id: 'date', field: M.field(columns[0]) }, ...columns.slice(1).map((c) => ({ id: 'kpis', field: M.field(c) }))] };
  });
  MockTableau.scenario('empty', () => ({ columns: [], data: [], encodings: [] }));
})();
