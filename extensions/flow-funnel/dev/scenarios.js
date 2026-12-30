/* Sample data for previewing Flow Funnel without Tableau (made-up numbers). Open dev/preview.html?scenario=<name>&cfg={...} */
/* global MockTableau */
(function () {
  const MONEY = [["2026-12-21", "Existing", "Funded", "Daily + Monthly", "150K+", 1200, 270000000, 6000000, 118800000, 145200000, 264000000], ["2026-12-21", "Existing", "Funded", "Daily + Monthly", "1K to 150K", 9000, 197100000, 8100000, 85050000, 103950000, 189000000], ["2026-12-21", "Existing", "Funded", "Daily + Monthly", "1 to 999", 8500, 4165000, 2125000, 918000, 1122000, 2040000], ["2026-12-21", "Existing", "Funded", "Daily + Monthly", "Zero Balance", 11000, 2750000, 2750000, 0, 0, 0], ["2026-12-21", "Existing", "Funded", "Daily Only", "150K+", 400, 90000000, 2000000, 88000000, null, 88000000], ["2026-12-21", "Existing", "Funded", "Daily Only", "1K to 150K", 7000, 153300000, 6300000, 147000000, null, 147000000], ["2026-12-21", "Existing", "Funded", "Daily Only", "1 to 999", 14000, 6860000, 3500000, 3360000, null, 3360000], ["2026-12-21", "Existing", "Funded", "Daily Only", "Zero Balance", 21000, 5250000, 5250000, 0, null, 0], ["2026-12-21", "Existing", "Funded", "Monthly Only", "150K+", 300, 67500000, 1500000, null, 66000000, 66000000], ["2026-12-21", "Existing", "Funded", "Monthly Only", "1K to 150K", 6000, 131400000, 5400000, null, 126000000, 126000000], ["2026-12-21", "Existing", "Funded", "Monthly Only", "1 to 999", 9500, 4655000, 2375000, null, 2280000, 2280000], ["2026-12-21", "Existing", "Funded", "Monthly Only", "Zero Balance", 12000, 3000000, 3000000, null, 0, 0], ["2026-12-21", "Existing", "Funded", "None", "Zero Balance", 10, 2500, 2500, null, null, 0], ["2026-12-21", "Existing", "Not Funded", "Daily + Monthly", "Not Funded", 18000, 4500000, 4500000, 0, 0, 0], ["2026-12-21", "Existing", "Not Funded", "Daily Only", "Not Funded", 60000, 15000000, 15000000, 0, null, 0], ["2026-12-21", "Existing", "Not Funded", "Monthly Only", "Not Funded", 52000, 13000000, 13000000, null, 0, 0], ["2026-12-21", "Existing", "Not Funded", "None", "Not Funded", 765000, 191250000, 191250000, null, null, 0], ["2026-12-21", "New", "Funded", "Monthly Only", "1K to 150K", 40, 876000, 36000, null, 840000, 840000], ["2026-12-21", "New", "Not Funded", "Daily + Monthly", "Not Funded", 60, 15000, 15000, 0, 0, 0], ["2026-12-21", "New", "Not Funded", "Daily Only", "Not Funded", 120, 30000, 30000, 0, null, 0], ["2026-12-21", "New", "Not Funded", "Monthly Only", "Not Funded", 150, 37500, 37500, null, 0, 0], ["2026-12-21", "New", "Not Funded", "None", "Not Funded", 3720, 930000, 930000, null, null, 0]];
  const COLS = ['snap_dt', 'customer_type', 'sanabil_funding_status', 'sanabil_account', 'sanabil_balance_bracket', 'no_of_customer', 'total_balance', 'current_acc_balance', 'daily_saving_acc_balance', 'monthly_saving_acc_balance', 'total_saving_balance'];
  const ix = (n) => COLS.indexOf(n);
  const int = (v) => Math.round(v).toLocaleString('en-US');
  const sar = (v) => 'SAR ' + Math.round(v).toLocaleString('en-US');
  // two snapshots: the latest date and one a month before (95% of it), to try the date drop-down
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
