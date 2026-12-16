/* Format Extension dialog for Trend Table (live preview; Cancel restores). */
/* global tableau, ParamBar */
'use strict';

(function () {
  let DEFAULTS = {};
  let ctx = { measures: [], paramList: [] };
  let cfg = {}; let original = null; let timer = 0;
  const form = document.getElementById('form');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NUM = new Set(['weekStart', 'radius', 'colPx', 'titleSize', 'numSize', 'nameSize', 'headSize', 'subtitleSize']);
  const SKIP = new Set(['measures', 'params', 'paramOrder', 'paramStyle', 'paramLabel', 'grains', 'filters', 'closed', 'measure']);
  const GRAINS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']];
  const verMeta = document.querySelector('meta[name="ext-version"]');
  if (verMeta) { const h = document.querySelector('.fx-top p'); if (h) h.textContent += ` · v${verMeta.content}`; }

  async function init () {
    const payload = await tableau.extensions.initializeDialogAsync();
    try { ({ ctx = ctx, defaults: DEFAULTS = {} } = JSON.parse(payload || '{}')); } catch (e) { /* empty */ }
    original = tableau.extensions.settings.get('config') || null;
    let saved = {}; try { saved = original ? JSON.parse(original) : {}; } catch (e) { saved = {}; }
    cfg = JSON.parse(JSON.stringify({ ...DEFAULTS, ...saved }));
    ['measures', 'paramStyle', 'paramLabel'].forEach((k) => { cfg[k] = cfg[k] && typeof cfg[k] === 'object' ? cfg[k] : {}; });
    cfg.grains = Array.isArray(cfg.grains) ? cfg.grains : GRAINS.map((g) => g[0]);
    const plist = ParamBar.formatList($('paramList'), ctx.paramList || [], () => cfg, () => scheduleSave());
    fillSimple(); drawMeasures(); drawGrains(); refresh();
    $('dateHint').textContent = !ctx.isDate ? 'The Date on the sheet is text (e.g. Formatted Date): it is shown as it is. Put a real date (e.g. DAY(effective_dt)) on Date to roll it up to week / month.'
      : ctx.native ? `The data is by ${ctx.native}: the table can show ${ctx.native} and coarser levels.` : '';
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.closest('#measureList') || el.closest('#paramList') || el.closest('#grainList')) return;
      if (el.name && el.name in DEFAULTS && !SKIP.has(el.name)) {
        cfg[el.name] = el.type === 'checkbox' ? el.checked : (NUM.has(el.name) ? +el.value : el.value);
        refresh(); scheduleSave();
      }
    });
    $('measureList').addEventListener('input', (e) => {
      const el = e.target; const id = el.closest('[data-id]') && el.closest('[data-id]').dataset.id; if (!id) return;
      const m = cfg.measures[id] = { ...(cfg.measures[id] || {}) }; const k = el.dataset.k;
      if (k === 'additive') { const dm = (ctx.measures.find((x) => x.id === id) || {}).distinct; if (el.checked === !dm) delete m.additive; else m.additive = el.checked; } else {
        const v = el.type === 'checkbox' ? el.checked : el.value.trim();
        if (v === '' || v === false || (k === 'fmt' && v === 'auto')) delete m[k]; else m[k] = v;
      }
      if (!Object.keys(m).length) delete cfg.measures[id];
      scheduleSave();
    });
    $('grainList').addEventListener('change', (e) => { const g = e.target.dataset.g; if (!g) return; cfg.grains = GRAINS.map((x) => x[0]).filter((x) => (x === g ? e.target.checked : cfg.grains.includes(x))); scheduleSave(); });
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
    $('reset').addEventListener('click', () => {
      cfg = JSON.parse(JSON.stringify(DEFAULTS)); ['measures', 'paramStyle', 'paramLabel'].forEach((k) => { cfg[k] = {}; }); cfg.params = null; cfg.paramOrder = null;
      fillSimple(); drawMeasures(); drawGrains(); plist.draw(); refresh(); scheduleSave();
    });
  }
  function fillSimple () {
    for (const el of form.elements) {
      if (!el.name || !(el.name in cfg) || SKIP.has(el.name) || el.closest('#measureList') || el.closest('#paramList')) continue;
      if (el.type === 'checkbox') el.checked = !!cfg[el.name]; else el.value = String(cfg[el.name]);
    }
  }
  function refresh () {
    $('radiusVal').textContent = (+cfg.radius || 0) + ' px';
    $('customDates').hidden = String(cfg.lastN) !== 'custom'; $('paramList').classList.toggle('off', cfg.showParams === false);
    if (form.elements.lastN) cfg.lastN = cfg.lastN === 'custom' ? 'custom' : +cfg.lastN || 0;
    $('colPxField').hidden = cfg.colWidth !== 'custom'; $('colPxVal').textContent = (+cfg.colPx || 96) + ' px';
    $('bgColorField').hidden = cfg.background !== 'custom';
    $('freezeField').hidden = cfg.background !== 'transparent';
    $('tipBgField').hidden = cfg.tipStyle !== 'custom';
    $('grainList').classList.toggle('off', !cfg.btnGrain);
  }
  function drawGrains () { $('grainList').innerHTML = GRAINS.map(([g, t]) => `<label class="fx-check"><input type="checkbox" data-g="${g}" ${cfg.grains.includes(g) ? 'checked' : ''}> ${t}</label>`).join(''); }
  function drawMeasures () {
    if (!ctx.measures.length) { $('measureList').innerHTML = '<p class="fx-hint">Drag measures onto <b>Values</b> first.</p>'; return; }
    $('measureList').innerHTML = '<div class="fx-mlist">' + ctx.measures.map((m) => {
      const c = cfg.measures[m.id] || {}; const addsNow = c.additive !== undefined ? c.additive !== false : !m.distinct;
      return `<div class="fx-m" data-id="${esc(m.id)}">
        <div class="fx-m1"><input type="color" data-k="color" value="${esc(c.color || m.color)}" title="Heat color"><input type="text" data-k="name" value="${esc(c.name || '')}" placeholder="${esc(m.id)}" title="Name"></div>
        <div class="fx-m2">
          <label>Numbers <select data-k="fmt">${[['auto', m.pct ? 'Auto (%)' : 'As set for the table'], ['tableau', 'As in Tableau'], ['compact', 'Compact'], ['full', 'Full'], ['dec1', '1 decimal'], ['dec2', '2 decimals'], ['pct', 'Percent (pp)'], ['number', 'Number (not %)']].map(([v, t]) => `<option value="${v}" ${(c.fmt || 'auto') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="ck"><input type="checkbox" data-k="additive" ${addsNow ? 'checked' : ''}> Adds up <small>(sum / count${m.distinct ? '; this one is a distinct count' : ''})</small></label>
          <label class="ck" title="An increase is bad (red), a drop is good (green)"><input type="checkbox" data-k="lower" ${c.lower ? 'checked' : ''}> Lower is better</label>
        </div></div>`;
    }).join('') + '</div>';
  }
  function scheduleSave () { clearTimeout(timer); timer = setTimeout(save, 250); }
  async function save () {
    clearTimeout(timer);
    try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); await tableau.extensions.settings.saveAsync(); } catch (e) { console.warn('Could not save settings', e); }
  }
  init().catch((e) => { document.body.innerHTML = '<p style="padding:20px">Could not open the format dialog: ' + esc(e.message || e) + '</p>'; });
})();
