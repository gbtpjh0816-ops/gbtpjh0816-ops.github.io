/* 주요 경제지표 동향: 한국은행 경제통계시스템(ECOS) 자료로 전국 물가·금리·환율·수출·경기심리와
   지역 경기·금융(경기 날씨 지도, 대출·연체율, 땅값, 미분양, 가구 자산·부채)을 보여 주고, 물가 계산기를 둔다.
   수치는 data/ecos/econ.json(매달 20일 자동 갱신)에서 화면이 직접 계산한다. 해석 문장은 숫자의 크기·방향만 말하고 원인은 단정하지 않는다. */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var S = V.S, T = V.T, tw = V.tw, el = V.el, $ = V.$, $$ = V.$$, bindTip = V.bindTip;
  var VER = '20261202e4';
  var D = null, loading = null, root = null, cur = null;
  var st = { range: 60, y0: null, y1: null, u: '', item: 'A', cpi: 'cpi_A', bsi: 'bsi_m', reg: '경북', dq: 'dq_hh', rank: 'hhg', pmap: '0', preg: 'T81', pitem: 'J:2231', gbi: null, gbhi: null, gbhs: '포항시' };
  var SRC = '자료: 한국은행 경제통계시스템(ECOS)';

  /* ── 숫자 ─────────────────────────────── */
  function fmt(n, d) { return n == null || !isFinite(n) ? '–' : Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function sg(x, d) { return x == null || !isFinite(x) ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x), d); }
  function ym(t) { return t ? t.slice(0, 4) + '년 ' + (+t.slice(4, 6)) + '월' : '–'; }
  function ymS(t) { return t.slice(2, 4) + '.' + t.slice(4, 6); }
  function mi(t) { return (+t.slice(0, 4)) * 12 + (+t.slice(4, 6)) - 1; }
  function tOf(m) { var y = Math.floor(m / 12), mo = m % 12 + 1; return y + (mo < 10 ? '0' : '') + mo; }
  function josa(w, a, b) { var ch = w.charCodeAt(w.length - 1); return w + ((ch >= 0xAC00 && ch <= 0xD7A3 && (ch - 0xAC00) % 28) ? a : b); }
  function jo(n) { return n >= 1000 ? fmt(n / 1000, 1) + '조 원' : fmt(n) + '십억 원'; } // 십억원 → 조원
  function eok(n) { return fmt(n / 100000, 0) + '억 달러'; } // 천불 → 억 달러

  /* ── 자료 ─────────────────────────────── */
  function N(k) { return D && D.nat[k] ? D.nat[k] : null; }
  function R(k, r) { var s = D && D.reg[k]; return s && s.regions[r] ? s.regions[r] : null; }
  function at(s, t) { if (!s) return null; var i = s.t.lastIndexOf(t); return i < 0 ? null : s.v[i]; }
  function last(s) { return s && s.t.length ? { t: s.t[s.t.length - 1], v: s.v[s.v.length - 1] } : null; }
  function yoy(s) { // 1년 전 같은 달 대비 변화율(%)
    if (!s) return null;
    var map = {}; s.t.forEach(function (t, i) { map[t] = s.v[i]; });
    var t = [], v = [];
    s.t.forEach(function (x, i) { var p = map[tOf(mi(x) - 12)]; if (p) { t.push(x); v.push((s.v[i] / p - 1) * 100); } });
    return { t: t, v: v };
  }
  function diff12(s) { // 1년 전 같은 달과의 차이(값 단위 그대로)
    if (!s) return null;
    var map = {}; s.t.forEach(function (t, i) { map[t] = s.v[i]; });
    var t = [], v = [];
    s.t.forEach(function (x, i) { var p = map[tOf(mi(x) - 12)]; if (p != null) { t.push(x); v.push(s.v[i] - p); } });
    return { t: t, v: v };
  }
  function sum12(s) { // 최근 12개월 누적(변동률은 복리로 합친다)
    if (!s || s.t.length < 12) return null;
    var n = s.t.length, k = 1;
    for (var i = n - 12; i < n; i++) k *= 1 + s.v[i] / 100;
    if (mi(s.t[n - 1]) - mi(s.t[n - 12]) !== 11) return null;
    return (k - 1) * 100;
  }
  function mean(a) { var s = 0, n = 0; a.forEach(function (x) { if (x != null && isFinite(x)) { s += x; n++; } }); return n ? s / n : null; }

  /* ── 그림 도구 ─────────────────────────── */
  function ticks(lo, hi, n) {
    var raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / mag;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag, out = [];
    for (var v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(8));
    return out;
  }
  function tdNeed(tks) { // 눈금 값(예: 2.5, 7.5)을 반올림 없이 적는 데 드는 소수 자리
    for (var d = 0; d < 3; d++) if (tks.every(function (t) { return Math.abs(t * Math.pow(10, d) - Math.round(t * Math.pow(10, d))) < 1e-6; })) return d;
    return 3;
  }
  function svgIn(box, w, h, aria) { return S('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': aria || '' }, box); }
  function wOf(box) { return Math.max(290, Math.round(box.clientWidth || (root && root.clientWidth) || 560)); }

  /* 시계열 선: list [{name, t, v, cls:'a'|'b'|'k', step, dash}], o {h, td, unit, ref:[{v,label}], range, aria, area} */
  function tchart(box, list, o) {
    o = o || {};
    list = list.filter(function (s) { return s && s.t && s.t.length; });
    if (!list.length) { box.appendChild(el('p', 'note', '자료가 없습니다.')); return; }
    var tipL = null;
    if (uOn() && !o.noU) { // 분기·반기·연: 계열마다 정한 방법(합계·기말·평균·누적·1년 전 대비)으로 묶어 기간 첫 달 자리에 찍는다
      var UA = uList(box, list, o); tipL = {};
      list = UA.map(function (x) { x.A.m.forEach(function (m, i) { tipL[m] = x.A.lab[i]; }); return { name: x.s.name, t: x.A.m.map(tOf), v: x.A.v, cls: x.s.cls, td: x.s.td, dash: x.s.dash }; }).filter(function (s) { return s.t.length; });
      if (!list.length) { box.appendChild(el('p', 'note ec-none', '고른 기간에는 이 그래프 자료가 없습니다.')); return; }
      var o2 = {}; for (var k0 in o) o2[k0] = o[k0]; o2.range = 0; o2.m0 = o2.m1 = o2.y0 = o2.y1 = null; o = o2;
    }
    var mEnd = Math.max.apply(null, list.map(function (s) { return mi(s.t[s.t.length - 1]); }));
    var mFirst = Math.min.apply(null, list.map(function (s) { return mi(s.t[0]); }));
    var mStart = o.range > 0 ? mEnd - o.range + 1 : mFirst;
    var mLast = mEnd;
    if (o.m0 != null) { mStart = Math.max(mFirst, mi(o.m0)); mEnd = Math.min(mEnd, mi(o.m1)); }
    else if (o.y0 != null) { mStart = Math.max(mFirst, o.y0 * 12); mEnd = Math.min(mEnd, o.y1 * 12 + 11); }
    if (o.m0 != null && mEnd < mStart) { box.appendChild(el('p', 'note ec-none', '고른 기간(' + (Q ? Q.pkSpan(o.m0, o.m1, 'M') : o.m0 + '~' + o.m1) + ')에는 이 그래프 자료가 없습니다. 이 자료는 ' + ym(tOf(mFirst)) + '부터 ' + ym(tOf(mLast)) + '까지 있습니다.')); return; }
    if (mEnd < mStart) { box.appendChild(el('p', 'note ec-none', '고른 기간(' + o.y0 + (o.y1 !== o.y0 ? '~' + o.y1 : '') + '년)에는 이 그래프 자료가 없습니다. 이 자료는 ' + ym(tOf(mFirst)) + '부터 ' + ym(tOf(mLast)) + '까지 있습니다.')); return; }
    var cut = list.map(function (s) {
      var t = [], v = [];
      s.t.forEach(function (x, i) { var m = mi(x); if (m >= mStart && m <= mEnd && s.v[i] != null && isFinite(s.v[i])) { t.push(m); v.push(s.v[i]); } });
      return { s: s, m: t, v: v };
    });
    var all = []; cut.forEach(function (c) { all = all.concat(c.v); });
    (o.ref || []).forEach(function (r) { all.push(r.v); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.05 || 1;
    lo -= pad; hi += pad; if (o.zero && lo > 0) lo = 0;
    var w = wOf(box), narrow = w < 520, h = o.h || (narrow ? 220 : 250), top = 14, bot = 26;
    var td = o.td == null ? 1 : o.td, u = o.unit || '';
    function tdOf(c) { return c.s.td == null ? td : c.s.td; }
    var endLab = cut.map(function (c) { var n = c.v.length; return n ? c.s.name + ' ' + fmt(c.v[n - 1], tdOf(c)) + u : ''; });
    var rw = narrow ? 8 : Math.min(170, Math.max.apply(null, endLab.map(function (x) { return tw(x, 12, 600); })) + 14);
    var tks = ticks(lo, hi, narrow ? 4 : 5), tdy = Math.max(o.tdy == null ? (Math.abs(hi - lo) < 10 ? 1 : 0) : o.tdy, tdNeed(tks));
    var lw = Math.max.apply(null, tks.map(function (t) { return tw(fmt(t, tdy), 12); })) + 12;
    var svg = svgIn(box, w, h, o.aria);
    var x0 = lw, x1 = w - rw, span = Math.max(1, mEnd - mStart);
    function X(m) { return x0 + (m - mStart) / span * (x1 - x0); }
    function Y(v) { return top + (hi - v) / (hi - lo) * (h - top - bot); }
    tks.forEach(function (t) { var y = Y(t); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, fmt(t, tdy), '', 'end'); });
    // 가로 눈금: 기간이 길면 해마다, 짧으면 반년마다
    var stepM = span > 480 ? 120 : span > 240 ? 60 : span > 120 ? 24 : span > 36 ? 12 : span > 18 ? 6 : 3, lastX = -1e9;
    for (var m = mStart; m <= mEnd; m++) {
      if (m % stepM !== 0) continue;
      var x = X(m), lab = stepM >= 12 ? String(Math.floor(m / 12)) : ymS(tOf(m)), lwd = tw(lab, 12);
      S('line', { x1: x, x2: x, y1: h - bot, y2: h - bot + 4, 'class': 'axis' }, svg);
      if (x - lwd / 2 < lastX + 10 || x + lwd / 2 > w) continue;
      T(svg, x, h - 8, lab, '', 'middle'); lastX = x + lwd / 2;
    }
    S('line', { x1: x0, x2: x1, y1: h - bot, y2: h - bot, 'class': 'axis' }, svg);
    (o.ref || []).forEach(function (r) {
      var y = Y(r.v); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'ref', 'stroke-dasharray': '4 3' }, svg);
      if (r.label) T(svg, x1 - 4, y - 5, r.label, 'strong', 'end');
    });
    var ends = [];
    cut.forEach(function (c, k) {
      if (!c.m.length) return;
      var d = '';
      c.m.forEach(function (m, i) {
        var x = X(m), y = Y(c.v[i]);
        if (!d) d = 'M' + x.toFixed(1) + ',' + y.toFixed(1);
        else if (c.s.step) d += 'H' + x.toFixed(1) + 'V' + y.toFixed(1);
        else d += 'L' + x.toFixed(1) + ',' + y.toFixed(1);
      });
      if (o.area && k === 0) {
        var a = d + 'L' + X(c.m[c.m.length - 1]).toFixed(1) + ',' + (h - bot) + 'L' + X(c.m[0]).toFixed(1) + ',' + (h - bot) + 'Z';
        S('path', { d: a, 'class': 'ec-area ec-area-' + c.s.cls }, svg);
      }
      var p = S('path', { d: d, 'class': 'ec-l ec-l-' + c.s.cls }, svg);
      if (c.s.dash) p.setAttribute('stroke-dasharray', '5 4');
      var n = c.m.length, xe = X(c.m[n - 1]), ye = Y(c.v[n - 1]);
      S('circle', { cx: xe, cy: ye, r: 4, 'class': 'ec-dot ec-d-' + c.s.cls }, svg);
      ends.push({ y: ye, t: endLab[k], x: xe });
    });
    if (!narrow) {
      ends.sort(function (a, b) { return a.y - b.y; });
      for (var i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
      ends.forEach(function (e) { T(svg, x1 + 8, e.y + 4, e.t, 'strong', 'start'); });
    }
    // 마우스·손가락을 따라가는 세로선과 값 상자
    var hair = S('line', { x1: 0, x2: 0, y1: top, y2: h - bot, 'class': 'hair' }, svg); hair.style.display = 'none';
    var dots = cut.map(function (c) { var dd = S('circle', { r: 4.5, 'class': 'ec-dot ec-d-' + c.s.cls }, svg); dd.style.display = 'none'; return dd; });
    var hit = S('rect', { x: x0, y: top, width: x1 - x0, height: h - top - bot, 'class': 'hit', tabindex: 0 }, svg), curM = null;
    var pts = null; // 묶은 단위: 마우스는 가장 가까운 기간으로
    if (tipL) { var pm = {}; cut.forEach(function (c) { c.m.forEach(function (m) { pm[m] = 1; }); }); pts = Object.keys(pm).map(Number).sort(function (a, b) { return a - b; }); }
    function near(m) { var b = pts[0]; pts.forEach(function (p) { if (Math.abs(p - m) < Math.abs(b - m)) b = p; }); return b; }
    function at2(m) {
      hair.style.display = ''; hair.setAttribute('x1', X(m)); hair.setAttribute('x2', X(m));
      cut.forEach(function (c, k) { var i = c.m.indexOf(m); if (i < 0) { dots[k].style.display = 'none'; return; } dots[k].style.display = ''; dots[k].setAttribute('cx', X(m)); dots[k].setAttribute('cy', Y(c.v[i])); });
      var info = { title: tipL ? tipL[m] || ym(tOf(m)) : ym(tOf(m)), rows: cut.map(function (c) { var i = c.m.indexOf(m); return [c.s.name, i < 0 ? '–' : fmt(c.v[i], tdOf(c)) + u]; }) };
      var bx = box.getBoundingClientRect(), sv = svg.getBoundingClientRect(), k2 = sv.width / w;
      V.showTip(box, info, (X(m) * k2) + (sv.left - bx.left), (top + 4) * k2 + (sv.top - bx.top));
    }
    function off() { curM = null; hair.style.display = 'none'; dots.forEach(function (dd) { dd.style.display = 'none'; }); V.hideTip(box); }
    function move(e) {
      var sv = svg.getBoundingClientRect(), x = (e.clientX - sv.left) * (w / sv.width);
      var m = Math.max(mStart, Math.min(mEnd, Math.round(mStart + (x - x0) / (x1 - x0) * span)));
      if (pts) m = near(m);
      if (m !== curM) { curM = m; at2(m); }
    }
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', off);
    hit.addEventListener('focus', function () { curM = pts ? pts[pts.length - 1] : mEnd; at2(curM); }); hit.addEventListener('blur', off);
    hit.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      e.preventDefault();
      if (pts) { var j = pts.indexOf(curM == null ? pts[pts.length - 1] : curM); curM = pts[Math.max(0, Math.min(pts.length - 1, (j < 0 ? pts.length - 1 : j) + (curM == null ? 0 : d)))]; }
      else curM = Math.max(mStart, Math.min(mEnd, (curM == null ? mEnd : curM) + d));
      at2(curM);
    });
  }

  /* 월별 막대(흑자·적자처럼 부호가 있는 값): s {t, v}, o {range, td, unit, aria, name} */
  function mbars(box, s, o) {
    o = o || {};
    var n = s.t.length, k0 = Math.max(0, n - (o.range || 24)), t = s.t.slice(k0), v = s.v.slice(k0);
    if (o.m0 != null) { t = []; v = []; s.t.forEach(function (x, i) { if (x >= o.m0 && x <= o.m1) { t.push(x); v.push(s.v[i]); } }); }
    else if (o.y0 != null) { t = []; v = []; s.t.forEach(function (x, i) { var y = +x.slice(0, 4); if (y >= o.y0 && y <= o.y1) { t.push(x); v.push(s.v[i]); } }); }
    var ulab = null;
    if (uOn()) { var ux = uList(box, [{ name: o.name, rn: o.rn, t: s.t, v: s.v, rule: o.rule || 'sum', td: o.td || 0, ru: o.unit, kind: o.kind }], {})[0]; t = ux.A.m.map(tOf); v = ux.A.v; ulab = ux.A.lab; } // 묶은 단위: 기간마다 합계
    else if (t.length > 120) { // 막대가 너무 많으면 해마다 합쳐서 보여 준다
      var yt = [], yv = [], cur = null;
      t.forEach(function (x, i) { var y = x.slice(0, 4); if (y !== cur) { cur = y; yt.push(y + '01'); yv.push(0); } yv[yv.length - 1] += v[i]; });
      t = yt; v = yv; o.yearly = true;
    }
    var w = wOf(box), narrow = w < 520, h = o.h || 200, top = 12, bot = 26;
    var lo = Math.min(0, Math.min.apply(null, v)), hi = Math.max(0, Math.max.apply(null, v)), pad = (hi - lo) * 0.08 || 1; hi += pad; if (lo < 0) lo -= pad;
    var tks = ticks(lo, hi, 4), lw = Math.max.apply(null, tks.map(function (x) { return tw(fmt(x, 0), 12); })) + 12;
    var svg = svgIn(box, w, h, o.aria), x0 = lw, x1 = w - 6, cw = (x1 - x0) / t.length, bw = Math.max(2, Math.min(22, cw * 0.66));
    function Y(x) { return top + (hi - x) / (hi - lo) * (h - top - bot); }
    tks.forEach(function (x) { var y = Y(x); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, fmt(x, 0), '', 'end'); });
    var lastX = -1e9;
    t.forEach(function (tt, i) {
      var x = x0 + i * cw + (cw - bw) / 2, y0 = Y(0), y1 = Y(v[i]), g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      var r = Math.min(4, bw / 2), up = v[i] >= 0, hh = Math.abs(y1 - y0);
      // 데이터 끝(바깥쪽)만 둥글게
      var d = up ? 'M' + x + ',' + y0 + 'V' + (y1 + r) + 'Q' + x + ',' + y1 + ' ' + (x + r) + ',' + y1 + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + y1 + ' ' + (x + bw) + ',' + (y1 + r) + 'V' + y0 + 'Z'
        : 'M' + x + ',' + y0 + 'V' + (y1 - r) + 'Q' + x + ',' + y1 + ' ' + (x + r) + ',' + y1 + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + y1 + ' ' + (x + bw) + ',' + (y1 - r) + 'V' + y0 + 'Z';
      if (hh < r * 2) d = 'M' + x + ',' + Math.min(y0, y1) + 'h' + bw + 'v' + Math.max(1, hh) + 'h' + (-bw) + 'Z';
      S('path', { d: d, 'class': 'ec-bar ' + (up ? 'ec-up' : 'ec-dn') }, g);
      S('rect', { x: x0 + i * cw, y: top, width: cw, height: h - top - bot, 'class': 'hit' }, g);
      bindTip(box, g, { title: ulab ? ulab[i] : o.yearly ? tt.slice(0, 4) + '년 합계' : ym(tt), rows: [[o.name || '값', sg(v[i], o.td || 0) + (o.unit || '')]] });
      if (+tt.slice(4) === 1 || (i === 0 && (o.yearly || ulab || +tt.slice(4) <= 9))) { // 첫 막대가 늦은 달이면 그해 이름은 생략(다음 해 이름과 겹치지 않게)
        var lab = narrow ? tt.slice(2, 4) + '년' : tt.slice(0, 4) + '년', lx = x + bw / 2, lwd = tw(lab, 12);
        if (lx - lwd / 2 > lastX + 8) { T(svg, lx, h - 8, lab, '', 'middle'); lastX = lx + lwd / 2; }
      }
    });
    S('line', { x1: x0, x2: x1, y1: Y(0), y2: Y(0), 'class': 'axis' }, svg);
  }

  /* 가로 순위 막대: rows [{label, v, hi}], o {fmt, ref:{v,label}, aria, name} */
  function hbars(box, rows, o) {
    o = o || {};
    var w = wOf(box), rh = 24, bh = 14, top = 6;
    var lw = Math.max.apply(null, rows.map(function (r) { return tw(r.label, 12, r.hi ? 700 : 400); })) + 12;
    var vw = Math.max.apply(null, rows.map(function (r) { return tw(o.fmt(r.v), 12, 600); })) + 10;
    var vals = rows.map(function (r) { return r.v; }).concat(o.ref ? [o.ref.v] : []);
    var lo = Math.min(0, Math.min.apply(null, vals)), hi = Math.max(0, Math.max.apply(null, vals));
    if (hi === lo) hi = lo + 1;
    var h = top + rows.length * rh + (o.ref ? 20 : 6), svg = svgIn(box, w, h, o.aria), x0 = lw, x1 = w - vw;
    function X(v) { return x0 + (v - lo) / (hi - lo) * (x1 - x0); }
    var xb = X(0);
    if (o.ref) { // 기준 점선은 막대·값 글자 밑에(값 글자가 점선에 가리지 않게)
      var xr = X(o.ref.v);
      S('line', { x1: xr, x2: xr, y1: top - 2, y2: top + rows.length * rh + 4, 'class': 'ref', 'stroke-dasharray': '4 3' }, svg);
    }
    rows.forEach(function (r, i) {
      var y = top + i * rh + (rh - bh) / 2, g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      S('rect', { x: 0, y: top + i * rh, width: w, height: rh, 'class': 'hit' }, g);
      T(g, x0 - 8, y + bh / 2 + 4, r.label, r.hi ? 'strong' : 'ink', 'end');
      var xa = Math.min(X(r.v), xb), xz = Math.max(X(r.v), xb), bw = Math.max(1, xz - xa), rr = Math.min(4, bw / 2, bh / 2);
      var pos = r.v >= 0;
      var d = pos ? 'M' + xa + ',' + y + 'H' + (xz - rr) + 'Q' + xz + ',' + y + ' ' + xz + ',' + (y + rr) + 'V' + (y + bh - rr) + 'Q' + xz + ',' + (y + bh) + ' ' + (xz - rr) + ',' + (y + bh) + 'H' + xa + 'Z'
        : 'M' + xz + ',' + y + 'H' + (xa + rr) + 'Q' + xa + ',' + y + ' ' + xa + ',' + (y + rr) + 'V' + (y + bh - rr) + 'Q' + xa + ',' + (y + bh) + ' ' + (xa + rr) + ',' + (y + bh) + 'H' + xz + 'Z';
      S('path', { d: d, 'class': 'ec-bar ' + (r.hi ? 'ec-hi' : 'ec-mu') }, g);
      T(g, pos ? xz + 6 : xb + 6, y + bh / 2 + 4, o.fmt(r.v), r.hi ? 'strong' : 'ink halo', 'start');
      bindTip(box, g, { title: r.label, rows: [[o.name || '값', o.fmt(r.v)]] });
      if (r.on) { g.style.cursor = 'pointer'; g.addEventListener('click', r.on); g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); r.on(); } }); }
    });
    S('line', { x1: xb, x2: xb, y1: top - 2, y2: top + rows.length * rh, 'class': 'axis' }, svg);
    if (o.ref) T(svg, xr, top + rows.length * rh + 16, o.ref.label + ' ' + o.fmt(o.ref.v), 'strong', 'middle');
  }

  /* 작은 흐름선(지표 카드 안) */
  function spark(box, s, cls, months) {
    var n = s.t.length, k0 = Math.max(0, n - (months || 36)), v = s.v.slice(k0);
    var w = 120, h = 34, lo = Math.min.apply(null, v), hi = Math.max.apply(null, v); if (hi === lo) { hi += 1; lo -= 1; }
    var svg = S('svg', { viewBox: '0 0 ' + w + ' ' + h, 'class': 'ec-spark', 'aria-hidden': 'true', preserveAspectRatio: 'none' }, box);
    var d = '', a = '';
    v.forEach(function (x, i) { var X = 2 + i / Math.max(1, v.length - 1) * (w - 6), Y = 3 + (hi - x) / (hi - lo) * (h - 6); d += (d ? 'L' : 'M') + X.toFixed(1) + ',' + Y.toFixed(1); });
    a = d + 'L' + (w - 4) + ',' + h + 'L2,' + h + 'Z';
    S('path', { d: a, 'class': 'ec-sp-a ec-area-' + cls }, svg);
    S('path', { d: d, 'class': 'ec-l ec-l-' + cls, 'vector-effect': 'non-scaling-stroke' }, svg);
    var ly = 3 + (hi - v[v.length - 1]) / (hi - lo) * (h - 6);
    S('circle', { cx: w - 4, cy: ly, r: 2.6, 'class': 'ec-dot ec-d-' + cls }, svg);
  }

  /* ── 화면 조각 ─────────────────────────── */
  function card(parent, title, sub, wide) {
    var c = el('section', 'chart-card ec-card' + (wide ? ' wide' : ''));
    var top = el('div', 'card-top'); top.appendChild(el('h4', null, title)); c.appendChild(top);
    if (sub) c.appendChild(el('p', 'sub', sub));
    parent.appendChild(c);
    return c;
  }
  function chartBox(c) { var b = el('div', 'chart'); c.appendChild(b); return b; }
  function legend(c, items) {
    var lg = el('div', 'legend');
    items.forEach(function (it) { var s = el('span'); var i = el('i', 'line ec-lg-' + it[1] + (it[2] ? ' dash' : '')); s.appendChild(i); s.appendChild(document.createTextNode(it[0])); lg.appendChild(s); });
    c.appendChild(lg);
  }
  function src(c, text) { c.appendChild(el('p', 'src', text)); }
  /* 그래프 자료 전체를 CSV(엑셀에서 바로 열리게 UTF-8 BOM)로: rows는 배열이나, 누를 때 만드는 함수 */
  function csvBtn(c, name, head, rows) {
    var top = c.querySelector(':scope > .card-top') || c;
    if (top !== c) top = top.querySelector(':scope > .ec-dls') || top.appendChild(el('span', 'ec-dls')); // 단추가 여럿이면 제목 오른쪽에 한데 모은다
    var b = el('button', 'csv', 'CSV'), h0 = head; b.type = 'button';
    b.title = '그래프에 쓴 자료 전체 기간을 CSV로 내려받기'; b.setAttribute('aria-label', name + ' 자료 CSV 내려받기');
    b.addEventListener('click', function () {
      var go = function (rs) {
        var lines = [head].concat(rs).map(function (r) { return r.map(function (x) { x = x == null ? '' : String(x); return /[",\r\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(','); });
        var url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        var a = el('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
      };
      if (c.__ua && c.__uu && c.__uu !== 'M') { // 묶은 단위: 묶는 방법을 첫 줄에 적고 자료 전체 기간을 기간마다
        var U = Q.ucsv(c.__ua.map(function (x) { return { name: x.name, A: x.F, unit: x.unit, bn: x.bn }; }), c.__uu);
        head = U.head; go(U.rows); head = h0; return;
      }
      var rs = typeof rows === 'function' ? rows() : rows;
      if (rs && typeof rs.then === 'function') { b.disabled = true; rs.then(function (x) { b.disabled = false; go(x); }, function () { b.disabled = false; }); } else go(rs);
    });
    top.appendChild(b);
    return b;
  }
  function r4(x) { return x == null || !isFinite(x) ? null : Math.round(x * 10000) / 10000; }
  function csvRows(list) { // 여러 월별 계열 → 시점(YYYYMM)마다 한 줄(계열마다 값이 있는 모든 달)
    var ts = {}, maps = list.map(function (s) { var m = {}; if (s && s.t) s.t.forEach(function (t, i) { ts[t] = 1; m[t] = s.v[i]; }); return m; });
    return Object.keys(ts).sort().map(function (t) { return [t].concat(maps.map(function (m) { return m[t] == null ? '' : r4(m[t]); })); });
  }
  function chips(parent, opts, val, on, label) {
    var g = el('div', 'ec-chips'); g.setAttribute('role', 'group'); if (label) g.setAttribute('aria-label', label);
    opts.forEach(function (o) {
      var b = el('button', 'ec-chip', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', o[0] === val ? 'true' : 'false');
      b.addEventListener('click', function () { on(o[0]); });
      g.appendChild(b);
    });
    parent.appendChild(g);
    return g;
  }
  function tableView(c, cols, rows, time) { // 그래프 아래 '표로 보기'(최근 값). time: 시계열 표(단위를 바꾸면 묶은 값으로)
    var cc = c && c.closest ? c.closest('.chart-card') : null;
    if (time && cc && cc.__ua && uOn()) { // 묶은 단위: 최근 기간 8개
      var ks = {}, lab = {}; cc.__ua.forEach(function (x) { x.A.t.forEach(function (k, i) { ks[k] = 1; lab[k] = x.A.lab[i]; }); });
      cols = [Q.UN[UU()]].concat(cc.__ua.map(function (x) { return x.name; }));
      rows = Object.keys(ks).sort().slice(-8).reverse().map(function (k) { return [lab[k]].concat(cc.__ua.map(function (x) { var i = x.A.t.indexOf(k); return i < 0 ? '–' : fmt(x.A.v[i], x.d) + x.unit; })); });
    }
    var d = el('details', 'tview'), s = el('summary', null, '표로 보기'); d.appendChild(s);
    var wrap = el('div', 'mini-wrap'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    cols.forEach(function (x, i) { var e = el('th', i ? 'num' : null, x); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'); rows.forEach(function (r) { var rr = el('tr'); r.forEach(function (x, i) { rr.appendChild(el('td', i ? 'num' : null, x)); }); bd.appendChild(rr); });
    tb.appendChild(bd); wrap.appendChild(tb); d.appendChild(wrap); c.appendChild(d);
  }
  function recentRows(list, n, td, u) {
    var ts = {}; list.forEach(function (s) { s.t.forEach(function (t) { ts[t] = 1; }); });
    var all = Object.keys(ts).sort().slice(-n).reverse();
    return all.map(function (t) { return [ym(t)].concat(list.map(function (s) { var v = at(s, t); return v == null ? '–' : fmt(v, td) + (u || ''); })); });
  }
  function P(o) { o.range = st.range; o.y0 = st.y0; o.y1 = st.y1; o.m0 = st.m0; o.m1 = st.m1; return o; }
  /* ── 그래프 읽기(assets/insight.js): 그래프와 같은 기간의 숫자로 쓴다 ── */
  function win(s) {
    var out = { t: [], v: [] }; if (!s || !s.t || !s.t.length) return out;
    var e = mi(s.t[s.t.length - 1]), a = st.m0 != null ? mi(st.m0) : st.y0 != null ? st.y0 * 12 : st.range > 0 ? e - st.range + 1 : -1e9, b = st.m0 != null ? mi(st.m1) : st.y0 != null ? st.y1 * 12 + 11 : e;
    s.t.forEach(function (x, i) { var m = mi(x); if (m >= a && m <= b && s.v[i] != null && isFinite(s.v[i])) { out.t.push(x); out.v.push(s.v[i]); } });
    return out;
  }
  function winLab() { if (st.m0 != null && Q) return Q.pkSpan(st.m0, st.m1, 'M'); return st.y0 != null ? (st.y0 === st.y1 ? st.y0 + '년' : st.y0 + '~' + st.y1 + '년') : st.range ? '최근 ' + (st.range % 12 ? st.range + '개월' : st.range / 12 + '년') : '자료 전체 기간'; }
  function read(c, lines, keep) { var cc = c && c.closest ? c.closest('.chart-card') : null; if (window.GBR) GBR.box(c, cc && cc.__ua && uOn() ? uRead(cc).concat(keep || []) : lines); } // 단위를 바꿨으면 묶은 값으로 다시 읽는다(keep: 단위와 상관없는 문장)
  function TR(o) { return window.GBR ? GBR.trend(o) : []; }
  function RO(w) { return window.GBR ? GBR.ro(w) : w + '로'; } // 숫자 뒤 '으로/로'
  function lastChange(s) { // 마지막으로 값이 바뀐 달
    for (var i = s.v.length - 1; i > 0; i--) if (Math.round(s.v[i] * 100) !== Math.round(s.v[i - 1] * 100)) return { t: s.t[i], from: s.v[i - 1], to: s.v[i] };
    return null;
  }
  function streakSign(v) { var n = 0, sgn = 0; for (var i = v.length - 1; i >= 0; i--) { var x = v[i] > 0 ? 1 : v[i] < 0 ? -1 : 0; if (!x) break; if (!sgn) sgn = x; if (x !== sgn) break; n++; } return { n: n, s: sgn }; }
  function spanYears(list) { // 이 화면 그래프 자료 가운데 가장 이른 해와 마지막 해(물가 계산기용 1965년 자료는 빼고)
    var a = 9999, b = 0;
    (list || Object.keys(D.nat).filter(function (k) { return k !== 'cpi_all'; }).map(function (k) { return D.nat[k]; })).forEach(function (s) {
      if (s && s.t && s.t.length) { a = Math.min(a, +s.t[0].slice(0, 4)); b = Math.max(b, +s.t[s.t.length - 1].slice(0, 4)); }
    });
    return a > b ? [2015, new Date().getFullYear()] : [a, b];
  }
  function spanMonths(list) { // 이 그래프 자료의 첫 달과 마지막 달(물가 계산기용 1965년 자료는 빼고)
    var a = null, b = null;
    (list || Object.keys(D.nat).filter(function (k) { return k !== 'cpi_all'; }).map(function (k) { return D.nat[k]; })).forEach(function (s) {
      if (s && s.t && s.t.length) { var f = s.t[0], l = s.t[s.t.length - 1]; if (a == null || f < a) a = f; if (b == null || l > b) b = l; }
    });
    return a == null ? ['201501', tOf(mi(String(new Date().getFullYear()) + '01'))] : [a, b];
  }
  function monthKeys(a, b) { var out = []; for (var m = mi(a); m <= mi(b); m++) out.push(tOf(m)); return out; }
  var PRE_M = [[3, '최근 3개월'], [6, '6개월'], [12, '1년'], [36, '3년'], [60, '5년'], [120, '10년'], [240, '20년'], [0, '전체']];
  function rangeBar(parent, redraw, yy, mm) { // 그래프 기간: 빠른 단추(3개월~전체) + 달 단위 직접 고르기 + 두 손잡이 막대(assets/site.js GBQ.period)
    mm = mm || (yy ? [yy[0] + '01', null] : spanMonths());
    if (!mm[1]) mm = [mm[0], spanMonths()[1]];
    if (!Q) return null;
    var e = effM(mm);
    var w = Q.period(parent, { ts: monthKeys(mm[0], mm[1]), freq: 'M', a: e[0], b: e[1], pre: st.m0 != null || st.y0 != null ? null : st.range, presets: PRE_M, u: UU(),
      onChange: function (v) { if (v.pre != null) { st.range = v.pre; st.m0 = st.m1 = null; } else { st.m0 = v.a; st.m1 = v.b; } st.y0 = st.y1 = null; redraw(); econHash(cur); } });
    Q.ubar(parent, { v: UU(), nat: 'M', onChange: function (u) { st.u = u === 'M' ? '' : u; if (st.m0 == null && st.y0 == null) st.range = Q.upre(st.range, PRE_M, UU(), 'M'); redraw(); econHash(cur); } }); // 단위: 월 → 분기 → 반기 → 연
    return w;
  }
  function effM(mm, s0) { // 기간 조건 → [시작 달, 끝 달](그래프에 보이는 달)
    var s = s0 || st, a = mm[0], b = mm[1];
    if (s.m0 != null) return [s.m0 > a ? s.m0 : a, s.m1 < b ? s.m1 : b];
    if (s.y0 != null) return [String(s.y0) + '01' > a ? String(s.y0) + '01' : a, String(s.y1) + '12' < b ? String(s.y1) + '12' : b];
    if (Q && s === st && uOn()) { var ts = monthKeys(a, b), rg = Q.urange(ts, UU(), 'M')(Q.upre(s.range || 0, PRE_M, UU(), 'M')); return [ts[rg[0]], ts[rg[1]]]; } // 고른 단위 경계에 맞춘 빠른 단추
    return [s.range ? (tOf(mi(b) - s.range + 1) > a ? tOf(mi(b) - s.range + 1) : a) : a, b];
  }
  function perEnc(s) { s = s || st; return s.m0 != null ? s.m0 + '-' + s.m1 : 'p' + (s.range || 0); }
  /* ── 단위(월 → 분기 → 반기 → 연, assets/site.js GBQ.agg) ──
     그래프 계열마다 묶는 방법을 적어 둔다: rule 'sum'(금액·건수) · 'end'(월말 값·잔량) · 'avg'(지수·금리·가격) · 'cum'(변동률 누적) · 'yoy'(base 원계열을 baseRule로 묶어 1년 전 대비)
     단위를 바꾸면 그래프·표로 보기·그래프 읽기·CSV 가 모두 묶은 값으로 바뀐다(월 단위일 때는 지금과 같음). */
  function UU() { return Q ? Q.ueff(st.u, 'M') : 'M'; }
  function uOn() { return UU() !== 'M'; }
  function uWin(list) { // 고른 기간 → [시작 달, 끝 달](빠른 단추는 고른 단위 경계에 맞춤)
    var mm = spanMonths(list), ts = monthKeys(mm[0], mm[1]);
    if (st.m0 != null) return [st.m0, st.m1];
    if (st.y0 != null) return [st.y0 + '01', st.y1 + '12'];
    var r = Q.urange(ts, UU(), 'M')(Q.upre(st.range || 0, PRE_M, UU(), 'M')); return [ts[r[0]], ts[r[1]]];
  }
  function uList(box, list, o) { // 계열 → 묶은 계열(카드에 남겨 표로 보기·그래프 읽기·CSV·자동 검증이 같은 값을 쓴다)
    var c = box && box.closest ? box.closest('.chart-card, .ec-card') : null, W = uWin(list), U = UU(), span = Q.pkSpan(W[0], W[1], 'M');
    return list.map(function (s) {
      var opt = { nat: 'M', u: U, rule: s.rule || o.rule || 'avg', base: s.base || null, baseRule: s.br || 'avg', a: W[0], b: W[1] };
      var A = Q.agg({ t: s.t, v: s.v }, opt), x = { s: s, name: s.rn || s.name, A: A, d: s.td == null ? (o.td == null ? 1 : o.td) : s.td, unit: s.ru != null ? s.ru : (o.unit || ''), kind: s.kind || o.kind, bn: s.bn, src: { t: s.t, v: s.v }, base: s.base || null, a: W[0], b: W[1] };
      opt.a = opt.b = null; x.F = Q.agg({ t: s.t, v: s.v }, opt); // CSV: 자료 전체 기간
      if (c && !s.noRead) { (c.__ua = c.__ua || []).push(x); c.__uu = U; c.__us = span; Q.ureg(c, x, span); }
      return x;
    });
  }
  function uRead(c) { return Q.uread(c.__ua, { span: c.__us }); }

  /* ── 조회(assets/site.js GBQ): 화면 조건 줄의 「조회」와 카드(세부 항목)별 조건 ── */
  var Q = window.GBQ, SCR = null;
  function fullNm(r) { return r === '전남광주' ? '전남광주통합특별시' : r === '전국' ? '전국' : Q ? Q.full(r) : r; }
  function effY(yy, s) { // 기간 조건 → [시작 연도, 끝 연도](그래프에 보이는 해)
    s = s || st;
    if (s.y0 != null) return [s.y0, s.y1];
    return [s.range ? Math.max(yy[0], yy[1] - Math.max(1, Math.ceil(s.range / 12)) + 1) : yy[0], yy[1]]; // 1년이 안 되는 기간(3·6개월)도 연 자료는 마지막 해 1년
  }
  function perLab(mm) { var e = effM(mm); return Q.pkSpan(e[0], e[1], 'M'); } // 정확한 기간(예: 2021.11~2026.10)
  function withQ(key, id, fn) { // 카드 하나를 그 카드에서 고른 조건(지역·기간·조사 연도)으로 그린다
    var o = Q && Q.ovOf(key, id), s = { range: st.range, y0: st.y0, y1: st.y1, m0: st.m0, m1: st.m1, reg: st.reg, hyr: st.hyr, u: st.u };
    SCR = s;
    if (o) {
      if (o.per) { var pm = /^p(\d+)$/.exec(o.per); st.y0 = st.y1 = null; if (pm) { st.range = +pm[1]; st.m0 = st.m1 = null; } else { var ab = o.per.split('-'); st.m0 = ab[0]; st.m1 = ab[1]; } }
      if (o.reg) st.reg = o.reg; if (o.hyr) st.hyr = o.hyr; if (o.u) st.u = o.u;
    }
    try { return fn(o || {}); } finally { st.range = s.range; st.y0 = s.y0; st.y1 = s.y1; st.m0 = s.m0; st.m1 = s.m1; st.reg = s.reg; st.hyr = s.hyr; st.u = s.u; SCR = null; }
  }
  function qre() { var y = window.scrollY; show(cur); window.scrollTo(0, y); }
  /* 카드 조건 띠: o {yy:[첫 해, 끝 해](기간을 고를 때), regs:[[값, 이름]](지역을 고를 때), lab:[앞, 뒤 문구], extra:[필드], note} */
  function cardQ(c, key, id, o) {
    if (!Q || !c) return;
    var scr = SCR || st, f = [], base = {}, parts = [];
    if (o.regs) { f.push({ k: 'reg', label: '지역', opts: o.regs, v: st.reg }); base.reg = scr.reg; parts.push(o.regLab || fullNm(st.reg)); }
    (o.pre || []).forEach(function (x) { parts.push(x); });
    if (o.mm) { // 기간: 그 카드 자료의 첫 달~마지막 달 안에서
      if (o.ru) { f.push({ k: 'u', type: 'unit', nat: 'M', v: UU() }); base.u = Q.ueff(scr.u, 'M'); } // 단위: 월 → 분기 → 반기 → 연
      f.push({ k: 'per', label: '기간', type: 'period', ts: monthKeys(o.mm[0], o.mm[1]), freq: 'M', presets: PRE_M, v: perEnc(st), uk: o.ru ? 'u' : null });
      base.per = perEnc(scr); parts.push(perLab(o.mm));
      if (o.ru) parts.push(Q.ulab(UU(), o.ru));
    }
    (o.extra || []).forEach(function (x) { f.push(x); base[x.k] = x.base; });
    (o.post || []).forEach(function (x) { parts.push(x); });
    Q.card(c, { key: key, id: id, title: o.title, fields: f, base: base, label: Q.lab.apply(null, parts), note: o.note, after: o.after, redraw: qre, view: o.view || null });
  }
  function regOpts(list) { return list.map(function (r) { return [r, fullNm(r)]; }); }

  /* ── 보기 설정(assets/site.js GBQ.card view): 카드마다 고를 수 있는 지표 ──
     이 화면이 이미 불러온 공표 자료만 고르게 하고, 지표마다 종류(값 변환을 정함)·묶는 방법(월→분기·반기·연)·자료를 적는다.
     처음 보기(기본)는 지금 그래프 그대로이고, 첫 지표는 그 카드가 그리는 묶음이다. */
  var ESRC = '한국은행 경제통계시스템(ECOS)';
  function vm(k, name, short, type, rule, unit, d, srcT, ser, x) { var o = { k: k, name: name, short: short, type: type, rule: rule, unit: unit, d: d, src: srcT, ser: ser }; if (x) for (var j in x) o[j] = x[j]; return o; }
  function vS(s, name, f, d) { return s && s.t && s.t.length ? [{ name: name, t: s.t, v: f ? s.v.map(f) : s.v, d: d }] : []; }
  function eokV(x) { return x / 100000; } // 천 달러 → 억 달러
  var NMD = {
    cpi: ['소비자물가지수(총지수, 2020=100)', '소비자물가지수', 'index', 'avg', '', 1, '「소비자물가지수」(901Y009)'],
    cpi_A: ['소비자물가지수: 식료품·비주류음료(2020=100)', '식료품·비주류음료', 'index', 'avg', '', 1, '「소비자물가지수」(901Y009)'],
    cpi_D: ['소비자물가지수: 주거·수도·전기·연료(2020=100)', '주거·수도·전기·연료', 'index', 'avg', '', 1, '「소비자물가지수」(901Y009)'],
    cpi_G: ['소비자물가지수: 교통(2020=100)', '교통', 'index', 'avg', '', 1, '「소비자물가지수」(901Y009)'],
    cpi_K: ['소비자물가지수: 음식·숙박(2020=100)', '음식·숙박', 'index', 'avg', '', 1, '「소비자물가지수」(901Y009)'],
    ppi: ['생산자물가지수(총지수, 2020=100)', '생산자물가지수', 'index', 'avg', '', 1, '「생산자물가지수」(404Y014)'],
    mpi: ['수입물가지수(원화 기준, 2020=100)', '수입물가지수', 'index', 'avg', '', 1, '「수입물가지수」(401Y015)'],
    xpi: ['수출물가지수(원화 기준, 2020=100)', '수출물가지수', 'index', 'avg', '', 1, '「수출물가지수」(402Y014)'],
    rate: ['한국은행 기준금리(연%)', '기준금리', 'rate', 'end', '%', 2, '「한국은행 기준금리」(722Y001)'],
    fx_0000001: ['원/미국 달러 환율(매매기준율 월평균)', '원/달러', 'price', 'avg', '원', 1, '「주요국 통화의 대원화환율」(731Y004)'],
    fx_0000053: ['원/중국 위안 환율(매매기준율 월평균)', '원/위안', 'price', 'avg', '원', 2, '「주요국 통화의 대원화환율」(731Y004)'],
    fx_0000002: ['원/일본 엔(100엔) 환율(매매기준율 월평균)', '원/100엔', 'price', 'avg', '원', 1, '「주요국 통화의 대원화환율」(731Y004)'],
    fx_0000003: ['원/유로 환율(매매기준율 월평균)', '원/유로', 'price', 'avg', '원', 1, '「주요국 통화의 대원화환율」(731Y004)'],
    kospi: ['코스피 지수(월말 종가, 1980.1.4=100)', '코스피', 'price', 'end', '', 2, '「주식시장(월,년)」(901Y014)'],
    kosdaq: ['코스닥 지수(월말 종가, 1996.7.1=1,000)', '코스닥', 'price', 'end', '', 2, '「주식시장(월,년)」(901Y014)'],
    exp: ['수출(통관 기준, 억 달러)', '수출', 'flow', 'sum', '억 달러', 0, '「수출입 총괄」(901Y118)', eokV],
    imp: ['수입(통관 기준, 억 달러)', '수입', 'flow', 'sum', '억 달러', 0, '「수출입 총괄」(901Y118)', eokV],
    esi: ['경제심리지수(순환변동치)', '경제심리지수', 'pt', 'avg', '', 1, '「경제심리지수」(513Y001)'],
    ccsi: ['소비자심리지수', '소비자심리지수', 'pt', 'avg', '', 1, '「소비자동향조사」(511Y002)'],
    bsi_C0000: ['제조업 업황 BSI(실적)', '제조업 BSI', 'pt', 'avg', '', 0, '「기업경기실사지수」(512Y013)'],
    bsi_Y9900: ['비제조업 업황 BSI(실적)', '비제조업 BSI', 'pt', 'avg', '', 0, '「기업경기실사지수」(512Y013)'],
    bsi_99988: ['전산업 업황 BSI(실적)', '전산업 BSI', 'pt', 'avg', '', 0, '「기업경기실사지수」(512Y013)']
  };
  function NM(k) { // 전국 지표 하나
    var x = NMD[k];
    if (!x && /^cm_/.test(k) && N(k)) { var s0 = N(k); x = [cmName(k) + ' 국제 가격(' + s0.unit + ')', cmName(k), 'price', 'avg', s0.unit, cmDec(s0.v[s0.v.length - 1]), '「국제상품가격」(902Y003, 원자료: 국제통화기금)']; }
    if (!x || !N(k)) return null;
    return vm(k, x[0], x[1], x[2], x[3], x[4], x[5], ESRC + ' ' + x[6], function () { return vS(N(k), x[1], x[7]); });
  }
  function balM() { // 무역수지(수출 − 수입): 음수가 있어 증감률·지수는 쓰지 않는다
    var ex = N('exp'), im = N('imp'); if (!ex || !im) return null;
    return vm('bal', '무역수지(수출 − 수입, 억 달러)', '무역수지', 'flow', 'sum', '억 달러', 0, ESRC + ' 「수출입 총괄」(901Y118)', function () { var b = { t: [], v: [] }; ex.t.forEach(function (t, i) { var m = at(im, t); if (m != null) { b.t.push(t); b.v.push((ex.v[i] - m) / 100000); } }); return [{ name: '무역수지', t: b.t, v: b.v }]; }, { tf: ['raw', 'cum'], kind: 'diff' }); // 흑자·적자: 변화는 증감률 대신 차이(억 달러)
  }
  function combo(k, name, short, keys, x) { // 이 카드가 처음 그리는 묶음(같은 종류 계열 여럿). sm: 단위·크기가 달라 원값은 작은 그래프 여럿으로
    var ms = keys.map(NM).filter(Boolean); if (ms.length < 2) return ms[0] || null;
    var srcs = []; ms.forEach(function (m) { var t = m.src.replace(ESRC + ' ', ''); if (srcs.indexOf(t) < 0) srcs.push(t); });
    return vm(k, name, short, ms[0].type, ms[0].rule, ms[0].unit, ms[0].d, ESRC + ' ' + srcs.join('·'), function () {
      return [].concat.apply([], ms.map(function (m) { var a = m.ser(); if (a[0] && x && x.sm) { a[0].unit = m.unit; a[0].d = m.d; } return a.slice(0, 1); }));
    }, Object.assign({ multi: true }, x || {}));
  }
  function vNat(list, ms, m0, t0) { // 전국 카드(비교 지역 없음)
    if (!Q) return null; ms = ms.filter(Boolean); if (!ms.length) return null;
    var W = uWin(list.filter(Boolean));
    return { kind: 'ts', nat: 'M', u: UU(), win: W, span: Q.pkSpan(W[0], W[1], 'M'), reg: '00', regName: '전국', ms: ms, m: ms.some(function (m) { return m.k === m0; }) ? m0 : ms[0].k, t: t0 || 'raw' };
  }
  /* 지역 금융·부동산 지표(시도): 한국은행 지역 통계 */
  var RMD = {
    dq_hh: ['은행 가계대출 연체율(%)', '가계대출 연체율', 'rate', 'end', '%', 2, '「예금은행 지역별 연체율」(141Y005)'],
    dq_sme: ['은행 중소기업대출 연체율(%)', '중소기업대출 연체율', 'rate', 'end', '%', 2, '「예금은행 지역별 연체율」(141Y005)'],
    dq_all: ['은행 원화대출금 연체율(%)', '원화대출금 연체율', 'rate', 'end', '%', 2, '「예금은행 지역별 연체율」(141Y005)'],
    hh_loan: ['예금은행 가계대출 잔액(십억 원)', '가계대출 잔액', 'stock', 'end', '십억 원', 0, '「예금은행 지역별 가계대출」(151Y003)', { pc: 1e5, pcu: '만 원', pcl: '1인당', pcd: 0 }],
    loan: ['예금은행 원화대출금 잔액(십억 원)', '원화대출금 잔액', 'stock', 'end', '십억 원', 0, '「예금은행 지역별 원화대출금」(141Y003)', { pc: 1e5, pcu: '만 원', pcl: '1인당', pcd: 0 }],
    land: ['지가변동률(전월 대비, %)', '지가변동률', 'chg', 'cum', '%', 3, '「지가변동률」(901Y064, 한국부동산원)'],
    unsold: ['미분양주택(호)', '미분양주택', 'stock', 'end', '호', 0, '「미분양주택현황」(901Y074, 국토교통부)', { pc: 1e4, pcu: '호', pcd: 1 }]
  };
  function RMk(k) { var x = RMD[k]; if (!x || !D.reg[k]) return null; return vm(k, x[0], x[1], x[2], x[3], x[4], x[5], ESRC + ' ' + x[6], function (r) { return vS(R(k, r), x[1]); }, x[7]); }
  function popK(r) { return r === '전남광주' ? ['24', '36'] : (Q && Q.code(r)) || null; } // 시도 → 인구 자료 코드(통합 전남광주는 광주+전남)
  function xsReg(regs, R0, rk0) { // 17개 시도 비교(한 시점): 비교 지표마다 그 지표의 최근 공표 달, 1년 전 같은 달과 함께
    if (!Q) return null;
    function rowsOf(key, f) { // 지표 → 최근 달에 값이 있는 시도
      var tm = null; regs.forEach(function (r) { var l = last(R(key, r)); if (l && (!tm || l.t > tm)) tm = l.t; });
      var rows = []; regs.forEach(function (r) { var s = R(key, r), v = f ? f(s, tm) : at(s, tm); if (v != null && isFinite(v)) rows.push({ k: r, name: Q.short(r) || r, v: v, pv: f ? null : at(s, tOf(mi(tm) - 12)) }); });
      if (rows.some(function (x) { return x.k === '전남광주'; })) rows = rows.filter(function (x) { return x.k !== '광주' && x.k !== '전남'; }); // 통합 뒤에는 통합 전남광주로만(겹쳐 세지 않게)
      return { t: tm, rows: rows, nat: f ? f(R(key, '전국'), tm) : at(R(key, '전국'), tm) };
    }
    function X(k, key, name, short, type, unit, d, x, f) {
      var o = rowsOf(key, f), m = vm(k, name, short, type, 'end', unit, d, ESRC + ' ' + RMD[key][6], null, x);
      m.rows = function () { return o.rows; }; m.at = o.t ? ym(o.t) : ''; m.y = o.t ? +o.t.slice(0, 4) : null; m.prev = !f; m.natV = /^(stock|flow)$/.test(type) ? o.nat : null; m.sum = false; // 구성비 대신 전국 대비 비율
      return o.rows.length >= 3 ? m : null;
    }
    var l12 = function (s, tm) { if (!s) return null; var i = s.t.indexOf(tm); if (i < 11 || mi(s.t[i]) - mi(s.t[i - 11]) !== 11) return null; var k = 1; for (var j = i - 11; j <= i; j++) k *= 1 + s.v[j] / 100; return (k - 1) * 100; };
    var ms = [X('hhg', 'hh_loan', '예금은행 가계대출 잔액(십억 원)', '가계대출 잔액', 'stock', '십억 원', 0, RMD.hh_loan[7]), X('dqh', 'dq_hh', '은행 가계대출 연체율(%)', '가계 연체율', 'rate', '%', 2),
      X('dqs', 'dq_sme', '은행 중소기업대출 연체율(%)', '중소기업 연체율', 'rate', '%', 2), X('land', 'land', '지가 최근 12개월 누적 변동률(%)', '땅값 12개월 변동', 'chg', '%', 2, null, l12),
      X('uns', 'unsold', '미분양주택(호)', '미분양주택', 'stock', '호', 0, RMD.unsold[7])].filter(Boolean);
    if (!ms.length) return null;
    var T0 = { hhg: 'yoy', dqh: 'raw', dqs: 'raw', land: 'raw', uns: 'yoyd' };
    return { kind: 'xs', focus: R0, popKey: popK, unitWord: '시도', colName: '시도', ms: ms, m: rk0, t: T0[rk0] || 'raw', g: 'rank' };
  }
  function vReg(list, keys, m0, t0, regs) { // 시도 카드: 비교 지역(전국·다른 시도 4곳까지)·지역 순위
    if (!Q) return null; var ms = keys.map(RMk).filter(Boolean); if (!ms.length) return null;
    var W = uWin(list.filter(Boolean)), rr = [['전국', '전국']].concat(regs.filter(function (r) { return r !== '전국'; }).map(function (r) { return [r, Q.short(r) || r]; }));
    return { kind: 'ts', nat: 'M', u: UU(), win: W, span: Q.pkSpan(W[0], W[1], 'M'), reg: st.reg, regName: Q.short(st.reg) || st.reg, regs: rr, nat0: '전국', c0: ['전국'], popKey: popK, dedupe: [['전남광주', ['광주', '전남']]], ms: ms, m: m0, t: t0 || 'raw' };
  }
  function econHash(tab) { if (Q) Q.hset('econ' + (tab ? '/' + tab : ''), { r: tab === 'region' || tab === 'prices' ? Q.code(st.reg) || st.reg : '', p: perEnc() === 'p60' ? '' : perEnc(), u: st.u || '' }); }
  var regInit = false, uInit = false;
  function regFromHash(raw) { // 주소의 r=(시도 코드나 이름) → 이 메뉴의 지역. 주소에 없으면 다른 메뉴에서 고른 시도를 이어 쓴다
    if (!Q) return;
    var q = Q.hq(raw), r = q.r ? (Q.code(q.r) ? Q.short(q.r) : q.r) : '';
    if (!r) { var g = Q.reg.get(); if (g && g !== '00') r = Q.short(g); } // 주소에 지역이 없으면(메뉴에서 들어옴) 마지막으로 고른 시도
    regInit = true;
    if (r && D && D.reg.hh_loan.regions[r] && r !== '전국') { st.reg = r; Q.reg.set(r); }
    if (/^[MQHY]$/.test(q.u || '')) st.u = q.u === 'M' ? '' : q.u; else if (!uInit && /^[QHY]$/.test(Q.u0())) st.u = Q.u0(); // 주소의 단위(없으면 고른 단위를 이어 씀)
    uInit = true;
    if (q.p) { var pm = /^p(\d+)$/.exec(q.p), ab = q.p.split('-'); st.y0 = st.y1 = null; if (pm) { st.range = +pm[1]; st.m0 = st.m1 = null; } else if (/^\d{6}$/.test(ab[0]) && /^\d{6}$/.test(ab[1] || '')) { st.m0 = ab[0] < ab[1] ? ab[0] : ab[1]; st.m1 = ab[0] < ab[1] ? ab[1] : ab[0]; } } // 주소의 기간
  }
  /* 지역 경로 줄(assets/site.js GBQ.path): 전국(경제 동향 한눈에) › 5극3특 권역 › 시도 */
  function econPath(body, tab, regs) {
    if (!Q || !Q.path) return;
    var cd = function (r) { return r === '전남광주' ? '19' : Q.code(r); };
    var sds = (regs || Object.keys(D.reg.hh_loan.regions)).map(cd).filter(function (c) { return c && c !== '00'; });
    Q.path(body, { at: tab ? 'sd' : 'all', sd: tab ? cd(st.reg) : null, has: { all: true, sd: true }, sds: sds,
      go: function (lv, c) {
        if (lv === 'all') { location.hash = 'econ'; return; }
        st.reg = c === '19' ? '전남광주' : Q.short(c); Q.reg.set(st.reg);
        if (!tab) { location.hash = 'econ/region/r=' + c; return; }
        var y = window.scrollY; show(tab); window.scrollTo(0, y);
      },
      depth: !tab ? '이 화면은 전국 자료 · 시도를 고르면 지역 경기·금융 화면으로'
        : tab === 'prices' ? '공표 깊이: 소비자물가는 시도까지 · 밥상물가는 경상북도 시군까지'
        : '공표 깊이: 시도까지(시군구 없음) · 지역 기업경기(BSI)는 포항·강릉·목포도 따로 조사' });
  }
  function condBar(body, key, rows, describe) { // 화면 조건 묶음(지역·기간) + 끝에 「조회」
    var w = el('div', 'ec-cond'); rows.forEach(function (r) { if (r) w.appendChild(r); }); body.appendChild(w);
    if (Q) Q.bar(rows[rows.length - 1], { key: key, apply: function () { Q.reg.set(st.reg); qre(); }, describe: describe });
    return w;
  }

  /* ── 소비자물가 품목(따로 불러옴) ───────── */
  var CI = null, ciLoading = null;
  function loadItems() {
    if (CI) return Promise.resolve(CI);
    if (!ciLoading) ciLoading = fetch('data/ecos/cpi_items.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
      var by = {}, kids = {};
      d.items.forEach(function (r) {
        by[r.c] = r; (kids[r.p] = kids[r.p] || []).push(r.c);
        if (!r.t) { var t = [], m = mi(r.s); for (var i = 0; i < r.v.length; i++) t.push(tOf(m + i)); r.t = t; }
      });
      CI = { meta: d.meta, by: by, kids: kids, items: d.items };
      return CI;
    }, function (e) { ciLoading = null; throw e; });
    return ciLoading;
  }
  function pathOf(c) { var out = [], r = CI.by[c], g = 0; while (r && r.p && r.p !== '0' && CI.by[r.p] && g++ < 8) { r = CI.by[r.p]; out.unshift(r.n); } return out; }
  function short(n) { return n.replace(/ 및 /g, '·').replace(/\s+/g, ' '); }
  function itemView(box, cy, redraw) {
    box.textContent = '';
    var tot = CI.by['0'], lastT = tot ? tot.t[tot.t.length - 1] : cy.t[cy.t.length - 1];
    if (!CI.by[st.item]) st.item = 'A';
    var cur = CI.by[st.item];
    // 찾기
    var ctl = el('div', 'ec-item-ctl');
    var sw = el('div', 'ec-item-find'), inp = el('input'); inp.type = 'search'; inp.placeholder = '품목 찾기 · 예: 쌀, 라면, 휘발유, 전기료'; inp.setAttribute('aria-label', '품목 이름으로 찾기'); inp.autocomplete = 'off';
    var res = el('div', 'ec-item-res'); res.hidden = true;
    sw.appendChild(inp); sw.appendChild(res); ctl.appendChild(sw);
    inp.addEventListener('input', function () {
      var q = inp.value.replace(/\s+/g, ''); res.textContent = '';
      if (!q) { res.hidden = true; return; }
      var hits = CI.items.filter(function (r) { return r.c !== '0' && r.n.replace(/\s+/g, '').indexOf(q) >= 0; })
        .sort(function (a, b) { return (a.e === lastT ? 0 : 1) - (b.e === lastT ? 0 : 1) || a.n.length - b.n.length; }).slice(0, 14);
      if (!hits.length) res.appendChild(el('p', 'ec-item-none', '"' + inp.value + '" 품목이 없습니다.'));
      hits.forEach(function (r) {
        var bt = el('button', 'ec-item-hit'); bt.type = 'button';
        bt.appendChild(el('b', null, r.n)); bt.appendChild(el('span', null, pathOf(r.c).map(short).join(' › ') + (r.e !== lastT ? ' · ' + r.e.slice(0, 4) + '년 공표 종료' : '')));
        bt.addEventListener('click', function () { st.item = r.c; redraw(); });
        res.appendChild(bt);
      });
      res.hidden = false;
    });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Escape') { inp.value = ''; res.hidden = true; } if (e.key === 'Enter') { var f = res.querySelector('.ec-item-hit'); if (f) f.click(); } });
    // 대분류 단추
    var tops = (CI.kids['0'] || []).map(function (c) { return [c, short(CI.by[c].n)]; });
    var topOf = st.item; while (CI.by[topOf] && CI.by[topOf].p && CI.by[topOf].p !== '0') topOf = CI.by[topOf].p;
    chips(ctl, tops, topOf, function (c) { st.item = c; redraw(); }, '대분류');
    box.appendChild(ctl);
    // 고른 품목 설명
    var iy = yoy(cur), li = last(iy), w0 = cur.w ? +cur.w : null;
    var hd = el('div', 'ec-item-hd');
    var nm = el('div', 'ec-item-nm'); nm.appendChild(el('span', 'ec-item-path', pathOf(cur.c).map(short).join(' › ') || '소비자물가'));
    nm.appendChild(el('b', null, cur.n)); hd.appendChild(nm);
    var facts = el('div', 'ec-item-facts');
    function fact(k, v) { var f = el('span'); f.appendChild(el('small', null, k)); f.appendChild(el('b', null, v)); facts.appendChild(f); }
    fact('최근 상승률(' + (li ? ym(li.t) : '–') + ')', li ? sg(li.v, 1) + '%' : '–');
    var t5 = tOf(mi(cur.t[cur.t.length - 1]) - 60), p5 = at(cur, t5);
    fact('5년 전보다', p5 ? sg((cur.v[cur.v.length - 1] / p5 - 1) * 100, 1) + '%' : '–');
    fact('가중치', w0 != null && isFinite(w0) ? fmt(w0, w0 < 1 ? 1 : 0) + ' / 1,000' : '–');
    fact('공표 기간', ym(cur.t[0]).replace(' ', ' ') + ' ~ ' + (cur.e === lastT ? '현재' : ym(cur.e)));
    hd.appendChild(facts); box.appendChild(hd);
    legend(box, [['전체(총지수)', 'b'], [cur.n, 'a']]);
    tchart(chartBox(box), [{ name: '전체', rn: '소비자물가 상승률(전체)', t: cy.t, v: cy.v, cls: 'b', rule: 'yoy', base: N('cpi'), bn: '지수' }, { name: cur.n, rn: cur.n + ' 상승률', t: iy.t, v: iy.v, cls: 'a', rule: 'yoy', base: cur, bn: '지수' }], P({ unit: '%', td: 1, kind: 'rate', ref: [{ v: 0 }], aria: cur.n + '과 전체 소비자물가 상승률' }));
    // 최근 1년 많이 오른·내린 품목(가장 아래 단계 품목만)
    var leaves = CI.items.filter(function (r) { return r.c !== '0' && !CI.kids[r.c] && r.e === lastT; });
    var rows = [];
    leaves.forEach(function (r) { var n = r.v.length, p = at(r, tOf(mi(lastT) - 12)); if (p) rows.push({ c: r.c, label: r.n, v: (r.v[n - 1] / p - 1) * 100 }); });
    if (rows.length > 10) {
      var g2 = el('div', 'ec-item-rank'), todo = []; box.appendChild(g2); // 칸을 모두 붙인 뒤에 그려야 막대 그림이 칸 너비에 맞는다
      [['많이 오른 품목', rows.slice().sort(function (a, b) { return b.v - a.v; }).slice(0, 10)], ['많이 내린 품목', rows.slice().sort(function (a, b) { return a.v - b.v; }).slice(0, 10)]].forEach(function (x) {
        var col = el('div', 'ec-item-rk'); col.appendChild(el('p', 'ec-sub-t', x[0] + ' 10 · ' + ym(lastT) + ', 1년 전 대비'));
        var cb = el('div', 'chart'); col.appendChild(cb); g2.appendChild(col);
        todo.push([cb, x[1].map(function (r) { return { label: r.label, v: r.v, hi: r.c === st.item, on: function () { st.item = r.c; redraw(); } }; }), { fmt: function (v) { return sg(v, 1) + '%'; }, name: '1년 전 대비', aria: x[0] }]);
      });
      todo.forEach(function (x) { hbars(x[0], x[1], x[2]); });
      box.appendChild(el('p', 'note', '막대를 누르면 그 품목으로 바뀝니다. 가장 아래 단계 품목 ' + fmt(rows.length) + '개 가운데 고른 것입니다.'));
    }
    // 그래프 읽기
    var L = [], G = window.GBR;
    if (G && li) {
      var tl = at(cy, li.t), s1 = ym(li.t) + ' ' + G.jo(cur.n, '은', '는') + ' 1년 전보다 **' + fmt(Math.abs(li.v), 1) + '% ' + (Math.round(li.v * 10) === 0 ? '변화 없음' : li.v > 0 ? '상승' : '하락') + '**';
      if (cur.c !== '0' && tl != null) { var g = Math.round(li.v * 10) / 10 - Math.round(tl * 10) / 10; g = Math.round(g * 10) / 10; s1 += ', 전체 물가 상승률(' + fmt(tl, 1) + '%)보다 ' + (g === 0 ? '높지도 낮지도 않음' : fmt(Math.abs(g), 1) + '%p ' + (g > 0 ? '높음' : '낮음')); }
      L.push(s1);
      if (p5) L.push('5년 전(' + ym(t5) + ')보다 가격 수준(지수)이 ' + fmt(Math.abs((cur.v[cur.v.length - 1] / p5 - 1) * 100), 1) + '% ' + (cur.v[cur.v.length - 1] >= p5 ? '높음' : '낮음'));
      var W = win(iy);
      if (W.v.length >= 6) { var mx = Math.max.apply(null, W.v), mn = Math.min.apply(null, W.v); L.push('고른 기간(' + winLab() + ') 상승률 최고는 ' + ym(W.t[W.v.indexOf(mx)]) + ' ' + sg(mx, 1) + '%, 최저는 ' + ym(W.t[W.v.indexOf(mn)]) + ' ' + sg(mn, 1) + '%'); }
      if (rows.length > 10) {
        var up = rows.slice().sort(function (a, b) { return b.v - a.v; }).slice(0, 3), dn = rows.slice().sort(function (a, b) { return a.v - b.v; }).slice(0, 3);
        L.push(ym(lastT) + ' 가장 많이 오른 품목은 ' + up.map(function (r) { return r.label + '(' + sg(r.v, 1) + '%)'; }).join(', ') + ', 가장 많이 내린 품목은 ' + dn.map(function (r) { return r.label + '(' + sg(r.v, 1) + '%)'; }).join(', '));
      }
      read(box.parentNode, L, rows.length > 10 ? L.slice(-1) : []); // 많이 오른·내린 품목(그달 기준)은 단위와 상관없이 남긴다
    }
  }

  /* ── 1. 경제 동향 한눈에 ─────────────── */
  function kpi(grid, o) {
    var k = el('article', 'ec-kpi');
    var hd = el('div', 'ec-kpi-h'); hd.appendChild(el('span', 'ec-kpi-l', o.label)); hd.appendChild(el('span', 'ec-kpi-t', o.when)); k.appendChild(hd);
    var vv = el('p', 'ec-kpi-v'); vv.appendChild(document.createTextNode(o.value)); if (o.unit) vv.appendChild(el('small', null, o.unit)); k.appendChild(vv);
    var dl = el('p', 'ec-kpi-d ' + (o.dir > 0 ? 'up' : o.dir < 0 ? 'dn' : 'eq'));
    dl.appendChild(el('span', 'ec-arr', o.dir > 0 ? '▲' : o.dir < 0 ? '▼' : '■')); dl.appendChild(document.createTextNode(o.delta)); k.appendChild(dl);
    if (o.s) spark(k, o.s, o.cls || 'b', 36);
    k.appendChild(el('p', 'ec-kpi-s', o.src));
    grid.appendChild(k);
  }
  /* 국제 원자재 가격(902Y003): 금을 먼저, 그다음 원유(두바이·브렌트·WTI), 나머지는 한국은행 항목 순서 */
  var CMN = { '010101': '원유(WTI)', '010102': '원유(두바이)', '010103': '원유(브렌트)' };
  function cmKeys() {
    var ks = D ? Object.keys(D.nat).filter(function (k) { return k.indexOf('cm_') === 0 && D.nat[k].t && D.nat[k].t.length; }) : [];
    var first = ['cm_040101', 'cm_010102', 'cm_010103', 'cm_010101'];
    return first.filter(function (k) { return ks.indexOf(k) >= 0; }).concat(ks.filter(function (k) { return first.indexOf(k) < 0; }).sort());
  }
  function cmName(k) { return CMN[k.slice(3)] || (D.nat[k] ? D.nat[k].name : k); }
  function cmDec(v) { return Math.abs(v) >= 1000 ? 0 : 2; }
  function natTable() { // 보고서용 '주요 지표 한눈에' 표: 최근 값과 1년 전 같은 달
    var rows = [];
    function row(name, s, d, u, kind) {
      if (!s || !s.t.length) return;
      var l = last(s), p = at(s, tOf(mi(l.t) - 12)), ch = '–';
      if (p != null) ch = kind === 'pct' ? sg((l.v / p - 1) * 100, 1) + '%' : sg(Math.round((l.v - p) * Math.pow(10, d)) / Math.pow(10, d), d) + (u === '%' ? '%p' : u === '' ? 'p' : u);
      rows.push([name, ym(l.t), fmt(l.v, d) + u, p == null ? '–' : fmt(p, d) + u, ch]);
    }
    var ex = N('exp'), im = N('imp'), toE = function (s) { return s ? { t: s.t, v: s.v.map(function (x) { return x / 100000; }) } : null; };
    var bal = { t: [], v: [] }; if (ex && im) ex.t.forEach(function (t, i) { var m = at(im, t); if (m != null) { bal.t.push(t); bal.v.push((ex.v[i] - m) / 100000); } });
    row('소비자물가 상승률(1년 전 대비)', yoy(N('cpi')), 1, '%');
    row('생산자물가 상승률(1년 전 대비)', yoy(N('ppi')), 1, '%');
    var GM = window.GBK && window.GBK.ready() ? window.GBK : null, bD = GM && GM.latest('base');
    if (bD) rows.push(['한국은행 기준금리', GM.dot(bD.t) + ' 기준', fmt(bD.v, 2) + '%', bD.y1 == null ? '–' : fmt(bD.y1, 2) + '%', bD.y1 == null ? '–' : sg(Math.round((bD.v - bD.y1) * 100) / 100, 2) + '%p']); // 일별 자료(바뀐 날 바로 반영)
    else row('한국은행 기준금리', N('rate'), 2, '%');
    row('원/달러 환율(월평균)', N('fx_0000001'), 1, '원', 'pct');
    row('수출(통관)', toE(ex), 0, '억 달러', 'pct');
    row('수입(통관)', toE(im), 0, '억 달러', 'pct');
    row('무역수지', bal, 0, '억 달러');
    row('코스피(월말)', N('kospi'), 2, '', 'pct');
    [['cm_040101', '국제 금 가격(달러/트로이온스)'], ['cm_010102', '원유 두바이(달러/배럴)'], ['cm_010103', '원유 브렌트(달러/배럴)'], ['cm_010101', '원유 WTI(달러/배럴)']].forEach(function (x) { row(x[1], N(x[0]), 2, '', 'pct'); });
    row('경제심리지수', N('esi'), 1, '');
    row('소비자심리지수', N('ccsi'), 1, '');
    row('제조업 업황 BSI', N('bsi_C0000'), 0, '');
    row('비제조업 업황 BSI', N('bsi_Y9900'), 0, '');
    return { h: '주요 지표 한눈에', head: ['지표', '기준 시점', '최근 값', '1년 전', '변화'], widths: [3.4, 1.7, 1.8, 1.8, 1.5], rows: rows,
      src: '한국은행 경제통계시스템(ECOS). 변화는 비율 지표는 %p, 지수는 p, 금액·환율·주가·원자재 가격은 1년 전 대비 증감률(%). 원자재 가격 원자료는 국제통화기금(IMF)' };
  }
  function nationView(body) {
    econPath(body, '');
    var cpi = N('cpi'), cy = yoy(cpi), rate = N('rate'), fx = N('fx_0000001'), ex = N('exp'), im = N('imp'), exy = yoy(ex), esi = N('esi'), cc = N('ccsi');
    var lc = last(cy), lr = last(rate), lf = last(fx), le = last(ex), ly = last(exy), ls = last(esi), lcc = last(cc);
    // 한 줄 요약(숫자의 크기와 방향만)
    var rate12 = rate ? at(rate, tOf(mi(lr.t) - 12)) : null;
    var lines = [];
    if (lc) lines.push(ym(lc.t) + ' 소비자물가는 1년 전보다 ' + fmt(Math.abs(lc.v), 1) + '% ' + (lc.v >= 0 ? '올랐고' : '내렸고') + (Math.abs(lc.v - 2) <= 0.5 ? ', 한국은행 물가안정목표(2%) 부근입니다.' : lc.v > 2 ? ', 한국은행 물가안정목표(2%)보다 높습니다.' : ', 한국은행 물가안정목표(2%)보다 낮습니다.'));
    var GM = window.GBK && window.GBK.ready() ? window.GBK : null, bD = GM && GM.latest('base'); // 기준금리는 한국은행 일별 자료(바뀐 날 바로 반영)
    if (bD) lines.push('기준금리는 연 ' + fmt(bD.v, 2) + '%(' + GM.dot(bD.t) + ' 기준)로 ' + (bD.y1 == null ? '' : bD.y1 === bD.v ? '1년 전과 같습니다.' : '1년 전보다 ' + fmt(Math.abs(bD.v - bD.y1), 2) + '%p ' + (bD.v > bD.y1 ? '높습니다.' : '낮습니다.'))
      + (bD.ch && bD.ch.t >= String(+bD.t.slice(0, 4) - 1) + bD.t.slice(4) ? ' 최근 ' + GM.kd(bD.ch.t) + '에 ' + fmt(bD.ch.pv, 2) + '%에서 ' + fmt(bD.ch.v, 2) + '%로 ' + (bD.ch.v > bD.ch.pv ? '올렸습니다.' : '내렸습니다.') : ''));
    else if (lr) lines.push('기준금리는 연 ' + fmt(lr.v, 2) + '%로 ' + (rate12 == null ? '' : rate12 === lr.v ? '1년 전과 같습니다.' : '1년 전보다 ' + fmt(Math.abs(lr.v - rate12), 2) + '%p ' + (lr.v > rate12 ? '높습니다.' : '낮습니다.')));
    if (le && ly && ly.t === le.t) lines.push(ym(le.t) + ' 수출은 ' + eok(le.v) + '로 1년 전보다 ' + fmt(Math.abs(ly.v), 1) + '% ' + (ly.v >= 0 ? '늘었습니다.' : '줄었습니다.'));
    if (ls) lines.push('경제심리지수는 ' + fmt(ls.v, 1) + '로 ' + (ls.v >= 100 ? '장기 평균(100)보다 높습니다.' : '장기 평균(100)보다 낮습니다.'));
    var hero = el('section', 'ec-hero');
    var ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', '한국 경제 지금 · ' + D.meta.built.replace(/-/g, '.') + ' 갱신'));
    ht.appendChild(el('h3', null, '물가·금리·환율·수출·경기심리를 한 화면에'));
    var ul = el('ul', 'ec-sum'); lines.forEach(function (x) { ul.appendChild(el('li', null, x)); }); ht.appendChild(ul);
    var hdl = el('div', 'ec-hero-dl'); hdl.appendChild(el('span', null, '지표 9개 자료(공표 첫 달부터)')); ht.appendChild(hdl);
    csvBtn(hdl, '주요_경제지표_한눈에_한국은행', ['시점', '소비자물가지수(2020=100)', '소비자물가 상승률(1년 전 대비, %)', '생산자물가지수(2020=100)', '생산자물가 상승률(1년 전 대비, %)', '한국은행 기준금리(연%)', '원/달러 환율(매매기준율 월평균, 원)',
      '코스피(월말 종가)', '코스닥(월말 종가)', '수출(통관, 천 달러)', '수출 증가율(1년 전 대비, %)', '경제심리지수(순환변동치)', '소비자심리지수'], function () {
      return csvRows([cpi, cy, N('ppi'), yoy(N('ppi')), rate, fx, N('kospi'), N('kosdaq'), ex, exy, esi, cc]);
    });
    hero.appendChild(ht);
    var grid = el('div', 'ec-kpis');
    if (lc) { var p = cy.v[cy.v.length - 2]; kpi(grid, { label: '소비자물가 상승률', when: ym(lc.t), value: fmt(lc.v, 1), unit: '%', dir: lc.v - p, delta: '전월 ' + fmt(p, 1) + '% → ' + sg(lc.v - p, 1) + '%p', s: cy, cls: 'a', src: '1년 전 같은 달 대비' }); }
    var ppy0 = yoy(N('ppi')), lp = last(ppy0); if (lp && ppy0.v.length > 1) { var pp0 = ppy0.v[ppy0.v.length - 2]; kpi(grid, { label: '생산자물가 상승률', when: ym(lp.t), value: fmt(lp.v, 1), unit: '%', dir: lp.v - pp0, delta: '전월 ' + fmt(pp0, 1) + '% → ' + sg(lp.v - pp0, 1) + '%p', s: ppy0, cls: 'b', src: '1년 전 같은 달 대비' }); }
    // 기준금리·원/달러 환율·코스피·코스닥: 한국은행 일별 자료(누르면 「증시·환율·금리」)가 있으면 그것으로, 없으면 월별
    if (GM && GM.latest('base')) GM.tileKpi(grid, 'base', '#econ/market');
    else if (lr) kpi(grid, { label: '한국은행 기준금리', when: ym(lr.t), value: fmt(lr.v, 2), unit: '%', dir: rate12 == null ? 0 : lr.v - rate12, delta: rate12 == null ? '–' : '1년 전 ' + fmt(rate12, 2) + '% → ' + sg(lr.v - rate12, 2) + '%p', s: rate, cls: 'b', src: '연 이자율' });
    if (GM && GM.latest('usd')) GM.tileKpi(grid, 'usd', '#econ/market');
    else if (lf) { var f12 = at(fx, tOf(mi(lf.t) - 12)); kpi(grid, { label: '원/달러 환율', when: ym(lf.t) + ' 평균', value: fmt(lf.v, 1), unit: '원', dir: f12 ? lf.v - f12 : 0, delta: f12 ? '1년 전보다 ' + sg((lf.v / f12 - 1) * 100, 1) + '%' : '–', s: fx, cls: 'b', src: '매매기준율 월평균' }); }
    [['kospi', '코스피', 'b'], ['kosdaq', '코스닥', 'a']].forEach(function (f) {
      if (GM && GM.latest(f[0])) { GM.tileKpi(grid, f[0], '#econ/market'); return; }
      var x = N(f[0]); if (!x || x.t.length < 2) return; var l = last(x), pm = x.v[x.v.length - 2], p12 = at(x, tOf(mi(l.t) - 12)); kpi(grid, { label: f[1] + ' 지수', when: ym(l.t) + ' 말', value: fmt(l.v, 2), unit: '', dir: l.v - pm, delta: '전월 대비 ' + sg((l.v / pm - 1) * 100, 1) + '%' + (p12 ? ' · 1년 ' + sg((l.v / p12 - 1) * 100, 1) + '%' : ''), s: x, cls: f[2], src: '월말 종가(한국거래소)' });
    });
    if (le && ly) kpi(grid, { label: '수출', when: ym(le.t), value: fmt(le.v / 100000, 0), unit: '억 달러', dir: ly.v, delta: '1년 전보다 ' + sg(ly.v, 1) + '%', s: ex, cls: 'a', src: '통관 기준' });
    if (ls) { var e12 = at(esi, tOf(mi(ls.t) - 12)); kpi(grid, { label: '경제심리지수', when: ym(ls.t), value: fmt(ls.v, 1), unit: '', dir: e12 == null ? 0 : ls.v - e12, delta: '기준 100 · 1년 전 ' + fmt(e12, 1), s: esi, cls: 'b', src: '기업·소비자 심리 종합(순환변동치)' }); }
    if (lcc) { var c12 = at(cc, tOf(mi(lcc.t) - 12)); kpi(grid, { label: '소비자심리지수', when: ym(lcc.t), value: fmt(lcc.v, 1), unit: '', dir: c12 == null ? 0 : lcc.v - c12, delta: '기준 100 · 1년 전 ' + fmt(c12, 1), s: cc, cls: 'a', src: '100보다 크면 낙관' }); }
    hero.appendChild(grid);
    body.appendChild(hero);
    cardQ(ht, 'econ', 'kpi', { pre: ['전국', '지표마다 최근 공표 달'], after: ht.querySelector(':scope > h3'), note: '이 화면의 지표는 전국 자료입니다. 시도별 자료는 「지역 경기·금융」과 「지역 물가」에 있습니다' + (st.reg && st.reg !== '전국' ? '(' + fullNm(st.reg) + ' 포함)' : '') });

    var bar = el('div', 'ec-bar-top'); body.appendChild(bar);
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);
    function draw() {
      cards.textContent = ''; bar.textContent = '';
      bar.appendChild(el('span', 'ec-bar-l', '그래프 기간')); rangeBar(bar, draw);
      if (Q) Q.bar(bar, { key: 'econ', apply: qre, describe: function () { return Q.lab('전국', perLab(spanMonths()), uOn() ? Q.UN[UU()] + ' 단위' : ''); } });
      var NAT = '이 자료는 전국 단위로만 공표됩니다';

      withQ('econ', 'c1', function () {
      // 물가와 금리
      var c1 = card(cards, '물가와 기준금리', '소비자물가 상승률(1년 전 같은 달 대비)과 한국은행 기준금리. 점선은 물가안정목표 2%입니다.', true);
      cardQ(c1, 'econ', 'c1', { view: vNat([cy, rate], [vm('c1', '소비자물가 상승률(1년 전 대비)과 한국은행 기준금리(%)', '물가 상승률·기준금리', 'rate', 'avg', '%', 2, ESRC + ' 「소비자물가지수」(901Y009)·「한국은행 기준금리」(722Y001). 물가 상승률은 지수로 계산',
          function () { return [{ name: '소비자물가 상승률', t: cy.t, v: cy.v, rule: 'yoy', base: cpi, br: 'avg', d: 1 }, { name: '기준금리', t: rate.t, v: rate.v, rule: 'end', d: 2 }]; }, { multi: true, tf: ['raw'] }), NM('cpi'), NM('ppi'), NM('rate')], 'c1'),
        mm: spanMonths([cy, rate]), ru: [['물가 상승률', 'yoy', 'avg', '지수'], ['기준금리', 'end']], pre: ['전국'], note: '전국 자료입니다. ' + (st.reg && st.reg !== '전국' ? fullNm(st.reg) + ' 등 ' : '') + '시도별 소비자물가는 「지역 물가」에 있습니다(기준금리는 전국 단일 값)' });
      legend(c1, [['소비자물가 상승률', 'a'], ['기준금리', 'b']]);
      tchart(chartBox(c1), [{ name: '물가 상승률', rn: '소비자물가 상승률', t: cy.t, v: cy.v, cls: 'a', td: 1, rule: 'yoy', base: cpi, bn: '지수' }, { name: '기준금리', t: rate.t, v: rate.v, cls: 'b', step: true, td: 2, rule: 'end' }], P({ unit: '%', td: 2, ref: [{ v: 2, label: '물가안정목표 2%' }], aria: '소비자물가 상승률과 기준금리 추이' }));
      tableView(c1, ['월', '물가 상승률', '기준금리'], recentRows([cy, rate], 13, 2, '%'), true);
      src(c1, SRC + ' 「소비자물가지수」(901Y009), 「한국은행 기준금리」(722Y001). 상승률은 화면이 1년 전 같은 달 지수와 비교해 계산.');
      csvBtn(c1, '물가와_기준금리_한국은행', ['시점', '소비자물가지수(2020=100)', '소비자물가 상승률(1년 전 대비, %)', '한국은행 기준금리(연%)'], function () { return csvRows([cpi, cy, rate]); });
      (function () {
        var L = TR({ name: '소비자물가 상승률', t: cy.t, v: cy.v, lab: ym, unit: '%', d: 1, kind: 'rate', step: '전월', stepUnit: '개월', ref: { v: 2, label: '물가안정목표(2%)' }, win: win(cy), winLab: winLab() });
        var rl = last(rate), rc = rl ? lastChange(rate) : null;
        if (rl) L.push('기준금리는 연 **' + fmt(rl.v, 2) + '%**' + (rc ? '로, ' + ym(rc.t) + '에 ' + fmt(rc.from, 2) + '%에서 ' + fmt(rc.to, 2) + '%로 ' + (rc.to > rc.from ? '올린' : '내린') + ' 뒤 같은 수준 유지' : '로 자료 기간 내내 같음'));
        var lc = last(cy), rm = lc ? at(rate, lc.t) : null;
        if (lc && rm != null) { var g = Math.round((rm - lc.v) * 10) / 10; L.push(ym(lc.t) + ' 기준금리(' + fmt(rm, 2) + '%)는 물가 상승률(' + fmt(lc.v, 1) + '%)보다 ' + (g === 0 ? '높지도 낮지도 않음' : fmt(Math.abs(g), 1) + '%p ' + (g > 0 ? '높음' : '낮음'))); }
        read(c1, L);
      })();
      });
      withQ('econ', 'c2', function () {
      // 품목별 물가: 품목 전체(소비자물가 품목 자료)를 찾거나 분류로 골라 전체 물가와 비교
      var c2 = card(cards, '품목별 물가', '소비자물가를 이루는 품목을 이름으로 찾거나 분류를 눌러 고르면, 전체 물가와 1년 전 대비 상승률을 나란히 봅니다.', true);
      var v2 = vNat([cy], [vm('c2', '소비자물가지수: 총지수와 고른 품목(2020=100)', '총지수·고른 품목', 'index', 'avg', '', 1, ESRC + ' 「소비자물가지수」(901Y009, 품목별, 2020=100)',
          function () { var it = CI && (CI.by[st.item] || CI.by.A); return [{ name: '전체(총지수)', t: cpi.t, v: cpi.v }].concat(it && it.c !== '0' ? [{ name: it.n, t: it.t, v: it.v }] : []); }, { multi: true }),
        NM('cpi'), NM('cpi_A'), NM('cpi_D'), NM('cpi_G'), NM('cpi_K')], 'c2', 'yoy');
      cardQ(c2, 'econ', 'c2', { view: v2, mm: spanMonths([cy]), ru: [['상승률', 'yoy', 'avg', '지수']], pre: ['전국'], note: '전국 품목 자료입니다. ' + (st.reg && st.reg !== '전국' ? fullNm(st.reg) + ' 등 ' : '') + '시도별 품목 물가는 「지역 물가」에 있습니다' });
      var itemBox = el('div', 'ec-item'); c2.appendChild(itemBox);
      itemBox.appendChild(el('p', 'note', '품목 자료를 불러오는 중입니다.'));
      src(c2, SRC + ' 「소비자물가지수」(901Y009, 품목별, 2020=100). 상승률은 화면이 1년 전 같은 달 지수와 비교해 계산. 가중치는 소비자 지출에서 그 품목이 차지하는 몫(1,000분비)입니다.');
      csvBtn(c2, '품목별_소비자물가_한국은행', ['시점', '총지수(2020=100)', '총지수 상승률(%)', '고른 품목', '고른 품목 지수(2020=100)', '고른 품목 상승률(%)'], function () {
        return loadItems().then(function () { var it = CI.by[st.item] || CI.by['A'], iy = yoy(it); return csvRows([cpi, cy, it, iy]).map(function (r) { return r.slice(0, 3).concat([it.n], r.slice(3)); }); });
      });
      loadItems().then(function () { withQ('econ', 'c2', function () { itemView(itemBox, cy, draw); }); if (Q && Q.vstate('econ', 'c2')) Q.vapply(c2); }, function () { withQ('econ', 'c2', function () {
        itemBox.textContent = '';
        var CPIS = [['cpi_A', '식료품·비주류음료'], ['cpi_D', '주거·수도·전기·연료'], ['cpi_G', '교통'], ['cpi_K', '음식·숙박']].filter(function (x) { return N(x[0]); });
        chips(itemBox, CPIS, st.cpi, function (v) { st.cpi = v; draw(); }, '품목');
        var pick = CPIS.filter(function (x) { return x[0] === st.cpi; })[0] || CPIS[0], py = yoy(N(pick[0]));
        legend(itemBox, [['전체(총지수)', 'b'], [pick[1], 'a']]);
        tchart(chartBox(itemBox), [{ name: '전체', t: cy.t, v: cy.v, cls: 'b', rule: 'yoy', base: cpi, bn: '지수' }, { name: pick[1], t: py.t, v: py.v, cls: 'a', rule: 'yoy', base: N(pick[0]), bn: '지수' }], P({ unit: '%', td: 1, ref: [{ v: 0 }], aria: '품목별 소비자물가 상승률' }));
      }); });
      });
      withQ('econ', 'c3', function () {
      // 물가 단계
      var ppy = yoy(N('ppi')), mpy = yoy(N('mpi'));
      var c3 = card(cards, '물가가 전해지는 길', '수입물가(원화 기준) → 생산자물가 → 소비자물가 순으로 1년 전 대비 상승률을 겹쳐 봅니다.');
      cardQ(c3, 'econ', 'c3', { view: vNat([N('mpi'), N('ppi'), cy], [combo('c3', '수입·생산자·소비자물가지수(2020=100)', '세 단계 물가', ['mpi', 'ppi', 'cpi']), NM('mpi'), NM('ppi'), NM('cpi'), NM('xpi')], 'c3', 'yoy'),
        mm: spanMonths([N('mpi'), N('ppi'), cy]), ru: [['상승률', 'yoy', 'avg', '지수']], pre: ['전국'], note: '수입물가·생산자물가는 전국 단위로만 공표됩니다' });
      legend(c3, [['수입물가', 'k', 1], ['생산자물가', 'b'], ['소비자물가', 'a']]);
      tchart(chartBox(c3), [{ name: '수입', rn: '수입물가 상승률', t: mpy.t, v: mpy.v, cls: 'k', dash: true, rule: 'yoy', base: N('mpi'), bn: '지수' }, { name: '생산자', rn: '생산자물가 상승률', t: ppy.t, v: ppy.v, cls: 'b', rule: 'yoy', base: N('ppi'), bn: '지수' }, { name: '소비자', rn: '소비자물가 상승률', t: cy.t, v: cy.v, cls: 'a', rule: 'yoy', base: cpi, bn: '지수' }], P({ kind: 'rate', unit: '%', td: 1, ref: [{ v: 0 }], aria: '수입·생산자·소비자 물가 상승률' }));
      src(c3, SRC + ' 「수입물가지수」(401Y015, 원화기준), 「생산자물가지수」(404Y014), 「소비자물가지수」(901Y009)');
      csvBtn(c3, '수입_생산자_소비자물가_한국은행', ['시점', '수입물가지수(원화기준, 2020=100)', '생산자물가지수(2020=100)', '소비자물가지수(2020=100)', '수입물가 상승률(%)', '생산자물가 상승률(%)', '소비자물가 상승률(%)'], function () { return csvRows([N('mpi'), N('ppi'), cpi, mpy, ppy, cy]); });
      (function () {
        var S3 = [['수입물가', mpy], ['생산자물가', ppy], ['소비자물가', cy]].filter(function (x) { return x[1] && x[1].t.length; }), L = [];
        if (!S3.length) return;
        var T = S3.map(function (x) { return x[1].t[x[1].t.length - 1]; }).sort()[0]; // 세 자료가 모두 있는 마지막 달
        var now = S3.map(function (x) { return [x[0], at(x[1], T), at(x[1], tOf(mi(T) - 6))]; }).filter(function (x) { return x[1] != null; });
        L.push(ym(T) + ' 1년 전 대비 상승률은 ' + now.map(function (x) { return x[0] + ' **' + sg(x[1], 1) + '%**'; }).join(', '));
        var six = now.filter(function (x) { return x[2] != null; });
        if (six.length) L.push('6개월 전(' + ym(tOf(mi(T) - 6)) + ')과 비교하면 ' + six.map(function (x) { var g = Math.round((x[1] - x[2]) * 10) / 10; return x[0] + ' ' + (g === 0 ? '같음' : sg(g, 1) + '%p'); }).join(', '));
        var top = now.slice().sort(function (a, b) { return b[1] - a[1]; })[0];
        if (now.length === 3) L.push('세 단계 가운데 상승률이 가장 높은 것은 ' + top[0]);
        read(c3, L);
      })();
      });
      withQ('econ', 'c4', function () {
      // 수출입
      var c4 = card(cards, '수출과 수입', '통관 기준 월별 금액(억 달러)입니다.', true);
      cardQ(c4, 'econ', 'c4', { view: vNat([ex, im], [combo('c4', '수출과 수입(통관 기준, 억 달러)', '수출·수입', ['exp', 'imp']), NM('exp'), NM('imp'), balM()], 'c4'),
        mm: spanMonths([ex, im]), ru: [['수출·수입·무역수지', 'sum']], pre: ['전국'], note: '전국 통관 자료입니다. 시도별 수출 품목은 「지역통계 분석」의 수출 항목에 있습니다' });
      legend(c4, [['수출', 'a'], ['수입', 'b']]);
      var exE = { t: ex.t, v: ex.v.map(function (x) { return x / 100000; }) }, imE = { t: im.t, v: im.v.map(function (x) { return x / 100000; }) };
      tchart(chartBox(c4), [{ name: '수출', t: exE.t, v: exE.v, cls: 'a', rule: 'sum' }, { name: '수입', t: imE.t, v: imE.v, cls: 'b', rule: 'sum' }], P({ unit: '억 달러', td: 0, tdy: 0, kind: 'amount', aria: '수출과 수입 금액' }));
      var bal = { t: [], v: [] }; ex.t.forEach(function (t, i) { var m = at(im, t); if (m != null) { bal.t.push(t); bal.v.push((ex.v[i] - m) / 100000); } });
      var c4b = el('div', 'ec-sub'); c4b.appendChild(el('p', 'ec-sub-t', '무역수지(수출 − 수입, 억 달러) · 파란 막대 흑자, 주황 막대 적자')); c4.appendChild(c4b);
      mbars(chartBox(c4), bal, { range: st.y0 != null || st.m0 != null ? 0 : st.range === 0 ? 1e9 : st.range, y0: st.y0, y1: st.y1, m0: st.m0, m1: st.m1, name: '무역수지', unit: '억 달러', rule: 'sum', kind: 'diff', aria: '월별 무역수지' });
      tableView(c4, ['월', '수출', '수입', '무역수지'], recentRows([exE, imE, bal], 13, 0, '억 달러'), true);
      src(c4, SRC + ' 「수출입 총괄」(901Y118, 관세청 통관 기준, 천 달러 → 억 달러로 환산)');
      csvBtn(c4, '수출입_한국은행', ['시점', '수출(천 달러)', '수입(천 달러)', '무역수지(천 달러)'], function () { var b2 = { t: [], v: [] }; ex.t.forEach(function (t, i) { var m = at(im, t); if (m != null) { b2.t.push(t); b2.v.push(ex.v[i] - m); } }); return csvRows([ex, im, b2]); });
      (function () {
        var L = TR({ name: '수출', t: exE.t, v: exE.v, lab: ym, unit: '억 달러', d: 0, kind: 'amount', yoy: 12, minRun: 99, win: win(exE), winLab: winLab() });
        var il = last(imE), ip = il ? at(imE, tOf(mi(il.t) - 12)) : null;
        if (il) L.push(ym(il.t) + ' 수입은 ' + fmt(il.v, 0) + '억 달러' + (ip ? '로 1년 전 대비 ' + fmt(Math.abs((il.v / ip - 1) * 100), 1) + '% ' + (il.v >= ip ? '증가' : '감소') : ''));
        var bl = last(bal);
        if (bl) { var k = streakSign(bal.v); L.push('무역수지는 **' + fmt(Math.abs(bl.v), 0) + '억 달러 ' + (bl.v >= 0 ? '흑자' : '적자') + '**' + (k.n >= 2 ? '(' + k.n + '개월 연속 ' + (k.s > 0 ? '흑자' : '적자') + ')' : '')); }
        var le = last(exE);
        if (le) { // 올해 1월부터 누적(작년 같은 달까지와 비교)
          var y = +le.t.slice(0, 4), m = +le.t.slice(4), a = 0, b = 0, ok = true;
          for (var i = 1; i <= m; i++) { var t1 = y + (i < 10 ? '0' : '') + i, t0 = (y - 1) + (i < 10 ? '0' : '') + i, x1 = at(exE, t1), x0 = at(exE, t0); if (x1 == null || x0 == null) { ok = false; break; } a += x1; b += x0; }
          if (ok && m >= 2) L.push(y + '년 1~' + m + '월 누적 수출은 ' + fmt(a, 0) + '억 달러로 전년 같은 기간보다 ' + fmt(Math.abs((a / b - 1) * 100), 1) + '% ' + (a >= b ? '증가' : '감소'));
        }
        read(c4, L);
      })();
      });
      withQ('econ', 'c5', function () {
      // 환율
      var c5 = card(cards, '주요 통화 환율', '월평균 매매기준율. 통화마다 단위가 달라 따로 그렸습니다.', true);
      cardQ(c5, 'econ', 'c5', { view: vNat([N('fx_0000001'), N('fx_0000053'), N('fx_0000002'), N('fx_0000003')], [combo('c5', '주요 통화 환율(매매기준율 월평균, 원)', '4개 통화', ['fx_0000001', 'fx_0000053', 'fx_0000002', 'fx_0000003'], { sm: true }),
          NM('fx_0000001'), NM('fx_0000053'), NM('fx_0000002'), NM('fx_0000003')], 'c5'),
        mm: spanMonths([N('fx_0000001'), N('fx_0000053'), N('fx_0000002'), N('fx_0000003')]), ru: [['환율', 'avg']], pre: ['전국'], note: NAT + '(지역 구분 없음)' });
      var fxg = el('div', 'ec-fx'); c5.appendChild(fxg);
      [['fx_0000001', '원/미국 달러', 1], ['fx_0000053', '원/중국 위안', 2], ['fx_0000002', '원/일본 엔(100엔)', 1], ['fx_0000003', '원/유로', 1]].forEach(function (f) {
        var s = N(f[0]); if (!s) return;
        var l = last(s), p12 = at(s, tOf(mi(l.t) - 12)), box = el('div', 'ec-fx-i');
        var hd = el('div', 'ec-fx-h'); hd.appendChild(el('b', null, f[1])); hd.appendChild(el('span', 'ec-fx-v', fmt(l.v, f[2]) + '원'));
        box.appendChild(hd);
        box.appendChild(el('p', 'ec-fx-d', ym(l.t) + ' · 1년 전보다 ' + (p12 ? sg((l.v / p12 - 1) * 100, 1) + '%' : '–')));
        var cb = el('div', 'chart'); box.appendChild(cb); fxg.appendChild(box);
        tchart(cb, [{ name: f[1].replace('원/', ''), rn: f[1] + ' 환율', t: s.t, v: s.v, cls: 'b', rule: 'avg' }], P({ unit: '원', td: f[2], h: 150, kind: 'price', aria: f[1] + ' 환율' }));
      });
      src(c5, SRC + ' 「주요국 통화의 대원화환율」(731Y004, 매매기준율 월평균). 값이 오르면 원화 가치가 내려간 것입니다.');
      csvBtn(c5, '주요_통화_환율_한국은행', ['시점', '원/미국 달러', '원/중국 위안', '원/일본 엔(100엔)', '원/유로'], function () { return csvRows([N('fx_0000001'), N('fx_0000053'), N('fx_0000002'), N('fx_0000003')]); });
      (function () {
        var L = [], us = N('fx_0000001');
        if (us && us.t.length) {
          var l = last(us), p = at(us, tOf(mi(l.t) - 12)), W = win(us);
          if (p) { var g = (l.v / p - 1) * 100; L.push(ym(l.t) + ' 원/달러 환율(월평균)은 **' + fmt(l.v, 1) + '원**으로 1년 전보다 ' + fmt(Math.abs(g), 1) + '% ' + (Math.round(g * 10) === 0 ? '변화 없음' : g > 0 ? '상승(원화 가치 하락)' : '하락(원화 가치 상승)')); }
          if (W.v.length >= 6) { var mx = Math.max.apply(null, W.v), mn = Math.min.apply(null, W.v); L.push('고른 기간(' + winLab() + ') 최고는 ' + ym(W.t[W.v.indexOf(mx)]) + ' ' + fmt(mx, 1) + '원, 최저는 ' + ym(W.t[W.v.indexOf(mn)]) + ' ' + fmt(mn, 1) + '원'); }
        }
        var oth = [['fx_0000053', '위안', 2], ['fx_0000002', '엔(100엔)', 1], ['fx_0000003', '유로', 1]].map(function (f) {
          var x = N(f[0]); if (!x || !x.t.length) return null; var l = last(x), p = at(x, tOf(mi(l.t) - 12)); return p ? f[1] + ' ' + sg((l.v / p - 1) * 100, 1) + '%' : null;
        }).filter(Boolean);
        if (oth.length) L.push('1년 전 대비 다른 통화의 원화 환율 변화: ' + oth.join(', ') + '(+는 원화 가치 하락)');
        read(c5, L);
      })();
      });
      withQ('econ', 'c9', function () {
      // 국제 원자재 가격: 한국은행 「국제상품가격」(902Y003)에 있는 품목 전부를 단추로, 고른 품목마다 그래프 한 칸
      var CMS = cmKeys();
      if (CMS.length) {
        if (!st.cm) st.cm = ['cm_040101', 'cm_010102', 'cm_010103', 'cm_010101'].filter(function (k) { return N(k); });
        var c9 = card(cards, '국제 원자재 가격', '금·원유 등 국제 상품의 달러 표시 월별 가격입니다. 품목 단추를 누르면 그래프를 더하거나 뺍니다(단위는 품목마다 다름).', true);
      cardQ(c9, 'econ', 'c9', { view: vNat((st.cm || []).map(N), [combo('c9', '고른 원자재 국제 가격', '고른 품목', st.cm || [], { sm: true })].concat(CMS.map(NM)), 'c9'),
        mm: spanMonths((st.cm || []).map(N)), ru: [['가격', 'avg']], pre: ['전국'], note: '국제 시장 가격이라 지역 구분이 없습니다' });
        var cg = el('div', 'ec-chips'); cg.setAttribute('role', 'group'); cg.setAttribute('aria-label', '원자재 품목');
        CMS.forEach(function (k) {
          var on = st.cm.indexOf(k) >= 0, b = el('button', 'ec-chip', cmName(k)); b.type = 'button'; b.setAttribute('aria-pressed', on ? 'true' : 'false');
          b.addEventListener('click', function () { var i = st.cm.indexOf(k); if (i >= 0) { if (st.cm.length > 1) st.cm.splice(i, 1); } else st.cm.push(k); var y = window.scrollY; draw(); window.scrollTo(0, y); });
          cg.appendChild(b);
        });
        c9.appendChild(cg);
        var cmg = el('div', 'ec-fx'); c9.appendChild(cmg);
        var shown = CMS.filter(function (k) { return st.cm.indexOf(k) >= 0; });
        shown.forEach(function (k) {
          var s = N(k), l = last(s), p1 = s.v.length > 1 ? s.v[s.v.length - 2] : null, p12 = at(s, tOf(mi(l.t) - 12)), d = cmDec(l.v), box = el('div', 'ec-fx-i');
          var hd = el('div', 'ec-fx-h'); hd.appendChild(el('b', null, cmName(k))); hd.appendChild(el('span', 'ec-fx-v', fmt(l.v, d) + ' ' + s.unit));
          box.appendChild(hd);
          box.appendChild(el('p', 'ec-fx-d', ym(l.t) + ' · 전월보다 ' + (p1 ? sg((l.v / p1 - 1) * 100, 1) + '%' : '–') + ' · 1년 전보다 ' + (p12 ? sg((l.v / p12 - 1) * 100, 1) + '%' : '–')));
          var cb = el('div', 'chart'); box.appendChild(cb); cmg.appendChild(box);
          tchart(cb, [{ name: cmName(k), t: s.t, v: s.v, cls: k === 'cm_040101' ? 'a' : 'b', rule: 'avg', ru: s.unit }], P({ td: d, h: 150, kind: 'price', aria: cmName(k) + ' 국제 가격 추이(' + s.unit + ')' }));
        });
        src(c9, SRC + ' 「국제상품가격」(902Y003, 원자료: 국제통화기금(IMF)). 원유는 달러/배럴, 금은 달러/트로이온스, 곡물·금속은 대부분 달러/톤입니다.');
        csvBtn(c9, '국제_원자재_가격_한국은행', ['시점'].concat(CMS.map(function (k) { return cmName(k) + '(' + N(k).unit + ')'; })), function () { return csvRows(CMS.map(N)); });
        (function () {
          var L = [], G = window.GBR;
          if (!G) return;
          shown.forEach(function (k) {
            var s = N(k), l = last(s); if (!l || s.v.length < 2) return;
            var d = cmDec(l.v), pm = s.v[s.v.length - 2], p12 = at(s, tOf(mi(l.t) - 12)), W = win(s);
            var s1 = ym(l.t) + ' ' + G.jo(cmName(k), '은', '는') + ' ' + G.ro('**' + fmt(l.v, d) + s.unit + '**') + ' 전월 대비 ' + sg((l.v / pm - 1) * 100, 1) + '%' + (p12 ? ', 1년 전 대비 ' + sg((l.v / p12 - 1) * 100, 1) + '%' : '');
            if (W.v.length >= 6) {
              var mx = Math.max.apply(null, W.v), mn = Math.min.apply(null, W.v);
              s1 += Math.round(l.v * 100) === Math.round(mx * 100) ? ', 고른 기간(' + winLab() + ') 가운데 가장 높음' : Math.round(l.v * 100) === Math.round(mn * 100) ? ', 고른 기간(' + winLab() + ') 가운데 가장 낮음'
                : '(' + winLab() + ' 최고 ' + ym(W.t[W.v.indexOf(mx)]) + ' ' + fmt(mx, d) + ', 최저 ' + ym(W.t[W.v.indexOf(mn)]) + ' ' + fmt(mn, d) + ')';
            }
            L.push(s1);
          });
          read(c9, L);
        })();
      }
      });
      withQ('econ', 'c8', function () {
      // 주가지수(코스피·코스닥은 기준이 달라 따로 그린다)
      if (N('kospi') || N('kosdaq')) {
        var c8 = card(cards, '주가지수', '월말 종가입니다. 두 지수는 기준값이 달라 따로 그렸습니다.', true);
      cardQ(c8, 'econ', 'c8', { view: vNat([N('kospi'), N('kosdaq')], [combo('c8', '코스피·코스닥 지수(월말 종가)', '코스피·코스닥', ['kospi', 'kosdaq'], { sm: true }), NM('kospi'), NM('kosdaq')], 'c8'),
        mm: spanMonths([N('kospi'), N('kosdaq')]), ru: [['지수', 'end']], pre: ['전국'], note: NAT + '(지역 구분 없음)' });
        var sx = el('div', 'ec-fx'); c8.appendChild(sx);
        [['kospi', '코스피', '1980.1.4 = 100'], ['kosdaq', '코스닥', '1996.7.1 = 1,000']].forEach(function (f) {
          var s = N(f[0]); if (!s) return;
          var l = last(s), p12 = at(s, tOf(mi(l.t) - 12)), pm = s.v[s.v.length - 2], box = el('div', 'ec-fx-i');
          var hd = el('div', 'ec-fx-h'); hd.appendChild(el('b', null, f[1])); hd.appendChild(el('span', 'ec-fx-v', fmt(l.v, 2)));
          box.appendChild(hd);
          box.appendChild(el('p', 'ec-fx-d', ym(l.t) + ' 말 · 전월보다 ' + sg((l.v / pm - 1) * 100, 1) + '% · 1년 전보다 ' + (p12 ? sg((l.v / p12 - 1) * 100, 1) + '%' : '–') + ' · 기준 ' + f[2]));
          var cb = el('div', 'chart'); box.appendChild(cb); sx.appendChild(box);
          tchart(cb, [{ name: f[1], t: s.t, v: s.v, cls: f[0] === 'kospi' ? 'b' : 'a', rule: 'end' }], P({ td: 2, tdy: 0, h: 170, kind: 'price', aria: f[1] + ' 지수 추이' }));
        });
        src(c8, SRC + ' 「주식시장(월,년)」(901Y014, 한국거래소 자료). 종목별 시세는 한국거래소 누리집에서 볼 수 있습니다.');
        csvBtn(c8, '주가지수_한국은행', ['시점', '코스피(월말 종가, 1980.1.4=100)', '코스닥(월말 종가, 1996.7.1=1,000)'], function () { return csvRows([N('kospi'), N('kosdaq')]); });
        (function () {
          var L = [];
          [['kospi', '코스피'], ['kosdaq', '코스닥']].forEach(function (f) {
            var x = N(f[0]); if (!x || x.t.length < 2) return;
            var l = last(x), pm = x.v[x.v.length - 2], p12 = at(x, tOf(mi(l.t) - 12)), W = win(x);
            var s1 = ym(l.t) + ' 말 ' + josa(f[1], '은', '는') + ' **' + RO(fmt(l.v, 2) + '**') + ' 전월 대비 ' + sg((l.v / pm - 1) * 100, 1) + '%' + (p12 ? ', 1년 전 대비 ' + sg((l.v / p12 - 1) * 100, 1) + '%' : '');
            if (W.v.length >= 6) { var mx = Math.max.apply(null, W.v); s1 += Math.round(l.v * 100) === Math.round(mx * 100) ? '로 고른 기간(' + winLab() + ') 월말 기준 가장 높음' : '(고른 기간 월말 최고 ' + ym(W.t[W.v.indexOf(mx)]) + ' ' + fmt(mx, 2) + ')'; }
            L.push(s1);
          });
          read(c8, L);
        })();
      }
      });
      withQ('econ', 'c6', function () {
      // 심리
      var c6 = card(cards, '경제 심리', '100보다 크면 경기를 좋게 보는 응답이 장기 평균보다 많다는 뜻입니다.');
      cardQ(c6, 'econ', 'c6', { view: vNat([esi, cc], [combo('c6', '경제심리지수와 소비자심리지수', '두 심리지수', ['esi', 'ccsi']), NM('esi'), NM('ccsi'), NM('bsi_99988')], 'c6'),
        mm: spanMonths([esi, cc]), ru: [['심리지수', 'avg']], pre: ['전국'], note: '경제심리지수는 전국 단위로만 공표됩니다' });
      legend(c6, [['경제심리지수', 'b'], ['소비자심리지수', 'a']]);
      tchart(chartBox(c6), [{ name: '경제심리', rn: '경제심리지수', t: esi.t, v: esi.v, cls: 'b', rule: 'avg' }, { name: '소비자심리', rn: '소비자심리지수', t: cc.t, v: cc.v, cls: 'a', rule: 'avg' }], P({ td: 1, kind: 'index', ref: [{ v: 100, label: '기준 100' }], aria: '경제심리지수와 소비자심리지수' }));
      src(c6, SRC + ' 「경제심리지수」(513Y001, 순환변동치), 「소비자심리지수」(511Y002)');
      csvBtn(c6, '경제심리_한국은행', ['시점', '경제심리지수(순환변동치)', '소비자심리지수'], function () { return csvRows([esi, cc]); });
      (function () {
        var L = TR({ name: '경제심리지수', t: esi.t, v: esi.v, lab: ym, d: 1, kind: 'index', step: '전월', yoy: 12, stepUnit: '개월', ref: { v: 100, label: '기준값(100)' }, win: win(esi), winLab: winLab() });
        var cl = last(cc), c12 = cl ? at(cc, tOf(mi(cl.t) - 12)) : null;
        if (cl) { var g = Math.round((cl.v - 100) * 10) / 10; L.push(ym(cl.t) + ' 소비자심리지수는 ' + RO(fmt(cl.v, 1)) + ' 기준값(100)을 ' + (g === 0 ? '그대로 유지' : fmt(Math.abs(g), 1) + 'p ' + (g > 0 ? '웃돎' : '밑돎')) + (c12 != null ? ', 1년 전(' + fmt(c12, 1) + ')보다 ' + fmt(Math.abs(cl.v - c12), 1) + 'p ' + (cl.v >= c12 ? '상승' : '하락') : '')); }
        read(c6, L);
      })();
      });
      withQ('econ', 'c7', function () {
      var c7 = card(cards, '기업이 본 경기(BSI)', '업황 실적 기업경기실사지수. 100보다 낮으면 "나쁘다"는 기업이 "좋다"는 기업보다 많습니다.');
      cardQ(c7, 'econ', 'c7', { view: vNat([N('bsi_C0000'), N('bsi_Y9900')], [combo('c7', '제조업·비제조업 업황 BSI(실적)', '제조업·비제조업', ['bsi_C0000', 'bsi_Y9900']), NM('bsi_C0000'), NM('bsi_Y9900'), NM('bsi_99988')], 'c7'),
        mm: spanMonths([N('bsi_C0000'), N('bsi_Y9900')]), ru: [['BSI', 'avg']], pre: ['전국'], note: '전국 자료입니다. 시도별 업황 BSI는 「지역 경기·금융」의 경기 날씨 지도에 있습니다' });
      legend(c7, [['제조업', 'a'], ['비제조업', 'b']]);
      var bm = N('bsi_C0000'), bs = N('bsi_Y9900');
      tchart(chartBox(c7), [{ name: '제조업', rn: '제조업 업황 BSI', t: bm.t, v: bm.v, cls: 'a', rule: 'avg' }, { name: '비제조업', rn: '비제조업 업황 BSI', t: bs.t, v: bs.v, cls: 'b', rule: 'avg' }], P({ td: 0, tdy: 0, kind: 'index', ref: [{ v: 100, label: '기준 100' }], aria: '제조업과 비제조업 업황 BSI' }));
      src(c7, SRC + ' 「기업경기실사지수(전국)」(512Y013, 업황 실적)');
      csvBtn(c7, '업황_BSI_한국은행', ['시점', '제조업 업황 BSI(실적)', '비제조업 업황 BSI(실적)', '전산업 업황 BSI(실적)'], function () { return csvRows([bm, bs, N('bsi_99988')]); });
      (function () {
        var L = TR({ name: '제조업 업황 BSI', t: bm.t, v: bm.v, lab: ym, d: 0, kind: 'index', step: '전월', yoy: 12, stepUnit: '개월', ref: { v: 100, label: '기준값(100)' }, win: win(bm), winLab: winLab() });
        var a = last(bm), b = last(bs);
        if (a && b && a.t === b.t) L.push(ym(b.t) + ' 비제조업 업황 BSI는 ' + RO(fmt(b.v, 0)) + ' 제조업보다 ' + (Math.round(b.v) === Math.round(a.v) ? '높지도 낮지도 않음' : fmt(Math.abs(Math.round(b.v) - Math.round(a.v)), 0) + 'p ' + (b.v > a.v ? '높음' : '낮음')));
        read(c7, L);
      })();
      });
    }
    draw();
    if (window.GBX && GBX.reportButton) GBX.reportButton(body, '이 화면을 보고서로 저장(한글, 그래프·해설 포함)', function () {
      var lt = last(yoy(N('cpi'))), when = lt ? ym(lt.t) : '';
      return GBX.pageReport({ title: '주요 경제지표 동향(' + when + ' 기준)', sub: '한국은행 경제통계시스템(ECOS) 공표 자료, 그래프 기간 ' + winLab(), root: cards,
        lead: [{ h: '경제 동향 요약', lines: lines, src: '한국은행 경제통계시스템(ECOS) 「소비자물가지수」, 「한국은행 기준금리」, 「수출입 총괄」, 「경제심리지수」' }],
        tables: [natTable()], figH: '부문별 그래프와 해설' });
    });
  }

  /* ── 2. 지역 경기·금융 ─────────────────── */
  // 타일 지도 자리(열, 행): 실제 위치를 단순화
  var TILE = { 인천: [0, 0], 서울: [1, 0], 경기: [2, 0], 강원: [3, 0], 충남: [0, 1], 세종: [1, 1], 충북: [2, 1], 경북: [3, 1],
    전북: [0, 2], 대전: [1, 2], 대구: [2, 2], 울산: [3, 2], 광주: [0, 3], 전남: [1, 3], 경남: [2, 3], 부산: [3, 3], 제주: [0, 4] };
  var FULL = { 서울: '서울', 부산: '부산', 대구: '대구', 인천: '인천', 광주: '광주', 대전: '대전', 울산: '울산', 세종: '세종', 경기: '경기', 강원: '강원',
    충북: '충북', 충남: '충남', 전북: '전북', 전남: '전남', 경북: '경북', 경남: '경남', 제주: '제주', 전남광주: '전남광주(통합)', 전국: '전국' };
  var WX = [ // 평소(2015년 이후 평균)와의 차이 → 날씨
    { min: 8, k: 'sun', t: '맑음' }, { min: 3, k: 'few', t: '구름 조금' }, { min: -3, k: 'cloud', t: '구름 많음' }, { min: -8, k: 'over', t: '흐림' }, { min: -1e9, k: 'rain', t: '비' }];
  function wxOf(d) { for (var i = 0; i < WX.length; i++) if (d >= WX[i].min) return WX[i]; return WX[WX.length - 1]; }
  function wxIcon(parent, k) {
    var svg = S('svg', { viewBox: '0 0 48 40', 'class': 'ec-wx-ic', 'aria-hidden': 'true' }, parent);
    var cloud = 'M14 32h22a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0-1 18z';
    if (k === 'sun' || k === 'few') {
      var cx = k === 'sun' ? 24 : 17, cy = k === 'sun' ? 20 : 14, r = k === 'sun' ? 8 : 6.5;
      var g = S('g', { 'class': 'wx-sun' }, svg);
      for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4, r1 = r + 3, r2 = r + (k === 'sun' ? 7 : 5.5); S('line', { x1: cx + Math.cos(a) * r1, y1: cy + Math.sin(a) * r1, x2: cx + Math.cos(a) * r2, y2: cy + Math.sin(a) * r2 }, g); }
      S('circle', { cx: cx, cy: cy, r: r }, g);
      if (k === 'few') S('path', { d: 'M20 34h18a6.5 6.5 0 0 0 0-13 9 9 0 0 0-17-1.5 7 7 0 0 0-1 14.5z', 'class': 'wx-cloud' }, svg);
      return;
    }
    S('path', { d: cloud, 'class': k === 'cloud' ? 'wx-cloud' : 'wx-cloud dark', transform: k === 'rain' ? 'translate(0,-4)' : '' }, svg);
    if (k === 'rain') { var gr = S('g', { 'class': 'wx-rain' }, svg); [16, 24, 32].forEach(function (x, i) { S('line', { x1: x, y1: 31 + (i % 2) * 2, x2: x - 3, y2: 38 + (i % 2) * 2 }, gr); }); }
  }
  function regTable(R0, nm) { // 보고서용: 고른 지역과 전국을 같은 달로
    var rows = [];
    function row(name, f, d, u) {
      var a = f(R0), n = f('전국'); if (!a) return;
      var nv = n && n.t === a.t ? n.v : null;
      rows.push([name, ym(a.t), fmt(a.v, d) + u, nv == null ? '–' : fmt(nv, d) + u]);
    }
    row('가계대출 잔액(예금은행)', function (r) { var l = last(R('hh_loan', r)); return l ? { t: l.t, v: l.v / 1000 } : null; }, 1, '조 원');
    row('가계대출 증가율(1년 전 대비)', function (r) { return last(yoy(R('hh_loan', r))); }, 1, '%');
    row('가계대출 연체율', function (r) { return last(R('dq_hh', r)); }, 2, '%');
    row('중소기업대출 연체율', function (r) { return last(R('dq_sme', r)); }, 2, '%');
    row('땅값 변동률(최근 12개월)', function (r) { var s = R('land', r), x = sum12(s); return x == null ? null : { t: last(s).t, v: x }; }, 2, '%');
    row('미분양 주택', function (r) { return last(R('unsold', r)); }, 0, '호');
    return { h: (window.GBR ? GBR.jo(nm, '과', '와') : nm + '과') + ' 전국 비교', head: ['지표', '기준 시점', nm, '전국'], widths: [3.6, 1.8, 2, 2], rows: rows,
      src: '한국은행 경제통계시스템(ECOS) ' + ['hh_loan', 'dq_hh', 'dq_sme', 'land', 'unsold'].filter(function (k) { return D.reg[k]; }).map(function (k) { return '「' + D.reg[k].name + '」'; }).join(', ') };
  }
  function regionView(body) {
    var bsi = D.reg[st.bsi], latest = null;
    Object.keys(bsi.regions).forEach(function (r) { var l = last(bsi.regions[r]); if (l && (!latest || l.t > latest)) latest = l.t; });
    function wxRow(r) {
      var s = bsi.regions[r]; if (!s) return null;
      var l = last(s); if (!l || mi(l.t) < mi(latest) - 3) return null; // 지역본부마다 공표 달이 달라 석 달 안의 최신 값을 쓴다
      var base = mean(s.v.filter(function (x, i) { return s.t[i] >= '201501' && s.t[i] < l.t; })), d = l.v - base, p12 = at(s, tOf(mi(l.t) - 12));
      return { r: r, v: l.v, t: l.t, lag: l.t !== latest, base: base, d: d, p12: p12, wx: wxOf(d) };
    }
    // 지역 고르기 + 그래프 기간 + 조회(화면 맨 위)
    var regs = Object.keys(D.reg.hh_loan.regions).filter(function (r) { return r !== '전국'; });
    if (regs.indexOf(st.reg) < 0) st.reg = regs.indexOf('경북') >= 0 ? '경북' : regs[0];
    var R0 = st.reg, nm0 = FULL[R0] || R0;
    var pick = el('div', 'ec-reg');
    pick.appendChild(el('span', 'ec-bar-l', '지역'));
    var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '지역 고르기');
    regs.forEach(function (r) { var o = el('option', null, fullNm(r)); o.value = r; if (r === st.reg) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { var v = sel.value, f = function () { st.reg = v; if (Q) Q.reg.set(st.reg); show('region'); }; if (Q && Q.later) Q.later(sel, f, true); else f(); }); // 고른 지역은 「조회」를 누를 때 반영
    pick.appendChild(sel);
    (function () { // 아래 지표 카드 다섯 개의 바탕 자료(고른 지역과 전국)
      var nmR = nm0, K = [['hh_loan', '가계대출 잔액(예금은행, 십억 원)'], ['dq_hh', '가계대출 연체율(%)'], ['dq_sme', '중소기업대출 연체율(%)'], ['land', '지가변동률(전월 대비, %)'], ['unsold', '미분양 주택(호)']].filter(function (k) { return D.reg[k[0]]; });
      var w = el('span', 'ec-hero-dl ec-reg-dl'); w.appendChild(el('span', null, nmR + '·전국 지표 5개 자료')); pick.appendChild(w);
      csvBtn(w, nmR + '_전국_지역금융_지표_한국은행', ['시점'].concat(K.map(function (k) { return nmR + ' ' + k[1]; }), K.map(function (k) { return '전국 ' + k[1]; })), function () {
        return csvRows(K.map(function (k) { return R(k[0], R0); }).concat(K.map(function (k) { return R(k[0], '전국'); })));
      });
    })();
    var yyR = spanMonths([R('hh_loan', R0), R('hh_loan', '전국'), R(st.dq, R0), R(st.dq, '전국')]);
    var pb = el('div', 'ec-bar-top'); pb.appendChild(el('span', 'ec-bar-l', '그래프 기간')); rangeBar(pb, function () { var y = window.scrollY; show('region'); window.scrollTo(0, y); }, null, yyR);
    econPath(body, 'region', regs);
    condBar(body, 'econ-region', [pick, pb], function () { return Q.lab(fullNm(st.reg), perLab(yyR), uOn() ? Q.UN[UU()] + ' 단위' : ''); });

    // 경기 날씨 지도
    var hero = el('section', 'ec-hero ec-hero-wx');
    withQ('econ-region', 'map', function () {
    var ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', '지역 경기 날씨 · ' + ym(latest) + ' 기준(일부 지역은 공표가 한두 달 늦음)'));
    var hh3 = el('h3', null, '기업이 느끼는 지역 경기를 날씨로'); ht.appendChild(hh3);
    ht.appendChild(el('p', 'ec-hero-p', '한국은행 지역본부가 조사한 업황 기업경기실사지수(BSI)를 그 지역의 평소 수준(2015년 이후 평균)과 비교했습니다. 평소보다 8 이상 높으면 맑음, 8 이상 낮으면 비입니다.'));
    chips(ht, [['bsi_m', '제조업'], ['bsi_s', '비제조업']], st.bsi, function (v) { st.bsi = v; show('region'); }, '업종');
    var lg = el('div', 'ec-wx-lg');
    WX.forEach(function (w, i) { var s = el('span'); wxIcon(s, w.k); s.appendChild(document.createTextNode(w.t + (i === 0 ? ' (평소 +8 이상)' : i === WX.length - 1 ? ' (평소 −8 미만)' : ''))); lg.appendChild(s); });
    ht.appendChild(lg);
    var hdl = el('div', 'ec-hero-dl'); hdl.appendChild(el('span', null, '지도 자료(모든 지역·도시, 제조업·비제조업, 공표 첫 달부터)')); ht.appendChild(hdl);
    (function () {
      var rs = [], lab = [];
      ['bsi_m', 'bsi_s'].forEach(function (k) { var s = D.reg[k]; if (!s) return; Object.keys(s.regions).forEach(function (r) { rs.push(s.regions[r]); lab.push((FULL[r] || r) + ' ' + (k === 'bsi_m' ? '제조업' : '비제조업') + ' 업황 BSI(실적)'); }); });
      csvBtn(hdl, '지역_업황_BSI_한국은행', ['시점'].concat(lab), function () { return csvRows(rs); });
    })();
    hero.appendChild(ht);
    cardQ(ht, 'econ-region', 'map', { regs: regOpts(regs), regLab: fullNm(st.reg) + ' 강조', post: [st.bsi === 'bsi_m' ? '제조업' : '비제조업', ym(latest) + ' 기준'], after: hh3, title: '경기 날씨 지도' });
    var map = el('div', 'ec-tiles'); map.setAttribute('role', 'list');
    Object.keys(TILE).forEach(function (r) {
      var p = TILE[r], row = wxRow(r), b = el('div', 'ec-tile' + (row ? ' wx-' + row.wx.k : ' none') + (r === st.reg ? ' sel' : ''));
      b.setAttribute('role', 'listitem');
      b.style.gridColumn = String(p[0] + 1); b.style.gridRow = String(p[1] + 1);
      b.appendChild(el('b', 'ec-tile-n', r));
      if (row) {
        wxIcon(b, row.wx.k);
        b.appendChild(el('span', 'ec-tile-v', fmt(row.v, 0)));
        b.appendChild(el('span', 'ec-tile-d', '평소 ' + sg(row.d, 0) + (row.lag ? ' · ' + (+row.t.slice(4)) + '월' : '')));
        b.setAttribute('aria-label', r + ' ' + row.wx.t + ', BSI ' + fmt(row.v, 0) + ', 평소보다 ' + sg(row.d, 1));
        b.tabIndex = 0;
        bindTip(map, b, { title: r + ' · ' + row.wx.t, rows: [['기준', ym(row.t)], ['업황 BSI', fmt(row.v, 0)], ['평소(2015년~)', fmt(row.base, 1)], ['평소와 차이', sg(row.d, 1)], ['1년 전', row.p12 == null ? '–' : fmt(row.p12, 0)]] });
      } else {
        b.appendChild(el('span', 'ec-tile-x', r === '세종' ? '대전·충남과 함께 조사' : '지역 조사 없음'));
      }
      map.appendChild(b);
    });
    hero.appendChild(map);
    // 지역본부가 따로 조사하는 도시·권역
    var extra = ['포항', '강릉', '목포', '대구경북', '대전세종충남', '전남광주'].map(wxRow).filter(Boolean);
    if (extra.length) {
      var ex = el('div', 'ec-wx-ex'); ex.appendChild(el('span', 'ec-wx-ext', '도시·권역 조사'));
      extra.forEach(function (row) { var c = el('span', 'ec-wx-c wx-' + row.wx.k); wxIcon(c, row.wx.k); c.appendChild(document.createTextNode(row.r + ' ' + fmt(row.v, 0) + ' (평소 ' + sg(row.d, 0) + (row.lag ? ', ' + (+row.t.slice(4)) + '월' : '') + ')')); ex.appendChild(c); });
      hero.appendChild(ex);
    }
    hero.appendChild(el('p', 'src', SRC + ' 「지역 기업경기실사지수」(512Y019, 업황 실적). 조사 단위가 한국은행 지역본부 관할이라 서울·세종은 따로 없고, 포항·강릉·목포는 도시 단위입니다.'));
    (function () {
      var rows = Object.keys(TILE).map(wxRow).filter(Boolean), L = [], by = {};
      if (!rows.length) return;
      rows.forEach(function (x) { (by[x.wx.t] = by[x.wx.t] || []).push(x); });
      var kind = st.bsi === 'bsi_m' ? '제조업' : '비제조업';
      L.push(ym(latest) + ' 무렵 ' + kind + ' 경기 날씨: ' + WX.filter(function (w) { return by[w.t]; }).map(function (w) { return w.t + ' ' + by[w.t].length + '곳(' + by[w.t].map(function (x) { return x.r; }).join('·') + ')'; }).join(', '));
      var srt = rows.slice().sort(function (a, b) { return b.d - a.d; }), hi = srt[0], lo = srt[srt.length - 1];
      L.push('평소보다 가장 좋은 곳은 ' + hi.r + '(BSI ' + fmt(hi.v, 0) + ', 평소 ' + sg(hi.d, 0) + '), 가장 나쁜 곳은 ' + lo.r + '(BSI ' + fmt(lo.v, 0) + ', 평소 ' + sg(lo.d, 0) + ')');
      var me = wxRow(st.reg);
      if (me) L.push(GBR.jo(FULL[st.reg] || st.reg, '은', '는') + ' **' + me.wx.t + '**(' + ym(me.t) + ' BSI ' + fmt(me.v, 0) + ', 2015년 이후 평균 ' + fmt(me.base, 1) + '보다 ' + fmt(Math.abs(me.d), 1) + ' ' + (me.d >= 0 ? '높음' : '낮음') + ')' + (me.p12 != null ? ', 1년 전 ' + fmt(me.p12, 0) : ''));
      var lag = rows.filter(function (x) { return x.lag; }).map(function (x) { return x.r + ' ' + (+x.t.slice(4)) + '월'; });
      if (lag.length) L.push('공표가 늦은 곳은 그 지역의 최신 달 값을 씀: ' + lag.join(', '));
      if (window.GBR) GBR.box(hero, L, { title: '지도 읽기' });
    })();
    });
    body.appendChild(hero);

    // 지역 금융 지표 카드
    var kw = el('div', 'ec-kwrap'), grid = el('div', 'ec-kpis ec-kpis-reg'); kw.appendChild(grid);
    withQ('econ-region', 'kpi', function () {
    var R0 = st.reg;
    var hh = R('hh_loan', R0), hl = last(hh), hy = yoy(hh), lo = R('loan', R0), dqh = R('dq_hh', R0), dqs = R('dq_sme', R0), land = R('land', R0), un = R('unsold', R0);
    if (hl) kpi(grid, { label: '가계대출 잔액', when: ym(hl.t), value: fmt(hl.v / 1000, 1), unit: '조 원', dir: last(hy) ? last(hy).v : 0, delta: last(hy) ? '1년 전보다 ' + sg(last(hy).v, 1) + '%' : '–', s: hh, cls: 'b', src: '예금은행' });
    if (dqh) { var a = last(dqh), a12 = at(dqh, tOf(mi(a.t) - 12)); kpi(grid, { label: '가계대출 연체율', when: ym(a.t), value: fmt(a.v, 2), unit: '%', dir: a12 == null ? 0 : a.v - a12, delta: a12 == null ? '–' : '1년 전 ' + fmt(a12, 2) + '% → ' + sg(a.v - a12, 2) + '%p', s: dqh, cls: 'a', src: '은행 원화대출 기준' }); }
    if (dqs) { var b = last(dqs), b12 = at(dqs, tOf(mi(b.t) - 12)); kpi(grid, { label: '중소기업대출 연체율', when: ym(b.t), value: fmt(b.v, 2), unit: '%', dir: b12 == null ? 0 : b.v - b12, delta: b12 == null ? '–' : '1년 전 ' + fmt(b12, 2) + '% → ' + sg(b.v - b12, 2) + '%p', s: dqs, cls: 'a', src: '은행 원화대출 기준' }); }
    if (land) { var l12 = sum12(land), ll = last(land); kpi(grid, { label: '땅값(지가) 변동', when: ym(ll.t) + '까지 12개월', value: l12 == null ? '–' : sg(l12, 2), unit: '%', dir: l12 || 0, delta: '최근 한 달 ' + sg(ll.v, 3) + '%', s: land, cls: 'b', src: '월별 지가변동률 누적' }); var mo1 = el('a', 'ec-more', '부동산 경기지표에서 더 보기 →'); mo1.href = '#rmarket/land'; grid.lastChild.appendChild(mo1); }
    if (un) { var u = last(un), u12 = at(un, tOf(mi(u.t) - 12)); kpi(grid, { label: '미분양 주택', when: ym(u.t), value: fmt(u.v, 0), unit: '호', dir: u12 == null ? 0 : u.v - u12, delta: u12 == null ? '–' : '1년 전보다 ' + sg(u.v - u12, 0) + '호', s: un, cls: 'a', src: '국토교통부 집계' }); var mo2 = el('a', 'ec-more', '부동산 경기지표에서 더 보기 →'); mo2.href = '#rmarket/supply'; grid.lastChild.appendChild(mo2); }
    cardQ(kw, 'econ-region', 'kpi', { regs: regOpts(regs), post: ['지표마다 최근 공표 달'], title: '지역 금융 지표' });
    });
    body.appendChild(kw);

    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);
    var nm = nm0;
    // 연체율 추이(지역 vs 전국)
    withQ('econ-region', 'c1', function () {
    var R0 = st.reg, nm = FULL[R0] || R0;
    var c1 = card(cards, nm + ' 은행 연체율', '같은 종류 대출의 전국 연체율과 나란히 봅니다.');
    cardQ(c1, 'econ-region', 'c1', { view: vReg([R('dq_hh', R0), R('dq_sme', R0), R('dq_all', R0), R('dq_hh', '전국')], ['dq_hh', 'dq_sme', 'dq_all', 'hh_loan', 'loan', 'land', 'unsold'], st.dq, 'raw', regs),
      regs: regOpts(regs), mm: spanMonths([R('dq_hh', R0), R('dq_sme', R0), R('dq_all', R0), R('dq_hh', '전국')]), ru: [['연체율', 'end']], post: [{ dq_hh: '가계대출', dq_sme: '중소기업대출', dq_all: '원화대출금 전체' }[st.dq]] });
    chips(c1, [['dq_hh', '가계'], ['dq_sme', '중소기업'], ['dq_all', '전체']], st.dq, function (v) { st.dq = v; show('region'); }, '대출 종류');
    legend(c1, [[nm, 'a'], ['전국', 'b']]);
    var s1 = R(st.dq, R0), s0 = R(st.dq, '전국');
    var dqn = { dq_hh: '가계대출', dq_sme: '중소기업대출', dq_all: '원화대출금' }[st.dq] || '';
    tchart(chartBox(c1), [{ name: nm, rn: nm + ' ' + dqn + ' 연체율', t: s1 ? s1.t : [], v: s1 ? s1.v : [], cls: 'a', rule: 'end' }, { name: '전국', rn: '전국 ' + dqn + ' 연체율', t: s0.t, v: s0.v, cls: 'b', rule: 'end' }], P({ unit: '%', td: 2, kind: 'rate', aria: nm + ' 연체율 추이' }));
    src(c1, SRC + ' 「예금은행 지역별 연체율」(141Y005)');
    csvBtn(c1, nm + '_은행_연체율_한국은행', ['시점', nm + ' 가계대출 연체율(%)', nm + ' 중소기업대출 연체율(%)', nm + ' 원화대출금 연체율(%)', '전국 가계대출 연체율(%)', '전국 중소기업대출 연체율(%)', '전국 원화대출금 연체율(%)'], function () {
      return csvRows([R('dq_hh', R0), R('dq_sme', R0), R('dq_all', R0), R('dq_hh', '전국'), R('dq_sme', '전국'), R('dq_all', '전국')]);
    });
    if (window.GBR && s1 && s1.t.length) read(c1, GBR.pair({ a: { name: nm + ' ' + ({ dq_hh: '가계대출', dq_sme: '중소기업대출', dq_all: '원화대출금' }[st.dq] || '') + ' 연체율', t: s1.t, v: s1.v }, b: { name: '전국', t: s0.t, v: s0.v }, lab: ym, unit: '%', d: 2, kind: 'rate', stepUnit: '개월', win: { a: win(s1), b: win(s0) }, winLab: winLab() }));
    });

    // 가계대출 증가율 추이
    withQ('econ-region', 'c2', function () {
    var R0 = st.reg, nm = FULL[R0] || R0, hh = R('hh_loan', R0), hl = last(hh), hy = yoy(hh);
    var c2 = card(cards, nm + ' 가계대출 증가율', '예금은행 가계대출 잔액의 1년 전 대비 증가율입니다.');
    cardQ(c2, 'econ-region', 'c2', { view: vReg([hh, R('hh_loan', '전국')], ['hh_loan', 'loan', 'dq_hh', 'dq_sme', 'dq_all', 'land', 'unsold'], 'hh_loan', 'yoy', regs),
      regs: regOpts(regs), mm: spanMonths([hh, R('hh_loan', '전국')]), ru: [['증가율', 'yoy', 'end', '잔액']] });
    legend(c2, [[nm, 'a'], ['전국', 'b']]);
    var g0 = yoy(R('hh_loan', '전국'));
    tchart(chartBox(c2), [{ name: nm, rn: nm + ' 가계대출 증가율', t: hy ? hy.t : [], v: hy ? hy.v : [], cls: 'a', rule: 'yoy', base: hh, br: 'end', bn: '잔액' }, { name: '전국', rn: '전국 가계대출 증가율', t: g0.t, v: g0.v, cls: 'b', rule: 'yoy', base: R('hh_loan', '전국'), br: 'end', bn: '잔액' }], P({ unit: '%', td: 1, kind: 'rate', ref: [{ v: 0 }], aria: nm + ' 가계대출 증가율' }));
    src(c2, SRC + ' 「예금은행 지역별 가계대출」(151Y003). 증가율은 화면이 계산.');
    csvBtn(c2, nm + '_가계대출_한국은행', ['시점', nm + ' 가계대출 잔액(십억 원)', nm + ' 가계대출 증가율(%)', '전국 가계대출 잔액(십억 원)', '전국 가계대출 증가율(%)'], function () { return csvRows([hh, hy, R('hh_loan', '전국'), g0]); });
    if (window.GBR && hy && hy.t.length) {
      var L2 = GBR.pair({ a: { name: nm + ' 가계대출 증가율', t: hy.t, v: hy.v }, b: { name: '전국', t: g0.t, v: g0.v }, lab: ym, unit: '%', d: 1, kind: 'rate', stepUnit: '개월', win: { a: win(hy), b: win(g0) }, winLab: winLab() });
      if (hl) L2.unshift(ym(hl.t) + ' ' + nm + ' 예금은행 가계대출 잔액은 ' + fmt(hl.v / 1000, 1) + '조 원');
      read(c2, L2, hl ? L2.slice(0, 1) : []); // 잔액(그달 값)은 단위와 상관없이 남긴다
    }
    });

    // 시도 순위
    withQ('econ-region', 'c3', function () {
    var R0 = st.reg, nm = FULL[R0] || R0;
    var c3 = card(cards, '17개 시도 비교', '고른 지역은 진하게, 점선은 전국 값입니다.', true);
    var RK = [
      ['hhg', '가계대출 증가율', function (r) { var y = yoy(R('hh_loan', r)); return y && y.t.length ? { v: y.v[y.v.length - 1], t: y.t[y.t.length - 1] } : null; }, function (v) { return sg(v, 1) + '%'; }],
      ['dqh', '가계 연체율', function (r) { var l = last(R('dq_hh', r)); return l; }, function (v) { return fmt(v, 2) + '%'; }],
      ['dqs', '중소기업 연체율', function (r) { var l = last(R('dq_sme', r)); return l; }, function (v) { return fmt(v, 2) + '%'; }],
      ['land', '땅값 12개월 변동', function (r) { var s = R('land', r), x = sum12(s); return x == null ? null : { v: x, t: last(s).t }; }, function (v) { return sg(v, 2) + '%'; }],
      ['uns', '미분양 1년 변화', function (r) { var s = R('unsold', r), l = last(s); if (!l) return null; var p = at(s, tOf(mi(l.t) - 12)); return p == null ? null : { v: l.v - p, t: l.t }; }, function (v) { return sg(v, 0) + '호'; }]
    ];
    chips(c3, RK.map(function (x) { return [x[0], x[1]]; }), st.rank, function (v) { st.rank = v; show('region'); }, '비교 지표');
    var rk = RK.filter(function (x) { return x[0] === st.rank; })[0] || RK[0];
    var rows = [], tmax = null;
    regs.forEach(function (r) { var x = rk[2](r); if (x && x.v != null && isFinite(x.v)) { rows.push({ label: FULL[r] || r, v: x.v, hi: r === R0, t: x.t }); if (!tmax || x.t > tmax) tmax = x.t; } });
    rows = rows.filter(function (r) { return r.t === tmax; }).sort(function (a, b) { return b.v - a.v; });
    var nat = rk[2]('전국');
    c3.appendChild(el('p', 'ec-sub-t', rk[1] + ' · ' + ym(tmax) + ' 기준'));
    cardQ(c3, 'econ-region', 'c3', { view: xsReg(regs, R0, rk[0]), regs: regOpts(regs), regLab: fullNm(R0) + ' 강조', post: [rk[1], ym(tmax) + ' 기준'] });
    hbars(chartBox(c3), rows, { fmt: rk[3], name: rk[1], ref: nat && nat.t === tmax ? { v: nat.v, label: '전국' } : null, aria: '시도별 ' + rk[1] });
    src(c3, SRC + ' · 통합 전 광주·전남과 통합 뒤 전남광주가 함께 있으면 같은 시점 자료만 비교합니다.');
    (function () { // 비교 지표의 바탕 계열을 시도마다 공표 첫 달부터
      var base = { hhg: ['hh_loan', '가계대출 증가율(%)', yoy], dqh: ['dq_hh', '가계대출 연체율(%)'], dqs: ['dq_sme', '중소기업대출 연체율(%)'], land: ['land', '지가변동률(전월 대비, %)'], uns: ['unsold', '미분양 주택(호)'] }[rk[0]];
      var regsAll = ['전국'].concat(regs);
      csvBtn(c3, '시도별_' + rk[1].replace(/\s+/g, '_') + '_한국은행', ['시점'].concat(regsAll.map(function (r) { return (FULL[r] || r) + ' ' + base[1]; })), function () {
        return csvRows(regsAll.map(function (r) { var x = R(base[0], r); return base[2] ? base[2](x) : x; }));
      });
    })();
    if (window.GBR) {
      var dd = /연체율/.test(rk[1]) ? 2 : rk[0] === 'land' ? 2 : rk[0] === 'uns' ? 0 : 1, uu = rk[0] === 'uns' ? '호' : '%';
      read(c3, GBR.rank({ items: rows.map(function (x) { return { name: x.label, v: x.v }; }), focus: nm, unit: uu, d: dd, kind: rk[0] === 'uns' ? 'amount' : 'rate', what: ym(tmax) + ' ' + rk[1], ref: nat && nat.t === tmax ? { name: '전국', v: nat.v } : null }));
    }
    });

    // 가구 자산·부채·소득(연간)
    var A = D.ann, keys = Object.keys(A), pickK = function (re) { return keys.filter(function (k) { return re.test(A[k].name); })[0]; };
    var kInc = pickK(/경상소득/), kAst = pickK(/가구당 자산/), kDebt = pickK(/가구당 부채/), kNet = pickK(/순자산/);
    withQ('econ-region', 'c4', function () {
    var R0 = st.reg, nm = FULL[R0] || R0;
    if (kAst && !A[kAst].regions[R0]) { var cx = card(cards, nm + ' 가구 살림살이', '', true); cardQ(cx, 'econ-region', 'c4', { regs: regOpts(regs), note: '「가계금융복지조사」는 ' + fullNm(R0) + ' 값을 따로 공표하지 않습니다' }); }
    if (kAst && A[kAst].regions[R0]) {
      var c4 = card(cards, nm + ' 가구 살림살이', '가구당 평균 자산·부채·순자산과 한 해 경상소득(만 원)을 전국과 비교합니다.', true);
      var ry = A[kAst].regions[R0], ys0 = ry.t.filter(function (t) { return at(A[kAst].regions['전국'], t) != null; }), yr = ys0.indexOf(String(st.hyr)) >= 0 ? String(st.hyr) : ry.t[ry.t.length - 1];
      var hv = null; // 데이터 고르기: 가구당 자산·부채·순자산·경상소득을 조사 연도 흐름으로, 전국·다른 시도와 견주기(1년 전 대비·지수)
      if (Q) {
        var hsrc = '국가데이터처·금융감독원·한국은행 「가계금융복지조사」(ECOS 903Y201)', hm = [[kAst, 'ast', '가구당 평균 자산(만 원)', '자산'], [kDebt, 'debt', '가구당 평균 부채(만 원)', '부채'], [kNet, 'net', '가구당 평균 순자산(만 원)', '순자산'], [kInc, 'inc', '가구당 평균 경상소득(만 원, 조사 전년도)', '경상소득']].filter(function (x) { return x[0]; });
        var hregs = Object.keys(A[kAst].regions), hr = [['전국', '전국']].concat(hregs.filter(function (r) { return r !== '전국'; }).map(function (r) { return [r, Q.short(r) || r]; }));
        hv = { kind: 'ts', nat: 'Y', u: 'Y', win: [ry.t[0], ry.t[ry.t.length - 1]], span: Q.span(ry.t[0], ry.t[ry.t.length - 1]), reg: R0, regName: Q.short(R0) || R0, regs: hr, nat0: '전국', c0: ['전국'], dedupe: [['전남광주', ['광주', '전남']]], m: 'ast', t: 'raw',
          ms: hm.map(function (x) { return vm(x[1], x[2], x[3], 'price', 'avg', '만 원', 0, hsrc + (x[1] === 'inc' ? '. 경상소득은 조사 전년도 값' : ''), function (code) { return vS(A[x[0]].regions[code], x[3]); }); }) };
      }
      cardQ(c4, 'econ-region', 'c4', { view: hv, regs: regOpts(regs), post: [yr + '년 조사'], extra: [{ k: 'hyr', label: '조사 연도', opts: ys0.slice().reverse().map(function (y) { return [y, y + '년']; }), v: yr, base: String(SCR && SCR.hyr || ry.t[ry.t.length - 1]) }] });
      var tb = el('div', 'ec-hh');
      [[kAst, '자산'], [kDebt, '부채'], [kNet, '순자산'], [kInc, '경상소득(전년도)']].forEach(function (x) {
        if (!x[0]) return;
        var a = A[x[0]].regions[R0], n = A[x[0]].regions['전국'], va = at(a, yr), vn = at(n, yr);
        var it = el('div', 'ec-hh-i');
        it.appendChild(el('span', 'ec-hh-l', x[1]));
        it.appendChild(el('b', 'ec-hh-v', fmt(va, 0) + '만 원'));
        var bar = el('div', 'ec-hh-b'), mx = Math.max(va || 0, vn || 0) || 1;
        var b1 = el('i', 'a'); b1.style.width = ((va || 0) / mx * 100).toFixed(1) + '%'; var b2 = el('i', 'b'); b2.style.width = ((vn || 0) / mx * 100).toFixed(1) + '%';
        bar.appendChild(b1); bar.appendChild(b2); it.appendChild(bar);
        it.appendChild(el('span', 'ec-hh-n', '전국 ' + fmt(vn, 0) + '만 원 · ' + (va != null && vn ? (va >= vn ? '전국의 ' : '전국의 ') + fmt(va / vn * 100, 0) + '%' : '')));
        tb.appendChild(it);
      });
      c4.appendChild(tb);
      legend(c4, [[nm, 'a'], ['전국', 'b']]);
      src(c4, '자료: 국가데이터처·금융감독원·한국은행 「가계금융복지조사」(ECOS 903Y201), ' + yr + '년 조사. 경상소득은 조사 전년도 값입니다.');
      csvBtn(c4, nm + '_가구_자산부채소득_한국은행', ['조사 연도'].concat([[kAst, '자산'], [kDebt, '부채'], [kNet, '순자산'], [kInc, '경상소득(전년도)']].filter(function (x) { return x[0]; }).reduce(function (a, x) { return a.concat([nm + ' 가구당 ' + x[1] + '(만 원)', '전국 가구당 ' + x[1] + '(만 원)']); }, [])), function () {
        var L = []; [kAst, kDebt, kNet, kInc].filter(Boolean).forEach(function (k) { L.push(A[k].regions[R0]); L.push(A[k].regions['전국']); });
        return csvRows(L);
      });
      (function () {
        var man = function (x) { x = Math.round(x); var e = Math.floor(x / 10000), m = x % 10000; return e ? e + '억' + (m ? ' ' + fmt(m) + '만' : '') + ' 원' : fmt(m) + '만 원'; };
        var L = [], P2 = function (k) { var a = A[k].regions[R0], n = A[k].regions['전국']; var va = at(a, yr), vn = at(n, yr); return va != null && vn ? { a: va, n: vn, r: va / vn * 100 } : null; };
        var as = kAst && P2(kAst), db = kDebt && P2(kDebt), nt = kNet && P2(kNet), ic = kInc && P2(kInc);
        if (as) L.push(yr + '년 ' + nm + ' 가구당 평균 자산은 ' + RO(man(as.a)) + ' 전국(' + man(as.n) + ')의 ' + fmt(as.r, 0) + '%');
        if (db) L.push('부채는 ' + RO(man(db.a)) + ' 전국의 ' + fmt(db.r, 0) + '%' + (as ? ', 자산 대비 부채 비율은 ' + fmt(db.a / as.a * 100, 1) + '%(전국 ' + fmt(db.n / as.n * 100, 1) + '%)' : ''));
        if (ic) L.push('한 해 경상소득(' + (yr - 1) + '년)은 ' + RO(man(ic.a)) + ' 전국의 ' + fmt(ic.r, 0) + '%');
        var ry2 = A[kAst].regions[R0], y5 = String(+yr - 5), a5 = at(ry2, y5), a0 = at(ry2, yr);
        if (a5 && a0) L.push(nm + ' 가구당 자산은 ' + y5 + '년보다 ' + fmt(Math.abs((a0 / a5 - 1) * 100), 1) + '% ' + (a0 >= a5 ? '늘었음' : '줄었음'));
        read(c4, L);
        var TB = [];
        [[kAst, '가구당 자산'], [kDebt, '가구당 부채'], [kNet, '가구당 순자산'], [kInc, '가구당 경상소득(' + (yr - 1) + '년)']].forEach(function (x) { if (!x[0]) return; var q = P2(x[0]); if (q) TB.push([x[1], man(q.a), man(q.n), fmt(q.r, 0) + '%']); });
        c4._tbl = { head: ['항목(' + yr + '년 조사)', nm, '전국', '전국 대비'], widths: [3.4, 2.2, 2.2, 1.6], rows: TB };
      })();
    }
    });
    if (window.GBX && GBX.reportButton) GBX.reportButton(body, '이 화면을 보고서로 저장(한글, 그래프·해설 포함)', function () {
      return GBX.pageReport({ title: nm + ' 지역 경기·금융 동향', sub: '한국은행 경제통계시스템(ECOS) 공표 자료, 그래프 기간 ' + winLab(), root: body,
        lead: [{ h: '지역 경기 날씨(' + (st.bsi === 'bsi_m' ? '제조업' : '비제조업') + ' 업황 BSI)', lines: hero._read || [], src: '한국은행 경제통계시스템(ECOS) 「지역 기업경기실사지수」(512Y019)' }],
        tables: [regTable(st.reg, nm)], figH: nm + ' 금융 지표와 해설' });
    });
  }

  /* ── 3. 물가 계산기 ─────────────────────── */
  var EVT = [['199711', 'IMF 외환위기'], ['200206', '한일 월드컵'], ['200809', '세계 금융위기'], ['202003', '코로나19 확산']];
  function calcView(body) {
    var s = N('cpi_all') || N('cpi'), l = last(s), first = s.t[0];
    var box = el('section', 'ec-calc');
    var lt = el('div', 'ec-calc-l');
    lt.appendChild(el('p', 'ec-eyebrow', '물가 계산기 · 소비자물가지수 ' + ym(first) + '~' + ym(l.t)));
    lt.appendChild(el('h3', null, '그때 그 돈은 지금 얼마일까'));
    lt.appendChild(el('p', 'ec-hero-p', '두 시점의 소비자물가지수 비율로 같은 물건을 사는 데 드는 돈을 계산합니다. 품목마다 오른 폭은 다릅니다.'));
    var f = el('div', 'ec-calc-f');
    function lab(t, inp) { var l = el('label', 'ec-f'); l.appendChild(el('span', null, t)); l.appendChild(inp); f.appendChild(l); return inp; }
    var amt = lab('금액(원)', el('input')); amt.inputMode = 'numeric'; amt.value = '10,000'; amt.autocomplete = 'off';
    var y0 = Math.floor(mi(first) / 12), y1 = Math.floor(mi(l.t) / 12);
    function ymSel(def) {
      var w = el('span', 'ec-ym'), ys = el('select', 'ec-sel'), ms = el('select', 'ec-sel');
      for (var y = y1; y >= y0; y--) { var o = el('option', null, y + '년'); o.value = y; ys.appendChild(o); }
      for (var m = 1; m <= 12; m++) { var o2 = el('option', null, m + '월'); o2.value = m; ms.appendChild(o2); }
      ys.value = def.slice(0, 4); ms.value = +def.slice(4); w.appendChild(ys); w.appendChild(ms);
      return { w: w, get: function () { return ys.value + (ms.value < 10 ? '0' : '') + ms.value; }, set: function (t) { ys.value = t.slice(0, 4); ms.value = +t.slice(4); }, ys: ys, ms: ms };
    }
    var from = ymSel(tOf(mi(l.t) - 120)), to = ymSel(l.t);
    var lf = el('label', 'ec-f'); lf.appendChild(el('span', null, '그때')); lf.appendChild(from.w); f.appendChild(lf);
    var lt2 = el('label', 'ec-f'); lt2.appendChild(el('span', null, '지금')); lt2.appendChild(to.w); f.appendChild(lt2);
    lt.appendChild(f);
    var pre = el('div', 'ec-chips'); pre.setAttribute('aria-label', '그때 빨리 고르기');
    [[120, '10년 전'], [240, '20년 전'], [360, '30년 전']].forEach(function (x) { var b = el('button', 'ec-chip', x[1]); b.type = 'button'; b.addEventListener('click', function () { from.set(tOf(Math.max(mi(first), mi(l.t) - x[0]))); calc(); }); pre.appendChild(b); });
    EVT.forEach(function (x) { if (x[0] < first) return; var b = el('button', 'ec-chip', x[1] + '(' + x[0].slice(0, 4) + '.' + (+x[0].slice(4)) + ')'); b.type = 'button'; b.addEventListener('click', function () { from.set(x[0]); calc(); }); pre.appendChild(b); });
    lt.appendChild(pre);
    box.appendChild(lt);
    var out = el('div', 'ec-calc-o');
    var big = el('p', 'ec-calc-v'), why = el('p', 'ec-calc-w'), vis = el('div', 'ec-calc-vis');
    out.appendChild(el('span', 'ec-calc-k', '같은 물건을 사려면'));
    out.appendChild(big); out.appendChild(vis); out.appendChild(why);
    box.appendChild(out);
    body.appendChild(box);
    body.appendChild(el('p', 'src', SRC + ' 「소비자물가지수」(901Y009, 총지수, 2020=100). 계산: 금액 × 지금 지수 ÷ 그때 지수. 지수가 없는 달은 계산하지 않습니다.'));
    function calc() {
      var a = parseFloat(String(amt.value).replace(/[^0-9.]/g, '')), t0 = from.get(), t1 = to.get(), p0 = at(s, t0), p1 = at(s, t1);
      vis.textContent = '';
      if (!(a > 0) || p0 == null || p1 == null) { big.textContent = '–'; why.textContent = p0 == null || p1 == null ? '고른 달의 지수가 없습니다(' + ym(first) + '~' + ym(l.t) + ' 사이에서 고르세요).' : '금액을 넣어 주세요.'; return; }
      var v = a * p1 / p0, k = p1 / p0;
      big.textContent = fmt(Math.round(v / 10) * 10) + '원';
      why.textContent = ym(t0) + '의 ' + fmt(a) + '원은 ' + ym(t1) + '의 ' + fmt(Math.round(v / 10) * 10) + '원과 같은 값어치입니다. 물가는 ' + fmt(k, 2) + '배(' + sg((k - 1) * 100, 1) + '%)가 되었고, 같은 돈으로 살 수 있는 양은 ' + fmt(100 / k, 0) + '% 수준입니다.';
      // 같은 물건 값 비교 막대: 그때 금액과 지금 금액의 길이 비
      var mx = Math.max(a, v), row = el('div', 'ec-cmpbars');
      [['그때', a, ym(t0), 'b'], ['지금', v, ym(t1), 'a']].forEach(function (x) {
        var r = el('div', 'ec-cb'), lab = el('span', 'ec-cb-l'); lab.appendChild(el('b', null, x[0])); lab.appendChild(el('small', null, x[2])); r.appendChild(lab);
        var tr = el('div', 'ec-cb-t'), f = el('i', 'ec-cb-f ' + x[3]); f.style.width = (x[1] / mx * 100).toFixed(1) + '%'; tr.appendChild(f); r.appendChild(tr);
        r.appendChild(el('span', 'ec-cb-v', fmt(Math.round(x[1] / 10) * 10) + '원'));
        row.appendChild(r);
      });
      vis.appendChild(row);
    }
    [amt, from.ys, from.ms, to.ys, to.ms].forEach(function (x) { x.addEventListener(x.tagName === 'INPUT' ? 'input' : 'change', calc); });
    amt.addEventListener('blur', function () { var a = parseFloat(String(amt.value).replace(/[^0-9.]/g, '')); if (a > 0) amt.value = fmt(a); });
    if (Q) Q.bar(f, { key: 'econ-calc', apply: function () { var a = parseFloat(String(amt.value).replace(/[^0-9.]/g, '')); if (a > 0) amt.value = fmt(a); calc(); }, target: function () { return out; },
      describe: function () { var a = parseFloat(String(amt.value).replace(/[^0-9.]/g, '')); return Q.lab('전국 소비자물가', ym(from.get()) + ' → ' + ym(to.get()), a > 0 ? fmt(a) + '원' : ''); } });
    calc();
  }

  /* ── 4. 지역 물가 ─────────────────────────── */
  // 국가데이터처 「소비자물가조사」 시도별 지수(국가통계포털)와 경상북도 밥상물가. 상승률·순위·격차는 화면이 공표 지수로 계산한다.
  var PR = null, prLoading = null, PRF = {}, PRFL = {}, PRA = null, praLoading = null, GBH = null, gbhLoading = null;
  var PSRC = '자료: 국가데이터처 「소비자물가조사」(국가통계포털)';
  var PMAP = [['0', '총지수'], ['P:110', '생활물가지수'], ['L:10', '신선식품지수'], ['J:211', '농축수산물'], ['J:212', '공업제품'], ['J:2125', '석유류'], ['J:22', '서비스'], ['J:221', '집세'], ['J:2231', '외식']];
  var PTBL = { T: ['DT_1J22003', '소비자물가지수(2020=100)'], I: ['DT_1J22001', '지출목적별 소비자물가지수(품목포함, 2020=100)'], J: ['DT_1J22002', '품목성질별 소비자물가지수(2020=100)'],
    P: ['DT_1J22005', '생활물가지수(2020=100)'], L: ['DT_1J22004', '신선식품지수(2020=100)'] };
  function getJ(u) { if (window.GB && GB.json) return GB.json(u + '?v=' + VER, { cache: 'no-cache' }); return fetch(u + '?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function loadPR() {
    if (PR) return Promise.resolve(PR);
    if (!prLoading) prLoading = getJ('data/ecos/prices_region.json').then(function (d) {
      d.by = {}; d.kids = {}; d.ri = {}; d.sh = {}; d.bys = {};
      d.items.forEach(function (it) { d.by[it.c] = it; if (it.c !== '0') { var p = it.p || ('root:' + it.k); (d.kids[p] = d.kids[p] || []).push(it.c); } });
      d.regions.forEach(function (r, i) { d.ri[r[0]] = i; d.sh[r[0]] = r[2]; d.bys[r[2]] = r[0]; });
      PR = d; return d;
    }, function (e) { prLoading = null; throw e; });
    return prLoading;
  }
  function loadPF(c) { // 시도 하나의 분류별 지수 전체(공표 첫 달부터)
    if (PRF[c]) return Promise.resolve(PRF[c]);
    if (!PRFL[c]) PRFL[c] = getJ('data/ecos/prices/' + c + '.json').then(function (d) { d._u = {}; PRF[c] = d; return d; }, function (e) { PRFL[c] = null; throw e; });
    return PRFL[c];
  }
  function loadPA() { // 묶음 지수(총지수·품목성질별·생활물가·신선식품)를 모든 시도에 걸쳐(CSV용)
    if (PRA) return Promise.resolve(PRA);
    if (!praLoading) praLoading = getJ('data/ecos/prices/agg.json').then(function (d) { PRA = d; return d; }, function (e) { praLoading = null; throw e; });
    return praLoading;
  }
  function loadGBH() {
    if (GBH) return Promise.resolve(GBH);
    if (!gbhLoading) gbhLoading = getJ('data/ecos/prices/gb_hist.json').then(function (d) { GBH = d; return d; }, function (e) { gbhLoading = null; throw e; });
    return gbhLoading;
  }
  function unpack(a) { if (!a) return null; var m = mi(a[0]), t = [], v = []; for (var i = 1; i < a.length; i++) if (a[i] != null) { t.push(tOf(m + i - 1)); v.push(a[i]); } return { t: t, v: v }; }
  function pser(c, key) { var f = PRF[c]; if (!f) return null; if (!(key in f._u)) f._u[key] = unpack(f.s[key]); return f._u[key]; }
  function snapAt(key, c) { var a = PR.snap.v[key], i = PR.ri[c]; if (!a || i == null) return null; return { v: a[i * 3], m1: a[i * 3 + 1], y: a[i * 3 + 2] }; }
  function snapY(key, c) { var s = snapAt(key, c); return s && s.v != null && s.y ? (s.v / s.y - 1) * 100 : null; }
  function snapM(key, c) { var s = snapAt(key, c); return s && s.v != null && s.m1 ? (s.v / s.m1 - 1) * 100 : null; }
  function sido17() { return PR.regions.filter(function (r) { return r[0] !== 'T10' && r[0] !== 'T19'; }); }
  function inm(key) { return key === '0' ? '소비자물가' : PR.by[key] ? PR.by[key].n : key; }
  function ipath(key) { var out = [], r = PR.by[key], g = 0; while (r && r.p && PR.by[r.p] && g++ < 8) { r = PR.by[r.p]; out.unshift(short(r.n)); } var k = (PR.by[key] || {}).k; out.unshift({ I: '지출목적별', J: '품목성질별', P: '생활물가지수', L: '신선식품지수', T: '소비자물가' }[k] || ''); return out.filter(Boolean); }
  function ptbl(key) { var k = key === '0' ? 'T' : (PR.by[key] || {}).k || 'T'; return PTBL[k]; }
  function pc(x, d) { return x == null || !isFinite(x) ? '–' : (x < 0 ? '−' : '') + fmt(Math.abs(x), d == null ? 1 : d); } // 문장 속 값(양수는 부호 없이)
  function r1(x) { return Math.round(x * 10) / 10; }
  function keepY(f) { var y = window.scrollY; f(); window.scrollTo(0, y); }
  function pmapOpts() { return PMAP.filter(function (x) { return PR.snap.v[x[0]]; }).map(function (x) { return [x[0], x[0] === '0' ? '소비자물가(총지수)' : x[1]]; }); }
  function ranked(key) { // 17개 시도의 최근 달 1년 전 대비(높은 순)
    return sido17().map(function (r) { var s = snapAt(key, r[0]); return { c: r[0], s: r[2], v: snapY(key, r[0]), m: snapM(key, r[0]), x: s ? s.v : null }; })
      .filter(function (x) { return x.v != null; }).sort(function (a, b) { return b.v - a.v; });
  }
  /* 순위 문장: 화면에 보이는 값(소수 첫째 자리)이 같으면 같은 순위로 함께 적는다 */
  function tieGrp(rows, dir) { var s = dir > 0 ? rows : rows.slice().reverse(), v0 = r1(s[0].v); return s.filter(function (x) { return r1(x.v) === v0; }); }
  function grpTxt(g, u) { return g.map(function (x) { return x.s; }).join('·') + '(' + pc(g[0].v) + (u || '%') + ')'; }
  function rankAt(rows, c) {
    var me = rows.filter(function (x) { return x.c === c; })[0]; if (!me) return null;
    var v = r1(me.v);
    return { me: me, pos: rows.filter(function (x) { return r1(x.v) > v; }).length + 1, same: rows.filter(function (x) { return x.c !== c && r1(x.v) === v; }), n: rows.length };
  }
  function rankTxt(k) { return (k.same.length ? '공동 ' : '') + k.pos + '위'; }
  function meLine(rows, c, nm, natR) { // '경북은 3.1%로 17개 시도 가운데 공동 3위(강원과 같음), 전국보다 0.3%p 높음'
    var k = rankAt(rows, c), G = window.GBR; if (!k || !G) return null;
    var s = G.jo(nm, '은', '는') + ' ' + pc(k.me.v) + '%로 ' + k.n + '개 시도 가운데 ' + rankTxt(k) + (k.same.length ? '(' + G.jo(k.same.map(function (x) { return x.s; }).join('·'), '과', '와') + ' 같음)' : '');
    if (natR != null) { var gg = Math.round((r1(k.me.v) - natR) * 10) / 10; s += ', 전국보다 ' + (gg === 0 ? '높지도 낮지도 않음' : fmt(Math.abs(gg), 1) + '%p ' + (gg > 0 ? '높음' : '낮음')); }
    return s;
  }
  function prTable() { // 보고서용: 시도별 주요 물가 상승률(최근 달, 1년 전 대비)
    var ks = PMAP.filter(function (x) { return PR.snap.v[x[0]]; }).slice(0, 6), LT = PR.snap.t[0];
    var rows = [['T10', '전국']].concat(sido17().map(function (r) { return [r[0], r[2]]; })).map(function (r) {
      return [r[1]].concat(ks.map(function (k) { var y = snapY(k[0], r[0]); return y == null ? '–' : sg(y, 1) + '%'; }));
    });
    return { h: '시도별 물가 상승률(' + ym(LT) + ', 1년 전 대비)', head: ['시도'].concat(ks.map(function (k) { return k[1]; })), widths: [1.6].concat(ks.map(function () { return 1.4; })), rows: rows,
      src: '국가데이터처 「소비자물가조사」(국가통계포털) 시도별 「소비자물가지수」·「생활물가지수」·「신선식품지수」·「품목성질별 소비자물가지수」. 상승률은 지수로 계산' };
  }
  function lvl(g, gm) { if (!g) return 'pr-0'; var k = Math.max(1, Math.min(3, Math.ceil(Math.abs(g) / gm * 3 - 1e-9))); return (g > 0 ? 'pr-a' : 'pr-b') + k; }

  /* 지역 물가 보기 설정: 시도 지수(2020=100)는 시도마다 따로 받으므로, 비교·순위에 필요한 시도 자료를 받은 뒤 그린다 */
  function PM(key) {
    var short = key === '0' ? '소비자물가지수' : inm(key), tb = ptbl(key);
    return vm(key, short + (key === '0' ? '(총지수, 2020=100)' : '(2020=100)'), short, 'index', 'avg', '', 2, PSRC.replace(/^자료:\s*/, '') + ' 「' + tb[1] + '」(' + tb[0] + ', 시도별)', function (c) { return vS(pser(c, key), short); },
      { need: function (cs) { var miss = cs.filter(function (c) { return c && !PRF[c]; }); return miss.length ? Promise.all(miss.map(loadPF)) : null; } });
  }
  function vPr(list, keys, m0, t0, R0) {
    if (!Q) return null; var W = uWin(list.filter(Boolean));
    return { kind: 'ts', nat: 'M', u: UU(), win: W, span: Q.pkSpan(W[0], W[1], 'M'), reg: R0, regName: PR.sh[R0], regs: PR.regions.map(function (r) { return [r[0], r[2]]; }), nat0: 'T10', c0: ['T10'], rankRegs: sido17().map(function (r) { return r[0]; }),
      ms: keys.filter(function (k, i) { return keys.indexOf(k) === i && (k === '0' || PR.by[k]); }).map(PM), m: m0, t: t0 || 'yoy' };
  }
  function xsPr(R0, mk) { // 17개 시도 지수와 1년 전 같은 달 지수(최근 공표 달)
    var LT = PR.snap.t[0];
    var ms = pmapOpts().map(function (x) {
      var tb = ptbl(x[0]), m = vm(x[0], (x[0] === '0' ? '소비자물가지수(총지수, 2020=100)' : x[1] + '(2020=100)'), x[0] === '0' ? '소비자물가' : x[1], 'index', 'avg', '', 2, PSRC.replace(/^자료:\s*/, '') + ' 「' + tb[1] + '」(' + tb[0] + ', 시도별)');
      m.rows = function () { return sido17().map(function (r) { var a = snapAt(x[0], r[0]); return a && a.v != null ? { k: r[0], name: r[2], v: a.v, pv: a.y } : null; }).filter(Boolean); };
      m.prev = true; m.at = ym(LT); return m;
    });
    return { kind: 'xs', focus: R0, unitWord: '시도', colName: '시도', ms: ms, m: mk, t: 'yoy', g: 'rank' };
  }
  function pricesView(body) {
    if (!PR) {
      body.appendChild(el('p', 'note', '지역 물가 자료를 불러오는 중입니다.'));
      loadPR().then(function () { if (cur === 'prices') show('prices'); }, function () { body.textContent = ''; body.appendChild(el('p', 'note', '지역 물가 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')); });
      return;
    }
    if (!PR.snap.v[st.pmap]) st.pmap = '0';
    var pcode = function (r) { var c = r === '전남광주' ? 'T19' : PR.bys[r]; return c && c !== 'T10' && PR.ri[c] != null ? c : null; }; // 메뉴 지역(경북) → 물가 지역 코드(T81)
    if (!pcode(st.reg)) st.reg = '경북';
    st.preg = pcode(st.reg);
    var LT = PR.snap.t[0], R0 = st.preg, nm = PR.sh[R0], mk = st.pmap, mname = inm(mk), in17 = R0 !== 'T19';
    var pregs = regOpts(PR.regions.filter(function (r) { return r[0] !== 'T10'; }).map(function (r) { return r[2]; }));
    function go(c) { st.preg = c; st.reg = PR.sh[c]; if (Q) Q.reg.set(st.reg); keepY(function () { show('prices'); }); }
    // 0. 지역 고르기 + 그래프 기간 + 조회(화면 맨 위)
    var pick = el('div', 'ec-reg');
    pick.appendChild(el('span', 'ec-bar-l', '지역'));
    var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '지역 고르기');
    PR.regions.forEach(function (r) { if (r[0] === 'T10') return; var o = el('option', null, r[0] === 'T19' ? '전남광주(통합)' : r[2]); o.value = r[0]; if (r[0] === R0) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { var v = sel.value, f = function () { go(v); }; if (Q && Q.later) Q.later(sel, f, true); else f(); }); // 고른 지역은 「조회」를 누를 때 반영
    pick.appendChild(sel);
    var bar = el('div', 'ec-bar-top');
    econPath(body, 'prices', PR.regions.filter(function (r) { return r[0] !== 'T10' && PR.ri[r[0]] != null; }).map(function (r) { return PR.sh[r[0]]; }));
    var cond = el('div', 'ec-cond'); cond.appendChild(pick); cond.appendChild(bar); body.appendChild(cond);
    // 1. 17개 시도 물가 지도
    var hero = el('section', 'ec-hero ec-hero-wx ec-hero-pr');
    var nat = snapY(mk, 'T10'), rows = ranked(mk), natR = nat == null ? null : r1(nat);
    var gm = Math.max(0.1, Math.max.apply(null, rows.map(function (x) { return Math.abs(r1(x.v) - natR); }).concat([0])));
    withQ('econ-prices', 'map', function () {
    var R0 = pcode(st.reg) || 'T81', nm = PR.sh[R0];
    var ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', '지역 물가 · ' + ym(LT) + ' 기준 · 국가데이터처 소비자물가조사'));
    var hh3 = el('h3', null, '17개 시도 물가, 1년 전보다 얼마나 올랐나'); ht.appendChild(hh3);
    cardQ(ht, 'econ-prices', 'map', { regs: pregs, regLab: fullNm(st.reg) + ' 강조', post: [mk === '0' ? '소비자물가' : mname, ym(LT) + ' 기준'], after: hh3, title: '17개 시도 물가 지도' });
    ht.appendChild(el('p', 'ec-hero-p', '시도별 소비자물가지수를 1년 전 같은 달과 비교한 상승률입니다. 칸 아래 숫자는 전국 상승률과의 차이이고, 색이 진할수록 차이가 큽니다. 칸을 누르면 그 시도의 그래프로 바뀝니다.'));
    chips(ht, pmapOpts(), mk, function (v) { st.pmap = v; keepY(function () { show('prices'); }); }, '지도에 보일 물가');
    var lg = el('div', 'ec-pr-lg');
    lg.appendChild(el('span', null, '전국보다 낮음'));
    ['pr-b3', 'pr-b2', 'pr-b1', 'pr-0', 'pr-a1', 'pr-a2', 'pr-a3'].forEach(function (k) { lg.appendChild(el('i', k)); });
    lg.appendChild(el('span', null, '높음'));
    lg.appendChild(el('span', 'ec-pr-lg-n', '가장 진한 색은 전국과 ' + fmt(gm, 1) + '%p 차이'));
    ht.appendChild(lg);
    hero.appendChild(ht);
    var map = el('div', 'ec-tiles'); map.setAttribute('role', 'list');
    Object.keys(TILE).forEach(function (s) {
      var p = TILE[s], code = PR.bys[s], row = rows.filter(function (x) { return x.s === s; })[0], g = row && natR != null ? Math.round((r1(row.v) - natR) * 10) / 10 : null;
      var b = el('div', 'ec-tile ' + (row ? lvl(g, gm) : 'none') + (code === R0 ? ' sel' : ''));
      b.setAttribute('role', 'listitem');
      b.style.gridColumn = String(p[0] + 1); b.style.gridRow = String(p[1] + 1);
      b.appendChild(el('b', 'ec-tile-n', s));
      if (row) {
        b.appendChild(el('span', 'ec-tile-v', sg(row.v, 1) + '%'));
        b.appendChild(el('span', 'ec-tile-d', '전국 ' + (g === 0 ? '같음' : sg(g, 1) + '%p')));
        b.setAttribute('aria-label', s + ' ' + mname + ' 1년 전 대비 ' + sg(row.v, 1) + '%, 전국보다 ' + sg(g, 1) + '%p');
        b.tabIndex = 0; b.style.cursor = 'pointer';
        b.addEventListener('click', function () { go(code); });
        b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(code); } });
        bindTip(map, b, { title: s + ' · ' + mname, rows: [['기준', ym(LT)], ['지수(2020=100)', fmt(row.x, 2)], ['1년 전 대비', sg(row.v, 1) + '%'], ['전월 대비', sg(row.m, 1) + '%'], ['전국(1년 전 대비)', sg(nat, 1) + '%'], ['전국과 차이', sg(g, 1) + '%p']] });
      } else b.appendChild(el('span', 'ec-tile-x', '공표 값 없음'));
      map.appendChild(b);
    });
    hero.appendChild(map);
    hero.appendChild(el('p', 'src', PSRC + ' 「' + ptbl(mk)[1] + '」(' + ptbl(mk)[0] + ', 시도별). 상승률은 화면이 공표 지수로 계산했습니다. 2026년 출범한 전남광주통합특별시 지수는 광주·전남을 합친 값이라 지도와 순위에서 뺍니다.'));
    var hdl = el('div', 'ec-hero-dl'); hdl.appendChild(el('span', null, '지도 자료(19개 지역 지수, 공표 첫 달부터)')); ht.appendChild(hdl);
    csvBtn(hdl, '시도별_' + (mk === '0' ? '소비자물가' : mname) + '_지수_상승률_국가통계포털', ['시점'].concat(PR.regions.reduce(function (a, r) { return a.concat([r[2] + ' ' + mname + ' 지수(2020=100)', r[2] + ' 1년 전 대비(%)']); }, [])), function () {
      return loadPA().then(function (A) { var L = []; PR.regions.forEach(function (r) { var s = unpack((A.s[mk] || {})[r[0]]); L.push(s); L.push(s ? yoy(s) : null); }); return csvRows(L); });
    });
    (function () {
      var G = window.GBR, L = []; if (!G || nat == null || !rows.length) return;
      var up = rows.filter(function (x) { return r1(x.v) > natR; }).length, dn = rows.filter(function (x) { return r1(x.v) < natR; }).length;
      var hi = tieGrp(rows, 1), lo = tieGrp(rows, -1);
      L.push(ym(LT) + ' 전국 ' + mname + ' 상승률은 **' + pc(nat) + '%**(1년 전 같은 달 대비)');
      L.push('17개 시도 가운데 전국보다 높은 곳 ' + up + '곳, 낮은 곳 ' + dn + '곳' + (rows.length - up - dn ? ', 같은 곳 ' + (rows.length - up - dn) + '곳' : ''));
      L.push('가장 높은 곳은 ' + grpTxt(hi) + ', 가장 낮은 곳은 ' + G.ro(grpTxt(lo)) + ' ' + fmt(Math.abs(r1(hi[0].v) - r1(lo[0].v)), 1) + '%p 차이');
      var ml = meLine(rows, R0, nm, natR); if (ml) L.push(ml);
      G.box(hero, L, { title: '지도 읽기' });
    })();
    });
    body.appendChild(hero);

    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);
    cards.appendChild(el('p', 'note', nm + '·전국 품목 자료를 불러오는 중입니다.'));
    var tail = el('div'); body.appendChild(tail);
    var need = [R0, 'T10']; // 카드에서 따로 고른 지역 자료도 함께
    if (Q) { var ovs = Q.ov('econ-prices'); Object.keys(ovs).forEach(function (k) { var c = ovs[k].reg && pcode(ovs[k].reg); if (c && need.indexOf(c) < 0) need.push(c); }); }
    if (need.every(function (c) { return PRF[c]; })) draw(); // 이미 받은 자료면 바로 그린다(다시 그릴 때 화면이 튀지 않게)
    else Promise.all(need.map(loadPF)).then(function () { if (cur === 'prices' && st.preg === R0 && cards.isConnected) draw(); }, function () { cards.textContent = ''; cards.appendChild(el('p', 'note', '시도 품목 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')); });

    function draw() {
      cards.textContent = ''; bar.textContent = '';
      var tA = pser(R0, '0'), tN = pser('T10', '0'), yA = yoy(tA), yN = yoy(tN), G = window.GBR;
      bar.appendChild(el('span', 'ec-bar-l', '그래프 기간')); rangeBar(bar, function () { keepY(draw); }, null, spanMonths([tA, tN]));
      if (Q) Q.bar(bar, { key: 'econ-prices', apply: function () { Q.reg.set(st.reg); qre(); }, describe: function () { return Q.lab(fullNm(st.reg), perLab(spanMonths([tA, tN])), uOn() ? Q.UN[UU()] + ' 단위' : ''); } });

      // 2. 고른 시도와 전국 상승률
      withQ('econ-prices', 'c1', function () {
      var R0 = pcode(st.reg) || 'T81', nm = PR.sh[R0], tA = pser(R0, '0'), yA = yoy(tA);
      var c1 = card(cards, nm + ' 소비자물가 상승률', '총지수를 1년 전 같은 달과 비교한 상승률입니다. 점선은 0%입니다.', true);
      cardQ(c1, 'econ-prices', 'c1', { view: vPr([tA, tN], PMAP.map(function (x) { return x[0]; }), '0', 'yoy', R0), regs: pregs, mm: spanMonths([tA, tN]), ru: [['상승률', 'yoy', 'avg', '지수']], post: ['소비자물가 총지수'] });
      legend(c1, [[nm, 'a'], ['전국', 'b']]);
      tchart(chartBox(c1), [{ name: nm, rn: nm + ' 소비자물가 상승률', t: yA.t, v: yA.v, cls: 'a', rule: 'yoy', base: tA, bn: '지수' }, { name: '전국', rn: '전국 소비자물가 상승률', t: yN.t, v: yN.v, cls: 'b', rule: 'yoy', base: tN, bn: '지수' }], P({ unit: '%', td: 1, kind: 'rate', ref: [{ v: 0 }], aria: nm + '과 전국 소비자물가 상승률 추이' }));
      tableView(c1, ['월', nm + ' 상승률', '전국 상승률', nm + ' 지수'], yA.t.slice(-13).reverse().map(function (t) { var a = at(yA, t), n = at(yN, t); return [ym(t), a == null ? '–' : fmt(a, 1) + '%', n == null ? '–' : fmt(n, 1) + '%', fmt(at(tA, t), 2)]; }), true);
      src(c1, PSRC + ' 「소비자물가지수(2020=100)」(DT_1J22003, 시도별 총지수, 공표 첫 달은 ' + nm + ' ' + ym(tA.t[0]) + '·전국 ' + ym(tN.t[0]) + '). 상승률은 화면이 1년 전 같은 달 지수와 비교해 계산했습니다.');
      csvBtn(c1, nm + '_전국_소비자물가_국가통계포털', ['시점', nm + ' 소비자물가지수(2020=100)', '전국 소비자물가지수(2020=100)', nm + ' 상승률(1년 전 대비, %)', '전국 상승률(1년 전 대비, %)'], function () { return csvRows([tA, tN, yA, yN]); });
      if (G && yA.t.length) {
        var L1 = TR({ name: nm + ' 소비자물가 상승률', t: yA.t, v: yA.v, lab: ym, unit: '%', d: 1, kind: 'rate', step: '전월', yoy: 12, stepUnit: '개월', win: win(yA), winLab: winLab() });
        var P1 = G.pair({ a: { name: nm, t: yA.t, v: yA.v }, b: { name: '전국', t: yN.t, v: yN.v }, lab: ym, unit: '%', d: 1, kind: 'rate', stepUnit: '개월', win: { a: win(yA), b: win(yN) }, winLab: winLab() });
        var la = last(tA), pm = la ? at(tA, tOf(mi(la.t) - 1)) : null;
        var LL = [L1[0], P1[0]];
        if (la && pm) LL.push(ym(la.t) + ' ' + nm + ' 소비자물가지수는 ' + fmt(la.v, 2) + '(2020=100)로 전월 대비 ' + sg((la.v / pm - 1) * 100, 1) + '%');
        read(c1, LL.concat(L1.slice(1), P1.slice(1)).filter(Boolean));
      }
      });

      // 3. 17개 시도 순위
      withQ('econ-prices', 'c2', function () {
      var R0 = pcode(st.reg) || 'T81', nm = PR.sh[R0];
      var c2 = card(cards, '17개 시도 ' + (mk === '0' ? '소비자물가' : mname) + ' 상승률', ym(LT) + ', 1년 전 같은 달 대비입니다. 고른 시도는 진하게, 점선은 전국입니다. 막대를 누르면 그 시도로 바뀝니다.', true);
      cardQ(c2, 'econ-prices', 'c2', { view: xsPr(R0, mk), regs: pregs, regLab: fullNm(st.reg) + ' 강조', post: [mk === '0' ? '소비자물가' : mname, ym(LT) + ' 기준'] });
      chips(c2, pmapOpts(), mk, function (v) { st.pmap = v; keepY(function () { show('prices'); }); }, '비교할 물가');
      hbars(chartBox(c2), rows.map(function (x) { return { label: x.s, v: x.v, hi: x.c === R0, on: function () { go(x.c); } }; }), { fmt: function (v) { return sg(v, 1) + '%'; }, name: '1년 전 대비', ref: nat == null ? null : { v: nat, label: '전국' }, aria: '시도별 ' + mname + ' 상승률' });
      tableView(c2, ['시도', '1년 전 대비', '전월 대비', '지수(2020=100)'], [['전국', sg(nat, 1) + '%', sg(snapM(mk, 'T10'), 1) + '%', fmt((snapAt(mk, 'T10') || {}).v, 2)]].concat(rows.map(function (x) { return [x.s, sg(x.v, 1) + '%', sg(x.m, 1) + '%', fmt(x.x, 2)]; })));
      src(c2, PSRC + ' 「' + ptbl(mk)[1] + '」(' + ptbl(mk)[0] + ', 시도별). 상승률은 화면이 지수로 계산했습니다.');
      csvBtn(c2, '시도별_' + (mk === '0' ? '소비자물가' : mname) + '_지수_국가통계포털', ['시점', '시도', mname + ' 지수(2020=100)', '1년 전 대비(%)'], function () {
        return loadPA().then(function (A) {
          var out = []; PR.regions.forEach(function (r) { var s = unpack((A.s[mk] || {})[r[0]]); if (!s) return; var y = yoy(s); s.t.forEach(function (t, i) { var yy = at(y, t); out.push([t, r[1], s.v[i], yy == null ? '' : r4(yy)]); }); });
          return out.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
        });
      });
      if (G && rows.length >= 3) (function () {
        var L = [], hi = tieGrp(rows, 1), lo = tieGrp(rows, -1), nx = rows.filter(function (x) { return r1(x.v) < r1(hi[0].v); });
        var s = ym(LT) + ' ' + (mk === '0' ? '소비자물가' : mname) + ' 상승률이 가장 높은 곳은 ' + grpTxt(hi);
        if (nx.length && r1(nx[0].v) > r1(lo[0].v)) s += ', 다음은 ' + grpTxt(tieGrp(nx, 1));
        L.push(s + ', 가장 낮은 곳은 ' + grpTxt(lo));
        var ml = meLine(rows, R0, nm, natR); if (ml) L.push(ml);
        var mm = rows.filter(function (x) { return x.m != null; }).map(function (x) { return { c: x.c, s: x.s, v: x.m }; }).sort(function (a, b) { return b.v - a.v; });
        if (mm.length >= 3) {
          var sgT = function (g) { return g.map(function (x) { return x.s; }).join('·') + '(' + sg(g[0].v, 1) + '%)'; }, mh = tieGrp(mm, 1), ml2 = tieGrp(mm, -1);
          if (r1(mh[0].v) !== r1(ml2[0].v)) L.push('전월 대비 상승률은 ' + G.jo(sgT(mh), '이', '가') + ' 가장 높고 ' + G.jo(sgT(ml2), '이', '가') + ' 가장 낮음');
        }
        if (natR != null) { var up = rows.filter(function (x) { return r1(x.v) > natR; }).length; L.push('전국(' + pc(nat) + '%)보다 높은 곳은 ' + rows.length + '개 시도 가운데 ' + up + '곳'); }
        read(c2, L);
      })();
      });

      // 4. 품목별 물가
      withQ('econ-prices', 'c3', function () {
      var R0 = pcode(st.reg) || 'T81', nm = PR.sh[R0];
      var c3 = card(cards, nm + ' 품목별 물가', '품목 이름으로 찾거나 분류를 눌러 고르면 ' + josa(nm, '과', '와') + ' 전국의 1년 전 대비 상승률을 나란히 보고, 17개 시도와 견줍니다.', true);
      cardQ(c3, 'econ-prices', 'c3', { view: vPr([pser(R0, '0'), tN], [st.pitem, '0'].concat(PMAP.map(function (x) { return x[0]; })), st.pitem, 'yoy', R0), regs: pregs, mm: spanMonths([pser(R0, '0'), tN]), ru: [['상승률', 'yoy', 'avg', '지수']], post: [inm(st.pitem)] });
      var ib = el('div', 'ec-item'); c3.appendChild(ib);
      prItemView(ib, c3, R0, nm, draw, go);
      src(c3, PSRC + ' ' + (PR.meta.src || []).filter(function (x) { return x.tbl !== 'DT_1J22003'; }).map(function (x) { return '「' + x.name + '」(' + x.tbl + ')'; }).join('·') + ', 시도별. 상승률은 화면이 지수로 계산했습니다. 시도마다 조사하는 품목이 달라 공표 값이 없는 품목도 있습니다.');
      // 고른 품목: 19개 지역 전부(그래프의 시도·전국 선과 17개 시도 막대의 바탕), 공표 첫 달부터
      var b3 = csvBtn(c3, '시도별_' + inm(st.pitem).replace(/\s+/g, '_') + '_지수_국가통계포털', ['시점', '지역', '분류표', '분류 코드', '품목·분류', '지수(2020=100)', '1년 전 대비(%)'], function () {
        var k = st.pitem, it = PR.by[k] || {}, tb = ptbl(k);
        return Promise.all(PR.regions.map(function (r) { return loadPF(r[0]); })).then(function () {
          var out = [];
          PR.regions.forEach(function (r) { var s = pser(r[0], k); if (!s) return; var y = yoy(s); s.t.forEach(function (t, i) { var yy = at(y, t); out.push([t, r[1], tb[0], k.replace(/^.:/, ''), it.o || it.n || k, s.v[i], yy == null ? '' : r4(yy)]); }); });
          return out.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
        });
      });
      b3.textContent = '고른 품목 CSV'; b3.title = '고른 품목의 19개 지역 지수 전체 기간을 CSV로 내려받기';
      // 고른 시도의 모든 품목·분류(많이 오른·내린 품목 막대의 바탕), 공표 첫 달부터
      var b4 = csvBtn(c3, nm + '_모든_품목_소비자물가지수_국가통계포털', ['시점', '지역', '분류표', '분류 코드', '품목·분류', '상위 분류', '지수(2020=100)', '1년 전 대비(%)'], function () {
        var out = [];
        PR.items.forEach(function (it) {
          var s = pser(R0, it.c); if (!s || !s.t.length) return;
          var y = yoy(s), tb = ptbl(it.c), par = it.p && PR.by[it.p] ? (PR.by[it.p].o || PR.by[it.p].n) : '';
          s.t.forEach(function (t, i) { var yy = at(y, t); out.push([t, PR.regions[PR.ri[R0]][1], tb[0], it.c === '0' ? '0' : it.c.replace(/^.:/, ''), it.o || it.n, par, s.v[i], yy == null ? '' : r4(yy)]); });
        });
        return out;
      });
      b4.textContent = nm + ' 전 품목 CSV'; b4.title = nm + '의 모든 품목·분류 지수 전체 기간을 CSV로 내려받기';
      });

      // 5. 경북 22개 시군 밥상물가(오픈API, 받은 달)
      if (PR.gb) gbCard(cards, draw);
      // 6. 경북 밥상물가 흐름(누리집 월별 표)
      if (PR.meta.gbh) gbHistCard(cards, draw);

      tail.textContent = '';
      if (window.GBX && GBX.reportButton) GBX.reportButton(tail, '이 화면을 보고서로 저장(한글, 그래프·해설 포함)', function () {
        return GBX.pageReport({ title: '지역 물가 동향(' + ym(LT) + ' 기준)', sub: '국가데이터처 소비자물가조사·경상북도 밥상물가, 그래프 기간 ' + winLab(), root: cards,
          lead: [{ h: '17개 시도 물가 지도(' + (mk === '0' ? '소비자물가 총지수' : mname) + ')', lines: hero._read || [], src: '국가데이터처 「소비자물가조사」(국가통계포털) 시도별 지수' }],
          tables: [prTable()], figH: nm + ' 물가 그래프와 해설' });
      });
    }
  }

  function prItemView(box, card, R0, nm, redraw, go) {
    box.textContent = '';
    var LT = PR.snap.t[0], G = window.GBR;
    if (!PR.by[st.pitem]) st.pitem = PR.by['J:2231'] ? 'J:2231' : (PR.kids['root:I'] || PR.kids['root:J'])[0];
    var key = st.pitem, cur = PR.by[key];
    function pickIt(c) { st.pitem = c; keepY(redraw); }
    var ctl = el('div', 'ec-item-ctl');
    var sw = el('div', 'ec-item-find'), inp = el('input'); inp.type = 'search'; inp.placeholder = '품목 찾기 · 예: 외식, 쌀, 휘발유, 전기료, 치킨'; inp.setAttribute('aria-label', '품목 이름으로 찾기'); inp.autocomplete = 'off';
    var res = el('div', 'ec-item-res'); res.hidden = true;
    sw.appendChild(inp); sw.appendChild(res); ctl.appendChild(sw);
    inp.addEventListener('input', function () {
      var q = inp.value.replace(/\s+/g, ''); res.textContent = '';
      if (!q) { res.hidden = true; return; }
      var hits = PR.items.filter(function (r) { return r.c !== '0' && r.n.replace(/\s+/g, '').indexOf(q) >= 0; })
        .sort(function (a, b) { return (a.e === LT ? 0 : 1) - (b.e === LT ? 0 : 1) || a.n.length - b.n.length || (a.k < b.k ? -1 : 1); }).slice(0, 16);
      if (!hits.length) res.appendChild(el('p', 'ec-item-none', '"' + inp.value + '" 품목이 없습니다.'));
      hits.forEach(function (r) {
        var bt = el('button', 'ec-item-hit'); bt.type = 'button';
        bt.appendChild(el('b', null, r.n)); bt.appendChild(el('span', null, ipath(r.c).join(' › ') + (r.e !== LT ? ' · ' + r.e.slice(0, 4) + '년 공표 종료' : '') + (snapAt(r.c, R0) && snapAt(r.c, R0).v != null ? '' : ' · ' + nm + ' 공표 없음')));
        bt.addEventListener('click', function () { pickIt(r.c); });
        res.appendChild(bt);
      });
      res.hidden = false;
    });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Escape') { inp.value = ''; res.hidden = true; } if (e.key === 'Enter') { var f = res.querySelector('.ec-item-hit'); if (f) f.click(); } });
    var tops = (PR.kids['root:I'] || []).concat(PR.kids['root:J'] || [], ['P:110', 'L:10'].filter(function (c) { return PR.by[c]; })).map(function (c) { return [c, short(PR.by[c].n)]; });
    var topOf = key; while (PR.by[topOf] && PR.by[topOf].p) topOf = PR.by[topOf].p;
    chips(ctl, tops, topOf, pickIt, '분류');
    box.appendChild(ctl);
    var sA = pser(R0, key), sN = pser('T10', key), yA = yoy(sA), yN = yoy(sN), lA = last(yA), lN = last(yN);
    var hd = el('div', 'ec-item-hd');
    var nmEl = el('div', 'ec-item-nm'); nmEl.appendChild(el('span', 'ec-item-path', ipath(key).join(' › '))); nmEl.appendChild(el('b', null, cur.n)); hd.appendChild(nmEl);
    var facts = el('div', 'ec-item-facts');
    function fact(k, v) { var f = el('span'); f.appendChild(el('small', null, k)); f.appendChild(el('b', null, v)); facts.appendChild(f); }
    var rk = ranked(key), kk = lA && lA.t === LT ? rankAt(rk, R0) : null;
    fact(nm + ' 상승률' + (lA ? '(' + ym(lA.t) + ')' : ''), lA ? sg(lA.v, 1) + '%' : '–');
    fact('전국 상승률', lN ? sg(lN.v, 1) + '%' : '–');
    fact('17개 시도 가운데', kk ? rankTxt(kk) + ' / ' + kk.n + '곳' : '–');
    fact(nm + ' 공표 기간', sA && sA.t.length ? ym(sA.t[0]) + ' ~ ' + (sA.t[sA.t.length - 1] === LT ? '현재' : ym(sA.t[sA.t.length - 1])) : '–');
    hd.appendChild(facts); box.appendChild(hd);
    if (!sA || !yA.t.length) box.appendChild(el('p', 'note ec-none', nm + '의 "' + cur.n + '" 지수는 공표되지 않습니다. 전국 값만 그립니다.'));
    legend(box, [[nm, 'a'], ['전국', 'b']]);
    tchart(chartBox(box), [{ name: nm, rn: nm + ' ' + cur.n + ' 상승률', t: yA ? yA.t : [], v: yA ? yA.v : [], cls: 'a', rule: 'yoy', base: sA, bn: '지수' }, { name: '전국', rn: '전국 ' + cur.n + ' 상승률', t: yN ? yN.t : [], v: yN ? yN.v : [], cls: 'b', rule: 'yoy', base: sN, bn: '지수' }], P({ unit: '%', td: 1, kind: 'rate', ref: [{ v: 0 }], aria: nm + '과 전국의 ' + cur.n + ' 상승률' }));
    // 17개 시도 비교와 고른 시도에서 많이 오른·내린 품목
    var g2 = el('div', 'ec-item-rank'), natY = snapY(key, 'T10'), todo = []; box.appendChild(g2); // 칸을 모두 붙인 뒤에 그려야 막대 그림이 칸 너비에 맞는다
    if (rk.length >= 3) {
      var col = el('div', 'ec-item-rk'); col.appendChild(el('p', 'ec-sub-t', '17개 시도 비교 · ' + cur.n + ' · ' + ym(LT) + ', 1년 전 대비'));
      var cb = el('div', 'chart'); col.appendChild(cb); g2.appendChild(col);
      todo.push([cb, rk.map(function (x) { return { label: x.s, v: x.v, hi: x.c === R0, on: function () { go(x.c); } }; }), { fmt: function (v) { return sg(v, 1) + '%'; }, name: '1년 전 대비', ref: natY == null ? null : { v: natY, label: '전국' }, aria: '시도별 ' + cur.n + ' 상승률' }]);
    }
    var leaves = PR.items.filter(function (r) { return r.k === 'I' && !PR.kids[r.c] && r.e === LT; }), lr = [];
    leaves.forEach(function (r) { var y = snapY(r.c, R0); if (y != null) lr.push({ c: r.c, label: r.n, v: y }); });
    var upL = lr.slice().sort(function (a, b) { return b.v - a.v; }).slice(0, 10), dnL = lr.slice().sort(function (a, b) { return a.v - b.v; }).slice(0, 10);
    if (lr.length > 10) {
      [['많이 오른 품목', upL], ['많이 내린 품목', dnL]].forEach(function (x) {
        var col2 = el('div', 'ec-item-rk'); col2.appendChild(el('p', 'ec-sub-t', nm + ' ' + x[0] + ' 10 · ' + ym(LT) + ', 1년 전 대비'));
        var cb2 = el('div', 'chart'); col2.appendChild(cb2); g2.appendChild(col2);
        todo.push([cb2, x[1].map(function (r) { return { label: r.label, v: r.v, hi: r.c === key, on: function () { pickIt(r.c); } }; }), { fmt: function (v) { return sg(v, 1) + '%'; }, name: '1년 전 대비', aria: nm + ' ' + x[0] }]);
      });
    }
    todo.forEach(function (x) { hbars(x[0], x[1], x[2]); });
    if (lr.length > 10) box.appendChild(el('p', 'note', '시도 막대를 누르면 그 시도로, 품목 막대를 누르면 그 품목으로 바뀝니다. 오른·내린 품목은 ' + nm + '에서 공표되는 가장 아래 단계 품목 ' + fmt(lr.length) + '개 가운데 고른 것입니다.'));
    tableView(box, ['시도 · 품목', '1년 전 대비', '전월 대비', '지수(2020=100)'], (natY == null ? [] : [['전국', sg(natY, 1) + '%', sg(snapM(key, 'T10'), 1) + '%', fmt((snapAt(key, 'T10') || {}).v, 2)]]).concat(rk.map(function (x) { return [x.s, sg(x.v, 1) + '%', sg(x.m, 1) + '%', fmt(x.x, 2)]; }),
      (lr.length > 10 ? upL.concat(dnL.slice().reverse()) : []).map(function (r) { var s = snapAt(r.c, R0); return [r.label, sg(r.v, 1) + '%', sg(snapM(r.c, R0), 1) + '%', fmt(s ? s.v : null, 2)]; })));
    var dt = box.querySelector(':scope > details.tview'); if (dt) dt.querySelector('summary').textContent = '표로 보기(17개 시도의 ' + cur.n + (lr.length > 10 ? ', ' + nm + '에서 많이 오른·내린 품목' : '') + ')';
    // 그래프 읽기
    if (!G) return;
    var L = [];
    if (lA && yA.t.length) {
      var T1 = TR({ name: nm + ' ' + cur.n + ' 상승률', t: yA.t, v: yA.v, lab: ym, unit: '%', d: 1, kind: 'rate', step: '전월', yoy: 12, stepUnit: '개월', win: win(yA), winLab: winLab() });
      var P2 = yN && yN.t.length ? G.pair({ a: { name: nm + ' ' + cur.n, t: yA.t, v: yA.v }, b: { name: '전국', t: yN.t, v: yN.v }, lab: ym, unit: '%', d: 1, kind: 'rate', stepUnit: '개월', win: { a: win(yA), b: win(yN) }, winLab: winLab() }) : [];
      L.push(T1[0]); if (P2[0]) L.push(P2[0]); if (T1[1]) L.push(T1[1]);
    } else if (lN) L.push(ym(lN.t) + ' 전국 ' + G.jo(cur.n, '은', '는') + ' 1년 전보다 ' + fmt(Math.abs(lN.v), 1) + '% ' + (r1(lN.v) === 0 ? '변화 없음' : lN.v > 0 ? '상승' : '하락') + '(' + nm + ' 공표 값 없음)');
    var K0 = L.length; // 여기부터(시도 순위·많이 오른 품목, 그달 기준)는 단위와 상관없이 남긴다
    if (rk.length >= 3) L.push(ym(LT) + ' ' + cur.n + ' 상승률이 가장 높은 곳은 ' + grpTxt(tieGrp(rk, 1)) + ', 가장 낮은 곳은 ' + grpTxt(tieGrp(rk, -1)) + (kk ? ', ' + G.jo(nm, '은', '는') + ' 17개 시도 가운데 ' + rankTxt(kk) : ''));
    if (lr.length > 10) L.push(ym(LT) + ' ' + nm + '에서 가장 많이 오른 품목은 ' + upL.slice(0, 3).map(function (r) { return r.label + '(' + pc(r.v) + '%)'; }).join(', ') + ', 가장 많이 내린 품목은 ' + dnL.slice(0, 3).map(function (r) { return r.label + '(' + pc(r.v) + '%)'; }).join(', '));
    read(card, L, L.slice(K0));
  }

  /* 경상북도 밥상물가(오픈API): 받은 달마다 쌓인 값 가운데 가장 최근 달 */
  function gbCard(cards, redraw) {
    var B = PR.gb, M = B.months[B.months.length - 1], V = B.v[M], its = B.items.filter(function (i) { return V[i] && V[i].some(function (x) { return x != null; }); });
    if (!its.length) return;
    if (its.indexOf(st.gbi) < 0) st.gbi = its[0];
    var I = st.gbi, gi = B.regions.indexOf('경상북도'), avg = V[I][gi];
    var c = card(cards, '경북 22개 시군 밥상물가', '경상북도가 시군마다 조사한 주요 식료품 가격(원)입니다. 품목을 고르면 시군 순위와 경북 평균과의 차이를 봅니다. 조사 시점: 자료를 받은 달 기준(' + ym(M) + ').', true);
    var gbv = Q ? { kind: 'xs', focus: '', unitWord: '시군', colName: '시군', natName: '경북 평균', m: I, t: 'raw', g: 'rank', ms: its.map(function (it) {
      var m = vm(it, it + ' 가격(원)', it, 'price', 'avg', '원', 0, '경상북도 「경상북도_밥상물가 정보조회」(공공데이터포털 15143783, 오픈API, ' + ym(M) + ' 받음)'), a = V[it][gi];
      m.rows = function () { var o = []; B.regions.forEach(function (r, i) { if (r !== '경상북도' && V[it][i] != null) o.push({ k: r, name: r, v: V[it][i] }); }); return o; };
      m.natV = a == null ? null : a; m.at = ym(M); return m;
    }) } : null;
    cardQ(c, 'econ-prices', 'gb', { view: gbv, pre: ['경상북도 22개 시군', I, ym(M) + ' 받음'], note: st.reg !== '경북' ? '경상북도 시군 밥상물가는 경상북도만 조사·공표합니다(지금 고른 지역: ' + fullNm(st.reg) + ')' : '' });
    chips(c, its.map(function (i) { return [i, i]; }), I, function (v) { st.gbi = v; keepY(redraw); }, '품목');
    var rows = [];
    B.regions.forEach(function (r, i) { if (r === '경상북도') return; var v = V[I][i]; if (v != null) rows.push({ label: r, v: v }); });
    rows.sort(function (a, b) { return b.v - a.v; });
    c.appendChild(el('p', 'ec-sub-t', I + ' · ' + ym(M) + ' · 점선은 경북 평균'));
    hbars(chartBox(c), rows, { fmt: function (v) { return fmt(v, 0) + '원'; }, name: I, ref: avg == null ? null : { v: avg, label: '경북 평균' }, aria: '경북 시군별 ' + I + ' 가격' });
    var head = ['시군'].concat(its, [I + ' 경북 평균 대비']);
    var tb = B.regions.map(function (r, i) {
      var v = V[I][i], gap = v != null && avg ? sg((v / avg - 1) * 100, 1) + '%' : '–';
      return [r === '경상북도' ? '경북 평균' : r].concat(its.map(function (x) { var w = V[x][i]; return w == null ? '–' : fmt(w, 0); }), [r === '경상북도' ? '' : gap]);
    });
    tableView(c, head, tb);
    var dd = c.querySelector(':scope > details.tview'); if (dd) dd.querySelector('summary').textContent = '표로 보기(' + (B.regions.length - 1) + '개 시군 × ' + its.length + '개 품목, 원)';
    src(c, '자료: 경상북도 「경상북도_밥상물가 정보조회」(공공데이터포털 15143783, 오픈API). 오픈API 값에 조사일이 없어 자료를 받은 달(' + ym(M) + ')로 적고 달마다 쌓습니다. 품목 규격은 오픈API 명세에 적혀 있지 않습니다.');
    csvBtn(c, '경북_시군_밥상물가_오픈API', ['받은 달', '받은 날', '품목', '지역', '가격(원)', '경북 평균 대비(%)'], function () {
      var out = []; B.months.forEach(function (m) { B.items.forEach(function (it) { var a = (B.v[m][it] || [])[gi]; B.regions.forEach(function (r, i) { var v = (B.v[m][it] || [])[i]; out.push([m, B.got[m] || '', it, r, v == null ? '' : v, v != null && a && r !== '경상북도' ? r4((v / a - 1) * 100) : '']); }); }); });
      return out;
    });
    var G = window.GBR; if (!G || rows.length < 3) return;
    var L = [], top = [], hiG = rows.filter(function (x) { return x.v === rows[0].v; }), loG = rows.filter(function (x) { return x.v === rows[rows.length - 1].v; });
    rows.forEach(function (x) { if (top.length < 3 || x.v === top[top.length - 1].v) top.push(x); });
    var nmT = function (g) { return g.map(function (x) { return x.label; }).join('·') + '(' + fmt(g[0].v, 0) + '원)'; };
    if (loG[0].v < top[top.length - 1].v) L.push(ym(M) + ' ' + I + ' 가격이 비싼 곳은 ' + top.map(function (x) { return x.label + '(' + fmt(x.v, 0) + '원)'; }).join(', ') + ' 순, 가장 싼 곳은 ' + nmT(loG));
    if (avg) {
      var hi = hiG[0], lo = loG[0], up = rows.filter(function (x) { return x.v > avg; }).length;
      L.push('경북 평균(' + fmt(avg, 0) + '원)보다 비싼 곳은 ' + rows.length + '개 시군 가운데 ' + up + '곳');
      L.push('가장 비싼 ' + G.jo(nmT(hiG), '은', '는') + ' 경북 평균보다 ' + fmt(hi.v - avg, 0) + '원(' + fmt((hi.v / avg - 1) * 100, 1) + '%) 비싸고, 가장 싼 ' + G.jo(nmT(loG), '은', '는') + ' ' + fmt(avg - lo.v, 0) + '원(' + fmt((1 - lo.v / avg) * 100, 1) + '%) 쌈');
      if (lo.v > 0) L.push('가장 비싼 곳과 가장 싼 곳의 차이는 ' + fmt(hi.v - lo.v, 0) + '원으로 가장 싼 곳 값의 ' + fmt(hi.v / lo.v, 2) + '배');
    }
    var miss = B.regions.filter(function (r, i) { return r !== '경상북도' && V[I][i] == null; });
    if (miss.length) L.push('값이 없는 곳: ' + miss.join(', '));
    read(c, L);
  }

  /* 경상북도 물가정보 누리집 밥상물가(2009년 12월~2025년 1월 월별 표) */
  function gbHistCard(cards, redraw) {
    var c = card(cards, '경북 밥상물가 흐름', '경상북도 물가정보 누리집에 달마다 올라온 밥상물가 표(' + ym(PR.meta.gbh.first) + '~' + ym(PR.meta.gbh.last) + ')로 경북 평균과 고른 시군의 가격을 나란히 봅니다.', true);
    var hold = el('div'); c.appendChild(hold);
    hold.appendChild(el('p', 'note', '누리집 밥상물가 자료를 불러오는 중입니다.'));
    function fill(H) { withQ('econ-prices', 'gbh', function () { fill0(H); }); }
    function fill0(H) {
      hold.textContent = '';
      if (H.items.indexOf(st.gbhi) < 0) st.gbhi = H.items[0];
      if (H.regions.indexOf(st.gbhs) < 0 || st.gbhs === '경상북도') st.gbhs = '포항시';
      var I = st.gbhi, S0 = st.gbhs, u = H.units[I];
      var ctl = el('div', 'ec-bar-top'); hold.appendChild(ctl);
      chips(ctl, H.items.map(function (i) { return [i, i]; }), I, function (v) { st.gbhi = v; keepY(redraw); }, '품목');
      var w = el('span', 'ec-yr'); w.appendChild(el('span', 'ec-yr-l', '시군'));
      var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '시군 고르기');
      H.regions.forEach(function (r) { if (r === '경상북도') return; var o = el('option', null, r); o.value = r; if (r === S0) o.selected = true; sel.appendChild(o); });
      sel.addEventListener('change', function () { st.gbhs = sel.value; keepY(redraw); });
      w.appendChild(sel); ctl.appendChild(w);
      function ser(r) { var a = H.v[I][r] || [], t = [], v = []; a.forEach(function (x, i) { if (x != null) { t.push(H.months[i]); v.push(x); } }); return { t: t, v: v }; }
      var sA = ser(S0), sG = ser('경상북도');
      var gW = Q ? uWin([sA, sG]) : null, gbhv = Q ? { kind: 'ts', nat: 'M', u: UU(), win: gW, span: Q.pkSpan(gW[0], gW[1], 'M'), reg: S0, regName: S0, regs: H.regions.map(function (r) { return [r, r === '경상북도' ? '경북 평균' : r]; }), nat0: '경상북도', natName: '경북 평균', c0: ['경상북도'],
        ms: H.items.map(function (it) { var u2 = H.units[it]; return vm(it, it + ' 가격(원' + (u2 ? ', ' + u2[1] : '') + ')', it, 'price', 'avg', '원', 0, H.src + ', ' + ym(H.months[0]) + '~' + ym(H.months[H.months.length - 1]) + ' 공표분', function (r) { var a = H.v[it][r] || [], t = [], v = []; a.forEach(function (x, i) { if (x != null) { t.push(H.months[i]); v.push(x); } }); return t.length ? [{ name: it, t: t, v: v }] : []; }); }), m: I, t: 'raw' } : null;
      cardQ(c, 'econ-prices', 'gbh', { view: gbhv, pre: ['경상북도 ' + S0 + '·경북 평균', I], mm: spanMonths([sA, sG]), ru: [['가격', 'avg']], note: st.reg !== '경북' ? '경상북도 밥상물가는 경상북도만 조사·공표합니다(지금 고른 지역: ' + fullNm(st.reg) + ')' : '' });
      hold.appendChild(el('p', 'ec-sub-t', I + (u ? ' · 규격 ' + u[1] : '') + ' · 원'));
      legend(hold, [[S0, 'a'], ['경북 평균', 'b']]);
      tchart(chartBox(hold), [{ name: S0, rn: S0 + ' ' + I + ' 가격', t: sA.t, v: sA.v, cls: 'a', td: 0, rule: 'avg' }, { name: '경북 평균', rn: '경북 평균 ' + I + ' 가격', t: sG.t, v: sG.v, cls: 'b', td: 0, rule: 'avg' }], P({ unit: '원', td: 0, tdy: 0, kind: 'price', aria: S0 + '과 경북 평균 ' + I + ' 가격 추이' }));
      tableView(hold, ['월', S0, '경북 평균'], sG.t.slice(-13).reverse().map(function (t) { var a = at(sA, t), g = at(sG, t); return [ym(t), a == null ? '–' : fmt(a, 0) + '원', g == null ? '–' : fmt(g, 0) + '원']; }), true);
      var unitTxt = H.items.filter(function (i) { return H.units[i]; }).map(function (i) { return H.units[i][0] + ' ' + H.units[i][1]; }).join(', ');
      var noU = H.items.filter(function (i) { return !H.units[i]; }), noUT = noU.length ? '이며 ' + noU.map(function (i) { return '‘' + i + '’'; }).join('·') + josa(noU[noU.length - 1], '은', '는').slice(-1) + ' 규격 안내가 없습니다' : '입니다';
      src(hold, '자료: ' + H.src + ', ' + ym(H.months[0]) + '~' + ym(H.months[H.months.length - 1]) + ' 공표분. 규격은 누리집 표 아래 안내(' + unitTxt + ')' + noUT + '. 0으로 적힌 칸(그달 조사 값 없음)은 빼고 그렸습니다. 누리집 표와 오픈API는 따로 공표된 자료라 한 줄로 잇지 않았습니다.');
      var G = window.GBR;
      if (G && sG.t.length) {
        var L = TR({ name: '경북 평균 ' + I + ' 가격', t: sG.t, v: sG.v, lab: ym, unit: '원', d: 0, kind: 'price', step: '전월', yoy: 12, stepUnit: '개월', minRun: 99, win: win(sG), winLab: winLab() });
        if (sA.t.length) L = L.concat(G.pair({ a: { name: S0, t: sA.t, v: sA.v }, b: { name: '경북 평균', t: sG.t, v: sG.v }, lab: ym, unit: '원', d: 0, kind: 'amount', stepUnit: '개월', win: { a: win(sA), b: win(sG) }, winLab: winLab() }));
        var f0 = sG.v[0], f1 = sG.v[sG.v.length - 1];
        if (f0) L.push(ym(sG.t[sG.t.length - 1]) + ' 경북 평균 가격은 값이 있는 첫 달인 ' + ym(sG.t[0]) + '(' + fmt(f0, 0) + '원)보다 ' + fmt(Math.abs((f1 / f0 - 1) * 100), 1) + '% ' + (f1 >= f0 ? '높음' : '낮음'));
        GBR.box(c, c.__ua && uOn() ? uRead(c) : L, { before: hold.querySelector(':scope > details.tview') }); // 단위를 바꿨으면 묶은 값으로
      }
    }
    if (GBH) fill(GBH); else loadGBH().then(fill, function () { hold.textContent = ''; hold.appendChild(el('p', 'note', '누리집 밥상물가 자료를 불러오지 못했습니다.')); });
    csvBtn(c, '경북_시군_밥상물가_누리집_월별', ['조사월', '조사일', '품목', '규격', '지역', '가격(원)'], function () {
      return loadGBH().then(function (H) {
        var out = []; H.items.forEach(function (it) { var u = H.units[it]; H.regions.forEach(function (r) { (H.v[it][r] || []).forEach(function (v, i) { out.push([H.months[i], H.days[i], it, u ? u[1] : '', r, v == null ? '' : v]); }); }); });
        return out;
      });
    });
  }

  /* ── 틀 ─────────────────────────────────── */
  var TABS = [['', '경제 동향 한눈에'], ['market', '증시·환율·금리'], ['region', '지역 경기·금융'], ['prices', '지역 물가'], ['calc', '물가 계산기']];
  function show(param) {
    root = root || $('#econ-root'); if (!root) return;
    var raw = param || '';
    param = raw.split('/')[0];
    var mk = (param === 'market' || param === 'stock') && !!window.GBK; // 증시·환율·금리와 종목 하나(assets/market.js)
    if (TABS.map(function (x) { return x[0]; }).indexOf(param) < 0 && !mk) param = '';
    var tab = param === 'stock' ? 'market' : param;
    cur = mk ? raw : param;
    if (!D && !mk) { load().then(function () { if (cur === param) show(raw); }, function () { if (window.GB && GB.ErrorFallback) GB.ErrorFallback(root, { title: '한국은행 자료를 불러오지 못했습니다', onRetry: function () { show(raw); } }); else { root.textContent = ''; root.appendChild(el('p', 'note', '한국은행 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')); } }); return; }
    if (!mk) { regFromHash(raw); if (param !== 'calc') econHash(param); }
    root.textContent = '';
    var tabs = el('nav', 'ec-tabs'); tabs.setAttribute('aria-label', '경제 동향 화면');
    var rq = Q ? '/r=' + encodeURIComponent(Q.code(st.reg) || st.reg) : '';
    TABS.forEach(function (x) { var a = el('a', 'ec-tab', x[1]); a.href = '#econ' + (x[0] ? '/' + x[0] : '') + (x[0] === 'region' || x[0] === 'prices' ? rq : ''); if (x[0] === tab) a.setAttribute('aria-current', 'page'); tabs.appendChild(a); });
    root.appendChild(tabs);
    var body = el('div', 'ec-body'); root.appendChild(body);
    try {
      if (mk) window.GBK.view(body, raw); else if (param === 'region') regionView(body); else if (param === 'prices') pricesView(body); else if (param === 'calc') calcView(body); else nationView(body);
    } catch (e) { body.appendChild(el('p', 'note', '화면을 그리지 못했습니다(' + e.message + ').')); if (window.console) console.error(e); }
    var nm = TABS.filter(function (x) { return x[0] === tab; })[0][1], t = $('#econ-title'); if (t) t.textContent = nm;
    if (!mk) document.title = nm + ' · 주요 경제지표 동향 · 박종혁의 지역산업·공간정보 스마트 분석';
  }
  function load() {
    if (D) return Promise.resolve(D);
    if (!loading) loading = Promise.all([fetch('data/ecos/econ.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }),
      window.GBK ? window.GBK.load().catch(function () { return null; }) : null]).then(function (a) { D = a[0]; return D; }, function (e) { loading = null; throw e; }); // 일별 최신 값(기준금리·환율·주가지수)은 assets/market.js
    return loading;
  }
  var rt = null, lastW = 0;
  window.addEventListener('resize', function () {
    if (!root || root.closest('.view').hidden) return;
    var w = root.clientWidth; if (Math.abs(w - lastW) < 40) return; lastW = w;
    clearTimeout(rt); rt = setTimeout(function () { var y = window.scrollY, h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; } show(/^(market|stock)/.test(cur || '') && /^econ\/(market|stock)/.test(h) ? h.slice(5) : cur); window.scrollTo(0, y); }, 200);
  });
  /* 스마트 분석 보고서용: 한 시도의 경기·금융 요약 문장(지역 경기·금융 화면과 같은 계산) */
  function brief(reg) {
    return load().then(function () {
      var nm = FULL[reg] || reg, L = [], G = window.GBR, J2 = function (w, a, b) { return G ? G.jo(w, a, b) : w + a; };
      // 1. 업황 BSI(제조업): 평소(2015년~ 평균)와 비교
      var bs = D.reg.bsi_m && D.reg.bsi_m.regions[reg];
      if (bs && bs.t.length) {
        var l = last(bs), base = mean(bs.v.filter(function (x, i) { return bs.t[i] >= '201501' && bs.t[i] < l.t; })), d = l.v - base, w = wxOf(d), p12 = at(bs, tOf(mi(l.t) - 12));
        L.push(ym(l.t) + ' 제조업 업황 BSI는 ' + fmt(l.v, 0) + '(2015년 이후 평균 ' + fmt(base, 1) + '보다 ' + fmt(Math.abs(d), 1) + ' ' + (d >= 0 ? '높음' : '낮음') + ', 경기 날씨 ' + w.t + ')' + (p12 != null ? ', 1년 전 ' + fmt(p12, 0) : ''));
      }
      // 2. 가계대출 증가율과 연체율(전국과 비교)
      var hy = yoy(R('hh_loan', reg)), hn = yoy(R('hh_loan', '전국')), lh = last(hy);
      if (lh) { var nv = at(hn, lh.t); L.push(ym(lh.t) + ' 예금은행 가계대출 잔액은 1년 전보다 ' + sg(lh.v, 1) + '%' + (nv != null ? '(전국 ' + sg(nv, 1) + '%)' : '')); }
      [['dq_hh', '가계대출'], ['dq_sme', '중소기업대출']].forEach(function (k) {
        var a = R(k[0], reg), n = R(k[0], '전국'), la = last(a); if (!la) return; var nv2 = at(n, la.t);
        L.push(ym(la.t) + ' ' + k[1] + ' 연체율 ' + fmt(la.v, 2) + '%' + (nv2 != null ? ', 전국(' + fmt(nv2, 2) + '%)보다 ' + (Math.round(la.v * 100) === Math.round(nv2 * 100) ? '같음' : fmt(Math.abs(Math.round(la.v * 100) - Math.round(nv2 * 100)) / 100, 2) + '%p ' + (la.v > nv2 ? '높음' : '낮음')) : ''));
      });
      // 3. 땅값·미분양
      var ld = R('land', reg), l12 = sum12(ld), un = R('unsold', reg), lu = last(un);
      if (l12 != null) L.push(ym(last(ld).t) + '까지 12개월 땅값 변동률 ' + sg(l12, 2) + '%' + (sum12(R('land', '전국')) != null ? '(전국 ' + sg(sum12(R('land', '전국')), 2) + '%)' : ''));
      if (lu) { var u12 = at(un, tOf(mi(lu.t) - 12)); L.push(ym(lu.t) + ' 미분양 주택 ' + fmt(lu.v, 0) + '호' + (u12 != null ? ', 1년 전보다 ' + sg(lu.v - u12, 0) + '호' : '')); }
      // 4. 가구 자산·부채·소득(가계금융복지조사)
      var A = D.ann, keys = Object.keys(A), pk = function (re) { return keys.filter(function (k) { return re.test(A[k].name); })[0]; };
      var kA = pk(/가구당 자산/), kD = pk(/가구당 부채/), kI = pk(/경상소득/);
      if (kA && A[kA].regions[reg]) {
        var ry = A[kA].regions[reg], yr = ry.t[ry.t.length - 1], q = function (k) { var a = k && A[k].regions[reg], n = k && A[k].regions['전국']; var va = a ? at(a, yr) : null, vn = n ? at(n, yr) : null; return va != null && vn ? fmt(va / vn * 100, 0) + '%' : null; };
        var parts = [['자산', q(kA)], ['부채', q(kD)], ['경상소득', q(kI)]].filter(function (x) { return x[1]; });
        if (parts.length) L.push(yr + '년 가구당 평균 ' + parts.map(function (x) { return x[0] + '은 전국의 ' + x[1]; }).join(', ').replace('자산은', '자산은').replace(/부채은/, '부채는'));
      }
      return { h: nm + ' 지역 경기·금융(한국은행 경제통계)', lines: L, src: '한국은행 경제통계시스템(ECOS) 「지역 기업경기실사지수」(512Y019), 「예금은행 지역별 가계대출」(151Y003), 「예금은행 지역별 연체율」(141Y005), 「지가변동률」, 「미분양주택현황」, 「가계금융복지조사」(903Y201)' };
    });
  }
  window.GBE = { show: show, brief: brief };
  // site.js가 먼저 화면을 띄운 경우
  var h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; }
  if (h === 'econ' || h.indexOf('econ/') === 0) show(h.slice(5)); // 탭과 주소 조건(r=…)까지
})();
