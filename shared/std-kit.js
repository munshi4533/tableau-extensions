/* StdKit: the standard pieces every extension shares, so they all look and behave the same.
 *
 *   StdKit.dayText(t, fmt) / StdKit.periodText(t, grain, fmt)   dates: DD-MMM-YY by default (16-Dec-26)
 *   StdKit.DATE_FMTS                                            the date formats for a Format drop-down
 *   StdKit.filters({...})                                       the Filters shelf as drop-downs on the chart
 *        (only the values left by the other filters, Show all / Unselect all / only / search)
 *   StdKit.pick(btn, {...})                                     a tick list pop-up (Show all / Unselect all / only / search)
 *   StdKit.calendar(btn, {...})                                 the calendar: quick ranges, or From – To
 *
 * Filters, in an extension:
 *   const SF = StdKit.filters({ anchor: () => $('chart'), cfg: () => cfg, view: () => view, saveView, authoring,
 *                               saveCfg: (next) => { cfg = next; ...settings.set + saveAsync }, onChange: () => { rebuild; render } });
 *   buildModel(data, enc)  →  buildModelCore(SF.prepare(data, enc), enc)      (rows the drop-downs leave in)
 *   after drawing:  SF.draw()
 * Settings it uses: cfg.filters / view.filters ({ field: [values left out] }), cfg.relevantOnly (default true).
 */
/* global tableau */
(function () {
  'use strict';
  if (window.StdKit) return;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  const cleanName = (n) => String(n || '').replace(/^(SUM|AVG|MIN|MAX|CNT|CNTD|COUNT|COUNTD|MEDIAN|ATTR|AGG|YEAR|QUARTER|MONTH|WEEK|DAY|MDY|MY)\((.*)\)$/i, '$2');
  const fmtv = (dv) => (dv ? String(dv.formattedValue ?? dv.value ?? '') : '') || 'Null';

  // ---------------------------------------------------------------- dates
  const DATE_FMTS = [['dmy2', 'DD-MMM-YY (16-Dec-26)'], ['dmy4', 'DD-MMM-YYYY (16-Dec-2026)'], ['dm', 'D MMM (16 Dec)'], ['dmyNum', 'DD/MM/YYYY'], ['mdyNum', 'MM/DD/YYYY'], ['ymdNum', 'YYYY/MM/DD']];
  function dayText (t, fmt) {
    const d = new Date(t); const dd = pad(d.getUTCDate()); const mmm = MON[d.getUTCMonth()]; const y = d.getUTCFullYear(); const mm = pad(d.getUTCMonth() + 1);
    switch (fmt) {
      case 'dmy4': return `${dd}-${mmm}-${y}`;
      case 'dm': return `${d.getUTCDate()} ${mmm}`;
      case 'dmyNum': return `${dd}/${mm}/${y}`;
      case 'mdyNum': return `${mm}/${dd}/${y}`;
      case 'ymdNum': return `${y}/${mm}/${dd}`;
      default: return `${dd}-${mmm}-${String(y).slice(2)}`;
    }
  }
  function periodText (t, grain, fmt) {
    const d = new Date(t); const y = d.getUTCFullYear(); const m = d.getUTCMonth();
    if (grain === 'year') return String(y);
    if (grain === 'quarter') return `Q${Math.floor(m / 3) + 1} ${y}`;
    if (grain === 'month') return fmt === 'dmy2' || !fmt ? `${MON[m]}-${String(y).slice(2)}` : `${MON[m]}-${y}`;
    if (grain === 'week') return `W/c ${dayText(t, fmt)}`;
    return dayText(t, fmt);
  }

  // ---------------------------------------------------------------- CSS (one copy, injected once)
  const CSS = `
.sk-bar { display: flex; gap: 6px 12px; flex-wrap: wrap; align-items: center; flex: none; padding: 5px 10px; margin: 2px 0 6px; background: rgba(242,243,246,.5); border: 1px solid #eef0f3; border-radius: 12px; font-family: inherit; position: relative; z-index: 6; }
.sk-bar[hidden] { display: none; }
.sk-lgall { font-size: 11px; color: #8b93a1; margin-left: 6px; white-space: nowrap; }
.sk-lgall button { border: 0; background: none; padding: 0 2px; font: inherit; color: #4f6bed; cursor: pointer; }
.sk-lgall button:hover { text-decoration: underline; }
.sk-note { font-size: 11px; color: #8a6d1f; background: #fdf6e3; border-radius: 6px; padding: 2px 8px; }
.sk-f { display: inline-flex; align-items: center; gap: 6px; }
.sk-fl { font-size: 11px; font-weight: 600; color: #8c9099; white-space: nowrap; }
.sk-btn { display: inline-flex; align-items: center; gap: 5px; font: inherit; font-size: 11.5px; border: 0; border-radius: 9px; background: #f2f3f6; color: #101114; padding: 5px 10px; cursor: pointer; max-width: 230px; }
.sk-btn span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sk-btn svg { width: 13px; height: 13px; flex: none; color: #8c9099; }
.sk-btn.some { background: #e8effb; color: #2a5bd7; font-weight: 600; } .sk-btn.some svg { color: #2a5bd7; }
.sk-clear { font: inherit; font-size: 11px; border: 0; background: none; color: #2a5bd7; cursor: pointer; font-weight: 600; }
.sk-pop { position: fixed; z-index: 2147482000; width: 270px; background: #fff; border: 1px solid rgba(11,11,11,.1); border-radius: 12px; box-shadow: 0 12px 30px rgba(0,0,0,.16); padding: 8px; font: 12px/1.35 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #101114; }
.sk-pop-h { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 2px 4px 6px; }
.sk-pop-h button { border: 0; background: none; color: #2a5bd7; font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; padding: 0; }
.sk-pop-q { width: 100%; box-sizing: border-box; font: inherit; padding: 5px 8px; border: 1px solid #d9dce2; border-radius: 7px; margin-bottom: 4px; }
.sk-pop-list { overflow: auto; max-height: 300px; }
.sk-pop-i { display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: 7px; cursor: pointer; }
.sk-pop-i[hidden] { display: none; }
.sk-pop-i:hover { background: #f4f5f8; }
.sk-pop-i span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sk-pop-i input { accent-color: #2a5bd7; margin: 0; }
.sk-pop-i .only { visibility: hidden; border: 0; background: none; color: #2a5bd7; font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; }
.sk-pop-i:hover .only { visibility: visible; }
.sk-pop-f { color: #8c9099; font-size: 10.5px; border-top: 1px solid #eef0f3; margin-top: 6px; padding: 6px 4px 0; }
.sk-cal-list { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; }
.sk-cal-list button { font: inherit; text-align: left; border: 0; background: none; padding: 6px 8px; border-radius: 7px; cursor: pointer; color: #565a63; }
.sk-cal-list button:hover { background: #f4f5f8; color: #101114; }
.sk-cal-sec { display: grid; grid-template-columns: 38px 1fr; gap: 6px; align-items: center; border-top: 1px solid #eef0f3; margin-top: 6px; padding-top: 8px; color: #565a63; }
.sk-cal-sec input { font: inherit; padding: 4px 6px; border: 1px solid #d9dce2; border-radius: 7px; width: 100%; box-sizing: border-box; }
.sk-cal-foot { display: flex; justify-content: flex-end; gap: 6px; margin-top: 8px; }
.sk-cal-foot button { font: inherit; border: 1px solid #d9dce2; background: #fff; border-radius: 7px; padding: 4px 11px; cursor: pointer; color: #565a63; }
.sk-cal-foot button.go { background: #2a5bd7; border-color: #2a5bd7; color: #fff; font-weight: 600; }`;
  function injectCss () { if (document.getElementById('sk-css')) return; const s = document.createElement('style'); s.id = 'sk-css'; s.textContent = CSS; document.head.appendChild(s); }
  const FILTER_ICON = '<svg viewBox="0 0 16 16"><path d="M2.5 3.5h11L9.3 8.6v3.6l-2.6 1.3V8.6z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const CAL_ICON = '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2 6.5h12M5.5 1.8v2.6M10.5 1.8v2.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

  // ---------------------------------------------------------------- pop-ups
  let openPop = null;
  function closePop () { if (openPop) { openPop.remove(); openPop = null; } }
  document.addEventListener('mousedown', (e) => { if (openPop && !openPop.contains(e.target) && !(e.target.closest && e.target.closest('[data-sk-owner]'))) closePop(); }, true);
  function place (pop, btn, alignRight) {
    const r = btn.getBoundingClientRect(); const w = pop.offsetWidth;
    pop.style.left = Math.max(6, Math.min(innerWidth - w - 6, alignRight ? r.right - w : r.left)) + 'px';
    const below = innerHeight - r.bottom - 10;
    pop.style.top = (below > 170 ? r.bottom + 6 : Math.max(6, r.top - pop.offsetHeight - 6)) + 'px';
    const list = pop.querySelector('.sk-pop-list'); if (list) list.style.maxHeight = Math.max(110, Math.min(300, (below > 170 ? below : r.top) - 100)) + 'px';
  }
  // a tick list: values shown, the ones left out (a Set), apply(newOffSet)
  function pick (btn, o) {
    injectCss(); closePop();
    const shown = o.values; const off = new Set(o.off || []); const full = o.full || shown;
    const pop = document.createElement('div'); pop.className = 'sk-pop'; openPop = pop;
    pop.innerHTML = `<div class="sk-pop-h"><b>${esc(o.title || '')}</b><span><button type="button" data-pa="all">Show all</button> · <button type="button" data-pa="none">Unselect all</button></span></div>
      ${shown.length > 8 ? '<input class="sk-pop-q" type="search" placeholder="Search…">' : ''}
      <div class="sk-pop-list">${shown.map((v) => `<label class="sk-pop-i"><input type="checkbox" data-pv="${esc(v)}" ${off.has(v) ? '' : 'checked'}><span>${esc(v)}</span><button type="button" class="only" data-only="${esc(v)}">only</button></label>`).join('')}</div>
      ${o.note ? `<div class="sk-pop-f">${esc(o.note)}</div>` : ''}`;
    document.body.appendChild(pop); place(pop, btn, o.alignRight);
    const apply = (set) => { o.apply(set); };
    pop.addEventListener('click', (e) => {
      const pa = e.target.closest('[data-pa]'); if (pa) { apply(pa.dataset.pa === 'all' ? new Set([...off].filter((v) => !shown.includes(v))) : new Set([...off, ...shown])); return; }
      const on = e.target.closest('[data-only]'); if (on) { e.preventDefault(); apply(new Set(full.filter((v) => v !== on.dataset.only))); }
    });
    pop.addEventListener('change', (e) => { const cb = e.target.closest('[data-pv]'); if (!cb) return; const s = new Set(off); if (cb.checked) s.delete(cb.dataset.pv); else s.add(cb.dataset.pv); apply(s); });
    const q = pop.querySelector('.sk-pop-q');
    if (q) { q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); pop.querySelectorAll('.sk-pop-i').forEach((l) => { l.hidden = !!t && !l.textContent.toLowerCase().includes(t); }); }); setTimeout(() => q.focus(), 0); }
    return pop;
  }
  // the calendar: { lo, hi, from, to, apply(from, to), clear(), note }
  function calendar (btn, o) {
    injectCss(); closePop();
    const H = new Date(o.hi); const y = H.getUTCFullYear(); const mo = H.getUTCMonth(); const iso = (t) => new Date(t).toISOString().slice(0, 10);
    const parse = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
    const quick = [['This month', Date.UTC(y, mo, 1), o.hi], ['Last month', Date.UTC(y, mo - 1, 1), Date.UTC(y, mo, 0)], ['Last 3 months', Date.UTC(y, mo - 2, 1), o.hi], ['Last 6 months', Date.UTC(y, mo - 5, 1), o.hi], ['This year (YTD)', Date.UTC(y, 0, 1), o.hi], ['Last year', Date.UTC(y - 1, 0, 1), Date.UTC(y - 1, 11, 31)]];
    const pop = document.createElement('div'); pop.className = 'sk-pop'; pop.style.width = '290px'; openPop = pop;
    pop.innerHTML = `<div class="sk-cal-list">${quick.map(([n], i) => `<button type="button" data-q="${i}">${n}</button>`).join('')}</div>
      <div class="sk-cal-sec"><span>From</span><input type="date" class="sk-from" value="${iso(o.from ?? o.lo)}" min="${iso(o.lo)}" max="${iso(o.hi)}"><span>To</span><input type="date" class="sk-to" value="${iso(o.to ?? o.hi)}" min="${iso(o.lo)}" max="${iso(o.hi)}"></div>
      <div class="sk-cal-foot"><button type="button" data-c="clear">Show all</button><button type="button" data-c="go" class="go">Show</button></div>
      <div class="sk-pop-f">Data from ${dayText(o.lo, o.fmt)} to ${dayText(o.hi, o.fmt)}${o.note ? ' · ' + esc(o.note) : ''}</div>`;
    document.body.appendChild(pop); place(pop, btn, true);
    const go = (a, b) => { closePop(); o.apply(Math.max(o.lo, Math.min(a, b)), Math.min(o.hi, Math.max(a, b))); };
    pop.addEventListener('click', (e) => {
      const q = e.target.closest('[data-q]'); if (q) { const [, a, b] = quick[+q.dataset.q]; go(a, b); return; }
      const c = e.target.closest('[data-c]'); if (!c) return;
      if (c.dataset.c === 'clear') { closePop(); o.clear(); return; }
      const a = parse(pop.querySelector('.sk-from').value); const b = parse(pop.querySelector('.sk-to').value); if (a !== null && b !== null) go(a, b);
    });
    return pop;
  }

  // ---------------------------------------------------------------- the Filters shelf as drop-downs
  function resolve (name, names) {
    if (names.includes(name)) return name;
    const lc = String(name).toLowerCase(); const cn = cleanName(name).toLowerCase();
    return names.find((n) => n.toLowerCase() === lc) || names.find((n) => cleanName(n).toLowerCase() === cn) || null;
  }
  function filters (o) {
    injectCss();
    let F = []; // [{ name, k, all, values }]
    let bar = null;
    const ex = () => { const v = o.view(); const f = v.filters !== undefined ? v.filters : o.cfg().filters; return f && typeof f === 'object' && !Array.isArray(f) ? f : {}; };
    function host () {
      if (bar && bar.isConnected) return bar;
      const a = o.anchor(); if (!a) return null;
      bar = document.createElement('div'); bar.className = 'sk-bar'; bar.hidden = true; bar.setAttribute('data-sk-owner', '1');
      a.parentNode.insertBefore(bar, a);
      bar.addEventListener('click', onClick);
      return bar;
    }
    // The Filters shelf adds its fields to the sheet's level of detail, so the rows come split by them.
    // Put them back together: same values in every other dimension → one row; sums add, MIN/MAX keep the
    // smallest/largest, other aggregations (AVG, CNTD, …) are taken once when they are equal (pre-aggregated data)
    // and otherwise combined as well as possible (a note tells the viewer to pick one value for exact numbers).
    const AGG = /^(SUM|AVG|MIN|MAX|COUNT|CNT|CNTD|COUNTD|MEDIAN|AGG|STDEV|STDEVP|VAR|VARP|PERCENTILE)\(/i;
    const numType = (c) => /float|int|real|number/i.test(String(c.dataType || ''));
    function collapse (rows, columns, fkeys) {
      if (!fkeys.size || rows.length < 2) return rows;
      const meas = []; const dims = [];
      columns.forEach((c) => { const n = c.fieldName; if (fkeys.has(n)) return; if (AGG.test(n) || (numType(c) && !/^[A-Z]+\(/i.test(n))) meas.push(n); else dims.push(n); });
      if (!meas.length) return rows;
      const groups = new Map();
      rows.forEach((r) => { const key = dims.map((d) => { const v = r[d]; return v == null ? '' : (v.value instanceof Date ? +v.value : String(v.value)); }).join('\u241f'); let g = groups.get(key); if (!g) groups.set(key, (g = [])); g.push(r); });
      if (groups.size === rows.length) return rows;
      const fmtN = (v) => (Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '');
      // keep the sheet's own number format: '285 Mn', 'SAR 1,234.5', '12.3%' → same units, prefix, suffix and decimals
      const fmtLike = (orig, nat, v) => {
        const t = orig && String(orig.formattedValue ?? ''); const m = t && t.match(/^(.*?)(-?[\d,]*\.?\d+)(.*)$/);
        if (!m || typeof nat !== 'number' || !nat) return fmtN(v);
        const shown = parseFloat(m[2].replace(/,/g, '')); if (!shown) return fmtN(v);
        const scale = Math.pow(10, Math.round(Math.log10(Math.abs(nat / shown)))); const dec = (m[2].split('.')[1] || '').length; // units (K / Mn / B / %) are powers of ten
        const n = v / scale; const body = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: m[2].includes(',') || Math.abs(shown) < 1000 });
        return m[1].replace(/-$/, '') + (n < 0 ? '-' : '') + body + m[3];
      };
      const mk = (v, orig) => ({ value: v, nativeValue: v, formattedValue: fmtLike(orig, orig && orig.nativeValue, v) });
      let mixed = false;
      const out = [...groups.values()].map((g) => {
        if (g.length === 1) return g[0];
        const r = { ...g[0], __tupleIds: g.map((x) => x.__tupleId).filter((x) => x != null) }; // a click selects every split mark
        meas.forEach((m) => {
          const vs = g.map((x) => x[m] && x[m].nativeValue).filter((v) => typeof v === 'number' && Number.isFinite(v));
          if (!vs.length) return;
          const fn = (m.match(/^([A-Z]+)\(/i) || [])[1]; const F2 = fn ? fn.toUpperCase() : 'SUM';
          let v;
          if (F2 === 'SUM' || F2 === 'COUNT' || F2 === 'CNT') v = vs.reduce((a, b) => a + b, 0);
          else if (F2 === 'MIN') v = Math.min(...vs);
          else if (F2 === 'MAX') v = Math.max(...vs);
          else if (vs.every((x) => x === vs[0])) v = vs[0];
          else if (F2 === 'AGG' && !/%|\brate\b|ratio|\bavg\b|average|\bper\b|\bmean\b|\bshare\b|margin/i.test(m)) v = vs.reduce((a, b) => a + b, 0); // a calculation: usually a SUM-based count or amount
          else { mixed = true; v = (F2 === 'CNTD' || F2 === 'COUNTD') ? vs.reduce((a, b) => a + b, 0) : vs.reduce((a, b) => a + b, 0) / vs.length; }
          r[m] = mk(v, g.find((x) => x[m] && x[m].nativeValue) ? g.find((x) => x[m] && x[m].nativeValue)[m] : null);
        });
        return r;
      });
      if (mixed) out.note = 'Unique counts and averages can\u2019t be added across filter values: pick one value for exact numbers.';
      return out;
    }
    let note = '';
    function prepare (data, enc) {
      const fields = (enc && enc.filters) || [];
      if (!fields.length || !data || !data.rows) { F = []; return data; }
      const names = data.columns.map((c) => c.fieldName);
      const off = ex();
      F = fields.map((f) => { const k = resolve(f.name, names); if (!k) return null; const seen = new Map(); data.rows.forEach((r) => { const v = fmtv(r[k]); if (!seen.has(v)) seen.set(v, 1); }); return { name: cleanName(f.name), k, all: [...seen.keys()].sort(natural) }; }).filter(Boolean);
      const pass = (r, skip) => F.every((x, j) => j === skip || !(off[x.name] || []).includes(fmtv(r[x.k])));
      F.forEach((x, j) => { if (o.cfg().relevantOnly === false || F.length < 2) { x.values = x.all; return; } const rel = new Set(); data.rows.forEach((r) => { if (pass(r, j)) rel.add(fmtv(r[x.k])); }); x.values = x.all.filter((v) => rel.has(v)); });
      const kept = data.rows.filter((r) => pass(r, -1));
      const rows = collapse(kept, data.columns, new Set(F.map((x) => x.k))); note = rows.note || '';
      return { ...data, rows, columns: data.columns, filterKeys: F.map((x) => x.k), filterNote: rows.note || '' };
    }
    function draw () {
      const b = host(); if (!b) return;
      b.hidden = !F.length; if (!F.length) { b.innerHTML = ''; return; }
      const off = ex();
      b.innerHTML = F.map((d, j) => {
        const o2 = (off[d.name] || []).filter((v) => d.values.includes(v));
        const txt = !o2.length ? 'All' : d.values.length - o2.length === 1 ? d.values.find((v) => !o2.includes(v)) : d.values.length === o2.length ? 'None' : `${d.values.length - o2.length} of ${d.values.length}`;
        return `<span class="sk-f"><span class="sk-fl">${esc(d.name)}</span><button type="button" class="sk-btn${o2.length ? ' some' : ''}" data-f="${j}">${FILTER_ICON}<span>${esc(txt)}</span></button></span>`;
      }).join('') + (note ? `<span class="sk-note">${esc(note)}</span>` : '') + (Object.values(off).some((a) => a && a.length) ? '<button type="button" class="sk-clear" data-fclear="1">Clear filters</button>' : '');
    }
    function set (next) {
      const clean = {}; Object.keys(next).forEach((k) => { if (next[k] && next[k].length) clean[k] = next[k]; });
      const v = o.view();
      if (o.authoring()) { delete v.filters; o.saveCfg({ ...o.cfg(), filters: clean }); } else v.filters = clean;
      if (o.saveView) o.saveView();
      o.onChange();
    }
    function onClick (e) {
      if (e.target.closest('[data-fclear]')) { closePop(); set({}); return; }
      const b = e.target.closest('[data-f]'); if (!b) return; e.stopPropagation();
      const j = +b.dataset.f; const d = F[j]; if (!d) return;
      if (openPop && openPop.dataset.f === String(j)) { closePop(); return; }
      const reopen = () => { const nb = bar && bar.querySelector(`[data-f="${j}"]`); if (nb) open(nb, j); };
      function open (btn, jj) {
        const dd = F[jj];
        const p = pick(btn, { title: dd.name, values: dd.values, full: dd.all, off: ex()[dd.name] || [], note: o.authoring() ? 'Saved with the workbook.' : 'For you only, until you reload.',
          apply: (s) => { const n = { ...ex() }; n[dd.name] = [...s]; set(n); setTimeout(reopen, 0); } });
        p.dataset.f = String(jj);
      }
      open(b, j);
    }
    return { prepare, draw, active: () => F.length > 0, keys: () => F.map((x) => x.k) };
  }

  if (document.head) injectCss(); else document.addEventListener('DOMContentLoaded', injectCss);
  window.StdKit = { MON, DATE_FMTS, dayText, periodText, pick, calendar, filters, closePop, CAL_ICON, FILTER_ICON, injectCss };
})();
