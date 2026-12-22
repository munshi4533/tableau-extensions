/* Sample data for previewing Flow Funnel without Tableau (rows of money.xlsx, sheet "Result 1"). Open dev/preview.html?scenario=<name>&cfg={...} */
/* global MockTableau */
(function () {
  const MONEY = [["2026-12-21", "Existing", "Funded", "Daily + Monthly", "150K+", 3088, 956992307.55, 7664834.48, 481236101.26, 467839021.02, 949075122.28], ["2026-12-21", "Existing", "Funded", "Daily + Monthly", "1K to 150K", 26256, 1070526372.6, 20671446.61, 474185978.24, 574688245.69, 1048874223.93], ["2026-12-21", "Existing", "Funded", "Daily + Monthly", "1 to 999", 20792, 11838729.37, 10058785.59, 697488.2, 685888.37, 1383376.57], ["2026-12-21", "Existing", "Funded", "Daily + Monthly", "Zero Balance", 25609, 9453337.21, 9204004.31, 0.0, 0.0, 0.0], ["2026-12-21", "Existing", "Funded", "Daily Only", "150K+", 691, 234147542.24, 2628432.98, 231462457.91, null, 231462457.91], ["2026-12-21", "Existing", "Funded", "Daily Only", "1K to 150K", 17367, 438284603.86, 19835969.42, 418111986.33, null, 418111986.33], ["2026-12-21", "Existing", "Funded", "Daily Only", "1 to 999", 37013, 18355346.78, 16231780.91, 1635382.93, null, 1635382.93], ["2026-12-21", "Existing", "Funded", "Daily Only", "Zero Balance", 55005, 19341474.74, 18904054.37, 0.0, null, 0.0], ["2026-12-21", "Existing", "Funded", "Monthly Only", "150K+", 431, 136714786.26, 3120270.31, null, 133572833.83, 133572833.83], ["2026-12-21", "Existing", "Funded", "Monthly Only", "1K to 150K", 15075, 352062349.81, 15473661.13, null, 336186917.85, 336186917.85], ["2026-12-21", "Existing", "Funded", "Monthly Only", "1 to 999", 21309, 11274776.85, 9382107.62, null, 1542496.08, 1542496.08], ["2026-12-21", "Existing", "Funded", "Monthly Only", "Zero Balance", 24536, 7877821.18, 7625472.42, null, 0.0, 0.0], ["2026-12-21", "Existing", "Funded", "None", "Zero Balance", 13, 589.57, 589.57, null, null, 0], ["2026-12-21", "Existing", "Not Funded", "Daily + Monthly", "Not Funded", 21529, 4608121.87, 4483347.28, 1010.0, 1027.87, 2037.87], ["2026-12-21", "Existing", "Not Funded", "Daily Only", "Not Funded", 135203, 27269972.43, 26620921.42, 155005.0, null, 155005.0], ["2026-12-21", "Existing", "Not Funded", "Monthly Only", "Not Funded", 105025, 23541540.05, 23067795.71, null, 34462.08, 34462.08], ["2026-12-21", "Existing", "Not Funded", "None", "Not Funded", 3167668, 692871902.09, 681856572.22, null, null, 0], ["2026-12-21", "New", "Funded", "Monthly Only", "1K to 150K", 2, 12500.0, 0.0, null, 12500.0, 12500.0], ["2026-12-21", "New", "Not Funded", "Daily + Monthly", "Not Funded", 4, 0.0, 0.0, 0.0, 0.0, 0.0], ["2026-12-21", "New", "Not Funded", "Daily Only", "Not Funded", 9, 33500.0, 0.0, 33500.0, null, 33500.0], ["2026-12-21", "New", "Not Funded", "Monthly Only", "Not Funded", 11, 35351.68, 35249.68, null, 102.0, 102.0], ["2026-12-21", "New", "Not Funded", "None", "Not Funded", 487, 14424.04, 14424.04, null, null, 0]];
  const COLS = ['snap_dt', 'customer_type', 'sanabil_funding_status', 'sanabil_account', 'sanabil_balance_bracket', 'no_of_customer', 'total_balance', 'current_acc_balance', 'daily_saving_acc_balance', 'monthly_saving_acc_balance', 'total_saving_balance'];
  const ix = (n) => COLS.indexOf(n);
  const int = (v) => Math.round(v).toLocaleString('en-US');
  const sar = (v) => 'SAR ' + Math.round(v).toLocaleString('en-US');
  // two snapshots: the file's date and one a month before (95% of it), to try the date drop-down
  function rows (twoDates) {
    const out = MONEY.map((r) => r.slice());
    if (twoDates) MONEY.forEach((r) => { const x = r.slice(); x[0] = '2026-11-21'; for (let i = 5; i < x.length; i++) x[i] = x[i] * 0.95; out.push(x); });
    return out;
  }
  function build (M, o) {
    const steps = ['Has Sanabil', 'sanabil_funding_status', 'sanabil_balance_bracket', 'sanabil_account'];
    const vals = ['SUM(no_of_customer)', 'SUM(total_saving_balance)', 'SUM(total_balance)'];
    const columns = [...(o.date ? ['snap_dt'] : []), ...(o.filter ? ['customer_type'] : []), ...steps, ...vals];
    const data = rows(o.twoDates).map((r) => {
      const has = r[ix('sanabil_account')] === 'None' ? 'No Sanabil account' : 'Sanabil account';
      const cell = (c) => {
        if (c === 'snap_dt') { const d = new Date(r[0] + 'T00:00:00Z'); return M.dv(r[0], d, r[0]); }
        if (c === 'Has Sanabil') return M.dv(has, has, has);
        if (c.startsWith('SUM(')) { const v = r[ix(c.slice(4, -1))]; return M.dv(v, v, c.includes('customer') ? int(v) : sar(v)); }
        const v = r[ix(c)]; return M.dv(v, v, v);
      };
      return columns.map(cell);
    });
    const types = columns.map((c) => (c === 'snap_dt' ? 'date' : c.startsWith('SUM(') ? 'float' : 'string'));
    const encodings = [...steps.map((c) => ({ id: 'steps', field: M.field(c) })), ...vals.map((c) => ({ id: 'values', field: M.field(c) }))];
    if (o.date) encodings.push({ id: 'date', field: M.field('snap_dt') });
    if (o.filter) encodings.push({ id: 'filters', field: M.field('customer_type') });
    return { columns, types, data, encodings };
  }
  MockTableau.scenario('sanabil', (M) => build(M, { date: true, filter: true, twoDates: true }));
  MockTableau.scenario('plain', (M) => build(M, {}));
  MockTableau.scenario('oneStep', (M) => { const d = build(M, {}); d.encodings = d.encodings.filter((e) => e.id !== 'steps' || e.field.name === 'sanabil_funding_status'); return d; });
  MockTableau.scenario('empty', () => ({ columns: [], data: [], encodings: [] }));
})();
