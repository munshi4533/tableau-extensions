/* Sample data for previewing Bar List without Tableau. Open dev/preview.html?scenario=<name>&cfg={...} */
/* global MockTableau */

// one panel of the "Affordability Overview" (made-up counts) + a loan amount per bucket
function panel (M, dim, rows, amtPer) {
  const columns = [dim, 'CNT(Customers)', 'SUM(Loan Amount)'];
  const data = rows.map(([n, c], i) => { const a = c * (amtPer[i % amtPer.length]); return [M.dv(n, n, n), M.dv(c, c, M.fmtInt(c)), M.dv(a, a, Math.round(a / 1e6).toLocaleString('en-US') + ' Mn')]; });
  return { columns, data, encodings: [{ id: 'category', field: M.field(columns[0]) }, { id: 'measures', field: M.field(columns[1]) }, { id: 'measures', field: M.field(columns[2]) }] };
}
MockTableau.scenario('salary', (M) => panel(M, 'Salary Bucket', [['Not Available', 42000], ['4K to 5K', 6200], ['5K to 8K', 11800], ['8K to 10K', 9400], ['10K to 15K', 15600], ['15K to 20K', 12700], ['20K to 25K', 5100], ['25K to 40K', 4300], ['40K+', 1900], ['Less Than 4K', 7500]], [8000, 12000, 21000, 30000, 42000, 55000, 64000, 80000, 120000, 6000]));
MockTableau.scenario('simah', (M) => panel(M, 'Simah Score', [['Zero', 500], ['0-500', 5400], ['500-600', 14200], ['600-700', 33500], ['700-800', 24800], ['800 or More', 6100], ['Not Available', 32000]], [9000, 14000, 22000, 31000, 38000, 45000, 12000]));
MockTableau.scenario('employment', (M) => panel(M, 'Employment', [['Null', 61000], ['BLUE_CHIPS', 1500], ['GOVERNMENT', 16400], ['MILITARY', 7200], ['MILITARY_AIRFORCE', 700], ['PENSIONER', 2600], ['PRIVATE_COMPANIES', 9800], ['SEMI_GOVERNMENT', 5200], ['UNCATEGORIZED_EMPLOYER', 12100]], [10000, 52000, 41000, 36000, 34000, 18000, 33000, 38000, 21000]));

MockTableau.scenario('breakdown', (M) => {
  // Salary bucket split by product, with a target per bucket
  const columns = ['Salary Bucket', 'Product', 'CNT(Customers)', 'SUM(Target Customers)'];
  const data = [];
  [['Less Than 4K', 7500], ['4K to 5K', 6200], ['5K to 8K', 11800], ['8K to 10K', 9400], ['10K to 15K', 15600], ['15K to 20K', 12700], ['20K to 25K', 5100], ['25K to 40K', 4300], ['40K+', 1900]].forEach(([n, c], i) => {
    const t = Math.round(c * (0.9 + (i % 4) * 0.08));
    [['Cash', 0.55], ['BNPL', 0.3], ['Card', 0.15]].forEach(([p, sh], pi) => { const v = Math.round(c * sh); const tv = pi === 0 ? t : 0; data.push([M.dv(n, n, n), M.dv(p, p, p), M.dv(v, v, M.fmtInt(v)), M.dv(tv, tv, M.fmtInt(tv))]); });
  });
  return { columns, data, encodings: [{ id: 'category', field: M.field(columns[0]) }, { id: 'breakdown', field: M.field(columns[1]) }, { id: 'measures', field: M.field(columns[2]) }, { id: 'target', field: M.field(columns[3]) }] };
});
MockTableau.scenario('empty', () => ({ columns: [], data: [], encodings: [] }));

MockTableau.scenario('long', (M) => {
  // 40 nationalities: the list scrolls; a good case for Top N
  const columns = ['Nationality', 'CNT(Customers)'];
  const names = ['SA', 'IN', 'PK', 'EG', 'PH', 'BD', 'JO', 'YE', 'SY', 'SD', 'LB', 'NP', 'LK', 'ID', 'TR', 'MA', 'TN', 'DZ', 'IQ', 'PS', 'ET', 'ER', 'KE', 'NG', 'GB', 'US', 'FR', 'DE', 'IT', 'ES', 'CN', 'MY', 'TH', 'VN', 'AF', 'IR', 'OM', 'KW', 'BH', 'AE'];
  const data = names.map((n, i) => { const c = Math.round(120000 / Math.pow(i + 1, 1.6)); return [M.dv(n, n, n), M.dv(c, c, M.fmtInt(c))]; });
  return { columns, data, encodings: [{ id: 'category', field: M.field(columns[0]) }, { id: 'measures', field: M.field(columns[1]) }] };
});

MockTableau.scenario('status', (M) => {
  // loan application status (like the "Application's Current Status" panel)
  const columns = ['Current Status', 'CNT(Applications)'];
  const data = [['Rejected', 362762], ['Originating', 110300], ['Contract Agreed', 6000], ['Commodity Buy Agreed', 14000], ['Contract Signed', 9000], ['Commodity Ownership Transferred', 2000], ['Commodity Sell Agreed', 76900], ['Cancelled', 22000]].map(([n, c]) => [M.dv(n, n, n), M.dv(c, c, M.fmtInt(c))]);
  return { columns, data, encodings: [{ id: 'category', field: M.field(columns[0]) }, { id: 'measures', field: M.field(columns[1]) }] };
});

MockTableau.scenario('drill', (M) => {
  // drill-down: Product → Sub-Product (two dimensions on Category), with a loan amount
  const columns = ['Product', 'Sub Product', 'CNT(Customers)', 'SUM(Loan Amount)'];
  const tree = {
    'Personal Finance': [['Salary Transfer', 62100], ['Non-Salary', 18400], ['Top-up', 9300], ['Refinance', 7200], ['Pension', 2900]],
    'Credit Card': [['Classic', 41800], ['Gold', 21900], ['Platinum', 8700], ['Signature', 1900]],
    'BNPL': [['Electronics', 27400], ['Travel', 6200], ['Furniture', 4100]],
    'Auto Lease': [['New Car', 9800], ['Used Car', 4300]],
    'Home Finance': [['Ready Home', 3100], ['Off-Plan', 900], ['Self Build', 600]],
    'Not Available': [['Not Available', 5200]]
  };
  const data = [];
  Object.entries(tree).forEach(([p, subs], pi) => subs.forEach(([s, c], si) => { const a = c * (20000 + pi * 9000 + si * 3000); data.push([M.dv(p, p, p), M.dv(s, s, s), M.dv(c, c, M.fmtInt(c)), M.dv(a, a, Math.round(a / 1e6).toLocaleString('en-US') + ' Mn')]); }));
  return { columns, data, encodings: [{ id: 'category', field: M.field(columns[0]) }, { id: 'category', field: M.field(columns[1]) }, { id: 'measures', field: M.field(columns[2]) }, { id: 'measures', field: M.field(columns[3]) }] };
});
