// 매뉴얼 제5판: 찾기(통합 검색) · 지역 경로 줄 · 숫자 칸 설명 · 부동산 지도 주제 지도
// 실행: 저장소 맨 위에서 python3 -m http.server 8765 를 띄운 뒤 node tools/manual/shots4.js
// 부동산 지도는 카카오 지도 열쇠가 실제 주소에만 허용되어 실제 사이트(gbstatistics.kr)에서 찍는다.
const { chromium } = require('playwright');
const OUT = process.env.OUT || __dirname + '/shots/'; require('fs').mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE || 'http://localhost:8765/', LIVE = 'https://gbstatistics.kr/';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1.5, colorScheme: 'light' });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const go = async (hash, w) => { await p.goto(BASE + '?m=' + Date.now() + '#' + hash, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {}); await p.waitForTimeout(w || 4500);
    await p.addStyleTag({ content: '.site-head, .rx-pick { position: static !important; } .tip { display: none !important; } .tabbar{display:none!important} .a2hs,#a2hs{display:none!important}' }); await p.waitForTimeout(300); };
  const clip = async (sel, name, maxH, pad) => {
    const e = await p.$(sel); if (!e) { console.log('missing', sel); return; }
    const r = await e.evaluate(el => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
    pad = pad || 0; const h = Math.min(r.h + pad * 2, maxH || 2000);
    await p.screenshot({ path: OUT + name + '.png', clip: { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.w + pad * 2, height: h } });
    console.log('ok', name, Math.round(r.w) + 'x' + Math.round(h));
  };
  // 1) 지역 경로 줄(경상북도)
  await go('analysis/37');
  await p.evaluate(() => { const g = document.querySelector('#analysis .gpath'); scrollTo(0, g.getBoundingClientRect().top + scrollY - 140); }); await p.waitForTimeout(600);
  await clip('#analysis .gpath', 'path', 500, 6);
  // 2) 숫자 칸 설명(경상북도 종사자수)
  await p.evaluate(() => { const t = document.querySelector('#analysis .rx-stats .stat[data-ni="1"]'); scrollTo(0, t.getBoundingClientRect().top + scrollY - 160); t.click(); }); await p.waitForTimeout(900);
  await clip('.ni:not([hidden])', 'numinfo', 1100, 0);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // 3) 찾기: '경주 자동차'
  await p.evaluate(() => { scrollTo(0, 0); const b = document.querySelector('.find-btn'); if (b) b.click(); }); await p.waitForTimeout(1500);
  await p.keyboard.type('경주 자동차', { delay: 40 }); await p.waitForTimeout(1500);
  await clip('.fd:not([hidden])', 'finder', 900, 0);
  await p.keyboard.press('Escape');
  // 4) 부동산 지도 주제 지도: 구미시, 동네의 체력 → 지방소멸위험지수
  if (!process.env.NO_LAND) {
    const q = await b.newPage({ viewport: { width: 1200, height: 860 }, deviceScaleFactor: 1.5, colorScheme: 'light' });
    await q.goto(LIVE + 'land/#apt/47190/L=sm', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {}); await q.waitForTimeout(9000);
    await q.evaluate(() => { const n = document.querySelector('#mapnote:not([hidden]) .btn.primary'); if (n) n.click(); }); await q.waitForTimeout(1500);
    // 시군구 꼬리표가 여럿 보이게 두 단계 줄인 뒤(지도 확대 7~11단계), 위치 찾기가 끝날 때까지 기다린다
    await q.mouse.move(1150, 380); for (let i = 0; i < 2; i++) { await q.mouse.wheel(0, 240); await q.waitForTimeout(1800); }
    for (let i = 0; i < 30 && await q.evaluate(() => /찾는 중|불러오는 중/.test(document.body.innerText)); i++) await q.waitForTimeout(1000);
    await q.waitForTimeout(1500);
    const pills = await q.evaluate(() => document.querySelectorAll('#map .thp').length); console.log('pills', pills);
    await q.screenshot({ path: OUT + 'land-theme.png' }); console.log('ok land-theme');
    await q.close();
  }
  console.log('errors', errs); await b.close();
})();
