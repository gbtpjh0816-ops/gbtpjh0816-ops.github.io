// 지도 화면 확인용 화면 찍기: 경로 × 너비 × 밝은·어두운 화면, 지도 카드만 잘라 저장
// 실행: OUT=폴더 node tools/check/mapshots.js
const { chromium } = require('playwright'); const fs = require('fs');
const OUT = process.env.OUT || '/tmp/mapshots'; fs.mkdirSync(OUT, { recursive: true });
const ROUTES = (process.env.ROUTES || 'analysis/00|analysis/37|analysis/37050|analysis/pop|analysis/pop/37570|analysis/theme/gex|analysis/theme/jr65/37|indicators/lq').split('|');
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number);
const SCHEMES = (process.env.SCHEMES || 'light,dark').split(',');
(async () => {
  const b = await chromium.launch();
  for (const cs of SCHEMES) for (const w of WIDTHS) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 600 ? 820 : 900 }, colorScheme: cs, deviceScaleFactor: 1 });
    for (const r of ROUTES) {
      const p = await ctx.newPage();
      await p.goto('http://localhost:8765/?m=' + Date.now() + '#' + r); await p.waitForTimeout(3800);
      const cards = await p.$$('.chart-card:has(svg path), .map-box, .chart-card:has(.map-box)');
      let k = 0;
      for (const c of cards) {
        if (k >= 3) break;
        const n = await c.evaluate(e => e.querySelectorAll('path').length);
        if (n < 15) continue;
        await c.scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
        const f = `${OUT}/${cs}_${w}_${r.replace(/\//g, '-')}_${k}.jpg`;
        await c.screenshot({ path: f, type: 'jpeg', quality: 80 }); k++;
      }
      console.log(cs, w, r, 'maps', k);
      await p.close();
    }
    await ctx.close();
  }
  await b.close();
})();
