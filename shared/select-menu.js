/* SelectMenu: our own drop-down list for every <select> on the page.
 * Tableau Desktop's built-in browser opens the native list in the wrong place (far from the box),
 * so the native popup is stopped and this list opens right under (or above) the box instead.
 * The <select> stays the source of truth: picking sets its value and fires a normal 'change' event.
 * Load it on a page and it works by itself; SelectMenu.close() closes an open list. */
(function () {
  if (window.SelectMenu) return;
  const CSS = `
.sm-menu { position: fixed; z-index: 2147483000; background: #fff; border: 1px solid rgba(11,11,11,.12); border-radius: 10px;
  box-shadow: 0 12px 30px rgba(0,0,0,.16); padding: 4px; overflow: auto; font: 12px/1.3 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #1d1e22; }
.sm-menu .sm-filter { display: block; width: calc(100% - 4px); margin: 2px 2px 4px; padding: 5px 8px; border: 1px solid #d9dce2; border-radius: 7px; font: inherit; box-sizing: border-box; }
.sm-menu .sm-item { display: block; width: 100%; text-align: left; border: 0; background: none; font: inherit; color: inherit; padding: 6px 10px; border-radius: 7px; cursor: pointer; white-space: nowrap; }
.sm-menu .sm-item:hover, .sm-menu .sm-item.act { background: #f1f3f7; }
.sm-menu .sm-item.on { color: #2a5bd7; font-weight: 600; }
.sm-menu .sm-item[hidden] { display: none; }
.sm-menu .sm-none { padding: 6px 10px; color: #8c9099; }`;
  let menu = null; let owner = null; let act = -1;

  function injectCss () { if (document.getElementById('sm-css')) return; const s = document.createElement('style'); s.id = 'sm-css'; s.textContent = CSS; document.head.appendChild(s); }
  function close () { if (menu) { menu.remove(); menu = null; } owner = null; act = -1; }
  const items = () => (menu ? [...menu.querySelectorAll('.sm-item:not([hidden])')] : []);
  function setAct (i) { const it = items(); if (!it.length) return; act = Math.max(0, Math.min(it.length - 1, i)); it.forEach((x, k) => x.classList.toggle('act', k === act)); it[act].scrollIntoView({ block: 'nearest' }); }
  function pick (i) {
    let sel = owner; close(); if (!sel) return;
    if (!sel.isConnected) { // the page redrew while the list was open: find the same box again
      const k = ['data-param', 'name', 'id'].find((a) => sel.getAttribute(a));
      sel = k ? document.querySelector(`select[${k}="${CSS.escape(sel.getAttribute(k))}"]`) : null; if (!sel) return;
    }
    if (String(sel.selectedIndex) !== String(i)) { sel.selectedIndex = i; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    try { sel.focus({ preventScroll: true }); } catch (e) { /* n/a */ }
  }
  function place (sel) {
    const r = sel.getBoundingClientRect(); const vw = window.innerWidth; const vh = window.innerHeight;
    menu.style.minWidth = Math.max(r.width, 140) + 'px'; menu.style.maxWidth = Math.max(r.width, Math.min(360, vw - 12)) + 'px';
    const below = vh - r.bottom - 8; const above = r.top - 8; const want = Math.min(menu.scrollHeight, 320);
    const down = below >= want || below >= above;
    const h = Math.max(80, Math.min(want, down ? below : above));
    menu.style.maxHeight = h + 'px';
    menu.style.top = (down ? r.bottom + 4 : Math.max(4, r.top - 4 - Math.min(h, menu.scrollHeight))) + 'px';
    const w = menu.offsetWidth; menu.style.left = Math.max(4, Math.min(vw - w - 4, r.left)) + 'px';
  }
  function open (sel) {
    close(); injectCss(); owner = sel;
    menu = document.createElement('div'); menu.className = 'sm-menu'; menu.setAttribute('role', 'listbox');
    const opts = [...sel.options];
    let html = opts.length > 12 ? '<input class="sm-filter" type="text" placeholder="Search…">' : '';
    html += opts.map((o, i) => `<button type="button" class="sm-item${i === sel.selectedIndex ? ' on' : ''}" data-i="${i}"${o.disabled ? ' disabled' : ''}>${o.textContent.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</button>`).join('');
    menu.innerHTML = html;
    document.body.appendChild(menu); place(sel);
    const on = menu.querySelector('.sm-item.on'); if (on) { on.scrollIntoView({ block: 'nearest' }); act = items().indexOf(on); }
    menu.addEventListener('mousedown', (e) => { if (!e.target.closest('.sm-filter')) e.preventDefault(); });
    menu.addEventListener('click', (e) => { const b = e.target.closest('.sm-item'); if (b && !b.disabled) pick(+b.dataset.i); });
    const f = menu.querySelector('.sm-filter');
    if (f) {
      f.addEventListener('input', () => { const q = f.value.trim().toLowerCase(); menu.querySelectorAll('.sm-item').forEach((b) => { b.hidden = !!q && !b.textContent.toLowerCase().includes(q); }); act = -1; setAct(0); });
      f.addEventListener('keydown', keys); setTimeout(() => f.focus(), 0);
    }
  }
  function keys (e) {
    if (!menu) return;
    if (e.key === 'Escape') { e.preventDefault(); const s = owner; close(); if (s) s.focus(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setAct(act + 1); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setAct(act - 1); return; }
    if (e.key === 'Enter') { e.preventDefault(); const it = items()[act]; if (it) pick(+it.dataset.i); }
  }

  // stop the native list and open ours (mousedown is what opens the native one)
  document.addEventListener('mousedown', (e) => {
    const sel = e.target.closest && e.target.closest('select');
    if (menu && !e.target.closest('.sm-menu') && sel !== owner) close();
    if (!sel || sel.disabled || sel.multiple || sel.size > 1 || sel.dataset.native !== undefined) return;
    e.preventDefault();
    if (owner === sel) { close(); return; }
    try { sel.focus({ preventScroll: true }); } catch (er) { /* n/a */ }
    open(sel);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (menu) { if (!e.target.closest || !e.target.closest('.sm-filter')) keys(e); return; }
    const sel = e.target && e.target.tagName === 'SELECT' ? e.target : null;
    if (sel && (e.key === ' ' || e.key === 'Enter' || (e.altKey && e.key === 'ArrowDown'))) { e.preventDefault(); open(sel); }
  }, true);
  window.addEventListener('resize', close);
  document.addEventListener('scroll', (e) => { if (menu && !menu.contains(e.target)) close(); }, true);
  window.addEventListener('blur', close);

  window.SelectMenu = { close };
})();
