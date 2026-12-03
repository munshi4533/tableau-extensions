/* Format Extension dialog for KPI Explorer (live preview; Cancel restores). */
/* global tableau */
'use strict';

(function () {
  let DEFAULTS = {};
  let ctx = { kpis: [] };
  let cfg = {}; let original = null; let timer = 0;
  const form = document.getElementById('form');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NUM = new Set(['rangeN', 'cornerRadius', 'weekStart', 'barWidth', 'labelSize', 'axisSize', 'titleSize', 'nameSize', 'bigSize', 'listWidth', 'tileWidth']);
  const SKIP = new Set(['kpis', 'formulas', 'order', 'grains']);
  const GRAINS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']];
  const AGGS = [['sum', 'Sum'], ['avg', 'Average'], ['last', 'Last'], ['first', 'First'], ['min', 'Min'], ['max', 'Max'], ['distinct', 'Distinct count (as on the sheet)']];
  // automatic (same rules as the chart) groups from the KPI name (the first rule that matches wins; per customer / averages and % first)
  const AUTO_GROUPS = [
    ['Averages & per customer', /\bper\b|\bavg\b|\baverage\b|ticket|\bmean\b/i],
    ['Rates (%)', /%|\bratio\b|\brate\b|\bpct\b|percent|\bshare\b|conversion/i],
    ['Revenue & cost', /profit|revenue|income|\bfees?\b|\bcost|margin|expense|p&l|pnl|commission|interest/i],
    ['Lending', /loan|lending|financ|\bnpl\b|disburs|applica|approv|reject|instal|repay|overdue|delinq/i],
    ['Deposits', /deposit|balance|funding|funded|\bcasa\b|saving|\bpots?\b|inflow|outflow|incoming|outgoing/i],
    ['Cards', /\bcards?\b|\bpos\b|\batm\b|e-?com/i],
    ['Transfers', /transfer|remit|\bsarie\b|\bips\b|swift|beneficiar/i],
    ['Customers', /customer|\busers?\b|client|account|onboard|churn|\bactive\b|signup|sign-up|kyc|\bnew\b/i],
    ['Transactions', /transaction|\btxns?\b|\bspend|amount|volume|\bcount\b|\bno\.? of\b/i]
  ];
  const guessGroup = (name) => { const n = String(name || ''); const g = AUTO_GROUPS.find(([, re]) => re.test(n)); return g ? g[0] : ''; };
  const verMeta = document.querySelector('meta[name="ext-version"]');
  if (verMeta) { const h = document.querySelector('.fx-top p'); if (h) h.textContent += ` · v${verMeta.content}`; }

  async function init () {
    const payload = await tableau.extensions.initializeDialogAsync();
    try { ({ ctx = ctx, defaults: DEFAULTS = {} } = JSON.parse(payload || '{}')); } catch (e) { /* empty */ }
    original = tableau.extensions.settings.get('config') || null;
    let saved = {}; try { saved = original ? JSON.parse(original) : {}; } catch (e) { saved = {}; }
    cfg = JSON.parse(JSON.stringify({ ...DEFAULTS, ...saved }));
    normalize();
    fillSimple(); drawKpis(); drawFormulas(); drawGrains(); drawStart(); refresh();
    $('dateHint').textContent = ctx.isDate === false ? 'The Date on the sheet is text: periods are shown as they are. Put a real date (exact date or DAY(date)) on Date to switch between day, week, month, quarter and year.'
      : ctx.native && ctx.native !== 'day' ? `The date on the sheet is by ${ctx.native}: the chart shows ${ctx.native} and coarser. Distinct counts show only at ${ctx.native} level.` : '';
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.closest('#kpiList') || el.closest('#formulaList') || el.closest('#grainList')) return;
      if (el.name && el.name in DEFAULTS && !SKIP.has(el.name)) {
        cfg[el.name] = el.type === 'checkbox' ? el.checked : (NUM.has(el.name) ? +el.value : el.value);
        refresh(); scheduleSave();
        if (el.name === 'autoGroup' || el.name === 'defaultGroup') { drawKpis(); drawFormulas(); }
      }
    });
    $('fillGroups').addEventListener('click', () => {
      // write the automatic groups into the boxes (then edit them); boxes you filled stay as they are
      ctx.kpis.forEach((k) => { const s = { ...(cfg.kpis[k.id] || {}) }; if (!s.group && !k.group) { const g = guessGroup(s.name || k.name) || cfg.defaultGroup || 'KPIs'; s.group = g; cfg.kpis[k.id] = s; } });
      cfg.formulas.forEach((f) => { if (!f.group) f.group = guessGroup(f.name) || 'Calculated'; });
      drawKpis(); drawFormulas(); scheduleSave();
    });
    $('clearGroups').addEventListener('click', () => {
      ctx.kpis.forEach((k) => { if (cfg.kpis[k.id]) delete cfg.kpis[k.id].group; });
      cfg.formulas.forEach((f) => { f.group = ''; });
      drawKpis(); drawFormulas(); scheduleSave();
    });
    $('kpiList').addEventListener('input', onKpiInput);
    $('kpiList').addEventListener('change', (e) => { onKpiInput(e); if (e.target.dataset.f === 'name' || e.target.dataset.f === 'group') { drawStart(); drawGroups(); } });
    $('kpiList').addEventListener('click', onKpiClick);
    $('formulaList').addEventListener('input', onFormulaInput);
    $('formulaList').addEventListener('change', (e) => { onFormulaInput(e); drawStart(); drawGroups(); });
    $('formulaList').addEventListener('click', onFormulaClick);
    $('addFormula').addEventListener('click', () => { const fid = 'k' + Date.now().toString(36); cfg.formulas.push({ id: fid, name: 'New formula', group: '', expr: '', format: 'number' }); cfg.order.push('f:' + fid); drawFormulas(); drawStart(); scheduleSave(); const last = $('formulaList').lastElementChild; if (last) { last.scrollIntoView({ block: 'nearest' }); const n = last.querySelector('[data-f="name"]'); n.focus(); n.select(); } });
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
    $('reset').addEventListener('click', () => { cfg = JSON.parse(JSON.stringify(DEFAULTS)); normalize(); fillSimple(); drawKpis(); drawFormulas(); drawGrains(); drawStart(); refresh(); scheduleSave(); });
  }
  function normalize () {
    cfg.kpis = cfg.kpis && typeof cfg.kpis === 'object' ? cfg.kpis : {};
    cfg.formulas = Array.isArray(cfg.formulas) ? cfg.formulas : [];
    cfg.grains = Array.isArray(cfg.grains) ? cfg.grains : GRAINS.map((g) => g[0]);
    // the order: saved order first, then KPIs new on the sheet
    const ids = ctx.kpis.map((k) => k.id).concat(cfg.formulas.map((f) => 'f:' + f.id));
    const ord = (Array.isArray(cfg.order) ? cfg.order : []).filter((id) => ids.includes(id));
    ids.forEach((id) => { if (!ord.includes(id)) ord.push(id); });
    cfg.order = ord;
  }
  function fillSimple () {
    for (const el of form.elements) {
      if (!el.name || !(el.name in cfg) || SKIP.has(el.name) || el.closest('#kpiList') || el.closest('#formulaList')) continue;
      if (el.type === 'checkbox') el.checked = !!cfg[el.name]; else el.value = cfg[el.name];
    }
  }
  function refresh () {
    $('radiusVal').textContent = (+cfg.cornerRadius >= 30 ? 'fully round' : (+cfg.cornerRadius || 0) + ' px');
    $('radiusField').hidden = cfg.roundWhere === 'none';
    $('labelColorInput').style.opacity = cfg.labelColorMode === 'custom' || cfg.labelPos !== 'inside' ? 1 : 0.35;
    $('bgColorField').hidden = cfg.background !== 'custom';
    $('rangeNField').hidden = cfg.range !== 'lastN';
    $('rangeFromField').hidden = $('rangeToField').hidden = cfg.range !== 'custom';
    $('listOpts').hidden = cfg.layout === 'catalog'; $('catOpts').hidden = cfg.layout !== 'catalog';
    $('grainList').classList.toggle('off', !cfg.btnGrain);
  }
  function drawGrains () { $('grainList').innerHTML = GRAINS.map(([g, t]) => `<label class="fx-check"><input type="checkbox" data-g="${g}" ${cfg.grains.includes(g) ? 'checked' : ''}> ${t}</label>`).join(''); }

  // ---------------------------------------------------------------- KPIs from the sheet
  const autoOf = (name) => (cfg.autoGroup ? guessGroup(name) : '');
  const eff = (k) => { const s = cfg.kpis[k.id] || {}; return { name: s.name || k.name, group: s.group || k.group || '', shownGroup: s.group || k.group || autoOf(s.name || k.name) || cfg.defaultGroup || 'KPIs', agg: s.agg || k.agg, down: s.down ?? k.down, hidden: !!s.hidden, desc: s.desc || '', prefix: s.prefix ?? '', suffix: s.suffix ?? '' }; };
  const kpiById = (id) => ctx.kpis.find((k) => k.id === id);
  const formulaById = (id) => cfg.formulas.find((f) => 'f:' + f.id === id);
  function drawKpis () {
    const box = $('kpiList');
    const list = cfg.order.map((id) => kpiById(id)).filter(Boolean);
    if (!list.length) { box.innerHTML = '<p class="fx-hint">Drag your measures onto <b>KPIs</b> on the Marks card first; they show up here.</p>'; drawGroups(); return; }
    box.innerHTML = list.map((k) => {
      const e = eff(k); const pos = cfg.order.indexOf(k.id);
      return `<div class="kcard${e.hidden ? ' off' : ''}" data-id="${esc(k.id)}">
        <div class="kcard-head"><button type="button" class="mv" data-mv="-1" ${pos === 0 ? 'disabled' : ''} title="Move up">↑</button><button type="button" class="mv" data-mv="1" ${pos === cfg.order.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
          <span class="nm" title="${esc(k.field)}">${esc(e.name)}</span><span class="tag" title="On the sheet">${esc(k.field)}</span>
          <label class="fx-check" style="margin:0"><input type="checkbox" data-f="show" ${e.hidden ? '' : 'checked'}> Show</label></div>
        <div class="row">
          <label class="fx-field">Name <input type="text" data-f="name" value="${esc(e.name)}" placeholder="${esc(k.name)}"></label>
          <label class="fx-field">Group <input type="text" data-f="group" value="${esc(e.group)}" placeholder="${esc(e.shownGroup)}${e.group ? '' : ' (automatic)'}" list="groupNames"></label>
          <label class="fx-field">Roll-up <select data-f="agg">${AGGS.map(([v, t]) => `<option value="${v}" ${e.agg === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="fx-check"><input type="checkbox" data-f="down" ${e.down ? 'checked' : ''}> Lower is better</label>
        </div>
        <details><summary>Description and number format</summary><div class="row">
          <label class="fx-field wide">Description <small style="color:var(--ink-3)">(shown under the name; also found by search)</small><input type="text" data-f="desc" value="${esc(e.desc)}" placeholder="e.g. Customers with at least one card transaction"></label>
          <label class="fx-field">Before the number <input type="text" data-f="prefix" value="${esc(e.prefix)}" placeholder="as in Tableau"></label>
          <label class="fx-field">After the number <input type="text" data-f="suffix" value="${esc(e.suffix)}" placeholder="as in Tableau"></label>
        </div></details></div>`;
    }).join('');
    drawGroups();
  }
  function onKpiInput (e) {
    const card = e.target.closest('[data-id]'); const f = e.target.dataset.f; if (!card || !f) return;
    const id = card.dataset.id; const k = kpiById(id); const s = { ...(cfg.kpis[id] || {}) };
    if (f === 'show') { s.hidden = !e.target.checked; card.classList.toggle('off', s.hidden); } else if (f === 'down') s.down = e.target.checked;
    else if (f === 'name') { s.name = e.target.value.trim() && e.target.value.trim() !== k.name ? e.target.value.trim() : undefined; card.querySelector('.nm').textContent = e.target.value.trim() || k.name; } else if (f === 'group') s.group = e.target.value.trim() || undefined;
    else if (f === 'agg') s.agg = e.target.value;
    else s[f] = e.target.value === '' ? undefined : e.target.value;
    Object.keys(s).forEach((x) => s[x] === undefined && delete s[x]);
    cfg.kpis[id] = s; checkFormulas(); scheduleSave();
  }
  function onKpiClick (e) {
    const mv = e.target.closest('[data-mv]'); if (!mv) return;
    const id = mv.closest('[data-id]').dataset.id; move(id, +mv.dataset.mv); drawKpis(); drawFormulas();
  }
  function move (id, d) {
    // move among the same kind (sheet KPIs or formulas) by skipping over the others
    const isF = id.startsWith('f:'); const o = cfg.order; let i = o.indexOf(id); let j = i + d;
    while (j >= 0 && j < o.length && o[j].startsWith('f:') !== isF) j += d;
    if (j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]]; i = j; scheduleSave();
  }
  function drawGroups () {
    const g = new Set();
    ctx.kpis.forEach((k) => g.add(eff(k).shownGroup));
    cfg.formulas.forEach((f) => g.add(f.group || autoOf(f.name) || 'Calculated'));
    AUTO_GROUPS.forEach(([x]) => g.add(x));
    $('groupNames').innerHTML = [...g].map((x) => `<option value="${esc(x)}">`).join('');
  }
  function drawStart () {
    const sel = $('startKpi');
    const opts = cfg.order.map((id) => { const k = kpiById(id); if (k) { const e = eff(k); return e.hidden ? null : [id, e.name]; } const f = formulaById(id); return f && !f.hidden ? [id, f.name || 'Formula'] : null; }).filter(Boolean);
    sel.innerHTML = '<option value="">The first KPI</option>' + opts.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('');
    sel.value = opts.some(([id]) => id === cfg.startKpi) ? cfg.startKpi : '';
  }

  // ---------------------------------------------------------------- formula KPIs
  function drawFormulas () {
    const box = $('formulaList');
    const names = ctx.kpis.map((k) => eff(k).name);
    const list = cfg.order.map((id) => formulaById(id)).filter(Boolean);
    box.innerHTML = list.map((f) => {
      const id = 'f:' + f.id; const pos = cfg.order.indexOf(id);
      return `<div class="kcard${f.hidden ? ' off' : ''}" data-fid="${esc(f.id)}">
        <div class="kcard-head"><button type="button" class="mv" data-mv="-1" ${pos === 0 ? 'disabled' : ''} title="Move up">↑</button><button type="button" class="mv" data-mv="1" title="Move down">↓</button>
          <span class="nm">${esc(f.name || 'Formula')}</span><span class="tag calc">Formula</span>
          <label class="fx-check" style="margin:0"><input type="checkbox" data-f="show" ${f.hidden ? '' : 'checked'}> Show</label>
          <button type="button" class="x" data-del title="Delete">×</button></div>
        <div class="row">
          <label class="fx-field">Name <input type="text" data-f="name" value="${esc(f.name || '')}"></label>
          <label class="fx-field">Group <input type="text" data-f="group" value="${esc(f.group || '')}" placeholder="${esc(autoOf(f.name) || 'Calculated')}${f.group ? '' : ' (automatic)'}" list="groupNames"></label>
          <label class="fx-field wide">Formula <input type="text" class="formula" data-f="expr" value="${esc(f.expr || '')}" placeholder="[Transaction Amount (SAR)] / [No of Transactions]"></label>
        </div>
        <div class="chips">${names.map((n) => `<button type="button" data-ins="${esc(n)}">[${esc(n)}]</button>`).join('')}</div>
        <div class="fstat" data-stat></div>
        <div class="row">
          <label class="fx-field">Show as <select data-f="format"><option value="number" ${f.format === 'number' ? 'selected' : ''}>Number</option><option value="dec" ${f.format === 'dec' ? 'selected' : ''}>Number with decimals</option><option value="pct" ${f.format === 'pct' ? 'selected' : ''}>Percent (0.25 → 25%)</option></select></label>
          <label class="fx-field">Decimals <select data-f="decimals">${[0, 1, 2, 3].map((d) => `<option ${(f.decimals ?? (f.format === 'pct' ? 1 : 2)) === d ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
          <label class="fx-field">Before <input type="text" data-f="prefix" value="${esc(f.prefix || '')}" placeholder="e.g. SAR "></label>
          <label class="fx-field">After <input type="text" data-f="suffix" value="${esc(f.suffix || '')}"></label>
          <label class="fx-check"><input type="checkbox" data-f="down" ${f.down ? 'checked' : ''}> Lower is better</label>
          <label class="fx-field wide">Description <input type="text" data-f="desc" value="${esc(f.desc || '')}"></label>
        </div></div>`;
    }).join('');
    checkFormulas();
  }
  function checkFormulas () {
    const known = new Set(); ctx.kpis.forEach((k) => { known.add(eff(k).name.toLowerCase()); known.add(String(k.raw).toLowerCase()); known.add(String(k.id).toLowerCase()); });
    $('formulaList').querySelectorAll('[data-fid]').forEach((card) => {
      const f = cfg.formulas.find((x) => x.id === card.dataset.fid); const st = card.querySelector('[data-stat]');
      const expr = String(f.expr || '');
      const refs = [...expr.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
      const bad = refs.filter((r) => !known.has(r.trim().toLowerCase()));
      const rest = expr.replace(/\[[^\]]+\]/g, '1');
      let msg = ''; let ok = false;
      if (!expr.trim()) msg = 'Type a formula, or click the KPI names below it.';
      else if (bad.length) msg = 'Not a KPI: [' + bad.join('], [') + ']';
      else if (!refs.length) msg = 'Use at least one [KPI].';
      else if (!/^[\d\s.+\-*/()]*$/.test(rest)) msg = 'Only + − * / and ( ) can be used.';
      else { try { Function('"use strict";return (' + rest + ')')(); ok = true; msg = 'OK'; } catch (e) { msg = 'Check the brackets and signs.'; } }
      st.textContent = msg; st.className = 'fstat ' + (ok ? 'ok' : 'err');
    });
  }
  function onFormulaInput (e) {
    const card = e.target.closest('[data-fid]'); const fk = e.target.dataset.f; if (!card || !fk) return;
    const f = cfg.formulas.find((x) => x.id === card.dataset.fid); if (!f) return;
    if (fk === 'show') { f.hidden = !e.target.checked; card.classList.toggle('off', f.hidden); } else if (fk === 'down') f.down = e.target.checked;
    else if (fk === 'decimals') f.decimals = +e.target.value;
    else f[fk] = e.target.value;
    if (fk === 'name') card.querySelector('.nm').textContent = f.name || 'Formula';
    checkFormulas(); scheduleSave();
  }
  function onFormulaClick (e) {
    const card = e.target.closest('[data-fid]'); if (!card) return;
    const f = cfg.formulas.find((x) => x.id === card.dataset.fid);
    if (e.target.closest('[data-del]')) { cfg.formulas = cfg.formulas.filter((x) => x !== f); cfg.order = cfg.order.filter((id) => id !== 'f:' + f.id); drawFormulas(); drawStart(); scheduleSave(); return; }
    const mv = e.target.closest('[data-mv]'); if (mv) { move('f:' + f.id, +mv.dataset.mv); drawFormulas(); return; }
    const ins = e.target.closest('[data-ins]');
    if (ins) {
      const inp = card.querySelector('[data-f="expr"]'); const t = `[${ins.dataset.ins}]`;
      const a = inp.selectionStart ?? inp.value.length; const b = inp.selectionEnd ?? inp.value.length;
      inp.value = inp.value.slice(0, a) + t + inp.value.slice(b); inp.focus(); inp.setSelectionRange(a + t.length, a + t.length);
      f.expr = inp.value; checkFormulas(); scheduleSave();
    }
  }

  function scheduleSave () { clearTimeout(timer); timer = setTimeout(save, 300); }
  async function save () {
    clearTimeout(timer);
    try { tableau.extensions.settings.set('config', JSON.stringify(cfg)); await tableau.extensions.settings.saveAsync(); } catch (e) { console.warn('Could not save settings', e); }
  }
  init().catch((e) => { document.body.innerHTML = '<p style="padding:20px">Could not open the format dialog: ' + esc(e.message || e) + '</p>'; });
})();
