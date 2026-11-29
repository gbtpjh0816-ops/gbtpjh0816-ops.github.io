// 지도 카드만 찍기: node tools/check/mapcard.js <경로> <너비> <light|dark> <출력.jpg> [순번]
const { chromium } = require('playwright');
(async () => {
  const [r, w, cs, out, idx] = process.argv.slice(2);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: +w, height: +w < 600 ? 820 : 900 }, colorScheme: cs });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/?z=' + Date.now() + '#' + r); await p.waitForTimeout(4200);
  const maps = await p.$$('svg.map3d'); const m = maps[+(idx || 0)];
  if (!m) { console.log('no map', r, errs[0] || ''); await b.close(); return; }
  const card = await m.evaluateHandle(e => e.closest('.chart-card') || e.parentElement);
  await card.scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
  await card.screenshot({ path: out, type: 'jpeg', quality: 82 });
  console.log('ok', r, w, cs, 'maps', maps.length, errs.length ? 'ERR ' + errs[0] : '');
  await b.close();
})();
