/* Format Extension dialog for Flow Funnel (live preview; Cancel restores). */
/* global tableau */
'use strict';

(function () {
  let DEFAULTS = {}; let PALETTE = [];
  let ctx = { steps: [], measures: [] };
  let cfg = {};
  let original = null;
  let timer = 0;
  const form = document.getElementById('form');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NUM = new Set(['nameSize', 'valueSize', 'titleSize']);
  const OBJ = new Set(['stepCfg', 'valueCfg', 'measureCfg', 'main', 'closed', 'views', 'measureOrder', 'filters']);
  const VIEWS = [['exits', 'Funnel with exits'], ['flow', 'Flow (ribbons)'], ['tree', 'Decomposition tree'], ['table', 'Tree table']];
  const SORTS = [['largest', 'Largest first'], ['smallest', 'Smallest first'], ['az', 'A → Z'], ['za', 'Z → A'], ['data', 'As in the data'], ['custom', 'My order (below)']];

  const verMeta = document.querySelector('meta[name="ext-version"]');
  if (verMeta) { const h = document.querySelector('.fx-top p'); if (h) h.textContent += ` · v${verMeta.content}`; }

  async function init () {
    const payload = await tableau.extensions.initializeDialogAsync();
    try { ({ ctx = ctx, defaults: DEFAULTS = {}, palette: PALETTE = [] } = JSON.parse(payload || '{}')); } catch (e) { /* empty */ }
    original = tableau.extensions.settings.get('config') || null;
    let saved = {};
    try { saved = original ? JSON.parse(original) : {}; } catch (e) { saved = {}; }
    cfg = JSON.parse(JSON.stringify({ ...DEFAULTS, ...saved }));
    ['stepCfg', 'valueCfg', 'measureCfg', 'main'].forEach((k) => { cfg[k] = cfg[k] && typeof cfg[k] === 'object' ? cfg[k] : {}; });
    ['views', 'closed', 'measureOrder'].forEach((k) => { cfg[k] = Array.isArray(cfg[k]) ? cfg[k] : (DEFAULTS[k] || []); });

    drawAll();
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.closest('#steps, #measures, #viewList')) return;
      if (el.name && el.name in DEFAULTS && !OBJ.has(el.name)) {
        cfg[el.name] = el.type === 'checkbox' ? el.checked : (NUM.has(el.name) ? +el.value : el.value);
        refresh(); scheduleSave();
      }
    });
    $('steps').addEventListener('input', onStepInput);
    $('steps').addEventListener('change', onStepInput);
    $('steps').addEventListener('click', onStepClick);
    $('measures').addEventListener('input', onMeasureInput);
    $('measures').addEventListener('click', onMeasureClick);
    $('viewList').addEventListener('change', (e) => {
      const v = e.target.dataset.view; if (!v) return;
      const on = new Set(cfg.views); if (e.target.checked) on.add(v); else on.delete(v);
      if (!on.size) { e.target.checked = true; return; } // keep at least one
      cfg.views = VIEWS.map(([x]) => x).filter((x) => on.has(x)); scheduleSave();
    });
    $('resetMain').addEventListener('click', () => { cfg.main = {}; note('The funnel follows the biggest branch again.'); scheduleSave(); });
    $('resetClosed').addEventListener('click', () => { cfg.closed = []; note('All boxes open.'); scheduleSave(); });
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
    $('reset').addEventListener('click', () => { cfg = JSON.parse(JSON.stringify(DEFAULTS)); drawAll(); scheduleSave(); });
  }
  function note (t) { $('pathNote').textContent = t; }
  function drawAll () { fillSimple(); drawSteps(); drawMeasures(); drawViews(); refresh(); }
  function fillSimple () {
    for (const el of form.elements) {
      if (!el.name || !(el.name in cfg) || OBJ.has(el.name) || el.closest('#steps, #measures, #viewList')) continue;
      if (el.type === 'checkbox') el.checked = !!cfg[el.name]; else el.value = cfg[el.name];
    }
  }
  function refresh () { $('bgColorField').hidden = cfg.background !== 'custom'; }
  function drawViews () {
    $('viewList').innerHTML = VIEWS.map(([v, t]) => `<label class="fx-check"><input type="checkbox" data-view="${v}" ${cfg.views.includes(v) ? 'checked' : ''}> ${t}</label>`).join('');
  }

  // ---- steps: name, only under (an earlier step's values), order of the values, names and colors of the values
  const sc = (k) => (cfg.stepCfg[k] = cfg.stepCfg[k] || {});
  const vc = (k, v) => { const m = (cfg.valueCfg[k] = cfg.valueCfg[k] || {}); return (m[v] = m[v] || {}); };
  function valueOrder (s) {
    const c = cfg.stepCfg[s.key] || {}; const order = Array.isArray(c.order) ? c.order : [];
    const pos = (v) => { const i = order.indexOf(v); return i < 0 ? 1e6 + s.values.indexOf(v) : i; };
    return s.values.slice().sort((a, b) => pos(a) - pos(b));
  }
  function drawSteps () {
    const box = $('steps');
    if (!ctx.steps.length) { box.innerHTML = '<p class="fx-hint">Drag the dimensions to split by onto <b>Steps</b> on the Marks card first.</p>'; return; }
    box.innerHTML = ctx.steps.map((s, i) => {
      const c = cfg.stepCfg[s.key] || {}; const only = c.only || {};
      const earlier = ctx.steps.slice(0, i);
      const dep = earlier.find((e) => e.key === only.step);
      const sort = c.sort || 'largest';
      const vals = sort === 'custom' ? valueOrder(s) : s.values;
      return `<div class="kcard" data-key="${esc(s.key)}">
        <div class="kcard-head"><span class="nm">${i + 1}. ${esc(c.label || s.name)}</span><span class="tag">${esc(s.key)}</span></div>
        <div class="row">
          <label class="fx-field">Name<input type="text" data-f="label" value="${esc(c.label || '')}" placeholder="${esc(s.name)}"></label>
          <label class="fx-field">Order of the boxes<select data-f="sort">${SORTS.map(([v, t]) => `<option value="${v}" ${v === sort ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          ${i ? `<label class="fx-field">Only under<select data-f="onlyStep"><option value="">Everywhere</option>${earlier.map((e) => `<option value="${esc(e.key)}" ${dep && dep.key === e.key ? 'selected' : ''}>${esc((cfg.stepCfg[e.key] || {}).label || e.name)} =</option>`).join('')}</select></label>` : ''}
        </div>
        ${dep ? `<div class="ff-only">${dep.values.map((v) => `<label class="fx-check"><input type="checkbox" data-only="${esc(v)}" ${(only.values || []).includes(v) ? 'checked' : ''}> ${esc(v)}</label>`).join('')}</div>${(only.values || []).length ? '' : '<p class="fx-hint warn">Tick the values this step splits under (none ticked = everywhere).</p>'}` : ''}
        <div class="ff-sub">Boxes${sort === 'custom' ? ' (move with ▲ ▼)' : ''} · name · color</div>
        <div class="ff-vals">${vals.map((v, j) => { const x = ((cfg.valueCfg[s.key] || {})[v]) || {}; return `<div class="ff-val" data-v="${esc(v)}">
          ${sort === 'custom' ? `<button type="button" class="mv" data-mv="-1" ${j === 0 ? 'disabled' : ''}>▲</button><button type="button" class="mv" data-mv="1" ${j === vals.length - 1 ? 'disabled' : ''}>▼</button>` : '<span></span><span></span>'}
          <span class="nm" title="${esc(v)}">${esc(v)}</span><input type="text" data-vf="label" value="${esc(x.label || '')}" placeholder="${esc(v)}">
          <input type="color" data-vf="color" value="${esc(x.color || '#8c9099')}" class="${x.color ? '' : 'auto'}" title="${x.color ? 'Color' : 'Automatic color: pick one to set it'}">
          <button type="button" class="x" data-clear="1" title="Automatic color" ${x.color ? '' : 'hidden'}>×</button></div>`; }).join('')}</div>
      </div>`;
    }).join('');
  }
  function onStepInput (e) {
    const el = e.target; const card = el.closest('[data-key]'); if (!card) return;
    const k = card.dataset.key; const s = ctx.steps.find((x) => x.key === k);
    if (el.dataset.f === 'label' && e.type === 'input') { sc(k).label = el.value; card.querySelector('.nm').textContent = `${ctx.steps.indexOf(s) + 1}. ${el.value || s.name}`; scheduleSave(); return; }
    if (e.type !== 'change' && el.type !== 'color' && el.type !== 'text') return;
    if (el.dataset.f === 'sort') { sc(k).sort = el.value; if (el.value === 'custom' && !Array.isArray(sc(k).order)) sc(k).order = s.values.slice(); drawSteps(); scheduleSave(); return; }
    if (el.dataset.f === 'onlyStep') { if (el.value) sc(k).only = { step: el.value, values: [] }; else delete sc(k).only; drawSteps(); scheduleSave(); return; }
    if (el.dataset.only !== undefined && e.type === 'change') {
      const o = sc(k).only || { values: [] }; const set = new Set(o.values || []);
      if (el.checked) set.add(el.dataset.only); else set.delete(el.dataset.only);
      o.values = [...set]; sc(k).only = o; drawSteps(); scheduleSave(); return;
    }
    const row = el.closest('[data-v]'); if (!row || !el.dataset.vf) return;
    if (el.dataset.vf === 'label' && e.type === 'input') { vc(k, row.dataset.v).label = el.value; scheduleSave(); return; }
    if (el.dataset.vf === 'color' && e.type === 'input') { vc(k, row.dataset.v).color = el.value; el.classList.remove('auto'); row.querySelector('[data-clear]').hidden = false; scheduleSave(); }
  }
  function onStepClick (e) {
    const card = e.target.closest('[data-key]'); if (!card) return;
    const k = card.dataset.key; const s = ctx.steps.find((x) => x.key === k);
    const clr = e.target.closest('[data-clear]');
    if (clr) { const v = clr.closest('[data-v]').dataset.v; delete vc(k, v).color; drawSteps(); scheduleSave(); return; }
    const b = e.target.closest('[data-mv]'); if (!b) return;
    const list = valueOrder(s); const v = b.closest('[data-v]').dataset.v; const i = list.indexOf(v); const j = i + (+b.dataset.mv);
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]]; sc(k).order = list; drawSteps(); scheduleSave();
  }

  // ---- measures: order (the buttons), names, the start one
  function orderedMeasures () {
    const want = cfg.measureOrder || [];
    return ctx.measures.map((m, i) => ({ ...m, i })).sort((a, b) => { const pa = want.indexOf(a.key); const pb = want.indexOf(b.key); return (pa < 0 ? 1e6 + a.i : pa) - (pb < 0 ? 1e6 + b.i : pb); });
  }
  function drawMeasures () {
    const box = $('measures'); const list = orderedMeasures();
    if (!list.length) { box.innerHTML = '<p class="fx-hint">Drag a measure onto <b>Values</b> on the Marks card first.</p>'; return; }
    const start = cfg.measure && list.some((m) => m.key === cfg.measure) ? cfg.measure : list[0].key;
    box.innerHTML = list.map((m, i) => { const c = cfg.measureCfg[m.key] || {}; return `<div class="kcard" data-key="${esc(m.key)}">
      <div class="kcard-head"><button type="button" class="mv" data-mv="-1" ${i === 0 ? 'disabled' : ''}>▲</button><button type="button" class="mv" data-mv="1" ${i === list.length - 1 ? 'disabled' : ''}>▼</button><span class="nm">${esc(c.label || m.name)}</span><span class="tag">${esc(m.key)}</span></div>
      <div class="row"><label class="fx-field">Name<input type="text" data-f="label" value="${esc(c.label || '')}" placeholder="${esc(m.name)}"></label>
      <label class="fx-check"><input type="radio" name="__start" data-start="1" ${m.key === start ? 'checked' : ''}> Show first</label></div></div>`; }).join('');
  }
  function onMeasureInput (e) {
    const el = e.target; const card = el.closest('[data-key]'); if (!card) return;
    const k = card.dataset.key;
    if (el.dataset.f === 'label') { (cfg.measureCfg[k] = cfg.measureCfg[k] || {}).label = el.value; card.querySelector('.nm').textContent = el.value || ctx.measures.find((m) => m.key === k).name; scheduleSave(); }
    if (el.dataset.start) { cfg.measure = k; scheduleSave(); }
  }
  function onMeasureClick (e) {
    const b = e.target.closest('[data-mv]'); if (!b) return;
    const keys = orderedMeasures().map((m) => m.key); const i = keys.indexOf(b.closest('[data-key]').dataset.key); const j = i + (+b.dataset.mv);
    if (j < 0 || j >= keys.length) return;
    [keys[i], keys[j]] = [keys[j], keys[i]]; cfg.measureOrder = keys; drawMeasures(); scheduleSave();
  }

  function scheduleSave () { clearTimeout(timer); timer = setTimeout(save, 250); }
  async function save () {
    clearTimeout(timer);
    try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); await tableau.extensions.settings.saveAsync(); } catch (e) { console.warn('Could not save settings', e); }
  }

  init().catch((e) => { document.body.innerHTML = '<p style="padding:20px">Could not open the format dialog: ' + esc(e.message || e) + '</p>'; });
})();
