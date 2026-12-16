/* Format Extension dialog for Smooth Trend.
 * Opened by smooth-trend.js via tableau.extensions.ui.displayDialogAsync.
 * Every change is saved to the workbook settings right away (live preview on the sheet);
 * Cancel restores the settings that were there when the dialog opened.
 */
/* global tableau */
'use strict';

(function () {
  let DEFAULTS = {};
  let ctx = {};
  let cfg = {};
  let original = null;
  const form = document.getElementById('form');
  const $ = (id) => document.getElementById(id);
  const field = (name) => form.elements[name];

  // show the version in the dialog header (stamped by tools/build.py)
  const verMeta = document.querySelector('meta[name="ext-version"]');
  if (verMeta) { const h = document.querySelector('.fx-top p'); if (h) h.textContent += ` · v${verMeta.content}`; }

  async function init () {
    const payload = await tableau.extensions.initializeDialogAsync();
    try { ({ ctx = {}, defaults: DEFAULTS = {} } = JSON.parse(payload || '{}')); } catch (e) { /* empty payload */ }
    original = tableau.extensions.settings.get('config') || null;
    let saved = {};
    try { saved = original ? JSON.parse(original) : {}; } catch (e) { saved = {}; }
    if (saved.compareMode && !saved.kpiCompare) saved.kpiCompare = saved.compareMode;
    if (saved.showMinMax === false && !saved.valueLabels) saved.valueLabels = 'none';
    if (saved.yZero !== undefined && !saved.yAxis) saved.yAxis = saved.yZero ? 'auto' : 'fit';
    cfg = { ...DEFAULTS, ...saved };

    cfg.refLines = Array.isArray(cfg.refLines) ? cfg.refLines.map((r) => ({ ...r })) : [];
    cfg.seriesStyles = JSON.parse(JSON.stringify(cfg.seriesStyles || {}));
    setupSeries();
    const np = $('nameParam'); if (np) np.innerHTML = '<option value="auto">Automatic (a parameter named like Measure / Metric / KPI)</option><option value="">The field name on the sheet</option>' + (ctx.paramList || []).map((p) => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('');
    const plist = ParamBar.formatList($('paramList'), ctx.paramList || [], () => cfg, () => scheduleSave());
    fill();
    drawRefs();
    drawSeries();
    refreshUi();

    cfg.measures = cfg.measures && typeof cfg.measures === 'object' && !Array.isArray(cfg.measures) ? JSON.parse(JSON.stringify(cfg.measures)) : {};
    cfg.measureOrder = Array.isArray(cfg.measureOrder) ? cfg.measureOrder.slice() : [];
    cfg.filterOrder = Array.isArray(cfg.filterOrder) ? cfg.filterOrder.slice() : [];
    cfg.filterSort = cfg.filterSort && typeof cfg.filterSort === 'object' ? { ...cfg.filterSort } : {};
    cfg.filterValOrder = cfg.filterValOrder && typeof cfg.filterValOrder === 'object' ? JSON.parse(JSON.stringify(cfg.filterValOrder)) : {};
    drawMeas(); drawFilterFields();
    $('breakdownSel').innerHTML = '<option value="">None (one line)</option>' + (ctx.breakDims || []).map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join(''); $('breakdownSel').value = cfg.breakdown || '';
    $('measList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mmv]'); if (!b) return;
      const list = measOrder().map((m) => m.name); const i = list.indexOf(b.dataset.n); const j = i + +b.dataset.mmv; if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]]; cfg.measureOrder = list; drawMeas(); scheduleSave();
    });
    $('filterList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-fmv]');
      if (b) { const list = filtOrder().map((x) => x.name); const i = list.indexOf(b.dataset.n); const j = i + +b.dataset.fmv; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; cfg.filterOrder = list; drawFilterFields(); scheduleSave(); return; }
      const v = e.target.closest('[data-vmv]');
      if (v) { const n = v.dataset.n; const list = valOrder(n); const i = list.indexOf(v.dataset.v); const j = i + +v.dataset.vmv; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; cfg.filterValOrder[n] = list; drawFilterFields(); scheduleSave(); }
    });
    $('measList').addEventListener('input', (e) => {
      const el = e.target; const n = el.dataset.m; if (n === undefined) return; e.stopPropagation();
      const m = cfg.measures[n] = { ...(cfg.measures[n] || {}) }; const dm = ((ctx.valueMeasures || []).find((x) => x.name === n) || {}).distinct;
      if (el.dataset.k === 'name') { if (el.value.trim()) m.name = el.value.trim(); else delete m.name; } else if (el.checked === !dm) delete m.additive; else m.additive = el.checked;
      if (!Object.keys(m).length) delete cfg.measures[n];
      scheduleSave();
    }, true);
    $('filterList').addEventListener('change', (e) => {
      const el = e.target; const n = el.dataset.fs; if (n === undefined) return; e.stopPropagation();
      if (el.value === 'data') delete cfg.filterSort[n]; else cfg.filterSort[n] = el.value;
      if (el.value === 'custom' && !Array.isArray(cfg.filterValOrder[n])) cfg.filterValOrder[n] = valOrder(n);
      drawFilterFields(); scheduleSave();
    }, true);
    form.addEventListener('input', () => { read(); refreshUi(); scheduleSave(); });
    form.addEventListener('submit', (e) => e.preventDefault());
    $('tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]'); if (!b) return;
      document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('.fx-tab').forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.tab; });
      document.querySelector('.fx-body').scrollTop = 0;
    });
    $('ok').addEventListener('click', async () => { read(); await save(); tableau.extensions.ui.closeDialog('ok'); });
    $('cancel').addEventListener('click', async () => {
      if (original === null) tableau.extensions.settings.erase('config');
      else tableau.extensions.settings.set('config', original);
      try { await tableau.extensions.settings.saveAsync(); } catch (e) { /* ignore */ }
      tableau.extensions.ui.closeDialog('cancel');
    });
    $('reset').addEventListener('click', () => { cfg = { ...DEFAULTS, refLines: [], seriesStyles: {}, params: [], paramOrder: null, paramStyle: {}, paramLabel: {} }; plist.draw(); fill(); drawRefs(); drawSeries(); refreshUi(); scheduleSave(); });
    $('addRef').addEventListener('click', () => {
      const hasMeasure = (ctx.measures || []).length;
      cfg.refLines.push({ source: hasMeasure ? 'measure' : 'calc', calc: 'avg', field: hasMeasure ? ctx.measures[0].key : '', param: (ctx.params || [])[0] || '', value: '', label: '', labelPos: 'right', color: '#52514e', style: 'dashed', width: '1.5' });
      drawRefs(); scheduleSave();
    });
    $('refs').addEventListener('input', (e) => {
      const el = e.target; const card = el.closest('[data-i]');
      if (!card || !el.dataset.f) return;
      cfg.refLines[+card.dataset.i][el.dataset.f] = el.value;
      if (el.dataset.f === 'source') drawRefs();
    });
    $('refs').addEventListener('click', (e) => {
      const d = e.target.closest('[data-del]');
      if (!d) return;
      cfg.refLines.splice(+d.dataset.del, 1); drawRefs(); scheduleSave();
    });
  }

  // ------------------------------------------------------------ lines by group (Series shelf)
  function setupSeries () {
    const list = ctx.series || [];
    $('seriesSection').hidden = !list.length;
    if (!list.length) return;
    $('kpiSeries').innerHTML = `<option value="">${ctx.yearCompare ? `Latest year (${esc(ctx.latestYear)})` : 'Total of all groups'}</option>` + list.map((x) => `<option value="${esc(x.name)}">${esc(x.name)}</option>`).join('');
    $('seriesCards').addEventListener('input', (e) => {
      const el = e.target; const card = el.closest('[data-n]');
      if (!card || !el.dataset.f) return;
      const n = card.dataset.n;
      const st = cfg.seriesStyles[n] = { ...(cfg.seriesStyles[n] || {}) };
      st[el.dataset.f] = el.type === 'checkbox' ? el.checked : (el.dataset.f === 'width' ? +el.value : el.value);
      if (el.dataset.f === 'hidden') card.classList.toggle('off', el.checked);
    });
  }
  function drawSeries () {
    const list = ctx.series || [];
    if (!list.length) return;
    $('seriesCards').innerHTML = list.map((x) => {
      const st = { style: 'solid', width: 0, area: false, hidden: false, color: x.color, ...(cfg.seriesStyles[x.name] || {}) };
      return `<div class="ref${st.hidden ? ' off' : ''}" data-n="${esc(x.name)}">
        <div class="row">
          <label class="fx-color"><input type="color" data-f="color" value="${esc(st.color)}"> <b>${esc(x.name)}</b></label>
          <label class="fx-check" style="margin-left:auto"><input type="checkbox" data-f="hidden" ${st.hidden ? 'checked' : ''}> Hide</label>
        </div>
        <div class="row">
          <label class="fx-field">Line style<select data-f="style">${opts([['solid', 'Solid ———'], ['dashed', 'Dashed – – –'], ['dotted', 'Dotted · · ·']], st.style)}</select></label>
          <label class="fx-field">Width<select data-f="width">${opts([['0', 'Same as line'], ['1', '1'], ['1.5', '1.5'], ['2', '2'], ['2.5', '2.5'], ['3', '3'], ['4', '4']], st.width)}</select></label>
          <label class="fx-check"><input type="checkbox" data-f="area" ${st.area ? 'checked' : ''}> Area</label>
        </div>
      </div>`;
    }).join('');
  }

  // ------------------------------------------------------------ reference lines
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const opts = (list, v) => list.map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('');
  function drawRefs () {
    const box = $('refs');
    if (!cfg.refLines.length) { box.innerHTML = '<p class="fx-hint">No reference lines yet.</p>'; return; }
    const measures = ctx.measures || []; const prms = ctx.params || [];
    box.innerHTML = cfg.refLines.map((r, i) => {
      let what = '';
      if (r.source === 'fixed') what = `<label class="fx-field">Value<input type="text" data-f="value" value="${esc(r.value)}" placeholder="e.g. 1500000, 1.5M, 25%"></label>`;
      else if (r.source === 'calc') what = `<label class="fx-field">Calculation<select data-f="calc">${opts([['avg', 'Average'], ['median', 'Median'], ['min', 'Minimum'], ['max', 'Maximum'], ['first', 'First period'], ['last', 'Latest period']], r.calc)}</select></label>`;
      else if (r.source === 'measure') what = measures.length
        ? `<label class="fx-field">Measure<select data-f="field">${opts(measures.map((m) => [m.key, m.name]), r.field)}</select></label>`
        : '<p class="fx-hint" style="flex-basis:100%">Drag a measure (e.g. Target, or a calculation like WINDOW_AVG) onto <b>Detail</b> on the Marks card, then reopen this window.</p>';
      else what = prms.length
        ? `<label class="fx-field">Parameter<select data-f="param">${opts(prms.map((p) => [p, p]), r.param)}</select></label>`
        : '<p class="fx-hint" style="flex-basis:100%">No number parameters found in this workbook.</p>';
      return `<div class="ref" data-i="${i}">
        <div class="row">
          <label class="fx-field">Value from<select data-f="source">${opts([['fixed', 'Fixed number'], ['calc', 'Calculation'], ['measure', 'Measure on Detail / Tooltip'], ['param', 'Parameter']], r.source)}</select></label>
          ${what}
          <button type="button" class="x" data-del="${i}" title="Remove">×</button>
        </div>
        <div class="row">
          <label class="fx-field">Label<input type="text" data-f="label" value="${esc(r.label)}" placeholder="Automatic (e.g. Average 1.2M)"></label>
          <label class="fx-field">Label position<select data-f="labelPos">${opts([['right', 'Right'], ['left', 'Left'], ['none', 'No label']], r.labelPos)}</select></label>
        </div>
        <div class="row">
          <label class="fx-color">Color <input type="color" data-f="color" value="${esc(r.color || '#52514e')}"></label>
          <label class="fx-field">Line<select data-f="style">${opts([['dashed', 'Dashed'], ['solid', 'Solid'], ['dotted', 'Dotted']], r.style)}</select></label>
          <label class="fx-field">Width<select data-f="width">${opts([['1', '1'], ['1.5', '1.5'], ['2', '2'], ['3', '3']], r.width)}</select></label>
        </div>
        <p class="fx-hint">Use {value} in the label to place the number, e.g. "Target {value}".</p>
      </div>`;
    }).join('');
  }

  // ------------------------------------------------------------ measures + filters on the chart
  const byOrder = (list, order) => list.map((x, k) => ({ ...x, k })).sort((a, b) => { const ia = order.indexOf(a.name); const ib = order.indexOf(b.name); return (ia < 0 ? 1e6 + a.k : ia) - (ib < 0 ? 1e6 + b.k : ib); });
  const measOrder = () => byOrder(ctx.valueMeasures || [], cfg.measureOrder || []);
  const filtOrder = () => byOrder(ctx.filterDims || [], cfg.filterOrder || []);
  function valOrder (n) { const d = (ctx.filterDims || []).find((x) => x.name === n); const all = d ? d.values : []; const own = (cfg.filterValOrder[n] || []).filter((v) => all.includes(v)); return own.concat(all.filter((v) => !own.includes(v))); }
  const mv = (attr, n, i, len, extra) => `<span class="fx-mv"><button type="button" ${attr}="-1" data-n="${esc(n)}"${extra || ''} ${i ? '' : 'disabled'} title="Move up">↑</button><button type="button" ${attr}="1" data-n="${esc(n)}"${extra || ''} ${i < len - 1 ? '' : 'disabled'} title="Move down">↓</button></span>`;
  function drawMeas () {
    const ms = measOrder();
    if (ms.length < 1) { $('measList').innerHTML = '<p class="fx-hint">Put measures on <b>Value</b> first.</p>'; return; }
    $('measList').innerHTML = '<div class="fx-mlist">' + ms.map((m, i) => { const c = cfg.measures[m.name] || {}; const on = c.additive !== undefined ? c.additive !== false : !m.distinct;
      return `<div class="fx-mrow"><input type="text" data-m="${esc(m.name)}" data-k="name" value="${esc(c.name || '')}" placeholder="${esc(m.name)}"><label class="fx-check"><input type="checkbox" data-m="${esc(m.name)}" data-k="additive" ${on ? 'checked' : ''}> Adds up${m.distinct ? ' <small>(distinct: daily only)</small>' : ''}</label>${mv('data-mmv', m.name, i, ms.length)}</div>`; }).join('') + '</div><p class="fx-hint">The first one is where the chart starts.</p>';
  }
  function drawFilterFields () {
    const fs = filtOrder();
    if (!fs.length) { $('filterList').innerHTML = '<p class="fx-hint">Drag dimensions onto the <b>Filters</b> shelf first.</p>'; return; }
    $('filterList').innerHTML = fs.map((d, i) => { const how = cfg.filterSort[d.name] || 'data'; const vals = valOrder(d.name);
      return `<div class="fx-fcard"><div class="fx-fcard-h"><b>${i + 1}. ${esc(d.name)}</b>${mv('data-fmv', d.name, i, fs.length)}</div>
        <label class="fx-field">Values <select data-fs="${esc(d.name)}">${[['data', 'As in Tableau'], ['az', 'A–Z'], ['za', 'Z–A'], ['largest', 'Largest first (the measure shown)'], ['custom', 'My order']].map(([v, t]) => `<option value="${v}" ${how === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        ${how === 'custom' ? `<div class="fx-vals">${vals.map((v, k) => `<div class="fx-val"><span>${esc(v)}</span>${mv('data-vmv', d.name, k, vals.length, ` data-v="${esc(v)}"`)}</div>`).join('')}</div>` : ''}</div>`; }).join('');
  }

  // ------------------------------------------------------------ form <-> cfg
  function fill () {
    for (const el of form.elements) {
      if (!el.name || !(el.name in cfg)) continue;
      if (el.type === 'checkbox') el.checked = !!cfg[el.name];
      else el.value = cfg[el.name];
    }
  }
  function read () {
    for (const el of form.elements) {
      if (!el.name) continue;
      cfg[el.name] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
      if (el.name === 'barWidth' || (el.name === 'lastN' && el.value !== 'custom')) cfg[el.name] = +el.value;
    }
  }

  // ------------------------------------------------------------ smart enabling + hints
  const isTime = () => ctx.xType === 'time';
  const grain = () => ctx.grain || 'period';

  function effectiveValue () {
    if (cfg.kpiValue === 'auto') return ctx.hasKpiShelf ? 'shelf' : 'latest';
    return cfg.kpiValue;
  }

  function refreshUi () {
    const vSel = field('kpiValue');
    const cSel = field('kpiCompare');

    // Which "Show" options make sense for this sheet
    for (const o of vSel.options) {
      if (['mtd', 'qtd', 'ytd'].includes(o.value)) o.disabled = !isTime();
      if (o.value === 'shelf') o.disabled = !ctx.hasKpiShelf;
    }
    if (vSel.selectedOptions[0] && vSel.selectedOptions[0].disabled) { vSel.value = 'auto'; cfg.kpiValue = 'auto'; }

    const v = effectiveValue();
    // Which comparisons make sense for the chosen value
    const allowed = {
      latest: ['previous', 'yoy', 'first', 'peak', 'none'],
      previous: ['previous', 'yoy', 'first', 'peak', 'none'],
      mtd: ['previous', 'yoy', 'none'],
      qtd: ['previous', 'yoy', 'none'],
      ytd: ['yoy', 'none'],
      total: ['yoy', 'none'],
      average: ['yoy', 'none'],
      shelf: []
    }[v] || [];
    for (const o of cSel.options) o.disabled = !allowed.includes(o.value) || (o.value === 'yoy' && !isTime());
    cSel.disabled = v === 'shelf';
    if (v !== 'shelf' && cSel.selectedOptions[0] && cSel.selectedOptions[0].disabled) {
      const first = [...cSel.options].find((o) => !o.disabled);
      cSel.value = first ? first.value : 'none';
      cfg.kpiCompare = cSel.value;
    }

    $('aggField').hidden = !['mtd', 'qtd', 'ytd'].includes(v) && cfg.dateLevel === 'auto';

    $('bgColorField').hidden = cfg.background !== 'custom';
    $('tipBgField').hidden = cfg.tipStyle !== 'custom';
    $('customDates').hidden = String(cfg.lastN) !== 'custom';
    if (window.BarStyle) BarStyle.syncFormat(cfg);

    // Dates
    const lv = field('dateLevel');
    lv.disabled = !isTime();
    field('dateFormat').disabled = !isTime();
    $('hintDates').textContent = datesHint();
    $('hintDates').classList.toggle('warn', isTime() && cfg.dateLevel === 'auto' && ctx.rawGrain === 'day');
    $('hintValue').textContent = valueHint(v);
    const ch = compareHint(v, cfg.kpiCompare);
    $('hintCompare').textContent = ch;

    // grain warning for period-to-date
    const warn = ['mtd', 'qtd', 'ytd'].includes(v) && ((v === 'mtd' && ['month', 'quarter', 'year'].includes(grain())) || (v === 'qtd' && ['quarter', 'year'].includes(grain())));
    $('hintValue').classList.toggle('warn', !!warn);

    document.querySelectorAll('.fx-dep').forEach((el) => el.classList.toggle('off', !field(el.dataset.dep).checked));
  }

  function datesHint () {
    if (!isTime()) return 'Your Date field is not a real date, so labels come from Tableau as they are.';
    const raw = ctx.rawGrain || 'period';
    if (cfg.dateLevel === 'auto') {
      return raw === 'day'
        ? 'Your data has daily dates. If it is really monthly, set Date level to Month to roll it up (or use a continuous MONTH(Date) pill in Tableau).'
        : `Detected ${raw}ly data – labels are shown per ${raw}.`.replace('dayly', 'daily');
    }
    return `Values are combined per ${cfg.dateLevel} (see "Combine values by" above). Click a point to select all its rows in Tableau.`;
  }

  function valueHint (v) {
    const latest = ctx.latest ? ` (${ctx.latest})` : '';
    const auto = cfg.kpiValue === 'auto' ? 'Automatic → ' : '';
    switch (v) {
      case 'latest': return `${auto}value at the latest date in the data${latest}.${ctx.hasKpiShelf ? '' : ' Tip: drop your own calculation on the KPI shelf to show it here instead.'}`;
      case 'previous': return 'The period before the latest – useful when the current month is not complete yet.';
      case 'mtd': return grain() === 'day' || grain() === 'week'
        ? 'Adds up every period from the 1st of the latest month to the latest date.'
        : `Your Date is at ${grain()} level, so MTD equals the latest ${grain()}. Use a day-level date for a true MTD.`;
      case 'qtd': return ['quarter', 'year'].includes(grain())
        ? `Your Date is at ${grain()} level, so QTD equals the latest ${grain()}.`
        : 'Adds up every period from the start of the latest quarter to the latest date.';
      case 'ytd': return 'Adds up every period from 1 January of the latest year to the latest date.';
      case 'total': return 'Adds up every period shown in the chart (follows your filters).';
      case 'average': return 'Average value per period across the chart.';
      case 'shelf': return `${auto}shows ${ctx.kpiShelfNames && ctx.kpiShelfNames[0] ? ctx.kpiShelfNames[0] : 'your KPI shelf calculation'} at the latest date.`;
      default: return '';
    }
  }

  function compareHint (v, c) {
    if (v === 'shelf') {
      return ctx.kpiShelfNames && ctx.kpiShelfNames[1]
        ? `Compared with ${ctx.kpiShelfNames[1]} (2nd measure on the KPI shelf).`
        : 'Add a 2nd measure to the KPI shelf to compare against it.';
    }
    if (c === 'none') return '';
    if (c === 'yoy') return 'The same period one year earlier.';
    if (c === 'first') return 'The first period visible in the chart.';
    if (c === 'peak') return 'The highest period so far.';
    if (c === 'previous') {
      if (v === 'mtd') return 'Same days of the previous month (e.g. 1–15 Oct vs 1–15 Sep).';
      if (v === 'qtd') return 'Same days of the previous quarter.';
      return 'The period right before it.';
    }
    return '';
  }

  // ------------------------------------------------------------ save (debounced, live preview)
  let timer = null;
  function scheduleSave () { clearTimeout(timer); timer = setTimeout(save, 350); }
  async function save () {
    clearTimeout(timer);
    try {
      tableau.extensions.settings.set('config', JSON.stringify(cfg));
      await tableau.extensions.settings.saveAsync();
    } catch (e) { console.warn('Could not save settings', e); }
  }

  init().catch((e) => { document.body.innerHTML = '<p style="padding:20px">Could not open the format dialog: ' + (e.message || e) + '</p>'; });
})();
