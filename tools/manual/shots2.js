// 매뉴얼 제3판에 더한 화면(산업테마·식품 가치사슬·인구·지역소멸·입지)과 바뀐 메뉴 그림
const { chromium } = require('playwright');
const OUT = __dirname + '/shots/'; require('fs').mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE || 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1.5, colorScheme: 'light' });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  async function go(h, wait) { await p.goto(BASE + '?m=' + Date.now() + '#' + h); await p.waitForTimeout(wait || 2500); await p.addStyleTag({ content: '.site-head, .rx-pick { position: static !important; } .tip { display: none !important; } .tabbar{display:none!important}' }); await p.waitForTimeout(400); }
  async function shot(sel, name, maxH, el) {
    const e = el || await p.$(sel); if (!e) { console.log('missing', sel, name); return; }
    await e.scrollIntoViewIfNeeded(); await p.waitForTimeout(700);
    const r = await e.evaluate(el => { const b = el.getBoundingClientRect(); return { x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height }; });
    const h = Math.min(r.h, maxH || 1e9);
    await p.screenshot({ path: OUT + name + '.png', fullPage: true, clip: { x: r.x, y: r.y, width: r.w, height: h } });
    console.log('ok', name, Math.round(r.w) + 'x' + Math.round(h) + (h < r.h ? ' (전체 ' + Math.round(r.h) + ')' : ''));
  }
  await go('home', 1800);
  await p.screenshot({ path: OUT + 'menu.png', clip: { x: 0, y: 0, width: 1200, height: 92 } });
  await p.screenshot({ path: OUT + 'home.png', clip: { x: 0, y: 0, width: 1200, height: 760 } }); console.log('ok home');
  await go('analysis/theme/jr/jr-mobility/37', 3500);
  await shot('.tm-pick', 'theme-pick'); await shot('#tm-sido', 'theme-sido', 760);
  await go('analysis/theme/fchain/37/meat', 3500);
  await shot('#fc-mx', 'fchain', 1000); await shot('#fc-cmp', 'fchain-cmp', 760); await shot('#fc-exp', 'fchain-exp', 760);
  await go('analysis/pop/37520', 4000);
  await shot('#pp-map', 'pop-map', 900); await shot('#pp-quad', 'pop-quad', 760); await shot('#pp-detail', 'pop-detail', 1000);
  console.log('errors', errs);
  await b.close();
})();
