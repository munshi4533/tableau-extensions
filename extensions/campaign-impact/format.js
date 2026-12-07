/* Format Extension dialog for Campaign Impact (live preview; Cancel restores). */
/* global tableau */
'use strict';

(function () {
  let DEFAULTS = {};
  let ctx = { measures: [], params: [] };
  let cfg = {}; let original = null; let timer = 0;
  const form = document.getElementById('form');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NUM = new Set(['nowDays', 'cornerRadius', 'barWidth', 'weekStart', 'titleSize', 'bigSize', 'axisSize']);
  const SKIP = new Set(['names', 'grains']);
  const verMeta = document.querySelector('meta[name="ext-version"]');
  if (verMeta) { const h = document.querySelector('.fx-top p'); if (h) h.textContent += ` · v${verMeta.content}`; }

  async function init () {
    const payload = await tableau.extensions.initializeDialogAsync();
    try { ({ ctx = ctx, defaults: DEFAULTS = {} } = JSON.parse(payload || '{}')); } catch (e) { /* empty */ }
    original = tableau.extensions.settings.get('config') || null;
    let saved = {}; try { saved = original ? JSON.parse(original) : {}; } catch (e) { saved = {}; }
    cfg = JSON.parse(JSON.stringify({ ...DEFAULTS, ...saved }));
    cfg.names = cfg.names || {};
    $('startParam').innerHTML = '<option value="">None (use the date)</option>' + (ctx.params || []).map((p) => `<option>${esc(p)}</option>`).join('');
    $('startMeasure').innerHTML = '<option value="">The first measure</option>' + ctx.measures.map((m) => `<option value="${esc(m.id)}">${esc(cfg.names[m.id] || m.raw)}</option>`).join('');
    $('dataHint').textContent = ctx.lo ? `The data on the sheet runs from ${ctx.lo} to ${ctx.hi}.` : '';
    drawMeasures(); fillSimple(); refresh();
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.closest('#measureList')) return;
      if (el.name && el.name in DEFAULTS && !SKIP.has(el.name)) {
        cfg[el.name] = el.type === 'checkbox' ? el.checked : (NUM.has(el.name) ? +el.value : el.value);
        refresh(); scheduleSave();
      }
    });
    $('measureList').addEventListener('input', (e) => {
      const id = e.target.dataset.id; if (!id) return; const m = ctx.measures.find((x) => x.id === id);
      const v = e.target.value.trim(); if (v && v !== m.raw) cfg.names[id] = v; else delete cfg.names[id];
      [...$('startMeasure').options].forEach((o) => { if (o.value === id) o.textContent = v || m.raw; });
      scheduleSave();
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
    $('reset').addEventListener('click', () => { const keep = cfg.campaignStart; cfg = JSON.parse(JSON.stringify(DEFAULTS)); cfg.campaignStart = keep; cfg.names = {}; drawMeasures(); fillSimple(); refresh(); scheduleSave(); });
  }
  function drawMeasures () {
    $('measureList').innerHTML = ctx.measures.length ? '<div class="fx-cols" style="grid-template-columns:1fr 1.3fr"><span class="h">On the sheet</span><span class="h">Name</span>' + ctx.measures.map((m) => `<span class="n" title="${esc(m.id)}">${esc(m.raw)}</span><input type="text" data-id="${esc(m.id)}" value="${esc(cfg.names[m.id] || '')}" placeholder="${esc(m.raw)}">`).join('') + '</div>' : '<p class="fx-hint">Drag a measure onto <b>Measures</b> first.</p>';
  }
  function fillSimple () {
    for (const el of form.elements) {
      if (!el.name || !(el.name in cfg) || SKIP.has(el.name) || el.closest('#measureList')) continue;
      if (el.type === 'checkbox') el.checked = !!cfg[el.name]; else el.value = cfg[el.name];
    }
  }
  function refresh () {
    $('radiusVal').textContent = (+cfg.cornerRadius >= 30 ? 'fully round' : (+cfg.cornerRadius || 0) + ' px');
    $('bgColorField').hidden = cfg.background !== 'custom';
    $('campaignStart').disabled = !!cfg.startParam;
  }
  function scheduleSave () { clearTimeout(timer); timer = setTimeout(save, 250); }
  async function save () {
    clearTimeout(timer);
    try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); await tableau.extensions.settings.saveAsync(); } catch (e) { console.warn('Could not save settings', e); }
  }
  init().catch((e) => { document.body.innerHTML = '<p style="padding:20px">Could not open the format dialog: ' + esc(e.message || e) + '</p>'; });
})();
