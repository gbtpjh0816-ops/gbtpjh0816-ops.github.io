// 메뉴 점검 화면: PC 머리(펼친 하위 메뉴 포함), 휴대폰 머리·전체 메뉴 판·아래 탭
const { chromium } = require('playwright');
(async () => {
  const [w, cs, out] = process.argv.slice(2); const W = +w;
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: W, height: W < 600 ? 820 : 900 }, colorScheme: cs });
  await p.goto('http://localhost:8765/?q=' + Date.now() + '#analysis/37'); await p.waitForTimeout(3500);
  await p.screenshot({ path: out + '_a.jpg', type: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: W, height: W < 600 ? 820 : 260 } });
  if (W >= 600) {
    const t = await p.$('.nav-grp-btn'); if (t) { await t.click().catch(() => {}); await p.waitForTimeout(500); }
    await p.screenshot({ path: out + '_b.jpg', type: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: W, height: 520 } });
  } else {
    const t = await p.$('.m-menu-btn'); if (t) { await t.click(); await p.waitForTimeout(700); }
    await p.screenshot({ path: out + '_b.jpg', type: 'jpeg', quality: 82 });
  }
  console.log('ok', w, cs);
  await b.close();
})();
