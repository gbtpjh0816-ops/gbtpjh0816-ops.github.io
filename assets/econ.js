/* 주요 경제지표 동향: 한국은행 경제통계시스템(ECOS) 자료로 전국 물가·금리·환율·수출·경기심리와
   지역 경기·금융(경기 날씨 지도, 대출·연체율, 땅값, 미분양, 가구 자산·부채)을 보여 주고, 물가 계산기를 둔다.
   수치는 data/ecos/econ.json(매달 20일 자동 갱신)에서 화면이 직접 계산한다. 해석 문장은 숫자의 크기·방향만 말하고 원인은 단정하지 않는다. */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var S = V.S, T = V.T, tw = V.tw, el = V.el, $ = V.$, $$ = V.$$, bindTip = V.bindTip;
  var VER = '20261129e1';
  var D = null, loading = null, root = null, cur = null;
  var st = { range: 60, y0: null, y1: null, item: 'A', cpi: 'cpi_A', bsi: 'bsi_m', reg: '경북', dq: 'dq_hh', rank: 'hhg' };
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
  function svgIn(box, w, h, aria) { return S('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': aria || '' }, box); }
  function wOf(box) { return Math.max(290, Math.round(box.clientWidth || (root && root.clientWidth) || 560)); }

  /* 시계열 선: list [{name, t, v, cls:'a'|'b'|'k', step, dash}], o {h, td, unit, ref:[{v,label}], range, aria, area} */
  function tchart(box, list, o) {
    o = o || {};
    list = list.filter(function (s) { return s && s.t && s.t.length; });
    if (!list.length) { box.appendChild(el('p', 'note', '자료가 없습니다.')); return; }
    var mEnd = Math.max.apply(null, list.map(function (s) { return mi(s.t[s.t.length - 1]); }));
    var mFirst = Math.min.apply(null, list.map(function (s) { return mi(s.t[0]); }));
    var mStart = o.range > 0 ? mEnd - o.range + 1 : mFirst;
    var mLast = mEnd;
    if (o.y0 != null) { mStart = Math.max(mFirst, o.y0 * 12); mEnd = Math.min(mEnd, o.y1 * 12 + 11); }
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
    var tks = ticks(lo, hi, narrow ? 4 : 5), lw = Math.max.apply(null, tks.map(function (t) { return tw(fmt(t, o.tdy == null ? (Math.abs(hi - lo) < 10 ? 1 : 0) : o.tdy), 12); })) + 12;
    var svg = svgIn(box, w, h, o.aria);
    var x0 = lw, x1 = w - rw, span = Math.max(1, mEnd - mStart);
    function X(m) { return x0 + (m - mStart) / span * (x1 - x0); }
    function Y(v) { return top + (hi - v) / (hi - lo) * (h - top - bot); }
    tks.forEach(function (t) { var y = Y(t); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, fmt(t, o.tdy == null ? (Math.abs(hi - lo) < 10 ? 1 : 0) : o.tdy), '', 'end'); });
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
    function at2(m) {
      hair.style.display = ''; hair.setAttribute('x1', X(m)); hair.setAttribute('x2', X(m));
      cut.forEach(function (c, k) { var i = c.m.indexOf(m); if (i < 0) { dots[k].style.display = 'none'; return; } dots[k].style.display = ''; dots[k].setAttribute('cx', X(m)); dots[k].setAttribute('cy', Y(c.v[i])); });
      var info = { title: ym(tOf(m)), rows: cut.map(function (c) { var i = c.m.indexOf(m); return [c.s.name, i < 0 ? '–' : fmt(c.v[i], tdOf(c)) + u]; }) };
      var bx = box.getBoundingClientRect(), sv = svg.getBoundingClientRect(), k2 = sv.width / w;
      V.showTip(box, info, (X(m) * k2) + (sv.left - bx.left), (top + 4) * k2 + (sv.top - bx.top));
    }
    function off() { curM = null; hair.style.display = 'none'; dots.forEach(function (dd) { dd.style.display = 'none'; }); V.hideTip(box); }
    function move(e) {
      var sv = svg.getBoundingClientRect(), x = (e.clientX - sv.left) * (w / sv.width);
      var m = Math.max(mStart, Math.min(mEnd, Math.round(mStart + (x - x0) / (x1 - x0) * span)));
      if (m !== curM) { curM = m; at2(m); }
    }
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', off);
    hit.addEventListener('focus', function () { curM = mEnd; at2(mEnd); }); hit.addEventListener('blur', off);
    hit.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      e.preventDefault(); curM = Math.max(mStart, Math.min(mEnd, (curM == null ? mEnd : curM) + d)); at2(curM);
    });
  }

  /* 월별 막대(흑자·적자처럼 부호가 있는 값): s {t, v}, o {range, td, unit, aria, name} */
  function mbars(box, s, o) {
    o = o || {};
    var n = s.t.length, k0 = Math.max(0, n - (o.range || 24)), t = s.t.slice(k0), v = s.v.slice(k0);
    if (o.y0 != null) { t = []; v = []; s.t.forEach(function (x, i) { var y = +x.slice(0, 4); if (y >= o.y0 && y <= o.y1) { t.push(x); v.push(s.v[i]); } }); }
    if (t.length > 120) { // 막대가 너무 많으면 해마다 합쳐서 보여 준다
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
      bindTip(box, g, { title: o.yearly ? tt.slice(0, 4) + '년 합계' : ym(tt), rows: [[o.name || '값', sg(v[i], o.td || 0) + (o.unit || '')]] });
      if (+tt.slice(4) === 1 || i === 0) {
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
    rows.forEach(function (r, i) {
      var y = top + i * rh + (rh - bh) / 2, g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      S('rect', { x: 0, y: top + i * rh, width: w, height: rh, 'class': 'hit' }, g);
      T(g, x0 - 8, y + bh / 2 + 4, r.label, r.hi ? 'strong' : 'ink', 'end');
      var xa = Math.min(X(r.v), xb), xz = Math.max(X(r.v), xb), bw = Math.max(1, xz - xa), rr = Math.min(4, bw / 2, bh / 2);
      var pos = r.v >= 0;
      var d = pos ? 'M' + xa + ',' + y + 'H' + (xz - rr) + 'Q' + xz + ',' + y + ' ' + xz + ',' + (y + rr) + 'V' + (y + bh - rr) + 'Q' + xz + ',' + (y + bh) + ' ' + (xz - rr) + ',' + (y + bh) + 'H' + xa + 'Z'
        : 'M' + xz + ',' + y + 'H' + (xa + rr) + 'Q' + xa + ',' + y + ' ' + xa + ',' + (y + rr) + 'V' + (y + bh - rr) + 'Q' + xa + ',' + (y + bh) + ' ' + (xa + rr) + ',' + (y + bh) + 'H' + xz + 'Z';
      S('path', { d: d, 'class': 'ec-bar ' + (r.hi ? 'ec-hi' : 'ec-mu') }, g);
      T(g, pos ? xz + 6 : xb + 6, y + bh / 2 + 4, o.fmt(r.v), r.hi ? 'strong' : 'ink', 'start');
      bindTip(box, g, { title: r.label, rows: [[o.name || '값', o.fmt(r.v)]] });
      if (r.on) { g.style.cursor = 'pointer'; g.addEventListener('click', r.on); g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); r.on(); } }); }
    });
    S('line', { x1: xb, x2: xb, y1: top - 2, y2: top + rows.length * rh, 'class': 'axis' }, svg);
    if (o.ref) {
      var xr = X(o.ref.v);
      S('line', { x1: xr, x2: xr, y1: top - 2, y2: top + rows.length * rh + 4, 'class': 'ref', 'stroke-dasharray': '4 3' }, svg);
      T(svg, xr, top + rows.length * rh + 16, o.ref.label + ' ' + o.fmt(o.ref.v), 'strong', 'middle');
    }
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
  function tableView(c, cols, rows) { // 그래프 아래 '표로 보기'(최근 값)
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
  function P(o) { o.range = st.range; o.y0 = st.y0; o.y1 = st.y1; return o; }
  function spanYears(list) { // 이 화면 그래프 자료 가운데 가장 이른 해와 마지막 해(물가 계산기용 1965년 자료는 빼고)
    var a = 9999, b = 0;
    (list || Object.keys(D.nat).filter(function (k) { return k !== 'cpi_all'; }).map(function (k) { return D.nat[k]; })).forEach(function (s) {
      if (s && s.t && s.t.length) { a = Math.min(a, +s.t[0].slice(0, 4)); b = Math.max(b, +s.t[s.t.length - 1].slice(0, 4)); }
    });
    return a > b ? [2015, new Date().getFullYear()] : [a, b];
  }
  function rangeBar(parent, redraw, yy) {
    var g = chips(parent, [[36, '최근 3년'], [60, '5년'], [120, '10년'], [240, '20년'], [0, '가장 긴 기간']], st.y0 == null ? st.range : -1, function (v) { st.range = v; st.y0 = st.y1 = null; redraw(); }, '기간');
    yy = (yy || spanYears()).slice();
    if (st.y0 != null) { yy[0] = Math.min(yy[0], st.y0); yy[1] = Math.max(yy[1], st.y1); } // 다른 화면에서 고른 연도도 목록에 남긴다
    var w = el('span', 'ec-yr'), s0 = el('select', 'ec-sel'), s1 = el('select', 'ec-sel');
    s0.setAttribute('aria-label', '시작 연도'); s1.setAttribute('aria-label', '끝 연도');
    for (var y = yy[0]; y <= yy[1]; y++) { var o0 = el('option', null, y + '년'); o0.value = y; s0.appendChild(o0); var o1 = el('option', null, y + '년'); o1.value = y; s1.appendChild(o1); }
    s0.value = st.y0 != null ? st.y0 : Math.max(yy[0], yy[1] - Math.round((st.range || (yy[1] - yy[0] + 1) * 12) / 12) + 1); s1.value = st.y1 != null ? st.y1 : yy[1];
    function on(e) { var a = +s0.value, b = +s1.value; if (a > b) { if (e && e.target === s1) a = b; else b = a; } st.y0 = a; st.y1 = b; redraw(); }
    s0.addEventListener('change', on); s1.addEventListener('change', on);
    w.appendChild(el('span', 'ec-yr-l', '직접 고르기')); w.appendChild(s0); w.appendChild(el('span', 'ec-yr-t', '~')); w.appendChild(s1);
    parent.appendChild(w);
    return g;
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
    tchart(chartBox(box), [{ name: '전체', t: cy.t, v: cy.v, cls: 'b' }, { name: cur.n, t: iy.t, v: iy.v, cls: 'a' }], P({ unit: '%', td: 1, ref: [{ v: 0 }], aria: cur.n + '과 전체 소비자물가 상승률' }));
    // 최근 1년 많이 오른·내린 품목(가장 아래 단계 품목만)
    var leaves = CI.items.filter(function (r) { return r.c !== '0' && !CI.kids[r.c] && r.e === lastT; });
    var rows = [];
    leaves.forEach(function (r) { var n = r.v.length, p = at(r, tOf(mi(lastT) - 12)); if (p) rows.push({ c: r.c, label: r.n, v: (r.v[n - 1] / p - 1) * 100 }); });
    if (rows.length > 10) {
      var g2 = el('div', 'ec-item-rank');
      [['많이 오른 품목', rows.slice().sort(function (a, b) { return b.v - a.v; }).slice(0, 10)], ['많이 내린 품목', rows.slice().sort(function (a, b) { return a.v - b.v; }).slice(0, 10)]].forEach(function (x) {
        var col = el('div', 'ec-item-rk'); col.appendChild(el('p', 'ec-sub-t', x[0] + ' 10 · ' + ym(lastT) + ', 1년 전 대비'));
        var cb = el('div', 'chart'); col.appendChild(cb); g2.appendChild(col);
        hbars(cb, x[1].map(function (r) { return { label: r.label, v: r.v, hi: r.c === st.item, on: function () { st.item = r.c; redraw(); } }; }), { fmt: function (v) { return sg(v, 1) + '%'; }, name: '1년 전 대비', aria: x[0] });
      });
      box.appendChild(g2);
      box.appendChild(el('p', 'note', '막대를 누르면 그 품목으로 바뀝니다. 가장 아래 단계 품목 ' + fmt(rows.length) + '개 가운데 고른 것입니다.'));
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
  function nationView(body) {
    var cpi = N('cpi'), cy = yoy(cpi), rate = N('rate'), fx = N('fx_0000001'), ex = N('exp'), im = N('imp'), exy = yoy(ex), esi = N('esi'), cc = N('ccsi');
    var lc = last(cy), lr = last(rate), lf = last(fx), le = last(ex), ly = last(exy), ls = last(esi), lcc = last(cc);
    // 한 줄 요약(숫자의 크기와 방향만)
    var rate12 = rate ? at(rate, tOf(mi(lr.t) - 12)) : null;
    var lines = [];
    if (lc) lines.push(ym(lc.t) + ' 소비자물가는 1년 전보다 ' + fmt(Math.abs(lc.v), 1) + '% ' + (lc.v >= 0 ? '올랐고' : '내렸고') + (Math.abs(lc.v - 2) <= 0.5 ? ', 한국은행 물가안정목표(2%) 부근입니다.' : lc.v > 2 ? ', 한국은행 물가안정목표(2%)보다 높습니다.' : ', 한국은행 물가안정목표(2%)보다 낮습니다.'));
    if (lr) lines.push('기준금리는 연 ' + fmt(lr.v, 2) + '%로 ' + (rate12 == null ? '' : rate12 === lr.v ? '1년 전과 같습니다.' : '1년 전보다 ' + fmt(Math.abs(lr.v - rate12), 2) + '%p ' + (lr.v > rate12 ? '높습니다.' : '낮습니다.')));
    if (le && ly && ly.t === le.t) lines.push(ym(le.t) + ' 수출은 ' + eok(le.v) + '로 1년 전보다 ' + fmt(Math.abs(ly.v), 1) + '% ' + (ly.v >= 0 ? '늘었습니다.' : '줄었습니다.'));
    if (ls) lines.push('경제심리지수는 ' + fmt(ls.v, 1) + '로 ' + (ls.v >= 100 ? '장기 평균(100)보다 높습니다.' : '장기 평균(100)보다 낮습니다.'));
    var hero = el('section', 'ec-hero');
    var ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', '한국 경제 지금 · ' + D.meta.built.replace(/-/g, '.') + ' 갱신'));
    ht.appendChild(el('h3', null, '물가·금리·환율·수출·경기심리를 한 화면에'));
    var ul = el('ul', 'ec-sum'); lines.forEach(function (x) { ul.appendChild(el('li', null, x)); }); ht.appendChild(ul);
    hero.appendChild(ht);
    var grid = el('div', 'ec-kpis');
    if (lc) { var p = cy.v[cy.v.length - 2]; kpi(grid, { label: '소비자물가 상승률', when: ym(lc.t), value: fmt(lc.v, 1), unit: '%', dir: lc.v - p, delta: '전월 ' + fmt(p, 1) + '% → ' + sg(lc.v - p, 1) + '%p', s: cy, cls: 'a', src: '1년 전 같은 달 대비' }); }
    if (lr) kpi(grid, { label: '한국은행 기준금리', when: ym(lr.t), value: fmt(lr.v, 2), unit: '%', dir: rate12 == null ? 0 : lr.v - rate12, delta: rate12 == null ? '–' : '1년 전 ' + fmt(rate12, 2) + '% → ' + sg(lr.v - rate12, 2) + '%p', s: rate, cls: 'b', src: '연 이자율' });
    if (lf) { var f12 = at(fx, tOf(mi(lf.t) - 12)); kpi(grid, { label: '원/달러 환율', when: ym(lf.t) + ' 평균', value: fmt(lf.v, 1), unit: '원', dir: f12 ? lf.v - f12 : 0, delta: f12 ? '1년 전보다 ' + sg((lf.v / f12 - 1) * 100, 1) + '%' : '–', s: fx, cls: 'b', src: '매매기준율 월평균' }); }
    if (le && ly) kpi(grid, { label: '수출', when: ym(le.t), value: fmt(le.v / 100000, 0), unit: '억 달러', dir: ly.v, delta: '1년 전보다 ' + sg(ly.v, 1) + '%', s: ex, cls: 'a', src: '통관 기준' });
    if (ls) { var e12 = at(esi, tOf(mi(ls.t) - 12)); kpi(grid, { label: '경제심리지수', when: ym(ls.t), value: fmt(ls.v, 1), unit: '', dir: e12 == null ? 0 : ls.v - e12, delta: '기준 100 · 1년 전 ' + fmt(e12, 1), s: esi, cls: 'b', src: '기업·소비자 심리 종합(순환변동치)' }); }
    if (lcc) { var c12 = at(cc, tOf(mi(lcc.t) - 12)); kpi(grid, { label: '소비자심리지수', when: ym(lcc.t), value: fmt(lcc.v, 1), unit: '', dir: c12 == null ? 0 : lcc.v - c12, delta: '기준 100 · 1년 전 ' + fmt(c12, 1), s: cc, cls: 'a', src: '100보다 크면 낙관' }); }
    hero.appendChild(grid);
    body.appendChild(hero);

    var bar = el('div', 'ec-bar-top'); body.appendChild(bar);
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);
    function draw() {
      cards.textContent = ''; bar.textContent = '';
      bar.appendChild(el('span', 'ec-bar-l', '그래프 기간')); rangeBar(bar, draw);

      // 물가와 금리
      var c1 = card(cards, '물가와 기준금리', '소비자물가 상승률(1년 전 같은 달 대비)과 한국은행 기준금리. 점선은 물가안정목표 2%입니다.', true);
      legend(c1, [['소비자물가 상승률', 'a'], ['기준금리', 'b']]);
      tchart(chartBox(c1), [{ name: '물가 상승률', t: cy.t, v: cy.v, cls: 'a', td: 1 }, { name: '기준금리', t: rate.t, v: rate.v, cls: 'b', step: true, td: 2 }], P({ unit: '%', td: 2, ref: [{ v: 2, label: '물가안정목표 2%' }], aria: '소비자물가 상승률과 기준금리 추이' }));
      tableView(c1, ['월', '물가 상승률', '기준금리'], recentRows([cy, rate], 13, 2, '%'));
      src(c1, SRC + ' 「소비자물가지수」(901Y009), 「한국은행 기준금리」(722Y001). 상승률은 화면이 1년 전 같은 달 지수와 비교해 계산.');

      // 품목별 물가: 품목 전체(소비자물가 품목 자료)를 찾거나 분류로 골라 전체 물가와 비교
      var c2 = card(cards, '품목별 물가', '소비자물가를 이루는 품목을 이름으로 찾거나 분류를 눌러 고르면, 전체 물가와 1년 전 대비 상승률을 나란히 봅니다.', true);
      var itemBox = el('div', 'ec-item'); c2.appendChild(itemBox);
      itemBox.appendChild(el('p', 'note', '품목 자료를 불러오는 중입니다.'));
      src(c2, SRC + ' 「소비자물가지수」(901Y009, 품목별, 2020=100). 상승률은 화면이 1년 전 같은 달 지수와 비교해 계산. 가중치는 소비자 지출에서 그 품목이 차지하는 몫(1,000분비)입니다.');
      loadItems().then(function () { itemView(itemBox, cy, draw); }, function () {
        itemBox.textContent = '';
        var CPIS = [['cpi_A', '식료품·비주류음료'], ['cpi_D', '주거·수도·전기·연료'], ['cpi_G', '교통'], ['cpi_K', '음식·숙박']].filter(function (x) { return N(x[0]); });
        chips(itemBox, CPIS, st.cpi, function (v) { st.cpi = v; draw(); }, '품목');
        var pick = CPIS.filter(function (x) { return x[0] === st.cpi; })[0] || CPIS[0], py = yoy(N(pick[0]));
        legend(itemBox, [['전체(총지수)', 'b'], [pick[1], 'a']]);
        tchart(chartBox(itemBox), [{ name: '전체', t: cy.t, v: cy.v, cls: 'b' }, { name: pick[1], t: py.t, v: py.v, cls: 'a' }], P({ unit: '%', td: 1, ref: [{ v: 0 }], aria: '품목별 소비자물가 상승률' }));
      });

      // 물가 단계
      var ppy = yoy(N('ppi')), mpy = yoy(N('mpi'));
      var c3 = card(cards, '물가가 전해지는 길', '수입물가(원화 기준) → 생산자물가 → 소비자물가 순으로 1년 전 대비 상승률을 겹쳐 봅니다.');
      legend(c3, [['수입물가', 'k', 1], ['생산자물가', 'b'], ['소비자물가', 'a']]);
      tchart(chartBox(c3), [{ name: '수입', t: mpy.t, v: mpy.v, cls: 'k', dash: true }, { name: '생산자', t: ppy.t, v: ppy.v, cls: 'b' }, { name: '소비자', t: cy.t, v: cy.v, cls: 'a' }], P({ unit: '%', td: 1, ref: [{ v: 0 }], aria: '수입·생산자·소비자 물가 상승률' }));
      src(c3, SRC + ' 「수입물가지수」(401Y015, 원화기준), 「생산자물가지수」(404Y014), 「소비자물가지수」(901Y009)');

      // 수출입
      var c4 = card(cards, '수출과 수입', '통관 기준 월별 금액(억 달러)입니다.', true);
      legend(c4, [['수출', 'a'], ['수입', 'b']]);
      var exE = { t: ex.t, v: ex.v.map(function (x) { return x / 100000; }) }, imE = { t: im.t, v: im.v.map(function (x) { return x / 100000; }) };
      tchart(chartBox(c4), [{ name: '수출', t: exE.t, v: exE.v, cls: 'a', }, { name: '수입', t: imE.t, v: imE.v, cls: 'b' }], P({ unit: '억 달러', td: 0, tdy: 0, aria: '수출과 수입 금액' }));
      var bal = { t: [], v: [] }; ex.t.forEach(function (t, i) { var m = at(im, t); if (m != null) { bal.t.push(t); bal.v.push((ex.v[i] - m) / 100000); } });
      var c4b = el('div', 'ec-sub'); c4b.appendChild(el('p', 'ec-sub-t', '무역수지(수출 − 수입, 억 달러) · 파란 막대 흑자, 주황 막대 적자')); c4.appendChild(c4b);
      mbars(chartBox(c4), bal, { range: st.y0 != null ? 0 : Math.min(st.range || 120, 60), y0: st.y0, y1: st.y1, name: '무역수지', unit: '억 달러', aria: '월별 무역수지' });
      tableView(c4, ['월', '수출', '수입', '무역수지'], recentRows([exE, imE, bal], 13, 0, '억 달러'));
      src(c4, SRC + ' 「수출입 총괄」(901Y118, 관세청 통관 기준, 천 달러 → 억 달러로 환산)');

      // 환율
      var c5 = card(cards, '주요 통화 환율', '월평균 매매기준율. 통화마다 단위가 달라 따로 그렸습니다.', true);
      var fxg = el('div', 'ec-fx'); c5.appendChild(fxg);
      [['fx_0000001', '원/미국 달러', 1], ['fx_0000053', '원/중국 위안', 2], ['fx_0000002', '원/일본 엔(100엔)', 1], ['fx_0000003', '원/유로', 1]].forEach(function (f) {
        var s = N(f[0]); if (!s) return;
        var l = last(s), p12 = at(s, tOf(mi(l.t) - 12)), box = el('div', 'ec-fx-i');
        var hd = el('div', 'ec-fx-h'); hd.appendChild(el('b', null, f[1])); hd.appendChild(el('span', 'ec-fx-v', fmt(l.v, f[2]) + '원'));
        box.appendChild(hd);
        box.appendChild(el('p', 'ec-fx-d', ym(l.t) + ' · 1년 전보다 ' + (p12 ? sg((l.v / p12 - 1) * 100, 1) + '%' : '–')));
        var cb = el('div', 'chart'); box.appendChild(cb); fxg.appendChild(box);
        tchart(cb, [{ name: f[1].replace('원/', ''), t: s.t, v: s.v, cls: 'b' }], P({ unit: '원', td: f[2], h: 150, aria: f[1] + ' 환율' }));
      });
      src(c5, SRC + ' 「주요국 통화의 대원화환율」(731Y004, 매매기준율 월평균). 값이 오르면 원화 가치가 내려간 것입니다.');

      // 주가지수(코스피·코스닥은 기준이 달라 따로 그린다)
      if (N('kospi') || N('kosdaq')) {
        var c8 = card(cards, '주가지수', '월말 종가입니다. 두 지수는 기준값이 달라 따로 그렸습니다.', true);
        var sx = el('div', 'ec-fx'); c8.appendChild(sx);
        [['kospi', '코스피', '1980.1.4 = 100'], ['kosdaq', '코스닥', '1996.7.1 = 1,000']].forEach(function (f) {
          var s = N(f[0]); if (!s) return;
          var l = last(s), p12 = at(s, tOf(mi(l.t) - 12)), pm = s.v[s.v.length - 2], box = el('div', 'ec-fx-i');
          var hd = el('div', 'ec-fx-h'); hd.appendChild(el('b', null, f[1])); hd.appendChild(el('span', 'ec-fx-v', fmt(l.v, 2)));
          box.appendChild(hd);
          box.appendChild(el('p', 'ec-fx-d', ym(l.t) + ' 말 · 전월보다 ' + sg((l.v / pm - 1) * 100, 1) + '% · 1년 전보다 ' + (p12 ? sg((l.v / p12 - 1) * 100, 1) + '%' : '–') + ' · 기준 ' + f[2]));
          var cb = el('div', 'chart'); box.appendChild(cb); sx.appendChild(box);
          tchart(cb, [{ name: f[1], t: s.t, v: s.v, cls: f[0] === 'kospi' ? 'b' : 'a' }], P({ td: 2, tdy: 0, h: 170, aria: f[1] + ' 지수 추이' }));
        });
        src(c8, SRC + ' 「주식시장(월,년)」(901Y014, 한국거래소 자료). 종목별 시세는 한국거래소 누리집에서 볼 수 있습니다.');
      }

      // 심리
      var c6 = card(cards, '경제 심리', '100보다 크면 경기를 좋게 보는 응답이 장기 평균보다 많다는 뜻입니다.');
      legend(c6, [['경제심리지수', 'b'], ['소비자심리지수', 'a']]);
      tchart(chartBox(c6), [{ name: '경제심리', t: esi.t, v: esi.v, cls: 'b' }, { name: '소비자심리', t: cc.t, v: cc.v, cls: 'a' }], P({ td: 1, ref: [{ v: 100, label: '기준 100' }], aria: '경제심리지수와 소비자심리지수' }));
      src(c6, SRC + ' 「경제심리지수」(513Y001, 순환변동치), 「소비자심리지수」(511Y002)');

      var c7 = card(cards, '기업이 본 경기(BSI)', '업황 실적 기업경기실사지수. 100보다 낮으면 "나쁘다"는 기업이 "좋다"는 기업보다 많습니다.');
      legend(c7, [['제조업', 'a'], ['비제조업', 'b']]);
      var bm = N('bsi_C0000'), bs = N('bsi_Y9900');
      tchart(chartBox(c7), [{ name: '제조업', t: bm.t, v: bm.v, cls: 'a' }, { name: '비제조업', t: bs.t, v: bs.v, cls: 'b' }], P({ td: 0, tdy: 0, ref: [{ v: 100, label: '기준 100' }], aria: '제조업과 비제조업 업황 BSI' }));
      src(c7, SRC + ' 「기업경기실사지수(전국)」(512Y013, 업황 실적)');
    }
    draw();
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
  function regionView(body) {
    var bsi = D.reg[st.bsi], latest = null;
    Object.keys(bsi.regions).forEach(function (r) { var l = last(bsi.regions[r]); if (l && (!latest || l.t > latest)) latest = l.t; });
    function wxRow(r) {
      var s = bsi.regions[r]; if (!s) return null;
      var l = last(s); if (!l || mi(l.t) < mi(latest) - 3) return null; // 지역본부마다 공표 달이 달라 석 달 안의 최신 값을 쓴다
      var base = mean(s.v.filter(function (x, i) { return s.t[i] >= '201501' && s.t[i] < l.t; })), d = l.v - base, p12 = at(s, tOf(mi(l.t) - 12));
      return { r: r, v: l.v, t: l.t, lag: l.t !== latest, base: base, d: d, p12: p12, wx: wxOf(d) };
    }
    // 경기 날씨 지도
    var hero = el('section', 'ec-hero ec-hero-wx');
    var ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', '지역 경기 날씨 · ' + ym(latest) + ' 기준(일부 지역은 공표가 한두 달 늦음)'));
    ht.appendChild(el('h3', null, '기업이 느끼는 지역 경기를 날씨로'));
    ht.appendChild(el('p', 'ec-hero-p', '한국은행 지역본부가 조사한 업황 기업경기실사지수(BSI)를 그 지역의 평소 수준(2015년 이후 평균)과 비교했습니다. 평소보다 8 이상 높으면 맑음, 8 이상 낮으면 비입니다.'));
    chips(ht, [['bsi_m', '제조업'], ['bsi_s', '비제조업']], st.bsi, function (v) { st.bsi = v; show('region'); }, '업종');
    var lg = el('div', 'ec-wx-lg');
    WX.forEach(function (w, i) { var s = el('span'); wxIcon(s, w.k); s.appendChild(document.createTextNode(w.t + (i === 0 ? ' (평소 +8 이상)' : i === WX.length - 1 ? ' (평소 −8 미만)' : ''))); lg.appendChild(s); });
    ht.appendChild(lg);
    hero.appendChild(ht);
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
    body.appendChild(hero);

    // 지역 고르기
    var regs = Object.keys(D.reg.hh_loan.regions).filter(function (r) { return r !== '전국'; });
    var pick = el('div', 'ec-reg');
    pick.appendChild(el('span', 'ec-bar-l', '지역'));
    var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '지역 고르기');
    regs.forEach(function (r) { var o = el('option', null, FULL[r] || r); o.value = r; if (r === st.reg) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { st.reg = sel.value; show('region'); });
    pick.appendChild(sel);
    body.appendChild(pick);
    var R0 = st.reg;

    // 지역 금융 지표 카드
    var grid = el('div', 'ec-kpis ec-kpis-reg');
    var hh = R('hh_loan', R0), hl = last(hh), hy = yoy(hh), lo = R('loan', R0), dqh = R('dq_hh', R0), dqs = R('dq_sme', R0), land = R('land', R0), un = R('unsold', R0);
    if (hl) kpi(grid, { label: '가계대출 잔액', when: ym(hl.t), value: fmt(hl.v / 1000, 1), unit: '조 원', dir: last(hy) ? last(hy).v : 0, delta: last(hy) ? '1년 전보다 ' + sg(last(hy).v, 1) + '%' : '–', s: hh, cls: 'b', src: '예금은행' });
    if (dqh) { var a = last(dqh), a12 = at(dqh, tOf(mi(a.t) - 12)); kpi(grid, { label: '가계대출 연체율', when: ym(a.t), value: fmt(a.v, 2), unit: '%', dir: a12 == null ? 0 : a.v - a12, delta: a12 == null ? '–' : '1년 전 ' + fmt(a12, 2) + '% → ' + sg(a.v - a12, 2) + '%p', s: dqh, cls: 'a', src: '은행 원화대출 기준' }); }
    if (dqs) { var b = last(dqs), b12 = at(dqs, tOf(mi(b.t) - 12)); kpi(grid, { label: '중소기업대출 연체율', when: ym(b.t), value: fmt(b.v, 2), unit: '%', dir: b12 == null ? 0 : b.v - b12, delta: b12 == null ? '–' : '1년 전 ' + fmt(b12, 2) + '% → ' + sg(b.v - b12, 2) + '%p', s: dqs, cls: 'a', src: '은행 원화대출 기준' }); }
    if (land) { var l12 = sum12(land), ll = last(land); kpi(grid, { label: '땅값(지가) 변동', when: ym(ll.t) + '까지 12개월', value: l12 == null ? '–' : sg(l12, 2), unit: '%', dir: l12 || 0, delta: '최근 한 달 ' + sg(ll.v, 3) + '%', s: land, cls: 'b', src: '월별 지가변동률 누적' }); }
    if (un) { var u = last(un), u12 = at(un, tOf(mi(u.t) - 12)); kpi(grid, { label: '미분양 주택', when: ym(u.t), value: fmt(u.v, 0), unit: '호', dir: u12 == null ? 0 : u.v - u12, delta: u12 == null ? '–' : '1년 전보다 ' + sg(u.v - u12, 0) + '호', s: un, cls: 'a', src: '국토교통부 집계' }); }
    body.appendChild(grid);

    var pb = el('div', 'ec-bar-top'); pb.appendChild(el('span', 'ec-bar-l', '그래프 기간')); rangeBar(pb, function () { var y = window.scrollY; show('region'); window.scrollTo(0, y); }, spanYears([R('hh_loan', R0), R('hh_loan', '전국'), R(st.dq, R0), R(st.dq, '전국')])); body.appendChild(pb);
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);
    var nm = FULL[R0] || R0;
    // 연체율 추이(지역 vs 전국)
    var c1 = card(cards, nm + ' 은행 연체율', '같은 종류 대출의 전국 연체율과 나란히 봅니다.');
    chips(c1, [['dq_hh', '가계'], ['dq_sme', '중소기업'], ['dq_all', '전체']], st.dq, function (v) { st.dq = v; show('region'); }, '대출 종류');
    legend(c1, [[nm, 'a'], ['전국', 'b']]);
    var s1 = R(st.dq, R0), s0 = R(st.dq, '전국');
    tchart(chartBox(c1), [{ name: nm, t: s1 ? s1.t : [], v: s1 ? s1.v : [], cls: 'a' }, { name: '전국', t: s0.t, v: s0.v, cls: 'b' }], P({ unit: '%', td: 2, aria: nm + ' 연체율 추이' }));
    src(c1, SRC + ' 「예금은행 지역별 연체율」(141Y005)');

    // 가계대출 증가율 추이
    var c2 = card(cards, nm + ' 가계대출 증가율', '예금은행 가계대출 잔액의 1년 전 대비 증가율입니다.');
    legend(c2, [[nm, 'a'], ['전국', 'b']]);
    var g0 = yoy(R('hh_loan', '전국'));
    tchart(chartBox(c2), [{ name: nm, t: hy ? hy.t : [], v: hy ? hy.v : [], cls: 'a' }, { name: '전국', t: g0.t, v: g0.v, cls: 'b' }], P({ unit: '%', td: 1, ref: [{ v: 0 }], aria: nm + ' 가계대출 증가율' }));
    src(c2, SRC + ' 「예금은행 지역별 가계대출」(151Y003). 증가율은 화면이 계산.');

    // 시도 순위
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
    hbars(chartBox(c3), rows, { fmt: rk[3], name: rk[1], ref: nat && nat.t === tmax ? { v: nat.v, label: '전국' } : null, aria: '시도별 ' + rk[1] });
    src(c3, SRC + ' · 통합 전 광주·전남과 통합 뒤 전남광주가 함께 있으면 같은 시점 자료만 비교합니다.');

    // 가구 자산·부채·소득(연간)
    var A = D.ann, keys = Object.keys(A), pickK = function (re) { return keys.filter(function (k) { return re.test(A[k].name); })[0]; };
    var kInc = pickK(/경상소득/), kAst = pickK(/가구당 자산/), kDebt = pickK(/가구당 부채/), kNet = pickK(/순자산/);
    if (kAst && A[kAst].regions[R0]) {
      var c4 = card(cards, nm + ' 가구 살림살이', '가구당 평균 자산·부채·순자산과 한 해 경상소득(만 원)을 전국과 비교합니다.', true);
      var ry = A[kAst].regions[R0], yr = ry.t[ry.t.length - 1];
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
    }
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
    calc();
  }

  /* ── 틀 ─────────────────────────────────── */
  var TABS = [['', '경제 동향 한눈에'], ['region', '지역 경기·금융'], ['calc', '물가 계산기']];
  function show(param) {
    root = root || $('#econ-root'); if (!root) return;
    param = (param || '').split('/')[0];
    if (TABS.map(function (x) { return x[0]; }).indexOf(param) < 0) param = '';
    cur = param;
    if (!D) { load().then(function () { if (cur === param) show(param); }, function () { root.textContent = ''; root.appendChild(el('p', 'note', '한국은행 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')); }); return; }
    root.textContent = '';
    var tabs = el('nav', 'ec-tabs'); tabs.setAttribute('aria-label', '경제 동향 화면');
    TABS.forEach(function (x) { var a = el('a', 'ec-tab', x[1]); a.href = '#econ' + (x[0] ? '/' + x[0] : ''); if (x[0] === param) a.setAttribute('aria-current', 'page'); tabs.appendChild(a); });
    root.appendChild(tabs);
    var body = el('div', 'ec-body'); root.appendChild(body);
    try {
      if (param === 'region') regionView(body); else if (param === 'calc') calcView(body); else nationView(body);
    } catch (e) { body.appendChild(el('p', 'note', '화면을 그리지 못했습니다(' + e.message + ').')); if (window.console) console.error(e); }
    var nm = TABS.filter(function (x) { return x[0] === param; })[0][1], t = $('#econ-title'); if (t) t.textContent = nm;
    document.title = nm + ' · 주요 경제지표 동향 · 박종혁의 지역산업·공간정보 스마트 분석';
  }
  function load() {
    if (D) return Promise.resolve(D);
    if (!loading) loading = fetch('data/ecos/econ.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { D = d; return d; }, function (e) { loading = null; throw e; });
    return loading;
  }
  var rt = null, lastW = 0;
  window.addEventListener('resize', function () {
    if (!root || root.closest('.view').hidden) return;
    var w = root.clientWidth; if (Math.abs(w - lastW) < 40) return; lastW = w;
    clearTimeout(rt); rt = setTimeout(function () { var y = window.scrollY; show(cur); window.scrollTo(0, y); }, 200);
  });
  window.GBE = { show: show };
  // site.js가 먼저 화면을 띄운 경우
  var h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; }
  if (h === 'econ' || h.indexOf('econ/') === 0) show(h.split('/')[1] || '');
})();
