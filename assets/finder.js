/* 통합 검색(모든 화면 공통): 검색창 하나에 지역·업종·지번·메뉴 이름을 넣으면 맞는 화면으로 바로 간다.
   - 지역: 지역산업 분석·인구·경제·산학연·부동산 경기·실거래·부동산 지도로(data/region/index.json, 법정 코드는 data/region/theme_map.json)
   - 업종: 한국표준산업분류 이름(data/region/ksic.json) → 산업분류별 분석, 지역과 함께 쓰면 그 지역의 스마트 분석
   - 지번·주소: 숫자가 들어간 주소 → 부동산 지도의 찾기(land/#q/…)
   - 상장 종목: 종목명·종목코드(data/market/stocks.json) → 증시·환율·금리의 종목 화면
   - 메뉴·지표: 화면 메뉴 이름과 주요 경제지표 이름
   머리글의 「찾기」 단추나 / 키로 연다. */
(function () {
  'use strict';
  var IDX = null, KS = null, TM = null, LOAD = null, SK = null;
  var BJD = { '11': '11', '21': '26', '22': '27', '23': '28', '24': '12', '25': '30', '26': '31', '29': '36', '31': '41', '32': '51', '33': '43', '34': '44', '35': '52', '36': '12', '37': '47', '38': '48', '39': '50' };
  var IND = [['lq', '입지계수', 'LQ 특화'], ['share', '전국 대비 점유율', '점유율 비중'], ['hhi', '지역 집중도', 'HHI 허핀달'], ['rca', '현시비교우위지수', 'RCA 수출 경쟁력'], ['entropy', '산업다양성 지수', '엔트로피 다양성'],
    ['krugman', '크루그만 특화지수', 'KSI 특화지수'], ['cagr', '연평균 증가율', 'CAGR 성장률'], ['gap', '성장격차', ''], ['shift', '변이할당분석', '산업구조효과 지역할당효과 shift-share'], ['prod', '노동생산성', '생산성'],
    ['varatio', '부가가치율', ''], ['size', '사업체당 종사자', '규모'], ['outmult', '생산유발계수', '산업연관'], ['vamult', '부가가치유발계수', ''], ['empmult', '취업·고용유발계수', '고용유발'], ['link', '영향력계수와 감응도계수', ''],
    ['z', 'Z점수와 가중합산', '표준화'], ['ahp', '계층화 분석법', 'AHP'], ['pf', '포트폴리오 매트릭스', ''], ['cos', '산업구조 유사도', '코사인'], ['ksic', '산업분류 코드', 'KSIC 한국표준산업분류'], ['xcell', '비공개 값', 'X 비공개'], ['diff', '통계마다 숫자가 다른 이유', '']];
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function z(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }
  function J(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function load() {
    if (!LOAD) LOAD = Promise.all([J('data/region/index.json'), J('data/region/ksic.json'), J('data/region/theme_map.json').catch(function () { return null; }), J('data/market/latest.json').then(function (l) { return l && l.meta && l.meta.stocks ? J('data/market/stocks.json') : null; }).catch(function () { return null; })]).then(function (a) { IDX = a[0]; KS = a[1]; TM = a[2]; SK = a[3]; }, function (e) { LOAD = null; throw e; });
    return LOAD;
  }
  function BY(id) { return (IDX.regions || []).filter(function (r) { return r.id === id; })[0]; }
  // 지역 이름 표: 정식 이름·줄임말·'경북경주시'·'경주'(시·군·구를 뗀 이름)
  var RN = null;
  function regNames() {
    if (RN) return RN;
    RN = [];
    IDX.regions.forEach(function (r) {
      if (r.level === 0) { RN.push([r, '전국']); return; }
      var p = r.level === 2 ? BY(r.parent) : null, ns = [r.name];
      if (r.short) ns.push(r.short);
      if (r.level === 2) {
        var stem = r.name.replace(/(시|군|구)$/, ''); if (stem.length >= 2) ns.push(stem);
        if (p) { ns.push((p.short || '') + r.name); ns.push(p.name + r.name); if (stem.length >= 2) ns.push((p.short || '') + stem); }
      }
      ns.forEach(function (n) { RN.push([r, z(n)]); });
    });
    RN.sort(function (a, b) { return b[1].length - a[1].length; }); // 긴 이름부터(‘경북경주시’가 ‘경주’보다 먼저)
    return RN;
  }
  function findRegions(q) { // 정확히 같은 이름 → 앞이 같은 이름 → 들어 있는 이름
    var Q = z(q); if (Q.length < 1) return [];
    var seen = {}, out = [];
    [function (n) { return n === Q; }, function (n) { return n.indexOf(Q) === 0; }, function (n) { return Q.length >= 2 && n.indexOf(Q) > 0; }].forEach(function (f) {
      regNames().forEach(function (x) { if (!seen[x[0].id] && f(x[1])) { seen[x[0].id] = 1; out.push(x[0]); } });
    });
    return out;
  }
  function splitRegion(q) { // '경주 자동차', '경주자동차' → [지역, 나머지]
    var Q = z(q), best = null;
    regNames().forEach(function (x) { if (!best && x[1].length >= 2 && Q.indexOf(x[1]) === 0 && Q.length > x[1].length) best = [x[0], q.replace(/\s+/g, '').slice(x[1].length)]; });
    if (!best) { var t = q.trim().split(/\s+/); if (t.length > 1) { var r = findRegions(t[0]); if (r.length) best = [r[0], t.slice(1).join(' ')]; } }
    return best;
  }
  function findInd(q) {
    var Q = z(q); if (Q.length < 2 || !KS) return [];
    var hits = Object.keys(KS).filter(function (c) { return c !== '0' && z(KS[c]).indexOf(Q) >= 0; });
    var rank = function (c) { return (c.length === 3 ? 0 : c.length === 4 ? 1 : c.length === 1 ? 2 : c.length === 5 ? 3 : 4) * 1000 + (z(KS[c]).indexOf(Q) === 0 ? 0 : 100) + (c.charAt(0) === 'C' ? 0 : 50) + KS[c].length; }; // 같은 단계면 이름이 검색어로 시작하는 것, 제조업(C), 짧은 이름 순
    hits.sort(function (a, b) { return rank(a) - rank(b); });
    return hits.slice(0, 6);
  }
  function lvName(c) { return { 1: '대분류', 3: '중분류', 4: '소분류', 5: '세분류', 6: '세세분류' }[c.length] || ''; }
  function tmOf(id) { return TM && TM.items ? TM.items.filter(function (x) { return x.id === id; })[0] : null; }
  function regionLinks(r) {
    var L = [['지역산업 분석', '#analysis/' + r.id]];
    var sd = r.level === 1 && r.group !== true ? r.id : r.level === 2 ? r.parent : null;
    if (r.level === 2) {
      L.push(['인구·지역소멸', '#analysis/pop/' + r.id]);
      var t = tmOf(r.id);
      if (t) { L.push(['실거래', '#realty/apt/r=' + sd + '/s=' + (t.rc || t.c)]); L.push(['부동산 지도', 'land/#apt/' + (t.lc || t.c)]); }
    } else if (sd) {
      L.push(['경제 동향', '#econ/region/r=' + sd]); L.push(['부동산 경기', '#rmarket/r=' + sd]); L.push(['산학연', '#sanhak/r=' + sd]);
      if (BJD[sd]) L.push(['부동산 지도', 'land/#apt/' + BJD[sd]]);
    } else if (r.id === '00') { L.push(['경제 동향', '#econ']); L.push(['5극3특 분석', '#analysis/5g3t']); }
    return L;
  }
  function fullName(r) { if (r.level !== 2) return r.name; var p = BY(r.parent); return (p ? p.name + ' ' : '') + r.name; }
  var MENU = null;
  function menus() { // 화면의 메뉴 링크를 그대로 모은다(이름이 바뀌어도 맞음)
    if (MENU) return MENU;
    var seen = {}; MENU = [];
    document.querySelectorAll('.nav a[href^="#"], .msheet a[href^="#"], .nav a[href^="land/"], .msheet a[href^="land/"]').forEach(function (a) {
      var h = a.getAttribute('href'), t = (a.querySelector('b') || a).textContent.replace(/\s+/g, ' ').trim(), d = (a.querySelector('span, small') || {}).textContent || a.title || '';
      if (!t || seen[h + t]) return; seen[h + t] = 1; MENU.push([t, h, d.replace(/\s+/g, ' ').trim()]);
    });
    IND.forEach(function (x) { MENU.push([x[1], '#indicators/' + x[0], '주요 경제지표 소개 · ' + x[2]]); });
    return MENU;
  }
  function findMenu(q) {
    var Q = z(q); if (Q.length < 2) return [];
    return menus().filter(function (m) { return z(m[0]).indexOf(Q) >= 0 || (Q.length >= 2 && z(m[2]).indexOf(Q) >= 0); }).slice(0, 6);
  }
  function findStock(q) { // 종목명(띄어쓰기 무시)·종목코드
    if (!SK || !SK.rows) return [];
    var Q = z(q).toUpperCase(); if (Q.length < 2) return [];
    var out = [];
    SK.rows.forEach(function (r, i) { var n = z(r[1]).toUpperCase(), sc = r[0] === Q ? 0 : n === Q ? 1 : n.indexOf(Q) === 0 ? 2 : r[0].indexOf(Q) === 0 ? 3 : n.indexOf(Q) >= 0 ? 4 : -1; if (sc >= 0) out.push([sc, i, r]); });
    out.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }); // 같은 점수면 시가총액 큰 순(파일 순서)
    return out.slice(0, 5).map(function (x) { return x[2]; });
  }
  function isAddr(q) { return /\d/.test(q) && /(동|리|로|길|읍|면|가|번지|산)\s*\d|\d+-\d+/.test(q); }

  /* ── 창 ── */
  var box = null, back = null, inp = null, list = null, last = null, items = [], cur = -1;
  function build() {
    back = el('div', 'fd-back'); back.hidden = true; back.addEventListener('click', close);
    box = el('section', 'fd'); box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', '통합 검색');
    var row = el('div', 'fd-row'), ic = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); ic.setAttribute('aria-hidden', 'true'); ic.setAttribute('class', 'fd-ic');
    var u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-search'); ic.appendChild(u); row.appendChild(ic);
    inp = el('input', 'fd-in'); inp.type = 'search'; inp.placeholder = '지역·업종·지번·메뉴 이름(예: 경주 자동차, 포항 흥해읍 123, 공매)'; inp.setAttribute('role', 'combobox'); inp.setAttribute('aria-expanded', 'true'); inp.setAttribute('aria-controls', 'fd-list'); inp.setAttribute('aria-autocomplete', 'list'); inp.autocomplete = 'off';
    row.appendChild(inp);
    var x = el('button', 'fd-x', '닫기'); x.type = 'button'; x.addEventListener('click', close); row.appendChild(x);
    box.appendChild(row);
    list = el('div', 'fd-list'); list.id = 'fd-list'; list.setAttribute('role', 'listbox'); box.appendChild(list);
    box.appendChild(el('p', 'fd-foot', '↑↓로 고르고 Enter로 이동 · Esc로 닫기 · 어느 화면에서든 / 키로 열기'));
    var t = null;
    inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(run, 90); });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!items.length) return; cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; mark(); }
      else if (e.key === 'Enter') { e.preventDefault(); var a = items[cur >= 0 ? cur : 0]; if (a) a.click(); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); close(); } });
    document.body.appendChild(back); document.body.appendChild(box);
  }
  function mark() { items.forEach(function (a, i) { a.classList.toggle('on', i === cur); a.setAttribute('aria-selected', i === cur ? 'true' : 'false'); }); if (items[cur]) items[cur].scrollIntoView({ block: 'nearest' }); }
  function go(href) { return function () { close(); if (/^land\//.test(href)) { location.href = href; return; } if (location.hash === href) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = href.slice(1); }; }
  function add(sec, title, sub, href, chips) {
    var a = el('a', 'fd-it'); a.href = href; a.setAttribute('role', 'option'); a.id = 'fd-o' + items.length;
    a.appendChild(el('b', null, title)); if (sub) a.appendChild(el('span', null, sub));
    a.addEventListener('click', function (e) { e.preventDefault(); go(href)(); });
    sec.appendChild(a); items.push(a);
    if (chips && chips.length) {
      var c = el('div', 'fd-chips');
      chips.forEach(function (ch) { var b = el('a', 'fd-ch', ch[0]); b.href = ch[1]; b.addEventListener('click', function (e) { e.preventDefault(); go(ch[1])(); }); c.appendChild(b); });
      sec.appendChild(c);
    }
  }
  function sec(t) { var s = el('div', 'fd-sec'); s.appendChild(el('p', 'fd-k', t)); list.appendChild(s); return s; }
  function run() {
    var q = inp.value.trim(); list.textContent = ''; items = []; cur = -1;
    if (!q) { hint(); return; }
    if (!IDX) { list.appendChild(el('p', 'fd-n', '찾을 자료를 불러오는 중입니다…')); load().then(run, function () { list.textContent = ''; list.appendChild(el('p', 'fd-n', '찾을 자료를 불러오지 못했습니다. 잠시 뒤 다시 해 보세요.')); }); return; }
    var sp = splitRegion(q), any = false;
    if (sp && sp[1].length >= 2) { // 지역 + 업종
      var inds = findInd(sp[1]);
      if (inds.length) {
        var s0 = sec(fullName(sp[0]) + ' · 업종'); any = true;
        inds.slice(0, 4).forEach(function (c) { add(s0, fullName(sp[0]) + ' ' + KS[c], lvName(c) + ' ' + c + ' · 스마트 분석으로 보고서까지', '#analysis/smart/' + encodeURIComponent('r:' + sp[0].id + ';k:' + c), [['산업분류별 표', '#analysis/ksic/' + sp[0].id + '/' + Math.max(3, c.length) + '/' + c.charAt(0)]]); });
      }
    }
    if (isAddr(q)) { var sa = sec('지번·주소'); any = true; add(sa, '부동산 지도에서 「' + q + '」 찾기', '필지·건물 정보와 주변 실거래', 'land/#q/' + encodeURIComponent(q)); }
    var rs = findRegions(q).slice(0, 5);
    if (rs.length) { var s1 = sec('지역'); any = true; rs.forEach(function (r) { var L = regionLinks(r); add(s1, fullName(r), r.group === true ? '5극3특 권역' : ['전국', '시도', '시군구'][r.level], L[0][1], L.slice(1)); }); }
    var is = findInd(q);
    if (is.length) { var s2 = sec('업종(한국표준산업분류)'); any = true; is.forEach(function (c) { add(s2, KS[c], lvName(c) + ' ' + c + ' · 전국 산업분류별 분석', '#analysis/ksic/00/' + Math.max(3, c.length) + '/' + c.charAt(0), [['경북 스마트 분석', '#analysis/smart/' + encodeURIComponent('r:37;k:' + c)]]); }); }
    var ks = findStock(q);
    if (ks.length) { var s4 = sec('상장 종목(' + SK.meta.date.slice(0, 4) + '.' + SK.meta.date.slice(4, 6) + '.' + SK.meta.date.slice(6) + ' 종가)'); any = true; ks.forEach(function (r) { add(s4, r[1], r[0] + ' · ' + (r[2] ? '코스닥' : '유가증권') + ' · ' + Number(r[3]).toLocaleString('ko-KR') + '원 ' + (r[5] > 0 ? '+' : r[5] < 0 ? '−' : '') + Math.abs(r[5]).toFixed(2) + '%', '#econ/stock/' + r[0]); }); }
    var ms = findMenu(q);
    if (ms.length) { var s3 = sec('메뉴·지표'); any = true; ms.forEach(function (m) { add(s3, m[0], m[2], m[1]); }); }
    if (!any) { list.appendChild(el('p', 'fd-n', '「' + q + '」에 맞는 지역·업종·메뉴가 없습니다. 지번은 「포항시 북구 흥해읍 123」처럼 동·리 이름과 번지를 함께 적어 주세요.')); return; }
    cur = 0; mark();
  }
  function hint() {
    var s = sec('이렇게 찾아보세요');
    [['경주', '지역 이름 → 지역산업 분석·인구·실거래·지도'], ['경주 자동차', '지역 + 업종 → 그 지역 업종 스마트 분석'], ['반도체', '업종 이름 → 산업분류별 분석'], ['포항시 북구 흥해읍 123', '지번·주소 → 부동산 지도'], ['입지계수', '지표·메뉴 이름 → 설명 화면']].forEach(function (x) {
      var b = el('button', 'fd-ex'); b.type = 'button'; b.appendChild(el('b', null, x[0])); b.appendChild(el('span', null, x[1]));
      b.addEventListener('click', function () { inp.value = x[0]; run(); inp.focus(); }); s.appendChild(b);
    });
  }
  function open(q) {
    if (!box) build();
    last = document.activeElement; back.hidden = false; box.hidden = false; document.documentElement.classList.add('fd-open');
    document.querySelectorAll('[data-find]').forEach(function (b) { b.setAttribute('aria-expanded', 'true'); });
    inp.value = q || ''; run(); load().then(function () { if (!box.hidden && inp.value) run(); }, function () { /* run이 안내 */ });
    setTimeout(function () { inp.focus(); }, 20);
  }
  function close() {
    if (!box || box.hidden) return;
    box.hidden = true; back.hidden = true; document.documentElement.classList.remove('fd-open');
    document.querySelectorAll('[data-find]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    if (last && last.focus) try { last.focus({ preventScroll: true }); } catch (e) { /* 무시 */ }
  }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-find]'); if (b) { e.preventDefault(); open(); } });
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target, tag = t && t.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    e.preventDefault(); open();
  });
  window.addEventListener('hashchange', close);
  window.GBF = { open: open, close: close, find: function (q) { return load().then(function () { return { regions: findRegions(q).map(function (r) { return r.id; }), ind: findInd(q), split: splitRegion(q) ? [splitRegion(q)[0].id, splitRegion(q)[1]] : null, menu: findMenu(q).map(function (m) { return m[1]; }) }; }); } };
})();
