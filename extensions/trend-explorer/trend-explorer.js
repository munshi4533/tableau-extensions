/* Trend Explorer (built on Smooth Trend) – Tableau Viz Extension
 * Encodings (see SmoothTrend.trex): date, value, series (optional), tooltip (optional, up to 5)
 * Features: smooth line, header with icon + KPI + growth pill, smart/Tableau tooltips,
 * growth/degrowth line coloring, high/low labels, click-to-select (drives dashboard actions),
 * KPI header (latest / previous / MTD / QTD / YTD / total / average / own calculation on the KPI shelf),
 * settings edited in Tableau's "Format Extension" dialog (format.html) and saved in the workbook.
 */
/* global d3, tableau, ExtMenu */
'use strict';

(function () {
  // ---------------------------------------------------------------- config
  const DEFAULTS = {
    title: '', // may use {Parameter name}, e.g. "{P-Measure} Trend"
    nameParam: 'auto', // the measure's name from a parameter: auto (a parameter named like "measure" / "metric" / "kpi") | a parameter name | '' (the field name)
    icon: 'auto',
    showHeader: true,
    showKpi: true, showKpiDelta: true, // the headline number at the top right, and its change pill under it
    subtitle: 'range', // range | asof | none
    kpiValue: 'auto', // auto | latest | previous | mtd | qtd | ytd | total | average | shelf
    kpiCompare: 'previous', // previous | yoy | first | peak | none
    kpiAgg: 'auto', // auto | sum | avg  (how MTD/QTD/YTD/total combine periods)
    shortNumbers: false,
    dateLevel: 'auto', // auto | day | week | month | quarter | year  (rolls the data up to this level)
    dateFormat: 'auto', // auto | tableau | mmm-yyyy | mmmm-yyyy | yyyy-mm | mm/yyyy | dd-mmm-yyyy | quarter | yyyy
    colorByGrowth: true,
    higherIsBetter: true,
    growthBasis: 'auto', // auto | value | size  (size = ignore the minus sign; auto uses size when every value is negative)
    upColor: '#0ca30c',
    downColor: '#d03b3b',
    curve: 'smooth',
    lineColor: '#2a78d6',
    lineWidth: 2.5,
    showArea: true,
    showPoints: false,
    titleSize: 14,
    kpiSize: 20,
    labelSize: 10, // value labels and line-end names
    xAxisSize: 10, // date / dimension axis
    yAxisSize: 10, // value axis
    legendSize: 11, // legend and subtitle
    valueLabels: 'minmax', // none | minmax | minmaxlast | all
    labelNumbers: 'short', // short | tableau
    showGrid: false, // horizontal gridlines behind the line
    background: 'transparent', // transparent | white | custom
    bgColor: '#ffffff',
    seriesStyles: {}, // per group (Series shelf): { color, style: solid|dashed|dotted, width, area, hidden }
    kpiSeries: '', // '' = total of all groups, or a group name for the header number
    refLines: [], // reference lines: { source: fixed|calc|measure|param, value, calc, field, param, label, labelPos, color, style, width }
    yAxis: 'auto', // auto | zero | fit  (auto starts at zero unless the data sits far from zero)
    animate: true,
    tooltipMode: 'custom',
    // 2.0: chart type, stacking, toolbar, parameters
    chartType: 'line', // line | bar
    stackMode: 'normal', // normal | stacked | pct (100%), with a dimension on Series
    barWidth: 70, roundWhere: 'top', cornerRadius: 4, // bars (shared/bar-style.js)
    btnType: true, btnStack: true, btnGrain: true, btnRange: true, btnDownload: true, // buttons on the chart
    btnMeasure: true, measure: '', // several measures on Value: buttons switch between them; the one to start with
    measures: {}, // per measure name: { name, additive } (additive false = a distinct count: never rolled up to week / month)
    filters: {}, // per filter (a dimension on the Filters shelf): the values left out
    breakdown: '', // the Breakdown field the chart starts with ('' = one line, the total)
    btnBreakdown: true,
    relevantOnly: true, // each filter lists only the values left by the other filters
    measureOrder: [], // the measure buttons, in this order
    filterOrder: [], // the filter drop-downs, in this order
    filterSort: {}, // per filter: how its values are listed — data | az | za | largest | custom
    filterValOrder: {}, // per filter: its values in your order (filterSort = custom)
    lastN: 0, // the last N periods shown (0 = all, 'custom' = rangeFrom – rangeTo)
    rangeFrom: '', rangeTo: '', // custom dates, yyyy-mm-dd
    textColors: false, titleColor: '#0b0b0b', subColor: '#898781', kpiColor: '#0b0b0b', xAxisColor: '#898781', yAxisColor: '#898781', labelColor: '#52514e', legendColor: '#52514e', // your own text colors
    markPartial: true, // the current period (not complete yet): lighter bar / dotted line end, "so far"
    tipStyle: 'light', tipBg: '#ffffff', // tooltip: light | dark | custom
    params: [], paramOrder: null, paramStyle: {}, paramLabel: {} // Tableau parameters shown on the chart (shared/param-bar.js)
  };
  // Categorical order for multiple series (validated palette, assigned in fixed order)
  const PALETTE = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
  const OTHER_COLOR = '#898781';
  const MAX_SERIES = 8;

  const ICON_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  const ICONS = {
    up: `<svg ${ICON_ATTRS}><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>`,
    down: `<svg ${ICON_ATTRS}><polyline points="22 17 13.5 8.5 8.5 13.5 2 7"/><polyline points="16 17 22 17 22 11"/></svg>`,
    flat: `<svg ${ICON_ATTRS}><path d="M3 12h18"/><path d="m15 6 6 6-6 6"/></svg>`,
    chart: `<svg ${ICON_ATTRS}><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`,
    money: `<svg ${ICON_ATTRS}><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>`,
    users: `<svg ${ICON_ATTRS}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    activity: `<svg ${ICON_ATTRS}><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`
  };

  let cfg = { ...DEFAULTS };
  let worksheet = null;
  let model = null;
  let lastData = null; // cached summary data, so settings changes can rebuild without re-querying
  let lastEnc = null;
  let params = [];
  const hiddenNow = new Set(); // groups switched off by clicking the legend (this session only) // Tableau parameters (for reference lines)
  let hasAnimated = false;
  let view = {}; // this session: type, stack, grain, range (viewers' own choices)
  let pbar = null; // the parameter bar
  let pressing = false; let pressKey = null; let redrawAfterPress = false; let pickedAt = 0; let hoverHit = null; let selectAt = null;
  let lastHoverTuple = 0;
  let selectedTuple = 0;
  // click a point: filter the dashboard; click it again or anywhere off the chart: clear (one dashboard-wide action works,
  // this sheet included — the chart keeps all its periods while its own click filters it)
  let selKeys = null; let selPeriods = new Set(); let sentKeys = new Set(); let liveData = null; let selPending = null; let paintSelNow = () => {};
  function rowKeyOf (r) {
    if (!r || !lastData) return null;
    return lastData.columns.filter((c) => !/^(float|int|integer|real|number)$/i.test(String(c.dataType || ''))).map((c) => { const dv = r[c.fieldName]; return dv ? String(dv.value) : ''; }).join('\u001f');
  }
  const rowKeyIn = (r, cols) => cols.filter((c) => !/^(float|int|integer|real|number)$/i.test(String(c.dataType || ''))).map((c) => { const dv = r[c.fieldName]; return dv ? String(dv.value) : ''; }).join('\u001f');
  function isSelfFilter (data) {
    if (!selKeys || !lastData || !data.rows.length || data.rows.length >= lastData.rows.length) return false;
    return data.rows.every((r) => { const k = rowKeyIn(r, data.columns); return selKeys.has(k) || sentKeys.has(k); });
  }
  function sendSelection (ev) {
    selfSelectAt = Date.now();
    const anchor = { tooltipAnchorPoint: { x: ev ? ev.pageX : 0, y: ev ? ev.pageY : 0 } };
    if (!selKeys) { worksheet.selectTuplesAsync([], tableau.SelectOptions.Simple, anchor).catch(() => {}); return; }
    const src = liveData || lastData;
    const byKey = new Map(); src.rows.forEach((r) => { const k = rowKeyIn(r, src.columns); (byKey.get(k) || byKey.set(k, []).get(k)).push(r.__tupleId); });
    if (liveData && ![...selKeys].every((k) => byKey.has(k))) { selPending = ev || {}; worksheet.selectTuplesAsync([], tableau.SelectOptions.Simple, anchor).catch(() => {}); setTimeout(refresh, 3000); return; }
    sentKeys = liveData ? new Set([...sentKeys, ...selKeys]) : new Set(selKeys);
    worksheet.selectTuplesAsync([].concat(...[...selKeys].map((k) => byKey.get(k) || [])), tableau.SelectOptions.Simple, anchor).catch(() => {});
  }
  function clearSelection (ev) { selKeys = null; selPeriods = new Set(); sendSelection(ev); paintSelNow(); }

  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- init
  async function init () {
    try {
      // "configure" is called by Tableau's Format Extension button (see <context-menu> in the .trex)
      await tableau.extensions.initializeAsync({ configure: openFormatDialog });
    } catch (e) {
      showEmpty('<b>Could not start the extension.</b><br>' + escapeHtml(e.message || String(e)));
      return;
    }
    worksheet = tableau.extensions.worksheetContent.worksheet;
    if (!model) document.body.classList.add('is-first-load');

    loadSettings();
    try { view = JSON.parse(sessionStorage.getItem(viewKey()) || '{}') || {}; } catch (e) { view = {}; }
    pbar = ParamBar.create({ worksheet, host: () => $('params'), cfg: () => cfg, onChange: () => { if (model && !model.empty && !model.error) renderHeader(window.innerHeight < 130); }, onBusy: (on) => { setUpdating(on); if (on) setTimeout(() => { if (!loading) setUpdating(false); }, 5000); } });
    pbar.read(true).then(() => { pbar.draw(); if (model && !model.empty && !model.error) renderHeader(window.innerHeight < 130); });
    $('toolbar').addEventListener('click', onToolbar);
    $('toolbar').addEventListener('change', (e) => { const el = e.target; if (el.dataset && el.dataset.ctl === 'breakdown') { view.breakdown = el.value; saveView(); saveStartView(); hasAnimated = true; rebuild(); render(); } });
    $('filters').addEventListener('click', onFilterClick);
    document.addEventListener('click', (e) => { if (selKeys && Date.now() - pickedAt > 400 && !e.target.closest('.st-overlay, #toolbar, #params, #filters, .st-pop, .st-cal, .ext-menu, .st-legend')) clearSelection(e); if ($('fPop') && !e.target.closest('.st-pop, .st-fbtn')) closeFilterPop(); const mn = $('dlMenu'); if (mn && !mn.hidden && !e.target.closest('.st-dl')) mn.hidden = true; if (!e.target.closest('.st-cal, [data-ctl=range]')) closeCalendar(); });

    worksheet.addEventListener(tableau.TableauEventType.SummaryDataChanged, refresh);
    try { worksheet.addEventListener(tableau.TableauEventType.FilterChanged, refresh); } catch (e) { /* not in this host */ }
    watchParameters();
    loadParameters();
    try {
      tableau.extensions.settings.addEventListener(tableau.TableauEventType.SettingsChanged, () => {
        const before = { ...cfg };
        loadSettings();
        // the author changed a start setting in Format: drop viewers' own choice for it
        for (const [k, v] of [['chartType', 'type'], ['stackMode', 'stack'], ['dateLevel', 'grain'], ['lastN', 'range']]) if (String(before[k]) !== String(cfg[k]) && view[v] !== undefined) delete view[v];
        saveView();
        hasAnimated = true;
        rebuild();
        render();
        if (pbar) pbar.draw();
      });
    } catch (e) { /* settings events not available in this host */ }

    // redraw only when the chart area really changed size (not after our own header/legend updates)
    // never redraw while the mouse button is down (the first click on the zone makes Tableau resize it a little;
    // a redraw between press and release turned that click into a click on nothing)
    const resized = () => { const c = $('chart'); if (model && (c.clientWidth !== drawnSize.w || c.clientHeight !== drawnSize.h)) { if (pressing) redrawAfterPress = true; else render(); } };
    const ro = new ResizeObserver(debounce(resized, 60));
    document.addEventListener('pointerup', (e) => {
      if (e.button !== 0 || !pressing) return;
      pressing = false;
      if (hoverHit && selectAt) { const h = hoverHit(e); if (h && pressKey !== null && h.k === pressKey) { pickedAt = Date.now(); selectAt(e, h); } }
      pressKey = null;
      if (redrawAfterPress) { redrawAfterPress = false; setTimeout(resized, 0); }
    });
    ro.observe(document.body); ro.observe($('chart'));
    // a sheet that loads hidden (dashboard tab, show/hide container) has no size yet: draw when it appears
    document.addEventListener('visibilitychange', () => { if (!document.hidden && model && !drawnSize.w) render(); });

    // right-click anywhere on the chart -> Format Extension (when editing the workbook)
    ExtMenu.attach(() => {
      hideTooltip();
      return [ExtMenu.authoring() && { label: 'Format Extension…', icon: 'format', action: openFormatDialog }];
    });

    load();
  }

  const EVENT_MERGE_MS = 40;
  let loading = false; let loadAgain = false; let eventTimer = 0;
  function refresh () { clearTimeout(eventTimer); eventTimer = setTimeout(load, EVENT_MERGE_MS); }
  // Smooth updates when other sheets filter this one (dashboard actions, filters, parameters):
  //  - Tableau can answer with no rows while it is still applying a filter: keep the cards and ask again
  //    (shows "No data" only when it stays empty);
  //  - the same data again (duplicate events, selections) does not redraw anything.
  let lastSig = ''; let emptyTries = 0;
  let selfSelectAt = 0; // time of our own selectTuplesAsync (a click on a bar)
  const EMPTY_WAITS = [400, 800, 1500, 3000, 4500];
  let updTimer = 0;
  function setUpdating (on) {
    clearTimeout(updTimer);
    let badge = document.getElementById('updating');
    if (on && !badge) { badge = document.createElement('div'); badge.id = 'updating'; badge.className = 'ext-updating'; badge.innerHTML = '<i></i>Updating…'; document.body.appendChild(badge); }
    document.body.classList.toggle('is-updating', !!on);
  }
  async function load () {
    if (loading) { loadAgain = true; return; }
    loading = true; loadAgain = false;
    let changed = false; let waiting = false;
    // a slow answer (Tableau Server): show "Updating…" after a moment instead of looking frozen
    // (not for the reload Tableau sends after our own click: that would fade the point you just clicked)
    if (lastData) updTimer = setTimeout(() => { if (Date.now() - selfSelectAt > 4000) setUpdating(true); }, 450); // checked when it fires: the click may come a moment later
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const [data, enc] = await Promise.all([getSummaryRows(), getEncodings()]);
        // Tableau Server can answer "no rows" for several seconds on a cold filter query: keep the chart
        // (faded, "Updating…") and ask again with growing gaps, ~10 s in total, before showing "No data"
        if (!data.rows.length && lastData && lastData.rows.length && emptyTries < EMPTY_WAITS.length) {
          setUpdating(true); setTimeout(refresh, EMPTY_WAITS[emptyTries++]); waiting = true; break;
        }
        emptyTries = 0;
        const sig = signature(data, enc);
        if (sig !== lastSig || !model || model.error) {
          lastSig = sig;
          if (isSelfFilter(data)) liveData = data; // our own click filtered this sheet: keep every period on the chart
          else { liveData = null; lastData = data; lastEnc = enc; model = makeModel(data, enc); changed = true; if (selKeys && !data.rows.some((r) => selKeys.has(rowKeyIn(r, data.columns)))) { selKeys = null; selPeriods = new Set(); } }
        }
        break;
      } catch (e) {
        console.error(e);
        if (loadAgain) break;
        if (attempt === 0) { await new Promise((r) => setTimeout(r, 300)); continue; }
        if (!lastData) { model = { error: e.message || String(e) }; changed = true; }
      }
    }
    loading = false;
    document.body.classList.remove('is-first-load');
    if (!waiting) setUpdating(false);
    if (changed) render();
    if (selPending && !liveData) { const ev = selPending; selPending = null; sendSelection(ev); }
    if (loadAgain) load();
  }
  // quick fingerprint of the data (fields + every value) to skip redraws when nothing changed
  function signature ({ rows, columns }, enc) {
    let h = 2166136261;
    const add = (str) => { for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } };
    add(JSON.stringify(Object.keys(enc).map((k) => [k, (enc[k] || []).map((f) => f.name)])));
    add(columns.map((c) => c.fieldName).join('|'));
    for (const r of rows) for (const c of columns) { const dv = r[c.fieldName]; add(dv ? String(dv.value) + '\u0001' + (dv.formattedValue ?? '') : ''); }
    return rows.length + ':' + (h >>> 0);
  }
  async function watchParameters () {
    try {
      const list = await worksheet.getParametersAsync();
      list.forEach((p) => p.addEventListener(tableau.TableauEventType.ParameterChanged, () => { refresh(); setTimeout(refresh, 800); }));
    } catch (e) { /* parameters not available */ }
  }



  // Parameters can drive reference lines; re-draw when one changes
  async function loadParameters () {
    try {
      const list = await worksheet.getParametersAsync();
      params = list.map((p) => ({ name: p.name, value: toNumber(p.currentValue), label: p.currentValue && p.currentValue.formattedValue }));
      list.forEach((p) => {
        if (p.__stHooked) return;
        p.__stHooked = true;
        p.addEventListener(tableau.TableauEventType.ParameterChanged, async () => { await loadParameters(); render(); });
      });
    } catch (e) { params = []; }
  }

  function rebuild () {
    if (!lastData || !lastEnc) return;
    try { model = makeModel(lastData, lastEnc); } catch (e) { console.error(e); model = { error: e.message || String(e) }; }
  }

  // ---------------------------------------------------------------- data access
  async function getSummaryRows () {
    const reader = await worksheet.getSummaryDataReaderAsync(undefined, {
      ignoreSelection: true,
      applyWorksheetFormatting: true
    });
    const rows = [];
    let columns = [];
    let offset = 0;
    try {
    for (let p = 0; p < reader.pageCount; p++) {
      const page = await reader.getPageAsync(p);
      columns = page.columns;
      for (let i = 0; i < page.data.length; i++) {
        const row = { __tupleId: offset + i + 1 };
        for (const col of columns) row[col.fieldName] = page.data[i][col.index];
        rows.push(row);
      }
      offset += page.data.length;
    }
    } finally { await reader.releaseAsync().catch(() => {}); } // always release, or every later load fails
    return { rows, columns };
  }

  async function getEncodings () {
    const spec = await worksheet.getVisualSpecificationAsync();
    const map = {};
    if (spec.activeMarksSpecificationIndex < 0) return map;
    const card = spec.marksSpecifications[spec.activeMarksSpecificationIndex];
    for (const enc of card.encodings) {
      (map[enc.id] = map[enc.id] || []).push(enc.field);
    }
    return map;
  }

  // ---------------------------------------------------------------- several measures, filters on the chart
  let EXCLUDE_COLS = []; let MEAS = []; let FILTERS = []; let BREAKS = []; // [{ name, k, values }]
  const measName = (f) => cleanName(f && f.name ? f.name : 'Value');
  const measureAdds = (f) => { const o = (cfg.measures || {})[measName(f)]; return o && o.additive !== undefined ? o.additive !== false : !/^(CNTD|COUNTD)\(/i.test(String(f && f.name || '')); };
  const measureLabel = (f) => ((cfg.measures || {})[measName(f)] || {}).name || measName(f);
  const activeIndex = () => { const want = view.measure || cfg.measure || (MEAS[0] && MEAS[0].name); const i = MEAS.findIndex((m) => m.name === want); return i < 0 ? 0 : i; };
  const excludedVals = () => { const f = view.filters !== undefined ? view.filters : cfg.filters; return f && typeof f === 'object' ? f : {}; };
  // the measure picked (one of the measures on Value) and the rows the drop-downs leave in
  function makeModel (data, enc) {
    const vals = enc.value || [];
    const names = data.columns.map((c) => c.fieldName);
    // the measures, in your order
    const mo = Array.isArray(cfg.measureOrder) ? cfg.measureOrder : [];
    MEAS = vals.map((f, i) => ({ name: measName(f), field: f, k: resolveColumn(f, names), seen: i }))
      .sort((a, b) => { const ia = mo.indexOf(a.name); const ib = mo.indexOf(b.name); return (ia < 0 ? 1e6 + a.seen : ia) - (ib < 0 ? 1e6 + b.seen : ib); });
    const act = MEAS.length ? [MEAS[activeIndex()].field] : [];
    // breakdown: the fields on the Breakdown shelf; one line (total) until one is picked
    BREAKS = (enc.series || []).map((f) => ({ name: cleanName(f.name), field: f, k: resolveColumn(f, names) }));
    const bWant = view.breakdown !== undefined ? view.breakdown : cfg.breakdown;
    const bAct = BREAKS.find((x) => x.name === bWant) || null;
    // the filters (Filters shelf), in your order; each one's values sorted as set in Format
    const fo = Array.isArray(cfg.filterOrder) ? cfg.filterOrder : [];
    const actK = MEAS.length ? MEAS[activeIndex()].k : null;
    FILTERS = (enc.filters || []).map((f, i) => {
      const k = resolveColumn(f, names); if (!names.includes(k)) return null;
      const name = cleanName(f.name); const seen = new Map(); const tot = new Map();
      data.rows.forEach((r) => { const v = formatted(r[k]) || 'Null'; if (!seen.has(v)) seen.set(v, seen.size); const y = actK ? toNumber(r[actK]) : null; if (y !== null) tot.set(v, (tot.get(v) || 0) + y); });
      let values = [...seen.keys()]; const how = (cfg.filterSort || {})[name] || 'data';
      const nat = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
      if (how === 'az') values.sort(nat); else if (how === 'za') values.sort((a, b) => nat(b, a));
      else if (how === 'largest') values.sort((a, b) => (tot.get(b) || 0) - (tot.get(a) || 0));
      else if (how === 'custom') { const own = ((cfg.filterValOrder || {})[name] || []).filter((v) => seen.has(v)); values = own.concat(values.filter((v) => !own.includes(v))); }
      return { name, k, values, seen: i };
    }).filter(Boolean).sort((a, b) => { const ia = fo.indexOf(a.name); const ib = fo.indexOf(b.name); return (ia < 0 ? 1e6 + a.seen : ia) - (ib < 0 ? 1e6 + b.seen : ib); });
    EXCLUDE_COLS = MEAS.map((m) => m.k).concat(FILTERS.map((x) => x.k)).concat(BREAKS.filter((x) => x !== bAct).map((x) => x.k));
    const ex = excludedVals();
    // relevant values: each list shows only the values left by the other filters (pick Incoming Funds → only its sub types)
    if (cfg.relevantOnly !== false && FILTERS.length > 1) {
      const pass = (r, skip) => FILTERS.every((x, j) => j === skip || !(ex[x.name] || []).includes(formatted(r[x.k]) || 'Null'));
      FILTERS.forEach((x, j) => { const rel = new Set(); data.rows.forEach((r) => { if (pass(r, j)) rel.add(formatted(r[x.k]) || 'Null'); }); x.allValues = x.values; x.values = x.values.filter((v) => rel.has(v)); });
    }
    const rows = FILTERS.length ? data.rows.filter((r) => FILTERS.every((x) => !(ex[x.name] || []).includes(formatted(r[x.k]) || 'Null'))) : data.rows;
    return buildModel({ rows, columns: data.columns }, { ...enc, value: act, series: bAct ? [bAct.field] : [] });
  }

  // ---------------------------------------------------------------- model
  function buildModel ({ rows, columns }, enc) {
    const dateF = enc.date && enc.date[0];
    const valF = enc.value && enc.value[0];
    const serF = enc.series && enc.series[0];
    const ttF = enc.tooltip || [];
    const kpiF = enc.kpi || [];
    if (!dateF || !valF) return { empty: true, needDate: !dateF, needValue: !valF };

    const colNames = columns.map((c) => c.fieldName);
    const key = (f) => resolveColumn(f, colNames);
    const dateK = key(dateF);
    const valK = key(valF);
    const serK = serF ? key(serF) : null;
    // Extra tooltip fields = whatever sits on Tableau's built-in Tooltip (or Detail) tile,
    // i.e. every summary-data column not used by our own shelves.
    const used = new Set([dateK, valK, serK, ...kpiF.map(key), ...EXCLUDE_COLS].filter(Boolean));
    const ttNamed = ttF.map((f) => ({ name: f.name, k: key(f) })).filter((t) => t.k);
    const ttK = ttNamed.length ? ttNamed : colNames.filter((c) => !used.has(c)).map((c) => ({ name: c, k: c }));
    const kpiK = kpiF.map((f) => ({ name: cleanName(f.name), k: key(f) })).filter((t) => t.k);
    let kpiRows = null; let mixedDistinct = false; // rows of the KPI shelf at the latest date (one per group when Series is used)
    const measMaps = new Map(); // extra numeric fields (Detail / Tooltip) per period, for reference lines

    // Decide the x type from the data
    const parsed = rows.map((r) => parseX(r[dateK]));
    const types = new Set(parsed.filter(Boolean).map((p) => p.t));
    const xType = types.size === 1 ? [...types][0] : 'ordinal';

    // Date level: detect it from the data, or roll the data up to the level chosen in Format
    let rawGrain = 'period';
    if (xType === 'time') {
      const uniq = [...new Set(parsed.filter(Boolean).map((p) => +p.v))].sort((a, b) => a - b);
      rawGrain = detectGrain(uniq).grain;
    }
    const want = view.grain || cfg.dateLevel;
    let level = xType === 'time' && want && want !== 'auto' ? want : null;
    // a unique count (COUNTD) can't be added up into weeks / months: keep the sheet's own level
    const distinct = !measureAdds(valF);
    const ORDER = ['day', 'week', 'month', 'quarter', 'year'];
    let distinctHeld = false;
    if (level && distinct && ORDER.indexOf(level) > ORDER.indexOf(rawGrain)) { level = null; distinctHeld = true; }
    // the data before rolling it up (daily totals): MTD / QTD / YTD and "so far" compare the same days
    let rawAcc = null;
    if (level && xType === 'time') {
      rawAcc = new Map();
      rows.forEach((r, i) => { const p = parsed[i]; const y = toNumber(r[valK]); if (!p || y === null) return; const k = +p.v; const o = rawAcc.get(k) || { k, y: 0, n: 0 }; o.y += y; o.n++; rawAcc.set(k, o); });
    }
    if (level) parsed.forEach((p) => { if (p) p.v = floorDate(p.v, level); });

    const ordinalOrder = [];
    const seenOrd = new Set();
    const seriesMap = new Map();
    let unitSample = null;

    rows.forEach((r, i) => {
      const dv = r[valK];
      const y = toNumber(dv);
      const px = parsed[i];
      if (y === null || !px) return;
      const xLabel = formatted(r[dateK]);
      const x = xType === 'ordinal' ? xLabel : px.v;
      const k = xType === 'ordinal' ? xLabel : +px.v;
      if (xType === 'ordinal' && !seenOrd.has(k)) { seenOrd.add(k); ordinalOrder.push(k); }
      if (dv && dv.formattedValue && (!unitSample || Math.abs(y) > Math.abs(unitSample.y))) unitSample = { text: dv.formattedValue, y }; // largest value: best for spotting K / Mn display units
      for (const t of ttK) {
        const v = toNumber(r[t.k]);
        if (v === null) continue;
        if (!measMaps.has(t.k)) measMaps.set(t.k, { name: cleanName(t.name), byKey: new Map(), sample: r[t.k].formattedValue, sampleY: v });
        measMaps.get(t.k).byKey.set(k, v);
      }
      if (kpiK.length && toNumber(r[kpiK[0].k]) !== null) {
        const rank = xType === 'ordinal' ? ordinalOrder.indexOf(k) : k;
        if (!kpiRows || rank > kpiRows.rank) kpiRows = { rank, rows: [r] };
        else if (rank === kpiRows.rank) kpiRows.rows.push(r);
      }

      const sName = serK ? formatted(r[serK]) : (valF.name ? cleanName(valF.name) : 'Value');
      if (!seriesMap.has(sName)) seriesMap.set(sName, new Map());
      const pts = seriesMap.get(sName);
      if (pts.has(k)) { // same period twice (rolled-up dates, or a dimension on Detail) -> combine
        const p = pts.get(k);
        if (distinct) { // a number that doesn't add up (already aggregated per day): the same number on every row is that day's number
          if (Math.abs(p.y - y) > 1e-9 * Math.max(1, Math.abs(y))) { mixedDistinct = true; p.y = Math.max(p.y, y); }
          p.tupleIds.push(r.__tupleId); return;
        }
        p.y += y;
        p.n++;
        p.yLabel = null;
        p.tupleIds.push(r.__tupleId);
      } else {
        pts.set(k, {
          k,
          x,
          xLabel,
          y,
          yLabel: dv.formattedValue,
          tupleId: r.__tupleId,
          tupleIds: [r.__tupleId],
          n: 1,
          extras: ttK.map((t) => ({ name: cleanName(t.name), value: formatted(r[t.k]) }))
        });
      }
    });

    const unit = unitSample ? detectUnit(unitSample.text, unitSample.y) : detectUnit(null);
    // Combined periods: sum, or average for % measures / when "Average" is chosen
    const useAvg = cfg.kpiAgg === 'avg' || (cfg.kpiAgg === 'auto' && unit.pct);
    if (useAvg) seriesMap.forEach((m) => m.forEach((p) => { if (p.n > 1) p.y /= p.n; }));
    const keyOrder = xType === 'ordinal'
      ? ordinalOrder
      : [...new Set([].concat(...[...seriesMap.values()].map((m) => [...m.keys()])))].sort((a, b) => a - b);
    const keyIndex = new Map(keyOrder.map((k, i) => [k, i]));

    let series = [...seriesMap.entries()].map(([name, m]) => ({
      name,
      points: [...m.values()].sort((a, b) => keyIndex.get(a.k) - keyIndex.get(b.k))
    }));

    // Grain of what we plot (day / week / month / quarter / year)
    let grain = 'period'; let grainMs = 0;
    if (xType === 'time') {
      if (level) { grain = level; grainMs = GRAIN_MS[level]; } else ({ grain, grainMs } = detectGrain(keyOrder));
      // Date labels follow the grain (e.g. "Jan 2025" for monthly data) unless "As in Tableau" is chosen
      if (cfg.dateFormat !== 'tableau' || level) {
        series.forEach((s) => s.points.forEach((p) => { p.xLabel = fmtDate(new Date(p.k), grain); }));
      }
    }

    // Year-over-year setup: Series = YEAR(date) and every date moved onto one calendar year
    // ("Date for Axis" trick). Dates then carry a dummy year, so show them without it, and compare years.
    const yearRe = /^(FY\s?)?\d{4}$/i;
    const yearCompare = xType === 'time' && series.length >= 2 && series.length <= MAX_SERIES &&
      series.every((s) => yearRe.test(String(s.name).trim())) &&
      new Set(keyOrder.map((k) => new Date(k).getUTCFullYear())).size === 1;
    let latestYear = '';
    if (yearCompare) {
      const yr = (n) => +String(n).replace(/\D/g, '');
      latestYear = series.reduce((a, s) => (yr(s.name) > yr(a) ? s.name : a), series[0].name);
      series.forEach((s) => s.points.forEach((p) => { p.xLabel = fmtNoYear(new Date(p.k), grain); }));
    }

    // Fold series beyond the palette into "Other" (never generate extra hues)
    if (series.length > MAX_SERIES) {
      series.sort((a, b) => lastY(b) - lastY(a));
      const keep = series.slice(0, MAX_SERIES - 1);
      const rest = series.slice(MAX_SERIES - 1);
      const om = new Map();
      rest.forEach((s) => s.points.forEach((p) => {
        const o = om.get(p.k) || { k: p.k, x: p.x, xLabel: p.xLabel, y: 0, yLabel: null, tupleId: 0, extras: [] };
        o.y += p.y; om.set(p.k, o);
      }));
      keep.push({ name: `Other (${rest.length})`, other: true, points: [...om.values()].sort((a, b) => keyIndex.get(a.k) - keyIndex.get(b.k)) });
      series = keep;
    }
    series.forEach((s, i) => {
      s.color = (cfg.seriesStyles && cfg.seriesStyles[s.name] && cfg.seriesStyles[s.name].color) || (s.other ? OTHER_COLOR : PALETTE[i % PALETTE.length]);
      s.byKey = new Map(s.points.map((p, j) => [p.k, j]));
    });

    // Total per period, for the header KPI
    const totals = keyOrder.map((k) => {
      let y = 0; let label = null; let n = 0;
      for (const s of series) {
        const j = s.byKey.get(k);
        if (j !== undefined) { y += s.points[j].y; label = label || s.points[j].xLabel; n++; }
      }
      return n ? { k, y: unit.pct ? y / n : y, xLabel: label } : null; // adding up percentages across groups means nothing
    }).filter(Boolean);

    if (!totals.length) return { empty: true, noData: true };
    if (mixedDistinct && (FILTERS.length || BREAKS.length)) return { empty: true, mixedDistinct: true, valueName: measureLabel(valF) };

    let kpiShelf = null;
    if (kpiRows) {
      const [a, b] = kpiK;
      // with a dimension on Series there is one row per group: use the chosen group, or combine them
      let kr = kpiRows.rows;
      const kName = cfg.kpiSeries || latestYear;
      if (serK && kName) { const one = kr.filter((r) => formatted(r[serK]) === kName); if (one.length) kr = one; }
      const sample = kr[0][a.k];
      const kUnit = detectUnit(sample && sample.formattedValue, toNumber(sample));
      const avg = cfg.kpiAgg === 'avg' || (cfg.kpiAgg === 'auto' && kUnit.pct);
      const comb = (k) => { const v = kr.map((r) => toNumber(r[k])).filter((x) => x !== null); return v.length ? (avg ? d3.mean(v) : d3.sum(v)) : null; };
      const value = kr.length === 1 ? toNumber(sample) : comb(a.k);
      kpiShelf = {
        name: a.name,
        value,
        valueLabel: kr.length === 1 ? formatted(sample) : fmtNum(value, kUnit),
        compareName: b ? b.name : null,
        compare: b ? (kr.length === 1 ? toNumber(kr[0][b.k]) : comb(b.k)) : null
      };
    }

    return {
      xType,
      keys: keyOrder,
      series,
      totals,
      unit,
      single: series.length === 1,
      grain,
      grainMs,
      rawGrain,
      allNegative: series.every((s0) => s0.points.every((p) => p.y <= 0)) && series.some((s0) => s0.points.some((p) => p.y < 0)),
      kpiShelf,
      measures: [...measMaps.entries()].map(([key, v]) => ({ key, name: v.name, byKey: v.byKey, unit: detectUnit(v.sample, v.sampleY) })),
      valueName: measureLabel(valF),
      seriesName: serF ? cleanName(serF.name) : null,
      yearCompare,
      latestYear,
      distinct,
      distinctHeld,
      fromLabels: xType === 'time' && parsed.some((p) => p && p.label),
      rawTotals: rawAcc && !yearCompare ? [...rawAcc.values()].sort((a, b) => a.k - b.k).map((o) => ({ k: o.k, y: unit.pct ? o.y / o.n : o.y, xLabel: fmtDate(new Date(o.k), rawGrain) })) : null
    };
  }

  const GRAIN_MS = { day: 864e5, week: 7 * 864e5, month: 30.44 * 864e5, quarter: 91.3 * 864e5, year: 365.25 * 864e5 };

  function detectGrain (sortedKeys) {
    if (sortedKeys.length < 2) return { grain: 'month', grainMs: GRAIN_MS.month };
    const ms = d3.median(d3.pairs(sortedKeys, (a, b) => b - a));
    const days = ms / 864e5;
    const grain = days <= 1.5 ? 'day' : days <= 8 ? 'week' : days <= 32 ? 'month' : days <= 95 ? 'quarter' : 'year';
    return { grain, grainMs: ms };
  }

  function floorDate (d, level) {
    const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    switch (level) {
      case 'year': return new Date(Date.UTC(y, 0, 1));
      case 'quarter': return new Date(Date.UTC(y, m - (m % 3), 1));
      case 'month': return new Date(Date.UTC(y, m, 1));
      case 'week': return d3.utcSunday.floor(d); // weeks start on Sunday (Tableau default)
      default: return d3.utcDay.floor(d);
    }
  }

  const DATE_FORMATS = { 'dd-mmm-yy': '%d-%b-%y', 'dd/mm/yyyy': '%d/%m/%Y', 'yyyy/mm/dd': '%Y/%m/%d', 'mmm-yyyy': '%b %Y', 'mmmm-yyyy': '%B %Y', 'yyyy-mm': '%Y-%m', 'mm/yyyy': '%m/%Y', 'dd-mmm-yyyy': '%-d %b %Y', yyyy: '%Y' };
  const quarterLabel = (d) => `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}`;

  function fmtDate (d, grain) {
    const f = cfg.dateFormat;
    if (f === 'quarter') return quarterLabel(d);
    if (DATE_FORMATS[f]) return d3.utcFormat(DATE_FORMATS[f])(d);
    switch (grain) {
      case 'year': return d3.utcFormat('%Y')(d);
      case 'quarter': return quarterLabel(d);
      case 'month': return d3.utcFormat('%b %Y')(d);
      case 'week': return d3.utcFormat('Week of %d-%b-%y')(d);
      default: return d3.utcFormat('%d-%b-%y')(d); // DD-MMM-YY
    }
  }

  // dates in a year-over-year chart, without the dummy year
  function fmtNoYear (d, grain) {
    switch (grain) {
      case 'quarter': return `Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
      case 'month': return d3.utcFormat('%b')(d);
      case 'week': return d3.utcFormat('Week of %-d %b')(d);
      case 'year': return d3.utcFormat('%Y')(d);
      default: return d3.utcFormat('%-d %b')(d);
    }
  }

  function resolveColumn (field, colNames) {
    if (!field) return null;
    if (colNames.includes(field.name)) return field.name;
    const hit = colNames.find((c) => c.toLowerCase() === String(field.name).toLowerCase()) ||
      colNames.find((c) => c.includes(cleanName(field.name)));
    return hit || field.name;
  }

  function parseX (dv) {
    if (!dv) return null;
    const nv = dv.nativeValue;
    if (nv === null || nv === undefined || nv === '%null%') return null;
    if (nv instanceof Date && !isNaN(nv)) return { t: 'time', v: nv };
    if (typeof nv === 'number') return { t: 'number', v: nv };
    const s = typeof dv.value === 'string' ? dv.value : '';
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):?(\d{2})?)?/);
    if (m) return { t: 'time', v: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0))) };
    const lab = periodLabel(formatted(dv));
    if (lab) return { t: 'time', v: lab, label: true };
    return { t: 'ordinal', v: formatted(dv) };
  }
  // your own period field (e.g. a "Formatted Date" calculation): June-2026, Jan-26, 2026-01, W45-2026, Q1 2026, 13 Dec 2026, 2026
  const MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function periodLabel (raw) {
    const s = String(raw || '').trim(); let m;
    const mon = (t) => MON3.indexOf(t.slice(0, 3).toLowerCase());
    const yr = (t) => (t.length === 2 ? 2000 + +t : +t);
    if ((m = s.match(/^([A-Za-z]{3,9})[\s\-'’,.]*(\d{4}|\d{2})$/)) && mon(m[1]) >= 0) return new Date(Date.UTC(yr(m[2]), mon(m[1]), 1));
    if ((m = s.match(/^(\d{4})[-/](\d{1,2})$/))) return new Date(Date.UTC(+m[1], +m[2] - 1, 1));
    if ((m = s.match(/^(?:W|Wk|Week)\s*(\d{1,2})[\s\-,/]*(\d{4}|\d{2})$/i)) || (m = s.match(/^(\d{4})[\s-]*W(\d{1,2})$/i))) {
      const y = /^\d{4}/.test(s) ? +m[1] : yr(m[2]); const w = /^\d{4}/.test(s) ? +m[2] : +m[1];
      const jan4 = Date.UTC(y, 0, 4); const dow = (new Date(jan4).getUTCDay() + 6) % 7; return new Date(jan4 - dow * 864e5 + (w - 1) * 7 * 864e5);
    }
    if ((m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s\-,]*(\d{4}|\d{2})$/)) && mon(m[2]) >= 0) return new Date(Date.UTC(yr(m[3]), mon(m[2]), +m[1]));
    if ((m = s.match(/^Q([1-4])[\s-]*(\d{4})$/i))) return new Date(Date.UTC(+m[2], (+m[1] - 1) * 3, 1));
    if ((m = s.match(/^(\d{4})[\s-]*Q([1-4])$/i))) return new Date(Date.UTC(+m[1], (+m[2] - 1) * 3, 1));
    return null;
  }

  function toNumber (dv) {
    if (!dv) return null;
    const v = typeof dv.nativeValue === 'number' ? dv.nativeValue : Number(dv.value);
    return Number.isFinite(v) ? v : null;
  }
  const formatted = (dv) => (dv ? String(dv.formattedValue ?? dv.value ?? '') : '');
  const lastY = (s) => (s.points.length ? s.points[s.points.length - 1].y : -Infinity);
  const cleanName = (n) => String(n || '').replace(/^(SUM|AVG|MIN|MAX|CNT|CNTD|COUNT|COUNTD|MEDIAN|ATTR|AGG|STDEV|VAR|YEAR|QUARTER|MONTH|WEEK|DAY|MY|MDY|QR|TMN|TQR|TYR|TWK|TDY)\((.*)\)$/i, '$2');

  // ---------------------------------------------------------------- number formatting
  // Reads prefix/suffix from Tableau's formatted text, and the display scale by comparing the text
  // with the real value: "892 Mn" for 892,000,000 -> scale 1e6, so our own numbers print the same way.
  function detectUnit (sample, value) {
    if (!sample) return { prefix: '', suffix: '', pct: false, scale: 1, decimals: null };
    const s = String(sample).trim();
    const prefix = (s.match(/^[^\d\-−(.]*/) || [''])[0];
    const suffix = (s.match(/[^\d.,)]*$/) || [''])[0];
    const pct = /%/.test(suffix);
    const num = (s.match(/\d[\d,]*(\.\d+)?/) || [''])[0];
    const shown = parseFloat(num.replace(/,/g, ''));
    let scale = 1;
    if (!pct && Number.isFinite(value) && value !== 0 && shown > 0) {
      const r = Math.log10(Math.abs(value) / shown);
      const best = [0, 3, 6, 9, 12].reduce((a, e) => (Math.abs(r - e) < Math.abs(r - a) ? e : a), 0);
      if (Math.abs(r - best) < 0.3) scale = Math.pow(10, best);
    }
    const dm = num.match(/\.(\d+)$/);
    return { prefix, suffix, pct, scale, decimals: dm ? dm[1].length : 0 };
  }

  function fmtNum (v, unit, compact) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    const u = unit || model.unit;
    let n = u.pct ? v * 100 : v;
    const neg = n < 0;
    n = Math.abs(n);
    let body;
    if (u.pct) body = d3.format(',.1f')(n);
    else if (u.scale > 1) { // same display unit as Tableau (e.g. 892 Mn); small numbers get a decimal or two
      const q = n / u.scale;
      body = q === 0 ? '0' : d3.format(`,.${Math.max(u.decimals || 0, q < 1 ? 2 : q < 10 ? 1 : 0)}${compact ? '~' : ''}f`)(q); // axis ticks: 2.5M not 2.50M
    } else if (compact && n >= 1000) body = d3.format('.3~s')(n).replace('G', 'B');
    else body = d3.format(n >= 100 ? ',.0f' : ',.2~f')(n);
    return (neg ? '−' : '') + u.prefix + body + u.suffix;
  }

  // Absolute change; for percentage measures this is percentage points (pp)
  function fmtDelta (d) {
    const sign = d > 0 ? '+' : d < 0 ? '−' : '';
    if (model.unit.pct) return sign + d3.format('.1f')(Math.abs(d * 100)) + ' pp';
    return sign + fmtNum(Math.abs(d), null, true);
  }

  function fmtPct (p) {
    if (p === null || !Number.isFinite(p)) return null;
    const a = Math.abs(p * 100);
    return (a >= 100 ? d3.format(',.0f')(a) : d3.format('.1f')(a)) + '%';
  }

  // Growth by size: for all-negative measures (overdraft, losses…) "growing" means the number gets bigger without its sign
  function bySize () { return cfg.growthBasis === 'size' || (cfg.growthBasis !== 'value' && !!(model && model.allNegative)); }
  function change (curr, base) {
    // colors always follow the real value: "Higher is better" on => going up is good (green)
    const valueDir = curr > base ? 'up' : curr < base ? 'down' : 'flat';
    const tone = valueDir === 'flat' ? 'flat' : ((valueDir === 'up') === !!cfg.higherIsBetter ? 'good' : 'bad');
    // arrows and % can follow the size of the number instead (negative measures: -3.8M vs -3.6M is ▲ growth)
    if (bySize()) { curr = Math.abs(curr); base = Math.abs(base); }
    const delta = curr - base;
    const pct = base !== 0 ? delta / Math.abs(base) : null;
    const dir = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
    return { delta, pct, dir, tone };
  }
  const arrow = (dir) => (dir === 'up' ? '▲' : dir === 'down' ? '▼' : '■');
  const toneColor = (tone) => (tone === 'good' ? cfg.upColor : tone === 'bad' ? cfg.downColor : '#898781');

  // ---------------------------------------------------------------- render
  let drawnSize = { w: 0, h: 0 };
  function render () {
    try { renderInner(); const c = $('chart'); drawnSize = c.querySelector('svg') ? { w: c.clientWidth, h: c.clientHeight } : { w: 0, h: 0 }; } catch (e) {
      console.error(e);
      $('header').hidden = true; $('legend').hidden = true; $('chart').innerHTML = '';
      showEmpty('<b>Could not draw the chart.</b><br>' + escapeHtml(e.message || String(e)));
    }
  }
  function renderInner () {
    hideTooltip();
    applyBackground();
    const chartEl = $('chart');
    chartEl.innerHTML = '';
    if (!model) return;

    if (model.error) { $('header').hidden = true; $('legend').hidden = true; showEmpty('<b>Something went wrong.</b><br>' + escapeHtml(model.error)); return; }
    if (model.empty) {
      $('header').hidden = true; $('legend').hidden = true;
      if (model.mixedDistinct) { $('empty').hidden = true; renderToolbar(false); renderFilters(); chartEl.innerHTML = `<div class="st-inline-msg"><div><b>${escapeHtml(model.valueName)}</b> doesn't add up over ${escapeHtml(FILTERS.map((x) => x.name).concat(BREAKS.map((x) => x.name)).filter((v, i, a) => a.indexOf(v) === i).join(', '))}.<br>Pick ${BREAKS.length ? 'a Breakdown, or ' : ''}one value in ${FILTERS.length > 1 ? 'each filter' : 'the filter'} above, or switch measure.</div></div>`; return; }
      if (model.noData) showEmpty('<b>No data to plot.</b><br>Check filters or null values.');
      else {
        const need = [model.needDate && '<b>Date</b> (a date or period field)', model.needValue && '<b>Value</b> (a measure)'].filter(Boolean).join(' and ');
        showEmpty(`${ICONS.chart.replace('<svg', '<svg width="28" height="28" style="color:#2a78d6"')}<div>Drag ${need} onto the Marks card<br>to draw the smooth trend.</div>`);
      }
      return;
    }
    $('empty').hidden = true;

    const tiny = window.innerHeight < 130;
    renderHeader(tiny); // the header always uses all the data (MTD / YTD need it)
    renderToolbar(tiny);
    renderFilters();
    renderLegend(tiny);
    // the chart: the last N periods
    const full = model;
    model = rangeModel(full);
    try { drawChart(chartEl); } finally { model = full; }
    const notes = [];
    if (full.distinctHeld) notes.push(`${dispName()} doesn't add up (a unique count or an already aggregated number): shown per ${full.rawGrain} only.`);
    $('note').textContent = notes.join(' ');
  }

  // ---------------------------------------------------------------- 2.0: toolbar (type, stack, grain, range, download)
  const viewKey = () => 'trendexplorer.view.' + (worksheet && worksheet.name) + '.' + location.pathname;
  function saveView () { try { sessionStorage.setItem(viewKey(), JSON.stringify(view)); } catch (e) { /* storage blocked */ } }
  const authoring = () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (e) { return false; } };
  const vType = () => view.type || cfg.chartType || 'line';
  const vStack = () => view.stack || cfg.stackMode || 'normal';
  const vRange = () => { const r = view.range !== undefined ? view.range : cfg.lastN; return r === 'custom' ? 'custom' : +r || 0; };
  const vFromTo = () => (view.range === 'custom' ? [view.from, view.to] : [cfg.rangeFrom, cfg.rangeTo]);
  const isoDate = (t) => new Date(t).toISOString().slice(0, 10);
  const parseIsoDate = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
  const fmtDMY = d3.utcFormat('%-d %b %Y');
  // what you leave the buttons on while editing is saved with the workbook (what viewers see first)
  function saveStartView () {
    if (!authoring()) return;
    const next = { ...cfg };
    if (view.type) next.chartType = view.type;
    if (view.measure) next.measure = view.measure;
    if (view.breakdown !== undefined) next.breakdown = view.breakdown;
    if (view.stack) next.stackMode = view.stack;
    if (view.grain) next.dateLevel = view.grain;
    if (view.range !== undefined) { next.lastN = view.range; if (view.range === 'custom') { next.rangeFrom = view.from; next.rangeTo = view.to; } }
    try { cfg = next; tableau.extensions.settings.set('config', JSON.stringify(next)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (e) { /* n/a */ }
  }
  function rangeModel (m) {
    const n = vRange(); let keys;
    if (n === 'custom') {
      // your own dates: the periods that overlap them
      if (m.xType !== 'time') return m;
      const [f, t] = vFromTo().map(parseIsoDate); if (f === null || t === null) return m;
      const lo = +floorDate(new Date(Math.min(f, t)), m.grain === 'period' ? 'day' : m.grain); const hi = Math.max(f, t);
      keys = m.keys.filter((k) => k >= lo && k <= hi); if (!keys.length) keys = m.keys.slice(-1);
    } else { if (!n || m.keys.length <= n) return m; keys = m.keys.slice(-n); }
    const ks = new Set(keys);
    const series = m.series.map((s) => { const pts = s.points.filter((p) => ks.has(p.k)); return { ...s, points: pts, byKey: new Map(pts.map((p, j) => [p.k, j])) }; }).filter((s) => s.points.length);
    return { ...m, keys, series, totals: m.totals.filter((t) => ks.has(t.k)) };
  }
  // the current period (contains today): not complete yet
  function partialKey (m) {
    if (!cfg.markPartial || m.xType !== 'time' || !m.keys.length) return null;
    const k = m.keys[m.keys.length - 1]; const d = new Date(k); const now = new Date(); const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const g = m.grain; let end;
    if (g === 'day') end = k; else if (g === 'week') end = k + 6 * 864e5;
    else if (g === 'month') end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - 864e5;
    else if (g === 'quarter') end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1) - 864e5;
    else if (g === 'year') end = Date.UTC(d.getUTCFullYear() + 1, 0, 1) - 864e5; else return null;
    return today >= k && today <= end ? k : null;
  }
  const TB_ICON = {
    line: '<svg viewBox="0 0 16 16"><path d="M1.5 12 L5.5 7 L8.5 9 L14.5 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>',
    bar: '<svg viewBox="0 0 16 16"><rect x="1.5" y="7" width="3.2" height="7" rx="1" fill="currentColor"/><rect x="6.4" y="3" width="3.2" height="11" rx="1" fill="currentColor"/><rect x="11.3" y="5" width="3.2" height="9" rx="1" fill="currentColor"/></svg>',
    cal: '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2 6.5h12M5.5 1.8v2.6M10.5 1.8v2.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    dl: '<svg viewBox="0 0 16 16"><path d="M8 2.5v7.5M4.8 7.2 8 10.4l3.2-3.2M3 12.5h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  const GRAIN_ORDER = ['day', 'week', 'month', 'quarter', 'year'];
  const GRAIN_LABEL = { day: 'Day', week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' };
  function renderToolbar (tiny) {
    const tb = $('toolbar'); if (tiny) { tb.innerHTML = ''; return; }
    const seg = (ctl, cur, items) => `<span class="st-seg" data-ctl="${ctl}">${items.map(([v, t, title]) => `<button type="button" data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}"${title ? ` title="${title}" aria-label="${title}"` : ''}>${t}</button>`).join('')}</span>`;
    let html = '';
    if (cfg.btnMeasure && MEAS.length > 1) html += seg('measure', MEAS[activeIndex()].name, MEAS.map((mm) => [escapeHtml(mm.name), escapeHtml(measureLabel(mm.field))]));
    if (cfg.btnBreakdown && BREAKS.length) { const cur = view.breakdown !== undefined ? view.breakdown : cfg.breakdown; html += `<label class="st-bd"><span>Breakdown by</span><select class="st-sel" data-ctl="breakdown"><option value="">None (one line)</option>${BREAKS.map((x) => `<option value="${escapeHtml(x.name)}" ${x.name === cur ? 'selected' : ''}>${escapeHtml(x.name)}</option>`).join('')}</select></label>`; }
    if (model.empty) { tb.innerHTML = html; return; } // e.g. a distinct count over several filter values: only the measure buttons
    if (cfg.btnType) html += seg('type', vType(), [['line', TB_ICON.line, 'Line'], ['bar', TB_ICON.bar, 'Bars']]);
    if (cfg.btnStack && !model.single && visibleSeries().length > 1) html += seg('stack', vStack(), [['normal', 'Normal'], ['stacked', 'Stacked'], ['pct', '100%']]);
    if (cfg.btnGrain && model.xType === 'time' && !model.yearCompare && !model.fromLabels) {
      const from = Math.max(0, GRAIN_ORDER.indexOf(model.rawGrain));
      // Year: when the data covers 2 or more years (one year would be a single point)
      const yrs = new Set((model.rawTotals ? model.rawTotals.map((o) => o.k) : model.keys).map((k) => new Date(k).getUTCFullYear())).size;
      const gs = GRAIN_ORDER.filter((g, i) => i >= from && (g !== 'year' || yrs >= 2 || model.grain === 'year') && !(model.distinct && i > from));
      if (gs.length > 1) html += seg('grain', model.grain, gs.map((g) => [g, GRAIN_LABEL[g]]));
    }
    if (cfg.btnRange && model.keys.length > 1) {
      const N = +cfg.lastN || 12; const ns = [...new Set([6, 12, N])].filter((k) => k > 0 && k < model.keys.length).sort((a, b) => a - b);
      const r = vRange(); const cur = r === 'custom' ? 'custom' : r > 0 && r < model.keys.length ? r : 0;
      const items = ns.map((k) => [k, `Last ${k}`]).concat([[0, 'All']]);
      if (model.xType === 'time') { const [f, t] = vFromTo(); items.push(['custom', TB_ICON.cal + (r === 'custom' && f && t ? `<span class="st-cal-txt">${fmtDMY(new Date(parseIsoDate(f)))} – ${fmtDMY(new Date(parseIsoDate(t)))}</span>` : ''), 'Custom dates']); }
      html += seg('range', cur, items);
    }
    if (cfg.btnDownload) html += `<span class="st-dl"><button type="button" class="st-dl-btn" id="dlBtn" title="Download">${TB_ICON.dl}</button><span class="st-dl-menu" id="dlMenu" hidden><button type="button" data-dl="csv">Download CSV <small>opens in Excel</small></button><button type="button" data-dl="copy">Copy the data <small>paste into Excel</small></button></span></span>`;
    tb.innerHTML = html;
  }
  function onToolbar (e) {
    if (e.target.closest('#dlBtn')) { const mn = $('dlMenu'); mn.hidden = !mn.hidden; hideTooltip(); return; }
    const d = e.target.closest('[data-dl]'); if (d) { $('dlMenu').hidden = true; download(d.dataset.dl); return; }
    const b = e.target.closest('[data-v]'); const g = e.target.closest('[data-ctl]'); if (!b || !g) return;
    const ctl = g.dataset.ctl; const v = b.dataset.v;
    if (ctl === 'range' && v === 'custom') { openCalendar(b); return; }
    view[ctl] = ctl === 'range' ? +v : v; saveView(); saveStartView();
    hasAnimated = true;
    if (ctl === 'grain' || ctl === 'measure') rebuild();
    render();
  }
  // ---------------------------------------------------------------- custom dates: quick ranges, or From – To
  function closeCalendar () { const p = $('calPop'); if (p) p.remove(); }
  function openCalendar (btn) {
    if ($('calPop')) { closeCalendar(); return; }
    hideTooltip();
    const lo = model.keys[0]; const last = model.keys[model.keys.length - 1];
    const hiD = model.rawTotals ? model.rawTotals[model.rawTotals.length - 1].k : (model.grain === 'month' ? Date.UTC(new Date(last).getUTCFullYear(), new Date(last).getUTCMonth() + 1, 0) : last);
    const H = new Date(hiD); const y = H.getUTCFullYear(); const mo = H.getUTCMonth();
    const quick = [
      ['This month', Date.UTC(y, mo, 1), hiD], ['Last month', Date.UTC(y, mo - 1, 1), Date.UTC(y, mo, 0)],
      ['Last 3 months', Date.UTC(y, mo - 2, 1), hiD], ['Last 6 months', Date.UTC(y, mo - 5, 1), hiD],
      ['This year (YTD)', Date.UTC(y, 0, 1), hiD], ['Last year', Date.UTC(y - 1, 0, 1), Date.UTC(y - 1, 11, 31)]
    ];
    const [f, t] = vFromTo();
    const pop = document.createElement('div'); pop.id = 'calPop'; pop.className = 'st-cal';
    pop.innerHTML = `<div class="st-cal-list">${quick.map(([n, a, b], i) => `<button type="button" data-q="${i}">${n}</button>`).join('')}</div>
      <div class="st-cal-sec"><span>From</span><input type="date" id="calFrom" value="${f || isoDate(lo)}" min="${isoDate(lo)}" max="${isoDate(hiD)}"><span>To</span><input type="date" id="calTo" value="${t || isoDate(hiD)}" min="${isoDate(lo)}" max="${isoDate(hiD)}"></div>
      <div class="st-cal-foot"><button type="button" id="calClear">Show all</button><button type="button" id="calGo" class="go">Show</button></div>
      <div class="st-cal-note">Data from ${fmtDMY(new Date(lo))} to ${fmtDMY(H)}</div>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect(); const w = pop.offsetWidth;
    pop.style.top = (r.bottom + 6) + 'px'; pop.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, r.right - w)) + 'px';
    const apply = (a, b) => { view.range = 'custom'; view.from = isoDate(Math.min(a, b)); view.to = isoDate(Math.max(a, b)); saveView(); saveStartView(); closeCalendar(); hasAnimated = true; render(); };
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const q = e.target.closest('[data-q]'); if (q) { const [, a, b] = quick[+q.dataset.q]; apply(a, b); return; }
      if (e.target.id === 'calGo') { const a = parseIsoDate($('calFrom').value); const b = parseIsoDate($('calTo').value); if (a !== null && b !== null) apply(a, b); return; }
      if (e.target.id === 'calClear') { view.range = 0; delete view.from; delete view.to; saveView(); saveStartView(); closeCalendar(); hasAnimated = true; render(); }
    });
  }

  // ---------------------------------------------------------------- download: the chart's data as CSV, or copied for Excel
  async function download (kind) {
    const m = rangeModel(model); const ss = visibleSeries().filter((s) => m.series.some((x) => x.name === s.name));
    const rows = [['Period'].concat(m.single ? [dispName()] : ss.map((s) => s.name))];
    const pk = partialKey(m);
    m.keys.forEach((k) => {
      const any = m.series.find((s) => s.byKey.has(k)); const label = any ? any.points[any.byKey.get(k)].xLabel : String(k);
      rows.push([label + (k === pk ? ' (so far)' : '')].concat((m.single ? m.series : ss).map((s) => { const x = m.series.find((q) => q.name === s.name); const j = x && x.byKey.get(k); return j === undefined || !x ? '' : +x.points[j].y.toFixed(6); })));
    });
    if (kind === 'copy') {
      const tsv = rows.map((r) => r.join('\t')).join('\n'); let ok = false;
      try { await navigator.clipboard.writeText(tsv); ok = true; } catch (e) { /* not allowed here */ }
      if (!ok) { const ta = document.createElement('textarea'); ta.value = tsv; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch (e) { ok = false; } ta.remove(); }
      flash(ok ? 'Copied: paste into Excel' : 'Could not copy here'); return;
    }
    const q = (v) => (typeof v === 'number' ? String(v) : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
    const csv = '\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n');
    const name = (cfg.title ? fillParams(cfg.title) : `${dispName()} Trend`).replace(/[^\w\- ]+/g, '').trim() + '.csv';
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000); flash('Downloaded ' + name);
    } catch (e) { flash('Download is blocked here: use Copy the data'); }
  }
  function flash (text) {
    let f = $('flash'); if (!f) { f = document.createElement('div'); f.id = 'flash'; f.className = 'st-flash'; document.body.appendChild(f); }
    f.textContent = text; f.classList.add('on'); clearTimeout(f.t); f.t = setTimeout(() => f.classList.remove('on'), 2200);
  }

  // Transparent lets the Tableau worksheet/dashboard color show through
  function applyBackground () {
    const bg = cfg.background === 'white' ? '#ffffff' : cfg.background === 'custom' ? (cfg.bgColor || '#ffffff') : 'transparent';
    const root = document.documentElement.style;
    root.setProperty('--surface', bg);
    root.setProperty('--halo', bg);
    const tc = (v, k, d) => root.setProperty(v, cfg.textColors ? (cfg[k] || d) : d);
    tc('--title-color', 'titleColor', '#0b0b0b'); tc('--sub-color', 'subColor', '#898781'); tc('--kpi-color', 'kpiColor', '#0b0b0b');
    tc('--x-color', 'xAxisColor', '#898781'); tc('--y-color', 'yAxisColor', '#898781'); tc('--label-color', 'labelColor', '#52514e'); tc('--legend-color', 'legendColor', '#52514e');
    root.setProperty('--halo-bar', bg === 'transparent' ? 'rgba(255,255,255,.9)' : bg);
    root.setProperty('--tip-bg', cfg.tipStyle === 'custom' ? cfg.tipBg : cfg.tipStyle === 'dark' ? '#101114' : '#ffffff');
    for (const [v, k, d] of [['--title-size', 'titleSize', 14], ['--kpi-size', 'kpiSize', 20], ['--label-size', 'labelSize', 10],
      ['--x-size', 'xAxisSize', 10], ['--y-size', 'yAxisSize', 10], ['--legend-size', 'legendSize', 11]]) root.setProperty(v, size(k, d) + 'px');
  }
  const size = (k, d) => +cfg[k] || d;

  // the measure's name: the field's, or the current value of a parameter that switches the measure (e.g. P-Measure)
  function nameParam () {
    const all = pbar ? pbar.all() : [];
    if (cfg.nameParam === '') return null;
    if (cfg.nameParam && cfg.nameParam !== 'auto') return all.find((p) => p.name === cfg.nameParam) || null;
    return all.find((p) => /measure|metric|kpi/i.test(p.name) && p.currentValue && p.currentValue.formattedValue) || null;
  }
  function dispName () { const p = nameParam(); const v = p && p.currentValue ? String(p.currentValue.formattedValue ?? p.currentValue.value ?? '') : ''; return v || model.valueName; }
  function fillParams (txt) { const all = pbar ? pbar.all() : []; return String(txt).replace(/\{([^}]+)\}/g, (m, n) => { const p = all.find((x) => x.name.toLowerCase() === n.trim().toLowerCase()); return p && p.currentValue ? String(p.currentValue.formattedValue ?? p.currentValue.value) : m; }); }
  function renderHeader (tiny) {
    const header = $('header');
    header.hidden = !cfg.showHeader || tiny;
    if (header.hidden) return;
    $('kpiBox').hidden = cfg.showKpi === false; $('kpiDelta').hidden = cfg.showKpiDelta === false;

    const t = model.totals;
    const last = t[t.length - 1];
    const kpi = computeKpi();

    $('kpiLabel').textContent = kpi.label;
    $('kpiValue').textContent = kpi.valueText || fmtNum(kpi.value, null, cfg.shortNumbers);
    $('kpiValue').title = kpi.tooltip || '';

    const pill = $('deltaPill');
    if (kpi.base !== null && kpi.base !== undefined && Number.isFinite(kpi.value)) {
      const c = change(kpi.value, kpi.base);
      const pctTxt = fmtPct(c.pct);
      pill.hidden = false;
      pill.className = 'st-pill ' + c.tone;
      // a % KPI changes in percentage points (pp), a number in %
      pill.textContent = `${arrow(c.dir)} ${c.dir === 'down' ? '−' : c.dir === 'up' ? '+' : ''}${(!model.unit.pct && pctTxt) || fmtDelta(c.delta).replace(/^[+−]/, '')}`;
      pill.title = `Change: ${fmtDelta(c.delta)} (from ${fmtNum(kpi.base, null, true)})`;
      $('deltaCaption').textContent = kpi.baseCaption;
      setIcon(c.dir, c.tone);
    } else {
      pill.hidden = !kpi.baseCaption;
      pill.className = 'st-pill flat'; pill.textContent = kpi.baseCaption ? '—' : '';
      $('deltaCaption').textContent = kpi.baseCaption || '';
      setIcon('flat', 'flat');
    }

    $('title').textContent = cfg.title ? fillParams(cfg.title) : `${dispName()} Trend`;
    let sub = '';
    if (cfg.subtitle === 'asof') sub = `Data as of ${last.xLabel}`;
    else if (cfg.subtitle === 'range') {
      const parts = [`${t[0].xLabel} – ${last.xLabel}`, `${t.length} ${periodWord(t.length)}`];
      if (model.yearCompare) { parts[1] = 'same dates'; parts.unshift([...model.series].map((s0) => s0.name).sort().join(' vs ')); } else if (!model.single) parts.push(`by ${model.seriesName || 'series'} (${model.series.length})`);
      if (vRange() === 'custom' && model.xType === 'time') { const [f0, t0] = vFromTo().map(parseIsoDate); if (f0 !== null && t0 !== null) parts.push(`showing ${fmtDMY(new Date(Math.min(f0, t0)))} – ${fmtDMY(new Date(Math.max(f0, t0)))}`); }
      sub = parts.join(' · ');
    }
    $('subtitle').textContent = sub;
    $('subtitle').hidden = !sub;
  }

  function periodWord (n) {
    const w = { day: 'day', week: 'week', month: 'month', quarter: 'quarter', year: 'year' }[model.grain] || 'period';
    return n === 1 ? w : w + 's';
  }

  // ---------------------------------------------------------------- KPI engine (header number)
  // Returns { value, valueText, label, base, baseCaption, tooltip }
  function computeKpi () {
    const kName = cfg.kpiSeries || (model.yearCompare ? model.latestYear : '');
    const ks = !model.single && kName ? model.series.find((s0) => s0.name === kName) : null;
    let t = ks ? ks.points.map((p) => ({ k: p.k, y: p.y, xLabel: p.xLabel })) : model.totals;
    // year-over-year setup: "last year" is the previous year's line on the same dates
    const py = model.yearCompare && ks ? prevYearSeries(ks) : null;
    const pyPts = py ? py.points.map((p) => ({ k: p.k, y: p.y, xLabel: p.xLabel })) : null;
    const yrText = (d) => (model.yearCompare && ks ? ks.name : String(d.getUTCFullYear()));
    const n = t.length;
    const last = t[n - 1];
    const time = model.xType === 'time';
    let mode = cfg.kpiValue;
    if (mode === 'auto') mode = model.kpiShelf ? 'shelf' : 'latest';
    if (model.distinct && ['mtd', 'qtd', 'ytd', 'total'].includes(mode)) mode = 'latest'; // a number that doesn't add up: the latest day, not a sum
    if (mode === 'shelf' && !model.kpiShelf) mode = 'latest';
    if (['mtd', 'qtd', 'ytd'].includes(mode) && !time) mode = 'latest';
    if (mode === 'previous' && n < 2) mode = 'latest';
    const cmp = cfg.kpiCompare;
    const out = { value: null, valueText: '', label: '', base: null, baseCaption: '', tooltip: '' };

    // 1) Your own calculation on the KPI shelf
    if (mode === 'shelf') {
      const k = model.kpiShelf;
      out.value = k.value;
      out.valueText = cfg.shortNumbers ? '' : k.valueLabel;
      const kn = k.name === model.valueName ? dispName() : k.name;
      out.label = ks ? `${ks.name} · ${kn}` : kn;
      out.tooltip = `${ks ? ks.name + ', ' : ''}${k.name} at ${last.xLabel}`;
      if (k.compare !== null) { out.base = k.compare; out.baseCaption = `vs ${k.compareName}`; }
      return out;
    }

    // 2b) the latest period is not complete yet (e.g. December so far): compare the same days of the period before
    const pk = partialKey(model);
    if (mode === 'latest' && !ks && pk !== null && last.k === pk && model.rawTotals && cmp === 'previous' && ['week', 'month', 'quarter', 'year'].includes(model.grain)) {
      const raw = model.rawTotals; const end = raw[raw.length - 1].k; const start = last.k;
      const back = { week: (d) => new Date(+d - 7 * 864e5), month: (d) => utcAddMonths(d, -1), quarter: (d) => utcAddMonths(d, -3), year: (d) => utcAddMonths(d, -12) }[model.grain];
      const pStart = back(new Date(start)); const pEnd = back(new Date(end));
      out.value = aggregate(inRange(raw, start, end));
      out.label = `${last.xLabel} · so far`;
      out.tooltip = `${aggWord()} from ${d3.utcFormat('%-d %b %Y')(new Date(start))} to ${d3.utcFormat('%-d %b %Y')(new Date(end))}`;
      const prev = inRange(raw, pStart, pEnd);
      if (prev.length) { out.base = aggregate(prev); out.baseCaption = `vs ${d3.utcFormat('%-d')(pStart)}–${d3.utcFormat('%-d %b')(pEnd)} (same days)`; }
      return out;
    }

    // 2) One period: latest (max date) or the one before it
    if (mode === 'latest' || mode === 'previous') {
      const i = mode === 'latest' ? n - 1 : n - 2;
      const p = t[i];
      out.value = p.y;
      out.label = mode === 'latest' ? p.xLabel + (p.k === pk ? ' · so far' : '') : `${p.xLabel} · previous`;
      out.tooltip = model.single ? p.xLabel : ks ? `${ks.name}, ${p.xLabel}` : `Total of all lines, ${p.xLabel}`;
      if (ks) out.label = `${ks.name} · ${out.label}`;
      const src = model.single ? model.series[0] : ks;
      if (src && !cfg.shortNumbers) {
        const sp = src.points.find((q) => q.k === p.k);
        out.valueText = sp && sp.yLabel ? sp.yLabel : '';
      }
      let b = null;
      if (cmp === 'previous' && i > 0) b = t[i - 1];
      else if (cmp === 'yoy' && pyPts) { b = pyPts.find((q) => q.k === p.k) || null; if (b) b = { ...b, xLabel: `${b.xLabel} ${py.name}` }; } else if (cmp === 'yoy' && time && !model.yearCompare) b = nearestPoint(+utcAddMonths(new Date(p.k), -12), t);
      else if (cmp === 'first' && i > 0) b = t[0];
      else if (cmp === 'peak') {
        b = t.slice(0, i + 1).reduce((a, q) => (q.y > a.y ? q : a), t[0]);
        if (b === p) { out.baseCaption = 'at peak'; b = null; }
      }
      if (b) { out.base = b.y; out.baseCaption = cmp === 'yoy' ? `vs ${b.xLabel} (last year)` : cmp === 'peak' ? `vs peak (${b.xLabel})` : `vs ${b.xLabel}`; } else if (cmp === 'yoy' && time && !out.baseCaption) out.baseCaption = 'no data last year';
      return out;
    }

    // 3) Period to date: MTD / QTD / YTD, ending at the max date
    if (['mtd', 'qtd', 'ytd'].includes(mode)) {
      if (!ks && model.rawTotals) t = model.rawTotals; // rolled up to months: the same days need the daily data
      const lastT = t[t.length - 1];
      const unit = { mtd: 'month', qtd: 'quarter', ytd: 'year' }[mode];
      const end = new Date(lastT.k);
      const start = periodStart(end, unit);
      out.value = aggregate(inRange(t, start, end));
      const y = yrText(end);
      out.label = mode === 'ytd' ? `YTD ${y}` : mode === 'qtd' ? `QTD Q${Math.floor(end.getUTCMonth() / 3) + 1} ${y}` : `MTD ${d3.utcFormat('%b')(end)} ${y}`;
      out.tooltip = `${aggWord()} from ${d3.utcFormat(model.yearCompare ? '%d %b' : '%d %b %Y')(start)} to ${lastT.xLabel}${model.yearCompare && ks ? ' ' + ks.name : ''}`;
      let shift = 0;
      if (cmp === 'previous') shift = unit === 'month' ? -1 : unit === 'quarter' ? -3 : -12;
      else if (cmp === 'yoy') shift = -12;
      if (cmp === 'yoy' && model.yearCompare) {
        const prev = pyPts ? inRange(pyPts, start, end) : [];
        if (prev.length) { out.base = aggregate(prev); out.baseCaption = `vs same period ${py.name}`; } else out.baseCaption = 'no data last year';
        shift = 0;
      }
      if (shift && model.yearCompare && unit === 'year') { out.baseCaption = ''; shift = 0; }
      if (shift) {
        const prev = inRange(t, utcAddMonths(start, shift), utcAddMonths(end, shift));
        if (prev.length) {
          out.base = aggregate(prev);
          out.baseCaption = shift === -12 ? 'vs same period last year' : `vs previous ${unit} (same days)`;
        } else out.baseCaption = shift === -12 ? 'no data last year' : `no data previous ${unit}`;
      }
      return out;
    }

    // 4) Whole visible range: total or average per period
    const isTotal = mode === 'total';
    const calc = (pts) => (isTotal ? d3.sum(pts, (p) => p.y) : d3.mean(pts, (p) => p.y));
    out.value = calc(t);
    out.label = isTotal ? `Total · ${n} ${periodWord(n)}` : `Average per ${periodWord(1)}`;
    out.tooltip = `${t[0].xLabel} – ${last.xLabel}`;
    if (cmp === 'yoy' && pyPts) {
      const prev = inRange(pyPts, new Date(t[0].k), new Date(last.k));
      if (prev.length) { out.base = calc(prev); out.baseCaption = `vs same range ${py.name}`; }
    } else if (cmp === 'yoy' && time && !model.yearCompare) {
      const prev = inRange(t, utcAddMonths(new Date(t[0].k), -12), utcAddMonths(new Date(last.k), -12));
      if (prev.length) { out.base = calc(prev); out.baseCaption = 'vs same range last year'; }
    }
    return out;
  }

  function aggMode () { return cfg.kpiAgg === 'auto' ? (model.unit.pct ? 'avg' : 'sum') : cfg.kpiAgg; }
  function aggWord () { return aggMode() === 'avg' ? 'Average' : 'Sum'; }
  function aggregate (pts) {
    if (!pts.length) return null;
    const sum = d3.sum(pts, (p) => p.y);
    return aggMode() === 'avg' ? sum / pts.length : sum;
  }
  function inRange (pts, a, b) { const lo = +a; const hi = +b; return pts.filter((p) => p.k >= lo && p.k <= hi); }
  function prevYearSeries (s) {
    const y = +String(s.name).replace(/\D/g, '');
    return model.series.find((o) => o !== s && +String(o.name).replace(/\D/g, '') === y - 1) || null;
  }
  function nearestPoint (target, pts) {
    const tol = Math.max(model.grainMs / 2, 864e5);
    let best = null; let bd = Infinity;
    for (const p of (pts || model.totals)) { const d = Math.abs(p.k - target); if (d < bd) { bd = d; best = p; } }
    return bd <= tol ? best : null;
  }
  function utcAddMonths (d, months) {
    const y = d.getUTCFullYear(); const m = d.getUTCMonth() + months;
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
  }
  function periodStart (d, unit) {
    const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    if (unit === 'month') return new Date(Date.UTC(y, m, 1));
    if (unit === 'quarter') return new Date(Date.UTC(y, m - (m % 3), 1));
    return new Date(Date.UTC(y, 0, 1));
  }

  function setIcon (dir, tone) {
    const el = $('icon');
    if (cfg.icon === 'none') { el.innerHTML = ''; return; }
    el.innerHTML = cfg.icon === 'auto' ? ICONS[dir] : (ICONS[cfg.icon] || ICONS.chart);
    el.style.setProperty('--icon-color', cfg.icon === 'auto' ? toneColor(tone) : cfg.lineColor);
  }

  // ---------------------------------------------------------------- filters on the chart (dimensions on Detail, picked in Format)
  const FILTER_ICON = '<svg viewBox="0 0 16 16"><path d="M2.5 3.5h11L9.3 8.6v3.6l-2.6 1.3V8.6z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  function renderFilters () {
    const fl = $('filters'); if (!fl) return;
    fl.hidden = !FILTERS.length; if (!FILTERS.length) { fl.innerHTML = ''; return; }
    const ex = excludedVals();
    fl.innerHTML = FILTERS.map((d, j) => {
      const off = (ex[d.name] || []).filter((v) => d.values.includes(v));
      const txt = !off.length ? 'All' : d.values.length - off.length === 1 ? d.values.find((v) => !off.includes(v)) : `${d.values.length - off.length} of ${d.values.length}`;
      return `<span class="st-f"><span class="st-fl">${escapeHtml(d.name)}</span><button type="button" class="st-fbtn${off.length ? ' some' : ''}" data-f="${j}">${FILTER_ICON}<span>${escapeHtml(txt)}</span></button></span>`;
    }).join('') + (Object.values(ex).some((a) => a && a.length) ? '<button type="button" class="st-fclear" data-fclear="1">Clear filters</button>' : '');
  }
  function closeFilterPop () { const p = $('fPop'); if (p) p.remove(); }
  function setExcluded (exNew) {
    const clean = {}; Object.keys(exNew).forEach((k) => { if (exNew[k] && exNew[k].length) clean[k] = exNew[k]; });
    if (authoring()) { cfg = { ...cfg, filters: clean }; delete view.filters; try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (e) { /* n/a */ } } else view.filters = clean;
    saveView(); hasAnimated = true; rebuild(); render();
  }
  function onFilterClick (e) {
    if (e.target.closest('[data-fclear]')) { setExcluded({}); return; }
    const b = e.target.closest('[data-f]'); if (!b) return;
    if ($('fPop') && $('fPop').dataset.f === b.dataset.f) { closeFilterPop(); return; }
    openFilterPop(b, +b.dataset.f);
  }
  function openFilterPop (btn, j) {
    closeFilterPop(); hideTooltip();
    const d = FILTERS[j]; const all = d.values; const off = new Set(excludedVals()[d.name] || []);
    const pop = document.createElement('div'); pop.id = 'fPop'; pop.className = 'st-pop'; pop.dataset.f = String(j);
    pop.innerHTML = `<div class="st-pop-h"><b>${escapeHtml(d.name)}</b><span><button type="button" data-pa="all">Show all</button> · <button type="button" data-pa="none">Unselect all</button></span></div>
      ${all.length > 8 ? '<input class="st-pop-q" type="search" placeholder="Search…">' : ''}
      <div class="st-pop-list">${all.map((v) => `<label class="st-pop-i"><input type="checkbox" data-pv="${escapeHtml(v)}" ${off.has(v) ? '' : 'checked'}><span>${escapeHtml(v)}</span><button type="button" class="only" data-only="${escapeHtml(v)}">only</button></label>`).join('')}</div>
      <div class="st-pop-f">${authoring() ? 'Saved with the workbook.' : 'For you only, until you reload.'}</div>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect(); const w = pop.offsetWidth;
    pop.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left)) + 'px';
    const below = innerHeight - r.bottom - 10; pop.style.top = (below > 160 ? r.bottom + 6 : Math.max(6, r.top - pop.offsetHeight - 6)) + 'px';
    pop.querySelector('.st-pop-list').style.maxHeight = Math.max(110, Math.min(300, (below > 160 ? below : r.top) - 90)) + 'px';
    const full = d.allValues || all; const apply = (offSet) => { if (all.every((v) => offSet.has(v))) return; const exn = { ...excludedVals() }; exn[d.name] = [...offSet]; setExcluded(exn); const nb = document.querySelector(`.st-fbtn[data-f="${j}"]`); if (nb) openFilterPop(nb, j); };
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const pa = e.target.closest('[data-pa]'); if (pa) { apply(pa.dataset.pa === 'all' ? new Set() : new Set(full.filter((v) => v !== all[0]))); return; }
      const on = e.target.closest('[data-only]'); if (on) { e.preventDefault(); apply(new Set(full.filter((v) => v !== on.dataset.only))); }
    });
    pop.addEventListener('change', (e) => { const cb = e.target.closest('[data-pv]'); if (!cb) return; const st = new Set(excludedVals()[d.name] || []); if (cb.checked) st.delete(cb.dataset.pv); else st.add(cb.dataset.pv); apply(st); });
    const q = pop.querySelector('.st-pop-q');
    if (q) { q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); pop.querySelectorAll('.st-pop-i').forEach((l) => { l.hidden = !!t && !l.textContent.toLowerCase().includes(t); }); }); setTimeout(() => q.focus(), 0); }
  }

  function renderLegend (tiny) {
    const lg = $('legend');
    if (model.single || tiny) { lg.hidden = true; return; }
    lg.hidden = false;
    lg.innerHTML = model.series.filter((s) => !sstyle(s).hidden).map((s) => {
      const st = sstyle(s); const d = dashFor(st.style, 2);
      return `<span class="lg-item${hiddenNow.has(s.name) ? ' off' : ''}" data-name="${escapeHtml(s.name)}" title="Click to show / hide">` +
        `<svg width="18" height="8"><line x1="1" x2="17" y1="4" y2="4" stroke="${s.color}" stroke-width="2.5" stroke-linecap="round"${d ? ` stroke-dasharray="${d}"` : ''}/></svg>${escapeHtml(s.name)}</span>`;
    }).join('') + (model.series.filter((s) => !sstyle(s).hidden).length >= 3 ? '<span class="sk-lgall"><button type="button" data-lgall="show">Show all</button> · <button type="button" data-lgall="none">Unselect all</button></span>' : '');
    lg.onclick = (e) => {
      const all = e.target.closest('[data-lgall]');
      if (all) { const names = model.series.filter((s) => !sstyle(s).hidden).map((s) => s.name); hiddenNow.clear(); if (all.dataset.lgall === 'none') names.forEach((n) => hiddenNow.add(n)); hasAnimated = true; render(); return; }
      const it = e.target.closest('[data-name]');
      if (!it) return;
      const n = it.dataset.name;
      if (hiddenNow.has(n)) hiddenNow.delete(n); else hiddenNow.add(n);
      hasAnimated = true; render();
    };
  }

  function sstyle (s) { return { style: 'solid', width: 0, area: false, hidden: false, ...((cfg.seriesStyles || {})[s.name] || {}) }; }
  function visibleSeries () { return model.single ? model.series : model.series.filter((s) => !sstyle(s).hidden && !hiddenNow.has(s.name)); }
  function dashFor (style, w) { return style === 'dashed' ? `${w * 3} ${w * 2.2}` : style === 'dotted' ? `0.1 ${w * 2.4}` : null; }

  function curveFactory () {
    switch (cfg.curve) {
      case 'natural': return d3.curveCatmullRom.alpha(0.5);
      case 'linear': return d3.curveLinear;
      case 'step': return d3.curveStep;
      default: return d3.curveMonotoneX;
    }
  }

  function drawChart (chartEl) {
    const W = chartEl.clientWidth;
    const H = chartEl.clientHeight;
    if (W < 60 || H < 50) return;

    const { keys, xType, single } = model;
    const series = visibleSeries().filter((s) => s.points.length);
    if (!series.length) return;
    // 2.0: line or bars; with several groups: side by side / on top of each other (stacked) / shares (100%)
    const type = vType(); const stack = series.length > 1 ? vStack() : 'normal';
    const stacked = stack !== 'normal'; const pct = stack === 'pct';
    const pk = partialKey(model);
    const layers = new Map(); // series name → Map(k → { y0, y1 }) for a stack
    if (stacked) {
      const base = new Map(); const tot = new Map();
      if (pct) keys.forEach((k) => tot.set(k, series.reduce((a, s) => { const j = s.byKey.get(k); return a + (j === undefined ? 0 : Math.max(0, s.points[j].y)); }, 0)));
      series.forEach((s) => {
        const mm = new Map();
        keys.forEach((k) => { const j = s.byKey.get(k); let v = j === undefined ? 0 : Math.max(0, s.points[j].y); if (pct) v = tot.get(k) ? v / tot.get(k) : 0; const b = base.get(k) || 0; mm.set(k, { y0: b, y1: b + v }); base.set(k, b + v); });
        layers.set(s.name, mm);
      });
    }
    const topOf = (s, p) => (stacked ? layers.get(s.name).get(p.k).y1 : p.y);
    const refs = pct ? [] : computeRefLines();
    const allY = stacked ? [].concat(...series.map((s) => keys.map((k) => layers.get(s.name).get(k).y1)), 0) : [].concat(...series.map((s) => s.points.map((p) => p.y)), ...refs.map((r) => (r.points ? r.points.map((p) => p.y) : [r.value])));
    let [y0, y1] = d3.extent(allY);
    // Start the value axis at zero only when that doesn't squash the line (e.g. not for -3.8M … -3.6M); bars and stacks always start at zero
    let includeZero = cfg.yAxis === 'zero' || type === 'bar' || stacked;
    if (!includeZero && (!cfg.yAxis || cfg.yAxis === 'auto')) { const dist = y0 > 0 ? y0 : y1 < 0 ? -y1 : 0; includeZero = y1 < 0 ? false : dist <= 1.5 * (y1 - y0); } // all-negative data: always fit
    if (pct) { y0 = 0; y1 = 1; }
    if (includeZero) { y0 = Math.min(0, y0); y1 = Math.max(0, y1); }
    if (y0 === y1) { y0 -= Math.abs(y0 || 1) * 0.1; y1 += Math.abs(y1 || 1) * 0.1; }
    const pad = (y1 - y0) * 0.06;
    if (!(includeZero && y0 === 0)) y0 -= pad;
    if (!(includeZero && y1 === 0) && !pct) y1 += pad; // zero stays the top edge for all-negative data
    const yFmt = (v) => (pct ? d3.format('.0%')(v) : fmtNum(v, null, true));

    const yTicksN = Math.max(2, Math.floor(H / 48));
    const yTmp = d3.scaleLinear().domain([y0, y1]).nice(yTicksN);
    const tickLabels = yTmp.ticks(yTicksN).map(yFmt);
    const ys = size('yAxisSize', 10); const xs = size('xAxisSize', 10); const ls = size('labelSize', 10);
    const maxTickW = d3.max(tickLabels, (s) => s.length) * 0.62 * ys;

    const endLabels = !single && series.length <= 4 && type === 'line' && !stacked;
    const endW = endLabels ? Math.min(11 * ls, d3.max(series, (s) => s.name.length) * 0.58 * ls + 12) : 0;
    const m = { top: Math.max(16, ls + 6), right: Math.max(14, endW), bottom: xs + 14, left: Math.ceil(maxTickW) + 10 };
    const iw = Math.max(10, W - m.left - m.right);
    const ih = Math.max(10, H - m.top - m.bottom);

    const y = yTmp.range([ih, 0]);
    let x;
    if (xType === 'time') x = d3.scaleUtc().domain(d3.extent(keys, (k) => new Date(k))).range([0, iw]);
    else if (xType === 'number') x = d3.scaleLinear().domain(d3.extent(keys)).range([0, iw]);
    else x = d3.scalePoint().domain(keys).range([0, iw]).padding(keys.length > 1 ? 0.1 : 0.5);
    if (keys.length === 1 && xType !== 'ordinal') x.range([iw / 2, iw / 2]);
    // bars need half a slot at each end
    const slot = iw / Math.max(1, keys.length);
    if (type === 'bar' && keys.length > 1) { if (xType === 'ordinal') x.padding(0.5); else x.range([slot / 2, iw - slot / 2]); }
    const px = (p) => (xType === 'ordinal' ? x(p.k) : x(xType === 'time' ? new Date(p.k) : p.k));
    const keyX = (k) => (xType === 'ordinal' ? x(k) : x(xType === 'time' ? new Date(k) : k));

    const svg = d3.select(chartEl).append('svg').attr('width', W).attr('height', H)
      .attr('role', 'img').attr('aria-label', `${model.valueName} trend line chart`);
    try { svg.attr('class', tableau.ClassNameKey.Worksheet); } catch (e) { /* older API */ }
    const defs = svg.append('defs');
    const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`);

    // Grid + axes
    g.append('g').attr('class', 'st-yaxis')
      .call(d3.axisLeft(y).ticks(yTicksN).tickSize(cfg.showGrid ? -iw : 0).tickPadding(cfg.showGrid ? 8 : 6).tickFormat(yFmt))
      .call((a) => a.select('.domain').remove());

    const xAxis = d3.axisBottom(x).tickSizeOuter(0).tickSize(4).tickPadding(6);
    if (xType === 'time') {
      applyTimeTicks(xAxis, keys, iw);
      if (model.yearCompare) xAxis.tickFormat((d) => fmtNoYear(d, model.grain === 'day' && d.getUTCDate() === 1 ? 'month' : model.grain));
    } else if (xType === 'number') xAxis.ticks(Math.max(2, Math.floor(iw / 70))).tickFormat(d3.format('~g'));
    else {
      const maxLen = d3.max(keys, (k) => String(k).length) || 1;
      const fit = Math.max(1, Math.floor(iw / (maxLen * 0.62 * xs + 14)));
      const step = Math.ceil(keys.length / fit);
      xAxis.tickValues(keys.filter((_, i) => i % step === 0));
    }
    g.append('g').attr('class', 'st-xaxis').attr('transform', `translate(0,${ih})`).call(xAxis)
      .call((a) => a.selectAll('.tick line').attr('stroke', 'var(--axis)'));

    const refRects = drawRefLines(g, refs, { iw, ih, y, keyX, m });

    const curve = curveFactory();
    const lineGen = d3.line().curve(curve).x(px).y((p) => y(p.y));
    const [d0, d1] = y.domain();
    const baseY = includeZero ? y(Math.min(d1, Math.max(d0, 0))) : ih; // area sits on zero, or fills down to the bottom edge
    const areaGen = d3.area().curve(curve).x(px).y0(baseY).y1((p) => y(p.y));
    const lw = +cfg.lineWidth || 2.5;
    const plot = g.append('g').attr('class', 'st-plot');
    const animate = cfg.animate && !hasAnimated && !document.hidden; // no draw-in in a background tab
    let endRects = [];

    const gradient = (id, color) => {
      const lg = defs.append('linearGradient').attr('id', id).attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
      lg.append('stop').attr('offset', '0%').attr('stop-color', color).attr('stop-opacity', 0.22);
      lg.append('stop').attr('offset', '100%').attr('stop-color', color).attr('stop-opacity', 0.01);
      return `url(#${id})`;
    };

    const solid = (pts) => (pk !== null && pts.length > 1 && pts[pts.length - 1].k === pk ? pts.slice(0, -1) : pts);
    const dottedEnd = (pts, color, w) => { // the current period, not complete yet: a light dotted piece
      if (pk === null || pts.length < 2 || pts[pts.length - 1].k !== pk) return;
      const a = pts[pts.length - 2]; const b = pts[pts.length - 1];
      plot.append('path').attr('class', 'st-line').attr('d', `M${px(a)},${y(a.y)} L${px(b)},${y(b.y)}`).attr('stroke', color).attr('stroke-opacity', 0.45).attr('stroke-width', Math.max(1.5, w - 0.5)).attr('stroke-dasharray', '2 4');
    };
    const tint = (hex, a) => { const c = String(d3.color(hex) ? d3.color(hex).formatHex() : hex).replace('#', ''); if (c.length < 6) return hex; const ch = (k) => Math.round(parseInt(c.slice(k, k + 2), 16) + (255 - parseInt(c.slice(k, k + 2), 16)) * a); return `rgb(${ch(0)},${ch(2)},${ch(4)})`; };
    const colorOf = (s) => (single ? cfg.lineColor : s.color);
    if (type === 'bar') {
      // ------------------------------------------------ bars: one per period; groups side by side, or stacked
      const bwAll = Math.max(1, slot * Math.min(0.92, Math.max(0.2, (+cfg.barWidth || 70) / 100)));
      const n = stacked ? 1 : series.length; const bw = Math.max(1, bwAll / n);
      const zeroY = y(Math.max(y.domain()[0], Math.min(y.domain()[1], 0)));
      series.forEach((s, si) => {
        const layer = plot.append('g');
        s.points.forEach((p, j) => {
          const cx = px(p); const x0 = stacked ? cx - bwAll / 2 : cx - bwAll / 2 + si * bw;
          let top; let bot;
          if (stacked) { const L = layers.get(s.name).get(p.k); top = y(L.y1); bot = y(L.y0); } else { top = y(Math.max(0, p.y)); bot = y(Math.min(0, p.y)); if (p.y >= 0) bot = zeroY; else top = zeroY; }
          const h = Math.max(0.5, bot - top);
          let fill = colorOf(s);
          if (single && cfg.colorByGrowth && j > 0) fill = toneColor(change(p.y, s.points[j - 1].y).tone);
          if (p.k === pk) fill = tint(fill, 0.5);
          const isTop = !stacked || si === series.length - 1 || !series.slice(si + 1).some((o) => { const L = layers.get(o.name).get(p.k); return L.y1 > L.y0; });
          const d = BarStyle.path(x0 + (stacked || n === 1 ? 0 : 0.5), top, bw - (stacked || n === 1 ? 0 : 1), h, isTop ? cfg : { ...cfg, roundWhere: 'none' }, { negative: !stacked && p.y < 0 });
          layer.append('path').attr('class', 'st-bar').attr('d', d).attr('fill', fill).attr('stroke', stacked ? 'var(--halo-bar)' : null).attr('stroke-width', stacked ? 1 : null);
        });
      });
    } else if (stacked) {
      // ------------------------------------------------ stacked areas (or 100%)
      const ag = d3.area().curve(curve).x((k) => keyX(k));
      series.forEach((s) => {
        const L = layers.get(s.name);
        plot.append('path').attr('class', 'st-area st-stack').attr('d', ag.y0((k) => y(L.get(k).y0)).y1((k) => y(L.get(k).y1))(keys))
          .attr('fill', s.color).attr('fill-opacity', 0.78).attr('stroke', 'var(--halo-bar)').attr('stroke-width', 1);
      });
      if (pk !== null) plot.append('rect').attr('x', keyX(keys[keys.length - 2] ?? keys[0])).attr('y', 0).attr('width', Math.max(0, iw - keyX(keys[keys.length - 2] ?? keys[0]))).attr('height', ih).attr('fill', 'var(--partial-veil)').attr('pointer-events', 'none');
    } else if (single) {
      const s = series[0];
      const pts = s.points;
      // Growth coloring needs room: on dense data (e.g. daily over 2 years) it turns into noise, so skip it
      const growth = cfg.colorByGrowth && pts.length > 1 && iw / pts.length >= 6;
      const neutral = cfg.lineColor;
      const areaFill = cfg.showArea ? gradient('st-g-base', neutral) : null;
      if (cfg.showArea) plot.append('path').attr('class', 'st-area').attr('d', areaGen(solid(pts))).attr('fill', areaFill);
      plot.append('path').attr('class', 'st-line').attr('d', lineGen(solid(pts))).attr('stroke', neutral).attr('stroke-width', lw);
      dottedEnd(pts, neutral, lw);

      if (growth) {
        // Clip copies of the same smooth path into rising/falling x-ranges so the curve stays continuous
        const clips = { up: [], down: [] };
        for (let i = 0; i < pts.length - 1; i++) {
          const t = change(pts[i + 1].y, pts[i].y).tone;
          const dir = t === 'good' ? 'up' : t === 'bad' ? 'down' : null; // 'up' clip = good color
          if (!dir) continue;
          const xa = px(pts[i]) - (i === 0 ? lw * 2 : 0.5);
          const xb = px(pts[i + 1]) + (i === pts.length - 2 ? lw * 2 : 0.5);
          clips[dir].push([xa, xb]);
        }
        ['up', 'down'].forEach((dir) => {
          if (!clips[dir].length) return;
          const id = `st-clip-${dir}`;
          const cp = defs.append('clipPath').attr('id', id);
          clips[dir].forEach(([a, b]) => cp.append('rect').attr('x', a).attr('y', -m.top).attr('width', b - a).attr('height', ih + m.top + m.bottom));
          const color = dir === 'up' ? cfg.upColor : cfg.downColor;
          const layer = plot.append('g').attr('clip-path', `url(#${id})`);
          layer.append('path').attr('class', 'st-line').attr('d', lineGen(solid(pts))).attr('stroke', color).attr('stroke-width', lw);
        });
      }

      if (cfg.showPoints) {
        plot.append('g').selectAll('circle').data(pts).join('circle')
          .attr('cx', px).attr('cy', (p) => y(p.y)).attr('r', Math.max(2.5, lw))
          .attr('fill', (p, i) => (growth && i > 0 ? toneColor(change(p.y, pts[i - 1].y).tone) : neutral))
          .attr('stroke', 'var(--halo)').attr('stroke-width', 1.5);
      }


      // Last point emphasis
      const sp = solid(pts); const lp = sp[sp.length - 1]; // the latest complete period
      const lastColor = growth && sp.length > 1 ? toneColor(change(lp.y, sp[sp.length - 2].y).tone) : neutral;
      plot.append('circle').attr('cx', px(lp)).attr('cy', y(lp.y)).attr('r', lw + 2.5)
        .attr('fill', lastColor).attr('stroke', 'var(--halo)').attr('stroke-width', 2);
    } else {
      series.forEach((s, si) => {
        const st = sstyle(s);
        const sw = +st.width || (s.other ? Math.max(1.5, lw - 1) : lw);
        if (st.area) plot.append('path').attr('class', 'st-area').attr('d', areaGen(solid(s.points))).attr('fill', gradient(`st-g-s${si}`, s.color));
        dottedEnd(s.points, s.color, sw);
        plot.append('path').attr('class', 'st-line').attr('d', lineGen(solid(s.points)))
          .attr('stroke', s.color).attr('stroke-width', sw)
          .attr('stroke-dasharray', s.other && st.style === 'solid' ? '4 3' : dashFor(st.style, sw))
          .attr('data-dash', dashFor(st.style, sw) || '');
        if (cfg.showPoints) {
          plot.append('g').selectAll('circle').data(s.points).join('circle')
            .attr('cx', px).attr('cy', (p) => y(p.y)).attr('r', Math.max(2.5, lw))
            .attr('fill', s.color).attr('stroke', 'var(--halo)').attr('stroke-width', 1.5);
        }
        const lp = s.points[s.points.length - 1];
        if (lp) plot.append('circle').attr('cx', px(lp)).attr('cy', y(lp.y)).attr('r', lw + 1.5).attr('fill', s.color).attr('stroke', 'var(--halo)').attr('stroke-width', 2);
      });
      if (endLabels) endRects = drawEndLabels(plot, series, px, y);
    }

    if (!stacked && (type === 'line' || single)) drawValueLabels(plot, series, px, y, iw, ih, single, endRects.concat(refRects), m);

    if (animate) {
      plot.selectAll('.st-line').each(function () {
        const len = this.getTotalLength ? this.getTotalLength() : 0;
        if (!len) return;
        const dash = d3.select(this).attr('stroke-dasharray');
        d3.select(this).attr('stroke-dasharray', `${len} ${len}`).attr('stroke-dashoffset', len)
          .transition().duration(1100).ease(d3.easeCubicOut).attr('stroke-dashoffset', 0)
          .on('end', function () { d3.select(this).attr('stroke-dasharray', dash); });
      });
      plot.selectAll('.st-area, circle, text').attr('opacity', 0).transition().delay(500).duration(600).attr('opacity', 1);
      hasAnimated = true;
    }

    if (animate && type === 'bar') { plot.selectAll('.st-bar').attr('opacity', 0).transition().duration(500).attr('opacity', 1); hasAnimated = true; }
    setupHover(g, { iw, ih, px, keyX, y, topOf, pct, partialK: pk });
  }

  // Ticks only on real periods of the data's grain (no in-between days for monthly data)
  function applyTimeTicks (xAxis, keys, iw) {
    const g = model.grain;
    const fit = Math.max(2, Math.floor(iw / 70));
    if (g === 'day' || g === 'period') { xAxis.ticks(Math.max(2, Math.floor(iw / 90))).tickFormat(utcMultiFormat); return; }
    const dates = keys.map((k) => new Date(k));
    const conf = {
      month: [(d) => d.getUTCFullYear() * 12 + d.getUTCMonth(), [1, 2, 3, 6, 12, 24, 60]],
      quarter: [(d) => d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3), [1, 2, 4, 8, 20]],
      year: [(d) => d.getUTCFullYear(), [1, 2, 5, 10, 20, 50]],
      week: [(d, i) => i, [1, 2, 4, 8, 13, 26, 52, 104]]
    }[g];
    const [idx, steps] = conf;
    const step = steps.find((st) => Math.ceil(dates.length / st) <= fit) || steps[steps.length - 1];
    let ticks = dates.filter((d, i) => idx(d, i) % step === 0);
    if (ticks.length < 2) ticks = [dates[0], dates[dates.length - 1]].filter((d, i, a) => i === 0 || +d !== +a[0]);
    xAxis.tickValues(ticks).tickFormat((d, i) => {
      const yr = d.getUTCFullYear();
      if (g === 'year') return String(yr);
      if (g === 'quarter') { const q = Math.floor(d.getUTCMonth() / 3) + 1; return step >= 4 ? String(yr) : (i === 0 || q === 1 ? `Q${q} ${yr}` : `Q${q}`); }
      if (g === 'month') return step >= 12 ? String(yr) : d3.utcFormat(i === 0 || d.getUTCMonth() === 0 ? '%b %Y' : '%b')(d);
      return d3.utcFormat(i === 0 ? '%-d %b %Y' : '%-d %b')(d);
    });
  }

  // ---------------------------------------------------------------- reference lines
  const REF_CALC = { avg: 'Average', median: 'Median', min: 'Minimum', max: 'Maximum', first: 'First', last: 'Latest' };

  function parseFixed (txt) {
    const t = String(txt ?? '').trim();
    if (!t) return null;
    const mult = /k$/i.test(t) ? 1e3 : /m$/i.test(t) ? 1e6 : /b$/i.test(t) ? 1e9 : 1;
    const v = parseFloat(t.replace(/[^0-9.\-−]/g, '').replace('−', '-'));
    if (!Number.isFinite(v)) return null;
    return /%$/.test(t) ? v / 100 : v * mult;
  }

  // -> [{ def, value } | { def, points: [{k, y}] }] with a ready label text
  function computeRefLines () {
    const out = [];
    if (!model || !Array.isArray(cfg.refLines)) return out;
    const allPts = [].concat(...model.series.map((s0) => s0.points));
    for (const d of cfg.refLines) {
      let value = null; let points = null; let auto = '';
      if (d.source === 'fixed') { value = parseFixed(d.value); auto = 'Reference'; } else if (d.source === 'calc') {
        const ys = allPts.map((p) => p.y).sort((a, b) => a - b);
        const tot = model.totals;
        if (!ys.length) continue;
        const kind = d.calc || 'avg';
        value = kind === 'avg' ? d3.mean(ys) : kind === 'median' ? d3.median(ys) : kind === 'min' ? ys[0] : kind === 'max' ? ys[ys.length - 1]
          : kind === 'first' ? (model.single ? tot[0].y : null) : (model.single ? tot[tot.length - 1].y : null);
        auto = REF_CALC[kind];
      } else if (d.source === 'measure') {
        const mm = (model.measures || []).find((x) => x.key === d.field) || (model.measures || [])[0];
        if (!mm) continue;
        const vals = model.keys.filter((k) => mm.byKey.has(k)).map((k) => ({ k, y: mm.byKey.get(k) }));
        if (!vals.length) continue;
        const same = vals.every((p) => Math.abs(p.y - vals[0].y) <= Math.abs(vals[0].y) * 1e-9);
        if (same) value = vals[0].y; else points = vals;
        auto = mm.name;
      } else if (d.source === 'param') {
        const p = params.find((x) => x.name === d.param) || params.find((x) => x.value !== null);
        if (!p || p.value === null) continue;
        value = p.value; auto = p.name;
      }
      if (value === null && !points) continue;
      const shown = points ? points[points.length - 1].y : value;
      const num = fmtNum(shown, null, true);
      const label = d.label ? (d.label.includes('{value}') ? d.label.replace('{value}', num) : d.label) : `${auto} ${num}`;
      out.push({ def: d, value, points, label });
    }
    return out;
  }

  function drawRefLines (g, refs, { iw, ih, y, keyX, m }) {
    const rects = [];
    if (!refs.length) return rects;
    const gRef = g.append('g').attr('class', 'st-refs');
    const ls = size('labelSize', 10);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `600 ${ls}px ${getComputedStyle(document.body).fontFamily}`;
    const polys = model.series.map((s0) => s0.points.map((p) => [keyX(p.k), y(p.y)])); // data lines, to keep labels off them
    const dash = (st, w) => (st === 'solid' ? null : st === 'dotted' ? `${w} ${w * 2}` : `${w * 4} ${w * 3}`);
    refs.forEach((r) => {
      const d = r.def;
      const color = d.color || '#52514e';
      const w = +d.width || 1.5;
      let lx; let ly;
      if (r.points) {
        const line = d3.line().curve(d3.curveMonotoneX).x((p) => keyX(p.k)).y((p) => y(p.y));
        gRef.append('path').attr('d', line(r.points)).attr('fill', 'none').attr('stroke', color).attr('stroke-width', w).attr('stroke-dasharray', dash(d.style, w));
        const lp = (d.labelPos === 'left' ? r.points[0] : r.points[r.points.length - 1]);
        lx = keyX(lp.k); ly = y(lp.y);
      } else {
        const yy = y(r.value);
        gRef.append('line').attr('x1', 0).attr('x2', iw).attr('y1', yy).attr('y2', yy).attr('stroke', color).attr('stroke-width', w).attr('stroke-dasharray', dash(d.style, w));
        rects.push({ x0: 0, x1: iw, y0: yy - 1, y1: yy + 1 }); // keep value labels off the line
        lx = d.labelPos === 'left' ? 0 : iw; ly = yy;
      }
      if (d.labelPos === 'none') return;
      const tw = ctx.measureText(r.label).width + 4;
      const left = d.labelPos === 'left';
      const hits = (q) => rects.some((o) => q.x0 < o.x1 && q.x1 > o.x0 && q.y0 < o.y1 && q.y1 > o.y0);
      const onData = (q) => polys.some((pl) => pl.some((pt, k) => k > 0 && Math.max(pl[k - 1][0], pt[0]) >= q.x0 && Math.min(pl[k - 1][0], pt[0]) <= q.x1 &&
        Math.max(pl[k - 1][1], pt[1]) >= q.y0 - 1 && Math.min(pl[k - 1][1], pt[1]) <= q.y1 + 1));
      // try above the line, then below, then slide sideways so labels of nearby lines don't collide
      let spot = null; let fallback = null;
      for (let shift = 0; shift <= 2 && !spot; shift++) {
        const off = shift * (tw + 8) * (left ? 1 : -1);
        const x0 = left ? Math.max(0, lx + 2) + off : Math.min(iw - tw, lx - tw - 2) + off;
        if (x0 < 0 || x0 + tw > iw) continue;
        for (const top of [ly - ls - 5, ly + 4]) {
          const q = { x0, x1: x0 + tw, y0: top, y1: top + ls + 2 };
          if (q.y0 < -m.top + 2 || q.y1 > ih) continue;
          if (!hits(q) && !onData(q)) { spot = q; break; }
          if (!hits(q) && !fallback) fallback = q;
        }
      }
      spot = spot || fallback; // prefer a spot off the data line; else any free spot
      if (!spot) return;
      gRef.append('text').attr('class', 'st-annot st-reflabel').attr('x', spot.x0 + tw / 2).attr('y', spot.y0 + ls).attr('text-anchor', 'middle')
        .attr('fill', color).style('fill', color).text(r.label);
      rects.push(spot);
    });
    return rects;
  }

  // ---------------------------------------------------------------- value labels (collision-free)
  // Places labels greedily by importance (high/low first, then latest, then the most prominent points).
  // Each label tries its preferred side of the line, then the other side; if both collide with an
  // already placed label, the line, or the chart edge, it is skipped. Hover still shows every value.
  function drawValueLabels (plot, series, px, y, iw, ih, single, obstacles, m) {
    const mode = cfg.valueLabels || 'minmax';
    if (mode === 'none') return;
    const ctx = document.createElement('canvas').getContext('2d');
    const ls = size('labelSize', 10);
    ctx.font = `600 ${ls}px ${getComputedStyle(document.body).fontFamily}`;
    const placed = (obstacles || []).slice();
    const placedX = []; // horizontal spans of placed value labels
    const dense = series.some((s0) => s0.points.length > 1 && iw / s0.points.length < 24); // e.g. daily data over months
    const hit = (r) => placed.some((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0);

    // the drawn lines as polylines in pixels, to keep labels off them
    const lines = series.map((s) => s.points.map((p) => [px(p), y(p.y)]));
    // exact test: does any line segment pass through the label box (with 1px padding)?
    const crossesLine = (r) => lines.some((pl) => {
      if (pl.length < 2) return false;
      let k = Math.max(1, d3.bisector((d) => d[0]).left(pl, r.x0));
      for (; k < pl.length; k++) {
        const [xa, ya] = pl[k - 1]; const [xb, yb] = pl[k];
        if (xa > r.x1) break;
        const lo = Math.max(xa, r.x0); const hi = Math.min(xb, r.x1);
        if (lo > hi) continue;
        const at = (x) => (xb === xa ? ya : ya + (yb - ya) * (x - xa) / (xb - xa));
        const y1 = at(lo); const y2 = at(hi);
        if (Math.max(y1, y2) > r.y0 - 1 && Math.min(y1, y2) < r.y1 + 1) return true;
      }
      return false;
    });

    const cands = [];
    series.forEach((s, si) => {
      const pts = s.points;
      const n = pts.length;
      if (!n) return;
      let hi = 0; let lo = 0;
      pts.forEach((p, i) => { if (p.y > pts[hi].y) hi = i; if (p.y < pts[lo].y) lo = i; });
      const range = (pts[hi].y - pts[lo].y) || 1;
      pts.forEach((p, i) => {
        const isHi = n > 2 && i === hi; const isLo = n > 2 && i === lo && lo !== hi; const isLast = i === n - 1;
        const want = mode === 'all' || ((mode === 'minmax' || mode === 'minmaxlast') && (isHi || isLo)) || ((mode === 'minmaxlast' || mode === 'last') && isLast);
        if (!want) return;
        const prev = i > 0 ? pts[i - 1].y : p.y; const next = i < n - 1 ? pts[i + 1].y : p.y;
        const prominence = Math.abs(p.y - (prev + next) / 2) / range;
        const above = isHi ? true : isLo ? false : p.y >= (prev + next) / 2;
        const tag = single && mode !== 'all' ? (isHi ? 'High ' : isLo ? 'Low ' : '') : '';
        const value = cfg.labelNumbers === 'tableau' && p.yLabel ? p.yLabel : fmtNum(p.y, null, true);
        const prio = (isHi || isLo ? 0 : isLast ? 1 : 2) + (1 - Math.min(1, prominence)) + si * 0.001;
        cands.push({ p, s, isExtreme: isHi || isLo, above, text: tag + value, prio });
      });
    });
    cands.sort((a, b) => a.prio - b.prio);

    const H = ls + 2; const GAP = 6;
    const gLabels = plot.append('g').attr('class', 'st-labels');
    const xMin = 0; const xMax = iw + m.right - 2; // stay clear of the y-axis labels on the left
    for (const c of cands) {
      const cx = px(c.p); const cy = y(c.p.y);
      const w = ctx.measureText(c.text).width + 4;
      // candidate spots: preferred side first (centered, then right, then left of the point), then the other side
      const sides = c.above ? ['above', 'below'] : ['below', 'above'];
      const spots = [];
      for (const side of sides) for (const hx of ['mid', 'right', 'left']) spots.push([side, hx]);
      for (const [side, hx] of spots) {
        let x0 = hx === 'mid' ? cx - w / 2 : hx === 'right' ? cx + 3 : cx - w - 3;
        x0 = Math.max(xMin, Math.min(x0, xMax - w));
        const top = side === 'above' ? cy - GAP - H : cy + GAP;
        const r = { x0, x1: x0 + w, y0: top, y1: top + H };
        if (r.y0 < -m.top + 2 || r.y1 > ih - 2) continue;
        if (hit(r) || crossesLine(r)) continue;
        // "All values" on dense data: keep one label per horizontal slot so labels don't stack above and below each other
        if (mode === 'all' && dense && !c.isExtreme && placedX.some(([a0, a1]) => r.x0 < a1 + 6 && r.x1 > a0 - 6)) continue;
        placedX.push([r.x0, r.x1]);
        placed.push(r);
        // small marker so each label clearly belongs to its point (colored like the line there)
        if (!cfg.showPoints) {
          const ext = c.isExtreme && mode !== 'all';
          let fill = single ? cfg.lineColor : c.s.color;
          if (single && cfg.colorByGrowth && iw / c.s.points.length >= 6) { // same rule as the line coloring
            const j = c.s.points.indexOf(c.p);
            if (j > 0) fill = toneColor(change(c.p.y, c.s.points[j - 1].y).tone);
          }
          gLabels.append('circle').attr('cx', cx).attr('cy', cy).attr('r', ext ? 3 : 2.5)
            .attr('fill', ext ? 'var(--surface)' : fill)
            .attr('stroke', ext ? 'var(--ink-2)' : 'var(--halo)').attr('stroke-width', ext ? 1.5 : 1);
        }
        gLabels.append('text').attr('class', c.isExtreme || mode !== 'all' ? 'st-annot' : 'st-annot st-vlabel')
          .attr('x', x0 + w / 2).attr('y', top + H - 2).attr('text-anchor', 'middle').text(c.text);
        break;
      }
    }
  }

  function drawEndLabels (plot, series, px, y) {
    const items = series.map((s) => {
      const lp = s.points[s.points.length - 1];
      return lp ? { s, x: px(lp) + 8, y: y(lp.y) } : null;
    }).filter(Boolean).sort((a, b) => a.y - b.y);
    const gap = size('labelSize', 10) + 2;
    for (let i = 1; i < items.length; i++) if (items[i].y - items[i - 1].y < gap) items[i].y = items[i - 1].y + gap;
    items.forEach((it) => {
      plot.append('text').attr('class', 'st-endlabel').attr('x', it.x).attr('y', it.y).attr('dy', '0.32em').text(it.s.name);
    });
    const ls = size('labelSize', 10);
    return items.map((it) => ({ x0: it.x - 2, x1: it.x + it.s.name.length * 0.62 * ls + 4, y0: it.y - ls * 0.7, y1: it.y + ls * 0.7 })); // obstacles for value labels
  }

  // ---------------------------------------------------------------- hover, tooltip & selection
  function setupHover (g, { iw, ih, px, keyX, y, topOf, pct, partialK }) {
    topOf = topOf || ((s, p) => p.y);
    const { keys } = model;
    const series = visibleSeries();
    const xs = keys.map(keyX);
    const hoverG = g.append('g').style('display', 'none');
    const cross = hoverG.append('line').attr('class', 'st-crosshair').attr('y1', 0).attr('y2', ih);
    const dots = hoverG.selectAll('circle').data(series).join('circle').attr('class', 'st-hover-dot')
      .attr('r', 5).attr('fill', (s) => (model.single ? cfg.lineColor : s.color));

    const nearestKeyIndex = (mx) => {
      let best = 0; let bd = Infinity;
      for (let i = 0; i < xs.length; i++) { const d = Math.abs(xs[i] - mx); if (d < bd) { bd = d; best = i; } }
      return best;
    };
    const hitAt = (event) => {
      const [mx, my] = d3.pointer(event, g.node());
      const k = keys[nearestKeyIndex(mx)];
      const hits = series.map((s) => {
        const j = s.byKey.get(k);
        return j === undefined ? null : { s, j, p: s.points[j] };
      }).filter(Boolean);
      let nearest = null; let nd = Infinity;
      hits.forEach((h) => { const d = Math.abs(y(topOf(h.s, h.p)) - my); if (d < nd) { nd = d; nearest = h; } });
      return { k, hits, nearest };
    };

    g.append('rect').attr('class', 'st-overlay').attr('x', -6).attr('y', -6).attr('width', iw + 12).attr('height', ih + 12)
      .on('mousemove', (event) => {
        const { k, hits, nearest } = hitAt(event);
        const cx = keyX(k);
        hoverG.style('display', null);
        cross.attr('x1', cx).attr('x2', cx);
        dots.style('display', (s) => (s.byKey.has(k) ? null : 'none'))
          .attr('cx', cx)
          .attr('cy', (s) => (s.byKey.has(k) ? y(topOf(s, s.points[s.byKey.get(k)])) : 0))
          .attr('fill', (s) => {
            if (!model.single || !cfg.colorByGrowth) return model.single ? cfg.lineColor : s.color;
            const j = s.byKey.get(k);
            return j > 0 ? toneColor(change(s.points[j].y, s.points[j - 1].y).tone) : cfg.lineColor;
          });

        if (cfg.tooltipMode === 'custom') showTooltip(event, hits, { pct, partial: k === partialK });
        else if (cfg.tooltipMode === 'tableau' && nearest && nearest.p.tupleId && nearest.p.tupleId !== lastHoverTuple) {
          lastHoverTuple = nearest.p.tupleId;
          worksheet.hoverTupleAsync(nearest.p.tupleId, { tooltipAnchorPoint: { x: event.pageX, y: event.pageY } }).catch(() => {});
        }
      })
      .on('mouseleave', () => {
        hoverG.style('display', 'none');
        hideTooltip();
        if (cfg.tooltipMode === 'tableau' && lastHoverTuple) {
          lastHoverTuple = 0;
          worksheet.hoverTupleAsync(0, { tooltipAnchorPoint: { x: 0, y: 0 } }).catch(() => {});
        }
      })
      .on('pointerdown', (event) => { if (event.button !== 0) return; pressing = true; pressKey = hitAt(event).k; });
    hoverHit = (event) => { const r = g.node().ownerSVGElement.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) return null; return hitAt(event); };
    selectAt = (event, hit) => {
      const { nearest, k } = hit;
      const ids = nearest ? (nearest.p.tupleIds || [nearest.p.tupleId]).filter(Boolean) : [];
      if (!ids.length || !lastData) return;
      const keys = ids.map((id) => rowKeyOf(lastData.rows[id - 1])).filter((x) => x !== null);
      const multi = event.ctrlKey || event.metaKey;
      const same = selKeys && !multi && keys.length === selKeys.size && keys.every((x) => selKeys.has(x));
      if (same) { clearSelection(event); return; }
      if (multi && selKeys) { const next = new Set(selKeys); const allIn = keys.every((x) => next.has(x)); keys.forEach((x) => (allIn ? next.delete(x) : next.add(x))); selKeys = next.size ? next : null; if (allIn) selPeriods.delete(k); else selPeriods.add(k); } else { selKeys = new Set(keys); selPeriods = new Set([k]); }
      if (!selKeys) selPeriods = new Set();
      sendSelection({ pageX: event.pageX, pageY: event.pageY });
      paintSel();
    };
    // the picked periods stay marked (a soft band and dots); other periods fade a little
    const selG = g.insert('g', ':first-child').attr('class', 'st-selband-g');
    const paintSel = () => {
      selG.selectAll('*').remove();
      g.classed('has-sel', selPeriods.size > 0);
      selPeriods.forEach((k) => {
        if (!keys.includes(k)) return;
        const cx = keyX(k); const w = Math.max(10, Math.min(40, iw / Math.max(1, keys.length) * 0.9));
        selG.append('rect').attr('class', 'st-selband').attr('x', cx - w / 2).attr('y', -4).attr('width', w).attr('height', ih + 8).attr('rx', 6);
      });
    };
    paintSelNow = paintSel;
    paintSel();
  }

  function showTooltip (event, hits, opt) {
    opt = opt || {};
    if (!hits.length) { hideTooltip(); return; }
    const tt = $('tooltip');
    tt.className = 'st-tooltip ' + tipClass();
    const head = escapeHtml(hits[0].p.xLabel) + (opt.partial ? ' <span class="st-tt-so">so far</span>' : '');
    const groupTotal = !model.single && !model.unit.pct ? hits.reduce((a, h) => a + Math.max(0, h.p.y), 0) : 0;
    const sorted = model.single ? hits : [...hits].sort((a, b) => b.p.y - a.p.y);
    const rows = sorted.map(({ s, j, p }) => {
      let color = model.single ? cfg.lineColor : s.color;
      if (model.single && cfg.colorByGrowth && j > 0) color = toneColor(change(p.y, s.points[j - 1].y).tone);
      let delta = '';
      if (j > 0) {
        const prev = s.points[j - 1];
        const c = change(p.y, prev.y);
        const pct = fmtPct(c.pct);
        const sign = c.delta > 0 ? '+' : c.delta < 0 ? '−' : '';
        delta = `<div class="st-tt-delta ${c.tone}">${arrow(c.dir)} ${pct && !model.unit.pct ? sign + pct + ' (' + fmtDelta(c.delta) + ')' : fmtDelta(c.delta)} vs ${escapeHtml(prev.xLabel)}</div>`;
      } else {
        delta = '<div class="st-tt-delta flat">First period</div>';
      }
      const share = groupTotal > 0 && hits.length > 1 ? `<em class="st-tt-share">${(Math.max(0, p.y) / groupTotal * 100).toFixed(1)}%</em>` : '';
      return `<div class="st-tt-row"><i style="background:${color}"></i><span class="st-tt-name">${escapeHtml(model.single ? dispName() : s.name)}${share}</span><span class="st-tt-val">${escapeHtml(p.yLabel || fmtNum(p.y, null, false))}</span>${delta}</div>`;
    }).join('');

    let extra = '';
    if (model.single) {
      const { j, p, s } = hits[0];
      const items = (p.extras || []).filter((e) => e.value !== '');
      const first = s.points[0];
      if (j > 0 && cfg.kpiCompare === 'first') {
        const c = change(p.y, first.y);
        items.unshift({ name: `vs ${first.xLabel}`, value: `${arrow(c.dir)} ${c.pct !== null ? (c.delta < 0 ? '−' : '+') + fmtPct(c.pct) : fmtDelta(c.delta)}` });
      }
      if (items.length) extra = `<div class="st-tt-extra">${items.map((e) => `<div><span>${escapeHtml(e.name)}</span><b>${escapeHtml(e.value)}</b></div>`).join('')}</div>`;
    } else {
      const cur = model.yearCompare ? hits.find((h) => h.s.name === model.latestYear) : null;
      const prv = cur ? hits.find((h) => h.s === prevYearSeries(cur.s)) : null;
      if (cur && prv) {
        const c = change(cur.p.y, prv.p.y); const pct = fmtPct(c.pct); const sign = c.delta > 0 ? '+' : c.delta < 0 ? '−' : '';
        extra = `<div class="st-tt-extra"><div><span>${escapeHtml(cur.s.name)} vs ${escapeHtml(prv.s.name)}</span><b class="st-tt-yoy ${c.tone}">${arrow(c.dir)} ${model.unit.pct ? escapeHtml(fmtDelta(c.delta)) : escapeHtml(sign + (pct || '') + ' (' + fmtDelta(c.delta) + ')')}</b></div></div>`;
      } else if (!model.yearCompare && hits.length > 1) {
        const total = hits.reduce((a, h) => a + h.p.y, 0);
        extra = model.unit.pct
          ? `<div class="st-tt-extra"><div><span>Average</span><b>${escapeHtml(fmtNum(total / hits.length, null, true))}</b></div></div>`
          : `<div class="st-tt-extra"><div><span>Total</span><b>${escapeHtml(fmtNum(total, null, true))}</b></div></div>`;
      }
    }

    tt.innerHTML = `<div class="st-tt-head">${head}</div>${rows}${extra}`;
    tt.hidden = false;
    const r = tt.getBoundingClientRect();
    let left = event.clientX + 14;
    let top = event.clientY - r.height / 2;
    if (left + r.width > window.innerWidth - 4) left = event.clientX - r.width - 14;
    top = Math.max(4, Math.min(top, window.innerHeight - r.height - 4));
    tt.style.left = Math.max(4, left) + 'px';
    tt.style.top = top + 'px';
  }

  function hideTooltip () { const tt = $('tooltip'); if (tt) tt.hidden = true; }
  function tipClass () {
    if (cfg.tipStyle === 'dark') return 'dark';
    if (cfg.tipStyle !== 'custom') return '';
    const c = String(cfg.tipBg || '#ffffff').replace('#', ''); if (c.length < 6) return '';
    const lum = (0.299 * parseInt(c.slice(0, 2), 16) + 0.587 * parseInt(c.slice(2, 4), 16) + 0.114 * parseInt(c.slice(4, 6), 16)) / 255;
    return lum < 0.55 ? 'dark' : '';
  }

  // ---------------------------------------------------------------- settings panel
  function loadSettings () {
    let saved = {};
    try {
      const raw = tableau.extensions.settings.get('config');
      if (raw) saved = JSON.parse(raw);
    } catch (e) { /* no saved settings */ }
    if (saved.compareMode && !saved.kpiCompare) saved.kpiCompare = saved.compareMode; // v1.0 settings
    if (saved.showMinMax === false && !saved.valueLabels) saved.valueLabels = 'none'; // v1.3 settings
    if (saved.yZero !== undefined && !saved.yAxis) saved.yAxis = saved.yZero ? 'auto' : 'fit'; // v1.6 settings
    cfg = { ...DEFAULTS, ...saved };
    ['measures', 'filters'].forEach((k) => { cfg[k] = cfg[k] && typeof cfg[k] === 'object' && !Array.isArray(cfg[k]) ? cfg[k] : {}; });
    ['filterSort', 'filterValOrder'].forEach((k) => { cfg[k] = cfg[k] && typeof cfg[k] === 'object' && !Array.isArray(cfg[k]) ? cfg[k] : {}; });
  }

  // Opens format.html in a Tableau dialog. The dialog saves settings itself (live preview),
  // which fires SettingsChanged here, so we only need to re-read on close.
  async function openFormatDialog () {
    if (pbar) await pbar.read(false);
    const url = new URL('format.html' + window.location.search, window.location.href).href; // keep ?v= so the dialog isn't served from cache
    const ctx = model && !model.empty && !model.error ? {
      xType: model.xType,
      grain: model.grain,
      rawGrain: model.rawGrain,
      hasKpiShelf: !!model.kpiShelf,
      measures: (model.measures || []).map((mm) => ({ key: mm.key, name: mm.name })),
      valueMeasures: MEAS.map((mm) => ({ name: mm.name, distinct: /^(CNTD|COUNTD)\(/i.test(String(mm.field.name || '')) })),
      breakDims: BREAKS.map((x) => x.name),
      filterDims: FILTERS.map((x) => ({ name: x.name, values: lastData ? [...new Set(lastData.rows.map((r) => formatted(r[x.k]) || 'Null'))] : [] })),
      yearCompare: !!model.yearCompare,
      latestYear: model.latestYear || '',
      series: model.single ? [] : model.series.filter((s0) => !s0.other).map((s0, i) => ({ name: s0.name, color: (cfg.seriesStyles[s0.name] || {}).color || PALETTE[i % PALETTE.length] })),
      params: params.filter((p) => p.value !== null).map((p) => p.name),
      paramList: pbar ? pbar.list() : [],
      kpiShelfNames: model.kpiShelf ? [model.kpiShelf.name, model.kpiShelf.compareName].filter(Boolean) : [],
      single: model.single,
      valueName: model.valueName,
      latest: model.totals[model.totals.length - 1].xLabel
    } : {};
    try {
      await tableau.extensions.ui.displayDialogAsync(url, JSON.stringify({ ctx, defaults: DEFAULTS }), { width: 460, height: 680 });
    } catch (e) {
      if (!(tableau.ErrorCodes && e.errorCode === tableau.ErrorCodes.DialogClosedByUser)) console.error(e);
    }
    loadSettings();
    hasAnimated = true;
    rebuild();
    render();
    if (pbar) pbar.draw();
  }

  // ---------------------------------------------------------------- helpers
  function showEmpty (html) {
    const el = $('empty');
    el.innerHTML = `<div>${html}</div>`;
    el.hidden = false;
  }

  function escapeHtml (s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function debounce (fn, ms) {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }

  const fmtDay = d3.utcFormat('%d %b');
  const fmtMonth = d3.utcFormat('%b');
  const fmtYear = d3.utcFormat('%Y');
  const fmtHour = d3.utcFormat('%H:%M');
  function utcMultiFormat (date) {
    return (d3.utcDay(date) < date ? fmtHour
      : d3.utcMonth(date) < date ? fmtDay
        : d3.utcYear(date) < date ? fmtMonth
          : fmtYear)(date);
  }

  { const v = document.querySelector('meta[name="ext-version"]'); console.log('[' + document.title + '] version', v ? v.content : '?'); }
  init();
})();
