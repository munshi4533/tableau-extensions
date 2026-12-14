/* PointerSort: drag rows by a handle to re-order them, with pointer events
 * (works in Tableau Desktop, Server, and on touch; no native HTML5 drag and drop).
 * PointerSort.attach(container, { handle, row, idOf(rowEl), onDrop(id, targetId, after) })
 * Rows get .dragging (the one moved) and .drop-a / .drop-b (insert above / below). */
(function () {
  let lastDrop = 0;
  function attach (box, o) {
    let st = null;
    const rows = () => [...box.querySelectorAll(o.row)];
    const clear = () => rows().forEach((r) => r.classList.remove('drop-a', 'drop-b', 'dragging'));
    box.addEventListener('pointerdown', (e) => {
      const h = e.target.closest(o.handle); if (!h || !box.contains(h) || e.button > 0) return;
      const r = h.closest(o.row); if (!r) return;
      e.preventDefault(); e.stopPropagation();
      st = { id: o.idOf(r), el: r, y: e.clientY, moved: false, target: null, after: false, pid: e.pointerId };
      try { h.setPointerCapture(e.pointerId); } catch (er) { /* n/a */ }
    });
    box.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.pid) return;
      if (!st.moved && Math.abs(e.clientY - st.y) < 4) return;
      if (!st.moved) { st.moved = true; st.el.classList.add('dragging'); document.body.style.cursor = 'grabbing'; }
      e.preventDefault();
      const list = rows(); let best = null;
      for (const r of list) { const b = r.getBoundingClientRect(); if (e.clientY >= b.top - 2 && e.clientY <= b.bottom + 2) { best = r; break; } }
      if (!best && list.length) { const f = list[0].getBoundingClientRect(); best = e.clientY < f.top ? list[0] : list[list.length - 1]; }
      list.forEach((r) => r.classList.remove('drop-a', 'drop-b'));
      if (!best) return;
      const b = best.getBoundingClientRect(); const after = e.clientY > b.top + b.height / 2;
      best.classList.add(after ? 'drop-b' : 'drop-a'); st.target = o.idOf(best); st.after = after;
      // scroll a scrolling list near its edges
      const sc = best.closest('[data-scroll], .kt-mt-menu, main, .fx-body') || null;
      if (sc) { const sb = sc.getBoundingClientRect(); if (e.clientY < sb.top + 24) sc.scrollTop -= 8; else if (e.clientY > sb.bottom - 24) sc.scrollTop += 8; }
    });
    const end = (e) => {
      if (!st || (e && e.pointerId !== st.pid)) return;
      const s0 = st; st = null; document.body.style.cursor = ''; clear();
      if (!s0.moved) return;
      lastDrop = Date.now();
      if (s0.target && s0.target !== s0.id) o.onDrop(s0.id, s0.target, s0.after);
    };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    // a drag must not count as a click on the row (e.g. ticking a metric)
    box.addEventListener('click', (e) => { if (Date.now() - lastDrop < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
  }
  window.PointerSort = { attach, justDropped: () => Date.now() - lastDrop < 400 };
})();
