/* How-to Guide – a Tableau dashboard extension that plays an animated, step-by-step guide.
 * The guide runs the real extension's preview with sample data in a frame and drives it: a cursor moves, real buttons
 * are clicked, highlights and captions explain each step. Four chapters; click one to jump, click the picture to pause.
 * Opened as a dialog (…/how-to/index.html?guide=kpi-table&dialog=1) by the KPI Table's ? button too.
 */
/* global tableau */
'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
  const q = new URLSearchParams(location.search);
  const dialog = q.get('dialog') === '1'; const inline = q.get('inline') === '1'; // inline: played over the KPI Table itself
  const ICON = {
    pause: '<svg viewBox="0 0 16 16"><rect x="3.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/><rect x="9.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/></svg>',
    play: '<svg viewBox="0 0 16 16"><path d="M4.5 2.8v10.4l8.3-5.2z" fill="currentColor"/></svg>',
    restart: '<svg viewBox="0 0 16 16"><path d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M2.6 2.4v3.2h3.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  const W = 1200; const H = 720;

  let guide = null; let chapter = 0; let paused = false; let runId = 0; let resumeWait = null;
  let cur = { x: W * 0.72, y: H * 0.78 };

  // ---------------------------------------------------------------- start
  async function start () {
    // outside Tableau (or in a browser preview) initialize never answers: don't wait for it
    try {
      const init = inline ? null : dialog ? tableau.extensions.initializeDialogAsync() : tableau.extensions.initializeAsync();
      await Promise.race([init, new Promise((r) => setTimeout(r, 2500))]);
    } catch (e) { /* the guide also runs on its own (preview, or outside Tableau) */ }
    let id = q.get('guide');
    try { id = id || tableau.extensions.settings.get('guide'); } catch (e) { /* no settings */ }
    guide = window.HOWTO_GUIDES[id] || window.HOWTO_GUIDES['kpi-table'];
    $('title').textContent = guide.title; $('sub').textContent = guide.sub || '';
    $('chaps').innerHTML = guide.chapters.map((c, i) => `<button type="button" data-ch="${i}"><b>${i + 1}</b>${c.name}</button>`).join('');
    $('restart').innerHTML = ICON.restart;
    $('close').hidden = !(dialog || inline);
    $('close').onclick = () => { if (inline) { window.parent.postMessage('howto-close', location.origin); return; } try { tableau.extensions.ui.closeDialog(''); } catch (e) { window.close(); } };
    $('chaps').onclick = (e) => { const b = e.target.closest('[data-ch]'); if (b) play(+b.dataset.ch); };
    $('play').onclick = () => setPaused(!paused);
    $('over').onclick = () => setPaused(!paused);
    $('restart').onclick = () => play(0);
    fit(); window.addEventListener('resize', fit);
    setPaused(false);
    play(0);
  }

  // the stage keeps its 1200×720 layout and is scaled to fit the tile
  function fit () {
    const a = $('area'); const pad = Math.min(18, a.clientWidth * 0.025);
    const s = Math.max(0.1, Math.min((a.clientWidth - pad * 2) / W, (a.clientHeight - pad * 2) / H));
    const st = $('stage'); st.style.transform = `scale(${s})`;
    st.style.left = Math.round((a.clientWidth - W * s) / 2) + 'px'; st.style.top = Math.round((a.clientHeight - H * s) / 2) + 'px';
  }

  function setPaused (p) {
    paused = p; document.body.classList.toggle('ht-paused', p);
    $('play').innerHTML = p ? ICON.play : ICON.pause; $('play').title = p ? 'Play' : 'Pause';
    if (!p && resumeWait) { const r = resumeWait; resumeWait = null; r(); }
  }

  // ---------------------------------------------------------------- timing that pauses and stops
  class Stop extends Error {}
  function wait (ms, id) {
    return new Promise((resolve, reject) => {
      let left = ms; let t0 = performance.now(); let timer = 0;
      const tick = () => {
        if (id !== runId) return reject(new Stop());
        if (paused) { left -= performance.now() - t0; resumeWait = () => { t0 = performance.now(); tick(); }; return; }
        if (left <= 0) return resolve();
        t0 = performance.now(); timer = setTimeout(() => { left -= performance.now() - t0; t0 = performance.now(); tick(); }, Math.min(left, 100));
      };
      tick(); void timer;
    });
  }

  // ---------------------------------------------------------------- the frame
  const fwin = () => $('frame').contentWindow; const fdoc = () => $('frame').contentDocument;
  function cfgFor (ch) {
    const base = guide.cfg || {}; const own = ch.cfg || {};
    const metrics = { ...(base.metrics || {}) };
    Object.entries(own.metrics || {}).forEach(([k, v]) => { metrics[k] = { ...(metrics[k] || {}), ...v }; });
    return { ...base, ...own, metrics };
  }
  async function loadChapter (ch, id) {
    // a clean start: forget what earlier chapters clicked (only the guide's own sample pages)
    try { Object.keys(sessionStorage).filter((k) => k.includes('/dev/preview.html')).forEach((k) => sessionStorage.removeItem(k)); } catch (e) { /* storage blocked */ }
    const url = guide.src + '&cfg=' + encodeURIComponent(JSON.stringify(cfgFor(ch)));
    const fr = $('frame');
    await new Promise((resolve) => { fr.onload = resolve; fr.src = url; });
    // ready when the table has cells
    for (let i = 0; i < 60; i++) {
      if (id !== runId) throw new Stop();
      try { if (fdoc().querySelector('.kt-c')) break; } catch (e) { /* loading */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    try { const st = fdoc().createElement('style'); st.textContent = 'html,body{cursor:default!important}'; fdoc().head.appendChild(st); } catch (e) { /* ignore */ }
  }
  const els = (sel) => { try { return [...fdoc().querySelectorAll(sel)]; } catch (e) { return []; } };
  function box (list, pad = 0) {
    let x0 = 1e9; let y0 = 1e9; let x1 = -1e9; let y1 = -1e9;
    list.forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width && !r.height) return; x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); });
    if (x0 > x1) return null;
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
  }

  // ---------------------------------------------------------------- the guide's marks
  function caption (text) {
    const c = $('cap'); c.classList.add('out');
    setTimeout(() => { c.innerHTML = text; c.classList.remove('out'); }, 200);
  }
  function ring (r) {
    const el = $('ring'); if (!r) { el.style.opacity = 0; return; }
    Object.assign(el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', opacity: 1 });
  }
  async function moveTo (x, y, id, ms) {
    const c = $('cursor'); const d = Math.hypot(x - cur.x, y - cur.y);
    const t = ms || Math.max(350, Math.min(1000, 300 + d * 0.9));
    c.style.transitionDuration = t + 'ms'; c.style.opacity = 1; c.style.left = x + 'px'; c.style.top = y + 'px'; cur = { x, y };
    await wait(t + 60, id);
  }
  const center = (el) => { const r = el.getBoundingClientRect(); return [r.left + Math.min(r.width / 2, 40), r.top + r.height / 2]; };
  function fire (el, type, x, y) {
    const Ev = fwin().MouseEvent; el.dispatchEvent(new Ev(type, { bubbles: true, cancelable: true, view: fwin(), clientX: x, clientY: y, button: 0 }));
  }

  // ---------------------------------------------------------------- run
  async function play (from) {
    const id = ++runId; resumeWait = null; ring(null);
    if (paused) setPaused(false);
    try {
      for (chapter = from; chapter < guide.chapters.length; chapter++) {
        const ch = guide.chapters[chapter];
        document.querySelectorAll('#chaps button').forEach((b) => b.classList.toggle('on', +b.dataset.ch === chapter));
        $('step').textContent = `${chapter + 1} · ${ch.name}`;
        await loadChapter(ch, id);
        const total = ch.steps.length;
        for (let i = 0; i < total; i++) {
          if (id !== runId) throw new Stop();
          progress(chapter, i / total);
          await step(ch.steps[i], id);
        }
      }
      progress(guide.chapters.length, 0); ring(null);
      $('cursor').style.opacity = 0;
      document.querySelectorAll('#chaps button').forEach((b) => b.classList.remove('on'));
      $('step').textContent = 'Done';
      caption('That\'s it. Pick a chapter above to see it again. <button type="button" id="again">Play again</button>');
      setTimeout(() => { const b = $('again'); if (b) b.onclick = () => play(0); }, 260);
    } catch (e) { if (!(e instanceof Stop)) console.error(e); }
  }
  function progress (ch, f) { $('prog').style.width = (100 * (ch + f) / guide.chapters.length) + '%'; }

  async function step (s, id) {
    if (s.cap) caption(s.cap);
    if (s.wait) await wait(s.wait, id);
    if (s.unring) ring(null);
    if (s.ring) { const list = els(s.ring).slice(0, s.n || undefined); ring(box(list, s.pad || 0)); await wait(450, id); }
    if (s.scroll) {
      const el = els(s.scroll)[0]; if (el) { el.scrollTo({ top: s.top, behavior: 'smooth' }); await wait(s.ms || 900, id); }
    }
    if (s.leave) { await moveTo(W * 0.62, H - 40, id); try { fire(fdoc().body, 'mousemove', W * 0.62, H - 40); } catch (e) { /* ignore */ } }
    const target = s.move || s.click || s.hover;
    if (target) {
      const el = els(target)[0]; if (!el) return; // a step the sample can't show: skip it
      const [x, y] = center(el);
      await moveTo(x, y, id, s.ms);
      fire(el, 'mouseover', x, y); fire(el, 'mousemove', x, y);
      if (s.click) {
        const c = $('cursor'); c.classList.add('down');
        const rp = $('ripple'); rp.style.left = x + 'px'; rp.style.top = y + 'px'; rp.classList.remove('go'); void rp.offsetWidth; rp.classList.add('go');
        await wait(140, id);
        fire(el, 'pointerdown', x, y); fire(el, 'mousedown', x, y); fire(el, 'pointerup', x, y); fire(el, 'mouseup', x, y);
        el.click();
        c.classList.remove('down');
        await wait(250, id);
      }
    }
  }

  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start); else start();
})();
