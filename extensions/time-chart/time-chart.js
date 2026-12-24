/* Time Chart – Tableau Viz Extension
 * A measure over time: bars, lines or area, split by an optional Color dimension (like Tableau's Color shelf).
 * Viewer buttons (each can be hidden in Format): Day / Week / Month / Quarter / Year, Bar / Line / Area,
 * Stacked / 100%, labels (value + %, value, %, none).
 * Show values as: actual, % of the period total, % of the grand total, running total, difference vs previous period
 * (computed here: no table calculation needed). Click a bar / segment to filter the dashboard.
 */
/* global tableau, ExtMenu, StdKit, ParamBar */
'use strict';

(function () {
  const PALETTE = ['#4e79a7', '#f28e2b', '#e15759', '#76b7b2', '#59a14f', '#edc948', '#b07aa1', '#ff9da7', '#9c755f', '#bab0ac'];
  const GRAINS = ['day', 'week', 'month', 'quarter', 'year'];
  const GRAIN_NAME = { day: 'Day', week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' };
  const DEFAULTS = {
    dateFmt: 'dmy2', // how dates read: DD-MMM-YY by default (shared/std-kit.js), "classic" = the old 16 Dec 2026
    title: '', showTitle: true, // the title may use {Parameter name}, e.g. "{Measure} by day"
    subtitle: '', // a line under the title; may use {Parameter name}
    chartType: 'bar', // bar | line | area
    mode: 'stack', // stack | pct (100% stacked)
    labels: 'both', // both (value + %) | value | pct | none
    grain: 'auto', // auto (as on the sheet) | day | week | month | quarter | year
    weekStart: 0, // 0 = Sunday, 1 = Monday, 6 = Saturday
    showAs: 'value', // value | pctPeriod | pctTotal | running | diff
    // viewer buttons on the chart
    btnGrain: true, btnType: true, btnMode: true, btnLabels: true,
    btnRange: true, // date range button: calendar (from – to) and Last N days
    range: 'all', // where everyone starts: all | lastN | mtd | lastMonth | qtd | ytd | last12m
    rangeN: 30, // days for Last N days
    rangeAnchor: 'data', // ranges end at: data (the latest date in the data) | today
    rangeFrom: '', rangeTo: '', // range = custom: yyyy-mm-dd
    grains: ['day', 'week', 'month', 'quarter', 'year'], // grain buttons offered (finer than the data is never offered)
    showTotal: true, // total above each stacked bar
    roundWhere: 'top', // top (end of each bar) | both (both ends) | segments (every segment) | none
    cornerRadius: 6, // px (capped at half the bar width)
    barWidth: 72, // % of the slot
    lineSmooth: true, markers: true,
    gridlines: true, showYAxis: true,
    // legend (Color members, or the measures when there are several)
    legendPos: 'top', // top | bottom | none
    legendValues: 'none', // none | total (in the date range) | latest (the last period)
    legendClick: true, // viewers click a legend item to switch it off / on (Show all · Unselect all with 3+ items)
    hidden: [], // items left out for everyone (Format → Legend: Show unticked)
    legendOff: [], // items switched off at the start (clicked off while editing the dashboard); viewers can switch them on
    // reference lines: { source: fixed|calc|param, value, calc: avg|median|min|max, param, label, labelPos: right|left|none, color, style: dashed|solid|dotted, width }
    refLines: [],
    numbers: 'short', // labels and totals: short (1.2M) | full (1,234,567, as formatted in Tableau)
    tipStyle: 'light', tipBg: '#ffffff', // tooltip: light | dark | custom
    // Tableau parameters on the chart (shared/param-bar.js)
    params: [], paramOrder: null, paramStyle: {}, paramLabel: {},
    colors: {}, // member -> color
    // several measures on Value
    measureMode: 'switch', // switch (buttons on the chart, one measure at a time; Color still splits it) | together (each measure a series)
    btnMeasure: true, // the measure buttons
    btnMeasureMode: true, // a "One at a time | Together" button on the chart (with 2+ measures)
    measure: '', // the measure shown first (switch)
    measureAdds: {}, // measure -> false: a distinct count / average that does not add up across days → it stays daily (auto: CNTD, AVG, MEDIAN)
    measureNames: {}, // measure -> the name to show
    measureRole: {}, // measure -> 'stack' (part of the bars / area, default) | 'line' (drawn on top, not added in)
    measureOrder: [], // measure names in the order to show them
    labelSize: 11, axisSize: 11, titleSize: 15,
    // text: font, and size / weight / color of each part
    fontFamily: 'system', // system | tableau | arial | helvetica | segoe | georgia
    titleWeight: '700', titleColor: '#0b0b0b',
    labelWeight: '600', labelColorMode: 'auto', labelColor: '#ffffff', // labels in the bars: auto = white on dark, black on light
    totalSize: 11, totalWeight: '700', totalColor: '#0b0b0b', // totals / values above the bars
    axisWeight: '400', axisColor: '#898781',
    legendSize: 11, legendColor: '#52514e',
    subtitleSize: 11, subtitleColor: '#898781',
    background: 'transparent', bgColor: '#ffffff'
  };

  let cfg = { ...DEFAULTS };
  let worksheet = null;
  let model = null; let lastData = null; let lastEnc = null;
  let view = {}; // the viewer's choices (grain, type, mode, labels, range, off) for this session
  let pbar = null; // the Tableau parameters on the chart
  const $ = (id) => document.getElementById(id);

  // ================================================================ init + data (same loading as the other extensions)
  async function init () {
    try { await tableau.extensions.initializeAsync({ configure: openFormatDialog }); } catch (e) { showEmpty('<b>Could not start the extension.</b><br>' + esc(e.message || e)); return; }
    worksheet = tableau.extensions.worksheetContent.worksheet;
    loadSettings();
    try { view = JSON.parse(sessionStorage.getItem(viewKey()) || '{}') || {}; } catch (e) { view = {}; }
    document.body.classList.add('is-first-load');
    worksheet.addEventListener(tableau.TableauEventType.SummaryDataChanged, refresh);
    try { worksheet.addEventListener(tableau.TableauEventType.FilterChanged, refresh); } catch (e) { /* n/a */ }
    try { (await worksheet.getParametersAsync()).forEach((p) => p.addEventListener(tableau.TableauEventType.ParameterChanged, refresh)); } catch (e) { /* none */ }
    try { tableau.extensions.settings.addEventListener(tableau.TableauEventType.SettingsChanged, settingsChanged); } catch (e) { /* n/a */ }
    const ro = new ResizeObserver(debounce(() => { const c = $('chart'); if (model && (c.clientWidth !== drawn.w || c.clientHeight !== drawn.h)) render(); }, 60));
    ro.observe(document.body);
    document.addEventListener('click', (e) => { if (!e.target.closest('.tc-pop, [data-range-btn]')) closeRange(); });
    document.addEventListener('click', (e) => { if (selected && !e.target.closest('[data-pick], .tc-controls, .tc-pop')) { selected = null; sendSelection(); paintSelection(); } });
    $('controls').addEventListener('click', onControl);
    $('legend').addEventListener('click', onLegend); $('legendBottom').addEventListener('click', onLegend);
    pbar = ParamBar.create({ worksheet, host: () => $('params'), cfg: () => cfg, onChange: () => { if (model && !model.empty && !model.error) render(); }, onBusy: (on) => { setUpdating(on); if (on) setTimeout(() => { if (!loading) setUpdating(false); }, 5000); } });
    pbar.read(true).then(() => { pbar.draw(); if (model && !model.empty && !model.error) render(); }).catch(() => {});
    ExtMenu.attach(() => { hideTooltip(); return [ExtMenu.authoring() && { label: 'Format Extension…', icon: 'format', action: openFormatDialog }]; });
    // Tableau Server draws a blue focus border around the zone while the extension has the keyboard focus:
    // after a click on the chart or a button, hand the focus back to the dashboard (not while typing in a field)
    document.addEventListener('pointerup', (ev) => setTimeout(() => {
      if (ev.button !== 0 || document.querySelector('.ext-menu')) return; // right-click: keep the Format Extension menu open
      const a = document.activeElement;
      if (a && a.matches && a.matches('input, select, textarea')) return;
      if (document.getElementById('rangePop')) return;
      try { window.parent.focus(); } catch (e) { /* not allowed here */ }
    }, 0));
    load();
  }
  // new settings: keep what the viewer picked with the buttons (Month, Line, 100%…), except a start setting
  // the author just changed in Format (that one applies right away)
  const VIEW_OF = { grain: 'grain', chartType: 'type', mode: 'mode', labels: 'labels', range: 'range', rangeN: 'range', rangeAnchor: 'range', rangeFrom: 'range', rangeTo: 'range', legendOff: 'off', measure: 'measure', measureMode: 'measureMode' };
  // Saving settings: Tableau refuses a save while another one is still running, so saves go one after the other
  // (only the newest waits), and the SettingsChanged event of our own save is not taken for an author's change
  let saveChain = Promise.resolve(); let pendingCfg = null; const ownJson = [];
  function saveConfig (next) {
    cfg = next; pendingCfg = next;
    saveChain = saveChain.then(async () => {
      if (!pendingCfg) return;
      const json = JSON.stringify(pendingCfg); pendingCfg = null;
      ownJson.push(json); if (ownJson.length > 8) ownJson.shift();
      try { tableau.extensions.settings.set('config', json); await tableau.extensions.settings.saveAsync(); } catch (e) { console.warn('Could not save the settings', e); }
    });
    return saveChain;
  }
  function settingsChanged () {
    let raw = null; try { raw = tableau.extensions.settings.get('config'); } catch (e) { /* n/a */ }
    if (raw && (ownJson.includes(raw) || pendingCfg)) return; // our own save (cfg is already up to date)
    const before = { ...cfg };
    loadSettings();
    let dropped = false;
    for (const k in VIEW_OF) if (before[k] !== cfg[k] && view[VIEW_OF[k]] !== undefined) { delete view[VIEW_OF[k]]; dropped = true; }
    if (JSON.stringify(before.hidden) !== JSON.stringify(cfg.hidden) && view.off) { delete view.off; dropped = true; }
    if (['measureMode', 'measure', 'measureOrder', 'measureNames'].some((k) => JSON.stringify(before[k]) !== JSON.stringify(cfg[k])) && lastData) { try { model = buildModel(lastData, lastEnc); } catch (er) { model = { error: er.message }; } }
    try { if (pbar) pbar.draw(); } catch (er) { /* n/a */ }
    if (dropped) { try { sessionStorage.setItem(viewKey(), JSON.stringify(view)); } catch (er) { /* storage blocked */ } }
    render();
  }
  const viewKey = () => 'timechart.view.' + (worksheet && worksheet.name) + '.' + location.pathname;
  let loading = false; let loadAgain = false; let eventTimer = 0;
  function refresh () { clearTimeout(eventTimer); eventTimer = setTimeout(load, 40); }
  let lastSig = ''; let emptyTries = 0; let updTimer = 0; let selfSelectAt = 0;
  const EMPTY_WAITS = [400, 800, 1500, 3000, 4500];
  function setUpdating (on) {
    clearTimeout(updTimer);
    let badge = $('updating');
    if (on && !badge) { badge = document.createElement('div'); badge.id = 'updating'; badge.className = 'ext-updating'; badge.innerHTML = '<i></i>Updating…'; document.body.appendChild(badge); }
    document.body.classList.toggle('is-updating', !!on);
  }
  async function load () {
    if (loading) { loadAgain = true; return; }
    loading = true; loadAgain = false;
    let changed = false; let waiting = false;
    await selecting; // never read while Tableau is still applying our click
    if (lastData) updTimer = setTimeout(() => { if (Date.now() - selfSelectAt > 4000) setUpdating(true); }, 450);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const [data, enc] = await Promise.all([getRows(), getEncodings()]);
        if (!data.rows.length && lastData && lastData.rows.length && emptyTries < EMPTY_WAITS.length) {
          if (Date.now() - selfSelectAt > 4000) setUpdating(true);
          setTimeout(refresh, EMPTY_WAITS[emptyTries++]); waiting = true; break;
        }
        emptyTries = 0;
        const sig = signature(data, enc);
        if (sig !== lastSig || !model || model.error) {
          lastSig = sig;
          const m2 = buildModel(data, enc);
          // one dashboard action that also targets this sheet: our own click filtered our own data → keep the whole chart
          if (isSelfFilter(m2)) liveModel = m2; else { liveModel = null; lastData = data; lastEnc = enc; model = m2; changed = true; }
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
    try { if (changed) render(); } catch (e) { console.error(e); }
    if (loadAgain) { load(); return; }
    if (awaitingFull && (!liveModel || Date.now() - awaitingFull > 15000)) awaitingFull = 0;
    if (selPending && !awaitingFull) { const ev = selPending; selPending = null; sendSelection(ev); }
  }
  function signature ({ rows, columns }, enc) {
    let h = 2166136261;
    const add = (str) => { for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } };
    add(JSON.stringify(Object.keys(enc).map((k) => [k, (enc[k] || []).map((f) => f.name)])));
    add(columns.map((c) => c.fieldName).join('|'));
    for (const r of rows) for (const c of columns) { const dv = r[c.fieldName]; add(dv ? String(dv.value) + '\u0001' + (dv.formattedValue ?? '') : ''); }
    return rows.length + ':' + (h >>> 0);
  }
  async function getRows () {
    const reader = await worksheet.getSummaryDataReaderAsync(undefined, { ignoreSelection: true, applyWorksheetFormatting: true });
    const rows = []; let columns = []; let offset = 0;
    try {
      for (let p = 0; p < reader.pageCount; p++) {
        const page = await reader.getPageAsync(p);
        columns = page.columns;
        page.data.forEach((d, i) => { const row = { __tupleId: offset + i + 1 }; for (const c of columns) row[c.fieldName] = d[c.index]; rows.push(row); });
        offset += page.data.length;
      }
    } finally { await reader.releaseAsync().catch(() => {}); }
    return { rows, columns };
  }
  async function getEncodings () {
    const spec = await worksheet.getVisualSpecificationAsync();
    const map = {};
    if (spec.activeMarksSpecificationIndex < 0) return map;
    for (const enc of spec.marksSpecifications[spec.activeMarksSpecificationIndex].encodings) (map[enc.id] = map[enc.id] || []).push(enc.field);
    return map;
  }

  // ================================================================ model: rows → date (or category) × member × value
  // ---------------------------------------------------------------- standard: the Filters shelf as drop-downs (shared/std-kit.js)
  let SK_ENC = null; const SK_VIEW = (typeof view !== 'undefined') ? null : {};
  const SF = StdKit.filters({
    anchor: () => document.getElementById('chart'),
    cfg: () => cfg, view: () => (SK_VIEW || view),
    saveView: () => { try { if (typeof saveView === 'function') saveView(); } catch (er) { /* n/a */ } },
    authoring: () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (er) { return false; } },
    saveCfg: (next) => { saveConfig(next); },
    onChange: () => { if (lastData) { try { model = buildModel(lastData, SK_ENC); } catch (er) { model = { error: er.message }; } } render(); }
  });
  function buildModel (data, enc) { SK_ENC = enc; return buildModelCore(SF.prepare(data, enc), enc); }
  // the measures on Value, named once (the same field twice gets "(2)"); distinct counts / averages don't add up by default
  function measuresOf (enc) {
    const used = new Set();
    return (enc.value || []).map((f) => { const nm = cleanName(f.name); let n2 = nm; let c = 2; while (used.has(n2)) n2 = `${nm} (${c++})`; used.add(n2); return { name: n2, field: f, distinct: /^(CNTD|COUNTD|AVG|MEDIAN)\(/i.test(f.name) }; });
  }
  function orderedList (list) {
    const want = Array.isArray(cfg.measureOrder) ? cfg.measureOrder : [];
    return list.map((m, k) => ({ ...m, k })).sort((a, b) => { const pa = want.indexOf(a.name); const pb = want.indexOf(b.name); return (pa < 0 ? 1e6 + a.k : pa) - (pb < 0 ? 1e6 + b.k : pb); });
  }
  const adds = (m) => (cfg.measureAdds && cfg.measureAdds[m.name] !== undefined ? !!cfg.measureAdds[m.name] : !m.distinct);
  const switching = () => (view.measureMode || cfg.measureMode || 'switch') === 'switch';
  // the measure shown doesn't add up across days (distinct count, average): it stays at the level of the data
  function nonAdd () { if (!model || !model.measList) return false; const a = model.measList.find((m) => m.name === model.active); return !!a && !adds(a); }
  const mName = (n) => (cfg.measureNames && cfg.measureNames[n]) || n;
  function buildModelCore ({ rows, columns }, enc) {
    const dF = enc.date && enc.date[0]; const cF = enc.color && enc.color[0];
    let vFs = enc.value || []; let measList = null; let active = null;
    // several measures, switch: one at a time (buttons), built like a single measure so Color still splits it
    if (vFs.length > 1 && switching()) {
      measList = orderedList(measuresOf(enc));
      active = measList.find((m) => m.name === (view.measure || cfg.measure)) || measList[0];
      vFs = [active.field];
    }
    const vF = vFs[0];
    if (!dF || !vF) return { empty: true, need: [!dF && 'a <b>Date</b>', !vF && 'a <b>Value</b> (e.g. SUM(Total Amount))'].filter(Boolean) };
    if (!rows.length) return { empty: true, noData: true };
    const names = columns.map((c) => c.fieldName);
    const taken = new Set();
    const key = (f) => { if (!f) return null; const k = resolve(f.name, names.filter((n) => !taken.has(n))) || resolve(f.name, names); if (k) taken.add(k); return k; };
    const multi = vFs.length > 1; // several measures: they are the series (Color is not used)
    const dK = key(dF); const vK = key(vF); const cK = multi ? null : key(cF);
    const members = new Map(); let sample = null;
    const recs = [];
    let allDates = true;
    const units = {};
    if (multi) {
      const meas = []; const used = new Set();
      vFs.forEach((f, i) => { const k = i === 0 ? vK : key(f); if (!k) return; let nm = cleanName(f.name); let n2 = nm; let c = 2; while (used.has(n2)) n2 = `${nm} (${c++})`; used.add(n2); meas.push({ k, name: n2 }); });
      meas.forEach((m) => members.set(m.name, { name: m.name, seen: members.size }));
      const samples = {};
      rows.forEach((r) => {
        const t = parseDate(r[dK]); if (t === null) allDates = false;
        const label = formatted(r[dK]); const rk = String(r[dK] ? r[dK].value : '') + '\u001f';
        meas.forEach((m) => {
          const dv = r[m.k]; const v = toNumber(dv); if (v === null) return;
          if (dv.formattedValue && (!samples[m.name] || Math.abs(v) > Math.abs(samples[m.name].y))) samples[m.name] = { text: dv.formattedValue, y: v };
          recs.push({ t, label, member: m.name, v, tuple: r.__tupleIds || r.__tupleId, rowKey: rk });
        });
      });
      meas.forEach((m) => { const s0 = samples[m.name]; units[m.name] = detectUnit(s0 && s0.text, s0 && s0.y); });
      sample = samples[meas[0] && meas[0].name] || null;
    } else rows.forEach((r) => {
      const v = toNumber(r[vK]); if (v === null) return;
      const dv = r[vK]; if (dv.formattedValue && (!sample || Math.abs(v) > Math.abs(sample.y))) sample = { text: dv.formattedValue, y: v };
      const t = parseDate(r[dK]);
      if (t === null) allDates = false;
      const label = formatted(r[dK]);
      const mem = cK ? (formatted(r[cK]) || 'Null') : '';
      if (!members.has(mem)) members.set(mem, { name: mem, seen: members.size });
      recs.push({ t, label, member: mem, v, tuple: r.__tupleIds || r.__tupleId, rowKey: String(r[dK] ? r[dK].value : '') + '\u001f' + mem });
    });
    // the grain of the data: the finest step between dates (only for real dates)
    let native = 'day';
    if (allDates) {
      const ts = [...new Set(recs.map((x) => x.t))].sort((a, b) => a - b);
      const d = (t) => new Date(t);
      if (ts.every((t) => d(t).getUTCMonth() === 0 && d(t).getUTCDate() === 1) && ts.length > 0) native = 'year';
      else if (ts.every((t) => d(t).getUTCDate() === 1 && d(t).getUTCMonth() % 3 === 0) && hasGap(ts, 80)) native = 'quarter';
      else if (ts.every((t) => d(t).getUTCDate() === 1)) native = 'month';
      else if (hasGap(ts, 6.5) && new Set(ts.map((t) => d(t).getUTCDay())).size === 1) native = 'week';
    }
    const mList = [...members.values()];
    return { recs, members: mList, hasColor: !!cK || multi, multi, colorIgnored: multi && !!cF, units, isDate: allDates, native, unit: detectUnit(sample && sample.text, sample && sample.y), colorName: cF && !multi ? cleanName(cF.name) : '', valueName: multi ? (mList.length > 2 ? `${mList[0].name} + ${mList.length - 1} more` : mList.map((m) => m.name).join(' · ')) : active ? mName(active.name) : cleanName(vF.name), measList, active: active ? active.name : null };
  }
  function hasGap (ts, days) { for (let i = 1; i < ts.length; i++) if ((ts[i] - ts[i - 1]) / 864e5 < days) return false; return ts.length > 1; }
  // grains a viewer can pick: never finer than the data
  function grainsOffered () {
    const all = grainsAll();
    return nonAdd() ? all.filter((g) => g === model.native) : all;
  }
  function grainsAll () {
    if (!model.isDate) return [];
    const min = GRAINS.indexOf(model.native);
    return GRAINS.filter((g, i) => i >= min && (cfg.grains || GRAINS).includes(g));
  }
  function currentGrain () {
    if (!model.isDate) return null;
    const offered = grainsOffered();
    const want = view.grain || (cfg.grain === 'auto' ? model.native : cfg.grain);
    return offered.includes(want) ? want : (offered.includes(model.native) ? model.native : offered[0] || model.native);
  }
  const vType = () => view.type || cfg.chartType;
  const vMode = () => view.mode || cfg.mode;
  const vLabels = () => view.labels || cfg.labels;

  function periodStart (t, g) {
    const d = new Date(t); const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    if (g === 'year') return Date.UTC(y, 0, 1);
    if (g === 'quarter') return Date.UTC(y, Math.floor(m / 3) * 3, 1);
    if (g === 'month') return Date.UTC(y, m, 1);
    if (g === 'week') { const back = (d.getUTCDay() - (+cfg.weekStart || 0) + 7) % 7; return t - back * 864e5; }
    return t;
  }
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function periodLabel (t, g, oneYear) {
    if (cfg.dateFmt !== 'classic') return StdKit.periodText(t, g, cfg.dateFmt || 'dmy2');
    const d = new Date(t); const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    if (g === 'year') return String(y);
    if (g === 'quarter') return `Q${Math.floor(m / 3) + 1} ${y}`;
    if (g === 'month') return `${MON[m]} ${y}`;
    const dm = `${d.getUTCDate()} ${MON[m]}`;
    if (g === 'week') return 'Wk ' + dm + (oneYear ? '' : ` ${String(y).slice(2)}`);
    return dm + (oneYear ? '' : ` ${y}`);
  }
  // periods (in time order, or the sheet's order for text dates) with each member's value and marks
  function periods (memsArg) {
    const g = currentGrain();
    const map = new Map();
    const rb = rangeBounds();
    model.recs.forEach((r) => {
      if (rb && (r.t < rb.from || r.t > rb.to)) return; // outside the date range picked
      const k = model.isDate ? periodStart(r.t, g) : r.label;
      if (!map.has(k)) map.set(k, { key: k, t: model.isDate ? k : null, label: model.isDate ? null : r.label, seen: map.size, by: new Map() });
      const p = map.get(k);
      const cell = p.by.get(r.member) || { v: 0, tuples: [], rowKeys: [] };
      cell.v += r.v; cell.tuples.push(...[].concat(r.tuple)); cell.rowKeys.push(r.rowKey); p.by.set(r.member, cell);
    });
    const list = [...map.values()].sort((a, b) => (model.isDate ? a.t - b.t : a.seen - b.seen));
    if (model.isDate) {
      const oneYear = new Set(list.map((p) => new Date(p.t).getUTCFullYear())).size === 1;
      list.forEach((p) => { p.label = periodLabel(p.t, g, oneYear); });
    }
    // show values as
    const mems = memsArg || shownMems().map((m) => m.name);
    const grand = list.reduce((a, p) => a + [...p.by.entries()].reduce((x, [m, c]) => x + (isLine(m) ? 0 : c.v), 0), 0);
    const run = new Map(); const prev = new Map();
    list.forEach((p) => {
      p.raw = new Map(mems.map((m) => [m, p.by.has(m) ? p.by.get(m).v : 0]));
      p.total = [...p.raw.entries()].reduce((a, [m, b]) => a + (isLine(m) ? 0 : b), 0);
      p.y = new Map();
      mems.forEach((m) => {
        const v = p.raw.get(m);
        let y = v;
        if (cfg.showAs === 'pctPeriod') y = isLine(m) ? null : p.total ? v / p.total : 0;
        else if (cfg.showAs === 'pctTotal') y = grand ? v / grand : 0;
        else if (cfg.showAs === 'running') { y = (run.get(m) || 0) + v; run.set(m, y); } else if (cfg.showAs === 'diff') { y = prev.has(m) ? v - prev.get(m) : null; prev.set(m, v); }
        p.y.set(m, y);
      });
      p.yTotal = mems.reduce((a, m) => a + (isLine(m) ? 0 : (p.y.get(m) || 0)), 0);
    });
    return list;
  }
  const isPctValue = () => cfg.showAs === 'pctPeriod' || cfg.showAs === 'pctTotal';
  // several measures: the name shown, the role (stack / line) and the unit of each
  const disp = (m) => (model && model.multi && cfg.measureNames && cfg.measureNames[m]) || m;
  const isLine = (m) => !!(model && model.multi && cfg.measureRole && cfg.measureRole[m] === 'line' && model.members.some((x) => !(cfg.measureRole[x.name] === 'line')));
  const unitOf = (m) => (model && model.units && model.units[m]) || model.unit;
  function orderMeasures () {
    const want = Array.isArray(cfg.measureOrder) ? cfg.measureOrder : [];
    const pos = (m) => { const i = want.indexOf(m.name); return i < 0 ? 1e6 + m.seen : i; };
    model.members.sort((a, b) => pos(a) - pos(b));
  }
  // a member keeps its color when others are hidden or moved (several measures: by the order they came in)
  const memColor = (name, i) => { if (cfg.colors[name]) return cfg.colors[name]; if (model && model.members) { const m = model.members.find((x) => x.name === name); if (m) i = model.multi ? m.seen : model.members.indexOf(m); } return PALETTE[(i || 0) % PALETTE.length]; };
  // ---- legend: items left out for everyone (Format) and switched off by a click (viewer: this session; author: the start view)
  const excluded = (name) => model && model.hasColor && Array.isArray(cfg.hidden) && cfg.hidden.includes(name);
  function offSet () { return new Set(model && model.hasColor ? (Array.isArray(view.off) ? view.off : (cfg.legendOff || [])) : []); }
  function shownMems () { const off = offSet(); return model.members.filter((m) => !excluded(m.name) && !off.has(m.name)); }
  function legendItems () { return model.members.filter((m) => !excluded(m.name)); }
  function setOff (names) {
    const list = [...names];
    if (authoring()) { delete view.off; saveConfig({ ...cfg, legendOff: list }); } else view.off = list;
    try { sessionStorage.setItem(viewKey(), JSON.stringify(view)); } catch (er) { /* storage blocked */ }
    if (selected) { selected = null; sendSelection(); }
    render();
  }
  function onLegend (e) {
    if (!cfg.legendClick) return;
    const all = e.target.closest('[data-lgall]');
    if (all) { setOff(all.dataset.lgall === 'none' ? legendItems().map((m) => m.name) : []); return; }
    const it = e.target.closest('[data-lg]'); if (!it) return;
    const off = offSet(); const n = it.dataset.lg;
    if (off.has(n)) off.delete(n); else off.add(n);
    setOff(off);
  }
  // {Parameter name} → the parameter's current value
  function fillParams (txt) { const all = pbar ? pbar.all() : []; return String(txt || '').replace(/\{([^}]+)\}/g, (m, n) => { const p = all.find((x) => x.name.toLowerCase() === n.trim().toLowerCase()); return p && p.currentValue ? String(p.currentValue.formattedValue ?? p.currentValue.value) : m; }); }
  const fmtLab = (v, u) => (cfg.numbers === 'full' ? fmtFull(v, u) : fmtShort(v, u));

  // ================================================================ render
  let drawn = { w: 0, h: 0 }; let P = null; let drawCount = 0;
  function render () { renderCore(); try { SF.draw(); } catch (er) { console.warn(er); } }
  function renderCore () {
    hideTooltip(); applyStyle();
    const box = $('chart'); box.innerHTML = '';
    $('empty').hidden = true;
    if (!model) return;
    try { renderInner(box); } catch (e) { console.error(e); box.innerHTML = ''; showEmpty('<b>Could not draw the chart.</b><br>' + esc(e.message || String(e))); }
    drawn = { w: box.clientWidth, h: box.clientHeight };
    paintSelection();
  }
  function renderInner (box) {
    if (model.error) { chrome(false); return showEmpty('<b>Something went wrong.</b><br>' + esc(model.error)); }
    if (model.empty) {
      chrome(false);
      return showEmpty(model.noData ? '<b>No data</b> for the current filters.' : `Drag ${model.need.join(' and ')} onto the Marks card.<br><span style="color:var(--ink-3)">Optional: a dimension on <b>Color</b> to split the bars (like Tableau).</span>`);
    }
    if (model.multi) orderMeasures();
    P = periods();
    chrome(true);
    const W = box.clientWidth; const H = box.clientHeight;
    if (!P.length && rangeBounds()) return showEmpty(`<b>No data</b> in ${esc(rangeName(vRange()).toLowerCase())}.<br><span style="color:var(--ink-3)">Pick another range with the calendar button.</span>`);
    // everything switched off: the message goes inside the chart, so the legend stays clickable
    if (model.hasColor && !shownMems().length) { box.innerHTML = `<div class="tc-msg">${legendItems().length ? 'Everything is switched off.<br><span>Click an item in the legend, or <b>Show all</b>.</span>' : 'Every item is hidden in Format → Legend.'}</div>`; return; }
    if (W < 80 || H < 60 || !P.length) return;
    draw(box, W, H);
  }
  // title, viewer buttons, legend
  function chrome (on) {
    $('title').textContent = on && cfg.showTitle ? (cfg.title ? fillParams(cfg.title) : (model.valueName || '')) : '';
    $('subtitle').textContent = on && cfg.subtitle ? fillParams(cfg.subtitle) : '';
    const ctl = $('controls');
    if (!on) { ctl.innerHTML = ''; $('legend').hidden = true; $('legendBottom').hidden = true; return; }
    const seg = (name, cur, items) => `<span class="tc-seg" data-ctl="${name}">${items.map(([v, t, ic]) => `<button type="button" data-v="${v}" class="${v === cur ? 'on' : ''}" title="${esc(t)}">${ic || ''}${esc(t)}</button>`).join('')}</span>`;
    const I = {
      bar: '<svg viewBox="0 0 14 14"><rect x="1" y="6" width="3" height="7" fill="currentColor"/><rect x="5.5" y="2" width="3" height="11" fill="currentColor"/><rect x="10" y="4" width="3" height="9" fill="currentColor"/></svg>',
      line: '<svg viewBox="0 0 14 14"><path d="M1 11 L5 6 L8 8 L13 2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
      area: '<svg viewBox="0 0 14 14"><path d="M1 11 L5 6 L8 8 L13 2 L13 13 L1 13 Z" fill="currentColor" opacity=".75"/></svg>'
    };
    let html = '';
    const gs = grainsOffered();
    if (cfg.btnRange && model.isDate) {
      const rb = rangeBounds(); const r = vRange();
      html += `<span class="tc-seg"><button type="button" data-range-btn class="tc-range${r.kind !== 'all' ? ' on' : ''}" title="Date range"><svg viewBox="0 0 14 14"><rect x="1.5" y="2.5" width="11" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M1.5 5.5h11M4.5 1v3M9.5 1v3" stroke="currentColor" stroke-width="1.3"/></svg>${esc(rangeName(r))}${rb ? `<small>${esc(fmtDay(rb.from) + ' – ' + fmtDay(rb.to))}</small>` : ''}</button></span>`;
    }
    if (model.measList && cfg.btnMeasure !== false) html = seg('measure', model.active, model.measList.map((m) => [m.name, mName(m.name)])) + html;
    if (cfg.btnMeasureMode !== false && lastEnc && (lastEnc.value || []).length > 1) html = seg('mmode', switching() ? 'switch' : 'together', [['switch', 'One at a time'], ['together', 'Together']]) + html;
    const gAll = grainsAll();
    if (cfg.btnGrain && nonAdd() && gAll.length > 1) html += `<span class="tc-seg" data-ctl="grain" title="${esc(mName(model.active))} doesn't add up across days (a distinct count or an average), so it is shown by ${GRAIN_NAME[model.native].toLowerCase()}">${gAll.map((g) => `<button type="button" data-v="${g}" class="${g === currentGrain() ? 'on' : ''}" ${g === model.native ? '' : 'disabled'}>${esc(GRAIN_NAME[g])}</button>`).join('')}</span>`;
    else if (cfg.btnGrain && gs.length > 1) html += seg('grain', currentGrain(), gs.map((g) => [g, GRAIN_NAME[g]]));
    if (cfg.btnType) html += seg('type', vType(), [['bar', 'Bar', I.bar], ['line', 'Line', I.line], ['area', 'Area', I.area]]);
    if (cfg.btnMode && model.hasColor && model.members.length > 1) html += seg('mode', vMode(), [['stack', 'Stacked'], ['pct', '100%']]);
    if (cfg.btnLabels) html += seg('labels', vLabels(), model.hasColor ? [['both', 'Value + %'], ['value', 'Value'], ['pct', '%'], ['none', 'None']] : [['value', 'Labels'], ['none', 'None']]);
    ctl.innerHTML = html;
    $('header').hidden = !$('title').textContent && !$('subtitle').textContent && !html;
    drawLegend();
  }
  function legendPos () { return cfg.legendPos || (cfg.showLegend === false ? 'none' : 'top'); }
  function drawLegend () {
    const top = $('legend'); const bottom = $('legendBottom');
    top.hidden = true; bottom.hidden = true; top.innerHTML = ''; bottom.innerHTML = '';
    const pos = legendPos();
    if (pos === 'none' || !model.hasColor) return;
    const lg = pos === 'bottom' ? bottom : top;
    const items = legendItems(); const off = offSet();
    // values next to each item: the total in the date range, or the last period's value
    let vals = null;
    const lv = cfg.legendValues === 'total' && nonAdd() ? 'latest' : cfg.legendValues; // a distinct count can't be totalled
    if (lv === 'total' || lv === 'latest') {
      const PP = periods(items.map((m) => m.name)); vals = new Map();
      items.forEach((m) => { if (!PP.length) return; const v = lv === 'total' ? PP.reduce((a, p) => a + (p.raw.get(m.name) || 0), 0) : (PP[PP.length - 1].raw.get(m.name) ?? null); if (v !== null) vals.set(m.name, v); });
    }
    const click = cfg.legendClick;
    lg.classList.toggle('clickable', !!click);
    lg.innerHTML = items.map((m) => `<span class="tc-lg-i${off.has(m.name) ? ' off' : ''}" data-lg="${esc(m.name)}"${click ? ' title="Click to switch off / on"' : ''}><i${isLine(m.name) ? ' class="ln"' : ''} style="background:${memColor(m.name)}"></i>${esc(disp(m.name))}${vals && vals.has(m.name) ? ` <b>${esc(fmtLab(vals.get(m.name), unitOf(m.name)))}</b>` : ''}</span>`).join('') +
      (click && items.length >= 3 ? '<span class="sk-lgall"><button type="button" data-lgall="show">Show all</button> · <button type="button" data-lgall="none">Unselect all</button></span>' : '') +
      (model.colorIgnored ? '<span class="tc-lg-note">Color is not used with several measures</span>' : '');
    lg.hidden = false;
    if (vals) lg.title = lv === 'total' ? 'Values: total in the date range' : 'Values: the last period';
  }
  function onControl (e) {
    if (e.target.closest('[data-range-btn]')) { e.stopPropagation(); toggleRange(e.target.closest('[data-range-btn]')); return; }
    const b = e.target.closest('[data-v]'); const g = e.target.closest('[data-ctl]'); if (!b || !g) return;
    if (b.disabled) return;
    const k = g.dataset.ctl;
    if (k === 'mmode') view.measureMode = b.dataset.v; else view[k] = b.dataset.v;
    try { sessionStorage.setItem(viewKey(), JSON.stringify(view)); } catch (er) { /* storage blocked */ }
    saveStartView();
    if (k === 'grain') { selected = null; sendSelection(); }
    if (k === 'measure' || k === 'mmode') { if (selected) { selected = null; sendSelection(); } if (lastData) { try { model = buildModel(lastData, lastEnc); } catch (er) { model = { error: er.message }; } } }
    render();
  }

  // ---------------------------------------------------------------- date range: Last N days, MTD … or a calendar from – to
  const DAY = 864e5;
  const RANGES = [['all', 'All dates'], ['last7', 'Last 7 days'], ['last30', 'Last 30 days'], ['last90', 'Last 90 days'], ['mtd', 'Month to date'], ['lastMonth', 'Last month'], ['qtd', 'Quarter to date'], ['ytd', 'Year to date'], ['last12m', 'Last 12 months']];
  function vRange () {
    if (view.range && view.range.kind) return view.range;
    if (cfg.range === 'lastN') return { kind: 'lastN', n: +cfg.rangeN || 30 };
    if (cfg.range === 'custom') return { kind: 'custom', from: parseIso(cfg.rangeFrom), to: parseIso(cfg.rangeTo) };
    return { kind: cfg.range || 'all' };
  }
  // editing the dashboard (Tableau Desktop or web edit): the buttons you press also set the view everyone starts
  // with, so the published dashboard opens the way you left it (Last 30 days, Day, Stacked …)
  const authoring = () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (e) { return false; } };
  function saveStartView () {
    if (!authoring()) return;
    const r = vRange();
    const next = { ...cfg };
    if (view.grain) next.grain = view.grain;
    if (view.type) next.chartType = view.type;
    if (view.mode) next.mode = view.mode;
    if (view.labels) next.labels = view.labels;
    if (view.measure) next.measure = view.measure;
    if (view.measureMode) next.measureMode = view.measureMode;
    if (view.range) {
      next.range = r.kind;
      if (r.kind === 'lastN') next.rangeN = r.n;
      if (r.kind === 'custom') { next.rangeFrom = isoDay(r.from); next.rangeTo = isoDay(r.to); }
    }
    saveConfig(next);
  }
  function anchorT () {
    if (cfg.rangeAnchor === 'today') { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }
    let mx = -Infinity; model.recs.forEach((r) => { if (r.t !== null && r.t > mx) mx = r.t; }); return mx;
  }
  function rangeBounds () {
    if (!model || !model.isDate) return null;
    const r = vRange(); if (r.kind === 'all') return null;
    if (r.kind === 'custom') return r.from && r.to ? { from: Math.min(r.from, r.to), to: Math.max(r.from, r.to) } : null;
    const a = anchorT(); if (!Number.isFinite(a)) return null;
    const d = new Date(a); const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    const lastN = (n) => ({ from: a - (Math.max(1, n) - 1) * DAY, to: a });
    switch (r.kind) {
      case 'last7': return lastN(7);
      case 'last30': return lastN(30);
      case 'last90': return lastN(90);
      case 'lastN': return lastN(+r.n || 30);
      case 'mtd': return { from: Date.UTC(y, m, 1), to: a };
      case 'lastMonth': return { from: Date.UTC(y, m - 1, 1), to: Date.UTC(y, m, 1) - DAY };
      case 'qtd': return { from: Date.UTC(y, Math.floor(m / 3) * 3, 1), to: a };
      case 'ytd': return { from: Date.UTC(y, 0, 1), to: a };
      case 'last12m': return { from: Date.UTC(y, m - 11, 1), to: a };
      default: return null;
    }
  }
  function rangeName (r) {
    if (r.kind === 'lastN') return `Last ${r.n} days`;
    if (r.kind === 'custom') return 'Custom';
    return (RANGES.find((x) => x[0] === r.kind) || RANGES[0])[1];
  }
  const fmtDay = (t) => { const d = new Date(t); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
  const parseIso = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
  function setRange (r) {
    view.range = r;
    try { sessionStorage.setItem(viewKey(), JSON.stringify(view)); } catch (er) { /* storage blocked */ }
    saveStartView();
    selected = null; sendSelection(); render();
  }
  function closeRange () { const p = $('rangePop'); if (p) p.remove(); }
  function toggleRange (btn) {
    if ($('rangePop')) { closeRange(); return; }
    const r = vRange(); const rb = rangeBounds();
    let lo = Infinity; let hi = -Infinity; model.recs.forEach((x) => { if (x.t !== null) { lo = Math.min(lo, x.t); hi = Math.max(hi, x.t); } });
    const pop = document.createElement('div'); pop.id = 'rangePop'; pop.className = 'tc-pop';
    pop.innerHTML = `<div class="tc-pop-list">${RANGES.map(([k, t]) => `<button type="button" data-k="${k}" class="${r.kind === k ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>
      <div class="tc-pop-sec">Last
        <input type="number" id="rnN" min="1" max="3660" value="${r.kind === 'lastN' ? r.n : (+cfg.rangeN || 30)}"> days
        <button type="button" id="rnApplyN" class="tc-pop-go">Show</button></div>
      <div class="tc-pop-sec cal"><span>From</span><input type="date" id="rnFrom" value="${isoDay(rb ? rb.from : lo)}" min="${isoDay(lo)}" max="${isoDay(hi)}">
        <span>To</span><input type="date" id="rnTo" value="${isoDay(rb ? rb.to : hi)}" min="${isoDay(lo)}" max="${isoDay(hi)}">
        <button type="button" id="rnApplyC" class="tc-pop-go">Show</button></div>
      <div class="tc-pop-note">Data from ${esc(fmtDay(lo))} to ${esc(fmtDay(hi))}${cfg.rangeAnchor === 'today' ? ' · ranges end today' : ' · ranges end at the latest date'}</div>`;
    document.body.appendChild(pop);
    const b = btn.getBoundingClientRect();
    pop.style.top = (b.bottom + 4) + 'px';
    pop.style.left = Math.max(6, Math.min(innerWidth - pop.offsetWidth - 6, b.left)) + 'px';
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = e.target.closest('[data-k]'); if (k) { closeRange(); setRange({ kind: k.dataset.k }); return; }
      if (e.target.id === 'rnApplyN') { const n = Math.max(1, Math.min(3660, parseInt($('rnN').value, 10) || 30)); closeRange(); setRange({ kind: 'lastN', n }); return; }
      if (e.target.id === 'rnApplyC') { const f = parseIso($('rnFrom').value); const t = parseIso($('rnTo').value); if (f === null || t === null) return; closeRange(); setRange({ kind: 'custom', from: f, to: t }); }
    });
    pop.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target.id === 'rnN' ? $('rnApplyN') : $('rnApplyC')).click(); } if (e.key === 'Escape') closeRange(); });
  }

  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, a, p, t) => { const e = document.createElementNS(NS, tag); for (const k in a) if (a[k] !== undefined && a[k] !== null) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; if (p) p.appendChild(e); return e; };
  const ctx = document.createElement('canvas').getContext('2d');
  const FONTS = { system: '-apple-system, "Segoe UI", Roboto, Arial, sans-serif', tableau: '"Benton Sans", "Tableau Book", -apple-system, "Segoe UI", Arial, sans-serif', arial: 'Arial, Helvetica, sans-serif', helvetica: '"Helvetica Neue", Helvetica, Arial, sans-serif', segoe: '"Segoe UI", Tahoma, Arial, sans-serif', georgia: 'Georgia, "Times New Roman", serif' };
  const font = () => FONTS[cfg.fontFamily] || FONTS.system;
  const tw = (t, size, weight) => { ctx.font = `${weight || 400} ${size}px ${font()}`; return ctx.measureText(t).width; };
  function niceTicks (lo, hi, count) {
    if (hi === lo) hi = lo + 1;
    const span = hi - lo; const step0 = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(step0))); const err = step0 / mag;
    const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
    const a = Math.floor(lo / step) * step; const b = Math.ceil(hi / step) * step;
    const out = []; for (let v = a; v <= b + step / 2; v += step) out.push(+v.toFixed(10));
    return out;
  }
  function draw (box, W, H) {
    const type = vType(); const labs = vLabels();
    // several measures: 'line' ones are drawn on top, not stacked (and left out of 100%)
    const vis = shownMems().map((m) => m.name);
    const mems = vis.filter((m) => !isLine(m));
    const pct = vMode() === 'pct' && model.hasColor && mems.length > 1;
    const lineMems = pct ? [] : vis.filter(isLine);
    const n = P.length; const lab = +cfg.labelSize || 11; const ax = +cfg.axisSize || 11; const tot = +cfg.totalSize || 11;
    const lw = cfg.labelWeight || '600'; const totW = cfg.totalWeight || '700'; const axW = cfg.axisWeight || '400';
    const inkFor = (color) => (cfg.labelColorMode === 'custom' ? (cfg.labelColor || '#ffffff') : inkOn(color));
    const stacked = type !== 'line' || pct; // line: each member its own value (unless 100%)
    // y values to draw: stacked (positive up, negative down) or each line on its own
    const share = (p, m) => (p.yTotal ? (p.y.get(m) || 0) / p.yTotal : 0);
    const yOf = (p, m) => (pct ? share(p, m) : (p.y.get(m) ?? 0));
    let lo = 0; let hi = 0;
    P.forEach((p) => {
      if (stacked) { let pos = 0; let neg = 0; mems.forEach((m) => { const v = yOf(p, m) || 0; if (v >= 0) pos += v; else neg += v; }); hi = Math.max(hi, pos); lo = Math.min(lo, neg); } else mems.forEach((m) => { const v = yOf(p, m); if (v !== null) { hi = Math.max(hi, v); lo = Math.min(lo, v); } });
    });
    P.forEach((p) => lineMems.forEach((m) => { const v = p.y.get(m); if (v !== null && v !== undefined) { hi = Math.max(hi, v); lo = Math.min(lo, v); } }));
    if (pct) { lo = 0; hi = 1; }
    // reference lines widen the value axis so they always show
    const refs = pct ? [] : refValues(stacked, mems, yOf);
    refs.forEach((r) => { hi = Math.max(hi, r.value); lo = Math.min(lo, r.value); });
    const showTot = !pct && stacked && cfg.showTotal && type !== 'line' && model.hasColor && mems.length > 1;
    const ticks = pct ? (H < 200 ? [0, 0.5, 1] : H < 320 ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.2, 0.4, 0.6, 0.8, 1]) : niceTicks(lo, hi * (showTot ? 1.08 : 1.04), Math.max(2, Math.min(6, Math.floor(H / 60))));
    const tStep = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1;
    const fmtY = (v) => (pct || isPctValue() ? fmtPct(v, tStep * 100 < 1 ? 1 : 0) : axisNum(v, tStep));
    const yMin = ticks[0]; const yMax = ticks[ticks.length - 1];
    const L = cfg.showYAxis ? Math.max(...ticks.map((t) => tw(fmtY(t), ax, axW))) + 10 : 4; const R = 6; const T = showTot ? tot + 8 : 8;
    // x labels: thin out so they never overlap
    const labelsX = P.map((p) => p.label);
    const step = (W - L - R) / n;
    const maxLw = Math.max(...labelsX.map((t) => tw(t, ax, axW))) + 10;
    const every = Math.max(1, Math.ceil(maxLw / step));
    const B = ax + 12;
    const ih = H - T - B; const iw = W - L - R;
    const y = (v) => T + ih - ((v - yMin) / (yMax - yMin)) * ih;
    const cx = (i) => L + step * i + step / 2;
    const svg = el('svg', { width: W, height: H, class: 'tc-svg' }, box);
    if (cfg.gridlines || cfg.showYAxis) ticks.forEach((t) => {
      if (cfg.gridlines) el('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: t === 0 ? 'tc-zero' : 'tc-grid' }, svg);
      if (cfg.showYAxis) el('text', { x: L - 6, y: y(t) + ax / 3, 'text-anchor': 'end', 'font-size': ax, 'font-weight': axW, class: 'tc-axis' }, svg, fmtY(t));
    });
    let lastRight = -1e9;
    P.forEach((p, i) => {
      if (i % every) return;
      const wl = tw(p.label, ax, axW); const half = wl / 2; const anchor = cx(i) + half > W ? 'end' : cx(i) - half < 0 ? 'start' : 'middle';
      const left = anchor === 'end' ? W - 1 - wl : anchor === 'start' ? 1 : cx(i) - half;
      if (left < lastRight + 6) return; // would touch the label before
      lastRight = left + wl;
      el('text', { x: anchor === 'end' ? W - 1 : anchor === 'start' ? 1 : cx(i), y: H - 6, 'text-anchor': anchor, 'font-size': ax, 'font-weight': axW, class: 'tc-axis x' }, svg, p.label);
    });
    // labels never on top of each other (lines that come close)
    const placed = [];
    const free = (x, yy, w, h) => { const r = [x - w / 2, yy - h, x + w / 2, yy]; if (placed.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) return false; placed.push(r); return true; };
    const valTxt = (p, m) => { const v = p.y.get(m); return v === null || v === undefined ? '' : isPctValue() ? fmtPct(v, 1) : fmtLab(v, unitOf(m)); };
    const pctTxt = (p, m) => fmtPct(share(p, m), 2);
    const labelLines = (p, m) => (labs === 'both' ? [valTxt(p, m), pctTxt(p, m)] : labs === 'value' ? [valTxt(p, m)] : labs === 'pct' ? [pctTxt(p, m)] : []).filter(Boolean);
    // the same label, shorter (for narrow bars): 1,857.9M → 1,858M, 54.70% → 55%
    const valShort = (p, m) => { const v = p.y.get(m); return v === null || v === undefined ? '' : isPctValue() ? fmtPct(v, 0) : compactNum(v); };
    const pctShort = (p, m) => fmtPct(share(p, m), 0);
    const shortLines = (p, m) => (labs === 'both' ? [valShort(p, m), pctShort(p, m)] : labs === 'value' ? [valShort(p, m)] : labs === 'pct' ? [pctShort(p, m)] : []).filter(Boolean);
    // labels are collected first, then ONE style is chosen for the whole chart (as it is, shorter, a bit smaller,
    // or upright in narrow tall bars) so every bar looks the same; a label that still does not fit is left out
    const pendingIn = []; const pendingTop = [];
    const fitsH = (lines, fs, w, h, weight) => Math.max(...lines.map((t) => tw(t, fs, weight))) <= w - 4 && lines.length * (fs + 2) + 2 <= h;
    const fitsV = (lines, fs, w, h, weight) => tw(lines.join(' · '), fs, weight) <= h - 6 && fs + 2 <= w - 2;
    function chooseStyle (items, weight, allowRot, base) {
      if (!items.length) return null;
      const cands = [];
      for (let v = 0; v < 2; v++) for (let fs = base; fs >= Math.max(8, base - 3); fs--) cands.push({ v, fs, rot: false });
      if (allowRot) for (let v = 0; v < 2; v++) for (let fs = base; fs >= Math.max(8, base - 3); fs--) cands.push({ v, fs, rot: true });
      let best = null; let bestScore = 0;
      for (const c of cands) {
        const ok = items.filter((it) => { const L = it.variants[c.v] || it.variants[0]; return L.length && (c.rot ? fitsV : fitsH)(L, c.fs, it.w, it.h, weight); }).length / items.length;
        if (ok >= 0.9) return c;
        if (ok > bestScore + 0.05) { best = c; bestScore = ok; }
      }
      return best;
    }
    function flushLabels () {
      // inside the bars: one size for the whole chart (the largest at which the most labels fit); then each label
      // the best way it fits: as it is → shorter → value only → upright
      const ways = (it, fs) => {
        for (const L of it.variants) if (L.length && fitsH(L, fs, it.w, it.h, lw)) return { lines: L, fs, rot: false };
        for (const L of it.variants) if (L.length && fitsV(L, fs, it.w, it.h, lw)) return { lines: [L.join(' · ')], fs, rot: true };
        return null;
      };
      let bestFs = lab; let bestN = -1;
      for (let fs = lab; fs >= Math.max(7, lab - 4); fs--) { const nOk = pendingIn.filter((it) => ways(it, fs)).length; if (nOk > bestN) { bestN = nOk; bestFs = fs; } if (nOk === pendingIn.length) break; }
      // keep the labels alike: if most bars need the shorter form, use it everywhere (a bar that fits nothing shorter still gets its own)
      const need = pendingIn.map((it) => { const w = ways(it, bestFs); return w ? it.variants.findIndex((L) => L.length && (L === w.lines || L.join(' · ') === w.lines[0])) : -1; }).filter((v) => v >= 0).sort((x, y) => x - y);
      const vMin = need.length ? need[Math.floor(need.length / 2)] : 0;
      pendingIn.forEach((it) => { const sub = { ...it, variants: it.variants.slice(vMin).filter((L) => L.length) }; putLabel(ways(sub.variants.length ? sub : it, bestFs) || ways(it, bestFs), it.x, it.y, it.color, 'tc-lab'); });
      const t = chooseStyle(pendingTop, totW, false, tot);
      if (t) pendingTop.forEach((it) => { const L = it.variants[t.v] || it.variants[0]; if (L.length && fitsH(L, t.fs, it.w, it.h, totW)) putLabel({ lines: L, fs: t.fs, rot: false }, it.x, it.y(t.fs), cfg.totalColor || '#0b0b0b', 'tc-total', totW); else { const L2 = it.variants[1] || L; if (L2.length && fitsH(L2, t.fs, it.w, it.h, totW)) putLabel({ lines: L2, fs: t.fs, rot: false }, it.x, it.y(t.fs), cfg.totalColor || '#0b0b0b', 'tc-total', totW); } });
    }
    function putLabel (f, x, yMid, color, cls, weight) {
      if (!f) return;
      if (f.rot) { el('text', { x, y: yMid, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': f.fs, 'font-weight': weight || lw, fill: color, class: cls, transform: `rotate(-90 ${x} ${yMid})` }, svg, f.lines[0]); return; }
      f.lines.forEach((t, k) => el('text', { x, y: yMid + (k - (f.lines.length - 1) / 2) * (f.fs + 2) + f.fs / 3, 'text-anchor': 'middle', 'font-size': f.fs, 'font-weight': weight || lw, fill: color, class: cls }, svg, t));
    }
    const single = !model.hasColor || mems.length === 1;
    // measures drawn as a line on top (several measures, role 'line'); own hover targets on bars
    function drawLines (hover) {
      lineMems.forEach((m) => {
        const j = model.members.findIndex((x) => x.name === m); const color = memColor(m, j);
        const list = P.map((p, i) => { const v = p.y.get(m); return v === null || v === undefined ? null : { i, x: cx(i), y1: y(v), v }; });
        const ok = list.filter(Boolean); if (!ok.length) return;
        const d = cfg.lineSmooth ? smooth(ok.map((q) => [q.x, q.y1])) : 'M' + ok.map((q) => `${q.x},${q.y1}`).join(' L');
        el('path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 5, 'stroke-linejoin': 'round', opacity: 0.85 }, svg);
        el('path', { d, fill: 'none', stroke: color, 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', class: 'tc-oline' }, svg);
        ok.forEach((q) => {
          const p = P[q.i];
          const dot = el('circle', { cx: q.x, cy: q.y1, r: n <= 60 ? 3.4 : 2, fill: color, stroke: '#fff', 'stroke-width': 1.5, class: 'tc-odot' }, svg);
          if (hover) { pick(dot, p, [m]); dot.addEventListener('mousemove', (e) => showTip(e, p, m)); dot.addEventListener('mouseleave', hideTooltip); }
          if (labs !== 'none' && n <= 40 && !showTot) { const t = isPctValue() ? fmtPct(q.v, 1) : fmtLab(q.v, unitOf(m)); const w = tw(t, lab - 1, lw); if (w <= step * 1.6 && free(q.x, q.y1 - 8, w + 4, lab + 1)) el('text', { x: q.x, y: q.y1 - 8, 'text-anchor': 'middle', 'font-size': lab - 1, 'font-weight': lw, fill: color, class: 'tc-lab tc-olab' }, svg, t); }
        });
      });
    }

    if (type === 'bar') {
      const bw = Math.max(1, step * Math.min(0.95, Math.max(0.2, (+cfg.barWidth || 72) / 100)));
      const where = cfg.roundWhere || 'top';
      const rad = where === 'none' ? 0 : Math.max(0, Math.min(+cfg.cornerRadius >= 30 ? Infinity : (+cfg.cornerRadius || 0), bw / 2)); // 30 = fully round
      const defs = el('defs', {}, svg); const uid = 'tc' + (++drawCount);
      // the whole bar (all its segments) is cut to one rounded shape, so the rounding shows even when the top segment is thin
      const clipTo = (id, x, yTop, yBot, rt, rb) => { const cp = el('clipPath', { id }, defs); el('path', { d: roundRect(x, yTop, bw, yBot - yTop, rt, rb) }, cp); return `url(#${id})`; };
      P.forEach((p, i) => {
        let pos = 0; let neg = 0;
        const segs = mems.map((m, j) => { const v = yOf(p, m) || 0; const a = v >= 0 ? pos : neg; const b = a + v; if (v >= 0) pos = b; else neg = b; return { m, j, a, b, v }; }).filter((s) => s.v !== 0);
        const x0 = cx(i) - bw / 2;
        const gPos = el('g', rad && where !== 'segments' && pos > 0 ? { 'clip-path': clipTo(`${uid}p${i}`, x0, y(pos), y(0), rad, where === 'both' ? rad : 0) } : {}, svg);
        const gNeg = el('g', rad && where !== 'segments' && neg < 0 ? { 'clip-path': clipTo(`${uid}n${i}`, x0, y(0), y(neg), where === 'both' ? rad : 0, rad) } : {}, svg);
        segs.forEach((s) => {
          const x = cx(i) - bw / 2; const y1 = y(Math.max(s.a, s.b)); const y2 = y(Math.min(s.a, s.b)); const h = Math.max(0.5, y2 - y1);
          const color = memColor(s.m, s.j);
          // every segment its own rounded block (a thin gap between them), or plain inside the rounded bar shape
          const gap = where === 'segments' && rad && segs.length > 1 && h > 3 ? 1 : 0;
          const d = where === 'segments' && rad ? roundRect(x, y1 + gap / 2, bw, h - gap, rad, rad) : `M${x},${y1} h${bw} v${h} h${-bw} Z`;
          const node = el('path', { d, fill: color, class: 'tc-mark' }, s.v >= 0 ? gPos : gNeg);
          pick(node, p, [s.m]);
          node.addEventListener('mousemove', (e) => showTip(e, p, s.m)); node.addEventListener('mouseleave', hideTooltip);
          // labels inside the segment when they fit
          const lines = single ? (labs === 'none' ? [] : [valTxt(p, s.m)]) : labelLines(p, s.m);
          if (lines.length && !single) pendingIn.push({ variants: [lines, shortLines(p, s.m), labs === 'both' ? [valShort(p, s.m)] : []], w: bw, h, x: cx(i), y: (y1 + y2) / 2, color: inkFor(color) });
          // one series: the value above the bar
          if (single && lines.length) pendingTop.push({ variants: [lines, [valShort(p, s.m)]], w: step - 1, h: tot + 6, x: cx(i), y: (fs) => (s.v >= 0 ? y1 - 5 - fs / 3 : y2 + fs) });
        });
        if (showTot && pos > 0) pendingTop.push({ variants: [[isPctValue() ? fmtPct(p.yTotal, 1) : fmtLab(p.yTotal, model.unit)], [isPctValue() ? fmtPct(p.yTotal, 0) : compactNum(p.yTotal)]], w: step - 1, h: tot + 6, x: cx(i), y: (fs) => y(pos) - 5 - fs / 3 });
      });
      flushLabels();
      drawLines(true);
    } else {
      // line / area: one path per member
      const pts = mems.map((m, j) => {
        let acc = P.map(() => 0);
        if (stacked) { acc = P.map((p) => mems.slice(0, j).reduce((a, mm) => a + (yOf(p, mm) || 0), 0)); }
        return P.map((p, i) => { const v = yOf(p, m); return v === null ? null : { i, x: cx(i), y0: y(stacked ? acc[i] : 0), y1: y(stacked ? acc[i] + v : v), v }; });
      });
      const path = (list, key) => { const ok = list.filter(Boolean); if (!ok.length) return ''; return cfg.lineSmooth ? smooth(ok.map((q) => [q.x, q[key]])) : 'M' + ok.map((q) => `${q.x},${q[key]}`).join(' L'); };
      mems.forEach((m, j) => {
        const color = memColor(m, j); const list = pts[j];
        if (type === 'area') {
          const ok = list.filter(Boolean); if (!ok.length) return;
          const top = path(list, 'y1'); const base = cfg.lineSmooth ? smooth(ok.slice().reverse().map((q) => [q.x, q.y0])).replace(/^M/, 'L') : 'L' + ok.slice().reverse().map((q) => `${q.x},${q.y0}`).join(' L');
          el('path', { d: top + ' ' + base + ' Z', fill: color, opacity: 0.85, class: 'tc-area' }, svg);
          el('path', { d: top, fill: 'none', stroke: '#fff', 'stroke-width': 1, opacity: 0.8 }, svg);
        } else el('path', { d: path(list, 'y1'), fill: 'none', stroke: color, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
        if (type === 'line' && cfg.markers && n <= 60) list.forEach((q) => { if (q) el('circle', { cx: q.x, cy: q.y1, r: 3, fill: color }, svg); });
        // labels: on the line (value or %), inside the area band when it fits
        if (labs !== 'none' && n <= 40) list.forEach((q) => {
          if (!q) return; const p = P[q.i];
          if (type === 'line') { const t = labs === 'pct' && !single ? pctTxt(p, m) : valTxt(p, m); if (tw(t, lab - 1, lw) <= step * 1.6 && free(q.x, q.y1 - 7, tw(t, lab - 1, lw) + 4, lab + 1)) el('text', { x: q.x, y: q.y1 - 7, 'text-anchor': 'middle', 'font-size': lab - 1, 'font-weight': lw, fill: cfg.labelColorMode === 'custom' ? cfg.labelColor : color, class: 'tc-lab' }, svg, t); } else {
            const lines = single ? [valTxt(p, m)] : labelLines(p, m); const h = q.y0 - q.y1;
            if (lines.length) pendingIn.push({ variants: [lines, single ? [valShort(p, m)] : shortLines(p, m)], w: step, h, x: q.x, y: (q.y0 + q.y1) / 2, color: inkFor(color) });
          }
        });
      });
      flushLabels();
      if (type === 'area' && showTot) P.forEach((p, i) => { const tot = mems.reduce((a, m) => a + Math.max(0, yOf(p, m) || 0), 0); const t = fmtLab(p.yTotal, model.unit); if (n <= 40 && tw(t, +cfg.totalSize || 11, totW) <= step + 4) el('text', { x: cx(i), y: y(tot) - 5, 'text-anchor': 'middle', 'font-size': +cfg.totalSize || 11, 'font-weight': totW, fill: cfg.totalColor || '#0b0b0b', class: 'tc-total' }, svg, t); });
      drawLines(false);
      // one hover / click target per period
      const guide = el('line', { y1: T, y2: T + ih, class: 'tc-guide', display: 'none' }, svg);
      P.forEach((p, i) => {
        const hit = el('rect', { x: L + step * i, y: T, width: step, height: ih, fill: 'transparent', class: 'tc-hit' }, svg);
        pick(hit, p, mems.concat(lineMems));
        hit.addEventListener('mousemove', (e) => { guide.setAttribute('x1', cx(i)); guide.setAttribute('x2', cx(i)); guide.removeAttribute('display'); showTip(e, p); });
        hit.addEventListener('mouseleave', () => { guide.setAttribute('display', 'none'); hideTooltip(); });
      });
    }
    drawRefs(svg, refs, { L, R, W, y, fmtY, ax });
  }
  // ---- reference lines (Format → Reference lines): a fixed number, a calculation over the periods shown, or a parameter
  const REF_CALC = { avg: 'Average', median: 'Median', min: 'Minimum', max: 'Maximum' };
  function parseFixed (s) {
    const t = String(s ?? '').trim().replace(/,/g, ''); if (!t) return null;
    const m = t.match(/^(-?[\d.]+)\s*([kmb%]|mn|bn)?$/i); if (!m) return null;
    const v = parseFloat(m[1]); if (!Number.isFinite(v)) return null;
    const u = (m[2] || '').toLowerCase();
    return u === '%' ? v / 100 : u === 'k' ? v * 1e3 : (u === 'm' || u === 'mn') ? v * 1e6 : (u === 'b' || u === 'bn') ? v * 1e9 : v;
  }
  function refValues (stacked, mems, yOf) {
    if (!Array.isArray(cfg.refLines) || !cfg.refLines.length || !P || !P.length) return [];
    const out = [];
    // the values a calculation runs over: each period's total (stacked or one series), else every line's points
    const ys = (stacked || mems.length <= 1 ? P.map((p) => mems.reduce((a, m) => a + (yOf(p, m) || 0), 0)) : [].concat(...P.map((p) => mems.map((m) => yOf(p, m)).filter((v) => v !== null && v !== undefined)))).filter(Number.isFinite).sort((a, b) => a - b);
    for (const d of cfg.refLines) {
      let value = null; let auto = '';
      if (d.source === 'fixed') { value = parseFixed(d.value); auto = 'Target'; } else if (d.source === 'param') {
        const p = (pbar ? pbar.all() : []).find((x) => x.name === d.param);
        if (p && p.currentValue) { value = toNumber(p.currentValue); auto = p.name; }
      } else if (ys.length) {
        const k = d.calc || 'avg';
        value = k === 'median' ? (ys.length % 2 ? ys[(ys.length - 1) / 2] : (ys[ys.length / 2 - 1] + ys[ys.length / 2]) / 2) : k === 'min' ? ys[0] : k === 'max' ? ys[ys.length - 1] : ys.reduce((a, b) => a + b, 0) / ys.length;
        auto = REF_CALC[k] || 'Average';
      }
      if (value === null || !Number.isFinite(value)) continue;
      const num = isPctValue() ? fmtPct(value, 1) : fmtLab(value, model.unit);
      const label = d.label ? (d.label.includes('{value}') ? d.label.replace('{value}', num) : d.label) : `${auto} ${num}`;
      out.push({ def: d, value, label });
    }
    return out;
  }
  function drawRefs (svg, refs, { L, R, W, y, ax }) {
    if (!refs.length) return;
    const g = el('g', { class: 'tc-refs' }, svg);
    const dash = (st, w) => (st === 'solid' ? null : st === 'dotted' ? `${w} ${w * 2}` : `${w * 4} ${w * 3}`);
    refs.forEach((r) => {
      const d = r.def; const w = +d.width || 1.5; const c = d.color || '#52514e'; const yy = y(r.value);
      el('line', { x1: L, x2: W - R, y1: yy, y2: yy, stroke: c, 'stroke-width': w, 'stroke-dasharray': dash(d.style || 'dashed', w) }, g);
      if (d.labelPos === 'none') return;
      const fs = Math.max(9, (+cfg.axisSize || 11) - 1); const left = d.labelPos === 'left';
      const x = left ? L + 4 : W - R - 4; const ty = yy - 4;
      const bg = el('text', { x, y: ty, 'text-anchor': left ? 'start' : 'end', 'font-size': fs, 'font-weight': 600, stroke: 'var(--halo)', 'stroke-width': 3, 'stroke-linejoin': 'round', fill: 'none' }, g, r.label); void bg;
      el('text', { x, y: ty, 'text-anchor': left ? 'start' : 'end', 'font-size': fs, 'font-weight': 600, fill: c }, g, r.label);
    });
  }
  // a rectangle with its own top and bottom corner radius (each capped so the shape stays valid)
  function roundRect (x, y, w, h, rt, rb) {
    h = Math.max(0, h); rt = Math.max(0, Math.min(rt, w / 2, rb ? h / 2 : h)); rb = Math.max(0, Math.min(rb, w / 2, rt ? h / 2 : h));
    return `M${x},${y + rt} Q${x},${y} ${x + rt},${y} L${x + w - rt},${y} Q${x + w},${y} ${x + w},${y + rt} L${x + w},${y + h - rb} Q${x + w},${y + h} ${x + w - rb},${y + h} L${x + rb},${y + h} Q${x},${y + h} ${x},${y + h - rb} Z`;
  }
  // Catmull-Rom → cubic Bézier through the points
  function smooth (pts) {
    if (pts.length < 3) return 'M' + pts.map((p) => p.join(',')).join(' L');
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]; const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
    }
    return d;
  }
  function inkOn (hex) { const c = String(hex).replace('#', ''); if (c.length < 6) return '#0b0b0b'; const r = parseInt(c.slice(0, 2), 16); const g = parseInt(c.slice(2, 4), 16); const b = parseInt(c.slice(4, 6), 16); return (0.299 * r + 0.587 * g + 0.114 * b) < 150 ? '#ffffff' : '#0b0b0b'; }

  function showTip (e, p, focus) {
    const all = shownMems().map((m) => m.name); const mems = all.filter((m) => !isLine(m)); const lines = all.filter(isLine);
    const showAsName = { value: '', pctPeriod: '% of period', pctTotal: '% of total', running: 'Running total', diff: 'Change vs previous' }[cfg.showAs];
    let html = `<div class="tc-tt-head">${esc(p.label)}</div>`;
    html += mems.filter((m) => p.raw.get(m) !== 0 || p.by.has(m)).map((m, j) => {
      const i = model.members.findIndex((x) => x.name === m);
      const v = p.raw.get(m); const sh = p.total ? v / p.total : null;
      const extra = showAsName ? ` · ${showAsName} ${isPctValue() ? fmtPct(p.y.get(m), 1) : fmtShort(p.y.get(m), unitOf(m))}` : '';
      return `<div class="tc-tt-row${m === focus ? ' hl' : ''}"><span>${model.hasColor ? `<i style="background:${memColor(m, i)}"></i>${esc(disp(m))}` : esc(model.valueName)}</span><b>${esc(fmtFull(v, unitOf(m)))}${model.hasColor && mems.length > 1 ? ' · ' + fmtPct(sh, 2) : ''}${esc(extra)}</b></div>`;
    }).join('');
    if (model.hasColor && mems.length > 1) html += `<div class="tc-tt-row tot"><span>Total</span><b>${esc(fmtFull(p.total, model.unit))}</b></div>`;
    html += lines.filter((m) => p.by.has(m)).map((m) => { const i = model.members.findIndex((x) => x.name === m); return `<div class="tc-tt-row${m === focus ? ' hl' : ''}"><span><i class="ln" style="background:${memColor(m, i)}"></i>${esc(disp(m))}</span><b>${esc(fmtFull(p.raw.get(m), unitOf(m)))}</b></div>`; }).join('');
    const tt = $('tooltip'); tt.innerHTML = html; tt.className = 'tc-tooltip' + tipClass(); tt.hidden = false;
    const b = tt.getBoundingClientRect();
    let x = e.clientX + 14; let yy = e.clientY + 14;
    if (x + b.width > innerWidth - 4) x = e.clientX - b.width - 14;
    if (yy + b.height > innerHeight - 4) yy = Math.max(4, e.clientY - b.height - 14);
    tt.style.left = Math.max(4, x) + 'px'; tt.style.top = yy + 'px';
  }

  // ================================================================ click to filter the dashboard
  // a mark = the rows of one period (× member). Works with one dashboard-wide filter action (this sheet included).
  let selected = null; // Set of row keys (date value × member)
  let liveModel = null; let sentKeys = new Set(); let selecting = Promise.resolve(); let selPending = null; let awaitingFull = 0;
  function pick (node, p, mems) {
    const keys = [].concat(...mems.map((m) => (p.by.get(m) || { rowKeys: [] }).rowKeys));
    node.setAttribute('data-pick', keys.join('\u001e'));
    node.addEventListener('click', (e) => { e.stopPropagation(); select(keys, e); });
  }
  function select (keys, e) {
    if (!keys.length) return;
    const ks = new Set(keys);
    const same = selected && selected.size === ks.size && keys.every((k) => selected.has(k));
    if ((e.ctrlKey || e.metaKey) && selected) { const next = new Set(selected); const allIn = keys.every((k) => next.has(k)); keys.forEach((k) => (allIn ? next.delete(k) : next.add(k))); selected = next.size ? next : null; } else selected = same ? null : ks;
    hideTooltip(); paintSelection(); sendSelection({ pageX: e.pageX, pageY: e.pageY });
  }
  function paintSelection () {
    const box = $('chart'); box.classList.toggle('has-sel', !!selected);
    box.querySelectorAll('[data-pick]').forEach((n) => { const ks = n.getAttribute('data-pick').split('\u001e'); n.classList.toggle('picked', !!selected && ks.length > 0 && ks.every((k) => selected.has(k))); });
  }
  function isSelfFilter (m2) {
    if (!selected || !model || !model.recs || !m2 || !m2.recs) return false;
    const now = m2.recs.map((r) => r.rowKey);
    if (!now.length || now.length >= model.recs.length) return false;
    return now.every((k) => selected.has(k) || sentKeys.has(k));
  }
  function doSelect (ids, ev) {
    if (ids.length && selected) sentKeys = liveModel ? new Set([...sentKeys, ...selected]) : new Set(selected);
    const p = worksheet.selectTuplesAsync(ids, tableau.SelectOptions.Simple, { tooltipAnchorPoint: { x: ev ? ev.pageX : 0, y: ev ? ev.pageY : 0 } }).catch((er) => console.warn('Could not select', er));
    selecting = Promise.race([p, new Promise((res) => setTimeout(res, 8000))]);
  }
  function sendSelection (ev) {
    selfSelectAt = Date.now();
    if (loading) { selPending = ev || {}; return; }
    if (!selected) { doSelect([], ev); return; }
    const src = liveModel || model;
    const byKey = new Map(); src.recs.forEach((r) => { (byKey.get(r.rowKey) || byKey.set(r.rowKey, []).get(r.rowKey)).push(...[].concat(r.tuple)); });
    if (liveModel && ![...selected].every((k) => byKey.has(k))) { selPending = ev || {}; awaitingFull = Date.now(); doSelect([], null); setTimeout(refresh, 3000); setTimeout(refresh, 8000); return; }
    doSelect([].concat(...[...selected].map((k) => byKey.get(k) || [])), ev);
  }

  // ================================================================ numbers
  function fmtPct (p, d) { if (p === null || p === undefined || !Number.isFinite(p)) return '–'; return (p * 100).toFixed(d ?? 1) + '%'; }
  const nf = (d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  // a number in as few characters as possible (narrow bars): 1,857.9M → 1,858M, 123,456 → 123K
  function compactNum (v) {
    const u = model.unit || {};
    if (!Number.isFinite(v)) return '–';
    if (u.pct) return fmtPct(v, 0);
    const neg = v < 0; const n = Math.abs(v);
    let body;
    if (u.scale > 1) { const q = n / u.scale; body = (q >= 10 ? nf(0).format(q) : nf(1).format(q)) + u.suffix; } else body = n >= 1e9 ? nf(n >= 1e10 ? 0 : 1).format(n / 1e9) + 'B' : n >= 1e6 ? nf(n >= 1e7 ? 0 : 1).format(n / 1e6) + 'M' : n >= 1e3 ? nf(n >= 1e4 ? 0 : 1).format(n / 1e3) + 'K' : nf(0).format(n);
    return (neg ? '−' : '') + (u.prefix || '') + body;
  }
  // axis numbers: in Tableau's display unit (e.g. M), only the decimals the tick step needs
  function axisNum (v, step) {
    const u = model.unit || {};
    if (u.pct) return fmtPct(v, 0);
    if (u.scale > 1) { const q = v / u.scale; const st = step / u.scale; const d = st >= 1 ? 0 : st >= 0.1 ? 1 : 2; return (v < 0 ? '−' : '') + (u.prefix || '') + nf(d).format(Math.abs(q)) + u.suffix; }
    return fmtShort(v, u);
  }
  function fmtFull (v, u) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    const neg = v < 0; const n = Math.abs(v); u = u || {};
    let body;
    if (u.pct) body = nf(Math.max(1, u.decimals || 0)).format(n * 100) + '%';
    else if (u.scale > 1) { const q = n / u.scale; body = nf(Math.max(u.decimals || 0, 1)).format(q) + u.suffix; } else body = nf(n % 1 ? Math.min(2, Math.max(1, u.decimals || 0)) : 0).format(n) + (u.suffix || '');
    return (neg ? '−' : '') + (u.prefix || '') + body;
  }
  function fmtShort (v, u) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    u = u || {};
    if (u.pct || u.scale > 1) return fmtFull(v, u);
    const neg = v < 0; const n = Math.abs(v);
    const sc = (div, s) => { const q = n / div; return nf(q < 10 ? 2 : q < 100 ? 1 : 0).format(q) + s; };
    const body = n >= 1e9 ? sc(1e9, 'B') : n >= 1e6 ? sc(1e6, 'M') : n >= 1e4 ? sc(1e3, 'K') : nf(n % 1 ? 1 : 0).format(n);
    return (neg ? '−' : '') + (u.prefix || '') + body;
  }

  // ================================================================ chrome + settings
  function applyStyle () {
    const r = document.documentElement.style;
    r.setProperty('--surface', cfg.background === 'white' ? '#ffffff' : cfg.background === 'custom' ? (cfg.bgColor || '#ffffff') : 'transparent');
    r.setProperty('--title-size', (+cfg.titleSize || 15) + 'px');
    r.setProperty('--font', font()); r.setProperty('--title-weight', cfg.titleWeight || '700'); r.setProperty('--title-color', cfg.titleColor || '#0b0b0b');
    r.setProperty('--axis-color', cfg.axisColor || '#898781');
    r.setProperty('--legend-size', (+cfg.legendSize || 11) + 'px'); r.setProperty('--legend-color', cfg.legendColor || '#52514e');
    r.setProperty('--subtitle-size', (+cfg.subtitleSize || 11) + 'px'); r.setProperty('--subtitle-color', cfg.subtitleColor || '#898781');
    r.setProperty('--tip-bg', cfg.tipStyle === 'custom' ? (cfg.tipBg || '#ffffff') : cfg.tipStyle === 'dark' ? '#101114' : '#ffffff');
    const bg = cfg.background === 'white' ? '#ffffff' : cfg.background === 'custom' ? (cfg.bgColor || '#ffffff') : 'rgba(255,255,255,.85)'; r.setProperty('--halo', bg);
  }
  function hideTooltip () { const t = $('tooltip'); if (t) t.hidden = true; }
  function tipClass () {
    if (cfg.tipStyle === 'dark') return ' dark';
    if (cfg.tipStyle !== 'custom') return '';
    const c = String(cfg.tipBg || '#ffffff').replace('#', ''); if (c.length < 6) return '';
    const lum = (0.299 * parseInt(c.slice(0, 2), 16) + 0.587 * parseInt(c.slice(2, 4), 16) + 0.114 * parseInt(c.slice(4, 6), 16)) / 255;
    return lum < 0.55 ? ' dark' : '';
  }
  function showEmpty (html) { const e = $('empty'); e.innerHTML = `<div>${html}</div>`; e.hidden = false; }
  function loadSettings () {
    let saved = {};
    try { const raw = tableau.extensions.settings.get('config'); if (raw) saved = JSON.parse(raw); } catch (e) { /* none */ }
    if (saved.corners && saved.cornerRadius === undefined) { saved.cornerRadius = { square: 0, slight: 3, rounded: 8, pill: 99 }[saved.corners] ?? 6; if (saved.corners === 'square') saved.roundWhere = 'none'; }
    if (saved.showLegend === false && saved.legendPos === undefined) saved.legendPos = 'none'; // before 1.6.0: one Legend checkbox
    if (saved.measureMode === undefined && saved.measureRole && Object.keys(saved.measureRole).length) saved.measureMode = 'together'; // 1.4–1.6: measures drawn together
    if (!saved.measureAdds || typeof saved.measureAdds !== 'object') saved.measureAdds = {};
    cfg = { ...DEFAULTS, ...saved }; cfg.colors = cfg.colors || {};
    ['hidden', 'legendOff', 'refLines'].forEach((k) => { cfg[k] = Array.isArray(cfg[k]) ? cfg[k] : []; });
    ['paramStyle', 'paramLabel'].forEach((k) => { cfg[k] = cfg[k] && typeof cfg[k] === 'object' ? cfg[k] : {}; }); ['measureNames', 'measureRole'].forEach((k) => { cfg[k] = cfg[k] && typeof cfg[k] === 'object' ? cfg[k] : {}; }); cfg.grains = Array.isArray(cfg.grains) ? cfg.grains : GRAINS.slice();
  }
  async function openFormatDialog () {
    const url = new URL('format.html' + window.location.search, window.location.href).href;
    const prm = pbar ? pbar.all() : [];
    const c2 = model && model.members ? { members: model.members.map((m, i) => ({ name: m.name, color: memColor(m.name, i) })), isDate: model.isDate, native: model.native, hasColor: model.hasColor, multi: !!model.multi, colorIgnored: !!model.colorIgnored } : { members: [] };
    c2.paramList = pbar ? pbar.list() : [];
    c2.measures = lastEnc ? measuresOf(lastEnc).map((m) => ({ name: m.name, distinct: m.distinct })) : [];
    c2.numParams = prm.filter((p) => /int|float|real|number|double/i.test(String(p.dataType || ''))).map((p) => p.name);
    try { await tableau.extensions.ui.displayDialogAsync(url, JSON.stringify({ ctx: c2, defaults: DEFAULTS }), { width: 540, height: 720 }); } catch (e) { if (!(tableau.ErrorCodes && e.errorCode === tableau.ErrorCodes.DialogClosedByUser)) console.error(e); }
    settingsChanged();
  }

  // ================================================================ helpers
  function parseDate (dv) {
    if (!dv) return null;
    const nv = dv.nativeValue;
    if (nv === null || nv === undefined || nv === '%null%') return null;
    if (nv instanceof Date && !isNaN(nv)) return Date.UTC(nv.getUTCFullYear(), nv.getUTCMonth(), nv.getUTCDate());
    const s = typeof dv.value === 'string' ? dv.value : '';
    const mm = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return mm ? Date.UTC(+mm[1], +mm[2] - 1, +mm[3]) : null;
  }
  function toNumber (dv) { if (!dv) return null; const v = typeof dv.nativeValue === 'number' ? dv.nativeValue : (dv.nativeValue === null ? NaN : Number(dv.value)); return Number.isFinite(v) ? v : null; }
  const formatted = (dv) => { if (!dv || dv.nativeValue === null || dv.value === '%null%') return ''; return String(dv.formattedValue ?? dv.value ?? ''); };
  function resolve (name, names) {
    if (names.includes(name)) return name;
    const lc = String(name).toLowerCase(); const cn = cleanName(name).toLowerCase();
    return names.find((n) => n.toLowerCase() === lc) || names.find((n) => cleanName(n).toLowerCase() === cn) || names.find((n) => n.toLowerCase().includes(cn)) || null;
  }
  const cleanName = (n) => String(n || '').replace(/^(SUM|AVG|MIN|MAX|CNT|CNTD|COUNT|COUNTD|MEDIAN|ATTR|AGG|YEAR|QUARTER|MONTH|WEEK|DAY|MDY)\((.*)\)$/i, '$2');
  function detectUnit (sample, value) {
    if (!sample) return { prefix: '', suffix: '', pct: false, scale: 1, decimals: 0 };
    const s = String(sample).trim();
    const prefix = (s.match(/^[^\d\-−(.]*/) || [''])[0]; const suffix = (s.match(/[^\d.,)]*$/) || [''])[0];
    const pct = /%\s*$/.test(s);
    const num = (s.match(/\d[\d,]*(\.\d+)?/) || [''])[0]; const shown = parseFloat(num.replace(/,/g, ''));
    let scale = 1;
    if (!pct && Number.isFinite(value) && value !== 0 && shown > 0) {
      const r = Math.log10(Math.abs(value) / shown);
      const best = [0, 3, 6, 9, 12].reduce((a, e) => (Math.abs(r - e) < Math.abs(r - a) ? e : a), 0);
      if (Math.abs(r - best) < 0.3) scale = Math.pow(10, best);
    }
    const dm = num.match(/\.(\d+)$/);
    return { prefix, suffix, pct, scale, decimals: dm ? dm[1].length : 0 };
  }
  function esc (s) { return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
  function debounce (fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  { const v = document.querySelector('meta[name="ext-version"]'); console.log('[' + document.title + '] version', v ? v.content : '?'); }
  init();
})();
