/* 데이터 탐색기(#explorer): 사이트가 공개하는 시계열·지역 통계(data/explorer/catalog.json)를 찾아
   최대 5개 계열을 골라 기간·단위·값 변환·보기(선·막대·표·17개 시도 지도)를 정해 직접 그린다.
   - 자료는 목록에 적힌 원 파일을 그대로 읽고(read), 분기·반기·연으로 묶을 때는 계열마다 적힌 방법(rule)을 쓴다(assets/site.js GBQ.agg).
   - 시점은 날짜로 맞추고 빈 시점은 채우지 않는다(선이 끊김). 일부 달만 있는 기간은 묶은 단위에서 뺀다.
   - 그래프 읽기는 그린 값으로만 적는다(크기·방향·순위, 추측·전망 없음). 검증: tools/explorer/verify.py, tools/check/verify_readings.py */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var Q = window.GBQ, el = V.el, S = V.S, T = V.T, tw = V.tw;
  var VER = '20261202e4';
  var MAXS = 5, UO = 'MQHY', PER = { M: 12, Q: 4, H: 2, Y: 1 }, UN = { M: '월', Q: '분기', H: '반기', Y: '연' };
  var C = null, cLoading = null, BY = {}, FILE = {}, KSN = null;
  var root = null, B = {}, LAST = null, drawSeq = 0;
  var st = { s: [], p: '', u: '', x: 'raw', v: 'line', t: '', k: '', q: '', cat: '', org: '', lv: '', fq: '', more: 18 };
  var XN = { raw: '원값', yoy: '1년 전 대비', idx: '지수(기준=100)', cum: '누적', share: '구성비' };
  var VN = { line: '선', bar: '막대', table: '표', map: '지도' };
  var RULEN = { sum: '합계', end: '기말 값', avg: '평균', cum: '누적 변동률', wavg: '가중 평균', yoy: '1년 전 대비', none: '묶지 않음(월만)' };
  var FQN = { M: '월', Q: '분기', H: '반기', Y: '연' };

  /* ───── 숫자·말 ───── */
  function rd(x, d) { var p = Math.pow(10, d || 0), a = Math.floor(Math.abs(x) * p + 1e-9 + 0.5) / p; return x < 0 ? -a : a; } // 화면에 보이는 자릿수로 반올림(0.5는 0에서 먼 쪽)
  function fmt(x, d) { if (x == null || !isFinite(x)) return '–'; var r = rd(x, d || 0); return r.toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }).replace(/^-/, '−').replace(/^−(0(\.0+)?)$/, '$1'); }
  function cl(v) { return v == null ? null : Math.round(v * 1e9) / 1e9; }
  function sfx(u) { u = String(u || ''); if (!u || /=|^지수$/.test(u)) return ''; if (u === '연%' || u === '연 %') return '%'; if (u === '천불') return '천 달러'; if (u === '십억원') return '십억 원'; return u; } // 값 뒤에 붙이는 단위
  function ukey(u) { return sfx(u) || String(u || ''); }
  function vt(v, s) { return fmt(v, s.d) + s.sfx; }
  function compact(x) { var a = Math.abs(x), sg = x < 0 ? '−' : ''; if (a >= 1e8) return sg + fmt(a / 1e8, a % 1e8 ? 1 : 0).replace(/\.0$/, '') + '억'; if (a >= 1e4) return sg + fmt(a / 1e4, a % 1e4 ? 1 : 0).replace(/\.0$/, '') + '만'; return null; }
  function ticks(lo, hi, n) {
    var raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / mag;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag, out = [];
    for (var v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(8));
    return out;
  }
  function tdNeed(tks) { for (var d = 0; d < 3; d++) if (tks.every(function (t) { return Math.abs(t * Math.pow(10, d) - Math.round(t * Math.pow(10, d))) < 1e-6; })) return d; return 3; }
  function tickLab(t, d, big) { if (big) { var c = compact(t); if (c) return c; } return fmt(t, d); }

  /* ───── 시점 키 ───── */
  function mAdd(t, k) { var y = +t.slice(0, 4), m = +t.slice(4, 6) - 1 + k; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12 + 1; return y + (m < 10 ? '0' : '') + m; }
  function kParse(k) { k = String(k); var m; if ((m = /^(\d{4})(\d{2})$/.exec(k))) return [+m[1], +m[2], 'M']; if ((m = /^(\d{4})Q(\d)$/.exec(k))) return [+m[1], +m[2], 'Q']; if ((m = /^(\d{4})H(\d)$/.exec(k))) return [+m[1], +m[2], 'H']; if ((m = /^(\d{4})$/.exec(k))) return [+m[1], 1, 'Y']; return null; }
  function kOrd(k) { var p = kParse(k); return p ? p[0] * PER[p[2]] + p[1] - 1 : 0; }
  function kLab(k) { var p = kParse(k); if (!p) return String(k); return p[2] === 'M' ? p[0] + '년 ' + p[1] + '월' : p[2] === 'Q' ? p[0] + '년 ' + p[1] + '분기' : p[2] === 'H' ? p[0] + '년 ' + (p[1] === 1 ? '상반기' : '하반기') : p[0] + '년'; }
  function kShort(k) { var p = kParse(k); if (!p) return String(k); return p[2] === 'M' ? p[0] + '.' + (p[1] < 10 ? '0' : '') + p[1] : p[2] === 'Q' ? p[0] + '.' + p[1] + 'Q' : p[2] === 'H' ? p[0] + '.' + (p[1] === 1 ? '상' : '하') : String(p[0]); }
  function natKey(k, f) { // 자료의 시점(분기 자료는 끝 달 'YYYYMM') → 표시 키
    k = String(k);
    if (f === 'M') return k;
    if (f === 'Q') return /^\d{6}$/.test(k) ? k.slice(0, 4) + 'Q' + Math.ceil(+k.slice(4) / 3) : k;
    if (f === 'H') return /^\d{6}$/.test(k) ? k.slice(0, 4) + 'H' + (+k.slice(4) <= 6 ? 1 : 2) : k;
    return k.slice(0, 4);
  }

  /* ───── 자료 ───── */
  function getJ(p) {
    if (!FILE[p]) {
      var gz = /(^|\/)data\/rtms\/sgg\/.+\.json$/.test(p); // 시군구 실거래 파일은 압축본(.json.gz)
      FILE[p] = fetch(p + (gz ? '.gz' : '') + '?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(p + ' ' + r.status); if (gz) { if (typeof DecompressionStream === 'undefined') throw new Error('이 브라우저는 압축 풀기를 지원하지 않습니다'); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json(); } return r.json(); });
      FILE[p].catch(function () { delete FILE[p]; });
    }
    return FILE[p];
  }
  function loadCat() {
    if (C) return Promise.resolve(C);
    if (!cLoading) cLoading = fetch('data/explorer/catalog.json?v=' + VER, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('catalog ' + r.status); return r.json(); }).then(function (d) {
      d.ds.forEach(function (x) { if (typeof x.mem === 'string') x.mem = d.mems[x.mem.slice(1)]; BY[x.id] = x; });
      C = d; return d;
    }, function (e) { cLoading = null; throw e; });
    return cLoading;
  }
  function loadKs() { return KSN ? Promise.resolve(KSN) : getJ(C.ksic).then(function (d) { KSN = d; return d; }); }
  function unpack(t0, arr, step, cut) {
    var o = { t: [], v: [] };
    for (var i = 0; i < arr.length; i++) { var k = mAdd(t0, i * step); if (cut && k > cut) break; var x = arr[i]; if (x != null && isFinite(x)) { o.t.push(k); o.v.push(+x); } }
    return o;
  }
  function tv(t, v) { var o = { t: [], v: [] }; for (var i = 0; i < t.length; i++) { var x = v[i]; if (x != null && isFinite(x)) { o.t.push(String(t[i])); o.v.push(+x); } } return o; }
  /* 원 파일 읽기: 목록의 read 대로(tools/explorer/exlib.py read 와 같은 규칙) → {t, v} (가중 평균이면 wt, wv 도) */
  function readRaw(ds, m, b) {
    var r = ds.read;
    switch (r.t) {
      case 'econ_nat': return getJ(r.f).then(function (d) { var s = d.nat[r.k]; return s ? tv(s.t, s.v) : null; });
      case 'econ_reg': return getJ(r.f).then(function (d) { var g = d[r.g || 'reg'][r.k], s = g && g.regions[r.m[m]]; return s ? tv(s.t, s.v) : null; });
      case 'cpi': return getJ(r.f).then(function (d) { var a = d.s[r.k] && d.s[r.k][r.m[m]]; return a ? unpack(a[0], a.slice(1), 1) : null; });
      case 'rm': // 주소용 '／'는 원 파일 키 '/'로 되돌려 찾는다
        var sg = /^[gc]:/.test(m);
        return getJ(sg ? r.fs : r.f).then(function (d) { var s = d.sets[r.k], a = s && s.r[(sg ? m.slice(2) : m).replace(/／/g, '/')]; return a ? unpack(s.t0, a, s.p === 'Q' ? 3 : 1) : null; });
      case 'rt':
        if (r.m[m]) return getJ(r.f).then(function (d) { var a = d.tot[r.ty] && d.tot[r.ty][r.m[m]]; return a && a[r.k] ? unpack(r.t0, a[r.k], 1, r.e) : null; });
        return getJ(r.fs.replace('{c}', m.slice(1))).then(function (d) { return d && d[r.k] ? unpack(d.t0, d[r.k], 1, r.e) : null; });
      case 'reg': return getJ(r.f.replace('{r}', m)).then(function (d) {
        var blk = r.s.indexOf('long.') === 0 ? (d.long || {})[r.s.slice(5)] : d[r.s], row = blk && blk[b] && blk[b][r.i];
        return row ? tv(r.y, row) : null;
      });
      case 'trade': return getJ(r.f.replace('{r}', m)).then(function (d) {
        var hs = d.trade && d.trade.hs; if (!hs) return null;
        if (b !== 'T') return hs[b] ? tv(r.y, hs[b][r.i]) : null;
        var sum = r.y.map(function () { return 0; }), bad = r.y.map(function () { return false; });
        Object.keys(hs).forEach(function (h) { hs[h][r.i].forEach(function (x, j) { if (x == null) bad[j] = true; else sum[j] += x; }); });
        return tv(r.y, sum.map(function (x, j) { return bad[j] ? null : x; }));
      });
      case 'nps': return getJ(r.f.replace('{r}', m)).then(function (d) { var o = d.nps && d.nps[0]; return o && o[r.k] != null ? tv([r.p], [o[r.k]]) : null; });
      case 'fac': return getJ(r.f.replace('{r}', m)).then(function (d) { var o = d.factory; return o && o[r.k] != null ? tv([r.p], [o[r.k]]) : null; });
      case 'pop': return getJ(r.f).then(function (d) { var o = d.r[m]; return o && o[r.k] ? tv(r.y, o[r.k]) : null; });
      case 'pop1': return getJ(r.f).then(function (d) { var o = d.r[m]; return o && o[r.k] != null ? tv([r.p], [o[r.k]]) : null; });
      case 'sh_by': return getJ(r.f).then(function (d) { var o = d[r.g].by[r.m[m]]; return o && o[r.k] != null ? tv([r.p], [o[r.k]]) : null; });
      case 'labco': return getJ(r.f).then(function (d) {
        var L = d.labco, z = m.indexOf('z:') === 0 ? L.zones.filter(function (x) { return x.z === m.slice(2); })[0] : null;
        if (m.indexOf('z:') === 0 && !z) return null;
        return tv(r.y, r.y.map(function (y) { var o = L.years[y] || {}; return z ? (z.y[y] || 0) : m === 'all' ? (o['광역'] || 0) + (o['강소'] || 0) : (o[m] || 0); }));
      });
      case 'tbl': return getJ(r.f).then(function (d) { var rows = d[r.g].rows; return tv(rows.map(function (x) { return x[0]; }), rows.map(function (x) { return x[r.c]; })); });
      case 'uni': return getJ(r.f).then(function (d) { var rows = d.uni.rows.filter(function (x) { return x[1] === ds.mi[m]; }); return rows.length ? tv(rows.map(function (x) { return x[0]; }), rows.map(function (x) { return x[r.c]; })) : null; });
      case 'auc_m': return getJ(r.f).then(function (d) {
        var A = d.m, rows = m === '00' ? A.total : A.v[r.m[m]]; if (!rows) return null;
        var o = tv(A.months, rows.map(function (x) { return x ? x[r.c] : null; }));
        if (r.w != null) { var w = tv(A.months, rows.map(function (x) { return x ? x[r.w] : null; })); o.wt = w.t; o.wv = w.v; }
        return o;
      });
      case 'auc_y': return getJ(r.f).then(function (d) { var g = d[r.g], rows = g.v[r.m[m]]; return rows ? tv(g.years, rows.map(function (x) { return x ? x[r.c] : null; })) : null; });
      case 'auc_b': return getJ(r.f).then(function (d) { var g = d.bidder_m, i = +m.slice(2); return tv(g.months, g.v.map(function (x) { return x ? x[i] : null; })); });
    }
    return Promise.resolve(null);
  }

  /* ───── 이름 ───── */
  function memLab(ds, m) { if (ds.dim) return ds.mi[m] || m; var g = C.geo[m]; return g ? g[0] : m; }
  function memShort(ds, m) {
    if (ds.dim) return ds.mi[m] || m;
    var g = C.geo[m]; if (!g) return m;
    if (g[1] <= 1) return g[3] || g[0];
    if (g[1] === 2 && /^\d{5}$/.test(m)) { var p = C.geo[g[2]]; return (p ? (p[3] || p[0]) + ' ' : '') + g[0]; }
    return g[0];
  }
  function natOnly(ds) { return !ds.dim && ds.mem.length === 1 && ds.mem[0] === '00'; }
  function subLab(ds, b) {
    if (!ds.sub || b == null || b === '') return '';
    if (ds.sub === 'hs') return b === 'T' ? '전체 품목(HS 합계)' : 'HS ' + b + ' ' + (C.hs[b] || '');
    if (b === '0') return '전체 산업';
    var n = KSN && KSN[b]; return /^[A-Z]$/.test(b) && n ? n : (n || '업종') + '(' + b + ')'; // 대분류 이름에는 이미 (10~34)처럼 범위가 있다
  }
  function sName(sp) {
    var ds = BY[sp.d], parts = [];
    if (!natOnly(ds)) parts.push(memShort(ds, sp.m));
    var sl = subLab(ds, sp.b); if (sl) parts.push(sl);
    parts.push(ds.nm);
    return parts.join(' · ');
  }
  function sShort(sp, all) { // 끝 이름표·범례 줄임: 계열끼리 다른 부분만
    var ds = BY[sp.d], same = function (f) { return all.every(function (o) { return f(o) === f(sp); }); };
    var parts = [];
    if (!natOnly(ds) && !same(function (o) { return o.m; })) parts.push(memShort(ds, sp.m));
    if (ds.sub && !same(function (o) { return o.b; })) parts.push(subLab(ds, sp.b).replace(/\([^)]*\)$/, ''));
    if (!same(function (o) { return o.d; }) || !parts.length) parts.push(ds.nm.replace(/\(.*\)$/, ''));
    return parts.join(' ');
  }
  function srcLine(specs) {
    var seen = {}, out = [];
    specs.forEach(function (sp) { var ds = BY[sp.d], k = ds.org + '|' + ds.stat; if (!seen[k]) { seen[k] = 1; out.push(ds.org + ' ' + ds.stat); } });
    return '자료: ' + out.join(', ');
  }

  /* ───── 계산: 묶기 → 기간 → 변환 ───── */
  function canIdx(ds) { return ds.k === 'amount' || ds.k === 'price'; }
  function canCum(ds) { return ds.rule === 'sum' || ds.rule === 'cum'; }
  function canShare(list) { var u = list.length ? BY[list[0].d].u : ''; return list.every(function (sp) { var ds = BY[sp.d]; return ds.k === 'amount' && ds.u === u && (ds.rule === 'sum' || ds.rule === 'end'); }); }
  function shareMode(list) { return list.every(function (sp) { return BY[sp.d].sub; }) ? 'tot' : 'sel'; }
  function xOk(x, list) {
    if (!list.length) return false;
    if ((x === 'yoy' || x === 'idx' || x === 'cum') && list.every(function (sp) { var p = BY[sp.d].p; return p[0] === p[1]; })) return false; // 한 시점 자료는 시점끼리 견주는 변환이 없다
    if (x === 'idx') return list.every(function (sp) { return canIdx(BY[sp.d]); });
    if (x === 'cum') return list.every(function (sp) { return canCum(BY[sp.d]); });
    if (x === 'share') return canShare(list) && (shareMode(list) === 'tot' || list.length >= 2);
    return true;
  }
  function xWhy(x) {
    if ((x === 'yoy' || x === 'idx' || x === 'cum') && st.s.length && st.s.every(function (sp) { var p = BY[sp.d].p; return p[0] === p[1]; })) return '한 시점 자료라 시점끼리 견주는 변환은 없음';
    return x === 'idx' ? '건수·금액·가격·지수 계열만 지수로 바꿈(비율·심리지수 제외)' : x === 'cum' ? '거래량·금액처럼 더할 수 있는 계열과 변동률만 누적' : x === 'share' ? '단위가 같은 건수·금액 계열끼리(업종·품목 자료는 전체 대비)' : '';
  }
  function unitsOf(list) { // 고를 수 있는 단위: 가장 긴 자료 단위부터 연까지(중위값 계열이 있으면 그 단위만)
    var mx = 0; list.forEach(function (sp) { mx = Math.max(mx, UO.indexOf(BY[sp.d].f)); });
    if (list.some(function (sp) { return BY[sp.d].rule === 'none'; }) || list.every(function (sp) { var p = BY[sp.d].p; return p[0] === p[1]; })) return [UO[mx]];
    return UO.slice(mx).split('');
  }
  function unitOf(list) { var L = unitsOf(list); return L.indexOf(st.u) >= 0 ? st.u : L[0]; }
  function aggOne(ds, raw, U) {
    var rule = ds.rule === 'none' ? 'end' : ds.rule, s = raw, o = { nat: ds.f, u: U, rule: rule };
    if (rule === 'yoy') { o.base = raw; o.baseRule = ds.br || 'avg'; }
    if (rule === 'wavg') { s = { t: raw.wt || [], v: raw.wv || [] }; o.base = { t: raw.t, v: raw.v }; }
    var A = Q.agg(s, o), out = { k: [], v: [], py: [], drop: [] };
    for (var i = 0; i < A.t.length; i++) {
      if (U !== ds.f && !A.full[i]) { out.drop.push(A.lab[i]); continue; } // 일부 달만 있는 기간은 묶은 단위에서 뺀다
      out.k.push(A.t[i]); out.v.push(A.v[i]); out.py.push(A.py[i]);
    }
    return out;
  }
  function rangeOf(K, p) { // 기간 조건 → [시작 칸, 끝 칸]
    var n = K.length; if (!n) return [0, -1];
    var m = /^p(\d+)$/.exec(p || ''), ab = String(p || '').split('-');
    if (m) { var v = +m[1]; return v ? [Math.max(0, n - v), n - 1] : [0, n - 1]; }
    if (ab.length === 2 && K.indexOf(ab[0]) >= 0 && K.indexOf(ab[1]) >= 0) { var a = K.indexOf(ab[0]), b = K.indexOf(ab[1]); return a <= b ? [a, b] : [b, a]; }
    if (ab.length === 2 && ab[0] && ab[1]) { var i0 = -1, i1 = -1; K.forEach(function (k, i) { if (k >= ab[0] && i0 < 0) i0 = i; if (k <= ab[1]) i1 = i; }); if (i0 >= 0 && i1 >= i0) return [i0, i1]; }
    return [0, n - 1];
  }
  function defPer(U) { return U === 'M' ? 'p120' : U === 'Q' ? 'p40' : U === 'H' ? 'p20' : 'p0'; }
  /* x 변환을 계열 하나에 적용(전체 기간 값 → 고른 기간 값). ser {k, v, py}, ds, ctx {ks: 고른 기간 키, base: 기준 키, den: 나눌 값 사전} */
  function xform(x, ser, ds, ctx) {
    var map = {}, out = {};
    ser.k.forEach(function (k, i) { map[k] = i; });
    var inR = {}; ctx.ks.forEach(function (k) { inR[k] = 1; });
    if (x === 'raw') ser.k.forEach(function (k, i) { if (inR[k]) out[k] = ser.v[i]; });
    else if (x === 'yoy') ser.k.forEach(function (k, i) {
      if (!inR[k]) return; var a = ser.v[i], p = ser.py[i]; if (p == null) return;
      if (ds.k === 'amount' || ds.k === 'price') { if (p > 0 && a >= 0) out[k] = cl((a / p - 1) * 100); }
      else out[k] = cl(a - p);
    });
    else if (x === 'idx') { var bi = map[ctx.base], bv = bi == null ? null : ser.v[bi]; if (bv != null && bv > 0) ser.k.forEach(function (k, i) { if (inR[k]) out[k] = cl(ser.v[i] / bv * 100); }); }
    else if (x === 'cum') {
      var acc = null, prev = null, dead = false;
      ctx.ks.forEach(function (k) {
        if (dead) return; var i = map[k];
        if (i == null) { if (acc != null) dead = true; return; } // 빈 시점 뒤로는 누적하지 않는다(채우지 않음)
        if (prev != null && kOrd(k) !== kOrd(prev) + 1) { dead = true; return; }
        var v = ser.v[i];
        acc = ds.rule === 'cum' ? (acc == null ? 1 : acc) * (1 + v / 100) : (acc == null ? 0 : acc) + v;
        out[k] = cl(ds.rule === 'cum' ? (acc - 1) * 100 : acc); prev = k;
      });
    } else if (x === 'share') ser.k.forEach(function (k, i) { if (!inR[k]) return; var dv = ctx.den && ctx.den[k]; if (dv != null && dv > 0) out[k] = cl(ser.v[i] / dv * 100); });
    return out;
  }
  function dispMeta(x, ds) { // 변환한 값의 단위·자릿수·성격
    var u = ds.rule === 'yoy' ? '%' : ds.u, s0 = sfx(u);
    if (x === 'yoy') return ds.k === 'amount' || ds.k === 'price' ? { u: '%', sfx: '%', d: 1, kind: 'rate', what: '1년 전 대비 증감률' } : { u: s0 === '%' ? '%p' : s0 || 'p', sfx: s0 === '%' ? '%p' : s0 || 'p', d: ds.d, kind: ds.k === 'signed' ? 'signed' : 'rate', what: '1년 전 대비 증감' };
    if (x === 'idx') return { u: '지수', sfx: '', d: 1, kind: 'index', what: '지수' };
    if (x === 'share') return { u: '%', sfx: '%', d: 1, kind: 'rate', what: '구성비' };
    if (x === 'cum') return ds.rule === 'cum' ? { u: '%', sfx: '%', d: ds.d, kind: 'rate', what: '누적 변동률' } : { u: u, sfx: s0, d: ds.d, kind: 'amount', what: '누적 합계' };
    return { u: u, sfx: s0, d: ds.d, kind: ds.k === 'amount' ? 'amount' : ds.k === 'price' ? 'price' : ds.k === 'signed' ? 'signed' : 'rate', what: '' };
  }
  /* 계열 여러 개 → 그림·표·CSV·그래프 읽기에 쓰는 한 묶음 */
  function compute(specs, raws, opt) {
    opt = opt || {};
    var U = opt.U || unitOf(specs), notes = [], rows = [];
    specs.forEach(function (sp, i) {
      var ds = BY[sp.d], raw = raws[i];
      if (!raw || !raw.t.length) { rows.push({ sp: sp, ds: ds, A: null }); return; }
      var A = aggOne(ds, raw, U);
      if (A.drop.length) notes.push(sName(sp) + ': 일부 달만 있는 ' + A.drop.join(', ') + '은 ' + UN[U] + ' 단위 값에서 뺌');
      rows.push({ sp: sp, ds: ds, A: A });
    });
    var ks = {}; rows.forEach(function (r) { if (r.A) r.A.k.forEach(function (k) { ks[k] = 1; }); });
    var K = Object.keys(ks).sort(), R = rangeOf(K, opt.p != null ? opt.p : st.p || defPer(U)), KR = K.slice(R[0], R[1] + 1);
    var x = opt.x || st.x; if (!xOk(x, specs)) x = 'raw';
    // 단위가 서로 다르면 지수로(모두 지수로 바꿀 수 있을 때) 아니면 계열마다 따로 그린다
    var metas = rows.map(function (r) { return dispMeta(x, r.ds); }), forced = false, multi = false;
    var uk = {}; metas.forEach(function (m, i) { if (rows[i].A) uk[ukey(m.u)] = 1; });
    if (Object.keys(uk).length > 1) {
      if (x === 'raw' && xOk('idx', specs)) { x = 'idx'; forced = true; metas = rows.map(function (r) { return dispMeta(x, r.ds); }); }
      else multi = true;
    }
    var base = null;
    if (x === 'idx') { // 기준 시점: 고른 키가 모든 계열에 있으면 그것, 아니면 고른 기간에서 모든 계열 값이 있는 첫 시점
      var okAll = function (k) { return rows.every(function (r) { return !r.A || r.A.k.indexOf(k) >= 0; }); };
      base = opt.k != null ? opt.k : st.k;
      if (opt.strict) { /* 지도: 모든 시도를 같은 기준 시점으로(그 시점 값이 없는 시도는 비움) */ }
      else if (!base || KR.indexOf(base) < 0 || !okAll(base)) { base = null; for (var j = 0; j < KR.length; j++) if (okAll(KR[j])) { base = KR[j]; break; } }
      if (!base && !opt.strict) notes.push('고른 기간에 모든 계열 값이 함께 있는 시점이 없어 지수로 바꾸지 못함');
    }
    var den = null, smode = x === 'share' ? shareMode(specs) : null;
    if (x === 'share' && smode === 'sel') { den = {}; KR.forEach(function (k) { var s = 0, ok = true; rows.forEach(function (r) { var i = r.A ? r.A.k.indexOf(k) : -1; if (i < 0) ok = false; else s += r.A.v[i]; }); if (ok) den[k] = s; }); }
    var out = rows.map(function (r, i) {
      var m = metas[i], ctx = { ks: KR, base: base, den: x === 'share' && smode === 'tot' ? (opt.tots && opt.tots[i]) : den };
      var vals = r.A ? xform(x, r.A, r.ds, ctx) : {};
      return { sp: r.sp, ds: r.ds, name: sName(r.sp), ci: r.sp.ci, u: m.u, sfx: m.sfx, d: m.d, kind: m.kind, what: m.what, x: x, pts: KR.filter(function (k) { return vals[k] != null; }).map(function (k) { return { k: k, o: kOrd(k), v: vals[k], lab: kLab(k) }; }), none: !r.A };
    });
    out.forEach(function (s) { if (s.none) notes.push(s.name + ': 이 지역·업종에는 공표된 값이 없음'); else if (!s.pts.length) notes.push(s.name + ': 고른 기간·변환으로는 값이 없음'); });
    return { U: U, K: K, KR: KR, R: R, x: x, forced: forced, multi: multi, base: base, smode: smode, ser: out, notes: notes };
  }
  function totSpecs(specs) { return specs.map(function (sp) { var ds = BY[sp.d]; return ds.sub ? { d: sp.d, m: sp.m, b: ds.sub === 'hs' ? 'T' : '0' } : null; }); }
  function totDen(specs, tr, U) { // 업종·품목 자료의 구성비 분모: 같은 지역 전체(업종 '0'·품목 합계)
    return specs.map(function (sp, i) { if (!tr[i]) return null; var A = aggOne(BY[sp.d], tr[i], U), o = {}; A.k.forEach(function (k, j) { o[k] = A.v[j]; }); return o; });
  }

  /* ───── 그래프 읽기(그린 값만: tools/explorer/exlib.py readings 와 같은 규칙) ───── */
  function upDn(s, pos) {
    if (s.x === 'raw' && (s.kind === 'amount' || s.kind === 'signed')) return pos ? '증가' : '감소';
    if (s.x === 'cum' && s.kind === 'amount') return pos ? '증가' : '감소';
    return pos ? '상승' : '하락';
  }
  function chg(a, b, s) {
    if (s.x === 'raw' && (s.kind === 'amount' || s.kind === 'price') && a > 0 && b >= 0) {
      var p = (b / a - 1) * 100; return rd(p, 1) === 0 ? '변화 없음' : fmt(Math.abs(p), 1) + '% ' + upDn(s, p > 0);
    }
    var g = rd(rd(b, s.d) - rd(a, s.d), s.d), du = s.sfx === '%' ? '%p' : s.sfx === '' ? 'p' : s.sfx;
    return g === 0 ? '변화 없음' : fmt(Math.abs(g), s.d) + du + ' ' + upDn(s, g > 0);
  }
  function readings(out) {
    var L = [];
    out.ser.forEach(function (s) {
      var P = s.pts; if (!P.length) return;
      var Lp = P[P.length - 1], F = P[0], line = s.lab + (s.what ? '(' + s.what + ')' : '') + ': ' + Lp.lab + ' ' + vt(Lp.v, s);
      if (P.length > 1) line += ', ' + F.lab + ' ' + vt(F.v, s) + ' 대비 ' + chg(F.v, Lp.v, s);
      if (P.length >= 3) {
        var ix = 0, im = 0; P.forEach(function (p, i) { if (rd(p.v, s.d) > rd(P[ix].v, s.d)) ix = i; if (rd(p.v, s.d) < rd(P[im].v, s.d)) im = i; });
        line += ' · 고른 기간 최고 ' + P[ix].lab + ' ' + vt(P[ix].v, s) + ', 최저 ' + P[im].lab + ' ' + vt(P[im].v, s);
      }
      L.push(line);
    });
    var S2 = out.ser.filter(function (s) { return s.pts.length; });
    if (S2.length >= 2 && !out.multi) {
      var common = null;
      for (var i = out.KR.length - 1; i >= 0 && !common; i--) { var k = out.KR[i]; if (S2.every(function (s) { return s.pts.some(function (p) { return p.k === k; }); })) common = k; }
      if (common) {
        var at = function (s) { return s.pts.filter(function (p) { return p.k === common; })[0].v; };
        var srt = S2.slice().sort(function (a, b) { return rd(at(b), b.d) - rd(at(a), a.d); });
        L.push(kLab(common) + ' 기준 높은 순서: ' + srt.map(function (s) { return s.short + ' ' + vt(at(s), s); }).join(', '));
      }
    }
    return L;
  }

  /* ───── 그림 도구 ───── */
  function wOf(box) { return Math.max(280, Math.round(box.clientWidth || (root && root.clientWidth) || 560)); }
  function svgIn(box, w, h, aria) { return S('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': aria || '' }, box); }
  function yScale(vals, o, narrow) {
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (o.ref != null) { lo = Math.min(lo, o.ref); hi = Math.max(hi, o.ref); }
    if (o.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    var pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.05 || 1; hi += pad; if (!(o.zero && lo === 0)) lo -= pad;
    var tks = ticks(lo, hi, narrow ? 4 : 5), big = Math.max(Math.abs(lo), Math.abs(hi)) >= 1e5;
    var d = big ? 0 : Math.max(Math.abs(hi - lo) < 10 ? 1 : 0, tdNeed(tks));
    return { lo: lo, hi: hi, tks: tks, d: d, big: big };
  }
  function xTicks(o0, o1, U, x0, x1, X) { // 해 경계 눈금
    var per = PER[U], y0 = Math.floor(o0 / per), y1 = Math.floor(o1 / per), span = y1 - y0 + 1, out = [];
    var maxN = Math.max(2, Math.floor((x1 - x0) / 46)), step = 1; while (span / step > maxN) step = step === 1 ? 2 : step === 2 ? 5 : step * 2;
    for (var y = y0; y <= y1; y++) { var o = y * per; if (o < o0 || o > o1 || y % step) continue; out.push({ x: X(o), lab: String(y) }); }
    if (!out.length || (span <= 2 && per > 1)) { out = []; for (var q = o0; q <= o1; q++) if ((q - o0) % Math.max(1, Math.ceil((o1 - o0 + 1) / maxN)) === 0) out.push({ x: X(q), lab: kShort(String(Math.floor(q / per)) + (U === 'M' ? ((q % per) + 1 < 10 ? '0' : '') + ((q % per) + 1) : U === 'Q' ? 'Q' + ((q % per) + 1) : U === 'H' ? 'H' + ((q % per) + 1) : '')) }); }
    return out;
  }
  function tipAt(box, svg, w, x, y, info) { var bx = box.getBoundingClientRect(), sv = svg.getBoundingClientRect(), k = sv.width / w; V.showTip(box, info, x * k + (sv.left - bx.left), y * k + (sv.top - bx.top)); }
  /* 선: L [{name, short, ci, pts:[{o,v,lab,k}], sfx, d}], o {U, ref, aria, h, ends} */
  function lineChart(box, L, o) {
    var all = []; L.forEach(function (s) { s.pts.forEach(function (p) { all.push(p.v); }); });
    if (!all.length) { box.appendChild(el('p', 'note', '고른 기간에는 그릴 값이 없습니다.')); return; }
    var w = wOf(box), narrow = w < 520, h = o.h || (narrow ? 230 : 290), top = 14, bot = 26;
    var Y0 = yScale(all, o, narrow);
    var o0 = Infinity, o1 = -Infinity; L.forEach(function (s) { s.pts.forEach(function (p) { o0 = Math.min(o0, p.o); o1 = Math.max(o1, p.o); }); });
    var showEnds = o.ends !== false && !narrow && L.length <= 4;
    var endLab = L.map(function (s) { var n = s.pts.length; return n ? s.short + ' ' + vt(s.pts[n - 1].v, s) : ''; });
    var rw = showEnds ? Math.min(190, Math.max.apply(null, endLab.map(function (x) { return tw(x, 12, 600); })) + 14) : 10;
    var lw = Math.max.apply(null, Y0.tks.map(function (t) { return tw(tickLab(t, Y0.d, Y0.big), 12); })) + 10;
    var svg = svgIn(box, w, h, o.aria), x0 = lw, x1 = w - rw, span = Math.max(1, o1 - o0);
    function X(v) { return o1 === o0 ? (x0 + x1) / 2 : x0 + (v - o0) / span * (x1 - x0); }
    function Y(v) { return top + (Y0.hi - v) / (Y0.hi - Y0.lo) * (h - top - bot); }
    Y0.tks.forEach(function (t) { var y = Y(t); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, tickLab(t, Y0.d, Y0.big), '', 'end'); });
    var lastX = -1e9;
    xTicks(o0, o1, o.U, x0, x1, X).forEach(function (t) { S('line', { x1: t.x, x2: t.x, y1: h - bot, y2: h - bot + 4, 'class': 'axis' }, svg); var lwd = tw(t.lab, 12); if (t.x - lwd / 2 < lastX + 8 || t.x + lwd / 2 > w) return; T(svg, t.x, h - 8, t.lab, '', 'middle'); lastX = t.x + lwd / 2; });
    S('line', { x1: x0, x2: x1, y1: h - bot, y2: h - bot, 'class': 'axis' }, svg);
    if (Y0.lo < 0 && Y0.hi > 0) S('line', { x1: x0, x2: x1, y1: Y(0), y2: Y(0), 'class': 'axis' }, svg);
    if (o.ref != null) { var yr = Y(o.ref); S('line', { x1: x0, x2: x1, y1: yr, y2: yr, 'class': 'ref', 'stroke-dasharray': '4 3' }, svg); if (o.refLab) T(svg, x0 + 4, yr - 5, o.refLab, 'strong', 'start'); }
    var ends = [];
    L.forEach(function (s, k) {
      var d = '', prev = null;
      s.pts.forEach(function (p) {
        var x = X(p.o), y = Y(p.v);
        d += (prev == null || p.o !== prev + 1 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1); prev = p.o; // 빈 시점에서 선을 끊는다
      });
      S('path', { d: d, 'class': 'ex-l ex-c' + s.ci }, svg);
      s.pts.forEach(function (p, i) { // 앞뒤가 비어 혼자 있는 점은 점으로
        var a = s.pts[i - 1], b = s.pts[i + 1];
        if ((!a || a.o !== p.o - 1) && (!b || b.o !== p.o + 1)) S('circle', { cx: X(p.o), cy: Y(p.v), r: 3.2, 'class': 'ex-d ex-c' + s.ci }, svg);
      });
      var n = s.pts.length; if (!n) return;
      var pe = s.pts[n - 1]; S('circle', { cx: X(pe.o), cy: Y(pe.v), r: 4, 'class': 'ex-d ex-c' + s.ci }, svg);
      ends.push({ y: Y(pe.v), t: endLab[k] });
    });
    if (showEnds) {
      ends.sort(function (a, b) { return a.y - b.y; });
      for (var i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
      ends.forEach(function (e) { T(svg, x1 + 8, e.y + 4, e.t, 'strong', 'start'); });
    }
    var hair = S('line', { x1: 0, x2: 0, y1: top, y2: h - bot, 'class': 'hair' }, svg); hair.style.display = 'none';
    var dots = L.map(function (s) { var c = S('circle', { r: 4.5, 'class': 'ex-d ex-ring ex-c' + s.ci }, svg); c.style.display = 'none'; return c; });
    var pm = {}; L.forEach(function (s) { s.pts.forEach(function (p) { pm[p.o] = p.k; }); });
    var ords = Object.keys(pm).map(Number).sort(function (a, b) { return a - b; }), cur = null;
    var hit = S('rect', { x: x0, y: top, width: Math.max(1, x1 - x0), height: h - top - bot, 'class': 'hit', tabindex: 0, 'aria-label': (o.aria || '그래프') + ': 왼쪽·오른쪽 화살표로 시점을 옮기며 값 보기' }, svg);
    function near(v) { var b2 = ords[0]; ords.forEach(function (q) { if (Math.abs(q - v) < Math.abs(b2 - v)) b2 = q; }); return b2; }
    function at(q) {
      cur = q; hair.style.display = ''; hair.setAttribute('x1', X(q)); hair.setAttribute('x2', X(q));
      L.forEach(function (s, k) { var p = s.pts.filter(function (z) { return z.o === q; })[0]; if (!p) { dots[k].style.display = 'none'; return; } dots[k].style.display = ''; dots[k].setAttribute('cx', X(q)); dots[k].setAttribute('cy', Y(p.v)); });
      tipAt(box, svg, w, X(q), top + 4, { title: kLab(pm[q]), rows: L.map(function (s) { var p = s.pts.filter(function (z) { return z.o === q; })[0]; return [s.short, p ? vt(p.v, s) : '–']; }) });
    }
    function off() { cur = null; hair.style.display = 'none'; dots.forEach(function (c) { c.style.display = 'none'; }); V.hideTip(box); }
    function move(e) { var sv = svg.getBoundingClientRect(), x = (e.clientX - sv.left) * (w / sv.width); var q = near(o0 + (x - x0) / Math.max(1, x1 - x0) * span); if (q !== cur) at(q); }
    hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', off);
    hit.addEventListener('focus', function () { at(ords[ords.length - 1]); }); hit.addEventListener('blur', off);
    hit.addEventListener('keydown', function (e) { var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault(); var j = ords.indexOf(cur == null ? ords[ords.length - 1] : cur); at(ords[Math.max(0, Math.min(ords.length - 1, j + (cur == null ? 0 : d)))]); });
  }
  /* 막대(시점마다 계열 묶음): 최근 60개 시점까지 */
  function barChart(box, L, o) {
    var ks = {}; L.forEach(function (s) { s.pts.forEach(function (p) { ks[p.k] = 1; }); });
    var K = Object.keys(ks).sort(); if (!K.length) { box.appendChild(el('p', 'note', '고른 기간에는 그릴 값이 없습니다.')); return; }
    var all = []; L.forEach(function (s) { s.pts.forEach(function (p) { if (K.indexOf(p.k) >= 0) all.push(p.v); }); });
    var w = wOf(box), narrow = w < 520, h = o.h || (narrow ? 230 : 280), top = 12, bot = 26;
    var Y0 = yScale(all, { zero: true, ref: o.ref }, narrow), stp = Y0.tks.length > 1 ? Y0.tks[1] - Y0.tks[0] : 0;
    if (stp && Y0.tks[Y0.tks.length - 1] < Y0.hi - 1e-9) { Y0.tks.push(+(Y0.tks[Y0.tks.length - 1] + stp).toFixed(8)); } if (stp) Y0.hi = Math.max(Y0.hi, Y0.tks[Y0.tks.length - 1]); // 막대는 맨 위 눈금까지
    var lw = Math.max.apply(null, Y0.tks.map(function (t) { return tw(tickLab(t, Y0.d, Y0.big), 12); })) + 10;
    var svg = svgIn(box, w, h, o.aria), x0 = lw, x1 = w - 6, band = (x1 - x0) / K.length, n = L.length;
    var inner = Math.min(band * 0.82, n * 26), bw = Math.max(1, (inner - (n - 1) * 2) / n);
    function Y(v) { return top + (Y0.hi - v) / (Y0.hi - Y0.lo) * (h - top - bot); }
    Y0.tks.forEach(function (t) { var y = Y(t); S('line', { x1: x0, x2: x1, y1: y, y2: y, 'class': 'grid' }, svg); T(svg, x0 - 6, y + 4, tickLab(t, Y0.d, Y0.big), '', 'end'); });
    var lastX = -1e9, step = 1; while (K.length / step * 46 > (x1 - x0)) step++;
    K.forEach(function (k, i) {
      var bx = x0 + i * band + (band - inner) / 2, g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      L.forEach(function (s, j) {
        var p = s.pts.filter(function (z) { return z.k === k; })[0]; if (!p) return;
        var x = bx + j * (bw + 2), ya = Y(0), yb = Y(p.v), r = Math.min(3, bw / 2), up = p.v >= 0, hh = Math.abs(yb - ya);
        var d = hh < r * 2 ? 'M' + x + ',' + Math.min(ya, yb) + 'h' + bw + 'v' + Math.max(1, hh) + 'h' + (-bw) + 'Z' : up
          ? 'M' + x + ',' + ya + 'V' + (yb + r) + 'Q' + x + ',' + yb + ' ' + (x + r) + ',' + yb + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + yb + ' ' + (x + bw) + ',' + (yb + r) + 'V' + ya + 'Z'
          : 'M' + x + ',' + ya + 'V' + (yb - r) + 'Q' + x + ',' + yb + ' ' + (x + r) + ',' + yb + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + yb + ' ' + (x + bw) + ',' + (yb - r) + 'V' + ya + 'Z';
        S('path', { d: d, 'class': 'ex-b ex-c' + s.ci }, g);
      });
      S('rect', { x: x0 + i * band, y: top, width: band, height: h - top - bot, 'class': 'hit' }, g);
      V.bindTip(box, g, { title: kLab(k), rows: L.map(function (s) { var p = s.pts.filter(function (z) { return z.k === k; })[0]; return [s.short, p ? vt(p.v, s) : '–']; }) });
      if (i % step === 0 || i === K.length - 1) { var lab = kShort(k), cx = x0 + i * band + band / 2, lwd = tw(lab, 12); if (cx - lwd / 2 > lastX + 6 && cx + lwd / 2 <= w) { T(svg, cx, h - 8, lab, '', 'middle'); lastX = cx + lwd / 2; } }
    });
    S('line', { x1: x0, x2: x1, y1: Y(0), y2: Y(0), 'class': 'axis' }, svg);
  }
  /* 가로 막대(한 시점 비교): rows [{label, v, ci, hi}] */
  function hbars(box, rows, o) {
    var w = wOf(box), rh = 26, bh = 14, top = 6;
    var lw = Math.min(w * 0.42, Math.max.apply(null, rows.map(function (r) { return tw(r.label, 12, r.hi ? 700 : 400); })) + 12);
    var vw = Math.max.apply(null, rows.map(function (r) { return tw(o.fmt(r.v), 12, 600); })) + 12;
    var vals = rows.map(function (r) { return r.v; }), lo = Math.min(0, Math.min.apply(null, vals)), hi = Math.max(0, Math.max.apply(null, vals)); if (hi === lo) hi = lo + 1;
    var h = top + rows.length * rh + 6, svg = svgIn(box, w, h, o.aria), x0 = lw, x1 = w - vw;
    function X(v) { return x0 + (v - lo) / (hi - lo) * (x1 - x0); }
    var xb = X(0);
    rows.forEach(function (r, i) {
      var y = top + i * rh + (rh - bh) / 2, g = S('g', { 'class': 'row', tabindex: 0 }, svg);
      S('rect', { x: 0, y: top + i * rh, width: w, height: rh, 'class': 'hit' }, g);
      var lab = r.label; while (lab.length > 4 && tw(lab, 12, r.hi ? 700 : 400) > lw - 12) lab = lab.slice(0, -2) + '…';
      T(g, x0 - 8, y + bh / 2 + 4, lab, r.hi ? 'strong' : 'ink', 'end');
      var xa = Math.min(X(r.v), xb), xz = Math.max(X(r.v), xb), bw2 = Math.max(1, xz - xa), rr = Math.min(3, bw2 / 2, bh / 2), pos = r.v >= 0;
      var d = pos ? 'M' + xa + ',' + y + 'H' + (xz - rr) + 'Q' + xz + ',' + y + ' ' + xz + ',' + (y + rr) + 'V' + (y + bh - rr) + 'Q' + xz + ',' + (y + bh) + ' ' + (xz - rr) + ',' + (y + bh) + 'H' + xa + 'Z'
        : 'M' + xz + ',' + y + 'H' + (xa + rr) + 'Q' + xa + ',' + y + ' ' + xa + ',' + (y + rr) + 'V' + (y + bh - rr) + 'Q' + xa + ',' + (y + bh) + ' ' + (xa + rr) + ',' + (y + bh) + 'H' + xz + 'Z';
      S('path', { d: d, 'class': 'ex-b ex-c' + r.ci }, g);
      T(g, pos ? xz + 6 : xb + 6, y + bh / 2 + 4, o.fmt(r.v), r.hi ? 'strong' : 'ink halo', 'start');
      V.bindTip(box, g, { title: r.label, rows: [[o.name || '값', o.fmt(r.v)]] });
    });
    S('line', { x1: xb, x2: xb, y1: top - 2, y2: top + rows.length * rh, 'class': 'axis' }, svg);
  }

  /* ───── 화면 조각 ───── */
  function chips(parent, opts, val, on, label, dis) {
    var g = el('div', 'ec-chips'); g.setAttribute('role', 'group'); if (label) g.setAttribute('aria-label', label);
    opts.forEach(function (o) {
      var b = el('button', 'ec-chip', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', o[0] === val ? 'true' : 'false');
      if (dis && dis(o[0])) { b.disabled = true; b.title = dis(o[0]); }
      b.addEventListener('click', function () { on(o[0]); });
      g.appendChild(b);
    });
    parent.appendChild(g); return g;
  }
  function labeled(parent, text, cls) { var w = el('div', 'ex-opt' + (cls ? ' ' + cls : '')); w.appendChild(el('span', 'ex-opt-l', text)); parent.appendChild(w); return w; }
  function svgUse(id, cls) { var s = S('svg', { 'aria-hidden': 'true', viewBox: '0 0 24 24', 'class': cls || '' }); S('use', { href: '#' + id }, s); return s; }
  function csvText(rows) { return '﻿' + rows.map(function (r) { return r.map(function (x) { x = x == null ? '' : String(x); return /[",\r\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }).join(','); }).join('\r\n'); }
  function save(name, text) {
    var url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    var a = el('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 120) + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  /* ───── 상태 ↔ 주소 ───── */
  function enc() {
    var o = { s: st.s.map(function (sp) { return [sp.d, sp.m, sp.b || ''].join('~'); }).join('!') };
    if (st.p) o.p = st.p; if (st.u) o.u = st.u; if (st.x !== 'raw') o.x = st.x; if (st.v !== 'line') o.v = st.v; if (st.t && st.v === 'map') o.t = st.t; if (st.k && st.x === 'idx') o.k = st.k;
    return o;
  }
  function hashOf(o) { return Q.hpath('explorer', o); }
  function sync() { Q.hset('explorer', enc()); }
  function fromHash(q) {
    var L = String(q.s || '').split('!').filter(Boolean).map(function (x) { var a = x.split('~'); return { d: a[0], m: a[1], b: a[2] || '' }; }).filter(function (sp) { var ds = BY[sp.d]; return ds && ds.mem.indexOf(sp.m) >= 0; });
    st.s = L.slice(0, MAXS); recolor();
    st.p = q.p || ''; st.u = /^[MQHY]$/.test(q.u || '') ? q.u : ''; st.x = XN[q.x] ? q.x : 'raw'; st.v = VN[q.v] ? q.v : 'line'; st.t = q.t || ''; st.k = q.k || '';
  }
  function recolor() { // 색은 계열을 따라간다: 이미 있는 계열은 색을 유지, 새 계열은 비어 있는 첫 색
    var used = {}; st.s.forEach(function (sp) { if (sp.ci) used[sp.ci] = 1; });
    st.s.forEach(function (sp) { if (!sp.ci || used[sp.ci] > 1) { for (var c = 1; c <= MAXS; c++) if (!used[c]) { sp.ci = c; used[c] = 1; break; } } else used[sp.ci]++; });
  }

  /* ───── 묻는 그림(바로 해 보기) ───── */
  var PRESETS = [
    { id: 'apt', q: '경북과 대구의 아파트 가격 흐름 비교', d: '아파트 매매가격지수(2026년 6월=100)를 전국과 함께 월별로', org: '한국부동산원', v: 'line', o: { s: [['rm.sale_apt', '37'], ['rm.sale_apt', '22'], ['rm.sale_apt', '00']], p: 'p0' } },
    { id: 'expemp', q: '수출과 제조업 고용은 같이 움직였나', d: '경북 수출액과 제조업 종사자를 2016년 = 100 지수로', org: '관세청 · 국가데이터처', v: 'line', o: { s: [['trade.0', '37', 'T'], ['reg.mmc.1', '37', 'C']], x: 'idx', p: '2016-2025' } },
    { id: 'cpirate', q: '물가와 금리의 20년', d: '소비자물가 상승률과 한국은행 기준금리를 같은 축(%)에 월별로', org: '한국은행', v: 'line', o: { s: [['bok.cpi_yoy', '00'], ['bok.rate', '00']], p: 'p240' } },
    { id: 'sgg', q: '우리 시군구의 산업 구조는?', d: '구미시 주요 업종의 종사자 비중(전체 산업 = 100)', org: '고용노동부', v: 'bar', o: { s: [['reg.moel.1', '37050', 'C'], ['reg.moel.1', '37050', 'G'], ['reg.moel.1', '37050', 'F'], ['reg.moel.1', '37050', 'Q'], ['reg.moel.1', '37050', 'I']], x: 'share', v: 'bar', p: 'p0' } },
    { id: 'popdecl', q: '인구 감소 지역의 사업체 변화', d: '의성·청송·영양군과 경북 사업체 수를 2017년 = 100 지수로', org: '고용노동부', v: 'line', o: { s: [['reg.moel.0', '37520', '0'], ['reg.moel.0', '37530', '0'], ['reg.moel.0', '37540', '0'], ['reg.moel.0', '37', '0']], x: 'idx', p: 'p0' } },
    { id: 'gex', q: '5극3특 권역별 성장엔진 업종 집적도', d: '권역별 성장엔진 업종의 종사자·입지계수(산업테마 분석 화면)', org: '국가데이터처', v: 'map', h: '#analysis/theme/gex' },
    { id: 'dq', q: '가계대출 연체율은 어느 시도가 높은가', d: '17개 시도 은행 가계대출 연체율 지도와 순위', org: '한국은행', v: 'map', o: { s: [['bokr.dq_hh', '37']], v: 'map' } },
    { id: 'deal', q: '대구·경북 아파트 거래량은 어떻게 변했나', d: '아파트 매매거래량 연간 합계(2006년부터)', org: '한국부동산원', v: 'bar', o: { s: [['rm.h_apt', '22'], ['rm.h_apt', '37']], u: 'Y', v: 'bar', p: 'p0' } },
    { id: 'unsold', q: '미분양 주택은 어디에 쌓였나', d: '17개 시도 미분양주택 지도와 순위(최근 달)', org: '국토교통부', v: 'map', o: { s: [['rm.unsold', '37']], v: 'map' } },
    { id: 'oil', q: '국제 유가와 수입물가는 같이 움직였나', d: '두바이유 가격과 수입물가지수의 1년 전 대비 변화율', org: '한국은행', v: 'line', o: { s: [['bok.cm_010102', '00'], ['bok.mpi', '00']], x: 'yoy', p: 'p240' } },
    { id: 'dine', q: '외식 물가는 어느 지역에서 많이 올랐나', d: '시도별 외식 소비자물가지수의 1년 전 대비 상승률 지도', org: '국가데이터처', v: 'map', o: { s: [['cpi.J_2231', '37']], x: 'yoy', v: 'map' } },
    { id: 'export', q: '경북 수출을 이끈 품목은 바뀌었나', d: '경북 HS 2단위 주요 5개 품목 수출액(2000년부터)', org: '관세청', v: 'line', o: { s: [['trade.0', '37', '85'], ['trade.0', '37', '72'], ['trade.0', '37', '87'], ['trade.0', '37', '84'], ['trade.0', '37', '90']], p: 'p0' } }
  ];
  PRESETS.forEach(function (p) { if (p.o) { var o = { s: p.o.s.map(function (x) { return [x[0], x[1], x[2] || ''].join('~'); }).join('!') }; ['p', 'u', 'x', 'v'].forEach(function (k) { if (p.o[k] && !(k === 'x' && p.o[k] === 'raw')) o[k] = p.o[k]; }); p.h = hashOf(o); } });
  var VIC = { line: 'M3 17l5-6 4 3 6-8 3 3', bar: 'M5 20V11M10 20V5M15 20v-8M20 20V8', map: 'M4 6.5 9 4l6 2.5L20 4v13.5L15 20l-6-2.5L4 20z' };
  function gallery(host, n) {
    host.textContent = '';
    PRESETS.slice(0, n || PRESETS.length).forEach(function (p, i) {
      var a = el('a', 'exg-card'); a.href = p.h;
      var hd = el('span', 'exg-hd'); hd.appendChild(el('span', 'exg-no', (i < 9 ? '0' : '') + (i + 1)));
      var ic = S('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', 'class': 'exg-ic' }); S('path', { d: VIC[p.v], fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, ic); hd.appendChild(ic);
      hd.appendChild(el('span', 'exg-kind', p.o ? VN[p.o.v || 'line'] + (p.o.x && p.o.x !== 'raw' ? ' · ' + XN[p.o.x] : '') : '분석 화면'));
      a.appendChild(hd);
      a.appendChild(el('b', 'exg-q', p.q));
      a.appendChild(el('span', 'exg-d', p.d));
      var ft = el('span', 'exg-f'); ft.appendChild(el('span', 'exg-org', p.org)); ft.appendChild(el('span', 'exg-go', p.o ? '탐색기에서 열기' : '화면 열기')); a.appendChild(ft);
      host.appendChild(a);
    });
  }

  /* ───── 탐색기 화면 ───── */
  function renderAll() {
    root.textContent = '';
    B.build = el('div', 'ex-build'); B.gal = el('section', 'ex-sec ex-galsec'); B.cat = el('section', 'ex-sec ex-catsec'); B.rep = el('div', 'ex-rep');
    if (st.s.length) { root.appendChild(B.build); root.appendChild(B.cat); root.appendChild(B.gal); }
    else { root.appendChild(intro()); root.appendChild(B.gal); root.appendChild(B.build); root.appendChild(B.cat); }
    root.appendChild(B.rep);
    renderGal(); renderBuild(); renderCat(); renderRep();
  }
  function intro() {
    var w = el('div', 'ex-intro');
    [['1', '자료 고르기', '경제·산업·인구·부동산·혁신·무역 ' + C.ds.length + '종에서 찾아 ‘그래프에 넣기’(최대 5개)'], ['2', '조건 정하기', '기간·단위(월~연)·값 변환(1년 전 대비·지수·누적·구성비)'], ['3', '보고 내려받기', '선·막대·표·17개 시도 지도, CSV·한글 보고서·링크 공유']].forEach(function (s) {
      var d = el('div', 'ex-step'); d.appendChild(el('span', 'ex-step-n', s[0])); var t = el('span'); t.appendChild(el('b', null, s[1])); t.appendChild(el('span', null, s[2])); d.appendChild(t); w.appendChild(d);
    });
    return w;
  }
  function renderGal() {
    var h = el('div', 'ex-sec-h'); h.appendChild(el('h3', null, '데이터로 무엇을 할 수 있나'));
    h.appendChild(el('p', null, '질문을 누르면 그 자료와 조건으로 그래프가 바로 열립니다. 조건은 열린 화면에서 바꿀 수 있습니다.'));
    B.gal.appendChild(h);
    var g = el('div', 'exg'); B.gal.appendChild(g); gallery(g);
    var fav = lsGet('gbex-fav') || [];
    if (fav.length) {
      var f = el('div', 'ex-fav'); f.appendChild(el('p', 'ex-fav-t', '즐겨찾기'));
      var ul = el('div', 'ex-fav-l');
      fav.forEach(function (x, i) {
        var row = el('span', 'ex-fav-i'), a = el('a', null, x.t); a.href = x.h; row.appendChild(a);
        var rm = el('button', 'ex-x'); rm.type = 'button'; rm.setAttribute('aria-label', x.t + ' 즐겨찾기에서 빼기'); rm.appendChild(svgUse('i-close'));
        rm.addEventListener('click', function () { var L = lsGet('gbex-fav') || []; L.splice(i, 1); lsSet('gbex-fav', L); B.gal.textContent = ''; renderGal(); });
        row.appendChild(rm); ul.appendChild(row);
      });
      f.appendChild(ul); B.gal.appendChild(f);
    }
  }

  /* 자료 목록: 검색·거르기·카드 */
  var LVN = ['전국', '시도', '시군구', '권역', '상권'];
  function lvMatch(ds, lv) { return !lv || ds.lv.some(function (x) { return x.indexOf(lv) === 0 || (lv === '권역' && /권역|도시|특구|구분|용도/.test(x)); }); }
  function filtered() {
    var toks = st.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return C.ds.filter(function (ds) {
      if (st.cat && ds.cat !== st.cat) return false;
      if (st.org && ds.org.indexOf(st.org) < 0) return false;
      if (st.fq && ds.f !== st.fq) return false;
      if (!lvMatch(ds, st.lv)) return false;
      if (!toks.length) return true;
      var hay = (ds.nm + ' ' + ds.stat + ' ' + ds.org + ' ' + ds.cat + ' ' + (ds.tags || '') + ' ' + ds.id).toLowerCase();
      return toks.every(function (t) { return hay.indexOf(t) >= 0 || memHay(ds).indexOf(t) >= 0; }); // 지역·항목 이름(예: 구미, 강남구)으로도 찾는다
    });
  }
  function renderCat() {
    B.cat.textContent = '';
    var h = el('div', 'ex-sec-h'); h.appendChild(el('h3', null, '자료 찾기'));
    var nS = C.ds.reduce(function (a, d) { return a + (d.n || 1); }, 0);
    h.appendChild(el('p', null, '사이트가 공개하는 통계 ' + C.ds.length + '종(지역·업종·품목별 계열 ' + fmt(nS) + '개)입니다. ‘그래프에 넣기’를 누르면 위 그래프에 더해집니다(최대 ' + MAXS + '개).'));
    B.cat.appendChild(h);
    var bar = el('div', 'ex-find ec-cond'); B.cat.appendChild(bar);
    var srow = el('div', 'ex-srow'), lab = el('label', 'ex-q'); lab.appendChild(svgUse('i-search'));
    var inp = el('input'); inp.type = 'search'; inp.placeholder = '예: 물가, 아파트, 종사자, 수출, 미분양, 구미'; inp.value = st.q; inp.setAttribute('aria-label', '자료 이름·기관·통계명으로 찾기'); inp.autocomplete = 'off';
    lab.appendChild(inp); srow.appendChild(lab); bar.appendChild(srow);
    var crow = el('div', 'ex-crow'); bar.appendChild(crow);
    chips(crow, [['', '전체']].concat(C.cats.map(function (c) { return [c, c]; })), st.cat, function (v) { st.cat = v; st.more = 18; renderCat(); }, '분류');
    var frow = el('div', 'ex-frow'); bar.appendChild(frow);
    var orgs = {}; C.ds.forEach(function (d) { d.org.split('·').forEach(function (o) { orgs[o.trim()] = 1; }); });
    function sel(name, opts, v, on) { var l = el('label', 'ex-fsel'); l.appendChild(el('span', null, name)); var s = el('select', 'ec-sel'); s.setAttribute('aria-label', name); opts.forEach(function (o) { var op = new Option(o[1], o[0]); if (o[0] === v) op.selected = true; s.appendChild(op); }); s.addEventListener('change', function () { on(s.value); }); l.appendChild(s); frow.appendChild(l); return s; }
    sel('제공기관', [['', '전체']].concat(Object.keys(orgs).sort().map(function (o) { return [o, o]; })), st.org, function (v) { st.org = v; st.more = 18; renderCat(); });
    sel('지역 단위', [['', '전체']].concat(LVN.map(function (x) { return [x, x === '권역' ? '권역·도시·기타' : x]; })), st.lv, function (v) { st.lv = v; st.more = 18; renderCat(); });
    sel('주기', [['', '전체'], ['M', '월'], ['Q', '분기'], ['H', '반기'], ['Y', '연']], st.fq, function (v) { st.fq = v; st.more = 18; renderCat(); });
    var list = filtered(), cnt = el('p', 'ex-cnt', '찾은 자료 ' + list.length + '종'); frow.appendChild(cnt);
    var grid = el('div', 'ex-dsl'); B.cat.appendChild(grid);
    var draw = function () {
      grid.textContent = '';
      list.slice(0, st.more).forEach(function (ds) { grid.appendChild(dsCard(ds)); });
      if (!list.length) grid.appendChild(el('p', 'note', '찾는 자료가 없습니다. 검색어를 줄이거나 거르기를 ‘전체’로 바꿔 보세요.'));
      if (list.length > st.more) { var mb = el('button', 'btn ghost ex-more', '자료 더 보기(' + (list.length - st.more) + '종 남음)'); mb.type = 'button'; mb.addEventListener('click', function () { st.more += 24; draw(); }); grid.appendChild(mb); }
    };
    draw();
    var tmr = null;
    inp.addEventListener('input', function () { clearTimeout(tmr); tmr = setTimeout(function () { st.q = inp.value; st.more = 18; list = filtered(); cnt.textContent = '찾은 자료 ' + list.length + '종'; draw(); }, 180); });
  }
  function perTxt(ds) { return ds.p[0] === ds.p[1] ? kLab(natKey(ds.p[0], ds.f)) : kShort(natKey(ds.p[0], ds.f)) + '~' + kShort(natKey(ds.p[1], ds.f)); }
  function dsCard(ds) {
    var a = el('article', 'ex-ds'), top = el('div', 'ex-ds-top');
    top.appendChild(el('span', 'ex-tag ex-cat-' + C.cats.indexOf(ds.cat), ds.cat)); top.appendChild(el('span', 'ex-tag ex-fq', FQN[ds.f] + (ds.p[0] === ds.p[1] ? ' · 한 시점' : '')));
    a.appendChild(top);
    a.appendChild(el('h4', null, ds.nm));
    a.appendChild(el('p', 'ex-ds-src', ds.org + ' · ' + ds.stat));
    var dl = el('dl', 'ex-ds-m');
    [['기간', perTxt(ds)], ['단위', ds.rule === 'yoy' ? '%' : ds.u], [ds.dim || '지역', ds.lv.join('·') + (ds.mem.length > 1 ? ' ' + fmt(ds.mem.length) + (ds.dim ? '개' : '곳') : '')], ['묶는 방법', RULEN[ds.rule] || ds.rule]].concat(ds.sub ? [['나눔', ds.sub === 'hs' ? 'HS 품목 ' + (C.subs.hs.length - 1) + '개' : '업종 ' + fmt(C.subs[ds.sub].length) + '개']] : []).forEach(function (x) {
      var d = el('div'); d.appendChild(el('dt', null, x[0])); d.appendChild(el('dd', null, x[1])); dl.appendChild(d);
    });
    a.appendChild(dl);
    if (ds.note) a.appendChild(el('p', 'ex-ds-note', ds.note));
    var act = el('div', 'ex-ds-act'), add = el('button', 'ex-add'); add.type = 'button';
    var inUse = st.s.some(function (sp) { return sp.d === ds.id; });
    add.appendChild(svgUse('i-chart')); add.appendChild(el('span', null, st.s.length >= MAXS ? '5개 모두 찼음' : inUse ? '한 계열 더 넣기' : '그래프에 넣기'));
    add.disabled = st.s.length >= MAXS; add.setAttribute('aria-label', ds.nm + ' 그래프에 넣기');
    add.addEventListener('click', function () { addSeries(ds); });
    act.appendChild(add);
    if (ds.page) { var lk = el('a', 'ex-page', '화면에서 보기'); lk.href = ds.page; act.appendChild(lk); }
    a.appendChild(act);
    return a;
  }
  function memHay(ds) { if (ds._mh == null) ds._mh = ds.mem.map(function (m) { return memLab(ds, m) + ' ' + memShort(ds, m); }).join(' | ').toLowerCase(); return ds._mh; }
  function memByQuery(ds) { // 검색어에 지역·항목 이름이 있으면 그 구성원(예: '구미 종사자' → 구미시)
    var toks = st.q.trim().toLowerCase().split(/\s+/).filter(function (t) { return t.length >= 2; });
    for (var i = 0; i < toks.length; i++) { var t = toks[i]; if ((ds.nm + ' ' + (ds.tags || '')).toLowerCase().indexOf(t) >= 0) continue;
      var hit = ds.mem.filter(function (m) { return (memLab(ds, m) + ' ' + memShort(ds, m)).toLowerCase().indexOf(t) >= 0; }); if (hit.length) return hit[0]; }
    return null;
  }
  function defMem(ds, avoid) {
    var L = ds.mem.filter(function (m) { return !avoid || avoid.indexOf(m) < 0; }); if (!L.length) return null;
    var qm = memByQuery(ds); if (qm && L.indexOf(qm) >= 0) return qm;
    var g = Q.reg.get(), pref = [g && g !== '00' ? g : null, '37', '00', 'all', 'daegyeong'].filter(Boolean);
    for (var i = 0; i < pref.length; i++) if (L.indexOf(pref[i]) >= 0) return pref[i];
    return L[0];
  }
  function defSub(ds) { if (!ds.sub) return ''; return ds.sub === 'hs' ? 'T' : '0'; }
  function addSeries(ds, m, b) {
    if (st.s.length >= MAXS) return;
    var sp = { d: ds.id, m: m || defMem(ds), b: b != null ? b : defSub(ds) };
    st.s.push(sp); recolor();
    if (st.s.length === 1) { st.p = ''; st.u = ''; st.x = 'raw'; st.v = ds.p[0] === ds.p[1] && hasMap(ds) ? 'map' : 'line'; st.t = ''; st.k = ''; }
    sync(); renderAll();
    requestAnimationFrame(function () { Q.scrollTo(B.build); });
  }
  function hasMap(ds) { return !ds.dim && ds.mem.filter(function (m) { var g = C.geo[m]; return g && g[1] === 1 && m !== '19'; }).length >= 10; }

  /* 그래프 만들기 */
  function renderBuild() {
    B.build.textContent = '';
    if (!st.s.length) {
      var e = el('div', 'ex-empty'); e.appendChild(svgUse('i-chart'));
      var t = el('div'); t.appendChild(el('b', null, '그래프 만들기'));
      t.appendChild(el('span', null, '위 질문을 누르거나 아래 자료 찾기에서 ‘그래프에 넣기’를 누르면 여기에 그래프가 만들어집니다. 같은 자료를 지역·업종만 바꿔 최대 5개까지 견줄 수 있습니다.'));
      e.appendChild(t); B.build.appendChild(e); return;
    }
    var wrap = el('section', 'ex-panel'); B.build.appendChild(wrap);
    var hd = el('div', 'ex-panel-h'); hd.appendChild(el('h3', null, '그래프 만들기'));
    hd.appendChild(el('span', 'ex-count', '계열 ' + st.s.length + ' / ' + MAXS));
    var clr = el('button', 'lnk ex-clear', '모두 비우기'); clr.type = 'button'; clr.addEventListener('click', function () { st.s = []; st.p = st.u = st.t = st.k = ''; st.x = 'raw'; st.v = 'line'; sync(); renderAll(); });
    hd.appendChild(clr); wrap.appendChild(hd);
    var sl = el('div', 'ex-slist'); wrap.appendChild(sl);
    var needKs = st.s.some(function (sp) { var ds = BY[sp.d]; return ds.sub && ds.sub !== 'hs'; });
    (needKs ? loadKs() : Promise.resolve()).then(function () {
      st.s.forEach(function (sp, i) { sl.appendChild(seriesRow(sp, i)); });
      var opts = el('div', 'ex-opts'); wrap.appendChild(opts);
      var out = el('div', 'ex-out'); wrap.appendChild(out);
      drawOut(opts, out);
    });
  }
  function memOpts(ds, s) {
    if (ds.dim) { ds.mem.forEach(function (m) { s.appendChild(new Option(ds.mi[m], m)); }); return; }
    var groups = {}, order = [];
    ds.mem.forEach(function (m) {
      var g = C.geo[m], lv = g ? g[1] : 3, gk = lv === 0 ? '전국' : lv === 1 ? '시도' : lv === 2 ? (C.geo[g[2]] ? (C.geo[g[2]][3] || C.geo[g[2]][0]) + ' 시군구' : '시군구') : lv === 4 ? (C.geo[g[2]] ? (C.geo[g[2]][3] || '') + ' 상권' : '상권') : '권역·도시';
      if (!groups[gk]) { groups[gk] = []; order.push(gk); } groups[gk].push(m);
    });
    order.forEach(function (gk) {
      var og = document.createElement('optgroup'); og.label = gk;
      groups[gk].forEach(function (m) { var g = C.geo[m]; og.appendChild(new Option(g && g[1] === 2 && /^\d{5}$/.test(m) ? g[0] : g ? (g[1] >= 2 ? g[0].replace(/^\S+\s/, '') : g[0]) : m, m)); });
      s.appendChild(og);
    });
  }
  function subOpts(ds, s) {
    var L = C.subs[ds.sub] || [];
    L.forEach(function (c) {
      var nm = ds.sub === 'hs' ? (c === 'T' ? '전체 품목(HS 합계)' : c + ' ' + (C.hs[c] || '')) : c === '0' ? '전체 산업' : c + ' ' + ((KSN && KSN[c]) || '');
      var ind = ds.sub === 'hs' || c === '0' ? 0 : Math.max(0, c.length - 1);
      s.appendChild(new Option(' '.repeat(Math.min(ind, 4)) + nm, c));
    });
  }
  function seriesRow(sp, i) {
    var ds = BY[sp.d], row = el('div', 'ex-srow-i');
    var sw = el('span', 'ex-sw ex-c' + sp.ci); sw.setAttribute('aria-hidden', 'true'); row.appendChild(sw);
    var main = el('div', 'ex-s-main'); main.appendChild(el('b', 'ex-s-nm', ds.nm));
    main.appendChild(el('span', 'ex-s-src', ds.org + ' · ' + FQN[ds.f] + ' · ' + (ds.rule === 'yoy' ? '%' : ds.u)));
    row.appendChild(main);
    var ctl = el('div', 'ex-s-ctl');
    if (!natOnly(ds) && ds.mem.length > 1) {
      var ms = el('select', 'ec-sel ex-msel'); ms.setAttribute('aria-label', (ds.dim || '지역') + ' 고르기(계열 ' + (i + 1) + ')'); memOpts(ds, ms); ms.value = sp.m;
      ms.addEventListener('change', function () { sp.m = ms.value; var g = C.geo[sp.m]; if (g && g[1] === 1) Q.reg.set(sp.m); sync(); renderBuild(); });
      ctl.appendChild(ms);
    } else if (!natOnly(ds)) ctl.appendChild(el('span', 'ex-s-one', memLab(ds, sp.m)));
    if (ds.sub) {
      var bs = el('select', 'ec-sel ex-bsel'); bs.setAttribute('aria-label', (ds.sub === 'hs' ? '품목' : '업종') + ' 고르기(계열 ' + (i + 1) + ')'); subOpts(ds, bs); bs.value = sp.b;
      bs.addEventListener('change', function () { sp.b = bs.value; sync(); renderBuild(); });
      ctl.appendChild(bs);
    }
    row.appendChild(ctl);
    var acts = el('div', 'ex-s-act');
    if (st.s.length < MAXS && ds.mem.length > 1) {
      var more = el('button', 'lnk ex-dup', ds.dim ? '항목 더하기' : '지역 더하기'); more.type = 'button';
      more.title = '같은 자료로 ' + (ds.dim ? '다른 항목' : '다른 지역') + '을 한 계열 더 넣기';
      more.addEventListener('click', function () {
        var have = st.s.filter(function (x) { return x.d === sp.d && x.b === sp.b; }).map(function (x) { return x.m; });
        var cand = have.indexOf('00') < 0 && ds.mem.indexOf('00') >= 0 ? '00' : null;
        if (!cand) { var g = C.geo[sp.m], lv = g ? g[1] : null; cand = ds.mem.filter(function (m) { return have.indexOf(m) < 0 && (ds.dim || !C.geo[m] || C.geo[m][1] === lv); })[0] || ds.mem.filter(function (m) { return have.indexOf(m) < 0; })[0]; }
        if (!cand) return;
        st.s.splice(i + 1, 0, { d: sp.d, m: cand, b: sp.b }); recolor(); sync(); renderBuild();
      });
      acts.appendChild(more);
    }
    var rm = el('button', 'ex-x'); rm.type = 'button'; rm.setAttribute('aria-label', sName(sp) + ' 빼기'); rm.appendChild(svgUse('i-close'));
    rm.addEventListener('click', function () { st.s.splice(i, 1); recolor(); sync(); renderAll(); });
    acts.appendChild(rm); row.appendChild(acts);
    return row;
  }
  function loadAll(specs) { return Promise.all(specs.map(function (sp) { return sp ? readRaw(BY[sp.d], sp.m, sp.b).catch(function () { return null; }) : Promise.resolve(null); })); }
  function drawOut(opts, out) {
    var my = ++drawSeq, specs = st.s.slice();
    if (out.firstChild && out.querySelector('.chart-card')) out.classList.add('busy'); // 앞 그림을 흐리게 두고 바꾼다(자리 튐 없음)
    else { out.textContent = ''; out.appendChild(el('p', 'note', '자료를 불러오는 중입니다.')); }
    var need = st.x === 'share' && shareMode(specs) === 'tot' && canShare(specs);
    Promise.all([loadAll(specs), need ? loadAll(totSpecs(specs)) : Promise.resolve(null)]).then(function (res) {
      if (my !== drawSeq) return;
      var U = unitOf(specs), tots = res[1] ? totDen(specs, res[1], U) : null;
      var r = compute(specs, res[0], { U: U, tots: tots });
      r.ser.forEach(function (s) { s.short = sShort(s.sp, specs); s.lab = specs.length > 1 ? s.short : s.name; }); // 여러 계열이면 제목에 적은 공통 부분을 빼고 부른다
      options(opts, specs, r);
      out.textContent = ''; out.classList.remove('busy');
      if (st.v === 'map') return drawMap(out, specs, r);
      drawCard(out, specs, r);
    }).catch(function (e) { if (my !== drawSeq) return; out.textContent = ''; out.classList.remove('busy'); out.appendChild(el('p', 'note', '자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요. (' + e.message + ')')); });
  }
  function options(box, specs, r) {
    box.textContent = '';
    var per = labeled(box, '기간', 'ex-per'), host = el('div', 'qp-host'); per.appendChild(host);
    var pv = st.p || defPer(r.U), pm = /^p(\d+)$/.exec(pv);
    var PR = r.U === 'H' ? [[2, '최근 1년'], [6, '3년'], [10, '5년'], [20, '10년'], [40, '20년'], [0, '전체']] : null;
    if (r.K.length > 1) Q.period(host, { ts: r.K, freq: r.U, a: r.K[r.R[0]], b: r.K[r.R[1]], pre: pm ? +pm[1] : null, presets: PR, onChange: function (v) { st.p = v.pre != null ? 'p' + v.pre : v.a + '-' + v.b; sync(); redraw(); } });
    else host.appendChild(el('span', 'ex-one', r.K.length ? kLab(r.K[0]) + ' 한 시점' : '–'));
    var row = el('div', 'ex-orow'); box.appendChild(row);
    var us = unitsOf(specs), uw = labeled(row, '단위');
    if (us.length > 1) { var s = el('select', 'ec-sel'); s.setAttribute('aria-label', '시점 단위(월·분기·반기·연)'); us.forEach(function (u) { var o = new Option(UN[u], u); if (u === r.U) o.selected = true; s.appendChild(o); }); s.addEventListener('change', function () { st.u = s.value; st.p = ''; st.t = ''; st.k = ''; sync(); redraw(); }); uw.appendChild(s); }
    else uw.appendChild(el('span', 'ex-one', UN[r.U] + (specs.some(function (sp) { return BY[sp.d].rule === 'none'; }) ? '(중위값은 묶지 않음)' : '')));
    var xw = labeled(row, '값 변환');
    chips(xw, ['raw', 'yoy', 'idx', 'cum', 'share'].map(function (x) { return [x, XN[x]]; }), st.x, function (x) { st.x = x; st.k = ''; sync(); redraw(); }, '값 변환', function (x) { return xOk(x, specs) ? '' : xWhy(x); });
    if (r.x === 'idx' && r.base) {
      var kw = labeled(row, '기준 시점'), ks = el('select', 'ec-sel'); ks.setAttribute('aria-label', '지수 기준 시점(=100)');
      r.KR.forEach(function (k) { if (r.ser.every(function (s) { return s.none || s.pts.some(function (p) { return p.k === k; }); })) { var o = new Option(kLab(k), k); if (k === r.base) o.selected = true; ks.appendChild(o); } });
      ks.addEventListener('change', function () { st.k = ks.value; sync(); redraw(); }); kw.appendChild(ks);
    }
    var vw = labeled(row, '보기');
    var mapOk = hasMap(BY[specs[0].d]);
    chips(vw, ['line', 'bar', 'table', 'map'].map(function (v) { return [v, VN[v]]; }), st.v, function (v) { st.v = v; sync(); redraw(); }, '보기', function (v) { return v === 'map' && !mapOk ? '첫 계열이 17개 시도 자료일 때' : ''; });
  }
  function redraw() { var o = B.build.querySelector('.ex-opts'), out = B.build.querySelector('.ex-out'); if (o && out) drawOut(o, out); }
  function titleOf(specs) { // 같은 자료면 '자료 이름: 지역·지역', 같은 지역이면 '지역: 자료, 자료'
    if (specs.length === 1) return sName(specs[0]);
    var ds0 = BY[specs[0].d], sameD = specs.every(function (sp) { return sp.d === specs[0].d; }), sameB = specs.every(function (sp) { return (sp.b || '') === (specs[0].b || ''); }), sameM = specs.every(function (sp) { return sp.m === specs[0].m; });
    var few = function (L, j) { return L.length <= 3 ? L.join(j) : L.slice(0, 2).join(j) + ' 등 ' + L.length + '개'; };
    if (sameD && sameB) return (ds0.sub ? subLab(ds0, specs[0].b) + ' ' : '') + ds0.nm + ': ' + few(specs.map(function (sp) { return memShort(ds0, sp.m); }), '·');
    if (sameD && sameM) return (natOnly(ds0) ? '' : memShort(ds0, specs[0].m) + ' ') + ds0.nm + ': ' + few(specs.map(function (sp) { return subLab(ds0, sp.b).replace(/\([^)]*\)$/, ''); }), '·');
    if (sameM && !natOnly(ds0)) return memShort(ds0, specs[0].m) + ': ' + few(specs.map(function (sp) { var d = BY[sp.d]; return (d.sub ? subLab(d, sp.b).replace(/\([^)]*\)$/, '') + ' ' : '') + d.nm; }), ', ');
    var names = specs.map(function (sp) { return sName(sp); });
    return names.length <= 2 ? names.join(', ') : names[0] + ' 외 ' + (names.length - 1) + '개 계열';
  }
  function subOf(r) {
    var a = r.KR.length ? (r.KR.length === 1 ? kLab(r.KR[0]) : kLab(r.KR[0]) + '~' + kLab(r.KR[r.KR.length - 1])) : '';
    var rl = [], how = []; r.ser.forEach(function (s) { if (r.U !== s.ds.f && s.ds.rule !== 'none') { rl.push(s.ds.rule); how.push((s.short || s.name) + ' ' + RULEN[s.ds.rule]); } });
    var one = rl.length && rl.every(function (x) { return x === rl[0]; }), rtx = !rl.length ? '' : one ? '(' + RULEN[rl[0]] + ')' : '(' + how.join(', ') + ')'; // 분기·반기·연으로 묶은 방법
    return [a, UN[r.U] + ' 단위' + rtx, (r.x === 'idx' ? '지수(' + (r.base ? kLab(r.base) : '기준 시점') + ' = 100)' : r.x === 'share' ? '구성비(' + (r.smode === 'tot' ? '그 지역 전체 = 100' : '고른 계열 합계 = 100') + ')' : XN[r.x])].filter(Boolean).join(' · ');
  }
  function cardShell(out, title, sub) {
    var c = el('section', 'chart-card ex-card wide'); var top = el('div', 'card-top'); top.appendChild(el('h4', null, title)); c.appendChild(top);
    if (sub) c.appendChild(el('p', 'sub', sub));
    out.appendChild(c); return c;
  }
  function legend(c, ser) { var lg = el('div', 'legend ex-legend'); ser.forEach(function (s) { var sp = el('span'); sp.appendChild(el('i', 'ex-lg ex-c' + s.ci)); sp.appendChild(document.createTextNode(s.lab)); lg.appendChild(sp); }); c.appendChild(lg); }
  function noteList(c, notes) { notes.forEach(function (n) { var p = el('p', 'qc-n ex-note'); p.appendChild(svgUse('i-info')); p.appendChild(el('span', null, n)); c.appendChild(p); }); }
  function csvRows(specs, r, title) {
    var head = [['데이터 탐색기 · ' + title], [srcLine(specs)], ['보기: ' + subOf(r) + (r.forced ? ' · 단위가 서로 달라 지수로 바꿈' : '')]];
    var cols = ['기간', '기간 이름'].concat(r.ser.map(function (s) { return s.name + (s.what ? ' ' + s.what : '') + (s.x === 'idx' ? '(기준=100)' : s.sfx ? '(' + s.sfx + ')' : s.u && s.u !== '지수' ? '(' + s.u + ')' : ''); }));
    var maps = r.ser.map(function (s) { var o = {}; s.pts.forEach(function (p) { o[p.k] = p.v; }); return o; });
    var body = r.KR.map(function (k) { return [k, kLab(k)].concat(maps.map(function (m) { return m[k] == null ? '' : Math.round(m[k] * 1e6) / 1e6; })); });
    return head.concat([cols], body);
  }
  function actions(c, specs, r, title, rowsFn) {
    var top = c.querySelector('.card-top'), dl = el('span', 'ec-dls'); top.appendChild(dl);
    var b = el('button', 'csv', 'CSV'); b.type = 'button'; b.title = '그래프에 쓴 값(고른 기간·변환 그대로)을 CSV로'; b.setAttribute('aria-label', title + ' CSV 내려받기');
    b.addEventListener('click', function () { save('데이터탐색기_' + title, csvText(rowsFn())); }); dl.appendChild(b);
    var lk = el('button', 'csv ex-link', '링크 복사'); lk.type = 'button'; lk.title = '지금 고른 자료·조건이 담긴 주소를 복사';
    lk.addEventListener('click', function () {
      var url = location.origin + location.pathname + hashOf(enc());
      var done = function () { lk.textContent = '복사했습니다'; setTimeout(function () { lk.textContent = '링크 복사'; }, 2000); };
      try { navigator.clipboard.writeText(url).then(done, function () { window.prompt('주소를 복사하세요', url); }); } catch (e) { window.prompt('주소를 복사하세요', url); }
    }); dl.appendChild(lk);
    var fav = lsGet('gbex-fav') || [], h = hashOf(enc()), on = fav.some(function (x) { return x.h === h; });
    var fb = el('button', 'csv ex-favb' + (on ? ' on' : ''), on ? '★ 즐겨찾기' : '☆ 즐겨찾기'); fb.type = 'button'; fb.setAttribute('aria-pressed', on ? 'true' : 'false'); fb.title = '이 기기에 저장(다른 기기와 나누지 않음)';
    fb.addEventListener('click', function () {
      var L = lsGet('gbex-fav') || [], hh = hashOf(enc()), j = -1; L.forEach(function (x, i) { if (x.h === hh) j = i; });
      if (j >= 0) L.splice(j, 1); else var dd = new Date(); L.unshift({ h: hh, t: title, at: dd.getFullYear() + '-' + ('0' + (dd.getMonth() + 1)).slice(-2) + '-' + ('0' + dd.getDate()).slice(-2) });
      if (!lsSet('gbex-fav', L.slice(0, 20))) { fb.textContent = '이 브라우저는 저장을 막아 둠'; return; }
      var now = j < 0; fb.classList.toggle('on', now); fb.textContent = now ? '★ 즐겨찾기' : '☆ 즐겨찾기'; fb.setAttribute('aria-pressed', now ? 'true' : 'false');
    }); dl.appendChild(fb);
  }
  function drawCard(out, specs, r) {
    var title = titleOf(specs), c = cardShell(out, title, subOf(r));
    actions(c, specs, r, title, function () { return csvRows(specs, r, title); });
    var notes = r.notes.slice();
    if (r.forced) notes.unshift('고른 계열의 단위가 서로 달라 지수(' + (r.base ? kLab(r.base) : '기준 시점') + ' = 100)로 바꿔 한 축에 그렸습니다.');
    if (r.multi) notes.unshift('고른 계열의 단위가 서로 달라 계열마다 따로 그렸습니다(축을 둘 쓰지 않음).');
    if (st.x !== r.x && !r.forced) notes.push('‘' + XN[st.x] + '’ 변환은 고른 계열에 쓸 수 없어 원값으로 그렸습니다(' + xWhy(st.x) + ').');
    specs.forEach(function (sp) { var ds = BY[sp.d]; if (ds.note && notes.indexOf(ds.note) < 0 && /이어 붙이지|중위값|신고 기간|빼|범위/.test(ds.note)) notes.push(ds.nm + ': ' + ds.note); });
    var ser = r.ser.filter(function (s) { return s.pts.length; });
    var one = r.KR.length === 1 || ser.every(function (s) { return s.pts.length === 1 && s.pts[0].k === ser[0].pts[0].k; });
    legend(c, r.ser);
    if (!ser.length) { c.appendChild(el('p', 'note', '고른 기간·변환으로는 그릴 값이 없습니다. 기간을 넓히거나 변환을 바꿔 보세요.')); }
    else if (st.v === 'table') tableBox(c, r, true);
    else if (one) { var bx = el('div', 'chart'); c.appendChild(bx); hbars(bx, ser.map(function (s) { return { label: s.short, v: s.pts[0].v, ci: s.ci }; }), { fmt: function (v) { return vt(v, ser[0]); }, aria: title, name: kLab(ser[0].pts[0].k) }); if (st.v === 'line') notes.push('한 시점 자료라 막대로 그렸습니다.'); }
    else if (r.multi) {
      var grid = el('div', 'ex-multi'); c.appendChild(grid);
      ser.forEach(function (s) { var m = el('div', 'ex-mini'); m.appendChild(el('p', 'ex-mini-t', s.short + (s.sfx ? ' (' + s.sfx + ')' : s.u && s.u !== '지수' ? ' (' + s.u + ')' : ''))); var bx2 = el('div', 'chart'); m.appendChild(bx2); grid.appendChild(m); (st.v === 'bar' ? barChart : lineChart)(bx2, [s], { U: r.U, h: 190, ends: false, aria: s.name }); });
    } else {
      var bx3 = el('div', 'chart'); c.appendChild(bx3);
      var ref = r.x === 'idx' ? 100 : null;
      if (st.v === 'bar') { var K = {}; ser.forEach(function (s) { s.pts.forEach(function (p) { K[p.k] = 1; }); }); var kk = Object.keys(K).sort(); if (kk.length > 60) { var cut = kk[kk.length - 60]; notes.push('막대는 최근 60개 시점(' + kLab(cut) + '부터)만 그렸습니다. 표·CSV에는 고른 기간 전체가 있습니다.'); ser = ser.map(function (s) { var o = {}; for (var k in s) o[k] = s[k]; o.pts = s.pts.filter(function (p) { return p.k >= cut; }); return o; }); } barChart(bx3, ser, { U: r.U, aria: title, ref: ref }); }
      else lineChart(bx3, ser, { U: r.U, ref: ref, refLab: r.x === 'idx' && r.base ? kLab(r.base) + ' = 100' : '', aria: title });
    }
    noteList(c, notes);
    var lines = readings(r);
    if (window.GBR) GBR.box(c, lines);
    if (st.v !== 'table' && ser.length) tableBox(c, r, false);
    var src = el('p', 'src', srcLine(specs) + '. 데이터 탐색기에서 ' + subOf(r) + '로 계산.'); c.appendChild(src);
    c._rep = { src: srcLine(specs).replace(/^자료: /, ''), note: subOf(r) };
    c.__gbex = { cfg: { s: specs.map(function (sp) { return [sp.d, sp.m, sp.b || '']; }), p: st.p || defPer(r.U), u: r.U, x: st.x, k: st.k || '', v: st.v }, lines: lines };
    LAST = { title: title, r: r, lines: lines, csv: function () { return csvRows(specs, r, title); }, card: c };
  }
  function tableBox(c, r, open) {
    var ser = r.ser, maps = ser.map(function (s) { var o = {}; s.pts.forEach(function (p) { o[p.k] = p.v; }); return o; });
    var ks = r.KR.slice().reverse(), rows = open ? ks : ks.slice(0, 12);
    var host = c;
    if (!open) { var d = el('details', 'tview'); d.appendChild(el('summary', null, '표로 보기(최근 12개 시점, 전체는 CSV)')); c.appendChild(d); host = d; }
    var wrap = el('div', 'mini-wrap' + (open ? ' ex-tbl' : '')), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    [UN[r.U] === '연' ? '연도' : '시점'].concat(ser.map(function (s) { return s.short + (s.sfx ? ' (' + s.sfx + ')' : ''); })).forEach(function (x, i) { var e = el('th', i ? 'num' : null, x); e.scope = 'col'; tr.appendChild(e); });
    th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody');
    rows.forEach(function (k) { var rr = el('tr'); rr.appendChild(el('td', null, kLab(k))); maps.forEach(function (m, i) { rr.appendChild(el('td', 'num', m[k] == null ? '–' : fmt(m[k], ser[i].d))); }); bd.appendChild(rr); });
    tb.appendChild(bd); wrap.appendChild(tb); host.appendChild(wrap);
    if (open) c._tbl = { head: [UN[r.U] === '연' ? '연도' : '시점'].concat(ser.map(function (s) { return s.short + (s.sfx ? '(' + s.sfx + ')' : ''); })), rows: rows.map(function (k) { return [kLab(k)].concat(maps.map(function (m, i) { return m[k] == null ? '–' : fmt(m[k], ser[i].d); })); }) };
  }

  /* ───── 17개 시도 지도 ───── */
  var SIDO17 = ['11', '21', '22', '23', '24', '25', '26', '29', '31', '32', '33', '34', '35', '36', '37', '38', '39'];
  function mapMembers(ds) { return ds.mem.filter(function (m) { return SIDO17.indexOf(m) >= 0 || m === '19' || m === '00'; }); }
  function mapPeriod(vals, KR) { // 기본: 고른 기간에서 시도 값이 가장 많이 있는 마지막 시점
    var best = null, bn = -1;
    KR.forEach(function (k) { var n = mapItems(vals, k).length; if (n >= bn && n > 0) { bn = n; best = k; } });
    var cands = KR.filter(function (k) { return mapItems(vals, k).length >= Math.max(1, bn - 1); });
    return cands.length ? cands[cands.length - 1] : best;
  }
  function drawMap(out, specs, r) {
    var sp0 = specs[0], ds = BY[sp0.d], mm = mapMembers(ds);
    var mspecs = mm.map(function (m) { return { d: sp0.d, m: m, b: sp0.b, ci: 1 }; });
    var need = r.x === 'share' && ds.sub;
    var my = drawSeq;
    out.appendChild(el('p', 'note', '17개 시도 자료를 불러오는 중입니다.'));
    Promise.all([loadAll(mspecs), need ? loadAll(totSpecs(mspecs)) : Promise.resolve(null)]).then(function (res) {
      if (my !== drawSeq) return;
      out.textContent = '';
      var U = r.U, raws = res[0], vals = {}, x = r.x, KR = r.KR, rng = KR.length ? KR[0] + '-' + KR[KR.length - 1] : '';
      var tots = res[1] ? totDen(mspecs, res[1], U) : null;
      // 지도는 시도마다 따로 계산한다: 지수는 모든 시도 같은 기준 시점, 구성비는 업종·품목 자료면 그 시도 전체 대비, 아니면 시도 합계 대비
      var xs = x === 'share' && !ds.sub ? 'raw' : x;
      mm.forEach(function (m, i) { var q = compute([mspecs[i]], [raws[i]], { U: U, x: xs, p: rng, k: r.base || '', strict: true, tots: tots ? [tots[i]] : null }), o = {}; q.ser[0].pts.forEach(function (p) { o[p.k] = p.v; }); vals[m] = o; });
      var meta = dispMeta(xs, ds); meta.x = xs;
      if (x === 'share' && !ds.sub) {
        delete vals['00'];
        var den = {}; KR.forEach(function (k) { var it = mapItems(vals, k), full = it.length && it.reduce(function (a, z) { return a + z.ids.length; }, 0) === 17; if (full) den[k] = it.reduce(function (a, z) { return a + z.v; }, 0); });
        Object.keys(vals).forEach(function (m) { var o = {}; Object.keys(vals[m]).forEach(function (k) { if (den[k] > 0) o[k] = cl(vals[m][k] / den[k] * 100); }); vals[m] = o; });
        meta = dispMeta('share', ds); meta.x = 'share';
      }
      var t = st.t && KR.indexOf(st.t) >= 0 ? st.t : mapPeriod(vals, KR);
      var title = memName(ds, sp0.b) + (meta.what ? ' ' + meta.what : ''), c = cardShell(out, title + ' 지도', (t ? kLab(t) : '') + ' · ' + subOf(r).split(' · ').slice(1).join(' · '));
      var rowsFn = function () { return mapCsv(ds, sp0, vals, KR, meta, title, r); };
      actions(c, specs, r, title + '_지도', rowsFn);
      if (!t) { c.appendChild(el('p', 'note', '고른 기간·변환으로는 시도 값이 없습니다.')); return; }
      var pk = labeled(c, '지도 시점', 'ex-mper'), ps = el('select', 'ec-sel'); ps.setAttribute('aria-label', '지도 시점');
      KR.slice().reverse().forEach(function (k) { var n = mapItems(vals, k).length; if (!n) return; var o = new Option(kLab(k) + ' (' + n + '곳)', k); if (k === t) o.selected = true; ps.appendChild(o); });
      ps.addEventListener('change', function () { st.t = ps.value; sync(); redraw(); }); pk.appendChild(ps);
      var items = mapItems(vals, t), sgn = items.some(function (it) { return it.v < 0; }) || meta.kind === 'signed' || (r.x === 'yoy' && meta.kind !== 'amount');
      var cls = classer(items.map(function (it) { return it.v; }), sgn, meta.d, meta.sfx);
      var grid = el('div', 'ex-mapgrid'); c.appendChild(grid);
      var mb = el('div', 'map-box ex-mapbox'); grid.appendChild(mb);
      var side = el('div', 'ex-mapside'); grid.appendChild(side);
      var leg = el('div', 'legend map-legend ex-maplg'); cls.legend.forEach(function (x) { var s2 = el('span'); s2.appendChild(el('i', x[0])); s2.appendChild(document.createTextNode(x[1])); leg.appendChild(s2); });
      var na = el('span'); na.appendChild(el('i', 'ch-na')); na.appendChild(document.createTextNode('값 없음')); leg.appendChild(na);
      c.insertBefore(leg, grid);
      var sel = {}; specs.forEach(function (sp) { if (sp.d === sp0.d && sp.b === sp0.b) sel[sp.m] = 1; });
      getJ('data/region/map/kr.json').then(function (geo) {
        if (!window.GBX || !GBX.drawMap) { mb.appendChild(el('p', 'note', '지도 그리기 도구를 불러오지 못했습니다.')); return; }
        GBX.drawMap(mb, { w: geo.w, h: geo.h, items: geo.sido.map(function (s2) {
          var it = items.filter(function (z) { return z.ids.indexOf(s2.id) >= 0; })[0], g = C.geo[s2.id];
          return { id: s2.id, d: s2.d, x: s2.x, y: s2.y, label: g[3], cls: it ? cls.of(it.v) : 'ch-na', current: !!sel[s2.id], aria: g[0] + (it ? ' ' + vt(it.v, meta) : ' 값 없음'),
            tip: function () { return { title: it ? it.name : g[0], rows: [[kLab(t), it ? vt(it.v, meta) : '값 없음']].concat(it && it.ids.length > 1 ? [['공표 단위', '광주·전남 합산']] : []) }; } };
        }) });
      }).catch(function () { mb.appendChild(el('p', 'note', '지도를 불러오지 못했습니다.')); });
      var srt = items.slice().sort(function (a, b) { return rd(b.v, meta.d) - rd(a.v, meta.d); }), mx = Math.max.apply(null, srt.map(function (z) { return Math.abs(z.v); })) || 1;
      side.appendChild(el('p', 'cmp-t', kLab(t) + ' · 높은 순'));
      var lb = el('div', 'cmp-bars'); side.appendChild(lb);
      srt.forEach(function (it) {
        var row = el('div', 'cmp-bar' + (it.ids.some(function (id) { return sel[id]; }) ? ' on' : '')); row.appendChild(el('span', 'cmp-n', it.short));
        var tr2 = el('span', 'cmp-track'), fl = el('span', 'cmp-fill g1'); fl.style.width = (Math.abs(it.v) / mx * 100) + '%'; if (it.v < 0) fl.classList.add('neg'); tr2.appendChild(fl); row.appendChild(tr2);
        row.appendChild(el('span', 'cmp-v', vt(it.v, meta))); lb.appendChild(row);
      });
      var nat = vals['00'] && vals['00'][t];
      if (nat != null) side.appendChild(el('p', 'ex-nat', '전국 ' + vt(nat, meta)));
      var lines = mapReadings(items, t, meta, nat, specs, sp0, title);
      if (window.GBR) GBR.box(c, lines);
      var tbl = el('details', 'tview'); tbl.appendChild(el('summary', null, '표로 보기')); var wr = el('div', 'mini-wrap'), tb = el('table', 'mini'), th = el('thead'), trh = el('tr');
      ['시도', kLab(t)].forEach(function (x, i) { var e = el('th', i ? 'num' : null, x); e.scope = 'col'; trh.appendChild(e); }); th.appendChild(trh); tb.appendChild(th);
      var bd = el('tbody'); srt.forEach(function (it) { var rr = el('tr'); rr.appendChild(el('td', null, it.short)); rr.appendChild(el('td', 'num', vt(it.v, meta))); bd.appendChild(rr); }); if (nat != null) { var rn = el('tr'); rn.appendChild(el('td', null, '전국')); rn.appendChild(el('td', 'num', vt(nat, meta))); bd.appendChild(rn); }
      tb.appendChild(bd); wr.appendChild(tb); tbl.appendChild(wr); c.appendChild(tbl);
      var notes = r.notes.filter(function (n) { return /일부 달/.test(n); }); if (items.some(function (it) { return it.ids.length > 1; })) notes.push('광주·전남은 이 자료가 ‘전남광주’ 하나로 공표한 값이라 두 지역을 같은 색으로 칠했습니다.');
      if (r.x === 'share' && !ds.sub) notes.push('구성비는 17개 시도 합계 = 100 기준입니다.');
      noteList(c, notes);
      c.appendChild(el('p', 'src', srcLine([sp0]) + '. 색 구간은 ' + cls.how + '.'));
      c._rep = { src: srcLine([sp0]).replace(/^자료: /, ''), note: kLab(t) + ' 기준' };
      c.__gbex = { cfg: { s: specs.map(function (sp) { return [sp.d, sp.m, sp.b || '']; }), p: st.p || defPer(r.U), u: r.U, x: st.x, k: st.k || '', v: 'map', t: t }, lines: lines };
      LAST = { title: title, r: r, lines: lines, csv: rowsFn, card: c, map: { t: t, vals: vals } };
    }).catch(function (e) { if (my !== drawSeq) return; out.textContent = ''; out.appendChild(el('p', 'note', '지도 자료를 불러오지 못했습니다. (' + e.message + ')')); });
  }
  function memName(ds, b) { var sl = subLab(ds, b); return (sl ? sl + ' · ' : '') + ds.nm; }
  function mapItems(vals, t) { // 17개 시도(광주·전남이 '전남광주' 하나로만 있으면 두 곳을 한 값으로)
    var out = [];
    SIDO17.forEach(function (m) {
      if (vals[m] && vals[m][t] != null) out.push({ ids: [m], v: vals[m][t], name: C.geo[m][0], short: C.geo[m][3] });
    });
    if (vals['19'] && vals['19'][t] != null && !out.some(function (it) { return it.ids[0] === '24' || it.ids[0] === '36'; })) out.push({ ids: ['24', '36'], v: vals['19'][t], name: '전남광주통합특별시(광주·전남)', short: '전남광주' });
    return out;
  }
  function classer(vals, signed, d, sx) {
    var a = vals.slice().sort(function (x, y) { return x - y; }), f = function (v) { return fmt(v, d) + (sx || ''); };
    if (signed) {
      var mx = Math.max.apply(null, a.map(Math.abs)) || 1, s3 = mx / 3;
      var of = function (v) { if (rd(v, d) === 0) return 'ch-mid'; var k = Math.max(1, Math.min(3, Math.ceil(Math.abs(v) / s3 - 1e-9))); return (v < 0 ? 'ch-n' : 'ch-p') + k; };
      return { of: of, how: '0을 가운데 두고 가장 큰 절댓값(' + f(mx) + ')까지를 양쪽 3구간으로 나눔', legend: [['ch-n3', '−' + f(mx)], ['ch-n2', ''], ['ch-n1', ''], ['ch-mid', '0'], ['ch-p1', ''], ['ch-p2', ''], ['ch-p3', '+' + f(mx)]] };
    }
    var q = function (p) { var i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); };
    var br = [q(0.2), q(0.4), q(0.6), q(0.8)], ed = [a[0]].concat(br, [a[a.length - 1]]);
    return { of: function (v) { var k = 1; br.forEach(function (b) { if (v > b) k++; }); return 'ch-s' + k; }, how: '시도 값을 5분위(20%씩)로 나눔',
      legend: [1, 2, 3, 4, 5].map(function (k) { return ['ch-s' + k, k === 1 ? f(ed[0]) + '~' : k === 5 ? '~' + f(ed[5]) : '']; }) };
  }
  function mapReadings(items, t, meta, nat, specs, sp0, title) {
    var L = [], srt = items.slice().sort(function (a, b) { return rd(b.v, meta.d) - rd(a.v, meta.d); });
    if (srt.length >= 4) L.push(kLab(t) + ' ' + title + ' 상위: ' + srt.slice(0, 3).map(function (it) { return it.short + '(' + vt(it.v, meta) + ')'; }).join(', ') + ' · 가장 낮은 곳: ' + srt[srt.length - 1].short + '(' + vt(srt[srt.length - 1].v, meta) + ')');
    if (nat != null && srt.length && meta.kind === 'amount' && nat > 0) L.push('전국 ' + vt(nat, meta) + ' · 1위 ' + srt[0].short + ' 비중 ' + fmt(srt[0].v / nat * 100, 1) + '%'); // 더해지는 값(건수·금액)은 전국과 크기를 견주지 않는다
    else if (nat != null) { var hi = srt.filter(function (it) { return rd(it.v, meta.d) > rd(nat, meta.d); }).length; L.push('전국 ' + vt(nat, meta) + ' · 전국보다 높은 곳 ' + hi + '곳(값이 있는 ' + srt.length + '곳 가운데)'); }
    specs.forEach(function (sp) {
      if (sp.d !== sp0.d || sp.b !== sp0.b) return;
      var it = srt.filter(function (z) { return z.ids.indexOf(sp.m) >= 0; })[0]; if (!it) return;
      var rk = 1 + srt.filter(function (z) { return rd(z.v, meta.d) > rd(it.v, meta.d); }).length;
      if (!L.some(function (x) { return x.indexOf(it.short + ':') === 0; })) L.push(it.short + ': ' + srt.length + '곳 가운데 ' + rk + '위(' + vt(it.v, meta) + ')');
    });
    return L;
  }
  function mapCsv(ds, sp0, vals, KR, meta, title, r) {
    var mem = Object.keys(vals).filter(function (m) { return Object.keys(vals[m]).length; });
    var head = [['데이터 탐색기 · ' + title + ' 지도'], [srcLine([sp0])], ['보기: ' + subOf(r)]];
    var cols = ['기간', '기간 이름'].concat(mem.map(function (m) { return C.geo[m][0] + (meta.sfx ? '(' + meta.sfx + ')' : ''); }));
    return head.concat([cols], KR.map(function (k) { return [k, kLab(k)].concat(mem.map(function (m) { var v = vals[m][k]; return v == null ? '' : Math.round(v * 1e6) / 1e6; })); }));
  }

  /* 보고서(한글) 띠 */
  function renderRep() {
    B.rep.textContent = '';
    if (!st.s.length || !window.GBX || !GBX.reportButton) return;
    GBX.reportButton(B.rep, '이 그래프를 보고서로 저장(한글, 그래프·해설 포함)', function () {
      var c = LAST && LAST.card; if (!c || !c.isConnected) throw new Error('그래프를 먼저 그려 주세요.');
      return GBX.pageReport({ title: '데이터 탐색기: ' + LAST.title, sub: c.querySelector('.sub') ? c.querySelector('.sub').textContent : '', root: B.build,
        figH: '그래프와 그래프 읽기', notes: Array.prototype.slice.call(c.querySelectorAll('.ex-note span')).map(function (x) { return x.textContent; }) });
    });
  }

  /* ───── 밖으로 ───── */
  function show(param) {
    root = document.getElementById('explorer-root'); if (!root) return;
    var q = Q.hq(param || '');
    loadCat().then(function () {
      var fromQ = q.s != null; if (fromQ) fromHash(q);
      renderAll();
      if (fromQ && window.scrollY > 0 && st.s.length) requestAnimationFrame(function () { Q.scrollTo(B.build); }); // 같은 화면에서 질문 카드를 누르면 그래프로
      document.title = '데이터 탐색기 · 박종혁의 지역산업·공간정보 스마트 분석';
    }).catch(function (e) { root.textContent = ''; root.appendChild(el('p', 'note', '자료 목록을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요. (' + e.message + ')')); });
  }
  function homeGallery() { Array.prototype.forEach.call(document.querySelectorAll('[data-ex-gallery]'), function (h) { gallery(h, +h.getAttribute('data-n') || 0); }); }
  window.GBEX = {
    show: show, presets: PRESETS,
    dump: function () { if (!LAST) return null; return { title: LAST.title, U: LAST.r.U, x: LAST.r.x, forced: LAST.r.forced, multi: LAST.r.multi, base: LAST.r.base, lines: LAST.lines, map: LAST.map || null, csv: csvText(LAST.csv()), ser: LAST.r.ser.map(function (s) { return { name: s.name, u: s.u, d: s.d, t: s.pts.map(function (p) { return p.k; }), v: s.pts.map(function (p) { return p.v; }) }; }) }; }
  };
  homeGallery();
  var h0 = location.hash.slice(1); try { h0 = decodeURIComponent(h0); } catch (e) { /* 그대로 */ }
  if (h0 === 'explorer' || h0.indexOf('explorer/') === 0) show(h0.slice(9));
})();
