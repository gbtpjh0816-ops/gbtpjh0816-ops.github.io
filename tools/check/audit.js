// 사이트 전 화면 글자 겹침·잘림 자동 측정
const { chromium } = require('playwright'); const fs = require('fs');
const D = __dirname + '/';
const G = encodeURIComponent('r:37,37050;k:@;g:C30310,C30320,C30332,C28202,C26121;gn:첨단모빌리티;p:size,trend,lq,ss,prod,kids,dist,trade');
const ROUTES = (process.env.ROUTES || ['home', 'greeting', 'about', 'books', 'guide', 'sources', 'manual', 'app', 'privacy', 'indicators', 'indicators/lq', 'indicators/diff',
  'analysis/00', 'analysis/37', 'analysis/22', 'analysis/37050', 'analysis/37100', 'analysis/11110', 'analysis/5g3t', 'analysis/daegyeong', 'analysis/vs-sido', 'analysis/vs-sgg', 'analysis/theme', 'analysis/theme/food/food-gb/37', 'analysis/pop', 'analysis/pop/37570', 'analysis/theme/fchain/37/meat', 'analysis/theme/jr65/37',
  'analysis/ksic/37', 'analysis/ksic/00/6/C', 'analysis/ksic/37050/4/C', 'analysis/cx/0', 'analysis/smart', 'analysis/smart/' + encodeURIComponent('구미 자동차'), 'analysis/smart/' + G].join('|')).split('|');
const WIDTHS = (process.env.WIDTHS || '1440,1280,1024,820,390,360').split(',').map(Number);
const DARK = process.env.DARK === '1';
function audit() {
  const sx = scrollX, sy = scrollY, out = { ov: [], clip: [], sw: document.documentElement.scrollWidth, iw: innerWidth };
  const clipCache = new Map();
  function clipOf(el) { // 이 요소를 잘라내는 조상(overflow≠visible)들의 교집합(문서 좌표)
    if (clipCache.has(el)) return clipCache.get(el);
    let c = { x0: -1e9, y0: -1e9, x1: 1e9, y1: 1e9 };
    const p = el.parentElement;
    if (p && p !== document.body) {
      c = Object.assign({}, clipOf(p));
      const cs = getComputedStyle(p);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const r = p.getBoundingClientRect(); if (cs.overflowX !== 'visible') { c.x0 = Math.max(c.x0, r.left + sx); c.x1 = Math.min(c.x1, r.right + sx); } if (cs.overflowY !== 'visible') { c.y0 = Math.max(c.y0, r.top + sy); c.y1 = Math.min(c.y1, r.bottom + sy); } }
    }
    clipCache.set(el, c); return c;
  }
  const desc = el => { const a = []; for (let x = el; x && x !== document.body && a.length < 4; x = x.parentElement) a.push(x.tagName.toLowerCase() + (x.id ? '#' + x.id : '') + (x.classList && x.classList.length ? '.' + [...x.classList].slice(0, 2).join('.') : '')); return a.join('<'); };
  const boxes = []; let id = 0;
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.trim() ? 1 : 2 });
  const seenSvg = new Set(); let n;
  while ((n = tw.nextNode())) {
    const el = n.parentElement; if (!el || el.closest('script,style,noscript,title,desc')) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    let rects;
    if (el instanceof SVGElement) { const t = el.closest('text') || el; if (seenSvg.has(t)) continue; seenSvg.add(t); const op = +getComputedStyle(t).opacity; if (op === 0 || getComputedStyle(t).fill === 'none' && !getComputedStyle(t).stroke) continue; rects = [t.getBoundingClientRect()]; }
    else { const r = document.createRange(); r.selectNodeContents(n); rects = [...r.getClientRects()]; }
    const c = clipOf(el);
    rects.forEach(q => { if (q.width < 1 || q.height < 1) return; const b = { id, el, x0: Math.max(q.left + sx, c.x0), x1: Math.min(q.right + sx, c.x1), y0: Math.max(q.top + sy, c.y0), y1: Math.min(q.bottom + sy, c.y1), t: n.nodeValue.trim().slice(0, 30) }; if (b.x1 - b.x0 > 1 && b.y1 - b.y0 > 1) boxes.push(b); });
    id++;
  }
  boxes.sort((a, b) => a.y0 - b.y0);
  const seen = new Set();
  for (let i = 0; i < boxes.length; i++) { const A = boxes[i];
    for (let j = i + 1; j < boxes.length && boxes[j].y0 < A.y1; j++) { const B = boxes[j]; if (A.id === B.id) continue;
      const w = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), h = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0); if (w <= 2 || h <= 3) continue;
      const sa = (A.x1 - A.x0) * (A.y1 - A.y0), sb = (B.x1 - B.x0) * (B.y1 - B.y0); if (w * h < 0.12 * Math.min(sa, sb)) continue;
      const k = A.id + ':' + B.id; if (seen.has(k)) continue; seen.add(k);
      out.ov.push({ a: A.t, b: B.t, pa: desc(A.el), pb: desc(B.el), y: Math.round(A.y0), x: Math.round(Math.max(A.x0, B.x0)), w: Math.round(w), h: Math.round(h) });
    } }
  // 잘린 글자: overflow hidden/clip 이면서 내용이 넘치고 말줄임표가 아닌 요소
  document.querySelectorAll('body *').forEach(el => {
    if (el instanceof SVGElement || !el.checkVisibility()) return;
    const cs = getComputedStyle(el); const hx = /hidden|clip/.test(cs.overflowX), hy = /hidden|clip/.test(cs.overflowY);
    if (!hx && !hy) return; if (!el.textContent.trim()) return;
    if (cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none') return;
    const ox = hx && el.scrollWidth > el.clientWidth + 2, oy = hy && el.scrollHeight > el.clientHeight + 2;
    if (!ox && !oy) return;
    // 넘친 부분에 실제 글자가 있는지
    const r = el.getBoundingClientRect(); let cut = '';
    const tw2 = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.trim() ? 1 : 2 }); let m;
    while ((m = tw2.nextNode()) && !cut) { if (!m.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; const rg = document.createRange(); rg.selectNodeContents(m); for (const q of rg.getClientRects()) { if (q.width < 1) continue; if ((ox && (q.right > r.right + 1 || q.left < r.left - 1)) || (oy && (q.bottom > r.bottom + 1 || q.top < r.top - 1))) { cut = m.nodeValue.trim().slice(0, 30); break; } } }
    if (cut) out.clip.push({ el: desc(el), cut, sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight });
  });
  return out;
}
(async () => {
  const b = await chromium.launch(); const res = []; const jobs = [];
  for (const w of WIDTHS) for (const r of ROUTES) jobs.push([w, r]);
  let k = 0;
  async function worker() {
    const ctx = await b.newContext({ viewport: { width: 1, height: 1 }, colorScheme: DARK ? 'dark' : 'light' });
    while (k < jobs.length) { const [w, r] = jobs[k++];
      const p = await ctx.newPage(); await p.setViewportSize({ width: w, height: w < 600 ? 800 : 900 }); const errs = []; p.on('pageerror', e => errs.push(e.message));
      try {
        await p.goto('http://localhost:8765/?a=' + Date.now() + '#' + r); await p.waitForTimeout(r.indexOf('smart/') >= 0 ? 6000 : 3500);
        // 화면 전체를 한 번 훑어 늦게 그리는 그림까지 그리게 한다
        await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(f => setTimeout(f, 60)); } scrollTo(0, 0); });
        await p.waitForTimeout(800);
        await p.addStyleTag({ content: '.site-head,.rx-pick,.tabbar,.sticky,[class*=sticky]{position:static!important}' }); await p.waitForTimeout(300);
        const o = await p.evaluate(audit);
        res.push({ w, r, ov: o.ov, clip: o.clip, hs: o.sw > o.iw + 1 ? o.sw : 0, errs });
        process.stdout.write(w + ' ' + r.slice(0, 40) + ' ov' + o.ov.length + ' clip' + o.clip.length + (o.sw > o.iw + 1 ? ' HSCROLL ' + o.sw : '') + (errs.length ? ' ERR' : '') + '\n');
      } catch (e) { res.push({ w, r, fail: e.message }); console.log('fail', w, r, e.message.slice(0, 80)); }
      await p.close();
    }
    await ctx.close();
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  fs.writeFileSync(D + (process.env.OUT || 'res.json'), JSON.stringify(res));
  await b.close();
})();
