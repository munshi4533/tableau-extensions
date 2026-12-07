/* Bar style: the standard bar rounding for every extension.
 *
 * Settings (put them in the extension's DEFAULTS):
 *   roundWhere:   'top' | 'both' | 'none'   which end of each bar is rounded
 *   cornerRadius: 0–30 px (30 = fully round)
 *   barWidth:     % of the slot a bar fills
 *
 * Chart:  BarStyle.path(x, y, w, h, cfg, { negative, horizontal })  → an SVG path "d"
 *         The "top" is the value end of the bar: the top of an upward bar, the bottom
 *         of a negative one, the right end of a horizontal one.
 * Format: put BarStyle.FORMAT_FIELDS in the "Bars" section of format.html
 *         and call BarStyle.syncFormat(cfg) after every change.
 */
(function () {
  'use strict';
  const DEFAULTS = { roundWhere: 'top', cornerRadius: 4, barWidth: 70 };

  // rounding at both value-end corners (a) and both base corners (b)
  function rect (x, y, w, h, a, b, horizontal) {
    w = Math.max(0, w); h = Math.max(0, h);
    const lim = horizontal ? Math.min(h / 2, w) : Math.min(w / 2, h);
    a = Math.max(0, Math.min(a, lim)); b = Math.max(0, Math.min(b, lim));
    // a short bar rounded at both ends: the two ends share its length
    const len = horizontal ? w : h; if (a + b > len) { const k = len / (a + b); a *= k; b *= k; }
    if (horizontal) { // a = right end, b = left end
      return `M${x + b},${y} H${x + w - a} Q${x + w},${y} ${x + w},${y + a} V${y + h - a} Q${x + w},${y + h} ${x + w - a},${y + h} H${x + b} Q${x},${y + h} ${x},${y + h - b} V${y + b} Q${x},${y} ${x + b},${y} Z`;
    }
    // a = top end, b = bottom end
    return `M${x},${y + a} Q${x},${y} ${x + a},${y} H${x + w - a} Q${x + w},${y} ${x + w},${y + a} V${y + h - b} Q${x + w},${y + h} ${x + w - b},${y + h} H${x + b} Q${x},${y + h} ${x},${y + h - b} Z`;
  }

  function radius (cfg, thickness) {
    const where = (cfg && cfg.roundWhere) || DEFAULTS.roundWhere;
    if (where === 'none') return 0;
    const r = cfg && cfg.cornerRadius !== undefined ? +cfg.cornerRadius : DEFAULTS.cornerRadius;
    return Math.max(0, Math.min(r >= 30 ? Infinity : (r || 0), thickness / 2));
  }

  function path (x, y, w, h, cfg, opt) {
    opt = opt || {};
    const r = radius(cfg, opt.horizontal ? h : w);
    const end = r; const base = (cfg && cfg.roundWhere) === 'both' ? r : 0;
    // the value end is the top (or right); a negative bar's value end is the bottom (or left)
    return opt.negative ? rect(x, y, w, h, base, end, opt.horizontal) : rect(x, y, w, h, end, base, opt.horizontal);
  }

  const FORMAT_FIELDS = `
    <label class="fx-field">Round <select name="roundWhere"><option value="top">The top of each bar</option><option value="both">Both ends of each bar</option><option value="none">Nothing (square)</option></select></label>
    <label class="fx-field" id="radiusField">Corner radius: <b id="radiusVal"></b><input type="range" name="cornerRadius" min="0" max="30" step="1" /></label>`;

  function syncFormat (cfg) {
    const v = document.getElementById('radiusVal'); const f = document.getElementById('radiusField');
    if (v) v.textContent = +cfg.cornerRadius >= 30 ? 'fully round' : (+cfg.cornerRadius || 0) + ' px';
    if (f) f.hidden = cfg.roundWhere === 'none';
  }

  window.BarStyle = { DEFAULTS, path, radius, rect, FORMAT_FIELDS, syncFormat };
})();
