/* 지역산업 분석 — 전국·시도·시군구를 고르면 통계를 그래프와 표로 보여 준다 */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var $ = V.$, el = V.el, fmt = V.fmt, signed = V.signed, S = V.S, T = V.T;

  var BASE = 'data/region/';
  var IDX = null, KSIC = null, BY = {}, FILES = {}, REQ = {};
  var st = { rid: null, ds: null, node: '0', si: 1, mm: 'lq', lvl: null, cmp: null, cds: null, clv: 1, span: 5, vs: null, mapLvl: 1, y0: null, y1: null };
  var DS = {
    est: { name: '전국사업체조사', org: '국가데이터처', tbl: 'DT_1K52F01', series: ['사업체수', '종사자수'], unit: ['개', '명'],
      scope: '1인 이상 모든 사업체 · 산업 세세분류까지' },
    mmc: { name: '광업·제조업조사', org: '국가데이터처', tbl: 'DT_1FS1101', series: ['사업체수', '종사자수', '출하액', '부가가치'], unit: ['개', '명', '백만 원', '백만 원'],
      scope: '종사자 10명 이상 광업·제조업 사업체 · 세세분류까지' },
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
      REQ[path] = fetch(BASE + path, { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error(path + ' ' + r.status);
        return r.json();
      });
      REQ[path].catch(function () { delete REQ[path]; });
    }
    return REQ[path];
  }
  function cmpFile(ds, par, node) { return 'c/' + ds + '-' + par + (node && node.length >= 4 ? '-x' : '') + '.json'; }
  function region(id) { return get('r/' + id + '.json').then(function (d) { FILES[id] = d; return d; }); }

  /* ───── 산업 분류 ───── */
  function parentOf(c) { if (c === '0') return null; var n = c.length; return n === 1 ? '0' : n === 3 ? c.charAt(0) : c.slice(0, n - 1); }
  function kname(c, ds) {
    if (c === '0') return ds === 'mmc' ? '광업·제조업 전체' : '전체 산업';
    return (KSIC[c] || c).replace(/\s*\(\d+~?\d*\)$/, '');
  }
  function kcode(c) { return c === '0' ? '' : c.length === 1 ? c : c.slice(1); }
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
      var kids = {};
      Object.keys(b).forEach(function (c) { if (c.charAt(0) === '_') return; var p = parentOf(c); if (p != null) (kids[p] = kids[p] || []).push(c); });
      Object.defineProperty(b, '_kids', { value: kids });
      if (!b['0']) { // 경상북도 사업체조사에는 전체 합계가 없어 대분류를 더한다
        var top = kids['0'] || [], n = b[top[0]] ? b[top[0]].length : 0, yl = n ? b[top[0]][0].length : 0, sum = [];
        for (var s = 0; s < n; s++) { sum.push([]); for (var y = 0; y < yl; y++) { var t = 0, ok = true; top.forEach(function (c) { var v = b[c][s][y]; if (v == null) ok = false; else t += v; }); sum[s].push(ok ? t : null); } }
        Object.defineProperty(b, '0', { value: sum, enumerable: false });
      }
    }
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
    for (var i = 0; i < arr.length; i++) if (arr[i] != null && arr[i] > 0) { if (i0 < 0) i0 = i; i1 = i; }
    if (i0 < 0 || i1 <= i0) return null;
    return (Math.pow(arr[i1] / arr[i0], 1 / (years[i1] - years[i0])) - 1) * 100;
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
  function table(box, head, rows, o) {
    o = o || {};
    var wrap = el('div', 'rx-tbl'), tb = el('table', 'mini'), th = el('thead'), tr = el('tr');
    head.forEach(function (h, i) { tr.appendChild(el('th', i >= (o.text || 1) ? 'num' : null, h)); });
    th.appendChild(tr); tb.appendChild(th);
    var body = el('tbody');
    var limit = o.limit || 400, page = o.page || 20, open = false, last = rows;
    function fill(list) {
      last = list;
      body.textContent = '';
      var n = list.length > page && !open ? page : limit;
      list.slice(0, n).forEach(function (r) {
        var row = el('tr');
        r.cells.forEach(function (c, i) {
          var td = el('td', i >= (o.text || 1) ? 'num' : null);
          if (c && c.href) { var a = el('a', null, c.text); a.href = c.href; a.target = '_blank'; a.rel = 'noopener'; td.appendChild(a); }
          else if (i === 0 && r.go) { var b = el('button', 'lnk', c); b.type = 'button'; b.addEventListener('click', r.go); td.appendChild(b); }
          else td.textContent = c == null ? '' : c;
          row.appendChild(td);
        });
        if (r.on) row.className = 'on';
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
    tog.addEventListener('click', function () { open = !open; fill(last); if (!open) wrap.scrollIntoView({ block: 'nearest' }); });
    var more = el('p', 'note'); more.hidden = true; box.appendChild(more);
    fill(rows);
    return { fill: fill };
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
    return c;
  }
  function chartBox(c, draw) {
    var b = el('div', 'chart'); c.appendChild(b);
    b._draw = function () { draw(b); };
    requestAnimationFrame(function () { b._w = b.clientWidth; draw(b); });
    if (ro) ro.observe(b);
    return b;
  }
  function legend(c, items) {
    var l = el('div', 'legend');
    items.forEach(function (it) { var s = el('span'); s.appendChild(el('i', it[0])); s.appendChild(document.createTextNode(it[1])); l.appendChild(s); });
    c.appendChild(l);
  }
  function src(c, text) { c.appendChild(el('p', 'src', text)); }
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
    var pw = (W - gap * (cols - 1)) / cols, ph = 180;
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
      var L = 36, R = 46, Tp = 24, B = 22;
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
      if (ends.length === 2 && Math.abs(ends[0][0] - ends[1][0]) < 14) { var up = ends[0][0] <= ends[1][0] ? 0 : 1; ends[up][0] -= 7; ends[1 - up][0] += 7; }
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
    if (r.id === 'vs-sido' || r.id === 'vs-sgg' || r.id === 'smart' || r.id === 'interp' || r.id === '5g3t') return r.id;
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
        var row = a.parentNode; // 휴대폰: 한 줄 메뉴에서 지금 화면 단추가 보이게 옆으로 민다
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
    sido.addEventListener('change', function () { go(sido.value); });
    sgg.addEventListener('change', function () { go(sgg.value || sido.value); });
    function pick() {
      var q = find.value.replace(/\s+/g, ''); if (!q) return;
      var hit = IDX.regions.filter(function (r) { return fullName(r).replace(/\s+/g, '') === q; })[0] ||
        IDX.regions.filter(function (r) { return r.level && (r.name.replace(/\s+/g, '').indexOf(q) === 0 || fullName(r).replace(/\s+/g, '').indexOf(q) >= 0); })[0];
      if (hit) { find.value = ''; go(hit.id); }
    }
    find.addEventListener('change', pick);
    find.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pick(); } });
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
  function render() {
    st.page = 'region'; st.vs = null;
    if (ro) ro.disconnect();
    var r = BY[st.rid], R0 = FILES[st.rid];
    var body = $('#rx-body');
    body.textContent = '';
    var avail = ORDER[r.level].filter(function (k) { return R0[k]; });
    if (avail.indexOf(st.ds) < 0) { st.ds = avail[0] || null; st.node = '0'; st.si = 1; }

    // 제목
    var head = el('div', 'rx-title');
    var crumb = el('p', 'crumb');
    var chain = chainOf(r);
    chain.forEach(function (c, i) {
      if (i) crumb.appendChild(document.createTextNode(' › '));
      if (i < chain.length - 1) { var a = el('a', null, c.name); a.href = '#analysis/' + c.id; crumb.appendChild(a); }
      else crumb.appendChild(el('span', null, c.name));
    });
    head.appendChild(crumb);
    head.appendChild(el('h3', null, fullName(r)));
    var kids = kidsOfRegion(r.id);
    head.appendChild(el('p', 'rx-meta', (isGroup(r) ? '5극3특 초광역권(' + r.members.map(function (m) { return BY[m].name; }).join('+') + ' 합산)' : SHORT_LEVEL[r.level] + (r.id === '32' || r.id === '35' || r.id === '39' ? ' · 5극3특의 특별자치도' : '')) + (kids.length ? ' · 하위 지역 ' + kids.length + '곳' : '') + ' · 자료 ' + avail.map(function (k) { return DS[k].name; }).join(', ')));
    body.appendChild(head);
    if (kids.length) {
      var chips = el('div', 'chips');
      chips.appendChild(el('span', 'chips-l', r.level === 0 || isGroup(r) ? '시도 바로가기' : '시군구 바로가기'));
      kids.forEach(function (k) { var a = el('a', null, k.name); a.href = '#analysis/' + k.id; chips.appendChild(a); });
      body.appendChild(chips);
    }
    tiles(body, r);
    spanBar(body);
    markTabs(r);
    mapCard(body, r);
    dongCard(body, r);
    compareCard(body, r);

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
      out.push(['국민연금 가입자', fmt(e), '명', (IDX.nps.ym || '').replace('-', '년 ') + '월 · 사업장 가입자' + (R0.nps.length > 1 ? ' · 새 구 합계' : '')]);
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
    body.appendChild(box);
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
      var top = withVal.slice(0, 15), money_ = D.unit[si] === '백만 원';
      var conv = function (x) { return money_ ? x / 100 : x; };
      var ax = axis(conv(top.length ? top[0].x : 1), 4);
      chartBox(c, function (box) {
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
      c.appendChild(el('p', 'note', lvl + ' ' + kids.length + '개 중 ' + (withVal.length > 15 ? '상위 15개만 그래프에 그렸습니다. ' : '') + (kids.some(function (k) { return k.deep; }) ? '막대나 표의 업종 이름을 누르면 아래 단계로 들어갑니다. ' : '') + (kids.some(function (k) { return k.x == null; }) ? '‘비공개’는 사업체가 적어 공표되지 않은 값입니다.' : '')));
    }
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
      return { cells: rowOf(k), on: i === 0, go: i > 0 && (st.lvl || kidsOf(b, k).length) ? function () { st.node = k; st.lvl = null; rerender('rx-ind'); } : null };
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
  }

  function trend(grid) {
    var r = BY[st.rid], ds = st.ds, D = DS[ds], b = block(st.rid, ds), rid0 = refId(ds), rb = block(rid0, ds);
    var allY = FILES[st.rid].years[ds], isRef = st.rid === rid0, ti0 = w0(allY), ti1 = endIdx(allY);
    var yrs = allY.slice(ti0, ti1 + 1);
    var cut = function (arr) { return arr ? arr.slice(ti0, ti1 + 1) : arr; };
    var c = card(grid, 'rx-trend', '추이: ' + kname(st.node, ds), (isRef ? '' : refName(ds) + josa(refName(ds)) + ' 견준 ') + '지수(첫해 = 100) · ' + yrs[0] + '~' + yrs[yrs.length - 1] + '년(분석 기간) · ' + D.name, true);
    legend(c, isRef ? [['line a', fullName(r)]] : [['line a', fullName(r)], ['line b', refName(ds)]]);
    var panels = D.series.map(function (s, i) {
      return { title: s, a: b[st.node] ? cut(b[st.node][i]) : [], b: isRef || !rb[st.node] ? null : cut(rb[st.node][i]), fmt: function (x) { return show(ds, i, x); } };
    });
    chartBox(c, function (box) { lines(box, panels, yrs, { aName: fullName(r), bName: refName(ds), aria: fullName(r) + ' ' + kname(st.node, ds) + ' 추이' }); });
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
    var c = card(grid, 'rx-port', '업종 포트폴리오', '가로 입지계수(' + yrs[yi] + '년), 세로 연평균 증가율의 ' + refName(ds) + josa(refName(ds)) + ' 차이(%p), 원 크기 ' + D.series[si] + ' · ' + kname(st.node, ds) + ' 하위 업종', true);
    if (items.length < 3) { c.appendChild(el('p', 'note', '이 단계에서는 비교할 업종이 3개보다 적어 그림을 그리지 않았습니다.')); return; }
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
    var r = BY[st.rid], ds = st.ds, D = DS[ds], si = st.si;
    var par = isGroup(r) ? 'kw' : r.level === 0 ? '00' : r.parent;
    var c = card(grid, 'rx-peer', '지역 비교: ' + kname(st.node, ds), (isGroup(r) ? '5극3특 8개 권역' : r.level === 2 ? BY[par].name + ' 안 시군구' : '17개 시도') + (st.node === '0' ? '의 ' + D.series[si] + ' · 업종을 고르면 입지계수로 견줍니다' : '의 입지계수(' + refName(ds) + ' 대비) · ' + D.series[si] + ' 기준'), true);
    var box = el('div'); c.appendChild(box);
    box.appendChild(el('p', 'note', '불러오는 중…'));
    get(cmpFile(ds, par, st.node)).then(function (cmp) {
      box.textContent = '';
      var rb = block(refId(ds), ds), yrs = FILES[refId(ds)].years[ds] || FILES[st.rid].years[ds], yi = yrs.length - 1;
      var nt = v(rb, '0', si, yi), nv = v(rb, st.node, si, yi);
      var gbsRoot = ds === 'gbs';
      var rows = Object.keys(cmp).map(function (id) {
        var d = cmp[id], x = d[st.node] ? d[st.node][si] : null, tot = d['0'] ? d['0'][si] : null;
        if (gbsRoot && tot == null) { tot = 0; Object.keys(d).forEach(function (k) { if (k.length === 1) tot += d[k][si] || 0; }); }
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
          var me = q.id === st.rid;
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
      // 전체 산업은 지역 안 비중이 늘 100%, 입지계수가 늘 1이라 두 칸을 뺀다
      var head = root ? ['지역', D.series[si] + '(' + D.unit[si] + ')', '순위'] : ['지역', D.series[si] + '(' + D.unit[si] + ')', '지역 안 비중(%)', '입지계수', '순위'];
      table(box, head, rows.map(function (q) {
        var cells = root ? [q.name, q.x == null ? '비공개' : fmt(q.x), rank[q.id] ? String(rank[q.id]) : '–']
          : [q.name, q.x == null ? '비공개' : fmt(q.x), q.x != null && q.tot ? fmt(q.x / q.tot * 100, 1) : '–', q.lq == null ? '–' : fmt(q.lq, 2), rank[q.id] ? String(rank[q.id]) : '–'];
        return { cells: cells, on: q.id === st.rid, go: q.id === st.rid ? null : function () { go(q.id); } };
      }));
      var foot = el('div', 'rx-foot'); box.appendChild(foot);
      csvButton(foot, (isGroup(r) ? '5극3특' : r.level === 2 ? BY[par].name : '시도') + '_비교_' + kname(st.node, ds) + '_' + yrs[yi], ['지역코드'].concat(head), function () {
        return rows.map(function (q) { return root ? [q.id, q.name, q.x, rank[q.id] || null] : [q.id, q.name, q.x, q.x != null && q.tot ? +(q.x / q.tot * 100).toFixed(2) : null, q.lq == null ? null : +q.lq.toFixed(3), rank[q.id] || null]; });
      });
      src(foot, '자료: ' + D.org + ' 「' + D.name + '」 ' + yrs[yi] + '년.');
    }).catch(function () { box.textContent = '비교 자료를 불러오지 못했습니다.'; });
  }

  function trade(grid) {
    var r = BY[st.rid], tr = FILES[st.rid].trade, N = FILES['00'].trade, ty = IDX.years.trade, ti = ty.length - 1;
    var isNat = st.rid === '00';
    function tot(t, i, k) { var s = 0; Object.keys(t.hs).forEach(function (h) { s += t.hs[h][k][i]; }); return s; }
    var ex = tot(tr, ti, 0), nex = tot(N, ti, 0);
    var items = Object.keys(tr.hs).map(function (h) {
      var x = tr.hs[h][0][ti], n = N.hs[h] ? N.hs[h][0][ti] : 0;
      return { h: h, name: tr.names[h] || h, x: x, rca: !isNat && x && n && ex && nex ? (x / ex) / (n / nex) : null, g: cagrW(tr.hs[h][0], ty), imp: tr.hs[h][1][ti] };
    }).sort(function (a, b) { return b.x - a.x; });
    var c = card(grid, 'rx-trade', '수출 품목', '관세청 시도별 품목별 수출입실적 · HS 2단위 · ' + ty[ti] + '년 수출액 상위 15개', true);
    if (!isNat) legend(c, [['a', '전국보다 수출 비중이 큰 품목(현시비교우위 1.0 이상)'], ['m', '그 밖']]);
    var top = items.filter(function (i) { return i.x > 0; }).slice(0, 15), ax = axis(top.length ? top[0].x / 1e3 : 1, 4);
    chartBox(c, function (box) {
      V.barChart(box, top.map(function (i) {
        return {
          label: i.name.length > 22 ? i.name.slice(0, 21) + '…' : i.name, value: i.x / 1e3, cls: isNat ? 'm-b' : i.rca != null && i.rca >= 1 ? 'm-a' : 'm-m',
          aria: i.name + ' ' + fmt(i.x / 1e3) + '백만 달러',
          tip: { title: i.name + ' (HS ' + i.h + ')', rows: [['수출액', fmt(i.x / 1e3) + '백만 달러'], ['수출 중 비중', fmt(i.x / ex * 100, 1) + '%'], isNat ? ['', ''] : ['현시비교우위', i.rca == null ? '–' : fmt(i.rca, 2)], ['연평균 증가율', i.g == null ? '–' : signed(i.g, 1) + '%']].filter(function (x) { return x[0]; }) }
        };
      }), { max: ax.max, ticks: ax.ticks, tickFmt: compact, valFmt: function (x) { return compact(x); }, aria: fullName(r) + ' 수출 상위 품목(백만 달러)' });
    });
    c.appendChild(el('p', 'note', '막대 단위는 백만 달러입니다. 현시비교우위(RCA)는 지역 수출에서 그 품목이 차지하는 비중을 전국 비중으로 나눈 값으로, 입지계수와 같은 방식입니다.'));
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
    table(c, head, rows, { page: 21 });
    if (zero) c.appendChild(el('p', 'note', '※ ' + ty[ti] + '년 수출·수입이 모두 0인 품목 ' + zero + '개는 표에서 뺐습니다(CSV에는 그대로 있습니다).'));
    var foot = el('div', 'rx-foot'); c.appendChild(foot);
    csvButton(foot, fullName(r) + '_수출품목_' + ty[0] + '_' + ty[ti], ['HS', '품목'].concat(head.slice(1)).concat(ty.map(function (y) { return y + '년 수출(천 달러)'; })).concat(['품목 공식 이름(관세청)']), function () {
      return items.map(function (i) { return row(i, true).concat(tr.hs[i.h][0]).concat([(tr.full || {})[i.h] || i.name]); });
    });
    src(foot, '자료: 관세청 「시도별 품목별 수출입실적」(공공데이터포털 오픈API), ' + ty[0] + '~' + ty[ti] + '년. 수출 신고 기준 시도라 본사 소재지 등에 따라 실제 생산지와 다를 수 있습니다.');
  }

  function firms(grid) {
    var r = BY[st.rid], R0 = FILES[st.rid];
    // 국민연금
    if (R0.nps && R0.nps.length) {
      var c = card(grid, 'rx-firms', '국민연금 가입 사업장', (IDX.nps.ym || '').replace('-', '년 ') + '월 · 가입자 3명 이상 법인, 10명 이상 개인사업장', true);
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
          if (unk) hold.appendChild(el('p', 'note warn', '업종 미상 ' + fmt(unk[1]) + '명(가입자의 ' + fmt(unk[1] / p.emp * 100, 1) + '%)은 그래프에서 제외했습니다. 업종코드가 신고되지 않은 사업장입니다.'));
          fixNote(hold, p.fix, ind.map(function (x) { return x[0]; }));
          hold.appendChild(el('p', 'note', npsCodeNote(ind.map(function (x) { return x[0]; }))));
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
            var foot = el('div', 'rx-foot'); tbox.appendChild(foot);
            csvButton(foot, fullName(r) + '_국민연금_법인_' + (IDX.nps.ym || ''), ['회사명', '업종(원자료)', '보정 업종', '가입자(명)', '신규(명)', '상실(명)', '가입 연도'], function () {
              return rows(q.value.trim()).map(function (x) { return [x[0], x[6] || x[1], x[6] ? x[1] : '', x[2], x[3], x[4], x[5]]; });
            });
            src(foot, '자료: 국민연금공단 「국민연금 가입 사업장 내역」(공공데이터포털). 개인사업장 이름은 싣지 않습니다. 가입자 수는 국민연금 가입자 기준이라 실제 직원 수와 다를 수 있습니다. ※ ' + FIX_MSG + '(CSV에는 원자료 업종과 보정 업종을 따로 둡니다). * 가입자 ' + fmt(HQ_N) + '명 이상: ' + NPS_HQ);
          }).catch(function () { tbox.textContent = '목록을 불러오지 못했습니다.'; });
        } else {
          hold.appendChild(el('p', 'note', '회사 목록은 시군구를 고르면 볼 수 있습니다.'));
          src(hold, '자료: 국민연금공단 「국민연금 가입 사업장 내역」(공공데이터포털).');
        }
      };
      drawNps();
    }
    // 상장기업
    if (R0.listed && R0.listed.length) {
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
      var c3 = card(grid, 'rx-listed', '시도별 상장기업 수', '본사 주소 기준 · 금융감독원 전자공시(DART)', true);
      var arr = Object.keys(R0.listed_by_sido).map(function (k) { return [k, R0.listed_by_sido[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
      var ax3 = axis(arr[0][1], 4);
      chartBox(c3, function (box) {
        V.barChart(box, arr.map(function (x) { return { label: BY[x[0]].name, value: x[1], cls: 'm-b', aria: BY[x[0]].name + ' ' + x[1] + '곳', tip: { title: BY[x[0]].name, rows: [['상장기업', fmt(x[1]) + '곳']] }, onClick: function () { go(x[0]); } }; }),
          { max: ax3.max, ticks: ax3.ticks, tickFmt: fmt, valFmt: fmt, aria: '시도별 상장기업 수' });
      });
    }
    // 등록공장
    if (R0.factory) {
      var F = R0.factory, c4 = card(grid, 'rx-factory', '등록공장 ' + fmt(F.n) + '곳', '한국산업단지공단 팩토리온 · 2024년 12월 말 등록 기준', true);
      var mini = el('div', 'stats rx-mini');
      [['등록공장', fmt(F.n), '곳'], ['법인 공장', fmt(F.corp), '곳'], ['산업단지 안', fmt(F.in_complex / F.n * 100, 0), '%']].forEach(function (t) {
        var s = el('div', 'stat'); s.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); vv.appendChild(el('small', null, t[2])); s.appendChild(vv); mini.appendChild(s);
      });
      c4.appendChild(mini);
      var subs = Object.keys(F.sub || {}).map(function (k) { return [k, F.sub[k]]; }).filter(function (x) { return BY[x[0]]; }).sort(function (a, b) { return b[1] - a[1]; });
      if (subs.length) {
        c4.appendChild(el('h5', null, r.level === 0 ? '시도별 등록공장' : '시군구별 등록공장'));
        var sl = subs.slice(0, 20), ax4 = axis(sl[0][1], 4);
        chartBox(c4, function (box) {
          V.barChart(box, sl.map(function (x) { return { label: BY[x[0]].name, value: x[1], cls: 'm-b', aria: BY[x[0]].name + ' ' + x[1] + '곳', tip: { title: BY[x[0]].name, rows: [['등록공장', fmt(x[1]) + '곳'], ['비중', fmt(x[1] / F.n * 100, 1) + '%']] }, onClick: function () { go(x[0]); } }; }),
            { max: ax4.max, ticks: ax4.ticks, tickFmt: compact, valFmt: fmt, aria: '하위 지역별 등록공장 수' });
        });
      }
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
    var c = card(grid, 'rx-kpi', '분석지표: ' + kname(st.node, ds), D.series[si] + ' 기준 · 입지계수·점유율 ' + y1 + '년 · 변이할당과 증가율 ' + y0 + '~' + y1 + '년 · ' + refName(ds) + josa(refName(ds)) + ' 비교', true);
    if (!kids.length) { c.appendChild(el('p', 'note', '아래 단계 업종이 없어 지표를 계산하지 않았습니다.')); return; }
    var E0 = v(rb, '0', si, i0), E1 = v(rb, '0', si, yi), G = E0 && E1 ? E1 / E0 - 1 : null;
    var tot = v(b, st.node, si, yi), ntot = v(rb, st.node, si, yi);
    var rows = kids.map(function (k) {
      var e0 = v(b, k, si, i0), e1 = v(b, k, si, yi), n0 = v(rb, k, si, i0), n1 = v(rb, k, si, yi);
      var g = n0 && n1 != null ? n1 / n0 - 1 : null, rr = e0 && e1 != null ? e1 / e0 - 1 : null;
      var o = { k: k, e0: e0, e1: e1, lq0: lq(b, rb, k, si, i0), lq1: lq(b, rb, k, si, yi), share: n1 && e1 != null ? e1 / n1 * 100 : null,
        gr: cagrW(b[k][si], yrs), gn: rb[k] ? cagrW(rb[k][si], yrs) : null };
      if (e0 != null && e1 != null && g != null && G != null && rr != null) { o.ns = e0 * G; o.im = e0 * (g - G); o.rs = e0 * (rr - g); o.dd = e1 - e0; }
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
    var rsTot = rows.reduce(function (t, o) { return t + (o.rs || 0); }, 0), imTot = rows.reduce(function (t, o) { return t + (o.im || 0); }, 0);
    var mini = el('div', 'stats rx-mini rx-kpis');
    [['특화 업종', fmt(spec), '개', '입지계수 1.25 이상·비중 1% 이상'], ['특화지수', fmt(kru, 2), '', '0이면 ' + refName(ds) + josa(refName(ds)) + ' 구조가 같음(최대 2)'],
      ['다양성', div == null ? '–' : fmt(div, 2), '', '1에 가까울수록 고르게 분산'], ['집중도(HHI)', fmt(hhi * 10000), '', refName(ds) + ' ' + fmt(refH * 10000) + ' · ' + LEVEL_OF(kids) + ' ' + have.length + '개 기준'],
      ['산업구조효과', signed(Math.round(imTot)), D.unit[si], '업종 구성 덕분에 늘거나 준 몫 · ' + LEVEL_OF(kids) + ' 업종별 합'], ['지역할당효과', signed(Math.round(rsTot)), D.unit[si], '같은 업종 전국보다 더 늘거나 준 몫 · ' + LEVEL_OF(kids) + ' 업종별 합']].forEach(function (t) {
      var s = el('div', 'stat'); s.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s.appendChild(vv); s.appendChild(el('div', 'd', t[3])); mini.appendChild(s);
      if (t[0] === '집중도(HHI)') s.id = 'rx-hhi';
    });
    c.appendChild(mini);
    // 집중도는 정해진 기준선 대신 같은 단위 지역끼리 견준 순위로 읽는다
    (function () {
      if (r.level === 0 && !isGroup(r)) return;
      var par = isGroup(r) ? 'kw' : r.level === 1 ? '00' : r.parent, ks = have.map(function (o) { return o.k; });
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
        var k = 0; hs.forEach(function (x, i) { if (x.id === st.rid) k = i + 1; });
        var tile = document.getElementById('rx-hhi'); if (!tile || !k) return;
        var who = isGroup(r) ? hs.length + '개 권역' : r.level === 1 ? hs.length + '개 시도' : BY[par].name + ' ' + hs.length + '개 시군구';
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
        return { label: nm, value: o.rs, tip: { title: nm + ' (' + kcode(o.k) + ')', rows: [['실제 증감', signed(Math.round(o.dd)) + D.unit[si]], ['국가성장효과', signed(Math.round(o.ns))], ['산업구조효과', signed(Math.round(o.im))], ['지역할당효과', signed(Math.round(o.rs))]] },
          onClick: kidsOf(b, o.k).length ? function () { st.node = o.k; rerender('rx-kpi'); } : null };
      }), { fmt: function (x) { return signed(Math.round(x)); }, aria: '업종별 지역할당효과' }); });
      c.appendChild(el('p', 'note', '실제 증감 = 국가성장효과(전국 전체가 자란 만큼) + 산업구조효과(그 업종이 전국에서 자란 정도) + 지역할당효과(이 지역만의 몫). 아래 단계 업종별로 계산하므로, 같은 업종이라도 어느 단계로 나눴느냐에 따라 합계가 달라집니다. ' + (ss.length > 16 ? '위아래 8개씩만 그렸고 전체는 표에 있습니다.' : '')));
    }
    var head = ['업종(코드)', '입지계수 ' + y0, '입지계수 ' + y1, refName(ds) + ' 내 점유율(%)', '지역 증가율(%)', refName(ds) + ' 증가율(%)', '격차(%p)', '실제 증감', '국가성장효과', '산업구조효과', '지역할당효과'];
    if (ds === 'mmc') head.push('1인당 부가가치(백만 원)', '부가가치율(%)', '사업체당 종사자(명)');
    function f2(x, d) { return x == null || !isFinite(x) ? '–' : fmt(x, d); }
    function sg(x, d) { return x == null || !isFinite(x) ? '–' : signed(x, d); }
    var sorted = rows.slice().sort(function (a, b2) { return (b2.e1 || -1) - (a.e1 || -1); });
    table(c, head, sorted.map(function (o) {
      var cells = [kname(o.k, ds) + ' (' + kcode(o.k) + ')', f2(o.lq0, 2), f2(o.lq1, 2), f2(o.share, 1), sg(o.gr, 1), sg(o.gn, 1), sg(o.gr != null && o.gn != null ? o.gr - o.gn : null, 1),
        sg(o.dd == null ? null : Math.round(o.dd)), sg(o.ns == null ? null : Math.round(o.ns)), sg(o.im == null ? null : Math.round(o.im)), sg(o.rs == null ? null : Math.round(o.rs))];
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
  }

  /* 0을 가운데 둔 가로 막대 */
  function divBars(box, items, o) {
    V.fresh(box);
    var W = box.clientWidth; if (!W) return;
    var narrow = W < 560, labelW = narrow ? 0 : Math.min(W * 0.34, Math.max.apply(null, items.map(function (i) { return V.tw(i.label); })) + 14);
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
  function metricOf(cmpRow, root, nb, m, yrsDs) {
    // cmpRow/root: [마지막 해 계열값..., 5개년 첫해 종사자]
    var last = yrsDs.length - 1, i0 = w0(yrsDs);
    var x = cmpRow ? cmpRow[m.si] : null, t = root ? root[m.si] : null;
    var n = v(nb, m.node, m.si, last), nt = v(nb, '0', m.si, last);
    var lqv = x != null && t && n && nt ? (x / t) / (n / nt) : null;
    var ser = cmpRow ? cmpRow[cmpRow.length - 1] : null, ie = endIdx(yrsDs), e1 = ser && ser.length ? ser[ie] : null, e0 = ser && ser.length ? ser[i0] : null;
    var g = e0 > 0 && e1 > 0 && yrsDs[ie] > yrsDs[i0] ? (Math.pow(e1 / e0, 1 / (yrsDs[ie] - yrsDs[i0])) - 1) * 100 : null;
    return { x: x, t: t, lq: lqv, g: g, e1: e1 };
  }
  function gbsRoot(d) {
    if (d['0']) return d['0'];
    var out = null;
    Object.keys(d).forEach(function (k) {
      if (k.length !== 1) return;
      var r = d[k];
      if (!out) out = r.map(function (x) { return Array.isArray(x) ? x.map(function () { return 0; }) : 0; });
      r.forEach(function (x, i) { if (Array.isArray(x)) x.forEach(function (y, j) { out[i][j] += y || 0; }); else out[i] += x || 0; });
    });
    return out;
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
    var yrsDs = IDX.years[m.ds], last = yrsDs.length - 1;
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
        var gl = el('div', 'legend'); geo.grp.forEach(function (g) { var s = el('span'); s.appendChild(el('i', 'g' + GCOL[g.id])); s.appendChild(document.createTextNode(BY[g.id] ? (isGroup(BY[g.id]) ? BY[g.id].name : BY[g.id].short) : g.id)); gl.appendChild(s); });
        left.appendChild(gl);
      } else {
        var mb = el('div', 'map-box'); stage.appendChild(mb);
        drawMap(mb, { w: geo.w, h: geo.h, inset: geo.inset, items: geo.items.filter(function (it) { return BY[it.id]; }).map(function (it) {
          var o = vals[it.id], nm = BY[it.id].name, mine = it.id === st.rid;
          return { id: it.id, d: it.d, x: it.x, y: it.y, label: nm, cls: 'ch-' + cls(o), current: mine, aria: fullName(BY[it.id]) + ' 분석으로 이동',
            tip: function () { return { title: fullName(BY[it.id]), rows: tipRows(o) }; }, onClick: mine ? null : function () { go(it.id); } };
        }) });
      }
      src(wrap, '지도: 통계청 통계지리정보서비스(SGIS) 행정동 경계(공공누리 제1유형)를 vuski/admdongkor가 가공한 자료(CC BY 4.0, 2025년 12월 기준)로 시군구·시도를 묶어 그렸습니다. ' + (lvl0 ? '왼쪽 권역 색은 구분용이며 값은 지역에 올리면 나옵니다.' : '울릉군·옹진군은 위치를 옮겨 점선 상자에 넣었습니다.'));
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
    // 이름표: 화면 크기에 맞춰 글자 크기를 정하고, 너무 작은 지역은 이름을 숨긴다(휴대폰은 조금 크게)
    var narrow = (box.clientWidth || 500) < 560, px = narrow ? 12.5 : 11.5;
    var k2 = m.w / (box.clientWidth || 500), fs = px * k2, placed = [];
    // 칠한 색이 진하면 흰 글자, 옅으면 검은 글자로(테마와 상관없이 글자가 바탕에 묻히지 않게)
    var lumCache = {};
    function darkFill(el2) {
      var f = getComputedStyle(el2).fill || '', k = f;
      if (lumCache[k] != null) return lumCache[k];
      var mm = f.match(/\d+(\.\d+)?/g), L = 1;
      if (mm && mm.length >= 3) { var c = mm.slice(0, 3).map(function (x) { x = +x / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
      return (lumCache[k] = L < 0.28);
    }
    nodes.map(function (n) { var bb = n[0].getBBox(); return { n: n, bb: bb, a: bb.width * bb.height }; })
      .sort(function (p, q) { return (q.n[1].current ? 1e12 : q.a) - (p.n[1].current ? 1e12 : p.a); })
      .forEach(function (o) {
        var it = o.n[1]; if (it.x == null) return;
        var tw = V.tw(it.label, px, 600) * k2, y = it.y + (it.current ? -14 : 0);
        if (!it.current && (o.bb.width < tw * 0.62 || o.bb.height < fs * 0.9)) return;
        var rc = [it.x - tw / 2 - 2 * k2, y - fs * 0.75, it.x + tw / 2 + 2 * k2, y + fs * 0.35];
        if (!it.current && placed.some(function (p) { return !(rc[2] < p[0] || rc[0] > p[2] || rc[3] < p[1] || rc[1] > p[3]); })) return;
        placed.push(rc);
        var t = T(labs, it.x, y + fs * 0.35, it.label, 'm-lab' + (it.current ? ' cur' : '') + (darkFill(o.n[0]) ? ' on-dark' : ' on-light'), 'middle');
        t.setAttribute('font-size', fs.toFixed(1));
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
      : '#analysis/' + st.rid + (st.cmp && st.cmp.length > 1 ? '/c=' + st.cmp.filter(function (id) { return id !== st.rid; }).join(',') : '');
    try { history.replaceState(null, '', h); } catch (e) { /* 주소만 못 바꿀 뿐 */ }
  }
  function compareCard(body, r) {
    if (r.level === 0) return;
    var c = el('section', 'chart-card wide rx-cmp'); c.id = 'rx-cmp'; body.appendChild(c);
    var h = el('div', 'card-top'); h.appendChild(el('h4', null, '경쟁 지역 비교')); c.appendChild(h);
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
    var shown = codes.slice(0, st.clv >= 4 ? 30 : 40);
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
    var lg = el('div', 'legend'); ['0.5 미만', '0.5~0.8', '0.8~0.95', '0.95~1.05', '1.05~1.25', '1.25~2', '2 이상'].forEach(function (t, i) { var s2 = el('span'); s2.appendChild(el('i', 'ch-' + DIV_CLS[i])); s2.appendChild(document.createTextNode(t)); lg.appendChild(s2); });
    hold.appendChild(lg);
    if (codes.length > shown.length) hold.appendChild(el('p', 'note', '고른 지역 종사자 합계가 큰 ' + shown.length + '개 업종만 표에 넣었습니다(전체 ' + codes.length + '개는 CSV).'));

    // 3) 5개년 추이 겹쳐 보기
    var node = st.node !== '0' && rb[st.node] ? st.node : '0';
    hold.appendChild(el('h5', null, '종사자 추이(첫해 = 100): ' + kname(node, ds) + ' · ' + yrs[i0] + '~' + yrs[last] + '년(분석 기간)'));
    var lb = el('div', 'chart'); hold.appendChild(lb);
    var series = ids.map(function (id, i) { return { name: names[i], cls: 'c' + (i + 1), raw: (block(id, ds)[node] ? block(id, ds)[node][1] : yrs.map(function () { return null; })).slice(i0, last + 1) }; });
    series.push({ name: '전국', cls: 'nat', raw: rb[node][1].slice(i0, last + 1) });
    var ySub = yrs.slice(i0, last + 1);
    lb._draw = function () { multiLines(lb, series, ySub); }; requestAnimationFrame(function () { lb._w = lb.clientWidth; lb._draw(); }); if (ro) ro.observe(lb);

    var foot = el('div', 'rx-foot'); hold.appendChild(foot);
    csvButton(foot, '경쟁지역비교_' + names.join('_') + '_' + D.name, ['구분'].concat(names), function () { return rowsCsv; });
    csvButton(foot, '경쟁지역비교_입지계수_' + names.join('_'), ['코드', '업종'].concat([].concat.apply([], names.map(function (n) { return [n + ' 종사자', n + ' 입지계수']; }))), function () {
      return codes.map(function (k) { var o = [kcode(k), kname(k, ds)]; ids.forEach(function (id, i) { var l = lq(bl[i], rb, k, 1, last); o.push(val(bl[i], k, 1, last), l == null ? null : +l.toFixed(3)); }); return o; });
    }).textContent = '입지계수 CSV';
    src(foot, '자료: ' + D.org + ' 「' + D.name + '」 ' + yrs[0] + '~' + yrs[last] + '년, 국민연금공단, 한국산업단지공단. 추천 지역은 ' + yrs[last] + '년 고용노동부 업종별 종사자 비중이 가장 비슷한(코사인 유사도) 곳입니다.');
  }
  function multiLines(box, series, years) {
    V.fresh(box);
    var W = box.clientWidth; if (!W) return;
    var H = 260, L = 40, R = 96, Tp = 14, B = 24;
    function idx(a) { var b0 = null; return a.map(function (x) { if (x == null || x <= 0) return null; if (b0 == null) b0 = x; return x / b0 * 100; }); }
    series.forEach(function (s) { s.ix = idx(s.raw); });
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
      for (var i = s.ix.length - 1; i >= 0; i--) if (s.ix[i] != null) { S('circle', { cx: X(i), cy: Y(s.ix[i]), r: 4, 'class': 'mdot ' + s.cls }, svg); ends.push({ y: Y(s.ix[i]), x: X(i), t: s.name + ' ' + fmt(s.ix[i], 1) }); break; }
    });
    ends.sort(function (a, b) { return a.y - b.y; });
    for (var k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 13) ends[k].y = ends[k - 1].y + 13;
    ends.forEach(function (e) { T(svg, W - R + 8, e.y + 4, e.t, 'ink'); });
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
    markTabs({ id: 'vs-' + kind, level: -1 });
    var c = el('section', 'chart-card wide rx-cmp'); c.id = 'rx-cmp'; body.appendChild(c);
    var hold = el('div', 'rx-cmp-body'); c.appendChild(hold);
    hold.appendChild(el('p', 'note', '불러오는 중…'));
    Promise.all(ids.map(function (id) { return FILES[id] || region(id); })).then(function () { st.cmp = ids; setCmpHash(); drawCompare(hold, ids); })
      .catch(function (e) { hold.textContent = '비교 자료를 불러오지 못했습니다. (' + e.message + ')'; });
    document.title = (kind === 'sido' ? '광역 단위 비교분석' : '시군 단위 비교분석') + ' · 박종혁의 지역산업 통계분석';
  }


  /* ───── 분석 기간(1~20년) ───── */
  function spanBar(body) {
    var R0 = FILES[st.rid] || {}, all = {};
    ['est', 'mmc', 'moel', 'gbs', 'trade'].forEach(function (k) { if (R0[k] || (st.page === '5g3t' && k !== 'gbs')) (IDX.years[k] || []).forEach(function (y) { all[y] = 1; }); });
    var ys = Object.keys(all).map(Number).sort(function (a, b) { return a - b; });
    if (!ys.length) return;
    var yMax = ys[ys.length - 1], end = st.y1 && st.y1 <= yMax ? st.y1 : yMax;
    var start = st.y0 || Math.max(ys[0], end - st.span);
    var wrap = el('div', 'rx-spanbox'); wrap.id = 'rx-span';
    var row = el('div', 'rx-span');
    row.appendChild(el('span', 'rx-lvl-l', '분석 기간'));
    var s0 = el('select'), s1 = el('select'); s0.setAttribute('aria-label', '시작 연도'); s1.setAttribute('aria-label', '끝 연도');
    ys.forEach(function (y) { s0.appendChild(new Option(y + '년', y)); s1.appendChild(new Option(y + '년', y)); });
    s0.value = String(start); s1.value = String(end);
    function apply(y0, y1) {
      if (y0 > y1) { var t = y0; y0 = y1; y1 = t; }
      st.y1 = y1 === yMax ? null : y1; st.y0 = y0; st.span = Math.max(1, y1 - y0);
      rerender('rx-span');
    }
    s0.addEventListener('change', function () { apply(+s0.value, +s1.value); });
    s1.addEventListener('change', function () { apply(+s0.value, +s1.value); });
    var l0 = el('label', 'rx-sel short'); l0.appendChild(s0); row.appendChild(l0);
    row.appendChild(el('span', 'rx-lvl-l', '~'));
    var l1 = el('label', 'rx-sel short'); l1.appendChild(s1); row.appendChild(l1);
    var quick = el('div', 'rx-seg'); quick.setAttribute('role', 'group'); quick.setAttribute('aria-label', '최근 기간 바로 고르기');
    [1, 3, 5, 10, 20].forEach(function (n) {
      var b = el('button', null, '최근 ' + n + '년'); b.type = 'button';
      var can = end - n >= ys[0];
      b.setAttribute('aria-pressed', can && start === end - n ? 'true' : 'false');
      if (!can) { b.disabled = true; b.title = ys[0] + '년부터 자료가 있어 고를 수 없습니다'; }
      b.addEventListener('click', function () { st.y1 = null; st.y0 = null; st.span = n; rerender('rx-span'); });
      quick.appendChild(b);
    });
    row.appendChild(quick);
    wrap.appendChild(row);
    var yr = function (k) { var y = IDX.years[k] || []; if (!y.length || !(R0[k] || st.page === '5g3t')) return null; var i0 = w0(y), i1 = endIdx(y); return (DS[k] ? DS[k].name : '수출') + ' ' + y[i0] + '→' + y[i1]; };
    var txt = ['est', 'mmc', 'moel', 'gbs', 'trade'].map(yr).filter(Boolean).join(' · ');
    wrap.appendChild(el('p', 'note', '증가율·변이할당·입지계수 변화·표의 연도 칸이 이 기간으로 바뀝니다. 지금: ' + txt + '. 자료마다 있는 해가 달라 고른 기간 밖은 있는 해까지만 씁니다(지도와 지역 비교 막대는 마지막 해 기준).'));
    body.appendChild(wrap);
  }

  /* ───── 스마트 분석(검색) ───── */
  var SMART_EX = ['구미 반도체', '경북 자동차부품', '포항 1차금속', '대구 의료기기', '구미 창원 평택 비교', '이차전지', '대경권 로봇', '경산 제조업'];
  function norm(t) { return (t || '').replace(/\s+/g, '').toLowerCase(); }
  function findRegions(q) {
    var out = [], nq = norm(q);
    IDX.regions.forEach(function (r) {
      var names = [r.name, r.short, fullName(r), r.name.replace(/(특별자치시|특별자치도|특별시|광역시|도|시|군|구)$/, '')].filter(Boolean).map(norm);
      names.forEach(function (n) { if (n.length >= 2 && nq.indexOf(n) >= 0) out.push([r, n.length]); });
    });
    out.sort(function (a, b) { return b[1] - a[1]; });
    var seen = {}, res = [];
    out.forEach(function (o) { var r = o[0]; if (seen[r.id]) return; if (r.level === 2 && res.some(function (x) { return x.level === 1 && x.id === r.parent; }) === false && nq.indexOf(norm(r.name.replace(/(시|군|구)$/, ''))) < 0) return; seen[r.id] = 1; res.push(r); });
    // 같은 이름이 겹치면(예: '중구') 앞에 시도가 함께 적힌 것만 남긴다
    return res.filter(function (r) { if (r.level !== 2) return true; var dup = IDX.regions.filter(function (x) { return x.level === 2 && x.name === r.name; }).length > 1; return !dup || res.some(function (x) { return x.id === r.parent; }) || nq.indexOf(norm(fullName(r))) >= 0; })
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
        if (k === '0') return;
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
  function renderSmart(q) {
    st.page = 'smart';
    if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: 'smart', level: -1 });
    var head = el('div', 'rx-title');
    head.appendChild(el('p', 'crumb', '지역산업 분석 › 스마트 분석'));
    head.appendChild(el('h3', null, '스마트 분석'));
    head.appendChild(el('p', 'rx-meta', '지역과 업종을 말하듯이 적으면 맞는 분석 화면을 찾아 드립니다. 지역을 둘 이상 적으면 비교분석으로 이어집니다.'));
    body.appendChild(head);
    var box = el('div', 'smart-box'), inp = el('input'); inp.type = 'search'; inp.value = q || ''; inp.placeholder = '예: 구미 반도체, 경북 자동차부품, 구미 창원 평택 비교'; inp.setAttribute('aria-label', '스마트 분석 검색어');
    var btn = el('button', 'btn primary', '분석하기'); btn.type = 'button';
    box.appendChild(inp); box.appendChild(btn); body.appendChild(box);
    var ex = el('div', 'chips'); ex.appendChild(el('span', 'chips-l', '이렇게 찾아보세요'));
    SMART_EX.forEach(function (t) { var a = el('button', 'chip-btn', t); a.type = 'button'; a.addEventListener('click', function () { inp.value = t; run(); }); ex.appendChild(a); });
    body.appendChild(ex);
    var out = el('div', 'smart-out'); body.appendChild(out);
    function run() {
      var text = inp.value.trim();
      try { history.replaceState(null, '', '#analysis/smart' + (text ? '/' + encodeURIComponent(text) : '')); } catch (e) { /* 무시 */ }
      out.textContent = '';
      if (!text) return;
      var regs = findRegions(text), inds = findIndustries(text, regs), nt = norm(text);
      var cxHits = get('cx/index.json').then(function (ix) { return ix.map(function (x, i) { return [i, x]; }).filter(function (p) { var nm = norm(p[1][0]); return nt.length >= 2 && (nm.indexOf(nt) >= 0 || nt.indexOf(nm.replace(/(국가|일반|농공|도시첨단)?산업단지$/, '')) >= 0 && nm.replace(/(국가|일반|농공|도시첨단)?산업단지$/, '').length >= 2); }).slice(0, 4); });
      var pos = function (r) { var c = [r.name, r.short, r.name.replace(/(특별자치시|특별자치도|특별시|광역시|도|시|군|구)$/, '')].filter(Boolean).map(function (x) { return nt.indexOf(norm(x)); }).filter(function (i) { return i >= 0; }); return c.length ? Math.min.apply(null, c) : 999; };
      regs.sort(function (a, b) { return pos(a) - pos(b); });
      var want = Promise.all(regs.map(function (r) { return FILES[r.id] || region(r.id); }));
      Promise.all([want, cxHits]).then(function (res) {
        var list = el('div', 'smart-list'); out.appendChild(list);
        var cxs = res[1] || [];
        var seenItem = {};
        function item(title, desc, onGo) {
          if (seenItem[title]) return; seenItem[title] = 1;
          var a = el('button', 'smart-item'); a.type = 'button';
          a.appendChild(el('b', null, title)); a.appendChild(el('span', null, desc));
          a.addEventListener('click', onGo); list.appendChild(a);
        }
        var code = inds[0] || null;
        cxs.forEach(function (p) { item(p[1][0] + ' (산업단지)', '등록공장 ' + fmt(p[1][2]) + '곳 · 많은 생산품: ' + p[1][4].slice(0, 4).join(', '), function () { location.hash = 'analysis/cx/' + p[0]; }); });
        if (regs.length >= 2) {
          var lvl = regs.every(function (r) { return r.level === 2; }) ? 'sgg' : 'sido';
          var ok = regs.filter(function (r) { return lvl === 'sgg' ? r.level === 2 : r.level === 1; }).slice(0, 6);
          item(ok.map(function (r) { return r.name; }).join(' · ') + ' 비교분석', (code ? kname(code, 'est') + ' 추이와 ' : '') + '핵심지표·업종별 입지계수·추이를 나란히 봅니다.', function () {
            if (code) { var b = bestDs(ok[0], code); st.node = b.node; } st.cmp = null; location.hash = 'analysis/vs-' + lvl + '/' + ok.map(function (r) { return r.id; }).join(',');
          });
        }
        regs.slice(0, 4).forEach(function (r) {
          if (code) inds.slice(0, 3).forEach(function (k) {
            var b = bestDs(r, k);
            if (!b.ds) return;
            item(fullName(r) + ' · ' + kname(b.node, b.ds) + (b.node === '0' ? '' : ' (' + kcode(b.node) + ')'), DS[b.ds].name + ' 기준 입지계수·증가율·변이할당·지역 비교' + (b.exact ? '' : ' — ' + kname(k, 'est') + '은 이 지역 단위에서 공표되지 않아 상위 업종으로 보여 줍니다'), function () {
              st.ds = b.ds; st.node = b.node; st.lvl = null; st.mm = 'lq'; go(r.id);
            });
          });
          item(fullName(r) + ' 전체 분석', '산업 구조·분석지표·추이·수출·기업·지도', function () { st.node = '0'; st.lvl = null; go(r.id); });
        });
        if (!regs.length && code) inds.slice(0, 5).forEach(function (k) {
          item(kname(k, 'est') + ' (' + kcode(k) + ') — 전국 지도와 17개 시도 비교', '어느 시도에 이 업종이 모여 있는지 입지계수 지도로 봅니다.', function () { st.ds = 'est'; st.node = k; st.lvl = null; st.mm = 'lq'; go('00'); });
          var sggOk = bestDs({ id: '37050', level: 2 }, k);
          if (sggOk.ds && (sggOk.node === k)) item(kname(k, 'est') + ' — 시군구 지도', '시군구별로 이 업종이 모인 곳을 봅니다(경상북도 지도부터).', function () { st.ds = sggOk.ds; st.node = k; st.mm = 'lq'; go('37'); });
        });
        if (!list.children.length) out.appendChild(el('p', 'note', '찾는 지역이나 업종을 알아보지 못했습니다. 시군구 이름(예: 구미)이나 업종 이름(예: 반도체, 자동차)을 넣어 보세요.'));
      });
    }
    btn.addEventListener('click', run);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); run(); } });
    document.title = '스마트 분석 · 박종혁의 지역산업 통계분석';
    if (q) run(); else inp.focus();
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
    m = t.match(/최근\s*(\d{1,2})\s*년/); if (m) return { span: +m[1] };
    m = t.match(/(20\d{2})\s*년/); if (m) return { y1: +m[1] };
    return {};
  }
  function ipDs(r, code) {
    var cand = r.level === 2 ? ['moel', 'gbs', 'mmc'] : ['est', 'mmc', 'moel'];
    for (var c = code; c != null; c = parentOf(c)) {
      for (var i = 0; i < cand.length; i++) { var b = block(r.id, cand[i]); if (b && b[c]) return { ds: cand[i], node: c, exact: c === code }; }
      if (c === '0') break;
    }
    return null;
  }
  function ipName(r) { return r.id === '00' ? '전국' : fullName(r); }
  function pc(x) { return fmt(x, 1) + '%'; }
  function seriesOf(row) { return row ? row[row.length - 1] : null; }

  // 한 지역·한 업종의 수치를 모두 계산한다. 비동기: 비교 순위·지역 분포 파일을 함께 읽는다
  function ipCalc(r, code, yq) {
    var pick = ipDs(r, code);
    if (!pick) return Promise.resolve(null);
    var ds = pick.ds, node = pick.node, ref = refId(ds), ys = IDX.years[ds];
    return (FILES[ref] ? Promise.resolve() : region(ref)).then(function () {
      var b = block(r.id, ds), rb = block(ref, ds), i, i1 = ys.length - 1, i0;
      if (yq.y1) { i1 = 0; for (i = ys.length - 1; i >= 0; i--) if (ys[i] <= yq.y1) { i1 = i; break; } }
      while (i1 > 0 && v(b, node, 1, i1) == null) i1--;
      if (yq.y0) { i0 = i1; for (i = 0; i <= i1; i++) if (ys[i] >= yq.y0) { i0 = i; break; } } else i0 = Math.max(0, i1 - (yq.span || 5));
      while (i0 < i1 && (v(b, node, 1, i0) == null || !v(b, node, 1, i0))) i0++;
      var o = { r: r, code: code, ds: ds, node: node, exact: pick.exact, ref: ref, refName: ref === '00' ? '전국' : BY[ref].name, ys: ys, i0: i0, i1: i1, Y0: ys[i0], Y1: ys[i1],
        name: kname(node, ds), req: yq };
      o.e1 = v(b, node, 1, i1); o.e0 = v(b, node, 1, i0); o.n1 = v(b, node, 0, i1); o.t1 = v(b, '0', 1, i1);
      o.nE1 = v(rb, node, 1, i1); o.nE0 = v(rb, node, 1, i0); o.nT1 = v(rb, '0', 1, i1); o.nT0 = v(rb, '0', 1, i0);
      o.isRef = r.id === ref;
      if (o.e1 != null && o.nE1) o.natSh = o.e1 / o.nE1 * 100;
      if (o.e1 != null && o.t1) o.regSh = o.e1 / o.t1 * 100;
      if (o.nE1 && o.nT1) o.refSh = o.nE1 / o.nT1 * 100;
      o.lq1 = lq(b, rb, node, 1, i1); o.lq0 = lq(b, rb, node, 1, i0);
      var yrs = o.Y1 - o.Y0;
      if (yrs > 0 && o.e0 > 0 && o.e1 > 0) o.cg = (Math.pow(o.e1 / o.e0, 1 / yrs) - 1) * 100;
      if (yrs > 0 && o.nE0 > 0 && o.nE1 > 0) o.ncg = (Math.pow(o.nE1 / o.nE0, 1 / yrs) - 1) * 100;
      if (yrs > 0 && o.e0 > 0 && o.nE0 > 0 && o.nT0 > 0 && node !== '0' && !o.isRef) {
        var G = o.nT1 / o.nT0 - 1, g = o.nE1 / o.nE0 - 1, rr = o.e1 / o.e0 - 1;
        o.ss = { ns: o.e0 * G, im: o.e0 * (g - G), rs: o.e0 * (rr - g), d: o.e1 - o.e0, r: rr, g: g };
      }
      // 하위 업종
      o.kids = kidsOf(b, node).map(function (k) { return [k, v(b, k, 1, i1)]; }).filter(function (x) { return x[1] != null && x[1] > 0; }).sort(function (a, c) { return c[1] - a[1]; });
      // 제조업 생산성(광업·제조업조사)
      if (node.charAt(0) === 'C' && FILES[r.id].mmc) {
        var mb = block(r.id, 'mmc'), mrb = block('00', 'mmc'), mc = null;
        for (var c = node; c && c !== '0'; c = parentOf(c)) if (mb[c] && mrb[c]) { mc = c; break; }
        if (mc) {
          var my = IDX.years.mmc, mi = my.length - 1;
          for (i = my.length - 1; i >= 0; i--) if (my[i] <= o.Y1 && v(mb, mc, 2, i) != null) { mi = i; break; }
          o.mmc = { node: mc, name: kname(mc, 'mmc'), Y: my[mi], e: v(mb, mc, 1, mi), ship: v(mb, mc, 2, mi), va: v(mb, mc, 3, mi), nE: v(mrb, mc, 1, mi), nShip: v(mrb, mc, 2, mi), nVa: v(mrb, mc, 3, mi) };
        }
      }
      // 수출(시도·권역·전국): 업종별 수출은 없어 전체 산업·제조업일 때만
      if ((node === '0' || node === 'C') && FILES[r.id].trade && r.level < 2) {
        var tr = FILES[r.id].trade, N0 = FILES['00'].trade, ty = IDX.years.trade, ti = ty.length - 1, ts = Math.max(0, ti - 5);
        var sumT = function (t, k) { var s = 0; Object.keys(t.hs).forEach(function (h) { s += t.hs[h][0][k] || 0; }); return s; };
        var top = Object.keys(tr.hs).map(function (h) { return [h, tr.hs[h][0][ti] || 0]; }).sort(function (a, c) { return c[1] - a[1]; }).slice(0, 3);
        o.trade = { Y: ty[ti], Ys: ty[ts], x: sumT(tr, ti), xs: sumT(tr, ts), n: sumT(N0, ti), ns: sumT(N0, ts), top: top.map(function (t) { return [tr.names[t[0]] || t[0], t[1]]; }) };
      }
      var jobs = [];
      // 같은 단위 지역 가운데 순위
      var par = isGroup(r) ? 'kw' : r.level === 1 ? '00' : r.level === 2 ? r.parent : null;
      if (par && !(ds === 'gbs' && r.level !== 2)) jobs.push(get(cmpFile(ds, par, node)).then(function (cmp) {
        var rows = [];
        Object.keys(cmp).forEach(function (id) {
          var d = cmp[id], se = seriesOf(d[node]); if (!se || se[i1] == null) return;
          var tot = d['0'] ? seriesOf(d['0'])[i1] : Object.keys(d).filter(function (k) { return k.length === 1; }).reduce(function (s, k) { var x = seriesOf(d[k]); return s + (x && x[i1] != null ? x[i1] : 0); }, 0);
          rows.push({ id: id, e: se[i1], s: tot ? se[i1] / tot : null });
        });
        var byE = rows.slice().sort(function (a, c) { return c.e - a.e; }), byS = rows.filter(function (x) { return x.s != null; }).sort(function (a, c) { return c.s - a.s; });
        var k1 = 0, k2 = 0; byE.forEach(function (x, j) { if (x.id === r.id) k1 = j + 1; }); byS.forEach(function (x, j) { if (x.id === r.id) k2 = j + 1; });
        if (k1) o.rank = { n: rows.length, e: k1, s: k2, kind: par === '00' ? '시도' : par === 'kw' ? '권역' : '시군구', parent: par };
      }).catch(function () {}));
      // 시도·권역 안의 분포
      if (r.level === 1 || isGroup(r)) {
        var tries = isGroup(r) ? [['est', '00']] : [['moel', r.id], ['gbs', r.id], ['mmc', r.id]];
        var next = function (k) {
          if (k >= tries.length) return Promise.resolve();
          var dsx = tries[k][0], f = cmpFile(dsx, tries[k][1], node);
          return get(f).then(function (cmp) {
            var ids = Object.keys(cmp).filter(function (id) { return !isGroup(r) || r.members.indexOf(id) >= 0; });
            var nd = null; for (var c = node; c != null; c = parentOf(c)) { if (ids.some(function (id) { return cmp[id][c]; })) { nd = c; break; } if (c === '0') break; }
            if (!nd || (nd !== node && k < tries.length - 1)) return next(k + 1);
            var yy = IDX.years[dsx], rows = ids.map(function (id) { var x = cmp[id][nd]; return [id, x ? x[1] : null]; }).filter(function (x) { return x[1] != null && x[1] > 0; }).sort(function (a, c) { return c[1] - a[1]; });
            var sum = rows.reduce(function (s, x) { return s + x[1]; }, 0);
            if (rows.length >= 2 && sum) o.dist = { ds: dsx, node: nd, Y: yy[yy.length - 1], rows: rows, sum: sum };
          }).catch(function () { return next(k + 1); });
        };
        jobs.push(next(0));
      }
      return Promise.all(jobs).then(function () { return o; });
    });
  }

  // 계산 결과를 문장으로 옮긴다. 개조식(g)과 서술형(p)을 함께 만든다
  function ipWrite(o) {
    var R = ipName(o.r), I = o.node === '0' ? '전체 산업' : o.name, ref = o.refName, secs = [], ev = [], src = {}, warn = [];
    var RI = o.node === '0' ? R : R + ' ' + I;
    src[o.ds] = 1;
    function sec(h) { var s = { h: h, list: [] }; secs.push(s); return s; }
    function item(s, g, p, sub) { s.list.push({ g: g, p: p, sub: sub || [] }); }
    var dsNote = DS[o.ds].name + ' ' + o.Y0 + '~' + o.Y1 + '년';
    if (!o.exact) warn.push(jo(kname(o.code, 'est'), '은', '는') + ' ' + R + ' 단위에서 공표되지 않아 상위 업종인 ' + o.name + '(' + kcode(o.node) + ') 기준으로 해석했습니다.');
    if (o.req.y0 && o.req.y0 < o.Y0) warn.push(DS[o.ds].name + ' 자료가 ' + o.ys[0] + '년부터라 ' + o.Y0 + '년부터 계산했습니다.');
    if (o.req.y1 && o.req.y1 > o.Y1) warn.push(DS[o.ds].name + '의 마지막 공표 연도가 ' + o.Y1 + '년이라 ' + o.Y1 + '년까지 계산했습니다.');

    // 1. 규모와 위상
    var s1 = sec('규모와 위상');
    if (o.e1 != null) {
      var rk = o.rank && o.rank.e ? o.rank.n + '개 ' + o.rank.kind + ' 중 ' + o.rank.e + '위' : '';
      var shTxt = !o.isRef && o.natSh != null ? ref + ' ' + I + ' 종사자의 ' + pc(o.natSh) : '';
      item(s1, o.Y1 + '년 ' + RI + ' 종사자는 ' + fmt(o.e1) + '명, 사업체는 ' + fmt(o.n1) + '개' + (shTxt ? '로 ' + shTxt + '를 차지' : '임') + (rk ? '(' + rk + ')' : ''),
        o.Y1 + '년 ' + RI + '의 종사자는 ' + fmt(o.e1) + '명, 사업체는 ' + fmt(o.n1) + '개' + (shTxt ? '로 ' + shTxt + '를 차지' + (rk ? '하며, ' + rk.replace(' 중 ', ' 가운데 ') + '이다.' : '한다.') : rk ? '로 ' + rk.replace(' 중 ', ' 가운데 ') + '이다.' : '이다.'));
      ev.push(['종사자(' + o.Y1 + '년)', fmt(o.e1) + '명', dsNote]);
      ev.push(['사업체(' + o.Y1 + '년)', fmt(o.n1) + '개', dsNote]);
      if (shTxt) ev.push([ref + ' 대비 비중', pc(o.natSh), fmt(o.e1) + ' ÷ ' + fmt(o.nE1) + '(' + ref + ' ' + I + ')']);
      if (rk) ev.push(['종사자 순위', rk, '같은 단위 지역의 ' + o.Y1 + '년 종사자 비교']);
      if (o.node !== '0' && o.regSh != null && o.refSh != null) {
        item(s1, '- ' + R + ' 전체 종사자(' + fmt(o.t1) + '명) 가운데 ' + I + ' 비중은 ' + pc(o.regSh) + '로 ' + ref + ' 평균(' + pc(o.refSh) + ')보다 ' + (o.regSh >= o.refSh ? '높음' : '낮음'),
          R + ' 전체 종사자(' + fmt(o.t1) + '명) 가운데 ' + I + ' 비중은 ' + pc(o.regSh) + '로, ' + ref + ' 평균(' + pc(o.refSh) + ')보다 ' + (o.regSh >= o.refSh ? '높다.' : '낮다.'));
        ev.push(['지역 안 비중', pc(o.regSh), fmt(o.e1) + ' ÷ ' + fmt(o.t1) + '(' + R + ' 전체 산업)']);
      }
    } else warn.push(o.Y1 + '년 ' + RI + ' 종사자는 비공개라 문장에서 뺐습니다.');

    // 2. 추이
    if (o.e0 != null && o.e1 != null && o.Y1 > o.Y0) {
      var s2 = sec('추이(' + o.Y0 + '~' + o.Y1 + '년)'), d = o.e1 - o.e0, dp = o.e0 ? d / o.e0 * 100 : null, up = d > 0 ? '증가' : d < 0 ? '감소' : '변동 없음';
      item(s2, '종사자는 ' + o.Y0 + '년 ' + fmt(o.e0) + '명에서 ' + o.Y1 + '년 ' + fmt(o.e1) + '명으로 ' + fmt(Math.abs(d)) + '명(' + fmt(Math.abs(dp), 1) + '%) ' + up + (o.cg != null ? ', 연평균 증가율 ' + signed(o.cg, 1) + '%' : ''),
        '종사자는 ' + o.Y0 + '년 ' + fmt(o.e0) + '명에서 ' + o.Y1 + '년 ' + fmt(o.e1) + '명으로 ' + fmt(Math.abs(d)) + '명(' + fmt(Math.abs(dp), 1) + '%) ' + (d > 0 ? '늘었으며' : d < 0 ? '줄었으며' : '변동이 없었으며') + (o.cg != null ? ', 연평균 증가율은 ' + signed(o.cg, 1) + '%이다.' : '.'));
      ev.push(['종사자 증감', signed(d) + '명 (' + signed(dp, 1) + '%)', fmt(o.e1) + ' − ' + fmt(o.e0)]);
      if (o.cg != null) ev.push(['연평균 증가율', signed(o.cg, 2) + '%', '(' + fmt(o.e1) + ' ÷ ' + fmt(o.e0) + ')^(1/' + (o.Y1 - o.Y0) + ') − 1']);
      if (!o.isRef && o.cg != null && o.ncg != null) {
        var gap = o.cg - o.ncg, dg = fmt(o.cg, 1) === fmt(o.ncg, 1) && Math.abs(gap) >= 0.005 ? 2 : 1; // 반올림하면 같아 보일 때는 소수 둘째 자리까지
        var gtx = Math.abs(gap) < 0.005 ? '같음' : fmt(Math.abs(gap), dg) + '%p ' + (gap > 0 ? '높음' : '낮음'), gtp = Math.abs(gap) < 0.005 ? '같다.' : fmt(Math.abs(gap), dg) + '%p ' + (gap > 0 ? '높다.' : '낮다.');
        item(s2, '- 같은 기간 ' + ref + ' ' + I + ' 연평균 증가율은 ' + signed(o.ncg, dg) + '%' + (dg === 2 ? '(' + R + ' ' + signed(o.cg, 2) + '%)' : '') + '로, ' + jo(R, '이', '가') + ' ' + gtx,
          '같은 기간 ' + ref + ' ' + I + '의 연평균 증가율은 ' + signed(o.ncg, dg) + '%' + (dg === 2 ? '(' + R + ' ' + signed(o.cg, 2) + '%)' : '') + '로, ' + jo(R, '이', '가') + ' ' + gtp);
        ev.push([ref + ' 연평균 증가율', signed(o.ncg, 2) + '%', '(' + fmt(o.nE1) + ' ÷ ' + fmt(o.nE0) + ')^(1/' + (o.Y1 - o.Y0) + ') − 1']);
        ev.push(['성장격차', signed(gap, 2) + '%p', '지역 − ' + ref]);
      }
    }

    // 3. 특화도와 성장성
    if (o.node !== '0' && !o.isRef && o.lq1 != null) {
      var s3 = sec('특화도와 성장성'), l = o.lq1;
      var lw = l >= 1.25 ? ['높아 특화 업종에 해당', '높아 특화 업종에 해당하며', '높아 특화 업종에 해당한다.'] : l >= 1 ? ['다소 높은 수준', '다소 높은 수준이며', '다소 높은 수준이다.'] : l >= 0.75 ? ['다소 낮은 수준', '다소 낮은 수준이며', '다소 낮은 수준이다.'] : ['크게 낮은 수준', '크게 낮은 수준이며', '크게 낮은 수준이다.'];
      var rk2 = o.rank && o.rank.s ? o.rank.n + '개 ' + o.rank.kind + ' 중 ' + o.rank.s + '위' : '';
      item(s3, '입지계수(LQ)는 ' + euro(fmt(l, 2)) + ' ' + ref + ' 평균(1.00)보다 ' + lw[0] + (rk2 ? '(' + rk2 + ')' : ''),
        '입지계수(LQ)는 ' + euro(fmt(l, 2)) + ' ' + ref + ' 평균(1.00)보다 ' + (rk2 ? lw[1] + ', ' + rk2.replace(' 중 ', ' 가운데 ') + '이다.' : lw[2]));
      ev.push(['입지계수(' + o.Y1 + '년)', fmt(l, 2), '(' + fmt(o.e1) + '/' + fmt(o.t1) + ') ÷ (' + fmt(o.nE1) + '/' + fmt(o.nT1) + ')']);
      if (rk2) ev.push(['입지계수 순위', rk2, '같은 단위 지역의 업종 비중 비교']);
      if (o.lq0 != null && o.Y1 > o.Y0) {
        var a0 = fmt(o.lq0, 2), a1 = fmt(l, 2), same = a0 === a1;
        item(s3, '- ' + o.Y0 + '년 ' + (same ? jo(a0, '과', '와') + ' 같은 수준을 유지' : a0 + '에서 ' + o.Y1 + '년 ' + euro(a1) + ' ' + (l > o.lq0 ? '상승' : '하락')),
          (same ? o.Y0 + '년(' + a0 + ')과 같은 수준을 유지했다.' : o.Y0 + '년 ' + a0 + '에서 ' + o.Y1 + '년 ' + euro(a1) + ' ' + (l > o.lq0 ? '높아졌다.' : '낮아졌다.')));
      }
      if (o.cg != null && o.ncg != null) {
        var gp = o.cg - o.ncg, q = l >= 1 ? (gp >= 0 ? 0 : 1) : (gp >= 0 ? 2 : 3);
        var QN = ['특화·성장우위', '특화·성장열위', '비특화·성장우위', '비특화·성장열위'];
        var how = '(연평균 ' + R + ' ' + signed(o.cg, 1) + '%, ' + ref + ' ' + signed(o.ncg, 1) + '%' + (o.cg < 0 && o.ncg < 0 ? (gp >= 0 ? ', 감소 폭이 더 작음' : ', 감소 폭이 더 큼') : o.cg >= 0 && o.ncg < 0 ? ', ' + jo(ref, '은', '는') + ' 줄었으나 ' + jo(R, '은', '는') + ' 늘어남' : o.cg < 0 && o.ncg >= 0 ? ', ' + jo(ref, '은', '는') + ' 늘었으나 ' + jo(R, '은', '는') + ' 줄어듦' : '') + ')';
        var QG = ['집적도가 높고 종사자 증가율도 ' + ref + '보다 높아' + how + ' 현재의 강점이 유지되는 업종으로 볼 수 있음',
          '집적도는 높으나 종사자 증가율이 ' + ref + '보다 낮아' + how + ' 경쟁력 점검이 필요한 업종으로 볼 수 있음',
          '집적도는 낮으나 종사자 증가율이 ' + ref + '보다 높아' + how + ' 성장 가능성을 살펴볼 업종으로 볼 수 있음',
          '집적도와 종사자 증가율이 모두 ' + ref + '보다 낮은 업종임' + how];
        var QP = ['집적도가 높고 종사자 증가율도 ' + ref + '보다 높아' + how + ', 현재의 강점이 유지되는 업종으로 볼 수 있다.',
          '집적도는 높으나 종사자 증가율이 ' + ref + '보다 낮아' + how + ', 경쟁력 점검이 필요한 업종으로 볼 수 있다.',
          '집적도는 낮으나 종사자 증가율이 ' + ref + '보다 높아' + how + ', 성장 가능성을 살펴볼 업종으로 볼 수 있다.',
          '집적도와 종사자 증가율이 모두 ' + ref + '보다 낮은 업종이다' + how + '.'];
        item(s3, '입지계수(1.00 기준)와 성장격차(0%p 기준)로 나누면 ‘' + QN[q] + '’ 업종: ' + QG[q],
          '입지계수(1.00 기준)와 성장격차(0%p 기준)로 나누면 ‘' + QN[q] + '’ 업종에 해당한다. ' + QP[q]);
        ev.push(['업종 유형', QN[q], '입지계수 ' + fmt(l, 2) + ', 성장격차 ' + signed(gp, 2) + '%p']);
      }
    }

    // 4. 변이할당
    if (o.ss) {
      var s4 = sec('증감 요인(변이할당분석)'), ss = o.ss, R0 = function (x) { return signed(Math.round(x)); };
      var rsHow = '같은 업종이 ' + ref + '에서 ' + signed(ss.g * 100, 1) + '% 변할 때 ' + jo(R, '은', '는') + ' ' + signed(ss.r * 100, 1) + '% 변해' +
        (ss.rs >= 0 ? (ss.g >= 0 ? ' 더 빠르게 늘었고,' : ss.r >= 0 ? ' ' + jo(ref, '과', '와') + ' 달리 늘었고,' : ' 덜 줄었고,') : (ss.g <= 0 ? ' 더 많이 줄었고,' : ss.r >= 0 ? ' 덜 늘었고,' : ' ' + jo(ref, '과', '와') + ' 달리 줄었고,'));
      item(s4, o.Y0 + '~' + o.Y1 + '년 종사자 증감(' + R0(ss.d) + '명)은 국가성장효과 ' + R0(ss.ns) + '명, 산업구조효과 ' + R0(ss.im) + '명, 지역할당효과 ' + R0(ss.rs) + '명으로 분해됨',
        o.Y0 + '~' + o.Y1 + '년 종사자 증감(' + R0(ss.d) + '명)을 나누면 국가성장효과 ' + R0(ss.ns) + '명, 산업구조효과 ' + R0(ss.im) + '명, 지역할당효과 ' + R0(ss.rs) + '명이다.',
        [[(ss.rs >= 0 ? '지역할당효과가 양(+)으로, ' : '지역할당효과가 음(−)으로, ') + rsHow + (ss.rs >= 0 ? ' 지역 고유 요인이 긍정적으로 작용함' : ' 지역 고유 요인이 부정적으로 작용함'),
          (ss.rs >= 0 ? '지역할당효과가 양(+)이라는 것은 ' : '지역할당효과가 음(−)이라는 것은 ') + rsHow + (ss.rs >= 0 ? ' 지역 고유 요인이 긍정적으로 작용했다는 뜻이다.' : ' 지역 고유 요인이 부정적으로 작용했다는 뜻이다.')],
         [ss.im >= 0 ? '산업구조효과가 양(+)으로, 이 업종이 ' + ref + '에서 전 산업 평균보다 빠르게 성장함' : '산업구조효과가 음(−)으로, 이 업종이 ' + ref + '에서 전 산업 평균보다 더디게 성장(또는 감소)함',
          ss.im >= 0 ? '산업구조효과는 양(+)으로, 이 업종이 ' + ref + '에서 전 산업 평균보다 빠르게 성장했음을 보여 준다.' : '산업구조효과는 음(−)으로, 이 업종이 ' + ref + '에서 전 산업 평균보다 더디게 성장(또는 감소)했음을 보여 준다.']]);
      ev.push(['국가성장효과', R0(ss.ns) + '명', fmt(o.e0) + ' × ' + ref + ' 전 산업 증가율 ' + signed((o.nT1 / o.nT0 - 1) * 100, 2) + '%']);
      ev.push(['산업구조효과', R0(ss.im) + '명', fmt(o.e0) + ' × (' + ref + ' 업종 증가율 − 전 산업 증가율)']);
      ev.push(['지역할당효과', R0(ss.rs) + '명', fmt(o.e0) + ' × (지역 업종 증가율 − ' + ref + ' 업종 증가율)']);
    }

    // 5. 제조업 생산성
    var m = o.mmc;
    if (m && m.ship != null && m.va != null && m.e) {
      src.mmc = 1;
      var s5 = sec('생산성(' + m.Y + '년, 광업·제조업조사)'), vp = m.va / m.e, nvp = m.nVa / m.nE, vr = m.va / m.ship * 100, nvr = m.nVa / m.nShip * 100;
      var MI = m.node === 'C' ? '제조업' : m.name;
      if (m.node !== o.node) warn.push('광업·제조업조사는 ' + R + '에서 ' + (o.node.length > m.node.length ? '이 업종까지 내려가 공표되지 않아' : '이 업종이 공표되지 않아') + ' 생산성은 상위 업종인 ' + MI + ' 기준입니다.');
      var shS = !o.isRef ? '으로 전국의 각각 ' + pc(m.ship / m.nShip * 100) + ', ' + pc(m.va / m.nVa * 100) + '를 차지' : '임';
      item(s5, m.Y + '년 ' + R + ' ' + MI + ' 출하액은 ' + money(m.ship) + ', 부가가치는 ' + money(m.va) + shS,
        m.Y + '년 ' + R + ' ' + MI + '의 출하액은 ' + money(m.ship) + ', 부가가치는 ' + money(m.va) + (!o.isRef ? '으로 전국의 각각 ' + pc(m.ship / m.nShip * 100) + ', ' + pc(m.va / m.nVa * 100) + '를 차지한다.' : '이다.'));
      if (!o.isRef) {
        item(s5, '- 종사자 1인당 부가가치는 ' + fmt(vp, 0) + '백만 원으로 전국(' + fmt(nvp, 0) + '백만 원)의 ' + fmt(vp / nvp * 100, 0) + '% 수준',
          '종사자 1인당 부가가치는 ' + fmt(vp, 0) + '백만 원으로 전국(' + fmt(nvp, 0) + '백만 원)의 ' + fmt(vp / nvp * 100, 0) + '% 수준이다.');
        item(s5, '- 부가가치율(부가가치 ÷ 출하액)은 ' + pc(vr) + '로 전국(' + pc(nvr) + ')보다 ' + (vr >= nvr ? '높음' : '낮음'),
          '부가가치율(부가가치 ÷ 출하액)은 ' + pc(vr) + '로 전국(' + pc(nvr) + ')보다 ' + (vr >= nvr ? '높다.' : '낮다.'));
      }
      ev.push(['출하액(' + m.Y + '년)', money(m.ship), '광업·제조업조사 ' + MI]);
      ev.push(['부가가치(' + m.Y + '년)', money(m.va), '광업·제조업조사 ' + MI]);
      ev.push(['1인당 부가가치', fmt(vp, 1) + '백만 원', money(m.va) + ' ÷ ' + fmt(m.e) + '명']);
      ev.push(['부가가치율', pc(vr), money(m.va) + ' ÷ ' + money(m.ship)]);
    } else if (m && (m.ship == null || m.va == null)) warn.push(m.Y + '년 ' + R + ' ' + m.name + ' 출하액·부가가치는 비공개라 문장에서 뺐습니다.');

    // 6. 세부 업종 구성
    if (o.kids.length >= 2 && o.e1) {
      var s6 = sec('세부 업종 구성'), kk = o.kids.slice(0, 3), lv = LEVEL_OF(o.kids.map(function (x) { return x[0]; }));
      var lst = kk.map(function (x) { return kname(x[0], o.ds) + '(' + pc(x[1] / o.e1 * 100) + ')'; }).join(', ');
      item(s6, (o.node === '0' ? '산업 대분류' : I + ' 안에서는 ' + lv) + ' 기준 ' + lst + ' 순으로 종사자가 많음',
        (o.node === '0' ? '산업 대분류로 보면 ' : I + ' 안에서는 ' + lv + ' 기준으로 ') + lst + ' 순으로 종사자가 많다.');
      kk.forEach(function (x) { ev.push([kname(x[0], o.ds) + ' 비중', pc(x[1] / o.e1 * 100), fmt(x[1]) + ' ÷ ' + fmt(o.e1)]); });
    }

    // 7. 지역 분포
    if (o.dist) {
      src[o.dist.ds] = 1;
      var s7 = sec('지역 분포'), dd = o.dist, top3 = dd.rows.slice(0, 3);
      var lst2 = top3.map(function (x) { return (BY[x[0]] ? BY[x[0]].name : x[0]) + '(' + pc(x[1] / dd.sum * 100) + ')'; }).join(', ');
      var dI = dd.node === '0' ? '전체 산업' : kname(dd.node, dd.ds);
      item(s7, dd.Y + '년 ' + DS[dd.ds].name + ' 기준 ' + R + ' 안에서는 ' + lst2 + ' 순으로 ' + dI + ' 종사자가 많음',
        dd.Y + '년 ' + DS[dd.ds].name + ' 기준으로 ' + R + ' 안에서는 ' + lst2 + ' 순으로 ' + dI + ' 종사자가 많다.');
      var c3 = top3.reduce(function (s, x) { return s + x[1]; }, 0) / dd.sum * 100;
      if (dd.rows.length > 3) item(s7, '- 상위 3곳이 ' + pc(c3) + '를 차지', '상위 3곳이 ' + pc(c3) + '를 차지한다.');
      if (dd.rows.length > 3) ev.push(['상위 3곳 비중', pc(c3), DS[dd.ds].name + ' ' + dd.Y + '년, 공표된 하위 지역 합계 ' + fmt(dd.sum) + '명 기준']);
    }

    // 8. 수출
    var t = o.trade;
    if (t && t.x) {
      src.trade = 1;
      var s8 = sec('수출(' + t.Y + '년, 관세청)'), xb = function (x) { return x >= 1e5 ? fmt(x / 1e5, 1) + '억 달러' : fmt(x / 1e3, 1) + '백만 달러'; };
      var tg = t.xs > 0 ? (Math.pow(t.x / t.xs, 1 / (t.Y - t.Ys)) - 1) * 100 : null, ntg = t.ns > 0 ? (Math.pow(t.n / t.ns, 1 / (t.Y - t.Ys)) - 1) * 100 : null;
      var tl = t.top.map(function (x) { return x[0] + '(' + pc(x[1] / t.x * 100) + ')'; }).join(', ');
      item(s8, t.Y + '년 ' + R + ' 수출액은 ' + xb(t.x) + (o.r.id !== '00' ? '로 전국의 ' + pc(t.x / t.n * 100) + '를 차지' : '임') + '하며, 주요 품목은 ' + tl,
        t.Y + '년 ' + R + '의 수출액은 ' + xb(t.x) + (o.r.id !== '00' ? '로 전국의 ' + pc(t.x / t.n * 100) + '를 차지하며' : '이며') + ', 주요 품목은 ' + tl + '이다.');
      if (tg != null) item(s8, '- ' + t.Ys + '~' + t.Y + '년 연평균 수출 증가율 ' + signed(tg, 1) + '%' + (o.r.id !== '00' && ntg != null ? '(전국 ' + signed(ntg, 1) + '%)' : ''),
        t.Ys + '~' + t.Y + '년 연평균 수출 증가율은 ' + signed(tg, 1) + '%' + (o.r.id !== '00' && ntg != null ? '로 전국(' + signed(ntg, 1) + '%)보다 ' + (tg >= ntg ? '높다.' : '낮다.') : '이다.'));
      ev.push(['수출액(' + t.Y + '년)', xb(t.x), '관세청 시도별 품목별 수출입실적 합계']);
    }

    var srcs = [];
    if (src.est) srcs.push(DS_SRC.est + ' ' + o.Y0 + '~' + o.Y1 + '년' + (o.Y1 === 2024 ? '(2024년 확정치)' : ''));
    if (src.gbs) srcs.push(DS_SRC.gbs + (o.ds === 'gbs' ? ' ' + o.Y0 + '~' + o.Y1 + '년' : ''));
    if (src.moel) srcs.push(DS_SRC.moel + (o.ds === 'moel' ? ' ' + o.Y0 + '~' + o.Y1 + '년' : ''));
    if (src.mmc) srcs.push(DS_SRC.mmc + (m ? ' ' + m.Y + '년' : ''));
    if (src.trade) srcs.push('관세청 「시도별 품목별 수출입실적」' + (t ? ' ' + t.Ys + '~' + t.Y + '년' : ''));
    var basis = '판단 기준: 입지계수 1.25 이상은 특화, 1.00 이상은 평균보다 높음. 성장격차는 지역과 ' + ref + '의 연평균 증가율 차이. 변이할당은 업종을 한 단위로 본 값.';
    return { title: RI + ' 통계 해석(' + o.Y0 + '~' + o.Y1 + '년)', secs: secs, ev: ev, src: srcs, basis: basis, warn: warn, o: o };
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
    var det = el('details', 'ip-ev'); det.appendChild(el('summary', null, '문장에 쓴 수치와 계산식 ' + rep.ev.length + '개'));
    table(det, ['항목', '값', '계산식·자료'], rep.ev.map(function (x) { return { cells: x }; }), { text: 3, page: 40 });
    var ef = el('div', 'rx-foot'); det.appendChild(ef);
    csvButton(ef, rep.title.replace(/[\s()~]+/g, '_') + '_근거수치', ['항목', '값', '계산식·자료'], function () { return rep.ev; });
    c.appendChild(det);
  }

  function renderInterp(q) {
    st.page = 'interp';
    if (ro) ro.disconnect();
    var body = $('#rx-body'); body.textContent = '';
    markTabs({ id: 'interp', level: -1 });
    var head = el('div', 'rx-title');
    head.appendChild(el('p', 'crumb', '지역산업 분석 › 스마트 해석'));
    head.appendChild(el('h3', null, '스마트 해석'));
    head.appendChild(el('p', 'rx-meta', '지역·업종·기간을 적으면 이 사이트의 공식 통계로 보고서 문장을 써 드립니다. 문장 속 숫자는 모두 원자료에서 계산한 값이며, 아래 ‘문장에 쓴 수치와 계산식’에서 하나씩 확인할 수 있습니다.'));
    body.appendChild(head);
    var box = el('div', 'smart-box'), inp = el('input'); inp.type = 'search'; inp.value = q || ''; inp.placeholder = '예: 경북 자동차부품 2020~2024, 구미 반도체, 포항 1차금속'; inp.setAttribute('aria-label', '스마트 해석 조건');
    var btn = el('button', 'btn primary', '해석하기'); btn.type = 'button';
    box.appendChild(inp); box.appendChild(btn); body.appendChild(box);
    var ex = el('div', 'chips'); ex.appendChild(el('span', 'chips-l', '이렇게 적어 보세요'));
    INT_EX.forEach(function (t) { var a = el('button', 'chip-btn', t); a.type = 'button'; a.addEventListener('click', function () { inp.value = t; run(); }); ex.appendChild(a); });
    body.appendChild(ex);
    var ctl = el('div', 'ip-ctl'); body.appendChild(ctl);
    var understood = el('div', 'ip-und'); body.appendChild(understood);
    var out = el('div', 'ip-out'); body.appendChild(out);
    var reps = [], style = 'g';
    try { style = localStorage.getItem('gb-ip-style') || 'g'; } catch (e) { /* 무시 */ }
    function drawStyle() { ctl.textContent = ''; seg(ctl, [['g', '개조식(□ ○ -)'], ['p', '서술형']], style, function (k) { style = k; try { localStorage.setItem('gb-ip-style', k); } catch (e) { /* 무시 */ } drawStyle(); drawAll(); }, '문체'); }
    function drawAll() {
      out.textContent = '';
      if (reps.length >= 2) {
        var c = el('section', 'chart-card wide'); out.appendChild(c);
        c.appendChild(el('h4', null, '비교 요약'));
        var rows = reps.map(function (rp) { var o = rp.o; return { cells: [ipName(o.r) + ' · ' + (o.node === '0' ? '전체 산업' : o.name), o.Y0 + '~' + o.Y1, o.e1 == null ? '비공개' : fmt(o.e1), o.natSh == null ? '–' : fmt(o.natSh, 1), o.lq1 == null ? '–' : fmt(o.lq1, 2), o.cg == null ? '–' : signed(o.cg, 1), o.ss ? signed(Math.round(o.ss.rs)) : '–'] }; });
        table(c, ['지역·업종', '기간', '종사자(명)', '기준 지역 대비(%)', '입지계수', '연평균 증가율(%)', '지역할당효과(명)'], rows, { text: 2 });
        var ok = reps.filter(function (rp) { return rp.o.lq1 != null; });
        if (ok.length >= 2) {
          var hiL = ok.slice().sort(function (a, b) { return b.o.lq1 - a.o.lq1; })[0], hiG = ok.filter(function (rp) { return rp.o.cg != null; }).sort(function (a, b) { return b.o.cg - a.o.cg; })[0];
          var mixed = reps.some(function (rp) { return rp.o.ds !== reps[0].o.ds || rp.o.node !== reps[0].o.node; });
          c.appendChild(el('p', 'note', '입지계수는 ' + ipName(hiL.o.r) + '(' + fmt(hiL.o.lq1, 2) + ')가 가장 높고' + (hiG ? ', 연평균 증가율은 ' + ipName(hiG.o.r) + '(' + signed(hiG.o.cg, 1) + '%)가 가장 높습니다.' : '습니다.') + (mixed ? ' 지역마다 쓴 통계나 업종 단계가 달라(시도는 전국사업체조사, 시군구는 사업체노동실태현황·경상북도 사업체조사 등) 직접 견줄 때는 주의가 필요합니다.' : ' 세 지역 모두 같은 통계(' + DS[reps[0].o.ds].name + ')와 같은 기간으로 계산했습니다.'.replace('세 지역', reps.length + '개 지역'))));
        }
      }
      reps.forEach(function (rp) { var b = el('div'); out.appendChild(b); ipRender(b, rp, style); });
    }
    function run() {
      var text = inp.value.trim();
      try { history.replaceState(null, '', '#analysis/interp' + (text ? '/' + encodeURIComponent(text) : '')); } catch (e) { /* 무시 */ }
      out.textContent = ''; understood.textContent = ''; reps = [];
      if (!text) return;
      var nt = norm(text), regs = findRegions(text), inds = ipInds(text, regs), yq = ipYears(text);
      var pos = function (r) { var c = [r.name, r.short, r.name.replace(/(특별자치시|특별자치도|특별시|광역시|도|시|군|구)$/, '')].filter(Boolean).map(function (x) { return nt.indexOf(norm(x)); }).filter(function (i) { return i >= 0; }); return c.length ? Math.min.apply(null, c) : 999; };
      regs = regs.sort(function (a, b) { return pos(a) - pos(b); }).slice(0, 4);
      if (!regs.length) regs = [BY['00']];
      var code = inds[0] || '0';
      out.appendChild(el('p', 'note', '계산하는 중…'));
      Promise.all(regs.map(function (r) { return FILES[r.id] || region(r.id); })).then(function () {
        return Promise.all(regs.map(function (r) { return ipCalc(r, code, yq); }));
      }).then(function (res) {
        var u = el('p', 'note');
        u.appendChild(document.createTextNode('알아들은 조건 — 지역: ' + regs.map(ipName).join(', ') + ' · 업종: ' + (code === '0' ? '전체 산업' : kname(code, 'est') + '(' + kcode(code) + ')') + ' · 기간: ' + (yq.y0 ? yq.y0 + '~' + (yq.y1 || '마지막 해') : yq.y1 ? yq.y1 + '년까지' : yq.span ? '최근 ' + yq.span + '년' : '마지막 해와 그 5년 전') + (inds[0] ? '' : ' (업종을 적지 않아 전체 산업으로 해석)')));
        understood.appendChild(u);
        if (inds.length > 1) {
          var alt = el('div', 'chips'); alt.appendChild(el('span', 'chips-l', '다른 업종으로 보기'));
          inds.slice(1, 6).forEach(function (k) { var a = el('button', 'chip-btn', kname(k, 'est') + ' (' + kcode(k) + ')'); a.type = 'button'; a.addEventListener('click', function () { inp.value = regs.map(function (r) { return r.id === '00' ? '전국' : r.name; }).join(' ') + ' ' + kname(k, 'est') + (yq.y0 ? ' ' + yq.y0 + '~' + (yq.y1 || '') : ''); run(); }); alt.appendChild(a); });
          understood.appendChild(alt);
        }
        reps = res.filter(Boolean).map(ipWrite);
        if (!reps.length) { out.textContent = ''; out.appendChild(el('p', 'note', '이 조건에 맞는 공표 통계를 찾지 못했습니다. 지역(예: 구미, 경북)과 업종(예: 반도체, 제조업)을 함께 적어 보세요.')); return; }
        drawAll();
      }).catch(function (e) { out.textContent = '해석을 만들지 못했습니다. (' + e.message + ')'; });
    }
    drawStyle();
    btn.addEventListener('click', run);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); run(); } });
    document.title = '스마트 해석 · 박종혁의 지역산업 통계분석';
    if (q) run(); else inp.focus();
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
    var chips = el('div', 'chips'); chips.appendChild(el('span', 'chips-l', '권역 바로가기'));
    KW.forEach(function (id) { var a = el('a', null, BY[id].name + (isGroup(BY[id]) ? '(' + BY[id].members.map(function (m) { return BY[m].short; }).join('·') + ')' : '')); a.href = '#analysis/' + id; chips.appendChild(a); });
    body.appendChild(chips);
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
      document.title = '5극3특 분석 · 박종혁의 지역산업 통계분석';
    });
  }

  /* ───── 읍면동(행정동) 지도: 국민연금 가입 사업장 ───── */
  function dongCard(body, r) {
    if (r.level !== 2 && r.id !== '29') return;
    var c = el('section', 'chart-card wide rx-mapcard'); c.id = 'rx-dong'; body.appendChild(c);
    var h = el('div', 'card-top'); h.appendChild(el('h4', null, fullName(r) + ' 읍면동 지도')); c.appendChild(h);
    c.appendChild(el('p', 'sub', '국민연금 가입 사업장(' + (IDX.nps.ym || '').replace('-', '년 ') + '월) 기준 행정동별 사업장·가입자 · 읍면동을 누르면 아래에 많은 업종과 큰 법인이 나옵니다'));
    var ctl = el('div', 'rx-mapctl'); c.appendChild(ctl);
    var stage = el('div', 'rx-maps'); c.appendChild(stage);
    var leg = el('div', 'legend map-legend'); c.appendChild(leg);
    var detail = el('div', 'dong-detail'); c.appendChild(detail);
    var tbox = el('div'); c.appendChild(tbox);
    st.dm = st.dm || 'emp';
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
      src(foot, NPS_HQ + ' 업종 옆 ※는 ' + FIX_MSG + '. 자료: 국민연금공단 「국민연금 가입 사업장 내역」(' + (IDX.nps.ym || '') + ')의 사업장 행정동 코드로 집계. 공식 산업통계는 읍면동 단위로 공표되지 않아 국민연금 가입자 기준입니다(가입자 3명 이상 법인, 10명 이상 개인사업장). 2026년 행정동 개편으로 코드가 바뀐 일부 사업장(전국 약 2%)은 빠졌습니다. 경계: 통계청 SGIS(vuski/admdongkor 가공, CC BY 4.0).');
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
  function cxCard(grid, r) {
    var c = card(grid, 'rx-cx', '산업단지', '한국산업단지공단 팩토리온 등록공장(2024년 12월 말)의 단지명 기준 · 단지를 누르면 단지별 화면으로 넘어갑니다', true);
    var box = el('div'); c.appendChild(box); box.appendChild(el('p', 'note', '불러오는 중…'));
    cxList(r).then(function (list) {
      box.textContent = '';
      if (!list.length) { box.appendChild(el('p', 'note', '이 지역에 등록된 산업단지 공장이 없습니다.')); return; }
      var top = list.slice(0, 15), ax = axis(top[0].n, 4), cb = el('div', 'chart'); box.appendChild(cb);
      var draw = function () {
        V.barChart(cb, top.map(function (x) { return { label: x.name, value: x.n, cls: 'm-b', aria: x.name + ' ' + x.n + '곳',
          tip: { title: x.name, rows: [['등록공장', fmt(x.n) + '곳'], ['법인 공장', fmt(x.corp) + '곳'], ['위치', BY[x.rid] ? fullName(BY[x.rid]) : '–'], ['많은 생산품', x.prod.slice(0, 3).join(', ') || '–']] },
          onClick: function () { location.hash = 'analysis/cx/' + x.i; } }; }), { max: ax.max, ticks: ax.ticks, tickFmt: compact, valFmt: fmt, aria: '산업단지별 등록공장 수' });
      };
      cb._draw = draw; requestAnimationFrame(function () { cb._w = cb.clientWidth; draw(); }); if (ro) ro.observe(cb);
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
      var cr = el('p', 'crumb'); var a0 = el('a', null, '지역산업 분석'); a0.href = '#analysis/00'; cr.appendChild(a0);
      if (r) { cr.appendChild(document.createTextNode(' › ')); var a1 = el('a', null, fullName(r)); a1.href = '#analysis/' + r.id; cr.appendChild(a1); }
      cr.appendChild(document.createTextNode(' › 산업단지')); head.appendChild(cr);
      head.appendChild(el('h3', null, cx.name));
      head.appendChild(el('p', 'rx-meta', (r ? fullName(r) : '') + ' · 등록공장 ' + fmt(cx.n) + '곳 · 법인 공장 ' + fmt(cx.corp) + '곳'));
      body.appendChild(head);
      var mini = el('div', 'stats rx-stats');
      [['등록공장', fmt(cx.n), '곳', '팩토리온 · 2024년 12월 말'], ['법인 공장', fmt(cx.corp), '곳', '이름이 공개되는 공장'], ['위치', r ? r.name : '–', '', r ? fullName(BY[r.parent] || r) : '']].forEach(function (t) {
        var s2 = el('div', 'stat'); s2.appendChild(el('div', 'l', t[0])); var vv = el('div', 'v', t[1]); if (t[2]) vv.appendChild(el('small', null, t[2])); s2.appendChild(vv); s2.appendChild(el('div', 'd', t[3])); mini.appendChild(s2);
      });
      body.appendChild(mini);
      var grid = el('div', 'charts'); body.appendChild(grid);
      var c1 = card(grid, 'rx-cxp', '많이 만드는 생산품', '공장이 신고한 생산품 이름 그대로 센 공장 수(띄어쓰기를 맞추고, 생산품이 아닌 값과 끝의 ‘외’는 정리)', true);
      var pr = cx.prod.slice(0, 20), ax = axis(pr.length ? pr[0][1] : 1, 4);
      chartBox(c1, function (box) { V.barChart(box, pr.map(function (p) { return { label: p[0], value: p[1], cls: 'm-a', aria: p[0] + ' ' + p[1], tip: { title: p[0], rows: [['공장', fmt(p[1]) + '곳']] } }; }), { max: ax.max, ticks: ax.ticks, tickFmt: fmt, valFmt: fmt, aria: '생산품 낱말 빈도' }); });
      var c2 = card(grid, 'rx-cxl', '법인 공장 목록 ' + fmt(cx.list.length) + '곳', '회사명·생산품으로 찾을 수 있습니다', true);
      var tools = el('div', 'rx-tools'), q = el('input'); q.type = 'search'; q.placeholder = '회사명·생산품으로 찾기'; q.setAttribute('aria-label', '회사명이나 생산품으로 찾기'); tools.appendChild(q); c2.appendChild(tools);
      var tv = table(c2, ['회사명', '생산품'], [], { text: 2, limit: 500 });
      function rows(f) { return cx.list.filter(function (x) { return !f || x.join(' ').indexOf(f) >= 0; }); }
      function fill() { tv.fill(rows(q.value.trim()).map(function (x) { return { cells: [x[0], x[1]] }; })); }
      q.addEventListener('input', fill); fill();
      var foot = el('div', 'rx-foot'); c2.appendChild(foot);
      csvButton(foot, cx.name + '_법인공장', ['회사명', '생산품'], function () { return rows(q.value.trim()); });
      src(foot, '자료: 한국산업단지공단 「전국등록공장현황」(공공데이터포털, 2024년 12월 31일 기준). 개인사업자 공장은 수에만 넣고 이름은 싣지 않습니다.');
      if (r) { var back = el('a', 'btn ghost', fullName(r) + ' 분석 보기'); back.href = '#analysis/' + r.id; body.appendChild(back); }
      document.title = cx.name + ' · 박종혁의 지역산업 통계분석';
    }).catch(function () { body.appendChild(el('p', 'note', '산업단지 자료를 불러오지 못했습니다.')); });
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
  var GBX = window.GBX = {
    show: function (param) {
      var body = $('#rx-body'); if (!body) return;
      boot().then(function () {
        var parts = (param || '').split('/'), id = parts[0];
        if (id === 'cx') { st.vs = null; renderCx(parts[1] || '0'); return; }
        if (id === 'smart') { st.vs = null; syncPicker(BY['00']); renderSmart(parts[1] ? decodeURIComponent(parts.slice(1).join('/')) : ''); return; }
        if (id === 'interp') { st.vs = null; syncPicker(BY['00']); renderInterp(parts[1] ? decodeURIComponent(parts.slice(1).join('/')) : ''); return; }
        if (id === '5g3t') { syncPicker(BY['00']); render5g3t(); return; }
        if (id === 'vs-sido' || id === 'vs-sgg') {
          var kind = id.slice(3), want = (parts[1] || '').split(',').filter(function (x) { return BY[x] && (kind === 'sido' ? BY[x].level === 1 : BY[x].level === 2); }).slice(0, 6);
          st.vs = kind;
          var pick = want.length >= 1 ? Promise.resolve(want) : (function () { var anchor = kind === 'sido' ? '37' : '37050'; return suggest(BY[anchor]).then(function (sg) { return (kind === 'sido' ? ['37', '22'].concat(sg.filter(function (x) { return x !== '22'; }).slice(0, 2)) : [anchor].concat(sg)); }); })();
          return pick.then(function (ids) { syncPicker(BY[ids[0]]); renderVs(kind, ids); });
        }
        st.vs = null;
        if (!BY[id]) id = st.rid || '00';
        var cq = parts.filter(function (x) { return x.indexOf('c=') === 0; })[0];
        if (cq) st.cmp = [id].concat(cq.slice(2).split(',').filter(function (x) { return BY[x] && x !== id; })).slice(0, 6);
        else if (st.rid !== id) st.cmp = null;
        var r = BY[id];
        var need = [region(id)];
        if (r.parent === '37' || id === '22520') need.push(region('37'));
        var moved = st.rid !== id && st.rid !== null;
        if (st.rid !== id) body.classList.add('loading');
        return Promise.all(need).then(function () {
          st.rid = id;
          syncPicker(r);
          body.classList.remove('loading');
          render();
          var pk = $('.rx-pick');
          if (moved && pk && pk.getBoundingClientRect().top < 0) pk.scrollIntoView({ block: 'start' });
          document.title = fullName(r) + ' · 지역산업 분석 · 박종혁의 지역산업 통계분석';
        });
      }).catch(function (e) {
        body.textContent = '';
        body.appendChild(el('p', 'note', '자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요. (' + e.message + ')'));
      });
    }
  };
  var h = location.hash.slice(1);
  if (h === 'analysis' || h.indexOf('analysis/') === 0) GBX.show(h.slice(9) || ''); // 'analysis/' 뒤 전체(검색어·비교 지역 포함)
})();
