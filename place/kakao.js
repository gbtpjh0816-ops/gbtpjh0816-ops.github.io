/* 산업단지 정보 시안: 카카오 지도 위에 산업단지·공장 분포·산업연관 흐름을 그린다.
   위치는 화면을 열 때 카카오 지도 검색으로 찾고 저장하지 않는다(카카오 운영정책). */
(function () {
  'use strict';
  var D = null, cxAddr = {}, marker = null, diagSeq = 0, map = null, ps = null, gc = null, rv = null, rvc = null, tab = 'cx', layer = [], cxPos = {}, sgPos = {}, selCx = null;
  var $ = function (s) { return document.querySelector(s); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fmt(n, d) { return Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function wipe() { layer.forEach(function (o) { o.setMap(null); }); layer = []; }
  var KIND = { '국가': ['국가산업단지', '--k-nat'], '일반': ['일반산업단지', '--k-gen'], '농공': ['농공단지', '--k-agr'], '도시첨단': ['도시첨단산업단지', '--k-etc'], '외국인': ['외국인투자지역', '--k-etc'], '기타': ['그 밖의 단지', '--k-etc'] };
  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
  // 시·도청 소재지(산업연관 흐름선의 시작·끝점)
  var SIDO = { '서울': [37.5665, 126.9780], '인천': [37.4563, 126.7052], '경기': [37.2894, 127.0535], '대전': [36.3504, 127.3845], '세종': [36.4800, 127.2890], '충북': [36.6357, 127.4917], '충남': [36.6588, 126.6728], '광주': [35.1595, 126.8526], '전북': [35.8203, 127.1088], '전남': [34.8161, 126.4629], '대구': [35.8714, 128.6014], '경북': [36.5760, 128.5056], '부산': [35.1796, 129.0756], '울산': [35.5384, 129.3114], '경남': [35.2383, 128.6924], '강원': [37.8854, 127.7298], '제주': [33.4996, 126.5312] };
  var FULL = { '서울': '서울특별시', '인천': '인천광역시', '경기': '경기도', '대전': '대전광역시', '세종': '세종특별자치시', '충북': '충청북도', '충남': '충청남도', '광주': '광주광역시', '전북': '전북특별자치도', '전남': '전라남도', '대구': '대구광역시', '경북': '경상북도', '부산': '부산광역시', '울산': '울산광역시', '경남': '경상남도', '강원': '강원특별자치도', '제주': '제주특별자치도' };

  var SID = { '11': '서울', '21': '부산', '22': '대구', '23': '인천', '24': '광주', '25': '대전', '26': '울산', '29': '세종', '31': '경기', '32': '강원', '33': '충북', '34': '충남', '35': '전북', '36': '전남', '37': '경북', '38': '경남', '39': '제주' };
  var cur = '';  // 지금 고른 시도 코드('' = 전국)
  function sidoLL(id) { var c = SIDO[SID[id]]; return new kakao.maps.LatLng(c[0], c[1]); }
  function sidoPicker(ctl, onPick, noAll) {
    var l = el('label', null, '지역'), s = el('select');
    if (!noAll) { var o0 = el('option', null, '전국'); o0.value = ''; s.appendChild(o0); }
    Object.keys(SID).forEach(function (k) { var o = el('option', null, FULL[SID[k]]); o.value = k; if (k === cur) o.selected = true; s.appendChild(o); });
    s.addEventListener('change', function () { cur = s.value; regSet(cur); onPick(); }); l.appendChild(s); ctl.appendChild(l); return s;
  }
  function bubble(pos, label, val, sub, onClick, mx, color) {
    var sz = Math.round(30 + 56 * Math.sqrt(val / (mx || 1))), b = el('div', 'bub'); b.style.width = b.style.height = sz + 'px'; b.style.setProperty('--c', color || css('--accent'));
    b.appendChild(document.createTextNode(label)); b.appendChild(el('small', null, sub)); if (onClick) b.addEventListener('click', onClick); overlay(pos, b, val); return b;
  }
  function overlay(pos, node, z, yAnchor) { var o = new kakao.maps.CustomOverlay({ position: pos, content: node, yAnchor: yAnchor == null ? 0.5 : yAnchor, zIndex: z || 1, clickable: true }); o.setMap(map); layer.push(o); return o; }
  function setLegend(items) {
    var lg = $('#legend'); clear(lg);
    items.forEach(function (it) { var s = el('span'); var i = el('i', it.line ? 'ln' : null); if (!it.line) i.style.background = it.color; s.appendChild(i); s.appendChild(document.createTextNode(it.label)); lg.appendChild(s); });
  }
  function loading(t) { var L = $('#loading'); L.hidden = !t; if (t) L.textContent = t; }

  /* ───── 1. 산업단지 지도 ───── */
  function cxCore(name) { return name.replace(/(일반산업단지|지방산업단지|국가산업단지|도시첨단산업단지|농공단지|산업단지|외국인투자지역)$/, ''); }
  function findCx(c) {
    // 카카오 장소 검색: 업종이 '산업단지'인 결과를 먼저 고르고, 없으면 이름을 줄여 다시 찾는다(받은 좌표는 저장하지 않음)
    return new Promise(function (res) {
      if (cxPos[c.i] !== undefined) return res(cxPos[c.i]);
      var sh = SID[c.sido], fu = FULL[sh] || '', core = cxCore(c.name);
      var inSido = function (d) { return d.address_name.indexOf(sh) === 0 || d.address_name.indexOf(fu) === 0; };
      var qs = [c.name, core + '산업단지', core + '산단', core + '농공단지'].filter(function (q, i, a) { return a.indexOf(q) === i; });
      var fallback = null;
      var next = function (k) {
        if (k >= qs.length) { var f = fallback; cxPos[c.i] = f ? new kakao.maps.LatLng(+f.y, +f.x) : null; cxAddr[c.i] = f ? (f.road_address_name || f.address_name) : ''; return res(cxPos[c.i]); }
        ps.keywordSearch(qs[k], function (docs, st) {
          var ok = st === kakao.maps.services.Status.OK ? docs.filter(inSido) : [];
          var best = ok.filter(function (d) { return /산업단지|농공단지|산단/.test(d.category_name || '') && d.place_name.replace(/\s/g, '').indexOf(core.slice(0, 2)) >= 0; })[0];
          if (best) { cxPos[c.i] = new kakao.maps.LatLng(+best.y, +best.x); cxAddr[c.i] = best.road_address_name || best.address_name; return res(cxPos[c.i]); }
          if (!fallback) fallback = ok.filter(function (d) { var pn = d.place_name.replace(/\s/g, ''); return pn.indexOf(core) >= 0 && /단지|산단/.test(pn); })[0] || null;
          next(k + 1);
        }, { size: 15 });
      };
      next(0);
    });
  }
  function drawCx() {
    wipe(); var ctl = $('#pv-ctl'); clear(ctl); sidoPicker(ctl, drawCx);
    setLegend(['국가', '일반', '농공'].map(function (k) { return { label: KIND[k][0], color: css(KIND[k][1]) }; }).concat([{ label: '도시첨단·외국인투자 등', color: css('--k-etc') }]));
    $('#src').textContent = '자료: 한국산업단지공단 「전국등록공장현황」(2024.12.31.) · 「전국산업단지현황통계」(' + qtxt(D.kicox.q) + ', 고용·생산·수출은 ' + qtxt(D.kicox.qy) + ') · 지도 © Kakao';
    if (!cur) { // 전국: 시도별 산업단지 수·등록공장 수
      $('#pv-h1').textContent = '전국 산업단지 지도';
      $('#pv-lead').textContent = '시도마다 산업단지 수와 단지 안 등록공장 수를 원으로 보여 줍니다. 시도를 누르거나 위에서 고르면 그 시도의 단지가 하나씩 나옵니다.';
      map.setLevel(13); map.setCenter(new kakao.maps.LatLng(36.2, 127.8));
      var agg = {}; D.cx.forEach(function (c) { var a = agg[c.sido] = agg[c.sido] || { n: 0, f: 0 }; a.n++; a.f += c.n; });
      var mx = Math.max.apply(null, Object.keys(agg).map(function (k) { return agg[k].f; }));
      Object.keys(agg).forEach(function (k) { if (!SID[k]) return; bubble(sidoLL(k), SID[k], agg[k].f, fmt(agg[k].n) + '곳', function () { cur = k; drawCx(); }, mx); });
      var s = $('#side'); clear(s); s.appendChild(el('h2', null, '시도별 산업단지'));
      s.appendChild(el('p', 'sub', '전국 ' + fmt(D.cx.length) + '개 단지 · 단지 안 등록공장 많은 순 · 누르면 그 시도로'));
      var ol = el('ol', 'rank'), ks = Object.keys(agg).filter(function (k) { return SID[k]; }).sort(function (a, b) { return agg[b].f - agg[a].f; });
      ks.forEach(function (k, i) { var li = el('li'); li.appendChild(el('span', null, String(i + 1))); li.appendChild(el('span', null, FULL[SID[k]])); li.appendChild(el('em', null, fmt(agg[k].n) + '곳 · 공장 ' + fmt(agg[k].f)));
        var bar = el('div', 'bar'), ib = el('i'); ib.style.width = (agg[k].f / mx * 100).toFixed(1) + '%'; bar.appendChild(ib); li.appendChild(bar); li.addEventListener('click', function () { cur = k; drawCx(); }); ol.appendChild(li); });
      s.appendChild(ol); return;
    }
    $('#pv-h1').textContent = FULL[SID[cur]] + ' 산업단지 지도';
    $('#pv-lead').textContent = '원 하나가 산업단지 하나입니다. 색은 단지 유형, 크기는 등록공장 수입니다. 단지를 누르면 분양·입주·가동 현황, 주소, 지도·위성·로드뷰가 열립니다.';
    map.setLevel(cur.length === 2 && ['11', '21', '22', '23', '24', '25', '26', '29'].indexOf(cur) >= 0 ? 9 : 11); map.setCenter(sidoLL(cur));
    var list = D.cx.filter(function (c) { return c.sido === cur; }), done = 0, max = Math.max.apply(null, list.map(function (c) { return c.n; }).concat([1])), my = cur;
    loading('산업단지 위치를 찾는 중입니다 (0/' + list.length + ')');
    var q = list.slice(), run = function () {
      var c = q.shift(); if (!c || tab !== 'cx' || cur !== my) return Promise.resolve();
      return findCx(c).then(function (pos) {
        done++; if (cur === my) loading(done < list.length ? '산업단지 위치를 찾는 중입니다 (' + done + '/' + list.length + ')' : '');
        if (!pos || tab !== 'cx' || cur !== my) return run();
        var sz = Math.round(12 + 34 * Math.sqrt(c.n / max)), d = el('div', 'dot');
        d.style.width = d.style.height = sz + 'px'; d.style.setProperty('--c', css(KIND[c.kind][1])); d.title = c.name + ' · 등록공장 ' + fmt(c.n) + '곳';
        if (c.n >= Math.max(30, max * 0.15)) d.appendChild(el('span', 'dot-lab', cxCore(c.name)));
        d.addEventListener('click', function () { pickCx(c, d); });
        overlay(pos, d, c.n);
        c._node = d;
        return run();
      });
    };
    Promise.all([run(), run(), run(), run(), run(), run()]).then(function () { if (cur === my) loading(''); });
    setTimeout(function () { if (tab === 'cx' && cur === my) loading(''); }, 20000); // 응답이 없는 검색이 있어도 안내는 20초 뒤 닫는다
    cxSide();
  }
  function qtxt(q) { return q.slice(0, 4) + '년 ' + (+q.slice(4, 6)) + '월 말'; }
  function cxSide() {
    var s = $('#side'); clear(s);
    var mine = D.cx.filter(function (c) { return c.sido === cur; });
    s.appendChild(el('h2', null, '등록공장이 많은 산업단지'));
    s.appendChild(el('p', 'sub', FULL[SID[cur]] + ' ' + mine.length + '개 단지 가운데 상위 ' + Math.min(15, mine.length) + '곳 · 이름을 누르면 지도로 이동'));
    var ol = el('ol', 'rank'), top = mine.slice().sort(function (a, b) { return b.n - a.n; }).slice(0, 15), mx = (top[0] || { n: 1 }).n;
    top.forEach(function (c, k) {
      var li = el('li'); li.appendChild(el('span', null, String(k + 1))); li.appendChild(el('span', null, c.name)); li.appendChild(el('em', null, fmt(c.n) + '곳'));
      var bar = el('div', 'bar'), i = el('i'); i.style.width = (c.n / mx * 100).toFixed(1) + '%'; bar.appendChild(i); li.appendChild(bar);
      li.addEventListener('click', function () { findCx(c).then(function (p) { if (p) { map.setLevel(6); map.panTo(p); } pickCx(c, c._node); }); });
      ol.appendChild(li);
    });
    s.appendChild(ol);
    var kc = {}; mine.forEach(function (c) { kc[c.kind] = (kc[c.kind] || 0) + 1; });
    s.appendChild(el('p', 'note', '유형별 단지 수: ' + Object.keys(kc).map(function (k) { return KIND[k][0] + ' ' + kc[k]; }).join(', ') + '. 등록공장 수는 공장등록 주소의 단지명 기준이며 회사명은 법인만 공개 자료에 있습니다.'));
  }
  function pickCx(c, node) {
    if (selCx && selCx._node) selCx._node.classList.remove('on'); selCx = c; if (node) node.classList.add('on');
    var s = $('#side'); clear(s);
    var k = c.k != null ? D.kicox.rows[c.k] : null;
    var h = el('h2'); var t = el('span', 'tag', KIND[c.kind][0]); t.style.background = css(KIND[c.kind][1]); h.appendChild(t); h.appendChild(document.createTextNode(c.name)); s.appendChild(h);
    s.appendChild(el('p', 'sub', FULL[SID[c.sido]] + ' ' + (c.sgg !== FULL[SID[c.sido]] ? c.sgg : '') + (k ? ' · 조성 ' + k.state : '')));
    var kp = el('div', 'kpis');
    function add(label, val, small, wide) { var b = el('div', 'kpi' + (wide ? ' wide' : '')); b.appendChild(el('span', null, label)); b.appendChild(el('b', null, val)); if (small) b.appendChild(el('small', null, small)); kp.appendChild(b); }
    add('등록공장', fmt(c.n) + '곳', '법인 ' + fmt(c.corp) + '곳');
    if (k) {
      add('분양률', k.sale != null ? fmt(k.sale, 1) + '%' : '–', '산업시설구역');
      add('입주업체', k.tenant != null ? fmt(k.tenant) + '개' : '–', qtxt(D.kicox.q));
      add('가동업체', k.op != null ? fmt(k.op) + '개' : '–', k.tenant ? '가동률 ' + fmt(k.op / k.tenant * 100, 1) + '%' : '');
      if (k.emp != null) add('고용', fmt(k.emp) + '명', qtxt(D.kicox.qy));
      if (k.prod != null) add('연간 생산', k.prod >= 1e6 ? fmt(k.prod / 1e6, 2) + '조 원' : fmt(k.prod / 100, 0) + '억 원', (+D.kicox.qy.slice(0, 4)) + '년');
      if (k.exp != null && k.exp > 0) add('연간 수출', k.exp >= 1e5 ? fmt(k.exp / 1e5, 1) + '억 달러' : fmt(k.exp / 1e3, 1) + '백만 달러', (+D.kicox.qy.slice(0, 4)) + '년', true);
    }
    s.appendChild(kp);
    if (c.prod && c.prod.length) { s.appendChild(el('p', 'sub', '많이 만드는 생산품')); var pr = el('div', 'prods'); c.prod.forEach(function (p) { pr.appendChild(el('span', null, p)); }); s.appendChild(pr); }
    var pos = cxPos[c.i];
    if (pos) place(s, { title: c.name, pos: pos, addr: cxAddr[c.i] });
    var back = el('button', 'btn', '목록으로'); back.type = 'button'; back.addEventListener('click', function () { if (selCx && selCx._node) selCx._node.classList.remove('on'); selCx = null; cxSide(); });
    var ab = el('div', 'acts'); ab.appendChild(back); s.appendChild(ab);
    s.appendChild(el('p', 'note', k ? '분양·입주·가동은 한국산업단지공단 통계의 ‘' + k.name + '’ 값입니다. 고용·생산·수출은 공단이 2025년 3분기부터 공표를 멈춰 ' + (+D.kicox.qy.slice(0, 4)) + '년 값입니다.' : '이 단지는 한국산업단지공단 「전국산업단지현황통계」에 같은 이름의 단지가 없어(농공단지 등) 등록공장 수만 보입니다.'));
  }
  /* 위치 보기(주소 · 지도/위성/로드뷰 · 카카오맵) + 입지 진단(주변 생활·교통 시설) */
  function place(s, o) {
    var box = el('div', 'place');
    if (o.addr) { var ad = el('p', 'addr'); ad.appendChild(el('span', null, '주소')); ad.appendChild(document.createTextNode(o.addr)); box.appendChild(ad); }
    var seg = el('div', 'seg');
    [['map', '지도'], ['sky', '위성'], ['rv', '로드뷰']].forEach(function (v) {
      var b = el('button', null, v[1]); b.type = 'button'; b.setAttribute('aria-pressed', v[0] === 'map' ? 'true' : 'false');
      b.addEventListener('click', function () {
        seg.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        if (v[0] === 'rv') { openRv(o.title, o.pos); return; }
        $('#rv').hidden = true; map.setMapTypeId(v[0] === 'sky' ? kakao.maps.MapTypeId.HYBRID : kakao.maps.MapTypeId.ROADMAP);
        map.setLevel(v[0] === 'sky' ? 4 : 5); map.panTo(o.pos);
      });
      seg.appendChild(b);
    });
    var a = el('a', 'btn', '카카오맵에서 열기'); a.href = 'https://map.kakao.com/link/map/' + encodeURIComponent(o.title) + ',' + o.pos.getLat() + ',' + o.pos.getLng(); a.target = '_blank'; a.rel = 'noopener';
    var row = el('div', 'acts'); row.appendChild(seg); row.appendChild(a); box.appendChild(row);
    s.appendChild(box);
    if (marker) marker.setMap(null); marker = new kakao.maps.Marker({ position: o.pos, map: map, title: o.title });
    diag(s, o.pos);
  }
  var CAT = [['학교', 'SC4', 3000], ['어린이집·유치원', 'PS3', 3000], ['병원', 'HP8', 3000], ['약국', 'PM9', 3000], ['대형마트', 'MT1', 5000], ['편의점', 'CS2', 2000], ['음식점', 'FD6', 1000], ['은행', 'BK9', 3000], ['숙박', 'AD5', 3000], ['공공기관', 'PO3', 3000],
    ['지하철역', 'SW8', 5000], ['고속도로 나들목', 'kw:IC', 20000], ['기차역', 'kw:기차역', 20000], ['버스터미널', 'kw:버스터미널', 20000]];
  function diag(s, pos) {
    var my = ++diagSeq, sec = el('div', 'diag');
    sec.appendChild(el('h3', null, '입지 진단 · 주변 생활·교통 시설'));
    var tb = el('table'), th = el('thead'), tr = el('tr'); ['구분', '반경', '수', '가장 가까운 곳'].forEach(function (h) { tr.appendChild(el('th', null, h)); }); th.appendChild(tr); tb.appendChild(th);
    var tbody = el('tbody'); tb.appendChild(tbody); sec.appendChild(tb);
    sec.appendChild(el('p', 'note', '카카오 지도 장소 검색으로 화면을 열 때마다 새로 찾은 값입니다(저장·내려받기 없음). 카카오 검색은 한 번에 45곳까지만 세어 그 이상은 ‘45곳 이상’으로 적습니다. 거리는 직선거리입니다.'));
    s.appendChild(sec);
    CAT.forEach(function (c) {
      var r = el('tr'); r.appendChild(el('td', null, c[0])); r.appendChild(el('td', null, c[2] >= 1000 ? c[2] / 1000 + 'km' : c[2] + 'm'));
      var n = el('td', 'num', '…'), near = el('td', null, ''); r.appendChild(n); r.appendChild(near); tbody.appendChild(r);
      var done = function (docs, st, pg) {
        if (my !== diagSeq) return;
        if (st !== kakao.maps.services.Status.OK) { n.textContent = '0'; near.textContent = '반경 안에 없음'; return; }
        if (c[1] === 'kw:IC') docs = docs.filter(function (d) { return /IC|나들목/.test(d.place_name) && /교통|도로|고속/.test(d.category_name || ''); });
        if (c[1] === 'kw:기차역') docs = docs.filter(function (d) { return /기차역|철도/.test(d.category_name || ''); });
        if (c[1] === 'kw:버스터미널') docs = docs.filter(function (d) { return /터미널/.test(d.category_name || '') || /터미널/.test(d.place_name); });
        var total = c[1].indexOf('kw:') === 0 ? docs.length : pg.totalCount;
        n.textContent = c[1].indexOf('kw:') === 0 ? (docs.length >= 15 ? '15곳 이상' : docs.length + '곳') : (total >= 45 ? '45곳 이상' : total + '곳');
        var d = docs[0]; near.textContent = d ? d.place_name + ' · ' + (d.distance >= 1000 ? fmt(d.distance / 1000, 1) + 'km' : fmt(+d.distance) + 'm') : '반경 안에 없음';
      };
      var opt = { location: pos, radius: c[2], sort: kakao.maps.services.SortBy.DISTANCE };
      if (c[1].indexOf('kw:') === 0) ps.keywordSearch(c[1].slice(3), done, opt); else ps.categorySearch(c[1], done, opt);
    });
  }
  function openRv(title, pos) {
    if (!pos) return;
    $('#rv').hidden = false; $('#rv-title').textContent = title + ' 로드뷰';
    if (!rv) { rv = new kakao.maps.Roadview($('#rvbox')); rvc = new kakao.maps.RoadviewClient(); }
    rvc.getNearestPanoId(pos, 500, function (id) {
      if (id) { rv.setPanoId(id, pos); setTimeout(function () { rv.relayout(); }, 50); }
      else { $('#rv-title').textContent = title + ' · 반경 500m 안에 로드뷰 사진이 없습니다'; }
    });
  }


  /* ───── 기업·일자리: 국민연금 가입 사업장 — 일자리 원 지도(전국 → 시도 → 시군구), 누르면 정보, 아래에 지역 명단·회사 세부 명단 ───── */
  var job = { sido: '', sgg: '', q: '', m: 'emp', lim: 200 }, NPSIX = null, NPS = {}, NPSS = null, jobSeq = 0;
  var JM = { emp: ['가입자(일자리)', '명'], n: ['사업장', '곳'], corp: ['법인 사업장', '곳'], new: ['이달 신규 가입', '명'] };
  function npsIx() { return NPSIX ? Promise.resolve(NPSIX) : fetch('../data/nps/companies-index.json').then(function (r) { return r.json(); }).then(function (d) { NPSIX = d; return d; }); }
  function npsSum() {
    return NPSS ? Promise.resolve(NPSS) : fetch('../data/nps/summary.json').then(function (r) { return r.json(); }).then(function (d) {
      NPSS = d; var ym = (d.meta || {}).ym || ''; if (ym) NPSYM = ym.slice(0, 4) + '년 ' + (+ym.slice(5, 7)) + '월'; return d;
    });
  }
  function npsList(full, sgg) { // 시군구 하나의 법인 목록(가입자 10명 이상)
    var k = full + '|' + sgg;
    if (NPS[k]) return Promise.resolve(NPS[k]);
    return npsIx().then(function (ix) { if (!ix[k]) return []; return fetch('../data/nps/companies/' + ix[k]).then(function (r) { return r.json(); }).then(function (d) { NPS[k] = d; return d; }); });
  }
  function sggLL(full, name) { // 시군구청 소재지 근처(카카오 주소 검색, 저장하지 않음)
    var k = full + '|' + name;
    return new Promise(function (res) {
      if (sgPos[k] !== undefined) return res(sgPos[k]);
      gc.addressSearch(full + ' ' + name, function (docs, st) { sgPos[k] = st === kakao.maps.services.Status.OK && docs[0] ? new kakao.maps.LatLng(+docs[0].y, +docs[0].x) : null; res(sgPos[k]); });
    });
  }
  function csvDl(name, head, rows) {
    var esc = function (c) { c = c == null ? '' : String(c); return /[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; };
    var url = URL.createObjectURL(new Blob(['﻿' + [head].concat(rows).map(function (r) { return r.map(esc).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    var a = el('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }
  function csvBtn(box, label, name, head, rowsFn) { var b = el('button', 'btn csv', label); b.type = 'button'; b.addEventListener('click', function () { csvDl(name, head, rowsFn()); }); box.appendChild(b); return b; }
  function pctTxt(a, b) { return b ? fmt(a / b * 100, 1) + '%' : '–'; }
  function drawJob() {
    var my = ++jobSeq;
    wipe(); var ctl = $('#pv-ctl'); clear(ctl); var below = $('#below'); clear(below); below.hidden = false;
    if (cur && cur !== job.sido && SID[cur]) { job.sido = cur; job.sgg = ''; }
    var full = job.sido ? FULL[SID[job.sido]] : '';
    $('#pv-h1').textContent = job.sgg ? full + ' ' + job.sgg + ' 기업·일자리' : job.sido ? full + ' 시군구별 기업·일자리' : '전국 시도별 기업·일자리';
    $('#pv-lead').textContent = '국민연금 가입 사업장의 가입자 수를 일자리로 보고 지역마다 원의 크기로 보여 줍니다. 원을 누르면 그 지역 정보가 나오고, 지도 아래에 지역 명단과 회사 세부 명단이 이어집니다.';
    var l0 = el('label', null, '지역'), s0 = el('select'), o0 = el('option', null, '전국'); o0.value = ''; s0.appendChild(o0);
    Object.keys(SID).forEach(function (k) { var o = el('option', null, FULL[SID[k]]); o.value = k; if (k === job.sido) o.selected = true; s0.appendChild(o); });
    l0.appendChild(s0); ctl.appendChild(l0);
    s0.addEventListener('change', function () { job.sido = s0.value; cur = s0.value; regSet(cur); job.sgg = ''; job.q = ''; job.lim = 200; drawJob(); });
    Object.keys(JM).forEach(function (m) { var b = el('button', 'chip', JM[m][0]); b.type = 'button'; b.setAttribute('aria-pressed', job.m === m ? 'true' : 'false'); b.addEventListener('click', function () { job.m = m; drawJob(); }); ctl.appendChild(b); });
    if (job.sgg) { var up = el('button', 'chip', '↑ ' + full + ' 전체'); up.type = 'button'; up.addEventListener('click', function () { job.sgg = ''; job.q = ''; job.lim = 200; drawJob(); }); ctl.appendChild(up); }
    map.setMapTypeId(kakao.maps.MapTypeId.ROADMAP);
    setLegend([{ label: '원 크기 = ' + JM[job.m][0] + ' 수', color: css('--accent') }]);
    loading('일자리 자료를 불러오는 중입니다');
    npsSum().then(function (S) {
      if (my !== jobSeq) return;
      var R = S.regions, M = job.m, rows;
      if (!job.sido) {
        rows = Object.keys(SID).filter(function (k) { return R[FULL[SID[k]]]; }).map(function (k) { return { id: k, name: FULL[SID[k]], short: SID[k], r: R[FULL[SID[k]]] }; });
      } else {
        rows = Object.keys(R).filter(function (k) { return k.indexOf(full + '|') === 0; }).map(function (k) { var n = k.split('|')[1]; return { id: n, name: n, short: n, r: R[k] }; });
      }
      rows.sort(function (a, b) { return b.r[M] - a.r[M]; });
      var mx = Math.max.apply(null, rows.map(function (x) { return x.r[M]; }).concat([1]));
      var scope = job.sido ? R[full] : R['전국'], scopeName = job.sido ? full : '전국';
      // 지도: 원
      var pick = function (x) { if (!job.sido) { job.sido = x.id; cur = x.id; job.sgg = ''; } else job.sgg = x.id; job.q = ''; job.lim = 200; drawJob(); };
      if (!job.sido) {
        map.setLevel(13); map.setCenter(new kakao.maps.LatLng(36.2, 127.8));
        rows.forEach(function (x) { bubble(sidoLL(x.id), x.short, x.r[M], fmt(x.r[M]), function () { pick(x); }, mx); });
        loading('');
      } else {
        if (!job.sgg) { map.setLevel(['11', '21', '22', '23', '24', '25', '26', '29'].indexOf(job.sido) >= 0 ? 9 : 11); map.setCenter(sidoLL(job.sido)); }
        var q = rows.slice(), run = function () {
          var x = q.shift(); if (!x || my !== jobSeq) return Promise.resolve();
          return sggLL(full, x.name).then(function (pos) {
            if (my !== jobSeq || !pos) return run();
            var b = bubble(pos, x.short.length > 5 ? x.short.slice(0, 5) : x.short, x.r[M], fmt(x.r[M]), function () { pick(x); }, mx);
            if (job.sgg === x.id) { b.classList.add('on'); map.setLevel(8); map.panTo(pos); }
            return run();
          });
        };
        Promise.all([run(), run(), run(), run(), run(), run()]).then(function () { if (my === jobSeq) loading(''); });
        setTimeout(function () { if (my === jobSeq) loading(''); }, 15000);
      }
      // 옆: 고른 지역 요약 + 아래 단계 순위
      var cr = job.sgg ? R[full + '|' + job.sgg] : scope, crName = job.sgg ? full + ' ' + job.sgg : scopeName;
      var s = $('#side'); clear(s);
      s.appendChild(el('h2', null, crName));
      s.appendChild(el('p', 'sub', '국민연금 가입 사업장 · ' + NPSYM + ' 자료'));
      if (cr) {
        var kp = el('div', 'kpis');
        var add = function (label, val, small) { var b = el('div', 'kpi'); b.appendChild(el('span', null, label)); b.appendChild(el('b', null, val)); if (small) b.appendChild(el('small', null, small)); kp.appendChild(b); };
        add('가입자(일자리)', fmt(cr.emp) + '명', job.sido ? (job.sgg ? scopeName + '의 ' + pctTxt(cr.emp, scope.emp) : '전국의 ' + pctTxt(cr.emp, R['전국'].emp)) : '');
        add('사업장', fmt(cr.n) + '곳', '법인 ' + fmt(cr.corp) + '곳');
        add('이달 신규 가입', fmt(cr.new) + '명', NPSYM);
        add('이달 자격 상실', fmt(cr.lost) + '명', '순증 ' + (cr.new - cr.lost >= 0 ? '+' : '−') + fmt(Math.abs(cr.new - cr.lost)) + '명');
        s.appendChild(kp);
        var ind = (cr.ind || []).filter(function (x) { return x[0] !== '업종 미상'; }).slice(0, 5);
        if (ind.length) { s.appendChild(el('p', 'sub', '가입자가 많은 업종')); var ol0 = el('ol', 'rank'), imx = ind[0][1]; ind.forEach(function (x, i) { var li = el('li'); li.appendChild(el('span', null, String(i + 1))); li.appendChild(el('span', null, x[0].replace(/\s+/g, ' '))); li.appendChild(el('em', null, fmt(x[1]) + '명')); var bar = el('div', 'bar'), ib = el('i'); ib.style.width = (x[1] / imx * 100).toFixed(1) + '%'; bar.appendChild(ib); li.appendChild(bar); li.style.cursor = 'default'; ol0.appendChild(li); }); s.appendChild(ol0); }
      }
      if (!job.sgg) {
        s.appendChild(el('p', 'sub', (job.sido ? '시군구' : '시도') + '별 ' + JM[M][0] + ' 순위 (누르면 그 지역으로)'));
        var ol = el('ol', 'rank');
        rows.forEach(function (x, i) { var li = el('li'); li.appendChild(el('span', null, String(i + 1))); li.appendChild(el('span', null, x.name)); li.appendChild(el('em', null, fmt(x.r[M]) + JM[M][1])); var bar = el('div', 'bar'), ib = el('i'); ib.style.width = (x.r[M] / mx * 100).toFixed(1) + '%'; bar.appendChild(ib); li.appendChild(bar); li.addEventListener('click', function () { pick(x); }); ol.appendChild(li); });
        s.appendChild(ol);
      }
      s.appendChild(el('p', 'note', '가입자 수는 국민연금 가입자 기준이라 실제 직원 수와 다를 수 있고, 본사 등 신고한 사업장 주소로 셉니다. 원 위치는 시도·시군구청 소재지 근처입니다.'));
      // 아래: 지역 명단(표)
      var sec1 = el('section', 'pv-tblsec');
      sec1.appendChild(el('h3', null, (job.sido ? full + ' 시군구' : '전국 시도') + '별 기업·일자리 명단'));
      var head1 = ['순위', job.sido ? '시군구' : '시도', '사업장', '법인 사업장', '가입자(일자리)', '가입자 비중', '이달 신규', '이달 상실', '가장 많은 업종'];
      var tot = scope ? scope.emp : 0;
      var body1 = rows.map(function (x, i) { var top = (x.r.ind || []).filter(function (y) { return y[0] !== '업종 미상'; })[0]; return [i + 1, x.name, x.r.n, x.r.corp, x.r.emp, tot ? +(x.r.emp / tot * 100).toFixed(2) : '', x.r.new, x.r.lost, top ? top[0].replace(/\s+/g, ' ') : '']; });
      var tw = el('div', 'tblwrap'), tb = el('table', 'tbl'), th = el('thead'), tr = el('tr');
      head1.forEach(function (h) { tr.appendChild(el('th', null, h)); }); th.appendChild(tr); tb.appendChild(th);
      var tbd = el('tbody');
      body1.forEach(function (r, i) { var t = el('tr'); r.forEach(function (c, k) { t.appendChild(el('td', k >= 2 && k <= 7 ? 'num' : null, k >= 2 && k <= 7 && c !== '' ? (k === 5 ? fmt(c, 1) + '%' : fmt(c)) : String(c))); }); if (job.sgg === rows[i].id) t.className = 'on'; t.addEventListener('click', function () { pick(rows[i]); }); tbd.appendChild(t); });
      tb.appendChild(tbd); tw.appendChild(tb); sec1.appendChild(tw);
      var f1 = el('div', 'tblfoot'); csvBtn(f1, 'CSV 내려받기', (job.sido ? full + '_시군구별' : '전국_시도별') + '_국민연금_일자리_' + NPSYM, head1, function () { return body1; }); sec1.appendChild(f1);
      below.appendChild(sec1);
      // 아래: 회사 세부 명단(법인, 가입자 10명 이상)
      var sec2 = el('section', 'pv-tblsec'); below.appendChild(sec2);
      sec2.appendChild(el('h3', null, (job.sgg ? full + ' ' + job.sgg : job.sido ? full : '전국') + ' 회사 세부 명단'));
      if (!job.sido) { sec2.appendChild(el('p', 'note', '시도를 고르거나 지도의 원을 누르면 그 지역의 회사 명단(가입자 10명 이상 법인)이 여기에 나옵니다.')); return; }
      var wait = el('p', 'note', '명단을 불러오는 중입니다'); sec2.appendChild(wait);
      var sggs = job.sgg ? [job.sgg] : rows.map(function (x) { return x.name; });
      Promise.all(sggs.map(function (g) { return npsList(full, g).then(function (l) { return l.map(function (x) { return [g].concat(x); }); }); })).then(function (parts) {
        if (my !== jobSeq) return;
        wait.remove();
        var all = [].concat.apply([], parts).sort(function (a, b) { return b[3] - a[3]; });
        var tools = el('div', 'tbltools'), qi = el('input'); qi.type = 'search'; qi.placeholder = '회사 이름이나 업종으로 찾기'; qi.value = job.q; qi.setAttribute('aria-label', '회사 이름이나 업종으로 찾기'); tools.appendChild(qi);
        var cnt = el('span', 'note'); tools.appendChild(cnt); sec2.appendChild(tools);
        var tw2 = el('div', 'tblwrap'), tb2 = el('table', 'tbl'), th2 = el('thead'), tr2 = el('tr');
        var head2 = ['순위', '회사명', '시군구', '업종', '가입자', '이달 신규', '이달 상실', '가입 연도'];
        head2.forEach(function (h) { tr2.appendChild(el('th', null, h)); }); th2.appendChild(tr2); tb2.appendChild(th2);
        var tbd2 = el('tbody'); tb2.appendChild(tbd2); tw2.appendChild(tb2); sec2.appendChild(tw2);
        var more = el('button', 'btn', '더 보기'); more.type = 'button';
        var filt = function () { var f = job.q; return f ? all.filter(function (x) { return (x[1] + ' ' + x[2] + ' ' + (x[7] || '')).indexOf(f) >= 0; }) : all; };
        var fill = function () {
          clear(tbd2); var f = filt();
          cnt.textContent = '가입자 10명 이상 법인 ' + fmt(all.length) + '곳' + (job.q ? ' 가운데 ‘' + job.q + '’ ' + fmt(f.length) + '곳' : '') + ' · 가입자 많은 순 · 이름을 누르면 지도에서 위치를 찾습니다';
          f.slice(0, job.lim).forEach(function (x, i) {
            var t = el('tr'), nm = el('td'), a = el('button', 'lnk', x[1]); a.type = 'button'; a.addEventListener('click', function () { job.sggPick = x[0]; pickCo(x.slice(1), x[0]); window.scrollTo({ top: 0, behavior: 'smooth' }); }); nm.appendChild(a);
            t.appendChild(el('td', 'num', String(i + 1))); t.appendChild(nm); t.appendChild(el('td', null, x[0]));
            t.appendChild(el('td', null, x[2] + (x[7] ? ' ※' : ''))); t.appendChild(el('td', 'num', fmt(x[3]))); t.appendChild(el('td', 'num', fmt(x[4]))); t.appendChild(el('td', 'num', fmt(x[5]))); t.appendChild(el('td', 'num', x[6] || ''));
            tbd2.appendChild(t);
          });
          more.hidden = f.length <= job.lim; more.textContent = '더 보기(' + fmt(Math.min(200, f.length - job.lim)) + '곳 더)';
        };
        more.addEventListener('click', function () { job.lim += 200; fill(); });
        qi.addEventListener('input', function () { job.q = qi.value.trim(); job.lim = 200; fill(); });
        fill(); sec2.appendChild(more);
        var f2 = el('div', 'tblfoot');
        csvBtn(f2, 'CSV 내려받기', (job.sgg ? full + '_' + job.sgg : full) + '_국민연금_가입법인_' + NPSYM, ['시군구', '회사명', '업종(보정 반영)', '가입자', '이달 신규', '이달 상실', '가입 연도', '원자료 업종(보정한 경우)'], function () { return filt().map(function (x) { return [x[0], x[1], x[2], x[3], x[4], x[5], x[6], x[7] || '']; }); });
        sec2.appendChild(f2);
        sec2.appendChild(el('p', 'note', '※ 표시는 원자료 업종이 실제 주된 사업과 달라 보정한 사업장입니다(내려받기 파일에 원자료 업종을 함께 적음). 개인사업장은 이름을 싣지 않고 위 지역 수에만 들어갑니다.'));
      });
    });
    $('#src').textContent = '자료: 국민연금공단 「국민연금 가입 사업장 내역」(공공데이터포털) · 원 위치와 회사 위치는 카카오 지도 검색으로 화면을 열 때 찾고 저장하지 않음 · 지도 © Kakao';
  }
  var NPSYM = '2026년 10월';
  function pickCo(x, sggName) {
    var s = $('#side'); clear(s); var full = FULL[SID[job.sido]], sh = SID[job.sido], sgg = sggName || job.sgg;
    s.appendChild(el('h2', null, x[0]));
    s.appendChild(el('p', 'sub', full + ' ' + sgg + ' · ' + x[1]));
    var kp = el('div', 'kpis');
    function add(label, val, small) { var b = el('div', 'kpi'); b.appendChild(el('span', null, label)); b.appendChild(el('b', null, val)); if (small) b.appendChild(el('small', null, small)); kp.appendChild(b); }
    add('국민연금 가입자', fmt(x[2]) + '명', NPSYM);
    add('이번 달 입사·퇴사', '+' + fmt(x[3]) + ' / −' + fmt(x[4]), NPSYM);
    if (x[5]) add('국민연금 가입', x[5] + '년', '사업장이 처음 가입한 해');
    add('업종', x[1].length > 14 ? x[1].slice(0, 14) + '…' : x[1], x[6] ? '원자료 업종: ' + x[6] : '');
    s.appendChild(kp);
    var wait = el('p', 'note', '카카오 지도에서 위치를 찾는 중입니다'); s.appendChild(wait);
    var nm = x[0].replace(/\(주\)|주식회사|\(유\)|유한회사|\(재\)|\(사\)/g, ' ').replace(/\s+/g, ' ').trim();
    ps.keywordSearch(nm + ' ' + sgg.replace(/(시|군|구)$/, ''), function (docs, st) {
      var d = st === kakao.maps.services.Status.OK ? docs.filter(function (d) { return d.address_name.indexOf(sh) === 0 || d.address_name.indexOf(full) === 0; })[0] : null;
      if (!d) { wait.textContent = '카카오 지도에서 이 회사 위치를 찾지 못했습니다. 회사 이름을 바꿔 검색해 보세요.'; return; }
      wait.remove();
      var pos = new kakao.maps.LatLng(+d.y, +d.x); map.setLevel(5); map.panTo(pos);
      place(s, { title: d.place_name, pos: pos, addr: d.road_address_name || d.address_name });
      var back = el('button', 'btn', '목록으로'); back.type = 'button'; back.addEventListener('click', function () { drawJob(); }); var ab = el('div', 'acts'); ab.appendChild(back); s.appendChild(ab);
    }, { size: 10 });
  }

  /* ───── 2. 공장 분포(전국 → 시도 → 시군구) ───── */
  var facKey = -1;
  function findSgg(g) {
    return new Promise(function (res) {
      if (sgPos[g.id] !== undefined) return res(sgPos[g.id]);
      var full = FULL[SID[g.sido]] || '';
      gc.addressSearch(g.id === '29' ? full : full + ' ' + g.name, function (docs, st) { sgPos[g.id] = st === kakao.maps.services.Status.OK && docs[0] ? new kakao.maps.LatLng(+docs[0].y, +docs[0].x) : null; res(sgPos[g.id]); });
    });
  }
  function facVal(g) { return facKey === -1 ? g.n : facKey === -2 ? g.corp : g.kw[facKey]; }
  function drawFac() {
    wipe(); var ctl = $('#pv-ctl'); clear(ctl); sidoPicker(ctl, drawFac);
    [[-1, '전체'], [-2, '법인']].concat(D.fac.kw.map(function (k, i) { return [i, k]; })).forEach(function (o) {
      var b = el('button', 'chip', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', facKey === o[0] ? 'true' : 'false');
      b.addEventListener('click', function () { facKey = o[0]; drawFac(); }); ctl.appendChild(b);
    });
    var label = facKey === -1 ? '전체 등록공장' : facKey === -2 ? '법인 공장' : '‘' + D.fac.kw[facKey] + '’ 품목 공장';
    setLegend([{ label: '원 크기 = ' + label + ' 수', color: css('--accent') }]);
    var all = D.fac.sgg, total = all.reduce(function (t, g) { return t + g.n; }, 0);
    $('#src').textContent = '자료: 한국산업단지공단 「전국등록공장현황」(2024.12.31. 기준, 전국 ' + fmt(total + D.fac.unknown) + '곳 가운데 시군구가 확인된 ' + fmt(total) + '곳) · 원 위치는 시도·시군구청 소재지 · 지도 © Kakao';
    var s = $('#side'); clear(s);
    var rows, unitName, onRow;
    if (!cur) {
      $('#pv-h1').textContent = '전국 시도별 등록공장'; $('#pv-lead').textContent = '시도마다 등록공장 수를 원의 크기로 보여 줍니다. 시도를 누르면 시군구별로, 품목군을 누르면 생산품 이름에 그 품목이 들어간 공장만 셉니다.';
      map.setLevel(13); map.setCenter(new kakao.maps.LatLng(36.2, 127.8));
      var by = {}; all.forEach(function (g) { var a = by[g.sido] = by[g.sido] || { id: g.sido, name: FULL[SID[g.sido]], sido: g.sido, v: 0 }; a.v += facVal(g); });
      rows = Object.keys(by).filter(function (k) { return SID[k]; }).map(function (k) { return by[k]; });
      var mx = Math.max.apply(null, rows.map(function (r) { return r.v; })) || 1;
      rows.forEach(function (r) { if (r.v) bubble(sidoLL(r.id), SID[r.id], r.v, fmt(r.v), function () { cur = r.id; drawFac(); }, mx); });
      unitName = '시도'; onRow = function (r) { cur = r.id; drawFac(); };
    } else {
      $('#pv-h1').textContent = FULL[SID[cur]] + ' 시군구별 등록공장'; $('#pv-lead').textContent = '시군구마다 등록공장 수를 원의 크기로 보여 줍니다. 품목군을 누르면 생산품 이름에 그 품목이 들어간 공장만 셉니다.';
      map.setLevel(['11', '21', '22', '23', '24', '25', '26', '29'].indexOf(cur) >= 0 ? 9 : 11); map.setCenter(sidoLL(cur));
      rows = all.filter(function (g) { return g.sido === cur; }).map(function (g) { return { id: g.id, name: g.name, sido: g.sido, v: facVal(g), g: g }; });
      var mx2 = Math.max.apply(null, rows.map(function (r) { return r.v; }).concat([1])), my = cur;
      loading('시군구 위치를 찾는 중입니다');
      Promise.all(rows.map(function (r) { return findSgg(r.g); })).then(function () {
        loading(''); if (tab !== 'fac' || cur !== my) return;
        rows.forEach(function (r) { var p = sgPos[r.id]; if (p && r.v) bubble(p, r.name.replace(/(시|군|구)$/, '') || r.name, r.v, fmt(r.v), null, mx2); });
      });
      unitName = '시군구'; onRow = function (r) { var p = sgPos[r.id]; if (p) { map.setLevel(8); map.panTo(p); } };
    }
    var tot = rows.reduce(function (t, r) { return t + r.v; }, 0), mxr = Math.max.apply(null, rows.map(function (r) { return r.v; }).concat([1]));
    s.appendChild(el('h2', null, unitName + '별 ' + label));
    s.appendChild(el('p', 'sub', (cur ? FULL[SID[cur]] : '전국') + ' 합계 ' + fmt(tot) + '곳'));
    var ol = el('ol', 'rank'); rows.sort(function (a, b) { return b.v - a.v; });
    rows.forEach(function (r, k) {
      var li = el('li'); li.appendChild(el('span', null, String(k + 1))); li.appendChild(el('span', null, r.name)); li.appendChild(el('em', null, fmt(r.v) + '곳 · ' + fmt(tot ? r.v / tot * 100 : 0, 1) + '%'));
      var bar = el('div', 'bar'), i = el('i'); i.style.width = (r.v / mxr * 100).toFixed(1) + '%'; bar.appendChild(i); li.appendChild(bar);
      li.addEventListener('click', function () { onRow(r); }); ol.appendChild(li);
    });
    s.appendChild(ol);
    s.appendChild(el('p', 'note', '품목군은 공장등록 생산품 이름에 들어간 낱말로 센 값이라 한 공장이 두 품목군에 함께 들어갈 수 있습니다. 회사 이름은 표시하지 않습니다.'));
  }

  /* ───── 3. 산업연관 흐름 ───── */
  var io = { from: '경북', sec: 'C12', m: 'p' };
  function curve(a, b, bend) {
    var pts = [], la = a[0], lo = a[1], lb = b[0], lob = b[1], mx = (la + lb) / 2, my = (lo + lob) / 2, dx = lb - la, dy = lob - lo;
    var cx = mx - dy * bend, cy = my + dx * bend;
    for (var t = 0; t <= 1.0001; t += 1 / 24) { var u = 1 - t; pts.push(new kakao.maps.LatLng(u * u * la + 2 * u * t * cx + t * t * lb, u * u * lo + 2 * u * t * cy + t * t * lob)); }
    return pts;
  }
  function drawIo() {
    wipe(); var X = D.io, R = X.regions, si = X.sectors.map(function (s) { return s[0]; }).indexOf(io.sec);
    var row = X.sec[io.from][si], vals = row[io.m], ri = R.indexOf(io.from), own = vals[ri], tot = vals.reduce(function (a, b) { return a + b; }, 0), oth = tot - own;
    var secName = X.sectors[si][1], M = io.m === 'p' ? '생산' : '부가가치';
    $('#pv-h1').textContent = '산업연관 흐름: ' + io.from + ' ' + secName;
    $('#pv-lead').textContent = io.from + ' ' + secName + ' 제품의 최종수요가 1단위 늘어날 때, 각 시도에서 직간접으로 늘어나는 ' + M + '을 선의 굵기로 그렸습니다(한국은행 2020년 지역산업연관표).';
    var ctl = $('#pv-ctl'); clear(ctl);
    var l1 = el('label', null, '수요가 생긴 지역'), s1 = el('select'); R.forEach(function (r) { var o = el('option', null, r); o.value = r; if (r === io.from) o.selected = true; s1.appendChild(o); }); l1.appendChild(s1); ctl.appendChild(l1);
    var l2 = el('label', null, '산업'), s2 = el('select'); X.sectors.forEach(function (s) { var o = el('option', null, s[1]); o.value = s[0]; if (s[0] === io.sec) o.selected = true; s2.appendChild(o); }); l2.appendChild(s2); ctl.appendChild(l2);
    [['p', '생산유발'], ['v', '부가가치유발']].forEach(function (o) { var b = el('button', 'chip', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', io.m === o[0] ? 'true' : 'false'); b.addEventListener('click', function () { io.m = o[0]; drawIo(); }); ctl.appendChild(b); });
    s1.addEventListener('change', function () { io.from = s1.value; drawIo(); }); s2.addEventListener('change', function () { io.sec = s2.value; drawIo(); });
    map.setLevel(13); map.setCenter(new kakao.maps.LatLng(36.0, 127.9));
    setLegend([{ line: true, label: '선 굵기 = 다른 시도에서 늘어나는 ' + M }, { label: '원 = ' + io.from + ' 안에서 늘어나는 ' + M, color: css('--flow') }]);
    var others = R.map(function (r, i) { return { r: r, v: vals[i] }; }).filter(function (x) { return x.r !== io.from; }).sort(function (a, b) { return b.v - a.v; });
    var vmax = others[0].v || 1, flow = css('--flow') || '#C0392B';
    others.forEach(function (x, k) {
      if (x.v < 0.002) return;
      var w = x.v / vmax, line = new kakao.maps.Polyline({ path: curve(SIDO[io.from], SIDO[x.r], 0.18), strokeWeight: 1.5 + 13 * w, strokeColor: flow, strokeOpacity: 0.25 + 0.6 * w, strokeStyle: 'solid', endArrow: w > 0.12 });
      line.setMap(map); layer.push(line);
      if (k < 6) { var lb = el('div', 'flow-lab'); lb.appendChild(el('b', null, x.r)); lb.appendChild(document.createTextNode(fmt(x.v, 3))); overlay(new kakao.maps.LatLng(SIDO[x.r][0], SIDO[x.r][1]), lb, 5, 1.6); }
    });
    var b = el('div', 'bub'), sz = 64; b.style.width = b.style.height = sz + 'px'; b.style.setProperty('--c', flow);
    b.appendChild(document.createTextNode(io.from)); b.appendChild(el('small', null, fmt(own, 3)));
    overlay(new kakao.maps.LatLng(SIDO[io.from][0], SIDO[io.from][1]), b, 9);
    // 오른쪽 요약
    var s = $('#side'); clear(s);
    s.appendChild(el('h2', null, io.from + ' ' + secName));
    s.appendChild(el('p', 'sub', '최종수요 1단위(예: 10억 원)당 늘어나는 ' + M + ' · 2020년 기준'));
    var big = el('div', 'big');
    [['전국 합계', tot], [io.from + ' 안', own], ['다른 시도', oth]].forEach(function (o) { var k = el('div', 'kpi'); k.appendChild(el('span', null, o[0])); k.appendChild(el('b', null, fmt(o[1], 3))); big.appendChild(k); });
    s.appendChild(big);
    s.appendChild(el('p', null, io.from + ' ' + secName + ' 수요가 10억 원 늘면 전국 ' + M + '이 ' + fmt(tot * 10, 1) + '억 원 늘고, 그 가운데 ' + fmt(own / tot * 100, 1) + '%는 ' + io.from + ' 안에서, 나머지는 ' + others.slice(0, 3).map(function (x) { return x.r; }).join('·') + ' 순으로 다른 시도에서 생깁니다.'));
    var ol = el('ol', 'rank flow'); others.slice(0, 10).forEach(function (x, k) {
      var li = el('li'); li.appendChild(el('span', null, String(k + 1))); li.appendChild(el('span', null, FULL[x.r])); li.appendChild(el('em', null, fmt(x.v, 3)));
      var bar = el('div', 'bar'), i = el('i'); i.style.width = (x.v / vmax * 100).toFixed(1) + '%'; bar.appendChild(i); li.appendChild(bar); ol.appendChild(li);
    });
    s.appendChild(el('p', 'sub', '다른 시도로 퍼지는 ' + M + ' 상위 10곳'));
    s.appendChild(ol);
    var rg = X.reg[io.from];
    if (rg && io.m === 'p') s.appendChild(el('p', 'note', io.from + ' 전체 최종수요(모든 산업) 기준 생산유발계수는 ' + io.from + ' 안 ' + fmt(rg.p_own, 3) + ', 다른 시도 ' + fmt(rg.p_oth, 3) + '로 한국은행 공표값과 같습니다.'));
    if (rg && io.m === 'v') s.appendChild(el('p', 'note', io.from + ' 전체 최종수요(모든 산업) 기준 부가가치유발계수는 ' + io.from + ' 안 ' + fmt(rg.v_own, 3) + ', 다른 시도 ' + fmt(rg.v_oth, 3) + '로 한국은행 공표값과 같습니다.'));
    $('#src').textContent = '자료: 한국은행 「2020년 지역산업연관표」(2025.7.2. 공표) 생산·부가가치유발계수(17개 시도 × 33개 부문)를 시도별로 더한 값 · 선은 시·도청 소재지를 잇습니다 · 지도 © Kakao';
  }

  function show(t) {
    tab = t; document.querySelectorAll('.pv-tabs button').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-tab') === t ? 'true' : 'false'); });
    $('#rv').hidden = true; loading('');
    if (marker) { marker.setMap(null); marker = null; } map.setMapTypeId(kakao.maps.MapTypeId.ROADMAP);
    if (t === 'io' && cur && SID[cur]) io.from = SID[cur];
    var bl = $('#below'); if (bl && t !== 'job') { clear(bl); bl.hidden = true; }
    if (t === 'cx') drawCx(); else if (t === 'job') drawJob(); else if (t === 'fac') drawFac(); else drawIo();
    try { history.replaceState(null, '', '#' + t); } catch (e) { /* 무시 */ }
  }
  /* 조회: 조건 줄(#pv-ctl) 끝의 「조회」와 한 줄 결과 안내 — 사이트 공통 조회(assets/site.js GBQ)와 같은 모양·문구.
     시도는 사이트 다른 메뉴에서 고른 값(이 창 sessionStorage 'gbq-reg')을 이어 쓰고 주소(#cx/r=37)에 넣는다 */
  var TABN = { cx: '산업단지 지도', job: '기업·일자리', fac: '공장 분포', io: '산업연관 흐름' }, qLast = null;
  function regGet() { try { return sessionStorage.getItem('gbq-reg') || ''; } catch (e) { return ''; } }
  function regSet(c) { try { if (c) sessionStorage.setItem('gbq-reg', c); } catch (e) { /* 저장소 없음 */ } }
  function qDesc() { var r = tab === 'job' ? job.sido : cur; return (tab === 'io' ? (FULL[io.from] || io.from) + '의 수요' : r && SID[r] ? FULL[SID[r]] : '전국') + ' · ' + (TABN[tab] || ''); }
  function qHash() { var r = tab === 'job' ? job.sido : cur; try { history.replaceState(null, '', '#' + tab + (r ? '/r=' + r : '')); } catch (e) { /* 무시 */ } }
  function qBar() {
    var ctl = $('#pv-ctl'); if (!ctl || tab === 'site' || ctl.querySelector('.pv-go')) return;
    var b = el('button', 'pv-go'); b.type = 'button'; b.setAttribute('aria-label', '조회: 고른 조건을 지도·목록·표에 모두 적용');
    var ic = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); ic.setAttribute('viewBox', '0 0 24 24'); ic.setAttribute('aria-hidden', 'true');
    ic.innerHTML = '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
    b.appendChild(ic); b.appendChild(document.createTextNode('조회'));
    b.addEventListener('click', function () {
      var r = tab === 'job' ? job.sido : cur; if (r) regSet(r);
      qLast = qDesc(); show(tab);
      var t = $('.pv-stage'); if (t) { var y = t.getBoundingClientRect().top + window.scrollY - 12; try { window.scrollTo({ top: y, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, y); } }
    });
    ctl.appendChild(b);
    var st = $('#pv-qst'); if (!st) { st = el('p', 'pv-qst'); st.id = 'pv-qst'; st.setAttribute('role', 'status'); ctl.parentNode.insertBefore(st, ctl.nextSibling); }
    st.textContent = qLast && qLast === qDesc() ? qLast + ' 기준으로 조회했습니다' : ''; st.hidden = !st.textContent;
    qHash();
  }
  function init() {
    var h0 = (location.hash || '').slice(1).split('/'), rq = (h0.filter(function (x) { return x.indexOf('r=') === 0; })[0] || '').slice(2), rg = rq || regGet();
    if (rg && SID[rg]) { cur = rg; job.sido = rg; if (rq) regSet(rq); } // 주소의 시도, 없으면 사이트에서 마지막으로 고른 시도
    location.hash.slice(1).indexOf('/') > 0 && (function () { try { history.replaceState(null, '', '#' + h0[0]); } catch (e) { /* 무시 */ } })();
    new MutationObserver(function () { qBar(); }).observe($('#pv-ctl'), { childList: true });
    map = new kakao.maps.Map($('#map'), { center: new kakao.maps.LatLng(36.25, 128.75), level: 11 });
    map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
    map.addControl(new kakao.maps.MapTypeControl(), kakao.maps.ControlPosition.TOPRIGHT);
    ps = new kakao.maps.services.Places(); gc = new kakao.maps.services.Geocoder();
    document.querySelectorAll('.pv-tabs button').forEach(function (b) { b.addEventListener('click', function () { show(b.getAttribute('data-tab')); }); });
    $('#rv-close').addEventListener('click', function () { $('#rv').hidden = true; });
    var h = (location.hash || '').slice(1), qp = new URLSearchParams(location.search);
    if (qp.get('addr')) { tab = 'site'; document.querySelectorAll('.pv-tabs button').forEach(function (b) { b.setAttribute('aria-selected', 'false'); }); site(qp); return; }
    show(['cx', 'job', 'fac', 'io'].indexOf(h) >= 0 ? h : 'cx');
  }
  /* 다른 화면(인구·지역소멸의 폐업·고용 감소 법인 등)에서 주소를 넘겨받아 그 자리를 지도·로드뷰로 연다.
     공개 자료의 주소는 동·도로명까지라 길 한가운데쯤을 찾는다 */
  function site(qp) {
    var addr = qp.get('addr'), alt = qp.get('alt'), name = qp.get('name') || addr, note = qp.get('note');
    wipe(); loading('주소를 찾는 중입니다');
    $('#pv-h1').textContent = name + ' 현장 보기';
    $('#pv-lead').textContent = '넘겨받은 주소 ‘' + addr + '’를 카카오 지도에서 찾아 지도·위성·로드뷰로 보여 줍니다. 공개 자료의 주소는 동·도로명까지라 실제 건물과 조금 떨어질 수 있습니다.';
    var s = $('#side'); clear(s);
    s.appendChild(el('h2', null, name));
    if (note) s.appendChild(el('p', 'sub', note));
    function done(pos, label) {
      loading('');
      if (!pos) { s.appendChild(el('p', 'note', '주소를 지도에서 찾지 못했습니다.')); return; }
      map.setLevel(4); map.setCenter(pos);
      place(s, { title: name, addr: label || addr, pos: pos });
      openRv(name, pos);
    }
    function byAddr(q, next) { if (!q) return next(); gc.addressSearch(q, function (r, st) { if (st === kakao.maps.services.Status.OK && r[0]) done(new kakao.maps.LatLng(+r[0].y, +r[0].x), r[0].address_name); else next(); }); }
    function byKw(q, next) { if (!q) return next(); ps.keywordSearch(q, function (r, st) { if (st === kakao.maps.services.Status.OK && r[0]) done(new kakao.maps.LatLng(+r[0].y, +r[0].x), r[0].road_address_name || r[0].address_name); else next(); }); }
    byAddr(addr, function () { byAddr(alt, function () { byKw(addr, function () { byKw(alt, function () { done(null); }); }); }); });
    $('#src').textContent = '주소: 넘겨받은 공개 자료의 주소 · 지도·로드뷰 © Kakao';
  }
  Promise.all([fetch('data.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }), window.KAKAO_SDK || Promise.resolve()]).then(function (a) {
    var d = a[0];
    D = d;
    if (!window.kakao || !kakao.maps) { loading('카카오 지도를 불러오지 못했습니다'); return; }
    kakao.maps.load(init);
  });
})();
