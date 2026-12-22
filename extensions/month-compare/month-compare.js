/* Month Compare – Tableau Viz Extension
 * One KPI, day by day through the month (1–31), three lines:
 *   This month  = the month of the latest date in the data (like {MAX([date])}), up to that date
 *   Last month  = the month before
 *   Average     = for each day of the month, the average of earlier months: the last 3 / 6 / 9 months
 *                 (last month left out by default: it has its own line) or custom months. A small
 *                 "Compare with" dropdown on the chart lets viewers change it.
 * Ratio KPIs: put the divisor on "Divide by" (KPI ÷ it). Ratios of several months divide the totals,
 * like SUM(a) / SUM(b) in Tableau.
 * Daily or running total. Today (not complete yet) is drawn lighter and left out of the numbers.
 * Click a day to filter the dashboard to that day of the month (in the months shown).
 */
/* global tableau, ExtMenu */
'use strict';

(function () {
  const DAY = 864e5;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DEFAULTS = {
    eyebrow: '', title: '', showTitle: true, showSubtitle: true, kpiName: '',
    showAs: 'auto', // auto | number | percent (a % KPI: values as 42.5%, changes in percentage points)
    titleIcon: 'trend', // before the title: trend (a chart icon) | pace (arrow: MTD ahead / behind last month) | none
    cmp: '3', // the average: '3' | '6' | '9' (last N months) | 'custom' (cmpFrom – cmpTo)
    cmpFrom: '', cmpTo: '', // yyyy-mm, for custom
    skipLm: true, // leave last month out of the average (it has its own line)
    btnCmp: true, // the "Compare with" dropdown on the chart
    mode: 'daily', btnMode: true, // daily | cum (running total)
    skipToday: true, // today's date is not complete yet: drawn lighter, left out of the numbers
    showStats: false, // the numbers above the chart
    showLegend: true, tipMonths: true,
    tipStyle: 'light', tipBg: '#ffffff', // tooltip: light | dark | custom (tipBg)
    showLm: true, showL3: true,
    mtdColor: '#3156d3', mtdStyle: 'solid', mtdWidth: 3,
    lmColor: '#a23b72', lmStyle: 'solid', lmWidth: 2,
    l3Color: '#e0a02f', l3Style: 'dashed', l3Width: 2,
    lineSmooth: true, mtdArea: true, markers: 'last', labelLast: true,
    gridlines: true, showYAxis: true, yStart: 'auto', // auto: from 0, but fitted to the values for a ratio | zero | fit
    upColor: '#14804a', downColor: '#c8372d',
    fontFamily: 'system', titleSize: 15, bigSize: 28, bigWeight: '300', axisSize: 11, legendSize: 11,
    background: 'transparent', bgColor: '#ffffff'
  };
  const DASH = { solid: null, dashed: '7 5', dotted: '1 5', longdash: '14 6' };

  let cfg = { ...DEFAULTS };
  let worksheet = null; let model = null; let lastData = null;
  let view = {}; // this session: mode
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
    const ro = new ResizeObserver(debounce(() => { if (model && (document.body.clientWidth !== drawn.w || document.body.clientHeight !== drawn.h)) render(); }, 60));
    ro.observe(document.body);
    $('controls').addEventListener('click', onControl);
    document.addEventListener('click', (e) => { const pm = $('pickMenu'); if (pm && !pm.hidden && !e.target.closest('.mc-pick')) pm.hidden = true; });
    document.addEventListener('click', (e) => { if (selected && !e.target.closest('.mc-hit, .mc-controls')) { selected = null; selDay = null; sendSelection(); render(); } });
    // Tableau Server draws a blue focus border while the extension has the keyboard focus: hand it back after a click
    document.addEventListener('pointerup', (ev) => setTimeout(() => {
      if (ev.button !== 0 || document.querySelector('.ext-menu')) return;
      const a = document.activeElement; if (a && a.matches && a.matches('input, select, textarea')) return;
      try { window.parent.focus(); } catch (e) { /* not allowed here */ }
    }, 0));
    ExtMenu.attach(() => { hideTooltip(); return [ExtMenu.authoring() && { label: 'Format Extension…', icon: 'format', action: openFormatDialog }]; });
    load();
  }
  const VIEW_OF = { mode: 'mode', cmp: 'cmp', cmpFrom: 'from', cmpTo: 'to' };
  function settingsChanged () {
    const before = { ...cfg };
    loadSettings();
    let dropped = false;
    for (const k in VIEW_OF) if (before[k] !== cfg[k] && view[VIEW_OF[k]] !== undefined) { delete view[VIEW_OF[k]]; dropped = true; }
    if (dropped) saveView();
    render();
  }
  const viewKey = () => 'monthcompare.view.' + (worksheet && worksheet.name) + '.' + location.pathname;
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

  // ================================================================ model: one value per day (KPI, and the divisor)
  const isDistinct = (n) => /^(CNTD|COUNTD)\(/i.test(String(n || ''));
  const rawName = (k) => (isDistinct(k) ? 'Unique ' : /^(CNT|COUNT)\(/i.test(k) ? 'Count of ' : '') + cleanName(k).trim();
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
  function buildModelCore ({ rows, columns }, enc) {
    const dF = enc.date && enc.date[0]; const kF = enc.kpi && enc.kpi[0]; const bF = enc.divideBy && enc.divideBy[0];
    if (!dF || !kF) return { empty: true, need: [!dF && 'a <b>Date</b> (DAY level)', !kF && 'a measure onto <b>KPI</b> (e.g. SUM(Transfer Amount))'].filter(Boolean) };
    if (!rows.length) return { empty: true, noData: true };
    const names = columns.map((c) => c.fieldName);
    const taken = new Set();
    const key = (f) => { if (!f) return null; const k = resolve(f.name, names.filter((n) => !taken.has(n))) || resolve(f.name, names); if (k) taken.add(k); return k; };
    const dK = key(dF); const kK = key(kF); const bK = bF ? key(bF) : null;
    const byDay = new Map(); let sampleA = null; let sampleB = null;
    rows.forEach((r) => {
      const t = parseDate(r[dK]); if (t === null) return;
      if (!byDay.has(t)) byDay.set(t, { t, a: 0, b: 0, tuples: [], rowKeys: [] });
      const d = byDay.get(t);
      const va = toNumber(r[kK]); if (va !== null) { d.a += va; if (r[kK].formattedValue && (!sampleA || Math.abs(va) > Math.abs(sampleA.y))) sampleA = { text: r[kK].formattedValue, y: va }; }
      if (bK) { const vb = toNumber(r[bK]); if (vb !== null) { d.b += vb; if (r[bK].formattedValue && !sampleB) sampleB = { text: r[bK].formattedValue, y: vb }; } }
      d.tuples.push(...(r.__tupleIds || [r.__tupleId])); d.rowKeys.push(String(r[dK].value));
    });
    if (!byDay.size) return { empty: true, notDate: true };
    const days = [...byDay.values()].sort((a, b) => a.t - b.t);
    const ts = days.map((d) => d.t);
    if (ts.length > 1 && ts.every((t) => new Date(t).getUTCDate() === 1)) return { empty: true, notDay: true };
    const ratio = !!bK;
    // a ratio whose KPI is never above the divisor (e.g. successful ÷ attempted transfers) is a rate: shown as %
    const rate = ratio && days.some((d) => d.b > 0) && days.every((d) => d.a >= 0 && d.a <= d.b + 1e-9);
    const uA = detectUnit(sampleA && sampleA.text); const uB = detectUnit(sampleB && sampleB.text);
    const unit = ratio ? { prefix: uB.prefix ? '' : uA.prefix, pct: false, ratio: true } : uA;
    const months = new Map(); // month key → Map(day of month → day)
    days.forEach((d) => { const k = ym(d.t); if (!months.has(k)) months.set(k, new Map()); months.get(k).set(new Date(d.t).getUTCDate(), d); });
    return {
      days, months, ratio, unit, pctAuto: ratio ? rate : !!uA.pct,
      kpiRaw: rawName(kK) + (ratio ? ' ÷ ' + rawName(bK) : ''),
      // unique counts don't add up over days (a running total of them would count a customer once per day)
      distinctSum: ratio ? isDistinct(bF.name) : isDistinct(kF.name),
      kpiDistinct: !ratio && isDistinct(kF.name),
      lo: ts[0], hi: ts[ts.length - 1]
    };
  }
  const ym = (t) => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
  const mName = (k) => MON[((k % 12) + 12) % 12];
  const dim = (k) => new Date(Date.UTC(Math.floor(k / 12), (k % 12) + 1, 0)).getUTCDate(); // days in the month
  const mY = (k) => `${mName(k)}-${String(Math.floor(k / 12)).slice(2)}`; // Nov-26
  const span = (ks) => (!ks.length ? '' : ks.length === 1 ? mY(ks[0]) : `${mY(ks[0])} – ${mY(ks[ks.length - 1])}`);
  const parseYm = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})/); return m ? +m[1] * 12 + (+m[2] - 1) : null; };
  const ymIso = (k) => `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`;
  // the months of the average
  function lastN (cur, n) { const end = cfg.skipLm ? cur - 2 : cur - 1; const out = []; for (let k = end - n + 1; k <= end; k++) out.push(k); return out; }
  function cmpSpec (cur) {
    const c = String(view.cmp || cfg.cmp || '3');
    if (c === 'custom') {
      let a = view.cmp ? view.from : parseYm(cfg.cmpFrom); let b = view.cmp ? view.to : parseYm(cfg.cmpTo);
      if (a !== null && a !== undefined && b !== null && b !== undefined) {
        if (a > b) [a, b] = [b, a]; b = Math.min(b, cur - 1);
        const ks = []; for (let k = a; k <= b; k++) ks.push(k);
        if (ks.length) return { id: 'custom', ks, label: ks.length === 1 ? 'Custom month' : `Custom ${ks.length}-month avg` };
      }
    }
    const n = [3, 6, 9].includes(+c) ? +c : 3;
    return { id: String(n), ks: lastN(cur, n), label: `${n}-month avg` };
  }
  const kpiName = () => cfg.kpiName || (model && model.kpiRaw) || '';
  // a % KPI: values as 42.5%, changes in percentage points (pp)
  const isPct = () => cfg.showAs === 'percent' || (cfg.showAs !== 'number' && !!(model && model.pctAuto));
  const U = () => ({ ...model.unit, pct: isPct() });
  const pctField = () => !model.ratio && isPct(); // a % on its own (no Divide by): averaged over days, never added up
  const noCum = () => !!(model && (model.distinctSum || pctField()));
  const vMode = () => (noCum() ? 'daily' : (view.mode || cfg.mode));
  function todayUTC () { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }

  // ---------------------------------------------------------------- the months and their values
  function frame () {
    const hi = model.hi; const cur = ym(hi); const domHi = new Date(hi).getUTCDate();
    const lastFullT = cfg.skipToday && hi >= todayUTC() ? hi - DAY : hi;
    const nFull = ym(lastFullT) === cur ? new Date(lastFullT).getUTCDate() : 0; // complete days this month
    const spec = cmpSpec(cur); const L3 = spec.ks;
    return { cur, domHi, nFull, todayOut: lastFullT < hi, spec, L3, L3have: L3.filter((k) => model.months.has(k)), lmHave: model.months.has(cur - 1) };
  }
  // one day of the month, over a set of months: plain = the average of the months; ratio = their totals divided
  function dayVal (F, ks, d) {
    const ms = ks.filter((k) => model.months.has(k) && d <= dim(k) && (k !== F.cur || d <= F.domHi));
    if (!ms.length) return null;
    let a = 0; let b = 0;
    ms.forEach((k) => { const x = model.months.get(k).get(d); if (x) { a += x.a; b += x.b; } });
    if (model.ratio) return b ? a / b : null;
    return a / ms.length;
  }
  // days 1..d of the month (running total): the average month's total; ratio = totals divided
  function cumVal (F, ks, d) {
    const ms = ks.filter((k) => model.months.has(k)); if (!ms.length) return null;
    let a = 0; let b = 0;
    ms.forEach((k) => { const end = Math.min(d, dim(k), k === F.cur ? F.domHi : 31); for (let i = 1; i <= end; i++) { const x = model.months.get(k).get(i); if (x) { a += x.a; b += x.b; } } });
    if (model.ratio) return b ? a / b : null;
    return a / ms.length;
  }
  const valAt = (F, ks, d, cum) => (cum ? cumVal(F, ks, d) : dayVal(F, ks, d));
  function seriesList (F) {
    const out = [{ id: 'mtd', ks: [F.cur], name: `MTD (${mY(F.cur)})`, short: 'MTD', color: cfg.mtdColor, style: cfg.mtdStyle, width: +cfg.mtdWidth || 3, last: F.domHi }];
    if (cfg.showLm && F.lmHave) out.push({ id: 'lm', ks: [F.cur - 1], name: `Last month (${mY(F.cur - 1)})`, short: 'Last month', color: cfg.lmColor, style: cfg.lmStyle, width: +cfg.lmWidth || 2, last: dim(F.cur - 1) });
    if (cfg.showL3 && F.L3have.length) out.push({ id: 'l3', ks: F.L3have, name: `${F.spec.label} (${span(F.L3)})`, short: F.spec.label, color: cfg.l3Color, style: cfg.l3Style, width: +cfg.l3Width || 2, last: 31 });
    return out;
  }

  // ================================================================ render
  let drawn = { w: 0, h: 0 }; let CUR = null;
  function render () { renderCore(); try { SF.draw(); } catch (er) { console.warn(er); } }
  function renderCore () {
    hideTooltip(); applyStyle();
    $('chart').innerHTML = ''; $('stats').innerHTML = ''; $('legend').innerHTML = ''; $('note').textContent = ''; $('empty').hidden = true;
    if (!model) return;
    try { renderInner(); } catch (e) { console.error(e); $('chart').innerHTML = ''; showEmpty('<b>Could not draw the chart.</b><br>' + esc(e.message || String(e))); }
    drawn = { w: document.body.clientWidth, h: document.body.clientHeight };
  }
  function renderInner () {
    $('eyebrow').textContent = cfg.eyebrow || '';
    if (model.error) { chrome(); return showEmpty('<b>Something went wrong.</b><br>' + esc(model.error)); }
    if (model.empty) {
      chrome();
      return showEmpty(model.noData ? '<b>No data</b> for the current filters.' : model.notDate ? 'The <b>Date</b> must be a real date (exact date or DAY(date)).' : model.notDay ? 'Put the <b>Date</b> at <b>DAY</b> level (exact date or DAY(date)): the chart compares each day of the month.' : `Drag ${model.need.join(' and ')} onto the Marks card.`);
    }
    const F = frame(); const cum = vMode() === 'cum';
    const S = seriesList(F);
    CUR = { F, S, cum };
    chrome();
    drawStats(F, cum);
    const notes = [];
    if (F.todayOut) notes.push(`${new Date(model.hi).getUTCDate()} ${mY(F.cur)} (today) is not complete yet: drawn lighter${cfg.showStats ? ' and left out of the numbers' : ''}.`);
    const miss = F.L3.filter((k) => !model.months.has(k));
    if (cfg.showL3 && miss.length) notes.push(miss.length === F.L3.length ? `No data for ${span(F.L3)} on the sheet: no average to show.` : `No data for ${miss.map(mY).join(', ')} on the sheet: the average uses the other ${F.L3have.length} month${F.L3have.length === 1 ? '' : 's'}.`);
    if (cfg.showLm && !F.lmHave) notes.push(`No data for ${mY(F.cur - 1)} (last month) on the sheet.`);
    if (noCum() && (view.mode || cfg.mode) === 'cum') notes.push(model.distinctSum ? 'Unique counts are shown per day (they don\'t add up into a running total).' : 'A % is shown per day (percentages don\'t add up). For a running rate, put the numerator on KPI and the denominator on Divide by.');
    $('note').textContent = notes.join(' ');
    if (cfg.showLegend) {
      $('legend').innerHTML = S.map((s) => `<span>${swatch(s)}${esc(s.name)}</span>`).join('');
    }
    const box = $('chart'); const W = box.clientWidth; const H = box.clientHeight;
    if (W < 80 || H < 50) return;
    draw(box, W, H, F, S, cum);
  }
  function swatch (s) {
    const d = DASH[s.style];
    return `<svg viewBox="0 0 20 8"><line x1="1" x2="19" y1="4" y2="4" stroke="${esc(s.color)}" stroke-width="${Math.min(3, s.width)}" stroke-linecap="round" ${d ? `stroke-dasharray="${s.style === 'dotted' ? '0.5 4' : '5 3'}"` : ''}/></svg>`;
  }
  function chrome () {
    const name = kpiName();
    const sub = model && !model.empty && !model.error && cfg.showSubtitle ? ` <small>· ${vMode() === 'cum' ? 'running total' : 'per day'}</small>` : '';
    $('title').innerHTML = cfg.showTitle && (cfg.title || name) ? titleIcon() + `<span>${esc(cfg.title || name)}${sub}</span>` : '';
    if (!model || model.empty || model.error) { $('controls').innerHTML = ''; return; }
    let html = '';
    if (cfg.btnCmp && cfg.showL3 && CUR) html += pickHtml(CUR.F);
    if (cfg.btnMode) {
      const off = noCum();
      const tip = model.distinctSum ? 'Unique counts do not add up day by day (a customer would be counted once per day), so there is no running total for this KPI.' : 'Percentages do not add up day by day. For a running rate, put the numerator on KPI and the denominator on Divide by.';
      html += `<span class="mc-seg" data-ctl="mode">${[['daily', 'Daily'], ['cum', 'Running total']].map(([v, t]) => `<button type="button" data-v="${v}" class="${v === vMode() ? 'on' : ''}" ${off && v === 'cum' ? `disabled title="${esc(tip)}"` : ''}>${t}</button>`).join('')}</span>`;
    }
    $('controls').innerHTML = html;
  }
  // the icon before the title
  const ICON = {
    trend: '<svg viewBox="0 0 16 16"><path d="M2.5 11.5 L6 7.5 L8.8 9.6 L13.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.3 4.5 H13.5 V7.7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    up: '<svg viewBox="0 0 16 16"><path d="M3 11 L7 7 L9.5 9.2 L13 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 5.5 H13 V8.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    down: '<svg viewBox="0 0 16 16"><path d="M3 5 L7 9 L9.5 6.8 L13 10.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 10.5 H13 V7.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  function titleIcon () {
    if (cfg.titleIcon === 'none') return '';
    let kind = 'trend'; let color = cfg.mtdColor; let tip = '';
    if (cfg.titleIcon === 'pace' && CUR && model && !model.empty && !model.error) {
      // MTD vs the same days of last month
      const F = CUR.F; const n = F.nFull;
      const a = n && F.lmHave ? cumVal(F, [F.cur], n) : null; const b = n && F.lmHave ? cumVal(F, [F.cur - 1], n) : null; const g = pct(a, b);
      if (g !== null) { kind = g >= 0 ? 'up' : 'down'; color = g >= 0 ? cfg.upColor : cfg.downColor; tip = `MTD (1–${n} ${mY(F.cur)}) is ${g >= 0 ? 'ahead of' : 'behind'} the same days of ${mY(F.cur - 1)} by ${chgText(g)}`; }
    }
    return `<i class="mc-icon" style="--ic:${esc(color)}" ${tip ? `title="${esc(tip)}"` : ''}>${ICON[kind]}</i>`;
  }
  // the small "Compare with" dropdown
  const CHEV = '<svg viewBox="0 0 10 10"><path d="M2 3.5 L5 6.5 L8 3.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
  function pickHtml (F) {
    const sp = F.spec; const dash = DASH[cfg.l3Style] ? 'dashed' : 'solid';
    const opt = (n) => { const ks = lastN(F.cur, n); const miss = ks.filter((k) => !model.months.has(k)).length; return `<button type="button" class="mc-opt ${sp.id === String(n) ? 'on' : ''}" data-cmp="${n}">Last ${n} months avg <span>${esc(span(ks))}${miss ? ` · ${miss} missing` : ''}</span></button>`; };
    const first = Math.min(...model.months.keys()); const months = []; for (let k = first; k <= F.cur - 1; k++) months.push(k);
    const a = sp.id === 'custom' ? sp.ks[0] : Math.max(first, F.cur - 4); const b = sp.id === 'custom' ? sp.ks[sp.ks.length - 1] : Math.max(first, F.cur - 2);
    const sel = (id, v) => `<select id="${id}">${months.map((k) => `<option value="${k}" ${k === v ? 'selected' : ''}>${mY(k)}</option>`).join('')}</select>`;
    return `<span class="mc-pick"><button type="button" class="mc-pick-btn" id="pickBtn"><i style="border-top:2px ${dash} ${esc(cfg.l3Color)}"></i><small>vs</small> <b>${esc(sp.label)}</b> <small>${esc(span(F.L3))}</small>${CHEV}</button>
      <span class="mc-menu" id="pickMenu" hidden><span class="mc-menu-h">Compare with</span>${[3, 6, 9].map(opt).join('')}
      <span class="mc-custom"><span>Custom</span>${sel('cFrom', a)}<span>to</span>${sel('cTo', b)}<button type="button" id="cGo">Show</button></span>
      <span class="mc-menu-f">${cfg.skipLm ? `${esc(mY(F.cur - 1))} (last month) is left out of the 3 / 6 / 9 months: it has its own line` : `The 3 / 6 / 9 months include ${esc(mY(F.cur - 1))} (last month)`}</span></span></span>`;
  }
  function onControl (e) {
    if (e.target.closest('#pickBtn')) { const m = $('pickMenu'); m.hidden = !m.hidden; hideTooltip(); return; }
    if (e.target.closest('.mc-menu')) {
      const o = e.target.closest('[data-cmp]');
      if (o) { view.cmp = o.dataset.cmp; delete view.from; delete view.to; saveView(); saveStartView(); render(); return; }
      if (e.target.id === 'cGo') { view.cmp = 'custom'; view.from = +$('cFrom').value; view.to = +$('cTo').value; if (view.from > view.to) [view.from, view.to] = [view.to, view.from]; saveView(); saveStartView(); render(); }
      return;
    }
    const b = e.target.closest('[data-v]'); const g = e.target.closest('[data-ctl]'); if (!b || !g || b.disabled) return;
    view[g.dataset.ctl] = b.dataset.v; saveView(); saveStartView();
    render();
  }
  // the change between two values: relative % for numbers, percentage points (a − b) for a % KPI
  const pct = (a, b) => { if (a === null || b === null || a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) return null; if (isPct()) return a - b; return b ? a / b - 1 : null; };
  const chgText = (g, signed) => { const n = Math.abs(g * 100); const s = signed ? (g > 0.00049 ? '+' : g < -0.00049 ? '−' : '') : ''; return isPct() ? `${s}${n.toFixed(1)} pp` : `${s}${n.toFixed(n < 10 ? 1 : 0)}%`; };
  const chip = (g) => (g === null ? '' : `<span class="mc-chip ${g >= 0 ? 'up' : 'down'}">${g >= 0 ? '▲' : '▼'} ${chgText(g)}</span>`);
  function drawStats (F, cum) {
    if (!cfg.showStats) return;
    const u = U(); const n = F.nFull;
    if (!n) { $('stats').innerHTML = `<div><span>MTD</span><b>–</b><small>no complete day in ${mY(F.cur)} yet</small></div>`; return; }
    // the same days compared: 1–n of this month, of last month and of the 3 months
    const perDay = model.kpiDistinct || pctField(); // unique counts and a % on its own: average per day
    const val = (ks, d) => { const v = cumVal(F, ks, d); return v === null ? null : perDay ? v / d : v; };
    const vM = val([F.cur], n); const vL = F.lmHave ? val([F.cur - 1], n) : null; const v3 = F.L3have.length ? val(F.L3have, n) : null;
    const what = perDay ? 'average per day' : model.ratio ? `days 1–${n}` : 'month to date';
    const cells = [];
    cells.push(`<div><span>MTD · 1–${n} ${mY(F.cur)}</span><b>${esc(fmtNum(vM, u))}</b><small>${what}</small></div>`);
    if (F.lmHave) { const g = pct(vM, vL); cells.push(`<div><span>Last month · 1–${n} ${mY(F.cur - 1)}</span><b>${esc(fmtNum(vL, u))}</b><small>${chip(g)}${g === null ? '' : g >= 0 ? 'this month is ahead' : 'this month is behind'}</small></div>`); }
    if (F.L3have.length) cells.push(`<div><span>${esc(F.spec.label)} · days 1–${n}</span><b>${esc(fmtNum(v3, u))}</b><small>${chip(pct(vM, v3))}${esc(span(F.L3))}</small></div>`);
    if (F.lmHave) { const full = dim(F.cur - 1); cells.push(`<div><span>Last month · whole ${mY(F.cur - 1)}</span><b>${esc(fmtNum(val([F.cur - 1], full), u))}</b><small>${perDay ? 'average per day' : model.ratio ? 'the whole month' : 'total'}</small></div>`); }
    $('stats').innerHTML = cells.join('');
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
  function draw (box, W, H, F, S, cum) {
    const u = U(); const ax = +cfg.axisSize || 11;
    // the values of each line, day 1..31
    S.forEach((s) => { s.v = []; for (let d = 1; d <= 31; d++) s.v.push(d > s.last ? null : valAt(F, s.ks, d, cum)); });
    const all = S.flatMap((s) => s.v).filter((v) => v !== null && Number.isFinite(v));
    if (!all.length) return showEmpty('No values to show.');
    let lo = Math.min(...all); let hi = Math.max(...all);
    const zero = cfg.yStart === 'zero' || (cfg.yStart !== 'fit' && !model.ratio && !isPct());
    if (zero) lo = Math.min(0, lo); else { const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1; lo -= pad; }
    hi += (hi - lo) * 0.08 || 1;
    const ticks = niceTicks(lo, hi, Math.max(2, Math.min(5, Math.floor(H / 60))));
    const tStep = ticks[1] - ticks[0]; const yMin = ticks[0]; const yMax = ticks[ticks.length - 1];
    const fmtY = (v) => axisNum(v, tStep, u);
    const L = cfg.showYAxis ? Math.max(...ticks.map((t) => tw(fmtY(t), ax))) + 10 : 6; const R = 10; const T = 14; const B = ax + 12;
    const iw = W - L - R; const ih = H - T - B;
    const x = (d) => L + ((d - 1) / 30) * iw; const y = (v) => T + ih - ((v - yMin) / (yMax - yMin)) * ih;
    const svg = el('svg', { width: W, height: H, class: 'mc-svg' }, box);
    ticks.forEach((t) => {
      if (cfg.gridlines) el('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: 'mc-grid' }, svg);
      if (cfg.showYAxis) el('text', { x: L - 6, y: y(t) + ax / 3, 'text-anchor': 'end', 'font-size': ax, class: 'mc-axis' }, svg, fmtY(t));
    });
    const every = Math.max(1, Math.ceil((tw('31', ax) + 8) / (iw / 30)));
    for (let d = 1; d <= 31; d += every) el('text', { x: x(d), y: H - 6, 'text-anchor': 'middle', 'font-size': ax, class: 'mc-axis' }, svg, String(d));
    if (selDay) el('rect', { x: x(selDay) - iw / 60, y: T, width: iw / 30, height: ih, class: 'mc-band' }, svg);
    const pts = (s, from, to) => { const out = []; for (let d = from; d <= to; d++) { const v = s.v[d - 1]; if (v !== null && Number.isFinite(v)) out.push([x(d), y(v)]); } return out; };
    // pieces without gaps (a day with no value breaks the line)
    const runs = (s, to) => { const out = []; let cur = []; for (let d = 1; d <= to; d++) { const v = s.v[d - 1]; if (v !== null && Number.isFinite(v)) cur.push([x(d), y(v)]); else if (cur.length) { out.push(cur); cur = []; } } if (cur.length) out.push(cur); return out; };
    const stroke = (s, p, extra) => el('path', { d: curve(p), fill: 'none', stroke: s.color, 'stroke-width': s.width, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': DASH[s.style] || null, 'pointer-events': 'none', ...extra }, svg);
    const mtd = S[0]; const fullTo = F.todayOut ? F.domHi - 1 : F.domHi;
    // gradient under this month
    if (cfg.mtdArea) {
      const gid = 'mcg' + Math.random().toString(36).slice(2, 7);
      const lg = el('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, el('defs', {}, svg));
      el('stop', { offset: 0, 'stop-color': mtd.color, 'stop-opacity': 0.16 }, lg); el('stop', { offset: 1, 'stop-color': mtd.color, 'stop-opacity': 0 }, lg);
      const base = y(Math.max(yMin, Math.min(0, yMax)));
      runs(mtd, fullTo).forEach((p) => { if (p.length > 1) el('path', { d: curve(p) + ` L${p[p.length - 1][0]},${base} L${p[0][0]},${base} Z`, fill: `url(#${gid})`, 'pointer-events': 'none' }, svg); });
    }
    // the comparison lines first, this month on top
    S.slice(1).reverse().forEach((s) => runs(s, 31).forEach((p) => stroke(s, p)));
    runs(mtd, fullTo).forEach((p) => stroke(mtd, p));
    // today, not complete: a light dotted piece
    if (F.todayOut) { const p = pts(mtd, Math.max(1, F.domHi - 1), F.domHi); if (p.length === 2) el('path', { d: `M${p[0][0]},${p[0][1]} L${p[1][0]},${p[1][1]}`, stroke: mtd.color, 'stroke-opacity': 0.35, 'stroke-width': 2, 'stroke-dasharray': '2 4', fill: 'none', 'pointer-events': 'none' }, svg); }
    if (cfg.markers === 'all') S.forEach((s) => s.v.forEach((v, i) => { if (v === null || (s === mtd && i + 1 > fullTo)) return; el('circle', { cx: x(i + 1), cy: y(v), r: s === mtd ? 3 : 2.4, fill: '#fff', stroke: s.color, 'stroke-width': 1.6, 'pointer-events': 'none' }, svg); }));
    const lastV = fullTo >= 1 ? mtd.v[fullTo - 1] : null;
    if (lastV !== null && lastV !== undefined) {
      const lx = x(fullTo); const ly = y(lastV);
      if (cfg.markers !== 'none') { el('circle', { cx: lx, cy: ly, r: 9, fill: mtd.color, opacity: 0.14, 'pointer-events': 'none' }, svg); el('circle', { cx: lx, cy: ly, r: 4.5, fill: '#fff', stroke: mtd.color, 'stroke-width': 2.4, 'pointer-events': 'none' }, svg); }
      if (cfg.labelLast) { const t = compactNum(lastV, u); const w = tw(t, 11.5, 700); const right = lx + 10 + w < W - R; el('text', { x: right ? lx + 9 : lx - 9, y: ly - 9, 'text-anchor': right ? 'start' : 'end', 'font-size': 11.5, 'font-weight': 700, fill: mtd.color, 'pointer-events': 'none' }, svg, t); }
    }
    // hover + click: one band per day
    const guide = el('line', { x1: 0, x2: 0, y1: T, y2: T + ih, stroke: '#c9ccd3', visibility: 'hidden', 'pointer-events': 'none' }, svg);
    const dots = el('g', { 'pointer-events': 'none' }, svg);
    const hit = el('rect', { x: L - iw / 60, y: T, width: iw + iw / 30, height: ih, fill: 'transparent', class: 'mc-hit' }, svg);
    const dayAt = (e) => { const r = svg.getBoundingClientRect(); return Math.max(1, Math.min(31, Math.round(((e.clientX - r.left - L) / iw) * 30) + 1)); };
    hit.addEventListener('mousemove', (e) => {
      const d = dayAt(e);
      guide.setAttribute('x1', x(d)); guide.setAttribute('x2', x(d)); guide.setAttribute('visibility', 'visible');
      dots.innerHTML = '';
      S.forEach((s) => { const v = s.v[d - 1]; if (v === null || !Number.isFinite(v)) return; el('circle', { cx: x(d), cy: y(v), r: 4, fill: s.color, stroke: '#fff', 'stroke-width': 1.5 }, dots); });
      showTip(e, d, F, S, cum);
    });
    hit.addEventListener('mouseleave', () => { guide.setAttribute('visibility', 'hidden'); dots.innerHTML = ''; hideTooltip(); });
    hit.addEventListener('click', (e) => { e.stopPropagation(); pickDay(dayAt(e), e); });
  }
  function curve (pts) {
    const n = pts.length; if (!n) return '';
    if (n === 1) return `M${pts[0][0]},${pts[0][1]} l0.01,0`;
    if (!cfg.lineSmooth || n < 3) return 'M' + pts.map((q) => q.join(',')).join(' L');
    // smooth but never past the points (monotone cubic)
    const dx = []; const sl = [];
    for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1][0] - pts[i][0]); sl.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1)); }
    const mm = [sl[0]];
    for (let i = 1; i < n - 1; i++) mm.push(sl[i - 1] * sl[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / sl[i - 1] + (dx[i] + 2 * dx[i - 1]) / sl[i]));
    mm.push(sl[n - 2]);
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < n - 1; i++) { const h = dx[i] / 3; d += ` C${pts[i][0] + h},${pts[i][1] + mm[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - mm[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`; }
    return d;
  }
  function showTip (e, d, F, S, cum) {
    const u = U(); const mtd = S[0];
    const fullTo = F.todayOut ? F.domHi - 1 : F.domHi;
    const v0 = d <= fullTo ? mtd.v[d - 1] : null; // compare only complete days
    const dn = (k) => (d > dim(k) ? `${mY(k)} (no day ${d})` : `${d} ${mY(k)}`);
    const vs = (v) => { const g = pct(v0, v); return g === null ? '' : `<em class="${g >= 0 ? 'up' : 'down'}">${esc(chgText(g, true))}</em>`; };
    let html = `<div class="mc-tt-head">Day ${d}${cum ? ' · running total to day ' + d : ''}</div>`;
    S.forEach((s, i) => {
      const v = s.v[d - 1];
      const when = s.id === 'l3' ? span(F.L3) : dn(s.ks[0]);
      if (s.id === 'l3') html += '<div class="mc-tt-sep"></div>';
      html += `<div class="mc-tt-row"><span><i style="background:${esc(s.color)}"></i>${esc(s.short)}<em>· ${esc(when)}</em></span><b>${v === null ? '–' : esc(fmtNum(v, u))}${i ? vs(v) : ''}</b></div>`;
      if (s.id === 'l3' && cfg.tipMonths) {
        const each = s.ks.map((k) => ({ k, v: d > dim(k) && !cum ? null : valAt(F, [k], d, cum) }));
        if (each.length <= 6) each.forEach((m) => { html += `<div class="mc-tt-sub"><span>${esc(dn(m.k))}</span><span>${m.v === null ? '–' : esc(fmtNum(m.v, u))}</span></div>`; });
        else {
          // a long list: the highest and lowest month for this day
          const ok = each.filter((m) => m.v !== null && Number.isFinite(m.v));
          if (ok.length) {
            const hi = ok.reduce((a, b) => (b.v > a.v ? b : a)); const lo = ok.reduce((a, b) => (b.v < a.v ? b : a));
            html += `<div class="mc-tt-sub"><span>Highest · ${esc(dn(hi.k))}</span><span>${esc(fmtNum(hi.v, u))}</span></div><div class="mc-tt-sub"><span>Lowest · ${esc(dn(lo.k))}</span><span>${esc(fmtNum(lo.v, u))}</span></div>`;
          }
        }
      }
    });
    if (d === F.domHi && F.todayOut) html += '<div class="mc-tt-sep"></div><div class="mc-tt-foot">Today: not complete yet</div>';
    else if (v0 !== null && S.length > 1) html += `<div class="mc-tt-sep"></div><div class="mc-tt-foot">${isPct() ? 'pp = percentage points, MTD minus that line' : '% = MTD vs that line'}</div>`;
    const tt = $('tooltip'); tt.innerHTML = html; tt.hidden = false;
    tt.className = 'mc-tooltip ' + tipClass();
    const r = tt.getBoundingClientRect(); let xx = e.clientX + 16; let yy = e.clientY + 14;
    if (xx + r.width > innerWidth - 4) xx = e.clientX - r.width - 16;
    if (yy + r.height > innerHeight - 4) yy = Math.max(4, e.clientY - r.height - 14);
    tt.style.left = Math.max(4, xx) + 'px'; tt.style.top = yy + 'px';
  }

  // ================================================================ click to filter the dashboard: that day of the month, in the months shown
  let selected = null; let selDay = null; let liveModel = null; let sentKeys = new Set(); let selecting = Promise.resolve(); let selPending = null; let awaitingFull = 0;
  const allKeys = (mm) => { const out = []; mm.days.forEach((d) => out.push(...d.rowKeys)); return out; };
  function pickDay (d, e) {
    if (selDay === d) { selected = null; selDay = null; } else {
      const ks = []; const ms = new Set(CUR.S.flatMap((s) => s.ks));
      model.days.forEach((x) => { if (new Date(x.t).getUTCDate() === d && ms.has(ym(x.t))) ks.push(...x.rowKeys); });
      if (!ks.length) return;
      selected = new Set(ks); selDay = d;
    }
    render(); sendSelection({ pageX: e.pageX, pageY: e.pageY });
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
  function compactNum (v, u) {
    u = u || {}; if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    if (u.pct) return (v * 100).toFixed(1) + '%';
    const n = Math.abs(v); const s = v < 0 ? '−' : '';
    if (u.ratio && n < 100) return s + (u.prefix || '') + nf(n < 10 ? 2 : 1).format(n);
    return s + (u.prefix || '') + (n >= 1e9 ? nf(n >= 1e10 ? 1 : 2).format(n / 1e9) + 'B' : n >= 1e6 ? nf(n >= 1e8 ? 0 : n >= 1e7 ? 1 : 2).format(n / 1e6) + 'M' : n >= 1e4 ? nf(n >= 1e5 ? 0 : 1).format(n / 1e3) + 'K' : nf(n % 1 && n < 10 ? 1 : 0).format(n));
  }
  const fmtNum = (v, u) => compactNum(v, u);
  function axisNum (v, step, u) {
    u = u || {}; if (u.pct) return (v * 100).toFixed(step * 100 >= 1 ? 0 : 1) + '%';
    const n = Math.abs(v); const s = v < 0 ? '−' : '';
    const p = (div, suf) => { const st = step / div; return s + nf(st >= 1 ? 0 : st >= 0.1 ? 1 : 2).format(n / div) + suf; };
    if (n >= 1e9 || step >= 1e9) return p(1e9, 'B'); if (n >= 1e6 || step >= 1e6) return p(1e6, 'M'); if (n >= 1e4 || step >= 1e3) return p(1e3, 'K');
    return s + nf(step >= 1 ? 0 : step >= 0.1 ? 1 : 2).format(n);
  }

  // ================================================================ chrome + settings
  const authoring = () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (e) { return false; } };
  function saveStartView () {
    if (!authoring()) return;
    const next = { ...cfg };
    if (view.mode) next.mode = view.mode;
    if (view.cmp) { next.cmp = view.cmp; if (view.cmp === 'custom') { next.cmpFrom = ymIso(view.from); next.cmpTo = ymIso(view.to); } }
    try { cfg = next; tableau.extensions.settings.set('config', JSON.stringify(next)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (e) { /* n/a */ }
  }
  function applyStyle () {
    const r = document.documentElement.style;
    r.setProperty('--surface', cfg.background === 'white' ? '#ffffff' : cfg.background === 'custom' ? (cfg.bgColor || '#ffffff') : 'transparent');
    r.setProperty('--font', font()); r.setProperty('--title-size', (+cfg.titleSize || 15) + 'px');
    r.setProperty('--big-size', (+cfg.bigSize || 28) + 'px'); r.setProperty('--big-weight', cfg.bigWeight || '300');
    r.setProperty('--legend-size', (+cfg.legendSize || 11) + 'px');
    r.setProperty('--up', cfg.upColor); r.setProperty('--down', cfg.downColor);
    r.setProperty('--tip-bg', cfg.tipStyle === 'custom' ? cfg.tipBg : cfg.tipStyle === 'dark' ? '#101114' : '#ffffff');
  }
  // tooltip: light / dark, or a custom color with dark or light text to match it
  function tipClass () {
    if (cfg.tipStyle === 'dark') return 'dark';
    if (cfg.tipStyle !== 'custom') return 'light';
    const c = String(cfg.tipBg || '#ffffff').replace('#', ''); if (c.length < 6) return 'light';
    const lum = (0.299 * parseInt(c.slice(0, 2), 16) + 0.587 * parseInt(c.slice(2, 4), 16) + 0.114 * parseInt(c.slice(4, 6), 16)) / 255;
    return lum < 0.55 ? 'dark' : 'light';
  }
  function hideTooltip () { const t = $('tooltip'); if (t) t.hidden = true; }
  function showEmpty (html) { const e = $('empty'); e.innerHTML = `<div>${html}</div>`; e.hidden = false; }
  function loadSettings () {
    let saved = {};
    try { const raw = tableau.extensions.settings.get('config'); if (raw) saved = JSON.parse(raw); } catch (e) { /* none */ }
    if (saved.l3Mode && saved.skipLm === undefined) saved.skipLm = saved.l3Mode !== 'prev'; // 1.0: the 3 months before last month / this month
    cfg = { ...DEFAULTS, ...saved };
  }
  async function openFormatDialog () {
    const url = new URL('format.html' + window.location.search, window.location.href).href;
    const c2 = model && !model.empty && !model.error ? { kpiRaw: model.kpiRaw, ratio: model.ratio, distinctSum: model.distinctSum, pctAuto: model.pctAuto, cur: mName(ym(model.hi)), hi: isoDay(model.hi), lo: isoDay(model.lo) } : {};
    try { await tableau.extensions.ui.displayDialogAsync(url, JSON.stringify({ ctx: c2, defaults: DEFAULTS }), { width: 540, height: 720 }); } catch (e) { if (!(tableau.ErrorCodes && e.errorCode === tableau.ErrorCodes.DialogClosedByUser)) console.error(e); }
    settingsChanged();
  }

  // ================================================================ helpers
  function parseDate (dv) {
    if (dv === null || dv === undefined) return null;
    if (dv instanceof Date && !isNaN(dv)) return Date.UTC(dv.getUTCFullYear(), dv.getUTCMonth(), dv.getUTCDate());
    if (typeof dv === 'object' && 'value' in dv) {
      const nv = dv.nativeValue;
      if (nv === null || nv === undefined || nv === '%null%') return null;
      if (nv instanceof Date && !isNaN(nv)) return Date.UTC(nv.getUTCFullYear(), nv.getUTCMonth(), nv.getUTCDate());
      return parseIso(String(dv.value || '').slice(0, 10));
    }
    return parseIso(String(dv).slice(0, 10));
  }
  const parseIso = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
  const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
  function toNumber (dv) { if (!dv) return null; const v = typeof dv.nativeValue === 'number' ? dv.nativeValue : (dv.nativeValue === null ? NaN : Number(dv.value)); return Number.isFinite(v) ? v : null; }
  function resolve (name, names) {
    if (names.includes(name)) return name;
    const lc = String(name).toLowerCase(); const cn = cleanName(name).toLowerCase();
    return names.find((n) => n.toLowerCase() === lc) || names.find((n) => cleanName(n).toLowerCase() === cn) || names.find((n) => n.toLowerCase().includes(cn)) || null;
  }
  const cleanName = (n) => String(n || '').replace(/^(SUM|AVG|MIN|MAX|CNT|CNTD|COUNT|COUNTD|MEDIAN|ATTR|AGG|YEAR|QUARTER|MONTH|WEEK|DAY|MDY)\((.*)\)$/i, '$2');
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
