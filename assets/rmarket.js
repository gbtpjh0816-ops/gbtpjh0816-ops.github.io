/* 부동산 경기지표: 한국부동산원·국토교통부(국가통계포털)과 한국은행(경제통계시스템) 공식 통계로
   주택 가격·지가·거래·공급(미분양·주택건설)·상업용 부동산·금융과 심리를 지역·유형별로 보여 준다.
   자료는 data/rmarket/*.json(tools/rmarket/build.py, 매달 자동 갱신). 해설 문장은 숫자의 크기·방향·순위·연속 기간만 적고 전망·투자 판단은 적지 않는다. window.GBM */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var S = V.S, T = V.T, tw = V.tw, el = V.el, $ = V.$, bindTip = V.bindTip;
  var VER = '20261201b6';
  var CAT = {}, CATL = {}, SGG = {}, SGGL = {}, root = null, cur = null;
  var st = { reg: '37', sgg: '', range: 120, y0: null, y1: null, m0: null, m1: null, u: '', pick: {} };
  var GQ = window.GBQ; // 사이트 공통 조회(assets/site.js): 화면 조건 줄·카드 조건 띠·기간(달 단위 직접 고르기·두 손잡이 막대)·단위
  /* 단위(월·분기 → 반기 → 연)로 묶는 방법: 계열마다 적는다(화면이 짐작하지 않음)
     거래량·공급 실적(흐름) 합계 · 잔액·미분양(잔량) 기말 · 가격지수·공실률·금리·심리지수 평균 · 지가변동률·투자수익률(기간 변동률) 누적((1+r) 곱 − 1) */
  var RULE = {
    h_all: 'sum', h_apt: 'sum', h_t0: 'sum', h_t1: 'sum', h_t2: 'sum', h_t3: 'sum', h_b0: 'sum', h_b1: 'sum', h_b2: 'sum', h_b3: 'sum', l_n: 'sum', l_a: 'sum', pl_n: 'sum', b_n: 'sum',
    permit: 'sum', start: 'sum', presale: 'sum', done: 'sum', unsold: 'end', unsold_done: 'end', hloan: 'end', hloan_all: 'end',
    mrate: 'avg', hpcsi: 'avg', hpcsi_r: 'avg', chg: 'cum', chg_q: 'cum',
    use0: 'cum', use1: 'cum', use2: 'cum', use3: 'cum', use4: 'cum', use5: 'cum', use6: 'cum', use7: 'cum', use8: 'cum', use9: 'cum', use10: 'cum', use11: 'cum', use12: 'cum', use13: 'cum', use14: 'cum', use15: 'cum', use16: 'cum',
    vac_off: 'avg', vac_mid: 'avg', vac_small: 'avg', vac_agg: 'avg', ridx_off: 'avg', ridx_mid: 'avg', ridx_small: 'avg', ridx_agg: 'avg', ret_off: 'cum', ret_mid: 'cum', ret_small: 'cum', ret_agg: 'cum'
  };
  ['sale', 'jeon', 'rent'].forEach(function (d) { ['all', 'apt', 'rh', 'dt'].forEach(function (t) { RULE[d + '_' + t] = RULE[d + '_' + t + '_old'] = 'avg'; }); });
  function uRule(id, m) { // 계열·보이는 값(m) → 묶는 방법 {rule, br}
    var r = RULE[id]; if (!r) return null;
    if (!m || m === 'raw') return { rule: r };
    if (m === 'sum12') return { rule: 'sum' };
    if (m === 'cum12') return { rule: 'cum' };
    if (m === 'y1') return { rule: 'yoy', br: r };
    if (m === 's12y') return { rule: 'yoy', br: 'sum' };
    if (m === 'm1') return { rule: 'pop', br: r };
    if (m === 'y1d') return { rule: 'yoyd', br: r };
    return null;
  }
  function uWhat(set, m, U) { // 단위로 묶었을 때 보이는 값의 이름
    var w = set.k === 'amount' ? '증감률' : '변동률', pw = U === 'Y' ? '연간' : GQ.UN[U];
    return set.nm + ({ y1: ' 1년 전 대비 ' + w, s12y: ' ' + pw + ' 합계 1년 전 대비 증감률', m1: ' ' + (U === 'Y' ? '전년' : '전 ' + GQ.UN[U]) + ' 대비 ' + w, y1d: ' 1년 전 대비 증감' }[m] || '');
  }
  var PRE_M = [[3, '최근 3개월'], [6, '6개월'], [12, '1년'], [36, '3년'], [60, '5년'], [120, '10년'], [240, '20년'], [0, '가장 긴 기간']]; // 값은 달 수(분기 자료도 같은 단추)

  /* ── 숫자·말 ─────────────────────────── */
  function fmt(n, d) { if (n == null || !isFinite(n)) return '–'; return window.GBR ? GBR.fmt(n, d || 0) : Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function sg(x, d) { return x == null || !isFinite(x) ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x), d); }
  function rr(n, d) { var p = Math.pow(10, d || 0), a = Math.round(Math.abs(n) * p + 1e-9) / p; return n < 0 ? -a : a; }
  function jo(w, a, b) { return window.GBR ? GBR.jo(w, a, b) : w + a; }
  function RO(w) { return window.GBR ? GBR.ro(w) : w + '로'; }
  function mi(t) { return (+t.slice(0, 4)) * 12 + (+t.slice(4, 6)) - 1; }
  function tOf(m) { var y = Math.floor(m / 12), mo = m % 12 + 1; return y + (mo < 10 ? '0' : '') + mo; }
  function ymL(t) { return t ? t.slice(0, 4) + '년 ' + (+t.slice(4, 6)) + '월' : '–'; }
  function qL(t) { return t ? t.slice(0, 4) + '년 ' + Math.ceil(+t.slice(4, 6) / 3) + '분기' : '–'; } // 분기 자료는 분기 끝 달(3·6·9·12월)로 적어 둔다
  function labOf(p) { return p === 'Q' ? qL : ymL; }
  function stepOf(p) { return p === 'Q' ? 3 : 1; }
  function yoyK(p) { return p === 'Q' ? 4 : 12; }

  /* ── 자료 ─────────────────────────────── */
  var FILES = { price: 'price', land: 'land', deal: 'deal', supply: 'supply', commercial: 'commercial', finance: 'finance' };
  function load(cat) {
    if (CAT[cat]) return Promise.resolve(CAT[cat]);
    if (!CATL[cat]) CATL[cat] = fetch('data/rmarket/' + FILES[cat] + '.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { CAT[cat] = d; return d; }, function (e) { CATL[cat] = null; throw e; });
    return CATL[cat];
  }
  function loadSgg(cat) {
    if (SGG[cat]) return Promise.resolve(SGG[cat]);
    if (!SGGL[cat]) SGGL[cat] = fetch('data/rmarket/' + FILES[cat] + '_sgg.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { SGG[cat] = d; return d; }, function (e) { SGGL[cat] = null; throw e; });
    return SGGL[cat];
  }
  function setOf(cat, id) { var c = CAT[cat]; return c && c.sets[id] ? c.sets[id] : null; }
  function unpack(set, arr) { // 첫 시점(t0)부터 이어진 값 배열 → {t, v}(빈 값은 뺀다)
    var out = { t: [], v: [] }; if (!set || !arr) return out;
    var m = mi(set.t0), k = stepOf(set.p);
    for (var i = 0; i < arr.length; i++) { var x = arr[i]; if (x != null && isFinite(x)) { out.t.push(tOf(m + i * k)); out.v.push(x); } }
    return out;
  }
  function ser(cat, id, reg) {
    var set = setOf(cat, id); if (!set) return null;
    var a = set.r[reg];
    if (a == null && SGG[cat] && SGG[cat].sets[id]) { var ss = SGG[cat].sets[id]; return ss.r[reg] ? unpack(ss, ss.r[reg]) : null; }
    return a ? unpack(set, a) : null;
  }
  function last(s) { return s && s.t.length ? { t: s.t[s.t.length - 1], v: s.v[s.v.length - 1] } : null; }
  function at(s, t) { if (!s) return null; var i = s.t.lastIndexOf(t); return i < 0 ? null : s.v[i]; }
  function back(t, p, k) { return tOf(mi(t) - k * stepOf(p)); } // k 시점 앞
  function pctCh(s, p, k) { // k 시점 앞 대비 변화율(%) 계열
    var out = { t: [], v: [] }; if (!s) return out;
    var m = {}; s.t.forEach(function (t, i) { m[t] = s.v[i]; });
    s.t.forEach(function (t, i) { var b = m[back(t, p, k)]; if (b) { out.t.push(t); out.v.push((s.v[i] / b - 1) * 100); } });
    return out;
  }
  function difCh(s, p, k) {
    var out = { t: [], v: [] }; if (!s) return out;
    var m = {}; s.t.forEach(function (t, i) { m[t] = s.v[i]; });
    s.t.forEach(function (t, i) { var b = m[back(t, p, k)]; if (b != null) { out.t.push(t); out.v.push(s.v[i] - b); } });
    return out;
  }
  function sumK(s, p, k) { // 끝 시점까지 k개 시점 합(거래량 연간 합 등)
    var out = { t: [], v: [] }; if (!s) return out;
    var m = {}; s.t.forEach(function (t, i) { m[t] = s.v[i]; });
    s.t.forEach(function (t) { var tot = 0, ok = true; for (var j = 0; j < k; j++) { var x = m[back(t, p, j)]; if (x == null) { ok = false; break; } tot += x; } if (ok) { out.t.push(t); out.v.push(tot); } });
    return out;
  }
  function cum(s, p, k) { // 변동률(%) k개 시점 누적(복리)
    var out = { t: [], v: [] }; if (!s) return out;
    var m = {}; s.t.forEach(function (t, i) { m[t] = s.v[i]; });
    s.t.forEach(function (t) { var f = 1, ok = true; for (var j = 0; j < k; j++) { var x = m[back(t, p, j)]; if (x == null) { ok = false; break; } f *= 1 + x / 100; } if (ok) { out.t.push(t); out.v.push((f - 1) * 100); } });
    return out;
  }
  function runOf(v, d) { // 끝에서부터 같은 방향(부호)으로 이어진 시점 수
    var n = 0, s0 = 0;
    for (var i = v.length - 1; i >= 0; i--) { var x = rr(v[i], d), s = x > 0 ? 1 : x < 0 ? -1 : 0; if (!s) break; if (!s0) s0 = s; if (s !== s0) break; n++; }
    return { n: n, s: s0 };
  }
  function runMove(s, d) { // 끝에서부터 전 시점보다 오른(내린) 시점 수
    var n = 0, s0 = 0;
    for (var i = s.v.length - 1; i > 0; i--) { var g = rr(rr(s.v[i], d) - rr(s.v[i - 1], d), d), x = g > 0 ? 1 : g < 0 ? -1 : 0; if (!x) break; if (!s0) s0 = x; if (x !== s0) break; n++; }
    return { n: n, s: s0 };
  }

  /* ── 지역 ─────────────────────────────── */
  var SIDO = [['11', '서울'], ['21', '부산'], ['22', '대구'], ['23', '인천'], ['24', '광주'], ['25', '대전'], ['26', '울산'], ['29', '세종'], ['31', '경기'], ['32', '강원'],
    ['33', '충북'], ['34', '충남'], ['35', '전북'], ['36', '전남'], ['37', '경북'], ['38', '경남'], ['39', '제주']];
  var FULLN = { '00': '전국', '11': '서울', '21': '부산', '22': '대구', '23': '인천', '24': '광주', '25': '대전', '26': '울산', '29': '세종', '31': '경기', '32': '강원',
    '33': '충북', '34': '충남', '35': '전북', '36': '전남', '37': '경북', '38': '경남', '39': '제주', '19': '전남광주(통합)' };
  var TILE = { '23': [0, 0], '11': [1, 0], '31': [2, 0], '32': [3, 0], '34': [0, 1], '29': [1, 1], '33': [2, 1], '37': [3, 1],
    '35': [0, 2], '25': [1, 2], '22': [2, 2], '26': [3, 2], '24': [0, 3], '36': [1, 3], '38': [2, 3], '21': [3, 3], '39': [0, 4] };
  function rn(code) { if (FULLN[code]) return FULLN[code]; var g = sggName(code); return g || code; }
  function sggName(code) { for (var k in SGG) { var n = SGG[k] && SGG[k].names && SGG[k].names[code]; if (n) return n[1]; } return null; }
  function sggSido(code) { for (var k in SGG) { var n = SGG[k] && SGG[k].names && SGG[k].names[code]; if (n) return n[0]; } return null; }
  function cmpRegs(R0) { // 비교 지역: 고른 곳 + 전국 + 대구(대구를 고르면 경북)
    var out = [R0]; if (R0 !== '00') out.push('00');
    var third = R0 === '22' ? '37' : '22'; if (out.indexOf(third) < 0) out.push(third);
    var sd = sggSido(R0); if (sd && out.indexOf(sd) < 0) out.splice(1, 0, sd);
    return out.slice(0, 4);
  }

  /* ── 그림 도구(경제지표·동향 화면과 같은 모양) ─────── */
  function ticks(lo, hi, n) {
    var raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / mag;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag, out = [];
    if (!(step > 0) || !isFinite(step) || !isFinite(lo)) return [0];
    for (var v = Math.ceil(lo / step) * step; v <= hi + 1e-9 && out.length < 60; v += step) out.push(+v.toFixed(8));
    return out;
  }
  function tdNeed(tks) { for (var d = 0; d < 3; d++) if (tks.every(function (t) { return Math.abs(t * Math.pow(10, d) - Math.round(t * Math.pow(10, d))) < 1e-6; })) return d; return 3; }
  function svgIn(box, w, h, aria) { return S('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': aria || '' }, box); }
  function wOf(box) { return Math.max(280, Math.round(box.clientWidth || (root && root.clientWidth) || 560)); }
  function cutWin(s, o) { // 고른 기간(st.range / st.y0~y1)에 드는 시점
    var out = { t: [], v: [] }; if (!s || !s.t.length) return out;
    if (o.m0 != null) { s.t.forEach(function (x, i) { if (x >= o.m0 && x <= o.m1) { out.t.push(x); out.v.push(s.v[i]); } }); return out; } // 직접 고른 달
    var e = mi(s.t[s.t.length - 1]), a = o.y0 != null ? o.y0 * 12 : o.range > 0 ? (o.end != null ? o.end : e) - o.range + 1 : -1e9, b = o.y0 != null ? o.y1 * 12 + 11 : 1e9;
    s.t.forEach(function (x, i) { var m = mi(x); if (m >= a && m <= b) { out.t.push(x); out.v.push(s.v[i]); } });
    return out;
  }

  /* 시계열 선: list [{name, t, v, cls, td, dash}], o {h, td, unit, ref:[{v,label}], aria, lab, zero} */
  function tchart(box, list, o) {
    o = o || {};
    list = list.filter(function (s) { return s && s.t && s.t.length; });
    if (!list.length) { box.appendChild(el('p', 'note', '자료가 없습니다.')); return; }
    var lab = o.lab || ymL;
    uNote(box, list, o);
    if (uOn(o.p) && list.some(function (s) { return s.rule; })) { // 분기·반기·연: 계열마다 정한 방법으로 묶어 기간 첫 달 자리에 찍는다
      var tipL = {}, UA = uList(box, list, o);
      list = UA.map(function (x) { x.A.m.forEach(function (m, i) { tipL[m] = x.A.lab[i]; }); return { name: x.s.name, t: x.A.m.map(tOf), v: x.A.v, cls: x.s.cls, td: x.s.td, dash: x.s.dash }; }).filter(function (s) { return s.t.length; });
      if (!list.length) { box.appendChild(el('p', 'note ec-none', '고른 기간에는 이 그래프 자료가 없습니다.')); return; }
      var o2 = {}; for (var k0 in o) o2[k0] = o[k0]; o2.range = 0; o2.m0 = o2.m1 = o2.y0 = o2.y1 = null; o2.gap = 12; o = o2;
      lab = function (t) { return tipL[mi(t)] || ymL(t); };
    }
    var mEnd = Math.max.apply(null, list.map(function (s) { return mi(s.t[s.t.length - 1]); }));
    var mFirst = Math.min.apply(null, list.map(function (s) { return mi(s.t[0]); }));
    var mStart = o.range > 0 ? mEnd - o.range + 1 : mFirst, mLast = mEnd;
    if (o.m0 != null) { mStart = Math.max(mFirst, mi(o.m0)); mEnd = Math.min(mEnd, mi(o.m1)); }
    else if (o.y0 != null) { mStart = Math.max(mFirst, o.y0 * 12); mEnd = Math.min(mEnd, o.y1 * 12 + 11); }
    mStart = Math.max(mStart, mFirst);
    if (mEnd < mStart) { box.appendChild(el('p', 'note ec-none', '고른 기간(' + perLab(o) + ')에는 이 그래프 자료가 없습니다. 이 자료는 ' + lab(tOf(mFirst)) + '부터 ' + lab(tOf(mLast)) + '까지 있습니다.')); return; }
    var cut = list.map(function (s) {
      var t = [], v = [];
      s.t.forEach(function (x, i) { var m = mi(x); if (m >= mStart && m <= mEnd && s.v[i] != null && isFinite(s.v[i])) { t.push(m); v.push(s.v[i]); } });
      return { s: s, m: t, v: v };
    });
    var all = []; cut.forEach(function (c) { all = all.concat(c.v); });
    (o.ref || []).forEach(function (r) { all.push(r.v); });
    if (!all.length) { box.appendChild(el('p', 'note', '고른 기간에는 자료가 없습니다.')); return; }
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.05 || 1;
    lo -= pad; hi += pad; if (o.zero && lo > 0) lo = 0;
    var w = wOf(box), narrow = w < 520, h = o.h || (narrow ? 220 : 250), top = 14, bot = 26;
    var td = o.td == null ? 1 : o.td, u = o.unit || '';
    function tdOf(c) { return c.s.td == null ? td : c.s.td; }
    var endLab = cut.map(function (c) { var n = c.v.length; return n ? c.s.name + ' ' + fmt(c.v[n - 1], tdOf(c)) + u : ''; });
    var rw = narrow ? 8 : Math.min(180, Math.max.apply(null, endLab.map(function (x) { return tw(x, 12, 600); })) + 14);
    var tks = ticks(lo, hi, narrow ? 4 : 5), tdy = Math.max(o.tdy == null ? (Math.abs(hi - lo) < 10 ? 1 : 0) : o.tdy, tdNeed(tks));
    var lw = Math.max.apply(null, tks.map(function (t) { return tw(fmt(t, tdy), 12); })) + 12;
    var svg = svgIn(box, w, h, o.aria);
    var x0 = lw, x1 = w - rw, span = Math.max(1, mEnd - mStart);
    function X(m) { return x0 + (m - mStart) / span * (x1 - x0); }
    function Y(v) { return top + (hi - v) / (hi - lo) * (h - top - bot); }
    tks.forEach(function (t) { var y = Y(t); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, fmt(t, tdy), '', 'end'); });
    var stepM = span > 480 ? 120 : span > 240 ? 60 : span > 120 ? 24 : span > 36 ? 12 : span > 18 ? 6 : 3, lastX = -1e9;
    for (var m = mStart; m <= mEnd; m++) {
      if (m % stepM !== 0) continue;
      var x = X(m), lb = stepM >= 12 ? String(Math.floor(m / 12)) : tOf(m).slice(2, 4) + '.' + tOf(m).slice(4, 6), lwd = tw(lb, 12);
      S('line', { x1: x, x2: x, y1: h - bot, y2: h - bot + 4, 'class': 'axis' }, svg);
      if (x - lwd / 2 < lastX + 10 || x + lwd / 2 > w) continue;
      T(svg, x, h - 8, lb, '', 'middle'); lastX = x + lwd / 2;
    }
    S('line', { x1: x0, x2: x1, y1: h - bot, y2: h - bot, 'class': 'axis' }, svg);
    (o.ref || []).forEach(function (r) {
      var y = Y(r.v); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'ref', 'stroke-dasharray': '4 3' }, svg);
      if (r.label) T(svg, x1 - 4, y - 5, r.label, 'strong', 'end');
    });
    var ends = [];
    cut.forEach(function (c, k) {
      if (!c.m.length) return;
      var d = '', prev = null, gap = o.gap || 1;
      c.m.forEach(function (m, i) {
        var x = X(m), y = Y(c.v[i]);
        d += (!d || (prev != null && m - prev > gap * 3) ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1); // 자료가 빠진 시점은 잇지 않는다
        prev = m;
      });
      if (o.area && k === 0) {
        var a = 'M' + X(c.m[0]).toFixed(1) + ',' + (h - bot) + d.replace(/^M/, 'L') + 'L' + X(c.m[c.m.length - 1]).toFixed(1) + ',' + (h - bot) + 'Z';
        S('path', { d: a, 'class': 'ec-area ec-area-' + c.s.cls }, svg);
      }
      var p = S('path', { d: d, 'class': 'ec-l ec-l-' + c.s.cls }, svg);
      if (c.s.dash) p.setAttribute('stroke-dasharray', '5 4');
      var n = c.m.length, xe = X(c.m[n - 1]), ye = Y(c.v[n - 1]);
      S('circle', { cx: xe, cy: ye, r: 4, 'class': 'ec-dot ec-d-' + c.s.cls }, svg);
      ends.push({ y: ye, t: endLab[k] });
    });
    if (!narrow) {
      ends.sort(function (a, b) { return a.y - b.y; });
      for (var i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
      ends.forEach(function (e) { T(svg, x1 + 8, e.y + 4, e.t, 'strong', 'start'); });
    }
    var hair = S('line', { x1: 0, x2: 0, y1: top, y2: h - bot, 'class': 'hair' }, svg); hair.style.display = 'none';
    var dots = cut.map(function (c) { var dd = S('circle', { r: 4.5, 'class': 'ec-dot ec-d-' + c.s.cls }, svg); dd.style.display = 'none'; return dd; });
    var hit = S('rect', { x: x0, y: top, width: Math.max(1, x1 - x0), height: h - top - bot, 'class': 'hit', tabindex: 0 }, svg), curM = null;
    var ms = []; cut.forEach(function (c) { c.m.forEach(function (m) { if (ms.indexOf(m) < 0) ms.push(m); }); }); ms.sort(function (a, b) { return a - b; });
    function near(m) { var b = ms[0]; ms.forEach(function (x) { if (Math.abs(x - m) < Math.abs(b - m)) b = x; }); return b; }
    function at2(m) {
      hair.style.display = ''; hair.setAttribute('x1', X(m)); hair.setAttribute('x2', X(m));
      cut.forEach(function (c, k) { var i = c.m.indexOf(m); if (i < 0) { dots[k].style.display = 'none'; return; } dots[k].style.display = ''; dots[k].setAttribute('cx', X(m)); dots[k].setAttribute('cy', Y(c.v[i])); });
      var info = { title: lab(tOf(m)), rows: cut.map(function (c) { var i = c.m.indexOf(m); return [c.s.name, i < 0 ? '–' : fmt(c.v[i], tdOf(c)) + u]; }) };
      var bx = box.getBoundingClientRect(), sv = svg.getBoundingClientRect(), k2 = sv.width / w;
      V.showTip(box, info, (X(m) * k2) + (sv.left - bx.left), (top + 4) * k2 + (sv.top - bx.top));
    }
    function off() { curM = null; hair.style.display = 'none'; dots.forEach(function (dd) { dd.style.display = 'none'; }); V.hideTip(box); }
    function move(e) {
      var sv = svg.getBoundingClientRect(), x = (e.clientX - sv.left) * (w / sv.width);
      var m = near(Math.max(mStart, Math.min(mEnd, Math.round(mStart + (x - x0) / (x1 - x0) * span))));
      if (m !== curM) { curM = m; at2(m); }
    }
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', off);
    hit.addEventListener('focus', function () { curM = ms[ms.length - 1]; at2(curM); }); hit.addEventListener('blur', off);
    hit.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      e.preventDefault(); var i = ms.indexOf(curM == null ? ms[ms.length - 1] : curM); curM = ms[Math.max(0, Math.min(ms.length - 1, i + d))]; at2(curM);
    });
  }

  /* 막대(부호 있는 값 또는 건수): s {t, v}, o {range, y0, y1, td, unit, aria, name, lab, pos} */
  function mbars(box, s, o) {
    o = o || {};
    var lab = o.lab || ymL, W = cutWin(s, o), t = W.t, v = W.v;
    uNote(box, [s], o);
    var yearly = false, ulab = null;
    if (uOn(o.p) && o.rule) { // 분기·반기·연: 정한 방법으로 묶은 막대(기간 끝 달 자리)
      var ux = uList(box, [{ name: o.name, rn: o.rn, t: s.t, v: s.v, rule: o.rule, br: o.br, base: o.base, bn: o.bn, td: o.td || 0, ru: o.unit, kind: o.kind }], o)[0];
      t = ux.A.m.map(function (m, i) { return tOf(m + (GQ.UM[ux.A.u] || 1) - 1); }); v = ux.A.v; ulab = ux.A.lab;
    }
    if (!t.length) { box.appendChild(el('p', 'note', '고른 기간에는 자료가 없습니다.')); return; }
    if (!ulab && t.length > 132 && o.sumYear) { // 막대가 너무 많으면 해마다 합친다(건수 자료)
      var yt = [], yv = [], cy = null, cnt = [];
      t.forEach(function (x, i) { var y = x.slice(0, 4); if (y !== cy) { cy = y; yt.push(y + '12'); yv.push(0); cnt.push(0); } yv[yv.length - 1] += v[i]; cnt[cnt.length - 1]++; });
      t = yt; v = yv; yearly = cnt;
    }
    var w = wOf(box), narrow = w < 520, h = o.h || 200, top = 12, bot = 26;
    var lo = Math.min(0, Math.min.apply(null, v)), hi = Math.max(0, Math.max.apply(null, v)), pad = (hi - lo) * 0.08 || 1; hi += pad; if (lo < 0) lo -= pad;
    var tks = ticks(lo, hi, 4), tdy = tdNeed(tks), lw = Math.max.apply(null, tks.map(function (x) { return tw(fmt(x, tdy), 12); })) + 12;
    var svg = svgIn(box, w, h, o.aria), x0 = lw, x1 = w - 6, cw = (x1 - x0) / t.length, bw = Math.max(1.5, Math.min(22, cw * 0.66));
    function Y(x) { return top + (hi - x) / (hi - lo) * (h - top - bot); }
    tks.forEach(function (x) { var y = Y(x); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, fmt(x, tdy), '', 'end'); });
    var lastX = -1e9, every = t.length > 60 ? (t.length > 200 ? 5 : 2) : 1, yi = 0;
    t.forEach(function (tt, i) {
      var x = x0 + i * cw + (cw - bw) / 2, y0 = Y(0), y1 = Y(v[i]), g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      var r = Math.min(4, bw / 2), up = v[i] >= 0, hh = Math.abs(y1 - y0);
      var d = up ? 'M' + x + ',' + y0 + 'V' + (y1 + r) + 'Q' + x + ',' + y1 + ' ' + (x + r) + ',' + y1 + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + y1 + ' ' + (x + bw) + ',' + (y1 + r) + 'V' + y0 + 'Z'
        : 'M' + x + ',' + y0 + 'V' + (y1 - r) + 'Q' + x + ',' + y1 + ' ' + (x + r) + ',' + y1 + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + y1 + ' ' + (x + bw) + ',' + (y1 - r) + 'V' + y0 + 'Z';
      if (hh < r * 2) d = 'M' + x + ',' + Math.min(y0, y1) + 'h' + bw + 'v' + Math.max(1, hh) + 'h' + (-bw) + 'Z';
      S('path', { d: d, 'class': 'ec-bar ' + (o.pos ? 'ec-up' : up ? 'ec-up' : 'ec-dn') }, g);
      S('rect', { x: x0 + i * cw, y: top, width: cw, height: h - top - bot, 'class': 'hit' }, g);
      bindTip(box, g, { title: ulab ? ulab[i] : yearly ? tt.slice(0, 4) + '년 합계' + (yearly[i] < 12 ? '(' + yearly[i] + '개월)' : '') : lab(tt), rows: [[o.name || '값', (o.pos ? fmt(v[i], o.td || 0) : sg(v[i], o.td || 0)) + (o.unit || '')]] });
      var first = yearly || (ulab && (i === 0 || tt.slice(0, 4) !== t[i - 1].slice(0, 4))) ? true : (+tt.slice(4) <= stepOf(o.p) && +tt.slice(4) >= 1 && (o.p === 'Q' ? +tt.slice(4) === 3 : +tt.slice(4) === 1));
      if (first) {
        if (yi++ % every === 0) {
          var lb = narrow ? tt.slice(2, 4) + '년' : tt.slice(0, 4) + '년', lx = x + bw / 2, lwd = tw(lb, 12);
          if (lx - lwd / 2 > lastX + 8 && lx + lwd / 2 < w) { T(svg, lx, h - 8, lb, '', 'middle'); lastX = lx + lwd / 2; }
        }
      }
    });
    S('line', { x1: x0, x2: x1, y1: Y(0), y2: Y(0), 'class': 'axis' }, svg);
  }

  /* 가로 순위 막대: rows [{label, v, hi, on}], o {fmt, ref:{v,label}, aria, name} */
  function hbars(box, rows, o) {
    o = o || {};
    if (!rows.length) { box.appendChild(el('p', 'note', '자료가 없습니다.')); return; }
    var w = wOf(box), rh = 24, bh = 14, top = 6;
    var lw = Math.max.apply(null, rows.map(function (r) { return tw(r.label, 12, r.hi ? 700 : 400); })) + 12;
    var vw = Math.max.apply(null, rows.map(function (r) { return tw(o.fmt(r.v), 12, 600); })) + 10;
    var vals = rows.map(function (r) { return r.v; }).concat(o.ref ? [o.ref.v] : []);
    var lo = Math.min(0, Math.min.apply(null, vals)), hi = Math.max(0, Math.max.apply(null, vals));
    if (hi === lo) hi = lo + 1;
    var neg = lo < 0, h = top + rows.length * rh + (o.ref ? 20 : 6), svg = svgIn(box, w, h, o.aria), x0 = lw + (neg ? vw : 0), x1 = w - vw;
    function X(v) { return x0 + (v - lo) / (hi - lo) * (x1 - x0); }
    var xb = X(0), xr = null;
    if (o.ref) { xr = X(o.ref.v); S('line', { x1: xr, x2: xr, y1: top - 2, y2: top + rows.length * rh + 4, 'class': 'ref', 'stroke-dasharray': '4 3' }, svg); }
    rows.forEach(function (r, i) {
      var y = top + i * rh + (rh - bh) / 2, g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      S('rect', { x: 0, y: top + i * rh, width: w, height: rh, 'class': 'hit' }, g);
      T(g, lw - 8, y + bh / 2 + 4, r.label, r.hi ? 'strong' : 'ink', 'end');
      var xa = Math.min(X(r.v), xb), xz = Math.max(X(r.v), xb), bw = Math.max(1, xz - xa), rd = Math.min(4, bw / 2, bh / 2), pos = r.v >= 0;
      var d = pos ? 'M' + xa + ',' + y + 'H' + (xz - rd) + 'Q' + xz + ',' + y + ' ' + xz + ',' + (y + rd) + 'V' + (y + bh - rd) + 'Q' + xz + ',' + (y + bh) + ' ' + (xz - rd) + ',' + (y + bh) + 'H' + xa + 'Z'
        : 'M' + xz + ',' + y + 'H' + (xa + rd) + 'Q' + xa + ',' + y + ' ' + xa + ',' + (y + rd) + 'V' + (y + bh - rd) + 'Q' + xa + ',' + (y + bh) + ' ' + (xa + rd) + ',' + (y + bh) + 'H' + xz + 'Z';
      S('path', { d: d, 'class': 'ec-bar ' + (r.hi ? 'ec-hi' : 'ec-mu') }, g);
      T(g, pos ? xz + 6 : xa - 6, y + bh / 2 + 4, o.fmt(r.v), r.hi ? 'strong' : 'ink halo', pos ? 'start' : 'end');
      bindTip(box, g, { title: r.label, rows: [[o.name || '값', o.fmt(r.v)]] });
      if (r.on) { g.style.cursor = 'pointer'; g.addEventListener('click', r.on); g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); r.on(); } }); }
    });
    S('line', { x1: xb, x2: xb, y1: top - 2, y2: top + rows.length * rh, 'class': 'axis' }, svg);
    if (o.ref) T(svg, xr, top + rows.length * rh + 16, o.ref.label + ' ' + o.fmt(o.ref.v), 'strong', 'middle');
  }

  function spark(box, s, cls, n) {
    var k0 = Math.max(0, s.t.length - (n || 36)), v = s.v.slice(k0);
    if (v.length < 2) return;
    var w = 120, h = 34, lo = Math.min.apply(null, v), hi = Math.max.apply(null, v); if (hi === lo) { hi += 1; lo -= 1; }
    var svg = S('svg', { viewBox: '0 0 ' + w + ' ' + h, 'class': 'ec-spark', 'aria-hidden': 'true', preserveAspectRatio: 'none' }, box);
    var d = '';
    v.forEach(function (x, i) { var X = 2 + i / Math.max(1, v.length - 1) * (w - 6), Y = 3 + (hi - x) / (hi - lo) * (h - 6); d += (d ? 'L' : 'M') + X.toFixed(1) + ',' + Y.toFixed(1); });
    S('path', { d: d + 'L' + (w - 4) + ',' + h + 'L2,' + h + 'Z', 'class': 'ec-sp-a ec-area-' + cls }, svg);
    S('path', { d: d, 'class': 'ec-l ec-l-' + cls, 'vector-effect': 'non-scaling-stroke' }, svg);
    S('circle', { cx: w - 4, cy: 3 + (hi - v[v.length - 1]) / (hi - lo) * (h - 6), r: 2.6, 'class': 'ec-dot ec-d-' + cls }, svg);
  }

  /* ── 화면 조각 ─────────────────────────── */
  var SHELL = null, Q = null; // 조회 칸(qcard)이 그리는 동안의 카드 껍데기와 그 카드의 조회 조건
  function card(parent, title, sub, wide) {
    if (SHELL) {
      var sh = SHELL; SHELL = null;
      sh.querySelector(':scope > .card-top > h4').textContent = title;
      var sp = sh.querySelector(':scope > p.sub'); sp.textContent = sub || ''; sp.hidden = !sub;
      if (wide) sh.classList.add('wide');
      return sh;
    }
    var c = el('section', 'chart-card ec-card' + (wide ? ' wide' : ''));
    var top = el('div', 'card-top'); top.appendChild(el('h4', null, title)); c.appendChild(top);
    if (sub) c.appendChild(el('p', 'sub', sub));
    parent.appendChild(c);
    return c;
  }
  function chartBox(c) { var b = el('div', 'chart'); c.appendChild(b); return b; }
  function legend(c, items) {
    var lg = el('div', 'legend');
    items.forEach(function (it) { var s = el('span'); s.appendChild(el('i', 'line ec-lg-' + it[1] + (it[2] ? ' dash' : ''))); s.appendChild(document.createTextNode(it[0])); lg.appendChild(s); });
    c.appendChild(lg);
  }
  function src(c, text, rep) { c.appendChild(el('p', 'src', text)); c._rep = { src: (rep || text).replace(/^자료:\s*/, ''), note: '' }; }
  function csvBtn(c, name, head, rows) {
    var top = c.querySelector(':scope > .card-top') || c;
    if (top !== c) top = top.querySelector(':scope > .ec-dls') || top.appendChild(el('span', 'ec-dls'));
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
      if (c.__ua && c.__uu) { // 단위로 묶었으면: 첫 줄에 단위·묶는 방법, 자료 전체 기간을 기간마다
        var U = GQ.ucsv(c.__ua.map(function (x) { return { name: x.name, A: x.F, unit: x.unit, bn: x.bn }; }), c.__uu);
        head = U.head; go(U.rows); head = h0; return;
      }
      var rs = typeof rows === 'function' ? rows() : rows;
      if (rs && typeof rs.then === 'function') { b.disabled = true; rs.then(function (x) { b.disabled = false; go(x); }, function () { b.disabled = false; }); } else go(rs);
    });
    top.appendChild(b);
    return b;
  }
  function r6(x) { return x == null || !isFinite(x) ? '' : Math.round(x * 1e6) / 1e6; }
  function tKey(t, p) { return p === 'Q' ? t.slice(0, 4) + '.' + Math.ceil(+t.slice(4, 6) / 3) + '/4' : t.slice(0, 4) + '.' + t.slice(4, 6); }
  function csvRows(list, p) { // 여러 계열 → 시점마다 한 줄
    var ts = {}, maps = list.map(function (s) { var m = {}; if (s && s.t) s.t.forEach(function (t, i) { ts[t] = 1; m[t] = s.v[i]; }); return m; });
    return Object.keys(ts).sort().map(function (t) { return [tKey(t, p)].concat(maps.map(function (m) { return m[t] == null ? '' : r6(m[t]); })); });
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
  function tableView(c, cols, rows, open) {
    var d = el('details', 'tview'), s = el('summary', null, '표로 보기'); d.appendChild(s); if (open) d.open = true;
    var wrap = el('div', 'mini-wrap'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    cols.forEach(function (x, i) { var e = el('th', i ? 'num' : null, x); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'); rows.forEach(function (r) { var rw = el('tr'); r.forEach(function (x, i) { rw.appendChild(el('td', i ? 'num' : null, x)); }); bd.appendChild(rw); });
    tb.appendChild(bd); wrap.appendChild(tb); d.appendChild(wrap); c.appendChild(d);
    return d;
  }
  function cq() { return Q || st; } // 지금 그리는 카드의 조회 조건(없으면 화면 조건)
  function P(o) { var q = cq(); o.range = q.range; o.y0 = q.y0; o.y1 = q.y1; o.m0 = q.m0; o.m1 = q.m1; return o; }
  function win(s) { var q = cq(); return cutWin(s, { range: q.range, y0: q.y0, y1: q.y1, m0: q.m0, m1: q.m1 }); }
  function perLab(q) { return q.m0 != null ? GQ.pkSpan(q.m0, q.m1, 'M') : q.y0 != null ? (q.y0 === q.y1 ? q.y0 + '년' : q.y0 + '~' + q.y1 + '년') : q.range ? '최근 ' + (q.range < 12 ? q.range + '개월' : Math.round(q.range / 12) + '년') : '자료 전체 기간'; }
  function perEnc(q) { return q.m0 != null ? q.m0 + '-' + q.m1 : 'p' + (q.range || 0); }
  function perDec(v, q) { var pm = /^p(\d+)$/.exec(v || ''), ab = String(v || '').split('-'); if (pm) { q.range = +pm[1]; q.m0 = q.m1 = null; } else if (/^\d{6}$/.test(ab[0]) && /^\d{6}$/.test(ab[1] || '')) { q.m0 = ab[0] < ab[1] ? ab[0] : ab[1]; q.m1 = ab[0] < ab[1] ? ab[1] : ab[0]; } q.y0 = q.y1 = null; return q; }
  /* ── 단위(assets/site.js GBQ.agg): 고른 단위가 그 자료의 공표 단위보다 길면 묶어 그린다 ── */
  function UU(p) { var q = cq(); return GQ ? GQ.ueff(q.u, p || 'M') : (p || 'M'); }
  function uOn(p) { return !!GQ && UU(p) !== (p || 'M'); }
  function uWin(list, p) { // 고른 기간 → [시작, 끝](자료 시점 키, 빠른 단추는 고른 단위 경계에 맞춤)
    var q = cq(), ks = {}; list.forEach(function (s) { s.t.forEach(function (t) { ks[t] = 1; }); });
    var ts = Object.keys(ks).sort(); if (!ts.length) return [null, null];
    if (q.m0 != null) return [q.m0, q.m1];
    if (q.y0 != null) return [q.y0 + '01', q.y1 + '12'];
    var f = p || 'M', U = UU(f), pre = q.range || 0, r = GQ.urange(ts, U, f)(pre ? Math.max(1, Math.round(GQ.upre(pre, PRE_M, U, 'M') / (f === 'Q' ? 3 : 1))) : 0);
    return [ts[r[0]], ts[r[1]]];
  }
  function uNote(box, list, o) { // 카드에 남김: 기간 칸(공표 시점·단위)과 단위 칸(계열마다 묶는 방법)
    var c = box && box.closest ? box.closest('.chart-card') : null; if (!c) return;
    var ks = {}; (c.__ts || []).forEach(function (t) { ks[t] = 1; }); list.forEach(function (s) { (s.t || []).forEach(function (t) { ks[t] = 1; }); });
    c.__ts = Object.keys(ks).sort(); c.__p = o.p || c.__p || 'M';
    var rs = list.filter(function (s) { return s.rule || o.rule; }).map(function (s) { return [s.uname || s.name, s.rule || o.rule, s.br || o.br, s.bn || o.bn]; });
    if (rs.length) c.__rules = (c.__rules || []).concat(rs);
  }
  function uList(box, list, o) { // 계열 → 묶은 계열(카드에 남겨 그래프 읽기·CSV·자동 검증이 같은 값을 쓴다)
    var c = box && box.closest ? box.closest('.chart-card') : null, f = o.p || 'M', U = UU(f), W = uWin(list, f), span = W[0] ? GQ.pkSpan(W[0], W[1], f === 'Q' ? 'Q' : 'M') : '';
    return list.map(function (s) {
      var opt = { nat: f, u: U, rule: s.rule || o.rule || 'avg', base: s.base || o.base || null, baseRule: s.br || o.br || 'avg', a: W[0], b: W[1] };
      var A = GQ.agg({ t: s.t, v: s.v }, opt), x = { s: s, name: s.rn || s.name, A: A, d: s.td == null ? (o.td == null ? 1 : o.td) : s.td, unit: s.ru != null ? s.ru : (o.unit || ''), kind: s.kind || o.ukind, bn: s.bn || o.bn, src: { t: s.t, v: s.v }, base: opt.base, a: W[0], b: W[1] };
      opt.a = opt.b = null; x.F = GQ.agg({ t: s.t, v: s.v }, opt); // CSV: 자료 전체 기간
      if (c) { (c.__ua = c.__ua || []).push(x); c.__uu = U; c.__us = span; GQ.ureg(c, x, span); }
      return x;
    });
  }
  function winLab() { return perLab(cq()); }
  function read(c, lines, opt) { // 단위로 묶었으면 묶은 값으로 다시 읽는다(계열이 많으면 앞 세 계열)
    var u = c && c.__ua && c.__uu && !(opt && opt.title);
    if (u && c.__gbqu) c.__gbqu.max = 3;
    if (window.GBR) GBR.box(c, u ? GQ.uread(c.__ua, { span: c.__us, max: 3 }) : lines, opt);
  }
  function TR(o) { return window.GBR ? GBR.trend(o) : []; }
  function rangeBar(parent, redraw, yy) {
    var g = chips(parent, [[36, '최근 3년'], [60, '5년'], [120, '10년'], [240, '20년'], [0, '가장 긴 기간']], st.y0 == null ? st.range : -1, function (v) { st.range = v; st.y0 = st.y1 = null; redraw(); }, '기간');
    yy = yy.slice();
    if (st.y0 != null) { yy[0] = Math.min(yy[0], st.y0); yy[1] = Math.max(yy[1], st.y1); }
    var w = el('span', 'ec-yr'), s0 = el('select', 'ec-sel'), s1 = el('select', 'ec-sel');
    s0.setAttribute('aria-label', '시작 연도'); s1.setAttribute('aria-label', '끝 연도');
    for (var y = yy[0]; y <= yy[1]; y++) { var o0 = el('option', null, y + '년'); o0.value = y; s0.appendChild(o0); var o1 = el('option', null, y + '년'); o1.value = y; s1.appendChild(o1); }
    s0.value = st.y0 != null ? st.y0 : Math.max(yy[0], yy[1] - Math.round((st.range || (yy[1] - yy[0] + 1) * 12) / 12) + 1); s1.value = st.y1 != null ? st.y1 : yy[1];
    function on(e) { var a = +s0.value, b = +s1.value; if (a > b) { if (e && e.target === s1) a = b; else b = a; } st.y0 = a; st.y1 = b; redraw(); }
    s0.addEventListener('change', on); s1.addEventListener('change', on);
    w.appendChild(el('span', 'ec-yr-l', '기간 직접 고르기')); w.appendChild(s0); w.appendChild(el('span', 'ec-yr-t', '~')); w.appendChild(s1);
    parent.appendChild(w);
    return g;
  }
  function kpi(grid, o) {
    var k = el('article', 'ec-kpi' + (o.go ? ' rm-go' : ''));
    var hd = el('div', 'ec-kpi-h'); hd.appendChild(el('span', 'ec-kpi-l', o.label)); hd.appendChild(el('span', 'ec-kpi-t', o.when)); k.appendChild(hd);
    var vv = el('p', 'ec-kpi-v'); vv.appendChild(document.createTextNode(o.value)); if (o.unit) vv.appendChild(el('small', null, o.unit)); k.appendChild(vv);
    (o.deltas || [o.delta]).forEach(function (x) {
      if (!x) return;
      var dl = el('p', 'ec-kpi-d ' + (x[0] > 0 ? 'up' : x[0] < 0 ? 'dn' : 'eq'));
      dl.appendChild(el('span', 'ec-arr', x[0] > 0 ? '▲' : x[0] < 0 ? '▼' : '■')); dl.appendChild(document.createTextNode(x[1])); k.appendChild(dl);
    });
    if (o.s && o.s.t.length > 2) spark(k, o.s, o.cls || 'b', o.n || 36);
    k.appendChild(el('p', 'ec-kpi-s', o.src));
    if (o.go) { var a = el('a', 'rm-kpi-go', o.goLabel || '자세히'); a.href = o.go; k.appendChild(a); }
    grid.appendChild(k);
    return k;
  }
  function keepY(f) { var y = window.scrollY; f(); window.scrollTo(0, y); }
  function lvl(g, gm) { if (!g) return 'pr-0'; var k = Math.max(1, Math.min(3, Math.ceil(Math.abs(g) / gm * 3 - 1e-9))); return (g > 0 ? 'pr-a' : 'pr-b') + k; }

  /* ── 공통 화면 묶음 ─────────────────────── */
  // 출처 줄: 기관 「통계」(표 번호), 마지막 시점
  function srcOf(set, extra) {
    if (!set) return '';
    var s = set.src || {}, lab = labOf(set.p);
    return '자료: ' + s.org + ' 「' + s.stat + '」' + (s.tbl ? '(' + s.via + ' ' + s.tbl + ')' : s.via ? '(' + s.via + ')' : '') + ', ' + lab(set.last) + ' 기준' + (set.note ? '. ' + set.note : '') + (extra ? '. ' + extra : '');
  }
  function lastT(set) { return set ? set.last : null; }
  // 17개 시도 타일 지도: vals {코드: {v, tip:[[k,v]]}}, o {nat, fmt, d, unit, diffU, sel, go, none}
  function tileMap(hero, vals, o) {
    var map = el('div', 'ec-tiles rm-tiles'); map.setAttribute('role', 'list');
    var natR = o.nat == null ? null : rr(o.nat, o.d);
    var gaps = Object.keys(vals).map(function (k) { return vals[k] && vals[k].v != null && natR != null ? Math.abs(rr(vals[k].v, o.d) - natR) : 0; });
    var gm = Math.max(Math.pow(10, -o.d), Math.max.apply(null, gaps.concat([0])));
    Object.keys(TILE).forEach(function (code) {
      var p = TILE[code], x = vals[code], g = x && x.v != null && natR != null ? rr(rr(x.v, o.d) - natR, o.d) : null;
      var b = el('div', 'ec-tile ' + (x && x.v != null ? (natR == null ? 'pr-0' : lvl(o.flip ? -g : g, gm)) : 'none') + (code === o.sel ? ' sel' : ''));
      if (x && x.merged) x = { none: '전남광주(통합)로 공표' };
      b.setAttribute('role', 'listitem');
      b.style.gridColumn = String(p[0] + 1); b.style.gridRow = String(p[1] + 1);
      b.appendChild(el('b', 'ec-tile-n', FULLN[code]));
      if (x && x.v != null) {
        b.appendChild(el('span', 'ec-tile-v', o.fmt(x.v)));
        if (natR != null) b.appendChild(el('span', 'ec-tile-d', '전국 ' + (g === 0 ? '같음' : sg(g, o.d) + (o.diffU || ''))));
        b.setAttribute('aria-label', FULLN[code] + ' ' + o.fmt(x.v) + (natR != null ? ', 전국과 차이 ' + sg(g, o.d) + (o.diffU || '') : ''));
        b.tabIndex = 0;
        if (o.go) {
          b.style.cursor = 'pointer';
          b.addEventListener('click', function () { o.go(code); });
          b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.go(code); } });
        }
        bindTip(map, b, { title: FULLN[code], rows: x.tip || [] });
      } else b.appendChild(el('span', 'ec-tile-x', (x && x.none) || o.none || '공표 값 없음'));
      map.appendChild(b);
    });
    var lg = el('div', 'ec-pr-lg');
    lg.appendChild(el('span', null, o.loLab || '전국보다 낮음'));
    ['pr-b3', 'pr-b2', 'pr-b1', 'pr-0', 'pr-a1', 'pr-a2', 'pr-a3'].forEach(function (k) { lg.appendChild(el('i', k)); });
    lg.appendChild(el('span', null, o.hiLab || '높음'));
    if (natR != null) lg.appendChild(el('span', 'ec-pr-lg-n', '가장 진한 색은 전국과 ' + fmt(gm, o.d) + (o.diffU || '') + ' 차이'));
    return { map: map, lg: lg };
  }
  function mapReads(vals, o) { // 지도 읽기: 전국 값, 전국보다 높은·낮은 곳 수, 1·17위, 고른 지역 순위
    var L = [], G = window.GBR; if (!G) return L;
    var its = Object.keys(vals).filter(function (k) { return TILE[k] && vals[k] && vals[k].v != null && !vals[k].merged; }).map(function (k) { return { k: k, name: FULLN[k], v: rr(vals[k].v, o.d) }; });
    if (its.length < 3) return L;
    if (o.nat != null) L.push(o.when + ' 전국 ' + jo(o.what, '은', '는') + ' **' + o.fmt(o.nat) + '**');
    var natR = o.nat == null ? null : rr(o.nat, o.d);
    if (natR != null) {
      var up = its.filter(function (x) { return x.v > natR; }).length, dn = its.filter(function (x) { return x.v < natR; }).length;
      L.push(its.length + '개 시도 가운데 전국보다 높은 곳 ' + up + '곳, 낮은 곳 ' + dn + '곳' + (its.length - up - dn ? ', 같은 곳 ' + (its.length - up - dn) + '곳' : ''));
    }
    var srt = its.slice().sort(function (a, b) { return b.v - a.v; });
    var hiV = srt[0].v, loV = srt[srt.length - 1].v;
    var hiG = srt.filter(function (x) { return x.v === hiV; }), loG = srt.filter(function (x) { return x.v === loV; });
    function grp(g) { return g.map(function (x) { return x.name; }).join('·') + '(' + o.fmt(g[0].v) + ')'; }
    if (hiV !== loV) L.push('가장 높은 곳은 ' + grp(hiG) + ', 가장 낮은 곳은 ' + grp(loG));
    var me = its.filter(function (x) { return x.k === o.sel; })[0];
    if (me && natR != null) {
      var g = rr(me.v - natR, o.d);
      L.push(me.name + ' ' + RO(o.fmt(me.v)) + ' 전국' + (g === 0 ? '과 같음' : '보다 ' + fmt(Math.abs(g), o.d) + (o.diffU || '') + ' ' + (g > 0 ? '높음' : '낮음')));
    }
    return L;
  }
  function hero(body, o) { // 지도 머리: o {eyebrow, title, desc, chips:[[opts,val,on,label]], vals, map:{...}, src, csv:[name, head, rowsFn], reads}
    var h = el('section', 'ec-hero ec-hero-wx ec-hero-pr rm-hero');
    var ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', o.eyebrow));
    ht.appendChild(el('h3', null, o.title));
    ht.appendChild(el('p', 'ec-hero-p', o.desc));
    (o.chips || []).forEach(function (c) { chips(ht, c[0], c[1], c[2], c[3]); });
    var tm = tileMap(h, o.vals, o.map);
    ht.appendChild(tm.lg);
    if (o.csv) { var dl = el('div', 'ec-hero-dl'); dl.appendChild(el('span', null, o.csv[3] || '지도 자료(전국·시도, 공표 첫 시점부터)')); csvBtn(dl, o.csv[0], o.csv[1], o.csv[2]); ht.appendChild(dl); }
    h.appendChild(ht);
    h.appendChild(tm.map);
    h.appendChild(el('p', 'src', o.src));
    read(h, mapReads(o.vals, o.map).concat(o.more || []), { title: '지도 읽기' });
    body.appendChild(h);
    return h;
  }
  function tsOf(list) { var ks = {}; list.forEach(function (s) { if (s && s.t) s.t.forEach(function (t) { ks[t] = 1; }); }); return Object.keys(ks).sort(); } // 자료 시점(기간 고르기 칸)
  function yearsOf(list) {
    var a = 9999, b = 0;
    list.forEach(function (s) { if (s && s.t && s.t.length) { a = Math.min(a, +s.t[0].slice(0, 4)); b = Math.max(b, +s.t[s.t.length - 1].slice(0, 4)); } });
    return a > b ? [2000, new Date().getFullYear()] : [a, b];
  }

  var CLS = ['a', 'b', 'k', 'g4', 'g5', 'g6'];
  // 여러 지역 비교선: o {cat, id, regs, title, sub, unit, td, kind, ref, conv(s)->s, csvName, csvHead, set, note}
  function regionLine(cards, o) {
    var set = o.set || setOf(o.cat, o.id), p = set.p, lab = labOf(p);
    var ur = uRule(o.id, o.m || 'raw'); // 묶는 방법(o.m: 보이는 값)
    var list = o.regs.map(function (r, i) { var s0 = ser(o.cat, o.id, r), s = s0; if (s && o.conv) s = o.conv(s); return s && s.t.length ? { name: rn(r), t: s.t, v: s.v, cls: CLS[i], dash: i === 2, code: r, rule: ur && ur.rule, br: ur && ur.br, base: ur && ur.br ? s0 : null, rn: rn(r) + ' ' + (o.uwhat || o.what || set.nm) } : null; }).filter(Boolean);
    var c = card(cards, o.title, o.sub, o.wide);
    if (o.chips) o.chips.forEach(function (x) { chips(c, x[0], x[1], x[2], x[3]); });
    legend(c, list.map(function (s, i) { return [s.name, s.cls, i === 2]; }));
    tchart(chartBox(c), list, P({ unit: o.unit, td: o.td, ref: o.ref, aria: o.title, lab: lab, zero: o.zero, area: o.area, p: p, ukind: o.kind === 'rate' || o.unit === '%' ? 'rate' : o.ukind }));
    src(c, srcOf(set, o.note));
    var rawH = o.regs.map(function (r) { return rn(r) + ' ' + set.nm + (set.u ? '(' + set.u + ')' : ''); });
    csvBtn(c, o.csvName || o.title, ['시점'].concat(rawH, o.conv ? list.map(function (x) { return x.name + ' ' + o.convName; }) : []), function () {
      return csvRows(o.regs.map(function (r) { return ser(o.cat, o.id, r); }).concat(o.conv ? list : []), p);
    });
    var L = [];
    if (list.length && window.GBR) {
      var a = list[0];
      L = TR({ name: a.name + ' ' + (o.what || set.nm), t: a.t, v: a.v, lab: lab, unit: o.unit, d: o.td, kind: o.kind || 'index', step: o.step === false ? null : p === 'Q' ? '전분기' : '전월', yoy: o.yoy === false ? null : yoyK(p), stepUnit: p === 'Q' ? '분기' : '개월', minRun: 3, ref: o.refRead, win: win(a), winLab: winLab() });
      if (list[1]) L = L.concat(GBR.pair({ a: { name: a.name, t: a.t, v: a.v }, b: { name: list[1].name, t: list[1].t, v: list[1].v }, lab: lab, unit: o.unit, d: o.td, kind: o.kind === 'rate' ? 'rate' : 'index', stepUnit: p === 'Q' ? '분기' : '개월', win: { a: win(a), b: win(list[1]) }, winLab: winLab() }).slice(0, 2));
      if (o.extra) L = L.concat(o.extra(list));
      read(c, L);
    }
    return c;
  }
  // 한 지역 여러 계열(유형·용도): o {series:[{name, s}], title, sub, unit, td, kind, set, csvName}
  function multiLine(cards, o) {
    var set = o.set, p = set.p, lab = labOf(p);
    var list = o.series.filter(function (x) { return x.s && x.s.t.length; }).map(function (x, i) { var ur = x.id ? uRule(x.id, o.m || 'raw') : null; return { name: x.name, t: x.s.t, v: x.s.v, cls: ['a', 'b', 'g4', 'g5', 'k', 'g6', 'g1', 'g2', 'g7'][i] || 'k', rule: ur && ur.rule, br: ur && ur.br, base: ur && ur.br ? x.raw : null, rn: (o.lead || '') + x.name + (o.uwhat ? ' ' + o.uwhat : '') }; });
    var c = card(cards, o.title, o.sub, o.wide);
    if (o.chips) o.chips.forEach(function (x) { chips(c, x[0], x[1], x[2], x[3]); });
    legend(c, list.map(function (s) { return [s.name, s.cls]; }));
    tchart(chartBox(c), list, P({ unit: o.unit, td: o.td, ref: o.ref, aria: o.title, lab: lab, zero: o.zero, p: p, ukind: o.kind === 'rate' || o.unit === '%' ? 'rate' : o.kind === 'amount' ? 'amount' : 'price' }));
    src(c, o.srcText || srcOf(set, o.note));
    csvBtn(c, o.csvName || o.title, ['시점'].concat(list.map(function (s) { return s.name + (o.u ? '(' + o.u + ')' : set.u ? '(' + set.u + ')' : ''); })), function () { return csvRows(o.series.map(function (x) { return x.s; }), p); });
    if (window.GBR && list.length) {
      var lt = list[0].t[list[0].t.length - 1], rows = list.map(function (s) { var i = s.t.lastIndexOf(lt); return i < 0 ? null : { name: s.name, v: s.v[i] }; }).filter(Boolean);
      var L = TR({ name: (o.lead || '') + list[0].name, t: list[0].t, v: list[0].v, lab: lab, unit: o.unit, d: o.td, kind: o.kind || 'index', step: p === 'Q' ? '전분기' : '전월', yoy: yoyK(p), stepUnit: p === 'Q' ? '분기' : '개월', win: win(list[0]), winLab: winLab() }).slice(0, 1);
      if (rows.length >= 2) {
        var srt = rows.slice().sort(function (a, b) { return b.v - a.v; });
        L.push(lab(lt) + ' 가장 높은 것은 ' + srt[0].name + '(' + fmt(srt[0].v, o.td) + (o.unit || '') + '), 가장 낮은 것은 ' + srt[srt.length - 1].name + '(' + fmt(srt[srt.length - 1].v, o.td) + (o.unit || '') + ')');
      }
      if (o.extra) L = L.concat(o.extra(list));
      read(c, L);
    }
    return c;
  }
  // 시도 순위 막대: o {vals {코드: v}, nat, fmt, d, unit, kind, what, when, sel, title, sub, set, csv}
  function rankCard(cards, o) {
    var c = card(cards, o.title, o.sub, true);
    if (o.chips) o.chips.forEach(function (x) { chips(c, x[0], x[1], x[2], x[3]); });
    var rows = SIDO.filter(function (r) { return o.vals[r[0]] != null; }).map(function (r) { return { label: r[1], v: o.vals[r[0]], hi: r[0] === o.sel, code: r[0] }; }).sort(function (a, b) { return b.v - a.v; });
    c.appendChild(el('p', 'ec-sub-t', o.what + ' · ' + o.when + ' 기준'));
    hbars(chartBox(c), rows, { fmt: o.fmt, name: o.what, ref: o.nat != null ? { v: o.nat, label: '전국' } : null, aria: '시도별 ' + o.what });
    src(c, o.srcText);
    if (o.csv) csvBtn(c, o.csv[0], o.csv[1], o.csv[2]);
    if (window.GBR && rows.length >= 3) read(c, GBR.rank({ items: rows.map(function (x) { return { name: x.label, v: x.v }; }), focus: FULLN[o.sel], unit: o.unit, d: o.d, kind: o.kind || 'rate', what: o.when + ' ' + o.what, ref: o.nat != null ? { name: '전국', v: o.nat } : null }));
    c._tbl = null;
    return c;
  }
  // 전체 표: 지역마다 최근 값과 변화
  function fullTable(cards, o) { // o {title, sub, head, rows, csv, srcText, open}
    var c = card(cards, o.title, o.sub, true);
    var wrap = el('div', 'mini-wrap rm-tbl'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    o.head.forEach(function (x, i) { var e = el('th', i ? 'num' : null, x); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'); o.rows.forEach(function (r) { var rw = el('tr', r.hi ? 'rm-hi' : null); r.cells.forEach(function (x, i) { rw.appendChild(el(i ? 'td' : 'th', i ? 'num' : null, x)); }); bd.appendChild(rw); });
    tb.appendChild(bd); wrap.appendChild(tb); c.appendChild(wrap);
    src(c, o.srcText);
    if (o.csv) csvBtn(c, o.csv[0], o.csv[1], o.csv[2]);
    c._tbl = { head: o.head, widths: o.head.map(function (x, i) { return i ? 1.4 : 2.2; }), rows: o.rows.map(function (r) { return r.cells; }) };
    if (o.read) read(c, o.read);
    return c;
  }
  function reportBtn(body, title, lines, leadSrc, tables) {
    if (!(window.GBX && GBX.reportButton)) return;
    GBX.reportButton(body, '이 화면을 보고서로 저장(한글, 그래프·해설 포함)', function () {
      return GBX.pageReport({ title: title, sub: '공식 통계(국가통계포털·한국은행 경제통계시스템), 그래프 기간 ' + winLab(), root: body, lead: [{ h: '요약', lines: lines, src: leadSrc }], tables: tables || [], figH: '그래프와 해설' });
    });
  }


  /* ── 조회: 화면 조건 줄(지역·기간 → 조회 단추)과 카드마다의 조건(그 카드만 바꿈) ──
     모양은 사이트 공통(qbar·qbtn)과 같게: 고른 값은 '조회'를 눌러야 반영된다. */
  var FULLNM = { '00': '전국', '11': '서울특별시', '21': '부산광역시', '22': '대구광역시', '23': '인천광역시', '24': '광주광역시', '25': '대전광역시', '26': '울산광역시', '29': '세종특별자치시',
    '31': '경기도', '32': '강원특별자치도', '33': '충청북도', '34': '충청남도', '35': '전북특별자치도', '36': '전라남도', '37': '경상북도', '38': '경상남도', '39': '제주특별자치도', '19': '전남광주통합특별시' };
  function fullName(code) { if (FULLNM[code]) return FULLNM[code]; var sd = sggSido(code); return (sd ? FULLNM[sd] + ' ' : '') + rn(code); }
  var PER = [[36, '최근 3년'], [60, '최근 5년'], [120, '최근 10년'], [240, '최근 20년'], [0, '가장 긴 기간']];
  function selOf(opts, val, label) {
    var s = el('select', 'ec-sel'); s.setAttribute('aria-label', label);
    opts.forEach(function (o) { var e = el('option', null, o[1]); e.value = o[0]; s.appendChild(e); });
    if (val != null) s.value = String(val);
    return s;
  }
  function sggOpts(sg, sd) { // [{코드, 이름}] — 그 시도의 시군구(공표하는 계열만)
    if (!sg || !SGG[sg.cat] || !SGG[sg.cat].sets[sg.id]) return [];
    var nm = SGG[sg.cat].names, r = SGG[sg.cat].sets[sg.id].r;
    return Object.keys(nm).filter(function (k) { return nm[k][0] === sd && r[k]; }).sort(function (a, b) { return (nm[a][2] || 0) - (nm[b][2] || 0); }).map(function (k) { return [k, nm[k][1]]; });
  }
  // 지역 고르기(시도 + 공표하면 시군구): 돌려주는 get()은 고른 지역 코드
  function regPicker(box, sg, val, label) {
    var sd0 = /^\d{2}$/.test(val) ? val : (sggSido(val) || '37');
    var s1 = selOf([['00', '전국']].concat(SIDO, [['19', '전남광주(통합)']]), sd0, label || '시도');
    box.appendChild(s1);
    var s2 = null;
    function fill() {
      if (s2) { s2.remove(); s2 = null; }
      var os = s1.value === '00' ? [] : sggOpts(sg, s1.value);
      if (!os.length) return;
      s2 = selOf([['', FULLN[s1.value] + ' 전체']].concat(os), '', '시군구');
      if (os.some(function (o) { return o[0] === val; })) s2.value = val;
      s1.after(s2);
    }
    s1.addEventListener('change', function () { val = s1.value; fill(); });
    fill();
    return { get: function () { return s2 && s2.value ? s2.value : s1.value; } };
  }
  function perPicker(box, q) {
    var opts = PER.slice();
    if (q.y0 != null) opts.push(['c', perLab(q)]);
    var s = selOf(opts, q.y0 != null ? 'c' : q.range, '기간');
    box.appendChild(s);
    return { get: function () { return s.value === 'c' ? { range: q.range, y0: q.y0, y1: q.y1 } : { range: +s.value, y0: null, y1: null }; } };
  }
  function qBtn(label) { var b = el('button', 'qbtn', label || '조회'); b.type = 'button'; return b; }
  // 화면 조건 줄(사이트 공통 조회 GBQ.bar): 지역(시도·시군구) + 그래프 기간(빠른 단추·달 단위 직접 고르기·두 손잡이 막대) + 단위 → 「조회」
  // 고른 값은 「조회」를 눌러야 반영된다. o {sgg, ts(자료 시점), freq, period, note}
  function perOpts(ts, f, U) { // 빠른 단추(값은 달 수) → 고른 단위로 시점이 2개 이상인 것만, 고른 단위 경계에 맞춘 칸
    var k = GQ.UM[GQ.ueff(U, f)] || 1, kn = f === 'Q' ? 3 : 1;
    var P = PRE_M.filter(function (p) { return !p[0] || (p[0] % k === 0 && p[0] / k >= 2 && p[0] % kn === 0 && p[0] / kn >= 2); });
    return { presets: P, range: function (v) { return GQ.urange(ts, GQ.ueff(U, f), f)(v ? v / kn : 0); } };
  }
  function preFix(pre, P) { if (pre == null || P.some(function (p) { return +p[0] === +pre; })) return pre; var up = P.filter(function (p) { return p[0] && p[0] >= pre; }).sort(function (a, b) { return a[0] - b[0]; })[0]; return up ? up[0] : 0; }
  function rmHash() { if (GQ) GQ.hset('rmarket' + (cur ? '/' + cur : ''), { r: st.reg === '37' ? '' : st.reg, p: perEnc(st) === 'p120' ? '' : perEnc(st), u: st.u || '' }); }
  var PBOX = null; // 지역 경로 줄 자리(화면 맨 위)
  function pathLine(o) { // 지역 경로 줄(assets/site.js GQ.path): 전국 › 5극3특 권역 › 시도 › 시군구
    if (!PBOX || !GQ || !GQ.path) return;
    var rg = /^\d{2}$/.test(st.reg) ? st.reg : null, sdc = rg || sggSido(st.reg) || '37';
    var atSg = !rg && !!o.sgg && sggOpts(o.sgg, sdc).some(function (x) { return x[0] === st.reg; });
    GQ.path(PBOX, { grpLink: false, at: st.reg === '00' ? 'all' : atSg ? 'sg' : 'sd', sd: sdc === '00' ? null : sdc, sg: atSg ? { code: st.reg, name: rn(st.reg) } : null,
      has: { all: true, sd: true, sg: !!o.sgg }, sds: SIDO.map(function (r) { return r[0]; }).concat(['19']),
      kids: function (sd) { return sggOpts(o.sgg, sd); },
      go: function (lv, c) {
        st.reg = lv === 'all' ? '00' : c; GQ.clear('rmarket'); GQ.reg.set(/^\d{2}$/.test(st.reg) ? st.reg : (sggSido(st.reg) || st.reg));
        keepY(function () { show(cur); }); rmHash();
      },
      depth: o.depth || (o.sgg ? '공표 깊이: 이 지표는 시군구까지' + (st.reg === '00' ? '(공표하는 시군구만)' : (sggOpts(o.sgg, sdc).length ? '(' + rn(sdc) + ' ' + sggOpts(o.sgg, sdc).length + '곳 공표)' : '(이 시도는 시군구 공표 없음)')) : '공표 깊이: 이 지표는 시도까지(시군구는 공표하지 않음)') });
  }
  function screenBar(body, o) {
    pathLine(o);
    var bar = el('div', 'ec-cond rm-qbar'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '조회 조건');
    var r1 = el('div', 'ec-bar-top rm-qreg'); r1.appendChild(el('span', 'ec-bar-l', '지역')); bar.appendChild(r1);
    var rp = regPicker(r1, o.sgg, st.reg, '시도'), last = r1;
    var pend = { range: st.range, m0: st.m0, m1: st.m1, y0: null, y1: null, u: st.u };
    if (o.period !== false && o.ts && o.ts.length) {
      var f = o.freq || 'M', r2 = el('div', 'ec-bar-top rm-qper'), ph = el('div', 'qp-host');
      r2.appendChild(el('span', 'ec-bar-l', '그래프 기간')); r2.appendChild(ph); bar.appendChild(r2);
      var mk = function () {
        ph.textContent = '';
        var po = perOpts(o.ts, f, pend.u), pre = pend.m0 != null ? null : preFix(pend.range, po.presets);
        if (pre != null) pend.range = pre;
        GQ.period(ph, { ts: o.ts, freq: f, a: pend.m0, b: pend.m1, pre: pre, presets: po.presets, range: po.range,
          onChange: function (v) { if (v.pre != null) { pend.range = v.pre; pend.m0 = pend.m1 = null; } else { pend.m0 = v.a; pend.m1 = v.b; } } });
      };
      mk();
      GQ.ubar(r2, { v: pend.u, nat: f, onChange: function (u) { pend.u = u === f ? '' : u; mk(); } });
      last = r2;
    }
    GQ.bar(last, { key: 'rmarket', apply: function () {
      st.reg = rp.get(); st.range = pend.range; st.m0 = pend.m0; st.m1 = pend.m1; st.y0 = st.y1 = null; st.u = pend.u;
      GQ.reg.set(/^\d{2}$/.test(st.reg) ? st.reg : (sggSido(st.reg) || st.reg));
      show(cur); rmHash();
    }, describe: function () { var r = rp.get(); return GQ.lab(fullName(r), o.period !== false ? perLab(pend) : '', o.period !== false && pend.u ? GQ.UN[GQ.ueff(pend.u, o.freq || 'M')] + ' 단위' : ''); } });
    if (o.note) bar.appendChild(el('p', 'qnote', o.note));
    body.appendChild(bar);
    return bar;
  }
  // 카드마다의 조건(사이트 공통 GBQ.card): o {key, sgg, region(기본 true), period(기본 true), nat(전국만 공표), wide, regLab(q), render(q)}
  // 카드 그림이 남긴 자료 시점(c.__ts)·공표 단위(c.__p)·묶는 방법(c.__rules)으로 기간·단위 칸을 만든다.
  var RSIDO = [['00', '전국']].concat(SIDO, [['19', '전남광주(통합)']]);
  /* ── 데이터 고르기(assets/site.js GBQ.card view): 같은 분야(파일)에 이미 있는 공표 계열을 지표로, 지표마다 종류·묶는 방법을 적는다 ──
     카드를 그리는 동안(조회 조건 q) 만든 설명을 카드에 남기면 qcard 가 조건 띠와 함께 넘긴다. 처음 보기는 지금 그래프 그대로. */
  function vType(id, set) { var r = RULE[id] || 'avg'; return set.k === 'index' ? 'index' : set.k === 'amount' ? (set.stock ? 'stock' : 'flow') : r === 'cum' ? 'chg' : /csi/.test(id) ? 'pt' : 'rate'; }
  function vMeas(cat, id) {
    var set = setOf(cat, id); if (!set) return null;
    var ty = vType(id, set), u = set.uu || '', bil = u === '십억 원';
    return { k: id, name: set.nm + (ty === 'index' ? '(' + set.u + ')' : u && ty !== 'rate' && ty !== 'chg' && ty !== 'pt' ? '(' + u + ')' : ''), short: set.short || set.nm, type: ty, rule: RULE[id] || 'avg', unit: u, d: set.d, src: srcOf(set).replace(/^자료:\s*/, ''),
      ser: function (reg) { var x = ser(cat, id, reg); return x && x.t.length ? [{ name: set.short || set.nm, t: x.t, v: x.v }] : []; },
      pc: /^(flow|stock)$/.test(ty) ? (bil ? 1e5 : 1e4) : 0, pcu: bil ? '만 원' : u, pcl: bil ? '1인당' : '', pcd: bil ? 0 : 1 };
  }
  function vIds(cat, R0, id) { // 같은 분야·같은 공표 주기 계열 가운데 이 지역 값이 있는 것(앞: 지금 계열)
    var c = CAT[cat], p = setOf(cat, id).p; if (!c) return [id];
    return [id].concat(Object.keys(c.sets).filter(function (k) { var x = c.sets[k]; return k !== id && !x.hide && x.p === p && /_old$/.test(k) === /_old$/.test(id) && k !== 'chg_q' && !!ser(cat, k, R0); }));
  }
  function vRegs(cat, id, R0) { // 비교 후보: 전국·17개 시도·통합 전남광주·고른 시도의 시군구(값이 있는 곳)
    var out = [['00', '전국']].concat(SIDO.map(function (r) { return [r[0], r[1]]; })).concat(ser(cat, id, '19') ? [['19', '전남광주']] : []);
    var sd = /^\d{2}$/.test(R0) ? R0 : sggSido(R0), nm = SGG[cat] && SGG[cat].names;
    if (nm && sd) Object.keys(nm).filter(function (k) { return nm[k][0] === sd && ser(cat, id, k); }).sort(function (a, b) { return (nm[a][2] || 0) - (nm[b][2] || 0); }).forEach(function (k) { out.push([k, nm[k][1]]); });
    return out.filter(function (r) { return !!ser(cat, id, r[0]); });
  }
  function vPopK(r) { return r === '19' ? ['24', '36'] : /^\d{2}$/.test(r) ? r : null; } // 시도·전국만(시군구는 인구 자료 코드가 달라 1인당을 계산하지 않음)
  function vSpec(cat, id, R0, o) { // 시계열 카드 설명: o {ids, c0, g, t, ms(묶음 지표 맨 앞), m}
    if (!GQ) return null;
    var set = setOf(cat, id), p = set.p, ids = o.ids || vIds(cat, R0, id), ms = (o.ms || []).concat(ids.map(function (k) { return vMeas(cat, k); })).filter(Boolean);
    var list = ids.map(function (k) { return ser(cat, k, R0); }).filter(Boolean); if (!list.length) return null;
    var W = uWin(list, p); if (!W[0]) return null;
    return { kind: 'ts', nat: p, u: UU(p), win: W, span: GQ.pkSpan(W[0], W[1], p === 'Q' ? 'Q' : 'M'), reg: R0, regName: rn(R0), regs: vRegs(cat, id, R0), nat0: '00', c0: o.c0 || [], popKey: vPopK,
      rankRegs: SIDO.map(function (r) { return r[0]; }).concat(['19']), dedupe: [['19', ['24', '36']]], ms: ms, m: o.m || id, t: o.t || 'raw', g: o.g || 'line' }; // 통합 전남광주 값이 있는 시점은 광주·전남 대신
  }
  function vTDef(set, id, U) { // 지역 비교선·순위의 처음 값: 지수·잔액은 1년 전 대비, 거래·실적은 12개월 합계 1년 전 대비(월로 볼 때), 비율은 공표 값
    var ty = vType(id, set); return ty === 'index' || ty === 'stock' ? 'yoy' : ty === 'flow' ? (U === 'M' && set.p === 'M' ? 'r12y' : 'yoy') : 'raw';
  }
  function qcard(parent, o) {
    var c = el('section', 'chart-card ec-card rm-qcard' + (o.wide ? ' wide' : ''));
    var top = el('div', 'card-top'); top.appendChild(el('h4')); c.appendChild(top);
    var sub = el('p', 'sub'); sub.hidden = true; c.appendChild(sub);
    parent.appendChild(c);
    var id = o.key || ('c' + parent.children.length);
    function sdOf(r) { return /^\d{2}$/.test(r) ? r : (sggSido(r) || '37'); }
    function draw() {
      while (sub.nextSibling) c.removeChild(sub.nextSibling);
      var dl = top.querySelector('.ec-dls'); if (dl) dl.remove();
      V.$$(':scope > button.csv', top).forEach(function (b) { b.remove(); });
      ['__ua', '__uu', '__us', '__gbqu', '__ts', '__p', '__rules', '__view'].forEach(function (k) { c[k] = null; });
      var ov = GQ.ovOf('rmarket', id) || {};
      var q = { reg: st.reg, range: st.range, y0: st.y0, y1: st.y1, m0: st.m0, m1: st.m1, u: st.u };
      if (ov.reg != null) q.reg = ov.sgg || ov.reg;
      if (ov.per) perDec(ov.per, q);
      if (ov.u != null) q.u = ov.u;
      SHELL = c; Q = q;
      try { o.render(q); } finally { SHELL = null; Q = null; }
      // 조건 띠
      var f = [], base = {}, parts = [], p = c.__p || 'M', hasT = c.__ts && c.__ts.length;
      if (o.region !== false && !o.nat) {
        f.push({ k: 'reg', label: '지역', opts: RSIDO, v: sdOf(q.reg) }); base.reg = sdOf(st.reg);
        if (o.sgg) {
          f.push({ k: 'sgg', label: '시군구', aria: '시군구', v: /^\d{2}$/.test(q.reg) ? '' : q.reg, optsOf: function (vals) { var os = vals.reg === '00' ? [] : sggOpts(o.sgg, vals.reg); return [['', (FULLN[vals.reg] || '') + (os.length ? ' 전체' : '')]].concat(os); } });
          base.sgg = /^\d{2}$/.test(st.reg) ? '' : st.reg;
        }
      }
      parts.push(o.nat ? '전국' : o.region !== false ? (o.regLab ? o.regLab(q) : fullName(q.reg)) : (o.regLab ? o.regLab(q) : ''));
      if (o.period !== false && hasT) {
        var ru = c.__rules && c.__rules.length;
        if (ru) { f.push({ k: 'u', type: 'unit', nat: p, v: GQ.ueff(q.u, p) }); base.u = GQ.ueff(st.u, p); }
        f.push({ k: 'per', label: '기간', type: 'period', ts: c.__ts, freq: p, v: perEnc(q), uk: ru ? 'u' : null,
          presetsOf: function (u) { return perOpts(c.__ts, p, u).presets; }, rangeOf: function (u) { return perOpts(c.__ts, p, u).range; } });
        base.per = perEnc(st);
        parts.push(perLab(q));
        if (ru) parts.push(GQ.ulab(GQ.ueff(q.u, p), c.__rules));
      }
      GQ.card(c, { key: 'rmarket', id: id, title: top.textContent, fields: f, base: base, label: GQ.lab.apply(null, parts), note: o.nat ? '이 자료는 전국 단위로만 공표됩니다' : '', view: c.__view || null,
        apply: function (v, diff) {
          if (diff && diff.u != null && diff.u === p) diff.u = '';
          if (diff && diff.sgg != null && !diff.reg) diff.reg = v.reg; // 시군구만 바꿔도 시도와 함께
          GQ.setOv('rmarket', id, diff); draw();
        } });
    }
    draw();
    return c;
  }

  /* ── 지표 계산(화면과 검증 스크립트가 같은 규칙) ──
     raw 공표 값 · m1 전월(전분기) 대비 변동률(%) · y1 1년 전 대비 변동률(%) · cum12 최근 12개월 누적(변동률을 복리로)
     sum12 최근 12개월 합계 · s12y 최근 12개월 합계의 1년 전 대비 증감률(%) · y1d 1년 전 대비 증감(값 단위) */
  function meas(cat, id, reg, m) {
    var set = setOf(cat, id), s = ser(cat, id, reg); if (!set || !s) return null;
    var p = set.p, k = yoyK(p);
    if (m === 'raw') return s;
    if (m === 'm1') return pctCh(s, p, 1);
    if (m === 'y1') return pctCh(s, p, k);
    if (m === 'cum12') return cum(s, p, 12);
    if (m === 'sum12') return sumK(s, p, 12);
    if (m === 's12y') return pctCh(sumK(s, p, 12), p, 12);
    if (m === 'y1d') return difCh(s, p, k);
    return s;
  }
  function mName(set, m) {
    var w = set.k === 'amount' ? '증감률' : '변동률', q = set.p === 'Q';
    return set.nm + ({ raw: '', m1: q ? ' 전분기 대비 ' + w : ' 전월 대비 ' + w, y1: ' 1년 전 대비 ' + w, cum12: ' 최근 12개월 누적', sum12: ' 최근 12개월 합계', s12y: ' 최근 12개월 합계 1년 전 대비 증감률', y1d: ' 1년 전 대비 증감' }[m] || '');
  }
  function mUnit(set, m) { return m === 'raw' || m === 'sum12' || m === 'y1d' ? (set.uu != null ? set.uu : '') : '%'; }
  function mD(set, m) { return m === 'raw' || m === 'sum12' || m === 'y1d' ? set.d : m === 's12y' || (m === 'y1' && set.k === 'amount') ? 1 : 2; }
  function mKind(set, m) { return m === 'raw' ? (set.k === 'index' ? 'price' : set.k) : m === 'sum12' ? 'amount' : 'rate'; }
  function mFmt(set, m) { var d = mD(set, m), u = mUnit(set, m); return function (v) { return (m === 'raw' || m === 'sum12' ? fmt(v, d) : sg(v, d)) + u; }; }
  function valAt(s, t) { return s ? at(s, t) : null; }
  function tipRows(cat, id, reg, t) {
    var set = setOf(cat, id), rows = [['기준', labOf(set.p)(t)]], raw = valAt(ser(cat, id, reg), t);
    rows.push([set.nm, raw == null ? '–' : fmt(raw, set.d) + (set.uu || '')]);
    (set.k === 'rate' ? ['y1d'] : set.k === 'amount' ? ['y1'] : ['m1', 'y1']).forEach(function (m) { var v = valAt(meas(cat, id, reg, m), t); rows.push([{ m1: set.p === 'Q' ? '전분기 대비' : '전월 대비', y1: '1년 전 대비', y1d: '1년 전 대비' }[m], v == null ? '–' : mFmt(set, m)(v)]); });
    return rows;
  }
  function firstSet(cat, ids) { for (var i = 0; i < ids.length; i++) if (setOf(cat, ids[i])) return ids[i]; return null; }

  /* 분야 화면 하나: C {cat, title, eyebrow, desc, groups:[{key, label, opts:[[v, 이름]]}], idOf(pk), def, maps:[[m, 이름]], sgg, types:{key, title}, extra(cards, ctx), note} */
  function stdTab(body, C) {
    var cat = C.cat;
    var pk = st.pick[cat] = st.pick[cat] || JSON.parse(JSON.stringify(C.def));
    var id = C.idOf(pk);
    if (!setOf(cat, id)) { // 고른 조합이 없으면 그 분야의 첫 계열
      id = Object.keys(CAT[cat].sets)[0];
    }
    var set = setOf(cat, id), p = set.p, lab = labOf(p), LT = set.last;
    var hasS = C.sgg && SGG[cat] && SGG[cat].sets[id];
    var R0 = st.reg;
    if (!/^\d{2}$/.test(R0) && !(hasS && SGG[cat].sets[id].r[R0])) R0 = sggSido(R0) || '37';

    var redraw = function () { show(cur); };
    var maps = C.maps.filter(function (x) { return !(set.stock && (x[0] === 's12y' || x[0] === 'sum12')); });
    var mm = pk.mm && maps.some(function (x) { return x[0] === pk.mm; }) ? pk.mm : maps[0][0];
    // 1. 17개 시도 지도
    var vals = {};
    SIDO.forEach(function (r) { var v = valAt(meas(cat, id, r[0], mm), LT); if (v != null) vals[r[0]] = { v: v, tip: tipRows(cat, id, r[0], LT).concat(mm === 'cum12' || mm === 's12y' || mm === 'sum12' ? [[mName(set, mm).replace(set.nm + ' ', ''), mFmt(set, mm)(v)]] : []) }; });
    ['24', '36'].forEach(function (r) { if (!vals[r] && valAt(meas(cat, id, '19', mm), LT) != null) vals[r] = { merged: true }; });
    var natV = valAt(meas(cat, id, '00', mm), LT), fm = mFmt(set, mm), dd = mD(set, mm);
    var chipRows = C.groups.map(function (g) { return [(g.auto ? autoOpts(cat) : g.opts).filter(function (o) { return setOf(cat, C.idOf(Object.assign({}, pk, (function () { var x = {}; x[g.key] = o[0]; return x; })()))); }), pk[g.key], function (v) { pk[g.key] = v; keepY(redraw); }, g.label]; }).filter(function (x) { return x[0].length > 1; });
    if (maps.length > 1) chipRows.push([maps, mm, function (v) { pk.mm = v; keepY(redraw); }, '지도 값']);
    var go = function (code) { // 지도 칸을 누르면 그 시도로 조회(카드마다 따로 바꾼 조건은 새로)
      st.reg = code; if (GQ) { GQ.clear('rmarket'); GQ.reg.set(code); } keepY(redraw); rmHash();
      var sm = root.querySelector('.rm-qbar .q-st'); if (sm) { sm.textContent = fullName(code) + ' 기준으로 조회했습니다(' + perLab(st) + ').'; sm.hidden = false; }
    };
    var allR = ['00'].concat(SIDO.map(function (r) { return r[0]; })).concat(set.r['19'] ? ['19'] : []);
    hero(body, {
      eyebrow: C.eyebrow + ' · ' + lab(LT) + ' 기준', title: C.mapTitle ? C.mapTitle(set, mm) : '17개 시도 ' + mName(set, mm), desc: C.desc,
      chips: chipRows, vals: vals,
      map: { nat: natV, fmt: fm, d: dd, diffU: mUnit(set, mm) === '%' ? '%p' : mUnit(set, mm), sel: /^\d{2}$/.test(R0) ? R0 : sggSido(R0), go: go, when: lab(LT), what: mName(set, mm) },
      src: srcOf(set, C.mapNote ? C.mapNote(set, mm) : ''),
      csv: [mName(set, 'raw') + '_시도별_' + set.src.org, ['시점'].concat(allR.map(function (r) { return rn(r) + ' ' + set.nm + (set.u ? '(' + set.u + ')' : ''); })), function () { return csvRows(allR.map(function (r) { return ser(cat, id, r); }), p); }, '지도 자료(전국·시도 ' + set.nm + ', 공표 첫 시점부터)']
    });
    // 2. 조회 조건(지역·기간) → 조회
    var sgO = hasS ? { cat: cat, id: id } : null;
    screenBar(body, { sgg: sgO, ts: tsOf(['00', R0].map(function (r) { return ser(cat, id, r); })), freq: p });
    var regs = cmpRegs(R0), nm = rn(R0);
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);
    // 고른 지역에 이 계열 값이 없으면: 시군구 → 그 시도, 광주·전남 ↔ 전남광주(통합, 2026년 7월 출범), 그래도 없으면 전국
    var alt = function (r, f) { if (f(r)) return r; var sd = /^\d{2}$/.test(r) ? r : sggSido(r); if (sd && sd !== r && f(sd)) return sd; if ((sd === '24' || sd === '36') && f('19')) return '19'; if (sd === '19' && f('36')) return '36'; return '00'; };
    var sdOf = function (r) { return alt(/^\d{2}$/.test(r) ? r : (sggSido(r) || '37'), function (x) { return /^\d{2}$/.test(x) && !!ser(cat, id, x); }); };
    var okReg = function (r) { return alt(r, function (x) { return !!ser(cat, id, x); }); };
    var types = (C.typesOf ? C.typesOf(pk) : C.types || []).filter(function (ty) { return ty.opts.filter(function (o) { return setOf(cat, o[0]) && ser(cat, o[0], sdOf(R0)); }).length >= 2; });
    // 4-1. 지역 비교선: 지수·비율은 공표 값, 건수·잔액은 지역끼리 견줄 수 있게 증감률
    qcard(cards, { key: cat + ':line:' + id, sgg: sgO, wide: true, render: function (q) {
      var R0 = okReg(q.reg), regs = cmpRegs(R0), nm = rn(R0);
      if (SHELL) SHELL.__view = vSpec(cat, id, R0, { c0: regs.slice(1), t: set.k === 'amount' ? vTDef(set, id, UU(p)) : 'raw' });
      var lsub = regs.slice(1).map(rn).join('·') + (window.GBR && GBR.bat(rn(regs[regs.length - 1])) ? '과' : '와') + ' 나란히 봅니다.';
      if (set.k === 'amount') {
        var cm = set.stock ? 'y1' : 's12y';
        var Uc = uOn(p) ? UU(p) : null;
        regionLine(cards, { cat: cat, id: id, set: set, regs: regs, m: cm, uwhat: Uc ? uWhat(set, cm, Uc) : null, title: nm + ' ' + (Uc ? uWhat(set, cm, Uc) : mName(set, cm)), sub: (set.stock ? '잔액·재고를 1년 전 같은 달과 비교한 증감률로 ' : '최근 12개월 합계를 그 전 12개월 합계와 비교한 증감률로 ') + lsub, unit: '%', td: 1, kind: 'rate', wide: true, ref: [{ v: 0 }],
          conv: function (s) { return set.stock ? pctCh(s, p, yoyK(p)) : pctCh(sumK(s, p, 12), p, 12); }, convName: mName(set, cm) + '(%)', what: mName(set, cm), csvName: nm + '_' + mName(set, cm), ukind: 'rate' });
      } else {
        regionLine(cards, { cat: cat, id: id, set: set, regs: regs, title: nm + ' ' + set.nm, sub: lsub, unit: set.uu || '', td: set.d, kind: set.k === 'index' ? 'price' : set.k, wide: true, ref: set.ref ? [{ v: set.ref, label: set.refLab || '' }] : null, refRead: set.ref ? { v: set.ref, label: set.refLab } : null, csvName: nm + '_' + set.nm });
      }
    } });
    // 4-2. 변화(막대)
    var bm = set.k === 'index' ? 'm1' : 'raw';
    if (set.k !== 'rate' || C.barRaw) qcard(cards, { key: cat + ':bar:' + id, sgg: sgO, wide: (1 + types.length) % 2 === 1, render: function (q) {
      var R0 = okReg(q.reg), nm = rn(R0);
      if (SHELL) SHELL.__view = vSpec(cat, id, R0, { g: 'bar', t: bm === 'm1' ? 'pop' : 'raw' });
      var bs = meas(cat, id, R0, bm), bt = mName(set, bm), Ub = uOn(p) ? UU(p) : null, bur = uRule(id, bm);
      if (Ub && bur) bt = uWhat(set, bm, Ub);
      var cb = card(cards, nm + ' ' + (bm === 'raw' ? set.nm + (set.k === 'amount' ? '(' + (Ub && bur ? GQ.UN[Ub] : p === 'Q' ? '분기' : '월') + '별)' : '') : bt), bm === 'm1' ? (Ub && bur ? '지수를 고른 단위로 평균한 값을 바로 전 기간과 비교한 변동률입니다. 화면이 공표 지수로 계산했습니다.' : '지수를 바로 전 ' + (p === 'Q' ? '분기' : '달') + '과 비교한 변동률입니다. 화면이 공표 지수로 계산했습니다.') : (C.barSub || ''));
      mbars(chartBox(cb), bs, P({ td: mD(set, bm), unit: mUnit(set, bm), name: bt, rn: nm + ' ' + bt, lab: lab, p: p, aria: nm + ' ' + bt, pos: bm === 'raw' && set.k === 'amount', sumYear: bm === 'raw' && set.k === 'amount',
        rule: bur && bur.rule, br: bur && bur.br, base: bur && bur.br ? ser(cat, id, R0) : null, kind: bm === 'raw' ? (set.k === 'amount' ? 'amount' : 'rate') : 'rate' }));
      src(cb, srcOf(set, bm === 'm1' ? '변동률은 화면이 지수로 계산' : ''));
      csvBtn(cb, nm + '_' + bt, ['시점', nm + ' ' + set.nm + (set.u ? '(' + set.u + ')' : ''), nm + ' ' + bt + (mUnit(set, bm) === '%' ? '(%)' : '')], function () { return csvRows([ser(cat, id, R0), bs], p); });
      if (window.GBR && bs && bs.t.length) {
        var L2 = TR({ name: nm + ' ' + bt, t: bs.t, v: bs.v, lab: lab, unit: mUnit(set, bm), d: mD(set, bm), kind: bm === 'raw' ? 'amount' : 'rate', step: p === 'Q' ? '전분기' : '전월', yoy: bm === 'raw' ? yoyK(p) : null, stepUnit: p === 'Q' ? '분기' : '개월', win: win(bs), winLab: winLab() });
        if (bm === 'm1') {
          var ru = runOf(bs.v, 2);
          if (ru.n >= 2) L2.push(nm + ' ' + jo(set.nm, '은', '는') + ' 최근 ' + ru.n + (p === 'Q' ? '개 분기' : '개월') + ' 연속 ' + (p === 'Q' ? '전분기' : '전월') + '보다 ' + (ru.s > 0 ? '상승' : '하락'));
        }
        if (bm === 'raw' && set.k === 'amount' && !set.stock) {
          var s12 = sumK(ser(cat, id, R0), p, 12), l12 = last(s12), p12 = l12 ? at(s12, back(l12.t, p, 12)) : null;
          if (l12) L2.push(lab(l12.t) + '까지 최근 12개월 합계는 ' + fmt(l12.v, set.d) + (set.uu || '') + (p12 ? ', 1년 전(' + fmt(p12, set.d) + (set.uu || '') + ')보다 ' + fmt(Math.abs((l12.v / p12 - 1) * 100), 1) + '% ' + (l12.v >= p12 ? '증가' : '감소') : ''));
        }
        read(cb, L2);
      }
    } });
    // 4-3. 유형·분류 비교(같은 지역, 전국·시도 공표)
    types.forEach(function (ty, ti) {
      qcard(cards, { key: cat + ':type' + ti + ':' + id, regLab: function (q) { var r = sdOf(q.reg); return fullName(r) + (r !== q.reg ? '(이 자료는 시도 단위까지 공표됩니다)' : ''); }, render: function (q) {
        var R0 = sdOf(q.reg), nm = rn(R0);
        var opts = ty.opts.filter(function (o) { return setOf(cat, o[0]) && ser(cat, o[0], R0); });
        if (opts.length < 2) { var c0 = card(cards, nm + ' ' + ty.title, ''); c0.appendChild(el('p', 'note', fullName(R0) + ' 값은 공표되지 않습니다.')); return; }
        var tm = ty.m || 'raw', s0 = setOf(cat, opts[0][0]);
        if (SHELL && GQ) { var tids = opts.map(function (o2) { return o2[0]; }), mt = vMeas(cat, tids[0]);
          SHELL.__view = vSpec(cat, tids[0], R0, { ids: tids, m: 'type' + ti, t: tm === 'sum12' ? (UU(s0.p) === 'M' && s0.p === 'M' ? 'r12' : 'raw') : 'raw', ms: [{ k: 'type' + ti, name: nm + ' ' + ty.title.replace(/\(최근 12개월 합계\)$/, ''), short: ty.title.replace(/\(최근 12개월 합계\)$/, ''), type: mt.type, rule: mt.rule, unit: mt.unit, d: mt.d, src: mt.src, multi: true, parts: !!ty.parts, pc: 0,
            ser: function (reg) { return opts.map(function (o2) { var x = ser(cat, o2[0], reg); return x && x.t.length ? { name: o2[1], t: x.t, v: x.v } : null; }).filter(Boolean); } }] }); }
        var Ut = uOn(s0.p) && uRule(opts[0][0], tm) ? UU(s0.p) : null, tt = ty.title, ts2 = ty.sub;
        if (Ut && tm === 'sum12') { tt = tt.replace('최근 12개월 합계', (Ut === 'Y' ? '연간' : GQ.UN[Ut]) + ' 합계'); ts2 = ts2.replace(/^달마다 그 달까지 12개월 동안의 (.+?) 합계입니다/, (Ut === 'Y' ? '해' : GQ.UN[Ut]) + '마다 그 기간의 $1 합계입니다'); }
        multiLine(cards, { set: s0, title: nm + ' ' + tt, sub: ts2, unit: mUnit(s0, tm), td: mD(s0, tm), kind: mKind(s0, tm), wide: ty.wide, m: tm,
          series: opts.map(function (o) { return { name: o[1], s: meas(cat, o[0], R0, tm), id: o[0], raw: ser(cat, o[0], R0) }; }), lead: nm + ' ', csvName: nm + '_' + ty.title, u: mUnit(s0, tm) || null,
          srcText: srcOf(s0, ty.note || '') });
      } });
    });
    // 4-4. 시도 순위(가장 최근 시점, 고른 시도를 진하게)
    var rm = C.rankM || (set.k === 'index' ? 'y1' : set.k === 'amount' ? (set.stock ? 'y1' : 's12y') : 'raw');
    var rv = {}; SIDO.forEach(function (r) { var v = valAt(meas(cat, id, r[0], rm), LT); if (v != null) rv[r[0]] = v; });
    var rnat = valAt(meas(cat, id, '00', rm), LT);
    if (Object.keys(rv).length >= 3) qcard(cards, { key: cat + ':rank:' + id, period: false, wide: true, regLab: function (q) { return fullName(sdOf(q.reg)) + ' 강조 · ' + lab(LT); }, render: function (q) {
      if (SHELL) SHELL.__view = vSpec(cat, id, sdOf(q.reg), { g: 'rank', t: rm === 'cum12' ? 'r12c' : rm === 's12y' ? 'r12y' : rm === 'y1' ? 'yoy' : 'raw' });
      rankCard(cards, { vals: rv, nat: rnat, fmt: mFmt(set, rm), d: mD(set, rm), unit: mUnit(set, rm), kind: mKind(set, rm) === 'price' ? 'rate' : mKind(set, rm), what: mName(set, rm), when: lab(LT), sel: sdOf(q.reg), title: '17개 시도 ' + mName(set, rm), sub: '고른 지역은 진하게, 점선은 전국 값입니다.', srcText: srcOf(set),
        csv: ['시도별_' + mName(set, rm), ['시점'].concat(allR.map(function (r) { return rn(r) + ' ' + mName(set, rm) + (mUnit(set, rm) === '%' ? '(%)' : set.u ? '(' + set.u + ')' : ''); })), function () { return csvRows(allR.map(function (r) { return meas(cat, id, r, rm); }), p); }] });
    } });
    // 4-5. 전체 표(전국·17개 시도와 고른 시도의 시군구)
    var ms = set.k === 'index' ? ['raw', 'm1', 'y1'] : set.k === 'amount' ? (set.stock ? ['raw', 'y1', 'y1d'] : ['raw', 'y1', 'sum12', 's12y']) : ['raw', 'y1d'];
    var t5 = back(LT, p, 5 * yoyK(p));
    var head = ['지역'].concat(ms.map(function (m) { return m === 'raw' ? set.nm + (set.u ? '(' + set.u + ')' : '') : mName(set, m).replace(set.nm + ' ', '') + (mUnit(set, m) !== '%' && set.uu ? '(' + set.uu + ')' : ''); })).concat(set.k === 'index' ? ['5년 전 대비'] : []);
    var trs = ['00'].concat(SIDO.map(function (r) { return r[0]; }));
    qcard(cards, { key: cat + ':table:' + id, period: false, wide: true, regLab: function (q) { return fullName(sdOf(q.reg)) + ' 강조' + (hasS ? '·시군구 포함' : '') + ' · ' + lab(LT); }, render: function (q) {
      var R0 = q.reg, sd = sdOf(R0);
      var subs = hasS ? Object.keys(SGG[cat].names).filter(function (k) { return SGG[cat].names[k][0] === sd && SGG[cat].sets[id].r[k]; }).sort(function (a, b) { return (SGG[cat].names[a][2] || 0) - (SGG[cat].names[b][2] || 0) || (a < b ? -1 : 1); }) : [];
      function row(r, ind) {
        var cells = [(ind ? '　' : '') + rn(r)];
        ms.forEach(function (m) { var v = valAt(meas(cat, id, r, m), LT); cells.push(v == null ? '–' : mUnit(set, m) === '%' ? mFmt(set, m)(v) : m === 'y1d' ? sg(v, set.d) : fmt(v, set.d)); });
        if (set.k === 'index') { var a = valAt(ser(cat, id, r), LT), b = valAt(ser(cat, id, r), t5); cells.push(a != null && b ? sg((a / b - 1) * 100, 2) + '%' : '–'); }
        return { cells: cells, hi: r === R0 || (r === sd && R0 === sd) };
      }
      var trows = trs.map(function (r) { return row(r, false); });
      if (subs.length) { trows.push({ cells: [FULLN[sd] + ' 시군구'].concat(head.slice(1).map(function () { return ''; })), hi: false }); subs.forEach(function (k) { trows.push(row(k, true)); }); }
      trows = trows.filter(function (x) { return x.cells.slice(1).some(function (y) { return y !== '–'; }) || /시군구$/.test(x.cells[0]); });
      if (SHELL && GQ) SHELL.__view = { kind: 'xs', focus: sd, unitWord: '시도', colName: '시도', g: 'table', t: 'raw', m: id, popKey: vPopK,
        ms: vIds(cat, sd, id).map(function (k) { var m = vMeas(cat, k), st2 = setOf(cat, k), L2 = st2.last; m.at = lab(L2); m.y = +L2.slice(0, 4); m.prev = true; m.sum = false; m.natV = /^(flow|stock)$/.test(m.type) ? valAt(ser(cat, k, '00'), L2) : null;
          m.rows = function () { return SIDO.map(function (r) { var x = ser(cat, k, r[0]), v = valAt(x, L2); return v == null ? null : { k: r[0], name: r[1], v: v, pv: valAt(x, back(L2, st2.p, yoyK(st2.p))) }; }).filter(Boolean); }; return m; }) };
      fullTable(cards, { title: '지역별 ' + set.nm + ' 전체 표(' + lab(LT) + ')', sub: '전국·17개 시도' + (subs.length ? '와 ' + FULLN[sd] + ' 시군구 ' + subs.length + '곳' : '') + '의 최근 값과 변화입니다. 변화는 화면이 공표 값으로 계산했습니다.', head: head, rows: trows, srcText: srcOf(set),
        csv: ['지역별_' + set.nm + '_전체기간', ['시점'].concat(trs.concat(subs).map(function (r) { return rn(r) + ' ' + set.nm + (set.u ? '(' + set.u + ')' : ''); })), function () { return csvRows(trs.concat(subs).map(function (r) { return ser(cat, id, r); }), p); }] });
    } });
    if (C.extra) C.extra(cards, { R0: R0, nm: nm, set: set, id: id, regs: regs, pk: pk });
    var L0 = (body.querySelector('.ec-hero') || {})._read || [];
    reportBtn(body, nm + ' ' + C.title + '(' + lab(LT) + ' 기준)', L0, set.src.org + ' 「' + set.src.stat + '」', []);
  }

  /* ── 한눈에 ─────────────────────────────── */
  // 지표 칸: [분야, 계열, 칸 이름, 보일 변화들, 전국만 있는 계열이면 true, 흐름선 색]
  var KP = [
    ['price', 'sale_apt', '아파트 매매가격지수', ['m1', 'y1']], ['price', 'jeon_apt', '아파트 전세가격지수', ['m1', 'y1']],
    ['land', 'chg', '지가변동률(전월 대비)', ['cum12']], ['deal', 'h_all', '주택 매매거래량', ['y1', 's12y']],
    ['supply', 'unsold', '미분양주택', ['y1d']], ['supply', 'unsold_done', '준공 후 미분양', ['y1d']],
    ['commercial', 'vac_off', '오피스 공실률', ['y1d']], ['commercial', 'vac_mid', '중대형 상가 공실률', ['y1d']],
    ['finance', 'hloan', '예금은행 주택관련대출 잔액', ['y1']], ['finance', 'mrate', '주택담보대출 금리(신규취급액)', ['y1d'], true],
    ['finance', 'hpcsi', '주택가격전망CSI', ['y1d'], true], ['deal', 'l_n', '토지 거래량', ['y1', 's12y']]
  ];
  function dWord(set, m, v) { // 변화 한 줄
    var q = set.p === 'Q', f = mFmt(set, m)(v);
    if (m === 'm1') return (q ? '전분기 대비 ' : '전월 대비 ') + f;
    if (m === 'y1') return '1년 전 대비 ' + f;
    if (m === 'cum12') return '최근 12개월 누적 ' + f;
    if (m === 's12y') return '최근 12개월 합계 1년 전 대비 ' + f;
    if (m === 'y1d') return '1년 전보다 ' + sg(v, set.d) + (set.uu === '%' ? '%p' : set.uu || '');
    return f;
  }
  function kpReg(k, R0) { // 고른 지역에 그 계열이 없으면 전국
    if (k[4]) return '00';
    return ser(k[0], k[1], R0) ? R0 : '00';
  }
  function signals(R0) { // 경기 신호: 최근 값의 방향과 연속 기간(사실만)
    var L = [], nm = rn(R0);
    function add(cls, text) { L.push({ c: cls, t: text }); }
    KP.forEach(function (k) {
      var set = setOf(k[0], k[1]); if (!set) return;
      var r = kpReg(k, R0), s = ser(k[0], k[1], r); if (!s || s.t.length < 3) return;
      var who = rn(r) + ' ' + set.nm, lab = labOf(set.p), l = last(s), unit = set.p === 'Q' ? '개 분기' : '개월';
      if (set.k === 'index') {
        var m1 = pctCh(s, set.p, 1), ru = runOf(m1.v, 2);
        if (ru.n >= 2) add(ru.s > 0 ? 'up' : 'dn', who + ' ' + lab(l.t) + '까지 **' + ru.n + unit + ' 연속 ' + (ru.s > 0 ? '상승' : '하락') + '**(' + (set.p === 'Q' ? '전분기' : '전월') + ' 대비)');
        else if (m1.v.length) add('', who + ' ' + lab(l.t) + ' ' + (set.p === 'Q' ? '전분기' : '전월') + ' 대비 ' + sg(m1.v[m1.v.length - 1], 2) + '%');
      } else if (k[1] === 'chg') {
        var ru2 = runOf(s.v, set.d);
        if (ru2.n >= 2) add(ru2.s > 0 ? 'up' : 'dn', rn(r) + ' 지가 ' + lab(l.t) + '까지 **' + ru2.n + unit + ' 연속 ' + (ru2.s > 0 ? '상승' : '하락') + '**(월간 지가변동률 ' + sg(l.v, set.d) + '%)');
      } else if (set.k === 'amount') {
        var y = pctCh(s, set.p, yoyK(set.p)), ly = last(y);
        if (ly && ly.t === l.t) add(ly.v > 0 ? 'up' : ly.v < 0 ? 'dn' : '', who + ' ' + lab(l.t) + ' ' + fmt(l.v, set.d) + (set.uu || '') + ', 1년 전 같은 달보다 **' + fmt(Math.abs(ly.v), 1) + '% ' + (rr(ly.v, 1) === 0 ? '같음' : ly.v > 0 ? '증가' : '감소') + '**');
        if (/^unsold/.test(k[1])) {
          var mv = runMove(s, set.d);
          if (mv.n >= 2) add(mv.s > 0 ? 'up' : 'dn', who + ' ' + lab(l.t) + '까지 **' + mv.n + unit + ' 연속 ' + (mv.s > 0 ? '증가' : '감소') + '**(전월 대비)');
        }
      } else {
        var mv2 = runMove(s, set.d), p12 = at(s, back(l.t, set.p, yoyK(set.p)));
        var tx = who + ' ' + lab(l.t) + ' ' + fmt(l.v, set.d) + (set.uu || '');
        if (p12 != null) { var g = rr(rr(l.v, set.d) - rr(p12, set.d), set.d); tx += ', 1년 전보다 ' + (g === 0 ? '변화 없음' : fmt(Math.abs(g), set.d) + (set.uu === '%' ? '%p ' : (set.uu || '') + ' ') + (g > 0 ? '상승' : '하락')); }
        if (mv2.n >= 3) tx += '(' + mv2.n + unit + ' 연속 ' + (mv2.s > 0 ? '상승' : '하락') + ')';
        if (set.ref != null) tx += ', 기준값 ' + fmt(set.ref, 0) + (rr(l.v, set.d) > set.ref ? ' 웃돎' : rr(l.v, set.d) < set.ref ? ' 밑돎' : '과 같음');
        add(p12 == null ? '' : l.v > p12 ? 'up' : l.v < p12 ? 'dn' : '', tx);
      }
    });
    return L;
  }
  function overview(body) {
    var R0 = /^\d{2}$/.test(st.reg) ? st.reg : (sggSido(st.reg) || '37');
    var nm = rn(R0), redraw = function () { keepY(function () { show(''); }); };
    var newest = null;
    KP.forEach(function (k) { var s = setOf(k[0], k[1]); if (s && (!newest || s.last > newest)) newest = s.last; });
    var hd = el('section', 'ec-hero rm-hero rm-ov');
    var ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', '부동산 경기지표 · ' + (newest ? ymL(newest) : '') + '까지 공표분 · 한국부동산원·국토교통부·한국은행'));
    ht.appendChild(el('h3', null, nm + ' 부동산 경기, 공식 통계로 한눈에'));
    ht.appendChild(el('p', 'ec-hero-p', '주택 가격·지가·거래량·미분양·공실률·금리·심리의 가장 최근 공표 값입니다. 고른 지역 값이 없는 지표(금리·전망 지수 등 전국 통계)는 전국 값을 보여 줍니다. 칸을 누르면 그 분야 화면으로 갑니다.'));
    screenBar(ht, { period: false, depth: '이 화면은 시도 기준(금리·전망 지수는 전국만 공표) · 시군구는 분야별 화면에서', note: '고른 지역 값을 공표하지 않는 지표(금리·주택가격전망CSI)는 칸에 「전국 단위로만 공표」라고 적습니다.' });
    hd.appendChild(ht);
    // 경기 신호
    var sig = signals(R0), sb = el('div', 'rm-sigw');
    sb.appendChild(el('p', 'rm-sig-t', '경기 신호 · 공표 값의 방향과 연속 기간'));
    var ul = el('ul', 'rm-sig');
    sig.forEach(function (x) {
      var li = el('li', x.c);
      x.t.split(/(\*\*[^*]+\*\*)/).forEach(function (p) { if (!p) return; if (/^\*\*/.test(p)) li.appendChild(el('b', null, p.slice(2, -2))); else li.appendChild(document.createTextNode(p)); });
      ul.appendChild(li);
    });
    sb.appendChild(ul); hd.appendChild(sb);
    hd._read = sig.map(function (x) { return x.t.replace(/\*\*/g, ''); });
    hd.appendChild(el('p', 'src', '자료: 한국부동산원 「전국주택가격동향조사」·「지가변동률조사」·「부동산거래현황」·「상업용부동산 임대동향조사」, 국토교통부 「미분양주택현황」(국가통계포털), 한국은행 「예금은행 지역별 가계대출」·「예금은행 가중평균금리」·「소비자동향조사」(경제통계시스템). 변화는 화면이 공표 값으로 계산했습니다.'));
    // 검증용: 신호 문장도 '그래프 읽기'와 같은 규칙으로 모아 둔다
    var gr = el('div', 'gi-read rm-sig-read'); gr.hidden = true; var gul = el('ul'); hd._read.forEach(function (t) { gul.appendChild(el('li', null, t)); }); gr.appendChild(gul); hd.appendChild(gr);
    body.appendChild(hd);
    // 지표 칸
    var grid = el('div', 'ec-kpis rm-kpis');
    KP.forEach(function (k) {
      var set = setOf(k[0], k[1]); if (!set) return;
      var r = kpReg(k, R0), s = ser(k[0], k[1], r); if (!s || !s.t.length) return;
      var l = last(s), lab = labOf(set.p);
      var ds = k[3].map(function (m) { var x = last(meas(k[0], k[1], r, m)); return x && x.t === l.t ? [rr(x.v, mD(set, m)), dWord(set, m, x.v)] : null; }).filter(Boolean);
      var kk = kpi(grid, { label: k[2] + (r !== R0 ? '(전국)' : ''), when: lab(l.t), value: fmt(l.v, set.d), unit: set.uu || '', deltas: ds, s: s, cls: r === R0 ? 'a' : 'b', n: set.p === 'Q' ? 20 : 36,
        src: set.src.org + (r !== R0 ? (k[4] ? ' · 이 자료는 전국 단위로만 공표됩니다' : ' · ' + FULLN[R0] + ' 값은 공표되지 않아 전국 값') : ''), go: '#rmarket/' + k[0], goLabel: TABS.filter(function (x) { return x[0] === k[0]; })[0][1] + ' 화면' });
    });
    body.appendChild(grid);
    // 비교 표: 고른 지역·전국·대구(대구를 고르면 경북)
    var cards = el('div', 'chart-grid ec-grid'); body.appendChild(cards);
    var head = [], rows = [];
    qcard(cards, { key: 'ov:table', period: false, wide: true, regLab: function (q) { return fullName(/^\d{2}$/.test(q.reg) ? q.reg : sggSido(q.reg) || '37') + '·전국·' + (q.reg === '22' ? '경상북도' : '대구광역시') + ' 비교'; }, render: function (q) {
    var R0 = /^\d{2}$/.test(q.reg) ? q.reg : (sggSido(q.reg) || '37'), cmp = cmpRegs(R0);
    head = ['지표', '기준 시점'].concat(cmp.map(rn)); rows = [];
    KP.forEach(function (k) {
      var set = setOf(k[0], k[1]); if (!set) return;
      var lt = set.last, lab = labOf(set.p);
      var cells = [k[2] + (set.uu ? ' · ' + set.uu : ''), lab(lt)].concat(cmp.map(function (r) { var v = valAt(ser(k[0], k[1], r), lt); return v == null ? '–' : fmt(v, set.d); }));
      rows.push({ cells: cells });
      k[3].forEach(function (m) { rows.push({ cells: ['　' + { m1: set.p === 'Q' ? '전분기 대비' : '전월 대비', y1: '1년 전 대비', cum12: '최근 12개월 누적', s12y: '최근 12개월 합계 1년 전 대비', y1d: '1년 전 대비 증감' }[m], lab(lt)].concat(cmp.map(function (r) { var v = valAt(meas(k[0], k[1], r, m), lt); return v == null ? '–' : (m === 'y1d' ? sg(v, set.d) + (set.uu === '%' ? '%p' : '') : mFmt(set, m)(v)); })) }); });
    });
    if (SHELL && GQ) { // 데이터 고르기: 지표 하나를 골라 17개 시도를 최근 공표 시점 값·1년 전 대비·전국 대비로 줄 세우기
      var oms = KP.map(function (k) {
        var m = vMeas(k[0], k[1]), st2 = setOf(k[0], k[1]); if (!m || !st2) return null;
        var L2 = st2.last; m.k = k[0] + '.' + k[1]; m.short = k[2]; m.at = labOf(st2.p)(L2); m.y = +String(L2).slice(0, 4); m.prev = true; m.sum = false; m.natV = /^(flow|stock)$/.test(m.type) ? valAt(ser(k[0], k[1], '00'), L2) : null;
        m.rows = function () { return SIDO.map(function (r) { var x = ser(k[0], k[1], r[0]), v = valAt(x, L2); return v == null ? null : { k: r[0], name: r[1], v: v, pv: valAt(x, back(L2, st2.p, yoyK(st2.p))) }; }).filter(Boolean); };
        return m.rows().length >= 3 ? m : null;
      }).filter(Boolean);
      if (oms.length) SHELL.__view = { kind: 'xs', focus: R0, unitWord: '시도', colName: '시도', g: 'table', t: 'raw', m: oms[0].k, popKey: vPopK, ms: oms };
    }
    fullTable(cards, { title: rn(R0) + '·' + cmp.slice(1).map(rn).join('·') + ' 주요 지표 비교', sub: '지표마다 가장 최근 공표 시점의 값입니다. 지역 값이 공표되지 않는 지표는 –로 둡니다.', head: head, rows: rows,
      srcText: '자료: 국가통계포털(한국부동산원·국토교통부), 한국은행 경제통계시스템',
      csv: ['부동산_경기지표_한눈에_' + cmp.map(rn).join('_'), ['분야', '지표', '단위', '시점'].concat(cmp.map(rn)), function () {
        var out = [];
        KP.forEach(function (k) { var set = setOf(k[0], k[1]); if (!set) return; var ss = cmp.map(function (r) { return ser(k[0], k[1], r); }); csvRows(ss, set.p).forEach(function (x) { out.push([TABS.filter(function (y) { return y[0] === k[0]; })[0][1], set.nm, set.u || '', x[0]].concat(x.slice(1))); }); });
        return out;
      }] });
    } });
    reportBtn(body, nm + ' 부동산 경기지표(' + (newest ? ymL(newest) : '') + '까지 공표분)', hd._read, '국가통계포털·한국은행 경제통계시스템', [{ h: '주요 지표 비교', head: head, widths: head.map(function (x, i) { return i ? 1.5 : 3.4; }), rows: rows.map(function (r) { return r.cells; }) }]);
  }

  /* 금융·심리: 전국 통계(금리·전망 지수·전체 대출)와 한국은행 지역본부 권역별 주택가격전망 */
  var CSIR = { '22': '대구경북', '37': '대구경북', '25': '대전세종충남', '29': '대전세종충남', '34': '대전세종충남', '24': '19', '36': '19' }; // 한국은행 지역본부 조사 권역(시도 하나인 곳은 시도 번호)
  function natLine(cards, id, o) {
    var set = setOf('finance', id); if (!set) return;
    var s = ser('finance', id, '00'); if (!s || !s.t.length) return;
    if (!SHELL) { qcard(cards, { key: 'fin:' + id, nat: !o.regional, wide: o.wide, regLab: o.regLab, render: function (q) { natLine(cards, id, o.regional ? o.regional(q) : o); } }); return; }
    if (SHELL && GQ) { // 데이터 고르기: 이 분야의 전국 계열(금리·심리·대출 잔액), 지역 값을 함께 그리는 카드는 그 묶음이 첫 지표
      var fids = Object.keys(CAT.finance.sets).filter(function (k) { return k !== id && !CAT.finance.sets[k].hide && ser('finance', k, '00'); }), fm = vMeas('finance', id);
      var mm = o.more && o.more.length ? [{ k: 'two', name: set.nm + '(전국·' + o.more.map(function (x) { return x.name; }).join('·') + ')', short: '전국·' + o.more.map(function (x) { return x.name; }).join('·'), type: fm.type, rule: fm.rule, unit: fm.unit, d: fm.d, src: fm.src + (o.note ? ' · ' + o.note : ''), multi: true,
        ser: function () { return [{ name: '전국', t: s.t, v: s.v }].concat(o.more.map(function (x) { return { name: x.name, t: x.t, v: x.v }; })); } }] : [];
      SHELL.__view = vSpec('finance', id, '00', { ids: [id].concat(fids), ms: mm, m: mm.length ? 'two' : id });
    }
    var c = card(cards, o.title, o.sub, o.wide), lab = labOf(set.p);
    var nr = uRule(id, 'raw');
    var list = [{ name: '전국', t: s.t, v: s.v, cls: 'b', rn: '전국 ' + set.nm }].concat(o.more || []).map(function (x) { x.rule = nr && nr.rule; if (!x.rn) x.rn = x.name + ' ' + set.nm; return x; });
    legend(c, list.map(function (x) { return [x.name, x.cls]; }));
    var un = o.unit != null ? o.unit : set.uu || '';
    tchart(chartBox(c), list, P({ unit: un, td: set.d, aria: o.title, lab: lab, ref: set.ref != null ? [{ v: set.ref }] : null, p: set.p, ukind: set.k === 'amount' ? 'amount' : un === '' ? 'index' : 'rate' }));
    src(c, srcOf(set, o.note));
    csvBtn(c, o.title, ['시점'].concat(list.map(function (x) { return x.name + ' ' + set.nm + (set.u ? '(' + set.u + ')' : ''); })), function () { return csvRows(list, set.p); });
    var kd = set.k === 'amount' ? 'amount' : un === '' ? 'index' : 'rate';
    var L = TR({ name: '전국 ' + set.nm, t: s.t, v: s.v, lab: lab, unit: un, d: set.d, kind: kd, step: '전월', yoy: 12, stepUnit: '개월', win: win(s), winLab: winLab(), ref: set.ref != null ? { v: set.ref, label: set.refLab } : null });
    if (o.more && o.more[0] && window.GBR) L = L.concat(GBR.pair({ a: { name: o.more[0].name, t: o.more[0].t, v: o.more[0].v }, b: { name: '전국', t: s.t, v: s.v }, lab: lab, unit: un, d: set.d, kind: kd === 'index' ? 'index' : 'rate', stepUnit: '개월', win: { a: win(o.more[0]), b: win(s) }, winLab: winLab() }).slice(0, 2));
    read(c, L);
  }
  function financeExtra(cards, ctx) {
    natLine(cards, 'mrate', { title: '예금은행 주택담보대출 금리(신규취급액 기준)', sub: '그달 새로 나간 주택담보대출의 가중평균 금리(연 %)입니다. 이 자료는 전국 단위로만 공표됩니다.', unit: '%' });
    var rs = setOf('finance', 'hpcsi_r');
    var csiKey = function (q) { var r0 = /^\d{2}$/.test(q.reg) ? q.reg : (sggSido(q.reg) || '37'), key = CSIR[r0] || r0; return rs && rs.r[key] ? key : null; };
    natLine(cards, 'hpcsi', { regLab: function (q) { var k = csiKey(q); return k ? (FULLN[k] || k) + '(한국은행 지역본부 조사 권역)·전국' : fullName(q.reg) + ' 조사 값 없음, 전국만'; },
      regional: function (q) {
        var key = csiKey(q), more = [];
        if (key) { var sr = unpack(rs, rs.r[key]); more.push({ name: FULLN[key] || key, t: sr.t, v: sr.v, cls: 'a' }); }
        return { title: '주택가격전망CSI', sub: '1년 뒤 집값이 오를 것이라는 응답이 내릴 것이라는 응답보다 많으면 100보다 큽니다. 지역 값은 한국은행 지역본부 조사(권역) 값입니다.', more: more, note: more.length ? '지역 값: 한국은행 「소비자동향조사(지역)」(511Y004)' : '' };
      } });
    natLine(cards, 'hloan_all', { title: '예금취급기관 주택관련대출 잔액(전국)', sub: '예금은행과 비은행 예금취급기관의 주택관련대출 월말 잔액입니다. 이 자료는 전국 단위로만 공표됩니다.', wide: true });
  }

  /* 긴 흐름: 지금 표본이 시작되기 전의 공표 계열(이전 표본·옛 조사)을 따로 보여 준다(이어 붙이지 않음) */
  function longCard(cards, cat, lid, title, sub) {
    var set = setOf(cat, lid); if (!set) return;
    qcard(cards, { key: cat + ':long:' + lid, sgg: SGG[cat] && SGG[cat].sets[lid] ? { cat: cat, id: lid } : null, wide: true, render: function (q) {
      var has = function (x) { return !!ser(cat, lid, x); };
      var r = q.reg, sd = /^\d{2}$/.test(r) ? r : sggSido(r);
      if (!has(r)) r = sd && has(sd) ? sd : sd === '19' && has('36') ? '36' : '00';
      var regs = cmpRegs(r).filter(has);
      if (SHELL) SHELL.__view = vSpec(cat, lid, r, { c0: regs.slice(1) });
      regionLine(cards, { cat: cat, id: lid, set: set, regs: regs, title: rn(r) + ' ' + set.nm, sub: sub, unit: set.uu || '', td: set.d, kind: set.k === 'index' ? 'price' : set.k, wide: true, csvName: rn(r) + '_' + set.nm });
    } });
  }

  /* ── 분야 화면 설정 ── */
  var HT = [['all', '주택종합'], ['apt', '아파트'], ['rh', '연립다세대'], ['dt', '단독주택']];
  var TAB = {
    price: { cat: 'price', title: '주택 가격 동향', eyebrow: '주택 가격 · 한국부동산원 전국주택가격동향조사', sgg: true,
      desc: '매매·전세·월세 가격지수를 바로 전 달·1년 전과 비교한 변동률입니다. 칸 아래 숫자는 전국 변동률과의 차이이고, 색이 진할수록 차이가 큽니다. 칸을 누르면 그 시도의 그래프로 바뀝니다.',
      groups: [{ key: 'deal', label: '거래', opts: [['sale', '매매'], ['jeon', '전세'], ['rent', '월세']] }, { key: 'type', label: '주택 유형', opts: HT }],
      def: { deal: 'sale', type: 'apt', mm: 'm1' }, idOf: function (pk) { return pk.deal + '_' + pk.type; },
      maps: [['m1', '전월 대비'], ['y1', '1년 전 대비']],
      extra: function (cards, ctx) { var t0 = setOf('price', ctx.id + '_old'); if (t0) longCard(cards, 'price', ctx.id + '_old', '', '한국부동산원이 표본을 바꾸기 전(' + ymL(t0.t0) + '~' + ymL(t0.last) + ')에 공표한 같은 지수입니다. 기준 시점(' + t0.u + ')과 표본이 지금 계열과 달라 이어 붙이지 않고 따로 봅니다.'); },
      typesOf: function (pk) {
        var dn = { sale: '매매', jeon: '전세', rent: '월세' }[pk.deal], tn = HT.filter(function (x) { return x[0] === pk.type; })[0][1];
        return [{ title: '주택 유형별 ' + dn + '가격지수', sub: '같은 지역의 주택 유형별 ' + dn + '가격지수입니다.', opts: HT.map(function (x) { return [pk.deal + '_' + x[0], x[1]]; }) },
          { title: tn + ' 매매·전세·월세 가격지수', sub: '같은 지역·주택 유형의 매매·전세·월세 가격지수입니다. 기준 시점(=100)이 같아 오른 폭을 견줄 수 있습니다.', opts: [['sale', '매매'], ['jeon', '전세'], ['rent', '월세']].map(function (x) { return [x[0] + '_' + pk.type, x[1]]; }) }];
      } },
    land: { cat: 'land', title: '지가 동향', eyebrow: '지가 · 한국부동산원 지가변동률조사', sgg: true,
      desc: '시도별 월간 지가변동률과 최근 12개월 누적 변동률입니다. 칸 아래 숫자는 전국과의 차이이고, 색이 진할수록 차이가 큽니다. 칸을 누르면 그 시도의 그래프로 바뀝니다.',
      groups: [{ key: 'v', label: '지표', opts: [['chg', '지가변동률'], ['idx', '지가지수']] }], def: { v: 'chg', mm: 'raw' }, idOf: function (pk) { return pk.v; },
      maps: [['raw', '이번 달'], ['cum12', '최근 12개월 누적']], barRaw: true, rankM: 'cum12',
      extra: function (cards) { longCard(cards, 'land', 'chg_q', '', '2005년 월별 조사 전에 분기마다 공표한 지가변동률(1987년 1분기~2004년 4분기)입니다.'); },
      types: [{ title: '용도지역별 지가변동률', sub: '같은 지역의 용도지역별 월간 지가변동률입니다(전국·시도 공표). 관리지역은 2007년 7월부터 보전·생산·계획관리지역으로 나누어 공표됩니다.', opts: [['use0', '주거지역'], ['use1', '상업지역'], ['use2', '공업지역'], ['use3', '녹지지역'], ['use7', '보전관리지역'], ['use8', '생산관리지역'], ['use9', '계획관리지역'], ['use5', '농림지역'], ['use6', '자연환경보전지역']], wide: true },
        { title: '이용상황별 지가변동률', sub: '같은 지역의 토지 이용상황별 월간 지가변동률입니다(전국·시도 공표).', opts: [['use12', '주거용'], ['use13', '상업용'], ['use15', '공업용'], ['use10', '전(밭)'], ['use11', '답(논)'], ['use14', '임야'], ['use16', '기타']], wide: true }] },
    deal: { cat: 'deal', title: '부동산 거래 동향', eyebrow: '거래 · 한국부동산원 부동산거래현황', sgg: true,
      desc: '시도별 거래량을 1년 전 같은 달과, 최근 12개월 합계를 그 전 12개월과 비교한 증감률입니다. 칸 아래 숫자는 전국과의 차이입니다. 칸을 누르면 그 시도의 그래프로 바뀝니다.',
      groups: [{ key: 'v', label: '거래', auto: true }], def: { v: 'h_all', mm: 'y1' }, idOf: function (pk) { return pk.v; },
      maps: [['y1', '1년 전 같은 달 대비'], ['s12y', '최근 12개월 합계']],
      types: [{ title: '주택 유형별 매매거래량(최근 12개월 합계)', sub: '달마다 그 달까지 12개월 동안의 거래량 합계입니다(전국·시도 공표).', m: 'sum12', parts: true, opts: [['h_apt', '아파트'], ['h_t0', '단독주택'], ['h_t1', '다가구주택'], ['h_t2', '다세대주택'], ['h_t3', '연립주택']] },
        { title: '매입자 거주지별 주택 매매거래량(최근 12개월 합계)', sub: '사는 사람(매입자)이 어디에 사는지로 나눈 거래량입니다(전국·시도 공표).', m: 'sum12', parts: true, opts: [['h_b0', '같은 시군구'], ['h_b1', '같은 시도 다른 시군구'], ['h_b2', '서울(다른 시도)'], ['h_b3', '그 밖의 다른 시도']] }] },
    supply: { cat: 'supply', title: '미분양·주택공급 동향', eyebrow: '공급 · 국토교통부 미분양주택현황·주택건설실적', sgg: true,
      desc: '시도별 미분양 주택과 주택건설 실적(인허가·착공·분양·준공)을 1년 전과 비교한 증감률입니다. 칸 아래 숫자는 전국과의 차이입니다. 칸을 누르면 그 시도의 그래프로 바뀝니다.',
      groups: [{ key: 'v', label: '지표', auto: true }], def: { v: 'unsold', mm: 'y1' }, idOf: function (pk) { return pk.v; },
      maps: [['y1', '1년 전 대비'], ['s12y', '최근 12개월 합계']],
      types: [{ title: '미분양과 준공 후 미분양', sub: '미분양 주택 가운데 공사가 끝난 뒤에도 팔리지 않은 주택을 함께 봅니다.', opts: [['unsold', '미분양주택'], ['unsold_done', '준공 후 미분양']] },
        { title: '주택 인허가·착공·분양·준공(최근 12개월 합계)', sub: '달마다 그 달까지 12개월 동안의 실적 합계입니다(전국·시도 공표).', m: 'sum12', opts: [['permit', '인허가'], ['start', '착공'], ['presale', '분양'], ['done', '준공']] }] },
    commercial: { cat: 'commercial', title: '상업용 부동산 임대 동향', eyebrow: '상업용 부동산 · 한국부동산원 상업용부동산 임대동향조사(분기)', sgg: true,
      desc: '오피스·중대형 상가·소규모 상가·집합 상가의 시도별 공실률·임대가격지수·투자수익률입니다. 칸 아래 숫자는 전국과의 차이입니다. 칸을 누르면 그 시도의 그래프로 바뀝니다.',
      groups: [{ key: 'v', label: '지표', opts: [['vac', '공실률'], ['ridx', '임대가격지수'], ['ret', '투자수익률']] }, { key: 'b', label: '건물 유형', opts: [['off', '오피스'], ['mid', '중대형 상가'], ['small', '소규모 상가'], ['agg', '집합 상가']] }],
      def: { v: 'vac', b: 'off', mm: 'raw' }, idOf: function (pk) { return pk.v + '_' + pk.b; }, maps: [['raw', '최근 분기']],
      typesOf: function (pk) {
        var vn = { vac: '공실률', ridx: '임대가격지수', ret: '투자수익률' }[pk.v];
        return [{ title: '건물 유형별 ' + vn, sub: '같은 지역의 오피스·상가 유형별 ' + vn + '입니다.', opts: [['off', '오피스'], ['mid', '중대형 상가'], ['small', '소규모 상가'], ['agg', '집합 상가']].map(function (x) { return [pk.v + '_' + x[0], x[1]]; }) }];
      } },
    finance: { cat: 'finance', title: '부동산 금융·심리', eyebrow: '금융·심리 · 한국은행 경제통계시스템', sgg: false,
      desc: '시도별 예금은행 주택관련대출 잔액을 1년 전과 비교한 증가율입니다. 칸 아래 숫자는 전국과의 차이입니다. 주택담보대출 금리와 주택가격전망CSI는 아래 그래프에 있습니다.',
      groups: [{ key: 'v', label: '지표', opts: [['hloan', '주택관련대출 잔액']] }], def: { v: 'hloan', mm: 'y1' }, idOf: function (pk) { return pk.v; }, maps: [['y1', '1년 전 대비']], rankM: 'y1', types: [],
      extra: financeExtra }
  };
  function autoOpts(cat) { // 계열 목록으로 고르기 단추(설정에 단추가 없는 분야)
    var c = CAT[cat]; if (!c) return [];
    return Object.keys(c.sets).filter(function (k) { return !c.sets[k].hide; }).map(function (k) { return [k, c.sets[k].short || c.sets[k].nm]; });
  }

  /* ── 틀 ─────────────────────────────────── */
  var TABS = [['', '한눈에'], ['price', '주택 가격'], ['land', '지가'], ['deal', '거래량'], ['supply', '미분양·주택공급'], ['commercial', '상업용 부동산'], ['finance', '금융·심리']];
  var NEED = { '': ['price', 'land', 'deal', 'supply', 'commercial', 'finance'], price: ['price'], land: ['land'], deal: ['deal'], supply: ['supply'], commercial: ['commercial'], finance: ['finance'] };
  var SGGCAT = {}; // 분야별 시군구 파일이 있는지(분야 파일의 meta.sgg)
  function show(param) {
    root = root || $('#rmarket-root'); if (!root) return;
    param = (param || '').split('/')[0];
    if (TABS.map(function (x) { return x[0]; }).indexOf(param) < 0) param = '';
    cur = param;
    var need = NEED[param], miss = need.filter(function (c) { return !CAT[c]; });
    if (miss.length) {
      Promise.all(need.map(function (c) { return load(c).catch(function () { return null; }); })).then(function () {
        if (cur !== param) return;
        if (need.every(function (c) { return !CAT[c]; })) { root.textContent = ''; root.appendChild(el('p', 'note', '부동산 경기지표 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')); return; }
        need.forEach(function (c) { if (!CAT[c]) CAT[c] = { sets: {}, meta: { missing: true } }; });
        show(param);
      });
      return;
    }
    if (param && CAT[param] && CAT[param].meta && CAT[param].meta.sgg && !SGG[param] && !SGGL[param + '_tried']) {
      SGGL[param + '_tried'] = true;
      loadSgg(param).then(function () { if (cur === param) show(param); }, function () { if (cur === param) show(param); });
      return;
    }
    root.textContent = '';
    var tabs = el('nav', 'ec-tabs'); tabs.setAttribute('aria-label', '부동산 경기지표 화면');
    TABS.forEach(function (x) { var a = el('a', 'ec-tab', x[1]); a.href = '#rmarket' + (x[0] ? '/' + x[0] : ''); if (x[0] === param) a.setAttribute('aria-current', 'page'); tabs.appendChild(a); });
    root.appendChild(tabs);
    var body = el('div', 'ec-body'); root.appendChild(body);
    PBOX = el('div', 'rm-path'); body.appendChild(PBOX);
    try {
      if (!param) overview(body);
      else if (!Object.keys(CAT[param].sets || {}).length) body.appendChild(el('p', 'note', '이 분야 자료를 아직 받지 못했습니다.'));
      else stdTab(body, TAB[param]);
    } catch (e) { body.appendChild(el('p', 'note', '화면을 그리지 못했습니다(' + e.message + ').')); if (window.console) console.error(e); }
    var nm = TABS.filter(function (x) { return x[0] === param; })[0][1], t = $('#rmarket-title'); if (t) t.textContent = nm;
    V.$$('.msheet a[href^="#rmarket"]').forEach(function (a) { if (a.getAttribute('href') === '#rmarket' + (param ? '/' + param : '')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    document.title = nm + ' · 부동산 경기지표 · 박종혁의 지역산업·공간정보 스마트 분석';
  }
  var rt = null, lastW = 0;
  window.addEventListener('resize', function () {
    if (!root || root.closest('.view').hidden) return;
    var w = root.clientWidth; if (Math.abs(w - lastW) < 40) return; lastW = w;
    clearTimeout(rt); rt = setTimeout(function () { keepY(function () { show(cur); }); }, 200);
  });
  var hInit = false;
  function fromHash(param) { // 주소의 r=(시도·시군구 코드) p=(기간) u=(단위). 주소에 지역이 없으면 다른 메뉴에서 고른 시도를 이어 쓴다
    if (!GQ) return;
    var q = GQ.hq(String(param || '').split('/').slice(1).join('/'));
    if (q.r && /^(\d{2}|\d{5})$/.test(q.r)) st.reg = q.r;
    else if (!q.r) { var g = GQ.reg.get(); if (g && /^\d{2}$/.test(g) && g !== '00') st.reg = g; }
    if (q.p) perDec(q.p, st);
    if (/^[MQHY]$/.test(q.u || '')) st.u = q.u === 'M' ? '' : q.u; else if (!hInit && /^[QHY]$/.test(GQ.u0())) st.u = GQ.u0();
    hInit = true;
  }
  window.GBM = { show: function (param) { fromHash(param); show(param); } };
  var h0 = ''; try { h0 = decodeURIComponent(location.hash.slice(1)); } catch (e) { h0 = ''; }
  if (h0 === 'rmarket' || h0.indexOf('rmarket/') === 0) { fromHash(h0.split('/').slice(1).join('/')); show(h0.split('/')[1] || ''); }
})();
