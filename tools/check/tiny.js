// 그림(SVG) 글자가 화면에서 몇 px로 보이는지: 너무 작은 글자(10px 미만) 찾기
const { chromium } = require('playwright'); const fs = require('fs');
const ROUTES = (process.env.ROUTES || 'home|indicators/lq|analysis/00|analysis/37|analysis/37050|analysis/vs-sido|analysis/theme/jr65/37|analysis/theme/gex|analysis/theme/pcmp|analysis/theme/food/food-gb/37|analysis/theme/fchain/37/meat|analysis/pop|analysis/pop/37570|analysis/ksic/37|analysis/smart/' + encodeURIComponent('구미 자동차')).split('|');
const W = +(process.env.W || 390);
(async () => {
  const b = await chromium.launch(); const out = [];
  for (const r of ROUTES) {
    const p = await b.newPage({ viewport: { width: W, height: 820 } });
    await p.goto('http://localhost:8765/?t=' + Date.now() + '#' + r); await p.waitForTimeout(r.indexOf('smart/') >= 0 ? 6500 : 4000);
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(f => setTimeout(f, 60)); } });
    const res = await p.evaluate(() => {
      const a = []; document.querySelectorAll('svg text').forEach(t => {
        if (!t.textContent.trim() || !t.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
        const svg = t.ownerSVGElement; if (!svg || !svg.viewBox || !svg.viewBox.baseVal || !svg.viewBox.baseVal.width) return;
        const k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width; const fs = parseFloat(getComputedStyle(t).fontSize) * k;
        const cls = (svg.getAttribute('class') || '') + ' ' + (t.getAttribute('class') || ''); a.push([Math.round(fs * 10) / 10, cls.trim().slice(0, 40), t.textContent.trim().slice(0, 16)]);
      }); return a; });
    const tiny = res.filter(x => x[0] < 10.5); const min = res.length ? Math.min(...res.map(x => x[0])) : null;
    const byCls = {}; tiny.forEach(x => { byCls[x[1]] = (byCls[x[1]] || 0) + 1; });
    out.push({ r, n: res.length, tiny: tiny.length, min, byCls, ex: tiny.slice(0, 4) });
    console.log(r.slice(0, 34).padEnd(35), 'texts', res.length, 'tiny<10.5px', tiny.length, 'min', min, JSON.stringify(byCls).slice(0, 160));
    await p.close();
  }
  fs.writeFileSync(__dirname + '/sim_out/tiny_' + W + '.json', JSON.stringify(out));
  await b.close();
})();
