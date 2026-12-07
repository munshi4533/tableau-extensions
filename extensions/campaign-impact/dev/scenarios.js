/* Sample data for previewing Campaign Impact without Tableau. Open dev/preview.html?scenario=<name>&cfg={...} */
/* global MockTableau */
(function () {
  function rng (seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
  // targeted customers: slowing down from mid July, win-back campaign on 15 Oct, recovering after
  function daily (M, measures) {
    const r = rng(9); const DAY = 864e5; const CAMP = Date.UTC(2026, 9, 15);
    const columns = ['DAY(Transfer Date)', ...measures.map((m) => m[0])];
    const data = [];
    for (let t = Date.UTC(2026, 5, 1); t <= Date.UTC(2026, 11, 6); t += DAY) {
      const d = new Date(t); const dd = (t - CAMP) / DAY; const wk = [0.85, 1.1, 1.05, 1.0, 1.15, 1.2, 0.8][d.getUTCDay()];
      const decline = Math.max(0.3, 1 - Math.max(0, (t - Date.UTC(2026, 6, 15)) / DAY) * 0.0075);
      const lift = dd < 0 ? 0 : Math.min(1, dd / 35) * 0.5;
      const base = 160 * (decline + lift * 0.62) * wk * (0.88 + r() * 0.24);
      data.push([M.dv(M.iso(d), d, M.fmtDay(d)), ...measures.map(([, f]) => { const v = f(base, r); return M.dv(v, v, Math.round(v).toLocaleString('en-US')); })]);
    }
    return { columns, types: ['date', ...measures.map(() => 'float')], data, encodings: [{ id: 'date', field: M.field(columns[0]) }, ...measures.map(([n]) => ({ id: 'measures', field: M.field(n) }))] };
  }
  const AMT = ['SUM(Transfer Amount)', (b) => b * 2650];
  const CNT = ['CNT(Transfer ID)', (b, r) => Math.round(b * (0.9 + r() * 0.2))];
  const CUS = ['CNTD(Customer ID)', (b, r) => Math.round(b * 0.82 * (0.9 + r() * 0.2))];
  MockTableau.scenario('remittance', (M) => daily(M, [AMT, CNT, CUS]));
  MockTableau.scenario('oneMeasure', (M) => daily(M, [AMT]));
  MockTableau.scenario('empty', () => ({ columns: [], data: [], encodings: [] }));
})();
