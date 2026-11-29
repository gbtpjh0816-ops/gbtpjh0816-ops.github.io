// 시인성 자동 점검: 글자와 바로 뒤 바탕의 명암 대비(WCAG), 화면 밖·상자 밖으로 튀어나온 글자, 가로 넘침
// 바탕은 글자 한가운데 점 아래로 겹친 요소들(HTML 배경색·그러데이션 평균, SVG 칠)을 아래부터 합성해 구한다.
// 실행: [ROUTES=a|b] [WIDTHS=390,1280] [SCHEMES=light,dark] OUT=vis.json node tools/check/vis.js
const { chromium } = require('playwright'); const fs = require('fs');
const ROUTES = (process.env.ROUTES || ['home', 'greeting', 'about', 'books', 'guide', 'sources', 'manual', 'app', 'indicators', 'indicators/lq', 'indicators/diff',
  'analysis/00', 'analysis/37', 'analysis/37050', 'analysis/11110', 'analysis/5g3t', 'analysis/daegyeong', 'analysis/vs-sido', 'analysis/vs-sgg',
  'analysis/theme', 'analysis/theme/jr65/37', 'analysis/theme/gex', 'analysis/theme/pcmp', 'analysis/theme/food/food-gb/37', 'analysis/theme/fchain/37/meat',
  'analysis/pop', 'analysis/pop/37570', 'analysis/ksic/37', 'analysis/cx/0', 'analysis/smart', 'analysis/smart/' + encodeURIComponent('구미 자동차')].join('|')).split('|');
const WIDTHS = (process.env.WIDTHS || '390,820,1280').split(',').map(Number);
const SCHEMES = (process.env.SCHEMES || 'light,dark').split(',');

function audit() {
  const out = { low: [], poke: [], hs: document.documentElement.scrollWidth > innerWidth + 1 ? document.documentElement.scrollWidth : 0 };
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = s => { // 모든 CSS 색 → [r,g,b,a] (0~255, a 0~1)
    s = String(s || '').trim(); if (!s || s === 'none' || s === 'transparent') return [0, 0, 0, 0];
    let m = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?/);
    if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]];
    m = s.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?/);
    if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]];
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (top, bot) => { const a = top[3]; return [top[0] * a + bot[0] * (1 - a), top[1] * a + bot[1] * (1 - a), top[2] * a + bot[2] * (1 - a), 1]; };
  const L = c => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const CR = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const gradAvg = img => { const cs = [...img.matchAll(/(rgba?\([^)]*\)|color\(srgb[^)]*\)|#[0-9a-fA-F]{3,8})/g)].map(m => rgba(m[1])); if (!cs.length) return null; const n = cs.length; return cs.reduce((s, c) => [s[0] + c[0] / n, s[1] + c[1] / n, s[2] + c[2] / n, s[3] + c[3] / n], [0, 0, 0, 0]); };
  const opac = el => { let o = 1; for (let x = el; x && x.nodeType === 1; x = x.parentElement) o *= +getComputedStyle(x).opacity; return o; };
  const desc = el => { const a = []; for (let x = el; x && x !== document.body && a.length < 4; x = x.parentElement) a.push(x.tagName.toLowerCase() + (x.id ? '#' + x.id : '') + (x.classList && x.classList.length ? '.' + [...x.classList].slice(0, 2).join('.') : '')); return a.join('<'); };
  const page = (() => { const b = rgba(getComputedStyle(document.body).backgroundColor); return b[3] ? b : [255, 255, 255, 1]; })();
  const seen = new Set();
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.trim() ? 1 : 2 }); let n;
  while ((n = tw.nextNode())) {
    const el0 = n.parentElement; if (!el0 || el0.closest('script,style,noscript,title,desc,option')) continue;
    const el = el0 instanceof SVGElement ? (el0.closest('text') || el0) : el0;
    if (seen.has(el)) continue; seen.add(el);
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = document.createRange(); r.selectNodeContents(n); const q = [...r.getClientRects()].find(z => z.width > 2 && z.height > 4); if (!q) continue;
    const x = q.left + q.width / 2, y = q.top + q.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue; // 화면 안에 있는 것만(위에서 스크롤하며 여러 번 잰다)
    const cs = getComputedStyle(el), isSvg = el instanceof SVGElement;
    let fg = rgba(isSvg ? cs.fill : cs.color); if (!fg[3]) continue;
    const op = opac(el); fg = [fg[0], fg[1], fg[2], fg[3] * op];
    // 글자 아래 겹친 요소들을 아래부터 합성
    const stack = document.elementsFromPoint(x, y); const i0 = stack.indexOf(el);
    if (i0 < 0) continue; // 다른 요소(떠 있는 아래 메뉴·고정 머리 등)에 가려진 글자는 이 자리에서 재지 않는다
    const below = stack.slice(i0);
    let bg = page.slice(), unknown = false;
    for (let k = below.length - 1; k >= 0; k--) {
      const e = below[k]; if (e === document.documentElement || e === document.body) continue;
      const c2 = getComputedStyle(e); const o2 = opac(e);
      if (e instanceof SVGElement) {
        if (e.tagName === 'text' || e.tagName === 'svg' || e.tagName === 'g' || e === el) continue;
        if (/url\(/.test(c2.fill)) { unknown = true; continue; }
        const f = rgba(c2.fill); if (f[3]) bg = over([f[0], f[1], f[2], f[3] * (+c2.fillOpacity) * o2], bg);
      } else {
        if (/^(IMG|CANVAS|VIDEO|IFRAME)$/.test(e.tagName)) { unknown = true; continue; }
        if (c2.backgroundImage && c2.backgroundImage !== 'none') { if (/url\(/.test(c2.backgroundImage)) unknown = true; const g = gradAvg(c2.backgroundImage); if (g) bg = over([g[0], g[1], g[2], g[3] * o2], bg); }
        const b = rgba(c2.backgroundColor); if (b[3]) bg = over([b[0], b[1], b[2], b[3] * o2], bg);
      }
    }
    if (unknown) continue;
    const fgc = over(fg, bg);
    let ratio = CR(fgc, bg);
    // 글자 테두리(SVG stroke·text-shadow)가 있으면 테두리와의 대비도 본다
    if (isSvg && cs.stroke && cs.stroke !== 'none' && parseFloat(cs.strokeWidth) >= 1.5 && cs.paintOrder.startsWith('stroke')) { const s = rgba(cs.stroke); if (s[3] >= 0.6) ratio = Math.max(ratio, CR(fgc, over(s, bg))); }
    if (!isSvg && cs.textShadow && cs.textShadow !== 'none') { const s = rgba((cs.textShadow.match(/(rgba?\([^)]*\)|color\([^)]*\))/) || [])[1]); if (s[3] >= 0.6) ratio = Math.max(ratio, CR(fgc, over(s, bg))); }
    const px = parseFloat(cs.fontSize), w = +cs.fontWeight || 400, large = px >= 24 || (px >= 18.6 && w >= 700);
    const sym = /^[■□▲△▼▽●○◆◇★☆※·•\-–—|/]+$/.test(n.nodeValue.trim()); // 색 표식(도형)은 그래픽 기준 3:1
    const need = large || sym ? 3 : 4.5;
    const disabled = el.closest('[disabled],[aria-disabled="true"]');
    if (ratio < need && !disabled) out.low.push({ t: n.nodeValue.trim().slice(0, 26), r: +ratio.toFixed(2), need, px: Math.round(px), fg: fgc.slice(0, 3).map(Math.round).join(','), bg: bg.slice(0, 3).map(Math.round).join(','), el: desc(el) });
    // 튀어나온 글자: 화면 오른쪽 밖, 또는 테두리·배경이 있는 가장 가까운 상자 밖(가로 스크롤 상자 안은 제외)
    if (!isSvg) {
      const rr = [...r.getClientRects()];
      let box = null, scroller = false;
      for (let a = el; a && a !== document.body; a = a.parentElement) { // 가로로 밀리는 상자 안이면 넘쳐도 정상
        const ca = getComputedStyle(a);
        if (/auto|scroll/.test(ca.overflowX) || ca.display === 'contents' && a.closest('.nav-row')) { scroller = true; break; }
        if (!box && a !== el && (parseFloat(ca.borderLeftWidth) > 0 || rgba(ca.backgroundColor)[3] > 0.5) && ca.display !== 'inline') box = a;
      }
      if (!scroller) {
        const maxR = Math.max(...rr.map(z => z.right)), minL = Math.min(...rr.map(z => z.left));
        if (maxR > innerWidth + 1 || minL < -1) out.poke.push({ t: n.nodeValue.trim().slice(0, 26), why: '화면 밖', x0: Math.round(minL), x1: Math.round(maxR), el: desc(el) });
        else if (box) { const b = box.getBoundingClientRect(); if (b.width > 4 && b.height > 4) if (maxR > b.right + 2 || minL < b.left - 2) out.poke.push({ t: n.nodeValue.trim().slice(0, 26), why: '상자 밖', x0: Math.round(minL), x1: Math.round(maxR), box: Math.round(b.left) + '~' + Math.round(b.right), el: desc(el) }); }
      }
    }
  }
  return out;
}
(async () => {
  const b = await chromium.launch(); const res = []; const jobs = [];
  for (const sc of SCHEMES) for (const w of WIDTHS) for (const r of ROUTES) jobs.push([sc, w, r]);
  let k = 0;
  async function worker() {
    while (k < jobs.length) { const [sc, w, r] = jobs[k++];
      const ctx = await b.newContext({ viewport: { width: w, height: w < 600 ? 820 : 900 }, colorScheme: sc });
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
      try {
        await p.goto('http://localhost:8765/?v=' + Date.now() + '#' + r); await p.waitForTimeout(r.indexOf('smart/') >= 0 ? 6500 : 3800);
        await p.addStyleTag({ content: '*{pointer-events:auto!important;transition:none!important;animation:none!important}' });
        const H = await p.evaluate(() => document.body.scrollHeight); const agg = { low: [], poke: [], hs: 0 };
        for (let y = 0; y < H; y += (w < 600 ? 700 : 800)) {
          await p.evaluate(yy => scrollTo(0, yy), y); await p.waitForTimeout(220);
          const o = await p.evaluate(audit); agg.low.push(...o.low); agg.poke.push(...o.poke); agg.hs = Math.max(agg.hs, o.hs);
        }
        const uniq = (a, f) => { const m = new Map(); a.forEach(x => { const kk = f(x); if (!m.has(kk)) m.set(kk, x); }); return [...m.values()]; };
        agg.low = uniq(agg.low, x => x.el + '|' + x.t + '|' + x.bg); agg.poke = uniq(agg.poke, x => x.el + '|' + x.t);
        res.push({ sc, w, r, low: agg.low, poke: agg.poke, hs: agg.hs, errs });
        console.log(sc, w, r.slice(0, 36), 'low', agg.low.length, 'poke', agg.poke.length, agg.hs ? 'HSCROLL ' + agg.hs : '', errs.length ? 'ERR ' + errs[0].slice(0, 60) : '');
      } catch (e) { res.push({ sc, w, r, fail: e.message }); console.log('fail', sc, w, r, e.message.slice(0, 80)); }
      await ctx.close();
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  fs.writeFileSync(process.env.OUT || __dirname + '/sim_out/vis.json', JSON.stringify(res));
  await b.close();
})();
