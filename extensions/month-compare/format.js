/* Format Extension dialog for Month Compare (live preview; Cancel restores). */
/* global tableau */
'use strict';

(function () {
  let DEFAULTS = {};
  let ctx = {};
  let cfg = {}; let original = null; let timer = 0;
  const form = document.getElementById('form');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NUM = new Set(['mtdWidth', 'lmWidth', 'l3Width', 'titleSize', 'bigSize', 'axisSize', 'legendSize']);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const verMeta = document.querySelector('meta[name="ext-version"]');
  if (verMeta) { const h = document.querySelector('.fx-top p'); if (h) h.textContent += ` · v${verMeta.content}`; }

  async function init () {
    const payload = await tableau.extensions.initializeDialogAsync();
    try { ({ ctx = ctx, defaults: DEFAULTS = {} } = JSON.parse(payload || '{}')); } catch (e) { /* empty */ }
    original = tableau.extensions.settings.get('config') || null;
    let saved = {}; try { saved = original ? JSON.parse(original) : {}; } catch (e) { saved = {}; }
    cfg = JSON.parse(JSON.stringify({ ...DEFAULTS, ...saved }));
    document.querySelectorAll('select.sty').forEach((s) => { s.innerHTML = [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted'], ['longdash', 'Long dash']].map(([v, t]) => `<option value="${v}">${t}</option>`).join(''); });
    document.querySelectorAll('select.wid').forEach((s) => { s.innerHTML = [1, 1.5, 2, 2.5, 3, 4].map((v) => `<option value="${v}">${v} px</option>`).join(''); });
    $('kpiName').placeholder = ctx.kpiRaw || 'The KPI on the sheet';
    $('kpiHint').textContent = ctx.kpiRaw ? `On the sheet: ${ctx.kpiRaw}. The data runs from ${ctx.lo} to ${ctx.hi}.` : 'Drag a measure onto KPI first.';
    $('cumHint').hidden = !ctx.distinctSum;
    // the months, named from the latest date
    if (ctx.hi) {
      const d = new Date(ctx.hi + 'T00:00:00Z'); const cur = d.getUTCFullYear() * 12 + d.getUTCMonth(); const n = (k) => MON[((k % 12) + 12) % 12];
      const o = $('l3Mode').options; o[0].textContent = `The 3 months before last month (${n(cur - 4)}, ${n(cur - 3)}, ${n(cur - 2)})`; o[1].textContent = `The 3 months before this month (${n(cur - 3)}, ${n(cur - 2)}, ${n(cur - 1)})`;
      $('l3Hint').textContent = `This month = ${n(cur)} (the month of the latest date), last month = ${n(cur - 1)}. Keep at least the last 5 months on the sheet.`;
    }
    fillSimple(); refresh();
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.name && el.name in DEFAULTS) {
        cfg[el.name] = el.type === 'checkbox' ? el.checked : (NUM.has(el.name) ? +el.value : el.value);
        refresh(); scheduleSave();
      }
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
    $('reset').addEventListener('click', () => { cfg = JSON.parse(JSON.stringify(DEFAULTS)); fillSimple(); refresh(); scheduleSave(); });
  }
  function fillSimple () {
    for (const el of form.elements) {
      if (!el.name || !(el.name in cfg)) continue;
      if (el.type === 'checkbox') el.checked = !!cfg[el.name]; else el.value = cfg[el.name];
    }
  }
  function refresh () {
    $('bgColorField').hidden = cfg.background !== 'custom';
  }
  function scheduleSave () { clearTimeout(timer); timer = setTimeout(save, 250); }
  async function save () {
    clearTimeout(timer);
    try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); await tableau.extensions.settings.saveAsync(); } catch (e) { console.warn('Could not save settings', e); }
  }
  init().catch((e) => { document.body.innerHTML = '<p style="padding:20px">Could not open the format dialog: ' + esc(e.message || e) + '</p>'; });
})();
