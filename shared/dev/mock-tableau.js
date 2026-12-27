/* Shared fake of the Tableau Extensions API, so any extension in this repo can be previewed in a
 * normal browser (no Tableau). Each extension registers its own sample data in dev/scenarios.js:
 *
 *   MockTableau.scenario('single', (M) => ({ columns: [...], data: [[M.dv(...), ...]], encodings: [{ id, field: M.field('...') }] }));
 *
 * URL options:  ?scenario=<name>   &cfg={"key":"value"}  (preset settings 'config')   &mode=viewing
 * A small toolbar (bottom-right) lets you switch scenario and open the Format Extension dialog.
 */
(function () {
  const params = new URLSearchParams(location.search);
  const mode = params.get('mode') || 'authoring';
  const scenarios = {};
  const order = [];

  // ---- helpers handed to scenario builders
  const M = {
    dv: (value, nativeValue, formattedValue) => ({ value, nativeValue, formattedValue }),
    field: (name) => ({ name }),
    iso: (d) => d.toISOString().slice(0, 10),
    months: (n, start = Date.UTC(2024, 0, 1)) => Array.from({ length: n }, (_, i) => {
      const d = new Date(start); d.setUTCMonth(d.getUTCMonth() + i); return d;
    }),
    fmtMonth: (d) => d.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
    fmtDay: (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
    fmtMoney: (v, cur = 'SAR') => cur + ' ' + Math.round(v).toLocaleString('en-US'),
    fmtInt: (v) => Math.round(v).toLocaleString('en-US'),
    // current value of a Tableau parameter (scenarios can build their data from it)
    param: (name, fallback) => (name in paramValues ? paramValues[name] : fallback)
  };
  const paramValues = {};
  const paramListeners = {};

  let current = null;
  function data () {
    if (current) return current;
    const name = params.get('scenario') || order[0];
    const build = scenarios[name];
    current = build ? build(M) : { columns: [], data: [], encodings: [] };
    current.name = name;
    // &split=Region : every row becomes two rows (Region A / B, each number split 60 / 40) and Region goes on the Filters shelf (tests)
    const split = params.get('split');
    if (split && current.columns && current.columns.length) {
      const types = current.types || [];
      const isNum = (i) => /float|int|real|number/i.test(types[i] || '') || current.data.every((r) => r[i] && typeof r[i].nativeValue === 'number' && !(r[i].nativeValue instanceof Date));
      const nums = current.columns.map((c, i) => isNum(i) && (/^(SUM|AVG|MIN|MAX|COUNT|CNT|CNTD|COUNTD|MEDIAN|AGG)\(/i.test(c) || !/^[A-Z]+\(/i.test(c)));
      const part = (dv, f) => { const v = dv.nativeValue * f; const t = String(dv.formattedValue ?? ''); const m = t.match(/^(.*?)(-?[\d,]*\.?\d+)(.*)$/);
        if (!m) return M.dv(v, v, String(v)); const dec = (m[2].split('.')[1] || '').length; const n = parseFloat(m[2].replace(/,/g, '')) * f;
        return M.dv(v, v, m[1] + n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: m[2].includes(',') || Math.abs(parseFloat(m[2].replace(/,/g, ''))) < 1000 }) + m[3]); };
      const rows = [];
      const ratio = (i) => /^(AVG|MEDIAN)\(|%|\brate\b|ratio|average|\bavg\b/i.test(current.columns[i]);
      current.data.forEach((r) => [['A', 0.6], ['B', 0.4]].forEach(([g, f]) => rows.push(r.map((dv, i) => (nums[i] && !ratio(i) && dv && typeof dv.nativeValue === 'number' ? part(dv, f) : dv)).concat([M.dv(g, g, g)]))));
      current = { ...current, columns: current.columns.concat([split]), types: types.length ? types.concat(['string']) : undefined, data: rows, encodings: (current.encodings || []).concat([{ id: 'filters', field: M.field(split) }]) };
    }
    return current;
  }

  // ---- settings (kept per page in sessionStorage so extensions don't share settings)
  const storeKey = 'mock-settings:' + location.pathname;
  const settingsListeners = [];
  let store = {};
  try { store = JSON.parse(sessionStorage.getItem(storeKey) || '{}'); } catch (e) { /* ignore */ }
  if (params.get('cfg')) store = { config: params.get('cfg') };

  let saving = false;
  const settings = {
    get: (k) => store[k],
    set: (k, v) => { store[k] = v; },
    getAll: () => ({ ...store }),
    erase: (k) => { delete store[k]; },
    // like Tableau: a save takes a moment, and a second save while one is in progress is refused
    saveAsync: async () => {
      if (saving) { const e = new Error('Settings save already in progress'); e.errorCode = 'settings-save-in-progress'; throw e; }
      saving = true; const snap = JSON.stringify(store);
      await new Promise((r) => setTimeout(r, +params.get('saveLatency') || 80));
      saving = false;
      try { sessionStorage.setItem(storeKey, snap); } catch (e) { /* ignore */ }
      const saved = JSON.parse(snap); store = { ...store }; Object.assign(store, saved);
      settingsListeners.forEach((fn) => fn({ newSettings: { ...saved } }));
      return saved;
    },
    addEventListener: (type, fn) => { settingsListeners.push(fn); return () => {}; }
  };

  // Like Tableau: only ONE summary-data reader may be open at a time, calls take a moment,
  // and SummaryDataChanged can fire in bursts (filters, dashboard load). window.__mockFire(n) fires n events.
  const dataListeners = [];
  const markListeners = [];
  let served = []; // original row numbers of the last data read
  const selOrig = () => { try { return JSON.parse(sessionStorage.getItem('mock.sel') || '[]'); } catch (e) { return []; } };
  let readerOpen = false;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__mockFire = (n = 1) => { for (let i = 0; i < n; i++) dataListeners.forEach((fn) => fn({})); };
  window.__mockSetParam = (name, value, fireData = true) => {
    paramValues[name] = value; current = null; // data is rebuilt from the new value
    (paramListeners[name] || []).forEach((fn) => fn({ parameterName: name }));
    if (fireData) dataListeners.forEach((fn) => fn({}));
  };
  const worksheet = {
    name: 'Mock Sheet',
    addEventListener: (type, fn) => { if (type === 'summary-data-changed') dataListeners.push(fn); if (type === 'mark-selection-changed') markListeners.push(fn); return () => {}; },
    // Pages like Tableau does. Scenarios may add types: ['string','float','int','date',...] per column.
    getSummaryDataReaderAsync: async (pageRowCount) => {
      window.__mockReads = (window.__mockReads || 0) + 1;
      await wait(+params.get('latency') || 30); // ?latency=600 imitates a slow Tableau Server
      if (readerOpen) throw new Error('[mock] A summary data reader is already open. Release it before opening another.');
      readerOpen = true;
      // window.__mockEmptyReads = n: the next n reads return no rows (Tableau mid-way through applying a filter action)
      let d = window.__mockEmptyReads > 0 ? (window.__mockEmptyReads--, { ...data(), data: [] }) : data();
      // ?selfFilter=1: one dashboard filter action that targets every sheet, this one included: our own
      // selection filters our own data (like Tableau). served = original row numbers of the rows sent.
      const sel = selOrig();
      served = d.data.map((r, i) => i);
      if (params.get('selfFilter') && sel.length) { served = sel.filter((i) => i < d.data.length); d = { ...d, data: served.map((i) => d.data[i]) }; }
      const size = pageRowCount || 10000;
      const pageCount = Math.ceil(d.data.length / size); // 0 pages when there are no rows (like Tableau: no columns either)
      const columns = d.columns.map((c, i) => ({ fieldName: c, index: i, dataType: d.types ? d.types[i] : undefined }));
      return {
        pageCount,
        totalRowCount: d.data.length,
        getPageAsync: async (p) => { await wait(+params.get('pageLatency') || 20); return { columns, data: d.data.slice(p * size, (p + 1) * size) }; },
        releaseAsync: async () => { readerOpen = false; }
      };
    },
    getVisualSpecificationAsync: async () => ({ activeMarksSpecificationIndex: 0, marksSpecifications: [{ encodings: data().encodings }] }),
    // scenarios may add params: [{ name, value, formatted }]
    getParametersAsync: async () => (data().params || []).map((p) => {
      const v = p.name in paramValues ? paramValues[p.name] : p.value;
      return {
        name: p.name,
        currentValue: { value: v, nativeValue: v, formattedValue: p.name in paramValues ? String(v) : (p.formatted || String(v)) },
        dataType: p.dataType || 'string',
        // scenarios may add list: [values] (a list parameter) or range: { min, max, step }
        allowableValues: p.list ? { type: 'list', allowableValues: p.list.map((x) => ({ value: x, nativeValue: x, formattedValue: String(x) })) } : p.range ? { type: 'range', minValue: { value: p.range.min }, maxValue: { value: p.range.max }, stepSize: p.range.step || 1 } : { type: 'all' },
        changeValueAsync: async (nv) => { await wait(60); window.__mockSetParam(p.name, nv instanceof Date ? nv.toISOString().slice(0, 10) : nv); return { value: nv, formattedValue: String(nv) }; },
        addEventListener: (type, fn) => { (paramListeners[p.name] = paramListeners[p.name] || []).push(fn); return () => {}; }
      };
    }),
    hoverTupleAsync: async (id) => { window.__lastHover = id; },
    // like Tableau: the selection lives in the workbook (survives a reload of the extension), then
    // MarkSelectionChanged and SummaryDataChanged fire a moment later
    // tuple ids are row numbers of the data last read (ids outside it select nothing, like Tableau)
    selectTuplesAsync: async (ids) => {
      window.__lastSelect = ids; console.log('[mock] select', ids);
      const orig = ids.map((id) => served[id - 1]).filter((i) => i !== undefined);
      window.__lastSelectOrig = orig;
      try { sessionStorage.setItem('mock.sel', JSON.stringify(orig)); } catch (e) { /* none */ }
      setTimeout(() => { markListeners.forEach((fn) => fn({})); dataListeners.forEach((fn) => fn({})); }, +params.get('latency') || 30);
    },
    getSelectedMarksAsync: async () => {
      await wait(+params.get('latency') || 30);
      const d = data();
      const columns = d.columns.map((c, i) => ({ fieldName: c, index: i }));
      return { data: [{ columns, data: selOrig().map((i) => d.data[i]).filter(Boolean) }] };
    }
  };

  let configureCb = null;
  window.tableau = {
    TableauEventType: { SummaryDataChanged: 'summary-data-changed', MarkSelectionChanged: 'mark-selection-changed', SettingsChanged: 'settings-changed', ParameterChanged: 'parameter-changed', FilterChanged: 'filter-changed' },
    ErrorCodes: { DialogClosedByUser: 'dialog-closed-by-user' },
    SelectOptions: { Simple: 'select-options-simple', Toggle: 'select-options-toggle' },
    ClassNameKey: { Worksheet: 'tableau-worksheet' },
    extensions: {
      initializeAsync: async (cb) => { if (cb && cb.configure) configureCb = cb.configure; },
      environment: { mode },
      worksheetContent: { worksheet },
      settings,
      ui: {
        // Opens "<page>.html" as "dev/<page>-preview.html" in an overlay iframe
        displayDialogAsync: (url, payload, opts = {}) => new Promise((resolve) => {
          const wrap = document.createElement('div');
          wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.25);display:grid;place-items:center;z-index:99';
          const frame = document.createElement('iframe');
          const page = url.split('?')[0].split('/').pop().replace(/\.html$/, '');
          // a page of another extension (e.g. the How-to Guide) opens as it is; this extension's own pages open as previews
          const own = new URL('./', document.baseURI).pathname; const abs = new URL(url, document.baseURI);
          frame.src = abs.pathname.startsWith(own) ? new URL(`${page}-preview.html`, location.href).href : abs.href;
          frame.style.cssText = `width:${opts.width || 460}px;height:${Math.min(opts.height || 680, innerHeight - 20)}px;border:0;border-radius:8px;background:white;box-shadow:0 10px 40px rgba(0,0,0,.3)`;
          wrap.appendChild(frame);
          document.body.appendChild(wrap);
          window.__mockDialogTableau = {
            extensions: {
              initializeDialogAsync: async () => payload,
              settings,
              worksheetContent: { worksheet },
              ui: { closeDialog: (p) => { wrap.remove(); resolve(p); } }
            }
          };
        })
      }
    }
  };

  window.MockTableau = {
    scenario: (name, build) => { scenarios[name] = build; order.push(name); },
    openFormat: () => configureCb && configureCb()
  };

  // ---- dev toolbar
  window.addEventListener('load', () => {
    if (window.parent !== window) return;
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;right:6px;bottom:6px;z-index:50;display:flex;gap:6px;font:11px -apple-system,Segoe UI,sans-serif';
    const sel = document.createElement('select');
    sel.title = 'Sample data scenario';
    order.forEach((n) => { const o = document.createElement('option'); o.value = o.textContent = n; sel.appendChild(o); });
    sel.value = data().name;
    sel.onchange = () => { params.set('scenario', sel.value); location.search = params.toString(); };
    const btn = document.createElement('button');
    btn.textContent = 'Format Extension…';
    btn.onclick = () => window.MockTableau.openFormat();
    btn.hidden = !configureCb;
    [sel, btn].forEach((el) => { el.style.cssText = 'font:inherit;padding:4px 8px;border:1px solid #ccc;border-radius:6px;background:#fff;cursor:pointer'; });
    bar.append(sel, btn);
    document.body.appendChild(bar);
  });
})();
