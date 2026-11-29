// 매뉴얼 제3판: 지역주력산업 65 화면
const { chromium } = require('playwright');
const OUT = __dirname + '/shots/'; require('fs').mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE || 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1.5, colorScheme: 'light' });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE + '?m=' + Date.now() + '#analysis/theme/jr65/37'); await p.waitForTimeout(3500);
  await p.addStyleTag({ content: '.site-head, .rx-pick { position: static !important; } .tip { display: none !important; } .tabbar{display:none!important}' }); await p.waitForTimeout(400);
  for (const [sel, name, maxH] of [['#j65-map', 'jr65-map', 900], ['#j65-board', 'jr65-board', 1000]]) {
    const e = await p.$(sel); if (!e) { console.log('missing', sel); continue; }
    await e.scrollIntoViewIfNeeded(); await p.waitForTimeout(700);
    const r = await e.evaluate(el => { const b = el.getBoundingClientRect(); return { x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height }; });
    const h = Math.min(r.h, maxH);
    await p.screenshot({ path: OUT + name + '.png', fullPage: true, clip: { x: r.x, y: r.y, width: r.w, height: h } });
    console.log('ok', name, Math.round(r.w) + 'x' + Math.round(h) + (h < r.h ? ' (전체 ' + Math.round(r.h) + ')' : ''));
  }
  console.log('errors', errs); await b.close();
})();
