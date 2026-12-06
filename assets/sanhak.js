/* 산학연 정보 분석: 공공데이터포털 파일데이터(연구소기업·벤처기업·혁신형 중소기업·창업보육센터 입주기업·연구개발특구 통계·출연연 인력·
   대학 내 입주기업)를 전국·시도·시군구·업종·연도별로 보여 준다. 집계는 tools/sanhak/build.py 가 만든 data/sanhak/sanhak.json,
   법인 명단은 data/sanhak/list/*.json. 해설 문장은 숫자의 크기·순위·비중·변화만 적고 원인이나 전망은 적지 않는다. */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var S = V.S, T = V.T, tw = V.tw, el = V.el, $ = V.$, bindTip = V.bindTip;
  var VER = '20261202e4';
  var D = null, loading = null, root = null, cur = null, LIST = {};
  var st = { per: 'p0', u: '', reg: '경북', ov: 'v', vr: 'n', vg: 'nat', vl: '6', vi: 'reg', vt: 'reg', vn: 20, ir: 'n', ii: '', it: 'reg', br: 'n', bc: 'reg', by: 'found', bt: 'reg', lz: '', rc: 2, nk: 2, ug: '전체', um: 'stu_firm', uy: '', uk: '', ui: '', ud: '' };
  var JG = '전남광주';

  /* ── 숫자·말 ─────────────────────────── */
  function fmt(n, d) { if (n == null || !isFinite(n)) return '–'; return window.GBR ? GBR.fmt(n, d || 0) : Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function sg(x, d) { return x == null || !isFinite(x) ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x), d); }
  function pc(a, b, d) { return b ? a / b * 100 : null; }
  function jo(w, a, b) { return window.GBR ? GBR.jo(w, a, b) : w + a; }
  function RO(w) { return window.GBR ? GBR.ro(w) : w + '로'; }
  function dt(s) { if (!s) return ''; var p = s.split('-'); return +p[0] + '년 ' + (+p[1]) + '월 ' + (+p[2]) + '일'; }
  function ymL(s) { return +s.slice(0, 4) + '년 ' + (+s.slice(5, 7)) + '월'; }
  function bae(x) { return fmt(x, Math.abs(x) >= 100 ? 0 : 1) + '배'; } // 100배 이상은 소수 없이
  function sum(a) { var s = 0; a.forEach(function (x) { s += x || 0; }); return s; }
  function fitT(s, w, size, weight) { s = String(s); if (tw(s, size || 12, weight) <= w) return s; while (s.length > 2 && tw(s + '…', size || 12, weight) > w) s = s.slice(0, -1); return s + '…'; }
  function KK() { return D.regions.map(function (r) { return r.k; }); }
  function NM(k) { var r = D.regions.filter(function (x) { return x.k === k; })[0]; return r ? r.name : k === JG ? '전남광주통합특별시' : k; }
  function bk(k) { return k === '광주' || k === '전남' ? JG : k; } // 창업보육 자료는 광주·전남이 한 지역
  function bkL(k) { return k === JG ? '전남광주(통합)' : k; }
  function est(k) { return D.meta.est.n[k]; }
  function per1k(n, k) { var e = est(k); return e ? n / e * 1000 : null; }

  /* ── 자료 출처 ─────────────────────────── */
  function SR(key) { var s = D.meta.src[key]; return s.org + ' 「' + s.stat + '」'; }
  function SRC(key, extra) { var s = D.meta.src[key]; return '자료: ' + SR(key) + '(공공데이터포털, ' + dt(s.date) + (key === 'uni_tenant' ? ' 공개' : ' 기준') + ')' + (extra ? '. ' + extra : ''); }
  function EST_SRC() { return '분모: ' + D.meta.est.stat + ' ' + D.meta.est.year + '년 사업체 수'; }
  function rep(c, key, note) { var s = D.meta.src[key]; c._rep = { src: SR(key) + '(' + dt(s.date) + (key === 'uni_tenant' ? ' 공개' : ' 기준') + ', 공공데이터포털)', note: note || '' }; }

  /* ── 그림 도구 ─────────────────────────── */
  function ticks(lo, hi, n) {
    var raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / mag;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag, out = [];
    if (!(step > 0) || !isFinite(step) || !isFinite(lo)) return [0];
    for (var v = Math.ceil(lo / step) * step; out.length < 60; v += step) { out.push(+v.toFixed(8)); if (v >= hi - 1e-9) break; } // 맨 위 눈금은 가장 큰 값 이상(선·막대가 그림 위로 넘치지 않게)
    return out;
  }
  function svgIn(box, w, h, aria) { return S('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': aria || '' }, box); }
  function wOf(box) { return Math.max(280, Math.round(box.clientWidth || (root && root.clientWidth) || 560)); }
  function hbarD(x, y, w, h, r) { if (w < 0.5) w = 0.5; r = Math.min(r, w, h / 2); return 'M' + x + ',' + y + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h - r) + 'Q' + (x + w) + ',' + (y + h) + ' ' + (x + w - r) + ',' + (y + h) + 'H' + x + 'Z'; }
  function vbarD(x, y0, w, y1, r) { var h = y0 - y1; if (h < 0.5) return 'M' + x + ',' + y0 + 'h' + w + 'v-0.5h' + (-w) + 'Z'; r = Math.min(r, w / 2, h); return 'M' + x + ',' + y0 + 'V' + (y1 + r) + 'Q' + x + ',' + y1 + ' ' + (x + r) + ',' + y1 + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + y1 + ' ' + (x + w) + ',' + (y1 + r) + 'V' + y0 + 'Z'; }
  function clickable(g, on) {
    if (!on) return;
    g.style.cursor = 'pointer'; g.setAttribute('role', 'button');
    g.addEventListener('click', on);
    g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); on(); } });
  }

  /* 가로 순위 막대: rows [{label, v, hi, cls, tip, on}], o {fmt, ref:{v,label}, name, aria} — 이름이 길면 막대 위에 이름 */
  function hbars(box, rows, o) {
    o = o || {};
    if (!rows.length) { box.appendChild(el('p', 'note', '자료가 없습니다.')); return; }
    var f = o.fmt || function (v) { return fmt(v); }, w = wOf(box);
    var vw = Math.max.apply(null, rows.map(function (r) { return tw(f(r.v), 12, 600); })) + 10;
    var need = Math.max.apply(null, rows.map(function (r) { return tw(r.label, 12, r.hi ? 700 : 400); })) + 12;
    var stack = need > w * 0.4, lw = stack ? 0 : need, rh = stack ? 36 : 24, bh = stack ? 11 : 14, top = 6;
    var vals = rows.map(function (r) { return r.v; }).concat(o.ref ? [o.ref.v] : []), hi = Math.max(0, Math.max.apply(null, vals)) || 1;
    var h = top + rows.length * rh + (o.ref ? 22 : 6), svg = svgIn(box, w, h, o.aria), x0 = stack ? 1 : lw, x1 = w - vw;
    function X(v) { return x0 + Math.max(0, v) / hi * (x1 - x0); }
    var hasRef = o.ref && o.ref.v != null, xr = hasRef ? X(o.ref.v) : 0;
    if (hasRef) S('line', { x1: xr, x2: xr, y1: top - 2, y2: top + rows.length * rh + 4, 'class': 'ref', 'stroke-dasharray': '4 3' }, svg); // 막대·값 글자 아래에 깐다
    rows.forEach(function (r, i) {
      var y0 = top + i * rh, y = stack ? y0 + 19 : y0 + (rh - bh) / 2, g = S('g', { 'class': 'row', tabindex: 0, 'aria-label': r.label + ' ' + f(r.v) }, svg);
      S('rect', { x: 0, y: y0, width: w, height: rh, 'class': 'hit' }, g);
      if (stack) T(g, x0, y0 + 13, fitT(r.label, w - 4, 12, r.hi ? 700 : 400), r.hi ? 'strong' : 'ink', 'start');
      else T(g, x0 - 8, y + bh / 2 + 4, r.label, r.hi ? 'strong' : 'ink', 'end');
      S('path', { d: hbarD(x0, y, X(r.v) - x0, bh, 4), 'class': 'ec-bar ' + (r.cls || (r.hi ? 'ec-hi' : (o.cls || 'ec-mu'))) }, g);
      T(g, X(r.v) + 6, y + bh / 2 + 4, f(r.v), (r.hi ? 'strong' : 'ink') + (hasRef ? ' sh-halo' : ''), 'start');
      bindTip(box, g, { title: r.label, rows: r.tip || [[o.name || '값', f(r.v)]] });
      clickable(g, r.on);
    });
    S('line', { x1: x0, x2: x0, y1: top - 2, y2: top + rows.length * rh, 'class': 'axis' }, svg);
    if (hasRef) {
      var lab = o.ref.label + ' ' + f(o.ref.v), lwd = tw(lab, 12, 600);
      T(svg, Math.max(lwd / 2 + 2, Math.min(w - lwd / 2 - 2, xr)), top + rows.length * rh + 18, lab, 'strong', 'middle');
    }
  }

  /* 두 곳 비중 견주기 막대: rows [{label, a, b, an, bn}] (a: 고른 지역 %, b: 전국 %) */
  function dbars(box, rows, o) {
    o = o || {};
    var w = wOf(box), f = function (v) { return fmt(v, 1) + '%'; };
    var vw = tw('100.0%', 12, 600) + 10;
    var need = Math.max.apply(null, rows.map(function (r) { return tw(r.label, 12); })) + 12;
    var stack = need > w * 0.36, lw = stack ? 0 : need, rh = stack ? 44 : 30, bh = 9, top = 4;
    var hi = Math.max.apply(null, rows.map(function (r) { return Math.max(r.a || 0, r.b || 0); })) || 1;
    var h = top + rows.length * rh + 4, svg = svgIn(box, w, h, o.aria), x0 = stack ? 1 : lw, x1 = w - vw;
    function X(v) { return x0 + (v || 0) / hi * (x1 - x0); }
    rows.forEach(function (r, i) {
      var y0 = top + i * rh, yb = stack ? y0 + 18 : y0 + (rh - bh * 2 - 2) / 2, g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      S('rect', { x: 0, y: y0, width: w, height: rh, 'class': 'hit' }, g);
      if (stack) T(g, x0, y0 + 13, fitT(r.label, w - 4), 'ink', 'start'); else T(g, x0 - 8, yb + bh + 5, r.label, 'ink', 'end');
      S('path', { d: hbarD(x0, yb, X(r.a) - x0, bh, 3), 'class': 'ec-bar m-a' }, g);
      S('path', { d: hbarD(x0, yb + bh + 2, X(r.b) - x0, bh, 3), 'class': 'ec-bar m-b' }, g);
      T(g, X(r.a) + 5, yb + bh - 1, f(r.a), 'strong', 'start');
      T(g, X(r.b) + 5, yb + bh * 2 + 1, f(r.b), '', 'start');
      bindTip(box, g, { title: r.label, rows: [[o.a, fmt(r.an) + o.u + ' · ' + f(r.a)], [o.b, fmt(r.bn) + o.u + ' · ' + f(r.b)]] });
    });
    S('line', { x1: x0, x2: x0, y1: top - 2, y2: top + rows.length * rh, 'class': 'axis' }, svg);
  }

  /* 세로 막대(연도·월): cats ['2008', …], series [{name, v:[…], cls}], 여러 계열이면 쌓는다. o {lab(c), u, aria, tipT(c)} */
  function vbars(box, cats, series, o) {
    o = o || {};
    var w = wOf(box), narrow = w < 520, h = o.h || (narrow ? 200 : 230), top = 12, bot = 24;
    var tot = cats.map(function (c, i) { return sum(series.map(function (s) { return s.v[i]; })); });
    var hi = Math.max.apply(null, tot) || 1, tks = ticks(0, hi * 1.08, 4), top0 = tks[tks.length - 1] || hi;
    var lw = Math.max.apply(null, tks.map(function (t) { return tw(fmt(t), 12); })) + 10;
    var svg = svgIn(box, w, h, o.aria), x0 = lw, x1 = w - 4, cw = (x1 - x0) / cats.length, bw = Math.max(2, Math.min(28, cw * 0.7));
    function Y(v) { return top + (top0 - v) / top0 * (h - top - bot); }
    tks.forEach(function (t) { var y = Y(t); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, fmt(t), '', 'end'); });
    var lastX = -1e9, lab = o.lab || function (c) { return c; };
    cats.forEach(function (c, i) {
      var x = x0 + i * cw + (cw - bw) / 2, base = 0, g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      series.forEach(function (s, k) {
        var v = s.v[i] || 0; if (!v) return;
        var ya = Y(base), yb = Y(base + v), last = k === series.length - 1 || !series.slice(k + 1).some(function (z) { return z.v[i]; });
        S('path', { d: last ? vbarD(x, ya, bw, yb, Math.min(3, bw / 2)) : 'M' + x + ',' + ya + 'V' + yb + 'h' + bw + 'V' + ya + 'Z', 'class': 'ec-bar ' + s.cls }, g);
        base += v;
      });
      S('rect', { x: x0 + i * cw, y: top, width: cw, height: h - top - bot, 'class': 'hit' }, g);
      bindTip(box, g, { title: o.tipT ? o.tipT(c) : lab(c), rows: series.map(function (s) { return [s.name, fmt(s.v[i] || 0) + (o.u || '')]; }).concat(series.length > 1 ? [['합계', fmt(tot[i]) + (o.u || '')]] : []) });
      var L = lab(c), lwd = tw(L, 12), lx = Math.min(x + bw / 2, w - lwd / 2 - 1);
      if (L && lx - lwd / 2 > lastX + 6) { T(svg, lx, h - 7, L, '', 'middle'); lastX = lx + lwd / 2; }
    });
    S('line', { x1: x0, x2: x1, y1: Y(0), y2: Y(0), 'class': 'axis' }, svg);
  }

  /* 연도 선(작은 그래프 여럿에도): years [2005, …], list [{name, v:[…], cls:'a'|'b'|'k', dash}], o {d, u, h, aria} */
  function ylines(box, years, list, o) {
    o = o || {};
    var all = []; list.forEach(function (s) { s.v.forEach(function (x) { if (x != null) all.push(x); }); });
    if (!all.length) { box.appendChild(el('p', 'note', '자료가 없습니다.')); return; }
    var lo = Math.min(0, Math.min.apply(null, all)), hi = Math.max.apply(null, all);
    var w = wOf(box), h = o.h || 200, top = 12, bot = 24, d = o.d || 0;
    var tks = ticks(lo, hi * 1.05, 4), t1 = tks[tks.length - 1] || hi || 1;
    var lw = Math.max.apply(null, tks.map(function (t) { return tw(fmt(t, o.td || 0), 12); })) + 10;
    var svg = svgIn(box, w, h, o.aria), x0 = lw, x1 = w - 10, span = Math.max(1, years.length - 1);
    function X(i) { return x0 + i / span * (x1 - x0); }
    function Y(v) { return top + (t1 - v) / (t1 - lo) * (h - top - bot); }
    tks.forEach(function (t) { var y = Y(t); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, fmt(t, o.td || 0), '', 'end'); });
    var step = years.length > 16 ? 5 : years.length > 8 ? 2 : 1, lastX = -1e9;
    years.forEach(function (y, i) {
      if (i !== 0 && i !== years.length - 1 && y % step) return;
      var L = String(y), lwd = tw(L, 12), x = Math.min(X(i), w - lwd / 2 - 1);
      if (x - lwd / 2 < lastX + 6) return;
      T(svg, x, h - 7, L, '', 'middle'); lastX = x + lwd / 2;
    });
    S('line', { x1: x0, x2: x1, y1: h - bot, y2: h - bot, 'class': 'axis' }, svg);
    list.forEach(function (s) {
      var p = '', n = -1;
      s.v.forEach(function (v, i) { if (v == null) { return; } p += (p ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); n = i; });
      var path = S('path', { d: p, 'class': 'ec-l ec-l-' + s.cls }, svg); if (s.dash) path.setAttribute('stroke-dasharray', '5 4');
      if (n >= 0) S('circle', { cx: X(n), cy: Y(s.v[n]), r: 3.5, 'class': 'ec-dot ec-d-' + s.cls }, svg);
    });
    var hair = S('line', { x1: 0, x2: 0, y1: top, y2: h - bot, 'class': 'hair' }, svg); hair.style.display = 'none';
    var hit = S('rect', { x: x0, y: top, width: x1 - x0, height: h - top - bot, 'class': 'hit', tabindex: 0 }, svg), ci = null;
    function at(i) {
      hair.style.display = ''; hair.setAttribute('x1', X(i)); hair.setAttribute('x2', X(i));
      var bx = box.getBoundingClientRect(), sv = svg.getBoundingClientRect(), k = sv.width / w;
      V.showTip(box, { title: years[i] + '년', rows: list.map(function (s) { return [s.name, s.v[i] == null ? '자료 없음' : fmt(s.v[i], d) + (o.u || '')]; }) }, X(i) * k + (sv.left - bx.left), (top + 4) * k + (sv.top - bx.top));
    }
    function move(e) { var sv = svg.getBoundingClientRect(), x = (e.clientX - sv.left) * (w / sv.width), i = Math.max(0, Math.min(years.length - 1, Math.round((x - x0) / (x1 - x0) * span))); if (i !== ci) { ci = i; at(i); } }
    function off() { ci = null; hair.style.display = 'none'; V.hideTip(box); }
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', off);
    hit.addEventListener('focus', function () { ci = years.length - 1; at(ci); }); hit.addEventListener('blur', off);
    hit.addEventListener('keydown', function (e) { var dd = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!dd) return; e.preventDefault(); ci = Math.max(0, Math.min(years.length - 1, (ci == null ? years.length - 1 : ci) + dd)); at(ci); });
  }

  /* ── 화면 조각 ─────────────────────────── */
  function card(parent, title, sub, wide) {
    var c = el('section', 'chart-card' + (wide ? ' wide' : ''));
    var top = el('div', 'card-top'); top.appendChild(el('h4', null, title)); c.appendChild(top);
    if (sub) c.appendChild(el('p', 'sub', sub));
    parent.appendChild(c);
    qcard(c, title);
    return c;
  }
  function chartBox(c) { var b = el('div', 'chart'); c.appendChild(b); return b; }
  function legend(c, items) {
    var lg = el('div', 'legend');
    items.forEach(function (it) { var s = el('span'); s.appendChild(el('i', it[1])); s.appendChild(document.createTextNode(it[0])); lg.appendChild(s); });
    c.appendChild(lg);
  }
  function src(c, text) { c.appendChild(el('p', 'src', text)); }
  function saveCsv(name, head, rows) {
    var lines = [head].concat(rows).map(function (r) { return r.map(function (x) { x = x == null ? '' : String(x); return /[",\r\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(','); });
    var url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    var a = el('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }
  function csv(c, name, head, rows) { // 카드 제목 오른쪽: 그래프·표의 바탕 자료 전체
    var top = c.querySelector(':scope > .card-top'), b = el('button', 'csv', 'CSV 내려받기'); b.type = 'button';
    b.title = '이 그래프·표의 바탕 자료 전체를 CSV(엑셀에서 바로 열림)로 저장';
    b.addEventListener('click', function () {
      if (c.__ua && c.__uu && c.__uu !== 'M') { var UC = Q.ucsv(c.__ua.map(function (x) { return { name: x.name, A: x.F, unit: x.unit }; }), c.__uu); saveCsv(name + '_' + Q.UN[c.__uu] + '별', UC.head, UC.rows); return; } // 단위로 묶었으면 묶은 값(묶는 방법은 첫 줄)
      saveCsv(name, head, typeof rows === 'function' ? rows() : rows);
    });
    top.appendChild(b);
    return b;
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
  function tableView(c, head, rows, title) { // 그래프 아래 '표로 보기'(그래프 값 그대로)
    var d = el('details', 'tview'), s = el('summary', null, title || '표로 보기'); d.appendChild(s);
    var wrap = el('div', 'mini-wrap'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    head.forEach(function (x, i) { var e = el('th', i ? 'num' : null, x); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'); rows.forEach(function (r) { var rr = el('tr'); r.forEach(function (x, i) { rr.appendChild(el('td', i ? 'num' : null, x)); }); bd.appendChild(rr); });
    tb.appendChild(bd); wrap.appendChild(tb); d.appendChild(wrap); c.appendChild(d);
    return d;
  }
  function plainTable(c, head, rows) { // 늘 펼쳐 보이는 작은 표
    var wrap = el('div', 'mini-wrap'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    head.forEach(function (x, i) { var e = el('th', i ? 'num' : null, x); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'); rows.forEach(function (r) { var rr = el('tr'); r.forEach(function (x, i) { rr.appendChild(el('td', i ? 'num' : null, x)); }); bd.appendChild(rr); });
    tb.appendChild(bd); wrap.appendChild(tb); c.appendChild(wrap);
    return wrap;
  }
  function read(c, lines) { if (window.GBR) GBR.box(c, lines); }
  function kpi(grid, o) {
    var k = el('article', 'ec-kpi');
    var hd = el('div', 'ec-kpi-h'); hd.appendChild(el('span', 'ec-kpi-l', o.label)); hd.appendChild(el('span', 'ec-kpi-t', o.when)); k.appendChild(hd);
    var vv = el('p', 'ec-kpi-v' + (/^[−\-+]?[\d,.]+$/.test(String(o.value)) ? '' : ' sh-txt')); vv.appendChild(document.createTextNode(o.value)); if (o.unit) vv.appendChild(el('small', null, o.unit)); k.appendChild(vv);
    if (o.d) k.appendChild(el('p', 'ec-kpi-d', o.d));
    if (o.s) k.appendChild(el('p', 'ec-kpi-s', o.s));
    grid.appendChild(k);
  }
  function hero(body, eyebrow, title, lines) {
    var h = el('section', 'ec-hero sh-hero'), t = el('div', 'ec-hero-t');
    t.appendChild(el('p', 'ec-eyebrow', eyebrow)); var h3 = el('h3', null, title); t.appendChild(h3);
    if (Q && D) { // 요약·핵심 지표 묶음의 조건(지역은 전국과 함께 보여 줌)
      var rnd = cur === 'rnd', lab = cur === 'lab';
      Q.card(t, { host: h, after: h3, key: 'sanhak-' + cur, id: 'hero', title: '요약과 핵심 지표', fields: rnd ? [] : [{ k: 'reg', label: '지역', opts: D.regions.map(function (r) { return [r.k, r.name]; }), v: st.reg }],
        base: { reg: SCRR || st.reg }, label: rnd ? '전국' : Q.lab(NM(st.reg), '전국과 비교'), note: rnd ? '이 화면의 자료는 시도 구분 없이 전국으로만 공개됩니다' : lab ? '연구소기업 자료에는 시도가 없어 특구 위치로 나눕니다' : '', redraw: redraw });
    }
    var ul = el('ul', 'ec-sum'); lines.forEach(function (x) { var li = el('li'); String(x).split(/(\*\*[^*]+\*\*)/).forEach(function (p) { if (!p) return; if (/^\*\*[^*]+\*\*$/.test(p)) li.appendChild(el('b', null, p.slice(2, -2))); else li.appendChild(document.createTextNode(p)); }); ul.appendChild(li); }); t.appendChild(ul);
    h.appendChild(t);
    var grid = el('div', 'ec-kpis'); h.appendChild(grid);
    body.appendChild(h);
    return grid;
  }
  /* 지역 고르기: 모든 화면이 같은 시도를 쓴다 */
  function regBar(body, note) {
    var bar = el('div', 'ec-reg sh-reg');
    bar.appendChild(el('span', 'ec-bar-l', '지역'));
    var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '시도 고르기');
    D.regions.forEach(function (r) { var o = el('option', null, r.name); o.value = r.k; if (r.k === st.reg) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { var v = sel.value, f = function () { st.reg = v; if (Q) Q.reg.set(st.reg); redraw(); }; if (Q && Q.later) Q.later(sel, f, true); else f(); }); // 고른 시도는 「조회」를 누를 때 반영
    bar.appendChild(sel);
    var nt = note ? el('span', 'sh-reg-n', note) : null;
    if (nt) bar.appendChild(nt);
    body.insertBefore(bar, body.firstChild); // 조건은 화면 맨 위
    if (Q && Q.path) { // 지역 경로 줄(assets/site.js GBQ.path): 그 위에 전국 › 5극3특 권역 › 시도
      var DEP = { '': '공표 깊이: 시도까지 · 벤처기업은 법인 주소로 시군구까지(벤처기업 화면)', lab: '연구소기업은 시도 구분 없이 연구개발특구 위치로 나눔', venture: '공표 깊이: 시도까지, 법인 주소로 시군구까지 모음',
        innobiz: '공표 깊이: 시도까지', bi: '공표 깊이: 시도까지(광주·전남은 전남광주 하나)', rnd: '공표 깊이: 전국만(시도 구분 없음)', uni: '공표 깊이: 학교 소재지 시도까지' };
      Q.path(body, { first: true, at: 'sd', sd: Q.code(st.reg), has: { all: false, sd: true }, sds: KK().map(function (k) { return Q.code(k); }).filter(Boolean),
        go: function (lv, c) { if (lv !== 'sd') return; st.reg = Q.short(c); Q.reg.set(st.reg); redraw(); }, depth: DEP[cur] || '' });
    }
    if (Q) Q.bar(bar, { key: 'sanhak-' + cur, before: nt, apply: function () { Q.reg.set(st.reg); redraw(); }, describe: function () { return NM(st.reg); } });
    return bar;
  }
  function redraw() { var y = window.scrollY; show(cur); window.scrollTo(0, y); }

  /* ── 조회(assets/site.js GBQ): 카드(세부 항목)마다 지역 조건 ──
     카드 제목에서 지역 이름을 뺀 것을 카드 번호로 쓰고, 지역을 따로 고른 카드는 그 지역으로 다시 그려 제자리에 넣는다(Q.ghost). */
  var Q = window.GBQ;
  var CMODE = [ // [제목(지역 이름은 @), 방식] hl: 시도 비교 막대에서 고른 지역 강조, reg: 고른 지역 자료, 'sc:상태': 범위 단추(고른 지역/전국), nat: 지역 구분 없는 자료
    [/^17개 시도 |^지역별 |대학 산학협력 실적$|^대학 교육·연구 여건/, 'hl'], [/^특구별 연구소기업$/, 'hlz'],
    [/^시군구 벤처기업 순위$/, 'sc:vg'], [/^벤처기업 업종/, 'sc:vi'], [/^벤처확인 시작 월별/, 'sc:vt'], [/^확인서 유효기간이 끝나는 달$/, 'sc:it'],
    [/^센터별 입주기업$/, 'sc:bc'], [/^창업연도·입주연도별/, 'sc:bt'], [/^등록연도별 연구소기업$/, 'lz'], [/^연구소기업 명단/, 'natlist'],
    [/^연구개발특구 (입주 기관|통계조사)|^주요 항목 20년 흐름$|^특구 연구원 학위별/, 'natp'], [/^출연\(연\) 기관별 인력$/, 'natn'], [/^대학 내 입주기업$/, 'natu'],
    [/^자료 기준일과 범위$/, 'skip'], [/@/, 'reg'], [/공시연도별 흐름$|^산학협력 공시 학교 수 연도별$/, 'reg']];
  function cardId(title) {
    var t = String(title || '');
    [NM(st.reg), bkL(bk(st.reg)), bkL(st.reg), st.reg].filter(Boolean).sort(function (a, b) { return b.length - a.length; }).forEach(function (x) { t = t.split(x).join('@'); });
    return t.replace(/\s+/g, ' ').trim();
  }
  var SEEN = {};
  function qcard(c, title) {
    if (!Q || !D) return;
    var id = cardId(title), m = CMODE.filter(function (x) { return x[0].test(id); })[0], mode = m ? m[1] : 'reg';
    if (mode === 'skip') return;
    if (SEEN[id]) id += ' #' + (++SEEN[id]); else SEEN[id] = 1;
    var T = NEXTT; NEXTT = null; var VW = NEXTV; NEXTV = null;
    var key = 'sanhak-' + cur, scr = SCRR || st.reg, nm = NM(st.reg), regs = D.regions.map(function (r) { return [r.k, r.name]; });
    var lab = nm, note = '', f = [{ k: 'reg', label: '지역', opts: regs, v: st.reg }];
    if (mode === 'hl') lab = nm + ' 강조';
    else if (mode === 'hlz') { lab = nm + ' 안 특구 강조'; note = '연구소기업 자료에는 시도가 없어 특구 위치로 나눕니다'; }
    else if (mode.indexOf('sc:') === 0) { var sk = mode.slice(3), v = st[sk]; lab = v === 'nat' ? (sk === 'vg' ? '전국 상위 30곳(' + nm + ' 강조)' : sk === 'bc' ? '전국 상위 20곳(' + nm + ' 강조)' : '전국') : nm; }
    else if (mode === 'lz') { lab = Q.lab('전국', st.lz || '모든 특구'); note = '연구소기업 자료에는 시도가 없어 특구로 나눕니다'; f = []; }
    else if (mode === 'natlist') { lab = '전국'; note = '연구소기업 자료에는 시도가 없어 전국 명단을 특구·이름으로 찾습니다'; f = []; }
    else if (mode === 'natp') { lab = '전국(특구 전체 합계)'; note = '이 자료는 연구개발특구 전체 합계로만 공개됩니다'; f = []; }
    else if (mode === 'natn') { lab = '전국(기관별)'; note = '출연(연) 기관별 자료라 시도 구분이 없습니다'; f = []; }
    else if (mode === 'natu') { lab = '전국'; note = '이 자료는 전국 합계로만 공개됩니다'; f = []; }
    var base = { reg: scr };
    if (T && T.ts && T.ts.length) { // 기간(·단위) 칸
      if (T.freq === 'M' && T.rules) { f.push({ k: 'u', type: 'unit', nat: 'M', v: UU() }); base.u = Q.ueff(SCRT.u, 'M'); }
      f.push({ k: 'per', label: '기간', type: 'period', ts: T.ts, freq: T.freq, presets: T.freq === 'Y' ? PRE_SY : PRE_SM, v: st.per || 'p0', uk: T.freq === 'M' && T.rules ? 'u' : null }); base.per = SCRT.per;
      lab = Q.lab(lab, tlab(T.ts, T.freq), T.freq === 'M' && T.rules ? Q.ulab(UU(), T.rules) : '');
    }
    Q.card(c, { key: key, id: id, title: title, fields: f, base: base, label: lab, note: note, redraw: redraw, view: VW });
  }
  var SCRR = null, SCRT = { per: 'p0', u: '' }; // 화면 조건(카드마다 바꾼 조건과 견줌)
  function ghostCards(body, view) { // 지역·기간·단위를 따로 고른 카드만 그 조건으로 다시 그린다
    if (!Q) return;
    Q.ghost('sanhak-' + cur, body, function (g) { SEEN = {}; view(g); }, function (v) {
      var s = st.reg, p0 = st.per, u0 = st.u; SCRR = s;
      if (v.reg) st.reg = v.reg; if (v.per) st.per = v.per; if (v.u != null) st.u = v.u === 'M' ? '' : v.u;
      return function () { st.reg = s; st.per = p0; st.u = u0; SCRR = null; };
    });
  }
  /* ── 기간·단위(그래프마다): 처음은 자료 전체(지금과 같음). 월 자료(확인서 시작·종료 달)는 월 → 분기 → 반기 → 연으로 묶고(기업 수 합계),
     연도 자료는 기간만 고른다. 카드 그리기 전에 tspec({ts, freq, rules})을 적어 두면 그 카드 조건 띠에 기간(·단위) 칸이 붙는다. */
  var NEXTT = null, PRE_SM = [[3, '최근 3개월'], [6, '6개월'], [12, '1년'], [36, '3년'], [60, '5년'], [120, '10년'], [0, '전체']], PRE_SY = [[3, '최근 3년'], [5, '5년'], [10, '10년'], [20, '20년'], [0, '전체']];
  function tspec(o) { NEXTT = o; }
  /* ── 데이터 고르기(assets/site.js GBQ.card view): 카드 만들기 바로 앞에서 vspec(설명)을 적어 둔다. 지표는 이 화면이 이미 센 공공데이터 값만 ── */
  var NEXTV = null;
  function vspec(o) { NEXTV = Q ? o : null; }
  function vItems(word, ms, m0) { vspec({ kind: 'xs', focus: '', unitWord: word, colName: word, g: 'rank', t: 'raw', s: 'd', n: 0, m: m0 || ms[0].k, ms: ms }); } // 항목(유형·업종·센터·특구) 단면
  function vRows(items, f) { return function () { return items().map(function (x) { var v0 = f(x); return v0 == null || !isFinite(v0) ? null : { k: x.label, name: x.label, v: v0 }; }).filter(Boolean); }; }
  function vComp(word, nm, items, aTot, bTot, key) { // 구성: 고른 지역 기업 수 · 전국 기업 수 · 전국 가운데 고른 지역 비중(items() → [{label, an, bn}])
    var at = dt(D.meta.src[key].date), sr = SR(key);
    vItems(word, [{ k: 'a', name: nm + ' 기업 수(곳)', short: nm + ' 기업 수', type: 'stock', unit: '곳', d: 0, src: sr, at: at, total: aTot, rows: vRows(items, function (x) { return x.an; }) },
      { k: 'b', name: '전국 기업 수(곳)', short: '전국 기업 수', type: 'stock', unit: '곳', d: 0, src: sr, at: at, total: bTot, rows: vRows(items, function (x) { return x.bn; }) },
      { k: 'r', name: '전국 가운데 ' + nm + ' 비중(%)', short: nm + ' 비중', type: 'rate', unit: '%', d: 1, src: sr, at: at, sum: false, rows: vRows(items, function (x) { return x.bn ? x.an / x.bn * 100 : null; }) }]);
  }
  function vNatTs(ys, ms, m0, g0, regName, w) { // 전국 합계로만 공표되는 연도 자료: 선·막대·표, 1년 전 대비·지수·(묶음이면) 구성비
    if (!Q || !ys.length) return; ys = ys.map(String); w = w || [ys[0], ys[ys.length - 1]];
    vspec({ kind: 'ts', nat: 'Y', u: 'Y', win: w, span: Q.span(w[0], w[1]), reg: '00', regName: regName || '전국', regs: [['00', regName || '전국']], m: m0 || ms[0].k, g: g0 || 'line', t: 'raw', ms: ms });
  }
  function vNs(k, name, short, src, ys, cols, x) { // cols: [[이름, 값 함수(행)]]; 하나면 한 계열, 여럿이면 묶음(구성비)
    var o = { k: k, name: name, short: short, type: 'stock', rule: 'end', unit: x && x.unit || '곳', d: 0, src: src, multi: cols.length > 1, parts: cols.length > 1,
      ser: function () { return cols.map(function (c) { var t = [], v = []; ys.forEach(function (r) { var y = c[1](r); if (y != null) { t.push(String(r[0])); v.push(y); } }); return { name: c[0], t: t, v: v }; }); } };
    if (x) for (var j in x) o[j] = x[j]; return o;
  }
  function shPop(k) { return k === JG ? ['24', '36'] : (Q && Q.code(k)) || null; } // 인구(행정안전부 주민등록인구) 코드: 전남광주는 광주+전남
  function dYear(key) { var d = String((D.meta.src[key] || {}).date || ''); return +(d.match(/\d{4}/) || [9999])[0]; }
  function mCnt(k, name, short, key, tot, rows, x) { // 시도별 기업 수(그 기준일의 잔량): 구성비·인구 1만 명당·전국 대비·정렬
    var m = { k: k, name: name, short: short, type: 'stock', rule: 'end', unit: '곳', d: 0, src: SR(key) + '(공공데이터포털, ' + dt(D.meta.src[key].date) + ' 기준)', total: tot, pc: 1e4, pcu: '곳', pcd: 2, y: dYear(key), at: dt(D.meta.src[key].date), rows: rows };
    if (x) for (var j in x) m[j] = x[j]; return m;
  }
  function mR1k(k, name, short, key, rows) { // 1천 개 사업체당(화면 계산 비율): 원값·정렬만
    return { k: k, name: name, short: short, type: 'pt', unit: '곳', d: 2, src: SR(key) + ', ' + EST_SRC() + '. 1천 개 사업체당 = 기업 수 ÷ 사업체 수 × 1,000', at: dt(D.meta.src[key].date), rows: rows };
  }
  function xs17(k0, ms, m0) { return { kind: 'xs', focus: k0, popKey: shPop, unitWord: '시도', colName: '시도', g: 'rank', t: 'raw', s: 'd', n: 0, m: m0, ms: ms.filter(Boolean) }; }
  function UU() { return Q ? Q.ueff(st.u, 'M') : 'M'; }
  function twin(ts, freq) { // 고른 기간 → [첫 칸, 끝 칸]
    var n = ts.length, per = st.per || 'p0', pm = /^p(\d+)$/.exec(per), ab = per.split('-');
    if (!pm && ab.length === 2) { var a = -1, b = -1; for (var i = 0; i < n; i++) { if (a < 0 && ts[i] >= ab[0]) a = i; if (ts[i] <= ab[1]) b = i; } return a < 0 || b < a ? [0, -1] : [a, b]; }
    var v = pm ? +pm[1] : 0;
    if (freq === 'Y' || !Q) return [v ? Math.max(0, n - v) : 0, n - 1];
    return Q.urange(ts, UU(), 'M')(Q.upre(v, PRE_SM, UU(), 'M'));
  }
  /* 월 막대를 고른 단위로 묶어 그린다(기업 수 합계). 월 단위면 null(카드가 원래대로 그림). series [[이름, 달→값, 색]] */
  function uBars(c, YMa, K, w, series, aria, u) {
    if (!Q || UU() === 'M') return null;
    var span = w[1] >= w[0] ? Q.pkSpan(K[w[0]], K[w[1]], 'M') : '', list = series.map(function (s) {
      var src = { t: K, v: YMa.map(s[1]) }, o = { nat: 'M', u: UU(), rule: 'sum', a: K[w[0]], b: K[w[1]] }, A = Q.agg(src, o), x = { name: s[0], A: A, d: 0, unit: u, src: src, a: o.a, b: o.b, kind: 'amount' };
      o.a = o.b = null; x.F = Q.agg(src, o); Q.ureg(c, x, span); return x;
    });
    var P = list[0].A, lab = {}; P.t.forEach(function (k, i) { lab[k] = P.lab[i]; });
    vbars(chartBox(c), P.t, list.map(function (x, i) { return { name: x.name, v: P.t.map(function (k) { var j = x.A.t.indexOf(k); return j < 0 ? 0 : x.A.v[j]; }), cls: series[i][2] }; }),
      { lab: function (k) { return /^\d{4}$/.test(k) || /(Q1|H1)$/.test(k) || k === P.t[0] ? k.slice(0, 4) : ''; }, tipT: function (k) { return lab[k] || k; }, u: u, aria: aria });
    c.__ua = list; c.__uu = UU();
    return { list: list, span: span };
  }
  function tlab(ts, freq) { var w = twin(ts, freq); return w[1] < w[0] ? '' : Q ? Q.pkSpan(ts[w[0]], ts[w[1]], freq === 'Y' ? 'Y' : 'M') : ''; }

  /* 검색·정렬·더보기 표: head, rows(배열의 배열), o {nText, page, num:[숫자 칸 번호]} */
  function sortTable(box, head, rows, o) {
    o = o || {};
    var wrap = el('div', 'rx-tbl'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr'), ths = [];
    var col = -1, dir = 1, page = o.page || 20, open = false, base = rows, num = o.num || [];
    var ko = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator('ko', { numeric: true }) : null;
    head.forEach(function (hname, i) {
      var c = el('th', num.indexOf(i) >= 0 ? 'num' : null); c.scope = 'col'; ths.push(c); tr.appendChild(c);
      var b = el('button', 'th-sort'); b.type = 'button'; b.appendChild(document.createTextNode(hname)); var ar = el('span', 'th-ar'); ar.setAttribute('aria-hidden', 'true'); b.appendChild(ar);
      b.title = hname + ' 기준으로 정렬'; c.appendChild(b);
      b.addEventListener('click', function () {
        var isN = num.indexOf(i) >= 0;
        if (col !== i) { col = i; dir = isN ? -1 : 1; } else if (dir === (isN ? -1 : 1)) dir = -dir; else col = -1;
        ths.forEach(function (h2, j) { h2.setAttribute('aria-sort', j === col ? (dir > 0 ? 'ascending' : 'descending') : 'none'); h2.classList.toggle('sorted', j === col); var a2 = h2.querySelector('.th-ar'); if (a2) a2.textContent = j === col ? (dir > 0 ? '▲' : '▼') : ''; });
        fill(base);
      });
    });
    th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'); tb.appendChild(bd); wrap.appendChild(tb); box.appendChild(wrap);
    var tog = el('button', 'tbl-more'); tog.type = 'button'; tog.hidden = true; box.appendChild(tog);
    var more = el('p', 'note'); more.hidden = true; box.appendChild(more);
    tog.addEventListener('click', function () { open = !open; fill(base); if (!open) wrap.scrollIntoView({ block: 'nearest' }); });
    function fill(list) {
      base = list;
      var L = list;
      if (col >= 0) {
        var isN = num.indexOf(col) >= 0;
        L = list.map(function (r, k) { return { r: r, k: k }; }).sort(function (a, b) {
          var x = a.r[col], y = b.r[col];
          if (x === '' || x == null) return 1; if (y === '' || y == null) return -1;
          var d0 = isN ? (+x - +y) : (ko ? ko.compare(String(x), String(y)) : (x < y ? -1 : x > y ? 1 : 0));
          return d0 ? d0 * dir : a.k - b.k;
        }).map(function (z) { return z.r; });
      }
      bd.textContent = '';
      var lim = open ? Math.min(L.length, 1000) : page;
      L.slice(0, lim).forEach(function (r) { var rr = el('tr'); r.forEach(function (x, i) { rr.appendChild(el('td', num.indexOf(i) >= 0 ? 'num' : null, num.indexOf(i) >= 0 && typeof x === 'number' ? fmt(x, o.dec && o.dec[i] || 0) : x == null ? '' : String(x))); }); bd.appendChild(rr); });
      if (!L.length) { var e0 = el('tr'), td = el('td', null, '찾는 기업이 없습니다.'); td.colSpan = head.length; e0.appendChild(td); bd.appendChild(e0); }
      tog.hidden = L.length <= page;
      tog.textContent = open ? '접기' : '더보기(전체 ' + fmt(L.length) + '줄' + (L.length > 1000 ? ' 가운데 1,000줄까지' : '') + ')';
      tog.setAttribute('aria-expanded', open ? 'true' : 'false');
      more.hidden = !open || L.length <= 1000;
      more.textContent = '화면 표에는 1,000줄까지 보입니다. 전체 ' + fmt(L.length) + '줄은 CSV로 받으세요.';
    }
    fill(rows);
    return { fill: fill };
  }

  /* ── 명단 파일(법인) ───────────────────── */
  function loadList(name) {
    if (LIST[name]) return Promise.resolve(LIST[name]);
    return fetch('data/sanhak/list/' + name + '.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
      var di = d.dict || {};
      d.rows = d.rows.map(function (r) { return r.map(function (x, i) { return di[i] ? di[i][x] : x; }); });
      LIST[name] = d; return d;
    });
  }
  /* 명단 카드: 찾기 칸 + 정렬 표 + CSV(그 지역 법인 전체) */
  function listCard(parent, o) {
    vspec({ kind: 'list', ms: [{ k: 'list', name: o.lname || '명단' }], s: '', n: 20, fcols: o.fcols || [], unitWord: '곳' }); // 데이터 고르기: 명단은 바꾸는 값 없이 정렬·보이기·검색·필터
    var c = card(parent, o.title, o.sub, true);
    var ctl = el('div', 'sh-find'), inp = el('input'); inp.type = 'search'; inp.placeholder = o.ph || '기업 이름·업종·제품으로 찾기'; inp.setAttribute('aria-label', o.ph || '명단에서 찾기'); inp.autocomplete = 'off';
    ctl.appendChild(inp);
    var extra = null;
    if (o.filter) { extra = el('select', 'ec-sel'); extra.setAttribute('aria-label', o.filter.label); o.filter.opts.forEach(function (x) { var op = el('option', null, x[1]); op.value = x[0]; extra.appendChild(op); }); ctl.appendChild(extra); }
    var cnt = el('span', 'sh-n'); ctl.appendChild(cnt);
    c.appendChild(ctl);
    var hold = el('div', 'sh-list'); hold.appendChild(el('p', 'note', '명단을 불러오는 중입니다.')); c.appendChild(hold);
    var rowsNow = [];
    csv(c, o.file, o.csvHead || o.head, function () { return rowsNow.map(o.csvRow || function (r) { return r; }); });
    src(c, o.src);
    loadList(o.name).then(function (d) {
      hold.textContent = '';
      var all = d.rows.map(o.map), T0 = sortTable(hold, o.head, all, { num: o.num || [], page: 20 });
      if (Q && Q.vlistSet) Q.vlistSet(c, { head: o.head, nText: o.num && o.num.length ? Math.min.apply(null, o.num) : o.head.length, rows: all });
      function apply() {
        var q = inp.value.replace(/\s+/g, '').toLowerCase(), fv = extra ? extra.value : '';
        rowsNow = d.rows.filter(function (r, i) {
          if (fv && !o.filter.test(r, fv)) return false;
          if (!q) return true;
          return o.text(r).replace(/\s+/g, '').toLowerCase().indexOf(q) >= 0;
        });
        T0.fill(rowsNow.map(o.map));
        cnt.textContent = (q || fv ? '찾은 기업 ' + fmt(rowsNow.length) + '곳 / ' : '') + '법인 ' + fmt(d.rows.length) + '곳';
      }
      var tm = null; inp.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(apply, 160); });
      if (extra) extra.addEventListener('change', apply);
      apply();
    }, function () { hold.textContent = ''; hold.appendChild(el('p', 'note', '명단을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')); });
    return c;
  }

  /* ── 공통 읽기 문장 ─────────────────────── */
  function topList(items, tot, u, k) { return items.slice(0, k || 3).map(function (x) { return x.name + '(' + fmt(x.v) + u + ', ' + fmt(pc(x.v, tot), 1) + '%)'; }).join(', '); }
  function sidoCountLines(items, tot, what, u, focus) {
    var it = items.slice().sort(function (a, b) { return b.v - a.v || (a.name < b.name ? -1 : 1); }), L = [];
    var mn = it[it.length - 1].v, lows = it.filter(function (x) { return x.v === mn; }); // 가장 적은 값이 여럿이면 모두 적는다
    L.push(what + ' 상위는 ' + topList(it.filter(function (x) { return x.v > 0; }), tot, u) + ', 가장 적은 곳은 ' + (lows.length > 1 ? lows.map(function (x) { return x.name; }).join('·') + '(각 ' + fmt(mn) + u + (mn ? ', 각 ' + fmt(pc(mn, tot), 1) + '%' : '') + ')' : it[it.length - 1].name + '(' + fmt(mn) + u + (mn ? ', ' + fmt(pc(mn, tot), 1) + '%' : '') + ')'));
    var pos = -1; it.forEach(function (x, i) { if (x.name === focus) pos = i; });
    if (pos >= 0) { // 같은 값이 여럿이면 공동 순위
      var rk = 1 + it.filter(function (x) { return x.v > it[pos].v; }).length, same = it.filter(function (x) { return x.v === it[pos].v; }).length;
      L.push(jo(it[pos].name, '은', '는') + ' ' + (it.length === 17 ? '17개 시도' : it.length + '개 지역') + ' 가운데 **' + (same > 1 ? '공동 ' : '') + rk + '위**(' + fmt(it[pos].v) + u + ', 전국의 ' + fmt(pc(it[pos].v, tot), 1) + '%)');
    }
    var cap = it.filter(function (x) { return x.name === '서울' || x.name === '인천' || x.name === '경기'; });
    if (cap.length === 3) { var cs = sum(cap.map(function (x) { return x.v; })); L.push('수도권(서울·인천·경기) 합계는 ' + RO(fmt(cs) + u) + ' 전국의 ' + fmt(pc(cs, tot), 1) + '%'); }
    var t3 = sum(it.slice(0, 3).map(function (x) { return x.v; })), capTop = it.slice(0, 3).every(function (x) { return x.name === '서울' || x.name === '인천' || x.name === '경기'; });
    if (!capTop) L.push('상위 3개 시도(' + it.slice(0, 3).map(function (x) { return x.name; }).join('·') + ')가 전국의 ' + fmt(pc(t3, tot), 1) + '%를 차지');
    var half = 0, acc = 0; for (var i = 0; i < it.length; i++) { acc += it[i].v; half++; if (acc >= tot / 2) break; }
    L.push('상위 ' + half + '개 시도에 전국의 절반 이상(' + fmt(pc(acc, tot), 1) + '%)이 모여 있음');
    return L;
  }
  function ratioLines(items, focus, what, natV) {
    return window.GBR ? GBR.rank({ items: items, focus: focus, unit: '곳', d: 1, kind: 'amount', what: what, ref: { name: '전국', v: natV } }) : [];
  }
  function compLines(rows, tot, totN, nm, what, u) { // rows [{label, an, bn}] 많은 순
    var L = [], a = rows.slice().sort(function (x, y) { return y.an - x.an; }), b = rows.slice().sort(function (x, y) { return y.bn - x.bn; });
    L.push(nm + ' ' + what + ' 구성은 ' + a.slice(0, 3).map(function (x) { return x.label + '(' + fmt(x.an) + u + ', ' + fmt(pc(x.an, tot), 1) + '%)'; }).join(', ') + ' 순');
    L.push('전국은 ' + b.slice(0, 3).map(function (x) { return x.label + ' ' + fmt(pc(x.bn, totN), 1) + '%'; }).join(', ') + ' 순');
    var gap = rows.map(function (x) { return { l: x.label, g: Math.round(pc(x.an, tot) * 10) / 10 - Math.round(pc(x.bn, totN) * 10) / 10 }; }).sort(function (x, y) { return y.g - x.g; });
    if (gap.length && gap[0].g > 0) L.push('전국보다 비중이 가장 높은 것은 ' + gap[0].l + '(' + fmt(gap[0].g, 1) + '%p 높음), 가장 낮은 것은 ' + gap[gap.length - 1].l + '(' + fmt(Math.abs(gap[gap.length - 1].g), 1) + '%p 낮음)');
    return L;
  }
  function corpNote(c, o) { return '이름에 법인 표기가 있는 ' + fmt(c) + '곳입니다.' + (o ? ' 법인 표기가 없는 ' + fmt(o) + '곳(개인사업자 등)은 수에만 넣었습니다.' : ''); }
  function topMonths(ms, vs) { // 가장 많은 달(같은 값이 여럿이면 모두): 같은 해는 '2025년 7월·12월'처럼 묶는다
    var v = Math.max.apply(null, vs), hit = ms.filter(function (m, i) { return vs[i] === v; }), out = [], py = '';
    hit.forEach(function (m) { var y = m.slice(0, 4); out.push(y === py ? (+m.slice(5, 7)) + '월' : ymL(m)); py = y; });
    return { v: v, n: hit.length, label: out.join('·') };
  }
  function monthsBetween(a, b) { return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)) + 1; }

  /* ═════════ 0. 산학연 한눈에 ═════════ */
  function overview(body) {
    var VV = D.venture, I = D.innobiz, B = D.bi, L = D.labco, P = D.innopolis, N = D.nst, k0 = st.reg, nm = k0;
    var lastP = P.rows[P.rows.length - 1], nstCur = sum(N.rows.map(function (r) { return r[2]; }));
    var vb = VV.by[k0], ib = I.by[k0], bb = B.by[bk(k0)];
    var vRank = KK().slice().sort(function (a, b) { return VV.by[b].n - VV.by[a].n; }).indexOf(k0) + 1;
    var iRank = KK().slice().sort(function (a, b) { return I.by[b].n - I.by[a].n; }).indexOf(k0) + 1;
    var lines = [
      '벤처기업 ' + fmt(VV.n) + '곳, 혁신형 중소기업 ' + fmt(I.n) + '곳, 창업보육센터 입주기업 ' + fmt(B.n) + '곳, 연구소기업 ' + fmt(L.n) + '곳(각 자료 기준일)',
      jo(nm, '은', '는') + ' 벤처기업 ' + fmt(vb.n) + '곳(전국의 ' + fmt(pc(vb.n, VV.n), 1) + '%, ' + vRank + '위), 혁신형 중소기업 ' + fmt(ib.n) + '곳(' + fmt(pc(ib.n, I.n), 1) + '%, ' + iRank + '위)',
      bkL(bk(k0)) + ' 창업보육센터 입주기업은 ' + fmt(bb.n) + '곳(전국의 ' + fmt(pc(bb.n, B.n), 1) + '%)',
      '연구개발특구 입주 기관은 ' + lastP[0] + '년 ' + fmt(lastP[1]) + '곳으로 ' + P.rows[0][0] + '년(' + fmt(P.rows[0][1]) + '곳)의 ' + fmt(lastP[1] / P.rows[0][1], 1) + '배'
    ];
    var grid = hero(body, '산학연 정보 · 공공데이터포털 ' + dt(D.meta.fetched) + ' 받은 자료', '기업·연구·창업 혁신 주체를 한 화면에', lines);
    function kp(lbl, key, n, u, d, s) { kpi(grid, { label: lbl, when: dt(D.meta.src[key].date), value: fmt(n), unit: u, d: d, s: s }); }
    kp('벤처기업', 'venture', VV.n, '곳', nm + ' ' + fmt(vb.n) + '곳 · ' + fmt(pc(vb.n, VV.n), 1) + '%', '중소벤처기업부 확인');
    kp('혁신형 중소기업', 'innobiz', I.n, '곳', nm + ' ' + fmt(ib.n) + '곳 · ' + fmt(pc(ib.n, I.n), 1) + '%', '이노비즈·메인비즈 인증');
    kp('창업보육센터 입주기업', 'bi_tenant', B.n, '곳', bkL(bk(k0)) + ' ' + fmt(bb.n) + '곳 · ' + fmt(pc(bb.n, B.n), 1) + '%', fmt(B.centers.length) + '개 센터');
    kp('연구소기업(운영)', 'labco', L.n, '곳', '강소특구 ' + fmt(sum(L.zones.filter(function (z) { return z.kind === '강소'; }).map(function (z) { return z.n; }))) + '곳 포함', '연구개발특구 안');
    kpi(grid, { label: '연구개발특구 입주 기관', when: lastP[0] + '년', value: fmt(lastP[1]), unit: '곳', d: '기업 ' + fmt(lastP[2]) + '곳 · 매출 ' + fmt(lastP[5] / 10000, 1) + '조 원', s: '연구개발특구 통계조사' });
    kpi(grid, { label: '출연연 정규직 현원', when: dt(D.meta.src.nst_staff.date), value: fmt(nstCur), unit: '명', d: '국가과학기술연구회 소관 ' + N.rows.length + '곳', s: '정원 ' + fmt(sum(N.rows.map(function (r) { return r[1]; }))) + '명' });
    regBar(body, '고른 시도는 모든 화면에 함께 적용됩니다.');
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);

    // 1. 시도 비교(지표 고르기)
    var M = [['v', '벤처기업 수'], ['i', '혁신형 중소기업 수'], ['b', '창업보육 입주기업 수'], ['vr', '1천 개 사업체당 벤처기업'], ['ir', '1천 개 사업체당 혁신형 중소기업']];
    vspec(xs17(k0, [mCnt('v', '벤처기업 수(곳)', '벤처기업', 'venture', VV.n, function () { return KK().map(function (k) { return { k: k, name: k, v: VV.by[k].n }; }); }),
      mCnt('i', '혁신형 중소기업 수(곳)', '혁신형 중소기업', 'innobiz', I.n, function () { return KK().map(function (k) { return { k: k, name: k, v: I.by[k].n }; }); }),
      mCnt('b', '창업보육 입주기업 수(곳)', '창업보육 입주기업', 'bi_tenant', B.n, function () { return B.keys.map(function (k) { return { k: k, name: bkL(k), v: B.by[k].n }; }); }),
      mR1k('vr', '1천 개 사업체당 벤처기업(곳)', '1천 개 사업체당 벤처', 'venture', function () { return KK().map(function (k) { return { k: k, name: k, v: per1k(VV.by[k].n, k) }; }); }),
      mR1k('ir', '1천 개 사업체당 혁신형 중소기업(곳)', '1천 개 사업체당 혁신형', 'innobiz', function () { return KK().map(function (k) { return { k: k, name: k, v: per1k(I.by[k].n, k) }; }); })], st.ov));
    var c1 = card(cards, '17개 시도 산학연 기업 분포', '지표를 고르면 시도 순위가 바뀝니다. 진한 막대가 고른 시도입니다.', true);
    chips(c1, M, st.ov, function (v) { st.ov = v; redraw(); }, '비교 지표');
    var ks = st.ov === 'b' ? B.keys : KK(), rows = ks.map(function (k) {
      var v = st.ov === 'v' ? VV.by[k].n : st.ov === 'i' ? I.by[k].n : st.ov === 'b' ? B.by[k].n : st.ov === 'vr' ? per1k(VV.by[k].n, k) : per1k(I.by[k].n, k);
      return { k: k, label: bkL(k), v: v, hi: k === (st.ov === 'b' ? bk(k0) : k0) };
    }).sort(function (a, b) { return b.v - a.v; });
    var isR = st.ov === 'vr' || st.ov === 'ir', tot = st.ov === 'v' ? VV.n : st.ov === 'i' ? I.n : B.n;
    var natR = isR ? per1k(st.ov === 'vr' ? VV.n : I.n, '전국') : null;
    hbars(chartBox(c1), rows, { fmt: function (v) { return fmt(v, isR ? 1 : 0) + '곳'; }, name: M.filter(function (x) { return x[0] === st.ov; })[0][1], ref: isR ? { v: natR, label: '전국' } : null, aria: '시도별 ' + M.filter(function (x) { return x[0] === st.ov; })[0][1] });
    var thead = ['시도', '벤처기업', '벤처 비중(%)', '혁신형 중소기업', '혁신형 비중(%)', '사업체(' + D.meta.est.year + ')', '1천 개 사업체당 벤처', '1천 개 사업체당 혁신형'];
    var trows = KK().map(function (k) { return [k, fmt(VV.by[k].n), fmt(pc(VV.by[k].n, VV.n), 1), fmt(I.by[k].n), fmt(pc(I.by[k].n, I.n), 1), fmt(est(k)), fmt(per1k(VV.by[k].n, k), 1), fmt(per1k(I.by[k].n, k), 1)]; });
    trows.push(['전국', fmt(VV.n), '100.0', fmt(I.n), '100.0', fmt(est('전국')), fmt(per1k(VV.n, '전국'), 1), fmt(per1k(I.n, '전국'), 1)]);
    tableView(c1, thead, trows);
    if (st.ov === 'b') tableView(c1, ['지역', '창업보육 입주기업', '비중(%)', '1천 개 사업체당'], B.keys.map(function (k) { return [bkL(k), fmt(B.by[k].n), fmt(pc(B.by[k].n, B.n), 1), fmt(per1k(B.by[k].n, k), 1)]; }), '창업보육 입주기업 표로 보기');
    csv(c1, '산학연_시도별_기업수_비율', ['시도', '벤처기업 수', '벤처기업 전국 비중(%)', '혁신형 중소기업 수', '혁신형 중소기업 전국 비중(%)', '창업보육 입주기업 수(광주·전남은 전남광주 통합 한 줄)', '전국사업체조사 사업체 수(' + D.meta.est.year + ')', '1천 개 사업체당 벤처기업', '1천 개 사업체당 혁신형 중소기업'], function () {
      return KK().map(function (k) { return [k, VV.by[k].n, pc(VV.by[k].n, VV.n).toFixed(2), I.by[k].n, pc(I.by[k].n, I.n).toFixed(2), bk(k) === JG ? '' : B.by[k].n, est(k), per1k(VV.by[k].n, k).toFixed(2), per1k(I.by[k].n, k).toFixed(2)]; })
        .concat([['전남광주(통합)', '', '', '', '', B.by[JG].n, est(JG), '', ''], ['전국', VV.n, '100.00', I.n, '100.00', B.n, est('전국'), per1k(VV.n, '전국').toFixed(2), per1k(I.n, '전국').toFixed(2)]]);
    });
    src(c1, SRC('venture') + '; ' + SRC('innobiz').replace('자료: ', '') + '; ' + SRC('bi_tenant').replace('자료: ', '') + '. 1천 개 사업체당 = 기업 수 ÷ 사업체 수 × 1,000(' + EST_SRC() + '). 창업보육 자료는 광주·전남이 전남광주통합특별시 한 지역으로 되어 있습니다.');
    rep(c1, 'venture');
    if (isR) read(c1, ratioLines(rows.map(function (r) { return { name: r.label, v: r.v }; }), k0, '1천 개 사업체당 ' + (st.ov === 'vr' ? '벤처기업' : '혁신형 중소기업') + ' 수', natR).concat(['계산: 각 시도 ' + (st.ov === 'vr' ? '벤처기업' : '혁신형 중소기업') + ' 수 ÷ ' + D.meta.est.year + '년 전국사업체조사 사업체 수 × 1,000']));
    else read(c1, sidoCountLines(rows.map(function (r) { return { name: r.label.replace('(통합)', ''), v: r.v }; }), tot, M.filter(function (x) { return x[0] === st.ov; })[0][1], '곳', st.ov === 'b' ? bk(k0) : k0));

    // 2. 고른 시도의 전국 비중: 사업체 비중과 견주기
    (function () {
      var it = function () { return [{ label: '벤처기업', an: vb.n, bn: VV.n }, { label: '혁신형 중소기업', an: ib.n, bn: I.n }, { label: '창업보육 입주기업' + (bk(k0) === JG ? '(전남광주)' : ''), an: bb.n, bn: B.n }]; };
      vItems('종류', [{ k: 'r', name: nm + '의 전국 비중(%)', short: '전국 비중', type: 'rate', unit: '%', d: 1, src: SR('venture') + '·' + SR('innobiz') + '·' + SR('bi_tenant'), at: '최근 기준일', sum: false, rows: vRows(it, function (x) { return x.bn ? x.an / x.bn * 100 : null; }) },
        { k: 'a', name: nm + ' 기업 수(곳)', short: nm + ' 기업 수', type: 'stock', unit: '곳', d: 0, src: SR('venture') + '·' + SR('innobiz') + '·' + SR('bi_tenant'), at: '최근 기준일', sum: false, rows: vRows(it, function (x) { return x.an; }) }]);
    })();
    var c2 = card(cards, nm + '의 전국 비중', '종류마다 ' + jo(nm, '이', '가') + ' 전국에서 차지하는 비중입니다. 점선은 전국 사업체 가운데 ' + nm + ' 비중입니다.');
    var shE = pc(est(k0), est('전국'));
    var r2 = [{ label: '벤처기업', v: pc(vb.n, VV.n), n: vb.n, t: VV.n }, { label: '혁신형 중소기업', v: pc(ib.n, I.n), n: ib.n, t: I.n }, { label: '창업보육 입주기업' + (bk(k0) === JG ? '(전남광주)' : ''), v: pc(bb.n, B.n), n: bb.n, t: B.n, e: bk(k0) === JG ? pc(est(JG), est('전국')) : null }];
    hbars(chartBox(c2), r2.map(function (r) { return { label: r.label, v: r.v, cls: 'm-b', tip: [[nm, fmt(r.n) + '곳'], ['전국', fmt(r.t) + '곳'], ['비중', fmt(r.v, 1) + '%']] }; }), { fmt: function (v) { return fmt(v, 1) + '%'; }, ref: { v: shE, label: '사업체 비중' }, aria: nm + ' 산학연 기업의 전국 비중' });
    plainTable(c2, ['종류', nm, '전국', '비중(%)'], r2.map(function (r) { return [r.label, fmt(r.n), fmt(r.t), fmt(r.v, 1)]; }).concat([['사업체(' + D.meta.est.year + ')', fmt(est(k0)), fmt(est('전국')), fmt(shE, 1)]]));
    csv(c2, nm + '_산학연_전국비중', ['종류', nm, '전국', '비중(%)'], function () { return r2.map(function (r) { return [r.label, r.n, r.t, r.v.toFixed(2)]; }).concat([['전국사업체조사 사업체(' + D.meta.est.year + ')', est(k0), est('전국'), shE.toFixed(2)]]); });
    src(c2, SRC('venture') + '; ' + SR('innobiz') + '; ' + SR('bi_tenant') + '. ' + EST_SRC() + '.');
    rep(c2, 'venture');
    (function () {
      var Lr = [jo(nm, '은', '는') + ' 전국 사업체의 ' + fmt(shE, 1) + '%(' + fmt(est(k0)) + '곳, ' + D.meta.est.year + '년)를 차지'];
      Lr.push('전국 비중은 ' + r2.map(function (r) { return r.label + ' ' + fmt(r.v, 1) + '%'; }).join(', '));
      var up = r2.filter(function (r) { return Math.round(r.v * 10) > Math.round((r.e || shE) * 10); }).map(function (r) { return r.label; }), dn = r2.filter(function (r) { return Math.round(r.v * 10) < Math.round((r.e || shE) * 10); }).map(function (r) { return r.label; });
      if (up.length) Lr.push('사업체 비중보다 높은 것: ' + up.join(', '));
      if (dn.length) Lr.push('사업체 비중보다 낮은 것: ' + dn.join(', '));
      if (bk(k0) === JG) Lr.push('창업보육 입주기업은 전남광주(통합) 값이며, 비교 기준도 광주·전남 사업체 합계(' + fmt(pc(est(JG), est('전국')), 1) + '%)');
      read(c2, Lr);
    })();

    // 3. 연구개발특구 성장(요약)
    var YS3 = P.rows.map(function (r) { return String(r[0]); }); tspec({ ts: YS3, freq: 'Y' });
    if (Q) (function () { // 데이터 고르기: 입주 기관·기업 수(전국 특구 합계) 흐름 — 1년 전 대비·지수
      var w = twin(YS3, 'Y'), ser = function (j) { return function () { return [{ name: '', t: YS3, v: P.rows.map(function (r) { return r[j]; }) }]; }; };
      var mk = function (k, name, short, j) { return { k: k, name: name, short: short, type: 'stock', rule: 'end', unit: '곳', d: 0, src: SR('innopolis'), ser: ser(j) }; };
      vspec({ kind: 'ts', nat: 'Y', u: 'Y', win: [YS3[w[0]], YS3[w[1]]], span: Q.span(YS3[w[0]], YS3[w[1]]), reg: '00', regName: '전국(특구 합계)', regs: [['00', '전국(특구 합계)']], m: 'org', g: 'line', t: 'raw',
        ms: [mk('org', '연구개발특구 입주 기관 수(곳)', '입주 기관', 1), mk('firm', '연구개발특구 입주 기업 수(곳)', '입주 기업', 2)] });
    })();
    var c3 = card(cards, '연구개발특구 입주 기관·기업', P.rows[0][0] + '~' + lastP[0] + '년 연구개발특구 통계조사 총괄표입니다. 자세한 항목은 ‘연구개발특구·출연연’ 화면에 있습니다.');
    legend(c3, [['입주 기관', 'line ec-lg-b'], ['기업', 'line ec-lg-a']]);
    var w3 = twin(YS3, 'Y'), PR3 = P.rows.slice(w3[0], w3[1] + 1), yrs = PR3.map(function (r) { return r[0]; }); // 고른 기간
    ylines(chartBox(c3), yrs, [{ name: '입주 기관', v: PR3.map(function (r) { return r[1]; }), cls: 'b' }, { name: '기업', v: PR3.map(function (r) { return r[2]; }), cls: 'a' }], { u: '곳', aria: '연구개발특구 입주 기관과 기업 수' });
    tableView(c3, ['연도', '입주 기관(곳)', '기업(곳)'], PR3.slice().reverse().map(function (r) { return [r[0] + '년', fmt(r[1]), fmt(r[2])]; }));
    csv(c3, '연구개발특구_입주기관_기업수', ['연도', P.cols[1], P.cols[2]], P.rows.map(function (r) { return [r[0], r[1], r[2]]; }));
    src(c3, SRC('innopolis'));
    rep(c3, 'innopolis');
    read(c3, growLines(PR3, 1, '연구개발특구 입주 기관', '곳').concat(growLines(PR3, 2, '입주 기업', '곳').slice(0, 1)));

    // 4. 자료 범위(표)
    var c4 = card(cards, '자료 기준일과 범위', '이 화면에 쓴 공공데이터 파일입니다. 기관이 공개한 값을 그대로 셉니다.', true);
    var keys = ['venture', 'innobiz', 'bi_tenant', 'labco', 'innopolis', 'nst_staff', 'uni_tenant'];
    var hd = ['자료', '기관', '기준일', '행 수', '법인 표기 없는 기업(이름·주소 비공개)'];
    var tr4 = keys.map(function (k) { var s = D.meta.src[k]; return ['「' + s.stat + '」', s.org, dt(s.date) + (k === 'uni_tenant' ? ' 공개(2019~2023년)' : k === 'innopolis' ? '(2005~2024년)' : ''), fmt(s.rows), s.blanked ? fmt(s.blanked) + '곳' : '–']; });
    var w4 = el('div', 'mini-wrap'), t4 = el('table', 'mini sh-src-t'), th4 = el('thead'), h4r = el('tr');
    hd.forEach(function (x, i) { var e = el('th', i >= 3 ? 'num' : null, x); e.scope = 'col'; h4r.appendChild(e); }); th4.appendChild(h4r); t4.appendChild(th4);
    var tb4 = el('tbody'); tr4.forEach(function (r, i) { var tr = el('tr'); r.forEach(function (x, j) { var td = el('td', j >= 3 ? 'num' : null); if (j === 0) { var a = el('a', null, x); a.href = D.meta.src[keys[i]].url; a.target = '_blank'; a.rel = 'noopener'; td.appendChild(a); } else td.textContent = x; tr.appendChild(td); }); tb4.appendChild(tr); });
    t4.appendChild(tb4); w4.appendChild(t4); c4.appendChild(w4);
    csv(c4, '산학연_자료_기준일', ['자료', '기관', '기준일', '행 수', '법인 표기 없는 기업 수(이름·주소 비공개)', '공공데이터포털 주소'], keys.map(function (k) { var s = D.meta.src[k]; return [s.stat, s.org, s.date, s.rows, s.blanked, s.url]; }));
    src(c4, '자료: 공공데이터포털(data.go.kr) 파일데이터, ' + dt(D.meta.fetched) + ' 받음. 대표자·사업자등록번호 칸은 받을 때 지웠고, 이름에 법인 표기가 없는 기업(개인사업자 등)은 이름·주소를 싣지 않고 수만 셉니다.');

    reportBtn(body, '산학연 정보 한눈에(' + nm + ')', '공공데이터포털 산학연 파일데이터, 고른 시도 ' + nm, lines, SR('venture') + ', ' + SR('innobiz') + ', ' + SR('bi_tenant') + ', ' + SR('labco') + ', ' + SR('innopolis'),
      [{ h: '17개 시도 산학연 기업 수', head: ['시도', '벤처기업', '비중(%)', '혁신형', '비중(%)', '1천 개 사업체당 벤처', '1천 개 사업체당 혁신형'], widths: [1.4, 1.5, 1.2, 1.5, 1.2, 1.9, 1.9], rows: trows.map(function (r) { return [r[0], r[1], r[2], r[3], r[4], r[6], r[7]]; }), src: SR('venture') + ', ' + SR('innobiz') + ', ' + D.meta.est.stat }]);
  }
  function growLines(rows, ci, name, u, d) { // 연도 표 한 칸: 처음·끝·배수·연평균·최근 1년·가장 많이 늘어난 해
    var pts = rows.filter(function (r) { return r[ci] != null; }), L = [];
    if (pts.length < 2) return L;
    var a = pts[0], b = pts[pts.length - 1], n = b[0] - a[0], cagr = (Math.pow(b[ci] / a[ci], 1 / n) - 1) * 100;
    var rr = a[ci] > 0 ? b[ci] / a[ci] : null, one = n === 1, ca = '연평균 ' + fmt(Math.abs(cagr), 1) + '%', B = RO(fmt(b[ci], d) + u + '**');
    // 배수는 1.5배 이상·3분의 2 이하로 크게 바뀐 때만 적는다(1.0배 같은 표현 피하기). 두 해 사이 한 번 바뀐 것이면 연평균 대신 증감률
    var tail = b[ci] === a[ci] ? B + ' 같음' : !rr ? fmt(b[ci], d) + u + '**'
      : (rr >= 1.5 || rr <= 2 / 3) ? B + ' ' + bae(rr) + (one ? '' : '(' + ca + ' ' + (cagr >= 0 ? '증가' : '감소') + ')')
      : B + ' ' + fmt(Math.abs(b[ci] - a[ci]), d) + u + ' ' + (b[ci] > a[ci] ? '증가' : '감소') + '(' + (one ? fmt(Math.abs((rr - 1) * 100), 1) + '%' : ca) + ')';
    L.push(jo(name, '은', '는') + ' ' + a[0] + '년 ' + fmt(a[ci], d) + u + '에서 ' + b[0] + '년 **' + tail);
    var p = pts[pts.length - 2];
    if (pts.length > 2 && p[0] === b[0] - 1 && p[ci]) L.push('최근 1년(' + p[0] + '→' + b[0] + '년) ' + (b[ci] === p[ci] ? '변화 없음' : fmt(Math.abs((b[ci] / p[ci] - 1) * 100), 1) + '% ' + (b[ci] >= p[ci] ? '증가' : '감소') + '(' + sg(b[ci] - p[ci], d) + u + ')'));
    var best = null; for (var i = 1; i < pts.length; i++) { if (pts[i][0] !== pts[i - 1][0] + 1) continue; var g = pts[i][ci] - pts[i - 1][ci]; if (!best || g > best.g) best = { y: pts[i][0], g: g }; }
    if (pts.length > 2 && best && best.g > 0) L.push('한 해 사이 가장 많이 늘어난 해는 ' + best.y + '년(' + sg(best.g, d) + u + ')');
    var mx = pts.reduce(function (m, r) { return r[ci] > m[ci] ? r : m; }, pts[0]);
    if (mx !== b) L.push('가장 많았던 해는 ' + mx[0] + '년(' + fmt(mx[ci], d) + u + ')');
    return L;
  }
  function reportBtn(body, title, sub, lines, leadSrc, tables) {
    if (!(window.GBX && GBX.reportButton)) return;
    GBX.reportButton(body, '이 화면을 보고서로 저장(한글, 그래프·해설 포함)', function () {
      return GBX.pageReport({ title: title, sub: sub, root: body, lead: [{ h: '요약', lines: lines, src: leadSrc }], tables: tables || [], figH: '그래프와 해설' });
    });
  }

  /* ═════════ 1. 벤처기업 ═════════ */
  function ventureView(body) {
    var VV = D.venture, k0 = st.reg, nm = k0, b = VV.by[k0], S0 = D.meta.src.venture;
    var order = KK().slice().sort(function (a, c) { return VV.by[c].n - VV.by[a].n; }), rank = order.indexOf(k0) + 1;
    var newN = VV.nr.filter(function (x) { return x[0] === '신규'; })[0][1];
    var lines = [
      dt(S0.date) + ' 기준 벤처기업은 전국 **' + fmt(VV.n) + '곳**, 이 가운데 이름에 법인 표기가 있는 기업은 ' + fmt(VV.corp) + '곳(' + fmt(pc(VV.corp, VV.n), 1) + '%)',
      jo(nm, '은', '는') + ' ' + fmt(b.n) + '곳으로 전국의 ' + fmt(pc(b.n, VV.n), 1) + '%, 17개 시도 가운데 ' + rank + '위',
      '확인 유형은 ' + VV.types.map(function (x) { return x[0] + ' ' + fmt(pc(x[1], VV.n), 1) + '%'; }).join(', '),
      '신규 확인 ' + fmt(newN) + '곳(' + fmt(pc(newN, VV.n), 1) + '%), 재확인 ' + fmt(VV.n - newN) + '곳(' + fmt(pc(VV.n - newN, VV.n), 1) + '%)'
    ];
    var grid = hero(body, '벤처기업 · ' + SR('venture') + ' ' + dt(S0.date) + ' 기준', '벤처기업 확인을 받은 기업의 지역·업종 분포', lines);
    kpi(grid, { label: '전국 벤처기업', when: dt(S0.date), value: fmt(VV.n), unit: '곳', d: '법인 ' + fmt(VV.corp) + '곳 · 법인 표기 없음 ' + fmt(VV.n - VV.corp) + '곳', s: '유효한 벤처기업 확인서 기준' });
    kpi(grid, { label: nm + ' 벤처기업', when: '17개 시도 중 ' + rank + '위', value: fmt(b.n), unit: '곳', d: '전국의 ' + fmt(pc(b.n, VV.n), 1) + '%', s: '법인 ' + fmt(b.corp) + '곳' });
    kpi(grid, { label: '1천 개 사업체당', when: nm + ' · 전국', value: fmt(per1k(b.n, k0), 1), unit: '곳', d: '전국 ' + fmt(per1k(VV.n, '전국'), 1) + '곳', s: D.meta.est.year + '년 사업체 수 기준' });
    var tp = Object.keys(b.type).map(function (t) { return [t, b.type[t]]; }).sort(function (x, y) { return y[1] - x[1]; })[0];
    kpi(grid, { label: nm + ' 주된 확인 유형', when: '', value: tp[0], unit: '', d: fmt(tp[1]) + '곳 · ' + fmt(pc(tp[1], b.n), 1) + '%', s: '전국 ' + fmt(pc(VV.types[0][1], VV.n), 1) + '%(' + VV.types[0][0] + ')' });
    kpi(grid, { label: nm + ' 신규 확인', when: '', value: fmt(b.nr['신규'] || 0), unit: '곳', d: nm + ' 벤처기업의 ' + fmt(pc(b.nr['신규'] || 0, b.n), 1) + '%', s: '전국 ' + fmt(pc(newN, VV.n), 1) + '%' });
    kpi(grid, { label: '업종(제11차 세세분류)', when: '전국', value: fmt(VV.ind.length), unit: '개', d: nm + ' ' + fmt(VV.ind.filter(function (x) { return x.r[k0]; }).length) + '개 업종', s: '원자료 업종명 기준' });
    regBar(body);
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);

    // 1. 시도
    vspec(xs17(k0, [mCnt('n', '벤처기업 수(곳)', '벤처기업', 'venture', VV.n, function () { return KK().map(function (k) { return { k: k, name: k, v: VV.by[k].n }; }); }),
      mR1k('r', '1천 개 사업체당 벤처기업(곳)', '1천 개 사업체당', 'venture', function () { return KK().map(function (k) { return { k: k, name: k, v: per1k(VV.by[k].n, k) }; }); }),
      mCnt('corp', '법인 표기 벤처기업 수(곳)', '법인', 'venture', VV.corp, function () { return KK().map(function (k) { return { k: k, name: k, v: VV.by[k].corp }; }); }),
      mCnt('new', '신규 확인 벤처기업 수(곳)', '신규 확인', 'venture', sum(KK().map(function (k) { return VV.by[k].nr['신규'] || 0; })), function () { return KK().map(function (k) { return { k: k, name: k, v: VV.by[k].nr['신규'] || 0 }; }); }),
      mCnt('re', '재확인 벤처기업 수(곳)', '재확인', 'venture', sum(KK().map(function (k) { return VV.by[k].nr['재확인'] || 0; })), function () { return KK().map(function (k) { return { k: k, name: k, v: VV.by[k].nr['재확인'] || 0 }; }); })]
      .concat(VV.types.map(function (t, j) { return mCnt('t' + j, '벤처확인 유형: ' + t[0] + '(곳)', t[0], 'venture', t[1], function () { return KK().map(function (k) { return { k: k, name: k, v: VV.by[k].type[t[0]] || 0 }; }); }); })), st.vr));
    var c1 = card(cards, '17개 시도 벤처기업', '‘1천 개 사업체당’은 지역 경제 규모를 고려한 집적도입니다.', true);
    chips(c1, [['n', '기업 수'], ['r', '1천 개 사업체당']], st.vr, function (v) { st.vr = v; redraw(); }, '지표');
    var R1 = KK().map(function (k) { return { label: k, v: st.vr === 'n' ? VV.by[k].n : per1k(VV.by[k].n, k), hi: k === k0, tip: [['벤처기업', fmt(VV.by[k].n) + '곳'], ['전국 비중', fmt(pc(VV.by[k].n, VV.n), 1) + '%'], ['1천 개 사업체당', fmt(per1k(VV.by[k].n, k), 1) + '곳']] }; }).sort(function (a, c) { return c.v - a.v; });
    hbars(chartBox(c1), R1, { fmt: function (v) { return fmt(v, st.vr === 'n' ? 0 : 1) + '곳'; }, ref: st.vr === 'r' ? { v: per1k(VV.n, '전국'), label: '전국' } : null, aria: '시도별 벤처기업' });
    var TY = VV.types.map(function (x) { return x[0]; });
    tableView(c1, ['시도', '벤처기업', '비중(%)', '1천 개 사업체당', '법인', '신규', '재확인'], KK().map(function (k) { var x = VV.by[k]; return [k, fmt(x.n), fmt(pc(x.n, VV.n), 1), fmt(per1k(x.n, k), 1), fmt(x.corp), fmt(x.nr['신규'] || 0), fmt(x.nr['재확인'] || 0)]; }));
    csv(c1, '벤처기업_시도별', ['시도', '벤처기업 수', '전국 비중(%)', '법인 표기 기업', '법인 표기 없는 기업'].concat(TY, ['신규', '재확인', '전국사업체조사 사업체 수(' + D.meta.est.year + ')', '1천 개 사업체당 벤처기업']), function () {
      return KK().concat(['전국']).map(function (k) { var x = k === '전국' ? null : VV.by[k], n = x ? x.n : VV.n, corp = x ? x.corp : VV.corp; return [k, n, pc(n, VV.n).toFixed(2), corp, n - corp].concat(TY.map(function (t) { return x ? (x.type[t] || 0) : VV.types.filter(function (y) { return y[0] === t; })[0][1]; }), [x ? x.nr['신규'] || 0 : newN, x ? x.nr['재확인'] || 0 : VV.n - newN, est(k), per1k(n, k).toFixed(2)]); });
    });
    src(c1, SRC('venture', st.vr === 'r' ? '1천 개 사업체당 = 벤처기업 수 ÷ 사업체 수 × 1,000(' + EST_SRC() + ')' : ''));
    rep(c1, 'venture');
    read(c1, st.vr === 'n' ? sidoCountLines(R1.map(function (r) { return { name: r.label, v: r.v }; }), VV.n, '벤처기업 수', '곳', k0) : ratioLines(R1.map(function (r) { return { name: r.label, v: r.v }; }), k0, '1천 개 사업체당 벤처기업 수', per1k(VV.n, '전국')));

    // 2. 시군구
    var c2 = card(cards, '시군구 벤처기업 순위', '주소가 공개된 법인 ' + fmt(VV.sgg_n) + '곳 기준입니다(법인 표기가 없는 ' + fmt(VV.n - VV.sgg_n) + '곳은 주소를 싣지 않아 빠짐).', true);
    chips(c2, [['nat', '전국 상위 30곳'], ['reg', nm + ' 시군구 전체']], st.vg, function (v) { st.vg = v; redraw(); }, '범위');
    var SG = VV.sgg.map(function (x) { return { id: x[0], k: x[1], name: x[1] === '세종' ? '세종' : x[1] + ' ' + x[2], v: x[3] }; });
    var mine = SG.filter(function (x) { return x.k === k0; }), show2 = st.vg === 'nat' ? SG.slice(0, 30) : mine;
    hbars(chartBox(c2), show2.map(function (x) { return { label: x.name, v: x.v, hi: x.k === k0, tip: [['벤처기업(법인)', fmt(x.v) + '곳'], ['전국 법인 중', fmt(pc(x.v, VV.sgg_n), 1) + '%']] }; }), { fmt: function (v) { return fmt(v) + '곳'; }, name: '벤처기업(법인)', aria: '시군구별 벤처기업' });
    tableView(c2, ['시군구', '벤처기업(법인)', '전국 비중(%)', '시도 안 비중(%)'], (st.vg === 'nat' ? SG.slice(0, 30) : mine).map(function (x) { var t = VV.by[x.k].corp; return [x.name, fmt(x.v), fmt(pc(x.v, VV.sgg_n), 1), fmt(pc(x.v, t), 1)]; }));
    csv(c2, '벤처기업_시군구별_법인', ['시도', '시군구 코드', '시군구', '벤처기업(법인) 수', '전국 법인 중 비중(%)', '시도 법인 중 비중(%)'], function () { return VV.sgg.map(function (x) { return [x[1], x[0], x[2], x[3], pc(x[3], VV.sgg_n).toFixed(2), pc(x[3], VV.by[x[1]].corp).toFixed(2)]; }); });
    src(c2, SRC('venture', '시군구는 원자료 주소의 시군구(인천 남구는 2018년 이름이 바뀐 미추홀구로, 세종은 시 전체로 셈)'));
    rep(c2, 'venture', '주소가 공개된 법인만 집계');
    (function () {
      var Lr = [], t10 = sum(SG.slice(0, 10).map(function (x) { return x.v; }));
      Lr.push('전국 시군구 상위는 ' + SG.slice(0, 3).map(function (x) { return x.name + '(' + fmt(x.v) + '곳, ' + fmt(pc(x.v, VV.sgg_n), 1) + '%)'; }).join(', '));
      Lr.push('상위 10개 시군구가 법인 벤처기업의 ' + fmt(pc(t10, VV.sgg_n), 1) + '%를 차지(' + fmt(SG.length) + '개 시군구에 분포)');
      if (k0 === '세종' && mine.length) Lr.push('세종은 시군구로 나뉘지 않아 시 전체 한 곳으로 셈: ' + fmt(mine[0].v) + '곳, 전국 시군구 가운데 ' + (SG.indexOf(mine[0]) + 1) + '위');
      else if (mine.length) {
        var tc = VV.by[k0].corp;
        Lr.push(nm + ' 안에서는 ' + mine.slice(0, 3).map(function (x) { return x.name.replace(nm + ' ', '') + '(' + fmt(x.v) + '곳, ' + fmt(pc(x.v, tc), 1) + '%)'; }).join(', ') + ' 순');
        if (mine.length > 3) Lr.push(nm + ' 상위 3개 시군구가 ' + nm + ' 법인 벤처기업의 ' + fmt(pc(sum(mine.slice(0, 3).map(function (x) { return x.v; })), tc), 1) + '%(' + mine.length + '개 시군구에 분포)');
        var best = SG.indexOf(mine[0]) + 1; Lr.push(nm + ' 1위 ' + mine[0].name.replace(nm + ' ', '') + '의 전국 순위는 벤처기업(법인)이 있는 ' + fmt(SG.length) + '개 시군구 가운데 ' + best + '위');
      }
      read(c2, Lr);
    })();

    // 3. 확인 유형과 업종 대분류(기보): 한 카드에 나란히
    (function () {
      var at = dt(D.meta.src.venture.date), sr = SR('venture');
      var gi = function (key, list) { return function () { return list.map(function (x) { return { label: x[0], an: b[key][x[0]] || 0, bn: x[1] }; }); }; }, ti = gi('type', VV.types), gg = gi('gb', VV.gb);
      vItems('항목', [{ k: 'ta', name: '확인 유형: ' + nm + ' 기업 수(곳)', short: '확인 유형(' + nm + ')', type: 'stock', unit: '곳', d: 0, src: sr, at: at, total: b.n, rows: vRows(ti, function (x) { return x.an; }) },
        { k: 'tb', name: '확인 유형: 전국 기업 수(곳)', short: '확인 유형(전국)', type: 'stock', unit: '곳', d: 0, src: sr, at: at, total: VV.n, rows: vRows(ti, function (x) { return x.bn; }) },
        { k: 'ga', name: '업종 대분류(기보): ' + nm + ' 기업 수(곳)', short: '업종 대분류(' + nm + ')', type: 'stock', unit: '곳', d: 0, src: sr, at: at, total: b.n, rows: vRows(gg, function (x) { return x.an; }) },
        { k: 'gb', name: '업종 대분류(기보): 전국 기업 수(곳)', short: '업종 대분류(전국)', type: 'stock', unit: '곳', d: 0, src: sr, at: at, total: VV.n, rows: vRows(gg, function (x) { return x.bn; }) }]);
    })();
    var cz = card(cards, nm + ' 벤처기업 구성: 확인 유형과 업종 대분류', '원자료의 ‘벤처확인유형’ 4가지와 ‘업종분류(기보)’(기술보증기금 분류) 7가지입니다. 주황은 ' + nm + ', 파랑은 전국입니다.', true);
    legend(cz, [[nm, 'a'], ['전국', 'b']]);
    var fxz = el('div', 'ec-fx sh-pair'); cz.appendChild(fxz);
    var ZR = {};
    [['type', '벤처확인 유형', VV.types], ['gb', '업종 대분류(기보)', VV.gb]].forEach(function (z) {
      var rows = z[2].map(function (x) { var an = b[z[0]][x[0]] || 0; return { label: x[0], a: pc(an, b.n), b: pc(x[1], VV.n), an: an, bn: x[1] }; });
      ZR[z[0]] = rows;
      var bx = el('div', 'ec-fx-i'), hd = el('div', 'ec-fx-h'); hd.appendChild(el('b', null, z[1])); bx.appendChild(hd);
      var cb = el('div', 'chart'); bx.appendChild(cb); fxz.appendChild(bx);
      dbars(cb, rows, { a: nm, b: '전국', u: '곳', aria: nm + ' ' + z[1] + ' 구성' });
    });
    tableView(cz, ['항목', nm + '(곳)', nm + '(%)', '전국(곳)', '전국(%)', '구분'], ZR.type.map(function (r) { return [r.label, fmt(r.an), fmt(r.a, 1), fmt(r.bn), fmt(r.b, 1), '확인 유형']; }).concat(ZR.gb.map(function (r) { return [r.label, fmt(r.an), fmt(r.a, 1), fmt(r.bn), fmt(r.b, 1), '업종(기보)']; })));
    csv(cz, '벤처기업_확인유형_업종기보_시도별', ['시도'].concat(VV.types.map(function (x) { return '확인 유형: ' + x[0]; }), VV.gb.map(function (x) { return '업종(기보): ' + x[0]; }), ['합계']), function () {
      return KK().map(function (k) { return [k].concat(VV.types.map(function (x) { return VV.by[k].type[x[0]] || 0; }), VV.gb.map(function (x) { return VV.by[k].gb[x[0]] || 0; }), [VV.by[k].n]); })
        .concat([['전국'].concat(VV.types.map(function (x) { return x[1]; }), VV.gb.map(function (x) { return x[1]; }), [VV.n])]);
    });
    src(cz, SRC('venture'));
    rep(cz, 'venture');
    (function () { var a = compLines(ZR.type, b.n, VV.n, nm, '벤처확인 유형', '곳'), g = compLines(ZR.gb, b.n, VV.n, nm, '업종 대분류(기보)', '곳'); read(cz, a.concat([g[0]], g.slice(2))); })();

    // 5. 업종(제11차 한국표준산업분류)
    var c5 = card(cards, '벤처기업 업종(한국표준산업분류)', '원자료의 ‘업종명(11차)’을 분류 단계별로 묶었습니다. 세세분류는 원자료 업종명 그대로입니다.', true);
    var ctl5 = el('div', 'sh-ctl'); c5.appendChild(ctl5);
    chips(ctl5, [['1', '대분류'], ['3', '중분류'], ['6', '세세분류']], st.vl, function (v) { st.vl = v; st.vn = 20; redraw(); }, '분류 단계');
    chips(ctl5, [['reg', nm], ['nat', '전국']], st.vi, function (v) { st.vi = v; st.vn = 20; redraw(); }, '범위');
    var lev = st.vl, scope = st.vi === 'reg' ? k0 : null, tot5 = scope ? b.n : VV.n, agg = {};
    VV.ind.forEach(function (it) {
      var key = lev === '6' ? it.nm : it.c ? it.c.slice(0, +lev) : '', label = lev === '6' ? it.nm : key ? VV.ks[key].replace(/\(\d+~?\d*\)$/, '') : '분류표에 없는 업종명';
      var a = agg[key] || (agg[key] = { key: key, label: label, n: 0, nat: 0, code: lev === '6' ? it.c : key, kids: 0 });
      a.n += scope ? (it.r[scope] || 0) : it.n; a.nat += it.n; a.kids++;
    });
    var A5 = Object.keys(agg).map(function (x) { return agg[x]; }).filter(function (a) { return a.n > 0; }).sort(function (x, y) { return y.n - x.n || (x.label < y.label ? -1 : 1); });
    var shown = A5.slice(0, st.vn);
    hbars(chartBox(c5), shown.map(function (a) { return { label: a.label, v: a.n, cls: 'm-b', tip: [[scope ? nm : '전국', fmt(a.n) + '곳 · ' + fmt(pc(a.n, tot5), 1) + '%']].concat(scope ? [['전국', fmt(a.nat) + '곳']] : []).concat(a.code ? [['업종코드', a.code]] : []) }; }), { fmt: function (v) { return fmt(v) + '곳'; }, aria: '업종별 벤처기업' });
    if (A5.length > shown.length || st.vn > 20) {
      var mb = el('div', 'sh-more');
      if (A5.length > shown.length) { var b1 = el('button', 'tbl-more', '더보기(다음 ' + Math.min(30, A5.length - shown.length) + '개)'); b1.type = 'button'; b1.addEventListener('click', function () { st.vn += 30; redraw(); }); mb.appendChild(b1); var b2 = el('button', 'tbl-more', '전체 ' + fmt(A5.length) + '개 보기'); b2.type = 'button'; b2.addEventListener('click', function () { st.vn = 1e9; redraw(); }); mb.appendChild(b2); }
      if (st.vn > 20) { var b3 = el('button', 'tbl-more', '처음처럼 20개만'); b3.type = 'button'; b3.addEventListener('click', function () { st.vn = 20; redraw(); }); mb.appendChild(b3); }
      c5.appendChild(mb);
    }
    tableView(c5, ['업종', '업종코드', (scope ? nm : '전국') + '(곳)', '비중(%)'].concat(scope ? ['전국(곳)'] : []), A5.map(function (a) { return [a.label, a.code || '–', fmt(a.n), fmt(pc(a.n, tot5), 1)].concat(scope ? [fmt(a.nat)] : []); }), '표로 보기(' + fmt(A5.length) + '개 전체)');
    csv(c5, '벤처기업_업종_세세분류_시도별', ['업종명(11차, 원자료)', '업종코드(제11차 한국표준산업분류)', '대분류', '중분류', '전국'].concat(KK()), function () { return VV.ind.map(function (it) { return [it.nm, it.c, it.c ? VV.ks[it.c[0]] : '', it.c ? VV.ks[it.c.slice(0, 3)] : '', it.n].concat(KK().map(function (k) { return it.r[k] || 0; })); }); });
    src(c5, SRC('venture', '업종코드는 원자료 업종명과 제11차 한국표준산업분류 이름이 한 곳에만 맞을 때 붙였습니다(맞지 않는 업종명 ' + fmt(VV.ind.filter(function (x) { return !x.c; }).length) + '개, ' + fmt(VV.unmatched) + '곳은 이름 그대로).'));
    rep(c5, 'venture');
    (function () {
      var Lr = [], lvN = { '1': '대분류', '3': '중분류', '6': '세세분류' }[lev], who = scope ? nm : '전국';
      Lr.push(who + ' 벤처기업 업종(' + lvN + ') 상위는 ' + A5.slice(0, 3).map(function (a) { return a.label + '(' + fmt(a.n) + '곳, ' + fmt(pc(a.n, tot5), 1) + '%)'; }).join(', '));
      if (A5.length > 10) Lr.push('상위 10개 업종이 ' + fmt(pc(sum(A5.slice(0, 10).map(function (a) { return a.n; })), tot5), 1) + '%를 차지(' + who + ' 업종 ' + fmt(A5.length) + '개)');
      if (scope) {
        var lq = A5.filter(function (a) { return a.n >= 10; }).map(function (a) { return { l: a.label, r: pc(a.n, b.n) / pc(a.nat, VV.n), n: a.n }; }).sort(function (x, y) { return y.r - x.r; });
        if (lq.length) Lr.push('10곳 이상 업종 가운데 전국 대비 비중이 가장 높은 것은 ' + lq[0].l + '(' + nm + ' 비중이 전국의 ' + fmt(lq[0].r, 1) + '배)');
      }
      read(c5, Lr);
    })();

    // 6. 확인 시작 시기
    var YMa = Object.keys(VV.start).sort(), K6 = YMa.map(function (m) { return m.slice(0, 4) + m.slice(5, 7); });
    tspec({ ts: K6, freq: 'M', rules: [['기업 수', 'sum']] });
    if (Q) (function () {
      var w = twin(K6, 'M'), sv2 = function (r, t) { return { t: K6, v: YMa.map(function (ym) { var o = VV.start[ym][t]; return r === '00' ? sum(Object.keys(o).map(function (k) { return o[k]; })) : (o[r] || 0); }) }; };
      var mk = function (k, name, short, ts) { return { k: k, name: name, short: short, type: 'flow', rule: 'sum', unit: '곳', d: 0, src: SR('venture') + '(공공데이터포털, ‘벤처유효시작일’ 기준)', multi: ts.length > 1, parts: ts.length > 1, pc: 1e4, pcu: '곳', pcd: 2, ser: function (r) { return ts.map(function (t) { var x = sv2(r, t); return { name: t, t: x.t, v: x.v }; }); } }; };
      vspec({ kind: 'ts', nat: 'M', u: UU(), win: [K6[w[0]], K6[w[1]]], span: Q.pkSpan(K6[w[0]], K6[w[1]], 'M'), reg: st.vt === 'reg' ? k0 : '00', regName: st.vt === 'reg' ? k0 : '전국',
        regs: [['00', '전국']].concat(KK().map(function (k) { return [k, k]; })), nat0: '00', popKey: function (k) { return k === '00' ? '00' : shPop(k); },
        ms: [mk('both', '벤처확인 시작 월별 기업 수(신규·재확인)', '신규·재확인', ['신규', '재확인']), mk('new', '벤처확인 시작 월별 신규 기업 수', '신규', ['신규']), mk('re', '벤처확인 시작 월별 재확인 기업 수', '재확인', ['재확인'])], m: 'both', g: 'bar', t: 'raw' });
    })();
    var c6 = card(cards, '벤처확인 시작 월별 기업 수', '기준일에 유효한 확인서의 시작 달입니다. 유효기간은 모두 시작일부터 3년이라, 시작이 이를수록 유효기간이 먼저 끝납니다.', true);
    chips(c6, [['reg', nm], ['nat', '전국']], st.vt, function (v) { st.vt = v; redraw(); }, '범위');
    legend(c6, [['신규', 'b'], ['재확인', 'a']]);
    var w6 = twin(K6, 'M'), YM = YMa.slice(w6[0], w6[1] + 1), sc6 = st.vt === 'reg' ? k0 : null;
    function sv(ym, t) { var o = VV.start[ym][t]; return sc6 ? (o[sc6] || 0) : sum(Object.keys(o).map(function (k) { return o[k]; })); }
    var sN = YM.map(function (m) { return sv(m, '신규'); }), sR = YM.map(function (m) { return sv(m, '재확인'); });
    var U6 = uBars(c6, YMa, K6, w6, [['신규', function (m) { return sv(m, '신규'); }, 'm-b'], ['재확인', function (m) { return sv(m, '재확인'); }, 'm-a']], '벤처확인 시작 ' + (UU() === 'M' ? '월' : Q.UN[UU()]) + '별 기업 수', '곳');
    if (!U6) vbars(chartBox(c6), YM, [{ name: '신규', v: sN, cls: 'm-b' }, { name: '재확인', v: sR, cls: 'm-a' }], { lab: function (m) { return m.slice(5) === '01' || m === YM[0] ? m.slice(0, 4) : ''; }, tipT: ymL, u: '곳', aria: '벤처확인 시작 월별 기업 수' });
    var byY = {}; YM.forEach(function (m, i) { var y = m.slice(0, 4); byY[y] = byY[y] || [0, 0, []]; byY[y][0] += sN[i]; byY[y][1] += sR[i]; byY[y][2].push(+m.slice(5)); });
    tableView(c6, ['시작 연도', '신규', '재확인', '합계', '달'], Object.keys(byY).sort().map(function (y) { var a = byY[y]; return [y + '년', fmt(a[0]), fmt(a[1]), fmt(a[0] + a[1]), a[2][0] + '~' + a[2][a[2].length - 1] + '월']; }));
    csv(c6, '벤처확인_시작월별_시도별', ['시작 연월', '구분', '전국'].concat(KK()), function () { var out = []; YM.forEach(function (m) { ['신규', '재확인'].forEach(function (t) { var o = VV.start[m][t]; out.push([m, t, sum(Object.keys(o).map(function (k) { return o[k]; }))].concat(KK().map(function (k) { return o[k] || 0; }))); }); }); return out; });
    src(c6, SRC('venture', '‘벤처유효시작일’ 기준'));
    rep(c6, 'venture');
    (function () {
      var who = sc6 ? nm : '전국', tot6 = sum(sN) + sum(sR), Lr = [];
      Lr.push(who + ' 유효 확인서의 시작 시점은 ' + ymL(YM[0]) + '~' + ymL(YM[YM.length - 1]) + '(' + monthsBetween(YM[0], YM[YM.length - 1]) + '개월)');
      Lr.push('시작 연도별로 ' + Object.keys(byY).sort().map(function (y) { var a = byY[y]; return y + '년 ' + fmt(a[0] + a[1]) + '곳' + (a[2].length < 12 ? '(' + a[2][0] + '~' + a[2][a[2].length - 1] + '월)' : ''); }).join(', '));
      var mx = topMonths(YM, YM.map(function (m, i) { return sN[i] + sR[i]; }));
      Lr.push('가장 많은 달은 ' + mx.label + '(' + (mx.n > 1 ? '각 ' : '') + fmt(mx.v) + '곳, ' + fmt(pc(mx.v, tot6), 1) + '%)');
      Lr.push('신규 ' + fmt(sum(sN)) + '곳(' + fmt(pc(sum(sN), tot6), 1) + '%), 재확인 ' + fmt(sum(sR)) + '곳(' + fmt(pc(sum(sR), tot6), 1) + '%)');
      read(c6, U6 ? Q.uread(U6.list, { span: U6.span }).concat(Lr.slice(-1)) : Lr); // 단위로 묶었으면 묶은 값으로(신규·재확인 비중은 그대로)
    })();

    // 7. 명단
    var TYO = [['', '확인 유형 전체']].concat(VV.types.map(function (x) { return [x[0], x[0]]; }));
    listCard(cards, { name: 'venture-' + D.regions.filter(function (r) { return r.k === k0; })[0].id, title: nm + ' 벤처기업 명단(법인)', sub: corpNote(b.corp, b.n - b.corp) + ' 머리글을 누르면 정렬됩니다.',
      head: ['업체명', '확인 유형', '시군구', '업종(제11차)', '주생산품', '유효 시작일', '유효 종료일', '구분'],
      map: function (r) { return [r[1], r[2], r[3], r[5], r[6], r[7], r[8], r[9]]; },
      text: function (r) { return r[1] + ' ' + r[3] + ' ' + r[5] + ' ' + r[6]; },
      lname: '벤처기업(법인)', fcols: ['확인 유형', '시군구'], filter: { label: '확인 유형', opts: TYO, test: function (r, v) { return r[2] === v; } },
      file: nm + '_벤처기업_명단_법인', csvHead: ['연번', '업체명', '벤처확인유형', '시군구', '업종분류(기보)', '업종명(11차)', '주생산품', '벤처유효시작일', '벤처유효종료일', '신규_재확인'],
      src: SRC('venture', '연번은 원자료 순서. 대표자명은 원자료에서 익명 처리되어 싣지 않습니다.') });

    reportBtn(body, nm + ' 벤처기업 현황', SR('venture') + ' ' + dt(S0.date) + ' 기준', lines, SR('venture'),
      [{ h: '17개 시도 벤처기업', head: ['시도', '벤처기업', '비중(%)', '1천 개 사업체당', '신규', '재확인'], widths: [1.5, 1.6, 1.3, 1.8, 1.4, 1.4], rows: order.map(function (k) { var x = VV.by[k]; return [k, fmt(x.n), fmt(pc(x.n, VV.n), 1), fmt(per1k(x.n, k), 1), fmt(x.nr['신규'] || 0), fmt(x.nr['재확인'] || 0)]; }), src: SR('venture') + ', ' + D.meta.est.stat }]);
  }

  /* ═════════ 2. 혁신형 중소기업 ═════════ */
  function innobizView(body) {
    var I = D.innobiz, k0 = st.reg, nm = k0, b = I.by[k0], S0 = D.meta.src.innobiz;
    var order = KK().slice().sort(function (a, c) { return I.by[c].n - I.by[a].n; }), rank = order.indexOf(k0) + 1;
    var mine = I.ind.map(function (x) { return { label: x.nm, an: x.r[k0] || 0, bn: x.n }; });
    var top1 = mine.slice().sort(function (x, y) { return y.an - x.an; })[0];
    var lines = [
      dt(S0.date) + ' 기준 혁신형 중소기업은 전국 **' + fmt(I.n) + '곳**(이름에 법인 표기가 있는 기업 ' + fmt(I.corp) + '곳)',
      jo(nm, '은', '는') + ' ' + fmt(b.n) + '곳으로 전국의 ' + fmt(pc(b.n, I.n), 1) + '%, 17개 시도 가운데 ' + rank + '위',
      '전국 관련업종은 ' + I.ind.slice(0, 3).map(function (x) { return x.nm + ' ' + fmt(pc(x.n, I.n), 1) + '%'; }).join(', ') + ' 순',
      nm + ' 관련업종 1위는 ' + top1.label + '(' + fmt(top1.an) + '곳, ' + fmt(pc(top1.an, b.n), 1) + '%)'
    ];
    var grid = hero(body, '혁신형 중소기업 · ' + SR('innobiz') + ' ' + dt(S0.date) + ' 기준', '기술혁신형(이노비즈)·경영혁신형(메인비즈) 인증 기업', lines);
    kpi(grid, { label: '전국 혁신형 중소기업', when: dt(S0.date), value: fmt(I.n), unit: '곳', d: '법인 ' + fmt(I.corp) + '곳 · 법인 표기 없음 ' + fmt(I.n - I.corp) + '곳', s: '확인서 유효 기업' });
    kpi(grid, { label: nm, when: '17개 시도 중 ' + rank + '위', value: fmt(b.n), unit: '곳', d: '전국의 ' + fmt(pc(b.n, I.n), 1) + '%', s: '법인 ' + fmt(b.corp) + '곳' });
    kpi(grid, { label: '1천 개 사업체당', when: nm + ' · 전국', value: fmt(per1k(b.n, k0), 1), unit: '곳', d: '전국 ' + fmt(per1k(I.n, '전국'), 1) + '곳', s: D.meta.est.year + '년 사업체 수 기준' });
    kpi(grid, { label: nm + ' 관련업종 1위', when: '', value: top1.label, unit: '', d: fmt(top1.an) + '곳 · ' + fmt(pc(top1.an, b.n), 1) + '%', s: '전국 ' + fmt(pc(top1.bn, I.n), 1) + '%' });
    kpi(grid, { label: '전국 관련업종 1위', when: '', value: I.ind[0].nm, unit: '', d: fmt(I.ind[0].n) + '곳 · ' + fmt(pc(I.ind[0].n, I.n), 1) + '%', s: '관련업종 ' + I.ind.length + '가지' });
    var yE = S0.date.slice(0, 4), eN = sum(Object.keys(I.end).filter(function (m) { return m.slice(0, 4) === yE; }).map(function (m) { return I.end[m][k0] || 0; }));
    kpi(grid, { label: yE + '년 안에 유효기간 끝', when: nm, value: fmt(eN), unit: '곳', d: nm + ' 혁신형 중소기업의 ' + fmt(pc(eN, b.n), 1) + '%', s: '확인서 유효기간 종료일 기준' });
    regBar(body);
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);

    if (!(st.ir === 'r' && st.ii)) vspec(xs17(k0, [mCnt('n', '혁신형 중소기업 수(곳)', '전체', 'innobiz', I.n, function () { return KK().map(function (k) { return { k: k, name: k, v: I.by[k].n }; }); }),
      mR1k('r', '1천 개 사업체당 혁신형 중소기업(곳)', '1천 개 사업체당', 'innobiz', function () { return KK().map(function (k) { return { k: k, name: k, v: per1k(I.by[k].n, k) }; }); })]
      .concat(I.ind.map(function (x, j) { return mCnt('i' + j, '관련업종 ' + x.nm + ' 혁신형 중소기업 수(곳)', x.nm, 'innobiz', x.n, function () { return KK().map(function (k) { return { k: k, name: k, v: x.r[k] || 0 }; }); }); })),
      st.ii ? 'i' + I.ind.map(function (x) { return x.nm; }).indexOf(st.ii) : st.ir));
    var c1 = card(cards, '17개 시도 혁신형 중소기업', '관련업종을 고르면 그 업종만 시도별로 비교합니다.', true);
    var ctl = el('div', 'sh-ctl'); c1.appendChild(ctl);
    chips(ctl, [['n', '기업 수'], ['r', '1천 개 사업체당']], st.ir, function (v) { st.ir = v; redraw(); }, '지표');
    var isel = el('select', 'ec-sel'); isel.setAttribute('aria-label', '관련업종 고르기');
    [['', '관련업종 전체']].concat(I.ind.map(function (x) { return [x.nm, x.nm + '(' + fmt(x.n) + '곳)']; })).forEach(function (x) { var o = el('option', null, x[1]); o.value = x[0]; if (x[0] === st.ii) o.selected = true; isel.appendChild(o); });
    isel.addEventListener('change', function () { st.ii = isel.value; redraw(); }); ctl.appendChild(isel);
    var IT = st.ii ? I.ind.filter(function (x) { return x.nm === st.ii; })[0] : null;
    function iv(k) { return IT ? (IT.r[k] || 0) : I.by[k].n; }
    var itot = IT ? IT.n : I.n, what = IT ? st.ii + ' 혁신형 중소기업' : '혁신형 중소기업';
    var R1 = KK().map(function (k) { return { label: k, v: st.ir === 'n' ? iv(k) : per1k(iv(k), k), hi: k === k0, tip: [[what, fmt(iv(k)) + '곳'], ['전국 비중', fmt(pc(iv(k), itot), 1) + '%'], ['1천 개 사업체당', fmt(per1k(iv(k), k), 2) + '곳']] }; }).sort(function (a, c) { return c.v - a.v; });
    var dd = st.ir === 'r' && IT ? 2 : 1;
    hbars(chartBox(c1), R1, { fmt: function (v) { return fmt(v, st.ir === 'n' ? 0 : dd) + '곳'; }, ref: st.ir === 'r' ? { v: per1k(itot, '전국'), label: '전국' } : null, aria: '시도별 ' + what });
    tableView(c1, ['시도', what, '비중(%)', '1천 개 사업체당'], KK().map(function (k) { return [k, fmt(iv(k)), fmt(pc(iv(k), itot), 1), fmt(per1k(iv(k), k), dd)]; }));
    csv(c1, '혁신형중소기업_시도별_관련업종별', ['시도', '합계', '법인 표기 기업', '법인 표기 없는 기업'].concat(I.ind.map(function (x) { return x.nm; }), ['전국사업체조사 사업체 수(' + D.meta.est.year + ')', '1천 개 사업체당']), function () {
      return KK().map(function (k) { var x = I.by[k]; return [k, x.n, x.corp, x.n - x.corp].concat(I.ind.map(function (y) { return y.r[k] || 0; }), [est(k), per1k(x.n, k).toFixed(2)]); }).concat([['전국', I.n, I.corp, I.n - I.corp].concat(I.ind.map(function (y) { return y.n; }), [est('전국'), per1k(I.n, '전국').toFixed(2)])]);
    });
    src(c1, SRC('innobiz', '기관 설명: 기술혁신형(이노비즈)·경영혁신형(메인비즈) 인증 기업 현황. 파일에는 인증 종류를 나누는 칸이 없습니다.' + (st.ir === 'r' ? ' 1천 개 사업체당 = 기업 수 ÷ 사업체 수 × 1,000(' + EST_SRC() + ')' : '')));
    rep(c1, 'innobiz');
    read(c1, st.ir === 'n' ? sidoCountLines(R1.map(function (r) { return { name: r.label, v: r.v }; }), itot, what + ' 수', '곳', k0) : (window.GBR ? GBR.rank({ items: R1.map(function (r) { return { name: r.label, v: r.v }; }), focus: k0, unit: '곳', d: dd, kind: 'amount', what: '1천 개 사업체당 ' + what + ' 수', ref: { name: '전국', v: per1k(itot, '전국') } }) : []));

    vComp('업종', nm, function () { return I.ind.map(function (x) { return { label: x.nm, an: x.r[k0] || 0, bn: x.n }; }); }, b.n, I.n, 'innobiz');
    var c2 = card(cards, nm + ' 관련업종 구성', '원자료의 ‘관련업종’ ' + I.ind.length + '가지입니다. 주황은 ' + nm + ', 파랑은 전국입니다.', true);
    legend(c2, [[nm, 'a'], ['전국', 'b']]);
    var rows2 = I.ind.map(function (x) { var an = x.r[k0] || 0; return { label: x.nm, a: pc(an, b.n), b: pc(x.n, I.n), an: an, bn: x.n }; });
    dbars(chartBox(c2), rows2, { a: nm, b: '전국', u: '곳', aria: nm + ' 관련업종 구성' });
    tableView(c2, ['관련업종', nm + '(곳)', nm + '(%)', '전국(곳)', '전국(%)'], rows2.map(function (r) { return [r.label, fmt(r.an), fmt(r.a, 1), fmt(r.bn), fmt(r.b, 1)]; }));
    csv(c2, nm + '_혁신형중소기업_관련업종', ['관련업종', nm, nm + ' 비중(%)', '전국', '전국 비중(%)'], function () { return rows2.map(function (r) { return [r.label, r.an, r.a.toFixed(2), r.bn, r.b.toFixed(2)]; }); });
    src(c2, SRC('innobiz'));
    rep(c2, 'innobiz');
    read(c2, compLines(rows2, b.n, I.n, nm, '관련업종', '곳'));

    var YMa = Object.keys(I.end).sort(), K3 = YMa.map(function (m) { return m.slice(0, 4) + m.slice(5, 7); });
    tspec({ ts: K3, freq: 'M', rules: [['기업 수', 'sum']] });
    var c3 = card(cards, '확인서 유효기간이 끝나는 달', '기준일에 유효한 확인서가 끝나는 달별 기업 수입니다.', true);
    chips(c3, [['reg', nm], ['nat', '전국']], st.it, function (v) { st.it = v; redraw(); }, '범위');
    var w3 = twin(K3, 'M'), YM = YMa.slice(w3[0], w3[1] + 1), sc = st.it === 'reg' ? k0 : null;
    var evf = function (m) { var o = I.end[m]; return sc ? (o[sc] || 0) : sum(Object.keys(o).map(function (k) { return o[k]; })); }, ev = YM.map(evf);
    var U3 = uBars(c3, YMa, K3, w3, [['유효기간이 끝나는 기업', evf, 'm-b']], '확인서 유효기간 종료 ' + (UU() === 'M' ? '월' : Q.UN[UU()]) + '별 기업 수', '곳');
    if (!U3) vbars(chartBox(c3), YM, [{ name: '유효기간 끝', v: ev, cls: 'm-b' }], { lab: function (m) { return m.slice(5) === '01' || m === YM[0] ? m.slice(0, 4) : ''; }, tipT: ymL, u: '곳', aria: '확인서 유효기간 종료 월별 기업 수' });
    var byY = {}; YM.forEach(function (m, i) { var y = m.slice(0, 4); byY[y] = (byY[y] || 0) + ev[i]; });
    tableView(c3, ['끝나는 해', '기업 수', '비중(%)'], Object.keys(byY).sort().map(function (y) { return [y + '년', fmt(byY[y]), fmt(pc(byY[y], sum(ev)), 1)]; }));
    csv(c3, '혁신형중소기업_유효기간종료월별_시도별', ['종료 연월', '전국'].concat(KK()), function () { return YM.map(function (m) { var o = I.end[m]; return [m, sum(Object.keys(o).map(function (k) { return o[k]; }))].concat(KK().map(function (k) { return o[k] || 0; })); }); });
    src(c3, SRC('innobiz', '‘확인서유효기간종료일’ 기준'));
    rep(c3, 'innobiz');
    (function () {
      var who = sc ? nm : '전국', t = sum(ev), Lr = [];
      Lr.push(who + ' 확인서가 끝나는 시기는 ' + ymL(YM[0]) + '~' + ymL(YM[YM.length - 1]));
      Lr.push('끝나는 해별로 ' + Object.keys(byY).sort().map(function (y) { return y + '년 ' + fmt(byY[y]) + '곳(' + fmt(pc(byY[y], t), 1) + '%)'; }).join(', '));
      var mx = topMonths(YM, ev);
      Lr.push('가장 많은 달은 ' + mx.label + '(' + (mx.n > 1 ? '각 ' : '') + fmt(mx.v) + '곳, ' + fmt(pc(mx.v, t), 1) + '%)');
      read(c3, U3 ? Q.uread(U3.list, { span: U3.span }).concat(Lr.slice(1, 2)) : Lr); // 단위로 묶었으면 묶은 값으로(끝나는 해별 비중은 그대로)
    })();

    listCard(cards, { ph: '기업 이름·관련업종으로 찾기', name: 'innobiz-' + D.regions.filter(function (r) { return r.k === k0; })[0].id, title: nm + ' 혁신형 중소기업 명단(법인)', sub: corpNote(b.corp, b.n - b.corp),
      head: ['업체명', '관련업종', '확인서 유효기간 끝'], map: function (r) { return [r[1], r[2], r[3]]; }, text: function (r) { return r[1] + ' ' + r[2]; },
      lname: '혁신형 중소기업(법인)', fcols: ['관련업종'], filter: { label: '관련업종', opts: [['', '관련업종 전체']].concat(I.ind.map(function (x) { return [x.nm, x.nm]; })), test: function (r, v) { return r[2] === v; } },
      file: nm + '_혁신형중소기업_명단_법인', csvHead: ['연번', '업체명', '관련업종', '확인서유효기간종료일'], src: SRC('innobiz', '대표자·사업자번호는 싣지 않습니다.') });

    reportBtn(body, nm + ' 혁신형 중소기업 현황', SR('innobiz') + ' ' + dt(S0.date) + ' 기준', lines, SR('innobiz'),
      [{ h: '17개 시도 혁신형 중소기업', head: ['시도', '기업 수', '비중(%)', '1천 개 사업체당'], widths: [1.6, 1.6, 1.4, 1.8], rows: order.map(function (k) { return [k, fmt(I.by[k].n), fmt(pc(I.by[k].n, I.n), 1), fmt(per1k(I.by[k].n, k), 1)]; }), src: SR('innobiz') + ', ' + D.meta.est.stat }]);
  }

  /* ═════════ 3. 연구소기업 ═════════ */
  function labView(body) {
    var L = D.labco, k0 = st.reg, nm = k0, S0 = D.meta.src.labco, Z = L.zones;
    var nG = sum(Z.filter(function (z) { return z.kind === '광역'; }).map(function (z) { return z.n; })), nK = L.n - nG;
    var here = Z.filter(function (z) { return z.sido.indexOf(k0) >= 0; }), only = here.filter(function (z) { return z.sido.length === 1; }), part = here.filter(function (z) { return z.sido.length > 1; });
    var Ys = Object.keys(L.years).sort(), y0 = +Ys[0], y1 = +Ys[Ys.length - 1], YY = []; for (var y = y0; y <= y1; y++) YY.push(String(y));
    var since20 = sum(YY.filter(function (x) { return +x >= 2020; }).map(function (x) { var o = L.years[x]; return o ? o['광역'] + o['강소'] : 0; }));
    var lines = [
      dt(S0.date) + ' 기준 운영 중인 연구소기업은 **' + fmt(L.n) + '곳**: 광역 연구개발특구 ' + fmt(nG) + '곳(' + fmt(pc(nG, L.n), 1) + '%), 강소특구 ' + fmt(nK) + '곳(' + fmt(pc(nK, L.n), 1) + '%)',
      '특구별로 ' + Z.slice(0, 3).map(function (z) { return z.z + ' ' + fmt(z.n) + '곳'; }).join(', ') + ' 순',
      '2020년 이후 등록한 기업이 ' + fmt(since20) + '곳(' + fmt(pc(since20, L.n), 1) + '%)',
      only.length || part.length ? nm + ' 소재 특구: ' + here.map(function (z) { return z.z + ' ' + fmt(z.n) + '곳' + (z.sido.length > 1 ? '(' + z.note + ')' : ''); }).join(', ') : jo(nm, '은', '는') + ' 연구개발특구·강소특구가 없는 시도'
    ];
    var grid = hero(body, '연구소기업 · ' + SR('labco') + ' ' + dt(S0.date) + ' 기준', '공공연구기관 기술을 바탕으로 특구 안에 세운 기업', lines);
    kpi(grid, { label: '운영 중인 연구소기업', when: dt(S0.date), value: fmt(L.n), unit: '곳', d: '광역특구 ' + fmt(nG) + ' · 강소특구 ' + fmt(nK), s: Z.length + '개 특구' });
    kpi(grid, { label: '가장 많은 특구', when: '', value: Z[0].z, unit: '', d: fmt(Z[0].n) + '곳 · ' + fmt(pc(Z[0].n, L.n), 1) + '%', s: '광역 연구개발특구' });
    var yb = Ys.slice().sort(function (a, c) { var A = L.years[a], C = L.years[c]; return (C['광역'] + C['강소']) - (A['광역'] + A['강소']) || (a < c ? 1 : -1); })[0];
    kpi(grid, { label: '가장 많이 등록한 해', when: '운영 중 기업 기준', value: yb, unit: '년', d: fmt(L.years[yb]['광역'] + L.years[yb]['강소']) + '곳 등록', s: '등록연도 ' + Ys[0] + '~' + Ys[Ys.length - 1] + '년' });
    if (here.length) kpi(grid, { label: nm + '에 구역이 있는 특구', when: here.length + '곳',  value: fmt(sum(here.map(function (z) { return z.n; }))), unit: '곳', d: here.map(function (z) { return z.z; }).join('·'), s: part.length ? part.map(function (z) { return z.z + '특구는 ' + z.note; }).join(', ') : nm + '에만 있는 특구' });
    else kpi(grid, { label: nm + ' 소재 특구', when: '', value: '없음', unit: '', d: '연구개발특구·강소특구가 없는 시도', s: '원자료 ‘현행특구’ 기준' });
    var Kz0 = Z.filter(function (z) { return z.kind === '강소'; })[0];
    kpi(grid, { label: '가장 많은 강소특구', when: '', value: Kz0.z.replace(/^강소\(|\)$/g, ''), unit: '', d: fmt(Kz0.n) + '곳 · 강소특구의 ' + fmt(pc(Kz0.n, nK), 1) + '%', s: '강소특구 13곳 가운데' });
    kpi(grid, { label: '2020년 이후 등록', when: '운영 중 기업 기준', value: fmt(since20), unit: '곳', d: '전체의 ' + fmt(pc(since20, L.n), 1) + '%', s: dt(S0.date) + '까지' });
    regBar(body, '연구소기업 자료에는 시도가 없어 특구 위치로 나눕니다.');
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);

    vItems('특구', [{ k: 'n', name: '연구소기업 수(곳)', short: '연구소기업 수', type: 'stock', unit: '곳', d: 0, src: SR('labco'), at: dt(D.meta.src.labco.date), total: L.n, rows: vRows(function () { return Z.map(function (z) { return { label: z.z, z: z }; }); }, function (o) { return o.z.n; }) }]);
    var c1 = card(cards, '특구별 연구소기업', '진한 막대는 ' + nm + '에 있는 특구입니다. 광역 연구개발특구 6곳과 강소특구 13곳입니다.', true);
    hbars(chartBox(c1), Z.map(function (z) { return { label: z.z, v: z.n, hi: z.sido.indexOf(k0) >= 0, cls: z.sido.indexOf(k0) >= 0 ? 'ec-hi' : (z.kind === '광역' ? 'm-b' : 'ec-mu'), tip: [['연구소기업', fmt(z.n) + '곳'], ['비중', fmt(pc(z.n, L.n), 1) + '%'], ['종류', z.kind === '광역' ? '연구개발특구' : '강소특구'], ['위치', z.note || z.sido.join('·')]] }; }), { fmt: function (v) { return fmt(v) + '곳'; }, aria: '특구별 연구소기업 수' });
    legend(c1, [['광역 연구개발특구', 'b'], ['강소특구', 'm'], [nm + ' 소재', 'a']]);
    tableView(c1, ['특구', '종류', '연구소기업', '비중(%)', '위치(시도)'], Z.map(function (z) { return [z.z, z.kind === '광역' ? '연구개발특구' : '강소특구', fmt(z.n), fmt(pc(z.n, L.n), 1), z.note || z.sido.join('·')]; }));
    csv(c1, '연구소기업_특구별_등록연도별', ['특구', '종류', '위치(시도)', '연구소기업 수', '비중(%)'].concat(YY), function () { return Z.map(function (z) { return [z.z, z.kind === '광역' ? '연구개발특구' : '강소특구', z.note || z.sido.join('·'), z.n, pc(z.n, L.n).toFixed(2)].concat(YY.map(function (x) { return z.y[x] || 0; })); }); });
    src(c1, SRC('labco', '특구 위치는 지정 구역 기준(광주특구는 광주광역시·전남 장성군 일원, 대구특구는 대구광역시·경북 경산시 일원)'));
    rep(c1, 'labco');
    (function () {
      var Lr = ['특구별 상위는 ' + Z.slice(0, 3).map(function (z) { return z.z + '(' + fmt(z.n) + '곳, ' + fmt(pc(z.n, L.n), 1) + '%)'; }).join(', ')];
      var Kz = Z.filter(function (z) { return z.kind === '강소'; });
      Lr.push('강소특구 ' + Kz.length + '곳 가운데 가장 많은 곳은 ' + Kz[0].z + ' ' + fmt(Kz[0].n) + '곳, 가장 적은 곳은 ' + Kz[Kz.length - 1].z + ' ' + fmt(Kz[Kz.length - 1].n) + '곳');
      Lr.push('광역 연구개발특구 6곳이 ' + fmt(pc(nG, L.n), 1) + '%, 강소특구 13곳이 ' + fmt(pc(nK, L.n), 1) + '%');
      if (here.length) Lr.push(nm + ' 소재 특구는 ' + here.map(function (z) { return z.z + ' ' + fmt(z.n) + '곳'; }).join(', ') + (part.length ? '(' + part.map(function (z) { return z.z + '특구는 ' + z.note; }).join(', ') + ')' : ''));
      else Lr.push(jo(nm, '은', '는') + ' 연구개발특구·강소특구가 없음');
      read(c1, Lr);
    })();

    tspec({ ts: YY, freq: 'Y' });
    (function () { // 데이터 고르기: 등록연도별 연구소기업(광역·강소) — 1년 전 대비·누적·지수
      var Z0 = st.lz ? Z.filter(function (z) { return z.z === st.lz; })[0] : null, rs = YY.map(function (x) { return [x, Z0 ? (Z0.kind === '광역' ? Z0.y[x] || 0 : 0) : (L.years[x] ? L.years[x]['광역'] : 0), Z0 ? (Z0.kind === '강소' ? Z0.y[x] || 0 : 0) : (L.years[x] ? L.years[x]['강소'] : 0)]; });
      var sr = SR('labco') + (st.lz ? '(' + st.lz + ')' : ''), f = { type: 'flow', rule: 'sum' }, wz = twin(YY, 'Y');
      vNatTs(YY, [vNs('both', '등록연도별 연구소기업(곳)', '광역·강소', sr, rs, [['광역 연구개발특구', function (r) { return r[1]; }], ['강소특구', function (r) { return r[2]; }]], f),
        vNs('all', '등록연도별 연구소기업 합계(곳)', '합계', sr, rs, [['합계', function (r) { return r[1] + r[2]; }]], f)], 'both', 'bar', st.lz || '전국', [String(YY[wz[0]]), String(YY[wz[1]])]);
    })();
    var c2 = card(cards, '등록연도별 연구소기업', '지금 운영 중인 연구소기업의 등록연도입니다(등록이 취소된 기업은 원자료에 없음).', true);
    var zsel = el('select', 'ec-sel'); zsel.setAttribute('aria-label', '특구 고르기');
    [['', '모든 특구']].concat(Z.map(function (z) { return [z.z, z.z + '(' + fmt(z.n) + '곳)']; })).forEach(function (x) { var o = el('option', null, x[1]); o.value = x[0]; if (x[0] === st.lz) o.selected = true; zsel.appendChild(o); });
    zsel.addEventListener('change', function () { st.lz = zsel.value; redraw(); });
    var ct = el('div', 'sh-ctl'); ct.appendChild(zsel); c2.appendChild(ct);
    var ZZ = st.lz ? Z.filter(function (z) { return z.z === st.lz; })[0] : null;
    var sG = YY.map(function (x) { return ZZ ? (ZZ.kind === '광역' ? ZZ.y[x] || 0 : 0) : (L.years[x] ? L.years[x]['광역'] : 0); }), sK = YY.map(function (x) { return ZZ ? (ZZ.kind === '강소' ? ZZ.y[x] || 0 : 0) : (L.years[x] ? L.years[x]['강소'] : 0); });
    var wz = twin(YY, 'Y'), YW = YY.slice(wz[0], wz[1] + 1), sGw = sG.slice(wz[0], wz[1] + 1), sKw = sK.slice(wz[0], wz[1] + 1), zFull = wz[0] === 0 && wz[1] === YY.length - 1;
    legend(c2, [['광역 연구개발특구', 'b'], ['강소특구', 'a']]);
    vbars(chartBox(c2), YW, [{ name: '광역 연구개발특구', v: sGw, cls: 'm-b' }, { name: '강소특구', v: sKw, cls: 'm-a' }], { lab: function (x) { return YW.length > 12 && +x % 2 && x !== YW[YW.length - 1] ? '' : x; }, tipT: function (x) { return x + '년'; }, u: '곳', aria: '등록연도별 연구소기업' });
    var acc = 0;
    tableView(c2, ['등록연도', '광역', '강소', '합계', '누적'], YY.map(function (x, i) { acc += sG[i] + sK[i]; return [x + '년', fmt(sG[i]), fmt(sK[i]), fmt(sG[i] + sK[i]), fmt(acc)]; }).reverse());
    csv(c2, '연구소기업_등록연도별', ['등록연도', '광역 연구개발특구', '강소특구', '합계'], function () { return YY.map(function (x) { var o = L.years[x] || { 광역: 0, 강소: 0 }; return [x, o['광역'], o['강소'], o['광역'] + o['강소']]; }); });
    src(c2, SRC('labco', '원자료 ‘등록연도’ 그대로(' + y0 + '~' + y1 + '년, 운영 중인 기업이 없는 해는 0)'));
    rep(c2, 'labco');
    (function () {
      var tt = YY.map(function (x, i) { return { y: x, v: sG[i] + sK[i] }; }), t = sum(tt.map(function (x) { return x.v; })), Lr = [], who = ZZ ? ZZ.z : '전체';
      var top3 = tt.slice().sort(function (a, c) { return c.v - a.v || (a.y < c.y ? 1 : -1); }).slice(0, 3);
      Lr.push(who + ' 연구소기업 ' + fmt(t) + '곳의 등록연도는 ' + top3.map(function (x) { return x.y + '년 ' + fmt(x.v) + '곳'; }).join(', ') + ' 순으로 많음');
      var s20 = sum(tt.filter(function (x) { return +x.y >= 2020; }).map(function (x) { return x.v; }));
      Lr.push('2020년 이후 등록 ' + fmt(s20) + '곳(' + fmt(pc(s20, t), 1) + '%), 2019년 이전 ' + fmt(t - s20) + '곳');
      if (!ZZ) {
        var fk = YY.filter(function (x, i) { return sK[i] > 0; })[0], md = (+S0.date.slice(5, 7)) + '월 ' + (+S0.date.slice(8, 10)) + '일';
        if (fk) Lr.push('현행특구가 강소특구인 기업 가운데 가장 이른 등록연도는 ' + fk + '년(' + fmt(sK[YY.indexOf(fk)]) + '곳)');
        Lr.push(y1 + '년 등록은 ' + fmt(sG[sG.length - 1] + sK[sK.length - 1]) + '곳(' + (+S0.date.slice(0, 4) === y1 ? md : dt(S0.date)) + '까지)');
      }
      if (!zFull && YW.length) { var tw2 = sum(sGw) + sum(sKw), tw3 = YW.map(function (x, i) { return { y: x, v: sGw[i] + sKw[i] }; }).sort(function (a, c) { return c.v - a.v || (a.y < c.y ? 1 : -1); })[0]; Lr.push('고른 기간(' + tlab(YY, 'Y') + ') 등록은 ' + fmt(tw2) + '곳' + (tw3 && tw3.v ? ', 가장 많은 해는 ' + tw3.y + '년(' + fmt(tw3.v) + '곳)' : '')); }
      read(c2, Lr);
    })();

    listCard(cards, { name: 'labco', ph: '기업 이름·특구로 찾기', title: '연구소기업 명단(법인)', sub: '전국 ' + fmt(L.corp) + '곳입니다(이름에 법인 표기가 없는 ' + fmt(L.n - L.corp) + '곳은 수에만 넣음). 특구를 고르거나 이름으로 찾습니다.',
      head: ['기업명', '등록연도', '특구', '종류'], map: function (r) { return [r[1], r[2], r[3], r[4]]; }, text: function (r) { return r[1] + ' ' + r[3]; },
      lname: '연구소기업(법인)', fcols: ['특구', '종류'], filter: { label: '특구', opts: [['', '모든 특구']].concat(Z.map(function (z) { return [z.z, z.z]; })), test: function (r, v) { return r[3] === v; } },
      file: '연구소기업_명단_법인', csvHead: ['구분', '기업명', '등록연도', '현행특구', '특구 종류'], src: SRC('labco') });

    reportBtn(body, '연구소기업 현황(' + dt(S0.date) + ' 기준)', SR('labco'), lines, SR('labco'),
      [{ h: '특구별 연구소기업', head: ['특구', '종류', '기업 수', '비중(%)'], widths: [2.2, 1.8, 1.4, 1.4], rows: Z.map(function (z) { return [z.z, z.kind === '광역' ? '연구개발특구' : '강소특구', fmt(z.n), fmt(pc(z.n, L.n), 1)]; }), src: SR('labco') }]);
  }

  /* ═════════ 4. 창업보육센터 입주기업 ═════════ */
  function biView(body) {
    var B = D.bi, k0 = st.reg, kb = bk(k0), nm = bkL(kb), b = B.by[kb], S0 = D.meta.src.bi_tenant;
    var order = B.keys.slice().sort(function (a, c) { return B.by[c].n - B.by[a].n; }), rank = order.indexOf(kb) + 1;
    var myC = B.centers.filter(function (x) { return x[0] === kb; });
    var lines = [
      dt(S0.date) + ' 기준 창업보육센터 ' + fmt(B.centers.length) + '곳에 **' + fmt(B.n) + '곳**이 입주(법인 ' + fmt(pc((B.forms.filter(function (x) { return x[0] === '법인기업'; })[0] || [0, 0])[1], B.n), 1) + '%, 개인 ' + fmt(pc((B.forms.filter(function (x) { return x[0] === '개인기업'; })[0] || [0, 0])[1], B.n), 1) + '%, 예비창업 ' + fmt(pc((B.forms.filter(function (x) { return x[0] === '예비창업'; })[0] || [0, 0])[1], B.n), 1) + '%)',
      jo(nm, '은', '는') + ' 센터 ' + myC.length + '곳, 입주기업 ' + fmt(b.n) + '곳으로 전국의 ' + fmt(pc(b.n, B.n), 1) + '%(16개 지역 가운데 ' + rank + '위)',
      '전국 업종은 ' + B.ind.slice(0, 3).map(function (x) { return x.nm + ' ' + fmt(pc(x.n, B.n), 1) + '%'; }).join(', ') + ' 순'
    ];
    var grid = hero(body, '창업보육센터 입주기업 · ' + SR('bi_tenant') + ' ' + dt(S0.date) + ' 기준', '창업보육센터에 입주한 초기 창업기업', lines);
    kpi(grid, { label: '전국 입주기업', when: dt(S0.date), value: fmt(B.n), unit: '곳', d: fmt(B.centers.length) + '개 센터', s: '법인 표기 ' + fmt(B.corp) + '곳' });
    kpi(grid, { label: nm + ' 입주기업', when: '16개 지역 중 ' + rank + '위', value: fmt(b.n), unit: '곳', d: '전국의 ' + fmt(pc(b.n, B.n), 1) + '% · 센터 ' + myC.length + '곳', s: kb === JG ? '광주·전남이 한 지역으로 집계됨' : '' });
    kpi(grid, { label: '1천 개 사업체당', when: nm + ' · 전국', value: fmt(per1k(b.n, kb), 2), unit: '곳', d: '전국 ' + fmt(per1k(B.n, '전국'), 2) + '곳', s: D.meta.est.year + '년 사업체 수 기준' });
    kpi(grid, { label: '센터당 입주기업', when: nm + ' · 전국', value: fmt(b.n / Math.max(1, myC.length), 1), unit: '곳', d: '전국 ' + fmt(B.n / B.centers.length, 1) + '곳', s: nm + ' 센터 ' + myC.length + '곳' });
    var btv = Math.max.apply(null, B.ind.map(function (x) { return x.r[kb] || 0; })), bt1 = B.ind.filter(function (x) { return (x.r[kb] || 0) === btv; }).map(function (x) { return x.nm; });
    kpi(grid, { label: nm + ' 업종 1위', when: bt1.length > 1 ? bt1.length + '개 업종 같음' : '', value: bt1.join('·'), unit: '', d: (bt1.length > 1 ? '각 ' : '') + fmt(btv) + '곳 · ' + fmt(pc(btv, b.n), 1) + '%', s: '전국 1위 ' + B.ind[0].nm });
    kpi(grid, { label: nm + ' 법인기업', when: '기업형태', value: fmt(b.form['법인기업'] || 0), unit: '곳', d: nm + ' 입주기업의 ' + fmt(pc(b.form['법인기업'] || 0, b.n), 1) + '%', s: '전국 ' + fmt(pc((B.forms.filter(function (x) { return x[0] === '법인기업'; })[0] || [0, 0])[1], B.n), 1) + '%' });
    regBar(body, kb === JG ? '창업보육 자료는 광주·전남이 전남광주통합특별시 한 지역입니다.' : '');
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);

    var bx = xs17(kb, [mCnt('n', '창업보육 입주기업 수(곳)', '입주기업', 'bi_tenant', B.n, function () { return B.keys.map(function (k) { return { k: k, name: bkL(k), v: B.by[k].n }; }); }),
      mR1k('r', '1천 개 사업체당 창업보육 입주기업(곳)', '1천 개 사업체당', 'bi_tenant', function () { return B.keys.map(function (k) { return { k: k, name: bkL(k), v: per1k(B.by[k].n, k) }; }); }),
      mCnt('c', '창업보육센터 수(곳)', '센터 수', 'bi_tenant', B.centers.length, function () { return B.keys.map(function (k) { return { k: k, name: bkL(k), v: B.centers.filter(function (x) { return x[0] === k; }).length }; }); })], st.br);
    bx.unitWord = '지역'; bx.colName = '지역'; vspec(bx);
    var c1 = card(cards, '지역별 창업보육센터 입주기업', '원자료 소재지 기준 16개 지역입니다(광주·전남은 전남광주통합특별시 하나).', true);
    chips(c1, [['n', '기업 수'], ['r', '1천 개 사업체당']], st.br, function (v) { st.br = v; redraw(); }, '지표');
    var R1 = B.keys.map(function (k) { var cn = B.centers.filter(function (x) { return x[0] === k; }).length; return { label: bkL(k), v: st.br === 'n' ? B.by[k].n : per1k(B.by[k].n, k), hi: k === kb, tip: [['입주기업', fmt(B.by[k].n) + '곳'], ['센터', cn + '곳'], ['1천 개 사업체당', fmt(per1k(B.by[k].n, k), 2) + '곳']] }; }).sort(function (a, c) { return c.v - a.v; });
    hbars(chartBox(c1), R1, { fmt: function (v) { return fmt(v, st.br === 'n' ? 0 : 2) + '곳'; }, ref: st.br === 'r' ? { v: per1k(B.n, '전국'), label: '전국' } : null, aria: '지역별 창업보육센터 입주기업' });
    tableView(c1, ['지역', '입주기업', '비중(%)', '센터', '1천 개 사업체당'], B.keys.map(function (k) { return [bkL(k), fmt(B.by[k].n), fmt(pc(B.by[k].n, B.n), 1), fmt(B.centers.filter(function (x) { return x[0] === k; }).length), fmt(per1k(B.by[k].n, k), 2)]; }));
    var FM = B.forms.map(function (x) { return x[0]; });
    csv(c1, '창업보육입주기업_지역별', ['지역', '입주기업 수', '전국 비중(%)', '센터 수'].concat(FM, ['전국사업체조사 사업체 수(' + D.meta.est.year + ')', '1천 개 사업체당']), function () { return B.keys.map(function (k) { var x = B.by[k]; return [bkL(k), x.n, pc(x.n, B.n).toFixed(2), B.centers.filter(function (y) { return y[0] === k; }).length].concat(FM.map(function (f) { return x.form[f] || 0; }), [est(k), per1k(x.n, k).toFixed(3)]); }); });
    src(c1, SRC('bi_tenant', st.br === 'r' ? '1천 개 사업체당 = 입주기업 수 ÷ 사업체 수 × 1,000(' + EST_SRC() + ', 전남광주는 광주·전남 합계)' : ''));
    rep(c1, 'bi_tenant');
    var RN = R1.map(function (r) { return { name: r.label.replace('(통합)', ''), v: r.v }; }), fN = nm.replace('(통합)', '');
    read(c1, (st.br === 'n' ? sidoCountLines(RN, B.n, '창업보육센터 입주기업 수', '곳', fN) : (window.GBR ? GBR.rank({ items: RN, focus: fN, unit: '곳', d: 2, kind: 'amount', what: '1천 개 사업체당 입주기업 수', ref: { name: '전국', v: per1k(B.n, '전국') } }) : [])).concat(['전남광주는 광주·전남을 합친 값(원자료 소재지가 전남광주통합특별시)']));

    vComp('업종', nm, function () { return B.ind.map(function (x) { return { label: x.nm, an: x.r[kb] || 0, bn: x.n }; }); }, b.n, B.n, 'bi_tenant');
    var c2 = card(cards, nm + ' 입주기업 업종', '원자료의 ‘업종’ ' + B.ind.length + '가지입니다. 주황은 ' + nm + ', 파랑은 전국입니다.', true);
    legend(c2, [[nm, 'a'], ['전국', 'b']]);
    var rows2 = B.ind.map(function (x) { var an = x.r[kb] || 0; return { label: x.nm, a: pc(an, b.n), b: pc(x.n, B.n), an: an, bn: x.n }; });
    dbars(chartBox(c2), rows2, { a: nm, b: '전국', u: '곳', aria: nm + ' 입주기업 업종 구성' });
    tableView(c2, ['업종', nm + '(곳)', nm + '(%)', '전국(곳)', '전국(%)'], rows2.map(function (r) { return [r.label, fmt(r.an), fmt(r.a, 1), fmt(r.bn), fmt(r.b, 1)]; }));
    csv(c2, '창업보육입주기업_업종_지역별', ['업종', '전국'].concat(B.keys.map(bkL)), function () { return B.ind.map(function (x) { return [x.nm, x.n].concat(B.keys.map(function (k) { return x.r[k] || 0; })); }); });
    src(c2, SRC('bi_tenant'));
    rep(c2, 'bi_tenant');
    read(c2, compLines(rows2, b.n, B.n, nm, '입주기업 업종', '곳'));

    (function () {
      var cl = function () { return (st.bc === 'reg' ? myC : B.centers.slice(0, 20)).map(function (x) { return { label: x[1] + (st.bc === 'reg' ? '' : '(' + bkL(x[0]) + ')'), x: x }; }); }, at = dt(D.meta.src.bi_tenant.date), sr = SR('bi_tenant');
      vItems('센터', [{ k: 'n', name: '입주기업 수(곳)', short: '입주기업 수', type: 'stock', unit: '곳', d: 0, src: sr, at: at, total: st.bc === 'reg' ? b.n : B.n, rows: vRows(cl, function (o) { return o.x[3]; }) },
        { k: 'c', name: '법인 입주기업 수(곳)', short: '법인', type: 'stock', unit: '곳', d: 0, src: sr, at: at, rows: vRows(cl, function (o) { return o.x[4]; }) }]);
    })();
    var c4 = card(cards, '센터별 입주기업', '센터 이름은 원자료 그대로입니다. 막대에 마우스를 올리면 운영 기관이 나옵니다.', true);
    chips(c4, [['reg', nm + ' 센터 전체'], ['nat', '전국 상위 20곳']], st.bc, function (v) { st.bc = v; redraw(); }, '범위');
    var CC = st.bc === 'reg' ? myC : B.centers.slice(0, 20);
    hbars(chartBox(c4), CC.map(function (x) { return { label: x[1], v: x[3], hi: x[0] === kb && st.bc === 'nat', cls: st.bc === 'reg' ? 'm-b' : null, tip: [['운영 기관', x[2]], ['지역', bkL(x[0])], ['입주기업', fmt(x[3]) + '곳'], ['법인', fmt(x[4]) + '곳']] }; }), { fmt: function (v) { return fmt(v) + '곳'; }, aria: '센터별 입주기업 수' });
    tableView(c4, ['센터', '운영 기관', '지역', '입주기업', '법인'], CC.map(function (x) { return [x[1], x[2], bkL(x[0]), fmt(x[3]), fmt(x[4])]; }));
    csv(c4, '창업보육센터별_입주기업', ['지역', '센터명', '기관명', '입주기업 수', '법인'], function () { return B.centers.map(function (x) { return [bkL(x[0]), x[1], x[2], x[3], x[4]]; }); });
    src(c4, SRC('bi_tenant'));
    rep(c4, 'bi_tenant');
    (function () {
      var Lr = ['전국 센터 ' + fmt(B.centers.length) + '곳 가운데 입주기업이 많은 곳은 ' + B.centers.slice(0, 3).map(function (x) { return x[1] + '(' + fmt(x[3]) + '곳)'; }).join(', ')];
      if (myC.length) {
        Lr.push(nm + ' 센터 ' + myC.length + '곳 가운데 많은 곳은 ' + myC.slice(0, 3).map(function (x) { return x[1] + '(' + fmt(x[3]) + '곳, ' + fmt(pc(x[3], b.n), 1) + '%)'; }).join(', '));
        Lr.push(nm + ' 센터당 평균 입주기업 ' + fmt(b.n / myC.length, 1) + '곳(전국 ' + fmt(B.n / B.centers.length, 1) + '곳)');
      }
      read(c4, Lr);
    })();

    vComp('형태', nm, function () { return B.forms.map(function (x) { return { label: x[0], an: b.form[x[0]] || 0, bn: x[1] }; }); }, b.n, B.n, 'bi_tenant');
    var c3 = card(cards, nm + ' 기업 형태', '원자료의 ‘기업형태’입니다. 주황은 ' + nm + ', 파랑은 전국입니다.');
    legend(c3, [[nm, 'a'], ['전국', 'b']]);
    var rows3 = B.forms.map(function (x) { var an = b.form[x[0]] || 0; return { label: x[0], a: pc(an, b.n), b: pc(x[1], B.n), an: an, bn: x[1] }; });
    dbars(chartBox(c3), rows3, { a: nm, b: '전국', u: '곳', aria: nm + ' 입주기업 형태' });
    plainTable(c3, ['기업형태', nm + '(곳)', nm + '(%)', '전국(곳)', '전국(%)'], rows3.map(function (r) { return [r.label, fmt(r.an), fmt(r.a, 1), fmt(r.bn), fmt(r.b, 1)]; }).concat([['합계', fmt(b.n), '100.0', fmt(B.n), '100.0']]));
    csv(c3, '창업보육입주기업_기업형태_지역별', ['지역'].concat(FM, ['합계']), function () { return B.keys.map(function (k) { return [bkL(k)].concat(FM.map(function (f) { return B.by[k].form[f] || 0; }), [B.by[k].n]); }).concat([['전국'].concat(B.forms.map(function (x) { return x[1]; }), [B.n])]); });
    src(c3, SRC('bi_tenant'));
    rep(c3, 'bi_tenant');
    read(c3, compLines(rows3, b.n, B.n, nm, '기업 형태', '곳').slice(0, 2));

    var cats5 = []; for (var y5 = 2012; y5 <= +S0.date.slice(0, 4); y5++) cats5.push(String(y5)); tspec({ ts: cats5, freq: 'Y' });
    if (Q) (function () { // 데이터 고르기: 창업·입주 연도별 기업 수를 다른 지역·전국과 견주기(누적·1년 전 대비·인구 1만 명당)
      var w5 = twin(cats5, 'Y'), regs5 = [['00', '전국']].concat(B.keys.map(function (k) { return [k, bkL(k)]; }));
      var mk5 = function (key, name, short) { return { k: key, name: name, short: short, type: 'flow', rule: 'sum', unit: '곳', d: 0, src: SR('bi_tenant') + '(지금 입주해 있는 기업)', pc: 1e4, pcu: '곳', pcd: 2,
        ser: function (code) { var S5 = B[key] || {}, t = [], v = []; cats5.forEach(function (y) { var o = S5[y]; if (!o) { t.push(y); v.push(0); return; } t.push(y); v.push(code === '00' ? sum(Object.keys(o).map(function (q) { return o[q]; })) : (o[code] || 0)); }); return [{ name: short, t: t, v: v }]; } }; };
      var r5 = st.bt === 'reg' ? kb : '00';
      vspec({ kind: 'ts', nat: 'Y', u: 'Y', win: [cats5[w5[0]], cats5[w5[1]]], span: Q.span(cats5[w5[0]], cats5[w5[1]]), reg: r5, regName: r5 === '00' ? '전국' : bkL(r5), regs: regs5, nat0: '00', natName: '전국', c0: r5 === '00' ? [] : ['00'],
        popKey: function (k) { return k === '00' ? '00' : shPop(k); }, m: st.by === 'movein' ? 'movein' : 'found', g: 'bar', t: 'raw', ms: [mk5('found', '창업연도별 입주기업 수(곳)', '창업연도별'), mk5('movein', '입주연도별 입주기업 수(곳)', '입주연도별')] });
    })();
    var c5 = card(cards, '창업연도·입주연도별 기업 수', '지금 입주해 있는 기업의 창업일·입주일 연도입니다.');
    var ct5 = el('div', 'sh-ctl'); c5.appendChild(ct5);
    chips(ct5, [['found', '창업연도'], ['movein', '입주연도']], st.by, function (v) { st.by = v; redraw(); }, '기준');
    chips(ct5, [['reg', nm], ['nat', '전국']], st.bt, function (v) { st.bt = v; redraw(); }, '범위');
    var src5 = B[st.by], sc5 = st.bt === 'reg' ? kb : null, yk = Object.keys(src5).sort();
    function yv(y) { var o = src5[y]; return sc5 ? (o[sc5] || 0) : sum(Object.keys(o).map(function (k) { return o[k]; })); }
    var cutLo = 2012, cutHi = +S0.date.slice(0, 4), lo = [], hi2 = [], mid = [];
    yk.forEach(function (y) { if (!yv(y)) return; if (+y < cutLo) lo.push(y); else if (+y > cutHi) hi2.push(y); else mid.push(y); });
    var cats = []; for (var yy = cutLo; yy <= cutHi; yy++) cats.push(String(yy));
    var vals = cats.map(function (y) { return src5[y] ? yv(y) : 0; }), loN = sum(lo.map(yv)), hiN = sum(hi2.map(yv));
    var w5 = twin(cats, 'Y'), catW = cats.slice(w5[0], w5[1] + 1), valW = vals.slice(w5[0], w5[1] + 1), full5 = w5[0] === 0 && w5[1] === cats.length - 1;
    vbars(chartBox(c5), catW, [{ name: st.by === 'found' ? '창업' : '입주', v: valW, cls: 'm-b' }], { lab: function (y) { return catW.length > 10 && +y % 2 && y !== catW[catW.length - 1] ? '' : y; }, tipT: function (y) { return y + '년'; }, u: '곳', aria: (st.by === 'found' ? '창업' : '입주') + '연도별 입주기업' });
    var note5 = (loN ? cats[0] + '년보다 이른 해 ' + lo.join('·') + '년 ' + fmt(loN) + '곳' : '') + (hiN ? (loN ? ', ' : '') + '기준일보다 늦은 ' + hi2.join('·') + '년 날짜 ' + fmt(hiN) + '곳(원자료 그대로)' : '');
    if (note5) c5.appendChild(el('p', 'note', '그래프 밖: ' + note5 + '. CSV에는 모든 연도가 들어 있습니다.'));
    tableView(c5, ['연도', (st.by === 'found' ? '창업' : '입주') + '(곳)'], yk.slice().reverse().map(function (y) { return [y + '년', fmt(yv(y))]; }));
    csv(c5, '창업보육입주기업_' + (st.by === 'found' ? '창업' : '입주') + '연도별_지역별', ['연도', '전국'].concat(B.keys.map(bkL)), function () { return yk.map(function (y) { var o = src5[y]; return [y, sum(Object.keys(o).map(function (k) { return o[k]; }))].concat(B.keys.map(function (k) { return o[k] || 0; })); }); });
    src(c5, SRC('bi_tenant', '‘' + (st.by === 'found' ? '창업일' : '입주일') + '’의 연도 기준'));
    rep(c5, 'bi_tenant');
    (function () {
      var who = sc5 ? nm : '전국', t = sum(yk.map(yv)), w5 = st.by === 'found' ? '창업' : '입주', Lr = [];
      var srt = cats.map(function (y, i) { return { y: y, v: vals[i] }; }).sort(function (a, c) { return c.v - a.v || (a.y < c.y ? 1 : -1); });
      Lr.push(who + ' 입주기업 ' + fmt(t) + '곳의 ' + w5 + '연도는 ' + srt.slice(0, 3).map(function (x) { return x.y + '년 ' + fmt(x.v) + '곳(' + fmt(pc(x.v, t), 1) + '%)'; }).join(', ') + ' 순');
      var r3 = sum(cats.filter(function (y) { return +y >= cutHi - 2; }).map(function (y) { return src5[y] ? yv(y) : 0; }));
      Lr.push((cutHi - 2) + '~' + cutHi + '년 ' + w5 + ' 기업이 ' + fmt(r3) + '곳(' + fmt(pc(r3, t), 1) + '%, ' + cutHi + '년은 ' + (+S0.date.slice(5, 7)) + '월 ' + (+S0.date.slice(8, 10)) + '일까지)');
      if (note5) Lr.push('그래프 밖 연도: ' + note5);
      if (!full5 && catW.length) { var t5w = sum(valW), b5 = catW.map(function (y, i) { return { y: y, v: valW[i] }; }).sort(function (a, c) { return c.v - a.v || (a.y < c.y ? 1 : -1); })[0]; Lr.push('고른 기간(' + tlab(cats, 'Y') + ') ' + w5 + ' 기업은 ' + fmt(t5w) + '곳' + (b5 && b5.v ? ', 가장 많은 해는 ' + b5.y + '년(' + fmt(b5.v) + '곳)' : '')); }
      read(c5, Lr);
    })();

    listCard(cards, { ph: '기업 이름·센터·업종·제품으로 찾기', name: 'bi-' + B.ids[kb], title: nm + ' 창업보육센터 입주기업 명단(법인)', sub: corpNote(b.corp, b.n - b.corp),
      head: ['기업명', '센터', '창업일', '입주일', '기업형태', '업종', '주생산품'], map: function (r) { return [r[1], r[2], r[4], r[5], r[6], r[7], r[8]]; }, text: function (r) { return r[1] + ' ' + r[2] + ' ' + r[7] + ' ' + r[8]; },
      lname: '입주기업(법인)', fcols: ['센터', '기업형태'], filter: { label: '센터', opts: [['', '센터 전체']].concat(myC.map(function (x) { return [x[1], x[1]]; })), test: function (r, v) { return r[2] === v; } },
      file: nm + '_창업보육입주기업_명단_법인', csvHead: ['구분', '기업명', '센터명', '기관명', '창업일', '입주일', '기업형태', '업종', '주생산품'], src: SRC('bi_tenant', '대표자명은 싣지 않습니다.') });

    reportBtn(body, nm + ' 창업보육센터 입주기업 현황', SR('bi_tenant') + ' ' + dt(S0.date) + ' 기준', lines, SR('bi_tenant'),
      [{ h: '지역별 창업보육센터 입주기업', head: ['지역', '입주기업', '비중(%)', '센터'], widths: [2, 1.6, 1.4, 1.2], rows: order.map(function (k) { return [bkL(k), fmt(B.by[k].n), fmt(pc(B.by[k].n, B.n), 1), fmt(B.centers.filter(function (x) { return x[0] === k; }).length)]; }), src: SR('bi_tenant') }]);
  }

  /* ═════════ 5. 연구개발특구·출연연·대학 ═════════ */
  var PCOL = { // 총괄표 칸 → 화면 이름, 단위, 소수
    '입주 기관 수': ['입주 기관', '곳'], '기업 수': ['입주 기업', '곳'], '코스닥 등록기업': ['코스닥 등록기업', '곳'], '기업부설연구소': ['기업부설연구소', '곳'],
    '기업 매출액(억)': ['기업 매출액', '억 원'], '매출 100억 이상 기업 수': ['매출 100억 원 이상 기업', '곳'], '총 연구개발비(억)': ['총 연구개발비', '억 원'],
    '인력현황(명)': ['인력', '명'], '인력_연구원(명)_박사': ['연구원(박사)', '명'], '인력_연구원(명)_석사': ['연구원(석사)', '명'], '인력_연구원(명)_학사 이하': ['연구원(학사 이하)', '명'],
    '인력_연구원(명)_소계': ['연구원 합계', '명'], '인력_생산_관리직(명)': ['생산·관리직', '명'], '기술이전 건수': ['기술이전', '건'], '기술이전료(백만원)': ['기술이전료', '백만 원'],
    '국내특허_출원(당해년도)': ['국내특허 출원(그해)', '건'], '국내특허_등록(누적)': ['국내특허 등록(누적)', '건'], '국제특허_출원(당해년도)': ['국제특허 출원(그해)', '건'], '국제특허_등록(누적)': ['국제특허 등록(누적)', '건'],
    '연구소기업_등록(누적)': ['연구소기업 등록(누적)', '곳'], '연구소기업_운영': ['연구소기업 운영', '곳'], '첨단기술 기업_지정(누적)': ['첨단기술기업 지정(누적)', '곳'], '첨단기술 기업_운영': ['첨단기술기업 운영', '곳']
  };
  function pc0(c) { return PCOL[c] || [c, '']; }
  function rndView(body) {
    var P = D.innopolis, N = D.nst, U = D.uni, last = P.rows[P.rows.length - 1], first = P.rows[0], S0 = D.meta.src.innopolis;
    var yrs = P.rows.map(function (r) { return r[0]; });
    var nstCur = sum(N.rows.map(function (r) { return r[2]; })), nstCap = sum(N.rows.map(function (r) { return r[1]; }));
    var u23 = U.rows.filter(function (r) { return r[1] === '전체'; }), uL = u23[u23.length - 1];
    var lines = [
      last[0] + '년 연구개발특구 입주 기관 **' + fmt(last[1]) + '곳**, 기업 ' + fmt(last[2]) + '곳, 기업 매출액 ' + fmt(last[5] / 10000, 1) + '조 원, 총 연구개발비 ' + fmt(last[7] / 10000, 1) + '조 원',
      '입주 기관은 ' + first[0] + '년(' + fmt(first[1]) + '곳)의 ' + fmt(last[1] / first[1], 1) + '배, 인력은 ' + fmt(first[8]) + '명에서 ' + fmt(last[8]) + '명으로 ' + fmt(last[8] / first[8], 1) + '배',
      '국가과학기술연구회 소관 출연(연) ' + N.rows.length + '곳 정규직 현원 ' + fmt(nstCur) + '명(정원 ' + fmt(nstCap) + '명, ' + dt(D.meta.src.nst_staff.date) + ')',
      uL[0] + '년 대학 내 입주기업은 ' + fmt(uL[6]) + '곳(기업부설연구소 ' + fmt(uL[2]) + '곳, 창업보육센터 입주 ' + fmt(uL[3]) + '곳, 그 밖의 입주 ' + fmt(uL[4]) + '곳)'
    ];
    var grid = hero(body, '연구개발특구·출연연·대학 · ' + first[0] + '~' + last[0] + '년', '연구개발특구 20년과 공공 연구 인력', lines);
    kpi(grid, { label: '특구 입주 기관', when: last[0] + '년', value: fmt(last[1]), unit: '곳', d: first[0] + '년 ' + fmt(first[1]) + '곳', s: '연구개발특구 통계조사' });
    kpi(grid, { label: '특구 기업 매출액', when: last[0] + '년', value: fmt(last[5] / 10000, 1), unit: '조 원', d: first[0] + '년 ' + fmt(first[5] / 10000, 1) + '조 원', s: '원자료 억 원' });
    kpi(grid, { label: '특구 총 연구개발비', when: last[0] + '년', value: fmt(last[7] / 10000, 1), unit: '조 원', d: first[0] + '년 ' + fmt(first[7] / 10000, 1) + '조 원', s: '원자료 억 원' });
    kpi(grid, { label: '특구 인력', when: last[0] + '년', value: fmt(last[8]), unit: '명', d: '연구원 ' + fmt(last[12]) + '명(박사 ' + fmt(last[9]) + '명)', s: '' });
    kpi(grid, { label: '출연(연) 정규직 현원', when: dt(D.meta.src.nst_staff.date), value: fmt(nstCur), unit: '명', d: '정원 ' + fmt(nstCap) + '명 · ' + N.rows.length + '곳', s: '국가과학기술연구회 소관' });
    kpi(grid, { label: '대학 내 입주기업', when: uL[0] + '년', value: fmt(uL[6]), unit: '곳', d: '기업부설연구소 ' + fmt(uL[2]) + '곳', s: '대학산학협력활동실태조사' });
    regBar(body, '연구개발특구·출연(연)·대학 내 입주기업 자료는 시도 구분 없이 전국으로만 공개됩니다.');
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);

    // 1. 항목 고르기(23칸 모두)
    var YS1 = P.rows.map(function (r) { return String(r[0]); }); tspec({ ts: YS1, freq: 'Y' });
    var c1 = card(cards, '연구개발특구 통계조사 총괄표', '항목을 고르면 ' + first[0] + '~' + last[0] + '년 흐름을 봅니다. 원자료의 ' + (P.cols.length - 1) + '개 항목을 모두 고를 수 있습니다.', true);
    var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '항목 고르기');
    P.cols.slice(1).forEach(function (cname, i) { var o = el('option', null, pc0(cname)[0] + (pc0(cname)[1] ? '(' + pc0(cname)[1] + ')' : '')); o.value = i + 1; if (i + 1 === st.rc) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { st.rc = +sel.value; redraw(); });
    var ct = el('div', 'sh-ctl'); ct.appendChild(sel); c1.appendChild(ct);
    var ci = st.rc, cn = pc0(P.cols[ci]);
    var w1 = twin(YS1, 'Y'), PR1 = P.rows.slice(w1[0], w1[1] + 1), yrs1 = PR1.map(function (r) { return r[0]; }); // 고른 기간
    ylines(chartBox(c1), yrs1, [{ name: cn[0], v: PR1.map(function (r) { return r[ci]; }), cls: 'b' }], { u: cn[1], h: 230, aria: '연구개발특구 ' + cn[0] + ' 추이' });
    tableView(c1, ['연도', cn[0] + '(' + cn[1] + ')', '전년 대비(%)'], PR1.map(function (r, i) { var p = i ? PR1[i - 1][ci] : (w1[0] ? P.rows[w1[0] - 1][ci] : null); return [r[0] + '년', r[ci] == null ? '자료 없음' : fmt(r[ci]), r[ci] != null && p ? sg((r[ci] / p - 1) * 100, 1) : '–']; }).reverse());
    csv(c1, '연구개발특구_통계조사_총괄표_전체', P.cols, P.rows.map(function (r) { return r.map(function (x) { return x == null ? '' : x; }); }));
    src(c1, SRC('innopolis', '원자료 단위: 매출액·연구개발비 억 원, 기술이전료 백만 원. 빈칸은 원자료에 값이 없는 해'));
    rep(c1, 'innopolis');
    (function () {
      var Lr = growLines(PR1, ci, cn[0], cn[1]);
      var miss = PR1.filter(function (r) { return r[ci] == null; }).map(function (r) { return r[0]; });
      if (miss.length) Lr.push('원자료에 값이 없는 해: ' + miss.join('·') + '년');
      if (/누적/.test(P.cols[ci])) Lr.push('누적 값(그해까지 모두 더한 값)');
      read(c1, Lr);
    })();

    // 2. 주요 항목 한눈에(작은 그래프)
    tspec({ ts: YS1, freq: 'Y' });
    var c2 = card(cards, '주요 항목 20년 흐름', '단위가 달라 따로 그렸습니다. 마우스나 손가락을 올리면 그해 값이 나옵니다.', true);
    var fx = el('div', 'ec-fx'); c2.appendChild(fx);
    var w2 = twin(YS1, 'Y'), PR2 = P.rows.slice(w2[0], w2[1] + 1), yrs2 = PR2.map(function (r) { return r[0]; }), lst2 = PR2[PR2.length - 1] || last; // 고른 기간
    var KEY = [[5, 10000, '조 원', 1], [7, 10000, '조 원', 1], [8, 1, '명', 0], [14, 1, '건', 0], [16, 1, '건', 0], [21, 1, '곳', 0]];
    KEY.forEach(function (k) {
      var nmK = pc0(P.cols[k[0]])[0], s = PR2.map(function (r) { return r[k[0]] == null ? null : r[k[0]] / k[1]; }), lv = s[s.length - 1];
      var bx = el('div', 'ec-fx-i'), hd = el('div', 'ec-fx-h'); hd.appendChild(el('b', null, nmK + '(' + k[2] + ')')); hd.appendChild(el('span', 'ec-fx-v', fmt(lv, k[3]) + k[2])); bx.appendChild(hd);
      var f0 = PR2.filter(function (r) { return r[k[0]] != null; })[0] || PR2[0];
      bx.appendChild(el('p', 'ec-fx-d', lst2[0] + '년 · ' + f0[0] + '년 ' + fmt(f0[k[0]] / k[1], k[3]) + k[2]));
      var cb = el('div', 'chart'); bx.appendChild(cb); fx.appendChild(bx);
      ylines(cb, yrs2, [{ name: nmK, v: s, cls: 'b' }], { u: k[2], d: k[3], td: k[3] && lv < 10 ? 1 : 0, h: 150, aria: nmK + ' 추이' });
    });
    csv(c2, '연구개발특구_주요항목', ['연도'].concat(KEY.map(function (k) { return P.cols[k[0]]; })), P.rows.map(function (r) { return [r[0]].concat(KEY.map(function (k) { return r[k[0]] == null ? '' : r[k[0]]; })); }));
    src(c2, SRC('innopolis', '매출액·연구개발비는 억 원을 조 원으로 바꿔 그렸습니다'));
    rep(c2, 'innopolis');
    read(c2, KEY.map(function (k) { var nmK = pc0(P.cols[k[0]])[0], pts = PR2.filter(function (r) { return r[k[0]] != null; }), a = pts[0], z = pts[pts.length - 1], n = z[0] - a[0]; return jo(nmK, '은', '는') + ' ' + a[0] + '년 ' + fmt(a[k[0]] / k[1], k[3]) + k[2] + ' → ' + z[0] + '년 ' + fmt(z[k[0]] / k[1], k[3]) + k[2] + '(' + bae(z[k[0]] / a[k[0]]) + ', 연평균 ' + fmt((Math.pow(z[k[0]] / a[k[0]], 1 / n) - 1) * 100, 1) + '%)'; }));

    // 4. 출연연 인력
    vItems('기관', [[2, '정규직 현원'], [1, '정규직 정원'], [4, '무기계약직 현원'], [3, '무기계약직 정원']].map(function (x) {
      return { k: 'n' + x[0], name: x[1] + '(명)', short: x[1], type: 'stock', unit: '명', d: 0, src: SR('nst_staff'), at: dt(D.meta.src.nst_staff.date), total: sum(N.rows.map(function (r) { return r[x[0]]; })),
        rows: vRows(function () { return N.rows.map(function (r) { return { label: r[0], r: r }; }); }, function (o) { return o.r[x[0]]; }) }; }), 'n' + st.nk);
    var c4 = card(cards, '출연(연) 기관별 인력', '국가과학기술연구회 소관 ' + N.rows.length + '개 기관입니다. 기관 이름은 원자료(' + dt(D.meta.src.nst_staff.date) + ') 표기 그대로입니다.', true);
    var NK = [[2, '정규직 현원'], [1, '정규직 정원'], [4, '무기계약직 현원'], [3, '무기계약직 정원']];
    chips(c4, NK.map(function (x) { return [x[0], x[1]]; }), st.nk, function (v) { st.nk = v; redraw(); }, '항목');
    var nkN = NK.filter(function (x) { return x[0] === st.nk; })[0][1];
    var NR = N.rows.slice().sort(function (a, c) { return c[st.nk] - a[st.nk]; }), ntot = sum(N.rows.map(function (r) { return r[st.nk]; }));
    hbars(chartBox(c4), NR.map(function (r) { return { label: r[0], v: r[st.nk], cls: 'm-b', tip: [['정규직 정원', fmt(r[1]) + '명'], ['정규직 현원', fmt(r[2]) + '명'], ['무기계약직 정원', fmt(r[3]) + '명'], ['무기계약직 현원', fmt(r[4]) + '명']] }; }), { fmt: function (v) { return fmt(v) + '명'; }, aria: '출연연 기관별 ' + nkN });
    tableView(c4, ['기관', '정규직 정원', '정규직 현원', '무기계약직 정원', '무기계약직 현원'], NR.map(function (r) { return [r[0], fmt(r[1]), fmt(r[2]), fmt(r[3]), fmt(r[4])]; }));
    csv(c4, '출연연_기관별_인력', N.cols, N.rows);
    src(c4, SRC('nst_staff'));
    rep(c4, 'nst_staff');
    (function () {
      var Lr = [N.rows.length + '개 기관 ' + nkN + ' 합계 ' + fmt(ntot) + '명, 많은 기관은 ' + NR.slice(0, 3).map(function (r) { return r[0] + '(' + fmt(r[st.nk]) + '명, ' + fmt(pc(r[st.nk], ntot), 1) + '%)'; }).join(', ')];
      Lr.push('가장 적은 기관은 ' + NR[NR.length - 1][0] + '(' + fmt(NR[NR.length - 1][st.nk]) + '명)');
      Lr.push('정규직 현원은 정원의 ' + fmt(pc(nstCur, nstCap), 1) + '%(' + fmt(nstCur) + '명 / ' + fmt(nstCap) + '명)');
      var over = N.rows.filter(function (r) { return r[2] > r[1]; });
      if (over.length) Lr.push('정규직 현원이 정원보다 많은 기관 ' + over.length + '곳: ' + over.map(function (r) { return r[0]; }).join(', '));
      read(c4, Lr);
    })();

    // 3. 연구원 학위별
    (function () {
      var rs = P.rows, sr = SR('innopolis'), col = function (j) { return function (r) { return r[j]; }; }, u = { unit: '명' };
      vNatTs(rs.map(function (r) { return r[0]; }), [vNs('deg', '연구개발특구 연구원 학위별(명)', '학위별', sr, rs, [['박사', col(9)], ['석사', col(10)], ['학사 이하', col(11)]], u),
        vNs('phd', '연구개발특구 박사 연구원(명)', '박사', sr, rs, [['박사', col(9)]], u), vNs('ms', '연구개발특구 석사 연구원(명)', '석사', sr, rs, [['석사', col(10)]], u),
        vNs('ba', '연구개발특구 학사 이하 연구원(명)', '학사 이하', sr, rs, [['학사 이하', col(11)]], u), vNs('all', '연구개발특구 연구원 소계(명)', '연구원 소계', sr, rs, [['연구원', col(12)]], u)], 'deg', 'bar', '전국(특구 합계)');
    })();
    var c3 = card(cards, '특구 연구원 학위별 구성', '연구원을 박사·석사·학사 이하로 나눈 값입니다.');
    legend(c3, [['박사', 'b'], ['석사', 'a'], ['학사 이하', 'm']]);
    vbars(chartBox(c3), yrs.map(String), [{ name: '박사', v: P.rows.map(function (r) { return r[9]; }), cls: 'm-b' }, { name: '석사', v: P.rows.map(function (r) { return r[10]; }), cls: 'm-a' }, { name: '학사 이하', v: P.rows.map(function (r) { return r[11]; }), cls: 'm-m' }], { lab: function (y) { return +y % 5 === 0 || y === String(last[0]) ? y : ''; }, tipT: function (y) { return y + '년'; }, u: '명', aria: '연구원 학위별 구성' });
    tableView(c3, ['연도', '박사', '석사', '학사 이하', '합계', '박사 비중(%)'], P.rows.slice().reverse().map(function (r) { return [r[0] + '년', fmt(r[9]), fmt(r[10]), fmt(r[11]), fmt(r[12]), fmt(pc(r[9], r[12]), 1)]; }));
    csv(c3, '연구개발특구_연구원_학위별', ['연도', '박사', '석사', '학사 이하', '연구원 소계', '박사 비중(%)'], P.rows.map(function (r) { return [r[0], r[9], r[10], r[11], r[12], pc(r[9], r[12]).toFixed(2)]; }));
    src(c3, SRC('innopolis'));
    rep(c3, 'innopolis');
    read(c3, [last[0] + '년 연구원 ' + fmt(last[12]) + '명 가운데 박사 ' + fmt(last[9]) + '명(' + fmt(pc(last[9], last[12]), 1) + '%), 석사 ' + fmt(last[10]) + '명(' + fmt(pc(last[10], last[12]), 1) + '%), 학사 이하 ' + fmt(last[11]) + '명(' + fmt(pc(last[11], last[12]), 1) + '%)',
      first[0] + '년 박사 비중은 ' + fmt(pc(first[9], first[12]), 1) + '%로, ' + last[0] + '년까지 ' + fmt(Math.abs(Math.round(pc(last[9], last[12]) * 10) / 10 - Math.round(pc(first[9], first[12]) * 10) / 10), 1) + '%p ' + (pc(last[9], last[12]) >= pc(first[9], first[12]) ? '높아짐' : '낮아짐'),
      '박사 연구원은 ' + first[0] + '년 ' + fmt(first[9]) + '명에서 ' + fmt(last[9]) + '명으로 ' + fmt(last[9] / first[9], 1) + '배']);

    // 5. 대학 내 입주기업
    (function () {
      var rs = U.rows.filter(function (r) { return r[1] === st.ug; }), sr = SR('uni_tenant') + '(' + st.ug + ')', col = function (j) { return function (r) { return r[j]; }; };
      vNatTs(rs.map(function (r) { return r[0]; }), [vNs('kind', '대학 내 입주기업 종류별(곳)', '종류별', sr, rs, [['기업부설연구소', col(2)], ['창업보육센터 입주', col(3)], ['그 밖의 입주기업', col(4)]]),
        vNs('lab', '대학 안 기업부설연구소(곳)', '기업부설연구소', sr, rs, [['기업부설연구소', col(2)]]), vNs('bi', '대학 창업보육센터 입주기업(곳)', '창업보육센터 입주', sr, rs, [['창업보육센터 입주', col(3)]]),
        vNs('etc', '그 밖의 대학 내 입주기업(곳)', '그 밖의 입주기업', sr, rs, [['그 밖의 입주기업', col(4)]]), vNs('tot', '대학 내 입주기업 총계(곳)', '총계', sr, rs, [['총계', col(6)]])], 'kind', 'bar');
    })();
    var c5 = card(cards, '대학 내 입주기업', '대학산학협력활동실태조사의 대학 안 기업부설연구소·입주기업 수입니다.');
    chips(c5, [['전체', '전체'], ['대학', '대학'], ['전문대학', '전문대학']], st.ug, function (v) { st.ug = v; redraw(); }, '대학 구분');
    legend(c5, [['기업부설연구소', 'b'], ['창업보육센터 입주', 'a'], ['그 밖의 입주기업', 'm']]);
    var UR = U.rows.filter(function (r) { return r[1] === st.ug; });
    vbars(chartBox(c5), UR.map(function (r) { return String(r[0]); }), [{ name: '기업부설연구소', v: UR.map(function (r) { return r[2]; }), cls: 'm-b' }, { name: '창업보육센터 입주', v: UR.map(function (r) { return r[3]; }), cls: 'm-a' }, { name: '그 밖의 입주기업', v: UR.map(function (r) { return r[4]; }), cls: 'm-m' }], { tipT: function (y) { return y + '년'; }, u: '곳', aria: '대학 내 입주기업' });
    tableView(c5, ['연도', '기업부설연구소', '창업보육센터 입주', '그 밖의 입주', '기타', '총계'], UR.slice().reverse().map(function (r) { return [r[0] + '년', fmt(r[2]), fmt(r[3]), fmt(r[4]), fmt(r[5]), fmt(r[6])]; }));
    csv(c5, '대학내_입주기업', U.cols, U.rows);
    src(c5, SRC('uni_tenant', '원자료 ‘기타’ 칸은 모든 해 0'));
    rep(c5, 'uni_tenant');
    (function () {
      var a = UR[0], z = UR[UR.length - 1], Lr = [];
      var ugN = st.ug === '전체' ? '대학·전문대학' : st.ug;
      Lr.push(z[0] + '년 ' + ugN + ' 안 입주기업 총계는 ' + RO(fmt(z[6]) + '곳') + ' ' + a[0] + '년(' + fmt(a[6]) + '곳)보다 ' + fmt(Math.abs(z[6] - a[6])) + '곳 ' + (z[6] >= a[6] ? '많음' : '적음'));
      Lr.push(z[0] + '년 구성은 창업보육센터 입주 ' + fmt(z[3]) + '곳(' + fmt(pc(z[3], z[6]), 1) + '%), 그 밖의 입주 ' + fmt(z[4]) + '곳(' + fmt(pc(z[4], z[6]), 1) + '%), 기업부설연구소 ' + fmt(z[2]) + '곳(' + fmt(pc(z[2], z[6]), 1) + '%)');
      var mv = Math.max.apply(null, UR.map(function (r) { return r[6]; })), my = UR.filter(function (r) { return r[6] === mv; }).map(function (r) { return r[0] + '년'; });
      Lr.push('총계가 가장 많았던 해는 ' + my.join('·') + '(' + (my.length > 1 ? '각 ' : '') + fmt(mv) + '곳)');
      read(c5, Lr);
    })();

    reportBtn(body, '연구개발특구·출연연·대학 산학연 통계', SR('innopolis') + ' 외', lines, SR('innopolis') + ', ' + SR('nst_staff') + ', ' + SR('uni_tenant'),
      [{ h: '연구개발특구 주요 항목', head: ['연도', '입주 기관', '기업', '매출액(억 원)', '연구개발비(억 원)', '인력(명)', '기술이전(건)'], widths: [1, 1.3, 1.3, 1.7, 1.8, 1.4, 1.4], rows: P.rows.map(function (r) { return [String(r[0]), fmt(r[1]), fmt(r[2]), fmt(r[5]), fmt(r[7]), fmt(r[8]), fmt(r[14])]; }), src: SR('innopolis') }]);
  }

  /* ═════════ 6. 대학·산학협력(대학알리미 오픈API, data/sanhak/uni.json) ═════════ */
  var UA = null, uLoading = null;
  function loadUni() {
    if (UA) return Promise.resolve(UA);
    if (!uLoading) uLoading = fetch('data/sanhak/uni.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { UA = d; return d; }, function (e) { uLoading = null; throw e; });
    return uLoading;
  }
  function USR0() { return UA.src.org + ' 「' + UA.src.stat + '」(공공데이터포털 오픈API, ' + dt(UA.fetched) + ' 받음)'; }
  function USR(extra) { return '자료: ' + USR0() + (extra ? '. ' + extra : ''); }
  function URP(c, note) { c._rep = { src: USR0(), note: note || '' }; }
  function gsi(op, y) { var b = UA.coop.base[op] && UA.coop.base[op][y]; return y + '년 공시' + (b && b.length && /^\d{4}$/.test(b[0][0]) ? '(기준연도 ' + b[0][0] + '년)' : ''); }
  function UK() { return UA.keys || KK(); } // 학교 목록·산학협력(학교별): 대학알리미 지역 이름대로 광주·전남이 '전남광주' 하나(16개 지역)
  function nOf(n) { return n === 17 ? '17개 시도' : n + '개 지역'; }
  function uniView(body) {
    var A = UA, k0 = st.reg, kU = UK().indexOf(k0) >= 0 ? k0 : bk(k0), nm = kU, nmL = bkL(kU), C = A.coop, CY = C.years, M = C.m, NK = nOf(UK().length);
    if (!CY.length || !A.years.length) { body.appendChild(el('p', 'note', '대학알리미 자료를 아직 받지 못했습니다.')); return; }
    if (CY.indexOf(st.uy) < 0) st.uy = CY[CY.length - 1];
    var ly = CY[CY.length - 1], y0 = st.uy, SY = A.years, sy = SY[SY.length - 1], jgNote = UK().indexOf(JG) >= 0 ? '전남광주는 광주·전남 학교를 합친 값(대학알리미 학교 목록의 지역 이름이 전남광주)' : '';
    function mOf(k) { return M.filter(function (x) { return x.k === k; })[0]; }
    function av(mm, y) { return !!mm && mm.nat[y] != null; } // 받은 값이 잘려 싣지 않은 항목·연도는 없음
    var MA = M.filter(function (mm) { return av(mm, y0); }), m = MA.filter(function (x) { return x.k === st.um; })[0] || MA[0]; st.um = m.k;
    var cut = Object.keys(C.incomplete || {}).filter(function (op) { return C.incomplete[op][y0]; }), cutNote = cut.map(function (op) { return '「' + C.ops[op] + '」은 학교 ' + fmt(C.incomplete[op][y0]) + '곳의 원자료가 1,000줄까지만 받아져 ' + y0 + '년 공시 값을 싣지 않음'; }).join('. ');
    function nSch(k, y, kind) { var o = (A.n[y] || {})[k] || {}; return kind ? (o[kind] || 0) : sum(Object.keys(o).map(function (z) { return o[z]; })); }
    function natSch(y, kind) { return sum(UK().map(function (k) { return nSch(k, y, kind); })); }
    function mv(mm, y, k) { if (!av(mm, y)) return null; return k ? ((mm.by[y] || {})[k] || 0) : (mm.nat[y] || 0); }
    function mrank(mm, y, k) { var v = mv(mm, y, k); return UK().filter(function (z) { return mv(mm, y, z) > v; }).length + 1; } // 같은 값은 같은 순위
    function mtxt(mm, y, k, withNat) { if (!av(mm, y)) return ''; var v = mv(mm, y, k), t = mv(mm, y); return (withNat ? '전국 ' + fmt(t) + mm.u + ', ' : '') + (k ? nm + ' ' + fmt(v) + mm.u + '(전국의 ' + fmt(pc(v, t), 1) + '%, ' + mrank(mm, y, k) + '위)' : ''); }
    var mSF = mOf('stu_firm'), mTF = mOf('tch_firm'), mFD = mOf('field'), mCT = mOf('contract'), mED = mOf('edu_take'), mCP = mOf('capstone');
    var kindsNow = A.kinds.filter(function (kd) { return natSch(sy, kd) > 0; });
    var lines = [
      sy + '년 공시에서 산학협력 항목 값이 있는 학교는 전국 **' + fmt(natSch(sy)) + '곳**(' + kindsNow.slice(0, 4).map(function (kd) { return kd + ' ' + fmt(natSch(sy, kd)) + '곳'; }).join(', ') + (kindsNow.length > 4 ? ' 등' : '') + '), ' + jo(nm, '은', '는') + ' ' + fmt(nSch(kU, sy)) + '곳(전국의 ' + fmt(pc(nSch(kU, sy), natSch(sy)), 1) + '%)',
      gsi(mSF.op, ly) + ' 학생 창업기업은 ' + mtxt(mSF, ly, kU, true) + ', 교원 창업기업은 ' + mtxt(mTF, ly, kU, true),
      [mFD, mCP, mCT].filter(function (mm) { return av(mm, ly); }).map(function (mm) { return mm.nm + ' ' + mtxt(mm, ly, kU, true); }).join(', ')
    ].filter(function (x) { return x; });
    if (kU === JG) lines.push(jgNote);
    var grid = hero(body, '대학·산학협력 · ' + USR0().replace(/\(공공데이터포털.*$/, '') + ' ' + (CY.length > 1 ? CY[0] + '~' + ly : ly) + '년 공시', '대학 창업·산학협력 교육 실적을 지역별로', lines);
    kpi(grid, { label: '산학협력 공시 학교', when: sy + '년 공시', value: fmt(natSch(sy)), unit: '곳', d: nmL + ' ' + fmt(nSch(kU, sy)) + '곳 · ' + fmt(pc(nSch(kU, sy), natSch(sy)), 1) + '%', s: '7개 항목 중 하나라도 값이 있는 학교' });
    [mSF, mTF, mED, mFD, mCT, mCP].filter(function (mm) { return av(mm, ly); }).slice(0, 5).forEach(function (mm) { var v = mv(mm, ly, kU); kpi(grid, { label: mm.nm, when: ly + '년 공시', value: fmt(mv(mm, ly)), unit: mm.u, d: nmL + ' ' + fmt(v) + mm.u + ' · ' + fmt(pc(v, mv(mm, ly)), 1) + '%', s: NK + ' 중 ' + mrank(mm, ly, kU) + '위' }); });
    regBar(body, '학교 수·산학협력 실적은 학교 소재지 기준 ' + NK + '(광주·전남은 대학알리미 표기대로 전남광주 하나), 교육·연구 여건은 17개 시도입니다.');
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);

    // 1. 지역 비교
    if (Q) (function () { // 데이터 고르기: 항목 하나로 지역 줄 세우기(구성비·인구 1만 명당)
      var ms = MA.filter(function (mm) { return av(mm, y0); }).map(function (mm) { var money = /원/.test(mm.u); return { k: mm.k, name: mm.nm + '(' + mm.u + ')', short: mm.nm, type: money ? 'flow' : 'stock', unit: mm.u, d: 0, src: USR0(), at: y0 + '년 공시', total: mv(mm, y0) || null, pc: money ? 0 : 1e4, pcu: mm.u, pcd: 2, y: +y0,
        rows: function () { return UK().map(function (k) { var v0 = mv(mm, y0, k); return v0 == null ? null : { k: k, name: bkL(k), v: v0 }; }).filter(Boolean); } }; });
      if (ms.length) vspec({ kind: 'xs', focus: kU, popKey: shPop, unitWord: '지역', colName: '지역', g: 'rank', t: 'raw', s: 'd', n: 0, m: m.k, ms: ms });
    })();
    var c1 = card(cards, NK + ' 대학 산학협력 실적', '항목과 공시연도를 고르면 순위가 바뀝니다. 학교별 공시 값을 학교 소재 지역으로 더했습니다. 진한 막대가 고른 지역입니다.', true);
    var ct1 = el('div', 'sh-ctl'); c1.appendChild(ct1);
    var msel = el('select', 'ec-sel'); msel.setAttribute('aria-label', '항목 고르기');
    var grpOf = {}; Object.keys(C.ops).forEach(function (op) { var g = el('optgroup'); g.label = C.ops[op]; grpOf[op] = g; msel.appendChild(g); });
    MA.forEach(function (mm) { var o = el('option', null, mm.nm + '(' + mm.u + ')'); o.value = mm.k; if (mm.k === m.k) o.selected = true; grpOf[mm.op].appendChild(o); });
    msel.addEventListener('change', function () { st.um = msel.value; redraw(); });
    ct1.appendChild(msel);
    if (CY.length > 1) chips(ct1, CY.map(function (y) { return [y, y + '년']; }), y0, function (v) { st.uy = v; redraw(); }, '공시연도');
    var R1 = UK().map(function (k) { var v = mv(m, y0, k); return { k: k, label: bkL(k), v: v, hi: k === kU, tip: [[m.nm, fmt(v) + m.u], ['전국 비중', fmt(pc(v, mv(m, y0)), 1) + '%'], ['산학협력 공시 학교', fmt(nSch(k, y0)) + '곳']] }; }).sort(function (a, b) { return b.v - a.v; });
    hbars(chartBox(c1), R1, { fmt: function (v) { return fmt(v) + m.u; }, name: m.nm, aria: '지역별 ' + m.nm });
    tableView(c1, ['지역'].concat(MA.map(function (mm) { return mm.nm + '(' + mm.u + ')'; })), UK().map(function (k) { return [bkL(k)].concat(MA.map(function (mm) { return fmt(mv(mm, y0, k)); })); }).concat([['전국'].concat(MA.map(function (mm) { return fmt(mv(mm, y0)); }))]), '표로 보기(' + y0 + '년 공시, 항목 ' + MA.length + '개 전체)');
    csv(c1, '대학알리미_산학협력_지역별_전체연도', ['공시연도', '지역'].concat(M.map(function (mm) { return mm.nm + '(' + mm.u + ')'; })), function () {
      var out = []; CY.forEach(function (y) { UK().concat(['전국']).forEach(function (k) { out.push([y, bkL(k)].concat(M.map(function (mm) { return mv(mm, y, k === '전국' ? null : k); }))); }); }); return out;
    });
    src(c1, USR(gsi(m.op, y0) + ' 「' + C.ops[m.op] + '」 ‘' + m.raw + '’. 학교별 값을 더한 값이라 대학알리미 화면의 학교 평균·비율과는 다릅니다' + (cutNote ? '. ' + cutNote : '')));
    URP(c1);
    read(c1, sidoCountLines(R1.map(function (r) { return { name: r.k, v: r.v }; }), mv(m, y0), gsi(m.op, y0) + ' ' + m.nm, m.u, kU).concat(jgNote ? [jgNote] : []));

    // 2. 공시연도별 흐름(이 항목 값이 있는 공시연도가 둘 이상일 때: 한 해뿐이면 흐름이 아니므로 그리지 않음)
    if (CY.filter(function (y) { return av(m, y); }).length > 1) {
      tspec({ ts: CY.map(String), freq: 'Y' });
      var c2 = card(cards, m.nm + ' 공시연도별 흐름', '전국과 ' + nmL + '의 ' + m.nm + '입니다. 규모가 달라 따로 그렸습니다.', true);
      var fx2 = el('div', 'ec-fx'); c2.appendChild(fx2);
      var wu = twin(CY.map(String), 'Y'), CYw = CY.slice(wu[0], wu[1] + 1), yy = CYw.map(Number), rows2 = CYw.map(function (y) { return [+y, mv(m, y), mv(m, y, kU)]; }); // 고른 기간
      [['전국', 1, 'b'], [nmL, 2, 'a']].forEach(function (z) {
        var bx = el('div', 'ec-fx-i'), hd = el('div', 'ec-fx-h'); hd.appendChild(el('b', null, z[0])); hd.appendChild(el('span', 'ec-fx-v', fmt(rows2[rows2.length - 1][z[1]]) + m.u)); bx.appendChild(hd);
        bx.appendChild(el('p', 'ec-fx-d', rows2[rows2.length - 1][0] + '년 공시 · ' + rows2[0][0] + '년 ' + fmt(rows2[0][z[1]]) + m.u));
        var cb = el('div', 'chart'); bx.appendChild(cb); fx2.appendChild(bx);
        ylines(cb, yy, [{ name: z[0] + ' ' + m.nm, v: rows2.map(function (r) { return r[z[1]]; }), cls: z[2] }], { u: m.u, h: 170, aria: z[0] + ' ' + m.nm + ' 추이' });
      });
      tableView(c2, ['공시연도', '전국', nmL, nmL + ' 비중(%)'], rows2.slice().reverse().map(function (r) { return [r[0] + '년', fmt(r[1]), fmt(r[2]), fmt(pc(r[2], r[1]), 1)]; }));
      csv(c2, '대학알리미_' + m.nm + '_공시연도별_지역별', ['공시연도', '기준연도(원자료)', '전국'].concat(UK().map(bkL)), function () { return CY.map(function (y) { var b = C.base[m.op][y]; return [y, b && b.length ? b[0][0] : '', mv(m, y)].concat(UK().map(function (k) { return mv(m, y, k); })); }); });
      src(c2, USR('공시연도 ' + CY[0] + '~' + ly + '년. 학교별 값은 최근 공시연도부터 차례로 받아 쌓습니다'));
      URP(c2);
      (function () {
        var Lr = growLines(rows2, 1, '전국 ' + m.nm, m.u).slice(0, 2).concat(growLines(rows2, 2, nm + ' ' + m.nm, m.u).slice(0, 2));
        var a = rows2[0], z = rows2[rows2.length - 1], sa = pc(a[2], a[1]), sz = pc(z[2], z[1]);
        if (sa != null && sz != null) { var g = Math.round(sz * 10) / 10 - Math.round(sa * 10) / 10; Lr.push(nm + ' 비중은 ' + a[0] + '년 ' + fmt(sa, 1) + '%에서 ' + z[0] + '년 ' + fmt(sz, 1) + '%' + (Math.abs(g) < 0.05 ? '로 같음' : '로 ' + fmt(Math.abs(g), 1) + '%p ' + (g > 0 ? '높아짐' : '낮아짐'))); }
        read(c2, Lr.map(function (x) { return x.replace(/(\d{4})년/g, '$1년 공시').replace(/공시 공시/g, '공시'); }));
      })();
    }

    // 3. 지역별 공시 학교 수
    if (Q) (function () {
      var ks = [''].concat(kindsNow.length ? kindsNow : A.kinds);
      vspec({ kind: 'xs', focus: kU, popKey: shPop, unitWord: '지역', colName: '지역', g: 'rank', t: 'raw', s: 'd', n: 0, m: 'k' + ks.indexOf(st.uk || ''), ms: ks.map(function (kd, j) {
        return { k: 'k' + j, name: (kd || '전체') + ' 산학협력 공시 학교 수(곳)', short: (kd || '전체') + ' 학교 수', type: 'stock', unit: '곳', d: 0, src: USR0(), at: sy + '년 공시', total: natSch(sy, kd || undefined) || null, pc: 1e5, pcl: '인구 10만 명당', pcu: '곳', pcd: 2, y: +sy,
          rows: function () { return UK().map(function (k) { return { k: k, name: bkL(k), v: nSch(k, sy, kd || undefined) }; }).filter(function (x) { return x.v != null; }); } }; }) });
    })();
    var c3 = card(cards, '지역별 산학협력 공시 학교 수', sy + '년 공시에서 산학협력 7개 항목 가운데 하나라도 값이 있는 학교를 학교 종류별로 셌습니다. 본교와 분교는 따로 셉니다.', true);
    if (!kindsNow.length) kindsNow = A.kinds;
    if (st.uk && kindsNow.indexOf(st.uk) < 0) st.uk = '';
    chips(c3, [['', '전체']].concat(kindsNow.map(function (kd) { return [kd, kd]; })), st.uk || '', function (v) { st.uk = v; redraw(); }, '학교 종류');
    var R3 = UK().map(function (k) { var v = nSch(k, sy, st.uk); return { k: k, label: bkL(k), v: v, hi: k === kU, tip: kindsNow.map(function (kd) { return [kd, fmt(nSch(k, sy, kd)) + '곳']; }).concat([['합계', fmt(nSch(k, sy)) + '곳']]) }; }).sort(function (a, b) { return b.v - a.v; });
    hbars(chartBox(c3), R3, { fmt: function (v) { return fmt(v) + '곳'; }, aria: '지역별 산학협력 공시 학교 수' });
    tableView(c3, ['지역'].concat(kindsNow, ['합계']), UK().concat(['전국']).map(function (k) { return [bkL(k)].concat(kindsNow.map(function (kd) { return fmt(k === '전국' ? natSch(sy, kd) : nSch(k, sy, kd)); }), [fmt(k === '전국' ? natSch(sy) : nSch(k, sy))]); }));
    csv(c3, '대학알리미_산학협력공시학교수_지역별_학교종류별_전체연도', ['공시연도', '지역'].concat(A.kinds, ['합계']), function () { var out = []; SY.forEach(function (y) { UK().forEach(function (k) { out.push([y, bkL(k)].concat(A.kinds.map(function (kd) { return nSch(k, y, kd); }), [nSch(k, y)])); }); }); return out; });
    src(c3, USR('산학협력 학교별 공시를 「대학 코드조회」 학교 목록(지역·학교 종류)과 학교 아이디로 이어 셈. 코드 목록(' + sy + '년 ' + fmt((A.codelist_n || {})[sy]) + '곳)에는 폐교·통합된 학교도 남아 있어 목록 수를 그대로 쓰지 않음'));
    URP(c3);
    read(c3, sidoCountLines(R3.map(function (r) { return { name: r.k, v: r.v }; }), natSch(sy, st.uk), sy + '년 산학협력 공시 ' + (st.uk || '학교') + ' 수', '곳', kU).concat(jgNote ? [jgNote] : []));

    // 4. 공시 학교 수 연도별
    if (SY.length > 1) {
      tspec({ ts: SY.map(String), freq: 'Y' });
      var c4 = card(cards, '산학협력 공시 학교 수 연도별', SY[0] + '~' + sy + '년 공시에서 산학협력 항목 값이 있는 학교 수입니다' + (st.uk ? '(' + st.uk + ')' : '') + '.', true);
      var fx4 = el('div', 'ec-fx'); c4.appendChild(fx4);
      var w4 = twin(SY.map(String), 'Y'), rows4 = SY.slice(w4[0], w4[1] + 1).map(function (y) { return [+y, natSch(y, st.uk), nSch(kU, y, st.uk)]; }); // 고른 기간
      [['전국', 1, 'b'], [nmL, 2, 'a']].forEach(function (z) {
        var bx = el('div', 'ec-fx-i'), hd = el('div', 'ec-fx-h'); hd.appendChild(el('b', null, z[0])); hd.appendChild(el('span', 'ec-fx-v', fmt(rows4[rows4.length - 1][z[1]]) + '곳')); bx.appendChild(hd);
        bx.appendChild(el('p', 'ec-fx-d', rows4[rows4.length - 1][0] + '년 · ' + rows4[0][0] + '년 ' + fmt(rows4[0][z[1]]) + '곳'));
        var cb = el('div', 'chart'); bx.appendChild(cb); fx4.appendChild(bx);
        ylines(cb, rows4.map(function (r) { return r[0]; }), [{ name: z[0] + ' 산학협력 공시 학교', v: rows4.map(function (r) { return r[z[1]]; }), cls: z[2] }], { u: '곳', h: 170, aria: z[0] + ' 공시 학교 수 추이' });
      });
      tableView(c4, ['공시연도', '전국', nmL, nmL + ' 비중(%)'], rows4.slice().reverse().map(function (r) { return [r[0] + '년', fmt(r[1]), fmt(r[2]), fmt(pc(r[2], r[1]), 1)]; }));
      csv(c4, '대학알리미_산학협력공시학교수_연도별', ['공시연도', '학교 종류', '전국'].concat(UK().map(bkL)), function () { var out = []; SY.forEach(function (y) { [''].concat(A.kinds).forEach(function (kd) { out.push([y, kd || '전체', natSch(y, kd)].concat(UK().map(function (k) { return nSch(k, y, kd); }))); }); }); return out; });
      src(c4, USR('산학협력 학교별 공시와 「대학 코드조회」 학교 목록'));
      URP(c4);
      read(c4, growLines(rows4, 1, '전국 산학협력 공시 ' + (st.uk || '학교'), '곳').slice(0, 2).concat(growLines(rows4, 2, nm + ' 산학협력 공시 ' + (st.uk || '학교'), '곳').slice(0, 2)).map(function (x) { return x.replace(/(\d{4})년/g, '$1년 공시').replace(/공시 공시/g, '공시'); }));
    }

    // 5. 학교별 표
    var SCH = (C.sch[y0] || []).filter(function (r) { return r[5] === kU; });
    var MI = ['stu_firm', 'tch_firm', 'edu_take', 'field', 'capstone', 'contract', 'order'].map(function (k) { var i = -1; M.forEach(function (mm, j) { if (mm.k === k) i = j; }); return i; }).filter(function (i) { return i >= 0 && av(M[i], y0); });
    var c5 = card(cards, nmL + ' 학교별 산학협력 실적', y0 + '년 공시 값입니다. 머리글을 누르면 정렬됩니다. CSV에는 전국 모든 학교·공시연도·항목 ' + M.length + '개가 들어 있습니다.', true);
    var f5 = el('div', 'sh-find'), q5 = el('input'); q5.type = 'search'; q5.placeholder = '학교 이름으로 찾기'; q5.setAttribute('aria-label', '학교 이름으로 찾기'); q5.autocomplete = 'off'; f5.appendChild(q5);
    var n5 = el('span', 'sh-n'); f5.appendChild(n5); c5.appendChild(f5);
    var h5 = el('div', 'sh-list'); c5.appendChild(h5);
    var head5 = ['학교', '본분교', '학교 종류', '설립'].concat(MI.map(function (i) { return M[i].nm + '(' + M[i].u + ')'; }));
    var all5 = SCH.map(function (r) { return [r[1], r[2], r[3], r[4]].concat(MI.map(function (i) { return r[6 + i]; })); });
    var T5 = sortTable(h5, head5, all5, { num: MI.map(function (_, j) { return 4 + j; }), page: 20 });
    function f5a() { var q = q5.value.replace(/\s+/g, ''); var L = q ? all5.filter(function (r) { return r[0].replace(/\s+/g, '').indexOf(q) >= 0; }) : all5; T5.fill(L); n5.textContent = (q ? '찾은 학교 ' + fmt(L.length) + '곳 / ' : '') + nmL + ' ' + fmt(all5.length) + '곳'; }
    var tm5 = null; q5.addEventListener('input', function () { clearTimeout(tm5); tm5 = setTimeout(f5a, 160); }); f5a();
    csv(c5, '대학알리미_학교별_산학협력_전체', ['공시연도', '학교아이디', '학교', '본분교', '학교 종류', '설립', '지역'].concat(M.map(function (mm) { return mm.nm + '(' + mm.u + ')'; })), function () { var out = []; CY.forEach(function (y) { (C.sch[y] || []).forEach(function (r) { out.push([y].concat(r.slice(0, 5), [bkL(r[5])], r.slice(6))); }); }); return out; });
    src(c5, USR('학교마다 「' + Object.keys(C.ops).map(function (op) { return C.ops[op]; }).join('」·「') + '」 공시 값을 더했습니다. 값이 없는 학교는 0' + (cutNote ? '. ' + cutNote + '(CSV에서는 빈 칸)' : '')));
    URP(c5);
    (function () {
      var i0 = M.indexOf(m), Lr = [], tt = sum(SCH.map(function (r) { return r[6 + i0]; }));
      var top = SCH.slice().sort(function (a, b) { return b[6 + i0] - a[6 + i0] || (a[1] < b[1] ? -1 : 1); }).filter(function (r) { return r[6 + i0] > 0; });
      Lr.push(nm + ' ' + y0 + '년 산학협력 공시 학교 ' + fmt(SCH.length) + '곳 가운데 ' + m.nm + ' 값이 있는 학교는 ' + fmt(top.length) + '곳');
      if (top.length) Lr.push(m.nm + ' 상위 학교는 ' + top.slice(0, 3).map(function (r) { return r[1] + (r[2] && r[2] !== '본교' ? '(' + r[2] + ')' : '') + '(' + fmt(r[6 + i0]) + m.u + ', ' + fmt(pc(r[6 + i0], tt), 1) + '%)'; }).join(', '));
      if (top.length > 3) Lr.push('상위 3개 학교가 ' + nm + ' 합계(' + fmt(tt) + m.u + ')의 ' + fmt(pc(sum(top.slice(0, 3).map(function (r) { return r[6 + i0]; })), tt), 1) + '%');
      read(c5, Lr);
    })();

    regionalCards(cards, k0);

    var RM = [mSF, mTF, mFD, mCT, mCP].filter(function (mm) { return av(mm, ly); }).slice(0, 4);
    reportBtn(body, nmL + ' 대학 산학협력 현황(' + ly + '년 공시)', USR0(), lines, USR0(),
      [{ h: NK + ' 대학 산학협력 실적(' + ly + '년 공시)', head: ['지역', '산학협력 공시 학교'].concat(RM.map(function (mm) { return mm.nm; })), widths: [1.4, 1.2].concat(RM.map(function () { return 1.7; })),
        rows: UK().map(function (k) { return [bkL(k), fmt(nSch(k, ly))].concat(RM.map(function (mm) { return fmt(mv(mm, ly, k)); })); }).concat([['전국', fmt(natSch(ly))].concat(RM.map(function (mm) { return fmt(mv(mm, ly)); }))]), src: USR0() + (cutNote && ly === y0 ? '. ' + cutNote : '') }]);
  }
  /* 지역별 공시 통계: 대학알리미가 계산해 공개한 시도 값(학교구분·지표아이디마다 최근 공시연도 2~3개)을 그대로 보여 준다 */
  function uU(u) { return (u || '').replace(/^천원$/, '천 원').replace(/^백만원$/, '백만 원'); }
  /* 순위 해설(같은 값 묶기): 화면에 적는 자릿수로 반올림한 값이 같으면 같은 순위로 보고 '각'으로 묶는다. items [{name, v}] */
  function tieRank(items, focus, u, dd, what, nat, f) {
    var p = Math.pow(10, dd), r = function (v) { return Math.round(v * p) / p; };
    var it = items.map(function (x) { return { name: x.name, q: r(x.v) }; }).sort(function (a, b) { return b.q - a.q || (a.name < b.name ? -1 : 1); });
    var n = it.length, L = [], grp = [];
    if (!n) return L;
    it.forEach(function (x) { var g = grp[grp.length - 1]; if (g && g.q === x.q) g.n.push(x.name); else grp.push({ q: x.q, n: [x.name] }); });
    function gtxt(g) { return (g.n.length > 4 ? g.n.slice(0, 3).join('·') + ' 등 ' + g.n.length + '곳' : g.n.join('·')) + '(' + (g.n.length > 1 ? '각 ' : '') + f(g.q) + ')'; }
    var top = [], c = 0; for (var i = 0; i < grp.length && c < 3; i++) { top.push(grp[i]); c += grp[i].n.length; }
    var low = grp[grp.length - 1], NS = n + '개 시도';
    if (grp.length === 1) L.push(jo(what, '은', '는') + ' ' + NS + ' 모두 ' + f(low.q));
    else L.push(what + ' 상위는 ' + top.map(gtxt).join(', ') + (top.indexOf(low) < 0 ? ', 가장 낮은 곳은 ' + gtxt(low) : ''));
    var me = it.filter(function (x) { return x.name === focus; })[0], rn = nat != null ? r(nat) : null;
    if (me) {
      var rk = 1 + it.filter(function (x) { return x.q > me.q; }).length, same = it.filter(function (x) { return x.q === me.q; }).length;
      var s = jo(focus, '은', '는') + ' ' + NS + ' 가운데 **' + (same > 1 ? '공동 ' : '') + rk + '위**(' + f(me.q) + ')';
      if (rn != null) { var d = r(me.q - rn); s += d === 0 ? ', 전국(' + f(rn) + ')과 같음' : '로 전국(' + f(rn) + ')보다 ' + fmt(Math.abs(d), dd) + (u === '%' ? '%p' : u) + ' ' + (d > 0 ? '높음' : '낮음'); }
      L.push(s);
    }
    if (rn != null) { var hi = it.filter(function (x) { return x.q > rn; }).length, eq = it.filter(function (x) { return x.q === rn; }).length; L.push('전국 값보다 높은 곳은 ' + NS + ' 가운데 ' + hi + '곳' + (eq ? ', 같은 곳은 ' + eq + '곳' : '')); }
    return L;
  }
  function regionalCards(cards, k0) {
    var R = UA.reg && UA.reg.m || [];
    if (!R.length) return;
    var nm = k0, ops = [], seen = {};
    R.forEach(function (e) { if (!seen[e.key]) { seen[e.key] = 1; ops.push(e); } });
    if (!seen[st.ui]) st.ui = ops[0].key;
    var divs = R.filter(function (e) { return e.key === st.ui; });
    var e = divs.filter(function (x) { return x.div === st.ud; })[0] || divs.filter(function (x) { return x.divNm === '대학'; })[0] || divs[0]; st.ud = e.div;
    var ys = e.years, yl = ys[ys.length - 1], il = ys.length - 1, u = uU(e.u);
    var all = []; Object.keys(e.v).forEach(function (k) { e.v[k].forEach(function (v) { if (v != null) all.push(Math.abs(v)); }); });
    var mx = Math.max.apply(null, all), dd = mx >= 1000 ? 0 : Math.min(2, Math.max.apply(null, all.map(function (v) { var s = String(v); return s.indexOf('.') >= 0 ? s.split('.')[1].length : 0; })));
    function f(v) { return v == null ? '–' : fmt(v, dd) + u; }
    var c = card(cards, '대학 교육·연구 여건(지역별 공시 통계)', '대학알리미가 학교구분·지역별로 계산해 공개한 값을 그대로 보여 줍니다. 공시연도 ' + ys.join('·') + '년.' + (e.cnt ? ' 수를 센 지표라 시도 값을 더하면 전국 값입니다.' : ' 점선은 전국 값입니다.'), true);
    var ct = el('div', 'sh-ctl'); c.appendChild(ct);
    var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '지표 고르기');
    var grp = {}; ops.forEach(function (x) { if (!grp[x.sname]) { grp[x.sname] = el('optgroup'); grp[x.sname].label = x.sname; sel.appendChild(grp[x.sname]); } var o = el('option', null, x.nm + (x.u ? '(' + uU(x.u) + ')' : '')); o.value = x.key; if (x.key === st.ui) o.selected = true; grp[x.sname].appendChild(o); });
    sel.addEventListener('change', function () { st.ui = sel.value; redraw(); });
    ct.appendChild(sel);
    if (divs.length > 1) chips(ct, divs.map(function (x) { return [x.div, x.divNm]; }), e.div, function (v) { st.ud = v; redraw(); }, '학교구분');
    var nat = e.v['전국'] ? e.v['전국'][il] : null;
    var rows = KK().filter(function (k) { return e.v[k] && e.v[k][il] != null; }).map(function (k) { var a = e.v[k], n = e.n[k] || []; return { label: k, v: a[il], hi: k === k0, tip: ys.map(function (y, i) { return [y + '년 공시', f(a[i]) + (n[i] != null ? ' · ' + fmt(n[i]) + '곳' : '')]; }) }; }).sort(function (a, b) { return b.v - a.v; });
    var miss = KK().filter(function (k) { return !(e.v[k] && e.v[k][il] != null); });
    hbars(chartBox(c), rows, { fmt: f, ref: nat != null && !e.cnt ? { v: nat, label: '전국' } : null, name: e.nm, aria: '시도별 ' + e.nm });
    var hd = ['지역'].concat(ys.map(function (y) { return y + '년(' + (u || '값') + ')'; }), ys.map(function (y) { return y + '년 학교 수'; }));
    tableView(c, hd, ['전국', '수도권', '비수도권'].concat(KK()).filter(function (k) { return e.v[k] || e.n[k]; }).map(function (k) { return [k].concat(ys.map(function (y, i) { var v = (e.v[k] || [])[i]; return v == null ? '–' : fmt(v, dd); }), ys.map(function (y, i) { var n = e.n[k]; return n && n[i] != null ? fmt(n[i]) : '–'; })); }));
    csv(c, '대학알리미_지역별_공시통계_전체', ['영역', '지표', '단위', '지표아이디', '원자료 기능', '학교구분', '지역', '공시연도', '값', '학교 수', '비고'], function () {
      var out = []; R.forEach(function (x) { ['전국', '수도권', '비수도권'].concat(KK()).forEach(function (k) { if (!x.v[k] && !x.n[k]) return; x.years.forEach(function (y, i) { var v = (x.v[k] || [])[i], n = (x.n[k] || [])[i]; if (v == null && n == null) return; out.push([x.sname, x.nm, uU(x.u), x.id, x.fn, x.divNm, k, y, v == null ? '' : v, n == null ? '' : n, v == null ? '원자료에 값 없음' : x.won ? '원자료 원 단위 값 ÷ 1,000' : '']); }); }); }); return out;
    });
    src(c, USR('「' + e.fn + '」 지역별 통계(' + e.divNm + '), 지표 이름·단위는 원자료 주요지표 코드표(지표아이디 ' + e.id + ')' + (e.won ? '. 원자료 값이 원 단위라 1,000으로 나눠 천 원으로 적음' : '')));
    URP(c);
    (function () {
      var what = yl + '년 공시 ' + e.divNm + ' ' + e.nm, its = rows.map(function (r) { return { name: r.label, v: r.v }; });
      var Lr = e.cnt && nat ? sidoCountLines(its, nat, what, u, k0) : tieRank(its, k0, u, dd, what, nat, f);
      var a = e.v[k0];
      if (a && il > 0 && a[il] != null && a[il - 1] != null) {
        var g = Math.round((a[il] - a[il - 1]) * Math.pow(10, dd)) / Math.pow(10, dd);
        Lr.push(nm + ' 값은 ' + ys[il - 1] + '년 ' + f(a[il - 1]) + '에서 ' + yl + '년 ' + RO(f(a[il])) + (g === 0 ? ' 같음' : ' ' + fmt(Math.abs(g), dd) + (u === '%' ? '%p' : u) + ' ' + (g > 0 ? '높아짐' : '낮아짐')));
      }
      if (e.v['수도권'] && e.v['비수도권'] && e.v['수도권'][il] != null && e.v['비수도권'][il] != null) Lr.push('수도권 ' + f(e.v['수도권'][il]) + ', 비수도권 ' + f(e.v['비수도권'][il]));
      if (miss.length) Lr.push(miss.join('·') + ' ' + yl + '년 값은 원자료에 없음');
      read(c, Lr);
    })();
  }

  /* ── 틀 ─────────────────────────────────── */
  var TABS = [['', '산학연 한눈에'], ['lab', '연구소기업'], ['venture', '벤처기업'], ['innobiz', '혁신형 중소기업'], ['bi', '창업보육 입주기업'], ['rnd', '연구개발특구·출연연'], ['uni', '대학·산학협력']];
  var regInit = false;
  function show(param) {
    root = root || $('#sanhak-root'); if (!root) return;
    var raw = param || '';
    param = raw.split('/')[0];
    if (TABS.map(function (x) { return x[0]; }).indexOf(param) < 0) param = '';
    cur = param;
    if (!D) { load().then(function () { if (cur === param) show(raw); }, function () { if (window.GB && GB.ErrorFallback) GB.ErrorFallback(root, { title: '산학연 자료를 불러오지 못했습니다', onRetry: function () { show(raw); } }); else { root.textContent = ''; root.appendChild(el('p', 'note', '산학연 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')); } }); return; }
    if (param === 'uni' && !UA) { loadUni().then(function () { if (cur === param) show(raw); }, function () { root.textContent = ''; root.appendChild(el('p', 'note', '대학알리미 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')); }); return; }
    if (Q) { // 주소의 r=(시도) → 지역, 없으면(메뉴에서 들어옴) 마지막으로 고른 시도
      var hq = Q.hq(raw), g = Q.reg.get(), want = hq.r ? Q.short(hq.r) : (g && g !== '00' ? Q.short(g) : '');
      if (want && KK().indexOf(want) >= 0) { st.reg = want; Q.reg.set(want); }
      if (hq.g === 'reg' && param === 'venture') st.vg = 'reg'; // 지역 한 장에서 들어오면 그 시도 시군구 전체(assets/explore.js onePage)
      if (!regInit && /^[QHY]$/.test(Q.u0())) st.u = SCRT.u = Q.u0(); // 주소에 적힌 단위(공유 링크·자동 검증)
      regInit = true;
    }
    if (Q) Q.hset('sanhak' + (param ? '/' + param : ''), { r: Q.code(st.reg) || st.reg });
    root.textContent = '';
    var tabs = el('nav', 'ec-tabs'); tabs.setAttribute('aria-label', '산학연 정보 화면');
    var rq = Q ? '/r=' + encodeURIComponent(Q.code(st.reg) || st.reg) : '';
    TABS.forEach(function (x) { var a = el('a', 'ec-tab', x[1]); a.href = '#sanhak' + (x[0] ? '/' + x[0] : '') + (x[0] ? rq : ''); if (x[0] === param) a.setAttribute('aria-current', 'page'); tabs.appendChild(a); });
    root.appendChild(tabs);
    var body = el('div', 'ec-body'); root.appendChild(body);
    var view = param === 'venture' ? ventureView : param === 'innobiz' ? innobizView : param === 'lab' ? labView : param === 'bi' ? biView : param === 'rnd' ? rndView : param === 'uni' ? uniView : overview;
    try {
      SEEN = {};
      view(body);
      ghostCards(body, view);
    } catch (e) { body.appendChild(el('p', 'note', '화면을 그리지 못했습니다(' + e.message + ').')); if (window.console) console.error(e); }
    var nm = TABS.filter(function (x) { return x[0] === param; })[0][1], t = $('#sanhak-title'); if (t) t.textContent = nm;
    // 휴대폰 전체 메뉴: 산학연 바로 가기 가운데 지금 화면만 표시(site.js는 화면 이름 '#sanhak'만 맞춰 본다)
    V.$$('.msheet a[href^="#sanhak"]').forEach(function (a) { if (a.getAttribute('href') === '#sanhak' + (param ? '/' + param : '')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    document.title = nm + ' · 산학연 정보 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
  }
  function load() {
    if (D) return Promise.resolve(D);
    if (!loading) loading = fetch('data/sanhak/sanhak.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { D = d; return d; }, function (e) { loading = null; throw e; });
    return loading;
  }
  var rt = null, lastW = 0;
  window.addEventListener('resize', function () {
    if (!root || root.closest('.view').hidden) return;
    var w = root.clientWidth; if (Math.abs(w - lastW) < 40) return; lastW = w;
    clearTimeout(rt); rt = setTimeout(redraw, 200);
  });
  window.GBS = { show: show };
  // site.js가 먼저 화면을 띄운 경우
  var h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; }
  if (h === 'sanhak' || h.indexOf('sanhak/') === 0) show(h.slice(7)); // 탭과 주소 조건(r=…)까지
})();
