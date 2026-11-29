// 보안 정책(Content-Security-Policy) 점검: 모든 화면을 열고 저장 단추를 눌러 막힌 것이 없는지,
// 정책이 실제로 켜져 있는지(끼워 넣은 스크립트가 막히는지) 확인한다.
// 사용: 저장소 맨 위에서 python3 -m http.server 8765 를 띄운 뒤 node tools/check/csp.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/';
const G = encodeURIComponent('r:37,37050;k:@;g:C30310,C30320,C30332,C28202,C26121;gn:첨단모빌리티;p:size,trend,lq,ss,prod,kids,dist,trade');
const ROUTES = ['home', 'greeting', 'about', 'books', 'guide', 'sources', 'manual', 'app', 'privacy', 'indicators', 'indicators/lq', 'indicators/diff',
  'analysis/00', 'analysis/37', 'analysis/37050', 'analysis/5g3t', 'analysis/daegyeong', 'analysis/vs-sido', 'analysis/ksic/37', 'analysis/cx/0', 'analysis/theme',
  'analysis/smart', 'analysis/smart/' + G];

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => {
    window.__V = [];
    document.addEventListener('securitypolicyviolation', e => window.__V.push(e.violatedDirective + ' ← ' + (e.blockedURI || 'inline') + (e.sourceFile ? ' @' + e.sourceFile + ':' + e.lineNumber : '')));
  });
  const p = await ctx.newPage();
  const errs = [], bad = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  let probing = false;
  p.on('console', m => { if (m.type() === 'error' && !probing && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
  p.on('response', r => { if (r.status() >= 400 && !probing && !/-x\.json$/.test(r.url())) bad.push(r.status() + ': ' + r.url().slice(0, 140)); });
  p.on('requestfailed', r => { const u = r.url(); if (!probing && !/fonts\.g/.test(u)) bad.push('요청 실패: ' + u.slice(0, 120) + ' ' + (r.failure() || {}).errorText); });
  const dl = [];
  async function save(sel, label, ms) {
    const btn = p.locator(sel).first();
    if (!(await btn.count())) { errs.push('단추 없음: ' + label); return; }
    await btn.scrollIntoViewIfNeeded();
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: ms || 60000 }), btn.click()]);
    const path = await d.path(); const size = require('fs').statSync(path).size;
    dl.push(label + ': ' + d.suggestedFilename() + ' (' + size.toLocaleString() + ' 바이트)');
    if (size < 100) errs.push('빈 파일: ' + label);
  }
  const viol = {};
  for (const r of ROUTES) {
    if (r === 'privacy') await p.goto(BASE + 'privacy/');
    else await p.goto(BASE + '?a=' + Date.now() + '#' + r);
    await p.waitForTimeout(r.indexOf('smart/') >= 0 ? 6000 : 3000);
    try {
      if (r === 'analysis/37050') {
        await save('.png-btn', '그림 저장(PNG)');
        await save('button.csv', 'CSV 내려받기');
        await save('.rx-rep', '화면 보고서(한글)', 120000);
      }
      if (r.indexOf('analysis/smart/') === 0) {
        await save('button:has-text("한글 파일로 저장")', '스마트 분석 보고서(한글)', 120000);
        await save('button:has-text("엑셀로 저장")', '스마트 분석 보고서(엑셀)', 120000);
      }
      if (r === 'sources') {
        await save('.raw-dl', '원자료 CSV 1개');
        await save('#raw-all', '원자료 전체 묶음(zip)', 180000);
      }
    } catch (e) { errs.push(r + ' 저장 실패: ' + e.message.split('\n')[0]); }
    const v = await p.evaluate(() => window.__V.splice(0));
    if (v.length) viol[r] = v;
  }
  // 정책이 실제로 걸려 있는지: 바깥 스크립트·글 속 스크립트를 끼워 넣으면 막혀야 한다
  await p.goto(BASE + '?a=' + Date.now() + '#home'); await p.waitForTimeout(1500); probing = true;
  const probe = await p.evaluate(() => new Promise(res => {
    window.__ran = false;
    const s = document.createElement('script'); s.textContent = 'window.__ran = true'; document.head.appendChild(s);
    const x = document.createElement('script'); x.src = 'https://example.com/evil.js'; document.head.appendChild(x);
    const i = document.createElement('img'); i.src = 'https://example.com/pixel.gif'; document.body.appendChild(i);
    setTimeout(() => res({ inlineRan: window.__ran, blocked: window.__V.splice(0) }), 800);
  }));
  console.log('저장 시험:'); dl.forEach(x => console.log('  ' + x));
  console.log('막힌 것(정상 화면):', Object.keys(viol).length ? JSON.stringify(viol, null, 1) : '없음');
  console.log('오류:', errs.length ? errs.join('\n  ') : '없음');
  console.log('요청 실패:', bad.length ? bad.join('\n  ') : '없음');
  console.log('끼워 넣기 시험 — 글 속 스크립트 실행됨:', probe.inlineRan, '/ 막힘', probe.blocked.length + '건');
  probe.blocked.forEach(x => console.log('  ' + x));
  await b.close();
  process.exit(Object.keys(viol).length || errs.length || bad.length || probe.inlineRan || probe.blocked.length < 3 ? 1 : 0);
})();
