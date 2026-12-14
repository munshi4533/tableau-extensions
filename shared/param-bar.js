/* Parameter bar: Tableau parameters as buttons / dropdowns on an extension (shared by the extensions).
 *
 * Settings it reads from the extension's cfg:
 *   params:     the names to show (null = every list parameter, [] = none)
 *   paramOrder: their order (null = by name, numbers in order: Dimension 1, 2, 3)
 *   paramStyle: { name: 'auto' | 'buttons' | 'dropdown' }   auto = up to 4 values as buttons
 *   paramLabel: { name: 'label' }                           '' = no label
 *
 * Chart:  const bar = ParamBar.create({ worksheet, host: () => element, cfg: () => cfg, onBusy: (on) => {} });
 *         await bar.read(true); bar.draw();     bar.list() → [{ name, list, n }] for the Format dialog
 * Format: ParamBar.formatList(element, ctxParams, cfg, onChange)   (show, label, buttons / dropdown, ↑ ↓)
 *
 * Tableau takes a list value as the text it shows (its alias, e.g. "15th to 14th"), not the stored value:
 * that is sent first, the stored value only if it is refused.
 */
/* global tableau */
(function () {
  'use strict';
  const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isList = (p) => !!(p && p.allowableValues && p.allowableValues.type === 'list' && (p.allowableValues.allowableValues || []).length);
  const parseIso = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
  function ordered (list, cfg) {
    const byName = list.slice().sort((a, b) => natural(a.name, b.name));
    if (!Array.isArray(cfg.paramOrder)) return byName;
    const pos = (p) => { const i = cfg.paramOrder.indexOf(p.name); return i < 0 ? 1e6 + byName.indexOf(p) : i; }; // new parameters go last
    return byName.sort((a, b) => pos(a) - pos(b));
  }
  const shownOf = (list, cfg) => ordered(list, cfg).filter((p) => (Array.isArray(cfg.params) ? cfg.params.includes(p.name) : isList(p)));

  // the look (once per page)
  function style () {
    if (document.getElementById('pb-style')) return;
    const s = document.createElement('style'); s.id = 'pb-style';
    s.textContent = `.pb-bar { display: flex; gap: 8px 12px; flex-wrap: wrap; align-items: center; flex: none; padding: 7px 10px; background: rgba(242,243,246,.45); border: 1px solid #eef0f3; border-radius: 12px; margin-bottom: 6px; }
.pb-bar:empty { display: none; }
.pb-p { display: inline-flex; align-items: center; gap: 6px; }
.pb-p > span { font-size: 11px; font-weight: 600; color: #8c9099; white-space: nowrap; }
.pb-seg { display: inline-flex; background: #f2f3f6; border-radius: 10px; padding: 3px; }
.pb-seg button { font: inherit; font-size: 11.5px; border: 0; background: none; color: #565a63; padding: 4px 10px; border-radius: 7px; cursor: pointer; white-space: nowrap; }
.pb-seg button.on { background: #fff; color: #101114; font-weight: 600; box-shadow: 0 1px 3px rgba(16,17,20,.12); }
.pb-p select, .pb-p input { font: inherit; font-size: 11.5px; padding: 5px 26px 5px 10px; border-radius: 9px; border: 0; color: #101114; max-width: 220px; appearance: none; cursor: pointer;
  background: #f2f3f6 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10'%3E%3Cpath d='M2 3.5 L5 6.5 L8 3.5' fill='none' stroke='%238c9099' stroke-width='1.5'/%3E%3C/svg%3E") no-repeat right 9px center; }
.pb-p input { padding-right: 10px; background-image: none; cursor: text; width: 130px; }
.pb-sep { width: 1px; height: 20px; background: #eef0f3; }`;
    document.head.appendChild(s);
  }

  function create (opt) {
    let params = []; const watched = new Set(); let bound = null;
    async function read (listen) {
      try { params = await opt.worksheet.getParametersAsync(); } catch (e) { params = []; }
      if (listen !== false) params.forEach((p) => {
        if (watched.has(p.name)) return; watched.add(p.name);
        try { p.addEventListener(tableau.TableauEventType.ParameterChanged, async () => { await read(false); draw(); if (opt.onChange) opt.onChange(); }); } catch (e) { /* n/a */ }
      });
      return params;
    }
    function html (p, cfg) {
      const label = cfg.paramLabel && cfg.paramLabel[p.name] !== undefined ? cfg.paramLabel[p.name] : p.name;
      const cur = p.currentValue || {}; const curV = String(cur.value); const curF = String(cur.formattedValue ?? '');
      const st = (cfg.paramStyle && cfg.paramStyle[p.name]) || 'auto';
      const isCur = (v) => String(v.value) === curV || (curF && String(v.formattedValue) === curF);
      let ctl;
      if (isList(p)) {
        const vals = p.allowableValues.allowableValues;
        if (st === 'buttons' || (st === 'auto' && vals.length <= 4)) ctl = `<span class="pb-seg" data-param="${esc(p.name)}">${vals.map((v, i) => `<button type="button" data-pv="${i}" class="${isCur(v) ? 'on' : ''}">${esc(v.formattedValue ?? v.value)}</button>`).join('')}</span>`;
        else ctl = `<select data-param="${esc(p.name)}">${vals.map((v, i) => `<option value="${i}" ${isCur(v) ? 'selected' : ''}>${esc(v.formattedValue ?? v.value)}</option>`).join('')}</select>`;
      } else {
        const dt = String(p.dataType || '').toLowerCase();
        const type = /date/.test(dt) ? 'date' : /int|float|real|number/.test(dt) ? 'number' : 'text';
        ctl = `<input type="${type}" data-param="${esc(p.name)}" value="${esc(type === 'date' ? String(cur.value || '').slice(0, 10) : (cur.value ?? ''))}">`;
      }
      return `<span class="pb-p">${label ? `<span>${esc(label)}</span>` : ''}${ctl}</span>`;
    }
    function draw () {
      style();
      const el = opt.host(); if (!el) return;
      const cfg = opt.cfg();
      el.classList.add('pb-bar');
      el.innerHTML = shownOf(params, cfg).map((p) => html(p, cfg)).join('<span class="pb-sep"></span>');
      if (bound !== el) { bound = el; el.addEventListener('click', onEvent); el.addEventListener('change', onEvent); }
    }
    async function onEvent (e) {
      const el = e.target.closest('[data-pv], select[data-param], input[data-param]'); if (!el) return;
      if (e.type === 'click' && !el.matches('[data-pv]')) return;
      if (e.type === 'change' && el.matches('[data-pv]')) return;
      const host = el.closest('[data-param]'); const p = params.find((x) => x.name === host.dataset.param); if (!p) return;
      let tries;
      if (el.matches('[data-pv]') || el.tagName === 'SELECT') {
        const dv = p.allowableValues.allowableValues[+(el.dataset.pv ?? el.value)]; if (!dv) return;
        tries = [dv.formattedValue, String(dv.value)];
        if (/date/i.test(String(p.dataType))) { const t = parseIso(String(dv.value)); if (t !== null) tries.push(new Date(t)); }
        if (el.matches('[data-pv]')) [...host.children].forEach((b) => b.classList.toggle('on', b === el));
      } else tries = el.type === 'date' ? [el.value, new Date(parseIso(el.value))] : [String(el.value)];
      tries = tries.filter((v, k) => v !== undefined && v !== null && v !== '' && tries.findIndex((x) => String(x) === String(v)) === k);
      if (opt.onBusy) opt.onBusy(true);
      let ok = false;
      for (const v of tries) { try { await p.changeValueAsync(v); ok = true; break; } catch (er) { console.warn('Parameter value not accepted:', v, er); } }
      if (!ok && opt.onBusy) opt.onBusy(false);
      await read(false); draw();
    }
    return { read, draw, all: () => params, list: () => params.map((p) => ({ name: p.name, list: isList(p), n: isList(p) ? p.allowableValues.allowableValues.length : 0 })) };
  }

  // the Format dialog: one card per parameter (show, label, buttons / dropdown, ↑ ↓)
  function formatList (el, ctxParams, cfgOrGet, onChange) {
    // the settings object, or a function that returns it (the dialog may replace it, e.g. Reset)
    const C = () => { const c = typeof cfgOrGet === 'function' ? cfgOrGet() : cfgOrGet; if (!c.paramStyle || typeof c.paramStyle !== 'object') c.paramStyle = {}; if (!c.paramLabel || typeof c.paramLabel !== 'object') c.paramLabel = {}; return c; };
    const draw = () => {
      const cfg = C();
      if (!ctxParams.length) { el.innerHTML = '<p class="fx-hint">This workbook has no parameters.</p>'; return; }
      const list = ordered(ctxParams, cfg); const shown = new Set(shownOf(ctxParams, cfg).map((p) => p.name));
      const card = 'border:1px solid #d9dce2;border-radius:10px;padding:8px 10px;display:grid;gap:6px;margin-bottom:8px';
      const btn = 'border:1px solid #d9dce2;background:#fff;border-radius:6px;width:24px;height:22px;cursor:pointer;font-size:12px;line-height:1';
      el.innerHTML = list.map((p, i) => `<div style="${card}" data-p="${esc(p.name)}">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><label style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" data-k="show" ${shown.has(p.name) ? 'checked' : ''}> <b>${esc(p.name)}</b></label>
        <span style="display:inline-flex;gap:4px;align-items:center"><small style="color:#8c9099;margin-right:6px">${p.list ? p.n + ' values' : 'any value'}</small><button type="button" style="${btn}" data-mv="-1" ${i ? '' : 'disabled'} title="Move up">↑</button><button type="button" style="${btn}" data-mv="1" ${i < list.length - 1 ? '' : 'disabled'} title="Move down">↓</button></span></div>
        <div style="display:flex;gap:6px 14px;flex-wrap:wrap;align-items:center;font-size:12px"><label>Label <input type="text" data-k="label" value="${esc(cfg.paramLabel[p.name] ?? p.name)}" placeholder="(no label)" style="font:inherit;padding:3px 6px;border:1px solid #d9dce2;border-radius:6px;width:150px"></label>
        ${p.list ? `<label>Show as <select data-k="style" style="font:inherit;padding:3px 4px;border:1px solid #d9dce2;border-radius:6px">${[['auto', 'Auto'], ['buttons', 'Buttons'], ['dropdown', 'Dropdown']].map(([v, t]) => `<option value="${v}" ${(cfg.paramStyle[p.name] || 'auto') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : '<span style="color:#8c9099">a box to type in (or a date picker)</span>'}</div></div>`).join('');
    };
    el.addEventListener('input', (e) => {
      const t = e.target; const box = t.closest('[data-p]'); if (!box) return; e.stopPropagation(); const cfg = C();
      const name = box.dataset.p; const k = t.dataset.k;
      if (k === 'show') { const cur = shownOf(ctxParams, cfg).map((p) => p.name); const next = t.checked ? [...new Set([...cur, name])] : cur.filter((n) => n !== name); cfg.params = next; }
      if (k === 'style') { if (t.value === 'auto') delete cfg.paramStyle[name]; else cfg.paramStyle[name] = t.value; }
      if (k === 'label') { if (t.value === name) delete cfg.paramLabel[name]; else cfg.paramLabel[name] = t.value; }
      onChange();
    });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mv]'); if (!b) return; const cfg = C();
      const name = b.closest('[data-p]').dataset.p; const names = ordered(ctxParams, cfg).map((p) => p.name); const i = names.indexOf(name); const j = i + +b.dataset.mv;
      if (j < 0 || j >= names.length) return;
      [names[i], names[j]] = [names[j], names[i]]; cfg.paramOrder = names; draw(); onChange();
    });
    draw();
    return { draw };
  }

  window.ParamBar = { create, formatList, natural, isList };
})();
