// Takes a sample picture of every extension for the gallery (landing page):
//   cd <repo> && python3 -m http.server 8765 &   then   node tools/gallery_shots.js
// Each picture: extensions/<id>/sample.jpg (the preview with sample data, scenario and settings from "gallery" in extension.json).
// Needs Playwright (npm i playwright; npx playwright install chromium).
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
(async () => {
  const root = path.resolve(__dirname, '..'); const port = process.env.PORT || 8765;
  const heights = JSON.parse(fs.readFileSync(path.join(__dirname, 'gallery_heights.json')));
  const only = process.argv.slice(2);
  const exts = fs.readdirSync(path.join(root, 'extensions')).filter((d) => fs.existsSync(path.join(root, 'extensions', d, 'extension.json')) && (!only.length || only.includes(d)));
  const b = await chromium.launch();
  for (const id of exts) {
    const m = JSON.parse(fs.readFileSync(path.join(root, 'extensions', id, 'extension.json')));
    const g = m.gallery || {};
    const q = new URLSearchParams(); if (g.scenario) q.set('scenario', g.scenario); if (g.cfg) q.set('cfg', JSON.stringify(g.cfg));
    const p = await b.newPage({ viewport: { width: 1000, height: heights[id] || 560 }, deviceScaleFactor: 2 });
    await p.goto(`http://localhost:${port}/extensions/${id}/dev/preview.html?${q}`); await p.waitForTimeout(id === "how-to" ? 7000 : 1600);
    await p.evaluate(() => { const s = document.querySelector('select[title="Sample data scenario"]'); if (s && s.parentElement) s.parentElement.remove(); }); // the preview toolbar
    await p.screenshot({ path: path.join(root, 'extensions', id, 'sample.jpg'), type: 'jpeg', quality: 72 });
    console.log('  ✓', id); await p.close();
  }
  await b.close();
})();
