/* KPI Table – Tableau Viz Extension
 * One row per metric (the measures on Metrics), one column per period (the Period field: a date or
 * your own label like Jan-2026 / W45-2026 / 13 Dec 2026). Tableau computes every cell, so unique
 * counts are exact; the extension only shows them:
 *   - soft rounded cells colored per row: heat (low → high), up / down vs the previous period, or off;
 *   - value, value + change, or change (relative %, or pp for a % metric); lower-is-better rows;
 *   - the current period (MTD / WTD / today) marked, not colored as if complete;
 *   - groups, a trend per row, a tooltip (vs previous, vs last year, rank);
 *   - Breakdown dimensions: hidden when only "All", else a row per value under each metric;
 *   - Tableau parameters as buttons / dropdowns (changing one changes the parameter).
 * Click a cell to filter the dashboard to that period.
 */
/* global tableau, ExtMenu */
'use strict';

(function () {
  const DAY = 864e5;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const PALETTE = ['#1a9a55', '#3156d3', '#7a4fd6', '#e0782f', '#c2417c', '#0f8fa3', '#8a6d1f', '#5b6cff', '#d4a017', '#2f9e8f'];
  const DEFAULTS = {
    eyebrow: '', title: '', showTitle: true, showSub: true, titleIcon: true,
    show: 'value', btnShow: true, // value | both (value + change) | change
    color: 'heat', btnColor: true, // heat | change (up / down vs previous) | off
    lastN: 12, btnRange: true, // the last N periods (0 = all, 'custom' = rangeFrom – rangeTo); a Last N / All / calendar button
    rangeFrom: '', rangeTo: '', // your own dates, yyyy-mm-dd
    partial: 'auto', // the last period is not complete yet: auto (it contains today) | yes | no
    showTrend: true, // the trend column on the right
    btnMetrics: true, // a Metrics button: tick the metrics to show (keep / remove rows)
    btnDownload: true, // a download button: CSV (opens in Excel) or copy the table
    btnHelp: true, // a "How to use" (i) button that opens the How-to Guide (an animated walkthrough of this table)
    scale: 'row', // color scale: each row | each metric (all its breakdown rows together)
    align: 'right', // numbers in the cells: right | center | left
    colWidth: 'fit', // period columns: 'fit' (as wide as the numbers), 'fill' (share the whole width) or 'custom' (colPx)
    colPx: 100, // the period column width for 'custom', px
    wrapNames: false, nameMax: 230, // long metric names on two lines, the column at most this wide
    numFmt: 'tableau', // tableau (the workbook's number format) | compact (12.3K, 4.5M)
    metrics: {}, // per metric id: { name, color, lower, hide, group, fmt }
    durationParam: 'auto', // the Date Duration parameter: 'auto' (found by its name / values), '' (none) or its name
    nameFind: '', nameReplace: '', // in every metric name: replace this text (e.g. "in Period") with that ("during {Date Duration}")
    valueText: {}, // how each value of that parameter reads in names, e.g. { Monthly: 'Month' } (missing = the value as is)
    groupShow: {}, // per group name: the parameter values it shows for (missing = always)
    metricOrder: [], // metric ids in the order to show them ([] = as on Metrics in Tableau)
    params: null, // the parameters to show (names); null = every list parameter
    paramOrder: null, // the order of the parameters (names); null = by name, numbers in order (Dimension 1, 2, 3)
    bOrder: 'smart', bReverse: false, // breakdown rows: smart (by the numbers in the labels, else A–Z) | largest | az | data
    // Top N breakdown rows (e.g. the top 10 receiving countries), ranked per metric, biggest first
    topN: 0, // 0 = every row
    topBy: 'latest', // latest (the last period shown, e.g. December MTD) | range (the total of the periods shown)
    topRest: 'hide', // the rest: hide | others (one "Others" row adding them up; not for % metrics)
    btnTop: true, // a Top N button on the table
    // Same days in every period (Dec 1–24 vs Nov 1–24 …): a button that sets a Tableau parameter; a calc filter in the
    // workbook keeps those days, so the numbers stay exact (unique counts too)
    sameParam: 'auto', // the parameter: 'auto' (found by its name / values), '' (none) or its name
    sameTo: 'today', // the days kept, for the labels: up to today | yesterday (as in the calc filter), when there's no end date parameter
    sameEnd: 'auto', // a date parameter (e.g. End Date) whose day is the last day kept: 'auto' (found by its name), '' (none: today / yesterday) or its name
    btnSame: true, // the "Full months | Same days" button
    paramStyle: {}, paramLabel: {}, paramPos: 'bar', // bar (under the title) | top (next to the buttons)
    tipStyle: 'light', tipBg: '#ffffff',
    upColor: '#14804a', downColor: '#c8372d', lowerColor: '#c8372d',
    cellSize: 'comfortable', // compact | comfortable | roomy
    radius: 9, frame: true,
    fontFamily: 'system', titleSize: 15, numSize: 12.5, nameSize: 12.5, headSize: 11,
    background: 'transparent', bgColor: '#ffffff',
    freezeBg: '#ffffff', freezeClear: false // transparent background: the color behind the frozen metric column, headers and trend (match the dashboard), or see-through
  };

  let cfg = { ...DEFAULTS };
  let worksheet = null; let model = null; let lastData = null;
  let view = {}; let params = []; // the Tableau parameters (objects)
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
    await readParams(true);
    const ro = new ResizeObserver(debounce(() => { if (model && (document.body.clientWidth !== drawn.w || document.body.clientHeight !== drawn.h)) render(); }, 80));
    ro.observe(document.body);
    $('controls').addEventListener('click', onControl);
    // drag a metric by its ⋮⋮ in the Metrics menu (pointer events: Tableau's browser has no reliable native drag and drop)
    PointerSort.attach($('controls'), { handle: '.kt-mt-grip', row: '.kt-mt-row', idOf: (r) => model.metrics[+r.dataset.row].id,
      onDrop: (id, target, after) => { const ids = orderIds().filter((x) => x !== id); ids.splice(ids.indexOf(target) + (after ? 1 : 0), 0, id); setOrder(ids); } });
    $('params').addEventListener('click', onParam); $('params').addEventListener('change', onParam);
    $('controls').addEventListener('change', onParam);
    $('controls').addEventListener('click', onParam);
    document.addEventListener('click', (e) => { if (selected && !e.target.closest('.kt-c, .kt-controls, .kt-params')) { selected = null; sendSelection(); paintSelection(); } });
    // Tableau Server draws a blue focus border while the extension has the keyboard focus: hand it back after a click
    document.addEventListener('pointerup', (ev) => setTimeout(() => {
      if (ev.button !== 0 || document.querySelector('.ext-menu')) return;
      const a = document.activeElement; if (a && a.matches && a.matches('input, select, textarea')) return;
      try { window.parent.focus(); } catch (e) { /* not allowed here */ }
    }, 0));
    ExtMenu.attach(() => { hideTooltip(); return [ExtMenu.authoring() && { label: 'Format Extension…', icon: 'format', action: openFormatDialog }]; });
    load();
  }
  // ---------------------------------------------------------------- Tableau parameters
  let paramWatch = new Set();
  async function readParams (listen) {
    try { params = await worksheet.getParametersAsync(); } catch (e) { params = []; }
    if (listen) params.forEach((p) => { if (paramWatch.has(p.name)) return; paramWatch.add(p.name); try { p.addEventListener(tableau.TableauEventType.ParameterChanged, async () => { await readParams(false); if (model && !model.empty && !model.error && ((durParam() && durParam().name === p.name) || (sameParam() && sameParam().name === p.name) || (endParam() && endParam().name === p.name))) render(); else drawParams(); }); } catch (e) { /* n/a */ } });
  }
  // ---------------------------------------------------------------- the Date Duration parameter: group rules + "Period" → Month / Week / Year
  const DUR_NAME = /duration|period|grain|granularity|date ?level|frequency|time ?unit|date ?type/i;
  const DUR_VAL = /^(daily|day|weekly|week|monthly|month|quarterly|quarter|yearly|year|annual|annually|mtd|qtd|ytd|wtd)$/i;
  function durParam () {
    if (!cfg.durationParam) return null;
    const lists = params.filter(isList);
    if (cfg.durationParam !== 'auto') return params.find((p) => p.name === cfg.durationParam) || null;
    const vals = (p) => p.allowableValues.allowableValues.map((v) => String(v.formattedValue ?? v.value).trim());
    return lists.find((p) => DUR_NAME.test(p.name) && vals(p).some((v) => DUR_VAL.test(v))) || lists.find((p) => vals(p).filter((v) => DUR_VAL.test(v)).length >= 2) || null;
  }
  // ---------------------------------------------------------------- Same days in every period (a Tableau parameter + a calc filter)
  const SAME_NAME = /same|like.?for.?like|lfl|period basis|compare basis|cut.?off|days basis|mtd basis/i;
  const SAME_VAL = /same|to.?date|mtd|like|days|cut/i;
  const pVals = (p) => p.allowableValues.allowableValues;
  const pText = (v) => String(v.formattedValue ?? v.value).trim();
  function sameParam () {
    if (!cfg.sameParam) return null;
    const lists = params.filter((p) => isList(p) && pVals(p).length === 2);
    if (cfg.sameParam !== 'auto') return lists.find((p) => p.name === cfg.sameParam) || null;
    const two = (p) => pVals(p).some((v) => SAME_VAL.test(pText(v))) && pVals(p).some((v) => !SAME_VAL.test(pText(v)));
    return lists.find((p) => SAME_NAME.test(p.name) && two(p)) || lists.find((p) => SAME_NAME.test(p.name)) || null;
  }
  // the parameter's two values: { full, same }
  function sameVals (p) { const vs = pVals(p); const same = vs.find((v) => SAME_VAL.test(pText(v))) || vs[1]; return { same, full: vs.find((v) => v !== same) }; }
  function sameOn () { const p = sameParam(); if (!p || !p.currentValue) return false; return String(p.currentValue.value) === String(sameVals(p).same.value); }
  // the last day kept in every period (for the labels): today, or yesterday
  // the end date parameter: the calc filter uses DAY([End Date]), so the labels follow its day
  const END_NAME = /end|to.?date|until|up.?to|as.?of|cut.?off/i; const START_NAME = /start|from|begin/i;
  const isDateP = (p) => /date/i.test(String(p.dataType || ''));
  function endParam () {
    if (!cfg.sameEnd) return null;
    const dates = params.filter(isDateP);
    if (cfg.sameEnd !== 'auto') return dates.find((p) => p.name === cfg.sameEnd) || null;
    return dates.find((p) => END_NAME.test(p.name) && !START_NAME.test(p.name)) || null;
  }
  // the day of the month of a date parameter's value (a Date, "2026-12-25", or the workbook's own format)
  function paramDay (p) {
    const cv = p && p.currentValue; if (!cv) return null;
    for (const v of [cv.value, cv.nativeValue]) {
      if (v instanceof Date && !isNaN(v)) return v.getUTCHours() === 0 ? v.getUTCDate() : v.getDate();
      const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return +m[3];
    }
    const t = Date.parse(cv.formattedValue); return Number.isFinite(t) ? new Date(t).getDate() : null;
  }
  function cutDay () {
    const d = paramDay(endParam()); if (d) return d;
    const t = todayUTC() - (cfg.sameTo === 'yesterday' ? DAY : 0); return new Date(t).getUTCDate();
  }
  const sameTag = (kind) => (kind === 'month' ? `1–${cutDay()}` : kind === 'week' ? 'same weekdays' : 'to date');
  async function setSame (on) {
    const p = sameParam(); if (!p) return;
    const dv = on ? sameVals(p).same : sameVals(p).full;
    setUpdating(true); setTimeout(() => { if (!loading) setUpdating(false); }, 5000);
    let ok = false;
    for (const v of [dv.formattedValue, String(dv.value)].filter((x, k, a) => x !== undefined && x !== null && a.indexOf(x) === k)) { try { await p.changeValueAsync(v); ok = true; break; } catch (er) { console.warn('Parameter value not accepted:', v, er); } }
    if (!ok) setUpdating(false);
    await readParams(false); render();
  }
  const durValue = () => { const p = durParam(); const c = p && p.currentValue; return c ? String(c.formattedValue ?? c.value) : null; };
  // names may hold a parameter in braces: "During {Date Duration}" → "During Month" (Format → Metrics sets how each value reads)
  function nameText (s) {
    const dp = durParam();
    return String(s || '').replace(/\{([^{}]+)\}/g, (all, n) => {
      const p = params.find((x) => x.name.toLowerCase() === n.trim().toLowerCase()); const c = p && p.currentValue; if (!c) return all;
      const v = String(c.formattedValue ?? c.value);
      return dp && p.name === dp.name && cfg.valueText && cfg.valueText[v] ? cfg.valueText[v] : v;
    });
  }
  function groupOn (g) {
    const rule = g && cfg.groupShow && cfg.groupShow[g]; if (!Array.isArray(rule)) return true;
    const v = durValue(); return v === null ? true : rule.includes(v);
  }
  const ruleOff = (m) => !groupOn(mc(m).group || '');
  const isList = (p) => p.allowableValues && p.allowableValues.type === 'list' && (p.allowableValues.allowableValues || []).length;
  const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  function orderedParams () {
    const byName = params.slice().sort((a, b) => natural(a.name, b.name));
    if (!Array.isArray(cfg.paramOrder)) return byName;
    const pos = (p) => { const i = cfg.paramOrder.indexOf(p.name); return i < 0 ? 1e6 + byName.indexOf(p) : i; }; // new parameters go last
    return byName.sort((a, b) => pos(a) - pos(b));
  }
  const shownParams = () => { const sp = cfg.btnSame ? sameParam() : null; return orderedParams().filter((p) => (!sp || p.name !== sp.name) && (Array.isArray(cfg.params) ? cfg.params.includes(p.name) : isList(p))); };
  function paramHtml (p) {
    const label = cfg.paramLabel && cfg.paramLabel[p.name] !== undefined ? cfg.paramLabel[p.name] : p.name;
    const cur = p.currentValue || {}; const curV = String(cur.value);
    const style = (cfg.paramStyle && cfg.paramStyle[p.name]) || 'auto';
    let ctl = '';
    if (isList(p)) {
      const vals = p.allowableValues.allowableValues;
      const buttons = style === 'buttons' || (style === 'auto' && vals.length <= 4);
      if (buttons) ctl = `<span class="kt-seg" data-param="${esc(p.name)}">${vals.map((v, i) => `<button type="button" data-pv="${i}" class="${String(v.value) === curV ? 'on' : ''}">${esc(v.formattedValue ?? v.value)}</button>`).join('')}</span>`;
      else ctl = `<select data-param="${esc(p.name)}">${vals.map((v, i) => `<option value="${i}" ${String(v.value) === curV ? 'selected' : ''}>${esc(v.formattedValue ?? v.value)}</option>`).join('')}</select>`;
    } else {
      const dt = String(p.dataType || '').toLowerCase();
      const type = /date/.test(dt) ? 'date' : /int|float|real|number/.test(dt) ? 'number' : 'text';
      const v = type === 'date' ? String(cur.value || '').slice(0, 10) : (cur.value ?? '');
      ctl = `<input type="${type}" data-param="${esc(p.name)}" value="${esc(v)}">`;
    }
    return `<span class="kt-p">${label ? `<span>${esc(label)}</span>` : ''}${ctl}</span>`;
  }
  function drawParams () {
    const list = shownParams();
    const html = list.map(paramHtml).join('<span class="kt-p-sep"></span>');
    const inTop = cfg.paramPos === 'top';
    $('params').innerHTML = inTop ? '' : html;
    const slot = $('paramSlot'); if (slot) slot.innerHTML = inTop ? html : '';
  }
  async function onParam (e) {
    const el = e.target.closest('[data-pv], select[data-param], input[data-param]'); if (!el) return;
    if (e.type === 'click' && !el.matches('[data-pv]')) return;
    if (e.type === 'change' && el.matches('[data-pv]')) return;
    const host = el.closest('[data-param]'); const p = params.find((x) => x.name === host.dataset.param); if (!p) return;
    // Tableau takes a list value as the text it shows (the alias, e.g. "15th to 14th"), not the stored value
    let tries;
    if (el.matches('[data-pv]') || el.tagName === 'SELECT') {
      const i = +(el.dataset.pv ?? el.value); const dv = p.allowableValues.allowableValues[i]; if (!dv) return;
      const isDate = /date/i.test(String(p.dataType));
      tries = [dv.formattedValue, String(dv.value)];
      if (isDate) { const t = parseIso(String(dv.value)); if (t !== null) tries.push(new Date(t)); }
      if (el.matches('[data-pv]')) [...host.children].forEach((b) => b.classList.toggle('on', b === el));
    } else {
      tries = el.type === 'date' ? [el.value, new Date(parseIso(el.value))] : [String(el.value)];
    }
    tries = tries.filter((v, k) => v !== undefined && v !== null && v !== '' && tries.findIndex((x) => String(x) === String(v)) === k);
    setUpdating(true); setTimeout(() => { if (!loading) setUpdating(false); }, 5000); // a parameter the sheet doesn't use: no data change
    let ok = false;
    for (const v of tries) { try { await p.changeValueAsync(v); ok = true; break; } catch (er) { console.warn('Parameter value not accepted:', v, er); } }
    if (!ok) setUpdating(false);
    await readParams(false); drawParams();
  }

  const VIEW_OF = { show: 'show', color: 'color', lastN: 'range', topN: 'topN', topBy: 'topBy' };
  async function settingsChanged () {
    const before = { ...cfg };
    loadSettings();
    let dropped = false;
    for (const k in VIEW_OF) if (JSON.stringify(before[k]) !== JSON.stringify(cfg[k]) && view[VIEW_OF[k]] !== undefined) { delete view[VIEW_OF[k]]; dropped = true; }
    if (dropped) saveView();
    render();
  }
  const viewKey = () => 'kpitable.view.' + (worksheet && worksheet.name) + '.' + location.pathname;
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

  // ================================================================ model: cells by metric × breakdown row × period
  // ---------------------------------------------------------------- standard: the Filters shelf as drop-downs (shared/std-kit.js)
  let SK_ENC = null; const SK_VIEW = (typeof view !== 'undefined') ? null : {};
  const SF = StdKit.filters({
    anchor: () => document.getElementById('table'),
    cfg: () => cfg, view: () => (SK_VIEW || view),
    saveView: () => { try { if (typeof saveView === 'function') saveView(); } catch (er) { /* n/a */ } },
    authoring: () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (er) { return false; } },
    saveCfg: (next) => { cfg = next; try { tableau.extensions.settings.set('config', JSON.stringify(next)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (er) { /* n/a */ } },
    onChange: () => { if (lastData) { try { model = buildModel(lastData, SK_ENC); } catch (er) { model = { error: er.message }; } } render(); }
  });
  function buildModel (data, enc) { SK_ENC = enc; return buildModelCore(SF.prepare(data, enc), enc); }
  function buildModelCore ({ rows, columns }, enc) {
    const pF = enc.period && enc.period[0]; const mF = enc.metrics || []; const bF = enc.breakdown || [];
    if (!pF || !mF.length) return { empty: true, need: [!pF && 'a <b>Period</b> (e.g. MONTH(date) or your Formatted Date)', !mF.length && 'measures onto <b>Metrics</b>'].filter(Boolean) };
    if (!rows.length) return { empty: true, noData: true };
    const names = columns.map((c) => c.fieldName);
    const taken = new Set();
    const key = (f) => { if (!f) return null; const k = resolve(f.name, names.filter((n) => !taken.has(n))) || resolve(f.name, names); if (k) taken.add(k); return k; };
    const pK = key(pF);
    const metrics = mF.map((f) => ({ f, k: key(f) })).filter((x) => x.k).map((x, i) => ({ id: x.k, raw: cleanName(x.k).trim(), i, sample: null }));
    const dims = bF.map((f) => ({ k: key(f), name: f.name ? cleanName(f.name) : '' })).filter((d) => d.k);
    // the periods (columns), in data order first
    const cols = []; const colOf = new Map();
    const dimVals = dims.map(() => new Set());
    rows.forEach((r) => {
      const dv = r[pK]; if (!dv) return;
      const label = String(dv.formattedValue ?? dv.value); if (!colOf.has(label)) { colOf.set(label, cols.length); cols.push({ label, raw: dv }); }
      dims.forEach((d, j) => { const v = r[d.k]; dimVals[j].add(String(v ? (v.formattedValue ?? v.value) : '')); });
    });
    // a breakdown dimension that is only "All" (or one value) is hidden
    const shownDims = dims.filter((d, j) => dimVals[j].size > 1); // only "All" (or one value): nothing to break down
    const bkeyOf = (r) => shownDims.map((d) => { const v = r[d.k]; return String(v ? (v.formattedValue ?? v.value) : ''); }).join(' · ');
    const bkeys = []; const bSeen = new Set();
    const cells = new Map(); // `${metric}|${bkey}|${col}` → { v, text }
    const tuples = new Map(); // `${bkey}|${col}` → tuple ids
    rows.forEach((r) => {
      const dv = r[pK]; if (!dv) return; const c = colOf.get(String(dv.formattedValue ?? dv.value));
      const bk = bkeyOf(r); if (!bSeen.has(bk)) { bSeen.add(bk); bkeys.push(bk); }
      const tk = bk + '|' + c; (tuples.get(tk) || tuples.set(tk, []).get(tk)).push(...(r.__tupleIds || [r.__tupleId]));
      metrics.forEach((m) => {
        const x = r[m.id]; const v = toNumber(x); if (v === null) return;
        const ck = m.id + '|' + bk + '|' + c; const prev = cells.get(ck);
        cells.set(ck, prev ? { v: prev.v + v, text: null } : { v, text: x.formattedValue });
        if (x.formattedValue && (!m.sample || Math.abs(v) > Math.abs(m.sample.y))) m.sample = { text: x.formattedValue, y: v };
      });
    });
    metrics.forEach((m) => { m.unit = detectUnit(m.sample && m.sample.text); });
    // order the periods by date when every label reads as one (Jan-2026, W45-2026, 13 Dec 2026, a real date…)
    const parsed = cols.map((c) => parsePeriod(c.raw));
    let kind = null;
    if (parsed.every((p) => p)) {
      const kinds = new Set(parsed.map((p) => p.kind)); if (kinds.size === 1) kind = [...kinds][0];
      if (kind === 'day') { // real dates: month or week level?
        const ts = parsed.map((p) => p.start).sort((a, b) => a - b);
        if (ts.length > 1 && ts.every((t) => new Date(t).getUTCDate() === 1)) kind = 'month';
        else if (ts.length > 1 && ts.every((t, i) => !i || Math.round((t - ts[i - 1]) / DAY) % 7 === 0) && new Set(ts.map((t) => new Date(t).getUTCDay())).size === 1) kind = 'week';
        parsed.forEach((p) => { p.kind = kind; p.end = kind === 'month' ? monthEnd(p.start) : kind === 'week' ? p.start + 6 * DAY : p.start; });
      }
    }
    cols.forEach((c, i) => { c.p = kind ? parsed[i] : null; c.idx = i; });
    const order = cols.map((c, i) => i);
    if (kind) order.sort((a, b) => cols[a].p.start - cols[b].p.start);
    return { metrics, cols, order, kind, cells, tuples, bkeys, shownDims, hiddenDims: dims.length - shownDims.length };
  }
  const monthEnd = (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - DAY; };
  // a period label (or date) → { kind, start, end }
  function parsePeriod (dv) {
    const nv = dv && dv.nativeValue;
    if (nv instanceof Date && !isNaN(nv)) { const t = Date.UTC(nv.getUTCFullYear(), nv.getUTCMonth(), nv.getUTCDate()); return { kind: 'day', start: t, end: t }; }
    const raw = String(dv && dv.value !== undefined && /^\d{4}-\d{2}-\d{2}/.test(String(dv.value)) ? dv.value : (dv.formattedValue ?? dv.value ?? '')).trim();
    let m;
    if ((m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/))) { const t = Date.UTC(+m[1], +m[2] - 1, +m[3]); return { kind: 'day', start: t, end: t }; }
    const mon = (s) => { const i = MON.findIndex((x) => s.toLowerCase().startsWith(x.toLowerCase())); return i; };
    const yr = (s) => { const y = +s; return s.length === 2 ? 2000 + y : y; };
    // Jan-2026, Jan 2026, January 2026, Jan-26, Jan'26
    if ((m = raw.match(/^([A-Za-z]{3,9})[\s\-'’,.]*(\d{4}|\d{2})$/)) && mon(m[1]) >= 0) { const t = Date.UTC(yr(m[2]), mon(m[1]), 1); return { kind: 'month', start: t, end: monthEnd(t) }; }
    // 2026-01, 2026/01
    if ((m = raw.match(/^(\d{4})[-/](\d{1,2})$/))) { const t = Date.UTC(+m[1], +m[2] - 1, 1); return { kind: 'month', start: t, end: monthEnd(t) }; }
    // W45-2026, W45 2026, Week 45 2026, 2026-W45
    if ((m = raw.match(/^(?:W|Wk|Week)\s*(\d{1,2})[\s\-,/]*(\d{4}|\d{2})$/i)) || (m = raw.match(/^(\d{4})[\s-]*W(\d{1,2})$/i))) {
      let w; let y; if (/^\d{4}/.test(raw)) { y = +m[1]; w = +m[2]; } else { w = +m[1]; y = yr(m[2]); }
      const t = isoWeekStart(y, w); return { kind: 'week', start: t, end: t + 6 * DAY };
    }
    // 13 Dec 2026, 13-Dec-2026, Dec 13, 2026
    if ((m = raw.match(/^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]*(\d{4}|\d{2})$/)) && mon(m[2]) >= 0) { const t = Date.UTC(yr(m[3]), mon(m[2]), +m[1]); return { kind: 'day', start: t, end: t }; }
    if ((m = raw.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s*(\d{4})$/)) && mon(m[1]) >= 0) { const t = Date.UTC(+m[3], mon(m[1]), +m[2]); return { kind: 'day', start: t, end: t }; }
    // 13/12/2026 (day first)
    if ((m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) { const t = Date.UTC(+m[3], +m[2] - 1, +m[1]); return { kind: 'day', start: t, end: t }; }
    // Q1 2026, 2026 Q1
    if ((m = raw.match(/^Q([1-4])[\s-]*(\d{4})$/i)) || (m = raw.match(/^(\d{4})[\s-]*Q([1-4])$/i))) { const q = /^Q/i.test(raw) ? +m[1] : +m[2]; const y = /^Q/i.test(raw) ? +m[2] : +m[1]; const t = Date.UTC(y, (q - 1) * 3, 1); return { kind: 'quarter', start: t, end: Date.UTC(y, q * 3, 1) - DAY }; }
    if ((m = raw.match(/^(\d{4})$/))) { const t = Date.UTC(+m[1], 0, 1); return { kind: 'year', start: t, end: Date.UTC(+m[1] + 1, 0, 1) - DAY }; }
    return null;
  }
  function isoWeekStart (y, w) { const jan4 = Date.UTC(y, 0, 4); const dow = (new Date(jan4).getUTCDay() + 6) % 7; return jan4 - dow * DAY + (w - 1) * 7 * DAY; }
  function todayUTC () { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }

  // ---------------------------------------------------------------- per-metric settings
  const mc = (m) => (cfg.metrics && cfg.metrics[m.id]) || {};
  function findReplace (s) {
    const f = String(cfg.nameFind || '').trim(); if (!f) return s;
    const rx = new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    return s.replace(rx, cfg.nameReplace || '');
  }
  const mName = (m) => nameText(mc(m).name || findReplace(m.raw));
  const mColor = (m) => mc(m).color || (mc(m).lower ? cfg.lowerColor : PALETTE[m.i % PALETTE.length]);
  const isPct = (m) => (mc(m).fmt === 'pct' ? true : mc(m).fmt === 'number' ? false : !!m.unit.pct);
  const OTHERS = '__kt_others__'; let OTH = new Map(); // the "Others" row: metric|col → { v }
  const cell = (m, bk, c) => (bk === OTHERS ? OTH.get(m.id + '|' + c) || null : model.cells.get(m.id + '|' + bk + '|' + c) || null);
  const bkLabel = (bk, nRest) => (bk === OTHERS ? `Others (${nRest})` : bk);
  // ---------------------------------------------------------------- Top N breakdown rows
  const vTop = () => { const n = view.topN !== undefined ? view.topN : cfg.topN; return Math.max(0, Math.floor(+n || 0)); };
  const vTopBy = () => view.topBy || cfg.topBy || 'latest';
  // the rows of one metric: all of them, or its top N by the latest period / the total of the periods shown (+ an Others row)
  function topRows (m, keys, order) {
    const n = vTop();
    if (!n || keys.length <= n) return { keys, rest: 0, total: keys.length };
    const by = vTopBy(); const last = order[order.length - 1];
    const score = (bk) => {
      if (by === 'latest') { const x = cell(m, bk, last); return x ? x.v : -Infinity; }
      let sum = 0; let k = 0; order.forEach((c) => { const x = cell(m, bk, c); if (x) { sum += x.v; k++; } });
      return k ? (isPct(m) ? sum / k : sum) : -Infinity;
    };
    const sc = new Map(keys.map((k) => [k, score(k)]));
    const ranked = keys.slice().sort((a, b) => sc.get(b) - sc.get(a)); // stable: equal scores keep the order chosen in Format
    const top = ranked.slice(0, n); const rest = ranked.slice(n);
    if (cfg.topRest === 'others' && !isPct(m) && rest.length) {
      model.order.forEach((c) => { let sum = 0; let any = false; rest.forEach((bk) => { const x = model.cells.get(m.id + '|' + bk + '|' + c); if (x) { sum += x.v; any = true; } }); if (any) OTH.set(m.id + '|' + c, { v: sum, text: null }); });
      return { keys: top.concat([OTHERS]), rest: rest.length, total: keys.length };
    }
    return { keys: top, rest: rest.length, total: keys.length };
  }
  const topByText = (order) => { const c = order[order.length - 1]; return vTopBy() === 'latest' ? `${model.cols[c].label}${CUR && CUR.partial && c === CUR.lastIdx ? ' ' + CUR.partialTag : ''}` : `the total of ${order.length} period${order.length === 1 ? '' : 's'}`; };
  // the change: relative % for numbers, percentage points for a %
  const change = (m, a, b) => { if (a === null || b === null || a === undefined || b === undefined) return null; if (isPct(m)) return a - b; return b ? a / b - 1 : null; };
  const chgText = (m, g, signed) => { const n = Math.abs(g * 100); const s = signed ? (g > 0.00049 ? '+' : g < -0.00049 ? '−' : '') : ''; return isPct(m) ? `${s}${n.toFixed(1)} pp` : `${s}${n.toFixed(n < 10 ? 1 : 0)}%`; };
  const isGood = (m, g) => (mc(m).lower ? g < 0 : g > 0);
  function valText (m, x) {
    if (!x) return '–';
    const f = mc(m).fmt || cfg.numFmt;
    if (f === 'tableau' && x.text) return x.text;
    if (isPct(m)) return (x.v * 100).toFixed(1) + '%';
    if (f === 'dec1' || f === 'dec2') return nf(f === 'dec1' ? 1 : 2).format(x.v);
    if (f === 'full' || f === 'tableau') return x.text || nf(Math.abs(x.v) < 10 && x.v % 1 ? 2 : 0).format(x.v);
    return compactNum(x.v, m.unit);
  }
  // the full amount behind a shortened number (1.17B, SAR 873M, 1.2 Mn, 226K), for the tooltip; null when the cell already shows it in full
  const SCALE = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, mio: 1e6, mil: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, tn: 1e12, trillion: 1e12 };
  function fullText (m, x) {
    if (isPct(m)) return null;
    const p = valText(m, x).match(/^[\s\-−(]*([^\d.\-−(]*)[\-−(]?([\d.,]+)\s*([a-z]+)\.?(.*)$/i); const f = p && SCALE[p[3].toLowerCase()];
    if (!f) return null;
    let v = x.v; const seen = parseFloat(p[2].replace(/,/g, ''));
    if (seen && Math.abs(v) < seen * 2) { if (Math.abs(Math.abs(v) - seen) < 1e-9) return null; v *= f; } // the calculation itself is already in millions; already rounded = the full amount isn't known
    return (v < 0 ? '−' : '') + p[1] + new Intl.NumberFormat('en-US', { maximumFractionDigits: Math.abs(v) < 1000 ? 2 : 0 }).format(Math.abs(v)) + p[4].replace(/\)\s*$/, '');
  }

  // ================================================================ render
  let drawn = { w: 0, h: 0 }; let CUR = null; let lastColsKey = '';
  function render () { renderCore(); try { SF.draw(); } catch (er) { console.warn(er); } }
  function renderCore () {
    hideTooltip(); applyStyle();
    $('note').textContent = ''; $('empty').hidden = true;
    const scroll = { l: $('table').scrollLeft, t: $('table').scrollTop };
    $('table').innerHTML = '';
    if (!model) { drawParams(); return; }
    try { renderInner(scroll); } catch (e) { console.error(e); $('table').innerHTML = ''; showEmpty('<b>Could not draw the table.</b><br>' + esc(e.message || String(e))); }
    drawn = { w: document.body.clientWidth, h: document.body.clientHeight };
  }
  const vShow = () => view.show || cfg.show;
  const vColor = () => view.color || cfg.color;
  const vN = () => { const r = view.range !== undefined ? view.range : cfg.lastN; return r === 'custom' ? (model && model.kind ? 'custom' : 0) : +r || 0; };
  const vFromTo = () => (view.range === 'custom' ? [view.from, view.to] : [cfg.rangeFrom, cfg.rangeTo]);
  const isoOf = (t) => new Date(t).toISOString().slice(0, 10);
  const parseIsoD = (s2) => { const mm = String(s2 || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return mm ? Date.UTC(+mm[1], +mm[2] - 1, +mm[3]) : null; };
  const dmy = (t) => { const d = new Date(t); return `${String(d.getUTCDate()).padStart(2, '0')}-${MON[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`; };
  function customBounds () { if (vN() !== 'custom') return null; const [a, b] = vFromTo().map(parseIsoD); if (a === null || b === null) return null; return { from: Math.min(a, b), to: Math.max(a, b) }; }
  function renderInner (scroll) {
    if (model.error || model.empty) {
      heading(null); controls(null); drawParams();
      return showEmpty(model.error ? '<b>Something went wrong.</b><br>' + esc(model.error) : model.noData ? '<b>No data</b> for the current filters.' : `Drag ${model.need.join(' and ')} onto the Marks card.`);
    }
    // the columns shown: the last N periods
    let order = model.order.slice(); const n = vN(); const cbd = customBounds();
    if (cbd) { const kept = order.filter((c) => { const p = model.cols[c].p; return p && p.end >= cbd.from && p.start <= cbd.to; }); if (kept.length) order = kept; } else if (n > 0 && order.length > n) order = order.slice(-n);
    const lastIdx = model.order[model.order.length - 1];
    const lastP = model.cols[lastIdx].p;
    const partial = cfg.partial === 'yes' || (cfg.partial === 'auto' && lastP && todayUTC() >= lastP.start && todayUTC() <= lastP.end);
    const TAG = { month: 'MTD', week: 'WTD', quarter: 'QTD', year: 'YTD', day: 'Today' };
    const partialTag = partial ? (lastP ? TAG[lastP.kind] : 'so far') : '';
    const hid = hiddenIds(); const metrics = orderedMetrics().filter((m) => !hid.has(m.id) && !ruleOff(m));
    if (!metrics.length && hid.size && orderedMetrics().some((m) => !ruleOff(m))) { // every metric unticked: keep the buttons, say so in the table
      CUR = { order, partial: false, lastIdx: model.order[model.order.length - 1], partialTag: '', metrics: [] };
      heading(order); controls(order); drawParams();
      $('table').innerHTML = '<div class="kt-inline-msg"><div><b>No metrics selected.</b><br>Tick the ones to show in <b>Metrics</b> above, or Show all.</div></div>';
      return;
    }
    if (!metrics.length) { controls(order); drawParams(); showEmpty(`<b>No metrics to show for ${esc(durValue() || '')}.</b><br>Format → Metrics → Groups for each ${esc(durParam() ? durParam().name : 'parameter')} value.`); return; }
    CUR = { order, partial, lastIdx, partialTag, metrics };
    heading(order); controls(order); drawParams();
    // previous column of each column (in the full order) and the same period last year
    const pos = new Map(model.order.map((c, i) => [c, i]));
    const prevOf = (c) => { const i = pos.get(c); return i > 0 ? model.order[i - 1] : null; };
    const byStart = new Map(); if (model.kind) model.cols.forEach((c) => byStart.set(c.p.start, c.idx));
    const lyOf = (c) => {
      if (!model.kind) return null; const p = model.cols[c].p; const d = new Date(p.start);
      const t = model.kind === 'week' || model.kind === 'day' ? p.start - 364 * DAY : Date.UTC(d.getUTCFullYear() - 1, d.getUTCMonth(), d.getUTCDate());
      return byStart.has(t) ? byStart.get(t) : null;
    };
    CUR.prevOf = prevOf; CUR.lyOf = lyOf;
    const show = vShow(); const color = vColor();
    const isPartial = (c) => partial && c === lastIdx;
    const broken = model.shownDims.length > 0; const bkeys = broken ? sortBkeys(model.bkeys, metrics, order, isPartial) : model.bkeys;
    OTH = new Map(); const tops = new Map(); // per metric: its rows (Top N)
    metrics.forEach((m) => tops.set(m.id, broken ? topRows(m, bkeys, order) : { keys: bkeys, rest: 0, total: bkeys.length }));
    CUR.tops = tops;
    // the scale of each row (or each metric): complete periods shown
    const range = (m, keys) => { let lo = Infinity; let hi = -Infinity; keys.forEach((bk) => order.forEach((c) => { if (isPartial(c)) return; const x = cell(m, bk, c); if (x) { lo = Math.min(lo, x.v); hi = Math.max(hi, x.v); } })); return [lo, hi]; };
    const cls = ['kt', cfg.align === 'left' ? 'left' : cfg.align === 'center' ? 'center' : '', cfg.wrapNames ? 'wrapnames' : '', cfg.colWidth === 'fill' ? '' : cfg.colWidth === 'custom' || +cfg.colWidth > 0 ? 'fixed fit' : 'fit'].join(' ');
    let h = `<table class="${cls}"><thead><tr><th class="m">${esc(broken ? 'Metric · ' + model.shownDims.map((d) => d.name).join(' · ') : 'Metric')}</th>`;
    const same = sameOn() && model.kind; CUR.same = same;
    const curTag = same && model.kind === 'month' ? sameTag(model.kind) : partialTag; CUR.curTag = curTag;
    order.forEach((c) => { const cur = isPartial(c); h += `<th class="${cur ? 'cur' : ''}${same && !cur ? ' same' : ''}">${esc(model.cols[c].label)}${cur ? `<small>${esc(curTag)}</small>` : same ? `<small>${esc(sameTag(model.kind))}</small>` : ''}</th>`; });
    if (cfg.showTrend) h += '<th class="spark">Trend</th>';
    h += '</tr></thead><tbody>';
    let group = null; const ncol = order.length + 1 + (cfg.showTrend ? 1 : 0);
    metrics.forEach((m) => {
      const g = mc(m).group || '';
      if (g && g !== group) h += `<tr class="grp"><td colspan="${ncol}"><span>${esc(nameText(g))}</span></td></tr>`; // the label sticks left while the table scrolls
      group = g;
      const col = mColor(m);
      const T = tops.get(m.id); const mkeys = T.keys;
      const metricRange = cfg.scale === 'metric' ? range(m, mkeys.filter((k) => k !== OTHERS)) : null;
      const topNote = T.rest ? `<span class="kt-topnote">Top ${mkeys.length - (mkeys.includes(OTHERS) ? 1 : 0)} of ${T.total} · by ${esc(topByText(order))}</span>` : '';
      if (broken) h += `<tr class="mh"><td class="m"><b><span class="dot" style="background:${esc(col)}"></span>${esc(mName(m))}${mc(m).lower ? '<i class="kt-low" title="Lower is better: a drop is good (green), a rise is bad (red)">↓ better</i>' : ''}</b>${topNote}</td><td colspan="${ncol - 1}"></td></tr>`;
      mkeys.forEach((bk, ri) => {
        const [lo, hi] = metricRange || range(m, [bk]);
        h += `<tr${bk === OTHERS ? ' class="kt-others"' : ''}>${broken ? `<td class="m sub">${T.rest && bk !== OTHERS ? `<i class="kt-rank">${ri + 1}</i>` : ''}${esc(bkLabel(bk, T.rest) || '–')}</td>` : `<td class="m"><b><span class="dot" style="background:${esc(col)}"></span>${esc(mName(m))}${mc(m).lower ? '<i class="kt-low" title="Lower is better: a drop is good (green), a rise is bad (red)">↓ better</i>' : ''}</b></td>`}`;
        order.forEach((c) => {
          const x = cell(m, bk, c); const part = isPartial(c);
          if (!x) { h += '<td><div class="kt-c empty">–</div></td>'; return; }
          const pc = prevOf(c); const px = pc !== null ? cell(m, bk, pc) : null; const g = px ? change(m, x.v, px.v) : null;
          let bg = 'rgba(16,17,20,.035)';
          if (color === 'heat' && hi > lo) { const t = Math.max(0, Math.min(1, (x.v - lo) / (hi - lo))); bg = tint(col, 0.07 + t * 0.38); } else if (color === 'heat') bg = tint(col, 0.2);
          if (color === 'change') { if (g !== null && !part) { const s = Math.min(1, Math.abs(isPct(m) ? g * 10 : g) * 2.5); bg = tint(isGood(m, g) ? cfg.upColor : cfg.downColor, 0.06 + s * 0.3); } else bg = 'rgba(16,17,20,.035)'; }
          const dir = g === null ? '' : Math.abs(g) < 0.0005 ? 'flat' : isGood(m, g) ? 'up' : 'down';
          const sm = part ? '<small class="flat">so far</small>' : g === null ? '' : `<small class="${dir}">${g >= 0 ? '▲' : '▼'} ${esc(chgText(m, g))}</small>`;
          const main = show === 'change' ? (g === null || part ? '<span class="chg flat">–</span>' : `<span class="chg ${dir}">${esc(chgText(m, g, true))}</span>`) : esc(valText(m, x));
          h += `<td><div class="kt-c${part ? ' partial' : ''}${bk === OTHERS ? ' oth' : ''}" style="background:${bg}" data-m="${m.i}" data-b="${esc(bk)}" data-c="${c}">${main}${show === 'both' ? sm : ''}</div></td>`;
        });
        if (cfg.showTrend) h += `<td class="spark">${spark(m, bk, order.filter((c) => !isPartial(c)), col)}</td>`;
        h += '</tr>';
      });
    });
    h += '</tbody></table>';
    const box = $('table'); box.innerHTML = h; box.classList.toggle('noframe', !cfg.frame);
    // open on the latest period; keep the reader's scroll while it stays the same table
    const colsKey = order.join(',') + '|' + metrics.length;
    if (colsKey !== lastColsKey) { box.scrollLeft = box.scrollWidth; box.scrollTop = 0; lastColsKey = colsKey; } else { box.scrollLeft = scroll.l; box.scrollTop = scroll.t; }
    const notes = [];
    if (model.hiddenDims) notes.push(`${model.hiddenDims} breakdown field${model.hiddenDims === 1 ? ' is' : 's are'} only "All": hidden.`);
    if (!model.kind) notes.push('Periods are in the order of the data (the labels could not be read as dates).');
    $('note').textContent = notes.join(' ');
    paintSelection();
  }
  // ---------------------------------------------------------------- the order of the breakdown rows
  const LAST = /^(other|others|unknown|null|n\/a|na|none|blank|\(blank\)|-|–|—|not available|undefined)$/i;
  const nums = (s) => (String(s).replace(/,/g, '').match(/\d+(\.\d+)?/g) || []).map(Number);
  function smartCmp (a, b) {
    const pa = a.split(' · '); const pb = b.split(' · ');
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const x = pa[i] || ''; const y = pb[i] || '';
      if (x === y) continue;
      const lx = LAST.test(x.trim()); const ly = LAST.test(y.trim()); if (lx !== ly) return lx ? 1 : -1;
      const nx = nums(x); const ny = nums(y);
      if (nx.length && ny.length) {
        // "< 5K" before "5K–10K": a leading "<" or "under" goes first, a trailing "+" / "above" last
        const lo = (s) => (/^\s*(<|≤|under|below|less)/i.test(s) ? -1 : /(\+|above|over|more)\s*$/i.test(s) || /^\s*(>|≥|above|over)/i.test(s) ? 1 : 0);
        for (let k = 0; k < Math.max(nx.length, ny.length); k++) { const d = (nx[k] ?? -Infinity) - (ny[k] ?? -Infinity); if (d) return d; }
        const d = lo(x) - lo(y); if (d) return d;
      } else if (nx.length !== ny.length) return nx.length ? -1 : 1; // labels with numbers first
      const c = natural(x, y); if (c) return c;
    }
    return 0;
  }
  function sortBkeys (keys, metrics, order, isPartial) {
    const how = cfg.bOrder || 'smart'; let out = keys.slice();
    const last = (k) => k.split(' · ').some((p) => LAST.test(p.trim()));
    if (how === 'az') out.sort((a, b) => (last(a) - last(b)) || natural(a, b));
    else if (how === 'largest') {
      const m = metrics[0]; const cols = order.filter((c) => !isPartial(c)); const c = cols[cols.length - 1] ?? order[order.length - 1];
      const v = (k) => { const x = m ? cell(m, k, c) : null; return x ? x.v : -Infinity; };
      out.sort((a, b) => (last(a) - last(b)) || (v(b) - v(a)));
    } else if (how === 'smart') out.sort((a, b) => smartCmp(a, b));
    else out.sort((a, b) => last(a) - last(b)); // as in Tableau (stable: the data order), Other / Unknown last
    if (cfg.bReverse) { const tail = out.filter(last); out = out.filter((k) => !last(k)).reverse().concat(tail); }
    return out;
  }
  function spark (m, bk, cols, col) {
    const vals = cols.map((c) => { const x = cell(m, bk, c); return x ? x.v : null; });
    const ok = vals.filter((v) => v !== null); if (ok.length < 2) return '';
    const lo = Math.min(...ok); const hi = Math.max(...ok); const w = 90; const hh = 26;
    const x = (i) => 2 + (i * (w - 4)) / (vals.length - 1); const y = (v) => hh - 3 - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * (hh - 6);
    let d = ''; let pen = false; let last = null;
    vals.forEach((v, i) => { if (v === null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1) + ' '; pen = true; last = [x(i), y(v)]; });
    return `<svg width="${w}" height="${hh}"><path d="${d}" fill="none" stroke="${esc(col)}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>${last ? `<circle cx="${last[0]}" cy="${last[1]}" r="2.6" fill="${esc(col)}"/>` : ''}</svg>`;
  }
  const ICON = '<svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M2 6.5h12M6 6.5v7" stroke="currentColor" stroke-width="1.6"/></svg>';
  function heading (order) {
    if (!cfg.showTitle) { $('heading').innerHTML = ''; return; }
    const sub = order && order.length && cfg.showSub ? `${model.cols[order[0]].label} – ${model.cols[order[order.length - 1]].label} · ${order.length} period${order.length === 1 ? '' : 's'}${sameOn() && model.kind ? ` · same days (${sameTag(model.kind)}) in each` : ''}` : '';
    const title = cfg.title || (cfg.eyebrow ? '' : 'KPI Table');
    $('heading').innerHTML = `${cfg.titleIcon ? `<i class="kt-ico" style="--ic:#3156d3">${ICON}</i>` : ''}<div>${cfg.eyebrow ? `<div class="kt-eyebrow">${esc(cfg.eyebrow)}</div>` : ''}${title ? `<div class="kt-title">${esc(title)}</div>` : ''}${sub ? `<div class="kt-sub">${esc(sub)}</div>` : ''}</div>`;
  }
  function controls (order) {
    let html = cfg.paramPos === 'top' ? '<span id="paramSlot" class="kt-params inline"></span>' : '';
    if (order) {
      const seg = (ctl, cur, items) => `<span class="kt-seg" data-ctl="${ctl}">${items.map(([v, t]) => `<button type="button" data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${t}</button>`).join('')}</span>`;
      if (cfg.btnShow) html += seg('show', vShow(), [['value', 'Value'], ['both', 'Value + change'], ['change', 'Change']]);
      if (cfg.btnColor) html += seg('color', vColor(), [['heat', 'Heat'], ['change', 'Up / down'], ['off', 'Off']]);
      const N = +cfg.lastN || 12;
      // Last 6 / Last 12 (and the Format setting, if different) / All: only the ones shorter than the data
      const ns = [...new Set([6, 12, N])].filter((k) => k > 0 && k < model.order.length).sort((a, b) => a - b);
      const cbd = customBounds(); const items = ns.map((k) => [k, `Last ${k}`]).concat([[0, 'All']]);
      if (model.kind) items.push(['custom', `${CAL}${cbd ? `<span class="kt-cal-txt">${dmy(cbd.from)} – ${dmy(cbd.to)}</span>` : ''}`]);
      if (cfg.btnRange && items.length > 1) html += seg('range', vN() === 'custom' ? 'custom' : vN() > 0 && vN() < model.order.length ? vN() : 0, items);
      const sp = cfg.btnSame ? sameParam() : null;
      if (sp && model.kind && model.kind !== 'day') { const K = { month: 'months', week: 'weeks', quarter: 'quarters', year: 'years' }[model.kind] || 'periods'; const on = sameOn(); html += `<span class="kt-seg" data-ctl="same" title="Every ${model.kind} cut to the same days as the current one (Tableau parameter ${esc(sp.name)})"><button type="button" data-v="full" class="${on ? '' : 'on'}">Full ${K}</button><button type="button" data-v="same" class="${on ? 'on' : ''}">Same days<small class="kt-same-d">${esc(sameTag(model.kind))}</small></button></span>`; }
      if (cfg.btnTop && model.shownDims.length && model.bkeys.length > 5) { const n = vTop(); html += `<span class="kt-seg kt-topseg"><button type="button" id="topBtn" class="${n ? 'on' : ''}" title="Show the top rows of the breakdown">${TOPI}${n ? `Top ${n}` : 'All rows'}<small>${n ? (vTopBy() === 'latest' ? 'latest' : 'total') : ''}</small></button></span>`; }
      if (cfg.btnMetrics && model.metrics.length > 1) html += metricsPicker();
      if (cfg.btnDownload) html += `<span class="kt-dl"><button type="button" class="kt-dl-btn" id="dlBtn" title="Download">${DL}</button><span class="kt-dl-menu" id="dlMenu" hidden><button type="button" data-dl="csv">Download CSV <small>opens in Excel</small></button><button type="button" data-dl="csvAll">Download CSV, all periods</button><button type="button" data-dl="copy">Copy the table <small>paste into Excel</small></button></span></span>`;
      if (cfg.btnHelp) html += `<button type="button" class="kt-help-btn" id="helpBtn" title="Watch a short guide to this table">${HELP}<span>How to use</span></button>`;
    }
    $('controls').innerHTML = html;
    if (pickerOpen && $('mtMenu')) $('mtMenu').hidden = false;
  }
  // ---------------------------------------------------------------- keep / remove metrics
  // while editing, the choice is saved with the workbook (= Format → Metrics → Hide); a viewer's choice is theirs, this session
  let pickerOpen = false;
  function hiddenIds () {
    if (!authoring() && Array.isArray(view.hidden)) return new Set(view.hidden.filter((id) => model.metrics.some((m) => m.id === id)));
    return new Set(model.metrics.filter((m) => mc(m).hide).map((m) => m.id));
  }
  // ---------------------------------------------------------------- how-to guide ("?" button)
  // Opens the How-to Guide (extensions/how-to, same site): an animated walkthrough of this table with sample data.
  const HELP = '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="5" r="1" fill="currentColor"/><path d="M8 7.4v4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  // The guide plays over the table itself (no pop-up window, so no web address shows); Close brings the table back.
  const guideUrl = () => new URL('../how-to/index.html?guide=kpi-table&inline=1', document.baseURI).href;
  function openHelp () {
    if (document.querySelector('.kt-helpov')) return;
    const ov = document.createElement('div'); ov.className = 'kt-helpov';
    ov.innerHTML = '<iframe title="How to use this table"></iframe>';
    ov.querySelector('iframe').src = guideUrl();
    document.body.appendChild(ov);
    requestAnimationFrame(() => ov.classList.add('on'));
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.data !== 'howto-close') return;
    const ov = document.querySelector('.kt-helpov'); if (!ov) return;
    ov.classList.remove('on'); setTimeout(() => ov.remove(), 220);
  });
  const MT = '<svg viewBox="0 0 16 16"><path d="M2.5 4h11M2.5 8h11M2.5 12h7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const CK = '<svg viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // ---------------------------------------------------------------- metric order: drag or ↑↓ (Metrics menu, Format → Metrics)
  // while editing it's saved with the workbook (metricOrder); a viewer's order is theirs, this session
  function orderIds () {
    const want = !authoring() && Array.isArray(view.order) ? view.order : Array.isArray(cfg.metricOrder) ? cfg.metricOrder : [];
    const have = model.metrics.map((m) => m.id); const ids = want.filter((id) => have.includes(id));
    have.forEach((id, i) => { if (ids.includes(id)) return; // a new metric: right after the one before it in Tableau
      const prev = have.slice(0, i).reverse().find((x) => ids.includes(x)); ids.splice(prev ? ids.indexOf(prev) + 1 : 0, 0, id); });
    return ids;
  }
  function orderedMetrics () { const byId = new Map(model.metrics.map((m) => [m.id, m])); return orderIds().map((id) => byId.get(id)); }
  function setOrder (ids) {
    const same = ids.every((id, i) => id === model.metrics[i].id);
    if (authoring()) {
      cfg = { ...cfg, metricOrder: same ? [] : ids };
      try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (e) { /* n/a */ }
    } else { if (same) delete view.order; else view.order = ids; saveView(); }
    const mn = $('mtMenu'); const top = mn ? mn.scrollTop : 0;
    pickerOpen = true; render();
    const m2 = $('mtMenu'); if (m2) m2.scrollTop = top;
  }
  function moveMetric (id, to) { const ids = orderIds().filter((x) => x !== id); ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id); setOrder(ids); }
  const GRIP = '<svg viewBox="0 0 10 14"><g fill="currentColor"><circle cx="3" cy="3" r="1.2"/><circle cx="7" cy="3" r="1.2"/><circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/><circle cx="3" cy="11" r="1.2"/><circle cx="7" cy="11" r="1.2"/></g></svg>';
  function metricsPicker () {
    const hid = hiddenIds(); const all = orderedMetrics(); const custom = all.some((m, i) => m !== model.metrics[i]);
    const list = all.filter((m) => !ruleOff(m)); const n = list.length; const shown = list.filter((m) => !hid.has(m.id)).length;
    let g = null; let rows = '';
    list.forEach((m, pos) => {
      const grp = mc(m).group || '';
      if (grp && grp !== g) rows += `<span class="kt-mt-g">${esc(nameText(grp))}</span>`;
      g = grp;
      const on = !hid.has(m.id);
      rows += `<span class="kt-mt-row" data-row="${m.i}"><i class="kt-mt-grip" title="Drag to move">${GRIP}</i><button type="button" class="kt-mt-item${on ? ' on' : ''}" data-mt="${m.i}"><i class="kt-mt-ck">${on ? CK : ''}</i><span class="dot" style="background:${esc(mColor(m))}"></span>${esc(mName(m))}</button><button type="button" class="kt-mt-only" data-mo="${m.i}" title="Show only this metric">only</button><span class="kt-mt-mv"><button type="button" data-mu="${m.i}" data-d="-1" ${pos ? '' : 'disabled'} title="Move up">↑</button><button type="button" data-mu="${m.i}" data-d="1" ${pos < n - 1 ? '' : 'disabled'} title="Move down">↓</button></span></span>`;
    });
    return `<span class="kt-mt"><button type="button" class="kt-mt-btn${shown < n ? ' some' : ''}" id="mtBtn" title="Choose the metrics to show">${MT}<span>Metrics</span><b>${shown}/${n}</b></button>
      <span class="kt-dl-menu kt-mt-menu" id="mtMenu" hidden><span class="kt-mt-h"><span>Show &amp; order metrics</span><span>${custom ? '<button type="button" data-mr="1">Reset order</button> · ' : ''}<button type="button" data-ma="1">Show all</button> · <button type="button" data-mn="1">Unselect all</button></span></span>${rows}
      <span class="kt-mt-f">${authoring() ? 'Tick to show, drag ⋮⋮ or ↑↓ to move. Saved with the workbook (same as Format → Metrics).' : 'Tick to show, drag ⋮⋮ or ↑↓ to move. For you only, until you reload.'}</span></span></span>`;
  }
  function setHidden (set) {
    if (authoring()) {
      const ms = { ...cfg.metrics };
      model.metrics.forEach((m) => { const c = { ...(ms[m.id] || {}) }; if (set.has(m.id)) c.hide = true; else delete c.hide; if (Object.keys(c).length) ms[m.id] = c; else delete ms[m.id]; });
      cfg = { ...cfg, metrics: ms };
      try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (e) { /* n/a */ }
    } else { view.hidden = [...set]; saveView(); }
    pickerOpen = true; render();
  }
  // ---------------------------------------------------------------- your own dates (calendar): quick ranges, or From – To
  const CAL = '<svg class="kt-cal-ic" viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2 6.5h12M5.5 1.8v2.6M10.5 1.8v2.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  function closeCalendar () { const p = $('calPop'); if (p) p.remove(); }
  function openCalendar (btn) {
    if ($('calPop')) { closeCalendar(); return; }
    hideTooltip();
    const ps = model.cols.map((c) => c.p).filter(Boolean); if (!ps.length) return;
    const lo = Math.min(...ps.map((p) => p.start)); const hiD = Math.min(Math.max(...ps.map((p) => p.end)), Math.max(todayUTC(), Math.max(...ps.map((p) => p.start))));
    const H = new Date(hiD); const y = H.getUTCFullYear(); const mo = H.getUTCMonth();
    const quick = [
      ['This month', Date.UTC(y, mo, 1), hiD], ['Last month', Date.UTC(y, mo - 1, 1), Date.UTC(y, mo, 0)],
      ['Last 3 months', Date.UTC(y, mo - 2, 1), hiD], ['Last 6 months', Date.UTC(y, mo - 5, 1), hiD],
      ['This year (YTD)', Date.UTC(y, 0, 1), hiD], ['Last year', Date.UTC(y - 1, 0, 1), Date.UTC(y - 1, 11, 31)]
    ];
    const cbd = customBounds();
    const pop = document.createElement('div'); pop.id = 'calPop'; pop.className = 'kt-cal';
    pop.innerHTML = `<div class="kt-cal-list">${quick.map(([nm], i) => `<button type="button" data-q="${i}">${nm}</button>`).join('')}</div>
      <div class="kt-cal-sec"><span>From</span><input type="date" id="calFrom" value="${isoOf(cbd ? cbd.from : lo)}" min="${isoOf(lo)}" max="${isoOf(hiD)}"><span>To</span><input type="date" id="calTo" value="${isoOf(cbd ? cbd.to : hiD)}" min="${isoOf(lo)}" max="${isoOf(hiD)}"></div>
      <div class="kt-cal-foot"><button type="button" id="calClear">Show all</button><button type="button" id="calGo" class="go">Show</button></div>
      <div class="kt-cal-note">Data from ${dmy(lo)} to ${dmy(hiD)}${authoring() ? ' · saved with the workbook' : ''}</div>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect(); const w = pop.offsetWidth;
    pop.style.top = (r.bottom + 6) + 'px'; pop.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.right - w)) + 'px';
    const apply = (a, b) => { view.range = 'custom'; view.from = isoOf(Math.min(a, b)); view.to = isoOf(Math.max(a, b)); saveView(); saveStartView(); closeCalendar(); render(); };
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const q = e.target.closest('[data-q]'); if (q) { const [, a, b] = quick[+q.dataset.q]; apply(a, b); return; }
      if (e.target.id === 'calGo') { const a = parseIsoD($('calFrom').value); const b = parseIsoD($('calTo').value); if (a !== null && b !== null) apply(a, b); return; }
      if (e.target.id === 'calClear') { view.range = 0; delete view.from; delete view.to; saveView(); saveStartView(); closeCalendar(); render(); }
    });
  }
  document.addEventListener('click', (e) => { if ($('calPop') && !e.target.closest('.kt-cal, [data-ctl=range]')) closeCalendar(); });
  const TOPI = '<svg viewBox="0 0 16 16"><path d="M3 4h10M3 8h7M3 12h4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  function closeTop () { const p = $('topPop'); if (p) p.remove(); }
  function openTop (btn) {
    if ($('topPop')) { closeTop(); return; }
    hideTooltip(); closeCalendar();
    const n = vTop(); const by = vTopBy(); const order = CUR ? CUR.order : model.order;
    const lastLabel = topByText(order.slice(-1)).replace(/^the total of .*/, '');
    const pop = document.createElement('div'); pop.id = 'topPop'; pop.className = 'kt-cal kt-toppop';
    pop.innerHTML = `<div class="kt-top-h">Show</div><div class="kt-top-n">${[5, 10, 15, 20, 25].map((k) => `<button type="button" data-tn="${k}" class="${n === k ? 'on' : ''}">Top ${k}</button>`).join('')}<button type="button" data-tn="0" class="${n ? '' : 'on'}">All</button></div>
      <div class="kt-cal-sec"><span>Top</span><input type="number" id="topNum" min="1" max="500" step="1" value="${n || ''}" placeholder="e.g. 8"><button type="button" id="topGo" class="go">Show</button></div>
      <div class="kt-top-h">Rank by</div><div class="kt-top-by"><button type="button" data-tb="latest" class="${by === 'latest' ? 'on' : ''}">Latest period<small>${esc(lastLabel || '')}</small></button><button type="button" data-tb="range" class="${by === 'range' ? 'on' : ''}">All periods shown<small>their total</small></button></div>
      <div class="kt-cal-note">Each metric is ranked on its own, biggest first.${cfg.topRest === 'others' ? ' The rest add up in an Others row.' : ''}${authoring() ? ' Saved with the workbook.' : ''}</div>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect(); const w = pop.offsetWidth;
    pop.style.top = (r.bottom + 6) + 'px'; pop.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left)) + 'px';
    const set = (k, v) => { view[k] = v; saveView(); saveStartView(); render(); const b2 = $('topBtn'); closeTop(); if (b2) openTop(b2); };
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const tn = e.target.closest('[data-tn]'); if (tn) { set('topN', +tn.dataset.tn); return; }
      const tb = e.target.closest('[data-tb]'); if (tb) { set('topBy', tb.dataset.tb); return; }
      if (e.target.id === 'topGo') { const v = Math.floor(+$('topNum').value); if (v > 0) set('topN', v); }
    });
    pop.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'topNum') { const v = Math.floor(+e.target.value); if (v > 0) set('topN', v); } });
  }
  document.addEventListener('click', (e) => { if ($('topPop') && !e.target.closest('.kt-toppop, #topBtn')) closeTop(); });
  function onControl (e) {
    if (e.target.closest('#topBtn')) { openTop(e.target.closest('#topBtn')); return; }
    if (e.target.closest('#mtBtn')) { const mn = $('mtMenu'); mn.hidden = !mn.hidden; pickerOpen = !mn.hidden; hideTooltip(); return; }
    const mu = e.target.closest('[data-mu]'); if (mu) {
      // swap with the next metric on show (metrics hidden by a group rule are skipped)
      const id = model.metrics[+mu.dataset.mu].id; const vis = orderedMetrics().filter((m) => !ruleOff(m)).map((m) => m.id);
      const nb = vis[vis.indexOf(id) + +mu.dataset.d]; if (!nb) return;
      const ids = orderIds().filter((x) => x !== id); ids.splice(ids.indexOf(nb) + (+mu.dataset.d > 0 ? 1 : 0), 0, id); setOrder(ids); return;
    }
    if (e.target.closest('[data-mr]')) { setOrder(model.metrics.map((m) => m.id)); return; }
    const mt = e.target.closest('[data-mt]'); if (mt) { const id = model.metrics[+mt.dataset.mt].id; const s = hiddenIds(); if (s.has(id)) s.delete(id); else s.add(id); setHidden(s); return; }
    const mo = e.target.closest('[data-mo]'); if (mo) { const id = model.metrics[+mo.dataset.mo].id; setHidden(new Set(model.metrics.filter((m) => m.id !== id).map((m) => m.id))); return; }
    if (e.target.closest('[data-ma]')) { setHidden(new Set()); return; }
    if (e.target.closest('[data-mn]')) { setHidden(new Set(model.metrics.map((m) => m.id))); return; }
    if (e.target.closest('#helpBtn')) { hideTooltip(); openHelp(); return; }
    if (e.target.closest('#dlBtn')) { const mn = $('dlMenu'); mn.hidden = !mn.hidden; hideTooltip(); return; }
    const d = e.target.closest('[data-dl]'); if (d) { $('dlMenu').hidden = true; download(d.dataset.dl); return; }
    const b = e.target.closest('[data-v]'); const g = e.target.closest('[data-ctl]'); if (!b || !g) return;
    if (g.dataset.ctl === 'range' && b.dataset.v === 'custom') { openCalendar(b); return; }
    if (g.dataset.ctl === 'same') { [...g.children].forEach((x) => x.classList.toggle('on', x === b)); setSame(b.dataset.v === 'same'); return; }
    view[g.dataset.ctl] = g.dataset.ctl === 'range' ? +b.dataset.v : b.dataset.v; saveView(); saveStartView();
    render();
  }
  // ---------------------------------------------------------------- download: the table as CSV, or copied for Excel
  const DL = '<svg viewBox="0 0 16 16"><path d="M8 2.5v7.5M4.8 7.2 8 10.4l3.2-3.2M3 12.5h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function tableRows (all) {
    const order = all ? model.order : CUR.order; const broken = model.shownDims.length > 0;
    const head = ['Metric'].concat(broken ? model.shownDims.map((d) => d.name || 'Breakdown') : [], order.map((c) => model.cols[c].label + (CUR.partial && c === CUR.lastIdx ? ` (${CUR.curTag || CUR.partialTag})` : CUR.same ? ` (${sameTag(model.kind)})` : '')));
    const out = [head];
    CUR.metrics.forEach((m) => { const T = CUR.tops && CUR.tops.get(m.id); (T ? T.keys : model.bkeys).forEach((bk) => {
      const parts = broken ? (bk === OTHERS ? [bkLabel(bk, T.rest)].concat(model.shownDims.slice(1).map(() => '')) : bk.split(' · ')) : [];
      out.push([mName(m)].concat(parts, order.map((c) => { const x = cell(m, bk, c); return x ? +x.v.toFixed(6) : ''; })));
    }); });
    return out;
  }
  async function download (kind) {
    if (!CUR) return;
    const rows = tableRows(kind === 'csvAll');
    if (kind === 'copy') {
      const tsv = rows.map((r) => r.join('\t')).join('\n');
      let ok = false;
      try { await navigator.clipboard.writeText(tsv); ok = true; } catch (e) { /* not allowed here */ }
      if (!ok) { const ta = document.createElement('textarea'); ta.value = tsv; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch (e) { ok = false; } ta.remove(); }
      flash(ok ? 'Copied: paste into Excel' : 'Could not copy here');
      return;
    }
    const q = (v) => (typeof v === 'number' ? String(v) : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
    const csv = '\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n'); // BOM: Excel reads Arabic / special characters right
    const name = (cfg.title || 'KPI Table').replace(/[^\w\- ]+/g, '').trim() + '.csv';
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      flash('Downloaded ' + name);
    } catch (e) { flash('Download is blocked here: use Copy the table'); }
  }
  function flash (text) {
    let f = $('flash'); if (!f) { f = document.createElement('div'); f.id = 'flash'; f.className = 'kt-flash'; document.body.appendChild(f); }
    f.textContent = text; f.classList.add('on'); clearTimeout(f.t); f.t = setTimeout(() => f.classList.remove('on'), 2200);
  }
  document.addEventListener('click', (e) => {
    const mn = $('dlMenu'); if (mn && !mn.hidden && !e.target.closest('.kt-dl')) mn.hidden = true;
    const mm = $('mtMenu'); if (mm && !mm.hidden && !e.target.closest('.kt-mt') && !PointerSort.justDropped()) { mm.hidden = true; pickerOpen = false; }
  });

  // ---------------------------------------------------------------- tooltip
  document.addEventListener('mousemove', (e) => {
    const c = e.target.closest && e.target.closest('.kt-c:not(.empty)'); if (!c || !CUR) { hideTooltip(); return; }
    const m = model.metrics[+c.dataset.m]; const bk = c.dataset.b; const col = +c.dataset.c; const x = cell(m, bk, col); if (!x) return;
    const part = CUR.partial && col === CUR.lastIdx;
    const row = (l, r) => `<div class="kt-tt-row"><span>${l}</span>${r}</div>`;
    const vs = (oc) => { if (oc === null || oc === undefined) return ''; const ox = cell(m, bk, oc); if (!ox) return ''; const g = change(m, x.v, ox.v); if (g === null) return ''; return row(`vs ${esc(model.cols[oc].label)}`, `<span class="${isGood(m, g) ? 'up' : 'down'}">${esc(chgText(m, g, true))}</span>`); };
    const oth = bk === OTHERS; const T = CUR.tops && CUR.tops.get(m.id);
    let html = `<div class="kt-tt-head">${esc(mName(m))}</div><div class="kt-tt-sub">${esc(model.cols[col].label)}${part ? (CUR.same && model.kind === 'month' ? ` (${esc(sameTag(model.kind))})` : ` (${esc(CUR.partialTag)}, not complete)`) : ''}${bk ? ' · ' + esc(oth ? `Others: the ${T ? T.rest : ''} rows outside the top ${vTop()}, added up` : bk) : ''}</div>`;
    if (CUR.same && !part) html += `<div class="kt-tt-sub">Same days as the current ${esc(model.kind)}: ${esc(sameTag(model.kind))}</div>`;
    const full = fullText(m, x);
    html += row('Value', `<b>${esc(full || valText(m, x))}</b>`);
    if (full) html += row('Shown in the table as', esc(valText(m, x)));
    html += vs(CUR.prevOf(col)); html += vs(CUR.lyOf(col));
    if (!part) {
      const vals = model.order.filter((cc) => !(CUR.partial && cc === CUR.lastIdx)).map((cc) => cell(m, bk, cc)).filter(Boolean).map((y) => y.v);
      const rank = [...vals].sort((a, b) => (mc(m).lower ? a - b : b - a)).indexOf(x.v) + 1;
      if (vals.length > 1) html += row('Rank', `<b>#${rank} of ${vals.length}${mc(m).lower ? ' (lower is better)' : ''}</b>`);
    }
    const tt = $('tooltip'); tt.innerHTML = html; tt.hidden = false; tt.className = 'kt-tooltip ' + tipClass();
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

  // ================================================================ click a cell: filter the dashboard to that period (and breakdown)
  let selected = null; let liveModel = null; let sentKeys = new Set(); let selecting = Promise.resolve(); let selPending = null; let awaitingFull = 0;
  const allKeys = (mm) => [...mm.tuples.keys()].map((k) => { const [bk, c] = k.split('|'); return bk + '|' + mm.cols[+c].label; });
  $('table').addEventListener('click', (e) => {
    const c = e.target.closest('.kt-c:not(.empty)'); if (!c) return; e.stopPropagation();
    if (c.dataset.b === OTHERS) return; // Others is a sum made here: no marks to select
    const k = c.dataset.b + '|' + model.cols[+c.dataset.c].label;
    selected = selected && selected.size === 1 && selected.has(k) ? null : new Set([k]);
    hideTooltip(); paintSelection(); sendSelection({ pageX: e.pageX, pageY: e.pageY });
  });
  function paintSelection () {
    document.querySelectorAll('.kt-c[data-c]').forEach((nd) => { const k = nd.dataset.b + '|' + model.cols[+nd.dataset.c].label; nd.classList.toggle('picked', !!selected && selected.has(k)); });
  }
  function isSelfFilter (m2) {
    if (!selected || !model || !model.tuples || !m2 || !m2.tuples) return false;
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
    src.tuples.forEach((ids, k) => { const [bk, c] = k.split('|'); byKey.set(bk + '|' + src.cols[+c].label, ids); });
    if (liveModel && ![...selected].every((k) => byKey.has(k))) { selPending = ev || {}; awaitingFull = Date.now(); doSelect([], null); setTimeout(refresh, 3000); setTimeout(refresh, 8000); return; }
    doSelect([].concat(...[...selected].map((k) => byKey.get(k) || [])), ev);
  }

  // ================================================================ numbers + colors
  const nf = (d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  function compactNum (v, u) {
    u = u || {}; if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    const n = Math.abs(v); const s = v < 0 ? '−' : '';
    return s + (u.prefix || '') + (n >= 1e9 ? nf(n >= 1e10 ? 1 : 2).format(n / 1e9) + 'B' : n >= 1e6 ? nf(n >= 1e8 ? 0 : 1).format(n / 1e6) + 'M' : n >= 1e4 ? nf(n >= 1e5 ? 0 : 1).format(n / 1e3) + 'K' : nf(n % 1 && n < 100 ? (n < 10 ? 2 : 1) : 0).format(n));
  }
  function tint (hex, a) { const c = String(hex).replace('#', ''); if (c.length < 6) return hex; const ch = (k) => Math.round(255 + (parseInt(c.slice(k, k + 2), 16) - 255) * a); return `rgb(${ch(0)},${ch(2)},${ch(4)})`; }

  // ================================================================ chrome + settings
  const authoring = () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (e) { return false; } };
  function saveStartView () {
    if (!authoring()) return;
    const next = { ...cfg };
    if (view.show) next.show = view.show;
    if (view.color) next.color = view.color;
    if (view.order) next.metricOrder = view.order;
    if (view.topN !== undefined) next.topN = view.topN;
    if (view.topBy) next.topBy = view.topBy;
    if (view.range !== undefined) { next.lastN = view.range; if (view.range === 'custom') { next.rangeFrom = view.from; next.rangeTo = view.to; } } // Last 6 / Last 12 / All / dates picked while editing: saved with the workbook
    try { cfg = next; tableau.extensions.settings.set('config', JSON.stringify(next)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (e) { /* n/a */ }
  }
  const FONTS = { system: '-apple-system, "Segoe UI", Roboto, Arial, sans-serif', tableau: '"Benton Sans", "Tableau Book", -apple-system, "Segoe UI", Arial, sans-serif', arial: 'Arial, Helvetica, sans-serif', helvetica: '"Helvetica Neue", Helvetica, Arial, sans-serif', segoe: '"Segoe UI", Tahoma, Arial, sans-serif', georgia: 'Georgia, "Times New Roman", serif' };
  function applyStyle () {
    const r = document.documentElement.style;
    const bg = cfg.background === 'white' ? '#ffffff' : cfg.background === 'custom' ? (cfg.bgColor || '#ffffff') : 'transparent';
    r.setProperty('--surface', bg);
    // the frozen metric column, header row and trend need a color so the cells scrolling under them don't show through
    r.setProperty('--sticky-bg', bg !== 'transparent' ? bg : cfg.freezeClear ? 'transparent' : (cfg.freezeBg || '#ffffff'));
    r.setProperty('--font', FONTS[cfg.fontFamily] || FONTS.system); r.setProperty('--title-size', (+cfg.titleSize || 15) + 'px');
    r.setProperty('--cell-size', (+cfg.numSize || 12.5) + 'px'); r.setProperty('--name-size', (+cfg.nameSize || 12.5) + 'px'); r.setProperty('--head-size', (+cfg.headSize || 11) + 'px');
    const sz = { compact: [30, 66], comfortable: [40, 78], roomy: [48, 90] }[cfg.cellSize] || [40, 78];
    r.setProperty('--cell-h', sz[0] + 'px'); r.setProperty('--cell-w', sz[1] + 'px'); r.setProperty('--cell-r', (+cfg.radius >= 0 ? +cfg.radius : 9) + 'px');
    r.setProperty('--col-w', (+cfg.colWidth > 0 ? +cfg.colWidth : +cfg.colPx || 100) + 'px');
    r.setProperty('--name-max', (+cfg.nameMax || 230) + 'px');
    r.setProperty('--up', cfg.upColor); r.setProperty('--down', cfg.downColor);
    r.setProperty('--tip-bg', cfg.tipStyle === 'custom' ? cfg.tipBg : cfg.tipStyle === 'dark' ? '#101114' : '#ffffff');
  }
  function hideTooltip () { const t = $('tooltip'); if (t) t.hidden = true; }
  function showEmpty (html) { const e = $('empty'); e.innerHTML = `<div>${html}</div>`; e.hidden = false; }
  function loadSettings () {
    let saved = {};
    try { const raw = tableau.extensions.settings.get('config'); if (raw) saved = JSON.parse(raw); } catch (e) { /* none */ }
    cfg = { ...DEFAULTS, ...saved };
    delete cfg.renamePeriod; // 1.1.0 only
    ['metrics', 'paramStyle', 'paramLabel', 'groupShow', 'valueText'].forEach((k) => { cfg[k] = cfg[k] && typeof cfg[k] === 'object' ? cfg[k] : {}; });
  }
  async function openFormatDialog () {
    const url = new URL('format.html' + window.location.search, window.location.href).href;
    await readParams(false);
    const c2 = {
      metrics: model && model.metrics ? model.metrics.map((m) => ({ id: m.id, raw: m.raw, pct: !!m.unit.pct, color: PALETTE[m.i % PALETTE.length] })) : [],
      params: params.map((p) => ({ name: p.name, date: isDateP(p), list: !!isList(p), n: isList(p) ? p.allowableValues.allowableValues.length : 0, values: isList(p) ? p.allowableValues.allowableValues.map((v) => String(v.formattedValue ?? v.value)) : [] })),
      endAuto: (() => { const keep = cfg.sameEnd; cfg.sameEnd = 'auto'; const p = endParam(); cfg.sameEnd = keep; return p ? p.name : ''; })(),
      sameAuto: (() => { const keep = cfg.sameParam; cfg.sameParam = 'auto'; const p = sameParam(); cfg.sameParam = keep; return p ? p.name : ''; })(),
      durAuto: (() => { const keep = cfg.durationParam; cfg.durationParam = 'auto'; const p = durParam(); cfg.durationParam = keep; return p ? p.name : ''; })(),
      periods: model && model.order ? model.order.length : 0
    };
    try { await tableau.extensions.ui.displayDialogAsync(url, JSON.stringify({ ctx: c2, defaults: DEFAULTS }), { width: 580, height: 740 }); } catch (e) { if (!(tableau.ErrorCodes && e.errorCode === tableau.ErrorCodes.DialogClosedByUser)) console.error(e); }
    settingsChanged();
  }

  // ================================================================ helpers
  const parseIso = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
  function toNumber (dv) { if (!dv) return null; const v = typeof dv.nativeValue === 'number' ? dv.nativeValue : (dv.nativeValue === null ? NaN : Number(dv.value)); return Number.isFinite(v) ? v : null; }
  function resolve (name, names) {
    if (names.includes(name)) return name;
    const lc = String(name).toLowerCase(); const cn = cleanName(name).toLowerCase();
    return names.find((n) => n.toLowerCase() === lc) || names.find((n) => cleanName(n).toLowerCase() === cn) || names.find((n) => n.toLowerCase().includes(cn)) || null;
  }
  const cleanName = (n) => String(n || '').replace(/^(SUM|AVG|MIN|MAX|CNT|CNTD|COUNT|COUNTD|MEDIAN|ATTR|AGG|YEAR|QUARTER|MONTH|WEEK|DAY|MDY|MY)\((.*)\)$/i, '$2');
  function detectUnit (sample) {
    if (!sample) return { prefix: '', pct: false };
    const s = String(sample).trim();
    return { prefix: (s.match(/^[^\d\-−(.]*/) || [''])[0], pct: /%\s*$/.test(s) };
  }
  function esc (s) { return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
  function debounce (fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  { const v = document.querySelector('meta[name="ext-version"]'); console.log('[' + document.title + '] version', v ? v.content : '?'); }
  init();
})();
