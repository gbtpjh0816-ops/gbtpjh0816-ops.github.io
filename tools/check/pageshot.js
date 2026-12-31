// 한 화면 전체를 찍어 세로로 잘라 저장(점검용). 실행: node tools/check/pageshot.js <경로> <너비> <light|dark> <출력접두어>
const { chromium } = require('playwright');
(async () => {
  const [r, w, cs, out] = process.argv.slice(2);
  const b = await chromium.launch(); const W = +w;
  const ctx = await b.newContext({ viewport: { width: W, height: W < 600 ? 820 : 900 }, colorScheme: cs, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/?s=' + Date.now() + '#' + r); await p.waitForTimeout(4000);
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(f => setTimeout(f, 80)); } scrollTo(0, 0); });
  await p.waitForTimeout(800);
  const H = await p.evaluate(() => document.body.scrollHeight);
  const step = W < 600 ? 1400 : 1100; let k = 0;
  for (let y = 0; y < H && k < 14; y += step, k++) await p.screenshot({ path: `${out}_${String(k).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 70, fullPage: true, clip: { x: 0, y, width: W, height: Math.min(step, H - y) } });
  console.log(r, w, cs, 'height', H, 'shots', k, errs.length ? 'ERR ' + errs[0] : '');
  await b.close();
})();
