/* Format Extension dialog for KPI Table (live preview; Cancel restores). */
/* global tableau */
'use strict';

(function () {
  let DEFAULTS = {};
  let ctx = { metrics: [], params: [] };
  let cfg = {}; let original = null; let timer = 0;
  const form = document.getElementById('form');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NUM = new Set(['topN', 'colPx', 'radius', 'titleSize', 'numSize', 'nameSize', 'headSize', 'nameMax']);
  const BOOL = new Set(['wrapNames']);
  const SKIP = new Set(['sameParam', 'sameEnd', 'metrics', 'params', 'paramStyle', 'paramLabel', 'paramOrder', 'groupShow', 'valueText', 'metricOrder', 'durationParam']);
  const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  const pOrder = () => { const byName = ctx.params.slice().sort((a, b) => natural(a.name, b.name)); if (!Array.isArray(cfg.paramOrder)) return byName; const pos = (p) => { const i = cfg.paramOrder.indexOf(p.name); return i < 0 ? 1e6 + byName.indexOf(p) : i; }; return byName.sort((a, b) => pos(a) - pos(b)); };
  const verMeta = document.querySelector('meta[name="ext-version"]');
  if (verMeta) { const h = document.querySelector('.fx-top p'); if (h) h.textContent += ` · v${verMeta.content}`; }

  async function init () {
    const payload = await tableau.extensions.initializeDialogAsync();
    try { ({ ctx = ctx, defaults: DEFAULTS = {} } = JSON.parse(payload || '{}')); } catch (e) { /* empty */ }
    original = tableau.extensions.settings.get('config') || null;
    let saved = {}; try { saved = original ? JSON.parse(original) : {}; } catch (e) { saved = {}; }
    cfg = JSON.parse(JSON.stringify({ ...DEFAULTS, ...saved }));
    ['metrics', 'paramStyle', 'paramLabel', 'groupShow', 'valueText'].forEach((k) => { cfg[k] = cfg[k] && typeof cfg[k] === 'object' ? cfg[k] : {}; });
    fillDurParam();
    $('periodHint').textContent = ctx.periods ? `The sheet has ${ctx.periods} periods.` : '';
    drawMetrics(); drawParams(); fillSimple(); refresh(); drawGroups();
    $('durParam').addEventListener('change', () => { cfg.durationParam = $('durParam').value; drawGroups(); scheduleSave(); });
    $('sameParamSel').addEventListener('change', () => { cfg.sameParam = $('sameParamSel').value; sameHint(); scheduleSave(); });
    $('sameEndSel').addEventListener('change', () => { cfg.sameEnd = $('sameEndSel').value; sameHint(); scheduleSave(); });
    fillSame();
    $('metricList').addEventListener('change', (e) => { if (e.target.dataset.k === 'group') drawGroups(); });
    $('valueTexts').addEventListener('input', (e) => {
      const el = e.target; if (!el.dataset.vt) return; const v = el.dataset.vt; const t = el.value.trim();
      if (!t || t === v) delete cfg.valueText[v]; else cfg.valueText[v] = t;
      scheduleSave();
    });
    $('groupRules').addEventListener('change', (e) => {
      const el = e.target; const row = el.closest('[data-g]'); if (!row) return; const g = row.dataset.g;
      const vals = durVals(); const on = [...row.querySelectorAll('input[data-v]')].filter((x) => x.checked).map((x) => x.dataset.v);
      if (on.length === vals.length) delete cfg.groupShow[g]; else cfg.groupShow[g] = on;
      scheduleSave();
    });
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.closest('#metricList') || el.closest('#paramList')) return;
      if (el.name && el.name in DEFAULTS && !SKIP.has(el.name)) {
        cfg[el.name] = el.type === 'checkbox' ? el.checked : BOOL.has(el.name) ? el.value === 'true' : (NUM.has(el.name) ? +el.value : el.value);
        refresh(); scheduleSave();
      }
    });
    $('metricList').addEventListener('input', (e) => {
      const el = e.target; const id = el.closest('[data-id]') && el.closest('[data-id]').dataset.id; if (!id) return;
      const m = cfg.metrics[id] = { ...(cfg.metrics[id] || {}) };
      const k = el.dataset.k; const v = el.type === 'checkbox' ? el.checked : el.value.trim();
      if (v === '' || v === false || (k === 'fmt' && v === 'auto')) delete m[k]; else m[k] = v;
      if (k === 'color') m.color = el.value;
      if (!Object.keys(m).length) delete cfg.metrics[id];
      scheduleSave();
    });
    $('metricList').addEventListener('click', (e) => {
      if (e.target.id === 'mReset') { setMOrder(ctx.metrics.map((m) => m.id)); return; }
      const b = e.target.closest('[data-mm]'); if (!b) return;
      const id = b.closest('[data-id]').dataset.id; const ids = mOrder().map((m) => m.id); const i = ids.indexOf(id); const j = i + +b.dataset.mm;
      if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; setMOrder(ids);
    });
    PointerSort.attach($('metricList'), { handle: '.fx-grip', row: '.fx-m', idOf: (r) => r.dataset.id,
      onDrop: (id, target, after) => { const ids = mOrder().map((m) => m.id).filter((x) => x !== id); ids.splice(ids.indexOf(target) + (after ? 1 : 0), 0, id); setMOrder(ids); } });
    $('paramList').addEventListener('input', (e) => {
      const el = e.target; const name = el.closest('[data-p]') && el.closest('[data-p]').dataset.p; if (!name) return;
      const k = el.dataset.k;
      if (k === 'show') {
        const cur = Array.isArray(cfg.params) ? cfg.params.slice() : ctx.params.filter((p) => p.list).map((p) => p.name);
        const next = el.checked ? [...new Set([...cur, name])] : cur.filter((n) => n !== name);
        cfg.params = ctx.params.map((p) => p.name).filter((n) => next.includes(n)); // keep the workbook order
      }
      if (k === 'style') { if (el.value === 'auto') delete cfg.paramStyle[name]; else cfg.paramStyle[name] = el.value; }
      if (k === 'label') { if (el.value === name) delete cfg.paramLabel[name]; else cfg.paramLabel[name] = el.value; }
      scheduleSave();
    });
    $('paramList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mv]'); if (!b) return;
      const name = b.closest('[data-p]').dataset.p; const names = pOrder().map((p) => p.name); const i = names.indexOf(name); const j = i + +b.dataset.mv;
      if (j < 0 || j >= names.length) return;
      [names[i], names[j]] = [names[j], names[i]]; cfg.paramOrder = names; drawParams(); scheduleSave();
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
    $('reset').addEventListener('click', () => { cfg = JSON.parse(JSON.stringify(DEFAULTS)); ['metrics', 'paramStyle', 'paramLabel', 'groupShow', 'valueText'].forEach((k) => { cfg[k] = {}; }); fillDurParam(); drawMetrics(); drawParams(); fillSimple(); refresh(); drawGroups(); scheduleSave(); });
  }
  function mOrder () {
    const want = Array.isArray(cfg.metricOrder) ? cfg.metricOrder : []; const have = ctx.metrics.map((m) => m.id);
    const ids = want.filter((id) => have.includes(id));
    have.forEach((id, i) => { if (ids.includes(id)) return; const prev = have.slice(0, i).reverse().find((x) => ids.includes(x)); ids.splice(prev ? ids.indexOf(prev) + 1 : 0, 0, id); });
    return ids.map((id) => ctx.metrics.find((m) => m.id === id));
  }
  function setMOrder (ids) { cfg.metricOrder = ids.every((id, i) => id === ctx.metrics[i].id) ? [] : ids; drawMetrics(); drawGroups(); scheduleSave(); }
  // ---------------------------------------------------------------- groups & the Date Duration parameter
  function fillDurParam () {
    const lists = ctx.params.filter((p) => p.list);
    $('durParam').innerHTML = `<option value="auto">Auto${ctx.durAuto ? ` (${esc(ctx.durAuto)})` : ' (none found)'}</option><option value="">None</option>` + lists.map((p) => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('');
    $('durParam').value = cfg.durationParam === undefined ? 'auto' : cfg.durationParam;
    if ($('durParam').value !== String(cfg.durationParam ?? 'auto')) $('durParam').value = 'auto';
  }
  function fillSame () {
    const two = ctx.params.filter((p) => p.list && p.n === 2);
    $('sameParamSel').innerHTML = `<option value="auto">Auto${ctx.sameAuto ? ` (${esc(ctx.sameAuto)})` : ' (none found yet)'}</option><option value="">None</option>` + two.map((p) => `<option value="${esc(p.name)}">${esc(p.name)} (${esc(p.values.join(' / '))})</option>`).join('');
    $('sameParamSel').value = cfg.sameParam === undefined ? 'auto' : cfg.sameParam;
    if ($('sameParamSel').value !== String(cfg.sameParam ?? 'auto')) $('sameParamSel').value = 'auto';
    const dates = ctx.params.filter((p) => p.date);
    $('sameEndSel').innerHTML = `<option value="auto">Auto${ctx.endAuto ? ` (${esc(ctx.endAuto)})` : ' (none found)'}</option><option value="">None: today / yesterday</option>` + dates.map((p) => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('');
    $('sameEndSel').value = cfg.sameEnd === undefined ? 'auto' : cfg.sameEnd;
    if ($('sameEndSel').value !== String(cfg.sameEnd ?? 'auto')) $('sameEndSel').value = 'auto';
    sameHint();
  }
  function sameHint () {
    const v = cfg.sameParam ?? 'auto'; const name = v === 'auto' ? ctx.sameAuto : v;
    const e = cfg.sameEnd ?? 'auto'; const end = e === 'auto' ? ctx.endAuto : e;
    $('sameToF').hidden = !!end;
    $('sameHint').textContent = (!v ? 'Off: no button.' : name ? `Using "${name}". The button shows when the columns are months, weeks, quarters or years.` : 'No two-value parameter found yet: create "Period Basis" (Full month / Same days) as shown above, then reopen this window.') + (v && end ? ` The labels show the day of "${end}" (e.g. 1–25).` : '');
  }
  function durName () { const v = cfg.durationParam ?? 'auto'; return v === 'auto' ? ctx.durAuto : v; }
  function durVals () { const p = ctx.params.find((x) => x.name === durName()); return p && p.values ? p.values : []; }
  function drawValueTexts () {
    const vals = durVals(); const nm = durName();
    $('valueTexts').innerHTML = !nm || !vals.length ? '' : `<div class="fx-grules"><div class="fx-gr-h"><span>{${esc(nm)}} reads as</span></div>` + vals.map((v) =>
      `<div class="fx-gr"><b>${esc(v)}</b><input type="text" class="fx-vt" data-vt="${esc(v)}" value="${esc(cfg.valueText[v] || '')}" placeholder="${esc(v)}"></div>`).join('') + '</div>';
  }
  function drawGroups () {
    drawValueTexts();
    const groups = [...new Set(mOrder().map((m) => ((cfg.metrics[m.id] || {}).group || '').trim()).filter(Boolean))];
    const vals = durVals();
    if (!durName()) { $('groupRules').innerHTML = '<p class="fx-hint">Pick the parameter above to set which groups show for each value.</p>'; return; }
    if (!groups.length) { $('groupRules').innerHTML = '<p class="fx-hint">No groups yet: give metrics a <b>Group</b> name below.</p>'; return; }
    $('groupRules').innerHTML = `<div class="fx-grules"><div class="fx-gr-h"><span>Show the group when ${esc(durName())} is</span></div>` + groups.map((g) => {
      const rule = cfg.groupShow[g];
      return `<div class="fx-gr" data-g="${esc(g)}"><b>${esc(g)}</b><span class="fx-gr-v">${vals.map((v) => `<label><input type="checkbox" data-v="${esc(v)}" ${!Array.isArray(rule) || rule.includes(v) ? 'checked' : ''}> ${esc(v)}</label>`).join('')}</span></div>`;
    }).join('') + '</div>';
  }
  function drawMetrics () {
    if (!ctx.metrics.length) { $('metricList').innerHTML = '<p class="fx-hint">Drag measures onto <b>Metrics</b> first.</p>'; return; }
    const list = mOrder(); const custom = list.some((m, i) => m !== ctx.metrics[i]);
    $('metricList').innerHTML = `<div class="fx-morder"><span>Order: drag ⋮⋮ or use ↑↓.</span>${custom ? '<button type="button" id="mReset">Back to Tableau order</button>' : ''}</div><div class="fx-mlist">` + list.map((m, i) => {
      const c = cfg.metrics[m.id] || {};
      return `<div class="fx-m" data-id="${esc(m.id)}">
        <div class="fx-m1"><i class="fx-grip" title="Drag to move">⋮⋮</i><input type="color" data-k="color" value="${esc(c.color || (c.lower ? cfg.lowerColor : m.color))}" title="Row color"><input type="text" data-k="name" value="${esc(c.name || '')}" placeholder="${esc(m.raw)}" title="Name"><span class="fx-mv"><button type="button" data-mm="-1" ${i ? '' : 'disabled'} title="Move up">↑</button><button type="button" data-mm="1" ${i < list.length - 1 ? '' : 'disabled'} title="Move down">↓</button></span></div>
        <div class="fx-m2">
          <label>Group <input type="text" data-k="group" value="${esc(c.group || '')}" placeholder="(none)"></label>
          <label>Numbers <select data-k="fmt">${[['auto', m.pct ? 'Auto (%)' : 'Auto'], ['tableau', 'As in Tableau'], ['compact', 'Compact'], ['full', 'Full'], ['dec1', '1 decimal'], ['dec2', '2 decimals'], ['pct', 'Percent (pp)'], ['number', 'Number (not %)']].map(([v, t]) => `<option value="${v}" ${(c.fmt || 'auto') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="ck" title="An increase is bad (red), a drop is good (green)"><input type="checkbox" data-k="lower" ${c.lower ? 'checked' : ''}> Lower is better <small>(a rise is bad)</small></label>
          <label class="ck"><input type="checkbox" data-k="hide" ${c.hide ? 'checked' : ''}> Hide</label>
        </div></div>`;
    }).join('') + '</div>';
  }
  function drawParams () {
    if (!ctx.params.length) { $('paramList').innerHTML = '<p class="fx-hint">This workbook has no parameters.</p>'; return; }
    const shown = Array.isArray(cfg.params) ? new Set(cfg.params) : new Set(ctx.params.filter((p) => p.list).map((p) => p.name));
    const list = pOrder();
    $('paramList').innerHTML = '<div class="fx-mlist">' + list.map((p, i) => `<div class="fx-m" data-p="${esc(p.name)}"><div class="fx-m1"><label class="ck"><input type="checkbox" data-k="show" ${shown.has(p.name) ? 'checked' : ''}> <b>${esc(p.name)}</b></label><span class="fx-mv"><small>${p.list ? `${p.n} values` : 'any value'}</small><button type="button" data-mv="-1" ${i ? '' : 'disabled'} title="Move up">↑</button><button type="button" data-mv="1" ${i < list.length - 1 ? '' : 'disabled'} title="Move down">↓</button></span></div>
      <div class="fx-m2"><label>Label <input type="text" data-k="label" value="${esc(cfg.paramLabel[p.name] ?? p.name)}" placeholder="(no label)"></label>
      ${p.list ? `<label>Show as <select data-k="style">${[['auto', 'Auto'], ['buttons', 'Buttons'], ['dropdown', 'Dropdown']].map(([v, t]) => `<option value="${v}" ${(cfg.paramStyle[p.name] || 'auto') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : '<span class="fx-hint" style="margin:0">a box to type in (or a date picker)</span>'}</div></div>`).join('') + '</div>';
  }
  function fillSimple () {
    for (const el of form.elements) {
      if (!el.name || !(el.name in cfg) || SKIP.has(el.name)) continue;
      if (el.type === 'checkbox') el.checked = !!cfg[el.name]; else el.value = String(cfg[el.name]);
    }
  }
  function refresh () {
    $('bgColorField').hidden = cfg.background !== 'custom';
    $('nameMaxField').hidden = !cfg.wrapNames;
    $('freezeFields').hidden = cfg.background !== 'transparent';
    $('tipBgField').hidden = cfg.tipStyle !== 'custom';
    $('rangeFromF').hidden = $('rangeToF').hidden = String(cfg.lastN) !== 'custom'; if (cfg.lastN !== 'custom') cfg.lastN = +cfg.lastN || 0;
    $('radiusVal').textContent = (+cfg.radius || 0) + ' px';
    $('colPxField').hidden = cfg.colWidth !== 'custom'; $('colPxVal').textContent = (+cfg.colPx || 100) + ' px';
  }
  function scheduleSave () { clearTimeout(timer); timer = setTimeout(save, 250); }
  async function save () {
    clearTimeout(timer);
    try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); await tableau.extensions.settings.saveAsync(); } catch (e) { console.warn('Could not save settings', e); }
  }
  init().catch((e) => { document.body.innerHTML = '<p style="padding:20px">Could not open the format dialog: ' + esc(e.message || e) + '</p>'; });
})();
