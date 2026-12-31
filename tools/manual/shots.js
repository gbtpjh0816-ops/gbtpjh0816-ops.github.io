// 매뉴얼 제2판·사용 안내 그림(현재 화면). 요소 높이는 사용 안내 그림 상한까지 찍고, 매뉴얼 그림은 나중에 잘라 쓴다
const { chromium } = require('playwright');
const OUT = __dirname + '/shots/'; require('fs').mkdirSync(OUT, { recursive: true });
require('fs').mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1.5, colorScheme: 'light' });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  async function go(h, wait) { await p.goto('http://localhost:8765/?m=' + Date.now() + '#' + h); await p.waitForTimeout(wait || 2500); await p.addStyleTag({ content: '.site-head, .rx-pick { position: static !important; } .tip { display: none !important; } .tabbar{display:none!important}' }); await p.waitForTimeout(400); }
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
  await go('indicators/lq', 2800); await shot('.ia-panel', 'indicator', 1137);
  await go('analysis/00', 3200); await shot('#rx-map', 'national-map', 845);
  await go('analysis/37', 3500); await shot('.rx-pick', 'picker'); await shot('#rx-span', 'span'); await shot('.rx-links', 'links'); await shot('#rx-ind', 'industry', 1000); await shot('#rx-kpi', 'kpi', 1000);
  await go('analysis/37050', 3800); await shot('#rx-dong', 'dong', 1000); await shot('#rx-cmp', 'compare', 1000); await shot('#rx-cx', 'cx', 675);
  await go('analysis/vs-sgg', 3800); await shot('#rx-cmp', 'vs', 1000);
  await go('analysis/5g3t', 3800); await shot('#rx-5g', '5g3t', 1035);
  await go('analysis/smart', 3200); await shot('.wz', 'wizard', 1040);
  // 업종코드표로 여러 업종을 묶은 화면
  const q = 'r:37,37050;k:@;g:C30310,C30320,C30332,C28202,C26121;gn:첨단모빌리티;p:size,trend,lq,ss,prod,kids,dist,trade';
  await go('analysis/smart/' + encodeURIComponent(q), 5000);
  const opened = await p.$('.ct'); if (!opened) { const btn = await p.$('.wz-ctbtn'); if (btn) { await btn.click(); await p.waitForTimeout(1200); } }
  const st2 = (await p.$$('.wz-step'))[1]; await shot(null, 'smart-group', 1100, st2);
  await go('analysis/smart/' + encodeURIComponent('구미 자동차'), 4500); await shot('.ip-top', 'report-bar'); await shot('.ip-doc', 'report', 833);
  await go('analysis/ksic/37', 4000); await shot('#ks-tree', 'ksic', 884); await shot('#ks-table', 'ksic-table', 760);
  console.log('errors', errs);
  await b.close();
})();
