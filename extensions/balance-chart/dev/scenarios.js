/* Sample data for previewing Balance Chart without Tableau. Open dev/preview.html?scenario=<name>&cfg={...} */
/* global MockTableau */
(function () {
  function rng (seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
  // daily balances per account, 1 Dec 2025 – 3 Dec 2026
  function series () {
    const r = rng(3); const out = [];
    let ca = 0.86e9; let ms = 1.75e9; let ds = 0.42e9; let pc = 14e6; let co = 25e6;
    const days = []; for (let t = Date.UTC(2025, 11, 1); t <= Date.UTC(2026, 11, 3); t += 864e5) days.push(t);
    const N = days.length;
    days.forEach((t, i) => {
      const d = new Date(t);
      ca *= 1 + (r() - 0.48) * 0.006 + (d.getUTCDate() === 27 ? 0.04 : 0) - (d.getUTCDate() === 2 ? 0.035 : 0);
      if (i > N - 70 && i < N - 66) { ms *= 0.96; ds *= 1.12; }
      ms *= 1 + (r() - 0.505) * 0.004; ds *= 1 + (r() - 0.44) * 0.006 + (i > N - 70 ? 0.002 : 0); pc *= 1 + (r() - 0.48) * 0.01; co *= 1 + (r() - 0.47) * 0.012;
      out.push({ d, v: [ca, ms, ds, pc, co] });
    });
    return out;
  }
  const ACC = ['SUM(Current Account )', 'SUM(Monthly Savings Account)', 'SUM(Daily Savings Account)', 'SUM(Prepaid Cards )', 'SUM(Corporate Balance)'];
  const fmt = (v) => Math.round(v).toLocaleString('en-US');
  // as on the dashboard: every account its own measure, one row per day
  MockTableau.scenario('accounts', (M) => {
    const columns = ['DAY(Snapshot Dt)', ...ACC];
    const data = series().map(({ d, v }) => [M.dv(M.iso(d), d, M.fmtDay(d)), ...v.map((x) => M.dv(x, x, fmt(x)))]);
    return { columns, types: ['date', ...ACC.map(() => 'float')], data, encodings: [{ id: 'date', field: M.field(columns[0]) }, ...ACC.map((c) => ({ id: 'accounts', field: M.field(c) }))] };
  });
  // one Balance measure + the account type on Color
  MockTableau.scenario('byType', (M) => {
    const names = ['Current Account', 'Monthly Savings Account', 'Daily Savings Account', 'Prepaid Cards', 'Corporate'];
    const columns = ['DAY(Snapshot Dt)', 'Account Type', 'SUM(Balance)'];
    const data = [];
    series().forEach(({ d, v }) => v.forEach((x, j) => data.push([M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(names[j], names[j], names[j]), M.dv(x, x, fmt(x))])));
    return { columns, types: ['date', 'string', 'float'], data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'color', field: M.field(columns[1]) }, { id: 'accounts', field: M.field(columns[2]) }] };
  });
  MockTableau.scenario('single', (M) => {
    const columns = ['DAY(Snapshot Dt)', 'SUM(Total Balance)'];
    const data = series().map(({ d, v }) => { const x = v.reduce((a, b) => a + b, 0); return [M.dv(M.iso(d), d, M.fmtDay(d)), M.dv(x, x, fmt(x))]; });
    return { columns, types: ['date', 'float'], data, encodings: [{ id: 'date', field: M.field(columns[0]) }, { id: 'accounts', field: M.field(columns[1]) }] };
  });
  MockTableau.scenario('empty', () => ({ columns: [], data: [], encodings: [] }));
})();
