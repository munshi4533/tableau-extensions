/* Format Extension dialog for Balance Chart (live preview; Cancel restores). */
/* global tableau */
'use strict';

(function () {
  let DEFAULTS = {};
  let ctx = { members: [] };
  let cfg = {}; let original = null; let timer = 0;
  const form = document.getElementById('form');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NUM = new Set(['rangeN', 'cornerRadius', 'weekStart', 'barWidth', 'labelSize', 'axisSize', 'titleSize', 'bigSize', 'chipSize', 'panelSize', 'changeDecimals', 'lineWidth', 'panelWidth']);
  const SKIP = new Set(['names', 'colors', 'order', 'hidden', 'grains', 'changes']);
  const GRAINS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']];
  const verMeta = document.querySelector('meta[name="ext-version"]');
  if (verMeta) { const h = document.querySelector('.fx-top p'); if (h) h.textContent += ` · v${verMeta.content}`; }

  async function init () {
    const payload = await tableau.extensions.initializeDialogAsync();
    try { ({ ctx = ctx, defaults: DEFAULTS = {} } = JSON.parse(payload || '{}')); } catch (e) { /* empty */ }
    original = tableau.extensions.settings.get('config') || null;
    let saved = {}; try { saved = original ? JSON.parse(original) : {}; } catch (e) { saved = {}; }
    cfg = JSON.parse(JSON.stringify({ ...DEFAULTS, ...saved }));
    if (cfg.chartType === 'pct') { cfg.chartType = 'area'; cfg.mode = 'pct'; } // 1.0.x: 100% was a chart type
    normalize();
    fillSimple(); drawAccounts(); drawChecks(); refresh();
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.closest('#accList') || el.closest('#grainList') || el.closest('#changeList')) return;
      if (el.name && el.name in DEFAULTS && !SKIP.has(el.name)) {
        cfg[el.name] = el.type === 'checkbox' ? el.checked : (NUM.has(el.name) ? +el.value : el.value);
        refresh(); scheduleSave();
      }
    });
    $('accList').addEventListener('input', onAccInput);
    $('accList').addEventListener('click', onAccClick);
    $('grainList').addEventListener('change', (e) => { const g = e.target.dataset.g; if (!g) return; cfg.grains = GRAINS.map((x) => x[0]).filter((x) => (x === g ? e.target.checked : cfg.grains.includes(x))); scheduleSave(); });
    $('changeList').addEventListener('change', (e) => { const g = e.target.dataset.c; if (!g) return; cfg.changes = GRAINS.map((x) => x[0]).filter((x) => (x === g ? e.target.checked : cfg.changes.includes(x))); scheduleSave(); });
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
    $('reset').addEventListener('click', () => { cfg = JSON.parse(JSON.stringify(DEFAULTS)); normalize(); fillSimple(); drawAccounts(); drawChecks(); refresh(); scheduleSave(); });
  }
  function normalize () {
    cfg.names = cfg.names && typeof cfg.names === 'object' ? cfg.names : {};
    cfg.colors = cfg.colors && typeof cfg.colors === 'object' ? cfg.colors : {};
    cfg.hidden = Array.isArray(cfg.hidden) ? cfg.hidden : [];
    cfg.grains = Array.isArray(cfg.grains) ? cfg.grains : GRAINS.map((g) => g[0]);
    cfg.changes = Array.isArray(cfg.changes) ? cfg.changes : ['day', 'week', 'month', 'year'];
    const ids = ctx.members.map((m) => m.id);
    const ord = (Array.isArray(cfg.order) ? cfg.order : []).filter((id) => ids.includes(id));
    ids.forEach((id) => { if (!ord.includes(id)) ord.push(id); });
    cfg.order = ord;
  }
  function fillSimple () {
    for (const el of form.elements) {
      if (!el.name || !(el.name in cfg) || SKIP.has(el.name) || el.closest('#accList')) continue;
      if (el.type === 'checkbox') el.checked = !!cfg[el.name]; else el.value = cfg[el.name];
    }
  }
  function refresh () {
    $('radiusVal').textContent = (+cfg.cornerRadius >= 30 ? 'fully round' : (+cfg.cornerRadius || 0) + ' px'); $('radiusField').hidden = cfg.roundWhere === 'none';
    $('bgColorField').hidden = cfg.background !== 'custom';
    $('rangeNField').hidden = cfg.range !== 'lastN';
    $('rangeFromField').hidden = $('rangeToField').hidden = cfg.range !== 'custom';
    $('grainList').classList.toggle('off', !cfg.btnGrain); $('changeList').classList.toggle('off', !cfg.showChanges);
  }
  function drawChecks () {
    $('grainList').innerHTML = GRAINS.map(([g, t]) => `<label class="fx-check"><input type="checkbox" data-g="${g}" ${cfg.grains.includes(g) ? 'checked' : ''}> ${t}</label>`).join('');
    $('changeList').innerHTML = GRAINS.map(([g, t]) => `<label class="fx-check"><input type="checkbox" data-c="${g}" ${cfg.changes.includes(g) ? 'checked' : ''}> ${t}</label>`).join('');
  }
  const byId = (id) => ctx.members.find((m) => m.id === id);
  function drawAccounts () {
    const box = $('accList');
    if (!ctx.members.length) { box.innerHTML = '<p class="fx-hint">Drag your account balances onto <b>Accounts</b> on the Marks card first; they show up here.</p>'; return; }
    box.innerHTML = cfg.order.map((id, pos) => {
      const m = byId(id); if (!m) return '';
      const hid = cfg.hidden.includes(id);
      return `<div class="kcard${hid ? ' off' : ''}" data-id="${esc(id)}">
        <div class="kcard-head"><button type="button" class="mv" data-mv="-1" ${pos === 0 ? 'disabled' : ''} title="Move up (lower in the stack)">↑</button><button type="button" class="mv" data-mv="1" ${pos === cfg.order.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
          <input type="color" data-f="color" value="${esc(cfg.colors[id] || m.color)}" title="Color">
          <input type="text" data-f="name" value="${esc(cfg.names[id] || '')}" placeholder="${esc(m.raw)}" style="flex:1;font:inherit;padding:4px 7px;border:1px solid var(--field);border-radius:6px">
          <label class="fx-check" style="margin:0"><input type="checkbox" data-f="show" ${hid ? '' : 'checked'}> Show</label></div></div>`;
    }).join('');
  }
  function onAccInput (e) {
    const card = e.target.closest('[data-id]'); const f = e.target.dataset.f; if (!card || !f) return;
    const id = card.dataset.id;
    if (f === 'name') { const v = e.target.value.trim(); if (v && v !== byId(id).raw) cfg.names[id] = v; else delete cfg.names[id]; }
    if (f === 'color') cfg.colors[id] = e.target.value;
    if (f === 'show') { cfg.hidden = cfg.hidden.filter((x) => x !== id); if (!e.target.checked) cfg.hidden.push(id); card.classList.toggle('off', !e.target.checked); }
    scheduleSave();
  }
  function onAccClick (e) {
    const mv = e.target.closest('[data-mv]'); if (!mv) return;
    const id = mv.closest('[data-id]').dataset.id; const o = cfg.order; const i = o.indexOf(id); const j = i + +mv.dataset.mv;
    if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; drawAccounts(); scheduleSave();
  }
  function scheduleSave () { clearTimeout(timer); timer = setTimeout(save, 250); }
  async function save () {
    clearTimeout(timer);
    try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); await tableau.extensions.settings.saveAsync(); } catch (e) { console.warn('Could not save settings', e); }
  }
  init().catch((e) => { document.body.innerHTML = '<p style="padding:20px">Could not open the format dialog: ' + esc(e.message || e) + '</p>'; });
})();
