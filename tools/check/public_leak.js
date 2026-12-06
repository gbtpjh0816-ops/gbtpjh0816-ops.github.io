/* 공개 화면에 관리자 자료가 보이는지 점검(로그아웃 상태)
   ① 관리자 금고 파일 요청: data/mv/…(암호문)·관리자 원문 경로(scripts/vault.py PRIVATE 와 같은 목록) 요청이 0건인지
   ② 관리자 표시 요소([data-admin])가 화면에 보이는지
   ③ 시세 낱말(시가총액·등락률·외국인 순매수·공매도·목표가)이 화면 글자에 있는지(공개 화면에서는 0건이어야 함)
   실행: python3 -m http.server 8765 를 띄운 뒤 node tools/check/public_leak.js [주소 목록 파일(줄마다 하나)]
   목록을 주지 않으면 공개 화면 전체(index.html 메뉴 해시 + 지역 분석 전 지역 + land/ place/)를 연다.
   결과: tools/check/sim_out/public_leak.json, 문제가 있으면 종료 코드 1 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', '..');
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const VAULT = fs.readFileSync(path.join(ROOT, 'scripts/vault.py'), 'utf8').match(/PRIVATE = \[([^\]]+)\]/)[1].match(/"([^"]+)"/g).map((x) => x.slice(1, -1));
const PRIV = new RegExp('(?:^|/)data/(?:mv/|market/(?:' + VAULT.map((p) => p.replace(/[.]/g, '\\.') + (p.endsWith('.json') ? '' : '/')).join('|') + '))');
// 종목 시세·매매에만 쓰는 낱말(시장 전체 지수·환율·외국인 순매수·물가 등락률은 한국은행 공개 통계라 제외)
const WORDS = /종목별 시가총액|공매도|목표가|매수 추천|매도 추천|수급 상위|진단서/;
function urls() {
  if (process.argv[2]) return fs.readFileSync(process.argv[2], 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const hs = [...new Set((html.match(/href="#[a-z][^"]*"/g) || []).map((x) => x.slice(6, -1)))];
  const IDX = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/region/index.json'), 'utf8'));
  return ['index.html'].concat(hs.map((h) => 'index.html' + h), IDX.regions.map((r) => 'index.html#analysis/' + r.id), ['land/', 'place/']);
}
(async () => {
  const list = urls(), br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('gbs.siteNotice', '1'); localStorage.removeItem('gb.vk'); sessionStorage.removeItem('gb.vk'); } catch (e) { /* 무시 */ } });
  const pg = await ctx.newPage(), reqs = [], out = [];
  pg.on('request', (q) => { const u = q.url().replace(BASE, ''); if (PRIV.test(u)) reqs.push([pg.url().replace(BASE, ''), u]); });
  let last = '';
  for (const u of list) {
    const doc = u.split('#')[0];
    if (doc !== last) { await pg.goto(BASE + u); last = doc; } else await pg.evaluate((h) => { location.hash = h; }, u.split('#')[1] || '');
    await pg.waitForTimeout(u.indexOf('#analysis/') > 0 ? 1800 : 2500);
    const r = await pg.evaluate((src) => {
      const re = new RegExp(src), vis = (e) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
      const adm = Array.from(document.querySelectorAll('[data-admin]')).filter(vis).map((e) => (e.getAttribute('href') || e.className || e.tagName) + '').slice(0, 5);
      const view = document.querySelector('.view:not([hidden])') || document.body; const t = view.innerText, m = t.match(re);
      return { adm, word: m ? t.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\s+/g, ' ') : null };
    }, WORDS.source);
    if (r.adm.length || r.word) out.push({ url: u, admin: r.adm, word: r.word });
  }
  await br.close();
  const res = { built: new Date().toISOString(), pages: list.length, vaultRequests: reqs, issues: out };
  fs.mkdirSync(path.join(__dirname, 'sim_out'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'sim_out', 'public_leak.json'), JSON.stringify(res, null, 1));
  console.log('공개 화면 점검: 화면 ' + list.length + '개 · 관리자 금고 요청 ' + reqs.length + '건 · 관리자 요소·시세 낱말 보인 화면 ' + out.length + '곳');
  reqs.slice(0, 10).forEach((x) => console.log('  요청', x.join(' → ')));
  out.slice(0, 20).forEach((x) => console.log('  화면', x.url, x.admin.join(','), x.word || ''));
  process.exit(reqs.length || out.length ? 1 : 0);
})();
