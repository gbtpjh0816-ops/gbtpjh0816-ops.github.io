// 겹친 곳을 확대해 찍는다: node zoom.js width route y x name
const { chromium } = require('playwright');
(async () => {
  const [w, r, y, x, name] = process.argv.slice(2); const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +w, height: 900 }, deviceScaleFactor: 2 });
  await p.goto('http://localhost:8765/?z=' + Date.now() + '#' + r); await p.waitForTimeout(r.indexOf('smart/') >= 0 ? 6000 : 3500);
  await p.evaluate(async () => { for (let yy = 0; yy < document.body.scrollHeight; yy += 700) { scrollTo(0, yy); await new Promise(f => setTimeout(f, 60)); } scrollTo(0, 0); });
  await p.addStyleTag({ content: '.site-head,.rx-pick,.tabbar{position:static!important}' }); await p.waitForTimeout(600);
  const cx = Math.max(0, +x - 180), cy = Math.max(0, +y - 120);
  await p.screenshot({ path: __dirname + '/' + name + '.png', fullPage: true, clip: { x: cx, y: cy, width: Math.min(420, +w - cx), height: 260 } });
  await b.close();
})();
