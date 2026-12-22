/* Trend Table — a Tableau Viz Extension.
 *
 * A crosstab with a trend, made premium:
 *   - Rows: up to 3 dimensions (outer → inner), with a subtotal per group and a grand total (both optional),
 *     groups collapse / expand;
 *   - Date: the columns; a real date rolls up to day / week / month / quarter / year (buttons optional),
 *     a text period (Formatted Date) is shown as it is;
 *   - Values: one or more measures (buttons switch between them), each with its own number format,
 *     "lower is better", heat color and whether it adds up (a distinct count does not: no totals, no roll-up);
 *   - Filters: up to 10 dimensions, a drop-down each on the table (keeps the rows you pick);
 *   - cells: soft rounded, heat-colored per row (or up / down, or off), value / value + change / change,
 *     the current period marked (MTD / WTD / today), Total / Avg columns, a trend per row;
 *   - Last N periods, row sort, search, download (CSV / copy), Tableau parameters as buttons,
 *     click a cell to filter the dashboard (one dashboard-wide filter action).
 */
/* global tableau, ExtMenu, ParamBar */
'use strict';

(function () {
  const DEFAULTS = {
    title: '', showTitle: true, subtitle: '',
    showAs: 'value', // value | both | change
    color: 'heat', // heat (per row) | updown | off
    grain: 'auto', // auto (as on the sheet) | day | week | month | quarter | year
    grains: ['day', 'week', 'month', 'quarter', 'year'], // grain buttons offered
    dateFmt: 'dmy2', // dmy2 (16-Dec-26) | dmy4 (16-Dec-2026) | dm (16 Dec) | dmyNum (16/12/2026) | mdyNum (12/16/2026) | ymdNum (2026/12/16) | tableau (as on the sheet)
    weekStart: 0, // 0 = Sunday, 1 = Monday, 6 = Saturday
    lastN: 0, // the last N periods (0 = all, 'custom' = rangeFrom – rangeTo)
    rangeFrom: '', rangeTo: '', // custom dates, yyyy-mm-dd
    showParams: true, // the Tableau parameters above the table
    relevantOnly: true, // each filter lists only the values left by the other filters
    partial: 'auto', // auto (the period that holds today) | yes (always the last) | no
    subtotals: true, grandTotal: true, // add up groups / everything (measures that add up only)
    totalCol: true, avgCol: false, showTrend: true,
    sort: 'data', // data (each Rows field as set below) | largest | smallest | az — for every level
    rowSort: {}, // per Rows field: 'data' (as in Tableau) | 'custom' (rowOrder) | 'largest' | 'smallest' | 'az'
    rowOrder: {}, // per Rows field: its values in your order
    // buttons on the table
    layout: 'one', // one (a measure at a time, buttons switch) | rows (every measure as a row under each row)
    btnLayout: true, btnMeasure: true, btnShow: true, btnColor: true, btnGrain: true, btnRange: true, btnSort: true, btnSearch: true, btnDownload: true, btnCollapse: true,
    measures: {}, // per measure name: { name, fmt, lower, color, additive }
    numFmt: 'auto', // auto | tableau | compact | full | dec1 | dec2
    heatColor: '#3156d3', upColor: '#1a7f37', downColor: '#c92a2a',
    // parameters (shared parameter bar)
    params: null, paramOrder: null, paramStyle: {}, paramLabel: {},
    // look
    cellSize: 'comfortable', radius: 9, colWidth: 'fit', colPx: 96,
    fontFamily: 'system', titleSize: 15, numSize: 12, nameSize: 12, headSize: 11, subtitleSize: 11,
    titleColor: '#0b0b0b', nameColor: '#0b0b0b', subColor: '#898781',
    background: 'transparent', bgColor: '#ffffff', freezeBg: '#ffffff',
    tipStyle: 'light', tipBg: '#ffffff'
  };
  const PALETTE = ['#3156d3', '#1a7f5c', '#8338ec', '#e8590c', '#0c8599', '#c2255c', '#5f3dc4', '#2b8a3e', '#d9480f', '#1971c2'];
  const DAY = 864e5;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const GRAINS = ['day', 'week', 'month', 'quarter', 'year'];
  const GRAIN_NAME = { day: 'Day', week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' };
  const TAG = { day: 'Today', week: 'WTD', month: 'MTD', quarter: 'QTD', year: 'YTD' };

  let cfg = { ...DEFAULTS };
  let worksheet = null; let model = null; let lastData = null;
  let view = {}; // the viewer's choices this session: measure, show, color, grain, range, sort, q, filters, closed
  let pbar = null;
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
    try { tableau.extensions.settings.addEventListener(tableau.TableauEventType.SettingsChanged, settingsChanged); } catch (e) { /* n/a */ }
    pbar = ParamBar.create({ worksheet, host: () => $('params'), cfg: () => cfg, onChange: () => { if (model && !model.empty && !model.error) heading(); }, onBusy: (on) => { setUpdating(on); if (on) setTimeout(() => { if (!loading) setUpdating(false); }, 5000); } });
    pbar.read(true).then(() => { pbar.draw(); $('params').hidden = cfg.showParams === false; });
    const ro = new ResizeObserver(debounce(() => { if (model && (document.body.clientWidth !== drawn.w || document.body.clientHeight !== drawn.h)) render(); }, 80));
    ro.observe(document.body);
    $('controls').addEventListener('click', onControl);
    $('controls').addEventListener('input', onControlInput);
    $('controls').addEventListener('change', onControlInput);
    $('filters').addEventListener('click', onFilterClick);
    $('table').addEventListener('click', onTableClick);
    document.addEventListener('click', (e) => {
      if (selected && !e.target.closest('.tt-c, .tt-controls, .tt-params, .tt-filters, .tt-pop')) { selected = null; sendSelection(); paintSelection(); }
      const mn = $('dlMenu'); if (mn && !mn.hidden && !e.target.closest('.tt-dl')) mn.hidden = true;
      if ($('fPop') && !e.target.closest('.tt-pop, .tt-fbtn')) closeFilterPop();
      if ($('calPop') && !e.target.closest('.tt-pop, [data-ctl=range]')) closeCalendar();
    });
    // Tableau Server draws a blue focus border while the extension has the keyboard focus: hand it back after a click
    document.addEventListener('pointerup', (ev) => setTimeout(() => {
      if (ev.button !== 0 || document.querySelector('.ext-menu')) return;
      const a = document.activeElement; if (a && a.matches && a.matches('input, select, textarea')) return;
      try { window.parent.focus(); } catch (e) { /* not allowed here */ }
    }, 0));
    ExtMenu.attach(() => { hideTooltip(); return [ExtMenu.authoring() && { label: 'Format Extension…', icon: 'format', action: openFormatDialog }]; });
    load();
  }

  // what each setting is called in the viewer's choices: changing it in Format drops the viewer's own choice
  const VIEW_OF = { layout: 'layout', showAs: 'show', color: 'color', grain: 'grain', lastN: 'range', sort: 'sort' };
  async function settingsChanged () {
    const before = { ...cfg };
    loadSettings();
    let dropped = false;
    for (const k in VIEW_OF) if (JSON.stringify(before[k]) !== JSON.stringify(cfg[k]) && view[VIEW_OF[k]] !== undefined) { delete view[VIEW_OF[k]]; dropped = true; }
    if (dropped) saveView();
    if (pbar) pbar.draw();
    $('params').hidden = cfg.showParams === false;
    render();
  }
  const viewKey = () => 'trendtable.view.' + (worksheet && worksheet.name) + '.' + location.pathname;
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

  // ================================================================ model: one record per row of the sheet
  function buildModel ({ rows, columns }, enc) {
    const dF = enc.date && enc.date[0]; const rF = enc.rows || []; const vF = enc.values || []; const fF = enc.filters || [];
    if (!dF || !vF.length) return { empty: true, need: [!dF && 'a <b>Date</b> (e.g. DAY(effective_dt))', !vF.length && 'a measure onto <b>Values</b>'].filter(Boolean) };
    if (!rows.length) return { empty: true, noData: true };
    const names = columns.map((c) => c.fieldName);
    const taken = new Set();
    const key = (f) => { if (!f) return null; const k = resolve(f.name, names.filter((n) => !taken.has(n))) || resolve(f.name, names); if (k) taken.add(k); return k; };
    const dK = key(dF);
    const dims = rF.map((f) => ({ k: key(f), name: cleanName(f.name) })).filter((d) => d.k);
    const meas = []; const used = new Set();
    vF.forEach((f) => { const k = key(f); if (!k) return; const nm0 = cleanName(f.name); let nm = nm0; let c = 2; while (used.has(nm)) nm = `${nm0} (${c++})`; used.add(nm); meas.push({ k, id: nm, raw: nm, i: meas.length, unit: { prefix: '', pct: false }, distinct: /^(CNTD|COUNTD)\(/i.test(String(f.name)) }); });
    const fdims = fF.map((f) => ({ k: key(f), name: cleanName(f.name) })).filter((d) => d.k);
    // periods (data order first)
    const recs = []; const perByLabel = new Map(); let allParsed = true;
    const samples = {};
    rows.forEach((r) => {
      const dv = r[dK]; if (!dv) return;
      const label = String(dv.formattedValue ?? dv.value);
      if (!perByLabel.has(label)) { const p = parsePeriod(dv); if (!p) allParsed = false; perByLabel.set(label, { label, p, seen: perByLabel.size }); }
      const vals = meas.map((m) => { const x = r[m.k]; const v = toNumber(x); if (v !== null && x.formattedValue && (!samples[m.id] || Math.abs(v) > Math.abs(samples[m.id].v))) samples[m.id] = { v, text: x.formattedValue }; return v; });
      recs.push({
        label, path: dims.map((d) => formatted(r[d.k]) || 'Null'), fv: fdims.map((d) => formatted(r[d.k]) || 'Null'), vals, texts: meas.map((m) => (r[m.k] ? r[m.k].formattedValue : '')), tuple: r.__tupleId,
        rowKey: String(dv.value ?? label) + '\u001f' + dims.map((d) => formatted(r[d.k])).join('\u001f')
      });
    });
    meas.forEach((m) => { m.unit = detectUnit(samples[m.id] && samples[m.id].text); });
    const pers = [...perByLabel.values()];
    const isDate = allParsed && pers.length > 0;
    let native = null;
    if (isDate) {
      const kinds = new Set(pers.map((x) => x.p.kind));
      native = kinds.size === 1 ? [...kinds][0] : 'day';
      recs.forEach((r) => { r.t = perByLabel.get(r.label).p.start; });
    } else recs.forEach((r) => { r.seen = perByLabel.get(r.label).seen; });
    // the values of each filter dimension (as in the data)
    const fvals = fdims.map((d, j) => { const s = new Set(); recs.forEach((r) => s.add(r.fv[j])); return [...s]; });
    return { recs, dims, meas, fdims, fvals, isDate, native, pers, nativeLabel: new Map(pers.map((x) => [x.p ? x.p.start : x.label, x.label])) };
  }
  const formatted = (dv) => (dv ? String(dv.formattedValue ?? dv.value ?? '') : '');

  // a period label (or date) → { kind, start, end }
  const monthEnd = (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - DAY; };
  function parsePeriod (dv) {
    const nv = dv && dv.nativeValue;
    if (nv instanceof Date && !isNaN(nv)) { const t = Date.UTC(nv.getUTCFullYear(), nv.getUTCMonth(), nv.getUTCDate()); return { kind: 'day', start: t, end: t }; }
    const raw = String(dv && dv.value !== undefined && /^\d{4}-\d{2}-\d{2}/.test(String(dv.value)) ? dv.value : (dv.formattedValue ?? dv.value ?? '')).trim();
    let m;
    if ((m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/))) { const t = Date.UTC(+m[1], +m[2] - 1, +m[3]); return { kind: 'day', start: t, end: t }; }
    const mon = (s) => MON.findIndex((x) => s.toLowerCase().startsWith(x.toLowerCase()));
    const yr = (s) => { const y = +s; return s.length === 2 ? 2000 + y : y; };
    if ((m = raw.match(/^([A-Za-z]{3,9})[\s\-'’,.]*(\d{4}|\d{2})$/)) && mon(m[1]) >= 0) { const t = Date.UTC(yr(m[2]), mon(m[1]), 1); return { kind: 'month', start: t, end: monthEnd(t) }; }
    if ((m = raw.match(/^(\d{4})[-/](\d{1,2})$/))) { const t = Date.UTC(+m[1], +m[2] - 1, 1); return { kind: 'month', start: t, end: monthEnd(t) }; }
    if ((m = raw.match(/^(?:W|Wk|Week)\s*(\d{1,2})[\s\-,/]*(\d{4}|\d{2})$/i)) || (m = raw.match(/^(\d{4})[\s-]*W(\d{1,2})$/i))) {
      let w; let y; if (/^\d{4}/.test(raw)) { y = +m[1]; w = +m[2]; } else { w = +m[1]; y = yr(m[2]); }
      const t = isoWeekStart(y, w); return { kind: 'week', start: t, end: t + 6 * DAY };
    }
    if ((m = raw.match(/^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]*(\d{4}|\d{2})$/)) && mon(m[2]) >= 0) { const t = Date.UTC(yr(m[3]), mon(m[2]), +m[1]); return { kind: 'day', start: t, end: t }; }
    if ((m = raw.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s*(\d{4})$/)) && mon(m[1]) >= 0) { const t = Date.UTC(+m[3], mon(m[1]), +m[2]); return { kind: 'day', start: t, end: t }; }
    // 12/1/2026: month first (Tableau's US format) unless the first number can't be a month
    if ((m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) { const a = +m[1]; const b = +m[2]; const t = a > 12 ? Date.UTC(+m[3], b - 1, a) : Date.UTC(+m[3], a - 1, b); return { kind: 'day', start: t, end: t }; }
    if ((m = raw.match(/^Q([1-4])[\s-]*(\d{4})$/i)) || (m = raw.match(/^(\d{4})[\s-]*Q([1-4])$/i))) { const q = /^Q/i.test(raw) ? +m[1] : +m[2]; const y = /^Q/i.test(raw) ? +m[2] : +m[1]; const t = Date.UTC(y, (q - 1) * 3, 1); return { kind: 'quarter', start: t, end: Date.UTC(y, q * 3, 1) - DAY }; }
    if ((m = raw.match(/^(\d{4})$/))) { const t = Date.UTC(+m[1], 0, 1); return { kind: 'year', start: t, end: Date.UTC(+m[1] + 1, 0, 1) - DAY }; }
    return null;
  }
  function isoWeekStart (y, w) { const jan4 = Date.UTC(y, 0, 4); const dow = (new Date(jan4).getUTCDay() + 6) % 7; return jan4 - dow * DAY + (w - 1) * 7 * DAY; }
  function todayUTC () { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }
  function periodStart (t, g) {
    const d = new Date(t); const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    if (g === 'week') { const back = (d.getUTCDay() - (+cfg.weekStart || 0) + 7) % 7; return t - back * DAY; }
    if (g === 'month') return Date.UTC(y, m, 1);
    if (g === 'quarter') return Date.UTC(y, m - (m % 3), 1);
    if (g === 'year') return Date.UTC(y, 0, 1);
    return t;
  }
  function periodEnd (t, g) {
    const d = new Date(t); const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    if (g === 'week') return t + 6 * DAY;
    if (g === 'month') return Date.UTC(y, m + 1, 1) - DAY;
    if (g === 'quarter') return Date.UTC(y, m + 3, 1) - DAY;
    if (g === 'year') return Date.UTC(y + 1, 0, 1) - DAY;
    return t;
  }
  const pad = (n) => String(n).padStart(2, '0');
  // a day in the format picked in Format → Table → Dates
  function dayText (t, fmt) {
    const d = new Date(t); const dd = pad(d.getUTCDate()); const mmm = MON[d.getUTCMonth()]; const y = d.getUTCFullYear();
    switch (fmt || cfg.dateFmt) {
      case 'dmy4': return `${dd}-${mmm}-${y}`;
      case 'dm': return `${d.getUTCDate()} ${mmm}`;
      case 'dmyNum': return `${dd}/${pad(d.getUTCMonth() + 1)}/${y}`;
      case 'mdyNum': return `${pad(d.getUTCMonth() + 1)}/${dd}/${y}`;
      case 'ymdNum': return `${y}/${pad(d.getUTCMonth() + 1)}/${dd}`;
      default: return `${dd}-${mmm}-${String(y).slice(2)}`;
    }
  }
  function periodLabel (t, g) {
    const d = new Date(t);
    if (cfg.dateFmt === 'tableau' && g === model.native && model.nativeLabel.has(t)) return model.nativeLabel.get(t); // as Tableau shows it
    if (g === 'day') return dayText(t);
    if (g === 'week') return `W/c ${dayText(t)}`;
    if (g === 'month') return cfg.dateFmt === 'dmy2' ? `${MON[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}` : `${MON[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
    if (g === 'quarter') return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}`;
    return String(d.getUTCFullYear());
  }

  // ---------------------------------------------------------------- per-measure settings
  const ms = (m) => (cfg.measures && cfg.measures[m.id]) || {};
  const mName = (m) => ms(m).name || m.raw;
  const isPct = (m) => (ms(m).fmt === 'pct' ? true : ms(m).fmt === 'number' ? false : !!m.unit.pct);
  const adds = (m) => (ms(m).additive !== undefined ? ms(m).additive !== false : !m.distinct) && !isPct(m); // sums / counts add up; a % or a distinct count (COUNTD) does not
  const mColor = (m) => ms(m).color || (cfg.heatColor !== DEFAULTS.heatColor ? cfg.heatColor : PALETTE[m.i % PALETTE.length]);
  const isGood = (m, g) => (ms(m).lower ? g < 0 : g > 0);
  const change = (m, a, b) => { if (a === null || b === null || a === undefined || b === undefined) return null; if (isPct(m)) return a - b; return b ? a / b - 1 : null; };
  const chgText = (m, g, signed) => { const n = Math.abs(g * 100); const s = signed ? (g > 0.00049 ? '+' : g < -0.00049 ? '−' : '') : ''; return isPct(m) ? `${s}${n.toFixed(1)} pp` : `${s}${n.toFixed(n < 10 ? 1 : 0)}%`; };
  const nf = (d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  function compactNum (v, u) {
    u = u || {}; if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    const n = Math.abs(v); const s = v < 0 ? '−' : '';
    return s + (u.prefix || '') + (n >= 1e9 ? nf(n >= 1e10 ? 1 : 2).format(n / 1e9) + 'B' : n >= 1e6 ? nf(n >= 1e8 ? 0 : 1).format(n / 1e6) + 'M' : n >= 1e4 ? nf(n >= 1e5 ? 0 : 1).format(n / 1e3) + 'K' : nf(n % 1 && n < 100 ? (n < 10 ? 2 : 1) : 0).format(n));
  }
  function valText (m, v, text) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    const f = ms(m).fmt && ms(m).fmt !== 'auto' ? ms(m).fmt : cfg.numFmt;
    if (f === 'tableau' && text) return text;
    if (isPct(m)) return (v * 100).toFixed(1) + '%';
    if (f === 'dec1' || f === 'dec2') return (m.unit.prefix || '') + nf(f === 'dec1' ? 1 : 2).format(v);
    if (f === 'compact') return compactNum(v, m.unit);
    if (f === 'full' || f === 'tableau' || f === 'auto' || f === 'number') return (v < 0 ? '−' : '') + (m.unit.prefix || '') + nf(Math.abs(v) < 10 && v % 1 ? 2 : 0).format(Math.abs(v));
    return compactNum(v, m.unit);
  }

  // ================================================================ the viewer's choices
  const vMeasure = () => { const id = view.measure || cfg.measure; return (model.meas.find((m) => m.id === id) || model.meas[0]); };
  const vShow = () => view.show || cfg.showAs;
  const vColor = () => view.color || cfg.color;
  const vN = () => { const r = view.range !== undefined ? view.range : cfg.lastN; return r === 'custom' ? (model && model.isDate ? 'custom' : 0) : +r || 0; };
  const vFromTo = () => (view.range === 'custom' ? [view.from, view.to] : [cfg.rangeFrom, cfg.rangeTo]);
  const parseIso = (s) => { const mm = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return mm ? Date.UTC(+mm[1], +mm[2] - 1, +mm[3]) : null; };
  const isoDate = (t) => new Date(t).toISOString().slice(0, 10);
  const fmtD = (t) => dayText(t, cfg.dateFmt === 'tableau' || cfg.dateFmt === 'dm' ? 'dmy2' : cfg.dateFmt);
  function customBounds () { if (vN() !== 'custom') return null; const [a, b] = vFromTo().map(parseIso); if (a === null || b === null) return null; return { from: Math.min(a, b), to: Math.max(a, b) }; }
  const vSort = () => view.sort || cfg.sort;
  function grainsOffered () {
    if (!model.isDate) return [];
    const from = Math.max(0, GRAINS.indexOf(model.native));
    const allowed = Array.isArray(cfg.grains) ? cfg.grains : GRAINS;
    return GRAINS.filter((g, i) => i >= from && (i === from || allowed.includes(g)));
  }
  function currentGrain () {
    if (!model.isDate) return null;
    const gs = grainsOffered(); const m = vMeasure();
    if (!adds(m) && !rowsLayout()) return model.native; // a distinct count or a %: never rolled up
    const want = view.grain || (cfg.grain === 'auto' ? model.native : cfg.grain);
    return gs.includes(want) ? want : model.native;
  }
  const excluded = () => { const f = view.filters !== undefined ? view.filters : cfg.filters; return f && typeof f === 'object' ? f : {}; };
  const closedSet = () => new Set(Array.isArray(view.closed) ? view.closed : Array.isArray(cfg.closed) ? cfg.closed : []);

  // ================================================================ the table: periods × row tree
  function computeTable (mArg, gArg) {
    const m = mArg || vMeasure(); const mi = m.i; const g = gArg !== undefined ? gArg : currentGrain();
    const blocked = !adds(m) && model.isDate && g !== model.native; // a distinct count can't be rolled up: its cells stay empty
    // filters on the table
    const ex = excluded();
    const cb = customBounds(); // your own dates (calendar)
    const recs = model.recs.filter((r) => (!cb || (r.t >= cb.from && r.t <= cb.to)) && model.fdims.every((d, j) => !(ex[d.name] || []).includes(r.fv[j])));
    // periods
    const pmap = new Map();
    recs.forEach((r) => {
      const k = model.isDate ? periodStart(r.t, g) : r.label;
      if (!pmap.has(k)) pmap.set(k, { k, t: model.isDate ? k : null, label: model.isDate ? null : r.label, seen: model.isDate ? 0 : r.seen });
    });
    let pers = [...pmap.values()].sort((a, b) => (model.isDate ? a.t - b.t : a.seen - b.seen));
    if (model.isDate) pers.forEach((p) => { p.label = periodLabel(p.t, g); p.end = periodEnd(p.t, g); });
    // rolled up: the data may start in the middle of the first week / month / year — that column is kept and marked
    // "from <date>" (not a whole period: no change vs it, no heat)
    let startFrom = null;
    if (model.isDate && g !== model.native && pers.length) { const first = Math.min(...recs.map((r) => r.t)); if (first > pers[0].t) startFrom = first; }
    const lastP = pers[pers.length - 1];
    const partial = !!lastP && (cfg.partial === 'yes' || (cfg.partial === 'auto' && model.isDate && todayUTC() >= lastP.t && todayUTC() <= lastP.end));
    const n = vN(); if (n !== 'custom' && n > 0 && pers.length > n) { pers = pers.slice(-n); startFrom = null; }
    const colOf = new Map(pers.map((p, i) => [p.k, i]));
    const nc = pers.length;
    // leaves: one per row path
    const leaves = new Map();
    recs.forEach((r) => {
      const k = model.isDate ? periodStart(r.t, g) : r.label; const c = colOf.get(k); if (c === undefined) return;
      const pk = r.path.join('\u001f');
      let lf = leaves.get(pk); if (!lf) { lf = { path: r.path, v: new Array(nc).fill(null), text: new Array(nc).fill(''), n: new Array(nc).fill(0), keys: Array.from({ length: nc }, () => []), seen: leaves.size }; leaves.set(pk, lf); }
      const v = blocked ? null : r.vals[mi]; if (v === null) { lf.keys[c].push(r.rowKey); return; }
      if (adds(m)) lf.v[c] = (lf.v[c] || 0) + v; else { lf.v[c] = lf.n[c] ? lf.v[c] : v; } // not additive: the one value of that cell (the data is at that grain)
      lf.n[c]++; lf.text[c] = lf.n[c] === 1 ? r.texts[mi] : ''; lf.keys[c].push(r.rowKey);
    });
    // a measure that does not add up (distinct count, %) has one value per cell: more rows for a cell (e.g. a Filters field) can't be combined
    let mixed = false;
    if (!adds(m)) leaves.forEach((lf) => lf.n.forEach((k, c) => { if (k > 1) { lf.v[c] = null; mixed = true; } }));
    // search
    const q = String(view.q || '').trim().toLowerCase();
    let leafList = [...leaves.values()];
    if (q) leafList = leafList.filter((lf) => lf.path.join(' ').toLowerCase().includes(q));
    // tree: level 0 groups → level 1 … → leaves
    const depth = model.dims.length;
    const sumArr = (arrs) => Array.from({ length: nc }, (_, i) => { let s = null; arrs.forEach((a) => { if (a[i] !== null) s = (s || 0) + a[i]; }); return s; });
    const keysArr = (nodes) => Array.from({ length: nc }, (_, i) => [].concat(...nodes.map((x) => x.keys[i])));
    function group (list, level) {
      if (level >= depth - 1) return list.map((lf) => ({ ...lf, name: lf.path[depth - 1] ?? '', level, leaf: true }));
      const by = new Map();
      list.forEach((lf) => { const nm = lf.path[level]; if (!by.has(nm)) by.set(nm, []); by.get(nm).push(lf); });
      return [...by.entries()].map(([nm, items]) => {
        const kids = group(items, level + 1);
        return { name: nm, level, path: items[0].path.slice(0, level + 1), kids, v: sumArr(kids.map((k) => k.v)), keys: keysArr(kids), seen: Math.min(...items.map((x) => x.seen)) };
      });
    }
    let tree = depth ? group(leafList, 0) : leafList.map((lf) => ({ ...lf, name: mName(m), level: 0, leaf: true }));
    // sort
    const refCol = nc - 1 - (partial && nc > 1 ? 1 : 0);
    // the order of each level: the button on the table (largest / A–Z …) for all, or each Rows field as set in Format
    const levelSort = (level) => { const s = vSort(); if (s !== 'data') return s; const d = model.dims[level]; return (d && cfg.rowSort && cfg.rowSort[d.name]) || 'data'; };
    const makeSorter = (level) => {
      const how = levelSort(level); const d = model.dims[level];
      const own = how === 'custom' && d && cfg.rowOrder && Array.isArray(cfg.rowOrder[d.name]) ? cfg.rowOrder[d.name] : null;
      return (a, b) => {
        if (own) { const ia = own.indexOf(a.name); const ib = own.indexOf(b.name); if (ia !== ib) return (ia < 0 ? 1e6 : ia) - (ib < 0 ? 1e6 : ib); return a.seen - b.seen; }
        if (how === 'az') return natural(a.name, b.name);
        if (how === 'largest' || how === 'smallest') { const dd = (b.v[refCol] ?? -Infinity) - (a.v[refCol] ?? -Infinity); return how === 'largest' ? dd : -dd; }
        return a.seen - b.seen;
      };
    };
    const sortTree = (nodes) => { if (!nodes.length) return; nodes.sort(makeSorter(nodes[0].level)); nodes.forEach((x) => { if (x.kids) sortTree(x.kids); }); };
    sortTree(tree);
    const grand = { name: 'Grand Total', v: sumArr(leafList.map((x) => x.v)), keys: keysArr(leafList) };
    return { m, g, blocked, pers, partial, startFrom, nc, tree, grand, leafCount: leafList.length, recCount: recs.length, refCol, mixed };
  }

  // ================================================================ render
  let drawn = { w: 0, h: 0 }; let T = null;
  function render () {
    hideTooltip(); applyStyle();
    $('empty').hidden = true;
    const scroll = { l: $('table').scrollLeft, t: $('table').scrollTop };
    $('table').innerHTML = '';
    if (!model) return;
    try { renderInner(scroll); } catch (e) { console.error(e); $('table').innerHTML = ''; showEmpty('<b>Could not draw the table.</b><br>' + esc(e.message || String(e))); }
    drawn = { w: document.body.clientWidth, h: document.body.clientHeight };
  }
  function renderInner (scroll) {
    if (model.error) { chrome(false); return showEmpty('<b>Something went wrong.</b><br>' + esc(model.error)); }
    if (model.empty) { chrome(false); return showEmpty(model.noData ? '<b>No data</b> for the current filters.' : `Drag ${model.need.join(' and ')} onto the Marks card.<br><span style="color:var(--ink-3)">Then up to 3 dimensions on <b>Rows</b> (e.g. Transaction Type, Sub Type), and optional <b>Filters</b>.</span>`); }
    T = computeAll();
    chrome(true);
    if (!T.nc) { $('table').innerHTML = ''; showEmpty('<b>No data</b> for the filters picked on the table.'); return; }
    const rows = !!T.rowsLayout; const show = vShow(); const col = vColor(); const nc = T.nc;
    const depth = rows ? model.dims.length + 1 : Math.max(1, model.dims.length);
    const mOf = (node) => node.m || T.m;
    const closed = closedSet();
    const isPart = (i) => T.partial && i === nc - 1;
    const isStart = (i) => T.startFrom !== null && i === 0 && nc > 1; // the first period, only partly in the data
    let dimHead = model.dims.map((d, j) => `<th class="d d${j}" data-d="${j}">${esc(d.name)}</th>`).join('');
    if (rows) dimHead += `<th class="d d${depth - 1}" data-d="${depth - 1}">Measure</th>`; else if (!model.dims.length) dimHead = `<th class="d d0" data-d="0">${esc(mName(T.m))}</th>`;
    let h = `<table class="tt ${cfg.colWidth === 'fill' ? '' : cfg.colWidth === 'custom' ? 'fixed fit' : 'fit'}${show === 'change' ? ' chgonly' : ''}${rows ? ' mrows' : ''}"><thead><tr>${dimHead}`;
    T.pers.forEach((p, i) => { h += `<th class="${isPart(i) ? 'cur' : isStart(i) ? 'start' : ''}">${esc(p.label)}${isPart(i) ? `<small>${esc(T.g ? TAG[T.g] : 'so far')}</small>` : isStart(i) ? `<small>from ${esc(dayText(T.startFrom))}</small>` : ''}</th>`; });
    const totCol = cfg.totalCol && (rows ? model.meas.some(adds) : adds(T.m)); const avgCol = cfg.avgCol;
    if (totCol) h += '<th class="agg">Total</th>';
    if (avgCol) h += `<th class="${totCol ? '' : 'agg'}">Avg</th>`;
    if (cfg.showTrend) h += '<th class="spark">Trend</th>';
    h += '</tr></thead><tbody>';
    const complete = (v) => v.filter((x, i) => !isPart(i) && !isStart(i) && x !== null);
    const cellHtml = (node, i, kind, lo, hi) => {
      const m = mOf(node); const hc = mColor(m);
      const v = node.v[i]; const part = isPart(i);
      if (v === null || v === undefined) return '<td><div class="tt-c empty"></div></td>';
      let prev = null; for (let j = i - 1; j >= 0; j--) if (node.v[j] !== null) { prev = isStart(j) ? null : node.v[j]; break; }
      const g = part ? null : change(m, v, prev);
      const chg = part ? '<small class="so">so far</small>' : g === null ? '' : `<small class="${isGood(m, g) ? 'up' : 'down'}">${g > 0 ? '▲' : g < 0 ? '▼' : ''} ${esc(chgText(m, g))}</small>`;
      let bg = '';
      if (kind === 'leaf' && !part && !isStart(i)) {
        if (col === 'heat' && hi > lo) { const a = (v - lo) / (hi - lo); bg = tint(hc, 0.07 + a * 0.5); } else if (col === 'heat') bg = tint(hc, 0.12);
        else if (col === 'updown' && g !== null && Math.abs(g) > 0.0005) bg = tint(isGood(m, g) ? cfg.upColor : cfg.downColor, Math.min(0.3, 0.08 + Math.abs(g) * (isPct(m) ? 4 : 0.8)));
      }
      const main = show === 'change' ? (chg || '<span class="na">–</span>') : `<span>${esc(valText(m, v, kind === 'leaf' && node.text ? node.text[i] : ''))}</span>${show === 'both' ? chg : ''}`;
      return `<td><div class="tt-c${part ? ' partial' : ''}${isStart(i) ? ' startp' : ''}"${bg ? ` style="background:${bg}"` : ''} data-n="${node.__id}" data-i="${i}">${main}</div></td>`;
    };
    const aggCells = (node) => {
      const m = mOf(node); let s = '';
      const done = complete(node.v);
      if (totCol) s += adds(m) ? `<td class="agg"><div class="tt-c tot">${esc(valText(m, node.v.reduce((a, x) => a + (x || 0), 0)))}</div></td>` : '<td class="agg"></td>';
      if (avgCol) s += `<td class="${totCol ? '' : 'agg'}"><div class="tt-c tot">${done.length ? esc(valText(m, done.reduce((a, x) => a + x, 0) / done.length)) : '–'}</div></td>`;
      return s;
    };
    const blankCells = () => T.pers.map(() => '<td></td>').join('') + (totCol ? '<td></td>' : '') + (avgCol ? '<td></td>' : '') + (cfg.showTrend ? '<td class="spark"></td>' : '');
    const nodes = []; // id → node (tooltip / click)
    const reg = (node) => { node.__id = nodes.length; nodes.push(node); return node.__id; };
    const nameCells = (labels, cls) => labels.map((t, j) => `<td class="d d${j} ${cls || ''}">${t}</td>`).join('');
    const sparkCell = (node) => (cfg.showTrend ? `<td class="spark">${spark(node.v, mColor(mOf(node)))}</td>` : '');
    const blank = () => { const l = []; for (let j = 0; j < depth; j++) l.push(''); return l; };
    const takePending = (labels, parents) => parents.forEach((p, j) => { if (p.firstPending) { labels[j] = p.firstPending; p.firstPending = ''; } });
    // one total row (a group total, or the grand total) for one measure
    const totalRow = (s, labels, cls) => { reg(s); h += `<tr class="${cls}">${nameCells(labels)}${s.v.map((_, i) => cellHtml(s, i, cls.includes('grand') ? 'grand' : 'sub')).join('')}${aggCells(s)}${sparkCell(s)}</tr>`; };
    function emit (node, parents) {
      if (node.leaf) {
        reg(node);
        const done = complete(node.v); const lo = Math.min(...done); const hi = Math.max(...done);
        const labels = blank(); labels[depth - 1] = `<span class="nm${node.m && rows ? ' mn' : ''}">${esc(node.name)}</span>`;
        takePending(labels, parents);
        h += `<tr class="leaf${parents.some((p) => p.startRow) ? ' first' : ''}${rows && node.m ? ' mleaf' : ''}">${nameCells(labels)}${node.v.map((_, i) => cellHtml(node, i, 'leaf', lo, hi)).join('')}${aggCells(node)}${sparkCell(node)}</tr>`;
        parents.forEach((p) => { p.startRow = false; });
        return;
      }
      reg(node);
      if (node.isMeas) { // all measures as rows: the row's name, then a row per measure
        node.firstPending = `<b>${esc(node.name)}</b>`; node.startRow = true;
        node.kids.forEach((k) => emit(k, parents.concat(node)));
        return;
      }
      const key = node.path.join('\u001f'); const isClosed = closed.has(key);
      const tog = cfg.btnCollapse ? `<span class="tog" data-tog="${esc(key)}" title="${isClosed ? 'Open' : 'Close'}">${isClosed ? '+' : '−'}</span>` : '';
      const head = `${tog}<b>${esc(node.name)}</b>`;
      const subs = rows ? (node.sub || []) : (adds(T.m) ? [node] : []);
      const totLabel = (s, k, closedRow) => { const l = blank(); if (closedRow && k === 0) { takePending(l, parents); l[node.level] = head; } const tl = closedRow ? `Total <i>(${countLeaves(node)})</i>` : 'Total'; if (rows) { if (k === 0) l[Math.min(node.level + 1, depth - 2)] = `<span class="tot-l">${tl}</span>`; l[depth - 1] = `<span class="tot-l mn">${esc(mName(s.m))}</span>`; } else l[node.level + 1 < depth ? node.level + 1 : depth - 1] = `<span class="tot-l">${tl}</span>`; if (closedRow && k === 0 && node.level === depth - 1) l[node.level] = head; return l; };
      if (isClosed) {
        if (!subs.length) { const l = blank(); takePending(l, parents); l[node.level] = head; h += `<tr class="sub closed first lv${node.level}">${nameCells(l)}${blankCells()}</tr>`; return; }
        subs.forEach((s, k) => totalRow(s, totLabel(s, k, true), `sub closed lv${node.level}${k === 0 ? ' first' : ''}`));
        return;
      }
      node.firstPending = head; node.startRow = true;
      node.kids.forEach((k) => emit(k, parents.concat(node)));
      if (cfg.subtotals && countLeaves(node) > 1) subs.forEach((s, k) => totalRow(s, totLabel(s, k, false), `sub lv${node.level}`));
    }
    T.tree.forEach((node) => emit(node, []));
    if (cfg.grandTotal && T.leafCount > 1) T.grands.forEach((gn, k) => { const l = blank(); l[0] = k === 0 ? '<b>Grand Total</b>' : ''; if (rows) l[depth - 1] = `<b class="mn">${esc(mName(gn.m))}</b>`; totalRow(gn, l, `grand${k === 0 ? ' first' : ''}`); });
    h += '</tbody></table>';
    T.nodes = nodes;
    const wrap = $('table'); wrap.innerHTML = h;
    stickLeft();
    // keep the reader's scroll while it is the same table; else open at the latest period
    const colsKey = T.pers.map((p) => p.label).join('|') + '#' + depth;
    if (colsKey === lastColsKey) { wrap.scrollLeft = scroll.l; wrap.scrollTop = scroll.t; } else wrap.scrollLeft = wrap.scrollWidth;
    lastColsKey = colsKey;
    const notes = [];
    if (!rows && !adds(T.m) && (cfg.subtotals || cfg.grandTotal || cfg.totalCol)) notes.push(`${mName(T.m)} does not add up (a % or a distinct count): no totals, no week / month roll-up.`);
    if (rows && T.blocked.length) notes.push(`${T.blocked.join(', ')}: hidden at ${GRAIN_NAME[T.g].toLowerCase()} level (a distinct count can't be added up); back at ${GRAIN_NAME[model.native].toLowerCase()} level.`);
    if (rows && model.meas.some((x) => !adds(x) && !T.blocked.includes(mName(x)))) notes.push(`${model.meas.filter((x) => !adds(x)).map(mName).join(', ')}: no totals (does not add up).`);
    if (T.mixed) notes.push('Some distinct-count cells are empty: the sheet has several rows for them (e.g. a Filters field). Pick one value in the filter, or remove the field.');
    if (view.q) notes.push(`Search: "${view.q}" · ${T.leafCount} rows`);
    $('note').textContent = notes.join('   ');
    paintSelection();
  }
  // every measure as rows (Type › Sub Type › Measure): one table per measure, joined on the row
  const rowsLayout = () => !!(model && model.meas && model.meas.length > 1 && (view.layout || cfg.layout) === 'rows');
  function computeAll () {
    if (!rowsLayout()) { const t = computeTable(); t.grands = adds(t.m) ? [{ ...t.grand, m: t.m }] : []; return t; }
    const g = currentGrain();
    const tabs = model.meas.map((mm) => computeTable(mm, g));
    const base = tabs[0]; const nc = base.nc;
    const maps = tabs.map((t) => { const mp = new Map(); const walk = (n) => { mp.set((n.path || []).join('\u001f') + (n.leaf ? '\u0002' : ''), n); if (n.kids) n.kids.forEach(walk); }; t.tree.forEach(walk); return mp; });
    const empty = () => ({ v: new Array(nc).fill(null), text: new Array(nc).fill(''), keys: Array.from({ length: nc }, () => []) });
    let tree;
    if (!model.dims.length) tree = tabs.filter((t) => !t.blocked).map((t) => [t, model.meas.indexOf(t.m)]).map(([t, j]) => ({ ...(t.tree[0] || empty()), name: mName(model.meas[j]), m: model.meas[j], level: 0, leaf: true, seen: j }));
    else {
      const conv = (n) => {
        const key = n.path.join('\u001f');
        if (n.leaf) return { name: n.name, level: n.level, path: n.path, isMeas: true, seen: n.seen, kids: tabs.map((t, j) => { if (t.blocked) return null; const x = maps[j].get(key + '\u0002') || empty(); return { leaf: true, name: mName(model.meas[j]), level: n.level + 1, path: n.path, m: model.meas[j], v: x.v, text: x.text, keys: x.keys }; }).filter(Boolean) };
        return { name: n.name, level: n.level, path: n.path, seen: n.seen, kids: n.kids.map(conv), sub: tabs.map((t, j) => { const mm = model.meas[j]; if (!adds(mm)) return null; const x = maps[j].get(key) || empty(); return { name: 'Total', path: n.path, m: mm, v: x.v, keys: x.keys }; }).filter(Boolean) };
      };
      tree = base.tree.map(conv);
    }
    const grands = tabs.map((t, j) => (adds(model.meas[j]) ? { ...t.grand, m: model.meas[j] } : null)).filter(Boolean);
    return { ...base, m: model.meas[0], tree, grands, rowsLayout: true, blocked: tabs.filter((t) => t.blocked).map((t) => mName(t.m)), mixed: tabs.some((t) => t.mixed) };
  }
  let lastColsKey = '';
  function countLeaves (node) { return node.kids && !node.isMeas ? node.kids.reduce((a, k) => a + countLeaves(k), 0) : 1; }
  // the row-name columns stay on the left while the table scrolls: each one starts where the one before ends
  function stickLeft () {
    const tb = document.querySelector('table.tt'); if (!tb) return;
    const heads = [...tb.querySelectorAll('thead th.d')]; let left = 0;
    heads.forEach((th, j) => {
      const w = th.getBoundingClientRect().width;
      tb.querySelectorAll('.d' + j).forEach((c) => { c.style.left = left + 'px'; });
      left += w;
    });
    heads.forEach((th, j) => { if (j === heads.length - 1) tb.querySelectorAll('.d' + j).forEach((c) => c.classList.add('edge')); });
  }
  function spark (vals, color) {
    const done = vals.map((v, i) => ((T.partial && i === vals.length - 1) || (T.startFrom !== null && i === 0 && vals.length > 1) ? null : v));
    const pts = done.map((v, i) => [i, v]).filter((p) => p[1] !== null);
    if (pts.length < 2) return '';
    const w = 86; const hh = 24; const lo = Math.min(...pts.map((p) => p[1])); const hi = Math.max(...pts.map((p) => p[1]));
    const X = (i) => 2 + (i / Math.max(1, vals.length - 1)) * (w - 4); const Y = (v) => hh - 3 - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * (hh - 6);
    const d = 'M' + pts.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' L');
    const last = pts[pts.length - 1];
    return `<svg width="${w}" height="${hh}"><path d="${d}" fill="none" stroke="${esc(color)}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(last[0]).toFixed(1)}" cy="${Y(last[1]).toFixed(1)}" r="2.4" fill="${esc(color)}"/></svg>`;
  }

  // ---------------------------------------------------------------- heading, buttons, filters
  const ICON = '<svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M2 6.5h12M6 6.5v7" stroke="currentColor" stroke-width="1.6"/></svg>';
  const CAL = '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2 6.5h12M5.5 1.8v2.6M10.5 1.8v2.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  const DL = '<svg viewBox="0 0 16 16"><path d="M8 2.5v7.5M4.8 7.2 8 10.4l3.2-3.2M3 12.5h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const FILTER = '<svg viewBox="0 0 16 16"><path d="M2.5 3.5h11L9.3 8.6v3.6l-2.6 1.3V8.6z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  function fillParams (txt) { const all = pbar ? pbar.all() : []; return String(txt || '').replace(/\{([^{}]+)\}/g, (s, n) => { const p = all.find((x) => x.name.toLowerCase() === n.trim().toLowerCase()); return p && p.currentValue ? String(p.currentValue.formattedValue ?? p.currentValue.value) : s; }); }
  function heading () {
    const hd = $('heading');
    if (!cfg.showTitle || !model || model.empty || model.error || !T) { hd.innerHTML = ''; return; }
    const m = T.m; const t = cfg.title ? fillParams(cfg.title) : T.rowsLayout ? model.meas.map(mName).join(' · ') : mName(m);
    const range = T.pers.length ? `${T.pers[0].label} – ${T.pers[T.pers.length - 1].label} · ${T.pers.length} ${T.g ? GRAIN_NAME[T.g].toLowerCase() + (T.pers.length === 1 ? '' : 's') : 'periods'}` : '';
    const sub = cfg.subtitle ? fillParams(cfg.subtitle) : range;
    hd.innerHTML = `<span class="tt-ico">${ICON}</span><div class="tt-titles"><div class="tt-title">${esc(t)}</div>${sub ? `<div class="tt-sub">${esc(sub)}</div>` : ''}</div>`;
  }
  function chrome (on) {
    heading();
    const ctl = $('controls'); const fl = $('filters');
    if (!on) { ctl.innerHTML = ''; fl.innerHTML = ''; fl.hidden = true; $('note').textContent = ''; return; }
    const seg = (name, cur, items) => `<span class="tt-seg" data-ctl="${name}">${items.map(([v, t, ic]) => `<button type="button" data-v="${esc(v)}" class="${String(v) === String(cur) ? 'on' : ''}${ic ? ' ic' : ''}"${ic ? ' title="Pick dates"' : ''}>${ic || ''}${t ? `<span>${esc(t)}</span>` : ''}</button>`).join('')}</span>`;
    let html = '';
    if (cfg.btnLayout && model.meas.length > 1) html += seg('layout', rowsLayout() ? 'rows' : 'one', [['one', 'One measure'], ['rows', 'All measures']]);
    if (cfg.btnMeasure && model.meas.length > 1 && !rowsLayout()) html += seg('measure', vMeasure().id, model.meas.map((m) => [m.id, mName(m)]));
    const gs = grainsOffered();
    if (cfg.btnGrain && gs.length > 1 && (rowsLayout() || adds(vMeasure()))) html += seg('grain', currentGrain(), gs.map((g) => [g, GRAIN_NAME[g]]));
    if (cfg.btnShow) html += seg('show', vShow(), [['value', 'Value'], ['both', 'Value + change'], ['change', 'Change']]);
    if (cfg.btnColor) html += seg('color', vColor(), [['heat', 'Heat'], ['updown', 'Up / down'], ['off', 'Off']]);
    if (cfg.btnRange) {
      const total = T ? (() => { const s = new Set(); const g = currentGrain(); model.recs.forEach((r) => s.add(model.isDate ? periodStart(r.t, g) : r.label)); return s.size; })() : 0;
      const g = currentGrain(); const base = g === 'day' ? [7, 14, 30] : g === 'week' ? [8, 13, 26] : g === 'month' ? [6, 12, 24] : [4, 8, 12];
      const N = +cfg.lastN || 0; const ns = [...new Set(base.concat(N ? [N] : []))].filter((k) => k > 0 && k < total).sort((a, b) => a - b);
      const r = vN(); const cb = customBounds(); const items = ns.map((k) => [k, `Last ${k}`]).concat([[0, 'All']]);
      if (model.isDate) items.push(['custom', cb ? `${fmtD(cb.from)} – ${fmtD(cb.to)}` : '', CAL]);
      if (items.length > 1) html += seg('range', r === 'custom' ? 'custom' : r > 0 && r < total ? r : 0, items);
    }
    if (cfg.btnSort && model.dims.length) html += `<select class="tt-sel" data-ctl="sort" title="Sort the rows">${[['data', 'Rows: as set'], ['largest', 'Rows: largest first'], ['smallest', 'Rows: smallest first'], ['az', 'Rows: A–Z']].map(([v, t]) => `<option value="${v}" ${vSort() === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    if (cfg.btnSearch && model.dims.length) html += `<input class="tt-search" data-ctl="q" type="search" placeholder="Search rows…" value="${esc(view.q || '')}">`;
    if (cfg.btnCollapse && model.dims.length > 1) html += `<span class="tt-seg"><button type="button" data-all="open" title="Open every group">+ All</button><button type="button" data-all="close" title="Close every group">− All</button></span>`;
    if (cfg.btnDownload) html += `<span class="tt-dl"><button type="button" class="tt-dl-btn" id="dlBtn" title="Download">${DL}</button><span class="tt-dl-menu" id="dlMenu" hidden><button type="button" data-dl="csv">Download CSV <small>opens in Excel</small></button><button type="button" data-dl="copy">Copy the table <small>paste into Excel</small></button></span></span>`;
    // keep the search box focused while typing
    const active = document.activeElement; const typing = active && active.dataset && active.dataset.ctl === 'q'; const caret = typing ? active.selectionStart : 0;
    ctl.innerHTML = html;
    if (typing) { const s = ctl.querySelector('[data-ctl=q]'); if (s) { s.focus(); try { s.setSelectionRange(caret, caret); } catch (e) { /* n/a */ } } }
    // filters on the table
    const ex = excluded();
    fl.hidden = !model.fdims.length;
    fl.innerHTML = model.fdims.map((d, j) => {
      const all = relevantVals(j); const off = (ex[d.name] || []).filter((v) => all.includes(v));
      const txt = !off.length ? 'All' : all.length - off.length === 1 ? all.find((v) => !off.includes(v)) : `${all.length - off.length} of ${all.length}`;
      return `<span class="tt-f"><span class="tt-fl">${esc(d.name)}</span><button type="button" class="tt-fbtn${off.length ? ' some' : ''}" data-f="${j}">${FILTER}<span>${esc(txt)}</span></button></span>`;
    }).join('') + (Object.values(ex).some((a) => a && a.length) ? '<button type="button" class="tt-fclear" data-fclear="1">Clear filters</button>' : '');
  }
  function onControl (e) {
    if (e.target.closest('#dlBtn')) { const mn = $('dlMenu'); mn.hidden = !mn.hidden; hideTooltip(); return; }
    const d = e.target.closest('[data-dl]'); if (d) { $('dlMenu').hidden = true; download(d.dataset.dl); return; }
    const all = e.target.closest('[data-all]');
    if (all) { view.closed = all.dataset.all === 'open' ? [] : allGroupKeys(); saveView(); saveStartView(); render(); return; }
    const b = e.target.closest('[data-v]'); const g = e.target.closest('[data-ctl]'); if (!b || !g || g.tagName === 'SELECT') return;
    const ctl = g.dataset.ctl; const v = b.dataset.v;
    if (ctl === 'range' && v === 'custom') { openCalendar(b); return; }
    view[ctl] = ctl === 'range' ? +v : v;
    saveView(); saveStartView(); render();
  }
  let qTimer = 0;
  function onControlInput (e) {
    const el = e.target; const ctl = el.dataset && el.dataset.ctl; if (!ctl) return;
    if (ctl === 'sort' && e.type === 'change') { view.sort = el.value; saveView(); saveStartView(); render(); }
    if (ctl === 'q' && e.type === 'input') { clearTimeout(qTimer); qTimer = setTimeout(() => { view.q = el.value; saveView(); render(); }, 220); }
  }
  function allGroupKeys () {
    const keys = new Set(); const depth = model.dims.length;
    model.recs.forEach((r) => { for (let l = 0; l < depth - 1; l++) keys.add(r.path.slice(0, l + 1).join('\u001f')); });
    return [...keys];
  }
  function onTableClick (e) {
    const t = e.target.closest('[data-tog]');
    if (t) { e.stopPropagation(); const s = closedSet(); const k = t.dataset.tog; if (s.has(k)) s.delete(k); else s.add(k); view.closed = [...s]; saveView(); saveStartView(); render(); return; }
    const c = e.target.closest('.tt-c[data-n]'); if (!c || !T) return;
    e.stopPropagation();
    const node = T.nodes[+c.dataset.n]; const keys = node.keys[+c.dataset.i] || [];
    if (!keys.length) return;
    const same = selected && selected.size === keys.length && keys.every((k) => selected.has(k));
    selected = same ? null : new Set(keys); selCell = same ? null : c.dataset.n + ':' + c.dataset.i;
    hideTooltip(); paintSelection(); sendSelection({ pageX: e.pageX, pageY: e.pageY });
  }

  // ---------------------------------------------------------------- your own dates: quick ranges, or From – To (a calendar)
  function closeCalendar () { const p = $('calPop'); if (p) p.remove(); }
  function openCalendar (btn) {
    if ($('calPop')) { closeCalendar(); return; }
    hideTooltip(); closeFilterPop();
    const ts = model.recs.map((r) => r.t); const lo = Math.min(...ts); const hiD = Math.max(...ts);
    const H = new Date(hiD); const y = H.getUTCFullYear(); const mo = H.getUTCMonth();
    const wk = periodStart(hiD, 'week');
    const quick = [
      ['This week', wk, hiD], ['Last week', wk - 7 * DAY, wk - DAY],
      ['This month (MTD)', Date.UTC(y, mo, 1), hiD], ['Last month', Date.UTC(y, mo - 1, 1), Date.UTC(y, mo, 0)],
      ['Last 3 months', Date.UTC(y, mo - 2, 1), hiD], ['This year (YTD)', Date.UTC(y, 0, 1), hiD]
    ].filter(([, a, b]) => b >= lo && a <= hiD);
    const cb = customBounds();
    const pop = document.createElement('div'); pop.id = 'calPop'; pop.className = 'tt-pop tt-cal';
    pop.innerHTML = `<div class="tt-cal-list">${quick.map(([nm], i) => `<button type="button" data-q="${i}">${nm}</button>`).join('')}</div>
      <div class="tt-cal-sec"><span>From</span><input type="date" id="calFrom" value="${cb ? isoDate(cb.from) : isoDate(lo)}" min="${isoDate(lo)}" max="${isoDate(hiD)}"><span>To</span><input type="date" id="calTo" value="${cb ? isoDate(cb.to) : isoDate(hiD)}" min="${isoDate(lo)}" max="${isoDate(hiD)}"></div>
      <div class="tt-cal-foot"><button type="button" id="calClear">Show all</button><button type="button" id="calGo" class="go">Show</button></div>
      <div class="tt-pop-f">Data from ${fmtD(lo)} to ${fmtD(hiD)}${authoring() ? ' · saved with the workbook' : ''}</div>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect(); const w = pop.offsetWidth;
    pop.style.top = (r.bottom + 6) + 'px'; pop.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.right - w)) + 'px';
    const apply = (a, b) => { view.range = 'custom'; view.from = isoDate(Math.max(lo, Math.min(a, b))); view.to = isoDate(Math.min(hiD, Math.max(a, b))); saveView(); saveStartView(); closeCalendar(); render(); };
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const q = e.target.closest('[data-q]'); if (q) { const [, a, b] = quick[+q.dataset.q]; apply(a, b); return; }
      if (e.target.id === 'calGo') { const a = parseIso($('calFrom').value); const b = parseIso($('calTo').value); if (a !== null && b !== null) apply(a, b); return; }
      if (e.target.id === 'calClear') { view.range = 0; delete view.from; delete view.to; saveView(); saveStartView(); closeCalendar(); render(); }
    });
  }

  // ---------------------------------------------------------------- the filter drop-down (keep the values picked)
  function closeFilterPop () { const p = $('fPop'); if (p) p.remove(); }
  function onFilterClick (e) {
    if (e.target.closest('[data-fclear]')) { setExcluded({}); return; }
    const b = e.target.closest('[data-f]'); if (!b) return;
    if ($('fPop') && $('fPop').dataset.f === b.dataset.f) { closeFilterPop(); return; }
    openFilterPop(b, +b.dataset.f);
  }
  function setExcluded (ex) {
    const clean = {}; Object.keys(ex).forEach((k) => { if (ex[k] && ex[k].length) clean[k] = ex[k]; });
    if (authoring()) { cfg = { ...cfg, filters: clean }; delete view.filters; persist(); } else view.filters = clean;
    saveView(); render();
  }
  // relevant values: each list shows only the values left by the other filters (pick Incoming Funds → only its sub types)
  function relevantVals (j) {
    const all = model.fvals[j];
    if (cfg.relevantOnly === false || model.fdims.length < 2) return all;
    const ex = excluded(); const rel = new Set();
    model.recs.forEach((r) => { if (model.fdims.every((d, i) => i === j || !(ex[d.name] || []).includes(r.fv[i]))) rel.add(r.fv[j]); });
    return all.filter((v) => rel.has(v));
  }
  function openFilterPop (btn, j) {
    closeFilterPop(); hideTooltip();
    const d = model.fdims[j]; const all = relevantVals(j).slice().sort(natural); const off = new Set(excluded()[d.name] || []);
    const pop = document.createElement('div'); pop.id = 'fPop'; pop.className = 'tt-pop'; pop.dataset.f = String(j);
    pop.innerHTML = `<div class="tt-pop-h"><b>${esc(d.name)}</b><span><button type="button" data-pa="all">Show all</button> · <button type="button" data-pa="none">Unselect all</button></span></div>
      ${all.length > 8 ? '<input class="tt-pop-q" type="search" placeholder="Search…">' : ''}
      <div class="tt-pop-list">${all.map((v) => `<label class="tt-pop-i"><input type="checkbox" data-pv="${esc(v)}" ${off.has(v) ? '' : 'checked'}><span>${esc(v)}</span><button type="button" class="only" data-only="${esc(v)}">only</button></label>`).join('')}</div>
      <div class="tt-pop-f">${authoring() ? 'Saved with the workbook.' : 'For you only, until you reload.'}</div>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect(); const w = pop.offsetWidth;
    pop.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left)) + 'px';
    const below = innerHeight - r.bottom - 10; pop.style.top = (below > 160 ? r.bottom + 6 : Math.max(6, r.top - pop.offsetHeight - 6)) + 'px';
    pop.querySelector('.tt-pop-list').style.maxHeight = Math.max(120, Math.min(320, (below > 160 ? below : r.top) - 90)) + 'px';
    const full = model.fvals[j]; const apply = (offSet) => { if (all.every((v) => offSet.has(v))) return; const ex = { ...excluded() }; ex[d.name] = [...offSet]; setExcluded(ex); const nb = document.querySelector(`.tt-fbtn[data-f="${j}"]`); if (nb) openFilterPop(nb, j); };
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const pa = e.target.closest('[data-pa]'); if (pa) { apply(pa.dataset.pa === 'all' ? new Set() : new Set(full.filter((v) => v !== all[0]))); return; }
      const on = e.target.closest('[data-only]'); if (on) { e.preventDefault(); apply(new Set(full.filter((v) => v !== on.dataset.only))); }
    });
    pop.addEventListener('change', (e) => { const cb = e.target.closest('[data-pv]'); if (!cb) return; const s = new Set(excluded()[d.name] || []); if (cb.checked) s.delete(cb.dataset.pv); else s.add(cb.dataset.pv); apply(s); });
    const q = pop.querySelector('.tt-pop-q');
    if (q) { q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); pop.querySelectorAll('.tt-pop-i').forEach((l) => { l.hidden = !!t && !l.textContent.toLowerCase().includes(t); }); }); setTimeout(() => q.focus(), 0); }
  }

  // ---------------------------------------------------------------- download
  function tableRows () {
    const rows = !!T.rowsLayout; const depth = model.dims.length;
    const num = (v) => (v === null || v === undefined ? '' : +v.toFixed(6));
    const head = (depth ? model.dims.map((d) => d.name) : []).concat(rows || !depth ? ['Measure'] : []).concat(T.pers.map((p, i) => p.label + (T.partial && i === T.nc - 1 ? ` (${T.g ? TAG[T.g] : 'so far'})` : '')));
    const out = [head];
    const pad = (names) => { const a = names.slice(0, depth); while (a.length < depth) a.push(''); return a; };
    const line = (names, m, v) => out.push(pad(names).concat(rows || !depth ? [mName(m)] : []).concat(v.map(num)));
    const walk = (node) => {
      if (node.leaf) { line(node.path, node.m || T.m, node.v); return; }
      node.kids.forEach(walk);
      if (node.isMeas || !cfg.subtotals || countLeaves(node) < 2) return;
      (rows ? node.sub || [] : adds(T.m) ? [node] : []).forEach((sn) => line(node.path.concat(['Total']), sn.m || T.m, sn.v));
    };
    T.tree.forEach(walk);
    if (cfg.grandTotal) T.grands.forEach((gn) => line(['Grand Total'], gn.m, gn.v));
    return out;
  }
  async function download (kind) {
    if (!T) return;
    const rows = tableRows();
    if (kind === 'copy') {
      const tsv = rows.map((r) => r.join('\t')).join('\n'); let ok = false;
      try { await navigator.clipboard.writeText(tsv); ok = true; } catch (e) { /* not allowed here */ }
      if (!ok) { const ta = document.createElement('textarea'); ta.value = tsv; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch (e) { ok = false; } ta.remove(); }
      flash(ok ? 'Copied: paste into Excel' : 'Could not copy here'); return;
    }
    const q = (v) => (typeof v === 'number' ? String(v) : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
    const csv = '﻿' + rows.map((r) => r.map(q).join(',')).join('\r\n');
    const name = ((cfg.title || mName(T.m) || 'Trend Table').replace(/[^\w\- ]+/g, '').trim() || 'Trend Table') + '.csv';
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000); flash('Downloaded ' + name);
    } catch (e) { flash('Download is blocked here: use Copy the table'); }
  }
  function flash (text) {
    let f = $('flash'); if (!f) { f = document.createElement('div'); f.id = 'flash'; f.className = 'tt-flash'; document.body.appendChild(f); }
    f.textContent = text; f.classList.add('on'); clearTimeout(f.t); f.t = setTimeout(() => f.classList.remove('on'), 2200);
  }

  // ---------------------------------------------------------------- tooltip
  document.addEventListener('mousemove', (e) => {
    const c = e.target.closest && e.target.closest('.tt-c[data-n]'); if (!c || !T || !T.nodes) { hideTooltip(); return; }
    const node = T.nodes[+c.dataset.n]; const i = +c.dataset.i; const m = node.m || T.m; const v = node.v[i]; if (v === null || v === undefined) return;
    const gTot = T.grands.find((x) => x.m === m); const isGrand = T.grands.includes(node);
    const part = T.partial && i === T.nc - 1;
    const row = (l, r) => `<div class="tt-tt-row"><span>${l}</span>${r}</div>`;
    const name = isGrand ? 'Grand Total' : node.leaf ? (node.path.length ? node.path.join(' › ') : mName(m)) : node.path.join(' › ') + ' · Total';
    let html = `<div class="tt-tt-head">${esc(name)}</div><div class="tt-tt-sub">${esc(T.pers[i].label)}${part ? ` (${esc(T.g ? TAG[T.g] : 'so far')}, not complete)` : ''}${T.startFrom !== null && i === 0 && T.nc > 1 ? ` (from ${esc(dayText(T.startFrom))}, where the data starts)` : ''} · ${esc(mName(m))}</div>`;
    html += row('Value', `<b>${esc(valText(m, v, node.leaf && node.text ? node.text[i] : ''))}</b>`);
    let pj = -1; for (let j = i - 1; j >= 0; j--) if (node.v[j] !== null) { pj = T.startFrom !== null && j === 0 ? -1 : j; break; }
    if (pj >= 0) { const g = change(m, v, node.v[pj]); if (g !== null) html += row(`vs ${esc(T.pers[pj].label)}`, `<span class="${isGood(m, g) ? 'up' : 'down'}">${esc(chgText(m, g, true))}</span>`); }
    if (adds(m) && !isGrand && gTot && gTot.v[i]) html += row('Share of Grand Total', `<b>${(v / gTot.v[i] * 100).toFixed(1)}%</b>`);
    // all measures as rows: the other measures of the same row and date
    if (T.rowsLayout && node.leaf && node.m) { const sib = T.nodes.filter((x) => x.leaf && x.m && x !== node && x.path === node.path); sib.forEach((x) => { if (x.v[i] !== null) html += row(esc(mName(x.m)), `<b>${esc(valText(x.m, x.v[i]))}</b>`); }); }
    const done = node.v.filter((x, j) => x !== null && !(T.partial && j === T.nc - 1) && !(T.startFrom !== null && j === 0 && T.nc > 1));
    if (done.length > 1) {
      html += row('Average', `<b>${esc(valText(m, done.reduce((a, x) => a + x, 0) / done.length))}</b>`);
      if (!part) html += row('Rank', `<b>#${[...done].sort((a, b) => (ms(m).lower ? a - b : b - a)).indexOf(v) + 1} of ${done.length}</b>`);
    }
    const tt = $('tooltip'); tt.innerHTML = html; tt.hidden = false; tt.className = 'tt-tooltip ' + tipClass();
    const r = tt.getBoundingClientRect(); let xx = e.clientX + 14; let yy = e.clientY + 14;
    if (xx + r.width > innerWidth - 4) xx = e.clientX - r.width - 14;
    if (yy + r.height > innerHeight - 4) yy = Math.max(4, e.clientY - r.height - 14);
    tt.style.left = Math.max(4, xx) + 'px'; tt.style.top = yy + 'px';
  });
  function tipClass () {
    if (cfg.tipStyle === 'dark') return 'dark';
    if (cfg.tipStyle !== 'custom') return 'light';
    const c = String(cfg.tipBg || '#ffffff').replace('#', ''); if (c.length < 6) return 'light';
    const lum = (0.299 * parseInt(c.slice(0, 2), 16) + 0.587 * parseInt(c.slice(2, 4), 16) + 0.114 * parseInt(c.slice(4, 6), 16)) / 255;
    return lum < 0.55 ? 'dark' : 'light';
  }

  // ================================================================ click a cell: filter the dashboard (one dashboard-wide filter action)
  let selected = null; let selCell = null; let liveModel = null; let sentKeys = new Set(); let selecting = Promise.resolve(); let selPending = null; let awaitingFull = 0;
  function paintSelection () {
    const box = $('table'); box.classList.toggle('has-sel', !!selected);
    box.querySelectorAll('.tt-c[data-n]').forEach((nd) => nd.classList.toggle('picked', !!selCell && selCell === nd.dataset.n + ':' + nd.dataset.i));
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
    const byKey = new Map(); src.recs.forEach((r) => { (byKey.get(r.rowKey) || byKey.set(r.rowKey, []).get(r.rowKey)).push(r.tuple); });
    if (liveModel && ![...selected].every((k) => byKey.has(k))) { selPending = ev || {}; awaitingFull = Date.now(); doSelect([], null); setTimeout(refresh, 3000); setTimeout(refresh, 8000); return; }
    doSelect([].concat(...[...selected].map((k) => byKey.get(k) || [])), ev);
  }

  // ================================================================ settings, style, helpers
  const authoring = () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (e) { return false; } };
  function persist () { try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (e) { /* n/a */ } }
  // choices made while editing the workbook are where everyone starts
  function saveStartView () {
    if (!authoring()) return;
    const next = { ...cfg };
    if (view.measure) next.measure = view.measure;
    if (view.layout) next.layout = view.layout;
    if (view.show) next.showAs = view.show;
    if (view.color) next.color = view.color;
    if (view.grain) next.grain = view.grain;
    if (view.range !== undefined) { next.lastN = view.range; if (view.range === 'custom') { next.rangeFrom = view.from; next.rangeTo = view.to; } }
    if (view.sort) next.sort = view.sort;
    if (view.closed) next.closed = view.closed;
    cfg = next; persist();
  }
  function tint (hex, a) { const c = String(hex).replace('#', ''); if (c.length < 6) return hex; const ch = (k) => Math.round(255 + (parseInt(c.slice(k, k + 2), 16) - 255) * a); return `rgb(${ch(0)},${ch(2)},${ch(4)})`; }
  const FONTS = { system: '-apple-system, "Segoe UI", Roboto, Arial, sans-serif', tableau: '"Benton Sans", "Tableau Book", -apple-system, "Segoe UI", Arial, sans-serif', arial: 'Arial, Helvetica, sans-serif', helvetica: '"Helvetica Neue", Helvetica, Arial, sans-serif', segoe: '"Segoe UI", Tahoma, Arial, sans-serif', georgia: 'Georgia, "Times New Roman", serif' };
  function applyStyle () {
    const r = document.documentElement.style;
    const bg = cfg.background === 'white' ? '#ffffff' : cfg.background === 'custom' ? (cfg.bgColor || '#ffffff') : 'transparent';
    r.setProperty('--surface', bg);
    r.setProperty('--sticky-bg', bg !== 'transparent' ? bg : (cfg.freezeBg || '#ffffff'));
    r.setProperty('--font', FONTS[cfg.fontFamily] || FONTS.system);
    r.setProperty('--title-size', (+cfg.titleSize || 15) + 'px'); r.setProperty('--sub-size', (+cfg.subtitleSize || 11) + 'px');
    r.setProperty('--cell-size', (+cfg.numSize || 12) + 'px'); r.setProperty('--name-size', (+cfg.nameSize || 12) + 'px'); r.setProperty('--head-size', (+cfg.headSize || 11) + 'px');
    r.setProperty('--title-color', cfg.titleColor || '#0b0b0b'); r.setProperty('--name-color', cfg.nameColor || '#0b0b0b'); r.setProperty('--sub-color', cfg.subColor || '#898781');
    const sz = { compact: [28, 62], comfortable: [36, 74], roomy: [46, 88] }[cfg.cellSize] || [36, 74];
    r.setProperty('--cell-h', sz[0] + 'px'); r.setProperty('--cell-w', sz[1] + 'px'); r.setProperty('--cell-r', (+cfg.radius >= 0 ? +cfg.radius : 9) + 'px');
    r.setProperty('--col-w', (+cfg.colPx || 96) + 'px');
    r.setProperty('--up', cfg.upColor); r.setProperty('--down', cfg.downColor);
    r.setProperty('--accent', model && model.meas && T ? mColor(T.m) : cfg.heatColor);
    r.setProperty('--tip-bg', cfg.tipStyle === 'custom' ? cfg.tipBg : cfg.tipStyle === 'dark' ? '#101114' : '#ffffff');
  }
  function hideTooltip () { const t = $('tooltip'); if (t) t.hidden = true; }
  function showEmpty (html) { const e = $('empty'); e.innerHTML = `<div>${html}</div>`; e.hidden = false; }
  function loadSettings () {
    let saved = {};
    try { const raw = tableau.extensions.settings.get('config'); if (raw) saved = JSON.parse(raw); } catch (e) { /* none */ }
    cfg = { ...DEFAULTS, ...saved };
    ['measures', 'paramStyle', 'paramLabel', 'rowSort', 'rowOrder'].forEach((k) => { cfg[k] = cfg[k] && typeof cfg[k] === 'object' ? cfg[k] : {}; });
  }
  async function openFormatDialog () {
    const url = new URL('format.html' + window.location.search, window.location.href).href;
    if (pbar) await pbar.read(false);
    const c2 = {
      measures: model && model.meas ? model.meas.map((m) => ({ id: m.id, pct: !!m.unit.pct, distinct: !!m.distinct, color: PALETTE[m.i % PALETTE.length] })) : [],
      native: model && model.native, isDate: !!(model && model.isDate), dims: model && model.dims ? model.dims.map((d) => d.name) : [],
      dimValues: model && model.dims ? model.dims.map((d, j) => { const s = []; const seen = new Set(); model.recs.forEach((r) => { const v = r.path[j]; if (!seen.has(v)) { seen.add(v); s.push(v); } }); return s; }) : [],
      paramList: pbar ? pbar.list() : []
    };
    try { await tableau.extensions.ui.displayDialogAsync(url, JSON.stringify({ ctx: c2, defaults: DEFAULTS }), { width: 580, height: 740 }); } catch (e) { if (!(tableau.ErrorCodes && e.errorCode === tableau.ErrorCodes.DialogClosedByUser)) console.error(e); }
    settingsChanged();
  }
  function toNumber (dv) { if (!dv) return null; const v = typeof dv.nativeValue === 'number' ? dv.nativeValue : (dv.nativeValue === null ? NaN : Number(dv.value)); return Number.isFinite(v) ? v : null; }
  function resolve (name, names) {
    if (names.includes(name)) return name;
    const lc = String(name).toLowerCase(); const cn = cleanName(name).toLowerCase();
    return names.find((n) => n.toLowerCase() === lc) || names.find((n) => cleanName(n).toLowerCase() === cn) || names.find((n) => n.toLowerCase().includes(cn)) || null;
  }
  const cleanName = (n) => String(n || '').replace(/^(SUM|AVG|MIN|MAX|CNT|CNTD|COUNT|COUNTD|MEDIAN|ATTR|AGG|YEAR|QUARTER|MONTH|WEEK|DAY|MDY|MY)\((.*)\)$/i, '$2');
  const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  function detectUnit (sample) {
    if (!sample) return { prefix: '', pct: false };
    const s = String(sample).trim();
    return { prefix: (s.match(/^[^\d\-−(.]*/) || [''])[0], pct: /%\s*$/.test(s) };
  }
  function esc (s) { return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
  function debounce (fn, ms2) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms2); }; }

  { const v = document.querySelector('meta[name="ext-version"]'); console.log('[' + document.title + '] version', v ? v.content : '?'); }
  init();
})();
