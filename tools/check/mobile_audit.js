// 휴대폰 너비(360·390·412)에서 공개 화면 전체를 점검: 가로 넘침, 화면 밖으로 나간 요소, 작은 글자(12px 미만),
// 누르기 어려운 단추·링크(높이 32px 미만), iOS에서 확대를 일으키는 입력칸(글자 16px 미만), 표 넘침
// 실행: python3 -m http.server 8765 를 띄운 뒤 node tools/check/mobile_audit.js  (결과: tools/check/sim_out/mobile.json, 그림: SHOTS 폴더)
const { chromium } = require('playwright'); const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:8765/';
const ROUTES = (process.env.ROUTES || ['#home', '#greeting', '#about', '#books', '#guide', '#sources', '#manual', '#app', '#privacy', '#notice', '#calcs',
  '#indicators', '#indicators/lq', '#indicators/diff', '#analysis/00', '#analysis/37', '#analysis/37100', '#analysis/5g3t', '#analysis/daegyeong', '#analysis/vs-sido', '#analysis/vs-sgg',
  '#analysis/theme', '#analysis/theme/food', '#analysis/theme/fchain', '#analysis/theme/gex', '#analysis/theme/jr', '#analysis/theme/jr65', '#analysis/theme/pcmp', '#analysis/pop', '#analysis/pop/37100',
  '#analysis/ksic', '#analysis/ksic/37', '#analysis/smart', '#analysis/smart/' + encodeURIComponent('구미 반도체'),
  '#econ', '#econ/calc', '#econ/market', '#econ/prices', '#econ/region', '#explorer',
  '#realty/apt', '#realty/rent', '#realty/house', '#realty/land', '#realty/etc', '#realty/bunyang', '#realty/auction', '#realty/invest',
  '#rmarket', '#rmarket/price', '#rmarket/deal', '#rmarket/supply', '#rmarket/finance', '#rmarket/land', '#rmarket/commercial',
  '#sanhak', '#sanhak/venture', '#sanhak/innobiz', '#sanhak/lab', '#sanhak/uni', '#sanhak/rnd', '#sanhak/bi', '#taxcalc',
  'land/', 'place/', 'manual/', 'privacy/', 'guide/'].join('|')).split('|');
const WIDTHS = (process.env.WIDTHS || '360,390').split(',').map(Number);
const SHOTS = process.env.SHOTS || '';
function audit() {
  const iw = innerWidth, out = { sw: document.documentElement.scrollWidth, iw, off: [], small: [], tap: [], zoom: [], tbl: [] };
  const desc = el => { const a = []; for (let x = el; x && x !== document.body && a.length < 3; x = x.parentElement) a.push(x.tagName.toLowerCase() + (x.id ? '#' + x.id : '') + (x.classList && x.classList.length ? '.' + [...x.classList].slice(0, 2).join('.') : '')); return a.join('<'); };
  const scrollerOf = el => { for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) { const cs = getComputedStyle(x); if (/auto|scroll|hidden|clip/.test(cs.overflowX)) return x; } return null; };
  const vis = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const seen = new Set(); const push = (arr, k, v) => { if (seen.has(k) || arr.length >= 25) return; seen.add(k); arr.push(v); };
  document.querySelectorAll('body *').forEach(el => {
    if (!vis(el) || el.closest('.site-head .menu-panel,[hidden],dialog:not([open])')) return;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && (r.right > iw + 1 || r.left < -1) && !scrollerOf(el) && el.tagName !== 'svg' && !(el instanceof SVGElement)) push(out.off, 'o' + desc(el), { el: desc(el), l: Math.round(r.left), r: Math.round(r.right) });
    if (el instanceof SVGElement) return;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim());
    if (own && parseFloat(cs.fontSize) < 12) push(out.small, 's' + desc(el) + cs.fontSize, { el: desc(el), fs: cs.fontSize, t: el.textContent.trim().slice(0, 24) });
    const it = el.matches('a[href],button,select,input:not([type=hidden]),textarea,[role=button],[role=tab],summary,label.chip');
    if (it) {
      const inText = el.tagName === 'A' && el.parentElement && /^(P|LI|TD|SPAN|SMALL|DD|FIGCAPTION)$/.test(el.parentElement.tagName) && el.parentElement.textContent.trim().length > el.textContent.trim().length + 10;
      if (!inText && (r.height < 32 || r.width < 32) && !(el.tagName === 'INPUT' && /checkbox|radio/.test(el.type))) push(out.tap, 't' + desc(el), { el: desc(el), w: Math.round(r.width), h: Math.round(r.height), t: (el.textContent || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 20) });
      if (el.matches('select,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]):not([type=button]):not([type=submit]),textarea') && parseFloat(cs.fontSize) < 16) push(out.zoom, 'z' + desc(el), { el: desc(el), fs: cs.fontSize });
    }
    if (el.tagName === 'TABLE' && r.width > iw + 1 && !scrollerOf(el)) push(out.tbl, 'b' + desc(el), { el: desc(el), w: Math.round(r.width) });
  });
  return out;
}
(async () => {
  const b = await chromium.launch(); const res = []; const jobs = [];
  for (const w of WIDTHS) for (const r of ROUTES) jobs.push([w, r]);
  let k = 0;
  async function worker() {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    await ctx.addInitScript(() => { try { sessionStorage.setItem('gbs.siteNotice', '1'); sessionStorage.setItem('gbs.notice', '1'); } catch (e) { } });
    while (k < jobs.length) { const [w, r] = jobs[k++];
      const p = await ctx.newPage(); await p.setViewportSize({ width: w, height: 800 }); const errs = []; p.on('pageerror', e => errs.push(e.message));
      try {
        const url = r.startsWith('#') ? BASE + '?m=' + Date.now() + r : BASE + r;
        await p.goto(url); await p.waitForTimeout(r.indexOf('smart/') >= 0 ? 6000 : 3500);
        await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(f => setTimeout(f, 50)); } scrollTo(0, 0); });
        await p.waitForTimeout(700);
        const o = await p.evaluate(audit);
        if (SHOTS) await p.screenshot({ path: SHOTS + '/' + w + '_' + r.replace(/[^a-z0-9]+/gi, '_').slice(0, 40) + '.png' });
        res.push(Object.assign({ w, r, errs }, o));
        process.stdout.write(w + ' ' + r.slice(0, 34).padEnd(34) + (o.sw > o.iw + 1 ? ' HSCROLL' + o.sw : '') + ' off' + o.off.length + ' small' + o.small.length + ' tap' + o.tap.length + ' zoom' + o.zoom.length + ' tbl' + o.tbl.length + (errs.length ? ' ERR ' + errs[0].slice(0, 60) : '') + '\n');
      } catch (e) { res.push({ w, r, fail: e.message }); console.log('fail', w, r, e.message.slice(0, 80)); }
      await p.close();
    }
    await ctx.close();
  }
  await Promise.all([worker(), worker(), worker()]);
  fs.mkdirSync(__dirname + '/sim_out', { recursive: true });
  fs.writeFileSync(__dirname + '/sim_out/' + (process.env.OUT || 'mobile.json'), JSON.stringify(res));
  await b.close();
})();
