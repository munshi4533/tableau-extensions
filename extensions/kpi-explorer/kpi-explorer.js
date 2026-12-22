/* KPI Explorer – Tableau Viz Extension
 * Every measure on the KPIs shelf becomes a KPI in a grouped, searchable list (latest value + growth).
 * Layout "list" (B): the list on the left, one big trend chart for the KPI picked on the right
 *   (in a narrow zone the list opens from the KPI name, like a dropdown).
 * Layout "catalog" (C): every KPI as a tile with a small trend, by group; click a tile for its big chart.
 * Each KPI rolls up over week / month / quarter / year its own way (Sum, Average, Last, First, Min, Max;
 * distinct counts only at the sheet's own date level). Formula KPIs (e.g. [Spend] / [Transactions]) are
 * worked out per period. Viewer buttons: date range, Day / Week / Month / Quarter / Year, Bar / Line / Area,
 * Value / Growth % / % vs first, Compare with another KPI. Click a bar to filter the dashboard.
 */
/* global tableau, ExtMenu */
'use strict';

(function () {
  const GRAINS = ['day', 'week', 'month', 'quarter', 'year'];
  const GRAIN_NAME = { day: 'Day', week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' };
  const AGGS = [['sum', 'Sum'], ['avg', 'Average'], ['last', 'Last'], ['first', 'First'], ['min', 'Min'], ['max', 'Max'], ['distinct', 'Distinct count']];
  const AGG_NAME = Object.fromEntries(AGGS);
  const DEFAULTS = {
    dateFmt: 'dmy2', // how dates read: DD-MMM-YY by default (shared/std-kit.js), "classic" = the old 16 Dec 2026
    title: '', showTitle: false,
    layout: 'list', // list (B: list + one chart) | catalog (C: tiles)
    startKpi: '', // KPI id the chart opens with ('' = the first one)
    chartType: 'bar', // bar | line | area
    showAs: 'value', // value | growth (vs previous period) | index (% change from the first period)
    grain: 'month', // auto (as on the sheet) | day | week | month | quarter | year
    weekStart: 0,
    range: 'last12m', rangeN: 30, rangeAnchor: 'data', rangeFrom: '', rangeTo: '',
    skipPartial: true, // leave out a period that is not complete yet (first / last)
    showStats: true, showLabels: true, allowCompare: true, showDesc: true,
    look: 'premium', // premium (light hero number, soft buttons, stats strip, gradient chart, dark tooltip) | classic
    labelMode: 'key', // key (first, peak, last) | all
    listValues: true, // value + growth next to each KPI in the list
    groupsOpen: 'all', // all | picked (only the group of the KPI picked)
    listWidth: 280,
    tileWidth: 190,
    btnRange: true, btnGrain: true, btnType: true, btnShow: true, btnAgg: true, btnBig: true,
    bigValue: 'latest', // latest (the latest period) | range (the whole date range: total, average … by the KPI's roll-up)
    grains: ['day', 'week', 'month', 'quarter', 'year'],
    kpis: {}, // KPI id -> { name, group, agg, down, hidden, desc, prefix, suffix }
    order: [], // KPI ids in Format order (new KPIs follow)
    formulas: [], // { id, name, group, expr, format: number | pct | dec, decimals, prefix, suffix, down, hidden, desc }
    defaultGroup: 'KPIs',
    autoGroup: true, // groups from the KPI names when a KPI has none (Format or "Group | Name")
    fontFamily: 'system', titleSize: 15, nameSize: 17, bigSize: 28, labelSize: 11, axisSize: 11,
    accent: '#2a78d6', compareColor: '#f28e2b', upColor: '#1e8e4f', downColor: '#d23f3f',
    roundWhere: 'top', // top | both | none
    cornerRadius: 4, barWidth: 70, lineSmooth: true, gridlines: true, showYAxis: true, markers: true,
    barColorMode: 'single', // single | growth (good / bad change vs previous) | last (latest bar highlighted)
    labelPos: 'above', // above | inside
    titleWeight: '700', titleColor: '#0b0b0b', nameWeight: '700', nameColor: '#0b0b0b', bigWeight: '700', bigColor: '#0b0b0b',
    labelWeight: '600', labelColor: '#52514e', labelColorMode: 'auto', axisWeight: '400', axisColor: '#898781',
    background: 'transparent', bgColor: '#ffffff'
  };

  let cfg = { ...DEFAULTS };
  let worksheet = null;
  let model = null; let lastData = null;
  let view = {}; // the viewer's choices this session: pick, cmp, grain, type, show, range, aggs, closed, tab, open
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
    const ro = new ResizeObserver(debounce(() => { const m = $('main'); if (model && (m.clientWidth !== drawn.w || m.clientHeight !== drawn.h)) render(); }, 60));
    ro.observe(document.body);
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.kx-pop, [data-range-btn]')) closeRange();
      if (!e.target.closest('.kx-side, .kx-picker')) closePicker();
      if (selected && !e.target.closest('[data-pick], .kx-controls, .kx-pop, .kx-side, .kx-top')) { selected = null; sendSelection(); paintSelection(); }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeRange(); closePicker(); } });
    ExtMenu.attach(() => { hideTooltip(); return [ExtMenu.authoring() && { label: 'Format Extension…', icon: 'format', action: openFormatDialog }]; });
    load();
  }
  // new settings: keep what the viewer picked, except a start setting the author just changed in Format
  const VIEW_OF = { bigValue: 'big', startKpi: 'pick', grain: 'grain', chartType: 'type', showAs: 'show', range: 'range', rangeN: 'range', rangeAnchor: 'range', rangeFrom: 'range', rangeTo: 'range', layout: 'open' };
  function settingsChanged () {
    const before = { ...cfg };
    loadSettings();
    let dropped = false;
    for (const k in VIEW_OF) if (before[k] !== cfg[k] && view[VIEW_OF[k]] !== undefined) { delete view[VIEW_OF[k]]; dropped = true; }
    if (JSON.stringify(before.kpis) !== JSON.stringify(cfg.kpis) && view.aggs) { delete view.aggs; dropped = true; } // roll-ups changed in Format
    if (dropped) saveView();
    render();
  }
  const viewKey = () => 'kpiexplorer.view.' + (worksheet && worksheet.name) + '.' + location.pathname;
  function saveView () { try { sessionStorage.setItem(viewKey(), JSON.stringify(view)); } catch (er) { /* storage blocked */ } }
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
          if (isSelfFilter(m2)) liveModel = m2; else { liveModel = null; lastData = data; model = m2; changed = true; }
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

  // ================================================================ model: one row per date, one column per KPI
  // ---------------------------------------------------------------- standard: the Filters shelf as drop-downs (shared/std-kit.js)
  let SK_ENC = null; const SK_VIEW = (typeof view !== 'undefined') ? null : {};
  const SF = StdKit.filters({
    anchor: () => document.getElementById('main'),
    cfg: () => cfg, view: () => (SK_VIEW || view),
    saveView: () => { try { if (typeof saveView === 'function') saveView(); } catch (er) { /* n/a */ } },
    authoring: () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (er) { return false; } },
    saveCfg: (next) => { cfg = next; try { tableau.extensions.settings.set('config', JSON.stringify(next)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (er) { /* n/a */ } },
    onChange: () => { if (lastData) { try { model = buildModel(lastData, SK_ENC); } catch (er) { model = { error: er.message }; } } render(); }
  });
  function buildModel (data, enc) { SK_ENC = enc; return buildModelCore(SF.prepare(data, enc), enc); }
  function buildModelCore ({ rows, columns }, enc) {
    const dF = enc.date && enc.date[0]; const kF = enc.kpis || [];
    if (!dF || !kF.length) return { empty: true, need: [!dF && 'a <b>Date</b> (exact date or DAY(date))', !kF.length && 'your measures onto <b>KPIs</b>'].filter(Boolean) };
    if (!rows.length) return { empty: true, noData: true };
    const names = columns.map((c) => c.fieldName);
    const taken = new Set();
    const key = (f) => { if (!f) return null; const k = resolve(f.name, names.filter((n) => !taken.has(n))) || resolve(f.name, names); if (k) taken.add(k); return k; };
    const dK = key(dF);
    const base = kF.map((f) => ({ f, k: key(f) })).filter((x) => x.k).map((x, i) => ({ id: x.k, field: x.f.name, raw: cleanName(x.k), shelf: i, vals: [], sample: null }));
    const dates = []; let allDates = true;
    rows.forEach((r) => {
      const t = parseDate(r[dK]); if (t === null) allDates = false;
      dates.push({ t, label: formatted(r[dK]), tuple: r.__tupleIds || r.__tupleId, rowKey: String(r[dK] ? r[dK].value : '') });
      base.forEach((b) => { const dv = r[b.id]; const v = toNumber(dv); b.vals.push(v); if (v !== null && dv.formattedValue && (!b.sample || Math.abs(v) > Math.abs(b.sample.y))) b.sample = { text: dv.formattedValue, y: v }; });
    });
    base.forEach((b) => { b.unit = detectUnit(b.sample && b.sample.text, b.sample && b.sample.y); });
    let native = 'day';
    if (allDates) {
      const ts = [...new Set(dates.map((x) => x.t))].sort((a, b) => a - b);
      const d = (t) => new Date(t);
      if (ts.length && ts.every((t) => d(t).getUTCMonth() === 0 && d(t).getUTCDate() === 1)) native = 'year';
      else if (ts.every((t) => d(t).getUTCDate() === 1 && d(t).getUTCMonth() % 3 === 0) && hasGap(ts, 80)) native = 'quarter';
      else if (ts.every((t) => d(t).getUTCDate() === 1)) native = 'month';
      else if (hasGap(ts, 6.5) && new Set(ts.map((t) => d(t).getUTCDay())).size === 1) native = 'week';
    }
    let lo = Infinity; let hi = -Infinity; if (allDates) dates.forEach((x) => { lo = Math.min(lo, x.t); hi = Math.max(hi, x.t); });
    return { dates, base, isDate: allDates, native, lo, hi };
  }
  function hasGap (ts, days) { for (let i = 1; i < ts.length; i++) if ((ts[i] - ts[i - 1]) / 864e5 < days) return false; return ts.length > 1; }

  // ---------------------------------------------------------------- the KPI list (Format names, groups, roll-ups; formulas)
  // "Deposits | Balance" (a name with a group in front) → group Deposits, name Balance
  function splitName (n) { const m = String(n).match(/^\s*([^|]+?)\s*\|\s*(.+)$/); return m ? { group: m[1], name: m[2] } : { group: '', name: String(n) }; }
  function guessAgg (b) {
    const f = String(b.field || ''); const n = b.raw.toLowerCase();
    if (/^(CNTD|COUNTD)\(/i.test(f)) return 'distinct';
    if (/^AVG\(/i.test(f) || /^MEDIAN\(/i.test(f)) return 'avg';
    if (/^MIN\(/i.test(f)) return 'min';
    if (/^MAX\(/i.test(f)) return 'max';
    if (b.unit && b.unit.pct) return 'avg';
    if (/%|ratio|\brate\b|pct|percent|average|\bavg\b|\bper\b|share|margin|yield/.test(n)) return 'avg';
    if (/balance|outstanding|portfolio|\bactive\b|headcount|stock|closing|end of|last day|as of/.test(n)) return 'last';
    return 'sum';
  }
  // automatic groups from the KPI name (the first rule that matches wins; per customer / averages and % first)
  const AUTO_GROUPS = [
    ['Averages & per customer', /\bper\b|\bavg\b|\baverage\b|ticket|\bmean\b/i],
    ['Rates (%)', /%|\bratio\b|\brate\b|\bpct\b|percent|\bshare\b|conversion/i],
    ['Revenue & cost', /profit|revenue|income|\bfees?\b|\bcost|margin|expense|p&l|pnl|commission|interest/i],
    ['Lending', /loan|lending|financ|\bnpl\b|disburs|applica|approv|reject|instal|repay|overdue|delinq/i],
    ['Deposits', /deposit|balance|funding|funded|\bcasa\b|saving|\bpots?\b|inflow|outflow|incoming|outgoing/i],
    ['Cards', /\bcards?\b|\bpos\b|\batm\b|e-?com/i],
    ['Transfers', /transfer|remit|\bsarie\b|\bips\b|swift|beneficiar/i],
    ['Customers', /customer|\busers?\b|client|account|onboard|churn|\bactive\b|signup|sign-up|kyc|\bnew\b/i],
    ['Transactions', /transaction|\btxns?\b|\bspend|amount|volume|\bcount\b|\bno\.? of\b/i]
  ];
  const guessGroup = (name) => { const n = String(name || ''); const g = AUTO_GROUPS.find(([, re]) => re.test(n)); return g ? g[0] : ''; };
  const guessDown = (n) => /npl|churn|cost|declin|reject|fail|complain|default|overdue|delinq|loss|expense|cancel|fraud|dispute|chargeback|error|attrition/i.test(n);
  let kpiCache = null;
  function allKpis () {
    if (kpiCache) return kpiCache;
    const list = model.base.map((b) => {
      const s = cfg.kpis[b.id] || {}; const sp = splitName(b.raw);
      const name = s.name || sp.name;
      return { id: b.id, src: b, name, group: s.group || sp.group || (cfg.autoGroup ? guessGroup(name) : '') || cfg.defaultGroup || 'KPIs', aggDefault: s.agg || guessAgg(b), down: s.down ?? guessDown(name), hidden: !!s.hidden, desc: s.desc || '', unit: { ...b.unit, prefix: s.prefix ?? b.unit.prefix, suffix: s.suffix ?? b.unit.suffix }, calc: null, raw: b.raw };
    });
    (cfg.formulas || []).forEach((f) => {
      if (!f || !f.id) return;
      const fmt = f.format || 'number';
      const unit = { prefix: f.prefix || '', suffix: f.suffix || '', pct: fmt === 'pct', scale: 1, decimals: fmt === 'number' ? 0 : (f.decimals ?? (fmt === 'pct' ? 1 : 2)), fixed: fmt !== 'number' };
      list.push({ id: 'f:' + f.id, name: f.name || 'Formula', group: f.group || (cfg.autoGroup ? guessGroup(f.name) : '') || 'Calculated', aggDefault: 'calc', down: !!f.down, hidden: !!f.hidden, desc: f.desc || '', unit, calc: f, raw: f.name || '' });
    });
    const ord = new Map((cfg.order || []).map((id, i) => [id, i]));
    list.forEach((k, i) => { k.seen = i; });
    list.sort((a, b) => (ord.has(a.id) ? ord.get(a.id) : 1e6 + a.seen) - (ord.has(b.id) ? ord.get(b.id) : 1e6 + b.seen));
    kpiCache = list;
    return list;
  }
  const kpis = () => allKpis().filter((k) => !k.hidden);
  const aggOf = (k) => (k.calc ? 'calc' : (view.aggs && view.aggs[k.id]) || k.aggDefault);
  function groups () { const g = []; kpis().forEach((k) => { if (!g.includes(k.group)) g.push(k.group); }); return g; }
  function picked () {
    const list = kpis(); if (!list.length) return null;
    return list.find((k) => k.id === view.pick) || list.find((k) => k.id === cfg.startKpi) || list[0];
  }
  const byRef = (name) => { const n = String(name).trim().toLowerCase(); const list = allKpis().filter((k) => !k.calc); return list.find((k) => k.name.toLowerCase() === n) || list.find((k) => k.raw.toLowerCase() === n) || list.find((k) => k.id.toLowerCase() === n) || null; };

  // ---------------------------------------------------------------- periods
  function grainsOffered () {
    if (!model.isDate) return [];
    const min = GRAINS.indexOf(model.native);
    return GRAINS.filter((g, i) => i >= min && (cfg.grains || GRAINS).includes(g));
  }
  function currentGrain () {
    if (!model.isDate) return null;
    const offered = grainsOffered();
    const want = view.grain || (cfg.grain === 'auto' ? model.native : cfg.grain);
    if (offered.includes(want)) return want;
    const coarser = offered.filter((g) => GRAINS.indexOf(g) >= GRAINS.indexOf(want));
    return coarser[0] || offered[offered.length - 1] || model.native;
  }
  const vType = () => view.type || cfg.chartType;
  const vShow = () => view.show || cfg.showAs;
  const DAY = 864e5;
  function periodStart (t, g) {
    const d = new Date(t); const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    if (g === 'year') return Date.UTC(y, 0, 1);
    if (g === 'quarter') return Date.UTC(y, Math.floor(m / 3) * 3, 1);
    if (g === 'month') return Date.UTC(y, m, 1);
    if (g === 'week') { const back = (d.getUTCDay() - (+cfg.weekStart || 0) + 7) % 7; return t - back * DAY; }
    return t;
  }
  function periodEnd (t, g) {
    const d = new Date(periodStart(t, g)); const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    if (g === 'year') return Date.UTC(y + 1, 0, 1) - DAY;
    if (g === 'quarter') return Date.UTC(y, m + 3, 1) - DAY;
    if (g === 'month') return Date.UTC(y, m + 1, 1) - DAY;
    if (g === 'week') return periodStart(t, g) + 6 * DAY;
    return periodStart(t, g);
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
  // the periods shown (same for every KPI): rows of each period, unfinished first / last left out
  let F = null;
  function frame () {
    const g = currentGrain(); const rb = rangeBounds();
    const map = new Map();
    model.dates.forEach((r, i) => {
      if (rb && (r.t < rb.from || r.t > rb.to)) return;
      const k = model.isDate ? periodStart(r.t, g) : r.label;
      if (!map.has(k)) map.set(k, { key: k, t: model.isDate ? k : null, label: model.isDate ? null : r.label, seen: map.size, idx: [] });
      map.get(k).idx.push(i);
    });
    let list = [...map.values()].sort((a, b) => (model.isDate ? a.t - b.t : a.seen - b.seen));
    const dropped = [];
    if (model.isDate && list.length) {
      let lo = Infinity; let hi = -Infinity; list.forEach((p) => p.idx.forEach((i) => { const t = model.dates[i].t; lo = Math.min(lo, t); hi = Math.max(hi, t); }));
      const covEnd = periodEnd(hi, model.native); const covStart = periodStart(lo, model.native);
      const oneYear = new Set(list.map((p) => new Date(p.t).getUTCFullYear())).size === 1;
      list.forEach((p) => { p.label = periodLabel(p.t, g, oneYear); });
      if (cfg.skipPartial && list.length > 1) {
        const last = list[list.length - 1]; const first = list[0];
        const today = Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
        // the last period is unfinished when the data stops before it ends, or (a month / week on the sheet) it is the current one
        if (periodEnd(last.t, g) > covEnd || (model.native !== 'day' && last.t <= today && periodEnd(last.t, g) >= today)) { dropped.push(last.label); list = list.slice(0, -1); }
        if (g !== model.native && first.t < covStart && list.length > 1) { dropped.unshift(first.label); list = list.slice(1); }
      }
    }
    F = { g, list, dropped, cache: new Map() };
    return F;
  }
  function roll (vals, how) {
    const v = vals.filter((x) => x !== null); if (!v.length) return null;
    switch (how) {
      case 'avg': return v.reduce((a, b) => a + b, 0) / v.length;
      case 'last': return v[v.length - 1];
      case 'first': return v[0];
      case 'min': return Math.min(...v);
      case 'max': return Math.max(...v);
      case 'distinct': return v.length === 1 ? v[0] : NaN; // distinct counts do not add up
      default: return v.reduce((a, b) => a + b, 0);
    }
  }
  // a KPI's value in every period of the frame (NaN: a distinct count that cannot be shown at this level)
  function values (k) {
    const ck = k.id + '\u0001' + aggOf(k);
    if (F.cache.has(ck)) return F.cache.get(ck);
    let out;
    if (k.calc) out = formulaValues(k);
    else { const how = aggOf(k); out = F.list.map((p) => roll(p.idx.map((i) => k.src.vals[i]), how)); }
    F.cache.set(ck, out);
    return out;
  }
  const formulaRefs = (expr) => [...String(expr || '').matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
  function formulaValues (k) {
    const expr = String(k.calc.expr || '');
    const refs = formulaRefs(expr).map((n) => ({ n, k: byRef(n) }));
    if (!expr.trim() || refs.some((r) => !r.k)) { k.err = refs.length && refs.find((r) => !r.k) ? `Unknown KPI [${refs.find((r) => !r.k).n}]` : 'No formula yet'; return F.list.map(() => null); }
    const vals = new Map(refs.map((r) => [r.n, values(r.k)]));
    k.err = '';
    return F.list.map((p, i) => {
      let bad = false;
      const s = expr.replace(/\[([^\]]+)\]/g, (m, n) => { const v = vals.get(n)[i]; if (v === null || !Number.isFinite(v)) bad = true; return '(' + (Number.isFinite(v) ? v : 0) + ')'; });
      if (bad) return null;
      if (!/^[\d\s.eE+\-*/()]*$/.test(s)) { k.err = 'Only + − × ÷ and ( ) can be used'; return null; }
      try { const v = Function('"use strict";return (' + s + ')')(); return Number.isFinite(v) ? v : null; } catch (e) { k.err = 'The formula has a mistake'; return null; }
    });
  }
  // growth between two values: a % KPI changes in points, others in %
  function growth (k, a, b) {
    if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) return null;
    if (k.unit.pct) return a - b;
    return b ? (a - b) / Math.abs(b) : null;
  }
  // the big number (and the list / tiles): the latest period, or the whole date range rolled up the KPI's way
  const vBig = () => (model && model.isDate && (view.big || cfg.bigValue) === 'range' ? 'range' : 'latest');
  const fmtD = (t) => { if (cfg.dateFmt !== 'classic') return StdKit.dayText(t, cfg.dateFmt || 'dmy2'); const d = new Date(t); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
  function daysIn (from, to) { const out = []; model.dates.forEach((d, i) => { if (d.t !== null && d.t >= from && d.t <= to) out.push(i); }); return out.sort((a, b) => model.dates[a].t - model.dates[b].t); }
  function totalOver (k, idx) {
    if (!idx.length) return null;
    if (!k.calc) return roll(idx.map((i) => k.src.vals[i]), aggOf(k));
    const expr = String(k.calc.expr || ''); let bad = false;
    const str = expr.replace(/\[([^\]]+)\]/g, (m, n) => { const r = byRef(n); const v = r ? totalOver(r, idx) : null; if (v === null || !Number.isFinite(v)) bad = true; return '(' + (Number.isFinite(v) ? v : 0) + ')'; });
    if (bad || !expr.trim() || !/^[\d\s.eE+\-*/()]*$/.test(str)) return null;
    try { const v = Function('"use strict";return (' + str + ')')(); return Number.isFinite(v) ? v : null; } catch (e) { return null; }
  }
  const BIG_WORD = { sum: 'Total', avg: 'Average', last: 'End of range', first: 'Start of range', min: 'Lowest', max: 'Highest', distinct: 'Total', calc: 'Whole range' };
  function headline (k) {
    if (vBig() === 'latest') { const L = latest(k); return { v: L.v, g: L.g, label: L.p ? L.p.label : '', vs: L.prevP ? 'vs ' + L.prevP.label : '' }; }
    const ck = 'h\u0001' + k.id + '\u0001' + aggOf(k);
    if (F.cache.has(ck)) return F.cache.get(ck);
    const rb = rangeBounds() || { from: model.lo, to: model.hi };
    const idx = daysIn(rb.from, rb.to);
    let out = { v: null, g: null, label: '', vs: '' };
    if (idx.length) {
      const from = model.dates[idx[0]].t; const to = model.dates[idx[idx.length - 1]].t;
      const v = totalOver(k, idx);
      // compared with the same number of days just before (e.g. 1–7 Dec vs 24–30 Nov)
      const len = Math.round((to - from) / DAY) + 1; const pFrom = from - len * DAY; const pTo = from - DAY;
      const prev = pFrom >= model.lo ? totalOver(k, daysIn(pFrom, pTo)) : null;
      out = { v, g: prev === null || Number.isNaN(v) ? null : growth(k, v, prev), label: from === to ? fmtD(from) : `${fmtD(from)} – ${fmtD(to)}`, vs: prev === null ? '' : `vs ${pFrom === pTo ? fmtD(pFrom) : fmtD(pFrom) + ' – ' + fmtD(pTo)}` };
    }
    F.cache.set(ck, out);
    return out;
  }
  function latest (k) {
    const v = values(k); let i = v.length - 1; while (i >= 0 && (v[i] === null)) i--;
    if (i < 0) return { v: null, p: null };
    return { v: v[i], p: F.list[i], prev: i > 0 ? v[i - 1] : null, prevP: i > 0 ? F.list[i - 1] : null, g: i > 0 ? growth(k, v[i], v[i - 1]) : null };
  }

  // ================================================================ render
  let drawn = { w: 0, h: 0 };
  function render () { renderCore(); try { SF.draw(); } catch (er) { console.warn(er); } }
  function renderCore () {
    hideTooltip(); applyStyle(); closeRange();
    kpiCache = null;
    const main = $('main'); main.innerHTML = ''; $('empty').hidden = true;
    if (!model) return;
    try { renderInner(main); } catch (e) { console.error(e); main.innerHTML = ''; showEmpty('<b>Could not draw.</b><br>' + esc(e.message || String(e))); }
    drawn = { w: main.clientWidth, h: main.clientHeight };
  }
  function renderInner (main) {
    const tt = $('title'); tt.hidden = !cfg.showTitle || !cfg.title; tt.textContent = cfg.title || '';
    if (model.error) return showEmpty('<b>Something went wrong.</b><br>' + esc(model.error));
    if (model.empty) return showEmpty(model.noData ? '<b>No data</b> for the current filters.' : `Drag ${model.need.join(' and ')} onto the Marks card.<br><span style="color:var(--ink-3)">Tip: select all the measures in the Data pane and drag them onto KPIs together.</span>`);
    frame();
    if (!kpis().length) return showEmpty('All KPIs are hidden.<br><span style="color:var(--ink-3)">Show them again in Format Extension → KPIs.</span>');
    if (cfg.layout === 'catalog') renderCatalog(main); else renderList(main);
  }

  // ---------------------------------------------------------------- B: list + one chart
  function renderList (main) {
    const narrow = main.clientWidth < Math.max(520, (+cfg.listWidth || 280) + 300);
    main.innerHTML = `<div class="kx-b${narrow ? ' narrow' : ''}" style="--side-w:${+cfg.listWidth || 280}px">
      <aside class="kx-side" id="side"><input class="kx-search" id="q" type="search" placeholder="Search ${kpis().length} KPIs…" value="${esc(view.q || '')}" autocomplete="off"><div class="kx-list" id="list"></div></aside>
      <section class="kx-detail" id="detail"></section></div>`;
    drawList();
    drawDetail($('detail'), { narrow });
    const q = $('q');
    q.addEventListener('input', () => { view.q = q.value; drawList(); });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const first = $('list').querySelector('.kx-row'); if (first) first.click(); } });
    $('list').addEventListener('click', onListClick);
  }
  const qText = () => String(view.q || '').trim().toLowerCase();
  const matches = (k, q) => !q || [k.name, k.group, k.desc, k.raw].join(' ').toLowerCase().includes(q);
  function hl (s) { const q = qText(); const str = String(s); if (!q) return esc(str); const i = str.toLowerCase().indexOf(q); return i < 0 ? esc(str) : esc(str.slice(0, i)) + '<mark>' + esc(str.slice(i, i + q.length)) + '</mark>' + esc(str.slice(i + q.length)); }
  function chipHtml (k, g) {
    if (g === null || g === undefined || !Number.isFinite(g)) return '';
    const flat = Math.abs(g) < (k.unit.pct ? 0.00005 : 0.0005); const good = k.down ? g < 0 : g > 0;
    const txt = k.unit.pct ? `${(Math.abs(g) * 100).toFixed(2)} pt` : `${(Math.abs(g) * 100).toFixed(Math.abs(g) >= 10 ? 0 : 1)}%`;
    return `<span class="kx-chip ${flat ? 'flat' : good ? 'up' : 'down'}">${flat ? '' : g > 0 ? '▲ ' : '▼ '}${txt}</span>`;
  }
  function closedSet () {
    const pk = picked();
    if (Array.isArray(view.closed)) return new Set(view.closed);
    return new Set(cfg.groupsOpen === 'picked' ? groups().filter((g) => !pk || g !== pk.group) : []);
  }
  function drawList () {
    const list = $('list'); if (!list) return;
    const q = qText(); const closed = closedSet(); const pk = picked();
    let html = '';
    groups().forEach((g) => {
      const items = kpis().filter((k) => k.group === g && matches(k, q)); if (!items.length) return;
      const shut = closed.has(g) && !q;
      html += `<div class="kx-grp" data-g="${esc(g)}"><i>${shut ? '▶' : '▼'}</i>${hl(g)} <small>${items.length}</small></div>`;
      if (shut) return;
      html += items.map((k) => {
        const why = q && !k.name.toLowerCase().includes(q) && !k.group.toLowerCase().includes(q) ? (k.desc && k.desc.toLowerCase().includes(q) ? hl(k.desc) : hl(k.raw)) : '';
        let vals = '';
        if (cfg.listValues) { const L = headline(k); vals = `<span class="v">${esc(L.v === null ? '–' : Number.isNaN(L.v) ? '–' : fmtShort(L.v, k.unit))}</span><span>${chipHtml(k, L.g)}</span>`; }
        return `<div class="kx-row${cfg.listValues ? '' : ' novals'}${pk && k.id === pk.id ? ' on' : ''}" data-k="${esc(k.id)}" title="${esc(k.name)}"><div class="nm">${hl(k.name)}${why ? `<small>${why}</small>` : ''}</div>${vals}</div>`;
      }).join('');
    });
    list.innerHTML = html || '<div class="kx-none">No KPI matches that search.</div>';
    const on = list.querySelector('.kx-row.on'); if (on && !q) { const lr = list.getBoundingClientRect(); const r = on.getBoundingClientRect(); if (r.top < lr.top || r.bottom > lr.bottom) on.scrollIntoView({ block: 'nearest' }); }
  }
  function onListClick (e) {
    const g = e.target.closest('.kx-grp');
    if (g) { e.stopPropagation(); const c = closedSet(); c.has(g.dataset.g) ? c.delete(g.dataset.g) : c.add(g.dataset.g); view.closed = [...c]; saveView(); drawList(); return; }
    const r = e.target.closest('.kx-row'); if (!r) return;
    e.stopPropagation();
    pickKpi(r.dataset.k);
  }
  function pickKpi (id) {
    view.pick = id; if (view.cmp === id) delete view.cmp;
    saveView(); saveStartView();
    closePicker();
    if (cfg.layout === 'catalog') { view.open = id; saveView(); render(); return; }
    drawList(); drawDetail($('detail'), { narrow: $('main').querySelector('.kx-b.narrow') !== null });
  }
  function closePicker () { const s = $('side'); if (s && s.classList.contains('pop')) s.classList.remove('pop'); }

  // ---------------------------------------------------------------- C: catalog of tiles
  function renderCatalog (main) {
    const open = view.open && kpis().find((k) => k.id === view.open);
    if (open) {
      main.innerHTML = '<div class="kx-c"><section class="kx-detail" id="detail"></section></div>';
      view.pick = open.id;
      drawDetail($('detail'), { back: true });
      return;
    }
    const tab = groups().includes(view.tab) ? view.tab : 'All';
    const L = F.list[F.list.length - 1];
    main.innerHTML = `<div class="kx-c" style="--tile-w:${+cfg.tileWidth || 190}px"><div class="kx-ctop"><input class="kx-search" id="q" type="search" placeholder="Search ${kpis().length} KPIs…" value="${esc(view.q || '')}" autocomplete="off">
      <div class="kx-tabs" id="tabs">${['All'].concat(groups()).map((g) => `<button type="button" data-t="${esc(g)}" class="${g === tab ? 'on' : ''}">${esc(g)}${g === 'All' ? '' : `<span>${kpis().filter((k) => k.group === g).length}</span>`}</button>`).join('')}</div>
      <div class="kx-cright"><span class="kx-meta">${L ? esc(L.label) + (F.list.length > 1 ? ' vs ' + esc(F.list[F.list.length - 2].label) : '') : ''}</span>${rangeButtonHtml()}${grainSegHtml()}</div></div><div class="kx-secs" id="secs"></div></div>`;
    drawTiles();
    const q = $('q'); q.addEventListener('input', () => { view.q = q.value; drawTiles(); });
    $('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (!b) return; view.tab = b.dataset.t; saveView(); main.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b)); drawTiles(); });
    $('secs').addEventListener('click', (e) => { const t = e.target.closest('.kx-tile'); if (t) { e.stopPropagation(); pickKpi(t.dataset.k); } });
    const rbtn = main.querySelector('[data-range-btn]'); if (rbtn) rbtn.addEventListener('click', (e) => { e.stopPropagation(); toggleRange(rbtn); });
    main.querySelectorAll('[data-ctl]').forEach((sg) => sg.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; view.grain = b.dataset.v; saveView(); saveStartView(); render(); }));
  }
  function grainSegHtml () {
    const gs = grainsOffered(); if (!cfg.btnGrain || gs.length < 2) return '';
    return `<span class="kx-seg" data-ctl="grain">${gs.map((g) => `<button type="button" data-v="${g}" class="${g === currentGrain() ? 'on' : ''}">${GRAIN_NAME[g]}</button>`).join('')}</span>`;
  }
  function drawTiles () {
    const secs = $('secs'); if (!secs) return;
    const q = qText(); const tab = groups().includes(view.tab) ? view.tab : 'All';
    let html = '';
    groups().forEach((g) => {
      if (tab !== 'All' && tab !== g) return;
      const items = kpis().filter((k) => k.group === g && matches(k, q)); if (!items.length) return;
      html += `<div class="kx-sec"><h3>${hl(g)} <small>${items.length} KPI${items.length > 1 ? 's' : ''}</small></h3><div class="kx-tiles">` + items.map((k) => {
        const Lt = headline(k); const vs = values(k);
        const bad = vs.some((v) => Number.isNaN(v));
        return `<div class="kx-tile" data-k="${esc(k.id)}" title="${esc(k.desc || k.name)}"><div class="n">${hl(k.name)}</div><div class="v"><b>${esc(Lt.v === null || Number.isNaN(Lt.v) ? '–' : fmtShort(Lt.v, k.unit))}</b>${chipHtml(k, Lt.g)}</div>${bad ? '<svg></svg>' : spark(k, vs)}<div class="s">${esc(k.calc ? 'Formula' : AGG_NAME[aggOf(k)] || '')}${Lt.label ? ' · ' + esc(Lt.label) : ''}</div></div>`;
      }).join('') + '</div></div>';
    });
    secs.innerHTML = html || '<div class="kx-none">No KPI matches that search.</div>';
  }
  function spark (k, vs) {
    const pts = vs.map((v, i) => [i, v]).filter((p) => p[1] !== null && Number.isFinite(p[1]));
    if (pts.length < 2) return '<svg></svg>';
    const W = 200; const H = 30; const ys = pts.map((p) => p[1]); const lo = Math.min(...ys); const hi = Math.max(...ys); const r = hi - lo || 1; const n = vs.length - 1 || 1;
    const xy = pts.map(([i, v]) => [2 + (i / n) * (W - 4), H - 3 - ((v - lo) / r) * (H - 6)]);
    const g = latest(k).g; const good = g !== null && (k.down ? g < 0 : g > 0);
    const last = xy[xy.length - 1];
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="M${xy.map((p) => p.map((x) => x.toFixed(1)).join(',')).join(' L')}" fill="none" stroke="${esc(cfg.accent)}" stroke-width="1.6" vector-effect="non-scaling-stroke" opacity=".8"/><circle cx="${last[0]}" cy="${last[1]}" r="2.6" fill="${g === null ? '#898781' : good ? esc(cfg.upColor) : esc(cfg.downColor)}"/></svg>`;
  }

  // ---------------------------------------------------------------- the KPI's header, buttons and chart
  const I = {
    bar: '<svg viewBox="0 0 14 14"><rect x="1" y="6" width="3" height="7" fill="currentColor"/><rect x="5.5" y="2" width="3" height="11" fill="currentColor"/><rect x="10" y="4" width="3" height="9" fill="currentColor"/></svg>',
    line: '<svg viewBox="0 0 14 14"><path d="M1 11 L5 6 L8 8 L13 2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    area: '<svg viewBox="0 0 14 14"><path d="M1 11 L5 6 L8 8 L13 2 L13 13 L1 13 Z" fill="currentColor" opacity=".75"/></svg>',
    caret: '<svg viewBox="0 0 12 12"><path d="M2.5 4.5 L6 8 L9.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
  };
  function rangeButtonHtml () {
    if (!cfg.btnRange || !model.isDate) return '';
    const rb = rangeBounds(); const r = vRange();
    return `<span class="kx-seg"><button type="button" data-range-btn class="kx-range${r.kind !== 'all' ? ' on' : ''}" title="Date range"><svg viewBox="0 0 14 14"><rect x="1.5" y="2.5" width="11" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M1.5 5.5h11M4.5 1v3M9.5 1v3" stroke="currentColor" stroke-width="1.3"/></svg>${esc(rangeName(r))}${rb ? `<small>${esc(fmtDay(rb.from) + ' – ' + fmtDay(rb.to))}</small>` : ''}</button></span>`;
  }
  function drawDetail (box, opts) {
    if (!box) return;
    const k = picked(); if (!k) { box.innerHTML = ''; return; }
    const cmp = cfg.allowCompare && view.cmp ? kpis().find((x) => x.id === view.cmp && x.id !== k.id) : null;
    const vs = values(k); const L = latest(k); const Hd = headline(k);
    const bad = vs.some((v) => Number.isNaN(v));
    const seg = (name, cur, items) => `<span class="kx-seg" data-ctl="${name}">${items.map(([v, t, ic]) => `<button type="button" data-v="${v}" class="${v === cur ? 'on' : ''}" title="${esc(t)}">${ic || ''}${esc(t)}</button>`).join('')}</span>`;
    let ctl = '';
    ctl += rangeButtonHtml();
    ctl += grainSegHtml();
    if (cfg.btnType) ctl += seg('type', vType(), [['bar', 'Bar', I.bar], ['line', 'Line', I.line], ['area', 'Area', I.area]]);
    if (cfg.btnShow) ctl += seg('show', vShow(), [['value', 'Value'], ['growth', 'Growth %'], ['index', '% vs first']]);
    if (cfg.allowCompare && kpis().length > 1) {
      ctl += `<label class="kx-cmp">Compare with <select id="cmp"><option value="">None</option>${groups().map((g) => `<optgroup label="${esc(g)}">${kpis().filter((x) => x.group === g && x.id !== k.id).map((x) => `<option value="${esc(x.id)}" ${cmp && x.id === cmp.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
    }
    // quick stats over the periods shown
    const ok = vs.filter((v) => v !== null && Number.isFinite(v));
    let stats = '';
    if (cfg.showStats && ok.length > 1) {
      const avg = ok.reduce((a, b) => a + b, 0) / ok.length;
      let bi = -1; vs.forEach((v, i) => { if (v !== null && Number.isFinite(v) && (bi < 0 || (k.down ? v < vs[bi] : v > vs[bi]))) bi = i; });
      const fi = vs.findIndex((v) => v !== null && Number.isFinite(v));
      const chg = growth(k, L.v, vs[fi]);
      const gName = F.g ? GRAIN_NAME[F.g].toLowerCase() : 'period';
      stats = `<div class="kx-stats"><div class="kx-stat"><span>Average per ${esc(gName)}</span><b>${esc(fmtShort(avg, k.unit))}</b></div>
        <div class="kx-stat"><span>${k.down ? 'Best (lowest)' : 'Best (highest)'}</span><b>${esc(fmtShort(vs[bi], k.unit))}</b><small>${esc(F.list[bi].label)}</small></div>
        <div class="kx-stat"><span>Change over the range</span><b>${chg === null ? '–' : esc(k.unit.pct ? signed(chg * 100, 2) + ' pt' : signed(chg * 100, 1) + '%')}</b><small>since ${esc(F.list[fi].label)}</small></div><div class="kx-stat roll"><span>Roll-up</span><b>${esc(k.calc ? 'Formula' : AGG_NAME[aggOf(k)])}</b></div></div>`;
    }
    const aggSel = k.calc ? '<span class="kx-meta">Formula</span>' : cfg.btnAgg
      ? `<select class="kx-agg" id="agg" title="How this KPI adds up over a ${esc(F.g ? GRAIN_NAME[F.g].toLowerCase() : 'period')}">${AGGS.filter(([v]) => v !== 'distinct' || k.aggDefault === 'distinct' || aggOf(k) === 'distinct').map(([v, t]) => `<option value="${v}" ${aggOf(k) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`
      : `<span class="kx-meta">${esc(AGG_NAME[aggOf(k)])}</span>`;
    const nameHtml = opts.narrow ? `<button type="button" class="kx-picker" id="picker" title="Pick a KPI"><span>${esc(k.name)}</span>${I.caret}</button>` : `<h2 class="kx-name" title="${esc(k.name)}">${esc(k.name)}</h2>`;
    box.innerHTML = `
      <div class="kx-top">
        <div class="kx-headbox">
          <div class="kx-crumb">${opts.back ? '<button type="button" class="kx-back" id="back">← All KPIs</button>' : ''}<span>${esc(k.group)}</span></div>
          ${nameHtml}
          <div class="kx-bigrow"><div class="kx-big">${esc(Hd.v === null || Number.isNaN(Hd.v) ? '–' : fmtFull(Hd.v, k.unit))}</div>
            ${cfg.btnBig && model.isDate ? `<span class="kx-seg kx-bigseg" data-ctl="big" title="What the big number shows">${[['latest', 'Latest ' + (F.g ? GRAIN_NAME[F.g].toLowerCase() : '')], ['range', BIG_WORD[aggOf(k)] || 'Whole range']].map(([v, t]) => `<button type="button" data-v="${v}" class="${v === vBig() ? 'on' : ''}" title="${v === 'latest' ? 'The latest ' + esc(F.g || 'period') : esc((BIG_WORD[aggOf(k)] || 'Whole range') + ' of the date range (' + (k.calc ? 'formula' : AGG_NAME[aggOf(k)]) + ' of every ' + model.native + ')')}">${esc(t)}</button>`).join('')}</span>` : ''}</div>
          <div class="kx-sub">${chipHtml(k, Hd.g)} <span class="kx-meta">${esc(Hd.label)}${Hd.vs ? ' ' + esc(Hd.vs) : ''}</span><span class="kx-meta">· Roll-up ${aggSel}</span></div>
        </div>
        <div class="kx-controls kx-right">${ctl}</div>
      </div>
      ${cfg.showDesc && k.desc ? `<div class="kx-desc">${esc(k.desc)}</div>` : ''}
      ${stats}
      ${cmp ? `<div class="kx-legend"><span><i style="background:${esc(cfg.accent)}"></i>${esc(k.name)}</span><span><i style="background:${esc(cfg.compareColor)}"></i>${esc(cmp.name)}${vShow() === 'value' ? ' (right axis)' : ''}</span></div>` : ''}
      <div class="kx-chart" id="chart"></div>
      <div class="kx-note" id="note"></div>`;
    if (opts.narrow && $('side') && $('side').parentNode !== box) { /* the side stays in the grid; it pops over the chart */ }
    box.classList.toggle('small', box.clientHeight < 300);
    // events
    box.querySelectorAll('[data-ctl]').forEach((sg) => sg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      const map = { grain: 'grain', type: 'type', show: 'show', big: 'big' }; view[map[sg.dataset.ctl]] = b.dataset.v; saveView(); saveStartView();
      if (sg.dataset.ctl === 'grain') { selected = null; sendSelection(); }
      render();
    }));
    const rbtn = box.querySelector('[data-range-btn]'); if (rbtn) rbtn.addEventListener('click', (e) => { e.stopPropagation(); toggleRange(rbtn); });
    const ag = box.querySelector('#agg'); if (ag) ag.addEventListener('change', () => { view.aggs = { ...(view.aggs || {}), [k.id]: ag.value }; saveView(); saveStartView(k.id); render(); });
    const cs = box.querySelector('#cmp'); if (cs) cs.addEventListener('change', () => { if (cs.value) view.cmp = cs.value; else delete view.cmp; saveView(); render(); });
    const bk = box.querySelector('#back'); if (bk) bk.addEventListener('click', (e) => { e.stopPropagation(); delete view.open; saveView(); selected = null; sendSelection(); render(); });
    const pkr = box.querySelector('#picker'); if (pkr) pkr.addEventListener('click', (e) => { e.stopPropagation(); const s = $('side'); if (!s) return; const open = !s.classList.contains('pop'); s.classList.toggle('pop', open); if (open) { drawList(); const q = $('q'); q.focus(); q.select(); } });
    // the chart (the note first: it takes its line before the chart measures its height)
    const chart = $('chart');
    const notes = [];
    if (F.dropped.length && cfg.skipPartial) notes.push(`${F.dropped.join(' and ')} left out: not complete yet.`);
    $('note').textContent = notes.join(' ');
    if (k.err) { chartMsg(chart, `<b>${esc(k.name)}</b>: ${esc(k.err)}.<br><span style="color:var(--ink-3)">Fix it in Format Extension → KPIs → Formulas.</span>`); }
    else if (bad) chartMsg(chart, `<b>${esc(k.name)}</b> is a distinct count: it can't be added up from ${esc(model.native)}s to ${esc(GRAIN_NAME[F.g].toLowerCase())}s.<br><span style="color:var(--ink-3)">Pick ${esc(GRAIN_NAME[model.native])}, or put the date at ${esc(GRAIN_NAME[F.g].toUpperCase())} level on the sheet.</span>`);
    else if (!F.list.length) chartMsg(chart, rangeBounds() ? `<b>No data</b> in ${esc(rangeName(vRange()).toLowerCase())}.` : '<b>No data.</b>');
    else drawChart(chart, k, cmp && !values(cmp).some((v) => Number.isNaN(v)) ? cmp : null);
    paintSelection();
  }
  function chartMsg (chart, html) { chart.innerHTML = `<div class="kx-msg"><div>${html}</div></div>`; }
  const signed = (v, d) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);

  // ---------------------------------------------------------------- date range (same as Time Chart)
  const RANGES = [['all', 'All dates'], ['last7', 'Last 7 days'], ['last30', 'Last 30 days'], ['last90', 'Last 90 days'], ['mtd', 'Month to date'], ['lastMonth', 'Last month'], ['qtd', 'Quarter to date'], ['ytd', 'Year to date'], ['last12m', 'Last 12 months']];
  function vRange () {
    if (view.range && view.range.kind) return view.range;
    if (cfg.range === 'lastN') return { kind: 'lastN', n: +cfg.rangeN || 30 };
    if (cfg.range === 'custom') return { kind: 'custom', from: parseIso(cfg.rangeFrom), to: parseIso(cfg.rangeTo) };
    return { kind: cfg.range || 'all' };
  }
  const authoring = () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (e) { return false; } };
  // editing the dashboard: the buttons you press also set where everyone starts
  function saveStartView (aggOfId) {
    if (!authoring()) return;
    const r = vRange(); const next = { ...cfg };
    if (view.pick) next.startKpi = view.pick;
    if (view.grain) next.grain = view.grain;
    if (view.type) next.chartType = view.type;
    if (view.show) next.showAs = view.show;
    if (view.big) next.bigValue = view.big;
    if (view.range) { next.range = r.kind; if (r.kind === 'lastN') next.rangeN = r.n; if (r.kind === 'custom') { next.rangeFrom = isoDay(r.from); next.rangeTo = isoDay(r.to); } }
    if (aggOfId && view.aggs && view.aggs[aggOfId]) next.kpis = { ...cfg.kpis, [aggOfId]: { ...(cfg.kpis[aggOfId] || {}), agg: view.aggs[aggOfId] } };
    try {
      cfg = next;
      tableau.extensions.settings.set('config', JSON.stringify(next));
      tableau.extensions.settings.saveAsync().catch((e) => console.warn('Could not save the start view', e));
    } catch (e) { console.warn('Could not save the start view', e); }
  }
  function anchorT () {
    if (cfg.rangeAnchor === 'today') { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }
    return model.hi;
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
      // with unfinished periods left out, the current month would leave 11: take 12 full months before it
      case 'last12m': return { from: Date.UTC(y, m - (cfg.skipPartial && a < Date.UTC(y, m + 1, 1) - DAY ? 12 : 11), 1), to: a };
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
  function setRange (r) { view.range = r; saveView(); saveStartView(); selected = null; sendSelection(); render(); }
  function closeRange () { const p = $('rangePop'); if (p) p.remove(); }
  function toggleRange (btn) {
    if ($('rangePop')) { closeRange(); return; }
    const r = vRange(); const rb = rangeBounds(); const lo = model.lo; const hi = model.hi;
    const pop = document.createElement('div'); pop.id = 'rangePop'; pop.className = 'kx-pop';
    pop.innerHTML = `<div class="kx-pop-list">${RANGES.map(([k, t]) => `<button type="button" data-k="${k}" class="${r.kind === k ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>
      <div class="kx-pop-sec">Last <input type="number" id="rnN" min="1" max="3660" value="${r.kind === 'lastN' ? r.n : (+cfg.rangeN || 30)}"> days <button type="button" id="rnApplyN" class="kx-pop-go">Show</button></div>
      <div class="kx-pop-sec cal"><span>From</span><input type="date" id="rnFrom" value="${isoDay(rb ? rb.from : lo)}" min="${isoDay(lo)}" max="${isoDay(hi)}">
        <span>To</span><input type="date" id="rnTo" value="${isoDay(rb ? rb.to : hi)}" min="${isoDay(lo)}" max="${isoDay(hi)}"><button type="button" id="rnApplyC" class="kx-pop-go">Show</button></div>
      <div class="kx-pop-note">Data from ${esc(fmtDay(lo))} to ${esc(fmtDay(hi))}${cfg.rangeAnchor === 'today' ? ' · ranges end today' : ' · ranges end at the latest date'}</div>`;
    document.body.appendChild(pop);
    const b = btn.getBoundingClientRect();
    pop.style.top = Math.min(b.bottom + 4, Math.max(4, innerHeight - pop.offsetHeight - 4)) + 'px';
    pop.style.left = Math.max(6, Math.min(innerWidth - pop.offsetWidth - 6, b.left)) + 'px';
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const kk = e.target.closest('[data-k]'); if (kk) { closeRange(); setRange({ kind: kk.dataset.k }); return; }
      if (e.target.id === 'rnApplyN') { const n = Math.max(1, Math.min(3660, parseInt($('rnN').value, 10) || 30)); closeRange(); setRange({ kind: 'lastN', n }); return; }
      if (e.target.id === 'rnApplyC') { const f = parseIso($('rnFrom').value); const t = parseIso($('rnTo').value); if (f === null || t === null) return; closeRange(); setRange({ kind: 'custom', from: f, to: t }); }
    });
    pop.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target.id === 'rnN' ? $('rnApplyN') : $('rnApplyC')).click(); } });
  }

  // ---------------------------------------------------------------- the chart
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, a, p, t) => { const e = document.createElementNS(NS, tag); for (const k in a) if (a[k] !== undefined && a[k] !== null) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; if (p) p.appendChild(e); return e; };
  const cv = document.createElement('canvas').getContext('2d');
  const FONTS = { system: '-apple-system, "Segoe UI", Roboto, Arial, sans-serif', tableau: '"Benton Sans", "Tableau Book", -apple-system, "Segoe UI", Arial, sans-serif', arial: 'Arial, Helvetica, sans-serif', helvetica: '"Helvetica Neue", Helvetica, Arial, sans-serif', segoe: '"Segoe UI", Tahoma, Arial, sans-serif', georgia: 'Georgia, "Times New Roman", serif' };
  const font = () => FONTS[cfg.fontFamily] || FONTS.system;
  const tw = (t, size, weight) => { cv.font = `${weight || 400} ${size}px ${font()}`; return cv.measureText(t).width; };
  function niceTicks (lo, hi, count) {
    if (hi === lo) hi = lo + 1;
    const span = hi - lo; const step0 = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(step0))); const err = step0 / mag;
    const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
    const a = Math.floor(lo / step) * step; const b = Math.ceil(hi / step) * step;
    const out = []; for (let v = a; v <= b + step / 2; v += step) out.push(+v.toFixed(10));
    return out;
  }
  // what is drawn: the value, the growth vs the previous period, or the change from the first period
  function shown (k, vs) {
    const sh = vShow();
    if (sh === 'value') return vs;
    if (sh === 'growth') return vs.map((v, i) => (i ? growth(k, v, vs[i - 1]) : null));
    const fi = vs.findIndex((v) => v !== null && Number.isFinite(v));
    return vs.map((v, i) => (i < fi ? null : growth(k, v, vs[fi])));
  }
  function fmtShown (v, k, short) {
    if (v === null || !Number.isFinite(v)) return '–';
    if (vShow() === 'value') return short ? compactNum(v, k.unit) : fmtShort(v, k.unit);
    return k.unit.pct ? signed(v * 100, 2) + ' pt' : signed(v * 100, Math.abs(v) >= 1 ? 0 : 1) + '%';
  }
  let drawCount = 0;
  function drawChart (box, k, k2) {
    const W = box.clientWidth; const H = box.clientHeight;
    if (W < 80 || H < 50) return;
    const P = F.list; const n = P.length; const sh = vShow(); const type = vType();
    const a = shown(k, values(k)); const b = k2 ? shown(k2, values(k2)) : null;
    const same = b && sh !== 'value' && !!k.unit.pct === !!k2.unit.pct; // growth: one axis when both are % or both are points
    const ax = +cfg.axisSize || 11; const lab = +cfg.labelSize || 11; const axW = cfg.axisWeight || '400'; const lw = cfg.labelWeight || '600';
    const ext = (arr, zero) => { const v = arr.filter((x) => x !== null && Number.isFinite(x)); let lo = Math.min(...v, zero ? 0 : Infinity); let hi = Math.max(...v, zero ? 0 : -Infinity); if (!v.length) { lo = 0; hi = 1; } return [lo, hi]; };
    const zero = type !== 'line' || sh !== 'value';
    let [lo, hi] = ext(same ? a.concat(b) : a, zero);
    if (type === 'line' && sh === 'value' && hi > lo) { const pad = (hi - lo) * 0.08; lo -= pad; hi += pad; if (lo < 0 && Math.min(...a.filter(Number.isFinite)) >= 0) lo = 0; }
    const labelsOn = cfg.showLabels && n <= 40;
    const T = labelsOn ? lab + 10 : 8; const B = ax + 12;
    const ticks = niceTicks(lo, hi * (labelsOn && hi > 0 ? 1.04 : 1), Math.max(2, Math.min(6, Math.floor(H / 55))));
    const tStep = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1;
    const fmtY = (v, kk) => (sh === 'value' ? axisNum(v, tStep, kk.unit) : kk.unit.pct ? signed(v * 100, tStep * 100 < 1 ? 1 : 0).replace('+0', '0') + ' pt' : (v * 100).toFixed(tStep * 100 < 1 ? 1 : 0) + '%');
    let t2 = null; let s2 = null;
    if (b && !same) { const [l2, h2] = ext(b, type !== 'line' || sh !== 'value'); t2 = niceTicks(l2, h2, ticks.length - 1); s2 = t2.length > 1 ? Math.abs(t2[1] - t2[0]) : 1; }
    const fmtY2 = (v) => (sh === 'value' ? axisNum(v, s2, k2.unit) : k2.unit.pct ? signed(v * 100, 1) + ' pt' : (v * 100).toFixed(0) + '%');
    const Lw = cfg.showYAxis ? Math.max(...ticks.map((t) => tw(fmtY(t, k), ax))) + 10 : 4;
    const Rw = t2 && cfg.showYAxis ? Math.max(...t2.map((t) => tw(fmtY2(t), ax))) + 10 : 6;
    const iw = W - Lw - Rw; const ih = H - T - B; const step = iw / n;
    const yMin = ticks[0]; const yMax = ticks[ticks.length - 1];
    const y = (v) => T + ih - ((v - yMin) / (yMax - yMin || 1)) * ih;
    const y2 = t2 ? (v) => T + ih - ((v - t2[0]) / (t2[t2.length - 1] - t2[0] || 1)) * ih : y;
    const cx = (i) => Lw + step * i + step / 2;
    const svg = el('svg', { width: W, height: H, class: 'kx-svg' }, box);
    ticks.forEach((t) => {
      if (cfg.gridlines) el('line', { x1: Lw, x2: W - Rw, y1: y(t), y2: y(t), class: t === 0 ? 'kx-zero' : 'kx-grid' }, svg);
      if (cfg.showYAxis) el('text', { x: Lw - 6, y: y(t) + ax / 3, 'text-anchor': 'end', 'font-size': ax, 'font-weight': axW, class: 'kx-axis' }, svg, fmtY(t, k));
    });
    if (t2 && cfg.showYAxis) t2.forEach((t) => el('text', { x: W - Rw + 6, y: y2(t) + ax / 3, 'font-size': ax, 'font-weight': axW, fill: cfg.compareColor }, svg, fmtY2(t)));
    if (!cfg.gridlines && yMin < 0) el('line', { x1: Lw, x2: W - Rw, y1: y(0), y2: y(0), class: 'kx-zero' }, svg);
    // x labels, thinned so they never touch
    const maxLw = Math.max(...P.map((p) => tw(p.label, ax))) + 10; const every = Math.max(1, Math.ceil(maxLw / step));
    let lastRight = -1e9;
    P.forEach((p, i) => {
      if (i % every) return;
      const wl = tw(p.label, ax); const half = wl / 2; const anchor = cx(i) + half > W ? 'end' : cx(i) - half < 0 ? 'start' : 'middle';
      const left = anchor === 'end' ? W - 1 - wl : anchor === 'start' ? 1 : cx(i) - half;
      if (left < lastRight + 6) return; lastRight = left + wl;
      el('text', { x: anchor === 'end' ? W - 1 : anchor === 'start' ? 1 : cx(i), y: H - 6, 'text-anchor': anchor, 'font-size': ax, 'font-weight': axW, class: 'kx-axis' }, svg, p.label);
    });
    const col = cfg.accent || '#2a78d6';
    const neg = (v) => sh !== 'value' && v < 0;
    // labels: the full form if (nearly) all fit, else the short one everywhere, else none
    const labelPlan = (arr, kk, room) => {
      if (!labelsOn) return null;
      const okFull = arr.filter((v, i) => v === null || tw(fmtShown(v, kk, false), lab, lw) <= room(i)).length;
      if (okFull >= arr.length * 0.9) return false;
      const okShort = arr.filter((v, i) => v === null || tw(fmtShown(v, kk, true), lab, lw) <= room(i)).length;
      return okShort >= arr.length * 0.6 ? true : null;
    };
    if (type === 'bar') {
      const bw = Math.max(1, step * Math.min(0.92, Math.max(0.2, (+cfg.barWidth || 70) / 100)));
      const where = cfg.roundWhere || 'top';
      const rad = where === 'none' ? 0 : Math.max(0, Math.min(+cfg.cornerRadius >= 30 ? Infinity : (+cfg.cornerRadius || 0), bw / 2));
      // values inside the bars when they fit there (else above, so they never disappear)
      const inPlan = cfg.labelPos === 'inside' ? labelPlan(a, k, () => bw - 4) : null;
      const inside = inPlan !== null && inPlan !== undefined;
      const plan = inside ? inPlan : labelPlan(a, k, () => step - 2);
      const raw = values(k); let lastI = -1; a.forEach((v, i) => { if (v !== null && Number.isFinite(v)) lastI = i; });
      // bar color: one color, good / bad change vs the previous period, or the latest bar highlighted (the rest lighter)
      const barColor = (v, i) => {
        if (neg(v)) return cfg.downColor;
        if (cfg.barColorMode === 'growth') { const g = i ? growth(k, raw[i], raw[i - 1]) : null; if (g === null || Math.abs(g) < 1e-9) return col; return (k.down ? g < 0 : g > 0) ? cfg.upColor : cfg.downColor; }
        if (cfg.barColorMode === 'last') return i === lastI ? col : lighten(col, 0.6);
        return col;
      };
      const barKeys = keyIdx(a);
      a.forEach((v, i) => {
        if (v === null || !Number.isFinite(v)) return;
        const x = cx(i) - bw / 2; const top = y(Math.max(0, v)); const bot = y(Math.min(0, v)); const h = Math.max(0.5, bot - top);
        const end = rad; const base = where === 'both' ? rad : 0;
        const fill = barColor(v, i);
        const node = el('path', { d: v >= 0 ? roundRect(x, top, bw, h, end, base) : roundRect(x, top, bw, h, base, end), fill, class: 'kx-mark' }, svg);
        pick(node, P[i]); hover(node, i);
        if (plan === null || plan === undefined || (barKeys && !barKeys.has(i))) return;
        const t = fmtShown(v, k, plan); const w = tw(t, lab, lw);
        if (inside && w <= bw - 4 && h >= lab + 8) {
          const ink = cfg.labelColorMode === 'custom' ? cfg.labelColor : inkOn(fill.startsWith('#') ? fill : '#ffffff');
          el('text', { x: cx(i), y: v >= 0 ? top + lab + 4 : bot - 6, 'text-anchor': 'middle', 'font-size': lab, 'font-weight': lw, fill: ink, class: 'kx-lab' }, svg, t);
        } else if (w <= step - 2) el('text', { x: cx(i), y: v >= 0 ? top - 5 : bot + lab + 2, 'text-anchor': 'middle', 'font-size': lab, 'font-weight': lw, fill: cfg.labelColor, class: 'kx-lab' }, svg, t);
      });
    } else {
      const pts = a.map((v, i) => (v === null || !Number.isFinite(v) ? null : [cx(i), y(v)])).filter(Boolean);
      const path = (list) => (cfg.lineSmooth ? smooth(list) : 'M' + list.map((q) => q.join(',')).join(' L'));
      if (pts.length) {
        const prem = cfg.look !== 'classic';
        let fillUnder = null;
        if (prem) { const gid = 'kxg' + (++drawCount); const lg = el('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, el('defs', {}, svg)); el('stop', { offset: 0, 'stop-color': col, 'stop-opacity': type === 'area' ? 0.32 : 0.2 }, lg); el('stop', { offset: 1, 'stop-color': col, 'stop-opacity': 0 }, lg); fillUnder = `url(#${gid})`; }
        if (type === 'area' || prem) el('path', { d: path(pts) + ` L${pts[pts.length - 1][0]},${y(Math.max(yMin, 0))} L${pts[0][0]},${y(Math.max(yMin, 0))} Z`, fill: fillUnder || col, opacity: fillUnder ? 1 : 0.18 }, svg);
        el('path', { d: path(pts), fill: 'none', stroke: col, 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
        if (cfg.markers && n <= 60 && !prem) a.forEach((v, i) => { if (v !== null && Number.isFinite(v)) el('circle', { cx: cx(i), cy: y(v), r: 3.2, fill: '#fff', stroke: neg(v) ? cfg.downColor : col, 'stroke-width': 2, class: 'kx-mark kx-dot' }, svg); });
        if (prem) { const lp = pts[pts.length - 1]; el('circle', { cx: lp[0], cy: lp[1], r: 9, fill: col, opacity: 0.15 }, svg); el('circle', { cx: lp[0], cy: lp[1], r: 4.5, fill: '#fff', stroke: col, 'stroke-width': 2.4 }, svg); }
        const plan = labelPlan(a, k, () => step * 1.6);
        if (plan !== null && plan !== undefined) {
          let lastR = -1e9;
          const keyI = keyIdx(a);
          a.forEach((v, i) => { if (v === null || !Number.isFinite(v) || (keyI && !keyI.has(i))) return; const t = fmtShown(v, k, plan); const w = tw(t, lab, lw); if (cx(i) - w / 2 < lastR + 4) return; lastR = cx(i) + w / 2; el('text', { x: cx(i), y: y(v) - 8, 'text-anchor': 'middle', 'font-size': lab, 'font-weight': lw, fill: cfg.labelColor, class: 'kx-lab' }, svg, t); });
        }
      }
    }
    if (b) {
      const pts = b.map((v, i) => (v === null || !Number.isFinite(v) ? null : [cx(i), y2(v)])).filter(Boolean);
      if (pts.length) {
        el('path', { d: cfg.lineSmooth ? smooth(pts) : 'M' + pts.map((q) => q.join(',')).join(' L'), fill: 'none', stroke: cfg.compareColor, 'stroke-width': 2.2, 'stroke-dasharray': '6 4', 'stroke-linecap': 'round' }, svg);
        if (n <= 60) pts.forEach((q) => el('circle', { cx: q[0], cy: q[1], r: 2.6, fill: cfg.compareColor }, svg));
      }
    }
    // hover + click target per period (lines / area; bars have their own)
    const guide = el('line', { y1: T, y2: T + ih, class: 'kx-guide', display: 'none' }, svg);
    if (type !== 'bar') P.forEach((p, i) => {
      const hit = el('rect', { x: Lw + step * i, y: T, width: step, height: ih, fill: 'transparent', class: 'kx-hit' }, svg);
      pick(hit, p); hover(hit, i, guide);
    });
    function hover (node, i, g) {
      node.addEventListener('mousemove', (e) => { if (g) { g.setAttribute('x1', cx(i)); g.setAttribute('x2', cx(i)); g.removeAttribute('display'); } showTip(e, i, k, k2); });
      node.addEventListener('mouseleave', () => { if (g) g.setAttribute('display', 'none'); hideTooltip(); });
    }
  }
  function lighten (hex, t) { const c = String(hex).replace('#', ''); if (c.length < 6) return hex; const ch = (k) => Math.round(parseInt(c.slice(k, k + 2), 16) + (255 - parseInt(c.slice(k, k + 2), 16)) * t).toString(16).padStart(2, '0'); return '#' + ch(0) + ch(2) + ch(4); }
  function inkOn (hex) { const c = String(hex).replace('#', ''); if (c.length < 6) return '#0b0b0b'; const r = parseInt(c.slice(0, 2), 16); const g = parseInt(c.slice(2, 4), 16); const b = parseInt(c.slice(4, 6), 16); return (0.299 * r + 0.587 * g + 0.114 * b) < 150 ? '#ffffff' : '#0b0b0b'; }
  // labels on the key points only (first, highest, lowest, last), so the chart stays calm
  function keyIdx (arr) {
    if (cfg.labelMode === 'all') return null;
    const ok = arr.map((v, i) => [v, i]).filter(([v]) => v !== null && Number.isFinite(v)); if (!ok.length) return new Set();
    let hi = ok[0]; let lo = ok[0]; ok.forEach((q) => { if (q[0] > hi[0]) hi = q; if (q[0] < lo[0]) lo = q; });
    return new Set([ok[0][1], ok[ok.length - 1][1], hi[1], lo[1]]);
  }
  function roundRect (x, y, w, h, rt, rb) {
    h = Math.max(0, h); rt = Math.max(0, Math.min(rt, w / 2, h)); rb = Math.max(0, Math.min(rb, w / 2, h));
    return `M${x},${y + rt} Q${x},${y} ${x + rt},${y} L${x + w - rt},${y} Q${x + w},${y} ${x + w},${y + rt} L${x + w},${y + h - rb} Q${x + w},${y + h} ${x + w - rb},${y + h} L${x + rb},${y + h} Q${x},${y + h} ${x},${y + h - rb} Z`;
  }
  // smooth but never past the points (monotone cubic): a peak in the line is a real value
  function smooth (pts) {
    const n = pts.length;
    if (n < 3) return 'M' + pts.map((p) => p.join(',')).join(' L');
    const dx = []; const sl = [];
    for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1][0] - pts[i][0]); sl.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1)); }
    const m = [sl[0]];
    for (let i = 1; i < n - 1; i++) m.push(sl[i - 1] * sl[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / sl[i - 1] + (dx[i] + 2 * dx[i - 1]) / sl[i]));
    m.push(sl[n - 2]);
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += ` C${pts[i][0] + h},${pts[i][1] + m[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - m[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
    }
    return d;
  }
  function showTip (e, i, k, k2) {
    const p = F.list[i]; const vs = values(k); const v = vs[i]; const g = i ? growth(k, v, vs[i - 1]) : null;
    let html = `<div class="kx-tt-head">${esc(p.label)}</div>`;
    html += `<div class="kx-tt-row"><span><i style="background:${esc(cfg.accent)}"></i>${esc(k.name)}</span><b>${esc(fmtFull(v, k.unit))}</b></div>`;
    if (g !== null) html += `<div class="kx-tt-row"><span>vs ${esc(F.list[i - 1].label)}</span><b>${chipHtml(k, g)}</b></div>`;
    if (vShow() === 'index') { const fi = vs.findIndex((x) => x !== null && Number.isFinite(x)); const c = growth(k, v, vs[fi]); if (c !== null && i > fi) html += `<div class="kx-tt-row"><span>vs ${esc(F.list[fi].label)}</span><b>${esc(fmtShown(c, k))}</b></div>`; }
    if (k2) { const v2 = values(k2)[i]; html += `<div class="kx-tt-row"><span><i style="background:${esc(cfg.compareColor)}"></i>${esc(k2.name)}</span><b>${esc(fmtFull(v2, k2.unit))}</b></div>`; }
    if (!k.calc) html += `<div class="kx-tt-row" style="color:var(--ink-3)"><span>${esc(AGG_NAME[aggOf(k)])} of ${p.idx.length} ${p.idx.length === 1 ? esc(model.native) : esc(model.native) + 's'}</span></div>`;
    const tt = $('tooltip'); tt.innerHTML = html; tt.hidden = false;
    const r = tt.getBoundingClientRect();
    let x = e.clientX + 14; let yy = e.clientY + 14;
    if (x + r.width > innerWidth - 4) x = e.clientX - r.width - 14;
    if (yy + r.height > innerHeight - 4) yy = Math.max(4, e.clientY - r.height - 14);
    tt.style.left = Math.max(4, x) + 'px'; tt.style.top = yy + 'px';
  }

  // ================================================================ click to filter the dashboard (the rows of a period)
  let selected = null; // Set of row keys (date values)
  let liveModel = null; let sentKeys = new Set(); let selecting = Promise.resolve(); let selPending = null; let awaitingFull = 0;
  function pick (node, p) {
    const keys = p.idx.map((i) => model.dates[i].rowKey);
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
    const box = $('chart'); if (!box) return;
    box.classList.toggle('has-sel', !!selected);
    box.querySelectorAll('[data-pick]').forEach((n) => { const ks = n.getAttribute('data-pick').split('\u001e'); n.classList.toggle('picked', !!selected && ks.length > 0 && ks.every((k) => selected.has(k))); });
  }
  function isSelfFilter (m2) {
    if (!selected || !model || !model.dates || !m2 || !m2.dates) return false;
    const now = m2.dates.map((r) => r.rowKey);
    if (!now.length || now.length >= model.dates.length) return false;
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
    const byKey = new Map(); src.dates.forEach((r) => { (byKey.get(r.rowKey) || byKey.set(r.rowKey, []).get(r.rowKey)).push(...[].concat(r.tuple)); });
    if (liveModel && ![...selected].every((k) => byKey.has(k))) { selPending = ev || {}; awaitingFull = Date.now(); doSelect([], null); setTimeout(refresh, 3000); setTimeout(refresh, 8000); return; }
    doSelect([].concat(...[...selected].map((k) => byKey.get(k) || [])), ev);
  }

  // ================================================================ numbers
  const nf = (d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  function fmtPct (p, d) { if (p === null || p === undefined || !Number.isFinite(p)) return '–'; return (p * 100).toFixed(d ?? 1) + '%'; }
  function compactNum (v, u) {
    u = u || {};
    if (!Number.isFinite(v)) return '–';
    if (u.pct) return fmtPct(v, 1);
    const neg = v < 0; const n = Math.abs(v);
    let body;
    if (u.scale > 1) { const q = n / u.scale; body = (q >= 10 ? nf(0).format(q) : nf(1).format(q)) + u.suffix; } else if (u.fixed) body = nf(n >= 100 ? 0 : 1).format(n) + (u.suffix || ''); else body = n >= 1e9 ? nf(n >= 1e10 ? 0 : 1).format(n / 1e9) + 'B' : n >= 1e6 ? nf(n >= 1e7 ? 0 : 1).format(n / 1e6) + 'M' : n >= 1e3 ? nf(n >= 1e4 ? 0 : 1).format(n / 1e3) + 'K' : nf(n % 1 ? 1 : 0).format(n);
    return (neg ? '−' : '') + (u.prefix || '') + body;
  }
  function axisNum (v, step, u) {
    u = u || {};
    if (u.pct) return fmtPct(v, step * 100 < 1 ? 1 : 0);
    if (u.scale > 1) { const q = v / u.scale; const st = step / u.scale; const d = st >= 1 ? 0 : st >= 0.1 ? 1 : 2; return (v < 0 ? '−' : '') + (u.prefix || '') + nf(d).format(Math.abs(q)) + u.suffix; }
    return compactNum(v, { ...u, fixed: false });
  }
  function fmtFull (v, u) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    const neg = v < 0; const n = Math.abs(v); u = u || {};
    let body;
    if (u.pct) body = nf(u.fixed ? u.decimals : Math.max(1, Math.min(2, u.decimals || 0) || 2)).format(n * 100) + '%';
    else if (u.scale > 1) { const q = n / u.scale; body = nf(Math.max(u.decimals || 0, 1)).format(q) + u.suffix; } else if (u.fixed) body = nf(u.decimals).format(n) + (u.suffix || '');
    else body = nf(n % 1 && n < 1000 ? Math.min(2, Math.max(1, u.decimals || 0)) : 0).format(n) + (u.suffix || '');
    return (neg ? '−' : '') + (u.prefix || '') + body;
  }
  // list / tile / labels: readable at a glance (Tableau's display unit when it has one, else K / M / B)
  function fmtShort (v, u) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    u = u || {};
    if (u.pct || u.scale > 1 || u.fixed) return fmtFull(v, u);
    const neg = v < 0; const n = Math.abs(v);
    const sc = (div, s) => { const q = n / div; return nf(q < 10 ? 2 : q < 100 ? 1 : 0).format(q) + s; };
    const body = n >= 1e9 ? sc(1e9, 'B') : n >= 1e6 ? sc(1e6, 'M') : n >= 1e4 ? sc(1e3, 'K') : nf(n % 1 ? (n < 10 ? 2 : 1) : 0).format(n);
    return (neg ? '−' : '') + (u.prefix || '') + body + (u.suffix && !/[KMB]$/.test(body) ? u.suffix : '');
  }

  // ================================================================ chrome + settings
  function applyStyle () {
    const r = document.documentElement.style;
    r.setProperty('--surface', cfg.background === 'white' ? '#ffffff' : cfg.background === 'custom' ? (cfg.bgColor || '#ffffff') : 'transparent');
    r.setProperty('--font', font());
    r.setProperty('--title-weight', cfg.titleWeight || '700'); r.setProperty('--title-color', cfg.titleColor || '#0b0b0b'); r.setProperty('--name-weight', cfg.nameWeight || '700'); r.setProperty('--name-color', cfg.nameColor || '#0b0b0b'); r.setProperty('--big-weight', cfg.bigWeight || '700'); r.setProperty('--big-color', cfg.bigColor || '#0b0b0b'); r.setProperty('--axis-color', cfg.axisColor || '#898781');
    r.setProperty('--title-size', (+cfg.titleSize || 15) + 'px'); r.setProperty('--name-size', (+cfg.nameSize || 17) + 'px'); r.setProperty('--big-size', (+cfg.bigSize || 28) + 'px');
    r.setProperty('--accent', cfg.accent || '#2a78d6'); r.setProperty('--up', cfg.upColor || '#1e8e4f'); r.setProperty('--down', cfg.downColor || '#d23f3f');
    r.setProperty('--pick', `color-mix(in srgb, ${cfg.accent || '#2a78d6'} 11%, white)`);
    // premium look: the untouched defaults become the lighter hero style (your own sizes / weights / colors stay)
    const prem = cfg.look !== 'classic';
    document.body.classList.toggle('premium', prem);
    if (prem) {
      if (+cfg.bigSize === 28) r.setProperty('--big-size', '44px');
      if ((cfg.bigWeight || '700') === '700') r.setProperty('--big-weight', '300');
      if (+cfg.nameSize === 17) r.setProperty('--name-size', '15px');
      if ((cfg.nameWeight || '700') === '700') r.setProperty('--name-weight', '600');
      if ((cfg.nameColor || '#0b0b0b') === '#0b0b0b') r.setProperty('--name-color', '#565a63');
    }
  }
  function hideTooltip () { const t = $('tooltip'); if (t) t.hidden = true; }
  function showEmpty (html) { const e = $('empty'); e.innerHTML = `<div>${html}</div>`; e.hidden = false; }
  function loadSettings () {
    let saved = {};
    try { const raw = tableau.extensions.settings.get('config'); if (raw) saved = JSON.parse(raw); } catch (e) { /* none */ }
    cfg = { ...DEFAULTS, ...saved };
    cfg.kpis = cfg.kpis && typeof cfg.kpis === 'object' ? cfg.kpis : {};
    cfg.formulas = Array.isArray(cfg.formulas) ? cfg.formulas : [];
    cfg.order = Array.isArray(cfg.order) ? cfg.order : [];
    cfg.grains = Array.isArray(cfg.grains) ? cfg.grains : GRAINS.slice();
    kpiCache = null;
  }
  async function openFormatDialog () {
    const url = new URL('format.html' + window.location.search, window.location.href).href;
    let c2 = { kpis: [] };
    if (model && model.base) {
      kpiCache = null;
      c2 = { native: model.native, isDate: model.isDate, kpis: model.base.map((b) => { const sp = splitName(b.raw); return { id: b.id, raw: b.raw, field: b.field, name: sp.name, group: sp.group, auto: guessGroup(sp.name), agg: guessAgg(b), down: guessDown(sp.name), pct: !!b.unit.pct }; }) };
    }
    try { await tableau.extensions.ui.displayDialogAsync(url, JSON.stringify({ ctx: c2, defaults: DEFAULTS }), { width: 620, height: 760 }); } catch (e) { if (!(tableau.ErrorCodes && e.errorCode === tableau.ErrorCodes.DialogClosedByUser)) console.error(e); }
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
    return { prefix, suffix: pct ? '' : suffix, pct, scale, decimals: dm ? dm[1].length : 0 };
  }
  function esc (s) { return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
  function debounce (fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  { const v = document.querySelector('meta[name="ext-version"]'); console.log('[' + document.title + '] version', v ? v.content : '?'); }
  init();
})();
