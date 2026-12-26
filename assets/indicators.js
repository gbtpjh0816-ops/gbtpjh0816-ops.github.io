/* 주요 경제지표 소개: 지표 카드를 누르면 반 페이지 크기로 펼쳐져 계산 구조·실제 수치 계산·읽는 법·전국 분포·주의점을 보여 준다.
   수치는 data/region/ind.json(국가통계포털 원자료)에서 화면이 직접 계산한다. 산업연관분석 항목만 설명용 가상 수치다. */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var S = V.S, T = V.T, tw = V.tw, el = V.el, $ = V.$, $$ = V.$$, bindTip = V.bindTip;
  var VER = '20261202e4';
  var D = null, loading = null, host = null, openId = null, panel = null, built = false;
  var st = { reg: '37', ind: 'C', hhi: 'C30' };

  /* ── 숫자 ─────────────────────────────── */
  function fmt(n, d) {
    if (n == null || !isFinite(n)) return '–';
    return Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  }
  function pct(x, d) { return x == null || !isFinite(x) ? '–' : (x < 0 && Math.abs(x * 100) >= Math.pow(10, -(d == null ? 1 : d)) / 2 ? '−' : '') + fmt(Math.abs(x) * 100, d == null ? 1 : d) + '%'; }
  function sg(x, d) { return x == null || !isFinite(x) ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x), d); }
  function pp(x, d) { return x == null || !isFinite(x) ? '–' : sg(x * 100, d == null ? 2 : d) + '%p'; }
  function man(n) { return n == null ? '–' : n >= 10000 ? fmt(n / 10000, 1) + '만' : fmt(n); }

  /* ── 자료 ─────────────────────────────── */
  var SN = { '00': '전국' }, SC = [], YRS, YI, NY, MID = [], DAE = [];
  var SHORT = { C10: '식료품', C11: '음료', C12: '담배', C13: '섬유제품', C14: '의복·모피', C15: '가죽·가방·신발', C16: '목재·나무제품',
    C17: '펄프·종이', C18: '인쇄·기록매체', C19: '코크스·석유정제', C20: '화학물질·제품', C21: '의료용 물질·의약품', C22: '고무·플라스틱',
    C23: '비금속 광물', C24: '1차 금속', C25: '금속가공제품', C26: '전자부품·컴퓨터·통신', C27: '의료·정밀·광학기기', C28: '전기장비',
    C29: '기타 기계·장비', C30: '자동차·트레일러', C31: '기타 운송장비', C32: '가구', C33: '기타 제품', C34: '산업용 기계 수리' };
  var DN = { A: '농림어업', B: '광업', C: '제조업', D: '전기·가스', E: '수도·하수·폐기물', F: '건설업', G: '도소매업', H: '운수·창고업',
    I: '숙박·음식점업', J: '정보통신업', K: '금융·보험업', L: '부동산업', M: '전문·과학·기술', N: '사업시설관리·지원', O: '공공행정',
    P: '교육서비스', Q: '보건·사회복지', R: '예술·스포츠·여가', S: '협회·수리·개인서비스' };
  function prep() {
    D.sido.forEach(function (s) { SN[s[0]] = s[1]; SC.push(s[0]); });
    YRS = D.years; YI = YRS.length - 1; NY = YRS[YI] - YRS[0];
    Object.keys(D.est).forEach(function (c) {
      if (c.length === 3 && c.charAt(0) === 'C') MID.push(c);
      else if (c.length === 1 && c !== '0') DAE.push(c);
    });
    MID.sort(); DAE.sort();
  }
  function iname(c) { return c === '0' ? '전 산업' : SHORT[c] || DN[c] || (D.est[c] ? D.est[c].name : c); }
  function icode(c) { return c === '0' ? '' : c.length > 1 ? c.slice(1) : c; }
  function E(c, sc, yi) { var x = D.est[c]; if (!x || !x.emp[sc]) return null; var v = x.emp[sc][yi == null ? YI : yi]; return v == null ? null : v; }
  function Nn(c, sc, yi) { var x = D.est[c]; if (!x || !x.est || !x.est[sc]) return null; return x.est[sc][yi == null ? YI : yi]; }
  function LQ(c, sc, yi) {
    var a = E(c, sc, yi), b = E('0', sc, yi), n = E(c, '00', yi), t = E('0', '00', yi);
    return a == null || !b || !n || !t ? null : (a / b) / (n / t);
  }
  function CAGR(v0, v1, n) { return v0 > 0 && v1 > 0 && n > 0 ? Math.pow(v1 / v0, 1 / n) - 1 : null; }
  function cg(c, sc) { return CAGR(E(c, sc, 0), E(c, sc), NY); }
  function rankOf(rows, sc) { for (var i = 0; i < rows.length; i++) if (rows[i].sc === sc) return i + 1; return null; }
  function josa(w, a, b) { var ch = w.charCodeAt(w.length - 1); return w + ((ch >= 0xAC00 && ch <= 0xD7A3 && (ch - 0xAC00) % 28) ? a : b); }
  function mmc(sc, yi) { var m = D.mmc[sc]; return m ? m[yi == null ? D.mmc_years.length - 1 : yi] : null; }
  var MY = function () { return D.mmc_years[D.mmc_years.length - 1]; };

  /* ── 그림 도구 ─────────────────────────── */
  function ticks(lo, hi, n) {
    var raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag, out = [];
    for (var v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(8));
    return out;
  }
  function svgIn(box, w, h, aria) { return S('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': aria || '' }, box); }
  function block3d(g, x, y, w, h, cls, dx, dy) {
    if (w < 0.5) w = 0.5;
    S('rect', { x: x, y: y, width: w, height: h, 'class': cls }, g);
    var top = 'M' + x + ',' + y + 'l' + dx + ',' + dy + 'h' + w + 'l' + (-dx) + ',' + (-dy) + 'Z';
    var side = 'M' + (x + w) + ',' + y + 'l' + dx + ',' + dy + 'v' + h + 'l' + (-dx) + ',' + (-dy) + 'Z';
    S('path', { d: top, 'class': cls }, g); S('path', { d: top, 'class': 'f-top' }, g);
    S('path', { d: side, 'class': cls }, g); S('path', { d: side, 'class': 'f-side' }, g);
  }

  /* 입체 가로 막대: rows [{label, v, hi:'a'|'b'|'', tip}] */
  function bars3d(box, rows, o) {
    o = o || {};
    var w = Math.max(300, Math.round(box.clientWidth || 560));
    var lw = Math.min(o.maxLabel || 150, Math.max.apply(null, rows.map(function (r) { return tw(r.label, 12, r.hi ? 600 : 400); })) + 12);
    var rh = o.rowH || 23, bh = 13, dx = 6, dy = -5, top = 24, vw = o.valW || 62;
    var h = top + rows.length * rh + 8 + (o.refs && o.refs.length ? 14 : 0);
    var base = o.base || 0;
    var vals = rows.map(function (r) { return r.v; }).filter(function (v) { return v != null && isFinite(v); });
    var lo = Math.min(base, Math.min.apply(null, vals)), hi = Math.max(base, Math.max.apply(null, vals));
    (o.refs || []).forEach(function (r) { lo = Math.min(lo, r.v); hi = Math.max(hi, r.v); });
    if (o.max != null) hi = Math.max(hi, o.max);
    var span = (hi - lo) || 1; hi += span * 0.03; if (lo < base) lo -= span * 0.03;
    var x0 = lw, x1 = w - vw - dx;
    function X(v) { return x0 + (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (x1 - x0); }
    var svg = svgIn(box, w, h, o.aria);
    var lastR = -1e9; // 좁은 화면에서 눈금 글자가 붙으면 건너뛴다(선은 그대로)
    ticks(lo, hi, o.nt || 4).forEach(function (t) {
      var x = X(t), lb = o.tick ? o.tick(t) : fmt(t, o.td || 0), lwd = tw(lb, 12);
      S('line', { x1: x, x2: x, y1: top - 6, y2: top + rows.length * rh, 'class': 'grid' }, svg);
      if (x - lwd / 2 < lastR + 8) return;
      T(svg, x, top - 10, lb, '', 'middle'); lastR = x + lwd / 2;
    });
    var xb = X(base);
    rows.forEach(function (r, i) {
      var y = top + i * rh + (rh - bh) / 2 + 2;
      var g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      S('rect', { x: 0, y: top + i * rh, width: w, height: rh, 'class': 'hit' }, g);
      T(g, x0 - 8, y + bh / 2 + 4, r.label, r.hi ? 'strong' : 'ink', 'end');
      if (r.v == null || !isFinite(r.v)) { T(g, xb + 6, y + bh / 2 + 4, '비공개', '', 'start'); return; }
      var xa = Math.min(X(r.v), xb), xz = Math.max(X(r.v), xb);
      var cls = 'bar ' + (r.hi === 'a' ? 'm-a' : r.hi === 'b' ? 'm-b' : o.sign ? (r.v >= base ? 'w-up' : 'w-dn') : 'm-m');
      var g3 = S('g', { 'class': 'b3' }, g);
      block3d(g3, xa, y, xz - xa, bh, cls, dx, dy);
      T(g, w - 2, y + bh / 2 + 4, o.fmt ? o.fmt(r.v) : fmt(r.v, 2), r.hi ? 'strong' : 'ink', 'end');
      bindTip(box, g, r.tip || { title: r.label, rows: [[o.name || '값', o.fmt ? o.fmt(r.v) : fmt(r.v, 2)]] });
    });
    S('line', { x1: xb, x2: xb, y1: top - 6, y2: top + rows.length * rh, 'class': 'axis' }, svg);
    (o.refs || []).forEach(function (r) {
      var x = X(r.v);
      S('line', { x1: x, x2: x, y1: top - 6, y2: top + rows.length * rh + 4, 'class': 'ref', 'stroke-dasharray': '4 3' }, svg);
      T(svg, x, top + rows.length * rh + 16, r.label, 'strong', 'middle');
    });
  }

  /* 입체 세로 막대 폭포(변이할당분석) */
  function waterfall(box, steps, o) {
    var w = Math.max(300, Math.round(box.clientWidth || 560)), h = 250, top = 26, bot = 44, dx = 10, dy = -8;
    var run = 0, cols = steps.map(function (s) {
      var a, b;
      if (s.kind === 'total') { a = 0; b = s.v; run = s.v; } else { a = run; b = run + s.v; run = b; }
      return { s: s, lo: Math.min(a, b), hi: Math.max(a, b) };
    });
    var lv = []; cols.forEach(function (c) { if (c.s.kind === 'total') lv.push(c.hi); else { lv.push(c.lo); lv.push(c.hi); } });
    var mn = Math.min.apply(null, lv), mx = Math.max.apply(null, lv), rg = (mx - mn) || mx * 0.05;
    var lo = Math.max(0, mn - rg * 1.6), hi = mx + rg * 0.35, cut = lo > 0;
    var lm = 46, svg = svgIn(box, w, h, o && o.aria), n = steps.length, cw = (w - lm - 8) / n, bw = Math.min(64, cw * 0.52);
    function Y(v) { return top + (hi - v) / (hi - lo) * (h - top - bot); }
    ticks(lo, hi, 4).forEach(function (t) {
      var y = Y(t); S('line', { x1: lm, x2: w, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, lm - 6, y + 4, man(t), '', 'end');
    });
    cols.forEach(function (c, i) {
      var x = lm + 4 + i * cw + (cw - bw) / 2, s = c.s, g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      var cls = 'bar ' + (s.kind === 'total' ? 'w-tot' : s.v >= 0 ? 'w-up' : 'w-dn');
      block3d(S('g', { 'class': 'b3' }, g), x, Y(c.hi), bw, Math.max(1, Y(Math.max(c.lo, lo)) - Y(c.hi)), cls, dx, dy);
      T(g, x + bw / 2 + dx / 2, Y(c.hi) + dy - 6, s.kind === 'total' ? fmt(s.v) : sg(s.v), 'strong', 'middle');
      var lines = s.label.split('\n');
      lines.forEach(function (ln, k) { T(g, x + bw / 2, h - bot + 18 + k * 14, ln, k ? '' : 'ink', 'middle'); });
      if (i < n - 1) {
        var yv = Y(s.kind === 'total' ? s.v : (s.v >= 0 ? c.hi : c.lo));
        S('line', { x1: x + bw + dx, x2: x + cw, y1: yv, y2: yv, 'class': 'hair', 'stroke-dasharray': '3 3' }, svg);
      }
      S('rect', { x: x - 6, y: top, width: bw + 12 + dx, height: h - top - bot, 'class': 'hit' }, g);
      bindTip(box, g, { title: s.label.replace('\n', ' '), rows: [[s.kind === 'total' ? '종사자' : '증감', s.kind === 'total' ? fmt(s.v) + '명' : sg(s.v) + '명']].concat(s.note ? [[s.note[0], s.note[1]]] : []) });
    });
    S('line', { x1: lm, x2: w, y1: Y(lo), y2: Y(lo), 'class': 'axis' }, svg);
    if (cut) {
      [0, n - 1].forEach(function (i) {
        var x = lm + 4 + i * cw + (cw - bw) / 2, y = Y(lo) - 10;
        S('path', { d: 'M' + (x - 3) + ',' + (y + 3) + 'l' + (bw / 4) + ',-5l' + (bw / 4) + ',5l' + (bw / 4) + ',-5l' + (bw / 4 + 6) + ',5', 'class': 'brk' }, svg);
      });
    }
  }

  /* 선(연도별) */
  function lines(box, ser, o) {
    var w = Math.max(300, Math.round(box.clientWidth || 560)), h = 230, top = 16, bot = 26, lw = 40, rw = 96;
    var all = []; ser.forEach(function (s) { s.vals.forEach(function (v) { if (v != null) all.push(v); }); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo) * 0.12 || 1; lo -= pad; hi += pad;
    var n = YRS.length, svg = svgIn(box, w, h, o && o.aria);
    function X(i) { return lw + i / (n - 1) * (w - lw - rw); }
    function Y(v) { return top + (hi - v) / (hi - lo) * (h - top - bot); }
    ticks(lo, hi, 4).forEach(function (t) { var y = Y(t); S('line', { x1: lw, x2: w - rw, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, lw - 6, y + 4, fmt(t, o.td || 0), '', 'end'); });
    YRS.forEach(function (yr, i) { T(svg, X(i), h - 8, String(yr), '', 'middle'); });
    var ends = [];
    ser.forEach(function (s) {
      var d = ''; s.vals.forEach(function (v, i) { if (v != null) d += (d ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); });
      var p = S('path', { d: d, 'class': 'l-' + s.cls }, svg);
      if (s.dash) p.setAttribute('stroke-dasharray', '5 4');
      if (!s.dash) s.vals.forEach(function (v, i) { if (v != null) S('circle', { cx: X(i), cy: Y(v), r: 3.5, 'class': 'ring m-' + s.cls }, svg); });
      var lv = s.vals[n - 1]; if (lv != null) ends.push({ y: Y(lv), t: s.name + ' ' + fmt(lv, o.td || 0), cls: s.dash ? '' : 'strong' });
    });
    ends.sort(function (a, b) { return a.y - b.y; });
    for (var i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    ends.forEach(function (e) { T(svg, w - rw + 8, e.y + 4, e.t, e.cls, 'start'); });
    var hair = S('line', { x1: 0, x2: 0, y1: top, y2: h - bot, 'class': 'hair' }, svg); hair.style.display = 'none';
    YRS.forEach(function (yr, i) {
      var g = S('g', {}, svg);
      S('rect', { x: X(i) - (w - lw - rw) / (n - 1) / 2, y: top, width: (w - lw - rw) / (n - 1), height: h - top - bot, 'class': 'hit' }, g);
      bindTip(box, g, function () {
        return { title: yr + '년', rows: ser.map(function (s) { return [s.name, fmt(s.vals[i], o.td || 0)]; }) };
      }, function () { hair.style.display = ''; hair.setAttribute('x1', X(i)); hair.setAttribute('x2', X(i)); }, function () { hair.style.display = 'none'; });
    });
  }

  /* 거품(포트폴리오) */
  function bubbles(box, pts, o) {
    var w = Math.max(300, Math.round(box.clientWidth || 560)), h = 330, l = 44, r = 12, top = 14, bot = 34;
    var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    var xlo = 0, xhi = Math.max(2, Math.min(5, Math.max.apply(null, xs) * 1.08));
    var ya = Math.max(Math.abs(Math.min.apply(null, ys)), Math.abs(Math.max.apply(null, ys)), 1) * 1.1;
    var svg = svgIn(box, w, h, o && o.aria);
    function X(v) { return l + (Math.min(v, xhi) - xlo) / (xhi - xlo) * (w - l - r); }
    function Y(v) { return top + (ya - v) / (2 * ya) * (h - top - bot); }
    var q = [[X(1), top, w - r - X(1), Y(0) - top, '선도', 'end', w - r - 6, top + 14], [l, top, X(1) - l, Y(0) - top, '성장유망', 'start', l + 6, top + 14],
      [l, Y(0), X(1) - l, h - bot - Y(0), '정체', 'start', l + 6, h - bot - 8], [X(1), Y(0), w - r - X(1), h - bot - Y(0), '성숙', 'end', w - r - 6, h - bot - 8]];
    q.forEach(function (c, i) { S('rect', { x: c[0], y: c[1], width: c[2], height: c[3], 'class': 'quadbg q' + i }, svg); T(svg, c[6], c[7], c[4], 'quad', c[5]); });
    ticks(xlo, xhi, 5).forEach(function (t) { T(svg, X(t), h - bot + 16, fmt(t, 1), '', 'middle'); });
    ticks(-ya, ya, 4).forEach(function (t) { T(svg, l - 6, Y(t) + 4, sg(t, 1), '', 'end'); });
    S('line', { x1: X(1), x2: X(1), y1: top, y2: h - bot, 'class': 'ref' }, svg);
    S('line', { x1: l, x2: w - r, y1: Y(0), y2: Y(0), 'class': 'ref' }, svg);
    T(svg, (l + w - r) / 2, h - 4, '입지계수(1 = 전국 평균)', '', 'middle');
    var t = T(svg, 12, (top + h - bot) / 2, '성장격차(%p)', '', 'middle'); t.setAttribute('transform', 'rotate(-90 12 ' + (top + h - bot) / 2 + ')');
    var mx = Math.max.apply(null, pts.map(function (p) { return p.s; })), placed = [];
    pts.slice().sort(function (a, b) { return b.s - a.s; }).forEach(function (p, i) {
      var g = S('g', { 'class': 'pt', tabindex: 0 }, svg), rr = 4 + Math.sqrt(p.s / mx) * 22;
      S('circle', { cx: X(p.x), cy: Y(p.y), r: rr, 'class': 'bub ' + (p.x >= 1 && p.y >= 0 ? 'm-a' : p.x >= 1 ? 'm-b' : 'm-m') }, g);
      var lx = X(p.x), ly = Y(p.y) - rr - 4, lw2 = tw(p.label, 12, 600) + 4, box2 = [lx - lw2 / 2, ly - 12, lx + lw2 / 2, ly + 2];
      if (i < 10 && !placed.some(function (q) { return box2[0] < q[2] && box2[2] > q[0] && box2[1] < q[3] && box2[3] > q[1]; })) { placed.push(box2); T(g, lx, ly, p.label, 'strong', 'middle'); }
      bindTip(box, g, { title: p.label, rows: [['입지계수', fmt(p.x, 2)], ['성장격차', sg(p.y, 2) + '%p'], ['종사자', fmt(p.s) + '명']] });
    });
  }

  /* 100% 쌓은 입체 막대 */
  function stack(box, bars, o) {
    var w = Math.max(300, Math.round(box.clientWidth || 560)), lw = 52, bh = 22, gap = 22, dx = 8, dy = -6, top = 14;
    var h = top + bars.length * (bh + gap) + 6, svg = svgIn(box, w, h, o && o.aria), W = w - lw - dx - 4;
    bars.forEach(function (b, i) {
      var y = top + i * (bh + gap) + 6, x = lw;
      T(svg, lw - 8, y + bh / 2 + 4, b.label, 'strong', 'end');
      var tot = b.parts.reduce(function (a, p) { return a + p.v; }, 0);
      b.parts.forEach(function (p, k) {
        var pw = p.v / tot * W, g = S('g', { 'class': 'row', tabindex: 0 }, svg);
        var cls = 'bar ' + (p.cls || ('g-' + (k % 8 + 1)));
        S('rect', { x: x, y: y, width: Math.max(0.5, pw - 1), height: bh, 'class': cls }, g);
        var tp = 'M' + x + ',' + y + 'l' + dx + ',' + dy + 'h' + Math.max(0.5, pw - 1) + 'l' + (-dx) + ',' + (-dy) + 'Z';
        S('path', { d: tp, 'class': cls }, g); S('path', { d: tp, 'class': 'f-top' }, g);
        if (pw > tw(p.label, 11) + 10) { var tt = T(g, x + pw / 2, y + bh / 2 + 4, p.label, 'onbar', 'middle'); tt.style.fontSize = '11px'; }
        bindTip(box, g, { title: b.label + ' · ' + p.label, rows: [['비중', pct(p.v / tot, 1)]].concat(p.extra ? [p.extra] : []) });
        x += pw;
      });
      var sd = 'M' + x + ',' + y + 'l' + dx + ',' + dy + 'v' + bh + 'l' + (-dx) + ',' + (-dy) + 'Z';
      S('path', { d: sd, 'class': 'bar m-m' }, svg); S('path', { d: sd, 'class': 'f-side' }, svg);
    });
  }

  /* 값 읽는 띠 */
  function band(box, segs, marks, o) {
    o = o || {};
    // 아직 화면에 붙기 전이면(너비 0) 붙은 뒤 실제 너비로 그린다 — 기본 너비로 그리면 휴대폰에서 글자가 작게 줄어든다
    if (!box.clientWidth && (o._try = (o._try || 0) + 1) < 40) { requestAnimationFrame(function () { band(box, segs, marks, o); }); return; }
    box.textContent = '';
    // 칸 너비를 실제 화면 너비로 잡아 글자가 줄어들지 않게 하고, 이름이 칸보다 길면 두 줄로 엇갈려 놓는다
    var w = Math.max(220, Math.round(box.clientWidth || 480)), l = 6, r = 6, y = 30, bh = 14, dx = 8, dy = -6;
    var sw = (w - l - r - dx) / segs.length, longest = Math.max.apply(null, segs.map(function (s) { return s.label.length; }));
    var stag = sw < longest * 12 + 8, h = stag ? 94 : 78;
    var lo = segs[0].from, hi = segs[segs.length - 1].to, svg = svgIn(box, w, h, o.aria);
    function X(v) {
      v = Math.max(lo, Math.min(hi, v));
      for (var k = 0; k < segs.length; k++) if (v <= segs[k].to || k === segs.length - 1) return l + (k + (v - segs[k].from) / (segs[k].to - segs[k].from)) * sw;
      return l;
    }
    segs.forEach(function (s, k) {
      var x = X(s.from), ww = X(s.to) - x, g = S('g', {}, svg);
      block3d(g, x, y, ww - 1, bh, 'bar ' + s.cls, dx, dy);
      T(svg, x + ww / 2, y + bh + 16 + (stag && k % 2 ? 15 : 0), s.label, 'ink', 'middle').style.fontSize = '12px';
    });
    (o.cuts || segs.slice(1).map(function (s) { return s.from; })).forEach(function (v) { T(svg, X(v), y + bh + (stag ? 46 : 31), fmt(v, o.cd == null ? 2 : o.cd).replace(/\.?0+$/, ''), '', 'middle').style.fontSize = '11px'; });
    marks.forEach(function (m) {
      if (m.v == null || !isFinite(m.v)) return;
      var x = X(m.v);
      S('path', { d: 'M' + x + ',' + (y - 4) + 'l-6,-9h12z', 'class': m.cls || 'mk' }, svg);
      T(svg, x, y - 16, m.label, 'strong', x < 60 ? 'start' : x > w - 60 ? 'end' : 'middle');
    });
  }

  /* 칸 100개(비공개 비율) */
  function waffles(box, items) {
    var w = Math.max(300, Math.round(box.clientWidth || 560)), cols = items.length, cell = Math.min(15, (w / cols - 30) / 10), gap = 2;
    var size = cell * 10 + gap * 9, h = size + 52, svg = svgIn(box, w, h, '비공개 칸 비율');
    items.forEach(function (it, k) {
      var ox = (w / cols) * k + (w / cols - size) / 2, oy = 8, nx = Math.round(it.x / it.all * 100);
      for (var i = 0; i < 100; i++) {
        var cx = ox + (i % 10) * (cell + gap), cy = oy + Math.floor(i / 10) * (cell + gap);
        S('rect', { x: cx, y: cy, width: cell, height: cell, rx: 2, 'class': i >= 100 - nx ? 'm-a' : 'cell0' }, svg);
      }
      T(svg, ox + size / 2, oy + size + 18, it.label, 'strong', 'middle');
      T(svg, ox + size / 2, oy + size + 34, fmt(it.all) + '칸 중 ' + fmt(it.x) + '칸(' + pct(it.x / it.all, 1) + ')', '', 'middle');
    });
  }

  /* ── 수식 조각 ──────────────────────────── */
  function fr(a, b) { return '<span class="frac"><span>' + a + '</span><span>' + b + '</span></span>'; }
  function fx(lhs, rhs) { return '<div class="fx"><b>' + lhs + '</b><i>=</i>' + rhs + '</div>'; }
  function num(v, d) { return '<span class="fxn">' + fmt(v, d) + '</span>'; }

  /* ── 공통 선택 상자 ─────────────────────── */
  function regSelect(onchg) {
    var s = el('select'); s.setAttribute('aria-label', '지역');
    SC.forEach(function (c) { var op = el('option', null, SN[c]); op.value = c; if (c === st.reg) op.selected = true; s.appendChild(op); });
    s.addEventListener('change', function () { st.reg = s.value; if (window.GBQ) GBQ.reg.set(st.reg); onchg(); refreshCards(); });
    return s;
  }
  function indSelect(onchg, opt) {
    opt = opt || {};
    var s = el('select'); s.setAttribute('aria-label', '업종');
    var g1 = el('optgroup'); g1.label = '대분류';
    DAE.forEach(function (c) { var op = el('option', null, c + ' ' + DN[c]); op.value = c; g1.appendChild(op); });
    var g2 = el('optgroup'); g2.label = '제조업 중분류';
    MID.forEach(function (c) { var op = el('option', null, c.slice(1) + ' ' + SHORT[c]); op.value = c; g2.appendChild(op); });
    if (!opt.midOnly) s.appendChild(g1);
    s.appendChild(g2);
    s.value = opt.key ? st[opt.key] : st.ind;
    s.addEventListener('change', function () { st[opt.key || 'ind'] = s.value; onchg(); });
    return s;
  }

  /* ── 지표 정의 ──────────────────────────── */
  var SRC_EST = function () { return '자료: 국가데이터처 「전국사업체조사」 ' + YRS[YI] + '년(종사자 1명 이상 모든 사업체), 국가통계포털.'; };
  var SRC_MMC = function () { return '자료: 국가데이터처 「광업·제조업조사」 ' + MY() + '년(종사자 10명 이상), 국가통계포털.'; };
  var HYPO = '산업 A·B와 모든 계수는 설명을 위한 가상 수치이며 실제 업종의 값이 아닙니다. 실제 값은 한국은행 지역산업연관표로 계산합니다.';

  // 두 산업 가상 예시(산업연관): 실제 업종 이름을 쓰지 않는다
  var A = [[0.10, 0.02], [0.20, 0.25]];
  function inv2(m) { var a = 1 - m[0][0], b = -m[0][1], c = -m[1][0], d = 1 - m[1][1], det = a * d - b * c; return [[d / det, -b / det], [-c / det, a / det]]; }
  var L = inv2(A);

  function lqRows(c) {
    return SC.map(function (sc) { return { sc: sc, v: LQ(c, sc) }; }).filter(function (r) { return r.v != null; }).sort(function (a, b) { return b.v - a.v; });
  }
  function shareRows(c) {
    var n = E(c, '00');
    return SC.map(function (sc) { var a = E(c, sc); return { sc: sc, v: a == null || !n ? null : a / n }; }).filter(function (r) { return r.v != null; }).sort(function (a, b) { return b.v - a.v; });
  }
  function hhi(c) {
    var vals = SC.map(function (sc) { return E(c, sc); });
    if (vals.some(function (v) { return v == null; })) return null;
    var t = vals.reduce(function (a, b) { return a + b; }, 0);
    return t ? vals.reduce(function (a, v) { return a + Math.pow(v / t * 100, 2); }, 0) : null;
  }
  function daeShares(sc) {
    var t = 0, o = {}; DAE.forEach(function (c) { var v = E(c, sc); if (v != null) { o[c] = v; t += v; } });
    DAE.forEach(function (c) { if (o[c] != null) o[c] /= t; });
    return o;
  }
  function entropy(sc) {
    var s = daeShares(sc), H = 0, k = 0;
    Object.keys(s).forEach(function (c) { if (s[c] > 0) { H -= s[c] * Math.log(s[c]); } k++; });
    return { H: H, n: k, rel: H / Math.log(k) };
  }
  function krug(sc) { var a = daeShares(sc), b = daeShares('00'), t = 0; DAE.forEach(function (c) { if (a[c] != null && b[c] != null) t += Math.abs(a[c] - b[c]); }); return t; }
  function shift(sc) {
    var G = E('0', '00') / E('0', '00', 0) - 1, rows = [], tot = { e0: 0, e1: 0, ns: 0, im: 0, rs: 0 };
    MID.forEach(function (c) {
      var e0 = E(c, sc, 0), e1 = E(c, sc), n0 = E(c, '00', 0), n1 = E(c, '00');
      if (e0 == null || e1 == null || !n0 || n1 == null) return;
      var g = n1 / n0 - 1, r = e0 ? e1 / e0 - 1 : 0;
      var x = { c: c, e0: e0, e1: e1, ns: e0 * G, im: e0 * (g - G), rs: e0 ? e0 * (r - g) : e1 };
      if (!e0) x.im = 0;
      rows.push(x);
      tot.e0 += e0; tot.e1 += e1; tot.ns += x.ns; tot.im += x.im; tot.rs += x.rs;
    });
    return { G: G, rows: rows, tot: tot };
  }
  function shiftOne(c, sc) {
    var G = E('0', '00') / E('0', '00', 0) - 1, e0 = E(c, sc, 0), e1 = E(c, sc), g = E(c, '00') / E(c, '00', 0) - 1, r = e1 / e0 - 1;
    return { G: G, e0: e0, e1: e1, ns: e0 * G, im: e0 * (g - G), rs: e0 * (r - g) };
  }
  function prodRows() {
    return SC.map(function (sc) { var m = mmc(sc); return { sc: sc, v: m && m[1] ? m[3] / m[1] : null }; }).filter(function (r) { return r.v != null; }).sort(function (a, b) { return b.v - a.v; });
  }
  function zRows() {
    var keys = ['lq', 'cg', 'pr'], raw = SC.map(function (sc) { var m = mmc(sc); return { sc: sc, lq: LQ('C', sc), cg: cg('C', sc), pr: m && m[1] ? m[3] / m[1] : null }; });
    keys.forEach(function (k) {
      var v = raw.map(function (r) { return r[k]; }), mu = v.reduce(function (a, b) { return a + b; }, 0) / v.length;
      var sd = Math.sqrt(v.reduce(function (a, b) { return a + (b - mu) * (b - mu); }, 0) / v.length);
      raw.forEach(function (r) { r['z' + k] = (r[k] - mu) / sd; });
      raw[k + 'mu'] = mu; raw[k + 'sd'] = sd;
    });
    raw.forEach(function (r) { r.z = (r.zlq + r.zcg + r.zpr) / 3; });
    return raw;
  }
  function cosRows(sc) {
    function vec(s) { var t = E('0', s), v = []; DAE.forEach(function (c) { if (c !== 'C') v.push((E(c, s) || 0) / t); }); MID.forEach(function (c) { v.push((E(c, s) || 0) / t); }); return v; }
    var a = vec(sc);
    return SC.filter(function (s) { return s !== sc; }).map(function (s) {
      var b = vec(s), dot = 0, na = 0, nb = 0;
      for (var i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
      return { sc: s, v: dot / Math.sqrt(na * nb) };
    }).sort(function (x, y) { return y.v - x.v; });
  }
  function ahp() {
    var M = [[1, 2, 3], [1 / 2, 1, 2], [1 / 3, 1 / 2, 1]], w = [1, 1, 1], lam = 0;
    for (var it = 0; it < 100; it++) {
      var nw = M.map(function (row) { return row.reduce(function (a, v, j) { return a + v * w[j]; }, 0); });
      var s = nw.reduce(function (a, b) { return a + b; }, 0); w = nw.map(function (v) { return v / s; });
    }
    var Mw = M.map(function (row) { return row.reduce(function (a, v, j) { return a + v * w[j]; }, 0); });
    lam = Mw.reduce(function (a, v, i) { return a + v / w[i]; }, 0) / 3;
    var CI = (lam - 3) / 2, CR = CI / 0.58;
    return { M: M, w: w, lam: lam, CI: CI, CR: CR };
  }
  function hiOf(sc) { return sc === st.reg ? 'a' : ''; }
  function regRow(r, o) { return { label: SN[r.sc], v: r.v, hi: hiOf(r.sc), tip: o && o.tip ? o.tip(r) : null }; }

  var CATS = [
    { id: 'base', name: '기초 용어', note: '숫자를 읽기 전에 알아야 할 분류와 통계의 차이' },
    { id: 'spec', name: '특화·집적', note: '이 지역에 이 산업이 얼마나 모여 있는가' },
    { id: 'grow', name: '성장성', note: '커지고 있는가, 지역의 실력 때문인가' },
    { id: 'prod', name: '생산성·규모', note: '한 사람이, 한 사업체가 얼마나 큰 가치를 만드는가' },
    { id: 'io', name: '산업연관 · 파급효과', note: '키우면 다른 산업에도 효과가 번지는가' },
    { id: 'eval', name: '종합평가', note: '여러 지표를 묶어 우선순위를 정하는 방법' }
  ];

  var IND = [
    /* ── 기초 ── */
    { id: 'ksic', cat: 'base', abbr: 'KSIC', name: '산업분류 코드', q: '이 숫자는 어느 업종을 말하는가',
      head: function () { return ['5단계', '대분류 → 세세분류']; },
      def: '한국표준산업분류(KSIC)는 모든 사업체를 주된 경제활동에 따라 나눈 국가 표준입니다. 국가데이터처가 관리하며 지금은 제11차 개정(2024년 7월 시행)을 씁니다. 사업체·고용 통계와 정부 지원사업의 대상 업종이 모두 이 코드로 정해지므로, 표마다 어느 단계의 코드인지 먼저 확인해야 합니다.',
      fx: function () { return '<div class="kchain"><span><b>C</b>대분류<small>영문 1자</small></span><span><b>30</b>중분류<small>2자리</small></span><span><b>303</b>소분류<small>3자리</small></span><span><b>3033</b>세분류<small>4자리</small></span><span><b>30332</b>세세분류<small>5자리</small></span></div>'; },
      ex: function () {
        var sc = st.reg, c = D.chain, k = sc === '37' ? 'gb' : sc === '22' ? 'dg' : 'nat', who = k === 'nat' ? '전국' : SN[sc];
        var s = who + ' 종사자로 보면 제조업 ' + fmt(c[0][k]) + '명 가운데 자동차(30)가 ' + fmt(c[1][k]) + '명(' + pct(c[1][k] / c[0][k]) + '), 그중 자동차 신품 부품(303)이 ' + fmt(c[2][k]) + '명(' + pct(c[2][k] / c[1][k]) + '), 동력 전달장치·전기장치(3033)가 ' + fmt(c[3][k]) + '명, 전기장치(30332)가 ' + fmt(c[4][k]) + '명입니다.';
        return s + (k === 'nat' && sc !== '00' ? ' (이 예시는 전국·경북·대구만 준비했습니다.)' : '');
      },
      notes: ['자릿수가 늘수록 업종이 좁아집니다. 같은 ‘자동차’라도 중분류 30 전체인지 소분류 303(부품)인지에 따라 숫자가 크게 달라집니다.',
        '개정 때 코드가 바뀌거나 나뉩니다(제10차 2017년 7월, 제11차 2024년 7월 시행). 여러 해를 잇는 분석은 신구 분류 연계표로 코드를 맞춘 뒤 계산합니다.',
        '세세분류로 내려갈수록 사업체가 적어 비공개(X) 칸이 늘어납니다.'],
      viz: { title: '자동차 부품까지 다섯 단계로 좁혀 보기', ctl: ['reg'], draw: function (box) {
        var k = st.reg === '37' ? 'gb' : st.reg === '22' ? 'dg' : 'nat', c = D.chain, wrap = el('div', 'nest');
        c.forEach(function (x, i) {
          var row = el('div', 'nest-row'), share = i ? x[k] / c[i - 1][k] : 1;
          row.appendChild(el('div', 'nest-l', (x.code.length > 1 ? x.code.slice(1) : x.code) + ' ' + x.name.replace(/\(.*\)$/, '')));
          var tr = el('div', 'nest-t'), f = el('div', 'nest-f'); f.style.width = (share * 100) + '%'; tr.appendChild(f);
          var lab = el('span', null, fmt(x[k]) + '명'); if (share < 0.3) { lab.className = 'out'; tr.appendChild(lab); lab.style.left = 'calc(' + (share * 100) + '% + 8px)'; } else f.appendChild(lab);
          row.appendChild(tr);
          row.appendChild(el('div', 'nest-s', i ? '윗 단계의 ' + pct(share) : '기준'));
          wrap.appendChild(row);
        });
        box.appendChild(wrap);
        return (k === 'nat' ? '전국' : SN[st.reg]) + ' 기준. 막대 길이는 바로 윗 단계에서 차지하는 비중입니다.';
      }, src: function () { return '자료: 국가데이터처 「전국사업체조사」 ' + YRS[YI] + '년 시도·산업 세세분류별 종사자, 국가통계포털.'; } },
      go: ['#analysis/37', '분석 화면에서 업종을 세세분류까지 내려 보기'] },

    { id: 'diff', cat: 'base', abbr: '3가지', name: '통계마다 숫자가 다른 이유', q: '같은 지역 같은 업종인데 왜 종사자 수가 다른가',
      head: function () { var sc = D.three.some(function (r) { return r.sido === st.reg; }) ? st.reg : '37', t = D.three.filter(function (r) { return r.sido === sc && r.year === YRS[YI]; })[0]; return [man(t.mmc) + '~' + man(t.est), SN[sc] + ' 제조업 종사자(명)' + (sc !== st.reg ? ' · 경북·대구만 준비' : '')]; }, // 고른 지역(세 통계 비교는 경북·대구만)
      def: '같은 지역, 같은 업종이라도 어느 통계를 쓰느냐에 따라 종사자 수가 다릅니다. 조사하는 사업체의 규모, 자영업자를 세는지, 공공행정을 넣는지가 서로 다르기 때문입니다. 그래서 한 지표 안에서는 한 가지 통계만 쓰고, 어느 통계로 계산했는지 반드시 함께 적습니다.',
      fx: function () {
        return '<table class="fxt"><tr><th>전국사업체조사</th><td>국가데이터처 · 종사자 1명 이상 모든 사업체(자영업자·무급가족 포함) · 산업 세세분류까지</td></tr>' +
          '<tr><th>사업체노동실태현황</th><td>고용노동부 · 임금근로자 등이 1명 이상 있는 사업체(자영업자·무급가족만 있는 곳과 공공행정 제외) · 시군구까지</td></tr>' +
          '<tr><th>광업·제조업조사</th><td>국가데이터처 · 종사자 10명 이상 광업·제조업 사업체 · 출하액·부가가치까지 조사</td></tr></table>';
      },
      ex: function () {
        var t = D.three.filter(function (r) { return r.sido === st.reg && r.year === YRS[YI]; })[0];
        if (!t) return '이 지역의 세 통계를 함께 준비하지 못했습니다. 경북이나 대구를 골라 보세요.';
        return YRS[YI] + '년 ' + SN[st.reg] + ' 제조업 종사자는 전국사업체조사 ' + fmt(t.est) + '명, 고용노동부 ' + fmt(t.moel) + '명, 광업·제조업조사 ' + fmt(t.mmc) + '명입니다. 가장 큰 차이(' + fmt(t.est - t.mmc) + '명, ' + pct((t.est - t.mmc) / t.est) + ')는 대부분 종사자 10명 미만 작은 사업체 몫입니다.';
      },
      notes: ['비중·증가율처럼 비율로 바꿔도 통계가 다르면 값이 다릅니다. 지역끼리 비교할 때는 같은 통계를 씁니다.',
        '부가가치·출하액은 광업·제조업조사에만 있어 노동생산성과 부가가치율은 종사자 10명 이상 제조업 기준입니다.',
        '고용노동부 통계는 2024년부터 제11차 산업분류를 써서 그 전 해와 바로 이어지지 않는 업종이 있습니다.'],
      viz: { title: '같은 제조업, 세 가지 종사자 수', ctl: ['reg'], draw: function (box) {
        var t = D.three.filter(function (r) { return r.sido === st.reg && r.year === YRS[YI]; })[0];
        if (!t) { box.appendChild(el('p', 'note', '세 통계 비교는 경북과 대구만 준비했습니다.')); return ''; }
        bars3d(box, [{ label: '전국사업체조사', v: t.est, hi: 'a' }, { label: '고용노동부', v: t.moel, hi: 'b' }, { label: '광업·제조업조사', v: t.mmc, hi: '' }],
          { fmt: function (v) { return fmt(v) + '명'; }, valW: 84, maxLabel: 130, rowH: 34, name: '종사자', aria: '세 통계의 제조업 종사자 수' });
        return SN[st.reg] + ' · ' + YRS[YI] + '년 · 제조업(C) 종사자';
      }, src: function () { return '자료: 국가데이터처 「전국사업체조사」·「광업·제조업조사」, 고용노동부 「사업체노동실태현황」 ' + YRS[YI] + '년, 국가통계포털.'; } },
      go: ['#sources', '자료 출처에서 통계별 범위 보기'] },

    { id: 'xcell', cat: 'base', abbr: 'X', name: '비공개 값', q: '왜 어떤 칸은 숫자 대신 X인가',
      head: function () { return [pct(D.xcells.x / D.xcells.all), '시도×세세분류 칸 중 비공개']; },
      def: '사업체 수가 적어 개별 기업의 실적이 드러날 수 있는 칸은 통계법 제33조(비밀의 보호)에 따라 공표하지 않고 X로 표시합니다. 이 칸은 0이 아니므로 0으로 바꾸거나 임의로 추정해 채우지 않고 ‘비공개’로 둡니다.',
      fx: function () { return '<div class="fx"><b>상위 분류 합계</b><i>≥</i><span>공개된 하위 분류의 합</span></div><p class="fxnote">상위 합계에는 비공개 칸의 값까지 들어 있어, 공개된 하위 분류만 더하면 합계보다 작게 나옵니다.</p>'; },
      ex: function () { var x = D.xcells; return x.year + '년 전국사업체조사에서 17개 시도 × 세세분류 종사자 ' + fmt(x.all) + '칸 가운데 ' + fmt(x.x) + '칸(' + pct(x.x / x.all) + ')이 비공개입니다. 경북은 ' + fmt(x.gb_all) + '칸 중 ' + fmt(x.gb_x) + '칸(' + pct(x.gb_x / x.gb_all) + ')입니다.'; },
      notes: ['비공개 칸이 많은 업종은 한 단계 위 분류로 보는 것이 안전합니다.', '이 사이트의 표와 그래프에서는 ‘비공개’ 또는 ‘–’로 표시하고 계산에서 뺍니다.', '시군구처럼 지역을 잘게 나눌수록 비공개 칸이 늘어납니다.'],
      viz: { title: '100칸으로 본 비공개 비율', draw: function (box) {
        var x = D.xcells; waffles(box, [{ label: '17개 시도 전체', all: x.all, x: x.x }, { label: '경상북도', all: x.gb_all, x: x.gb_x }]);
        return '색칠한 칸이 비공개 비율입니다(100칸 = 전체 칸).';
      }, src: function () { return '자료: 국가데이터처 「전국사업체조사」 ' + D.xcells.year + '년 시도·산업 세세분류별 종사자, 국가통계포털.'; } } },

    /* ── 특화·집적 ── */
    { id: 'lq', cat: 'spec', abbr: 'LQ', name: '입지계수', q: '이 지역에 이 산업이 얼마나 몰려 있는가',
      head: function () { return [fmt(LQ(st.ind, st.reg), 2), SN[st.reg] + ' ' + iname(st.ind)]; },
      def: '지역 안에서 그 산업이 차지하는 비중을 전국의 같은 비중과 견준 값입니다. 1이면 전국 평균과 같고, 2이면 전국 평균의 두 배만큼 몰려 있다는 뜻입니다. 지역이 왜 그 산업을 키워야 하는지 보여 주는 가장 기본적인 특화 지표입니다.',
      fx: function () { return fx('LQ', fr(fr('지역 해당 산업 종사자', '지역 전체 종사자'), fr('전국 해당 산업 종사자', '전국 전체 종사자'))); },
      ex: function () {
        var c = st.ind, sc = st.reg, a = E(c, sc), b = E('0', sc), n = E(c, '00'), t = E('0', '00'), v = LQ(c, sc);
        return fx('LQ', fr(fr(num(a), num(b)), fr(num(n), num(t))) + '<i>=</i>' + fr(pct(a / b, 2), pct(n / t, 2)) + '<i>=</i><span class="fxr">' + fmt(v, 2) + '</span>') +
          '<p class="fxnote">' + SN[sc] + ' ' + iname(c) + ', ' + YRS[YI] + '년 종사자 기준</p>';
      },
      band: function () { return { segs: [{ from: 0, to: 0.8, label: '적음', cls: 'b-n2' }, { from: 0.8, to: 1, label: '다소 적음', cls: 'b-n1' }, { from: 1, to: 1.25, label: '다소 많음', cls: 'b-p1' }, { from: 1.25, to: 2, label: '특화', cls: 'b-p2' }, { from: 2, to: 3, label: '강한 특화', cls: 'b-p3' }],
        marks: [{ v: LQ(st.ind, st.reg), label: SN[st.reg] + ' ' + fmt(LQ(st.ind, st.reg), 2) }], note: '구간 이름은 읽기 쉽게 나눈 것입니다. 실무에서는 1.25 이상을 뚜렷한 특화로 보는 경우가 많습니다.' }; },
      notes: ['종사자가 아주 적은 업종은 몇 명의 변화로도 값이 크게 흔들리므로 점유율·절대 규모와 함께 봅니다.',
        '비교 기준을 바꾸면 값이 바뀝니다. 권역 안에서 비교할 때는 권역 합계를 기준으로 다시 계산합니다.',
        '종사자 대신 사업체수·부가가치로도 계산할 수 있으며, 어떤 기준인지 함께 적습니다.'],
      viz: { title: '17개 시도 입지계수', ctl: ['reg', 'ind'], draw: function (box) {
        var rows = lqRows(st.ind);
        bars3d(box, rows.map(function (r) { return regRow(r, { tip: function (r) { return { title: SN[r.sc] + ' · ' + iname(st.ind), rows: [['입지계수', fmt(r.v, 2)], ['종사자', fmt(E(st.ind, r.sc)) + '명'], ['지역 안 비중', pct(E(st.ind, r.sc) / E('0', r.sc), 2)]] }; } }); }),
          { base: 1, refs: [], fmt: function (v) { return fmt(v, 2); }, td: 1, name: '입지계수', aria: '17개 시도 입지계수' });
        var k = rankOf(rows, st.reg), v = LQ(st.ind, st.reg);
        return SN[st.reg] + ' ' + iname(st.ind) + ' 입지계수는 ' + fmt(v, 2) + '로 17개 시도 중 ' + k + '위입니다. 막대는 전국 평균(1)에서 시작합니다.';
      }, src: SRC_EST }, go: ['#analysis/37', '분석 화면에서 업종별 입지계수 지도 보기'] },

    { id: 'share', cat: 'spec', abbr: '%', name: '전국 대비 점유율', q: '전국 무대에서 얼마나 큰 몫인가',
      head: function () { var v = E(st.ind, st.reg) / E(st.ind, '00'); return [pct(v), SN[st.reg] + ' ' + iname(st.ind)]; },
      def: '전국의 그 산업 종사자 가운데 해당 지역이 차지하는 몫입니다. 입지계수가 ‘지역 안에서 얼마나 큰 비중인가’라면 점유율은 ‘전국 무대에서 얼마나 큰 몫인가’입니다. 둘을 함께 보면 규모와 특화를 한 번에 판단할 수 있습니다.',
      fx: function () { return fx('점유율', fr('지역 해당 산업 종사자', '전국 해당 산업 종사자') + '<i>×</i><span>100</span>'); },
      ex: function () {
        var a = E(st.ind, st.reg), n = E(st.ind, '00'), v = a / n, l = LQ(st.ind, st.reg), even = 1 / 17;
        var kind = l >= 1.25 && v >= even ? '규모와 특화를 함께 갖춘 업종' : l >= 1.25 ? '규모는 작지만 지역 안에서 특화된 업종' : v >= even ? '규모는 크지만 지역 안 비중은 평균 수준 이하인 업종' : '규모와 특화 모두 평균에 못 미치는 업종';
        return fx('점유율', fr(num(a), num(n)) + '<i>=</i><span class="fxr">' + pct(v, 2) + '</span>') + '<p class="fxnote">17개 시도에 똑같이 나뉘면 ' + pct(even, 1) + '입니다. 입지계수 ' + fmt(l, 2) + '와 함께 보면 ' + SN[st.reg] + ' ' + josa(iname(st.ind), '은', '는') + ' ' + kind + '입니다.</p>';
      },
      notes: ['인구·경제 규모가 큰 지역은 대부분 업종에서 점유율이 높게 나오므로 입지계수와 함께 봅니다.', '여러 해를 비교하면 지역이 전국 안에서 몫을 넓히는지 잃는지 알 수 있습니다.'],
      viz: { title: '17개 시도 점유율', ctl: ['reg', 'ind'], draw: function (box) {
        var rows = shareRows(st.ind), top = rows.slice(0, 6), rest = rows.slice(6).reduce(function (a, r) { return a + r.v; }, 0);
        stack(box, [{ label: '전국', parts: top.map(function (r, i) { return { label: SN[r.sc], v: r.v, cls: r.sc === st.reg ? 'm-a' : 'g-' + (i + 1) }; }).concat([{ label: '나머지 ' + (rows.length - 6) + '곳', v: rest, cls: 'm-m' }]) }], { aria: '점유율 쌓은 막대' });
        var b2 = el('div', 'chart'); box.parentNode.appendChild(b2);
        bars3d(b2, rows.map(function (r) { return regRow(r); }), { refs: [{ v: 1 / 17, label: '균등 ' + pct(1 / 17) }], fmt: function (v) { return pct(v, 1); }, tick: function (t) { return pct(t, 0); }, name: '점유율' });
        return josa(SN[st.reg], '은', '는') + ' 전국 ' + iname(st.ind) + ' 종사자의 ' + pct(E(st.ind, st.reg) / E(st.ind, '00')) + '를 차지해 17개 시도 중 ' + rankOf(rows, st.reg) + '위입니다.';
      }, src: SRC_EST } },

    { id: 'hhi', cat: 'spec', abbr: 'HHI', name: '지역 집중도', q: '이 산업은 전국 몇 곳에 몰려 있는가',
      head: function () { return [fmt(hhi(st.hhi)), iname(st.hhi) + ' 시도 집중도']; },
      def: '허핀달-허쉬만 지수(HHI)로 한 산업이 전국 몇몇 지역에 얼마나 몰려 있는지를 하나의 수로 나타냅니다. 지역별 점유율(%)을 제곱해 모두 더하므로 큰 지역의 영향이 두드러집니다.',
      fx: function () { return fx('HHI', '<span class="sig">Σ</span><span>(시도별 점유율 %)²</span>') + '<p class="fxnote">17개 시도에 똑같이 나뉘면 588(=10,000÷17), 한 시도에 모두 있으면 10,000입니다.</p>'; },
      ex: function () {
        var c = st.hhi, rows = shareRows(c).slice(0, 3), h = hhi(c);
        if (h == null) return '이 업종은 비공개 칸이 있어 계산하지 않았습니다.';
        return iname(c) + ': ' + rows.map(function (r) { return SN[r.sc] + ' ' + fmt(r.v * 100, 1) + '²=' + fmt(Math.pow(r.v * 100, 2)); }).join(', ') + ' … 17개 시도를 모두 더하면 <b>' + fmt(h) + '</b>입니다.';
      },
      band: function () {
        var hs = MID.map(function (c) { return hhi(c); }).filter(function (v) { return v != null; }).sort(function (a, b) { return a - b; });
        function q(p) { var x = (hs.length - 1) * p, i = Math.floor(x); return hs[i] + (hs[Math.min(i + 1, hs.length - 1)] - hs[i]) * (x - i); }
        var lo = Math.floor(Math.min(588, hs[0]) / 100) * 100, hi = Math.ceil(hs[hs.length - 1] / 100) * 100;
        return { segs: [{ from: lo, to: q(0.25), label: '덜 몰린 25%', cls: 'b-n1' }, { from: q(0.25), to: q(0.75), label: '가운데 50%', cls: 'b-p1' }, { from: q(0.75), to: hi, label: '많이 몰린 25%', cls: 'b-p2' }],
          marks: [{ v: hhi(st.hhi), label: iname(st.hhi) + ' ' + fmt(hhi(st.hhi)) }], cd: 0,
          note: '정해진 기준선 대신 제조업 중분류 ' + hs.length + '개 업종의 시도 집중도를 낮은 순으로 줄 세워 네 구간(사분위)으로 나눴습니다. 17개 시도에 똑같이 나뉘면 588입니다.' };
      },
      notes: ['지역 단위(시도·시군구)를 잘게 나눌수록 값이 작아지므로 같은 단위끼리만 비교합니다.', '비공개 칸이 있는 업종은 계산하지 않습니다.', '집중도가 높은 산업은 특정 지역의 정책·기업 변화가 전국 산업에 큰 영향을 줍니다.'],
      viz: { title: '제조업 중분류별 시도 집중도', ctl: ['hhi'], draw: function (box) {
        var rows = MID.map(function (c) { return { c: c, v: hhi(c) }; }).filter(function (r) { return r.v != null; }).sort(function (a, b) { return b.v - a.v; });
        bars3d(box, rows.map(function (r) { return { label: SHORT[r.c], v: r.v, hi: r.c === st.hhi ? 'a' : '', tip: { title: r.c.slice(1) + ' ' + SHORT[r.c], rows: [['HHI', fmt(r.v)], ['1위 지역', SN[shareRows(r.c)[0].sc] + ' ' + pct(shareRows(r.c)[0].v)]] } }; }),
          { refs: [{ v: 10000 / 17, label: '균등 588' }], fmt: function (v) { return fmt(v); }, rowH: 19, maxLabel: 140, name: 'HHI' });
        var k = 0; rows.forEach(function (r, i) { if (r.c === st.hhi) k = i + 1; });
        return iname(st.hhi) + '의 시도 집중도는 ' + fmt(hhi(st.hhi)) + '로 제조업 중분류 ' + rows.length + '개 중 ' + k + '번째로 높습니다.';
      }, src: SRC_EST } },

    { id: 'rca', cat: 'spec', abbr: 'RCA', name: '현시비교우위지수', q: '이 지역의 수출 경쟁력은 어느 품목에 있는가',
      head: function () { var t = D.trade.by[st.reg].items[0]; return [fmt(t[3], 2), SN[st.reg] + ' 1위 수출품 ' + t[1]]; },
      def: '입지계수와 같은 계산을 일자리 대신 수출액으로 한 값입니다(발라사 지수). 지역 수출에서 그 품목이 차지하는 비중을 전국 수출의 같은 비중과 견주어, 1보다 크면 그 품목에 수출 경쟁력이 있다고 봅니다.',
      fx: function () { return fx('RCA', fr(fr('지역 해당 품목 수출', '지역 전체 수출'), fr('전국 해당 품목 수출', '전국 전체 수출'))); },
      ex: function () {
        var b = D.trade.by[st.reg], t = b.items[0];
        return SN[st.reg] + '의 ' + D.trade.year + '년 수출은 ' + fmt(b.total / 1e6, 1) + '억 달러이고, 1위 품목 ' + t[1] + '(HS ' + t[0] + ')이 ' + fmt(t[4], 1) + '%를 차지합니다. 전국 수출에서 이 품목 비중과 견준 RCA는 <b>' + fmt(t[3], 2) + '</b>입니다.';
      },
      band: function () { var t = D.trade.by[st.reg].items[0]; return { segs: [{ from: 0, to: 1, label: '비교열위', cls: 'b-n1' }, { from: 1, to: 2, label: '비교우위', cls: 'b-p1' }, { from: 2, to: 4, label: '강한 비교우위', cls: 'b-p2' }],
        marks: [{ v: t[3], label: t[1] + ' ' + fmt(t[3], 2) }], cd: 0 }; },
      notes: ['관세청 시도별 수출은 수출 신고 기준 시도라 본사 소재지 등에 따라 실제 생산지와 다를 수 있습니다.', '품목(HS) 분류라 산업분류(KSIC)와 바로 맞지 않으므로 업종과 견줄 때는 연계표를 거칩니다.', '수출 금액이 작은 품목은 값이 크게 튀므로 금액과 함께 봅니다.'],
      viz: { title: '수출 상위 12개 품목의 RCA', ctl: ['reg'], draw: function (box) {
        var b = D.trade.by[st.reg];
        bars3d(box, b.items.map(function (t, i) { return { label: t[1], v: t[3], hi: t[3] >= 1 ? 'a' : '', tip: { title: 'HS ' + t[0] + ' ' + t[1], rows: [['수출', fmt(t[2] / 1000, 0) + '백만 달러'], ['지역 수출 중', fmt(t[4], 1) + '%'], ['RCA', fmt(t[3], 2)]] } }; }),
          { base: 1, fmt: function (v) { return fmt(v, 2); }, td: 1, maxLabel: 130, name: 'RCA' });
        var n = b.items.filter(function (t) { return t[3] >= 1; }).length;
        return SN[st.reg] + ' 수출 상위 12개 품목 중 ' + n + '개가 비교우위(1 이상)입니다. 막대는 1에서 시작하며, 위에서부터 수출액 순입니다.';
      }, src: function () { return '자료: 관세청 「시도별 품목별 수출입실적」 ' + D.trade.year + '년(HS 2단위), 공공데이터포털. 전국은 17개 시도 합계.'; } } },

    { id: 'entropy', cat: 'spec', abbr: 'H', name: '산업다양성 지수', q: '일자리가 여러 업종에 고르게 나뉘어 있는가',
      head: function () { return [fmt(entropy(st.reg).rel, 3), SN[st.reg] + ' 상대 엔트로피']; },
      def: '지역 일자리가 여러 업종에 얼마나 고르게 나뉘어 있는지를 엔트로피로 잽니다. 한 업종에 쏠릴수록 0에 가깝고, 모든 업종에 똑같이 나뉘면 가장 커집니다. 이 사이트는 업종 수의 로그로 나눠 0~1 사이 값(상대 엔트로피)으로 보여 줍니다.',
      fx: function () { return fx('H', '<span>−</span><span class="sig">Σ</span><span>p<sub>i</sub> × ln p<sub>i</sub></span>') + fx('상대 엔트로피', fr('H', 'ln(업종 수)')) + '<p class="fxnote">p<sub>i</sub>: 업종 i의 종사자 비중(대분류 19개 업종)</p>'; },
      ex: function () { var e = entropy(st.reg), n = entropy('00'); return SN[st.reg] + ': H = ' + fmt(e.H, 3) + ', ln(' + e.n + ') = ' + fmt(Math.log(e.n), 3) + ' → 상대 엔트로피 <b>' + fmt(e.rel, 3) + '</b> (전국 ' + fmt(n.rel, 3) + ')'; },
      notes: ['업종을 얼마나 잘게 나누느냐(대분류·중분류)에 따라 값이 달라집니다.', '다양성이 높다고 늘 좋은 것은 아닙니다. 특화(입지계수)와 다양성은 함께 봐야 하는 두 축입니다.', '다양성이 높을수록 특정 업종의 위기에 지역 전체 고용이 덜 흔들립니다.'],
      viz: { title: '업종 구성(대분류)과 17개 시도 다양성', ctl: ['reg'], draw: function (box) {
        function parts(sc) { var s = daeShares(sc), ks = DAE.slice().sort(function (a, b) { return s[b] - s[a]; }); var top = ks.slice(0, 6); return { top: top, s: s }; }
        var p = parts(st.reg), order = p.top, rest = function (sc) { var s = daeShares(sc); return 1 - order.reduce(function (a, c) { return a + s[c]; }, 0); };
        stack(box, [st.reg, '00'].map(function (sc) { var s = daeShares(sc); return { label: SN[sc], parts: order.map(function (c, i) { return { label: DN[c], v: s[c], cls: 'g-' + (i + 1) }; }).concat([{ label: '기타', v: rest(sc), cls: 'm-m' }]) }; }), { aria: '업종 구성' });
        var b2 = el('div', 'chart'); box.parentNode.appendChild(b2);
        var rows = SC.map(function (sc) { return { sc: sc, v: entropy(sc).rel }; }).sort(function (a, b) { return b.v - a.v; });
        bars3d(b2, rows.map(function (r) { return regRow(r); }), { min: 0.6, base: 0.6, fmt: function (v) { return fmt(v, 3); }, td: 2, name: '상대 엔트로피', refs: [{ v: entropy('00').rel, label: '전국 ' + fmt(entropy('00').rel, 3) }] });
        return SN[st.reg] + '의 산업다양성은 17개 시도 중 ' + rankOf(rows, st.reg) + '위입니다. 아래 막대는 0.6에서 시작합니다.';
      }, src: SRC_EST } },

    { id: 'krugman', cat: 'spec', abbr: 'KSI', name: '크루그만 특화지수', q: '지역 산업 구성이 전국과 얼마나 다른가',
      head: function () { return [fmt(krug(st.reg), 3), SN[st.reg] + ' (0~2)']; },
      def: '지역의 산업 구성이 전국 구성과 얼마나 다른지를 한 수로 나타냅니다. 업종별 비중 차이의 절댓값을 모두 더하며, 0이면 전국과 똑같은 구성이고 2에 가까울수록 전혀 다른 구성입니다.',
      fx: function () { return fx('KSI', '<span class="sig">Σ</span><span>| 지역 업종 비중 − 전국 업종 비중 |</span>'); },
      ex: function () {
        var a = daeShares(st.reg), b = daeShares('00'), d = DAE.map(function (c) { return { c: c, d: a[c] - b[c] }; }).sort(function (x, y) { return Math.abs(y.d) - Math.abs(x.d); }).slice(0, 3);
        return josa(SN[st.reg], '은', '는') + ' ' + d.map(function (x) { return DN[x.c] + ' ' + pp(x.d, 1); }).join(', ') + ' 순으로 전국과 다르고, 19개 업종 차이를 모두 더한 값은 <b>' + fmt(krug(st.reg), 3) + '</b>입니다.';
      },
      notes: ['구성이 ‘다르다’는 크기만 알려 주므로, 어느 업종 때문에 다른지는 업종별 차이를 함께 봅니다.', '업종 분류 단계에 따라 값이 달라집니다(여기서는 대분류 19개).'],
      viz: { title: '업종별 비중 차이(지역 − 전국)', ctl: ['reg'], draw: function (box) {
        var a = daeShares(st.reg), b = daeShares('00');
        var rows = DAE.map(function (c) { return { label: DN[c], v: (a[c] - b[c]) * 100 }; }).sort(function (x, y) { return y.v - x.v; });
        bars3d(box, rows, { sign: true, fmt: function (v) { return sg(v, 1) + '%p'; }, td: 0, tick: function (t) { return sg(t, 0); }, rowH: 19, maxLabel: 120, name: '비중 차이' });
        var all = SC.map(function (sc) { return { sc: sc, v: krug(sc) }; }).sort(function (x, y) { return y.v - x.v; });
        return SN[st.reg] + '의 특화지수는 ' + fmt(krug(st.reg), 3) + '로 17개 시도 중 ' + rankOf(all, st.reg) + '번째로 전국과 구성이 다릅니다.';
      }, src: SRC_EST } },

    /* ── 성장성 ── */
    { id: 'cagr', cat: 'grow', abbr: 'CAGR', name: '연평균 증가율', q: '해마다 평균 몇 %씩 커졌는가',
      head: function () { return [pct(cg(st.ind, st.reg), 2), SN[st.reg] + ' ' + iname(st.ind) + ' ' + YRS[0] + '~' + YRS[YI]]; },
      def: '시작 연도부터 마지막 연도까지 해마다 같은 비율로 늘었다고 볼 때의 연간 증가율입니다. 기간이 다른 업종이나 지역도 같은 잣대로 비교할 수 있습니다. 전체 증가율을 연수로 나눈 단순 평균과는 다릅니다.',
      fx: function () { return fx('CAGR', '<span class="paren">(</span>' + fr('마지막 연도 값', '시작 연도 값') + '<span class="paren">)</span><sup>1 ÷ 경과 연수</sup><i>−</i><span>1</span>'); },
      ex: function () {
        var v0 = E(st.ind, st.reg, 0), v1 = E(st.ind, st.reg), c = cg(st.ind, st.reg), tot = v1 / v0 - 1;
        return fx('CAGR', '<span class="paren">(</span>' + fr(num(v1), num(v0)) + '<span class="paren">)</span><sup>1/' + NY + '</sup><i>−</i><span>1</span><i>=</i><span class="fxr">' + pct(c, 2) + '</span>') +
          '<p class="fxnote">' + YRS[0] + '~' + YRS[YI] + '년 ' + NY + '년 동안 ' + sg(tot * 100, 1) + '% 변했습니다. 이를 ' + NY + '로 나눈 단순 평균은 ' + sg(tot * 100 / NY, 3) + '%, 복리로 계산한 CAGR은 ' + sg(c * 100, 3) + '%입니다. 변화가 클수록 두 값의 차이가 커집니다(20년간 100% 늘면 단순 평균 5.0%, CAGR 3.5%).</p>';
      },
      notes: ['경과 연수는 자료 개수가 아니라 연도 차이입니다(' + '마지막 연도 − 시작 연도).', '중간 연도의 오르내림은 반영하지 않으므로 연도별 추이와 함께 봅니다.', '시작 값이 0이거나 비공개이면 계산하지 않습니다.', '분석 화면에서 시작·끝 연도를 바꿔 기간별로 다시 계산할 수 있습니다.'],
      viz: { title: '종사자 추이(시작 연도 = 100)', ctl: ['reg', 'ind'], draw: function (box) {
        function idx(sc) { var b = E(st.ind, sc, 0); return YRS.map(function (y, i) { var v = E(st.ind, sc, i); return v == null || !b ? null : v / b * 100; }); }
        var c = cg(st.ind, st.reg), path = YRS.map(function (y, i) { return 100 * Math.pow(1 + c, y - YRS[0]); });
        lines(box, [{ name: SN[st.reg], vals: idx(st.reg), cls: 'a' }, { name: '전국', vals: idx('00'), cls: 'b' }, { name: 'CAGR 경로', vals: path, cls: 'a', dash: true }], { td: 0, aria: '종사자 지수 추이' });
        return SN[st.reg] + ' ' + iname(st.ind) + '의 연평균 증가율은 ' + pct(c, 2) + ', 전국은 ' + pct(cg(st.ind, '00'), 2) + '입니다. 점선(CAGR 경로)은 해마다 같은 비율로 늘었다고 볼 때의 경로입니다.';
      }, src: SRC_EST } },

    { id: 'gap', cat: 'grow', abbr: '%p', name: '성장격차', q: '같은 업종의 전국보다 빨리 크는가',
      head: function () { var g = cg(st.ind, st.reg) - cg(st.ind, '00'); return [pp(g), SN[st.reg] + ' ' + iname(st.ind)]; },
      def: '지역의 연평균 증가율에서 같은 업종의 전국 연평균 증가율을 뺀 값(%p)입니다. 0보다 크면 그 업종이 지역에서 전국보다 빠르게 크고 있다는 뜻입니다. 입지계수와 짝을 지어 포트폴리오 매트릭스의 세로축으로 씁니다.',
      fx: function () { return fx('성장격차', '<span>지역 CAGR</span><i>−</i><span>전국 CAGR</span>'); },
      ex: function () { var a = cg(st.ind, st.reg), b = cg(st.ind, '00'); return fx('성장격차', '<span class="fxn">' + pct(a, 2) + '</span><i>−</i><span class="fxn">' + pct(b, 2) + '</span><i>=</i><span class="fxr">' + pp(a - b) + '</span>') + '<p class="fxnote">' + SN[st.reg] + ' ' + iname(st.ind) + ', ' + YRS[0] + '~' + YRS[YI] + '년 종사자</p>'; },
      notes: ['업종이 전국적으로 줄고 있어도 지역에서 덜 줄면 격차는 +가 됩니다.', '기간이 짧으면 한 해의 큰 변동(공장 신·증설, 폐쇄)에 크게 좌우됩니다.'],
      viz: { title: '17개 시도 성장격차', ctl: ['reg', 'ind'], draw: function (box) {
        var n = cg(st.ind, '00'), rows = SC.map(function (sc) { var a = cg(st.ind, sc); return { sc: sc, v: a == null ? null : (a - n) * 100 }; }).filter(function (r) { return r.v != null; }).sort(function (a, b) { return b.v - a.v; });
        bars3d(box, rows.map(function (r) { return { label: SN[r.sc], v: r.v, hi: hiOf(r.sc) }; }), { sign: true, fmt: function (v) { return sg(v, 2) + '%p'; }, tick: function (t) { return sg(t, 1); }, valW: 70, name: '성장격차' });
        return '전국 ' + iname(st.ind) + ' 연평균 증가율 ' + pct(n, 2) + '를 0으로 놓고 본 시도별 차이입니다.';
      }, src: SRC_EST } },

    { id: 'shift', cat: 'grow', abbr: 'SS', name: '변이할당분석', q: '늘어난 일자리는 지역의 실력 때문인가',
      head: function () { var s = shift(st.reg); return [sg(s.tot.rs), SN[st.reg] + ' 제조업 지역할당효과(명) · 제조업 중분류 ' + s.rows.length + '개 합 기준']; },
      def: '지역 산업의 종사자 증감을 세 몫으로 나눕니다. 나라 전체가 커진 몫(국가성장효과), 성장 업종을 많이 가진 덕분인 몫(산업구조효과), 같은 업종의 전국보다 잘하거나 못한 몫(지역할당효과)입니다. 세 효과를 더하면 실제 증감과 같습니다.',
      fx: function () {
        return '<div class="fxs">' + fx('국가성장효과', '<span>e<sub>0</sub></span><i>×</i><span>G</span>') + fx('산업구조효과', '<span>e<sub>0</sub></span><i>×</i><span>(g<sub>i</sub> − G)</span>') + fx('지역할당효과', '<span>e<sub>0</sub></span><i>×</i><span>(r<sub>i</sub> − g<sub>i</sub>)</span>') + '</div>' +
          '<p class="fxnote">e<sub>0</sub> 기준연도 지역 업종 종사자 · G 전국 전 산업 증가율 · g<sub>i</sub> 전국 해당 업종 증가율 · r<sub>i</sub> 지역 해당 업종 증가율</p>';
      },
      ex: function () {
        var o = shiftOne('C', st.reg), s = shift(st.reg), t = s.tot;
        return SN[st.reg] + ' 제조업 ' + YRS[0] + '년 ' + fmt(t.e0) + '명 → ' + YRS[YI] + '년 ' + fmt(t.e1) + '명, ' + sg(t.e1 - t.e0) + '명 = 국가성장 ' + sg(t.ns) + ' + 산업구조 ' + sg(t.im) + ' + 지역할당 <b>' + sg(t.rs) + '</b> (제조업 중분류 ' + s.rows.length + '개 합 기준, 전국 전 산업 증가율 G = ' + pct(t.e0 ? t.ns / t.e0 : o.G, 2) + ')' +
          '<p class="fxnote">분석 화면의 대분류 기준 값(' + sg(o.rs) + '명)과 다른 것은 업종을 잘게 나눌수록 산업구조효과가 ' + (t.im >= o.im ? '커지기' : '작아지기') + ' 때문입니다(대분류 기준 산업구조 ' + sg(o.im) + '명, 중분류 합 ' + sg(t.im) + '명). 분석 화면에서 업종을 ‘전체 산업’으로 두면 대분류 기준 값이, ‘제조업’으로 두면 중분류 합이 나옵니다.</p>';
      },
      notes: ['지역할당효과는 통계적 분해값으로, 특정 정책의 인과효과를 뜻하지는 않습니다.', '업종을 어느 단계로 나눠 계산하느냐에 따라 산업구조효과와 지역할당효과의 몫이 달라지므로, 분류 단계를 함께 적습니다.', '기준연도와 마지막 연도를 바꾸면 결과가 달라지므로 기간을 함께 적습니다.'],
      viz: { title: '제조업 종사자 증감 분해', ctl: ['reg'], draw: function (box) {
        var s = shift(st.reg), o = shiftOne('C', st.reg);
        var t = s.tot;
        waterfall(box, [{ label: YRS[0] + '년\n종사자', v: t.e0, kind: 'total' }, { label: '국가성장\n효과', v: t.ns }, { label: '산업구조\n효과', v: t.im }, { label: '지역할당\n효과', v: t.rs }, { label: YRS[YI] + '년\n종사자', v: t.e1, kind: 'total' }], { aria: '변이할당분석 폭포 그래프(제조업 중분류 합 기준)' });
        var b2 = el('div', 'chart'); box.parentNode.appendChild(b2);
        var rows = s.rows.slice().sort(function (a, b) { return b.rs - a.rs; }), pick = rows.slice(0, 5).concat(rows.slice(-5));
        bars3d(b2, pick.map(function (r) { return { label: SHORT[r.c], v: r.rs, tip: { title: r.c.slice(1) + ' ' + SHORT[r.c], rows: [['지역할당', sg(r.rs) + '명'], ['산업구조', sg(r.im) + '명'], ['국가성장', sg(r.ns) + '명'], ['실제 증감', sg(r.e1 - r.e0) + '명']] } }; }),
          { sign: true, fmt: function (v) { return sg(v) + '명'; }, tick: function (t) { return sg(t); }, valW: 70, rowH: 20, maxLabel: 140, name: '지역할당효과' });
        return '위: 제조업 중분류 ' + s.rows.length + '개로 나눠 계산해 더한 분해(물결 표시는 세로축 아래쪽을 줄여 그렸다는 뜻). 아래: 중분류별 지역할당효과가 가장 큰 5개와 가장 작은 5개 업종.';
      }, src: SRC_EST }, go: ['#analysis/37', '분석 화면에서 기간을 바꿔 변이할당분석 보기'] },

    /* ── 생산성·규모 ── */
    { id: 'prod', cat: 'prod', abbr: '₩/인', name: '노동생산성', q: '한 사람이 얼마나 많은 가치를 만드는가',
      head: function () { var m = mmc(st.reg); return [fmt(m[3] / m[1], 0), SN[st.reg] + ' 제조업 1인당 부가가치(백만 원)']; },
      def: '종사자 한 사람이 1년에 만들어 내는 부가가치입니다. 일자리의 양이 아니라 질을 보여 줍니다. 지역·업종별 부가가치는 광업·제조업조사(종사자 10명 이상)에만 있어 제조업에 한해 계산합니다.',
      fx: function () { return fx('노동생산성', fr('부가가치', '종사자 수')); },
      ex: function () { var m = mmc(st.reg), n = mmc('00'); return fx('노동생산성', fr(num(m[3]) + '<small>백만 원</small>', num(m[1]) + '<small>명</small>') + '<i>=</i><span class="fxr">' + fmt(m[3] / m[1], 1) + '</span><small>백만 원</small>') + '<p class="fxnote">' + SN[st.reg] + ' 제조업 ' + MY() + '년. 전국은 ' + fmt(n[3] / n[1], 1) + '백만 원입니다.</p>'; },
      notes: ['석유정제·화학·철강·반도체처럼 설비가 큰 업종이 많은 지역은 1인당 부가가치가 높게 나옵니다. 업종 구성 차이를 감안합니다.', '명목 금액이라 여러 해를 비교할 때는 물가 변화를 감안합니다.', '종사자 10명 미만 사업체는 빠져 있습니다.'],
      viz: { title: '17개 시도 제조업 1인당 부가가치', ctl: ['reg'], draw: function (box) {
        var rows = prodRows(), n = mmc('00');
        bars3d(box, rows.map(function (r) { return regRow(r); }), { refs: [{ v: n[3] / n[1], label: '전국 ' + fmt(n[3] / n[1], 0) }], fmt: function (v) { return fmt(v, 0); }, name: '백만 원/명' });
        return '단위: 백만 원/명. ' + josa(SN[st.reg], '은', '는') + ' 17개 시도 중 ' + rankOf(rows, st.reg) + '위입니다.';
      }, src: SRC_MMC } },

    { id: 'varatio', cat: 'prod', abbr: 'VA%', name: '부가가치율', q: '만든 물건값 가운데 얼마가 새로 더한 가치인가',
      head: function () { var m = mmc(st.reg); return [pct(m[3] / m[2]), SN[st.reg] + ' 제조업']; },
      def: '출하액 가운데 부가가치가 차지하는 비율입니다. 원재료·부품을 사 와서 조립하는 비중이 클수록 낮고, 기술·설계로 값을 더하는 비중이 클수록 높습니다.',
      fx: function () { return fx('부가가치율', fr('부가가치', '출하액') + '<i>×</i><span>100</span>'); },
      ex: function () { var m = mmc(st.reg), n = mmc('00'); return fx('부가가치율', fr(num(m[3]), num(m[2])) + '<i>=</i><span class="fxr">' + pct(m[3] / m[2]) + '</span>') + '<p class="fxnote">' + SN[st.reg] + ' 제조업 ' + MY() + '년(백만 원). 전국은 ' + pct(n[3] / n[2]) + '입니다.</p>'; },
      notes: ['업종마다 원래 수준이 달라(조립·가공 단계) 같은 업종끼리 비교하는 것이 정확합니다.', '원자재 가격이 크게 오르면 출하액이 커져 부가가치율이 낮아질 수 있습니다.'],
      viz: { title: '17개 시도 제조업 부가가치율', ctl: ['reg'], draw: function (box) {
        var rows = SC.map(function (sc) { var m = mmc(sc); return { sc: sc, v: m && m[2] ? m[3] / m[2] : null }; }).filter(function (r) { return r.v != null; }).sort(function (a, b) { return b.v - a.v; }), n = mmc('00');
        bars3d(box, rows.map(function (r) { return regRow(r); }), { refs: [{ v: n[3] / n[2], label: '전국 ' + pct(n[3] / n[2]) }], fmt: function (v) { return pct(v, 1); }, tick: function (t) { return pct(t, 0); }, name: '부가가치율' });
        return josa(SN[st.reg], '은', '는') + ' 17개 시도 중 ' + rankOf(rows, st.reg) + '위입니다.';
      }, src: SRC_MMC } },

    { id: 'size', cat: 'prod', abbr: '명/곳', name: '사업체당 종사자', q: '사업체 하나에 평균 몇 명이 일하는가',
      head: function () { return [fmt(E('C', st.reg) / Nn('C', st.reg), 1), SN[st.reg] + ' 제조업(명)']; },
      def: '사업체 하나에 평균 몇 명이 일하는지 보여 주는 규모 지표입니다. 대기업·대형 공장이 많은 지역일수록 크고, 작은 사업체가 많을수록 작습니다.',
      fx: function () { return fx('사업체당 종사자', fr('종사자 수', '사업체 수')); },
      ex: function () { var a = E('C', st.reg), b = Nn('C', st.reg); return fx('사업체당 종사자', fr(num(a), num(b)) + '<i>=</i><span class="fxr">' + fmt(a / b, 1) + '</span><small>명</small>') + '<p class="fxnote">' + SN[st.reg] + ' 제조업 ' + YRS[YI] + '년. 전국은 ' + fmt(E('C', '00') / Nn('C', '00'), 1) + '명입니다.</p>'; },
      notes: ['평균이라 소수의 대형 사업체가 값을 크게 끌어올릴 수 있습니다.', '같은 회사라도 공장·지점마다 따로 한 사업체로 셉니다.'],
      viz: { title: '17개 시도 제조업 사업체당 종사자', ctl: ['reg'], draw: function (box) {
        var rows = SC.map(function (sc) { return { sc: sc, v: E('C', sc) / Nn('C', sc) }; }).sort(function (a, b) { return b.v - a.v; });
        bars3d(box, rows.map(function (r) { return regRow(r); }), { refs: [{ v: E('C', '00') / Nn('C', '00'), label: '전국 ' + fmt(E('C', '00') / Nn('C', '00'), 1) }], fmt: function (v) { return fmt(v, 1); }, name: '명/곳' });
        return josa(SN[st.reg], '은', '는') + ' 17개 시도 중 ' + rankOf(rows, st.reg) + '위입니다.';
      }, src: SRC_EST } },

    /* ── 산업연관 ── */
    { id: 'iotable', cat: 'io', abbr: 'A', name: '산업연관표와 투입계수', q: '산업끼리 무엇을 얼마나 사고파는가',
      head: function () { return ['a_ij', '1원어치 생산에 드는 재료']; },
      def: '산업연관표는 한 해 동안 산업끼리 주고받은 재화와 서비스를 한 장의 표로 정리한 것입니다. 한국은행이 전국 산업연관표와 17개 시도의 지역산업연관표를 작성합니다. 표의 각 열을 그 산업의 총산출로 나누면, 그 산업이 1원어치를 만들 때 다른 산업에서 사 오는 몫인 투입계수가 됩니다.',
      fx: function () { return fx('a<sub>ij</sub>', fr('j 산업이 i 산업에서 사 온 중간재', 'j 산업 총산출')); },
      ex: function () { return '가상 산업 A가 1,000억 원어치를 만들며 산업 A 제품 100억 원, 산업 B 제품 200억 원을 사 왔다면 산업 A 열의 투입계수는 0.10과 0.20입니다. 나머지 0.70은 임금·이윤 같은 부가가치(와 수입)입니다.'; },
      notes: ['투입계수는 표가 작성된 해의 생산 기술을 전제로 합니다.', '지역산업연관표는 몇 년 간격으로 작성되므로 기준연도를 함께 적습니다.', HYPO],
      viz: { title: '두 산업 경제의 거래표와 투입계수(가상)', draw: function (box) {
        var z = [[100, 12], [200, 150]], X = [1000, 600];
        var h = '<div class="iot"><table class="mini"><thead><tr><th>사는 쪽 → / 파는 쪽 ↓</th><th class="num">산업 A</th><th class="num">산업 B</th><th class="num">최종수요</th><th class="num">총산출</th></tr></thead><tbody>' +
          '<tr><td>산업 A</td><td class="num">100</td><td class="num">12</td><td class="num">888</td><td class="num">1,000</td></tr>' +
          '<tr><td>산업 B</td><td class="num">200</td><td class="num">150</td><td class="num">250</td><td class="num">600</td></tr>' +
          '<tr><td>부가가치</td><td class="num">700</td><td class="num">438</td><td></td><td></td></tr>' +
          '<tr><td>총투입</td><td class="num">1,000</td><td class="num">600</td><td></td><td></td></tr></tbody></table>' +
          '<div class="iot-arrow">각 열 ÷ 총산출</div>' +
          '<table class="mini"><thead><tr><th>투입계수 A</th><th class="num">산업 A</th><th class="num">산업 B</th></tr></thead><tbody>' +
          '<tr><td>산업 A</td><td class="num hl">' + fmt(z[0][0] / X[0], 2) + '</td><td class="num hl">' + fmt(z[0][1] / X[1], 2) + '</td></tr>' +
          '<tr><td>산업 B</td><td class="num hl">' + fmt(z[1][0] / X[0], 2) + '</td><td class="num hl">' + fmt(z[1][1] / X[1], 2) + '</td></tr></tbody></table></div>';
        box.insertAdjacentHTML('beforeend', h);
        return '단위: 억 원(가상). 열은 사는 쪽(투입), 행은 파는 쪽(산출)입니다.';
      }, src: function () { return HYPO; } } },

    { id: 'outmult', cat: 'io', abbr: '(I−A)⁻¹', name: '생산유발계수', q: '수요가 1원 늘면 생산은 모두 얼마 늘어나는가',
      head: function () { return [fmt(L[0][0] + L[1][0], 3), '산업 A(가상 예시)']; },
      def: '어떤 산업의 최종수요가 1원 늘 때 모든 산업에서 직간접으로 늘어나는 생산의 합입니다. 재료를 만들기 위한 재료, 다시 그 재료의 재료로 이어지는 연쇄를 레온티에프 역행렬 한 번으로 계산합니다.',
      fx: function () { return fx('생산유발계수', '<span>(I − A)<sup>−1</sup>의 열 합계</span>') + '<p class="fxnote">(I − A)<sup>−1</sup> = I + A + A² + A³ + … (최초 수요 + 1차 + 2차 + … 재료 구매)</p>'; },
      ex: function () { return '산업 A 수요가 1억 원 늘면 산업 A ' + fmt(L[0][0], 3) + '억 원, 산업 B ' + fmt(L[1][0], 3) + '억 원, 경제 전체에서 <b>' + fmt(L[0][0] + L[1][0], 3) + '억 원</b>의 생산이 일어납니다.'; },
      notes: ['지역 안의 유발효과는 다른 지역·해외에서 사 오는 몫이 빠져 전국표로 계산한 값보다 작게 나옵니다.', '유발계수는 수요가 ‘새로’ 생길 때의 효과입니다. 기존 생산이 다른 지역에서 옮겨 온 경우에는 그대로 더하면 과대평가됩니다.', HYPO],
      viz: { title: '단계별로 쌓이는 생산(산업 A 수요 1억 원, 가상)', draw: function (box) {
        var f = [1, 0], st2 = [], tot = 0;
        for (var k = 0; k < 4; k++) { var s = f[0] + f[1]; st2.push(s); tot += s; f = [A[0][0] * f[0] + A[0][1] * f[1], A[1][0] * f[0] + A[1][1] * f[1]]; }
        var rest = (L[0][0] + L[1][0]) - tot; st2.push(rest);
        var names = ['최초 수요', '1차 재료', '2차', '3차', '이후'];
        stack(box, [{ label: '합계', parts: st2.map(function (v, i) { return { label: names[i] + ' ' + fmt(v, 3), v: v, cls: 'g-' + (i + 1) }; }) }], { aria: '단계별 생산유발' });
        box.insertAdjacentHTML('beforeend', '<table class="mini"><thead><tr><th>레온티에프 역행렬</th><th class="num">산업 A 수요 1원</th><th class="num">산업 B 수요 1원</th></tr></thead><tbody>' +
          '<tr><td>산업 A 생산</td><td class="num">' + fmt(L[0][0], 3) + '</td><td class="num">' + fmt(L[0][1], 3) + '</td></tr>' +
          '<tr><td>산업 B 생산</td><td class="num">' + fmt(L[1][0], 3) + '</td><td class="num">' + fmt(L[1][1], 3) + '</td></tr>' +
          '<tr><td><b>생산유발계수(열 합계)</b></td><td class="num"><b>' + fmt(L[0][0] + L[1][0], 3) + '</b></td><td class="num"><b>' + fmt(L[0][1] + L[1][1], 3) + '</b></td></tr></tbody></table>');
        return '단계마다 앞 단계의 재료 구매가 다시 재료 구매를 부르며 작아지고, 그 합이 역행렬의 열 합계와 같아집니다.';
      }, src: function () { return HYPO; } } },

    { id: 'vamult', cat: 'io', abbr: 'VA×', name: '부가가치유발계수', q: '수요 1원이 경제에 남기는 소득은 얼마인가',
      head: function () { return [fmt(0.55 * L[0][0] + 0.73 * L[1][0], 3), '수입이 있는 경우(가상)']; },
      def: '최종수요 1원이 경제 전체에 만들어 내는 부가가치(임금, 영업잉여 등)의 크기입니다. 산업별 부가가치율에 레온티에프 역행렬을 곱해 구합니다. 생산유발계수가 커도 이 값이 작으면 재료를 지역이나 나라 밖에서 많이 사 오는 구조입니다.',
      fx: function () { return fx('부가가치유발계수', '<span>부가가치율 행벡터</span><i>×</i><span>(I − A)<sup>−1</sup></span>'); },
      ex: function () { var c = 0.70 * L[0][0] + 0.73 * L[1][0], m = 0.55 * L[0][0] + 0.73 * L[1][0]; return '수입이 전혀 없다면 산업 A 수요 1원의 부가가치는 0.70×' + fmt(L[0][0], 3) + ' + 0.73×' + fmt(L[1][0], 3) + ' = ' + fmt(c, 3) + '으로 1이 됩니다. 산업 A가 원재료의 0.15를 수입한다면 부가가치율이 0.55로 낮아져 <b>' + fmt(m, 3) + '</b>로 줄어듭니다.'; },
      notes: ['수입·다른 지역 구매가 클수록 1보다 작아집니다. 지역 안에 공급망이 얼마나 갖춰졌는지 가늠하는 값입니다.', HYPO],
      viz: { title: '수입이 있을 때와 없을 때(산업 A 수요 1원, 가상)', draw: function (box) {
        bars3d(box, [{ label: '수입 없음', v: 0.70 * L[0][0] + 0.73 * L[1][0], hi: 'b' }, { label: '원재료 15% 수입', v: 0.55 * L[0][0] + 0.73 * L[1][0], hi: 'a' }], { fmt: function (v) { return fmt(v, 3); }, td: 1, rowH: 34, max: 1, name: '부가가치유발계수' });
        return '같은 생산 구조라도 재료를 밖에서 사 오면 지역에 남는 소득이 줄어듭니다.';
      }, src: function () { return HYPO; } } },

    { id: 'empmult', cat: 'io', abbr: '명/10억', name: '취업·고용유발계수', q: '수요 10억 원이 일자리를 몇 개 만드는가',
      head: function () { return [fmt(2.0 * L[0][0] + 1.2 * L[1][0], 2), '산업 A 10억 원당 명(가상)']; },
      def: '최종수요 10억 원이 늘 때 경제 전체에서 직간접으로 생기는 일자리 수입니다. 산출액 10억 원당 취업자 수인 취업계수에 레온티에프 역행렬을 곱해 구합니다. 취업유발계수는 자영업자와 무급가족종사자를 포함하고, 고용유발계수는 임금근로자만 셉니다.',
      fx: function () { return fx('취업유발계수', '<span>취업계수 행벡터</span><i>×</i><span>(I − A)<sup>−1</sup></span>'); },
      ex: function () { var d = 2.0, t = 2.0 * L[0][0] + 1.2 * L[1][0]; return '취업계수가 산업 A 2.0명, 산업 B 1.2명(10억 원당)이라면 산업 A 수요 10억 원의 취업유발은 2.0×' + fmt(L[0][0], 3) + ' + 1.2×' + fmt(L[1][0], 3) + ' = <b>' + fmt(t, 2) + '명</b>입니다. 그중 ' + fmt(d, 1) + '명은 산업 A 공장의 직접 효과, 나머지 ' + fmt(t - d, 2) + '명은 부품·산업 B으로 번진 간접 효과입니다.'; },
      notes: ['일자리 정책의 근거로 가장 많이 인용되는 값입니다. 취업(자영업 포함)인지 고용(임금근로자)인지 구분해 적습니다.', '자동화가 빠른 업종은 표 작성 이후 계수가 실제보다 크게 남아 있을 수 있습니다.', HYPO],
      viz: { title: '직접 효과와 간접 효과(산업 A 수요 10억 원, 가상)', draw: function (box) {
        var t = 2.0 * L[0][0] + 1.2 * L[1][0];
        stack(box, [{ label: '산업 A', parts: [{ label: '직접 2.00명', v: 2.0, cls: 'm-a' }, { label: '간접 ' + fmt(t - 2.0, 2) + '명', v: t - 2.0, cls: 'm-b' }] }], { aria: '직접·간접 취업유발' });
        return '직접 효과는 그 산업 자체, 간접 효과는 재료를 대는 산업에서 생기는 일자리입니다.';
      }, src: function () { return HYPO; } } },

    { id: 'link', cat: 'io', abbr: 'BL·FL', name: '영향력계수와 감응도계수', q: '끌어올리는 산업인가, 끌려 올라가는 산업인가',
      head: function () { var c = L[0][0] + L[1][0], s = L[0][1] + L[1][1], m = (c + s) / 2; return [fmt(c / m, 2), '산업 A 영향력계수(가상)']; },
      def: '영향력계수는 그 산업이 커질 때 다른 산업을 얼마나 끌어올리는지(후방연쇄효과), 감응도계수는 다른 산업이 커질 때 그 산업이 얼마나 함께 커지는지(전방연쇄효과)를 보여 줍니다. 두 값 모두 1보다 크면 다른 산업과 강하게 얽힌 핵심 산업입니다.',
      fx: function () { return fx('영향력계수', fr('해당 산업 역행렬 열 합계', '전 산업 열 합계 평균')) + fx('감응도계수', fr('해당 산업 역행렬 행 합계', '전 산업 행 합계 평균')); },
      ex: function () { var c = [L[0][0] + L[1][0], L[0][1] + L[1][1]], r = [L[0][0] + L[0][1], L[1][0] + L[1][1]], m = (c[0] + c[1]) / 2; return '열 합계 평균 ' + fmt(m, 3) + '으로 나누면 산업 A 영향력계수 ' + fmt(c[0] / m, 3) + ', 산업 B ' + fmt(c[1] / m, 3) + '. 행 합계로 나누면 산업 A 감응도계수 ' + fmt(r[0] / m, 3) + ', 산업 B <b>' + fmt(r[1] / m, 3) + '</b>입니다.'; },
      notes: ['두 계수가 모두 1보다 큰 산업은 투자 효과가 넓게 번지는 핵심 연관 산업으로 봅니다.', '시도표로 계산하면 지역 안 연관만 반영되어 전국표와 순위가 달라질 수 있습니다.', HYPO],
      viz: { title: '두 계수로 나눈 네 칸(가상)', draw: function (box) {
        var c = [L[0][0] + L[1][0], L[0][1] + L[1][1]], r = [L[0][0] + L[0][1], L[1][0] + L[1][1]], m = (c[0] + c[1]) / 2;
        var w = Math.max(300, Math.round(box.clientWidth || 500)), h = 250, l = 40, rr = 14, top = 14, bot = 32, svg = svgIn(box, w, h, '영향력·감응도');
        function X(v) { return l + (v - 0.7) / 0.6 * (w - l - rr); } function Y(v) { return top + (1.3 - v) / 0.6 * (h - top - bot); }
        [['핵심 연관', w - rr - 6, top + 14, 'end'], ['전방 연관', l + 6, top + 14, 'start'], ['독립', l + 6, h - bot - 8, 'start'], ['후방 연관', w - rr - 6, h - bot - 8, 'end']].forEach(function (q) { T(svg, q[1], q[2], q[0], 'quad', q[3]); });
        S('line', { x1: X(1), x2: X(1), y1: top, y2: h - bot, 'class': 'ref' }, svg); S('line', { x1: l, x2: w - rr, y1: Y(1), y2: Y(1), 'class': 'ref' }, svg);
        [0.8, 1, 1.2].forEach(function (t) { T(svg, X(t), h - bot + 16, fmt(t, 1), '', 'middle'); T(svg, l - 6, Y(t) + 4, fmt(t, 1), '', 'end'); });
        T(svg, (l + w) / 2, h - 2, '영향력계수(후방)', '', 'middle');
        [['산업 A', c[0] / m, r[0] / m, 'm-a'], ['산업 B', c[1] / m, r[1] / m, 'm-b']].forEach(function (p) {
          var g = S('g', { 'class': 'pt', tabindex: 0 }, svg);
          S('circle', { cx: X(p[1]), cy: Y(p[2]), r: 12, 'class': 'bub ' + p[3] }, g); T(g, X(p[1]), Y(p[2]) - 18, p[0], 'strong', 'middle');
          bindTip(box, g, { title: p[0], rows: [['영향력계수', fmt(p[1], 3)], ['감응도계수', fmt(p[2], 3)]] });
        });
        return '가로는 영향력계수, 세로는 감응도계수입니다. 1을 기준으로 네 칸으로 나눕니다.';
      }, src: function () { return HYPO; } } },

    { id: 'regio', cat: 'io', abbr: '지역표', name: '지역산업연관표 쓸 때 유의점', q: '지역 효과는 왜 전국보다 작게 나오는가',
      head: function () { return ['시도', '작성 단위']; },
      def: '지역산업연관표는 시도 단위로 작성되며, 시도 안에서 생산된 재료와 다른 시도·해외에서 들여온 재료를 나눠 기록합니다. 지역 안에 남는 효과만 계산하므로 같은 수요라도 전국표로 계산한 값보다 작게 나옵니다.',
      fx: function () { return fx('a<sub>ij</sub><sup>r</sup>', fr('j 산업이 지역 안 i 산업에서 사 온 중간재', 'j 산업 총산출')) + '<div class="flow"><span class="fl-a">최종수요 1원</span><span class="fl-ar">→</span><span class="fl-b">시도 안에서 산 재료<small>지역 유발효과에 포함</small></span><span class="fl-c">다른 시도에서 산 재료<small>다른 지역으로 새어 나감</small></span><span class="fl-c">해외에서 산 재료<small>수입으로 새어 나감</small></span></div>'; },
      ex: function () { return '부품 공급망이 지역 안에 잘 갖춰진 산업일수록 지역 유발계수가 전국 유발계수에 가까워집니다. 그래서 같은 업종이라도 지역마다 유발계수가 다릅니다.'; },
      notes: ['시군구 분석에는 소속 시도의 계수를 씁니다. 시군구별 표는 공식적으로 작성되지 않습니다.', '계수는 표가 작성된 해의 산업 구조를 전제로 하므로, 기술이나 공급망이 크게 바뀐 업종은 해석에 주의합니다.', '지역 안 효과와 다른 지역으로 번지는 효과(지역 간 파급)를 구분해 적습니다.'],
      viz: { title: '산업 B를 다른 지역에서 사 올수록 줄어드는 지역 효과(가상)', draw: function (box) {
        var rows = [0, 0.25, 0.5, 0.75].map(function (k) {
          var Ar = [[A[0][0], A[0][1]], [A[1][0] * (1 - k), A[1][1] * (1 - k)]], Lr = inv2(Ar);
          return { label: k ? '산업 B ' + fmt(k * 100) + '% 외부 구매' : '모두 지역 안에서 구매', v: Lr[0][0] + Lr[1][0], hi: k ? '' : 'b' };
        });
        bars3d(box, rows, { min: 1, base: 1, max: 1.45, fmt: function (v) { return fmt(v, 3); }, td: 1, rowH: 30, maxLabel: 150, name: '산업 A 생산유발계수' });
        return '산업 A 수요 1원이 지역 안에서 일으키는 생산입니다. 같은 기술이라도 산업 B를 밖에서 사 오는 비율이 높을수록 지역에 남는 효과가 줄어듭니다. 막대는 1(최초 수요)에서 시작합니다.';
      }, src: function () { return '참고: 한국은행 「지역산업연관표」(경제통계시스템).'; } } },

    /* ── 종합평가 ── */
    { id: 'z', cat: 'eval', abbr: 'Z', name: 'Z점수와 가중합산', q: '단위가 다른 지표를 어떻게 한데 묶는가',
      head: function () { var z = zRows().filter(function (r) { return r.sc === st.reg; })[0]; return [sg(z.z, 2), SN[st.reg] + ' 제조업 종합(같은 가중치)']; },
      def: '입지계수(2.0)와 증가율(3.5%)처럼 단위가 다른 지표는 그대로 더할 수 없으므로, 평균에서 표준편차 몇 개만큼 떨어져 있는지로 바꾼 뒤 더합니다. 0이 평균이고 +1이면 평균보다 표준편차 하나만큼 높습니다.',
      fx: function () { return fx('Z', fr('해당 값 − 평균', '표준편차')) + fx('종합점수', '<span class="sig">Σ</span><span>(지표 가중치 × Z)</span>'); },
      ex: function () {
        var rows = zRows(), r = rows.filter(function (x) { return x.sc === st.reg; })[0];
        return SN[st.reg] + ' 제조업: 입지계수 ' + fmt(r.lq, 2) + '(Z ' + sg(r.zlq, 2) + '), 연평균 증가율 ' + pct(r.cg, 2) + '(Z ' + sg(r.zcg, 2) + '), 1인당 부가가치 ' + fmt(r.pr, 0) + '백만 원(Z ' + sg(r.zpr, 2) + ') → 같은 가중치(각 1/3)로 더한 종합 <b>' + sg(r.z, 2) + '</b>';
      },
      notes: ['평균·표준편차를 어느 집단(17개 시도, 시군구)으로 잡느냐에 따라 값이 달라집니다.', '가중치는 AHP 같은 방법으로 정하고 근거를 함께 밝힙니다. 여기서는 설명을 위해 같은 가중치를 썼습니다.', '극단값이 있으면 순위 점수를 함께 봅니다.'],
      viz: { title: '17개 시도 제조업 종합점수(같은 가중치)', ctl: ['reg'], draw: function (box) {
        var rows = zRows().slice().sort(function (a, b) { return b.z - a.z; });
        bars3d(box, rows.map(function (r) { return { label: SN[r.sc], v: r.z, hi: hiOf(r.sc), tip: { title: SN[r.sc], rows: [['입지계수 Z', sg(r.zlq, 2)], ['증가율 Z', sg(r.zcg, 2)], ['생산성 Z', sg(r.zpr, 2)], ['종합', sg(r.z, 2)]] } }; }),
          { sign: true, fmt: function (v) { return sg(v, 2); }, tick: function (t) { return sg(t, 1); }, name: '종합 Z' });
        return '세 지표: 입지계수(' + YRS[YI] + '), 종사자 연평균 증가율(' + YRS[0] + '~' + YRS[YI] + '), 1인당 부가가치(' + MY() + '). 막대에 올리면 지표별 Z가 보입니다.';
      }, src: function () { return '자료: 국가데이터처 「전국사업체조사」·「광업·제조업조사」, 국가통계포털. 가중치는 설명용(같은 가중치)입니다.'; } } },

    { id: 'ahp', cat: 'eval', abbr: 'AHP', name: '계층화 분석법', q: '여러 기준의 중요도를 어떻게 정하는가',
      head: function () { var a = ahp(); return [fmt(a.CR, 3), '일관성 비율(예시)']; },
      def: '여러 기준의 중요도를 전문가 판단으로 정하는 방법입니다. 기준을 둘씩 짝지어 ‘특화도가 성장성보다 얼마나 중요한가’를 1(같음)부터 9(절대적으로 중요)까지로 묻고, 그 답을 모은 표에서 기준별 가중치를 계산합니다.',
      fx: function () { return fx('가중치', '<span>쌍대비교 행렬의 주 고유벡터</span>') + fx('일관성 비율 CR', fr('(λ<sub>max</sub> − n) ÷ (n − 1)', '무작위 지수 RI')) + '<p class="fxnote">n = 3일 때 RI = 0.58. CR이 0.1 이하인 응답만 씁니다.</p>'; },
      ex: function () { var a = ahp(); return '예시 응답(특화도는 성장성보다 2배, 파급효과보다 3배 중요, 성장성은 파급효과보다 2배 중요)으로 계산하면 가중치는 특화도 ' + pct(a.w[0]) + ', 성장성 ' + pct(a.w[1]) + ', 파급효과 ' + pct(a.w[2]) + '이고, λ<sub>max</sub> = ' + fmt(a.lam, 3) + ', CR = <b>' + fmt(a.CR, 3) + '</b>로 일관성이 있습니다.'; },
      notes: ['응답자가 여럿이면 각자의 행렬을 기하평균으로 합칩니다.', '기준이 많아질수록 비교 횟수가 늘어 응답 부담과 비일관성이 커집니다(기준 n개 → n(n−1)/2번).', '위 응답은 설명용 예시입니다.'],
      viz: { title: '쌍대비교 행렬과 가중치(예시)', draw: function (box) {
        var a = ahp(), nm = ['특화도', '성장성', '파급효과'];
        var h = '<table class="mini ahp"><thead><tr><th></th>' + nm.map(function (n) { return '<th class="num">' + n + '</th>'; }).join('') + '</tr></thead><tbody>' +
          a.M.map(function (row, i) { return '<tr><td>' + nm[i] + '</td>' + row.map(function (v, j) { return '<td class="num' + (i === j ? '' : ' hl') + '">' + (v >= 1 ? fmt(v, 0) : '1/' + fmt(1 / v, 0)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
        box.insertAdjacentHTML('beforeend', h);
        var b2 = el('div', 'chart'); box.appendChild(b2);
        bars3d(b2, nm.map(function (n, i) { return { label: n, v: a.w[i], hi: i === 0 ? 'a' : '' }; }), { fmt: function (v) { return pct(v, 1); }, tick: function (t) { return pct(t, 0); }, rowH: 30, name: '가중치' });
        return '행의 기준이 열의 기준보다 몇 배 중요한지 적은 표입니다(아래 대각선은 역수).';
      }, src: function () { return '설명을 위한 예시 응답입니다.'; } } },

    { id: 'pf', cat: 'eval', abbr: '2×2', name: '포트폴리오 매트릭스', q: '어느 업종을 키우고 어느 업종을 바꿀 것인가',
      head: function () { var n = MID.filter(function (c) { var l = LQ(c, st.reg), a = cg(c, st.reg), b = cg(c, '00'); return l >= 1 && a != null && b != null && a - b >= 0; }).length; return [n + '개', SN[st.reg] + ' 선도 업종(제조 중분류)']; },
      def: '입지계수(가로)와 성장격차(세로)로 업종을 네 칸에 나눕니다. 특화되고 빨리 크는 ‘선도’, 아직 작지만 빨리 크는 ‘성장유망’, 특화됐지만 성장이 더딘 ‘성숙’, 둘 다 낮은 ‘정체’입니다. 거품 크기는 종사자 수입니다.',
      fx: function () { return '<div class="matrix" role="img" aria-label="입지계수와 성장격차로 나눈 네 가지 업종 유형"><span class="ylab">성장격차 ↑ 전국보다 빠름</span><div class="cell"><b>성장유망</b><span>신규 육성</span></div><div class="cell lead"><b>선도</b><span>집중 육성</span></div><div class="cell"><b>정체</b><span>구조조정 검토</span></div><div class="cell"><b>성숙</b><span>고도화·전환</span></div><span class="xlab">입지계수 1 미만 ← → 1 이상</span></div>'; },
      ex: function () {
        var g = { '선도': [], '성장유망': [], '성숙': [], '정체': [] };
        MID.forEach(function (c) { var l = LQ(c, st.reg), a = cg(c, st.reg), b = cg(c, '00'); if (l == null || a == null || b == null) return; var k = l >= 1 ? (a - b >= 0 ? '선도' : '성숙') : (a - b >= 0 ? '성장유망' : '정체'); g[k].push(SHORT[c]); });
        return SN[st.reg] + ' 제조업 중분류: ' + ['선도', '성장유망', '성숙', '정체'].map(function (k) { return '<b>' + k + '</b> ' + g[k].length + '개' + (g[k].length ? '(' + g[k].slice(0, 4).join(', ') + (g[k].length > 4 ? ' 등' : '') + ')' : ''); }).join(' · ');
      },
      notes: ['칸의 경계(입지계수 1, 격차 0)는 관례적인 기준이며, 경계 가까운 업종은 한 칸으로 단정하지 않습니다.', '종사자가 아주 적은 업종은 값이 크게 흔들리므로 거품 크기를 함께 봅니다.', '분석 화면에서 기간과 지역을 바꿔 같은 그림을 볼 수 있습니다.'],
      viz: { title: '제조업 중분류 포트폴리오', ctl: ['reg'], draw: function (box) {
        var pts = [];
        MID.forEach(function (c) { var l = LQ(c, st.reg), a = cg(c, st.reg), b = cg(c, '00'), e = E(c, st.reg); if (l == null || a == null || b == null || !e) return; pts.push({ label: SHORT[c], x: l, y: (a - b) * 100, s: e }); });
        bubbles(box, pts, { aria: '포트폴리오 매트릭스' });
        return SN[st.reg] + ' · ' + YRS[0] + '~' + YRS[YI] + '년 · 입지계수 5 이상은 오른쪽 끝에 붙여 그렸습니다.';
      }, src: SRC_EST }, go: ['#analysis/37', '분석 화면에서 지역별 포트폴리오 보기'] },

    { id: 'cos', cat: 'eval', abbr: 'cos', name: '산업구조 유사도', q: '우리와 산업 구성이 가장 닮은 경쟁 지역은 어디인가',
      head: function () { var r = cosRows(st.reg)[0]; return [SN[r.sc], josa(SN[st.reg], '과', '와') + ' 가장 닮은 시도(' + fmt(r.v, 3) + ')']; },
      def: '두 지역의 업종별 종사자 비중을 하나의 화살표(벡터)로 보고, 두 화살표가 가리키는 방향이 얼마나 같은지 코사인 값으로 잽니다. 1에 가까울수록 산업 구성이 닮아 같은 업종을 두고 경쟁하거나 협력할 가능성이 큰 지역입니다. 분석 화면의 경쟁 지역 추천에 이 값을 씁니다.',
      fx: function () { return fx('유사도', fr('<span class="sig">Σ</span> a<sub>i</sub> × b<sub>i</sub>', '√(<span class="sig">Σ</span> a<sub>i</sub>²) × √(<span class="sig">Σ</span> b<sub>i</sub>²)')) + '<p class="fxnote">a<sub>i</sub>, b<sub>i</sub>: 두 지역의 업종 i 종사자 비중(제조업은 중분류 25개, 나머지는 대분류)</p>'; },
      ex: function () { var r = cosRows(st.reg); return josa(SN[st.reg], '과', '와') + ' 가장 닮은 시도는 ' + r.slice(0, 3).map(function (x) { return SN[x.sc] + '(' + fmt(x.v, 3) + ')'; }).join(', ') + ' 순이고, 가장 다른 곳은 ' + SN[r[r.length - 1].sc] + '(' + fmt(r[r.length - 1].v, 3) + ')입니다.'; },
      notes: ['규모가 아니라 구성 비율로 비교하므로 큰 지역과 작은 지역도 닮을 수 있습니다.', '업종을 잘게 나눌수록 차이가 잘 드러납니다.', '닮은 지역은 같은 정부사업·투자를 두고 경쟁하는 상대이자 협력 상대가 될 수 있습니다.'],
      viz: { title: '다른 16개 시도와의 유사도', ctl: ['reg'], draw: function (box) {
        var rows = cosRows(st.reg);
        bars3d(box, rows.map(function (r, i) { return { label: SN[r.sc], v: r.v, hi: i < 3 ? 'b' : '' }; }), { min: 0.5, base: 0.5, fmt: function (v) { return fmt(v, 3); }, td: 1, name: '유사도' });
        return '막대는 0.5에서 시작합니다. 파란색은 가장 닮은 세 곳입니다.';
      }, src: SRC_EST }, go: ['#analysis/vs-sido', '광역 비교분석에서 닮은 지역과 견주기'] }
  ];
  var BY = {}; IND.forEach(function (d) { BY[d.id] = d; });

  /* ── 카드 ──────────────────────────────── */
  function headOf(d) { try { return d.head(); } catch (e) { return ['–', '']; } }
  function build() {
    if (built) return; built = true;
    host.textContent = '';
    var intro = el('div', 'ia-intro');
    intro.innerHTML = '<p>카드를 누르면 그 지표의 <b>계산 구조</b>, <b>실제 수치로 한 계산</b>, <b>값 읽는 법</b>, <b>17개 시도 분포</b>, <b>주의할 점</b>이 반 페이지 크기로 펼쳐집니다. 카드의 숫자는 아래에서 고른 지역 기준입니다.</p>';
    var pick = el('label', 'ia-reg'); pick.appendChild(el('span', null, '기준 지역'));
    pick.appendChild(regSelect(function () { if (openId) renderPanel(openId); }));
    var prow = el('div', 'ia-regrow'); prow.appendChild(pick); intro.appendChild(prow);
    var pbox = el('div', 'ia-path'); host.appendChild(pbox); drawPath(pbox);
    host.appendChild(intro);
    host.appendChild(filterBar());
    if (window.GBQ) GBQ.bar(prow, { key: 'ind', apply: function () { refreshCards(); if (openId) renderPanel(openId); }, describe: function () { return GBQ.full(st.reg); },
      target: function () { return (openId && $('#ia-panel', host)) || $('.ia-card', host); } });
    CATS.forEach(function (c) {
      var sec = el('section', 'ia-cat'); sec.id = 'ia-' + c.id;
      var hd = el('div', 'ia-cat-h'); hd.appendChild(el('h3', null, c.name)); hd.appendChild(el('p', null, c.note)); sec.appendChild(hd);
      var grid = el('div', 'ia-grid');
      IND.filter(function (d) { return d.cat === c.id; }).forEach(function (d) {
        var b = el('button', 'ia-card'); b.type = 'button'; b.setAttribute('data-id', d.id); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'ia-panel');
        b.innerHTML = '<span class="ia-abbr">' + d.abbr + '</span><span class="ia-name">' + d.name + '</span><span class="ia-q">' + d.q + '</span><span class="ia-head"><b></b><small></small></span><span class="ia-more" aria-hidden="true">자세히</span>'; // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
        b.addEventListener('click', function () { toggle(d.id, true); });
        grid.appendChild(b);
      });
      sec.appendChild(grid);
      host.appendChild(sec);
    });
    refreshCards(); applyFilter();
    var t; window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(function () { if (openId) { place(openId); renderPanel(openId); } }, 220); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openId) toggle(openId, true); });
  }
  /* 지표 찾기: 이름·약어·질문·초성(예: ㅇㅈㄱㅅ → 입지계수) 검색과 분류 칩(전체·산업구조·성장성·집중도·거시·부동산) */
  var FCH = [['all', '전체', null], ['struct', '산업구조', ['base', 'prod', 'io', 'eval']], ['grow', '성장성', ['grow']], ['conc', '집중도', ['spec']], ['macro', '거시·부동산', []]];
  var fst = { q: '', c: 'all' };
  function matchKo(q, t) { return window.GB && GB.matchKo ? GB.matchKo(q, t) : String(t).toLowerCase().indexOf(String(q).toLowerCase().replace(/\s+/g, '')) >= 0; }
  function filterBar() {
    var fb = el('div', 'ia-filter');
    var si = el('input', 'ia-search'); si.type = 'search'; si.id = 'ia-search'; si.autocomplete = 'off';
    si.placeholder = '지표 찾기: 이름·약어·초성(예: LQ, CAGR, ㅇㅈㄱㅅ)'; si.setAttribute('aria-label', '지표 검색(이름·약어·초성)');
    var chips = el('div', 'ia-chips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', '지표 분류');
    FCH.forEach(function (c) {
      var b = el('button', 'ia-chip', c[1]); b.type = 'button'; b.setAttribute('data-c', c[0]); b.setAttribute('aria-pressed', c[0] === fst.c ? 'true' : 'false');
      b.addEventListener('click', function () { fst.c = c[0]; $$('.ia-chip', fb).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); applyFilter(); });
      chips.appendChild(b);
    });
    var cnt = el('span', 'ia-cnt'); cnt.setAttribute('aria-live', 'polite');
    var macro = el('div', 'ia-macro'); macro.hidden = true;
    macro.appendChild(el('p', null, '거시경제·부동산 지표는 아래 화면에서 계산·조회합니다.'));
    [['#econ', '경제지표(한국은행): 경기·물가·금리·환율·수출입'], ['#rmarket', '부동산 경기지표: 가격지수·거래량·공급'], ['#taxcalc', '부동산 세금 계산기: 취득·양도·보유세'], ['#realty', '부동산 실거래: 매매·전월세']].forEach(function (x) {
      var a = el('a', 'ia-mlink', x[1]); a.href = x[0]; macro.appendChild(a);
    });
    si.addEventListener('input', function () { fst.q = si.value; applyFilter(); });
    si.addEventListener('keydown', function (e) { if (e.key === 'Escape') { si.value = ''; fst.q = ''; applyFilter(); } });
    fb.appendChild(si); fb.appendChild(chips); fb.appendChild(cnt); fb.appendChild(macro);
    return fb;
  }
  function applyFilter() {
    var ch = FCH.filter(function (c) { return c[0] === fst.c; })[0], cats = ch[2], n = 0;
    $$('.ia-card', host).forEach(function (b) {
      var d = BY[b.getAttribute('data-id')];
      var ok = (!cats || cats.indexOf(d.cat) >= 0) && matchKo(fst.q, d.name + ' ' + d.abbr + ' ' + d.q + ' ' + d.id);
      b.hidden = !ok; if (ok) n++;
      if (!ok && openId === d.id) toggle(d.id, true);
    });
    $$('.ia-cat', host).forEach(function (sec) { sec.hidden = !$$('.ia-card', sec).some(function (b) { return !b.hidden; }); });
    var m = $('.ia-macro', host); if (m) m.hidden = fst.c !== 'macro';
    var c = $('.ia-cnt', host); if (c) c.textContent = fst.c === 'macro' ? '' : (fst.q || fst.c !== 'all' ? '지표 ' + n + '개' : '지표 ' + n + '개 전체');
  }
  function drawPath(box) { // 지역 경로 줄(assets/site.js GBQ.path): 전국 › 5극3특 권역 › 기준 시도
    box = box || $('.ia-path', host); if (!box || !window.GBQ || !GBQ.path) return;
    GBQ.path(box, { label: '기준 지역', at: 'sd', sd: st.reg, has: { all: false, sd: true }, sds: SC.slice(),
      go: function (lv, c) { if (lv !== 'sd') return; st.reg = c; GBQ.reg.set(c); refreshCards(); if (openId) renderPanel(openId); },
      depth: '카드의 숫자는 고른 시도 기준(국가통계포털 시도 값)' });
  }
  function refreshCards() {
    drawPath();
    $$('.ia-card', host).forEach(function (b) {
      var h = headOf(BY[b.getAttribute('data-id')]);
      $('.ia-head b', b).textContent = h[0]; $('.ia-head small', b).textContent = h[1];
    });
    var s = $('.ia-reg select', host); if (s && s.value !== st.reg) s.value = st.reg;
  }

  /* ── 펼침 패널 ─────────────────────────── */
  function place(id) {
    var card = $('.ia-card[data-id="' + id + '"]', host), grid = card.parentNode, cards = $$('.ia-card', grid), last = card;
    cards.forEach(function (c) { if (Math.abs(c.offsetTop - card.offsetTop) < 4) last = c; });
    if (!panel) { panel = el('div', 'ia-panel'); panel.id = 'ia-panel'; panel.setAttribute('role', 'region'); }
    if (last.nextSibling !== panel) grid.insertBefore(panel, last.nextSibling);
  }
  function toggle(id, user) {
    var was = openId;
    $$('.ia-card', host).forEach(function (c) { c.setAttribute('aria-expanded', 'false'); });
    if (was === id) {
      openId = null; if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
      if (user) try { history.replaceState(null, '', '#indicators'); } catch (e) { /* 무시 */ }
      return;
    }
    openId = id;
    var card = $('.ia-card[data-id="' + id + '"]', host); card.setAttribute('aria-expanded', 'true');
    place(id); renderPanel(id);
    panel.classList.remove('opening'); void panel.offsetWidth; panel.classList.add('opening');
    if (user) try { history.replaceState(null, '', '#indicators/' + id); } catch (e) { /* 무시 */ }
    requestAnimationFrame(function () {
      var r = panel.getBoundingClientRect(), hh = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--head-h'), 10) || 92;
      if (r.top < hh + 10 || r.top > window.innerHeight * 0.55) window.scrollTo({ top: window.scrollY + r.top - hh - 140, behavior: 'smooth' });
    });
  }
  function renderPanel(id) {
    var d = BY[id], cat = CATS.filter(function (c) { return c.id === d.cat; })[0];
    panel.textContent = '';
    panel.setAttribute('aria-label', d.name + ' 자세히');
    var hd = el('div', 'ip-head');
    hd.innerHTML = '<span class="ip-crumb">' + cat.name + '</span><h3>' + d.name + ' <small>' + d.abbr + '</small></h3><p class="ip-q">' + d.q + '</p>'; // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
    var x = el('button', 'ip-close', '닫기'); x.type = 'button'; x.addEventListener('click', function () { toggle(id, true); $('.ia-card[data-id="' + id + '"]', host).focus(); });
    hd.appendChild(x); panel.appendChild(hd);
    var g = el('div', 'ip-grid'), L1 = el('div', 'ip-text'), R = el('div', 'ip-viz');
    L1.appendChild(el('p', 'ip-def', d.def));
    function blk(t, html) { var b = el('div', 'ip-blk'); b.appendChild(el('h4', null, t)); var c = el('div', 'ip-c'); c.innerHTML = html; b.appendChild(c); L1.appendChild(b); return c; }
    blk('계산 구조', d.fx());
    blk(d.cat === 'io' || d.id === 'ahp' ? '예시로 계산' : '실제 수치로 계산', d.ex());
    if (d.band) {
      var bd = d.band(), c = blk('값 읽는 법', ''), bx = el('div', 'chart'); c.appendChild(bx);
      band(bx, bd.segs, bd.marks, { cd: bd.cd, aria: '값 읽는 기준' });
      if (bd.note) c.appendChild(el('p', 'fxnote', bd.note));
    }
    var ul = el('ul'); d.notes.forEach(function (n) { ul.appendChild(el('li', null, n)); });
    var nb = blk('주의할 점', ''); nb.appendChild(ul);
    // 오른쪽: 그림
    var vh = el('div', 'ip-vh'); vh.appendChild(el('h4', null, d.viz.title));
    var ctl = el('div', 'ip-ctl');
    function redraw() { renderPanel(id); refreshCards(); }
    (d.viz.ctl || []).forEach(function (k) {
      if (k === 'reg') ctl.appendChild(regSelect(redraw));
      else if (k === 'ind') ctl.appendChild(indSelect(redraw));
      else if (k === 'hhi') ctl.appendChild(indSelect(redraw, { key: 'hhi', midOnly: true }));
    });
    vh.appendChild(ctl); R.appendChild(vh);
    if (window.GBQ && (d.viz.ctl || []).length) { // 이 지표 그림의 조건 표시와 「조회」
      var cs = d.viz.ctl, lab = [cs.indexOf('reg') >= 0 ? SN[st.reg] : '', cs.indexOf('ind') >= 0 ? iname(st.ind) : '', cs.indexOf('hhi') >= 0 ? iname(st.hhi) : ''];
      GBQ.card(vh, { key: 'ind', id: id, label: GBQ.lab.apply(null, lab), fields: [], after: vh.querySelector('h4'), view: ixView(id) });
      var go = el('button', 'qc-go'); go.type = 'button'; go.textContent = '조회'; go.setAttribute('aria-label', d.viz.title + ' 조회');
      go.addEventListener('click', function () { redraw(); var p = $('#ia-panel', host); if (p) { var q = p.querySelector('.qc'); if (q) { q.classList.remove('flash'); void q.offsetWidth; q.classList.add('flash'); } } });
      ctl.appendChild(go);
    }
    var cw = el('div', 'ip-charts'), box = el('div', 'chart'); cw.appendChild(box); R.appendChild(cw);
    g.appendChild(L1); g.appendChild(R); panel.appendChild(g);
    var take = '';
    try { take = d.viz.draw(box) || ''; } catch (e) { box.appendChild(el('p', 'note', '그림을 그리지 못했습니다.')); if (window.console) console.error(e); }
    if (take) R.appendChild(el('p', 'ip-take', take));
    R.appendChild(el('p', 'src', d.viz.src()));
    if (d.go) { var a = el('a', 'ip-go', d.go[1] + ' →'); a.href = d.go[0].replace('/37', '/' + st.reg); R.appendChild(a); }
  }

  /* 데이터 고르기(assets/site.js GBQ.card view): 17개 시도 그림이 있는 지표만. 고른 업종의 종사자·입지계수·점유율·증가율·성장격차와 제조업 생산성 지표를 시도 순위·표로 */
  var IXM = { lq: 'lq', share: 'sh', cagr: 'cg', gap: 'gap', prod: 'pv', varatio: 'vr', size: 'sz' };
  function ixView(id) {
    if (!IXM[id] || !D) return null;
    var nm = iname(st.ind), at = YRS[YI] + '년', aw = YRS[0] + '~' + YRS[YI] + '년', my = MY() + '년', n0 = cg(st.ind, '00');
    var se = '국가데이터처 「전국사업체조사」(국가통계포털, 종사자 1명 이상)', sm = '국가데이터처 「광업·제조업조사」(국가통계포털, 종사자 10명 이상)';
    var R = function (f) { return function () { return SC.map(function (sc) { var v = f(sc); return v == null || !isFinite(v) ? null : { k: sc, name: SN[sc], v: v }; }).filter(Boolean); }; };
    return { kind: 'xs', focus: st.reg, popKey: function (k) { return k; }, unitWord: '시도', colName: '시도', g: 'rank', t: 'raw', s: 'd', n: 0, m: IXM[id], ms: [
      { k: 'e', name: nm + ' 종사자 수(명)', short: nm + ' 종사자 수', type: 'stock', unit: '명', d: 0, src: se, at: at, total: E(st.ind, '00'), natV: E(st.ind, '00'), pc: 1e4, pcu: '명', pcd: 1, y: YRS[YI], rows: R(function (sc) { return E(st.ind, sc); }) },
      { k: 'lq', name: nm + ' 입지계수(전국 = 1.00)', short: '입지계수', type: 'pt', unit: '', d: 2, src: se, at: at, rows: R(function (sc) { return LQ(st.ind, sc); }) },
      { k: 'sh', name: nm + ' 전국 대비 점유율(%)', short: '점유율', type: 'rate', unit: '%', d: 1, src: se, at: at, sum: false, rows: R(function (sc) { var a = E(st.ind, sc), n = E(st.ind, '00'); return a != null && n ? a / n * 100 : null; }) },
      { k: 'cg', name: nm + ' 종사자 연평균 증가율(%)', short: '연평균 증가율', type: 'rate', unit: '%', d: 2, src: se, at: aw, rows: R(function (sc) { var a = cg(st.ind, sc); return a == null ? null : a * 100; }) },
      { k: 'gap', name: nm + ' 성장격차(%p, 전국 연평균 증가율과의 차이)', short: '성장격차', type: 'pt', unit: '%p', d: 2, src: se, at: aw, rows: R(function (sc) { var a = cg(st.ind, sc); return a == null || n0 == null ? null : (a - n0) * 100; }) },
      { k: 'pv', name: '제조업 1인당 부가가치(백만 원)', short: '1인당 부가가치', type: 'price', unit: '백만 원', d: 0, src: sm, at: my, rows: R(function (sc) { var m = mmc(sc); return m && m[1] ? m[3] / m[1] : null; }) },
      { k: 'vr', name: '제조업 부가가치율(%)', short: '부가가치율', type: 'rate', unit: '%', d: 1, src: sm, at: my, sum: false, rows: R(function (sc) { var m = mmc(sc); return m && m[2] ? m[3] / m[2] * 100 : null; }) },
      { k: 'sz', name: '제조업 사업체당 종사자(명)', short: '사업체당 종사자', type: 'pt', unit: '명', d: 1, src: se, at: at, rows: R(function (sc) { var n = Nn('C', sc); return n ? E('C', sc) / n : null; }) }] };
  }
  function load() {
    if (D) return Promise.resolve(D);
    if (!loading) loading = fetch('data/region/ind.json?v=' + VER).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { D = d; prep(); return d; });
    return loading;
  }
  function show(param) {
    host = host || document.getElementById('ind-atlas');
    if (!host) return;
    load().then(function () {
      var g = window.GBQ && GBQ.reg.get(); // 다른 메뉴에서 고른 시도
      if (g && SN[g] && g !== '00' && g !== st.reg) { st.reg = g; if (built) { refreshCards(); if (openId) renderPanel(openId); } }
      build();
      if (param && BY[param] && openId !== param) toggle(param, false);
    }).catch(function () { if (window.GB && GB.ErrorFallback) GB.ErrorFallback(host, { title: '지표 자료를 불러오지 못했습니다', onRetry: function () { location.reload(); } }); else host.textContent = '지표 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.'; });
  }
  window.GBI = { show: show };
  // site.js가 먼저 화면을 띄운 경우
  var h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; }
  if (h === 'indicators' || h.indexOf('indicators/') === 0) show(h.split('/')[1] || '');
})();
