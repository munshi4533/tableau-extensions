/* Format Extension dialog for Time Chart (live preview; Cancel restores). */
/* global tableau, ParamBar */
'use strict';

(function () {
  let DEFAULTS = {};
  let ctx = { members: [] };
  let cfg = {}; let original = null; let timer = 0;
  const form = document.getElementById('form');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NUM = new Set(['subtitleSize', 'totalSize', 'legendSize', 'rangeN', 'cornerRadius', 'weekStart', 'barWidth', 'labelSize', 'axisSize', 'titleSize']);
  const GRAINS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']];
  const verMeta = document.querySelector('meta[name="ext-version"]');
  if (verMeta) { const h = document.querySelector('.fx-top p'); if (h) h.textContent += ` · v${verMeta.content}`; }

  async function init () {
    const payload = await tableau.extensions.initializeDialogAsync();
    try { ({ ctx = ctx, defaults: DEFAULTS = {} } = JSON.parse(payload || '{}')); } catch (e) { /* empty */ }
    original = tableau.extensions.settings.get('config') || null;
    let saved = {}; try { saved = original ? JSON.parse(original) : {}; } catch (e) { saved = {}; }
    cfg = JSON.parse(JSON.stringify({ ...DEFAULTS, ...saved }));
    if (saved.corners && saved.cornerRadius === undefined) { cfg.cornerRadius = { square: 0, slight: 3, rounded: 8, pill: 30 }[saved.corners] ?? 6; if (saved.corners === 'square') cfg.roundWhere = 'none'; }
    delete cfg.corners;
    cfg.colors = cfg.colors || {}; ['measureNames', 'measureRole'].forEach((k) => { cfg[k] = cfg[k] && typeof cfg[k] === 'object' ? cfg[k] : {}; }); cfg.grains = Array.isArray(cfg.grains) ? cfg.grains : GRAINS.map((g) => g[0]);
    ['hidden', 'legendOff', 'refLines'].forEach((k) => { cfg[k] = Array.isArray(cfg[k]) ? cfg[k] : []; });
    if (saved.showLegend === false && saved.legendPos === undefined) cfg.legendPos = 'none';
    const plist = ParamBar.formatList($('paramList'), ctx.paramList || [], () => cfg, () => scheduleSave());
    cfg.measureAdds = cfg.measureAdds && typeof cfg.measureAdds === 'object' ? cfg.measureAdds : {};
    if (saved.measureMode === undefined && saved.measureRole && Object.keys(saved.measureRole).length) cfg.measureMode = 'together';
    fillSimple(); drawGrains(); drawColors(); drawRefs(); drawMeasList(); refresh();
    $('measList').addEventListener('input', (e) => {
      const el = e.target; const row = el.closest('[data-mn]'); if (!row) return; const n = row.dataset.mn;
      if (el.dataset.k === 'name') { if (el.value.trim() && el.value.trim() !== n) cfg.measureNames[n] = el.value.trim(); else delete cfg.measureNames[n]; }
      if (el.dataset.k === 'adds') { const m = (ctx.measures || []).find((x) => x.name === n); if (el.checked === !(m && m.distinct)) delete cfg.measureAdds[n]; else cfg.measureAdds[n] = el.checked; }
      if (el.dataset.k === 'first') cfg.measure = n;
      scheduleSave();
    });
    $('measList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mmv]'); if (!b) return;
      const names = orderedList().map((m) => m.name); const n = b.closest('[data-mn]').dataset.mn; const i = names.indexOf(n); const k = i + +b.dataset.mmv;
      if (k < 0 || k >= names.length) return; [names[i], names[k]] = [names[k], names[i]]; cfg.measureOrder = names; drawMeasList(); scheduleSave();
    });
    $('dateHint').textContent = ctx.isDate === false ? 'The Date on the sheet is text (e.g. Formatted Date): it is shown as it is. Put a real date (exact date or DAY(date)) on Date to switch between day, week, month, quarter and year.'
      : ctx.native ? `The data on the sheet is by ${ctx.native}: the chart can show ${ctx.native} and coarser levels. Sums and counts add up; distinct counts and averages do not (use a DAY date and a SUM).` : '';
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.closest('#colors') || el.closest('#grainList') || el.closest('#refs') || el.closest('#paramList')) return;
      if (el.name === 'measureMode') setTimeout(drawColors, 0);
      if (el.name && el.name in DEFAULTS && !['colors', 'grains', 'hidden', 'legendOff', 'refLines', 'params', 'paramStyle', 'paramLabel', 'paramOrder'].includes(el.name)) {
        cfg[el.name] = el.type === 'checkbox' ? el.checked : (NUM.has(el.name) ? +el.value : el.value);
        refresh(); scheduleSave();
      }
    });
    $('grainList').addEventListener('change', (e) => { const g = e.target.dataset.g; if (!g) return; cfg.grains = GRAINS.map((x) => x[0]).filter((x) => (x === g ? e.target.checked : cfg.grains.includes(x))); scheduleSave(); });
    $('colors').addEventListener('input', (e) => {
      const el = e.target; const n = el.dataset.m; if (n === undefined) return;
      if (el.dataset.k === 'show') { const set = new Set(cfg.hidden); if (el.checked) set.delete(n); else set.add(n); cfg.hidden = [...set]; el.closest('.fx-m, .fx-color').classList.toggle('off', !el.checked); scheduleSave(); return; }
      if (el.dataset.k === 'name') { if (el.value.trim() && el.value.trim() !== n) cfg.measureNames[n] = el.value.trim(); else delete cfg.measureNames[n]; } else if (el.dataset.k === 'role') { if (el.value === 'line') cfg.measureRole[n] = 'line'; else delete cfg.measureRole[n]; } else cfg.colors[n] = el.value;
      scheduleSave();
    });
    $('colors').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mv]'); if (!b) return;
      const names = orderedMeasures().map((m) => m.name); const n = b.dataset.name; const i = names.indexOf(n); const j = i + +b.dataset.mv;
      if (j < 0 || j >= names.length) return; [names[i], names[j]] = [names[j], names[i]]; cfg.measureOrder = names; drawColors(); scheduleSave();
    });
    $('tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]'); if (!b) return;
      document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('.fx-tab').forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.tab; });
    });
    $('ok').addEventListener('click', async () => { await save(); tableau.extensions.ui.closeDialog('ok'); });
    $('cancel').addEventListener('click', async () => {
      if (original === null) tableau.extensions.settings.erase('config'); else tableau.extensions.settings.set('config', original);
      try { await tableau.extensions.settings.saveAsync(); } catch (e) { /* ignore */ }
      tableau.extensions.ui.closeDialog('cancel');
    });
    $('reset').addEventListener('click', () => { cfg = JSON.parse(JSON.stringify(DEFAULTS)); cfg.measureNames = {}; cfg.measureRole = {}; cfg.measureOrder = []; cfg.hidden = []; cfg.legendOff = []; cfg.refLines = []; cfg.params = []; cfg.paramStyle = {}; cfg.paramLabel = {}; cfg.paramOrder = null; fillSimple(); drawGrains(); drawColors(); drawRefs(); plist.draw(); refresh(); scheduleSave(); });
    $('addRef').addEventListener('click', () => { cfg.refLines.push({ source: 'calc', calc: 'avg', value: '', param: (ctx.numParams || [])[0] || '', label: '', labelPos: 'right', color: '#52514e', style: 'dashed', width: '1.5' }); drawRefs(); scheduleSave(); });
    $('refs').addEventListener('input', (e) => { const el = e.target; const card = el.closest('[data-i]'); if (!card || !el.dataset.f) return; cfg.refLines[+card.dataset.i][el.dataset.f] = el.value; if (el.dataset.f === 'source') drawRefs(); scheduleSave(); });
    $('refs').addEventListener('click', (e) => { const d = e.target.closest('[data-del]'); if (!d) return; cfg.refLines.splice(+d.dataset.del, 1); drawRefs(); scheduleSave(); });
  }
  function orderedList () {
    const want = Array.isArray(cfg.measureOrder) ? cfg.measureOrder : [];
    return (ctx.measures || []).map((m, k) => ({ ...m, k })).sort((a, b) => { const pa = want.indexOf(a.name); const pb = want.indexOf(b.name); return (pa < 0 ? 1e6 + a.k : pa) - (pb < 0 ? 1e6 + b.k : pb); });
  }
  function drawMeasList () {
    const list = orderedList();
    if (list.length < 2) { $('measList').innerHTML = '<p class="fx-hint">Put two or more measures on <b>Value</b> (e.g. Amount, No. of Customers, Transactions) to switch between them.</p>'; return; }
    const first = list.some((m) => m.name === cfg.measure) ? cfg.measure : list[0].name;
    $('measList').innerHTML = '<div class="fx-mlist">' + list.map((m, i) => { const ad = cfg.measureAdds[m.name] !== undefined ? !!cfg.measureAdds[m.name] : !m.distinct; return `<div class="fx-m fx-mm" data-mn="${esc(m.name)}">
      <span class="fx-mv"><button type="button" data-mmv="-1" ${i ? '' : 'disabled'} title="Move up">↑</button><button type="button" data-mmv="1" ${i < list.length - 1 ? '' : 'disabled'} title="Move down">↓</button></span>
      <input type="text" data-k="name" value="${esc(cfg.measureNames[m.name] || '')}" placeholder="${esc(m.name)}" title="Name on the button">
      <label class="fx-check"><input type="checkbox" data-k="adds" ${ad ? 'checked' : ''}> Adds up</label>
      <label class="fx-check"><input type="radio" name="__first" data-k="first" ${m.name === first ? 'checked' : ''}> First</label></div>`; }).join('') + '</div>';
  }
  const opts = (list, v) => list.map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('');
  function drawRefs () {
    const box = $('refs');
    if (!cfg.refLines.length) { box.innerHTML = '<p class="fx-hint">No reference lines yet.</p>'; return; }
    const prms = ctx.numParams || [];
    box.innerHTML = cfg.refLines.map((r, i) => {
      const what = r.source === 'fixed' ? `<label class="fx-field">Value<input type="text" data-f="value" value="${esc(r.value)}" placeholder="e.g. 1500000, 1.5M, 25%"></label>`
        : r.source === 'param' ? (prms.length ? `<label class="fx-field">Parameter<select data-f="param">${opts(prms.map((p) => [p, p]), r.param)}</select></label>` : '<p class="fx-hint" style="flex-basis:100%">No number parameters in this workbook.</p>')
          : `<label class="fx-field">Calculation<select data-f="calc">${opts([['avg', 'Average'], ['median', 'Median'], ['min', 'Minimum'], ['max', 'Maximum']], r.calc)}</select></label>`;
      return `<div class="ref" data-i="${i}">
        <div class="row"><label class="fx-field">Value from<select data-f="source">${opts([['calc', 'Calculation'], ['fixed', 'Fixed number'], ['param', 'Parameter']], r.source)}</select></label>${what}<button type="button" class="x" data-del="${i}" title="Remove">×</button></div>
        <div class="row"><label class="fx-field">Label<input type="text" data-f="label" value="${esc(r.label)}" placeholder="Automatic (e.g. Average 1.2M)"></label><label class="fx-field">Label position<select data-f="labelPos">${opts([['right', 'Right'], ['left', 'Left'], ['none', 'No label']], r.labelPos)}</select></label></div>
        <div class="row"><label class="fx-color">Color <input type="color" data-f="color" value="${esc(r.color || '#52514e')}"></label><label class="fx-field">Line<select data-f="style">${opts([['dashed', 'Dashed'], ['solid', 'Solid'], ['dotted', 'Dotted']], r.style)}</select></label><label class="fx-field">Width<select data-f="width">${opts([['1', '1'], ['1.5', '1.5'], ['2', '2'], ['3', '3']], r.width)}</select></label></div>
        <p class="fx-hint">Use {value} in the label to place the number, e.g. "Target {value}".</p></div>`;
    }).join('');
  }
  function fillSimple () {
    for (const el of form.elements) {
      if (!el.name || !(el.name in cfg) || el.closest('#colors') || el.closest('#grainList') || el.closest('#refs') || el.closest('#paramList')) continue;
      if (el.type === 'checkbox') el.checked = !!cfg[el.name]; else el.value = cfg[el.name];
    }
  }
  function refresh () {
    $('radiusVal').textContent = (+cfg.cornerRadius >= 30 ? 'fully round' : (+cfg.cornerRadius || 0) + ' px'); $('radiusField').hidden = cfg.roundWhere === 'none';
    $('bgColorField').hidden = cfg.background !== 'custom';
    $('tipBgField').hidden = cfg.tipStyle !== 'custom';
    $('btnMeasureField').hidden = cfg.measureMode === 'together';
    $('rangeNField').hidden = cfg.range !== 'lastN';
    $('rangeFromField').hidden = $('rangeToField').hidden = cfg.range !== 'custom';
    $('labelColorInput').style.opacity = cfg.labelColorMode === 'custom' ? 1 : 0.35; $('grainList').classList.toggle('off', !cfg.btnGrain); }
  function drawGrains () { $('grainList').innerHTML = GRAINS.map(([g, t]) => `<label class="fx-check"><input type="checkbox" data-g="${g}" ${cfg.grains.includes(g) ? 'checked' : ''}> ${t}</label>`).join(''); }
  function orderedMeasures () {
    const want = Array.isArray(cfg.measureOrder) ? cfg.measureOrder : [];
    return ctx.members.map((m, k) => ({ ...m, k })).sort((a, b) => { const pa = want.indexOf(a.name); const pb = want.indexOf(b.name); return (pa < 0 ? 1e6 + a.k : pa) - (pb < 0 ? 1e6 + b.k : pb); });
  }
  function drawColors () {
    $('colorsTitle').textContent = ctx.multi ? 'Measures' : 'Colors';
    if (ctx.multi) {
      const list = orderedMeasures();
      const hid = new Set(cfg.hidden);
      $('colors').innerHTML = `<p class="fx-hint">Untick <b>Show</b> to leave a measure out for everyone. Each measure on <b>Value</b> is a series. <b>Stack</b>: part of the bars / area (they add up to the total). <b>Line</b>: drawn on top, not added in (e.g. a total or a target).${ctx.colorIgnored ? ' The dimension on <b>Color</b> is not used while there are several measures.' : ''}</p><div class="fx-mlist">` + list.map((m, i) => `<div class="fx-m fx-m6${hid.has(m.name) ? ' off' : ''}">
        <input type="checkbox" data-m="${esc(m.name)}" data-k="show" ${hid.has(m.name) ? '' : 'checked'} title="Show">
        <input type="color" data-m="${esc(m.name)}" value="${esc(cfg.colors[m.name] || m.color)}" title="Color">
        <input type="text" data-m="${esc(m.name)}" data-k="name" value="${esc(cfg.measureNames[m.name] || '')}" placeholder="${esc(m.name)}" title="Name">
        <select data-m="${esc(m.name)}" data-k="role"><option value="stack">Stack</option><option value="line" ${cfg.measureRole[m.name] === 'line' ? 'selected' : ''}>Line</option></select>
        <span class="fx-mv"><button type="button" data-mv="-1" data-name="${esc(m.name)}" ${i ? '' : 'disabled'} title="Move up">↑</button><button type="button" data-mv="1" data-name="${esc(m.name)}" ${i < list.length - 1 ? '' : 'disabled'} title="Move down">↓</button></span></div>`).join('') + '</div>';
      return;
    }
    if (!ctx.members.length || !ctx.hasColor) { $('colors').innerHTML = '<p class="fx-hint">Put a dimension on <b>Color</b> to split the chart; its members get a color each here.</p>'; return; }
    const hid = new Set(cfg.hidden);
    $('colors').innerHTML = '<p class="fx-hint">Untick <b>Show</b> to leave an item out for everyone (it leaves the legend too).</p><div class="fx-mlist">' + ctx.members.map((m) => `<div class="fx-m fx-m3${hid.has(m.name) ? ' off' : ''}"><input type="checkbox" data-m="${esc(m.name)}" data-k="show" ${hid.has(m.name) ? '' : 'checked'} title="Show"><input type="color" data-m="${esc(m.name)}" value="${esc(cfg.colors[m.name] || m.color)}"><span>${esc(m.name)}</span></div>`).join('') + '</div>';
  }
  function scheduleSave () { clearTimeout(timer); timer = setTimeout(save, 250); }
  async function save () {
    clearTimeout(timer);
    try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); await tableau.extensions.settings.saveAsync(); } catch (e) { console.warn('Could not save settings', e); }
  }
  init().catch((e) => { document.body.innerHTML = '<p style="padding:20px">Could not open the format dialog: ' + esc(e.message || e) + '</p>'; });
})();
