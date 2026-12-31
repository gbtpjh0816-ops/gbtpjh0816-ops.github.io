// 지역 분석 화면에 실제로 그려진 숫자(맨 위 요약 수치, 분석지표 표)를 모아 sim_out/screen.json에 적는다 → screen_check.py가 원자료로 대조
const { chromium } = require('playwright'); const fs = require('fs');
const D = __dirname + '/sim_out/';
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/#analysis/00'); await p.waitForTimeout(3000);
  const ids = await p.evaluate(async () => { const r = await fetch('data/region/index.json').then(x => x.json()); return r.regions.filter(x => x.level <= 1 || x.parent === '37' || ['11010', '21010', '31010', '38110', '22520', '29', '23010', '26010', '32010', '35010', '36010', '39010', '33010', '34010', '25010', '24010'].indexOf(x.id) >= 0).map(x => x.id); });
  const out = [];
  for (const id of ids) {
    await p.goto('http://localhost:8765/?t=' + Date.now() + '#analysis/' + id); await p.waitForTimeout(2600);
    const d = await p.evaluate(() => {
      const st = [...document.querySelectorAll('.rx-stats .stat')].map(s => [s.querySelector('.l') && s.querySelector('.l').innerText, s.querySelector('.v') && s.querySelector('.v').innerText.replace(/\s+/g, ''), s.querySelector('.d') && s.querySelector('.d').innerText]);
      const k = document.querySelector('#rx-kpi'); let tb = null, sub = null;
      if (k) { sub = (k.querySelector('.sub') || {}).innerText || null; const t = k.querySelector('table'); if (t) tb = [...t.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.innerText.trim())); }
      return { st, sub, tb };
    });
    d.id = id; out.push(d);
  }
  fs.writeFileSync(D + 'screen.json', JSON.stringify(out));
  console.log('regions', out.length, 'errors', errs.length, errs.slice(0, 3));
  await b.close();
})();
