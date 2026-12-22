/* Campaign Impact – Tableau Viz Extension
 * One setting: the campaign start date (in Format, or a Tableau date parameter).
 * After  = from the start to the latest date in the data.
 * Before = the same number of days just before the start.
 * Numbers: before and after average per day / week / month, the change, and "now vs just before"
 * (the last 14 days against the 14 days before the start: how far they have come back).
 * Chart: bars or line by day / week / month; grey before, blue after, the campaign line, both averages.
 * Several measures on the Measures shelf: a switch picks one. Click a bar to filter the dashboard.
 */
/* global tableau, ExtMenu */
'use strict';

(function () {
  const GRAINS = ['day', 'week', 'month'];
  const GRAIN_NAME = { day: 'Day', week: 'Week', month: 'Month' };
  const PER = { day: 1, week: 7, month: 30.4 }; // days in a period, for the averages
  const DAY = 864e5;
  const DEFAULTS = {
    dateFmt: 'dmy2', // how dates read: DD-MMM-YY by default (shared/std-kit.js), "classic" = the old 16 Dec 2026
    eyebrow: 'Campaign', title: '', showTitle: true,
    campaignStart: '', // yyyy-mm-dd
    startParam: '', // or: the name of a Tableau date parameter that holds the start
    beforeMode: 'all', // all (all the data before the start) | same (as many days as After) | 30 | 90 | 180 | 270 | 365 (days)
    splitAtStart: true, // Week / Month: the week or month the campaign starts in is split into a before bar and an after bar
    btnBefore: true,
    viewerDate: false, // viewers can change the campaign date on the chart (for themselves, this session)
    showTotal: true, // a number: the campaign period total of the measure (start to the latest date)
    skipToday: true, // today's date is not complete yet: leave it out of the averages
    nowDays: 14, showChange: true, showNow: true, showLegend: true,
    chartType: 'bar', grain: 'week', weekStart: 0, grains: ['day', 'week', 'month'],
    btnGrain: true, btnType: true, btnMeasure: true,
    startMeasure: '', names: {},
    beforeColor: '#a9b0bd', afterColor: '#3156d3', campColor: '#e0782f', upColor: '#14804a', downColor: '#c8372d',
    // bar rounding: the shared standard (shared/bar-style.js)
    roundWhere: 'top', cornerRadius: 5, barWidth: 66, lineSmooth: true, labelMode: 'key', gridlines: true, showYAxis: true, showAvgLines: true,
    fontFamily: 'system', titleSize: 15, bigSize: 30, bigWeight: '300', axisSize: 11,
    background: 'transparent', bgColor: '#ffffff'
  };

  let cfg = { ...DEFAULTS };
  let worksheet = null; let model = null; let lastData = null;
  let view = {}; // this session: grain, type, measure
  let paramStart = null; // the start from a Tableau parameter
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
    try { (await worksheet.getParametersAsync()).forEach((p) => p.addEventListener(tableau.TableauEventType.ParameterChanged, async () => { await readParam(); render(); refresh(); })); } catch (e) { /* none */ }
    try { tableau.extensions.settings.addEventListener(tableau.TableauEventType.SettingsChanged, settingsChanged); } catch (e) { /* n/a */ }
    // never redraw while the mouse button is down: the first click on the zone makes Tableau resize it by a pixel,
    // and a redraw between press and release turned that click into a click on empty space (which clears the selection)
    const resized = () => { if (model && (document.body.clientWidth !== drawn.w || document.body.clientHeight !== drawn.h)) { if (pressing) redrawAfterPress = true; else render(); } };
    const ro = new ResizeObserver(debounce(resized, 60));
    ro.observe(document.body);
    // a bar is picked on release, by its data (not the element): it still works if the chart was redrawn meanwhile
    $('chart').addEventListener('pointerdown', (e) => { if (e.button !== 0) return; pressing = true; const n = e.target.closest('[data-pick]'); pressKeys = n ? n.getAttribute('data-pick') : null; });
    document.addEventListener('pointerup', (e) => {
      if (e.button !== 0 || !pressing) return;
      pressing = false;
      const under = document.elementFromPoint(e.clientX, e.clientY); const n = under && under.closest('[data-pick]');
      const keys = n ? n.getAttribute('data-pick') : null;
      if (pressKeys && keys === pressKeys) { pickedAt = Date.now(); select(keys.split('\u001e'), e); }
      pressKeys = null;
      if (redrawAfterPress) { redrawAfterPress = false; setTimeout(resized, 0); }
    });
    $('controls').addEventListener('click', onControl);
    $('controls').addEventListener('change', onControl);
    document.addEventListener('click', (e) => { if (Date.now() - pickedAt < 500) return; if (selected && !e.target.closest('[data-pick], .ci-controls')) { selected = null; sendSelection(); paintSelection(); } });
    // Tableau Server draws a blue focus border while the extension has the keyboard focus: hand it back after a click
    document.addEventListener('pointerup', (ev) => setTimeout(() => {
      if (ev.button !== 0 || document.querySelector('.ext-menu')) return;
      const a = document.activeElement; if (a && a.matches && a.matches('input, select, textarea')) return;
      try { window.parent.focus(); } catch (e) { /* not allowed here */ }
    }, 0));
    ExtMenu.attach(() => { hideTooltip(); return [ExtMenu.authoring() && { label: 'Format Extension…', icon: 'format', action: openFormatDialog }]; });
    await readParam();
    load();
  }
  async function readParam () {
    paramStart = null;
    if (!cfg.startParam) return;
    try {
      const ps = await worksheet.getParametersAsync(); const p = ps.find((x) => x.name === cfg.startParam);
      if (p && p.currentValue) paramStart = parseDate(p.currentValue);
    } catch (e) { /* none */ }
  }
  const VIEW_OF = { grain: 'grain', chartType: 'type', startMeasure: 'measure', beforeMode: 'before', campaignStart: 'start' };
  async function settingsChanged () {
    const before = { ...cfg };
    loadSettings();
    let dropped = false;
    for (const k in VIEW_OF) if (before[k] !== cfg[k] && view[VIEW_OF[k]] !== undefined) { delete view[VIEW_OF[k]]; dropped = true; }
    if (dropped) saveView();
    if (before.startParam !== cfg.startParam) await readParam();
    render();
  }
  const viewKey = () => 'campaignimpact.view.' + (worksheet && worksheet.name) + '.' + location.pathname;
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

  // ================================================================ model: one value per day and measure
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
    const dF = enc.date && enc.date[0]; const mF = enc.measures || [];
    if (!dF || !mF.length) return { empty: true, need: [!dF && 'a <b>Date</b> (DAY level)', !mF.length && 'a measure onto <b>Measures</b> (e.g. SUM(Transfer Amount))'].filter(Boolean) };
    if (!rows.length) return { empty: true, noData: true };
    const names = columns.map((c) => c.fieldName);
    const taken = new Set();
    const key = (f) => { if (!f) return null; const k = resolve(f.name, names.filter((n) => !taken.has(n))) || resolve(f.name, names); if (k) taken.add(k); return k; };
    const dK = key(dF);
    const ms = mF.map((f) => ({ f, k: key(f) })).filter((x) => x.k).map((x) => ({ id: x.k, raw: (/^(CNTD|COUNTD)\(/i.test(x.k) ? 'Unique ' : /^(CNT|COUNT)\(/i.test(x.k) ? 'Count of ' : '') + cleanName(x.k).trim(), distinct: /^(CNTD|COUNTD)\(/i.test(x.f.name), sample: null }));
    const byDay = new Map();
    rows.forEach((r) => {
      const t = parseDate(r[dK]); if (t === null) return;
      if (!byDay.has(t)) byDay.set(t, { t, v: ms.map(() => 0), tuples: [], rowKeys: [] });
      const d = byDay.get(t);
      ms.forEach((m, j) => { const dv = r[m.id]; const v = toNumber(dv); if (v === null) return; d.v[j] += v; if (dv.formattedValue && (!m.sample || Math.abs(v) > Math.abs(m.sample.y))) m.sample = { text: dv.formattedValue, y: v }; });
      d.tuples.push(...(r.__tupleIds || [r.__tupleId])); d.rowKeys.push(String(r[dK].value));
    });
    if (!byDay.size) return { empty: true, notDate: true };
    const days = [...byDay.values()].sort((a, b) => a.t - b.t);
    ms.forEach((m) => { m.unit = detectUnit(m.sample && m.sample.text, m.sample && m.sample.y); });
    const ts = days.map((d) => d.t); const dd = (t) => new Date(t);
    let native = 'day';
    if (ts.every((t) => dd(t).getUTCDate() === 1) && ts.length > 1) native = 'month';
    else if (hasGap(ts, 6.5) && new Set(ts.map((t) => dd(t).getUTCDay())).size === 1) native = 'week';
    return { days, measures: ms, native, lo: ts[0], hi: ts[ts.length - 1] };
  }
  function hasGap (ts, days) { for (let i = 1; i < ts.length; i++) if ((ts[i] - ts[i - 1]) / DAY < days) return false; return ts.length > 1; }
  const mName = (m) => (cfg.names && cfg.names[m.id]) || m.raw;
  function measure () { const ms = model.measures; return ms.find((m) => m.id === view.measure) || ms.find((m) => m.id === cfg.startMeasure) || ms[0]; }
  function grainsOffered (m) {
    const min = GRAINS.indexOf(model.native);
    return GRAINS.filter((g, i) => i >= min && (cfg.grains || GRAINS).includes(g) && (!m.distinct || g === model.native));
  }
  function currentGrain (m) { const o = grainsOffered(m); const want = view.grain || cfg.grain; return o.includes(want) ? want : (o.find((g) => GRAINS.indexOf(g) >= GRAINS.indexOf(want)) || o[o.length - 1] || model.native); }
  const vType = () => view.type || cfg.chartType;
  function campaignStart () { if (cfg.startParam && paramStart !== null) return paramStart; if (!authoring() && view.start) return parseIso(view.start); return parseIso(cfg.campaignStart); }
  function periodStart (t, g) {
    const d = new Date(t);
    if (g === 'month') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    if (g === 'week') { const back = (d.getUTCDay() - (+cfg.weekStart || 0) + 7) % 7; return t - back * DAY; }
    return t;
  }
  function periodEnd (t, g) { const s = periodStart(t, g); const d = new Date(s); if (g === 'month') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - DAY; if (g === 'week') return s + 6 * DAY; return s; }
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtD = (t) => { if (cfg.dateFmt !== 'classic') return StdKit.dayText(t, cfg.dateFmt || 'dmy2'); const d = new Date(t); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
  const fmtDY = (t) => { if (cfg.dateFmt !== 'classic') return StdKit.dayText(t, cfg.dateFmt || 'dmy2'); const d = new Date(t); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

  // ---------------------------------------------------------------- the numbers
  function sumBetween (j, from, to) { let s = 0; model.days.forEach((d) => { if (d.t >= from && d.t <= to) s += d.v[j]; }); return s; }
  function todayUTC () { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }
  // the last complete day: today (still loading) is left out of the averages
  const lastFull = () => (cfg.skipToday && model.hi >= todayUTC() && model.native === 'day' ? model.hi - DAY : model.hi);
  function compute (m, S) {
    const j = model.measures.indexOf(m); const hi = lastFull(); const lo = model.lo;
    const out = { S, todayOut: hi < model.hi };
    if (S > hi) { out.notYet = true; return out; }
    const afterDays = Math.round((hi - S) / DAY) + 1;
    const mode = String(view.before || cfg.beforeMode || 'all');
    const want = mode === 'same' ? afterDays : mode === 'all' ? Infinity : +mode || afterDays;
    const bFrom = Math.max(lo, want === Infinity ? lo : S - want * DAY); const bDays = Math.round((S - bFrom) / DAY);
    out.after = { from: S, to: hi, days: afterDays, perDay: sumBetween(j, S, hi) / afterDays, total: sumBetween(j, S, hi) };
    out.before = bDays > 0 ? { from: bFrom, to: S - DAY, days: bDays, perDay: sumBetween(j, bFrom, S - DAY) / bDays, total: sumBetween(j, bFrom, S - DAY), short: want !== Infinity && bDays < want } : null;
    out.change = out.before && out.before.perDay ? out.after.perDay / out.before.perDay - 1 : null;
    const n = Math.max(1, Math.min(+cfg.nowDays || 14, afterDays, bDays || afterDays));
    out.nowN = n;
    out.now = sumBetween(j, hi - (n - 1) * DAY, hi) / n;
    out.just = bDays > 0 ? sumBetween(j, Math.max(lo, S - n * DAY), S - DAY) / Math.min(n, bDays) : null;
    out.nowChange = out.just ? out.now / out.just - 1 : null;
    return out;
  }
  function periods (m, g, C) {
    const j = model.measures.indexOf(m);
    const from = C.before ? C.before.from : C.S; const map = new Map();
    const split = cfg.splitAtStart && g !== 'day' && periodStart(C.S, g) < C.S;
    model.days.forEach((d, i) => {
      if (d.t < periodStart(from, g)) return;
      let k = periodStart(d.t, g);
      // the period the campaign starts in: its days from the start on become their own (after) bar
      if (split && k < C.S && d.t >= C.S) k = C.S;
      if (!map.has(k)) map.set(k, { t: k, v: 0, idx: [] });
      const p = map.get(k); p.v += d.v[j]; p.idx.push(i);
    });
    const list = [...map.values()].sort((a, b) => a.t - b.t);
    list.forEach((p) => {
      const cut = split && periodStart(p.t, g) === periodStart(C.S, g); // one of the two halves of the split period
      const e = cut && p.t < C.S ? C.S - DAY : periodEnd(p.t, g);
      p.e = e; p.split = cut;
      p.zone = e < C.S ? 'before' : p.t >= C.S ? 'after' : 'mixed';
      p.partial = e > lastFull() || p.t < from || p.zone === 'mixed' || cut;
      const lastDay = Math.min(e, model.hi);
      if (cut) {
        // e.g. "1–2 Dec" (before the start) and "3–7 Dec" (from the start)
        p.label = p.t === lastDay ? fmtD(p.t) : `${new Date(p.t).getUTCDate()}–${fmtD(lastDay)}`;
        p.full = `${fmtDY(p.t)} – ${fmtDY(lastDay)} (${g === 'month' ? MON[new Date(p.t).getUTCMonth()] : 'week of ' + fmtD(periodStart(p.t, g))}, ${p.t < C.S ? 'before' : 'from'} the start)`;
      } else {
        p.label = g === 'month' ? `${MON[new Date(p.t).getUTCMonth()]} ${String(new Date(p.t).getUTCFullYear()).slice(2)}` : fmtD(p.t);
        p.full = g === 'month' ? p.label : g === 'week' ? 'Week of ' + fmtDY(p.t) : fmtDY(p.t);
      }
    });
    return list;
  }

  // ================================================================ render
  let drawn = { w: 0, h: 0 }; let P = null; let CUR = null;
  function render () { renderCore(); try { SF.draw(); } catch (er) { console.warn(er); } }
  function renderCore () {
    hideTooltip(); applyStyle();
    $('chart').innerHTML = ''; $('kpis').innerHTML = ''; $('legend').innerHTML = ''; $('note').textContent = ''; $('empty').hidden = true;
    if (!model) return;
    try { renderInner(); } catch (e) { console.error(e); $('chart').innerHTML = ''; showEmpty('<b>Could not draw the chart.</b><br>' + esc(e.message || String(e))); }
    drawn = { w: document.body.clientWidth, h: document.body.clientHeight };
    paintSelection();
  }
  function renderInner () {
    $('eyebrow').textContent = cfg.eyebrow || '';
    if (model.error) { chrome(null); return showEmpty('<b>Something went wrong.</b><br>' + esc(model.error)); }
    if (model.empty) { chrome(null); return showEmpty(model.noData ? '<b>No data</b> for the current filters.' : model.notDate ? 'The <b>Date</b> must be a real date (exact date or DAY(date)).' : `Drag ${model.need.join(' and ')} onto the Marks card.`); }
    const m = measure(); const S = campaignStart();
    chrome(m, S);
    if (S === null) return showEmpty(cfg.startParam ? `The parameter <b>${esc(cfg.startParam)}</b> has no date.` : '<b>Set the campaign start date</b><br><span style="color:var(--ink-3)">Format Extension → Campaign (or pick a Tableau date parameter).</span>');
    const C = compute(m, S);
    if (C.notYet) return showEmpty(S <= model.hi ? `The campaign started today (<b>${esc(fmtDY(S))}</b>): there is no complete day after it yet.` : `The campaign starts on <b>${esc(fmtDY(S))}</b>, after the latest date in the data (${esc(fmtDY(model.hi))}).`);
    const g = currentGrain(m);
    CUR = { m, g, C };
    drawKpis(m, g, C);
    P = periods(m, g, C);
    const notes = [];
    if (C.todayOut) notes.push(`${fmtD(model.hi)} (today) is not complete yet: left out of the averages.`);
    if (!C.before) notes.push('No data before the campaign start: nothing to compare with.');
    else if (C.before.short) notes.push(`Before covers only ${C.before.days} days (the data starts ${fmtDY(model.lo)}); it is compared per day, so the numbers stay fair.`);
    if (m.distinct && GRAINS.indexOf(model.native) === 0) notes.push(`${mName(m)} is a distinct count: shown by day only (it can't be added into weeks or months).`);
    if (g !== 'day' && !P.some((p) => p.zone === 'after' && !p.partial)) notes.push(`No complete ${g} after the start yet: the after average line shows once one is complete (see Day).`);
    $('note').textContent = notes.join(' ');
    // legend (before the chart measures its height)
    if (cfg.showLegend) {
      const it = [[cfg.beforeColor, 'Before', 1], [cfg.afterColor, 'After', 1]];
      if (cfg.showAvgLines) it.push(['#565a63', 'Before average'], [cfg.upColor, 'After average']);
      it.push([cfg.campColor, 'Campaign start']);
      $('legend').innerHTML = it.map(([c, t, b]) => `<span><i class="${b ? 'box' : ''}" style="background:${esc(c)}"></i>${esc(t)}</span>`).join('') + (P.some((p) => p.partial) ? '<span class="muted">Lighter = not complete yet, or split by the start</span>' : '');
    }
    const box = $('chart'); const W = box.clientWidth; const H = box.clientHeight;
    if (W < 80 || H < 50 || !P.length) return;
    draw(box, W, H, m, g, C);
  }
  const I = {
    bar: '<svg viewBox="0 0 14 14"><rect x="1" y="6" width="3" height="7" fill="currentColor"/><rect x="5.5" y="2" width="3" height="11" fill="currentColor"/><rect x="10" y="4" width="3" height="9" fill="currentColor"/></svg>',
    line: '<svg viewBox="0 0 14 14"><path d="M1 11 L5 6 L8 8 L13 2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
  };
  function chrome (m, S) {
    $('title').textContent = cfg.showTitle ? (cfg.title || (m ? mName(m) + (CUR && CUR.g ? '' : '') : '')) : '';
    if (!m) { $('controls').innerHTML = ''; return; }
    const g = currentGrain(m);
    $('title').textContent = cfg.showTitle ? (cfg.title || mName(m)) + ' per ' + g : '';
    let html = '';
    if (S !== null && S !== undefined) {
      const edit = (authoring() || cfg.viewerDate) && !cfg.startParam;
      const bm = String(view.before || cfg.beforeMode || 'all');
      const opts = [['all', 'all data before'], ['same', 'same length as after'], ['30', 'last 30 days'], ['90', 'last 90 days'], ['180', 'last 6 months'], ['270', 'last 9 months'], ['365', 'last 12 months']];
      html += `<span class="ci-camp" title="${cfg.startParam ? 'From the parameter ' + esc(cfg.startParam) : 'Set in Format Extension'}"><i></i>Campaign ${edit ? `<input type="date" id="campIn" value="${isoDay(S)}">` : esc(fmtDY(S))}${cfg.btnBefore ? `<small>vs</small><select id="beforeSel" title="Before = ">${opts.map(([v, t]) => `<option value="${v}" ${v === bm ? 'selected' : ''}>${t}</option>`).join('')}</select>` : ''}</span>`;
    }
    if (cfg.btnMeasure && model.measures.length > 1) html += `<span class="ci-seg" data-ctl="measure">${model.measures.map((x) => `<button type="button" data-v="${esc(x.id)}" class="${x === m ? 'on' : ''}">${esc(mName(x))}</button>`).join('')}</span>`;
    const gs = grainsOffered(m);
    if (cfg.btnGrain && gs.length > 1) html += `<span class="ci-seg" data-ctl="grain">${gs.map((x) => `<button type="button" data-v="${x}" class="${x === g ? 'on' : ''}">${GRAIN_NAME[x]}</button>`).join('')}</span>`;
    if (cfg.btnType) html += `<span class="ci-seg" data-ctl="type">${[['bar', 'Bars'], ['line', 'Line']].map(([v, t]) => `<button type="button" data-v="${v}" class="${v === vType() ? 'on' : ''}" title="${t}" aria-label="${t}">${I[v]}</button>`).join('')}</span>`;
    $('controls').innerHTML = html;
  }
  function onControl (e) {
    if (e.type === 'change' && e.target.id === 'campIn') { // editing the dashboard: set the start right on the chart
      const t = parseIso(e.target.value); if (t === null) return;
      if (!authoring()) { view.start = isoDay(t); saveView(); render(); return; } // a viewer: for them only, this session
      cfg = { ...cfg, campaignStart: isoDay(t) };
      try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (er) { /* n/a */ }
      render(); return;
    }
    if (e.type === 'change' && e.target.id === 'beforeSel') { view.before = e.target.value; saveView(); saveStartView(); render(); return; }
    if (e.type !== 'click') return;
    const b = e.target.closest('[data-v]'); const g = e.target.closest('[data-ctl]'); if (!b || !g) return;
    view[g.dataset.ctl] = b.dataset.v; saveView(); saveStartView();
    selected = null; sendSelection();
    render();
  }
  const signedPct = (g) => (g === null || !Number.isFinite(g) ? '–' : `${g >= 0 ? '▲' : '▼'} ${Math.abs(g * 100).toFixed(1)}%`);
  const cls = (g) => (g === null || !Number.isFinite(g) ? '' : g >= 0 ? 'up' : 'down');
  function drawKpis (m, g, C) {
    const u = m.unit;
    const cells = [];
    // averages per day: real numbers at any Day / Week / Month (a "per month" from a few days would be a projection)
    cells.push(`<div><span>Before · average per day</span><b>${C.before ? esc(fmtNum(C.before.perDay, u)) : '–'}</b><small>${C.before ? `${esc(fmtD(C.before.from))} – ${esc(fmtD(C.before.to))} · ${C.before.days} days · total ${esc(fmtNum(C.before.total, u))}` : 'no data before the start'}</small></div>`);
    cells.push(`<div><span>After · average per day</span><b>${esc(fmtNum(C.after.perDay, u))}</b><small>${esc(fmtD(C.after.from))} – ${esc(fmtD(C.after.to))} · ${C.after.days} day${C.after.days === 1 ? '' : 's'} · total ${esc(fmtNum(C.after.total, u))}</small></div>`);
    if (cfg.showTotal) {
      // the campaign period total: from the start to the latest date (today too, as far as it has come in)
      const j = model.measures.indexOf(m); const tot = sumBetween(j, C.S, model.hi); const days = Math.round((model.hi - C.S) / DAY) + 1;
      cells.push(m.distinct
        ? `<div><span>Campaign period · total</span><b>–</b><small>${esc(mName(m))} is a unique count: daily counts don't add up into a total</small></div>`
        : `<div><span>Campaign period · total</span><b>${esc(fmtNum(tot, u))}</b><small>${esc(fmtD(C.S))} – ${esc(fmtD(model.hi))} · ${days} day${days === 1 ? '' : 's'}${C.todayOut ? ' · today so far' : ''}</small></div>`);
    }
    if (cfg.showChange) cells.push(`<div><span>Change</span><b class="${cls(C.change)}">${signedPct(C.change)}</b><small>after vs before</small></div>`);
    if (cfg.showNow) cells.push(`<div><span>Now vs just before</span><b class="${cls(C.nowChange)}">${signedPct(C.nowChange)}</b><small>last ${C.nowN} days vs the ${C.nowN} days before the start</small></div>`);
    const box = $('kpis'); box.innerHTML = cells.join('');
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
  function lighten (hex, t) { const c = String(hex).replace('#', ''); if (c.length < 6) return hex; const ch = (k) => Math.round(parseInt(c.slice(k, k + 2), 16) + (255 - parseInt(c.slice(k, k + 2), 16)) * t).toString(16).padStart(2, '0'); return '#' + ch(0) + ch(2) + ch(4); }
  function draw (box, W, H, m, g, C) {
    const u = m.unit; const ax = +cfg.axisSize || 11; const n = P.length; const type = vType();
    const fullAvg = (zone) => { const v = P.filter((p) => p.zone === zone && !p.partial).map((p) => p.v); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const bAvg = g === 'day' ? (C.before ? C.before.perDay : null) : fullAvg('before');
    const aAvg = g === 'day' ? C.after.perDay : fullAvg('after');
    const hiV = Math.max(...P.map((p) => p.v), bAvg || 0, aAvg || 0) * 1.1;
    const ticks = niceTicks(0, hiV, Math.max(2, Math.min(5, Math.floor(H / 55))));
    const tStep = ticks[1] - ticks[0]; const yMax = ticks[ticks.length - 1];
    const fmtY = (v) => axisNum(v, tStep, u);
    const L = cfg.showYAxis ? Math.max(...ticks.map((t) => tw(fmtY(t), ax))) + 10 : 4; const R = 8; const T = 16; const B = ax + 12;
    const iw = W - L - R; const ih = H - T - B; const step = iw / n;
    const cx = (i) => L + step * i + step / 2; const y = (v) => T + ih - (v / yMax) * ih;
    const svg = el('svg', { width: W, height: H, class: 'ci-svg' }, box);
    ticks.forEach((t) => {
      if (cfg.gridlines) el('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: 'ci-grid' }, svg);
      if (cfg.showYAxis) el('text', { x: L - 6, y: y(t) + ax / 3, 'text-anchor': 'end', 'font-size': ax, class: 'ci-axis' }, svg, fmtY(t));
    });
    const maxLw = Math.max(...P.map((p) => tw(p.label, ax))) + 12; const every = Math.max(1, Math.ceil(maxLw / step)); let lastRight = -1e9;
    P.forEach((p, i) => { if (i % every) return; const w = tw(p.label, ax); const left = cx(i) - w / 2; if (left < lastRight + 6 || left + w > W) return; lastRight = left + w; el('text', { x: cx(i), y: H - 6, 'text-anchor': 'middle', 'font-size': ax, class: 'ci-axis' }, svg, p.label); });
    const colOf = (p) => { const base = p.zone === 'after' ? cfg.afterColor : p.zone === 'before' ? cfg.beforeColor : lighten(cfg.afterColor, 0.55); return p.partial && p.zone !== 'mixed' ? lighten(base, 0.5) : base; };
    // value labels on key points (first, highest, lowest, last), or all
    const keyIdx = (() => { if (cfg.labelMode === 'all') return null; if (cfg.labelMode === 'none') return new Set(); const ok = P.map((p, i) => [p.v, i]); let a = ok[0]; let b = ok[0]; ok.forEach((q) => { if (q[0] > a[0]) a = q; if (q[0] < b[0]) b = q; }); return new Set([0, n - 1, a[1], b[1]]); })();
    const lab = (i, yy) => { if (keyIdx && !keyIdx.has(i)) return; const t = compactNum(P[i].v, u); if (tw(t, 11, 600) > step * (type === 'line' ? 2.2 : 1.05)) return; el('text', { x: cx(i), y: yy - 6, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: '#101114', class: 'ci-lab', 'pointer-events': 'none' }, svg, t); };
    if (type === 'bar') {
      const bw = Math.max(1, step * Math.min(0.92, Math.max(0.2, (+cfg.barWidth || 66) / 100)));
      P.forEach((p, i) => {
        const x0 = cx(i) - bw / 2; const top = y(Math.max(0, p.v)); const h = Math.max(0.5, y(Math.min(0, p.v)) - top);
        const node = el('path', { d: BarStyle.path(x0, top, bw, h, cfg, { negative: p.v < 0 }), fill: colOf(p), class: 'ci-mark' }, svg);
        pick(node, p); hover(node, i);
        lab(i, top);
      });
    } else {
      const pts = P.map((p, i) => [cx(i), y(p.v)]);
      const ci = P.findIndex((p) => p.zone !== 'before');
      const gid = 'cig' + Math.random().toString(36).slice(2, 7);
      const lg = el('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, el('defs', {}, svg));
      el('stop', { offset: 0, 'stop-color': cfg.afterColor, 'stop-opacity': 0.2 }, lg); el('stop', { offset: 1, 'stop-color': cfg.afterColor, 'stop-opacity': 0 }, lg);
      const a0 = Math.max(0, ci < 0 ? n - 1 : ci);
      if (ci >= 0) el('path', { d: curve(pts.slice(a0)) + ` L${pts[n - 1][0]},${y(0)} L${pts[a0][0]},${y(0)} Z`, fill: `url(#${gid})` }, svg);
      if (ci !== 0) el('path', { d: curve(pts.slice(0, ci < 0 ? n : ci + 1)), fill: 'none', stroke: cfg.beforeColor, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, svg);
      if (ci >= 0) el('path', { d: curve(pts.slice(a0)), fill: 'none', stroke: cfg.afterColor, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }, svg);
      const lp = pts[n - 1]; el('circle', { cx: lp[0], cy: lp[1], r: 9, fill: cfg.afterColor, opacity: 0.15 }, svg); el('circle', { cx: lp[0], cy: lp[1], r: 4.5, fill: '#fff', stroke: cfg.afterColor, 'stroke-width': 2.4 }, svg);
      P.forEach((p, i) => { lab(i, pts[i][1] - 4); const hit = el('rect', { x: cx(i) - step / 2, y: T, width: step, height: ih, fill: 'transparent', class: 'ci-hit' }, svg); pick(hit, p); hover(hit, i); });
    }
    // the campaign line, at its day within the period
    const ciP = P.findIndex((p) => p.e >= C.S);
    const xCamp = ciP < 0 ? W - R : L + step * ciP + step * Math.min(1, Math.max(0, (C.S - P[ciP].t) / ((P[ciP].e - P[ciP].t) + DAY)));
    if (cfg.showAvgLines) {
      if (bAvg !== null) { el('line', { x1: L, x2: xCamp, y1: y(bAvg), y2: y(bAvg), stroke: '#565a63', 'stroke-dasharray': '5 4', 'pointer-events': 'none' }, svg); const t = 'before avg ' + compactNum(bAvg, u); if (xCamp - L > tw(t, 11) + 8) el('text', { x: L + 4, y: y(bAvg) - 6, 'font-size': 11, fill: '#565a63', 'pointer-events': 'none' }, svg, t); }
      if (aAvg !== null) el('line', { x1: xCamp, x2: W - R, y1: y(aAvg), y2: y(aAvg), stroke: cfg.upColor, 'stroke-width': 2, 'pointer-events': 'none' }, svg);
      const t2 = 'after avg ' + compactNum(aAvg, u) + (C.change !== null ? ' · ' + signedPct(C.change) : '');
      if (aAvg !== null && W - R - xCamp > tw(t2, 11, 700) + 8) el('text', { x: W - R - 4, y: y(aAvg) - 7, 'text-anchor': 'end', 'font-size': 11, 'font-weight': 700, fill: cfg.upColor, 'pointer-events': 'none' }, svg, t2);
    }
    el('line', { x1: xCamp, x2: xCamp, y1: T - 6, y2: T + ih, stroke: cfg.campColor, 'stroke-width': 2, 'pointer-events': 'none' }, svg);
    const ct = 'Campaign ' + fmtD(C.S); const cw = tw(ct, 11, 700);
    el('text', { x: xCamp + cw + 10 > W ? xCamp - 5 : xCamp + 5, y: T + 4, 'text-anchor': xCamp + cw + 10 > W ? 'end' : 'start', 'font-size': 11, 'font-weight': 700, fill: cfg.campColor, 'pointer-events': 'none' }, svg, ct);
    function hover (node, i) {
      node.addEventListener('mousemove', (e) => showTip(e, i, m, bAvg));
      node.addEventListener('mouseleave', hideTooltip);
    }
  }
  function curve (pts) {
    const n = pts.length; if (!n) return '';
    if (!cfg.lineSmooth || n < 3) return 'M' + pts.map((q) => q.join(',')).join(' L');
    const dx = []; const sl = [];
    for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1][0] - pts[i][0]); sl.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1)); }
    const mm = [sl[0]];
    for (let i = 1; i < n - 1; i++) mm.push(sl[i - 1] * sl[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / sl[i - 1] + (dx[i] + 2 * dx[i - 1]) / sl[i]));
    mm.push(sl[n - 2]);
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < n - 1; i++) { const h = dx[i] / 3; d += ` C${pts[i][0] + h},${pts[i][1] + mm[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - mm[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`; }
    return d;
  }
  function showTip (e, i, m, bAvg) {
    const p = P[i]; const g = bAvg ? p.v / bAvg - 1 : null; // bAvg: the before line of this view
    let html = `<div class="ci-tt-head">${esc(p.full)}</div><div class="ci-tt-row"><span>${esc(mName(m))}</span><b>${esc(fmtNum(p.v, m.unit))}</b></div>`;
    if (g !== null && !p.partial) html += `<div class="ci-tt-row"><span>vs before average</span><b>${signedPct(g)}</b></div>`;
    html += `<div class="ci-tt-row"><span>${p.zone === 'mixed' ? 'Before and after the start' : p.zone === 'after' ? 'After the start' : 'Before the start'}</span><b>${p.split ? 'part of the ' + (CUR.g === 'month' ? 'month' : 'week') : p.partial && p.zone !== 'mixed' ? 'not complete' : ''}</b></div>`;
    const tt = $('tooltip'); tt.innerHTML = html; tt.hidden = false;
    const r = tt.getBoundingClientRect(); let x = e.clientX + 14; let yy = e.clientY + 14;
    if (x + r.width > innerWidth - 4) x = e.clientX - r.width - 14;
    if (yy + r.height > innerHeight - 4) yy = Math.max(4, e.clientY - r.height - 14);
    tt.style.left = Math.max(4, x) + 'px'; tt.style.top = yy + 'px';
  }

  // ================================================================ click to filter the dashboard (the rows of a period)
  let pressing = false; let pressKeys = null; let redrawAfterPress = false; let pickedAt = 0;
  let selected = null; let liveModel = null; let sentKeys = new Set(); let selecting = Promise.resolve(); let selPending = null; let awaitingFull = 0;
  const allKeys = (mm) => { const out = []; mm.days.forEach((d) => out.push(...d.rowKeys)); return out; };
  function pick (node, p) {
    const keys = [].concat(...p.idx.map((i) => model.days[i].rowKeys));
    node.setAttribute('data-pick', keys.join('\u001e')); // picked on release (see init)
  }
  function select (keys, e) {
    if (!keys.length) return;
    const ks = new Set(keys); const same = selected && selected.size === ks.size && keys.every((k) => selected.has(k));
    if ((e.ctrlKey || e.metaKey) && selected) { const next = new Set(selected); const allIn = keys.every((k) => next.has(k)); keys.forEach((k) => (allIn ? next.delete(k) : next.add(k))); selected = next.size ? next : null; } else selected = same ? null : ks;
    hideTooltip(); paintSelection(); sendSelection({ pageX: e.pageX, pageY: e.pageY });
  }
  function paintSelection () {
    const box = $('chart'); if (!box) return; box.classList.toggle('has-sel', !!selected);
    box.querySelectorAll('[data-pick]').forEach((nd) => { const ks = nd.getAttribute('data-pick').split('\u001e'); nd.classList.toggle('picked', !!selected && ks.length > 0 && ks.every((k) => selected.has(k))); });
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
    u = u || {}; if (!Number.isFinite(v)) return '–';
    if (u.pct) return (v * 100).toFixed(1) + '%';
    const n = Math.abs(v); const s = v < 0 ? '−' : '';
    return s + (u.prefix || '') + (n >= 1e9 ? nf(n >= 1e10 ? 1 : 2).format(n / 1e9) + 'B' : n >= 1e6 ? nf(n >= 1e8 ? 0 : n >= 1e7 ? 1 : 2).format(n / 1e6) + 'M' : n >= 1e3 ? nf(n >= 1e5 ? 0 : 1).format(n / 1e3) + 'K' : nf(n % 1 && n < 10 ? 1 : 0).format(n));
  }
  const fmtNum = (v, u) => compactNum(v, u);
  function axisNum (v, step, u) {
    u = u || {}; if (u.pct) return (v * 100).toFixed(0) + '%';
    const n = Math.abs(v); const s = v < 0 ? '−' : '';
    const p = (div, suf) => { const st = step / div; return s + nf(st >= 1 ? 0 : st >= 0.1 ? 1 : 2).format(n / div) + suf; };
    return n >= 1e9 || step >= 1e9 ? p(1e9, 'B') : n >= 1e6 || step >= 1e6 ? p(1e6, 'M') : n >= 1e3 || step >= 1e3 ? p(1e3, 'K') : nf(0).format(v);
  }

  // ================================================================ chrome + settings
  const authoring = () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (e) { return false; } };
  function saveStartView () {
    if (!authoring()) return;
    const next = { ...cfg };
    if (view.grain) next.grain = view.grain;
    if (view.type) next.chartType = view.type;
    if (view.measure) next.startMeasure = view.measure;
    if (view.before) next.beforeMode = view.before;
    try { cfg = next; tableau.extensions.settings.set('config', JSON.stringify(next)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (e) { /* n/a */ }
  }
  function applyStyle () {
    const r = document.documentElement.style;
    r.setProperty('--surface', cfg.background === 'white' ? '#ffffff' : cfg.background === 'custom' ? (cfg.bgColor || '#ffffff') : 'transparent');
    r.setProperty('--font', font()); r.setProperty('--title-size', (+cfg.titleSize || 15) + 'px');
    r.setProperty('--big-size', (+cfg.bigSize || 30) + 'px'); r.setProperty('--big-weight', cfg.bigWeight || '300');
    r.setProperty('--before', cfg.beforeColor); r.setProperty('--after', cfg.afterColor); r.setProperty('--camp', cfg.campColor);
    r.setProperty('--up', cfg.upColor); r.setProperty('--down', cfg.downColor);
  }
  function hideTooltip () { const t = $('tooltip'); if (t) t.hidden = true; }
  function showEmpty (html) { const e = $('empty'); e.innerHTML = `<div>${html}</div>`; e.hidden = false; }
  function loadSettings () {
    let saved = {};
    try { const raw = tableau.extensions.settings.get('config'); if (raw) saved = JSON.parse(raw); } catch (e) { /* none */ }
    cfg = { ...DEFAULTS, ...saved };
    cfg.names = cfg.names && typeof cfg.names === 'object' ? cfg.names : {};
    cfg.grains = Array.isArray(cfg.grains) ? cfg.grains : GRAINS.slice();
  }
  async function openFormatDialog () {
    const url = new URL('format.html' + window.location.search, window.location.href).href;
    let params = [];
    try { params = (await worksheet.getParametersAsync()).filter((p) => /date/i.test(String(p.dataType))).map((p) => p.name); } catch (e) { /* none */ }
    const c2 = { params, measures: model && model.measures ? model.measures.map((m) => ({ id: m.id, raw: m.raw })) : [], lo: model && model.lo ? isoDay(model.lo) : '', hi: model && model.hi ? isoDay(model.hi) : '' };
    try { await tableau.extensions.ui.displayDialogAsync(url, JSON.stringify({ ctx: c2, defaults: DEFAULTS }), { width: 520, height: 700 }); } catch (e) { if (!(tableau.ErrorCodes && e.errorCode === tableau.ErrorCodes.DialogClosedByUser)) console.error(e); }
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
