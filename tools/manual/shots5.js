// 매뉴얼 제5판(최종): 메뉴 · 조회 막대(조건만 바꾼 상태) · 자료 출처 카드(설명·정리된 엑셀) · 증시·환율·금리
// 실행: 저장소 맨 위에서 python3 -m http.server 8766 을 띄운 뒤 BASE=http://127.0.0.1:8766/ node tools/manual/shots5.js
const { chromium } = require('playwright');
const OUT = process.env.OUT || __dirname + '/shots/'; require('fs').mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE || 'http://127.0.0.1:8766/';
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1.5, colorScheme: 'light', serviceWorkers: 'block' });
  await c.route(/goatcounter|gc\.zgo\.at/, r => r.abort());
  const p = await c.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const go = async (hash, w) => { await p.goto(BASE + '?m=' + Date.now() + '#' + hash, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {}); await p.waitForTimeout(w || 4500);
    await p.addStyleTag({ content: '.site-head, .rx-pick { position: static !important; } .tip { display: none !important; } .tabbar{display:none!important} .a2hs,#a2hs{display:none!important}' }); await p.waitForTimeout(300); };
  const box = async (sel) => p.evaluate(s => { const e = typeof s === 'string' ? document.querySelector(s) : s; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel);
  const shot = async (r, name, pad) => { pad = pad || 0; await p.screenshot({ path: OUT + name + '.png', clip: { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.w + pad * 2, height: r.h + pad * 2 } }); console.log('ok', name, Math.round(r.w) + 'x' + Math.round(r.h)); };
  // 1) PC 위쪽 메뉴(두 줄)
  await p.setViewportSize({ width: 1440, height: 900 }); await go('home');
  const hd = await box('.site-head'); await shot({ x: 0, y: 0, w: 1440, h: hd.h }, 'menu');
  await p.setViewportSize({ width: 1200, height: 900 });
  // 2) 조회 막대: 기간 단추만 누르고 아직 조회하지 않은 상태(단추 강조 + 안내)
  await go('rmarket/price', 6000);
  const rowSel = '.view:not([hidden]) .q-row';
  await p.evaluate(s => { const r = [...document.querySelectorAll(s)].find(x => x.offsetParent && !x.closest('.qc')); if (r) scrollTo(0, r.getBoundingClientRect().top + scrollY - 150); }, rowSel); await p.waitForTimeout(500);
  await p.evaluate(s => { const r = [...document.querySelectorAll(s)].find(x => x.offsetParent && !x.closest('.qc')); const ch = [...r.closest('section, .q-bar, .wrap').querySelectorAll('.qp-chip')].filter(x => x.offsetParent && x.getAttribute('aria-pressed') !== 'true'); const t = ch.find(x => /5년/.test(x.textContent)) || ch[0]; t.click(); }, rowSel);
  await p.waitForTimeout(1200);
  const qr = await p.evaluate(s => { const r = [...document.querySelectorAll(s)].find(x => x.offsetParent && !x.closest('.qc')); let c = r.parentElement; while (c && c.getBoundingClientRect().height < 60) c = c.parentElement;
    const st = [...document.querySelectorAll('.view:not([hidden]) .q-st')].find(x => x.offsetParent); const a = c.getBoundingClientRect(), z = st ? st.getBoundingClientRect() : a;
    return { x: a.left, y: a.top, w: a.width, h: Math.max(a.bottom, z.bottom) - a.top, dirty: !!document.querySelector('.view:not([hidden]) .q-go.q-dirty'), msg: st ? st.textContent.trim() : '' }; }, rowSel);
  console.log('query state', qr.dirty, qr.msg); await shot(qr, 'query', 6);
  // 3) 자료 출처 카드: 설명란(알아둘 점 펼침)과 정리된 엑셀·CSV 원본 단추
  await go('sources', 5000);
  await p.fill('#sf-q', '미분양'); await p.waitForTimeout(700);
  await p.evaluate(() => { const c = document.querySelector('#sf-list .sf-card'); const d = c.querySelector('.sf-note'); if (d) d.open = true; scrollTo(0, c.getBoundingClientRect().top + scrollY - 120); }); await p.waitForTimeout(500);
  await shot(await box('#sf-list .sf-card'), 'sources-card', 4);
  // 4) 증시·환율·금리(매일): 맨 위 오늘의 시장 칸
  await go('econ/market', 7000);
  const mb = await p.evaluate(() => { const v = document.querySelector('.view:not([hidden])'); const t = [...v.querySelectorAll('h2, h3')].find(x => /날마다/.test(x.textContent) && x.offsetParent);
    let c = t; while (c && c.parentElement && c.getBoundingClientRect().width < 900) c = c.parentElement; scrollTo(0, c.getBoundingClientRect().top + scrollY - 20); return c.className; });
  await p.waitForTimeout(800);
  const mr = await p.evaluate(() => { const v = document.querySelector('.view:not([hidden])'); const t = [...v.querySelectorAll('h2, h3')].find(x => /날마다/.test(x.textContent) && x.offsetParent);
    let c = t; while (c && c.parentElement && c.getBoundingClientRect().width < 900) c = c.parentElement; const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: Math.min(r.height, 700) }; });
  console.log('market box', mb); await shot(mr, 'market', 4);
  console.log('errors', errs); await b.close();
})();
