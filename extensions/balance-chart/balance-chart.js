/* Balance Chart – Tableau Viz Extension
 * Balances over time. Balances don't add up over time: a week / month / quarter / year shows the balance on the
 * LAST day of it (each account carries its last known balance forward).
 * Data: each account its own measure on the Accounts shelf (one row per day), or one Balance measure + Color.
 * Header: the total (latest day, or the period you hover) with its Day / Week / Month / Year change, and a light
 * panel with each account's balance and % share; click an account to hide / show it.
 * Toolbar above the chart: date range, Day / Week / Month / Quarter / Year, chart type (area, bars, lines, 100%).
 * Click the chart to filter the dashboard (works with one dashboard-wide action that also targets this sheet).
 */
/* global tableau, ExtMenu */
'use strict';

(function () {
  const PALETTE = ['#9fdde0', '#a9d6f0', '#f2a6b6', '#9aa0c8', '#f1dd9c', '#b9dfa8', '#d7b8e6', '#f6c49a', '#c8c3bb', '#8fc1e3'];
  const GRAINS = ['day', 'week', 'month', 'quarter', 'year'];
  const GRAIN_NAME = { day: 'Day', week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' };
  const DEFAULTS = {
    dateFmt: 'dmy2', // how dates read: DD-MMM-YY by default (shared/std-kit.js), "classic" = the old 16 Dec 2026
    title: '', showTitle: true,
    chartType: 'area', // area | bar | line
    mode: 'stack', // stack | pct (100%: each account's share of the total)
    grain: 'auto', weekStart: 0,
    range: 'all', rangeN: 30, rangeAnchor: 'data', rangeFrom: '', rangeTo: '',
    grains: ['day', 'week', 'month', 'quarter', 'year'],
    btnRange: true, btnGrain: true, btnType: true, btnMode: true,
    toolbarPos: 'chart', // chart (a bar above the chart) | top (next to the title)
    // header
    showBig: true, bigFormat: 'mn', // mn (4,126 Mn) | bn (4.13 Bn) | short (auto K / Mn / Bn) | full
    showChanges: true, changes: ['day', 'week', 'month', 'year'],
    compare: 'period', // period: vs the end of the previous day / week / month … | rolling: vs 1 / 7 / 30 / 91 / 365 days ago
    changeDecimals: 2,
    showPanel: true, panelPos: 'right', // right | below
    amountFormat: 'full', // full | short | mn
    showShare: true, showShareBar: true, panelColor: '#f6f6f3',
    panelWidth: 420, // px (the panel sits on the right, the space between it and the total stays free)
    // chart
    lineSmooth: true, lineWidth: 2, showLine: true, // a thin line on the top edge of the stacked area
    markers: false, // dots on lines
    roundWhere: 'top', // top | both | none (bars)
    cornerRadius: 4, barWidth: 72, showTotals: false, // total above each bar
    gridlines: true, showYAxis: true,
    names: {}, colors: {}, order: [], hidden: [], // per account (by its field)
    // text
    fontFamily: 'system', titleSize: 15, titleWeight: '500', titleColor: '#52514e',
    bigSize: 40, bigWeight: '400', bigColor: '#0b0b0b', chipSize: 14,
    panelSize: 12, nameWeight: '600', nameColor: '#0b0b0b', amountColor: '#0b0b0b',
    labelSize: 11, labelWeight: '600', labelColor: '#52514e',
    axisSize: 11, axisWeight: '400', axisColor: '#898781',
    upColor: '#1e8e4f', downColor: '#d23f3f',
    background: 'transparent', bgColor: '#ffffff'
  };

  let cfg = { ...DEFAULTS };
  let worksheet = null;
  let model = null; let lastData = null;
  let view = {}; // the viewer's choices this session: grain, type, range, hidden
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
    const ro = new ResizeObserver(debounce(() => { if (model && (document.body.clientWidth !== drawn.w || document.body.clientHeight !== drawn.h)) render(); }, 60));
    ro.observe(document.body);
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.bc-pop, [data-range-btn]')) closeRange();
      if (selected && !e.target.closest('[data-pick], .bc-controls, .bc-toolbar, .bc-pop, .bc-summary')) { selected = null; sendSelection(); paintSelection(); }
    });
    $('toolbar').addEventListener('click', onControl); $('topControls').addEventListener('click', onControl);
    $('summary').addEventListener('click', onSummaryClick);
    // Tableau Server draws a blue focus border while the extension has the keyboard focus: hand it back after a click
    document.addEventListener('pointerup', (ev) => setTimeout(() => {
      if (ev.button !== 0 || document.querySelector('.ext-menu')) return; // right-click: keep the Format Extension menu open
      const a = document.activeElement;
      if ((a && a.matches && a.matches('input, select, textarea')) || $('rangePop')) return;
      try { window.parent.focus(); } catch (e) { /* not allowed here */ }
    }, 0));
    ExtMenu.attach(() => { hideTooltip(); return [ExtMenu.authoring() && { label: 'Format Extension…', icon: 'format', action: openFormatDialog }]; });
    load();
  }
  const VIEW_OF = { grain: 'grain', chartType: 'type', mode: 'mode', range: 'range', rangeN: 'range', rangeAnchor: 'range', rangeFrom: 'range', rangeTo: 'range' };
  function settingsChanged () {
    const before = { ...cfg };
    loadSettings();
    let dropped = false;
    for (const k in VIEW_OF) if (before[k] !== cfg[k] && view[VIEW_OF[k]] !== undefined) { delete view[VIEW_OF[k]]; dropped = true; }
    if (JSON.stringify(before.hidden) !== JSON.stringify(cfg.hidden) && view.hidden) { delete view.hidden; dropped = true; }
    model = model && model.raw ? buildModel(model.raw.data, model.raw.enc) : model; // names / order may have changed
    if (dropped) saveView();
    render();
  }
  const viewKey = () => 'balancechart.view.' + (worksheet && worksheet.name) + '.' + location.pathname;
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
    await selecting;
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

  // ================================================================ model: days × accounts, each account's balance carried forward
  // ---------------------------------------------------------------- standard: the Filters shelf as drop-downs (shared/std-kit.js)
  let SK_ENC = null; const SK_VIEW = (typeof view !== 'undefined') ? null : {};
  const SF = StdKit.filters({
    anchor: () => document.getElementById('chart'),
    cfg: () => cfg, view: () => (SK_VIEW || view),
    saveView: () => { try { if (typeof saveView === 'function') saveView(); } catch (er) { /* n/a */ } },
    authoring: () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (er) { return false; } },
    saveCfg: (next) => { cfg = next; try { tableau.extensions.settings.set('config', JSON.stringify(next)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (er) { /* n/a */ } },
    onChange: () => { if (lastData) { try { model = buildModel(lastData, SK_ENC); } catch (er) { model = { error: er.message }; } } render(); }
  });
  function buildModel (data, enc) { SK_ENC = enc; return buildModelCore(SF.prepare(data, enc), enc); }
  function buildModelCore (data, enc) {
    const { rows, columns } = data;
    const dF = enc.date && enc.date[0]; const aF = enc.accounts || []; const cF = enc.color && enc.color[0];
    if (!dF || !aF.length) return { empty: true, need: [!dF && 'a <b>Date</b> (DAY level)', !aF.length && 'your account balances onto <b>Accounts</b> (one measure per account)'].filter(Boolean) };
    if (!rows.length) return { empty: true, noData: true };
    const names = columns.map((c) => c.fieldName);
    const taken = new Set();
    const key = (f) => { if (!f) return null; const k = resolve(f.name, names.filter((n) => !taken.has(n))) || resolve(f.name, names); if (k) taken.add(k); return k; };
    const dK = key(dF);
    const aK = aF.map((f) => ({ f, k: key(f) })).filter((x) => x.k);
    const wide = aK.length > 1 || !cF; // each account its own measure
    const cK = wide ? null : key(cF);
    const members = new Map(); let sample = null; const byDay = new Map();
    const addMember = (id, raw) => { if (!members.has(id)) members.set(id, { id, raw, seen: members.size }); };
    if (wide) aK.forEach((a) => addMember(a.k, cleanName(a.k).trim()));
    rows.forEach((r) => {
      const t = parseDate(r[dK]); if (t === null) return;
      if (!byDay.has(t)) byDay.set(t, { t, vals: new Map(), tuples: [], rowKeys: [] });
      const d = byDay.get(t);
      const put = (id, dv) => { const v = toNumber(dv); if (v === null) return; if (dv.formattedValue && (!sample || Math.abs(v) > Math.abs(sample.y))) sample = { text: dv.formattedValue, y: v }; d.vals.set(id, (d.vals.get(id) || 0) + v); };
      if (wide) { aK.forEach((a) => put(a.k, r[a.k])); d.rowKeys.push(String(r[dK].value)); } else { const mem = formatted(r[cK]) || 'Null'; addMember(mem, mem); put(mem, r[aK[0].k]); d.rowKeys.push(String(r[dK].value) + '\u001f' + mem); }
      d.tuples.push(...(r.__tupleIds || [r.__tupleId]));
    });
    if (!byDay.size) return { empty: true, notDate: true };
    const days = [...byDay.values()].sort((a, b) => a.t - b.t);
    // accounts in Format order (else as on the shelf), with their display names
    const ord = new Map((cfg.order || []).map((id, i) => [id, i]));
    const mems = [...members.values()].sort((a, b) => (ord.has(a.id) ? ord.get(a.id) : 1e6 + a.seen) - (ord.has(b.id) ? ord.get(b.id) : 1e6 + b.seen));
    mems.forEach((m) => { m.name = (cfg.names && cfg.names[m.id]) || m.raw; });
    const bal = mems.map((m) => { let last = null; return days.map((d) => { if (d.vals.has(m.id)) last = d.vals.get(m.id); return last; }); });
    const ts = days.map((d) => d.t); const dd = (t) => new Date(t);
    let native = 'day';
    if (ts.every((t) => dd(t).getUTCMonth() === 0 && dd(t).getUTCDate() === 1) && ts.length > 1) native = 'year';
    else if (ts.every((t) => dd(t).getUTCDate() === 1 && dd(t).getUTCMonth() % 3 === 0) && hasGap(ts, 80)) native = 'quarter';
    else if (ts.every((t) => dd(t).getUTCDate() === 1)) native = 'month';
    else if (hasGap(ts, 6.5) && new Set(ts.map((t) => dd(t).getUTCDay())).size === 1) native = 'week';
    return { raw: { data, enc }, days, members: mems, bal, native, wide, hasColor: mems.length > 1, unit: detectUnit(sample && sample.text, sample && sample.y), valueName: wide ? 'Total Balance' : cleanName(aF[0].name) };
  }
  function hasGap (ts, days) { for (let i = 1; i < ts.length; i++) if ((ts[i] - ts[i - 1]) / 864e5 < days) return false; return ts.length > 1; }
  const memColor = (m, i) => (cfg.colors[m.id] || PALETTE[i % PALETTE.length]);
  const hiddenSet = () => new Set(Array.isArray(view.hidden) ? view.hidden : (cfg.hidden || []));
  const visible = () => { const h = hiddenSet(); return model.members.map((m, j) => ({ ...m, j })).filter((m) => !h.has(m.id)); };

  // ---------------------------------------------------------------- periods: the balance on the last day of each
  function grainsOffered () { const min = GRAINS.indexOf(model.native); return GRAINS.filter((g, i) => i >= min && (cfg.grains || GRAINS).includes(g)); }
  function currentGrain () {
    const offered = grainsOffered();
    const want = view.grain || (cfg.grain === 'auto' ? model.native : cfg.grain);
    if (offered.includes(want)) return want;
    return offered.find((g) => GRAINS.indexOf(g) >= GRAINS.indexOf(want)) || offered[offered.length - 1] || model.native;
  }
  const vType = () => { const t = view.type || cfg.chartType; return t === 'pct' ? 'area' : t; }
  const vMode = () => (view.mode || ((view.type || cfg.chartType) === 'pct' ? 'pct' : cfg.mode)) === 'pct' && model && model.hasColor ? 'pct' : 'stack';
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
    const s = periodStart(t, g); const d = new Date(s); const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    if (g === 'year') return Date.UTC(y + 1, 0, 1) - DAY;
    if (g === 'quarter') return Date.UTC(y, m + 3, 1) - DAY;
    if (g === 'month') return Date.UTC(y, m + 1, 1) - DAY;
    if (g === 'week') return s + 6 * DAY;
    return s;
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
    return dm + (oneYear ? '' : ` ${String(y).slice(2)}`);
  }
  const fmtDay = (t) => { const d = new Date(t); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  let P = null; let span = null; // periods shown; the day indexes in the date range
  function periods () {
    const g = currentGrain(); const rb = rangeBounds();
    const idx = []; model.days.forEach((d, i) => { if (!rb || (d.t >= rb.from && d.t <= rb.to)) idx.push(i); });
    span = idx.length ? { first: idx[0], last: idx[idx.length - 1] } : null;
    const map = new Map();
    idx.forEach((i) => { const k = periodStart(model.days[i].t, g); if (!map.has(k)) map.set(k, { t: k, idx: [] }); map.get(k).idx.push(i); });
    const list = [...map.values()].sort((a, b) => a.t - b.t);
    const oneYear = new Set(list.map((p) => new Date(p.t).getUTCFullYear())).size === 1;
    list.forEach((p) => {
      p.end = p.idx[p.idx.length - 1]; // the period's last day with data: its balance
      p.vals = model.bal.map((b) => b[p.end] || 0);
      p.partial = g !== model.native && periodEnd(p.t, g) > model.days[p.end].t;
      p.label = periodLabel(p.t, g, oneYear);
      p.full = (g === 'day' ? fmtDay(p.t) : p.label) + (p.partial ? ` (to ${fmtDay(model.days[p.end].t)})` : '');
    });
    return list;
  }
  const totalOf = (vals) => visible().reduce((a, m) => a + (vals[m.j] || 0), 0);

  // ---------------------------------------------------------------- changes (as of the last day in the range)
  const CHANGE = { day: ['Day', 1], week: ['Week', 7], month: ['Month', 30], quarter: ['Quarter', 91], year: ['Year', 365] };
  function changeCols () { const nat = GRAINS.indexOf(model.native); return (cfg.changes || []).filter((k) => CHANGE[k] && GRAINS.indexOf(k) >= nat); }
  // the day to compare the latest balance with: the end of the previous day / week / month … or N days ago
  function refIndex (L, kind) {
    const days = model.days; const t = days[L].t;
    if (cfg.compare === 'rolling') { const target = t - CHANGE[kind][1] * DAY; let j = -1; for (let i = L - 1; i >= 0; i--) if (days[i].t <= target) { j = i; break; } return j; }
    if (kind === 'day' || kind === model.native) return L - 1;
    const s = periodStart(t, kind); let j = -1; for (let i = L - 1; i >= 0; i--) if (days[i].t < s) { j = i; break; } return j;
  }
  const change = (now, then) => (then === null || then === undefined || !Number.isFinite(then) || then === 0 || now === null ? null : (now - then) / Math.abs(then));

  // ================================================================ render
  let drawn = { w: 0, h: 0 }; let hoverI = null;
  function render () { renderCore(); try { SF.draw(); } catch (er) { console.warn(er); } }
  function renderCore () {
    hideTooltip(); applyStyle(); closeRange();
    $('chart').innerHTML = ''; $('summary').innerHTML = ''; $('empty').hidden = true;
    if (!model) return;
    try { renderInner(); } catch (e) { console.error(e); $('chart').innerHTML = ''; showEmpty('<b>Could not draw the chart.</b><br>' + esc(e.message || String(e))); }
    drawn = { w: document.body.clientWidth, h: document.body.clientHeight };
    paintSelection();
  }
  function renderInner () {
    if (model.error) { chrome(false); return showEmpty('<b>Something went wrong.</b><br>' + esc(model.error)); }
    if (model.empty) {
      chrome(false);
      return showEmpty(model.noData ? '<b>No data</b> for the current filters.' : model.notDate ? 'The <b>Date</b> must be a real date (exact date or DAY(date)).' : `Drag ${model.need.join(' and ')} onto the Marks card.<br><span style="color:var(--ink-3)">Tip: select all the account measures in the Data pane and drag them onto Accounts together.</span>`);
    }
    P = periods(); hoverI = null;
    chrome(true);
    if (!P.length) return showEmpty(`<b>No data</b> in ${esc(rangeName(vRange()).toLowerCase())}.`);
    drawSummary();
    const box = $('chart'); const W = box.clientWidth; const H = box.clientHeight;
    if (W < 80 || H < 50) return;
    draw(box, W, H);
  }
  const I = {
    cal: '<svg viewBox="0 0 14 14"><rect x="1.5" y="2.5" width="11" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M1.5 5.5h11M4.5 1v3M9.5 1v3" stroke="currentColor" stroke-width="1.3"/></svg>',
    caret: '<svg viewBox="0 0 12 12" style="width:10px;height:10px"><path d="M2.5 4.5 L6 8 L9.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    area: '<svg viewBox="0 0 14 14"><path d="M1 13 L1 8 L5 5 L9 7 L13 3 L13 13 Z" fill="currentColor" opacity=".45"/><path d="M1 13 L1 10.5 L5 9 L9 10 L13 8 L13 13 Z" fill="currentColor"/></svg>',
    bar: '<svg viewBox="0 0 14 14"><rect x="1" y="7" width="3" height="6" fill="currentColor"/><rect x="5.5" y="3" width="3" height="10" fill="currentColor"/><rect x="10" y="5" width="3" height="8" fill="currentColor"/><rect x="1" y="5" width="3" height="2" fill="currentColor" opacity=".45"/><rect x="5.5" y="1" width="3" height="2" fill="currentColor" opacity=".45"/><rect x="10" y="3" width="3" height="2" fill="currentColor" opacity=".45"/></svg>',
    line: '<svg viewBox="0 0 14 14"><path d="M1 11 L5 6 L8 8 L13 2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M1 12.5 L5 10.5 L8 11.5 L13 9" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".5"/></svg>'
  };
  // title; the buttons go on a bar above the chart (or next to the title)
  function chrome (on) {
    $('title').textContent = on && cfg.showTitle ? (cfg.title || model.valueName || '') : '';
    const bar = $('toolbar'); const top = $('topControls');
    bar.innerHTML = ''; top.innerHTML = '';
    if (!on) { $('header').hidden = !$('title').textContent; return; }
    let left = ''; let right = '';
    if (cfg.btnRange) {
      const rb = rangeBounds(); const r = vRange();
      left += `<button type="button" data-range-btn class="bc-ghost${r.kind !== 'all' ? ' on' : ''}" title="Date range">${I.cal}${esc(rangeName(r))}${rb ? `<small>${esc(fmtDay(rb.from) + ' – ' + fmtDay(rb.to))}</small>` : ''}${I.caret}</button>`;
    }
    const gs = grainsOffered();
    if (cfg.btnGrain && gs.length > 1) left += `<span class="bc-seg" data-ctl="grain">${gs.map((g) => `<button type="button" data-v="${g}" class="${g === currentGrain() ? 'on' : ''}" title="${GRAIN_NAME[g]}: the balance at the end of each ${g}">${GRAIN_NAME[g]}</button>`).join('')}</span>`;
    if (cfg.btnType) {
      const types = [['area', 'Area', I.area], ['bar', 'Bars', I.bar], ['line', 'Lines', I.line]];
      right += `<span class="bc-seg" data-ctl="type">${types.map(([v, t, ic]) => `<button type="button" data-v="${v}" class="${v === vType() ? 'on' : ''}" title="${esc(t)}" aria-label="${esc(t)}">${ic}</button>`).join('')}</span>`;
    }
    if (cfg.btnMode && model.hasColor) {
      right += `<span class="bc-seg" data-ctl="mode">${[['stack', 'Stacked', 'Balances stacked'], ['pct', '100%', 'Each account\'s share of the total']].map(([v, t, tip]) => `<button type="button" data-v="${v}" class="${v === vMode() ? 'on' : ''}" title="${esc(tip)}">${t}</button>`).join('')}</span>`;
    }
    if (cfg.toolbarPos === 'top') top.innerHTML = left + right;
    else if (left || right) bar.innerHTML = left + '<span class="sp"></span>' + right;
    $('header').hidden = !$('title').textContent && !top.innerHTML;
  }
  function onControl (e) {
    if (e.target.closest('[data-range-btn]')) { e.stopPropagation(); toggleRange(e.target.closest('[data-range-btn]')); return; }
    const b = e.target.closest('[data-v]'); const g = e.target.closest('[data-ctl]'); if (!b || !g) return;
    view[g.dataset.ctl] = b.dataset.v; saveView(); saveStartView();
    if (g.dataset.ctl === 'grain') { selected = null; sendSelection(); }
    render();
  }

  // ---------------------------------------------------------------- header: big total + its changes, the accounts panel
  function drawSummary () {
    const box = $('summary');
    if (!cfg.showBig && !cfg.showPanel) { box.innerHTML = ''; return; }
    const p = P[hoverI === null ? P.length - 1 : hoverI];
    const vis = visible(); const h = hiddenSet();
    const total = totalOf(p.vals);
    const L = span ? span.last : model.days.length - 1;
    let html = '';
    if (cfg.showBig) {
      const cols = cfg.showChanges ? changeCols() : [];
      const totAt = (j) => vis.reduce((a, m) => a + (model.bal[m.j][j] || 0), 0);
      const now = totAt(L);
      const chips = cols.map((k) => {
        const j = refIndex(L, k); const g = j < 0 ? null : change(now, totAt(j));
        const c = g === null || Math.abs(g) < 5e-5 ? 'flat' : g > 0 ? 'up' : 'down';
        return `<span class="bc-chip" title="${j < 0 ? 'No data that far back' : esc(CHANGE[k][0]) + ' change: vs ' + esc(fmtDay(model.days[j].t)) + (cfg.compare === 'rolling' ? '' : ' (end of the previous ' + k + ')')}"><em>${CHANGE[k][0]}</em><b class="${c}">${g === null ? '–' : (Math.abs(g) < 5e-5 ? '' : g > 0 ? '▲ ' : '▼ ') + (Math.abs(g) * 100).toFixed(+cfg.changeDecimals || 0) + '%'}</b></span>`;
      }).join('');
      const sub = hoverI === null ? `Latest: ${fmtDay(model.days[p.end].t)}` : esc(p.full);
      // a reminder when accounts are left out of the total (clicked away in the panel)
      // short names ("Corporate Balance" → Corporate, "Daily Savings Account" → Daily Savings) so the note stays small
      const off = model.members.filter((m) => h.has(m.id)).map((m) => m.name.replace(/\b(accounts?|balances?)\b/gi, '').replace(/\s+/g, ' ').trim() || m.name);
      const note = off.length && model.hasColor ? `<div class="bc-excl" title="The total, the changes and the shares leave these out"><span>Excluding ${esc(listNames(off))}</span><button type="button" data-showall>Show all</button></div>` : '';
      html += `<div class="bc-bigbox"><div class="bc-big">${esc(fmtBig(total))}<small>${sub}</small></div>${chips ? `<div class="bc-chips">${chips}</div>` : ''}${note}</div>`;
    }
    if (cfg.showPanel && model.hasColor) {
      html += `<div class="bc-panel${cfg.showShare ? '' : ' noshare'}${cfg.showShareBar ? '' : ' nobar'}">` + model.members.map((m, j) => {
        const off = h.has(m.id); const v = p.vals[j]; const sh = !off && total ? v / total : 0;
        return `<div class="bc-acc${off ? ' off' : ''}" data-m="${esc(m.id)}" title="Click to ${off ? 'show' : 'hide'} ${esc(m.name)}"><i style="background:${memColor(m, j)}"></i><span class="nm">${esc(m.name)}</span><span class="am">${esc(fmtAmount(v))}</span>${cfg.showShare ? `<span class="sh">${off ? '–' : (sh * 100).toFixed(2) + '%'}</span>` : ''}<span class="sb"><b style="width:${(sh * 100).toFixed(1)}%;background:${darker(memColor(m, j), 0.85)}"></b></span></div>`;
      }).join('') + '</div>';
    }
    box.innerHTML = html;
    box.classList.toggle('hovering', hoverI !== null);
    box.classList.toggle('stack', cfg.panelPos === 'below' || (cfg.showBig && cfg.showPanel && document.body.clientWidth < 760));
  }
  const listNames = (a) => (a.length === 1 ? a[0] : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  function onSummaryClick (e) {
    if (e.target.closest('[data-showall]')) { e.stopPropagation(); view.hidden = []; saveView(); if (authoring()) { cfg = { ...cfg, hidden: [] }; try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (er) { /* n/a */ } } render(); return; }
    const row = e.target.closest('.bc-acc'); if (!row) return;
    e.stopPropagation();
    const h = hiddenSet(); const id = row.dataset.m;
    if (h.has(id)) h.delete(id); else { if (model.members.length - h.size <= 1) return; h.add(id); } // keep at least one
    view.hidden = [...h]; saveView();
    if (authoring()) { cfg = { ...cfg, hidden: [...h] }; try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (er) { /* n/a */ } }
    render();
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
    const step0 = (hi - lo) / Math.max(1, count); const mag = Math.pow(10, Math.floor(Math.log10(step0))); const err = step0 / mag;
    const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
    const a = Math.floor(lo / step) * step; const b = Math.ceil(hi / step) * step;
    const out = []; for (let v = a; v <= b + step / 2; v += step) out.push(+v.toFixed(10)); return out;
  }
  // smooth but never past the points (monotone cubic)
  function curve (pts, move) {
    const n = pts.length; if (!n) return '';
    const start = (move ? 'M' : 'L') + pts[0][0] + ',' + pts[0][1];
    if (!cfg.lineSmooth || n < 3) return start + pts.slice(1).map((q) => ' L' + q[0] + ',' + q[1]).join('');
    const dx = []; const sl = [];
    for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1][0] - pts[i][0]); sl.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1)); }
    const m = [sl[0]];
    for (let i = 1; i < n - 1; i++) m.push(sl[i - 1] * sl[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / sl[i - 1] + (dx[i] + 2 * dx[i - 1]) / sl[i]));
    m.push(sl[n - 2]);
    let d = start;
    for (let i = 0; i < n - 1; i++) { const h = dx[i] / 3; d += ` C${pts[i][0] + h},${pts[i][1] + m[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - m[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`; }
    return d;
  }
  function draw (box, W, H) {
    const type = vType(); const vis = visible(); const n = P.length;
    const pct = vMode() === 'pct'; const stacked = type !== 'line';
    const ax = +cfg.axisSize || 11; const axW = cfg.axisWeight || '400'; const lab = +cfg.labelSize || 11; const lw = cfg.labelWeight || '600';
    let hi = 0; let lo = 0;
    P.forEach((p) => { if (stacked) hi = Math.max(hi, totalOf(p.vals)); else vis.forEach((m) => { hi = Math.max(hi, p.vals[m.j]); lo = Math.min(lo, p.vals[m.j]); }); });
    if (pct && !stacked) { hi = 0; P.forEach((p) => { const t = totalOf(p.vals); vis.forEach((m) => { hi = Math.max(hi, t ? p.vals[m.j] / t : 0); }); }); }
    if (pct && stacked) { lo = 0; hi = 1; }
    const showTot = type === 'bar' && cfg.showTotals && !pct;
    const ticks = pct && stacked ? (H < 200 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]) : niceTicks(lo, hi * (showTot ? 1.08 : 1.03), Math.max(2, Math.min(5, Math.floor(H / 55))));
    const tStep = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
    const fmtY = (v) => (pct ? (v * 100).toFixed(tStep < 0.01 ? 1 : 0) + '%' : axisNum(v, tStep));
    const yMin = ticks[0]; const yMax = ticks[ticks.length - 1];
    const Lw = cfg.showYAxis ? Math.max(...ticks.map((t) => tw(fmtY(t), ax, axW))) + 10 : 4; const R = 6; const T = showTot ? lab + 10 : 6; const B = ax + 12;
    const iw = W - Lw - R; const ih = H - T - B;
    const bars = type === 'bar'; const step = bars ? iw / n : (n > 1 ? iw / (n - 1) : iw);
    const cx = (i) => (bars ? Lw + step * i + step / 2 : n > 1 ? Lw + step * i : Lw + iw / 2);
    const y = (v) => T + ih - ((v - yMin) / (yMax - yMin || 1)) * ih;
    const svg = el('svg', { width: W, height: H, class: 'bc-svg' }, box);
    ticks.forEach((t) => {
      if (cfg.gridlines) el('line', { x1: Lw, x2: W - R, y1: y(t), y2: y(t), class: t === 0 ? 'bc-zero' : 'bc-grid' }, svg);
      if (cfg.showYAxis) el('text', { x: Lw - 6, y: y(t) + ax / 3, 'text-anchor': 'end', 'font-size': ax, 'font-weight': axW, class: 'bc-axis' }, svg, fmtY(t));
    });
    const maxLw = Math.max(...P.map((p) => tw(p.label, ax, axW))) + 12; const every = Math.max(1, Math.ceil(maxLw / Math.max(1, bars ? step : iw / Math.max(1, n))));
    let lastRight = -1e9;
    P.forEach((p, i) => {
      if (i % every) return;
      const w = tw(p.label, ax, axW); const x = cx(i); const anchor = x + w / 2 > W ? 'end' : x - w / 2 < 0 ? 'start' : 'middle';
      const left = anchor === 'end' ? W - 1 - w : anchor === 'start' ? 1 : x - w / 2; if (left < lastRight + 6) return; lastRight = left + w;
      el('text', { x: anchor === 'end' ? W - 1 : anchor === 'start' ? 1 : x, y: H - 6, 'text-anchor': anchor, 'font-size': ax, 'font-weight': axW, class: 'bc-axis' }, svg, p.label);
    });
    const share = (p, v) => { const t = totalOf(p.vals); return t ? v / t : 0; };
    if (bars) {
      const bw = Math.max(1, step * Math.min(0.95, Math.max(0.2, (+cfg.barWidth || 72) / 100)));
      const where = cfg.roundWhere || 'top';
      const rad = where === 'none' ? 0 : Math.max(0, Math.min(+cfg.cornerRadius >= 30 ? Infinity : (+cfg.cornerRadius || 0), bw / 2));
      const defs = el('defs', {}, svg); const uid = 'bc' + (++drawCount);
      P.forEach((p, i) => {
        let acc = 0; const x0 = cx(i) - bw / 2; const sum = totalOf(p.vals); const k = pct && sum ? 1 / sum : 1; const tot = sum * k;
        let g = svg;
        // the whole bar is cut to one rounded shape, so the rounding shows even when the top account is thin
        if (rad && tot > 0) { const cp = el('clipPath', { id: uid + 'c' + i }, defs); el('path', { d: roundRect(x0, y(tot), bw, y(0) - y(tot), rad, where === 'both' ? rad : 0) }, cp); g = el('g', { 'clip-path': `url(#${uid}c${i})` }, svg); }
        vis.forEach((m) => {
          const v = (p.vals[m.j] || 0) * k; if (!v) return; const a = acc; acc += v;
          const node = el('rect', { x: x0, y: y(acc), width: bw, height: Math.max(0.5, y(a) - y(acc)), fill: memColor(m, m.j), class: 'bc-mark' }, g);
          pick(node, p); hover(node, i);
        });
        if (showTot && tot > 0) { const t = compactNum(tot); if (tw(t, lab, lw) <= step) el('text', { x: cx(i), y: y(tot) - 5, 'text-anchor': 'middle', 'font-size': lab, 'font-weight': lw, fill: cfg.labelColor || '#52514e', class: 'bc-lab' }, svg, t); }
      });
    } else {
      const base = P.map(() => 0);
      vis.forEach((m, k) => {
        const color = memColor(m, m.j);
        if (type === 'line') {
          const pts = P.map((p, i) => [cx(i), y(pct ? share(p, p.vals[m.j] || 0) : (p.vals[m.j] || 0))]);
          el('path', { d: curve(pts, true), fill: 'none', stroke: darker(color, 0.82), 'stroke-width': +cfg.lineWidth || 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
          if (cfg.markers && n <= 90) pts.forEach((q) => el('circle', { cx: q[0], cy: q[1], r: 2.8, fill: darker(color, 0.82) }, svg));
          return;
        }
        const top = P.map((p, i) => base[i] + (p.vals[m.j] || 0));
        const yy = (p, v) => y(pct ? share(p, v) : v);
        const up = P.map((p, i) => [cx(i), yy(p, top[i])]); const dn = P.map((p, i) => [cx(i), yy(p, base[i])]).reverse();
        if (n > 1) el('path', { d: curve(up, true) + ' ' + curve(dn, false) + ' Z', fill: color, stroke: '#fff', 'stroke-width': 0.6, class: 'bc-area' }, svg);
        if (cfg.showLine && k === vis.length - 1 && !pct && n > 1) el('path', { d: curve(up, true), fill: 'none', stroke: darker(color, 0.78), 'stroke-width': Math.max(1, (+cfg.lineWidth || 2) * 0.7) }, svg);
        top.forEach((v, i) => { base[i] = v; });
      });
      const guide = el('line', { y1: T, y2: T + ih, class: 'bc-guide', display: 'none' }, svg);
      const hw = n > 1 ? step : iw;
      P.forEach((p, i) => {
        const x0 = Math.max(Lw, cx(i) - hw / 2); const hit = el('rect', { x: x0, y: T, width: Math.max(1, Math.min(hw, W - R - x0)), height: ih, fill: 'transparent', class: 'bc-hit' }, svg);
        pick(hit, p); hover(hit, i, guide);
      });
    }
    function hover (node, i, guide) {
      node.addEventListener('mousemove', (e) => { if (guide) { guide.setAttribute('x1', cx(i)); guide.setAttribute('x2', cx(i)); guide.removeAttribute('display'); } if (hoverI !== i) { hoverI = i; drawSummary(); } showTip(e, i); });
      node.addEventListener('mouseleave', () => { if (guide) guide.setAttribute('display', 'none'); hideTooltip(); hoverI = null; drawSummary(); });
    }
  }
  let drawCount = 0;
  function roundRect (x, y, w, h, rt, rb) {
    h = Math.max(0, h); rt = Math.max(0, Math.min(rt, w / 2, rb ? h / 2 : h)); rb = Math.max(0, Math.min(rb, w / 2, rt ? h / 2 : h));
    return `M${x},${y + rt} Q${x},${y} ${x + rt},${y} L${x + w - rt},${y} Q${x + w},${y} ${x + w},${y + rt} L${x + w},${y + h - rb} Q${x + w},${y + h} ${x + w - rb},${y + h} L${x + rb},${y + h} Q${x},${y + h} ${x},${y + h - rb} Z`;
  }
  function darker (hex, f) { const c = String(hex).replace('#', ''); if (c.length < 6) return hex; const ch = (k) => Math.round(parseInt(c.slice(k, k + 2), 16) * (f || 0.62)).toString(16).padStart(2, '0'); return '#' + ch(0) + ch(2) + ch(4); }
  function showTip (e, i) {
    const p = P[i]; const vis = visible(); const tot = totalOf(p.vals);
    const prev = i > 0 ? totalOf(P[i - 1].vals) : null; const g = change(tot, prev);
    let html = `<div class="bc-tt-head">${esc(p.full)}</div>`;
    html += vis.slice().reverse().map((m) => `<div class="bc-tt-row"><span><i style="background:${memColor(m, m.j)}"></i>${esc(m.name)}</span><b>${esc(fmtAmount(p.vals[m.j]))}${model.hasColor && tot ? ' · ' + (p.vals[m.j] / tot * 100).toFixed(1) + '%' : ''}</b></div>`).join('');
    if (model.hasColor) html += `<div class="bc-tt-row tot"><span>Total</span><b>${esc(fmtAmount(tot))}</b></div>`;
    if (g !== null) html += `<div class="bc-tt-row"><span>vs ${esc(P[i - 1].full)}</span><b class="${g >= 0 ? 'up' : 'down'}">${g >= 0 ? '▲' : '▼'} ${(Math.abs(g) * 100).toFixed(2)}%</b></div>`;
    const tt = $('tooltip'); tt.innerHTML = html; tt.hidden = false;
    const r = tt.getBoundingClientRect();
    let x = e.clientX + 14; let yy = e.clientY + 14;
    if (x + r.width > innerWidth - 4) x = e.clientX - r.width - 14;
    if (yy + r.height > innerHeight - 4) yy = Math.max(4, e.clientY - r.height - 14);
    tt.style.left = Math.max(4, x) + 'px'; tt.style.top = yy + 'px';
  }

  // ---------------------------------------------------------------- date range (same as Time Chart)
  const RANGES = [['all', 'All dates'], ['last7', 'Last 7 days'], ['last30', 'Last 30 days'], ['last90', 'Last 90 days'], ['mtd', 'Month to date'], ['lastMonth', 'Last month'], ['qtd', 'Quarter to date'], ['ytd', 'Year to date'], ['last12m', 'Last 12 months']];
  function vRange () {
    if (view.range && view.range.kind) return view.range;
    if (cfg.range === 'lastN') return { kind: 'lastN', n: +cfg.rangeN || 30 };
    if (cfg.range === 'custom') return { kind: 'custom', from: parseIso(cfg.rangeFrom), to: parseIso(cfg.rangeTo) };
    return { kind: cfg.range || 'all' };
  }
  const authoring = () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (e) { return false; } };
  function saveStartView () {
    if (!authoring()) return;
    const r = vRange(); const next = { ...cfg };
    if (view.grain) next.grain = view.grain;
    if (view.type) next.chartType = view.type;
    if (view.mode) next.mode = view.mode;
    if (view.range) { next.range = r.kind; if (r.kind === 'lastN') next.rangeN = r.n; if (r.kind === 'custom') { next.rangeFrom = isoDay(r.from); next.rangeTo = isoDay(r.to); } }
    try { cfg = next; tableau.extensions.settings.set('config', JSON.stringify(next)); tableau.extensions.settings.saveAsync().catch((e) => console.warn('Could not save the start view', e)); } catch (e) { console.warn('Could not save the start view', e); }
  }
  function anchorT () { if (cfg.rangeAnchor === 'today') { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); } return model.days[model.days.length - 1].t; }
  function rangeBounds () {
    if (!model || !model.days) return null;
    const r = vRange(); if (r.kind === 'all') return null;
    if (r.kind === 'custom') return r.from && r.to ? { from: Math.min(r.from, r.to), to: Math.max(r.from, r.to) } : null;
    const a = anchorT(); const d = new Date(a); const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    const lastN = (k) => ({ from: a - (Math.max(1, k) - 1) * DAY, to: a });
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
  function rangeName (r) { if (r.kind === 'lastN') return `Last ${r.n} days`; if (r.kind === 'custom') return 'Custom'; return (RANGES.find((x) => x[0] === r.kind) || RANGES[0])[1]; }
  const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
  const parseIso = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
  function setRange (r) { view.range = r; saveView(); saveStartView(); selected = null; sendSelection(); render(); }
  function closeRange () { const p = $('rangePop'); if (p) p.remove(); }
  function toggleRange (btn) {
    if ($('rangePop')) { closeRange(); return; }
    const r = vRange(); const rb = rangeBounds(); const lo = model.days[0].t; const hi = model.days[model.days.length - 1].t;
    const pop = document.createElement('div'); pop.id = 'rangePop'; pop.className = 'bc-pop';
    pop.innerHTML = `<div class="bc-pop-list">${RANGES.map(([k, t]) => `<button type="button" data-k="${k}" class="${r.kind === k ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>
      <div class="bc-pop-sec">Last <input type="number" id="rnN" min="1" max="3660" value="${r.kind === 'lastN' ? r.n : (+cfg.rangeN || 30)}"> days <button type="button" id="rnApplyN" class="bc-pop-go">Show</button></div>
      <div class="bc-pop-sec cal"><span>From</span><input type="date" id="rnFrom" value="${isoDay(rb ? rb.from : lo)}" min="${isoDay(lo)}" max="${isoDay(hi)}">
        <span>To</span><input type="date" id="rnTo" value="${isoDay(rb ? rb.to : hi)}" min="${isoDay(lo)}" max="${isoDay(hi)}"><button type="button" id="rnApplyC" class="bc-pop-go">Show</button></div>
      <div class="bc-pop-note">Data from ${esc(fmtDay(lo))} to ${esc(fmtDay(hi))}</div>`;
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

  // ================================================================ click to filter the dashboard (the last day of a period)
  let selected = null; let liveModel = null; let sentKeys = new Set(); let selecting = Promise.resolve(); let selPending = null; let awaitingFull = 0;
  const allKeys = (m) => { const out = []; m.days.forEach((d) => out.push(...d.rowKeys)); return out; };
  function pick (node, p) {
    // the period's last day: the balance shown (all its accounts)
    const keys = model.days[p.end].rowKeys;
    node.setAttribute('data-pick', keys.join('\u001e'));
    node.addEventListener('click', (e) => { e.stopPropagation(); select(keys, e); });
  }
  function select (keys, e) {
    if (!keys.length) return;
    const ks = new Set(keys); const same = selected && selected.size === ks.size && keys.every((k) => selected.has(k));
    if ((e.ctrlKey || e.metaKey) && selected) { const next = new Set(selected); const allIn = keys.every((k) => next.has(k)); keys.forEach((k) => (allIn ? next.delete(k) : next.add(k))); selected = next.size ? next : null; } else selected = same ? null : ks;
    hideTooltip(); paintSelection(); sendSelection({ pageX: e.pageX, pageY: e.pageY });
  }
  function paintSelection () {
    const box = $('chart'); box.classList.toggle('has-sel', !!selected);
    box.querySelectorAll('[data-pick]').forEach((n) => { const ks = n.getAttribute('data-pick').split('\u001e'); n.classList.toggle('picked', !!selected && ks.length > 0 && ks.every((k) => selected.has(k))); });
  }
  function isSelfFilter (m2) {
    if (!selected || !model || !model.days || !m2 || !m2.days) return false;
    const now = allKeys(m2); if (!now.length || now.length >= allKeys(model).length) return false;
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
    const src = liveModel || model; const byKey = new Map();
    src.days.forEach((d) => d.rowKeys.forEach((k, i) => { (byKey.get(k) || byKey.set(k, []).get(k)).push(d.tuples[i]); }));
    if (liveModel && ![...selected].every((k) => byKey.has(k))) { selPending = ev || {}; awaitingFull = Date.now(); doSelect([], null); setTimeout(refresh, 3000); setTimeout(refresh, 8000); return; }
    doSelect([].concat(...[...selected].map((k) => byKey.get(k) || [])), ev);
  }

  // ================================================================ numbers
  const nf = (d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  function compactNum (v) {
    if (!Number.isFinite(v)) return '–'; const n = Math.abs(v); const s = v < 0 ? '−' : '';
    return s + (n >= 1e9 ? nf(n >= 1e10 ? 1 : 2).format(n / 1e9) + 'B' : n >= 1e6 ? nf(n >= 1e8 ? 0 : 1).format(n / 1e6) + 'M' : n >= 1e3 ? nf(n >= 1e5 ? 0 : 1).format(n / 1e3) + 'K' : nf(0).format(n));
  }
  function axisNum (v, step) {
    const n = Math.abs(v); const s = v < 0 ? '−' : '';
    const pick2 = (div, suf) => { const st = step / div; const d = st >= 1 ? 0 : st >= 0.1 ? 1 : 2; return s + nf(d).format(n / div) + suf; };
    return n >= 1e9 || step >= 1e9 ? pick2(1e9, 'B') : n >= 1e6 || step >= 1e6 ? pick2(1e6, 'M') : n >= 1e3 || step >= 1e3 ? pick2(1e3, 'K') : nf(0).format(v);
  }
  const prefix = () => (model.unit && model.unit.prefix) || '';
  function fmtBig (v) {
    if (!Number.isFinite(v)) return '–';
    const f = cfg.bigFormat; const n = Math.abs(v); const s = v < 0 ? '−' : '';
    if (f === 'full') return s + prefix() + nf(0).format(n);
    if (f === 'bn') return s + prefix() + nf(2).format(n / 1e9) + ' Bn';
    if (f === 'mn') return s + prefix() + nf(n >= 1e8 ? 0 : 1).format(n / 1e6) + ' Mn';
    return s + prefix() + (n >= 1e9 ? nf(2).format(n / 1e9) + ' Bn' : n >= 1e6 ? nf(1).format(n / 1e6) + ' Mn' : n >= 1e3 ? nf(1).format(n / 1e3) + ' K' : nf(0).format(n));
  }
  function fmtAmount (v) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    const f = cfg.amountFormat; const n = Math.abs(v); const s = v < 0 ? '−' : '';
    if (f === 'mn') return s + nf(n >= 1e8 ? 0 : n >= 1e6 ? 1 : 2).format(n / 1e6) + ' Mn';
    if (f === 'short') return s + compactNum(n);
    return s + nf(0).format(n);
  }

  // ================================================================ chrome + settings
  function applyStyle () {
    const r = document.documentElement.style; const px = (k, d) => (+cfg[k] || d) + 'px';
    r.setProperty('--surface', cfg.background === 'white' ? '#ffffff' : cfg.background === 'custom' ? (cfg.bgColor || '#ffffff') : 'transparent');
    r.setProperty('--font', font());
    r.setProperty('--title-size', px('titleSize', 15)); r.setProperty('--title-weight', cfg.titleWeight || '500'); r.setProperty('--title-color', cfg.titleColor || '#52514e');
    r.setProperty('--big-size', px('bigSize', 40)); r.setProperty('--big-weight', cfg.bigWeight || '400'); r.setProperty('--big-color', cfg.bigColor || '#0b0b0b');
    r.setProperty('--chip-size', px('chipSize', 14)); r.setProperty('--panel-size', px('panelSize', 12)); r.setProperty('--panel', cfg.panelColor || '#f6f6f3'); r.setProperty('--panel-w', (+cfg.panelWidth || 420) + 'px');
    r.setProperty('--name-weight', cfg.nameWeight || '600'); r.setProperty('--name-color', cfg.nameColor || '#0b0b0b'); r.setProperty('--amount-color', cfg.amountColor || '#0b0b0b');
    r.setProperty('--axis-color', cfg.axisColor || '#898781');
    r.setProperty('--up', cfg.upColor || '#1e8e4f'); r.setProperty('--down', cfg.downColor || '#d23f3f');
  }
  function hideTooltip () { const t = $('tooltip'); if (t) t.hidden = true; }
  function showEmpty (html) { const e = $('empty'); e.innerHTML = `<div>${html}</div>`; e.hidden = false; }
  function loadSettings () {
    let saved = {};
    try { const raw = tableau.extensions.settings.get('config'); if (raw) saved = JSON.parse(raw); } catch (e) { /* none */ }
    cfg = { ...DEFAULTS, ...saved }; cfg.colors = cfg.colors || {};
    cfg.grains = Array.isArray(cfg.grains) ? cfg.grains : GRAINS.slice();
    cfg.changes = Array.isArray(cfg.changes) ? cfg.changes : DEFAULTS.changes.slice();
    cfg.hidden = Array.isArray(cfg.hidden) ? cfg.hidden : [];
    cfg.names = cfg.names && typeof cfg.names === 'object' ? cfg.names : {};
    cfg.order = Array.isArray(cfg.order) ? cfg.order : [];
  }
  async function openFormatDialog () {
    const url = new URL('format.html' + window.location.search, window.location.href).href;
    const c2 = model && model.members ? { members: model.members.map((m, i) => ({ id: m.id, raw: m.raw, name: m.name, color: memColor(m, i) })), native: model.native, wide: model.wide, hasColor: model.hasColor } : { members: [] };
    try { await tableau.extensions.ui.displayDialogAsync(url, JSON.stringify({ ctx: c2, defaults: DEFAULTS }), { width: 560, height: 740 }); } catch (e) { if (!(tableau.ErrorCodes && e.errorCode === tableau.ErrorCodes.DialogClosedByUser)) console.error(e); }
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
  function detectUnit (sample) {
    if (!sample) return { prefix: '' };
    const s = String(sample).trim(); const prefix = (s.match(/^[^\d\-−(.]*/) || [''])[0];
    return { prefix };
  }
  function esc (s) { return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
  function debounce (fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  { const v = document.querySelector('meta[name="ext-version"]'); console.log('[' + document.title + '] version', v ? v.content : '?'); }
  init();
})();
