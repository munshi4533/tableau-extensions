/* Format Extension dialog for Time Chart (live preview; Cancel restores). */
/* global tableau */
'use strict';

(function () {
  let DEFAULTS = {};
  let ctx = { members: [] };
  let cfg = {}; let original = null; let timer = 0;
  const form = document.getElementById('form');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NUM = new Set(['totalSize', 'legendSize', 'rangeN', 'cornerRadius', 'weekStart', 'barWidth', 'labelSize', 'axisSize', 'titleSize']);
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
    fillSimple(); drawGrains(); drawColors(); refresh();
    $('dateHint').textContent = ctx.isDate === false ? 'The Date on the sheet is text (e.g. Formatted Date): it is shown as it is. Put a real date (exact date or DAY(date)) on Date to switch between day, week, month, quarter and year.'
      : ctx.native ? `The data on the sheet is by ${ctx.native}: the chart can show ${ctx.native} and coarser levels. Sums and counts add up; distinct counts and averages do not (use a DAY date and a SUM).` : '';
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.closest('#colors') || el.closest('#grainList')) return;
      if (el.name && el.name in DEFAULTS && !['colors', 'grains'].includes(el.name)) {
        cfg[el.name] = el.type === 'checkbox' ? el.checked : (NUM.has(el.name) ? +el.value : el.value);
        refresh(); scheduleSave();
      }
    });
    $('grainList').addEventListener('change', (e) => { const g = e.target.dataset.g; if (!g) return; cfg.grains = GRAINS.map((x) => x[0]).filter((x) => (x === g ? e.target.checked : cfg.grains.includes(x))); scheduleSave(); });
    $('colors').addEventListener('input', (e) => {
      const el = e.target; const n = el.dataset.m; if (n === undefined) return;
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
    $('reset').addEventListener('click', () => { cfg = JSON.parse(JSON.stringify(DEFAULTS)); cfg.measureNames = {}; cfg.measureRole = {}; cfg.measureOrder = []; fillSimple(); drawGrains(); drawColors(); refresh(); scheduleSave(); });
  }
  function fillSimple () {
    for (const el of form.elements) {
      if (!el.name || !(el.name in cfg) || el.closest('#colors') || el.closest('#grainList')) continue;
      if (el.type === 'checkbox') el.checked = !!cfg[el.name]; else el.value = cfg[el.name];
    }
  }
  function refresh () {
    $('radiusVal').textContent = (+cfg.cornerRadius >= 30 ? 'fully round' : (+cfg.cornerRadius || 0) + ' px'); $('radiusField').hidden = cfg.roundWhere === 'none';
    $('bgColorField').hidden = cfg.background !== 'custom';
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
      $('colors').innerHTML = `<p class="fx-hint">Each measure on <b>Value</b> is a series. <b>Stack</b>: part of the bars / area (they add up to the total). <b>Line</b>: drawn on top, not added in (e.g. a total or a target).${ctx.colorIgnored ? ' The dimension on <b>Color</b> is not used while there are several measures.' : ''}</p><div class="fx-mlist">` + list.map((m, i) => `<div class="fx-m">
        <input type="color" data-m="${esc(m.name)}" value="${esc(cfg.colors[m.name] || m.color)}" title="Color">
        <input type="text" data-m="${esc(m.name)}" data-k="name" value="${esc(cfg.measureNames[m.name] || '')}" placeholder="${esc(m.name)}" title="Name">
        <select data-m="${esc(m.name)}" data-k="role"><option value="stack">Stack</option><option value="line" ${cfg.measureRole[m.name] === 'line' ? 'selected' : ''}>Line</option></select>
        <span class="fx-mv"><button type="button" data-mv="-1" data-name="${esc(m.name)}" ${i ? '' : 'disabled'} title="Move up">↑</button><button type="button" data-mv="1" data-name="${esc(m.name)}" ${i < list.length - 1 ? '' : 'disabled'} title="Move down">↓</button></span></div>`).join('') + '</div>';
      return;
    }
    if (!ctx.members.length || !ctx.hasColor) { $('colors').innerHTML = '<p class="fx-hint">Put a dimension on <b>Color</b> to split the chart; its members get a color each here.</p>'; return; }
    $('colors').innerHTML = '<div class="fx-grid">' + ctx.members.map((m) => `<label class="fx-color">${esc(m.name)} <input type="color" data-m="${esc(m.name)}" value="${esc(cfg.colors[m.name] || m.color)}"></label>`).join('') + '</div>';
  }
  function scheduleSave () { clearTimeout(timer); timer = setTimeout(save, 250); }
  async function save () {
    clearTimeout(timer);
    try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); await tableau.extensions.settings.saveAsync(); } catch (e) { console.warn('Could not save settings', e); }
  }
  init().catch((e) => { document.body.innerHTML = '<p style="padding:20px">Could not open the format dialog: ' + esc(e.message || e) + '</p>'; });
})();
