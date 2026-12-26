/* 지역산업 분석 — 전국·시도·시군구를 고르면 통계를 그래프와 표로 보여 준다 */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var $ = V.$, el = V.el, fmt = V.fmt, signed = V.signed, S = V.S, T = V.T;

  var BASE = 'data/region/';
  var IDX = null, KSIC = null, BY = {}, FILES = {}, REQ = {};
  var st = { rid: null, ds: null, node: '0', si: 1, mm: 'lq', lvl: null, cmp: null, cds: null, clv: 1, span: 5, vs: null, mapLvl: 1, y0: null, y1: null, lper: 'p0' };
  var DS = {
    est: { name: '전국사업체조사', org: '국가데이터처', tbl: 'DT_1K52F01', series: ['사업체수', '종사자수'], unit: ['개', '명'],
      scope: '1인 이상 모든 사업체 · 산업 세세분류까지' },
    mmc: { name: '광업·제조업조사', org: '국가데이터처', tbl: 'DT_1FS1101', series: ['사업체수', '종사자수', '출하액', '부가가치'], unit: ['개', '명', '백만 원', '백만 원'],
      scope: '종사자 10명 이상 광업·제조업 사업체 · 세세분류까지 · 2016~2019년은 제11차 산업분류로 다시 분류해 공표한 표(DT_1FS1101_R)' },
    moel: { name: '사업체노동실태현황', org: '고용노동부', tbl: 'DT_118N_SAUPM78', series: ['사업체수', '종사자수'], unit: ['개', '명'],
      scope: '임금근로자 등이 1명 이상 있는 사업체(자영업자·무급가족만 있는 곳과 공공행정 제외) · 대분류와 제조업 중분류' },
    gbs: { name: '경상북도 사업체조사', org: '경상북도', tbl: 'DT_H10005', series: ['사업체수', '종사자수'], unit: ['개', '명'],
      scope: '경상북도 시군 · 산업 소분류까지' }
  };
  var ORDER = [['est', 'mmc', 'moel'], ['est', 'mmc', 'moel', 'gbs'], ['moel', 'mmc', 'gbs']];
  var SHORT_LEVEL = ['전국', '시도', '시군구'];
  var GCOL = { sudo: 1, dongnam: 2, daegyeong: 3, jungbu: 4, honam: 5, '32': 6, '35': 7, '39': 8 };

  /* ───── 자료 불러오기 ───── */
  function get(path) {
    if (!REQ[path]) {
      REQ[path] = window.GB && GB.json ? GB.json(BASE + path, { cache: 'no-cache' }) : fetch(BASE + path, { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error(path + ' ' + r.status);
        return r.json();
      });
      REQ[path].catch(function () { delete REQ[path]; });
    }
    return REQ[path];
  }
  function cmpFile(ds, par, node) { return 'c/' + ds + '-' + par + (node && node.length >= 4 ? '-x' : '') + '.json'; }
  /* ───── 묶음 업종: 세세분류 등 여러 코드를 합산해 한 업종(코드 '@')처럼 분석한다(예: 첨단모빌리티) ───── */
  var GRP = { codes: [], name: '', sig: '', est: true }; // est: 공표되지 않은 단계·해를 상위 업종 × 구성비로 보완 추정
  function isAnc(p, c) { for (var x = parentOf(c); x != null && x !== '0'; x = parentOf(x)) if (x === p) return true; return false; }
  function grpClean(codes) { // 같은 코드·하위 코드가 상위 코드와 함께 있으면 빼서 이중 합산을 막는다
    var u = codes.filter(function (c, i) { return c && c !== '0' && c !== '@' && KSIC[c] !== undefined && codes.indexOf(c) === i; });
    return u.filter(function (c) { return !u.some(function (p) { return p !== c && isAnc(p, c); }); }).sort();
  }
  function grpSet(codes, name, est) {
    GRP.codes = grpClean(codes); GRP.name = (name || '').replace(/[;:,]/g, ' ').replace(/\s+/g, ' ').trim() || '선택 업종 묶음';
    GRP.est = est !== false; GRP.sig = GRP.codes.join(',') + '|' + GRP.name + '|' + (GRP.est ? 1 : 0); KSIC['@'] = GRP.name;
  }
  // 블록에 묶음 값('@')을 넣는다. 구성 업종 값은 ① 그 해에 그 단계가 공표되면 공표값(비공개면 빼고 적어 둠),
  // ② 공표되지 않은 단계·해(시군구의 세분류·세세분류, 2020~2022년의 세분류·세세분류)는 보완 추정을 켠 경우
  //    그 해에 공표된 가장 가까운 상위 업종 값 × 구성비(구성 업종 ÷ 상위 업종, 전국사업체조사)로 추정한다.
  //    구성비는 시군구는 소속 시도, 그 밖은 그 지역 자신의 값이며, 그 해 값이 없으면 가장 가까운 해의 비를 쓴다.
  // 광업·제조업조사는 출하액·부가가치를 추정하지 않고, 한 업종이라도 비공개면 그 해는 비공개로 둔다.
  function grpInject(b, ds, id) {
    var def = function (k, val) { Object.defineProperty(b, k, { value: val, enumerable: false, configurable: true, writable: true }); };
    def('__g', GRP.sig); def('__gmiss', []); def('__gest', []); // 지난 묶음의 비공개·추정 목록이 남지 않게
    var cs = GRP.codes, ys = IDX.years[ds] || [], strict = ds === 'mmc';
    var any = cs.length > 0 && Object.keys(b).length > 0, first = Object.keys(b).filter(function (k) { return b[k] && b[k][0]; })[0];
    if (!any || !first) { if (b['@']) delete b['@']; b._kids['@'] = []; return; }
    var ns = b[first].length, yl = b[first][0].length, pub = {};
    function lvPub(len, yi) { var k = len + '|' + yi; if (!(k in pub)) pub[k] = Object.keys(b).some(function (c) { return c.length === len && b[c][1] && b[c][1][yi] != null; }); return pub[k]; }
    var R = BY[id], srcId = R && R.level === 2 && !isGroup(R) ? R.parent : id, sb = FILES[srcId] && FILES[srcId].est, sys = IDX.years.est || [];
    function share(c, a, si, y) {
      if (!sb || !sb[c] || !sb[a] || !sb[c][si]) return null;
      var best = null;
      sys.forEach(function (yy, k) { var x = sb[c][si][k], t = sb[a][si][k]; if (x != null && t) { var d = Math.abs(yy - y); if (!best || d < best.d || (d === best.d && yy > best.y)) best = { s: x / t, y: yy, d: d }; } });
      return best;
    }
    // 공표 단계: 값(null이면 비공개), 목록에 없으면 그 업종 사업체 없음(0). 미공표 단계: 상위 업종 × 구성비. 상위 업종도 없으면 계산 불가(none)
    function val(c, si, yi) {
      if (lvPub(c.length, yi)) return b[c] && b[c][si] ? { v: b[c][si][yi] } : { v: 0 };
      if (strict || !GRP.est) return { v: null, none: true };
      for (var a = parentOf(c); a && a !== '0'; a = parentOf(a)) if (lvPub(a.length, yi)) {
        if (!b[a] || !b[a][si]) return { v: 0 };
        if (b[a][si][yi] == null) continue; // 상위 업종도 비공개면 한 단계 더 위로
        var sh = share(c, a, si, ys[yi]); if (!sh) return { v: null }; // 구성비를 못 구하면 비공개처럼 빼고 적어 둔다
        return { v: b[a][si][yi] * sh.s, est: { c: c, a: a, sy: sh.y } };
      }
      return { v: null, none: true };
    }
    var sum = [], miss = [], gest = [], ok = false;
    for (var si = 0; si < ns; si++) {
      sum.push([]);
      for (var y = 0; y < yl; y++) {
        var t = 0, nul = [], est = [], none = 0;
        cs.forEach(function (c) { var r = val(c, si, y); if (r.v == null) { nul.push(c); if (r.none) none++; } else { t += r.v; if (r.est) est.push(r.est); } });
        var bad = nul.length === cs.length || (strict && nul.length) || none > 0;
        sum[si].push(bad ? null : Math.round(t));
        if (!bad) ok = true;
        if (si === 1) { miss[y] = nul; gest[y] = est; }
      }
    }
    if (!ok) { if (b['@']) delete b['@']; b._kids['@'] = []; def('__gneed', sb ? null : srcId); return; }
    def('@', sum); def('__gmiss', miss); def('__gest', gest); def('__gsrc', srcId); def('__gneed', sb ? null : srcId);
    b._kids['@'] = cs.filter(function (c) { return b[c]; });
  }
  // 비교 파일(지역별 마지막 해 값과 종사자 연도별 값)에서 묶음 값을 만든다(순위·지역 분포용). 세분 업종은 -x 파일에 있어 함께 읽는다.
  // 지역끼리 견줄 때 구성 업종이 비공개인 지역은 비공개로 둔다(일부만 더한 값으로 순위를 매기지 않음).
  // 공표되지 않은 단계(시군구의 세세분류 등)·해는 블록과 같은 방식으로 상위 업종 × 구성비로 추정한다(시군구끼리는 소속 시도의 구성비, 시도끼리는 그 지역 자신의 다른 해 구성비).
  function getCmp(ds, par, node, partial) { // partial: 비공개 업종은 빼고 더하고 그 수를 '@m'(연도별)에 적는다(견줄 지역 표용)
    if (node !== '@') return get(cmpFile(ds, par, node));
    var deep = GRP.codes.some(function (c) { return c.length >= 4; });
    return Promise.all([get(cmpFile(ds, par, '0')), deep ? get('c/' + ds + '-' + par + '-x.json').catch(function () { return null; }) : null]).then(function (two) {
      var base = two[0], xf = two[1], out = {}, ys = IDX.years[ds] || [], sys = IDX.years.est || [], strict = ds === 'mmc';
      var sb = /^\d{2}$/.test(par) && par !== '00' && FILES[par] && FILES[par].est ? FILES[par].est : null;
      Object.keys(base).forEach(function (id) {
        var d = {}; Object.keys(base[id]).forEach(function (k) { d[k] = base[id][k]; }); if (xf && xf[id]) Object.keys(xf[id]).forEach(function (k) { d[k] = xf[id][k]; });
        out[id] = d;
        if (!d['0'] && d.T && /전체/.test((KSIC && KSIC.T) || '')) { d['0'] = d.T; delete d.T; } // 경상북도 사업체조사 총계 'T'는 대분류 T와 섞지 않는다
        var any = Object.keys(d).filter(function (k) { return d[k]; })[0]; if (!any) return;
        var n = d[any].length, li = ys.length - 1;
        var lvSer = function (len, y) { return Object.keys(d).some(function (k) { return k.length === len && k !== '0' && d[k] && d[k][n - 1] && d[k][n - 1][y] != null; }); };
        var lvLast = function (len, si) { return Object.keys(d).some(function (k) { return k.length === len && k !== '0' && d[k] && d[k][si] != null; }); };
        // 구성비: 시군구끼리는 소속 시도의 전국사업체조사, 시도끼리는 그 지역 자신의 종사자 연도별 값에서 가장 가까운 해
        var share = function (c, a, si, y) {
          var best = null;
          if (sb) { if (!sb[c] || !sb[a]) return null; sys.forEach(function (yy, k) { var x = sb[c][si][k], t = sb[a][si][k]; if (x != null && t) { var dd = Math.abs(yy - y); if (!best || dd < best.d || (dd === best.d && yy > best.y)) best = { s: x / t, y: yy, d: dd }; } }); }
          else if (d[c] && d[a] && d[c][n - 1] && d[a][n - 1]) ys.forEach(function (yy, k) { var x = d[c][n - 1][k], t = d[a][n - 1][k]; if (x != null && t) { var dd = Math.abs(yy - y); if (!best || dd < best.d || (dd === best.d && yy > best.y)) best = { s: x / t, y: yy, d: dd }; } });
          return best ? best.s : null;
        };
        var one = function (c, getV, pubLv, si, y) { // 공표 단계면 그 값(비공개면 null), 아니면 상위 업종 × 구성비
          if (pubLv(c.length)) return d[c] ? getV(c) : 0;
          if (strict || !GRP.est) return null;
          for (var a = parentOf(c); a && a !== '0'; a = parentOf(a)) if (pubLv(a.length)) { if (!d[a]) return 0; var av = getV(a); if (av == null) continue; var sh = share(c, a, si, y); return sh == null ? null : av * sh; }
          return null;
        };
        var g = [];
        for (var k = 0; k < n - 1; k++) {
          var t = 0, ok = true, inc = 0;
          GRP.codes.forEach(function (c) { var x = one(c, function (q) { return d[q][k]; }, function (len) { return lvLast(len, k); }, k, ys[li]); if (x == null) { if (!(partial && lvLast(c.length, k) && d[c] && d[c][k] == null)) ok = false; } else { t += x; inc++; } });
          g.push(ok && inc ? Math.round(t) : null);
        }
        var sum = [], mis = [];
        for (var y = 0; y < ys.length; y++) {
          var t2 = 0, ok2 = true, inc2 = 0, m2 = 0;
          GRP.codes.forEach(function (c) { var x = one(c, function (q) { return d[q][n - 1] ? d[q][n - 1][y] : null; }, function (len) { return lvSer(len, y); }, 1, ys[y]); if (x == null) { if (partial && lvSer(c.length, y) && d[c] && d[c][n - 1] && d[c][n - 1][y] == null) m2++; else ok2 = false; } else { t2 += x; inc2++; } });
          sum.push(ok2 && inc2 ? Math.round(t2) : null); mis.push(m2);
        }
        g.push(sum); d['@'] = g; if (partial) d['@m'] = mis;
      });
      return out;
    });
  }
  function region(id) { return get('r/' + id + '.json').then(function (d) { FILES[id] = d; return d; }); }

  /* ───── 산업 분류 ───── */
  function parentOf(c) { if (c === '0') return null; var n = c.length; return n === 1 ? '0' : n === 3 ? c.charAt(0) : c.slice(0, n - 1); } // 묶음 '@'의 상위는 전체 산업
  function kname(c, ds) {
    if (c === '0') return ds === 'mmc' ? '광업·제조업 전체' : '전체 산업';
    return (KSIC[c] || c).replace(/\s*\(\d+~?\d*\)$/, '');
  }
  function kcode(c) { return c === '0' ? '' : c === '@' ? '묶음' : c.length === 1 ? c : c.slice(1); }
  var HQ_N = 5000; // 이 이상이면 본사 일괄 신고일 수 있다고 표시(* 표시)
  var NPS_HQ = '국민연금은 사업장 단위로 신고되어 지사·발전소 등 다른 지역 근무 인력이 본사 소재지에 집계될 수 있습니다.';
  var FIX_MSG = '원자료 업종코드가 실제 주된 사업과 달라 보정함';
  // 국민연금 업종 보정: fx = [[보정 업종, 사업장명, 원자료 업종, 가입자], ...] (scripts/nps_fix.csv)
  function sp(t) { return String(t == null ? '' : t).replace(/\s+/g, ' '); } // 원자료 이름의 겹친 띄어쓰기만 하나로(값은 그대로)
  function fixBy(fx) { var o = {}; (fx || []).forEach(function (f) { (o[f[0]] = o[f[0]] || []).push(f); }); return o; }
  function fixLabel(lb, by) { return by[lb] ? lb + ' ※' : lb; }
  function fixNote(box, fx, labels) {
    var by = fixBy(fx), shown = labels.filter(function (lb) { return by[lb]; });
    if (!shown.length) return;
    var p = el('div', 'note fix-note');
    p.appendChild(el('p', null, '※ ' + FIX_MSG + '(가입자 1,000명 이상 사업장을 모두 확인해 한국표준산업분류 소분류부터 다른 곳만 보정)'));
    var ul = el('ul'); p.appendChild(ul);
    shown.forEach(function (lb) {
      var L = by[lb], raws = {};
      L.forEach(function (f) { raws[sp(f[2])] = 1; });
      var who = L.slice(0, 3).map(function (f) { return f[1] + ' ' + fmt(f[3]) + '명'; }).join(', ') + (L.length > 3 ? ' 외 ' + (L.length - 3) + '곳' : '');
      ul.appendChild(el('li', null, lb + ' ※ ← ' + who + '(원자료: ' + Object.keys(raws).join(', ') + ')'));
    });
    box.appendChild(p);
  }
  function npsCodeNote(labels) {
    var t = '업종은 사업장이 국민연금공단에 신고한 업종(국세청 업종코드)이라 국가데이터처가 한국표준산업분류로 매기는 업종과 다를 수 있습니다. ' + NPS_HQ;
    if (labels.indexOf('요양병원') >= 0) t += ' ‘요양병원’은 원자료 업종코드(851101)의 이름이며 종합병원·일반병원도 이 코드로 신고되어 있어, 가입자 1,000명 이상 병원만 ‘종합병원’으로 보정했습니다.';
    return t;
  }
  function LEVEL_OF(ks) { var c = (ks && ks[0]) || ''; return { 1: '대분류', 3: '중분류', 4: '소분류', 5: '세분류', 6: '세세분류' }[c.length] || '하위'; }
  function block(id, ds) {
    var f = FILES[id];
    if (!f || !f[ds]) return null;
    var b = f[ds];
    if (!b._kids) {
      // 경상북도 사업체조사는 전체산업 총계를 'T'로 싣는다(한국표준산업분류의 T 대분류가 아님). 총계 '0'으로 옮기고 업종 목록에서 뺀다
      if (!b['0'] && b.T && /전체/.test((KSIC && KSIC.T) || '전체')) { Object.defineProperty(b, '0', { value: b.T, enumerable: false }); Object.defineProperty(b, 'T', { value: undefined, enumerable: false, configurable: true }); } // 총계는 '0'으로만(대분류 T(가구 내 고용활동)와 섞이지 않게)
      var kids = {};
      Object.keys(b).forEach(function (c) { if (c.charAt(0) === '_') return; var p = parentOf(c); if (p != null) (kids[p] = kids[p] || []).push(c); });
      Object.defineProperty(b, '_kids', { value: kids });
      if (!b['0']) { // 경상북도 사업체조사에는 전체 합계가 없어 대분류를 더한다
        var top = kids['0'] || [], n = b[top[0]] ? b[top[0]].length : 0, yl = n ? b[top[0]][0].length : 0, sum = [];
        for (var s = 0; s < n; s++) { sum.push([]); for (var y = 0; y < yl; y++) { var t = 0, ok = true; top.forEach(function (c) { var v = b[c][s][y]; if (v == null) ok = false; else t += v; }); sum[s].push(ok ? t : null); } }
        Object.defineProperty(b, '0', { value: sum, enumerable: false });
      }
    }
    if (GRP.codes.length && (b.__g !== GRP.sig || (b.__gneed && FILES[b.__gneed] && FILES[b.__gneed].est))) grpInject(b, ds, id); // 구성비를 줄 시도 자료가 나중에 읽히면 다시 만든다
    return b;
  }
  function kidsOf(b, c) { return (b && b._kids[c]) || []; }
  function v(b, c, si, yi) { var r = b && b[c]; return r && r[si] ? r[si][yi] : null; }
  /* 분석 기간: 끝 연도(st.y1)와 시작 연도(st.y0). 비어 있으면 마지막 해와 그 5년 전 */
  function endIdx(years) {
    if (!st.y1) return years.length - 1;
    for (var i = years.length - 1; i >= 0; i--) if (years[i] <= st.y1) return i;
    return 0;
  }
  function lastYi(b, years, si) {
    for (var i = endIdx(years); i >= 0; i--) if (v(b, '0', si, i) != null) return i;
    return endIdx(years);
  }
  function refId(ds) { return ds === 'gbs' ? '37' : '00'; }
  function refName(ds) { return ds === 'gbs' ? '경상북도' : '전국'; }
  function lq(b, rb, c, si, yi) {
    var a = v(b, c, si, yi), at = v(b, '0', si, yi), n = v(rb, c, si, yi), nt = v(rb, '0', si, yi);
    if (a == null || !at || !n || !nt) return null;
    return (a / at) / (n / nt);
  }
  function w0(years) { // 시작 연도의 칸
    var e = endIdx(years);
    if (st.y0) { for (var i = 0; i <= e; i++) if (years[i] >= st.y0) return i; return e; }
    return Math.max(0, e - st.span);
  }
  function cagrW(arr, years) { var i = w0(years), e = endIdx(years); return cagr(arr.slice(i, e + 1), years.slice(i, e + 1)); }
  function cagr(arr, years) {
    var i0 = -1, i1 = -1;
    for (var i = 0; i < arr.length; i++) if (arr[i] != null) { if (i0 < 0) i0 = i; i1 = i; } // 비공개(빈칸)만 건너뛴다. 0은 실제 값
    if (i0 < 0 || i1 <= i0) return null;
    return growth(arr[i0], arr[i1], years[i1] - years[i0]);
  }
  // 연평균 증가율 공통 규칙: 시작값 0이면 산출 불가, 끝값 0이면 −100%
  function growth(a, b, n) {
    if (a == null || b == null || !(n > 0) || !(a > 0) || b < 0) return null;
    return b === 0 ? -100 : (Math.pow(b / a, 1 / n) - 1) * 100;
  }

  /* ───── 숫자 표기 ───── */
  function money(m) { // 백만 원
    if (m == null) return '비공개';
    var a = Math.abs(m);
    if (a >= 1e6) return fmt(m / 1e6, 1) + '조 원';
    if (a >= 100) return fmt(m / 100, 0) + '억 원';
    return fmt(m) + '백만 원';
  }
  function show(ds, si, x) {
    if (x == null) return '비공개';
    return DS[ds].unit[si] === '백만 원' ? money(x) : fmt(x) + DS[ds].unit[si];
  }
  function compact(x) {
    var a = Math.abs(x);
    if (a >= 1e8) return fmt(x / 1e8, a >= 1e9 ? 0 : 1) + '억';
    if (a >= 1e4) return fmt(x / 1e4, a >= 1e5 ? 0 : 1) + '만';
    return fmt(x);
  }
  function axis(max, n) {
    if (!(max > 0)) return { max: 1, ticks: [0, 1] };
    var t = V.niceTicks(max, n || 4), step = t.length > 1 ? t[1] - t[0] : max;
    while (t[t.length - 1] < max) t.push(+(t[t.length - 1] + step).toFixed(6));
    return { max: t[t.length - 1], ticks: t };
  }
  function josa(w) { var c = (w || '').charCodeAt((w || '').length - 1) - 0xAC00; return c >= 0 && c <= 11171 && c % 28 ? '과' : '와'; }
  function pct(x, d) { return x == null || !isFinite(x) ? '–' : fmt(x, d == null ? 1 : d); }

  /* ───── 표·CSV ───── */
  // 칸 값 → 정렬 기준: 숫자 칸은 앞 숫자(쉼표·%·위·명 등 단위 무시), 비공개·–·빈칸은 늘 맨 아래
  function sortVal(c, num) {
    var t = c && typeof c === 'object' && 'text' in c ? c.text : c;
    if (t == null) return null;
    t = String(t).trim();
    if (!t || /^[–\-]$/.test(t) || /^(비공개|X)/.test(t)) return null;
    if (!num) return t;
    var m = t.replace(/,/g, '').replace(/−/g, '-').match(/[+\-]?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }
  function sortCmp(num, dir) {
    var ko = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator('ko', { numeric: true }) : null;
    return function (a, b) {
      if (a.v == null && b.v == null) return a.i - b.i;
      if (a.v == null) return 1; if (b.v == null) return -1;
      var d = num ? a.v - b.v : (ko ? ko.compare(a.v, b.v) : (a.v < b.v ? -1 : a.v > b.v ? 1 : 0));
      return d ? d * dir : a.i - b.i;
    };
  }
  // 머리칸 단추: 누를 때마다 내림차순(글자 칸은 가나다순) → 반대 순서 → 처음 순서
  function sortHead(th, label, on) {
    var b = el('button', 'th-sort'); b.type = 'button';
    b.appendChild(document.createTextNode(label)); var ar = el('span', 'th-ar'); ar.setAttribute('aria-hidden', 'true'); b.appendChild(ar);
    b.title = label + ' 기준으로 정렬(누를 때마다 내림·오름·처음 순서)';
    b.addEventListener('click', on); th.appendChild(b);
    return b;
  }
  function sortMark(ths, col, dir) {
    ths.forEach(function (h, i) {
      h.setAttribute('aria-sort', i === col ? (dir > 0 ? 'ascending' : 'descending') : 'none');
      var ar = h.querySelector('.th-ar'); if (ar) ar.textContent = i === col ? (dir > 0 ? '▲' : '▼') : '';
      h.classList.toggle('sorted', i === col);
    });
  }
  function table(box, head, rows, o) {
    o = o || {};
    var wrap = el('div', 'rx-tbl' + (o.tall ? ' tall' : '')), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    var nText = o.text || 1, col = -1, dir = -1, ths = [];
    head.forEach(function (h, i) {
      var hc = el('th', i >= nText ? 'num' : null); ths.push(hc); tr.appendChild(hc);
      if (o.nosort) { hc.textContent = h; return; }
      sortHead(hc, h, function () {
        var num = i >= nText;
        if (col !== i) { col = i; dir = num ? -1 : 1; } else if (dir === (num ? -1 : 1)) dir = -dir; else { col = -1; }
        sortMark(ths, col, dir); fill(base);
      });
    });
    th.appendChild(tr); tb.appendChild(th);
    var body = el('tbody');
    var limit = o.limit || 400, page = o.page || 20, open = false, last = rows, base = rows;
    function order(list) {
      if (col < 0) return list;
      var pin = list.filter(function (r, k) { return r.pin || k < (o.pin || 0); }), rest = list.filter(function (r, k) { return !(r.pin || k < (o.pin || 0)); });
      var num = col >= nText;
      var keyed = rest.map(function (r, k) { return { r: r, i: k, v: sortVal(r.cells[col], num) }; });
      if (num && !keyed.some(function (x) { return x.v != null; })) { num = false; keyed.forEach(function (x) { x.v = sortVal(x.r.cells[col], false); }); }
      keyed.sort(sortCmp(num, dir));
      return pin.concat(keyed.map(function (x) { return x.r; }));
    }
    function fill(list) {
      base = list; list = order(list);
      last = list;
      body.textContent = '';
      var n = list.length > page && !open ? page : limit;
      list.slice(0, n).forEach(function (r) {
        var row = el('tr');
        r.cells.forEach(function (c, i) {
          var td = el('td', i >= nText ? 'num' : null);
          if (c && c.href) { var a = el('a', null, c.text); a.href = c.href; a.target = '_blank'; a.rel = 'noopener'; td.appendChild(a); }
          else if (i === 0 && r.go) { var b = el('button', 'lnk', c); b.type = 'button'; b.addEventListener('click', r.go); td.appendChild(b); }
          else td.textContent = c == null ? '' : c;
          row.appendChild(td);
        });
        if (r.on) row.className = 'on';
        if (r.pin || (o.pin && list.indexOf(r) < o.pin && col >= 0)) row.classList.add('pin');
        body.appendChild(row);
      });
      tog.hidden = list.length <= page;
      tog.textContent = open ? '접기' : '전체 보기 (' + fmt(list.length) + '줄)';
      tog.setAttribute('aria-expanded', open ? 'true' : 'false');
      more.hidden = !open || list.length <= limit;
      more.textContent = '표에는 ' + fmt(limit) + '줄까지 보입니다(전체 ' + fmt(list.length) + '줄은 CSV로 받으세요).';
    }
    tb.appendChild(body); wrap.appendChild(tb); box.appendChild(wrap);
    var tog = el('button', 'tbl-more'); tog.type = 'button'; tog.hidden = true; box.appendChild(tog);
    tog.addEventListener('click', function () { open = !open; fill(base); if (!open) wrap.scrollIntoView({ block: 'nearest' }); });
    var more = el('p', 'note'); more.hidden = true; box.appendChild(more);
    fill(rows);
    if (rows.length) { var lc = box.closest ? box.closest('.chart-card') : null; if (lc && lc.__xv && lc.__xv.kind === 'list') xlist(lc, head, nText, rows); }
    return { fill: fill };
  }
  // 「데이터 고르기」 목록(이름 목록·명단): 바꾸는 값 없이 정렬·보이기·검색·필터만. 카드 만들기 바로 앞에서 XV = LV(...)
  function XS(o) { return Q ? { kind: 'xs', focus: o.focus || '', unitWord: o.unitWord || '업종', colName: o.colName || o.unitWord || '업종', g: 'rank', t: 'raw', s: 'd', n: o.n == null ? 15 : o.n, m: o.m || o.ms[0].k, popKey: o.popKey || null, natName: o.natName, ms: o.ms } : null; } // 「데이터 고르기」 단면(업종·품목·지역 순위)
  function XM(k, name, type, unit, d, src, at, rows, x) { var m = { k: k, name: name, short: name.replace(/\(.*$/, ''), type: type, unit: unit, d: d, src: src, at: at, rows: rows }; for (var key in x || {}) m[key] = x[key]; return m; }
  function XR(list, f, nm) { return function () { return list().map(function (o) { var v0 = f(o); return v0 == null || !isFinite(v0) ? null : { k: String(o.k), name: nm(o), v: v0 }; }).filter(Boolean); }; }
  function LV(name, fcols, unitWord) { return { kind: 'list', ms: [{ k: 'list', name: name }], s: '', n: 20, fcols: fcols || [], unitWord: unitWord || '곳' }; }
  function xlist(c, head, nText, rows) { if (Q && Q.vlistSet && c) Q.vlistSet(c, rows ? { head: head, nText: nText, rows: rows } : null); }
  // 직접 만든 표(thead 한 줄, 칸 합치기 없음)에도 같은 정렬 단추를 단다. nText: 왼쪽 글자 칸 수
  function sortable(tb, nText, after) {
    var hr = tb.tHead && tb.tHead.rows.length === 1 ? tb.tHead.rows[0] : null, bd = tb.tBodies[0];
    if (!hr || !bd) return;
    var ths = [].slice.call(hr.cells), col = -1, dir = -1, orig = [].slice.call(bd.rows);
    nText = nText || 1;
    ths.forEach(function (h, i) {
      var label = h.textContent; if (!label) return;
      h.textContent = '';
      sortHead(h, label, function () {
        var num = i >= nText;
        if (col !== i) { col = i; dir = num ? -1 : 1; } else if (dir === (num ? -1 : 1)) dir = -dir; else col = -1;
        sortMark(ths, col, dir);
        var list = orig.filter(function (r) { return !r.classList.contains('po-sum'); }), sums = orig.filter(function (r) { return r.classList.contains('po-sum'); });
        if (col >= 0) {
          var ky = list.map(function (r, k) { return { r: r, i: k, v: sortVal(r.cells[col] ? r.cells[col].textContent : null, num) }; });
          if (num && !ky.some(function (x) { return x.v != null; })) { num = false; ky.forEach(function (x) { x.v = sortVal(x.r.cells[col] ? x.r.cells[col].textContent : null, false); }); }
          list = ky.sort(sortCmp(num, dir)).map(function (x) { return x.r; });
        }
        list.concat(sums).forEach(function (r) { bd.appendChild(r); });
        if (after) after();
      });
    });
  }
  function csvButton(box, name, head, rawRows) {
    var b = el('button', 'csv', 'CSV 내려받기');
    b.type = 'button';
    b.addEventListener('click', function () {
      var lines = [head].concat(typeof rawRows === 'function' ? rawRows() : rawRows).map(function (r) {
        return r.map(function (c) { c = c == null ? '' : String(c); return /[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',');
      });
      var url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      var a = el('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
    });
    box.appendChild(b);
    return b;
  }

  /* ───── 카드 ───── */
  var ro = 'ResizeObserver' in window ? new ResizeObserver(function (es) {
    es.forEach(function (e) { var b = e.target; if (b._draw && b.clientWidth !== b._w) { b._w = b.clientWidth; b._draw(); } });
  }) : null;
  function card(parent, id, title, sub, wide) {
    var c = el('section', 'chart-card' + (wide ? ' wide' : ''));
    if (id) c.id = id;
    if (id && /^rx-(firms|listed|factory)$/.test(id) && !firstFirm) firstFirm = id;
    var h = el('div', 'card-top'); h.appendChild(el('h4', null, title)); c.appendChild(h);
    if (sub) c.appendChild(el('p', 'sub', sub));
    parent.appendChild(c);
    pngButton(c);
    c.__xv = XV; XV = null; // 이 카드의 「데이터 고르기」 설명(조건 띠가 넘긴다)
    if (XQ) XQ(c, id);
    return c;
  }
  function chartBox(c, draw) {
    var b = el('div', 'chart'); c.appendChild(b);
    b._draw = function () { draw(b); };
    requestAnimationFrame(function () { b._w = b.clientWidth; draw(b); });
    if (ro) ro.observe(b);
    return b;
  }
  // 상위 n곳 막대 목록(cmp-bars) + 더보기: title(보이는 수) → 제목, row(목록 상자, 항목) → 한 줄 그리기
  function listMore(parent, rows, n, title, row) {
    var open = false, t = el('p', 'cmp-t'), lb = el('div', 'cmp-bars'), bt = null;
    parent.appendChild(t); parent.appendChild(lb);
    function draw() {
      lb.textContent = ''; var L = open ? rows : rows.slice(0, n);
      t.textContent = title(L.length); L.forEach(function (r) { row(lb, r); });
      if (bt) { bt.textContent = open ? '상위 ' + n + '곳만 보기' : '더보기: 전체 ' + fmt(rows.length) + '곳 보기'; bt.setAttribute('aria-expanded', open ? 'true' : 'false'); }
    }
    if (rows.length > n) { bt = el('button', 'tbl-more'); bt.type = 'button'; bt.addEventListener('click', function () { open = !open; draw(); if (!open) t.scrollIntoView({ block: 'nearest' }); }); }
    draw(); if (bt) parent.appendChild(bt);
  }
  // 상위 n개만 그린 그래프 아래 '전체 보기' 단추: 누르면 같은 그래프를 모든 항목으로 다시 그린다
  function chartMore(c, all, n, draw, unit) {
    var open = false;
    var box = chartBox(c, function (b) { draw(b, open ? all : all.slice(0, n)); });
    if (all.length > n) {
      var bt = el('button', 'tbl-more chart-more'); bt.type = 'button';
      var lab = function () { bt.textContent = open ? '상위 ' + n + (unit || '개') + '만 보기' : '더보기: 전체 ' + fmt(all.length) + (unit || '개') + ' 보기'; bt.setAttribute('aria-expanded', open ? 'true' : 'false'); };
      lab();
      bt.addEventListener('click', function () { open = !open; lab(); box._draw(); if (!open) box.scrollIntoView({ block: 'nearest' }); });
      c.appendChild(bt);
    }
    return box;
  }
  function legend(c, items) {
    var l = el('div', 'legend');
    items.forEach(function (it) { var s = el('span'); s.appendChild(el('i', it[0])); s.appendChild(document.createTextNode(it[1])); l.appendChild(s); });
    c.appendChild(l);
  }
  function src(c, text) { var p = el('p', 'src', text); c.appendChild(p); if (window.GBX5 && GBX5.link) GBX5.link(p); } // 공고 이름은 원문으로(assets/explain5g.js)
  // 그래프 읽기(assets/insight.js): 그래프에 쓰인 숫자만 정해진 규칙으로 읽는다
  function readBox(c, lines, opt) { if (window.GBR) GBR.box(c, lines, opt); }
  function J(w, a, b) { return window.GBR ? GBR.jo(w, a, b) : w + a; }
  function RO(w) { return window.GBR ? GBR.ro(w) : w + '로'; }
  // 한글 보고서용 그림 설명: 주(뜻·계산식, 개조식)와 자료(기관 「통계명」 기준연도). 화면 조작 안내는 넣지 않는다. y는 그림의 기준 연도
  function rmeta(c, note, srcLine, y) { c._rep = { note: note || '', src: srcLine || '', y: y || null }; return c; }
  function srcOf(ds, y) { return DS[ds].org + ' 「' + DS[ds].name + '」 ' + y + '년'; }
  function seg(parent, opts, cur, on, label) {
    var g = el('div', 'rx-seg'); g.setAttribute('role', 'group'); if (label) g.setAttribute('aria-label', label);
    opts.forEach(function (o) {
      var b = el('button', null, o[1]); b.type = 'button';
      b.setAttribute('aria-pressed', o[0] === cur ? 'true' : 'false');
      b.addEventListener('click', function () { if (o[0] !== cur) on(o[0]); });
      g.appendChild(b);
    });
    parent.appendChild(g);
    return g;
  }

  /* 꺾은선(지수) */
  function lines(box, panels, years, o) {
    V.fresh(box);
    var W = box.clientWidth; if (!W) return;
    var cols = W < 560 || panels.length === 1 ? 1 : 2, gap = 24;
    var pw = (W - gap * (cols - 1)) / cols, ph = 192;
    var H = Math.ceil(panels.length / cols) * (ph + 26);
    var svg = S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': o.aria });
    function idx(a) { var b0 = null; return a.map(function (x) { if (x == null || x <= 0) return null; if (b0 == null) b0 = x; return x / b0 * 100; }); }
    var all = [];
    panels.forEach(function (p) { p.ai = idx(p.a); p.bi = p.b ? idx(p.b) : null; all = all.concat(p.ai, p.bi || []); });
    all = all.filter(function (x) { return x != null; });
    if (!all.length) return;
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), span = Math.max(hi - lo, 4);
    var step = span <= 10 ? 2 : span <= 25 ? 5 : span <= 60 ? 10 : span <= 150 ? 25 : 50;
    lo = Math.floor((lo - span * 0.08) / step) * step; hi = Math.ceil((hi + span * 0.08) / step) * step;
    panels.forEach(function (p, k) {
      var ox = (k % cols) * (pw + gap), oy = Math.floor(k / cols) * (ph + 26);
      var L = 36, R = 46, Tp = 32, B = 28;
      var g = S('g', { transform: 'translate(' + ox + ',' + oy + ')' }, svg);
      T(g, 0, 14, p.title, 'strong');
      function X(i) { return L + (years.length === 1 ? 0 : i * (pw - L - R) / (years.length - 1)); }
      function Y(x) { return Tp + (hi - x) / (hi - lo) * (ph - Tp - B); }
      for (var t = lo; t <= hi + 1e-9; t += step) {
        S('line', { x1: L, x2: pw - R, y1: Y(t), y2: Y(t), 'class': Math.abs(t - 100) < 1e-9 ? 'axis' : 'grid' }, g);
        T(g, L - 6, Y(t) + 4, fmt(t), '', 'end');
      }
      var every = years.length > 6 && pw < 420 ? 2 : 1;
      years.forEach(function (yr, i) { if (i % every === 0 || i === years.length - 1) T(g, X(i), ph - 4, String(yr), '', 'middle'); });
      var ser = p.bi ? [['b', p.bi], ['a', p.ai]] : [['a', p.ai]];
      var ends = [];
      ser.forEach(function (s) {
        var d = '', pen = false;
        s[1].forEach(function (x, i) { if (x == null) { pen = false; return; } d += (pen ? 'L' : 'M') + X(i) + ',' + Y(x); pen = true; });
        S('path', { d: d, 'class': 'l-' + s[0] }, g);
        for (var i = s[1].length - 1; i >= 0; i--) if (s[1][i] != null) { S('circle', { cx: X(i), cy: Y(s[1][i]), r: 4, 'class': 'm-' + s[0] + ' ring' }, g); ends.push([Y(s[1][i]), fmt(s[1][i], 1), X(i)]); break; }
      });
      if (ends.length === 2 && Math.abs(ends[0][0] - ends[1][0]) < 18) { var up = ends[0][0] <= ends[1][0] ? 0 : 1, mid = (ends[0][0] + ends[1][0]) / 2; ends[up][0] = mid - 9; ends[1 - up][0] = mid + 9; }
      ends.forEach(function (e) { T(g, e[2] + 8, e[0] + 4, e[1], 'ink'); });
      var hair = S('line', { x1: 0, x2: 0, y1: Tp, y2: ph - B, 'class': 'hair', visibility: 'hidden' }, g);
      var w = years.length > 1 ? (pw - L - R) / (years.length - 1) : pw - L - R;
      years.forEach(function (yr, i) {
        var hit = S('rect', { x: X(i) - w / 2, y: Tp, width: w, height: ph - Tp - B, 'class': 'hit', tabindex: 0, 'aria-label': p.title + ' ' + yr + '년' }, g);
        V.bindTip(box, hit, function () {
          var rows = [[o.aName, p.a[i] == null ? '비공개' : p.fmt(p.a[i]) + (p.ai[i] != null ? ' · ' + fmt(p.ai[i], 1) : '')]];
          if (p.b) rows.push([o.bName, p.b[i] == null ? '–' : p.fmt(p.b[i]) + (p.bi[i] != null ? ' · ' + fmt(p.bi[i], 1) : '')]);
          return { title: p.title + ' · ' + yr + '년', rows: rows };
        }, function () { hair.setAttribute('x1', X(i)); hair.setAttribute('x2', X(i)); hair.setAttribute('visibility', 'visible'); },
        function () { hair.setAttribute('visibility', 'hidden'); });
      });
    });
    box.appendChild(svg);
  }

  /* ───── 지역 고르기 ───── */
  function fullName(r) { if (!r) return ''; if (r.level < 2) return r.name; var p = BY[r.parent]; return (p ? p.name + ' ' : '') + r.name; }
  function isGroup(r) { return r && r.group === true; }
  function kidsOfRegion(id) {
    var r = BY[id];
    if (isGroup(r)) return r.members.map(function (m) { return BY[m]; });
    return IDX.regions.filter(function (x) { return x.parent === id && x.group !== true; });
  }
  function chainOf(r) {
    var out = [];
    for (var p = r; p; p = p.parent ? BY[p.parent] : null) {
      out.unshift(p);
      if (p.level === 1 && typeof p.group === 'string' && BY[p.group] && isGroup(BY[p.group])) out.unshift(BY[p.group]);
    }
    return out;
  }
  function family(r) {
    if (r.id === 'vs-sido' || r.id === 'vs-sgg' || r.id === 'smart' || r.id === 'ksic' || r.id === '5g3t' || r.id === 'theme' || r.id === 'pop') return r.id;
    if (r.id === 'interp') return 'smart';
    if (r.id === '37' || r.parent === '37') return '37';
    if (r.id === '22' || r.parent === '22') return '22';
    if (r.id === 'daegyeong') return 'daegyeong';
    return '00';
  }
  function markTabs(r) {
    var f = family(r);
    document.querySelectorAll('[data-fam]').forEach(function (a) {
      if (a.getAttribute('data-fam').split(' ').indexOf(f) >= 0) {
        a.setAttribute('aria-current', 'page');
        var row = (a.closest && a.closest('.nav-row')) || a.parentNode; // 휴대폰: 한 줄 메뉴에서 지금 화면 단추가 보이게 옆으로 민다
        if (row && row.scrollWidth > row.clientWidth + 2) { var ra = a.getBoundingClientRect(), rr = row.getBoundingClientRect(); row.scrollLeft += (ra.left - rr.left) - (rr.width - ra.width) / 2; }
      } else a.removeAttribute('aria-current');
    });
  }
  function setupPicker() {
    var sido = $('#rx-sido'), sgg = $('#rx-sgg'), find = $('#rx-find'), list = $('#rx-names');
    if (!sido || sido._ready) return;
    sido._ready = true;
    sido.appendChild(new Option('전국', '00'));
    var og1 = el('optgroup'); og1.label = '시도(17개)';
    kidsOfRegion('00').forEach(function (r) { og1.appendChild(new Option(r.name, r.id)); });
    var og2 = el('optgroup'); og2.label = '5극3특 권역';
    IDX.regions.filter(isGroup).forEach(function (r) { og2.appendChild(new Option(r.name + '(' + r.members.map(function (m) { return BY[m].short; }).join('·') + ')', r.id)); });
    sido.appendChild(og1); sido.appendChild(og2);
    IDX.regions.forEach(function (r) { if (r.level) { var o = el('option'); o.value = fullName(r); list.appendChild(o); } });
    // 시도·시군구를 고르면 목록만 바꾸고, 화면은 「조회」를 누를 때 바꾼다(조회의 apply가 지금 고른 칸을 읽어 적용)
    var waitGo = function () {};
    sido.addEventListener('change', function () { fillSgg(sido.value); if (st.page === 'vs' && st.vs === 'sgg' && BY[sido.value] && BY[sido.value].level !== 2) return; if (Q && Q.later) Q.later(sido, waitGo); else applyRegion(sido.value); });
    sgg.addEventListener('change', function () { if (Q && Q.later) Q.later(sgg, waitGo); else applyRegion(sgg.value || sido.value); });
    function pick() {
      var q = find.value.replace(/\s+/g, ''); if (!q) return;
      var hit = IDX.regions.filter(function (r) { return fullName(r).replace(/\s+/g, '') === q; })[0] ||
        IDX.regions.filter(function (r) { return r.level && (r.name.replace(/\s+/g, '').indexOf(q) === 0 || fullName(r).replace(/\s+/g, '').indexOf(q) >= 0); })[0];
      if (hit) { find.value = ''; return applyRegion(hit.id); }
    }
    find.addEventListener('change', pick);
    find.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); pick(); } });
    var pk = $('.rx-pick');
    if (Q && pk) Q.bar(pk, { key: 'rx', apply: function () { // 화면 조건(지역·기간)을 이 화면 모든 항목에 다시 적용
      var p = find.value.replace(/\s+/g, '') ? pick() : null;
      if (p) return p;
      return applyRegion(sgg.value || sido.value, true);
    }, describe: rxDescribe, target: function () { var b = $('#rx-body'); return b && (b.querySelector('.rx-stats, .chart-card, .ks-ctl, .rx-cmp') || b); } });
  }
  /* ── 조회(assets/site.js GBQ) ── */
  var Q = window.GBQ, XQ = null, SCRX = null, XSEEN = {}, XV = null; // XV: 바로 다음에 만드는 카드의 「데이터 고르기」 설명(card() 바로 앞에서 정함)
  /* ── 데이터 고르기(assets/site.js GBQ.card view): 이 화면이 이미 쓰는 공표 통계(사업체·종사자·출하액·부가가치)를 지표로 ── */
  function xMeas(ds, si, node) { // 한 통계·한 계열(고른 업종): 사업체·종사자 수는 그해 값(잔량형), 출하액·부가가치는 한 해 합계(흐름형, 억 원)
    var D = DS[ds], u = D.unit[si], money_ = u === '백만 원';
    return { k: ds + si, name: D.series[si] + '(' + (money_ ? '억 원' : u) + ') · ' + D.name, short: D.series[si] + (ds !== st.ds ? '·' + D.name.replace(/조사$/, '') : ''), type: money_ ? 'flow' : 'stock', rule: money_ ? 'sum' : 'end', unit: money_ ? '억 원' : u, d: 0,
      src: D.org + ' 「' + D.name + '」(국가통계포털 ' + D.tbl + ')' + (money_ ? '. 백만 원을 억 원으로 나눠 적음' : ''), pc: 1e4, pcu: money_ ? '억 원' : u, pcl: '', pcd: money_ ? 2 : 1,
      ser: function (code) { var b = block(code, ds), ys = FILES[code] && FILES[code].years[ds], row = b && b[node]; if (!row || !ys) return []; var t = [], v = []; ys.forEach(function (y, i) { var x = row[si] ? row[si][i] : null; if (x != null) { t.push(String(y)); v.push(money_ ? x / 100 : x); } }); return t.length ? [{ name: D.series[si], t: t, v: v, unit: money_ ? '억 원' : u, d: 0 }] : []; },
      need: function (codes) { var miss = codes.filter(function (c) { return c && BY[c] && !FILES[c]; }); return miss.length ? Promise.all(miss.map(region)) : null; } };
  }
  function xRegs(rid) { // 비교 후보: 전국·17개 시도·5극3특 권역·같은 시도 시군구
    var r = BY[rid], out = [['00', '전국']];
    kidsOfRegion('00').forEach(function (x) { out.push([x.id, x.short || x.name]); });
    IDX.regions.filter(isGroup).forEach(function (x) { out.push([x.id, x.name]); });
    var sd = r && r.level === 2 ? r.parent : r && r.level === 1 ? r.id : null;
    if (sd && BY[sd] && !isGroup(BY[sd])) kidsOfRegion(sd).forEach(function (x) { out.push([x.id, (BY[sd].short || BY[sd].name) + ' ' + x.name]); });
    return out;
  }
  function xRank(rid) { var r = BY[rid]; return isGroup(r) ? IDX.regions.filter(isGroup).map(function (x) { return x.id; }) : r && r.level === 2 ? kidsOfRegion(r.parent).map(function (x) { return x.id; }) : kidsOfRegion('00').map(function (x) { return x.id; }); }
  function xPop(id) { var r = BY[id]; if (!r) return null; return isGroup(r) ? r.members : id; } // 인구 자료(행정안전부 주민등록인구)는 같은 지역 코드, 권역은 시도 합
  function xShort(id) { var r = BY[id]; return !r ? id : r.level === 2 ? (BY[r.parent] ? (BY[r.parent].short || BY[r.parent].name) + ' ' : '') + r.name : r.short || r.name; }
  function rxDescribe() {
    if (st.page === 'ksic') { var kys = IDX.years[kst.ds] || [], ksp = kys.length ? kSpan(kys, kst.y0, kst.y1) : null; return Q.lab(kst.rid === '00' ? '전국' : fullName(BY[kst.rid]), kst.mode === 'multi' ? kGrpLab() : kLvName(kst.lv) || '', ksp ? Q.span(kys[ksp[0]], kys[ksp[1]]) : ''); }
    if (st.page === 'vs') { var vsp = spanOf(); return (st.cmp || []).map(function (id) { return BY[id] ? fullName(BY[id]) : id; }).join('·') + ' 비교' + (vsp ? ' · ' + Q.span(vsp[0], vsp[1]) : ''); }
    if (st.page === 'smart') return SM.regs.length ? SM.regs.map(function (id) { return fullName(BY[id]); }).join('·') : '지역 미선택';
    if (st.page === '5g3t') return '5극3특 권역·17개 시도';
    var r = BY[st.rid]; if (!r) return '';
    var sp = spanOf(); return Q.lab(r.id === '00' ? '전국' : fullName(r), sp ? Q.span(sp[0], sp[1]) : '');
  }
  function fillSgg(top) { // 시도만 바꿨을 때 시군구 목록(화면은 그대로)
    var sgg = $('#rx-sgg'); if (!sgg || !BY[top] && top !== '00') return;
    sgg.textContent = '';
    if (top === '00') { sgg.appendChild(new Option('시도를 먼저 고르세요', '')); sgg.disabled = true; return; }
    sgg.disabled = st.page === 'vs' && st.vs === 'sido';
    sgg.appendChild(new Option(BY[top].name + ' 전체', ''));
    if (isGroup(BY[top])) BY[top].members.forEach(function (m) { kidsOfRegion(m).forEach(function (k) { sgg.appendChild(new Option(BY[m].short + ' ' + k.name, k.id)); }); });
    else kidsOfRegion(top).forEach(function (k) { sgg.appendChild(new Option(k.name, k.id)); });
  }
  function settled(test) { // 다시 그리기가 끝날 때까지(자료를 받는 동안 기다림)
    return new Promise(function (res) { var n = 0; (function w() { var b = $('#rx-body'); if ((test() && b && !b.classList.contains('loading')) || ++n > 60) return setTimeout(res, 60); setTimeout(w, 80); })(); });
  }
  function applyRegion(id, force) { // 위 지역 고르기 → 지금 화면에 맞게(산업분류별 표·비교분석·스마트 분석은 그 화면 안에서 지역만 바꾼다)
    if (!id || !BY[id]) return null;
    var r = BY[id];
    if (Q) Q.reg.set(r.level === 2 ? r.parent : r.id);
    var h = null;
    if (st.page === 'ksic') { kst.rid = id; kst.sel = null; h = kHash(id); }
    else if (st.page === 'vs') {
      var kind = st.vs, ok = kind === 'sido' ? (r.level === 1 || isGroup(r)) : r.level === 2; if (!ok) return null;
      var ids = [id].concat((st.cmp || []).slice(1).filter(function (x) { return x !== id; })).slice(0, 6);
      if (ids.length < 2) ids = [id].concat((st.cmp || []).filter(function (x) { return x !== id; })).slice(0, 6);
      h = 'analysis/vs-' + kind + '/' + ids.join(',');
    } else if (st.page === 'smart') {
      SM.regs = [id].concat(SM.regs.slice(1).filter(function (x) { return x !== id; })).slice(0, 4); SM.act = r.level === 2 ? r.parent : id;
      h = 'analysis/smart/' + encodeURIComponent(smQuery());
    } else h = 'analysis/' + id;
    if (location.hash === '#' + h || decodeURIComponent(location.hash) === '#' + decodeURIComponent(h)) { if (!force) return null; GBX.show(h.slice(9)); }
    else location.hash = h;
    return settled(function () { return st.page === 'ksic' ? kst.rid === id : st.page === 'vs' ? (st.cmp || [])[0] === id : st.page === 'smart' ? true : st.rid === id; }); // 비교 화면: 새 비교 목록이 그려질 때까지 기다려 조회 안내가 맞게
  }
  function spanOf(rid) { // 분석 기간 [시작, 끝, 있는 해들](spanBar와 같은 규칙)
    var R0 = FILES[rid || st.rid] || {}, all = {};
    ['est', 'mmc', 'moel', 'gbs', 'trade'].forEach(function (k) { if (spanUse(k, R0)) (IDX.years[k] || []).forEach(function (y) { all[y] = 1; }); });
    var ys = Object.keys(all).map(Number).sort(function (a, b) { return a - b; });
    if (!ys.length) return null;
    var yMax = ys[ys.length - 1], end = st.y1 && st.y1 <= yMax ? st.y1 : yMax, start = st.y0 || Math.max(ys[0], end - st.span);
    return [start, end, ys];
  }
  function regFields(rid, onlySgg) { // 카드 조건: 시도(권역 포함)·시군구
    var r = BY[rid], top = r.level === 2 ? r.parent : r.id;
    var tops = [['00', '전국']].concat(kidsOfRegion('00').map(function (x) { return [x.id, x.name]; }), IDX.regions.filter(isGroup).map(function (x) { return [x.id, x.name]; }));
    var kidsOpts = function (v) { var t = v.sd; if (!t || t === '00' || !BY[t]) return []; var o = [['', BY[t].name + ' 전체']]; if (isGroup(BY[t])) BY[t].members.forEach(function (m) { kidsOfRegion(m).forEach(function (k) { o.push([k.id, BY[m].short + ' ' + k.name]); }); }); else kidsOfRegion(t).forEach(function (k) { o.push([k.id, k.name]); }); return o; };
    if (onlySgg) return [{ k: 'sd', label: '시도', opts: tops.filter(function (x) { return x[0] !== '00' && !isGroup(BY[x[0]]); }), v: top }, { k: 's', label: '시군구', optsOf: function (v) { return kidsOpts(v).slice(1); }, v: r.level === 2 ? r.id : '' }];
    return [{ k: 'sd', label: '시도', opts: tops, v: top }, { k: 's', label: '시군구', optsOf: kidsOpts, v: r.level === 2 ? r.id : '' }];
  }
  var LONGLAB = ''; // 20년 추이 카드의 그래프 기간(카드 자체 기간 줄)
  var XPER = /^rx-(ind|kpi|trend|port|peer)$/, YPRE = [[1, '최근 1년'], [3, '3년'], [5, '5년'], [10, '10년'], [20, '20년'], [0, '전체']];
  function xqcard(c, id) { // 지역 화면 카드마다: 지역(+ 기간을 쓰는 카드는 분석 기간)
    var view = c.__xv || null;
    if (!Q || !id || st.page !== 'region') return;
    if (XSEEN[id]) id = id + '-' + (++XSEEN[id]); else XSEEN[id] = 1; // 같은 id 카드(상장기업 두 장 등)
    var r = BY[st.rid], scr = SCRX || { rid: st.rid, y0: st.y0, y1: st.y1, span: st.span }, sr = BY[scr.rid] || r;
    var nm = r.id === '00' ? '전국' : fullName(r), parts = [], f, base = { sd: sr.level === 2 ? sr.parent : sr.id, s: sr.level === 2 ? sr.id : '' };
    if (id === 'rx-src') { Q.card(c, { key: 'rx', id: id, label: nm + ' 화면의 자료', fields: [] }); return; }
    if (id === 'rx-cmp') { Q.card(c, { key: 'rx', id: id, label: (st.cmp || [st.rid]).map(function (x) { return BY[x] ? fullName(BY[x]) : x; }).join('·'), fields: [] }); return; }
    f = regFields(st.rid, id === 'rx-dong');
    if (/^rx-(kpi|port)$/.test(id) && refId(st.ds) === '00') f[0].opts = f[0].opts.filter(function (x) { return x[0] !== '00'; }); // 분석지표·포트폴리오는 전국과 견주는 항목이라 전국 자신은 고를 수 없음
    if (id === 'rx-map') parts.push(r.level === 0 ? '전국 5극3특·17개 시도' : (isGroup(r) ? r.name : BY[r.level === 2 ? r.parent : r.id].name) + ' 시군구' + (r.level === 2 ? '(' + r.name + ' 강조)' : ''));
    else if (id === 'rx-peer') parts.push(nm + ' 강조');
    else parts.push(nm);
    if (XPER.test(id)) {
      var sp = spanOf(), sv = { y0: st.y0, y1: st.y1, span: st.span }; st.y0 = scr.y0; st.y1 = scr.y1; st.span = scr.span;
      var sb = spanOf(scr.rid); st.y0 = sv.y0; st.y1 = sv.y1; st.span = sv.span;
      if (sp) {
        var yl = sp[2], nY = yl.length;
        f.push({ k: 'per', label: '기간', type: 'period', ts: yl.map(String), freq: 'Y', presets: YPRE, range: function (v) { return v ? [Math.max(0, nY - 1 - v), nY - 1] : [0, nY - 1]; }, v: st.y0 == null && st.y1 == null ? 'p' + st.span : sp[0] + '-' + sp[1] });
        if (sb) base.per = scr.y0 == null && scr.y1 == null ? 'p' + scr.span : sb[0] + '-' + sb[1];
        parts.push(Q.span(sp[0], sp[1]));
      }
    } else if (id === 'rx-long') parts.push(LONGLAB);
    else if (/^rx-(firms|listed|factory|cx)/.test(id)) parts.push('최근 자료');
    else if (id === 'rx-stats') parts.push('지표마다 최근 연도');
    Q.card(c, { key: 'rx', id: id, title: (c.querySelector('h4') || {}).textContent, fields: f, base: base, label: Q.lab.apply(null, parts), redraw: function () { return GBX.show(st.rid); }, view: view });
  }
  var SCRK = null;
  function labHook(key, fn) { XQ = function (c, id) { var x = fn(id); if (x) qlabel(c, key, x[0], x[1]); }; }
  function sharedSido(ok) { var g = Q && Q.reg.get(); return g && BY[g] && BY[g].level === 1 && (!ok || ok(g)) ? g : null; } // 마지막으로 고른 시도
  function qlabel(c, key, label, note) { if (Q && c) Q.card(c, { key: key, id: c.id || 'c', label: label, note: note || '', fields: [], view: c.__xv || null }); } // 조건 표시(카드 안 고르기는 그대로)
  function topBar(body, key, o) { // 화면 조건 줄(시도·시군구 + 조회): o {sd, s, sido: 전국 포함 여부, onSd(id), onS(id), apply(), describe(), depth, sOk(시군구)}
    if (Q && Q.path && !o.noPath) { // 그 위에 지역 경로 줄: 전국 › 5극3특 권역 › 시도, 아랫줄은 시군구(고를 수 있는 화면만)
      var sdP = o.sd && o.sd !== '00' ? o.sd : null, skP = o.skip || [];
      regionPath(body, sdP && BY[sdP] ? BY[sdP] : BY['00'], { has: { all: o.nat !== false, grp: false, sd: true, sg: !!o.onS }, sgHi: o.onS ? o.s : null,
        sds: kidsOfRegion('00').map(function (k) { return k.id; }).filter(function (id) { return skP.indexOf(id) < 0; }), sOk: o.sOk, refs: false, depth: o.depth || '',
        go: function (lv, c) { if (lv === 'all') o.onSd('00'); else if (lv === 'sd') o.onSd(c); else if (lv === 'sg' && o.onS) o.onS(c); } });
    }
    var row = el('div', 'rx-pick tm-pick'); row.setAttribute('role', 'search'); row.setAttribute('aria-label', '지역 고르기');
    var l1 = el('label'); l1.appendChild(el('span', null, '시도')); var s1 = el('select'); l1.appendChild(s1); row.appendChild(l1);
    if (o.nat !== false) s1.appendChild(new Option('전국', '00'));
    kidsOfRegion('00').forEach(function (r) { if (!o.skip || o.skip.indexOf(r.id) < 0) s1.appendChild(new Option(r.name, r.id)); });
    s1.value = o.sd || '00';
    var s2 = null;
    var fillS2 = function (top) {
      s2.textContent = '';
      if (top && BY[top]) { s2.appendChild(new Option(BY[top].name + ' 전체', '')); kidsOfRegion(top).forEach(function (k) { s2.appendChild(new Option(k.name, k.id)); }); }
      else s2.appendChild(new Option('시도를 먼저 고르세요', ''));
      s2.disabled = s2.options.length < 2;
    };
    // 고른 시도·시군구는 「조회」를 누를 때 반영(지역 경로 줄의 이름을 누르는 것은 바로 이동)
    var regGo = function () { return s2 && s2.value && o.onS ? o.onS(s2.value) : o.onSd(s1.value); };
    s1.addEventListener('change', function () { if (s2) fillS2(s1.value !== '00' ? s1.value : ''); if (Q && Q.later) Q.later(s1, regGo, true); else o.onSd(s1.value); });
    if (o.onS) {
      var l2 = el('label'); l2.appendChild(el('span', null, '시군구')); s2 = el('select'); l2.appendChild(s2); row.appendChild(l2);
      var top = o.sd && o.sd !== '00' ? o.sd : (o.s && BY[o.s] ? BY[o.s].parent : '');
      fillS2(top);
      s2.value = o.s && BY[o.s] && BY[o.s].parent === top ? o.s : '';
      s2.addEventListener('change', function () { if (Q && Q.later) Q.later(s2, regGo, true); else o.onS(s2.value); });
    }
    body.appendChild(row);
    if (Q) Q.bar(row, { key: key, apply: o.apply, describe: o.describe });
    return row;
  }
  function kqcard(c, id) { // 산업분류별 분석 카드마다: 지역·기간(시작~끝 해)
    if (!Q || !id) return;
    if (XSEEN[id]) id = id + '-' + (++XSEEN[id]); else XSEEN[id] = 1;
    var r = BY[kst.rid], scr = SCRK || { rid: kst.rid, y0: kst.y0, y1: kst.y1 }, sr = BY[scr.rid] || r, ys = (IDX.years[kst.ds] || []).slice();
    var f = regFields(kst.rid), sp = kSpan(ys, kst.y0, kst.y1);
    if (id === 'ks-topl' && refId(kst.ds) === '00') f[0].opts = f[0].opts.filter(function (x) { return x[0] !== '00'; }); // 입지계수 상위는 전국과 견주는 항목이라 전국 자신은 고를 수 없음
    f.push({ k: 'per', label: '기간', type: 'period', ts: ys.map(String), freq: 'Y', presets: kPre(ys), range: kRange(ys), v: kPerVal(ys, kst.y0, kst.y1) });
    Q.card(c, { key: 'ks', id: id, title: (c.querySelector('h4') || {}).textContent, fields: f, base: { sd: sr.level === 2 ? sr.parent : sr.id, s: sr.level === 2 ? sr.id : '', per: kPerVal(ys, scr.y0, scr.y1) },
      label: Q.lab(r.id === '00' ? '전국' : fullName(r), kst.mode === 'multi' ? kGrpLab() : kLvName(kst.lv), kst.mode === 'multi' ? '' : (kst.dae ? kcode(kst.dae) + ' ' + kname(kst.dae, kst.ds) : '전체 산업'), Q.span(ys[sp[0]], ys[sp[1]])), redraw: function () { return GBX.show(kHash().slice(9)); }, view: c.__xv || null });
  }
  function ghostRegion(body) { // 지역·기간을 따로 고른 카드만 그 조건으로 다시 그린다
    if (!Q) return;
    Q.ghost('rx', body, function (g) { render(g); }, function (v) {
      var sv = { rid: st.rid, y0: st.y0, y1: st.y1, span: st.span, ds: st.ds, node: st.node, si: st.si }; SCRX = sv;
      var id = v.s || v.sd; if (id && BY[id] && FILES[id]) st.rid = id;
      var pv = v.per, pq = pv && /^p(\d+)$/.exec(pv), sp = spanOf();
      if (pq && sp) { var yE = sp[2][sp[2].length - 1]; if (+pq[1]) { st.y0 = null; st.y1 = null; st.span = +pq[1]; } else { st.y0 = sp[2][0]; st.y1 = null; st.span = Math.max(1, yE - sp[2][0]); } }
      else if (pv) { var ab = pv.split('-'), a = +ab[0], b = +ab[1]; if (a > b) { var t = a; a = b; b = t; } st.y0 = a; st.y1 = sp && b === sp[2][sp[2].length - 1] ? null : b; st.span = Math.max(1, b - a); }
      return function () { st.rid = sv.rid; st.y0 = sv.y0; st.y1 = sv.y1; st.span = sv.span; st.ds = sv.ds; st.node = sv.node; st.si = sv.si; SCRX = null; };
    });
  }
  function syncPicker(r) {
    var sido = $('#rx-sido'), sgg = $('#rx-sgg');
    var top = r.level === 2 ? r.parent : r.id;
    sido.value = top;
    sgg.textContent = '';
    if (top === '00') { sgg.appendChild(new Option('시도를 먼저 고르세요', '')); sgg.disabled = true; return; }
    sgg.disabled = false;
    sgg.appendChild(new Option(BY[top].name + ' 전체', ''));
    if (isGroup(BY[top])) {
      BY[top].members.forEach(function (m) { kidsOfRegion(m).forEach(function (k) { sgg.appendChild(new Option(BY[m].short + ' ' + k.name, k.id)); }); });
    } else kidsOfRegion(top).forEach(function (k) { sgg.appendChild(new Option(k.name, k.id)); });
    sgg.value = r.level === 2 ? r.id : '';
  }
  function go(id) {
    if (!id) return;
    if (location.hash === '#analysis/' + id) GBX.show(id); else location.hash = 'analysis/' + id;
  }

  /* ───── 화면 그리기 ───── */
  var firstFirm = null;
  function render(bodyArg) {
    var ghost = !!bodyArg;
    st.page = 'region'; st.vs = null;
    if (ro && !ghost) ro.disconnect();
    var r = BY[st.rid], R0 = FILES[st.rid];
    var body = bodyArg || $('#rx-body');
    body.textContent = '';
    XQ = xqcard; XSEEN = {};
    try { renderIn(body, r, R0, ghost); } finally { XQ = null; }
    if (!ghost) { ghostRegion(body); if (Q) { var hy = yHash(), hb = '#analysis/' + st.rid; if (location.hash.indexOf(hb) === 0 && location.hash.indexOf('/c=') < 0) try { history.replaceState(null, '', hb + hy); } catch (e) { /* 무시 */ } } }
  }
  /* 지역 경로 줄(assets/site.js GBQ.path): 전국 › 5극3특 권역 › 시도 › 시군구, 아랫줄은 아래 지역
     x {href(단계, 코드), has, depth, refs, tail, sOk(시군구 코드), go} — 없으면 지역 분석 화면(#analysis/코드)으로 잇는다 */
  var DEP_RX = '공표 깊이: 세세분류는 시도까지(전국사업체조사) · 시군구는 중분류까지(광업·제조업조사·사업체노동실태현황) · 수출은 시도까지';
  function regionPath(host, r, x) {
    x = x || {};
    var grp = isGroup(r), lv = r.level === 0 ? 'all' : grp ? 'grp' : r.level === 1 ? 'sd' : 'sg';
    var sd = lv === 'sd' ? r.id : lv === 'sg' ? r.parent : null;
    var hi = x.sgHi && BY[x.sgHi] ? BY[x.sgHi] : null; // 시도 단계에서 아랫줄에 표시할 고른 시군구
    var o = { at: lv, sd: sd, grp: grp ? r.id : null, sg: lv === 'sg' ? { code: r.id, name: r.name } : hi ? { code: hi.id, name: hi.name } : null,
      has: x.has || { all: true, grp: true, sd: true, sg: true },
      kids: function (c) { return kidsOfRegion(c).filter(function (k) { return !x.sOk || x.sOk(k.id); }).map(function (k) { return [k.id, k.name]; }); },
      href: x.go ? null : (x.href || function (l, c) { return '#analysis/' + (l === 'all' ? '00' : c); }), go: x.go || null,
      depth: x.depth != null ? x.depth : lv === 'sg' ? DEP_RX + (sd === '37' ? ' · 경북 시군은 소분류까지(경상북도 사업체조사)' : '') + ' · 읍면동은 국민연금 사업장 기준' : DEP_RX, refs: x.refs !== false, tail: x.tail || null, first: !!x.first };
    if (x.sds) o.sds = x.sds;
    return GBQ.path(host, o);
  }
  function renderIn(body, r, R0, ghost) {
    var avail = ORDER[r.level].filter(function (k) { return R0[k]; });
    if (avail.indexOf(st.ds) < 0) { st.ds = avail[0] || null; st.node = '0'; st.si = 1; }

    // 제목
    var head = el('div', 'rx-title');
    var gp = window.GBQ && !ghost ? regionPath(body, r) : null;
    if (!gp) { // 경로 줄을 못 그리면(보고서용 그림자 화면 등) 예전 한 줄 경로
      var crumb = el('p', 'crumb');
      var chain = chainOf(r);
      chain.forEach(function (c, i) {
        if (i) crumb.appendChild(document.createTextNode(' › '));
        if (i < chain.length - 1) { var a = el('a', null, c.name); a.href = '#analysis/' + c.id; crumb.appendChild(a); }
        else crumb.appendChild(el('span', null, c.name));
      });
      head.appendChild(crumb);
    }
    head.appendChild(el('h3', null, fullName(r)));
    var kids = kidsOfRegion(r.id);
    head.appendChild(el('p', 'rx-meta', (isGroup(r) ? '5극3특 초광역권(' + r.members.map(function (m) { return BY[m].name; }).join('+') + ' 합산)' : SHORT_LEVEL[r.level] + (r.id === '32' || r.id === '35' || r.id === '39' ? ' · 5극3특의 특별자치도' : '')) + (kids.length ? ' · 하위 지역 ' + kids.length + '곳' : '') + ' · 자료 ' + avail.map(function (k) { return DS[k].name; }).join(', ')));
    body.appendChild(head);
    // 같은 지역으로 이어지는 화면: 세세분류 표, 보고서
    var lk = el('div', 'chips rx-links'); lk.appendChild(el('span', 'chips-l', '이 지역으로'));
    var la = el('a', null, '산업분류별 표(대·중·세세분류)'); la.href = '#analysis/ksic/' + r.id + '/' + (r.level === 2 ? 3 : 6) + '/' + (st.node && st.node !== '0' ? st.node.charAt(0) : (r.level === 2 ? '' : 'C')); lk.appendChild(la);
    var lb = el('a', 'rx-smart'), lbi = S('svg', { 'aria-hidden': 'true' }, lb); S('use', { href: '#i-spark' }, lbi); lb.appendChild(document.createTextNode('스마트 분석으로 보고서 만들기')); lb.href = '#analysis/smart/' + encodeURIComponent('r:' + r.id + ';k:' + (st.node || '0') + (st.y0 ? ';y0:' + st.y0 : '') + (st.y1 ? ';y1:' + st.y1 : '') + ';p:size,trend,lq,ss,prod,kids,dist,trade,econ,pop'); lk.appendChild(lb);
    var lr = el('button', 'btn primary rx-rep', '이 화면 전체를 보고서로 저장(한글, 그래프 포함)'); lr.type = 'button'; lk.appendChild(lr);
    lr.addEventListener('click', function () { busy(lr, regionReport(r)); });
    if (window.GBShare) lk.appendChild(GBShare.button('rx-kshare'));
    body.appendChild(lk);
    if (kids.length && !gp) {
      var chips = el('div', 'chips');
      chips.appendChild(el('span', 'chips-l', r.level === 0 || isGroup(r) ? '시도 바로가기' : '시군구 바로가기'));
      kids.forEach(function (k) { var a = el('a', null, k.name); a.href = '#analysis/' + k.id; chips.appendChild(a); });
      body.appendChild(chips);
    }
    tiles(body, r);
    if (!ghost) onePage(body, r);
    spanBar(body, ghost);
    if (!ghost) markTabs(r);
    mapCard(body, r);
    dongCard(body, r);
    if (!ghost) compareCard(body, r);

    var jump = el('nav', 'rx-jump'); jump.setAttribute('aria-label', '이 화면 안 바로가기');
    body.appendChild(jump);
    var grid = el('div', 'charts'); body.appendChild(grid);
    var parts = [];
    if (r.level === 2 || r.id === '29') parts.push(['rx-dong', '읍면동']);
    if (r.level) parts.push(['rx-cmp', '경쟁 지역 비교']);
    if (st.ds) {
      parts.push(['rx-ind', '산업 구조']);
      industry(grid);
      if (st.rid !== refId(st.ds)) { parts.push(['rx-kpi', '분석지표']); indicators(grid); }
      parts.push(['rx-trend', '추이']);
      trend(grid);
      if (longTrend(grid)) parts.push(['rx-long', '20년 추이']);
      if (st.rid !== refId(st.ds)) { parts.push(['rx-port', '포트폴리오']); portfolio(grid); }
      parts.push(['rx-peer', '지역 비교']);
      peers(grid);
    }
    if (R0.trade) { parts.push(['rx-trade', '수출']); trade(grid); }
    if (R0.nps || R0.listed || R0.factory || R0.listed_by_sido) { firstFirm = null; firms(grid); parts.push([firstFirm, '기업']); }
    if (R0.factory) { parts.push(['rx-cx', '산업단지']); cxCard(grid, r); }
    // 산업연관분석(한국은행 지역산업연관표)은 자료를 연결한 뒤 다시 보인다: parts.push(['rx-io', '산업연관']); io(grid);
    parts.push(['rx-src', '자료 출처']); sources(grid);
    parts.forEach(function (p) { var a = el('a', null, p[1]); a.href = '#' + p[0]; a.addEventListener('click', function (e) { e.preventDefault(); var t = document.getElementById(p[0]); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); jump.appendChild(a); });
  }
  function rerender(keepId) {
    var y = window.scrollY, anchor = keepId && document.getElementById(keepId), off = anchor ? anchor.getBoundingClientRect().top : 0;
    if (st.page === '5g3t') { render5g3t(); return; }
    if (st.page === 'vs') { renderVs(st.vs, st.cmp || []); var a2 = keepId && document.getElementById(keepId); if (a2) window.scrollTo(0, window.scrollY + a2.getBoundingClientRect().top - off); else window.scrollTo(0, y); return; }
    render();
    var again = keepId && document.getElementById(keepId);
    if (again) window.scrollTo(0, window.scrollY + again.getBoundingClientRect().top - off); else window.scrollTo(0, y);
  }

  function tiles(body, r) {
    var R0 = FILES[r.id], N = FILES['00'], out = [];
    var main = R0.est ? 'est' : R0.moel ? 'moel' : null;
    if (main) {
      var b = block(r.id, main), yrs = R0.years[main], yi = lastYi(b, yrs, 1);
      var emp = v(b, '0', 1, yi), est = v(b, '0', 0, yi);
      var series = b['0'][1];
      var i0t = w0(yrs), g = cagr(series.slice(i0t, yi + 1), yrs.slice(i0t, yi + 1));
      var y0 = yrs[i0t];
      out.push(['종사자수', fmt(emp), '명', yrs[yi] + '년 · ' + DS[main].name + (g != null ? ' · ' + String(y0).slice(2) + '~' + String(yrs[yi]).slice(2) + '년 연평균 ' + signed(g, 1) + '%' : '')]);
      out.push(['사업체수', fmt(est), '개', yrs[yi] + '년 · ' + DS[main].org]);
      var c = v(b, 'C', 1, yi);
      if (c != null && emp) {
        var share = c / emp * 100, nb = block('00', main), l = r.id === '00' ? null : lq(b, nb, 'C', 1, yi);
        out.push(['제조업 비중', fmt(share, 1), '%', '종사자 기준' + (l != null ? ' · 입지계수 ' + fmt(l, 2) : '')]);
      }
    }
    if (R0.mmc) {
      var m = block(r.id, 'mmc'), my = R0.years.mmc, mi = lastYi(m, my, 2), ship = v(m, 'C', 2, mi), nm = block('00', 'mmc');
      var natShip = v(nm, 'C', 2, mi);
      if (ship != null) out.push(['제조업 출하액', money(ship).replace(/ 원$/, ''), '원', my[mi] + '년 · 10명 이상' + (r.id !== '00' && natShip ? ' · 전국의 ' + fmt(ship / natShip * 100, 1) + '%' : '')]);
    }
    if (R0.trade) {
      var tr = R0.trade, ty = IDX.years.trade, ti = ty.length - 1, ex = 0, nex = 0;
      Object.keys(tr.hs).forEach(function (h) { ex += tr.hs[h][0][ti]; });
      Object.keys(N.trade.hs).forEach(function (h) { nex += N.trade.hs[h][0][ti]; });
      out.push(['수출액', fmt(ex / 1e5, 0), '억 달러', ty[ti] + '년 · 관세청' + (r.id !== '00' ? ' · 전국의 ' + fmt(ex / nex * 100, 1) + '%' : '')]);
    }
    if (R0.nps && R0.nps.length) {
      var e = 0; R0.nps.forEach(function (x) { e += x.emp; });
      var lb = R0.nps.map(function (x) { return x.label; }).filter(Boolean);
      out.push(['국민연금 가입자', fmt(e), '명', (IDX.nps.ym || '').replace('-', '년 ') + '월 · 사업장 가입자' + (lb.length > 1 ? ' · 새 구 ' + lb.join('·') + ' 합계' : lb.length ? ' · 새 ' + lb[0] + ' 전체' : '')]);
    }
    if (R0.factory) out.push(['등록공장', fmt(R0.factory.n), '곳', '팩토리온 · 산업단지 안 ' + fmt(R0.factory.in_complex / R0.factory.n * 100, 0) + '%']);
    var box = el('div', 'stats rx-stats');
    out.slice(0, 6).forEach(function (t) {
      var s = el('div', 'stat');
      s.appendChild(el('div', 'l', t[0]));
      var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s.appendChild(vv);
      s.appendChild(el('div', 'd', t[3]));
      box.appendChild(s);
    });
    if (XQ) { var kw = el('div', 'rx-kwrap'); kw.appendChild(box); body.appendChild(kw); XQ(kw, 'rx-stats'); } // 핵심 지표 묶음도 조건 띠
    else body.appendChild(box);
  }

  /* ───── 지역 한 장: 상장사·아파트 실거래·인구·산학연·생활 인프라를 한눈에, 누르면 같은 지역이 선택된 상세 화면으로 ─────
     지역 코드: data/region/sggmap.json(scripts/build_sggmap.py, 통계 시군구 ↔ 법정동 5자리). 숫자는 각 상세 화면이 읽는 같은 파일에서 그대로 가져온다:
     상장사 data/region/r(전자공시)·data/market/fac.json(공장), 실거래 data/rtms/summary.json(부동산 실거래 화면의 '최근 12개월'),
     인구 data/pop/pop.json(인구·지역소멸 화면), 산학연 data/sanhak/sanhak.json(산학연 벤처기업), 생활 인프라 data/poi/index.json(부동산 지도 시설).
     시세·매매 등 관리자 금고 자료는 쓰지 않는다. 검증: tools/check/onepage_check.js */
  var ONE = null;
  function oneJ(u) { var p = window.GB && GB.json ? GB.json(u) : fetch(u).then(function (x) { if (!x.ok) throw new Error(u); return x.json(); }); return p.catch(function () { return null; }); }
  function oneLoad() {
    if (!ONE) ONE = Promise.all([get('sggmap.json').catch(function () { return null; }), oneJ('data/market/fac.json'), oneJ('data/rtms/summary.json'), pLoad().catch(function () { return null; }), oneJ('data/sanhak/sanhak.json'), oneJ('data/poi/index.json')])
      .then(function (a) { var o = { map: a[0], fac: a[1], rt: a[2], pop: a[3], sh: a[4], poi: a[5] }; if (!o.map) ONE = null; return o; });
    return ONE;
  }
  var ONE_T = { firm: '상장사 본사·공장', apt: '아파트 실거래', pop: '인구·지역소멸', inno: '산학연(벤처기업)', life: '생활 인프라' };
  function oneYm(t) { return t ? t.slice(0, 4) + '.' + t.slice(4, 6) : '–'; }
  function oneNz(s) { return String(s || '').replace(/\s+/g, ''); }
  function oneLawd(D, r) { // 이 지역의 법정동 5자리 목록과 관계(1 같음·sum 구 합산·part 개편으로 일부만 겹침)
    if (!D.map) return null;
    if (r.level === 2 && D.map.k[r.id]) return D.map.k[r.id];
    if (r.id === '29' && D.map.sd['29']) return { l: D.map.sd['29'].l, rel: '1', n: D.map.sd['29'].n };
    return null;
  }
  function oneIn(D, r, kc) { // 통계 시군구(또는 세종 '29')가 이 지역 안인가
    if (!kc) return false;
    if (r.level === 0) return true;
    var sd = kc.length === 2 ? kc : (D.map.k[kc] || {}).sd;
    if (r.level === 2) return kc === r.id;
    if (isGroup(r)) return r.members.indexOf(sd) >= 0;
    return sd === r.id;
  }
  function oneBack(a, r, what) { // 다른 화면으로 갈 때 '한 장으로 돌아가기' 단추가 뜨게(assets/gb-core.js GB.oneBack)
    a.addEventListener('click', function () { if (window.GB && GB.oneBack) GB.oneBack.set({ back: 'index.html#analysis/' + r.id, label: fullName(r) + ' 지역 한 장', to: a.getAttribute('href'), what: what }); });
  }
  function onePage(body, r) {
    var sec = el('section', 'rx-one'); sec.id = 'rx-one'; sec.setAttribute('aria-label', '지역 한 장'); sec.setAttribute('data-rid', r.id);
    var hd = el('div', 'rx-one-h');
    hd.appendChild(el('h4', null, '지역 한 장'));
    hd.appendChild(el('p', 'sub', '칸을 누르면 ' + J(fullName(r), '이', '가') + ' 선택된 상세 화면(상장사는 이 화면의 기업 목록)으로 갑니다.'));
    sec.appendChild(hd);
    var g = el('div', 'rx-one-g'); sec.appendChild(g);
    var C = {};
    ['firm', 'apt', 'pop', 'inno', 'life'].forEach(function (k) {
      var c = el('a', 'ro-c ro-wait'); c.setAttribute('data-k', k); c.href = '#rx-one';
      c.appendChild(el('span', 'l', ONE_T[k])); c.appendChild(el('span', 'v', '불러오는 중')); g.appendChild(c); C[k] = c;
    });
    body.appendChild(sec);
    oneLoad().then(function (D) {
      if (st.rid !== r.id || !document.body.contains(sec)) return;
      [['firm', oneFirm], ['apt', oneApt], ['pop', onePop], ['inno', oneInno], ['life', oneLife]].forEach(function (x) {
        var o; try { o = x[1](D, r); } catch (e) { o = null; }
        oneSet(C[x[0]], o || { none: '자료를 불러오지 못했습니다' }, r, x[0]);
      });
      oneRules(sec, D);
    });
  }
  function oneRules(sec, D) { // 지역 코드 연결 기준과 연결 못 한 건수(숨기지 않음)
    if (!D.map) return;
    var M = D.map.meta, rel = M.rel || {}, miss = 0;
    if (D.fac) D.fac.f.forEach(function (x) { if (!D.map.nm[oneNz(x[3]) + '|' + oneNz(x[4])]) miss++; });
    var dt = el('details', 'rx-one-rule'), sm = el('summary', null, '지역 코드 연결 기준 · 연결 못 한 건수');
    dt.appendChild(sm);
    dt.appendChild(el('p', null, '통계 시군구 코드(국가데이터처) ' + fmt(M.n) + '곳을 법정동 코드(실거래·생활 인프라)와 이었습니다: 이름이 같은 곳 ' + fmt(rel['1'] || 0) + ' · 구가 있는 시(구별 값을 더함) ' + fmt(rel.sum || 0) + ' · 행정구역 개편으로 일부만 겹치는 곳 ' + fmt(rel.part || 0) + '. 연결 못 한 법정동 ' + fmt(D.map.un.lawd.length) + '건 · 통계 시군구 ' + fmt(D.map.un.kosis.length) + '건 · 상장사 공장 ' + fmt(miss) + '건.'));
    var ul = el('ul'); M.rules.forEach(function (x) { ul.appendChild(el('li', null, x[1] + ' ↔ ' + x[2] + ': ' + x[3])); }); dt.appendChild(ul);
    dt.appendChild(el('p', 'src', '자료: ' + M.src + ' · 대응표 ' + M.built + ' (data/region/sggmap.json)'));
    sec.appendChild(dt);
  }
  function oneSet(c, o, r, k) {
    c.className = 'ro-c' + (o.none ? ' ro-none' : '');
    var l = el('span', 'l', ONE_T[k]); c.textContent = ''; c.appendChild(l);
    var v = el('span', 'v'); if (o.none) v.textContent = '※'; else { v.appendChild(document.createTextNode(o.v)); if (o.u) v.appendChild(el('small', null, o.u)); } c.appendChild(v);
    (o.d || []).forEach(function (t) { c.appendChild(el('span', 'd', t)); });
    if (o.none) c.appendChild(el('span', 'd', '※ ' + o.none));
    if (o.note) c.appendChild(el('span', 'n', '※ ' + o.note));
    if (o.s) c.appendChild(el('span', 's', o.s));
    if (o.go) c.appendChild(el('span', 'go', '→ ' + o.go));
    if (o.raw) c.setAttribute('data-v', JSON.stringify(o.raw));
    c.href = o.href || '#rx-one';
    if (o.anchor) c.addEventListener('click', function (e) { var t = document.getElementById(o.anchor); if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
    else if (o.href) oneBack(c, r, ONE_T[k]);
  }
  function oneFirm(D, r) {
    var R0 = FILES[r.id] || {}, hq = r.level === 0 ? Object.keys(R0.listed_by_sido || {}).reduce(function (a, k) { return a + R0.listed_by_sido[k]; }, 0) : (R0.listed || []).length;
    var n = 0, co = {};
    if (D.fac && D.map) D.fac.f.forEach(function (x) { var kc = D.map.nm[oneNz(x[3]) + '|' + oneNz(x[4])]; if (oneIn(D, r, kc)) { n++; co[x[0]] = 1; } });
    var nc = Object.keys(co).length;
    return { v: fmt(hq), u: '곳 본사', d: [D.fac ? '검증된 공장 ' + fmt(n) + '곳(' + fmt(nc) + '개사)' : '공장 자료 없음'],
      s: '본사: 전자공시 상장기업 개황 · 공장: 한국산업단지공단 등록공장(' + (D.fac ? D.fac.meta.base.replace(/-/g, '.') : '–') + ')을 사업보고서로 확인', go: '기업 목록', anchor: firstFirm || 'rx-listed', raw: { hq: hq, fac: n, firms: nc } };
  }
  function oneApt(D, r) {
    var m = oneLawd(D, r), T = D.rt && D.rt.cmp && D.rt.cmp.apt;
    if (!T) return { none: '실거래 자료를 불러오지 못했습니다' };
    if (!m) return { none: '시군구 단위 자료라 시군구를 고르면 보입니다', href: '#realty/apt' + (r.level === 1 && !isGroup(r) ? '/r=' + r.id : ''), go: '부동산 실거래', s: '국토교통부 아파트 매매 실거래가' };
    var nm = function (c) { var x = D.rt.sgg.filter(function (s) { return s.code === c; })[0]; return x ? x.name : c; };
    var rows = m.l.map(function (c) { return [c, T.rows[c]]; }), win = oneYm(T.win[0]) + '~' + oneYm(T.win[1]);
    var pc = function (a, b) { return a != null && b ? (a / b - 1) * 100 : null; };
    var s = '국토교통부 아파트 매매 실거래가 · 최근 12개월(' + win + ')', o = { s: s, href: '#realty/apt/s=' + m.l[0], go: '부동산 실거래', raw: { win: T.win, rows: rows.map(function (x) { return [x[0], x[1] ? x[1].l : null, x[1] ? x[1].q : null]; }) } };
    if (m.rel === '1') {
      var q = rows[0][1]; if (!q || !q.l[0]) return Object.assign(o, { none: '최근 12개월 아파트 매매 신고가 없습니다' });
      var dn = pc(q.l[0], q.q[0]), du = pc(q.l[2], q.q[2]);
      return Object.assign(o, { v: fmt(q.l[0]), u: '건', d: ['앞 12개월보다 ' + (dn == null ? '–' : signed(dn, 1) + '%'), '㎡당 중위 ' + fmt(q.l[2], 0) + '만 원' + (du == null ? '' : '(' + signed(du, 1) + '%)')] });
    }
    var tot = 0, ok = rows.filter(function (x) { return x[1]; });
    ok.forEach(function (x) { tot += x[1].l[0]; });
    var per = ok.map(function (x) { return nm(x[0]).replace(/^.+시/, '').trim() + ' ' + fmt(x[1].l[2], 0); }).join(' · ') + '만 원';
    if (m.rel === 'sum') return Object.assign(o, { v: fmt(tot), u: '건', d: ['구별 합계(' + ok.map(function (x) { return nm(x[0]).replace(/^.+시/, '').trim(); }).join('·') + ')', '㎡당 중위 ' + per], note: '중위 가격은 더할 수 없어 구별로 표시' });
    return Object.assign(o, { v: '새 구 기준', u: '', d: ok.map(function (x) { return nm(x[0]) + ' ' + fmt(x[1].l[0]) + '건 · ㎡당 ' + fmt(x[1].l[2], 0) + '만 원'; }), note: m.note });
  }
  function onePop(D, r) {
    if (!D.pop) return { none: '인구 자료를 불러오지 못했습니다' };
    var o = D.pop.r[r.id], Y = D.pop.meta.years;
    if (!o) return { none: '권역 합계는 인구 화면에서 시도별로 봅니다', href: '#analysis/pop', go: '인구·지역소멸', s: '행정안전부 주민등록인구' };
    var last = o.pop[o.pop.length - 1];
    return { v: fmt(last), u: '명', d: ['5년 ' + psg(o.g5) + '%' + (o.net5 != null && r.level ? ' · 5년 순이동 ' + psg(o.net5, 0) + '명' : ''), o.grade ? '소멸위험지수 ' + fmt(o.idx, 2) + ' · ' + pGrade(o) : ''].filter(Boolean),
      s: Y[Y.length - 1] + '년 말 주민등록인구 · 행정안전부 · 소멸위험지수 국가데이터처 자료로 계산', href: '#analysis/pop/' + r.id, go: '인구·지역소멸', raw: { pop: last, g5: o.g5, net5: o.net5, idx: o.idx, grade: o.grade } };
  }
  function oneInno(D, r) {
    if (!D.sh) return { none: '산학연 자료를 불러오지 못했습니다' };
    var V = D.sh.venture, I = D.sh.innobiz, src = D.sh.meta.src, sd = r.level === 2 ? r.parent : r.level === 1 && !isGroup(r) ? r.id : null;
    var dt = function (k) { return (src[k] && src[k].date || '').replace(/-/g, '.'); };
    var href = '#sanhak/venture' + (sd ? '/r=' + sd + (r.level === 2 ? '/g=reg' : '') : '');
    if (r.level === 2) {
      var x = V.sgg.filter(function (y) { return y[0] === r.id; })[0], n = x ? x[3] : 0;
      return { v: fmt(n), u: '곳', d: ['벤처기업(법인, 주소 공개분)'], note: x ? '' : '주소가 공개된 법인 벤처기업이 없습니다', s: '중소벤처기업부 벤처기업명단(' + dt('venture') + ')', href: href, go: '산학연 벤처기업', raw: { venture: n } };
    }
    var keys = r.level === 0 ? Object.keys(V.by) : (isGroup(r) ? r.members : [r.id]).map(function (c) { return BY[c].short; });
    var vn = 0, inn = 0; keys.forEach(function (k) { vn += (V.by[k] || {}).n || 0; inn += (I.by[k] || {}).n || 0; });
    return { v: fmt(vn), u: '곳', d: ['벤처기업(전체)', '혁신형 중소기업 ' + fmt(inn) + '곳'], s: '중소벤처기업부 벤처기업명단(' + dt('venture') + ')·혁신형 중소기업 현황(' + dt('innobiz') + ')', href: href, go: '산학연 벤처기업', raw: { venture: vn, innobiz: inn } };
  }
  var LIFE = [['hosp', '병·의원'], ['pharm', '약국'], ['school', '초·중·고'], ['park', '공원'], ['rail', '철도역'], ['subway', '지하철·도시철도역']];
  function oneLife(D, r) {
    var m = oneLawd(D, r);
    if (!D.poi) return { none: '생활 인프라 자료를 불러오지 못했습니다' };
    if (!m) return { none: '시군구 단위 자료라 시군구를 고르면 보입니다', href: 'land/', go: '부동산 지도', s: '공공데이터포털 표준데이터' };
    var P = D.poi.sgg, sum = {}, part = m.rel === 'part';
    LIFE.forEach(function (k) { sum[k[0]] = 0; m.l.forEach(function (c) { sum[k[0]] += (P[c] || {})[k[0]] || 0; }); });
    var line = function (o) { return LIFE.slice(1).map(function (k) { return k[1] + ' ' + fmt(o[k[0]] || 0); }).join(' · '); };
    var o = { s: '공공데이터포털 표준데이터 · 분류별 기준일은 부동산 지도 ⓘ', href: 'land/#apt/' + m.l[0], go: '부동산 지도 시설', raw: { codes: m.l, sum: sum } };
    if (part) return Object.assign(o, { v: '새 구 기준', u: '', d: m.l.map(function (c) { var q = P[c] || {}; return String(q.n || c).replace(/^\S+\s/, '') + ' 병·의원 ' + fmt(q.hosp || 0) + ' · 초·중·고 ' + fmt(q.school || 0); }), note: m.note });
    return Object.assign(o, { v: fmt(sum.hosp), u: '병·의원', d: [line(sum)], note: m.rel === 'sum' ? '구별 자료를 더한 값' : '' });
  }

  function dsSwitch(c, keepId) {
    var r = BY[st.rid], R0 = FILES[st.rid];
    var avail = ORDER[r.level].filter(function (k) { return R0[k]; });
    if (avail.length > 1) seg(c, avail.map(function (k) { return [k, DS[k].name]; }), st.ds, function (k) {
      st.ds = k; var b = block(st.rid, k); if (!b || !b[st.node]) st.node = '0'; if (st.si >= DS[k].series.length) st.si = 1; rerender(keepId);
    }, '자료 고르기');
    if (DS[st.ds].series.length > 2) seg(c, DS[st.ds].series.map(function (s, i) { return [i, s]; }).sort(function (a, b) { return a[0] === 1 ? -1 : b[0] === 1 ? 1 : a[0] - b[0]; }), st.si, function (i) { st.si = i; rerender(keepId); }, '지표 고르기');
  }
  function nodeCrumb(c, keepId) {
    var path = []; for (var k = st.node; k != null; k = parentOf(k)) path.unshift(k);
    var nav = el('nav', 'crumb kcrumb'); nav.setAttribute('aria-label', '산업 분류 단계');
    path.forEach(function (k, i) {
      if (i) nav.appendChild(document.createTextNode(' › '));
      var label = kname(k, st.ds) + (k === '0' ? '' : ' (' + kcode(k) + ')');
      if (i < path.length - 1) { var b = el('button', 'lnk', label); b.type = 'button'; b.addEventListener('click', function () { st.node = k; rerender(keepId); }); nav.appendChild(b); }
      else nav.appendChild(el('b', null, label));
    });
    c.appendChild(nav);
  }
  var LEVEL_NAME = { 1: '대분류', 3: '중분류', 4: '소분류', 5: '세분류', 6: '세세분류' };
  var LEVELS = [[1, '대분류'], [3, '중분류'], [4, '소분류'], [5, '세분류'], [6, '세세분류']];
  function hasLevel(b, L) { return !!b && Object.keys(b).some(function (k) { return k.length === L && k !== '0'; }); }
  /* 지금 보는 업종 목록: '단계별'이면 바로 아래 단계, 분류 단계를 고르면 그 단계 전부(고른 업종 안에서) */
  function listCodes(b) {
    if (!st.lvl) return kidsOf(b, st.node);
    var pre = st.node === '0' ? '' : st.node;
    if (pre && st.lvl <= pre.length) return [];
    return Object.keys(b).filter(function (k) { return k.length === st.lvl && k !== '0' && (!pre || k.indexOf(pre) === 0); });
  }
  function levelBar(c, keepId) {
    var r = BY[st.rid], R0 = FILES[st.rid], b = block(st.rid, st.ds);
    var avail = ORDER[r.level].filter(function (k) { return R0[k]; });
    var row = el('div', 'rx-lvl');
    row.appendChild(el('span', 'rx-lvl-l', '분류 단계'));
    seg(row, [['tree', '한 단계씩']].concat(LEVELS.map(function (l) { return [l[0], l[1]]; })), st.lvl || 'tree', function (L) {
      if (L === 'tree') { st.lvl = null; rerender(keepId); return; }
      if (!hasLevel(block(st.rid, st.ds), L)) { // 이 자료에 없는 단계면 있는 자료로 바꾼다
        var alt = avail.filter(function (k) { return hasLevel(block(st.rid, k), L); })[0];
        if (alt) { st.ds = alt; if (st.si >= DS[alt].series.length) st.si = 1; if (!block(st.rid, alt)[st.node]) st.node = '0'; }
      }
      st.lvl = L; rerender(keepId);
    }, '분류 단계 고르기');
    // 업종 찾기
    var find = el('input'); find.type = 'search'; find.placeholder = '업종 찾기: 이름이나 코드(예: 자동차, 29271)'; find.setAttribute('aria-label', '업종 이름이나 코드로 찾기');
    var dl = el('datalist'); dl.id = 'rx-kfind-' + keepId; find.setAttribute('list', dl.id);
    var all = Object.keys(b).filter(function (k) { return k !== '0'; }).sort();
    all.forEach(function (k) { var o = el('option'); o.value = kname(k, st.ds) + ' (' + kcode(k) + ')'; dl.appendChild(o); });
    function pick() {
      var q = find.value.trim(); if (!q) return;
      var m = q.match(/\(([0-9A-Z]+)\)\s*$/), hit = null;
      if (m) hit = all.filter(function (k) { return kcode(k) === m[1]; })[0];
      if (!hit && /^[0-9]+$/.test(q)) hit = all.filter(function (k) { return kcode(k) === q; })[0] || all.filter(function (k) { return kcode(k).indexOf(q) === 0; })[0];
      if (!hit) hit = all.filter(function (k) { return kname(k, st.ds).replace(/\s+/g, '').indexOf(q.replace(/\s+/g, '')) >= 0; }).sort(function (a, b2) { return a.length - b2.length; })[0];
      if (hit) { st.node = hit; st.lvl = null; rerender(keepId); } else { find.value = ''; find.placeholder = '찾는 업종이 이 자료에 없습니다'; }
    }
    find.addEventListener('change', pick);
    find.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pick(); } });
    var fw = el('label', 'rx-kfind'); fw.appendChild(find); fw.appendChild(dl); row.appendChild(fw);
    c.appendChild(row);
    // 업종 코드로 고르기: 대분류 → 중분류 → 소분류 → 세분류 → 세세분류(이 지역 자료에 있는 단계까지), 고르면 바로 그 업종으로
    var kcw = el('details', 'rx-kc'); if (!window.matchMedia || !window.matchMedia('(max-width: 640px)').matches || (st.node && st.node.length > 1)) kcw.open = true;
    var kcs = el('summary', null, '업종 코드로 고르기(대분류 → ' + ((kLevels(b).slice(-1)[0] || [0, '세세분류'])[1]) + ')'); kcw.appendChild(kcs);
    kCascade(kcw, { b: b, ds: st.ds, cur: st.node, find: false, onPick: function (code) { st.node = code || '0'; st.lvl = null; rerender(keepId); } });
    var mk = el('button', 'lnk rx-kmulti', '여러 업종(대~세세분류 여러 개)을 골라 합산·나란히 보기 →'); mk.type = 'button'; kcw.appendChild(mk);
    mk.addEventListener('click', function () { kst.mode = 'multi'; kst.gsel = st.node && st.node !== '0' && st.node !== '@' ? [st.node] : []; kst.gname = ''; kst.rid = st.rid; if (kDsList(st.rid).indexOf(st.ds) >= 0) kst.ds = st.ds; var sp2 = spanOf(); if (sp2) { kst.y0 = sp2[0]; kst.y1 = sp2[1]; } KMS.seen = 0; kSetGrp(); location.hash = kHash(st.rid); });
    c.appendChild(kcw);
    if (st.lvl && !hasLevel(b, st.lvl)) {
      var wn = el('p', 'note warn', r.level === 2 ? '시군구 단위 통계는 국가데이터처·고용노동부가 대분류와 제조업 중분류까지만 공표합니다' + (r.parent === '37' || r.id === '22520' ? '(경북 시군은 「경상북도 사업체조사」로 소분류까지).' : '.') + ' ' + LEVEL_NAME[st.lvl] + '은 시도 단위에서 전 산업을 볼 수 있습니다. ' : '이 자료에는 ' + LEVEL_NAME[st.lvl] + ' 통계가 없습니다.');
      if (r.level === 2) { var lk = el('button', 'lnk', BY[r.parent].name + ' ' + LEVEL_NAME[st.lvl] + ' 보기'); lk.type = 'button'; lk.addEventListener('click', function () { st.ds = 'est'; go(r.parent); }); wn.appendChild(lk); }
      c.appendChild(wn);
    }
  }

  function industry(grid) {
    var r = BY[st.rid], ds = st.ds, D = DS[ds], b = block(st.rid, ds), rb = block(refId(ds), ds);
    var yrs = FILES[st.rid].years[ds], si = st.si, yi = lastYi(b, yrs, si);
    var isRef = st.rid === refId(ds);
    if (Q && b) { // 데이터 고르기: 하위 업종을 계열·값 변환(구성비·1년 전 대비)·정렬·상위 N 으로
      var kc = listCodes(b);
      XV = { kind: 'xs', focus: '', unitWord: '업종', colName: '업종', g: 'rank', t: 'raw', s: 'd', n: 15, m: ds + si,
        ms: D.series.map(function (sn, sj) { var m = xMeas(ds, sj, st.node); m.at = yrs[yi] + '년'; m.y = yrs[yi]; m.prev = yi > 0; m.total = v(b, st.node, sj, yi); m.pc = 0;
          m.rows = function () { return kc.map(function (k) { var x = v(b, k, sj, yi), px = yi > 0 ? v(b, k, sj, yi - 1) : null, mo = DS[ds].unit[sj] === '백만 원'; return x == null ? null : { k: k, name: kname(k, ds), v: mo ? x / 100 : x, pv: px == null ? null : mo ? px / 100 : px }; }).filter(Boolean); };
          if (m.total != null && DS[ds].unit[sj] === '백만 원') m.total /= 100; return m; }).concat(isRef ? [] : [{ k: 'lq', name: '입지계수(' + refName(ds) + ' = 1.0, ' + D.series[si] + ' 기준)', short: '입지계수', type: 'pt', unit: '', d: 2, src: D.org + ' 「' + D.name + '」. 입지계수 = (이 지역 업종 비중) ÷ (' + refName(ds) + ' 업종 비중)', prev: yi > 0, at: yrs[yi] + '년',
          rows: function () { return kc.map(function (k) { var l = lq(b, rb, k, si, yi), pl = yi > 0 ? lq(b, rb, k, si, yi - 1) : null; return l == null ? null : { k: k, name: kname(k, ds), v: l, pv: pl }; }).filter(Boolean); } }]) };
    }
    var c = card(grid, 'rx-ind', '산업 구조', D.org + ' 「' + D.name + '」 ' + yrs[yi] + '년 · ' + D.scope, true);
    dsSwitch(c, 'rx-ind');
    b = block(st.rid, st.ds);
    levelBar(c, 'rx-ind');
    nodeCrumb(c, 'rx-ind');
    var kids = listCodes(b).map(function (k) {
      var x = v(b, k, si, yi);
      return { code: k, name: kname(k, ds), x: x, lq: isRef ? null : lq(b, rb, k, si, yi), g: cagrW(b[k][si], yrs), deep: kidsOf(b, k).length > 0 };
    });
    var total = v(b, st.node, si, yi);
    var withVal = kids.filter(function (k) { return k.x != null && k.x > 0; }).sort(function (a, b2) { return b2.x - a.x; });
    var lvl = kids.length ? LEVEL_NAME[kids[0].code.length] || '' : '';
    if (!kids.length) {
      c.appendChild(el('p', 'note', st.lvl ? '고른 업종 안에 이 단계 분류가 없습니다.' : '가장 아래 단계 분류입니다. 아래 추이와 지역 비교에서 이 업종을 살펴볼 수 있습니다.'));
    } else {
      if (!isRef) legend(c, [['a', refName(ds) + '보다 특화(입지계수 1.0 이상)'], ['m', '그 밖']]);
      var money_ = D.unit[si] === '백만 원';
      var conv = function (x) { return money_ ? x / 100 : x; };
      var ax = axis(conv(withVal.length ? withVal[0].x : 1), 4);
      chartMore(c, withVal, 15, function (box, top) {
        V.barChart(box, top.map(function (k) {
          var share = total ? k.x / total * 100 : null;
          return {
            label: k.name, value: conv(k.x), cls: isRef ? 'm-b' : k.lq != null && k.lq >= 1 ? 'm-a' : 'm-m',
            aria: k.name + ' ' + show(ds, si, k.x),
            tip: { title: k.name + ' (' + kcode(k.code) + ')', rows: [[D.series[si], show(ds, si, k.x)], ['비중', pct(share) + '%'], isRef ? ['', ''] : ['입지계수', k.lq == null ? '–' : fmt(k.lq, 2)], ['연평균 증가율', k.g == null ? '–' : signed(k.g, 1) + '%']].filter(function (x) { return x[0]; }) },
            onClick: k.deep || st.lvl ? function () { st.node = k.code; st.lvl = null; rerender('rx-ind'); } : null
          };
        }), { max: ax.max, ticks: ax.ticks, tickFmt: compact, valFmt: function (x) { return money_ ? fmt(x) + '억' : compact(x); }, aria: fullName(r) + ' ' + kname(st.node, ds) + ' 하위 업종별 ' + D.series[si] });
      });
      c.appendChild(el('p', 'note', lvl + ' ' + kids.length + '개 중 ' + (withVal.length > 15 ? '그래프는 상위 15개만 먼저 그렸습니다(아래 ‘더보기’로 모두 볼 수 있습니다). ' : '') + (kids.some(function (k) { return k.deep; }) ? '막대나 표의 업종 이름을 누르면 아래 단계로 들어갑니다. ' : '') + (kids.some(function (k) { return k.x == null; }) ? '‘비공개’는 사업체가 적어 공표되지 않은 값입니다.' : '')));
    }
    if (withVal.length >= 2) (function () {
      var NM = fullName(r) + (st.node === '0' ? '' : ' ' + kname(st.node, ds)), sn = D.series[si], L = [];
      var ww = yrs.slice(w0(yrs), yi + 1), big = withVal.filter(function (k) { return total && k.x / total >= 0.01; });
      var t3 = withVal.slice(0, 3), s3 = t3.reduce(function (sum, k) { return sum + k.x; }, 0);
      L.push(yrs[yi] + '년 ' + NM + ' ' + sn + ' 기준 상위 ' + lvl + J(lvl, '은', '는').slice(lvl.length) + ' ' + t3.map(function (k) { return k.name + '(' + show(ds, si, k.x) + (total ? ', ' + pct(k.x / total * 100) + '%' : '') + ')'; }).join(', '));
      if (total && withVal.length > 3) L.push('상위 3개 업종이 전체의 **' + pct(s3 / total * 100) + '%**를 차지');
      if (!isRef) {
        var sp = withVal.filter(function (k) { return k.lq != null && k.lq >= 1; }).length, bl = big.filter(function (k) { return k.lq != null; }).sort(function (a2, b2) { return b2.lq - a2.lq; });
        L.push(refName(ds) + '보다 비중이 높은(입지계수 1.0 이상) ' + lvl + J(lvl, '은', '는').slice(lvl.length) + ' ' + withVal.length + '개 가운데 ' + sp + '개' + (bl.length ? ', 비중 1% 이상 업종 중 입지계수가 가장 높은 것은 ' + bl[0].name + '(' + fmt(bl[0].lq, 2) + ')' : ''));
      }
      var gg = big.filter(function (k) { return k.g != null; }).sort(function (a2, b2) { return b2.g - a2.g; });
      if (gg.length >= 3 && ww.length > 1) L.push(ww[0] + '~' + ww[ww.length - 1] + '년 연평균 증가율은 ' + J(gg[0].name + '(' + signed(gg[0].g, 1) + '%)', '이', '가') + ' 가장 높고 ' + J(gg[gg.length - 1].name + '(' + signed(gg[gg.length - 1].g, 1) + '%)', '이', '가') + ' 가장 낮음(비중 1% 이상 업종)');
      readBox(c, L);
    })();
    // 표: 최근 5개년 값과 지표
    var mm = ds === 'mmc', wy = yrs.slice(w0(yrs), yi + 1);
    c.appendChild(el('p', 'note tcap', '연도 칸: ' + D.series[si] + '(' + D.unit[si] + ') · 나머지는 ' + yrs[yi] + '년 기준, 증가율은 ' + wy[0] + '~' + wy[wy.length - 1] + '년 연평균'));
    var head = ['업종(코드)'].concat(wy.map(function (y) { return y + '년'; }));
    D.series.forEach(function (sn, k) { if (k !== si) head.push(sn + '(' + D.unit[k] + ')'); });
    if (mm) head.push('1인당 부가가치(백만 원)');
    head.push('비중(%)');
    if (!isRef) head.push('입지계수');
    head.push('연평균 증가율(%)');
    var list = [st.node].concat(kids.slice().sort(function (a, b2) { return (b2.x || -1) - (a.x || -1); }).map(function (k) { return k.code; }));
    function rowOf(k) {
      var x = v(b, k, si, yi), cells = [kname(k, ds) + (k === '0' ? '' : ' (' + kcode(k) + ')')];
      var f = function (z) { return z == null ? '비공개' : fmt(z); };
      wy.forEach(function (y, i) { cells.push(f(v(b, k, si, w0(yrs) + i))); });
      D.series.forEach(function (sn, j) { if (j !== si) cells.push(f(v(b, k, j, yi))); });
      if (mm) { var va = v(b, k, 3, yi), em = v(b, k, 1, yi); cells.push(va != null && em ? fmt(va / em, 1) : '–'); }
      cells.push(pct(total && x != null ? x / total * 100 : null));
      if (!isRef) { var l = k === '0' ? null : lq(b, rb, k, si, yi); cells.push(l == null ? '–' : fmt(l, 2)); }
      var g = cagrW(b[k][si], yrs); cells.push(g == null ? '–' : signed(g, 1));
      return cells;
    }
    table(c, head, list.map(function (k, i) {
      return { cells: rowOf(k), on: i === 0, pin: i === 0, go: i > 0 && (st.lvl || kidsOf(b, k).length) ? function () { st.node = k; st.lvl = null; rerender('rx-ind'); } : null };
    }), { limit: 1500 });
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    var csvHead = ['코드', '업종'];
    D.series.forEach(function (sn, j) { yrs.forEach(function (y) { csvHead.push(sn + '(' + D.unit[j] + ') ' + y); }); });
    csvHead.push('비중(%) ' + yrs[yi], '입지계수 ' + yrs[yi], '연평균 증가율(%) ' + wy[0] + '~' + wy[wy.length - 1]);
    csvButton(foot, fullName(r) + '_' + D.name + '_' + yrs[0] + '-' + yrs[yrs.length - 1] + '_' + kname(st.node, ds), csvHead, function () {
      return list.map(function (k) {
        var out = [kcode(k), kname(k, ds)];
        D.series.forEach(function (sn, j) { yrs.forEach(function (y, i) { out.push(v(b, k, j, i)); }); });
        var x = v(b, k, si, yi), l = isRef || k === '0' ? null : lq(b, rb, k, si, yi), g = cagrW(b[k][si], yrs);
        out.push(total && x != null ? +(x / total * 100).toFixed(2) : null, l == null ? null : +l.toFixed(3), g == null ? null : +g.toFixed(2));
        return out;
      });
    });
    src(foot, '자료: ' + D.org + ' 「' + D.name + '」(국가통계포털 KOSIS). 비중·입지계수(' + refName(ds) + ' 대비)·연평균 증가율(고른 기간 ' + wy[0] + '~' + wy[wy.length - 1] + '년)은 원자료로 계산. CSV에는 ' + yrs[0] + '~' + yrs[yrs.length - 1] + '년 모든 항목이 들어 있습니다.' + (ds === 'moel' ? ' 2024년부터 제11차 산업분류라 그 전 해와 바로 이어지지 않는 업종이 있습니다.' : ''));
    if (kids.length) rmeta(c, kname(st.node, ds) + ' 하위 ' + lvl + ' ' + D.series[si] + (withVal.length > 15 ? ' 상위 15개 업종' : '') + (kids.some(function (k) { return k.x == null; }) ? ', 비공개 업종은 제외' : ''), srcOf(ds, yrs[yi]), yrs[yi]);
  }

  function trend(grid) {
    var r = BY[st.rid], ds = st.ds, D = DS[ds], b = block(st.rid, ds), rid0 = refId(ds), rb = block(rid0, ds);
    var allY = FILES[st.rid].years[ds], isRef = st.rid === rid0, ti0 = w0(allY), ti1 = endIdx(allY);
    var yrs = allY.slice(ti0, ti1 + 1);
    var cut = function (arr) { return arr ? arr.slice(ti0, ti1 + 1) : arr; };
    if (Q) { // 데이터 고르기: 처음은 이 통계 계열 모두(첫해 = 100), 한 계열을 고르면 비교 지역(기준 지역)을 함께
      var xms = D.series.map(function (sn, sj) { return xMeas(ds, sj, st.node); });
      ['est', 'mmc', 'moel', 'gbs'].forEach(function (k) { var bk = k !== ds && block(st.rid, k); if (bk && bk[st.node]) DS[k].series.forEach(function (sn, sj) { xms.push(xMeas(k, sj, st.node)); }); });
      XV = { kind: 'ts', nat: 'Y', u: 'Y', win: [String(yrs[0]), String(yrs[yrs.length - 1])], span: Q.span(yrs[0], yrs[yrs.length - 1]), reg: st.rid, regName: xShort(st.rid), regs: xRegs(st.rid), rankRegs: xRank(st.rid), nat0: rid0, natName: refName(ds), c0: isRef ? [] : [rid0], popKey: xPop,
        ms: [{ k: 'all', name: kname(st.node, ds) + ' ' + D.series.join('·') + '(' + D.name + ')', short: D.series.join('·'), type: 'stock', rule: 'end', unit: '', d: 0, src: xms[0].src, multi: true, sm: true, tf: ['raw', 'idx', 'yoy', 'pop'],
          ser: function (code) { return [].concat.apply([], D.series.map(function (sn, sj) { return xms[sj].ser(code); })); }, need: xms[0].need }].concat(xms), m: 'all', t: 'idx' };
    }
    var c = card(grid, 'rx-trend', '추이: ' + kname(st.node, ds), (isRef ? '' : refName(ds) + josa(refName(ds)) + ' 견준 ') + '지수(첫해 = 100) · ' + yrs[0] + '~' + yrs[yrs.length - 1] + '년(분석 기간) · ' + D.name, true);
    legend(c, isRef ? [['line a', fullName(r)]] : [['line a', fullName(r)], ['line b', refName(ds)]]);
    var panels = D.series.map(function (s, i) {
      return { title: s, a: b[st.node] ? cut(b[st.node][i]) : [], b: isRef || !rb[st.node] ? null : cut(rb[st.node][i]), fmt: function (x) { return show(ds, i, x); } };
    });
    chartBox(c, function (box) { lines(box, panels, yrs, { aName: fullName(r), bName: refName(ds), aria: fullName(r) + ' ' + kname(st.node, ds) + ' 추이' }); });
    (function () {
      var L = [];
      panels.forEach(function (p, i) {
        var a = p.a || [], i0 = -1, i1 = -1; a.forEach(function (x, k) { if (x != null) { if (i0 < 0) i0 = k; i1 = k; } });
        if (i0 < 0 || i1 <= i0 || !a[i0]) return;
        var g = (a[i1] / a[i0] - 1) * 100, n = yrs[i1] - yrs[i0], cg = (Math.pow(a[i1] / a[i0], 1 / n) - 1) * 100;
        var s1 = yrs[i0] + '→' + yrs[i1] + '년 ' + J(p.title, '은', '는') + ' ' + show(ds, i, a[i0]) + '에서 ' + RO(show(ds, i, a[i1])) + ' **' + fmt(Math.abs(g), 1) + '% ' + (Math.round(g * 10) === 0 ? '변화 없음' : g > 0 ? '증가' : '감소') + '**(연평균 ' + signed(cg, 1) + '%)';
        if (p.b && p.b[i0] && p.b[i1] != null) { var gb = (p.b[i1] / p.b[i0] - 1) * 100, df = Math.round(g * 10) / 10 - Math.round(gb * 10) / 10; s1 += ', ' + refName(ds) + ' 같은 업종(' + signed(gb, 1) + '%)보다 ' + (Math.round(df * 10) === 0 ? '같은 흐름' : fmt(Math.abs(df), 1) + '%p ' + (df > 0 ? '높음' : '낮음')); }
        L.push(s1);
        var mx = -Infinity, im = -1; a.forEach(function (x, k) { if (x != null && x > mx) { mx = x; im = k; } });
        if (im !== i1 && im > i0) L.push(p.title + ' 정점은 ' + yrs[im] + '년(' + show(ds, i, mx) + ')이고 ' + yrs[i1] + '년은 그보다 ' + fmt(Math.abs((a[i1] / mx - 1) * 100), 1) + '% 적음');
      });
      readBox(c, L);
    })();
    var head = ['연도'];
    D.series.forEach(function (s, i) { head.push(s + '(' + D.unit[i] + ')'); });
    if (!isRef) D.series.forEach(function (s, i) { head.push(refName(ds) + ' ' + s); });
    function row(i, raw) {
      var out = [String(yrs[i])];
      var f = raw ? function (z) { return z; } : function (z) { return z == null ? '비공개' : fmt(z); };
      D.series.forEach(function (s, k) { out.push(f(v(b, st.node, k, ti0 + i))); });
      if (!isRef) D.series.forEach(function (s, k) { out.push(f(v(rb, st.node, k, ti0 + i))); });
      return out;
    }
    table(c, head, yrs.map(function (y, i) { return { cells: row(i, false) }; }));
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, fullName(r) + '_' + kname(st.node, ds) + '_추이', head, function () { return yrs.map(function (y, i) { return row(i, true); }); });
    src(foot, '자료: ' + D.org + ' 「' + D.name + '」. 지수는 값이 있는 첫해를 100으로 둔 값입니다.');
    rmeta(c, '지수는 값이 있는 첫해를 100으로 둔 값' + (isRef ? '' : ', 비교 대상은 ' + refName(ds) + ' 같은 업종'), D.org + ' 「' + D.name + '」 ' + (yrs[0] === yrs[yrs.length - 1] ? yrs[0] : yrs[0] + '~' + yrs[yrs.length - 1]) + '년', yrs[yrs.length - 1]);
  }

  /* ───── 20년 추이: 기준(조사 방식·산업분류)이 다른 옛 통계를 지금 통계와 잇지 않고 나란히 그린다 ───── */
  function longFams(rid, node) {
    var F = FILES[rid] || {}, L = F.long || {}, LY = IDX.long_years || {}, fams = [];
    if (!node || node === '@' || node.length > 3) return fams;
    var row = function (blk) { return blk && blk[node] ? blk[node] : null; };
    if (row(L.esh) && row(F.est)) fams.push({ key: 'est', title: '전국사업체조사(종사자 1명 이상)', segs: [
      { years: LY.esh, row: row(L.esh), label: '조사기반 · 제10차 산업분류', cls: 'm' },
      { years: F.years.est, row: row(F.est), label: '등록기반 · 제11차 산업분류', cls: 'a' }],
      brk: [[F.years.est[0], '등록기반 전환']], note: '2020년부터 행정자료를 쓰는 등록기반으로 바뀌어, 2020년은 두 방식의 값이 함께 있고 서로 다름. 증감은 같은 방식 안에서만 견줌' });
    if (node !== '0' && row(L.mmh) && row(F.mmc)) fams.push({ key: 'mmc', title: '광업·제조업조사(종사자 10명 이상)', segs: [
      { years: LY.mmh, row: row(L.mmh), label: '제10차 산업분류', cls: 'm' },
      { years: F.years.mmc, row: row(F.mmc), label: '제11차 산업분류', cls: 'a' }],
      brk: [[F.years.mmc[0], '제11차 분류']], note: '2016년은 두 산업분류로 함께 집계된 해. 2010년 값은 국가통계포털 이 통계표에 없음' });
    if (row(L.moh) && row(F.moel)) fams.push({ key: 'moel', title: '사업체노동실태현황(고용노동부)', segs: [
      { years: LY.moh, row: row(L.moh), label: '제8·9차 산업분류', cls: 'm' },
      { years: F.years.moel, row: row(F.moel), label: '제10·11차 산업분류', cls: 'a' }],
      brk: [[LY.moh[0] <= 2007 ? 2007 : null, '제9차'], [F.years.moel[0], '통계표 변경']].filter(function (x) { return x[0]; }),
      note: '2004~2006년은 제8차, 2007~2016년은 제9차, 2017년부터는 다른 통계표(제10차, 2024년부터 제11차)라 이어지는 해의 증감은 그대로 읽지 않음' });
    return fams;
  }
  function longChart(box, fam, si, name) {
    V.fresh(box);
    var W = box.clientWidth; if (!W) return;
    var H = 280, Lm = 64, Rm = 18, Tp = 30, B = 30;
    var y0 = Infinity, y1 = -Infinity, vmax = 0;
    fam.segs.forEach(function (sg) { y0 = Math.min(y0, sg.years[0]); y1 = Math.max(y1, sg.years[sg.years.length - 1]); sg.row[si].forEach(function (x) { if (x != null) vmax = Math.max(vmax, x); }); });
    if (!vmax) return;
    var step = Math.pow(10, Math.floor(Math.log10(vmax / 4))), m = vmax / 4 / step; step *= m > 5 ? 10 : m > 2 ? 5 : m > 1 ? 2 : 1;
    var top = Math.ceil(vmax * 1.05 / step) * step;
    var svg = S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': name });
    function X(y) { return Lm + (y1 === y0 ? 0 : (y - y0) * (W - Lm - Rm) / (y1 - y0)); }
    function Y(x) { return Tp + (top - x) / top * (H - Tp - B); }
    for (var t = 0; t <= top + 1e-9; t += step) { S('line', { x1: Lm, x2: W - Rm, y1: Y(t), y2: Y(t), 'class': t === 0 ? 'axis' : 'grid' }, svg); T(svg, Lm - 6, Y(t) + 4, fmt(t), '', 'end'); }
    var every = (W - Lm - Rm) / (y1 - y0 || 1) < 34 ? ((W - Lm - Rm) / (y1 - y0 || 1) < 18 ? 4 : 2) : 1;
    var xl = [];
    for (var yy = y0; yy <= y1; yy++) if ((yy - y0) % every === 0 || yy === y1) xl.push(yy);
    if (xl.length > 1 && X(xl[xl.length - 1]) - X(xl[xl.length - 2]) < 36) xl.splice(xl.length - 2, 1); // 마지막 해와 붙는 바로 앞 눈금은 뺀다
    xl.forEach(function (yy) { T(svg, X(yy), H - 6, String(yy), '', 'middle'); });
    fam.brk.forEach(function (b) {
      if (b[0] <= y0 || b[0] > y1) return;
      S('line', { x1: X(b[0]), x2: X(b[0]), y1: Tp - 6, y2: H - B, 'class': 'brk' }, svg);
      T(svg, X(b[0]) + 4, Tp - 10, b[1], 'quad', 'start');
    });
    fam.segs.forEach(function (sg) {
      var d = '', pen = false;
      sg.years.forEach(function (yy, i) { var x = sg.row[si][i]; if (x == null) { pen = false; return; } d += (pen ? 'L' : 'M') + X(yy) + ',' + Y(x); pen = true; });
      S('path', { d: d, 'class': 'l-' + sg.cls }, svg);
      sg.years.forEach(function (yy, i) { var x = sg.row[si][i]; if (x != null) S('circle', { cx: X(yy), cy: Y(x), r: 3, 'class': 'm-' + sg.cls }, svg); });
    });
    var hair = S('line', { x1: 0, x2: 0, y1: Tp, y2: H - B, 'class': 'hair', visibility: 'hidden' }, svg);
    var w = (W - Lm - Rm) / (y1 - y0 || 1);
    for (var yh = y0; yh <= y1; yh++) (function (yr) {
      var hit = S('rect', { x: X(yr) - w / 2, y: Tp, width: w, height: H - Tp - B, 'class': 'hit', tabindex: 0, 'aria-label': name + ' ' + yr + '년' }, svg);
      V.bindTip(box, hit, function () {
        var rows = [];
        fam.segs.forEach(function (sg) { var i = sg.years.indexOf(yr); if (i < 0) return; var x = sg.row[si][i]; rows.push([sg.label, x == null ? '–' : show(fam.key, si, x)]); });
        return { title: yr + '년', rows: rows.length ? rows : [['', '자료 없음']] };
      }, function () { hair.setAttribute('x1', X(yr)); hair.setAttribute('x2', X(yr)); hair.setAttribute('visibility', 'visible'); }, function () { hair.setAttribute('visibility', 'hidden'); });
    })(yh);
    box.appendChild(svg);
  }
  function longTrend(grid) {
    var r = BY[st.rid], fams = longFams(st.rid, st.node);
    if (!fams.length) return false;
    var allY = [];
    fams.forEach(function (f) { f.segs.forEach(function (sg) { allY = allY.concat(sg.years); }); });
    var ya = Math.min.apply(null, allY), yb = Math.max.apply(null, allY);
    var LY = []; for (var ly = ya; ly <= yb; ly++) LY.push(String(ly));
    var lw = yWin(LY, st.lper), la = +LY[lw[0]], lb = +LY[lw[1]];
    LONGLAB = la === lb ? la + '년' : la + '~' + lb + '년';
    var c = card(grid, 'rx-long', '20년 추이: ' + kname(st.node, st.ds), ya + '~' + yb + '년 · 기준이 바뀐 해는 점선 · 옛 기준(회색)과 지금 기준(색)을 잇지 않고 나란히', true);
    perRow(c, LY, st.lper, function (v) { st.lper = v; rerender('rx-long'); }); // 그래프 기간(처음은 자료 전체)
    var srcs = [], allRead = [];
    fams.forEach(function (f0) {
      var f = { key: f0.key, title: f0.title, note: f0.note, brk: f0.brk, segs: f0.segs.map(function (sg) { // 고른 기간의 해만(표·CSV는 모든 해)
        var ix = []; sg.years.forEach(function (yy, i) { if (yy >= la && yy <= lb) ix.push(i); });
        return { label: sg.label, cls: sg.cls, years: ix.map(function (i) { return sg.years[i]; }), row: sg.row.map(function (r0) { return ix.map(function (i) { return r0 ? r0[i] : null; }); }), all: sg };
      }).filter(function (sg) { return sg.years.length; }) };
      if (!f.segs.length) return;
      var si = f.key === 'mmc' ? st.si : Math.min(st.si, 1), D = DS[f.key];
      var sub = el('div', 'long-fam'); c.appendChild(sub);
      sub.appendChild(el('h4', 'long-h', f.title + ' · ' + D.series[si] + '(' + D.unit[si] + ')'));
      legend(sub, f0.segs.map(function (sg) { return ['line ' + sg.cls, sg.label + ' ' + sg.years[0] + '~' + sg.years[sg.years.length - 1] + '년']; }));
      chartBox(sub, function (box) { longChart(box, f, si, fullName(r) + ' ' + kname(st.node, st.ds) + ' ' + f.title + ' ' + D.series[si] + ' 20년 추이'); });
      (function () { // 그래프 읽기: 기준마다 따로(기준이 다른 해끼리는 견주지 않는다)
        var L = [];
        f.segs.forEach(function (sg, k) {
          var y = [], x = []; sg.years.forEach(function (yy, i) { var v0 = sg.row[si][i]; if (v0 != null) { y.push(yy); x.push(v0); } });
          if (x.length < 2 || !x[0]) return;
          var g = (x[x.length - 1] / x[0] - 1) * 100, n = y[y.length - 1] - y[0], cg = (Math.pow(x[x.length - 1] / x[0], 1 / n) - 1) * 100;
          var mx = Math.max.apply(null, x), iy = x.indexOf(mx);
          L.push((k === f.segs.length - 1 ? '지금 기준' : '옛 기준') + '(' + sg.label.split(' · ').pop() + ') ' + y[0] + '→' + y[y.length - 1] + '년 ' + show(f.key, si, x[0]) + ' → ' + show(f.key, si, x[x.length - 1]) + ', **' + signed(g, 1) + '%**(연평균 ' + signed(cg, 1) + '%)' + (iy !== x.length - 1 ? ', 가장 많았던 해는 ' + y[iy] + '년(' + show(f.key, si, mx) + ')' : ', 마지막 해가 가장 많음'));
        });
        if (L.length) { L = L.map(function (t) { return f.title.split('(')[0] + ' ' + t; }); GBR && GBR.box(sub, L); allRead = allRead.concat(L); }
      })();
      sub.appendChild(el('p', 'note', f.note + '.'));
      var ys = [];
      f0.segs.forEach(function (sg) { sg.years.forEach(function (y) { if (ys.indexOf(y) < 0) ys.push(y); }); });
      ys.sort();
      var head = ['연도'].concat(f0.segs.map(function (sg) { return sg.label; }));
      var rowOf = function (y, raw) { return [String(y)].concat(f0.segs.map(function (sg) { var i = sg.years.indexOf(y); var x = i < 0 ? null : sg.row[si][i]; return raw ? (i < 0 ? '' : x) : (i < 0 ? '' : x == null ? '–' : fmt(x)); })); };
      table(sub, head, ys.map(function (y) { return { cells: rowOf(y, false) }; }));
      var foot = el('div', 'rx-foot'); sub.appendChild(foot);
      csvButton(foot, fullName(r) + '_' + kname(st.node, st.ds) + '_' + D.name + '_20년', head, function () { return ys.map(function (y) { return rowOf(y, true); }); });
      var fy0 = Math.min.apply(null, ys), fy1 = Math.max.apply(null, ys);
      srcs.push(D.org + ' 「' + D.name + '」 ' + fy0 + '~' + fy1 + '년(' + f0.segs.map(function (sg) { return sg.label.split(' · ')[0] + ' ' + sg.years[0] + '~' + sg.years[sg.years.length - 1] + '년'; }).join(', ') + ')');
    });
    src(c, '자료: ' + srcs.join(', ') + '. 옛 기준 값은 국가통계포털이 공표한 그대로이며, 지역 경계는 지금 시군구 기준(통합된 옛 시군은 더함).');
    rmeta(c, '옛 기준과 지금 기준을 잇지 않고 나란히 표시, 기준이 바뀐 해는 점선', srcs.join(', '), yb);
    c._read = allRead.map(function (t) { return t.replace(/\*\*/g, ''); });
    return true;
  }

  function portfolio(grid) {
    var r = BY[st.rid], ds = st.ds, D = DS[ds], b = block(st.rid, ds), rb = block(refId(ds), ds);
    var yrs = FILES[st.rid].years[ds], si = st.si, yi = lastYi(b, yrs, si);
    var items = listCodes(b).map(function (k) {
      var l = lq(b, rb, k, si, yi), ga = cagrW(b[k][si], yrs), gb = rb[k] ? cagrW(rb[k][si], yrs) : null, x = v(b, k, si, yi);
      return { k: k, lq: l, diff: ga != null && gb != null ? ga - gb : null, ga: ga, gb: gb, size: x };
    }).filter(function (i) { return i.lq != null && i.diff != null && i.size > 0; });
    var total = v(b, st.node, si, yi) || 1;
    items = items.filter(function (i) { return i.size >= total * 0.005; });
    if (items.length >= 3) { // 업종별 입지계수·증가율 격차·연평균 증가율·규모
      var pmn = D.unit[si] === '백만 원', pu = pmn ? '억 원' : D.unit[si], pdv = pmn ? 100 : 1, psrc = D.org + ' 「' + D.name + '」(국가통계포털 ' + D.tbl + ')', pw = yrs[w0(yrs)] + '~' + yrs[endIdx(yrs)] + '년';
      var pl = function () { return items; }, pnm = function (o) { return kname(o.k, ds); };
      XV = XS({ unitWord: '업종', n: 15, ms: [XM('lq', '입지계수(' + refName(ds) + ' = 1.00)', 'pt', '', 2, psrc, yrs[yi] + '년', XR(pl, function (o) { return o.lq; }, pnm)),
        XM('diff', '연평균 증가율의 ' + refName(ds) + ' 대비 차이(%p)', 'pt', '%p', 1, psrc, pw, XR(pl, function (o) { return o.diff; }, pnm), { short: '증가율 격차' }),
        XM('ga', '연평균 증가율(%)', 'rate', '%', 1, psrc, pw, XR(pl, function (o) { return o.ga; }, pnm)),
        XM('size', D.series[si] + '(' + pu + ')', pmn ? 'flow' : 'stock', pu, 0, psrc, yrs[yi] + '년', XR(pl, function (o) { return o.size / pdv; }, pnm), { total: total / pdv })] });
    }
    var c = card(grid, 'rx-port', '업종 포트폴리오', '가로 입지계수(' + yrs[yi] + '년), 세로 연평균 증가율의 ' + refName(ds) + josa(refName(ds)) + ' 차이(%p), 원 크기 ' + D.series[si] + ' · ' + kname(st.node, ds) + ' 하위 업종', true);
    if (items.length < 3) { c.appendChild(el('p', 'note', '이 단계에서는 비교할 업종이 3개보다 적어 그림을 그리지 않았습니다.')); return; }
    var wyP = yrs.slice(w0(yrs), endIdx(yrs) + 1);
    rmeta(c, '가로축은 ' + yrs[yi] + '년 입지계수(' + refName(ds) + ' = 1.0), 세로축은 ' + wyP[0] + '~' + wyP[wyP.length - 1] + '년 연평균 증가율의 ' + refName(ds) + ' 대비 차이(%p), 원 크기는 ' + D.series[si] + ', ' + kname(st.node, ds) + ' 하위 업종 가운데 비중 0.5% 이상',
      srcOf(ds, wyP[0] === yrs[yi] ? yrs[yi] : wyP[0] + '~' + yrs[yi]), yrs[yi]);
    chartBox(c, function (box) {
      V.bubbleChart(box, items.map(function (i) {
        var nm = kname(i.k, ds);
        return {
          lq: i.lq, diff: i.diff, size: i.size, short: nm.length > 12 ? nm.slice(0, 11) + '…' : nm,
          aria: nm + ' 입지계수 ' + fmt(i.lq, 2) + ', 격차 ' + signed(i.diff, 1) + '%p',
          tip: { title: nm + ' (' + kcode(i.k) + ')', rows: [['입지계수', fmt(i.lq, 2)], [fullName(r) + ' 증가율', signed(i.ga, 1) + '%'], [refName(ds) + ' 증가율', signed(i.gb, 1) + '%'], ['격차', signed(i.diff, 1) + '%p'], [D.series[si], show(ds, si, i.size)]] },
          onClick: kidsOf(b, i.k).length ? function () { st.node = i.k; rerender('rx-ind'); } : null
        };
      }), { aria: fullName(r) + ' 업종 포트폴리오', xLabel: '입지계수(' + refName(ds) + ' = 1.0)' });
    });
    (function () { // 그래프 읽기: 네 구역별 업종(규모 순)
      var Q = { a: [], b: [], c: [], d: [] }, nm = function (i) { return kname(i.k, ds); };
      items.slice().sort(function (x, y) { return y.size - x.size; }).forEach(function (i) { Q[i.lq >= 1 ? (i.diff >= 0 ? 'a' : 'c') : (i.diff >= 0 ? 'b' : 'd')].push(i); });
      var li = function (arr) { return arr.slice(0, 3).map(nm).join(', ') + (arr.length > 3 ? ' 등' : ''); };
      var L = [wyP[0] + '~' + wyP[wyP.length - 1] + '년 기준 ' + items.length + '개 업종 가운데 선도(특화·' + refName(ds) + '보다 빠른 성장) **' + Q.a.length + '개**' + (Q.a.length ? ': ' + li(Q.a) : '')];
      L.push('성장유망(아직 덜 모였지만 빠른 성장) ' + Q.b.length + '개' + (Q.b.length ? ': ' + li(Q.b) : ''));
      L.push('특화됐지만 ' + refName(ds) + '보다 느리게 자란 업종 ' + Q.c.length + '개' + (Q.c.length ? ': ' + li(Q.c) : '') + ', 특화도 낮고 느린 업종 ' + Q.d.length + '개');
      var big = items.slice().sort(function (x, y) { return y.size - x.size; })[0];
      if (big) L.push('규모가 가장 큰 ' + J(nm(big), '은', '는') + ' 입지계수 ' + fmt(big.lq, 2) + ', 연평균 증가율이 ' + refName(ds) + '보다 ' + fmt(Math.abs(big.diff), 1) + '%p ' + (Math.round(big.diff * 10) === 0 ? '같음' : big.diff > 0 ? '높음' : '낮음'));
      readBox(c, L);
    })();
    c.appendChild(el('p', 'note', '오른쪽 위(선도)는 특화돼 있고 더 빠르게 자란 업종, 왼쪽 위(성장유망)는 아직 덜 모였지만 빠르게 자란 업종입니다. 분류 틀일 뿐 정책 결론은 아니며, 비중 0.5% 미만 업종은 뺐습니다.'));
    var head = ['업종(코드)', '입지계수', '지역 증가율(%)', refName(ds) + ' 증가율(%)', '격차(%p)', D.series[si] + '(' + D.unit[si] + ')'];
    table(c, head, items.sort(function (a, b2) { return b2.size - a.size; }).map(function (i) {
      return { cells: [kname(i.k, ds) + ' (' + kcode(i.k) + ')', fmt(i.lq, 2), signed(i.ga, 1), signed(i.gb, 1), signed(i.diff, 1), fmt(i.size)] };
    }));
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, fullName(r) + '_포트폴리오_' + kname(st.node, ds), ['코드', '업종'].concat(head.slice(1)), function () {
      return items.map(function (i) { return [kcode(i.k), kname(i.k, ds), +i.lq.toFixed(3), +i.ga.toFixed(2), +i.gb.toFixed(2), +i.diff.toFixed(2), i.size]; });
    });
  }

  function peers(grid) {
    var r = BY[st.rid], ds = st.ds, D = DS[ds], si = st.si, rid0 = st.rid; // 받은 뒤에도 그린 때의 지역(카드별 조건)
    var par = isGroup(r) ? 'kw' : r.level === 0 ? '00' : r.parent;
    if (Q) { // 데이터 고르기: 비교 지역을 계열·입지계수·값 변환(구성비·기준 지역 대비·인구 1만 명당)·정렬·상위 N 으로(비교 자료를 받은 뒤 그린다)
      var PC = { d: null }, pf = cmpFile(ds, par, st.node), node0 = st.node;
      var pctx = function () { var rb = block(refId(ds), ds), yrs = FILES[refId(ds)].years[ds] || FILES[rid0].years[ds]; return { rb: rb, yrs: yrs }; };
      var pneed = function () { return PC.d ? null : get(pf).then(function (d) { PC.d = d; }); };
      var prow = function (sj) { var X = pctx(), yi = sj === 1 ? endIdx(X.yrs) : X.yrs.length - 1; return { yi: yi, yrs: X.yrs, at: function (row, k) { if (!row) return null; var i = yi - (k || 0); return sj === 1 && row[2] && row[2].length === X.yrs.length ? (i >= 0 ? row[2][i] : null) : k ? null : row[sj]; }, rb: X.rb }; };
      var tot = function (d, P) { var t = d['0'] ? P.at(d['0']) : null; if (ds === 'gbs' && t == null) { if (d.T) t = P.at(d.T); else { t = 0; Object.keys(d).forEach(function (k) { if (k.length === 1) t += P.at(d[k]) || 0; }); } } return t; };
      XV = { kind: 'xs', focus: rid0, unitWord: '지역', colName: '지역', g: 'rank', t: 'raw', s: 'd', n: 0, m: node0 === '0' ? ds + si : 'lq', popKey: xPop, natName: refName(ds),
        ms: D.series.map(function (sn, sj) {
          var m = xMeas(ds, sj, node0), mo = DS[ds].unit[sj] === '백만 원', dv = function (x) { return x == null ? null : mo ? x / 100 : x; };
          m.need = pneed; m.prev = sj === 1; m.sum = true;
          m.rows = function () { if (!PC.d) return []; var P = prow(sj); m.at = P.yrs[P.yi] + '년'; m.y = P.yrs[P.yi]; m.natV = dv(v(P.rb, node0, sj, P.yi)); return Object.keys(PC.d).filter(function (id) { return BY[id]; }).map(function (id) { var d = PC.d[id], row = d[node0] || (node0 === '0' && ds === 'gbs' ? d.T : null); var x = P.at(row); return x == null ? null : { k: id, name: BY[id].name, v: dv(x), pv: dv(P.at(row, 1)) }; }).filter(Boolean); };
          return m;
        }).concat(node0 === '0' ? [] : [{ k: 'lq', name: kname(node0, ds) + ' 입지계수(' + refName(ds) + ' = 1.0, ' + D.series[si] + ' 기준)', short: '입지계수', type: 'pt', unit: '', d: 2, src: D.org + ' 「' + D.name + '」. 입지계수 = (지역 안 업종 비중) ÷ (' + refName(ds) + ' 업종 비중)', need: pneed,
          rows: function () { if (!PC.d) return []; var P = prow(si), nt = v(P.rb, '0', si, P.yi), nv = v(P.rb, node0, si, P.yi); this.at = P.yrs[P.yi] + '년'; return Object.keys(PC.d).filter(function (id) { return BY[id]; }).map(function (id) { var d = PC.d[id], x = d[node0] ? P.at(d[node0]) : null, t = tot(d, P), l = x != null && t && nv && nt ? (x / t) / (nv / nt) : null; return l == null ? null : { k: id, name: BY[id].name, v: l }; }).filter(Boolean); } }]) };
    }
    var c = card(grid, 'rx-peer', '지역 비교: ' + kname(st.node, ds), (isGroup(r) ? '5극3특 8개 권역' : r.level === 2 ? BY[par].name + ' 안 시군구' : '17개 시도') + (st.node === '0' ? '의 ' + D.series[si] + ' · 업종을 고르면 입지계수로 견줍니다' : '의 입지계수(' + refName(ds) + ' 대비) · ' + D.series[si] + ' 기준'), true);
    var box = el('div'); c.appendChild(box);
    box.appendChild(el('p', 'note', '불러오는 중…'));
    get(cmpFile(ds, par, st.node)).then(function (cmp) {
      box.textContent = '';
      var rb = block(refId(ds), ds), yrs = FILES[refId(ds)].years[ds] || FILES[rid0].years[ds], yi = yrs.length - 1;
      // 종사자는 비교 파일에 연도별 값이 있어 분석 기간 끝 해로 맞춘다(사업체수 등은 마지막 해만 있음)
      if (si === 1) yi = endIdx(yrs);
      var at = function (row) { return row ? (si === 1 && row[2] && row[2].length === yrs.length ? row[2][yi] : row[si]) : null; };
      var nt = v(rb, '0', si, yi), nv = v(rb, st.node, si, yi);
      var gbsRoot = ds === 'gbs';
      var rows = Object.keys(cmp).map(function (id) {
        var d = cmp[id], x = d[st.node] ? at(d[st.node]) : st.node === '0' && ds === 'gbs' && d.T ? at(d.T) : null, tot = d['0'] ? at(d['0']) : null;
        if (gbsRoot && tot == null) { if (d.T) tot = at(d.T); else { tot = 0; Object.keys(d).forEach(function (k) { if (k.length === 1) tot += at(d[k]) || 0; }); } } // 경상북도 사업체조사의 총계는 'T'
        var l = x != null && tot && nv && nt ? (x / tot) / (nv / nt) : null;
        return { id: id, name: BY[id] ? BY[id].name : id, x: x, tot: tot, lq: l };
      }).filter(function (q) { return BY[q.id]; });
      if (rows.length < 3) { box.appendChild(el('p', 'note', '비교할 지역이 3곳보다 적습니다.')); return; }
      var withL = rows.filter(function (q) { return q.lq != null; }).sort(function (a, b2) { return b2.lq - a.lq; });
      rows.sort(function (a, b2) { return (b2.lq || -1) - (a.lq || -1); });
      var rank = {}; withL.forEach(function (q, i) { rank[q.id] = i + 1; });
      legend(box, [['a', fullName(r)], ['m', '다른 지역']]);
      var root = st.node === '0';
      if (root) { // 전체 산업은 입지계수가 늘 1이라 규모로 견준다
        withL = rows.filter(function (q) { return q.x != null; }).sort(function (a, b2) { return b2.x - a.x; });
        rank = {}; withL.forEach(function (q, i) { rank[q.id] = i + 1; });
        rows = withL.concat(rows.filter(function (q) { return q.x == null; }));
      }
      var money_ = D.unit[si] === '백만 원', conv = function (x) { return root && money_ ? x / 100 : x; };
      var mx = withL.length ? conv(root ? withL[0].x : withL[0].lq) : 1, ax = axis(root ? mx : Math.max(mx, 1.2), 4);
      var cb = el('div', 'chart'); box.appendChild(cb);
      function draw() {
        V.barChart(cb, withL.map(function (q) {
          var me = q.id === rid0;
          return {
            label: q.name, value: conv(root ? q.x : q.lq), cls: me ? 'm-a' : 'm-m', strong: me, aria: q.name + (root ? ' ' + show(ds, si, q.x) : ' 입지계수 ' + fmt(q.lq, 2)),
            tip: { title: q.name, rows: root ? [[D.series[si], show(ds, si, q.x) + ' (' + rank[q.id] + '위)'], [(r.level === 2 ? BY[par].name : '전국') + ' 중 비중', fmt(q.x / (withL.reduce(function (t, z) { return t + z.x; }, 0)) * 100, 1) + '%']]
              : [['입지계수', fmt(q.lq, 2) + ' (' + rank[q.id] + '위)'], [D.series[si], show(ds, si, q.x)], ['지역 안 비중', q.tot ? fmt(q.x / q.tot * 100, 1) + '%' : '–']] },
            onClick: me ? null : function () { go(q.id); }
          };
        }), root ? { max: ax.max, ticks: ax.ticks, tickFmt: compact, valFmt: function (x) { return money_ ? fmt(x) + '억' : compact(x); }, aria: '지역별 ' + D.series[si] }
          : { max: ax.max, ticks: ax.ticks, tickFmt: function (t) { return fmt(t, 1); }, valFmt: function (x) { return fmt(x, 2); }, ref: 1, refLabel: refName(ds) + ' 평균 1.0', aria: kname(st.node, ds) + ' 지역별 입지계수' });
      }
      cb._draw = draw; requestAnimationFrame(function () { cb._w = cb.clientWidth; draw(); }); if (ro) ro.observe(cb);
      box.appendChild(el('p', 'note', '막대를 누르면 그 지역 화면으로 넘어갑니다. ' + yrs[yi] + '년 기준이며 값이 비공개인 지역은 그래프에서 뺐습니다.'));
      if (withL.length >= 3) (function () {
        var L = [], me = withL.filter(function (q) { return q.id === rid0; })[0], N = withL.length, scope = isGroup(r) ? N + '개 권역' : r.level === 2 ? BY[par].name + ' 안 ' + N + '개 시군구' : N + '개 시도', sum = withL.reduce(function (t, z) { return t + (z.x || 0); }, 0);
        if (root) {
          L.push(yrs[yi] + '년 ' + D.series[si] + ' 상위는 ' + withL.slice(0, 3).map(function (q) { return q.name + '(' + show(ds, si, q.x) + ')'; }).join(', ') + ', 가장 적은 곳은 ' + withL[N - 1].name + '(' + show(ds, si, withL[N - 1].x) + ')');
          if (me) L.push(J(fullName(r), '은', '는') + ' ' + scope + ' 가운데 **' + rank[me.id] + '위**' + (sum ? '로 합계의 ' + fmt(me.x / sum * 100, 1) + '%' : ''));
        } else {
          L.push(yrs[yi] + '년 ' + kname(st.node, ds) + ' 입지계수 상위는 ' + withL.slice(0, 3).map(function (q) { return q.name + '(' + fmt(q.lq, 2) + ')'; }).join(', '));
          if (me) L.push(J(fullName(r), '은', '는') + ' 입지계수 **' + fmt(me.lq, 2) + '**로 ' + scope + ' 가운데 ' + rank[me.id] + '위' + (me.lq >= 1 ? ', 지역 안 이 업종 비중이 ' + refName(ds) + ' 평균의 ' + fmt(me.lq, 2) + '배' : ', 지역 안 이 업종 비중이 ' + refName(ds) + ' 평균보다 낮음'));
          var over = withL.filter(function (q) { return q.lq >= 1; }).length;
          L.push('입지계수 1.0 이상(특화)인 곳은 ' + scope + ' 가운데 ' + over + '곳');
          var bigX = withL.slice().sort(function (a2, b2) { return (b2.x || 0) - (a2.x || 0); })[0];
          if (bigX && sum) L.push(D.series[si] + ' 규모가 가장 큰 곳은 ' + bigX.name + '(' + show(ds, si, bigX.x) + ', 합계의 ' + fmt(bigX.x / sum * 100, 1) + '%)');
        }
        readBox(c, L, { into: box });
      })();
      // 전체 산업은 지역 안 비중이 늘 100%, 입지계수가 늘 1이라 두 칸을 뺀다
      var head = root ? ['지역', D.series[si] + '(' + D.unit[si] + ')', '순위'] : ['지역', D.series[si] + '(' + D.unit[si] + ')', '지역 안 비중(%)', '입지계수', '순위'];
      table(box, head, rows.map(function (q) {
        var cells = root ? [q.name, q.x == null ? '비공개' : fmt(q.x), rank[q.id] ? String(rank[q.id]) : '–']
          : [q.name, q.x == null ? '비공개' : fmt(q.x), q.x != null && q.tot ? fmt(q.x / q.tot * 100, 1) : '–', q.lq == null ? '–' : fmt(q.lq, 2), rank[q.id] ? String(rank[q.id]) : '–'];
        return { cells: cells, on: q.id === rid0, go: q.id === rid0 ? null : function () { go(q.id); } };
      }));
      var foot = el('div', 'rx-foot'); box.appendChild(foot);
      csvButton(foot, (isGroup(r) ? '5극3특' : r.level === 2 ? BY[par].name : '시도') + '_비교_' + kname(st.node, ds) + '_' + yrs[yi], ['지역코드'].concat(head), function () {
        return rows.map(function (q) { return root ? [q.id, q.name, q.x, rank[q.id] || null] : [q.id, q.name, q.x, q.x != null && q.tot ? +(q.x / q.tot * 100).toFixed(2) : null, q.lq == null ? null : +q.lq.toFixed(3), rank[q.id] || null]; });
      });
      src(foot, '자료: ' + D.org + ' 「' + D.name + '」 ' + yrs[yi] + '년.');
      rmeta(c, (isGroup(r) ? '5극3특 8개 권역' : r.level === 2 ? BY[par].name + ' 안 시군구' : '17개 시도') + '의 ' + (root ? D.series[si] : kname(st.node, ds) + ' 입지계수(' + refName(ds) + ' = 1.0, ' + D.series[si] + ' 기준)') + (rows.length > withL.length ? ', 비공개 지역은 제외' : ''), srcOf(ds, yrs[yi]), yrs[yi]);
    }).catch(function () { box.textContent = '비교 자료를 불러오지 못했습니다.'; });
  }

  function trade(grid) {
    var r = BY[st.rid], tr = FILES[st.rid].trade, N = FILES['00'].trade, ty = IDX.years.trade, ti = endIdx(ty); // 분석 기간 끝 해(요약·다른 그래프와 같은 해)
    var isNat = st.rid === '00';
    function tot(t, i, k) { var s = 0; Object.keys(t.hs).forEach(function (h) { s += t.hs[h][k][i]; }); return s; }
    var ex = tot(tr, ti, 0), nex = tot(N, ti, 0);
    var items = Object.keys(tr.hs).map(function (h) {
      var x = tr.hs[h][0][ti], n = N.hs[h] ? N.hs[h][0][ti] : 0;
      return { h: h, name: tr.names[h] || h, x: x, rca: !isNat && x && n && ex && nex ? (x / ex) / (n / nex) : null, g: cagrW(tr.hs[h][0], ty), imp: tr.hs[h][1][ti] };
    }).sort(function (a, b) { return b.x - a.x; });
    if (items.length >= 3) { // 품목별 수출액·수입액(1년 전 대비)·현시비교우위·연평균 증가율
      var tsrc = '관세청 「시도별 품목별 수출입실적」(HS 2단위)', tat = ty[ti] + '년', tpv = ti > 0;
      var trw = function (j) { return function () { return items.filter(function (i) { return tr.hs[i.h][j][ti] > 0; }).map(function (i) { var a = tr.hs[i.h][j]; return { k: i.h, name: i.name, v: a[ti] / 1e3, pv: tpv && a[ti - 1] != null ? a[ti - 1] / 1e3 : null }; }); }; };
      var tlist = function () { return items.filter(function (i) { return i.x > 0; }).map(function (i) { return { k: i.h, i: i }; }); }, tnm = function (o) { return o.i.name; };
      XV = XS({ unitWord: '품목', n: 15, ms: [XM('x', '수출액(백만 달러)', 'flow', '백만 달러', 0, tsrc, tat, trw(0), { total: ex / 1e3, prev: tpv }), XM('imp', '수입액(백만 달러)', 'flow', '백만 달러', 0, tsrc, tat, trw(1), { total: tot(tr, ti, 1) / 1e3, prev: tpv })]
        .concat(isNat ? [] : [XM('rca', '현시비교우위(전국 = 1.00)', 'pt', '', 2, tsrc + '. 현시비교우위 = (지역 수출 가운데 품목 비중) ÷ (전국 수출 가운데 품목 비중)', tat, XR(tlist, function (o) { return o.i.rca; }, tnm))])
        .concat([XM('g', '수출액 연평균 증가율(%)', 'rate', '%', 1, tsrc, ty[w0(ty)] + '~' + ty[ti] + '년', XR(tlist, function (o) { return o.i.g; }, tnm))]) });
    }
    var c = card(grid, 'rx-trade', '수출 품목', '관세청 시도별 품목별 수출입실적 · HS 2단위 · ' + ty[ti] + '년 수출액 상위 15개', true);
    if (!isNat) legend(c, [['a', '전국보다 수출 비중이 큰 품목(현시비교우위 1.0 이상)'], ['m', '그 밖']]);
    var allX = items.filter(function (i) { return i.x > 0; }), ax = axis(allX.length ? allX[0].x / 1e3 : 1, 4);
    chartMore(c, allX, 15, function (box, top) {
      V.barChart(box, top.map(function (i) {
        return {
          label: i.name.length > 22 ? i.name.slice(0, 21) + '…' : i.name, value: i.x / 1e3, cls: isNat ? 'm-b' : i.rca != null && i.rca >= 1 ? 'm-a' : 'm-m',
          aria: i.name + ' ' + fmt(i.x / 1e3) + '백만 달러',
          tip: { title: i.name + ' (HS ' + i.h + ')', rows: [['수출액', fmt(i.x / 1e3) + '백만 달러'], ['수출 중 비중', fmt(i.x / ex * 100, 1) + '%'], isNat ? ['', ''] : ['현시비교우위', i.rca == null ? '–' : fmt(i.rca, 2)], ['연평균 증가율', i.g == null ? '–' : signed(i.g, 1) + '%']].filter(function (x) { return x[0]; }) }
        };
      }), { max: ax.max, ticks: ax.ticks, tickFmt: compact, valFmt: function (x) { return compact(x); }, aria: fullName(r) + ' 수출 상위 품목(백만 달러)' });
    });
    c.appendChild(el('p', 'note', '막대 단위는 백만 달러입니다. 현시비교우위(RCA)는 지역 수출에서 그 품목이 차지하는 비중을 전국 비중으로 나눈 값으로, 입지계수와 같은 방식입니다.'))
    if (allX.length >= 3 && ex) (function () {
      var L = [], usd = function (x) { var e = x / 1e5; return fmt(e, e >= 100 ? 0 : 1) + '억 달러'; }, t3 = allX.slice(0, 3), s3 = t3.reduce(function (t, i) { return t + i.x; }, 0);
      var g0 = cagrW(ty.map(function (y, k) { return tot(tr, k, 0); }), ty);
      L.push(ty[ti] + '년 ' + fullName(r) + ' 수출은 **' + usd(ex) + '**' + (isNat ? '' : '로 전국 수출의 ' + fmt(ex / nex * 100, 1) + '%') + (g0 == null ? '' : ', ' + ty[w0(ty)] + '~' + ty[ti] + '년 연평균 ' + signed(g0, 1) + '%'));
      L.push('상위 품목은 ' + t3.map(function (i) { return i.name + '(' + fmt(i.x / ex * 100, 1) + '%)'; }).join(', ') + '이며 세 품목이 수출의 ' + fmt(s3 / ex * 100, 1) + '%');
      var big = allX.filter(function (i) { return i.x / ex >= 0.01; });
      if (!isNat) { var rr = big.filter(function (i) { return i.rca != null; }).sort(function (a2, b2) { return b2.rca - a2.rca; }); if (rr.length) L.push('수출 비중 1% 이상 품목 중 전국보다 특히 강한(현시비교우위가 가장 높은) 품목은 ' + rr[0].name + '(' + fmt(rr[0].rca, 2) + ')'); }
      var gg = big.filter(function (i) { return i.g != null; }).sort(function (a2, b2) { return b2.g - a2.g; });
      if (gg.length >= 3) L.push(ty[w0(ty)] + '~' + ty[ti] + '년 연평균 증가율은 ' + J(gg[0].name + '(' + signed(gg[0].g, 1) + '%)', '이', '가') + ' 가장 높고 ' + J(gg[gg.length - 1].name + '(' + signed(gg[gg.length - 1].g, 1) + '%)', '이', '가') + ' 가장 낮음(비중 1% 이상 품목)');
      readBox(c, L);
    })();;
    var head = ['품목(HS)', ty[ti] + '년 수출(천 달러)', '비중(%)'];
    if (!isNat) head.push('RCA');
    head.push('연평균 증가율(%)', ty[ti] + '년 수입(천 달러)');
    function row(i, raw) {
      var out = raw ? [i.h, i.name, i.x, +(i.x / ex * 100).toFixed(3)] : [i.name + ' (' + i.h + ')', fmt(i.x), fmt(i.x / ex * 100, 1)];
      if (!isNat) out.push(raw ? (i.rca == null ? null : +i.rca.toFixed(3)) : i.rca == null ? '–' : fmt(i.rca, 2));
      out.push(raw ? (i.g == null ? null : +i.g.toFixed(2)) : i.g == null ? '–' : signed(i.g, 1), raw ? i.imp : fmt(i.imp));
      return out;
    }
    var shown = items.filter(function (i) { return i.x > 0 || i.imp > 0; }), zero = items.length - shown.length;
    var rows = shown.map(function (i) { return { cells: row(i, false) }; });
    rows.unshift({ cells: ['합계', fmt(ex), '100.0'].concat(isNat ? [] : ['–']).concat([(function () { var g = cagrW(ty.map(function (y, k) { return tot(tr, k, 0); }), ty); return g == null ? '–' : signed(g, 1); })(), fmt(tot(tr, ti, 1))]), on: true });
    table(c, head, rows, { page: 21, pin: 1 });
    if (zero) c.appendChild(el('p', 'note', '※ ' + ty[ti] + '년 수출·수입이 모두 0인 품목 ' + zero + '개는 표에서 뺐습니다(CSV에는 그대로 있습니다).'));
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, fullName(r) + '_수출품목_' + ty[0] + '_' + ty[ti], ['HS', '품목'].concat(head.slice(1)).concat(ty.map(function (y) { return y + '년 수출(천 달러)'; })).concat(['품목 공식 이름(관세청)']), function () {
      return items.map(function (i) { return row(i, true).concat(tr.hs[i.h][0]).concat([(tr.full || {})[i.h] || i.name]); });
    });
    src(foot, '자료: 관세청 「시도별 품목별 수출입실적」(공공데이터포털 오픈API), ' + ty[0] + '~' + ty[ti] + '년. 수출 신고 기준 시도라 본사 소재지 등에 따라 실제 생산지와 다를 수 있습니다.');
    rmeta(c, 'HS 2단위 품목별 ' + ty[ti] + '년 수출액 상위 15개' + (isNat ? '' : ', 현시비교우위는 지역 수출 가운데 그 품목 비중 ÷ 전국 수출 가운데 그 품목 비중') + ', 수출 신고 기준 시도라 본사 소재지 등에 따라 실제 생산지와 다를 수 있음', '관세청 「시도별 품목별 수출입실적」 ' + ty[ti] + '년', ty[ti]);
  }

  function firms(grid) {
    var r = BY[st.rid], R0 = FILES[st.rid];
    // 국민연금
    if (R0.nps && R0.nps.length) {
      if (R0.nps.some(function (p) { return p.file; })) XV = LV('가입자 10명 이상 법인', ['업종']);
      else if ((R0.nps[0].ind || []).length >= 3) { // 업종별 가입자·사업장(업종 미상 제외)
        var np0 = R0.nps[0], nym = (IDX.nps.ym || '').replace('-', '년 ') + '월', nsrc = '국민연금공단 「국민연금 가입 사업장 내역」 ' + nym, nind = function () { return (np0.ind || []).filter(function (x) { return x[0] !== '업종 미상'; }).map(function (x) { return { k: x[0], x: x }; }); }, nnm = function (o) { return o.x[0].replace(/\s+/g, ' '); };
        XV = XS({ unitWord: '업종', n: 12, ms: [XM('emp', '국민연금 가입자 수(명)', 'stock', '명', 0, nsrc, nym, XR(nind, function (o) { return o.x[1]; }, nnm), { total: np0.emp }), XM('n', '국민연금 가입 사업장 수(곳)', 'stock', '곳', 0, nsrc, nym, XR(nind, function (o) { return o.x[2]; }, nnm), { total: np0.n })] });
      }
      var c = card(grid, 'rx-firms', '국민연금 가입 사업장', (IDX.nps.ym || '').replace('-', '년 ') + '월 · 가입자 3명 이상 법인, 10명 이상 개인사업장', true);
      rmeta(c, '가입자 3명 이상 법인과 10명 이상 개인사업장의 국민연금 가입자 기준으로 실제 종사자 수와 다를 수 있음, 사업장 단위 신고라 다른 지역 근무 인력이 본사 소재지에 집계될 수 있음, 업종 옆 ※는 원자료 업종코드가 실제 주된 사업과 달라 보정한 업종', '국민연금공단 「국민연금 가입 사업장 내역」 ' + (IDX.nps.ym || '').replace('-', '년 ') + '월', +(IDX.nps.ym || '0').slice(0, 4));
      var parts = R0.nps, cur = 0;
      var hold = el('div');
      if (parts.length > 1) {
        c.appendChild(el('p', 'note', '2026년 7월 인천 행정체제 개편으로 국민연금 자료는 새 구 기준입니다. 이 구와 겹치는 새 구를 골라 보세요.'));
        var segBox = el('div'); c.appendChild(segBox);
        var pick = function (i) { cur = i; segBox.textContent = ''; seg(segBox, parts.map(function (p, k) { return [k, p.label]; }), cur, pick, '새 구 고르기'); drawNps(); };
        seg(segBox, parts.map(function (p, k) { return [k, p.label]; }), cur, pick, '새 구 고르기');
      } else if (parts[0].label) c.appendChild(el('p', 'note', '국민연금 자료는 2026년 7월 개편 뒤 ' + parts[0].label + ' 기준입니다.'));
      c.appendChild(hold);
      var drawNps = function () {
        hold.textContent = '';
        var p = parts[cur];
        var mini = el('div', 'stats rx-mini');
        [['사업장', fmt(p.n), '곳'], ['가입자', fmt(p.emp), '명'], ['이달 새로 가입', fmt(p.new), '명'], ['이달 자격 상실', fmt(p.lost), '명']].forEach(function (t) {
          var s = el('div', 'stat'); s.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); vv.appendChild(el('small', null, t[2])); s.appendChild(vv); mini.appendChild(s);
        });
        hold.appendChild(mini);
        var unk = (p.ind || []).filter(function (x) { return x[0] === '업종 미상'; })[0];
        var ind = (p.ind || []).filter(function (x) { return x[0] !== '업종 미상'; }).slice(0, 12);
        var fby = fixBy(p.fix);
        if (ind.length) {
          hold.appendChild(el('h5', null, '가입자가 많은 업종'));
          var ax = axis(ind[0][1], 4), cb = el('div', 'chart'); hold.appendChild(cb);
          var draw = function () {
            V.barChart(cb, ind.map(function (x) {
              var fl = fby[x[0]], tr = [['가입자', fmt(x[1]) + '명'], ['사업장', fmt(x[2]) + '곳'], ['지역 가입자 중', fmt(x[1] / p.emp * 100, 1) + '%']];
              if (fl) tr.push(['※ 보정', fl.slice(0, 2).map(function (f) { return f[1] + '(원자료: ' + sp(f[2]) + ')'; }).join(', ') + (fl.length > 2 ? ' 외 ' + (fl.length - 2) + '곳' : '')]);
              return { label: fixLabel(x[0].replace(/\s+/g, ' '), fby), value: x[1], cls: 'm-b', aria: x[0] + ' ' + fmt(x[1]) + '명' + (fl ? ', 업종 보정 포함' : ''), tip: { title: x[0], rows: tr } };
            }), { max: ax.max, ticks: ax.ticks, tickFmt: compact, valFmt: function (x) { return fmt(x); }, aria: '국민연금 가입자가 많은 업종' });
          };
          cb._draw = draw; requestAnimationFrame(function () { cb._w = cb.clientWidth; draw(); }); if (ro) ro.observe(cb);
          (function () {
            var L = [], ym = (IDX.nps.ym || '').replace('-', '년 ') + '월', t3 = ind.slice(0, 3);
            L.push(ym + ' ' + fullName(r) + ' 국민연금 가입 사업장 ' + fmt(p.n) + '곳, 가입자 **' + fmt(p.emp) + '명**' + (p.new != null && p.lost != null ? ', 이달 새로 가입 ' + fmt(p.new) + '명·자격 상실 ' + fmt(p.lost) + '명으로 순' + (p.new - p.lost >= 0 ? '증 ' : '감 ') + fmt(Math.abs(p.new - p.lost)) + '명' : ''));
            L.push('가입자가 많은 업종은 ' + t3.map(function (x) { return x[0].replace(/\s+/g, ' ') + '(' + fmt(x[1]) + '명, ' + fmt(x[1] / p.emp * 100, 1) + '%)'; }).join(', '));
            if (ind.length >= 3) L.push('상위 3개 업종이 가입자의 ' + fmt(t3.reduce(function (t, x) { return t + x[1]; }, 0) / p.emp * 100, 1) + '%');
            readBox(c, L, { into: hold });
          })();
          if (unk) hold.appendChild(el('p', 'note warn', '업종 미상 ' + fmt(unk[1]) + '명(가입자의 ' + fmt(unk[1] / p.emp * 100, 1) + '%)은 그래프에서 제외했습니다. 업종코드가 신고되지 않은 사업장입니다.'));
          fixNote(hold, p.fix, ind.map(function (x) { return x[0]; }));
          hold.appendChild(el('p', 'note', npsCodeNote(ind.map(function (x) { return x[0]; }))));
          var fi = el('div', 'rx-foot'); hold.appendChild(fi);
          csvButton(fi, fullName(r) + (p.label ? '_' + p.label : '') + '_국민연금_업종별_' + (IDX.nps.ym || ''), ['업종', '가입자(명)', '사업장(곳)', '가입자 비중(%)'], function () {
            return (p.ind || []).map(function (x) { return [x[0].replace(/\s+/g, ' '), x[1], x[2], p.emp ? +(x[1] / p.emp * 100).toFixed(2) : '']; });
          }).textContent = '업종별 가입자 CSV(' + (p.ind || []).length + '개 업종)';
        }
        if (p.file) {
          hold.appendChild(el('h5', null, '가입자 10명 이상 법인'));
          var tools = el('div', 'rx-tools'), q = el('input'); q.type = 'search'; q.placeholder = '회사명·업종으로 찾기'; q.setAttribute('aria-label', '회사명이나 업종으로 찾기');
          tools.appendChild(q); hold.appendChild(tools);
          var tbox = el('div'); hold.appendChild(tbox); tbox.appendChild(el('p', 'note', '불러오는 중…'));
          fetch(p.file, { cache: 'no-cache' }).then(function (res) { return res.json(); }).then(function (list) {
            tbox.textContent = '';
            var head = ['회사명', '업종', '가입자(명)', '신규(명)', '상실(명)', '가입 연도'];
            var tv = table(tbox, head, [], { text: 2, limit: 300 });
            function rows(f) { return list.filter(function (x) { return !f || (x[0] + ' ' + x[1] + ' ' + (x[6] || '')).indexOf(f) >= 0; }); }
            function fill() { tv.fill(rows(q.value.trim()).map(function (x) { return { cells: [x[0] + (x[2] >= HQ_N ? ' *' : ''), x[6] ? x[1] + ' ※(원자료: ' + sp(x[6]) + ')' : sp(x[1]), fmt(x[2]), fmt(x[3]), fmt(x[4]), x[5]] }; })); }
            q.addEventListener('input', fill); fill();
            xlist(c, ['회사명', '업종', '원자료 업종', '가입자(명)', '신규(명)', '상실(명)', '가입 연도'], 3, list.map(function (x) { return [x[0] + (x[2] >= HQ_N ? ' *' : ''), sp(x[1]), x[6] ? sp(x[6]) : '', fmt(x[2]), fmt(x[3]), fmt(x[4]), x[5] == null ? '' : String(x[5])]; }));
            var foot = el('div', 'rx-foot'); tbox.appendChild(foot);
            csvButton(foot, fullName(r) + '_국민연금_법인_' + (IDX.nps.ym || ''), ['회사명', '업종(원자료)', '보정 업종', '가입자(명)', '신규(명)', '상실(명)', '가입 연도'], function () {
              return rows(q.value.trim()).map(function (x) { return [x[0], x[6] || x[1], x[6] ? x[1] : '', x[2], x[3], x[4], x[5]]; });
            });
            src(foot, '자료: 국민연금공단 「국민연금 가입 사업장 내역」(공공데이터포털). 개인사업장 이름은 싣지 않습니다. 가입자 수는 국민연금 가입자 기준이라 실제 직원 수와 다를 수 있습니다. ※ ' + FIX_MSG + '(CSV에는 원자료 업종과 보정 업종을 따로 둡니다). * 가입자 ' + fmt(HQ_N) + '명 이상: ' + NPS_HQ);
          }).catch(function () { tbox.textContent = '목록을 불러오지 못했습니다.'; });
        } else {
          xlist(c, null);
          hold.appendChild(el('p', 'note', '회사 목록은 시군구를 고르면 볼 수 있습니다.'));
          src(hold, '자료: 국민연금공단 「국민연금 가입 사업장 내역」(공공데이터포털).');
        }
      };
      drawNps();
    }
    // 상장기업
    if (R0.listed && R0.listed.length) {
      XV = LV('상장기업', ['시장', '업종']);
      var c2 = card(grid, 'rx-listed', '상장기업 ' + R0.listed.length + '곳', '본사 주소 기준 · 금융감독원 전자공시(DART)', true);
      var head2 = ['회사명', '시장', '업종', '설립', '홈페이지'];
      // 정렬은 (주)·주식회사 같은 회사 형태를 빼고 이름으로, 홈페이지는 같은 모양(소문자, 끝 / 없음)으로
      function bare(nm) { return nm.replace(/^\s*(\(주\)|㈜|주식회사|\(유\)|유한회사)\s*/, '').replace(/\s*(\(주\)|㈜|주식회사)\s*$/, ''); }
      function site(u) {
        if (!u) return null;
        var t = u.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
        var host = t.split('/')[0].toLowerCase(), rest = t.slice(host.length);
        return host ? { text: host + rest, href: 'https://' + host + rest } : null;
      }
      var rows2 = R0.listed.slice().sort(function (a, b) { return bare(a[0]).localeCompare(bare(b[0]), 'ko'); });
      table(c2, head2, rows2.map(function (x) {
        var w = site(x[5]);
        return { cells: [x[0], x[2], (KSIC[x[3]] || x[3]).replace(/\s*\(\d+~?\d*\)$/, ''), x[4], w || ''] };
      }), { text: 5 });
      var f2 = el('div', 'rx-foot'); c2.appendChild(f2);
      csvButton(f2, fullName(r) + '_상장기업', ['회사명', '종목코드', '시장', '업종코드', '업종', '설립연도', '홈페이지'], function () { return rows2.map(function (x) { return [x[0], x[1], x[2], kcode(x[3]), KSIC[x[3]] || '', x[4], x[5]]; }); });
      src(f2, '자료: 금융감독원 전자공시시스템(DART) 오픈API 기업개황. 유가증권·코스닥·코넥스 상장사의 본사 주소로 지역을 나눴습니다.');
    } else if (R0.listed_by_sido) {
      XV = XS({ unitWord: '시도', n: 0, popKey: xPop, ms: [XM('n', '상장기업 수(곳)', 'stock', '곳', 0, '금융감독원 전자공시시스템(DART) 기업개황(본사 주소 기준)', '2026년 11월', XR(function () { return Object.keys(R0.listed_by_sido).filter(function (k) { return BY[k]; }).map(function (k) { return { k: k }; }); }, function (o) { return R0.listed_by_sido[o.k]; }, function (o) { return BY[o.k].short || BY[o.k].name; }), { pc: 1e6, pcl: '인구 100만 명당', pcu: '곳', pcd: 1, y: 2026 })] });
      var c3 = card(grid, 'rx-listed', '시도별 상장기업 수', '본사 주소 기준 · 금융감독원 전자공시(DART)', true);
      rmeta(c3, '유가증권·코스닥·코넥스 상장사의 본사 주소 기준', '금융감독원 전자공시시스템(DART) 기업개황 2026년 11월', 2026);
      var arr = Object.keys(R0.listed_by_sido).map(function (k) { return [k, R0.listed_by_sido[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
      var ax3 = axis(arr[0][1], 4);
      chartBox(c3, function (box) {
        V.barChart(box, arr.map(function (x) { return { label: BY[x[0]].name, value: x[1], cls: 'm-b', aria: BY[x[0]].name + ' ' + x[1] + '곳', tip: { title: BY[x[0]].name, rows: [['상장기업', fmt(x[1]) + '곳']] }, onClick: function () { go(x[0]); } }; }),
          { max: ax3.max, ticks: ax3.ticks, tickFmt: fmt, valFmt: fmt, aria: '시도별 상장기업 수' });
      });
      var f3 = el('div', 'rx-foot'); c3.appendChild(f3);
      csvButton(f3, '시도별_상장기업수', ['시도코드', '시도', '상장기업(곳)'], function () { return arr.map(function (x) { return [x[0], BY[x[0]].name, x[1]]; }); });
      (function () {
        var tot = arr.reduce(function (t, x) { return t + x[1]; }, 0), t3 = arr.slice(0, 3);
        readBox(c3, ['상장기업 ' + fmt(tot) + '곳 가운데 본사가 많은 시도는 ' + t3.map(function (x) { return BY[x[0]].short + '(' + fmt(x[1]) + '곳, ' + fmt(x[1] / tot * 100, 1) + '%)'; }).join(', '),
          '세 곳에 ' + fmt(t3.reduce(function (t, x) { return t + x[1]; }, 0) / tot * 100, 1) + '%가 몰려 있고, 가장 적은 곳은 ' + BY[arr[arr.length - 1][0]].short + '(' + fmt(arr[arr.length - 1][1]) + '곳)']);
      })();
    }
    // 등록공장
    if (R0.factory) {
      if (R0.factory.file) XV = LV('법인 공장', ['산업단지']);
      else if (Object.keys(R0.factory.sub || {}).length >= 3) { var F0 = R0.factory;
        XV = XS({ unitWord: r.level === 0 ? '시도' : '시군구', n: 20, popKey: xPop, ms: [XM('n', '등록공장 수(곳)', 'stock', '곳', 0, '한국산업단지공단 「전국등록공장현황」', '2024년 12월 말', XR(function () { return Object.keys(F0.sub).filter(function (k) { return BY[k]; }).map(function (k) { return { k: k }; }); }, function (o) { return F0.sub[o.k]; }, function (o) { return BY[o.k].name; }), { total: F0.n, pc: 1e4, pcu: '곳', pcd: 1, y: 2024 })] }); }
      var F = R0.factory, c4 = card(grid, 'rx-factory', '등록공장 ' + fmt(F.n) + '곳', '한국산업단지공단 팩토리온 · 2024년 12월 말 등록 기준', true);
      rmeta(c4, (r.level === 0 ? '시도별' : '시군구별') + ' 등록공장 수' + (Object.keys(F.sub || {}).length > 20 ? ' 상위 20곳' : '') + ', 공장 등록을 한 제조시설 기준', '한국산업단지공단 「전국등록공장현황」 2024년 12월 말', 2024);
      var mini = el('div', 'stats rx-mini');
      [['등록공장', fmt(F.n), '곳'], ['법인 공장', fmt(F.corp), '곳'], ['산업단지 안', fmt(F.in_complex / F.n * 100, 0), '%']].forEach(function (t) {
        var s = el('div', 'stat'); s.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); vv.appendChild(el('small', null, t[2])); s.appendChild(vv); mini.appendChild(s);
      });
      c4.appendChild(mini);
      var subs = Object.keys(F.sub || {}).map(function (k) { return [k, F.sub[k]]; }).filter(function (x) { return BY[x[0]]; }).sort(function (a, b) { return b[1] - a[1]; });
      if (subs.length) {
        c4.appendChild(el('h5', null, r.level === 0 ? '시도별 등록공장' : '시군구별 등록공장'));
        var ax4 = axis(subs[0][1], 4);
        chartMore(c4, subs, 20, function (box, sl) {
          V.barChart(box, sl.map(function (x) { return { label: BY[x[0]].name, value: x[1], cls: 'm-b', aria: BY[x[0]].name + ' ' + x[1] + '곳', tip: { title: BY[x[0]].name, rows: [['등록공장', fmt(x[1]) + '곳'], ['비중', fmt(x[1] / F.n * 100, 1) + '%']] }, onClick: function () { go(x[0]); } }; }),
            { max: ax4.max, ticks: ax4.ticks, tickFmt: compact, valFmt: fmt, aria: '하위 지역별 등록공장 수' });
        });
        var fs4 = el('div', 'rx-foot'); c4.appendChild(fs4);
        csvButton(fs4, fullName(r) + '_' + (r.level === 0 ? '시도별' : '시군구별') + '_등록공장', ['지역코드', '지역', '등록공장(곳)', '비중(%)'], function () { return subs.map(function (x) { return [x[0], BY[x[0]].name, x[1], +(x[1] / F.n * 100).toFixed(2)]; }); });
      }
      (function () {
        var L = ['2024년 말 ' + fullName(r) + ' 등록공장 **' + fmt(F.n) + '곳** 가운데 법인 공장 ' + fmt(F.corp) + '곳(' + fmt(F.corp / F.n * 100, 1) + '%), 산업단지 안 공장 ' + fmt(F.in_complex / F.n * 100, 1) + '%'];
        if (subs.length >= 3) { var t3 = subs.slice(0, 3); L.push((r.level === 0 ? '시도' : '시군구') + '별로는 ' + t3.map(function (x) { return BY[x[0]].name + '(' + fmt(x[1]) + '곳, ' + fmt(x[1] / F.n * 100, 1) + '%)'; }).join(', ') + ' 순'); }
        readBox(c4, L);
      })();
      if (F.file) {
        c4.appendChild(el('h5', null, '법인 공장 목록'));
        var tools = el('div', 'rx-tools'), q = el('input'); q.type = 'search'; q.placeholder = '회사명·생산품·산업단지로 찾기'; q.setAttribute('aria-label', '회사명, 생산품, 산업단지로 찾기');
        tools.appendChild(q); c4.appendChild(tools);
        var tb = el('div'); c4.appendChild(tb); tb.appendChild(el('p', 'note', '불러오는 중…'));
        fetch(F.file, { cache: 'no-cache' }).then(function (res) { return res.json(); }).then(function (list) {
          tb.textContent = '';
          var head = ['회사명', '산업단지', '생산품'];
          var tv = table(tb, head, [], { text: 3, limit: 300 });
          function rows(f) { return list.filter(function (x) { return !f || x.join(' ').indexOf(f) >= 0; }); }
          function fill() { tv.fill(rows(q.value.trim()).map(function (x) { return { cells: [x[0], x[1] || '개별입지', x[2]] }; })); }
          q.addEventListener('input', fill); fill();
          xlist(c4, head, 3, list.map(function (x) { return [x[0], x[1] || '개별입지', x[2] || '']; }));
          var foot = el('div', 'rx-foot'); tb.appendChild(foot);
          csvButton(foot, fullName(r) + '_법인공장', head, function () { return rows(q.value.trim()); });
          src(foot, '자료: 한국산업단지공단 「전국등록공장현황」(공공데이터포털, 2024년 12월 31일 기준). 개인사업자 공장은 수에만 넣고 이름은 싣지 않습니다.');
        }).catch(function () { tb.textContent = '목록을 불러오지 못했습니다.'; });
      } else {
        var f4 = el('div', 'rx-foot'); c4.appendChild(f4);
        src(f4, '자료: 한국산업단지공단 「전국등록공장현황」(공공데이터포털, 2024년 12월 31일 기준). 공장 목록은 시군구를 고르면 볼 수 있습니다.');
      }
    }
  }

  function io(grid) {
    var r = BY[st.rid];
    var c = card(grid, 'rx-io', '산업연관분석', null, false);
    c.appendChild(el('p', null, '산업연관분석은 한 산업의 수요가 늘 때 지역 안팎에서 생산·부가가치·일자리가 얼마나 더 생기는지(유발계수)를 봅니다. 한국은행이 만드는 지역산업연관표는 시도 단위까지만 있어, 시군구는 소속 시도의 계수를 빌려 씁니다.'));
    c.appendChild(el('p', 'note', (r.level === 2 ? BY[r.parent].name : r.level === 1 ? r.name : '17개 시도') + ' 유발계수 자료를 연결하고 있습니다. 계산 방법은 주요 경제지표 소개의 산업연관분석 항목에서 먼저 볼 수 있습니다.'));
    var a = el('a', 'btn ghost', '산업연관분석 해설 보기'); a.href = '#indicators'; c.appendChild(a);
  }

  function sources(grid) {
    var r = BY[st.rid], R0 = FILES[st.rid];
    var c = card(grid, 'rx-src', '이 화면의 자료', null, false);
    var ul = el('ul', 'rx-srcs');
    Object.keys(DS).forEach(function (k) {
      if (!R0[k]) return;
      var t = (IDX.kosis_tables || {})[DS[k].tbl] || {}, y = R0.years[k];
      ul.appendChild(el('li', null, DS[k].org + ' 「' + DS[k].name + '」 ' + y[0] + '~' + y[y.length - 1] + '년 — ' + DS[k].scope + (t.last_change ? ' (KOSIS 갱신 ' + t.last_change + ')' : '')));
    });
    if (R0.trade) ul.appendChild(el('li', null, '관세청 「시도별 품목별 수출입실적」 ' + IDX.years.trade[0] + '~' + IDX.years.trade[IDX.years.trade.length - 1] + '년'));
    if (R0.nps) ul.appendChild(el('li', null, '국민연금공단 「국민연금 가입 사업장 내역」 ' + (IDX.nps.ym || '') + ' (' + (IDX.nps.released || '') + ' 공개)'));
    if (R0.listed || R0.listed_by_sido) ul.appendChild(el('li', null, '금융감독원 전자공시시스템(DART) 기업개황'));
    if (R0.factory) ul.appendChild(el('li', null, '한국산업단지공단 「전국등록공장현황」 2024년 12월 31일 기준'));
    c.appendChild(ul);
    var notes = el('ul', 'rx-srcs note');
    notes.appendChild(el('li', null, '비공개는 사업체 수가 적어 개별 사업체가 드러날 수 있어 기관이 공표하지 않은 값입니다. 0으로 바꾸지 않았습니다.'));
    notes.appendChild(el('li', null, '군위군은 2023년 7월 경상북도에서 대구광역시로 옮겨, 그 전 해 값도 대구광역시 군위군으로 모았습니다. 시도 합계는 기관이 공표한 대로 두었습니다.'));
    notes.appendChild(el('li', null, '2026년 7월 출범한 전남광주통합특별시와 인천 새 구는 통계 기준연도와 맞추려고 옛 광주광역시·전라남도와 옛 구로 나누어 보여 줍니다.'));
    notes.appendChild(el('li', null, '시군구의 일반구(예: 포항시 남구)는 시로 묶었습니다.'));
    c.appendChild(notes);
    c.appendChild(el('p', 'src', '자료를 묶은 날: ' + (IDX.built || '').slice(0, 10) + ' · 매달 자동으로 다시 받습니다.'));
  }

  /* ───── 분석지표(시군구까지 같은 지표) ───── */
  function indicators(grid) {
    var r = BY[st.rid], ds = st.ds, D = DS[ds], b = block(st.rid, ds), rb = block(refId(ds), ds);
    var yrs = FILES[st.rid].years[ds], si = st.si, yi = lastYi(b, yrs, si), i0 = w0(yrs);
    var y0 = yrs[i0], y1 = yrs[yi];
    var kids = listCodes(b);
    if (kids.length >= 3) { // 업종별 규모·입지계수·점유율·증가율·변이할당(지역할당·산업구조 효과)
      var kmn = D.unit[si] === '백만 원', ku = kmn ? '억 원' : D.unit[si], kdv = kmn ? 100 : 1, ksrc = D.org + ' 「' + D.name + '」(국가통계포털 ' + D.tbl + ')' + (kmn ? '. 백만 원을 억 원으로 나눠 적음' : ''), kat = y1 + '년', kw = y0 + '~' + y1 + '년';
      var kl = function () { return (typeof rows === 'undefined' || !rows ? [] : rows); }, knm = function (o) { return kname(o.k, ds); };
      XV = XS({ unitWord: '업종', n: 15, ms: [XM('e', D.series[si] + '(' + ku + ')', kmn ? 'flow' : 'stock', ku, 0, ksrc, kat, XR(kl, function (o) { return o.e1 == null ? null : o.e1 / kdv; }, knm), { total: (v(b, st.node, si, yi) || 0) / kdv || null }),
        XM('lq', '입지계수(' + refName(ds) + ' = 1.00)', 'pt', '', 2, ksrc + '. 입지계수 = (지역 안 업종 비중) ÷ (' + refName(ds) + ' 비중)', kat, XR(kl, function (o) { return o.lq1; }, knm)),
        XM('sh', refName(ds) + ' 같은 업종 가운데 비중(%)', 'rate', '%', 1, ksrc, kat, XR(kl, function (o) { return o.share; }, knm), { short: refName(ds) + ' 점유율' }),
        XM('gr', '연평균 증가율(%)', 'rate', '%', 1, ksrc, kw, XR(kl, function (o) { return o.gr; }, knm)),
        XM('rs', '지역할당효과(' + D.unit[si] + ')', 'chg', D.unit[si], 0, ksrc + '. 변이할당분석: 같은 업종의 ' + refName(ds) + ' 증감률과 견준 몫', kw, XR(kl, function (o) { return o.si ? o.si.rs : null; }, knm)),
        XM('im', '산업구조효과(' + D.unit[si] + ')', 'chg', D.unit[si], 0, ksrc + '. 변이할당분석: 업종 구성 덕분에 늘거나 준 몫', kw, XR(kl, function (o) { return o.si ? o.si.im : null; }, knm))] });
    }
    var c = card(grid, 'rx-kpi', '분석지표: ' + kname(st.node, ds), D.series[si] + ' 기준 · 입지계수·점유율 ' + y1 + '년 · 변이할당과 증가율 ' + y0 + '~' + y1 + '년 · ' + refName(ds) + josa(refName(ds)) + ' 비교', true);
    if (!kids.length) { c.appendChild(el('p', 'note', '아래 단계 업종이 없어 지표를 계산하지 않았습니다.')); return; }
    var E0 = v(rb, '0', si, i0), E1 = v(rb, '0', si, yi), G = E0 && E1 ? E1 / E0 - 1 : null;
    var tot = v(b, st.node, si, yi), ntot = v(rb, st.node, si, yi);
    var rows = kids.map(function (k) {
      var e0 = v(b, k, si, i0), e1 = v(b, k, si, yi), n0 = v(rb, k, si, i0), n1 = v(rb, k, si, yi);
      var g = n0 && n1 != null ? n1 / n0 - 1 : null, rr = e0 && e1 != null ? e1 / e0 - 1 : null;
      var o = { k: k, e0: e0, e1: e1, lq0: lq(b, rb, k, si, i0), lq1: lq(b, rb, k, si, yi), share: n1 && e1 != null ? e1 / n1 * 100 : null,
        gr: cagrW(b[k][si], yrs), gn: rb[k] ? cagrW(rb[k][si], yrs) : null };
      if (e0 != null && e1 != null && g != null && G != null && rr != null) { o.ns = e0 * G; o.im = e0 * (g - G); o.rs = e0 * (rr - g); o.dd = e1 - e0; o.si = ssInt(o.ns, o.im, o.rs, o.dd); } // 세 효과를 합이 맞는 정수로(보고서 문장과 같은 값)
      if (ds === 'mmc') { var va = v(b, k, 3, yi), em = v(b, k, 1, yi), sh = v(b, k, 2, yi), n = v(b, k, 0, yi); o.pv = va != null && em ? va / em : null; o.vr = va != null && sh ? va / sh * 100 : null; o.sz = em != null && n ? em / n : null; }
      return o;
    });
    // 지역 전체를 요약하는 지수
    var have = rows.filter(function (o) { return o.e1 != null && o.e1 > 0; }), sum = have.reduce(function (t, o) { return t + o.e1; }, 0);
    var nsum = have.reduce(function (t, o) { return t + (v(rb, o.k, si, yi) || 0); }, 0);
    var hhi = 0, ent = 0, kru = 0, spec = 0;
    have.forEach(function (o) {
      var p = o.e1 / sum, q = (v(rb, o.k, si, yi) || 0) / (nsum || 1);
      hhi += p * p; if (p > 0) ent -= p * Math.log(p); kru += Math.abs(p - q);
      if (o.lq1 != null && o.lq1 >= 1.25 && p >= 0.01) spec++;
    });
    var div = have.length > 1 ? ent / Math.log(have.length) : null;
    var refH = 0; have.forEach(function (o) { var q = (v(rb, o.k, si, yi) || 0) / (nsum || 1); refH += q * q; });
    var rsTot = rows.reduce(function (t, o) { return t + (o.si ? o.si.rs : 0); }, 0), imTot = rows.reduce(function (t, o) { return t + (o.si ? o.si.im : 0); }, 0);
    var mini = el('div', 'stats rx-mini rx-kpis');
    [['특화 업종', fmt(spec), '개', '입지계수 1.25 이상·비중 1% 이상'], ['특화지수', fmt(kru, 2), '', '0이면 ' + refName(ds) + josa(refName(ds)) + ' 구조가 같음(최대 2)'],
      ['다양성', div == null ? '–' : fmt(div, 2), '', '1에 가까울수록 고르게 분산'], ['집중도(HHI)', fmt(hhi * 10000), '', refName(ds) + ' ' + fmt(refH * 10000) + ' · ' + LEVEL_OF(kids) + ' ' + have.length + '개 기준'],
      ['산업구조효과', imTot ? signed(imTot) : '0', D.unit[si], '업종 구성 덕분에 늘거나 준 몫 · ' + LEVEL_OF(kids) + ' 업종별 합'], ['지역할당효과', rsTot ? signed(rsTot) : '0', D.unit[si], '같은 업종의 ' + refName(ds) + ' 증감률과 견준 몫 · ' + LEVEL_OF(kids) + ' 업종별 합']].forEach(function (t) {
      var s = el('div', 'stat'); s.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s.appendChild(vv); s.appendChild(el('div', 'd', t[3])); mini.appendChild(s);
      if (t[0] === '집중도(HHI)') s.id = 'rx-hhi';
    });
    c.appendChild(mini);
    // 집중도는 정해진 기준선 대신 같은 단위 지역끼리 견준 순위로 읽는다
    (function () {
      if (r.level === 0 && !isGroup(r)) return;
      var par = isGroup(r) ? 'kw' : r.level === 1 ? '00' : r.parent, ks = have.map(function (o) { return o.k; }), rid0 = r.id, hhiTile = mini.querySelector('#rx-hhi'); // 받은 뒤에도 그린 때의 지역·칸(카드별 조건)
      get(cmpFile(ds, par, st.node)).then(function (cmp) {
        var hs = [];
        Object.keys(cmp).forEach(function (id) {
          var d = cmp[id], vals = ks.map(function (k) { return d[k] ? d[k][si] : null; });
          if (vals.some(function (x) { return x == null; })) return;
          var t = vals.reduce(function (a2, x) { return a2 + x; }, 0); if (!t) return;
          hs.push({ id: id, h: vals.reduce(function (a2, x) { return a2 + (x / t) * (x / t); }, 0) });
        });
        if (hs.length < 3) return;
        hs.sort(function (x, y) { return x.h - y.h; });
        var k = 0; hs.forEach(function (x, i) { if (x.id === rid0) k = i + 1; });
        var tile = hhiTile; if (!tile || !k) return;
        var who = isGroup(r) ? '5극3특 ' + hs.length + '곳' : r.level === 1 ? hs.length + '개 시도' : BY[par].name + ' ' + hs.length + '개 시군구';
        tile.appendChild(el('div', 'd', who + ' 중 ' + k + '위(낮을수록 고르게 분산)'));
      }).catch(function () {});
    })();
    // 지역할당효과 막대(양수·음수)
    var ss = rows.filter(function (o) { return o.rs != null && o.e1 >= (tot || 0) * 0.005; }).sort(function (a, b2) { return b2.rs - a.rs; });
    if (ss.length >= 2) {
      c.appendChild(el('h5', null, '변이할당분석: 지역할당효과(' + y0 + '→' + y1 + '년)'));
      legend(c, [['a', '같은 업종의 ' + refName(ds) + ' 흐름보다 더 늘어난 몫'], ['b', '덜 늘거나 더 줄어든 몫']]);
      var top = ss.length > 16 ? ss.slice(0, 8).concat(ss.slice(-8)) : ss;
      chartBox(c, function (box) { divBars(box, top.map(function (o) {
        var nm = kname(o.k, ds);
        var z = function (x) { return x ? signed(x) : '0'; };
        return { label: nm, value: o.si.rs, tip: { title: nm + ' (' + kcode(o.k) + ')', rows: [['실제 증감', z(o.si.d) + D.unit[si]], [refId(ds) === '00' ? '국가성장효과' : '기준지역(' + refName(ds) + ') 성장효과', z(o.si.ns)], ['산업구조효과', z(o.si.im)], ['지역할당효과', z(o.si.rs)]] },
          onClick: kidsOf(b, o.k).length ? function () { st.node = o.k; rerender('rx-kpi'); } : null };
      }), { fmt: function (x) { return x ? signed(x) : '0'; }, aria: '업종별 지역할당효과' }); });
      c.appendChild(el('p', 'note', '실제 증감 = ' + (refId(ds) === '00' ? '국가성장효과(전국 전체가 자란 만큼)' : '기준지역 성장효과(' + refName(ds) + ' 전체가 자란 만큼)') + ' + 산업구조효과(그 업종이 ' + refName(ds) + '에서 자란 정도) + 지역할당효과(같은 업종의 ' + refName(ds) + ' 증감률과 이 지역 증감률의 차이에 해당하는 몫, 원인을 뜻하지는 않음). 세 효과는 합이 실제 증감과 같도록 정수로 나눴습니다. 아래 단계 업종별로 계산하므로, 같은 업종이라도 어느 단계로 나눴느냐에 따라 합계가 달라집니다. ' + (ss.length > 16 ? '위아래 8개씩만 그렸고 전체는 표에 있습니다.' : '')));
    }
    (function () { // 그래프 읽기: 지표 묶음과 변이할당분석
      var L = [], cmpH = refH ? hhi / refH : null;
      L.push(y1 + '년 ' + fullName(r) + ' ' + kname(st.node, ds) + ' 하위 ' + have.length + '개 업종 가운데 특화 업종(입지계수 1.25 이상·비중 1% 이상)은 **' + spec + '개**, 특화지수 ' + fmt(kru, 2) + '(0이면 ' + refName(ds) + '과 같은 구조)');
      if (cmpH != null) L.push('업종 집중도(HHI) ' + J(fmt(hhi * 10000), '은', '는') + ' ' + refName(ds) + '(' + fmt(refH * 10000) + ')의 ' + fmt(cmpH, 2) + '배로 ' + (cmpH >= 1.05 ? '소수 업종에 더 몰려 있음' : cmpH <= 0.95 ? '더 고르게 퍼져 있음' : refName(ds) + '과 비슷함'));
      if (rows.some(function (o) { return o.si; })) {
        var pos = ss.filter(function (o) { return o.si.rs > 0; }), neg = ss.filter(function (o) { return o.si.rs < 0; }).reverse();
        L.push(y0 + '→' + y1 + '년 변이할당분석: 산업구조효과 합 ' + (imTot ? signed(imTot) : '0') + D.unit[si] + ', 지역할당효과 합 ' + (rsTot ? signed(rsTot) : '0') + D.unit[si] + (rsTot > 0 ? '(같은 업종의 ' + refName(ds) + ' 흐름보다 더 늘어남)' : rsTot < 0 ? '(같은 업종의 ' + refName(ds) + ' 흐름보다 덜 늘거나 더 줄어듦)' : ''));
        if (pos.length) L.push('지역할당효과가 큰 업종은 ' + pos.slice(0, 3).map(function (o) { return kname(o.k, ds) + '(' + signed(o.si.rs) + ')'; }).join(', ') + (neg.length ? ', 가장 작은 업종은 ' + neg.slice(0, 2).map(function (o) { return kname(o.k, ds) + '(' + signed(o.si.rs) + ')'; }).join(', ') : ''));
      }
      readBox(c, L);
    })();
    var head = ['업종(코드)', '입지계수 ' + y0, '입지계수 ' + y1, refName(ds) + ' 내 점유율(%)', '지역 증가율(%)', refName(ds) + ' 증가율(%)', '격차(%p)', '실제 증감', refId(ds) === '00' ? '국가성장효과' : '기준지역 성장효과', '산업구조효과', '지역할당효과'];
    if (ds === 'mmc') head.push('1인당 부가가치(백만 원)', '부가가치율(%)', '사업체당 종사자(명)');
    function f2(x, d) { return x == null || !isFinite(x) ? '–' : fmt(x, d); }
    function sg(x, d) { return x == null || !isFinite(x) ? '–' : sgn(x, d); }
    function sz(x) { return x ? signed(x) : '0'; }
    var sorted = rows.slice().sort(function (a, b2) { return (b2.e1 || -1) - (a.e1 || -1); });
    table(c, head, sorted.map(function (o) {
      var cells = [kname(o.k, ds) + ' (' + kcode(o.k) + ')', f2(o.lq0, 2), f2(o.lq1, 2), f2(o.share, 1), sg(o.gr, 1), sg(o.gn, 1), sg(o.gr != null && o.gn != null ? o.gr - o.gn : null, 1),
        o.si ? sz(o.si.d) : '–', o.si ? sz(o.si.ns) : '–', o.si ? sz(o.si.im) : '–', o.si ? sz(o.si.rs) : '–'];
      if (ds === 'mmc') cells.push(f2(o.pv, 1), f2(o.vr, 1), f2(o.sz, 1));
      return { cells: cells, go: kidsOf(b, o.k).length || st.lvl ? function () { st.node = o.k; st.lvl = null; rerender('rx-kpi'); } : null };
    }), { limit: 1500 });
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, fullName(r) + '_분석지표_' + kname(st.node, ds) + '_' + y0 + '-' + y1, ['코드', '업종'].concat(head.slice(1)), function () {
      return sorted.map(function (o) {
        function n(x, d) { return x == null || !isFinite(x) ? null : +x.toFixed(d); }
        var out = [kcode(o.k), kname(o.k, ds), n(o.lq0, 3), n(o.lq1, 3), n(o.share, 3), n(o.gr, 2), n(o.gn, 2), o.gr != null && o.gn != null ? n(o.gr - o.gn, 2) : null, n(o.dd, 0), n(o.ns, 1), n(o.im, 1), n(o.rs, 1)];
        if (ds === 'mmc') out.push(n(o.pv, 2), n(o.vr, 2), n(o.sz, 2));
        return out;
      });
    });
    src(foot, '특화지수(크루그먼)=Σ|지역 비중−' + refName(ds) + ' 비중|, 다양성=엔트로피÷ln(업종 수), 집중도=Σ비중²×10,000. 변이할당분석은 ' + y0 + '년 값을 기준으로 나눴습니다. 자료: ' + D.org + ' 「' + D.name + '」.');
    rmeta(c, '특화지수(크루그먼) = Σ|지역 비중 − ' + refName(ds) + ' 비중|, 다양성 = 엔트로피 ÷ ln(업종 수), 집중도 = Σ비중² × 10,000, 변이할당분석은 ' + y0 + '년 값을 기준으로 나눈 값', srcOf(ds, y0 === y1 ? y1 : y0 + '~' + y1), y1);
  }

  /* 0을 가운데 둔 가로 막대 */
  function divBars(box, items, o) {
    V.fresh(box);
    var W = box.clientWidth; if (!W) return;
    var narrow = W < 560, labelW = narrow ? 0 : Math.min(W * 0.34, Math.max.apply(null, items.map(function (i) { return V.twx(i.label); })) + 16);
    var rowH = narrow ? 40 : 26, bh = 14, top = 6, axisH = 20, valW = 64;
    var plotX = labelW + valW, plotW = W - plotX - valW;
    var mx = Math.max.apply(null, items.map(function (i) { return Math.abs(i.value); })) || 1;
    function x(vv) { return plotX + plotW / 2 + vv / mx * plotW / 2; }
    var H = top + items.length * rowH + axisH;
    var svg = S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': o.aria });
    S('line', { x1: x(0), x2: x(0), y1: 0, y2: H - axisH + 4, 'class': 'axis' }, svg);
    items.forEach(function (it, i) {
      var y0 = top + i * rowH, by = narrow ? y0 + 18 : y0 + (rowH - bh) / 2;
      var g = S('g', { 'class': 'row', tabindex: 0, 'aria-label': it.label + ' ' + o.fmt(it.value) }, svg);
      if (narrow) T(g, 0, y0 + 12, it.label, 'ink'); else T(g, labelW - 10, by + bh / 2 + 4, it.label, 'ink', 'end');
      var x0 = x(0), x1 = x(it.value), pos = it.value >= 0;
      var w = Math.abs(x1 - x0), r = Math.min(4, w, bh / 2);
      var d = pos ? V.hbar(x0, by, w, bh, r) : (w <= 0.5 ? '' : 'M' + x0 + ',' + by + 'H' + (x1 + r) + 'Q' + x1 + ',' + by + ' ' + x1 + ',' + (by + r) + 'V' + (by + bh - r) + 'Q' + x1 + ',' + (by + bh) + ' ' + (x1 + r) + ',' + (by + bh) + 'H' + x0 + 'Z');
      S('path', { d: d, 'class': 'bar ' + (pos ? 'm-a' : 'm-b') }, g);
      T(g, pos ? x1 + 6 : x1 - 6, by + bh / 2 + 4, o.fmt(it.value), '', pos ? 'start' : 'end');
      S('rect', { x: 0, y: y0, width: W, height: rowH, 'class': 'hit' }, g);
      V.bindTip(box, g, it.tip);
      if (it.onClick) { g.classList.add('golink'); g.setAttribute('role', 'button'); g.addEventListener('click', it.onClick); g.addEventListener('keydown', function (e) { if (e.key === 'Enter') it.onClick(); }); }
    });
    T(svg, x(0), H - 4, '0', '', 'middle');
    box.appendChild(svg);
  }

  /* ───── 입체 지도 ───── */
  var LQ_BINS = [0.5, 0.8, 0.95, 1.05, 1.25, 2], GR_BINS = [-3, -1, -0.25, 0.25, 1, 3];
  var DIV_CLS = ['n3', 'n2', 'n1', 'mid', 'p1', 'p2', 'p3'];
  function binOf(x, edges) { var i = 0; while (i < edges.length && x >= edges[i]) i++; return i; }
  function mapDs(childrenAreSgg, key) {
    var ds = st.ds, node = st.node;
    if (childrenAreSgg) {
      if (ds === 'gbs' && key !== '37') ds = 'moel';
      if (ds === 'est') ds = node.length > 3 && /^[BC]/.test(node) && FILES['00'].mmc && FILES['00'].mmc[node] ? 'mmc' : 'moel';
    } else if (ds === 'gbs') ds = 'est';
    var nb = block(refId(ds), ds);
    while (node && !(nb && nb[node])) node = parentOf(node);
    return { ds: ds, node: node || '0', si: DS[ds].series.length > st.si ? st.si : 1 };
  }
  // 지도 값의 연도: 종사자는 분석 기간 끝 해, 그 밖(사업체수 등)은 비교 파일에 마지막 해만 있어 마지막 해
  function mapYi(m, yrsDs) { return m.si === 1 ? endIdx(yrsDs) : yrsDs.length - 1; }
  function metricOf(cmpRow, root, nb, m, yrsDs) {
    // cmpRow/root: [마지막 해 계열값..., 5개년 첫해 종사자]
    var last = mapYi(m, yrsDs), i0 = w0(yrsDs);
    var at = function (row) { return row ? (m.si === 1 && row[2] && row[2].length === yrsDs.length ? row[2][last] : row[m.si]) : null; };
    var x = at(cmpRow), t = at(root);
    var n = v(nb, m.node, m.si, last), nt = v(nb, '0', m.si, last);
    var lqv = x != null && t && n && nt ? (x / t) / (n / nt) : null;
    var ser = cmpRow ? cmpRow[cmpRow.length - 1] : null, ie = endIdx(yrsDs), e1 = ser && ser.length ? ser[ie] : null, e0 = ser && ser.length ? ser[i0] : null;
    var g = growth(e0, e1, yrsDs[ie] - yrsDs[i0]);
    return { x: x, t: t, lq: lqv, g: g, e1: e1 };
  }
  function gbsRoot(d) {
    if (d['0']) return d['0'];
    if (d.T && /전체/.test((KSIC && KSIC.T) || '')) return d.T; // 경상북도 사업체조사의 총계 행
    var out = null;
    Object.keys(d).forEach(function (k) {
      if (k.length !== 1) return;
      var r = d[k];
      if (!out) out = r.map(function (x) { return Array.isArray(x) ? x.map(function () { return 0; }) : 0; });
      r.forEach(function (x, i) { if (Array.isArray(x)) x.forEach(function (y, j) { out[i][j] += y || 0; }); else out[i] += x || 0; });
    });
    return out;
  }
  // 지도 위에 규모 원(넓이가 값에 비례)과 값 글자를 얹는다. 원은 눌림을 막지 않아 지역 누르기·풍선 도움말은 그대로 쓴다.
  function mapBubbles(box, w, h, items) {
    var svg = box.querySelector('svg.map3d'); if (!svg) return;
    var ok = items.filter(function (i) { return i.v > 0; }); if (!ok.length) return;
    var mx = Math.max.apply(null, ok.map(function (i) { return i.v; })), R = Math.min(w, h) * 0.085;
    var g = S('g', { 'class': 'm-bub' }); svg.insertBefore(g, svg.querySelector('.m-labs'));
    ok.sort(function (a, b) { return b.v - a.v; }).forEach(function (i) {
      var r = Math.max(2.5, R * Math.sqrt(i.v / mx));
      S('circle', { cx: i.x, cy: i.y, r: r, 'class': 'bub-c' + (i.cur ? ' cur' : '') }, g);
    });
    var lg = S('g', { 'class': 'm-bub-t' }); svg.appendChild(lg);
    ok.forEach(function (i) { var r = R * Math.sqrt(i.v / mx); if (r >= 9) T(lg, i.x, i.y + 19, i.t, 'bub-t', 'middle'); });
  }
  function mapCard(body, r) {
    if (r.id === '29' || r.parent === '29') return; // 세종은 시군구가 없다
    var lvl0 = r.level === 0, grp = isGroup(r);
    var key = lvl0 ? 'kr' : grp ? r.id : r.level === 1 ? r.id : r.parent;
    var wrap = el('section', 'chart-card wide rx-mapcard'); wrap.id = 'rx-map';
    var h = el('div', 'card-top'); wrap.appendChild(h);
    body.appendChild(wrap);
    var m = mapDs(!lvl0, key), D = DS[m.ds];
    var mm = m.node === '0' && st.mm === 'lq' ? 'size' : st.mm;
    h.appendChild(el('h4', null, lvl0 ? '지도로 고르기: 5극3특 권역과 17개 시도' : (grp ? r.name : BY[key].name) + ' 시군구 지도'));
    if (XQ) XQ(wrap, 'rx-map');
    var ctl = el('div', 'rx-mapctl'); wrap.appendChild(ctl);
    // 분류 단계와 업종 고르기(지도 색)
    var nb = block(refId(m.ds), m.ds);
    var lvAvail = LEVELS.filter(function (l) { return hasLevel(nb, l[0]); });
    var curL = m.node === '0' ? 0 : m.node.length;
    var lsel = el('select'); lsel.setAttribute('aria-label', '지도에 칠할 분류 단계');
    lsel.appendChild(new Option('전체 산업', '0'));
    lvAvail.forEach(function (l) { lsel.appendChild(new Option(l[1], String(l[0]))); });
    lsel.value = String(curL);
    var sel = el('select'); sel.setAttribute('aria-label', '지도에 칠할 업종');
    var codesAt = curL ? Object.keys(nb).filter(function (k) { return k.length === curL && k !== '0'; }).sort() : ['0'];
    var nlast = (IDX.years[m.ds] || []).length - 1;
    if (curL >= 4) codesAt.sort(function (a, b2) { return (v(nb, b2, 1, nlast) || 0) - (v(nb, a, 1, nlast) || 0); });
    codesAt.forEach(function (k) { sel.appendChild(new Option(k === '0' ? kname('0', m.ds) : kname(k, m.ds) + ' (' + kcode(k) + ')', k)); });
    sel.value = m.node; sel.disabled = curL === 0;
    function setNode(code) {
      st.node = code; st.lvl = null;
      var b0 = block(st.rid, st.ds);
      if (!b0 || !b0[st.node]) { var alt = ['est', 'moel', 'mmc', 'gbs'].filter(function (k) { return block(st.rid, k) && block(st.rid, k)[st.node]; }); if (alt.length) st.ds = alt[0]; }
      rerender('rx-map');
    }
    lsel.addEventListener('change', function () {
      var L = +lsel.value;
      if (!L) { setNode('0'); return; }
      var pool = Object.keys(nb).filter(function (k) { return k.length === L && k !== '0'; });
      var inside = m.node !== '0' && m.node.length < L ? pool.filter(function (k) { return k.indexOf(m.node) === 0; }) : m.node !== '0' && m.node.length > L ? pool.filter(function (k) { return m.node.indexOf(k) === 0; }) : [];
      var pick = (inside.length ? inside : pool).sort(function (a, b2) { return (v(nb, b2, 1, nlast) || 0) - (v(nb, a, 1, nlast) || 0); })[0];
      if (pick) setNode(pick);
    });
    sel.addEventListener('change', function () { setNode(sel.value); });
    var lab0 = el('label', 'rx-sel short'); lab0.appendChild(el('span', null, '분류')); lab0.appendChild(lsel); ctl.appendChild(lab0);
    var lab = el('label', 'rx-sel'); lab.appendChild(el('span', null, '업종')); lab.appendChild(sel); ctl.appendChild(lab);
    seg(ctl, [['lq', '입지계수'], ['size', D.series[m.si]], ['growth', st.span + '년 증가율']].filter(function (o) { return !(o[0] === 'lq' && m.node === '0'); }), mm, function (k) { st.mm = k; rerender('rx-map'); }, '지도 색 기준');
    // 원 겹쳐 보기: 지역마다 고른 업종의 규모(사업체·종사자 등)만큼 원을 얹는다(색 기준은 그대로)
    var bubW = el('div', 'rx-seg rx-bubbtn'), bubB = el('button', null, st.bub ? '● 원으로 규모 보기' : '○ 원으로 규모 보기'); bubB.type = 'button'; bubB.setAttribute('aria-pressed', st.bub ? 'true' : 'false');
    bubB.addEventListener('click', function () { st.bub = !st.bub; rerender('rx-map'); }); bubW.appendChild(bubB); ctl.appendChild(bubW);
    var yrsDs = IDX.years[m.ds], last = mapYi(m, yrsDs);
    var cap = el('p', 'sub', (mm === 'lq' ? '입지계수(' + refName(m.ds) + ' = 1.0)' : mm === 'size' ? D.series[m.si] + '(' + D.unit[m.si] + ')' : '종사자 연평균 증가율(' + yrsDs[w0(yrsDs)] + '~' + yrsDs[last] + '년)') + ' · ' + kname(m.node, m.ds) + ' · ' + D.org + ' 「' + D.name + '」 ' + yrsDs[last] + '년 · 지역을 누르면 그 지역 분석으로 넘어갑니다');
    wrap.appendChild(cap);
    var stage = el('div', lvl0 ? 'rx-maps two' : 'rx-maps'); wrap.appendChild(stage);
    var leg = el('div', 'legend map-legend'); wrap.appendChild(leg);
    var cmpPath = lvl0 ? [cmpFile(m.ds, '00', m.node), cmpFile(m.ds, 'kw', m.node)] : [cmpFile(m.ds, key, m.node)];
    Promise.all([get('map/' + key + '.json')].concat(cmpPath.map(get))).then(function (a) {
      var geo = a[0], cmp = a[1], cmpG = a[2];
      function val(d, id) {
        var row = d && d[id]; if (!row) return null;
        return metricOf(row[m.node], m.ds === 'gbs' ? gbsRoot(row) : row['0'], nb, m, yrsDs);
      }
      var vals = {}; Object.keys(cmp).forEach(function (id) { vals[id] = val(cmp, id); });
      var sizes = Object.keys(vals).map(function (id) { return vals[id] && vals[id].x; }).filter(function (x) { return x != null && x > 0; }).sort(function (p, q) { return p - q; });
      var qs = [0.2, 0.4, 0.6, 0.8].map(function (q) { return sizes.length ? sizes[Math.min(sizes.length - 1, Math.floor(q * sizes.length))] : 0; });
      function cls(o) {
        if (!o) return 'na';
        if (mm === 'lq') return o.lq == null ? 'na' : DIV_CLS[binOf(o.lq, LQ_BINS)];
        if (mm === 'growth') return o.g == null ? 'na' : DIV_CLS[binOf(o.g, GR_BINS)];
        return o.x == null ? 'na' : 's' + (binOf(o.x, qs) + 1);
      }
      function tipRows(o) {
        if (!o) return [['자료', '없음']];
        var nTot = v(nb, m.node, m.si, yrsDs.length - 1);
        if (m.node === '0') return [[D.series[m.si], o.x == null ? '비공개' : show(m.ds, m.si, o.x)], [refName(m.ds) + ' 대비', o.x != null && nTot ? fmt(o.x / nTot * 100, 1) + '%' : '–'],
          ['5년 연평균 증가율', o.g == null ? '–' : signed(o.g, 1) + '%']];
        return [[D.series[m.si], o.x == null ? '비공개' : show(m.ds, m.si, o.x)], ['지역 안 비중', o.x != null && o.t ? fmt(o.x / o.t * 100, 1) + '%' : '–'],
          [refName(m.ds) + ' 같은 업종 대비', o.x != null && nTot ? fmt(o.x / nTot * 100, 1) + '%' : '–'],
          ['입지계수', o.lq == null ? '–' : fmt(o.lq, 2)], ['5년 연평균 증가율', o.g == null ? '–' : signed(o.g, 1) + '%']];
      }
      // 범례
      leg.textContent = '';
      var bins = mm === 'lq' ? ['0.5 미만', '0.5~0.8', '0.8~0.95', '0.95~1.05', '1.05~1.25', '1.25~2', '2 이상'] : mm === 'growth' ? ['−3% 미만', '−3~−1%', '−1~−0.25%', '±0.25%', '0.25~1%', '1~3%', '3% 이상'] : null;
      if (bins) bins.forEach(function (t, i) { var s = el('span'); s.appendChild(el('i', 'ch-' + DIV_CLS[i])); s.appendChild(document.createTextNode(t)); leg.appendChild(s); });
      else ['하위 20%', '', '', '', '상위 20%'].forEach(function (t, i) { var s = el('span'); s.appendChild(el('i', 'ch-s' + (i + 1))); if (t) s.appendChild(document.createTextNode(t)); leg.appendChild(s); });
      var na = el('span'); na.appendChild(el('i', 'ch-na')); na.appendChild(document.createTextNode('비공개·자료 없음')); leg.appendChild(na);

      if (lvl0) {
        var left = el('div', 'rx-map'), right = el('div', 'rx-map'); stage.appendChild(left); stage.appendChild(right);
        var vg = {}; Object.keys(cmpG || {}).forEach(function (id) { vg[id] = val(cmpG, id); });
        left.appendChild(el('p', 'map-t', '5극3특 권역'));
        right.appendChild(el('p', 'map-t', '17개 시도'));
        var lbox = el('div', 'map-box'), rbox = el('div', 'map-box'); left.appendChild(lbox); right.appendChild(rbox);
        drawMap(lbox, { w: geo.w, h: geo.h, items: geo.grp.map(function (g) {
          var o = vg[g.id], name = BY[g.id] ? (isGroup(BY[g.id]) ? BY[g.id].name : BY[g.id].short) : g.id;
          return { id: g.id, d: g.d, x: g.x, y: g.y, label: name, cls: 'g' + GCOL[g.id], aria: name + ' 분석으로 이동',
            tip: function () { return { title: name + (isGroup(BY[g.id]) ? ' (' + BY[g.id].members.map(function (mm2) { return BY[mm2].short; }).join('·') + ')' : ' 특별자치도'), rows: tipRows(o) }; }, onClick: function () { go(g.id); } };
        }), overlay: geo.sido.map(function (s2) { return s2.d; }) });
        drawMap(rbox, { w: geo.w, h: geo.h, items: geo.sido.map(function (s2) {
          var o = vals[s2.id], name = BY[s2.id].short;
          return { id: s2.id, d: s2.d, x: s2.x, y: s2.y, label: name, cls: 'ch-' + cls(o), aria: BY[s2.id].name + ' 분석으로 이동',
            tip: function () { return { title: BY[s2.id].name, rows: tipRows(o) }; }, onClick: function () { go(s2.id); } };
        }) });
        if (st.bub) {
          mapBubbles(lbox, geo.w, geo.h, geo.grp.map(function (g) { var o = vg[g.id]; return { x: g.x, y: g.y, v: o && o.x, t: o && o.x != null ? compact(o.x) : '' }; }));
          mapBubbles(rbox, geo.w, geo.h, geo.sido.map(function (s2) { var o = vals[s2.id]; return { x: s2.x, y: s2.y, v: o && o.x, t: o && o.x != null ? compact(o.x) : '' }; }));
        }
        var gl = el('div', 'legend'); geo.grp.forEach(function (g) { var s = el('span'); s.appendChild(el('i', 'g' + GCOL[g.id])); s.appendChild(document.createTextNode(BY[g.id] ? (isGroup(BY[g.id]) ? BY[g.id].name : BY[g.id].short) : g.id)); gl.appendChild(s); });
        left.appendChild(gl);
      } else {
        var mb = el('div', 'map-box'); stage.appendChild(mb);
        drawMap(mb, { w: geo.w, h: geo.h, inset: geo.inset, items: geo.items.filter(function (it) { return BY[it.id]; }).map(function (it) {
          var o = vals[it.id], nm = BY[it.id].name, mine = it.id === st.rid;
          return { id: it.id, d: it.d, x: it.x, y: it.y, label: nm, cls: 'ch-' + cls(o), current: mine, aria: fullName(BY[it.id]) + ' 분석으로 이동',
            tip: function () { return { title: fullName(BY[it.id]), rows: tipRows(o) }; }, onClick: mine ? null : function () { go(it.id); } };
        }) });
        if (st.bub) mapBubbles(mb, geo.w, geo.h, geo.items.filter(function (it) { return BY[it.id]; }).map(function (it) { var o = vals[it.id]; return { x: it.x, y: it.y, v: o && o.x, cur: it.id === st.rid, t: o && o.x != null ? compact(o.x) : '' }; }));
      }
      if (st.bub) { var bl = el('span', 'bub-leg'); bl.appendChild(el('i')); bl.appendChild(document.createTextNode('원 넓이 = ' + kname(m.node, m.ds) + ' ' + D.series[m.si] + '(' + D.unit[m.si] + ', ' + yrsDs[yrsDs.length - 1] + '년)')); leg.appendChild(bl); }
      (function () { // 지도에 칠한 업종의 지역별 값 내려받기(모든 항목, 종사자는 연도별)
        var ids = Object.keys(cmp).filter(function (id) { return BY[id] && id !== '00' && cmp[id] && cmp[id][m.node]; }).sort();
        if (!ids.length) return;
        var emp = function (row) { var e = row[row.length - 1]; return Array.isArray(e) && e.length === yrsDs.length ? e : null; };
        var e0 = emp(cmp[ids[0]][m.node]), hd = ['지역코드', '지역', '업종코드', '업종'];
        var yN = yrsDs.length - 1;
        D.series.forEach(function (sn, j) { hd.push(sn + '(' + D.unit[j] + ') ' + yrsDs[yN]); });
        if (e0) yrsDs.forEach(function (y) { hd.push(D.series[1] + '(' + D.unit[1] + ') ' + y); });
        hd.push('입지계수 ' + yrsDs[last], '종사자 연평균 증가율(%) ' + yrsDs[w0(yrsDs)] + '~' + yrsDs[endIdx(yrsDs)]);
        var f = el('div', 'rx-foot'); wrap.appendChild(f);
        csvButton(f, (lvl0 ? '전국' : grp ? r.name : BY[key].name) + '_지도_' + kname(m.node, m.ds) + '_' + yrsDs[yN], hd, function () {
          return ids.map(function (id) {
            var row = cmp[id][m.node], o = vals[id] || {}, out = [id, BY[id].name, m.node === '0' ? '' : kcode(m.node), kname(m.node, m.ds)];
            D.series.forEach(function (sn, j) { var x = row[j]; if (Array.isArray(x)) x = x.length === yrsDs.length ? x[yN] : null; out.push(x == null ? '' : x); });
            if (e0) { var e = emp(row) || []; yrsDs.forEach(function (y, i) { out.push(e[i] == null ? '' : e[i]); }); }
            out.push(o.lq == null ? '' : +o.lq.toFixed(3), o.g == null ? '' : +o.g.toFixed(2));
            return out;
          });
        }).textContent = '지도 자료 CSV(' + ids.length + '곳)';
      })();
      src(wrap, '지도: 국가데이터처 통계지리정보서비스(SGIS) 행정동 경계(공공누리 제1유형)를 vuski/admdongkor가 가공한 자료(CC BY 4.0, 2025년 12월 기준)로 시군구·시도를 묶어 그렸습니다. ' + (lvl0 ? '왼쪽 권역 색은 구분용이며 값은 지역에 올리면 나옵니다.' : '울릉군·옹진군은 위치를 옮겨 점선 상자에 넣었습니다.'));
      rmeta(wrap, '색은 ' + (mm === 'lq' ? '입지계수(' + refName(m.ds) + ' = 1.0)' : mm === 'size' ? D.series[m.si] + '(' + D.unit[m.si] + ')' : '종사자 연평균 증가율(' + yrsDs[w0(yrsDs)] + '~' + yrsDs[last] + '년)') + ' 구간, 업종은 ' + kname(m.node, m.ds) + (lvl0 ? ', 왼쪽 권역 지도의 색은 권역 구분용' : ', 울릉군·옹진군은 위치를 옮겨 점선 상자에 표시') + '. 경계는 국가데이터처 통계지리정보서비스(SGIS) 행정동 경계(vuski/admdongkor 가공, CC BY 4.0, 2025년 12월 기준)를 묶은 것임',
        srcOf(m.ds, mm === 'growth' ? yrsDs[w0(yrsDs)] + '~' + yrsDs[last] : yrsDs[last]), yrsDs[last]);
      (function () { // 그래프 읽기: 지도 색 기준에 맞춰
        var ids = Object.keys(vals).filter(function (id) { return vals[id] && BY[id] && id !== '00'; }), L = [], nmOf = function (id) { return BY[id].short && BY[id].level === 1 ? BY[id].short : BY[id].name; };
        if (ids.length < 3) return;
        var kname0 = kname(m.node, m.ds), yr = yrsDs[yrsDs.length - 1], kx = mm === 'lq' ? 'lq' : mm === 'growth' ? 'g' : 'x';
        var fv = function (o) { return kx === 'lq' ? fmt(o.lq, 2) : kx === 'g' ? signed(o.g, 1) + '%' : show(m.ds, m.si, o.x); };
        var srt = ids.filter(function (id) { return vals[id][kx] != null; }).sort(function (a2, b2) { return vals[b2][kx] - vals[a2][kx]; });
        if (srt.length < 3) return;
        var what = kx === 'lq' ? kname0 + ' 입지계수' : kx === 'g' ? kname0 + ' 종사자 연평균 증가율' : kname0 + ' ' + D.series[m.si];
        L.push(what + ' 상위는 ' + srt.slice(0, 3).map(function (id) { return nmOf(id) + '(' + fv(vals[id]) + ')'; }).join(', ') + ', 가장 ' + (kx === 'x' ? '적은' : '낮은') + ' 곳은 ' + nmOf(srt[srt.length - 1]) + '(' + fv(vals[srt[srt.length - 1]]) + ')');
        if (kx === 'lq') L.push('입지계수 1.0 이상(특화)인 곳은 ' + srt.length + '곳 가운데 ' + srt.filter(function (id) { return vals[id].lq >= 1; }).length + '곳');
        if (kx === 'g') L.push('종사자가 줄어든 곳은 ' + srt.length + '곳 가운데 ' + srt.filter(function (id) { return vals[id].g < 0; }).length + '곳');
        if (kx === 'x') { var tt = srt.reduce(function (t, id) { return t + vals[id].x; }, 0); if (tt) L.push('상위 3곳이 지도에 표시된 지역 합계의 ' + fmt(srt.slice(0, 3).reduce(function (t, id) { return t + vals[id].x; }, 0) / tt * 100, 1) + '%'); }
        var k = srt.indexOf(st.rid);
        if (k >= 0) { var mv = fv(vals[st.rid]); L.push(J(fullName(BY[st.rid]), '은', '는') + ' **' + mv + '**' + RO(mv).slice(mv.length) + ' ' + srt.length + '곳 가운데 ' + (k + 1) + '위'); }
        readBox(wrap, L);
      })();
    }).catch(function (e) { stage.textContent = '지도를 불러오지 못했습니다. (' + e.message + ')'; });
  }
  function drawMap(box, m) {
    box.textContent = '';
    var depth = 14, H = m.h + depth + 10;
    var tilt = el('div', 'map-tilt'); box.appendChild(tilt);
    var svg = S('svg', { viewBox: '0 0 ' + m.w + ' ' + H, 'class': 'map3d', role: 'group', 'aria-label': '지도' });
    tilt.appendChild(svg);
    var all = m.items.map(function (i) { return i.d; }).join('');
    S('path', { d: all, 'class': 'm-shadow', transform: 'translate(0,' + (depth + 6) + ')' }, svg);
    for (var k = depth; k > 0; k -= 2) S('path', { d: all, 'class': 'm-side', transform: 'translate(0,' + k + ')' }, svg);
    var faces = S('g', { 'class': 'm-faces' }, svg);
    if (m.inset) S('rect', { x: m.inset[0], y: m.inset[1], width: m.inset[2], height: m.inset[3], rx: 6, 'class': 'm-inset' }, svg);
    var over = S('g', { 'class': 'm-over' }, svg);
    var lift = S('g', { 'class': 'm-lift' }, svg);
    var labs = S('g', { 'class': 'm-labs' }, svg);
    var cur = null, nodes = [];
    m.items.forEach(function (it) {
      var p = S('path', { d: it.d, 'class': 'm-face ' + it.cls + (it.current ? ' cur' : ''), tabindex: 0, role: it.onClick ? 'link' : 'img', 'aria-label': it.aria }, faces);
      nodes.push([p, it]);
      V.bindTip(box, p, it.tip, function () {
        if (cur === p) return;
        lift.textContent = '';
        S('path', { d: it.d, 'class': 'm-side up' }, lift);
        var f = S('path', { d: it.d, 'class': 'm-face ' + it.cls + ' up' }, lift);
        requestAnimationFrame(function () { f.classList.add('on'); });
        cur = p;
      }, function () { lift.textContent = ''; cur = null; });
      if (it.onClick) {
        p.addEventListener('click', it.onClick);
        p.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); it.onClick(); } });
      }
    });
    (m.overlay || []).forEach(function (d) { S('path', { d: d, 'class': 'm-line' }, over); });
    m.items.filter(function (it) { return it.current; }).forEach(function (it) { S('path', { d: it.d, 'class': 'm-side up' }, labs); S('path', { d: it.d, 'class': 'm-face ' + it.cls + ' up on cur' }, labs); });
    // 이름표: 화면 크기에 맞춰 글자 크기를 정한다(휴대폰은 조금 크게).
    // 지역 안에 들어가면 안에, 작은 지역(서울·대전·광주·울산·세종 등)은 바깥 빈 곳에 이름표를 달고 가는 선으로 잇는다.
    // 다른 이름표와 겹치는 자리는 쓰지 않는다. 지역이 아주 많은 지도(시군구 전국)는 바깥 이름표 없이 들어가는 곳만 쓴다.
    var narrow = (box.clientWidth || 500) < 560, px = narrow ? 13 : 12;
    var k2 = m.w / (box.clientWidth || 500), fs = px * k2, placed = [];
    var few = m.items.filter(function (it) { return it.x != null && !it.nolabel; }).length <= 40;
    var lead = S('g', { 'class': 'm-leads' }, labs);
    function darkFill(el2) { return needWhite(getComputedStyle(el2).fill); }
    function hit(rc) { return placed.some(function (p) { return !(rc[2] < p[0] || rc[0] > p[2] || rc[3] < p[1] || rc[1] > p[3]); }); }
    var pad = 3 * k2;
    nodes.map(function (n) { var bb = n[0].getBBox(); return { n: n, bb: bb, a: bb.width * bb.height }; })
      .sort(function (p, q) { return (q.n[1].current ? 1e12 : q.a) - (p.n[1].current ? 1e12 : p.a); })
      .forEach(function (o) {
        var it = o.n[1]; if (it.x == null || it.nolabel) return;
        var cls = 'm-lab' + (it.current ? ' cur' : '');
        var t = T(labs, it.x, 0, it.label, cls, 'middle'); t.setAttribute('font-size', fs.toFixed(1));
        var tw = 0; try { tw = t.getComputedTextLength(); } catch (e) { tw = 0; } if (!tw) tw = V.tw(it.label, px, 700) * k2;
        var hh = fs * 1.15, y0 = it.y + (it.current ? -14 : 0);
        var rcAt = function (cx, cy) { return [cx - tw / 2 - pad, cy - hh / 2 - pad * 0.5, cx + tw / 2 + pad, cy + hh / 2 + pad * 0.5]; };
        var inside = o.bb.width >= tw * 0.9 && o.bb.height >= hh * 1.05;
        var rc = rcAt(it.x, y0);
        if ((inside || it.current) && !hit(rc)) { // 지역 안
          placed.push(rc); t.setAttribute('y', (y0 + fs * 0.35).toFixed(1));
          t.setAttribute('class', cls + (darkFill(o.n[0]) ? ' on-dark' : ' on-light')); return;
        }
        if (!few) { t.remove(); return; }
        // 바깥 이름표: 가까운 자리부터 8방향 × 3거리로 찾아 첫 빈자리에
        var best = null, dirs = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]];
        for (var r = 0; r < 4 && !best; r++) {
          var dist = (r + 1) * hh * 1.1;
          for (var d = 0; d < dirs.length; d++) {
            var cx = it.x + dirs[d][0] * (dist + (dirs[d][0] ? tw / 2 : 0)), cy = y0 + dirs[d][1] * dist;
            var q = rcAt(cx, cy);
            if (q[0] < 0 || q[2] > m.w || q[1] < 0 || q[3] > H) continue;
            if (!hit(q)) { best = [cx, cy, q]; break; }
          }
        }
        if (!best) { t.remove(); return; }
        placed.push(best[2]);
        // 잇는 선(지역 가운데 점 → 이름표 가장자리)과 이름표 바탕(어느 색 위에서도 읽히게)
        var ex = Math.max(best[2][0], Math.min(it.x, best[2][2])), ey = Math.max(best[2][1], Math.min(y0, best[2][3]));
        S('line', { x1: it.x, y1: y0, x2: ex, y2: ey, 'class': 'm-lead' }, lead);
        S('circle', { cx: it.x, cy: y0, r: (2.2 * k2).toFixed(2), 'class': 'm-dot' }, lead);
        var bgR = S('rect', { x: best[2][0], y: best[2][1], width: best[2][2] - best[2][0], height: best[2][3] - best[2][1], rx: (4 * k2).toFixed(1), 'class': 'm-chip' }, labs);
        labs.insertBefore(bgR, t);
        t.setAttribute('x', best[0].toFixed(1)); t.setAttribute('y', (best[1] + fs * 0.35).toFixed(1));
        t.setAttribute('class', cls + ' on-chip');
      });
  }

  /* ───── 경쟁 지역 비교 ───── */
  var CMP_MAX = 6; // 5극3특 화면은 8개 권역 모두
  function cmpKey(id) { var r = BY[id]; return isGroup(r) ? 'kw' : r.level === 0 ? null : r.level === 1 ? '00' : r.parent; }
  function shareVec(d) { // 대분류(제조업 제외)+제조업 중분류 종사자 비중
    var tot = d['0'] ? d['0'][1] : null, out = {};
    if (!tot) return null;
    Object.keys(d).forEach(function (k) { if ((k.length === 1 && k !== 'C') || (k.length === 3 && k.charAt(0) === 'C')) out[k] = (d[k][1] || 0) / tot; });
    return out;
  }
  function cosine(a, b) { var s = 0, na = 0, nb = 0; Object.keys(a).concat(Object.keys(b)).forEach(function (k, i, arr) { if (arr.indexOf(k) !== i) return; var x = a[k] || 0, y = b[k] || 0; s += x * y; na += x * x; nb += y * y; }); return na && nb ? s / Math.sqrt(na * nb) : 0; }
  function suggest(r) { // 같은 단계에서 산업 구조(고용노동부 자료)가 가장 비슷한 곳
    var files = r.level === 2 ? IDX.regions.filter(function (x) { return x.level === 1 && !isGroup(x) && x.id !== '29'; }).map(function (x) { return 'c/moel-' + x.id + '.json'; })
      : isGroup(r) ? ['c/moel-kw.json'] : ['c/moel-00.json'];
    return Promise.all(files.map(get)).then(function (list) {
      var pool = {}; list.forEach(function (o) { Object.keys(o).forEach(function (id) { pool[id] = o[id]; }); });
      var me = pool[r.id] && shareVec(pool[r.id]); if (!me) return [];
      return Object.keys(pool).filter(function (id) { return id !== r.id && BY[id]; }).map(function (id) { var v2 = shareVec(pool[id]); return [id, v2 ? cosine(me, v2) : 0]; })
        .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3).map(function (x) { return x[0]; });
    });
  }
  function setCmpHash() {
    if (st.vs === '5g3t') return;
    var h = st.vs ? '#analysis/vs-' + st.vs + '/' + (st.cmp || []).join(',')
      : '#analysis/' + st.rid + (st.cmp && st.cmp.length > 1 ? '/c=' + st.cmp.filter(function (id) { return id !== st.rid; }).join(',') : '') + yHash();
    try { history.replaceState(null, '', h); } catch (e) { /* 주소만 못 바꿀 뿐 */ }
  }
  function yHash() { // 분석 기간을 주소에(기본 '최근 5년'이면 넣지 않음)
    if (st.page !== 'region' || (st.y0 == null && st.y1 == null && st.span === 5)) return '';
    var sp = spanOf(); return sp ? '/y=' + sp[0] + '-' + sp[1] : '';
  }
  function compareCard(body, r) {
    if (r.level === 0) return;
    var c = el('section', 'chart-card wide rx-cmp'); c.id = 'rx-cmp'; body.appendChild(c);
    var h = el('div', 'card-top'); h.appendChild(el('h4', null, '경쟁 지역 비교')); c.appendChild(h);
    if (XQ) XQ(c, 'rx-cmp');
    c.appendChild(el('p', 'sub', '지역을 2~6곳 골라 핵심지표, 업종별 입지계수, 5개년 추이를 나란히 봅니다. 처음에는 산업 구조(종사자 비중)가 가장 비슷한 ' + (r.level === 2 ? '시군구' : isGroup(r) ? '권역' : '시도') + ' 3곳을 넣어 둡니다.'));
    var hold = el('div', 'rx-cmp-body'); c.appendChild(hold);
    hold.appendChild(el('p', 'note', '비교할 지역을 고르는 중…'));
    var ready = st.cmp && st.cmp[0] === r.id ? Promise.resolve(st.cmp) : suggest(r).then(function (ids) { st.cmp = [r.id].concat(ids); return st.cmp; });
    ready.then(function (ids) {
      setCmpHash();
      return Promise.all(ids.map(function (id) { return FILES[id] ? FILES[id] : region(id); })).then(function () { drawCompare(hold, ids); });
    }).catch(function (e) { hold.textContent = '비교 자료를 불러오지 못했습니다. (' + e.message + ')'; });
  }
  function drawCompare(hold, ids) {
    hold.textContent = '';
    var names = ids.map(function (id) { return BY[id].level === 2 ? BY[id].name + (BY[BY[id].parent] ? '(' + BY[BY[id].parent].short + ')' : '') : BY[id].name; });
    // 고른 지역 표시와 추가
    var chips = el('div', 'chips cmp-chips');
    ids.forEach(function (id, i) {
      var ch = el('span', 'cchip c' + (i + 1)); ch.appendChild(el('i')); ch.appendChild(document.createTextNode(names[i]));
      if ((i > 0 || (st.vs && ids.length > 1)) && st.vs !== '5g3t') { var x = el('button', null, '×'); x.type = 'button'; x.setAttribute('aria-label', names[i] + ' 빼기'); x.addEventListener('click', function () { st.cmp = ids.filter(function (z) { return z !== id; }); setCmpHash(); drawCompare(hold, st.cmp); }); ch.appendChild(x); }
      chips.appendChild(ch);
    });
    if (ids.length < CMP_MAX && st.vs !== '5g3t') {
      var add = el('input'); add.type = 'search'; add.placeholder = '+ 지역 더하기(예: 창원, 평택)'; add.setAttribute('list', 'rx-names'); add.setAttribute('aria-label', '비교할 지역 더하기');
      var pick = function () {
        var q = add.value.replace(/\s+/g, ''); if (!q) return;
        var hit = IDX.regions.filter(function (x) { return x.level && fullName(x).replace(/\s+/g, '') === q; })[0] || IDX.regions.filter(function (x) { return x.level && fullName(x).replace(/\s+/g, '').indexOf(q) >= 0; })[0];
        if (!hit || ids.indexOf(hit.id) >= 0) { add.value = ''; return; }
        if (st.vs === 'sido' && !(hit.level === 1)) { add.value = ''; add.placeholder = '광역 비교에는 시도·권역만 넣을 수 있습니다'; return; }
        if (st.vs === 'sgg' && hit.level !== 2) { add.value = ''; add.placeholder = '시군 비교에는 시군구만 넣을 수 있습니다'; return; }
        (FILES[hit.id] ? Promise.resolve() : region(hit.id)).then(function () { st.cmp = ids.concat([hit.id]); setCmpHash(); drawCompare(hold, st.cmp); });
      };
      add.addEventListener('change', pick); add.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pick(); } });
      chips.appendChild(add);
    }
    var reset = el('button', 'csv', '비슷한 지역 다시 추천'); reset.type = 'button';
    reset.addEventListener('click', function () { var anchor = st.vs ? ids[0] : st.rid; st.cmp = null; hold.textContent = '불러오는 중…'; suggest(BY[anchor]).then(function (s2) { st.cmp = [anchor].concat(s2); return Promise.all(st.cmp.map(function (id) { return FILES[id] || region(id); })); }).then(function () { setCmpHash(); drawCompare(hold, st.cmp); }); });
    if (st.vs !== '5g3t') chips.appendChild(reset);
    hold.appendChild(chips);
    if (ids.length < 2) { hold.appendChild(el('p', 'note', '비교할 지역을 하나 이상 더하세요.')); return; }

    // 자료 고르기: 모두에게 있는 자료만
    var common = ['est', 'moel', 'mmc'].filter(function (k) { return ids.every(function (id) { return FILES[id][k]; }); });
    if (common.indexOf(st.cds) < 0) st.cds = common[0];
    if (!st.cds) { hold.appendChild(el('p', 'note', '고른 지역에 함께 있는 자료가 없습니다.')); return; }
    var ds = st.cds, D = DS[ds], rb = block('00', ds), yrs = IDX.years[ds], last = endIdx(yrs), i0 = w0(yrs);
    var ctl = el('div', 'rx-mapctl'); hold.appendChild(ctl);
    if (common.length > 1) seg(ctl, common.map(function (k) { return [k, DS[k].name]; }), ds, function (k) { st.cds = k; drawCompare(hold, ids); }, '비교 자료');
    var bl = ids.map(function (id) { return block(id, ds); });

    // 1) 핵심지표 작은 막대들
    function val(b, code, si, yi) { return v(b, code, si, yi); }
    var metrics = [
      ['종사자수(' + yrs[last] + '년)', function (b) { return val(b, '0', 1, last); }, function (x) { return fmt(x) + '명'; }],
      ['종사자 연평균 증가율(' + yrs[i0] + '~' + yrs[last] + ')', function (b) { return cagrW(b['0'][1], yrs); }, function (x) { return signed(x, 1) + '%'; }],
      [ds === 'mmc' ? '제조업 비중(광업·제조업 중)' : '제조업 비중(종사자)', function (b) { var a = val(b, 'C', 1, last), t = val(b, '0', 1, last); return a != null && t ? a / t * 100 : null; }, function (x) { return fmt(x, 1) + '%'; }],
      ['제조업 입지계수', function (b) { return ds === 'mmc' ? null : lq(b, rb, 'C', 1, last); }, function (x) { return fmt(x, 2); }]
    ];
    if (ds === 'mmc') metrics.splice(2, 2, ['출하액(' + yrs[last] + '년)', function (b) { return val(b, 'C', 2, last); }, function (x) { return money(x); }],
      ['1인당 부가가치', function (b) { var a = val(b, 'C', 3, last), e = val(b, 'C', 1, last); return a != null && e ? a / e : null; }, function (x) { return fmt(x) + '백만 원'; }]);
    metrics.push(['국민연금 가입자(' + (IDX.nps.ym || '') + ')', function (b, id) { var n = FILES[id].nps; return n ? n.reduce(function (t, z) { return t + z.emp; }, 0) : null; }, function (x) { return fmt(x) + '명'; }]);
    metrics.push(['등록공장', function (b, id) { var f = FILES[id].factory; return f ? f.n : null; }, function (x) { return fmt(x) + '곳'; }]);
    if (Q) (function () { // 데이터 고르기: 고른 지역들을 핵심지표 하나로 줄 세우기(인구 1만 명당 포함)
      var cc = hold.closest ? hold.closest('.chart-card') : null; if (!cc) return;
      var dq = (cc.getAttribute('data-q') || ('vs-' + (st.vs || 'rx') + ':rx-cmp')).split(':'), at0 = yrs[last] + '년', csrc = D.org + ' 「' + D.name + '」(국가통계포털 ' + D.tbl + ')';
      var meta = function (t) {
        if (/^종사자수/.test(t)) return ['stock', '명', 0, at0, csrc, { pc: 1e4, pcu: '명', pcd: 1, y: yrs[last] }];
        if (/연평균 증가율/.test(t)) return ['rate', '%', 1, yrs[i0] + '~' + yrs[last] + '년', csrc];
        if (/비중/.test(t)) return ['rate', '%', 1, at0, csrc];
        if (/입지계수/.test(t)) return ['pt', '', 2, at0, csrc + '. 입지계수는 전국 = 1.00'];
        if (/^출하액/.test(t)) return ['flow', '억 원', 0, at0, csrc + '. 백만 원을 억 원으로 나눠 적음', { div: 100, pc: 1e4, pcu: '억 원', pcd: 2, y: yrs[last] }];
        if (/1인당 부가가치/.test(t)) return ['price', '백만 원', 0, at0, csrc];
        if (/^국민연금/.test(t)) return ['stock', '명', 0, (IDX.nps.ym || '').replace('-', '년 ') + '월', '국민연금공단 「국민연금 가입 사업장 내역」', { pc: 1e4, pcu: '명', pcd: 1, y: +(IDX.nps.ym || '0').slice(0, 4) }];
        if (/^등록공장/.test(t)) return ['stock', '곳', 0, '2024년 12월 말', '한국산업단지공단 「전국등록공장현황」', { pc: 1e4, pcu: '곳', pcd: 2, y: 2024 }];
        return null;
      };
      var ms = [];
      metrics.forEach(function (mt, j) {
        var M = meta(mt[0]); if (!M) return;
        var dv = M[5] && M[5].div || 1, rows = function () { return ids.map(function (id, i) { var x = mt[1](bl[i], id); return x == null || !isFinite(x) ? null : { k: id, name: names[i], v: x / dv }; }).filter(Boolean); };
        if (rows().length < 2) return;
        var x = { short: mt[0].replace(/\(.*$/, ''), sum: false }; if (M[5]) for (var kk in M[5]) if (kk !== 'div') x[kk] = M[5][kk];
        ms.push(XM('m' + j, mt[0].replace(/\(.*$/, '') + (M[1] ? '(' + M[1] + ')' : ''), M[0], M[1], M[2], M[4], M[3], rows, x));
      });
      if (!ms.length) return;
      cc.__xv = { kind: 'xs', focus: ids[0], unitWord: '지역', colName: '지역', g: 'rank', t: 'raw', s: 'd', n: 0, m: ms[0].k, popKey: xPop, ms: ms }; // 화면이 띠를 다시 달아도 같은 설명
      if (!cc.querySelector(':scope > .card-top')) { var top = el('div', 'card-top'); top.appendChild(el('h4', null, '고른 지역 핵심지표 비교')); cc.insertBefore(top, cc.firstChild); }
      Q.card(cc, { key: dq[0], id: dq.slice(1).join(':'), title: (cc.querySelector('h4') || {}).textContent, label: names.join('·'), fields: [], view: cc.__xv });
    })();
    var grid = el('div', 'cmp-grid'); hold.appendChild(grid);
    var rowsCsv = [];
    metrics.forEach(function (mt) {
      var vals = ids.map(function (id, i) { return mt[1](bl[i], id); });
      rowsCsv.push([mt[0]].concat(vals.map(function (x) { return x == null ? null : +(+x).toFixed(3); })));
      var cell = el('div', 'cmp-m'); cell.appendChild(el('p', 'cmp-t', mt[0])); grid.appendChild(cell);
      var have = vals.filter(function (x) { return x != null && isFinite(x); });
      if (!have.length) { cell.appendChild(el('p', 'note', '자료 없음')); return; }
      var mn = Math.min(0, Math.min.apply(null, have)), mx = Math.max.apply(null, have.map(Math.abs));
      var list = el('div', 'cmp-bars'); cell.appendChild(list);
      vals.forEach(function (x, i) {
        var row = el('div', 'cmp-bar'); row.title = names[i] + ': ' + (x == null ? '자료 없음' : mt[2](x));
        row.appendChild(el('span', 'cmp-n', names[i]));
        var track = el('span', 'cmp-track'), fill = el('span', 'cmp-fill c' + (i + 1));
        var w = x == null || !mx ? 0 : Math.abs(x) / mx * 100;
        fill.style.width = w + '%'; if (x != null && x < 0) fill.classList.add('neg');
        track.appendChild(fill); row.appendChild(track);
        row.appendChild(el('span', 'cmp-v', x == null ? '–' : mt[2](x)));
        list.appendChild(row);
      });
      if (mn < 0) cell.appendChild(el('p', 'note', '빗금 막대는 감소입니다.'));
    });

    // 2) 업종별 입지계수 색상표
    var lvOpts = [[1, '대분류'], [3, ds === 'moel' ? '제조업 중분류' : '중분류']];
    if (ds !== 'moel') lvOpts.push([4, '소분류'], [5, '세분류'], [6, '세세분류']);
    if (lvOpts.map(function (o) { return o[0]; }).indexOf(st.clv) < 0) st.clv = 1;
    hold.appendChild(el('h5', null, '업종별 입지계수(전국 = 1.0) · ' + yrs[last] + '년 · ' + D.name));
    var lc = el('div', 'rx-mapctl'); hold.appendChild(lc);
    seg(lc, lvOpts, st.clv, function (L) { st.clv = L; drawCompare(hold, ids); }, '비교할 분류 단계');
    var codes = Object.keys(rb).filter(function (k) { return k !== '0' && k.length === st.clv && (ds !== 'moel' || st.clv === 1 || k.charAt(0) === 'C'); });
    var score = function (k) { return ids.reduce(function (t, id, i) { return t + (val(bl[i], k, 1, last) || 0); }, 0); };
    codes = codes.filter(function (k) { return score(k) > 0; }).sort(function (a, b2) { return score(b2) - score(a); });
    var nShow = st.clv >= 4 ? 30 : 40, shown = codes;
    var wrapT = el('div', 'rx-tbl heat'); var tb = el('table', 'mini'); var th = el('thead'), tr = el('tr');
    tr.appendChild(el('th', null, '업종(코드)')); names.forEach(function (n, i) { var t2 = el('th', 'num'); t2.appendChild(el('i', 'dot c' + (i + 1))); t2.appendChild(document.createTextNode(n)); tr.appendChild(t2); });
    th.appendChild(tr); tb.appendChild(th); var tbody = el('tbody');
    var heatCsv = [];
    shown.forEach(function (k) {
      var row = el('tr'); row.appendChild(el('td', null, kname(k, ds) + ' (' + kcode(k) + ')'));
      var csvRow = [kcode(k), kname(k, ds)];
      ids.forEach(function (id, i) {
        var l = lq(bl[i], rb, k, 1, last), e = val(bl[i], k, 1, last);
        var td = el('td', 'num hc ' + (l == null ? 'hc-na' : 'hc-' + DIV_CLS[binOf(l, LQ_BINS)]));
        td.textContent = l == null ? (e == null ? '비공개' : '–') : fmt(l, 2);
        td.title = names[i] + ' · ' + kname(k, ds) + ': 종사자 ' + (e == null ? '비공개' : fmt(e) + '명') + (l == null ? '' : ', 입지계수 ' + fmt(l, 2));
        row.appendChild(td);
        csvRow.push(e, l == null ? null : +l.toFixed(3));
      });
      heatCsv.push(csvRow);
      tbody.appendChild(row);
    });
    tb.appendChild(tbody); wrapT.appendChild(tb); hold.appendChild(wrapT);
    // 처음엔 종사자 합계 상위 nShow개만, '더보기'로 전체 업종. 머리칸을 누르면 지역별 입지계수로 정렬
    var hOpen = false, hBtn = null;
    var hVis = function () { [].slice.call(tbody.rows).forEach(function (r, i) { r.hidden = !hOpen && i >= nShow; }); if (hBtn) { hBtn.textContent = hOpen ? '상위 ' + nShow + '개 업종만 보기' : '더보기: 전체 ' + fmt(codes.length) + '개 업종 보기'; hBtn.setAttribute('aria-expanded', hOpen ? 'true' : 'false'); } };
    if (codes.length > nShow) { hBtn = el('button', 'tbl-more'); hBtn.type = 'button'; hBtn.addEventListener('click', function () { hOpen = !hOpen; hVis(); if (!hOpen) wrapT.scrollIntoView({ block: 'nearest' }); }); hold.appendChild(hBtn); }
    sortable(tb, 1, hVis); hVis();
    var lg = el('div', 'legend'); ['0.5 미만', '0.5~0.8', '0.8~0.95', '0.95~1.05', '1.05~1.25', '1.25~2', '2 이상'].forEach(function (t, i) { var s2 = el('span'); s2.appendChild(el('i', 'ch-' + DIV_CLS[i])); s2.appendChild(document.createTextNode(t)); lg.appendChild(s2); });
    hold.appendChild(lg);
    if (codes.length > nShow) hold.appendChild(el('p', 'note', '처음에는 고른 지역 종사자 합계가 큰 ' + nShow + '개 업종을 보여 줍니다. ‘더보기’로 전체 ' + codes.length + '개를, 머리칸을 눌러 지역별 입지계수 순으로 볼 수 있습니다.'));

    // 3) 5개년 추이 겹쳐 보기
    var node = st.node !== '0' && rb[st.node] ? st.node : '0';
    hold.appendChild(el('h5', null, '종사자 추이(첫해 = 100): ' + kname(node, ds) + ' · ' + yrs[i0] + '~' + yrs[last] + '년(분석 기간)'));
    var lb = el('div', 'chart'); hold.appendChild(lb);
    var series = ids.map(function (id, i) { return { name: names[i], cls: 'c' + (i + 1), raw: (block(id, ds)[node] ? block(id, ds)[node][1] : yrs.map(function () { return null; })).slice(i0, last + 1) }; });
    series.push({ name: '전국', cls: 'nat', raw: rb[node][1].slice(i0, last + 1) });
    var ySub = yrs.slice(i0, last + 1);
    lb._draw = function () { multiLines(lb, series, ySub); }; requestAnimationFrame(function () { lb._w = lb.clientWidth; lb._draw(); }); if (ro) ro.observe(lb);
    (function () { // 그래프 읽기: 고른 지역끼리 핵심지표·특화·추이
      var L = [], card0 = hold.closest('.chart-card') || hold;
      metrics.slice(0, 4).forEach(function (mt, k) {
        var vs = ids.map(function (id, i) { return { n: names[i], x: mt[1](bl[i], id) }; }).filter(function (o) { return o.x != null && isFinite(o.x); }).sort(function (a2, b2) { return b2.x - a2.x; });
        if (vs.length < 2) return;
        var me = vs.filter(function (o) { return o.n === names[0]; })[0];
        L.push(mt[0] + ': 가장 높은 곳은 ' + vs[0].n + '(' + mt[2](vs[0].x) + ')' + (me && me !== vs[0] ? ', ' + J(me.n, '은', '는') + ' ' + RO(mt[2](me.x)) + ' ' + vs.length + '곳 가운데 ' + (vs.indexOf(me) + 1) + '위' : me ? '' : ''));
      });
      var best = {}; codes.slice(0, 40).forEach(function (k) { var top = null; ids.forEach(function (id, i) { var l = lq(bl[i], rb, k, 1, last); if (l != null && (!top || l > top.l)) top = { i: i, l: l }; }); if (top && top.l >= 1.25) (best[top.i] = best[top.i] || []).push(kname(k, ds)); });
      if (best[0] && best[0].length) L.push(J(names[0], '이', '가') + ' 고른 지역 가운데 특화도가 가장 높은 업종(입지계수 1.25 이상): ' + best[0].slice(0, 4).join(', ') + (best[0].length > 4 ? ' 등 ' + best[0].length + '개' : ''));
      var gr = series.map(function (sr) { var a2 = sr.raw.filter(function (x) { return x != null; }); return a2.length > 1 && a2[0] ? { n: sr.name, g: (a2[a2.length - 1] / a2[0] - 1) * 100 } : null; }).filter(Boolean).sort(function (a2, b2) { return b2.g - a2.g; });
      if (gr.length >= 2) L.push(ySub[0] + '→' + ySub[ySub.length - 1] + '년 ' + kname(node, ds) + ' 종사자 증감률은 ' + gr.map(function (o) { return o.n + ' ' + signed(o.g, 1) + '%'; }).join(', '));
      if (window.GBR) { GBR.box(card0, L, { into: hold }); }
    })();

    var foot = el('div', 'rx-foot'); hold.appendChild(foot);
    csvButton(foot, '경쟁지역비교_' + names.join('_') + '_' + D.name, ['구분'].concat(names), function () { return rowsCsv; });
    csvButton(foot, '경쟁지역비교_입지계수_' + names.join('_'), ['코드', '업종'].concat([].concat.apply([], names.map(function (n) { return [n + ' 종사자', n + ' 입지계수']; }))), function () {
      return codes.map(function (k) { var o = [kcode(k), kname(k, ds)]; ids.forEach(function (id, i) { var l = lq(bl[i], rb, k, 1, last); o.push(val(bl[i], k, 1, last), l == null ? null : +l.toFixed(3)); }); return o; });
    }).textContent = '입지계수 CSV';
    src(foot, '자료: ' + D.org + ' 「' + D.name + '」 ' + yrs[0] + '~' + yrs[last] + '년, 국민연금공단, 한국산업단지공단. 추천 지역은 ' + yrs[last] + '년 고용노동부 업종별 종사자 비중이 가장 비슷한(코사인 유사도) 곳입니다.');
    var cc = hold.closest ? hold.closest('.chart-card') : null;
    var others = names.filter(function (n, i) { return ids[i] !== st.rid; });
    if (cc) rmeta(cc, '지수는 값이 있는 첫해를 100으로 둔 값, 비교 지역은 ' + others.join('·') + ', 점선은 전국', srcOf(ds, yrs[i0] === yrs[last] ? yrs[last] : yrs[i0] + '~' + yrs[last]), yrs[last]);
  }
  function multiLines(box, series, years) {
    V.fresh(box);
    var W = box.clientWidth; if (!W) return;
    var H = 266, L = 40, R = 96, Tp = 14, B = 30;
    function idx(a) { var b0 = null; return a.map(function (x) { if (x == null || x <= 0) return null; if (b0 == null) b0 = x; return x / b0 * 100; }); }
    series.forEach(function (s) { s.ix = idx(s.raw); });
    // 오른쪽 끝 이름표: 가장 긴 이름표 폭만큼 자리를 둔다(그림 파일 글꼴 기준)
    series.forEach(function (s) { for (var i = s.ix.length - 1; i >= 0; i--) if (s.ix[i] != null) { s.lab = s.name + ' ' + fmt(s.ix[i], 1); break; } });
    R = Math.max(96, Math.min(W * 0.32, Math.max.apply(null, series.map(function (s) { return s.lab ? V.twx(s.lab, 12) : 0; })) + 34));
    var all = [].concat.apply([], series.map(function (s) { return s.ix; })).filter(function (x) { return x != null; });
    if (!all.length) return;
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), span = Math.max(hi - lo, 4);
    var step = span <= 10 ? 2 : span <= 25 ? 5 : span <= 60 ? 10 : 25;
    lo = Math.floor((lo - span * 0.06) / step) * step; hi = Math.ceil((hi + span * 0.06) / step) * step;
    function X(i) { return L + i * (W - L - R) / Math.max(1, years.length - 1); }
    function Y(x) { return Tp + (hi - x) / (hi - lo) * (H - Tp - B); }
    var svg = S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': '지역별 종사자 지수 추이' });
    for (var t = lo; t <= hi + 1e-9; t += step) { S('line', { x1: L, x2: W - R, y1: Y(t), y2: Y(t), 'class': Math.abs(t - 100) < 1e-9 ? 'axis' : 'grid' }, svg); T(svg, L - 6, Y(t) + 4, fmt(t), '', 'end'); }
    var every = years.length > 6 && W < 520 ? 2 : 1;
    years.forEach(function (y, i) { if (i % every === 0 || i === years.length - 1) T(svg, X(i), H - 6, String(y), '', 'middle'); });
    var ends = [];
    series.forEach(function (s) {
      var d = '', pen = false;
      s.ix.forEach(function (x, i) { if (x == null) { pen = false; return; } d += (pen ? 'L' : 'M') + X(i) + ',' + Y(x); pen = true; });
      S('path', { d: d, 'class': 'ml ' + s.cls }, svg);
      for (var i = s.ix.length - 1; i >= 0; i--) if (s.ix[i] != null) { S('circle', { cx: X(i), cy: Y(s.ix[i]), r: 4, 'class': 'mdot ' + s.cls }, svg); ends.push({ y: Y(s.ix[i]), x: X(i), t: s.lab, cls: s.cls }); break; }
    });
    // 이름표가 겹치지 않게 16px 간격으로 벌리고(아래로 넘치면 위로 되밀기), 선 끝과 이름표를 가는 선으로 잇는다
    ends.sort(function (a, b) { return a.y - b.y; });
    var GAP = 17; ends.forEach(function (e) { e.ly = e.y; });
    for (var k = 1; k < ends.length; k++) if (ends[k].ly - ends[k - 1].ly < GAP) ends[k].ly = ends[k - 1].ly + GAP;
    for (k = ends.length - 1; k >= 0; k--) { var lim = k === ends.length - 1 ? H - B : ends[k + 1].ly - GAP; if (ends[k].ly > lim) ends[k].ly = lim; }
    ends.forEach(function (e) {
      var lx = W - R + 20;
      if (Math.abs(e.ly - e.y) > 1.5) S('path', { d: 'M' + (e.x + 6) + ',' + e.y + 'L' + (lx - 12) + ',' + e.ly, 'class': 'grid', fill: 'none' }, svg);
      S('circle', { cx: lx - 7, cy: e.ly, r: 3.5, 'class': 'mdot ' + e.cls }, svg);
      T(svg, lx, e.ly + 4, e.t, 'ink');
    });
    var hair = S('line', { x1: 0, x2: 0, y1: Tp, y2: H - B, 'class': 'hair', visibility: 'hidden' }, svg);
    var w = (W - L - R) / Math.max(1, years.length - 1);
    years.forEach(function (y, i) {
      var hit = S('rect', { x: X(i) - w / 2, y: Tp, width: w, height: H - Tp - B, 'class': 'hit', tabindex: 0, 'aria-label': y + '년' }, svg);
      V.bindTip(box, hit, function () { return { title: y + '년 종사자', rows: series.map(function (s) { return [s.name, s.raw[i] == null ? '–' : fmt(s.raw[i]) + '명 · ' + (s.ix[i] == null ? '–' : fmt(s.ix[i], 1))]; }) }; },
        function () { hair.setAttribute('x1', X(i)); hair.setAttribute('x2', X(i)); hair.setAttribute('visibility', 'visible'); }, function () { hair.setAttribute('visibility', 'hidden'); });
    });
    box.appendChild(svg);
  }


  /* ───── 비교분석 화면(광역·시군) ───── */
  function renderVs(kind, ids) {
    st.page = 'vs';
    if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    var head = el('div', 'rx-title');
    head.appendChild(el('p', 'crumb', '지역산업 분석 › 비교분석'));
    head.appendChild(el('h3', null, kind === 'sido' ? '광역 단위 비교분석' : '시군 단위 비교분석'));
    var kb = el('div'); head.appendChild(kb); // 광역 ↔ 시군 비교 바꾸기(위 메뉴는 하나라 화면 안에서 고른다)
    seg(kb, [['sido', '광역 비교분석'], ['sgg', '시군 비교분석']], kind, function (k) { if (k !== kind) location.hash = 'analysis/vs-' + k; }, '비교 단위');
    head.appendChild(el('p', 'rx-meta', kind === 'sido' ? '17개 시도와 5극3특 권역 가운데 2~6곳을 골라 견줍니다.' : '전국 228개 시군구 가운데 2~6곳을 골라 견줍니다. 경쟁 도시를 넣어 보세요(예: 구미·창원·평택·아산·천안).'));
    body.appendChild(head);
    var quick = el('div', 'chips');
    quick.appendChild(el('span', 'chips-l', '바로 비교'));
    (kind === 'sido' ? [['대경권 vs 동남권·수도권', ['daegyeong', 'dongnam', 'sudo']], ['대구·경북·부산·울산·경남', ['22', '37', '21', '26', '38']], ['5극3특 전체', ['sudo', 'dongnam', 'daegyeong', 'jungbu', 'honam', '32']], ['경북 vs 제조업 도', ['37', '38', '34', '33', '31']]]
      : [['구미·창원·평택·아산', ['37050', '38110', '31070', '34040']], ['포항·울산 남구·광양·당진', ['37010', '26020', '36060', '34080']], ['경산·김해·양산·천안', ['37100', '38070', '38100', '34010']], ['대구 달서·구미·경산·칠곡', ['22070', '37050', '37100', '37590']]])
      .forEach(function (q) { var ok = q[1].filter(function (id) { return BY[id] && (kind === 'sido' ? BY[id].level === 1 : BY[id].level === 2); }); if (ok.length < 2) return; var a = el('a', null, q[0]); a.href = '#analysis/vs-' + kind + '/' + ok.join(','); quick.appendChild(a); });
    body.appendChild(quick);
    spanBar(body); // 비교 기간(증가율·추이): 고르면 위 「조회」로 반영
    markTabs({ id: 'vs-' + kind, level: -1 });
    var c = el('section', 'chart-card wide rx-cmp'); c.id = 'rx-cmp'; body.appendChild(c);
    var hold = el('div', 'rx-cmp-body'); c.appendChild(hold);
    hold.appendChild(el('p', 'note', '불러오는 중…'));
    Promise.all(ids.map(function (id) { return FILES[id] || region(id); })).then(function () { st.cmp = ids; setCmpHash(); drawCompare(hold, ids); if (Q) Q.say('rx'); })
      .catch(function (e) { hold.textContent = '비교 자료를 불러오지 못했습니다. (' + e.message + ')'; });
    document.title = (kind === 'sido' ? '광역 단위 비교분석' : '시군 단위 비교분석') + ' · 박종혁의 지역산업·공간정보 스마트 분석';
  }


  /* ───── 분석 기간(1~20년) ───── */
  function spanUse(k, R0) { return st.page === 'vs' ? /^(est|mmc|moel)$/.test(k) : !!(R0[k] || (st.page === '5g3t' && k !== 'gbs')); } // 비교분석은 사업체 통계 셋(수출·경북 자료 제외)
  function spanBar(body, ghost) {
    var R0 = FILES[st.rid] || {}, all = {};
    ['est', 'mmc', 'moel', 'gbs', 'trade'].forEach(function (k) { if (spanUse(k, R0)) (IDX.years[k] || []).forEach(function (y) { all[y] = 1; }); });
    var ys = Object.keys(all).map(Number).sort(function (a, b) { return a - b; });
    if (!ys.length) return;
    var yMax = ys[ys.length - 1], end = st.y1 && st.y1 <= yMax ? st.y1 : yMax;
    var start = st.y0 || Math.max(ys[0], end - st.span);
    var wrap = el('div', 'rx-spanbox'); if (!ghost) wrap.id = 'rx-span';
    var row = el('div', 'rx-span');
    row.appendChild(el('span', 'rx-lvl-l', '분석 기간'));
    // 분석 기간: 최근 1년(한 해 변화)~자료 전체, 직접 고르기·두 손잡이 막대(assets/site.js GBQ.period)
    var curPre = st.y0 == null ? st.span : (st.y0 === ys[0] && end === yMax ? 0 : null);
    if (Q) Q.period(row, { ts: ys.map(String), freq: 'Y', a: String(start), b: String(end), pre: curPre, presets: YPRE, range: function (v) { var n = ys.length; return v ? [Math.max(0, n - 1 - v), n - 1] : [0, n - 1]; },
      onChange: function (v) {
        var go = function () {
          if (v.pre != null) { if (v.pre) { st.y0 = null; st.y1 = null; st.span = v.pre; } else { st.y0 = ys[0]; st.y1 = null; st.span = Math.max(1, yMax - ys[0]); } }
          else { var y0 = +v.a, y1 = +v.b; st.y1 = y1 === yMax ? null : y1; st.y0 = y0; st.span = Math.max(1, y1 - y0); }
          rerender('rx-span');
        };
        if (Q.later) Q.later(row, go); else go(); // 고른 기간은 화면 「조회」를 누를 때 반영
      } });
    var quick = null;
    wrap.appendChild(row);
    var yr = function (k) { var y = IDX.years[k] || []; if (!y.length || !spanUse(k, R0)) return null; var i0 = w0(y), i1 = endIdx(y); return (DS[k] ? DS[k].name : '수출') + ' ' + y[i0] + '→' + y[i1]; };
    var txt = ['est', 'mmc', 'moel', 'gbs', 'trade'].map(yr).filter(Boolean).join(' · ');
    wrap.appendChild(el('p', 'note', st.page === 'vs' ? '종사자 연평균 증가율과 종사자 추이는 이 기간으로, 종사자수·입지계수·업종별 표는 끝 해 기준으로 바뀝니다. 지금: ' + txt + '. 자료마다 있는 해가 달라 고른 기간 밖은 있는 해까지만 씁니다.'
      : '증가율·변이할당·입지계수 변화·표의 연도 칸이 이 기간으로 바뀝니다. 지금: ' + txt + '. 자료마다 있는 해가 달라 고른 기간 밖은 있는 해까지만 씁니다(지도와 지역 비교 막대는 마지막 해 기준).'));
    body.appendChild(wrap);
  }

  /* ───── 스마트 분석(검색) ───── */
  var SMART_EX = ['구미 반도체', '경북 자동차부품', '포항 1차금속', '대구 의료기기', '구미 창원 평택 비교', '이차전지', '대경권 로봇', '경산 제조업'];
  function norm(t) { return (t || '').replace(/\s+/g, '').toLowerCase(); }
  function findRegions(q) {
    // 이름이 겹쳐 잡히는 것을 막는다: 띄어쓰기를 지운 검색어에서 더 긴 이름이 먼저 자리를 차지하고,
    // 그 자리와 일부만 겹치는 짧은 이름(예: '종로구 로봇'의 '구로', '광진 도소매'의 '진도', '부산진'의 '부산')은 버린다.
    // '경북 구미', '대구 중구'처럼 시도를 앞에 붙여 적은 시군구는 그 시군구 하나로 본다.
    var nq = norm(q), cands = [];
    function base(n) { return n.replace(/(특별자치시|특별자치도|특별시|광역시|도|시|군|구)$/, ''); }
    IDX.regions.forEach(function (r) {
      var names = [[r.name, 0], [r.short, 0], [fullName(r), 1], [base(r.name), 0]];
      if (r.level === 2 && BY[r.parent]) [BY[r.parent].short, BY[r.parent].name].forEach(function (p) { if (p) { names.push([p + r.name, 1]); if (base(r.name).length >= 2) names.push([p + base(r.name), 1]); } });
      names.forEach(function (x) {
        var n = norm(x[0]); if (!x[0] || n.length < 2) return;
        for (var i = nq.indexOf(n); i >= 0; i = nq.indexOf(n, i + 1)) cands.push({ r: r, s: i, e: i + n.length, q: x[1] });
      });
    });
    cands.sort(function (a, b) { return (b.e - b.s) - (a.e - a.s) || a.s - b.s || a.r.level - b.r.level; });
    var spans = [], res = [], qual = {}, at = {};
    cands.forEach(function (c) {
      if (spans.some(function (sp) { return c.s < sp[1] && c.e > sp[0] && !(c.s === sp[0] && c.e === sp[1]); })) return;
      if (!spans.some(function (sp) { return sp[0] === c.s && sp[1] === c.e; })) spans.push([c.s, c.e]);
      if (c.q) qual[c.r.id] = 1;
      if (at[c.r.id] == null) { at[c.r.id] = c.s + ':' + c.e; res.push(c.r); }
    });
    // 같은 글자를 시도와 시군구가 함께 차지하면(예: '광주' = 광주광역시·경기 광주시, '제주' = 제주도·제주시) 시도를 고른다. 시군구는 '광주시', '제주시'처럼 적으면 된다
    res = res.filter(function (r) { return !(r.level === 2 && res.some(function (x) { return x.level !== 2 && at[x.id] === at[r.id]; })); });
    // 같은 이름이 겹치면(예: '중구') 시도와 함께 적힌 것만 남긴다
    return res.filter(function (r) { if (r.level !== 2) return true; var dup = IDX.regions.filter(function (x) { return x.level === 2 && x.name === r.name; }).length > 1; return !dup || qual[r.id] || res.some(function (x) { return x.id === r.parent; }); })
      .filter(function (r, i, arr) { return !(r.level === 1 && arr.some(function (x) { return x.level === 2 && x.parent === r.id; }) && nq.indexOf(norm(r.name)) < 0 && nq.indexOf(norm(r.short || '')) < 0); });
  }
  function findIndustries(q, regionsFound) {
    var words = q.split(/\s+/).filter(function (w) { return w.length >= 2; });
    var rn = regionsFound.map(function (r) { return [norm(r.name), norm(r.short || ''), norm(r.name.replace(/(특별자치시|특별자치도|특별시|광역시|도|시|군|구)$/, ''))]; });
    words = words.filter(function (w) { var nw = norm(w); return !rn.some(function (a) { return a.indexOf(nw) >= 0 || a.some(function (x) { return x && nw.indexOf(x) >= 0; }); }) && !/^(비교|분석|대비|입지계수|현황|산업|추이|통계)$/.test(w); });
    var hits = [];
    words.forEach(function (w) {
      var nw = norm(w);
      Object.keys(KSIC).forEach(function (k) {
        if (k === '0' || k === '@') return;
        var nm = norm(KSIC[k]), code = kcode(k);
        var sc = code === w ? 100 : nm.indexOf(nw) === 0 ? 60 : nm.indexOf(nw) >= 0 ? 40 : 0;
        if (sc) hits.push([k, sc - k.length * 2]);
      });
    });
    hits.sort(function (a, b) { return b[1] - a[1]; });
    var seen = {}; return hits.filter(function (h) { if (seen[h[0]]) return false; seen[h[0]] = 1; return true; }).slice(0, 8).map(function (h) { return h[0]; });
  }
  function bestDs(r, code) {
    if (!code || code === '0') return { ds: null, node: '0' };
    var R0 = FILES[r.id], cand = r.level === 2 ? ['gbs', 'mmc', 'moel'] : ['est', 'mmc', 'moel'];
    for (var c = code; c; c = parentOf(c)) for (var i = 0; i < cand.length; i++) { var b = R0 && block(r.id, cand[i]); if (b && b[c]) return { ds: cand[i], node: c, exact: c === code }; }
    return { ds: null, node: '0' };
  }
  /* ───── 내려받기: 그림(PNG)·한글(HWPX)·엑셀(XLSX) — 모두 이 화면의 값으로 브라우저 안에서 만든다 ───── */
  var ZIPP = null;
  function zipLib() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    if (!ZIPP) ZIPP = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = 'assets/vendor/jszip-3.10.1.min.js';
      s.onload = function () { res(window.JSZip); }; s.onerror = function () { ZIPP = null; rej(new Error('압축 도구를 불러오지 못했습니다')); };
      document.head.appendChild(s);
    });
    return ZIPP;
  }
  function saveBlob(blob, name) {
    if (window.navigator && window.navigator.msSaveOrOpenBlob) { window.navigator.msSaveOrOpenBlob(blob, name); return; }
    var a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 2000);
  }
  function fileName(t) { return String(t || '자료').replace(/[\\/:*?"<>|]+/g, ' ').replace(/[\s·]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 90); }
  // XML 5종(& < > " ') 이스케이프와 쓸 수 없는 제어 문자 제거: assets/gb-core.js GB.escapeXml 과 같은 규칙
  function xesc(t) { return window.GB && GB.escapeXml ? GB.escapeXml(t) : String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
  // 내려받기 단추: 연타 잠금(isExporting)과 단계 표시(1/3 집계 → 2/3 조판 → 3/3 완료), 성공·실패 모두 finally 에서 단추를 되살린다(assets/gb-core.js)
  function busy(btn, p) {
    if (window.GB && GB.exportRun) return GB.exportRun(btn, function () { return p; }).catch(function (e) { alertNote(btn, e); });
    var t = btn.textContent; btn.disabled = true; btn.textContent = '만드는 중…'; return p.then(function () { btn.textContent = t; btn.disabled = false; }, function (e) { btn.textContent = t; btn.disabled = false; alertNote(btn, e); });
  }
  function alertNote(btn, e) { var n = el('span', 'dl-err', ' 만들지 못했습니다(' + (e && e.message ? e.message : e) + ')'); btn.parentNode.insertBefore(n, btn.nextSibling); setTimeout(function () { n.remove(); }, 6000); }

  // 한글(HWPX): assets/report-template.hwpx(python-hwpx로 만든 글자·문단·표 모양)에 본문만 채운다
  var HW = { cT: 7, cH: 8, cB: 9, cS: 10, cR: 11, cTh: 12, cTd: 13, pT: 20, pH: 21, pB: 22, pS: 23, pP: 24, pR: 25, pTd: 26, pTl: 11, pCap: 27, pImg: 28, pFn: 29, pFs: 30, bH: 3, bD: 4,
    // 표지·장 제목·결론 상자·단위 줄(보고서 2판): 표지 제목 22pt 남색, 부제 12pt, 작성 정보 10pt 회색, 장 제목 13pt 남색, 결론 10.5pt 남색 굵게, 자간 −5% 본문(한 글자만 다음 줄로 넘어가는 문단)
    cCv: 14, cCs: 15, cMeta: 16, cH1: 17, cBox: 18, cBc: 19, cSc: 20, pCv: 31, pCs: 32, pUnit: 33, pMeta: 34, pH1: 35, pBox: 36 };
  // 쪽 배치 어림(한글 단위 HWPUNIT, 1pt = 100): A4 본문 높이 = 297mm − 위 여백 20 − 머리말 15 − 꼬리말 15 − 아래 여백 15 = 232mm
  var PG = { H: 65762, W: 42520, maxH: 24000, minH: 12500, safe: 1500 };
  // [글자 크기, 줄 간격 %, 왼쪽 들여쓰기, 문단 위, 문단 아래] — assets/report-template.hwpx의 글자·문단 모양과 같게
  var PGS = { title: [1500, 160, 0, 0, 1400], h: [1200, 160, 0, 1200, 400], b: [1100, 160, 1500, 0, 240], s: [1050, 160, 2700, 0, 240], p: [1100, 170, 0, 0, 400], r: [900, 150, 0, 400, 0], gap: [900, 150, 0, 400, 0], cap: [950, 130, 0, 700, 160], fn: [900, 135, 0, 60, 0], fs: [900, 135, 0, 40, 500],
    h1: [1300, 160, 0, 1400, 500], unit: [1000, 150, 0, 200, 60], tcap: [950, 130, 0, 700, 160], box: [1050, 160, 1020, 600, 600] };
  // 문단 끝줄에 글자가 몇 자만 남는지(한글은 글자 단위로 줄이 나뉨): 3자 이하면 그 문단만 자간을 5% 좁혀 앞줄로 끌어올린다
  function widowy(text, m, first) {
    var lim = PG.W - m[2], x = first || 0, lines = 1, last = 0;
    for (var i = 0; i < text.length; i++) { var w = chW(text.charAt(i)) * m[0]; if (x + w > lim) { lines++; x = 0; last = 0; } x += w; last++; }
    return lines >= 2 && last <= 3;
  }
  function chW(ch) { // 맑은 고딕 글자 폭(글자 크기 대비, 넉넉하게)
    var c = ch.charCodeAt(0);
    if ((c >= 0xAC00 && c <= 0xD7A3) || (c >= 0x3000 && c <= 0x30FF) || (c >= 0x4E00 && c <= 0x9FFF) || (c >= 0xFF00 && c <= 0xFFEF) || '※○□△■◆→←↑↓∼'.indexOf(ch) >= 0) return 0.96;
    if (ch === ' ') return 0.3; if (/[0-9]/.test(ch)) return 0.56; if (/[A-Z]/.test(ch)) return 0.66; if (/[a-z]/.test(ch)) return 0.55; return 0.48;
  }
  function textH(text, m) { var w = 0; for (var i = 0; i < text.length; i++) w += chW(text.charAt(i)) * m[0]; var lines = Math.max(1, Math.ceil(w * 1.04 / (PG.W - m[2]))); return lines * m[0] * m[1] / 100 + m[3] + m[4]; }
  function tableH(b) {
    var hd = b.head || b.rows[0], n = hd.length, wt = b.widths && b.widths.length === n ? b.widths : hd.map(function () { return 1; }), sw = wt.reduce(function (s, x) { return s + x; }, 0);
    var all = (b.head ? [b.head] : []).concat(b.rows), h = b.caption ? textH(b.caption, PGS.r) : 0;
    all.forEach(function (r) { var ln = 1; for (var i = 0; i < n; i++) { var cw = wt[i] / sw * PG.W - 1020, w = 0, t = String(r[i] == null ? '' : r[i]); for (var k = 0; k < t.length; k++) w += chW(t.charAt(k)) * 950; ln = Math.max(ln, Math.ceil(w * 1.04 / cw)); } h += Math.max(1100, ln * 950 * 1.3 + 282); });
    return h;
  }
  // 그림 크기: 한 쪽에 그림 2개가 들어가는 높이까지. 다음 그림이 쪽에 다 안 들어가면 ① 같은 쪽 그림들을 함께 조금(80%까지) 줄여 한 쪽에 넣거나
  // ② 쪽에 그림 없이 글만 있으면 그 그림만 줄여(62%까지) 넣고, ③ 그래도 안 되면 다음 쪽으로 넘긴다(쪽 아래가 크게 비지 않게)
  function layoutPics(blocks) {
    var items = [], used = 0, lead = 0, LIM = PG.H - PG.safe, lastFig = null, wraps = 0;
    function newPage() { items = []; used = 0; wraps++; }
    function fillPage() { // 다음 그림이 넘어가 쪽 아래가 남으면, 폭에 여유가 있는 그림(지도 등)을 키워 채운다(최대 1.4배)
      var gr = items.filter(function (x) { return x.im && x.im.W < PG.W - 200; }), G = gr.reduce(function (s, x) { return s + x.im.H; }, 0), slack = LIM - 1000 - used;
      if (!gr.length || slack < PG.H * 0.06) return;
      var f = Math.min(1.4, 1 + slack / G); gr.forEach(function (x) { f = Math.min(f, PG.W / x.im.W); });
      gr.forEach(function (x) { x.im.H = Math.round(x.im.H * f); x.im.W = Math.round(x.im.W * f); });
    }
    function addText(h) { used += h; items.push({ fixed: h }); while (used > PG.H) { used -= PG.H; items = [{ fixed: used }]; wraps++; } }
    function sum(f) { return items.reduce(function (s, x) { return s + f(x); }, 0); }
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.t === 'cover') { newPage(); continue; } // 표지는 한 쪽을 다 쓴다
      if (b.pb && (used > 0 || lead)) { lead = 0; newPage(); } // 쪽 나눔(부록 등)
      if (b.t === 'h' && blocks[i + 1] && (blocks[i + 1].t === 'cap' || blocks[i + 1].t === 'h')) { lead += blkH(b); continue; } // 큰 제목은 다음 문단과 함께
      if (b.t !== 'cap') { if (lead) { if (used + lead + 2000 > PG.H) newPage(); addText(lead); lead = 0; } if (b.t !== 'img') addText(blkH(b)); continue; }
      var g = [b], j = i + 1; while (j < blocks.length && /^(img|fn|fs)$/.test(blocks[j].t)) g.push(blocks[j++]);
      var im = g.filter(function (x) { return x.t === 'img'; })[0], txt = lead + g.reduce(function (s, x) { return s + (x.t === 'img' ? 120 : textH(x.text || '', PGS[x.t])); }, 0), h = 0;
      if (im && im.w && im.h) {
        var capH = Math.min(PG.maxH, PG.H / 2 - (txt - lead) - 800), w = Math.min(PG.W, im.w * 60); h = w * im.h / im.w;
        if (h > capH) h = capH;
        if (used + txt + h > LIM) {
          var pics = items.filter(function (x) { return x.im; }), fixed = sum(function (x) { return x.fixed; }) + txt, sc = sum(function (x) { return x.im ? x.im.H : 0; }) + h, f = (LIM - fixed) / sc;
          if (pics.length && f >= 0.8) { pics.forEach(function (x) { x.im.H = Math.round(x.im.H * f); x.im.W = Math.round(x.im.W * f); }); h *= f; used = fixed - txt + sum(function (x) { return x.im ? x.im.H : 0; }); }
          else if (!pics.length && LIM - used - txt >= Math.max(PG.minH, h * 0.62)) h = LIM - used - txt;
          else { fillPage(); newPage(); }
        }
        im.H = Math.round(h); im.W = Math.round(h * im.w / im.h);
      } else if (used + txt > LIM) newPage();
      items.push({ fixed: txt, im: im && im.w ? im : null }); used += txt + h; lead = 0; i = j - 1; lastFig = items; wraps = 0;
    }
    // 끝 쪽에 글 몇 줄만 넘어가면, 마지막 그림 쪽의 그림을 조금 줄여 앞 쪽으로 끌어올린다
    if (lead) addText(lead);
    if (lastFig && wraps === 1 && used < PG.H * 0.12) {
      var pics = lastFig.filter(function (x) { return x.im; }), G = pics.reduce(function (s2, x) { return s2 + x.im.H; }, 0), f = G ? (G - used - 1500) / G : 0;
      if (pics.length && f >= 0.8) pics.forEach(function (x) { x.im.H = Math.round(x.im.H * f); x.im.W = Math.round(x.im.W * f); });
    }
  }
  function blkH(b) { return b.t === 'table' ? tableH(b) : textH(b.text || '', b.t === 'h' && b.lv ? PGS.h1 : PGS[b.t] || PGS.p); }
  // 보고서에 쓴 원자료 이름(겹치지 않게) — 내려받기 파일 끝 줄의 출처
  function repSrc(reps) { var seen = {}, out = []; (reps || []).forEach(function (rp) { (rp.src || []).forEach(function (t) { t = String(t).replace(/\s+\d{4}(~\d{4})?년.*$/, ''); if (!seen[t]) { seen[t] = 1; out.push(t); } }); }); return out.join(', '); }
  function hwpxBlob(blocks, src) {
    if (window.GB && GB.exportStage) GB.exportStage(null, 2); // 2/3 문서 조판
    return Promise.all([zipLib(), fetch('assets/report-template.hwpx?v=3').then(function (r) { if (!r.ok) throw new Error('한글 서식 파일 ' + r.status); return r.arrayBuffer(); })]).then(function (a) {
      var JSZip = a[0];
      return JSZip.loadAsync(a[1]).then(function (z) {
        return z.file('Contents/section0.xml').async('string').then(function (sec) {
          var seq = 0, base = Math.floor(Math.random() * 1e8) + 1e9;
          function id() { seq++; return String(base + seq * 7); }
          var pbNext = '', CV = blocks[0] && blocks[0].t === 'cover';
          function para(pp, cp, text, pb) {
            var brk = pb || pbNext ? 1 : 0, ctl = pbNext; pbNext = ''; // 표지 다음 첫 문단: 새 쪽 + 쪽 번호를 1부터
            return '<hp:p id="' + id() + '" paraPrIDRef="' + pp + '" styleIDRef="0" pageBreak="' + brk + '" columnBreak="0" merged="0">' + (ctl && ctl !== '1' ? '<hp:run charPrIDRef="' + cp + '">' + ctl + '</hp:run>' : '') + '<hp:run charPrIDRef="' + cp + '"><hp:t>' + xesc(text) + '</hp:t></hp:run></hp:p>';
          }
          // 글 문단: 끝줄에 3자 이하만 남으면 자간을 좁힌 글자 모양으로(한 글자 줄 방지)
          function tpara(pp, cp, text, m, first) { if (!CV) return para(pp, cp, text); var c2 = cp === HW.cB && widowy(text, m, first) ? HW.cBc : cp === HW.cS && widowy(text, m, first) ? HW.cSc : cp; return para(pp, c2, text); }
          // 표: head 없이 rows만 주면 첫 열을 머리 칸(색)으로 쓰는 '항목-내용' 표, box는 색 바탕 한 칸(결론 상자)
          function table(b, box) {
            var hdr = !!b.head, n = (b.head || b.rows[0]).length, W = 42520, w = b.widths && b.widths.length === n ? b.widths : (b.head || b.rows[0]).map(function () { return 1; });
            var sw = w.reduce(function (s, x) { return s + x; }, 0), ws = w.map(function (x) { return Math.floor(x / sw * W); });
            ws[n - 1] += W - ws.reduce(function (s, x) { return s + x; }, 0);
            var all = (hdr ? [b.head] : []).concat(b.rows), rh = 1100, mg = box ? 1020 : 510, mv = box ? 700 : 141;
            var pb = (b.pb || pbNext) ? 1 : 0, ctl = pbNext; pbNext = '';
            var x = '<hp:p id="' + id() + '" paraPrIDRef="0" styleIDRef="0" pageBreak="' + pb + '" columnBreak="0" merged="0">' + (ctl && ctl !== '1' ? '<hp:run charPrIDRef="0">' + ctl + '</hp:run>' : '') + '<hp:run charPrIDRef="0"><hp:tbl id="' + id() + '" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="' + (hdr ? 1 : 0) + '" rowCnt="' + all.length + '" colCnt="' + n + '" cellSpacing="0" borderFillIDRef="' + HW.bD + '" noAdjust="0">' +
              '<hp:sz width="' + W + '" widthRelTo="ABSOLUTE" height="' + rh * all.length + '" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="' + mg + '" right="' + mg + '" top="' + mv + '" bottom="' + mv + '"/>';
            all.forEach(function (r, ri) {
              x += '<hp:tr>';
              for (var ci = 0; ci < n; ci++) {
                var hd = hdr && ri === 0, kv = !hdr && ci === 0 && !box, c = r[ci] == null ? '' : r[ci];
                x += '<hp:tc name="" header="' + (hd ? 1 : 0) + '" hasMargin="' + (box ? 1 : 0) + '" protect="0" editable="0" dirty="0" borderFillIDRef="' + (hd || kv || box ? HW.bH : HW.bD) + '"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' +
                  (box ? String(c).split('\n').map(function (t) { return para(HW.pTl, HW.cBox, t); }).join('') : para(kv ? HW.pTd : !hd && (ci === 0 || !hdr) ? HW.pTl : HW.pTd, hd || kv ? HW.cTh : HW.cTd, c)) + '</hp:subList><hp:cellAddr colAddr="' + ci + '" rowAddr="' + ri + '"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="' + ws[ci] + '" height="' + rh + '"/><hp:cellMargin left="' + mg + '" right="' + mg + '" top="' + mv + '" bottom="' + mv + '"/></hp:tc>';
              }
              x += '</hp:tr>';
            });
            return x + '</hp:tbl></hp:run></hp:p>';
          }
          var imgs = blocks.filter(function (b) { return b.t === 'img' && b.blob; });
          imgs.forEach(function (b, i) { b.bid = 'BIN' + ('000' + (i + 1)).slice(-4); z.file('BinData/' + b.bid + '.png', b.blob, { createFolders: false }); });
          function pic(b) {
            var w = b.W || Math.min(42520, Math.round(b.w * 60)), h = b.H || Math.round(w * b.h / b.w), pid = id();
            return '<hp:p id="' + id() + '" paraPrIDRef="' + HW.pImg + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="0"><hp:pic id="' + pid + '" zOrder="0" numberingType="PICTURE" textWrap="SQUARE" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="' + pid + '" reverse="0">' +
              '<hp:offset x="0" y="0"/><hp:orgSz width="' + w + '" height="' + h + '"/><hp:curSz width="' + w + '" height="' + h + '"/><hp:flip horizontal="0" vertical="0"/><hp:rotationInfo angle="0" centerX="' + Math.round(w / 2) + '" centerY="' + Math.round(h / 2) + '" rotateimage="1"/>' +
              '<hp:renderingInfo><hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:scaMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/></hp:renderingInfo>' +
              '<hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="' + w + '" y="0"/><hc:pt2 x="' + w + '" y="' + h + '"/><hc:pt3 x="0" y="' + h + '"/></hp:imgRect><hp:imgClip left="0" right="' + w + '" top="0" bottom="' + h + '"/><hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:imgDim dimwidth="' + w + '" dimheight="' + h + '"/>' +
              '<hc:img binaryItemIDRef="' + b.bid + '" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/><hp:effects/><hp:sz width="' + w + '" widthRelTo="ABSOLUTE" height="' + h + '" heightRelTo="ABSOLUTE" protect="0"/>' +
              '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="CENTER" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:shapeComment/></hp:pic></hp:run></hp:p>';
          }
          var title = blocks[0] && (blocks[0].t === 'title' || CV) ? (CV ? blocks[0].title : blocks[0].text) : '보고서', plain = [title];
          layoutPics(blocks);
          function blk(b) {
            if (b.t === 'table') { plain.push((b.head || b.rows[0]).join(' | ')); return (b.caption ? para(HW.pR, HW.cR, b.caption) : '') + table(b); }
            if (b.t === 'box') { plain.push(b.text); return table({ rows: [[b.text]], pb: b.pb }, true); }
            if (b.t === 'img') return b.bid ? pic(b) : '';
            if (b.t === 'cap' || b.t === 'tcap') { plain.push(b.text); return para(HW.pCap, HW.cTh, b.text, b.pb); }
            if (b.t === 'unit') return para(HW.pUnit, HW.cMeta, b.text, b.pb);
            if (b.t === 'fn' || b.t === 'fs') { plain.push(b.text); return para(b.t === 'fn' ? HW.pFn : HW.pFs, HW.cR, b.text, b.pb); }
            if (b.t === 'fig') return '';
            plain.push(b.text);
            if (b.t === 'h' && b.lv) return para(HW.pH1, HW.cH1, b.text || '', b.pb);
            if (b.pb) return para(b.t === 'h' ? HW.pH : HW.pP, b.t === 'h' ? HW.cH : HW.cB, b.text || '', 1);
            if (b.t === 'b') return tpara(HW.pB, HW.cB, b.text || '', PGS.b, -1500);
            if (b.t === 's') return tpara(HW.pS, HW.cS, b.text || '', PGS.s, -1100);
            if (b.t === 'p') return tpara(HW.pP, HW.cB, b.text || '', PGS.p, 1000);
            var m = { h: [HW.pH, HW.cH], r: [HW.pR, HW.cR], gap: [HW.pR, HW.cR] }[b.t] || [HW.pP, HW.cB];
            return para(m[0], m[1], b.text || '');
          }
          var body = '';
          if (CV) { // 표지: 제목·부제·분석 조건 표·작성 정보 → 다음 쪽부터 본문(표지에는 쪽 번호 없음, 본문 첫 쪽이 1쪽)
            var cv = blocks[0];
            if (cv.sub) body += para(HW.pCs, HW.cCs, cv.sub);
            if (cv.rows && cv.rows.length) body += table({ rows: cv.rows, widths: [1.25, 4.2] });
            (cv.foot || []).forEach(function (t) { body += para(HW.pMeta, HW.cMeta, t); });
            pbNext = '<hp:ctrl><hp:newNum num="1" numType="PAGE"/></hp:ctrl>';
            sec = sec.replace('paraPrIDRef="' + HW.pT + '"', 'paraPrIDRef="' + HW.pCv + '"').replace('<hp:run charPrIDRef="' + HW.cT + '"><hp:t>제목TITLE', '<hp:run charPrIDRef="' + HW.cCv + '"><hp:t>제목TITLE')
              .replace('hideFirstPageNum="0"', 'hideFirstPageNum="1"').replace('</hp:ctrl></hp:run>', '</hp:ctrl><hp:ctrl><hp:pageNum pos="BOTTOM_CENTER" formatType="DIGIT" sideChar="-"/></hp:ctrl></hp:run>');
          }
          body += blocks.slice(blocks[0] && (blocks[0].t === 'title' || CV) ? 1 : 0).map(blk).join('');
          // 문서 맨 끝: [출처 | 생성 일시 | 면책] 한 줄(assets/gb-core.js)
          if (window.GB && GB.exportFooter) { var ft = GB.exportFooter(src); plain.push(ft); body += para(HW.pFs, HW.cR, ft); }
          sec = sec.replace('<hp:t>제목TITLE</hp:t>', '<hp:t>' + xesc(title) + '</hp:t>').replace('</hs:sec>', body + '</hs:sec>');
          z.file('Contents/section0.xml', sec);
          if (imgs.length) {
            var jobs = [z.file('Contents/content.hpf').async('string').then(function (h) { z.file('Contents/content.hpf', h.replace('</opf:manifest>', imgs.map(function (b) { return '<opf:item id="' + b.bid + '" href="BinData/' + b.bid + '.png" media-type="image/png" isEmbeded="1"/>'; }).join('') + '</opf:manifest>')); }),
              z.file('Contents/header.xml').async('string').then(function (h) { z.file('Contents/header.xml', h.replace('</hh:refList>', '<hh:binDataList itemCnt="' + imgs.length + '">' + imgs.map(function (b, i) { return '<hh:binItem id="' + i + '" Type="Embedding" BinData="' + b.bid + '.png" Format="png"/>'; }).join('') + '</hh:binDataList></hh:refList>')); })];
            return Promise.all(jobs).then(function () { z.file('Preview/PrvText.txt', plain.join('\r\n').slice(0, 1000)); z.file('mimetype', 'application/hwp+zip', { compression: 'STORE' }); return z.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/hwp+zip' }); });
          }
          z.file('Preview/PrvText.txt', plain.join('\r\n').slice(0, 1000));
          z.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
          return z.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/hwp+zip' });
        });
      });
    });
  }

  // 엑셀(XLSX): 시트 여러 개, 첫 줄 머리글 굵게·색, 숫자는 숫자 칸(천 단위 쉼표)
  function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function xlsxBlob(sheets, src) {
    if (window.GB && GB.exportStage) GB.exportStage(null, 2); // 2/3 문서 조판
    return zipLib().then(function (JSZip) {
      var z = new JSZip(), NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
      z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + (window.GB ? GB.XLSX_CORE_CT : '') + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>');
      z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' + (window.GB ? GB.XLSX_CORE_REL : '') + '</Relationships>');
      var used = {};
      var names = sheets.map(function (s, i) { var n = String(s.name || ('시트' + (i + 1))).replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31); while (used[n]) n = n.slice(0, 28) + '_' + i; used[n] = 1; return n; });
      z.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="' + NS + '" xmlns:r="' + RNS + '"><sheets>' + names.map(function (n, i) { return '<sheet name="' + xesc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>');
      z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
      // 0 기본, 1 머리글, 2 글자, 3 정수, 4 소수, 5 제목, 6 설명
      z.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="' + NS + '"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>' +
        '<fonts count="4"><font><sz val="10"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font><font><b/><sz val="10"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font><font><b/><sz val="13"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font><font><sz val="9"/><color rgb="FF595959"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font></fonts>' +
        '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7EDF3"/><bgColor indexed="64"/></patternFill></fill></fills>' +
        '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
        '<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
        '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
        '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
        '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="0"/></xf>' +
        '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
      sheets.forEach(function (s, si) {
        var rows = [], r = 1, hdrRow = 0, ncol = 0;
        function cellXml(ref, v, style) {
          if (v == null || v === '') return '<c r="' + ref + '" s="' + (style === 1 ? 1 : style === 5 || style === 6 ? style : 2) + '"/>';
          if (typeof v === 'number' && isFinite(v) && style !== 1) return '<c r="' + ref + '" s="' + (Math.round(v) === v ? 3 : 4) + '"><v>' + v + '</v></c>';
          return '<c r="' + ref + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' + xesc(v) + '</t></is></c>';
        }
        (s.lines || []).forEach(function (ln, i) { rows.push('<row r="' + r + '">' + cellXml('A' + r, ln, i === 0 && s.titleFirst !== false ? 5 : 6) + '</row>'); r++; });
        if (s.lines && s.lines.length && s.head) r++;
        if (s.head) {
          hdrRow = r; ncol = s.head.length;
          rows.push('<row r="' + r + '">' + s.head.map(function (h, ci) { return cellXml(colName(ci) + r, h, 1); }).join('') + '</row>'); r++;
          (s.rows || []).forEach(function (row) { ncol = Math.max(ncol, row.length); rows.push('<row r="' + r + '">' + row.map(function (v, ci) { return cellXml(colName(ci) + r, v, 2); }).join('') + '</row>'); r++; });
        }
        (s.foot || []).forEach(function (ln) { r++; rows.push('<row r="' + r + '">' + cellXml('A' + r, ln, 6) + '</row>'); });
        if (window.GB && GB.exportFooter) { r = s.foot && s.foot.length ? r + 2 : r + 1; rows.push('<row r="' + r + '">' + cellXml('A' + r, GB.exportFooter(src), 6) + '</row>'); } // 시트 맨 아래: [출처 | 생성 일시 | 면책]
        var widths = s.widths || (s.head ? s.head.map(function (h, ci) { var m = String(h).length * 2 + 2; (s.rows || []).slice(0, 200).forEach(function (row) { var x = row[ci]; m = Math.max(m, (typeof x === 'number' ? String(Math.round(x)).length + 3 : String(x == null ? '' : x).length * 1.7 + 2)); }); return Math.min(60, Math.max(8, Math.round(m))); }) : [110]);
        var view = hdrRow ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + hdrRow + '" topLeftCell="A' + (hdrRow + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
        z.file('xl/worksheets/sheet' + (si + 1) + '.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="' + NS + '" xmlns:r="' + RNS + '">' + view + '<sheetFormatPr defaultRowHeight="16.5"/><cols>' +
          widths.map(function (w, ci) { return '<col min="' + (ci + 1) + '" max="' + (ci + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' + rows.join('') + '</sheetData>' +
          (hdrRow && ncol ? '<autoFilter ref="A' + hdrRow + ':' + colName(ncol - 1) + Math.max(hdrRow, hdrRow + (s.rows || []).length) + '"/>' : '') + '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/></worksheet>');
      });
      if (window.GB && GB.xlsxCore) z.file('docProps/core.xml', GB.xlsxCore(GB.exportFooter(src))); // 문서 속성: 작성자·주제(출처·생성 일시·면책)
      return z.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    });
  }

  // 그림(PNG): 카드의 제목·설명·그래프·범례·출처를 한 장으로
  var SVG_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'paint-order', 'visibility', 'display'];
  function svgImage(svg) {
    var r = svg.getBoundingClientRect(), W = Math.round(r.width), H = Math.round(r.height);
    var cl = svg.cloneNode(true), src = svg.querySelectorAll('*'), dst = cl.querySelectorAll('*');
    for (var i = 0; i < src.length; i++) {
      var cs = getComputedStyle(src[i]), st2 = '';
      SVG_PROPS.forEach(function (p) { var v = cs.getPropertyValue(p); if (v) st2 += p + ':' + v + ';'; });
      st2 += 'font-family:' + V.EXPORT_FONT + ';';
      dst[i].setAttribute('style', st2);
    }
    // 글자가 그림 테두리 밖으로 조금 나간 경우(긴 업종 이름 등)까지 담는다
    var vb = (svg.getAttribute('viewBox') || ('0 0 ' + W + ' ' + H)).split(/[\s,]+/).map(Number), bb = null;
    try { bb = svg.getBBox(); } catch (e) { bb = null; }
    var sx = vb[2] / (W || vb[2]) || 1, x0 = vb[0], y0 = vb[1], x1 = vb[0] + vb[2], y1 = vb[1] + vb[3];
    if (bb && bb.width) { x0 = Math.min(x0, bb.x - 4); y0 = Math.min(y0, bb.y - 2); x1 = Math.max(x1, bb.x + bb.width + 4); y1 = Math.max(y1, bb.y + bb.height + 2); }
    // 그림 파일에서는 시스템 글꼴(맑은 고딕 등)로 그려져 화면보다 글자가 넓을 수 있다: 그 폭으로 다시 재서 잘리지 않게 넓힌다
    var mc = document.createElement('canvas').getContext('2d');
    Array.prototype.forEach.call(svg.querySelectorAll('text'), function (t) {
      if (t.parentNode && t.parentNode.closest && t.parentNode.closest('[transform]')) return;
      var tb; try { tb = t.getBBox(); } catch (e) { return; } if (!tb || !tb.width) return;
      var cs = getComputedStyle(t); mc.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + V.EXPORT_FONT;
      var wd = Math.max(tb.width, mc.measureText(t.textContent).width), an = t.getAttribute('text-anchor') || cs.textAnchor || 'start', lx;
      lx = an === 'end' ? tb.x + tb.width - wd : an === 'middle' ? tb.x + tb.width / 2 - wd / 2 : tb.x;
      x0 = Math.min(x0, lx - 6); x1 = Math.max(x1, lx + wd + 6);
    });
    W = Math.round((x1 - x0) / sx); H = Math.round((y1 - y0) / sx);
    cl.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); cl.setAttribute('width', W); cl.setAttribute('height', H);
    cl.setAttribute('viewBox', x0 + ' ' + y0 + ' ' + (x1 - x0) + ' ' + (y1 - y0));
    var data = new XMLSerializer().serializeToString(cl);
    return new Promise(function (res, rej) {
      var img = new Image(); img.onload = function () { res({ img: img, w: W, h: H }); }; img.onerror = function () { rej(new Error('그림 변환 실패')); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data);
    });
  }
  function lightTheme(fn) { // 문서용 그림은 밝은 바탕 색으로 그린다
    var de = document.documentElement, old = de.getAttribute('data-theme');
    de.setAttribute('data-theme', 'light');
    var done = function () { if (old == null) de.removeAttribute('data-theme'); else de.setAttribute('data-theme', old); };
    return new Promise(function (r) { requestAnimationFrame(function () { r(); }); }).then(fn).then(function (x) { done(); return x; }, function (e) { done(); throw e; });
  }
  function cardPng(card) { return cardImage(card, {}).then(function (im) { saveBlob(im.blob, fileName(im.title || '그래프') + '.png'); }); }
  function cardImage(card, opt) {
    opt = opt || {};
    var svgs = Array.prototype.slice.call(card.querySelectorAll('svg')).filter(function (s) { var b = s.getBoundingClientRect(); return b.width > 80 && b.height > 40 && !s.closest('button') && !s.closest('.legend'); });
    if (!svgs.length) return Promise.reject(new Error('그래프가 없습니다'));
    var h4 = card.querySelector('h4'), sub = card.querySelector('p.sub'), srcs = Array.prototype.slice.call(card.querySelectorAll('p.src')).map(function (p) { return p.textContent; });
    var legEls = Array.prototype.slice.call(card.querySelectorAll('.legend')).filter(function (l) { var p = l.previousElementSibling; return l.offsetParent !== null && !(p && p.querySelector && !p.querySelector('svg') && (p.matches('.rx-tbl, .table-wrap') || p.querySelector('table'))); });
    var leg = [].concat.apply([], legEls.map(function (l) { return Array.prototype.slice.call(l.querySelectorAll('span')); })).map(function (sp) { var i = sp.querySelector('i'); return { c: i ? getComputedStyle(i).backgroundColor : null, t: sp.textContent.trim() }; }).filter(function (x) { return x.t; });
    var cs = getComputedStyle(document.body), ink = cs.color, bg = opt.bare ? '#ffffff' : (getComputedStyle(card).backgroundColor || '#fff'), muted = getComputedStyle(card.querySelector('p.sub') || card).color;
    var fam = cs.fontFamily;
    function capOf(svg) {
      var n = svg.closest('.chart') || svg.parentNode;
      for (var up = 0; up < 3 && n && n !== card; up++, n = n.parentNode) {
        for (var p2 = n.previousElementSibling; p2; p2 = p2.previousElementSibling) {
          if (p2.matches && p2.matches('h5, p.cmp-t, p.ec-sub-t, .ec-sub, .ec-fx-h')) return (p2.matches('.ec-fx-h') && p2.querySelector('b') ? p2.querySelector('b') : p2).textContent; // 경제지표 화면의 작은 그래프 제목도
          if (p2.querySelector && p2.querySelector('svg')) break;
        }
      }
      return '';
    }
    var caps = svgs.map(capOf);
    // 화면에서 나란히 놓인 그래프(예: 권역 지도와 시도 지도)는 그림에서도 나란히
    var rects = svgs.map(function (x) { return x.getBoundingClientRect(); }), rows = [];
    svgs.forEach(function (x, k) { var last = rows[rows.length - 1]; if (last && rects[k].top < rects[last[0]].bottom - 20 && rects[k].left > rects[last[last.length - 1]].left + rects[last[last.length - 1]].width * 0.6) last.push(k); else rows.push([k]); });
    return Promise.all(svgs.map(svgImage)).then(function (ims) {
      var GX = 16, rowW = function (r) { return r.reduce(function (t, k) { return t + ims[k].w; }, 0) + GX * (r.length - 1); };
      var rowH = function (r) { var c = r.some(function (k) { return caps[k]; }) ? 24 : 0; return c + Math.max.apply(null, r.map(function (k) { return ims[k].h; })); };
      var pad = 28, W = Math.max.apply(null, rows.map(rowW)) + pad * 2, sc = 2;
      var cv = document.createElement('canvas'), cx = cv.getContext('2d');
      function wrap(text, font, maxW) { cx.font = font; var out = [], line = ''; String(text).split(/(\s+)/).forEach(function (w) { var t = line + w; if (cx.measureText(t).width > maxW && line) { out.push(line.trim()); line = w.trimStart(); } else line = t; }); if (line.trim()) out.push(line.trim()); return out; }
      var fT = '700 19px ' + fam, fS = '400 13px ' + fam, fR = '400 11.5px ' + fam, fL = '400 12px ' + fam;
      if (opt.bare) pad = 12, W = Math.max.apply(null, rows.map(rowW)) + pad * 2;
      var tl = opt.bare ? [] : wrap(h4 ? h4.textContent : '', fT, W - pad * 2), sl = !opt.bare && sub ? wrap(sub.textContent, fS, W - pad * 2) : [];
      var srcl = []; if (!opt.bare) { srcs.forEach(function (s) { srcl = srcl.concat(wrap(s, fR, W - pad * 2)); }); srcl = srcl.concat(wrap('박종혁의 지역산업·공간정보 스마트 분석 · gbstatistics.kr', fR, W - pad * 2)); }
      cx.font = fL; var legRows = 0, lxw = pad; leg.forEach(function (l, i) { var wd = (l.c ? 18 : 0) + cx.measureText(l.t).width + 22; if (i === 0 || lxw + wd > W - pad) { legRows++; lxw = pad; } lxw += wd; });
      var legH = leg.length ? 26 * legRows : 0;
      var fC = '700 14px ' + fam;
      var H = pad + tl.length * 26 + (sl.length ? 6 + sl.length * 19 : 0) + 14 + rows.reduce(function (s, r) { return s + rowH(r) + 12; }, 0) + (legH ? legH + 6 : 0) + 8 + srcl.length * 17 + pad;
      cv.width = W * sc; cv.height = H * sc; cx.scale(sc, sc);
      cx.fillStyle = bg && bg !== 'rgba(0, 0, 0, 0)' ? bg : '#ffffff'; cx.fillRect(0, 0, W, H);
      var y = pad; cx.textBaseline = 'top';
      cx.fillStyle = ink; cx.font = fT; tl.forEach(function (t) { cx.fillText(t, pad, y); y += 26; });
      if (sl.length) { y += 6; cx.fillStyle = muted; cx.font = fS; sl.forEach(function (t) { cx.fillText(t, pad, y); y += 19; }); }
      y += 14;
      rows.forEach(function (r) {
        var hasCap = r.some(function (k) { return caps[k]; }), x0 = pad;
        r.forEach(function (k) { if (caps[k]) { cx.fillStyle = ink; cx.font = fC; cx.fillText(caps[k], x0, y); } cx.drawImage(ims[k].img, x0, y + (hasCap ? 24 : 0), ims[k].w, ims[k].h); x0 += ims[k].w + GX; });
        y += rowH(r) + 12;
      });
      if (leg.length) {
        var lx = pad;
        cx.font = fL; leg.forEach(function (l, i) { var wd = (l.c ? 18 : 0) + cx.measureText(l.t).width + 22; if (i && lx + wd > W - pad) { y += 26; lx = pad; } if (l.c) { cx.fillStyle = l.c; cx.fillRect(lx, y + 2, 12, 12); } cx.fillStyle = ink; cx.fillText(l.t, lx + (l.c ? 18 : 0), y + 1); lx += wd; });
        y += 32;
      }
      y += 8; cx.fillStyle = muted; cx.font = fR; srcl.forEach(function (t) { cx.fillText(t, pad, y); y += 17; });
      return new Promise(function (res) { cv.toBlob(function (b) { res({ blob: b, w: W, h: H, title: h4 ? h4.textContent : '', sub: sub ? sub.textContent : '', src: srcs.join(' ') }); }, 'image/png'); });
    });
  }
  function pngButton(card) {
    var top = card.querySelector(':scope > .card-top');
    if (!top) { var h = card.querySelector(':scope > h4'); if (!h) return; top = el('div', 'card-top'); card.insertBefore(top, h); top.appendChild(h); }
    if (top.querySelector('.png-btn')) return;
    var b = el('button', 'png-btn', '그림 저장'); b.type = 'button'; b.title = '제목·범례·출처가 들어간 그림(PNG)으로 저장';
    b.addEventListener('click', function () { busy(b, cardPng(card)); });
    top.appendChild(b);
  }

  /* ───── 스마트 분석: 지역 → 업종 → 기간 → 경제지표 → 보고서. 글로 적어도 되고 눌러서 골라도 된다 ───── */
  var IP_PARTS = [['size', '규모·비중·순위'], ['trend', '증감·연평균 증가율'], ['lq', '입지계수·업종 유형'], ['ss', '변이할당(증감 요인)'], ['prod', '출하액·부가가치·생산성'], ['kids', '세부 업종 구성'], ['dist', '지역 안 분포'], ['trade', '수출'], ['econ', '지역 경기·금융(한국은행)'], ['pop', '인구·지역소멸']];
  var QUICK_IND = [['0', '전체 산업'], ['C', '제조업'], ['C303', '자동차부품'], ['C261', '반도체'], ['C282', '이차전지'], ['C2621', '디스플레이'], ['C24', '1차 금속'], ['C271', '의료기기'], ['C29', '기계·장비'], ['C20', '화학'], ['C10', '식료품'], ['J', '정보통신'], ['Q', '보건·복지']];
  var SM = { regs: [], code: null, gcodes: [], gname: '', gest: true, y0: null, y1: null, parts: null, style: null, act: null };
  // 업종 고르기: 한 개면 그 업종, 코드표에서 두 개 이상 고르면 합산한 묶음 업종('@')
  function setOne(c) { SM.code = c || '0'; SM.gcodes = c && c !== '0' && c !== '@' ? [c] : []; SM.gfrom = 'one'; }
  function applyGroup() {
    var cs = grpClean(SM.gcodes || []); SM.gcodes = cs;
    if (cs.length >= 2) { grpSet(cs, SM.gname, SM.gest !== false); SM.code = '@'; } else { grpSet([], ''); SM.code = cs[0] || '0'; }
  }
  function smQuery() { return 'r:' + SM.regs.join(',') + ';k:' + (SM.code || '0') + (SM.code === '@' ? ';g:' + GRP.codes.join(',') + ';gn:' + GRP.name + (GRP.est ? '' : ';ge:0') : '') + (SM.y0 ? ';y0:' + SM.y0 : '') + (SM.y1 ? ';y1:' + SM.y1 : '') + ';p:' + IP_PARTS.filter(function (x) { return SM.parts[x[0]]; }).map(function (x) { return x[0]; }).join(','); }
  function smParse(q) {
    var o = {}; q.split(';').forEach(function (kv) { var i = kv.indexOf(':'); if (i > 0) o[kv.slice(0, i)] = kv.slice(i + 1); });
    SM.regs = (o.r || '').split(',').filter(function (id) { return BY[id]; }).slice(0, 4);
    if (o.k === '@' && o.g) { SM.gcodes = o.g.split(','); SM.gname = o.gn || ''; SM.gest = o.ge !== '0'; SM.gfrom = 'table'; applyGroup(); }
    else setOne(o.k && (o.k === '0' || KSIC[o.k] !== undefined) ? o.k : '0');
    SM.y0 = o.y0 ? +o.y0 : null; SM.y1 = o.y1 ? +o.y1 : null;
    if (o.p) { SM.parts = {}; o.p.split(',').forEach(function (k) { SM.parts[k] = true; }); }
  }
  function smLinks(box, reps) {
    var list = el('div', 'smart-list'); box.appendChild(list);
    function item(title, desc, onGo) { var a = el('button', 'smart-item'); a.type = 'button'; a.appendChild(el('b', null, title)); a.appendChild(el('span', null, desc)); a.addEventListener('click', onGo); list.appendChild(a); }
    reps.forEach(function (rp) {
      var o = rp.o, r = o.r;
      if (o.node === '@') { item(ipName(r) + ' · ' + GRP.name + ' 업종별로 나란히', '묶음을 이루는 업종의 값·연도별 추이·견줄 지역 비교(산업분류별 분석)', function () { kst.y0 = o.Y0 || null; kst.y1 = o.Y1; kst.mode = 'multi'; kst.gsel = GRP.codes.slice(); kst.gname = GRP.name; kst.gest = GRP.est; if (kDsList(r.id).indexOf(o.ds) >= 0) kst.ds = o.ds; kst.rid = r.id; KMS.seen = 0; location.hash = kHash(r.id); }); return; }
      item(ipName(r) + ' · ' + (o.node === '0' ? '전체 산업' : o.name) + ' 분석 화면', DS[o.ds].name + ' 기준 그래프·지도·추이·비교 표', function () { st.ds = o.ds; st.node = o.node; st.lvl = null; st.mm = 'lq'; st.y0 = o.Y0; st.y1 = o.Y1; go(r.id); });
      var lvN = o.node === '0' ? 1 : o.node.length === 1 ? 3 : Math.min(6, o.node.length + 1);
      item(ipName(r) + ' 산업분류별 표', (o.node === '0' ? '대분류' : kLvName(lvN) || '세세분류') + ' 단계의 모든 업종 값과 나무지도', function () { kst.y0 = o.Y0 || null; kst.y1 = o.Y1; if (kDsList(r.id).indexOf(o.ds) >= 0) kst.ds = o.ds; location.hash = 'analysis/ksic/' + r.id + '/' + (lvN || 6) + '/' + (o.node === '0' ? '' : o.node.charAt(0)); });
    });
    if (reps.length >= 2) {
      var lvl = reps.every(function (rp) { return rp.o.r.level === 2; }) ? 'sgg' : 'sido', ok = reps.filter(function (rp) { return lvl === 'sgg' ? rp.o.r.level === 2 : rp.o.r.level === 1; });
      if (ok.length >= 2) item(ok.map(function (rp) { return rp.o.r.name; }).join(' · ') + ' 비교분석', '핵심지표·업종별 입지계수·추이를 나란히', function () { st.node = reps[0].o.node; st.cmp = null; location.hash = 'analysis/vs-' + lvl + '/' + ok.map(function (rp) { return rp.o.r.id; }).join(','); });
    }
    item('입지계수 해설', '뜻·계산식·17개 시도 그림', function () { location.hash = 'indicators/lq'; });
    item('변이할당분석 해설', '국가성장·산업구조·지역할당효과의 뜻과 계산식', function () { location.hash = 'indicators/shift'; });
  }
  // 스마트 분석 보고서에 덧붙이는 장: 지역 경기·금융(한국은행), 인구·지역소멸 — 화면의 '그래프 읽기'와 같은 계산
  function popBrief(r) {
    return pLoad().then(function () {
      var o = PP.r[r.id], N = PP.r['00']; if (!o) return null;
      var L = [], Y = PP.meta.years || [], last = o.pop[o.pop.length - 1], nm = r.level === 0 ? '전국' : fullName(r);
      L.push(Y[Y.length - 1] + '년 말 주민등록인구 ' + pv(last, 0, '명') + ', 5년 ' + psg(o.g5) + '%·10년 ' + psg(o.g10) + '%');
      if (o.idx != null) L.push('지방소멸위험지수 ' + fmt(o.idx, 2) + '(' + pGrade(o) + '), 20~39세 여성 ' + pv(o.f2039, 0, '명') + ' ÷ 65세 이상 ' + pv(o.p65, 0, '명'));
      if (o.old != null && r.id !== '00') { var go = Math.round((Math.round(o.old * 10) - Math.round(N.old * 10))) / 10; L.push('고령인구 비율 ' + pv(o.old, 1, '%') + '(전국 ' + pv(N.old, 1, '%') + '보다 ' + (go === 0 ? '같음' : fmt(Math.abs(go), 1) + '%p ' + (go > 0 ? '높음' : '낮음')) + ')'); }
      var t2 = []; if (o.tfr != null) t2.push('합계출산율 ' + pv(o.tfr, 3, '명')); if (o.youth != null && r.id !== '00') t2.push('청년 순이동률 ' + psg(o.youth) + '%'); if (o.mfgG != null) t2.push('제조업 종사자 2020→2024년 ' + psg(o.mfgG) + '%');
      if (t2.length) L.push(t2.join(', '));
      if (o.des || o.crisis) L.push('정부 지정: ' + [o.des ? pDes(o) : null].concat((o.crisis || []).map(function (x) { return x[1]; })).filter(Boolean).join(', '));
      return { h: nm + ' 인구·지역소멸', lines: L, src: [PP.meta.src.pop, PP.meta.src.birth, PP.meta.src.kosis_idx].filter(Boolean).join(', ') + ' · 지방소멸위험지수 = 20~39세 여성 인구 ÷ 65세 이상 인구' };
    }).catch(function () { return null; });
  }
  function econBrief(r) {
    if (!window.GBE || !GBE.brief || isGroup(r)) return Promise.resolve(null);
    var reg = r.level === 0 ? '전국' : r.level === 1 ? r.short : BY[r.parent] && BY[r.parent].short;
    if (!reg) return Promise.resolve(null);
    return GBE.brief(reg).then(function (b) {
      if (!b || !b.lines.length) return null;
      if (r.level === 1) b.h = b.h.replace(/^\S+/, r.name);
      if (r.level === 2) { b.h = b.h.replace(/^\S+/, BY[r.parent].name) + ' — ' + r.name + ' 소속 시도 기준'; b.lines.unshift('한국은행 지역 통계는 시도 단위로만 공표되어 ' + BY[r.parent].name + '의 값을 씀'); }
      return b;
    }).catch(function () { return null; });
  }
  function smExtras(reps, parts) {
    return Promise.all(reps.map(function (rp) {
      var r = rp.o.r;
      return Promise.all([parts.econ ? econBrief(r) : null, parts.pop ? popBrief(r) : null]).then(function (a) { rp.extra = a.filter(Boolean); });
    }));
  }
  function smBlocks(reps, style) {
    var o0 = reps[0].o, names = reps.map(function (rp) { return ipName(rp.o.r); }), I = o0.node === '0' ? '전체 산업' : o0.name;
    var d = new Date(), today = d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
    var B = [{ t: 'title', text: names.join('·') + ' ' + I + ' 통계 분석(' + per(o0) + ')' }, { t: 'r', text: '작성 ' + today + ' · 박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr) · 공표 통계를 정해진 계산식으로 정리' }];
    if (reps.length >= 2) {
      B.push({ t: 'h', text: '비교 요약' });
      B.push({ t: 'table', head: ['지역', '종사자(명)', '기준 지역 대비(%)', '입지계수', '연평균 증가율(%)', '지역할당효과(명)'], widths: [3, 2, 2, 1.5, 2, 2],
        rows: reps.map(function (rp) { var o = rp.o; return [ipName(o.r) + (o.node !== o0.node ? '(' + o.name + ')' : ''), o.e1 == null ? '비공개' : fmt(o.e1), o.natSh == null ? '–' : fmt(o.natSh, 1), o.lq1 == null ? '–' : fmt(o.lq1, 2), o.cg == null ? '–' : sgr(o.cg), o.ssi ? (o.ssi.rs ? signed(o.ssi.rs) : '0') : '–']; }) });
    }
    var RN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ'];
    reps.forEach(function (rp, ri) {
      if (reps.length >= 2) B.push({ t: 'h', text: RN[ri] + '. ' + rp.title });
      rp.warn.forEach(function (w) { B.push({ t: 'r', text: '※ ' + w }); });
      rp.secs.forEach(function (s, i) {
        B.push({ t: 'h', text: style === 'g' ? '□ ' + s.h : (i + 1) + '. ' + s.h });
        if (style === 'g') s.list.forEach(function (it) {
          if (it.g.indexOf('- ') === 0) B.push({ t: 's', text: it.g }); else B.push({ t: 'b', text: '○ ' + it.g });
          it.sub.forEach(function (x) { B.push({ t: 's', text: '- ' + x[0] }); });
        });
        else B.push({ t: 'p', text: s.list.map(function (it) { return [it.p].concat(it.sub.map(function (x) { return x[1]; })).join(' '); }).join(' ') });
        var fg = rp.figs && rp.figs[s.key];
        if (fg) B.push({ t: 'fig', card: fg.card, title: fg.title, src: fg.src, note: fg.note });
      });
      (rp.extra || []).forEach(function (x, k) {
        B.push({ t: 'h', text: style === 'g' ? '□ ' + x.h : (rp.secs.length + k + 1) + '. ' + x.h });
        x.lines.forEach(function (t) { B.push({ t: 'b', text: '○ ' + t }); });
        B.push({ t: 'r', text: '자료: ' + x.src });
      });
      if (rp.ev.length) { B.push({ t: 'table', caption: '〈표〉 ' + ipName(rp.o.r) + ' — 문장에 쓴 수치와 계산식', head: ['항목', '값', '계산식·자료'], widths: [3, 2.2, 5], rows: rp.ev }); }
      B.push({ t: 'r', text: '자료: ' + rp.src.join('; ') });
    });
    B.push({ t: 'r', text: reps[0].basis });
    return B;
  }
  /* ───── 보고서 2판: 표지(분석 조건) · 요약(한 문장 결론 + [표 1] 핵심 지표) · 번호 붙은 장 · [표 n]·[그림 n]·단위·주·자료 · 부록(근거·계산식·자료·검증) ───── */
  var REPV = (function () { try { return localStorage.getItem('gb-repv') === '1' ? 1 : 2; } catch (e) { return 2; } })();
  var DS_TBL = { est: '국가통계포털 DT_1K52F01', mmc: '국가통계포털 DT_1FS1101', moel: '국가통계포털 DT_118N_SAUPM78', gbs: '경상북도 DT_H10005' };
  var CHK = null; // 자동 검증 결과(자료 출처 화면과 같은 파일)
  function chkLoad() {
    if (!CHK) CHK = Promise.all(['combo', 'raw_check', 'readings'].map(function (f) { return fetch('data/check/' + f + '.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }))
      .then(function (a) { return { combo: a[0], raw: a[1], read: a[2] }; });
    return CHK;
  }
  function chkLines(c, only) {
    if (only && c) { var c2 = {}; only.forEach(function (k) { c2[k] = c[k]; }); c = c2; }
    var L = [], t = function (x) { var m = String(x || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}))?/); return m ? m[1] + '. ' + (+m[2]) + '. ' + (+m[3]) + '.' + (m[4] ? ' ' + m[4] : '') : String(x || ''); };
    if (c && c.combo) L.push('조합 계산 검증(' + t(c.combo.checked_at) + '): 지역·업종 묶음·기간·통계를 조합한 ' + fmt(c.combo.computed || c.combo.combos) + '건과 비교 지역 ' + fmt(c.combo.cmp) + '건을 별도 프로그램으로 다시 계산해 대조한 결과 불일치 ' + fmt((c.combo.fail || 0) + (c.combo.cmp_fail || 0)) + '건');
    if (c && c.raw) L.push('원자료 전수 대조(' + t(c.raw.checked_at) + '): 국가통계포털 등에서 내려받은 원자료와 사이트 지역 자료 ' + fmt(c.raw.cells) + '개 값을 대조한 결과 값 불일치 ' + fmt(c.raw.mismatch) + '건, 비공개 처리 불일치 ' + fmt(c.raw.null_mismatch) + '건');
    if (c && c.read) L.push('해설 문장 검증(' + t(c.read.checked_at) + '): 사이트 해설 ' + fmt(c.read.sentences) + '문장 중 수치를 포함한 ' + fmt(c.read.verified) + '문장을 원자료로 다시 계산해 대조한 결과 오류 ' + fmt((c.read.fail || []).length) + '건');
    return L;
  }
  // 보고서를 만들 때마다 핵심 수치를 다른 계산 경로(여러 업종 계산 엔진)로 다시 계산해 대조한다
  function repCross(rp) {
    var o = rp.o; if (!o || (o.node === '0' && !o.grp) || o.e1 == null) return Promise.resolve(null);
    var q = { rid: o.r.id, ds: o.ds, codes: (o.grp || [o.node]).map(kcode), y0: o.Y0, y1: o.Y1, est: SM.gest !== false };
    return calcApi(q).then(function (A) {
      if (!A || !A.ok) return null;
      var R = function (x, d) { return x == null ? null : Math.round(x * Math.pow(10, d)); }, rows = [], bad = [];
      [['종사자', o.e1, A.e1, 0, 0], ['사업체', o.n1, A.n1, 0, 0], [o.refName + ' 대비 비중', o.natSh, A.nsh, 1, 0], ['입지계수', o.lq1, A.lq, 2, 0], ['연평균 증가율', o.cg, A.cg, 1, 0], [o.refName + ' 연평균 증가율', o.ncg, A.ncg, 1, 0], ['지역할당효과', o.ssi ? o.ssi.rs : null, A.rs, 0, 1]].forEach(function (x) {
        if (x[1] == null || x[2] == null) return;
        rows.push(x[0]); if (Math.abs(R(x[1], x[3]) - R(x[2], x[3])) > x[4]) bad.push(x[0]);
      });
      return { n: rows.length, items: rows, bad: bad };
    }, function () { return null; });
  }
  // 표 제목(tcap)에 [표 n] 번호를 차례로 붙인다(이미 번호가 있으면 그대로)
  function numTbl(B) { var n = 0; B.forEach(function (b) { if (b.t === 'tcap' && !/^\[표 \d+\]/.test(b.text)) b.text = '[표 ' + (++n) + '] ' + b.text; }); return B; }
  function verifyBlocks(B, head, cross, chk, only) {
    var L = chkLines(chk, only); if (!cross && !L.length) return;
    B.push({ t: 'h', lv: 1, text: head });
    if (cross) B.push({ t: 'b', text: '○ 작성 시점 재계산 대조: 이 보고서의 핵심 수치 ' + cross.n + '개(' + cross.items.join(', ') + ')를 다른 계산 기능(여러 업종 합산 계산)으로 다시 계산해 대조한 결과 ' + (cross.bad.length ? '불일치 ' + cross.bad.length + '건(' + cross.bad.join(', ') + '), 원자료 확인 필요' : '모두 일치') });
    L.forEach(function (t) { B.push({ t: 'b', text: '○ ' + t }); });
    B.push({ t: 'fn', text: '※ ' + (only ? '해설 문장 검증은' : '조합 계산·원자료·해설 문장 검증은') + ' 매일 자동으로 실행하며, 결과는 사이트 ‘자료 출처’ 화면에 공개' });
    B.push({ t: 'fs', text: '※ 이 자료는 공표 통계를 정리한 것으로, 정책 판단 시에는 현장 조사와 전문가 검토를 병행할 필요가 있음' });
  }
  function repVerify(reps) { return Promise.all([chkLoad(), Promise.all(reps.map(repCross))]).then(function (a) { return { chk: a[0], cross: a[1] }; }); }
  function lqWord(L) { return L >= 1.25 ? '특화' : L >= 1.05 ? '다소 높음' : L >= 0.95 ? '평균과 비슷' : L >= 0.8 ? '다소 낮음' : '크게 낮음'; }
  // 한 문장 결론: 규모·특화도·성장성(본문 ‘업종 유형’과 같은 기준: 입지계수 1.00·성장격차 0%p)
  function o0all(o) { return o.node === '0' && !o.grp; }
  function indT(I) { return /업$/.test(I) ? I : I + ' 산업'; } // '제조업' → '제조업', '첨단 모빌리티 부품' → '첨단 모빌리티 부품 산업'
  function gpOf(o) { // 작은 규모(종사자 IP_SMALL명 미만)는 본문처럼 증가율을 견주지 않는다
    var small = o.e1 != null && o.e0 != null ? Math.min(o.e0, o.e1) < IP_SMALL : o.e1 != null && o.e1 < IP_SMALL;
    if (o.cg == null || o.ncg == null || o.isRef || small) return null; var p = pair(o.cg, o.ncg, 1); p.A = sgn(p.a, p.k) + '%'; p.B = sgn(p.b, p.k) + '%'; p.G = (p.cmp > 0 ? '+' : p.cmp < 0 ? '−' : '') + fmt(Math.abs(p.gap), p.gk) + '%p'; return p; }
  function repLead(rp, prose) {
    var all = o0all(rp.o), o = rp.o, R = ipName(o.r), I = all ? '' : o.name, RI = all ? R : R + ' ' + I, ref = o.refName, L = o.isRef || all ? null : o.lq1, E = function (g, p) { return prose ? p : g; };
    if (o.e1 == null) return jo(RI, '은', '는') + ' ' + o.Y1 + '년 종사자 수가 비공개여서 규모와 특화도를 판단할 수 없' + E('음', '다.');
    var s = jo(RI, '은', '는') + ' ' + o.Y1 + '년 종사자 ' + fmt(o.e1) + '명' + (o.natSh != null && !o.isRef ? '(' + ref + '의 ' + fmt(o.natSh, 1) + '%)' : '');
    var Ls = L == null ? null : shown(L, 2), hi = Ls != null && Ls >= 1.05, mid = Ls != null && Ls >= 0.95 && Ls < 1.05;
    var lq = Ls == null ? '' : '입지계수 ' + (Ls >= 1.25 ? fmt(L, 2) + '의 특화 업종' : euro(fmt(L, 2)) + (hi ? ' 집적도가 다소 높은 업종' : mid ? ' 집적도가 전국 평균 수준인 업종' : Ls >= 0.8 ? ' 집적도가 다소 낮은 업종' : ' 집적도가 낮은 업종'));
    var gp = gpOf(o), g = !!gp;
    var gt = per(o) + ' 연평균 종사자 증가율(' + (g ? gp.A : sgr(o.cg) + '%') + ')', vs = g ? ref + '(' + gp.B + ')' : '';
    if (!lq) {
      if (o.cg == null) return s + E('임', '이다.');
      if (!g) return s + '이며, ' + per(o) + ' 연평균 종사자 증가율은 ' + sgr(o.cg) + '%' + E('임', '이다.');
      return s + '이며, ' + gt + (!gp.cmp ? '은 ' + vs + jo(ref, '과', '와').slice(ref.length) + ' 같은 수준' + E('임', '이다.') : '이 ' + vs + '보다 ' + fmt(Math.abs(gp.gap), gp.gk) + '%p ' + (gp.cmp > 0 ? E('높음', '높다.') : E('낮음', '낮다.')));
    }
    s += '으로 ' + lq;
    if (!g) return s + E('임', '이다.');
    var up = gp.cmp > 0;
    if (!gp.cmp) return s + '이며, ' + gt + '은 ' + vs + jo(ref, '과', '와').slice(ref.length) + ' 같은 수준' + E('임', '이다.');
    if (hi) return s + (up ? '이며, ' + gt + '도 ' + vs + '보다 높아 강점이 유지되고 있' + E('음', '다.') : '이나, ' + gt + '이 ' + vs + '보다 낮아 경쟁력 점검이 필요' + E('함', '하다.'));
    if (mid) return s + '이며, ' + gt + '이 ' + vs + '보다 ' + (up ? '높아 집적 확대 여부를 지켜볼 필요가 있' + E('음', '다.') : '낮' + E('음', '다.'));
    return s + (up ? '이나, ' + gt + '이 ' + vs + '보다 높아 성장 잠재력 검토가 필요' + E('함', '하다.') : '이며, ' + gt + '도 ' + vs + '보다 낮아 육성 여부를 신중히 판단할 필요가 있' + E('음', '다.'));
  }
  function repKpi(rp) {
    var o = rp.o, ref = o.refName, rows = [], ev = function (k) { var r = rp.ev.filter(function (x) { return x[0] === k; })[0]; return r ? r[1] : null; };
    if (o.e1 != null) rows.push(['종사자(' + o.Y1 + '년)', fmt(o.e1) + '명', o.natSh != null && !o.isRef ? ref + '의 ' + fmt(o.natSh, 1) + '%' : '–', rankTxt(o.rank, 'e') || '–']);
    if (o.n1 != null) rows.push(['사업체(' + o.Y1 + '년)', fmt(o.n1) + '개', o.e1 ? '사업체당 종사자 ' + fmt(o.e1 / o.n1, 1) + '명' : '–', '–']);
    if (o.lq1 != null && !o.isRef) rows.push(['입지계수(' + o.Y1 + '년)', fmt(o.lq1, 2), '1.00(' + ref + ' 평균)', lqWord(shown(o.lq1, 2)) + (rankTxt(o.rank, 's') ? ', ' + rankTxt(o.rank, 's') : '')]);
    var gp = gpOf(o);
    if (o.cg != null) rows.push(['연평균 증가율(' + per(o) + ')', gp ? gp.A : sgr(o.cg) + '%', gp ? ref + ' ' + gp.B : '–', gp ? '격차 ' + gp.G : '–']);
    if (o.e0 != null && o.e1 != null && o.Y1 > o.Y0) rows.push(['종사자 증감(' + per(o) + ')', (o.e1 - o.e0 ? signed(o.e1 - o.e0) : '0') + '명', o.Y0 + '년 ' + fmt(o.e0) + '명', o.e0 ? '증감률 ' + sgr((o.e1 - o.e0) / o.e0 * 100) + '%' : '–']);
    if (o.ssi && o.ssi.rs != null && !o.isRef) rows.push(['지역할당효과(' + per(o) + ')', (o.ssi.rs ? signed(o.ssi.rs) : '0') + '명', ref + ' 같은 업종 증가율 기준', o.ssi.rs < 0 ? ref + ' 같은 업종 흐름보다 부진' : o.ssi.rs > 0 ? ref + ' 같은 업종 흐름보다 양호' : ref + ' 같은 업종 흐름과 같음']);
    var q = ev('업종 유형'); if (q) rows.push(['업종 유형', q, '입지계수 1.00, 성장격차 0%p 기준', '–']);
    return rows;
  }
  function srcTbl(t) {
    var id = t.indexOf('「전국사업체조사」') >= 0 ? DS_TBL.est : t.indexOf('「광업·제조업조사」') >= 0 ? DS_TBL.mmc : t.indexOf('「사업체노동실태현황」') >= 0 ? DS_TBL.moel : t.indexOf('「경상북도 사업체조사」') >= 0 ? DS_TBL.gbs : '';
    return !id ? t : /\)$/.test(t) ? t.slice(0, -1) + ', ' + id + ')' : t + '(' + id + ')';
  }
  function repCover(reps, title, where) {
    var o = reps[0].o, d = new Date(), today = d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
    var rows = [['분석 지역', reps.map(function (rp) { return ipName(rp.o.r); }).join(', ') + '(기준 지역: ' + o.refName + ')']];
    rows.push(['업종', o.grp ? o.name + '(한국표준산업분류 ' + o.grp.length + '개 업종 합계: ' + o.grp.map(kcode).join(', ') + ')' : o.node === '0' ? '전체 산업' : o.name + '(한국표준산업분류 ' + kcode(o.node) + ')']);
    rows.push(['분석 기간', per(o) + (o.Y1 > o.Y0 ? '(증감과 연평균 증가율은 ' + o.Y0 + '년 대비 ' + o.Y1 + '년)' : '')]);
    rows.push(['통계', DS_SRC[o.ds] + '(' + DS_TBL[o.ds] + '), 종사자 수·사업체 수']);
    var proc = [];
    var yr = function (a) { return a.length > 2 && a[a.length - 1] - a[0] === a.length - 1 ? a[0] + '~' + a[a.length - 1] + '년' : a.join('·') + '년'; };
    reps.forEach(function (rp) { var x = rp.o, R = reps.length > 1 ? ipName(x.r) + ' ' : ''; if (x.gmiss1 && x.gmiss1.length) proc.push(R + '비공개 업종 ' + x.gmiss1.length + '개는 합계에서 제외'); if (x.gest) proc.push(R + yr(x.gest.years) + ' 일부 업종 값은 상위 업종 종사자에 구성비를 곱해 추정'); });
    rows.push(['자료 처리', proc.length ? proc.join('; ') + '(요약 쪽 ※ 참조)' : '공표값을 그대로 사용(추정·제외 없음)']);
    rows.push(['작성', '박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr), ' + today]);
    return { t: 'cover', title: title, sub: per(o) + ' ' + DS[o.ds].name + ' 기준', rows: rows,
      foot: ['※ 공표 통계를 정해진 계산식으로 정리한 자료이며, 수치의 근거·계산식·검증 결과는 ' + (where || '부록') + '에 수록'] };
  }
  function smBlocks2(reps, style, vf) {
    var o0 = reps[0].o, names = reps.map(function (rp) { return ipName(rp.o.r); }), I = o0.node === '0' && !o0.grp ? '전체 산업' : o0.name, tn = 0, prose = style !== 'g';
    var B = [repCover(reps, names.join('·') + ' ' + indT(I) + ' 분석')];
    var tbl = function (cap, unit, t, notes) { B.push({ t: 'tcap', text: '[표 ' + (++tn) + '] ' + cap }); if (unit) B.push({ t: 'unit', text: '(단위: ' + unit + ')' }); B.push(t); (notes || []).forEach(function (x, i, a) { B.push({ t: i === a.length - 1 ? 'fs' : 'fn', text: x }); }); };
    var bullets = function (s) {
      if (!prose) s.list.forEach(function (it) { if (it.g.indexOf('- ') === 0) B.push({ t: 's', text: it.g }); else B.push({ t: 'b', text: '○ ' + it.g }); it.sub.forEach(function (x) { B.push({ t: 's', text: '- ' + x[0] }); }); });
      else B.push({ t: 'p', text: s.list.map(function (it) { return [it.p].concat(it.sub.map(function (x) { return x[1]; })).join(' '); }).join(' ') });
    };
    // 요약
    B.push({ t: 'h', lv: 1, text: '요약' });
    B.push({ t: 'box', text: reps.map(function (rp) { return (prose ? '' : '⇒ ') + repLead(rp, prose); }).join('\n') });
    var srcAll = []; reps.forEach(function (rp) { rp.src.forEach(function (x) { if (srcAll.indexOf(x) < 0) srcAll.push(x); }); });
    var notes = []; reps.forEach(function (rp) { rp.warn.forEach(function (w) { notes.push('※ ' + (reps.length > 1 ? ipName(rp.o.r) + ': ' : '') + w.replace(/[.\s]+$/, '')); }); });
    if (reps.length === 1) tbl('핵심 지표', '명, 개, %', { t: 'table', head: ['지표', '값', '비교 기준', '평가'], widths: [3.1, 1.8, 2.7, 3.0], rows: repKpi(reps[0]) }, notes.concat(['자료: ' + srcAll.map(srcTbl).join('; ')]));
    else tbl('지역별 핵심 지표', '명, %', { t: 'table', head: ['지역', '종사자', o0.refName + ' 대비 비중', '입지계수', '연평균 증가율', '지역할당효과'], widths: [3, 2, 2, 1.5, 2, 2],
      rows: reps.map(function (rp) { var o = rp.o; return [ipName(o.r) + (o.node !== o0.node ? '(' + o.name + ')' : ''), o.e1 == null ? '비공개' : fmt(o.e1), o.natSh == null ? '–' : fmt(o.natSh, 1), o.lq1 == null ? '–' : fmt(o.lq1, 2), o.cg == null ? '–' : sgr(o.cg), o.ssi ? (o.ssi.rs ? signed(o.ssi.rs) : '0') : '–']; }) }, notes.concat(['자료: ' + srcAll.map(srcTbl).join('; ')]));
    reps.forEach(function (rp) {
      var im = rp.secs.filter(function (s) { return s.key === 'impl'; })[0], RN = reps.length > 1 ? ipName(rp.o.r) + ' ' : '';
      if (im && im.list.length) { B.push({ t: 'h', text: '□ ' + RN + im.h }); bullets(im); }
    });
    // 본문: 장 번호(한 지역이면 1. 2. …, 여러 지역이면 Ⅰ. Ⅱ. … 아래 1. 2. …)
    var RN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ'], ch = 0;
    reps.forEach(function (rp, ri) {
      if (reps.length >= 2) B.push({ t: 'h', lv: 1, text: RN[ri] + '. ' + rp.title });
      var k = 0, body = rp.secs.filter(function (s) { return s.key !== 'sum' && s.key !== 'impl'; });
      body.forEach(function (s) {
        B.push(reps.length >= 2 ? { t: 'h', text: (++k) + '. ' + s.h } : { t: 'h', lv: 1, text: (++ch) + '. ' + s.h });
        bullets(s);
        var fg = rp.figs && rp.figs[s.key]; if (fg) B.push({ t: 'fig', card: fg.card, title: fg.title, src: fg.src, note: fg.note });
      });
      (rp.extra || []).forEach(function (x) {
        B.push(reps.length >= 2 ? { t: 'h', text: (++k) + '. ' + x.h } : { t: 'h', lv: 1, text: (++ch) + '. ' + x.h });
        x.lines.forEach(function (t) { B.push({ t: 'b', text: '○ ' + t }); });
        B.push({ t: 'fs', text: '자료: ' + srcTbl(x.src) });
      });
    });
    // 부록
    B.push({ t: 'h', lv: 1, text: '부록' });
    B.push({ t: 'h', text: '1. 본문 수치의 근거와 계산식' });
    reps.forEach(function (rp) { if (rp.ev.length) tbl('본문 수치의 근거(' + ipName(rp.o.r) + ')', '', { t: 'table', head: ['항목', '값', '계산식·자료'], widths: [3, 2.2, 5], rows: rp.ev }, ['자료: ' + rp.src.map(srcTbl).join('; ')]); });
    B.push({ t: 'h', text: '2. 계산 방법' });
    [['입지계수', '(지역의 업종 종사자 ÷ 지역 전체 종사자) ÷ (' + o0.refName + '의 업종 종사자 ÷ ' + o0.refName + ' 전체 종사자), 1.00보다 크면 해당 업종 비중이 ' + o0.refName + '보다 높음'],
      ['연평균 증가율', '(끝 해 종사자 ÷ 시작 해 종사자)^(1 ÷ 햇수) − 1'],
      ['변이할당분석', '실제 증감 = 국가성장효과 + 산업구조효과 + 지역할당효과. 국가성장효과 = 시작 해 종사자 × ' + o0.refName + ' 전 산업 증가율, 산업구조효과 = 시작 해 종사자 × (' + o0.refName + ' 같은 업종 증가율 − ' + o0.refName + ' 전 산업 증가율), 지역할당효과 = 시작 해 종사자 × (지역 업종 증가율 − ' + o0.refName + ' 같은 업종 증가율)'],
      ['묶음 업종', '선택한 업종의 값을 합산하며, 상위 업종과 그 하위 업종을 함께 선택한 경우 하위 업종은 중복 합산하지 않음']].forEach(function (x) { B.push({ t: 'b', text: '○ ' + x[0] + ': ' + x[1] }); });
    B.push({ t: 'fs', text: reps[0].basis });
    B.push({ t: 'h', text: '3. 수치 검증' });
    (vf && vf.cross || []).forEach(function (c, i) {
      if (!c) return; var R = ipName(reps[i].o.r);
      B.push({ t: 'b', text: '○ 작성 시점 재계산 대조' + (reps.length > 1 ? '(' + R + ')' : '') + ': 이 보고서의 핵심 수치 ' + c.n + '개(' + c.items.join(', ') + ')를 다른 계산 기능(여러 업종 합산 계산)으로 다시 계산해 대조한 결과 ' + (c.bad.length ? '불일치 ' + c.bad.length + '건(' + c.bad.join(', ') + '), 원자료 확인 필요' : '모두 일치') });
    });
    chkLines(vf && vf.chk).forEach(function (t) { B.push({ t: 'b', text: '○ ' + t }); });
    B.push({ t: 'fn', text: '※ 조합 계산·원자료·해설 문장 검증은 매일 자동으로 실행하며, 결과는 사이트 ‘자료 출처’ 화면에 공개' });
    B.push({ t: 'fs', text: '※ 이 자료는 공표 통계를 정리한 것으로, 정책 판단 시에는 현장 조사와 전문가 검토를 병행할 필요가 있음' });
    return B;
  }
  /* ───── 의사결정자용 요약(A4, 인쇄 → PDF): 1쪽 한 문장 결론·핵심 숫자 4개·판단 그림·점검 신호, 2쪽 근거 표·추이·계산 방법·자료·검증 ───── */
  function hx(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function svgN(o) { return (o.peers || []).filter(function (x) { return x.lq != null && BY[x.id]; }).length; }
  function svgLqBars(o) {
    var rows = (o.peers || []).filter(function (x) { return x.lq != null && BY[x.id]; }).map(function (x) { return { id: x.id, n: BY[x.id].short || BY[x.id].name, v: x.lq, me: x.id === o.r.id }; }).sort(function (a, b) { return b.v - a.v; });
    if (rows.length < 3) return '';
    if (rows.length > 24) { var me = rows.filter(function (x) { return x.me; }); rows = rows.slice(0, 23); if (me.length && rows.indexOf(me[0]) < 0) rows.push(me[0]); }
    var W = 340, L = 64, R = 36, gap = 5, bh = Math.max(9, Math.min(17, Math.round(150 / rows.length - gap))), top = 4, H = top + rows.length * (bh + gap) + 22, mx = Math.max(1.25, rows[0].v) * 1.06, X = function (v) { return L + (W - L - R) * v / mx; };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="입지계수 비교" style="font-family:inherit">';
    [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5].filter(function (t) { return t <= mx; }).forEach(function (t) { s += '<line x1="' + X(t) + '" x2="' + X(t) + '" y1="' + top + '" y2="' + (H - 18) + '" stroke="' + (t === 1 ? '#5b6472' : '#e3e7ed') + '" stroke-width="1"' + (t === 1 ? ' stroke-dasharray="3 3"' : '') + '/><text x="' + X(t) + '" y="' + (H - 5) + '" font-size="10" text-anchor="middle" fill="#5b6472">' + t.toFixed(t % 1 ? 1 : 0) + '</text>'; });
    rows.forEach(function (r, i) {
      var y = top + i * (bh + gap), w = Math.max(1, X(r.v) - L);
      s += '<text x="' + (L - 5) + '" y="' + (y + bh - 2) + '" font-size="10" text-anchor="end" fill="#1a1f2b"' + (r.me ? ' font-weight="700"' : '') + '>' + hx(r.n.length > 6 ? r.n.slice(0, 6) + '…' : r.n) + '</text>';
      s += '<rect x="' + L + '" y="' + y + '" width="' + w + '" height="' + bh + '" rx="2" fill="' + (r.me ? '#1F3864' : '#c5ccd6') + '"/>';
      s += '<text x="' + (L + w + 3) + '" y="' + (y + bh - 2) + '" font-size="9.5" fill="' + (r.me ? '#1F3864' : '#5b6472') + '"' + (r.me ? ' font-weight="700"' : '') + '>' + fmt(r.v, 2) + '</text>';
    });
    return s + '</svg>';
  }
  function svgTrend(o) {
    var se = o.ser; if (!se || se.ys.length < 2 || se.a[0] == null || !se.a[0]) return '';
    var ix = function (arr) { var b = arr[0]; return arr.map(function (x) { return x == null || !b ? null : x / b * 100; }); }, A = ix(se.a), N = se.n && se.n[0] ? ix(se.n) : null;
    var all = A.concat(N || []).filter(function (x) { return x != null; }), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = Math.max(2, (hi - lo) * 0.15); lo = Math.floor((lo - pad) / 5) * 5; hi = Math.ceil((hi + pad) / 5) * 5;
    var W = 340, H = 190, L = 30, Rm = 72, T = 10, B = 24, X = function (i) { return L + (W - L - Rm) * i / (se.ys.length - 1); }, Y = function (v) { return T + (H - T - B) * (hi - v) / (hi - lo); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="종사자 추이 지수" style="font-family:inherit">', st = (hi - lo) / 4;
    for (var g = 0; g <= 4; g++) { var v = lo + st * g; s += '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="#e3e7ed"/><text x="' + (L - 6) + '" y="' + (Y(v) + 3.5) + '" font-size="10" text-anchor="end" fill="#5b6472">' + fmt(v, st % 1 ? 1 : 0) + '</text>'; }
    se.ys.forEach(function (y, i) { if (se.ys.length <= 6 || i % 2 === 0 || i === se.ys.length - 1) s += '<text x="' + X(i) + '" y="' + (H - 7) + '" font-size="9.5" text-anchor="middle" fill="#5b6472">' + y + '</text>'; });
    var line = function (arr, col, w, name) {
      var d = '', last = null; arr.forEach(function (v, i) { if (v == null) return; d += (d ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); last = i; });
      var out = '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + w + '"/>';
      arr.forEach(function (v, i) { if (v != null) out += '<circle cx="' + X(i) + '" cy="' + Y(v) + '" r="3.2" fill="' + col + '" stroke="#fff" stroke-width="1.5"/>'; });
      return { s: out, y: last == null ? null : Y(arr[last]), t: name + ' ' + fmt(arr[last], 1) };
    };
    var a = line(A, '#1F3864', 2.4, o.r.short || ipName(o.r)), n = N ? line(N, '#8a94a3', 2, o.refName) : null;
    s += (n ? n.s : '') + a.s;
    var ya = a.y, yn = n ? n.y : null; if (n && Math.abs(ya - yn) < 13) { if (ya <= yn) { ya -= 7; yn += 7; } else { ya += 7; yn -= 7; } }
    s += '<text x="' + (W - Rm + 7) + '" y="' + (ya + 4) + '" font-size="10" font-weight="700" fill="#1F3864">' + hx(a.t) + '</text>';
    if (n) s += '<text x="' + (W - Rm + 7) + '" y="' + (yn + 4) + '" font-size="10" fill="#5b6472">' + hx(n.t) + '</text>';
    return s + '</svg>';
  }
  function briefDoc(reps, style, vf) {
    var rp = reps[0], o = rp.o, I = o.node === '0' && !o.grp ? '전체 산업' : o.name, d = new Date(), today = d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
    var title = reps.map(function (x) { return ipName(x.o.r); }).join('·') + ' ' + indT(I), ref = o.refName;
    var cond = per(o) + ' · ' + DS_SRC[o.ds] + '(' + DS_TBL[o.ds] + ')' + (o.grp ? ' · 한국표준산업분류 ' + o.grp.length + '개 업종 합계' : o.node !== '0' ? ' · ' + kcode(o.node) : '') + ' · 기준 지역 ' + ref;
    var srcAll = []; reps.forEach(function (x) { x.src.forEach(function (t) { if (srcAll.indexOf(t) < 0) srcAll.push(t); }); });
    var h = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + hx(title) + '(의사결정자용 요약)</title><style>' +
      '@page{size:A4;margin:13mm 15mm 12mm}*{box-sizing:border-box}body{margin:0;font-family:"Malgun Gothic","맑은 고딕","Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR",sans-serif;color:#1a1f2b;font-size:9.6pt;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#fff}' +
      '.bar{position:sticky;top:0;background:#1F3864;color:#fff;padding:10px 16px;font-size:13px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}.bar button{font:inherit;padding:5px 14px;border:0;border-radius:4px;background:#fff;color:#1F3864;font-weight:700;cursor:pointer}@media print{.bar{display:none}}' +
      '.pg{width:179mm;margin:0 auto;page-break-after:always;padding-top:1mm;min-height:270mm;display:flex;flex-direction:column}.pg:last-child{page-break-after:auto}@media screen{.pg{margin:8mm auto;padding:13mm 15mm;width:210mm;min-height:297mm;box-shadow:0 1px 6px rgba(0,0,0,.18)}body{background:#e9ecf1}}' +
      '.hd{display:flex;justify-content:space-between;font-size:8pt;color:#5b6472;border-bottom:1px solid #d9dee6;padding-bottom:1.6mm}' +
      'h1{font-size:19pt;margin:5mm 0 1.2mm;color:#1F3864;letter-spacing:-.02em;line-height:1.25}.cond{font-size:8.6pt;color:#5b6472;margin:0 0 4mm}' +
      '.lead{background:#eef2f7;padding:3.6mm 4.6mm;font-size:12pt;font-weight:700;color:#1F3864;line-height:1.55;margin:0 0 4mm}.lead p{margin:0}.lead p+p{margin-top:1.6mm}' +
      '.kpi{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2.6mm;margin:0 0 4.5mm}.k{border:1px solid #d9dee6;padding:2.6mm 3.2mm 2.8mm}.k .l{font-size:8.2pt;color:#5b6472}.k .v{font-size:18pt;font-weight:700;letter-spacing:-.02em;line-height:1.2;margin:.8mm 0 .6mm;font-variant-numeric:tabular-nums}.k .v small{font-size:10pt;font-weight:700;margin-left:1px}.k .c{font-size:8.2pt;line-height:1.4}' +
      'h2{font-size:11pt;margin:4.2mm 0 1.6mm;color:#1F3864}figure{margin:0}figcaption{font-size:9pt;font-weight:700;margin:0 0 1mm}.fn{font-size:7.8pt;color:#5b6472;margin:.8mm 0 0}' +
      'ul{margin:0;padding-left:4.6mm}li{margin:.6mm 0}table{width:100%;border-collapse:collapse;font-size:8pt;line-height:1.35}th{background:#eef2f7;font-weight:700;text-align:center}th,td{border:1px solid #d9dee6;padding:.7mm 1.6mm;vertical-align:top}td.n{text-align:right;white-space:nowrap}' +
      '.ft{font-size:7.6pt;color:#5b6472;border-top:1px solid #d9dee6;padding-top:1.6mm;margin-top:auto;display:flex;justify-content:space-between;gap:6mm}.ft span:first-child{padding-right:4mm}.nt{list-style:none;padding-left:0}.nt li{padding-left:1.1em;text-indent:-1.1em}.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:5mm}.two.v{grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr)}.ok{color:#1f6b3a;font-weight:700}.ng{color:#a12b2b;font-weight:700}' +
      '</style></head><body><div class="bar"><span>인쇄 창의 ‘대상’에서 ‘PDF로 저장’을 선택하면 PDF 파일로 저장됩니다.</span><button type="button" onclick="window.print()">인쇄·PDF로 저장</button></div>';
    var foot = function (n) { return '<div class="ft"><span>자료: ' + hx(srcAll.map(srcTbl).join('; ')) + '</span><span>' + n + '/2</span></div>'; };
    // 1쪽
    h += '<section class="pg"><div class="hd"><span>의사결정자용 요약 · ' + today + '</span><span>박종혁의 지역산업·공간정보 스마트 분석 · gbstatistics.kr</span></div>';
    h += '<h1>' + hx(title) + '</h1><p class="cond">' + hx(cond) + '</p>';
    h += '<div class="lead">' + reps.map(function (x) { return '<p>' + hx(repLead(x, false)) + '</p>'; }).join('') + '</div>';
    if (reps.length === 1) {
      var K = [];
      if (o.e1 != null) K.push(['종사자(' + o.Y1 + '년)', fmt(o.e1), '명', (o.natSh != null && !o.isRef ? ref + '의 ' + fmt(o.natSh, 1) + '%' : '') + (rankTxt(o.rank, 'e') ? '<br>' + rankTxt(o.rank, 'e') : '')]);
      if (o.lq1 != null && !o.isRef) K.push(['입지계수(' + o.Y1 + '년)', fmt(o.lq1, 2), '', lqWord(shown(o.lq1, 2)) + '(기준 1.00 = ' + ref + ' 평균)' + (rankTxt(o.rank, 's') ? '<br>' + rankTxt(o.rank, 's') : '')]);
      var gpk = gpOf(o);
      if (o.cg != null) K.push(['연평균 증가율(' + per(o) + ')', (gpk ? gpk.A : sgr(o.cg) + '%').replace(/%$/, ''), '%', gpk ? ref + ' ' + gpk.B + '<br>격차 ' + gpk.G : '']);
      if (o.ssi && o.ssi.rs != null && !o.isRef) K.push(['지역할당효과(' + per(o) + ')', o.ssi.rs ? signed(o.ssi.rs) : '0', '명', ref + ' 같은 업종 증가율 대비 ' + (o.ssi.rs < 0 ? '부진' : o.ssi.rs > 0 ? '양호' : '같음') + '<br>(실제 증감 ' + (o.e1 - o.e0 ? signed(o.e1 - o.e0) : '0') + '명)']);
      else if (o.n1 != null) K.push(['사업체(' + o.Y1 + '년)', fmt(o.n1), '개', '사업체당 종사자 ' + fmt(o.e1 / o.n1, 1) + '명']);
      h += '<div class="kpi">' + K.map(function (k) { return '<div class="k"><div class="l">' + hx(k[0]) + '</div><div class="v">' + hx(k[1]) + (k[2] ? '<small>' + k[2] + '</small>' : '') + '</div><div class="c">' + k[3] + '</div></div>'; }).join('') + '</div>';
    } else {
      h += '<table><tr><th>지역</th><th>종사자(명)</th><th>' + hx(ref) + ' 대비(%)</th><th>입지계수</th><th>연평균 증가율(%)</th><th>지역할당효과(명)</th></tr>' + reps.map(function (x) { var q = x.o; return '<tr><td>' + hx(ipName(q.r)) + '</td><td class="n">' + (q.e1 == null ? '비공개' : fmt(q.e1)) + '</td><td class="n">' + (q.natSh == null ? '–' : fmt(q.natSh, 1)) + '</td><td class="n">' + (q.lq1 == null ? '–' : fmt(q.lq1, 2)) + '</td><td class="n">' + (q.cg == null ? '–' : sgr(q.cg)) + '</td><td class="n">' + (q.ssi ? (q.ssi.rs ? signed(q.ssi.rs) : '0') : '–') + '</td></tr>'; }).join('') + '</table>';
    }
    var c1 = svgLqBars(o), c2 = svgTrend(o), kind = o.rank ? (o.rank.kind === '시도' ? '시도별' : o.rank.kind === '5극3특' ? '5극3특별' : (BY[o.rank.parent] ? BY[o.rank.parent].name + ' 시군구별' : '같은 단위 지역별')) : '';
    var f1 = c1 ? '<figure><figcaption>그림 1. ' + hx(kind + ' 입지계수(' + o.Y1 + '년)') + '</figcaption>' + c1 + '<p class="fn">주: 입지계수 = 지역의 업종 종사자 비중 ÷ ' + hx(ref) + '의 업종 종사자 비중. 점선(1.00)보다 길면 ' + hx(ref) + '보다 비중이 높음. 남색 막대는 ' + hx(ipName(o.r)) + (o.rank && o.rank.kind === '시도' && svgN(o) < 17 ? ', 값이 공표된 ' + svgN(o) + '개 시도만 표시' : '') + '</p></figure>' : '';
    var f2 = c2 ? '<figure><figcaption>그림 ' + (c1 ? 2 : 1) + '. 종사자 추이(' + o.Y0 + '년 = 100)</figcaption>' + c2 + '<p class="fn">주: 각 연도 종사자를 ' + o.Y0 + '년 값으로 나눈 지수(' + o.Y0 + '년 = 100), 두 선의 기울기 차이가 성장 속도 차이</p></figure>' : '';
    if (f1 || f2) h += '<div class="two">' + f1 + f2 + '</div>';
    var sig = []; reps.forEach(function (x) { x.secs.forEach(function (s) { if (s.key === 'impl') s.list.forEach(function (it) { sig.push((reps.length > 1 ? ipName(x.o.r) + ': ' : '') + it.g); }); }); });
    if (sig.length) h += '<h2>점검 과제</h2><ul>' + sig.slice(0, 4).map(function (t) { return '<li>' + hx(t) + '</li>'; }).join('') + '</ul><p class="fn">※ 통계 분석 결과로, 원인은 현장 확인 필요</p>';
    var notes = []; reps.forEach(function (x) { x.warn.forEach(function (w) { if (!(o.grp && w.indexOf('의 값을 더한 묶음 업종') >= 0)) notes.push((reps.length > 1 ? ipName(x.o.r) + ': ' : '') + w.replace(/[.\s]+$/, '')); }); });
    if (notes.length) h += '<h2>유의 사항</h2><ul class="nt">' + notes.map(function (t) { return '<li>※ ' + hx(t) + '</li>'; }).join('') + '</ul>';
    h += foot(1) + '</section>';
    // 2쪽
    h += '<section class="pg"><div class="hd"><span>근거 자료와 검증</span><span>' + hx(title) + '</span></div>';
    h += '<h2>근거 수치와 계산식</h2><table><tr><th style="width:24%">항목</th><th style="width:20%">값</th><th>계산식·자료</th></tr>' + rp.ev.filter(function (r) { return r[0] !== '묶음 구성'; }).map(function (r) { return '<tr><td>' + hx(r[0]) + '</td><td class="n">' + hx(r[1]) + '</td><td>' + hx(r[2]) + '</td></tr>'; }).join('') + '</table>' + (o.grp ? '<p class="fn">묶음 구성(' + o.grp.length + '개): ' + hx(o.grp.map(function (c) { return kcode(c) + ' ' + kname(c, 'est'); }).join(', ')) + '</p>' : '');
    h += '<div class="two v"><div><h2>계산 방법</h2><ul><li>입지계수 = (지역 업종 종사자 ÷ 지역 전체 종사자) ÷ (' + hx(ref) + ' 업종 종사자 ÷ ' + hx(ref) + ' 전체 종사자)</li><li>연평균 증가율 = (끝 해 ÷ 시작 해)^(1 ÷ 햇수) − 1</li><li>지역할당효과 = 시작 해 종사자 × (지역 업종 증가율 − ' + hx(ref) + ' 같은 업종 증가율)</li></ul></div>';
    var vt = []; (vf && vf.cross || []).forEach(function (c, i) { if (c) vt.push('작성 시점 재계산 대조' + (reps.length > 1 ? '(' + hx(ipName(reps[i].o.r)) + ')' : '') + ': 핵심 수치 ' + c.n + '개를 다른 계산 기능으로 다시 계산한 결과 ' + (c.bad.length ? '<span class="ng">불일치 ' + c.bad.length + '건(' + hx(c.bad.join(', ')) + ')</span>' : '<span class="ok">모두 일치</span>')); });
    chkLines(vf && vf.chk).forEach(function (t) { vt.push(hx(t)); });
    h += '<div><h2>수치 검증</h2><ul>' + vt.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul></div></div>';
    h += foot(2) + '</section></body></html>';
    return h;
  }
  function briefOpen(reps, style, vf) {
    // 새 창은 문서 쓰기(document.write) 대신 같은 출처의 임시 주소(blob:)로 연다 — 보안 정책(Trusted Types·인라인 실행 금지)을 그대로 지킨다
    var html = briefDoc(reps, style, vf), blob = new Blob([html], { type: 'text/html;charset=utf-8' }), url = URL.createObjectURL(blob), w = window.open(url, '_blank');
    if (!w) { URL.revokeObjectURL(url); saveBlob(blob, fileName(reps.map(function (x) { return ipName(x.o.r); }).join('_') + '_의사결정자용_요약') + '.html'); return; }
    var wire = function () {
      try { var pb = w.document.querySelector('.bar button'); if (pb && !pb.__gb) { pb.__gb = 1; pb.removeAttribute('onclick'); pb.addEventListener('click', function () { w.print(); }); } } catch (e) { /* 인쇄는 Ctrl+P 로도 된다 */ }
    };
    w.addEventListener('load', function () { wire(); setTimeout(function () { try { w.focus(); w.print(); } catch (e) { /* 인쇄 단추로 다시 */ } }, 700); });
    setTimeout(function () { URL.revokeObjectURL(url); }, 120000);
  }
  function smSheets(reps, style) {
    var B = smBlocks(reps, style), lines = B.filter(function (b) { return b.text && b.t !== 'table' && b.t !== 'fig'; }).map(function (b) { return b.text; });
    var sh = [{ name: '보고서', lines: lines }];
    if (reps.length >= 2) sh.push({ name: '비교 요약', head: ['지역', '업종', '기간', '종사자(명)', '사업체(개)', '기준 지역 대비(%)', '입지계수', '연평균 증가율(%)', '기준 지역', '기준 지역 연평균(%)', '국가·기준지역 성장효과(명)', '산업구조효과(명)', '지역할당효과(명)'],
      rows: reps.map(function (rp) { var o = rp.o, r2 = function (x, d) { return x == null ? null : +x.toFixed(d); }; return [ipName(o.r), (o.node === '0' ? '전체 산업' : o.name + '(' + kcode(o.node) + ')'), per(o), o.e1, o.n1, r2(o.natSh, 2), r2(o.lq1, 3), r2(o.cg, 2), o.refName, r2(o.ncg, 2), o.ssi ? o.ssi.ns : null, o.ssi ? o.ssi.im : null, o.ssi ? o.ssi.rs : null]; }) });
    sh.push({ name: '근거 수치', head: ['지역', '항목', '값', '계산식·자료'], rows: [].concat.apply([], reps.map(function (rp) { return rp.ev.map(function (x) { return [ipName(rp.o.r)].concat(x); }); })) });
    var kidRows = [];
    reps.forEach(function (rp) { var o = rp.o, b = block(o.r.id, o.ds); kidsOf(b, o.node).forEach(function (c) { var e = v(b, c, 1, o.i1), n = v(b, c, 0, o.i1), e0 = v(b, c, 1, o.i0); kidRows.push([ipName(o.r), kcode(c), kname(c, o.ds), n == null ? '비공개' : n, e == null ? '비공개' : e, e != null && o.e1 ? +(e / o.e1 * 100).toFixed(2) : null, e0 == null ? null : e0, (function (g) { return g == null ? null : +g.toFixed(2); })(growth(e0, e, o.Y1 - o.Y0))]); }); });
    if (kidRows.length) sh.push({ name: '세부 업종', head: ['지역', '코드', '산업명', '사업체(개)', '종사자(명)', '업종 안 비중(%)', reps[0].o.Y0 + '년 종사자(명)', '연평균 증가율(%)'], rows: kidRows });
    return sh;
  }

  function renderSmart(q) {
    st.page = 'smart';
    if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: 'smart', level: -1 });
    if (!SM.parts) { SM.parts = {}; IP_PARTS.forEach(function (x) { SM.parts[x[0]] = true; }); }
    if (!SM.style) { try { SM.style = localStorage.getItem('gb-ip-style') || 'g'; } catch (e) { SM.style = 'g'; } }
    var head = el('div', 'rx-title');
    head.appendChild(el('p', 'crumb', '지역산업 분석 › 스마트 분석'));
    head.appendChild(el('h3', null, '스마트 분석'));
    head.appendChild(el('p', 'rx-meta', '지역 → 업종 → 기간 → 경제지표를 차례로 누르고 ‘보고서 만들기’를 누르면, 공식 통계로 쓴 보고서 문장과 근거 수치가 나오고 한글·엑셀 파일로 내려받을 수 있습니다. 글로 적어도 됩니다.'));
    body.appendChild(head);
    var box = el('div', 'smart-box'), inp = el('input'); inp.type = 'search'; inp.placeholder = '글로 찾기 — 예: 구미 반도체, 경북 자동차부품 2020~2024, 구미 창원 평택 제조업'; inp.setAttribute('aria-label', '스마트 분석 검색어');
    var btn = el('button', 'btn primary', '분석하기'); btn.type = 'button';
    box.appendChild(inp); box.appendChild(btn); body.appendChild(box);
    var ex = el('div', 'chips'); ex.appendChild(el('span', 'chips-l', '이렇게 찾아보세요'));
    SMART_EX.forEach(function (t) { var a = el('button', 'chip-btn', t); a.type = 'button'; a.addEventListener('click', function () { inp.value = t; fromText(t); }); ex.appendChild(a); });
    body.appendChild(ex);
    var wz = el('div', 'wz'); body.appendChild(wz);
    var out = el('div', 'ip-out'); body.appendChild(out);
    var reps = [];

    function step(n, title, pickText) {
      var s = el('section', 'wz-step'); var h = el('div', 'wz-h'); h.appendChild(el('b', 'wz-n', String(n))); h.appendChild(el('span', 'wz-t', title)); h.appendChild(el('span', 'wz-pick', pickText || '')); s.appendChild(h);
      var b = el('div', 'wz-b'); s.appendChild(b); wz.appendChild(s); return b;
    }
    function chip(parent, label, on, fn, cls) { var b = el('button', 'wz-c' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.addEventListener('click', fn); parent.appendChild(b); return b; }
    // 코드표에서 업종을 넣고 빼기: 상위 업종이 이미 있으면 하위는 넣지 않고, 상위를 넣으면 그 안의 하위는 뺀다(이중 합산 방지)
    function toggleCode(c) {
      // 위의 단추·고르기 칸으로 고른 한 업종이 있으면 코드표로 처음 누를 때 새로 묶기 시작한다
      var cs = SM.gfrom === 'table' ? (SM.gcodes || []).slice() : [], i = cs.indexOf(c); SM.ctMsg = ''; SM.gfrom = 'table';
      if (i >= 0) cs.splice(i, 1);
      else {
        var up = cs.filter(function (p) { return isAnc(p, c); })[0];
        if (up) SM.ctMsg = kcode(up) + ' ' + kname(up, 'est') + '이(가) 이미 들어 있어 그 안의 ' + kcode(c) + '은(는) 따로 넣지 않았습니다.';
        else { var dn = cs.filter(function (d) { return isAnc(c, d); }); if (dn.length) { cs = cs.filter(function (d) { return dn.indexOf(d) < 0; }); SM.ctMsg = kcode(c) + '에 이미 포함된 ' + dn.map(kcode).join(', ') + '은(는) 묶음에서 뺐습니다.'; } cs.push(c); }
      }
      SM.gcodes = cs; applyGroup(); drawWz();
    }
    function groupPanel(host, nb) {
      var cs = SM.gcodes || []; if (!cs.length) return;
      var need = cs.length >= 2 ? SM.regs.concat(SM.regs.map(function (id) { return BY[id].level === 2 && !isGroup(BY[id]) ? BY[id].parent : null; })).filter(function (id, i, a) { return id && !FILES[id] && a.indexOf(id) === i; }) : [];
      if (need.length) Promise.all(need.map(region)).then(function () { drawWz(); }, function () { /* 지역 자료를 못 읽으면 합계만 빠진다 */ });
      var gp = el('div', 'gp'); host.appendChild(gp);
      if (cs.length >= 2) {
        var nr = el('label', 'gp-name'); nr.appendChild(el('span', null, '묶음 이름')); var ni = el('input'); ni.type = 'text'; ni.maxLength = 30; ni.value = SM.gname || ''; ni.placeholder = '예: 첨단모빌리티'; nr.appendChild(ni); gp.appendChild(nr);
        ni.addEventListener('change', function () { SM.gname = ni.value; applyGroup(); drawWz(); });
      }
      var ls = el('div', 'gp-list'); gp.appendChild(ls);
      ls.appendChild(el('span', 'gp-l', cs.length >= 2 ? '합산할 업종 ' + cs.length + '개' : '고른 업종'));
      cs.forEach(function (c) { var t = el('span', 'gp-chip'); t.appendChild(el('b', null, kcode(c))); t.appendChild(document.createTextNode(' ' + kname(c, 'est'))); var x = el('button', null, '×'); x.type = 'button'; x.setAttribute('aria-label', kname(c, 'est') + ' 빼기'); x.addEventListener('click', function () { toggleCode(c); }); t.appendChild(x); ls.appendChild(t); });
      var clr = el('button', 'gp-clr', '모두 지우기'); clr.type = 'button'; clr.addEventListener('click', function () { SM.gcodes = []; SM.ctMsg = ''; applyGroup(); drawWz(); }); ls.appendChild(clr);
      if (cs.length >= 2) {
        var ey = IDX.years.est, ei = ey.length - 1, nat = 0, nn = 0; cs.forEach(function (c) { var x = v(nb, c, 1, ei); if (x == null) nn++; else nat += x; });
        var t = '합계: 전국 ' + fmt(nat) + '명(' + ey[ei] + '년' + (nn ? ', 비공개 ' + nn + '개 제외' : '') + ')';
        SM.regs.slice(0, 4).forEach(function (id) {
          var r = BY[id]; if (!FILES[id]) return; var pk = ipDs(r, '@');
          if (!pk) { t += ' · ' + ipName(r) + (GRP.est ? ' 계산 불가' : ' 구성 업종 미공표(분석 제외)'); return; }
          var b = block(id, pk.ds), ys = IDX.years[pk.ds], li = ys.length - 1; while (li > 0 && v(b, '@', 1, li) == null) li--;
          var mi = ((b.__gmiss || [])[li] || []).length, es = ((b.__gest || [])[li] || []).length;
          t += ' · ' + ipName(r) + ' ' + (v(b, '@', 1, li) == null ? '비공개' : fmt(v(b, '@', 1, li)) + '명') + '(' + ys[li] + '년 ' + DS[pk.ds].name + (es ? ', 추정 포함' : '') + (mi ? ', 비공개 ' + mi + '개 제외' : '') + ')';
        });
        gp.appendChild(el('p', 'gp-sum', t));
        // 보완 추정: 공표되지 않은 단계(시군구의 소분류 이하)·해(시도·전국의 2020~2022년 소분류 이하)를 상위 업종 × 구성비로 채운다
        var deep = cs.some(function (c) { return c.length >= 4; });
        if (deep) {
          var er = el('label', 'gp-est'), cb = el('input'); cb.type = 'checkbox'; cb.checked = SM.gest !== false; er.appendChild(cb);
          er.appendChild(el('span', null, '보완 추정 — 공표되지 않은 단계·해는 공표된 상위 업종 값에 같은 업종 구성비(전국사업체조사)를 곱해 채움'));
          cb.addEventListener('change', function () { SM.gest = cb.checked; applyGroup(); drawWz(); });
          gp.appendChild(er);
          gp.appendChild(el('p', 'note', SM.gest !== false
            ? '시군구는 소분류 이하(경상북도 시군은 세분류 이하)가, 시도·전국은 2020~2022년 소분류 이하가 공표되지 않습니다. 그 부분은 공표된 상위 업종 값에 구성비(시군구는 소속 시도, 시도는 자기 지역의 가장 가까운 해)를 곱해 추정하고, 보고서에 추정한 해와 방법을 적습니다.'
            : '공표값만 씁니다. 시군구는 소분류 이하(경상북도 시군은 세분류 이하)가, 시도·전국은 2020~2022년 소분류 이하가 공표되지 않아 그 코드가 든 묶음은 해당 지역·해가 빠집니다.'));
        }
      }
      if (SM.ctMsg) gp.appendChild(el('p', 'note', SM.ctMsg));
    }
    // 업종코드표: 코드·업종명·전국 종사자·고른 첫 지역 종사자(공표 여부). 줄을 누르면 묶음에 넣고 다시 누르면 뺀다
    function codeTable(host, nb, code) {
      SM.ctSet = SM.ctSet || {};
      (SM.gcodes && SM.gcodes.length ? SM.gcodes : code && code !== '0' && code !== '@' ? [code] : []).forEach(function (cc) { KLV.forEach(function (l) { if (l[0] < cc.length) SM.ctSet[kAnc(cc, l[0])] = 1; }); }); // 고른 업종이 보이게 펼친다
      var box = el('div', 'ct'); host.appendChild(box);
      var tools = el('div', 'ct-tools'); box.appendChild(tools);
      var qi = el('input'); qi.type = 'search'; qi.value = SM.ctQ || ''; qi.placeholder = '코드나 업종 이름으로 거르기 — 예: 303, 2927, 반도체'; qi.setAttribute('aria-label', '업종코드표 거르기'); tools.appendChild(qi);
      var all = Object.keys(nb).filter(function (c) { return c !== '0' && c.charAt(0) !== '_'; });
      tools.appendChild(el('span', 'ct-cnt', KLV.map(function (l) { return l[1] + ' ' + fmt(all.filter(function (c) { return c.length === l[0]; }).length); }).join(' · ')));
      var r0 = SM.regs.length ? BY[SM.regs[0]] : null, ey = IDX.years.est, ei = ey.length - 1;
      if (!r0) box.classList.add('nor');
      var head = el('div', 'ct-row ct-head'); box.appendChild(head);
      head.appendChild(el('span', 'ct-k', '코드 · 업종명')); head.appendChild(el('span', 'ct-n', '전국 종사자(' + ey[ei] + '년)'));
      if (r0) head.appendChild(el('span', 'ct-r', ipName(r0) + ' 종사자'));
      var list = el('div', 'ct-list'); list.setAttribute('role', 'list'); box.appendChild(list);
      function lastVal(b, c, ys) { for (var i = ys.length - 1; i >= 0; i--) { var x = v(b, c, 1, i); if (x != null) return [x, ys[i]]; } return null; }
      function regCell(c) {
        if (!r0) return null;
        if (!FILES[r0.id]) return el('span', 'ct-r muted', '…');
        var pk = ipDs(r0, c);
        if (!pk) return el('span', 'ct-r muted', '미공표');
        if (!pk.exact) return el('span', 'ct-r muted', '상위 ' + kcode(pk.node) + '로 분석');
        var lv = lastVal(block(r0.id, pk.ds), c, IDX.years[pk.ds]), sp = el('span', 'ct-r', lv ? fmt(lv[0]) + (lv[1] !== ey[ei] ? '(' + lv[1] + ')' : '') : '비공개');
        sp.title = DS[pk.ds].name + (lv ? ' ' + lv[1] + '년' : ''); return sp;
      }
      function row(c, depth, path) {
        var picked = (SM.gcodes || []).indexOf(c) >= 0, under = !picked && (SM.gcodes || []).some(function (p) { return isAnc(p, c); });
        var kids = kidsOf(nb, c), r = el('div', 'ct-row' + (picked ? ' on' : under ? ' in' : '')); r.setAttribute('role', 'listitem'); r.style.setProperty('--d', depth);
        if (kids.length && !path) {
          var tg = el('button', 'ct-tg', SM.ctSet[c] ? '−' : '+'); tg.type = 'button'; tg.setAttribute('aria-expanded', SM.ctSet[c] ? 'true' : 'false'); tg.setAttribute('aria-label', kname(c, 'est') + (SM.ctSet[c] ? ' 접기' : ' 펼치기'));
          tg.addEventListener('click', function () { if (SM.ctSet[c]) delete SM.ctSet[c]; else SM.ctSet[c] = 1; render(); }); r.appendChild(tg);
        } else r.appendChild(el('span', 'ct-tg ct-leaf'));
        var pb = el('button', 'ct-pick'); pb.type = 'button'; pb.setAttribute('aria-pressed', picked ? 'true' : 'false');
        pb.appendChild(el('i', 'ct-box')); pb.appendChild(el('b', 'ct-code', kcode(c))); pb.appendChild(el('span', 'ct-name', kname(c, 'est')));
        pb.appendChild(el('small', 'ct-lv', kLvName(c.length) + (path ? ' · ' + path : '')));
        pb.addEventListener('click', function () { toggleCode(c); });
        r.appendChild(pb);
        var nv = v(nb, c, 1, ei); r.appendChild(el('span', 'ct-n', nv == null ? '비공개' : fmt(nv)));
        var rc = regCell(c); if (rc) r.appendChild(rc);
        list.appendChild(r);
      }
      function walk(c, depth) { kidsOf(nb, c).forEach(function (k) { row(k, depth); if (SM.ctSet[k]) walk(k, depth + 1); }); }
      function render() {
        list.textContent = '';
        var q = norm(qi.value);
        if (!q) { walk('0', 0); }
        else {
          var hit = all.filter(function (c) { return kcode(c).toLowerCase().indexOf(q) === 0 || norm(kname(c, 'est')).indexOf(q) >= 0; }).sort();
          if (!hit.length) list.appendChild(el('p', 'note', '맞는 업종이 없습니다.'));
          hit.slice(0, 300).forEach(function (c) { row(c, 0, c.length > 1 ? KLV.filter(function (l) { return l[0] < c.length; }).map(function (l) { return kcode(kAnc(c, l[0])); }).join(' › ') : ''); });
          if (hit.length > 300) list.appendChild(el('p', 'note', '맞는 업종 ' + fmt(hit.length) + '개 가운데 300개만 보입니다. 더 자세히 적어 거르세요.'));
        }
        var on = list.querySelector('.ct-row.on'); if (on) list.scrollTop = Math.max(0, on.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop - list.clientHeight / 3);
      }
      qi.addEventListener('input', function () { SM.ctQ = qi.value; render(); });
      if (r0 && !FILES[r0.id]) region(r0.id).then(render, function () { /* 지역 자료를 못 읽어도 코드표는 쓴다 */ });
      render();
    }
    function drawWz() {
      wz.textContent = '';
      // 1. 지역
      var b1 = step(1, '지역', SM.regs.length ? SM.regs.map(function (id) { return ipName(BY[id]); }).join(', ') : '고르세요(최대 4곳, 여럿이면 비교)');
      function toggle(id) { var i = SM.regs.indexOf(id); if (i >= 0) SM.regs.splice(i, 1); else { if (SM.regs.length >= 4) SM.regs.shift(); SM.regs.push(id); } drawWz(); }
      var r1 = el('div', 'wz-row'); b1.appendChild(r1);
      chip(r1, '전국', SM.regs.indexOf('00') >= 0, function () { toggle('00'); });
      kidsOfRegion('00').forEach(function (r) { chip(r1, r.short || r.name, SM.regs.indexOf(r.id) >= 0 || SM.act === r.id, function () { SM.act = r.id; toggle(r.id); }, SM.act === r.id && SM.regs.indexOf(r.id) < 0 ? 'wz-open' : ''); });
      var r2 = el('div', 'wz-row'); b1.appendChild(r2); r2.appendChild(el('span', 'wz-l', '권역'));
      IDX.regions.filter(isGroup).forEach(function (r) { chip(r2, r.name, SM.regs.indexOf(r.id) >= 0, function () { toggle(r.id); }); });
      var act = SM.act || (SM.regs.filter(function (id) { return BY[id].level === 1 && !isGroup(BY[id]); })[0]) || (SM.regs.filter(function (id) { return BY[id].level === 2; }).map(function (id) { return BY[id].parent; })[0]);
      if (act && BY[act] && BY[act].level === 1 && !isGroup(BY[act])) {
        var r3 = el('div', 'wz-row wz-sub'); b1.appendChild(r3); r3.appendChild(el('span', 'wz-l', BY[act].short + ' 시군구'));
        kidsOfRegion(act).forEach(function (r) { chip(r3, r.name, SM.regs.indexOf(r.id) >= 0, function () { SM.act = act; toggle(r.id); }); });
      }
      // 2. 업종
      var code = SM.code || '0', b2 = step(2, '업종', code === '0' ? '전체 산업' : code === '@' ? '묶음 ‘' + GRP.name + '’ · ' + GRP.codes.length + '개 업종 합산' : kname(code, 'est') + ' (' + kcode(code) + ', ' + kLvName(code.length) + ')');
      var q2 = el('div', 'wz-row'); b2.appendChild(q2); q2.appendChild(el('span', 'wz-l', '자주 찾는 업종'));
      QUICK_IND.forEach(function (x) { chip(q2, x[1], code === x[0], function () { setOne(x[0]); drawWz(); }); });
      var nb = block('00', 'est');
      // 업종코드표에서 고르기(대분류~세세분류를 코드 순서로 펼쳐 보고 눌러서 고른다)
      var ctr = el('div', 'wz-row'); b2.appendChild(ctr);
      var ctb = el('button', 'wz-ctbtn', SM.ctOpen ? '업종코드표 닫기' : '업종코드표에서 고르기'); ctb.type = 'button'; ctb.setAttribute('aria-expanded', SM.ctOpen ? 'true' : 'false'); ctr.appendChild(ctb);
      ctr.appendChild(el('span', 'note', '대분류~세세분류 코드를 펼쳐 여러 개 고르면 합산해 한 업종(묶음)으로 분석합니다(예: 첨단모빌리티).'));
      ctb.addEventListener('click', function () { SM.ctOpen = !SM.ctOpen; drawWz(); });
      groupPanel(b2, nb);
      if (SM.ctOpen) codeTable(b2, nb, code);
      // 대분류 → 중분류 → 소분류 → 세분류 → 세세분류를 한 줄의 고르기 칸으로
      var lvRow = el('div', 'wz-lv'), chain = []; b2.appendChild(lvRow);
      KLV.forEach(function (l, li) {
        var parent = li === 0 ? '0' : chain[li - 1];
        var lab = el('label', 'wz-sel'); lab.appendChild(el('span', null, (li + 1) + '. ' + l[1])); var sel = el('select'); lab.appendChild(sel); lvRow.appendChild(lab);
        var cur = code !== '0' && code !== '@' && code.length >= l[0] ? kAnc(code, l[0]) : '';
        chain.push(cur || null);
        if (!parent) { sel.disabled = true; sel.appendChild(new Option('위 단계를 먼저 고르세요', '')); return; }
        var opts = kidsOf(nb, parent);
        sel.appendChild(new Option(li === 0 ? '전체 산업' : '— ' + KLV[li - 1][1] + ' 전체로 보기 —', ''));
        opts.forEach(function (c) { sel.appendChild(new Option(kcode(c) + ' ' + kname(c, 'est'), c)); });
        sel.value = cur;
        if (cur) lab.classList.add('on');
        sel.addEventListener('change', function () { setOne(sel.value || (li === 0 ? '0' : parent)); drawWz(); });
      });
      var fr = el('div', 'wz-find'), fi = el('input'), dl = el('datalist'); dl.id = 'wz-kl'; fi.type = 'search'; fi.setAttribute('list', 'wz-kl'); fi.placeholder = '업종 이름이나 코드로 바로 찾기(세세분류까지) — 예: 이동 전화기, 26422, 자동차 차체'; fi.setAttribute('aria-label', '업종 찾기');
      var lab2 = {}; Object.keys(nb).filter(function (c) { return c !== '0'; }).sort().forEach(function (c) { var t = kcode(c) + ' ' + kname(c, 'est') + ' · ' + kLvName(c.length); lab2[t] = c; dl.appendChild(new Option(t)); });
      fi.addEventListener('change', function () { var c = lab2[fi.value.trim()]; if (!c) { var nq = norm(fi.value); c = Object.keys(lab2).filter(function (t) { return norm(t).indexOf(nq) >= 0; }).map(function (t) { return lab2[t]; }).sort(function (a, b) { return b.length - a.length; })[0]; } if (c) { setOne(c); drawWz(); } });
      fr.appendChild(fi); fr.appendChild(dl); b2.appendChild(fr);
      if (code === '@') b2.appendChild(el('p', 'wz-now', '선택한 업종: 묶음 ‘' + GRP.name + '’(' + GRP.codes.length + '개 업종 합산). 위 단추나 아래 고르기 칸에서 업종을 고르면 그 업종 하나로 바뀝니다.'));
      if (code !== '0' && code !== '@') {
        var pth = KLV.filter(function (l) { return l[0] <= code.length; }).map(function (l) { return kcode(kAnc(code, l[0])); }).join(' › ');
        b2.appendChild(el('p', 'wz-now', '선택한 업종: ' + kcode(code) + ' ' + kname(code, 'est') + ' · ' + kLvName(code.length) + '  (' + pth + ')'));
      }
      b2.appendChild(el('p', 'note', '전국·시도·권역은 세세분류까지, 시군구는 경상북도 시군이 소분류까지, 그 밖의 시군구는 대분류와 제조업 중분류까지 공표됩니다. 공표되지 않은 단계는 보고서에서 상위 업종으로 바꿔 쓰고 그 사실을 적습니다.'));
      // 3. 기간
      var allY = {}; ['est', 'moel', 'gbs', 'mmc'].forEach(function (k) { (IDX.years[k] || []).forEach(function (y) { allY[y] = 1; }); });
      var yl = Object.keys(allY).map(Number).sort();
      var b3 = step(3, '기간', (SM.y0 || '자동') + ' ~ ' + (SM.y1 || '마지막 해'));
      var r5 = el('div', 'wz-row'); b3.appendChild(r5); r5.appendChild(el('span', 'wz-l', '시작'));
      chip(r5, '자동(5년 전)', !SM.y0, function () { SM.y0 = null; drawWz(); });
      yl.forEach(function (y) { chip(r5, y + '년', SM.y0 === y, function () { SM.y0 = y; if (SM.y1 && SM.y1 <= y) SM.y1 = null; drawWz(); }); });
      var r6 = el('div', 'wz-row'); b3.appendChild(r6); r6.appendChild(el('span', 'wz-l', '끝'));
      chip(r6, '마지막 해', !SM.y1, function () { SM.y1 = null; drawWz(); });
      yl.forEach(function (y) { if (!SM.y0 || y > SM.y0) chip(r6, y + '년', SM.y1 === y, function () { SM.y1 = y; drawWz(); }); });
      var yr = function (k) { var a = IDX.years[k] || []; return a.length ? a[0] + '~' + a[a.length - 1] + '년' : '–'; };
      b3.appendChild(el('p', 'note', '전국사업체조사는 ' + yr('est') + ', 광업·제조업조사는 ' + yr('mmc') + ', 고용노동부 사업체노동실태현황은 ' + yr('moel') + ', 경상북도 사업체조사는 ' + yr('gbs') + '입니다(경상북도 2024년 기준은 국가통계포털 미공표, 2026년 11월 확인). 자료가 없는 해를 고르면 가능한 해로 맞추고 보고서에 적습니다.'));
      // 4. 경제지표
      var b4 = step(4, '경제지표', IP_PARTS.filter(function (x) { return SM.parts[x[0]]; }).length + '개 · ' + (SM.style === 'g' ? '개조식' : '서술형'));
      var r7 = el('div', 'wz-row'); b4.appendChild(r7);
      IP_PARTS.forEach(function (x) { chip(r7, (SM.parts[x[0]] ? '✓ ' : '') + x[1], !!SM.parts[x[0]], function () { SM.parts[x[0]] = !SM.parts[x[0]]; drawWz(); }); });
      var r8 = el('div', 'wz-row'); b4.appendChild(r8); r8.appendChild(el('span', 'wz-l', '문체'));
      chip(r8, '개조식(□ ○ -)', SM.style === 'g', function () { SM.style = 'g'; try { localStorage.setItem('gb-ip-style', 'g'); } catch (e) { /* 무시 */ } drawWz(); if (reps.length) drawOut(); });
      chip(r8, '서술형', SM.style === 'p', function () { SM.style = 'p'; try { localStorage.setItem('gb-ip-style', 'p'); } catch (e) { /* 무시 */ } drawWz(); if (reps.length) drawOut(); });
      // 5. 보고서
      var b5 = step(5, '보고서', '');
      var go5 = el('button', 'btn primary wz-go', '보고서 만들기'); go5.type = 'button'; go5.disabled = !SM.regs.length; b5.appendChild(go5);
      if (!SM.regs.length) b5.appendChild(el('span', 'note', ' 지역을 먼저 고르세요.'));
      go5.addEventListener('click', function () { make(true); });
    }
    function make(scroll) {
      if (!SM.regs.length) return;
      try { history.replaceState(null, '', '#analysis/smart/' + encodeURIComponent(smQuery())); } catch (e) { /* 무시 */ }
      out.textContent = ''; out.appendChild(el('p', 'note', '계산하는 중…'));
      var regs = SM.regs.map(function (id) { return BY[id]; }), yq = { y0: SM.y0, y1: SM.y1 };
      Promise.all(regs.map(function (r) { return FILES[r.id] || region(r.id); })).then(function () {
        return Promise.all(regs.map(function (r) { return ipCalc(r, SM.code || '0', yq); }));
      }).then(function (res) {
        reps = res.filter(function (o) { return o && !o.fail; }).map(function (o) { return ipWrite(o, SM.parts); });
        var miss = regs.filter(function (r, i) { return !res[i]; }).map(function (r) { return ipName(r); });
        var fails = res.filter(function (o) { return o && o.fail; }).map(function (o) { return o.fail; }).filter(function (t, i, a) { return a.indexOf(t) === i; });
        var IN = SM.code && SM.code !== '0' ? kname(SM.code, 'est') : '전체 산업';
        var notes = (SM.notes || []).slice();
        if (miss.length && SM.code === '@') notes.push(miss.join(', ') + (GRP.est ? '에서는 묶음 값을 공표값이나 상위 업종 × 구성비로도 구할 수 없어 ' : '에서는 묶음 구성 업종이 공표되지 않아(시군구는 소분류 이하 미공표) ') + (reps.length ? '보고서에서 뺐습니다.' : '보고서를 만들 수 없습니다.') + (GRP.est ? '' : ' ‘보완 추정’을 켜면 상위 업종 × 구성비로 추정해 분석합니다.'));
        else if (miss.length) notes.push(miss.join(', ') + '에서는 ' + jo(IN, '과', '와') + ' 그 상위 업종 통계가 공표되지 않아 ' + (reps.length ? '보고서에서 뺐습니다.' : '보고서를 만들 수 없습니다. 시도 단위로 바꾸거나 위 단계 업종을 고르세요.'));
        notes = notes.concat(fails);
        if (!reps.length) { out.textContent = ''; notes.forEach(function (t) { out.appendChild(el('p', 'note warn', t)); }); return; }
        return smExtras(reps, SM.parts).then(function () {
          drawOut();
          notes.slice().reverse().forEach(function (t) { out.insertBefore(el('p', 'note warn', t), out.firstChild); });
          if (scroll && out.scrollIntoView) out.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }).catch(function (e) { out.textContent = '보고서를 만들지 못했습니다. (' + e.message + ')'; });
    }
    function drawOut() {
      out.textContent = '';
      var top = el('section', 'chart-card wide ip-top'); out.appendChild(top);
      var th = el('div', 'card-top'); th.appendChild(el('h4', null, '보고서 내려받기')); top.appendChild(th);
      top.appendChild(el('p', 'sub', reps.map(function (rp) { return rp.title; }).join(' · ')));
      var bar = el('div', 'ip-bar'); top.appendChild(bar);
      var bH = el('button', 'btn primary', '한글 파일로 저장(.hwpx)'); bH.type = 'button'; bar.appendChild(bH);
      var bX = el('button', 'btn', '엑셀로 저장(.xlsx)'); bX.type = 'button'; bar.appendChild(bX);
      var bC = el('button', 'btn ghost', '문장 모두 복사'); bC.type = 'button'; bar.appendChild(bC);
      var o0f = reps[0].o, fname = REPV === 2 ? fileName(reps.map(function (x) { return ipName(x.o.r); }).join('·') + ' ' + indT(o0f.node === '0' && !o0f.grp ? '전체 산업' : o0f.name) + ' 분석(' + per(o0f) + ')') : fileName(smBlocks(reps, SM.style)[0].text);
      if (REPV === 2) {
        var bB = el('button', 'btn', '의사결정자용 요약(PDF)'); bB.type = 'button'; bar.insertBefore(bB, bX);
        bB.addEventListener('click', function () { busy(bB, repVerify(reps).then(function (vf) { briefOpen(reps, SM.style, vf); })); });
      }
      bH.addEventListener('click', function () { busy(bH, (REPV === 2 ? repVerify(reps).then(function (vf) { return figBlocks(smBlocks2(reps, SM.style, vf)); }) : figBlocks(smBlocks(reps, SM.style))).then(function (bl) { return hwpxBlob(bl, repSrc(reps)); }).then(function (b) { saveBlob(b, fname + '.hwpx'); })); });
      bX.addEventListener('click', function () { busy(bX, xlsxBlob(smSheets(reps, SM.style), repSrc(reps)).then(function (b) { saveBlob(b, fname + '.xlsx'); })); });
      bC.addEventListener('click', function () {
        var txt = reps.map(function (rp) { return ipText(rp, SM.style); }).join('\n\n');
        var done = function () { bC.textContent = '복사했습니다'; setTimeout(function () { bC.textContent = '문장 모두 복사'; }, 1800); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fb); else fb();
        function fb() { var ta = el('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { /* 무시 */ } document.body.removeChild(ta); }
      });
      top.appendChild(el('p', 'note', '한글 파일에는 표지(분석 조건), 요약(결론과 핵심 지표), 본문과 그림, 부록(근거 수치·계산 방법·수치 검증)이, 의사결정자용 요약(PDF)에는 A4 두 쪽 핵심 내용이, 엑셀 파일에는 보고서·비교 요약·근거 수치·세부 업종 시트가 들어갑니다. 그래프 하나만 필요하면 그래프 카드의 ‘그림 저장’을 누르세요.'));
      if (reps.length >= 2) {
        var c = el('section', 'chart-card wide'); out.appendChild(c);
        var ct = el('div', 'card-top'); ct.appendChild(el('h4', null, '비교 요약')); c.appendChild(ct);
        var rows = reps.map(function (rp) { var o = rp.o; return { cells: [ipName(o.r) + ' · ' + (o.node === '0' ? '전체 산업' : o.name), per(o), o.e1 == null ? '비공개' : fmt(o.e1), o.natSh == null ? '–' : fmt(o.natSh, 1), o.lq1 == null ? '–' : fmt(o.lq1, 2), o.cg == null ? '–' : sgr(o.cg), o.ssi ? (o.ssi.rs ? signed(o.ssi.rs) : '0') : '–'] }; });
        table(c, ['지역·업종', '기간', '종사자(명)', '기준 지역 대비(%)', '입지계수', '연평균 증가율(%)', '지역할당효과(명)'], rows, { text: 2 });
        // 비교 그래프: 입지계수(전체 산업은 모두 1이라 뺌)·연평균 증가율
        var MS = [['lq1', '입지계수', function (x) { return fmt(x, 2); }], ['cg', '연평균 증가율(%)', function (x) { return sgr(x); }]].filter(function (m) {
          return reps.filter(function (rp) { return rp.o[m[0]] != null && !(m[0] === 'lq1' && (rp.o.node === '0' || rp.o.isRef)); }).length >= 2;
        });
        if (MS.length) {
          var two = el('div', MS.length > 1 ? 'ks-two' : ''); c.appendChild(two);
          MS.forEach(function (m) {
            var l = reps.filter(function (rp) { return rp.o[m[0]] != null; }), w = el('div'); two.appendChild(w); w.appendChild(el('p', 'cmp-t', m[1]));
            if (!l.length) return;
            var mx = Math.max.apply(null, l.map(function (rp) { return Math.abs(rp.o[m[0]]); })), ax = axis(mx || 1, 4);
            chartBox(w, function (bx) {
              if (m[0] === 'cg') { // 증가율은 0을 가운데 두고 감소(음수)도 그대로 그린다
                divBars(bx, l.map(function (rp) { var x = rp.o.cg; return { label: rp.o.r.name, value: x, tip: { title: ipName(rp.o.r), rows: [[m[1], sgr(x) + '%']] } }; }), { fmt: function (x) { return sgr(x) + '%'; }, aria: m[1] });
                return;
              }
              V.barChart(bx, l.map(function (rp) { var x = rp.o[m[0]]; return { label: rp.o.r.name, value: x, cls: 'm-a', aria: rp.o.r.name + ' ' + m[2](x), tip: { title: ipName(rp.o.r), rows: [[m[1], m[2](x)]] } }; }), { max: ax.max, ticks: ax.ticks, tickFmt: function (x) { return fmt(x, 1); }, valFmt: function (x) { return m[2](x); }, aria: m[1] });
            });
          });

        }
        var mixed = reps.some(function (rp) { return rp.o.ds !== reps[0].o.ds || rp.o.node !== reps[0].o.node || rp.o.Y0 !== reps[0].o.Y0 || rp.o.Y1 !== reps[0].o.Y1 || rp.o.ref !== reps[0].o.ref; });
        c.appendChild(el('p', 'note', mixed ? '지역마다 쓴 통계나 업종 단계·기간이 달라(시도는 전국사업체조사, 시군구는 사업체노동실태현황·경상북도 사업체조사 등) 직접 견줄 때는 주의가 필요합니다.' : reps.length + '개 지역 모두 같은 통계(' + DS[reps[0].o.ds].name + ')·같은 업종 단계·같은 기간으로 계산했습니다.'));
        src(c, '자료: ' + reps[0].src.join('; '));
        pngButton(c);
      }
      reps.forEach(function (rp) {
        var b = el('div'); out.appendChild(b); ipRender(b, rp, SM.style);
        (rp.extra || []).forEach(function (x) {
          var c2 = el('section', 'chart-card wide ip-extra'); out.appendChild(c2);
          var t2 = el('div', 'card-top'); t2.appendChild(el('h4', null, x.h)); c2.appendChild(t2);
          src(c2, '자료: ' + x.src);
          readBox(c2, x.lines, { title: '분석 해설' });
        });
      });
      var lk = el('section', 'chart-card wide'); out.appendChild(lk);
      var lt = el('div', 'card-top'); lt.appendChild(el('h4', null, '더 자세히 보기')); lk.appendChild(lt);
      lk.appendChild(el('p', 'sub', '같은 조건으로 그래프·지도·세세분류 표·비교 화면을 엽니다.'));
      smLinks(lk, reps);
    }
    function fromText(text) {
      text = (text || '').trim(); if (!text) return;
      var nt = norm(text), regs = findRegions(text), inds = ipInds(text, regs), yq = ipYears(text);
      var pos = function (r) { var c = [r.name, r.short, r.name.replace(/(특별자치시|특별자치도|특별시|광역시|도|시|군|구)$/, '')].filter(Boolean).map(function (x) { return nt.indexOf(norm(x)); }).filter(function (i) { return i >= 0; }); return c.length ? Math.min.apply(null, c) : 999; };
      regs.sort(function (a, b) { return pos(a) - pos(b); });
      SM.notes = [];
      if (!regs.length && !inds.length) { // 아무것도 알아보지 못하면 보고서를 만들지 않는다
        out.textContent = '';
        out.appendChild(el('p', 'note warn', '‘' + text + '’에서 지역과 업종을 찾지 못했습니다. 지역(예: 구미, 경상북도, 대경권)과 업종(예: 반도체, 자동차부품, 제조업)을 함께 적거나, 아래 ①~④에서 차례로 고르세요.'));
        return;
      }
      if (!regs.length) SM.notes.push('지역을 찾지 못해 전국으로 분석했습니다. 다른 지역은 ①에서 고르세요.');
      if (!inds.length) SM.notes.push('업종을 적지 않았거나 찾지 못해 전체 산업으로 분석했습니다. 다른 업종은 ②에서 고르세요.');
      SM.regs = (regs.length ? regs : [BY['00']]).slice(0, 4).map(function (r) { return r.id; });
      setOne(inds[0] || '0'); SM.y0 = yq.y0 || (yq.span && yq.y1 ? yq.y1 - yq.span : null); SM.y1 = yq.y1 || null;
      if (yq.span && !yq.y0) { var ly = Math.max.apply(null, (IDX.years.est || [])); SM.y0 = (SM.y1 || ly) - yq.span; }
      var last = SM.regs[SM.regs.length - 1]; SM.act = BY[last].level === 2 ? BY[last].parent : BY[last].level === 1 && !isGroup(BY[last]) ? last : null;
      drawWz(); make(true);
    }
    btn.addEventListener('click', function () { fromText(inp.value); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); fromText(inp.value); } });
    document.title = '스마트 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
    if (q && /^r:/.test(q)) { smParse(q); SM.notes = []; drawWz(); make(false); }
    else if (q) { inp.value = q; drawWz(); fromText(q); }
    else { if (!SM.regs.length) { SM.regs = ['37']; SM.act = '37'; setOne('C'); } drawWz(); }
  }

  /* ───── 스마트 해석: 조건을 적으면 사이트의 공식 통계를 정해진 계산식으로 보고서 문장으로 옮긴다 ─────
     문장의 숫자는 모두 원자료에서 계산한 값이며(생성형 AI를 쓰지 않음), 분석 화면의 그래프·표와 같은 계산식을 쓴다. */
  var INT_EX = ['경북 제조업', '구미 반도체', '경북 자동차부품 2020~2024', '포항 1차금속', '대구 의료기기', '경산 제조업', '대경권 전체 산업', '구미 창원 평택 제조업'];
  var IND_ALIAS = [
    [/전체\s*산업|전\s*산업|산업\s*전체/, '0'], [/자동차\s*부품|차\s*부품/, 'C303'], [/자동차|완성차/, 'C30'], [/반도체/, 'C261'],
    [/이차\s*전지|2차\s*전지|배터리/, 'C282'], [/디스플레이|표시\s*장치/, 'C2621'], [/전자\s*부품/, 'C262'], [/의료\s*기기/, 'C271'],
    [/1차\s*금속|일차\s*금속|철강/, 'C24'], [/금속\s*가공/, 'C25'], [/조선|선박/, 'C311'], [/로봇/, 'C2928'], [/의약품|제약/, 'C21'],
    [/화학/, 'C20'], [/섬유/, 'C13'], [/식품|식료품/, 'C10'], [/음료/, 'C11'], [/전기\s*장비/, 'C28'], [/기계\s*장비|일반\s*기계|기계/, 'C29'],
    [/소프트웨어/, 'J582'], [/정보\s*통신|ICT/i, 'J'], [/제조업|제조/, 'C'], [/건설/, 'F'], [/도소매|도매|소매/, 'G'], [/운수|물류/, 'H'],
    [/숙박|음식점/, 'I'], [/금융|보험/, 'K'], [/부동산/, 'L'], [/전문\s*과학|연구\s*개발/, 'M'], [/보건|사회\s*복지/, 'Q'], [/교육/, 'P'],
    [/농업|농림|어업/, 'A'], [/광업/, 'B'], [/전기\s*가스|에너지/, 'D']
  ];
  var DS_SRC = { est: '국가데이터처 「전국사업체조사」', mmc: '국가데이터처 「광업·제조업조사」(종사자 10명 이상)', moel: '고용노동부 「사업체노동실태현황」', gbs: '경상북도 「경상북도 사업체조사」' };
  // 받침에 따라 조사를 붙인다(숫자는 읽는 소리 기준)
  function bat(w) {
    var s = String(w || ''), ch = s.charAt(s.length - 1), c = s.charCodeAt(s.length - 1) - 0xAC00;
    if (c >= 0 && c <= 11171) return c % 28;
    if (/[0-9]/.test(ch)) return { '0': 21, '1': 8, '3': 16, '6': 1, '7': 8, '8': 8 }[ch] || 0;
    return 0;
  }
  function jo(w, a, b) { return w + (bat(w) ? a : b); }
  function euro(w) { var k = bat(w); return w + (k && k !== 8 ? '으로' : '로'); }
  function ipInds(text, regs) {
    var cands = [];
    IND_ALIAS.forEach(function (a) { var m = text.match(a[0]); if (m && KSIC[a[1]] !== undefined || (m && a[1] === '0')) cands.push({ code: a[1], pos: m.index, len: m[0].length }); });
    cands.sort(function (x, y) { return x.pos - y.pos || y.len - x.len; });
    var out = [], taken = [];
    cands.forEach(function (c) { if (taken.some(function (t) { return c.pos < t[1] && c.pos + c.len > t[0]; })) return; taken.push([c.pos, c.pos + c.len]); if (out.indexOf(c.code) < 0) out.push(c.code); });
    if (!out.length) out = findIndustries(text, regs);
    return out;
  }
  function ipYears(t) {
    var m = t.match(/(20\d{2})\s*년?\s*(?:~|-|–|—|부터|에서)\s*(20\d{2})/);
    if (m) return { y0: +m[1], y1: +m[2] };
    m = t.match(/최근\s*(\d{1,2})\s*년/) || t.match(/(?:^|[^\d])(\d{1,2})\s*년\s*(?:간|동안)?(?:\s|$)/); if (m) return { span: +m[1] };
    m = t.match(/(20\d{2})\s*년/); if (m) return { y1: +m[1] };
    return {};
  }
  function ipDs(r, code, pref) {
    // 경상북도 사업체조사는 경상북도 시군에만 쓴다(대구 군위군은 2023년 7월 대구로 옮겨 기준 지역이 맞지 않음)
    var cand = r.level === 2 ? (r.parent === '37' ? ['moel', 'gbs', 'mmc'] : ['moel', 'mmc']) : ['est', 'mmc', 'moel'];
    if (pref && cand.indexOf(pref) > 0) cand = [pref].concat(cand.filter(function (k) { return k !== pref; })); // 화면에서 고른 통계를 먼저(보고서와 화면이 같은 통계를 쓰게)
    if (code === '@') { // 묶음 업종: 추정이 가장 적게(가장 가까운 상위 업종으로) 들어가는 통계를 고른다
      var best = null;
      cand.forEach(function (d, k) {
        var b = block(r.id, d); if (!b || !b['@']) return;
        var ys = IDX.years[d], li = -1; for (var i = ys.length - 1; i >= 0; i--) if (b['@'][1][i] != null) { li = i; break; } if (li < 0) return;
        var gap = ((b.__gest || [])[li] || []).reduce(function (t, e) { return t + (e.c.length - e.a.length); }, 0);
        if (!best || gap < best.gap) best = { ds: d, gap: gap };
      });
      return best ? { ds: best.ds, node: '@', exact: true } : null;
    }
    for (var c = code; c != null; c = parentOf(c)) {
      if (c === '0' && code !== '0') return null; // 이 업종과 그 상위 업종이 모두 공표되지 않음(전체 산업으로 바꿔 쓰지 않음)
      for (var i = 0; i < cand.length; i++) { var b = block(r.id, cand[i]); if (b && b[c]) return { ds: cand[i], node: c, exact: c === code }; }
      if (c === '0') break;
    }
    return null;
  }
  // CSS 색(rgb()·color(srgb 0~1)·기타)을 상대 휘도(0~1)로. color-mix로 만든 색은 color(srgb …) 꼴이라 0~1 값을 그대로 읽어야 한다
  var LUM = {}, lumCv = null;
  function cssLum(f) {
    f = String(f || ''); if (LUM[f] != null) return LUM[f];
    var c = null, m;
    if ((m = f.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/))) c = [+m[1] / 255, +m[2] / 255, +m[3] / 255];
    else if ((m = f.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/))) c = [+m[1], +m[2], +m[3]];
    else {
      try { // 그 밖의 표기는 1점 그림으로 바꿔 읽는다
        lumCv = lumCv || document.createElement('canvas'); lumCv.width = lumCv.height = 1;
        var cx = lumCv.getContext('2d', { willReadFrequently: true }); cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = f; cx.fillRect(0, 0, 1, 1);
        var d = cx.getImageData(0, 0, 1, 1).data; c = [d[0] / 255, d[1] / 255, d[2] / 255];
      } catch (e) { c = null; }
    }
    var L = 1;
    if (c) { c = c.map(function (x) { return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
    return (LUM[f] = L);
  }
  // 바탕색에 흰 글자와 짙은 글자 중 대비가 더 큰 쪽(대비 1.05/(L+0.05) 대 (L+0.05)/0.058이 같아지는 곳 ≈ 0.19)
  function needWhite(f) { return cssLum(f) < 0.19; }
  function ipName(r) { return r.id === '00' ? '전국' : fullName(r); }
  // 보고서 본문용 짧은 이름: 첫 문장과 제목·근거표에는 정식 이름을 쓰고, 그 뒤 문장에서는 짧게 쓴다
  var IP_SHORT = {
    A: '농림어업', D: '전기·가스·증기 공급업', E: '수도·폐기물·원료재생업', G: '도소매업', H: '운수·창고업', I: '숙박·음식점업', K: '금융·보험업',
    M: '전문·과학·기술 서비스업', N: '사업시설관리·사업지원·임대 서비스업', O: '공공행정·국방·사회보장', Q: '보건·사회복지 서비스업', R: '예술·스포츠·여가 서비스업', S: '협회·수리·개인 서비스업',
    C13: '섬유제품 제조업(의복 제외)', C14: '의복·모피제품 제조업', C15: '가죽·가방·신발 제조업', C16: '목재·나무제품 제조업(가구 제외)', C17: '펄프·종이제품 제조업',
    C18: '인쇄·기록매체 복제업', C19: '석유정제품 제조업', C20: '화학제품 제조업(의약품 제외)', C21: '의약품 제조업', C22: '고무·플라스틱제품 제조업',
    C25: '금속가공제품 제조업(기계·가구 제외)', C26: '전자부품·컴퓨터·통신장비 제조업', C27: '의료·정밀·광학기기 제조업', C29: '기타 기계·장비 제조업',
    C30: '자동차·트레일러 제조업', C34: '산업용 기계·장비 수리업'
  };
  function ipShortInd(code, name) {
    if (IP_SHORT[code]) return IP_SHORT[code];
    var n = String(name || '');
    var m = n.match(/^(.*?);\s*(.+) 제외$/); if (m) n = m[1] + '(' + m[2].replace(/ 및 /g, '·') + ' 제외)';
    return n.replace(/ 및 /g, '·');
  }
  // 지역 분포·순위 문장에 쓰는 하위 지역 이름: 전국은 시도, 시도는 시군구
  function ipSubName(r) { return r.id === '00' ? '시도' : /^\d{2}$/.test(r.id) ? '시군구' : '하위 지역'; }
  function ipRankKind(o) { var k = o.rank && o.rank.kind; return k === '시도' ? '시도별' : k === '5극3특' ? '5극3특 권역별' : o.rank && BY[o.rank.parent] ? BY[o.rank.parent].name + ' 시군구별' : '같은 행정 단위별'; }
  function ipShortReg(r) {
    if (!r || r.level !== 2) return ipName(r);
    var same = (IDX.regions || []).filter(function (x) { return x.level === 2 && x.name === r.name; }).length;
    return same > 1 ? ipName(r) : r.name;
  }
  function won(m) { // 백만 원 → '1억 9,900만 원'·'8,500만 원'(0 이하는 그대로 백만 원)
    if (!(m >= 1)) return fmt(m) + '백만 원';
    var v = Math.round(m * 100), e = Math.floor(v / 10000), r2 = v % 10000;
    return (e ? fmt(e) + '억' + (r2 ? ' ' : '') : '') + (r2 ? fmt(r2) + '만' : '') + ' 원';
  }
  var IP_SMALL = 50; // 종사자가 이보다 적으면 비율(증감률·입지계수)이 몇 명의 변동에도 크게 흔들린다
  function per(o) { return o.Y0 === o.Y1 ? o.Y1 + '년' : o.Y0 + '~' + o.Y1 + '년'; } // 한 해면 '2020년', 여러 해면 '2020~2023년'
  function pc(x) { return fmt(x, 1) + '%'; }
  /* 문장 숫자 규칙: 문장에 보이는 값끼리 서로 맞게 한다(반올림 때문에 생기는 모순 방지) */
  function shown(x, d) { return +fmt(x, d).replace(/,/g, ''); } // 화면에 보이는 값 그대로의 숫자
  function decOf(x) { return x !== 0 && shown(Math.abs(x), 1) === 0 ? 2 : 1; } // 0.0으로 보이면 한 자리 더
  function sgn(x, d) { return shown(Math.abs(x), d) === 0 ? fmt(0, d) : signed(x, d); } // 0에는 부호를 붙이지 않음
  function sgr(x) { return sgn(x, decOf(x)); }
  function pcA(x) { // 비중·변화율(부호 없음, % 포함): 0.0%로 보이면 둘째 자리, 그래도 0이면 '0.01% 미만'
    var a = Math.abs(x); if (a === 0 || shown(a, 1) !== 0) return fmt(a, 1) + '%';
    return shown(a, 2) !== 0 ? fmt(a, 2) + '%' : '0.01% 미만';
  }
  // 두 값을 견줄 때 같은 자릿수로 보여 주고, 보이는 값이 같으면 자릿수를 늘린다. cmp는 보이는 값끼리의 대소
  // 차이(gap)는 반올림 전 값으로 계산해 gk 자리로 반올림한다(예: 1.15% − 0.82% = 0.33%p → 0.3%p)
  function pair(a, b, d, max) {
    var k = Math.max(d, decOf(a), decOf(b)); max = max || 2;
    while (k < max && shown(a, k) === shown(b, k) && a !== b) k++;
    var A = shown(a, k), B = shown(b, k), raw = a - b, gk = d;
    while (gk < 3 && raw !== 0 && shown(Math.abs(raw), gk) === 0) gk++;
    var cmp = A > B ? 1 : A < B ? -1 : 0;
    return { k: k, a: A, b: B, cmp: cmp, gap: cmp ? shown(raw, gk) : 0, gk: gk };
  }
  // 합계가 맞는 정수 반올림(최대 나머지 방식)
  function intSplit(xs, tot) {
    var fl = xs.map(function (x) { return Math.floor(x); }), rest = tot - fl.reduce(function (s, x) { return s + x; }, 0);
    var ord = xs.map(function (x, i) { return [x - Math.floor(x), i]; }).sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; });
    for (var j = 0; j < ord.length && rest > 0; j++, rest--) fl[ord[j][1]]++;
    for (j = ord.length - 1; j >= 0 && rest < 0; j--, rest++) fl[ord[j][1]]--;
    return fl;
  }
  // 변이할당 세 효과를 정수로: 세 값의 합이 실제 증감과 똑같도록
  function ssInt(ns, im, rs, d) { var t = Math.round(d), r = intSplit([ns, im, rs], t); return { ns: r[0], im: r[1], rs: r[2], d: t }; }
  // 순위 문장: 동점은 공동 순위, 비공개 지역이 있으면 '공표된'을 붙인다
  function rankTxt(rk, which) {
    var k = rk && rk[which]; if (!k) return '';
    var some = rk.n < rk.all, unit = rk.kind === '5극3특' ? '5극3특 ' + (some ? '가운데 공표된 ' : '') + rk.n + '곳' : (some ? '공표된 ' : '') + rk.n + '개 ' + rk.kind;
    return unit + ' 중 ' + (rk['t' + which] ? '공동 ' : '') + k + '위';
  }
  function seriesOf(row) { return row ? row[row.length - 1] : null; }
  // 비교 파일의 지역 전체 합계: '0' 행, 없으면 경상북도 사업체조사의 총계 'T' 행, 그것도 없으면 대분류 합
  function cmpTot(d, yi) {
    var row = d['0'] || (d.T && /전체/.test((KSIC && KSIC.T) || '') ? d.T : null);
    if (row) return seriesOf(row)[yi];
    return Object.keys(d).filter(function (k) { return k.length === 1 && k !== 'T' && k !== '@'; }).reduce(function (s, k) { var x = seriesOf(d[k]); return s + (x && x[yi] != null ? x[yi] : 0); }, 0);
  }

  // 한 지역·한 업종의 수치를 모두 계산한다. 비동기: 비교 순위·지역 분포 파일을 함께 읽는다
  function ipCalc(r, code, yq) {
    // 묶음 업종의 시군구 추정에는 소속 시도의 구성비가 필요하다
    if (code === '@' && r.level === 2 && !isGroup(r) && !FILES[r.parent]) return region(r.parent).then(function () { return ipCalc(r, code, yq); });
    var pick = ipDs(r, code, yq.ds);
    if (!pick) return Promise.resolve(null);
    var ds = pick.ds, node = pick.node, ref = refId(ds), ys = IDX.years[ds];
    return (FILES[ref] ? Promise.resolve() : region(ref)).then(function () {
      var b = block(r.id, ds), rb = block(ref, ds), i, n = ys.length, i1 = n - 1, i0, rq0 = yq.y0 || null, rq1 = yq.y1 || null;
      var span = DS[ds].name + ' 공표 연도는 ' + ys[0] + '~' + ys[n - 1] + '년';
      // 기간 검사: 거꾸로 된 기간, 자료가 전혀 없는 기간은 계산하지 않는다
      if (rq0 && rq1 && rq0 > rq1) return { fail: '시작 연도(' + rq0 + '년)가 끝 연도(' + rq1 + '년)보다 늦습니다. 기간을 다시 고르세요.', r: r };
      if ((rq1 && rq1 < ys[0]) || (rq0 && rq0 > ys[n - 1])) return { fail: '요청 기간(' + (rq0 && rq1 && rq0 === rq1 ? rq0 : (rq0 || '') + '~' + (rq1 || '')) + '년)에는 공표된 자료가 없습니다(' + span + '). ' + ys[0] + '~' + ys[n - 1] + '년 사이로 다시 고르세요.', r: r };
      if (rq1) for (i = n - 1; i >= 0; i--) if (ys[i] <= rq1) { i1 = i; break; }
      var want1 = i1;
      while (i1 > 0 && v(b, node, 1, i1) == null) i1--; // 끝 해가 비공개면 앞 해로(알림)
      if (v(b, node, 1, i1) == null || (rq0 && ys[i1] < rq0)) return { fail: ipName(r) + ' ' + jo(node === '0' ? '전체 산업' : kname(node, ds), '은', '는') + ' 요청 기간에 공표된 값이 없습니다(' + span + ').', r: r };
      if (rq0) { i0 = i1; for (i = 0; i <= i1; i++) if (ys[i] >= rq0) { i0 = i; break; } } else i0 = Math.max(0, i1 - (yq.span || 5));
      var want0 = i0;
      while (i0 < i1 && v(b, node, 1, i0) == null) i0++; // 시작 해가 비공개면 뒤 해로(알림). 0은 실제 값이라 그대로 둔다
      var o = { r: r, code: code, ds: ds, node: node, exact: pick.exact, ref: ref, refName: ref === '00' ? '전국' : BY[ref].name, ys: ys, i0: i0, i1: i1, Y0: ys[i0], Y1: ys[i1],
        name: kname(node, ds), req: yq, moved: i0 > want0 ? ys[want0] : null, moved1: i1 < want1 ? ys[want1] : null };
      o.e1 = v(b, node, 1, i1); o.e0 = v(b, node, 1, i0); o.n1 = v(b, node, 0, i1); o.t1 = v(b, '0', 1, i1);
      o.nE1 = v(rb, node, 1, i1); o.nE0 = v(rb, node, 1, i0); o.nT1 = v(rb, '0', 1, i1); o.nT0 = v(rb, '0', 1, i0);
      o.isRef = r.id === ref;
      if (node === '@') {
        o.grp = GRP.codes.slice(); o.gmiss1 = (b.__gmiss || [])[i1] || []; o.gmiss0 = (b.__gmiss || [])[i0] || []; o.ngmiss = (rb.__gmiss || [])[i1] || [];
        var ge = function (bb) { var yr = [], an = {}, sy = {}; for (var k = i0; k <= i1; k++) { var e = (bb.__gest || [])[k] || []; if (e.length) { yr.push(ys[k]); e.forEach(function (x) { an[x.a] = 1; sy[x.sy] = 1; }); } } return yr.length ? { years: yr, anc: Object.keys(an).sort(), sy: Object.keys(sy).map(Number).sort(), src: bb.__gsrc } : null; };
        o.gest = ge(b); o.ngest = ge(rb);
      }
      o.ser = { ys: ys.slice(i0, i1 + 1), a: [], n: [] };
      for (i = i0; i <= i1; i++) { o.ser.a.push(v(b, node, 1, i)); o.ser.n.push(v(rb, node, 1, i)); }
      if (o.e1 != null && o.nE1) o.natSh = o.e1 / o.nE1 * 100;
      if (o.e1 != null && o.t1) o.regSh = o.e1 / o.t1 * 100;
      if (o.nE1 && o.nT1) o.refSh = o.nE1 / o.nT1 * 100;
      o.lq1 = lq(b, rb, node, 1, i1); o.lq0 = lq(b, rb, node, 1, i0);
      var yrs = o.Y1 - o.Y0;
      o.cg = growth(o.e0, o.e1, yrs); o.ncg = growth(o.nE0, o.nE1, yrs); // 시작값 0은 산출 불가, 끝값 0은 −100%
      if (o.cg == null) delete o.cg; if (o.ncg == null) delete o.ncg;
      if (yrs > 0 && o.e0 > 0 && o.nE0 > 0 && o.nT0 > 0 && node !== '0' && !o.isRef) {
        var G = o.nT1 / o.nT0 - 1, g = o.nE1 / o.nE0 - 1, rr = o.e1 / o.e0 - 1;
        o.ss = { ns: o.e0 * G, im: o.e0 * (g - G), rs: o.e0 * (rr - g), d: o.e1 - o.e0, r: rr, g: g };
        o.ssi = ssInt(o.ss.ns, o.ss.im, o.ss.rs, o.ss.d);
      }
      // 하위 업종
      o.kids = kidsOf(b, node).map(function (k) { return [k, v(b, k, 1, i1)]; }).filter(function (x) { return x[1] != null && x[1] > 0; }).sort(function (a, c) { return c[1] - a[1]; });
      if (o.kids.length && o.e1) o.kids.forEach(function (x) { x[2] = shown(x[1] / o.e1 * 100, 1); }); // 비중은 반올림 전 값으로(예: 10.95% → 11.0%)
      // 제조업 생산성(광업·제조업조사)
      var allC = node === '@' ? GRP.codes.every(function (c) { return c.charAt(0) === 'C'; }) : node.charAt(0) === 'C';
      if (allC && FILES[r.id].mmc) {
        var mb = block(r.id, 'mmc'), mrb = block('00', 'mmc'), mc = null;
        for (var c = node; c && c !== '0'; c = parentOf(c)) if (mb[c] && mrb[c]) { mc = c; break; }
        if (mc) {
          var my = IDX.years.mmc, mi = -1;
          for (i = my.length - 1; i >= 0; i--) if (my[i] <= o.Y1 && my[i] >= o.Y0 && v(mb, mc, 2, i) != null) { mi = i; break; }
          if (mi < 0 && node === '@') o.mmcSkip = true;
          if (mi >= 0) o.mmc = { node: mc, name: kname(mc, 'mmc'), Y: my[mi], e: v(mb, mc, 1, mi), ship: v(mb, mc, 2, mi), va: v(mb, mc, 3, mi), nE: v(mrb, mc, 1, mi), nShip: v(mrb, mc, 2, mi), nVa: v(mrb, mc, 3, mi) };
        }
      }
      // 수출(시도·권역·전국): 업종별 수출은 없어 전체 산업·제조업일 때만
      if ((node === '0' || node === 'C') && FILES[r.id].trade && r.level < 2) {
        var tr = FILES[r.id].trade, N0 = FILES['00'].trade, ty = IDX.years.trade, ti = -1, ts = -1;
        for (i = ty.length - 1; i >= 0; i--) if (ty[i] <= o.Y1) { ti = i; break; }
        for (i = 0; i < ty.length; i++) if (ty[i] >= o.Y0) { ts = i; break; }
        if (ti < 0 || ts < 0 || ts > ti || ty[ti] < o.Y0) tr = null;
      }
      if (tr) {
        var sumT = function (t, k) { var s = 0; Object.keys(t.hs).forEach(function (h) { s += t.hs[h][0][k] || 0; }); return s; };
        var top = Object.keys(tr.hs).map(function (h) { return [h, tr.hs[h][0][ti] || 0]; }).sort(function (a, c) { return c[1] - a[1]; }).slice(0, 3);
        o.trade = { Y: ty[ti], Ys: ty[ts], x: sumT(tr, ti), xs: sumT(tr, ts), n: sumT(N0, ti), ns: sumT(N0, ts), top: top.map(function (t) { return [tr.names[t[0]] || t[0], t[1]]; }) };
        var tl = ty.length - 1;
        if (tl > ti) o.trade.L = { Y: ty[tl], x: sumT(tr, tl), px: sumT(tr, tl - 1), n: sumT(N0, tl), pn: sumT(N0, tl - 1), PY: ty[tl - 1] };
      }
      var jobs = [];
      // 같은 단위 지역 가운데 순위
      var par = isGroup(r) ? 'kw' : r.level === 1 ? '00' : r.level === 2 ? r.parent : null;
      // 세분 업종(-x 파일)에는 지역 전체 합계가 없어 기본 파일에서 합계를 함께 읽는다
      if (par && !(ds === 'gbs' && r.level !== 2)) jobs.push(Promise.all([getCmp(ds, par, node), node.length >= 4 ? get(cmpFile(ds, par, '0')).catch(function () { return null; }) : null]).then(function (two) {
        var cmp = two[0], cmpT = two[1] || cmp, rows = [];
        Object.keys(cmp).forEach(function (id) {
          var d = cmp[id], se = seriesOf(d[node]); if (!se || se[i1] == null) return;
          var dt = cmpT[id] || d, tot = cmpTot(dt, i1);
          rows.push({ id: id, e: se[i1], s: tot ? se[i1] / tot : null });
        });
        // 순위는 동점을 같은 순위로 매긴다(1 + 나보다 큰 지역 수)
        var me = rows.filter(function (x) { return x.id === r.id; })[0], k1 = 0, k2 = 0, t1 = 0, t2 = 0;
        if (me) {
          rows.forEach(function (x) { if (x.e > me.e) k1++; else if (x.e === me.e && x.id !== me.id) t1++; });
          if (me.s != null) rows.forEach(function (x) { if (x.s == null) return; if (x.s > me.s) k2++; else if (x.s === me.s && x.id !== me.id) t2++; });
          o.rank = { n: rows.length, all: Object.keys(cmp).length, e: k1 + 1, s: me.s != null ? k2 + 1 : 0, te: t1 > 0, ts: t2 > 0,
            kind: par === '00' ? '시도' : par === 'kw' ? '5극3특' : '시군구', parent: par };
        }
        var refS = o.nE1 && o.nT1 ? o.nE1 / o.nT1 : null;
        o.peers = rows.map(function (x) { return { id: x.id, e: x.e, lq: refS && x.s != null ? x.s / refS : null }; });
      }).catch(function () {}));
      // 시도·권역 안의 분포
      if (r.level === 1 || isGroup(r)) {
        var tries = isGroup(r) ? [['est', '00']] : [['moel', r.id]].concat(r.id === '37' ? [['gbs', '37']] : [], [['mmc', r.id]]);
        var next = function (k) {
          if (k >= tries.length) return Promise.resolve();
          var dsx = tries[k][0];
          return getCmp(dsx, tries[k][1], node === '@' ? '@' : dsx === 'moel' || dsx === 'mmc' ? kAnc(node, Math.min(node.length, 3)) : node).then(function (cmp) {
            var ids = Object.keys(cmp).filter(function (id) { return !isGroup(r) || r.members.indexOf(id) >= 0; });
            var nd = null; for (var c = node; c != null; c = parentOf(c)) { if (ids.some(function (id) { return cmp[id][c]; })) { nd = c; break; } if (c === '0') break; }
            if (!nd || (nd !== node && (k < tries.length - 1 || node === '@'))) return next(k + 1); // 묶음 업종은 상위 업종으로 바꿔 보이지 않는다
            // 분석 기간의 끝 해(그 통계에 없으면 기간 안의 가장 최근 해)로 본다
            var yy = IDX.years[dsx], ky = -1; for (var q = yy.length - 1; q >= 0; q--) if (yy[q] <= o.Y1) { ky = q; break; }
            if (ky < 0 || yy[ky] < o.Y0) return next(k + 1);
            var rows = ids.map(function (id) { var x = cmp[id][nd], se = x && seriesOf(x); return [id, se ? se[ky] : null]; }).filter(function (x) { return x[1] != null && x[1] > 0; }).sort(function (a, c) { return c[1] - a[1]; });
            var sum = rows.reduce(function (s, x) { return s + x[1]; }, 0);
            if (rows.length >= 2 && sum) { rows.forEach(function (x) { x[2] = shown(x[1] / sum * 100, 1); }); o.dist = { ds: dsx, node: nd, Y: yy[ky], rows: rows, sum: sum }; }
          }).catch(function () { return next(k + 1); });
        };
        jobs.push(next(0));
      }
      return Promise.all(jobs).then(function () { return o; });
    });
  }

  // 계산 결과를 문장으로 옮긴다. 개조식(g)과 서술형(p)을 함께 만든다
  function ipWrite(o, P) {
    var R = ipName(o.r), I = o.node === '0' ? '전체 산업' : o.name, ref = o.refName, secs = [], ev = [], src = {}, warn = [], curKey = null;
    ev.push = function (row) { if (!P || !curKey || P[curKey]) Array.prototype.push.call(ev, row); return ev.length; };
    var RI = o.node === '0' ? R : R + ' ' + I;
    var Rs = ipShortReg(o.r), Is = o.node === '0' ? '전체 산업' : o.grp ? o.name : ipShortInd(o.node, o.name);
    var small = o.e1 != null && o.e0 != null ? Math.min(o.e0, o.e1) < IP_SMALL : o.e1 != null && o.e1 < IP_SMALL;
    var qName = null, vq = null, c3 = null, tp = null, si4 = null, sgnR = 0, rk = null, L2 = null, gp = null;
    src[o.ds] = 1;
    var SKEY = { '규모와 위상': 'size', '추이': 'trend', '특화도와 성장성': 'lq', '증감 요인(변이할당분석)': 'ss', '생산성': 'prod', '세부 업종 구성': 'kids', '지역 분포': 'dist', '수출': 'trade' };
    function sec(h) { curKey = SKEY[h.replace(/\(.*$/, '')] || SKEY[h] || null; var s = { h: h, list: [], key: curKey }; if (!P || !curKey || P[curKey]) secs.push(s); return s; }
    function item(s, g, p, sub) { s.list.push({ g: g, p: p, sub: sub || [] }); }
    var dsNote = DS[o.ds].name + ' ' + per(o);
    if (o.grp) { // 묶음 업종: 구성과 비공개로 빠진 업종을 먼저 밝힌다
      var gl = function (cs) { return cs.slice(0, 12).map(kcode).join(', ') + (cs.length > 12 ? ' 외 ' + (cs.length - 12) + '개' : ''); };
      warn.push('‘' + o.name + '’' + jo(o.name, '은', '는').slice(o.name.length) + ' 한국표준산업분류 ' + o.grp.length + '개 업종(' + gl(o.grp) + ')의 값을 더한 묶음 업종임');
      if (o.gmiss1.length || o.gmiss0.length) {
        var gm = o.gmiss1.concat(o.gmiss0.filter(function (c) { return o.gmiss1.indexOf(c) < 0; }));
        warn.push(R + '에서 비공개인 구성 업종 ' + gm.length + '개(' + gl(gm) + ')는 값이 없어 합계에서 빠짐(' + (o.gmiss1.length ? o.Y1 + '년 ' + o.gmiss1.length + '개' : '') + (o.gmiss1.length && o.gmiss0.length ? ', ' : '') + (o.gmiss0.length ? o.Y0 + '년 ' + o.gmiss0.length + '개' : '') + '), 실제 규모보다 작을 수 있음');
      }
      if (o.ngmiss.length) warn.push(o.refName + ' 값에서도 비공개인 구성 업종 ' + o.ngmiss.length + '개(' + gl(o.ngmiss) + ')는 합계에서 빠짐');
      if (o.mmcSkip) warn.push('광업·제조업조사는 구성 업종 가운데 비공개 업종이 있어 묶음 업종의 출하액·부가가치(생산성)는 계산하지 않음');
      var yt = function (a) { var out = [], st0 = a[0], pv = a[0]; for (var q = 1; q <= a.length; q++) { if (a[q] === pv + 1) { pv = a[q]; continue; } out.push(st0 === pv ? st0 + '년' : st0 + '~' + pv + '년'); st0 = pv = a[q]; } return out.join(', '); };
      var sn = function (id) { return id === '00' ? '전국' : BY[id] ? fullName(BY[id]) : id; };
      if (o.gest) warn.push(R + ' 값 가운데 ' + yt(o.gest.years) + '은 일부 구성 업종이 해당 분류 단계로 공표되지 않아, 공표된 상위 업종(' + o.gest.anc.map(kcode).join(', ') + ')의 값에 ' + sn(o.gest.src) + '의 같은 업종 구성비(전국사업체조사 ' + o.gest.sy.join('·') + '년)를 곱해 추정함(추정 연도의 증감은 상위 업종의 증감과 같음)' + (o.r.level === 2 ? '. 시군구 순위·비교도 같은 방식의 추정값으로 견줌' : ''));
      if (o.ngest) warn.push(o.refName + '(기준) 값도 ' + yt(o.ngest.years) + '은 같은 방식으로 추정함(상위 업종 ' + o.ngest.anc.map(kcode).join(', ') + ', 구성비 ' + o.ngest.sy.join('·') + '년)');
      if (o.gest || o.ngest) ev.push(['추정 방식', '상위 업종 × 구성비', '구성 업종 값 ≈ 그 해 공표된 상위 업종 종사자 × (구성 업종 ÷ 상위 업종 종사자, 전국사업체조사 ' + (o.gest || o.ngest).sy.join('·') + '년, ' + sn((o.gest || o.ngest).src) + ')']);
      ev.push(['묶음 구성', o.grp.length + '개 업종', o.grp.map(function (c) { return kcode(c) + ' ' + kname(c, 'est'); }).join(', ')]);
    }
    if (!o.exact) warn.push(jo(kname(o.code, 'est'), '은', '는') + ' ' + R + ' 단위에서 공표되지 않아 상위 업종인 ' + o.name + '(' + kcode(o.node) + ') 기준으로 해석함');
    if (o.moved) warn.push(o.name + '의 ' + o.moved + '~' + (o.Y0 - 1) + '년 값은 ' + DS[o.ds].name + '에서 공표되지 않았거나 비공개라 ' + o.Y0 + '년부터 계산함');
    else if (o.req.y0 && o.req.y0 < o.Y0) warn.push('요청한 시작 연도는 ' + o.req.y0 + '년이나 ' + DS[o.ds].name + ' 자료가 ' + o.ys[0] + '년부터라 ' + o.Y0 + '년부터 계산함');
    if (o.moved1) warn.push(o.name + '의 ' + (o.Y1 + 1 === o.moved1 ? o.moved1 + '년' : (o.Y1 + 1) + '~' + o.moved1 + '년') + ' 값은 ' + DS[o.ds].name + '에서 비공개라 ' + o.Y1 + '년까지 계산함');
    else if (o.req.y1 && o.req.y1 > o.Y1) warn.push('요청한 끝 연도는 ' + o.req.y1 + '년이나 ' + DS[o.ds].name + '의 마지막 공표 연도가 ' + o.Y1 + '년이라 ' + o.Y1 + '년까지 계산함');
    if (o.Y0 === o.Y1) warn.push('분석 기간이 ' + o.Y1 + '년 한 해라 증감·연평균 증가율·변이할당분석은 계산하지 않음');
    if (small && (o.e1 > 0 || o.e0 > 0)) warn.push(RI + jo(RI, '은', '는').slice(RI.length) + ' 종사자가 ' + IP_SMALL + '명 미만인 작은 규모라, 몇 명만 바뀌어도 증감률·입지계수가 크게 움직임(비율보다 인원 기준으로 볼 필요)');

    // 1. 규모와 위상
    var s1 = sec('규모와 위상');
    if (o.e1 === 0) {
      item(s1, o.Y1 + '년 ' + RI + ' 종사자는 0명, 사업체는 ' + fmt(o.n1 || 0) + '개로 집계됨', o.Y1 + '년 ' + RI + '의 종사자는 0명, 사업체는 ' + fmt(o.n1 || 0) + '개로 집계된다.');
      ev.push(['종사자(' + o.Y1 + '년)', '0명', dsNote]);
    } else if (o.e1 != null) {
      rk = rankTxt(o.rank, 'e');
      var shTxt = !o.isRef && o.natSh != null ? ref + ' ' + I + ' 종사자의 ' + pcA(o.natSh) : '', shJo = shTxt ? jo(shTxt, '을', '를') : ''; // '0.01% 미만을' / '0.5%를'
      item(s1, o.Y1 + '년 ' + RI + ' 종사자는 ' + fmt(o.e1) + '명, 사업체는 ' + fmt(o.n1) + '개' + (shTxt ? '로 ' + shJo + ' 차지' : '임') + (rk ? '(' + rk + ')' : ''),
        o.Y1 + '년 ' + RI + '의 종사자는 ' + fmt(o.e1) + '명, 사업체는 ' + fmt(o.n1) + '개' + (shTxt ? '로 ' + shJo + ' 차지' + (rk ? '하며, ' + rk.replace(' 중 ', ' 가운데 ') + '이다.' : '한다.') : rk ? '로 ' + rk.replace(' 중 ', ' 가운데 ') + '이다.' : '로 집계된다.'));
      ev.push(['종사자(' + o.Y1 + '년)', fmt(o.e1) + '명', dsNote]);
      ev.push(['사업체(' + o.Y1 + '년)', fmt(o.n1) + '개', dsNote]);
      R = Rs; I = Is; // 첫 문장(정식 이름) 뒤로는 짧은 이름
    
      if (shTxt) ev.push([ref + ' 대비 비중', pcA(o.natSh), fmt(o.e1) + ' ÷ ' + fmt(o.nE1) + '(' + ref + ' ' + I + ')']);
      if (rk) ev.push(['종사자 순위', rk, ipRankKind(o) + ' ' + o.Y1 + '년 종사자 비교' + (o.rank.te ? '(같은 값은 공동 순위)' : '')]);
      if (o.node !== '0' && o.regSh != null) {
        if (o.isRef || o.refSh == null) { // 기준 지역(전국 등) 자신은 견줄 대상이 없다
          item(s1, '- 전체 종사자(' + fmt(o.t1) + '명) 가운데 ' + I + ' 비중은 ' + pcA(o.regSh),
            '전체 종사자(' + fmt(o.t1) + '명) 가운데 ' + I + jo(I, '이', '가').slice(I.length) + ' ' + jo(pcA(o.regSh), '을', '를') + ' 차지한다.');
        } else {
          var pr = pair(o.regSh, o.refSh, 1);
          var w1 = pr.cmp > 0 ? ['높음', '높다.'] : pr.cmp < 0 ? ['낮음', '낮다.'] : ['같음', '같다.'];
          item(s1, '- ' + R + ' 전체 종사자(' + fmt(o.t1) + '명) 가운데 ' + I + ' 비중은 ' + fmt(pr.a, pr.k) + '%로 ' + ref + ' 평균(' + fmt(pr.b, pr.k) + '%)' + (pr.cmp ? '보다 ' : '과 ') + w1[0],
            R + ' 전체 종사자(' + fmt(o.t1) + '명) 가운데 ' + I + ' 비중은 ' + fmt(pr.a, pr.k) + '%로, ' + ref + ' 평균(' + fmt(pr.b, pr.k) + '%)' + (pr.cmp ? '보다 ' : '과 ') + w1[1]);
        }
        ev.push(['지역 내 비중', pcA(o.regSh), fmt(o.e1) + ' ÷ ' + fmt(o.t1) + '(' + R + ' 전체 산업)']);
      }
    } else warn.push(o.Y1 + '년 ' + RI + ' 종사자는 비공개라 문장에서 제외함');
    if (o.e1 === 0 || o.e1 == null) { R = Rs; I = Is; }

    // 2. 추이
    if (o.e0 != null && o.e1 != null && o.Y1 > o.Y0) {
      var s2 = sec('추이(' + o.Y0 + '~' + o.Y1 + '년)'), d = o.e1 - o.e0, dp = o.e0 ? d / o.e0 * 100 : null, up = d > 0 ? '증가' : d < 0 ? '감소' : '변동 없음';
      var dpt = dp == null || d === 0 || small ? '' : '(' + pcA(dp) + ')';
      if (small) {
        item(s2, '종사자는 ' + o.Y0 + '년 ' + fmt(o.e0) + '명에서 ' + o.Y1 + '년 ' + fmt(o.e1) + '명으로 ' + (d ? fmt(Math.abs(d)) + '명 ' + up : '변동 없음') + '(규모가 작아 증감률은 참고용)',
          '종사자는 ' + o.Y0 + '년 ' + fmt(o.e0) + '명에서 ' + o.Y1 + '년 ' + fmt(o.e1) + '명으로 ' + (d ? fmt(Math.abs(d)) + '명 ' + (d > 0 ? '늘었다.' : '줄었다.') : '변동이 없었다.') + ' 규모가 작아 증감률은 참고 수준으로 보아야 한다.');
      } else
      item(s2, '종사자는 ' + o.Y0 + '년 ' + fmt(o.e0) + '명에서 ' + o.Y1 + '년 ' + fmt(o.e1) + '명으로 ' + (d ? fmt(Math.abs(d)) + '명' + dpt + ' ' + up : '변동 없음') + (o.cg != null ? ', 연평균 증가율 ' + sgr(o.cg) + '%' : o.e0 === 0 && o.e1 > 0 ? '(시작 연도 0명이라 연평균 증가율은 산출하지 않음)' : ''),
        '종사자는 ' + o.Y0 + '년 ' + fmt(o.e0) + '명에서 ' + o.Y1 + '년 ' + fmt(o.e1) + '명으로 ' + (d ? fmt(Math.abs(d)) + '명' + dpt + ' ' + (d > 0 ? '늘었으며' : '줄었으며') : '변동이 없었으며') + (o.cg != null ? ', 연평균 증가율은 ' + sgr(o.cg) + '%를 기록했다.' : o.e0 === 0 && o.e1 > 0 ? '. 시작 연도 값이 0명이라 연평균 증가율은 산출하지 않았다.' : '.'));
      ev.push(['종사자 증감', signed(d) + '명' + (dp == null ? '' : '(' + (d > 0 ? '+' : d < 0 ? '−' : '') + pcA(dp) + ')'), fmt(o.e1) + ' − ' + fmt(o.e0)]);
      if (o.cg != null) ev.push(['연평균 증가율', sgn(o.cg, 2) + '%', '(' + fmt(o.e1) + ' ÷ ' + fmt(o.e0) + ')^(1/' + (o.Y1 - o.Y0) + ') − 1']);
      if (!o.isRef && o.cg != null && o.ncg != null && !small) { // 작은 규모는 증가율 비교·업종 유형을 하지 않는다(몇 명 변동으로 뒤집힘)
        gp = pair(o.cg, o.ncg, 1); // 문장에 보이는 두 증가율로 격차를 잰다
        var more = gp.k > decOf(o.cg) ? '(' + R + ' ' + sgn(gp.a, gp.k) + '%)' : '';
        var gtx = gp.cmp === 0 ? ['같음', '같다.'] : [fmt(Math.abs(gp.gap), gp.gk) + '%p ' + (gp.cmp > 0 ? '높음' : '낮음'), fmt(Math.abs(gp.gap), gp.gk) + '%p ' + (gp.cmp > 0 ? '높다.' : '낮다.')];
        item(s2, '- 같은 기간 ' + ref + ' ' + I + ' 연평균 증가율은 ' + sgn(gp.b, gp.k) + '%' + more + '로, ' + jo(R, '이', '가') + ' ' + gtx[0],
          '같은 기간 ' + ref + ' ' + I + '의 연평균 증가율은 ' + sgn(gp.b, gp.k) + '%' + more + '로, ' + jo(R, '이', '가') + ' ' + gtx[1]);
        ev.push([ref + ' 연평균 증가율', sgn(o.ncg, 2) + '%', '(' + fmt(o.nE1) + ' ÷ ' + fmt(o.nE0) + ')^(1/' + (o.Y1 - o.Y0) + ') − 1']);
        ev.push(['성장격차', (gp.cmp > 0 ? '+' : gp.cmp < 0 ? '−' : '') + fmt(Math.abs(gp.gap), gp.gk) + '%p', '지역 ' + sgn(o.cg, 2) + '% − ' + ref + ' ' + sgn(o.ncg, 2) + '%(반올림 전 값으로 계산)']);
      }
    }

    // 3. 특화도와 성장성(입지계수 구간은 지도 색 구간과 같다: 0.80·0.95·1.05·1.25)
    if (o.node !== '0' && !o.isRef && o.lq1 != null && o.e1 > 0) {
      var s3 = sec('특화도와 성장성'), l = o.lq1; L2 = shown(l, 2); var L0 = o.lq0 != null ? shown(o.lq0, 2) : null;
      var LW = L2 >= 1.25 ? ['보다 높아 특화 업종에 해당', '보다 높아 특화 업종에 해당하며', '보다 높아 특화 업종에 해당한다.']
        : L2 >= 1.05 ? ['보다 다소 높은 수준', '보다 다소 높은 수준이며', '보다 다소 높은 수준이다.']
        : L2 >= 0.95 ? ['과 비슷한 수준', '과 비슷한 수준이며', '과 비슷한 수준이다.']
        : L2 >= 0.8 ? ['보다 다소 낮은 수준', '보다 다소 낮은 수준이며', '보다 다소 낮은 수준이다.']
        : ['보다 크게 낮은 수준', '보다 크게 낮은 수준이며', '보다 크게 낮은 수준이다.'];
      var rk2 = rankTxt(o.rank, 's');
      if (small) LW = LW.map(function (x, k) { return k === 2 ? x.replace(/\.$/, '(규모가 작아 참고).') : x + '(규모가 작아 참고)'; });
      item(s3, '입지계수(LQ)는 ' + euro(fmt(l, 2)) + ' ' + ref + ' 평균(1.00)' + LW[0] + (rk2 ? '(' + rk2 + ')' : ''),
        '입지계수(LQ)는 ' + euro(fmt(l, 2)) + ' ' + ref + ' 평균(1.00)' + (rk2 ? LW[1] + ', 입지계수 순위는 ' + rk2.replace(' 중 ', ' 가운데 ') + '이다.' : LW[2]));
      ev.push(['입지계수(' + o.Y1 + '년)', fmt(l, 2), '(' + fmt(o.e1) + '/' + fmt(o.t1) + ') ÷ (' + fmt(o.nE1) + '/' + fmt(o.nT1) + ')']);
      if (rk2) ev.push(['입지계수 순위', rk2, ipRankKind(o) + ' ' + o.Y1 + '년 입지계수 비교' + (o.rank.ts ? '(같은 값은 공동 순위)' : '')]);
      if (L0 != null && o.Y1 > o.Y0) {
        var a0 = fmt(L0, 2), a1 = fmt(L2, 2);
        item(s3, '- ' + o.Y0 + '년 ' + (L0 === L2 ? jo(a0, '과', '와') + ' 같은 수준을 유지' : a0 + '에서 ' + o.Y1 + '년 ' + euro(a1) + ' ' + (L2 > L0 ? '상승' : '하락')),
          (L0 === L2 ? o.Y0 + '년(' + a0 + ')과 같은 수준을 유지했다.' : o.Y0 + '년 ' + a0 + '에서 ' + o.Y1 + '년 ' + euro(a1) + ' ' + (L2 > L0 ? '높아졌다.' : '낮아졌다.')));
      }
      // 업종 유형: 입지계수 1.00과 성장격차 0%p로 나눈다(보이는 값 기준). '특화'(1.25 이상)와 헷갈리지 않게 '집적'으로 부른다
      if (gp && gp.cmp !== 0) {
        var hi = L2 >= 1, mid = L2 >= 0.95 && L2 < 1.05, gu = gp.cmp > 0, q = mid ? (gu ? 4 : 5) : hi ? (gu ? 0 : 1) : (gu ? 2 : 3), A = gp.a, B2 = gp.b;
        var QN = ['집적 우위·성장 우위', '집적 우위·성장 열위', '집적 열위·성장 우위', '집적 열위·성장 열위', '집적 평균·성장 우위', '집적 평균·성장 열위'];
        var how = '(연평균 ' + R + ' ' + sgn(A, gp.k) + '%, ' + ref + ' ' + sgn(B2, gp.k) + '%' + (A < 0 && B2 < 0 ? (gu ? ', 감소 폭이 더 작음' : ', 감소 폭이 더 큼') : A >= 0 && B2 < 0 ? ', ' + jo(ref, '은', '는') + ' 줄었으나 ' + jo(R, '은', '는') + ' 늘어남' : A < 0 && B2 >= 0 ? ', ' + jo(ref, '은', '는') + ' 늘었으나 ' + jo(R, '은', '는') + ' 줄어듦' : '') + ')';
        var lqTx = mid ? '입지계수가 ' + jo(ref, '과', '와') + ' 비슷한 수준(0.95~1.05)' : hi ? '입지계수가 1.00 이상' : '입지계수가 1.00 미만';
        var QG = [lqTx + '이고 종사자 증가율도 ' + ref + '보다 높아' + how + ' 현재의 강점이 유지되고 있음',
          lqTx + '이나 종사자 증가율이 ' + ref + '보다 낮아' + how + ' 경쟁력 점검이 필요함',
          lqTx + '이나 종사자 증가율이 ' + ref + '보다 높아' + how + ' 성장 잠재력 검토가 필요함',
          lqTx + '이고 종사자 증가율도 ' + ref + '보다 낮음' + how,
          lqTx + '이고 종사자 증가율이 ' + ref + '보다 높아' + how + ' 집적 확대 여부를 지켜볼 필요가 있음',
          lqTx + '이고 종사자 증가율이 ' + ref + '보다 낮음' + how];
        var QP = [lqTx + '이고 종사자 증가율도 ' + ref + '보다 높아' + how + ' 현재의 강점이 유지되고 있다.',
          lqTx + '이나 종사자 증가율이 ' + ref + '보다 낮아' + how + ' 경쟁력 점검이 필요하다.',
          lqTx + '이나 종사자 증가율이 ' + ref + '보다 높아' + how + ' 성장 잠재력을 검토할 필요가 있다.',
          lqTx + '이고 종사자 증가율도 ' + ref + '보다 낮다' + how + '.',
          lqTx + '이고 종사자 증가율이 ' + ref + '보다 높아' + how + ' 집적 확대 여부를 지켜볼 필요가 있다.',
          lqTx + '이고 종사자 증가율이 ' + ref + '보다 낮다' + how + '.'];
        item(s3, '입지계수와 성장격차 기준으로 ‘' + QN[q] + '’ 유형에 해당: ' + QG[q],
          '입지계수와 성장격차 기준으로는 ‘' + QN[q] + '’ 유형에 해당한다. ' + QP[q]);
        qName = QN[q];
        ev.push(['업종 유형', QN[q], '입지계수 ' + fmt(L2, 2) + ', 성장격차 ' + (gu ? '+' : '−') + fmt(Math.abs(gp.gap), gp.gk) + '%p']);
      }
    }

    // 4. 변이할당(세 효과는 합이 실제 증감과 같게 정수로 나눔)
    if (o.ss) {
      si4 = o.ssi;
      var s4 = sec('증감 요인(변이할당분석)'), ss = o.ss, Rn = function (x) { return x === 0 ? '0' : signed(x); };
      var NG = o.ref === '00' ? '국가성장효과' : '기준지역(' + ref + ') 성장효과'; // 기준 지역이 경상북도이면 국가성장효과라 부르지 않는다
      var gr = pair(ss.r * 100, ss.g * 100, 1, 3); sgnR = si4.rs > 0 ? 1 : si4.rs < 0 ? -1 : 0;
      // 지역할당효과는 같은 업종의 기준 지역 증감률과의 차이일 뿐 원인을 보여 주지 않으므로, 관측 사실만 쓴다
      // 효과가 0명이어도 증감률이 다를 수 있다(기준 종사자가 적어 차이가 1명이 안 되면 정수로 나눌 때 0명)
      var small = !sgnR && gr.a !== gr.b, dirS = gr.a > gr.b ? '보다 높았' : '보다 낮았';
      var rsCmp = o.Y0 + '~' + o.Y1 + '년 같은 업종 종사자 증감률(' + R + ' ' + sgn(gr.a, gr.k) + '%)이 ' + ref + '(' + sgn(gr.b, gr.k) + '%)' + (sgnR > 0 ? '보다 높았' : sgnR < 0 ? '보다 낮았' : small ? dirS + '지만' : jo(ref, '과', '와').slice(ref.length) + ' 같았');
      var rsHow = small ? rsCmp + ' ' + o.Y0 + '년 종사자(' + fmt(o.e0) + '명)가 적어 그 차이가 1명에 못 미치기 때문' : rsCmp + '기 때문';
      var rsP = small ? rsCmp + ' ' + o.Y0 + '년 종사자(' + fmt(o.e0) + '명)가 적어 그 차이가 1명에 못 미친다는 뜻이다.' : rsCmp + '다는 뜻이다.' + (sgnR ? ' 차이가 생긴 원인은 이 계산만으로는 알 수 없어 별도 확인이 필요하다.' : '');
      var rsEnd = [sgnR ? '(차이의 원인은 별도 확인 필요)' : '', ''];
      var rsHead = sgnR > 0 ? ['지역할당효과가 양(+)인 것은 ', '지역할당효과가 양(+)이라는 것은 '] : sgnR < 0 ? ['지역할당효과가 음(−)인 것은 ', '지역할당효과가 음(−)이라는 것은 '] : ['지역할당효과가 0인 것은 ', '지역할당효과가 0이라는 것은 '];
      var imT = si4.im > 0 ? ['산업구조효과가 양(+)인 것은 이 업종이 ' + ref + '에서 전 산업 평균보다 빠르게 성장했기 때문', '산업구조효과가 양(+)인 것은 이 업종이 ' + ref + '에서 전 산업 평균보다 빠르게 성장했기 때문이다.']
        : si4.im < 0 ? ['산업구조효과가 음(−)인 것은 이 업종이 ' + ref + '에서 전 산업 평균보다 더디게 성장했거나 감소했기 때문', '산업구조효과가 음(−)인 것은 이 업종이 ' + ref + '에서 전 산업 평균보다 더디게 성장했거나 감소했기 때문이다.']
        : ['산업구조효과가 0인 것은 이 업종이 ' + ref + '에서 전 산업과 같은 비율로 변했기 때문', '산업구조효과가 0인 것은 이 업종이 ' + ref + '에서 전 산업과 같은 비율로 변했기 때문이다.'];
      var rsLine = sgnR > 0 ? ['같은 업종의 ' + ref + ' 흐름보다 양호함', '같은 업종의 ' + ref + ' 흐름보다 양호했다.'] : sgnR < 0 ? ['같은 업종의 ' + ref + ' 흐름보다 부진함', '같은 업종의 ' + ref + ' 흐름보다 부진했다.'] : small ? ['같은 업종의 ' + ref + ' 흐름과 사람 수로는 차이가 없음', '같은 업종의 ' + ref + ' 흐름과 사람 수로는 차이가 없었다.'] : ['같은 업종의 ' + ref + ' 흐름과 같음', '같은 업종의 ' + ref + ' 흐름과 같았다.'];
      item(s4, '종사자 증감 ' + Rn(si4.d) + '명 가운데 지역할당효과는 ' + Rn(si4.rs) + '명으로, ' + rsLine[0],
        '종사자 증감 ' + Rn(si4.d) + '명 가운데 지역할당효과는 ' + Rn(si4.rs) + '명으로, ' + rsLine[1]);
      item(s4, o.Y0 + '~' + o.Y1 + '년 종사자 증감(' + Rn(si4.d) + '명)은 ' + NG + ' ' + Rn(si4.ns) + '명, 산업구조효과 ' + Rn(si4.im) + '명, 지역할당효과 ' + Rn(si4.rs) + '명으로 분해됨',
        o.Y0 + '~' + o.Y1 + '년 종사자 증감(' + Rn(si4.d) + '명)을 나누면 ' + NG + ' ' + Rn(si4.ns) + '명, 산업구조효과 ' + Rn(si4.im) + '명, 지역할당효과 ' + Rn(si4.rs) + '명으로 나뉜다.',
        [[rsHead[0] + rsHow + rsEnd[0], rsHead[1] + rsP], imT]);
      ev.push([NG, Rn(si4.ns) + '명', fmt(o.e0) + ' × ' + ref + ' 전 산업 증가율 ' + sgn((o.nT1 / o.nT0 - 1) * 100, 2) + '%']);
      ev.push(['산업구조효과', Rn(si4.im) + '명', fmt(o.e0) + ' × (' + ref + ' 업종 증가율 − 전 산업 증가율)']);
      ev.push(['지역할당효과', Rn(si4.rs) + '명', fmt(o.e0) + ' × (지역 업종 증가율 − ' + ref + ' 업종 증가율)']);
    }

    // 5. 제조업 생산성
    var m = o.mmc;
    if (m && m.ship != null && m.va != null && m.e) {
      src.mmc = 1;
      var pv = null, s5 = sec('생산성(' + m.Y + '년, 광업·제조업조사' + (o.isRef ? '' : ', 전국 대비') + (m.node !== o.node ? ', 상위 업종 기준' : '') + ')'), vp = m.va / m.e, nvp = m.nVa / m.nE, vr = m.va / m.ship * 100, nvr = m.nVa / m.nShip * 100;
      var MI = m.node === 'C' ? '제조업' : m.name;
      if (m.node !== o.node) warn.push('광업·제조업조사는 ' + R + '에서 ' + (o.node.length > m.node.length ? '이 업종까지 내려가 공표되지 않아' : '이 업종이 공표되지 않아') + ' 생산성은 상위 업종인 ' + MI + ' 기준임');
      var shS = !o.isRef ? '으로 전국의 각각 ' + pcA(m.ship / m.nShip * 100) + ', ' + jo(pcA(m.va / m.nVa * 100), '을', '를') + ' 차지' : '임';
      item(s5, m.Y + '년 ' + R + ' ' + MI + ' 출하액은 ' + money(m.ship) + ', 부가가치는 ' + money(m.va) + shS,
        m.Y + '년 ' + R + ' ' + MI + '의 출하액은 ' + money(m.ship) + ', 부가가치는 ' + money(m.va) + (!o.isRef ? '으로 전국의 각각 ' + pcA(m.ship / m.nShip * 100) + ', ' + jo(pcA(m.va / m.nVa * 100), '을', '를') + ' 차지한다.' : '으로 집계된다.'));
      if (!o.isRef) {
        var vpS = shown(vp, 0), nvpS = shown(nvp, 0); vq = nvpS > 0 && vpS > 0 ? fmt(vpS / nvpS * 100, 0) : '–'; // 보이는 두 값으로 비율
        item(s5, '- 종사자 1인당 부가가치는 ' + won(vpS) + '으로 전국(' + won(nvpS) + ')의 ' + vq + '% 수준',
          '종사자 1인당 부가가치는 ' + won(vpS) + '으로 전국(' + won(nvpS) + ')의 ' + vq + '% 수준이다.');
        pv = pair(vr, nvr, 1); var w5 = pv.cmp > 0 ? ['보다 높음', '보다 높다.'] : pv.cmp < 0 ? ['보다 낮음', '보다 낮다.'] : ['과 같음', '과 같다.'];
        item(s5, '- 부가가치율(부가가치 ÷ 출하액)은 ' + fmt(pv.a, pv.k) + '%로 전국(' + fmt(pv.b, pv.k) + '%)' + w5[0],
          '부가가치율(부가가치 ÷ 출하액)은 ' + fmt(pv.a, pv.k) + '%로 전국(' + fmt(pv.b, pv.k) + '%)' + w5[1]);
      }
      ev.push(['출하액(' + m.Y + '년)', money(m.ship), '광업·제조업조사 ' + MI]);
      ev.push(['부가가치(' + m.Y + '년)', money(m.va), '광업·제조업조사 ' + MI]);
      ev.push(['1인당 부가가치', fmt(vp, 1) + '백만 원', '부가가치 ' + fmt(m.va) + '백만 원 ÷ 종사자 ' + fmt(m.e) + '명']);
      ev.push(['부가가치율', pv ? fmt(pv.a, pv.k) + '%' : pc(vr), '부가가치 ' + fmt(m.va) + '백만 원 ÷ 출하액 ' + fmt(m.ship) + '백만 원']);
    } else if (m && (m.ship == null || m.va == null)) warn.push(m.Y + '년 ' + R + ' ' + m.name + ' 출하액·부가가치는 비공개라 문장에서 제외함');

    // 6. 세부 업종 구성(비중은 반올림 전 값으로 계산해 반올림)
    if (o.kids.length >= 2 && o.e1) {
      var s6 = sec('세부 업종 구성'), kk = o.kids.slice(0, 3), lv = o.grp ? '구성 업종' : LEVEL_OF(o.kids.map(function (x) { return x[0]; }));
      var lst = kk.map(function (x) { return ipShortInd(x[0], kname(x[0], o.ds)) + '(' + fmt(x[2], 1) + '%)'; }).join(', ');
      var kh = o.node === '0' ? '산업 대분류별 종사자는 ' : o.grp ? I + '의 구성 업종별 종사자는 ' : I + '의 ' + lv + '별 종사자는 ';
      item(s6, kh + lst + ' 순으로 많음', kh + lst + ' 순으로 많다.');
      kk.forEach(function (x) { ev.push([kname(x[0], o.ds) + ' 비중', fmt(x[2], 1) + '%', fmt(x[1]) + ' ÷ ' + fmt(o.e1)]); });
    }

    // 7. 지역 분포(비중과 상위 3곳 합은 반올림 전 값으로 계산)
    if (o.dist) {
      src[o.dist.ds] = 1;
      var s7 = sec('지역 분포'), dd = o.dist, top3 = dd.rows.slice(0, 3);
      var lst2 = top3.map(function (x) { return (BY[x[0]] ? BY[x[0]].name : x[0]) + '(' + fmt(x[2], 1) + '%)'; }).join(', ');
      var dI = dd.node === '0' ? '전체 산업' : kname(dd.node, dd.ds);
      var subN = ipSubName(o.r);
      item(s7, dd.Y + '년 ' + DS[dd.ds].name + ' 기준 ' + R + '의 ' + dI + ' 종사자는 ' + lst2 + ' 순으로 많음',
        dd.Y + '년 ' + DS[dd.ds].name + ' 기준으로 ' + R + '의 ' + dI + ' 종사자는 ' + lst2 + ' 순으로 많다.');
      c3 = shown(top3.reduce(function (s, x) { return s + x[1]; }, 0) / dd.sum * 100, 1); // 반올림 전 값의 합으로
      if (dd.rows.length > 3) item(s7, '- 상위 3개 ' + jo(subN, '이', '가') + ' ' + fmt(c3, 1) + '% 차지', '상위 3개 ' + jo(subN, '이', '가') + ' ' + fmt(c3, 1) + '%를 차지한다.');
      if (dd.rows.length > 3) ev.push(['상위 3개 ' + subN + ' 비중', fmt(c3, 1) + '%', DS[dd.ds].name + ' ' + dd.Y + '년, 값이 공표된 ' + subN + ' 합계 ' + fmt(dd.sum) + '명 대비']);
    }

    // 8. 수출
    var t = o.trade;
    if (t && t.x) {
      src.trade = 1;
      var s8 = sec('수출(' + t.Y + '년, 관세청' + (o.r.id !== '00' ? ', 전국 대비' : '') + ')'), xb = function (x) { return x >= 1e5 ? fmt(x / 1e5, 1) + '억 달러' : fmt(x / 1e3, 1) + '백만 달러'; };
      var tg = growth(t.xs, t.x, t.Y - t.Ys), ntg = growth(t.ns, t.n, t.Y - t.Ys);
      var tl = t.top.map(function (x) { return x[0] + '(' + pcA(x[1] / t.x * 100) + ')'; }).join(', ');
      item(s8, t.Y + '년 ' + R + ' 수출액은 ' + xb(t.x) + (o.r.id !== '00' ? '로 전국의 ' + jo(pcA(t.x / t.n * 100), '을', '를') + ' 차지하며' : '이며') + ', 주요 품목은 ' + tl,
        t.Y + '년 ' + R + '의 수출액은 ' + xb(t.x) + (o.r.id !== '00' ? '로 전국의 ' + jo(pcA(t.x / t.n * 100), '을', '를') + ' 차지하며' : '이며') + ', 주요 품목은 ' + tl + '이다.');
      if (tg != null) {
        tp = o.r.id !== '00' && ntg != null ? pair(tg, ntg, 1) : null;
        item(s8, '- ' + t.Ys + '~' + t.Y + '년 연평균 수출 증가율 ' + (tp ? sgn(tp.a, tp.k) : sgr(tg)) + '%' + (tp ? '(전국 ' + sgn(tp.b, tp.k) + '%)' : ''),
          t.Ys + '~' + t.Y + '년 연평균 수출 증가율은 ' + (tp ? sgn(tp.a, tp.k) + '%로 전국(' + sgn(tp.b, tp.k) + '%)' + (tp.cmp > 0 ? '보다 높다.' : tp.cmp < 0 ? '보다 낮다.' : '과 같다.') : sgr(tg) + '%이다.'));
      }
      ev.push(['수출액(' + t.Y + '년)', xb(t.x), '관세청 시도별 품목별 수출입실적 합계']);
      if (t.L && t.L.px) {
        var lg = (t.L.x / t.L.px - 1) * 100, lgn = t.L.pn ? (t.L.n / t.L.pn - 1) * 100 : null;
        item(s8, '- 참고(분석 기간 뒤 최신 자료): ' + t.L.Y + '년 수출액은 ' + xb(t.L.x) + '로 ' + t.L.PY + '년보다 ' + pcA(lg) + ' ' + (lg >= 0 ? '증가' : '감소') + (lgn != null && o.r.id !== '00' ? '(전국 ' + sgn(lgn, 1) + '%)' : ''),
          '참고로 분석 기간 뒤 최신 자료인 ' + t.L.Y + '년 수출액은 ' + xb(t.L.x) + '로 ' + t.L.PY + '년보다 ' + pcA(lg) + ' ' + (lg >= 0 ? '늘었다' : '줄었다') + (lgn != null && o.r.id !== '00' ? '(전국 ' + sgn(lgn, 1) + '%).' : '.'));
        ev.push(['수출액(' + t.L.Y + '년, 최근)', xb(t.L.x), t.L.PY + '년 ' + xb(t.L.px) + ' 대비 ' + sgn(lg, 1) + '%']);
        src.tradeL = t.L.Y;
      }
    }

    // 핵심 요약(맨 앞)과 데이터로 본 점검 과제(맨 뒤): 본문에 보인 값만 다시 쓴다
    var on = function (k) { return !P || !!P[k]; }, sm = { h: '핵심 요약', list: [], key: 'sum' };
    var hasT = o.e0 != null && o.e1 != null && o.Y1 > o.Y0, dT = hasT ? o.e1 - o.e0 : 0;
    if (on('size') && o.e1 > 0)
      item(sm, '규모: ' + o.Y1 + '년 종사자 ' + fmt(o.e1) + '명' + (!o.isRef && o.natSh != null ? ', ' + ref + '의 ' + pcA(o.natSh) : '') + (rk ? '(' + rk + ')' : ''),
        o.Y1 + '년 종사자는 ' + fmt(o.e1) + '명' + (!o.isRef && o.natSh != null ? '으로 ' + ref + ' 같은 업종의 ' + jo(pcA(o.natSh), '을', '를') + ' 차지한다.' : ' 규모다.'));
    if (on('trend') && hasT) {
      var tw = dT > 0 ? '증가' : dT < 0 ? '감소' : '변동 없음';
      if (small || o.cg == null) item(sm, '추세: ' + per(o) + ' ' + (dT ? fmt(Math.abs(dT)) + '명 ' + tw : tw), per(o) + ' 동안 ' + (dT ? fmt(Math.abs(dT)) + '명 ' + (dT > 0 ? '늘었다.' : '줄었다.') : '변동이 없었다.'));
      else item(sm, '추세: ' + per(o) + ' 연평균 ' + sgr(o.cg) + '%' + (gp ? (gp.cmp === 0 ? ', ' + ref + '과 같음' : ', ' + ref + '보다 ' + fmt(Math.abs(gp.gap), gp.gk) + '%p ' + (gp.cmp > 0 ? '높음' : '낮음')) : ''),
        per(o) + ' 연평균 증가율은 ' + sgr(o.cg) + '%' + (gp ? (gp.cmp === 0 ? '로 ' + ref + '과 같다.' : '로 ' + ref + '보다 ' + fmt(Math.abs(gp.gap), gp.gk) + '%p ' + (gp.cmp > 0 ? '높다.' : '낮다.')) : '를 기록했다.'));
    }
    if (on('lq') && L2 != null) {
      var lw = L2 >= 1.25 ? '특화' : L2 >= 1.05 ? '평균보다 다소 높음' : L2 >= 0.95 ? '평균 수준' : L2 >= 0.8 ? '평균보다 다소 낮음' : '평균보다 크게 낮음';
      item(sm, '특화도: 입지계수 ' + fmt(o.lq1, 2) + '(' + lw + ')' + (qName ? ', ‘' + qName + '’ 유형' : ''),
        '입지계수는 ' + fmt(o.lq1, 2) + '(' + lw + ')' + (qName ? '이며 ‘' + qName + '’ 유형에 속한다.' : '로 나타났다.'));
    }
    if (on('prod') && vq && vq !== '–') item(sm, '생산성: 1인당 부가가치가 전국의 ' + vq + '% 수준', '1인당 부가가치는 전국의 ' + vq + '% 수준으로 나타났다.');
    if (on('trade') && t && t.x && o.r.id !== '00') item(sm, '수출: ' + t.Y + '년 전국의 ' + pcA(t.x / t.n * 100) + (tp ? ', 연평균 증가율은 전국' + (tp.cmp > 0 ? '보다 높음' : tp.cmp < 0 ? '보다 낮음' : '과 같음') : ''),
      t.Y + '년 수출은 전국의 ' + jo(pcA(t.x / t.n * 100), '을', '를') + ' 차지하고' + (tp ? ' 연평균 증가율은 전국' + (tp.cmp > 0 ? '보다 높다.' : tp.cmp < 0 ? '보다 낮다.' : '과 같다.') : ' 있다.'));
    if (small && o.e1 > 0) item(sm, '주의: 종사자 ' + IP_SMALL + '명 미만의 소규모 업종으로, 비율보다 인원 기준으로 볼 필요', '종사자 ' + IP_SMALL + '명 미만의 소규모 업종이라 비율보다 인원 기준으로 보는 것이 바람직하다.');
    if (sm.list.length >= 2) secs.unshift(sm);
    var im = { h: '점검 과제(통계 분석 결과로, 현장 확인 필요)', list: [], key: 'impl' };
    var gapT = gp && gp.cmp ? fmt(Math.abs(gp.gap), gp.gk) + '%p' : '';
    if (on('lq') && on('trend') && L2 != null && gp && gp.cmp) {
      if (L2 >= 1.05 && gp.cmp > 0) item(im, '집적도와 성장률이 모두 ' + ref + '보다 높아(입지계수 ' + fmt(o.lq1, 2) + ', 증가율 ' + gapT + ' 높음) 현재 강점을 이어 갈 기반을 갖춤',
        '집적도와 성장률이 모두 ' + ref + '보다 높아(입지계수 ' + fmt(o.lq1, 2) + ', 증가율 ' + gapT + ' 높음) 현재 강점을 이어 갈 기반을 갖추고 있다.');
      if (L2 >= 1.05 && gp.cmp < 0) item(im, '집적도는 ' + ref + ' 평균보다 높으나 종사자 증가율이 ' + ref + '보다 ' + gapT + ' 낮아 경쟁력 점검이 필요함',
        '집적도는 ' + ref + ' 평균보다 높으나 종사자 증가율이 ' + ref + '보다 ' + gapT + ' 낮아 경쟁력을 점검할 필요가 있다.');
      if (L2 < 0.95 && gp.cmp > 0) item(im, '집적도는 ' + ref + ' 평균보다 낮으나 종사자 증가율이 ' + ref + '보다 ' + gapT + ' 높아 육성 가능성 검토가 필요함',
        '집적도는 ' + ref + ' 평균보다 낮으나 종사자 증가율이 ' + ref + '보다 ' + gapT + ' 높아 육성 가능성을 검토할 필요가 있다.');
    }
    if (on('lq') && on('prod') && L2 != null && L2 >= 1.25 && vq && vq !== '–' && +vq.replace(/,/g, '') < 90)
      item(im, '특화 업종이나 1인당 부가가치가 전국의 ' + vq + '% 수준에 그쳐 고부가가치화(생산성 향상)가 과제임',
        '특화 업종이나 1인당 부가가치가 전국의 ' + vq + '% 수준에 그쳐 고부가가치화(생산성 향상)가 과제이다.');
    if (on('ss') && si4 && sgnR < 0 && !small)
      item(im, '종사자 증감이 같은 업종의 ' + ref + ' 흐름에 못 미쳐(지역할당효과 ' + signed(si4.rs) + '명) 원인 확인이 필요함',
        '종사자 증감이 같은 업종의 ' + ref + ' 흐름에 못 미쳤으므로(지역할당효과 ' + signed(si4.rs) + '명) 원인을 확인할 필요가 있다.');
    if (on('dist') && c3 != null && c3 > 70 && o.dist && o.dist.rows.length > 3)
      item(im, '종사자의 ' + fmt(c3, 1) + '%가 상위 3개 ' + ipSubName(o.r) + '에 집중되어 특정 지역 의존도가 높음', '종사자의 ' + fmt(c3, 1) + '%가 상위 3개 ' + ipSubName(o.r) + '에 집중되어 특정 지역 의존도가 높다.');
    if (on('trade') && tp && tp.cmp < 0)
      item(im, '연평균 수출 증가율이 ' + sgn(tp.a, tp.k) + '%로 전국(' + sgn(tp.b, tp.k) + '%)보다 낮아 수출 경쟁력 점검이 필요함',
        '연평균 수출 증가율이 ' + sgn(tp.a, tp.k) + '%로 전국(' + sgn(tp.b, tp.k) + '%)보다 낮아 수출 경쟁력도 함께 점검할 필요가 있다.');
    if (small && o.e1 > 0) item(im, '규모가 작아 소수 사업체의 변화가 결과를 좌우하므로 개별 사업체 동향 확인이 필요함',
      '규모가 작아 소수 사업체의 변화가 결과를 좌우하므로 개별 사업체 동향을 함께 확인할 필요가 있다.');
    if (im.list.length) secs.push(im);

    var srcs = [];
    var dY = function (k) { return o.ds === k ? ' ' + per(o) : o.dist && o.dist.ds === k ? ' ' + o.dist.Y + '년(지역 분포)' : ''; };
    if (src.est) srcs.push(DS_SRC.est + ' ' + per(o) + (o.Y1 === 2024 ? '(2024년 확정치)' : ''));
    if (src.gbs && (o.ds === 'gbs' || !P || P.dist)) srcs.push(DS_SRC.gbs + dY('gbs'));
    if (src.moel && (o.ds === 'moel' || !P || P.dist)) srcs.push(DS_SRC.moel + dY('moel'));
    if (src.mmc && (!P || P.prod)) srcs.push(DS_SRC.mmc + (m ? ' ' + m.Y + '년' : ''));
    if (src.trade && (!P || P.trade)) srcs.push('관세청 「시도별 품목별 수출입실적」' + (t ? ' ' + (t.Ys === (src.tradeL || t.Y) ? t.Y : t.Ys + '~' + (src.tradeL || t.Y)) + '년' : ''));
    var basis = '판단 기준: 입지계수는 1.25 이상 특화, 1.05~1.25 다소 높음, 0.95~1.05 평균과 비슷, 0.80~0.95 다소 낮음, 0.80 미만 크게 낮음. 업종 유형은 입지계수 1.00과 성장격차 0%p를 기준으로 구분. 성장격차는 지역과 ' + ref + '의 연평균 증가율 차이. 변이할당분석은 분석 업종 전체를 하나의 업종으로 계산하며, 세 효과의 합이 실제 증감과 같도록 정수로 배분. 지역할당효과는 같은 업종의 기준 지역 증감률과의 차이이며 차이의 원인을 설명하지는 않음. 연평균 증가율은 시작 연도 값이 0이면 산출하지 않고, 끝 연도 값이 0이면 −100%로 표시. 같은 값은 공동 순위. 증가율 차이와 비중은 반올림 전 값으로 계산한 뒤 반올림하므로, 본문에 표시된 두 값의 차와 끝자리가 다를 수 있음.';
    return { title: RI + (o.node === '0' ? ' 산업' : '') + ' 분석(' + per(o) + ')', secs: secs, ev: ev, src: srcs, basis: basis, warn: warn, o: o };
  }

  // 보고서 그림: 'fig' 자리에 화면의 그래프 카드를 문서용 그림(흰 바탕)으로 바꿔 넣는다
  // 휴대폰: 좁은 화면의 그래프는 세로로 길고 좁아 문서에 작게 들어간다. 보고서 그림을 그리는 동안만 화면을 PC 폭으로 넓혀 그래프를 PC 배치로 다시 그린 뒤 되돌린다
  function wideLayout(fn) {
    if (window.innerWidth >= 700) return fn();
    var de = document.documentElement, y = window.scrollY, st2 = document.createElement('style'), cover = el('div', 'rep-cover');
    st2.textContent = 'html.rep-wide body{width:1180px!important;min-width:1180px!important}';
    cover.setAttribute('role', 'status'); var msg = el('p', null, '보고서를 만드는 중입니다. 그래프를 문서용으로 다시 그리고 있습니다…'); cover.appendChild(msg);
    (function place() { if (!cover.isConnected && cover.parentNode === null && msg._on) return; msg._on = 1; var vv = window.visualViewport; if (vv) { msg.style.left = (vv.offsetLeft + 24) + 'px'; msg.style.top = (vv.offsetTop + vv.height / 2 - 40) + 'px'; msg.style.width = (vv.width - 48) + 'px'; } requestAnimationFrame(place); })();
    document.head.appendChild(st2); document.body.appendChild(cover); de.classList.add('rep-wide'); window.dispatchEvent(new Event('resize'));
    function back() { de.classList.remove('rep-wide'); st2.remove(); cover.remove(); window.dispatchEvent(new Event('resize')); setTimeout(function () { window.scrollTo(0, y); }, 350); }
    return new Promise(function (r) { setTimeout(r, 1600); }).then(settle).then(fn).then(function (x) { back(); return x; }, function (e) { back(); throw e; });
  }
  // 넓은 화면으로 다시 그리면 카드가 새로 만들어지는 화면이 있어, 제목과 순서로 같은 카드를 다시 찾는다
  function cardKey(c) {
    var ttl = function (x) { var h = x.querySelector('h4, h3'); return h ? h.textContent.replace(/\s+/g, ' ').trim() : ''; };
    var sel = c.tagName.toLowerCase() + (c.classList.contains('chart-card') ? '.chart-card' : ''), t = ttl(c);
    var same = function () { return Array.prototype.filter.call(document.querySelectorAll(sel), function (x) { return x.offsetParent !== null && ttl(x) === t; }); };
    var i = same().indexOf(c);
    return function () { var l = same(); return l[Math.max(0, Math.min(i, l.length - 1))] || null; };
  }
  function figBlocks(blocks) {
    var n = 0;
    blocks.forEach(function (b) { if (b.t === 'fig' && b.card && b.card.isConnected) { b.no = ++n; b.find = cardKey(b.card); } });
    return wideLayout(function () { return lightTheme(function () {
      return Promise.all(blocks.map(function (b) {
        if (b.t !== 'fig' || !b.no) return Promise.resolve([b.t === 'fig' ? null : b]);
        var card = b.card.isConnected && b.card.offsetParent !== null ? b.card : b.find();
        if (!card) return Promise.resolve([]);
        return cardImage(card, { bare: true }).then(function (im) {
          var out = [{ t: 'cap', text: '[그림 ' + b.no + '] ' + (b.title || im.title) }, { t: 'img', blob: im.blob, w: im.w, h: im.h }];
          if (b.note) out.push({ t: 'fn', text: '주: ' + b.note.replace(/[.\s]+$/, '') });
          var srcTxt = String(b.src || '').replace(/^\s*자료\s*:\s*/, '').replace(/[.\s]+$/, '');
          if (srcTxt) out.push({ t: 'fs', text: '자료: ' + srcTxt });
          (b.read || []).forEach(function (x) { out.push({ t: 'b', text: '○ ' + repTxt(x) }); }); // 그래프 읽기
          return out;
        }, function () { return []; });
      })).then(function (parts) { return [].concat.apply([], parts).filter(Boolean); });
    }); });
  }
  // 화면 카드에 보고서용 설명이 없을 때: 자료 줄에서 '기관 「통계명」 연도'만 남긴다(화면 조작 안내는 버림)
  function repFallback(c) {
    var t = Array.prototype.map.call(c.querySelectorAll('p.src'), function (x) { return x.textContent; }).join(' ');
    var m = t.match(/자료\s*:\s*([^.;]*?「[^」]+」[^.;]*)/);
    return { note: '', src: m ? m[1].replace(/\((공공데이터포털|국가통계포털)[^)]*\)/g, '').replace(/\s+/g, ' ').trim() : '', y: null };
  }
  function settle() { // 다시 그린 그래프가 다 그려질 때까지
    return new Promise(function (res) { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(function () { requestAnimationFrame(function () { res(); }); }, 700); }); }); });
  }
  // 분석 화면 전체 → 한글 보고서: 요약 문장 + 화면의 모든 그래프(문서용 흰 바탕) + 근거 수치
  function regionReport(r) {
    var code = st.node || '0', keep = { y0: st.y0, y1: st.y1 }, moved = false;
    function restore() { if (moved) { st.y0 = keep.y0; st.y1 = keep.y1; rerender(); } }
    return ipCalc(r, code, { y0: st.y0, y1: st.y1, span: st.span, ds: st.ds }).then(function (o) {
      var rp = o && !o.fail ? ipWrite(o, null) : null, Yb = rp ? rp.o.Y1 : null, d = new Date(), today = d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
      // 그래프도 요약과 같은 분석 기간으로 다시 그려 담는다(보고서 안 기준연도를 하나로)
      if (rp && (st.y0 !== rp.o.Y0 || st.y1 !== rp.o.Y1)) { st.y0 = rp.o.Y0; st.y1 = rp.o.Y1; moved = true; rerender(); }
      return settle().then(function () {
        var I = code === '0' ? '' : ' ' + kname(code, 'est'), title = fullName(r) + (code === '0' ? ' 산업' : ' ' + indT(I.slice(1))) + ' 분석 보고서';
        var B = [rp ? repCover([rp], title, '본문 뒤') : { t: 'cover', title: title, sub: '', rows: [['분석 지역', fullName(r)], ['작성', '박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr), ' + today]], foot: ['※ 사이트 분석 화면의 그래프와 해설을 정리한 자료'] }];
        if (rp) {
          B.push({ t: 'h', lv: 1, text: 'Ⅰ. 분석 요약' });
          B.push({ t: 'box', text: '⇒ ' + repLead(rp, false) });
          rp.warn.forEach(function (w) { B.push({ t: 'fn', text: '※ ' + w.replace(/[.\s]+$/, '') }); });
          rp.secs.forEach(function (sx) {
            B.push({ t: 'h', text: '□ ' + sx.h });
            sx.list.forEach(function (it) { if (it.g.indexOf('- ') === 0) B.push({ t: 's', text: it.g }); else B.push({ t: 'b', text: '○ ' + it.g }); it.sub.forEach(function (x) { B.push({ t: 's', text: '- ' + x[0] }); }); });
          });
          B.push({ t: 'fs', text: '자료: ' + rp.src.map(srcTbl).join('; ') });
        } else B.push({ t: 'fn', text: '※ 분석 요약을 작성할 수 없어 화면의 그래프와 해설만 수록' + (o && o.fail ? '(사유: ' + String(o.fail).replace(/[.\s]+$/, '') + ')' : '') });
        var no = rp ? 1 : 0, RN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'];
        // 요약 문장 바로 뒤에 그 근거(수치와 계산식), 이어서 그래프
        if (rp && rp.ev.length) { B.push({ t: 'h', lv: 1, text: RN[no++] + '. 본문 수치의 근거와 계산식' }); B.push({ t: 'tcap', text: '본문 수치의 근거' }); B.push({ t: 'table', head: ['항목', '값', '계산식·자료'], widths: [3, 2.2, 5], rows: rp.ev }); B.push({ t: 'fn', text: rp.basis }); B.push({ t: 'fs', text: '자료: ' + rp.src.map(srcTbl).join('; ') }); }
        var body = document.getElementById('rx-body');
        var cards = Array.prototype.slice.call((body || document).querySelectorAll('.chart-card')).filter(function (c) { return c.offsetParent && !c.closest('.ip-card') && c.querySelector('.chart svg, .map-box svg'); });
        var main = [], late = [];
        cards.forEach(function (c) {
          var m = c._rep || repFallback(c), h = c.querySelector('h4');
          (Yb && m.y && m.y !== Yb ? late : main).push({ t: 'fig', card: c, title: h ? h.textContent : '', src: m.src, note: m.note, read: c._read });
        });
        if (main.length || late.length) {
          B.push({ t: 'h', lv: 1, text: RN[no++] + '. 그래프로 본 ' + fullName(r) });
          main.forEach(function (f) { B.push(f); });
          if (late.length) {
            B.push({ t: 'h', text: '□ 참고: 기준 시점이 다른 자료' });
            B.push({ t: 'fn', text: '※ 아래 자료는 공표 주기가 달라 ' + Yb + '년이 아닌 각 자료의 기준 시점(그림 아래 ‘자료’ 줄)으로 작성' });
            late.forEach(function (f) { B.push(f); });
          }
        }
        evidence(B, $('#rx-body') || null); // 화면 핵심 숫자 칸의 계산식·출처·기준 시점
        return Promise.all([chkLoad(), rp ? repCross(rp) : null]).then(function (a) {
          verifyBlocks(B, RN[no++] + '. 수치 검증', a[1], a[0]);
          return figBlocks(numTbl(B)).then(hwpxBlob).then(function (b) { saveBlob(b, fileName(title + (rp ? '(' + per(rp.o) + ')' : '')) + '.hwpx'); });
        });
      });
    }).then(restore, function (e) { restore(); throw e; });
  }
  function ipFigures(box, rp) {
    var o = rp.o, R = ipName(o.r), I = o.node === '0' ? '전체 산업' : o.name, figs = {}, grid = el('div', 'charts ip-figs'); box.appendChild(grid);
    var srcEst = DS[o.ds].org + ' 「' + DS[o.ds].name + '」';
    function fc(key, title, sub, draw, srcLine, note, y) { var c = card(grid, null, title, sub, key === 'trend' || key === 'lq' || key === 'dist'); chartBox(c, draw); src(c, '자료: ' + srcLine); rmeta(c, note, srcLine, y); figs[key] = { card: c, title: title, src: srcLine, note: note }; return c; }
    if (o.ser && o.ser.ys.length > 1 && o.ser.a.some(function (x) { return x != null; }))
      fc('trend', R + ' ' + I + ' 종사자 추이(' + o.Y0 + '~' + o.Y1 + '년)', '첫해 = 100인 지수, ' + o.refName + ' 같은 업종과 비교', function (bx) {
        lines(bx, [{ title: I + ' 종사자(' + o.Y0 + '년=100)', a: o.ser.a, b: o.ser.n, fmt: function (x) { return fmt(x) + '명'; } }], o.ser.ys, { aName: R, bName: o.refName, aria: R + ' ' + I + ' 종사자 추이' });
      }, srcEst + ' ' + o.Y0 + '~' + o.Y1 + '년', o.Y0 + '년 = 100 기준 지수, 비교 대상은 ' + o.refName + ' 같은 업종', o.Y1);
    var pl = (o.peers || []).filter(function (x) { return x.lq != null && BY[x.id]; }).sort(function (a, b) { return b.lq - a.lq; });
    if (pl.length >= 3 && !o.isRef && o.node !== '0') {
      var show = pl.length > 20 ? pl.slice(0, 20) : pl, ax = axis(show[0].lq, 4);
      var lqAll = o.rank && o.rank.kind === '시도' ? 17 : o.rank && o.rank.kind === '5극3특' ? 8 : 0, lqPart = lqAll && pl.length < lqAll ? ', 값이 공표된 ' + pl.length + '개 ' + (lqAll === 17 ? '시도' : '권역') + '만 표시' : '';
      fc('lq', ipRankKind(o) + ' ' + I + ' 입지계수(' + o.Y1 + '년)', '1.00보다 크면 ' + o.refName + '보다 이 업종 비중이 높음, 주황색 막대는 ' + R, function (bx) {
        V.barChart(bx, show.map(function (x) { return { label: BY[x.id].short || BY[x.id].name, value: x.lq, cls: x.id === o.r.id ? 'm-a' : 'm-m', strong: x.id === o.r.id, aria: BY[x.id].name + ' ' + fmt(x.lq, 2), tip: { title: BY[x.id].name, rows: [['입지계수', fmt(x.lq, 2)], ['종사자', fmt(x.e) + '명']] } }; }), { max: ax.max, ticks: ax.ticks, ref: 1, tickFmt: function (x) { return fmt(x, 1); }, valFmt: function (x) { return fmt(x, 2); }, aria: '지역별 입지계수' });
      }, srcEst + ' ' + o.Y1 + '년', '1.00보다 크면 ' + o.refName + '보다 이 업종 비중이 높음, 주황색 막대는 ' + R + lqPart + (pl.length > 20 ? ', 입지계수 상위 20곳' : ''), o.Y1);
    }
    if (o.ss) {
      var NGf = o.ref === '00' ? '국가성장효과' : '기준지역(' + o.refName + ') 성장효과';
      fc('ss', R + ' ' + I + ' 종사자 증감 분해(' + o.Y0 + '~' + o.Y1 + '년, 변이할당분석)', '실제 증감 = ' + NGf + ' + 산업구조효과 + 지역할당효과', function (bx) {
        divBars(bx, [['실제 증감', o.ssi.d], [NGf, o.ssi.ns], ['산업구조효과', o.ssi.im], ['지역할당효과', o.ssi.rs]].map(function (x) { return { label: x[0], value: x[1], tip: { title: x[0], rows: [['종사자', (x[1] ? signed(x[1]) : '0') + '명']] } }; }), { fmt: function (x) { return (x ? signed(x) : '0') + '명'; }, aria: '변이할당분석' });
      }, srcEst + ' ' + o.Y0 + '~' + o.Y1 + '년', '실제 증감 = ' + NGf + ' + 산업구조효과 + 지역할당효과(분석 업종 전체를 하나의 업종으로 계산, 세 효과의 합이 실제 증감과 같도록 정수로 배분)', o.Y1);
    }
    if (o.kids && o.kids.length >= 2 && o.e1) {
      var kk = o.kids.slice(0, 10), axk = axis(kk[0][1], 4);
      fc('kids', R + ' ' + I + ' 세부 업종별 종사자(' + o.Y1 + '년)', (o.grp ? '구성 업종' : LEVEL_OF(o.kids.map(function (x) { return x[0]; }))) + ' 상위 ' + kk.length + '개, 괄호는 ' + I + ' 전체 대비 비중', function (bx) {
        V.barChart(bx, kk.map(function (x) { var nm = kname(x[0], o.ds); return { label: (nm.length > 18 ? nm.slice(0, 17) + '…' : nm) + ' (' + fmt(x[1] / o.e1 * 100, 1) + '%)', value: x[1], cls: 'm-b', aria: nm + ' ' + fmt(x[1]) + '명', tip: { title: nm + ' (' + kcode(x[0]) + ')', rows: [['종사자', fmt(x[1]) + '명'], ['비중', fmt(x[1] / o.e1 * 100, 1) + '%']] } }; }), { max: axk.max, ticks: axk.ticks, tickFmt: compact, valFmt: fmt, aria: '세부 업종별 종사자' });
      }, srcEst + ' ' + o.Y1 + '년', '종사자 상위 ' + kk.length + '개 ' + (o.grp ? '구성 업종' : LEVEL_OF(o.kids.map(function (x) { return x[0]; }))) + ', 괄호는 ' + I + ' 전체 대비 비중', o.Y1);
    }
    if (o.dist && o.dist.rows.length >= 2) {
      var dr = o.dist.rows.slice(0, 15), axd = axis(dr[0][1], 4), dI = o.dist.node === '0' ? '전체 산업' : kname(o.dist.node, o.dist.ds);
      var sN = ipSubName(o.r);
      fc('dist', R + ' ' + sN + '별 ' + dI + ' 종사자(' + o.dist.Y + '년)', DS[o.dist.ds].name + ' 기준, 괄호는 값이 공표된 ' + sN + ' 합계 대비 비중', function (bx) {
        V.barChart(bx, dr.map(function (x) { var nm = BY[x[0]] ? BY[x[0]].name : x[0]; return { label: nm + ' (' + fmt(x[1] / o.dist.sum * 100, 1) + '%)', value: x[1], cls: 'm-b', aria: nm + ' ' + fmt(x[1]) + '명', tip: { title: nm, rows: [['종사자', fmt(x[1]) + '명']] } }; }), { max: axd.max, ticks: axd.ticks, tickFmt: compact, valFmt: fmt, aria: '하위 지역별 종사자' });
      }, DS[o.dist.ds].org + ' 「' + DS[o.dist.ds].name + '」 ' + o.dist.Y + '년', (o.dist.rows.length > 15 ? '종사자 상위 15개 ' + sN + ', ' : '') + '괄호는 값이 공표된 ' + sN + ' 합계 대비 비중', o.dist.Y);
    }
    rp.figs = figs;
  }
  function ipText(rep, style) {
    var L = [rep.title, ''];
    rep.secs.forEach(function (s, i) {
      L.push(style === 'g' ? '□ ' + s.h : (i + 1) + '. ' + s.h);
      if (style === 'g') s.list.forEach(function (it) {
        L.push(it.g.indexOf('- ') === 0 ? '  ' + it.g : '○ ' + it.g);
        it.sub.forEach(function (x) { L.push('  - ' + x[0]); });
      });
      else L.push(s.list.map(function (it) { return [it.p].concat(it.sub.map(function (x) { return x[1]; })).join(' '); }).join(' '));
      L.push('');
    });
    (rep.extra || []).forEach(function (x, k) { L.push(style === 'g' ? '□ ' + x.h : (rep.secs.length + k + 1) + '. ' + x.h); x.lines.forEach(function (t) { L.push('○ ' + t); }); L.push('자료: ' + x.src, ''); });
    L.push('자료: ' + rep.src.join('; '));
    L.push(rep.basis);
    return L.join('\n');
  }

  function ipRender(box, rep, style) {
    box.textContent = '';
    var c = el('section', 'chart-card wide ip-card'); box.appendChild(c);
    var top = el('div', 'card-top'); top.appendChild(el('h4', null, rep.title)); c.appendChild(top);
    rep.warn.forEach(function (w) { c.appendChild(el('p', 'note warn', w)); });
    var doc = el('div', 'ip-doc' + (style === 'g' ? ' ip-g' : ' ip-p')); c.appendChild(doc);
    rep.secs.forEach(function (s, i) {
      doc.appendChild(el('h5', null, style === 'g' ? '□ ' + s.h : (i + 1) + '. ' + s.h));
      if (style === 'g') {
        var ul = el('ul', 'ip-o'); doc.appendChild(ul);
        var lastLi = null;
        s.list.forEach(function (it) {
          if (it.g.indexOf('- ') === 0 && lastLi) { var sub = lastLi.querySelector('ul') || lastLi.appendChild(el('ul', 'ip-d')); sub.appendChild(el('li', null, it.g.slice(2))); return; }
          lastLi = el('li', null, it.g); ul.appendChild(lastLi);
          if (it.sub.length) { var su = el('ul', 'ip-d'); it.sub.forEach(function (x) { su.appendChild(el('li', null, x[0])); }); lastLi.appendChild(su); }
        });
      } else {
        doc.appendChild(el('p', null, s.list.map(function (it) { return [it.p].concat(it.sub.map(function (x) { return x[1]; })).join(' '); }).join(' ')));
      }
    });
    doc.appendChild(el('p', 'ip-src', '자료: ' + rep.src.join('; ')));
    doc.appendChild(el('p', 'ip-src', rep.basis));
    if (!rep.noFig) { c.appendChild(el('h5', 'ip-fh', '그래프')); ipFigures(c, rep); }
    var bar = el('div', 'ip-bar'); c.appendChild(bar);
    var cp = el('button', 'csv', '문장 복사'); cp.type = 'button'; bar.appendChild(cp);
    cp.addEventListener('click', function () {
      var txt = ipText(rep, style), done = function () { cp.textContent = '복사했습니다'; setTimeout(function () { cp.textContent = '문장 복사'; }, 1800); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function () { fallback(); });
      else fallback();
      function fallback() { var ta = el('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { /* 무시 */ } document.body.removeChild(ta); }
    });
    var goA = el('button', 'csv', '분석 화면에서 보기'); goA.type = 'button'; bar.appendChild(goA);
    goA.addEventListener('click', function () { st.ds = rep.o.ds; st.node = rep.o.node; st.lvl = null; st.mm = 'lq'; go(rep.o.r.id); });
    var det = el('details', 'ip-ev'); det.appendChild(el('summary', null, '본문 수치의 근거와 계산식 ' + rep.ev.length + '개'));
    table(det, ['항목', '값', '계산식·자료'], rep.ev.map(function (x) { return { cells: x }; }), { text: 3, page: 40 });
    var ef = el('div', 'rx-foot'); det.appendChild(ef);
    csvButton(ef, rep.title.replace(/[\s()~]+/g, '_') + '_근거수치', ['항목', '값', '계산식·자료'], function () { return rep.ev; });
    c.appendChild(det);
  }

  /* ───── 산업분류별 분석: 대분류·중분류·소분류·세분류·세세분류 단계를 골라 그 단계의 모든 업종 값을 한 화면에 ───── */
  var KLV = [[1, '대분류'], [3, '중분류'], [4, '소분류'], [5, '세분류'], [6, '세세분류']];
  var LQ_EDGES = [0.5, 0.8, 0.95, 1.05, 1.25, 2];
  var kst = { rid: '37', ds: null, lv: 6, dae: '', y0: null, y1: null, sort: 'e', q: '', sel: null, mode: 'one', gsel: [], gname: '', gest: true, cmp: { set: 'auto', ids: [] } }; // mode: one(분류 단계로 한 범위) · multi(여러 업종 골라 합산·나란히), cmp: 견줄 지역 // dae: 확대한 업종(대·중·소·세분류 코드, 비우면 전체 산업), y0·y1: 분석 기간(비우면 마지막 해와 그 5년 전)
  function kAnc(c, len) { return len === 1 ? c.charAt(0) : c.slice(0, len); }
  function kLevels(b) { var h = {}; Object.keys(b).forEach(function (c) { if (c !== '0' && c.charAt(0) !== '_') h[c.length] = 1; }); return KLV.filter(function (l) { return h[l[0]]; }); }
  function kDsList(rid) { return ['est', 'mmc', 'gbs', 'moel'].filter(function (d) { return FILES[rid] && FILES[rid][d]; }); }
  function kLvName(n) { var f = KLV.filter(function (l) { return l[0] === n; })[0]; return f ? f[1] : ''; }
  /* 업종 고르기 칸: 대분류 → 중분류 → 소분류 → 세분류 → 세세분류(그 자료에 있는 단계만) + 이름·코드 찾기(세세분류까지)
     o { b: 업종 자료, ds, cur: 지금 업종('' 또는 '0'은 전체 산업), onPick(코드, 비우면 전체 산업), find: 찾기 칸, fid: 찾기 목록 id } */
  function kCodes(b) { return Object.keys(b || {}).filter(function (c) { return /^[A-Z]([0-9]{2,5})?$/.test(c); }); }
  function kCascade(host, o) {
    var b = o.b, ds = o.ds, cur = o.cur && o.cur !== '0' && o.cur !== '@' ? o.cur : '', lvs = kLevels(b);
    var wrap = el('div', 'kc'); host.appendChild(wrap);
    var row = el('div', 'wz-lv kc-lv kc-n' + lvs.length); wrap.appendChild(row);
    var chain = [];
    lvs.forEach(function (l, li) {
      var parent = li === 0 ? '0' : chain[li - 1];
      var lab = el('label', 'wz-sel'); lab.appendChild(el('span', null, (li + 1) + '. ' + l[1])); var sel = el('select'); lab.appendChild(sel); row.appendChild(lab);
      sel.setAttribute('aria-label', l[1] + ' 고르기');
      var c0 = cur && cur.length >= l[0] && b[kAnc(cur, l[0])] ? kAnc(cur, l[0]) : '';
      chain.push(c0 || null);
      if (!parent) { sel.disabled = true; sel.appendChild(new Option('위 단계를 먼저 고르세요', '')); return; }
      var opts = kidsOf(b, parent).filter(function (c) { return c.length === l[0] && /^[A-Z]/.test(c); }).sort();
      sel.appendChild(new Option(li === 0 ? '전체 산업' : '— ' + kname(parent, ds) + ' 전체 —', ''));
      opts.forEach(function (c) { sel.appendChild(new Option(kcode(c) + ' ' + kname(c, ds), c)); });
      sel.value = c0; if (c0) lab.classList.add('on');
      if (!opts.length) { sel.textContent = ''; sel.appendChild(new Option('이 자료에는 아래 단계가 없습니다', '')); sel.disabled = true; }
      sel.addEventListener('change', function () { o.onPick(sel.value || (li === 0 ? '' : parent)); });
    });
    if (o.find !== false) {
      var fr = el('div', 'wz-find kc-find'), fi = el('input'), dl = el('datalist'); dl.id = o.fid || 'kc-list'; fi.type = 'search'; fi.setAttribute('list', dl.id);
      fi.placeholder = '업종 이름이나 코드로 바로 찾기(' + (lvs.length ? lvs[lvs.length - 1][1] : '세세분류') + '까지) — 예: 반도체, 26111, 자동차 차체'; fi.setAttribute('aria-label', '업종 이름이나 코드로 찾기');
      var lab2 = {}, all = kCodes(b).sort();
      all.forEach(function (c) { var t = kcode(c) + ' ' + kname(c, ds) + ' · ' + kLvName(c.length); lab2[t] = c; dl.appendChild(new Option(t)); });
      var pick = function () {
        var q = fi.value.trim(); if (!q) return;
        var c = lab2[q], nq = norm(q), code = q.replace(/\s+/g, '').toUpperCase();
        if (!c) c = all.filter(function (k) { return kcode(k) === code; })[0];
        if (!c && /^[0-9]+$/.test(code)) c = all.filter(function (k) { return kcode(k).indexOf(code) === 0; }).sort(function (a, z) { return a.length - z.length; })[0];
        if (!c) c = all.filter(function (k) { return norm(kname(k, ds)).indexOf(nq) >= 0; }).sort(function (a, z) { return a.length - z.length || (a < z ? -1 : 1); })[0];
        if (c) { fi.value = ''; o.onPick(c); } else { fi.value = ''; fi.placeholder = '‘' + q + '’ 업종이 이 자료에 없습니다. 다른 이름이나 코드로 찾아 보세요'; }
      };
      fi.addEventListener('change', pick);
      fi.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); pick(); } });
      fr.appendChild(fi); fr.appendChild(dl); wrap.appendChild(fr);
    }
    return wrap;
  }
  /* 산업분류별 분석 기간: [시작 칸, 끝 칸]. 비어 있으면 마지막 해(또는 고른 끝 해)와 그 5년 전, 시작과 끝은 적어도 한 해 차이 */
  var KPRE = [[1, '최근 1년'], [3, '3년'], [5, '5년'], [10, '10년'], [0, '전체']];
  function kSpan(ys, y0, y1) {
    var n = ys.length, i1 = n - 1, i0, i;
    if (y1) { i1 = 0; for (i = n - 1; i >= 0; i--) if (ys[i] <= y1) { i1 = i; break; } }
    i0 = Math.max(0, i1 - 5);
    if (y0) { i0 = i1; for (i = 0; i <= i1; i++) if (ys[i] >= y0) { i0 = i; break; } }
    if (i0 >= i1 && i1 > 0) i0 = i1 - 1;
    return [i0, i1];
  }
  function kPre(ys) { var n = ys.length; return KPRE.filter(function (p) { return !p[0] || p[0] < n - 1; }); }
  function kRange(ys) { var n = ys.length; return function (v) { return v ? [Math.max(0, n - 1 - v), n - 1] : [0, n - 1]; }; }
  function kPerVal(ys, y0, y1) { // 카드 조건 칸 값('p5' 빠른 단추 또는 '2019-2024')
    var sp = kSpan(ys, y0, y1), n = ys.length, P = kPre(ys);
    if (sp[1] === n - 1) { if (sp[0] === 0) return 'p0'; var hit = P.filter(function (p) { return p[0] && n - 1 - p[0] === sp[0]; })[0]; if (hit) return 'p' + hit[0]; }
    return ys[sp[0]] + '-' + ys[sp[1]];
  }
  function kPerSet(ys, pv) { // 카드·기간 칸 값 → {y0, y1}(끝이 마지막 해면 y1은 비움)
    var n = ys.length, m = /^p(\d+)$/.exec(pv || ''), a, z;
    if (m) { var r = kRange(ys)(+m[1]); a = ys[r[0]]; z = ys[r[1]]; }
    else { var ab = String(pv || '').split('-'); a = +ab[0]; z = +ab[1]; if (!a || !z) return null; if (a > z) { var t = a; a = z; z = t; } }
    if (a === z) { var j = ys.indexOf(a); if (j > 0) a = ys[j - 1]; else if (j >= 0 && j < n - 1) z = ys[j + 1]; }
    return { y0: a, y1: z === ys[n - 1] ? null : z };
  }
  function kHash(rid) { // 주소: 지역/단계/범위[/y=시작-끝][/m=여러 업종/gn=묶음 이름/ge=0][/cs=견줄 지역/ci=지역들]
    var x = [];
    if (kst.y0 || kst.y1) x.push('y=' + (kst.y0 || '') + '-' + (kst.y1 || ''));
    if (kst.mode === 'multi') { x.push('m=' + kst.gsel.map(kcode).join('.')); if (kst.gname) x.push('gn=' + encodeURIComponent(kst.gname)); if (kst.gest === false) x.push('ge=0'); }
    if (kst.ds && kDsList(rid || kst.rid)[0] !== kst.ds) x.push('d=' + kst.ds);
    if (kst.cmp && kst.cmp.set !== 'auto') { x.push('cs=' + kst.cmp.set); if (kst.cmp.set === 'own' && kst.cmp.ids.length) x.push('ci=' + kst.cmp.ids.join('.')); }
    return 'analysis/ksic/' + (rid || kst.rid) + '/' + kst.lv + '/' + (kst.dae || (x.length ? '0' : '')) + (x.length ? '/' + x.join('/') : ''); // 업종 범위가 없으면 '0'(전체 산업)
  }
  var KMS = {}; // 여러 업종 고르기 칸의 펼침·찾기 상태
  function kSetGrp() { var cs = kst.gsel || []; grpSet(cs, kst.gname || (cs.length === 1 ? kname(cs[0], 'est') : ''), kst.gest !== false); }
  function kGrpLab() { var n = kst.gsel.length; return n ? (kst.gname ? '‘' + kst.gname + '’ ' : '') + '업종 ' + n + '개' + (n > 1 ? ' 합산' : '') : '업종 미선택'; }
  /* 계산 엔진: 지역·통계·업종(여러 개, 대~세세분류 어느 단계든)·기간 → 합계(묶음 '@')·사업체·지역 안 비중·입지계수·연평균 증가율·지역할당효과,
     업종별 값과 ※(비공개 제외·보완 추정·미공표). 묶음 구성(GRP)은 부르는 쪽이 q.codes로 맞춰 둔다 */
  function kAgg(q) {
    var ds = q.ds, b = block(q.rid, ds), ref = refId(ds), rb = block(ref, ds), ys = IDX.years[ds] || [], sp = kSpan(ys, q.y0, q.y1), i0 = sp[0], i1 = sp[1], isRef = q.rid === ref, sel = q.codes || [];
    var A = { ok: false, rid: q.rid, ds: ds, ref: ref, isRef: isRef, ys: ys, i0: i0, i1: i1 };
    var g = b && b['@'], ng = rb && rb['@'];
    if (!g || !g[1]) return A;
    var gs = g[1], ngs = ng ? ng[1] : null, e1 = gs[i1], j0 = i0; while (j0 < i1 && gs[j0] == null) j0++;
    var e0 = gs[j0], yrs = ys[i1] - ys[j0], t1 = v(b, '0', 1, i1), nt1 = v(rb, '0', 1, i1), ne1 = ngs ? ngs[i1] : null, ne0 = ngs ? ngs[j0] : null, n1 = g[0] ? g[0][i1] : null;
    A.ok = true; A.g = g; A.gs = gs; A.ngs = ngs; A.e1 = e1; A.j0 = j0; A.e0 = e0; A.yrs = yrs; A.t1 = t1; A.nt1 = nt1; A.ne1 = ne1; A.ne0 = ne0; A.n1 = n1;
    A.cg = yrs > 0 ? growth(e0, e1, yrs) : null; A.ncg = yrs > 0 && ngs ? growth(ne0, ne1, yrs) : null;
    A.sh = e1 != null && t1 ? e1 / t1 * 100 : null; A.nsh = !isRef && e1 != null && ne1 ? e1 / ne1 * 100 : null;
    A.lq = !isRef && e1 != null && t1 && ne1 && nt1 ? (e1 / t1) / (ne1 / nt1) : null;
    A.rs = !isRef && yrs > 0 && e0 > 0 && e1 != null && ne0 > 0 && ne1 != null ? e0 * ((e1 / e0 - 1) - (ne1 / ne0 - 1)) : null;
    A.miss1 = (b.__gmiss || [])[i1] || []; A.est1 = (b.__gest || [])[i1] || []; A.est0 = (b.__gest || [])[j0] || [];
    var pubK = {}; function pub(len, yi) { var k = len + '|' + yi; if (!(k in pubK)) pubK[k] = kCodes(b).some(function (x) { return x.length === len && v(b, x, 1, yi) != null; }); return pubK[k]; }
    A.parts = sel.map(function (c) {
      var has = !!b[c], pb = pub(c.length, i1), se = has ? b[c][1] : null, x1 = se ? se[i1] : (pb ? 0 : null), k0 = i0;
      while (se && k0 < i1 && se[k0] == null) k0++;
      var nr = rb && rb[c] ? rb[c][1] : null, up = sel.filter(function (p) { return p !== c && isAnc(p, c); })[0] || null;
      return { c: c, name: kname(c, ds), lvn: kLvName(c.length), e1: x1, n1: has && b[c][0] ? b[c][0][i1] : (pb ? 0 : null), st: !pb ? '미공표' : has && x1 == null ? '비공개' : null, up: up,
        gsh: x1 != null && e1 && !up ? x1 / e1 * 100 : null, sh: x1 != null && t1 ? x1 / t1 * 100 : null, lq: !isRef && has && x1 != null ? lq(b, rb, c, 1, i1) : null,
        cg: se && k0 < i1 ? growth(se[k0], x1, ys[i1] - ys[k0]) : null, y0: ys[k0], x0: se ? se[k0] : null, ncg: nr && se && k0 < i1 ? growth(nr[k0], nr[i1], ys[i1] - ys[k0]) : null };
    });
    return A;
  }
  /* 견줄 지역 값: 같은 단위 자동·17개 시도·5극3특 권역·시군구는 비교 파일, 직접 고른 지역은 지역 자료에서. code는 업종 코드나 묶음('@') */
  function kCmpRows(code, ds, i0, i1, rid0, cmp0) {
    var R1 = BY[rid0 || kst.rid], CM = cmp0 || kst.cmp, set = CM.set, ys = IDX.years[ds], rb = block(refId(ds), ds), ne = v(rb, code, 1, i1), nt = v(rb, '0', 1, i1);
    var lqOf = function (e, t) { return e != null && t && ne && nt ? (e / t) / (ne / nt) : null; };
    var gro = function (se) { if (!se) return null; var j = i0; while (j < i1 && se[j] == null) j++; return j < i1 ? growth(se[j], se[i1], ys[i1] - ys[j]) : null; };
    if (set === 'auto') set = isGroup(R1) ? 'kw' : R1.level === 2 ? 'sgg' : 'sido';
    if (set === 'own') {
      var ids = CM.ids.filter(function (id) { return BY[id]; });
      if (!ids.length) return Promise.reject(new Error('「분석 조건」의 견줄 지역에서 지역을 더하세요.'));
      var need = []; ids.forEach(function (id) { need.push(id); if (BY[id].level === 2 && !isGroup(BY[id])) need.push(BY[id].parent); });
      return Promise.all(need.filter(function (id, i, a) { return !FILES[id] && a.indexOf(id) === i; }).map(region)).then(function () {
        return { who: '고른 지역', rows: ids.map(function (id) {
          var b = block(id, ds); if (!b) return { id: id, none: DS[ds].name + ' 자료 없음' };
          var se = b[code] ? b[code][1] : null, e = se ? se[i1] : null, t = v(b, '0', 1, i1);
          return { id: id, e: e, t: t, sh: e != null && t ? e / t * 100 : null, lq: lqOf(e, t), cg: gro(se), none: b[code] ? null : '미공표', miss: code === '@' ? ((b.__gmiss || [])[i1] || []).length : 0 };
        }) };
      });
    }
    var par = set === 'sido' ? '00' : set === 'kw' ? 'kw' : (R1.level === 2 ? R1.parent : R1.level === 1 && !isGroup(R1) ? R1.id : null);
    if (!par) return Promise.reject(new Error('시군구를 견주려면 시도나 시군구를 먼저 고르세요.'));
    var who = set === 'sido' ? '17개 시도' : set === 'kw' ? '5극3특 권역' : BY[par].name + ' 시군구';
    return getCmp(ds, par, code, code === '@').then(function (cmp) {
      return { who: who, rows: Object.keys(cmp).filter(function (id) { return BY[id]; }).map(function (id) {
        var d = cmp[id], se = d[code] ? d[code][d[code].length - 1] : null, e = se ? se[i1] : null, t = cmpTot(d, i1);
        return { id: id, e: e, t: t, sh: e != null && t ? e / t * 100 : null, lq: lqOf(e, t), cg: gro(se), miss: code === '@' && d['@m'] ? d['@m'][i1] : 0 };
      }) };
    }, function () { throw new Error(DS[ds].name + '에는 ' + who + ' 비교 자료가 없습니다. 「분석 조건」에서 통계나 견줄 지역을 바꿔 보세요.'); });
  }
  var KFULL = null;
  function kFull(x) { // 보이는 코드(26111·C·303) → 자료 코드(C26111·C·C303)
    if (!KFULL) { KFULL = {}; Object.keys(KSIC).forEach(function (k) { if (/^[A-Z]([0-9]{2,5})?$/.test(k)) KFULL[kcode(k)] = k; }); }
    var t = String(x == null ? '' : x).trim().toUpperCase(); return KFULL[t] || (/^[A-Z]([0-9]{2,5})?$/.test(t) && KSIC[t] !== undefined ? t : null);
  }
  /* 여러 업종 고르기(대분류~세세분류 어느 단계든 여러 개): 산업테마 정의 불러오기 · 고른 업종 · 업종코드표(펼쳐서 체크, 이름·코드로 찾기)
     o { nb: 코드표 자료(전국 전국사업체조사), rb: 지역 자료(그 지역 종사자 칸), rname, ri: 지역 자료 해 칸, sel: 고른 코드, st: 펼침·찾기 상태, onChange(코드들, 이름) } */
  function kMulti(host, o) {
    var nb = o.nb, sel = (o.sel || []).slice(), S0 = o.st || {}; S0.open = S0.open || {};
    if (!S0.seen) { S0.seen = 1; sel.forEach(function (c) { KLV.forEach(function (l) { if (l[0] < c.length) S0.open[kAnc(c, l[0])] = 1; }); }); }
    var box = el('div', 'km'); host.appendChild(box);
    // 산업테마 정의 불러오기(경북 주력산업·5극3특 성장엔진·식품산업)
    var pr = el('div', 'km-pre'); box.appendChild(pr);
    var pl = el('label'); pl.appendChild(el('span', null, '산업테마 정의 불러오기(불러온 뒤 더하고 뺄 수 있음)')); var ps = el('select'); ps.setAttribute('aria-label', '산업테마 정의 불러오기'); pl.appendChild(ps); pr.appendChild(pl);
    ps.appendChild(new Option('— 경북 주력산업 · 5극3특 성장엔진 · 식품산업 —', ''));
    thLoad().then(function (T) {
      T.frames.forEach(function (f) { var og = el('optgroup'); og.label = f.name; (f.groups || []).forEach(function (g) { if (g.codes && g.codes.length) og.appendChild(new Option((g.region ? g.region + ' · ' : '') + g.name + ' (' + g.codes.length + '개 업종)', f.id + '|' + g.id)); }); if (og.children.length) ps.appendChild(og); });
    }, function () { ps.disabled = true; });
    ps.addEventListener('change', function () {
      var vv = ps.value.split('|'); if (!TH || !vv[1]) return;
      var f = TH.frames.filter(function (x) { return x.id === vv[0]; })[0], g = f && f.groups.filter(function (x) { return x.id === vv[1]; })[0]; if (!g) return;
      o.onChange(g.codes.map(function (c) { return THK[c] || kFull(c); }).filter(Boolean), g.name);
    });
    // 고른 업종
    var bk = el('div', 'gp km-bk'); box.appendChild(bk);
    var ls = el('div', 'gp-list'); bk.appendChild(ls);
    ls.appendChild(el('span', 'gp-l', sel.length ? '고른 업종 ' + sel.length + '개' : '아직 고른 업종이 없습니다 — 아래 코드표에서 체크하거나 이름·코드로 찾으세요'));
    sel.forEach(function (c) { var t = el('span', 'gp-chip'); t.appendChild(el('b', null, kcode(c))); t.appendChild(document.createTextNode(' ' + kname(c, 'est') + ' · ' + kLvName(c.length))); var x = el('button', null, '×'); x.type = 'button'; x.setAttribute('aria-label', kname(c, 'est') + ' 빼기'); x.addEventListener('click', function () { o.onChange(sel.filter(function (z) { return z !== c; })); }); t.appendChild(x); ls.appendChild(t); });
    if (sel.length) { var clr = el('button', 'gp-clr', '모두 지우기'); clr.type = 'button'; clr.addEventListener('click', function () { o.onChange([]); }); ls.appendChild(clr); }
    var dup = sel.filter(function (c) { return sel.some(function (p) { return p !== c && isAnc(p, c); }); });
    if (dup.length) bk.appendChild(el('p', 'note', '상위 업종과 함께 고른 하위 업종(' + dup.map(kcode).join(', ') + ')은 업종별로는 따로 보이고, 합계에는 상위 업종에 이미 들어 있어 한 번만 더합니다.'));
    // 업종코드표: 대분류~세세분류를 펼쳐 여러 개 체크(어느 단계든)
    var ct = el('div', 'ct' + (o.rb ? '' : ' nor')); box.appendChild(ct);
    var tools = el('div', 'ct-tools'); ct.appendChild(tools);
    var qi = el('input'); qi.type = 'search'; qi.value = S0.q || ''; qi.placeholder = '코드나 업종 이름으로 찾기 — 예: 26, 303, 2927, 반도체, 자동차 차체'; qi.setAttribute('aria-label', '업종코드표에서 찾기'); tools.appendChild(qi);
    var all = kCodes(nb).sort();
    tools.appendChild(el('span', 'ct-cnt', KLV.map(function (l) { return l[1] + ' ' + fmt(all.filter(function (c) { return c.length === l[0]; }).length); }).join(' · ') + ' — 어느 단계든 여러 개 체크'));
    var ey = IDX.years.est, ei = ey.length - 1;
    var head = el('div', 'ct-row ct-head'); ct.appendChild(head);
    head.appendChild(el('span', 'ct-k', '코드 · 업종명(누르면 넣고 빼기)')); head.appendChild(el('span', 'ct-n', '전국 종사자(' + ey[ei] + '년)'));
    if (o.rb) head.appendChild(el('span', 'ct-r', o.rname + ' 종사자'));
    var list = el('div', 'ct-list'); list.setAttribute('role', 'list'); ct.appendChild(list);
    function toggle(c) {
      var cs = sel.slice(), i = cs.indexOf(c);
      if (i >= 0) cs.splice(i, 1); else cs.push(c);
      S0.scroll = list.scrollTop; o.onChange(cs);
    }
    function row(c, depth, path) {
      var picked = sel.indexOf(c) >= 0, under = !picked && sel.some(function (p) { return isAnc(p, c); });
      var kids = kidsOf(nb, c).filter(function (k) { return k !== '@'; }), r = el('div', 'ct-row' + (picked ? ' on' : under ? ' in' : '')); r.setAttribute('role', 'listitem'); r.style.setProperty('--d', depth);
      if (kids.length && !path) {
        var tg = el('button', 'ct-tg', S0.open[c] ? '−' : '+'); tg.type = 'button'; tg.setAttribute('aria-expanded', S0.open[c] ? 'true' : 'false'); tg.setAttribute('aria-label', kname(c, 'est') + (S0.open[c] ? ' 접기' : ' 펼치기'));
        tg.addEventListener('click', function () { if (S0.open[c]) delete S0.open[c]; else S0.open[c] = 1; S0.scroll = list.scrollTop; render(); }); r.appendChild(tg);
      } else r.appendChild(el('span', 'ct-tg ct-leaf'));
      var pb = el('button', 'ct-pick'); pb.type = 'button'; pb.setAttribute('aria-pressed', picked ? 'true' : 'false');
      pb.appendChild(el('i', 'ct-box')); pb.appendChild(el('b', 'ct-code', kcode(c))); pb.appendChild(el('span', 'ct-name', kname(c, 'est')));
      pb.appendChild(el('small', 'ct-lv', kLvName(c.length) + (path ? ' · ' + path : '') + (under ? ' · 고른 상위 업종에 포함' : '')));
      pb.addEventListener('click', function () { toggle(c); }); r.appendChild(pb);
      var nv = v(nb, c, 1, ei); r.appendChild(el('span', 'ct-n', nv == null ? '비공개' : fmt(nv)));
      if (o.rb) { var rv = o.rb[c] ? v(o.rb, c, 1, o.ri) : null; r.appendChild(el('span', 'ct-r' + (o.rb[c] ? '' : ' muted'), o.rb[c] ? (rv == null ? '비공개' : fmt(rv)) : '미공표')); }
      list.appendChild(r);
    }
    function walk(c, depth) { kidsOf(nb, c).filter(function (k) { return k !== '@'; }).forEach(function (k) { row(k, depth); if (S0.open[k]) walk(k, depth + 1); }); }
    function render() {
      var sc = S0.scroll; list.textContent = '';
      var q = norm(qi.value), qc = qi.value.replace(/\s+/g, '').toUpperCase();
      if (!q) walk('0', 0);
      else {
        var hit = all.filter(function (c) { return kcode(c).indexOf(qc) === 0 || norm(kname(c, 'est')).indexOf(q) >= 0; });
        if (!hit.length) list.appendChild(el('p', 'note', '맞는 업종이 없습니다.'));
        hit.slice(0, 300).forEach(function (c) { row(c, 0, c.length > 1 ? KLV.filter(function (l) { return l[0] < c.length; }).map(function (l) { return kcode(kAnc(c, l[0])); }).join(' › ') : ''); });
        if (hit.length > 300) list.appendChild(el('p', 'note', '맞는 업종 ' + fmt(hit.length) + '개 가운데 300개만 보입니다. 더 자세히 적어 찾으세요.'));
      }
      if (sc != null) { list.scrollTop = sc; S0.scroll = null; }
    }
    qi.addEventListener('input', function () { S0.q = qi.value; list.scrollTop = 0; render(); });
    qi.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); } });
    render();
    return box;
  }
  // 사각형 나무지도(squarified treemap)
  function squarify(items, x, y, w, h) {
    var out = [], tot = items.reduce(function (s, it) { return s + it.v; }, 0);
    if (!tot || w <= 0 || h <= 0) return out;
    var sc = w * h / tot, rest = items.map(function (it) { return { it: it, a: it.v * sc }; }), row = [];
    function worst(r, s) { if (!r.length) return Infinity; var sum = 0, mx = 0, mn = Infinity; r.forEach(function (q) { sum += q.a; mx = Math.max(mx, q.a); mn = Math.min(mn, q.a); }); return Math.max(s * s * mx / (sum * sum), sum * sum / (s * s * mn)); }
    function place(r) {
      var sum = r.reduce(function (s, q) { return s + q.a; }, 0);
      if (w >= h) { var sw = sum / h, yy = y; r.forEach(function (q) { var hh = q.a / sw; out.push({ it: q.it, x: x, y: yy, w: sw, h: hh }); yy += hh; }); x += sw; w -= sw; }
      else { var sh = sum / w, xx = x; r.forEach(function (q) { var ww = q.a / sh; out.push({ it: q.it, x: xx, y: y, w: ww, h: sh }); xx += ww; }); y += sh; h -= sh; }
    }
    while (rest.length) {
      var s = Math.min(w, h), nx = rest[0];
      if (!row.length || worst(row.concat([nx]), s) <= worst(row, s)) { row.push(nx); rest.shift(); }
      else { place(row); row = []; }
    }
    if (row.length) place(row);
    return out;
  }
  function lqCls(l) { return l == null ? 'na' : DIV_CLS[binOf(l, LQ_EDGES)]; }

  function kCalc() {
    var rid = kst.rid, ds = kst.ds, b = block(rid, ds), ref = refId(ds), rb = block(ref, ds), ys = IDX.years[ds];
    var sp = kSpan(ys, kst.y0, kst.y1), i1 = sp[1], i0 = sp[0], isRef = rid === ref;
    var t1 = v(b, '0', 1, i1), nT1 = v(rb, '0', 1, i1), nT0 = v(rb, '0', 1, i0), G = nT1 && nT0 ? nT1 / nT0 - 1 : null;
    var all = Object.keys(b).filter(function (c) { return c !== '0' && c.length === kst.lv && (!kst.dae || (c.indexOf(kst.dae) === 0 && c.length > kst.dae.length)); });
    var rows = all.map(function (c) {
      // 소분류 이하는 2023년부터 공표된 경우가 많아, 값이 있는 첫해를 기준으로 증가율을 낸다
      var j0 = i0; while (j0 < i1 && v(b, c, 1, j0) == null) j0++; // 공표 전(빈칸)만 건너뛴다. 0은 실제 값
      var e1 = v(b, c, 1, i1), e0 = v(b, c, 1, j0), n1 = v(b, c, 0, i1), ne1 = v(rb, c, 1, i1), ne0 = v(rb, c, 1, j0), yrs = ys[i1] - ys[j0];
      var o = { c: c, name: kname(c, ds), e1: e1, e0: e0, n1: n1, ne1: ne1, y0: ys[j0] };
      o.sh = e1 != null && t1 ? e1 / t1 * 100 : null;
      o.nsh = !isRef && e1 != null && ne1 ? e1 / ne1 * 100 : null;
      o.lq = isRef ? null : lq(b, rb, c, 1, i1);
      o.cg = growth(e0, e1, yrs); o.ncg = growth(ne0, ne1, yrs); // 시작값 0은 산출 불가, 끝값 0은 −100%
      o.rs = !isRef && yrs > 0 && G != null && e0 > 0 && e1 != null && ne0 > 0 && ne1 != null ? e0 * ((e1 / e0 - 1) - (ne1 / ne0 - 1)) : null;
      if (o.rs != null) { // 스마트 분석 보고서와 같은 정수 값(세 효과의 합이 실제 증감과 같도록 나눈 값)
        var nTj = v(rb, '0', 1, j0), Gj = nT1 && nTj ? nT1 / nTj - 1 : G;
        o.rsi = ssInt(e0 * Gj, e0 * ((ne1 / ne0 - 1) - Gj), o.rs, e1 - e0).rs;
      }
      return o;
    });
    var late = rows.filter(function (o) { return o.y0 > ys[i0]; }).length;
    return { rid: rid, ds: ds, b: b, rb: rb, ys: ys, i0: i0, i1: i1, Y0: ys[i0], Y1: ys[i1], t1: t1, isRef: isRef, ref: ref, refName: ref === '00' ? '전국' : BY[ref].name, rows: rows, late: late, lateY: late ? Math.max.apply(null, rows.map(function (o) { return o.y0 || 0; })) : null };
  }

  function renderKsic(param) {
    st.page = 'ksic';
    if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: 'ksic', level: -1 });
    var pp = (param || '').split('/');
    if (pp[0] && BY[pp[0]]) kst.rid = pp[0];
    if (pp[1] && /^[1-6]$/.test(pp[1])) kst.lv = +pp[1];
    if (pp[2] !== undefined) kst.dae = /^[A-U]([0-9]{2,4})?$/.test(pp[2]) ? pp[2] : '';
    if (kst.dae && kst.lv <= kst.dae.length) kst.lv = 6;
    var hx = {}; pp.slice(3).forEach(function (x) { var m = /^([a-z]{1,2})=(.*)$/.exec(x); if (m) { try { hx[m[1]] = decodeURIComponent(m[2]); } catch (e) { hx[m[1]] = m[2]; } } }); // 주소의 덧붙은 조건
    var ym = /^(\d{4})?-(\d{4})?$/.exec(hx.y || ''); // 분석 기간(시작-끝, 비우면 자동)
    if (ym) { kst.y0 = ym[1] ? +ym[1] : null; kst.y1 = ym[2] ? +ym[2] : null; if (kst.y0 && kst.y1 && kst.y0 > kst.y1) { var yt = kst.y0; kst.y0 = kst.y1; kst.y1 = yt; } }
    if (hx.m != null) { kst.mode = 'multi'; kst.gsel = hx.m.split('.').map(kFull).filter(function (c, i, a) { return c && a.indexOf(c) === i; }); kst.gname = hx.gn || ''; kst.gest = hx.ge !== '0'; } // 여러 업종
    else if (pp.length > 1 && pp[1]) kst.mode = 'one';
    if (hx.cs && /^(auto|sido|kw|sgg|own)$/.test(hx.cs)) kst.cmp = { set: hx.cs, ids: (hx.ci || '').split('.').filter(function (id) { return BY[id]; }).slice(0, 12) };
    if (hx.d && DS[hx.d]) kst.ds = hx.d;
    if (kst.mode === 'multi') kSetGrp();
    var head = el('div', 'rx-title');
    head.appendChild(el('p', 'crumb', '지역산업 분석 › 산업분류별 분석'));
    head.appendChild(el('h3', null, '산업분류별 분석'));
    head.appendChild(el('p', 'rx-meta', '한국표준산업분류(제11차)의 대분류·중분류·소분류·세분류·세세분류 가운데 한 단계를 고르면, 그 단계의 모든 업종 값(사업체·종사자·비중·입지계수·증가율·지역할당효과)을 지도처럼 나눈 그림과 표로 한 번에 보여 줍니다. 아래 「분석 조건」에서 지역·업종(세세분류 코드까지)·기간을 고르고 「조회」를 누르세요. 업종을 누르면 상위 단계와 17개 시도 비교가 나옵니다.'));
    body.appendChild(head);
    if (Q && Q.path && BY[kst.rid]) regionPath(body, BY[kst.rid], { refs: false, href: function (l, c) { return '#' + kHash(l === 'all' ? '00' : c); },
      depth: '공표 깊이: 세세분류는 시도까지(전국사업체조사) · 광업·제조업조사는 시도 소분류, 시군구 중분류까지 · 경북 시군은 소분류(경상북도 사업체조사)' });
    // 분석 조건(지역·업종·기간): 고른 값은 초안(dk)에 두었다가 「조회」를 누르면 화면에 반영
    var ctl = el('section', 'ks-ctl'); ctl.setAttribute('aria-label', '분석 조건'); body.appendChild(ctl);
    var ctlH = el('div', 'ks-ch'); ctlH.appendChild(el('h4', null, '분석 조건')); ctlH.appendChild(el('span', 'ks-cs', '지역·업종·기간을 고른 뒤 「조회」')); ctl.appendChild(ctlH);
    var ctlF = el('div', 'ks-fields'); ctl.appendChild(ctlF);
    var ctlGo = el('div', 'ks-go'); ctlGo.appendChild(el('p', 'ks-now')); ctl.appendChild(ctlGo);
    var main = el('div'); body.appendChild(main);
    var dk = null;
    function dkInit() { dk = { rid: kst.rid, ds: kst.ds, lv: kst.lv, dae: kst.dae, y0: kst.y0, y1: kst.y1, sel: kst.sel, mode: kst.mode, gsel: kst.gsel.slice(), gname: kst.gname, gest: kst.gest, cmp: { set: kst.cmp.set, ids: kst.cmp.ids.slice() } }; }
    function dirty() { if (Q && Q.later) Q.later(ctlF, commit, true); }
    function commit() { // 「조회」: 초안을 화면 조건으로
      if (!dk) return null;
      var moved = dk.rid !== kst.rid;
      kst.ds = dk.ds; kst.lv = dk.lv; kst.dae = dk.dae; kst.y0 = dk.y0; kst.y1 = dk.y1; kst.sel = dk.sel;
      kst.mode = dk.mode; kst.gsel = dk.gsel.slice(); kst.gname = dk.gname; kst.gest = dk.gest; kst.cmp = { set: dk.cmp.set, ids: dk.cmp.ids.slice() };
      if (kst.mode === 'multi') kSetGrp();
      if (moved) {
        var to = dk.rid, r2 = BY[to]; if (Q) Q.reg.set(r2.level === 2 ? r2.parent : r2.id);
        kst.rid = to; var h = kHash(to);
        if (location.hash === '#' + h) GBX.show(h.slice(9)); else location.hash = h;
        return settled(function () { return kst.rid === to && !main.isConnected && !!document.querySelector('#rx-body .ks-sum, #rx-body .ks-ctl + div > .note'); });
      }
      return kNeed().then(function () { setHash(); drawCtl(); drawMain(); });
    }
    function kNeed() { // 그리기 전에 읽을 지역 자료: 기준 지역, 시군구의 소속 시도(묶음 보완 추정의 구성비), 직접 고른 견줄 지역
      var ids = [refId(kst.ds), kst.rid], R2 = BY[kst.rid];
      if (R2 && R2.level === 2 && !isGroup(R2)) ids.push(R2.parent);
      if (kst.cmp.set === 'own') kst.cmp.ids.forEach(function (id) { ids.push(id); if (BY[id] && BY[id].level === 2 && !isGroup(BY[id])) ids.push(BY[id].parent); });
      if (kst.mode === 'multi') ids.push('00');
      return Promise.all(ids.filter(function (id, i, a) { return id && BY[id] && !FILES[id] && a.indexOf(id) === i; }).map(region));
    }
    if (Q) Q.bar(ctlGo, { key: 'ks', apply: commit, describe: kDescribe, target: function () { return main.querySelector('.ks-sum, .chart-card') || main; } });
    var need = [FILES[kst.rid] ? null : region(kst.rid)];
    var R = BY[kst.rid];
    if (R && R.level === 2 && !FILES['37'] && R.parent === '37') need.push(region('37'));
    if (Q) { var ovk = Q.ov('ks'); Object.keys(ovk).forEach(function (k) { var x = ovk[k].s || ovk[k].sd; if (x && BY[x] && !FILES[x]) { need.push(region(x)); if (BY[x].parent === '37') need.push(region('37')); } }); } // 카드에서 따로 고른 지역
    Promise.all(need).then(function () {
      var dsl = kDsList(kst.rid);
      if (!dsl.length) { drawCtl(); main.appendChild(el('p', 'note', '이 지역에는 업종별 통계가 없습니다. 「분석 조건」에서 다른 지역을 고르세요.')); return; }
      if (dsl.indexOf(kst.ds) < 0) kst.ds = dsl[0];
      return kNeed().then(function () { drawCtl(); drawMain(); });
    }).catch(function (e) { main.textContent = '자료를 불러오지 못했습니다. (' + e.message + ')'; });

    function setHash() { try { history.replaceState(null, '', '#' + kHash()); } catch (e) { /* 무시 */ } }
    function fitLv(b, d) { // 고른 업종 범위·분류 단계를 그 자료에 맞춘다
      var lvs = kLevels(b); if (!lvs.length) return lvs;
      var deep = lvs[lvs.length - 1][0];
      if (d.dae && (!b[d.dae] || d.dae.length >= deep)) { var dp = d.dae; while (dp && (!b[dp] || dp.length >= deep)) { var pa = parentOf(dp); dp = pa && pa !== '0' ? pa : ''; } d.dae = dp; }
      if (!lvs.some(function (l) { return l[0] === d.lv; })) d.lv = deep;
      if (d.dae && d.lv <= d.dae.length) d.lv = deep;
      if (d.sel && !b[d.sel]) d.sel = null;
      return lvs;
    }
    function drawCtl(keep) {
      if (!keep || !dk) { dkInit(); if (ctlGo._qPend) { ctlGo._qPend = null; if (Q) Q.say('ks'); } }
      ctlF.textContent = '';
      var Rd = BY[dk.rid];
      if (!FILES[dk.rid]) { ctlF.appendChild(el('p', 'note', (Rd ? fullName(Rd) : '') + ' 자료를 불러오는 중…')); region(dk.rid).then(function () { drawCtl(true); }, function () { ctlF.textContent = '지역 자료를 불러오지 못했습니다.'; }); return; }
      // ① 지역
      var g1 = el('div', 'ks-sec'); ctlF.appendChild(g1);
      g1.appendChild(el('span', 'ks-h', '① 지역')); var g1b = el('div', 'ks-b'); g1.appendChild(g1b);
      var r1 = el('div', 'ks-row'); g1b.appendChild(r1);
      var top = Rd.level === 2 ? Rd.parent : Rd.id;
      var la = el('label'); la.appendChild(el('span', null, '전국·시도·5극3특 권역')); var sa = el('select'); la.appendChild(sa); r1.appendChild(la);
      sa.appendChild(new Option('전국', '00'));
      var og1 = el('optgroup'); og1.label = '시도(17개)'; kidsOfRegion('00').forEach(function (x) { og1.appendChild(new Option(x.name, x.id)); }); sa.appendChild(og1);
      var og2 = el('optgroup'); og2.label = '5극3특 권역'; IDX.regions.filter(isGroup).forEach(function (x) { og2.appendChild(new Option(x.name + '(' + x.members.map(function (m) { return BY[m].short; }).join('·') + ')', x.id)); }); sa.appendChild(og2);
      sa.value = top;
      var lb = el('label'); lb.appendChild(el('span', null, '시군구')); var sb = el('select'); lb.appendChild(sb); r1.appendChild(lb);
      if (top === '00') { sb.appendChild(new Option('전국은 시도를 먼저 고르세요', '')); sb.disabled = true; }
      else {
        sb.appendChild(new Option(BY[top].name + ' 전체', ''));
        if (isGroup(BY[top])) BY[top].members.forEach(function (m) { kidsOfRegion(m).forEach(function (k) { sb.appendChild(new Option(BY[m].short + ' ' + k.name, k.id)); }); });
        else kidsOfRegion(top).forEach(function (k) { sb.appendChild(new Option(k.name, k.id)); });
        sb.value = Rd.level === 2 ? Rd.id : '';
      }
      sa.addEventListener('change', function () { dk.rid = sa.value; dk.sel = null; dirty(); drawCtl(true); });
      sb.addEventListener('change', function () { dk.rid = sb.value || sa.value; dk.sel = null; dirty(); drawCtl(true); });
      g1b.appendChild(el('p', 'ks-tip', '세세분류(1,178개)는 전국·5극3특 권역·시도까지, 시군구는 대분류·제조업 중분류까지(경북 시군은 경상북도 사업체조사로 소분류까지) 공표됩니다.'));
      // 견줄 지역: 같은 단위 자동 · 17개 시도 · 5극3특 권역 · 시군구 · 직접 고르기(전국·권역·시도·시군구를 섞어 최대 12곳)
      var cr = el('div', 'ks-cmp'); g1b.appendChild(cr);
      cr.appendChild(el('span', 'ks-l', '견줄 지역(업종 상세·여러 업종 보기의 지역 비교)'));
      var sdOf = Rd.level === 2 ? Rd.parent : Rd.level === 1 && !isGroup(Rd) ? Rd.id : null;
      seg(cr, [['auto', '같은 단위 자동'], ['sido', '17개 시도'], ['kw', '5극3특 권역']].concat(sdOf ? [['sgg', BY[sdOf].name + ' 시군구']] : []).concat([['own', '직접 고르기']]), dk.cmp.set, function (k) { dk.cmp.set = k; dirty(); drawCtl(true); }, '견줄 지역');
      if (dk.cmp.set === 'sgg' && !sdOf) dk.cmp.set = 'auto';
      if (dk.cmp.set === 'own') {
        var ow = el('div', 'gp-list ks-own'); cr.appendChild(ow);
        ow.appendChild(el('span', 'gp-l', dk.cmp.ids.length ? '고른 지역 ' + dk.cmp.ids.length + '곳' : '지역을 더하세요(최대 12곳)'));
        dk.cmp.ids.forEach(function (id) { var t = el('span', 'gp-chip'); t.appendChild(document.createTextNode(id === '00' ? '전국' : fullName(BY[id]))); var x = el('button', null, '×'); x.type = 'button'; x.setAttribute('aria-label', fullName(BY[id]) + ' 빼기'); x.addEventListener('click', function () { dk.cmp.ids = dk.cmp.ids.filter(function (z) { return z !== id; }); dirty(); drawCtl(true); }); t.appendChild(x); ow.appendChild(t); });
        var ad = el('div', 'ks-row ks-add'); cr.appendChild(ad);
        var l1 = el('label'); l1.appendChild(el('span', null, '전국·시도·권역')); var a1 = el('select'); l1.appendChild(a1); ad.appendChild(l1);
        a1.appendChild(new Option('전국', '00'));
        var o1 = el('optgroup'); o1.label = '시도(17개)'; kidsOfRegion('00').forEach(function (x) { o1.appendChild(new Option(x.name, x.id)); }); a1.appendChild(o1);
        var o2 = el('optgroup'); o2.label = '5극3특 권역'; IDX.regions.filter(isGroup).forEach(function (x) { o2.appendChild(new Option(x.name, x.id)); }); a1.appendChild(o2);
        a1.value = top;
        var l2 = el('label'); l2.appendChild(el('span', null, '시군구')); var a2 = el('select'); l2.appendChild(a2); ad.appendChild(l2);
        var fillA2 = function () { a2.textContent = ''; var t0 = a1.value; if (t0 === '00') { a2.appendChild(new Option('—', '')); a2.disabled = true; return; } a2.disabled = false; a2.appendChild(new Option(BY[t0].name + ' 전체', '')); if (isGroup(BY[t0])) BY[t0].members.forEach(function (m) { kidsOfRegion(m).forEach(function (k) { a2.appendChild(new Option(BY[m].short + ' ' + k.name, k.id)); }); }); else kidsOfRegion(t0).forEach(function (k) { a2.appendChild(new Option(k.name, k.id)); }); };
        fillA2(); a1.addEventListener('change', fillA2);
        var addOne = function (ids) { ids.forEach(function (id) { if (id && BY[id] && dk.cmp.ids.indexOf(id) < 0 && dk.cmp.ids.length < 12) dk.cmp.ids.push(id); }); dirty(); drawCtl(true); };
        var ab = el('button', 'btn ghost', '＋ 더하기'); ab.type = 'button'; ab.addEventListener('click', function () { addOne([a2.value || a1.value]); }); ad.appendChild(ab);
        var qs = el('div', 'chips ks-qs'); cr.appendChild(qs); qs.appendChild(el('span', 'chips-l', '한 번에 넣기'));
        [['대경권(대구·경북)', ['22', '37']], ['동남권', ['21', '26', '38']], ['수도권', ['11', '23', '31']], ['제조업 도(경북·경남·충남·충북·경기)', ['37', '38', '34', '33', '31']]].concat(sdOf ? [[BY[sdOf].name + ' 시군구 전체', kidsOfRegion(sdOf).map(function (k) { return k.id; })]] : []).forEach(function (q) {
          var bq = el('button', 'chip-btn', q[0]); bq.type = 'button'; bq.addEventListener('click', function () { addOne(q[1]); }); qs.appendChild(bq);
        });
        cr.appendChild(el('p', 'ks-tip', '전국·권역·시도·시군구를 섞어 고를 수 있습니다. 시군구는 전국사업체조사 업종별 값이 없으니, 시군구와 함께 견주려면 통계를 ‘사업체노동실태현황’이나 ‘광업·제조업조사’로 고르세요.'));
      }
      var dsl = kDsList(dk.rid);
      if (!dsl.length) { ctlF.appendChild(el('p', 'note warn', fullName(Rd) + '에는 업종별 통계가 없습니다. 다른 지역을 고르세요.')); return; }
      if (dsl.indexOf(dk.ds) < 0) dk.ds = dsl[0];
      var b = block(dk.rid, dk.ds), ys = IDX.years[dk.ds], lvs = fitLv(b, dk);
      // ② 업종
      var g2 = el('div', 'ks-sec'); ctlF.appendChild(g2);
      g2.appendChild(el('span', 'ks-h', '② 업종')); var g2b = el('div', 'ks-b'); g2.appendChild(g2b);
      var md = el('div', 'ks-mode'); g2b.appendChild(md);
      seg(md, [['one', '분류 단계로 보기(한 범위의 모든 업종)'], ['multi', '여러 업종 골라 보기(대~세세분류 여러 개 · 합산과 나란히)']], dk.mode, function (k) { dk.mode = k; if (k === 'multi' && !dk.gsel.length) { var c0 = dk.sel || dk.dae; if (c0) dk.gsel = [c0]; } dirty(); drawCtl(true); }, '업종 보는 방식');
      var r2 = el('div', 'ks-row ks-segs'); g2b.appendChild(r2);
      var yr = function (d) { var a = IDX.years[d] || []; return a.length ? a[0] + '~' + a[a.length - 1] : ''; };
      if (dsl.length > 1) { var dd = el('div'); dd.appendChild(el('span', 'ks-l', '통계(있는 해)')); seg(dd, dsl.map(function (d) { return [d, DS[d].name + ' ' + yr(d)]; }), dk.ds, function (k) { dk.ds = k; dk.sel = null; fitLv(block(dk.rid, k), dk); dirty(); drawCtl(true); }, '통계 고르기'); r2.appendChild(dd); }
      else r2.appendChild(el('p', 'ks-one', DS[dk.ds].name + ' ' + yr(dk.ds) + '년'));
      var scopeN = dk.dae ? kcode(dk.dae) + ' ' + kname(dk.dae, dk.ds) : '전체 산업';
      if (dk.mode === 'multi') {
        if (!FILES['00']) { g2b.appendChild(el('p', 'note', '업종코드표를 불러오는 중…')); region('00').then(function () { drawCtl(true); }); }
        else {
          var gw = el('div', 'ks-kc'); g2b.appendChild(gw);
          var ri = IDX.years[dk.ds].length - 1; while (ri > 0 && v(b, '0', 1, ri) == null) ri--;
          kMulti(gw, { nb: block('00', 'est'), rb: b, rname: Rd.id === '00' ? '전국' : (Rd.short || Rd.name) + '(' + DS[dk.ds].name.replace(/조사$|현황$/, '') + ' ' + IDX.years[dk.ds][ri] + ')', ri: ri, sel: dk.gsel, st: KMS, onChange: function (cs, nm) { dk.gsel = cs; if (nm != null) dk.gname = nm; dirty(); drawCtl(true); } });
          var nr = el('div', 'ks-row'); gw.appendChild(nr);
          var ln = el('label', 'ks-gname'); ln.appendChild(el('span', null, '묶음 이름(보고서·그림 제목에 씀)')); var ni = el('input'); ni.type = 'text'; ni.maxLength = 30; ni.value = dk.gname || ''; ni.placeholder = '예: 첨단모빌리티'; ln.appendChild(ni); nr.appendChild(ln);
          ni.addEventListener('change', function () { dk.gname = ni.value.trim(); dirty(); drawCtl(true); });
          if (dk.gsel.some(function (c) { return c.length >= 4; })) {
            var er = el('label', 'gp-est'), cb = el('input'); cb.type = 'checkbox'; cb.checked = dk.gest !== false; er.appendChild(cb);
            er.appendChild(el('span', null, '보완 추정 — 공표되지 않은 단계·해(시군구의 소분류 이하, 시도·전국의 2020~2022년 소분류 이하)는 공표된 상위 업종 값 × 같은 업종 구성비(전국사업체조사)로 채움'));
            cb.addEventListener('change', function () { dk.gest = cb.checked; dirty(); drawCtl(true); }); gw.appendChild(er);
          }
          gw.appendChild(el('p', 'ks-tip', '대분류·중분류·소분류·세분류·세세분류를 단계와 상관없이 여러 개 고르면, 합계(묶음)와 업종별 값을 나란히 봅니다. 산업이 바뀌어 새로 묶어 보는 업종(예: 첨단모빌리티 = 자동차 부품 세세분류 몇 개 + 전자부품 몇 개)도 그대로 만들 수 있습니다.'));
        }
      } else {
        var inScope = function (L) { return kCodes(b).filter(function (c) { return c.length === L && (!dk.dae || c.indexOf(dk.dae) === 0); }).length; };
        var lvOk = lvs.filter(function (l) { return !dk.dae || l[0] > dk.dae.length; });
        var ld = el('div'); ld.appendChild(el('span', 'ks-l', '분류 단계' + (dk.dae ? '(' + kcode(dk.dae) + ' ' + kname(dk.dae, dk.ds) + ' 안)' : '')));
        seg(ld, lvOk.map(function (l) { return [l[0], l[1] + ' ' + fmt(inScope(l[0])) + '개']; }), dk.lv, function (k) { dk.lv = k; if (dk.sel && dk.sel.length !== k) dk.sel = null; dirty(); drawCtl(true); }, '분류 단계 고르기');
        r2.appendChild(ld);
        var cw = el('div', 'ks-kc'); g2b.appendChild(cw);
        cw.appendChild(el('span', 'ks-l', '업종 범위 · 코드로 고르기(대분류 → ' + lvs[lvs.length - 1][1] + ')'));
        kCascade(cw, { b: b, ds: dk.ds, cur: dk.sel && (!dk.dae || dk.sel.indexOf(dk.dae) === 0) ? dk.sel : dk.dae, fid: 'ks-kl', onPick: function (c) {
          var deep = lvs[lvs.length - 1][0];
          if (!c) { dk.dae = ''; dk.sel = null; }
          else if (c.length >= deep) { var pa = parentOf(c); dk.dae = pa && pa !== '0' ? pa : ''; dk.lv = c.length; dk.sel = c; }
          else { dk.dae = c; dk.sel = null; if (dk.lv <= c.length) dk.lv = deep; }
          dirty(); drawCtl(true);
        } });
        cw.appendChild(el('p', 'ks-tip', '지금 범위: ' + scopeN + ' 안의 ' + kLvName(dk.lv) + ' ' + fmt(inScope(dk.lv)) + '개' + (dk.sel ? ' · 상세로 볼 업종: ' + kcode(dk.sel) + ' ' + kname(dk.sel, dk.ds) : '') + '. 범위를 좁히면 그 업종 안의 하위 업종만 그림·표에 나오고, 가장 아래 단계를 고르면 그 업종 상세가 열립니다. 여러 업종을 함께 보려면 위에서 ‘여러 업종 골라 보기’를 고르세요.'));
      }
      var lvAll = KLV.filter(function (l) { return !lvs.some(function (x) { return x[0] === l[0]; }); });
      if (lvAll.length) g2b.appendChild(el('p', 'note', DS[dk.ds].name + '는 ' + (Rd.level === 2 ? '시군구' : '이 지역') + '에서 ' + lvs[lvs.length - 1][1] + '까지 공표됩니다' + (Rd.level === 2 ? '(시군구 세세분류는 국가통계포털에 공표되지 않음). 세세분류는 시도·권역·전국을 고르면 볼 수 있습니다' + (dk.mode === 'multi' ? '. 여러 업종 보기에서는 보완 추정을 켜면 상위 업종 × 구성비로 시군구 값을 추정합니다.' : '.') : '.')));
      // ③ 기간
      var g3 = el('div', 'ks-sec'); ctlF.appendChild(g3);
      g3.appendChild(el('span', 'ks-h', '③ 기간')); var g3b = el('div', 'ks-b'); g3.appendChild(g3b);
      var pr = el('div', 'ks-per'); g3b.appendChild(pr);
      var sp = kSpan(ys, dk.y0, dk.y1), pv = kPerVal(ys, dk.y0, dk.y1), pm = /^p(\d+)$/.exec(pv);
      if (Q && Q.period) Q.period(pr, { ts: ys.map(String), freq: 'Y', a: String(ys[sp[0]]), b: String(ys[sp[1]]), pre: pm ? +pm[1] : null, presets: kPre(ys), range: kRange(ys),
        onChange: function (v) { var s2 = kPerSet(ys, v.pre != null ? 'p' + v.pre : v.a + '-' + v.b); if (s2) { dk.y0 = s2.y0; dk.y1 = s2.y1; } dirty(); drawCtl(true); } });
      g3b.appendChild(el('p', 'ks-tip', '구성·입지계수는 끝 해, 연평균 증가율·지역할당효과는 시작 해 → 끝 해로 계산합니다(시작과 끝은 적어도 한 해 차이). 있는 해: ' + dsl.map(function (d) { return DS[d].name + ' ' + yr(d) + '년'; }).join(' · ') + '.'));
      // 지금 고른 조건 한 줄
      var now = ctlGo.querySelector('.ks-now');
      var cmpN = { auto: '같은 단위', sido: '17개 시도', kw: '5극3특 권역', sgg: '시군구', own: '직접 고른 ' + dk.cmp.ids.length + '곳' }[dk.cmp.set];
      if (now) now.textContent = '고른 조건: ' + (dk.rid === '00' ? '전국' : fullName(Rd)) + ' · ' + DS[dk.ds].name + ' · ' + (dk.mode === 'multi' ? '여러 업종 ' + dk.gsel.length + '개' + (dk.gname ? '(' + dk.gname + ')' : '') : scopeN + ' 안 ' + kLvName(dk.lv)) + ' · ' + ys[sp[0]] + '→' + ys[sp[1]] + '년 · 견줄 지역 ' + cmpN;
    }
    function kDescribe() { var ys = IDX.years[kst.ds] || [], s = ys.length ? kSpan(ys, kst.y0, kst.y1) : null; return Q.lab(kst.rid === '00' ? '전국' : BY[kst.rid] ? fullName(BY[kst.rid]) : '', kst.mode === 'multi' ? kGrpLab() : kLvName(kst.lv) || '', kst.mode === 'multi' ? '' : kst.dae ? kcode(kst.dae) + ' ' + kname(kst.dae, kst.ds) : '', s ? Q.span(ys[s[0]], ys[s[1]]) : ''); }

    function drawMain(host) { // host: 카드별 조건으로 다시 그릴 보이지 않는 칸
      XQ = kqcard; XSEEN = {};
      try { drawMain0(host); } finally { XQ = null; }
      if (!host && Q) Q.ghost('ks', main, function (g) { drawMain(g); }, function (v) {
        var sv = { rid: kst.rid, y0: kst.y0, y1: kst.y1, ds: kst.ds, lv: kst.lv, sel: kst.sel }; SCRK = sv;
        var id = v.s || v.sd; if (id && BY[id] && FILES[id]) { kst.rid = id; kst.sel = null; var dl = kDsList(id); if (dl.indexOf(kst.ds) < 0) kst.ds = dl[0]; var lv = kLevels(block(id, kst.ds)); if (!lv.some(function (l) { return l[0] === kst.lv; })) kst.lv = lv[lv.length - 1][0]; }
        if (v.per) { var ps = kPerSet(IDX.years[kst.ds] || [], v.per); if (ps) { kst.y0 = ps.y0; kst.y1 = ps.y1; } }
        else if (v.y1) { kst.y1 = +v.y1; kst.y0 = null; }
        return function () { kst.rid = sv.rid; kst.y0 = sv.y0; kst.y1 = sv.y1; kst.ds = sv.ds; kst.lv = sv.lv; kst.sel = sv.sel; SCRK = null; };
      });
    }
    function openOne(c) { // 여러 업종 보기에서 한 업종을 누르면: 분류 단계로 보기로 그 업종 상세
      var bb = block(kst.rid, kst.ds), lv2 = kLevels(bb), deep = lv2.length ? lv2[lv2.length - 1][0] : 6;
      kst.mode = 'one';
      if (c.length >= deep) { var pa = parentOf(c); kst.dae = pa && pa !== '0' ? pa : ''; kst.lv = c.length; kst.sel = c; } else { kst.dae = c; kst.lv = deep; kst.sel = null; }
      setHash(); drawCtl(); drawMain(); var t = document.getElementById(kst.sel ? 'ks-detail' : 'ks-tree'); if (t && t.scrollIntoView) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    // 여러 업종 골라 보기: 합계(묶음 '@')와 업종별 값을 나란히, 연도별 추이, 견줄 지역 비교
    function drawMulti(host) {
      var M0 = host || main; M0.textContent = '';
      if (ro && !host) ro.disconnect();
      var ds = kst.ds, D = DS[ds], b = block(kst.rid, ds), ref = refId(ds), rb = block(ref, ds), ys = IDX.years[ds], sp = kSpan(ys, kst.y0, kst.y1), i0 = sp[0], i1 = sp[1], isRef = kst.rid === ref;
      var Rn = kst.rid === '00' ? '전국' : fullName(BY[kst.rid]), refName = ref === '00' ? '전국' : BY[ref].name, sel = kst.gsel.filter(function (c) { return KSIC[c] !== undefined; });
      var GN = kst.gname || (sel.length === 1 ? kname(sel[0], ds) : '고른 업종 ' + sel.length + '개'), Y1 = ys[i1], ksrc = D.org + ' 「' + D.name + '」(국가통계포털 ' + D.tbl + ')';
      if (!sel.length) { M0.appendChild(el('p', 'note', '맨 위 「분석 조건」 ② 업종에서 대분류~세세분류를 여러 개 고르고 「조회」를 누르세요.')); return; }
      var A = kAgg({ rid: kst.rid, ds: ds, codes: sel, y0: kst.y0, y1: kst.y1 }); // 계산 엔진(자동 검증 도구가 원자료 재계산과 맞춰 봄)
      if (!A.ok) {
        var alt = kDsList(kst.rid).filter(function (d2) { var b2 = block(kst.rid, d2); return d2 !== ds && b2 && b2['@'] && b2['@'][1] && b2['@'][1].some(function (x) { return x != null; }); });
        var nb2 = el('div', 'note warn'); M0.appendChild(nb2);
        nb2.appendChild(el('p', null, Rn + '의 ' + D.name + '에서는 고른 업종을 더할 수 없습니다(구성 업종이 이 지역 단위로 공표되지 않음' + (ds === 'mmc' ? ', 광업·제조업조사는 추정하지 않음' : '') + ').' + (alt.length ? ' 아래 통계로는 볼 수 있습니다.' : (kst.gest === false ? ' 「분석 조건」에서 보완 추정을 켜거나 시도 단위를 고르세요.' : ' 시도 단위를 고르세요.'))));
        alt.forEach(function (d2) { var ab2 = el('button', 'btn ghost', J(DS[d2].name, '으로', '로') + ' 보기'); ab2.type = 'button'; ab2.addEventListener('click', function () { kst.ds = d2; var lv3 = kLevels(block(kst.rid, d2)); if (lv3.length && !lv3.some(function (l) { return l[0] === kst.lv; })) kst.lv = lv3[lv3.length - 1][0]; setHash(); drawCtl(); drawMain(); }); nb2.appendChild(ab2); });
        return;
      }
      var g = A.g, gs = A.gs, ngs = A.ngs, e1 = A.e1, j0 = A.j0, e0 = A.e0, yrs = A.yrs, t1 = A.t1, nt1 = A.nt1, ne1 = A.ne1, ne0 = A.ne0, n1 = A.n1, cg = A.cg, ncg = A.ncg, shr = A.sh, nsh = A.nsh, lqv = A.lq, rs = A.rs, parts = A.parts;
      var miss1 = A.miss1, est1 = A.est1, est0 = A.est0;
      var grid = el('div', 'charts'); M0.appendChild(grid);
      // 요약
      var mini = el('div', 'stats rx-mini ks-sum'); grid.appendChild(mini);
      [['묶음 종사자', e1 == null ? '–' : fmt(e1), e1 == null ? '' : '명', Y1 + '년 · ' + GN + (n1 != null ? ' · 사업체 ' + fmt(n1) + '개' : '') + (miss1.length ? ' · 비공개 ' + miss1.length + '개 업종 제외' : '') + (est1.length ? ' · 추정 ' + est1.length + '개 포함' : '')],
        ['지역 안 비중', shr == null ? '–' : fmt(shr, 2), shr == null ? '' : '%', Rn + ' 전체 종사자 대비' + (nsh != null ? ' · ' + refName + ' 같은 업종의 ' + fmt(nsh, 1) + '%' : '')],
        ['입지계수', isRef || lqv == null ? '–' : fmt(lqv, 2), '', isRef ? '기준 지역이라 입지계수 없음' : refName + ' = 1.00, 종사자 기준'],
        ['연평균 증가율', cg == null ? '–' : signed(cg, 1), cg == null ? '' : '%', ys[j0] + '→' + Y1 + '년' + (est0.length ? '(' + ys[j0] + '년 값에 추정 ' + est0.length + '개 포함)' : '') + ' · ' + refName + ' ' + (ncg == null ? '–' : signed(ncg, 1) + '%') + (rs != null ? ' · 지역할당효과 ' + (Math.round(rs) ? signed(Math.round(rs)) : '0') + '명' : '')]].forEach(function (t) {
        var s2 = el('div', 'stat'); s2.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s2.appendChild(vv); s2.appendChild(el('div', 'd', t[3])); mini.appendChild(s2);
      });
      XV = null;
      var pc = card(grid, 'ks-mparts', Rn + ' · ' + GN + ' — 업종별 종사자(' + Y1 + '년)', '고른 업종 ' + sel.length + '개를 나란히 · 맨 윗줄은 합계(같은 업종의 상위·하위를 함께 고르면 합계에는 한 번만) · 줄을 누르면 그 업종 상세', true);
      var okp = parts.filter(function (o) { return o.e1 > 0; }).sort(function (a, c) { return c.e1 - a.e1; });
      if (okp.length) {
        if (!isRef) legend(pc, [['m-a', '입지계수 1.25 이상(특화)'], ['m-b', '그 밖의 업종']]);
        var mx = okp[0].e1, ax = axis(mx, 4);
        chartMore(pc, okp, 20, function (box, list) {
          V.barChart(box, list.map(function (o) { return { label: (kcode(o.c) + ' ' + o.name).length > 24 ? (kcode(o.c) + ' ' + o.name).slice(0, 23) + '…' : kcode(o.c) + ' ' + o.name, value: o.e1, cls: o.lq != null && o.lq >= 1.25 ? 'm-a' : 'm-b', aria: o.name + ' ' + fmt(o.e1) + '명', tip: { title: o.name + ' (' + kcode(o.c) + ', ' + o.lvn + ')', rows: [['종사자', fmt(o.e1) + '명'], ['묶음 안 비중', o.gsh == null ? (o.up ? '상위 업종에 포함' : '–') : fmt(o.gsh, 1) + '%'], ['입지계수', o.lq == null ? '–' : fmt(o.lq, 2)], ['연평균 증가율', o.cg == null ? '–' : signed(o.cg, 1) + '%']] }, onClick: function () { openOne(o.c); } }; }),
            { max: ax.max, ticks: ax.ticks, tickFmt: compact, valFmt: fmt, aria: GN + ' 업종별 종사자' });
        });
      }
      var headP = ['코드', '업종명', '단계', '사업체(개)', '종사자(명)', '묶음 안 비중(%)', '지역 안 비중(%)'].concat(isRef ? [] : ['입지계수']).concat(['연평균 증가율(%)', refName + ' 연평균(%)']);
      var tw = el('div'); pc.appendChild(tw);
      var tot = { cells: ['합계', GN, sel.length + '개 업종', n1 == null ? '–' : fmt(n1), e1 == null ? '–' : fmt(e1), e1 == null ? '–' : '100.0', shr == null ? '–' : fmt(shr, 2)].concat(isRef ? [] : [lqv == null ? '–' : fmt(lqv, 2)]).concat([cg == null ? '–' : sgn(cg, 1), ncg == null ? '–' : sgn(ncg, 1)]), on: true, pin: true };
      table(tw, headP, [tot].concat(parts.slice().sort(function (a, c) { return (c.e1 || -1) - (a.e1 || -1); }).map(function (o) {
        return { cells: [kcode(o.c), o.name, o.lvn, o.st || o.n1 == null ? (o.st || '–') : fmt(o.n1), o.st || fmt(o.e1), o.up ? '상위 ' + kcode(o.up) + '에 포함' : o.gsh == null ? '–' : fmt(o.gsh, 1), o.sh == null ? '–' : fmt(o.sh, 2)].concat(isRef ? [] : [o.lq == null ? '–' : fmt(o.lq, 2)]).concat([o.cg == null ? '–' : sgn(o.cg, 1) + (o.y0 !== ys[i0] ? '(' + o.y0 + '~)' : ''), o.ncg == null ? '–' : sgn(o.ncg, 1)]), go: function () { openOne(o.c); } };
      })), { text: 3, page: 30, limit: 1500 });
      var nts = [];
      if (parts.some(function (o) { return o.st === '미공표'; })) nts.push('미공표: 이 지역의 ' + D.name + '에서 공표하지 않는 단계라 업종별 값이 없습니다' + (est1.length ? '. 합계에는 보완 추정(공표된 상위 업종 값 × 같은 업종 구성비)으로 ' + est1.length + '개 업종을 넣었습니다' : '') + '.');
      if (miss1.length) nts.push('비공개(X): 사업체가 적어 공표되지 않은 ' + miss1.length + '개 업종(' + miss1.map(kcode).join(', ') + ')은 합계에서 빠졌습니다.');
      if (parts.some(function (o) { return o.up; })) nts.push('상위 업종에 포함: 함께 고른 상위 업종 안에 든 업종은 업종별로만 보이고 합계에는 한 번만 더했습니다.');
      if (nts.length) pc.appendChild(el('p', 'note', nts.join(' ')));
      (function () { // 그래프 읽기
        var L = [], t3 = okp.filter(function (o) { return !o.up; }).slice(0, 3);
        if (e1 != null) L.push(Y1 + '년 ' + Rn + ' ' + GN + ' 종사자는 ' + fmt(e1) + '명' + (shr != null ? '으로 지역 전체 종사자의 ' + fmt(shr, 2) + '%' : '') + (t3.length >= 2 ? ' — 업종별로는 ' + t3.map(function (o) { return o.name + '(' + fmt(o.e1) + '명, ' + fmt(o.gsh, 1) + '%)'; }).join(', ') + ' 순' : ''));
        if (!isRef && lqv != null) { var hi = okp.filter(function (o) { return o.lq != null && o.lq >= 1.25; }); L.push('묶음 입지계수는 ' + fmt(lqv, 2) + '로 ' + refName + '보다 ' + (lqv >= 1 ? '비중이 높음' : '비중이 낮음') + (hi.length ? ' — 입지계수 1.25 이상 업종은 ' + hi.length + '개(' + hi.slice(0, 3).map(function (o) { return o.name; }).join(', ') + (hi.length > 3 ? ' 등' : '') + ')' : '')); }
        // 업종끼리 증가율은 시작 해가 같은 업종끼리만 견준다(소분류 이하는 2023년부터 공표된 경우가 많음)
        var gOk = function (o) { return o.cg != null && !o.up && o.x0 >= 100; }; // 시작 해 100명 미만은 튀는 값이라 견주지 않음(분류 단계로 보기와 같은 기준)
        var cy = {}; okp.forEach(function (o) { if (gOk(o)) cy[o.y0] = (cy[o.y0] || 0) + 1; });
        var gy = +Object.keys(cy).sort(function (a, c) { return cy[c] - cy[a] || a - c; })[0];
        var gr = okp.filter(function (o) { return gOk(o) && o.y0 === gy; }).sort(function (a, c) { return c.cg - a.cg; });
        if (cg != null) L.push(ys[j0] + '→' + Y1 + '년 묶음 종사자 연평균 ' + signed(cg, 1) + '%' + (ncg != null ? '(' + refName + ' ' + signed(ncg, 1) + '%)' : '') + (est0.length ? ', ' + ys[j0] + '년 값에는 공표되지 않은 ' + est0.length + '개 업종의 추정이 들어 있음' : ''));
        if (gr.length >= 2) L.push(gy + '→' + Y1 + '년 ' + (Y1 - gy > 1 ? '연평균 ' : '') + '증가율은 ' + J(gr[0].name + '(' + signed(gr[0].cg, 1) + '%)', '이', '가') + ' 가장 높고 ' + J(gr[gr.length - 1].name + '(' + signed(gr[gr.length - 1].cg, 1) + '%)', '이', '가') + ' 가장 낮음' + (gr.length < okp.filter(function (o) { return o.cg != null && !o.up; }).length ? '(' + gy + '년부터 값이 있고 그해 종사자 100명 이상인 ' + gr.length + '개 업종 기준)' : ''));
        if (L.length) readBox(pc, L);
      })();
      var pf = el('div', 'rx-foot'); pc.appendChild(pf);
      csvButton(pf, Rn.replace(/\s+/g, '') + '_' + GN.replace(/[\s/]+/g, '') + '_업종별_' + ys[i0] + '-' + Y1, ['코드', '업종명', '단계', '사업체(개)', '종사자(명)', '묶음 안 비중(%)', '지역 안 비중(%)', '입지계수', '연평균 증가율(%)', refName + ' 연평균(%)', '비고'], function () {
        return [['합계', GN, sel.length + '개 업종', n1, e1, e1 == null ? null : 100, shr == null ? null : +shr.toFixed(3), lqv == null ? null : +lqv.toFixed(3), cg == null ? null : +cg.toFixed(3), ncg == null ? null : +ncg.toFixed(3), (miss1.length ? '비공개 ' + miss1.length + '개 제외' : '') + (est1.length ? ' 추정 ' + est1.length + '개 포함' : '')]].concat(parts.map(function (o) {
          return [kcode(o.c), o.name, o.lvn, o.st ? o.st : o.n1, o.st ? o.st : o.e1, o.gsh == null ? null : +o.gsh.toFixed(3), o.sh == null ? null : +o.sh.toFixed(3), o.lq == null ? null : +o.lq.toFixed(3), o.cg == null ? null : +o.cg.toFixed(3), o.ncg == null ? null : +o.ncg.toFixed(3), o.up ? '상위 ' + kcode(o.up) + '에 포함' : ''];
        }));
      });
      src(pf, '자료: ' + ksrc + ' ' + Y1 + '년. 합계는 고른 업종의 공표값을 더한 값' + (kst.gest !== false ? '(공표되지 않은 단계·해는 상위 업종 × 구성비로 추정)' : '') + '. 입지계수 기준: ' + refName + ' 같은 묶음 비중.');
      // 연도별 추이
      XV = null;
      var tc = card(grid, 'ks-mtrend', '연도별 추이: ' + GN, Rn + (isRef ? '' : '과 ' + refName) + ' · 종사자 지수(첫해 = 100) · ' + ys[i0] + '~' + Y1 + '년 · ' + D.name, true);
      var ser = [{ name: Rn.length > 10 ? (BY[kst.rid].short || BY[kst.rid].name) : Rn, cls: 'c1', raw: gs.slice(i0, i1 + 1) }];
      if (!isRef && ngs) ser.push({ name: refName, cls: 'nat', raw: ngs.slice(i0, i1 + 1) });
      if (i1 > i0) chartBox(tc, function (box) { multiLines(box, ser.map(function (x) { return { name: x.name, cls: x.cls, raw: x.raw.slice() }; }), ys.slice(i0, i1 + 1)); });
      var ty = []; for (var yi = i0; yi <= i1; yi++) ty.push(yi);
      var tt2 = el('div'); tc.appendChild(tt2);
      table(tt2, ['연도', '사업체(개)', '종사자(명)', '지역 안 비중(%)'].concat(isRef ? [] : [refName + ' 같은 묶음 종사자(명)']).concat(['비고']), ty.map(function (k) {
        var x = gs[k], tk = v(b, '0', 1, k), mi = ((b.__gmiss || [])[k] || []).length, es = ((b.__gest || [])[k] || []).length;
        return { cells: [String(ys[k]), g[0] && g[0][k] != null ? fmt(g[0][k]) : '–', x == null ? '–' : fmt(x), x != null && tk ? fmt(x / tk * 100, 2) : '–'].concat(isRef ? [] : [ngs && ngs[k] != null ? fmt(ngs[k]) : '–']).concat([(mi ? '비공개 ' + mi + '개 제외' : '') + (mi && es ? ' · ' : '') + (es ? '추정 ' + es + '개 포함' : '')]) };
      }), { text: 1 });
      (function () {
        var L = [];
        if (e0 != null && e1 != null && yrs > 0) L.push(ys[j0] + '→' + Y1 + '년 ' + Rn + ' ' + GN + ' 종사자는 ' + fmt(e0) + '명에서 ' + fmt(e1) + '명으로 ' + (e1 - e0 >= 0 ? fmt(e1 - e0) + '명 늘어남' : fmt(e0 - e1) + '명 줄어듦') + '(연평균 ' + signed(cg, 1) + '%)' + (ncg != null ? ', 같은 기간 ' + refName + ' 연평균 ' + signed(ncg, 1) + '%' : ''));
        if (j0 > i0) L.push(ys[i0] + '년 값은 구성 업종이 공표되지 않아 ' + ys[j0] + '년부터 계산함');
        if (L.length) readBox(tc, L);
      })();
      src(tc, '자료: ' + ksrc + '. 지수는 값이 있는 첫해를 100으로 둔 값입니다.');
      // 견줄 지역
      XV = null;
      var cc = card(grid, 'ks-mcmp', '견줄 지역: ' + GN + '(' + Y1 + '년)', '「분석 조건」의 견줄 지역 기준 · 진하게 표시한 막대가 지금 고른 지역', true);
      var cbx = el('div'); cc.appendChild(cbx); cbx.appendChild(el('p', 'note', '비교 자료를 불러오는 중…'));
      kCmpRows('@', ds, i0, i1).then(function (res) {
        cbx.textContent = '';
        var rr = res.rows.filter(function (x) { return x.e != null; }), who = res.who;
        if (!rr.length) { cbx.appendChild(el('p', 'note', who + ' 가운데 이 묶음 값을 구할 수 있는 곳이 없습니다.')); return; }
        var lab = function (id) { return id === '00' ? '전국' : who === '고른 지역' || BY[id].level === 2 ? xShort(id) : (BY[id].short || BY[id].name); };
        var two = el('div', 'ks-two'); cbx.appendChild(two);
        [['e', who + '별 종사자(명)', fmt], ['lq', who + '별 입지계수(' + refName + ' = 1.00)', function (x) { return fmt(x, 2); }]].forEach(function (m) {
          var l = rr.filter(function (x) { return x[m[0]] != null; }).sort(function (a, c) { return c[m[0]] - a[m[0]]; }), w = el('div'); two.appendChild(w);
          w.appendChild(el('p', 'cmp-t', m[1])); if (!l.length) return;
          var ax2 = axis(l[0][m[0]], 4);
          chartBox(w, function (box) { V.barChart(box, l.map(function (x) { return { label: lab(x.id), value: x[m[0]], cls: x.id === kst.rid ? 'm-a' : 'm-m', strong: x.id === kst.rid, aria: BY[x.id].name + ' ' + m[2](x[m[0]]), tip: { title: BY[x.id].name, rows: [['종사자', fmt(x.e) + '명'], ['지역 안 비중', x.sh == null ? '–' : fmt(x.sh, 2) + '%'], ['입지계수', x.lq == null ? '–' : fmt(x.lq, 2)], ['연평균 증가율', x.cg == null ? '–' : signed(x.cg, 1) + '%']] } }; }), { max: ax2.max, ticks: ax2.ticks, tickFmt: m[0] === 'e' ? compact : function (x) { return fmt(x, 1); }, valFmt: m[2], aria: m[1] }); });
        });
        var srt = rr.slice().sort(function (a, c) { return c.e - a.e; }), tb = el('div'); cbx.appendChild(tb);
        table(tb, ['지역', '종사자(명)', '지역 안 비중(%)', '입지계수', '연평균 증가율(%)', '비고'], srt.map(function (x) { return { cells: [x.id === '00' ? '전국' : fullName(BY[x.id]), fmt(x.e), x.sh == null ? '–' : fmt(x.sh, 2), x.lq == null ? '–' : fmt(x.lq, 2), x.cg == null ? '–' : sgn(x.cg, 1), x.miss ? '비공개 ' + x.miss + '개 업종 제외' : ''], on: x.id === kst.rid }; }), { text: 1, page: 20 });
        if (srt.some(function (x) { return x.miss; })) cbx.appendChild(el('p', 'note', '비고에 ‘비공개 제외’가 있는 지역은 사업체가 적어 공표되지 않은(X) 업종을 빼고 더한 값이라, 실제보다 작을 수 있습니다.'));
        var gone = res.rows.filter(function (x) { return x.e == null; });
        if (gone.length) cbx.appendChild(el('p', 'note', '값을 구할 수 없어 빠진 곳 ' + gone.length + '곳: ' + gone.slice(0, 8).map(function (x) { return (x.id === '00' ? '전국' : fullName(BY[x.id])) + (x.none ? '(' + x.none + ')' : ''); }).join(', ') + (gone.length > 8 ? ' 등' : '') + '.'));
        var L = [], me = srt.map(function (x) { return x.id; }).indexOf(kst.rid);
        if (srt.length >= 2) L.push(Y1 + '년 ' + GN + ' 종사자가 가장 많은 곳은 ' + srt.slice(0, 3).map(function (x) { return lab(x.id) + '(' + fmt(x.e) + '명)'; }).join(', ') + ' 순' + (me >= 0 ? ' — ' + J(lab(kst.rid), '은', '는') + ' ' + srt.length + '곳 가운데 ' + (me + 1) + '위' : ''));
        var lqs = rr.filter(function (x) { return x.lq != null; }).sort(function (a, c) { return c.lq - a.lq; });
        if (lqs.length >= 2) L.push('입지계수가 가장 높은 곳은 ' + lqs.slice(0, 3).map(function (x) { return lab(x.id) + '(' + fmt(x.lq, 2) + ')'; }).join(', ') + ' 순');
        if (L.length) readBox(cc, L);
        src(cc, '자료: ' + ksrc + '. 견줄 지역 값도 같은 업종을 같은 방법으로 더했습니다' + (kst.gest !== false ? '(공표되지 않은 단계는 상위 업종 × 구성비로 추정)' : '') + '.');
      }).catch(function (er) { cbx.textContent = ''; cbx.appendChild(el('p', 'note', er && er.message ? er.message : '비교 자료를 불러오지 못했습니다.')); });
      // 보고서
      var act = el('div', 'ip-bar ks-act'); M0.appendChild(act);
      var rb2 = el('button', 'csv', '이 업종 묶음으로 보고서 만들기(스마트 분석)'); rb2.type = 'button'; act.appendChild(rb2);
      rb2.addEventListener('click', function () { SM.regs = [kst.rid]; SM.gcodes = sel.slice(); SM.gname = kst.gname; SM.gest = kst.gest !== false; SM.gfrom = 'table'; applyGroup(); SM.y0 = kst.y0 || null; SM.y1 = kst.y1 || null; SM.act = BY[kst.rid].level === 2 ? BY[kst.rid].parent : kst.rid; location.hash = 'analysis/smart/' + encodeURIComponent(smQuery()); });
    }
    function drawMain0(host) {
      if (kst.mode === 'multi') { drawMulti(host); return; }
      var M0 = host || main; M0.textContent = '';
      if (ro && !host) ro.disconnect();
      var K = kCalc(), rows = K.rows, ok = rows.filter(function (o) { return o.e1 != null; }), hid = rows.length - ok.length;
      var Rn = kst.rid === '00' ? '전국' : fullName(BY[kst.rid]), LVn = kLvName(kst.lv), scope = kst.dae ? kcode(kst.dae) + ' ' + kname(kst.dae, K.ds) : '전체 산업';
      function zoomTo(c) { kst.dae = c || ''; if (kst.dae && kst.lv <= kst.dae.length) kst.lv = 6; kst.sel = null; setHash(); drawCtl(); drawMain(); var t = document.getElementById('ks-tree'); if (t && t.scrollIntoView) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      var grid = el('div', 'charts'); M0.appendChild(grid);
      // 요약
      var sum = ok.reduce(function (s, o) { return s + o.e1; }, 0);
      var spec = ok.filter(function (o) { return o.lq != null && o.lq >= 1.25 && o.sh >= 0.1; });
      var big = ok.slice().sort(function (a, c) { return c.e1 - a.e1; })[0];
      var mini = el('div', 'stats rx-mini ks-sum'); grid.appendChild(mini);
      // 비공개 업종이 있으면 공표된 업종의 합과 공표 합계(그 범위의 총계)가 다르다: 둘을 함께 적는다
      var scopeT = kst.dae ? v(K.b, kst.dae, 1, K.i1) : K.t1;
      [[LVn + ' 업종', fmt(rows.length), '개', hid ? '비공개 ' + hid + '개 포함' : '모두 공표'], ['종사자 합', fmt(sum), '명', K.Y1 + '년 · ' + scope + (hid && scopeT != null && scopeT !== sum ? ' · 비공개 ' + hid + '개 업종 제외, 공표 합계 ' + fmt(scopeT) + '명' : '')],
        ['특화 업종', K.isRef ? '–' : fmt(spec.length), K.isRef ? '' : '개', K.isRef ? '기준 지역이라 입지계수 없음' : '입지계수 1.25 이상·지역 비중 0.1% 이상'],
        ['가장 큰 업종', big ? (big.name.length > 14 ? big.name.slice(0, 13) + '…' : big.name) : '–', '', big ? fmt(big.e1) + '명 · ' + kcode(big.c) : '']].forEach(function (t) {
        var s = el('div', 'stat'); s.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s.appendChild(vv); s.appendChild(el('div', 'd', t[3])); mini.appendChild(s);
      });

      // 나무지도
      (function () { // 데이터 고르기: 이 단계 업종을 종사자·사업체·입지계수·연평균 증가율로
        var kl = function () { return rows.filter(function (o) { return o.e1 > 0; }).map(function (o) { return { k: o.c, o: o }; }); }, kn = function (x) { return x.o.name; };
        var ksrc = DS[K.ds] ? DS[K.ds].org + ' 「' + DS[K.ds].name + '」(국가통계포털 ' + DS[K.ds].tbl + ')' : '';
        XV = XS({ unitWord: '업종', n: 20, ms: [XM('e', '종사자 수(명)', 'stock', '명', 0, ksrc, K.Y1 + '년', XR(kl, function (x) { return x.o.e1; }, kn), { total: (kst.dae ? v(K.b, kst.dae, 1, K.i1) : K.t1) || null })]
          .concat(K.isRef ? [] : [XM('lq', '입지계수(' + K.refName + ' = 1.00, 종사자 기준)', 'pt', '', 2, ksrc, K.Y1 + '년', XR(kl, function (x) { return x.o.lq; }, kn))])
          .concat([XM('cg', '종사자 연평균 증가율(%)', 'rate', '%', 1, ksrc, K.Y1 + '년', XR(kl, function (x) { return x.o.cg; }, kn))]) });
      })();
      var tm = card(grid, 'ks-tree', Rn + ' ' + scope + ' — ' + LVn + ' 종사자 구성(' + K.Y1 + '년)', '네모 크기는 종사자 수, 색은 ' + (K.isRef ? (K.late ? K.lateY : K.Y0) + '→' + K.Y1 + '년 연평균 증가율' : '입지계수(' + K.refName + ' 대비 특화 정도)') + '입니다. 굵은 글씨 묶음 이름(대분류·중분류·소분류)을 누르면 그 업종만 크게 확대되고, 네모를 누르면 아래에 상세가 나옵니다.', true);
      var crumb = el('div', 'tm-crumb'); tm.appendChild(crumb);
      var path = [''].concat(kst.dae ? KLV.filter(function (l) { return l[0] <= kst.dae.length; }).map(function (l) { return kAnc(kst.dae, l[0]); }) : []);
      path.forEach(function (c, i) {
        if (i) crumb.appendChild(document.createTextNode(' › '));
        var last = i === path.length - 1, a = el(last ? 'b' : 'button', last ? null : 'lnk', c ? kcode(c) + ' ' + kname(c, K.ds) : '전체 산업');
        if (!last) { a.type = 'button'; a.addEventListener('click', function () { zoomTo(c); }); }
        crumb.appendChild(a);
      });
      if (kst.dae) { var up = el('button', 'btn ghost tm-up', '한 단계 위로'); up.type = 'button'; up.addEventListener('click', function () { zoomTo(path[path.length - 2]); }); crumb.appendChild(up); }
      // 기준 지역(전국 등)은 입지계수가 모두 1이라 색을 연평균 증가율로 칠한다
      var GR_EDGES = [-5, -2, -0.5, 0.5, 2, 5];
      function tmCls(o) { return K.isRef ? (o.cg == null ? 'na' : DIV_CLS[binOf(o.cg, GR_EDGES)]) : lqCls(o.lq); }
      if (!K.isRef) legend(tm, [['n3', '0.5 미만'], ['n2', '0.5~0.8'], ['n1', '0.8~0.95'], ['mid', '0.95~1.05'], ['p1', '1.05~1.25'], ['p2', '1.25~2'], ['p3', '2 이상']].map(function (x) { return ['ch-' + x[0], x[1]]; }));
      else legend(tm, [['n3', '−5% 미만'], ['n2', '−5~−2%'], ['n1', '−2~−0.5%'], ['mid', '±0.5%'], ['p1', '0.5~2%'], ['p2', '2~5%'], ['p3', '5% 이상']].map(function (x) { return ['ch-' + x[0], '연평균 ' + x[1]]; }));
      // 묶음 단계: 확대한 업종 바로 아래 단계(그 단계가 표시 단계보다 위일 때만)
      var zl = kst.dae ? kst.dae.length : 0, nextL = KLV.map(function (l) { return l[0]; }).filter(function (n) { return n > zl; })[0] || 0;
      var groupLen = nextL && nextL < kst.lv ? nextL : 0;
      chartBox(tm, function (box) {
        V.fresh(box);
        var W = box.clientWidth; if (!W) return;
        var H = Math.round(Math.min(760, Math.max(420, W * (W < 560 ? 1.15 : 0.62))));
        var svg = S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': Rn + ' ' + LVn + ' 종사자 나무지도', 'class': 'treemap' }); box.appendChild(svg);
        var items = ok.filter(function (o) { return o.e1 > 0; });
        var groups = [];
        if (groupLen) {
          var gm = {};
          items.forEach(function (o) { var g = kAnc(o.c, groupLen); (gm[g] = gm[g] || []).push(o); });
          groups = Object.keys(gm).map(function (g) { var l = gm[g].sort(function (a, c) { return c.e1 - a.e1; }); return { g: g, v: l.reduce(function (s, o) { return s + o.e1; }, 0), kids: l }; }).sort(function (a, c) { return c.v - a.v; });
        } else groups = [{ g: null, v: sum, kids: items.sort(function (a, c) { return c.e1 - a.e1; }) }];
        function cell(o, r, gx) {
          var gN = S('g', { 'class': 'tm-c', tabindex: '0', role: 'button', 'aria-label': o.name + ' ' + fmt(o.e1) + '명' }, svg);
          var rc = S('rect', { x: r.x + 0.5, y: r.y + 0.5, width: Math.max(0, r.w - 1), height: Math.max(0, r.h - 1), 'class': 'ch-' + tmCls(o) + (kst.sel === o.c ? ' tm-on' : '') }, gN);
          if (r.w > 50 && r.h > 18) {
            var tone = lum(rc) < 0.19 ? ' tm-dk' : ' tm-lt';
            var maxCh = Math.floor((r.w - 10) / 12.5), nm = o.name.length > maxCh ? o.name.slice(0, Math.max(1, maxCh - 1)) + '…' : o.name;
            T(gN, r.x + 5, r.y + 16, nm, 'tm-t' + tone);
            if (r.h > 36 && r.w > 64) T(gN, r.x + 5, r.y + 31, fmt(o.e1) + '명' + (o.lq != null ? ' · ' + fmt(o.lq, 2) : ''), 'tm-v' + tone);
          }
          V.bindTip(box, gN, function () {
            var tr = [['코드', kcode(o.c)], ['종사자', fmt(o.e1) + '명'], ['사업체', o.n1 == null ? '비공개' : fmt(o.n1) + '개'], ['지역 안 비중', o.sh == null ? '–' : fmt(o.sh, 2) + '%']];
            if (!K.isRef) tr.push(['입지계수', o.lq == null ? '–' : fmt(o.lq, 2)], [K.refName + ' 대비', o.nsh == null ? '–' : fmt(o.nsh, 1) + '%']);
            tr.push(['연평균 증가율', o.cg == null ? '–' : signed(o.cg, 1) + '%']);
            if (gx) tr.push(['상위 업종', kname(gx, K.ds)]);
            if (o.c.length < 6 && kidsOf(K.b, o.c).length) tr.push(['', '누르면 이 업종을 확대해서 봅니다']);
            return { title: o.name, rows: tr };
          });
          var canZoom = o.c.length < 6 && kidsOf(K.b, o.c).length > 0;
          var pick = function () { if (canZoom) { zoomTo(o.c); return; } kst.sel = o.c; showDetail(o); draw(); };
          gN.addEventListener('click', pick); gN.addEventListener('keydown', function (e) { if (e.key === 'Enter') pick(); });
        }
        var draw = function () { box._draw(); };
        var LC = {};
        function lum(rc) { return cssLum(getComputedStyle(rc).fill); }
        squarify(groups, 0, 0, W, H).forEach(function (gr) {
          var g = gr.it, r = gr;
          if (!g.g) { squarify(g.kids.map(function (o) { return { v: o.e1, o: o }; }), r.x, r.y, r.w, r.h).forEach(function (q) { cell(q.it.o, q, null); }); return; }
          var hd = r.h > 40 && r.w > 60 ? 20 : 0;
          S('rect', { x: r.x, y: r.y, width: r.w, height: r.h, 'class': 'tm-g' }, svg);
          var gh = S('g', { 'class': 'tm-gh', tabindex: '0', role: 'button', 'aria-label': kname(g.g, K.ds) + ' 확대해서 보기' }, svg);
          S('rect', { x: r.x + 1, y: r.y + 1, width: Math.max(0, r.w - 2), height: hd ? hd : Math.max(0, Math.min(r.h - 2, 12)), 'class': 'tm-hb' }, gh);
          if (hd) { var gn = kcode(g.g) + ' ' + kname(g.g, K.ds), mc = Math.floor((r.w - 30) / 12.5); T(gh, r.x + 5, r.y + 15, (gn.length > mc ? gn.slice(0, Math.max(1, mc - 1)) + '…' : gn), 'tm-h'); if (r.w > 90) T(gh, r.x + r.w - 6, r.y + 15, '⤢', 'tm-z', 'end'); }
          V.bindTip(box, gh, function () { return { title: kname(g.g, K.ds) + ' (' + kcode(g.g) + ')', rows: [['종사자', fmt(g.v) + '명'], ['업종 수', g.kids.length + '개'], ['', '누르면 이 업종만 크게 봅니다']] }; });
          var zg = function () { zoomTo(g.g); };
          gh.addEventListener('click', zg); gh.addEventListener('keydown', function (e) { if (e.key === 'Enter') zg(); });
          squarify(g.kids.map(function (o) { return { v: o.e1, o: o }; }), r.x + 1, r.y + hd + 1, r.w - 2, r.h - hd - 2).forEach(function (q) { cell(q.it.o, q, g.g); });
        });
      });
      tm.appendChild(el('p', 'note', (hid ? '국가통계포털에서 비공개(X)인 ' + hid + '개 업종은 그림에서 빠졌고 표에는 ‘비공개’로 남아 있습니다. ' : '') + (groupLen ? '굵은 테두리와 이름 띠는 ' + kLvName(groupLen) + ' 묶음입니다. 이름 띠(⤢)를 누르면 그 ' + kLvName(groupLen) + '만 크게 보입니다.' : '')));
      src(tm, '자료: ' + DS[K.ds].org + ' 「' + DS[K.ds].name + '」 ' + K.Y1 + '년' + (K.ds === 'est' && K.Y1 === 2024 ? '(2024년 확정치)' : '') + '. 입지계수 기준: ' + K.refName + ' 같은 업종 비중.');

      // 상위 업종 막대 두 개
      // 그래프 읽기(나무지도): 쏠림 정도, 큰 묶음, 특화 또는 증감
      var IT = ok.filter(function (o) { return o.e1 > 0; }).sort(function (a, c) { return c.e1 - a.e1; });
      function kpc(x) { return fmt(x / sum * 100, 1) + '%'; }
      function kSum(l) { return l.reduce(function (s, o) { return s + o.e1; }, 0); }
      // 증가율 비교: 시작 연도가 같은 업종끼리만(소분류 이하는 2023년부터 공표된 경우가 많음), 시작값 100명 미만은 빼서 작은 업종의 튀는 값 제외
      function kGr(l) {
        var c = {}; l = l.filter(function (o) { return o.cg != null && o.e0 >= 100; });
        l.forEach(function (o) { c[o.y0] = (c[o.y0] || 0) + 1; });
        var y0 = +Object.keys(c).sort(function (a, b) { return c[b] - c[a] || a - b; })[0], n = K.Y1 - y0;
        return { rows: l.filter(function (o) { return o.y0 === y0; }).sort(function (a, b) { return b.cg - a.cg; }), per: y0 + '→' + K.Y1 + '년', ann: n > 1 ? '연평균 ' : '' };
      }
      // 증가율이 크게 튀면(±50% 이상) 시작·끝 종사자 수를 함께 적는다
      function kG(o, ann) { return (ann || '') + signed(o.cg, 1) + '%' + (Math.abs(o.cg) >= 50 ? ', ' + fmt(o.e0) + '→' + fmt(o.e1) + '명' : ''); }
      if (IT.length && sum) (function () {
        var L = [], N = IT.length;
        L.push(K.Y1 + '년 ' + Rn + ' ' + scope + ' 종사자 ' + fmt(sum) + '명' + (hid ? '(공표된 업종 합)' : '') + ' 가운데 가장 큰 ' + LVn + ' 업종은 **' + IT[0].name + '**(' + fmt(IT[0].e1) + '명, ' + kpc(IT[0].e1) + ')');
        if (N >= 10) L.push('상위 5개 업종이 종사자의 ' + kpc(kSum(IT.slice(0, 5))) + ', 상위 10개 업종이 ' + kpc(kSum(IT.slice(0, 10))) + '를 차지함(' + LVn + ' ' + fmt(N) + '개 업종 가운데)');
        if (groupLen) {
          var gm = {}; IT.forEach(function (o) { var g = kAnc(o.c, groupLen); gm[g] = (gm[g] || 0) + o.e1; });
          var gs = Object.keys(gm).sort(function (a, c) { return gm[c] - gm[a]; });
          if (gs.length >= 2) L.push(kLvName(groupLen) + ' 묶음으로 보면 ' + gs.slice(0, 3).map(function (g) { return kname(g, K.ds) + '(' + kpc(gm[g]) + ')'; }).join(', ') + ' 순으로 큼');
        }
        if (!K.isRef) {
          var sp = spec.slice().sort(function (a, c) { return c.e1 - a.e1; }), hi = IT.filter(function (o) { return o.lq != null && o.lq >= 1; });
          L.push(sp.length ? '특화 업종(입지계수 1.25 이상·지역 비중 0.1% 이상)은 ' + sp.length + '개, 종사자 ' + fmt(kSum(sp)) + '명으로 ' + kpc(kSum(sp)) + ' — 그 가운데 가장 큰 업종은 ' + sp[0].name + '(입지계수 ' + fmt(sp[0].lq, 2) + ')'
            : '특화 업종(입지계수 1.25 이상·지역 비중 0.1% 이상)은 없음');
          if (hi.length) L.push('종사자의 ' + kpc(kSum(hi)) + '가 ' + K.refName + '보다 비중이 높은 업종(입지계수 1 이상)에서 일함');
        }
        var GR = kGr(IT.filter(function (o) { return o.e1 / sum >= 0.005; })), gr = GR.rows;
        if (gr.length >= 3) {
          var up = gr.filter(function (o) { return o.cg > 0; }).length, z = gr[gr.length - 1];
          L.push('종사자 비중 0.5% 이상인 ' + gr.length + '개 업종 가운데 ' + GR.per + ' 종사자가 늘어난 업종 ' + up + '개, 줄어든 업종 ' + gr.filter(function (o) { return o.cg < 0; }).length + '개 — 가장 빠르게 늘어난 업종은 ' + gr[0].name + '(' + kG(gr[0], GR.ann) + '), ' + (z.cg < 0 ? '가장 많이 줄어든 업종은 ' : '가장 더디게 늘어난 업종은 ') + z.name + '(' + kG(z, GR.ann) + ')');
          if (!K.isRef) {
            var gn = gr.filter(function (o) { return o.ncg != null; }), fast = gn.filter(function (o) { return o.cg > o.ncg; }).length;
            if (gn.length >= 3) L.push('이 ' + gn.length + '개 가운데 같은 업종의 ' + K.refName + ' 증가율보다 빨리 늘어난 업종은 ' + fast + '개');
          }
        }
        readBox(tm, L);
      })();
      function topBars(id, title, sub, all, val, f, cls, rd) {
        if (!all.length) return;
        if (Q) { // 데이터 고르기: 업종을 종사자 수(구성비)·입지계수·연평균 증가율로, 정렬·상위 N
          var kr = function (f, flt) { return function () { return all.filter(flt || function () { return true; }).map(function (o) { var v0 = f(o); return v0 == null ? null : { k: o.c, name: o.name, v: v0 }; }).filter(Boolean); }; };
          var ksrc = DS[K.ds] ? DS[K.ds].org + ' 「' + DS[K.ds].name + '」(국가통계포털 ' + DS[K.ds].tbl + ')' : '';
          XV = { kind: 'xs', focus: '', unitWord: '업종', colName: '업종', g: 'rank', t: 'raw', s: 'd', n: 20, m: id === 'ks-topl' ? 'lq' : 'e',
            ms: [{ k: 'e', name: '종사자 수(명, ' + K.Y1 + '년)', short: '종사자 수', type: 'stock', unit: '명', d: 0, src: ksrc, at: K.Y1 + '년', total: (kst.dae ? v(K.b, kst.dae, 1, K.i1) : K.t1) || null, rows: kr(function (o) { return o.e1; }) }]
              .concat(K.isRef ? [] : [{ k: 'lq', name: '입지계수(' + K.refName + ' = 1.00, 종사자 기준)', short: '입지계수', type: 'pt', unit: '', d: 2, src: ksrc + '. 입지계수 = (지역 안 업종 종사자 비중) ÷ (' + K.refName + ' 비중)', at: K.Y1 + '년', rows: kr(function (o) { return o.lq; }, id === 'ks-topl' ? function (o) { return o.e1 >= minE; } : null) }])
              .concat([{ k: 'cg', name: '종사자 연평균 증가율(%)', short: '연평균 증가율', type: 'rate', unit: '%', d: 1, src: ksrc, at: K.Y1 + '년', rows: kr(function (o) { return o.cg; }) }]) };
        }
        var c = card(grid, id, title, sub, false), mx = Math.max.apply(null, all.map(val)), ax = axis(mx, 4);
        if (id === 'ks-tope' && !K.isRef) legend(c, [['a', '입지계수 1.25 이상(특화)'], ['b', '그 밖의 업종']]);
        chartMore(c, all, 20, function (box, list) {
          V.barChart(box, list.map(function (o) { return { label: (o.name.length > 20 ? o.name.slice(0, 19) + '…' : o.name), value: val(o), cls: cls(o), aria: o.name + ' ' + f(val(o)), tip: { title: o.name + ' (' + kcode(o.c) + ')', rows: [['종사자', fmt(o.e1) + '명'], ['입지계수', o.lq == null ? '–' : fmt(o.lq, 2)], ['연평균 증가율', o.cg == null ? '–' : signed(o.cg, 1) + '%']] }, onClick: function () { kst.sel = o.c; showDetail(o); } }; }),
            { max: ax.max, ticks: ax.ticks, tickFmt: f === fmt ? compact : function (x) { return fmt(x, 1); }, valFmt: f, aria: title });
        });
        if (rd) { var L = rd(all.slice(0, 20)); if (L && L.length) readBox(c, L); }
      }
      var minE = Math.max(30, Math.round((K.t1 || 0) * 0.0005));
      topBars('ks-tope', '종사자가 많은 ' + LVn + ' 20개', K.Y1 + '년 · ' + scope, ok.slice().sort(function (a, c) { return c.e1 - a.e1; }), function (o) { return o.e1; }, fmt, function (o) { return 'm-' + (o.lq != null && o.lq >= 1.25 ? 'a' : 'b'); }, function (l) {
        var L = [], n = l.length, ls = kSum(l);
        L.push(K.Y1 + '년 종사자가 가장 많은 ' + LVn + ' 업종은 ' + l.slice(0, 3).map(function (o) { return o.name + '(' + fmt(o.e1) + '명)'; }).join(', ') + ' 순');
        var whole = n >= ok.length;
        if (n >= 5 && sum && !whole) L.push('상위 ' + n + '개 업종 종사자 합은 ' + fmt(ls) + '명으로 ' + scope + ' 종사자의 ' + kpc(ls));
        if (!K.isRef) {
          var hi = l.filter(function (o) { return o.lq != null && o.lq >= 1.25; });
          L.push((whole ? '' : n + '개 가운데 ') + '입지계수 1.25 이상(주황 막대)인 업종은 ' + hi.length + '개' + (hi.length ? ' — ' + hi.slice(0, 3).map(function (o) { return o.name; }).join(', ') : '') + (hi.length > 3 ? ' 등' : ''));
        }
        var G2 = kGr(l), g = G2.rows;
        if (g.length >= 3) L.push(G2.per + ' ' + G2.ann + '증가율은 ' + J(g[0].name + '(' + kG(g[0]) + ')', '이', '가') + ' 가장 높고 ' + J(g[g.length - 1].name + '(' + kG(g[g.length - 1]) + ')', '이', '가') + ' 가장 낮음' + (g.length < n ? '(시작 해 종사자 100명 이상인 ' + g.length + '개 업종 기준)' : ''));
        return L;
      });
      if (!K.isRef) topBars('ks-topl', '입지계수가 높은 ' + LVn + ' 20개', '종사자 ' + fmt(minE) + '명 이상인 업종만(작은 업종의 튀는 값 제외)', ok.filter(function (o) { return o.lq != null && o.e1 >= minE; }).sort(function (a, c) { return c.lq - a.lq; }), function (o) { return o.lq; }, function (x) { return fmt(x, 2); }, function () { return 'm-a'; }, function (l) {
        var L = [], n = l.length;
        L.push(K.Y1 + '년 입지계수가 가장 높은 ' + LVn + ' 업종은 ' + l.slice(0, 3).map(function (o) { return o.name + '(' + fmt(o.lq, 2) + ')'; }).join(', ') + ' 순 — 1위 업종의 지역 안 비중은 ' + K.refName + ' 같은 업종 비중의 ' + fmt(l[0].lq, 2) + '배');
        var x2 = l.filter(function (o) { return o.lq >= 2; }).length, x1 = l.filter(function (o) { return o.lq >= 1; }).length, whole = n >= ok.filter(function (o) { return o.lq != null && o.e1 >= minE; }).length;
        L.push(whole ? '입지계수 1 이상 업종 ' + x1 + '개, 2 이상 업종 ' + x2 + '개' : '상위 ' + n + '개 가운데 입지계수 2 이상인 업종 ' + x2 + '개, ' + n + '번째 업종의 입지계수는 ' + fmt(l[n - 1].lq, 2));
        if (sum && !whole) L.push('이 ' + n + '개 업종 종사자 합은 ' + fmt(kSum(l)) + '명으로 ' + scope + ' 종사자의 ' + kpc(kSum(l)) + (l[0].nsh != null ? ' — 1위 업종은 ' + K.refName + ' 같은 업종 종사자의 ' + fmt(l[0].nsh, 1) + '%가 이 지역에 있음' : ''));
        if (!kst.dae && kst.lv > 1) {
          var cnt = {}; l.forEach(function (o) { var d = o.c.charAt(0); cnt[d] = (cnt[d] || 0) + 1; });
          var top = Object.keys(cnt).sort(function (a, c) { return cnt[c] - cnt[a]; })[0];
          if (top && cnt[top] >= 2 && cnt[top] < n) L.push(n + '개 가운데 ' + kname(top, K.ds) + '(대분류 ' + top + ') 업종이 ' + cnt[top] + '개로 가장 많음');
        }
        return L;
      });

      // 전체 표
      XV = LV('업종', ['대분류'], '개');
      var tc = card(grid, 'ks-table', Rn + ' ' + LVn + ' 전체 ' + fmt(rows.length) + '개 업종', K.Y0 + '→' + K.Y1 + '년 · ' + DS[K.ds].name + ' · 머리글 아래 단추로 정렬, 줄을 누르면 상세가 나옵니다', true);
      var tools = el('div', 'rx-tools'), q = el('input'); q.type = 'search'; q.placeholder = '업종 이름이나 코드로 찾기(예: 26111, 자동차)'; q.value = kst.q; q.setAttribute('aria-label', '업종 이름이나 코드로 찾기'); tools.appendChild(q); tc.appendChild(tools);
      var sortBox = el('div'); tc.appendChild(sortBox);
      var SORTS = [['e', '종사자'], ['lq', '입지계수'], ['cg', '증가율'], ['rs', '지역할당효과'], ['c', '코드 순']].filter(function (s) { return !(K.isRef && (s[0] === 'lq' || s[0] === 'rs')); });
      var head = ['코드', '산업명'].concat(kst.dae || kst.lv === 1 ? [] : ['대분류']).concat(['사업체(개)', '종사자(명)', '지역 안 비중(%)']).concat(K.isRef ? [] : [K.refName + ' 대비(%)', '입지계수']).concat(['연평균 증가율(%)', K.refName + ' 연평균(%)']).concat(K.isRef ? [] : ['지역할당효과(명)']);
      var tbox = el('div'); tc.appendChild(tbox);
      var tv = null;
      function sorted() {
        var f = kst.q.trim(), nf = norm(f), list = rows.filter(function (o) { return !f || kcode(o.c).indexOf(f) === 0 || norm(o.name).indexOf(nf) >= 0; });
        var key = kst.sort, nul = function (x) { return x == null ? -Infinity : x; };
        return list.sort(function (a, c) { return key === 'c' ? (a.c < c.c ? -1 : 1) : nul(c[key === 'e' ? 'e1' : key]) - nul(a[key === 'e' ? 'e1' : key]); });
      }
      function cells(o) {
        var x = [kcode(o.c), o.name].concat(kst.dae || kst.lv === 1 ? [] : [o.c.charAt(0)]).concat([o.n1 == null ? '비공개' : fmt(o.n1), o.e1 == null ? '비공개' : fmt(o.e1), o.sh == null ? '–' : fmt(o.sh, 2)]);
        if (!K.isRef) x.push(o.nsh == null ? '–' : fmt(o.nsh, 1), o.lq == null ? '–' : fmt(o.lq, 2));
        x.push(o.cg == null ? '–' : sgn(o.cg, 1), o.ncg == null ? '–' : sgn(o.ncg, 1));
        if (!K.isRef) x.push(o.rsi == null ? '–' : o.rsi ? signed(o.rsi) : '0');
        return x;
      }
      function fill() { tbox.textContent = ''; tv = table(tbox, head, sorted().map(function (o) { return { cells: cells(o), go: function () { kst.sel = o.c; showDetail(o); } }; }), { text: 2, page: 20, limit: 1500 }); }
      function drawSort() { sortBox.textContent = ''; seg(sortBox, SORTS, kst.sort, function (k) { kst.sort = k; drawSort(); fill(); }, '표 정렬'); }
      drawSort(); fill();
      q.addEventListener('input', function () { kst.q = q.value; fill(); });
      var foot = el('div', 'rx-foot'); tc.appendChild(foot);
      csvButton(foot, Rn.replace(/\s+/g, '') + '_' + LVn + '_' + K.Y0 + '_' + K.Y1, ['코드', '산업명', '대분류', '사업체(개)', '종사자(명)', '지역 안 비중(%)', K.refName + ' 대비(%)', '입지계수', '연평균 증가율(%)', K.refName + ' 연평균(%)', '지역할당효과(명)'], function () {
        return sorted().map(function (o) { return [kcode(o.c), o.name, o.c.charAt(0), o.n1 == null ? '비공개' : o.n1, o.e1 == null ? '비공개' : o.e1, o.sh == null ? null : +o.sh.toFixed(3), o.nsh == null ? null : +o.nsh.toFixed(3), o.lq == null ? null : +o.lq.toFixed(3), o.cg == null ? null : +o.cg.toFixed(3), o.ncg == null ? null : +o.ncg.toFixed(3), o.rs == null ? null : Math.round(o.rs)]; });
      });
      // 원자료처럼: 이 단계·범위의 모든 업종을 공표된 모든 연도·모든 항목(사업체·종사자 등)으로
      (function () {
        var Dk = DS[K.ds], hd = ['코드', '산업명', '대분류'];
        Dk.series.forEach(function (sn, j) { K.ys.forEach(function (y) { hd.push(sn + '(' + Dk.unit[j] + ') ' + y); }); });
        csvButton(foot, Rn.replace(/\s+/g, '') + '_' + LVn + '_' + Dk.name + '_' + K.ys[0] + '-' + K.ys[K.ys.length - 1] + '_전체연도', hd, function () {
          return rows.slice().sort(function (a, c) { return a.c < c.c ? -1 : 1; }).map(function (o) {
            var out = [kcode(o.c), o.name, o.c.charAt(0)];
            Dk.series.forEach(function (sn, j) { K.ys.forEach(function (y, i) { var x = v(K.b, o.c, j, i); out.push(x == null ? '' : x); }); });
            return out;
          });
        }).textContent = '연도별 전체 CSV(' + K.ys[0] + '~' + K.ys[K.ys.length - 1] + '년)';
      })();
      if (K.late) tc.insertBefore(el('p', 'note warn', '이 단계의 ' + fmt(K.late) + '개 업종은 국가통계포털에 ' + K.lateY + '년부터 공표되어, ' + (K.lateY < K.Y1 ? '연평균 증가율·지역할당효과를 ' + K.lateY + '→' + K.Y1 + '년으로 계산했습니다(대분류·중분류는 ' + K.Y0 + '년부터).' : '고른 기간(' + K.Y0 + '~' + K.Y1 + '년)에는 연평균 증가율·지역할당효과를 계산할 수 없어 ‘–’로 적었습니다. 「분석 조건」의 끝 해를 ' + K.lateY + '년보다 뒤로 고르면 계산됩니다.')), tools);
      src(foot, '자료: ' + DS[K.ds].org + ' 「' + DS[K.ds].name + '」 ' + K.Y0 + '~' + K.Y1 + '년' + (K.ds === 'est' && K.Y1 === 2024 ? '(2024년 확정치)' : '') + '. 비공개(X)는 0으로 바꾸지 않았습니다. 지역할당효과는 업종 하나를 한 단위로 본 변이할당분석 값입니다(종사자 × (지역 증가율 − ' + K.refName + ' 같은 업종 증가율)).');

      // 상세
      var det = card(grid, 'ks-detail', '업종 상세', '위 그림이나 표에서 업종을 누르세요', true);
      function showDetail(o) {
        det.textContent = '';
        var top = el('div', 'card-top'); top.appendChild(el('h4', null, o.name + ' (' + kcode(o.c) + ')')); det.appendChild(top); pngButton(det);
        det.appendChild(el('p', 'sub', Rn + ' · ' + K.Y1 + '년 · ' + DS[K.ds].name));
        // 상위 단계 사슬
        var chain = KLV.filter(function (l) { return l[0] <= o.c.length; }).map(function (l) { var c = kAnc(o.c, l[0]); return { lv: l[1], c: c, e: v(K.b, c, 1, K.i1), lq: K.isRef ? null : lq(K.b, K.rb, c, 1, K.i1) }; }).filter(function (x) { return K.b[x.c]; });
        det.appendChild(el('h5', null, '분류 단계별 값'));
        table(det, ['단계', '코드', '산업명', '종사자(명)', '지역 안 비중(%)'].concat(K.isRef ? [] : ['입지계수']), chain.map(function (x) { return { cells: [x.lv, kcode(x.c), kname(x.c, K.ds), x.e == null ? '비공개' : fmt(x.e), x.e == null || !K.t1 ? '–' : fmt(x.e / K.t1 * 100, 2)].concat(K.isRef ? [] : [x.lq == null ? '–' : fmt(x.lq, 2)]), on: x.c === o.c }; }), { text: 3 });
        var zb = el('div', 'chips'); zb.appendChild(el('span', 'chips-l', '이 단계로 확대해서 보기'));
        chain.filter(function (x) { return x.c.length < o.c.length || kidsOf(K.b, x.c).length; }).forEach(function (x) { var a = el('button', 'chip-btn', x.lv + ' ' + kcode(x.c)); a.type = 'button'; a.addEventListener('click', function () { zoomTo(x.c); }); zb.appendChild(a); });
        if (zb.children.length > 1) det.appendChild(zb);
        var kids = kidsOf(K.b, o.c).map(function (c) { return [c, v(K.b, c, 1, K.i1)]; }).filter(function (x) { return x[1] != null && x[1] > 0; }).sort(function (a, c) { return c[1] - a[1]; });
        if (kids.length) det.appendChild(el('p', 'note', '아래 단계(' + LEVEL_OF(kids.map(function (x) { return x[0]; })) + '): ' + kids.slice(0, 6).map(function (x) { return kname(x[0], K.ds) + ' ' + fmt(x[1]) + '명'; }).join(', ') + (kids.length > 6 ? ' 외 ' + (kids.length - 6) + '개' : '')));
        // 견줄 지역 비교(「분석 조건」의 견줄 지역: 같은 단위 자동·17개 시도·권역·시군구·직접 고른 지역)
        var cb = el('div'); det.appendChild(cb); cb.appendChild(el('p', 'note', '비교 자료를 불러오는 중…'));
        kCmpRows(o.c, K.ds, K.i0, K.i1).then(function (res) {
          cb.textContent = '';
          var rr = res.rows.filter(function (x) { return x.e != null && BY[x.id]; });
          if (rr.length < 2) { if (res.rows.length) cb.appendChild(el('p', 'note', res.who + ' 가운데 이 업종 값이 공표된 곳이 두 곳 미만이라 비교 그림을 그리지 않았습니다.')); return; }
          var who = res.who;
          var two = el('div', 'ks-two'); cb.appendChild(two);
          [['e', who + '별 종사자(명)', fmt], ['lq', who + '별 입지계수', function (x) { return fmt(x, 2); }]].forEach(function (m) {
            var l = rr.filter(function (x) { return x[m[0]] != null; }).sort(function (a, c) { return c[m[0]] - a[m[0]]; }), w = el('div'); two.appendChild(w);
            w.appendChild(el('p', 'cmp-t', m[1]));
            if (!l.length) return;
            var ax = axis(l[0][m[0]], 4);
            chartBox(w, function (box) { V.barChart(box, l.map(function (x) { return { label: x.id === '00' ? '전국' : res.who === '고른 지역' ? xShort(x.id) : (BY[x.id].short || BY[x.id].name), value: x[m[0]], cls: x.id === kst.rid ? 'm-a' : 'm-m', strong: x.id === kst.rid, aria: BY[x.id].name + ' ' + m[2](x[m[0]]), tip: { title: BY[x.id].name, rows: [['종사자', fmt(x.e) + '명'], ['입지계수', x.lq == null ? '–' : fmt(x.lq, 2)]] } }; }), { max: ax.max, ticks: ax.ticks, tickFmt: m[0] === 'e' ? compact : function (x) { return fmt(x, 1); }, valFmt: m[2], aria: m[1] }); });
          });
          var gone = res.rows.length - rr.length;
          cb.appendChild(el('p', 'note', '진하게 표시한 막대가 지금 고른 지역입니다. ' + (gone ? '비공개(X)·미공표인 ' + gone + '곳은 빠졌습니다. ' : '') + '견줄 지역은 맨 위 「분석 조건」에서 바꿉니다.'));
        }).catch(function (er) { cb.textContent = ''; cb.appendChild(el('p', 'note', er && er.message ? er.message : '비교 자료를 불러오지 못했습니다.')); });
        var bar = el('div', 'ip-bar'); det.appendChild(bar);
        var b1 = el('button', 'csv', '이 업종으로 분석 화면 열기'); b1.type = 'button'; bar.appendChild(b1);
        b1.addEventListener('click', function () { st.ds = K.ds; st.node = o.c; st.lvl = null; st.mm = 'lq'; go(kst.rid); });
        var b2 = el('button', 'csv', '이 업종 보고서 만들기(스마트 분석)'); b2.type = 'button'; bar.appendChild(b2);
        b2.addEventListener('click', function () { SM.regs = [kst.rid]; setOne(o.c); SM.y0 = kst.y0 || null; SM.y1 = kst.y1 || null; SM.act = BY[kst.rid].level === 2 ? BY[kst.rid].parent : kst.rid; location.hash = 'analysis/smart/' + encodeURIComponent(smQuery()); });
        if (det.scrollIntoView) det.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      if (kst.sel) { var so = rows.filter(function (o) { return o.c === kst.sel; })[0]; if (so) showDetail(so); }
    }
    document.title = '산업분류별 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
  }

  /* ───── 5극3특 분석 ───── */
  var KW = ['sudo', 'dongnam', 'daegyeong', 'jungbu', 'honam', '32', '35', '39'];
  function render5g3t() {
    st.page = '5g3t';
    if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: '5g3t', level: -1 });
    var head = el('div', 'rx-title');
    head.appendChild(el('p', 'crumb', '지역산업 분석 › 5극3특 분석'));
    head.appendChild(el('h3', null, '5극3특 분석'));
    head.appendChild(el('p', 'rx-meta', '5개 초광역권(수도권·동남권·대경권·중부권·호남권)과 3개 특별자치도(강원·전북·제주)를 한 화면에서 견줍니다. 권역 값은 소속 시도를 더한 것입니다.'));
    body.appendChild(head);
    if (!(Q && Q.path && regionPath(body, BY['00'], { refs: false, depth: '권역 값은 소속 시도를 더한 값 · 권역을 누르면 그 권역 화면으로' }))) {
      var chips = el('div', 'chips'); chips.appendChild(el('span', 'chips-l', '권역 바로가기'));
      KW.forEach(function (id) { var a = el('a', null, BY[id].name + (isGroup(BY[id]) ? '(' + BY[id].members.map(function (m) { return BY[m].short; }).join('·') + ')' : '')); a.href = '#analysis/' + id; chips.appendChild(a); });
      body.appendChild(chips);
    }
    if (window.GBX5) GBX5.mount(body, '5g3t'); // 「5극3특이란」 정책 해설(assets/explain5g.js)
    spanBar(body);
    Promise.all(KW.map(function (id) { return FILES[id] || region(id); })).then(function () {
      // 지도(권역)
      var r00 = BY['00']; st.rid = '00';
      if (!st.ds || !FILES['00'][st.ds]) { st.ds = 'est'; st.node = '0'; }
      mapCard(body, r00);
      // 권역 요약표
      var c = el('section', 'chart-card wide'); c.id = 'rx-5g'; body.appendChild(c);
      var h = el('div', 'card-top'); h.appendChild(el('h4', null, '권역별 핵심지표와 전국 대비 비중')); c.appendChild(h);
      var N = FILES['00'], ey = IDX.years.est, el_ = ey.length - 1, ei0 = w0(ey), ty = IDX.years.trade, tl = ty.length - 1;
      c.appendChild(el('p', 'sub', '종사자·사업체 ' + ey[el_] + '년(국가데이터처 전국사업체조사), 출하액 ' + IDX.years.mmc[IDX.years.mmc.length - 1] + '년(광업·제조업조사), 수출 ' + ty[tl] + '년(관세청), 증가율 ' + ey[ei0] + '→' + ey[el_] + '년'));
      function sumHs(t, i) { var s2 = 0; Object.keys(t.hs).forEach(function (k) { s2 += t.hs[k][0][i]; }); return s2; }
      var natE = N.est['0'][1][el_], natS = N.mmc['C'][2][IDX.years.mmc.length - 1], natX = sumHs(N.trade, tl);
      var rows = KW.map(function (id) {
        var F = FILES[id], e = F.est['0'][1][el_], n = F.est['0'][0][el_], cm = F.est['C'] ? F.est['C'][1][el_] : null;
        var ship = F.mmc && F.mmc['C'] ? F.mmc['C'][2][IDX.years.mmc.length - 1] : null, ex = F.trade ? sumHs(F.trade, tl) : null;
        return { id: id, name: BY[id].name, e: e, n: n, eSh: e / natE * 100, g: cagrW(F.est['0'][1], ey), mfg: cm != null ? cm / e * 100 : null, lq: lq(block(id, 'est'), block('00', 'est'), 'C', 1, el_),
          ship: ship, shipSh: ship != null ? ship / natS * 100 : null, ex: ex, exSh: ex != null ? ex / natX * 100 : null,
          nps: F.nps ? F.nps.reduce(function (t, z) { return t + z.emp; }, 0) : null, fac: F.factory ? F.factory.n : null, listed: F.listed ? F.listed.length : null };
      });
      // 비중 막대(입체 느낌의 가로 누적 대신 권역별 막대)
      var mets = [['종사자 비중(%)', 'eSh'], ['제조업 출하액 비중(%)', 'shipSh'], ['수출 비중(%)', 'exSh'], ['종사자 연평균 증가율(%)', 'g']];
      var gridM = el('div', 'cmp-grid'); c.appendChild(gridM);
      mets.forEach(function (mt) {
        var cell = el('div', 'cmp-m'); cell.appendChild(el('p', 'cmp-t', mt[0])); gridM.appendChild(cell);
        var vals = rows.map(function (r) { return r[mt[1]]; }), mx = Math.max.apply(null, vals.filter(function (x) { return x != null; }).map(Math.abs)) || 1;
        var list = el('div', 'cmp-bars'); cell.appendChild(list);
        rows.slice().sort(function (a, b) { return (b[mt[1]] || -1e9) - (a[mt[1]] || -1e9); }).forEach(function (r) {
          var x = r[mt[1]], row = el('div', 'cmp-bar go'); row.title = r.name + ' 분석으로 이동';
          row.addEventListener('click', function () { go(r.id); });
          row.appendChild(el('span', 'cmp-n', r.name));
          var tr = el('span', 'cmp-track'), f = el('span', 'cmp-fill g' + GCOL[r.id]); f.style.width = (x == null ? 0 : Math.abs(x) / mx * 100) + '%'; if (x != null && x < 0) f.classList.add('neg'); tr.appendChild(f); row.appendChild(tr);
          row.appendChild(el('span', 'cmp-v', x == null ? '–' : mt[1] === 'g' ? signed(x, 2) : fmt(x, 1)));
          list.appendChild(row);
        });
      });
      var head2 = ['권역', '종사자(명)', '전국 대비(%)', '연평균 증가율(%)', '사업체(개)', '제조업 비중(%)', '제조업 입지계수', '제조업 출하액', '수출(백만 달러)', '국민연금 가입자', '등록공장', '상장기업'];
      table(c, head2, rows.map(function (r) {
        return { cells: [r.name, fmt(r.e), fmt(r.eSh, 1), r.g == null ? '–' : signed(r.g, 2), fmt(r.n), r.mfg == null ? '–' : fmt(r.mfg, 1), r.lq == null ? '–' : fmt(r.lq, 2), r.ship == null ? '–' : money(r.ship), r.ex == null ? '–' : fmt(r.ex / 1000), r.nps == null ? '–' : fmt(r.nps), r.fac == null ? '–' : fmt(r.fac), r.listed == null ? '–' : fmt(r.listed)], go: function () { go(r.id); } };
      }));
      var foot = el('div', 'rx-foot'); c.appendChild(foot);
      csvButton(foot, '5극3특_핵심지표', head2, function () { return rows.map(function (r) { return [r.name, r.e, +r.eSh.toFixed(3), r.g == null ? null : +r.g.toFixed(3), r.n, r.mfg == null ? null : +r.mfg.toFixed(2), r.lq == null ? null : +r.lq.toFixed(3), r.ship, r.ex, r.nps, r.fac, r.listed]; }); });
      src(foot, '권역 값은 소속 시도를 더했습니다(한 시도라도 비공개인 칸은 비공개). 자료: 국가데이터처, 관세청, 국민연금공단, 한국산업단지공단, 금융감독원.');
      // 비교(8개 권역)
      var cc = el('section', 'chart-card wide rx-cmp'); cc.id = 'rx-cmp'; body.appendChild(cc);
      var hh = el('div', 'card-top'); hh.appendChild(el('h4', null, '권역별 업종 입지계수와 추이')); cc.appendChild(hh);
      var hold = el('div', 'rx-cmp-body'); cc.appendChild(hold);
      st.vs = '5g3t'; st.cmp = KW.slice(); drawCompare(hold, KW.slice());
      var sp5 = spanOf('00'), lab5 = Q ? Q.lab('5극3특 8개 권역·17개 시도', sp5 ? Q.span(sp5[0], sp5[1]) : '') : '';
      Array.prototype.forEach.call(body.querySelectorAll(':scope > .chart-card'), function (c5) { qlabel(c5, '5g3t', lab5, c5.id === 'rx-map' ? '권역이나 시도를 누르면 그 지역 분석 화면으로 넘어갑니다' : ''); });
      document.title = '5극3특 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
    });
  }

  /* ───── 읍면동(행정동) 지도: 국민연금 가입 사업장 ───── */
  function dongCard(body, r) {
    if (r.level !== 2 && r.id !== '29') return;
    var c = el('section', 'chart-card wide rx-mapcard'); c.id = 'rx-dong'; body.appendChild(c);
    var h = el('div', 'card-top'); h.appendChild(el('h4', null, fullName(r) + ' 읍면동 지도')); c.appendChild(h);
    if (XQ) XQ(c, 'rx-dong');
    c.appendChild(el('p', 'sub', '국민연금 가입 사업장(' + (IDX.nps.ym || '').replace('-', '년 ') + '월) 기준 행정동별 사업장·가입자 · 읍면동을 누르면 아래에 많은 업종과 큰 법인이 나옵니다'));
    var ctl = el('div', 'rx-mapctl'); c.appendChild(ctl);
    var stage = el('div', 'rx-maps'); c.appendChild(stage);
    var leg = el('div', 'legend map-legend'); c.appendChild(leg);
    var detail = el('div', 'dong-detail'); c.appendChild(detail);
    var tbox = el('div'); c.appendChild(tbox);
    st.dm = st.dm || 'emp';
    rmeta(c, '색은 행정동별 ' + (st.dm === 'emp' ? '국민연금 가입자 수' : st.dm === 'n' ? '국민연금 가입 사업장 수' : '이달 가입자 순증(신규 − 상실)') + ' 구간, 가입자 3명 이상 법인과 10명 이상 개인사업장 기준, 2026년 행정동 개편으로 코드가 바뀐 일부 사업장(전국 약 2%)은 제외. 경계는 국가데이터처 통계지리정보서비스(SGIS) 행정동 경계(vuski/admdongkor 가공, CC BY 4.0)임', '국민연금공단 「국민연금 가입 사업장 내역」 ' + (IDX.nps.ym || '').replace('-', '년 ') + '월', +(IDX.nps.ym || '0').slice(0, 4));
    get('dong/' + r.id + '.json').then(function (geo) {
      var D = geo.nps, sel = null;
      function val(id) { var a = D[id]; if (!a) return null; return st.dm === 'emp' ? a[1] : st.dm === 'n' ? a[0] : a[3] - a[4]; }
      var vals = geo.items.map(function (it) { return val(it.id); }).filter(function (x) { return x != null; }).sort(function (a, b) { return a - b; });
      var qs = [0.2, 0.4, 0.6, 0.8].map(function (q) { return vals.length ? vals[Math.min(vals.length - 1, Math.floor(q * vals.length))] : 0; });
      var NET = [-50, -10, -2, 2, 10, 50];
      function cls(id) { var x = val(id); if (x == null) return 'na'; if (st.dm === 'net') return DIV_CLS[binOf(x, NET)]; return 's' + (binOf(x, qs) + 1); }
      ctl.textContent = '';
      seg(ctl, [['emp', '가입자 수'], ['n', '사업장 수'], ['net', '이달 순증(신규−상실)']], st.dm, function (k) { st.dm = k; rerender('rx-dong'); }, '읍면동 지도 색 기준');
      leg.textContent = '';
      if (st.dm === 'net') ['−50명 미만', '−50~−10', '−10~−2', '±2', '2~10', '10~50', '50명 이상'].forEach(function (t, i) { var s2 = el('span'); s2.appendChild(el('i', 'ch-' + DIV_CLS[i])); s2.appendChild(document.createTextNode(t)); leg.appendChild(s2); });
      else ['하위 20%', '', '', '', '상위 20%'].forEach(function (t, i) { var s2 = el('span'); s2.appendChild(el('i', 'ch-s' + (i + 1))); if (t) s2.appendChild(document.createTextNode(t)); leg.appendChild(s2); });
      var na = el('span'); na.appendChild(el('i', 'ch-na')); na.appendChild(document.createTextNode('사업장 자료 없음')); leg.appendChild(na);
      function draw() {
        stage.textContent = '';
        var mb = el('div', 'map-box'); stage.appendChild(mb);
        drawMap(mb, { w: geo.w, h: geo.h, items: geo.items.map(function (it) {
          var a = D[it.id];
          return { id: it.id, d: it.d, x: it.x, y: it.y, label: it.name, cls: 'ch-' + cls(it.id), current: it.id === sel, aria: it.name + ' 사업장 보기',
            tip: function () { return { title: it.name, rows: a ? [['사업장', fmt(a[0]) + '곳'], ['가입자', fmt(a[1]) + '명'], ['법인', fmt(a[2]) + '곳'], ['이달 신규·상실', '+' + fmt(a[3]) + ' / −' + fmt(a[4])], ['가장 많은 업종', a[5][0] ? fixLabel(a[5][0][0], fixBy(a[7])) : '–']] : [['자료', '없음']] }; },
            onClick: function () { sel = it.id; draw(); showDetail(it); } };
        }) });
      }
      function showDetail(it) {
        detail.textContent = '';
        var a = D[it.id]; if (!a) { detail.appendChild(el('p', 'note', it.name + ': 국민연금 가입 사업장 자료가 없습니다.')); return; }
        detail.appendChild(el('h5', null, it.name));
        var mini = el('div', 'stats rx-mini');
        [['사업장', fmt(a[0]), '곳'], ['가입자', fmt(a[1]), '명'], ['법인', fmt(a[2]), '곳'], ['이달 순증', signed(a[3] - a[4]), '명']].forEach(function (t) { var s2 = el('div', 'stat'); s2.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); vv.appendChild(el('small', null, t[2])); s2.appendChild(vv); mini.appendChild(s2); });
        detail.appendChild(mini);
        var two = el('div', 'dong-two'); detail.appendChild(two);
        var l = el('div'), rr = el('div'); two.appendChild(l); two.appendChild(rr);
        l.appendChild(el('p', 'cmp-t', '가입자가 많은 업종'));
        var dby = fixBy(a[7]);
        table(l, ['업종', '가입자(명)', '사업장(곳)'], a[5].map(function (x) { return { cells: [fixLabel(x[0], dby), fmt(x[1]), fmt(x[2])] }; }));
        rr.appendChild(el('p', 'cmp-t', '가입자 10명 이상 큰 법인'));
        table(rr, ['회사명', '업종', '가입자(명)'], a[6].map(function (x) { return { cells: [x[0] + (x[2] >= HQ_N ? ' *' : ''), x[3] ? x[1] + ' ※(원자료: ' + sp(x[3]) + ')' : sp(x[1]), fmt(x[2])] }; }), { text: 2 });
        var big = a[6][0];
        if (big && big[2] >= a[1] * 0.5) detail.appendChild(el('p', 'note warn', it.name + ' 가입자의 ' + fmt(big[2] / a[1] * 100, 0) + '%가 ' + big[0] + ' 한 곳입니다. ' + NPS_HQ));
        else if (a[6].some(function (x) { return x[2] >= HQ_N; })) detail.appendChild(el('p', 'note', '* 가입자 ' + fmt(HQ_N) + '명 이상: ' + NPS_HQ));
        fixNote(detail, a[7], a[5].map(function (x) { return x[0]; }));
        if (detail.scrollIntoView) detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      draw();
      var rows = geo.items.map(function (it) { var a = D[it.id]; return { it: it, a: a }; }).sort(function (p, q) { return (q.a ? q.a[1] : -1) - (p.a ? p.a[1] : -1); });
      (function () {
        var hv = rows.filter(function (o) { return o.a; }), tot = hv.reduce(function (t, o) { return t + o.a[1]; }, 0); if (hv.length < 2 || !tot) return;
        var t3 = hv.slice(0, 3), net = hv.map(function (o) { return { n: o.it.name, d: o.a[3] - o.a[4] }; }).sort(function (x, y) { return y.d - x.d; });
        var L = ['가입자가 많은 읍면동은 ' + t3.map(function (o) { return o.it.name + '(' + fmt(o.a[1]) + '명, ' + fmt(o.a[1] / tot * 100, 1) + '%)'; }).join(', ') + ', 세 곳이 ' + fmt(t3.reduce(function (t, o) { return t + o.a[1]; }, 0) / tot * 100, 1) + '%'];
        L.push('이달 순증이 가장 큰 곳은 ' + net[0].n + '(' + signed(net[0].d) + '명), 가장 많이 준 곳은 ' + net[net.length - 1].n + '(' + signed(net[net.length - 1].d) + '명)');
        readBox(c, L, { before: detail });
      })();
      var head = ['읍면동', '사업장(곳)', '가입자(명)', '법인(곳)', '신규(명)', '상실(명)', '순증(명)', '가입자가 가장 많은 업종'];
      table(tbox, head, rows.map(function (o) {
        var a = o.a;
        return { cells: [o.it.name].concat(a ? [fmt(a[0]), fmt(a[1]), fmt(a[2]), fmt(a[3]), fmt(a[4]), signed(a[3] - a[4]), a[5][0] ? fixLabel(a[5][0][0], fixBy(a[7])) : '–'] : ['–', '–', '–', '–', '–', '–', '–']),
          go: function () { sel = o.it.id; draw(); showDetail(o.it); } };
      }));
      var foot = el('div', 'rx-foot'); tbox.appendChild(foot);
      csvButton(foot, fullName(r) + '_읍면동_국민연금_' + (IDX.nps.ym || ''), ['행정동코드'].concat(head, ['업종 보정 사업장(원자료 업종)']), function () {
        return rows.map(function (o) {
          var a = o.a, t = a && a[5][0] ? a[5][0][0] : '', fx = a ? (fixBy(a[7])[t] || []) : [];
          return [o.it.id, o.it.name].concat(a ? [a[0], a[1], a[2], a[3], a[4], a[3] - a[4], t] : ['', '', '', '', '', '', ''], [fx.map(function (f) { return f[1] + '(' + f[2] + ')'; }).join('; ')]);
        });
      });
      src(foot, NPS_HQ + ' 업종 옆 ※는 ' + FIX_MSG + '. 자료: 국민연금공단 「국민연금 가입 사업장 내역」(' + (IDX.nps.ym || '') + ')의 사업장 행정동 코드로 집계. 공식 산업통계는 읍면동 단위로 공표되지 않아 국민연금 가입자 기준입니다(가입자 3명 이상 법인, 10명 이상 개인사업장). 2026년 행정동 개편으로 코드가 바뀐 일부 사업장(전국 약 2%)은 빠졌습니다. 경계: 국가데이터처 SGIS(vuski/admdongkor 가공, CC BY 4.0).');
    }).catch(function (e) { stage.textContent = '읍면동 자료를 불러오지 못했습니다. (' + e.message + ')'; });
  }

  /* ───── 산업단지 ───── */
  function cxList(r) {
    return get('cx/index.json').then(function (ix) {
      // 단지의 등록공장 수는 사이트 어디서나 단지명 기준 한 가지 값(n)만 쓴다. 단지 위치는 공장이 가장 많은 시군구.
      var mem = r.level === 0 ? null : isGroup(r) ? r.members : [r.id];
      function inScope(k) { if (!mem) return true; return mem.some(function (m) { return k === m || (BY[k] && BY[k].parent === m); }); }
      return ix.map(function (x, i) {
        return { i: i, name: x[0], rid: x[1], n: x[2], corp: x[3], prod: x[4] };
      }).filter(function (x) { return inScope(x.rid); }).sort(function (a, b) { return b.n - a.n; });
    });
  }
  function R0f(r) { var F = FILES[r.id] && FILES[r.id].factory; return F ? F.n : null; }
  function cxCard(grid, r) {
    XV = LV('산업단지', ['위치']);
    var c = card(grid, 'rx-cx', '산업단지', '한국산업단지공단 팩토리온 등록공장(2024년 12월 말)의 단지명 기준 · 단지를 누르면 단지별 화면으로 넘어갑니다', true);
    rmeta(c, '산업단지별 등록공장 수 상위 15곳, 공장이 신고한 단지명 기준', '한국산업단지공단 「전국등록공장현황」 2024년 12월 말', 2024);
    var box = el('div'); c.appendChild(box); box.appendChild(el('p', 'note', '불러오는 중…'));
    cxList(r).then(function (list) {
      box.textContent = '';
      if (!list.length) { box.appendChild(el('p', 'note', '이 지역에 등록된 산업단지 공장이 없습니다.')); return; }
      var ax = axis(list[0].n, 4);
      chartMore(box, list, 15, function (cb, top) {
        V.barChart(cb, top.map(function (x) { return { label: x.name, value: x.n, cls: 'm-b', aria: x.name + ' ' + x.n + '곳',
          tip: { title: x.name, rows: [['등록공장', fmt(x.n) + '곳'], ['법인 공장', fmt(x.corp) + '곳'], ['위치', BY[x.rid] ? fullName(BY[x.rid]) : '–'], ['많은 생산품', x.prod.slice(0, 3).join(', ') || '–']] },
          onClick: function () { location.hash = 'analysis/cx/' + x.i; } }; }), { max: ax.max, ticks: ax.ticks, tickFmt: compact, valFmt: fmt, aria: '산업단지별 등록공장 수' });
      }, '곳');
      (function () {
        var tot = list.reduce(function (t, x) { return t + x.n; }, 0), t3 = list.slice(0, 3), L = [];
        L.push('2024년 말 ' + fullName(r) + ' 산업단지 ' + list.length + '곳에 등록공장 **' + fmt(tot) + '곳**' + (R0f(r) ? '(지역 등록공장의 ' + fmt(tot / R0f(r) * 100, 1) + '%)' : ''));
        L.push('공장이 많은 단지는 ' + t3.map(function (x) { return x.name + '(' + fmt(x.n) + '곳)'; }).join(', ') + (list.length > 3 ? ', 세 곳이 단지 안 공장의 ' + fmt(t3.reduce(function (t, x) { return t + x.n; }, 0) / tot * 100, 1) + '%' : ''));
        if (list[0].prod && list[0].prod.length) L.push(list[0].name + '의 많은 생산품: ' + list[0].prod.slice(0, 3).join(', '));
        readBox(c, L, { into: box });
      })();
      var head = ['산업단지', '위치', '많은 생산품', '등록공장(곳)', '법인 공장(곳)'];
      table(box, head, list.map(function (x) { return { cells: [x.name, BY[x.rid] ? fullName(BY[x.rid]) : '–', x.prod.slice(0, 3).join(', ') || '–', fmt(x.n), fmt(x.corp)], go: function () { location.hash = 'analysis/cx/' + x.i; } }; }), { text: 3 });
      var foot = el('div', 'rx-foot'); box.appendChild(foot);
      csvButton(foot, fullName(r) + '_산업단지', head, function () { return list.map(function (x) { return [x.name, BY[x.rid] ? fullName(BY[x.rid]) : '', x.prod.join('; '), x.n, x.corp]; }); });
      src(foot, '자료: 한국산업단지공단 「전국등록공장현황」(공공데이터포털, 2024년 12월 31일 기준). 등록공장 수는 공장이 신고한 단지명으로 센 값이며, 단지 위치는 그 단지 공장이 가장 많은 시군구입니다. 많은 생산품은 공장이 신고한 생산품 이름 그대로 세되 건물임대·연구개발·수리처럼 생산품이 아닌 값은 빼고 끝의 ‘외’는 떼었습니다.');
    });
  }
  function renderCx(i) {
    st.page = 'cx';
    if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: 'smart', level: -1 });
    get('cx/' + i + '.json').then(function (cx) {
      var r = BY[cx.rid];
      var head = el('div', 'rx-title');
      if (!(r && Q && Q.path && regionPath(body, r, { tail: '산업단지', refs: false, depth: '공장 위치는 한국산업단지공단 전국등록공장현황의 주소 기준' }))) {
        var cr = el('p', 'crumb'); var a0 = el('a', null, '지역산업 분석'); a0.href = '#analysis/00'; cr.appendChild(a0);
        if (r) { cr.appendChild(document.createTextNode(' › ')); var a1 = el('a', null, fullName(r)); a1.href = '#analysis/' + r.id; cr.appendChild(a1); }
        cr.appendChild(document.createTextNode(' › 산업단지')); head.appendChild(cr);
      }
      head.appendChild(el('h3', null, cx.name));
      head.appendChild(el('p', 'rx-meta', (r ? fullName(r) : '') + ' · 등록공장 ' + fmt(cx.n) + '곳 · 법인 공장 ' + fmt(cx.corp) + '곳'));
      body.appendChild(head);
      var mini = el('div', 'stats rx-stats');
      [['등록공장', fmt(cx.n), '곳', '팩토리온 · 2024년 12월 말'], ['법인 공장', fmt(cx.corp), '곳', '이름이 공개되는 공장'], ['위치', r ? r.name : '–', '', r ? fullName(BY[r.parent] || r) : '']].forEach(function (t) {
        var s2 = el('div', 'stat'); s2.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s2.appendChild(vv); s2.appendChild(el('div', 'd', t[3])); mini.appendChild(s2);
      });
      body.appendChild(mini);
      var grid = el('div', 'charts'); body.appendChild(grid);
      labHook('cx', function (id) { return id === 'rx-cxp' || id === 'rx-cxl' ? [cx.name] : null; });
      var c1 = card(grid, 'rx-cxp', '많이 만드는 생산품', '공장이 신고한 생산품 이름 그대로 센 공장 수(띄어쓰기를 맞추고, 생산품이 아닌 값과 끝의 ‘외’는 정리)', true);
      rmeta(c1, '공장이 신고한 생산품 이름별 공장 수 상위 20개, 생산품이 아닌 값(건물임대·연구개발·수리 등)은 제외', '한국산업단지공단 「전국등록공장현황」 2024년 12월 말', 2024);
      var ax = axis(cx.prod.length ? cx.prod[0][1] : 1, 4);
      chartMore(c1, cx.prod, 20, function (box, pr) { V.barChart(box, pr.map(function (p) { return { label: p[0], value: p[1], cls: 'm-a', aria: p[0] + ' ' + p[1], tip: { title: p[0], rows: [['공장', fmt(p[1]) + '곳']] } }; }), { max: ax.max, ticks: ax.ticks, tickFmt: fmt, valFmt: fmt, aria: '생산품 낱말 빈도' }); });
      XV = LV('법인 공장');
      var c2 = card(grid, 'rx-cxl', '법인 공장 목록 ' + fmt(cx.list.length) + '곳', '회사명·생산품으로 찾을 수 있습니다', true);
      var tools = el('div', 'rx-tools'), q = el('input'); q.type = 'search'; q.placeholder = '회사명·생산품으로 찾기'; q.setAttribute('aria-label', '회사명이나 생산품으로 찾기'); tools.appendChild(q); c2.appendChild(tools);
      var tv = table(c2, ['회사명', '생산품'], [], { text: 2, limit: 500 });
      function rows(f) { return cx.list.filter(function (x) { return !f || x.join(' ').indexOf(f) >= 0; }); }
      function fill() { tv.fill(rows(q.value.trim()).map(function (x) { return { cells: [x[0], x[1]] }; })); }
      q.addEventListener('input', fill); fill(); XQ = null;
      xlist(c2, ['회사명', '생산품'], 2, cx.list.map(function (x) { return [x[0], x[1] || '']; }));
      var foot = el('div', 'rx-foot'); c2.appendChild(foot);
      csvButton(foot, cx.name + '_법인공장', ['회사명', '생산품'], function () { return rows(q.value.trim()); });
      src(foot, '자료: 한국산업단지공단 「전국등록공장현황」(공공데이터포털, 2024년 12월 31일 기준). 개인사업자 공장은 수에만 넣고 이름은 싣지 않습니다.');
      if (r) { var back = el('a', 'btn ghost', fullName(r) + ' 분석 보기'); back.href = '#analysis/' + r.id; body.appendChild(back); }
      document.title = cx.name + ' · 박종혁의 지역산업·공간정보 스마트 분석';
    }).catch(function () { body.appendChild(el('p', 'note', '산업단지 자료를 불러오지 못했습니다.')); });
  }

  /* ───── 산업테마 분석: 성장엔진·식품산업 등 세세분류 업종 묶음을 광역·시군으로 견준다 ───── */
  var TH = null, THK = {}, tm = { f: null, g: null, reg: '대경권', sid: null, mm: 'size', sm: 'sido', pick: null, sub: -1 };
  var TM_GR = [-5, -2, -0.5, 0.5, 2, 5];
  function thLoad() {
    if (TH) return Promise.resolve(TH);
    return get('../theme/themes.json').then(function (d) {
      TH = d; Object.keys(KSIC).forEach(function (k) { if (k.length === 6) THK[k.slice(1)] = k; });
      return d;
    });
  }
  function sg1(x) { return Math.abs(x) < 0.05 ? '0.0' : signed(x, 1); }
  function eunNeun(w) { var c = (w || '').charCodeAt((w || '').length - 1) - 0xAC00; return c >= 0 && c <= 11171 && c % 28 ? '은' : '는'; }
  function thCodes(g) { return tm.sub >= 0 && g.subs && g.subs[tm.sub] ? g.subs[tm.sub].codes : g.codes; }
  // 묶음 합계: 비공개(X) 업종은 빼고 더한 뒤 몇 개를 뺐는지 적어 둔다. 증감률은 두 해 모두 공표된 업종만으로 계산
  function thSum(codes, sid) {
    var o = { n: 0, e: 0, x: 0, p: 0, q: 0, nx: 0 };
    codes.forEach(function (c) {
      var a = TH.est[c] && TH.est[c][sid]; if (!a) return;
      if (a[0] != null) o.n += a[0];
      if (a[1] == null) { if (a[0]) o.nx++; return; }
      o.e += a[1];
      var s0 = a[2] && a[2][a[2].length - 2], s1 = a[2] && a[2][a[2].length - 1];
      if (s0 != null && s1 != null) { o.p += s0; o.q += s1; }
    });
    o.g = o.p ? (o.q / o.p - 1) * 100 : null;
    return o;
  }
  function thLq(o, sid, nat) { var t = TH.tot[sid], tn = TH.tot['00']; return t && tn && nat.e && t[1] ? (o.e / t[1]) / (nat.e / tn[1]) : null; }
  function thHash() {
    var h = '#analysis/theme/' + [tm.f, tm.g, tm.sid].join('/');
    try { history.replaceState(null, '', h); } catch (e) { /* 주소만 못 바꿀 뿐 */ }
  }
  function renderTheme(parts) {
    if (parts[0] === 'fchain') { renderFoodChain(parts.slice(1)); return; }
    if (parts[0] === 'jr65' || (!parts[0] && (!tm.f || tm.f === 'jr65'))) { renderJr65(parts.slice(1)); return; }
    if (parts[0] === 'gex' || (!parts[0] && tm.f === 'gex')) { renderGex(parts.slice(1)); return; }
    if (parts[0] === 'pcmp' || (!parts[0] && tm.f === 'pcmp')) { renderPcmp(parts.slice(1)); return; }
    st.page = 'theme';
    if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: 'theme', level: -1 });
    body.appendChild(el('p', 'note', '불러오는 중…'));
    thLoad().then(function () {
      var F = TH.frames, f = F.filter(function (x) { return x.id === parts[0]; })[0] || F.filter(function (x) { return x.id === tm.f; })[0] || F[0];
      tm.f = f.id;
      var g = f.groups.filter(function (x) { return x.id === parts[1]; })[0] || f.groups.filter(function (x) { return x.id === tm.g; })[0];
      if (f.id === 'ge') { if (g) tm.reg = g.region; if (!g || g.region !== tm.reg) g = f.groups.filter(function (x) { return x.region === tm.reg; })[0]; }
      g = g || f.groups[0];
      if (tm.g !== g.id) { tm.sub = -1; tm.pick = null; }
      tm.g = g.id;
      var sid = parts[2] && TH.meta.sido.indexOf(parts[2]) >= 0 ? parts[2] : tm.sid && TH.meta.sido.indexOf(tm.sid) >= 0 ? tm.sid : null;
      if (!sid && !parts[2] && f.id !== 'ge') sid = sharedSido(function (x) { return TH.meta.sido.indexOf(x) >= 0; }); // 메뉴에서 들어오면 마지막으로 고른 시도
      if (!sid) sid = g.home ? (g.home.indexOf('37') >= 0 ? '37' : g.home[0]) : '37';
      tm.sid = sid;
      thHash();
      body.textContent = '';
      var head = el('div', 'rx-title');
      head.appendChild(el('p', 'crumb', '지역산업 분석 › 산업테마 분석'));
      head.appendChild(el('h3', null, '산업테마 분석'));
      head.appendChild(el('p', 'rx-meta', '주력산업·성장엔진·식품산업처럼 여러 세세분류 업종으로 이뤄진 산업을 한 묶음으로 보고, 17개 시도와 전국 시군구를 견줍니다. 시도 값은 국가데이터처 전국사업체조사, 시군구 값은 국민연금 가입 법인 기준입니다.'));
      body.appendChild(head);
      tmBar(body, f.id === 'ge' ? 'gex' : f.id);
      if (f.id === 'ge') { var bk = el('p', 'tm-back'); var ba = el('a', null, '← 성장엔진 25개 전국 한눈에 보기'); ba.href = '#analysis/theme/gex/' + sid; bk.appendChild(ba); body.appendChild(bk); }
      var lead = el('p', 'tm-lead', f.lead); body.appendChild(lead);
      // 테마 고르기
      var pickBox = el('section', 'tm-pick'); body.appendChild(pickBox);
      var natAll = {}; f.groups.forEach(function (x) { natAll[x.id] = thSum(x.codes, '00'); });
      if (f.id === 'ge') {
        var regs = []; f.groups.forEach(function (x) { if (regs.indexOf(x.region) < 0) regs.push(x.region); });
        var rb = el('div', 'tm-regs'); rb.setAttribute('role', 'group'); rb.setAttribute('aria-label', '권역 고르기'); pickBox.appendChild(rb);
        regs.forEach(function (rg) {
          var b = el('button', 'tm-reg', rg); b.type = 'button'; b.setAttribute('aria-pressed', rg === tm.reg ? 'true' : 'false');
          var n = f.groups.filter(function (x) { return x.region === rg; }).length; b.appendChild(el('small', null, n + '개'));
          b.addEventListener('click', function () { tm.reg = rg; tm.g = null; tm.sid = null; renderTheme([f.id]); });
          rb.appendChild(b);
        });
      }
      var tiles = el('div', 'tm-tiles'); pickBox.appendChild(tiles);
      var list = f.id === 'ge' ? f.groups.filter(function (x) { return x.region === tm.reg; }) : f.groups.filter(function (x) { return !x.small; });
      function tile(x, small) {
        var nat = natAll[x.id];
        var b = el('button', 'tm-tile' + (small ? ' sm' : '')); b.type = 'button'; b.setAttribute('aria-pressed', x.id === g.id ? 'true' : 'false');
        b.appendChild(el('b', null, x.name));
        b.appendChild(el('span', null, '업종 ' + x.codes.length + '개 · 전국 종사자 ' + compact(nat.e) + '명'));
        b.addEventListener('click', function () { tm.g = x.id; tm.sub = -1; tm.pick = null; if (f.id === 'ge') tm.sid = null; renderTheme([f.id, x.id]); });
        return b;
      }
      list.forEach(function (x) { tiles.appendChild(tile(x)); });
      var smalls = f.groups.filter(function (x) { return x.small; });
      if (smalls.length) {
        var t2 = el('div', 'tm-tiles small'); pickBox.appendChild(el('p', 'tm-sublab', '소분류별')); pickBox.appendChild(t2);
        smalls.forEach(function (x) { t2.appendChild(tile(x, true)); });
      }
      thCfg(body, f, g, sid);
      topBar(body, 'theme', { depth: '공표 깊이: 업종 묶음 값은 시도까지(전국사업체조사) · 시군구는 국민연금 가입 법인 기준', sd: sid, nat: false, skip: BY ? Object.keys(BY).filter(function (k) { return BY[k].level === 1 && TH.meta.sido.indexOf(k) < 0; }) : [],
        onSd: function (v) { tm.sid = v; tm.pick = null; if (Q) Q.reg.set(v); renderTheme([f.id, g.id, v]); }, apply: function () { renderTheme([f.id, g.id, tm.sid]); },
        describe: function () { return Q.lab(BY[tm.sid].name, g.name); } });
      var gN = g.name + (tm.sub >= 0 && g.subs ? ' · ' + g.subs[tm.sub].name : ''), sN = BY[sid].name;
      labHook('theme', function (id) { return id === 'tm-sido' ? [Q.lab(sN + ' 강조', '17개 시도', gN)] : id === 'tm-codes' ? [Q.lab(sN, gN)] : id === 'tm-sgg' ? [Q.lab(tm.sm === 'nat' || sid === '29' ? '전국 시군구' : sN + ' 시군구', gN)] : null; });
      try { thBody(body, f, g); } finally { XQ = null; }
      document.title = g.name + ' · 산업테마 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
    }).catch(function (e) { body.textContent = ''; body.appendChild(el('p', 'note', '산업테마 자료를 불러오지 못했습니다. (' + e.message + ')')); });
  }
  // 이 테마의 업종 구성: 바로 확인하고, 업종을 더하거나 빼서(대~세세분류 어느 단계든) 기간·지역을 바꿔 분석하기(산업분류별 분석의 여러 업종 골라 보기)
  function thCfg(body, f, g, sid) {
    var sub = tm.sub >= 0 && g.subs && g.subs[tm.sub] ? g.subs[tm.sub] : null, cs = thCodes(g), full = cs.map(function (c) { return THK[c] || kFull(c); }).filter(Boolean);
    var nm = g.name + (sub ? ' · ' + sub.name : '');
    var box = el('section', 'tm-cfg'); body.appendChild(box);
    var hd = el('div', 'tm-cfg-h'); box.appendChild(hd);
    hd.appendChild(el('h4', null, '업종 구성'));
    hd.appendChild(el('span', 'tm-cfg-n', nm + ' · 세세분류 ' + full.length + '개 업종'));
    var go = el('button', 'btn primary tm-cfg-go', '업종 더하기·빼기 · 기간·지역 바꿔 분석'); go.type = 'button'; hd.appendChild(go);
    go.addEventListener('click', function () {
      kst.mode = 'multi'; kst.gsel = full.slice(); kst.gname = nm; kst.gest = true; kst.ds = 'est'; kst.rid = sid && BY[sid] ? sid : '37'; kst.cmp = { set: 'sido', ids: [] }; kst.sel = null; KMS.seen = 0; KMS.open = {}; KMS.q = '';
      kSetGrp(); location.hash = kHash();
    });
    var dt = el('details', 'tm-cfg-d'); box.appendChild(dt);
    dt.appendChild(el('summary', null, '구성 업종 ' + full.length + '개 펼쳐 보기(코드 · 업종명)'));
    var ul = el('div', 'gp-list'); dt.appendChild(ul);
    full.slice().sort().forEach(function (c) { var t = el('span', 'gp-chip'); t.appendChild(el('b', null, kcode(c))); t.appendChild(document.createTextNode(' ' + kname(c, 'est'))); ul.appendChild(t); });
    box.appendChild(el('p', 'ks-tip', '이 화면은 ' + (f.src ? '정의 출처(' + f.src.replace(/\s*\(.*$/, '') + ')의 ' : '') + '업종 구성 그대로, 전국사업체조사 마지막 해(' + TH.meta.years[TH.meta.years.length - 1] + '년)와 1년 증감으로 봅니다. 업종을 더하거나 빼거나, 기간(' + TH.meta.years[0] + '~' + TH.meta.years[TH.meta.years.length - 1] + '년)·지역(전국·권역·시도·시군구)을 바꿔 보려면 오른쪽 단추를 누르세요. 바꾼 구성은 산업분류별 분석의 「여러 업종 골라 보기」에서 계산하며, 원래 정의는 바뀌지 않습니다.'));
  }
  function thBody(body, f, g) {
    var sid = tm.sid, Y = TH.meta.years, yl = Y[Y.length - 1], codes = thCodes(g);
    var nat = thSum(codes, '00'), me = thSum(codes, sid), lqMe = thLq(me, sid, nat);
    var rows = TH.meta.sido.map(function (s2) { var o = thSum(codes, s2); return { id: s2, o: o, lq: thLq(o, s2, nat), sh: nat.e ? o.e / nat.e * 100 : null }; });
    var rk = rows.slice().sort(function (a, b) { return b.o.e - a.o.e; });
    var rank = rk.map(function (x) { return x.id; }).indexOf(sid) + 1;
    var gName = g.name + (tm.sub >= 0 && g.subs ? ' · ' + g.subs[tm.sub].name : '');
    // 개요
    var ov = el('section', 'tm-over'); body.appendChild(ov);
    var oh = el('div', 'tm-over-h'); ov.appendChild(oh);
    oh.appendChild(el('p', 'tm-kicker', (f.id === 'ge' ? g.region + ' 성장엔진' : f.name) + (g.kind ? ' · ' + g.kind + (g.kind === '지역자율' ? ' ●' : ' ▲') : '')));
    oh.appendChild(el('h4', null, g.name));
    if (g.def) oh.appendChild(el('p', 'tm-def', g.def));
    if (g.items && g.items.length) {
      var ul = el('ul', 'tm-items'); g.items.forEach(function (it) { var li = el('li'); li.appendChild(el('b', null, it[0])); if (it[1]) li.appendChild(document.createTextNode(' ' + it[1])); ul.appendChild(li); }); oh.appendChild(ul);
    }
    if (g.subs) {
      var sb = el('div', 'tm-subs'); sb.setAttribute('role', 'group'); sb.setAttribute('aria-label', '세부 묶음 고르기'); ov.appendChild(sb);
      [[-1, '전체 ' + g.codes.length + '개 업종']].concat(g.subs.map(function (x, i) { return [i, x.name + ' ' + x.codes.length]; })).forEach(function (o) {
        var b = el('button', null, o[1]); b.type = 'button'; b.setAttribute('aria-pressed', o[0] === tm.sub ? 'true' : 'false');
        b.addEventListener('click', function () { tm.sub = o[0]; tm.pick = null; renderTheme([f.id, g.id, sid]); }); sb.appendChild(b);
      });
    }
    var sname = BY[sid] ? BY[sid].name : sid;
    var stats = el('div', 'stats rx-stats tm-stats'); body.appendChild(stats);
    [['전국 종사자', fmt(nat.e), '명', yl + '년 · 사업체 ' + fmt(nat.n) + '개'],
     [sname + ' 종사자', fmt(me.e), '명', '전국의 ' + (nat.e ? fmt(me.e / nat.e * 100, 1) : '–') + '% · 17개 시도 중 ' + rank + '위'],
     [sname + ' 입지계수', lqMe == null ? '–' : fmt(lqMe, 2), '', '전국 = 1.00 · 전체 산업 종사자 대비'],
     [sname + ' 1년 증감', me.g == null ? '–' : sg1(me.g), me.g == null ? '' : '%', (Y[Y.length - 2]) + '→' + yl + '년 · 전국 ' + (nat.g == null ? '–' : sg1(nat.g) + '%')]].forEach(function (t) {
      var s2 = el('div', 'stat'); s2.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s2.appendChild(vv); s2.appendChild(el('div', 'd', t[3])); stats.appendChild(s2);
    });
    if (me.nx) body.appendChild(el('p', 'note tm-x', sname + eunNeun(sname) + ' 업종 ' + me.nx + '개의 종사자가 비공개(X)라 그 업종을 빼고 더했습니다.'));
    var grid = el('div', 'charts'); body.appendChild(grid);
    thSidoCard(grid, f, g, codes, rows, nat, gName);
    thCodeCard(grid, f, g, codes, nat, gName);
    thSggCard(grid, f, g, gName);
    // 다음 단계
    var nx = el('div', 'tm-next'); body.appendChild(nx);
    var gq = codes.map(function (c) { return THK[c]; }).filter(Boolean);
    var a1 = el('a', 'btn smart', sname + ' ' + gName + ' 보고서 만들기'); a1.href = '#analysis/smart/' + encodeURIComponent('r:' + sid + ';k:@;g:' + gq.join(',') + ';gn:' + gName.replace(/[;:,]/g, ' '));
    nx.appendChild(a1);
    var a2 = el('a', 'btn ghost', sname + ' 지역통계 분석'); a2.href = '#analysis/' + sid; nx.appendChild(a2);
  }
  function thSidoCard(grid, f, g, codes, rows, nat, gName) {
    var Y = TH.meta.years, yl = Y[Y.length - 1];
    if (Q) { // 데이터 고르기: 17개 시도를 종사자·사업체 수(구성비·인구 1만 명당)·입지계수·1년 증감률로
      var tsrc = TH.meta.est_src + ', ' + yl + '년, ' + gName + ' 세세분류 합계';
      var tr = function (f) { return function () { return rows.map(function (r) { var v = f(r); return v == null || !BY[r.id] ? null : { k: r.id, name: BY[r.id].short || BY[r.id].name, v: v }; }).filter(Boolean); }; };
      XV = { kind: 'xs', focus: tm.sid, popKey: function (k) { return k; }, unitWord: '시도', colName: '시도', g: 'rank', t: 'raw', s: 'd', n: 0, m: tm.mm === 'lq' ? 'lq' : tm.mm === 'growth' ? 'g' : 'e',
        ms: [{ k: 'e', name: gName + ' 종사자 수(명)', short: '종사자 수', type: 'stock', unit: '명', d: 0, src: tsrc, at: yl + '년', y: yl, natV: nat.e, total: nat.e, pc: 1e4, pcu: '명', pcd: 1, rows: tr(function (r) { return r.o.e > 0 ? r.o.e : null; }) },
          { k: 'n', name: gName + ' 사업체 수(개)', short: '사업체 수', type: 'stock', unit: '개', d: 0, src: tsrc, at: yl + '년', y: yl, natV: nat.n, total: nat.n, pc: 1e4, pcu: '개', pcd: 2, rows: tr(function (r) { return r.o.n > 0 ? r.o.n : null; }) },
          { k: 'lq', name: gName + ' 입지계수(전국 = 1.00, 종사자 기준)', short: '입지계수', type: 'pt', unit: '', d: 2, src: tsrc + '. 입지계수 = (시도 안 이 업종 종사자 비중) ÷ (전국 비중)', at: yl + '년', rows: tr(function (r) { return r.lq; }) },
          { k: 'g', name: gName + ' 종사자 ' + Y[Y.length - 2] + '→' + yl + '년 증감률(%)', short: '1년 증감률', type: 'rate', unit: '%', d: 1, src: tsrc, at: yl + '년', rows: tr(function (r) { return r.o.g; }) }] };
    }
    var c = card(grid, 'tm-sido', '광역 비교: 17개 시도', gName + ' · 지역을 누르면 아래 세세분류 표와 시군구 지도가 그 시도로 바뀝니다', true);
    var ctl = el('div', 'rx-mapctl'); c.appendChild(ctl);
    seg(ctl, [['size', '종사자 수'], ['lq', '입지계수'], ['growth', '1년 증감률']], tm.mm, function (k) { tm.mm = k; rerenderTheme(); }, '지도 색 기준');
    var two = el('div', 'tm-two'); c.appendChild(two);
    var mb = el('div', 'map-box tm-map'); two.appendChild(mb);
    var bb = el('div', 'tm-bars'); two.appendChild(bb);
    var leg = el('div', 'legend map-legend'); c.appendChild(leg);
    var mm = tm.mm, vals = {}; rows.forEach(function (r) { vals[r.id] = r; });
    var sizes = rows.map(function (r) { return r.o.e; }).filter(function (x) { return x > 0; }).sort(function (a, b) { return a - b; });
    var qs = [0.2, 0.4, 0.6, 0.8].map(function (q) { return sizes.length ? sizes[Math.min(sizes.length - 1, Math.floor(q * sizes.length))] : 0; });
    function cls(r) {
      if (!r || !r.o.e) return 'na';
      if (mm === 'lq') return r.lq == null ? 'na' : DIV_CLS[binOf(r.lq, LQ_BINS)];
      if (mm === 'growth') return r.o.g == null ? 'na' : DIV_CLS[binOf(r.o.g, TM_GR)];
      return 's' + (binOf(r.o.e, qs) + 1);
    }
    function tipRows(r) {
      return [['종사자', fmt(r.o.e) + '명'], ['사업체', fmt(r.o.n) + '개'], ['전국 대비', r.sh == null ? '–' : fmt(r.sh, 1) + '%'], ['입지계수', r.lq == null ? '–' : fmt(r.lq, 2)],
        [Y[Y.length - 2] + '→' + yl + '년', r.o.g == null ? '–' : sg1(r.o.g) + '%']].concat(r.o.nx ? [['비공개 업종', r.o.nx + '개(빼고 더함)']] : []);
    }
    var bins = mm === 'lq' ? ['0.5 미만', '0.5~0.8', '0.8~0.95', '0.95~1.05', '1.05~1.25', '1.25~2', '2 이상'] : mm === 'growth' ? ['−5% 미만', '−5~−2%', '−2~−0.5%', '±0.5%', '0.5~2%', '2~5%', '5% 이상'] : null;
    if (bins) bins.forEach(function (t, i) { var s2 = el('span'); s2.appendChild(el('i', 'ch-' + DIV_CLS[i])); s2.appendChild(document.createTextNode(t)); leg.appendChild(s2); });
    else ['하위 20%', '', '', '', '상위 20%'].forEach(function (t, i) { var s2 = el('span'); s2.appendChild(el('i', 'ch-s' + (i + 1))); if (t) s2.appendChild(document.createTextNode(t)); leg.appendChild(s2); });
    var na = el('span'); na.appendChild(el('i', 'ch-na')); na.appendChild(document.createTextNode('종사자 없음·비공개')); leg.appendChild(na);
    function pick(id) { tm.sid = id; tm.pick = null; rerenderTheme(); }
    get('map/kr.json').then(function (geo) {
      drawMap(mb, { w: geo.w, h: geo.h, items: geo.sido.map(function (s2) {
        var r = vals[s2.id], nm = BY[s2.id].short, mine = s2.id === tm.sid;
        return { id: s2.id, d: s2.d, x: s2.x, y: s2.y, label: nm, cls: 'ch-' + cls(r), current: mine, aria: BY[s2.id].name + ' 고르기',
          tip: function () { return { title: BY[s2.id].name, rows: r ? tipRows(r) : [['자료', '없음']] }; }, onClick: mine ? null : function () { pick(s2.id); } };
      }) });
    }).catch(function () { mb.textContent = '지도를 불러오지 못했습니다.'; });
    var key = mm === 'lq' ? function (r) { return r.lq; } : mm === 'growth' ? function (r) { return r.o.g; } : function (r) { return r.o.e; };
    var sorted = rows.filter(function (r) { return key(r) != null; }).sort(function (a, b) { return key(b) - key(a); });
    var mx = Math.max.apply(null, sorted.map(function (r) { return Math.abs(key(r)); })) || 1;
    bb.appendChild(el('p', 'cmp-t', mm === 'lq' ? '입지계수(전국 = 1.00)' : mm === 'growth' ? '종사자 증감률(%, ' + Y[Y.length - 2] + '→' + yl + '년)' : '종사자(명, ' + yl + '년)'));
    var lb = el('div', 'cmp-bars'); bb.appendChild(lb);
    sorted.forEach(function (r) {
      var x = key(r), row = el('button', 'cmp-bar go' + (r.id === tm.sid ? ' on' : '')); row.type = 'button'; row.title = BY[r.id].name + ' 고르기';
      row.addEventListener('click', function () { pick(r.id); });
      row.appendChild(el('span', 'cmp-n', BY[r.id].short));
      var tr = el('span', 'cmp-track'), fl = el('span', 'cmp-fill tm-fill' + (r.id === tm.sid ? ' cur' : '')); fl.style.width = (Math.abs(x) / mx * 100) + '%'; if (x < 0) fl.classList.add('neg'); tr.appendChild(fl); row.appendChild(tr);
      row.appendChild(el('span', 'cmp-v', mm === 'lq' ? fmt(x, 2) : mm === 'growth' ? sg1(x) : fmt(x)));
      lb.appendChild(row);
    });
    (function () { // 그래프 읽기: 규모·특화·증감을 한꺼번에(지도 색 기준과 관계없이)
      var L = [], E = rows.filter(function (r) { return r.o.e > 0; }), tot = E.reduce(function (t, r) { return t + r.o.e; }, 0);
      if (E.length < 3) return;
      var bySize = E.slice().sort(function (a, b) { return b.o.e - a.o.e; }), t3 = bySize.slice(0, 3);
      L.push(yl + '년 ' + gName + ' 종사자는 전국 ' + fmt(tot) + '명이며 상위 시도는 ' + t3.map(function (r) { return BY[r.id].short + '(' + fmt(r.o.e) + '명, ' + fmt(r.o.e / tot * 100, 1) + '%)'; }).join(', ') + ', 세 곳이 ' + fmt(t3.reduce(function (t, r) { return t + r.o.e; }, 0) / tot * 100, 1) + '%');
      var lqS = E.filter(function (r) { return r.lq != null; }).sort(function (a, b) { return b.lq - a.lq; });
      if (lqS.length) L.push('특화도(입지계수)가 높은 시도는 ' + lqS.slice(0, 3).map(function (r) { return BY[r.id].short + '(' + fmt(r.lq, 2) + ')'; }).join(', ') + ', 1.0 이상인 시도는 ' + lqS.filter(function (r) { return r.lq >= 1; }).length + '곳');
      var gS = E.filter(function (r) { return r.o.g != null; }).sort(function (a, b) { return b.o.g - a.o.g; });
      if (gS.length >= 3) L.push(Y[Y.length - 2] + '→' + yl + '년 종사자 증감률은 ' + J(BY[gS[0].id].short + '(' + sg1(gS[0].o.g) + '%)', '이', '가') + ' 가장 높고 ' + J(BY[gS[gS.length - 1].id].short + '(' + sg1(gS[gS.length - 1].o.g) + '%)', '이', '가') + ' 가장 낮음');
      var me = vals[tm.sid];
      if (me && me.o.e) {
        var rk = bySize.indexOf(me) + 1, rl = lqS.indexOf(me) + 1;
        L.push(J(BY[tm.sid].name, '은', '는') + ' 종사자 **' + fmt(me.o.e) + '명**(전국 ' + rk + '위, ' + fmt(me.o.e / tot * 100, 1) + '%)' + (me.lq != null ? ', 입지계수 ' + fmt(me.lq, 2) + '(' + rl + '위)' : '') + (me.o.g != null ? ', 1년 증감률 ' + sg1(me.o.g) + '%' : ''));
      }
      readBox(c, L, { before: leg.nextSibling });
    })();
    var head = ['시도', '사업체(개)', '종사자(명)', '전국 대비(%)', '입지계수', '종사자 증감률(%)', '비공개 업종(개)'];
    var tb = rows.slice().sort(function (a, b) { return b.o.e - a.o.e; });
    table(c, head, tb.map(function (r) { return { cells: [BY[r.id].name, fmt(r.o.n), fmt(r.o.e), r.sh == null ? '–' : fmt(r.sh, 1), r.lq == null ? '–' : fmt(r.lq, 2), r.o.g == null ? '–' : sg1(r.o.g), r.o.nx ? String(r.o.nx) : '–'], on: r.id === tm.sid, go: function () { pick(r.id); } }; }), { page: 17 });
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, '산업테마_' + gName + '_시도_' + yl, head.concat(['포함 업종코드']), function () { return tb.map(function (r) { return [BY[r.id].name, r.o.n, r.o.e, r.sh == null ? '' : +r.sh.toFixed(3), r.lq == null ? '' : +r.lq.toFixed(4), r.o.g == null ? '' : +r.o.g.toFixed(3), r.o.nx, codes.join(' ')]; }); });
    src(foot, '자료: ' + TH.meta.est_src + ', ' + yl + '년(종사자 1인 이상 모든 사업체). 묶음 값은 세세분류 업종 값을 더한 것이며 비공개(X) 업종은 빼고 더했습니다. 입지계수 = (시도의 묶음 종사자 ÷ 시도 전체 산업 종사자) ÷ (전국의 묶음 종사자 ÷ 전국 전체 산업 종사자). 증감률은 두 해 모두 공표된 업종만으로 계산했고, 제11차 산업분류로 공표된 ' + Y[Y.length - 2] + '~' + yl + '년만 씁니다. 업종 정의: ' + f.src + '. ' + (f.note || ''));
  }
  function thCodeCard(grid, f, g, codes, nat, gName) {
    var sid = tm.sid, Y = TH.meta.years, yl = Y[Y.length - 1], sname = BY[sid].name;
    (function () { // 데이터 고르기: 묶음 안 세세분류 업종을 종사자·사업체·전국 대비·입지계수·1년 증감률로
      var tl = function () { return typeof rows === 'undefined' || !rows ? [] : rows.map(function (r) { return { k: r.c, r: r }; }); }, tn = function (o) { return o.r.nm; }, tsrc = TH.meta.est_src + ', ' + yl + '년', ty = yl + '년';
      XV = XS({ unitWord: '업종', n: 15, ms: [XM('e', '종사자 수(명)', 'stock', '명', 0, tsrc, ty, XR(tl, function (o) { return o.r.e; }, tn)), XM('n', '사업체 수(개)', 'stock', '개', 0, tsrc, ty, XR(tl, function (o) { return o.r.n; }, tn))]
        .concat(sid === '00' ? [] : [XM('sh', '전국 같은 업종 가운데 비중(%)', 'rate', '%', 1, tsrc, ty, XR(tl, function (o) { return o.r.sh; }, tn), { short: '전국 대비' }), XM('lq', '입지계수(전국 = 1.00, 종사자 기준)', 'pt', '', 2, tsrc + '. 입지계수 = (시도 안 업종 종사자 비중) ÷ (전국 비중)', ty, XR(tl, function (o) { return o.r.lq; }, tn))])
        .concat([XM('g', '종사자 1년 증감률(%)', 'rate', '%', 1, tsrc + '. 두 해 모두 공표된 업종만', Y[Y.length - 2] + '→' + yl + '년', XR(tl, function (o) { return o.r.g; }, tn))]) });
    })();
    var c = card(grid, 'tm-codes', '세세분류 업종 구성: ' + sname, gName + ' 묶음을 이루는 업종 ' + codes.length + '개의 ' + sname + '·전국 값', true);
    var rows = codes.map(function (cd) {
      var a = TH.est[cd] && TH.est[cd][sid], n0 = TH.est[cd] && TH.est[cd]['00'];
      var e = a ? a[1] : null, en = n0 ? n0[1] : null, t = TH.tot[sid], tn = TH.tot['00'];
      var lqv = e != null && en && t && tn ? (e / t[1]) / (en / tn[1]) : null;
      var s0 = a && a[2] ? a[2][a[2].length - 2] : null, s1 = a && a[2] ? a[2][a[2].length - 1] : null;
      var rk = null; if (e != null) { rk = 1; TH.meta.sido.forEach(function (s2) { var b = TH.est[cd][s2]; if (b && b[1] != null && b[1] > e) rk++; }); }
      return { c: cd, nm: TH.names[cd], k: g.anchor && g.anchor.indexOf(cd) >= 0 ? '앵커' : g.ai && g.ai.indexOf(cd) >= 0 ? 'AI 공통' : '', n: a ? a[0] : null, e: e, en: en, sh: e != null && en ? e / en * 100 : null, lq: lqv, rk: rk, g: s0 && s1 != null ? (s1 / s0 - 1) * 100 : null };
    }).sort(function (a, b) { return (b.e || 0) - (a.e || 0); });
    var top = rows.filter(function (r) { return r.e > 0; }).slice(0, 15);
    if (top.length) {
      var ax = axis(top[0].e, 4);
      chartBox(c, function (box) { V.barChart(box, top.map(function (r) { return { label: (r.k === '앵커' ? '★ ' : '') + r.nm.replace(/ 제조업$/, ''), value: r.e, cls: r.lq != null && r.lq >= 1 ? 'm-a' : 'm-m', aria: r.nm + ' ' + fmt(r.e) + '명',
        tip: { title: r.nm + ' (' + r.c + ')', rows: [['종사자', fmt(r.e) + '명'], ['사업체', r.n == null ? '–' : fmt(r.n) + '개'], ['전국 대비', r.sh == null ? '–' : fmt(r.sh, 1) + '%'], ['입지계수', r.lq == null ? '–' : fmt(r.lq, 2)], ['시도 순위', r.rk ? r.rk + '위' : '–']] } }; }), { max: ax.max, ticks: ax.ticks, tickFmt: compact, valFmt: fmt, aria: sname + ' ' + gName + ' 세세분류 업종 종사자' }); });
      legend(c, [['a', '전국보다 특화(입지계수 1.0 이상)'], ['m', '그 밖']]);
      if (g.anchor) c.lastChild.appendChild(el('span', 'tm-star', '★ 주력산업 앵커 업종'));
      (function () {
        var L = [], E = rows.filter(function (r) { return r.e > 0; }), tot = E.reduce(function (t, r) { return t + r.e; }, 0);
        if (!E.length || !tot) return;
        var t3 = E.slice(0, 3);
        L.push(yl + '년 ' + sname + ' ' + gName + ' 종사자 ' + fmt(tot) + '명 가운데 상위 업종은 ' + t3.map(function (r) { return r.nm + '(' + fmt(r.e) + '명, ' + fmt(r.e / tot * 100, 1) + '%)'; }).join(', '));
        var spc = E.filter(function (r) { return r.lq != null && r.lq >= 1; }), big = E.filter(function (r) { return r.e / tot >= 0.01 && r.lq != null; }).sort(function (a, b) { return b.lq - a.lq; });
        if (sid !== '00') L.push('업종 ' + E.length + '개 가운데 전국보다 특화된(입지계수 1.0 이상) 업종은 ' + spc.length + '개' + (big.length ? ', 묶음 안 비중 1% 이상 중 특화도가 가장 높은 것은 ' + big[0].nm + '(' + fmt(big[0].lq, 2) + ')' : ''));
        var no1 = E.filter(function (r) { return r.rk === 1; });
        if (sid !== '00' && no1.length) L.push('17개 시도 가운데 종사자 1위인 업종: ' + no1.slice(0, 4).map(function (r) { return r.nm; }).join(', ') + (no1.length > 4 ? ' 등 ' + no1.length + '개' : ''));
        var gg = E.filter(function (r) { return r.g != null && r.e / tot >= 0.01; }).sort(function (a, b) { return b.g - a.g; });
        if (gg.length >= 3) L.push('1년 증감률은 ' + J(gg[0].nm + '(' + sg1(gg[0].g) + '%)', '이', '가') + ' 가장 높고 ' + J(gg[gg.length - 1].nm + '(' + sg1(gg[gg.length - 1].g) + '%)', '이', '가') + ' 가장 낮음(묶음 안 비중 1% 이상)');
        readBox(c, L);
      })();
    }
    var kc = !!(g.anchor || g.ai);
    var head = ['코드', '업종명'].concat(kc ? ['구분'] : [], ['사업체(개)', '종사자(명)', '전국 종사자(명)', '전국 대비(%)', '입지계수', '시도 순위', '증감률(%)']);
    table(c, head, rows.map(function (r) { return { cells: [r.c, r.nm].concat(kc ? [r.k || '–'] : [], [r.n == null ? '–' : fmt(r.n), r.e == null ? (r.n ? 'X' : '–') : fmt(r.e), r.en == null ? '–' : fmt(r.en), r.sh == null ? '–' : fmt(r.sh, 1), r.lq == null ? '–' : fmt(r.lq, 2), r.rk ? r.rk + '위' : '–', r.g == null ? '–' : sg1(r.g)]) }; }), { text: kc ? 3 : 2, page: 15 });
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, '산업테마_' + gName + '_' + sname + '_세세분류_' + yl, head, function () { return rows.map(function (r) { return [r.c, r.nm].concat(kc ? [r.k] : [], [r.n, r.e == null ? (r.n ? 'X' : '') : r.e, r.en, r.sh == null ? '' : +r.sh.toFixed(3), r.lq == null ? '' : +r.lq.toFixed(4), r.rk || '', r.g == null ? '' : +r.g.toFixed(3)]); }); });
    src(foot, '자료: ' + TH.meta.est_src + ', ' + yl + '년. X는 비공개, –는 해당 사업체 없음. 입지계수는 전체 산업 종사자 기준, 시도 순위는 17개 시도 가운데 종사자 순위, 증감률은 ' + Y[Y.length - 2] + '→' + yl + '년 종사자 증감률입니다.');
  }
  function thSggCard(grid, f, g, gName) {
    var sid = tm.sid, sname = BY[sid].name;
    var SG = { S2: null, ids: [], whole: false, tot: null, n: null }, sgl = function () { return SG.S2 ? SG.ids.filter(function (id) { return SG.S2[id]; }).map(function (id) { return { k: id }; }) : []; }, sgn = function (o) { return SG.whole ? BY[o.k].name + '(' + BY[BY[o.k].parent].short + ')' : BY[o.k].name; }, sgsrc = TH.meta.nps_src + ' (가입자 10명 이상 법인)', sgat = (TH.meta.nps_ym || '').replace('-', '년 ') + '월';
    XV = XS({ unitWord: '시군구', n: 15, focus: tm.pick || '', popKey: xPop, ms: [XM('e', gName + ' 법인 가입자 수(명)', 'stock', '명', 0, sgsrc, sgat, XR(sgl, function (o) { return SG.S2[o.k][1]; }, sgn), { short: '가입자 수', pc: 1e4, pcu: '명', pcd: 1, y: +(TH.meta.nps_ym || '0').slice(0, 4) }),
      XM('n', gName + ' 법인 사업장 수(곳)', 'stock', '곳', 0, sgsrc, sgat, XR(sgl, function (o) { return SG.S2[o.k][0]; }, sgn), { short: '법인 사업장 수', pc: 1e4, pcu: '곳', pcd: 2, y: +(TH.meta.nps_ym || '0').slice(0, 4) })] });
    var c = card(grid, 'tm-sgg', '시군 비교: 국민연금 가입 법인', gName + ' 업종으로 신고한 국민연금 가입 법인(가입자 10명 이상)의 시군구별 가입자 · ' + (TH.meta.nps_ym || '').replace('-', '년 ') + '월', true);
    var ctl = el('div', 'rx-mapctl'); c.appendChild(ctl);
    var whole = tm.sm === 'nat' || sid === '29';
    seg(ctl, [['sido', sname + ' 시군구'], ['nat', '전국 시군구']].filter(function (o) { return !(sid === '29' && o[0] === 'sido'); }), whole ? 'nat' : 'sido', function (k) { tm.sm = k; tm.pick = null; rerenderTheme(); }, '시군구 범위');
    var two = el('div', 'tm-two'); c.appendChild(two);
    var mb = el('div', 'map-box tm-map'); two.appendChild(mb);
    var bb = el('div', 'tm-bars'); two.appendChild(bb);
    var leg = el('div', 'legend map-legend'); c.appendChild(leg);
    var fbox = el('div', 'tm-firms'); c.appendChild(fbox);
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    var nf = tm.sub >= 0 && g.subs && g.subs[tm.sub] ? g.id + '-s' + tm.sub : g.id;
    Promise.all([get('../theme/nps/' + nf + '.json'), get(whole ? 'map/kr-sgg.json' : 'map/' + sid + '.json')]).then(function (a) {
      var N = a[0], geo = a[1], S2 = N.sgg;
      var inScope = function (id) { return whole || id.slice(0, 2) === sid || (BY[id] && BY[id].parent === sid); };
      var ids = geo.items.map(function (it) { return it.id; }).filter(function (id) { return BY[id] && inScope(id); });
      var vals = ids.map(function (id) { return S2[id] ? S2[id][1] : 0; }).filter(function (x) { return x > 0; }).sort(function (p, q) { return p - q; });
      var qs = [0.2, 0.4, 0.6, 0.8].map(function (q) { return vals.length ? vals[Math.min(vals.length - 1, Math.floor(q * vals.length))] : 0; });
      var tot = ids.reduce(function (t, id) { return t + (S2[id] ? S2[id][1] : 0); }, 0);
      SG.S2 = S2; SG.ids = ids; SG.whole = whole; if (Q && c.classList.contains('gv-on')) Q.vapply(c);
      function cls(id) { var x = S2[id]; return x && x[1] > 0 ? 's' + (binOf(x[1], qs) + 1) : 'na'; }
      ['하위 20%', '', '', '', '상위 20%'].forEach(function (t, i) { var s2 = el('span'); s2.appendChild(el('i', 'ch-s' + (i + 1))); if (t) s2.appendChild(document.createTextNode(t)); leg.appendChild(s2); });
      var na = el('span'); na.appendChild(el('i', 'ch-na')); na.appendChild(document.createTextNode('해당 법인 없음')); leg.appendChild(na);
      function choose(id) { tm.pick = tm.pick === id ? null : id; rerenderTheme('tm-sgg'); }
      drawMap(mb, { w: geo.w, h: geo.h, inset: geo.inset, items: geo.items.filter(function (it) { return BY[it.id] && inScope(it.id); }).map(function (it) {
        var x = S2[it.id], mine = it.id === tm.pick;
        return { id: it.id, d: it.d, x: it.x, y: it.y, label: BY[it.id].name, cls: 'ch-' + cls(it.id), current: mine, aria: fullName(BY[it.id]) + ' 법인 보기',
          tip: function () { return { title: fullName(BY[it.id]), rows: x ? [['법인 사업장', fmt(x[0]) + '곳'], ['가입자', fmt(x[1]) + '명'], [(whole ? '전국' : sname) + ' 대비', tot ? fmt(x[1] / tot * 100, 1) + '%' : '–']] : [['해당 법인', '없음']] }; },
          onClick: function () { choose(it.id); } };
      }) });
      var rows = ids.filter(function (id) { return S2[id]; }).map(function (id) { return { id: id, n: S2[id][0], e: S2[id][1] }; }).sort(function (p, q) { return q.e - p.e; });
      var mx = rows.length ? rows[0].e : 1;
      listMore(bb, rows, 15, function (k) { return '가입자 상위 ' + k + '곳(명)'; }, function (lb, r) {
        var row = el('button', 'cmp-bar go' + (r.id === tm.pick ? ' on' : '')); row.type = 'button';
        row.addEventListener('click', function () { choose(r.id); });
        row.appendChild(el('span', 'cmp-n', whole ? BY[r.id].name + '(' + BY[BY[r.id].parent].short + ')' : BY[r.id].name));
        var tr = el('span', 'cmp-track'), fl = el('span', 'cmp-fill tm-fill' + (r.id === tm.pick ? ' cur' : '')); fl.style.width = (r.e / mx * 100) + '%'; tr.appendChild(fl); row.appendChild(tr);
        row.appendChild(el('span', 'cmp-v', fmt(r.e))); lb.appendChild(row);
      });
      if (!rows.length) bb.appendChild(el('p', 'note', '이 범위에는 해당 업종으로 신고한 가입자 10명 이상 법인이 없습니다.'));
      if (rows.length >= 2 && tot) (function () {
        var L = [], firmsN = rows.reduce(function (t, r) { return t + r.n; }, 0), nm = function (id) { return whole ? BY[id].name + '(' + BY[BY[id].parent].short + ')' : BY[id].name; };
        var t3 = rows.slice(0, 3), s3 = t3.reduce(function (t, r) { return t + r.e; }, 0);
        L.push((whole ? '전국' : sname) + ' ' + gName + ' 법인(가입자 10명 이상) ' + fmt(firmsN) + '곳에 가입자 ' + fmt(tot) + '명, 시군구 ' + rows.length + '곳에 분포');
        L.push('가입자 상위 시군구는 ' + t3.map(function (r) { return nm(r.id) + '(' + fmt(r.e) + '명, ' + fmt(r.e / tot * 100, 1) + '%)'; }).join(', ') + (rows.length > 3 ? ', 세 곳이 ' + fmt(s3 / tot * 100, 1) + '%' : ''));
        var big = N.firms.filter(function (x) { return inScope(x[1]); }).slice().sort(function (p2, q2) { return q2[3] - p2[3]; })[0];
        if (big && tot) L.push('가입자가 가장 많은 법인은 ' + big[0] + '(' + (BY[big[1]] ? BY[big[1]].name : '') + ', ' + fmt(big[3]) + '명)으로 ' + (whole ? '전국' : sname) + ' 가입자의 ' + fmt(big[3] / tot * 100, 1) + '%');
        readBox(c, L, { before: fbox });
      })();
      // 법인 목록
      var fl2 = N.firms.filter(function (x) { return tm.pick ? x[1] === tm.pick : inScope(x[1]); });
      fbox.appendChild(el('h5', 'tm-h5', (tm.pick ? fullName(BY[tm.pick]) : whole ? '전국' : sname) + ' 주요 법인 ' + fmt(fl2.length) + '곳' + (tm.pick ? '' : ' (가입자 많은 순)')));
      var tools = el('div', 'rx-tools'), q = el('input'); q.type = 'search'; q.placeholder = '회사명·업종으로 찾기'; q.setAttribute('aria-label', '회사명이나 업종으로 찾기'); tools.appendChild(q); fbox.appendChild(tools);
      var head = ['회사명', '시군구', '국민연금 업종', '가입자(명)', '가입 연도'];
      var tv = table(fbox, head, [], { text: 3, page: 15 });
      function filt() { var w = q.value.trim(); return fl2.filter(function (x) { return !w || (x[0] + ' ' + x[2]).indexOf(w) >= 0; }); }
      function fill() { tv.fill(filt().map(function (x) { return { cells: [x[0], BY[x[1]] ? fullName(BY[x[1]]) : x[1], x[2], fmt(x[3]), x[4] || '–'] }; })); }
      q.addEventListener('input', fill); fill();
      csvButton(foot, '산업테마_' + gName + '_시군구_국민연금_' + (TH.meta.nps_ym || ''), ['시군구코드', '시군구', '법인 사업장(곳)', '가입자(명)'], function () { return rows.map(function (r) { return [r.id, fullName(BY[r.id]), r.n, r.e]; }); }).textContent = '시군구 CSV';
      csvButton(foot, '산업테마_' + gName + '_주요법인_' + (TH.meta.nps_ym || ''), head, function () { return filt().map(function (x) { return [x[0], BY[x[1]] ? fullName(BY[x[1]]) : x[1], x[2], x[3], x[4]]; }); }).textContent = '법인 목록 CSV';
      src(foot, '자료: ' + TH.meta.nps_src + ' ' + (TH.meta.nps_ym || '').replace('-', '년 ') + '월. 가입자 10명 이상 법인만 셌고(개인사업장 제외), 공식 산업통계가 시군구·세세분류 단위로 공표되지 않아 국민연금 업종(대부분 제10차 산업분류 이름)을 제11차 코드에 맞췄습니다: 이름이 같은 업종, 제11차에서 나뉜 업종(승용차·화물자동차·축전지·산업용 가스)은 나뉜 업종이 모두 묶음에 들 때만, 상위 단계 이름으로 신고한 법인은 그 아래 세세분류가 모두 묶음에 들 때만 넣었습니다. ' + NPS_HQ + ' 목록은 전국 상위 100곳과 시도마다 상위 40곳입니다.');
    }).catch(function (e) { mb.textContent = '시군구 자료를 불러오지 못했습니다. (' + e.message + ')'; });
  }
  function rerenderTheme(keepId) {
    var y = window.scrollY, kid = keepId || null, k0 = kid && document.getElementById(kid), top0 = k0 ? k0.getBoundingClientRect().top : null;
    renderTheme([tm.f, tm.g, tm.sid]);
    // 다시 그린 뒤에도 보던 자리를 지킨다
    var tries = 0; (function hold() {
      var k1 = kid && document.getElementById(kid);
      if (k1 && top0 != null) window.scrollTo(0, window.scrollY + k1.getBoundingClientRect().top - top0); else window.scrollTo(0, y);
      if (++tries < 6) requestAnimationFrame(hold);
    })();
  }

  /* ───── 비수도권 지역주력산업 65개(2026년 하반기 개편): ▲ 성장엔진 연계 49 · ● 지역자율 16 ───── */
  var J65 = null, j65 = { sid: '37' };
  function j65Load() { return J65 ? Promise.resolve(J65) : get('../theme/jr65.json').then(function (d) { J65 = d; return d; }); }
  function j65Mk(k) { var i = el('i', 'j65-mk ' + k); i.setAttribute('aria-hidden', 'true'); return i; }
  function j65Kind(k) { return k === 'ge' ? '성장엔진 연계' : '지역자율'; }
  function j65Go(id) { j65.sid = id; j65Re('j65-map'); }
  function renderJr65(parts) {
    st.page = 'theme';
    if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: 'theme', level: -1 });
    body.appendChild(el('p', 'note', '불러오는 중…'));
    poLoad().then(function () {
      var M = J65.meta, al = M.alias || {};
      var p0 = al[parts[0]] || parts[0];
      if (p0 && J65.items.some(function (x) { return x.s === p0; })) j65.sid = p0;
      if (parts[0] && BY[parts[0]] && parts[0] !== '00') po.sid = parts[0];
      if (!parts[0]) { var gj = sharedSido(function (x) { return J65.items.some(function (it) { return it.s === (al[x] || x); }); }); if (gj) { j65.sid = al[gj] || gj; po.sid = gj; } } // 메뉴에서 들어오면 마지막으로 고른 시도
      tm.f = 'jr65';
      try { history.replaceState(null, '', '#analysis/theme/jr65/' + j65.sid); } catch (e) { /* 무시 */ }
      body.textContent = '';
      var head = el('div', 'rx-title');
      head.appendChild(el('p', 'crumb', '지역산업 분석 › 산업테마 분석'));
      head.appendChild(el('h3', null, '산업테마 분석'));
      head.appendChild(el('p', 'rx-meta', '주력산업·성장엔진·식품산업처럼 여러 세세분류 업종으로 이뤄진 산업을 한 묶음으로 보고, 17개 시도와 전국 시군구를 견줍니다.'));
      body.appendChild(head);
      tmBar(body, 'jr65');
      var noJ = function (x) { return !J65.items.some(function (it) { return it.s === (al[x] || x); }); };
      topBar(body, 'jr65', { depth: '지역주력산업은 시도별로 지정(비수도권 13개 시도)', sd: j65.sid, nat: false, skip: Object.keys(BY).filter(function (k) { return BY[k].level === 1 && noJ(k); }),
        onSd: function (v) { if (Q) Q.reg.set(v); po.sid = v; renderJr65([v]); }, apply: function () { renderJr65([j65.sid]); }, describe: function () { return Q.lab(BY[j65.sid] ? BY[j65.sid].name : j65.sid, '지역주력산업'); } });
      body.appendChild(el('p', 'tm-lead', '2026년 하반기에 개편된 비수도권 13개 시도의 지역주력산업 65개를 권역별로 봅니다. ▲는 권역 성장엔진과 이어진 산업(49개), ●는 시도가 스스로 고른 지역자율 산업(16개)입니다. 수도권(서울·인천·경기)은 대상이 아닙니다.'));
      var It = J65.items, ge = It.filter(function (x) { return x.k === 'ge'; }).length, au = It.length - ge;
      var fc = {}; It.forEach(function (x) { (fc[x.f] = fc[x.f] || { n: 0, s: {} }).n++; fc[x.f].s[x.s] = 1; });
      var top = J65.fields.map(function (f) { return [f[1], fc[f[0]] ? fc[f[0]].n : 0, fc[f[0]] ? Object.keys(fc[f[0]].s).length : 0]; }).sort(function (a, b) { return b[1] - a[1]; })[0];
      var stats = el('div', 'stats rx-stats tm-stats'); body.appendChild(stats);
      [['지역주력산업', String(It.length), '개', '비수도권 13개 시도 · 시도당 3~7개'], ['성장엔진 연계 ▲', String(ge), '개', '지역혁신선도기업육성(R&D) 지원 대상'], ['지역자율 ●', String(au), '개', '지역 자율형 권역단위 핵심기업 육성(R&D) 대상'], ['가장 많은 분야', top[0], '', top[1] + '개 산업 · ' + top[2] + '개 시도(관리자 분류)']].forEach(function (t) {
        var s2 = el('div', 'stat'); s2.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s2.appendChild(vv); s2.appendChild(el('div', 'd', t[3])); stats.appendChild(s2);
      });
      var grid = el('div', 'charts'); body.appendChild(grid);
      var jN = BY[j65.sid] ? BY[j65.sid].name : j65.sid;
      labHook('jr65', function (id) { return id === 'j65-map' ? [Q.lab(jN + ' 강조', '비수도권 13개 시도')] : id === 'j65-board' ? ['비수도권 13개 시도 전체', '지역주력산업은 비수도권 13개 시도에만 지정됩니다'] : id === 'j65-field' ? ['13개 시도 · 분야별'] : id === 'j65-table' ? ['65개 전체'] : id === 'po-find' ? [BY[po.sid] ? BY[po.sid].name : jN] : null; });
      try { j65Map(grid); j65Board(grid); j65Field(grid); j65Table(grid); poFinder(grid, 'jr65'); } finally { XQ = null; }
      document.title = '지역주력산업 65 · 산업테마 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
    }).catch(function (e) { body.textContent = ''; body.appendChild(el('p', 'note', '지역주력산업 자료를 불러오지 못했습니다. (' + e.message + ')')); });
  }
  function j65Region(rid) { return J65.regions.filter(function (r) { return r.id === rid; })[0]; }
  function j65Map(grid) {
    var M = J65.meta, s = j65.sid, mine = J65.items.filter(function (x) { return x.s === s; }), reg = j65Region(mine[0].r);
    var sn = mine[0].sn === '전남·광주' ? '전남광주통합특별시' : BY[s].name;
    var c = card(grid, 'j65-map', '권역·시도별 지역주력산업', '지도는 권역별 색 · 시도를 누르면 그 시도의 주력산업 목록이 나옵니다', true);
    var two = el('div', 'tm-two'); c.appendChild(two);
    var mb = el('div', 'map-box tm-map'); two.appendChild(mb);
    var pn = el('div', 'j65-panel'); two.appendChild(pn);
    var cnt = {}; J65.items.forEach(function (x) { cnt[x.s] = cnt[x.s] || [0, 0]; cnt[x.s][x.k === 'ge' ? 0 : 1]++; });
    var al = M.alias || {};
    var rOf = {}; J65.items.forEach(function (x) { rOf[x.s] = x.r; }); Object.keys(al).forEach(function (k) { rOf[k] = rOf[al[k]]; cnt[k] = cnt[al[k]]; });
    get('map/kr.json').then(function (geo) {
      drawMap(mb, { w: geo.w, h: geo.h, items: geo.sido.map(function (s2) {
        var id = s2.id, t = cnt[id], cur = (al[id] || id) === s;
        return { id: id, d: s2.d, x: s2.x, y: s2.y, label: BY[id].short + (t ? ' ' + (t[0] + t[1]) : ''), cls: t ? 'j65-' + rOf[id] : 'ch-na', current: cur, aria: BY[id].name + (t ? ' 주력산업 ' + (t[0] + t[1]) + '개 보기' : ' (대상 아님)'),
          tip: function () { return { title: BY[id].name, rows: t ? [['권역', j65Region(rOf[id]).name], ['성장엔진 연계 ▲', t[0] + '개'], ['지역자율 ●', t[1] + '개']] : [['지역주력산업', '수도권은 대상 아님']] }; },
          onClick: t && !cur ? function () { j65Go(al[id] || id); } : null };
      }) });
    }).catch(function () { mb.textContent = '지도를 불러오지 못했습니다.'; });
    var leg = el('div', 'legend map-legend'); c.appendChild(leg);
    J65.regions.forEach(function (r) { var s2 = el('span'); s2.appendChild(el('i', 'j65-sw j65-' + r.id)); s2.appendChild(document.createTextNode(r.name)); leg.appendChild(s2); });
    var na = el('span'); na.appendChild(el('i', 'ch-na')); na.appendChild(document.createTextNode('수도권(대상 아님)')); leg.appendChild(na);
    (function () {
      var g = 0, a2 = 0; J65.items.forEach(function (x) { if (x.k === 'ge') g++; else a2++; });
      var mg = mine.filter(function (x) { return x.k === 'ge'; }).length, fc = {}; J65.items.forEach(function (x) { fc[x.f] = (fc[x.f] || 0) + 1; });
      var topF = Object.keys(fc).sort(function (x, y) { return fc[y] - fc[x]; })[0], fname = topF ? (J65.fields.filter(function (f) { return f[0] === topF; })[0] || [0, topF])[1] : '';
      readBox(c, ['비수도권 시도의 지역주력산업 ' + J65.items.length + '개 가운데 성장엔진 연계 ▲ ' + g + '개, 지역자율 ● ' + a2 + '개',
        sn + ' 지역주력산업은 ' + mine.length + '개(성장엔진 연계 ' + mg + '개, 지역자율 ' + (mine.length - mg) + '개)',
        fname ? '가장 많은 시도가 고른 분야는 ' + fname + '(' + fc[topF] + '개)' : ''], { before: leg.nextSibling });
    })();
    pn.appendChild(el('p', 'j65-kick', reg.name));
    pn.appendChild(el('h5', 'j65-h', sn + ' 지역주력산업 ' + mine.length + '개'));
    var ul = el('ul', 'j65-list'); pn.appendChild(ul);
    mine.slice().sort(function (a, b) { return (a.k === 'ge' ? 0 : 1) - (b.k === 'ge' ? 0 : 1) || a.o - b.o; }).forEach(function (x) {
      var li = el('li'); li.appendChild(j65Mk(x.k));
      var tx = el('div', 'j65-tx'); tx.appendChild(el('b', null, x.n));
      var meta = el('span', 'j65-meta', j65Kind(x.k) + ' · ' + J65.fields.filter(function (f) { return f[0] === x.f; })[0][1]); tx.appendChild(meta);
      li.appendChild(tx);
      if (x.jr) { var a = el('a', 'j65-go', '업종 통계'); a.href = '#analysis/theme/jr/' + x.jr + '/37'; li.appendChild(a); }
      ul.appendChild(li);
    });
    var olds = (s === '36' ? ['24', '36'] : [s]).reduce(function (a, k) { return a.concat(poOld(k)); }, []);
    if (olds.length) {
      pn.appendChild(el('p', 'j65-oldh', '개편 전 지역특화(주력)산업 ' + olds.length + '개(2026.1.1. 기준)'));
      var ol = el('ul', 'j65-old'); olds.forEach(function (x) { var li = el('li'); li.appendChild(el('span', 'po-m o', '◆')); li.appendChild(document.createTextNode(x.n + (s === '36' ? ' (' + BY[x.s].short + ')' : ''))); ol.appendChild(li); }); pn.appendChild(ol);
    }
    var g0 = TH.frames.filter(function (f) { return f.id === 'ge'; })[0].groups.filter(function (g) { return g.region === reg.ge; })[0];
    var acts = el('div', 'j65-acts'); pn.appendChild(acts);
    if (g0) { var a2 = el('a', 'btn ghost', reg.name + ' 성장엔진 업종 통계'); a2.href = '#analysis/theme/ge/' + g0.id + '/' + (s === '36' ? '36' : s); acts.appendChild(a2); }
    var a3 = el('a', 'btn ghost', BY[s].short + ' 지역통계 분석'); a3.href = '#analysis/' + s; acts.appendChild(a3);
    if (s !== '37') pn.appendChild(el('p', 'note j65-note', '업종코드(한국표준산업분류) 범위를 확보한 경상북도 산업만 ‘업종 통계’로 이어집니다. 다른 시도 산업은 그 권역 성장엔진 업종 통계로 함께 볼 수 있습니다.'));
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    src(foot, '자료: ' + M.src + '. ' + M.use + ' 전남·광주는 2026년 7월 출범한 전남광주통합특별시 한 지역으로 묶여 있어 지도에서 두 곳을 같은 색으로 칠했습니다.');
  }
  function j65Board(grid) {
    var c = card(grid, 'j65-board', '전체 목록: 4극 3특 13개 시도 65개', '권역 → 시도 → 산업 · ▲ 성장엔진 연계, ● 지역자율 · 시도 이름을 누르면 위 지도와 목록이 그 시도로 바뀝니다', true);
    var bd = el('div', 'j65-bd'); c.appendChild(bd);
    J65.regions.forEach(function (r) {
      var box = el('section', 'j65-rg j65-b-' + r.id); bd.appendChild(box);
      box.appendChild(el('h5', 'j65-rt', r.name));
      r.sido.forEach(function (sid) {
        var its = J65.items.filter(function (x) { return x.s === sid; });
        var sb = el('div', 'j65-sd' + (sid === j65.sid ? ' on' : '')); box.appendChild(sb);
        var b = el('button', 'j65-sn', its[0].sn); b.type = 'button'; b.setAttribute('aria-pressed', sid === j65.sid ? 'true' : 'false');
        b.addEventListener('click', function () { j65Go(sid); }); sb.appendChild(b);
        var ul = el('ul'); its.forEach(function (x) { var li = el('li'); li.appendChild(j65Mk(x.k)); li.appendChild(document.createTextNode(x.n)); ul.appendChild(li); }); sb.appendChild(ul);
      });
    });
    legend(c, [['j65-mk ge', '성장엔진 연계 산업 49개'], ['j65-mk auto', '지역자율 산업 16개']]);
  }
  function j65Field(grid) {
    var c = card(grid, 'j65-field', '분야별로 본 시도 분포', '같은 분야를 고른 시도를 한 줄에 모아 겹침과 협력 상대를 봅니다 · 분야는 관리자 분류', true);
    var cols = []; J65.regions.forEach(function (r) { r.sido.forEach(function (s) { cols.push([s, J65.items.filter(function (x) { return x.s === s; })[0].sn, r.id]); }); });
    var wrap = el('div', 'rx-tbl j65-mxw'); c.appendChild(wrap);
    var tb = el('table', 'mini j65-mx'), th = el('thead'), tr = el('tr');
    tr.appendChild(el('th', null, '분야')); cols.forEach(function (cc) { var h = el('th', 'j65-c j65-h-' + cc[2], cc[1]); if (cc[0] === j65.sid) h.classList.add('on'); tr.appendChild(h); });
    tr.appendChild(el('th', 'num', '산업 수')); th.appendChild(tr); tb.appendChild(th);
    var bdy = el('tbody');
    J65.fields.forEach(function (f) {
      var its = J65.items.filter(function (x) { return x.f === f[0]; }); if (!its.length) return;
      var r = el('tr'); r.appendChild(el('th', 'j65-fn', f[1]));
      cols.forEach(function (cc) {
        var td = el('td', 'j65-c' + (cc[0] === j65.sid ? ' on' : ''));
        its.filter(function (x) { return x.s === cc[0]; }).forEach(function (x) { var d = el('div', 'j65-ci'); d.appendChild(j65Mk(x.k)); d.appendChild(el('span', null, x.n)); td.appendChild(d); });
        r.appendChild(td);
      });
      var n = el('td', 'num', its.length + '개 · ' + Object.keys(its.reduce(function (o, x) { o[x.s] = 1; return o; }, {})).length + '곳'); r.appendChild(n);
      bdy.appendChild(r);
    });
    tb.appendChild(bdy); wrap.appendChild(tb);
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    src(foot, J65.meta.field_note + ' 표가 넓으면 옆으로 밀어 봅니다.');
  }
  function j65Table(grid) {
    XV = LV('지역주력산업', ['권역', '시도', '구분', '분야(관리자 분류)'], '개');
    var c = card(grid, 'j65-table', '지역주력산업 목록(65개)', '정렬·찾기·CSV 내려받기', true);
    var fn = {}; J65.fields.forEach(function (f) { fn[f[0]] = f[1]; });
    var rows = J65.items.map(function (x) { return [j65Region(x.r).name, x.sn, x.n, j65Kind(x.k), fn[x.f], x.jr ? '경북 주력산업 업종 통계' : '–', x]; });
    var head = ['권역', '시도', '지역주력산업', '구분', '분야(관리자 분류)', '업종 통계'];
    table(c, head, rows.map(function (r) { return { cells: r.slice(0, 6), on: r[6].s === j65.sid, go: function () { j65Go(r[6].s); } }; }), { text: 6, page: 20 });
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, '비수도권_지역주력산업_65', head, function () { return rows.map(function (r) { return r.slice(0, 6); }); });
    src(foot, '자료: ' + J65.meta.src + '. 산업 이름은 개편 결과에 적힌 그대로입니다.');
  }
  function j65Re(keepId) {
    var y = window.scrollY, k0 = keepId && document.getElementById(keepId), top0 = k0 ? k0.getBoundingClientRect().top : null;
    renderJr65([j65.sid]);
    var tries = 0; (function hold() {
      var k1 = keepId && document.getElementById(keepId);
      if (k1 && top0 != null) window.scrollTo(0, window.scrollY + k1.getBoundingClientRect().top - top0); else window.scrollTo(0, y);
      if (++tries < 6) requestAnimationFrame(hold);
    })();
  }

  /* ───── 전국 정책 산업: 5극3특 성장엔진 25 · 지역주력산업 65(2026 개편) · 지역특화(주력)산업 41(개편 전) ───── */
  var PO = null, po = { sid: '37', a: '37', b: '38', q: '', cq: '', reg: null, mx: null };
  var TM_BAR = [['전국', [['jr65', '지역주력산업'], ['gex', '성장엔진'], ['pcmp', '비교·찾기']]], ['경북·식품', [['jr', '경북 주력산업'], ['food', '식품산업'], ['fchain', '식품 원물→수출']]]];
  var PO_CAP = ['11', '23', '31'];
  function tmBar(body, cur) {
    var bar = el('div', 'tm-frames tm-bar2'); body.appendChild(bar);
    TM_BAR.forEach(function (gp) {
      var row = el('div', 'tm-brow'); bar.appendChild(row);
      row.appendChild(el('span', 'tm-blab', gp[0]));
      seg(row, gp[1], cur, function (k) { tm.f = k; tm.g = null; tm.sub = -1; tm.pick = null; renderTheme([k]); }, gp[0] + ' 산업테마');
    });
  }
  function tmHead(body, meta) {
    var head = el('div', 'rx-title');
    head.appendChild(el('p', 'crumb', '지역산업 분석 › 산업테마 분석'));
    head.appendChild(el('h3', null, '산업테마 분석'));
    head.appendChild(el('p', 'rx-meta', meta || '주력산업·성장엔진·식품산업처럼 여러 세세분류 업종으로 이뤄진 산업을 한 묶음으로 보고, 17개 시도와 전국 시군구를 견줍니다.'));
    body.appendChild(head);
  }
  function poLoad() {
    if (PO) return Promise.resolve(PO);
    return Promise.all([thLoad(), j65Load(), get('../theme/policy.json')]).then(function (r) {
      var d = r[2];
      d.E = {}; d.engines.forEach(function (e) { d.E[e.id] = e; });
      d.RS = {}; d.RN = {}; d.regions.forEach(function (g) { d.RN[g.name] = g; g.sido.forEach(function (s) { d.RS[s] = g; }); });
      d.FN = {}; d.fields.forEach(function (f) { d.FN[f[0]] = f[1]; });
      d.G = d.regions.map(function (g) { return { id: g.id, name: g.name, sido: g.sido }; }).concat([{ id: 'sudo', name: '수도권', sido: PO_CAP, ref: true }]);
      PO = d; return d;
    });
  }
  function poAgg(codes, sids) {
    var o = { n: 0, e: 0, p: 0, q: 0, nx: 0 };
    sids.forEach(function (s) { var a = thSum(codes, s); o.n += a.n; o.e += a.e; o.p += a.p; o.q += a.q; o.nx += a.nx; });
    o.g = o.p ? (o.q / o.p - 1) * 100 : null; return o;
  }
  function poTot(sids) { return sids.reduce(function (t, x) { return t + (TH.tot[x] ? TH.tot[x][1] : 0); }, 0); }
  // 엔진 하나를 7개 권역 + 수도권(참고)으로 견준다: 종사자, 전국 비중, 입지계수, 순위
  var PO_FIT = {};
  function poFit(e) {
    if (PO_FIT[e.id]) return PO_FIT[e.id];
    var nat = thSum(e.codes, '00'), tn = TH.tot['00'][1];
    var rows = PO.G.map(function (g) { var o = poAgg(e.codes, g.sido), t = poTot(g.sido); return { g: g, o: o, sh: nat.e ? o.e / nat.e * 100 : null, lq: nat.e && t ? (o.e / t) / (nat.e / tn) : null }; });
    // 순위는 정책 대상인 비수도권 7개 권역끼리, 수도권은 참고로 비중만
    var rk = rows.filter(function (x) { return !x.g.ref; }).sort(function (a, b) { return b.o.e - a.o.e; });
    rows.forEach(function (x) { x.rank = x.g.ref ? null : rk.indexOf(x) + 1; });
    var me = rows.filter(function (x) { return x.g.name === e.r; })[0], cap = rows.filter(function (x) { return x.g.ref; })[0];
    return (PO_FIT[e.id] = { nat: nat, rows: rows, me: me, top: rk[0], cap: cap });
  }
  // 시도 하나의 엔진 묶음 실력(17개 시도 순위)
  var PO_SF = {};
  function poSido(e, sid) {
    var k = e.id + '|' + sid; if (PO_SF[k]) return PO_SF[k];
    var nat = thSum(e.codes, '00');
    var all = TH.meta.sido.map(function (s) { return { s: s, o: thSum(e.codes, s) }; }).sort(function (a, b) { return b.o.e - a.o.e; });
    var i = all.map(function (x) { return x.s; }).indexOf(sid), o = all[i].o;
    return (PO_SF[k] = { o: o, sh: nat.e ? o.e / nat.e * 100 : null, lq: thLq(o, sid, nat), rank: i + 1, top: all[0].s });
  }
  function poVerdict(lq) { return lq == null ? '–' : lq >= 1.2 ? '특화 강점' : lq >= 1 ? '평균 이상' : lq >= 0.8 ? '평균 수준' : '육성형'; }
  function poVcls(lq) { return lq == null ? '' : lq >= 1.2 ? 'v1' : lq >= 1 ? 'v2' : lq >= 0.8 ? 'v3' : 'v4'; }
  function poShortName(s) { return BY[s] ? BY[s].short : s; }
  function poJ65(sid) { var al = J65.meta.alias || {}, k = al[sid] || sid; return J65.items.filter(function (x) { return x.s === k; }); }
  function poOld(sid) { return PO.old.filter(function (x) { return x.s === sid; }); }
  function poEng(sid) { var g = PO.RS[sid]; return g ? g.engines.map(function (i) { return PO.E[i]; }) : []; }
  function poHash(view, a, b) { try { history.replaceState(null, '', '#analysis/theme/' + [view, a, b].filter(Boolean).join('/')); } catch (e) { /* 무시 */ } }
  function poRe(fn, keepId) {
    var y = window.scrollY, k0 = keepId && document.getElementById(keepId), top0 = k0 ? k0.getBoundingClientRect().top : null;
    fn();
    var tries = 0; (function hold() {
      var k1 = keepId && document.getElementById(keepId);
      if (k1 && top0 != null) window.scrollTo(0, window.scrollY + k1.getBoundingClientRect().top - top0); else window.scrollTo(0, y);
      if (++tries < 6) requestAnimationFrame(hold);
    })();
  }
  function poMk(kind) { var i = el('i', 'po-mk ' + kind); i.setAttribute('aria-hidden', 'true'); return i; }
  function poStats(body, list) {
    var stats = el('div', 'stats rx-stats tm-stats'); body.appendChild(stats);
    list.forEach(function (t) { var s2 = el('div', 'stat'); s2.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s2.appendChild(vv); s2.appendChild(el('div', 'd', t[3])); stats.appendChild(s2); });
  }

  /* 성장엔진 25개 전국 한눈에 */
  function renderGex(parts) {
    st.page = 'theme'; if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: 'theme', level: -1 });
    body.appendChild(el('p', 'note', '불러오는 중…'));
    poLoad().then(function () {
      if (parts[0] && BY[parts[0]] && parts[0] !== '00') po.sid = parts[0];
      else if (!parts[0]) { var gg = sharedSido(); if (gg) po.sid = gg; } // 메뉴에서 들어오면 마지막으로 고른 시도
      var rg = PO.RS[po.sid]; po.reg = rg ? rg.id : (po.reg || 'daegyeong');
      tm.f = 'gex'; poHash('gex', po.sid);
      body.textContent = '';
      tmHead(body);
      tmBar(body, 'gex');
      topBar(body, 'gex', { depth: '성장엔진은 권역별로 지정 · 업종 값은 시도까지(전국사업체조사)', sd: po.sid, nat: false, onSd: function (v) { if (Q) Q.reg.set(v); renderGex([v]); }, apply: function () { renderGex([po.sid]); },
        describe: function () { return Q.lab(BY[po.sid].name, PO.RS[po.sid] ? PO.RS[po.sid].name + ' 성장엔진' : '성장엔진'); } });
      if (window.GBX5) GBX5.mount(body, 'gex', { sid: po.sid, y: TH && TH.meta ? TH.meta.years[TH.meta.years.length - 1] : null }); // 「성장엔진이란」 정책 해설(assets/explain5g.js)
      body.appendChild(el('p', 'tm-lead', '5극3특 7개 권역(4극 초광역권·3특 특별자치도)의 성장엔진 25개를 한 화면에서 봅니다. 업종코드는 산업통상부 공고 붙임2의 436개(고유 200개)를 그대로 썼고, 엔진마다 지정된 권역이 그 업종에서 실제로 얼마나 강한지 전국사업체조사 종사자로 견줍니다.'));
      var fits = PO.engines.map(function (e) { return { e: e, f: poFit(e) }; });
      var first = fits.filter(function (x) { return x.f.me.rank === 1; }).length;
      var strong = fits.filter(function (x) { return x.f.me.lq != null && x.f.me.lq >= 1.2; }).length;
      var multi = Object.keys(PO.codes).filter(function (c) { var rs = {}; PO.codes[c].e.forEach(function (i) { rs[PO.E[i].r] = 1; }); return Object.keys(rs).length >= 2; }).length;
      poStats(body, [['성장엔진', '25', '개', '7개 권역 · 권역마다 3~4개'], ['업종코드', '436', '개', '고유 업종 200개 · 제11차 세세분류'],
        ['지정 권역이 1위', String(first), '개 엔진', '비수도권 7개 권역 가운데 엔진 업종 종사자 1위'], ['특화 강점(입지계수 1.2 이상)', String(strong), '개 엔진', '두 권역 이상이 함께 쓰는 업종 ' + multi + '개']]);
      var grid = el('div', 'charts'); body.appendChild(grid);
      var xN = BY[po.sid].name, xR = PO.RS[po.sid] ? PO.RS[po.sid].name : '';
      labHook('gex', function (id) { return id === 'gx-map' ? [Q.lab(xN + ' 강조', xR ? xR + ' 성장엔진' : '5극3특 권역')] : id === 'gx-fit' ? ['성장엔진 25개 · 지정 권역'] : id === 'gx-share' ? ['5극3특 권역 사이'] : id === 'gx-list' ? ['성장엔진 25개 전체'] : id === 'po-find' ? [xN] : null; });
      try { gxMap(grid); gxFit(grid, fits); gxShare(grid); gxList(grid, fits); poFinder(grid, 'gex'); } finally { XQ = null; }
      document.title = '성장엔진 25개 · 산업테마 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
    }).catch(function (e) { body.textContent = ''; body.appendChild(el('p', 'note', '성장엔진 자료를 불러오지 못했습니다. (' + e.message + ')')); });
  }
  function gxMap(grid) {
    var reg = PO.regions.filter(function (g) { return g.id === po.reg; })[0] || PO.regions[2];
    var c = card(grid, 'gx-map', '권역별 성장엔진', '지도는 권역별 색 · 시도를 누르면 그 권역의 엔진과 지정 적합도가 나옵니다', true);
    var two = el('div', 'tm-two'); c.appendChild(two);
    var mb = el('div', 'map-box tm-map'); two.appendChild(mb);
    var pn = el('div', 'j65-panel'); two.appendChild(pn);
    get('map/kr.json').then(function (geo) {
      drawMap(mb, { w: geo.w, h: geo.h, items: geo.sido.map(function (s2) {
        var id = s2.id, g = PO.RS[id], cur = g && g.id === reg.id;
        return { id: id, d: s2.d, x: s2.x, y: s2.y, label: BY[id].short + (g ? ' ' + g.engines.length : ''), cls: g ? 'j65-' + g.id : 'ch-na', current: cur,
          aria: BY[id].name + (g ? ' · ' + g.name + ' 성장엔진 ' + g.engines.length + '개 보기' : ' (성장엔진 대상 아님)'),
          tip: function () { return { title: BY[id].name, rows: g ? [['권역', g.name], ['성장엔진', g.engines.length + '개']] : [['성장엔진', '수도권은 대상 아님']] }; },
          onClick: g && !cur ? function () { po.reg = g.id; po.sid = id; poRe(function () { renderGex([id]); }, 'gx-map'); } : null };
      }) });
    }).catch(function () { mb.textContent = '지도를 불러오지 못했습니다.'; });
    var leg = el('div', 'legend map-legend'); c.appendChild(leg);
    PO.regions.forEach(function (r) { var s2 = el('span'); s2.appendChild(el('i', 'j65-sw j65-' + r.id)); s2.appendChild(document.createTextNode(r.name)); leg.appendChild(s2); });
    pn.appendChild(el('p', 'j65-kick', reg.sido.map(poShortName).join('·')));
    pn.appendChild(el('h5', 'j65-h', reg.name + ' 성장엔진 ' + reg.engines.length + '개'));
    var ul = el('ul', 'j65-list po-elist'); pn.appendChild(ul);
    reg.engines.forEach(function (i) {
      var e = PO.E[i], f = poFit(e), me = f.me;
      var li = el('li'); li.appendChild(poMk('eng'));
      var tx = el('div', 'j65-tx'); tx.appendChild(el('b', null, e.n));
      tx.appendChild(el('span', 'j65-meta', PO.FN[e.f] + ' · 업종 ' + e.codes.length + '개 · 권역 종사자 ' + compact(me.o.e) + '명(전국 ' + fmt(me.sh, 1) + '%)'));
      var v = el('span', 'po-v ' + poVcls(me.lq), '입지계수 ' + (me.lq == null ? '–' : fmt(me.lq, 2)) + ' · ' + poVerdict(me.lq) + ' · 7개 권역 중 ' + me.rank + '위');
      tx.appendChild(v); li.appendChild(tx);
      var a = el('a', 'j65-go', '업종 통계'); a.href = '#analysis/theme/ge/' + e.id + '/' + (reg.sido.indexOf(po.sid) >= 0 ? po.sid : reg.sido[0]); li.appendChild(a);
      ul.appendChild(li);
    });
    (function () {
      var fits = reg.engines.map(function (i) { var e = PO.E[i]; return { n: e.n, f: poFit(e).me }; }).filter(function (x) { return x.f && x.f.lq != null; });
      var L = ['비수도권 ' + PO.regions.length + '개 권역에 성장엔진 ' + PO.regions.reduce(function (t, g) { return t + g.engines.length; }, 0) + '개가 지정됨, ' + reg.name + '(' + reg.sido.map(poShortName).join('·') + ')은 ' + reg.engines.length + '개'];
      if (fits.length) {
        var strong = fits.filter(function (x) { return x.f.lq >= 1; }), one = fits.filter(function (x) { return x.f.rank === 1; });
        L.push(reg.name + ' 엔진 ' + fits.length + '개 가운데 권역 입지계수 1.0 이상(전국보다 그 업종 비중이 높음)은 ' + strong.length + '개' + (one.length ? ', 7개 권역 중 1위인 엔진은 ' + one.map(function (x) { return x.n; }).join(', ') : ''));
        var hi = fits.slice().sort(function (x, y) { return y.f.lq - x.f.lq; })[0], lo = fits.slice().sort(function (x, y) { return x.f.lq - y.f.lq; })[0];
        if (fits.length > 1) L.push('입지계수가 가장 높은 엔진은 ' + hi.n + '(' + fmt(hi.f.lq, 2) + '), 가장 낮은 엔진은 ' + lo.n + '(' + fmt(lo.f.lq, 2) + ')');
      }
      readBox(c, L, { before: leg.nextSibling });
    })();
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    src(foot, '자료: ' + PO.meta.src_ge + ', 국가데이터처 「전국사업체조사」(' + TH.meta.years[TH.meta.years.length - 1] + '년, 제11차 산업분류). 서남권은 통계 기준(2024년)이라 광주·전남을 더했습니다. 입지계수는 권역의 엔진 업종 종사자 비중 ÷ 전국 비중이며, 순위는 비수도권 7개 권역끼리 견준 종사자 순위입니다.');
  }
  function gxFit(grid, fits) {
    var c = card(grid, 'gx-fit', '지정 적합도: 지정된 권역은 그 엔진 업종에 강한가', '엔진마다 지정 권역의 입지계수(막대)와 비수도권 7개 권역 가운데 순위 · 1위가 다른 권역이면 그 권역을, 끝에 수도권 비중을 참고로 적습니다', true);
    var srt = el('div', 'po-sort'); c.appendChild(srt);
    po.fs = po.fs || 'lq';
    seg(srt, [['lq', '입지계수 순'], ['reg', '권역 순'], ['sh', '전국 비중 순']], po.fs, function (k) { po.fs = k; poRe(function () { renderGex([po.sid]); }, 'gx-fit'); }, '정렬');
    var list = fits.slice();
    if (po.fs === 'lq') list.sort(function (a, b) { return (b.f.me.lq || 0) - (a.f.me.lq || 0); });
    else if (po.fs === 'sh') list.sort(function (a, b) { return (b.f.me.sh || 0) - (a.f.me.sh || 0); });
    var mx = Math.max.apply(null, list.map(function (x) { return x.f.me.lq || 0; })), cap = Math.max(2, Math.ceil(mx * 2) / 2);
    var box = el('div', 'po-fit'); c.appendChild(box);
    var hd = el('div', 'po-fr po-fh'); ['성장엔진', '입지계수(전국 = 1.00)', '판단', '7개 권역 순위 · 수도권 비중'].forEach(function (t) { hd.appendChild(el('span', null, t)); }); box.appendChild(hd);
    list.forEach(function (x) {
      var e = x.e, me = x.f.me, top = x.f.top;
      var r = el('div', 'po-fr'); box.appendChild(r);
      var nm = el('a', 'po-fn'); nm.href = '#analysis/theme/ge/' + e.id + '/' + PO.RN[e.r].sido[0]; nm.appendChild(el('i', 'j65-sw j65-' + PO.RN[e.r].id)); nm.appendChild(el('b', null, e.n)); nm.appendChild(el('small', null, e.r)); r.appendChild(nm);
      var bw = el('div', 'po-bw'); r.appendChild(bw);
      var bar = el('div', 'po-b ' + poVcls(me.lq)); bar.style.width = (me.lq == null ? 0 : Math.min(100, me.lq / cap * 100)) + '%'; bw.appendChild(bar);
      var one = el('i', 'po-one'); one.style.left = (1 / cap * 100) + '%'; bw.appendChild(one);
      bw.appendChild(el('span', 'po-bl', me.lq == null ? '–' : fmt(me.lq, 2)));
      r.appendChild(el('span', 'po-vd ' + poVcls(me.lq), poVerdict(me.lq)));
      r.appendChild(el('span', 'po-rk', me.rank + '위' + (me.rank > 1 ? '(1위 ' + top.g.name + ')' : '') + ' · 전국 ' + fmt(me.sh, 1) + '% · 수도권 ' + fmt(x.f.cap.sh, 1) + '%'));
    });
    var leg = el('div', 'legend'); c.appendChild(leg);
    [['v1', '특화 강점 1.2 이상'], ['v2', '평균 이상 1.0~1.2'], ['v3', '평균 수준 0.8~1.0'], ['v4', '육성형 0.8 미만']].forEach(function (l) { var s2 = el('span'); s2.appendChild(el('i', 'po-sw ' + l[0])); s2.appendChild(document.createTextNode(l[1])); leg.appendChild(s2); });
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    var weak = fits.filter(function (x) { return x.f.me.lq != null && x.f.me.lq < 0.8; }).map(function (x) { return x.e.n + '(' + x.e.r + ')'; });
    src(foot, '읽는 법: 입지계수가 1보다 크면 그 권역 일자리 가운데 엔진 업종 비중이 전국 평균보다 높다는 뜻입니다. ‘육성형’은 기반이 아직 약해 새로 키우려는 엔진으로 읽을 수 있습니다' + (weak.length ? '(' + weak.join(', ') + ')' : '') + '. 종사자는 공표된 업종만 더했고(비공개 X 업종 제외), 엔진 업종에는 서비스업(연구개발·소프트웨어 등)도 들어 있습니다.');
  }
  function gxShare(grid) {
    var c = card(grid, 'gx-share', '권역끼리 겹치는 업종: 협력 상대와 경쟁 상대', '두 권역의 성장엔진에 함께 든 업종 수 · 칸을 누르면 아래에 업종이 나옵니다', true);
    var R = PO.regions, cs = {};
    R.forEach(function (g) { var set = {}; g.engines.forEach(function (i) { PO.E[i].codes.forEach(function (k) { set[k] = 1; }); }); cs[g.id] = set; });
    var wrap = el('div', 'rx-tbl'); c.appendChild(wrap);
    var tb = el('table', 'mini po-mxt'), th = el('thead'), tr = el('tr'); tr.appendChild(el('th', null, ''));
    R.forEach(function (g) { tr.appendChild(el('th', 'num', g.name)); }); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'), out = el('div', 'po-shout');
    var pair = po.mx || ['daegyeong', 'dongnam'];
    function common(a, b) { return Object.keys(cs[a]).filter(function (k) { return cs[b][k]; }).sort(); }
    var mxv = 0; R.forEach(function (a) { R.forEach(function (b) { if (a !== b) mxv = Math.max(mxv, common(a.id, b.id).length); }); });
    R.forEach(function (a) {
      var r = el('tr'); r.appendChild(el('th', null, a.name));
      R.forEach(function (b) {
        var td = el('td', 'num');
        if (a === b) { td.textContent = Object.keys(cs[a.id]).length; td.className = 'num po-self'; td.title = a.name + ' 엔진 업종 수'; }
        else {
          var n = common(a.id, b.id).length, bt = el('button', 'po-cell', String(n)); bt.type = 'button';
          bt.style.setProperty('--k', String(mxv ? n / mxv : 0));
          bt.setAttribute('aria-label', a.name + '와 ' + b.name + '이 함께 쓰는 업종 ' + n + '개 보기');
          if ((pair[0] === a.id && pair[1] === b.id)) bt.classList.add('on');
          bt.addEventListener('click', function () { po.mx = [a.id, b.id]; poRe(function () { renderGex([po.sid]); }, 'gx-share'); });
          td.appendChild(bt);
        }
        r.appendChild(td);
      });
      bd.appendChild(r);
    });
    tb.appendChild(bd); wrap.appendChild(tb);
    var A = PO.regions.filter(function (g) { return g.id === pair[0]; })[0], B = PO.regions.filter(function (g) { return g.id === pair[1]; })[0];
    var cm = common(A.id, B.id);
    c.appendChild(out);
    out.appendChild(el('h5', 'po-h5', A.name + ' ∩ ' + B.name + ' — 함께 쓰는 업종 ' + cm.length + '개'));
    if (cm.length) {
      var ul = el('ul', 'po-codes'); out.appendChild(ul);
      cm.forEach(function (k) {
        var o = PO.codes[k], li = el('li');
        li.appendChild(el('code', null, k)); li.appendChild(el('b', null, o.n));
        var es = o.e.map(function (i) { return PO.E[i]; }).filter(function (e) { return e.r === A.name || e.r === B.name; }).map(function (e) { return e.r + ' ' + e.n; });
        li.appendChild(el('span', null, es.join(' · ')));
        ul.appendChild(li);
      });
    } else out.appendChild(el('p', 'note', '함께 쓰는 업종이 없습니다.'));
    // 셋 이상 권역이 함께 쓰는 업종
    var hot = Object.keys(PO.codes).map(function (k) { var rs = {}; PO.codes[k].e.forEach(function (i) { rs[PO.E[i].r] = 1; }); return [k, Object.keys(rs)]; }).filter(function (x) { return x[1].length >= 3; }).sort(function (a, b) { return b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1); });
    if (hot.length) {
      out.appendChild(el('h5', 'po-h5', '세 권역 이상이 함께 고른 업종 ' + hot.length + '개 — 전국 단위 협력·분업을 먼저 짜야 할 업종'));
      var ul2 = el('ul', 'po-codes'); out.appendChild(ul2);
      hot.forEach(function (x, i) { var li = el('li'); li.appendChild(el('code', null, x[0])); li.appendChild(el('b', null, PO.codes[x[0]].n)); li.appendChild(el('span', null, x[1].length + '개 권역: ' + x[1].join('·'))); if (i >= 12) li.hidden = true; ul2.appendChild(li); });
      if (hot.length > 12) {
        var hb = el('button', 'tbl-more'); hb.type = 'button'; var hop = false;
        var hl = function () { hb.textContent = hop ? '12개만 보기' : '더보기: 전체 ' + hot.length + '개 보기'; hb.setAttribute('aria-expanded', hop ? 'true' : 'false'); };
        hb.addEventListener('click', function () { hop = !hop; [].slice.call(ul2.children).forEach(function (li, i) { li.hidden = !hop && i >= 12; }); hl(); }); hl(); out.appendChild(hb);
      }
    }
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    src(foot, '대각선 칸은 그 권역 성장엔진의 고유 업종 수입니다. 같은 업종을 여러 권역이 고르면 기술·공급망 협력 상대가 되기도 하고 기업 유치·예산을 두고 겨루는 상대가 되기도 합니다.');
  }
  function gxList(grid, fits) {
    XV = LV('성장엔진', ['권역', '분야(관리자 분류)'], '개');
    var c = card(grid, 'gx-list', '성장엔진 25개 목록', '정렬·CSV 내려받기 · 엔진 이름을 누르면 업종 통계로 넘어갑니다', true);
    var head = ['권역', '성장엔진', '분야(관리자 분류)', '업종 수', '권역 종사자(명)', '전국 비중(%)', '입지계수', '7개 권역 순위', '1위 권역', '수도권 비중(%)', '전년 대비(%)'];
    var rows = fits.map(function (x) { var e = x.e, me = x.f.me; return [e.r, e.n, PO.FN[e.f], e.codes.length, fmt(me.o.e), me.sh == null ? '–' : fmt(me.sh, 1), me.lq == null ? '–' : fmt(me.lq, 2), me.rank + '위', x.f.top.g.name, fmt(x.f.cap.sh, 1), me.o.g == null ? '–' : sg1(me.o.g), e]; });
    table(c, head, rows.map(function (r) { return { cells: r.slice(0, 11), go: function () { location.hash = '#analysis/theme/ge/' + r[11].id + '/' + PO.RN[r[11].r].sido[0]; } }; }), { text: 3, page: 25 });
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, '5극3특_성장엔진_25_지정적합도', head, function () { return rows.map(function (r) { return r.slice(0, 11); }); });
    src(foot, '전년 대비는 ' + TH.meta.years[TH.meta.years.length - 2] + '→' + TH.meta.years[TH.meta.years.length - 1] + '년, 두 해 모두 공표된 업종만으로 계산했습니다.');
  }

  /* 비교·찾기 */
  function renderPcmp(parts) {
    st.page = 'theme'; if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: 'theme', level: -1 });
    body.appendChild(el('p', 'note', '불러오는 중…'));
    poLoad().then(function () {
      if (parts[0] && BY[parts[0]] && parts[0] !== '00') po.a = parts[0];
      if (parts[1] && BY[parts[1]] && parts[1] !== '00') po.b = parts[1];
      if (!parts[0]) { var gc = sharedSido(); if (gc && gc !== po.b) { po.a = gc; po.sid = gc; } } // 메뉴에서 들어오면 마지막으로 고른 시도
      tm.f = 'pcmp'; poHash('pcmp', po.a, po.b);
      body.textContent = '';
      tmHead(body);
      tmBar(body, 'pcmp');
      topBar(body, 'pcmp', { depth: '정책 지정은 권역·시도 단위', sd: po.a, nat: false, onSd: function (v) { if (Q) Q.reg.set(v); po.sid = v; renderPcmp([v, v === po.b ? po.a : po.b]); }, apply: function () { renderPcmp([po.a, po.b]); },
        describe: function () { return Q.lab(BY[po.a].name, BY[po.b].name + '와 비교'); } });
      body.appendChild(el('p', 'tm-lead', '세 가지 지역산업 정책 — 5극3특 성장엔진(산업통상부), 지역주력산업(2026 개편)과 개편 전 지역특화(주력)산업(중소벤처기업부·중진공) — 을 같은 분야 틀에 놓고, 시도끼리 견주고, 업종코드로 거꾸로 찾습니다.'));
      var grid = el('div', 'charts'); body.appendChild(grid);
      var aN = BY[po.a].name, bN = BY[po.b].name;
      labHook('pcmp', function (id) { return id === 'pc-mx' ? [Q.lab('14개 시도', '8개 분야')] : id === 'pc-two' ? [aN + ' · ' + bN] : id === 'pc-old' ? ['시도별 개편 전후'] : id === 'pc-code' ? ['전국 · 업종코드'] : id === 'po-find' ? [BY[po.sid] ? BY[po.sid].name : aN] : null; });
      try { pcMatrix(grid); pcTwo(grid); pcOld(grid); pcCode(grid); poFinder(grid, 'pcmp'); } finally { XQ = null; }
      document.title = '비교·찾기 · 산업테마 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
    }).catch(function (e) { body.textContent = ''; body.appendChild(el('p', 'note', '비교 자료를 불러오지 못했습니다. (' + e.message + ')')); });
  }
  var PO_COLS = ['21', '26', '38', '22', '37', '24', '36', '25', '29', '33', '34', '35', '32', '39'];
  function pcMatrix(grid) {
    var c = card(grid, 'pc-mx', '정책 지도: 14개 시도 × 8개 분야', '◆ 개편 전 지역특화(주력)산업 · ▲● 지역주력산업(2026 개편) · ■ 권역 성장엔진 — 칸 색이 짙을수록 세 정책이 같은 분야를 함께 가리킵니다', true);
    var wrap = el('div', 'rx-tbl po-mxw'); c.appendChild(wrap);
    var tb = el('table', 'mini po-pm'), th = el('thead'), tr = el('tr'); tr.appendChild(el('th', null, '분야'));
    PO_COLS.forEach(function (s) { var h = el('th', 'po-ch j65-h-' + PO.RS[s].id, poShortName(s)); tr.appendChild(h); });
    tr.appendChild(el('th', 'num', '일치(곳)')); th.appendChild(tr); tb.appendChild(th);
    var bd = el('tbody'), agree = {};
    PO.fields.forEach(function (f) {
      var r = el('tr'); r.appendChild(el('th', 'j65-fn', f[1])); var full = 0;
      PO_COLS.forEach(function (s) {
        var o = poOld(s).filter(function (x) { return x.f === f[0]; }), n = poJ65(s).filter(function (x) { return x.f === f[0]; }), g = poEng(s).filter(function (x) { return x.f === f[0]; });
        var k = (o.length ? 1 : 0) + (n.length ? 1 : 0) + (g.length ? 1 : 0); if (k === 3) { full++; agree[s] = (agree[s] || 0) + 1; }
        var td = el('td', 'po-pc k' + k);
        var tip = [];
        if (o.length) { td.appendChild(el('span', 'po-m o', '◆')); tip.push('개편 전: ' + o.map(function (x) { return x.n; }).join(', ')); }
        if (n.length) { td.appendChild(el('span', 'po-m n', n.some(function (x) { return x.k === 'ge'; }) ? '▲' : '●')); tip.push('2026 개편: ' + n.map(function (x) { return x.n; }).join(', ')); }
        if (g.length) { td.appendChild(el('span', 'po-m g', '■')); tip.push('성장엔진: ' + g.map(function (x) { return x.n; }).join(', ')); }
        if (tip.length) { td.title = BY[s].name + ' · ' + f[1] + '\n' + tip.join('\n'); td.setAttribute('aria-label', td.title); }
        r.appendChild(td);
      });
      r.appendChild(el('td', 'num', full + '곳'));
      bd.appendChild(r);
    });
    var rs = el('tr', 'po-sum'); rs.appendChild(el('th', null, '세 정책 일치 분야'));
    PO_COLS.forEach(function (s) { rs.appendChild(el('td', 'num', String(agree[s] || 0))); }); rs.appendChild(el('td', null, '')); bd.appendChild(rs);
    tb.appendChild(bd); wrap.appendChild(tb);
    var leg = el('div', 'legend'); c.appendChild(leg);
    [['k1', '한 정책'], ['k2', '두 정책'], ['k3', '세 정책 모두']].forEach(function (l) { var s2 = el('span'); s2.appendChild(el('i', 'po-sw ' + l[0])); s2.appendChild(document.createTextNode(l[1])); leg.appendChild(s2); });
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    src(foot, '칸에 마우스를 올리면 산업 이름이 나옵니다. 광주·전남은 개편 전에는 따로, 2026 개편 지역주력산업은 전남광주통합특별시 하나로 정해져 두 칸에 같은 목록을 표시했습니다. ' + PO.meta.field_note + ' 자료: ' + PO.meta.src_old + ', ' + J65.meta.src + ', ' + PO.meta.src_ge + '.');
  }
  function pcSel(box, label, cur, fn) {
    var lb = el('label', 'po-sel'); lb.appendChild(el('span', null, label));
    var s = el('select'); TH.meta.sido.forEach(function (x) { s.appendChild(new Option(BY[x].name, x)); }); s.value = cur;
    s.addEventListener('change', function () { fn(s.value); }); lb.appendChild(s); box.appendChild(lb);
  }
  function pcTwo(grid) {
    var c = card(grid, 'pc-two', '두 시도 나란히', '시도 두 곳을 고르면 정책 산업 목록과 성장엔진 업종 실력을 나란히 봅니다', true);
    var ctl = el('div', 'rx-mapctl po-ctl'); c.appendChild(ctl);
    pcSel(ctl, '왼쪽', po.a, function (v) { po.a = v; poRe(function () { renderPcmp([po.a, po.b]); }, 'pc-two'); });
    pcSel(ctl, '오른쪽', po.b, function (v) { po.b = v; poRe(function () { renderPcmp([po.a, po.b]); }, 'pc-two'); });
    var sw = el('button', 'btn ghost po-swap', '⇄ 바꾸기'); sw.type = 'button'; sw.addEventListener('click', function () { var t = po.a; po.a = po.b; po.b = t; poRe(function () { renderPcmp([po.a, po.b]); }, 'pc-two'); }); ctl.appendChild(sw);
    var two = el('div', 'po-pair'); c.appendChild(two);
    [po.a, po.b].forEach(function (s) { two.appendChild(poProfile(s, true)); });
    // 공통 분야
    function fset(s) { var o = {}; poOld(s).concat(poJ65(s), poEng(s)).forEach(function (x) { o[x.f] = 1; }); return o; }
    var fa = fset(po.a), fb = fset(po.b), both = PO.fields.filter(function (f) { return fa[f[0]] && fb[f[0]]; }).map(function (f) { return f[1]; });
    c.appendChild(el('p', 'po-both', both.length ? '두 시도가 함께 가리키는 분야: ' + both.join(', ') + ' — 공동 연구개발·공급망 연계를 먼저 검토할 만한 분야입니다.' : '두 시도가 함께 가리키는 분야가 없습니다. 서로 겹치지 않는 분업 관계로 볼 수 있습니다.'));
    // 엔진 업종 실력 비교: 두 시도가 속한 권역 엔진을 모두
    var es = []; [po.a, po.b].forEach(function (s) { poEng(s).forEach(function (e) { if (es.indexOf(e) < 0) es.push(e); }); });
    if (es.length) {
      var wrap = el('div', 'rx-tbl'); c.appendChild(wrap);
      var tb = el('table', 'mini po-vs'), th = el('thead'), tr = el('tr');
      ['성장엔진(권역)', BY[po.a].short + ' 종사자', '입지계수', '순위', BY[po.b].short + ' 종사자', '입지계수', '순위'].forEach(function (h, i) { tr.appendChild(el('th', i ? 'num' : null, h)); });
      th.appendChild(tr); tb.appendChild(th); var bd = el('tbody');
      es.forEach(function (e) {
        var A = poSido(e, po.a), B = poSido(e, po.b), r = el('tr');
        var nm = el('td'); var a = el('a', null, e.n); a.href = '#analysis/theme/ge/' + e.id + '/' + po.a; nm.appendChild(a); nm.appendChild(el('small', 'po-small', ' ' + e.r)); r.appendChild(nm);
        [[A, A.o.e >= B.o.e], [B, B.o.e > A.o.e]].forEach(function (p) {
          var X = p[0];
          r.appendChild(el('td', 'num' + (p[1] ? ' po-win' : ''), fmt(X.o.e)));
          r.appendChild(el('td', 'num ' + poVcls(X.lq), X.lq == null ? '–' : fmt(X.lq, 2)));
          r.appendChild(el('td', 'num', X.rank + '위'));
        });
        bd.appendChild(r);
      });
      tb.appendChild(bd); wrap.appendChild(tb); sortable(tb, 1);
    }
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    src(foot, '순위는 17개 시도 가운데 그 엔진 업종 종사자 순위입니다. 굵은 숫자는 두 시도 가운데 종사자가 많은 쪽입니다. 자료: 국가데이터처 「전국사업체조사」(' + TH.meta.years[TH.meta.years.length - 1] + '년).');
  }
  function pcOld(grid) {
    XV = LV('시도', [], '곳');
    var c = card(grid, 'pc-old', '개편 전후: 지역특화(주력)산업 41개 → 지역주력산업 65개', '시도마다 이어진 분야·새로 들어온 분야·빠진 분야', true);
    var rowsD = [['21'], ['22'], ['24', '36'], ['25'], ['26'], ['29'], ['32'], ['33'], ['34'], ['35'], ['37'], ['38'], ['39']];
    var head = ['시도', '개편 전(41)', '2026 개편(65)', '이어진 분야', '새 분야', '빠진 분야', '산업 수'];
    var data = rowsD.map(function (ss) {
      var o = [], n = poJ65(ss[0]); ss.forEach(function (s) { o = o.concat(poOld(s)); });
      var fo = {}, fn = {}; o.forEach(function (x) { fo[x.f] = 1; }); n.forEach(function (x) { fn[x.f] = 1; });
      var keep = PO.fields.filter(function (f) { return fo[f[0]] && fn[f[0]]; }).map(function (f) { return f[1]; });
      var add = PO.fields.filter(function (f) { return !fo[f[0]] && fn[f[0]]; }).map(function (f) { return f[1]; });
      var drop = PO.fields.filter(function (f) { return fo[f[0]] && !fn[f[0]]; }).map(function (f) { return f[1]; });
      return [ss.length > 1 ? '전남·광주' : BY[ss[0]].short, o.map(function (x) { return x.n; }).join(', '), n.map(function (x) { return x.n; }).join(', '), keep.join(', ') || '–', add.join(', ') || '–', drop.join(', ') || '–', o.length + ' → ' + n.length];
    });
    table(c, head, data.map(function (r) { return { cells: r }; }), { text: 6, page: 13, tall: true });
    var kept = 0, added = 0, dropped = 0; data.forEach(function (r) { if (r[3] !== '–') kept += r[3].split(', ').length; if (r[4] !== '–') added += r[4].split(', ').length; if (r[5] !== '–') dropped += r[5].split(', ').length; });
    c.appendChild(el('p', 'po-both', '13개 시도 합계: 이어진 분야 ' + kept + '개, 새로 들어온 분야 ' + added + '개, 빠진 분야 ' + dropped + '개.'));
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, '지역특화산업_개편전후_비교', head, data);
    src(foot, '개편 전: ' + PO.meta.src_old + '. 개편 후: ' + J65.meta.src + '. 세종은 개편 전 2개, 광주·전남은 개편 전 두 시도 6개를 더해 견줬습니다. ' + PO.meta.field_note);
  }
  function pcCode(grid) {
    XV = LV('업종코드', ['연결 유형'], '개');
    var c = card(grid, 'pc-code', '업종코드로 찾기: 이 업종은 어느 엔진·지역에 들어 있나', '업종 이름이나 코드(제11차·제10차)를 넣으면 들어 있는 성장엔진, 제10차 연결, 시도 1위를 보여 줍니다', true);
    var tools = el('div', 'rx-tools'), q = el('input'); q.type = 'search'; q.placeholder = '예: 배터리, 반도체, 28202, 26295'; q.value = po.cq; q.setAttribute('aria-label', '업종 이름이나 코드로 찾기'); tools.appendChild(q); c.appendChild(tools);
    var head = ['코드', '업종(제11차)', '제10차 연결', '연결 유형', '들어 있는 성장엔진', '전국 종사자', '1위 시도(비중)'];
    var all = Object.keys(PO.codes).sort().map(function (k) {
      var o = PO.codes[k], nat = TH.est[k] && TH.est[k]['00'], top = null;
      TH.meta.sido.forEach(function (s) { var a = TH.est[k] && TH.est[k][s]; if (a && a[1] != null && (!top || a[1] > top[1])) top = [s, a[1]]; });
      var k10 = o.k10.map(function (x) { return x[0] + ' ' + x[1]; }).join(' / ');
      return { k: k, s: (k + ' ' + o.n + ' ' + o.k10.map(function (x) { return x[0] + ' ' + x[1]; }).join(' ')).replace(/\s+/g, ''),
        cells: [k, o.n + (o.sn ? ' ※' : ''), k10, o.l, o.e.map(function (i) { return PO.E[i].r + ' ' + PO.E[i].n; }).join(' · '), nat && nat[1] != null ? fmt(nat[1]) : '–', top ? BY[top[0]].short + ' ' + (nat && nat[1] ? fmt(top[1] / nat[1] * 100, 1) + '%' : '') : '–'] };
    });
    var cnt = el('p', 'note po-cnt'); c.appendChild(cnt);
    var t = table(c, head, [], { text: 5, page: 20 });
    function run() { var s = q.value.replace(/\s+/g, ''); po.cq = q.value; var L = s ? all.filter(function (x) { return x.s.indexOf(s) >= 0; }) : all; cnt.textContent = (s ? '찾은 업종 ' : '전체 업종 ') + L.length + '개'; t.fill(L); }
    q.addEventListener('input', run); run();
    xlist(c, head, 5, all.map(function (x) { return x.cells; }));
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, '성장엔진_업종코드_200_제10차연결', head, function () { return all.map(function (x) { return x.cells; }); });
    src(foot, '※ 표시는 제10차와 제11차에서 번호는 같지만 업종이 다른 코드입니다(제10차 자료는 연결 번호로 찾아야 함). ' + PO.meta.link_note + ' 자료: ' + PO.meta.src_ge + ', ' + PO.meta.src_link + '. 제10차 번호·이름은 국가데이터처 제10차 세세분류 목록과 대조했습니다.');
  }

  /* 지역 한 곳의 정책 산업 카드(두 시도 비교와 지역별 찾기에서 함께 씀) */
  function poProfile(s, compactMode) {
    var box = el('section', 'po-prof'), g = PO.RS[s];
    var hd = el('div', 'po-ph'); box.appendChild(hd);
    hd.appendChild(el('h5', null, BY[s].name));
    hd.appendChild(el('span', 'po-tag' + (g ? ' j65-sw j65-' + g.id : ''), g ? g.name : '수도권 · 정책 대상 아님'));
    var cols = el('div', 'po-cols' + (compactMode ? ' one' : '')); box.appendChild(cols);
    function col(title, items, mk, empty) {
      var cl = el('div', 'po-col'); cl.appendChild(el('p', 'po-ct', title)); cols.appendChild(cl);
      if (!items.length) { cl.appendChild(el('p', 'note', empty)); return cl; }
      var ul = el('ul', 'po-il'); items.forEach(function (x) { var li = el('li'); li.appendChild(mk(x)); var t = el('span', null, x.n); li.appendChild(t); li.appendChild(el('small', null, PO.FN[x.f])); ul.appendChild(li); }); cl.appendChild(ul);
      return cl;
    }
    var al = J65.meta.alias || {};
    col('지역주력산업 · 2026 개편' + (al[s] || s === '36' ? '(전남광주 통합)' : ''), poJ65(s), function (x) { return j65Mk(x.k); }, '대상이 아닙니다(수도권).');
    col('지역특화(주력)산업 · 개편 전', poOld(s), function () { return el('span', 'po-m o', '◆'); }, s === '29' ? '' : '대상이 아닙니다.');
    var ec = col('성장엔진 · ' + (g ? g.name : '해당 없음'), poEng(s), function () { return el('span', 'po-m g', '■'); }, '5극3특 성장엔진 대상이 아닙니다.');
    if (g) { var lis = ec.querySelectorAll('li'); poEng(s).forEach(function (e, i) { var a = el('a', 'po-elink', '통계'); a.href = '#analysis/theme/ge/' + e.id + '/' + s; if (lis[i]) lis[i].appendChild(a); }); }
    return box;
  }
  function poFinder(grid, view) {
    var c = card(grid, 'po-find', '지역별로 찾기', '시도를 누르면 그 지역의 정책 산업과 성장엔진 업종 실력이 한 장에 모입니다 · 아래 칸에서 업종도 찾아봅니다', true);
    var chips = el('div', 'po-chips'); c.appendChild(chips);
    var out = el('div', 'po-out'); c.appendChild(out);
    var btns = [];
    PO.G.forEach(function (g) {
      var grp = el('div', 'po-cg'); grp.appendChild(el('span', 'po-cgl', g.name));
      g.sido.forEach(function (s) {
        var b = el('button', 'po-chip', poShortName(s)); b.type = 'button'; b.setAttribute('aria-pressed', s === po.sid ? 'true' : 'false');
        b.addEventListener('click', function () { po.sid = s; btns.forEach(function (x) { x[1].setAttribute('aria-pressed', x[0] === s ? 'true' : 'false'); }); fill(); if (view === 'pcmp') poHash('pcmp', po.a, po.b); else if (view === 'gex') poHash('gex', s); });
        btns.push([s, b]); grp.appendChild(b);
      });
      chips.appendChild(grp);
    });
    function fill() {
      var s = po.sid; out.textContent = '';
      out.appendChild(poProfile(s));
      // 분야 흐름
      var o = poOld(s), n = poJ65(s), es = poEng(s);
      var fl = el('div', 'po-flow'); out.appendChild(fl); fl.appendChild(el('p', 'po-ct', '분야로 본 흐름'));
      var fr = el('div', 'po-fchips'); fl.appendChild(fr); var any = false;
      PO.fields.forEach(function (f) {
        var a = o.some(function (x) { return x.f === f[0]; }), b = n.some(function (x) { return x.f === f[0]; }), e = es.some(function (x) { return x.f === f[0]; });
        if (!a && !b && !e) return; any = true;
        var lab = a && b ? '이어짐' : b ? '새로' : a ? '빠짐' : '엔진만';
        var ch = el('span', 'po-fc ' + (a && b ? 'keep' : b ? 'add' : a ? 'drop' : 'eng'));
        ch.appendChild(el('b', null, f[1])); ch.appendChild(document.createTextNode(' ' + lab + (e ? ' · 엔진 ■' : '')));
        fr.appendChild(ch);
      });
      if (!any) fr.appendChild(el('span', 'note', '정책 산업이 없습니다(수도권).'));
      // 엔진 업종 실력: 소속 권역 엔진 + 다른 권역 엔진 가운데 이 시도가 3위 안
      var wrap = el('div', 'po-sk'); out.appendChild(wrap);
      var mine = es.map(function (e) { return [e, poSido(e, s)]; });
      var other = PO.engines.filter(function (e) { return es.indexOf(e) < 0; }).map(function (e) { return [e, poSido(e, s)]; }).filter(function (x) { return x[1].rank <= 3; }).sort(function (a, b) { return a[1].rank - b[1].rank || b[1].o.e - a[1].o.e; });
      function tbl(title, list, note) {
        var bx = el('div', 'po-skb'); wrap.appendChild(bx); bx.appendChild(el('p', 'po-ct', title));
        if (!list.length) { bx.appendChild(el('p', 'note', note)); return; }
        var t = el('table', 'mini'), th = el('thead'), tr = el('tr');
        ['성장엔진', '종사자', '전국 비중', '입지계수', '17개 시도 순위'].forEach(function (h, i) { tr.appendChild(el('th', i ? 'num' : null, h)); }); th.appendChild(tr); t.appendChild(th);
        var bd = el('tbody'); list.forEach(function (x) {
          var e = x[0], v = x[1], r = el('tr'), nm = el('td'), a = el('a', null, e.n); a.href = '#analysis/theme/ge/' + e.id + '/' + s; nm.appendChild(a);
          if (es.indexOf(e) < 0) nm.appendChild(el('small', 'po-small', ' ' + e.r)); r.appendChild(nm);
          r.appendChild(el('td', 'num', fmt(v.o.e))); r.appendChild(el('td', 'num', v.sh == null ? '–' : fmt(v.sh, 1) + '%'));
          r.appendChild(el('td', 'num ' + poVcls(v.lq), v.lq == null ? '–' : fmt(v.lq, 2))); r.appendChild(el('td', 'num', v.rank + '위' + (v.rank > 1 ? ' (1위 ' + poShortName(v.top) + ')' : '')));
          bd.appendChild(r);
        }); t.appendChild(bd); var w2 = el('div', 'rx-tbl'); w2.appendChild(t); bx.appendChild(w2); sortable(t, 1);
      }
      tbl(BY[s].short + '의 권역 성장엔진 업종 실력', mine, '소속 권역 성장엔진이 없습니다.');
      tbl('다른 권역 엔진인데 ' + BY[s].short + '이(가) 전국 3위 안에 드는 업종 묶음', other, '없습니다.');
      // 이 지역에서 업종 찾기
      var fx = el('div', 'po-q'); out.appendChild(fx); fx.appendChild(el('p', 'po-ct', BY[s].short + '에서 업종 찾기'));
      var tools = el('div', 'rx-tools'), q = el('input'); q.type = 'search'; q.placeholder = '성장엔진 업종 200개에서 이름·코드로 찾기(예: 로봇, 축전지, 29280)'; q.value = po.q; q.setAttribute('aria-label', '이 지역에서 업종 찾기'); tools.appendChild(q); fx.appendChild(tools);
      var res = el('div', 'po-res'); fx.appendChild(res);
      function run() {
        po.q = q.value; var k = q.value.replace(/\s+/g, ''); res.textContent = '';
        if (!k) { res.appendChild(el('p', 'note', '찾을 말을 넣으면 ' + BY[s].short + '의 종사자와 17개 시도 순위가 나옵니다.')); return; }
        var L = Object.keys(PO.codes).filter(function (c2) { var o2 = PO.codes[c2]; return (c2 + o2.n + o2.k10.map(function (x) { return x[0] + x[1]; }).join('')).replace(/\s+/g, '').indexOf(k) >= 0; }).slice(0, 30);
        if (!L.length) { res.appendChild(el('p', 'note', '성장엔진 업종 가운데 맞는 것이 없습니다.')); return; }
        var t = el('table', 'mini'), th = el('thead'), tr = el('tr');
        ['코드', '업종', BY[s].short + ' 종사자', '17개 시도 순위', '들어 있는 성장엔진'].forEach(function (h, i) { tr.appendChild(el('th', i >= 2 && i <= 3 ? 'num' : null, h)); }); th.appendChild(tr); t.appendChild(th);
        var bd = el('tbody'); L.forEach(function (c2) {
          var o2 = PO.codes[c2], v = TH.est[c2] && TH.est[c2][s], rk = TH.meta.sido.map(function (x) { var a = TH.est[c2] && TH.est[c2][x]; return [x, a && a[1] != null ? a[1] : -1]; }).sort(function (a, b) { return b[1] - a[1]; });
          var pos = rk.map(function (x) { return x[0]; }).indexOf(s) + 1, r = el('tr');
          r.appendChild(el('td', null, c2)); r.appendChild(el('td', null, o2.n));
          r.appendChild(el('td', 'num', v ? (v[1] == null ? 'X(비공개)' : fmt(v[1])) : '0'));
          r.appendChild(el('td', 'num', v && v[1] != null ? pos + '위' : '–'));
          r.appendChild(el('td', null, o2.e.map(function (i) { return PO.E[i].r + ' ' + PO.E[i].n; }).join(' · ')));
          bd.appendChild(r);
        }); t.appendChild(bd); var w2 = el('div', 'rx-tbl'); w2.appendChild(t); res.appendChild(w2); sortable(t, 2);
      }
      q.addEventListener('input', run); run();
      var acts = el('div', 'j65-acts'); out.appendChild(acts);
      var a1 = el('a', 'btn ghost', BY[s].short + ' 지역통계 분석'); a1.href = '#analysis/' + s; acts.appendChild(a1);
      var a2 = el('button', 'btn ghost', '두 시도 비교에 넣기'); a2.type = 'button'; a2.addEventListener('click', function () { po.a = s; tm.f = 'pcmp'; renderPcmp([po.a, po.b]); setTimeout(function () { var t2 = document.getElementById('pc-two'); if (t2) t2.scrollIntoView({ block: 'start' }); }, 80); }); acts.appendChild(a2);
    }
    fill();
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    src(foot, '종사자는 국가데이터처 「전국사업체조사」(' + TH.meta.years[TH.meta.years.length - 1] + '년) 세세분류 값을 엔진 업종마다 더한 값입니다(비공개 업종 제외). ‘다른 권역 엔진인데 3위 안’은 권역을 넘어선 협력·공급망 연계 후보를 찾는 데 씁니다.');
  }

  /* ───── 식품 가치사슬: 원물(농축수산물) → 가공(식료품·음료 제조업) → 수출 ───── */
  var FC = null, fc = { sid: '37', ch: 'meat', ey: 'all', hs: 4, sm: 'cattle', per: 'p0' };
  /* 연도 그래프 기간(그래프마다): ys 연도 글자, per 'p0'(전체)·'pN'(최근 N년)·'YYYY-YYYY' → [첫 칸, 끝 칸] */
  function yWin(ys, per) {
    var n = ys.length, pm = /^p(\d+)$/.exec(per || 'p0'), ab = String(per || '').split('-');
    if (!pm && ab.length === 2) { var a = ys.indexOf(ab[0]), b = ys.indexOf(ab[1]); return a < 0 || b < a ? [0, n - 1] : [a, b]; }
    var v = pm ? +pm[1] : 0; return [v ? Math.max(0, n - v) : 0, n - 1];
  }
  function perRow(parent, ys, per, onChange, before) { // 그래프 위 기간 줄(빠른 단추·직접 고르기·두 손잡이 막대, assets/site.js GBQ.period)
    if (!Q || ys.length < 2) return null;
    var row = el('div', 'rx-span rx-gper'); row.appendChild(el('span', 'rx-lvl-l', '그래프 기간'));
    var pm = /^p(\d+)$/.exec(per || 'p0'), ab = String(per || '').split('-');
    Q.period(row, { ts: ys, freq: 'Y', a: pm ? null : ab[0], b: pm ? null : ab[1], pre: pm ? +pm[1] : null, presets: [[3, '최근 3년'], [5, '5년'], [10, '10년'], [20, '20년'], [0, '전체']].filter(function (p) { return !p[0] || p[0] < ys.length; }),
      onChange: function (v) { onChange(v.pre != null ? 'p' + v.pre : v.a + '-' + v.b); } });
    if (before && before.parentNode === parent) parent.insertBefore(row, before); else parent.appendChild(row);
    return row;
  }
  function fcLoad() { return FC ? Promise.resolve(FC) : get('../theme/foodchain.json').then(function (d) { FC = d; return d; }); }
  function fcWon(v) { return v == null ? '–' : v >= 1e6 ? fmt(v / 1e6, 2) + '조원' : v >= 100 ? fmt(v / 100) + '억원' : fmt(v) + '백만원'; }
  function fcUsd(v) { return v == null ? '–' : v >= 1e6 ? fmt(v / 1e6, 2) + '억 달러' : v >= 1000 ? fmt(v / 1000, 1) + '백만 달러' : fmt(v) + '천 달러'; }
  function fcRk(sh, rk) { return (sh == null ? '' : '전국 ' + fmt(sh, 1) + '%') + (rk ? ' · ' + rk + '위' : ''); }
  function fcG(a, b) { return a && b != null ? (b / a - 1) * 100 : null; }
  function fcExpSum(o, y) { var t = 0; Object.keys(o.exp).forEach(function (k) { var v = o.exp[k].s[y]; if (v) t += v; }); return t; }
  function fcHash() { try { history.replaceState(null, '', '#analysis/theme/fchain/' + fc.sid + '/' + fc.ch); } catch (e) { /* 무시 */ } }
  function renderFoodChain(parts) {
    st.page = 'theme';
    if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: 'theme', level: -1 });
    body.appendChild(el('p', 'note', '불러오는 중…'));
    Promise.all([thLoad(), fcLoad()]).then(function () {
      var M = FC.meta;
      if (parts[0] && M.sido.indexOf(parts[0]) >= 0) fc.sid = parts[0];
      else if (!parts[0]) { var gf = sharedSido(function (x) { return M.sido.indexOf(x) >= 0; }); if (gf) fc.sid = gf; } // 메뉴에서 들어오면 마지막으로 고른 시도
      if (parts[1] && FC.chains.some(function (c) { return c.id === parts[1]; })) fc.ch = parts[1];
      tm.f = 'fchain'; fcHash();
      body.textContent = '';
      var head = el('div', 'rx-title');
      head.appendChild(el('p', 'crumb', '지역산업 분석 › 산업테마 분석'));
      head.appendChild(el('h3', null, '산업테마 분석'));
      head.appendChild(el('p', 'rx-meta', '주력산업·성장엔진·식품산업처럼 여러 세세분류 업종으로 이뤄진 산업을 한 묶음으로 보고, 17개 시도와 전국 시군구를 견줍니다.'));
      body.appendChild(head);
      tmBar(body, 'fchain');
      body.appendChild(el('p', 'tm-lead', '농축수산물(원물)이 식료품·음료 제조(가공)를 거쳐 수출로 이어지는 흐름을 10개 품목 사슬로 묶어, 시도마다 어느 단계가 강하고 어디서 끊기는지 봅니다.'));
      var pk = el('div', 'rx-mapctl fc-pick'); body.appendChild(pk);
      var ss = el('select'); ss.setAttribute('aria-label', '시도 고르기');
      M.sido.forEach(function (s) { ss.appendChild(new Option(BY[s].name, s)); }); ss.value = fc.sid;
      var fcGo = function (k) { return function () { fc.sid = k; if (Q) Q.reg.set(k); fcRe(); }; }; // 고른 시도는 「조회」를 누를 때 반영
      ss.addEventListener('change', function () { var f = fcGo(ss.value); if (Q && Q.later) Q.later(ss, f, true); else f(); });
      var lab = el('label', 'rx-sel'); lab.appendChild(el('span', null, '시도')); lab.appendChild(ss); pk.appendChild(lab);
      seg(pk, [['37', '경북'], ['22', '대구'], ['36', '전남'], ['38', '경남'], ['31', '경기']], fc.sid, function (k) { ss.value = k; var f = fcGo(k); if (Q && Q.later) Q.later(pk, f, true); else f(); }, '자주 보는 시도');
      if (Q) Q.bar(pk, { key: 'fchain', apply: function () { fcRe(); }, describe: function () { var ch = FC.chains.filter(function (c) { return c.id === fc.ch; })[0]; return Q.lab(BY[fc.sid].name, ch ? ch.name : ''); } });
      fcBody(body);
      document.title = '식품 가치사슬 · 산업테마 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
    }).catch(function (e) { body.textContent = ''; body.appendChild(el('p', 'note', '식품 가치사슬 자료를 불러오지 못했습니다. (' + e.message + ')')); });
  }
  function fcBody(body) {
    var M = FC.meta, s = fc.sid, o = FC.sido[s], N = FC.sido['00'], sname = BY[s].name, EY = M.ey, yl = EY.length - 1, py = M.py[M.py.length - 1];
    var CH = FC.chains.filter(function (c) { return c.id !== 'etc'; });
    // 핵심 수치
    var eAll = 0, eN = 0, pAll = 0, pN = 0;
    CH.forEach(function (c) { eAll += o.proc[c.id].e || 0; eN += N.proc[c.id].e || 0; pAll += o.proc[c.id].pv || 0; pN += N.proc[c.id].pv || 0; });
    var x1 = fcExpSum(o, yl), x0 = fcExpSum(o, 0), xN = fcExpSum(N, yl);
    function rank(f) { var v = f(s); return M.sido.filter(function (q) { return f(q) > v; }).length + 1; }
    var stats = el('div', 'stats rx-stats tm-stats'); body.appendChild(stats);
    var A = o.agr || {};
    [['농림어업 부가가치', A.grdpA == null ? '–' : fcWon(A.grdpA), '', A.grdpA == null ? '' : (A.gy + '년 · 전국의 ' + fmt(A.grdpA / N.agr.grdpA * 100, 1) + '% · ' + rank(function (q) { return FC.sido[q].agr.grdpA || 0; }) + '위')],
     ['식료품·음료 제조업 종사자', fmt(eAll), '명', TH.meta.years[TH.meta.years.length - 1] + '년 · 전국의 ' + fmt(eAll / eN * 100, 1) + '% · ' + rank(function (q) { var t = 0; CH.forEach(function (c) { t += FC.sido[q].proc[c.id].e || 0; }); return t; }) + '위'],
     ['식료품·음료 출하액', fcWon(pAll), '', py + '년(10명 이상) · 전국의 ' + fmt(pAll / pN * 100, 1) + '% · ' + rank(function (q) { var t = 0; CH.forEach(function (c) { t += FC.sido[q].proc[c.id].pv || 0; }); return t; }) + '위'],
     ['농림축수산·식품 수출', fcUsd(x1), '', EY[yl] + '년 · 전국의 ' + fmt(x1 / xN * 100, 1) + '% · ' + EY[0] + '년 대비 ' + (x0 ? sg1(fcG(x0, x1)) + '%' : '–')]].forEach(function (t) {
      var s2 = el('div', 'stat'); s2.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s2.appendChild(vv); s2.appendChild(el('div', 'd', t[3])); stats.appendChild(s2);
    });
    var grid = el('div', 'charts'); body.appendChild(grid);
    var chN = (FC.chains.filter(function (c) { return c.id === fc.ch; })[0] || {}).name || '';
    labHook('fchain', function (id) { return id === 'fc-mx' ? [Q.lab(sname, '원물→가공→수출')] : id === 'fc-cmp' ? [Q.lab(sname + ' 강조', '17개 시도', chN)] : id === 'fc-exp' ? [Q.lab(sname, (function () { var e = FC.meta.ey.map(String), w = yWin(e, fc.per); return e[w[0]] + (w[1] > w[0] ? '~' + e[w[1]] : '') + '년'; })())] : id === 'fc-sgg' ? [sname + ' 시군구'] : null; });
    try {
    fcMatrix(grid, CH);
    fcCompare(grid, CH);
    fcExport(grid);
    fcSgg(grid);
    } finally { XQ = null; }
    var nx = el('div', 'tm-next'); body.appendChild(nx);
    var a1 = el('a', 'btn ghost', sname + ' 식품산업 세세분류 업종 보기'); a1.href = '#analysis/theme/food/food-all/' + s; nx.appendChild(a1);
    var a2 = el('a', 'btn ghost', sname + ' 지역통계 분석'); a2.href = '#analysis/' + s; nx.appendChild(a2);
  }
  function fcRawTxt(k, v, unit) { return fmt(v) + (unit === '백만원' ? '' : unit); }
  function fcMatrix(grid, CH) {
    var M = FC.meta, s = fc.sid, o = FC.sido[s], sname = BY[s].name, EY = M.ey, yl = EY.length - 1;
    var c = card(grid, 'fc-mx', '원물 → 가공 → 수출 한눈에: ' + sname, '사슬마다 세 단계의 규모와 전국 대비 비중·17개 시도 순위 · 줄을 누르면 아래 시도 비교와 수출 그래프가 그 사슬로 바뀝니다', true);
    var mx = el('div', 'fc-mx'); c.appendChild(mx);
    var hd = el('div', 'fc-mh'); ['품목 사슬', '원물(생산)', '가공(식료품·음료 제조)', '수출(HS 01~24장)'].forEach(function (t) { hd.appendChild(el('span', null, t)); }); mx.appendChild(hd);
    var maxSh = 1;
    CH.forEach(function (ch) {
      (o.raw[ch.id] || []).forEach(function (r) { if (r[3] != null) maxSh = Math.max(maxSh, r[3]); });
      var p = o.proc[ch.id], e = o.exp[ch.id]; maxSh = Math.max(maxSh, p.she || 0, p.shv || 0, e.sh || 0);
    });
    function line(cell, k, v, sh, rk) {
      var d = el('div', 'fc-l');
      d.appendChild(el('span', 'fc-k', k));
      d.appendChild(el('b', null, v));
      var m = el('span', 'fc-sh' + (rk && rk <= 3 ? ' top' : ''), fcRk(sh, rk)); d.appendChild(m);
      var t = el('i', 'fc-bar'); var f2 = el('i'); f2.style.width = (sh == null ? 0 : Math.min(100, sh / maxSh * 100)) + '%'; t.appendChild(f2); d.appendChild(t);
      cell.appendChild(d);
    }
    var notes = [];
    CH.forEach(function (ch) {
      var p = o.proc[ch.id], e = o.exp[ch.id], raws = o.raw[ch.id] || [];
      var row = el('a', 'fc-row' + (ch.id === fc.ch ? ' on' : '')); row.href = '#analysis/theme/fchain/' + s + '/' + ch.id;
      row.setAttribute('aria-current', ch.id === fc.ch ? 'true' : 'false');
      row.addEventListener('click', function (ev) { ev.preventDefault(); fc.ch = ch.id; fcRe('fc-mx'); });
      var nm = el('div', 'fc-nm'); nm.appendChild(el('b', null, ch.name)); nm.appendChild(el('small', null, ch.desc)); row.appendChild(nm);
      var c1 = el('div', 'fc-cell'); c1.setAttribute('data-h', '원물');
      if (raws.length) raws.forEach(function (r) { var mm = M.raw[r[0]]; line(c1, mm[0] + (r[2] ? ' ' + String(r[2]).replace(/^(\d{4})(\d{2})$/, '$1.$2') : ''), mm[1] === '백만원' ? fcWon(r[1]) : fcRawTxt(r[0], r[1], mm[1]), r[3], r[4]); });
      else c1.appendChild(el('span', 'fc-na', '시도별 생산 통계 없음'));
      row.appendChild(c1);
      var c2 = el('div', 'fc-cell'); c2.setAttribute('data-h', '가공');
      line(c2, '종사자', fmt(p.e) + '명', p.she, p.rke);
      if (p.pv != null) line(c2, '출하액' + (p.pvE ? '(추정)' : ''), fcWon(p.pv), p.shv, p.rkv);
      row.appendChild(c2);
      var c3 = el('div', 'fc-cell'); c3.setAttribute('data-h', '수출');
      var g = fcG(e.s[0], e.s[yl]);
      line(c3, EY[yl] + '년', fcUsd(e.s[yl]), e.sh, e.rk);
      c3.appendChild(el('span', 'fc-g' + (g == null ? '' : g >= 0 ? ' up' : ' down'), EY[0] + '년 대비 ' + (g == null ? '–' : sg1(g) + '%')));
      row.appendChild(c3);
      mx.appendChild(row);
      // 단계 사이 끊김 읽기
      var rs = raws.length ? raws[0][3] : null, ps = p.she, es = e.sh, nt = [];
      if (rs != null && ps != null && rs >= 5 && rs >= ps * 2) nt.push('원물은 전국의 ' + fmt(rs, 1) + '%인데 가공 종사자는 ' + fmt(ps, 1) + '%라, 생산한 원물이 지역 밖에서 가공되는 몫이 클 것으로 보입니다.');
      else if (rs != null && ps != null && ps >= 5 && ps >= rs * 2) nt.push('가공 종사자는 전국의 ' + fmt(ps, 1) + '%로 원물(' + fmt(rs, 1) + '%)보다 커, 다른 지역 원물을 들여와 가공하는 몫이 큰 구조로 보입니다.');
      if (ps != null && es != null && ps >= 5 && es < ps * 0.5) nt.push('가공 종사자(전국의 ' + fmt(ps, 1) + '%)에 비해 수출은 ' + fmt(es, 1) + '%에 그쳐 내수 중심입니다.');
      else if (ps != null && es != null && es >= 5 && es >= ps * 1.8) nt.push('수출이 전국의 ' + fmt(es, 1) + '%로 가공 종사자(' + fmt(ps, 1) + '%)보다 커 수출 비중이 높은 사슬입니다.');
      if (nt.length) notes.push([ch.name, nt.join(' ')]);
    });
    var other = o.exp.etc;
    if (other) c.appendChild(el('p', 'note fc-etc', '사슬 밖 수출(화훼·담배 등): ' + fcUsd(other.s[yl]) + ' · 수출액은 아래 그래프 합계에 들어 있습니다.'));
    if (notes.length) {
      var nb = el('div', 'fc-notes'); nb.appendChild(el('h5', 'tm-h5', '단계 사이 연결 읽기'));
      var ul = el('ul'); notes.slice(0, 6).forEach(function (n) { var li = el('li'); li.appendChild(el('b', null, n[0])); li.appendChild(document.createTextNode(' — ' + n[1])); ul.appendChild(li); });
      nb.appendChild(ul); nb.appendChild(el('p', 'note', '원물·가공·수출 비중이 두 배 넘게 벌어진 사슬만 골랐습니다. 원물 비중은 각 사슬의 첫째 원물 지표 기준이며, 가공은 원료를 지역 밖에서도 들여오므로 비중 차이는 연결의 정도를 가늠하는 참고값입니다.'));
      c.appendChild(nb);
    }
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, '식품가치사슬_' + sname, ['사슬', '원물 지표', '원물 값', '원물 전국 대비(%)', '원물 순위', '가공 종사자(명)', '종사자 전국 대비(%)', '종사자 순위', '출하액(백만원)', '출하액 전국 대비(%)', '출하액 순위'].concat(EY.map(function (y) { return '수출 ' + y + '(천 달러)'; }), ['수출 전국 대비(%)', '수출 순위']), function () {
      return CH.map(function (ch) { var p = o.proc[ch.id], e = o.exp[ch.id], r = (o.raw[ch.id] || [])[0];
        return [ch.name, r ? M.raw[r[0]][0] + '(' + M.raw[r[0]][1] + ')' : '', r ? r[1] : '', r ? r[3] : '', r ? r[4] : '', p.e, p.she, p.rke, p.pv, p.shv, p.rkv].concat(e.s, [e.sh, e.rk]); });
    });
    src(foot, '자료: 원물 — 국가데이터처 「농작물생산조사」(과실·채소·논벼·특용작물 생산량, 기타작물 재배면적), 「가축동향조사」(한육우·젖소·돼지·닭, ' + String(M.rawY.cattle || '').replace(/^(\d{4})(\d{2})$/, '$1년 $2월') + '), 「어업생산동향조사」(' + (M.rawY.fish || '') + '년, 원양어업 제외), 해양수산부 「수산물가공업 통계」(' + (M.seaY || '') + '년 수산가공품 생산액). 가공 — 국가데이터처 「전국사업체조사」 ' + TH.meta.years[TH.meta.years.length - 1] + '년 종사자(1명 이상 모든 사업체), 「광업·제조업조사」 ' + M.py[M.py.length - 1] + '년 출하액(10명 이상, 시도는 소분류까지 공표되어 여러 사슬에 걸친 104 유지·낙농, 108 기타 식품은 종사자 비중으로 나눈 추정값). 수출 — 관세청 「시도별 품목별 수출입실적」 ' + (M.expSrc === 'hs4' ? 'HS 4단위' : 'HS 2단위') + '를 사슬에 맞춤(수출지는 제조 사업장 소재지 기준). 사슬 구분(산업분류 제11차 세세분류 ↔ HS 품목)은 관리자 정의(2026. 11.)이며 표 아래 CSV에 함께 담았습니다.');
  }
  function fcCompare(grid, CH) {
    var M = FC.meta, ch = FC.chains.filter(function (x) { return x.id === fc.ch; })[0] || CH[0], EY = M.ey, yl = EY.length - 1;
    (function () { // 데이터 고르기: 17개 시도를 원물·가공(종사자·출하액)·수출의 전국 대비 비중 하나로 줄 세우기
      var fl = function () { return M.sido.filter(function (q) { return FC.sido[q] && BY[q]; }).map(function (q) { return { k: q, o: FC.sido[q] }; }); }, fn = function (x) { return BY[x.k].short || BY[x.k].name; };
      var py = M.py && M.py.length ? M.py[M.py.length - 1] + '년' : '최근', fsrc = '농림축산식품부·해양수산부·국가데이터처·관세청 자료(이 화면 자료 설명 참고)';
      var rn0 = (FC.sido['00'].raw[ch.id] || [])[0] ? M.raw[FC.sido['00'].raw[ch.id][0][0]][0] : '원물';
      XV = XS({ unitWord: '시도', n: 0, focus: fc.sid, m: 'p', ms: [XM('r', '원물(' + rn0 + ') 전국 대비 비중(%)', 'rate', '%', 1, fsrc, '최근 조사', XR(fl, function (x) { var r = (x.o.raw[ch.id] || [])[0]; return r ? r[3] : null; }, fn), { short: '원물 비중', sum: false }),
        XM('p', '가공 종사자 전국 대비 비중(%)', 'rate', '%', 1, fsrc, py, XR(fl, function (x) { return x.o.proc[ch.id] ? x.o.proc[ch.id].she : null; }, fn), { short: '가공 종사자 비중', sum: false }),
        XM('v', '가공 출하액 전국 대비 비중(%)', 'rate', '%', 1, fsrc, py, XR(fl, function (x) { return x.o.proc[ch.id] ? x.o.proc[ch.id].shv : null; }, fn), { short: '가공 출하액 비중', sum: false }),
        XM('e', '수출 전국 대비 비중(%)', 'rate', '%', 1, '관세청 수출입무역통계', EY[yl] + '년', XR(fl, function (x) { return x.o.exp[ch.id] ? x.o.exp[ch.id].sh : null; }, fn), { short: '수출 비중', sum: false })] });
    })();
    var c = card(grid, 'fc-cmp', '시도 비교: ' + ch.name, '17개 시도의 원물·가공·수출 전국 대비 비중(%) · 가공 종사자 비중 순 · 시도 이름을 누르면 그 시도로 바뀝니다', true);
    var ctl = el('div', 'rx-mapctl'); c.appendChild(ctl);
    seg(ctl, CH.map(function (x) { return [x.id, x.name]; }), ch.id, function (k) { fc.ch = k; fcRe('fc-cmp'); }, '품목 사슬');
    var rows = M.sido.map(function (q) { var o = FC.sido[q], r = (o.raw[ch.id] || [])[0]; return { id: q, r: r ? r[3] : null, p: o.proc[ch.id].she, v: o.proc[ch.id].shv, e: o.exp[ch.id].sh }; })
      .sort(function (a, b) { return (b.p || 0) - (a.p || 0); });
    var mx = 1; rows.forEach(function (r) { mx = Math.max(mx, r.r || 0, r.p || 0, r.e || 0); });
    var rawNm = (FC.sido['00'].raw[ch.id] || [])[0] ? M.raw[FC.sido['00'].raw[ch.id][0][0]][0] : null;
    var tb = el('div', 'fc-cmpt'); c.appendChild(tb);
    var hd = el('div', 'fc-ch'); ['시도', '원물' + (rawNm ? '(' + rawNm + ')' : ''), '가공(종사자)', '수출(' + EY[yl] + '년)'].forEach(function (t) { hd.appendChild(el('span', null, t)); }); tb.appendChild(hd);
    function cell(v, cls) { var d = el('span', 'fc-cc ' + cls); var t = el('i', 'fc-bar'); var f2 = el('i'); f2.style.width = (v == null ? 0 : Math.min(100, v / mx * 100)) + '%'; t.appendChild(f2); d.appendChild(t); d.appendChild(el('b', null, v == null ? '–' : fmt(v, 1))); return d; }
    rows.forEach(function (r) {
      var row = el('div', 'fc-cr' + (r.id === fc.sid ? ' on' : ''));
      var b = el('button', 'fc-sn'); b.type = 'button'; b.appendChild(el('span', 'fc-full', BY[r.id].name)); b.appendChild(el('span', 'fc-short', BY[r.id].short || BY[r.id].name)); b.setAttribute('aria-label', BY[r.id].name + ' 고르기'); b.addEventListener('click', function () { fc.sid = r.id; fcRe('fc-cmp'); }); row.appendChild(b);
      row.appendChild(cell(r.r, 'raw')); row.appendChild(cell(r.p, 'proc')); row.appendChild(cell(r.e, 'exp'));
      tb.appendChild(row);
    });
    (function () {
      var L = [], sid = rows.filter(function (r) { return r.id !== '00'; }), top = function (k) { return sid.filter(function (r) { return r[k] != null; }).sort(function (a, b) { return b[k] - a[k]; }).slice(0, 3); };
      var f1 = function (r, k) { return (BY[r.id].short || BY[r.id].name) + '(' + fmt(r[k], 1) + '%)'; };
      var tp = top('p'), tr = top('r'), te = top('e');
      if (tp.length) L.push(ch.name + ' 가공(종사자) 전국 대비 비중 상위는 ' + tp.map(function (r) { return f1(r, 'p'); }).join(', '));
      if (tr.length) L.push('원물' + (rawNm ? '(' + rawNm + ')' : '') + ' 생산 비중 상위는 ' + tr.map(function (r) { return f1(r, 'r'); }).join(', '));
      if (te.length) L.push(EY[yl] + '년 수출 비중 상위는 ' + te.map(function (r) { return f1(r, 'e'); }).join(', '));
      var me = rows.filter(function (r) { return r.id === fc.sid; })[0];
      if (me && fc.sid !== '00') {
        var parts = [['원물', me.r], ['가공', me.p], ['수출', me.e]].filter(function (x) { return x[1] != null; });
        if (parts.length) L.push(J(BY[fc.sid].name, '은', '는') + ' 전국 대비 ' + parts.map(function (x) { return x[0] + ' **' + fmt(x[1], 1) + '%**'; }).join(', ') + (me.r != null && me.p != null && Math.round(me.r * 10) !== Math.round(me.p * 10) ? ', 원물 비중이 가공 비중보다 ' + (me.r > me.p ? '높음' : '낮음') : ''));
      }
      readBox(c, L);
    })();
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, '식품가치사슬_' + ch.name + '_시도비교', ['시도', '원물 전국 대비(%)', '가공 종사자 전국 대비(%)', '가공 출하액 전국 대비(%)', '수출 전국 대비(%)'], function () { return rows.map(function (r) { return [BY[r.id].name, r.r, r.p, r.v, r.e]; }); });
    src(foot, '각 값은 그 시도가 전국에서 차지하는 비중입니다. 원물이 ‘–’인 사슬은 시도별 생산 통계가 없는 품목(유지·차·장류·음료·사료 원료 등)입니다. 자료는 위 표와 같습니다.');
  }
  function fcExport(grid) {
    var M = FC.meta, s = fc.sid, o = FC.sido[s], sname = BY[s].name, EY = M.ey, yl = EY.length - 1;
    var ch = FC.chains.filter(function (x) { return x.id === fc.ch; })[0];
    if (Q) (function () { // 데이터 고르기: 수출액(전체·이 사슬)을 다른 시도·전국과 견주기(1년 전 대비·지수·누적·구성비)
      var EYs = EY.map(String), w = yWin(EYs, fc.per), es = function (all) { return function (code) { var q = FC.sido[code]; if (!q) return []; var t = [], v = []; EYs.forEach(function (y, i) { var x = all ? fcExpSum(q, i) : q.exp[fc.ch] ? q.exp[fc.ch].s[i] : null; if (x != null) { t.push(y); v.push(x / 1e3); } }); return t.length ? [{ name: '', t: t, v: v }] : []; }; };
      var regs = [['00', '전국']].concat(M.sido.filter(function (q) { return q !== '00' && BY[q] && FC.sido[q]; }).map(function (q) { return [q, BY[q].short || BY[q].name]; }));
      var em = function (k, name, short, all) { return { k: k, name: name, short: short, type: 'flow', rule: 'sum', unit: '백만 달러', d: 1, src: '관세청 수출입무역통계(천 달러를 백만 달러로 나눠 적음)', ser: es(all) }; };
      XV = { kind: 'ts', nat: 'Y', u: 'Y', win: [EYs[w[0]], EYs[w[1]]], span: Q.span(EYs[w[0]], EYs[w[1]]), reg: s, regName: BY[s].short || sname, regs: regs, nat0: '00', natName: '전국', c0: [], rankRegs: regs.map(function (x) { return x[0]; }).filter(function (x) { return x !== '00'; }), popKey: xPop,
        m: fc.ey === 'all' ? 'all' : 'ch', t: 'raw', g: 'bar', ms: [em('all', '농림축수산·식품 수출액(백만 달러)', '전체 수출액', true), em('ch', ch.name + ' 사슬 수출액(백만 달러)', ch.name + ' 수출액', false)] };
    })();
    var c = card(grid, 'fc-exp', '수출 추이와 품목: ' + sname, '관세청 수출(천 달러 → 백만 달러) · 막대는 ' + (fc.ey === 'all' ? '농림축수산·식품 전체' : ch.name + ' 사슬') + ', 표는 HS ' + (fc.hs === 6 ? '6' : '4') + '단위 품목', true);
    var ctl = el('div', 'rx-mapctl'); c.appendChild(ctl);
    seg(ctl, [['all', '전체'], ['ch', ch.name]], fc.ey, function (k) { fc.ey = k; fcRe('fc-exp'); }, '그래프 범위');
    if (o.hs6) seg(ctl, [[4, 'HS 4단위'], [6, 'HS 6단위']], fc.hs, function (k) { fc.hs = k; fcRe('fc-exp'); }, '품목 단위');
    var serA = EY.map(function (y, i) { return fc.ey === 'all' ? fcExpSum(o, i) : o.exp[fc.ch].s[i]; });
    perRow(c, EY.map(String), fc.per, function (v) { fc.per = v; fcRe('fc-exp'); });
    var wE = yWin(EY.map(String), fc.per), fullE = wE[0] === 0 && wE[1] === EY.length - 1, EYa = EY; EY = EY.slice(wE[0], wE[1] + 1); // 고른 기간
    var ser = serA.slice(wE[0], wE[1] + 1);
    var box = el('div', 'chart fc-col'); c.appendChild(box);
    function draw() {
      V.fresh(box); var W = box.clientWidth; if (!W) return;
      var H = 210, L = 58, Rr = 10, Tp = 26, B = 24, mxv = Math.max.apply(null, ser.map(function (v) { return v || 0; })) || 1;
      var ax = axis(mxv, 4), tk = ax.ticks, top = ax.max, bw = (W - L - Rr) / EY.length;
      function Yv(v) { return Tp + (1 - v / top) * (H - Tp - B); }
      var svg = V.S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': sname + ' 수출 추이' });
      V.T(svg, L, 14, '수출액(백만 달러)', 'ink');
      tk.forEach(function (v) { V.S('line', { x1: L, x2: W - Rr, y1: Yv(v), y2: Yv(v), 'class': 'grid' }, svg); V.T(svg, L - 6, Yv(v) + 4, fmt(v / 1000), '', 'end'); });
      EY.forEach(function (y, i) {
        var v = ser[i] || 0, x = L + i * bw + bw * 0.2, w = bw * 0.6, g = V.S('g', {}, svg);
        V.S('rect', { x: x, y: Yv(v), width: w, height: Math.max(1, Yv(0) - Yv(v)), rx: 3, 'class': i === EY.length - 1 ? 'fc-c1' : 'fc-c0' }, g);
        V.T(g, x + w / 2, H - 6, String(y), '', 'middle');
        if (bw > 46) V.T(g, x + w / 2, Yv(v) - 5, fmt(v / 1000, v < 10000 ? 1 : 0), 'fc-cv', 'middle');
        V.S('rect', { x: L + i * bw, y: Tp, width: bw, height: H - Tp - B, 'class': 'hit' }, g);
        var pv = i ? ser[i - 1] : wE[0] ? serA[wE[0] - 1] : null;
        V.bindTip(box, g, { title: y + '년', rows: [['수출', fcUsd(v)], ['전년 대비', pv ? sg1(fcG(pv, v)) + '%' : '–']] });
      });
      box.appendChild(svg);
    }
    box._draw = draw; requestAnimationFrame(function () { box._w = box.clientWidth; draw(); }); if (ro) ro.observe(box);
    var hs6 = fc.hs === 6 && o.hs6;
    var lst = hs6 ? o.hs6.l : (o.hs4 || []), ys = hs6 ? o.hs6.y : EYa, names = hs6 ? M.hs6n : M.hs4n;
    if (fc.ey === 'ch') lst = lst.filter(function (x) { return x[1] === fc.ch; });
    var chn = {}; FC.chains.forEach(function (x) { chn[x.id] = x.name; });
    var y0 = ys[0], y1 = ys[ys.length - 1];
    var natH = {}; (FC.sido['00'].hs4 || []).forEach(function (x) { natH[x[0]] = x[x.length - 1]; });
    var head = [hs6 ? 'HS 6단위' : 'HS 4단위', '품목', '사슬', y0 + '년(천 달러)', y1 + '년(천 달러)', '증감률(%)'].concat(hs6 ? [] : ['전국 대비(%)']);
    (function () { // 그래프 읽기
      var L = [], n = EY.length, a = ser[n - 1], p0 = n > 1 ? ser[n - 2] : wE[0] ? serA[wE[0] - 1] : null, f = ser[0];
      if (a == null) return;
      L.push(EY[n - 1] + '년 ' + sname + ' ' + (fc.ey === 'all' ? '농림축수산·식품' : ch.name + ' 사슬') + ' 수출은 **' + fcUsd(a) + '**' + (p0 ? ', 전년보다 ' + sg1(fcG(p0, a)) + '%' : '') + (f && n > 2 ? ', ' + EY[0] + '년보다 ' + sg1(fcG(f, a)) + '%' : ''));
      var mi2 = ser.reduce(function (k, v0, i) { return v0 != null && (k < 0 || v0 > ser[k]) ? i : k; }, -1);
      if (mi2 >= 0 && mi2 !== n - 1) L.push((fullE ? '' : '고른 기간(' + EY[0] + '~' + EY[n - 1] + '년) ') + '가장 많았던 해는 ' + EY[mi2] + '년(' + fcUsd(ser[mi2]) + ')');
      var top = lst.filter(function (x) { return x[x.length - 1] != null; }).slice().sort(function (x, y) { return y[y.length - 1] - x[x.length - 1]; }).slice(0, 3);
      if (top.length) L.push(y1 + '년 수출 상위 품목은 ' + top.map(function (x) { return (names[x[0]] || x[0]) + '(' + fmt(x[x.length - 1] / 1000, 1) + '백만 달러)'; }).join(', '));
      readBox(c, L);
    })();
    if (lst.length) {
      c.appendChild(el('h5', 'tm-h5', sname + ' 수출 상위 품목' + (fc.ey === 'ch' ? ' · ' + ch.name : '')));
      table(c, head, lst.map(function (x) { var a = x[2], b = x[x.length - 1], g = fcG(a, b);
        return { cells: [x[0], names[x[0]] || '', chn[x[1]] || '', a == null ? '–' : fmt(a), b == null ? '–' : fmt(b), g == null ? '–' : sg1(g)].concat(hs6 ? [] : [natH[x[0]] ? fmt(b / natH[x[0]] * 100, 1) : '–']) }; }), { text: 3, page: 15 });
    } else c.appendChild(el('p', 'note', M.expSrc === 'hs4' ? '이 범위의 수출 품목이 없습니다.' : '품목(HS 4단위) 자료를 받는 중입니다. 다음 갱신 때 표가 나옵니다.'));
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, '식품가치사슬_' + sname + '_수출품목_HS' + (hs6 ? 6 : 4), [head[0], '품목', '사슬'].concat(ys.map(function (y) { return y + '년(천 달러)'; })), function () { return lst.map(function (x) { return [x[0], names[x[0]] || '', chn[x[1]] || ''].concat(x.slice(2)); }); });
    src(foot, '자료: 관세청 「시도별 품목별 수출입실적」(' + EYa[0] + '~' + EYa[yl] + '년). 수출 지역은 제조 사업장(또는 화주) 소재지 기준이라 항만·공항이 있는 곳과 다를 수 있습니다. HS 6단위는 경북·대구만 ' + (o.hs6 ? o.hs6.y.join('·') : '') + '년을 받았습니다. 품목 이름은 관세청 품목명을 줄여 적었습니다.');
  }
  function fcSgg(grid) {
    var M = FC.meta, s = fc.sid, sname = BY[s].name;
    if (s === '29') return;
    var MS = [['cattle', '한육우', '마리', '가축동향조사 ' + String(M.rawY.cattle || '').replace(/^(\d{4})(\d{2})$/, '$1년 $2월')], ['dairycow', '젖소', '마리', '가축동향조사'], ['rice', '논벼 생산량', '톤', '농작물생산조사 ' + (M.rawY.rice || '') + '년'],
      ['farm', '농가', '가구', '농림어업조사'], ['seaproc', '수산가공품 생산액', '백만원', '수산물가공업 통계 ' + (M.seaY || '') + '년'], ['fe', '식료품 제조업 종사자', '명', '광업·제조업조사 ' + (M.sggY || '') + '년(10명 이상)'],
      ['fs', '식료품 제조업 출하액', '백만원', '광업·제조업조사 ' + (M.sggY || '') + '년'], ['be', '음료 제조업 종사자', '명', '광업·제조업조사 ' + (M.sggY || '') + '년'], ['nps', '식품 제조 법인 가입자', '명', '국민연금 ' + (M.npsYm || '')]];
    var m = MS.filter(function (x) { return x[0] === fc.sm; })[0] || MS[0];
    (function () { // 데이터 고르기: 이 시도 시군구를 원물·가공 지표 하나로 줄 세우기(지도와 같은 값)
      var gl = function () { return Object.keys(FC.sgg).filter(function (id) { return BY[id] && BY[id].parent === s; }).map(function (id) { return { k: id }; }); }, gn = function (x) { return BY[x.k].name; };
      XV = XS({ unitWord: '시군구', n: 0, m: m[0], ms: MS.map(function (x) { var won = x[2] === '백만원', at = (String(x[3]).match(/\d{4}년( \d{2}월)?/) || ['최근'])[0];
        return XM(x[0], x[1] + '(' + (won ? '억 원' : x[2]) + ')', won ? 'flow' : 'stock', won ? '억 원' : x[2], 0, x[3] + (won ? '. 백만 원을 억 원으로 나눠 적음' : ''), at, XR(gl, function (o) { var d = FC.sgg[o.k]; return d && d[x[0]] != null ? d[x[0]] / (won ? 100 : 1) : null; }, gn), { short: x[1] }); }) });
    })();
    var c = card(grid, 'fc-sgg', '시군구 지도: ' + sname + ' ' + m[1], '원물(가축·논벼·농가·수산가공)과 가공(식료품·음료 제조업)을 시군구별로 · ' + m[3], true);
    var ctl = el('div', 'rx-mapctl'); c.appendChild(ctl);
    var ms = el('select'); ms.setAttribute('aria-label', '시군구 지도 지표');
    MS.forEach(function (x) { ms.appendChild(new Option(x[1], x[0])); }); ms.value = m[0];
    ms.addEventListener('change', function () { fc.sm = ms.value; fcRe('fc-sgg'); });
    var lab = el('label', 'rx-sel'); lab.appendChild(el('span', null, '지표')); lab.appendChild(ms); ctl.appendChild(lab);
    var two = el('div', 'tm-two'); c.appendChild(two);
    var mb = el('div', 'map-box tm-map'); two.appendChild(mb);
    var bb = el('div', 'tm-bars'); two.appendChild(bb);
    var leg = el('div', 'legend map-legend'); c.appendChild(leg);
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    function val(id) { var d = FC.sgg[id]; return d && d[m[0]] != null ? d[m[0]] : null; }
    function vtxt(v) { return v == null ? '–' : m[2] === '백만원' ? fcWon(v) : fmt(v) + m[2]; }
    get('map/' + s + '.json').then(function (geo) {
      var its = geo.items.filter(function (it) { return BY[it.id]; });
      var vs = its.map(function (it) { return val(it.id); }).filter(function (x) { return x > 0; }).sort(function (a, b) { return a - b; });
      var qs = [0.2, 0.4, 0.6, 0.8].map(function (q) { return vs.length ? vs[Math.min(vs.length - 1, Math.floor(q * vs.length))] : 0; });
      var tot = vs.reduce(function (t, x) { return t + x; }, 0);
      ['하위 20%', '', '', '', '상위 20%'].forEach(function (t, i) { var s2 = el('span'); s2.appendChild(el('i', 'ch-s' + (i + 1))); if (t) s2.appendChild(document.createTextNode(t)); leg.appendChild(s2); });
      var na = el('span'); na.appendChild(el('i', 'ch-na')); na.appendChild(document.createTextNode('없음·비공개')); leg.appendChild(na);
      drawMap(mb, { w: geo.w, h: geo.h, inset: geo.inset, items: its.map(function (it) {
        var v = val(it.id);
        return { id: it.id, d: it.d, x: it.x, y: it.y, label: BY[it.id].name, cls: 'ch-' + (v > 0 ? 's' + (binOf(v, qs) + 1) : 'na'), aria: fullName(BY[it.id]) + ' ' + m[1] + ' ' + vtxt(v),
          tip: function () { var d = FC.sgg[it.id] || {}; return { title: fullName(BY[it.id]), rows: [[m[1], vtxt(v)], [sname + ' 대비', v && tot ? fmt(v / tot * 100, 1) + '%' : '–']].concat(m[0] !== 'cattle' && d.cattle ? [['한육우', fmt(d.cattle) + '마리']] : [], m[0] !== 'fe' && d.fe ? [['식료품 제조업 종사자', fmt(d.fe) + '명']] : []) }; },
          onClick: function () { location.hash = '#analysis/' + it.id; } };
      }) });
      var rows = its.map(function (it) { return { id: it.id, v: val(it.id) }; }).filter(function (r) { return r.v > 0; }).sort(function (a, b) { return b.v - a.v; });
      var mxv = rows.length ? rows[0].v : 1;
      listMore(bb, rows, 12, function (k) { return m[1] + ' 상위 ' + k + '곳(' + m[2] + ')'; }, function (lb, r) {
        var row = el('div', 'cmp-bar'); row.appendChild(el('span', 'cmp-n', BY[r.id].name));
        var tr = el('span', 'cmp-track'), fl = el('span', 'cmp-fill tm-fill'); fl.style.width = (r.v / mxv * 100) + '%'; tr.appendChild(fl); row.appendChild(tr);
        row.appendChild(el('span', 'cmp-v', m[2] === '백만원' ? fmt(r.v / 100) + '억' : fmt(r.v))); lb.appendChild(row);
      });
      if (!rows.length) bb.appendChild(el('p', 'note', '이 시도에는 이 지표 값이 없습니다.'));
      if (rows.length < 2) readBox(c, [rows.length ? sname + ' ' + m[1] + ' 값이 있는 시군구는 ' + BY[rows[0].id].name + '(' + (m[2] === '백만원' ? fmt(rows[0].v / 100) + '억 원' : fmt(rows[0].v) + m[2]) + ') 한 곳뿐입니다'
        : sname + '에는 시군구별 ' + m[1] + ' 값이 없습니다(공표하지 않았거나 없음)'], { before: leg.nextSibling }); // 값이 없거나 한 곳뿐이어도 해설을 붙인다
      if (rows.length >= 2 && tot) (function () {
        var vt = function (x) { return m[2] === '백만원' ? fmt(x / 100) + '억 원' : fmt(x) + m[2]; }, t3 = rows.slice(0, 3);
        readBox(c, [sname + ' ' + m[1] + ' 상위 시군구는 ' + t3.map(function (r) { return BY[r.id].name + '(' + vt(r.v) + ', ' + fmt(r.v / tot * 100, 1) + '%)'; }).join(', '),
          '값이 있는 시군구 ' + rows.length + '곳 가운데 상위 3곳이 ' + fmt(t3.reduce(function (t, r) { return t + r.v; }, 0) / tot * 100, 1) + '%를 차지'], { before: leg.nextSibling });
      })();
      csvButton(foot, '식품가치사슬_' + sname + '_시군구', ['시군구코드', '시군구'].concat(MS.map(function (x) { return x[1] + '(' + x[2] + ')'; })), function () { return its.map(function (it) { var d = FC.sgg[it.id] || {}; return [it.id, fullName(BY[it.id])].concat(MS.map(function (x) { return d[x[0]] == null ? '' : d[x[0]]; })); }); });
      src(foot, '자료: 국가데이터처 「가축동향조사」·「농작물생산조사」·「농림어업조사」·「광업·제조업조사」(시군구는 중분류까지 공표, 10명 이상), 해양수산부 「수산물가공업 통계」, 국민연금공단 「국민연금 가입 사업장 내역」(식품 제조업 법인, 가입자 10명 이상). 군 단위 코드가 다른 표는 이름으로 맞췄고, 비공개 값은 ‘없음·비공개’로 칠했습니다. 시군구를 누르면 그 지역 분석으로 갑니다.');
    }).catch(function () { mb.textContent = '지도를 불러오지 못했습니다.'; });
  }
  function fcRe(keepId) {
    var y = window.scrollY, k0 = keepId && document.getElementById(keepId), top0 = k0 ? k0.getBoundingClientRect().top : null;
    renderFoodChain([fc.sid, fc.ch]);
    var tries = 0; (function hold() {
      var k1 = keepId && document.getElementById(keepId);
      if (k1 && top0 != null) window.scrollTo(0, window.scrollY + k1.getBoundingClientRect().top - top0); else window.scrollTo(0, y);
      if (++tries < 6) requestAnimationFrame(hold);
    })();
  }

  /* ───── 인구·지역소멸: 지방소멸위험지수·인구감소지역·인구·산업 복합위기 ───── */
  var PP = null, PDES = null, pp = { mm: 'grade', scope: '00', sel: null, ax: 'mfgG', sort: 'idx', fk: 'decline', per: 'p0' };
  var PGR = [['소멸고위험', '0.2 미만', 'p3'], ['소멸위험 진입', '0.2~0.5', 'p2'], ['주의', '0.5~1.0', 'p1'], ['보통', '1.0~1.5', 'n1'], ['소멸위험 매우 낮음', '1.5 이상', 'n3']];
  var PM = {
    grade: { t: '지방소멸위험 등급', d: '20~39세 여성 인구 ÷ 65세 이상 인구(2025년 12월 주민등록)', v: function (o) { return o.grade; } },
    des: { t: '인구감소지역 지정', d: '행정안전부 2026년 10월 재지정', v: function (o) { return o.des || null; } },
    g5: { t: '인구 5년 증감률', d: '주민등록인구, 2020→2025년 말(%)', v: function (o) { return o.g5; }, bins: [-8, -4, -1, 1, 4, 8], u: '%', sg: true },
    old: { t: '고령인구 비율', d: '65세 이상 인구 비율(2025년 12월, %)', v: function (o) { return o.old; }, seq: true, u: '%', rev: true },
    tfr: { t: '합계출산율', d: '여성 1명이 평생 낳을 것으로 예상되는 자녀 수(2025년)', v: function (o) { return o.tfr; }, seq: true, d2: 2 },
    youth: { t: '청년 순이동률', d: '19~39세 전입 − 전출 ÷ 청년 인구(2025년, %)', v: function (o) { return o.youth; }, bins: [-3, -1.5, -0.5, 0.5, 1.5, 3], u: '%', sg: true },
    mfgG: { t: '제조업 종사자 증감률', d: '등록기반 제조업 종사자, 2020→2024년(%)', v: function (o) { return o.mfgG; }, bins: [-15, -7, -2, 2, 7, 15], u: '%', sg: true },
    vacant: { t: '빈집 비율', d: '미거주주택 ÷ 전체 주택(2025년, %)', v: function (o) { return o.vacant; }, seq: true, u: '%', rev: true }
  };
  function pLoad() {
    if (PP) return Promise.resolve(PP);
    return Promise.all([get('../pop/pop.json'), get('designations.json')]).then(function (a) { PP = a[0]; PDES = a[1]; return PP; });
  }
  function pv(x, d, u) { return x == null ? '–' : fmt(x, d == null ? 1 : d) + (u || ''); }
  function psg(x, d) { return x == null ? '–' : Math.abs(x) < 0.05 ? '0.0' : signed(x, d == null ? 1 : d); }
  function pDes(o) { return !o.des ? '–' : o.des.charAt(0) === '감' ? (o.des.length > 2 ? '인구감소(활력+)' : '인구감소지역') : (o.des.length > 2 ? '관심(활력+)' : '인구감소관심지역'); }
  function pGrade(o) { return o.grade ? PGR[o.grade - 1][0] : '–'; }
  function pSet(id) { pp.sel = id; try { history.replaceState(null, '', '#analysis/pop/' + id); } catch (e) { /* 무시 */ } }
  function renderPop(parts) {
    st.page = 'pop';
    if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: 'pop', level: -1 });
    body.appendChild(el('p', 'note', '불러오는 중…'));
    pLoad().then(function () {
      var R = PP.r;
      if (parts[0] && R[parts[0]] && parts[0].length === 5) pp.sel = parts[0];
      if (!parts[0] && Q && !pp.init) { var gp = Q.reg.get(); if (gp && BY[gp] && BY[gp].level === 1 && gp !== '29') { pp.scope = gp; if (!pp.sel && gp === '37') pp.sel = '37520'; if (!pp.sel || BY[pp.sel].parent !== gp) { var k0 = kidsOfRegion(gp).filter(function (k) { return R[k.id]; })[0]; if (k0) pp.sel = k0.id; } } } // 메뉴에서 들어오면 마지막으로 고른 시도
      pp.init = true;
      if (!pp.sel) pp.sel = '37520';
      body.textContent = '';
      var head = el('div', 'rx-title');
      head.appendChild(el('p', 'crumb', '지역산업 분석 › 인구·지역소멸'));
      head.appendChild(el('h3', null, '인구·지역소멸 분석'));
      head.appendChild(el('p', 'rx-meta', '전국 228개 시군구의 지방소멸위험지수, 인구감소지역 지정, 인구·이동·출생·고령·빈집·고용 지표와 산업 감소를 한 화면에서 봅니다. 인구가 줄면서 제조업 일자리도 줄어드는 곳을 ‘인구·산업 복합위기’로 따로 짚습니다.'));
      body.appendChild(head);
      topBar(body, 'pop', { depth: '공표 깊이: 시군구까지(지방소멸위험지수·인구감소지역 지정 등)', sOk: function (id) { return !!R[id]; }, sd: pp.scope, s: pp.sel, skip: ['29'],
        onSd: function (v) { pp.scope = v; if (v !== '00' && BY[pp.sel] && BY[pp.sel].parent !== v) { var k1 = kidsOfRegion(v).filter(function (k) { return R[k.id]; })[0]; if (k1) pSet(k1.id); } if (Q && v !== '00') Q.reg.set(v); popRe(); },
        onS: function (v) { if (v && R[v]) { pSet(v); pp.scope = BY[v].parent; if (Q) Q.reg.set(BY[v].parent); } popRe(); },
        apply: function () { popRe(); }, describe: function () { return Q.lab(pp.scope === '00' ? '전국 시군구' : BY[pp.scope].name, fullName(BY[pp.sel]) + ' 상세'); } });
      var ids = Object.keys(R).filter(function (k) { return k.length === 5 && BY[k]; });
      var n02 = ids.filter(function (k) { return R[k].grade && R[k].grade <= 2; }).length, n1 = ids.filter(function (k) { return R[k].grade === 1; }).length;
      var nd = PDES.pop.list.filter(function (x) { return x.kind === '감소'; }).length, nw = PDES.pop.list.length - nd;
      var both = ids.filter(function (k) { return R[k].g5 != null && R[k].g5 < 0 && R[k].mfgG != null && R[k].mfgG < 0; }).length;
      var N = R['00'];
      var stats = el('div', 'stats rx-stats tm-stats'); body.appendChild(stats);
      [['소멸위험 시군구', fmt(n02), '곳', '전체 ' + ids.length + '곳 중 · 고위험 ' + n1 + '곳(2025년 12월)'],
       ['인구감소지역', fmt(nd), '곳', '관심지역 ' + nw + '곳 · 2026년 10월 재지정'],
       ['인구·산업 복합위기', fmt(both), '곳', '인구 5년 감소 + 제조업 종사자 감소'],
       ['전국 합계출산율', pv(N.tfr, 3), '명', '2025년 · 인구 5년 ' + psg(N.g5) + '%']].forEach(function (t) {
        var s2 = el('div', 'stat'); s2.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s2.appendChild(vv); s2.appendChild(el('div', 'd', t[3])); stats.appendChild(s2);
      });
      var grid = el('div', 'charts'); body.appendChild(grid);
      popMapCard(grid, R, ids);
      popQuadCard(grid, R, ids);
      popDetail(grid, R);
      popDesCard(grid);
      popTable(grid, R, ids);
      var scN = pp.scope === '00' ? '전국 시군구' : BY[pp.scope].name + ' 시군구', selN = fullName(BY[pp.sel]);
      qlabel($('#pp-map'), 'pop', Q ? Q.lab(scN, PM[pp.mm].t, selN + ' 강조') : '');
      qlabel($('#pp-quad'), 'pop', Q ? Q.lab('전국 시군구', selN + ' 강조') : '');
      qlabel($('#pp-detail'), 'pop', (function () { var ys = (PP.meta.years || []).map(String), w = yWin(ys, pp.per); return ys.length ? Q.lab(selN, ys[w[0]] + (w[1] > w[0] ? '~' + ys[w[1]] : '') + '년') : selN; })());
      qlabel($('#pp-des'), 'pop', '전국 지정 목록');
      qlabel($('#pp-table'), 'pop', Q ? Q.lab('전국 228개 시군구', selN + ' 강조') : '');
      document.title = '인구·지역소멸 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
    }).catch(function (e) { body.textContent = ''; body.appendChild(el('p', 'note', '인구 자료를 불러오지 못했습니다. (' + e.message + ')')); });
  }
  function popCls(m, o, qs) {
    var x = m.v(o);
    if (x == null) return 'na';
    if (m === PM.grade) return PGR[x - 1][2];
    if (m === PM.des) return x.charAt(0) === '감' ? (x.length > 2 ? 'p1' : 'p3') : (x.length > 2 ? 'n1' : 'p2');
    if (m.bins) return DIV_CLS[binOf(x, m.bins)];
    return 's' + (binOf(x, qs) + 1);
  }
  function popMapCard(grid, R, ids) {
    var m = PM[pp.mm];
    (function () { // 데이터 고르기: 228개 시군구를 지표 하나로 줄 세우기(지도와 같은 값)
      var pl = function () { return ids.map(function (k) { return { k: k }; }); }, pn = function (o) { return xShort(o.k); }, psrc = PP.meta.src.pop + (PP.meta.src.kosis_idx ? ', ' + PP.meta.src.kosis_idx : '');
      var pmk = function (k, nm, type, u, d, at, f) { return XM(k, nm, type, u, d, psrc, at, XR(pl, function (o) { return f(R[o.k]); }, pn), { sum: false }); };
      XV = XS({ unitWord: '시군구', n: 20, focus: pp.sel || '', m: pp.mm === 'grade' || pp.mm === 'des' ? 'idx' : pp.mm, ms: [pmk('idx', '지방소멸위험지수(20~39세 여성 ÷ 65세 이상)', 'pt', '', 2, '2025년 12월', function (o) { return o.idx; }),
        pmk('g5', '인구 5년 증감률(%)', 'rate', '%', 1, '2020→2025년', function (o) { return o.g5; }), pmk('old', '고령인구 비율(%)', 'rate', '%', 1, '2025년 12월', function (o) { return o.old; }),
        pmk('tfr', '합계출산율(명)', 'pt', '', 2, '2025년', function (o) { return o.tfr; }), pmk('youth', '청년 순이동률(%)', 'rate', '%', 1, '2025년', function (o) { return o.youth; }),
        pmk('mfgG', '제조업 종사자 증감률(%)', 'rate', '%', 1, '2020→2024년', function (o) { return o.mfgG; }), pmk('vacant', '빈집 비율(%)', 'rate', '%', 1, '2025년', function (o) { return o.vacant; })] });
    })();
    var c = card(grid, 'pp-map', '전국 시군구 지도: ' + m.t, m.d + ' · 시군구를 누르면 아래 상세와 표가 그 지역으로 바뀝니다', true);
    var ctl = el('div', 'rx-mapctl'); c.appendChild(ctl);
    var ss = el('select'); ss.setAttribute('aria-label', '지도 범위');
    ss.appendChild(new Option('전국 시군구', '00'));
    IDX.regions.filter(function (r) { return r.level === 1 && !isGroup(r) && r.id !== '29'; }).forEach(function (r) { ss.appendChild(new Option(r.name, r.id)); });
    ss.value = pp.scope; ss.addEventListener('change', function () { pp.scope = ss.value; popRe('pp-map'); });
    var lab = el('label', 'rx-sel short'); lab.appendChild(el('span', null, '범위')); lab.appendChild(ss); ctl.appendChild(lab);
    var ms = el('select'); ms.setAttribute('aria-label', '지도 색 기준');
    Object.keys(PM).forEach(function (k) { ms.appendChild(new Option(PM[k].t, k)); }); ms.value = pp.mm;
    ms.addEventListener('change', function () { pp.mm = ms.value; popRe('pp-map'); });
    var lab2 = el('label', 'rx-sel'); lab2.appendChild(el('span', null, '지표')); lab2.appendChild(ms); ctl.appendChild(lab2);
    var two = el('div', 'tm-two'); c.appendChild(two);
    var mb = el('div', 'map-box tm-map'); two.appendChild(mb);
    var bb = el('div', 'tm-bars'); two.appendChild(bb);
    var leg = el('div', 'legend map-legend'); c.appendChild(leg);
    var inScope = function (id) { return pp.scope === '00' || (BY[id] && BY[id].parent === pp.scope); };
    var sc = ids.filter(inScope);
    var vals = sc.map(function (k) { return m.v(R[k]); }).filter(function (x) { return x != null; }).sort(function (a, b) { return a - b; });
    var qs = [0.2, 0.4, 0.6, 0.8].map(function (q) { return vals.length ? vals[Math.min(vals.length - 1, Math.floor(q * vals.length))] : 0; });
    if (m === PM.grade) PGR.forEach(function (g) { var s2 = el('span'); s2.appendChild(el('i', 'ch-' + g[2])); s2.appendChild(document.createTextNode(g[0] + ' ' + g[1])); leg.appendChild(s2); });
    else if (m === PM.des) [['p3', '인구감소지역'], ['p1', '인구감소(활력+)'], ['p2', '관심지역'], ['n1', '관심(활력+)']].forEach(function (g) { var s2 = el('span'); s2.appendChild(el('i', 'ch-' + g[0])); s2.appendChild(document.createTextNode(g[1])); leg.appendChild(s2); });
    else if (m.bins) { var b = m.bins, lb = [b[0] + ' 미만'].concat(b.slice(0, -1).map(function (x, i) { return x + '~' + b[i + 1]; }), [b[b.length - 1] + ' 이상']); lb.forEach(function (t, i) { var s2 = el('span'); s2.appendChild(el('i', 'ch-' + DIV_CLS[i])); s2.appendChild(document.createTextNode(t + (i === 0 ? m.u : ''))); leg.appendChild(s2); }); }
    else ['하위 20%', '', '', '', '상위 20%'].forEach(function (t, i) { var s2 = el('span'); s2.appendChild(el('i', 'ch-s' + (i + 1))); if (t) s2.appendChild(document.createTextNode(t)); leg.appendChild(s2); });
    var na = el('span'); na.appendChild(el('i', 'ch-na')); na.appendChild(document.createTextNode(m === PM.des ? '지정 없음' : '자료 없음')); leg.appendChild(na);
    var ring = el('span'); ring.appendChild(el('i', 'pp-ring')); ring.appendChild(document.createTextNode('산업·고용위기 선제대응지역')); leg.appendChild(ring);
    function tipRows(o) {
      var t = [['인구(2025년 말)', pv(o.pop[o.pop.length - 1], 0, '명')], ['5년 증감', psg(o.g5) + '%'], ['소멸위험지수', pv(o.idx, 2) + ' · ' + pGrade(o)], ['지정', pDes(o)]];
      if (m !== PM.grade && m !== PM.des && m !== PM.g5) t.push([m.t, m.v(o) == null ? '–' : (m.sg ? psg(m.v(o)) : pv(m.v(o), m.d2 == null ? 1 : m.d2)) + (m.u || '')]);
      if (o.crisis) t.push(['위기지역', o.crisis.map(function (x) { return x[1]; }).join(', ')]);
      return t;
    }
    get(pp.scope === '00' ? 'map/kr-sgg.json' : 'map/' + pp.scope + '.json').then(function (geo) {
      var crisisD = geo.items.filter(function (it) { return R[it.id] && R[it.id].crisis && inScope(it.id); }).map(function (it) { return it.d; });
      drawMap(mb, { w: geo.w, h: geo.h, inset: geo.inset, overlay: crisisD, items: geo.items.filter(function (it) { return BY[it.id] && R[it.id] && inScope(it.id); }).map(function (it) {
        var o = R[it.id], mine = it.id === pp.sel;
        return { id: it.id, d: it.d, x: it.x, y: it.y, label: BY[it.id].name, nolabel: pp.scope === '00' && !mine && rows.length > 0 && rows.indexOf(it.id) < 0, cls: 'ch-' + popCls(m, o, qs), current: mine, aria: fullName(BY[it.id]) + ' 상세 보기',
          tip: function () { return { title: fullName(BY[it.id]), rows: tipRows(o) }; }, onClick: function () { pSet(it.id); popRe('pp-detail'); } };
      }) });
      mb.classList.add('pp-crisis');
    }).catch(function () { mb.textContent = '지도를 불러오지 못했습니다.'; });
    // 순위(나쁜 쪽부터)
    var key = function (k) { return m === PM.grade ? R[k].idx : m === PM.des ? null : m.v(R[k]); };
    var desc = m.rev; // 고령·빈집은 높을수록 나쁨
    var rows = sc.filter(function (k) { return key(k) != null; }).sort(function (a, b) { return desc ? key(b) - key(a) : key(a) - key(b); });
    (function () { // 그래프 읽기
      var L = [], scopeNm = pp.scope === '00' ? '전국' : BY[pp.scope].name, nm = function (k) { return pp.scope === '00' ? BY[BY[k].parent].short + ' ' + BY[k].name : BY[k].name; };
      var fv = function (x) { return m === PM.grade ? fmt(x, 2) : m.sg ? psg(x) + (m.u || '') : pv(x, m.d2 == null ? 1 : m.d2, m.u || ''); };
      var me = pp.sel && R[pp.sel] && inScope(pp.sel) ? pp.sel : null;
      if (m === PM.des) {
        var a1 = 0, a2 = 0; sc.forEach(function (k) { var d = R[k].des; if (!d) return; if (d.charAt(0) === '감') a1++; else a2++; });
        L.push(scopeNm + ' 시군구 ' + sc.length + '곳 가운데 인구감소지역 **' + a1 + '곳**, 인구감소관심지역 ' + a2 + '곳(행정안전부 지정)');
        if (me) L.push(fullName(BY[me]) + ': ' + (R[me].des ? pDes(R[me]) : '지정 없음'));
      } else if (rows.length >= 3) {
        if (m === PM.grade) {
          var cnt = [0, 0, 0, 0, 0]; sc.forEach(function (k) { var g = R[k].grade; if (g) cnt[g - 1]++; });
          L.push(scopeNm + ' 시군구 ' + sc.length + '곳: ' + PGR.map(function (g, i) { return g[0] + ' ' + cnt[i] + '곳'; }).join(', '));
          L.push('소멸위험지수가 가장 낮은 곳은 ' + rows.slice(0, 3).map(function (k) { return nm(k) + '(' + fv(key(k)) + ')'; }).join(', '));
        } else {
          L.push(m.t + (desc ? '이 높은' : '이 낮은').replace(/^이/, J(m.t, '이', '가').slice(m.t.length)) + ' 곳은 ' + rows.slice(0, 3).map(function (k) { return nm(k) + '(' + fv(key(k)) + ')'; }).join(', '));
          L.push('반대로 ' + (desc ? '낮은' : '높은') + ' 곳은 ' + rows.slice(-3).reverse().map(function (k) { return nm(k) + '(' + fv(key(k)) + ')'; }).join(', '));
          var vs = rows.map(key).slice().sort(function (a, b) { return a - b; }), med = vs.length % 2 ? vs[(vs.length - 1) / 2] : (vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2;
          var neg = m.sg ? rows.filter(function (k) { return key(k) < 0; }).length : null;
          L.push(scopeNm + ' ' + rows.length + '곳의 가운데값(중앙값)은 ' + fv(med) + (neg != null ? ', 마이너스인 곳이 ' + neg + '곳(' + fmt(neg / rows.length * 100, 0) + '%)' : ''));
        }
        if (me && key(me) != null) { var k2 = rows.indexOf(me) + 1; L.push(J(fullName(BY[me]), '은', '는') + ' **' + fv(key(me)) + '**로 ' + scopeNm + ' ' + rows.length + '곳 가운데 ' + (m === PM.grade ? '낮은' : desc ? '높은' : '낮은') + ' 쪽에서 ' + k2 + '번째' + (m === PM.grade ? '(' + pGrade(R[me]) + ')' : '')); }
      }
      readBox(c, L);
    })();
    if (m === PM.des) {
      bb.appendChild(el('p', 'cmp-t', (pp.scope === '00' ? '전국' : BY[pp.scope].name) + ' 지정 현황'));
      var cnt = {}; sc.forEach(function (k) { var d = R[k].des; if (d) cnt[d] = (cnt[d] || 0) + 1; });
      var ul = el('ul', 'pp-cnt'); [['감소', '인구감소지역'], ['감소+', '인구감소(활력+)'], ['관심', '인구감소관심지역'], ['관심+', '관심(활력+)']].forEach(function (x) { var li = el('li'); li.appendChild(el('b', null, fmt(cnt[x[0]] || 0) + '곳')); li.appendChild(document.createTextNode(' ' + x[1])); ul.appendChild(li); });
      bb.appendChild(ul);
      return;
    }
    var mx = Math.max.apply(null, rows.map(function (k) { return Math.abs(key(k)); })) || 1;
    listMore(bb, rows, 15, function (n) { return (m === PM.grade ? '소멸위험지수 낮은 순' : desc ? '높은 순' : '낮은 순') + ' ' + n + '곳'; }, function (lb2, k) {
      var x = key(k), row = el('button', 'cmp-bar go' + (k === pp.sel ? ' on' : '')); row.type = 'button';
      row.addEventListener('click', function () { pSet(k); popRe('pp-detail'); });
      row.appendChild(el('span', 'cmp-n', pp.scope === '00' ? BY[k].name + '(' + BY[BY[k].parent].short + ')' : BY[k].name));
      var tr = el('span', 'cmp-track'), fl = el('span', 'cmp-fill pp-fill' + (k === pp.sel ? ' cur' : '')); fl.style.width = (Math.abs(x) / mx * 100) + '%'; fl.style.background = 'var(--ch-' + popCls(m, R[k], qs) + ')'; if (x < 0) fl.classList.add('neg'); tr.appendChild(fl); row.appendChild(tr);
      row.appendChild(el('span', 'cmp-v', m === PM.grade ? fmt(x, 2) : m.sg ? psg(x) : fmt(x, m.d2 == null ? 1 : m.d2)));
      lb2.appendChild(row);
    });
  }
  function popQuadCard(grid, R, ids) {
    (function () { // 데이터 고르기: 두 축 값을 따로 줄 세우기
      var ql = function () { return ids.map(function (k) { return { k: k }; }); }, qn = function (o) { return xShort(o.k); }, qsrc = PP.meta.src.pop + ', 국가데이터처 「지역통계 지표」 종사자수(등록기반)';
      XV = XS({ unitWord: '시군구', n: 20, focus: pp.sel || '', m: 'g5', ms: [XM('g5', '인구 5년 증감률(%)', 'rate', '%', 1, qsrc, '2020→2025년', XR(ql, function (o) { return R[o.k].g5; }, qn), { sum: false }),
        XM('mfgG', '제조업 종사자 증감률(%)', 'rate', '%', 1, qsrc, '2020→2024년', XR(ql, function (o) { return R[o.k].mfgG; }, qn), { sum: false }),
        XM('jobsG', '전체 종사자 증감률(%)', 'rate', '%', 1, qsrc, '2020→2024년', XR(ql, function (o) { return R[o.k].jobsG; }, qn), { sum: false })] });
    })();
    var c = card(grid, 'pp-quad', '인구·산업 복합위기', '가로는 인구 5년 증감률(2020→2025년), 세로는 ' + (pp.ax === 'mfgG' ? '제조업' : '전체') + ' 종사자 증감률(2020→2024년, 등록기반) · 왼쪽 아래가 인구와 일자리가 함께 줄어드는 곳입니다', true);
    var ctl = el('div', 'rx-mapctl'); c.appendChild(ctl);
    seg(ctl, [['mfgG', '제조업 종사자'], ['jobsG', '전체 종사자']], pp.ax, function (k) { pp.ax = k; popRe('pp-quad'); }, '세로축');
    var pts = ids.map(function (k) { var o = R[k]; return { id: k, x: o.g5, y: o[pp.ax], p: o.pop[o.pop.length - 1], o: o }; }).filter(function (q) { return q.x != null && q.y != null && q.p; });
    var box = el('div', 'chart pp-scatter'); c.appendChild(box);
    function draw() {
      V.fresh(box);
      var W = box.clientWidth; if (!W) return;
      var H = Math.max(340, Math.min(520, Math.round(W * 0.6))), L = 52, Rr = 14, Tp = 16, B = 44;
      var xs = pts.map(function (q) { return q.x; }), ys = pts.map(function (q) { return q.y; });
      function rng(a, lo, hi) { var mn = Math.max(lo, Math.min.apply(null, a)), mxv = Math.min(hi, Math.max.apply(null, a)); var t = V.niceTicks(Math.max(Math.abs(mn), Math.abs(mxv)), 3); var top = t[t.length - 1]; return [mn < 0 ? -Math.ceil(-mn / (t[1] - t[0])) * (t[1] - t[0]) : 0, Math.ceil(mxv / (t[1] - t[0])) * (t[1] - t[0]), t[1] - t[0], top]; }
      var rx = rng(xs, -25, 30), ry = rng(ys, -45, 60);
      function X(v) { v = Math.max(rx[0], Math.min(rx[1], v)); return L + (v - rx[0]) / (rx[1] - rx[0]) * (W - L - Rr); }
      function Y(v) { v = Math.max(ry[0], Math.min(ry[1], v)); return Tp + (ry[1] - v) / (ry[1] - ry[0]) * (H - Tp - B); }
      var svg = V.S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': '인구 증감률과 종사자 증감률 산점도' });
      V.S('rect', { x: L, y: Y(0), width: X(0) - L, height: H - B - Y(0), 'class': 'pp-zone' }, svg);
      for (var t = rx[0]; t <= rx[1] + 1e-9; t += rx[2]) { V.S('line', { x1: X(t), x2: X(t), y1: Tp, y2: H - B, 'class': 'grid' }, svg); V.T(svg, X(t), H - B + 16, psg(t, 0), '', 'middle'); }
      for (var u = ry[0]; u <= ry[1] + 1e-9; u += ry[2]) { V.S('line', { x1: L, x2: W - Rr, y1: Y(u), y2: Y(u), 'class': 'grid' }, svg); V.T(svg, L - 6, Y(u) + 4, psg(u, 0), '', 'end'); }
      V.S('line', { x1: X(0), x2: X(0), y1: Tp, y2: H - B, 'class': 'ref' }, svg);
      V.S('line', { x1: L, x2: W - Rr, y1: Y(0), y2: Y(0), 'class': 'ref' }, svg);
      V.T(svg, (L + W - Rr) / 2, H - 6, '인구 5년 증감률(%)', '', 'middle');
      var yl = V.T(svg, 12, (Tp + H - B) / 2, (pp.ax === 'mfgG' ? '제조업' : '전체') + ' 종사자 증감률(%)', '', 'middle'); yl.setAttribute('transform', 'rotate(-90 12 ' + ((Tp + H - B) / 2) + ')');
      V.T(svg, L + 6, H - B - 8, '복합위기', 'quad');
      V.T(svg, L + 6, Tp + 14, '인구 감소·일자리 증가', 'quad');
      V.T(svg, W - Rr - 4, H - B - 8, '인구 증가·일자리 감소', 'quad', 'end');
      V.T(svg, W - Rr - 4, Tp + 14, '성장', 'quad', 'end');
      var pmax = Math.max.apply(null, pts.map(function (q) { return q.p; }));
      pts.sort(function (a, b) { return b.p - a.p; }).forEach(function (q) {
        var r = 2.5 + 13 * Math.sqrt(q.p / pmax), mine = q.id === pp.sel;
        var g = V.S('g', { 'class': 'pp-pt' + (mine ? ' cur' : ''), tabindex: 0, role: 'button', 'aria-label': fullName(BY[q.id]) }, svg);
        V.S('circle', { cx: X(q.x), cy: Y(q.y), r: r, 'class': 'pp-dot ch-' + (q.o.grade ? PGR[q.o.grade - 1][2] : 'na') + (q.o.crisis ? ' crisis' : '') }, g);
        if (mine) V.T(g, X(q.x) + r + 4, Y(q.y) + 4, BY[q.id].name, 'strong');
        V.bindTip(box, g, function () { return { title: fullName(BY[q.id]), rows: [['인구 5년 증감', psg(q.x) + '%'], [(pp.ax === 'mfgG' ? '제조업' : '전체') + ' 종사자 증감', psg(q.y) + '%'], ['소멸위험', pv(q.o.idx, 2) + ' · ' + pGrade(q.o)], ['지정', pDes(q.o)]].concat(q.o.crisis ? [['위기지역', q.o.crisis.map(function (x) { return x[1]; }).join(', ')]] : []) }; });
        g.addEventListener('click', function () { pSet(q.id); popRe('pp-detail'); });
        g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pSet(q.id); popRe('pp-detail'); } });
      });
      box.appendChild(svg);
    }
    box._draw = draw; requestAnimationFrame(function () { box._w = box.clientWidth; draw(); }); if (ro) ro.observe(box);
    var lg = el('div', 'legend'); PGR.forEach(function (g) { var s2 = el('span'); s2.appendChild(el('i', 'ch-' + g[2])); s2.appendChild(document.createTextNode(g[0])); lg.appendChild(s2); });
    var rr = el('span'); rr.appendChild(el('i', 'pp-ring')); rr.appendChild(document.createTextNode('위기 선제대응지역')); lg.appendChild(rr); lg.appendChild(el('span', 'tm-star', '원 크기 = 인구')); c.appendChild(lg);
    var worst = pts.filter(function (q) { return q.x < 0 && q.y < 0; }).sort(function (a, b) { return (a.x / 5 + a.y / 10) - (b.x / 5 + b.y / 10); });
    (function () {
      var Q = [0, 0, 0, 0], nmv = pp.ax === 'mfgG' ? '제조업' : '전체'; pts.forEach(function (q) { Q[(q.x >= 0 ? 1 : 0) + (q.y >= 0 ? 2 : 0)]++; });
      var L = ['시군구 ' + pts.length + '곳 가운데 인구와 ' + nmv + ' 종사자가 함께 줄어든 복합위기 지역은 **' + Q[0] + '곳**, 함께 늘어난 곳은 ' + Q[3] + '곳',
        '인구는 줄었지만 ' + nmv + ' 종사자가 늘어난 곳 ' + Q[2] + '곳, 인구는 늘었지만 ' + nmv + ' 종사자가 줄어든 곳 ' + Q[1] + '곳'];
      if (worst.length) L.push('감소 폭이 큰 곳은 ' + worst.slice(0, 3).map(function (q) { return fullName(BY[q.id]) + '(인구 ' + psg(q.x) + '%, 종사자 ' + psg(q.y) + '%)'; }).join(', '));
      var me = pts.filter(function (q) { return q.id === pp.sel; })[0];
      if (me) L.push(J(fullName(BY[me.id]), '은', '는') + ' 인구 ' + psg(me.x) + '%, ' + nmv + ' 종사자 ' + psg(me.y) + '%로 ' + (me.x < 0 && me.y < 0 ? '복합위기' : me.x < 0 ? '인구 감소·일자리 증가' : me.y < 0 ? '인구 증가·일자리 감소' : '성장') + ' 구역');
      readBox(c, L);
    })();
    c.appendChild(el('h5', 'tm-h5', '복합위기 시군구 ' + fmt(worst.length) + '곳(인구 감소 폭 ÷ 5 + 종사자 감소 폭 ÷ 10 이 큰 순)'));
    var head = ['시군구', '인구 5년 증감(%)', (pp.ax === 'mfgG' ? '제조업' : '전체') + ' 종사자 증감(%)', '소멸위험지수', '등급', '지정', '위기지역'];
    table(c, head, worst.map(function (q) { return { cells: [fullName(BY[q.id]), psg(q.x), psg(q.y), pv(q.o.idx, 2), pGrade(q.o), pDes(q.o), q.o.crisis ? q.o.crisis.map(function (x) { return x[1]; }).join(', ') : '–'], on: q.id === pp.sel, go: function () { pSet(q.id); popRe('pp-detail'); } }; }), { text: 1, page: 10 });
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, '인구산업_복합위기_' + (pp.ax === 'mfgG' ? '제조업' : '전체종사자'), ['시군구코드'].concat(head), function () { return worst.map(function (q) { return [q.id, fullName(BY[q.id]), +q.x.toFixed(3), +q.y.toFixed(3), q.o.idx == null ? '' : +q.o.idx.toFixed(4), pGrade(q.o), pDes(q.o), q.o.crisis ? q.o.crisis.map(function (x) { return x[1]; }).join('; ') : '']; }); });
    src(foot, '자료: ' + PP.meta.src.pop + ', 국가데이터처 「지역통계 지표」 제조업 종사자수·종사자수(등록기반, DT_1YL5802·DT_1YL15014). 광주·전남은 2026년 7월 통합특별시 출범 뒤 지역통계 지표표에 값이 없어 빠졌습니다. 원 테두리는 산업통상부 산업위기선제대응지역·고용노동부 고용위기 선제대응지역입니다.');
  }
  function popDetail(grid, R) {
    var id = pp.sel, o = R[id], r = BY[id], P = R[r.parent] || {}, N = R['00'], Y = PP.meta.years;
    if (Q) (function () { // 데이터 고르기: 주민등록인구·출생아·순이동·제조업 종사자를 다른 지역과 견주기(행정안전부·국가데이터처, 이 화면 자료)
      var YS0 = Y.map(String), w = yWin(YS0, pp.per), NY = PP.meta.netYears.map(String), MY = ['2020', '2021', '2022', '2023', '2024'];
      var ps = function (key, ys) { return function (code) { var q = R[code]; if (!q || !q[key]) return []; var t = [], v = []; ys.forEach(function (y, i) { var x = q[key][i]; if (x != null) { t.push(y); v.push(x); } }); return t.length ? [{ name: '', t: t, v: v }] : []; }; };
      var mk = function (k, name, short, type, key, ys, srcT, x) { var o = { k: k, name: name, short: short, type: type, rule: type === 'flow' ? 'sum' : 'end', unit: '명', d: 0, src: srcT, pc: 1e4, pcu: '명', pcd: 1, ser: ps(key, ys) }; if (x) for (var j in x) o[j] = x[j]; return o; };
      var sd = r.level === 2 ? r.parent : r.level === 1 ? r.id : null, regs = [['00', '전국']].concat(kidsOfRegion('00').map(function (x) { return [x.id, x.short || x.name]; }));
      if (sd) kidsOfRegion(sd).forEach(function (x) { regs.push([x.id, (BY[sd].short || BY[sd].name) + ' ' + x.name]); });
      XV = { kind: 'ts', nat: 'Y', u: 'Y', win: [YS0[w[0]], YS0[w[1]]], span: Q.span(YS0[w[0]], YS0[w[1]]), reg: id, regName: xShort(id), regs: regs.filter(function (x) { return R[x[0]]; }), nat0: '00', popKey: function (k) { return k; },
        rankRegs: r.level === 2 ? kidsOfRegion(r.parent).map(function (x) { return x.id; }) : kidsOfRegion('00').map(function (x) { return x.id; }), m: 'pop', t: 'raw',
        ms: [mk('pop', '주민등록인구(명, 연말)', '주민등록인구', 'stock', 'pop', YS0, PP.meta.src.pop, { tf: ['raw', 'yoy', 'idx', 'share', 'nr'] }),
          mk('birth', '출생아 수(명)', '출생아 수', 'flow', 'birthS', NY, PP.meta.src.birth, { tf: ['raw', 'yoy', 'idx', 'cum', 'pc', 'nr'] }),
          mk('net', '순이동(전입 − 전출, 명)', '순이동', 'flow', 'netY', NY, PP.meta.src.mig, { tf: ['raw', 'cum', 'pc'], kind: 'diff' }),
          mk('mfg', '제조업 종사자 수(명)', '제조업 종사자', 'stock', 'mfg', MY, PP.meta.src.kosis_idx + ' 제조업 종사자 수(DT_1YL5802)', { tf: ['raw', 'yoy', 'idx', 'pc', 'nr'] })] };
    })();
    var c = card(grid, 'pp-detail', fullName(r) + ' 인구·지역소멸 상세', '주민등록인구 ' + Y[0] + '~' + Y[Y.length - 1] + '년, 연령 구조 2025년 12월, 국민연금 ' + '2026년 10월', true);
    var bd = el('div', 'pp-badges'); c.appendChild(bd);
    function badge(t, cls) { bd.appendChild(el('span', 'pp-badge ' + cls, t)); }
    if (o.grade) badge('소멸위험 ' + pGrade(o) + ' (' + fmt(o.idx, 2) + ')', 'g' + o.grade);
    if (o.des) badge(pDes(o), 'des');
    (o.crisis || []).forEach(function (x) { badge(x[1], 'crisis'); });
    var kp = el('div', 'pp-kpis'); c.appendChild(kp);
    var last = o.pop[o.pop.length - 1];
    [['인구(2025년 말)', pv(last, 0, '명'), '5년 ' + psg(o.g5) + '% · 10년 ' + psg(o.g10) + '%'],
     ['20~39세 여성', pv(o.f2039, 0, '명'), '65세 이상 ' + pv(o.p65, 0, '명')],
     ['고령인구 비율', pv(o.old, 1, '%'), (P.old != null && BY[r.parent] ? BY[r.parent].short + ' ' + pv(P.old, 1, '%') + ' · ' : '') + '전국 ' + pv(N.old, 1, '%')],
     ['합계출산율', pv(o.tfr, 3, '명'), '출생아 ' + pv(o.birth, 0, '명') + ' (2025년)'],
     ['5년 순이동', o.net5 == null ? '–' : psg(o.net5, 0) + '명', '청년 순이동률 ' + (o.youth == null ? '–' : psg(o.youth) + '%')],
     ['고용률', pv(o.empRate, 1, '%'), '지역별고용조사 ' + (PP.meta.periods.emp ? PP.meta.periods.emp.slice(0, 4) + '년 ' + (PP.meta.periods.emp.slice(4) === '01' ? '상반기' : '하반기') : '')],
     ['제조업 종사자', o.mfg && o.mfg[4] != null ? pv(o.mfg[4], 0, '명') : '–', '2020→2024년 ' + (o.mfgG == null ? '–' : psg(o.mfgG) + '%')],
     ['재정자립도', pv(o.fin, 1, '%'), (PP.meta.periods.fin || '') + '년 · 빈집 ' + pv(o.vacant, 1, '%')]].concat(o.live ? [['생활인구', pv(o.live, 0, '명'), '인구감소지역 생활인구(' + (PP.meta.periods.live || '').replace(/(\d{4})(\d{2})/, '$1년 $2월') + ')']] : [], o.proj && o.proj['2042'] && o.proj['2025'] ? [['2042년 추계 인구', pv(o.proj['2042'], 0, '명'), '2025년 추계 대비 ' + psg((o.proj['2042'] / o.proj['2025'] - 1) * 100) + '%']] : []).forEach(function (t) {
      var b = el('div', 'pp-kpi'); b.appendChild(el('span', null, t[0])); b.appendChild(el('b', null, t[1])); b.appendChild(el('small', null, t[2])); kp.appendChild(b);
    });
    var YS = Y.map(String), wP = yWin(YS, pp.per), fullP = wP[0] === 0 && wP[1] === Y.length - 1; // 인구 그래프 기간(처음은 자료 전체)
    perRow(c, YS, pp.per, function (v) { pp.per = v; popRe('pp-detail'); });
    var two = el('div', 'tm-two pp-two'); c.appendChild(two);
    (function () { // 그래프 읽기
      var L = [], ys = o.pop.map(function (v0, i) { return [Y[i], v0]; }).filter(function (q2, i) { return q2[1] != null && i >= wP[0] && i <= wP[1]; });
      if (ys.length > 1) {
        var f0 = ys[0], mxp = ys.reduce(function (a2, q2) { return q2[1] > a2[1] ? q2 : a2; }, ys[0]);
        L.push(J(fullName(r), '은', '는') + ' 주민등록인구 ' + ys[ys.length - 1][0] + '년 말 **' + pv(last, 0, '명') + '**, ' + f0[0] + '년(' + pv(f0[1], 0, '명') + ')보다 ' + psg((last / f0[1] - 1) * 100) + '%' + (mxp[0] === ys[ys.length - 1][0] ? ', ' + (fullP ? '자료' : '고른') + ' 기간 중 가장 많음' : mxp[0] === f0[0] ? ', ' + (fullP ? '자료' : '고른 기간') + ' 첫해가 가장 많았음' : ', ' + (fullP ? '' : '고른 기간 ') + '가장 많았던 해는 ' + mxp[0] + '년(' + pv(mxp[1], 0, '명') + ')'));
      }
      if (o.idx != null) L.push('소멸위험지수 ' + fmt(o.idx, 2) + '(' + pGrade(o) + '): 20~39세 여성 ' + pv(o.f2039, 0, '명') + ', 65세 이상 ' + pv(o.p65, 0, '명'));
      if (o.old != null && N.old != null) { var go = Math.round((Math.round(o.old * 10) - Math.round(N.old * 10))) / 10; L.push('고령인구 비율 ' + pv(o.old, 1, '%') + '로 전국(' + pv(N.old, 1, '%') + ')보다 ' + (go === 0 ? '같음' : fmt(Math.abs(go), 1) + '%p ' + (go > 0 ? '높음' : '낮음'))); }
      var t2 = [];
      if (o.tfr != null) t2.push('합계출산율 ' + pv(o.tfr, 3, '명'));
      if (o.youth != null) t2.push('청년 순이동률 ' + psg(o.youth) + '%');
      if (o.mfgG != null) t2.push('제조업 종사자 2020→2024년 ' + psg(o.mfgG) + '%');
      if (t2.length) L.push(t2.join(', '));
      readBox(c, L);
    })();
    var lbox = el('div', 'chart'); two.appendChild(lbox);
    var pbox = el('div', 'chart'); two.appendChild(pbox);
    function drawLine() {
      V.fresh(lbox); var W = lbox.clientWidth; if (!W) return;
      var H = 250, L = 56, Rr = 12, Tp = 24, B = 28, ys = o.pop.map(function (v, i) { return [+Y[i], v]; }).filter(function (q, i) { return q[1] != null && i >= wP[0] && i <= wP[1]; });
      if (ys.length < 2) { lbox.appendChild(el('p', 'note', '고른 기간에 그릴 해가 하나뿐입니다.')); return; }
      var mn = Math.min.apply(null, ys.map(function (q) { return q[1]; })), mx = Math.max.apply(null, ys.map(function (q) { return q[1]; })), pad = (mx - mn) * 0.15 || mx * 0.05;
      var lo = mn - pad, hi = mx + pad;
      function X(v) { return L + (v - ys[0][0]) / (ys[ys.length - 1][0] - ys[0][0]) * (W - L - Rr); }
      function Yp(v) { return Tp + (hi - v) / (hi - lo) * (H - Tp - B); }
      var svg = V.S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': r.name + ' 주민등록인구 추이' });
      V.T(svg, L, 14, '주민등록인구(명, 연말)', 'ink');
      [lo, (lo + hi) / 2, hi].forEach(function (v) { V.S('line', { x1: L, x2: W - Rr, y1: Yp(v), y2: Yp(v), 'class': 'grid' }, svg); V.T(svg, L - 6, Yp(v) + 4, compact(v), '', 'end'); });
      ys.forEach(function (q, i) { if (i % 3 === 0 || i === ys.length - 1) V.T(svg, X(q[0]), H - 8, String(q[0]), '', 'middle'); });
      V.S('path', { d: ys.map(function (q, i) { return (i ? 'L' : 'M') + X(q[0]).toFixed(1) + ',' + Yp(q[1]).toFixed(1); }).join(''), 'class': 'l-a' }, svg);
      ys.forEach(function (q) { var g = V.S('g', {}, svg); V.S('circle', { cx: X(q[0]), cy: Yp(q[1]), r: 3, 'class': 'pp-ldot' }, g); V.S('circle', { cx: X(q[0]), cy: Yp(q[1]), r: 10, 'class': 'hit' }, g); V.bindTip(lbox, g, { title: q[0] + '년 말', rows: [['인구', fmt(q[1]) + '명']] }); });
      lbox.appendChild(svg);
    }
    lbox._draw = drawLine; requestAnimationFrame(function () { lbox._w = lbox.clientWidth; drawLine(); }); if (ro) ro.observe(lbox);
    get('../pop/pyramid.json').then(function (PY) {
      var py = PY[id]; if (!py) { pbox.appendChild(el('p', 'note', '연령 자료가 없습니다.')); return; }
      function drawPyr() {
        V.fresh(pbox); var W = pbox.clientWidth; if (!W) return;
        var n = 21, rowH = 10.5, Tp = 24, H = Tp + n * rowH + 22, mid = W / 2, lab = 44, half = mid - lab / 2 - 6;
        var mx = Math.max.apply(null, py.m.concat(py.f)) || 1;
        var svg = V.S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': r.name + ' 인구 피라미드' });
        V.T(svg, mid - lab / 2 - 4, 14, '남자', 'ink', 'end'); V.T(svg, mid + lab / 2 + 4, 14, '여자', 'ink');
        for (var i = 0; i < n; i++) {
          var y = Tp + (n - 1 - i) * rowH, age = i === 20 ? '100+' : String(i * 5);
          var wm = py.m[i] / mx * half, wf = py.f[i] / mx * half;
          var g = V.S('g', {}, svg);
          V.S('rect', { x: mid - lab / 2 - wm, y: y + 1, width: wm, height: rowH - 2, rx: 1.5, 'class': 'pp-m' + (i >= 13 ? ' old' : '') }, g);
          V.S('rect', { x: mid + lab / 2, y: y + 1, width: wf, height: rowH - 2, rx: 1.5, 'class': 'pp-f' + (i >= 4 && i <= 7 ? ' key' : i >= 13 ? ' old' : '') }, g);
          if (i % 2 === 0) V.T(g, mid, y + rowH - 1.5, age, 'pp-age', 'middle');
          V.S('rect', { x: 0, y: y, width: W, height: rowH, 'class': 'hit' }, g);
          V.bindTip(pbox, g, { title: (i === 20 ? '100세 이상' : (i * 5) + '~' + (i * 5 + 4) + '세'), rows: [['남자', fmt(py.m[i]) + '명'], ['여자', fmt(py.f[i]) + '명']] });
        }
        V.T(svg, mid, H - 4, '2025년 12월 주민등록 · 진한 색: 20~39세 여성 · 옅은 색: 65세 이상', 'pp-age', 'middle');
        pbox.appendChild(svg);
      }
      pbox._draw = drawPyr; requestAnimationFrame(function () { pbox._w = pbox.clientWidth; drawPyr(); }); if (ro) ro.observe(pbox);
    });
    // 순이동 10년
    var nb = el('div', 'chart pp-net'); c.appendChild(nb);
    var NY = PP.meta.netYears;
    function drawNet() {
      V.fresh(nb); var W = nb.clientWidth; if (!W) return;
      var H = 150, L = 52, Rr = 8, Tp = 22, B = 22, vals = o.netY || [];
      var mx = Math.max.apply(null, vals.map(function (v) { return Math.abs(v || 0); })) || 1;
      var bw = (W - L - Rr) / NY.length;
      function Yn(v) { return Tp + (mx - v) / (2 * mx) * (H - Tp - B); }
      var svg = V.S('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': r.name + ' 연도별 순이동' });
      V.T(svg, L, 14, '연도별 순이동(전입 − 전출, 명)', 'ink');
      V.S('line', { x1: L, x2: W - Rr, y1: Yn(0), y2: Yn(0), 'class': 'ref' }, svg);
      V.T(svg, L - 6, Yn(mx) + 4, psg(mx, 0), '', 'end'); V.T(svg, L - 6, Yn(-mx) + 4, psg(-mx, 0), '', 'end');
      NY.forEach(function (yv, i) {
        var v = vals[i]; if (v == null) return;
        var x = L + i * bw + bw * 0.18, w = bw * 0.64, g = V.S('g', {}, svg);
        V.S('rect', { x: x, y: Math.min(Yn(v), Yn(0)), width: w, height: Math.max(1, Math.abs(Yn(v) - Yn(0))), rx: 2, 'class': v < 0 ? 'pp-neg' : 'pp-pos' }, g);
        if (i % 2 === 1 || NY.length < 7) V.T(g, x + w / 2, H - 6, String(yv), '', 'middle');
        V.S('rect', { x: L + i * bw, y: Tp, width: bw, height: H - Tp - B, 'class': 'hit' }, g);
        V.bindTip(nb, g, { title: yv + '년', rows: [['순이동', psg(v, 0) + '명']] });
      });
      nb.appendChild(svg);
    }
    nb._draw = drawNet; requestAnimationFrame(function () { nb._w = nb.clientWidth; drawNet(); }); if (ro) ro.observe(nb);
    // 폐업·고용 감소 제조업 법인
    var fb = el('div', 'pp-firms'); c.appendChild(fb);
    get('../pop/firms/' + id + '.json').then(function (F) {
      fb.appendChild(el('h5', 'tm-h5', '최근 폐업·고용 감소 제조업 법인'));
      fb.appendChild(el('p', 'sub', '국민연금 가입 사업장 내역(2026년 10월)에 탈퇴로 남은 제조업 법인 ' + fmt(F.n[0]) + '곳, 이번 달 상실 가입자가 신규보다 많은 가입자 10명 이상 제조업 법인 ' + fmt(F.n[1]) + '곳(전 업종으로는 탈퇴 ' + fmt(F.n[2]) + '곳, 감소 ' + fmt(F.n[3]) + '곳) · ‘현장 보기’를 누르면 카카오 지도·로드뷰로 그 길을 엽니다'));
      var ctl = el('div', 'rx-mapctl'); fb.appendChild(ctl);
      var tv = el('div'); fb.appendChild(tv);
      function fill() {
        tv.textContent = '';
        var L2 = pp.fk === 'closed' ? F.closed : F.decline;
        var head = pp.fk === 'closed' ? ['회사명', '업종', '주소(동·도로명까지 공개)', '탈퇴일', '현장'] : ['회사명', '업종', '주소(동·도로명까지 공개)', '가입자(명)', '이번 달 신규−상실(명)', '현장'];
        table(tv, head, L2.map(function (x) {
          var addr = x[3] || x[2], q = 'place/?addr=' + encodeURIComponent(addr) + '&alt=' + encodeURIComponent(x[2]) + '&name=' + encodeURIComponent(x[0]) + '&note=' + encodeURIComponent(x[1] + (pp.fk === 'closed' ? ' · 국민연금 탈퇴 ' + x[4] : ' · 가입자 ' + x[4] + '명, 이번 달 ' + psg(x[5] - x[6], 0) + '명')) + '#site';
          var cells = [x[0], x[1], addr].concat(pp.fk === 'closed' ? [x[4]] : [fmt(x[4]), psg(x[5] - x[6], 0)], [{ text: '현장 보기', href: q }]);
          return { cells: cells };
        }), { text: 3, page: 10 });
        var foot = el('div', 'rx-foot'); tv.appendChild(foot);
        csvButton(foot, fullName(r) + (pp.fk === 'closed' ? '_탈퇴_제조업법인' : '_가입자감소_제조업법인') + '_202610', head.slice(0, -1), function () { return L2.map(function (x) { return pp.fk === 'closed' ? [x[0], x[1], x[3] || x[2], x[4]] : [x[0], x[1], x[3] || x[2], x[4], x[5] - x[6]]; }); });
        src(foot, '자료: 국민연금공단 「국민연금 가입 사업장 내역」(공공데이터포털, 2026년 10월). 법인만 싣고 개인사업장과 공사 현장 단위 사업장은 뺐습니다. 공개 자료의 주소는 동·도로명까지라 정확한 지번이 아니며, 탈퇴는 폐업 외에 합병·이전·사업장 통합도 포함합니다. ' + NPS_HQ);
      }
      var fopts = [['decline', '가입자 감소 ' + fmt(F.n[1])], ['closed', '탈퇴(폐업 등) ' + fmt(F.n[0])]];
      var onPick = function (k) { pp.fk = k; ctl.textContent = ''; seg(ctl, fopts, pp.fk, onPick, '목록'); fill(); };
      seg(ctl, fopts, pp.fk, onPick, '목록');
      fill();
    }).catch(function () { fb.appendChild(el('p', 'note', '이 지역의 국민연금 법인 자료가 없습니다.')); });
    var nx = el('div', 'tm-next'); c.appendChild(nx);
    var a1 = el('a', 'btn ghost', fullName(r) + ' 지역통계 분석'); a1.href = '#analysis/' + id; nx.appendChild(a1);
    var a2 = el('a', 'btn ghost', fullName(r) + ' 지도·입지 보기'); a2.href = 'place/?addr=' + encodeURIComponent(fullName(r) + ' ' + (r.name.slice(-1) === '군' ? '군청' : r.name.slice(-1) === '구' ? '구청' : '시청')) + '&name=' + encodeURIComponent(fullName(r)) + '#site'; nx.appendChild(a2);
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    rmeta(c, '지방소멸위험지수 = 20~39세 여성 인구 ÷ 65세 이상 인구(한국고용정보원 산식)', [PP.meta.src.pop, PP.meta.src.mig, PP.meta.src.birth, PP.meta.src.emp, PP.meta.src.kosis_idx].filter(Boolean).join(', '), null);
    src(foot, '자료: ' + PP.meta.src.pop + ', ' + PP.meta.src.mig + ', ' + PP.meta.src.birth + ', ' + PP.meta.src.emp + ', ' + PP.meta.src.kosis_idx + ', ' + PP.meta.src.live + ', ' + PP.meta.src.proj + '. 지방소멸위험지수 = 20~39세 여성 인구 ÷ 65세 이상 인구(한국고용정보원 산식, 0.2 미만 소멸고위험, 0.2~0.5 소멸위험 진입, 0.5~1.0 주의, 1.0~1.5 보통, 1.5 이상 매우 낮음). 장래인구추계는 상주인구 기준이라 주민등록인구와 차이가 있어 증감률만 비교합니다.');
  }
  function popDesCard(grid) {
    var c = card(grid, 'pp-des', '지정 현황: 인구감소지역·산업위기·고용위기', '정부가 지정한 지역을 공식 발표 기준으로 모았습니다(' + PDES.checked.replace(/-/g, '. ') + '. 확인)', true);
    [['pop', PDES.pop], ['ind', PDES.ind], ['emp', PDES.emp]].forEach(function (x) {
      var D = x[1], sec = el('div', 'pp-dsec'); c.appendChild(sec);
      sec.appendChild(el('h5', 'tm-h5', D.title + ' · ' + D.by));
      sec.appendChild(el('p', 'sub', D.basis));
      if (x[0] === 'pop') {
        var g = {}; D.list.forEach(function (d) { var sd = d.name.split(' ')[0], k = d.kind + (d.plus ? '+' : ''); (g[k] = g[k] || []).push(d); });
        [['감소', '인구감소지역'], ['감소+', '인구감소지역 중 인구활력+'], ['관심', '인구감소관심지역'], ['관심+', '관심지역 중 인구활력+']].forEach(function (k) {
          var L = g[k[0]] || []; if (!L.length) return;
          var p2 = el('p', 'pp-dl'); p2.appendChild(el('b', null, k[1] + ' ' + L.length + '곳 ')); 
          L.forEach(function (d, i) { var a = el('button', 'lnk', d.name); a.type = 'button'; a.addEventListener('click', function () { pSet(d.id); popRe('pp-detail'); }); if (i) p2.appendChild(document.createTextNode(', ')); p2.appendChild(a); });
          sec.appendChild(p2);
        });
      } else {
        table(sec, ['지역', '산업', '지정 기간'], D.list.map(function (d) { return { cells: [d.name, d.industry, d.period], go: function () { pSet(d.id); popRe('pp-detail'); } }; }), { text: 3, page: 10 });
      }
      sec.appendChild(el('p', 'src', '자료: ' + D.src + '. ' + (D.note || '')));
    });
  }
  function popTable(grid, R, ids) {
    XV = LV('시군구', ['등급', '지정']);
    var c = card(grid, 'pp-table', '전국 시군구 인구·지역소멸 지표', '228개 시군구 · 머리글을 골라 정렬하고 CSV로 받습니다', true);
    var ctl = el('div', 'rx-mapctl'); c.appendChild(ctl);
    var cols = [['idx', '소멸위험지수(낮은 순)', function (o) { return o.idx; }, 1], ['g5', '인구 5년 증감(낮은 순)', function (o) { return o.g5; }, 1], ['old', '고령인구 비율(높은 순)', function (o) { return o.old; }, -1], ['tfr', '합계출산율(낮은 순)', function (o) { return o.tfr; }, 1], ['mfgG', '제조업 종사자 증감(낮은 순)', function (o) { return o.mfgG; }, 1], ['pop', '인구(많은 순)', function (o) { return o.pop[o.pop.length - 1]; }, -1]];
    var ss = el('select'); ss.setAttribute('aria-label', '정렬 기준'); cols.forEach(function (x) { ss.appendChild(new Option(x[1], x[0])); }); ss.value = pp.sort;
    var lab = el('label', 'rx-sel'); lab.appendChild(el('span', null, '정렬')); lab.appendChild(ss); ctl.appendChild(lab);
    var head = ['시군구', '인구(명)', '5년 증감(%)', '소멸위험지수', '등급', '지정', '고령 비율(%)', '합계출산율', '5년 순이동(명)', '청년 순이동률(%)', '제조업 종사자 증감(%)', '고용률(%)', '재정자립도(%)'];
    var hold = el('div'); c.appendChild(hold);
    function rowsOf() { var cdef = cols.filter(function (x) { return x[0] === pp.sort; })[0]; return ids.slice().sort(function (a, b) { var x = cdef[2](R[a]), y = cdef[2](R[b]); if (x == null) return 1; if (y == null) return -1; return (x - y) * cdef[3]; }); }
    function fill() {
      hold.textContent = '';
      table(hold, head, rowsOf().map(function (k) { var o = R[k]; return { cells: [fullName(BY[k]), pv(o.pop[o.pop.length - 1], 0), psg(o.g5), pv(o.idx, 2), pGrade(o), pDes(o), pv(o.old), pv(o.tfr, 3), o.net5 == null ? '–' : psg(o.net5, 0), o.youth == null ? '–' : psg(o.youth), o.mfgG == null ? '–' : psg(o.mfgG), pv(o.empRate), pv(o.fin)], on: k === pp.sel, go: function () { pSet(k); popRe('pp-detail'); } }; }), { text: 1, page: 20 });
    }
    ss.addEventListener('change', function () { pp.sort = ss.value; fill(); });
    fill();
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, '전국_시군구_인구지역소멸_지표', ['시군구코드'].concat(head, ['20~39세 여성(명)', '65세 이상(명)', '출생아(명)', '빈집 비율(%)', '노령화지수', '중위연령(세)', '인구 천명당 의사(명)', '위기지역']), function () {
      return rowsOf().map(function (k) { var o = R[k]; return [k, fullName(BY[k]), o.pop[o.pop.length - 1], o.g5, o.idx, pGrade(o), pDes(o), o.old, o.tfr, o.net5, o.youth, o.mfgG, o.empRate, o.fin, o.f2039, o.p65, o.birth, o.vacant, o.agingIdx, o.median, o.doctor, o.crisis ? o.crisis.map(function (x) { return x[1]; }).join('; ') : '']; });
    });
    src(foot, '자료: 행정안전부·국가데이터처(국가통계포털). 고령인구 비율과 지방소멸위험지수는 2025년 12월 1세별 주민등록인구로 계산했습니다. 광주·전남의 청년 순이동률·제조업 종사자·재정자립도·빈집 비율은 2026년 7월 통합특별시 출범 뒤 지역통계 지표표에 값이 없어 –로 둡니다.');
  }
  function popRe(keepId) {
    var k0 = keepId && document.getElementById(keepId), top0 = k0 ? k0.getBoundingClientRect().top : null, y = window.scrollY;
    renderPop([pp.sel]);
    var tries = 0; (function hold() {
      var k1 = keepId && document.getElementById(keepId);
      if (k1 && top0 != null && keepId !== 'pp-detail') window.scrollTo(0, window.scrollY + k1.getBoundingClientRect().top - top0);
      else if (k1 && keepId === 'pp-detail' && tries === 0) k1.scrollIntoView({ block: 'start' });
      else if (!k1) window.scrollTo(0, y);
      if (++tries < 6 && keepId !== 'pp-detail') requestAnimationFrame(hold);
    })();
  }

  /* ───── 시작 ───── */
  var booting = null;
  function boot() {
    if (!booting) booting = Promise.all([get('index.json'), get('ksic.json'), region('00')]).then(function (a) {
      IDX = a[0]; KSIC = a[1];
      IDX.regions.forEach(function (r) { BY[r.id] = r; });
      setupPicker();
    });
    return booting;
  }
  // 그래프가 있는 모든 카드에 '그림 저장' 단추(나중에 그려지는 카드 포함)
  (function () {
    var body = document.getElementById('rx-body'); if (!body || !('MutationObserver' in window)) return;
    var t = null;
    new MutationObserver(function () { if (t) return; t = setTimeout(function () { t = null; body.querySelectorAll('.chart-card').forEach(function (c) { if (!c.querySelector('.png-btn') && c.querySelector('svg')) pngButton(c); }); }, 300); }).observe(body, { childList: true, subtree: true });
  })();
  // 어느 화면이든: 요약 문장 + 화면의 그래프(문서용 흰 바탕) + 그래프마다 '그래프 읽기' → 한글 보고서
  function gae(x) { // 화면의 '~습니다' 문장을 보고서 개조식(~음·~임)으로(문장 중간의 '~습니다.'도 '~음,'으로 이어 씀)
    var E = { '입니다': '임', '됩니다': '됨', '합니다': '함', '습니다': '음' };
    return String(x).replace(/\s+$/, '').replace(/(입니다|됩니다|합니다|습니다)[.,]\s+/g, function (m, e) { return E[e] + ', '; })
      .replace(/입니다\.?$/, '임').replace(/됩니다\.?$/, '됨').replace(/합니다\.?$/, '함').replace(/습니다\.?$/, '음').replace(/\.$/, '');
  }
  // 보고서 표 칸: 화면용 기호(▲▼)·가운뎃점 구분·긴 줄표를 문서 표기로, 숫자와 단위 사이 띄어쓰기 없앰
  function repTxt(x) {
    return gae(String(x == null ? '' : x)).replace(/[▲▼]\s*/g, '').replace(/\s+—\s+/g, ', ').replace(/\s+·\s+/g, ', ')
      .replace(/(\d) (%p?|명|개|곳|원|억|조|달러)(?=[\s,)/]|$)/g, '$1$2');
  }
  // 보고서 '숫자 근거' 표: 화면 핵심 숫자 칸(assets/numinfo.js가 설명을 단 칸)의 값·계산식·출처·기준 시점
  function evidence(B, scope) {
    if (!window.GBN || !GBN.info) return;
    var v = scope || document.querySelector('.view:not([hidden])'); if (!v) return;
    var seen = {}, rows = [];
    // 화면 설명의 '칸 아래·칸 오른쪽 위'는 보고서 표에서는 값 칸의 괄호·덧붙인 설명에 해당
    var pos = function (s) { return String(s || '').replace(/칸 오른쪽 위(?= [달날])/g, '값 옆 괄호의').replace(/칸 오른쪽 위/g, '값 옆 괄호').replace(/칸 아래는/g, '값 뒤 설명은').replace(/칸 아래(?=[:)에])/g, '값 뒤 설명').replace(/칸 아래 /g, '값 뒤에 적은 ').replace(/칸 위(?=[는에])/g, '화면 칸 위'); };
    Array.prototype.forEach.call(v.querySelectorAll('[data-ni="1"]'), function (t) {
      if (!t.offsetParent) return; var f = GBN.info(t); if (!f || seen[f.lab + f.v]) return; seen[f.lab + f.v] = 1;
      rows.push([repTxt(f.lab), repTxt(f.v + (f.when ? '(' + f.when + ')' : '') + (f.more ? ', ' + f.more : '')), repTxt(pos(f.c).replace(/\n/g, ' / ')), repTxt(pos(f.s) + (f.t ? ', 기준: ' + pos(f.t) : ''))]);
    });
    if (!rows.length) return;
    B.push({ t: 'h', text: '□ 화면 주요 수치의 근거' });
    B.push({ t: 'tcap', text: '화면 주요 수치의 계산식과 출처' });
    B.push({ t: 'table', head: ['항목', '값', '계산식', '출처·기준 시점'], widths: [2.2, 2.2, 4.6, 4.6], rows: rows.slice(0, 40) });
    B.push({ t: 'fs', text: '※ 사이트 화면에서 숫자 칸을 누르면 같은 내용(뜻·유의 사항 포함) 확인 가능' });
  }
  function pageReport(o) {
    var d = new Date(), today = d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.', RN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ'], no = 0;
    var B = [], srcs = [], addSrc = function (t) { t = String(t || '').trim(); if (t && srcs.indexOf(t) < 0) srcs.push(t); };
    // 화면 맨 위의 정책 해설(5극3특 성장엔진이란 등): 해설 문장을 그대로 담는다
    Array.prototype.forEach.call((o.root || document).querySelectorAll('section.x5'), function (x) {
      if (!x.offsetParent || !x._read || !x._read.length) return; var hx = x.querySelector('h3, h4');
      B.push({ t: 'h', lv: 1, text: RN[no++] + '. ' + (hx ? hx.textContent.trim() : '정책 해설') });
      x._read.forEach(function (t) { B.push({ t: 'b', text: '○ ' + gae(String(t).replace(/\*\*/g, '')) }); });
    });
    (o.lead || []).forEach(function (sec, i) {
      if (!sec || !sec.lines || !sec.lines.length) return;
      B.push({ t: 'h', lv: 1, text: RN[no++] + '. ' + sec.h });
      sec.lines.forEach(function (x) { B.push({ t: 'b', text: '○ ' + gae(String(x).replace(/\*\*/g, '')) }); });
      if (sec.src) { B.push({ t: 'fs', text: '자료: ' + sec.src }); addSrc(sec.src); }
    });
    (o.tables || []).forEach(function (tb) {
      if (!tb || !tb.rows || !tb.rows.length) return;
      B.push({ t: 'h', lv: 1, text: RN[no++] + '. ' + tb.h });
      B.push({ t: 'tcap', text: tb.h });
      B.push({ t: 'table', head: tb.head, widths: tb.widths, rows: tb.rows });
      if (tb.src) { B.push({ t: 'fs', text: '자료: ' + tb.src }); addSrc(tb.src); }
    });
    var vis = function (c) { return Array.prototype.some.call(c.querySelectorAll('.chart svg, .map-box svg'), function (sv) { var bx = sv.getBoundingClientRect(); return bx.width > 80 && bx.height > 40; }); }; // 보이는 그림만(「데이터 고르기」로 표를 고른 카드는 표로)
    // 그림도 표 자료(_tbl)도 없이 화면 표만 있는 카드(정책 지도·목록 등): 보이는 첫 표를 그대로 옮긴다(긴 표는 앞 40줄)
    var domTbl = function (c) {
      var t = Array.prototype.filter.call(c.querySelectorAll('table'), function (x) { return x.offsetParent && x.rows.length > 1; })[0]; if (!t) return null;
      var cell = function (x) { return x.textContent.replace(/\s+/g, ' ').trim(); };
      var hr = t.tHead && t.tHead.rows.length ? t.tHead.rows[t.tHead.rows.length - 1] : t.rows[0], head = Array.prototype.map.call(hr.cells, cell);
      if (head.length < 2 || head.length > 10) return null;
      var body = Array.prototype.filter.call(t.rows, function (r) { return r !== hr && !(t.tHead && t.tHead.contains(r)) && r.cells.length === head.length && r.offsetParent !== null; });
      var N = 40, rows = body.slice(0, N).map(function (r) { return Array.prototype.map.call(r.cells, cell); }); if (!rows.length) return null;
      var widths = head.map(function (hd, i) { var m = hd.length; rows.slice(0, 20).forEach(function (r) { m = Math.max(m, (r[i] || '').length); }); return Math.sqrt(Math.max(4, Math.min(30, m))); }); // 글자 수의 제곱근: 짧은 칸도 세로로 쪼개지지 않고 긴 칸이 너무 넓지 않게
      return { head: head, rows: rows, widths: widths, more: body.length - rows.length };
    };
    var cards = Array.prototype.slice.call((o.root || document).querySelectorAll('.chart-card')).filter(function (c) { if (!c.offsetParent) return false; if (vis(c) || c._tbl) return true; c._dtbl = domTbl(c); return !!c._dtbl; });
    if (cards.length) {
      B.push({ t: 'h', lv: 1, text: RN[no++] + '. ' + (o.figH || '그래프와 해설') });
      cards.forEach(function (c) {
        var m = c._rep || repFallback(c), h = c.querySelector('h4');
        if (m.src) addSrc(String(m.src).replace(/^자료:\s*/, ''));
        if (vis(c)) { B.push({ t: 'fig', card: c, title: h ? h.textContent : '', src: m.src, note: m.note, read: c._read }); return; }
        // 그래프 그림이 없는 카드(막대를 글상자로 그린 것): 표 + 해설
        var tb = c._tbl || c._dtbl;
        B.push({ t: 'tcap', text: h ? h.textContent : '' });
        B.push({ t: 'table', head: tb.head, widths: tb.widths, rows: tb.rows });
        if (tb.more > 0) B.push({ t: 'fn', text: '※ 화면 표 ' + (tb.rows.length + tb.more) + '줄 중 앞 ' + tb.rows.length + '줄만 수록(전체는 사이트 화면에서 확인·내려받기 가능)' });
        if (m.src) B.push({ t: 'fs', text: '자료: ' + String(m.src).replace(/^자료:\s*/, '') });
        (c._read || []).forEach(function (x) { B.push({ t: 'b', text: '○ ' + repTxt(x) }); });
      });
    }
    evidence(B);
    if (o.notes && o.notes.length) { B.push({ t: 'h', text: '□ 참고' }); o.notes.forEach(function (x) { B.push({ t: 'fn', text: '※ ' + repTxt(String(x).replace(/^※\s*/, '')) }); }); }
    var rows = [];
    if (o.sub) rows.push(['자료 기준', o.sub]);
    rows.push(['작성', '박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr), ' + today]);
    B.unshift({ t: 'cover', title: o.title, sub: '', rows: rows, foot: ['※ 사이트 화면의 그래프·해설·표를 정리한 자료이며, 수치의 계산식과 출처는 본문 표와 그림 아래 ‘자료’ 줄에 수록'] });
    return chkLoad().then(function (chk) {
      verifyBlocks(B, RN[no++] + '. 수치 검증', null, chk, ['read']);
      return figBlocks(numTbl(B)).then(hwpxBlob).then(function (b) { saveBlob(b, fileName(o.file || o.title) + '.hwpx'); });
    });
  }
  function reportButton(parent, label, make) { // 화면 아래 '이 화면을 보고서로 저장' 띠
    var bar = el('div', 'rep-bar');
    bar.appendChild(el('p', null, '이 화면의 그래프와 그래프 읽기(해설)를 한글 보고서(.hwpx) 한 파일로 저장합니다. 그래프는 문서용 흰 바탕으로 들어가고, 고른 기간·지역이 그대로 반영됩니다.'));
    var bt = el('button', 'btn primary rx-rep', label || '이 화면을 보고서로 저장(한글)'); bt.type = 'button';
    bt.addEventListener('click', function () { busy(bt, Promise.resolve().then(make)).catch(function (e) { alertNote(bt, e); }); });
    bar.appendChild(bt); if (window.GBShare) bar.appendChild(GBShare.button()); parent.appendChild(bar); return bar;
  }

  // 분석 화면(산업테마·인구·5극3특·비교·업종·산업단지) 맨 아래 '이 화면을 보고서로 저장' 띠: 화면을 다시 그려도 늘 맨 끝에 하나
  var repObs = null;
  function autoReportBar() {
    var body = $('#rx-body'); if (!body || repObs) return;
    var timer = null;
    function ensure() {
      timer = null;
      var bar = body.querySelector(':scope > .rep-bar');
      var ok = st.page && st.page !== 'region' && st.page !== 'smart' && body.querySelector('.chart-card');
      if (!ok) { if (bar) bar.remove(); return; }
      if (bar) { if (body.lastElementChild !== bar) body.appendChild(bar); return; }
      reportButton(body, '이 화면을 보고서로 저장(한글, 그래프·해설 포함)', function () {
        var t = (document.title || '').split(' · ')[0] || '분석';
        var cards = Array.prototype.slice.call(body.querySelectorAll('.chart-card')).filter(function (c) { return c.offsetParent && c._read && c._read.length; });
        t = t.replace(/\s*보고서$/, ''); return pageReport({ title: (/분석$/.test(t) ? t : t + ' 분석') + ' 보고서', sub: '화면에서 고른 지역·업종·지표 그대로', root: body,
          lead: [{ h: '핵심 요약', lines: cards.map(function (c) { return c._read[0]; }) }], figH: '그래프와 해설' });
      });
    }
    repObs = new MutationObserver(function () { if (!timer) timer = setTimeout(ensure, 400); });
    repObs.observe(body, { childList: true });
    ensure();
  }

  function eul(w) { var c = String(w).charCodeAt(String(w).length - 1) - 0xAC00; return w + (c >= 0 && c < 11172 && c % 28 ? '을' : '를'); }
  function regNote(t) { // 지역 분석 화면 맨 위 안내(주소의 지역 코드를 찾지 못했을 때)
    var v = document.getElementById('analysis'); if (!v) return;
    var o = v.querySelector(':scope > .reg-note'); if (o) o.remove();
    if (!t) return;
    var p = document.createElement('p'); p.className = 'fresh-warn reg-note'; p.setAttribute('role', 'status'); p.textContent = t; v.insertBefore(p, v.firstChild);
  }
  /* 자동 검증용 창구: 화면과 같은 계산 엔진으로 조건 하나를 계산해 돌려준다(tools/check/combo_check.py가 지역 자료로 따로 다시 계산해 맞춰 봄).
     q { rid, ds, codes: ['26111','C','303',…], y0, y1, est(보완 추정, 기본 켬), set·ids(견줄 지역: sido·kw·sgg·own) } */
  function calcLoad(q) {
    var need = [q.rid, refId(q.ds), '00']; if (BY[q.rid] && BY[q.rid].level === 2 && !isGroup(BY[q.rid])) need.push(BY[q.rid].parent);
    (q.ids || []).forEach(function (id) { need.push(id); if (BY[id] && BY[id].level === 2 && !isGroup(BY[id])) need.push(BY[id].parent); });
    return Promise.all(need.filter(function (id, i, a) { return id && BY[id] && !FILES[id] && a.indexOf(id) === i; }).map(region));
  }
  function calcWith(q, fn) { // 묶음 구성을 잠시 q.codes로 바꿔 계산하고 되돌린다(화면에서 고른 묶음은 그대로)
    var codes = (q.codes || []).map(kFull).filter(Boolean), prev = { codes: GRP.codes.slice(), name: GRP.name, est: GRP.est };
    grpSet(codes, '검증', q.est !== false);
    try { return fn(codes); } finally { grpSet(prev.codes, prev.name, prev.est); }
  }
  function calcApi(q) {
    return boot().then(function () { return calcLoad(q); }).then(function () {
      return calcWith(q, function (codes) {
        var A = kAgg({ rid: q.rid, ds: q.ds, codes: codes, y0: q.y0, y1: q.y1 }), o = { ok: A.ok, i0: A.i0, i1: A.i1, codes: GRP.codes.slice() };
        if (!A.ok) return o;
        ['j0', 'e1', 'e0', 'n1', 't1', 'nt1', 'ne1', 'ne0', 'cg', 'ncg', 'sh', 'nsh', 'lq', 'rs'].forEach(function (k) { o[k] = A[k] == null ? null : A[k]; });
        o.gs = A.gs.slice(); o.gn = A.g[0] ? A.g[0].slice() : null; o.ngs = A.ngs ? A.ngs.slice() : null; o.miss1 = A.miss1.slice(); o.est1 = A.est1.length; o.est0 = A.est0.length;
        o.parts = A.parts.map(function (p) { return { c: p.c, e1: p.e1, n1: p.n1, st: p.st, up: p.up, gsh: p.gsh, sh: p.sh, lq: p.lq, cg: p.cg, y0: p.y0, ncg: p.ncg }; });
        return o;
      });
    });
  }
  function calcCmpApi(q) {
    return boot().then(function () { return calcLoad(q); }).then(function () {
      var codes = (q.codes || []).map(kFull).filter(Boolean), prev = { codes: GRP.codes.slice(), name: GRP.name, est: GRP.est };
      grpSet(codes, '검증', q.est !== false);
      var ys = IDX.years[q.ds] || [], sp = kSpan(ys, q.y0, q.y1);
      return kCmpRows('@', q.ds, sp[0], sp[1], q.rid, { set: q.set || 'auto', ids: q.ids || [] }).then(function (r) { grpSet(prev.codes, prev.name, prev.est); return { who: r.who, i0: sp[0], i1: sp[1], rows: r.rows }; },
        function (e) { grpSet(prev.codes, prev.name, prev.est); return { err: e && e.message }; });
    });
  }
  var GBX = window.GBX = {
    calc: calcApi, calcCmp: calcCmpApi,
    pageReport: pageReport,
    reportButton: reportButton,
    show: function (param) {
      var body = $('#rx-body'); if (!body) return;
      boot().then(function () {
        autoReportBar();
        var parts = (param || '').split('/'), id = parts[0];
        regNote('');
        document.documentElement.setAttribute('data-rx', id === 'theme' || id === 'pop' ? 'theme' : id === 'ksic' || id === 'smart' || id === 'interp' ? 'own' : ''); // own: 화면 안 조건 칸이 지역까지 고르므로 위 지역 줄을 감춘다
        if (id === 'cx') { st.vs = null; renderCx(parts[1] || '0'); return; }
        if (id === 'smart') { st.vs = null; renderSmart(parts[1] ? decodeURIComponent(parts.slice(1).join('/')) : ''); syncPicker(BY[SM.regs[0]] || BY['00']); if (Q) Q.say('rx'); return; }
        if (id === 'interp') { st.vs = null; syncPicker(BY['00']); renderSmart(parts[1] ? decodeURIComponent(parts.slice(1).join('/')) : ''); return; }
        if (id === 'ksic') {
          st.vs = null;
          if (!parts[1] && Q) { var gk = Q.reg.get(); if (gk && BY[gk]) kst.rid = gk; } // 메뉴에서 들어오면 마지막으로 고른 시도
          renderKsic(parts.slice(1).join('/')); if (BY[kst.rid]) syncPicker(BY[kst.rid]); if (Q) Q.say('rx'); return;
        }
        if (id === '5g3t') { syncPicker(BY['00']); render5g3t(); return; }
        if (id === 'theme') { st.vs = null; syncPicker(BY['00']); renderTheme(parts.slice(1)); return; }
        if (id === 'pop') { st.vs = null; syncPicker(BY['00']); renderPop(parts.slice(1)); return; }
        if (id === 'vs-sido' || id === 'vs-sgg') {
          var kind = id.slice(3), want = (parts[1] || '').split(',').filter(function (x) { return BY[x] && (kind === 'sido' ? BY[x].level === 1 : BY[x].level === 2); }).slice(0, 6);
          st.vs = kind;
          var pick = want.length >= 1 ? Promise.resolve(want) : (function () { var anchor = kind === 'sido' ? '37' : '37050'; return suggest(BY[anchor]).then(function (sg) { return (kind === 'sido' ? ['37', '22'].concat(sg.filter(function (x) { return x !== '22'; }).slice(0, 2)) : [anchor].concat(sg)); }); })();
          return pick.then(function (ids) { syncPicker(BY[ids[0]]); renderVs(kind, ids); var sg = $('#rx-sgg'); if (sg && kind === 'sido') sg.disabled = true; if (Q) Q.say('rx'); });
        }
        st.vs = null;
        if (!BY[id]) { // 주소에 없는 지역 코드: 법정 시도 코드(행정표준코드)면 같은 시도로, 아니면 지금 지역(처음이면 전국)으로 보여 주고 알린다
          var ask = id, LAW = { '27': '22', '28': '23', '30': '25', '41': '31', '42': '32', '51': '32', '43': '33', '44': '34', '45': '35', '52': '35', '46': '36', '47': '37', '48': '38', '50': '39' };
          id = LAW[ask] && BY[LAW[ask]] ? LAW[ask] : (st.rid || '00');
          if (ask) regNote(LAW[ask] && BY[LAW[ask]] ? '주소에 적힌 지역 코드: ' + ask + ' — 법정 시도 코드여서 이 사이트 코드로 바꿔 ' + eul(BY[id].name) + ' 보여 드립니다.' : '주소에 적힌 지역 코드: ' + ask + ' — 찾지 못해 ' + eul(BY[id].name) + ' 보여 드립니다. 위쪽 지역 고르기나 「찾기」로 지역을 골라 주세요.');
        }
        var cq = parts.filter(function (x) { return x.indexOf('c=') === 0; })[0];
        var yq = parts.filter(function (x) { return /^y=\d{4}-\d{4}$/.test(x); })[0]; // 주소의 분석 기간
        if (yq) { var ya = +yq.slice(2, 6), yb = +yq.slice(7, 11); if (ya > yb) { var yt = ya; ya = yb; yb = yt; } st.y0 = ya; st.y1 = yb; st.span = Math.max(1, yb - ya); }
        if (cq) st.cmp = [id].concat(cq.slice(2).split(',').filter(function (x) { return BY[x] && x !== id; })).slice(0, 6);
        else if (st.rid !== id) st.cmp = null;
        var r = BY[id];
        var need = [region(id)];
        if (r.parent === '37' || id === '22520') need.push(region('37'));
        if (Q) { var ovx = Q.ov('rx'); Object.keys(ovx).forEach(function (k) { var o = ovx[k], x = o.s || o.sd; if (x && BY[x] && !FILES[x]) { need.push(region(x)); if (BY[x].parent === '37' || x === '22520') need.push(region('37')); } }); } // 카드에서 따로 고른 지역
        var moved = st.rid !== id && st.rid !== null;
        if (st.rid !== id) body.classList.add('loading');
        return Promise.all(need).then(function () {
          st.rid = id;
          syncPicker(r);
          body.classList.remove('loading');
          render();
          if (Q) Q.say('rx');
          var pk = $('.rx-pick');
          if (moved && pk && pk.getBoundingClientRect().top < 0) pk.scrollIntoView({ block: 'start' });
          document.title = fullName(r) + ' · 지역산업 분석 · 박종혁의 지역산업·공간정보 스마트 분석';
        });
      }).catch(function (e) {
        body.textContent = '';
        body.appendChild(el('p', 'note', '자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요. (' + e.message + ')'));
      });
    }
  };
  GBX.drawMap = drawMap; // 데이터 탐색기(assets/explorer.js)도 같은 입체 지도를 쓴다
  var h = location.hash.slice(1);
  if (h === 'analysis' || h.indexOf('analysis/') === 0) GBX.show(h.slice(9) || ''); // 'analysis/' 뒤 전체(검색어·비교 지역 포함)
})();
