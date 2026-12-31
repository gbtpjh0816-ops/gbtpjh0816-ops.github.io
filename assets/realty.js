/* 부동산 실거래 분석: 국토교통부 실거래가 신고 자료(공공데이터포털 오픈API)를 전국 시군구별로 보여 준다.
   자료는 data/rtms(자동 갱신, scripts/build_rtms.py 가 집계). 계약한 달 기준이고 해제된 거래·지분 거래는 뺐다.
   그래프마다 '그래프 읽기'(숫자의 크기·방향만, 전망·투자 판단 없음)와 전체 자료 CSV 단추를 둔다. window.GBT */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var S = V.S, T = V.T, tw = V.tw, el = V.el, $ = V.$, bindTip = V.bindTip;
  var VER = '20261129i1';
  var SUM = null, loading = null, root = null, cur = null, FILES = {};
  var st = { sgg: '47113', scope: 'sd', range: 0, y0: null, y1: null, u: '', sub: { apt: 'apt', rent: 'apt_rent', house: 'rh', land: 'land', etc: 'offi' }, dong: {}, cmp: {}, cat: {}, q: '', more: 100 };
  var TABS = [['apt', '아파트 매매'], ['rent', '전월세'], ['house', '연립·단독 주택'], ['land', '토지'], ['etc', '오피스텔·상업·공장'], ['auction', '공매(온비드)'], ['bunyang', '분양·임대 공고'], ['invest', '재테크 점검']];
  var SUBS = {
    apt: [['apt', '아파트 매매'], ['apt_silv', '분양권 전매']],
    rent: [['apt_rent', '아파트'], ['rh_rent', '연립다세대'], ['sh_rent', '단독/다가구'], ['offi_rent', '오피스텔']],
    house: [['rh', '연립다세대'], ['sh', '단독/다가구']],
    land: [['land', '토지']],
    etc: [['offi', '오피스텔'], ['nrg', '상업업무용'], ['indu', '공장·창고 등']]
  };
  // 유형: 화면 이름, 공공데이터포털 자료 이름, ㎡당 가격 소수 자리, 면적 이름
  var TY = {
    apt: { nm: '아파트 매매', ds: '아파트 매매 실거래가 상세 자료', ud: 0 },
    apt_silv: { nm: '아파트 분양권 전매', ds: '아파트 분양권전매 실거래가 자료', ud: 0 },
    rh: { nm: '연립다세대 매매', ds: '연립다세대 매매 실거래가 자료', ud: 0 },
    sh: { nm: '단독/다가구 매매', ds: '단독/다가구 매매 실거래가 자료', ud: 0 },
    offi: { nm: '오피스텔 매매', ds: '오피스텔 매매 실거래가 자료', ud: 0 },
    land: { nm: '토지 매매', ds: '토지 매매 실거래가 자료', ud: 1 },
    nrg: { nm: '상업업무용 부동산 매매', ds: '상업업무용 부동산 매매 실거래가 자료', ud: 1 },
    indu: { nm: '공장·창고 등 매매', ds: '공장 및 창고 등 부동산 매매 실거래가 자료', ud: 1 },
    apt_rent: { nm: '아파트 전월세', ds: '아파트 전월세 실거래가 자료', ud: 0 },
    rh_rent: { nm: '연립다세대 전월세', ds: '연립다세대 전월세 실거래가 자료', ud: 0 },
    sh_rent: { nm: '단독/다가구 전월세', ds: '단독/다가구 전월세 실거래가 자료', ud: 0 },
    offi_rent: { nm: '오피스텔 전월세', ds: '오피스텔 전월세 실거래가 자료', ud: 0 }
  };
  var AREA = { apt: '전용면적', apt_silv: '전용면적', rh: '전용면적', offi: '전용면적', sh: '연면적', land: '거래면적', nrg: '건물면적', indu: '건물면적', apt_rent: '전용면적', rh_rent: '전용면적', sh_rent: '연면적', offi_rent: '전용면적' };

  /* ── 숫자 ─────────────────────────────── */
  function fmt(n, d) { return n == null || !isFinite(n) ? '–' : Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function r(n, d) { var p = Math.pow(10, d || 0), a = Math.round(Math.abs(n) * p + 1e-9) / p; return n < 0 ? -a : a; }
  function ym(t) { return t ? t.slice(0, 4) + '년 ' + (+t.slice(4, 6)) + '월' : '–'; }
  function ymS(t) { return t.slice(2, 4) + '.' + t.slice(4, 6); }
  function mi(t) { return (+t.slice(0, 4)) * 12 + (+t.slice(4, 6)) - 1; }
  function tOf(m) { var y = Math.floor(m / 12), mo = m % 12 + 1; return y + (mo < 10 ? '0' : '') + mo; }
  function man(v) { // 만 원 → '3억 2,500만 원'
    if (v == null || !isFinite(v)) return '–';
    var x = Math.round(v), e = Math.floor(x / 10000), m = x % 10000;
    return e ? fmt(e) + '억' + (m ? ' ' + fmt(m) + '만' : '') + ' 원' : fmt(m) + '만 원';
  }
  function pct(a, b) { return a != null && b ? (a / b - 1) * 100 : null; }
  function sgp(x, d) { return x == null || !isFinite(x) ? '–' : (r(x, d) > 0 ? '+' : r(x, d) < 0 ? '−' : '') + fmt(Math.abs(x), d); }
  function J(w, a, b) { return window.GBR ? GBR.jo(w, a, b) : w + a; }
  function RO(w) { return window.GBR ? GBR.ro(w) : w + '로'; }
  function than(lbl, a, b, more, less, abs) { // '그 앞 12개월(3,773건)보다 0.3% 적습니다.' / '…과 같습니다.'
    if (a === b) return J(lbl, '과', '와') + ' 같습니다.';
    var p = pct(a, b);
    if (p != null && r(Math.abs(p), 1) > 0) return lbl + '보다 ' + fmt(Math.abs(p), 1) + '% ' + (a > b ? more : less) + '.';
    if (!abs) return J(lbl, '과', '와') + ' 같은 수준입니다.'; // 가격: 변화율이 0.0%로 보이면
    return lbl + '보다 ' + abs(Math.abs(a - b)) + ' ' + (a > b ? more : less) + '.';
  }
  function hiLo(grp, metric, noun, hi, lo, f) { // '거래 10건 이상인 구간 가운데 ㎡당 중위 가격이 가장 높은 구간은 A(…), 가장 낮은 구간은 B(…)'
    if (f(hi.v) === f(lo.v)) return grp + ' 가운데 ' + J(metric, '은', '는') + ' 모두 ' + RO(f(hi.v)) + ' 같음';
    return grp + ' 가운데 ' + J(metric, '이', '가') + ' 가장 높은 ' + J(noun, '은', '는') + ' ' + hi.name + '(' + f(hi.v) + '), 가장 낮은 ' + J(noun, '은', '는') + ' ' + lo.name + '(' + f(lo.v) + ')';
  }
  function manU(d) { return function (v) { return fmt(v, d) + '만 원'; }; }
  // 화면 글자만: 금액과 단위가 두 줄로 갈라지지 않게 붙인다('3억 7,561만 원', '492만 원'). 보고서·검증용 문장은 그대로 둔다
  function nb(s) { return String(s).replace(/(\d억) (?=\d)/g, '$1 ').replace(/(\d(?:만|억)) 원/g, '$1 원'); }
  function nbBox(b) { if (!b) return; [].forEach.call(b.querySelectorAll('li, li b'), function (li) { [].forEach.call(li.childNodes, function (x) { if (x.nodeType === 3) x.nodeValue = nb(x.nodeValue); }); }); }
  function chgPct(a, b, up, dn, d) { // '12.3% 증가' / '같은 수준'
    var p = pct(a, b); if (p == null) return null;
    return r(p, d == null ? 1 : d) === 0 ? '같은 수준' : fmt(Math.abs(p), d == null ? 1 : d) + '% ' + (p > 0 ? up : dn);
  }

  /* ── 자료 ─────────────────────────────── */
  function load() {
    if (SUM) return Promise.resolve(SUM);
    if (!loading) loading = fetch('data/rtms/summary.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { SUM = d; return d; }, function (e) { loading = null; throw e; });
    return loading;
  }
  function file(code, t) {
    var k = code + '/' + t;
    if (!FILES[k]) FILES[k] = fetch('data/rtms/sgg/' + code + '/' + t + '.json.gz?v=' + VER + '&b=' + encodeURIComponent((SUM && SUM.built) || ''), { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); if (typeof DecompressionStream === 'undefined') throw new Error('이 브라우저는 압축 풀기를 지원하지 않습니다'); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json(); }).then(function (j) { GOT[k] = j; return j; }).catch(function (e) { delete FILES[k]; throw e; });
    return FILES[k];
  }
  var GOT = {}; // 받은 시군구 파일(코드/유형 → 자료)
  function sggOf(code) { var s = (SUM && SUM.sgg || []).filter(function (x) { return x.code === code; })[0]; return s || null; }
  function full(code) { var s = sggOf(code); return !s ? code : s.sido === '세종' ? s.name : s.sido + ' ' + s.name; } // 전국에 같은 이름(중구·고성군 등)이 있어 시도를 붙임
  function sidoOf(code) { var s = sggOf(code); return s ? s.sido : ''; }
  function sidoList() { if (SUM.sido && SUM.sido.length) return SUM.sido; var seen = {}, out = []; SUM.sgg.forEach(function (s) { if (!seen[s.sido]) { seen[s.sido] = 1; out.push({ name: s.sido, full: s.sido }); } }); return out; }
  function sidoFull(nm) { var x = sidoList().filter(function (o) { return o.name === nm; })[0]; return x && x.full ? x.full : nm; }
  function nSgg() { return SUM.sgg.length; }
  function has(t) { var m = SUM && SUM.types && SUM.types[t]; return !!(m && m.t0 && m.used > 0); }
  function months(o) { var out = [], a = mi(o.t0), b = mi(o.t1); for (var m = a; m <= b; m++) out.push(tOf(m)); return out; }
  function srcLine(t) { return '자료: 국토교통부 「' + TY[t].ds + '」(공공데이터포털 오픈API), 계약일 기준' + (/rent$/.test(t) ? '' : t === 'land' || t === 'nrg' || t === 'indu' ? ', 해제·지분 거래 제외' : ', 해제 거래 제외'); }
  function isRent(t) { return /_rent$/.test(t); }

  /* ── 그림 도구 ─────────────────────────── */
  function ticks(lo, hi, n) {
    var raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / mag;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag, out = [];
    for (var v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(8));
    return out;
  }
  function axis(lo, hi, n) { // 자료 범위를 모두 덮는 눈금
    var t = ticks(lo, hi, n); if (!t.length) t = [lo];
    var step = t.length > 1 ? t[1] - t[0] : Math.abs(hi - lo) || Math.abs(hi) || 1;
    while (t[t.length - 1] < hi - 1e-9) t.push(+(t[t.length - 1] + step).toFixed(8));
    while (t[0] > lo + 1e-9) t.unshift(+(t[0] - step).toFixed(8));
    if (t.length === 1) t.push(+(t[0] + step).toFixed(8));
    return t;
  }
  function wOf(box) { return Math.max(290, Math.round(box.clientWidth || (root && root.clientWidth) || 560)); }
  function decOf(list) { // 눈금 목록을 똑같이 보이게 할 소수 자리(0~2)
    var d = 0; list.forEach(function (v) { for (var k = 0; k < 2 && Math.abs(r(v, k) - v) > 1e-9; k++) d = Math.max(d, k + 1); }); return d;
  }
  function tickFmtOf(list) {
    var big = list.some(function (v) { return Math.abs(v) >= 10000; }), d = big ? decOf(list.map(function (v) { return v / 10000; })) : decOf(list);
    return function (v) { return big ? (v === 0 ? '0' : fmt(v / 10000, d) + '만') : fmt(v, d); };
  }
  function fa(s) { var v = parseFloat(String(s).replace(/,/g, '')); return isFinite(v) ? Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 2 }) : s; } // 면적 글자 → '19,236.4'
  var BANDLAB = { '~60': '60㎡ 이하', '60~85': '60~85㎡', '85~102': '85~102㎡', '102~135': '102~135㎡', '135~': '135㎡ 초과' };
  function bandLab(k) { return BANDLAB[k] || k + '㎡'; }
  var CATLAB = { own: { '분': '분양권', '입': '입주권' } };
  function catLab(key, v) { return (CATLAB[key] && CATLAB[key][v]) || v; }

  /* 막대(건수, 쌓기) + 선(오른쪽 축). o: { t:[키], lab(k), tick(k,i)→글자|null, bars:[{name,v,cls}], lines:[{name,v,cls,d,unit,dash}],
     bu:'건', pend(i)→신고 기간 중, h, aria }. 막대가 없으면 선을 왼쪽 축에 그린다. */
  function chart(box, o) {
    var n = o.t.length, bars = o.bars || [], lines = (o.lines || []).filter(function (l) { return l.v.some(function (x) { return x != null; }); });
    if (!n || (!bars.length && !lines.length)) { box.appendChild(el('p', 'note', '고른 기간에 거래가 없습니다.')); return; }
    var w = wOf(box), narrow = w < 520, h = o.h || (narrow ? 230 : 270), top = 14, bot = 26;
    var right = bars.length && lines.length;
    var lmax = 0, llo = null, lhi = null, rlo = null, rhi = null;
    if (bars.length) for (var i = 0; i < n; i++) { var s = 0; bars.forEach(function (b) { s += b.v[i] || 0; }); lmax = Math.max(lmax, s); }
    lines.forEach(function (l) { l.v.forEach(function (x) { if (x == null) return; if (right) { rlo = rlo == null ? x : Math.min(rlo, x); rhi = rhi == null ? x : Math.max(rhi, x); } else { llo = llo == null ? x : Math.min(llo, x); lhi = lhi == null ? x : Math.max(lhi, x); } }); });
    var L, R;
    if (bars.length) { L = axis(0, Math.max(1, lmax), 4); }
    else { var pd = (lhi - llo) * 0.08 || Math.abs(lhi) * 0.1 || 1; L = axis(Math.max(0, llo - pd), lhi + pd, 4); }
    if (right) { var pr = (rhi - rlo) * 0.08 || Math.abs(rhi) * 0.1 || 1; R = axis(Math.max(0, rlo - pr), rhi + pr, 4); }
    var l0 = L[0], l1 = L[L.length - 1], r0 = R ? R[0] : 0, r1 = R ? R[R.length - 1] : 1;
    if (l1 === l0) l1 = l0 + 1; if (R && r1 === r0) r1 = r0 + 1;
    var fL = tickFmtOf(L), fR = R ? tickFmtOf(R) : null;
    var lw = Math.max.apply(null, L.map(function (t) { return tw(fL(t), 12); })) + 10;
    var rw = R ? Math.max.apply(null, R.map(function (t) { return tw(fR(t), 12); })) + 10 : 8;
    var svg = S('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': o.aria || '' }, box);
    var x0 = lw, x1 = w - rw, cw = (x1 - x0) / n, bw = Math.max(1, Math.min(22, cw * (n > 60 ? 0.78 : 0.62)));
    function X(i) { return x0 + (i + 0.5) * cw; }
    function YL(v) { return top + (l1 - v) / (l1 - l0) * (h - top - bot); }
    function YR(v) { return top + (r1 - v) / (r1 - r0) * (h - top - bot); }
    L.forEach(function (t) { var y = YL(t); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, fL(t), '', 'end'); });
    if (R) R.forEach(function (t) { T(svg, x1 + 6, YR(t) + 4, fR(t), 'rt-rax rt-rax-' + (lines[0].cls || 'a'), 'start'); });
    // 가로 눈금
    var lastX = -1e9;
    for (var k = 0; k < n; k++) {
      var lab = o.tick ? o.tick(o.t[k], k, cw) : null; if (!lab) continue;
      var x = X(k), lwd = tw(lab, 12);
      S('line', { x1: x, x2: x, y1: h - bot, y2: h - bot + 4, 'class': 'axis' }, svg);
      if (x - lwd / 2 < lastX + 8 || x + lwd / 2 > w) continue;
      T(svg, x, h - 8, lab, '', 'middle'); lastX = x + lwd / 2;
    }
    // 막대
    if (bars.length) {
      var g = S('g', { 'class': 'rt-bars' }, svg);
      for (var j = 0; j < n; j++) {
        var acc = 0, pend = o.pend && o.pend(j);
        bars.forEach(function (b, bi) {
          var v = b.v[j] || 0; if (v <= 0) return;
          var ya = YL(acc + v), yb = YL(acc), hh = Math.max(0.6, yb - ya), xa = X(j) - bw / 2;
          var top1 = bi === bars.length - 1 || !bars.slice(bi + 1).some(function (c) { return (c.v[j] || 0) > 0; }), rr = top1 && bw >= 6 ? Math.min(3, bw / 2, hh) : 0;
          var d = rr ? 'M' + xa + ',' + yb + 'V' + (ya + rr) + 'Q' + xa + ',' + ya + ' ' + (xa + rr) + ',' + ya + 'H' + (xa + bw - rr) + 'Q' + (xa + bw) + ',' + ya + ' ' + (xa + bw) + ',' + (ya + rr) + 'V' + yb + 'Z'
            : 'M' + xa + ',' + yb + 'V' + ya + 'H' + (xa + bw) + 'V' + yb + 'Z';
          S('path', { d: d, 'class': 'rt-bar rt-bar-' + (b.cls || 'b') + (pend ? ' pend' : '') }, g);
          acc += v;
        });
      }
    }
    S('line', { x1: x0, x2: x1, y1: h - bot, y2: h - bot, 'class': 'axis' }, svg);
    // 선(신고 기간 중인 달은 점선)
    lines.forEach(function (l) {
      var Y = right ? YR : YL, d1 = '', d2 = '', prev = null, lastDone = -1;
      l.v.forEach(function (v, i) {
        if (v == null) { prev = null; return; }
        var p = X(i).toFixed(1) + ',' + Y(v).toFixed(1), pend = o.pend && o.pend(i);
        if (!pend) { d1 += (prev === null ? 'M' : 'L') + p; lastDone = i; }
        else { d2 += (d2 ? 'L' : (lastDone >= 0 && l.v[lastDone] != null && prev !== null ? 'M' + X(lastDone).toFixed(1) + ',' + Y(l.v[lastDone]).toFixed(1) + 'L' : 'M')) + p; }
        prev = i;
      });
      if (d1) S('path', { d: d1, 'class': 'rt-l rt-l-' + (l.cls || 'a') + (l.dash ? ' dash' : '') }, svg);
      if (d2) S('path', { d: d2, 'class': 'rt-l rt-l-' + (l.cls || 'a') + ' pend' }, svg);
      if (o.dots || n <= 30) l.v.forEach(function (v, i) { if (v != null) S('circle', { cx: X(i), cy: Y(v), r: n <= 30 ? 3.2 : 2.4, 'class': 'rt-dot rt-d-' + (l.cls || 'a') + (o.pend && o.pend(i) ? ' pend' : '') }, svg); });
    });
    // 마우스·손가락을 따라가는 세로선과 값 상자
    var hair = S('line', { x1: 0, x2: 0, y1: top, y2: h - bot, 'class': 'hair' }, svg); hair.style.display = 'none';
    var dots = lines.map(function (l) { var dd = S('circle', { r: 4.5, 'class': 'rt-dot rt-d-' + (l.cls || 'a') }, svg); dd.style.display = 'none'; return dd; });
    var hit = S('rect', { x: x0, y: top, width: x1 - x0, height: h - top - bot, 'class': 'hit', tabindex: 0 }, svg), curI = null;
    function at(i) {
      hair.style.display = ''; hair.setAttribute('x1', X(i)); hair.setAttribute('x2', X(i));
      lines.forEach(function (l, k2) { var v = l.v[i]; if (v == null) { dots[k2].style.display = 'none'; return; } dots[k2].style.display = ''; dots[k2].setAttribute('cx', X(i)); dots[k2].setAttribute('cy', (right ? YR : YL)(v)); });
      var rows = bars.map(function (b) { return [b.name, fmt(b.v[i] || 0) + (o.bu || '')]; }).concat(lines.map(function (l) { return [l.name, l.v[i] == null ? '–' : fmt(l.v[i], l.d || 0) + (l.unit || '')]; }));
      if (o.pend && o.pend(i)) rows.push(['', '신고 기간 중']);
      var bx = box.getBoundingClientRect(), sv = svg.getBoundingClientRect(), k3 = sv.width / w;
      V.showTip(box, { title: o.lab ? o.lab(o.t[i]) : o.t[i], rows: rows }, X(i) * k3 + (sv.left - bx.left), (top + 4) * k3 + (sv.top - bx.top));
    }
    function off() { curI = null; hair.style.display = 'none'; dots.forEach(function (dd) { dd.style.display = 'none'; }); V.hideTip(box); }
    function move(e) { var sv = svg.getBoundingClientRect(), x = (e.clientX - sv.left) * (w / sv.width), i = Math.max(0, Math.min(n - 1, Math.floor((x - x0) / cw))); if (i !== curI) { curI = i; at(i); } }
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', off);
    hit.addEventListener('focus', function () { curI = n - 1; at(n - 1); }); hit.addEventListener('blur', off);
    hit.addEventListener('keydown', function (e) { var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault(); curI = Math.max(0, Math.min(n - 1, (curI == null ? n - 1 : curI) + d)); at(curI); });
  }
  function mTick(t, i, cw) { // 달 키: 해마다(좁으면 몇 해마다) 1월에 연도
    if (t.slice(4) !== '01') return null;
    var y = +t.slice(0, 4), step = Math.max(1, Math.ceil(40 / (cw * 12)));
    step = step <= 1 ? 1 : step <= 2 ? 2 : step <= 5 ? 5 : 10;
    return y % step === 0 ? String(y) : null;
  }
  function yTick(t, i, cw) { var step = cw >= 40 ? 1 : cw >= 20 ? 2 : 5; return (+t) % step === 0 ? String(t) : null; }

  /* 가로 순위 막대: rows [{label, v, hi, note}], o {fmt, ref:{v,label}, aria, name} */
  function hbars(box, rows, o) {
    o = o || {};
    if (!rows.length) { box.appendChild(el('p', 'note', '비교할 자료가 없습니다.')); return; }
    var w = wOf(box), rh = 24, bh = 14, top = 6;
    var lw = Math.min(w * 0.42, Math.max.apply(null, rows.map(function (x) { return tw(x.label, 12, x.hi ? 700 : 400); })) + 12);
    var vw = Math.max.apply(null, rows.map(function (x) { return tw(o.fmt(x.v), 12, 600); })) + 10;
    var vals = rows.map(function (x) { return x.v; }).concat(o.ref ? [o.ref.v] : []);
    var lo = Math.min(0, Math.min.apply(null, vals)), hi = Math.max(0, Math.max.apply(null, vals)); if (hi === lo) hi = lo + 1;
    var h = top + rows.length * rh + (o.ref ? 22 : 6), svg = S('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': o.aria || '' }, box), x0 = lw, x1 = w - vw;
    function X(v) { return x0 + (v - lo) / (hi - lo) * (x1 - x0); }
    var xb = X(0);
    if (o.ref) S('line', { x1: X(o.ref.v), x2: X(o.ref.v), y1: top - 2, y2: top + rows.length * rh + 4, 'class': 'ref', 'stroke-dasharray': '4 3' }, svg); // 막대·글자 아래에
    rows.forEach(function (x, i) {
      var y = top + i * rh + (rh - bh) / 2, g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      S('rect', { x: 0, y: top + i * rh, width: w, height: rh, 'class': 'hit' }, g);
      T(g, x0 - 8, y + bh / 2 + 4, x.label, x.hi ? 'strong' : 'ink', 'end');
      var xa = Math.min(X(x.v), xb), xz = Math.max(X(x.v), xb), bw2 = Math.max(1, xz - xa), rr = Math.min(4, bw2 / 2, bh / 2), pos = x.v >= 0;
      var d = pos ? 'M' + xa + ',' + y + 'H' + (xz - rr) + 'Q' + xz + ',' + y + ' ' + xz + ',' + (y + rr) + 'V' + (y + bh - rr) + 'Q' + xz + ',' + (y + bh) + ' ' + (xz - rr) + ',' + (y + bh) + 'H' + xa + 'Z'
        : 'M' + xz + ',' + y + 'H' + (xa + rr) + 'Q' + xa + ',' + y + ' ' + xa + ',' + (y + rr) + 'V' + (y + bh - rr) + 'Q' + xa + ',' + (y + bh) + ' ' + (xa + rr) + ',' + (y + bh) + 'H' + xz + 'Z';
      S('path', { d: d, 'class': 'ec-bar ' + (x.hi ? 'ec-hi' : 'ec-mu') }, g);
      T(g, pos ? xz + 6 : xb + 6, y + bh / 2 + 4, o.fmt(x.v), (x.hi ? 'strong' : 'ink') + ' rt-halo', 'start');
      bindTip(box, g, { title: x.label, rows: [[o.name || '값', o.fmt(x.v)]].concat(x.tip || []) });
      if (x.on) { g.style.cursor = 'pointer'; g.addEventListener('click', x.on); g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); x.on(); } }); }
    });
    S('line', { x1: xb, x2: xb, y1: top - 2, y2: top + rows.length * rh, 'class': 'axis' }, svg);
    if (o.ref) {
      var xr = X(o.ref.v), lab = o.ref.label + ' ' + o.fmt(o.ref.v), lwr = tw(lab, 12, 600);
      T(svg, Math.max(lwr / 2 + 2, Math.min(w - lwr / 2 - 2, xr)), top + rows.length * rh + 17, lab, 'strong', 'middle');
    }
  }
  function spark(box, v) {
    v = v.filter(function (x) { return x != null; }); if (v.length < 2) return;
    var w = 120, h = 30, lo = Math.min.apply(null, v), hi = Math.max.apply(null, v); if (hi === lo) { hi += 1; lo -= 1; }
    var svg = S('svg', { viewBox: '0 0 ' + w + ' ' + h, 'class': 'ec-spark', 'aria-hidden': 'true', preserveAspectRatio: 'none' }, box), d = '';
    v.forEach(function (x, i) { d += (d ? 'L' : 'M') + (2 + i / (v.length - 1) * (w - 6)).toFixed(1) + ',' + (3 + (hi - x) / (hi - lo) * (h - 6)).toFixed(1); });
    S('path', { d: d + 'L' + (w - 4) + ',' + h + 'L2,' + h + 'Z', 'class': 'ec-sp-a ec-area-b' }, svg);
    S('path', { d: d, 'class': 'ec-l ec-l-b', 'vector-effect': 'non-scaling-stroke' }, svg);
  }

  /* ── 화면 조각 ─────────────────────────── */
  function card(parent, title, sub, wide) {
    var c = el('section', 'chart-card ec-card rt-card' + (wide ? ' wide' : ''));
    var top = el('div', 'card-top'); top.appendChild(el('h4', null, title)); c.appendChild(top);
    if (sub) c.appendChild(el('p', 'sub', sub));
    parent.appendChild(c);
    if (HOOK) HOOK(c, title);
    return c;
  }
  /* ── 조회(assets/site.js GBQ): 시도·시군구·기간 ── */
  var Q = window.GBQ, HOOK = null, CUR = null, SCRQ = null, PROW = null;
  function sdFull(sd) { var f = sidoFull(sd); return f === sd && Q ? Q.full(sd) : f; }
  function sggLab(code) { var s = sggOf(code); return !s ? code : s.sido === '세종' ? sdFull('세종') : sdFull(s.sido) + ' ' + s.name; }
  function sggOpts(sd) { return SUM.sgg.filter(function (x) { return x.sido === sd; }).map(function (x) { return [x.code, x.name]; }); }
  function qKey() { return 'realty-' + cur + '-' + (st.sub[cur] || ''); }
  function cardId(title) {
    var t = String(title || ''), s = sggOf(st.sgg), names = [sggLab(st.sgg), full(st.sgg)];
    if (s) names.push(sidoFull(s.sido), s.sido, s.name);
    names.filter(Boolean).sort(function (a, b) { return b.length - a.length; }).forEach(function (x) { t = t.split(x).join('@'); });
    return t.replace(/\s+/g, ' ').trim();
  }
  function rqcard(c, title) { // 카드마다: 시도·시군구(+ 그래프 기간을 쓰는 카드는 기간)
    if (!Q || !CUR) return;
    var id = cardId(title), per = /^(월별 거래|전용면적별|법정동별|전세·월세 거래|전세 보증금)/.test(id), cmp = /시군구 비교$|^시도별 비교$/.test(id), rec = /^최근 거래 목록$/.test(id);
    var scr = SCRQ || { sgg: st.sgg, y0: st.y0, y1: st.y1, m0: st.m0, m1: st.m1, range: st.range, u: st.u }, ts = CUR.ts, sd = sidoOf(st.sgg);
    var w = winIdx(ts), ya = +ts[Math.max(0, w[0])].slice(0, 4), yb = +ts[Math.max(0, w[1])].slice(0, 4);
    var f = [{ k: 'sd', label: '시도', opts: sidoList().map(function (o) { return [o.name, sdFull(o.name)]; }), v: sd },
      { k: 's', label: '시군구', optsOf: function (v) { return sggOpts(v.sd); }, v: st.sgg }];
    var base = { sd: sidoOf(scr.sgg), s: scr.sgg }, parts = [sggLab(st.sgg) + (cmp ? ' 강조' : '')];
    var uc = /^(월별 거래|전세·월세 거래)/.test(id); // 거래 건수 카드: 단위(월·분기·반기·연)
    if (per) {
      if (uc) { f.push({ k: 'u', type: 'unit', nat: 'M', v: UU() }); base.u = Q.ueff(scr.u, 'M'); }
      f.push({ k: 'per', label: '기간', type: 'period', ts: ts, freq: 'M', presets: PRE_M, v: perEnc(st), uk: uc ? 'u' : null });
      base.per = perEnc(scr); parts.push(Q.pkSpan(ts[Math.max(0, w[0])], ts[Math.max(0, w[1])], 'M')); // 정확한 기간
      if (uc) parts.push(Q.ulab(UU(), [['거래 건수', 'sum']]));
    } else if (!rec) parts.push('최근 12개월');
    else parts.push('최근 3개월 계약');
    parts.push(TY[CUR.t].nm);
    Q.card(c, { key: qKey(), id: id, title: title, fields: f, base: base, label: Q.lab.apply(null, parts), redraw: function () { var y = window.scrollY; show(cur); window.scrollTo(0, y); } });
  }
  function chartBox(c) { var b = el('div', 'chart'); c.appendChild(b); return b; }
  function legend(c, items) {
    var lg = el('div', 'legend');
    items.forEach(function (it) { var s = el('span'); s.appendChild(el('i', it[2] === 'bar' ? 'rt-lg-bar ' + it[1] : it[2] === 'pend' ? 'rt-lg-pend' : 'line rt-lg-' + it[1])); s.appendChild(document.createTextNode(it[0])); lg.appendChild(s); });
    c.appendChild(lg);
  }
  function src(c, t, extra) { var p = el('p', 'src', srcLine(t) + (extra ? '. ' + extra : '')); c.appendChild(p); c._rep = { src: srcLine(t).replace(/^자료:\s*/, '').replace(/\(공공데이터포털 오픈API\)/, ''), note: '' }; }
  function chips(parent, opts, val, on, label) {
    var g = el('div', 'ec-chips'); g.setAttribute('role', 'group'); if (label) g.setAttribute('aria-label', label);
    opts.forEach(function (o) {
      var b = el('button', 'ec-chip', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', o[0] === val ? 'true' : 'false');
      if (o[2]) { b.disabled = true; b.title = o[2]; }
      b.addEventListener('click', function () { on(o[0]); });
      g.appendChild(b);
    });
    parent.appendChild(g);
    return g;
  }
  function csvBtn(bar, label, name, head, rows) {
    var b = el('button', 'csv', label || 'CSV 내려받기'); b.type = 'button';
    b.addEventListener('click', function () {
      var data = typeof rows === 'function' ? rows() : rows;
      var lines = [head].concat(data).map(function (x) { return x.map(function (c) { c = c == null ? '' : String(c); return /[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); });
      var url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      var a = el('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
    });
    bar.appendChild(b); return b;
  }
  function dlBar(c) { var b = el('div', 'rt-dl'); c.appendChild(b); return b; }
  function tableView(c, cols, rows, open) {
    var d = el('details', 'tview'), s = el('summary', null, '표로 보기'); d.appendChild(s); if (open) d.open = true;
    var wrap = el('div', 'mini-wrap'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    cols.forEach(function (x, i) { var e = el('th', i ? 'num' : null, x); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'); rows.forEach(function (x) { var rr = el('tr'); if (x.pin) rr.className = 'pin'; (x.cells || x).forEach(function (v, i) { rr.appendChild(el('td', i ? 'num' : null, v)); }); bd.appendChild(rr); });
    tb.appendChild(bd); wrap.appendChild(tb); d.appendChild(wrap); c.appendChild(d);
    return d;
  }
  function read(c, lines, opt) { if (window.GBR) nbBox(GBR.box(c, lines, opt)); }
  var PRE_M = [[3, '최근 3개월'], [6, '6개월'], [12, '1년'], [36, '3년'], [60, '5년'], [120, '10년'], [240, '20년'], [0, '전체']];
  function rangeBar(parent, redraw, yy, ts) { // 그래프 기간: 빠른 단추(3개월~전체) + 달 단위 직접 고르기 + 두 손잡이 막대(assets/site.js GBQ.period)
    if (!Q || !ts || !ts.length) return null;
    var w = winIdx(ts);
    var p = Q.period(parent, { ts: ts, freq: 'M', a: ts[Math.max(0, w[0])], b: ts[Math.max(0, w[1])], pre: st.m0 != null || st.y0 != null ? null : st.range, presets: PRE_M, u: UU(),
      onChange: function (v) { var go = function () { if (v.pre != null) { st.range = v.pre; st.m0 = st.m1 = null; } else { st.m0 = v.a; st.m1 = v.b; } st.y0 = st.y1 = null; redraw(); }; if (Q.later) Q.later(parent, go); else go(); } }); // 고른 기간은 화면 「조회」를 누를 때 반영
    Q.ubar(parent, { v: UU(), nat: 'M', onChange: function (u) { var go = function () { st.u = u === 'M' ? '' : u; if (st.m0 == null && st.y0 == null) st.range = Q.upre(st.range, PRE_M, UU(), 'M'); redraw(); }; if (Q.later) Q.later(parent, go); else go(); } }); // 단위: 월 → 분기 → 반기 → 연(거래 건수 합계)
    return p;
  }
  function UU() { return Q ? Q.ueff(st.u, 'M') : 'M'; } // 지금 단위(카드 조건 포함)
  /* 거래 건수(월) → 고른 단위로 묶기(합계). 신고 기간(30일)이 끝나지 않은 달은 빼고 묶는다. 카드에 남겨 그래프 읽기·CSV·자동 검증이 같은 값을 쓴다 */
  function uCounts(c, ts, a, b, list) {
    var span = Q.pkSpan(ts[a], ts[b], 'M');
    return list.map(function (s) {
      var src = { t: ts.slice(0, s.end + 1), v: s.v.slice(0, s.end + 1) }, o = { nat: 'M', u: UU(), rule: 'sum', a: ts[a], b: ts[Math.min(b, s.end)] }, A = Q.agg(src, o);
      var x = { name: s.name, A: A, d: 0, unit: '건', kind: 'amount', src: src, a: o.a, b: o.b }; o.a = o.b = null; x.F = Q.agg(src, o); Q.ureg(c, x, span); return x;
    });
  }
  function uTick(U) { return function (k, i, cw) { if (!/^\d{4}(Q1|H1)?$/.test(k)) return null; var y = +k.slice(0, 4), per = U === 'Y' ? 1 : U === 'H' ? 2 : 4, s = Math.max(1, Math.ceil(40 / (cw * per))); s = s <= 1 ? 1 : s <= 2 ? 2 : s <= 5 ? 5 : 10; return y % s === 0 ? String(y) : null; }; }
  function perEnc(s0) { var x = s0 || st; return x.m0 != null ? x.m0 + '-' + x.m1 : x.y0 != null ? x.y0 + '01-' + x.y1 + '12' : 'p' + (x.range || 0); }
  function winIdx(ts) { // 고른 기간 → [첫 칸, 끝 칸]
    var n = ts.length, a = 0, b = n - 1;
    if (st.m0 != null) { a = ts.findIndex(function (t) { return t >= st.m0; }); b = -1; for (var j = n - 1; j >= 0; j--) if (ts[j] <= st.m1) { b = j; break; } if (a < 0) a = n; }
    else if (st.y0 != null) { a = ts.findIndex(function (t) { return +t.slice(0, 4) >= st.y0; }); b = -1; for (var i = n - 1; i >= 0; i--) if (+ts[i].slice(0, 4) <= st.y1) { b = i; break; } if (a < 0) a = n; }
    else if (st.range > 0) { if (Q && UU() !== 'M') return Q.urange(ts, UU(), 'M')(Q.upre(st.range, PRE_M, UU(), 'M')); a = Math.max(0, n - st.range); } // 묶은 단위: 그 단위 경계에 맞춤
    return [a, b];
  }
  function winLab(ts, w) { if (st.m0 != null && Q) return Q.pkSpan(st.m0, st.m1, 'M'); return st.y0 != null ? (st.y0 === st.y1 ? st.y0 + '년' : st.y0 + '~' + st.y1 + '년') : st.range ? '최근 ' + (st.range % 12 ? st.range + '개월' : st.range / 12 + '년') : '자료 전체 기간(' + ym(ts[w[0]]) + '~)'; }

  /* ── 읽기 문장 ─────────────────────────── */
  function cmpRank(t, key, code) { // 전국 시군구 가운데 순위(높은 순)
    var c = SUM.cmp[t]; if (!c) return null;
    var k = c.keys.indexOf(key); if (k < 0) return null;
    var it = Object.keys(c.rows).map(function (cd) { return { c: cd, v: c.rows[cd].l[k] }; }).filter(function (x) { return x.v != null && (key.charAt(0) === 'n' || x.v > 0); });
    var me = it.filter(function (x) { return x.c === code; })[0]; if (!me) return null;
    var d = key.charAt(0) === 'n' ? 0 : TY[t].ud; // 화면에 보이는 자릿수로 견주고, 같으면 같은 순위(공동 순위의 맨 앞)
    return { pos: 1 + it.filter(function (x) { return r(x.v, d) > r(me.v, d); }).length, of: it.length, v: me.v };
  }
  function fullYears(F, ta, tb) { // 고른 기간 안에서 열두 달이 모두 신고 기간을 넘긴 해
    var yDone = +F.done.slice(0, 4) - (F.done.slice(4) === '12' ? 0 : 1), ya = +ta.slice(0, 4), yb = Math.min(+tb.slice(0, 4), yDone);
    return (F.year || []).filter(function (y) { return y[3] != null && y[1] >= 5 && y[0] >= ya && y[0] <= yb; }); // 그해 ㎡당 값을 낸 거래(전월세는 전세) 5건 이상
  }
  function monthLines(F, t, ts, w, nm) {
    var L = [], ud = TY[t].ud, i = ts.indexOf(F.done), tn = TY[t].nm;
    if (i < 0) return L;
    var n = F.n[i], u = F.u[i], pm = i > 0 ? F.n[i - 1] : null, py = i >= 12 ? F.n[i - 12] : null;
    var s = ym(F.done) + ' ' + nm + ' ' + tn + ' 거래는 **' + fmt(n) + '건**';
    var parts = [];
    if (pm != null) parts.push(n === pm ? '전월(' + fmt(pm) + '건)과 같음' : '전월(' + fmt(pm) + '건)보다 ' + fmt(Math.abs(n - pm)) + '건 ' + (n > pm ? '증가' : '감소'));
    if (py) { var c1 = chgPct(n, py, '증가', '감소'); if (c1) parts.push(c1 === '같은 수준' ? J('1년 전(' + fmt(py) + '건)', '과', '와') + ' 같은 수준' : '1년 전(' + fmt(py) + '건) 대비 ' + c1); }
    L.push(parts.length ? RO(s) + ' ' + parts.join(', ') : s + '임');
    if (u != null) {
      var uy = i >= 12 ? F.u[i - 12] : null, s2 = '같은 달 ㎡당 중위 가격은 **' + fmt(u, ud) + '만 원**';
      var c2 = uy ? chgPct(u, uy, '상승', '하락') : null;
      L.push(c2 ? RO(s2) + ' 1년 전(' + fmt(uy, ud) + '만 원) 대비 ' + c2 : s2 + (F.p[i] != null ? ', 중위 거래금액은 ' + man(F.p[i]) : ''));
    }
    // 고른 기간(신고 기간이 끝난 달까지) 월 거래 최다·최소
    var b = Math.min(w[1], i), mx = -1, mn = Infinity, ix = -1, im = -1, cnt = 0, kx = 0, km = 0;
    for (var k = w[0]; k <= b; k++) { cnt++; if (F.n[k] > mx) { mx = F.n[k]; ix = k; } if (F.n[k] < mn) { mn = F.n[k]; im = k; } }
    for (k = w[0]; k <= b; k++) { if (F.n[k] === mx) kx++; if (F.n[k] === mn) km++; }
    var tie = function (k1, kk, v) { return kk === 1 ? ym(ts[k1]) + '(' + fmt(v) + '건)' : ym(ts[k1]) + ' 등 ' + kk + '개월(각 ' + fmt(v) + '건)'; }; // 같은 건수인 달이 여럿이면 첫 달과 달 수
    if (cnt >= 6 && mx > 0) L.push('고른 기간(' + ym(ts[w[0]]) + '~' + ym(ts[b]) + ') 월 거래가 가장 많았던 달은 ' + tie(ix, kx, mx) + (mn > 0 ? ', 가장 적었던 달은 ' + tie(im, km, mn) : ', 거래가 없었던 달은 ' + km + '개월'));
    // 연간 ㎡당 중위 가격: 고른 기간의 첫해와 마지막 완결 연도
    var yrs = fullYears(F, ts[w[0]], ts[b]);
    if (yrs.length >= 2) {
      var y0 = yrs[0], y1 = yrs[yrs.length - 1], best = yrs.slice().sort(function (a, c) { return c[3] - a[3]; })[0];
      L.push('연간 ㎡당 중위 가격은 ' + y0[0] + '년 ' + fmt(y0[3], ud) + '만 원에서 ' + y1[0] + '년 ' + fmt(y1[3], ud) + '만 원으로 ' + (r(pct(y1[3], y0[3]), 1) === 0 ? '같은 수준' : fmt(Math.abs(pct(y1[3], y0[3])), 1) + '% ' + (y1[3] > y0[3] ? '상승' : '하락')) + (r(best[3], ud) !== r(y1[3], ud) ? '(이 기간 최고 ' + best[0] + '년 ' + fmt(best[3], ud) + '만 원)' : '(이 기간 가장 높은 수준)'));
    }
    var c = SUM.cmp[t], ra = cmpRank(t, 'n', F.code), rb = cmpRank(t, 'u', F.code);
    if (c && ra && !ra.v) L.push('최근 12개월(' + ym(c.win[0]) + '~' + ym(c.win[1]) + ')에는 ' + nm + ' ' + tn + ' 거래가 없었음');
    else if (c && ra) L.push('최근 12개월(' + ym(c.win[0]) + '~' + ym(c.win[1]) + ') 거래 ' + fmt(ra.v) + '건은 전국 ' + ra.of + '개 시군구 가운데 ' + ra.pos + '위' + (rb ? ', ㎡당 중위 가격 ' + fmt(rb.v, ud) + '만 원은 ' + rb.pos + '위' : ''));
    return L;
  }

  /* ── 화면: 매매 ─────────────────────────── */
  function heroTrade(body, F, t, nm) {
    var ts = months(F), i = ts.indexOf(F.done), ud = TY[t].ud, c = SUM.cmp[t], row = c && c.rows[F.code];
    var prevIn = c && mi(c.prev[0]) >= mi(SUM.types[t].t0); // 앞 12개월이 받은 기간 안인지(받는 중이면 아닐 수 있음)
    var hero = el('section', 'ec-hero rt-hero');
    var ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', nm + ' · ' + ym(F.done) + ' 기준(신고 기간이 끝난 달)'));
    ht.appendChild(el('h3', null, nm + ' ' + TY[t].nm));
    var L = [];
    if (i >= 0) {
      L.push(ym(F.done) + ' 거래 ' + fmt(F.n[i]) + '건' + (F.u[i] != null ? ', ㎡당 중위 가격 ' + fmt(F.u[i], ud) + '만 원' : '') + (F.p[i] != null ? ', 중위 거래금액 ' + man(F.p[i]) : '') + '입니다.');
      if (row && row.l[0]) L.push('최근 12개월(' + ym(c.win[0]) + '~' + ym(c.win[1]) + ') 거래는 ' + fmt(row.l[0]) + '건' + (row.q[0] ? '으로 ' + than('그 앞 12개월(' + fmt(row.q[0]) + '건)', row.l[0], row.q[0], '많습니다', '적습니다', function (x) { return fmt(x) + '건'; }) : prevIn ? '입니다(그 앞 12개월에는 거래가 없었습니다).' : '입니다.'));
      if (row && row.l[2] != null && row.q[2]) L.push('같은 기간 ㎡당 중위 가격은 ' + fmt(row.l[2], ud) + '만 원으로 ' + than('그 앞 12개월(' + fmt(row.q[2], ud) + '만 원)', row.l[2], row.q[2], '높습니다', '낮습니다'));
    }
    var ul = el('ul', 'ec-sum'); L.forEach(function (x) { ul.appendChild(el('li', null, nb(x))); }); ht.appendChild(ul);
    hero.appendChild(ht);
    var grid = el('div', 'ec-kpis');
    function kpi(o) {
      var k = el('article', 'ec-kpi'), hd = el('div', 'ec-kpi-h'); hd.appendChild(el('span', 'ec-kpi-l', o.label)); hd.appendChild(el('span', 'ec-kpi-t', o.when)); k.appendChild(hd);
      var vv = el('p', 'ec-kpi-v'); vv.appendChild(document.createTextNode(o.value)); if (o.unit) vv.appendChild(el('small', null, o.unit)); k.appendChild(vv);
      var dl = el('p', 'ec-kpi-d ' + (o.dir > 0 ? 'up' : o.dir < 0 ? 'dn' : 'eq')); dl.appendChild(el('span', 'ec-arr', o.dir > 0 ? '▲' : o.dir < 0 ? '▼' : '■')); dl.appendChild(document.createTextNode(nb(o.delta).replace(/ · /g, '\u00a0·\u00a0'))); k.appendChild(dl);
      if (o.s) spark(k, o.s);
      grid.appendChild(k);
    }
    if (i >= 0) {
      var py = i >= 12 ? F.n[i - 12] : null, uy = i >= 12 ? F.u[i - 12] : null, pp = i >= 12 ? F.p[i - 12] : null, k0 = Math.max(0, i - 35);
      kpi({ label: '월 거래', when: ym(F.done), value: fmt(F.n[i]), unit: '건', dir: py == null ? 0 : F.n[i] - py, delta: py == null ? '1년 전 자료 없음' : '1년 전 ' + fmt(py) + '건' + (py ? ' · ' + sgp(pct(F.n[i], py), 1) + '%' : ''), s: F.n.slice(k0, i + 1) });
      kpi({ label: '㎡당 중위 가격', when: ym(F.done), value: fmt(F.u[i], ud), unit: '만 원', dir: uy == null || F.u[i] == null ? 0 : F.u[i] - uy, delta: uy == null || F.u[i] == null ? '1년 전 자료 없음' : '1년 전 ' + fmt(uy, ud) + '만 원 · ' + sgp(pct(F.u[i], uy), 1) + '%', s: F.u.slice(k0, i + 1) });
      var pv = F.p[i] == null ? null : man(F.p[i]).replace(/ 원$/, ''), pu = pv && /만$/.test(pv) ? '만 원' : '원'; // '3억 5,919' + '만 원'(좁은 화면에서도 한 줄)
      kpi({ label: '중위 거래금액', when: ym(F.done), value: pv == null ? '–' : pv.replace(/만$/, ''), unit: pv == null ? '' : pu, dir: pp == null || F.p[i] == null ? 0 : F.p[i] - pp, delta: pp == null || F.p[i] == null ? '1년 전 자료 없음' : '1년 전 ' + man(pp).replace(/ /g, '\u00a0'), s: F.p.slice(k0, i + 1) }); // 금액은 한 줄로
      if (row) kpi({ label: '최근 12개월 거래', when: ym(c.win[0]).slice(2) + '~' + ym(c.win[1]).slice(2), value: fmt(row.l[0]), unit: '건', dir: row.q[0] ? row.l[0] - row.q[0] : 0, delta: row.q[0] ? '앞 12개월 ' + fmt(row.q[0]) + '건 · ' + sgp(pct(row.l[0], row.q[0]), 1) + '%' : prevIn ? '앞 12개월 거래 없음' : '앞 12개월 자료 없음' });
    }
    hero.appendChild(grid);
    body.appendChild(hero);
    hero._read = L;
    return hero;
  }

  function monthlyCard(cards, F, t, nm, redraw) {
    var ts = months(F), w = winIdx(ts), ud = TY[t].ud, di = ts.indexOf(F.done);
    var c = card(cards, '월별 거래 건수와 ㎡당 중위 가격', '막대는 계약한 달의 거래 건수, 선은 그달 거래의 ㎡당 가격(거래금액 ÷ ' + AREA[t] + ')을 늘어놓은 가운데 값입니다. ' + ym(tOf(mi(F.done) + 1)) + ' 이후는 신고 기간(30일)이 끝나지 않아 연하게 표시했습니다.', true);
    legend(c, [['거래 건수', 'b', 'bar'], ['㎡당 중위 가격(오른쪽 눈금)', 'a'], ['신고 기간 중', '', 'pend']]);
    var a = Math.max(0, w[0]), b = w[1], U = UU();
    if (b < a) { c.appendChild(el('p', 'note ec-none', '고른 기간에는 자료가 없습니다. 이 자료는 ' + ym(ts[0]) + '부터 ' + ym(ts[ts.length - 1]) + '까지 있습니다.')); }
    else if (U !== 'M') { // 분기·반기·연: 거래 건수는 합계(신고 기간이 끝난 달까지), ㎡당 중위 가격은 연 단위만(그해 거래 전체의 가운데 값 — 달마다의 가운데 값은 묶을 수 없음)
      var UX = uCounts(c, ts, a, b, [{ name: '거래 건수', v: F.n, end: di }])[0], YV = {}; (F.year || []).forEach(function (y) { YV[String(y[0])] = y[3]; });
      chart(chartBox(c), { t: UX.A.t, lab: function (k) { var i = UX.A.t.indexOf(k); return i < 0 ? k : UX.A.lab[i]; }, tick: uTick(U), bars: [{ name: '거래', v: UX.A.v, cls: 'b' }],
        lines: U === 'Y' ? [{ name: '㎡당 중위(연간)', v: UX.A.t.map(function (k) { return YV[k] == null ? null : YV[k]; }), cls: 'a', d: ud, unit: '만 원' }] : [], bu: '건', aria: nm + ' ' + TY[t].nm + ' ' + Q.UN[U] + '별 거래 건수' });
      if (U !== 'Y') c.appendChild(el('p', 'note', '㎡당 중위 가격은 달마다 그달 거래로 낸 가운데 값이라 ' + Q.UN[U] + '로 묶지 않습니다. 연 단위를 고르면 그해 거래 전체의 가운데 값(연도별 표와 같음)을 함께 그립니다.'));
      c.__ua = [UX]; c.__uu = U;
    }
    else chart(chartBox(c), { t: ts.slice(a, b + 1), lab: ym, tick: mTick, bars: [{ name: '거래', v: F.n.slice(a, b + 1), cls: 'b' }], lines: [{ name: '㎡당 중위', v: F.u.slice(a, b + 1), cls: 'a', d: ud, unit: '만 원' }], bu: '건',
      pend: function (k) { return a + k > di; }, aria: nm + ' ' + TY[t].nm + ' 월별 거래 건수와 ㎡당 중위 가격' });
    var ML = monthLines(F, t, ts, [a, b], nm);
    read(c, c.__ua ? Q.uread(c.__ua, { span: Q.pkSpan(ts[a], ts[b], 'M') }).concat(ML.filter(function (x) { return /^(연간 |최근 12개월)/.test(x); })) : ML); // 묶은 단위: 묶은 건수로 읽고, 연간 가격·전국 순위 문장은 그대로
    var yr = (F.year || []).slice().reverse();
    tableView(c, ['연도', '거래(건)', '중위 거래금액(만 원)', '㎡당 중위(만 원)'], yr.map(function (y) { return [y[0] + '년' + (String(y[0]) === F.t1.slice(0, 4) && F.t1.slice(4) !== '12' ? '(' + (+F.t1.slice(4)) + '월까지)' : ''), fmt(y[1]), fmt(y[2]), fmt(y[3], ud)]; }));
    var dl = dlBar(c);
    csvBtn(dl, '월별 CSV', nm + '_' + TY[t].nm + '_월별', ['시군구', '계약 연월', '거래 건수', '중위 거래금액(만 원)', '㎡당 중위 가격(만 원)', '신고 기간 중'], function () {
      return ts.map(function (x, k) { return [nm, x.slice(0, 4) + '-' + x.slice(4), F.n[k], F.p[k], F.u[k] == null ? '' : r(F.u[k], 4), k > di ? '예' : '']; });
    });
    csvBtn(dl, '연도별 CSV', nm + '_' + TY[t].nm + '_연도별', ['시군구', '연도', '거래 건수', '중위 거래금액(만 원)', '㎡당 중위 가격(만 원)'], function () { return (F.year || []).map(function (y) { return [nm, y[0], y[1], y[2], y[3] == null ? '' : r(y[3], 4)]; }); });
    if (c.__ua && c.__uu !== 'Y') { var UC = Q.ucsv(c.__ua.map(function (x) { return { name: x.name, A: x.F, unit: x.unit }; }), c.__uu); csvBtn(dl, Q.UN[c.__uu] + '별 CSV', nm + '_' + TY[t].nm + '_' + Q.UN[c.__uu] + '별', UC.head, UC.rows); }
    src(c, t);
    return c;
  }

  function bandCard(cards, F, t, nm) {
    if (!F.band) return;
    var c = SUM.cmp[t], ud = TY[t].ud, labs = Object.keys(F.band), tot = 0, view = st.bandV === 'y' ? 'y' : 'l';
    labs.forEach(function (k) { tot += F.band[k].l[0] || 0; });
    var cc = card(cards, '전용면적별 ㎡당 중위 가격', view === 'l'
      ? '최근 12개월(' + ym(c.win[0]) + '~' + ym(c.win[1]) + ') 거래를 국토교통부 주택 규모 구간(전용면적, 초과~이하)으로 나눴습니다. 막대 옆 괄호는 거래 건수이고, 가장 많이 거래된 구간을 진하게 칠했습니다.'
      : '해마다 그해 거래를 전용면적 구간(초과~이하)으로 나눠 ㎡당 가격의 가운데 값을 냈습니다. 자료가 있는 가장 이른 해부터이고, 끝 해가 열두 달을 다 채우지 못했으면 점선으로 그렸습니다.', true);
    chips(cc, [['l', '최근 12개월 비교'], ['y', '연도별 흐름']], view, function (v) { st.bandV = v; var y = window.scrollY; show(cur); window.scrollTo(0, y); }, '보기');
    var L = [];
    if (view === 'l') {
      var rows = labs.filter(function (k) { return F.band[k].l[2] != null; }).map(function (k) { var b = F.band[k]; return { label: bandLab(k) + ' (' + fmt(b.l[0]) + '건)', v: b.l[2], hi: false, k: k, tip: [['거래', fmt(b.l[0]) + '건'], ['중위 거래금액', man(b.l[1])], ['앞 12개월 ㎡당', b.q[2] == null ? '–' : fmt(b.q[2], ud) + '만 원']] }; });
      var mx = rows.slice().sort(function (a, b) { return F.band[b.k].l[0] - F.band[a.k].l[0]; })[0]; if (mx) mx.hi = true;
      hbars(chartBox(cc), rows, { fmt: function (v) { return fmt(v, ud) + '만 원'; }, name: '㎡당 중위', aria: nm + ' 전용면적별 ㎡당 중위 가격' });
      if (mx && tot) { var bm = F.band[mx.k]; L.push('최근 12개월 거래가 가장 많은 구간은 **' + bandLab(mx.k) + '**(' + fmt(bm.l[0]) + '건, 전체 ' + fmt(tot) + '건의 ' + fmt(bm.l[0] / tot * 100, 1) + '%)'); }
      var srt = rows.filter(function (x) { return F.band[x.k].l[0] >= 10; }).sort(function (a, b) { return b.v - a.v; });
      if (srt.length >= 2) L.push(hiLo('거래 10건 이상인 구간', '㎡당 중위 가격', '구간', { name: bandLab(srt[0].k), v: srt[0].v }, { name: bandLab(srt[srt.length - 1].k), v: srt[srt.length - 1].v }, manU(ud)));
      if (mx) { var bq = F.band[mx.k]; if (bq.q[2]) L.push(bandLab(mx.k) + '의 ㎡당 중위 가격은 그 앞 12개월(' + fmt(bq.q[2], ud) + '만 원)보다 ' + (r(pct(bq.l[2], bq.q[2]), 1) === 0 ? '같은 수준' : fmt(Math.abs(pct(bq.l[2], bq.q[2])), 1) + '% ' + (bq.l[2] > bq.q[2] ? '상승' : '하락'))); }
      if (!L.length) L.push('최근 12개월(' + ym(c.win[0]) + '~' + ym(c.win[1]) + ') ' + nm + ' ' + TY[t].nm + ' 거래는 ' + fmt(tot) + '건');
      read(cc, L);
      tableView(cc, ['전용면적', '거래(건)', '비중(%)', '중위 거래금액', '㎡당 중위(만 원)', '앞 12개월 ㎡당', '변화(%)'], labs.map(function (k) { var b = F.band[k]; return [bandLab(k), fmt(b.l[0]), tot ? fmt(b.l[0] / tot * 100, 1) : '–', man(b.l[1]), fmt(b.l[2], ud), fmt(b.q[2], ud), sgp(pct(b.l[2], b.q[2]), 1)]; }));
    } else {
      var ts = months(F), w = winIdx(ts), ya = +ts[Math.max(0, w[0])].slice(0, 4), yb = +ts[Math.max(0, w[1])].slice(0, 4), ys = [];
      for (var y = ya; y <= yb; y++) ys.push(String(y));
      var by = {}; labs.forEach(function (k) { by[k] = {}; F.band[k].y.forEach(function (x) { by[k][x[0]] = x; }); });
      var lastY = F.t1.slice(0, 4), partial = F.t1.slice(4) !== '12';
      legend(cc, labs.map(function (k, i) { return [bandLab(k), 'g' + (i + 1)]; }));
      if (w[1] < w[0]) cc.appendChild(el('p', 'note', '고른 기간에는 자료가 없습니다.'));
      else chart(chartBox(cc), { t: ys, lab: function (yy) { return yy + '년' + (yy === lastY && partial ? '(' + (+F.t1.slice(4)) + '월까지)' : ''); }, tick: yTick, dots: true,
        lines: labs.map(function (k, i) { return { name: bandLab(k), v: ys.map(function (yy) { var x = by[k][yy]; return x && x[3] != null ? x[3] : null; }), cls: 'g' + (i + 1), d: ud, unit: '만 원' }; }),
        pend: function (k) { return ys[k] === lastY && partial; }, aria: nm + ' 전용면적 구간별 연도별 ㎡당 중위 가격' });
      var yDone = +F.done.slice(0, 4) - (F.done.slice(4) === '12' ? 0 : 1), y1 = Math.min(yb, yDone), y0 = Math.max(ya, +F.t0.slice(0, 4) + (F.t0.slice(4) === '01' ? 0 : 1));
      var ok = function (k, yy) { var x = by[k][yy]; return x && x[1] >= 10 && x[3] != null ? x : null; };
      var now = labs.filter(function (k) { return ok(k, y1); });
      if (now.length) L.push(y1 + '년 ㎡당 중위 가격은 ' + now.map(function (k) { return bandLab(k) + ' ' + fmt(by[k][y1][3], ud) + '만 원'; }).join(', ') + '(거래 10건 이상인 구간)');
      if (y1 > y0) {
        var both = labs.filter(function (k) { return ok(k, y0) && ok(k, y1); }).map(function (k) { return { k: k, p: pct(by[k][y1][3], by[k][y0][3]) }; }).sort(function (a, b) { return b.p - a.p; });
        if (both.length >= 2) L.push(y0 + '년 대비 ' + y1 + '년 ㎡당 중위 가격 변화가 가장 큰 구간은 ' + bandLab(both[0].k) + '(' + sgp(both[0].p, 1) + '%), 가장 작은 구간은 ' + bandLab(both[both.length - 1].k) + '(' + sgp(both[both.length - 1].p, 1) + '%)');
        else if (both.length === 1) L.push(bandLab(both[0].k) + '의 ㎡당 중위 가격은 ' + y0 + '년 ' + fmt(by[both[0].k][y0][3], ud) + '만 원에서 ' + y1 + '년 ' + fmt(by[both[0].k][y1][3], ud) + '만 원으로 ' + sgp(both[0].p, 1) + '%');
      }
      var cnt = labs.map(function (k) { var x = by[k][y1]; return { k: k, n: x ? x[1] : 0 }; }), sn = cnt.reduce(function (a, x) { return a + x.n; }, 0);
      if (sn) { cnt.sort(function (a, b) { return b.n - a.n; }); L.push(y1 + '년 거래 ' + fmt(sn) + '건 가운데 가장 많은 구간은 ' + bandLab(cnt[0].k) + '(' + fmt(cnt[0].n) + '건, ' + fmt(cnt[0].n / sn * 100, 1) + '%)'); }
      if (!L.length) L.push(nm + ' ' + TY[t].nm + ' 거래가 적어 구간별 연간 비교를 하지 않았습니다(구간별 해마다 10건 이상일 때 비교)');
      read(cc, L);
      tableView(cc, ['연도'].concat(labs.map(bandLab)), ys.slice().reverse().map(function (yy) { return [yy + '년' + (yy === lastY && partial ? '(' + (+F.t1.slice(4)) + '월까지)' : '')].concat(labs.map(function (k) { var x = by[k][yy]; return x && x[3] != null ? fmt(x[3], ud) + ' (' + fmt(x[1]) + '건)' : '–'; })); }));
    }
    csvBtn(dlBar(cc), 'CSV 내려받기', nm + '_' + TY[t].nm + '_전용면적별_연도별', ['시군구', '전용면적(㎡, 초과~이하)', '연도', '거래 건수', '중위 거래금액(만 원)', '㎡당 중위 가격(만 원)'], function () {
      var out = []; labs.forEach(function (k) { F.band[k].y.forEach(function (y) { out.push([nm, bandLab(k), y[0], y[1], y[2], y[3] == null ? '' : r(y[3], 4)]); }); out.push([nm, bandLab(k), '최근 12개월(' + c.win[0] + '~' + c.win[1] + ')', F.band[k].l[0], F.band[k].l[1], F.band[k].l[2] == null ? '' : r(F.band[k].l[2], 4)]); out.push([nm, bandLab(k), '앞 12개월(' + c.prev[0] + '~' + c.prev[1] + ')', F.band[k].q[0], F.band[k].q[1], F.band[k].q[2] == null ? '' : r(F.band[k].q[2], 4)]); }); return out;
    });
    src(cc, t);
  }

  function dongCard(cards, F, t, nm) {
    var names = Object.keys(F.dong || {}); if (!names.length) return;
    var rent = isRent(t), c = SUM.cmp[t], ud = TY[t].ud;
    var keyN = function (d) { return rent ? (d.l[0] || 0) + (d.l[3] || 0) : d.l[0] || 0; };
    names.sort(function (a, b) { return keyN(F.dong[b]) - keyN(F.dong[a]) || (a < b ? -1 : 1); });
    var pick = st.dong[F.code + t]; if (!F.dong[pick]) pick = names[0];
    var cc = card(cards, '법정동별 거래', '법정동(읍·면·동, 발표된 이름 그대로)을 고르면 연도별 거래와 ' + (rent ? '전세 ㎡당 중위 보증금' : '㎡당 중위 가격') + '이 나옵니다. 아래 표는 최근 12개월(' + ym(c.win[0]) + '~' + ym(c.win[1]) + ') 기준입니다.', true);
    var ctl = el('div', 'rt-ctl'), lab = el('label', 'rt-pick'); lab.appendChild(el('span', null, '법정동'));
    var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '법정동 고르기');
    names.forEach(function (k) { var o = el('option', null, k + ' (' + fmt(keyN(F.dong[k])) + '건)'); o.value = k; if (k === pick) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { st.dong[F.code + t] = sel.value; var y = window.scrollY; show(cur); window.scrollTo(0, y); });
    lab.appendChild(sel); ctl.appendChild(lab); cc.appendChild(ctl);
    var D = F.dong[pick], ys = D.y.map(function (y) { return String(y[0]); });
    legend(cc, rent ? [['전세', 'b', 'bar'], ['월세', 'a', 'bar'], ['전세 ㎡당 중위 보증금(오른쪽 눈금)', 'a']] : [['거래 건수', 'b', 'bar'], ['㎡당 중위 가격(오른쪽 눈금)', 'a']]);
    var lastY = F.t1.slice(0, 4), partial = F.t1.slice(4) !== '12';
    chart(chartBox(cc), { t: ys, lab: function (y) { return y + '년' + (y === lastY && partial ? '(' + (+F.t1.slice(4)) + '월까지)' : ''); }, tick: yTick, dots: true,
      bars: rent ? [{ name: '전세', v: D.y.map(function (y) { return y[1]; }), cls: 'b' }, { name: '월세', v: D.y.map(function (y) { return y[4]; }), cls: 'a' }] : [{ name: '거래', v: D.y.map(function (y) { return y[1]; }), cls: 'b' }],
      lines: [{ name: rent ? '전세 ㎡당' : '㎡당 중위', v: D.y.map(function (y) { return y[3]; }), cls: 'a', d: ud, unit: '만 원' }], bu: '건',
      pend: function (k) { return ys[k] === lastY && partial; }, aria: pick + ' 연도별 거래' });
    var L = [], top = names.slice(0, 3).filter(function (k) { return keyN(F.dong[k]) > 0; });
    var tot = names.reduce(function (a, k) { return a + keyN(F.dong[k]); }, 0);
    var nAct = names.filter(function (k) { return keyN(F.dong[k]) > 0; }).length, topN = top.reduce(function (a, k) { return a + keyN(F.dong[k]); }, 0), cw = function (k) { return k + '(' + fmt(keyN(F.dong[k])) + '건)'; };
    if (nAct === 1) L.push('최근 12개월 거래가 있었던 법정동은 ' + cw(top[0]) + ' 한 곳');
    else if (top.length) L.push('최근 12개월 거래가 많은 법정동은 ' + top.map(cw).join(', ') + ' 순' + (nAct > top.length && tot ? '이며, ' + ['', '', '두', '세'][top.length] + ' 곳이 ' + nm + ' 전체 ' + fmt(tot) + '건의 ' + fmt(topN / tot * 100, 1) + '%' : '(거래가 있었던 법정동은 이 ' + ['', '', '두', '세'][top.length] + ' 곳)'));
    var ui = rent ? 2 : 2, en = names.filter(function (k) { return (rent ? F.dong[k].l[0] : F.dong[k].l[0]) >= 10 && F.dong[k].l[ui] != null; }).sort(function (a, b) { return F.dong[b].l[ui] - F.dong[a].l[ui]; });
    if (en.length >= 2) L.push(hiLo((rent ? '전세' : '거래') + ' 10건 이상인 법정동', rent ? '전세 ㎡당 중위 보증금' : '㎡당 중위 가격', '곳', { name: en[0], v: F.dong[en[0]].l[ui] }, { name: en[en.length - 1], v: F.dong[en[en.length - 1]].l[ui] }, manU(ud)));
    var dl1 = D.l, dq = D.q;
    if (keyN(D) || (rent ? (dq[0] || 0) + (dq[3] || 0) : dq[0])) {
      var s = pick + ' 최근 12개월 ' + (rent ? '전세 ' + fmt(dl1[0]) + '건·월세 ' + fmt(dl1[3]) + '건' : '거래 ' + fmt(dl1[0]) + '건');
      var qn = rent ? (dq[0] || 0) + (dq[3] || 0) : dq[0] || 0, ln = keyN(D);
      if (qn) s += ', 그 앞 12개월(' + fmt(qn) + '건) 대비 ' + (ln === qn ? '같은 수준' : fmt(Math.abs(pct(ln, qn)), 1) + '% ' + (ln > qn ? '증가' : '감소'));
      if (dl1[ui] != null) s += ', ' + (rent ? '전세 ㎡당 중위 보증금 ' : '㎡당 중위 가격 ') + fmt(dl1[ui], ud) + '만 원';
      L.push(s);
    }
    var cntY = function (y) { return rent ? (y[1] || 0) + (y[4] || 0) : y[1] || 0; }, yb = D.y.filter(function (y) { return cntY(y) > 0; });
    if (!L.length && yb.length) { // 최근 2년 거래가 없는 작은 지역
      var best = yb.slice().sort(function (a, b) { return cntY(b) - cntY(a) || a[0] - b[0]; })[0], last = yb[yb.length - 1];
      L.push(pick + ' 거래가 가장 많았던 해는 ' + best[0] + '년(' + fmt(cntY(best)) + '건)이고, 마지막으로 거래가 있었던 해는 ' + last[0] + '년(' + fmt(cntY(last)) + '건)');
    }
    read(cc, L);
    var head = rent ? ['법정동', '전세(건)', '전세 중위 보증금(만 원)', '전세 ㎡당(만 원)', '월세(건)', '월세 중위(만 원)', '앞 12개월 전세 ㎡당'] : ['법정동', '거래(건)', '중위 거래금액', '㎡당 중위(만 원)', '앞 12개월 ㎡당', '변화(%)'];
    tableView(cc, head, names.map(function (k) {
      var d = F.dong[k];
      return { pin: k === pick, cells: rent ? [k, fmt(d.l[0]), fmt(d.l[1]), fmt(d.l[2], ud), fmt(d.l[3]), fmt(d.l[5]), fmt(d.q[2], ud)] : [k, fmt(d.l[0]), man(d.l[1]), fmt(d.l[2], ud), fmt(d.q[2], ud), sgp(pct(d.l[2], d.q[2]), 1)] };
    }));
    var dl = dlBar(cc);
    var yh = rent ? ['시군구', '법정동', '연도', '전세 건수', '전세 중위 보증금(만 원)', '전세 ㎡당 중위 보증금(만 원)', '월세 건수', '월세 중위 보증금(만 원)', '월세 중위 월세(만 원)'] : ['시군구', '법정동', '연도', '거래 건수', '중위 거래금액(만 원)', '㎡당 중위 가격(만 원)'];
    csvBtn(dl, '법정동 연도별 CSV', nm + '_' + TY[t].nm + '_법정동_연도별', yh, function () {
      var out = []; names.slice().sort().forEach(function (k) { var d = F.dong[k]; d.y.forEach(function (y) { out.push([nm, k].concat(y.map(function (v, j) { return v == null ? '' : j === 3 ? r(v, 4) : v; }))); }); out.push([nm, k, '최근 12개월(' + c.win[0] + '~' + c.win[1] + ')'].concat(d.l.map(function (v) { return v == null ? '' : v; }))); out.push([nm, k, '앞 12개월(' + c.prev[0] + '~' + c.prev[1] + ')'].concat(d.q.map(function (v) { return v == null ? '' : v; }))); }); return out;
    });
    csvBtn(dl, '법정동 월별 건수 CSV', nm + '_' + TY[t].nm + '_법정동_월별건수', ['시군구', '법정동', '계약 연월', '거래 건수'], function () {
      var ts = months(F), out = []; names.slice().sort().forEach(function (k) { (F.dong[k].m || []).forEach(function (x) { out.push([nm, k, ts[x[0]].slice(0, 4) + '-' + ts[x[0]].slice(4), x[1]]); }); }); return out;
    });
    src(cc, t);
  }

  function catCard(cards, F, t, nm) {
    if (!F.cat) return;
    var keys = Object.keys(F.cat); if (!keys.length) return;
    var k0 = st.cat[t]; if (!F.cat[k0]) k0 = keys[0];
    var C = F.cat[k0], c = SUM.cmp[t], ud = TY[t].ud, rent = isRent(t);
    var title = { land: '지목·용도지역별 ㎡당 중위 가격', nrg: '건물 용도·용도지역별 ㎡당 중위 가격', indu: '건물 용도·용도지역별 ㎡당 중위 가격', apt_silv: '분양권·입주권별 ㎡당 중위 가격' }[t] || (rent ? '주택 유형별 전세 ㎡당 중위 보증금' : '주택 유형별 ㎡당 중위 가격');
    var noun = k0 === 'own' ? '종류' : C.label, metric = rent ? '전세 ㎡당 중위 보증금' : '㎡당 중위 가격';
    var nShow = Object.keys(C.items).filter(function (k) { var l = C.items[k].l; return ((l[0] || 0) + (rent ? l[3] || 0 : 0)) > 0 && l[2] != null; }).length;
    var cc = card(cards, title, '최근 12개월(' + ym(c.win[0]) + '~' + ym(c.win[1]) + ') 거래를 ' + keys.map(function (k) { return F.cat[k].label; }).join('·') + '(발표된 분류 그대로)로 나눴습니다. 막대 옆 괄호는 거래 건수이고, 가장 많이 거래된 것을 진하게 칠했습니다. 막대는 ' + (rent ? '전세 ㎡당 보증금' : '㎡당 가격') + '이 높은 순' + (nShow > 16 ? '이며 위에서 16개까지 보여 줍니다(전체는 표와 CSV).' : '입니다.'), true);
    if (keys.length > 1) chips(cc, keys.map(function (k) { return [k, F.cat[k].label]; }), k0, function (v) { st.cat[t] = v; var y = window.scrollY; show(cur); window.scrollTo(0, y); }, '분류');
    var items = Object.keys(C.items), ui = 2;
    var cnt = function (k) { var l = C.items[k].l; return rent ? (l[0] || 0) + (l[3] || 0) : l[0] || 0; }, cntU = function (k) { return C.items[k].l[0] || 0; }; // cntU: ㎡당 값을 낸 거래(전월세는 전세)
    var rows = items.filter(function (k) { return cnt(k) > 0 && C.items[k].l[ui] != null; }).sort(function (a, b) { return C.items[b].l[ui] - C.items[a].l[ui]; }).slice(0, 16)
      .map(function (k) { var x = C.items[k]; return { label: catLab(k0, k) + ' (' + (rent ? '전세 ' : '') + fmt(cntU(k)) + '건)', v: x.l[ui], k: k, tip: [[rent ? '전세' : '거래', fmt(cntU(k)) + '건']].concat(rent ? [['월세', fmt(x.l[3] || 0) + '건']] : []).concat([[rent ? '전세 중위 보증금' : '중위 거래금액', man(x.l[1])]]) }; });
    var most = items.slice().sort(function (a, b) { return cnt(b) - cnt(a); })[0];
    rows.forEach(function (x) { x.hi = x.k === most; });
    hbars(chartBox(cc), rows, { fmt: manU(ud), name: metric, aria: nm + ' ' + C.label + '별 ' + metric });
    var L = [], tot = items.reduce(function (a, k) { return a + cnt(k); }, 0);
    if (most && tot) L.push('최근 12개월 ' + (rent ? '전월세 ' : '') + '거래가 가장 많은 ' + J(noun, '은', '는') + ' **' + catLab(k0, most) + '**(' + fmt(cnt(most)) + '건, 전체 ' + fmt(tot) + '건의 ' + fmt(cnt(most) / tot * 100, 1) + '%)');
    var en = items.filter(function (k) { return cntU(k) >= 10 && C.items[k].l[ui] != null; }).sort(function (a, b) { return C.items[b].l[ui] - C.items[a].l[ui]; });
    if (en.length >= 2) L.push(hiLo((rent ? '전세' : '거래') + ' 10건 이상인 ' + noun, metric, '것', { name: catLab(k0, en[0]), v: C.items[en[0]].l[ui] }, { name: catLab(k0, en[en.length - 1]), v: C.items[en[en.length - 1]].l[ui] }, manU(ud)));
    if (most && C.items[most].q[ui] && C.items[most].l[ui] != null) { var m1 = C.items[most]; L.push(catLab(k0, most) + '의 ' + J(metric, '은', '는') + ' ' + RO(fmt(m1.l[ui], ud) + '만 원') + ' ' + than('그 앞 12개월(' + fmt(m1.q[ui], ud) + '만 원)', m1.l[ui], m1.q[ui], '높음', '낮음').replace(/\.$/, '').replace(/같습니다$/, '같음').replace(/같은 수준입니다$/, '같은 수준')); }
    read(cc, L);
    tableView(cc, [C.label, '거래(건)', rent ? '전세 중위 보증금' : '중위 거래금액', (rent ? '전세 ' : '') + '㎡당 중위(만 원)', '앞 12개월 ㎡당', '변화(%)'], items.slice().sort(function (a, b) { return cnt(b) - cnt(a); }).map(function (k) { var x = C.items[k]; return [catLab(k0, k), fmt(cnt(k)), man(x.l[1]), fmt(x.l[ui], ud), fmt(x.q[ui], ud), sgp(pct(x.l[ui], x.q[ui]), 1)]; }));
    var hd = rent ? ['시군구', '분류', '이름', '연도', '전세 건수', '전세 중위 보증금(만 원)', '전세 ㎡당 중위 보증금(만 원)', '월세 건수', '월세 중위 보증금(만 원)', '월세 중위 월세(만 원)'] : ['시군구', '분류', '이름', '연도', '거래 건수', '중위 거래금액(만 원)', '㎡당 중위 가격(만 원)'];
    csvBtn(dlBar(cc), 'CSV 내려받기', nm + '_' + TY[t].nm + '_' + keys.map(function (k) { return F.cat[k].label; }).join('_') + '_연도별', hd, function () {
      var out = []; keys.forEach(function (kk) { var Cx = F.cat[kk]; Object.keys(Cx.items).forEach(function (k) { var x = Cx.items[k]; x.y.forEach(function (y) { out.push([nm, Cx.label, catLab(kk, k)].concat(y.map(function (v, j) { return v == null ? '' : j === 3 ? r(v, 4) : v; }))); }); out.push([nm, Cx.label, catLab(kk, k), '최근 12개월(' + c.win[0] + '~' + c.win[1] + ')'].concat(x.l.map(function (v) { return v == null ? '' : v; }))); }); }); return out;
    });
    src(cc, t);
  }

  /* 시군구·시도 비교: 고른 시도 안 시군구 / 시도별 / 전국 시군구 */
  function cmpCard(cards, t, code) {
    var c = SUM.cmp[t]; if (!c) return null;
    var rent = isRent(t), ud = TY[t].ud, sd = sidoOf(code), sdF = sidoFull(sd);
    var M = rent ? [['uj', '전세 ㎡당 중위 보증금', function (x) { return x.l[2]; }, function (v) { return fmt(v, ud) + '만 원'; }, 'price', ud, '만 원'],
      ['rw', '월세 중위 월세', function (x) { return x.l[5]; }, function (v) { return fmt(v) + '만 원'; }, 'price', 0, '만 원'],
      ['ws', '월세 비중', function (x) { var a = (x.l[0] || 0) + (x.l[3] || 0); return a ? x.l[3] / a * 100 : null; }, function (v) { return fmt(v, 1) + '%'; }, 'rate', 1, '%'],
      ['n', '전월세 거래 건수', function (x) { return (x.l[0] || 0) + (x.l[3] || 0); }, function (v) { return fmt(v) + '건'; }, 'amount', 0, '건'],
      ['uc', '전세 ㎡당 보증금 1년 변화', function (x) { return pct(x.l[2], x.q[2]); }, function (v) { return sgp(v, 1) + '%'; }, 'rate', 1, '%']]
      : [['u', '㎡당 중위 가격', function (x) { return x.l[2]; }, function (v) { return fmt(v, ud) + '만 원'; }, 'price', ud, '만 원'],
        ['uc', '㎡당 중위 가격 1년 변화', function (x) { return pct(x.l[2], x.q[2]); }, function (v) { return sgp(v, 1) + '%'; }, 'rate', 1, '%'],
        ['n', '거래 건수', function (x) { return x.l[0]; }, function (v) { return fmt(v) + '건'; }, 'amount', 0, '건'],
        ['nc', '거래 건수 1년 변화', function (x) { return pct(x.l[0], x.q[0]); }, function (v) { return sgp(v, 1) + '%'; }, 'rate', 1, '%'],
        ['p', '중위 거래금액', function (x) { return x.l[1]; }, function (v) { return man(v); }, 'price', 0, '만 원']];
    var mk = st.cmp[t] || M[0][0], m = M.filter(function (x) { return x[0] === mk; })[0] || M[0];
    var scope = st.scope === 'sido' || st.scope === 'nat' ? st.scope : 'sd';
    var nIn = SUM.sgg.filter(function (s) { return s.sido === sd; }).length;
    var title = scope === 'sido' ? '시도별 비교' : scope === 'nat' ? '전국 시군구 비교' : sdF + ' 시군구 비교';
    var cc = card(cards, title, '최근 12개월(' + ym(c.win[0]) + '~' + ym(c.win[1]) + ') 거래를 모아 낸 값입니다. 변화는 그 앞 12개월(' + ym(c.prev[0]) + '~' + ym(c.prev[1]) + ')과 비교했습니다. ' +
      (scope === 'sido' ? '고른 시도는 진하게, 점선은 전국입니다.' : scope === 'nat' ? '전국 시군구 가운데 위·아래 15곳과 고른 시군구를 보여 줍니다(전체는 표와 CSV). 점선은 전국입니다. 막대를 누르면 그 시군구로 바뀝니다.' : '고른 시군구는 진하게, 점선은 ' + sdF + ' 전체입니다. 막대를 누르면 그 시군구로 바뀝니다.'), true);
    chips(cc, [['sd', sd + ' 안 시군구'], ['sido', '시도별'], ['nat', '전국 시군구']], scope, function (v) { st.scope = v; var y = window.scrollY; show(cur); window.scrollTo(0, y); }, '비교 범위');
    chips(cc, M.map(function (x) { return [x[0], x[1]]; }), m[0], function (v) { st.cmp[t] = v; var y = window.scrollY; show(cur); window.scrollTo(0, y); }, '비교 지표');
    var few = { u: 0, p: 0, uc: 0, nc: 0, uj: 0, rw: 3 }[m[0]], cntOf = function (x) { return few == null || !x ? null : x.l[few] || 0; };
    var ok = function (v) { return v != null && isFinite(v) && (m[4] !== 'price' || v > 0); };
    var nat = c.ref && c.ref['전국'] ? m[2](c.ref['전국']) : null, sdv = c.ref && c.ref[sd] ? m[2](c.ref[sd]) : null;
    var nmOf = function (s) { return scope === 'sd' ? s.name : full(s.code); }; // 시도 안 비교는 시도 이름을 떼고
    var all = SUM.sgg.map(function (s) { var x = c.rows[s.code], v = x ? m[2](x) : null, k = cntOf(x); return { code: s.code, sido: s.sido, name: nmOf(s), label: nmOf(s) + (k != null && k < 10 ? ' (' + fmt(k) + '건)' : ''), k: k, v: v, hi: s.code === code, x: x, tip: k != null ? [[rent ? (few === 3 ? '월세' : '전세') : '거래', fmt(k) + '건']] : null }; })
      .filter(function (x) { return ok(x.v); }).sort(function (a, b) { return b.v - a.v || (a.code < b.code ? -1 : 1); });
    all.forEach(function (x) { x.on = function () { st.sgg = x.code; show(cur); var tp = $('.rt-bar-top'); if (tp) tp.scrollIntoView({ block: 'start' }); }; });
    var rows, refv, refName, L = [];
    if (scope === 'sido') {
      rows = sidoList().map(function (o) { var x = c.ref && c.ref[o.name], v = x ? m[2](x) : null; return { code: o.name, name: o.name, label: o.name, v: v, hi: o.name === sd, x: x }; }).filter(function (x) { return ok(x.v); }).sort(function (a, b) { return b.v - a.v; });
      rows.forEach(function (x) { x.on = function () { var f = SUM.sgg.filter(function (s) { return s.sido === x.name; })[0]; if (f) { st.sgg = f.code; st.scope = 'sido'; show(cur); } }; });
      refv = nat; refName = '전국';
    } else if (scope === 'nat') {
      var top = all.slice(0, 15), bot = all.length > 30 ? all.slice(-15) : all.slice(15);
      rows = top.concat(bot); if (!rows.some(function (x) { return x.code === code; })) { var me = all.filter(function (x) { return x.code === code; })[0]; if (me) rows.splice(15, 0, me); }
      rows = rows.filter(function (x, i, a) { return a.indexOf(x) === i; });
      refv = nat; refName = '전국';
    } else { rows = all.filter(function (x) { return x.sido === sd; }); refv = sdv; refName = sdF + ' 전체'; }
    hbars(chartBox(cc), rows, { fmt: m[3], name: m[1], ref: ok(refv) ? { v: refv, label: refName } : null, aria: title + ' ' + m[1] });
    if (window.GBR) {
      var pool = scope === 'sido' ? rows : scope === 'nat' ? all : rows, focus = scope === 'sido' ? sd : nmOf(sggOf(code));
      var its = pool.map(function (x) { return { name: x.name, v: m[5] != null ? r(x.v, m[5]) : x.v, f: x.name === focus }; }).sort(function (a, b) { return (b.f ? 1 : 0) - (a.f ? 1 : 0); });
      L = GBR.rank({ items: its, focus: focus, unit: m[6], d: m[5], kind: m[4] === 'rate' ? 'rate' : 'amount', what: '최근 12개월 ' + m[1], ref: ok(refv) ? { name: refName, v: r(refv, m[5]) } : null, n: 3 });
      if (scope === 'sd' && ok(nat) && ok(sdv)) L.push(sdF + ' 전체 ' + m[3](sdv) + ', 전국 ' + m[3](nat));
      if (!L.length && rows.length) L.push('최근 12개월 ' + m[1] + ': ' + rows.map(function (x) { return x.name + '(' + m[3](x.v) + ')'; }).join(', '));
      if (scope !== 'sido') {
        var sm = pool.filter(function (x) { return x.k != null && x.k < 10; }).sort(function (a, b) { return a.k - b.k || (a.code < b.code ? -1 : 1); }), smL = function (x) { return x.name + '(' + fmt(x.k) + '건)'; };
        if (sm.length) L.push('최근 12개월 ' + (rent ? (few === 3 ? '월세' : '전세') + ' 거래' : '거래') + '가 10건 미만인 곳은 ' + (sm.length > 6 ? sm.length + '곳으로, 적은 순으로 ' + sm.slice(0, 6).map(smL).join(', ') + ' 등' : sm.map(smL).join(', ')));
      }
      read(cc, L);
    }
    var head = rent ? [scope === 'sido' ? '시도' : '시군구', '전세(건)', '전세 ㎡당(만 원)', '앞 12개월 전세 ㎡당', '변화(%)', '월세(건)', '월세 중위(만 원)', '월세 비중(%)'] : [scope === 'sido' ? '시도' : '시군구', '거래(건)', '앞 12개월 거래', '중위 거래금액', '㎡당 중위(만 원)', '앞 12개월 ㎡당', '변화(%)'];
    function cells(lb, x) { if (rent) { var a = (x.l[0] || 0) + (x.l[3] || 0); return [lb, fmt(x.l[0]), fmt(x.l[2], ud), fmt(x.q[2], ud), sgp(pct(x.l[2], x.q[2]), 1), fmt(x.l[3]), fmt(x.l[5]), a ? fmt(x.l[3] / a * 100, 1) : '–']; } return [lb, fmt(x.l[0]), fmt(x.q[0]), man(x.l[1]), fmt(x.l[2], ud), fmt(x.q[2], ud), sgp(pct(x.l[2], x.q[2]), 1)]; }
    var trs;
    if (scope === 'sido') trs = sidoList().filter(function (o) { return c.ref && c.ref[o.name]; }).map(function (o) { return { pin: o.name === sd, cells: cells(o.name, c.ref[o.name]) }; });
    else trs = SUM.sgg.filter(function (s) { return c.rows[s.code] && (scope === 'nat' || s.sido === sd); }).map(function (s) { return { pin: s.code === code, cells: cells(nmOf(s), c.rows[s.code]) }; });
    if (scope === 'sd' && c.ref && c.ref[sd]) trs.push({ cells: cells(sdF + ' 전체', c.ref[sd]) });
    if (c.ref && c.ref['전국']) trs.push({ cells: cells('전국', c.ref['전국']) });
    tableView(cc, head, trs);
    var ch = rent ? ['시도', '시군구', '시군구 코드', '기간', '전세 건수', '전세 중위 보증금(만 원)', '전세 ㎡당 중위 보증금(만 원)', '월세 건수', '월세 중위 보증금(만 원)', '월세 중위 월세(만 원)'] : ['시도', '시군구', '시군구 코드', '기간', '거래 건수', '중위 거래금액(만 원)', '㎡당 중위 가격(만 원)'];
    csvBtn(dlBar(cc), 'CSV 내려받기(전국 시군구·시도)', '전국_시군구_' + TY[t].nm + '_최근12개월', ch, function () {
      var out = [], per = function (x) { return [['최근 12개월(' + c.win[0] + '~' + c.win[1] + ')', x.l], ['앞 12개월(' + c.prev[0] + '~' + c.prev[1] + ')', x.q]]; }, cv = function (v, j) { return v == null ? '' : (j === 2 ? r(v, 4) : v); };
      SUM.sgg.forEach(function (s) { var x = c.rows[s.code]; if (!x) return; per(x).forEach(function (p) { out.push([sidoFull(s.sido), s.name, s.code, p[0]].concat(p[1].map(cv))); }); });
      sidoList().concat([{ name: '전국', full: '전국' }]).forEach(function (o) { var x = c.ref && c.ref[o.name]; if (!x) return; per(x).forEach(function (p) { out.push([o.full || o.name, '전체', '', p[0]].concat(p[1].map(cv))); }); });
      return out;
    });
    src(cc, t, '시군구는 지금 행정구역 기준(바뀌기 전 코드로 신고된 거래도 지금 시군구로 모음)');
    cc._tbl = { head: head, widths: rent ? [2.2, 1, 1.2, 1.2, 1, 1, 1.1, 1] : [2.2, 1, 1.1, 1.6, 1.2, 1.2, 1], rows: trs.map(function (x) { return x.cells; }) };
    return { h: title + '(' + TY[t].nm + ', 최근 12개월)', head: head, widths: cc._tbl.widths, rows: cc._tbl.rows, src: srcLine(t).replace(/^자료:\s*/, '') };
  }

  /* 최근 거래 목록 */
  function recentCard(cards, F, t, nm) {
    var R = F.recent; if (!R || !R.rows) return;
    var rent = isRent(t), ts = months(F), m0 = ts[Math.max(0, ts.length - 3)];
    var cc = card(cards, '최근 거래 목록', ym(m0) + '~' + ym(F.t1) + ' 계약분 ' + fmt(R.rows.length) + '건(해제된 거래 제외, 계약일 늦은 순). 지번·단지명은 국토교통부가 공개한 그대로이고 거래 당사자 정보는 없습니다. 최근 달은 신고가 더 들어올 수 있습니다.', true);
    var bar = el('div', 'rt-ctl'), inp = el('input', 'rt-q'); inp.type = 'search'; inp.placeholder = rent ? '법정동·단지명으로 찾기' : '법정동·단지명·지번으로 찾기'; inp.setAttribute('aria-label', '최근 거래 찾기'); inp.value = st.q; inp.autocomplete = 'off';
    var cnt = el('span', 'rt-cnt'); bar.appendChild(inp); bar.appendChild(cnt); cc.appendChild(bar);
    var wrap = el('div', 'mini-wrap rt-tbl'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    var numC = R.cols.map(function (h) { return /\((㎡|만 원)\)$|^층$|건축년도/.test(h); });
    R.cols.forEach(function (h, i) { var e = el('th', numC[i] ? 'num' : null, h); e.scope = 'col'; tr.appendChild(e); }); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'); tb.appendChild(bd); wrap.appendChild(tb); cc.appendChild(wrap);
    var more = el('button', 'rt-more', '더 보기'); more.type = 'button'; cc.appendChild(more);
    var shown = st.more;
    function rows() { var q = st.q.replace(/\s+/g, ''); return !q ? R.rows : R.rows.filter(function (x) { return x.join(' ').replace(/\s+/g, '').indexOf(q) >= 0; }); }
    function fill() {
      var list = rows(); bd.textContent = '';
      list.slice(0, shown).forEach(function (x) { var rr = el('tr'); x.forEach(function (v, i) { rr.appendChild(el('td', numC[i] ? 'num' : null, numC[i] && /만 원/.test(R.cols[i]) && v !== '' ? fmt(+v) : v)); }); bd.appendChild(rr); });
      if (!list.length) { var e = el('tr'), td = el('td', null, '찾는 거래가 없습니다.'); td.colSpan = R.cols.length; e.appendChild(td); bd.appendChild(e); }
      cnt.textContent = (st.q ? '찾은 거래 ' + fmt(list.length) + '건' : '전체 ' + fmt(list.length) + '건') + (list.length > shown ? ' 가운데 ' + fmt(shown) + '건 표시' : '');
      more.hidden = list.length <= shown;
    }
    inp.addEventListener('input', function () { st.q = inp.value; shown = st.more; fill(); });
    more.addEventListener('click', function () { shown += 200; fill(); });
    fill();
    var L = [], iv = R.cols.indexOf(rent ? '보증금(만 원)' : '거래금액(만 원)');
    var byM = {}; R.rows.forEach(function (x) { var k = x[0].slice(0, 7); byM[k] = (byM[k] || 0) + 1; });
    if (!R.rows.length) L.push(ym(m0) + '~' + ym(F.t1) + ' 계약분으로 신고된 거래는 아직 없음(최근 달은 신고가 더 들어올 수 있음)');
    else L.push(ym(m0) + '~' + ym(F.t1) + ' 계약분 ' + fmt(R.rows.length) + '건: ' + Object.keys(byM).sort().map(function (k) { return (+k.slice(5)) + '월 ' + fmt(byM[k]) + '건'; }).join(', ') + '(최근 달은 신고 기간 중)');
    if (iv >= 0 && R.rows.length && !rent) {
      var best = R.rows.slice().sort(function (a, b) { return (+b[iv]) - (+a[iv]); })[0], id = R.cols.indexOf('법정동'), ia = R.cols.findIndex(function (h) { return /면적\(㎡\)$/.test(h); });
      L.push('가장 높은 거래금액은 ' + man(+best[iv]) + '(' + best[0].replace(/^(\d{4})-(\d{2})-(\d{2})$/, function (_, y, m, d) { return y + '년 ' + (+m) + '월 ' + (+d) + '일'; }) + ', ' + best[id] + (ia >= 0 && best[ia] ? ', ' + AREA[t] + ' ' + fa(best[ia]) + '㎡' : '') + ')');
    }
    read(cc, L, { title: '표 읽기' });
    csvBtn(dlBar(cc), '전체 CSV 내려받기', nm + '_' + TY[t].nm + '_최근거래_' + m0 + '_' + F.t1, R.cols.concat(['시군구']), function () { return R.rows.map(function (x) { return x.concat([nm]); }); });
    src(cc, t);
  }

  /* ── 화면: 전월세 ───────────────────────── */
  function heroRent(body, F, t, nm) {
    var ts = months(F), i = ts.indexOf(F.done), c = SUM.cmp[t], row = c && c.rows[F.code], ud = TY[t].ud;
    var hero = el('section', 'ec-hero rt-hero'), ht = el('div', 'ec-hero-t');
    ht.appendChild(el('p', 'ec-eyebrow', nm + ' · ' + ym(F.done) + ' 기준(신고 기간이 끝난 달)'));
    ht.appendChild(el('h3', null, nm + ' ' + TY[t].nm));
    var L = [];
    if (i >= 0) {
      var a = F.nj[i] + F.nw[i];
      L.push(ym(F.done) + ' 전세 ' + fmt(F.nj[i]) + '건, 월세 ' + fmt(F.nw[i]) + '건으로 월세 비중은 ' + (a ? fmt(F.nw[i] / a * 100, 1) + '%' : '–') + '입니다.');
      if (F.uj[i] != null) L.push('전세 ㎡당 중위 보증금은 ' + fmt(F.uj[i], ud) + '만 원' + (F.dj[i] != null ? ', 중위 보증금은 ' + man(F.dj[i]) : '') + '입니다.');
      if (F.rw[i] != null) L.push('월세 중위 월세는 ' + fmt(F.rw[i]) + '만 원(중위 보증금 ' + man(F.dw[i]) + ')입니다.');
      if (row) { var l12 = (row.l[0] || 0) + (row.l[3] || 0), q12 = (row.q[0] || 0) + (row.q[3] || 0); if (l12) L.push('최근 12개월(' + ym(c.win[0]) + '~' + ym(c.win[1]) + ') 전월세 거래는 ' + fmt(l12) + '건' + (q12 ? '으로 ' + than('그 앞 12개월(' + fmt(q12) + '건)', l12, q12, '많습니다', '적습니다', function (x) { return fmt(x) + '건'; }) : '입니다.')); }
    }
    var ul = el('ul', 'ec-sum'); L.forEach(function (x) { ul.appendChild(el('li', null, nb(x))); }); ht.appendChild(ul);
    hero.appendChild(ht);
    var grid = el('div', 'ec-kpis');
    function kpi(o) {
      var k = el('article', 'ec-kpi'), hd = el('div', 'ec-kpi-h'); hd.appendChild(el('span', 'ec-kpi-l', o.label)); hd.appendChild(el('span', 'ec-kpi-t', o.when)); k.appendChild(hd);
      var vv = el('p', 'ec-kpi-v'); vv.appendChild(document.createTextNode(o.value)); if (o.unit) vv.appendChild(el('small', null, o.unit)); k.appendChild(vv);
      var dl = el('p', 'ec-kpi-d ' + (o.dir > 0 ? 'up' : o.dir < 0 ? 'dn' : 'eq')); dl.appendChild(el('span', 'ec-arr', o.dir > 0 ? '▲' : o.dir < 0 ? '▼' : '■')); dl.appendChild(document.createTextNode(nb(o.delta).replace(/ · /g, '\u00a0·\u00a0'))); k.appendChild(dl);
      if (o.s) spark(k, o.s); grid.appendChild(k);
    }
    if (i >= 0) {
      var k0 = Math.max(0, i - 35), j12 = i >= 12 ? i - 12 : -1;
      var ws = function (k) { var a2 = F.nj[k] + F.nw[k]; return a2 ? F.nw[k] / a2 * 100 : null; }, wsv = [];
      for (var k = k0; k <= i; k++) wsv.push(ws(k));
      kpi({ label: '전세 거래', when: ym(F.done), value: fmt(F.nj[i]), unit: '건', dir: j12 < 0 ? 0 : F.nj[i] - F.nj[j12], delta: j12 < 0 ? '1년 전 자료 없음' : '1년 전 ' + fmt(F.nj[j12]) + '건' + (F.nj[j12] ? ' · ' + sgp(pct(F.nj[i], F.nj[j12]), 1) + '%' : ''), s: F.nj.slice(k0, i + 1) });
      kpi({ label: '월세 거래', when: ym(F.done), value: fmt(F.nw[i]), unit: '건', dir: j12 < 0 ? 0 : F.nw[i] - F.nw[j12], delta: j12 < 0 ? '1년 전 자료 없음' : '1년 전 ' + fmt(F.nw[j12]) + '건' + (F.nw[j12] ? ' · ' + sgp(pct(F.nw[i], F.nw[j12]), 1) + '%' : ''), s: F.nw.slice(k0, i + 1) });
      var w0 = ws(i), w1 = j12 < 0 ? null : ws(j12);
      kpi({ label: '월세 비중', when: ym(F.done), value: fmt(w0, 1), unit: '%', dir: w1 == null || w0 == null ? 0 : w0 - w1, delta: w1 == null ? '1년 전 자료 없음' : '1년 전 ' + fmt(w1, 1) + '% · ' + sgp(r(w0, 1) - r(w1, 1), 1) + '%p', s: wsv });
      kpi({ label: '전세 ㎡당 중위 보증금', when: ym(F.done), value: fmt(F.uj[i], ud), unit: '만 원', dir: j12 < 0 || F.uj[j12] == null || F.uj[i] == null ? 0 : F.uj[i] - F.uj[j12], delta: j12 < 0 || F.uj[j12] == null ? '1년 전 자료 없음' : '1년 전 ' + fmt(F.uj[j12], ud) + '만 원 · ' + sgp(pct(F.uj[i], F.uj[j12]), 1) + '%', s: F.uj.slice(k0, i + 1) });
    }
    hero.appendChild(grid); body.appendChild(hero); hero._read = L;
    return hero;
  }
  function rentCountCard(cards, F, t, nm) {
    var ts = months(F), w = winIdx(ts), di = ts.indexOf(F.done), a = Math.max(0, w[0]), b = w[1];
    var c = card(cards, '전세·월세 거래 건수와 월세 비중', '계약한 달 기준입니다. 2021년 6월 임대차 신고제 시행 전에는 확정일자를 받은 계약만 들어 있어 그 앞뒤 건수를 그대로 비교하기 어렵습니다. 월세에는 반전세(보증부 월세)가 포함됩니다.', true);
    legend(c, [['전세', 'b', 'bar'], ['월세', 'a', 'bar'], ['월세 비중(오른쪽 눈금)', 'k'], ['신고 기간 중', '', 'pend']]);
    var ws = ts.map(function (x, k) { var s = F.nj[k] + F.nw[k]; return s ? F.nw[k] / s * 100 : null; }), U = UU();
    if (b < a) c.appendChild(el('p', 'note', '고른 기간에는 자료가 없습니다.'));
    else if (U !== 'M') { // 분기·반기·연: 전세·월세 건수 합계, 월세 비중은 묶은 건수로 다시 계산
      var UR = uCounts(c, ts, a, b, [{ name: '전세 거래', v: F.nj, end: di }, { name: '월세 거래', v: F.nw, end: di }]), kj = UR[0].A, kw = UR[1].A, lab = {}; kj.t.forEach(function (k, i) { lab[k] = kj.lab[i]; });
      var vw = kj.t.map(function (k) { var i = kw.t.indexOf(k); return i < 0 ? 0 : kw.v[i]; });
      chart(chartBox(c), { t: kj.t, lab: function (k) { return lab[k] || k; }, tick: uTick(U), bars: [{ name: '전세', v: kj.v, cls: 'b' }, { name: '월세', v: vw, cls: 'a' }], lines: [{ name: '월세 비중', v: kj.t.map(function (k, i) { var s2 = kj.v[i] + vw[i]; return s2 ? vw[i] / s2 * 100 : null; }), cls: 'k', d: 1, unit: '%' }], bu: '건', aria: nm + ' ' + TY[t].nm + ' ' + Q.UN[U] + '별 전세·월세 거래' });
      c.__ua = UR; c.__uu = U;
    }
    else chart(chartBox(c), { t: ts.slice(a, b + 1), lab: ym, tick: mTick, bars: [{ name: '전세', v: F.nj.slice(a, b + 1), cls: 'b' }, { name: '월세', v: F.nw.slice(a, b + 1), cls: 'a' }], lines: [{ name: '월세 비중', v: ws.slice(a, b + 1), cls: 'k', d: 1, unit: '%' }], bu: '건', pend: function (k) { return a + k > di; }, aria: nm + ' 전세·월세 거래 건수' });
    var L = [];
    if (di >= 0) {
      var s = ym(F.done) + ' ' + nm + ' ' + TY[t].nm + ' 거래는 전세 **' + fmt(F.nj[di]) + '건**, 월세 **' + fmt(F.nw[di]) + '건**';
      var w0 = ws[di], w1 = di >= 12 ? ws[di - 12] : null;
      if (w0 != null) s += ', 월세 비중 ' + fmt(w0, 1) + '%' + (w1 != null ? '(1년 전 ' + fmt(w1, 1) + '%보다 ' + (r(w0, 1) === r(w1, 1) ? '변화 없음' : fmt(Math.abs(r(w0, 1) - r(w1, 1)), 1) + '%p ' + (w0 > w1 ? '높음' : '낮음')) + ')' : '');
      L.push(s);
      var e = Math.min(b, di), mx = -1, ix = -1, cn = 0, kx = 0;
      for (var k = a; k <= e; k++) { if (ws[k] == null) continue; cn++; if (r(ws[k], 1) > mx) { mx = r(ws[k], 1); ix = k; } }
      for (k = a; k <= e; k++) if (ws[k] != null && r(ws[k], 1) === mx) kx++;
      if (cn >= 6) L.push('고른 기간(' + ym(ts[a]) + '~' + ym(ts[e]) + ') 월세 비중이 가장 높았던 달은 ' + ym(ts[ix]) + (kx > 1 ? ' 등 ' + kx + '개월(각 ' + fmt(mx, 1) + '%)' : '(' + fmt(mx, 1) + '%)'));
      var rc = cmpRank(t, 'nw', F.code), cmp = SUM.cmp[t];
      if (rc && cmp) { var row = cmp.rows[F.code], tot = (row.l[0] || 0) + (row.l[3] || 0); L.push('최근 12개월(' + ym(cmp.win[0]) + '~' + ym(cmp.win[1]) + ') ' + (tot ? '전월세 ' + fmt(tot) + '건 가운데 월세는 ' + fmt(row.l[3]) + '건(' + fmt(row.l[3] / tot * 100, 1) + '%)' : '신고된 전월세 거래가 없습니다')); }
    }
    read(c, c.__ua ? Q.uread(c.__ua, { span: Q.pkSpan(ts[a], ts[b], 'M') }).concat(L.filter(function (x) { return /^최근 12개월/.test(x); })) : L); // 묶은 단위: 묶은 건수로 읽고, 최근 12개월 문장은 그대로
    var dl = dlBar(c);
    csvBtn(dl, '월별 CSV', nm + '_' + TY[t].nm + '_월별', ['시군구', '계약 연월', '전세 건수', '전세 중위 보증금(만 원)', '전세 ㎡당 중위 보증금(만 원)', '월세 건수', '월세 중위 보증금(만 원)', '월세 중위 월세(만 원)', '월세 비중(%)', '신고 기간 중'], function () {
      return ts.map(function (x, k) { return [nm, x.slice(0, 4) + '-' + x.slice(4), F.nj[k], F.dj[k], F.uj[k] == null ? '' : r(F.uj[k], 4), F.nw[k], F.dw[k], F.rw[k], ws[k] == null ? '' : r(ws[k], 2), k > di ? '예' : '']; });
    });
    csvBtn(dl, '연도별 CSV', nm + '_' + TY[t].nm + '_연도별', ['시군구', '연도', '전세 건수', '전세 중위 보증금(만 원)', '전세 ㎡당 중위 보증금(만 원)', '월세 건수', '월세 중위 보증금(만 원)', '월세 중위 월세(만 원)'], function () { return (F.year || []).map(function (y) { return [nm].concat(y.map(function (v, j) { return v == null ? '' : j === 3 ? r(v, 4) : v; })); }); });
    src(c, t);
  }
  function rentPriceCard(cards, F, t, nm) {
    var ts = months(F), w = winIdx(ts), di = ts.indexOf(F.done), a = Math.max(0, w[0]), b = w[1], ud = TY[t].ud;
    var c = card(cards, '전세 보증금과 월세', '전세 ㎡당 중위 보증금은 전세 계약의 보증금 ÷ ' + AREA[t] + ', 월세 중위 월세는 월세 계약의 월세를 늘어놓은 가운데 값입니다(만 원). 신고 기간이 끝나지 않은 달은 점선으로 그렸습니다.', true);
    if (UU() !== 'M') c.appendChild(el('p', 'note', '중위 보증금·월세는 달마다 그달 계약으로 낸 가운데 값이라 ' + Q.UN[UU()] + '로 묶지 않고 달별로 보여 줍니다. 해마다 그해 계약 전체의 가운데 값은 「전세·월세 거래 건수와 월세 비중」의 연도별 CSV에 있습니다.'));
    var g = el('div', 'ec-fx'); c.appendChild(g);
    function mini(title, v, d, cls) {
      var bx = el('div', 'ec-fx-i'), hd = el('div', 'ec-fx-h'); hd.appendChild(el('b', null, title));
      var lv = di >= 0 ? v[di] : null; hd.appendChild(el('span', 'ec-fx-v', lv == null ? '–' : fmt(lv, d) + '만 원')); bx.appendChild(hd);
      bx.appendChild(el('p', 'ec-fx-d', ym(F.done) + ' 기준'));
      var cb = el('div', 'chart'); bx.appendChild(cb); g.appendChild(bx);
      if (b >= a) chart(cb, { t: ts.slice(a, b + 1), lab: ym, tick: mTick, lines: [{ name: title, v: v.slice(a, b + 1), cls: cls, d: d, unit: '만 원' }], pend: function (k) { return a + k > di; }, h: 190, aria: nm + ' ' + title });
    }
    mini('전세 ㎡당 중위 보증금', F.uj, ud, 'b');
    mini('월세 중위 월세', F.rw, 0, 'a');
    var L = [];
    if (di >= 0) {
      var u = F.uj[di], uy = di >= 12 ? F.uj[di - 12] : null;
      if (u != null) L.push(ym(F.done) + ' ' + nm + ' ' + TY[t].nm.replace(/ 전월세$/, '') + ' 전세 ㎡당 중위 보증금은 **' + fmt(u, ud) + '만 원**' + (uy ? '으로 1년 전(' + fmt(uy, ud) + '만 원) 대비 ' + chgPct(u, uy, '상승', '하락') : ''));
      var m = F.rw[di], my = di >= 12 ? F.rw[di - 12] : null;
      if (m != null) L.push('같은 달 월세 중위 월세는 **' + fmt(m) + '만 원**' + (F.dw[di] != null ? '(중위 보증금 ' + man(F.dw[di]) + ')' : '') + (my != null ? ', 1년 전 ' + fmt(my) + '만 원' : ''));
      var yrs = fullYears(F, ts[a], ts[Math.min(b, di)]);
      if (yrs.length >= 2) { var y0 = yrs[0], y1 = yrs[yrs.length - 1]; L.push('연간 전세 ㎡당 중위 보증금은 ' + y0[0] + '년 ' + fmt(y0[3], ud) + '만 원에서 ' + y1[0] + '년 ' + fmt(y1[3], ud) + '만 원으로 ' + (r(pct(y1[3], y0[3]), 1) === 0 ? '같은 수준' : fmt(Math.abs(pct(y1[3], y0[3])), 1) + '% ' + (y1[3] > y0[3] ? '상승' : '하락'))); }
      var ru = cmpRank(t, 'uj', F.code); if (ru) L.push('최근 12개월 전세 ㎡당 중위 보증금 ' + fmt(ru.v, ud) + '만 원은 전국 ' + ru.of + '개 시군구 가운데 ' + ru.pos + '위');
    }
    if (!L.length && b >= a) { // 거래가 드문 지역: 고른 기간 안 마지막 값
      [[F.uj, '전세 ㎡당 중위 보증금', ud], [F.rw, '월세 중위 월세', 0]].forEach(function (x) {
        for (var k = Math.min(b, di < 0 ? b : di); k >= a; k--) if (x[0][k] != null) { L.push('고른 기간에 ' + x[1] + '이 있는 마지막 달은 ' + ym(ts[k]) + '(' + fmt(x[0][k], x[2]) + '만 원)'); return; }
      });
      if (!L.length) L.push('고른 기간(' + ym(ts[a]) + '~' + ym(ts[b]) + ')에는 ' + nm + ' ' + TY[t].nm + ' 거래가 없습니다');
    }
    read(c, L);
    csvBtn(dlBar(c), 'CSV 내려받기', nm + '_' + TY[t].nm + '_보증금_월세_월별', ['시군구', '계약 연월', '전세 중위 보증금(만 원)', '전세 ㎡당 중위 보증금(만 원)', '월세 중위 보증금(만 원)', '월세 중위 월세(만 원)', '신고 기간 중'], function () {
      return ts.map(function (x, k) { return [nm, x.slice(0, 4) + '-' + x.slice(4), F.dj[k], F.uj[k] == null ? '' : r(F.uj[k], 4), F.dw[k], F.rw[k], k > di ? '예' : '']; });
    });
    src(c, t);
  }

  /* ── 자료를 아직 못 받은 화면(첫 자료 준비 중) ───────────────── */
  var WILL = {
    apt: ['계약한 달 기준 월별 거래 건수와 ㎡당 중위 가격(2006년 1월부터 매달)', '전용면적 구간별(60㎡ 이하~135㎡ 초과) ㎡당 중위 가격과 연도별 흐름', '법정동별 거래, 시도 안 시군구·시도별·전국 시군구 비교(최근 12개월과 그 앞 12개월)', '최근 3개월 거래 목록(찾기·CSV)과 지도'],
    rent: ['계약한 달 기준 전세·월세 거래 건수와 월세 비중', '전세 ㎡당 중위 보증금과 월세 중위 월세의 흐름', '법정동별 거래, 시도 안 시군구·시도별·전국 시군구 비교(최근 12개월과 그 앞 12개월)', '최근 3개월 거래 목록(찾기·CSV)과 지도'],
    house: ['연립다세대·단독다가구 월별 거래 건수와 ㎡당 중위 가격', '주택 유형(연립·다세대, 단독·다가구)별 ㎡당 중위 가격', '법정동별 거래, 시도 안 시군구·시도별·전국 시군구 비교(최근 12개월과 그 앞 12개월)', '최근 3개월 거래 목록(찾기·CSV)과 지도'],
    land: ['계약한 달 기준 월별 거래 건수와 ㎡당 중위 가격(2006년 1월부터 매달)', '지목·용도지역별 ㎡당 중위 가격', '법정동별 거래, 시도 안 시군구·시도별·전국 시군구 비교(최근 12개월과 그 앞 12개월)', '최근 3개월 거래 목록(찾기·CSV)과 지도'],
    etc: ['오피스텔·상업업무용·공장창고 월별 거래 건수와 ㎡당 중위 가격', '오피스텔 전용면적 구간별, 상업업무용·공장창고 건물 용도·용도지역별 ㎡당 중위 가격', '법정동별 거래, 시도 안 시군구·시도별·전국 시군구 비교(최근 12개월과 그 앞 12개월)', '최근 3개월 거래 목록(찾기·CSV)과 지도']
  };
  var SINCE = { apt: '아파트 매매 2006년 1월, 분양권 전매 2007년 6월 29일 이후 계약분부터', rent: '2011년 1월 계약분부터(확정일자 자료, 2021년 6월부터는 임대차 신고 자료 포함)', house: '2006년 1월 계약분부터', land: '2006년 1월 계약분부터', etc: '2006년 1월 계약분부터' };
  function pending(body, tab, ts, why) {
    var box = el('section', 'ec-hero rt-pend'), ht = el('div', 'ec-hero-t'), tn = TABS.filter(function (x) { return x[0] === tab; })[0][1];
    ht.appendChild(el('p', 'ec-eyebrow', tn + ' · 국토교통부 실거래가 공개 자료'));
    ht.appendChild(el('h3', null, '첫 자료를 준비하고 있습니다'));
    ht.appendChild(el('p', 'ec-hero-p', why || '국토교통부 ' + ts.map(function (t) { return '「' + TY[t].ds + '」'; }).join(', ') + '를 공공데이터포털 오픈API로 받아 전국 시군구별로 정리합니다. 가장 최근 달부터 거꾸로 받아 첫 자료가 들어오면 이 자리에 아래 그래프와 표가 나타나고, 전체 기간을 다 받을 때까지 매일, 그 뒤로는 매주 월요일 새로 받습니다.'));
    var ul = el('ul', 'ec-sum'); WILL[tab].forEach(function (x) { ul.appendChild(el('li', null, x)); }); ht.appendChild(ul); box.appendChild(ht);
    var side = el('div', 'rt-pend-s'), rent = tab === 'rent';
    [['대상 지역', '전국 시군구(법정동 시군구 코드 기준, 구가 있는 시는 구별)'], ['기간', SINCE[tab]], ['기준', rent ? '계약일 기준' : '계약일 기준, 해제된 거래 제외'], ['갱신', '전체 기간을 받는 동안 매일, 그 뒤 매주 월요일']].forEach(function (x) {
      var d = el('div', 'rt-pend-i'); d.appendChild(el('span', null, x[0])); d.appendChild(el('b', null, x[1])); side.appendChild(d);
    });
    box.appendChild(side);
    body.appendChild(box);
  }

  /* ── 틀 ─────────────────────────────────── */
  function show(param) {
    root = root || $('#realty-root'); if (!root) return;
    var raw = param || '';
    param = raw.split('/')[0];
    KIT.raw = raw;
    if (TABS.map(function (x) { return x[0]; }).indexOf(param) < 0) param = 'apt';
    cur = param;
    var tabName = TABS.filter(function (x) { return x[0] === param; })[0][1], tt = $('#realty-title'); if (tt) tt.textContent = tabName;
    document.title = tabName + ' · 부동산 실거래 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
    if (param === 'auction') { // 공매(온비드): assets/auction.js
      root.removeAttribute('data-type'); root.removeAttribute('data-sgg');
      root.textContent = ''; root.appendChild(tabsNav(param)); var ab = el('div', 'ec-body'); root.appendChild(ab);
      if (window.GBA) GBA.show(ab, KIT); else ab.appendChild(el('p', 'note', '공매 자료를 불러오는 중입니다.')); // auction.js 가 늦게 읽히면 그쪽에서 다시 그림
      return;
    }
    if (param === 'invest') { // 재테크 점검(7개 관점 신호·근거 숫자): assets/invest.js
      root.removeAttribute('data-type'); root.removeAttribute('data-sgg');
      root.textContent = ''; root.appendChild(tabsNav(param)); var ib = el('div', 'ec-body'); root.appendChild(ib);
      if (window.GBIV) GBIV.show(ib, KIT); else ib.appendChild(el('p', 'note iv-pend', '재테크 점검을 불러오는 중입니다.')); // invest.js 가 늦게 읽히면 그쪽에서 다시 그림
      return;
    }
    if (param === 'bunyang') { // 분양·임대 공고(청약홈·LH): assets/bunyang.js
      root.removeAttribute('data-type'); root.removeAttribute('data-sgg');
      root.textContent = ''; root.appendChild(tabsNav(param)); var bb = el('div', 'ec-body'); root.appendChild(bb);
      if (window.GBB) GBB.show(bb, KIT); else bb.appendChild(el('p', 'note', '분양·임대 공고를 불러오는 중입니다.')); // bunyang.js 가 늦게 읽히면 그쪽에서 다시 그림
      return;
    }
    if (!SUM) {
      load().then(function () { if (cur === param) show(raw); }, function () {
        root.textContent = ''; root.appendChild(tabsNav(param)); var body = el('div', 'ec-body'); root.appendChild(body);
        pending(body, param, SUBS[param].map(function (x) { return x[0]; }));
      });
      return;
    }
    var subs = SUBS[param], t = st.sub[param];
    if (!subs.some(function (x) { return x[0] === t; })) t = subs[0][0];
    if (!has(t)) { var ok = subs.filter(function (x) { return has(x[0]); })[0]; if (ok && !st.sub['_' + param]) t = ok[0]; }
    st.sub[param] = t;
    var miss = '', hq0 = Q ? Q.hq(raw) : {};
    if (Q) { // 주소의 s=(시군구)·r=(시도), 없으면 마지막으로 고른 시도
      var hq = Q.hq(raw), g = Q.reg.get(), wantSd = hq.r ? Q.short(hq.r) : (g && g !== '00' ? Q.short(g) : '');
      if (/^[MQHY]$/.test(hq.u || '')) st.u = hq.u === 'M' ? '' : hq.u; else if (!st.uInit && /^[QHY]$/.test(Q.u0())) st.u = Q.u0(); // 주소의 단위
      st.uInit = 1;
      if (hq.s && sggOf(hq.s)) st.sgg = hq.s;
      else if (wantSd && wantSd !== sidoOf(st.sgg)) {
        var f0 = SUM.sgg.filter(function (x) { return x.sido === wantSd; })[0];
        if (f0) st.sgg = f0.code; else miss = Q.full(wantSd) + ' 실거래 자료는 아직 받지 못했습니다. 지금 볼 수 있는 시도: ' + sidoList().map(function (o) { return o.full || o.name; }).join('·');
      }
    }
    var code = sggOf(st.sgg) ? st.sgg : '47113'; st.sgg = code;
    if (Q && hq0.p) { var pq = /^p(\d+)$/.exec(hq0.p), pab = hq0.p.split('-'); st.y0 = st.y1 = null; if (pq) { st.range = +pq[1]; st.m0 = st.m1 = null; } else if (/^\d{6}$/.test(pab[0]) && /^\d{6}$/.test(pab[1] || '')) { st.m0 = pab[0]; st.m1 = pab[1]; } } // 주소의 기간
    if (Q && !miss) { Q.reg.set(sidoOf(code)); Q.hset('realty/' + param, { r: Q.code(sidoOf(code)) || sidoOf(code), s: code, p: perEnc() === 'p0' ? '' : perEnc() }); }
    var nm = full(code);
    root.setAttribute('data-type', t); root.setAttribute('data-sgg', code); // 해설 자동 검증(tools/check/verify_readings.py)이 읽음
    root.textContent = '';
    root.appendChild(tabsNav(param));
    var body = el('div', 'ec-body'); root.appendChild(body);
    // 지역·유형 고르기
    var tb = el('div', 'ec-bar-top rt-bar-top'), sd0 = sidoOf(code);
    var lab0 = el('label', 'rt-pick'); lab0.appendChild(el('span', 'ec-bar-l', '시도'));
    var sel0 = el('select', 'ec-sel'); sel0.setAttribute('aria-label', '시도 고르기');
    sidoList().forEach(function (o) { var op = el('option', null, o.full || o.name); op.value = o.name; if (o.name === sd0) op.selected = true; sel0.appendChild(op); });
    var rtGo = function () { var c = sel.value; if (!c) return; st.sgg = c; st.q = ''; if (Q) Q.reg.set(sidoOf(c)); show(cur); }; // 고른 시도·시군구는 「조회」를 누를 때 반영
    sel0.addEventListener('change', function () { // 시도를 바꾸면 시군구 목록만 그 시도로 바꿔 둔다
      sel.textContent = ''; SUM.sgg.filter(function (s) { return s.sido === sel0.value; }).forEach(function (s) { var o = el('option', null, s.name); o.value = s.code; sel.appendChild(o); });
      if (Q && Q.later) Q.later(sel0, rtGo, true); else rtGo();
    });
    lab0.appendChild(sel0); tb.appendChild(lab0);
    var lab = el('label', 'rt-pick'); lab.appendChild(el('span', 'ec-bar-l', '시군구'));
    var sel = el('select', 'ec-sel'); sel.setAttribute('aria-label', '시군구 고르기');
    SUM.sgg.filter(function (s) { return s.sido === sd0; }).forEach(function (s) { var o = el('option', null, s.name); o.value = s.code; if (s.code === code) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { if (Q && Q.later) Q.later(sel, rtGo, true); else rtGo(); });
    lab.appendChild(sel); tb.appendChild(lab);
    if (subs.length > 1) chips(tb, subs.map(function (x) { return [x[0], x[1]]; }), t, function (v) { st.sub[param] = v; st.sub['_' + param] = 1; show(cur); }, '유형');
    var mapA = el('a', 'rt-map', '지도에서 보기'); mapA.href = 'land/#' + t + '/' + code; mapA.title = full(code) + ' ' + TY[t].nm + ' 거래를 지도에서 봅니다'; tb.appendChild(mapA);
    if (Q && Q.path) { // 지역 경로 줄(assets/site.js GBQ.path): 전국 › 5극3특 권역 › 시도 › 시군구 — 실거래는 시군구 단위 화면
      var sdc = function (n) { return n === '전남광주' ? '19' : Q.code(n); };
      Q.path(body, { grpLink: false, at: 'sg', sd: sdc(sd0), sg: { code: code, name: (sggOf(code) || {}).name || code }, has: { all: false, grp: false, sd: false, sg: true },
        sds: sidoList().map(function (o) { return sdc(o.name); }).filter(Boolean),
        kids: function (c) { var n = c === '19' ? '전남광주' : Q.short(c); return SUM.sgg.filter(function (x) { return x.sido === n; }).map(function (x) { return [x.code, x.name]; }); },
        go: function (lv, c) { if (lv !== 'sg') return; st.sgg = c; st.q = ''; Q.reg.set(sidoOf(c)); show(cur); },
        depth: '공표 깊이: 거래 한 건 단위(이 화면은 시군구별로 모음 · 단지·필지는 지도에서)' });
    }
    var cond = el('div', 'ec-cond rt-cond'); cond.appendChild(tb); body.appendChild(cond);
    if (miss) { var mn = el('p', 'qc-n rt-miss'); mn.appendChild(el('span', null, miss)); cond.appendChild(mn); }
    PROW = el('div', 'ec-bar-top rt-per'); PROW.hidden = true; cond.appendChild(PROW);
    if (Q) Q.bar(tb, { key: qKey(), before: mapA, apply: function () { Q.reg.set(sidoOf(st.sgg)); var y = window.scrollY; show(cur); window.scrollTo(0, y); },
      describe: function () { return Q.lab(sggLab(st.sgg), TY[st.sub[cur]] ? TY[st.sub[cur]].nm : '', CUR && CUR.ts ? winLab(CUR.ts, winIdx(CUR.ts)) : ''); } });
    if (!has(t)) { pending(body, param, [t], failNote(t)); return; }
    body.appendChild(coverage(t, code));
    var holder = el('div', 'ec-body'); body.appendChild(holder);
    holder.appendChild(el('p', 'note', nm + ' 자료를 불러오는 중입니다.'));
    var want = cur + '|' + code + '|' + t, ovs = Q ? Q.ov(qKey()) : {}, more = [];
    Object.keys(ovs).forEach(function (k) { var c = ovs[k].s; if (c && c !== code && sggOf(c) && more.indexOf(c) < 0) more.push(c); }); // 카드에서 따로 고른 시군구 자료도 함께
    Promise.all([file(code, t)].concat(more.map(function (c) { return file(c, t).catch(function () { return null; }); }))).then(function (all) {
      var F = all[0];
      if (cur + '|' + st.sgg + '|' + st.sub[cur] !== want) return;
      holder.textContent = '';
      draw(holder, F, t, nm, code);
      if (Q) Q.ghost(qKey(), holder, function (g) { var c2 = st.sgg, F2 = GOT[c2 + '/' + t]; if (F2) draw(g, F2, t, full(c2), c2); },
        function (v) { var sv = { sgg: st.sgg, y0: st.y0, y1: st.y1, m0: st.m0, m1: st.m1, range: st.range, u: st.u }; SCRQ = sv; if (v.s && sggOf(v.s)) st.sgg = v.s; if (v.u != null) st.u = v.u === 'M' ? '' : v.u;
          if (v.per) { var pm = /^p(\d+)$/.exec(v.per); st.y0 = st.y1 = null; if (pm) { st.range = +pm[1]; st.m0 = st.m1 = null; } else { var ab = v.per.split('-'); st.m0 = ab[0]; st.m1 = ab[1]; } }
          return function () { st.sgg = sv.sgg; st.y0 = sv.y0; st.y1 = sv.y1; st.m0 = sv.m0; st.m1 = sv.m1; st.range = sv.range; st.u = sv.u; SCRQ = null; }; });
    }, function () { holder.textContent = ''; holder.appendChild(el('p', 'note', nm + ' 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')); });
  }
  function failNote(t) {
    var lg = SUM.types[t] || {};
    return '국토교통부 「' + TY[t].ds + '」는 아직 받지 못했습니다. 공공데이터포털 오픈API로 받아 전국 시군구별로 정리하면 이 자리에 아래 그래프와 표가 나타나고, 전체 기간을 다 받을 때까지 매일, 그 뒤로는 매주 월요일 새로 받습니다.' + (lg.asof ? ' (마지막 확인 ' + lg.asof + ')' : '');
  }
  function tabsNav(param) {
    var tabs = el('nav', 'ec-tabs'); tabs.setAttribute('aria-label', '부동산 실거래 화면');
    var rq = Q && SUM && sggOf(st.sgg) ? '/r=' + encodeURIComponent(Q.code(sidoOf(st.sgg)) || sidoOf(st.sgg)) + (param === 'auction' || param === 'bunyang' ? '' : '/s=' + st.sgg) : '';
    TABS.forEach(function (x) { var a = el('a', 'ec-tab', x[1]); a.href = '#realty/' + x[0] + (x[0] === 'auction' || x[0] === 'bunyang' ? (rq ? rq.split('/s=')[0] : '') : rq); if (x[0] === param) a.setAttribute('aria-current', 'page'); tabs.appendChild(a); });
    return tabs;
  }
  function coverage(t, code) {
    var m = SUM.types[t], p = el('p', 'rt-cov');
    var ex = [m.cancel ? '해제 ' + fmt(m.cancel) + '건' : '', m.share ? '지분 거래 ' + fmt(m.share) + '건' : '', m.bad ? (isRent(t) ? '보증금·월세가 없는 ' : '거래금액이 없는 ') + fmt(m.bad) + '건' : ''].filter(Boolean);
    var parts = ['자료 범위 ' + ym(m.t0) + '~' + ym(m.t1) + ' 계약분', '전국 ' + fmt(nSgg()) + '개 시군구', '집계 ' + fmt(m.used) + '건' + (ex.length ? '(원자료 ' + fmt(m.rows) + '건에서 ' + ex.join('·') + ' 제외)' : ''), (m.asof ? m.asof.replace(/^(\d{4})-(\d{2})-(\d{2})$/, function (_, y, mo, d) { return y + '년 ' + (+mo) + '월 ' + (+d) + '일'; }) + ' 받음' : ''), (m.got && m.got.all && m.got.done < m.got.all ? '다 받을 때까지 매일 갱신' : '매주 월요일 갱신')];
    p.appendChild(el('b', null, TY[t].nm)); p.appendChild(document.createTextNode(' · ' + parts.filter(Boolean).join(' · ')));
    var g = m.got;
    // 2026년 7월 행정구역 개편: 개편 전 거래도 법정동에 따라 지금 시군구 코드로 모은다(scripts/build_rtms.py, data/rtms/sgg_codes.json의 old→to)
    var kc = String(code || '');
    if (/^(28125|28155|28275|28290)$/.test(kc)) p.appendChild(el('span', 'rt-cov-n', '행정구역 개편: 2026년 7월 인천 중구·동구·서구가 제물포구·영종구·서해구·검단구로 바뀌어, 개편 전 거래도 법정동에 따라 지금 구로 나눠 모았습니다.'));
    else if (/^12/.test(kc)) p.appendChild(el('span', 'rt-cov-n', '행정구역 개편: 2026년 7월 광주광역시와 전라남도가 전남광주통합특별시로 합쳐져, 개편 전 거래도 지금 시군구 코드로 모아 보여 줍니다.'));
    if (g && g.all && g.done < g.all) p.appendChild(el('span', 'rt-cov-w', '아직 받는 중: ' + ym(g.first) + '부터 ' + ym(g.last) + '까지 전국 시군구의 달별 자료 ' + fmt(g.all) + '개 가운데 ' + fmt(g.done) + '개(' + fmt(g.done / g.all * 100, 1) + '%)를 받았습니다. 가장 최근 달부터 거꾸로 받아 나머지는 받는 대로 채웁니다.'));
    return p;
  }
  function draw(holder, F, t, nm, code) {
    var ts = months(F), yy = [+ts[0].slice(0, 4), +ts[ts.length - 1].slice(0, 4)], ghosting = Q && Q.ghosting();
    CUR = { ts: ts, t: t };
    var rent = isRent(t), hero = rent ? heroRent(holder, F, t, nm) : heroTrade(holder, F, t, nm);
    var pb = !ghosting && PROW && PROW.isConnected ? PROW : el('div', 'ec-bar-top');
    pb.textContent = ''; pb.hidden = false; pb.appendChild(el('span', 'ec-bar-l', '그래프 기간')); if (pb !== PROW) holder.appendChild(pb);
    var cards = el('div', 'chart-grid ec-grid'); holder.appendChild(cards);
    function redraw() { var y = window.scrollY; show(cur); window.scrollTo(0, y); }
    rangeBar(pb, redraw, yy, ts);
    HOOK = rqcard;
    try {
    if (rent) { rentCountCard(cards, F, t, nm); rentPriceCard(cards, F, t, nm); }
    else { monthlyCard(cards, F, t, nm, redraw); bandCard(cards, F, t, nm); }
    catCard(cards, F, t, nm);
    dongCard(cards, F, t, nm);
    var cmpT = cmpCard(cards, t, code);
    recentCard(cards, F, t, nm);
    } finally { HOOK = null; }
    if (window.GBX && GBX.reportButton) GBX.reportButton(holder, '이 화면을 보고서로 저장(한글, 그래프·해설 포함)', function () {
      return GBX.pageReport({ title: nm + ' ' + TY[t].nm + ' 실거래 동향(' + ym(F.done) + ' 기준)', sub: '국토교통부 실거래가 공개 자료(계약일 기준), 그래프 기간 ' + winLab(ts, winIdx(ts)), root: cards,
        lead: [{ h: nm + ' ' + TY[t].nm + ' 요약', lines: hero._read || [], src: srcLine(t).replace(/^자료:\s*/, '') }],
        tables: cmpT ? [cmpT] : [], figH: '그래프와 해설', notes: ['계약한 달 기준이며, 신고 기한(계약일부터 30일)이 지나지 않은 ' + ym(tOf(mi(F.done) + 1)) + ' 이후 계약분은 해설에서 뺐습니다.', '중위값은 기간 안 거래 하나하나의 값을 늘어놓은 가운데 값입니다.'] });
    });
  }
  var rt = null, lastW = 0;
  window.addEventListener('resize', function () {
    if (!root || root.closest('.view').hidden) return;
    var w = root.clientWidth; if (Math.abs(w - lastW) < 40) return; lastW = w;
    clearTimeout(rt); rt = setTimeout(function () { var y = window.scrollY; show(cur); window.scrollTo(0, y); }, 200);
  });
  // 공매 화면(assets/auction.js)이 같은 그림·표·단추 도구를 쓴다
  var KIT = { fmt: fmt, r: r, ym: ym, mi: mi, tOf: tOf, man: man, pct: pct, sgp: sgp, J: J, RO: RO, nb: nb, chart: chart, hbars: hbars, spark: spark, card: card, chartBox: chartBox,
    legend: legend, chips: chips, csvBtn: csvBtn, dlBar: dlBar, tableView: tableView, read: read, mTick: mTick, yTick: yTick, redraw: function () { var y = window.scrollY; show(cur); window.scrollTo(0, y); } };
  window.GBT = { show: show, kit: KIT };
  // site.js가 먼저 화면을 띄운 경우
  var h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; }
  if (h === 'realty' || h.indexOf('realty/') === 0) show(h.slice(7)); // 탭과 주소 조건(r=·s=)까지
})();
