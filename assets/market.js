/* 증시·환율·금리(매일): 한국은행 경제통계시스템 일별 통계와 금융위원회 「주식시세정보」(원자료 한국거래소)로
   코스피·코스닥 지수, 거래대금·외국인 순매수, 환율, 시장금리, 유가증권·코스닥 전 종목 시세를 보여 준다.
   화면: #econ/market(지수·환율·금리·종목 시세), #econ/stock/종목코드(종목 하나). 홈 화면의 '오늘의 금융시장' 띠도 그린다.
   자료: data/market/daily.json(최근 3년), daily_long.json(3년보다 긴 기간을 고를 때만), stocks.json(가장 최근 거래일 전 종목),
         hist/연도/묶음.json(종목 하나를 열 때 그 종목이 든 묶음만). 모두 평일 하루 네 번 자동 갱신(.github/workflows/market.yml).
   해석 문장은 숫자의 크기와 방향만 말하고 원인은 단정하지 않는다. */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var S = V.S, T = V.T, tw = V.tw, el = V.el, $ = V.$;
  var Q = window.GBQ;
  var VER = '20261202e4';
  var DS = null, DL = null, SK = null, pD = null, pL = null, pS = null, HC = {};
  var st = { p: '1y', a: null, b: null, sp: '1y', sa: null, sb: null, cmp: 'px', q: '', m: '', sd: '', sgg: '', ind: '', ind2: '', kd: '', cap: '', mv: '', vl: '', ry: '', rg: '', o: 'cap', od: '', vw: 'base', pg: '50', n: 50, ima: [], ilog: false, sma: [], slog: false, cmpL: [] };
  var SRC_BOK = '한국은행 경제통계시스템(ECOS)';
  var SRC_FSC = '금융위원회 「주식시세정보」(공공데이터포털, 원자료 한국거래소)';
  var MK = ['유가증권', '코스닥'];
  var PRE = [['1m', '1개월', 1], ['3m', '3개월', 3], ['6m', '6개월', 6], ['1y', '1년', 12], ['3y', '3년', 36], ['5y', '5년', 60], ['10y', '10년', 120], ['20y', '20년', 240], ['all', '전체', 0]];

  /* ── 숫자·날짜 ─────────────────────────── */
  function fmt(n, d) { return n == null || !isFinite(n) ? '–' : Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function sg(x, d) { return x == null || !isFinite(x) ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x), d); }
  function dot(t) { return t ? t.slice(0, 4) + '.' + t.slice(4, 6) + '.' + t.slice(6, 8) : '–'; } // 2026.11.30
  function kd(t) { return t ? t.slice(0, 4) + '년 ' + (+t.slice(4, 6)) + '월 ' + (+t.slice(6, 8)) + '일' : '–'; } // 2026년 11월 30일
  function md(t) { return (+t.slice(4, 6)) + '월 ' + (+t.slice(6, 8)) + '일'; }
  function epo(t) { return Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8)) / 864e5; }
  function ofE(e) { var d = new Date(e * 864e5); return d.getUTCFullYear() + ('0' + (d.getUTCMonth() + 1)).slice(-2) + ('0' + d.getUTCDate()).slice(-2); }
  function back(t, months) { // t에서 몇 달 전 같은 날(그달에 그날이 없으면 말일)
    var y = +t.slice(0, 4), m = +t.slice(4, 6) - months, d = +t.slice(6, 8);
    while (m < 1) { m += 12; y--; }
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return y + ('0' + m).slice(-2) + ('0' + Math.min(d, last)).slice(-2);
  }
  function roP(w) { return window.GBR ? window.GBR.ro(w).slice(w.length) : '로'; } // 값 뒤 '으로/로'
  function josa(w, a, b) { var ch = String(w).charCodeAt(String(w).length - 1); return w + ((ch >= 0xAC00 && ch <= 0xD7A3 && (ch - 0xAC00) % 28) ? a : b); }
  function eok(v) { // 억 원 → '1조 7,799억 원' 꼴
    if (v == null || !isFinite(v)) return '–';
    var a = Math.abs(Math.round(v)), s = v < 0 ? '−' : '', jo = Math.floor(a / 10000), r = a % 10000;
    return s + (jo ? fmt(jo) + '조' + (r ? ' ' + fmt(r) + '억' : '') : fmt(r) + '억') + ' 원';
  }
  function eokS(v) { return v == null || !isFinite(v) ? '–' : Math.abs(v) >= 10000 ? fmt(v / 10000, 1) + '조' : fmt(v) + '억'; } // 표·그래프 칸용(원 생략)
  function eokT(tks) { // 눈금 여럿을 같은 단위로: 조(소수는 필요한 만큼) 또는 억
    var big = tks.some(function (t) { return Math.abs(t) >= 10000; }), k = big ? 10000 : 1, d = 0;
    while (d < 2 && tks.some(function (t) { var x = t / k * Math.pow(10, d); return Math.abs(x - Math.round(x)) > 1e-6; })) d++;
    return function (t) { return t === 0 ? '0' : (t < 0 ? '−' : '') + fmt(Math.abs(t) / k, d) + (big ? '조' : '억'); };
  }
  function won(v) { return v == null ? '–' : fmt(v) + '원'; }
  function pcls(x) { return x > 0 ? 'mk-up' : x < 0 ? 'mk-dn' : 'mk-eq'; }
  function arrow(x) { return x > 0 ? '▲' : x < 0 ? '▼' : '■'; }

  /* ── 자료 ─────────────────────────────── */
  function getJ(u) { if (window.GB && GB.json) return GB.json(u + '?v=' + VER, { cache: 'no-cache' }); return fetch(u + '?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); } // 늘 서버에 새 판인지 확인(하루 네 번 갱신, 서비스 워커도 저장하지 않음)
  function loadDaily() { if (DS) return Promise.resolve(DS); if (!pD) pD = getJ('data/market/daily.json').then(function (d) { DS = d; return d; }, function (e) { pD = null; throw e; }); return pD; }
  function loadLong() { if (DL) return Promise.resolve(DL); if (!pL) pL = getJ('data/market/daily_long.json').then(function (d) { DL = d; return d; }, function (e) { pL = null; throw e; }); return pL; }
  function loadStocks() { // 종목 시세 파일이 있다고 적혀 있을 때만(daily.json meta.stocks) 읽는다
    if (SK) return Promise.resolve(SK);
    if (!(window.GB && GB.vault && GB.vault.unlocked())) return Promise.resolve(null); // 종목 시세는 관리자 전용(한국거래소 원자료·재배포 금지)
    if (!pS) pS = loadDaily().then(function (d) { return d.meta && d.meta.stocks ? getJ('data/market/stocks.json').then(function (x) { SK = prep(x); return SK; }) : null; }).catch(function () { pS = null; return null; });
    return pS;
  }
  var LT = null, pT = null, WD = null, pW = null;
  function loadWorld() { if (WD) return Promise.resolve(WD); if (!pW) pW = getJ('data/market/world.json').then(function (d) { WD = d; return d; }, function (e) { pW = null; throw e; }); return pW; }
  function loadLatest() { if (LT) return Promise.resolve(LT); if (!pT) pT = getJ('data/market/latest.json').then(function (d) { LT = d; return d; }, function (e) { pT = null; throw e; }); return pT; }
  function shard(code) { var s = 0; for (var i = 0; i < code.length; i++) s += (i + 1) * code.charCodeAt(i); return s % ((SK && SK.meta.nshard) || 50); }
  function loadHist(code, y0, y1) { // 종목 하나의 종가(그해 묶음 파일들) → {t:[], v:[]}
    var ps = [];
    for (var y = y0; y <= y1; y++) (function (y) {
      var k = y + '/' + ('0' + shard(code)).slice(-2);
      if (!HC[k]) HC[k] = getJ('data/market/hist/' + k + '.json').catch(function () { return null; });
      ps.push(HC[k]);
    })(y);
    var A = window.Adj ? window.Adj.load() : Promise.resolve(null);
    return Promise.all(ps.concat([A])).then(function (all) {
      var t = [], v = [];
      all.slice(0, ps.length).forEach(function (d) { if (!d || !d.s[code]) return; d.d.forEach(function (x, i) { var c = d.s[code][i]; if (c != null) { t.push(x); v.push(c); } }); });
      return { t: t, v: window.Adj ? window.Adj.series(code, t, v) : v, raw: v }; // v: 수정주가, raw: 공표 종가
    });
  }
  function prep(d) { // 열 이름으로 찾기 쉽게
    var ix = {}; ['c', 'n', 'm', 'cl', 'vs', 'fr', 'op', 'hi', 'lo', 'vol', 'val', 'cap', 'sh', 'h52', 'l52', 'w1', 'm1', 'm3', 'm6', 'y1', 'ytd', 'sd', 'sgg', 'ind'].forEach(function (k, i) { ix[k] = i; });
    d.ix = ix; d.by = {};
    d.rows.forEach(function (r, i) { d.by[r[0]] = r; r.rk = i + 1; });
    var rkm = [0, 0]; d.rows.forEach(function (r) { r.rkm = ++rkm[r[2]]; }); // 시가총액 순(파일이 이미 시가총액 순)
    return d;
  }
  function ser(k) { var s = DS && DS.s[k]; return s && s.t.length ? s : null; }
  function serL(k) { var s = DL && DL.s[k]; return s && s.t.length ? s : ser(k); }
  function lastOf(s) { var n = s.t.length; return n ? { t: s.t[n - 1], v: s.v[n - 1], pt: n > 1 ? s.t[n - 2] : null, pv: n > 1 ? s.v[n - 2] : null } : null; }
  function bsearch(t, x) { var lo = 0, hi = t.length - 1, r = -1; while (lo <= hi) { var m = (lo + hi) >> 1; if (t[m] <= x) { r = m; lo = m + 1; } else hi = m - 1; } return r; } // x 이전(같은 날 포함) 마지막 위치
  function at(s, x) { var i = bsearch(s.t, x); return i < 0 ? null : s.v[i]; }
  function cut(s, a, b) {
    var t = [], v = []; if (!s) return { t: t, v: v };
    for (var i = 0; i < s.t.length; i++) { var x = s.t[i]; if (x >= a && x <= b && s.v[i] != null) { t.push(x); v.push(s.v[i]); } }
    if (s.step) { var k = bsearch(s.t, a); if (k >= 0 && s.t[k] < a) { t.unshift(a); v.unshift(s.v[k]); } } // 계단식(기준금리): 기간 첫날에 그때 값
    return { t: t, v: v, name: s.name, unit: s.unit, d: s.d, step: s.step };
  }
  function weekly(s, months) { // 계단식 계열 → 최근 몇 달을 7일 간격 값으로(작은 추이 그래프용)
    var l = s.t[s.t.length - 1], e1 = epo(l), e0 = epo(back(l, months || 36)), t = [], v = [];
    for (var e = e0; e <= e1; e += 7) { var x = ofE(e), y = at(s, x); if (y != null) { t.push(x); v.push(y); } }
    if (t[t.length - 1] !== l) { t.push(l); v.push(s.v[s.v.length - 1]); }
    return { t: t, v: v };
  }
  function lastChange(s) { // 계단식(기준금리): 마지막으로 바뀐 날과 그 전 값
    for (var i = s.t.length - 1; i > 0; i--) if (s.v[i] !== s.v[i - 1]) return { t: s.t[i], v: s.v[i], pv: s.v[i - 1] };
    return null;
  }

  /* ── 기간 ─────────────────────────────── */
  function preOf(p) { for (var i = 0; i < PRE.length; i++) if (PRE[i][0] === p) return PRE[i]; return null; }
  function span(p, a, b, end) { // [시작일, 끝일]
    if (a && b) return [a < b ? a : b, a < b ? b : a];
    var pr = preOf(p) || PRE[3];
    return [pr[2] ? back(end, pr[2]) : '19000101', end];
  }
  function spanLab(p, a, b) { if (a && b) return dot(a < b ? a : b) + '~' + dot(a < b ? b : a); var pr = preOf(p); return pr ? (pr[0] === 'all' ? '자료 전체 기간' : '최근 ' + pr[1]) : '최근 1년'; }
  function needLong(a) { var k = DS && DS.s.kospi; return !k || a < k.t[0]; }

  /* ── 그림 ─────────────────────────────── */
  function ticks(lo, hi, n) {
    var raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / mag;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag, out = [];
    for (var v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(8));
    return out;
  }
  function logTicks(lo, hi, n) { // 로그 눈금: 1·2·5(좁으면 1~9) × 10^k
    var k0 = Math.floor(Math.log10(lo)), k1 = Math.ceil(Math.log10(hi)), out = [], ms = (k1 - k0) <= 1 ? [1, 1.5, 2, 3, 4, 5, 6, 8] : (k1 - k0) <= 2 ? [1, 2, 3, 5] : [1, 2, 5];
    for (var k = k0; k <= k1; k++) ms.forEach(function (m) { var v = m * Math.pow(10, k); if (v >= lo && v <= hi) out.push(+v.toPrecision(6)); });
    while (out.length > n + 2) out = out.filter(function (x, i) { return i % 2 === 0; });
    return out;
  }
  function sma(v, n) { // 단순 이동평균(거래일 n개)
    var out = new Array(v.length), sum = 0;
    for (var i = 0; i < v.length; i++) { sum += v[i]; if (i >= n) sum -= v[i - n]; out[i] = i >= n - 1 ? sum / n : null; }
    return out;
  }
  function maSeries(full, a, b, n, cls) { // 긴 자료로 이동평균을 구한 뒤 기간만 잘라 냄
    var m = sma(full.v, n), t = [], v = [];
    for (var i = 0; i < full.t.length; i++) if (full.t[i] >= a && full.t[i] <= b && m[i] != null) { t.push(full.t[i]); v.push(m[i]); }
    return { name: n + '일 이동평균', t: t, v: v, cls: cls, thin: true };
  }
  var MAS = [[5, 'g3'], [20, 'g7'], [60, 'g8'], [120, 'g5'], [240, 'g2']];
  function tdNeed(tks) { for (var d = 0; d < 3; d++) if (tks.every(function (t) { return Math.abs(t * Math.pow(10, d) - Math.round(t * Math.pow(10, d))) < 1e-6; })) return d; return 3; }
  function wOf(box) { return Math.max(290, Math.round(box.clientWidth || 560)); }
  function xTicks(e0, e1) { // 가로 눈금: 기간 길이에 맞춰 주·달·분기·해
    var dd = e1 - e0, out = [], t0 = ofE(e0), y = +t0.slice(0, 4), m = +t0.slice(4, 6);
    if (dd <= 75) { for (var e = e0; e <= e1; e++) { var t = ofE(e); if (new Date(e * 864e5).getUTCDay() === 1) out.push([e, (+t.slice(4, 6)) + '.' + (+t.slice(6, 8))]); } if (out.length > 6) out = out.filter(function (x, i) { return i % 2 === 0; }); return out; }
    var stepM = dd <= 200 ? 1 : dd <= 420 ? 2 : dd <= 1200 ? 6 : dd <= 2600 ? 12 : dd <= 5500 ? 24 : 60;
    for (var k = 0; k < 400; k++) {
      var ee = Date.UTC(y, m - 1, 1) / 864e5;
      if (ee > e1) break;
      if (ee >= e0 && ((m - 1) % stepM === 0 || stepM === 1)) out.push([ee, stepM >= 12 ? String(y) : String(y).slice(2) + '.' + ('0' + m).slice(-2)]);
      m++; if (m > 12) { m = 1; y++; }
    }
    if (stepM >= 12) out = out.filter(function (x) { return +x[1] % stepM === 0 || stepM === 12; });
    return out;
  }
  function thin(xs, ys, px) { // 점이 화면 폭보다 훨씬 많으면 픽셀마다 처음·최저·최고·끝만(모양은 그대로)
    var n = xs.length; if (n <= px * 3) return null;
    var ox = [], oy = [], cur = null, b = null;
    function flush() { if (!b) return; var ids = [b.f, b.mn, b.mx, b.l].sort(function (a, c) { return a - c; }); ids.forEach(function (i, j) { if (j && i === ids[j - 1]) return; ox.push(xs[i]); oy.push(ys[i]); }); }
    for (var i = 0; i < n; i++) {
      var k = Math.round(xs[i]);
      if (k !== cur) { flush(); cur = k; b = { f: i, mn: i, mx: i, l: i }; }
      else { if (ys[i] < ys[b.mn]) b.mn = i; if (ys[i] > ys[b.mx]) b.mx = i; b.l = i; }
    }
    flush();
    return [ox, oy];
  }
  /* 일별 선 그래프: list [{name, t, v, cls, step}], o {h, d, unit, aria, ref:[{v,label}], tip(i,t) 추가 줄, fmtV} */
  function dchart(box, list, o) {
    o = o || {};
    list = list.filter(function (s) { return s && s.t && s.t.length; });
    if (!list.length) { box.appendChild(el('p', 'note', '고른 기간에는 자료가 없습니다.')); return null; }
    var e0 = Math.min.apply(null, list.map(function (s) { return epo(s.t[0]); })), e1 = Math.max.apply(null, list.map(function (s) { return epo(s.t[s.t.length - 1]); }));
    if (o.e0 != null) e0 = Math.min(e0, o.e0);
    if (e1 === e0) e1 = e0 + 1;
    var all = []; list.forEach(function (s) { s.v.forEach(function (x) { if (x != null) all.push(x); }); }); (o.ref || []).forEach(function (r) { all.push(r.v); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), LG = !!o.log && lo > 0;
    if (LG) { var r0 = Math.log10(lo), r1 = Math.log10(hi), pg = (r1 - r0) * 0.06 || 0.02; lo = Math.pow(10, r0 - pg); hi = Math.pow(10, r1 + pg); }
    else { var pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.04 || 1; lo -= pad; hi += pad; }
    var d = o.d == null ? 2 : o.d, u = o.unit || '', F = o.fmtV || function (x, dd) { return fmt(x, dd == null ? d : dd) + u; };
    var w = wOf(box), narrow = w < 520, h = o.h || (narrow ? 220 : 260), top = 14, bot = 26;
    var main = list.filter(function (s) { return !s.thin; }), nMain = main.length;
    var endLab = list.map(function (s) { return s.thin ? '' : (nMain > 1 ? s.name + ' ' : '') + F(s.v[s.v.length - 1], s.d); });
    var rw = narrow ? 10 : Math.min(190, Math.max.apply(null, endLab.map(function (x) { return tw(x, 12, 600); })) + 14);
    var tks = LG ? logTicks(lo, hi, narrow ? 4 : 6) : ticks(lo, hi, narrow ? 4 : 5), tdy = Math.max(o.tdy == null ? 0 : o.tdy, tdNeed(tks));
    var TF = o.tf || (o.tfOf ? o.tfOf(tks) : function (t) { return fmt(t, tdy); });
    var lw = Math.max.apply(null, tks.map(function (t) { return tw(TF(t), 12); })) + 12;
    var svg = S('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': o.aria || '' }, box);
    var x0 = lw, x1 = w - rw;
    function X(e) { return x0 + (e - e0) / (e1 - e0) * (x1 - x0); }
    var Lhi = LG ? Math.log10(hi) : 0, Llo = LG ? Math.log10(lo) : 0;
    function Y(v) { return LG ? top + (Lhi - Math.log10(Math.max(v, 1e-9))) / (Lhi - Llo) * (h - top - bot) : top + (hi - v) / (hi - lo) * (h - top - bot); }
    tks.forEach(function (t) { var y = Y(t); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, TF(t), '', 'end'); });
    if (LG) T(svg, x0 + 4, top + 10, '로그 눈금', '', 'start');
    var lastX = -1e9;
    xTicks(e0, e1).forEach(function (k) {
      var x = X(k[0]), lwd = tw(k[1], 12);
      S('line', { x1: x, x2: x, y1: h - bot, y2: h - bot + 4, 'class': 'axis' }, svg);
      if (x - lwd / 2 < lastX + 8 || x + lwd / 2 > w || x - lwd / 2 < 0) return;
      T(svg, x, h - 8, k[1], '', 'middle'); lastX = x + lwd / 2;
    });
    S('line', { x1: x0, x2: x1, y1: h - bot, y2: h - bot, 'class': 'axis' }, svg);
    (o.ref || []).forEach(function (r) { var y = Y(r.v); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'ref', 'stroke-dasharray': '4 3' }, svg); if (r.label) T(svg, x0 + 4, y - 5, r.label, 'strong', 'start'); });
    var pts = list.map(function (s) {
      var xs = s.t.map(function (t) { return X(epo(t)); }), ys = s.v.map(Y), th = s.step ? null : thin(xs, ys, x1 - x0), px = th ? th[0] : xs, py = th ? th[1] : ys, dp = '';
      for (var i = 0; i < px.length; i++) {
        if (!dp) dp = 'M' + px[i].toFixed(1) + ',' + py[i].toFixed(1);
        else if (s.step) dp += 'H' + px[i].toFixed(1) + 'V' + py[i].toFixed(1);
        else dp += 'L' + px[i].toFixed(1) + ',' + py[i].toFixed(1);
      }
      if (s.step && px.length) dp += 'H' + x1.toFixed(1);
      if (o.area && nMain === 1 && !s.thin) S('path', { d: dp + 'L' + px[px.length - 1].toFixed(1) + ',' + (h - bot) + 'L' + px[0].toFixed(1) + ',' + (h - bot) + 'Z', 'class': 'mk-area mk-area-' + (s.cls || 'b') }, svg);
      S('path', { d: dp, 'class': 'ec-l ' + (s.cls && /^g\d$/.test(s.cls) ? 'mk-l-' + s.cls : 'ec-l-' + (s.cls || 'b')) + (s.dash ? ' mk-dash' : '') + (s.thin ? ' mk-thin' : '') }, svg);
      return { xs: xs, ys: ys };
    });
    // 끝 값 이름표(겹치면 아래로 비킴)
    var labs = list.map(function (s, j) { return { j: j, y: pts[j].ys[pts[j].ys.length - 1], x: s.step ? x1 : pts[j].xs[pts[j].xs.length - 1] }; }).filter(function (L) { return !list[L.j].thin; }).sort(function (a, b) { return a.y - b.y; });
    var GAP = 17, prevY = -1e9; // 이름표 글자 높이(겹치지 않게 아래로 비키고, 아래로 넘치면 위로 올림)
    labs.forEach(function (L) { L.ly = Math.max(L.y + 4, prevY + GAP); prevY = L.ly; });
    var over = labs.length ? labs[labs.length - 1].ly - (h - bot + 4) : 0;
    if (over > 0) for (var q = labs.length - 1; q >= 0; q--) { var lim = q === labs.length - 1 ? h - bot + 4 : labs[q + 1].ly - GAP; if (labs[q].ly > lim) labs[q].ly = lim; }
    labs.forEach(function (L) {
      var s = list[L.j]; S('circle', { cx: L.x, cy: L.y, r: 3.2, 'class': 'ec-dot ' + (s.cls && /^g\d$/.test(s.cls) ? 'mk-d-' + s.cls : 'ec-d-' + (s.cls || 'b')) }, svg);
      if (narrow) return;
      T(svg, x1 + 8, L.ly, endLab[L.j], 'strong', 'start');
    });
    // 마우스·손가락: 그날 값
    var hv = S('g', { 'class': 'mk-hover' }, svg), vl = S('line', { x1: 0, x2: 0, y1: top, y2: h - bot, 'class': 'mk-vline' }, hv), dots = list.map(function (s) { return S('circle', { r: 3.6, 'class': 'ec-dot ' + (s.cls && /^g\d$/.test(s.cls) ? 'mk-d-' + s.cls : 'ec-d-' + (s.cls || 'b')) }, hv); });
    hv.style.display = 'none';
    var cover = S('rect', { x: x0, y: top, width: Math.max(1, x1 - x0), height: h - top - bot, fill: 'transparent', tabindex: '0', 'aria-label': (o.aria || '그래프') + ' 값 보기(좌우 화살표)' }, svg);
    var ref = list[0], curI = ref.t.length - 1;
    function showAt(i) {
      i = Math.max(0, Math.min(ref.t.length - 1, i)); curI = i;
      var t = ref.t[i], sx = X(epo(t)), rows = [];
      vl.setAttribute('x1', sx); vl.setAttribute('x2', sx); hv.style.display = '';
      list.forEach(function (s, j) {
        var k = bsearch(s.t, t); if (k < 0) { dots[j].style.display = 'none'; return; }
        dots[j].style.display = ''; dots[j].setAttribute('cx', s.step ? sx : X(epo(s.t[k]))); dots[j].setAttribute('cy', Y(s.v[k]));
        rows.push([s.name, F(s.v[k], s.d)]);
      });
      if (o.tip) rows = rows.concat(o.tip(i, t) || []);
      var bw = box.getBoundingClientRect(), sr = svg.getBoundingClientRect(), k2 = sr.width / w;
      V.showTip(box, { title: o.ttl ? o.ttl(t) : kd(t), rows: rows }, sx * k2 + (sr.left - bw.left), Y(ref.v[i]) * k2 + (sr.top - bw.top));
    }
    function hide() { hv.style.display = 'none'; V.hideTip(box); }
    cover.addEventListener('pointermove', function (e) {
      var sr = svg.getBoundingClientRect(), x = (e.clientX - sr.left) * w / sr.width, ee = e0 + (x - x0) / (x1 - x0) * (e1 - e0);
      var i = bsearch(ref.t, ofE(Math.round(ee))); if (i < ref.t.length - 1 && i >= 0 && Math.abs(epo(ref.t[i + 1]) - ee) < Math.abs(epo(ref.t[i]) - ee)) i++;
      showAt(Math.max(0, i));
    });
    cover.addEventListener('pointerleave', hide); cover.addEventListener('blur', hide);
    cover.addEventListener('focus', function () { showAt(curI); });
    cover.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); showAt(curI + (e.key === 'ArrowLeft' ? -1 : 1)); } });
    return svg;
  }
  /* 막대(외국인 순매수): 6개월보다 길면 달마다 합친다 */
  function dbars(box, s, o) {
    o = o || {};
    if (!s || !s.t.length) { box.appendChild(el('p', 'note', '고른 기간에는 자료가 없습니다.')); return; }
    var days = epo(s.t[s.t.length - 1]) - epo(s.t[0]), mon = days > 200, t = [], v = [], lab = [];
    if (mon) { var m = {}; s.t.forEach(function (x, i) { var k = x.slice(0, 6); if (!(k in m)) { m[k] = t.length; t.push(k); v.push(0); } v[m[k]] += s.v[i]; }); lab = t.map(function (k) { return k.slice(0, 4) + '년 ' + (+k.slice(4)) + '월(합계)'; }); }
    else { t = s.t.slice(); v = s.v.slice(); lab = t.map(kd); }
    var w = wOf(box), narrow = w < 520, h = o.h || (narrow ? 200 : 230), top = 12, bot = 26;
    var lo = Math.min(0, Math.min.apply(null, v)), hi = Math.max(0, Math.max.apply(null, v)); if (hi === lo) hi = lo + 1;
    var pad = (hi - lo) * 0.08; lo -= lo < 0 ? pad : 0; hi += hi > 0 ? pad : 0;
    var tks = ticks(lo, hi, narrow ? 4 : 5), TF = eokT(tks), lw = Math.max.apply(null, tks.map(function (x) { return tw(TF(x), 12); })) + 12;
    var svg = S('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': o.aria || '' }, box);
    var x0 = lw, x1 = w - 8, n = t.length, bw = (x1 - x0) / n;
    function Y(x) { return top + (hi - x) / (hi - lo) * (h - top - bot); }
    tks.forEach(function (x) { var y = Y(x); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': x === 0 ? 'axis' : 'grid' }, svg); T(svg, x0 - 6, y + 4, TF(x), '', 'end'); });
    var e0 = mon ? Date.UTC(+t[0].slice(0, 4), +t[0].slice(4, 6) - 1, 1) / 864e5 : epo(t[0]), e1 = mon ? Date.UTC(+t[n - 1].slice(0, 4), +t[n - 1].slice(4, 6), 0) / 864e5 : epo(t[n - 1]), lastX = -1e9;
    xTicks(e0, e1).forEach(function (k) {
      var kt = ofE(k[0]), i = mon ? t.indexOf(kt.slice(0, 6)) : bsearch(t, kt); if (i < 0) return;
      var x = x0 + (i + 0.5) * bw, lwd = tw(k[1], 12);
      if (x - lwd / 2 < lastX + 8 || x + lwd / 2 > w) return;
      T(svg, x, h - 8, k[1], '', 'middle'); lastX = x + lwd / 2;
    });
    var y0 = Y(0);
    v.forEach(function (x, i) {
      var y = Y(x), r = S('rect', { x: x0 + i * bw + Math.min(1, bw * 0.15), y: Math.min(y, y0), width: Math.max(0.6, bw - Math.min(2, bw * 0.3)), height: Math.max(0.5, Math.abs(y0 - y)), 'class': x >= 0 ? 'mk-bar-up' : 'mk-bar-dn' }, svg);
      V.bindTip(box, r, function () { return { title: lab[i], rows: [[o.name || '순매수', eok(x)]] }; });
    });
    return { mon: mon, t: t, v: v };
  }
  function spark(box, s, cls, n) {
    var k0 = Math.max(0, s.t.length - (n || 250)), v = s.v.slice(k0), w = 120, h = 34;
    if (v.length < 2) return;
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v); if (hi === lo) { hi += 1; lo -= 1; }
    var svg = S('svg', { viewBox: '0 0 ' + w + ' ' + h, 'class': 'ec-spark', 'aria-hidden': 'true', preserveAspectRatio: 'none' }, box), d = '';
    v.forEach(function (x, i) { var X = 2 + i / (v.length - 1) * (w - 6), Y = 3 + (hi - x) / (hi - lo) * (h - 6); d += (d ? 'L' : 'M') + X.toFixed(1) + ',' + Y.toFixed(1); });
    S('path', { d: d + 'L' + (w - 4) + ',' + h + 'L2,' + h + 'Z', 'class': 'ec-sp-a ec-area-' + cls }, svg);
    S('path', { d: d, 'class': 'ec-l ec-l-' + cls, 'vector-effect': 'non-scaling-stroke' }, svg);
    S('circle', { cx: w - 4, cy: 3 + (hi - v[v.length - 1]) / (hi - lo) * (h - 6), r: 2.6, 'class': 'ec-dot ec-d-' + cls }, svg);
  }

  /* ── 화면 조각 ─────────────────────────── */
  function card(parent, title, sub, wide, id) {
    var c = el('section', 'chart-card ec-card' + (wide ? ' wide' : '')); if (id) c.id = id;
    var top = el('div', 'card-top'); top.appendChild(el('h4', null, title)); c.appendChild(top);
    if (sub) c.appendChild(el('p', 'sub', sub));
    parent.appendChild(c);
    return c;
  }
  function chartBox(c) { var b = el('div', 'chart'); c.appendChild(b); return b; }
  function legend(c, items) {
    var lg = el('div', 'legend');
    items.forEach(function (it) { var s = el('span'); s.appendChild(el('i', 'line ' + (/^g\d$/.test(it[1]) ? 'mk-lg-' + it[1] : 'ec-lg-' + it[1]))); s.appendChild(document.createTextNode(it[0])); lg.appendChild(s); });
    c.appendChild(lg);
  }
  function src(c, text) { c.appendChild(el('p', 'src', text)); }
  function read(c, lines, title) { if (window.GBR) window.GBR.box(c, lines, title ? { title: title } : null); }
  function csvBtn(c, name, head, rows) {
    var top = c.querySelector(':scope > .card-top') || c;
    var b = el('button', 'csv', 'CSV'); b.type = 'button'; b.title = '이 자료를 CSV로 내려받기'; b.setAttribute('aria-label', name + ' CSV 내려받기');
    b.addEventListener('click', function () {
      var go = function (rs) {
        var lines = [head].concat(rs).map(function (r) { return r.map(function (x) { x = x == null ? '' : String(x); return /[",\r\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(','); });
        var url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        var a = el('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
      };
      var rs = typeof rows === 'function' ? rows() : rows;
      if (rs && typeof rs.then === 'function') { b.disabled = true; rs.then(function (x) { b.disabled = false; go(x); }, function () { b.disabled = false; }); } else go(rs);
    });
    top.appendChild(b);
  }
  function csvDaily(keys, long) { // 일별 계열 여럿 → 날짜마다 한 줄
    var get = long ? serL : ser, ts = {}, maps = keys.map(function (k) { var s = get(k), m = {}; if (s) s.t.forEach(function (t, i) { ts[t] = 1; m[t] = s.v[i]; }); return m; });
    return Object.keys(ts).sort().map(function (t) { return [dot(t)].concat(maps.map(function (m) { return m[t] == null ? '' : m[t]; })); });
  }
  function kpi(grid, o) {
    var k = el(o.href ? 'a' : 'article', 'ec-kpi' + (o.href ? ' mk-kpi-link' : ''));
    if (o.href) { k.href = o.href; if (o.onClick) k.addEventListener('click', o.onClick); }
    var hd = el('div', 'ec-kpi-h'); hd.appendChild(el('span', 'ec-kpi-l', o.label)); hd.appendChild(el('span', 'ec-kpi-t', o.when)); k.appendChild(hd);
    var vv = el('p', 'ec-kpi-v'); vv.appendChild(document.createTextNode(o.value)); if (o.unit) vv.appendChild(el('small', null, o.unit)); k.appendChild(vv);
    var dl = el('p', 'ec-kpi-d ' + (o.dir > 0 ? 'up' : o.dir < 0 ? 'dn' : 'eq') + (o.kr ? ' ' + pcls(o.dir) : ''));
    dl.appendChild(el('span', 'ec-arr', arrow(o.dir))); dl.appendChild(document.createTextNode(o.delta)); k.appendChild(dl);
    if (o.s) spark(k, o.s, o.cls || 'b', o.n);
    if (o.src) k.appendChild(el('p', 'ec-kpi-s', o.src));
    grid.appendChild(k);
    return k;
  }
  /* 일별 지표 카드 하나에 들어갈 값(전일·1년 전 대비) */
  function tile(k) {
    var s = ser(k); if (!s) return null;
    var l = lastOf(s); if (!l) return null;
    var y1 = at(s, back(l.t, 12)), o = { s: s, l: l, y1: y1 };
    if (s.step) { var ch = lastChange(s); o.ch = ch; }
    return o;
  }
  var TL = {
    kospi: { label: '코스피', u: '', d: 2, kr: 1, cls: 'b', src: '종가(1980.1.4 = 100)' },
    kosdaq: { label: '코스닥', u: '', d: 2, kr: 1, cls: 'a', src: '종가(1996.7.1 = 1,000)' },
    usd: { label: '원/달러 환율', u: '원', d: 1, cls: 'b', src: '매매기준율' },
    jpy: { label: '원/100엔 환율', u: '원', d: 2, cls: 'a', src: '매매기준율' },
    ktb3: { label: '국고채 3년', u: '%', d: 3, cls: 'b', src: '연 수익률(장외 시가평가)' },
    base: { label: '한국은행 기준금리', u: '%', d: 2, cls: 'a', src: '연 이자율' }
  };
  function tileKpi(grid, k, href, onClick) {
    var x = tile(k), m = TL[k]; if (!x) return null;
    var l = x.l, o = { label: m.label, value: fmt(l.v, m.d), unit: m.u, s: x.s, cls: m.cls, src: m.src, href: href, onClick: onClick, kr: m.kr };
    if (x.s.step) {
      o.when = dot(l.t) + ' 기준'; o.dir = x.ch ? x.ch.v - x.ch.pv : 0;
      o.delta = x.ch ? dot(x.ch.t) + ' ' + fmt(x.ch.pv, 2) + '% → ' + fmt(x.ch.v, 2) + '%(' + sg(x.ch.v - x.ch.pv, 2) + '%p)' : '변동 없음';
      o.s = weekly(x.s, 36); o.n = 200;
    } else {
      var dv = l.pv == null ? null : l.v - l.pv;
      o.when = dot(l.t) + (m.kr ? ' 종가' : '');
      o.dir = dv || 0;
      o.delta = dv == null ? '–' : m.u === '%' ? '전일 대비 ' + sg(dv * 100, 1) + 'bp' : '전일 대비 ' + sg(dv, m.d) + m.u + '(' + sg(dv / l.pv * 100, 2) + '%)';
      if (x.y1 != null && m.u !== '%') o.delta += ' · 1년 ' + sg((l.v / x.y1 - 1) * 100, 1) + '%';
      o.n = 250;
    }
    return kpi(grid, o);
  }

  function maOpts(box, getMa, setMa, getLog, setLog, ns) { // 그래프 안 보기 단추(바로 반영): 이동평균선 여러 개 + 로그 눈금
    var g = el('div', 'ec-chips mk-chipset'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', '이동평균선');
    g.appendChild(el('span', 'mk-chips-l', '이동평균선'));
    ns.forEach(function (n) {
      var m = MAS.filter(function (x) { return x[0] === n; })[0], b = el('button', 'ec-chip mk-ma-chip'); b.type = 'button';
      var sw = el('i', 'mk-sw mk-lg-' + m[1]); b.appendChild(sw); b.appendChild(document.createTextNode(n + '일'));
      b.setAttribute('aria-pressed', getMa().indexOf(n) >= 0 ? 'true' : 'false');
      b.addEventListener('click', function () { var cur = getMa().slice(), i = cur.indexOf(n); if (i >= 0) cur.splice(i, 1); else cur.push(n); cur.sort(function (a, c) { return a - c; }); b.setAttribute('aria-pressed', i >= 0 ? 'false' : 'true'); setMa(cur); });
      g.appendChild(b);
    });
    var lb = el('button', 'ec-chip'); lb.type = 'button'; lb.textContent = '로그 눈금'; lb.title = '오르내림을 비율로 보기(긴 기간에 알맞음)'; lb.setAttribute('aria-pressed', getLog() ? 'true' : 'false');
    lb.addEventListener('click', function () { var v = !getLog(); lb.setAttribute('aria-pressed', v ? 'true' : 'false'); setLog(v); });
    var g2 = el('div', 'ec-chips mk-chipset'); g2.appendChild(el('span', 'mk-chips-l', '눈금')); g2.appendChild(lb);
    box.appendChild(g); box.appendChild(g2);
  }

  /* ── 증시·환율·금리 화면 ─────────────────── */
  var root = null, cur = '';
  function view(body, raw, keep) { // econ.js 가 「증시·환율·금리」 탭에서 부른다. raw: 'market/…' 또는 'stock/005930/…'. keep: 주소 조건을 다시 읽지 않음(조회 뒤 다시 그리기)
    root = body; cur = raw;
    var parts = raw.split('/'), q = Q && !keep ? Q.hq(raw) : {};
    if (q.p) { var ab = q.p.split('-'); if (/^\d{8}$/.test(ab[0]) && /^\d{8}$/.test(ab[1] || '')) { if (parts[0] === 'stock') { st.sa = ab[0]; st.sb = ab[1]; } else { st.a = ab[0]; st.b = ab[1]; } } else if (preOf(q.p)) { if (parts[0] === 'stock') { st.sp = q.p; st.sa = st.sb = null; } else { st.p = q.p; st.a = st.b = null; } } }
    if (parts[0] !== 'stock') Object.keys(HK).forEach(function (k) { if (q[HK[k]] != null) st[k] = q[HK[k]]; });
    body.appendChild(el('p', 'note', '시장 자료를 불러오는 중입니다.'));
    var need = [loadDaily(), loadStocks()];
    Promise.all(need).then(function () {
      if (root !== body || cur !== raw) return;
      var e = span(st.p, st.a, st.b, DS.s.kospi.t[DS.s.kospi.t.length - 1]);
      var lng = parts[0] === 'stock' ? Promise.resolve() : needLong(e[0]) ? loadLong() : Promise.resolve();
      return lng.then(function () {
        if (root !== body || cur !== raw) return;
        body.textContent = '';
        try { if (parts[0] === 'stock') stockView(body, parts[1] || ''); else marketView(body); }
        catch (err) { body.appendChild(el('p', 'note', '화면을 그리지 못했습니다(' + err.message + ').')); if (window.console) console.error(err); }
      });
    }, function () { body.textContent = ''; body.appendChild(el('p', 'note', '시장 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')); });
  }
  function redraw() { if (!root) return; var y = window.scrollY, b = root; b.textContent = ''; view(b, cur, true); setTimeout(function () { window.scrollTo(0, y); }, 80); }
  var HK = { q: 'q', m: 'm', sd: 'r', sgg: 'g', ind: 'i', ind2: 'i2', kd: 'k', cap: 'c', mv: 'mv', vl: 'vl', ry: 'ry', rg: 'rg', o: 'o', od: 'od', vw: 'cols', pg: 'n' }; // 주소에 남기는 목록 조건(v= 는 카드 보기 설정이 씀)
  function mHash() {
    if (!Q) return;
    var o = { p: st.a ? st.a + '-' + st.b : st.p === '1y' ? '' : st.p };
    Object.keys(HK).forEach(function (k) { var v = st[k]; if ((k === 'o' && v === 'cap') || (k === 'vw' && v === 'base') || (k === 'pg' && v === '50')) v = ''; o[HK[k]] = v || ''; });
    Q.hset('econ/market', o);
  }
  function periodRow(parent, key, get, set, ends, onApply, describe) { // 기간 빠른 단추 + 직접 고르기(날짜) + 「조회」
    var w = el('div', 'ec-cond mk-cond'), row = el('div', 'mk-prow'); w.appendChild(row);
    row.appendChild(el('span', 'ec-bar-l', '기간'));
    var g = el('div', 'qp-pre'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', '기간 빨리 고르기');
    var cv = get(), chips = [];
    PRE.forEach(function (p) {
      if (p[2] && back(ends[1], p[2]) < ends[0]) return; // 자료보다 긴 기간은 '전체'와 같아 뺀다
      var b = el('button', 'qp-chip', p[1]); b.type = 'button'; b.setAttribute('data-v', p[0]); b.setAttribute('aria-pressed', !cv.a && cv.p === p[0] ? 'true' : 'false');
      chips.push(b); g.appendChild(b);
    });
    row.appendChild(g);
    var own = el('div', 'qp-own mk-own'); own.appendChild(el('span', 'qp-l', '직접 고르기'));
    var i0 = el('input', 'ec-sel mk-date'), i1 = el('input', 'ec-sel mk-date'); i0.type = i1.type = 'date';
    i0.setAttribute('aria-label', '시작일'); i1.setAttribute('aria-label', '끝일');
    var iso = function (t) { return t.slice(0, 4) + '-' + t.slice(4, 6) + '-' + t.slice(6, 8); }, un = function (x) { return String(x || '').replace(/-/g, ''); };
    var sp = span(cv.p, cv.a, cv.b, ends[1]); i0.value = iso(sp[0] < ends[0] ? ends[0] : sp[0]); i1.value = iso(sp[1]);
    i0.min = i1.min = iso(ends[0]); i0.max = i1.max = iso(ends[1]);
    own.appendChild(i0); own.appendChild(el('span', 'qp-t', '~')); own.appendChild(i1);
    w.appendChild(own);
    var goRow = el('div', 'mk-go'); w.appendChild(goRow);
    parent.appendChild(w);
    function pend(fn) { if (Q && Q.later) Q.later(g, fn, true); else fn(); }
    g.addEventListener('click', function (e) {
      var b = e.target.closest('.qp-chip'); if (!b) return;
      chips.forEach(function (c) { c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); });
      var v = b.getAttribute('data-v'), s2 = span(v, null, null, ends[1]); i0.value = iso(s2[0] < ends[0] ? ends[0] : s2[0]); i1.value = iso(s2[1]);
      pend(function () { set({ p: v, a: null, b: null }); onApply(); });
    });
    function own2() {
      var a = un(i0.value), b = un(i1.value); if (!/^\d{8}$/.test(a) || !/^\d{8}$/.test(b)) return;
      chips.forEach(function (c) { c.setAttribute('aria-pressed', 'false'); });
      pend(function () { set({ p: null, a: a < b ? a : b, b: a < b ? b : a }); onApply(); });
    }
    i0.addEventListener('change', own2); i1.addEventListener('change', own2);
    if (Q && Q.bar) Q.bar(goRow, { key: key, apply: onApply, describe: describe });
    else { var bt = el('button', 'q-go', '조회'); bt.type = 'button'; bt.addEventListener('click', onApply); goRow.appendChild(bt); }
    return w;
  }

  function marketView(body) {
    var K = DS.s.kospi, kEnd = K.t[K.t.length - 1], fEnd = DS.s.usd.t[DS.s.usd.t.length - 1];
    var lastDay = kEnd > fEnd ? kEnd : fEnd;
    var sp = span(st.p, st.a, st.b, lastDay);
    var get = function (k) { var s = sp[0] < (DS.s[k] ? DS.s[k].t[0] : '0') && DL ? DL.s[k] : DS.s[k]; return s ? cut(s, sp[0], sp[1]) : null; };
    // 머리: 요약 문장 + 지표 카드
    var hero = el('section', 'ec-hero mk-hero'), ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', '금융시장 매일 · ' + DS.meta.built.replace(/-/g, '.') + ' 갱신'));
    ht.appendChild(el('h3', null, SK ? '주가지수·환율·금리와 종목 시세를 한 화면에' : '주가지수·환율·금리를 날마다'));
    var ul = el('ul', 'ec-sum'); summary().forEach(function (x) { ul.appendChild(el('li', null, x)); }); ht.appendChild(ul);
    var hdl = el('div', 'ec-hero-dl'); hdl.appendChild(el('span', null, '일별 지표 17개(1995년부터)')); ht.appendChild(hdl);
    var hc = el('div', 'mk-hcsv'); hdl.appendChild(hc);
    csvBtn(hdl, '금융시장_일별_한국은행', ['날짜'].concat(Object.keys(DS.s).map(function (k) { return DS.s[k].name + '(' + DS.s[k].unit + ')'; })), function () { return loadLong().then(function () { return csvDaily(Object.keys(DS.s), true); }); });
    hero.appendChild(ht);
    var grid = el('div', 'ec-kpis');
    function jump(id) { return function (e) { e.preventDefault(); var t = document.getElementById(id); if (t && Q && Q.scrollTo) Q.scrollTo(t); else if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; }
    tileKpi(grid, 'kospi', '#econ/market', jump('mk-idx'));
    tileKpi(grid, 'kosdaq', '#econ/market', jump('mk-idx'));
    tileKpi(grid, 'usd', '#econ/market', jump('mk-fx'));
    tileKpi(grid, 'jpy', '#econ/market', jump('mk-fx'));
    tileKpi(grid, 'ktb3', '#econ/market', jump('mk-rate'));
    tileKpi(grid, 'base', '#econ/market', jump('mk-rate'));
    hero.appendChild(grid);
    body.appendChild(hero);
    if (SK) body.appendChild(stockJump());

    periodRow(body, 'market', function () { return { p: st.p, a: st.a, b: st.b }; }, function (v) { st.p = v.p; st.a = v.a; st.b = v.b; },
      ['19950103', lastDay], function () { mHash(); redraw(); }, function () { return spanLab(st.p, st.a, st.b) + '(' + dot(sp[0] < '19950103' ? '19950103' : sp[0]) + '~' + dot(sp[1]) + ')'; });
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);
    var winL = spanLab(st.p, st.a, st.b);

    // 1. 주가지수(이동평균선·로그 눈금 고르기)
    var c1 = card(cards, '코스피·코스닥 지수', '날마다의 종가입니다. 두 지수는 기준(코스피 1980.1.4 = 100, 코스닥 1996.7.1 = 1,000)이 달라 따로 그립니다. 이동평균선과 로그 눈금을 켜고 끌 수 있고, 그래프에 마우스나 손가락을 올리면 그날 값이 나옵니다.', true, 'mk-idx');
    var opt1 = el('div', 'mk-opts'); c1.appendChild(opt1);
    var two = el('div', 'mk-two'); c1.appendChild(two);
    var rd1 = el('div'); c1.appendChild(rd1);
    function drawIdx() {
      two.textContent = ''; rd1.textContent = ''; var L1 = [];
      [['kospi', '코스피', 'b'], ['kosdaq', '코스닥', 'a']].forEach(function (f) {
        var s = get(f[0]), full = (DL && DL.s[f[0]]) || DS.s[f[0]], box = el('div', 'mk-sub'); two.appendChild(box);
        box.appendChild(el('p', 'mk-sub-t', f[1]));
        var list = [{ name: f[1], t: s.t, v: s.v, cls: f[2] }];
        (st.ima || []).forEach(function (n) { var m = MAS.filter(function (x) { return x[0] === n; })[0]; if (m && s.t.length) list.push(maSeries(full, s.t[0], s.t[s.t.length - 1], n, m[1])); });
        dchart(chartBox(box), list, { d: 2, h: 220, area: !st.ilog, log: st.ilog, aria: f[1] + ' 지수 일별 종가', tip: function (i) { return i > 0 ? [['전일 대비', sg((s.v[i] / s.v[i - 1] - 1) * 100, 2) + '%']] : []; } });
        L1 = L1.concat(trendLines(f[1], s, 2, ''));
        (st.ima || []).forEach(function (n) { var mm = sma(full.v, n), k = full.t.length - 1; if (mm[k] != null) L1.push(kd(full.t[k]) + ' ' + josa(f[1], '은', '는') + ' ' + n + '일 이동평균(' + fmt(mm[k], 2) + ')보다 ' + fmt(Math.abs((full.v[k] / mm[k] - 1) * 100), 1) + '% ' + (full.v[k] >= mm[k] ? '위' : '아래')); });
      });
      if (window.GBR) window.GBR.box(rd1, L1);
      if (st.ima && st.ima.length) legend(rd1, st.ima.map(function (n) { var m = MAS.filter(function (x) { return x[0] === n; })[0]; return [n + '일 이동평균', m[1]]; }));
    }
    maOpts(opt1, function () { return st.ima || []; }, function (v) { st.ima = v; drawIdx(); }, function () { return !!st.ilog; }, function (v) { st.ilog = v; drawIdx(); }, [20, 60, 120, 240]);
    drawIdx();
    src(c1, '자료: ' + SRC_BOK + ' 「주식시장(일)」(802Y001), 원자료 한국거래소. 이동평균은 그날까지 거래일 n개 종가의 단순평균');
    csvBtn(c1, '코스피_코스닥_일별', ['날짜', '코스피', '코스닥'], function () { return loadLong().then(function () { return csvDaily(['kospi', 'kosdaq'], true); }); });

    // 2. 거래대금
    var c2 = card(cards, '시장별 거래대금', '하루 동안 사고판 주식의 금액(억 원)입니다.', false, 'mk-val');
    var sv = [get('kospi_val'), get('kosdaq_val')];
    dchart(chartBox(c2), [{ name: '유가증권', t: sv[0].t, v: sv[0].v, cls: 'b', d: 0 }, { name: '코스닥', t: sv[1].t, v: sv[1].v, cls: 'a', d: 0 }], { d: 0, fmtV: function (x) { return eok(x); }, tfOf: eokT, aria: '시장별 거래대금' });
    legend(c2, [['유가증권시장', 'b'], ['코스닥시장', 'a']]);
    var L2 = [];
    [['유가증권시장', sv[0]], ['코스닥시장', sv[1]]].forEach(function (x) {
      var s = x[1]; if (!s.t.length) return; var avg = s.v.reduce(function (a, b) { return a + b; }, 0) / s.v.length, mx = s.v.indexOf(Math.max.apply(null, s.v));
      L2.push(kd(s.t[s.t.length - 1]) + ' ' + x[0] + ' 거래대금은 **' + eok(s.v[s.v.length - 1]) + '**' + roP(eok(s.v[s.v.length - 1])) + ', ' + winL + ' 하루 평균(' + eok(avg) + ')의 ' + fmt(s.v[s.v.length - 1] / avg * 100, 0) + '% 수준');
      L2.push(winL + ' 가운데 ' + x[0] + ' 거래대금이 가장 많았던 날은 ' + kd(s.t[mx]) + '(' + eok(s.v[mx]) + ')');
    });
    read(c2, L2);
    src(c2, '자료: ' + SRC_BOK + ' 「주식시장(일)」(802Y001)');
    csvBtn(c2, '시장별_거래대금_일별', ['날짜', '유가증권시장 거래대금(억 원)', '코스닥시장 거래대금(억 원)'], function () { return loadLong().then(function () { return csvDaily(['kospi_val', 'kosdaq_val'], true); }); });

    // 3. 외국인 순매수
    var c3 = card(cards, '외국인 순매수', '외국인 투자자가 산 금액에서 판 금액을 뺀 값입니다. 6개월보다 긴 기간은 달마다 합쳐 그립니다.', false, 'mk-frn');
    var sel = el('div', 'ec-chips'); c3.appendChild(sel);
    var fBox = chartBox(c3), fk = st.fk || 'kospi_frn';
    function drawF() {
      fBox.textContent = ''; var s = get(fk), r = dbars(fBox, s, { name: fk === 'kospi_frn' ? '유가증권시장' : '코스닥시장', aria: '외국인 순매수' });
      var L = [];
      if (s && s.t.length) {
        var tot = s.v.reduce(function (a, b) { return a + b; }, 0), pos = s.v.filter(function (x) { return x > 0; }).length, lst = s.v[s.v.length - 1];
        L.push(kd(s.t[s.t.length - 1]) + ' 외국인은 ' + (fk === 'kospi_frn' ? '유가증권시장' : '코스닥시장') + '에서 **' + eok(Math.abs(lst)) + ' ' + (lst >= 0 ? '순매수' : '순매도') + '**');
        L.push(winL + ' 합계 ' + eok(Math.abs(tot)) + ' ' + (tot >= 0 ? '순매수' : '순매도') + ', 거래일 ' + fmt(s.v.length) + '일 가운데 순매수한 날은 ' + fmt(pos) + '일');
        var run = 0, sgn = Math.sign(lst); for (var i = s.v.length - 1; i >= 0 && Math.sign(s.v[i]) === sgn && sgn; i--) run++;
        if (run >= 3) L.push('최근 ' + fmt(run) + '거래일 연속 ' + (sgn > 0 ? '순매수' : '순매도'));
        if (r && r.mon) L.push('막대 하나는 한 달 합계입니다');
      }
      read(c3, L);
    }
    [['kospi_frn', '유가증권시장'], ['kosdaq_frn', '코스닥시장']].forEach(function (x) {
      var b = el('button', 'ec-chip', x[1]); b.type = 'button'; b.setAttribute('aria-pressed', x[0] === fk ? 'true' : 'false');
      b.addEventListener('click', function () { fk = st.fk = x[0]; [].forEach.call(sel.children, function (c) { c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); }); drawF(); });
      sel.appendChild(b);
    });
    drawF();
    src(c3, '자료: ' + SRC_BOK + ' 「주식시장(일)」(802Y001)');
    csvBtn(c3, '외국인_순매수_일별', ['날짜', '외국인 순매수 유가증권시장(억 원)', '외국인 순매수 코스닥시장(억 원)'], function () { return loadLong().then(function () { return csvDaily(['kospi_frn', 'kosdaq_frn'], true); }); });

    // 4. 환율
    var c4 = card(cards, '환율(매매기준율)', '외국 돈 한 단위(엔은 100엔)를 사는 데 드는 원화입니다. 값이 오르면 원화 가치가 내려간 것입니다.', true, 'mk-fx');
    var four = el('div', 'mk-four'); c4.appendChild(four);
    var L4 = [];
    [['usd', '원/달러', 'b', 1], ['jpy', '원/100엔', 'a', 2], ['eur', '원/유로', 'b', 2], ['cny', '원/위안', 'a', 2]].forEach(function (f) {
      var s = get(f[0]), box = el('div', 'mk-sub'); four.appendChild(box);
      var l = s && s.t.length ? s.v[s.v.length - 1] : null;
      var hd = el('p', 'mk-sub-t', f[1]); if (l != null) hd.appendChild(el('span', 'mk-sub-v', fmt(l, f[3]) + '원')); box.appendChild(hd);
      dchart(chartBox(box), [{ name: f[1], t: s.t, v: s.v, cls: f[2], d: f[3] }], { d: f[3], unit: '원', h: 170, aria: f[1] + ' 환율 일별' });
      if (f[0] === 'usd' || f[0] === 'jpy') L4 = L4.concat(trendLines(f[1] + ' 환율', s, f[3], '원'));
    });
    read(c4, L4);
    src(c4, '자료: ' + SRC_BOK + ' 「주요국 통화의 대원화 환율」(731Y001), 서울외국환중개 고시 매매기준율');
    csvBtn(c4, '환율_일별', ['날짜', '원/달러', '원/100엔', '원/유로', '원/위안'], function () { return loadLong().then(function () { return csvDaily(['usd', 'jpy', 'eur', 'cny'], true); }); });

    // 5. 금리
    var c5 = card(cards, '시장금리와 기준금리', '연 이자율(%)입니다. 기준금리는 한국은행 금융통화위원회가 정하고, 나머지는 시장에서 날마다 정해집니다.', true, 'mk-rate');
    var RL = [['base', '기준금리', 'k'], ['call', '콜금리(1일)', 'g3'], ['cd91', 'CD 91일', 'g7'], ['ktb3', '국고채 3년', 'b'], ['ktb10', '국고채 10년', 'a'], ['corp3', '회사채 3년(AA-)', 'g8']];
    dchart(chartBox(c5), RL.map(function (f) { var s = get(f[0]); return s ? { name: f[1], t: s.t, v: s.v, cls: f[2], step: DS.s[f[0]].step, d: DS.s[f[0]].d } : null; }), { d: 2, unit: '%', tdy: 1, aria: '시장금리와 기준금리 일별' });
    legend(c5, RL.map(function (f) { return [f[1], f[2]]; }));
    var L5 = [], b0 = tile('base'), k3 = get('ktb3'), k10 = get('ktb10'), c3s = get('corp3');
    if (b0) L5.push('한국은행 기준금리는 연 **' + fmt(b0.l.v, 2) + '%**' + (b0.ch ? '(' + kd(b0.ch.t) + ' ' + fmt(b0.ch.pv, 2) + '%에서 ' + fmt(Math.abs(b0.ch.v - b0.ch.pv), 2) + '%p ' + (b0.ch.v > b0.ch.pv ? '인상' : '인하') + ')' : ''));
    if (k3.t.length) L5 = L5.concat(trendLines('국고채 3년 금리', k3, 3, '%', true));
    if (k3.t.length && k10.t.length) { var sp10 = k10.v[k10.v.length - 1] - k3.v[k3.v.length - 1]; L5.push(kd(k10.t[k10.t.length - 1]) + ' 국고채 10년과 3년 금리 차이는 ' + sg(sp10 * 100, 1) + 'bp' + (sp10 < 0 ? '(장단기 금리 역전)' : '')); }
    if (k3.t.length && c3s.t.length) { var cs = c3s.v[c3s.v.length - 1] - k3.v[k3.v.length - 1]; L5.push('회사채 3년(AA-)과 국고채 3년 금리 차이(신용 스프레드)는 ' + fmt(cs * 100, 1) + 'bp'); }
    read(c5, L5);
    src(c5, '자료: ' + SRC_BOK + ' 「시장금리(일별)」(817Y002), 「한국은행 기준금리 및 여수신금리」(722Y001). 국고채·회사채는 금융투자협회 최종호가수익률');
    csvBtn(c5, '금리_일별', ['날짜'].concat(RL.map(function (f) { return f[1] + '(연%)'; })), function () { return loadLong().then(function () { return csvDaily(RL.map(function (f) { return f[0]; }), true); }); });

    worldCard(cards, sp);
    if (SK) stockList(body); // 종목 시세 자료가 있을 때만
    document.title = '증시·환율·금리 · 주요 경제지표 동향 · 박종혁의 지역산업·공간정보 스마트 분석';
  }
  /* 주요국 주가지수(월별, 2015=100, 한국은행·OECD) */
  var WPAL = { KOR: 'b', USA: 'a', CHN: 'g3', JPN: 'g7', DEU: 'g8', IND: 'g5', GBR: 'g2', FRA: 'g1', BRA: 'g4', TUR: 'g6' };
  function wym(t) { return t.slice(0, 4) + '년 ' + (+t.slice(4, 6)) + '월'; }
  function worldCard(cards, sp) {
    var c = card(cards, '주요국 주가지수(월별)', '나라마다 대표 주가지수를 OECD가 2015년 평균 = 100으로 맞춘 월평균 지수입니다. 나라를 골라 견주고, 아래 표의 줄을 눌러도 그래프에 넣고 뺄 수 있습니다.', true, 'mk-world');
    var note = el('p', 'note', '주요국 주가지수를 불러오는 중입니다.'); c.appendChild(note);
    loadWorld().then(function (W) {
      if (!c.isConnected) return; note.remove();
      var codes = Object.keys(W.s), last = W.meta.last;
      if (!st.wsel) st.wsel = ['KOR', 'USA', 'CHN', 'JPN', 'DEU', 'IND'].filter(function (k) { return W.s[k]; });
      if (!st.wv) st.wv = 'rb';
      var m1 = sp[1].slice(0, 6), m0 = sp[0].slice(0, 6), minM = back(last + '01', 12).slice(0, 6);
      if (m1 > last) m1 = last;
      if (m0 > minM && m0 > back(m1 + '01', 12).slice(0, 6)) m0 = back(m1 + '01', 12).slice(0, 6); // 월별 자료라 최소 1년
      var ch = el('div', 'ec-chips mk-chipset mk-wchips'); ch.appendChild(el('span', 'mk-chips-l', '나라')); c.appendChild(ch);
      var vw = el('div', 'ec-chips mk-chipset'); vw.appendChild(el('span', 'mk-chips-l', '보기')); c.appendChild(vw);
      var box = chartBox(c), lg = el('div'), rd = el('div'); c.appendChild(lg); c.appendChild(rd);
      var wrap = el('div', 'mini-wrap rt-tbl mk-wtbl'); c.appendChild(wrap);
      function serOf(k) { var s = W.s[k], t = [], v = []; s.t.forEach(function (x, i) { if (x >= m0 && x <= m1) { t.push(x + '01'); v.push(s.v[i]); } }); return { t: t, v: v }; }
      function chg(k, mm) { var s = W.s[k], i = s.t.length - 1, j = s.t.indexOf(back(s.t[i] + '01', mm).slice(0, 6)); return j >= 0 ? (s.v[i] / s.v[j] - 1) * 100 : null; }
      function draw() {
        box.textContent = ''; lg.textContent = ''; rd.textContent = '';
        var list = st.wsel.filter(function (k) { return W.s[k]; }).map(function (k) {
          var s = serOf(k); if (st.wv === 'rb' && s.v.length) { var b0 = s.v[0]; s.v = s.v.map(function (x) { return x / b0 * 100; }); }
          return { name: W.s[k].name, t: s.t, v: s.v, cls: WPAL[k] || 'g1', d: 1 };
        });
        dchart(box, list, { d: 1, ref: st.wv === 'rb' ? [{ v: 100, label: '' }] : [{ v: 100, label: '2015년 = 100' }], ttl: function (t) { return wym(t); }, log: st.wv === 'raw' && st.wlog, aria: '주요국 주가지수 월별' });
        legend(lg, list.map(function (z) { return [z.name, z.cls]; }));
        var L = [], ord = codes.filter(function (k) { return chg(k, 12) != null; }).sort(function (a, b) { return chg(b, 12) - chg(a, 12); });
        if (ord.length) {
          var kr = ord.indexOf('KOR');
          L.push(wym(last) + ' 기준 1년 상승률 1위는 ' + W.s[ord[0]].name + '(' + sg(chg(ord[0], 12), 1) + '%), 가장 낮은 나라는 ' + W.s[ord[ord.length - 1]].name + '(' + sg(chg(ord[ord.length - 1], 12), 1) + '%)');
          if (kr >= 0) L.push('한국은 1년 ' + sg(chg('KOR', 12), 1) + '%로 ' + fmt(ord.length) + '개국 가운데 ' + fmt(kr + 1) + '위' + (W.s.USA && chg('USA', 12) != null ? ', 미국은 ' + sg(chg('USA', 12), 1) + '%' : ''));
        }
        var ps = list.filter(function (z) { return z.v.length > 1; }).map(function (z) { return { n: z.name, r: (z.v[z.v.length - 1] / z.v[0] - 1) * 100, a: z.t[0], b: z.t[z.t.length - 1] }; }).sort(function (a, b) { return b.r - a.r; });
        if (ps.length) L.push(wym(ps[0].a) + '~' + wym(ps[0].b) + ' 고른 나라: ' + ps.map(function (q) { return q.n + ' ' + sg(q.r, 1) + '%'; }).join(', '));
        if (window.GBR) window.GBR.box(rd, L);
        // 표
        wrap.textContent = '';
        var tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
        ['나라', wym(last), '1개월', '1년', '3년', '5년', '고른 기간'].forEach(function (h, i) { var e = el('th', (i ? 'num' : '') + (i === 2 || i === 5 ? ' mk-hm' : ''), h); e.scope = 'col'; tr.appendChild(e); });
        th.appendChild(tr); tb.appendChild(th);
        var bd = el('tbody');
        codes.slice().sort(function (a, b) { var x = chg(a, 12), y = chg(b, 12); return (y == null ? -1e9 : y) - (x == null ? -1e9 : x); }).forEach(function (k) {
          var s = W.s[k], on = st.wsel.indexOf(k) >= 0, rr = el('tr', 'rt-row' + (on ? ' on' : '')); rr.tabIndex = 0;
          var td0 = el('td'); var sw = el('i', 'mk-sw ' + (on ? (/^g\d$/.test(WPAL[k] || 'g1') ? 'mk-lg-' + (WPAL[k] || 'g1') : 'mk-lgc-' + WPAL[k]) : 'mk-sw-off')); td0.appendChild(sw); td0.appendChild(document.createTextNode(' ' + s.name)); rr.appendChild(td0);
          rr.appendChild(el('td', 'num', s.t[s.t.length - 1] === last ? fmt(s.v[s.v.length - 1], 1) : fmt(s.v[s.v.length - 1], 1) + '(' + wym(s.t[s.t.length - 1]) + ')'));
          [[1, 1], [12, 0], [36, 0], [60, 1]].forEach(function (q) { var v = chg(k, q[0]); rr.appendChild(el('td', 'num' + (q[1] ? ' mk-hm' : '') + (v == null ? '' : ' ' + pcls(v)), v == null ? '–' : sg(v, 1) + '%')); });
          var z = serOf(k), pv = z.v.length > 1 ? (z.v[z.v.length - 1] / z.v[0] - 1) * 100 : null;
          rr.appendChild(el('td', 'num' + (pv == null ? '' : ' ' + pcls(pv)), pv == null ? '–' : sg(pv, 1) + '%'));
          function tog() { var i = st.wsel.indexOf(k); if (i >= 0) st.wsel.splice(i, 1); else { if (st.wsel.length >= 8) st.wsel.shift(); st.wsel.push(k); } paint(); draw(); }
          rr.addEventListener('click', tog); rr.addEventListener('keydown', function (e) { if (e.key === 'Enter') tog(); });
          bd.appendChild(rr);
        });
        tb.appendChild(bd); wrap.appendChild(tb);
      }
      function paint() { [].forEach.call(ch.querySelectorAll('.ec-chip'), function (b) { b.setAttribute('aria-pressed', st.wsel.indexOf(b.getAttribute('data-k')) >= 0 ? 'true' : 'false'); }); }
      codes.forEach(function (k) {
        var b = el('button', 'ec-chip', W.s[k].name); b.type = 'button'; b.setAttribute('data-k', k);
        b.addEventListener('click', function () { var i = st.wsel.indexOf(k); if (i >= 0) st.wsel.splice(i, 1); else { if (st.wsel.length >= 8) st.wsel.shift(); st.wsel.push(k); } paint(); draw(); });
        ch.appendChild(b);
      });
      paint();
      [['rb', '고른 기간 첫 달 = 100'], ['raw', '원래 지수(2015년 = 100)']].forEach(function (o) {
        var b = el('button', 'ec-chip', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', st.wv === o[0] ? 'true' : 'false');
        b.addEventListener('click', function () { st.wv = o[0]; [].forEach.call(vw.querySelectorAll('.ec-chip'), function (z) { z.setAttribute('aria-pressed', z === b ? 'true' : 'false'); }); draw(); });
        vw.appendChild(b);
      });
      draw();
      src(c, '자료: ' + W.meta.src + '. 월평균 지수라 날마다의 종가와 다르고, 나라별 대표 지수(미국은 OECD가 쓰는 미국 주가지수)로 나스닥·S&P 500 자체와는 다릅니다. 가장 최근 달: ' + wym(last) + '.' + ((W.meta.dropped || []).length ? ' ' + W.meta.dropped.map(function (d) { return josa(d.name, '은', '는') + ' ' + wym(d.last); }).join(', ') + ' 이후 원자료가 갱신되지 않아 뺐습니다.' : ''));
      csvBtn(c, '주요국_주가지수_월별', ['연월'].concat(codes.map(function (k) { return W.s[k].name + '(2015=100)'; })), function () {
        var ms = {}; codes.forEach(function (k) { W.s[k].t.forEach(function (t) { ms[t] = 1; }); });
        return Object.keys(ms).sort().map(function (t) { return [t.slice(0, 4) + '.' + t.slice(4)].concat(codes.map(function (k) { var i = W.s[k].t.indexOf(t); return i < 0 ? '' : W.s[k].v[i]; })); });
      });
    }, function () { note.textContent = '주요국 주가지수를 불러오지 못했습니다.'; });
  }
  function stockJump() { // 머리 아래: 종목 바로 찾기
    var w = el('div', 'mk-find'), lab = el('label', 'mk-find-l', '종목 바로 찾기'), inp = el('input', 'rt-q mk-find-q');
    inp.type = 'search'; inp.placeholder = '종목명이나 종목코드(예: 삼성전자, 005930, 아진산업)'; inp.autocomplete = 'off'; inp.id = 'mk-find-q'; lab.htmlFor = inp.id;
    var dl = el('ul', 'mk-sug'); dl.setAttribute('role', 'listbox'); dl.hidden = true;
    w.appendChild(lab); w.appendChild(inp); w.appendChild(dl);
    function hits(q) { q = q.replace(/\s+/g, '').toUpperCase(); if (!q) return []; var out = []; SK.rows.forEach(function (r) { var n = r[1].replace(/\s+/g, '').toUpperCase(); var sc = r[0] === q ? 0 : n === q ? 1 : n.indexOf(q) === 0 ? 2 : r[0].indexOf(q) === 0 ? 3 : n.indexOf(q) >= 0 ? 4 : -1; if (sc >= 0) out.push([sc, r]); }); out.sort(function (a, b) { return a[0] - b[0] || a[1].rk - b[1].rk; }); return out.slice(0, 8).map(function (x) { return x[1]; }); }
    inp.addEventListener('input', function () {
      var hs = hits(inp.value); dl.textContent = ''; dl.hidden = !hs.length;
      hs.forEach(function (r) { var li = el('li'), a = el('a'); a.href = '#econ/stock/' + r[0]; a.appendChild(el('b', null, r[1])); a.appendChild(el('span', null, r[0] + ' · ' + MK[r[2]] + ' · ' + fmt(r[3]) + '원 ')); var c = el('span', pcls(r[5]), sg(r[5], 2) + '%'); a.lastChild.appendChild(c); li.appendChild(a); dl.appendChild(li); });
    });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var hs = hits(inp.value); if (hs.length) { e.preventDefault(); location.hash = 'econ/stock/' + hs[0][0]; } } });
    return w;
  }
  function trendLines(nm, s, d, u, rate) { // 고른 기간 처음→끝, 최고·최저
    if (!s || s.t.length < 2) return [];
    var n = s.t.length, a = s.v[0], b = s.v[n - 1], mx = 0, mn = 0;
    for (var i = 1; i < n; i++) { if (s.v[i] > s.v[mx]) mx = i; if (s.v[i] < s.v[mn]) mn = i; }
    var L = [];
    if (rate) L.push(kd(s.t[n - 1]) + ' ' + josa(nm, '은', '는') + ' 연 **' + fmt(b, d) + '%**' + roP(fmt(b, d) + '%') + ', ' + kd(s.t[0]) + '(' + fmt(a, d) + '%)보다 ' + fmt(Math.abs(b - a) * 100, 1) + 'bp ' + (b >= a ? '높음' : '낮음'));
    else L.push(kd(s.t[n - 1]) + ' ' + josa(nm, '은', '는') + ' **' + fmt(b, d) + u + '**' + roP(fmt(b, d) + u) + ', ' + kd(s.t[0]) + '(' + fmt(a, d) + u + ')보다 ' + fmt(Math.abs((b / a - 1) * 100), 1) + '% ' + (b >= a ? '높음' : '낮음'));
    L.push('이 기간 최고는 ' + kd(s.t[mx]) + ' ' + fmt(s.v[mx], d) + u + ', 최저는 ' + kd(s.t[mn]) + ' ' + fmt(s.v[mn], d) + u + (rate ? '' : '(최고 대비 마지막 값 ' + sg((b / s.v[mx] - 1) * 100, 1) + '%)'));
    return L;
  }
  function summary() { // 머리 요약(숫자의 크기와 방향만)
    var L = [], k = tile('kospi'), q = tile('kosdaq'), f1 = ser('kospi_frn'), f2 = ser('kosdaq_frn'), u = tile('usd'), r3 = tile('ktb3'), b = tile('base');
    if (k && q && k.l.t === q.l.t) {
      var ck = (k.l.v / k.l.pv - 1) * 100, cq = (q.l.v / q.l.pv - 1) * 100;
      L.push(kd(k.l.t) + ' 코스피는 ' + fmt(k.l.v, 2) + roP(fmt(k.l.v, 2)) + ' 전 거래일보다 ' + fmt(Math.abs(ck), 2) + '% ' + (ck >= 0 ? '올랐고' : '내렸고') + ', 코스닥은 ' + fmt(q.l.v, 2) + roP(fmt(q.l.v, 2)) + ' ' + fmt(Math.abs(cq), 2) + '% ' + (cq >= 0 ? '올랐습니다.' : '내렸습니다.'));
    }
    if (f1 && f2) { var a = lastOf(f1), c = lastOf(f2); if (a && c && a.t === c.t) L.push('외국인은 유가증권시장에서 ' + eok(Math.abs(a.v)) + ' ' + (a.v >= 0 ? '순매수' : '순매도') + ', 코스닥시장에서 ' + eok(Math.abs(c.v)) + ' ' + (c.v >= 0 ? '순매수했습니다.' : '순매도했습니다.')); }
    if (u && u.l.pv != null) { var du = u.l.v - u.l.pv; L.push(kd(u.l.t) + ' 원/달러 환율은 ' + fmt(u.l.v, 1) + '원으로 전일보다 ' + (du === 0 ? '변동이 없었습니다.' : fmt(Math.abs(du), 1) + '원 ' + (du > 0 ? '올랐습니다(원화 약세).' : '내렸습니다(원화 강세).'))); }
    if (r3 && b) L.push('국고채 3년 금리는 연 ' + fmt(r3.l.v, 3) + '%, 한국은행 기준금리는 연 ' + fmt(b.l.v, 2) + '%' + (b.ch && b.ch.t >= back(b.l.t, 6) ? '(' + kd(b.ch.t) + ' ' + fmt(Math.abs(b.ch.v - b.ch.pv), 2) + '%p ' + (b.ch.v > b.ch.pv ? '인상' : '인하') + ')' : '') + '입니다.');
    return L;
  }

  /* ── 종목 시세 목록: 거르기·정렬·보기 항목(바로 반영) ─────────── */
  var SORT = [['cap', '시가총액'], ['fr', '오늘 등락률'], ['val', '거래대금'], ['vol', '거래량'], ['turn', '회전율(거래대금÷시가총액)'], ['w1', '1주 수익률'], ['m1', '1개월 수익률'], ['m3', '3개월 수익률'], ['m6', '6개월 수익률'], ['y1', '1년 수익률'], ['ytd', '올해 수익률'], ['dd', '1년 최고가 대비'], ['pos', '1년 범위 위치'], ['cl', '주가'], ['sh', '상장주식수'], ['name', '이름(가나다)']];
  var CAPS = [['', '전체'], ['1', '10조 원 이상'], ['2', '1조~10조 원'], ['3', '5천억~1조 원'], ['4', '1천억~5천억 원'], ['5', '1천억 원 미만']];
  var MOVES = [['', '전체'], ['up', '오름'], ['dn', '내림'], ['eq', '보합'], ['u10', '+10% 이상'], ['d10', '−10% 이하'], ['uL', '+29% 이상(상한가 부근)'], ['dL', '−29% 이하(하한가 부근)']];
  var RANGE = [['', '전체'], ['hi', '1년 최고가 부근(3% 안)'], ['lo', '1년 최저가 부근(3% 안)'], ['d30', '최고가보다 30% 이상 낮음'], ['d50', '최고가보다 50% 이상 낮음'], ['x2', '최저가의 두 배 이상']];
  var RETS = [['', '전체'], ['p100', '+100% 이상'], ['p50', '+50% 이상'], ['p0', '오름(0% 이상)'], ['m0', '내림(0% 미만)'], ['m30', '−30% 이하']];
  var VALS = [['', '전체'], ['1', '1천억 원 이상'], ['2', '100억~1천억 원'], ['3', '10억~100억 원'], ['4', '10억 원 미만']];
  var KINDS = [['', '전체'], ['c', '보통주'], ['p', '우선주'], ['s', '스팩(기업인수목적)'], ['r', '리츠'], ['x', '스팩·리츠 빼고']];
  var PAGE = [['50', '50개씩'], ['100', '100개씩'], ['200', '200개씩'], ['500', '500개씩']];
  function kindOf(r) { return /스팩/.test(r[1]) ? 's' : /리츠|부동산투자회사/.test(r[1]) ? 'r' : r[0].slice(-1) !== '0' ? 'p' : 'c'; }
  function dd52(r) { var x = SK.ix; return r[x.h52] ? (r[x.cl] / r[x.h52] - 1) * 100 : null; }
  function pos52(r) { var x = SK.ix; return r[x.h52] && r[x.h52] > r[x.l52] ? (r[x.cl] - r[x.l52]) / (r[x.h52] - r[x.l52]) * 100 : null; }
  function turn(r) { var x = SK.ix; return r[x.val] != null && r[x.cap] ? r[x.val] / 100 / r[x.cap] * 100 : null; } // 거래대금(억)÷시가총액(억), %
  function indName(c) { var n = SK.ind[c]; return n ? n.replace(/\s*\(\d+.*\)$/, '') : ''; }
  function sval(r, k) {
    var x = SK.ix;
    return k === 'dd' ? dd52(r) : k === 'pos' ? pos52(r) : k === 'turn' ? turn(r) : r[x[k]];
  }
  function filtered() {
    var x = SK.ix, q = st.q.replace(/\s+/g, '').toUpperCase();
    var rows = SK.rows.filter(function (r) {
      if (st.m !== '' && String(r[x.m]) !== String(st.m)) return false;
      if (st.sd && r[x.sd] !== st.sd) return false;
      if (st.sgg && r[x.sgg] !== st.sgg) return false;
      var ind = String(r[x.ind] || '');
      if (st.ind && ind.slice(0, 2) !== st.ind) return false;
      if (st.ind2 && ind.indexOf(st.ind2) !== 0) return false;
      if (q && r[0].indexOf(q) < 0 && r[1].replace(/\s+/g, '').toUpperCase().indexOf(q) < 0) return false;
      var cap = r[x.cap] || 0; // 억 원
      if (st.cap && !({ 1: cap >= 100000, 2: cap >= 10000 && cap < 100000, 3: cap >= 5000 && cap < 10000, 4: cap >= 1000 && cap < 5000, 5: cap < 1000 })[st.cap]) return false;
      var f = r[x.fr];
      if (st.mv && !({ up: f > 0, dn: f < 0, eq: f === 0, u10: f >= 10, d10: f <= -10, uL: f >= 29, dL: f <= -29 })[st.mv]) return false;
      if (st.rg) { var hi = r[x.h52], lo = r[x.l52], c = r[x.cl]; if (!hi || !lo) return false; if (!({ hi: c >= hi * 0.97, lo: c <= lo * 1.03, d30: c <= hi * 0.7, d50: c <= hi * 0.5, x2: c >= lo * 2 })[st.rg]) return false; }
      if (st.ry) { var y = r[x.y1]; if (y == null) return false; if (!({ p100: y >= 100, p50: y >= 50, p0: y >= 0, m0: y < 0, m30: y <= -30 })[st.ry]) return false; }
      if (st.vl) { var v = (r[x.val] || 0) / 100; if (!({ 1: v >= 1000, 2: v >= 100 && v < 1000, 3: v >= 10 && v < 100, 4: v < 10 })[st.vl]) return false; }
      if (st.kd) { var kk = kindOf(r); if (st.kd === 'x' ? (kk === 's' || kk === 'r') : kk !== st.kd) return false; }
      return true;
    });
    var k = st.o, asc = st.od === 'a';
    if (k === 'name') rows.sort(function (a, b) { return asc ? b[1].localeCompare(a[1], 'ko') : a[1].localeCompare(b[1], 'ko'); });
    else rows.sort(function (a, b) { var va = sval(a, k), vb = sval(b, k); if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1; return asc ? va - vb : vb - va; });
    return rows;
  }
  /* 보기 항목: 열 묶음(휴대폰 hm·태블릿 ht 에서 숨기는 열) */
  function COLS() {
    var x = SK.ix;
    var C = {
      rank: { h: '순위', num: 1, hm: 1, f: function (r, i) { return String(i + 1); } },
      name: { h: '종목', f: null },
      cl: { h: '종가', num: 1, f: function (r) { return fmt(r[x.cl]); } },
      vs: { h: '대비', num: 1, ht: 1, hm: 1, f: function (r) { return sg(r[x.vs]); }, c: function (r) { return pcls(r[x.fr]); } },
      fr: { h: '등락률', num: 1, f: function (r) { return sg(r[x.fr], 2) + '%'; }, c: function (r) { return pcls(r[x.fr]); } },
      op: { h: '시가', num: 1, hm: 1, f: function (r) { return fmt(r[x.op]); } },
      hi: { h: '고가', num: 1, hm: 1, f: function (r) { return fmt(r[x.hi]); } },
      lo: { h: '저가', num: 1, hm: 1, f: function (r) { return fmt(r[x.lo]); } },
      vol: { h: '거래량(주)', num: 1, hm: 1, f: function (r) { return fmt(r[x.vol]); } },
      val: { h: '거래대금', num: 1, hm: 1, f: function (r) { return r[x.val] == null ? '–' : eokS(r[x.val] / 100); } },
      turn: { h: '회전율', num: 1, f: function (r) { var t = turn(r); return t == null ? '–' : fmt(t, 2) + '%'; } },
      cap: { h: '시가총액', num: 1, f: function (r) { return eokS(r[x.cap]); } },
      sh: { h: '상장주식수', num: 1, hm: 1, f: function (r) { return fmt(r[x.sh]); } },
      shr: { h: '시장 내 비중', num: 1, f: function (r) { var t = SK.mcap[r[x.m]]; return t ? fmt(r[x.cap] / t * 100, r[x.cap] / t * 100 < 0.1 ? 3 : 2) + '%' : '–'; } },
      w1: { h: '1주', num: 1, hm: 1, f: rf('w1'), c: rc('w1') }, m1: { h: '1개월', num: 1, f: rf('m1'), c: rc('m1') }, m3: { h: '3개월', num: 1, hm: 1, f: rf('m3'), c: rc('m3') },
      m6: { h: '6개월', num: 1, hm: 1, f: rf('m6'), c: rc('m6') }, y1: { h: '1년', num: 1, f: rf('y1'), c: rc('y1') }, ytd: { h: '올해', num: 1, hm: 1, f: rf('ytd'), c: rc('ytd') },
      y1b: { h: '1년 수익률', num: 1, ht: 1, hm: 1, f: rf('y1'), c: rc('y1') },
      h52: { h: '1년 최고', num: 1, hm: 1, f: function (r) { return fmt(r[x.h52]); } },
      l52: { h: '1년 최저', num: 1, hm: 1, f: function (r) { return fmt(r[x.l52]); } },
      dd: { h: '최고가 대비', num: 1, f: function (r) { var v = dd52(r); return v == null ? '–' : sg(v, 1) + '%'; }, c: function (r) { var v = dd52(r); return v == null ? '' : pcls(v); } },
      up: { h: '최저가 대비', num: 1, hm: 1, f: function (r) { return r[x.l52] ? sg((r[x.cl] / r[x.l52] - 1) * 100, 1) + '%' : '–'; } },
      pos: { h: '범위 위치', num: 1, f: function (r) { var v = pos52(r); return v == null ? '–' : fmt(v, 0) + '%'; } },
      loc: { h: '본사', hm: 1, f: function (r) { return r[x.sgg] ? (Q ? Q.short(r[x.sd]) : '') + ' ' + r[x.sgg] : '–'; } },
      ind: { h: '업종', ht: 1, hm: 1, wrap: 1, f: function (r) { return indName(r[x.ind]) || '–'; } }
    };
    function rf(k) { return function (r) { return r[x[k]] == null ? '–' : sg(r[x[k]], 1) + '%'; }; }
    function rc(k) { return function (r) { return r[x[k]] == null ? '' : pcls(r[x[k]]); }; }
    return C;
  }
  var VIEWS = [['base', '기본', ['rank', 'name', 'cl', 'vs', 'fr', 'val', 'cap', 'y1b', 'loc', 'ind']], ['ret', '기간 수익률', ['rank', 'name', 'cl', 'fr', 'w1', 'm1', 'm3', 'm6', 'y1', 'ytd']],
    ['trade', '거래', ['rank', 'name', 'cl', 'fr', 'op', 'hi', 'lo', 'vol', 'val', 'turn']], ['range', '1년 범위', ['rank', 'name', 'cl', 'fr', 'h52', 'l52', 'dd', 'up', 'pos']],
    ['size', '규모·소재지', ['rank', 'name', 'cl', 'cap', 'shr', 'sh', 'loc', 'ind']]];
  function stockList(body) {
    var x = SK.ix, m = SK.meta;
    SK.mcap = [0, 0]; SK.rows.forEach(function (r) { SK.mcap[r[x.m]] += r[x.cap] || 0; });
    dist(body); // 지역·업종별 상장사 분포
    var c = card(body, '종목 시세', kd(m.date) + ' 종가 · 유가증권시장과 코스닥시장 ' + fmt(m.n) + '종목. 아래 조건은 고르는 즉시 목록에 반영되고, 종목을 누르면 종가 추이·수익률·위험 지표가 나옵니다.', true, 'mk-stocks');
    c.classList.add('mk-list');
    var ov = el('div', 'mk-breadth'); c.appendChild(ov);
    [0, 1].forEach(function (mk) {
      var rs = SK.rows.filter(function (r) { return r[x.m] === mk; }), up = 0, dn = 0, eq = 0;
      rs.forEach(function (r) { if (r[x.vs] > 0) up++; else if (r[x.vs] < 0) dn++; else eq++; });
      var b = el('div', 'mk-br'); b.appendChild(el('b', null, MK[mk] + '시장 ' + fmt(rs.length) + '종목'));
      var bar = el('div', 'mk-br-bar'); [[up, 'mk-up'], [eq, 'mk-eq'], [dn, 'mk-dn']].forEach(function (y) { var i = el('i', y[1]); i.style.flexGrow = y[0]; bar.appendChild(i); }); b.appendChild(bar);
      var p = el('p', 'mk-br-n'); p.appendChild(el('span', 'mk-up', '상승 ' + fmt(up))); p.appendChild(el('span', 'mk-eq', '보합 ' + fmt(eq))); p.appendChild(el('span', 'mk-dn', '하락 ' + fmt(dn))); b.appendChild(p);
      b.appendChild(el('p', 'mk-br-c', '시가총액 ' + eok(SK.mcap[mk])));
      ov.appendChild(b);
    });
    var ctl = el('div', 'qc mk-ctl'); c.appendChild(ctl);
    function sel(lab, opts, key, on, cls) {
      var w = el('label', 'mk-sel' + (cls ? ' ' + cls : '')); w.appendChild(el('span', null, lab));
      var s = el('select', 'ec-sel'); opts.forEach(function (o) { s.appendChild(new Option(o[1], o[0])); }); s.value = st[key] == null ? '' : st[key]; if (s.value !== String(st[key] == null ? '' : st[key])) s.value = opts[0][0];
      s.addEventListener('change', function () { st[key] = s.value; if (on) on(s.value); fill(true); }); w.appendChild(s); return w;
    }
    function group(t, fold) { // fold: 접어 두는 묶음(조건을 하나라도 골랐으면 펼침)
      var g = el(fold ? 'details' : 'fieldset', 'mk-fs' + (fold ? ' mk-fold' : '')), r = el('div', 'mk-ctl-r');
      if (fold) { var sm = el('summary', null, t); g.appendChild(sm); g.open = fold(); } else g.appendChild(el('legend', null, t));
      g.appendChild(r); ctl.appendChild(g); return r;
    }
    // 1) 찾기·보기
    var r1 = group('찾기와 보기');
    var inp = el('input', 'rt-q'); inp.type = 'search'; inp.placeholder = '종목명·종목코드로 찾기'; inp.setAttribute('aria-label', '종목명이나 종목코드로 찾기'); inp.value = st.q; inp.autocomplete = 'off';
    var qw = el('label', 'mk-sel mk-q'); qw.appendChild(el('span', null, '찾기')); qw.appendChild(inp); r1.appendChild(qw);
    r1.appendChild(sel('보기 항목', VIEWS.map(function (v) { return [v[0], v[1]]; }), 'vw', function () { head(); }));
    r1.appendChild(sel('한 번에', PAGE, 'pg'));
    // 2) 시장·지역·업종
    var r2 = group('시장·지역·업종');
    r2.appendChild(sel('시장', [['', '전체'], ['0', '유가증권'], ['1', '코스닥']], 'm'));
    var cnt = {}; SK.rows.forEach(function (r) { if (r[x.sd]) cnt[r[x.sd]] = (cnt[r[x.sd]] || 0) + 1; });
    var sdOpts = [['', '전국']]; (Q ? Q.SIDO : []).forEach(function (s) { if (cnt[s[0]]) sdOpts.push([s[0], s[1] + '(' + fmt(cnt[s[0]]) + ')']); });
    function sggOpts() { var o = [['', '시군구 전체']], c2 = {}; if (st.sd) SK.rows.forEach(function (r) { if (r[x.sd] === st.sd && r[x.sgg]) c2[r[x.sgg]] = (c2[r[x.sgg]] || 0) + 1; }); Object.keys(c2).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).forEach(function (k) { o.push([k, k + '(' + fmt(c2[k]) + ')']); }); return o; }
    var sgW = null;
    r2.appendChild(sel('본사 시도', sdOpts, 'sd', function () { st.sgg = ''; var ns = sel('시군구', sggOpts(), 'sgg'); sgW.replaceWith(ns); sgW = ns; sgW.hidden = !st.sd; }));
    sgW = sel('시군구', sggOpts(), 'sgg'); sgW.hidden = !st.sd; r2.appendChild(sgW);
    var ic = {}; SK.rows.forEach(function (r) { var k = String(r[x.ind] || '').slice(0, 2); if (k) ic[k] = (ic[k] || 0) + 1; });
    var indOpts = [['', '업종 전체']]; Object.keys(ic).sort().forEach(function (k) { indOpts.push([k, k + ' ' + (indName(k) || '') + '(' + fmt(ic[k]) + ')']); });
    function ind2Opts() { var o = [['', '세부 업종 전체']], c3 = {}; if (st.ind) SK.rows.forEach(function (r) { var k = String(r[x.ind] || ''); if (k.slice(0, 2) === st.ind && k.length > 2) { var k3 = k.slice(0, 3); c3[k3] = (c3[k3] || 0) + 1; } }); Object.keys(c3).sort().forEach(function (k) { o.push([k, k + ' ' + (indName(k) || '') + '(' + fmt(c3[k]) + ')']); }); return o; }
    var i2W = null;
    r2.appendChild(sel('업종', indOpts, 'ind', function () { st.ind2 = ''; var ns = sel('세부 업종', ind2Opts(), 'ind2'); i2W.replaceWith(ns); i2W = ns; i2W.hidden = !st.ind; }, 'mk-wide'));
    i2W = sel('세부 업종', ind2Opts(), 'ind2', null, 'mk-wide'); i2W.hidden = !st.ind; r2.appendChild(i2W);
    r2.appendChild(sel('종목 유형', KINDS, 'kd'));
    // 3) 시세 조건
    var r3 = group('시세 조건(시가총액·등락·거래대금·수익률·1년 범위)', function () { return !!(st.cap || st.mv || st.vl || st.ry || st.rg); });
    r3.appendChild(sel('시가총액', CAPS, 'cap'));
    r3.appendChild(sel('오늘 등락', MOVES, 'mv'));
    r3.appendChild(sel('거래대금', VALS, 'vl'));
    r3.appendChild(sel('1년 수익률', RETS, 'ry'));
    r3.appendChild(sel('1년 범위', RANGE, 'rg'));
    // 4) 정렬
    var r4 = group('늘어놓기');
    r4.appendChild(sel('기준', SORT, 'o'));
    r4.appendChild(sel('순서', [['', '큰 순·높은 순'], ['a', '작은 순·낮은 순']], 'od'));
    var rs = el('button', 'btn ghost mk-reset', '조건 모두 지우기'); rs.type = 'button';
    rs.addEventListener('click', function () { ['q', 'm', 'sd', 'sgg', 'ind', 'ind2', 'kd', 'cap', 'mv', 'vl', 'ry', 'rg', 'od'].forEach(function (k) { st[k] = ''; }); st.o = 'cap'; st.vw = 'base'; redraw(); });
    r4.appendChild(rs);
    var sum = el('div', 'mk-sumbox'); c.appendChild(sum);
    var cntEl = el('p', 'mk-cnt'); c.appendChild(cntEl);
    var wrap = el('div', 'mini-wrap rt-tbl mk-tbl'), tb = el('table', 'mini'), th = el('thead'), bd = el('tbody');
    tb.appendChild(th); tb.appendChild(bd); wrap.appendChild(tb); c.appendChild(wrap);
    var more = el('button', 'tbl-more', '더 보기'); more.type = 'button'; c.appendChild(more);
    var list = [], C = COLS(), cols = [];
    function head() {
      var v = VIEWS.filter(function (y) { return y[0] === (st.vw || 'base'); })[0] || VIEWS[0];
      cols = v[2]; th.textContent = ''; var tr = el('tr');
      cols.forEach(function (k) { var d = C[k], e = el('th', (d.num ? 'num' : '') + (d.hm ? ' mk-hm' : '') + (d.ht ? ' mk-ht' : ''), d.h); e.scope = 'col'; tr.appendChild(e); });
      th.appendChild(tr);
    }
    function fill(reset) {
      if (reset) { st.n = +(st.pg || 50); mHash(); }
      list = filtered(); bd.textContent = '';
      list.slice(0, st.n).forEach(function (r, i) {
        var rr = el('tr', 'rt-row'); rr.tabIndex = 0;
        cols.forEach(function (k) {
          var d = C[k], td = el('td', (d.num ? 'num' : '') + (d.hm ? ' mk-hm' : '') + (d.ht ? ' mk-ht' : '') + (d.wrap ? ' mk-wrap' : ''));
          if (k === 'name') { var a = el('a', 'mk-nm', r[1]); a.href = '#econ/stock/' + r[0]; td.appendChild(a); var cd = el('span', 'mk-cd', r[0]); cd.appendChild(el('span', 'mk-hm', ' · ' + MK[r[x.m]])); td.appendChild(cd); }
          else { td.textContent = d.f(r, i); if (d.c) { var cc = d.c(r); if (cc) td.classList.add(cc); } }
          rr.appendChild(td);
        });
        rr.addEventListener('click', function (e) { if (e.target.closest('a')) return; location.hash = 'econ/stock/' + r[0]; });
        rr.addEventListener('keydown', function (e) { if (e.key === 'Enter') location.hash = 'econ/stock/' + r[0]; });
        bd.appendChild(rr);
      });
      if (!list.length) { var er = el('tr'), td = el('td', null, '고른 조건에 맞는 종목이 없습니다.'); td.colSpan = cols.length; er.appendChild(td); bd.appendChild(er); }
      var step = +(st.pg || 50);
      more.hidden = list.length <= st.n; more.textContent = '더 보기(' + fmt(Math.min(step, list.length - st.n)) + '종목 더)';
      cntEl.textContent = '조건에 맞는 종목 ' + fmt(list.length) + '개 · ' + (SORT.filter(function (y) { return y[0] === st.o; })[0] || SORT[0])[1] + ' ' + (st.od === 'a' ? '작은 순' : '큰 순') + ' · ' + fmt(Math.min(st.n, list.length)) + '개 표시';
      groupSum(sum, list);
    }
    more.addEventListener('click', function () { st.n += +(st.pg || 50); fill(); });
    var tmr = null;
    inp.addEventListener('input', function () { clearTimeout(tmr); tmr = setTimeout(function () { st.q = inp.value.trim(); fill(true); }, 150); });
    head(); st.n = Math.max(st.n || 0, +(st.pg || 50)); fill();
    src(c, '자료: ' + SRC_FSC + '. 본사 소재지·업종: 금융감독원 전자공시시스템 상장기업 개황(우선주는 보통주의 개황). 종목 유형은 종목명(스팩·리츠)과 종목코드 끝자리(보통주 0)로 나눈 것입니다. 종가·수익률·1년 범위는 액면분할·무상증자 등을 조정하지 않은 값입니다.');
    csvBtn(c, '종목_시세_' + m.date, SK.cols.concat(['1년 최고가 대비(%)', '회전율(%)']), function () { return list.map(function (r) { var d = dd52(r), t = turn(r); return r.slice(0, SK.cols.length).concat([d == null ? '' : Math.round(d * 100) / 100, t == null ? '' : Math.round(t * 1000) / 1000]); }); });
  }
  function groupSum(box, list) { // 고른 묶음 요약(지역·업종·시장·조건으로 걸렀을 때)
    box.textContent = '';
    var x = SK.ix, L = [];
    var nm = [st.sd ? (Q ? Q.full(st.sd) : st.sd) + (st.sgg ? ' ' + st.sgg : '') + ' 본사' : '', st.ind2 ? indName(st.ind2) : st.ind ? indName(st.ind) : '', st.m !== '' && st.m != null ? MK[+st.m] + '시장' : ''].filter(Boolean).join(' · ');
    var cond = st.cap || st.mv || st.vl || st.ry || st.rg || st.kd || st.q;
    if ((!nm && !cond) || !list.length) return;
    var cap = 0, all = 0, up = 0, dn = 0, val = 0, ys = [];
    list.forEach(function (r) { cap += r[x.cap] || 0; val += r[x.val] || 0; if (r[x.vs] > 0) up++; else if (r[x.vs] < 0) dn++; if (r[x.y1] != null) ys.push(r[x.y1]); });
    SK.rows.forEach(function (r) { all += r[x.cap] || 0; });
    var top = list.slice().sort(function (a, b) { return (b[x.cap] || 0) - (a[x.cap] || 0); })[0];
    ys.sort(function (a, b) { return a - b; });
    var med = ys.length ? (ys.length % 2 ? ys[(ys.length - 1) / 2] : (ys[ys.length / 2 - 1] + ys[ys.length / 2]) / 2) : null;
    L.push((nm || '고른 조건의') + ' 종목은 **' + fmt(list.length) + '개**(유가증권 ' + fmt(list.filter(function (r) { return r[x.m] === 0; }).length) + ', 코스닥 ' + fmt(list.filter(function (r) { return r[x.m] === 1; }).length) + ')');
    L.push('시가총액 합계 ' + eok(cap) + roP(eok(cap)) + ' 두 시장 전체의 ' + fmt(cap / all * 100, 2) + '%, 가장 큰 종목은 ' + top[1] + '(' + eok(top[x.cap]) + ')');
    L.push(kd(SK.meta.date) + ' 상승 ' + fmt(up) + '종목, 하락 ' + fmt(dn) + '종목, 거래대금 합계 ' + eok(val / 100));
    if (med != null) L.push('1년 수익률 중앙값 ' + sg(med, 1) + '%(' + fmt(ys.length) + '종목 기준)');
    var host = el('div'); box.appendChild(host);
    if (window.GBR) window.GBR.box(host, L, { title: '고른 종목 한눈에' });
  }
  /* 상장사 분포: 본사 시도별 / 업종(중분류)별(누르면 그 조건으로 목록 거르기) */
  function dist(body) {
    var x = SK.ix, c = card(body, '상장사 분포', '본사 소재지(시도)나 업종별로 상장 종목 수와 시가총액을 모았습니다. 줄을 누르면 아래 종목 시세가 그 조건으로 걸러집니다.', true, 'mk-dist');
    var tg = el('div', 'ec-chips'); c.appendChild(tg);
    var wrap = el('div', 'mini-wrap rt-tbl mk-dtbl'); c.appendChild(wrap);
    var rd = el('div'); c.appendChild(rd);
    var by = st.dby || 'sd';
    function draw() {
      wrap.textContent = ''; rd.textContent = '';
      var G = {}, tot = 0;
      SK.rows.forEach(function (r) {
        var k = by === 'sd' ? r[x.sd] || '' : String(r[x.ind] || '').slice(0, 2); if (!k) k = '-';
        var g = G[k] || (G[k] = { k: k, n: 0, n0: 0, n1: 0, cap: 0, up: 0, dn: 0, top: null, ys: [] });
        g.n++; g['n' + r[x.m]]++; g.cap += r[x.cap] || 0; tot += r[x.cap] || 0; if (r[x.vs] > 0) g.up++; else if (r[x.vs] < 0) g.dn++;
        if (!g.top || (r[x.cap] || 0) > (g.top[x.cap] || 0)) g.top = r;
        if (r[x.y1] != null) g.ys.push(r[x.y1]);
      });
      var gs = Object.keys(G).map(function (k) { return G[k]; }).sort(function (a, b) { return b.cap - a.cap; });
      var tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
      [by === 'sd' ? '본사 시도' : '업종(중분류)', '종목', '유가', '코스닥', '시가총액', '비중', '상승·하락', '1년 중앙값', '시가총액 1위'].forEach(function (h, i) { var e = el('th', (i && i < 8 ? 'num' : '') + (i === 2 || i === 3 || i === 6 || i === 7 ? ' mk-hm' : '') + (i === 8 ? ' mk-ht' : ''), h); e.scope = 'col'; tr.appendChild(e); });
      th.appendChild(tr); tb.appendChild(th);
      var bd = el('tbody');
      gs.forEach(function (g) {
        var name = g.k === '-' ? '정보 없음' : by === 'sd' ? (Q ? Q.full(g.k) : g.k) : g.k + ' ' + (indName(g.k) || '');
        g.ys.sort(function (a, b) { return a - b; });
        var med = g.ys.length ? (g.ys.length % 2 ? g.ys[(g.ys.length - 1) / 2] : (g.ys[g.ys.length / 2 - 1] + g.ys[g.ys.length / 2]) / 2) : null;
        var rr = el('tr', 'rt-row' + ((by === 'sd' ? st.sd : st.ind) === g.k ? ' on' : '')); rr.tabIndex = 0;
        var td0 = el('td', 'mk-wrap'), nm = el('b', null, name); td0.appendChild(nm);
        var bar = el('i', 'mk-dbar'); bar.style.width = Math.max(1, g.cap / tot * 100) + '%'; td0.appendChild(bar); rr.appendChild(td0);
        rr.appendChild(el('td', 'num', fmt(g.n))); rr.appendChild(el('td', 'num mk-hm', fmt(g.n0))); rr.appendChild(el('td', 'num mk-hm', fmt(g.n1)));
        rr.appendChild(el('td', 'num', eokS(g.cap))); rr.appendChild(el('td', 'num', fmt(g.cap / tot * 100, g.cap / tot * 100 < 0.1 ? 3 : 2) + '%'));
        var ud = el('td', 'num mk-hm'); ud.appendChild(el('span', 'mk-up', fmt(g.up))); ud.appendChild(document.createTextNode(' · ')); ud.appendChild(el('span', 'mk-dn', fmt(g.dn))); rr.appendChild(ud);
        rr.appendChild(el('td', 'num mk-hm ' + (med == null ? '' : pcls(med)), med == null ? '–' : sg(med, 1) + '%'));
        rr.appendChild(el('td', 'mk-ht mk-wrap', g.top ? g.top[1] : '–'));
        function go() {
          if (g.k === '-') return;
          ['q', 'm', 'sd', 'sgg', 'ind', 'ind2'].forEach(function (k) { st[k] = ''; });
          if (by === 'sd') st.sd = g.k; else st.ind = g.k;
          mHash(); redraw(); setTimeout(function () { var t = document.getElementById('mk-stocks'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 300);
        }
        rr.addEventListener('click', go); rr.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
        bd.appendChild(rr);
      });
      tb.appendChild(bd); wrap.appendChild(tb);
      var L = [], g0 = gs[0], g1 = gs[1];
      if (g0) L.push('시가총액이 가장 큰 ' + (by === 'sd' ? '본사 시도' : '업종') + '는 ' + (by === 'sd' ? (Q ? Q.full(g0.k) : g0.k) : indName(g0.k)) + '(' + fmt(g0.cap / tot * 100, 1) + '%, ' + fmt(g0.n) + '종목)' + (g1 ? ', 다음은 ' + (by === 'sd' ? (Q ? Q.full(g1.k) : g1.k) : indName(g1.k)) + '(' + fmt(g1.cap / tot * 100, 1) + '%)' : ''));
      if (by === 'sd') {
        var gb = G['37'], dg = G['22'];
        if (gb) L.push('경상북도 본사 상장사는 ' + fmt(gb.n) + '종목, 시가총액 ' + eok(gb.cap) + '(전체의 ' + fmt(gb.cap / tot * 100, 2) + '%)' + (gb.top ? ', 1위는 ' + gb.top[1] : ''));
        if (dg) L.push('대구광역시 본사 상장사는 ' + fmt(dg.n) + '종목, 시가총액 ' + eok(dg.cap) + '(전체의 ' + fmt(dg.cap / tot * 100, 2) + '%)' + (dg.top ? ', 1위는 ' + dg.top[1] : ''));
      }
      if (window.GBR) window.GBR.box(rd, L);
    }
    [['sd', '본사 시도별'], ['ind', '업종(중분류)별']].forEach(function (o) {
      var b = el('button', 'ec-chip', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', by === o[0] ? 'true' : 'false');
      b.addEventListener('click', function () { by = st.dby = o[0]; [].forEach.call(tg.children, function (z) { z.setAttribute('aria-pressed', z === b ? 'true' : 'false'); }); draw(); });
      tg.appendChild(b);
    });
    draw();
    src(c, '자료: ' + SRC_FSC + ' ' + kd(SK.meta.date) + ' 종가, 금융감독원 전자공시시스템 상장기업 개황(본사 소재지·업종)');
  }

  /* ── 종목 하나 ─────────────────────────── */
  function perf(t, v) { // 고른 기간 성과·위험: 수익률, 연 환산, 변동성(연), 최대 낙폭, 오른 날 비율
    var n = v.length; if (n < 2) return null;
    var r = [], up = 0; for (var i = 1; i < n; i++) { var x = v[i] / v[i - 1] - 1; r.push(x); if (x > 0) up++; }
    var mean = r.reduce(function (a, b) { return a + b; }, 0) / r.length, vr = r.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / Math.max(1, r.length - 1);
    var peak = v[0], pk = 0, mdd = 0, a = 0, b = 0;
    for (var j = 1; j < n; j++) { if (v[j] > peak) { peak = v[j]; pk = j; } var d = v[j] / peak - 1; if (d < mdd) { mdd = d; a = pk; b = j; } }
    var yrs = (epo(t[n - 1]) - epo(t[0])) / 365.25, tot = v[n - 1] / v[0] - 1;
    return { tot: tot * 100, cagr: yrs >= 1 ? (Math.pow(v[n - 1] / v[0], 1 / yrs) - 1) * 100 : null, vol: Math.sqrt(vr) * Math.sqrt(250) * 100, mdd: mdd * 100, ma: t[a], mb: t[b], upr: up / r.length * 100, best: Math.max.apply(null, r) * 100, worst: Math.min.apply(null, r) * 100, days: n };
  }
  function monthly(t, v) { // 달마다 마지막 종가 → 월 수익률, 해마다 수익률
    var me = {}; t.forEach(function (x, i) { me[x.slice(0, 6)] = v[i]; });
    var ks = Object.keys(me).sort(), out = {};
    ks.forEach(function (k, i) { if (!i) return; var y = k.slice(0, 4), m = +k.slice(4); (out[y] || (out[y] = {}))[m] = (me[k] / me[ks[i - 1]] - 1) * 100; });
    var ye = {}; ks.forEach(function (k) { ye[k.slice(0, 4)] = me[k]; });
    var ys = Object.keys(ye).sort(); ys.forEach(function (y, i) { if (i) (out[y] || (out[y] = {})).y = (ye[y] / ye[ys[i - 1]] - 1) * 100; });
    return out;
  }
  function stockView(body, code) {
    var back0 = el('p', 'mk-back'), ba = el('a', null, '← 종목 시세 목록으로'); ba.href = '#econ/market'; ba.addEventListener('click', function (e) { e.preventDefault(); location.hash = 'econ/market'; setTimeout(function () { var t = document.getElementById('mk-stocks'); if (t) t.scrollIntoView({ block: 'start' }); }, 400); }); back0.appendChild(ba); body.appendChild(back0);
    if (!SK) { body.appendChild(el('p', 'note', '종목 시세 자료가 아직 없습니다.')); return; }
    var r = SK.by[code], x = SK.ix, m = SK.meta;
    if (!r) { body.appendChild(el('p', 'note', '종목코드 ' + code + '에 해당하는 유가증권·코스닥 종목이 ' + kd(m.date) + ' 시세에 없습니다(상장폐지·거래정지이거나 코넥스 종목일 수 있습니다).')); return; }
    document.title = r[1] + '(' + code + ') 시세 · 증시·환율·금리 · 박종혁의 지역산업·공간정보 스마트 분석';
    var mcap = 0; SK.rows.forEach(function (y) { if (y[x.m] === r[x.m]) mcap += y[x.cap] || 0; });
    var hero = el('section', 'ec-hero mk-hero mk-shero'), ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', MK[r[x.m]] + '시장 · ' + code + ' · ' + kd(m.date) + ' 종가'));
    ht.appendChild(el('h3', 'mk-sname', r[1]));
    var pv = el('p', 'mk-price'); pv.appendChild(document.createTextNode(fmt(r[x.cl]))); pv.appendChild(el('small', null, '원')); ht.appendChild(pv);
    var ch = el('p', 'mk-chg ' + pcls(r[x.vs])); ch.appendChild(el('span', null, arrow(r[x.vs]) + ' ' + fmt(Math.abs(r[x.vs])) + '원')); ch.appendChild(el('span', null, sg(r[x.fr], 2) + '%')); ch.appendChild(el('span', 'mk-chg-l', '전일 대비')); ht.appendChild(ch);
    var meta = el('ul', 'mk-meta');
    var loc = r[x.sgg] ? (Q ? Q.full(r[x.sd]) : '') + ' ' + r[x.sgg] : '정보 없음';
    [['본사', loc], ['업종', r[x.ind] ? indName(r[x.ind]) + '(' + r[x.ind] + ')' : '정보 없음'], ['시가총액 순위', MK[r[x.m]] + ' ' + fmt(r.rkm) + '위 · 두 시장 ' + fmt(r.rk) + '위'], ['종목 유형', { c: '보통주', p: '우선주', s: '스팩(기업인수목적회사)', r: '리츠' }[kindOf(r)]]].forEach(function (p) { var li = el('li'); li.appendChild(el('b', null, p[0])); li.appendChild(el('span', null, p[1])); meta.appendChild(li); });
    ht.appendChild(meta);
    hero.appendChild(ht);
    var g = el('div', 'mk-sgrid');
    function cell(l, v, sub, cls) { var d = el('div', 'mk-cell'); d.appendChild(el('span', 'mk-cell-l', l)); d.appendChild(el('b', cls || null, v)); if (sub) d.appendChild(el('small', null, sub)); g.appendChild(d); }
    cell('시가', won(r[x.op])); cell('고가', won(r[x.hi])); cell('저가', won(r[x.lo]));
    cell('전일 종가', won(r[x.cl] - r[x.vs])); cell('거래량', fmt(r[x.vol]) + '주'); cell('거래대금', eok(r[x.val] / 100));
    var shr = r[x.cap] / mcap * 100, tr0 = turn(r);
    cell('시가총액', eok(r[x.cap])); cell('상장주식수', fmt(r[x.sh]) + '주'); cell(MK[r[x.m]] + '시장 시가총액 중', shr < 0.001 ? '0.001% 미만' : fmt(shr, shr < 0.1 ? 3 : 2) + '%', tr0 == null ? null : '회전율(거래대금÷시가총액) ' + fmt(tr0, 2) + '%');
    if (r[x.h52] != null) {
      var pos = pos52(r); if (pos == null) pos = 100;
      var d52 = el('div', 'mk-cell mk-52'); d52.appendChild(el('span', 'mk-cell-l', '최근 1년 종가 범위'));
      var rg = el('div', 'mk-rng'), fill2 = el('i'); fill2.style.left = Math.max(0, Math.min(100, pos)) + '%'; rg.appendChild(fill2); d52.appendChild(rg);
      var ends = el('div', 'mk-rng-e'); ends.appendChild(el('span', null, '최저 ' + won(r[x.l52]))); ends.appendChild(el('span', null, '최고 ' + won(r[x.h52]))); d52.appendChild(ends);
      d52.appendChild(el('small', null, '최고가보다 ' + fmt(Math.abs((r[x.cl] / r[x.h52] - 1) * 100), 1) + '% ' + (r[x.cl] >= r[x.h52] ? '높음' : '낮음') + ' · 최저가보다 ' + fmt((r[x.cl] / r[x.l52] - 1) * 100, 1) + '% 높음 · 범위 안 위치 ' + fmt(pos, 0) + '%'));
      g.appendChild(d52);
    }
    hero.appendChild(g);
    body.appendChild(hero);
    var rets = el('div', 'mk-rets');
    [['w1', '1주'], ['m1', '1개월'], ['m3', '3개월'], ['m6', '6개월'], ['y1', '1년'], ['ytd', '올해']].forEach(function (p) {
      var v = r[x[p[0]]], d = el('div', 'mk-ret'); d.appendChild(el('span', null, p[1] + ' 수익률')); d.appendChild(el('b', v == null ? 'mk-eq' : pcls(v), v == null ? '–' : sg(v, 1) + '%')); rets.appendChild(d);
    });
    body.appendChild(rets);

    var hf = m.hist_from || '20210104', last = m.date;
    periodRow(body, 'stock', function () { return { p: st.sp, a: st.sa, b: st.sb }; }, function (v) { st.sp = v.p; st.sa = v.a; st.sb = v.b; },
      [hf, last], function () { if (Q) Q.hset('econ/stock/' + code, { p: st.sa ? st.sa + '-' + st.sb : st.sp === '1y' ? '' : st.sp }); redraw(); }, function () { return spanLab(st.sp, st.sa, st.sb); });
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);
    var c1 = card(cards, '종가 추이', '날마다의 종가(원)입니다. 이동평균선·로그 눈금을 켜거나, 시장 지수나 다른 종목(최대 3개)과 고른 기간 첫날을 100으로 맞춰 견줄 수 있습니다.', true, 'mk-sc');
    var tg = el('div', 'ec-chips mk-chipset'); tg.appendChild(el('span', 'mk-chips-l', '보기')); c1.appendChild(tg);
    var cmpBox = el('div', 'mk-cmp'); c1.appendChild(cmpBox);
    var opt = el('div', 'mk-opts'); c1.appendChild(opt);
    var cb = chartBox(c1); cb.appendChild(el('p', 'note', '종가 자료를 불러오는 중입니다.'));
    var rd = el('div'); c1.appendChild(rd);
    var sp0 = span(st.sp, st.sa, st.sb, last); if (sp0[0] < hf) sp0[0] = hf;
    var idxK = r[x.m] ? 'kosdaq' : 'kospi', idxN = r[x.m] ? '코스닥' : '코스피', needL = sp0[0] < DS.s[idxK].t[0];
    var y0 = Math.max(+hf.slice(0, 4), +sp0[0].slice(0, 4) - 1); // 이동평균을 위해 한 해 앞부터
    st.cmpL = (st.cmpL || []).filter(function (c) { return c !== code && SK.by[c]; });
    var c3 = card(cards, '고른 기간 성과와 위험', '고른 기간 날마다의 수정주가로 셉니다.', true, 'mk-perf');
    var pBox = el('div', 'mk-pgrid'); c3.appendChild(pBox);
    var c4 = card(cards, '월별 수익률', '달마다 마지막 거래일 종가를 앞달과 견준 값입니다(빨강은 오름, 파랑은 내림, 색이 짙을수록 큼). 고른 기간이 걸친 해를 모두 보여 줍니다.', true, 'mk-mon');
    var mBox = el('div', 'mini-wrap rt-tbl mk-mtbl'); c4.appendChild(mBox);
    Promise.all([loadHist(code, y0, +sp0[1].slice(0, 4)), needL ? loadLong().catch(function () { return null; }) : null]).then(function (a) {
      var h = a[0], IX = needL && DL ? DL.s[idxK] : DS.s[idxK];
      if (!cb.isConnected) return;
      var s = cut(h, sp0[0], sp0[1]);
      var cmpData = {};
      function draw() {
        cb.textContent = ''; rd.textContent = '';
        if (!s.t.length) { cb.appendChild(el('p', 'note', '고른 기간에는 종가 자료가 없습니다(자료는 ' + dot(hf) + '부터).')); return; }
        var L = [];
        if (st.cmp === 'idx' || st.cmp === 'peer') {
          var b0 = s.v[0], list = [{ name: r[1], t: s.t, v: s.v.map(function (v) { return v / b0 * 100; }), cls: 'b', d: 1 }], pal = ['g3', 'g7', 'g8'];
          if (st.cmp === 'idx' || st.cmpIdx !== false) { var ix0 = cut(IX, s.t[0], s.t[s.t.length - 1]), base = at(IX, s.t[0]); if (base) list.push({ name: idxN, t: ix0.t, v: ix0.v.map(function (v) { return v / base * 100; }), cls: 'a', d: 1 }); }
          if (st.cmp === 'peer') st.cmpL.forEach(function (c, i) { var dd = cmpData[c]; if (!dd || !dd.t.length) return; var pb = at(dd, s.t[0]) || dd.v[0]; list.push({ name: SK.by[c][1], t: dd.t, v: dd.v.map(function (v) { return v / pb * 100; }), cls: pal[i], d: 1 }); });
          dchart(cb, list, { d: 1, ref: [{ v: 100, label: '' }], log: st.slog, aria: r[1] + ' 비교(시작일 100)' });
          list.forEach(function (z) { if (z.v.length) L.push(z.name + ': ' + sg(z.v[z.v.length - 1] - 100, 1) + '%(' + kd(s.t[0]) + ' = 100 → ' + fmt(z.v[z.v.length - 1], 1) + ')'); });
          if (list.length > 2) legend(rd, list.slice(2).map(function (z) { return [z.name, z.cls]; }));
        } else {
          var lst = [{ name: r[1], t: s.t, v: s.v, cls: 'b', d: 0 }];
          (st.sma || []).forEach(function (n) { var mm = MAS.filter(function (y) { return y[0] === n; })[0]; if (mm) lst.push(maSeries(h, s.t[0], s.t[s.t.length - 1], n, mm[1])); });
          dchart(cb, lst, { d: 0, unit: '원', area: !st.slog, log: st.slog, aria: r[1] + ' 일별 종가', tip: function (i) { return i > 0 ? [['전일 대비', sg((s.v[i] / s.v[i - 1] - 1) * 100, 2) + '%'], ['기간 첫날 대비', sg((s.v[i] / s.v[0] - 1) * 100, 1) + '%']] : []; } });
          L = trendLines(r[1] + ' 종가', s, 0, '원');
          var iv = cut(IX, s.t[0], s.t[s.t.length - 1]);
          if (iv.t.length > 1) { var ri = (iv.v[iv.v.length - 1] / iv.v[0] - 1) * 100, rs = (s.v[s.v.length - 1] / s.v[0] - 1) * 100; L.push('같은 기간 ' + idxN + ' 지수 수익률은 ' + sg(ri, 1) + '%, 이 종목은 ' + sg(rs, 1) + '%로 지수보다 ' + fmt(Math.abs(rs - ri), 1) + '%p ' + (rs >= ri ? '높음' : '낮음') + (iv.t[iv.t.length - 1] < s.t[s.t.length - 1] ? '(지수는 ' + kd(iv.t[iv.t.length - 1]) + '까지)' : '')); }
          (st.sma || []).forEach(function (n) { var mm = sma(h.v, n), k = h.t.length - 1; if (mm[k] != null) L.push(kd(h.t[k]) + ' 종가는 ' + n + '일 이동평균(' + fmt(mm[k], 0) + '원)보다 ' + fmt(Math.abs((h.v[k] / mm[k] - 1) * 100), 1) + '% ' + (h.v[k] >= mm[k] ? '위' : '아래')); });
          if (st.sma && st.sma.length) legend(rd, st.sma.map(function (n) { return [n + '일 이동평균', MAS.filter(function (y) { return y[0] === n; })[0][1]]; }));
        }
        if (window.GBR) window.GBR.box(rd, L);
      }
      function peerUI() { // 다른 종목 더하기(최대 3)
        cmpBox.textContent = ''; cmpBox.hidden = st.cmp !== 'peer'; if (cmpBox.hidden) return;
        var row = el('div', 'mk-cmp-r');
        st.cmpL.forEach(function (c) { var b = el('button', 'mk-tag'); b.type = 'button'; b.textContent = SK.by[c][1] + ' ×'; b.title = '비교에서 빼기'; b.addEventListener('click', function () { st.cmpL = st.cmpL.filter(function (z) { return z !== c; }); peerUI(); draw(); }); row.appendChild(b); });
        var ix = el('label', 'mk-sel'), cbx = el('input'); cbx.type = 'checkbox'; cbx.checked = st.cmpIdx !== false; cbx.addEventListener('change', function () { st.cmpIdx = cbx.checked; draw(); }); ix.appendChild(cbx); ix.appendChild(el('span', null, idxN + ' 지수도 함께')); row.appendChild(ix);
        cmpBox.appendChild(row);
        if (st.cmpL.length >= 3) return;
        var w = el('div', 'mk-find mk-find-s'), inp = el('input', 'rt-q mk-find-q'); inp.type = 'search'; inp.placeholder = '견줄 종목 이름·코드(최대 3개)'; inp.autocomplete = 'off'; inp.setAttribute('aria-label', '견줄 종목 찾기');
        var ul = el('ul', 'mk-sug'); ul.hidden = true; w.appendChild(inp); w.appendChild(ul); cmpBox.appendChild(w);
        inp.addEventListener('input', function () {
          var q = inp.value.replace(/\s+/g, '').toUpperCase(); ul.textContent = ''; if (!q) { ul.hidden = true; return; }
          var hs = SK.rows.filter(function (y) { return y[0] !== code && st.cmpL.indexOf(y[0]) < 0 && (y[0].indexOf(q) === 0 || y[1].replace(/\s+/g, '').toUpperCase().indexOf(q) >= 0); }).slice(0, 6);
          ul.hidden = !hs.length;
          hs.forEach(function (y) { var li = el('li'), a = el('a'); a.href = '#'; a.appendChild(el('b', null, y[1])); a.appendChild(el('span', null, y[0] + ' · ' + MK[y[2]])); a.addEventListener('click', function (e) { e.preventDefault(); addPeer(y[0]); }); li.appendChild(a); ul.appendChild(li); });
        });
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var a = ul.querySelector('a'); if (a) { e.preventDefault(); a.click(); } } });
      }
      function addPeer(c) {
        st.cmpL.push(c); peerUI();
        loadHist(c, +sp0[0].slice(0, 4), +sp0[1].slice(0, 4)).then(function (d) { cmpData[c] = cut(d, sp0[0], sp0[1]); draw(); });
      }
      [['px', '종가'], ['idx', '시장 지수와 비교'], ['peer', '다른 종목과 비교']].forEach(function (o) {
        var b = el('button', 'ec-chip', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', (st.cmp || 'px') === o[0] ? 'true' : 'false');
        b.addEventListener('click', function () { st.cmp = o[0]; [].forEach.call(tg.querySelectorAll('.ec-chip'), function (z) { z.setAttribute('aria-pressed', z === b ? 'true' : 'false'); }); opt.hidden = o[0] !== 'px'; peerUI(); draw(); });
        tg.appendChild(b);
      });
      maOpts(opt, function () { return st.sma || []; }, function (v) { st.sma = v; draw(); }, function () { return !!st.slog; }, function (v) { st.slog = v; draw(); }, [5, 20, 60, 120, 240]);
      opt.hidden = (st.cmp || 'px') !== 'px';
      Promise.all(st.cmpL.map(function (c) { return loadHist(c, +sp0[0].slice(0, 4), +sp0[1].slice(0, 4)).then(function (d) { cmpData[c] = cut(d, sp0[0], sp0[1]); }); })).then(function () { peerUI(); draw(); });
      // 성과·위험
      var P = perf(s.t, s.v); pBox.textContent = '';
      if (P) {
        [['기간 수익률', sg(P.tot, 1) + '%', pcls(P.tot)], ['연 환산 수익률', P.cagr == null ? '1년 미만' : sg(P.cagr, 1) + '%', P.cagr == null ? 'mk-eq' : pcls(P.cagr)], ['변동성(연 환산)', fmt(P.vol, 1) + '%'], ['최대 낙폭', sg(P.mdd, 1) + '%', 'mk-dn'], ['오른 날 비율', fmt(P.upr, 1) + '%'], ['하루 최대 상승·하락', sg(P.best, 1) + '% · ' + sg(P.worst, 1) + '%']].forEach(function (q) {
          var d = el('div', 'mk-cell'); d.appendChild(el('span', 'mk-cell-l', q[0])); d.appendChild(el('b', q[2] || null, q[1])); pBox.appendChild(d);
        });
        var LP = [kd(s.t[0]) + '~' + kd(s.t[s.t.length - 1]) + ' 거래일 ' + fmt(P.days) + '일 기준', '최대 낙폭은 ' + kd(P.ma) + ' 고점에서 ' + kd(P.mb) + ' 저점까지 ' + sg(P.mdd, 1) + '%', '변동성은 하루 수익률 표준편차에 √250을 곱한 값'];
        var hb = el('div'); c3.appendChild(hb); if (window.GBR) window.GBR.box(hb, LP, { title: '셈법' });
      } else pBox.appendChild(el('p', 'note', '고른 기간에 거래일이 이틀 이상 있어야 셉니다.'));
      src(c3, '자료: ' + SRC_FSC + ' 일별 종가');
      // 월별 수익률 표
      var M = monthly(h.t.filter(function (t) { return t >= String(+sp0[0].slice(0, 4) - 1) + '1201' && t <= sp0[1]; }), h.v.filter(function (v, i) { var t = h.t[i]; return t >= String(+sp0[0].slice(0, 4) - 1) + '1201' && t <= sp0[1]; }));
      var yrs = Object.keys(M).filter(function (y) { return y >= sp0[0].slice(0, 4); }).sort().reverse();
      mBox.textContent = '';
      if (yrs.length) {
        var tb = el('table', 'mini mk-mon'), th = el('thead'), trh = el('tr'); ['연도'].concat([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (k) { return k + '월'; })).concat(['한 해']).forEach(function (hh, i) { var e = el('th', i ? 'num' : null, hh); e.scope = 'col'; trh.appendChild(e); }); th.appendChild(trh); tb.appendChild(th);
        var bdy = el('tbody');
        yrs.forEach(function (y) {
          var tr = el('tr'); tr.appendChild(el('th', null, y));
          for (var k = 1; k <= 13; k++) { var v = k === 13 ? M[y].y : M[y][k], td = el('td', 'num' + (v == null ? '' : ' ' + pcls(v)), v == null ? '' : sg(v, 1)); if (v != null) td.style.setProperty('--mk-a', Math.min(1, Math.abs(v) / (k === 13 ? 60 : 15)).toFixed(2)); td.classList.add('mk-heat'); tr.appendChild(td); }
          bdy.appendChild(tr);
        });
        tb.appendChild(bdy); mBox.appendChild(tb);
      } else mBox.appendChild(el('p', 'note', '고른 기간에 한 달 이상의 자료가 있어야 셉니다.'));
      src(c4, '단위: %. 첫 달은 앞달 자료가 있을 때만 셉니다. 자료: ' + SRC_FSC);
      csvBtn(c1, r[1] + '_' + code + '_일별_종가', ['날짜', '종가(원)', '수정주가(원)'], function () { return loadHist(code, +hf.slice(0, 4), +last.slice(0, 4)).then(function (a2) { return a2.t.map(function (t, i) { return [dot(t), a2.raw[i], a2.v[i]]; }); }); });
    });
    src(c1, '자료: ' + SRC_FSC + ' 일별 종가(' + dot(hf) + '부터)를 수정주가로 바꿔 그렸습니다(한국거래소가 액면분할·병합, 무상증자, 감자 등으로 기준가를 조정한 날의 비율을 그 전 종가에 곱함). 지수: ' + SRC_BOK + ' 「주식시장(일)」');
    if (r[x.sgg]) peers(cards, '같은 시군구(' + r[x.sgg] + ') 본사 상장사', SK.rows.filter(function (y) { return y[x.sd] === r[x.sd] && y[x.sgg] === r[x.sgg]; }), code, function () { st.sd = r[x.sd]; st.sgg = r[x.sgg]; st.ind = ''; st.ind2 = ''; st.q = ''; st.m = ''; });
    var i2 = String(r[x.ind] || '').slice(0, 2);
    if (i2) peers(cards, '같은 업종(' + (indName(i2) || i2) + ') 시가총액 상위', SK.rows.filter(function (y) { return String(y[x.ind] || '').slice(0, 2) === i2; }), code, function () { st.ind = i2; st.ind2 = ''; st.sd = ''; st.sgg = ''; st.q = ''; st.m = ''; });
  }
  function peers(parent, title, rows, code, setF) {
    var x = SK.ix, c = card(parent, title, fmt(rows.length) + '종목 · 시가총액 큰 순 10개');
    var wrap = el('div', 'mini-wrap rt-tbl'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    ['종목', '종가', '등락률', '시가총액'].forEach(function (h, i) { var e = el('th', i ? 'num' : null, h); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody');
    rows.slice().sort(function (a, b) { return (b[x.cap] || 0) - (a[x.cap] || 0); }).slice(0, 10).forEach(function (y) {
      var rr = el('tr', 'rt-row' + (y[0] === code ? ' on' : '')), td = el('td'), a = el('a', 'mk-nm', y[1]); a.href = '#econ/stock/' + y[0]; td.appendChild(a); rr.appendChild(td);
      rr.appendChild(el('td', 'num', fmt(y[x.cl])));
      rr.appendChild(el('td', 'num ' + pcls(y[x.fr]), sg(y[x.fr], 2) + '%'));
      rr.appendChild(el('td', 'num', eokS(y[x.cap])));
      rr.addEventListener('click', function (e) { if (!e.target.closest('a')) location.hash = 'econ/stock/' + y[0]; });
      bd.appendChild(rr);
    });
    tb.appendChild(bd); wrap.appendChild(tb); c.appendChild(wrap);
    if (rows.length > 10) { var mo = el('a', 'tbl-more mk-allin', '목록에서 ' + fmt(rows.length) + '종목 모두 보기'); mo.href = '#econ/market'; mo.addEventListener('click', function (e) { e.preventDefault(); setF(); location.hash = 'econ/market'; setTimeout(function () { var t = document.getElementById('mk-stocks'); if (t) t.scrollIntoView({ block: 'start' }); }, 500); }); c.appendChild(mo); }
  }

  /* ── 홈 화면 띠: 오늘의 금융시장(data/market/latest.json, 홈 화면이 보일 때만 읽음) ── */
  var stripDone = false;
  function strip() {
    var host = document.querySelector('[data-mk-strip]'); if (!host || stripDone) return;
    var v = host.closest('.view'); if (v && v.hidden) return;
    stripDone = true;
    loadLatest().then(function (L) {
      var row = host.querySelector('.mk-strip-row'); if (!row) return;
      row.textContent = '';
      [['kospi', '코스피'], ['kosdaq', '코스닥'], ['usd', '원/달러'], ['jpy', '원/100엔'], ['ktb3', '국고채 3년'], ['base', '기준금리']].forEach(function (f) {
        var x = L.s[f[0]], m = TL[f[0]]; if (!x) return;
        var a = el('a', 'mk-chip'); a.href = '#econ/market';
        a.appendChild(el('span', 'mk-chip-l', f[1]));
        a.appendChild(el('b', null, fmt(x.v, m.d) + (m.u === '%' ? '%' : m.u)));
        var dv = x.ch ? x.ch.v - x.ch.pv : f[0] === 'base' ? 0 : x.pv == null ? 0 : x.v - x.pv;
        var dtx = f[0] === 'base' ? (x.ch ? sg(dv, 2) + '%p' : '변동 없음') : m.u === '%' ? sg(dv * 100, 1) + 'bp' : sg(dv / x.pv * 100, 2) + '%';
        a.appendChild(el('span', 'mk-chip-d ' + (m.kr || m.u === '원' ? pcls(dv) : ''), arrow(dv) + ' ' + dtx));
        a.appendChild(el('span', 'mk-chip-t', f[0] === 'base' && x.ch ? dot(x.ch.t).slice(5) + (x.ch.v > x.ch.pv ? ' 인상' : ' 인하') : dot(x.t).slice(5) + (m.kr ? ' 종가' : '')));
        row.appendChild(a);
      });
      var t = host.querySelector('.mk-strip-asof'); if (t) t.textContent = '한국은행 경제통계시스템 · ' + L.meta.built.replace(/-/g, '.') + ' 갱신';
      host.hidden = false;
    }, function () { stripDone = false; });
  }
  window.addEventListener('hashchange', function () { setTimeout(strip, 0); });
  /* 경제 동향 한눈에(econ.js)에서 쓰는 일별 최신 값 */
  function latest(k) { var x = tile(k); return x ? { t: x.l.t, v: x.l.v, pt: x.l.pt, pv: x.l.pv, y1: x.y1, ch: x.ch, s: x.s } : null; }

  window.GBK = { load: loadDaily, ready: function () { return !!DS; }, view: view, latest: latest, tileKpi: tileKpi, eok: eok, kd: kd, dot: dot };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(strip, 0); }); else setTimeout(strip, 0); // site.js 가 화면을 고른 뒤
})();
