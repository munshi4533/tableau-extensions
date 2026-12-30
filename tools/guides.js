// Picture guides: guides/<id>.html + guides/img/<id>-*.jpg, from tools/guides_content.js.
//   cd <repo> && python3 -m http.server 8765 &   then   node tools/guides.js [ext…]      (add --pages to rewrite only the text)
// Runs the previews with sample data, so it needs Playwright. It writes only to guides/: no extension file is touched.
const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..'); const C = require('./guides_content.js');
const args = process.argv.slice(2); const pagesOnly = args.includes('--pages'); const only = args.filter((a) => !a.startsWith('--'));
const ids = Object.keys(C).filter((i) => !only.length || only.includes(i));
const heights = JSON.parse(fs.readFileSync(path.join(__dirname, 'gallery_heights.json')));
const ext = (id) => JSON.parse(fs.readFileSync(path.join(root, 'extensions', id, 'extension.json')));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const previewUrl = (id, sc) => { const g = ext(id).gallery || {}; const q = new URLSearchParams(); const s = sc || g.scenario; if (s) q.set('scenario', s); if (g.cfg) q.set('cfg', JSON.stringify(g.cfg)); return `extensions/${id}/dev/preview.html?${q}`; };

// in the page: find what a mark points at
const FIND = `window.__find = (sel) => {
  if (sel[0] !== '=' && sel[0] !== '^') { return [...document.querySelectorAll(sel)].find((e) => { const r = e.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight && r.left >= 0; }) || null; }
  const want = sel.slice(1); const norm = (e) => (e.textContent || '').replace(/\\s+/g, ' ').trim();
  const ok = [...document.querySelectorAll('body *')].filter((e) => { if (/^(SCRIPT|STYLE|OPTION|SELECT)$/.test(e.tagName) || e.closest('[style*="z-index: 9999"]')) return false; const r = e.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight || r.left < 0 || r.left > innerWidth) return false; const t = norm(e); return sel[0] === '=' ? t === want : t.startsWith(want); });
  ok.sort((a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.width * x.height - y.width * y.height; });
  return ok[0] || null; };`;

async function shoot () {
  const { chromium } = require('playwright'); const port = process.env.PORT || 8765; const b = await chromium.launch(); const miss = [];
  const dir = path.join(root, 'guides', 'img'); fs.mkdirSync(dir, { recursive: true });
  const open = async (id, sc, h, w, css) => {
    const p = await b.newPage({ viewport: { width: w || 1000, height: h || heights[id] || 560 }, deviceScaleFactor: 2 }); p.on('pageerror', (e) => miss.push(`${id}: ${e.message}`));
    if (css) await p.addInitScript((c) => { const add = () => { const s = document.createElement('style'); s.textContent = c; document.documentElement.appendChild(s); }; if (document.documentElement) add(); else new MutationObserver((x, o) => { if (document.documentElement) { o.disconnect(); add(); } }).observe(document, { childList: true }); }, css);
    await p.goto(`http://localhost:${port}/${previewUrl(id, sc)}`); await p.waitForTimeout(1500); await p.evaluate(FIND); return p;
  };
  const noBar = (p) => p.evaluate(() => { const s = document.querySelector('select[title="Sample data scenario"]'); if (s) s.parentElement.style.display = 'none'; });
  const at = async (p, id, sel) => { const h = await p.evaluateHandle((s) => window.__find(s), sel); const e = h.asElement(); if (!e) miss.push(`${id}: not found ${sel}`); return e; };
  for (const id of ids) {
    const c = C[id];
    // 1. the main picture with numbers
    const H = heights[id] || 560;   // room on the left and at the top for the numbers
    let p = await open(id, null, H + 18, 1028, `body{position:relative!important;transform:translate(28px,18px);width:1000px!important;height:${H}px!important;margin:0!important} html{background:#fff;overflow:hidden}`);
    await noBar(p); await p.waitForTimeout(700);
    const bad = await p.evaluate((marks) => {
      const out = [];
      marks.forEach(([sel,, place], i) => {
        const e = window.__find(sel); if (!e) { out.push(sel); return; }
        const r = e.getBoundingClientRect(); const how = place || (/^(BUTTON|SELECT|INPUT)$/.test(e.tagName) || e.closest('button') ? 't' : 'l');
        const x = how === 't' || how === 'b' ? r.left + r.width / 2 : r.left - 13; const y = how === 't' ? r.top - 7 : how === 'b' ? r.bottom + 9 : r.top + Math.min(r.height, 26) / 2;
        const d = document.createElement('div'); d.textContent = i + 1;
        d.style.cssText = `position:fixed;left:${Math.max(1, x - 10)}px;top:${Math.max(1, y - 10)}px;width:20px;height:20px;border-radius:50%;background:#c2410c;color:#fff;font:700 12.5px/20px -apple-system,Segoe UI,Arial,sans-serif;text-align:center;z-index:99999;box-shadow:0 0 0 1.5px #fff`;
        document.documentElement.appendChild(d);
      }); return out;
    }, c.read); bad.forEach((s) => miss.push(`${id}: mark not found ${s}`));
    await p.screenshot({ path: path.join(dir, `${id}-read.jpg`), type: 'jpeg', quality: 74 }); await p.close();
    // 2. using it
    for (let n = 0; n < c.use.length; n++) {
      const u = c.use[n]; p = await open(id, u.sc, u.h, u.w); await noBar(p);
      for (const [op, sel, a, y] of u.do) {
        if (op === 'tryclick') { const e = await p.$(sel); if (e) await e.click({ force: true }); else miss.push(`${id}: tryclick ${sel}`); } else {
          const e = await at(p, id, sel); if (!e) continue;
          if (op === 'click') await e.click({ force: true });
          if (op === 'type') await e.type(a);
          if (op === 'select') await e.selectOption({ index: a });
          if (op === 'hover') { const r = await e.boundingBox(); await p.mouse.move(r.x + r.width * a - 4, r.y + r.height * y); await p.mouse.move(r.x + r.width * a, r.y + r.height * y); }
        } await p.waitForTimeout(550);
      }
      await p.screenshot({ path: path.join(dir, `${id}-use${n + 1}.jpg`), type: 'jpeg', quality: 74 }); await p.close();
    }
    // 3. the Format window, first tab
    p = await open(id, null, 820); const [tab] = c.format[0];
    const btn = await at(p, id, '^Format Extension'); if (btn) await btn.click({ force: true }); await p.waitForTimeout(1200);
    const fr = p.frames().find((f) => /format/.test(f.url()));
    if (fr) { const t = await fr.$(`[data-tab="${tab}"]`); if (t) await t.click(); await p.waitForTimeout(400); const el = await fr.frameElement(); await el.screenshot({ path: path.join(dir, `${id}-format.jpg`), type: 'jpeg', quality: 74 }); } else miss.push(`${id}: no Format window`);
    await p.close(); console.log('  ✓', id);
  }
  await b.close(); if (miss.length) console.log('PROBLEMS\n' + miss.join('\n'));
}

function size (f) { const d = fs.readFileSync(f); let i = 2; while (i < d.length) { if (d[i] !== 0xff) { i++; continue; } const m = d[i + 1]; if (m >= 0xc0 && m <= 0xc3) return [d.readUInt16BE(i + 7), d.readUInt16BE(i + 5)]; i += 2 + d.readUInt16BE(i + 2); } return [1000, 560]; }
function page (id) {
  const m = ext(id); const c = C[id]; const css = fs.readFileSync(path.join(__dirname, 'guide.css'), 'utf8');
  const img = (n, alt, lazy = true) => { const f = path.join(root, 'guides', 'img', `${id}-${n}.jpg`); const [w, h] = size(f); const v = require('crypto').createHash('md5').update(fs.readFileSync(f)).digest('hex').slice(0, 8); return `<img src="img/${id}-${n}.jpg?v=${v}" width="${w / 2}" height="${h / 2}" alt="${esc(alt)}"${lazy ? ' loading="lazy"' : ''} />`; };
  const trex = m.manifestName + '.trex'; const all = Object.keys(C);
  const names = all.map((i) => [i, ext(i).name]).concat([['month-compare', 'Month Compare']]).sort((a, b) => a[1].localeCompare(b[1]));
  return `<!DOCTYPE html>
<!-- GENERATED by tools/guides.js from tools/guides_content.js. Do not edit by hand. -->
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>How to use ${esc(m.name)}</title>
  <style>
${css}  </style>
</head>
<body>
  <main>
    <nav class="crumb"><a href="../index.html#${id}">All extensions</a>
      <label>Guide <select onchange="location.href=this.value">${names.map(([i, n]) => `<option value="${i === 'month-compare' ? '../extensions/month-compare/guide.html' : i + '.html'}"${i === id ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label></nav>
    <h1>How to use ${esc(m.name)}</h1>
    <p class="lead">${c.lead}</p>
    <div class="actions"><a class="btn" href="../manifests/${trex}" download>Download ${trex}</a><a class="btn2" href="../${esc(previewUrl(id))}">Try it with sample data</a></div>
    <p class="toc"><a href="#read">Read it</a> <a href="#setup">Set it up</a> <a href="#use">Use it</a> <a href="#format">Format it</a> <a href="#help">Questions</a></p>

    <section id="read">
      <h2>Read it</h2>
      <figure>${img('read', m.name + ' with numbered parts, explained in the list below', false)}</figure>
      <ol class="marks">${c.read.map(([, t]) => `<li>${t}</li>`).join('')}</ol>
      <p class="note">All pictures use made-up data.</p>
    </section>

    <section id="setup">
      <h2>Set it up</h2>
      <div class="setup">
        <ol class="steps">
          <li>On a worksheet, open the mark type list on the Marks card and choose <b>Viz Extensions → Add Extension → Access Local Viz Extensions</b>. Pick <code>${trex}</code>.</li>
          ${c.steps.map((s) => `<li>${s}</li>`).join('\n          ')}
        </ol>
        <div class="card" role="img" aria-label="Drawing of the Marks card with example fields on each shelf">
          <div class="mt">Marks</div><div class="md">${esc(m.name)}</div>
          ${c.pills.map(([s, f]) => `<div class="sh"><span>${esc(s)}</span><div>${f.map((x) => `<i>${esc(x)}</i>`).join('')}</div></div>`).join('')}
          <div class="fe">Format Extension</div>
        </div>
      </div>
    </section>

    <section id="use">
      <h2>Use it</h2>
      ${c.use.map((u, n) => `<h3>${u.t}</h3>\n      <p>${u.p}</p>\n      <figure>${img('use' + (n + 1), m.name + ': ' + u.t)}</figure>`).join('\n      ')}
    </section>

    <section id="format">
      <h2>Format it</h2>
      <p>Click <b>Format Extension</b> on the Marks card, or right-click the chart. Changes show on the sheet straight away, and <b>Cancel</b> undoes them.</p>
      <div class="fmt">
        <figure>${img('format', 'The Format window of ' + m.name + ', ' + c.format[0][1] + ' tab')}</figure>
        <dl>${c.format.map(([, n, t]) => `<div><dt>${esc(n)}</dt><dd>${t}</dd></div>`).join('')}</dl>
      </div>
      ${['funnel', 'stage-flow', 'smart-table'].includes(id) ? '' : '<p>The buttons you leave on while editing are where viewers start. A viewer’s own choices are only for them.</p>'}
    </section>

    <section id="help">
      <h2>Questions</h2>
      <dl class="faq">${c.faq.map(([q, a]) => `<div><dt>${q}</dt><dd>${a}</dd></div>`).join('')}
        <div><dt>It doesn’t open on Tableau Server or Cloud.</dt><dd>An admin has to allow <b>https://munshi4533.github.io</b> once, in the extension settings.</dd></div></dl>
    </section>
  </main>
</body>
</html>
`;
}
(async () => { if (!pagesOnly) await shoot(); ids.forEach((id) => fs.writeFileSync(path.join(root, 'guides', id + '.html'), page(id))); console.log(ids.length, 'guides'); })();
