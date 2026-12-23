/* Flow Funnel – Tableau Viz Extension
 * A branching funnel: the rows are split by the dimensions on the Steps shelf, one after the other
 * (All customers → Sanabil account / none → Funded / Not funded → balance bracket …).
 *  - a step with only one value under a box is skipped there (so a branch stops by itself)
 *  - in Format a step can apply only under chosen values of an earlier step (e.g. Account type only under Not funded)
 * Views: funnel with exits · flow (ribbons) · decomposition tree · tree table. Values: any measure on Values
 * (buttons switch), % of the step before or % of all. Snapshot date: one date at a time (latest first).
 */
/* global tableau, ExtMenu, StdKit */
'use strict';

(function () {
  const PALETTE = ['#3156d3', '#1a7f5c', '#e8590c', '#6250d6', '#c2185b', '#00838f', '#b7791f', '#2f855a'];
  const VIEWS = [['exits', 'Funnel with exits'], ['flow', 'Flow'], ['tree', 'Tree'], ['table', 'Table']];
  const DEFAULTS = {
    title: '', // '' = automatic ("<first step> funnel"); a space hides it
    rootLabel: 'All customers',
    rootColor: '#1f2a44',
    views: ['exits', 'flow', 'tree', 'table'], // the views the viewer can switch between
    view: 'exits', // the start view
    pct: 'parent', // parent (% of the step before) | total (% of all)
    showPctButtons: true,
    showKpis: true,
    showSubtitle: true,
    values: 'auto', // numbers in the boxes: auto (short when big) | full | short
    skipSingle: true, // a step with one value under a box is skipped there
    dateFmt: 'dmy2',
    nameSize: 12, valueSize: 17, titleSize: 15,
    background: 'transparent', bgColor: '#ffffff',
    stepCfg: {}, // stepKey -> { label, only: { step, values[] }, sort: largest|smallest|az|za|data|custom, order[] }
    valueCfg: {}, // stepKey -> { value -> { label, color } }
    measureCfg: {}, // measureKey -> { label }
    measureOrder: [],
    main: {}, // path key -> the branch the funnel follows below it
    closed: [], // path keys shown closed at the start
    measure: '', // the start measure (key)
    filters: {}, relevantOnly: true
  };

  let cfg = { ...DEFAULTS };
  let worksheet = null;
  let model = null; let lastData = null; let lastEnc = null;
  let view = {}; // this session: view, pct, measure, date, main, closed, filters
  let selected = null; // the node clicked (path key) → its marks are selected in Tableau
  let liveModel = null; let sentPath = null; let selecting = Promise.resolve(); let selfSelectAt = 0;
  const $ = (id) => document.getElementById(id);

  // ================================================================ init + data (same loading as the other extensions)
  async function init () {
    try { await tableau.extensions.initializeAsync({ configure: openFormatDialog }); } catch (e) { showEmpty('<b>Could not start the extension.</b><br>' + esc(e.message || e)); return; }
    worksheet = tableau.extensions.worksheetContent.worksheet;
    loadSettings(); loadView();
    document.body.classList.add('is-first-load');
    worksheet.addEventListener(tableau.TableauEventType.SummaryDataChanged, refresh);
    try { worksheet.addEventListener(tableau.TableauEventType.FilterChanged, refresh); } catch (e) { /* n/a */ }
    try { (await worksheet.getParametersAsync()).forEach((p) => p.addEventListener(tableau.TableauEventType.ParameterChanged, refresh)); } catch (e) { /* no parameters */ }
    try { tableau.extensions.settings.addEventListener(tableau.TableauEventType.SettingsChanged, () => { loadSettings(); render(); }); } catch (e) { /* n/a */ }
    const ro = new ResizeObserver(debounce(() => { const c = $('viz'); if (model && (c.clientWidth !== drawn.w || c.clientHeight !== drawn.h)) render(); }, 80));
    ro.observe(document.body);
    ExtMenu.attach(() => {
      hideTooltip();
      const n = hoverNode;
      return [
        n && n.depth > 0 && { label: `Filter the dashboard to ${chain(n)}`, icon: 'filter', action: () => select(n) },
        selected && { label: 'Clear the dashboard filter', icon: 'clear', action: () => select(null) },
        { label: 'Download as CSV', icon: 'download', action: downloadCsv },
        ExtMenu.authoring() && 'separator',
        ExtMenu.authoring() && { label: 'Format Extension…', icon: 'format', action: openFormatDialog }
      ];
    });
    // Tableau Server draws a focus border around the zone while the extension has the keyboard focus: after a click,
    // hand the focus back to the dashboard. Not on a right-click (handing it back would close the Format menu at once),
    // not while a menu or pop-up is open, not while typing.
    document.addEventListener('pointerup', (ev) => setTimeout(() => {
      if (ev.button !== 0 || document.querySelector('.ext-menu, .sk-pop')) return;
      const a = document.activeElement;
      if (a && a.matches && a.matches('input, select, textarea')) return;
      try { window.parent.focus(); } catch (er) { /* not allowed here */ }
    }, 0));
    load();
  }
  let loading = false; let loadAgain = false; let eventTimer = 0;
  function refresh () { clearTimeout(eventTimer); eventTimer = setTimeout(load, 40); }
  let lastSig = ''; let emptyTries = 0; let updTimer = 0;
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
          // one dashboard action that also targets this sheet: our own click filtered our own rows → keep the whole funnel
          if (isSelfFilter(m2)) liveModel = m2; else { liveModel = null; lastData = data; lastEnc = enc; model = m2; changed = true; if (!sentPath) selected = null; }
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
    if (loadAgain) load();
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

  // ================================================================ model: the rows, the steps, the measures, the dates
  // ---------------------------------------------------------------- standard: the Filters shelf as drop-downs (shared/std-kit.js)
  let SK_ENC = null;
  const SF = StdKit.filters({
    anchor: () => $('toolbar').hidden ? $('viz') : $('toolbar'),
    cfg: () => cfg, view: () => view,
    saveView: () => saveView(),
    authoring: () => authoring(),
    saveCfg: (next) => { cfg = next; saveCfg(); },
    onChange: () => { if (lastData) { try { model = buildModel(lastData, SK_ENC); } catch (er) { model = { error: er.message }; } } select(null, true); render(); }
  });
  function buildModel (data, enc) { SK_ENC = enc; return buildModelCore(SF.prepare(data, enc), enc); }
  function buildModelCore ({ rows, columns }, enc) {
    const sF = enc.steps || []; const vF = enc.values || [];
    if (!sF.length || !vF.length) return { empty: true, needSteps: !sF.length, needValues: !vF.length };
    if (!rows.length) return { empty: true, noData: true };
    const names = columns.map((c) => c.fieldName);
    const taken = new Set();
    const key = (f) => { const k = resolve(f.name, names.filter((n) => !taken.has(n))) || resolve(f.name, names); if (k) taken.add(k); return k; };
    const steps = sF.map(key).filter(Boolean).map((k, i) => ({ key: k, name: nice(k), idx: i }));
    const measures = vF.map(key).filter(Boolean).map((k) => ({ key: k, name: nice(k) }));
    if (!steps.length || !measures.length) return { error: 'Could not find the Steps / Values columns in the data.' };
    measures.forEach((m) => { let s = null; rows.forEach((r) => { const dv = r[m.key]; const y = toNumber(dv); if (y !== null && dv.formattedValue && (!s || Math.abs(y) > Math.abs(s.y))) s = { text: dv.formattedValue, y }; }); m.unit = s ? detectUnit(s.text, s.y) : detectUnit(null); });
    // the values of each step, in the data's order (for Format and for "data" sorting)
    steps.forEach((s) => { const seen = new Map(); rows.forEach((r) => { const v = fmtv(r[s.key]); if (!seen.has(v)) seen.set(v, seen.size); }); s.values = [...seen.keys()]; });
    // the snapshot date: one at a time
    let dates = null; let dK = null;
    const dF = enc.date && enc.date[0];
    if (dF) {
      dK = resolve(dF.name, names);
      if (dK) {
        const seen = new Map();
        rows.forEach((r) => { const dv = r[dK]; const k = dv ? String(dv.value) : ''; if (!seen.has(k)) seen.set(k, { k, t: timeOf(dv), text: fmtv(dv) }); });
        dates = [...seen.values()].sort((a, b) => (a.t ?? -Infinity) - (b.t ?? -Infinity) || natural(a.text, b.text));
      }
    }
    return { rows, steps, measures, dates, dK };
  }
  // our own click filtered our own rows (one dashboard-wide action that also targets this sheet)
  function isSelfFilter (m2) {
    if (!sentPath || !model || !model.rows || !m2 || !m2.rows || !m2.rows.length || m2.rows.length >= model.rows.length) return false;
    return m2.rows.every((r) => sentPath.every(([k, v]) => fmtv(r[k]) === v));
  }

  // ---------------------------------------------------------------- the tree for the current date / measure
  function stepCfg (s) { return (cfg.stepCfg || {})[s.key] || {}; }
  const stepLabel = (s) => stepCfg(s).label || s.name;
  function vcfg (node) { return node.step ? (((cfg.valueCfg || {})[node.step.key] || {})[node.name] || {}) : {}; }
  const labelOf = (n) => (n.depth === 0 ? (cfg.rootLabel || 'All') : (vcfg(n).label || n.name));
  function currentDate () {
    if (!model.dates || !model.dates.length) return null;
    const want = view.date ?? cfg.date;
    return model.dates.find((d) => d.k === want) || model.dates[model.dates.length - 1];
  }
  function currentMeasure () {
    const list = orderedMeasures(); const want = view.measure || cfg.measure;
    return list.find((m) => m.key === want) || list[0];
  }
  function orderedMeasures () {
    const want = cfg.measureOrder || [];
    return model.measures.map((m, i) => ({ ...m, i })).sort((a, b) => { const pa = want.indexOf(a.key); const pb = want.indexOf(b.key); return (pa < 0 ? 1e6 + a.i : pa) - (pb < 0 ? 1e6 + b.i : pb); });
  }
  const mLabel = (m) => ((cfg.measureCfg || {})[m.key] || {}).label || m.name;
  // does this step apply under this box? ("only under" an earlier step's values)
  function applies (s, node) {
    const only = stepCfg(s).only;
    if (!only || !only.step || !Array.isArray(only.values) || !only.values.length) return true;
    const hit = node.trail.find(([k]) => k === only.step);
    return !!hit && only.values.includes(hit[1]);
  }
  function orderKids (s, kids) {
    const c = stepCfg(s); const how = c.sort || 'largest';
    if (how === 'custom' && Array.isArray(c.order) && c.order.length) { const pos = (n) => { const i = c.order.indexOf(n.name); return i < 0 ? 1e6 + s.values.indexOf(n.name) : i; }; return kids.sort((a, b) => pos(a) - pos(b)); }
    if (how === 'data' || how === 'custom') return kids.sort((a, b) => s.values.indexOf(a.name) - s.values.indexOf(b.name));
    if (how === 'az') return kids.sort((a, b) => natural(a.name, b.name));
    if (how === 'za') return kids.sort((a, b) => natural(b.name, a.name));
    if (how === 'smallest') return kids.sort((a, b) => a.v - b.v);
    return kids.sort((a, b) => b.v - a.v);
  }
  function buildTree () {
    const d = currentDate(); const m = currentMeasure();
    const rows = d ? model.rows.filter((r) => String(r[model.dK] ? r[model.dK].value : '') === d.k) : model.rows;
    const sum = (rs) => { let s = 0; let any = false; rs.forEach((r) => { const y = toNumber(r[m.key]); if (y !== null) { s += y; any = true; } }); return any ? s : 0; };
    const root = { name: cfg.rootLabel || 'All', depth: 0, path: [], trail: [], rows, v: sum(rows), parent: null, from: -1 };
    (function grow (n) {
      for (const s of model.steps) {
        if (s.idx <= n.from || !applies(s, n)) continue;
        const g = new Map(); n.rows.forEach((r) => { const v = fmtv(r[s.key]); if (!g.has(v)) g.set(v, []); g.get(v).push(r); });
        if (g.size <= 1 && cfg.skipSingle !== false) continue; // nothing to split here
        n.stepOf = s;
        n.kids = orderKids(s, [...g.entries()].map(([name, rs]) => ({ name, step: s, rows: rs, v: sum(rs), depth: n.depth + 1, parent: n, from: s.idx, path: n.path.concat(name), trail: n.trail.concat([[s.key, name]]) })));
        n.kids.forEach(grow);
        return;
      }
    })(root);
    const all = []; (function w (n) { all.push(n); (n.kids || []).forEach(w); })(root);
    colorTree(root);
    return { root, all, measure: m, date: d };
  }
  const keyOf = (n) => n.path.join('\u203a');
  // Funded › 150K+ (the box and the boxes above it, without the top one)
  function chain (n) { const out = []; for (let a = n; a && a.depth > 0; a = a.parent) out.unshift(labelOf(a)); return out.join(' › '); }
  // colors: a branch that splits further gets its own color, the last split shades of its parent, a dead end grey
  function colorTree (root) {
    root.color = cfg.rootColor || '#1f2a44';
    let next = 0;
    const main = mainPath(root);
    (function w (n) {
      if (!n.kids) return;
      const kids = n.kids.slice().sort((a, b) => (main.includes(b) - main.includes(a)));
      const allLeaves = n.kids.every((k) => !k.kids);
      kids.forEach((k) => {
        const own = vcfg(k).color;
        if (own) k.color = own;
        else if (k.kids) k.color = PALETTE[next++ % PALETTE.length];
        else if (allLeaves) { const i = n.kids.indexOf(k); const t = n.kids.length > 1 ? i / (n.kids.length - 1) : 0; k.color = i === 0 ? mix(n.color, '#000000', 0.15) : mix(n.color, '#ffffff', 0.12 + t * 0.55); }
        else { k.color = '#adb5bd'; k.other = true; }
      });
      kids.forEach(w);
    })(root);
  }
  // the funnel's main path: the branch chosen (by the viewer, or in Format), else the biggest one that goes on
  // (a name starting with No / Not / Non counts as the way out)
  function mainPath (root) {
    const out = []; let n = root;
    const pick = Object.assign({}, cfg.main || {}, view.main || {});
    while (n && n.kids) {
      const want = pick[keyOf(n)];
      let nx = n.kids.find((k) => k.name === want && k.kids);
      if (!nx && want !== undefined) nx = n.kids.find((k) => k.name === want);
      if (!nx) {
        const go = n.kids.filter((k) => k.kids);
        if (!go.length) break;
        const pos = go.filter((k) => !/^(no|not|non|un)\b/i.test(labelOf(k)));
        nx = (pos.length ? pos : go).reduce((a, b) => (b.v > a.v ? b : a));
      }
      out.push(nx); n = nx;
    }
    return out;
  }

  // ================================================================ render
  let drawn = { w: 0, h: 0 }; let T = null; let hoverNode = null;
  function render () {
    hideTooltip(); applyStyle();
    const viz = $('viz'); viz.innerHTML = ''; $('empty').hidden = true;
    if (!model) return;
    try { renderInner(viz); } catch (e) { console.error(e); viz.innerHTML = ''; showEmpty('<b>Could not draw the funnel.</b><br>' + esc(e.message || String(e))); }
    try { SF.draw(); } catch (e) { console.warn(e); }
    drawn = { w: viz.clientWidth, h: viz.clientHeight };
  }
  function renderInner (viz) {
    if (model.error) { $('header').hidden = true; $('toolbar').hidden = true; return showEmpty('<b>Something went wrong.</b><br>' + esc(model.error)); }
    if (model.empty) {
      $('header').hidden = true; $('toolbar').hidden = true;
      if (model.noData) return showEmpty('<b>No data</b> for the current filters.');
      return showEmpty(`Drag ${[model.needSteps && 'the dimensions to split by onto <b>Steps</b> (in order)', model.needValues && 'a measure onto <b>Values</b>'].filter(Boolean).join(' and ')} on the Marks card.<br><span style="color:var(--ink-3)">e.g. Steps: Has Sanabil, Funding status, Balance bracket · Values: SUM(no of customer)</span>`);
    }
    T = buildTree();
    renderHeader(); renderToolbar();
    const v = curView();
    viz.classList.toggle('has-sel', !!selected);
    if (!T.root.v && !T.root.kids) { viz.innerHTML = '<div class="ff-msg">Nothing to show for this date and these filters.</div>'; return; }
    if (v === 'flow') viz.innerHTML = drawFlow(viz);
    else if (v === 'tree') viz.innerHTML = drawTree(viz);
    else if (v === 'table') viz.innerHTML = drawTable();
    else viz.innerHTML = drawExits(viz);
    if (selected) viz.querySelectorAll('[data-p]').forEach((el) => { const k = el.dataset.p; if (k === selected) el.classList.add('ff-sel'); else if (selected.startsWith(k + '\u203a') || k === '') el.classList.add('ff-path'); });
  }
  function curView () { const list = (cfg.views && cfg.views.length ? cfg.views : DEFAULTS.views); const v = view.view || cfg.view; return list.includes(v) ? v : list[0]; }
  const curPct = () => view.pct || cfg.pct || 'parent';
  function renderHeader () {
    const m = T.measure; const root = T.root;
    const first = model.steps[0];
    const title = cfg.title === '' ? `${stepLabel(first)} funnel` : cfg.title.trim();
    $('title').textContent = title;
    const bits = [];
    if (T.date) bits.push('Snapshot ' + dateText(T.date));
    const fx = Object.entries(view.filters || cfg.filters || {}).filter(([, a]) => a && a.length);
    if (fx.length) bits.push('Filtered: ' + fx.map(([n]) => n).join(', '));
    $('subtitle').textContent = cfg.showSubtitle ? bits.join(' · ') : '';
    let k = '';
    if (cfg.showKpis) {
      k += `<div class="ff-kpi"><small>${esc(mLabel(m))}</small><b>${esc(fmtBox(root.v, m.unit, true))}</b></div>`;
      const room = Math.max(0, Math.min(3, Math.floor(($('app').clientWidth - 330) / 190)));
      mainPath(root).slice(0, room).forEach((n) => { k += `<div class="ff-kpi" title="${esc(labelOf(n))} as a share of ${esc(labelOf(n.parent))}"><small>${esc(labelOf(n))} (of ${esc(labelOf(n.parent))})</small><b>${fmtPct(n.parent.v ? n.v / n.parent.v : null)}</b></div>`; });
    }
    $('kpis').innerHTML = k;
    $('header').hidden = !title && !$('subtitle').textContent && !k;
  }
  function renderToolbar () {
    const bar = $('toolbar'); const views = (cfg.views && cfg.views.length ? cfg.views : DEFAULTS.views);
    let h = '';
    if (views.length > 1) h += `<span class="ff-seg" data-g="view">${VIEWS.filter(([v]) => views.includes(v)).map(([v, t]) => `<button type="button" data-v="${v}" class="${curView() === v ? 'on' : ''}">${t}</button>`).join('')}</span>`;
    h += '<span class="ff-sp"></span>';
    if (model.dates && model.dates.length > 1) h += `<button type="button" class="sk-btn ff-date" id="dateBtn" title="Snapshot date">${StdKit.CAL_ICON}<span>${esc(dateText(T.date))}</span></button>`;
    const ms = orderedMeasures();
    if (ms.length > 1) h += `<span class="ff-seg" data-g="measure">${ms.map((m) => `<button type="button" data-v="${esc(m.key)}" class="${T.measure.key === m.key ? 'on' : ''}">${esc(mLabel(m))}</button>`).join('')}</span>`;
    if (cfg.showPctButtons) h += `<span class="ff-seg" data-g="pct"><button type="button" data-v="parent" class="${curPct() === 'parent' ? 'on' : ''}">% of step before</button><button type="button" data-v="total" class="${curPct() === 'total' ? 'on' : ''}">% of all</button></span>`;
    bar.innerHTML = h;
    bar.hidden = !/button/.test(h);
  }
  // ---- numbers in the boxes
  function fmtBox (v, u, full) {
    const big = Math.abs(v) >= 1e7;
    return (full ? cfg.values !== 'short' && !(cfg.values === 'auto' && big && u && u.scale <= 1 && !u.pct && Math.abs(v) >= 1e9) : cfg.values === 'full' || (cfg.values === 'auto' && !big)) ? fmtFull(v, u) : fmtShort(v, u);
  }
  const pctOf = (n) => (curPct() === 'parent' ? (n.parent ? (n.parent.v ? n.v / n.parent.v : null) : 1) : (T.root.v ? n.v / T.root.v : null));
  const pctTxt = (n) => (n.parent ? fmtPct(pctOf(n)) + (curPct() === 'parent' ? ' of ' + labelOf(n.parent) : ' of all') : '100%');
  const isOpen = (n) => !!n.kids && !closedSet().has(keyOf(n));
  function closedSet () { return new Set(view.closed || cfg.closed || []); }
  function visible () { const out = []; (function w (n) { out.push(n); if (isOpen(n)) n.kids.forEach(w); })(T.root); return out; }
  const levelTitle = (d, nodes) => { if (d === 0) return ''; const s = [...new Set(nodes.filter((n) => n.depth === d).map((n) => stepLabel(n.step)))]; return s.join(' / '); };

  // ---- 1 funnel with exits
  function drawExits (viz) {
    const W = viz.clientWidth; const narrow = W < 640; const cw = narrow ? Math.max(150, Math.min(420, W - 24)) : Math.max(160, Math.min(520, W * 0.46));
    const u = T.measure.unit; const root = T.root;
    const main = [root].concat(mainPath(root));
    const minW = Math.min(150, cw * 0.32);
    const wOf = (n) => minW + (cw - minW) * (root.v ? Math.max(0, n.v) / root.v : 1);
    let h = `<div class="fx${narrow ? ' narrow' : ''}" style="--cw:${cw}px">`;
    main.forEach((m, i) => {
      const w = wOf(m); const nx = main[i + 1] ? wOf(main[i + 1]) : w * 0.92; const cut = Math.max(4, (w - nx) / 2);
      const ex = m.parent ? m.parent.kids.filter((k) => k !== m) : [];
      h += `<div class="fx-l"><b>${esc(labelOf(m))}</b><small>${esc(pctTxt(m))}</small></div>` +
        `<div class="fx-seg" data-p="${esc(keyOf(m))}" style="width:${w}px;--cut:${cut}px;background:${m.color}">${esc(fmtBox(m.v, u))}</div>` +
        `<div class="fx-exits">${ex.map((e) => `<div class="fx-exit" data-p="${esc(keyOf(e))}"><span class="arr"></span><div class="fx-chip"><b>${esc(fmtBox(e.v, u))}</b><small>${esc(labelOf(e))} · ${fmtPct(m.parent.v ? e.v / m.parent.v : null)} ${curPct() === 'parent' ? 'went here' : ''}${e.kids ? ` · <span class="more">${e.kids.length} splits ›</span>` : ''}</small></div></div>`).join('')}</div>`;
      if (i < main.length - 1) h += narrow ? '<div class="fx-gap"></div>' : '<div class="fx-gap"></div><div class="fx-gap"></div><div class="fx-gap"></div>';
    });
    const last = main[main.length - 1];
    if (last.kids) h += `<div class="fx-split">${last.kids.map((k) => `<div class="fx-leaf${light(k.color) ? ' light' : ''}" data-p="${esc(keyOf(k))}" style="background:${k.color}"><span>${esc(labelOf(k))}</span><b>${esc(fmtBox(k.v, u))}</b><small>${esc(pctTxt(k))}</small></div>`).join('')}</div>`;
    return h + '</div>';
  }
  // ---- 2 flow (ribbons)
  function drawFlow (viz) {
    const nodes = visible(); const depth = Math.max(...nodes.map((n) => n.depth)) + 1;
    const W = Math.max(depth * 170, viz.clientWidth - 4); const colW = W / depth; const bw = Math.min(220, colW - 46); const bh = 70; const gap = 14;
    const cols = Array.from({ length: depth }, (_, d) => nodes.filter((n) => n.depth === d));
    const H = Math.max(Math.max(...cols.map((c) => c.length)) * (bh + gap) + 26, viz.clientHeight - 6);
    cols.forEach((c, d) => { const tot = c.length * (bh + gap) - gap; let y = 26 + Math.max(0, (H - 26 - tot) / 2); c.forEach((n) => { n.x = d * colW + 4; n.y = y; y += bh + gap; }); });
    const sc = (v) => Math.max(2, (T.root.v ? Math.max(0, v) / T.root.v : 0) * (bh - 12));
    let s = `<svg width="${W}" height="${H}">` + cols.map((c, d) => `<text class="colh" x="${d * colW + 4}" y="12">${esc(d ? levelTitle(d, nodes) : '')}</text>`).join('');
    nodes.forEach((n) => {
      if (!isOpen(n)) return; let off = 0; const tot = n.kids.reduce((a, k) => a + sc(k.v), 0); const top = n.y + Math.max(6, (bh - tot) / 2);
      n.kids.forEach((k) => { const w = sc(k.v); const x1 = n.x + bw; const y1 = top + off + w / 2; const x2 = k.x; const y2 = k.y + bh / 2; off += w; const mx = (x1 + x2) / 2;
        s += `<path class="flow" data-p="${esc(keyOf(k))}" d="M${x1},${y1 - w / 2} C${mx},${y1 - w / 2} ${mx},${y2 - w / 2} ${x2},${y2 - w / 2} L${x2},${y2 + w / 2} C${mx},${y2 + w / 2} ${mx},${y1 + w / 2} ${x1},${y1 + w / 2} Z" fill="${k.color}"/>`; });
    });
    nodes.forEach((n) => { s += box(n, n.x, n.y, bw, bh); });
    return s + '</svg>';
  }
  function box (n, x, y, bw, bh) {
    const p = n.parent ? (n.parent.v ? Math.max(0, Math.min(1, n.v / n.parent.v)) : 0) : 1;
    const nm = clip(labelOf(n), Math.floor((bw - (n.kids ? 34 : 20)) / 6.6));
    return `<g class="bx${n.other ? ' dim' : ''}" data-p="${esc(keyOf(n))}" transform="translate(${x},${y})"><rect class="box" width="${bw}" height="${bh}" rx="12"/><rect width="4" height="${bh}" rx="2" fill="${n.color}"/>` +
      `<text class="nm" x="14" y="19">${esc(nm)}</text><text class="vl" x="14" y="42">${esc(fmtBox(n.v, T.measure.unit))}</text><text class="pc" x="14" y="60">${esc(clip(pctTxt(n), Math.floor((bw - 20) / 5.6)))}</text>` +
      (bw > 150 ? `<rect x="${bw - 62}" y="36" width="50" height="6" rx="3" fill="#f1f3f7"/><rect x="${bw - 62}" y="36" width="${50 * p}" height="6" rx="3" fill="${n.color}"/>` : '') +
      (n.kids ? `<text class="tg" x="${bw - 12}" y="19" text-anchor="end">${isOpen(n) ? '−' : '+'}</text>` : '') + '</g>';
  }
  // ---- 3 decomposition tree (top-down)
  function drawTree (viz) {
    const nodes = visible(); const bh = 70; const hg = 14; const vg = 44;
    const leaves = nodes.filter((n) => !isOpen(n)).length;
    const bw = Math.max(132, Math.min(190, (viz.clientWidth - 6 - hg * (leaves - 1)) / Math.max(1, leaves)));
    let slot = 0;
    (function lay (n) { if (isOpen(n)) { n.kids.forEach(lay); n.cx = (n.kids[0].cx + n.kids[n.kids.length - 1].cx) / 2; } else { n.cx = slot * (bw + hg) + bw / 2; slot++; } })(T.root);
    const W0 = slot * (bw + hg) - hg; const W = Math.max(W0, viz.clientWidth - 4); const dx = (W - W0) / 2;
    const depth = Math.max(...nodes.map((n) => n.depth)) + 1; const H = depth * (bh + vg) - vg + 4;
    let s = `<svg width="${W}" height="${H}">`;
    nodes.forEach((n) => { if (!isOpen(n)) return; n.kids.forEach((k) => { const x1 = n.cx + dx; const y1 = n.depth * (bh + vg) + bh; const x2 = k.cx + dx; const y2 = k.depth * (bh + vg); const my = (y1 + y2) / 2;
      s += `<path d="M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}" fill="none" stroke="${k.color}" stroke-opacity=".45" stroke-width="${Math.max(2, (T.root.v ? Math.max(0, k.v) / T.root.v : 0) * 24)}"/>`; }); });
    nodes.forEach((n) => { s += box(n, n.cx - bw / 2 + dx, n.depth * (bh + vg), bw, bh); });
    return s + '</svg>';
  }
  // ---- 4 tree table (every measure as a column; the bar is the one picked)
  function drawTable () {
    const m = T.measure; const ms = orderedMeasures(); const others = ms.filter((x) => x.key !== m.key).slice(0, 3);
    const sums = new Map(); others.forEach((o) => { T.all.forEach((n) => { let s = 0; n.rows.forEach((r) => { const y = toNumber(r[o.key]); if (y !== null) s += y; }); sums.set(o.key + '|' + keyOf(n), s); }); });
    const cols = `minmax(180px, 1.6fr) repeat(${1 + others.length}, minmax(90px, auto)) 92px 80px minmax(90px, 1fr)`;
    return `<div class="tl" style="--tl-cols:${cols}"><div class="tl-row h"><span>Step</span><span class="tl-num">${esc(mLabel(m))}</span>${others.map((o) => `<span class="tl-num">${esc(mLabel(o))}</span>`).join('')}<span class="tl-num">% of step before</span><span class="tl-num">% of all</span><span></span></div>` +
      visible().map((n) => `<div class="tl-row" data-p="${esc(keyOf(n))}"><span class="tl-name" style="padding-left:${n.depth * 20}px"><span class="tl-tg">${n.kids ? (isOpen(n) ? '−' : '+') : ''}</span><i style="background:${n.color}"></i><span title="${esc(labelOf(n))}">${esc(labelOf(n))}</span></span>` +
        `<span class="tl-num"><b>${esc(fmtFull(n.v, m.unit))}</b></span>${others.map((o) => `<span class="tl-num">${esc(fmtFull(sums.get(o.key + '|' + keyOf(n)), o.unit))}</span>`).join('')}` +
        `<span class="tl-num">${n.parent ? fmtPct(n.parent.v ? n.v / n.parent.v : null) : '100%'}</span><span class="tl-num">${fmtPct(T.root.v ? n.v / T.root.v : null)}</span><span class="tl-bar"><i style="width:${T.root.v ? Math.max(0, Math.min(100, n.v / T.root.v * 100)) : 0}%;background:${n.color}"></i></span></div>`).join('') + '</div>';
  }

  // ================================================================ interaction
  const findNode = (k) => T && T.all.find((n) => keyOf(n) === k);
  document.addEventListener('click', (e) => {
    const seg = e.target.closest('.ff-seg [data-v]');
    if (seg) { const g = seg.closest('.ff-seg').dataset.g; choose(g, seg.dataset.v); return; }
    if (e.target.closest('#dateBtn')) { openDates(e.target.closest('#dateBtn')); return; }
    const el = e.target.closest('#viz [data-p]');
    if (!el) { if (selected && e.target.closest('#viz') && !e.target.closest('.sk-pop')) select(null); return; }
    const n = findNode(el.dataset.p); if (!n) return;
    const v = curView();
    if (v === 'exits') {
      // an exit that splits further: follow it; else filter the dashboard to it
      if (el.classList.contains('fx-exit') && n.kids) { setMain(n); return; }
      select(selected === keyOf(n) ? null : n, false, e); return;
    }
    if (n.kids && !(e.shiftKey || e.ctrlKey || e.metaKey)) { toggle(n); return; }
    select(selected === keyOf(n) ? null : n, false, e);
  });
  function choose (g, v) {
    if (authoring()) { const map = { view: 'view', measure: 'measure', pct: 'pct' }; cfg[map[g]] = v; delete view[g]; saveCfg(); } else { view[g] = v; saveView(); }
    render();
  }
  function toggle (n) {
    const set = closedSet(); const k = keyOf(n);
    if (set.has(k)) set.delete(k); else set.add(k);
    if (authoring()) { cfg.closed = [...set]; delete view.closed; saveCfg(); } else { view.closed = [...set]; saveView(); }
    render();
  }
  function setMain (n) {
    const k = keyOf(n.parent);
    if (authoring()) { cfg.main = { ...(cfg.main || {}), [k]: n.name }; if (view.main) delete view.main[k]; saveCfg(); } else { view.main = { ...(view.main || {}), [k]: n.name }; saveView(); }
    render();
  }
  function openDates (btn) {
    const list = model.dates.slice().reverse();
    StdKit.closePop();
    const pop = document.createElement('div'); pop.className = 'sk-pop';
    pop.innerHTML = `<div class="sk-pop-h"><b>Snapshot date</b></div><div class="sk-pop-l">${list.map((d) => `<button type="button" class="sk-pop-i ff-d${d.k === T.date.k ? ' on' : ''}" data-d="${esc(d.k)}" style="display:block;width:100%;text-align:left;border:0;background:${d.k === T.date.k ? '#eef2fd' : 'none'};font:inherit;padding:5px 8px;border-radius:6px;cursor:pointer">${esc(dateText(d))}${d === model.dates[model.dates.length - 1] ? ' <span style="color:#8c9099">· latest</span>' : ''}</button>`).join('')}</div>`;
    document.body.appendChild(pop);
    const b = btn.getBoundingClientRect(); pop.style.position = 'fixed'; pop.style.top = (b.bottom + 4) + 'px'; pop.style.left = Math.max(4, Math.min(b.left, innerWidth - pop.offsetWidth - 6)) + 'px'; pop.style.maxHeight = Math.max(120, innerHeight - b.bottom - 14) + 'px'; pop.style.overflow = 'auto';
    const close = (ev) => { if (!pop.contains(ev.target) && ev.target !== btn) { pop.remove(); document.removeEventListener('mousedown', close, true); } };
    document.addEventListener('mousedown', close, true);
    pop.addEventListener('click', (ev) => {
      const it = ev.target.closest('[data-d]'); if (!it) return;
      pop.remove(); document.removeEventListener('mousedown', close, true);
      const latest = model.dates[model.dates.length - 1].k;
      if (authoring()) { if (it.dataset.d === latest) delete cfg.date; else cfg.date = it.dataset.d; delete view.date; saveCfg(); } else { view.date = it.dataset.d; saveView(); }
      select(null, true); render();
    });
  }
  // filter the dashboard: select the marks (rows) of a box; the self-filter shield keeps the whole funnel
  function select (n, quiet, ev) {
    const k = n ? keyOf(n) : null;
    if (k === selected && !(n === null && selected)) return;
    selected = n && n.depth ? k : null;
    sentPath = selected ? n.trail.slice() : null;
    if (T && T.date && sentPath && model.dK) sentPath.push([model.dK, T.date.text]);
    const ids = n && n.depth ? n.rows.map((r) => r.__tupleIds || [r.__tupleId]).flat().filter((x) => x != null) : [];
    selfSelectAt = Date.now();
    try {
      const p = ids.length ? worksheet.selectTuplesAsync(ids, tableau.SelectOptions.Simple, { tooltipAnchorPoint: { x: ev ? ev.pageX : 0, y: ev ? ev.pageY : 0 } }) : worksheet.clearSelectedMarksAsync();
      selecting = Promise.race([Promise.resolve(p).catch((er) => console.warn('Could not select', er)), new Promise((r) => setTimeout(r, 8000))]);
    } catch (er) { console.warn(er); }
    if (!selected && liveModel) { liveModel = null; refresh(); }
    if (!quiet) render();
  }

  // ---- tooltip
  document.addEventListener('mousemove', (e) => {
    const el = e.target.closest('#viz [data-p]');
    if (!el) { hoverNode = null; hideTooltip(); return; }
    const n = findNode(el.dataset.p); if (!n) return; hoverNode = n;
    const u = T.measure.unit; const tt = $('tooltip');
    const others = orderedMeasures().filter((x) => x.key !== T.measure.key);
    let h = `<h4>${esc(n.depth ? chain(n) : labelOf(n))}</h4><div class="r"><span>${esc(mLabel(T.measure))}</span><b>${esc(fmtFull(n.v, u))}</b></div>`;
    if (n.parent) h += `<div class="r"><span>% of ${esc(labelOf(n.parent))}</span><b>${fmtPct(n.parent.v ? n.v / n.parent.v : null)}</b></div>`;
    if (n.depth > 1) h += `<div class="r"><span>% of ${esc(labelOf(T.root))}</span><b>${fmtPct(T.root.v ? n.v / T.root.v : null)}</b></div>`;
    others.forEach((o) => { let s = 0; n.rows.forEach((r) => { const y = toNumber(r[o.key]); if (y !== null) s += y; }); h += `<div class="r"><span>${esc(mLabel(o))}</span><b>${esc(fmtFull(s, o.unit))}</b></div>`; });
    if (n.kids) h += `<div class="sep"></div><div class="r"><span style="color:var(--ink-3)">By ${esc(stepLabel(n.stepOf))}</span><span></span></div>` + n.kids.map((k) => `<div class="r"><span>→ ${esc(labelOf(k))}</span><b>${esc(fmtBox(k.v, u))} · ${fmtPct(n.v ? k.v / n.v : null)}</b></div>`).join('');
    const v = curView();
    const hint = v === 'exits' ? (el.classList.contains('fx-exit') && n.kids ? 'Click to follow this branch' : (n.depth ? 'Click to filter the dashboard' : '')) : (n.kids ? 'Click to open / close · Ctrl+click to filter the dashboard' : (n.depth ? 'Click to filter the dashboard' : ''));
    if (hint) h += `<div class="hint">${hint}</div>`;
    tt.innerHTML = h; tt.hidden = false;
    const b = tt.getBoundingClientRect(); let x = e.clientX + 14; let y = e.clientY + 14;
    if (x + b.width > innerWidth - 4) x = e.clientX - b.width - 14;
    if (y + b.height > innerHeight - 4) y = Math.max(4, e.clientY - b.height - 14);
    tt.style.left = Math.max(4, x) + 'px'; tt.style.top = y + 'px';
  });

  // ---- download: the tree as rows (path, value, % of step before, % of all, other measures)
  function downloadCsv () {
    if (!T) return;
    const ms = orderedMeasures(); const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const head = ['Level', 'Path', 'Step', ...ms.map(mLabel), '% of step before', '% of all'];
    const lines = [head.map(q).join(',')].concat(T.all.map((n) => {
      const vals = ms.map((m) => { let s = 0; n.rows.forEach((r) => { const y = toNumber(r[m.key]); if (y !== null) s += y; }); return s; });
      return [n.depth, n.depth ? n.path.join(' > ') : labelOf(n), n.step ? stepLabel(n.step) : '', ...vals, n.parent && n.parent.v ? (n.v / n.parent.v).toFixed(4) : '', T.root.v ? (n.v / T.root.v).toFixed(4) : ''].map(q).join(',');
    }));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv' })); a.download = 'flow-funnel.csv'; a.click();
  }

  // ================================================================ numbers
  function fmtPct (p) { if (p === null || p === undefined || !Number.isFinite(p)) return '–'; const a = p * 100; return (Math.abs(a) >= 10 || a === 0 ? a.toFixed(1) : a.toFixed(2)) + '%'; }
  const nf = (d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  function fmtFull (v, u) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '–';
    const neg = v < 0; const n = Math.abs(v); u = u || {};
    let body;
    if (u.pct) body = nf(1).format(n * 100) + '%';
    else if (u.scale > 1) { const q = n / u.scale; body = nf(Math.max(u.decimals || 0, q < 10 ? 1 : 0)).format(q) + u.suffix; } else body = nf(u.decimals || (n < 100 && n % 1 ? 2 : 0)).format(n) + (u.suffix || '');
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
  function timeOf (dv) {
    if (!dv) return null;
    const v = dv.nativeValue instanceof Date ? dv.nativeValue : (typeof dv.value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dv.value) ? new Date(dv.value.slice(0, 10) + 'T00:00:00Z') : null);
    return v && !isNaN(v) ? Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()) : null;
  }
  const dateText = (d) => (d ? (d.t !== null && d.t !== undefined && cfg.dateFmt !== 'tableau' ? StdKit.dayText(d.t, cfg.dateFmt || 'dmy2') : d.text) : '');

  // ================================================================ chrome + settings
  const authoring = () => { try { return tableau.extensions.environment.mode === 'authoring'; } catch (e) { return false; } };
  function applyStyle () {
    const r = document.documentElement.style;
    r.setProperty('--surface', cfg.background === 'white' ? '#ffffff' : cfg.background === 'custom' ? (cfg.bgColor || '#ffffff') : 'transparent');
    r.setProperty('--name-size', (+cfg.nameSize || 12) + 'px'); r.setProperty('--value-size', (+cfg.valueSize || 17) + 'px'); r.setProperty('--title-size', (+cfg.titleSize || 15) + 'px');
  }
  function hideTooltip () { const t = $('tooltip'); if (t) t.hidden = true; }
  function showEmpty (html) { const el = $('empty'); el.innerHTML = `<div>${html}</div>`; el.hidden = false; }
  function loadSettings () {
    let saved = {};
    try { const raw = tableau.extensions.settings.get('config'); if (raw) saved = JSON.parse(raw); } catch (e) { /* none */ }
    cfg = { ...DEFAULTS, ...saved };
    ['stepCfg', 'valueCfg', 'measureCfg', 'main', 'filters'].forEach((k) => { cfg[k] = cfg[k] && typeof cfg[k] === 'object' ? cfg[k] : {}; });
    ['views', 'closed', 'measureOrder'].forEach((k) => { cfg[k] = Array.isArray(cfg[k]) ? cfg[k] : DEFAULTS[k]; });
  }
  function saveCfg () { try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); tableau.extensions.settings.saveAsync().catch(() => {}); } catch (e) { /* n/a */ } }
  const viewKey = () => 'ff-view:' + (() => { try { return worksheet.name; } catch (e) { return ''; } })();
  function loadView () { try { view = JSON.parse(sessionStorage.getItem(viewKey()) || '{}') || {}; } catch (e) { view = {}; } }
  function saveView () { try { sessionStorage.setItem(viewKey(), JSON.stringify(view)); } catch (er) { /* storage blocked */ } }
  async function openFormatDialog () {
    const url = new URL('format.html' + window.location.search, window.location.href).href;
    const ctx = model && model.steps ? { steps: model.steps.map((s) => ({ key: s.key, name: s.name, values: s.values })), measures: model.measures.map((m) => ({ key: m.key, name: m.name })) } : { steps: [], measures: [] };
    try { await tableau.extensions.ui.displayDialogAsync(url, JSON.stringify({ ctx, defaults: DEFAULTS, palette: PALETTE }), { width: 560, height: 740 }); } catch (e) { if (!(tableau.ErrorCodes && e.errorCode === tableau.ErrorCodes.DialogClosedByUser)) console.error(e); }
    loadSettings(); render();
  }

  // ================================================================ helpers
  function toNumber (dv) { if (!dv) return null; const v = typeof dv.nativeValue === 'number' ? dv.nativeValue : (dv.nativeValue === null ? NaN : Number(dv.value)); return Number.isFinite(v) ? v : null; }
  const fmtv = (dv) => (dv ? String(dv.formattedValue ?? dv.value ?? '') : '') || 'Null';
  function resolve (name, names) {
    if (names.includes(name)) return name;
    const lc = String(name).toLowerCase(); const cn = cleanName(name).toLowerCase();
    return names.find((n) => n.toLowerCase() === lc) || names.find((n) => cleanName(n).toLowerCase() === cn) || names.find((n) => n.toLowerCase().includes(cn)) || null;
  }
  const cleanName = (n) => String(n || '').replace(/^(SUM|AVG|MIN|MAX|CNT|CNTD|COUNT|COUNTD|MEDIAN|ATTR|AGG|YEAR|QUARTER|MONTH|WEEK|DAY|MDY)\((.*)\)$/i, '$2');
  // sanabil_funding_status → Sanabil funding status
  const nice = (k) => { const s = cleanName(k).replace(/_/g, ' ').replace(/\s+/g, ' ').trim(); return s.charAt(0).toUpperCase() + s.slice(1); };
  const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  const clip = (s, n) => (String(s).length > n ? String(s).slice(0, Math.max(1, n - 1)) + '…' : String(s));
  function mix (a, b, t) {
    t = Math.max(0, Math.min(1, t));
    const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const x = p(/^#[0-9a-f]{6}$/i.test(a) ? a : '#3156d3'); const y = p(b);
    return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }
  function light (hex) { if (!/^#[0-9a-f]{6}$/i.test(hex)) return false; const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 170; }
  function esc (s) { return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
  function debounce (fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  { const v = document.querySelector('meta[name="ext-version"]'); console.log('[' + document.title + '] version', v ? v.content : '?'); }
  init();
})();
