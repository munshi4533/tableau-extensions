/* Sample data for previewing Month Compare without Tableau. Open dev/preview.html?scenario=<name>&cfg={...} */
/* global MockTableau */
(function () {
  function rng (seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
  // remittances, 1 Aug – today: peaks at the start of the month and around salary day (25th–28th); today only partly in
  function daily (M, kpi, div, from) {
    const r = rng(11); const DAY = 864e5;
    const now = new Date(); const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const start = from !== undefined ? from : Date.UTC(new Date(today).getUTCFullYear(), 0, 1); // data from 1 Jan, like the real sheet
    const columns = ['DAY(transfer_dt)', kpi[0]].concat(div ? [div[0]] : []);
    const data = [];
    for (let t = start; t <= today; t += DAY) {
      const d = new Date(t); const dom = d.getUTCDate();
      const peak = dom >= 25 && dom <= 28 ? 2.1 : dom <= 3 ? 1.8 : 1;
      const trend = 1 + (t - start) / DAY * 0.0012;
      const part = t === today ? 0.18 : 1;
      const cust = 1500 * peak * trend * (0.85 + r() * 0.3) * part;
      const row = { cust: Math.round(cust), txn: Math.round(cust * (1.25 + r() * 0.15)) };
      row.amt = row.txn * (1900 + r() * 500);
      row.ok = Math.round(row.txn * (0.9 + 0.04 * Math.sin(t / DAY / 9) + r() * 0.03)); // successful of the attempted
      const cell = (f) => { const v = f(row); return M.dv(v, v, f.pct ? (v * 100).toFixed(1) + '%' : Math.round(v).toLocaleString('en-US')); };
      data.push([M.dv(M.iso(d), d, M.fmtDay(d)), cell(kpi[1])].concat(div ? [cell(div[1])] : []));
    }
    const encodings = [{ id: 'date', field: M.field(columns[0]) }, { id: 'kpi', field: M.field(columns[1]) }];
    if (div) encodings.push({ id: 'divideBy', field: M.field(columns[2]) });
    return { columns, types: ['date', 'float'].concat(div ? ['float'] : []), data, encodings };
  }
  const AMT = ['SUM(total_source_amount)', (x) => x.amt];
  const TXN = ['SUM(no_of_transactions)', (x) => x.txn];
  const CUS = ['CNTD(customer_id)', (x) => x.cust];
  const OK = ['SUM(successful_transfers)', (x) => x.ok];
  const ATT = ['SUM(attempted_transfers)', (x) => x.txn];
  const RATE = ['AGG(Success Rate %)', Object.assign((x) => x.ok / x.txn, { pct: true })];
  MockTableau.scenario('successRate', (M) => daily(M, OK, ATT)); // the best way: numerator ÷ denominator
  MockTableau.scenario('successPct', (M) => daily(M, RATE)); // a % field on its own
  MockTableau.scenario('amount', (M) => daily(M, AMT));
  MockTableau.scenario('transactions', (M) => daily(M, TXN));
  MockTableau.scenario('customers', (M) => daily(M, CUS));
  MockTableau.scenario('avgTxn', (M) => daily(M, AMT, TXN));
  MockTableau.scenario('tptc', (M) => daily(M, TXN, CUS));
  MockTableau.scenario('twoMonths', (M) => { const n = new Date(); return daily(M, AMT, null, Date.UTC(n.getFullYear(), n.getMonth() - 1, 1)); });
  MockTableau.scenario('empty', () => ({ columns: [], data: [], encodings: [] }));
})();
