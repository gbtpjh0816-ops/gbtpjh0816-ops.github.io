// 매뉴얼 HTML → PDF. 문단 마지막 줄에 한두 글자만 남으면 자간을 조금 줄여 윗줄로 올린다
const { chromium } = require('playwright');
const D = __dirname + '/';
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.emulateMedia({ media: 'print' });
  await p.goto('file://' + D + 'manual.html'); await p.waitForTimeout(3500);
  await p.evaluate(() => document.fonts.ready);
  const fixed = await p.evaluate(() => {
    // 인쇄 폭(A4 − 좌우 여백 38mm)으로 줄바꿈을 재현해 측정
    document.body.style.width = '172mm';
    const lines = el => { const r = document.createRange(); r.selectNodeContents(el); const tops = {}; [...r.getClientRects()].forEach(q => { if (q.width > 0.5) { const t = Math.round(q.top); tops[t] = (tops[t] || 0) + q.width; } }); const ks = Object.keys(tops).map(Number).sort((a, b) => a - b); return { n: ks.length, last: ks.length ? tops[ks[ks.length - 1]] : 0 }; };
    const out = [];
    document.querySelectorAll('p, li, dd, .tip, td').forEach(el => {
      const fs = parseFloat(getComputedStyle(el).fontSize), L = lines(el);
      if (L.n < 2 || L.last > fs * 2.6) return;
      for (let ls = -0.005; ls >= -0.05; ls -= 0.005) {
        el.style.letterSpacing = ls.toFixed(3) + 'em';
        if (lines(el).n < L.n) { out.push([el.tagName, ls.toFixed(3), el.textContent.slice(0, 24)]); return; }
      }
      el.style.letterSpacing = '';
      out.push([el.tagName, 'FAIL', el.textContent.slice(0, 40)]);
    });
    document.body.style.width = '';
    return out;
  });
  console.log('자간 조정', fixed.length, JSON.stringify(fixed.filter(x => x[1] === 'FAIL')));
  await p.pdf({ path: D + 'pdf/manual.pdf', preferCSSPageSize: true, printBackground: true });
  await b.close();
})();
