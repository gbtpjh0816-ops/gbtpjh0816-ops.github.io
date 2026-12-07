/* 부동산 지도: 국토교통부 실거래가(data/rtms/geo, 계약일 기준·해제 거래 포함)를 카카오 지도 위에 단지·필지별로 펼친다.
   - 위치는 화면을 열 때 카카오 지도 주소 검색으로 찾고, 이 화면을 연 동안 메모리에만 둔다(저장·내려받기 없음, 카카오 운영정책).
   - 필지 정보(토지이용계획·토지특성·공시지가·건축물·소유 변동)는 브이월드 API를 화면에서 바로 불러 보여 주기만 한다(land/vworld-key.js).
   - 생활정보(data/poi)·공매(data/rtms/auction_items.json)·주택가격지수(data/rtms/hpi.json)는 파일이 있을 때만 켜진다.
   - 그래프·표는 사실만 적는다(전망·투자 판단 없음). 표마다 CSV(UTF-8 BOM) 내려받기.
   - 전국 시도·시군구 조회(주소 #종류/지역코드), 「전체」 종류(같은 지번은 종류별로), 지역 표지(거래 원·공매·생활정보 개수 원·평균지가 꼬리표),
     지역 공식 통계(data/rmarket), 산업단지 경계(국토교통부 경계도면), 「전체」 겹쳐 보기, 평균지가 시간 흐름. */
(function () {
  'use strict';

  /* ───────── 1. 작은 도구 ───────── */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function clear(n) { while (n && n.firstChild) n.removeChild(n.firstChild); return n; }
  function svgUse(id, cls) { var ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), u = document.createElementNS(ns, 'use'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); u.setAttribute('href', '#' + id); s.appendChild(u); return s; }
  function btn(cls, text, icon, title) { var b = el('button', cls); b.type = 'button'; if (icon) b.appendChild(svgUse(icon)); if (text != null) b.appendChild(el('span', null, text)); if (title) { b.title = title; b.setAttribute('aria-label', title); } return b; }
  function fmt(n, d) { return n == null || !isFinite(n) ? '–' : Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }).replace(/^-/, '−'); }
  function rnd(n, d) { var p = Math.pow(10, d || 0), a = Math.round(Math.abs(n) * p + 1e-9) / p; return n < 0 ? -a : a; }
  function man(v) { // 만 원 → '3억 2,500만 원'
    if (v == null || !isFinite(v)) return '–';
    var x = Math.round(v), e = Math.floor(x / 10000), m = x % 10000;
    return e ? fmt(e) + '억' + (m ? ' ' + fmt(m) + '만' : '') + ' 원' : fmt(m) + '만 원';
  }
  function manS(v) { // 표지용 짧은 값: '3억 1,500' · '9,800' · '125억'
    if (v == null || !isFinite(v)) return '–';
    var x = Math.round(v), e = Math.floor(x / 10000), m = x % 10000;
    if (e >= 100) return fmt(rnd(x / 10000, 0)) + '억';
    if (e >= 10) return fmt(rnd(x / 10000, 1), m ? 1 : 0) + '억';
    return e ? e + '억' + (m ? ' ' + fmt(m) : '') : fmt(m);
  }
  function wonL(v) { // 원 → '1억 2,300만 원'
    if (v == null || !isFinite(v)) return '–';
    return v >= 10000 ? man(v / 10000) : fmt(v) + '원';
  }
  var PY = 3.305785;
  function ymdS(n) { if (!n) return ''; var s = String(n); return s.slice(2, 4) + '.' + s.slice(4, 6) + (s.length > 6 ? '.' + s.slice(6, 8) : ''); }
  function ymdL(n) { if (!n) return ''; var s = String(n); return s.slice(0, 4) + '.' + s.slice(4, 6) + (s.length > 6 ? '.' + s.slice(6, 8) : ''); }
  function ymL(s) { s = String(s); return s.slice(0, 4) + '년 ' + (+s.slice(4, 6)) + '월'; }
  function ymdDate(n) { var s = String(n); return new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8) || 1); }
  function days(a, b) { return Math.round((ymdDate(b) - ymdDate(a)) / 864e5); }
  function addMonths(ym, k) { var y = +String(ym).slice(0, 4), m = +String(ym).slice(4, 6) - 1 + k; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y * 100 + m + 1; }
  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }
  function J(w, a, b) { return window.GBR ? GBR.jo(w, a, b) : w + a; }
  function RO(w) { return window.GBR ? GBR.ro(w) : w + '로'; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function debounce(f, ms) { var t = null; return function () { var a = arguments, me = this; clearTimeout(t); t = setTimeout(function () { f.apply(me, a); }, ms); }; }
  function haversine(a, b, c, d) { var R = 6371008.8, p = Math.PI / 180, x = Math.sin((c - a) * p / 2), y = Math.sin((d - b) * p / 2); return 2 * R * Math.asin(Math.sqrt(x * x + Math.cos(a * p) * Math.cos(c * p) * y * y)); }
  function distTxt(m) { return m >= 1000 ? fmt(m / 1000, m >= 10000 ? 0 : 1) + 'km' : fmt(Math.round(m / 10) * 10) + 'm'; }
  function idle(f) { (window.requestIdleCallback || function (g) { return setTimeout(g, 16); })(f); }
  var store = {
    get: function (k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장만 안 될 뿐 */ } }
  };
  function csvDl(name, head, rows) {
    var esc = function (c) { c = c == null ? '' : String(c); return /[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; };
    var url = URL.createObjectURL(new Blob(['﻿' + [head].concat(rows).map(function (r) { return r.map(esc).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    var a = el('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }
  function csvBtn(label, name, head, rowsFn) { var b = btn('btn csv', label || 'CSV 내려받기', 'i-down'); b.addEventListener('click', function () { csvDl(name(), head(), rowsFn()); }); return b; }
  function isPhone() { return window.matchMedia && matchMedia('(max-width: 760px)').matches; }
  function shortLand() { return !!(window.matchMedia && matchMedia('(max-height: 520px) and (min-width: 761px) and (orientation: landscape)').matches); }
  // 느린 인터넷·데이터 절약: 지도를 먼저 띄우고 큰 자료(공매·분양 공고)는 지도 그림이 다 들어온 뒤 받는다
  var SLOW = (function () { var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection; return !!c && (!!c.saveData || /(^|-)2g$|^3g$/.test(c.effectiveType || '')); })();
  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }

  /* ───────── 2. 자료 종류 ───────── */
  var KINDS = [
    { k: 'all', nm: '전체', sale: ['apt', 'offi', 'rh', 'sh', 'land', 'nrg', 'indu', 'apt_silv'], rent: ['apt_rent', 'offi_rent', 'rh_rent', 'sh_rent'] },
    { k: 'apt', nm: '아파트·오피스텔', sale: ['apt', 'offi'], rent: ['apt_rent', 'offi_rent'] },
    { k: 'house', nm: '빌라·주택', sale: ['rh', 'sh'], rent: ['rh_rent', 'sh_rent'] },
    { k: 'land', nm: '토지', sale: ['land'], rent: [] },
    { k: 'biz', nm: '상가·업무·공장', sale: ['nrg', 'indu'], rent: [] },
    { k: 'pre', nm: '분양권', sale: ['apt_silv'], rent: [] }
  ];
  var KBY = {}; KINDS.forEach(function (k) { KBY[k.k] = k; });
  var TORDER = KINDS[0].sale.concat(KINDS[0].rent);
  function isAll() { return st.kind === 'all'; }
  // 전체 보기에서 종류를 알리는 꼬리표 글자와 색(흰 글자 대비 5:1 이상, 색약 모의에서도 가장 가까운 두 색 차이 ΔE 8 이상; 색만으로 구분하지 않도록 늘 글자와 함께 씀)
  var TBADGE = { apt: '아파트', offi: '오피스텔', rh: '연립다세대', sh: '단독·다가구', land: '토지', nrg: '상업업무용', indu: '공장·창고', apt_silv: '분양권' };
  var TCOL = { apt: '#1E4E8C', offi: '#7A44B0', rh: '#22652A', sh: '#946200', land: '#4E3B26', nrg: '#C8264F', indu: '#5F6873', apt_silv: '#0B7285' };
  function tBase(t) { return String(t || '').replace(/_rent$/, ''); }
  function tCol(t) { return TCOL[tBase(t)] || '#5F6873'; }
  function tBadge(t) { return TBADGE[tBase(t)] || t; }
  function tyTag(t, cls) { var i = el('i', 'ty' + (cls ? ' ' + cls : ''), tBadge(t)); i.style.setProperty('--ty', tCol(t)); return i; }
  var TSHORT = { apt: '아파트', offi: '오피스텔', rh: '연립다세대', sh: '단독/다가구', land: '토지', nrg: '상업업무용', indu: '공장·창고 등', apt_silv: '분양권',
    apt_rent: '아파트', offi_rent: '오피스텔', rh_rent: '연립다세대', sh_rent: '단독/다가구' };
  var TFULL = { apt: '아파트 매매', offi: '오피스텔 매매', rh: '연립다세대 매매', sh: '단독/다가구 매매', land: '토지 매매', nrg: '상업업무용 매매', indu: '공장·창고 등 매매', apt_silv: '아파트 분양권전매',
    apt_rent: '아파트 전월세', offi_rent: '오피스텔 전월세', rh_rent: '연립다세대 전월세', sh_rent: '단독/다가구 전월세' };
  var KIND_OF = {}; KINDS.forEach(function (k) { if (k.k !== 'all') k.sale.concat(k.rent).forEach(function (t) { KIND_OF[t] = k.k; }); });
  function isRent(t) { return /_rent$/.test(t); }
  function areaCol(t) { return t === 'land' ? 'larea' : 'area'; }
  var AREA_NM = { apt: '전용', offi: '전용', rh: '전용', apt_silv: '전용', apt_rent: '전용', offi_rent: '전용', rh_rent: '전용', sh: '연면적', sh_rent: '연면적', land: '토지', nrg: '건물', indu: '건물' };
  // 열 이름 → 화면 이름(계약 문서의 낱말)
  var COLNM = { ymd: '계약일', area: '면적(㎡)', larea: '대지·토지면적(㎡)', floor: '층', price: '거래금액(만 원)', deposit: '보증금(만 원)', rent: '월세(만 원)', cancel: '해제사유 발생일',
    dtype: '거래유형', rgst: '등기일', buyer: '매수자', seller: '매도자', share: '지분거래', ctype: '계약구분', term: '계약기간', pdeposit: '종전 보증금(만 원)', prent: '종전 월세(만 원)',
    jimok: '지목', use: '용도지역', buse: '건물 주용도', byear: '건축년도', broker: '중개사 소재지', dong2: '동', own: '분양·입주권' };

  // 시도(법정동 코드 앞 2자리) 이름·중심(index.json 에 없을 때만 씀: 시·도청 소재지)
  var SIDO0 = { '11': ['서울특별시', 37.5665, 126.9780], '26': ['부산광역시', 35.1796, 129.0756], '27': ['대구광역시', 35.8714, 128.6014], '28': ['인천광역시', 37.4563, 126.7052],
    '29': ['광주광역시', 35.1595, 126.8526], '30': ['대전광역시', 36.3504, 127.3845], '31': ['울산광역시', 35.5384, 129.3114], '36': ['세종특별자치시', 36.4800, 127.2890],
    '41': ['경기도', 37.2752, 127.0095], '43': ['충청북도', 36.6357, 127.4917], '44': ['충청남도', 36.6588, 126.6728], '46': ['전라남도', 34.8161, 126.4629],
    '47': ['경상북도', 36.5760, 128.5056], '48': ['경상남도', 35.2383, 128.6924], '50': ['제주특별자치도', 33.4996, 126.5312], '51': ['강원특별자치도', 37.8854, 127.7298], '52': ['전북특별자치도', 35.8203, 127.1088],
    '12': ['전남광주통합특별시', 34.9419, 126.9152] };
  // 시도 줄임말(찾기·좁은 화면용): '경북' → 경상북도
  var SHORT = { '11': '서울', '12': '전남광주', '26': '부산', '27': '대구', '28': '인천', '29': '광주', '30': '대전', '31': '울산', '36': '세종', '41': '경기', '42': '강원',
    '43': '충북', '44': '충남', '45': '전북', '46': '전남', '47': '경북', '48': '경남', '50': '제주', '51': '강원', '52': '전북' };

  /* ───────── 3. 설정(이 브라우저에만 저장) ───────── */
  var SKEY = 'gbstat-land-v1';
  var DEF = {
    color: 'recent', ageB: [5, 10, 20, 30],
    priceB: { apt: [300, 500, 800, 1200], house: [200, 350, 500, 800], land: [30, 100, 300, 1000], biz: [100, 300, 600, 1000], pre: [300, 500, 800, 1200] },
    unitP: 'total', p33: true, a_py: true, per: '1y', cx: true, dens: 'mid',
    lay: { cad: false, zone: false, age: false, auc: true, bun: true, rvline: false, lp: false, ic: false }, poi: {}, legendMin: false,
    aucK: { pub: true, gov: true }, aucChosen: false, bunK: { '분양': true, '임대': true, '토지': true, '상가': true }, // 분양·임대 공고 층은 처음엔 켬 · 구분 거름 // 공매 층은 처음엔 켬(사용자가 한 번 끄고 켜면 그 선택을 따름) · 공매물건/정부재산 거름
    sheet0: 'last', // 휴대폰 서랍 처음 높이: last(지난번 그대로)·bar(얇게)·half(절반)
    th: {}, thv: '', // 주제 지도: 켠 브이월드 층(키: true) · 켠 시군구 값 층(하나)
    colorAll: 'type', layPrev: null // 전체 보기의 색 기준 · '겹쳐 보기 전체'를 켜기 전 상태(다시 누르면 되돌림)
  };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  var S = (function () {
    var s = clone(DEF), v = store.get(SKEY);
    if (v && typeof v === 'object') Object.keys(DEF).forEach(function (k) {
      if (v[k] == null) return;
      if (k === 'priceB') Object.keys(DEF.priceB).forEach(function (g) { if (Array.isArray(v.priceB[g]) && v.priceB[g].length === 4) s.priceB[g] = v.priceB[g].map(Number); });
      else if (k === 'lay') Object.keys(DEF.lay).forEach(function (g) { if (typeof v.lay[g] === 'boolean') s.lay[g] = v.lay[g]; });
      else if (k === 'ageB') { if (Array.isArray(v.ageB) && v.ageB.length === 4) s.ageB = v.ageB.map(Number); }
      else if (k === 'layPrev') { if (v.layPrev && typeof v.layPrev.lay === 'object' && typeof v.layPrev.poi === 'object') s.layPrev = v.layPrev; }
      else if (k === 'colorAll') { if (/^(type|recent|age|price)$/.test(v.colorAll)) s.colorAll = v.colorAll; }
      else if (k === 'aucK') { if (v.aucK && typeof v.aucK === 'object') ['pub', 'gov'].forEach(function (g) { if (typeof v.aucK[g] === 'boolean') s.aucK[g] = v.aucK[g]; }); }
      else if (k === 'bunK') { if (v.bunK && typeof v.bunK === 'object') Object.keys(DEF.bunK).forEach(function (g) { if (typeof v.bunK[g] === 'boolean') s.bunK[g] = v.bunK[g]; }); }
      else s[k] = v[k];
    });
    if (v && !v.aucChosen) s.lay.auc = true; // 예전 기본값(꺼짐)으로 저장된 경우는 선택으로 보지 않음
    return s;
  })();
  function saveS() { store.set(SKEY, S); }

  // 색 구간
  var REC_C = [['#B4531F', '#fff', '1개월 안'], ['#1D5674', '#fff', '3개월 안'], ['#5E8FAD', '#fff', '1년 안'], ['#A9B5BF', '#16202A', '1년 넘음']];
  var AGE_C = [['#1F7A5A', '#fff'], ['#5E9F7C', '#fff'], ['#C9A646', '#1E1A10'], ['#C9712E', '#fff'], ['#9E3A2E', '#fff']];
  var PRI_C = [['#C7DCEA', '#16202A'], ['#8DB8D4', '#16202A'], ['#4C8FBA', '#fff'], ['#1D5674', '#fff'], ['#0E2F45', '#fff']];
  var NOAGE = ['#8A96A1', '#fff'];

  /* ───────── 4. 상태 ───────── */
  var st = {
    kind: 'apt', deal: 'sale', sub: {}, per: perKey(S.per), pa: 0, pb: 0, area: [null, null], price: [null, null], use: null,
    sort: 'recent', more: 60, sel: null, tab: 'deals', band: null, mode: 'list',
    reg: '' // 조회 지역: '' 전국 · 시도 2자리 · 구가 있는 시 4자리 · 시군구 5자리(실거래 지역 코드 앞자리)
  };
  var IDX = null, IDX_STATE = 'loading'; // loading | ok | missing
  var map = null, gc = null, ps = null, rvc = null, rv = null;
  var FILES = {}, LOADED = {};          // 'type/sgg' → Promise · 자료
  var SITES = {};                       // 'type/sgg' → [site]
  var LASTYMD = 0;                      // 받은 자료의 마지막 계약일(색 구간 기준)

  function vwKey() {
    var k = window.VWORLD_KEY;
    if (k && typeof k === 'object') k = k[location.hostname] || k[location.hostname.replace(/^www\./, '')] || '';
    return typeof k === 'string' ? k.trim() : '';
  }

  /* ───────── 5. 자료 불러오기 ───────── */
  var GEO_BASE = '../data/rtms/geo/';
  // 지도·생활 인프라의 시군구 파일은 압축본(.json.gz, 사이트 용량 절약)을 받아 브라우저에서 푼다(목록 index.json 은 그대로)
  function gzUrl(url) { return /\/data\/(rtms\/geo|poi)\/[^/]+\/[^/?]+\.json$/.test(url) ? url + '.gz' : url; }
  function gunzipJSON(blob) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('이 브라우저는 압축 풀기를 지원하지 않습니다. 최신 크롬·엣지·사파리로 열어 주십시오.'));
    return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json();
  }
  function getJSON(url, onProgress) {
    url = gzUrl(url); var gz = /\.gz$/.test(url);
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) { var e = new Error(url + ' ' + r.status); e.status = r.status; throw e; }
      var total = +r.headers.get('content-length') || 0;
      if (!onProgress || !r.body || !r.body.getReader || !total) return gz ? r.blob().then(gunzipJSON) : r.json();
      var rd = r.body.getReader(), got = 0, parts = [];
      return (function pump() {
        return rd.read().then(function (x) {
          if (x.done) { if (gz) return gunzipJSON(new Blob(parts)); var all = new Uint8Array(got), o = 0; parts.forEach(function (p) { all.set(p, o); o += p.length; }); return JSON.parse(new TextDecoder('utf-8').decode(all)); }
          parts.push(x.value); got += x.value.length; onProgress(got / total); return pump();
        });
      })();
    });
  }
  function loadIndex() {
    return getJSON(GEO_BASE + 'index.json').then(function (d) {
      IDX = d; IDX_STATE = 'ok';
      IDX.sgg = IDX.sgg || {}; IDX.types = IDX.types || {}; IDX.sido = IDX.sido || {};
      Object.keys(IDX.types).forEach(function (t) { var l = +(IDX.types[t].last || 0); if (l) LASTYMD = Math.max(LASTYMD, l * 100 + 1); });
      return d;
    }, function (e) { IDX_STATE = e && e.status === 404 ? 'missing' : 'missing'; IDX = null; return null; });
  }
  function typeLast(t) { var x = IDX && IDX.types[t]; return x && x.last ? +x.last : 0; }
  function tName(t) { return (IDX && IDX.types[t] && IDX.types[t].name) || TFULL[t] || t; }
  function sggInfo(c) { return IDX && IDX.sgg[c]; }
  function sggFull(c) { var g = sggInfo(c); return g ? (g.sido ? g.sido + ' ' : '') + g.name : c; }
  function sidoName(c2) { return (IDX && IDX.sido[c2] && IDX.sido[c2].name) || (SIDO0[c2] && SIDO0[c2][0]) || c2; }
  function hasFile(t, sgg) { var g = sggInfo(sgg); return !!(g && g.files && g.files[t] && g.files[t].length); }

  // 시군구 하나·유형 하나: 여러 조각(기간 분할)이면 이어 붙이고, 단지마다 계산에 쓸 값을 붙인다
  var loadingN = {};
  function loadSgg(t, sgg) {
    var k = t + '/' + sgg;
    if (FILES[k]) return FILES[k];
    if (!hasFile(t, sgg)) { FILES[k] = Promise.resolve(null); return FILES[k]; }
    var files = sggInfo(sgg).files[t], prog = files.map(function () { return 0; });
    loadingN[k] = { t: t, sgg: sgg, p: 0 };
    status();
    FILES[k] = Promise.all(files.map(function (f, i) {
      return getJSON(GEO_BASE + t + '/' + f, function (p) { prog[i] = p; loadingN[k].p = prog.reduce(function (a, b) { return a + b; }, 0) / prog.length; status(); });
    })).then(function (parts) {
      delete loadingN[k]; status();
      var cols = parts[0].cols, by = {}, out = [];
      parts.forEach(function (d) {
        var ci = {}; d.cols.forEach(function (c, i) { ci[c] = i; });
        var remap = d.cols.join() === cols.join() ? null : cols.map(function (c) { return ci[c]; });
        (d.sites || []).forEach(function (s) {
          var rows = remap ? s.d.map(function (r) { return remap.map(function (i) { return i == null ? null : r[i]; }); }) : s.d;
          var o = by[s.id];
          if (o) { o.d = o.d.concat(rows); return; }
          o = by[s.id] = { id: s.id, dong: s.dong || '', bjd: s.bjd || '', jibun: s.jibun == null ? '' : String(s.jibun), name: s.name || '', byear: s.byear || null, road: s.road || '', agg: !!s.agg, d: rows.slice(), t: t, sgg: sgg };
          out.push(o);
        });
      });
      var C = {}; cols.forEach(function (c, i) { C[c] = i; });
      out.forEach(function (s) {
        s.C = C; s.cols = cols; s.h = hash(s.id); s.key = t + '|' + sgg + '|' + s.h;
        if (out.length && parts.length > 1) s.d.sort(function (a, b) { return b[C.ymd] - a[C.ymd]; });
        s.masked = s.agg || /\*/.test(s.jibun) || !s.jibun;
        s.nj = s.masked ? '' : normJ(s.jibun); // 같은 지번 묶기(전체 보기)
        if (!s.byear && C.byear != null) { for (var i = 0; i < s.d.length; i++) if (s.d[i][C.byear]) { s.byear0 = s.d[i][C.byear]; break; } }
        var top = s.d[0]; if (top && top[C.ymd] > LASTYMD) LASTYMD = top[C.ymd];
      });
      SITES[k] = out; LOADED[k] = { t: t, sgg: sgg, cols: cols, C: C, sites: out };
      prepSites(out);
      return LOADED[k];
    }, function (e) { delete loadingN[k]; status(); FILES[k] = null; throw e; });
    return FILES[k];
  }

  /* ───────── 6. 거름(기간·면적·가격·용도지역·전세/월세) ───────── */
  function activeTypes() {
    var K = KBY[st.kind], list = st.deal === 'sale' ? K.sale : K.rent;
    return list.filter(function (t) { return st.sub[t] !== false; });
  }
  /* 기간: 최근 1·3·6개월, 1·3·5·10년, 전체(자료 첫 달부터), 직접 고르기(시작 달~끝 달) — 받은 자료의 마지막 달 기준 */
  var PER = [['1m', 1, '최근 1개월'], ['3m', 3, '최근 3개월'], ['6m', 6, '최근 6개월'], ['1y', 12, '최근 1년'], ['3y', 36, '최근 3년'], ['5y', 60, '최근 5년'], ['10y', 120, '최근 10년'], ['all', 0, '전체']];
  var PERBY = {}; PER.forEach(function (x) { PERBY[x[0]] = x; });
  function perKey(v) { if (/^(1m|3m|6m|1y|3y|5y|10y|all)$/.test(v)) return v; var o = { 1: '1y', 3: '3y', 5: '5y', 0: 'all' }; return o[v] || '1y'; } // 예전 저장값(1·3·5·0년)도 받음(상태를 만들 때 먼저 불리므로 표 없이)
  function firstYm() { var f = 0; activeTypes().forEach(function (t) { var x = IDX && IDX.types[t] && +String(IDX.types[t].geo_from || IDX.types[t].first || '').slice(0, 6); if (x && (!f || x < f)) f = x; }); return f || 200601; } // 지도 파일에 담긴 첫 달(저장 용량 한도로 자른 달 geo_from이 있으면 그 달)
  function mapCut() { var c = 0; activeTypes().forEach(function (t) { var o = IDX && IDX.types[t]; if (o && o.geo_from && String(o.geo_from) > String(o.first || '')) c = Math.max(c, +String(o.geo_from).slice(0, 6)); }); return c; } // 0이면 자르지 않음
  function perRange() { // [시작 달, 끝 달](yyyymm)
    var last = lastYm() || 202611, first = Math.min(firstYm(), last);
    if (st.per === 'custom' && st.pa && st.pb) { var a = Math.min(st.pa, st.pb), b = Math.max(st.pa, st.pb); return [Math.max(first, Math.min(a, last)), Math.max(first, Math.min(b, last))]; }
    var q = PERBY[st.per] || PERBY['1y'];
    return [q[1] ? Math.max(first, addMonths(last, -q[1] + 1)) : first, last];
  }
  function ymD(ym) { var t = String(ym); return t.slice(0, 4) + '.' + t.slice(4, 6); }
  function perShort() { var q = PERBY[st.per]; if (!q || !q[1]) return false; var r = perRange(); return addMonths(r[1], -q[1] + 1) < r[0]; } // 고른 기간이 지도에 담긴 기간보다 긴가
  function perTxt() { var r = perRange(); if (st.per === 'custom' || perShort()) return ymD(r[0]) + '~' + ymD(r[1]); var q = PERBY[st.per] || PERBY['1y']; return q[0] === 'all' ? '전체 기간 ' + ymD(r[0]) + '~' : q[2]; }
  function perChip() { var r = perRange(); return st.per === 'custom' || perShort() ? ymD(r[0]) + '~' + ymD(r[1]) : st.per === 'all' ? '전체(' + String(r[0]).slice(0, 4) + '년~)' : (PERBY[st.per] || PERBY['1y'])[2]; }
  function cutoff() { return perRange()[0] * 100 + 1; }
  function cutEnd() { return perRange()[1] * 100 + 31; }
  function perTok() { if (st.per === 'custom') { var r = perRange(); return r[0] + '-' + r[1]; } return st.per; }
  function perFromTok(t) {
    var m = /^(\d{6})-(\d{6})$/.exec(t || '');
    if (m) { st.per = 'custom'; st.pa = +m[1]; st.pb = +m[2]; return true; }
    if (PERBY[t]) { st.per = t; return true; }
    return false;
  }
  function lastYm() { var last = 0; activeTypes().forEach(function (t) { last = Math.max(last, typeLast(t)); }); return last || Math.floor(LASTYMD / 100); }
  function priceOf(s, r) { return isRent(s.t) ? r[s.C.deposit] : r[s.C.price]; }
  function areaOf(s, r) { var c = s.C[areaCol(s.t)]; return c == null ? null : r[c]; }
  function unitPrice(s, r) { var a = areaOf(s, r), p = priceOf(s, r); return a && p ? p / a : null; }
  var CUT = 0, CUTE = 99999999;
  function passRow(s, r, ignorePeriod) {
    var C = s.C;
    if (!ignorePeriod && (r[C.ymd] < CUT || r[C.ymd] > CUTE)) return false;
    if (isRent(s.t)) { var w = +r[C.rent] || 0; if (st.deal === 'jeonse' && w > 0) return false; if (st.deal === 'wolse' && !(w > 0)) return false; }
    var a = areaOf(s, r);
    if (st.area[0] != null && !(a >= st.area[0])) return false;
    if (st.area[1] != null && !(a <= st.area[1])) return false;
    var p = priceOf(s, r);
    if (st.price[0] != null && !(p >= st.price[0])) return false;
    if (st.price[1] != null && !(p <= st.price[1])) return false;
    if (st.use && C.use != null && !st.use[r[C.use] || '(없음)']) return false;
    return true;
  }
  // 거름에 맞는 거래로 단지 요약값을 다시 계산(해제 거래는 가격 계산에서 뺌)
  function prepSites(list) {
    CUT = cutoff(); CUTE = cutEnd();
    var y1 = addMonths(lastYm(), -11) * 100 + 1;
    list.forEach(function (s) {
      var C = s.C, n = 0, nx = 0, last = null, lastx = null, u1 = [], ups = [];
      for (var i = 0; i < s.d.length; i++) {
        var r = s.d[i];
        if (!passRow(s, r)) continue;
        if (r[C.cancel]) { nx++; if (!lastx) lastx = r; continue; }
        n++; if (!last) last = r;
        var u = unitPrice(s, r); if (u) { ups.push(u); if (r[C.ymd] >= y1) u1.push(u); }
      }
      s.n = n; s.nx = nx; s.last = last; s.lastx = lastx; s.u1 = median(u1); s.u1n = u1.length; s.ups = ups;
    });
  }
  function prepAll() { Object.keys(SITES).forEach(function (k) { prepSites(SITES[k]); }); }
  function loadedSites(sggList) { // 지금 종류·거래의 단지(받은 시군구만)
    var out = [], ts = activeTypes();
    (sggList || Object.keys(sggSet())).forEach(function (g) { ts.forEach(function (t) { var a = SITES[t + '/' + g]; if (a) for (var i = 0; i < a.length; i++) out.push(a[i]); }); });
    return out;
  }
  function sggSet() { var o = {}; Object.keys(SITES).forEach(function (k) { o[k.split('/')[1]] = 1; }); return o; }

  // 표지 색
  function siteAge(s) { var y = s.byear || s.byear0; if (!y) return null; return Math.max(0, Math.floor(lastYm() / 100) - y); }
  function bandOf(v, B) { for (var i = 0; i < B.length; i++) if (v <= B[i]) return i; return B.length; }
  function colorKey() { return isAll() ? (S.colorAll || 'type') : (S.color === 'type' ? 'recent' : S.color); }
  function colorOf(s, r) {
    var ck = colorKey();
    if (ck === 'type') return [tCol(s.t), '#fff'];
    if (ck === 'age') { var a = siteAge(s); return a == null ? NOAGE : AGE_C[bandOf(a, S.ageB)]; }
    // 가격 색은 종류마다 자기 ㎡당 구간(설정)으로 칠한다(토지와 아파트를 한 구간으로 칠하지 않음)
    if (ck === 'price') { var u = r ? unitPrice(s, r) : s.u1; if (u == null) return NOAGE; return PRI_C[bandOf(u, S.priceB[KIND_OF[s.t]] || S.priceB.apt)]; }
    if (!r) return REC_C[3];
    var dd = days(r[s.C.ymd], LASTYMD || r[s.C.ymd]);
    return REC_C[dd <= 31 ? 0 : dd <= 92 ? 1 : dd <= 366 ? 2 : 3];
  }
  function ageColor(a) { return a == null ? NOAGE : AGE_C[bandOf(a, S.ageB)]; }

  /* ───────── 7. 위치 찾기(카카오 주소 검색, 메모리에만) ───────── */
  var GEO = {}, GPEND = {}, gWant = [], gRun = 0, gStat = { done: 0, want: 0 };
  var rerender = debounce(function () { render(); }, 220);
  function sggName(c) { var g = sggInfo(c); if (!g) return ''; return g.name && g.name !== g.sido ? g.name : ''; }
  // 주소 검색용 앞부분('경상북도 포항시 북구'): 실거래 목록이 없어도 지역 표로 같은 글자를 만든다(공매·거래가 같은 위치 기억을 함께 씀)
  function sggPrefix(sgg) {
    var g = sggInfo(sgg), r = REG.sg[sgg], sd = (g && g.sido) || (REG.sd[String(sgg).slice(0, 2)] || {}).nm || '';
    return [sd, g ? sggName(sgg) : r && r.nm !== sd ? r.nm : ''].filter(Boolean).join(' ');
  }
  function addrOf(s) { return [sggPrefix(s.sgg), s.dong, s.masked ? '' : s.jibun].filter(Boolean).join(' '); }
  function dongAddr(s) { return [sggPrefix(s.sgg), s.dong].filter(Boolean).join(' '); }
  function dongAddr2(sgg, dong) { return [sggPrefix(sgg), dong].filter(Boolean).join(' '); }
  function geoWant(list) {
    gWant = list.filter(function (x) { return !(x.a in GEO) && !GPEND[x.a]; });
    gStat.want = gWant.length + gRun;
    pump(); status();
  }
  function pump() {
    while (gRun < 4 && gWant.length) {
      var it = gWant.shift();
      if (it.a in GEO || GPEND[it.a]) continue;
      gRun++; GPEND[it.a] = 1;
      (function (it) {
        var done = false, t = setTimeout(function () { fin(null); }, 9000);
        function fin(res) {
          if (done) return; done = true; clearTimeout(t); gRun--; delete GPEND[it.a];
          var hit = null;
          if (res && res.length) {
            res.forEach(function (d) { if (hit) return; var b = d.address && d.address.b_code; if (!it.b || !b || b === it.b || (it.b.length === 10 && b.slice(0, 8) === it.b.slice(0, 8))) hit = d; });
            if (hit && it.ex && hit.address_type === 'REGION') hit = null; // 지번까지 찾지 못하고 동만 찾은 경우
          }
          GEO[it.a] = hit ? { lat: +hit.y, lng: +hit.x } : false;
          gStat.done++; gStat.want = gWant.length + gRun;
          status(); rerender(); pump();
        }
        try { gc.addressSearch(it.a, function (r, s2) { fin(s2 === kakao.maps.services.Status.OK ? r : null); }, it.ex ? { analyze_type: kakao.maps.services.AnalyzeType.EXACT } : undefined); }
        catch (e) { fin(null); }
      })(it);
    }
  }
  function LL(p) { return new kakao.maps.LatLng(p.lat, p.lng); }
  function dongPos(s) { var g = GEO[dongAddr(s)]; return g || null; }
  function sitePos(s) { // {lat,lng,ap: 대략 위치인지}
    if (s.pos) return s.pos;
    if (!s.masked) { var g = GEO[addrOf(s)]; if (g) return (s.pos = { lat: g.lat, lng: g.lng, ap: false }); if (g === undefined) return null; }
    var d = dongPos(s); if (!d) return null;
    return { lat: d.lat, lng: d.lng, ap: true, ring: true };
  }
  function sggPos(c) {
    var g = sggInfo(c), r = REG.sg[c];
    if (g && g.lat != null && g.lng != null) return { lat: +g.lat, lng: +g.lng };
    if (r && r.lat != null) return { lat: r.lat, lng: r.lng };
    if (!g) return null;
    var a = (g.sido || '') + ' ' + (g.name || ''); var x = GEO[a.trim()]; return x || null;
  }
  function sidoPos(c2) { var x = IDX && IDX.sido[c2]; if (x && x.lat != null) return { lat: +x.lat, lng: +x.lng }; var y = SIDO0[c2]; if (y) return { lat: y[1], lng: y[2] }; var r = REG.sd[c2]; return r && r.lat != null ? { lat: r.lat, lng: r.lng } : null; }

  /* ───────── 7-2. 지역 조회(시도·시군구 고르고 「조회」) ─────────
     지역 표는 실거래 목록(geo/index.json)과 생활정보 목록(data/poi/index.json: 전국 시군구 이름·대표점·범위)을 합쳐 만든다.
     실거래 자료가 아직 없어도 지역을 골라 옮길 수 있고, 공매·생활정보는 그 지역 것만 보인다. */
  var REG = { sd: {}, sg: {}, city: {}, n: 0 };
  function regBuild() {
    var sd = {}, sg = {}, city = {};
    function add(c, sido, name, lat, lng, b, data) {
      if (!/^\d{5}$/.test(c)) return;
      var o = sg[c] || (sg[c] = { c: c, sido: '', nm: '', lat: null, lng: null, b: null, data: false });
      if (sido && !o.sido) o.sido = sido; if (name && !o.nm) o.nm = name;
      if (o.lat == null && lat != null && isFinite(lat) && isFinite(lng)) { o.lat = +lat; o.lng = +lng; }
      if (!o.b && b && b.length === 4) o.b = b.map(Number);
      if (data) o.data = true;
    }
    if (IDX) Object.keys(IDX.sgg).forEach(function (k) { var g = IDX.sgg[k]; add(k, g.sido, g.name, g.lat, g.lng, null, true); });
    if (PIX && PIX.sgg) Object.keys(PIX.sgg).forEach(function (k) { var x = PIX.sgg[k], n = String(x.n || ''), i = n.indexOf(' '); add(k, i > 0 ? n.slice(0, i) : n, i > 0 ? n.slice(i + 1) : n, x.c ? x.c[0] : null, x.c ? x.c[1] : null, x.b || null, false); });
    Object.keys(sg).forEach(function (k) {
      var o = sg[k], c2 = k.slice(0, 2), d = sd[c2] || (sd[c2] = { c: c2, nm: '', lat: null, lng: null, b: null, kids: [] });
      d.kids.push(k);
      if (!d.nm) d.nm = (IDX && IDX.sido[c2] && IDX.sido[c2].name) || o.sido || (SIDO0[c2] && SIDO0[c2][0]) || c2;
      if (o.b) d.b = d.b ? [Math.min(d.b[0], o.b[0]), Math.min(d.b[1], o.b[1]), Math.max(d.b[2], o.b[2]), Math.max(d.b[3], o.b[3])] : o.b.slice();
      if (!o.nm || o.nm === o.sido) o.nm = o.sido || d.nm; // 세종처럼 시군구가 따로 없는 곳
    });
    Object.keys(sd).forEach(function (c2) {
      var d = sd[c2], p = (IDX && IDX.sido[c2] && IDX.sido[c2].lat != null) ? [+IDX.sido[c2].lat, +IDX.sido[c2].lng] : SIDO0[c2] ? [SIDO0[c2][1], SIDO0[c2][2]] : d.b ? [(d.b[0] + d.b[2]) / 2, (d.b[1] + d.b[3]) / 2] : null;
      if (p) { d.lat = p[0]; d.lng = p[1]; }
      d.kids.sort();
      // 구가 있는 시: '포항시 남구'·'포항시 북구'처럼 시 이름과 코드 앞 4자리가 같은 시군구가 둘 이상이면 '포항시 전체'로도 고를 수 있게
      var by = {}; d.kids.forEach(function (k) { var m = /^(\S+시) \S+구$/.exec(sg[k].nm); if (m) (by[k.slice(0, 4) + '|' + m[1]] = by[k.slice(0, 4) + '|' + m[1]] || []).push(k); });
      Object.keys(by).forEach(function (x) {
        var c4 = x.split('|')[0], ks = by[x];
        if (ks.length < 2 || d.kids.some(function (k) { return k.slice(0, 4) === c4 && ks.indexOf(k) < 0; })) return;
        var bb = null, la = 0, ln = 0, nn = 0;
        ks.forEach(function (k) { var o = sg[k]; if (o.b) bb = bb ? [Math.min(bb[0], o.b[0]), Math.min(bb[1], o.b[1]), Math.max(bb[2], o.b[2]), Math.max(bb[3], o.b[3])] : o.b.slice(); if (o.lat != null) { la += o.lat; ln += o.lng; nn++; } });
        city[c4] = { c: c4, nm: x.split('|')[1], sido: d.nm, kids: ks, b: bb, lat: nn ? la / nn : null, lng: nn ? ln / nn : null };
      });
    });
    REG = { sd: sd, sg: sg, city: city, n: Object.keys(sg).length };
  }
  function regOk(code) { code = String(code || ''); return !code || (code.length === 2 && !!REG.sd[code]) || (code.length === 4 && !!REG.city[code]) || (code.length === 5 && !!(REG.sg[code] || sggInfo(code))); }
  function inScope(sgg) { return !st.reg || String(sgg || '').indexOf(st.reg) === 0; }
  function regName(code) {
    code = String(code || '');
    if (!code) return '전국';
    if (code.length === 2) return (REG.sd[code] && REG.sd[code].nm) || sidoName(code);
    if (code.length === 4) return REG.city[code] ? REG.city[code].nm : code;
    var o = REG.sg[code]; if (o) return o.nm;
    var g = sggInfo(code); return g ? (sggName(code) || g.sido || code) : code;
  }
  function regFull(code) {
    code = String(code || '');
    if (code.length <= 2) return regName(code);
    var sdn = regName(code.slice(0, 2)), n = regName(code);
    return n === sdn ? n : sdn + ' ' + n;
  }
  function regBounds(code) {
    if (!code) return [33.1, 124.6, 38.6, 131.0];
    var o = code.length === 2 ? REG.sd[code] : code.length === 4 ? REG.city[code] : REG.sg[code];
    return o && o.b ? o.b : null;
  }
  function regCenter(code) {
    if (!code) return { lat: 36.25, lng: 127.85 };
    if (code.length === 2) return sidoPos(code);
    if (code.length === 4) { var c = REG.city[code]; return c && c.lat != null ? { lat: c.lat, lng: c.lng } : null; }
    return sggPos(code);
  }
  // 카카오가 알려 준 시군구 코드가 이 표에 없으면(행정구역 개편 직후 등) 좌표가 든 범위와 가장 가까운 대표점으로 찾는다
  function ourSgg(kc, lat, lng) {
    if (kc && REG.sg[kc]) return kc;
    var best = null, bd = 1e12;
    Object.keys(REG.sg).forEach(function (k) {
      var o = REG.sg[k]; if (o.lat == null) return;
      var inside = o.b && lat >= o.b[0] - 0.02 && lat <= o.b[2] + 0.02 && lng >= o.b[1] - 0.02 && lng <= o.b[3] + 0.02;
      var d = haversine(lat, lng, o.lat, o.lng) * (inside ? 1 : 4);
      if (d < bd) { bd = d; best = k; }
    });
    return best && bd < 60000 ? best : (kc || '');
  }
  var fitLock = 0;
  function fitScope(code) {
    if (!map) return;
    fitLock = Date.now() + 2000;
    if (!code) { map.setLevel(13); map.setCenter(new kakao.maps.LatLng(36.25, 127.85)); return; }
    var b = regBounds(code), c = regCenter(code), L = code.length === 5 ? 7 : code.length === 4 ? 8 : 11;
    var sh = sheetH(); // 휴대폰: 아래 서랍에 가리는 만큼 빼고 맞춤
    if (b) {
      try { map.setBounds(new kakao.maps.LatLngBounds(new kakao.maps.LatLng(b[0], b[1]), new kakao.maps.LatLng(b[2], b[3])), 30, 60, 30 + sh, 30); L = map.getLevel(); } catch (e) { /* 옛 SDK */ }
      // 시군구는 법정동 묶음이 보이는 단계(7 이하), 구가 있는 시는 두 구의 법정동이 함께 보이는 단계(8 이하), 시도는 시군구 원(9~12)이 보이게
      L = code.length === 5 ? Math.min(L, 7) : code.length === 4 ? Math.min(L, 8) : Math.max(9, Math.min(L, 12));
    }
    map.setLevel(L);
    if (c) map.setCenter(LL(c)); else if (b) map.setCenter(new kakao.maps.LatLng((b[0] + b[2]) / 2, (b[1] + b[3]) / 2));
    if (sh) { try { var pj = map.getProjection(), pt = pj.containerPointFromCoords(map.getCenter()); map.setCenter(pj.coordsFromContainerPoint(new kakao.maps.Point(pt.x, pt.y + sh / 2))); } catch (e) { /* 옛 SDK */ } }
  }
  function sheetH() { if (!isPhone()) return 0; var p = $('#panel'); return p ? Math.round(p.getBoundingClientRect().height) : 0; }
  // how: 'fit'(지도를 그 지역으로 옮김, 기본) · 'follow'(지도는 그대로, 지도를 옮겨 다른 지역으로 들어간 경우)
  function setScope(code, how) {
    code = regOk(code) ? String(code || '') : '';
    st.reg = code; FV++; DAGG.k = ''; SST.k = '';
    pickerSync();
    if (how !== 'follow') {
      if (how !== 'boot') { var mn = $('#mapnote'); if (mn) mn.hidden = true; } // 조회하면 '자료 준비 중' 안내 상자는 닫음(목록에 같은 안내)
      if (st.mode === 'detail') { clearSel(); st.sel = null; st.mode = 'list'; document.title = '부동산 지도 · 박종혁의 지역산업·공간정보 스마트 분석'; }
      fitScope(code);
      var pb = $('#pbody'); if (pb) pb.scrollTop = 0;
    }
    render(); hashSync(); crumb();
  }
  function scopeKids() { return IDX ? Object.keys(IDX.sgg).filter(inScope) : []; }

  // 위쪽 띠의 시도·시군구 고르기 + 「조회」
  function pickerBuild() {
    var sd = $('#r-sd'), sg = $('#r-sg'), go = $('#r-go');
    if (!sd || sd._b) { pickerSync(); return; } sd._b = 1;
    sd.addEventListener('change', function () { sgOpts(sd.value, ''); dirty(); });
    sg.addEventListener('change', dirty);
    function run() { var v = sg.value || sd.value; setScope(v); go.classList.remove('dirty'); }
    go.addEventListener('click', run);
    [sd, sg].forEach(function (x) { x.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); run(); } }); });
    pickerSync();
  }
  function dirty() { var sd = $('#r-sd'), sg = $('#r-sg'), v = sg.value || sd.value; $('#r-go').classList.toggle('dirty', v !== st.reg); }
  function sdOpts() {
    var sd = $('#r-sd'); if (!sd) return; var keep = sd.value; clear(sd);
    var o0 = el('option', null, '전국'); o0.value = ''; sd.appendChild(o0);
    Object.keys(REG.sd).sort().forEach(function (c2) { var o = el('option', null, REG.sd[c2].nm); o.value = c2; sd.appendChild(o); });
    sd.value = keep;
  }
  function sgOpts(c2, val) {
    var sg = $('#r-sg'); if (!sg) return; clear(sg);
    var o0 = el('option', null, c2 ? '시군구 전체' : '시도를 고르세요'); o0.value = ''; sg.appendChild(o0);
    sg.disabled = !c2;
    var d = REG.sd[c2]; if (!d) return;
    var done = {};
    d.kids.forEach(function (k) {
      var c4 = k.slice(0, 4);
      if (REG.city[c4] && !done[c4]) { done[c4] = 1; var oc = el('option', null, REG.city[c4].nm + ' 전체'); oc.value = c4; sg.appendChild(oc); }
      var o = REG.sg[k], nm = o.nm === d.nm ? d.nm : o.nm;
      var op = el('option', null, (REG.city[c4] ? '  ' : '') + nm + (IDX && !o.data ? ' (실거래 준비 중)' : '')); op.value = k; sg.appendChild(op);
    });
    sg.value = val || '';
  }
  function pickerSync() {
    var sd = $('#r-sd'); if (!sd) return;
    if (sd.options.length <= 1 && REG.n) sdOpts();
    var c2 = st.reg ? st.reg.slice(0, 2) : '';
    sd.value = c2; sgOpts(c2, st.reg.length > 2 ? st.reg : '');
    $('#r-go').classList.remove('dirty');
  }
  // 좁은 화면에서는 고르기 상자를 거름 띠 맨 앞으로
  function placeReg() {
    var r = $('#reg'); if (!r) return;
    var want = isPhone() ? $('#barr') : $('#reg-slot');
    if (want && r.parentNode !== want) want.insertBefore(r, want.firstChild);
  }

  /* ───────── 8. 지도 ───────── */
  var CUR = { sgg: '', bjd: '', sido: '', sggNm: '', dong: '' }, curKey = '';
  var MODE = '', OV = {}, USED = {};
  function put(key, pos, sig, make, z, yA, xA) {
    var x = OV[key];
    if (!x) { var n = make(); x = OV[key] = { o: new kakao.maps.CustomOverlay({ position: LL(pos), content: n, yAnchor: yA == null ? 1 : yA, xAnchor: xA == null ? 0.5 : xA, zIndex: z || 1, clickable: true }), sig: sig, node: n, on: false }; }
    else {
      if (x.sig !== sig) { x.node = make(); x.o.setContent(x.node); x.sig = sig; }
      var p = x.o.getPosition(); if (Math.abs(p.getLat() - pos.lat) > 1e-9 || Math.abs(p.getLng() - pos.lng) > 1e-9) x.o.setPosition(LL(pos));
      x.o.setZIndex(z || 1);
    }
    if (!x.on) { x.o.setMap(map); x.on = true; }
    USED[key] = 1; return x.node;
  }
  function sweep(prefix) { Object.keys(OV).forEach(function (k) { if ((!prefix || k.indexOf(prefix) === 0) && !USED[k] && OV[k].on) { OV[k].o.setMap(null); OV[k].on = false; } }); }
  function inB(b, p, pad) {
    var sw = b.getSouthWest(), ne = b.getNorthEast(), dy = (ne.getLat() - sw.getLat()) * (pad || 0), dx = (ne.getLng() - sw.getLng()) * (pad || 0);
    return p.lat >= sw.getLat() - dy && p.lat <= ne.getLat() + dy && p.lng >= sw.getLng() - dx && p.lng <= ne.getLng() + dx;
  }
  function center() { var c = map.getCenter(); return { lat: c.getLat(), lng: c.getLng() }; }

  // 지도 가운데의 법정동(카카오 좌표→행정구역, 메모리에만)
  var regionAsk = debounce(function () {
    var c = center(), k = c.lat.toFixed(3) + ',' + c.lng.toFixed(3) + ',' + map.getLevel();
    if (k === curKey) return; curKey = k;
    gc.coord2RegionCode(c.lng, c.lat, function (r, s2) {
      if (s2 !== kakao.maps.services.Status.OK || !r) return;
      var b = r.filter(function (x) { return x.region_type === 'B'; })[0]; if (!b) return;
      var prev = CUR.sgg;
      CUR = { sgg: b.code.slice(0, 5), bjd: b.code, sido: b.region_1depth_name, sggNm: b.region_2depth_name, dong: b.region_3depth_name + (b.region_4depth_name ? ' ' + b.region_4depth_name : '') };
      CUR.our = ourSgg(CUR.sgg, c.lat, c.lng);
      // 조회한 지역 밖으로 지도를 옮기면 같은 단계(시도·시·시군구)의 새 지역으로 조회 지역이 따라간다(고르기 상자·주소도 함께)
      if (st.reg && CUR.our && !inScope(CUR.our) && Date.now() > fitLock) {
        var n = st.reg.length, nc = n === 2 ? CUR.our.slice(0, 2) : n === 4 ? (REG.city[CUR.our.slice(0, 4)] ? CUR.our.slice(0, 4) : CUR.our) : CUR.our;
        if (regOk(nc)) { setScope(nc, 'follow'); return; }
      }
      crumb();
      if (prev !== CUR.sgg) { render(); hashSync(); }
    });
  }, 260);

  function nearSgg(limit) { // 지도 화면 가까운 시군구(가운데 시군구 먼저)
    if (!IDX) return [];
    var c = center(), b = map.getBounds(), out = [];
    // 조회한 지역 안의 시군구만(전국이면 모두)
    Object.keys(IDX.sgg).forEach(function (k) { if (!inScope(k)) return; var p = sggPos(k); if (p && inB(b, p, 0.35)) out.push([k, haversine(c.lat, c.lng, p.lat, p.lng)]); });
    out.sort(function (a, b2) { return a[1] - b2[1]; });
    var list = out.map(function (x) { return x[0]; }), me = CUR.our || CUR.sgg;
    if (me && IDX.sgg[me] && inScope(me)) { list = list.filter(function (x) { return x !== me; }); list.unshift(me); }
    if (st.reg.length >= 4) scopeKids().forEach(function (k) { if (list.indexOf(k) < 0) list.push(k); }); // 시군구를 조회하면 화면에 대표점이 없어도 그 시군구 자료
    return list.slice(0, limit);
  }
  // 실거래 목록과 상관없이(공매·생활정보용) 화면 가까운 시군구
  function nearReg(limit) {
    var c = center(), b = map.getBounds(), out = [];
    Object.keys(REG.sg).forEach(function (k) { if (!inScope(k)) return; var p = sggPos(k); if (p && inB(b, p, 0.35)) out.push([k, haversine(c.lat, c.lng, p.lat, p.lng)]); });
    out.sort(function (a, b2) { return a[1] - b2[1]; });
    var list = out.map(function (x) { return x[0]; }), me = CUR.our;
    if (me && REG.sg[me] && inScope(me)) { list = list.filter(function (x) { return x !== me; }); list.unshift(me); }
    if (st.reg.length === 5 && list.indexOf(st.reg) < 0) list.unshift(st.reg);
    return list.slice(0, limit);
  }
  function ensureData(list) {
    var ps0 = [];
    list.forEach(function (g) { activeTypes().forEach(function (t) { if (hasFile(t, g) && !FILES[t + '/' + g]) ps0.push(loadSgg(t, g).then(function () { FV++; rerender(); }, function () { rerender(); })); }); });
    return ps0;
  }
  var FV = 1; // 거름·자료가 바뀔 때마다 1씩(묶음 계산 다시)

  function render() {
    if (!map) return;
    USED = {};
    // 시도를 조회했으면 12단계(시도 하나가 화면에 들어오는 크기)까지 그 시도의 시군구 원을 보여 줌(lvlOf)
    var L = map.getLevel(), lv = lvlOf(L);
    MODE = IDX ? lv : 'none';
    if (IDX && st.reg.length >= 4) ensureData(scopeKids().slice(0, 6)); // 시·시군구를 조회하면 줌과 상관없이 그 지역 자료를 받아 목록·요약에 씀
    if (lpOn()) lpEnsure(lv);
    if (lv === 'sido') drawSido();
    else if (lv === 'sgg') drawSgg();
    else if (lv === 'dong') drawDong();
    else if (IDX) drawSites();
    drawPoi(); drawAuc(); drawBun(); drawIc(); drawTh();
    sweep(); yearBar();
    if (st.mode === 'list') listView();
    legend();
  }

  // 지도 단계: 시도(13, 시도 조회가 아니면 12부터) → 시군구(9~) → 읍면동(6~8) → 단지·필지(5 이하)
  function lvlOf(L) { return L >= 13 || (L >= 12 && st.reg.length !== 2) ? 'sido' : L >= 9 ? 'sgg' : L >= 6 ? 'dong' : 'site'; }
  function kfmt(n) { return n >= 100000 ? fmt(n / 10000, 0) + '만' : n >= 10000 ? fmt(n / 10000, 1) + '만' : fmt(n); }
  function satD(n, m) { return Math.round(27 + 13 * Math.sqrt(Math.min(1, n / (m || 1)))); }
  // 개수 원(공매·생활정보): 바탕은 화면 색, 테두리·아이콘은 종류 색, 숫자는 본문 글자 색(어느 화면에서나 읽힘)
  function satNode(kind, n, d, title, go) {
    var b = el('button', 'sat ' + kind); b.type = 'button'; b.style.width = b.style.height = d + 'px';
    b.appendChild(svgUse(kind === 'au' ? 'i-gavel' : kind === 'bn' ? 'i-home' : 'i-poi')); b.appendChild(el('b', null, kfmt(n)));
    b.title = title; b.setAttribute('aria-label', title);
    b.addEventListener('click', function (e) { e.stopPropagation(); go(); });
    return b;
  }
  // 지역 표지 한 벌: 거래 원(가운데) + 공매·생활정보 개수 원(아래) + 평균지가 꼬리표(위)
  function regNode(o) {
    var w = el('div', 'rg' + (o.deal ? '' : ' solo'));
    if (o.deal) w.appendChild(o.deal);
    else { var nb = el('button', 'rg-nm', o.name); nb.type = 'button'; nb.title = o.title || o.name; nb.addEventListener('click', function (e) { e.stopPropagation(); o.go(); }); w.appendChild(nb); }
    if (o.sats && o.sats.length) { var sb = el('div', 'sats'); o.sats.forEach(function (x) { sb.appendChild(x); }); w.appendChild(sb); }
    if (o.lp) w.appendChild(o.lp);
    return w;
  }

  // 시도 원
  function drawSido() {
    var ts = activeTypes(), agg = {}, by = {}, au = aucOn(), bn = bunOn(), po = poiOn(), lp = lpOn();
    if (IDX) Object.keys(IDX.sgg).forEach(function (k) { var g = IDX.sgg[k], s2 = k.slice(0, 2), n = 0, o = by[s2] || (by[s2] = {}); ts.forEach(function (t) { var v = (g.n && g.n[t]) || 0; n += v; if (v) o[t] = (o[t] || 0) + v; }); if (n) agg[s2] = (agg[s2] || 0) + n; });
    var codes = Object.keys(agg);
    if (au || bn || po.length || lp) Object.keys(REG.sd).forEach(function (c) { if (codes.indexOf(c) < 0) codes.push(c); });
    var mx = Math.max.apply(null, Object.keys(agg).map(function (k) { return agg[k]; }).concat([1])), nAu = {}, nBn = {}, nPo = {}, mAu = 1, mBn = 1, mPo = 1;
    codes.forEach(function (c) { if (au) { nAu[c] = aucCount(c) || 0; mAu = Math.max(mAu, nAu[c]); } if (bn) { nBn[c] = bunCount(c) || 0; mBn = Math.max(mBn, nBn[c]); } if (po.length) { nPo[c] = poiCount(c, po); mPo = Math.max(mPo, nPo[c].n); } });
    codes.forEach(function (s2) {
      var p = sidoPos(s2); if (!p) return;
      var v = agg[s2] || 0, an = au ? nAu[s2] : 0, bnn = bn ? nBn[s2] : 0, pc = po.length ? nPo[s2] : null, lv = lp ? lpSido(s2) : null;
      if (!v && !an && !bnn && !(pc && pc.n) && !lv) return;
      var sz = Math.round(44 + 50 * Math.sqrt(v / mx)), nm = SHORT[s2] || sidoName(s2).replace(/(특별자치시|특별자치도|특별시|광역시|도)$/, '');
      var on = !!st.reg && st.reg.slice(0, 2) === s2, full = regName(s2), go = function () { setScope(s2); };
      put('sd|' + s2, p, [v, sz, nm, on, an, bnn, pc ? pc.n : '', lv ? lv.n + ',' + lv.med : '', isAll(), S.unitP, S.priceB.land.join()].join('|'), function () {
        var deal = null;
        if (v) {
          deal = el('div', 'bb' + (on ? ' on' : '')); deal.style.width = deal.style.height = sz + 'px';
          deal.appendChild(document.createTextNode(nm)); deal.appendChild(el('small', null, fmt(v) + '건'));
          if (isAll()) deal.appendChild(mixBar(by[s2] || {}));
          deal.title = full + ' · 받은 거래 ' + fmt(v) + '건(전체 기간)' + (isAll() ? ' · ' + mixTitle(by[s2] || {}) : '') + ' · 누르면 이 시도로 조회';
          deal.addEventListener('click', go);
        }
        var sats = [];
        if (an) sats.push(satNode('au', an, satD(an, mAu), full + ' 공매 물건 ' + fmt(an) + '건(온비드) · 누르면 이 시도로 조회', go));
        if (bnn) sats.push(satNode('bn', bnn, satD(bnn, mBn), full + ' 분양·임대 공고 ' + fmt(bnn) + '건(청약홈·LH) · 누르면 이 시도로 조회', go));
        if (pc && pc.n) sats.push(satNode('po', pc.n, satD(pc.n, mPo), full + ' 생활시설 ' + fmt(pc.n) + '곳(' + pc.t + ') · 누르면 이 시도로 조회', go));
        return regNode({ deal: deal, name: nm, title: full + ' · 누르면 이 시도로 조회', go: go, sats: sats, lp: lv ? lpPill(full, lv, p, 'sido') : null });
      }, (on ? 200 : 0) + Math.round(v / mx * 100) + 10, 0.5);
    });
  }
  // 전체 보기: 종류별 거래 비중 막대(색) — 글자 설명은 title·목록에 함께
  function mixBar(by, cls) {
    var tot = 0; Object.keys(by).forEach(function (k) { tot += by[k]; });
    var bar = el('span', 'mix' + (cls ? ' ' + cls : '')); bar.setAttribute('aria-hidden', 'true'); if (!tot) return bar;
    TORDER.forEach(function (t) { var v = by[t]; if (!v) return; var i = el('i'); i.style.width = (v / tot * 100).toFixed(1) + '%'; i.style.background = tCol(t); bar.appendChild(i); });
    return bar;
  }
  function mixTitle(by) { return TORDER.filter(function (t) { return by[t]; }).sort(function (a, b) { return by[b] - by[a]; }).map(function (t) { return TSHORT[t] + ' ' + fmt(by[t]) + '건'; }).join(', '); }
  // 시군구 원: 받은 시군구는 거름을 반영한 거래 수·㎡당 중위가, 아직 받지 않은 곳은 전체 기간 거래 수
  function sggAgg(k) {
    var ts = activeTypes(), loaded = ts.every(function (t) { return !hasFile(t, k) || SITES[t + '/' + k]; }), by = {};
    if (loaded) {
      var n = 0, ups = []; ts.forEach(function (t) { (SITES[t + '/' + k] || []).forEach(function (s) { n += s.n; if (s.n) by[t] = (by[t] || 0) + s.n; if (s.ups) ups = ups.concat(s.ups); }); });
      return { n: n, u: isAll() ? null : median(ups), live: true, by: by }; // 전체 보기에서는 종류가 다른 ㎡당 가격을 한데 섞지 않음
    }
    var g = IDX.sgg[k], m = 0; ts.forEach(function (t) { var v = (g.n && g.n[t]) || 0; m += v; if (v) by[t] = v; });
    return { n: m, u: null, live: false, by: by };
  }
  function drawSgg() {
    var b = map.getBounds(), L = map.getLevel(), au = aucOn(), bn = bunOn(), po = poiOn(), lp = lpOn(), rows = [], seen = {};
    if (IDX) Object.keys(IDX.sgg).forEach(function (k) {
      var p = sggPos(k);
      if (!p) { var g = IDX.sgg[k]; geoWant([{ a: ((g.sido || '') + ' ' + (g.name || '')).trim() }]); return; }
      if (!inB(b, p, 0.1)) return;
      var a = sggAgg(k); if (!a.n) return; rows.push([k, p, a]); seen[k] = 1;
    });
    if (au || bn || po.length || lp) Object.keys(REG.sg).forEach(function (k) { if (seen[k] || !inScope(k)) return; var p = sggPos(k); if (p && inB(b, p, 0.1)) rows.push([k, p, null]); });
    var mine = rows.filter(function (r) { return inScope(r[0]); }), mx = Math.max.apply(null, mine.map(function (r) { return r[2] ? r[2].n : 0; }).concat([1])), nAu = {}, nBn = {}, nPo = {}, mAu = 1, mBn = 1, mPo = 1;
    mine.forEach(function (r) { var k = r[0]; if (au) { nAu[k] = aucCount(k) || 0; mAu = Math.max(mAu, nAu[k]); } if (bn) { nBn[k] = bunCount(k) || 0; mBn = Math.max(mBn, nBn[k]); } if (po.length) { nPo[k] = poiCount(k, po); mPo = Math.max(mPo, nPo[k].n); } });
    var f = L >= 12 ? 0.74 : L >= 11 ? 0.88 : 1; // 시도를 넓게 볼 때는 원을 조금 작게
    rows.forEach(function (r) {
      var k = r[0], p = r[1], a = r[2], out = !inScope(k), g = sggInfo(k);
      var an = out ? 0 : nAu[k] || 0, bnn = out ? 0 : nBn[k] || 0, pc = out ? null : nPo[k] || null, lv = !out && lp ? lpSgg(k) : null;
      if (!a && !an && !bnn && !(pc && pc.n) && !lv) return;
      var sz = Math.round((out ? 40 : 48 + 40 * Math.sqrt(Math.min(1, (a ? a.n : 0) / mx))) * f), nm = ((g && g.name) || regName(k)).replace(/^.+시 (.+구)$/, '$1');
      var full = sggFull(k) === k ? regFull(k) : sggFull(k), go = function () { setScope(k); };
      var sig = [a ? [a.n, a.u, a.live].join(',') : '', sz, S.unitP, out, an, bnn, pc ? pc.n : '', lv ? [lv.n, lv.med, lv.avg].join(',') : '', isAll(), st.reg === k, S.priceB.land.join()].join('|');
      put('sg|' + k, p, sig, function () {
        var deal = null;
        if (a) {
          deal = el('div', 'bb' + (a.live ? '' : ' dim') + (out ? ' out' : '') + (st.reg === k ? ' on' : '')); deal.style.width = deal.style.height = sz + 'px';
          deal.appendChild(document.createTextNode(nm.length > 6 ? nm.slice(0, 6) : nm)); deal.appendChild(el('small', null, fmt(a.n) + '건'));
          if (!out) { if (isAll()) deal.appendChild(mixBar(a.by)); else if (a.u) deal.appendChild(el('em', null, uLabel(a.u))); }
          deal.title = full + ' · ' + (a.live ? perTxt() + ' 거래 ' + fmt(a.n) + '건' : '받은 거래 ' + fmt(a.n) + '건(전체 기간)') + (isAll() ? ' · ' + mixTitle(a.by) : '') + (out ? ' · 조회 지역 밖, 누르면 이 시군구로 조회' : ' · 누르면 이 시군구로 조회');
          deal.addEventListener('click', go);
        }
        var sats = [];
        if (an) sats.push(satNode('au', an, satD(an, mAu), full + ' 공매 물건 ' + fmt(an) + '건(온비드) · 누르면 이 시군구로 조회', go));
        if (bnn) sats.push(satNode('bn', bnn, satD(bnn, mBn), full + ' 분양·임대 공고 ' + fmt(bnn) + '건(청약홈·LH) · 누르면 이 시군구로 조회', go));
        if (pc && pc.n) sats.push(satNode('po', pc.n, satD(pc.n, mPo), full + ' 생활시설 ' + fmt(pc.n) + '곳(' + pc.t + ') · 누르면 이 시군구로 조회', go));
        return regNode({ deal: deal, name: nm, title: full + ' · 누르면 이 시군구로 조회', go: go, sats: sats, lp: lv ? lpPill(full, lv, p, 'sgg') : null });
      }, (out ? 0 : 200) + Math.round(Math.min(1, (a ? a.n : 0) / mx) * 100) + 10, 0.5);
    });
  }
  function uLabel(u) { return S.unitP === 'py' ? '평 ' + manS(u * PY) : '㎡ ' + manS(u); }

  // 법정동 묶음
  var DAGG = { v: 0, k: '', rows: null };
  function dongGroups(list) {
    var key = FV + '|' + list.join(',') + '|' + activeTypes().join(',');
    if (DAGG.k === key) return DAGG.rows;
    var by = {};
    loadedSites(list).forEach(function (s) {
      if (!s.n) return;
      var k = s.sgg + '|' + s.dong, g = by[k] || (by[k] = { k: k, s0: s, n: 0, ups: [], sites: 0, by: {} });
      g.n += s.n; g.sites++; g.by[s.t] = (g.by[s.t] || 0) + s.n; if (s.ups) for (var i = 0; i < s.ups.length; i++) g.ups.push(s.ups[i]);
    });
    var rows = Object.keys(by).map(function (k) { var g = by[k]; g.u = isAll() ? null : median(g.ups); g.ups = null; return g; });
    DAGG = { k: key, rows: rows }; return rows;
  }
  // 읍면동(법정동) 단계: 거래 묶음 + 그 동의 공매 물건 수 + 토지 ㎡당 값(평균지가)을 한 표지로
  function drawDong() {
    var list = IDX ? nearSgg(4) : [], au = aucOn(), bn = bunOn(), lp = lpOn() && !!IDX, comp = {};
    if (IDX) ensureData(list);
    var groups = IDX ? dongGroups(list.filter(function (g) { return activeTypes().some(function (t) { return SITES[t + '/' + g]; }); })) : [];
    groups.forEach(function (g) { comp[g.k] = { k: g.k, sgg: g.s0.sgg, dong: g.s0.dong, bjd: g.s0.bjd, g: g }; });
    if (lp) list.forEach(function (sg) {
      var lv = lpLive(sg); if (!lv) return;
      Object.keys(lv.dong).forEach(function (d) { var k = sg + '|' + d, o = comp[k] || (comp[k] = { k: k, sgg: sg, dong: d, bjd: lv.dong[d].s0.bjd }); o.lp = lv.dong[d]; o.lpw = lv.win; });
    });
    if (au) { var sl = nearReg(4); Object.keys(AUC.byDong).forEach(function (k) { var x = AUC.byDong[k]; if (sl.indexOf(x.sgg) < 0) return; var o = comp[k] || (comp[k] = { k: k, sgg: x.sgg, dong: x.dong, bjd: x.bjd }); o.au = x; }); }
    if (bn) { var sl2 = nearReg(4); Object.keys(BUN.byDong).forEach(function (k) { var x = BUN.byDong[k]; if (sl2.indexOf(x.sgg) < 0) return; var o = comp[k] || (comp[k] = { k: k, sgg: x.sgg, dong: x.dong, bjd: x.bjd }); o.bn = x; if (!o.bjd && x.bjd) o.bjd = x.bjd; }); }
    var b = map.getBounds(), want = [], proj = map.getProjection(), placed = [], arr = Object.keys(comp).map(function (k) { return comp[k]; });
    arr.forEach(function (o) { o.pri = (o.g ? o.g.n * 10 : 0) + (o.au ? o.au.n : 0) + (o.bn ? o.bn.n * 5 : 0) + (o.lp ? o.lp.n / 10 : 0); });
    var mx = Math.max.apply(null, groups.map(function (g) { return g.n; }).concat([1])), mAu = Math.max.apply(null, arr.map(function (o) { return o.au ? o.au.n : 0; }).concat([1])), mBn = Math.max.apply(null, arr.map(function (o) { return o.bn ? o.bn.n : 0; }).concat([1]));
    var gap = lp ? [84, 66] : [74, 50];
    arr.sort(function (x, y) { return y.pri - x.pri; }).forEach(function (o) {
      if (!inScope(o.sgg)) return;
      var a = dongAddr2(o.sgg, o.dong), p = GEO[a];
      if (p === undefined) { want.push({ a: a, b: o.bjd, d: 0 }); return; }
      if (!p || !inB(b, p, 0.15)) return;
      var pt = proj.containerPointFromCoords(LL(p)), hit = null;
      for (var i = 0; i < placed.length; i++) if (Math.abs(placed[i].x - pt.x) < gap[0] && Math.abs(placed[i].y - pt.y) < gap[1]) { hit = placed[i]; break; }
      if (hit) { hit.more.push(o.dong.split(' ').pop()); return; }
      placed.push({ x: pt.x, y: pt.y, o: o, p: p, more: [] });
    });
    placed.forEach(function (q) {
      var o = q.o, g = o.g, p = q.p, nm = o.dong.split(' ').pop(), more = q.more, an = o.au ? o.au.n : 0, bnn = o.bn ? o.bn.n : 0;
      var zoomIn = function () { fitLock = Date.now() + 1500; map.setLevel(more.length ? 5 : 4); map.panTo(LL(p)); };
      var lv = o.lp ? { n: o.lp.n, med: o.lp.med, avg: o.lp.avg, win: o.lpw, src: 'live' } : null;
      put('dg|' + o.k, p, [g ? [g.n, g.u].join(',') : '', S.unitP, more.length, isAll(), an, bnn, lv ? [lv.n, lv.med].join(',') : '', S.priceB.land.join()].join('|'), function () {
        var deal = null;
        if (g) {
          deal = el('div', 'dg'); deal.appendChild(el('b', null, nm)); deal.appendChild(el('span', null, fmt(g.n) + '건')); if (more.length) deal.appendChild(el('span', 'pl', '+' + more.length));
          if (isAll()) deal.appendChild(mixBar(g.by)); else if (g.u) deal.appendChild(el('small', null, uLabel(g.u)));
          deal.title = o.dong + ' · ' + perTxt() + ' 거래 ' + fmt(g.n) + '건 · ' + fmt(g.sites) + '곳' + (isAll() ? ' · ' + mixTitle(g.by) : '') + (more.length ? ' (가까운 ' + more.join('·') + '은 확대하면 따로 보임)' : '');
          deal.addEventListener('click', zoomIn);
        }
        var sats = [];
        if (an) sats.push(satNode('au', an, satD(an, mAu), o.dong + ' 공매 물건 ' + fmt(an) + '건(온비드) · 누르면 확대하고 목록(마감 가까운 순)', function () { zoomIn(); aucPop(p, o.au.items, o.dong + ' 공매'); }));
        if (bnn) sats.push(satNode('bn', bnn, satD(bnn, mBn), o.dong + ' 분양·임대 공고 ' + fmt(bnn) + '건(청약홈·LH) · 누르면 확대하고 목록(마감 가까운 순)', function () { zoomIn(); bunPop(p, o.bn.items, o.dong + ' 공고'); }));
        return regNode({ deal: deal, name: nm + (more.length ? ' +' + more.length : ''), title: o.dong + ' · 누르면 확대', go: zoomIn, sats: sats, lp: lv ? lpPill(o.dong, lv, p, 'dong') : null });
      }, (g ? Math.round(g.n / mx * 100) : 0) + 10, 0.5);
    });
    want.sort(function (x, y) { return x.d - y.d; });
    geoWant(want);
  }

  /* ── 평균지가: 토지 매매 실거래 ㎡당 가격(중앙값·평균, 최근 12개월, 해제·지분 거래 제외). 공시지가가 아님 ──
     시도·시군구는 요약(data/rtms/summary.json, 신고 기간이 끝난 달까지 12개월 중앙값)을, 받은 시군구는 지도 자료(geo/land)를 바로 셈한다. */
  var LP = { sum: null, st: 'idle', p: null, cache: {} };
  // 한 색(흙색) 5단계: 밝은 칸은 짙은 글자, 짙은 칸은 흰 글자(대비 4.5:1 이상)
  var LP_C = [['#F3E7CF', '#3A2A12'], ['#E2C792', '#3A2A12'], ['#C99A5B', '#22170A'], ['#94622F', '#FFFFFF'], ['#5A3815', '#FFFFFF']];
  function lpOn() { return !!S.lay.lp; }
  function loadSumm() {
    if (LP.p) return LP.p;
    LP.st = 'loading';
    LP.p = getJSON('../data/rtms/summary.json').then(function (d) {
      var c = d && d.cmp && d.cmp.land; LP.sum = c && c.rows && Object.keys(c.rows).length ? c : null; LP.st = LP.sum ? 'ok' : 'empty'; rerender(); return LP.sum;
    }, function () { LP.st = 'missing'; return null; });
    return LP.p;
  }
  // 기간: 최근 12개월(기본) 또는 고른 해(시간 흐름 막대)
  function lpWin() {
    var last = typeLast('land') || Math.floor(LASTYMD / 100); if (!last) return null;
    if (LPY.y) return [LPY.y * 100 + 1, Math.min(LPY.y * 100 + 12, last)];
    return perRange(); // 목록·지도와 같은 기간
  }
  function lpStat(v) { if (!v.length) return { n: 0, med: null, avg: null }; var t = 0; v.forEach(function (x) { t += x; }); return { n: v.length, med: median(v), avg: t / v.length }; }
  // 받은 시군구 토지 파일 → 시군구·법정동 값(한 번 셈해 둠)
  function lpLive(sgg) {
    var a = SITES['land/' + sgg]; if (!a) return null;
    var w = lpWin(); if (!w) return null;
    var key = sgg + '|' + w[0] + '|' + w[1] + '|' + a.length; if (LP.cache[key]) return LP.cache[key];
    var y0 = w[0] * 100 + 1, y1 = w[1] * 100 + 31, all = [], dong = {};
    a.forEach(function (s) {
      var C = s.C;
      for (var i = 0; i < s.d.length; i++) {
        var r = s.d[i]; if (r[C.cancel] || r[C.ymd] < y0 || r[C.ymd] > y1) continue;
        if (C.share != null && +r[C.share]) continue; // 지분 거래는 ㎡당 값이 흔들려 뺌(요약 자료와 같은 규칙)
        var u = unitPrice(s, r); if (!u) continue;
        all.push(u); (dong[s.dong] = dong[s.dong] || { s0: s, v: [] }).v.push(u);
      }
    });
    var o = { sgg: lpStat(all), dong: {}, win: w };
    Object.keys(dong).forEach(function (d) { var x = lpStat(dong[d].v); x.s0 = dong[d].s0; o.dong[d] = x; });
    LP.cache[key] = o; return o;
  }
  function lpSgg(k) {
    var lv = lpLive(k); if (lv) return { n: lv.sgg.n, med: lv.sgg.med, avg: lv.sgg.avg, win: lv.win, src: 'live' };
    if (LPY.y || st.per !== '1y') return null; // 요약 파일은 최근 12개월뿐이라 다른 기간·연도는 받은 시군구 자료로만
    var r = LP.sum && LP.sum.rows[k]; if (r && r.l && r.l[0] != null) return { n: +r.l[0], med: r.l[2], avg: null, win: LP.sum.win, src: 'sum' };
    return null;
  }
  function lpSido(c2) {
    if (LPY.y || st.per !== '1y') return lpSidoLive(c2);
    var r = LP.sum && LP.sum.ref && (LP.sum.ref[SHORT[c2]] || LP.sum.ref[c2]); if (r && r.l && r.l[0] != null) return { n: +r.l[0], med: r.l[2], avg: null, win: LP.sum.win, src: 'sum' };
    return lpSidoLive(c2);
  }
  // 요약이 없거나 다른 기간이면 그 시도의 시군구 토지 파일을 모두 받았을 때만 받은 자료로 셈
  function lpSidoLive(c2) {
    if (!IDX) return null;
    var ks = Object.keys(IDX.sgg).filter(function (k) { return k.slice(0, 2) === c2 && hasFile('land', k); });
    if (!ks.length || !ks.every(function (k) { return SITES['land/' + k]; })) return null;
    var v = [], w = lpWin();
    ks.forEach(function (k) { (SITES['land/' + k] || []).forEach(function (s) { var C = s.C; s.d.forEach(function (r) { if (r[C.cancel] || r[C.ymd] < w[0] * 100 + 1 || r[C.ymd] > w[1] * 100 + 31 || (C.share != null && +r[C.share])) return; var u = unitPrice(s, r); if (u) v.push(u); }); }); });
    var x = lpStat(v); return { n: x.n, med: x.med, avg: x.avg, win: w, src: 'live' };
  }
  // 평균지가를 켜면: 시도·시군구 단계는 요약 파일, 읍면동 단계(또는 요약이 없을 때 시군구 단계)는 가까운 시군구 토지 파일을 받음
  function lpEnsure(lv) {
    if (LP.st === 'idle') loadSumm();
    if (!IDX) return;
    if (lv === 'dong' || (lv === 'sgg' && LP.st !== 'ok' && LP.st !== 'loading')) nearSgg(lv === 'sgg' ? 6 : 4).forEach(function (g) { if (hasFile('land', g) && !FILES['land/' + g]) loadSgg('land', g).then(function () { FV++; rerender(); }, function () { rerender(); }); });
  }
  function lpPer(w) { return w ? ymL(w[0]) + '~' + ymL(w[1]) + ' 계약' : '최근 12개월'; }
  /* 시간 흐름: 평균지가를 해마다 넘겨 봄(▶ 재생은 1.4초마다 한 해, 움직임 줄이기 설정이면 바로 바꿈) */
  var LPY = { y: null, play: null };
  function lpYears() { var t = IDX && IDX.types.land, a = t && +String(t.first || '').slice(0, 4), b = t && +String(t.last || '').slice(0, 4); return a && b && b >= a ? [a, b] : null; }
  function yearBar() {
    var bar = $('#yrbar'); if (!bar) return;
    var yr = lpYears(), show = lpOn() && !!yr && !TOOL.k && map && map.getLevel() <= 11;
    bar.hidden = !show; if (!show) { if (LPY.play) { clearInterval(LPY.play); LPY.play = null; } return; }
    if (bar._y === LPY.y + '|' + !!LPY.play + '|' + perTok() && bar._r === yr.join()) return; bar._y = LPY.y + '|' + !!LPY.play + '|' + perTok(); bar._r = yr.join();
    clear(bar);
    bar.appendChild(el('b', 'yb-k', '평균지가 시간 흐름'));
    var pl = btn('yb-play', null, LPY.play ? 'i-pause' : 'i-play', LPY.play ? '멈춤' : '해마다 넘겨 보기');
    pl.addEventListener('click', function () {
      if (LPY.play) { clearInterval(LPY.play); LPY.play = null; yearBar(); return; }
      if (!LPY.y || LPY.y >= yr[1]) LPY.y = yr[0];
      setYear(LPY.y);
      LPY.play = setInterval(function () { if (LPY.y >= yr[1]) { clearInterval(LPY.play); LPY.play = null; yearBar(); return; } setYear(LPY.y + 1); }, 1400);
      yearBar();
    });
    bar.appendChild(pl);
    var rg = el('input'); rg.type = 'range'; rg.min = yr[0]; rg.max = yr[1]; rg.step = 1; rg.value = LPY.y || yr[1]; rg.setAttribute('aria-label', '평균지가 연도');
    rg.addEventListener('input', function () { if (LPY.play) { clearInterval(LPY.play); LPY.play = null; } setYear(+rg.value); });
    bar.appendChild(rg);
    bar.appendChild(el('span', 'yb-v num', LPY.y ? LPY.y + '년' : perChip()));
    var rs = btn('yb-r' + (LPY.y ? '' : ' on'), '고른 기간'); rs.addEventListener('click', function () { if (LPY.play) { clearInterval(LPY.play); LPY.play = null; } setYear(null); }); bar.appendChild(rs);
  }
  function setYear(y) { LPY.y = y; FV++; render(); yearBar(); legend(); }
  function fmtU(u) { return fmt(u, u < 100 ? 1 : 0); }
  function lpVal(u) { var x = S.unitP === 'py' ? u * PY : u; return (S.unitP === 'py' ? '3.3㎡ ' : '㎡ ') + (x < 100 && S.unitP !== 'py' ? fmt(x, 1) + '만' : x < 10000 ? fmt(x, 0) + '만' : manS(x)); } // 꼬리표와 누른 상자의 숫자가 같게(100만 원 아래는 소수 한 자리)
  function lpLines(v, lvl) {
    var per = lpPer(v.win);
    if (v.n < 5 || v.med == null) return ['거래 적음: ' + per + ' 토지 매매 ' + fmt(v.n) + '건(5건 이상일 때 값을 냄)', '실거래 기준, 공시지가 아님'];
    return ['㎡당 중앙값 ' + fmtU(v.med) + '만 원(3.3㎡당 ' + fmt(v.med * PY, 0) + '만 원)',
      v.avg != null ? '㎡당 평균 ' + fmtU(v.avg) + '만 원(3.3㎡당 ' + fmt(v.avg * PY, 0) + '만 원)' : '평균: ' + (lvl === 'sido' ? '시도 요약 자료에는 중앙값만 있음' : '확대해 이 시군구 토지 자료를 받으면 셈(요약 자료에는 중앙값만 있음)'),
      '토지 매매 ' + fmt(v.n) + '건 · ' + per + ' · 해제·지분 거래 제외',
      '실거래 기준, 공시지가 아님'];
  }
  function lpPill(where, v, pos, lvl) {
    var b = el('button', 'lp'), few = v.n < 5 || v.med == null; b.type = 'button';
    b.appendChild(el('small', null, '토지'));
    if (few) { b.classList.add('few'); b.appendChild(document.createTextNode('거래 적음')); }
    else { var c = LP_C[bandOf(v.med, S.priceB.land)]; b.style.setProperty('--lp', c[0]); b.style.setProperty('--lpt', c[1]); b.appendChild(document.createTextNode(lpVal(v.med))); }
    var lines = lpLines(v, lvl); b.title = where + ' 토지 매매 실거래 · ' + lines.join(' · ');
    b.addEventListener('click', function (e) { e.stopPropagation(); infoPop(pos, where + ' 토지 실거래 ㎡당 가격', lines, '자료: ' + ((IDX && IDX.types.land && IDX.types.land.ds) || '국토교통부 「토지 매매 실거래가 자료」') + '(공공데이터포털)' + (v.src === 'sum' ? ' · 신고 기간이 끝난 달까지 집계' : '')); });
    return b;
  }

  // 단지·필지 표지(가격 꼬리표) + 화면 겹침 묶기
  var DENS = { low: 1.3, mid: 1, high: 0.74 };
  function drawSites() {
    var list = nearSgg(isPhone() ? 2 : 3); ensureData(list);
    var b = map.getBounds(), c = center(), want = [], dwant = {}, cand = [];
    var all = loadedSites(list);
    all.forEach(function (s) {
      if (!s.n && !(S.cx && s.nx)) return;
      var da = dongAddr(s);
      if (GEO[da] === undefined && !dwant[da]) { dwant[da] = 1; want.push({ a: da, b: s.bjd, d: -1 }); }
      var p = sitePos(s);
      if (!p) {
        var dp = GEO[da];
        if (!s.masked && dp && inB(b, dp, 0.6)) want.push({ a: addrOf(s), b: s.bjd, ex: true, d: haversine(c.lat, c.lng, dp.lat, dp.lng) });
        return;
      }
      if (!inB(b, p, 0.08)) return;
      cand.push([s, p]);
    });
    want.sort(function (x, y) { return x.d - y.d; });
    geoWant(want.slice(0, 600));
    // 전체 보기: 같은 지번(아파트·분양권·오피스텔 등)은 한 표지로 묶고 종류 꼬리표를 모두 단다(대표는 가장 최근 거래)
    if (isAll()) {
      var gm = {}, c2 = [];
      cand.forEach(function (x) {
        var s = x[0]; if (s.masked || x[1].ap || !s.nj) { c2.push(x); return; }
        var k = s.sgg + '|' + s.bjd + '|' + s.nj, g = gm[k];
        if (!g) { g = gm[k] = [s, x[1], [s]]; c2.push(g); return; }
        g[2].push(s);
        var la = s.last ? s.last[s.C.ymd] : 0, lb = g[0].last ? g[0].last[g[0].C.ymd] : 0; if (la > lb) g[0] = s;
      });
      cand = c2;
    }
    // 법정동 위치에 둔(지번 일부 공개·위치 못 찾음) 표지는 동 둘레에 둥글게 벌린다
    var proj = map.getProjection(), ring = {};
    cand.forEach(function (x) { if (x[1].ring) { var k = x[1].lat + ',' + x[1].lng; (ring[k] = ring[k] || []).push(x); } });
    Object.keys(ring).forEach(function (k) {
      var arr = ring[k]; arr.sort(function (a, b2) { return a[0].h < b2[0].h ? -1 : 1; });
      var p0 = proj.containerPointFromCoords(LL(arr[0][1]));
      arr.forEach(function (x, i) {
        var ang = (i / arr.length) * Math.PI * 2 + 0.6, rr = arr.length === 1 ? 0 : 26 + 6 * Math.min(arr.length, 8);
        var q = proj.coordsFromContainerPoint(new kakao.maps.Point(p0.x + Math.cos(ang) * rr, p0.y + Math.sin(ang) * rr));
        x[1] = { lat: q.getLat(), lng: q.getLng(), ap: true };
      });
    });
    // 우선순위: 고른 곳 → 최근 거래 → 거래 수
    cand.sort(function (a, b2) {
      if (st.sel && a[0] === st.sel.site) return -1; if (st.sel && b2[0] === st.sel.site) return 1;
      var ra = a[0].last ? a[0].last[a[0].C.ymd] : 0, rb = b2[0].last ? b2[0].last[b2[0].C.ymd] : 0;
      return rb - ra || b2[0].n - a[0].n;
    });
    var f = DENS[S.dens] || 1, W = (isAll() ? 84 : 70) * f, H = (isAll() ? 44 : 40) * f, cell = {}, placed = []; // 전체 보기 표지는 꼬리표만큼 넓음
    cand.forEach(function (x) {
      var pt = proj.containerPointFromCoords(LL(x[1])), gx = Math.floor(pt.x / W), gy = Math.floor(pt.y / H), hit = null;
      for (var i = gx - 1; i <= gx + 1 && !hit; i++) for (var j = gy - 1; j <= gy + 1 && !hit; j++) {
        var arr = cell[i + ',' + j]; if (!arr) continue;
        for (var q = 0; q < arr.length; q++) { var o = arr[q]; if (Math.abs(o.x - pt.x) < W && Math.abs(o.y - pt.y) < H) { hit = o; break; } }
      }
      if (hit && placed.length) { hit.more++; return; }
      var o2 = { s: x[0], p: x[1], x: pt.x, y: pt.y, more: 0, grp: x[2] }; placed.push(o2); (cell[gx + ',' + gy] = cell[gx + ',' + gy] || []).push(o2);
    });
    placed.slice(0, 420).forEach(function (o, i) { siteMarker(o.s, o.p, o.more, 1000 - i, o.grp); });
    VIEW_SITES = [].concat.apply([], cand.map(function (x) { return x[2] || [x[0]]; })); // 묶은 지번의 종류도 목록에는 따로
  }
  var VIEW_SITES = [];
  function areaTxt(a, t) {
    if (a == null) return '';
    if (t && (t === 'land' || t === 'nrg' || t === 'indu' || t === 'sh')) return S.a_py && a >= 33 ? fmt(a / PY, 0) + '평' : fmt(a, 0) + '㎡';
    return S.a_py ? fmt(a, 0) + '㎡' : fmt(a, 0) + '㎡';
  }
  function markerVal(s, r) {
    if (!r) return '–';
    if (isRent(s.t)) { var w = +r[s.C.rent] || 0; return w > 0 ? manS(r[s.C.deposit]) + '/' + fmt(w) : manS(r[s.C.deposit]); }
    if (S.unitP === 'm2') { var u = unitPrice(s, r); return u ? fmt(u, u < 100 ? 1 : 0) + '만' : manS(r[s.C.price]); }
    if (S.unitP === 'py') { var u2 = unitPrice(s, r); return u2 ? manS(u2 * PY) : manS(r[s.C.price]); }
    return manS(r[s.C.price]);
  }
  function siteMarker(s, p, more, z, grp) {
    var r = s.last || (S.cx ? s.lastx : null), col = colorOf(s, r), age = siteAge(s), on = st.sel && st.sel.site && (st.sel.site === s || (grp && grp.indexOf(st.sel.site) >= 0)), ck = colorKey();
    var top = ck === 'age' && s.t !== 'land' ? (age != null ? age + '년' : '연식 모름') : s.masked ? (s.dong.split(' ').pop() + ' ' + (s.jibun || '')).trim() : areaTxt(r ? areaOf(s, r) : null, s.t) + (r ? ' · ' + ymdS(r[s.C.ymd]).slice(0, 5) : '');
    var all = isAll(), tys = all ? (grp || [s]).map(function (x) { return x.t; }).filter(function (t, i, a) { return a.indexOf(t) === i; }).sort(function (a, b) { return TORDER.indexOf(a) - TORDER.indexOf(b); }) : null;
    var sig = [markerVal(s, r), top, col[0], more, on, p.ap, ck, age, r && r[s.C.cancel] ? 1 : 0, tys ? tys.join() : ''].join('|');
    put('st|' + s.key, p, sig, function () {
      var d = el('div', 'mk' + (p.ap ? ' agg' : '') + (on ? ' on' : '') + (r && r[s.C.cancel] ? ' cx' : '') + (all ? ' all' : ''));
      d.style.setProperty('--c', col[0]); d.style.setProperty('--t', col[1]);
      if (all) { // 종류 꼬리표(글자) — 한 지번에 여러 종류면 모두
        var tl = el('small', 'tyl'); tys.slice(0, 3).forEach(function (t) { tl.appendChild(tyTag(t)); }); if (tys.length > 3) tl.appendChild(el('i', 'ty more', '+' + (tys.length - 3)));
        if (tys.length === 1) tl.appendChild(document.createTextNode(ck === 'age' && s.t !== 'land' ? ' ' + (age != null ? age + '년' : '') : s.masked ? ' ' + (s.dong.split(' ').pop()) : ' ' + areaTxt(r ? areaOf(s, r) : null, s.t)));
        d.appendChild(tl);
      } else d.appendChild(el('small', null, top));
      d.appendChild(el('b', null, markerVal(s, r)));
      if (ck !== 'age' && age != null && age >= S.ageB[3] && !s.masked) { var ag = el('span', 'ag', age + '년'); ag.style.setProperty('--ac', ageColor(age)[0]); ag.style.color = ageColor(age)[1]; d.appendChild(ag); }
      if (more) d.appendChild(el('span', 'pl', '+' + more));
      d.title = (all ? (grp && grp.length > 1 ? grp.map(function (x) { return tName(x.t) + ' ' + fmt(x.n) + '건'; }).join(', ') + ' · ' : tName(s.t) + ' · ') : '') + siteTitle(s) + (r ? ' · 최근 ' + ymdL(r[s.C.ymd]) + ' ' + priceTxt(s, r) : '') + (p.ap ? ' · 위치는 법정동 기준(대략)' : '');
      d.addEventListener('click', function (e) { e.stopPropagation(); openSite(s); });
      d.addEventListener('mouseenter', function () { hov(s, true); }); d.addEventListener('mouseleave', function () { hov(s, false); });
      return d;
    }, on ? 2000 : z, 1);
  }
  function hov(s, on) { var li = document.querySelector('[data-key="' + s.key + '"]'); if (li) li.classList.toggle('hov', on); }
  function siteTitle(s) { return s.name ? s.name : (s.dong + ' ' + (s.jibun || '')).trim() + ' ' + TSHORT[s.t]; }
  function priceTxt(s, r) {
    if (!r) return '–';
    if (isRent(s.t)) { var w = +r[s.C.rent] || 0; return w > 0 ? '월세 ' + man(r[s.C.deposit]) + ' / ' + fmt(w) + '만 원' : '전세 ' + man(r[s.C.deposit]); }
    return man(r[s.C.price]);
  }

  /* ───────── 9. 진행 안내·단계 표시·범례 ───────── */
  function status(msg) {
    var box = $('#status'); if (!box) return;
    var ks = Object.keys(loadingN), text = msg || '', p = null;
    if (!text && ks.length) {
      var x = loadingN[ks[0]], g = sggInfo(x.sgg);
      text = (g ? g.name : x.sgg) + ' ' + tName(x.t) + ' 자료를 불러오는 중' + (ks.length > 1 ? ' 외 ' + (ks.length - 1) + '건' : '');
      p = ks.reduce(function (a, k) { return a + loadingN[k].p; }, 0) / ks.length;
    } else if (!text && gStat.want > 0 && (MODE === 'site' || MODE === 'dong')) {
      text = '지도에 놓을 위치를 찾는 중 · ' + fmt(gStat.want) + '곳 남음';
    }
    if (!text) { box.hidden = true; return; }
    clear(box); box.hidden = false;
    box.appendChild(el('i', 'sp')); box.appendChild(el('span', null, text));
    if (p != null) { var bar = el('b', 'bar'), i = el('i'); i.style.width = Math.round(p * 100) + '%'; bar.appendChild(i); box.appendChild(bar); box.appendChild(el('small', 'num', Math.round(p * 100) + '%')); }
  }
  // 5극3특 권역(법정동 시도 코드 앞 두 자리): 경로 줄의 권역 단계를 누르면 권역 전체가 보이게 지도를 맞춘다
  var GRP5 = [['수도권', ['11', '28', '41']], ['동남권', ['26', '31', '48']], ['대경권', ['27', '47']], ['중부권', ['30', '36', '43', '44']], ['호남권', ['29', '46']], ['3특', ['42', '51', '45', '52', '50']]];
  function grp5(c2) { for (var i = 0; i < GRP5.length; i++) if (GRP5[i][1].indexOf(c2) >= 0) return GRP5[i]; return null; }
  var GRPV = null; // 경로 줄에서 고른 권역(넓게 본 동안)
  function fitGroup(g) {
    if (!map || !g) return;
    var bb = null; g[1].forEach(function (c2) { var d = REG.sd[c2]; if (d && d.b) bb = bb ? [Math.min(bb[0], d.b[0]), Math.min(bb[1], d.b[1]), Math.max(bb[2], d.b[2]), Math.max(bb[3], d.b[3])] : d.b.slice(); });
    if (!bb) return;
    fitLock = Date.now() + 2000;
    try { map.setBounds(new kakao.maps.LatLngBounds(new kakao.maps.LatLng(bb[0], bb[1]), new kakao.maps.LatLng(bb[2], bb[3])), 30, 60, 30 + sheetH(), 30); } catch (e) { /* 옛 SDK */ }
  }
  function crumb() {
    var c = $('#crumb'); clear(c);
    // 단계를 누르면 그 지역으로 조회(고르기 상자·목록·주소가 함께 바뀜) — 전국 › 5극3특 권역 › 시도 › 시군구 › 읍면동
    var L = map ? map.getLevel() : 13, me = CUR.our || CUR.sgg, parts = [['전국', function () { GRPV = null; setScope(''); }]];
    var g5 = me ? grp5(me.slice(0, 2)) : null;
    if (st.reg) GRPV = null; // 시도·시군구를 조회하면 권역 보기는 끝
    if (L <= 11 && CUR.sido && me && g5 && g5[0] !== '3특') parts.push([g5[0], function () { GRPV = g5; setScope('', 'follow'); fitGroup(g5); }]);
    else if (GRPV && !st.reg && (!g5 || g5 === GRPV)) parts.push([GRPV[0], function () { fitGroup(GRPV); }]); // 권역을 눌러 넓게 본 동안은 권역 단계를 남김
    if (L <= 11 && CUR.sido && me) parts.push([REG.sd[me.slice(0, 2)] ? REG.sd[me.slice(0, 2)].nm : CUR.sido, function () { setScope(me.slice(0, 2)); }]);
    if (L <= 8 && CUR.sggNm && me) parts.push([REG.sg[me] ? REG.sg[me].nm : CUR.sggNm, function () { setScope(me); }]);
    if (L <= 5 && CUR.dong) parts.push([CUR.dong, null]);
    parts.forEach(function (p, i) {
      if (i) { var sep = el('i'); sep.appendChild(svgUse('i-next')); c.appendChild(sep); }
      var b = btn('', p[0]); if (p[1]) b.addEventListener('click', p[1]); c.appendChild(b);
    });
  }
  var LGOPEN = false;
  function legend() {
    var lg = $('#legend'); clear(lg);
    // 휴대폰에서 겹쳐 보기를 여럿 켜면 범례는 접어 둠(펼치기를 누르면 이 화면을 연 동안 펼침)
    var busy0 = [S.lay.cad || S.lay.zone, Object.keys(S.poi).some(function (k) { return S.poi[k]; }), S.lay.auc, S.lay.bun, lpOn(), S.lay.ic].filter(Boolean).length >= 2;
    var mini = !!S.legendMin || (isPhone() && busy0 && !LGOPEN) || (shortLand() && !LGOPEN); // 휴대폰 가로(낮은 화면)는 처음엔 접어 둠
    lg.classList.toggle('min', mini);
    var h = el('div', 'lg-h'), seg = el('div', 'seg'), ck = colorKey(), all = isAll(), L1 = map ? map.getLevel() : 13;
    h.appendChild(el('b', null, '색 기준'));
    (all ? [['type', '종류']] : []).concat([['recent', '최근 거래'], ['age', '노후도'], ['price', '가격']]).forEach(function (o) {
      var b = btn('', o[1]); b.setAttribute('aria-pressed', ck === o[0] ? 'true' : 'false');
      b.addEventListener('click', function () { if (isAll()) S.colorAll = o[0]; else S.color = o[0]; saveS(); render(); if (st.mode === 'detail') detailRefresh(); });
      seg.appendChild(b);
    });
    h.appendChild(seg);
    var mn = btn('lg-mn', mini ? '펼치기' : '접기'); mn.setAttribute('aria-expanded', mini ? 'false' : 'true'); mn.title = mini ? '범례 설명 펼치기' : '범례 설명 접기';
    mn.addEventListener('click', function () { if ((isPhone() && busy0) || shortLand()) { LGOPEN = mini; if (!mini) S.legendMin = false; } else S.legendMin = !S.legendMin; saveS(); legend(); });
    h.appendChild(mn); lg.appendChild(h);
    var body = el('div', 'lg-body'), row = el('div', 'lg-row');
    function sw(c, t) { var s = el('span'), i = el('i'); i.style.background = c; s.appendChild(i); s.appendChild(document.createTextNode(t)); row.appendChild(s); }
    // 전체 보기: 종류 꼬리표 색(표지 위 글자와 같은 색)은 늘 보여 줌
    if (all) {
      var ty = el('div', 'lg-row lg-ty'); activeTypes().forEach(function (t) { var s = el('span'), i = el('i'); i.style.background = tCol(t); s.appendChild(i); s.appendChild(document.createTextNode(TSHORT[t])); ty.appendChild(s); });
      body.appendChild(ty);
    }
    if (ck === 'type') { /* 종류 색은 위 줄 */ }
    else if (ck === 'recent') { REC_C.forEach(function (c) { sw(c[0], c[2]); }); }
    else if (ck === 'age') { var B = S.ageB; sw(AGE_C[0][0], B[0] + '년 이하'); sw(AGE_C[1][0], (B[0] + 1) + '~' + B[1] + '년'); sw(AGE_C[2][0], (B[1] + 1) + '~' + B[2] + '년'); sw(AGE_C[3][0], (B[2] + 1) + '~' + B[3] + '년'); sw(AGE_C[4][0], B[3] + '년 초과'); sw(NOAGE[0], '연식 모름'); }
    else if (all) { sw(PRI_C[0][0], '1구간(낮음)'); sw(PRI_C[1][0], '2'); sw(PRI_C[2][0], '3'); sw(PRI_C[3][0], '4'); sw(PRI_C[4][0], '5구간(높음)'); }
    else { var P = S.priceB[st.kind] || S.priceB.apt, f = S.unitP === 'py' ? PY : 1, un = S.unitP === 'py' ? '3.3㎡당' : '㎡당';
      sw(PRI_C[0][0], '~' + fmt(P[0] * f)); sw(PRI_C[1][0], fmt(P[0] * f) + '~' + fmt(P[1] * f)); sw(PRI_C[2][0], fmt(P[1] * f) + '~' + fmt(P[2] * f)); sw(PRI_C[3][0], fmt(P[2] * f) + '~' + fmt(P[3] * f)); sw(PRI_C[4][0], fmt(P[3] * f) + '~');
      row.appendChild(el('span', null, '(' + un + ' 만 원' + (isRent(activeTypes()[0] || '') ? ', 보증금' : '') + ')')); }
    if (row.firstChild) body.appendChild(row);
    // 켠 겹쳐 보기가 많으면 설명 줄은 줄이고 한 줄씩(범례가 지도를 가리지 않게)
    var on = Object.keys(S.poi).filter(function (k) { return S.poi[k] && PIX && PIX.cats[k]; });
    var busy = [S.lay.cad || S.lay.zone, on.length, S.lay.auc, S.lay.bun, lpOn(), S.lay.ic].filter(Boolean).length >= 2;
    lg.classList.toggle('busy', busy);
    var note = !IDX ? '실거래 자료가 준비되면 표지에 이 색이 쓰입니다' : ck === 'type' ? '표지 위 꼬리표 글자가 종류를 알림(같은 지번의 여러 종류는 꼬리표를 모두 닮)' : ck === 'recent' ? '받은 자료의 마지막 계약일(' + (LASTYMD ? ymdL(LASTYMD) : '–') + ')부터 거슬러 셈' : ck === 'age' ? '건축년도 기준 경과 연수 · 구간은 설정에서 바꿈' : all ? '최근 거래 ㎡당 가격을 종류마다 그 종류의 구간(설정)으로 칠함 · 종류끼리 색을 견주지 않음' : '최근 거래 ㎡당 가격 · 구간은 설정에서 바꿈';
    if (!busy) body.appendChild(el('div', 'note', note)).style.margin = '0';
    function sub(title, cls) { var z = el('div', 'lg-sub' + (cls ? ' ' + cls : '')), r = el('div', 'lg-row'); r.appendChild(el('b', 'lg-k', title)); z.appendChild(r); body.appendChild(z); return { z: z, r: r }; }
    function swi(r, c, t, cls) { var s2 = el('span'), i2 = el('i', cls || null); if (c) i2.style.background = c; s2.appendChild(i2); s2.appendChild(document.createTextNode(t)); r.appendChild(s2); return i2; }
    // 켜진 겹쳐 보기
    if (S.lay.cad || (S.lay.zone && !vwKey())) { var zc = sub('지적편집도', 'opt'); ZONE_LG.forEach(function (x) { swi(zc.r, x[0], x[1]); }); }
    if (S.lay.zone && vwKey()) {
      var z2 = el('div', 'lg-sub opt'); z2.appendChild(el('b', null, '용도지역(브이월드)'));
      var im = el('img'); im.alt = '용도지역 범례'; im.loading = 'lazy'; im.src = vwLegendUrl('lt_c_uq111'); z2.appendChild(im); body.appendChild(z2);
    }
    if (S.lay.age && vwKey()) { var z3 = el('div', 'lg-sub opt'); z3.appendChild(el('b', null, '건물 연령(브이월드 건축물연령 지도, 크게 확대했을 때)')); body.appendChild(z3); }
    if (on.length) {
      var zp = sub('생활정보 ' + on.length + '종', 'opt');
      if (on.length <= 6) on.forEach(function (k) { var ci = catInfo(k), i4 = swi(zp.r, ci.c, ci.nm, 'ic'); i4.appendChild(svgUse(ci.ic)); });
      else GROUPS.forEach(function (g) { // 많이 켜면 무리(교통·교육·생활·의료·공공)별 아이콘 묶음
        var ks = on.filter(function (k) { return catInfo(k).g === g; }); if (!ks.length) return;
        var sp = el('span', 'lg-gi'); sp.title = g + ': ' + ks.map(function (k) { return catInfo(k).nm; }).join(', ');
        ks.forEach(function (k) { var ci = catInfo(k), i5 = el('i', 'ic'); i5.style.background = ci.c; i5.appendChild(svgUse(ci.ic)); sp.appendChild(i5); });
        sp.appendChild(document.createTextNode(g)); zp.r.appendChild(sp);
      });
    }
    // 원 안 숫자: 거래·공매·생활정보를 모양(채운 원·테두리 원)과 아이콘으로 나눔
    if (S.lay.auc || S.lay.bun || on.length) {
      var zc2 = sub(L1 <= 5 ? '하나씩 · 원은 묶음' : '원 안 숫자', 'lg-circ');
      if (IDX) swi(zc2.r, null, '거래', 'c-deal');
      if (S.lay.auc) swi(zc2.r, null, AUC.state === 'ok' ? '공매 물건' : AUC.state === 'missing' ? '공매 자료 준비 중' : '공매 불러오는 중', 'c-sat au').appendChild(svgUse('i-gavel'));
      if (S.lay.bun) swi(zc2.r, null, BUN.state === 'ok' ? '분양·임대 공고' : BUN.state === 'missing' ? '공고 자료 준비 중' : '공고 불러오는 중', 'c-sat bn').appendChild(svgUse('i-home'));
      if (on.length) swi(zc2.r, null, '생활시설', 'c-sat po').appendChild(svgUse('i-poi'));
    }
    thLegend(body, sub, swi); // 켠 주제 지도 층
    if (icOn()) {
      var zi = sub('산업단지', 'opt');
      if (IC.st === 'missing') zi.r.appendChild(el('span', null, '경계 자료를 불러오지 못함'));
      else Object.keys(IC_T).forEach(function (k) { var i3 = swi(zi.r, null, IC_T[k][0], 'icw'); i3.style.setProperty('--ic', IC_T[k][1]); });
      if (!busy) zi.z.appendChild(el('div', 'note', '국토교통부 산업단지 경계도면 · 크게 보면 경계·이름, 줄이면 점'));
    }
    // 공매(온비드): 공매물건과 정부재산을 꼬리표로 나누고, 갱신·마감 처리 안내
    if (S.lay.auc && AUC.state === 'ok') {
      var za = sub('공매', 'opt');
      [[false, '공매물건(매각·임대)', S.aucK.pub], [true, '정부재산(매각·대부 검토)', S.aucK.gov]].forEach(function (x) { if (!x[2]) return; var sp = el('span'); sp.appendChild(el('em', 'aut' + (x[0] ? ' gov' : ''), x[0] ? '정부재산' : '공매')); sp.appendChild(document.createTextNode(x[1])); za.r.appendChild(sp); });
      za.z.appendChild(el('div', 'note', '매일 06시 갱신 · 기준 ' + aucBuilt() + ' · 입찰 마감이 지난 물건은 자동으로 빠집니다'));
    }
    // 분양·임대 공고(청약홈·LH): 구분 꼬리표, 갱신·마감 처리 안내
    if (S.lay.bun && BUN.state === 'ok') {
      var zb = sub('분양·임대 공고', 'opt');
      BUN_KINDS.forEach(function (k) { if (S.bunK[k] === false) return; var sp = el('span'); sp.appendChild(el('em', 'bnt k-' + BUN_KINDS.indexOf(k), k)); zb.r.appendChild(sp); });
      zb.z.appendChild(el('div', 'note', '매일 06시 40분 갱신 · 기준 ' + bunBuilt() + ' · 접수 마감·계약 종료가 지난 공고는 자동으로 빠집니다'));
    }
    // 평균지가(토지 매매 실거래 ㎡당 중앙값): 한 색 5단계 + 거래 적음 — '공시지가 아님'은 늘 보임
    if (lpOn()) {
      var PB = S.priceB.land, f6 = S.unitP === 'py' ? PY : 1, zl = sub('평균지가 ' + (S.unitP === 'py' ? '3.3㎡' : '㎡') + '당 만 원');
      var lab = ['~' + fmt(PB[0] * f6), fmt(PB[0] * f6) + '~', fmt(PB[1] * f6) + '~', fmt(PB[2] * f6) + '~', fmt(PB[3] * f6) + '~'];
      LP_C.forEach(function (c, i) { swi(zl.r, c[0], lab[i], 'lpw'); });
      swi(zl.r, null, '거래 적음', 'lpw few');
      zl.z.appendChild(el('div', 'note', '토지 매매 실거래 ㎡당 중앙값 · ' + (LPY.y ? LPY.y + '년 계약(받은 시군구만)' : perTxt() + (st.per !== '1y' ? '(시도·요약 값은 최근 1년만)' : '')) + ' · 실거래 기준, 공시지가 아님' + (L1 <= 5 ? ' · 지도를 줄이면 보임' : '') + (LP.st === 'loading' ? ' · 요약 불러오는 중' : '')));
    }
    lg.appendChild(body);
  }
  // 카카오 지적편집도의 용도지역 색(화면에서 읽은 대표 색)
  var ZONE_LG = [['#F2EF92', '주거'], ['#F6A6AE', '상업'], ['#A1B2ED', '공업'], ['#B5DD79', '녹지'], ['#E7DBC4', '계획관리'], ['#CEEBB6', '보전관리']];

  /* ───────── 10. 왼쪽 목록 ───────── */
  var pbody = null;
  function scopeName() {
    var L = map ? map.getLevel() : 13, me = CUR.our || CUR.sgg;
    if (st.reg) {
      var nm = regName(st.reg);
      if (st.reg.length === 2 && L <= 8 && me && inScope(me) && REG.sg[me] && REG.sg[me].nm !== nm) nm += ' ' + REG.sg[me].nm;
      if (st.reg.length === 4 && L <= 5 && me && inScope(me) && REG.sg[me]) nm = REG.sg[me].nm;
      if (L <= 5 && CUR.dong && me && inScope(me)) nm += ' ' + CUR.dong;
      return nm;
    }
    if (L >= 12) return '전국';
    if (L >= 9) return CUR.sido || '전국';
    return [CUR.sggNm, L <= 5 ? CUR.dong : ''].filter(Boolean).join(' ') || '지도 화면';
  }
  function kindLabel() { var K = KBY[st.kind]; return K.nm + ' ' + (st.deal === 'sale' ? (st.kind === 'pre' ? '전매' : '매매') : st.deal === 'jeonse' ? '전세' : '월세'); }
  // 조회 지역 요약(거래 수·㎡당 중위 또는 종류 비중·공매/단지 수): 지역 자료를 다 받았으면 거름 반영, 아니면 받은 자료 전체 기간 거래 수
  var SST = { k: '', v: null };
  function scopeStats() {
    var ts = activeTypes(), key = [FV, st.reg, ts.join(), Object.keys(SITES).length].join('|');
    if (SST.k === key) return SST.v;
    var o = { n: 0, live: true, ups: [], by: {}, sites: 0, sggs: 0, sggD: 0 }, list = Object.keys(REG.sg).filter(inScope);
    if (IDX) Object.keys(IDX.sgg).forEach(function (k) { if (inScope(k) && list.indexOf(k) < 0) list.push(k); });
    o.sggs = list.length;
    var withData = list.filter(function (k) { return IDX && IDX.sgg[k] && ts.some(function (t) { return hasFile(t, k); }); });
    o.sggD = withData.length;
    o.live = withData.length > 0 && withData.every(function (k) { return ts.every(function (t) { return !hasFile(t, k) || SITES[t + '/' + k]; }); });
    withData.forEach(function (k) {
      ts.forEach(function (t) {
        if (o.live) (SITES[t + '/' + k] || []).forEach(function (s) { if (!s.n) return; o.n += s.n; o.sites++; o.by[t] = (o.by[t] || 0) + s.n; if (s.ups) for (var i = 0; i < s.ups.length; i++) o.ups.push(s.ups[i]); });
        else { var m = (IDX.sgg[k].n && IDX.sgg[k].n[t]) || 0; o.n += m; if (m) o.by[t] = (o.by[t] || 0) + m; }
      });
    });
    o.u = o.live && !isAll() ? median(o.ups) : null; o.ups = null;
    SST = { k: key, v: o }; return o;
  }
  /* ── 지역 공식 통계(부동산 경기지표 자료 data/rmarket: 한국부동산원·국토교통부, 국가통계포털) ──
     시도 값은 시도 파일, 시군구는 시군구 파일(지가·미분양)에서 찾고, 공표되지 않으면 위 단계(시 → 시도) 값을 그 이름과 함께 보여 준다. */
  var RM = { d: {}, sgg: {}, sggSt: {}, p: null };
  var L2S = { '11': '11', '26': '21', '27': '22', '28': '23', '29': '24', '30': '25', '31': '26', '36': '29', '41': '31', '42': '32', '51': '32', '43': '33', '44': '34', '45': '35', '52': '35', '46': '36', '47': '37', '48': '38', '50': '39', '12': '19' };
  var RM_ROWS = [['price', 'sale_apt', '아파트 매매가격지수', 'idx'], ['price', 'jeon_apt', '아파트 전세가격지수', 'idx'], ['land', 'chg', '지가변동률', 'rate'], ['deal', 'h_all', '주택 매매거래량', 'amt'], ['supply', 'unsold', '미분양주택', 'stock'], ['supply', 'unsold_done', '준공 후 미분양', 'stock']];
  var RM_SGG = { land: 1, supply: 1 }; // 시군구 파일은 지가·미분양만 받음(가격지수·거래량 시군구 파일은 커서 시도 값)
  function rmLoad() {
    if (RM.p) return RM.p;
    RM.p = Promise.all(['price', 'land', 'deal', 'supply'].map(function (f) { return getJSON('../data/rmarket/' + f + '.json').then(function (d) { RM.d[f] = d; }, function () { /* 없으면 그 줄만 빠짐 */ }); }))
      .then(function () { if (st.mode === 'list') listView(); });
    return RM.p;
  }
  function rmSgg(f) {
    if (RM.sggSt[f]) return; RM.sggSt[f] = 'loading';
    getJSON('../data/rmarket/' + f + '_sgg.json').then(function (d) { RM.sgg[f] = d; RM.sggSt[f] = 'ok'; if (st.mode === 'list') listView(); }, function () { RM.sggSt[f] = 'missing'; });
  }
  function rmLast(a) { for (var i = a.length - 1; i >= 0; i--) if (a[i] != null && isFinite(a[i])) return i; return -1; }
  function rmT(t0, i) { return addMonths(+t0, i); }
  // 고른 지역의 계열: [값 배열, 시작 달, 이름(어느 지역 값인지)]
  function rmPick(f, k) {
    var code = st.reg || '', sd = code ? L2S[code.slice(0, 2)] : '00', set = RM.d[f] && RM.d[f].sets[k];
    if (code.length >= 4 && RM_SGG[f]) {
      rmSgg(f);
      var G = RM.sgg[f], gs = G && G.sets[k];
      if (gs) {
        var nm = code.length === 4 ? (REG.city[code] || {}).nm : (REG.sg[code] || {}).nm, tries = [nm];
        var m = /^(\S+시) \S+구$/.exec(nm || ''); if (m) tries.push(m[1]);
        for (var i = 0; i < tries.length; i++) { var a = tries[i] && gs.r[sd + '_' + tries[i]]; if (a && rmLast(a) >= 0) return { v: a, t0: gs.t0, where: tries[i], set: set || gs }; }
      }
    }
    if (!set) return null;
    var b = set.r[sd]; if (b && rmLast(b) >= 0) return { v: b, t0: set.t0, where: sd === '00' ? '전국' : regName(code.slice(0, 2)), set: set };
    return null;
  }
  function spark(v, i1, n, cls) {
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), xs = [], i0 = Math.max(0, i1 - n + 1);
    for (var i = i0; i <= i1; i++) if (v[i] != null) xs.push([i - i0, v[i]]);
    svg.setAttribute('viewBox', '0 0 64 20'); svg.setAttribute('class', 'spk' + (cls ? ' ' + cls : '')); svg.setAttribute('aria-hidden', 'true');
    if (xs.length < 2) return svg;
    var lo = Math.min.apply(null, xs.map(function (x) { return x[1]; })), hi = Math.max.apply(null, xs.map(function (x) { return x[1]; })), w = i1 - i0 || 1;
    var pts = xs.map(function (x) { return (x[0] / w * 62 + 1).toFixed(1) + ',' + (hi === lo ? 10 : 18 - (x[1] - lo) / (hi - lo) * 16).toFixed(1); });
    var pl = document.createElementNS(ns, 'polyline'); pl.setAttribute('points', pts.join(' ')); svg.appendChild(pl);
    var dt = document.createElementNS(ns, 'circle'), q = pts[pts.length - 1].split(','); dt.setAttribute('cx', q[0]); dt.setAttribute('cy', q[1]); dt.setAttribute('r', 1.9); svg.appendChild(dt);
    return svg;
  }
  function sgn(x, d) { return (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x), d); }
  function rmCard(body) {
    rmLoad();
    var card = el('section', 'rmc'), h = el('div', 'rmc-h');
    h.appendChild(el('b', null, '공식 통계 · ' + (st.reg ? regName(st.reg) : '전국'))); h.appendChild(el('span', null, '한국부동산원·국토교통부'));
    card.appendChild(h);
    if (!Object.keys(RM.d).length) { card.appendChild(el('div', 'sk')); body.appendChild(card); return; }
    var srcs = {}, rows = el('div', 'rmc-r');
    RM_ROWS.forEach(function (R) {
      var x = rmPick(R[0], R[1]); if (!x) return;
      var v = x.v, i = rmLast(v), t = rmT(x.t0, i), val, chg, when = ymL(t), sub = '';
      if (R[3] === 'idx') { var p12 = v[i - 12]; val = fmt(v[i], 1); chg = p12 ? sgn((v[i] / p12 - 1) * 100, 1) + '%' : '–'; sub = '1년 전보다'; }
      else if (R[3] === 'rate') { var s12 = 0, ok = 0; for (var j = i - 11; j <= i; j++) if (v[j] != null) { s12 += v[j]; ok++; } val = ok === 12 ? sgn(s12, 2) + '%' : '–'; chg = sgn(v[i], 3) + '%'; sub = '최근 한 달'; when = ymL(rmT(x.t0, i - 11)) + '~' + ymL(t) + ' 누적'; }
      else if (R[3] === 'amt') { var a12 = v[i - 12]; val = fmt(v[i]) + (x.set.u || '건'); chg = a12 ? sgn((v[i] / a12 - 1) * 100, 1) + '%' : '–'; sub = '1년 전 같은 달보다'; }
      else { var b12 = v[i - 12]; val = fmt(v[i]) + '호'; chg = b12 != null ? sgn(v[i] - b12, 0) + '호' : '–'; sub = '1년 전보다'; }
      var r = el('div', 'rmr');
      var nm = el('div', 'rmr-n'); nm.appendChild(el('b', null, R[2])); nm.appendChild(el('small', null, when + (x.where !== (st.reg ? regName(st.reg) : '전국') ? ' · ' + x.where + ' 값' : ''))); r.appendChild(nm);
      r.appendChild(spark(v, i, R[3] === 'rate' ? 24 : 36, R[3]));
      var vv = el('div', 'rmr-v'); vv.appendChild(el('b', null, val)); vv.appendChild(el('small', null, sub + ' ' + chg)); r.appendChild(vv);
      r.title = R[2] + ' · ' + x.where + ' · ' + ymL(t) + (x.set.u && R[3] === 'idx' ? ' · 지수 기준 ' + x.set.u : '');
      rows.appendChild(r);
      var sc = x.set.src || {}; srcs[(sc.org || '') + ' 「' + (sc.stat || x.set.nm) + '」'] = 1;
    });
    card.appendChild(rows);
    var ft = el('div', 'rmc-f'), a = el('a', 'lnk', '부동산 경기지표에서 자세히 →'); a.href = '../#rmarket'; ft.appendChild(a);
    if (st.reg && st.reg.length === 5) { var iv = el('a', 'lnk', '이 지역 재테크 점검 →'); iv.href = '../#realty/invest/s=' + st.reg; ft.appendChild(iv); } // 7개 관점 점검판(assets/invest.js)
    card.appendChild(ft);
    card.appendChild(el('p', 'src', '자료: ' + Object.keys(srcs).join(', ') + '(국가통계포털) · 작은 선은 최근 3년(지가변동률은 2년) 흐름'));
    body.appendChild(card);
  }
  var FOLD = {};
  function fold(body, title) { var d = el('details', 'fold'), sm = el('summary', null, title); d.appendChild(sm); d.open = !!FOLD[title.split(' · ')[0]]; d.addEventListener('toggle', function () { FOLD[title.split(' · ')[0]] = d.open; }); body.appendChild(d); return d; }
  function regionKpis(body) {
    var kp = el('div', 'kpis lk'), x = IDX ? scopeStats() : null, au = aucCount(st.reg || ''), bnc = bunCount(st.reg || '');
    if (x) {
      kpi(kp, '거래', fmt(x.n) + '건', x.live ? perTxt() + ' · 해제 제외' : '받은 자료 전체 기간');
      if (isAll()) {
        var tops = Object.keys(x.by).sort(function (a, b) { return x.by[b] - x.by[a]; });
        var k1 = kpi(kp, '거래 많은 종류', tops[0] ? TSHORT[tops[0]] + ' ' + fmt(x.by[tops[0]] / x.n * 100, 0) + '%' : '–', tops[1] ? TSHORT[tops[1]] + ' ' + fmt(x.by[tops[1]] / x.n * 100, 0) + '%' + (tops[2] ? ' · ' + TSHORT[tops[2]] + ' ' + fmt(x.by[tops[2]] / x.n * 100, 0) + '%' : '') : '');
        if (x.n) { var mb = mixBar(x.by, 'lkmix'); k1.appendChild(mb); }
      } else {
        var rentU = isRent(activeTypes()[0] || '');
        kpi(kp, '㎡당 중위' + (rentU ? '(보증금)' : ''), x.u != null ? fmt(x.u, x.u < 100 ? 1 : 0) + '만 원' : '–', x.u != null ? (S.p33 ? '3.3㎡당 ' + fmt(x.u * PY, 0) + '만 원' : perTxt()) : x.live ? '거래 없음' : '시군구를 조회하면 계산');
      }
    } else kpi(kp, '실거래', '준비 중', '국토교통부 자료 정리 중');
    if (au != null) kpi(kp, '공매 물건', fmt(au) + '건', '온비드' + (AUC.asof ? ' · ' + ymdTxt(String(AUC.asof).replace(/-/g, '')) + ' 기준' : ''));
    if (bnc != null) kpi(kp, '분양·임대 공고', fmt(bnc) + '건', '청약홈·LH · ' + bunBuilt().slice(0, 10) + ' 기준');
    if (au != null || bnc != null) { /* 공매·공고 수를 보이면 아래 두 칸은 생략 */ }
    else if (x && x.live && st.reg.length >= 4) kpi(kp, '거래 있는 곳', fmt(x.sites) + '곳', '단지·건물·필지 묶음');
    else if (x) kpi(kp, '자료 있는 시군구', fmt(x.sggD) + '곳', (st.reg ? regName(st.reg) + ' ' : '전국 ') + fmt(x.sggs) + '곳 가운데');
    kp.classList.toggle('k4', kp.children.length === 4); // 네 칸이면 두 줄 두 칸씩
    if (kp.children.length >= 2 || x) body.appendChild(kp); // 보여 줄 숫자가 없으면 띠를 그리지 않음
    // 평균지가(토지 실거래) 한 줄: 조회 지역 값이 있으면
    var lv = st.reg.length === 5 ? lpSgg(st.reg) : st.reg.length === 2 ? lpSido(st.reg) : null;
    if (lv && lv.n >= 5 && lv.med != null) { var ll = el('p', 'llp'); ll.appendChild(el('b', null, '토지 실거래 ㎡당 중앙값 ' + fmtU(lv.med) + '만 원')); ll.appendChild(document.createTextNode((lv.avg != null ? ' · 평균 ' + fmtU(lv.avg) + '만 원' : '') + ' · ' + fmt(lv.n) + '건 · ' + lpPer(lv.win) + ' · 공시지가 아님')); body.appendChild(ll); }
    // 시도·시군구 단계(또는 실거래 준비 중)에서는 펼쳐 두고, 더 확대해 단지 목록을 볼 때는 접어 둠
    var full = MODE === 'sido' || MODE === 'sgg' || MODE === 'none' || MODE === '';
    rmCard(full ? body : fold(body, '공식 통계 · 지역 요약'));
    // 켜 둔 생활정보: 지역 안 시설 수(생활정보 목록의 시군구별 수 합)
    var on = PIXS === 'ok' ? Object.keys(S.poi).filter(function (k) { return S.poi[k] && PIX.cats[k]; }) : [];
    if (on.length) {
      var sg = Object.keys(PIX.sgg).filter(inScope), box = el('div', 'lpoi'); box.appendChild(el('b', null, '생활정보 · ' + (st.reg ? regName(st.reg) : '전국') + ' 시설 수'));
      var row = el('div', 'lpoi-r');
      on.sort(function (a, b) { return GROUPS.indexOf(catInfo(a).g) - GROUPS.indexOf(catInfo(b).g); }).forEach(function (k) {
        var n = 0; sg.forEach(function (g) { n += +(PIX.sgg[g][k] || 0); });
        var ci = catInfo(k), sp = el('span'), ic = el('i', 'ic'); ic.style.background = ci.c; ic.appendChild(svgUse(ci.ic)); sp.appendChild(ic); sp.appendChild(document.createTextNode(ci.nm + ' ')); sp.appendChild(el('b', null, fmt(n))); row.appendChild(sp);
      });
      box.appendChild(row); body.appendChild(box);
    }
    if (bunOn()) bunListBox(full ? body : fold(body, '분양·임대 공고 · ' + (st.reg ? regName(st.reg) : '전국') + ' ' + fmt(bunCount(st.reg || '') || 0) + '건'));
    if (aucOn()) aucListBox(full ? body : fold(body, '공매 물건 · ' + (st.reg ? regName(st.reg) : '전국') + ' ' + fmt(aucCount(st.reg || '') || 0) + '건'));
  }
  function listView() {
    st.mode = 'list';
    pbody = $('#pbody'); var keep = pbody.scrollTop; clear(pbody);
    var head = el('div', 'ls-head'); pbody.appendChild(head);
    head.appendChild(el('p', 'ls-k', (st.reg.length > 2 ? regName(st.reg.slice(0, 2)) + ' · ' : '') + kindLabel() + ' · ' + perTxt()));
    var h2 = el('h2', null, scopeName()); head.appendChild(h2);
    var sub = el('p', 'ls-sub'); head.appendChild(sub);
    var body = el('div', 'ls-body'); pbody.appendChild(body);
    if (IDX_STATE === 'loading') { sub.textContent = '자료 목록을 불러오는 중입니다'; for (var i = 0; i < 5; i++) body.appendChild(el('div', 'sk')); return; }
    regionKpis(body);
    if (IDX_STATE === 'missing') { sub.textContent = '실거래 자료 준비 중'; body.appendChild(pendingCard(true)); return; }
    if (MODE === 'sido' || MODE === 'sgg') { rankView(head, sub, body); return; }
    var sites = VIEW_SITES.length ? VIEW_SITES.slice() : [];
    if (MODE === 'dong') sites = dongViewSites();
    sites = sites.filter(function (s) { return (s.n > 0 || (S.cx && s.nx)) && inScope(s.sgg); });
    var nDeals = 0; sites.forEach(function (s) { nDeals += s.n; });
    sub.textContent = '지도 화면 안 ' + fmt(sites.length) + '곳 · 거래 ' + fmt(nDeals) + '건' + (st.reg ? ' · ' + regName(st.reg) + ' 안' : '');
    var tools = el('div', 'ls-tools'), seg = el('div', 'seg');
    [['recent', '최근 거래'], ['price', '가격'], ['n', '거래 수']].forEach(function (o) {
      var b = btn('', o[1]); b.setAttribute('aria-pressed', st.sort === o[0] ? 'true' : 'false');
      b.addEventListener('click', function () { st.sort = o[0]; st.more = 60; listView(); }); seg.appendChild(b);
    });
    tools.appendChild(seg);
    if (window.GBShare) { var sh = GBShare.button('ghost'); sh.classList.add('ghost'); tools.appendChild(sh); }
    head.appendChild(tools);
    var loadingAny = Object.keys(loadingN).length;
    if (!sites.length) {
      var em = el('div', 'ls-empty');
      if (loadingAny) { em.appendChild(el('b', null, '자료를 불러오는 중입니다')); em.appendChild(document.createTextNode('잠시 뒤 지도와 목록에 단지·필지가 나타납니다.')); }
      else if (!nearSgg(3).some(function (g) { return activeTypes().some(function (t) { return hasFile(t, g); }); })) { em.appendChild(el('b', null, '이 지역은 아직 받은 자료가 없습니다')); em.appendChild(document.createTextNode('실거래 자료는 전국 시군구를 차례로 받고 있습니다. 다른 지역으로 옮기거나 지도를 줄여 시군구 원을 눌러 보세요.')); }
      else if (gStat.want > 0) { em.appendChild(el('b', null, '위치를 찾는 중입니다')); em.appendChild(document.createTextNode('카카오 지도에서 단지·필지 위치를 찾아 차례로 놓습니다.')); }
      else { em.appendChild(el('b', null, '조건에 맞는 거래가 없습니다')); em.appendChild(document.createTextNode('기간을 늘리거나 면적·가격 조건을 풀어 보세요.')); }
      body.appendChild(em); return;
    }
    readBox(body, sites);
    var C0 = function (s) { return s.last ? s.last[s.C.ymd] : 0; };
    if (st.sort === 'recent') sites.sort(function (a, b) { return C0(b) - C0(a) || b.n - a.n; });
    else if (st.sort === 'price') sites.sort(function (a, b) { return (b.last ? priceOf(b, b.last) : -1) - (a.last ? priceOf(a, a.last) : -1); });
    else sites.sort(function (a, b) { return b.n - a.n || C0(b) - C0(a); });
    var ul = el('ul', 'ls');
    sites.slice(0, st.more).forEach(function (s) { ul.appendChild(siteRow(s)); });
    body.appendChild(ul);
    var lf = el('div', 'tblfoot'); lf.appendChild(csvBtn('목록 CSV', function () { return scopeName() + '_' + kindLabel() + '_' + perTxt() + '_단지목록'; }, function () { return ['유형', '시군구', '법정동', '지번', '단지·건물명', '건축년도', '거래 수(해제 제외)', '해제 거래 수', '최근 계약일', '최근 면적(㎡)', '최근 가격·보증금(만 원)', '최근 월세(만 원)', '최근 1년 ㎡당 중위(만 원)']; }, function () { return sites.map(function (s) { var r = s.last; return [tName(s.t), sggFull(s.sgg), s.dong, s.jibun, s.name, s.byear || '', s.n, s.nx, r ? r[s.C.ymd] : '', r ? areaOf(s, r) : '', r ? priceOf(s, r) : '', r && isRent(s.t) ? r[s.C.rent] : '', s.u1 != null ? rnd(s.u1, 1) : '']; }); })); lf.appendChild(el('p', 'note', '지도 화면 안 ' + fmt(sites.length) + '곳 · 기간·면적·가격 거름 반영')); 
    if (sites.length > st.more) { var mb = btn('btn ls-more', '더 보기(' + fmt(Math.min(60, sites.length - st.more)) + '곳 더 · 모두 ' + fmt(sites.length) + '곳)'); mb.addEventListener('click', function () { st.more += 60; listView(); }); body.appendChild(mb); }
    body.appendChild(lf);
    body.appendChild(el('p', 'src', srcLine() + ' · 계약일 기준, 해제 거래는 가격 계산에서 뺌 · 위치는 카카오 지도 주소 검색(저장하지 않음)'));
    pbody.scrollTop = keep;
  }
  function srcLine() {
    var ts = activeTypes();
    if (ts.length > 2) return '자료: 국토교통부 실거래가 공개 자료 ' + ts.length + '종(' + ts.map(function (t) { return tName(t); }).join('·') + ', 공공데이터포털)';
    return '자료: ' + ts.map(function (t) { return (IDX.types[t] && IDX.types[t].ds) || '국토교통부 「' + tName(t) + ' 실거래가 자료」'; }).join(', ') + '(공공데이터포털)';
  }
  function dongViewSites() {
    var b = map.getBounds(), out = [];
    loadedSites(nearSgg(4)).forEach(function (s) { var p = sitePos(s) || dongPos(s); if (p && inB(b, p, 0)) out.push(s); });
    return out;
  }
  function siteRow(s) {
    var li = el('li'), b = btn(''), r = s.last || (S.cx ? s.lastx : null), col = colorOf(s, r);
    b.setAttribute('data-key', s.key);
    if (st.sel && st.sel.site === s) b.classList.add('on');
    var dot = el('i', 'dot'); dot.style.setProperty('--c', col[0]); b.appendChild(dot);
    var nm = el('span', 'nm'), age = siteAge(s);
    if (isAll()) nm.appendChild(tyTag(s.t, 'in'));
    nm.appendChild(document.createTextNode(siteTitle(s)));
    if (age != null && !s.masked) { var ag = el('span', 'age', age + '년'); ag.style.setProperty('--ac', ageColor(age)[0]); ag.style.color = ageColor(age)[1]; nm.appendChild(ag); }
    b.appendChild(nm);
    b.appendChild(el('span', 'pr', r ? markerValLong(s, r) : '–'));
    b.appendChild(el('span', 'ad', (s.name ? s.dong.split(' ').pop() + ' ' + (s.jibun || '') : TSHORT[s.t]) + (s.byear ? ' · ' + s.byear + '년' : '') + ' · ' + fmt(s.n) + '건' + (s.nx && S.cx ? ' (해제 ' + s.nx + ')' : '')));
    b.appendChild(el('span', 'pm', r ? areaTxt(areaOf(s, r), s.t) + ' · ' + ymdS(r[s.C.ymd]) : ''));
    b.addEventListener('click', function () { openSite(s, true); });
    b.addEventListener('mouseenter', function () { var o = OV['st|' + s.key]; if (o && o.node) o.node.classList.add('hov'); });
    b.addEventListener('mouseleave', function () { var o = OV['st|' + s.key]; if (o && o.node) o.node.classList.remove('hov'); });
    li.appendChild(b); return li;
  }
  function markerValLong(s, r) {
    if (isRent(s.t)) { var w = +r[s.C.rent] || 0; return w > 0 ? manS(r[s.C.deposit]) + '/' + fmt(w) : '전세 ' + manS(r[s.C.deposit]); }
    if (S.unitP === 'm2') { var u = unitPrice(s, r); return u ? '㎡ ' + fmt(u, u < 100 ? 1 : 0) + '만' : manS(r[s.C.price]); }
    if (S.unitP === 'py') { var u2 = unitPrice(s, r); return u2 ? '평 ' + manS(u2 * PY) : manS(r[s.C.price]); }
    return manS(r[s.C.price]);
  }
  // 시도·시군구 단계: 거래 많은 순. 조회 지역이 있으면 그 지역 안(시도 → 시군구, 시군구 → 법정동)
  function rankView(head, sub, body) {
    var ts = activeTypes(), rows = [], lvl = !st.reg ? (MODE === 'sido' ? 'sido' : 'view') : st.reg.length === 5 ? 'dong' : 'sgg', unitNm = '시군구';
    if (lvl === 'sido') {
      var agg = {}, by = {}; Object.keys(IDX.sgg).forEach(function (k) { var g = IDX.sgg[k], n = 0, s2 = k.slice(0, 2); ts.forEach(function (t) { var v = (g.n && g.n[t]) || 0; n += v; if (v) { by[s2] = by[s2] || {}; by[s2][t] = (by[s2][t] || 0) + v; } }); if (n) agg[s2] = (agg[s2] || 0) + n; });
      rows = Object.keys(agg).map(function (k) { return { k: k, nm: sidoName(k), n: agg[k], by: by[k] || {}, live: false, go: function () { setScope(k); } }; });
      sub.textContent = '시도별 받은 거래 수(전체 기간) · 누르면 그 시도로 조회'; unitNm = '시도';
    } else if (lvl === 'view') {
      var b = map.getBounds();
      Object.keys(IDX.sgg).forEach(function (k) { var p = sggPos(k); if (!p || !inB(b, p, 0)) return; var a = sggAgg(k); if (a.n) rows.push({ k: k, nm: sggFull(k), n: a.n, u: a.u, by: a.by, live: a.live, go: function () { setScope(k); } }); });
      sub.textContent = '지도 화면 안 시군구 ' + rows.length + '곳 · 받은 시군구는 ' + perTxt() + ', 나머지는 전체 기간 거래 수';
    } else if (lvl === 'sgg') {
      scopeKids().forEach(function (k) { var a = sggAgg(k); if (a.n) rows.push({ k: k, nm: sggName(k) || sggFull(k), n: a.n, u: a.u, by: a.by, live: a.live, go: function () { setScope(k); } }); });
      var nAll = Object.keys(REG.sg).filter(inScope).length;
      sub.textContent = regName(st.reg) + ' 시군구 ' + fmt(nAll) + '곳 가운데 자료 있는 ' + fmt(rows.length) + '곳 · 누르면 그 시군구로 조회';
    } else { // 시군구 하나: 법정동별
      unitNm = '법정동';
      var loaded = ts.every(function (t) { return !hasFile(t, st.reg) || SITES[t + '/' + st.reg]; });
      if (!loaded) { sub.textContent = regName(st.reg) + ' 자료를 불러오는 중입니다'; for (var q = 0; q < 4; q++) body.appendChild(el('div', 'sk')); return; }
      dongGroups([st.reg]).forEach(function (g) { var s0 = g.s0; rows.push({ k: g.k, nm: s0.dong, n: g.n, u: g.u, by: g.by, live: true, go: function () { var p = GEO[dongAddr(s0)]; fitLock = Date.now() + 1500; if (p) { map.setLevel(5); map.setCenter(LL(p)); } else { map.setLevel(6); } } }); });
      sub.textContent = regName(st.reg) + ' 법정동 ' + fmt(rows.length) + '곳 · ' + perTxt() + ' 거래 · 누르면 그 동으로';
    }
    rows.sort(function (a, b2) { return b2.n - a.n; });
    var mx = rows.length ? rows[0].n : 1, ol = el('ol', 'rank');
    rows.forEach(function (r, i) {
      var li = el('li'), b2 = btn('');
      b2.appendChild(el('span', 'n0', String(i + 1))); b2.appendChild(el('span', null, r.nm));
      b2.appendChild(el('em', null, fmt(r.n) + '건' + (r.u && !isAll() ? ' · ' + uLabel(r.u) : '') + (r.live === false && lvl !== 'sido' ? ' · 전체 기간' : '')));
      var bar = el('div', 'bar'), ib = el('i'); ib.style.width = (r.n / mx * 100).toFixed(1) + '%';
      if (isAll() && r.by) { ib.style.background = 'none'; ib.style.display = 'flex'; ib.appendChild(mixBar(r.by, 'fill')); b2.title = mixTitle(r.by); }
      bar.appendChild(ib); b2.appendChild(bar);
      b2.addEventListener('click', r.go); li.appendChild(b2); ol.appendChild(li);
    });
    if (!rows.length) { var em = el('div', 'ls-empty'); em.appendChild(el('b', null, st.reg ? regName(st.reg) + '에는 아직 받은 실거래 자료가 없습니다' : '지도 화면 안에 받은 자료가 있는 지역이 없습니다')); em.appendChild(document.createTextNode(st.reg ? '실거래 자료는 전국 시군구를 차례로 받고 있습니다. 공매·생활정보는 지금도 볼 수 있습니다.' : '지도를 옮기거나 줄여 보세요.')); body.appendChild(em); }
    if (rows.length) body.appendChild(el('p', 'rk-h', unitNm + '별 거래 수' + (isAll() ? ' · 막대 색은 종류 비중' : '')));
    body.appendChild(ol);
    if (rows.length) {
      var ft = el('div', 'tblfoot'); ft.appendChild(csvBtn('목록 CSV', function () { return (st.reg ? regName(st.reg) : '전국') + '_' + kindLabel() + '_' + unitNm + '별_거래수'; }, function () { return [unitNm, '거래 수', '기준'].concat(isAll() ? ts.map(function (t) { return tName(t); }) : ['㎡당 중위(만 원)']); },
        function () { return rows.map(function (r) { return [r.nm, r.n, r.live ? perTxt() + '(해제 제외)' : '받은 자료 전체 기간'].concat(isAll() ? ts.map(function (t) { return (r.by && r.by[t]) || 0; }) : [r.u != null ? rnd(r.u, 1) : '']); }); }));
      body.appendChild(ft);
    }
    body.appendChild(el('p', 'src', srcLine() + ' · ' + (IDX.note || '계약일 기준')));
  }
  // 지도 읽기(사실만): 거래 수, ㎡당 중위가, 최고·최저, 1년 전 대비
  function readBox(body, sites) {
    var pe = perRange()[1], pe8 = pe * 100 + 31, n = 0, ups = [], hi = null, lo = null, y1 = addMonths(pe, -11) * 100 + 1, y0 = addMonths(pe, -23) * 100 + 1, a1 = [], a0 = []; // 1년 전 비교는 고른 기간의 끝 달 기준
    var all = isAll(), byN = {}, byU = {}, c1 = 0, c0 = 0;
    sites.forEach(function (s) {
      for (var i = 0; i < s.d.length; i++) {
        var r = s.d[i]; if (r[s.C.cancel]) continue;
        var inP = passRow(s, r), inA = r[s.C.ymd] <= pe8 && passRow(s, r, true);
        if (inP) { n++; byN[s.t] = (byN[s.t] || 0) + 1; var u = unitPrice(s, r); if (u) { ups.push(u); (byU[s.t] = byU[s.t] || []).push(u); } var p = priceOf(s, r); if (p != null) { if (!hi || p > hi[1]) hi = [s, p, r]; if (!lo || p < lo[1]) lo = [s, p, r]; } }
        if (inA) { if (r[s.C.ymd] >= y1) c1++; else if (r[s.C.ymd] >= y0) c0++; var u2 = unitPrice(s, r); if (u2) { if (r[s.C.ymd] >= y1) a1.push(u2); else if (r[s.C.ymd] >= y0) a0.push(u2); } }
      }
    });
    var lines = [], what = kindLabel();
    var rentNote = st.deal === 'wolse' ? '(보증금 기준)' : '';
    lines.push('지도 화면 안 ' + what + ' 거래는 **' + fmt(n) + '건**(' + perTxt() + ', 해제 거래 제외)이고, 거래가 있는 ' + (all ? '단지·건물·필지 묶음' : st.kind === 'land' ? '필지 묶음' : '단지·건물') + '은 ' + fmt(sites.length) + '곳');
    if (all) { // 종류마다 따로(종류가 다른 ㎡당 가격은 섞지 않음)
      var tk = Object.keys(byN).sort(function (a, b) { return byN[b] - byN[a]; });
      if (tk.length) lines.push('종류별 거래는 ' + tk.slice(0, 4).map(function (t) { return TSHORT[t] + ' ' + fmt(byN[t]) + '건(' + fmt(byN[t] / n * 100, 0) + '%)'; }).join(', ') + (tk.length > 4 ? ', 그 밖 ' + fmt(tk.slice(4).reduce(function (a, t) { return a + byN[t]; }, 0)) + '건' : ''));
      var tu = tk.filter(function (t) { return byU[t] && byU[t].length >= 3; }).slice(0, 3);
      if (tu.length) lines.push('㎡당 중위 가격' + rentNote + '은 ' + tu.map(function (t) { var mm = median(byU[t]); return TSHORT[t] + ' ' + fmt(mm, mm < 100 ? 1 : 0) + '만 원'; }).join(', ') + '(종류마다 따로 셈, 3건 이상인 종류)');
    } else {
      var m = median(ups);
      if (m != null) lines.push('㎡당 중위 가격' + rentNote + '은 **' + fmt(m, m < 100 ? 1 : 0) + '만 원**' + (S.p33 ? '(3.3㎡당 ' + fmt(m * PY, 0) + '만 원)' : ''));
    }
    // 지번 일부 공개(예: 3**)의 별표 두 개가 '굵은 글씨' 표시로 읽히지 않게 별표 사이에 폭 없는 빈칸
    var nmOf = function (x) { var s0 = x[0]; return ((all && s0.name ? TSHORT[s0.t] + ' ' : '') + siteTitle(s0)).replace(/\*/g, '*\u200b'); };
    if (hi && lo && n > 1) lines.push('가장 높은 거래는 ' + nmOf(hi) + ' ' + areaTxt(areaOf(hi[0], hi[2]), hi[0].t) + ' ' + man(hi[1]) + '(' + ymdL(hi[2][hi[0].C.ymd]) + '), 가장 낮은 거래는 ' + nmOf(lo) + ' ' + areaTxt(areaOf(lo[0], lo[2]), lo[0].t) + ' ' + man(lo[1]) + '(' + ymdL(lo[2][lo[0].C.ymd]) + ')');
    var m1 = median(a1), m0 = median(a0), noPrev = y0 < firstYm() * 100 + 1;
    if (noPrev) lines.push('지도에는 ' + ymD(firstYm()) + '부터의 거래만 담겨 있어 1년 전과는 견주지 않음(전체 기간 비교는 ‘실거래 분석’ 화면)');
    else if (all) {
      if (c1 >= 10 && c0 >= 10) { var pcn = (c1 / c0 - 1) * 100; lines.push('최근 12개월(' + ymL(addMonths(pe, -11)) + '~' + ymL(pe) + ') 거래 ' + fmt(c1) + '건은 그 앞 12개월(' + fmt(c0) + '건)' + (rnd(pcn, 1) === 0 ? '과 같은 수준' : '보다 ' + fmt(Math.abs(pcn), 1) + '% ' + (pcn > 0 ? '많음' : '적음')) + '(거래 수 비교, 면적·가격 거름 반영)'); }
      else if (c1 || c0) lines.push('1년 전과 견주기에는 거래가 적음(최근 12개월 ' + fmt(c1) + '건, 그 앞 12개월 ' + fmt(c0) + '건, 각 10건 이상일 때 비교)');
    } else if (a1.length >= 10 && a0.length >= 10 && m0) {
      var pc = (m1 / m0 - 1) * 100;
      lines.push('최근 12개월(' + ymL(addMonths(pe, -11)) + '~' + ymL(pe) + ') ㎡당 중위 가격 ' + fmt(m1, m1 < 100 ? 1 : 0) + '만 원은 그 앞 12개월(' + fmt(m0, m0 < 100 ? 1 : 0) + '만 원)' + (rnd(pc, 1) === 0 ? '과 같은 수준' : '보다 ' + fmt(Math.abs(pc), 1) + '% ' + (pc > 0 ? '높음' : '낮음')) + '(거래 ' + fmt(a1.length) + '건과 ' + fmt(a0.length) + '건 비교)');
    } else if (a1.length || a0.length) lines.push('1년 전과 견주기에는 거래가 적음(최근 12개월 ' + fmt(a1.length) + '건, 그 앞 12개월 ' + fmt(a0.length) + '건, 각 10건 이상일 때 비교)');
    var card = el('div'); body.appendChild(card);
    if (window.GBR) GBR.box(card, lines, { title: '지도 읽기', into: card });
  }
  function pendingCard(inPanel) {
    var c = el('div', 'prep'), ic = el('div', 'ic'); ic.appendChild(svgUse('i-bldg')); c.appendChild(ic);
    c.appendChild(el('b', null, '실거래 자료를 준비하고 있습니다'));
    c.appendChild(el('p', null, '국토교통부 실거래가 자료 12종(아파트·연립다세대·단독/다가구·오피스텔 매매와 전월세, 분양권, 토지, 상업업무용, 공장·창고)을 전국 시군구별로 받아 정리하는 중입니다. 자료가 준비되면 지도에 단지·필지별 가격과 거래 이력이 나타납니다.'));
    var ul = el('ul'); ['지적편집도·위성·로드뷰와 거리·면적 재기는 지금도 쓸 수 있습니다.', '지도에서 필지를 누르면 주소와 주변 생활시설을 볼 수 있습니다.', '부동산 실거래 분석 화면에서 지역별 통계를 먼저 볼 수 있습니다.'].forEach(function (x) { ul.appendChild(el('li', null, x)); });
    c.appendChild(ul);
    if (inPanel) { var a = el('a', 'btn', '부동산 실거래 분석 화면'); a.href = '../#realty/apt'; var ac = el('div', 'acts'); ac.appendChild(a); c.appendChild(ac); }
    return c;
  }

  /* ───────── 11. 상세(단지·필지) ───────── */
  function pad4(n) { n = String(+n || 0); while (n.length < 4) n = '0' + n; return n; }
  function parseJibun(j) {
    j = String(j || '').replace(/\s+/g, '');
    if (!j || /\*/.test(j)) return null;
    var m = j.match(/^(산)?(\d+)(?:-(\d+))?$/); if (!m) return null;
    return { san: !!m[1], bon: +m[2], bu: +(m[3] || 0) };
  }
  function jbTxt(j) { return j ? (j.san ? '산' : '') + j.bon + (j.bu ? '-' + j.bu : '') : ''; }
  function pnuOf(bjd, j) { return bjd && bjd.length === 10 && j ? bjd + (j.san ? '2' : '1') + pad4(j.bon) + pad4(j.bu) : null; }
  function placeOfSite(s) {
    var j = parseJibun(s.jibun), g = sggInfo(s.sgg) || {};
    return { kind: 'site', site: s, t: s.t, sgg: s.sgg, bjd: s.bjd, jb: j, pnu: pnuOf(s.bjd, j), name: siteTitle(s),
      addr: [g.sido, sggName(s.sgg), s.dong, s.jibun].filter(Boolean).join(' '), road: s.road || '', pos: sitePos(s) };
  }
  var selMk = null, parcelPoly = [];
  function clearSel() {
    if (selMk) { selMk.setMap(null); selMk = null; }
    parcelPoly.forEach(function (p) { p.setMap(null); }); parcelPoly = [];
  }
  function openSite(s, pan) {
    clearSel();
    var P = placeOfSite(s);
    P.multi = isAll() && !s.masked && !!s.nj; // 전체 보기: 같은 지번의 모든 종류 거래 이력을 종류별로
    st.sel = P; st.mode = 'detail'; st.band = null; if (['deals', 'price', 'parcel', 'near', 'auc'].indexOf(st.tab) < 0) st.tab = 'deals';
    if (P.pos && P.pos.ap) st.tab = st.tab === 'parcel' ? 'deals' : st.tab;
    if (pan && P.pos) { if (map.getLevel() > 4) map.setLevel(4); map.panTo(LL(P.pos)); }
    document.title = P.name + ' 실거래 · 부동산 지도 · 박종혁의 지역산업·공간정보 스마트 분석';
    detail(); render(); hashSync(); sheet('half');
    if (vwKey() && P.pnu) outline(P);
  }
  function openParcel(P) {
    clearSel();
    st.sel = P; st.mode = 'detail'; st.band = null; if (['deals', 'price', 'parcel', 'near', 'auc'].indexOf(st.tab) < 0) st.tab = 'deals';
    var pin = el('div', 'pin'); pin.appendChild(svgUse('i-pinx'));
    selMk = new kakao.maps.CustomOverlay({ position: LL(P.pos), content: pin, yAnchor: 1, zIndex: 3000 }); selMk.setMap(map);
    document.title = (P.name || P.addr) + ' 필지 · 부동산 지도 · 박종혁의 지역산업·공간정보 스마트 분석';
    if (pendScope) { pendScope = false; if (P.sgg && regOk(P.sgg)) setScope(P.sgg, 'follow'); } // 필지 주소(#p/)로 들어오면 그 시군구로 조회
    detail(); render(); hashSync(); sheet('half');
    if (vwKey()) outline(P);
  }
  function closeDetail() {
    clearSel(); st.sel = null; st.mode = 'list'; document.title = '부동산 지도 · 박종혁의 지역산업·공간정보 스마트 분석';
    render(); hashSync();
  }
  function detailRefresh() { if (st.mode === 'detail' && st.sel) detail(true); }
  var detSeq = 0;
  function detail(keepScroll) {
    var P = st.sel; if (!P) return;
    var my = ++detSeq; pbody = $('#pbody'); var y0 = pbody.scrollTop; clear(pbody);
    var top = el('div', 'dt-top'), back = btn('dt-back', '목록', 'i-back');
    back.addEventListener('click', closeDetail); top.appendChild(back); top.appendChild(el('span', 'sp'));
    if (window.GBShare) top.appendChild(GBShare.button('ghost'));
    var xb = btn('ib', null, 'i-close', '닫기'); xb.addEventListener('click', closeDetail); top.appendChild(xb);
    pbody.appendChild(top);
    var hd = el('div', 'dt-head'), tg = el('p', 'dt-k'); hd.appendChild(tg);
    var s = P.site;
    if (s) {
      if (P.multi) { tg.id = 'dtk'; var t0 = tyTag(s.t, 'tag'); t0.textContent = tName(s.t); tg.appendChild(t0); } else tg.appendChild(el('span', 'tag', tName(s.t)));
      var y = s.byear || s.byear0, age = siteAge(s);
      if (y) tg.appendChild(el('span', 'tag o', '건축 ' + y + '년'));
      if (age != null) { var ta = el('span', 'tag age', age + '년'); ta.style.setProperty('--ac', ageColor(age)[0]); ta.style.color = ageColor(age)[1]; ta.title = '건축년도부터 ' + ymL(lastYm()).slice(0, 4) + '년까지'; tg.appendChild(ta); }
      if (s.C.use != null) { var u0 = null; for (var ui = 0; ui < s.d.length && !u0; ui++) u0 = s.d[ui][s.C.use]; if (u0) tg.appendChild(el('span', 'tag', '용도지역 ' + u0)); }
      if (s.masked) tg.appendChild(el('span', 'tag x', '지번 일부만 공개'));
      else if (P.pos && P.pos.ap) tg.appendChild(el('span', 'tag x', '위치 대략(법정동)'));
    } else tg.appendChild(el('span', 'tag', '필지'));
    hd.appendChild(el('h2', null, P.name || P.addr));
    var ad = el('p', 'dt-addr'); ad.appendChild(el('b', null, P.addr)); if (P.road) ad.appendChild(document.createTextNode(' · ' + P.road)); hd.appendChild(ad);
    if (P.pos) {
      var ha = el('div', 'acts'), ka = el('a', 'btn', '카카오맵에서 보기'); ka.href = 'https://map.kakao.com/link/map/' + encodeURIComponent(P.name || P.addr) + ',' + P.pos.lat + ',' + P.pos.lng; ka.target = '_blank'; ka.rel = 'noopener'; ka.insertBefore(svgUse('i-ext'), ka.firstChild);
      var rb2 = btn('btn', '로드뷰', 'i-rv'); rb2.addEventListener('click', function () { openRv(P.name || P.addr, P.pos); });
      ha.appendChild(ka); ha.appendChild(rb2); ha.style.marginTop = '8px'; hd.appendChild(ha);
      hd.appendChild(placeActs(P.name || P.addr, P.pos, favOf(P)));
    }
    pbody.appendChild(hd);
    if (s) { var skp = siteKpis(s); skp.id = 'skpi'; pbody.appendChild(skp); }
    else { var kp = el('div', 'kpis'); kp.id = 'pkpi'; pbody.appendChild(kp); parcelKpis(P, kp); }
    var tabs = el('div', 'dt-tabs'); tabs.setAttribute('role', 'tablist');
    [['deals', '거래 이력'], ['price', '가격'], ['parcel', '필지 정보'], ['near', '주변'], ['auc', '공매']].forEach(function (t) {
      var b = btn('', t[1]); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', st.tab === t[0] ? 'true' : 'false');
      if (t[0] === 'auc' && AUC.state === 'ok') { var n = aucAt(P).exact.length; if (n) b.appendChild(el('em', null, String(n))); }
      b.addEventListener('click', function () { st.tab = t[0]; detail(true); var tb = $('.dt-tabs'); if (tb && pbody.scrollTop > tb.offsetTop) pbody.scrollTop = tb.offsetTop - 50; });
      tabs.appendChild(b);
    });
    pbody.appendChild(tabs);
    var body = el('div', 'dt-body'); pbody.appendChild(body);
    if (st.tab === 'deals') (s ? (P.multi ? multiDeals(P, body, my) : siteDeals(s, body)) : parcelDeals(P, body, my));
    else if (st.tab === 'price') priceTab(P, body, my);
    else if (st.tab === 'parcel') parcelTab(P, body, my);
    else if (st.tab === 'near') nearTab(P, body, my);
    else aucTab(P, body);
    if (keepScroll) pbody.scrollTop = y0;
  }
  function kpi(box, label, val, small) { var b = el('div', 'kpi'); b.appendChild(el('span', null, label)); b.appendChild(el('b', null, val)); if (small) b.appendChild(el('small', null, small)); box.appendChild(b); return b; }
  function siteKpis(s) {
    var kp = el('div', 'kpis'), C = s.C, all = s.d.filter(function (r) { return !r[C.cancel] && dealOk(s, r); }), last = all[0];
    kpi(kp, '최근 거래', last ? (isRent(s.t) ? markerValLong(s, last) : man(last[C.price]).replace(/ 원$/, '')) : '–', last ? ymdL(last[C.ymd]) + ' · ' + areaTxt(areaOf(s, last), s.t) + (C.floor != null && last[C.floor] != null ? ' · ' + last[C.floor] + '층' : '') : '거래 없음');
    var y1 = addMonths(lastYm(), -11) * 100 + 1, u = median(all.filter(function (r) { return r[C.ymd] >= y1; }).map(function (r) { return unitPrice(s, r); }).filter(Boolean));
    kpi(kp, '1년 ㎡당 중위' + (isRent(s.t) ? '(보증금)' : ''), u != null ? fmt(u, u < 100 ? 1 : 0) + '만 원' : '–', u != null ? (S.p33 ? '3.3㎡당 ' + fmt(u * PY, 0) + '만 원' : '') : '최근 1년 거래 없음');
    var n1 = all.filter(function (r) { return r[C.ymd] >= y1; }).length, nx = s.d.filter(function (r) { return r[C.cancel] && dealOk(s, r); }).length;
    kpi(kp, '거래 수', fmt(all.length) + '건', '최근 1년 ' + fmt(n1) + '건' + (nx ? ' · 해제 ' + fmt(nx) + '건' : ''));
    return kp;
  }
  // 전체 보기 상세: 같은 법정동·같은 지번의 모든 종류(아파트·분양권·오피스텔 등)를 종류별로 묶어 거래 이력 전부
  function multiTypes(P) { var K = KBY.all; return P.both ? K.sale.concat(K.rent) : st.deal === 'sale' ? K.sale : K.rent; }
  function sameJibun(P, types) {
    var out = [];
    types.forEach(function (t) { (SITES[t + '/' + P.sgg] || []).forEach(function (s) { if (s.bjd === P.bjd && !s.masked && s.nj && s.nj === P.site.nj) out.push(s); }); });
    return out;
  }
  function okN(s) { var n = 0; for (var i = 0; i < s.d.length; i++) if (!s.d[i][s.C.cancel] && dealOk(s, s.d[i])) n++; return n; }
  function multiKpis(m) {
    var kp = el('div', 'kpis'), last = null, ls = null, tot = 0, by = {};
    m.forEach(function (s) { s.d.forEach(function (r) { if (r[s.C.cancel] || !dealOk(s, r)) return; tot++; by[s.t] = (by[s.t] || 0) + 1; if (!last || r[s.C.ymd] > last[ls.C.ymd]) { last = r; ls = s; } }); });
    kpi(kp, '최근 거래', last ? (isRent(ls.t) ? markerValLong(ls, last) : man(last[ls.C.price]).replace(/ 원$/, '')) : '–', last ? ymdL(last[ls.C.ymd]) + ' · ' + TSHORT[ls.t] + ' ' + areaTxt(areaOf(ls, last), ls.t) : '거래 없음');
    var ks = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; });
    kpi(kp, '거래 수', fmt(tot) + '건', ks.map(function (t) { return TSHORT[t] + ' ' + fmt(by[t]); }).join(' · '));
    kpi(kp, '종류', m.length + '가지', '같은 지번 · 해제 제외');
    return kp;
  }
  function multiDeals(P, body, my) {
    var s0 = P.site, ts = multiTypes(P).filter(function (t) { return hasFile(t, P.sgg); });
    var wait = el('div'); wait.appendChild(el('div', 'sk')); wait.appendChild(el('div', 'sk')); body.appendChild(wait);
    Promise.all(ts.map(function (t) { return loadSgg(t, P.sgg).catch(function () { return null; }); })).then(function () {
      if (my !== detSeq) return; wait.remove();
      var m = sameJibun(P, ts); if (m.indexOf(s0) < 0) m.unshift(s0);
      m.sort(function (a, b) { return TORDER.indexOf(a.t) - TORDER.indexOf(b.t) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
      if (m.length > 1) {
        var tk = $('#dtk'); if (tk) { while (tk.firstChild && tk.firstChild.classList && tk.firstChild.classList.contains('ty')) tk.removeChild(tk.firstChild); var seen = {}, ref = tk.firstChild; m.forEach(function (x) { if (seen[x.t]) return; seen[x.t] = 1; tk.insertBefore(tyTag(x.t, 'tag'), ref); }); }
        var kp = $('#skpi'); if (kp) { var nk = multiKpis(m); nk.id = 'skpi'; kp.parentNode.replaceChild(nk, kp); }
        var nav = el('div', 'tynav'); nav.appendChild(el('span', 'tn-h', '이 지번의 거래 ' + m.length + '가지'));
        m.forEach(function (x, i) { var b = btn('', null); b.appendChild(tyTag(x.t)); b.appendChild(el('span', null, (x.name && x.name !== s0.name ? x.name + ' ' : '') + fmt(okN(x)) + '건')); b.addEventListener('click', function () { var g = document.getElementById('tg-' + i); if (g) pbody.scrollTop = g.offsetTop - 104; }); nav.appendChild(b); });
        body.appendChild(nav);
      }
      m.forEach(function (x, i) {
        var g = el('section', 'tygrp'); g.id = 'tg-' + i;
        if (m.length > 1) { var gh = el('div', 'tygrp-h'); gh.appendChild(tyTag(x.t)); gh.appendChild(el('b', null, tName(x.t))); if (x.name || x.byear) gh.appendChild(el('span', null, [x.name, x.byear ? '건축 ' + x.byear + '년' : ''].filter(Boolean).join(' · '))); g.appendChild(gh); }
        siteDeals(x, g);
        body.appendChild(g);
      });
      if (!P.both) {
        var other = st.deal === 'sale' ? '전월세' : '매매·분양권', rb = btn('btn', '같은 지번의 ' + other + ' 거래도 보기', 'i-down');
        rb.addEventListener('click', function () { P.both = true; detail(true); }); var ac = el('div', 'acts'); ac.appendChild(rb); body.appendChild(ac);
      }
    });
  }
  function dealOk(s, r) { // 상세에서는 전세/월세 구분만 따른다(기간·면적·가격 거름은 목록·지도에만)
    if (!isRent(s.t)) return true;
    var w = +r[s.C.rent] || 0; return st.deal === 'wolse' ? w > 0 : st.deal === 'jeonse' ? !(w > 0) : true;
  }
  // 면적 구간(전용면적을 반올림한 값으로 묶음)
  var BAND_C = ['#257de0', '#f47230', '#00b894', '#d99a00', '#e0609a', '#2d8a3e', '#6a4ce2', '#c94444'];
  function bandKey(s, r) { var a = areaOf(s, r); if (a == null) return '–'; return s.masked || s.t === 'land' || s.t === 'nrg' || s.t === 'indu' || s.t === 'sh' || s.t === 'sh_rent' ? (a < 100 ? '100㎡ 미만' : a < 330 ? '100~330㎡' : a < 1000 ? '330~1,000㎡' : '1,000㎡ 이상') : String(Math.round(a)); }
  function bandList(s, rows) {
    var by = {}; rows.forEach(function (r) { var k = bandKey(s, r); by[k] = (by[k] || 0) + 1; });
    var ks = Object.keys(by);
    var order = ['100㎡ 미만', '100~330㎡', '330~1,000㎡', '1,000㎡ 이상'];
    ks.sort(function (a, b) { var ia = order.indexOf(a), ib = order.indexOf(b); if (ia >= 0 || ib >= 0) return ia - ib; return (+a) - (+b); });
    if (ks.length > 8) { // 너무 많으면 거래 많은 8개 + 나머지
      var top = ks.slice().sort(function (a, b) { return by[b] - by[a]; }).slice(0, 7);
      ks = ks.filter(function (k) { return top.indexOf(k) >= 0; }); ks.push('기타');
    }
    return ks.map(function (k, i) { return { k: k, n: k === '기타' ? rows.length - ks.slice(0, -1).reduce(function (a, x) { return a + by[x]; }, 0) : by[k], c: BAND_C[i % BAND_C.length] }; });
  }
  function bandOfRow(bands, s, r) { var k = bandKey(s, r); for (var i = 0; i < bands.length; i++) if (bands[i].k === k) return bands[i]; return bands[bands.length - 1]; }
  function bandLabel(s, k) { return /㎡|기타|–/.test(k) ? k : (AREA_NM[s.t] || '') + ' ' + k + '㎡' + (S.a_py ? '(' + fmt(+k / PY, 0) + '평)' : ''); }

  function siteDeals(s, body) {
    var C = s.C, rows = s.d.filter(function (r) { return dealOk(s, r) && (S.cx || !r[C.cancel]); });
    if (s.masked) {
      var nt = el('p', 'note'); nt.style.marginTop = '0';
      nt.textContent = '국토교통부는 ' + TSHORT[s.t] + ' 거래의 지번을 일부만 공개합니다(예: 1**). 그래서 같은 법정동·같은 공개 지번의 거래를 한데 묶어 보여 줍니다. 지도에서 필지를 누르면 그 필지의 주소와 필지 정보를 따로 볼 수 있습니다.';
      body.appendChild(nt);
    }
    if (!rows.length) { var em = el('div', 'ls-empty'); em.appendChild(el('b', null, '보여 줄 거래가 없습니다')); em.appendChild(document.createTextNode(isRent(s.t) ? '위쪽에서 전세·월세를 바꿔 보세요.' : '해제 거래 표시를 켜 보세요.')); body.appendChild(em); return; }
    var bands = bandList(s, rows), on = st.band && st.band.k === s.key ? st.band.b : null; // 면적 고르기는 단지마다 따로(전체 보기에서 여러 종류를 함께 볼 때)
    var sec = el('section', 'sec'); body.appendChild(sec);
    var h3 = el('h3', null, isRent(s.t) ? '보증금 실거래 흐름' : '실거래가 흐름'); h3.appendChild(el('small', null, '거래 ' + fmt(rows.length) + '건 · 계약일 기준')); sec.appendChild(h3);
    if (bands.length > 1) {
      var bw = el('div', 'bands');
      bands.forEach(function (b) {
        var x = btn('', null); var i = el('i'); i.style.setProperty('--c', b.c); x.appendChild(i); x.appendChild(document.createTextNode(bandLabel(s, b.k) + ' ' + b.n));
        x.setAttribute('aria-pressed', !on || on === b.k ? 'true' : 'false');
        x.addEventListener('click', function () { st.band = on === b.k ? null : { k: s.key, b: b.k }; detail(true); }); bw.appendChild(x);
      });
      sec.appendChild(bw);
    }
    var vis = on ? rows.filter(function (r) { return bandKey(s, r) === on; }) : rows;
    var ch = el('div', 'chart'); sec.appendChild(ch);
    scatter(ch, s, vis, bands);
    var lg = el('div', 'legend-in');
    if (bands.length <= 1) { var a0 = el('span'), i0 = el('i'); i0.style.background = bands[0].c; a0.appendChild(i0); a0.appendChild(document.createTextNode(bandLabel(s, bands[0].k))); lg.appendChild(a0); }
    var a1 = el('span'); a1.appendChild(el('i', 'ln')); a1.appendChild(document.createTextNode('분기 중위 가격')); lg.appendChild(a1);
    if (vis.some(function (r) { return r[C.cancel]; })) { var a2 = el('span'); a2.appendChild(el('i', 'xx')); a2.appendChild(document.createTextNode('해제 거래')); lg.appendChild(a2); }
    if (isRent(s.t) && st.deal !== 'jeonse') { var a3 = el('span'), i3 = el('i'); i3.style.cssText = 'background:none;border:1.6px solid var(--muted)'; a3.appendChild(i3); a3.appendChild(document.createTextNode('월세(속 빈 점, 보증금 기준)')); lg.appendChild(a3); }
    sec.appendChild(lg);
    // 그래프 읽기
    var rd = el('div'); sec.appendChild(rd);
    if (window.GBR) GBR.box(rd, dealReading(s, vis), { into: rd });
    // 거래 이력 표
    var sec2 = el('section', 'sec'); body.appendChild(sec2);
    var h4 = el('h3', null, '거래 이력 전체'); h4.appendChild(el('small', null, fmt(vis.length) + '건' + (on ? ' · ' + bandLabel(s, on) : ''))); sec2.appendChild(h4);
    dealTable(sec2, s, vis);
    var ft = el('div', 'tblfoot');
    ft.appendChild(csvBtn('CSV 내려받기', function () { return siteTitle(s) + '_' + tName(s.t) + '_거래이력'; }, function () { return ['시군구', '법정동', '지번', '단지·건물명', '건축년도'].concat(s.cols.map(function (c) { return COLNM[c] || c; })); },
      function () { var g = sggFull(s.sgg); return s.d.filter(function (r) { return dealOk(s, r); }).map(function (r) { return [g, s.dong, s.jibun, s.name, s.byear || ''].concat(r.map(function (v) { return v == null ? '' : v; })); }); }));
    sec2.appendChild(ft);
    sec2.appendChild(el('p', 'src', '자료: ' + ((IDX.types[s.t] && IDX.types[s.t].ds) || '국토교통부 「' + tName(s.t) + ' 실거래가 자료」') + '(공공데이터포털) · 공개된 항목을 모두 싣고, 해제된 거래는 줄을 그어 표시(가격 계산에서는 뺌) · 기간·면적·가격 거름과 상관없이 이 ' + (s.name ? '단지' : '묶음') + '의 모든 거래'));
  }
  function dealReading(s, rows) {
    var C = s.C, ok = rows.filter(function (r) { return !r[C.cancel]; }), lines = [];
    if (!ok.length) return ['해제되지 않은 거래가 없음'];
    var first = ok[ok.length - 1], last = ok[0];
    lines.push('거래 **' + fmt(ok.length) + '건**' + (rows.length > ok.length ? '(해제 ' + fmt(rows.length - ok.length) + '건 제외)' : '') + ', ' + (mapCut() ? '지도 자료(' + ymD(firstYm()) + '~) 안 첫 거래 ' : '첫 거래 ') + ymdL(first[C.ymd]) + ', 최근 거래 ' + ymdL(last[C.ymd]));
    lines.push('최근 거래는 ' + areaTxt(areaOf(s, last), s.t) + (C.floor != null && last[C.floor] != null ? ' ' + last[C.floor] + '층' : '') + ' **' + priceTxt(s, last) + '**');
    var hi = ok[0], lo = ok[0]; ok.forEach(function (r) { if (priceOf(s, r) > priceOf(s, hi)) hi = r; if (priceOf(s, r) < priceOf(s, lo)) lo = r; });
    if (ok.length > 1) lines.push('가장 높은 거래 ' + man(priceOf(s, hi)) + '(' + ymdL(hi[C.ymd]) + ', ' + areaTxt(areaOf(s, hi), s.t) + '), 가장 낮은 거래 ' + man(priceOf(s, lo)) + '(' + ymdL(lo[C.ymd]) + ', ' + areaTxt(areaOf(s, lo), s.t) + ')');
    var y1 = addMonths(lastYm(), -11) * 100 + 1, y0 = addMonths(lastYm(), -23) * 100 + 1;
    var p1 = ok.filter(function (r) { return r[C.ymd] >= y1; }).map(function (r) { return priceOf(s, r); }), p0 = ok.filter(function (r) { return r[C.ymd] >= y0 && r[C.ymd] < y1; }).map(function (r) { return priceOf(s, r); });
    if (y0 < firstYm() * 100 + 1) lines.push('지도에는 ' + ymD(firstYm()) + '부터의 거래만 담겨 있어 1년 전과는 견주지 않음');
    else if (p1.length >= 3 && p0.length >= 3) {
      var m1 = median(p1), m0 = median(p0), pc = (m1 / m0 - 1) * 100;
      var prev = '그 앞 12개월 ' + man(m0) + '(' + fmt(p0.length) + '건)';
      lines.push('최근 12개월 중위 가격 ' + man(m1) + '(' + fmt(p1.length) + '건)은 ' + (rnd(pc, 1) === 0 ? J(prev, '과', '와') + ' 같은 수준' : prev + '보다 ' + fmt(Math.abs(pc), 1) + '% ' + (pc > 0 ? '높음' : '낮음')) + (st.band && st.band.k === s.key ? '' : '(면적이 섞인 값이므로 면적을 골라 보면 더 정확함)'));
    } else lines.push('최근 12개월 거래 ' + fmt(p1.length) + '건, 그 앞 12개월 ' + fmt(p0.length) + '건으로 1년 전과 견주기에는 거래가 적음(각 3건 이상일 때 비교)');
    return lines;
  }
  // 흩뿌림 그래프: 가로 계약일, 세로 거래금액(전월세는 보증금), 색은 면적 구간, 해제는 ×
  function scatter(box, s, rows, bands) {
    var C = s.C, W = 360, H = 210, ml = 46, mr = 10, mt = 10, mb = 24;
    if (!rows.length) return;
    var xs = rows.map(function (r) { var t = String(r[C.ymd]); return +t.slice(0, 4) + (+t.slice(4, 6) - 1 + (+t.slice(6, 8) - 1) / 31) / 12; });
    var ys = rows.map(function (r) { return priceOf(s, r) || 0; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs); if (x1 - x0 < 1) { x0 = Math.floor(x0); x1 = x0 + 1; } else { x0 = Math.floor(x0); x1 = Math.ceil(x1 + 1e-9); }
    var ymax = Math.max.apply(null, ys), ymin = Math.min.apply(null, ys);
    var step = niceStep((ymax - Math.min(ymin, ymax * 0.6)) / 4), y0 = Math.max(0, Math.floor(Math.min(ymin, ymax * 0.6) / step) * step), y1v = Math.ceil(ymax / step) * step; if (y1v === y0) y1v = y0 + step;
    var X = function (v) { return ml + (v - x0) / (x1 - x0) * (W - ml - mr); }, Y = function (v) { return mt + (1 - (v - y0) / (y1v - y0)) * (H - mt - mb); };
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', siteTitle(s) + ' 실거래가 흩뿌림 그래프');
    function mk(tag, at, txt) { var e = document.createElementNS(ns, tag); Object.keys(at).forEach(function (k) { e.setAttribute(k, at[k]); }); if (txt != null) e.textContent = txt; svg.appendChild(e); return e; }
    for (var v = y0; v <= y1v + 1e-6; v += step) { mk('line', { x1: ml, x2: W - mr, y1: Y(v), y2: Y(v), class: 'gl' }); mk('text', { x: ml - 6, y: Y(v) + 3.5, 'text-anchor': 'end', class: 'ax' }, axisMan(v)); }
    var span = x1 - x0, ys2 = span > 12 ? 4 : span > 6 ? 2 : 1;
    var xm = Math.max.apply(null, xs);
    for (var yy = x0; yy <= x1; yy += ys2) if (yy === x0 || yy <= xm) mk('text', { x: X(yy), y: H - 6, 'text-anchor': yy === x0 ? 'start' : 'middle', class: 'ax' }, span > 3 ? String(yy) : String(yy) + '년');
    // 분기 중위선(해제 제외, 2건 이상인 분기)
    var q = {}; rows.forEach(function (r, i) { if (r[C.cancel]) return; var t = String(r[C.ymd]), k = +t.slice(0, 4) * 4 + Math.floor((+t.slice(4, 6) - 1) / 3); (q[k] = q[k] || []).push(ys[i]); });
    var qk = Object.keys(q).map(Number).sort(function (a, b) { return a - b; }), pts = [];
    qk.forEach(function (k) { if (q[k].length >= 2) pts.push([X(Math.floor(k / 4) + (k % 4) * 0.25 + 0.125), Y(median(q[k]))]); });
    if (pts.length >= 2) mk('polyline', { points: pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '), class: 'med' });
    var order = rows.map(function (r, i) { return i; }).reverse();
    order.forEach(function (i) {
      var r = rows[i], b = bandOfRow(bands, s, r), cx = X(xs[i]), cy = Y(ys[i]), wol = isRent(s.t) && (+r[C.rent] || 0) > 0;
      if (r[C.cancel]) { mk('path', { d: 'M' + (cx - 3.2) + ' ' + (cy - 3.2) + 'l6.4 6.4M' + (cx + 3.2) + ' ' + (cy - 3.2) + 'l-6.4 6.4', class: 'cx', stroke: css('--danger') || '#A23A2E' }); return; }
      mk('circle', wol ? { cx: cx, cy: cy, r: 3, fill: 'none', stroke: b.c, 'stroke-width': 1.5 } : { cx: cx, cy: cy, r: 3.2, fill: b.c, class: 'pt', 'fill-opacity': 0.86 });
    });
    box.appendChild(svg);
    // 가리키면 가장 가까운 거래
    var tip = el('div', 'tip'); tip.hidden = true; box.appendChild(tip);
    var hv = document.createElementNS(ns, 'circle'); hv.setAttribute('r', 6); hv.setAttribute('class', 'hv'); hv.style.display = 'none'; svg.appendChild(hv);
    function near(ev) {
      var rc = svg.getBoundingClientRect(), px = (ev.clientX - rc.left) / rc.width * W, py = (ev.clientY - rc.top) / rc.height * H, best = -1, bd = 1e9;
      for (var i = 0; i < rows.length; i++) { var dx = X(xs[i]) - px, dy = Y(ys[i]) - py, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
      if (best < 0 || bd > 900) { tip.hidden = true; hv.style.display = 'none'; return; }
      var r = rows[best]; hv.setAttribute('cx', X(xs[best])); hv.setAttribute('cy', Y(ys[best])); hv.style.display = '';
      clear(tip); tip.hidden = false;
      tip.appendChild(el('b', null, priceTxt(s, r))); tip.appendChild(el('br'));
      tip.appendChild(document.createTextNode(ymdL(r[C.ymd]) + ' · ' + areaTxt(areaOf(s, r), s.t) + (C.floor != null && r[C.floor] != null ? ' · ' + r[C.floor] + '층' : '')));
      if (r[C.cancel]) { tip.appendChild(el('br')); var x = el('span', null, '해제 ' + ymdL(r[C.cancel])); x.style.color = 'var(--danger)'; tip.appendChild(x); }
      var bx = box.getBoundingClientRect(), lx = ev.clientX - bx.left + 12, ly = ev.clientY - bx.top - 10;
      if (lx > bx.width - 160) lx = ev.clientX - bx.left - 160;
      tip.style.left = Math.max(0, lx) + 'px'; tip.style.top = Math.max(0, ly) + 'px';
    }
    svg.addEventListener('pointermove', near); svg.addEventListener('pointerdown', near);
    svg.addEventListener('pointerleave', function () { tip.hidden = true; hv.style.display = 'none'; });
  }
  function niceStep(x) { if (!(x > 0)) return 1000; var p = Math.pow(10, Math.floor(Math.log10(x))), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }
  function axisMan(v) { if (v >= 10000) { var e = v / 10000; return (Math.abs(e - Math.round(e)) < 1e-9 ? fmt(e) : fmt(e, 1)) + '억'; } return v ? fmt(v) + '만' : '0'; }
  var TBL_MAX = 200;
  function cellTxt(c, v, s) {
    if (v == null || v === '') return '';
    if (c === 'ymd' || c === 'rgst' || c === 'cancel') return v ? ymdL(v) : '';
    if (c === 'area' || c === 'larea') return fmt(v, 2) + (S.a_py ? ' (' + fmt(v / PY, 1) + '평)' : '');
    if (c === 'price') return man(v);
    if (c === 'deposit') return man(v);
    if (c === 'rent' || c === 'pdeposit' || c === 'prent') return v ? fmt(v) : '0';
    if (c === 'share') return v ? '지분' : '';
    return String(v);
  }
  function dealTable(box, s, rows) {
    var tw = el('div', 'tw'), tb = el('table', 'tbl'), th = el('thead'), tr = el('tr');
    var cols = s.cols.filter(function (c) { return rows.some(function (r) { var v = r[s.C[c]]; return v != null && v !== '' && v !== 0; }) || c === 'cancel' || c === 'ymd'; });
    cols.forEach(function (c) { var t = el('th', /area|price|deposit|rent|floor/.test(c) ? 'r' : null, (COLNM[c] || c).replace(/\(만 원\)/, '')); tr.appendChild(t); });
    th.appendChild(tr); tb.appendChild(th);
    var tbd = el('tbody'); tb.appendChild(tbd);
    var lim = TBL_MAX;
    function fill() {
      clear(tbd);
      rows.slice(0, lim).forEach(function (r) {
        var x = el('tr', r[s.C.cancel] ? 'cx' : null);
        cols.forEach(function (c) { var td = el('td', (/area|price|deposit|rent|floor/.test(c) ? 'r' : '') + (c === 'cancel' && r[s.C.cancel] ? ' cxd' : ''), cellTxt(c, r[s.C[c]], s)); x.appendChild(td); });
        tbd.appendChild(x);
      });
    }
    fill(); tw.appendChild(tb); box.appendChild(tw);
    if (rows.length > lim) { var more = btn('btn ls-more', '모두 보기(' + fmt(rows.length) + '건)'); more.addEventListener('click', function () { lim = rows.length; fill(); more.remove(); }); box.appendChild(more); }
  }

  // 필지(지도에서 누른 곳): 같은 법정동·지번 거래 + 지번 일부 공개 유형의 같은 동 거래
  function normJ(j) { var p = parseJibun(j); return p ? jbTxt(p) : ''; }
  function maskOk(mask, j) { // '1**' 와 123 → 맞음(앞자리·자릿수 같음)
    if (!j || !mask) return false; var m = String(mask).replace(/\s+/g, ''), san = /^산/.test(m); if (san !== j.san) return false;
    m = m.replace(/^산/, '').split('-')[0]; var b = String(j.bon); if (m.length !== b.length) return false;
    for (var i = 0; i < m.length; i++) if (m[i] !== '*' && m[i] !== b[i]) return false; return true;
  }
  function parcelMatches(P, rent) {
    var ex = [], mk2 = [], want = normJ(jbTxt(P.jb));
    Object.keys(SITES).forEach(function (k) {
      var t = k.split('/')[0], g = k.split('/')[1]; if (g !== P.sgg) return; if (!rent && isRent(t)) return;
      SITES[k].forEach(function (s) {
        if (s.bjd !== P.bjd) return;
        if (!s.masked && normJ(s.jibun) === want) ex.push(s);
        else if (s.masked && (maskOk(s.jibun, P.jb) || !s.jibun)) mk2.push(s);
      });
    });
    return { ex: ex, mk: mk2 };
  }
  function allTypes() { var o = []; KINDS.forEach(function (k) { o = o.concat(k.sale, k.rent); }); return o; }
  function loadForParcel(P, rent) {
    var ts = allTypes().filter(function (t) { return (rent ? true : !isRent(t)) && hasFile(t, P.sgg); });
    return Promise.all(ts.map(function (t) { return loadSgg(t, P.sgg).catch(function () { return null; }); }));
  }
  function parcelKpis(P, kp) {
    clear(kp);
    if (!IDX || !sggInfo(P.sgg)) { kpi(kp, '실거래', '–', IDX ? '이 지역 자료 준비 중' : '자료 준비 중'); kpi(kp, '법정동 코드', P.bjd || '–', P.sgg ? '시군구 ' + P.sgg : ''); kpi(kp, '고유번호(PNU)', P.pnu ? P.pnu.slice(10) : '–', P.pnu ? '앞 10자리 ' + P.pnu.slice(0, 10) : ''); return; }
    var m = parcelMatches(P), n = 0, last = null, lastS = null;
    m.ex.forEach(function (s) { s.d.forEach(function (r) { if (r[s.C.cancel]) return; n++; if (!last || r[s.C.ymd] > last[s.C.ymd]) { last = r; lastS = s; } }); });
    kpi(kp, '최근 거래', last ? manS(priceOf(lastS, last)) : '–', last ? ymdL(last[lastS.C.ymd]) + ' · ' + TSHORT[lastS.t] : '같은 지번 거래 없음');
    kpi(kp, '같은 지번 거래', fmt(n) + '건', m.ex.length ? m.ex.length + '개 단지·건물' : '받은 매매 자료 기준');
    kpi(kp, '같은 동 지번 일부 공개', fmt(m.mk.reduce(function (a, s) { return a + s.n; }, 0)) + '건', '토지·단독·상업 등(' + perTxt() + ')');
  }
  function parcelDeals(P, body, my) {
    if (!IDX) { body.appendChild(pendingCard(false)); return; }
    if (!sggInfo(P.sgg)) { var em = el('div', 'ls-empty'); em.appendChild(el('b', null, '이 지역은 아직 받은 실거래 자료가 없습니다')); em.appendChild(document.createTextNode('전국 시군구를 차례로 받고 있습니다.')); body.appendChild(em); return; }
    var wait = el('div'); for (var i = 0; i < 3; i++) wait.appendChild(el('div', 'sk')); body.appendChild(wait);
    loadForParcel(P, !!P.rent).then(function () {
      if (my !== detSeq) return; wait.remove();
      var kp = $('#pkpi'); if (kp) parcelKpis(P, kp);
      var m = parcelMatches(P, !!P.rent);
      var sec = el('section', 'sec'); body.appendChild(sec);
      var h = el('h3', null, '이 지번의 거래'); h.appendChild(el('small', null, jbTxt(P.jb) || '')); sec.appendChild(h);
      if (!m.ex.length) sec.appendChild(el('p', 'note', '받은 ' + (P.rent ? '매매·전월세' : '매매') + ' 자료에 ' + P.dongNm + ' ' + jbTxt(P.jb) + ' 거래가 없습니다. 아파트·연립다세대·오피스텔·분양권은 지번이 공개되어 같은 지번으로 찾습니다.'));
      m.ex.forEach(function (s) { sec.appendChild(siteCard(s)); });
      var sec2 = el('section', 'sec'); body.appendChild(sec2);
      var h2 = el('h3', null, '같은 동, 지번 일부만 공개된 거래'); h2.appendChild(el('small', null, '토지·단독/다가구·상업업무용·공장·창고')); sec2.appendChild(h2);
      sec2.appendChild(el('p', 'note', '국토교통부는 이 유형들의 지번을 일부만 공개합니다(예: 1**). 아래는 이 필지(' + jbTxt(P.jb) + ')와 앞자리·자릿수가 같게 공개된 ' + P.dongNm + ' 거래로, 이 필지의 거래일 수도 있고 같은 동의 다른 필지 거래일 수도 있습니다.'));
      if (!m.mk.length) sec2.appendChild(el('p', 'note', '해당하는 거래가 없습니다.'));
      m.mk.sort(function (a, b) { return (b.last ? b.last[b.C.ymd] : 0) - (a.last ? a.last[a.C.ymd] : 0); }).forEach(function (s) { sec2.appendChild(siteCard(s)); });
      if (!P.rent) { var rb = btn('btn', '전월세 거래도 불러오기', 'i-down'); rb.addEventListener('click', function () { P.rent = true; detail(true); }); var ac = el('div', 'acts'); ac.appendChild(rb); body.appendChild(ac); }
      body.appendChild(el('p', 'src', '자료: 국토교통부 실거래가 공개 자료(공공데이터포털) · 계약일 기준 · 필지 주소는 카카오 지도 좌표→주소 변환(저장하지 않음)'));
    });
  }
  function siteCard(s) {
    var c = el('div', 'card'), h = el('h4'), r = s.last || s.lastx;
    h.appendChild(el('span', null, siteTitle(s) + ' · ' + tName(s.t)));
    var b = btn('lnk', '자세히'); b.addEventListener('click', function () { openSite(s, true); }); h.appendChild(b); c.appendChild(h);
    var n = s.d.filter(function (x) { return !x[s.C.cancel]; }).length;
    c.appendChild(el('p', 'note', '거래 ' + fmt(n) + '건' + (r ? ' · 최근 ' + ymdL(r[s.C.ymd]) + ' ' + areaTxt(areaOf(s, r), s.t) + ' ' + priceTxt(s, r) : '') + (s.byear ? ' · 건축 ' + s.byear + '년' : '')));
    return c;
  }

  /* ───────── 12. 브이월드(국토교통부 공간정보 오픈플랫폼): 화면에서 바로 불러 보여 주기만 ───────── */
  var VW = 'https://api.vworld.kr', vwSeq = 0, VWC = {};
  function vwDomain() { return location.protocol + '//' + location.host; }
  function qs(q) { return Object.keys(q).filter(function (k) { return q[k] != null && q[k] !== ''; }).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(q[k]); }).join('&'); }
  function vwUrl(path, q) { var o = { key: vwKey(), domain: vwDomain() }; Object.keys(q || {}).forEach(function (k) { o[k] = q[k]; }); return VW + path + '?' + qs(o); }
  function vwGet(path, q) { // JSONP(callback)로 부르고, 안 되면 fetch(CORS)로 한 번 더
    var ck = path + '?' + qs(q); if (VWC[ck]) return VWC[ck];
    q = Object.assign({ format: 'json' }, q);
    VWC[ck] = new Promise(function (res, rej) {
      var name = '__gbvw' + (++vwSeq), sc = document.createElement('script'), done = false;
      var t = setTimeout(function () { fin(null); }, 12000);
      function fin(d) {
        if (done) return; done = true; clearTimeout(t); try { delete window[name]; } catch (e) { window[name] = undefined; } if (sc.parentNode) sc.parentNode.removeChild(sc);
        if (d) return vwErr(d) ? rej(new Error(vwErr(d))) : res(d);
        fetch(vwUrl(path, q)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (d2) { return vwErr(d2) ? rej(new Error(vwErr(d2))) : res(d2); }, function () { rej(new Error('브이월드 응답 없음')); });
      }
      window[name] = function (d) { fin(d || {}); };
      sc.src = vwUrl(path, Object.assign({}, q, { callback: name }));
      sc.onerror = function () { fin(null); };
      sc.onload = function () { setTimeout(function () { if (!done) fin(null); }, 60); };
      document.head.appendChild(sc);
    });
    VWC[ck].catch(function () { delete VWC[ck]; });
    return VWC[ck];
  }
  function vwErr(d) {
    var r = d && d.response; if (r && r.status === 'ERROR') return (r.error && (r.error.text || r.error.code)) || '오류';
    if (d && d.error && typeof d.error === 'object') return d.error.text || d.error.message || d.error.code || '오류';
    return '';
  }
  function vwRows(d) {
    var best = null;
    (function walk(o, dep) {
      if (best || o == null || dep > 6 || typeof o !== 'object') return;
      if (Array.isArray(o)) { if (o.length && o[0] && typeof o[0] === 'object' && !Array.isArray(o[0])) best = o; return; }
      Object.keys(o).forEach(function (k) { if (!best && (k === 'field' || /VOList$|List$/.test(k)) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) && !Object.keys(o[k]).some(function (x) { return Array.isArray(o[k][x]); }) && Object.keys(o[k]).length > 3) best = [o[k]]; walk(o[k], dep + 1); });
    })(d, 0);
    return best || [];
  }
  function vwTotal(d) { var n = null; (function walk(o, dep) { if (n != null || !o || typeof o !== 'object' || dep > 4) return; if (o.totalCount != null) { n = +o.totalCount; return; } Object.keys(o).forEach(function (k) { walk(o[k], dep + 1); }); })(d, 0); return n; }
  function vwData(op, pnu, extra) { return vwGet('/ned/data/' + op, Object.assign({ pnu: pnu, numOfRows: 100, pageNo: 1 }, extra || {})); }
  function vwLegendUrl(layer) { return vwUrl('/req/image', { service: 'image', request: 'GetLegendGraphic', format: 'png', type: 'ALL', layer: layer, style: layer }); }

  // 필지 경계(연속지적도) 그리기
  function outline(P) {
    var q = { service: 'data', version: '2.0', request: 'GetFeature', data: 'LP_PA_CBND_BUBUN', geometry: 'true', attribute: 'true', crs: 'EPSG:4326', size: 1, page: 1 };
    if (P.kind === 'parcel' && P.pos) q.geomFilter = 'POINT(' + P.pos.lng.toFixed(7) + ' ' + P.pos.lat.toFixed(7) + ')'; else if (P.pnu) q.attrFilter = 'pnu:=:' + P.pnu; else return;
    vwGet('/req/data', q).then(function (d) {
      if (st.sel !== P) return;
      var f = (((d.response || {}).result || {}).featureCollection || {}).features; if (!f || !f.length) return;
      f = f[0]; P.cad = f.properties || {};
      if (P.cad.pnu && P.cad.pnu !== P.pnu) { P.pnu = P.cad.pnu; if (st.tab === 'parcel' || st.tab === 'price') detail(true); }
      var g = f.geometry || {}, polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      polys.forEach(function (rings) {
        var path = rings.map(function (ring) { return ring.map(function (c) { return new kakao.maps.LatLng(c[1], c[0]); }); });
        var pg = new kakao.maps.Polygon({ path: path.length === 1 ? path[0] : path, strokeWeight: 3, strokeColor: '#B07A1A', strokeOpacity: 0.95, fillColor: '#F2C46B', fillOpacity: 0.2, zIndex: 5 });
        pg.setMap(map); parcelPoly.push(pg);
      });
    }, function () { /* 경계만 못 그릴 뿐 */ });
  }

  // 카카오 지도 바둑판(EPSG:5181 기준)에 맞춰 브이월드 WMS(EPSG:900913) 그림을 돌려 붙인다
  var D2R = Math.PI / 180, GA = 6378137, GF = 1 / 298.257222101, GE2 = GF * (2 - GF), GEP2 = GE2 / (1 - GE2);
  function mArc(p) { var e2 = GE2, e4 = e2 * e2, e6 = e4 * e2; return GA * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * p - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * p) + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * p) - (35 * e6 / 3072) * Math.sin(6 * p)); }
  var M0 = mArc(38 * D2R);
  function tmInv(x, y) { // EPSG:5181(중부원점, GRS80, 가산 200000/500000) → [위도, 경도]
    var e2 = GE2, e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2)), M = M0 + (y - 500000);
    var mu = M / (GA * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 * e2 * e2 / 256));
    var p1 = mu + (3 * e1 / 2 - 27 * Math.pow(e1, 3) / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * Math.pow(e1, 4) / 32) * Math.sin(4 * mu) + (151 * Math.pow(e1, 3) / 96) * Math.sin(6 * mu) + (1097 * Math.pow(e1, 4) / 512) * Math.sin(8 * mu);
    var s = Math.sin(p1), c = Math.cos(p1), tn = Math.tan(p1), C1 = GEP2 * c * c, T1 = tn * tn, N1 = GA / Math.sqrt(1 - e2 * s * s), R1 = GA * (1 - e2) / Math.pow(1 - e2 * s * s, 1.5), D = (x - 200000) / N1;
    var lat = p1 - (N1 * tn / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * GEP2) * Math.pow(D, 4) / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * GEP2 - 3 * C1 * C1) * Math.pow(D, 6) / 720);
    var lon = 127 * D2R + (D - (1 + 2 * T1 + C1) * Math.pow(D, 3) / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * GEP2 + 24 * T1 * T1) * Math.pow(D, 5) / 120) / c;
    return [lat / D2R, lon / D2R];
  }
  function merc(ll) { return [6378137 * ll[1] * D2R, 6378137 * Math.log(Math.tan(Math.PI / 4 + ll[0] * D2R / 2))]; }
  function wmsTiles(urlFn, maxLevel, opacity) {
    return function (x, y, z) {
      var div = document.createElement('div'); div.style.cssText = 'width:256px;height:256px;overflow:hidden;position:relative;pointer-events:none';
      if (z > maxLevel || !vwKey()) return div;
      var res = Math.pow(2, z - 3), sz = 256 * res, x0 = -30000 + x * sz, y0 = -60000 + y * sz;
      var TL = merc(tmInv(x0, y0 + sz)), TR = merc(tmInv(x0 + sz, y0 + sz)), BL = merc(tmInv(x0, y0)), BR = merc(tmInv(x0 + sz, y0));
      var mx0 = Math.min(TL[0], TR[0], BL[0], BR[0]), mx1 = Math.max(TL[0], TR[0], BL[0], BR[0]), my0 = Math.min(TL[1], TR[1], BL[1], BR[1]), my1 = Math.max(TL[1], TR[1], BL[1], BR[1]);
      var e1 = [(TR[0] - TL[0]) / 256, (TR[1] - TL[1]) / 256], e2 = [(BL[0] - TL[0]) / 256, (BL[1] - TL[1]) / 256];
      var s = 256 / Math.hypot(TR[0] - TL[0], TR[1] - TL[1]), W = Math.ceil((mx1 - mx0) * s), H = Math.ceil((my1 - my0) * s);
      var det = e1[0] * e2[1] - e2[0] * e1[1], i00 = e2[1] / det, i01 = -e2[0] / det, i10 = -e1[1] / det, i11 = e1[0] / det, ox = mx0 - TL[0], oy = my1 - TL[1];
      var k = (window.devicePixelRatio || 1) > 1.3 ? 2 : 1;
      var img = new Image(); img.alt = ''; img.decoding = 'async';
      img.style.cssText = 'position:absolute;left:0;top:0;width:' + W + 'px;height:' + H + 'px;max-width:none;transform-origin:0 0;opacity:' + (opacity || 1) + ';transform:matrix(' + [i00 / s, i10 / s, -i01 / s, -i11 / s, i00 * ox + i01 * oy, i10 * ox + i11 * oy].map(function (v) { return v.toFixed(6); }).join(',') + ')';
      img.onerror = function () { img.remove(); };
      img.src = urlFn([mx0, my0, mx1, my1].map(function (v) { return v.toFixed(2); }).join(','), W * k, H * k);
      div.appendChild(img); return div;
    };
  }
  var tilesOk = false;
  function addTilesets() {
    if (tilesOk || !kakao.maps.Tileset || !kakao.maps.Tileset.add) return; tilesOk = true;
    kakao.maps.Tileset.add('GBZONE', new kakao.maps.Tileset({ width: 256, height: 256, getTile: wmsTiles(function (bb, w, h) {
      var ly = 'lt_c_uq111,lt_c_uq112,lt_c_uq113,lt_c_uq114';
      return vwUrl('/req/wms', { service: 'WMS', request: 'GetMap', version: '1.3.0', layers: ly, styles: ly, crs: 'EPSG:900913', bbox: bb, width: w, height: h, format: 'image/png', transparent: 'true', exceptions: 'blank' });
    }, 11, 0.62) }));
    kakao.maps.Tileset.add('GBAGE', new kakao.maps.Tileset({ width: 256, height: 256, getTile: wmsTiles(function (bb, w, h) {
      return vwUrl('/ned/wms/getBuildingAgeWMS', { layers: 'dt_d196', styles: 'dt_d196', crs: 'EPSG:900913', bbox: bb, width: w, height: h, format: 'image/png', transparent: 'true', exceptions: 'blank' });
    }, 4, 0.85) }));
    thTiles(); // 주제 지도의 브이월드 층
  }

  function vwPrep(P, what) {
    var c = el('div', 'prep'), ic = el('div', 'ic'); ic.appendChild(svgUse('i-cadastral')); c.appendChild(ic);
    c.appendChild(el('b', null, (what || '필지 정보') + '는 준비 중입니다'));
    c.appendChild(el('p', null, '국토교통부 브이월드(공간정보 오픈플랫폼) 연결을 마치면 이곳에 아래 내용이 나옵니다. 지금은 카카오 지도에서 찾은 주소만 보여 줍니다.'));
    var ul = el('ul'); ['토지이용계획: 용도지역·지구·구역 전부(포함·저촉·접함)', '토지 명세: 지목·면적·이용상황·지형·도로 접면', '공시가격: 개별공시지가(연도별)·공동주택가격·개별주택가격', '건축물 명세: 주용도·구조·연면적·층수·건폐율·용적률·사용승인일', '소유 변동: 소유 구분·공유인 수·변동 원인·변동일(이름 없음)', '지도에 필지 경계·용도지역·건물 연령 겹쳐 보기'].forEach(function (x) { ul.appendChild(el('li', null, x)); });
    c.appendChild(ul);
    if (P) { var dl = el('dl', 'dl'); dlRow(dl, '지번 주소', P.addr); if (P.road) dlRow(dl, '도로명 주소', P.road); if (P.bjd) dlRow(dl, '법정동 코드', P.bjd); if (P.pnu) dlRow(dl, '필지 고유번호', P.pnu); c.appendChild(dl); }
    return c;
  }
  function dlRow(dl, k, v, small) { dl.appendChild(el('dt', null, k)); var dd = el('dd', null, v == null || v === '' ? '–' : String(v)); if (small) { dd.appendChild(document.createTextNode(' ')); dd.appendChild(el('small', null, small)); } dl.appendChild(dd); return dd; }
  function ymdTxt(s) { s = String(s || '').replace(/[^0-9]/g, ''); return s.length >= 8 ? s.slice(0, 4) + '.' + s.slice(4, 6) + '.' + s.slice(6, 8) : s.length === 6 ? s.slice(0, 4) + '.' + s.slice(4, 6) : s; }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : null; }
  function secCard(body, title, sub) { var sec = el('section', 'sec'), h = el('h3', null, title); if (sub) h.appendChild(el('small', null, sub)); sec.appendChild(h); var hold = el('div'); hold.appendChild(el('div', 'sk')); sec.appendChild(hold); body.appendChild(sec); return { sec: sec, hold: hold, h: h }; }
  function failNote(hold, e) { clear(hold); hold.appendChild(el('p', 'note', '불러오지 못했습니다(' + (e && e.message ? e.message : '브이월드 응답 없음') + '). 잠시 뒤 다시 열어 보세요.')); }
  var ZONE_ORDER = /^(제[12]종전용주거|제[123]종일반주거|준주거|중심상업|일반상업|근린상업|유통상업|전용공업|일반공업|준공업|보전녹지|생산녹지|자연녹지|보전관리|생산관리|계획관리|농림|자연환경보전)지역$|^(도시|관리)지역$/;
  function parcelTab(P, body, my) {
    if (!vwKey()) { body.appendChild(vwPrep(P)); return; }
    if (!P.pnu) {
      if (P.site && P.site.masked) { var em = el('div', 'ls-empty'); em.appendChild(el('b', null, '이 거래 묶음은 필지를 하나로 정할 수 없습니다')); em.appendChild(document.createTextNode('국토교통부가 지번을 일부만 공개(' + (P.site.jibun || '지번 없음') + ')해 어느 필지인지 알 수 없습니다. 지도에서 궁금한 필지를 직접 누르면 그 필지의 정보가 나옵니다.')); body.appendChild(em); return; }
      body.appendChild(el('div', 'sk')); return;
    }
    var pnu = P.pnu;
    var a = secCard(body, '토지 명세', '토지특성·토지대장');
    Promise.all([vwData('getLandCharacteristics', pnu, { numOfRows: 30 }).catch(function () { return null; }), vwData('ladfrlList', pnu).catch(function () { return null; })]).then(function (x) {
      if (my !== detSeq) return; clear(a.hold);
      if (!x[0] && !x[1]) { failNote(a.hold); return; }
      var rows = x[0] ? vwRows(x[0]) : [], lf = x[1] ? vwRows(x[1])[0] : null;
      rows.sort(function (p, q) { return (+q.stdrYear || 0) - (+p.stdrYear || 0); });
      var r = rows[0];
      if (!r && !lf) { a.hold.appendChild(el('p', 'note', '브이월드에 이 필지(고유번호 ' + pnu + ')의 토지 정보가 없습니다.')); return; }
      var dl = el('dl', 'dl'), ar = num((r && r.lndpclAr) || (lf && lf.lndpclAr));
      dlRow(dl, '지목', (r && r.lndcgrCodeNm) || (lf && lf.lndcgrCodeNm));
      dlRow(dl, '면적', ar != null ? fmt(ar, ar < 100 ? 1 : 0) + '㎡' : '–', ar != null ? fmt(ar / PY, 1) + '평' : '');
      if (r) {
        dlRow(dl, '용도지역', [r.prposArea1Nm, r.prposArea2Nm].filter(function (v) { return v && v !== '지정되지않음'; }).join(' · '));
        dlRow(dl, '이용상황', r.ladUseSittnNm);
        dlRow(dl, '지형', [r.tpgrphHgCodeNm, r.tpgrphFrmCodeNm].filter(Boolean).join(' · '));
        dlRow(dl, '도로 접면', r.roadSideCodeNm);
        var pc = num(r.pblntfPclnd); if (pc) dlRow(dl, '개별공시지가', fmt(pc) + '원/㎡', (r.stdrYear || '') + '년' + (ar ? ' · 필지 전체 ' + wonL(pc * ar) : ''));
      }
      if (lf) { dlRow(dl, '대장 구분', lf.regstrSeCodeNm); dlRow(dl, '소유 구분', lf.posesnSeCodeNm, lf.cnrsPsnCo ? '공유인 ' + lf.cnrsPsnCo + '명' : ''); if (lf.ladFrtlScNm) dlRow(dl, '축척', lf.ladFrtlScNm); }
      dlRow(dl, '고유번호', pnu);
      a.hold.appendChild(dl);
      a.sec.appendChild(el('p', 'src', '자료: 국토교통부 브이월드 「토지특성정보」·「토지임야정보」' + (r && r.lastUpdtDt ? '(자료 기준 ' + ymdTxt(r.lastUpdtDt) + ')' : '') + ' · 화면에서 불러와 보여 주기만 함'));
    });
    var b = secCard(body, '토지이용계획', '용도지역·지구·구역 전부');
    vwData('getLandUseAttr', pnu, { numOfRows: 200 }).then(function (d) {
      if (my !== detSeq) return; clear(b.hold);
      var rows = vwRows(d);
      if (!rows.length) { b.hold.appendChild(el('p', 'note', '등록된 지역·지구 정보가 없습니다.')); return; }
      var grp = { '포함': [], '저촉': [], '접함': [] }, other = [];
      rows.forEach(function (r) { var k = r.cnflcAtNm || ({ 1: '포함', 2: '저촉', 3: '접함' })[r.cnflcAt] || ''; (grp[k] || other).push(r); });
      [['포함', ''], ['저촉', 'j'], ['접함', 'n']].forEach(function (g) {
        var arr = grp[g[0]]; if (!arr.length) return;
        arr.sort(function (p, q) { return (ZONE_ORDER.test(q.prposAreaDstrcCodeNm) ? 1 : 0) - (ZONE_ORDER.test(p.prposAreaDstrcCodeNm) ? 1 : 0); });
        b.hold.appendChild(el('p', 'near-g', g[0] + ' ' + arr.length + '건'));
        var pl = el('div', 'pills'); arr.forEach(function (r) { var p = el('span', 'pill'); p.appendChild(el('i', g[1], g[0])); p.appendChild(document.createTextNode(r.prposAreaDstrcCodeNm || '명칭 미제공 지정')); if (!r.prposAreaDstrcCodeNm && r.prposAreaDstrcCode) p.title = '원자료에 명칭 없이 지정 코드(' + r.prposAreaDstrcCode + ')만 있음 — 토지이음에서 확인'; if (ZONE_ORDER.test(r.prposAreaDstrcCodeNm)) p.style.fontWeight = '700'; pl.appendChild(p); }); b.hold.appendChild(pl);
      });
      if (other.length) { var pl2 = el('div', 'pills'); other.forEach(function (r) { pl2.appendChild(el('span', 'pill', r.prposAreaDstrcCodeNm || '')); }); b.hold.appendChild(pl2); }
      b.sec.appendChild(el('p', 'src', '자료: 국토교통부 브이월드 「토지이용계획정보」 · 포함=필지 전체가 들어감, 저촉=필지 일부가 걸침, 접함=맞닿음 · 법적 효력은 토지이용계획확인서(토지이음)로 확인'));
    }, function (e) { if (my === detSeq) failNote(b.hold, e); });
    var c = secCard(body, '건축물 명세', '건축물대장 표제부 성격');
    vwData('getBuildingUse', pnu, { numOfRows: 100 }).then(function (d) {
      if (my !== detSeq) return; clear(c.hold);
      var rows = vwRows(d).sort(function (p, q) { return (num(q.buldTotar) || 0) - (num(p.buldTotar) || 0); });
      if (!rows.length) { c.hold.appendChild(el('p', 'note', '이 필지에 등록된 건축물 정보가 없습니다.')); return; }
      if (rows.length > 1) c.hold.appendChild(el('p', 'note', '건물 ' + rows.length + '동 · 연면적 큰 순'));
      rows.slice(0, 30).forEach(function (r) {
        var cd = el('div', 'card'), h = el('h4'); h.appendChild(el('span', null, [r.buldNm, r.buldDongNm].filter(Boolean).join(' ') || r.mainPrposCodeNm || '건물'));
        var ud = String(r.useConfmDe || '').replace(/[^0-9]/g, ''), age = ud.length >= 4 ? Math.max(0, Math.floor(lastYm() / 100 || new Date().getFullYear()) - +ud.slice(0, 4)) : null;
        if (age != null) { var tg = el('span', 'tag age', age + '년'); tg.style.setProperty('--ac', ageColor(age)[0]); tg.style.color = ageColor(age)[1]; h.appendChild(tg); }
        cd.appendChild(h);
        var dl = el('dl', 'dl');
        dlRow(dl, '주용도', [r.mainPrposCodeNm, r.detailPrposCodeNm].filter(Boolean).join(' · '));
        if (r.strctCodeNm) dlRow(dl, '구조', r.strctCodeNm);
        var ta = num(r.buldTotar), ba = num(r.buldBildngAr), pa = num(r.buldPlotAr);
        if (ta) dlRow(dl, '연면적', fmt(ta, 1) + '㎡', fmt(ta / PY, 1) + '평');
        if (ba) dlRow(dl, '건축면적', fmt(ba, 1) + '㎡');
        if (pa) dlRow(dl, '대지면적', fmt(pa, 1) + '㎡');
        if (num(r.btlRt) || num(r.measrmtRt)) dlRow(dl, '건폐율·용적률', (num(r.btlRt) != null ? fmt(num(r.btlRt), 2) + '%' : '–') + ' · ' + (num(r.measrmtRt) != null ? fmt(num(r.measrmtRt), 2) + '%' : '–'));
        if (num(r.groundFloorCo) != null || num(r.undgrndFloorCo) != null) dlRow(dl, '층수', '지상 ' + (num(r.groundFloorCo) || 0) + '층 · 지하 ' + (num(r.undgrndFloorCo) || 0) + '층');
        if (num(r.buldHg)) dlRow(dl, '높이', fmt(num(r.buldHg), 1) + 'm');
        if (r.prmisnDe) dlRow(dl, '허가일', ymdTxt(r.prmisnDe));
        if (r.useConfmDe) dlRow(dl, '사용승인일', ymdTxt(r.useConfmDe));
        cd.appendChild(dl); c.hold.appendChild(cd);
      });
      c.sec.appendChild(el('p', 'src', '자료: 국토교통부 브이월드 「용도별건물정보」(건축물대장 기반) · 건물 연령은 사용승인일부터 ' + Math.floor(lastYm() / 100) + '년까지'));
    }, function (e) { if (my === detSeq) failNote(c.hold, e); });
    var o = secCard(body, '소유 구분과 소유권 변동', '이름 없이 구분·원인·날짜만');
    vwData('getPossessionAttr', pnu, { numOfRows: 1000 }).then(function (d) {
      if (my !== detSeq) return; clear(o.hold);
      var rows = vwRows(d), total = vwTotal(d);
      if (!rows.length) { o.hold.appendChild(el('p', 'note', '등록된 소유 정보가 없습니다.')); return; }
      var unit = rows.some(function (r) { return r.buldHoNm || (r.agbldgSn && r.agbldgSn !== '0000'); });
      var cnt = function (k) { var m = {}; rows.forEach(function (r) { var v = r[k] || '(없음)'; m[v] = (m[v] || 0) + 1; }); return Object.keys(m).map(function (x) { return [x, m[x]]; }).sort(function (p, q) { return q[1] - p[1]; }); };
      var dts = rows.map(function (r) { return String(r.ownshipChgDe || '').replace(/[^0-9]/g, ''); }).filter(function (x) { return x.length >= 8; }).sort();
      var dl = el('dl', 'dl');
      dlRow(dl, unit ? '소유 정보' : '소유자 수', unit ? fmt(total || rows.length) + '건(집합건물 호별)' : fmt(rows.length) + '명(공유 포함)');
      dlRow(dl, '소유 구분', cnt('posesnSeCodeNm').map(function (x) { return x[0] + ' ' + x[1]; }).join(' · '));
      if (rows.some(function (r) { return r.resdncSeCodeNm; })) dlRow(dl, '거주지 구분', cnt('resdncSeCodeNm').map(function (x) { return x[0] + ' ' + x[1]; }).join(' · '));
      if (dts.length) dlRow(dl, '최근 소유권 변동', ymdTxt(dts[dts.length - 1]), '가장 이른 변동 ' + ymdTxt(dts[0]));
      o.hold.appendChild(dl);
      var cz = cnt('ownshipChgCauseCodeNm'); if (cz.length) {
        o.hold.appendChild(el('p', 'near-g', '변동 원인'));
        var mx = cz[0][1], mini = el('div', 'mini');
        cz.slice(0, 8).forEach(function (x) { var rw = el('div', 'mini-row'); rw.appendChild(el('span', null, x[0])); var bar = el('div', 'bar'), i = el('i'); i.style.width = (x[1] / mx * 100).toFixed(1) + '%'; bar.appendChild(i); rw.appendChild(bar); rw.appendChild(el('em', null, fmt(x[1]) + '건')); mini.appendChild(rw); });
        o.hold.appendChild(mini);
      }
      if (dts.length >= 5) {
        var by = {}; dts.forEach(function (x) { var yv = x.slice(0, 4); by[yv] = (by[yv] || 0) + 1; });
        var ys = Object.keys(by).sort().slice(-15), mx2 = Math.max.apply(null, ys.map(function (yv) { return by[yv]; }));
        o.hold.appendChild(el('p', 'near-g', '연도별 소유권 변동(최근 ' + ys.length + '개 연도)'));
        var mini2 = el('div', 'mini'); ys.forEach(function (yv) { var rw = el('div', 'mini-row'); rw.appendChild(el('span', null, yv + '년')); var bar = el('div', 'bar'), i = el('i'); i.style.width = (by[yv] / mx2 * 100).toFixed(1) + '%'; bar.appendChild(i); rw.appendChild(bar); rw.appendChild(el('em', null, fmt(by[yv]) + '건')); mini2.appendChild(rw); });
        o.hold.appendChild(mini2);
      }
      if (!unit && rows.length <= 30) {
        var tw = el('div', 'tw'), tb = el('table', 'tbl'), tr = el('tr'); ['소유 구분', '거주지', '공유인 수', '변동 원인', '변동일'].forEach(function (x) { tr.appendChild(el('th', null, x)); }); var th = el('thead'); th.appendChild(tr); tb.appendChild(th);
        var tbd = el('tbody'); rows.forEach(function (r) { var x = el('tr'); [r.posesnSeCodeNm, r.resdncSeCodeNm, r.cnrsPsnCo, r.ownshipChgCauseCodeNm, ymdTxt(r.ownshipChgDe)].forEach(function (v) { x.appendChild(el('td', null, v == null ? '' : String(v))); }); tbd.appendChild(x); }); tb.appendChild(tbd); tw.appendChild(tb);
        o.hold.appendChild(el('p', 'near-g', '소유 정보(이름 없음)')); o.hold.appendChild(tw);
      }
      if (total && total > rows.length) o.hold.appendChild(el('p', 'note', '전체 ' + fmt(total) + '건 가운데 앞 ' + fmt(rows.length) + '건으로 센 값입니다.'));
      o.sec.appendChild(el('p', 'src', '자료: 국토교통부 브이월드 「토지소유정보」 · 소유자 이름 등 개인을 알아볼 수 있는 항목은 싣지 않음' + (unit ? ' · 집합건물은 호별 정보를 묶어 개수만 보여 줌' : '')));
    }, function (e) { if (my === detSeq) failNote(o.hold, e); });
  }

  /* 가격 탭: 공시가격(브이월드) + 실거래 기준 참고가(한국부동산원 지수 보정) */
  var HPI = { state: 'idle', regs: [], src: '', base: '', p: null };
  function loadHpi() {
    if (HPI.p) return HPI.p;
    HPI.p = getJSON('../data/rtms/hpi.json').then(function (d) {
      var regs = d.regions || d.series || d.data || (Array.isArray(d) ? d : null);
      if (!regs && d && typeof d === 'object') regs = Object.keys(d).filter(function (k) { return d[k] && d[k].months; }).map(function (k) { return Object.assign({ code: k }, d[k]); });
      HPI.regs = (regs || []).filter(function (r) { return r && r.months && r.values && r.months.length === r.values.length; }).map(function (r) { var mp = {}; r.months.forEach(function (m, i) { if (r.values[i] != null) mp[String(m).replace(/[^0-9]/g, '').slice(0, 6)] = +r.values[i]; }); return { code: String(r.code || r.region_code || ''), name: r.name || r.region || r.region_name || '', level: r.level || '', mp: mp, last: Object.keys(mp).sort().pop() }; });
      HPI.src = d.source || d.src || '한국부동산원 「전국주택가격동향조사」 아파트 매매가격지수(국가통계포털)'; HPI.base = d.base || '';
      HPI.state = HPI.regs.length ? 'ok' : 'missing'; return HPI;
    }, function () { HPI.state = 'missing'; return HPI; });
    return HPI.p;
  }
  function hpiFor(sgg) { // 가장 좁은 지역부터: 시군구 → 시(구가 있는 시) → 시도 → 전국
    var g = sggInfo(sgg) || {}, R = HPI.regs, full = ((g.sido || '') + ' ' + (g.name || '')).trim(), city = (g.name || '').split(' ')[0], r;
    function find(f) { for (var i = 0; i < R.length; i++) if (f(R[i])) return R[i]; return null; }
    if ((r = find(function (x) { return x.code === sgg || (x.name && (x.name === full || x.name === g.name)); }))) return { r: r, lv: g.name };
    if (city && city !== g.name && (r = find(function (x) { return x.code === sgg.slice(0, 4) + '0' || x.name === (g.sido + ' ' + city) || x.name === city; }))) return { r: r, lv: city };
    if ((r = find(function (x) { return x.code === sgg.slice(0, 2) || x.name === g.sido; }))) return { r: r, lv: g.sido };
    if ((r = find(function (x) { return x.code === '00' || x.name === '전국'; }))) return { r: r, lv: '전국' };
    return null;
  }
  function priceTab(P, body, my) {
    var s = P.site, t = s ? s.t : '';
    // (가) 공시가격
    var a = secCard(body, '공시가격(국토교통부)', '');
    if (!vwKey()) { clear(a.hold); a.hold.appendChild(vwPrep(null, '공시가격')); }
    else if (!P.pnu) { clear(a.hold); a.hold.appendChild(el('p', 'note', s && s.masked ? '지번이 일부만 공개되어 필지를 정할 수 없어 공시가격을 불러오지 않습니다. 지도에서 필지를 누르면 그 필지의 공시가격이 나옵니다.' : '필지 고유번호를 찾는 중입니다.')); }
    else {
      var jobs = [vwData('getIndvdLandPriceAttr', P.pnu, { numOfRows: 100 }).catch(function () { return null; })];
      var apt = !s || /^(apt|rh|apt_silv|apt_rent|rh_rent)$/.test(t), house = !s || /^(sh|sh_rent)$/.test(t);
      var yr = String(Math.floor(lastYm() / 100) || new Date().getFullYear());
      if (apt) jobs.push(vwData('getApartHousingPriceAttr', P.pnu, { numOfRows: 1000, stdrYear: yr }).then(function (d) { return vwRows(d).length ? d : vwData('getApartHousingPriceAttr', P.pnu, { numOfRows: 1000, stdrYear: String(+yr - 1) }); }).catch(function () { return null; })); else jobs.push(Promise.resolve(null));
      if (house) jobs.push(vwData('getIndvdHousingPriceAttr', P.pnu, { numOfRows: 100 }).catch(function () { return null; })); else jobs.push(Promise.resolve(null));
      Promise.all(jobs).then(function (x) {
        if (my !== detSeq) return; clear(a.hold);
        var any = false;
        var lp = x[0] ? vwRows(x[0]).map(function (r) { return { y: +r.stdrYear, v: num(r.pblntfPclnd), de: r.pblntfDe }; }).filter(function (r) { return r.y && r.v; }).sort(function (p, q) { return p.y - q.y; }) : [];
        if (lp.length) {
          any = true; var L = lp[lp.length - 1], c = el('div', 'card'); c.appendChild(el('h4', null, '개별공시지가'));
          var bv = el('div', 'bigv', fmt(L.v) + '원/㎡'); bv.appendChild(el('small', null, L.y + '년 기준' + (S.p33 ? ' · 3.3㎡당 ' + fmt(L.v * PY) + '원' : ''))); c.appendChild(bv);
          if (lp.length > 1) { var mini = el('div', 'mini'), mx = Math.max.apply(null, lp.map(function (r) { return r.v; })); lp.slice(-12).forEach(function (r) { var rw = el('div', 'mini-row'); rw.appendChild(el('span', null, r.y + '년')); var bar = el('div', 'bar'), i = el('i'); i.style.width = (r.v / mx * 100).toFixed(1) + '%'; bar.appendChild(i); rw.appendChild(bar); rw.appendChild(el('em', null, fmt(r.v))); mini.appendChild(rw); }); c.appendChild(mini);
            var f0 = lp[Math.max(0, lp.length - 11)], ch = (L.v / f0.v - 1) * 100; c.appendChild(el('p', 'note', f0.y + '년 ' + fmt(f0.v) + '원에서 ' + L.y + '년 ' + fmt(L.v) + '원으로 ' + fmt(Math.abs(ch), 1) + '% ' + (ch >= 0 ? '올랐습니다' : '내렸습니다') + '(원/㎡).')); }
          a.hold.appendChild(c);
        }
        var ap = x[1] ? vwRows(x[1]) : [];
        if (ap.length) {
          any = true; var by = {}; ap.forEach(function (r) { var ar = num(r.prvuseAr), v = num(r.pblntfPc); if (!ar || !v) return; var k = Math.round(ar); (by[k] = by[k] || []).push(v); });
          var c2 = el('div', 'card'); c2.appendChild(el('h4', null, '공동주택가격(' + (ap[0].stdrYear || '') + '년)'));
          var tw = el('div', 'tw'), tb = el('table', 'tbl'), tr = el('tr'); ['전용면적', '호 수', '가장 낮음', '중위', '가장 높음'].forEach(function (h, i) { tr.appendChild(el('th', i ? 'r' : null, h)); }); var th = el('thead'); th.appendChild(tr); tb.appendChild(th);
          var tbd = el('tbody'); Object.keys(by).map(Number).sort(function (p, q) { return p - q; }).forEach(function (k) { var v = by[k].sort(function (p, q) { return p - q; }), x2 = el('tr'); [k + '㎡' + (S.a_py ? ' (' + fmt(k / PY, 0) + '평)' : ''), fmt(v.length), wonL(v[0]), wonL(median(v)), wonL(v[v.length - 1])].forEach(function (z, i) { x2.appendChild(el('td', i ? 'r' : null, z)); }); tbd.appendChild(x2); });
          tb.appendChild(tbd); tw.appendChild(tb); c2.appendChild(tw);
          var tot = vwTotal(x[1]); c2.appendChild(el('p', 'note', '전용면적별로 묶은 값입니다(동·호는 싣지 않음)' + (tot && tot > ap.length ? '. 전체 ' + fmt(tot) + '호 가운데 앞 ' + fmt(ap.length) + '호 기준' : '') + '.'));
          a.hold.appendChild(c2);
        }
        var hp = x[2] ? vwRows(x[2]).map(function (r) { return { y: +r.stdrYear, v: num(r.housePc) }; }).filter(function (r) { return r.y && r.v; }).sort(function (p, q) { return p.y - q.y; }) : [];
        if (hp.length) { any = true; var c3 = el('div', 'card'), L3 = hp[hp.length - 1]; c3.appendChild(el('h4', null, '개별주택가격')); var bv3 = el('div', 'bigv', wonL(L3.v)); bv3.appendChild(el('small', null, L3.y + '년 기준')); c3.appendChild(bv3); if (hp.length > 1) c3.appendChild(el('p', 'note', hp.slice(-6).map(function (r) { return r.y + '년 ' + wonL(r.v); }).join(' · '))); a.hold.appendChild(c3); }
        if (!any) a.hold.appendChild(el('p', 'note', '브이월드에 이 필지의 공시가격 자료가 없습니다.'));
        a.sec.appendChild(el('p', 'src', '자료: 공시가격(국토교통부) — 브이월드 「개별공시지가정보」·「공동주택가격정보」·「개별주택가격정보」 · 매년 1월 1일 기준 공시'));
      });
    }
    // (나) 실거래 기준 참고가
    var b = secCard(body, '실거래 기준 참고가', '지수 보정 · 시세나 예측이 아님');
    var why = !s ? (function () { var m = IDX ? parcelMatches(P).ex.filter(function (x) { return x.t === 'apt'; }) : []; if (m.length === 1) { s = m[0]; return ''; } return '지도에서 누른 필지는 아파트 단지 하나와 맞아야 계산합니다' + (m.length > 1 ? '(같은 지번 단지 ' + m.length + '곳)' : '(같은 지번 아파트 매매 자료 없음)') + '.'; })()
      : t !== 'apt' ? '참고가는 아파트 매매에만 계산합니다(지수가 아파트 매매가격지수라서). 토지·단독·상업·오피스텔·분양권·전월세에는 보여 주지 않습니다.'
      : s.masked ? '지번이 일부만 공개된 거래에는 계산하지 않습니다.' : '';
    if (why) { clear(b.hold); b.hold.appendChild(el('p', 'note', why)); return; }
    loadHpi().then(function () {
      if (my !== detSeq) return; clear(b.hold);
      var C = s.C, y1 = addMonths(lastYm(), -11) * 100 + 1, rows = s.d.filter(function (r) { return !r[C.cancel] && r[C.ymd] >= y1 && r[C.price]; });
      var by = {}; rows.forEach(function (r) { var k = bandKey(s, r); (by[k] = by[k] || []).push(r); });
      var ks = Object.keys(by).filter(function (k) { return by[k].length >= 3; }).sort(function (p, q) { return by[q].length - by[p].length; });
      if (!ks.length) { b.hold.appendChild(el('p', 'note', '최근 12개월(' + ymL(addMonths(pe, -11)) + '~' + ymL(pe) + ') 같은 전용면적 거래가 3건 이상인 면적이 없어 계산하지 않습니다(거래가 드문 단지).')); return; }
      if (HPI.state !== 'ok') { b.hold.appendChild(el('p', 'note', '한국부동산원 아파트 매매가격지수 자료를 준비하고 있습니다. 자료가 들어오면 같은 면적 최근 거래를 지금 시점 지수로 맞춘 참고가가 여기에 나옵니다.')); return; }
      var hr = hpiFor(s.sgg); if (!hr) { b.hold.appendChild(el('p', 'note', '이 지역에 맞는 매매가격지수를 찾지 못해 계산하지 않습니다.')); return; }
      var I = hr.r, Ilast = I.mp[I.last];
      ks.slice(0, 4).forEach(function (k) {
        var used = [], skip = 0;
        by[k].forEach(function (r) { var m = String(r[C.ymd]).slice(0, 6), iv = I.mp[m]; if (!iv) { skip++; return; } used.push({ r: r, iv: iv, adj: r[C.price] * Ilast / iv }); });
        var cd = el('div', 'card'); cd.appendChild(el('h4', null, bandLabel(s, k)));
        if (used.length < 3) { cd.appendChild(el('p', 'note', '지수가 있는 달의 거래가 ' + used.length + '건뿐이라 계산하지 않습니다.')); b.hold.appendChild(cd); return; }
        var ref = median(used.map(function (u) { return u.adj; })), raw = median(used.map(function (u) { return u.r[C.price]; }));
        var bv = el('div', 'bigv', man(rnd(ref, -1) || ref)); bv.appendChild(el('small', null, '참고가 · 거래 ' + used.length + '건')); cd.appendChild(bv);
        cd.appendChild(el('div', 'formula', '참고가 = 중위값{ 거래금액 × (최근 지수 ÷ 거래한 달 지수) }\n최근 지수: ' + I.name + ' ' + ymL(I.last) + ' ' + fmt(Ilast, 1) + (HPI.base ? ' (' + HPI.base + ')' : '') + ' · 보정 전 중위 거래금액 ' + man(raw)));
        var tw = el('div', 'tw'), tb = el('table', 'tbl'), tr = el('tr'); ['계약일', '층', '거래금액', '그 달 지수', '보정 금액'].forEach(function (h, i) { tr.appendChild(el('th', i > 1 ? 'r' : null, h)); }); tb.style.fontSize = '0.76rem'; var th = el('thead'); th.appendChild(tr); tb.appendChild(th);
        var tbd = el('tbody'); used.forEach(function (u) { var x = el('tr'); [ymdS(u.r[C.ymd]), C.floor != null ? (u.r[C.floor] == null ? '' : u.r[C.floor] + '층') : '', manS(u.r[C.price]), fmt(u.iv, 1), manS(Math.round(u.adj))].forEach(function (z, i) { x.appendChild(el('td', i > 1 ? 'r' : null, z)); }); tbd.appendChild(x); }); tb.appendChild(tbd); tw.appendChild(tb); cd.appendChild(tw);
        if (skip) cd.appendChild(el('p', 'note', '지수가 아직 없는 달의 거래 ' + skip + '건은 뺐습니다.'));
        b.hold.appendChild(cd);
      });
      b.sec.appendChild(el('p', 'src', '지수: ' + HPI.src + ' · ' + hr.lv + ' 지수 사용 · 최근 12개월 같은 전용면적(반올림 ㎡) 해제되지 않은 거래 3건 이상일 때만 계산 · 시세·감정가·예측이 아닌 참고값'));
    });
  }

  /* ───────── 13. 생활정보(data/poi, 공공데이터) ───────── */
  var POI_BASE = '../data/poi/', PIX = null, PIXS = 'idle', PIXP = null, PF = {};
  var CATMAP = [
    [/subway|metro|지하철|도시철도|전철/i, 'c-subway', '#2B6CB0'], [/rail|train|철도|기차|ktx/i, 'c-rail', '#1F5C99'], [/bus|버스/i, 'c-bus', '#3A7BD5'], [/air|공항|터미널/i, 'c-air', '#4A6FA5'],
    [/kinder|유치원|어린이집|daycare/i, 'c-kinder', '#3E9B76'], [/univ|대학/i, 'c-univ', '#2E7D5B'], [/acad|학원/i, 'c-school', '#5AA889'], [/school|학교|초등|중학|고등/i, 'c-school', '#2F8F6B'],
    [/pharm|약국/i, 'c-pharm', '#C0392B'], [/hosp|clinic|병원|의원|의료/i, 'c-hosp', '#D0453A'],
    [/mart|market|마트|시장|슈퍼|대규모점포/i, 'c-mart', '#B7791F'], [/conv|편의점/i, 'c-conv', '#C58B2A'], [/cafe|카페|커피/i, 'c-cafe', '#8B5E3C'], [/food|rest|음식|식당/i, 'c-food', '#D07A2D'], [/bank|은행|금융/i, 'c-bank', '#7A6A2E'],
    [/parking|주차/i, 'c-parking', '#5A6B7B'], [/park|공원|녹지/i, 'c-park', '#3C8D40'], [/library|도서관/i, 'c-library', '#6B5BA8'], [/sport|체육/i, 'c-sport', '#4F7F8F'], [/culture|문화|공연|박물관|미술관/i, 'c-culture', '#8A5BA8'],
    [/gov|pub|관공서|행정|주민센터|청사/i, 'c-pub', '#6A5ACD']
  ];
  var GROUPS = ['교통', '교육', '생활', '의료', '공공'], GCOL = { '교통': '#2B6CB0', '교육': '#2F8F6B', '생활': '#B7791F', '의료': '#C0392B', '공공': '#6B5BA8' };
  var DENSE = /bus|버스|food|음식|cafe|카페|conv|편의점|store|상가|hosp|의원|pharm|약국|parking|주차|acad|학원/i;
  function catInfo(k) {
    var c = PIX && PIX.cats[k] || {}, s = k + ' ' + (c.name || ''), m = null;
    for (var i = 0; i < CATMAP.length; i++) if (CATMAP[i][0].test(s)) { m = CATMAP[i]; break; }
    return { k: k, nm: c.name || k, g: c.group || '생활', ic: m ? m[1] : 'c-dot', c: m ? m[2] : (GCOL[c.group] || '#5A6B7B'), dense: DENSE.test(s), src: c.src || '', asof: c.asof || '', files: c.files || 'sgg' };
  }
  function loadPoiIndex() {
    if (PIXP) return PIXP;
    PIXP = getJSON(POI_BASE + 'index.json').then(function (d) { PIX = d; PIX.cats = PIX.cats || {}; PIX.sgg = PIX.sgg || {}; PIXS = 'ok'; return d; }, function () { PIXS = 'missing'; return null; });
    return PIXP;
  }
  var PFR = {}; // 다 받은 파일(바로 쓰기)
  function poiPath(cat, sgg) { var ci = catInfo(cat); if (ci.files !== 'all' && !(PIX.sgg[sgg] && PIX.sgg[sgg][cat])) return null; return ci.files === 'all' ? cat + '/all.json' : cat + '/' + sgg + '.json'; }
  function poiFile(cat, sgg) {
    var path = poiPath(cat, sgg);
    if (!path) return Promise.resolve([]);
    if (PF[path]) return PF[path];
    PF[path] = getJSON(POI_BASE + path).then(function (d) {
      var c = {}; (d.cols || []).forEach(function (x, i) { c[x] = i; });
      // 상가 분류처럼 주소를 줄여 둔 파일(index.json cats.<분류>.addr === 'short')은 시군구 이름을 앞에 붙여 전체 주소로
      var pre = (PIX.cats[cat] || {}).addr === 'short' && sgg && PIX.sgg[sgg] && PIX.sgg[sgg].n ? PIX.sgg[sgg].n + ' ' : '';
      PFR[path] = (d.rows || []).map(function (r) { var a = c.addr != null ? r[c.addr] : ''; return { cat: cat, g: c.sgg != null ? String(r[c.sgg] || '') : (sgg || ''), n: r[c.name], lat: +r[c.lat], lng: +r[c.lng], sub: c.sub != null ? r[c.sub] : '', addr: a && pre && a.indexOf(pre.trim()) !== 0 ? pre + a : a, lv: c.level != null ? r[c.level] : '', line: c.line != null ? r[c.line] : '' }; }).filter(function (p) { return isFinite(p.lat) && isFinite(p.lng); });
      return PFR[path];
    }, function () { PFR[path] = []; return []; });
    return PF[path];
  }
  function poiRowsNow(cat, sggs) { // 받아 둔 것만 바로 돌려주고, 없는 파일은 받기 시작(받으면 다시 그림)
    var ci = catInfo(cat), paths = ci.files === 'all' ? [cat + '/all.json'] : sggs.map(function (g) { return poiPath(cat, g); }).filter(Boolean), out = [], miss = false;
    paths.forEach(function (p) { if (PFR[p]) out = out.concat(PFR[p]); else { miss = true; poiFile(cat, ci.files === 'all' ? null : p.split('/')[1].replace('.json', '')).then(function () { rerender(); }); } });
    return miss && !out.length ? null : out;
  }
  function poiSggNear(lat, lng, km, max) {
    var out = [];
    Object.keys(PIX.sgg).forEach(function (k) { var c = PIX.sgg[k].c; if (!c) return; var d = haversine(lat, lng, c[0], c[1]); if (d <= km * 1000) out.push([k, d]); });
    out.sort(function (a, b) { return a[1] - b[1]; }); return out.slice(0, max).map(function (x) { return x[0]; });
  }
  function poiRows(cat, sggs) { var ci = catInfo(cat); return (ci.files === 'all' ? poiFile(cat) : Promise.all(sggs.map(function (g) { return poiFile(cat, g); })).then(function (a) { return [].concat.apply([], a); })); }
  var ipop = null;
  function infoPop(pos, title, lines, src, act) {
    if (ipop) ipop.setMap(null);
    var d = el('div', 'ipop'), x = btn('x', null, 'i-close', '닫기'); x.addEventListener('click', function () { ipop.setMap(null); }); d.appendChild(x);
    d.appendChild(el('b', null, title)); lines.filter(Boolean).forEach(function (l) { d.appendChild(el('span', null, l)); });
    if (src) { var s2 = el('span', null, src); s2.style.fontSize = '11px'; s2.style.marginTop = '4px'; d.appendChild(s2); }
    if (act) d.appendChild(placeActs(title, pos));
    ['pointerdown', 'touchstart', 'dblclick'].forEach(function (ev) { d.addEventListener(ev, function (e) { e.stopPropagation(); }); });
    ipop = new kakao.maps.CustomOverlay({ position: LL(pos), content: d, yAnchor: 1, zIndex: 4000, clickable: true }); ipop.setMap(map);
  }
  function poiOn() { return PIXS === 'ok' ? Object.keys(S.poi).filter(function (k) { return S.poi[k] && PIX.cats[k]; }) : []; }
  // 지역 안 생활시설 수(생활정보 목록의 시군구별 수를 더함, 한 번 셈해 둠)
  var POC = {};
  function poiCount(code, cats) {
    var key = cats.join() + '|' + code; if (POC[key]) return POC[key];
    var n = 0, by = {};
    Object.keys(PIX.sgg).forEach(function (k) { if (code && k.indexOf(code) !== 0) return; cats.forEach(function (c) { var v = +(PIX.sgg[k][c] || 0); if (v) { n += v; by[c] = (by[c] || 0) + v; } }); });
    var ks = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; });
    return (POC[key] = { n: n, by: by, t: ks.slice(0, 4).map(function (c) { return catInfo(c).nm + ' ' + fmt(by[c]); }).join(', ') + (ks.length > 4 ? ' 등 ' + ks.length + '종' : '') });
  }
  var GPRI = { '교통': 5, '교육': 4, '의료': 3, '공공': 2, '생활': 1 };
  var PGC = { k: '', cells: null };
  // 생활정보: 시도·시군구 단계는 지역 원(drawSido·drawSgg), 5~8단계는 칸마다 개수 원, 4 이하는 종류별 아이콘(같은 칸은 묶음)
  function drawPoi() {
    var on = poiOn(); if (!on.length) return;
    var L = map.getLevel(); if (L >= 9) return;
    var b = map.getBounds(), c = center(), sggs = poiSggNear(c.lat, c.lng, L <= 3 ? 15 : L <= 5 ? 25 : 40, isPhone() ? 3 : 4).filter(inScope);
    if (L >= 5) { poiCells(on, sggs, L, b); return; }
    var proj = map.getProjection(), many = on.length > 3, W = many ? 40 : 34, cell = {};
    on.forEach(function (cat) {
      var rows = poiRowsNow(cat, sggs); if (!rows) return;
      rows.forEach(function (p) {
        if ((st.reg && p.g && !inScope(p.g)) || !inB(b, p, 0.05)) return;
        var pt = proj.containerPointFromCoords(new kakao.maps.LatLng(p.lat, p.lng)), k = Math.floor(pt.x / W) + ',' + Math.floor(pt.y / W) + (many ? '' : '|' + cat);
        (cell[k] = cell[k] || []).push(p);
      });
    });
    var ks = Object.keys(cell);
    if (ks.length > 300) { ks.sort(function (x, y) { return (GPRI[catInfo(cell[y][0].cat).g] || 0) - (GPRI[catInfo(cell[x][0].cat).g] || 0) || cell[y].length - cell[x].length; }); ks = ks.slice(0, 300); } // 너무 많으면 교통·교육·의료 먼저
    ks.forEach(function (k) {
      var arr = cell[k], by = {}; arr.forEach(function (p) { by[p.cat] = (by[p.cat] || 0) + 1; });
      var cats = Object.keys(by).sort(function (x, y) { return by[y] - by[x] || (GPRI[catInfo(y).g] || 0) - (GPRI[catInfo(x).g] || 0); }), ci = catInfo(cats[0]), p = arr.filter(function (q) { return q.cat === cats[0]; })[0];
      put('po|' + cats.join(',') + '|' + p.lat + ',' + p.lng, p, arr.length + '|' + p.n, function () {
        var d = el('div', 'pi' + (arr.length > 1 ? ' n' : '') + (cats.length > 1 ? ' mx' : '')); d.style.setProperty('--c', ci.c); d.appendChild(svgUse(ci.ic)); if (arr.length > 1) d.appendChild(el('span', null, String(arr.length)));
        d.title = arr.length > 1 ? cats.map(function (x) { return catInfo(x).nm + ' ' + by[x]; }).join(', ') + ' · 누르면 확대' : ci.nm + ' · ' + p.n;
        d.addEventListener('click', function (e) {
          e.stopPropagation();
          if (arr.length > 1 && map.getLevel() > 1) { map.setLevel(map.getLevel() - 1, { anchor: new kakao.maps.LatLng(p.lat, p.lng) }); return; }
          if (arr.length > 1) { infoPop(p, '생활시설 ' + arr.length + '곳', arr.slice(0, 8).map(function (q) { return catInfo(q.cat).nm + ' · ' + q.n; }).concat(arr.length > 8 ? ['외 ' + (arr.length - 8) + '곳'] : []), '자료: 공공데이터포털 생활정보(종류별 출처는 주변 탭)'); return; }
          infoPop(p, p.n, [ci.nm + (p.sub ? ' · ' + p.sub : '') + (p.line ? ' · ' + p.line : ''), p.addr], '자료: ' + ci.src + (ci.asof ? '(' + ci.asof + ' 기준)' : ''), true);
        });
        return d;
      }, 50, 0.5);
    });
  }
  // 5~8단계: 켠 생활정보를 위경도 칸(화면 약 60px)으로 묶어 개수 원으로(같은 단계·같은 시군구면 한 번만 셈)
  function poiCells(on, sggs, L, b) {
    var key = on.join() + '|' + sggs.join() + '|' + L + '|' + st.reg, cells = null;
    if (PGC.k === key) cells = PGC.cells;
    else {
      var w = $('#map').clientWidth || 800, h = $('#map').clientHeight || 600, ne = b.getNorthEast(), sw = b.getSouthWest(), miss = false;
      var cpx = L >= 6 ? 96 : 72, dLng = (ne.getLng() - sw.getLng()) / w * cpx, dLat = (ne.getLat() - sw.getLat()) / h * cpx; // 거래 표지를 가리지 않게 칸을 넉넉히
      cells = {};
      on.forEach(function (cat) {
        var rows = poiRowsNow(cat, sggs); if (!rows) { miss = true; return; }
        rows.forEach(function (p) {
          if (st.reg && p.g && !inScope(p.g)) return;
          var k = Math.floor(p.lat / dLat) + ',' + Math.floor(p.lng / dLng), x = cells[k] || (cells[k] = { k: k, n: 0, lat: 0, lng: 0, by: {} });
          x.n++; x.lat += p.lat; x.lng += p.lng; x.by[cat] = (x.by[cat] || 0) + 1;
        });
      });
      Object.keys(cells).forEach(function (k) { var x = cells[k]; x.lat /= x.n; x.lng /= x.n; });
      if (!miss) PGC = { k: key, cells: cells };
    }
    var vis = Object.keys(cells).map(function (k) { return cells[k]; }).filter(function (x) { return inB(b, x, 0.05); });
    vis.sort(function (x, y) { return y.n - x.n; }); vis = vis.slice(0, isPhone() ? 40 : 80);
    var mx = Math.max.apply(null, vis.map(function (x) { return x.n; }).concat([1]));
    vis.forEach(function (x) {
      var d = Math.round(26 + 12 * Math.sqrt(x.n / mx)), ks = Object.keys(x.by).sort(function (a, b2) { return x.by[b2] - x.by[a]; });
      var t = '생활시설 ' + fmt(x.n) + '곳: ' + ks.slice(0, 5).map(function (c2) { return catInfo(c2).nm + ' ' + fmt(x.by[c2]); }).join(', ') + (ks.length > 5 ? ' 등' : '') + ' · 누르면 확대';
      put('pc|' + L + '|' + x.k, x, x.n + '|' + d, function () { var nd = satNode('po', x.n, d, t, function () { map.setLevel(Math.max(1, L - 2), { anchor: new kakao.maps.LatLng(x.lat, x.lng) }); }); nd.classList.add('cell'); return nd; }, 5, 0.5);
    });
  }
  function nearTab(P, body, my) {
    if (!P.pos) { body.appendChild(el('p', 'note', '위치를 아직 찾지 못했습니다.')); return; }
    var hold = el('div'); hold.appendChild(el('div', 'sk')); hold.appendChild(el('div', 'sk')); body.appendChild(hold);
    loadPoiIndex().then(function () {
      if (my !== detSeq) return; clear(hold);
      if (PIXS !== 'ok') {
        var c = el('div', 'prep'), ic = el('div', 'ic'); ic.appendChild(svgUse('i-poi')); c.appendChild(ic);
        c.appendChild(el('b', null, '주변 생활정보를 준비하고 있습니다'));
        c.appendChild(el('p', null, '공공데이터포털의 역·정류장·학교·병원·약국·마트·편의점·음식점·카페·공원 위치 자료를 전국으로 정리하는 중입니다. 준비되면 가장 가까운 시설과 직선거리, 500m·1km 안 시설 수가 여기에 나옵니다.'));
        hold.appendChild(c); return;
      }
      var sggs = poiSggNear(P.pos.lat, P.pos.lng, 20, 4); if (P.sgg && PIX.sgg[P.sgg] && sggs.indexOf(P.sgg) < 0) sggs.unshift(P.sgg);
      var cats = Object.keys(PIX.cats).sort(function (a, b) { return GROUPS.indexOf(catInfo(a).g) - GROUPS.indexOf(catInfo(b).g); });
      Promise.all(cats.map(function (cat) { return poiRows(cat, sggs).then(function (rows) {
        var best = null, bd = 1e12, n5 = 0, n10 = 0;
        rows.forEach(function (p) { var d = haversine(P.pos.lat, P.pos.lng, p.lat, p.lng); if (d < bd) { bd = d; best = p; } if (d <= 500) n5++; if (d <= 1000) n10++; });
        return { cat: cat, best: best, d: bd, n5: n5, n10: n10 };
      }); })).then(function (res) {
        if (my !== detSeq) return;
        var lines = [], g0 = '';
        var top = res.filter(function (r) { return r.best && r.d <= 3000; });
        var sum = top.filter(function (r) { return r.n10; }).map(function (r) { return catInfo(r.cat).nm + ' ' + r.n10 + '곳'; });
        if (sum.length) lines.push('직선거리 1km 안: ' + sum.slice(0, 8).join(', '));
        var tr = res.filter(function (r) { return r.best && catInfo(r.cat).g === '교통'; }).sort(function (a, b) { return a.d - b.d; })[0];
        if (tr) lines.push('가장 가까운 교통 시설은 ' + tr.best.n + '(' + catInfo(tr.cat).nm + ', 직선거리 ' + distTxt(tr.d) + ')');
        var rb = el('div'); hold.appendChild(rb); if (window.GBR && lines.length) GBR.box(rb, lines, { title: '주변 읽기', into: rb });
        var list = el('div', 'near');
        res.forEach(function (r) {
          var ci = catInfo(r.cat);
          if (ci.g !== g0) { g0 = ci.g; list.appendChild(el('p', 'near-g', g0)); }
          var row = el('div', 'near-row'), ic = el('span', 'ic'); ic.style.setProperty('--c', ci.c); ic.appendChild(svgUse(ci.ic)); row.appendChild(ic);
          row.appendChild(el('b', null, ci.nm));
          var em = el('em');
          if (r.best && r.d <= 5000) {
            row.appendChild(el('span', null, '가장 가까운 곳 ' + r.best.n + (r.best.sub && !/^\d+$/.test(r.best.sub) ? ' · ' + r.best.sub : '')));
            em.appendChild(el('b', null, '직선거리 ' + distTxt(r.d))); em.appendChild(el('br')); em.appendChild(document.createTextNode('500m ' + r.n5 + ' · 1km ' + r.n10 + '곳'));
            row.style.cursor = 'pointer'; row.title = '지도에서 보기';
            row.addEventListener('click', function () { map.panTo(new kakao.maps.LatLng(r.best.lat, r.best.lng)); infoPop(r.best, r.best.n, [ci.nm + (r.best.sub ? ' · ' + r.best.sub : ''), r.best.addr, '직선거리 ' + distTxt(r.d)], '자료: ' + ci.src, true); });
          } else {
            var gap = (PIX.cats[r.cat] || {}).gaps; // 원자료에 이 시군구 자료가 거의 없는 분류(예: 버스정류장)는 '없음'이라 하지 않는다
            if (gap && P.sgg && gap[P.sgg] != null) { row.appendChild(el('span', null, '원자료에 이 시군구 자료가 거의 없음')); em.appendChild(document.createTextNode('확인 불가')); }
            else { row.appendChild(el('span', null, '직선거리 5km 안에 없음')); em.appendChild(document.createTextNode('500m 0 · 1km 0곳')); }
          }
          row.appendChild(em); list.appendChild(row);
        });
        hold.appendChild(list);
        var nf = el('div', 'tblfoot'); nf.appendChild(csvBtn('CSV 내려받기', function () { return (P.name || P.addr) + '_주변_생활시설'; }, function () { return ['분류', '종류', '가장 가까운 곳', '세부', '주소', '직선거리(m)', '500m 안(곳)', '1km 안(곳)']; }, function () { return res.map(function (r) { var ci = catInfo(r.cat); return [ci.g, ci.nm, r.best ? r.best.n : '', r.best ? r.best.sub : '', r.best ? r.best.addr : '', r.best ? Math.round(r.d) : '', r.n5, r.n10]; }); })); hold.appendChild(nf);
        var srcs = {}; cats.forEach(function (k) { var ci = catInfo(k); if (ci.src) srcs[ci.src + (ci.asof ? '(' + ci.asof + ' 기준)' : '')] = 1; });
        hold.appendChild(el('p', 'src', '자료: ' + Object.keys(srcs).join(' · ') + ' · 거리는 두 점 사이 직선거리(걷는 길이 아님)'));
        var notes = cats.map(function (k) { var c2 = PIX.cats[k] || {}; return c2.note ? catInfo(k).nm + ': ' + c2.note : ''; }).filter(Boolean);
        if (notes.length) hold.appendChild(el('p', 'src', '참고 — ' + notes.join(' / ')));
      });
    });
  }

  /* ───────── 14. 공매(한국자산관리공사 온비드) ───────── */
  var AUC = { state: 'idle', items: [], fields: {}, src: '', p: null };
  function pick(o, ks) { for (var i = 0; i < ks.length; i++) if (o[ks[i]] != null && o[ks[i]] !== '') return o[ks[i]]; return ''; }
  function loadAuc() {
    if (AUC.p) return AUC.p;
    AUC.p = getJSON('../data/rtms/auction_items.json').then(function (d) {
      var items = d.items || d.rows || (Array.isArray(d) ? d : []);
      if (items.length && Array.isArray(items[0]) && d.cols) items = items.map(function (r) { var o = {}; d.cols.forEach(function (c, i) { o[c] = r[i]; }); return o; });
      AUC.fields = d.fields || {}; var unit = function (k) { var t = String(AUC.fields[k] || ''); return /만\s?원/.test(t) ? 10000 : /천\s?원/.test(t) ? 1000 : 1; };
      AUC.src = d.src || d.source || '한국자산관리공사 「온비드 부동산 물건」(공공데이터포털)'; AUC.built = d.built || '';
      AUC.items = items.map(function (it) {
        var sgg = String(pick(it, ['sgg5', 'sgg_cd', 'lawd', 'sggCd']) || String(pick(it, ['bjd', 'bjdCd']) || '').slice(0, 5));
        return { raw: it, sgg: sgg, dong: String(pick(it, ['dong', 'emd', 'bjdNm'])), jb: parseJibun(pick(it, ['jibun', 'lnm', 'lotno'])), jibun: String(pick(it, ['jibun', 'lnm', 'lotno'])),
          addr: String(pick(it, ['addr', 'address', 'loc']) || [it.sido, it.sgg, it.dong, it.jibun].filter(Boolean).join(' ')), road: String(pick(it, ['road', 'roadAddr'])),
          use: String(pick(it, ['use', 'purpose', 'usage', 'kind'])), appr: num(pick(it, ['appr', 'apslAmt', 'appraisal'])) * unit('appr') || null, min: num(pick(it, ['minbid', 'minBidPrc', 'lowstBidPrc'])) * unit('minbid') || null,
          area: num(pick(it, ['area', 'ar'])), start: String(pick(it, ['start', 'bidBgnDt'])), end: String(pick(it, ['end', 'bidClsDt'])), status: String(pick(it, ['status', 'pbctStatNm', 'result'])),
          fails: pick(it, ['fails', 'usbdCnt']), url: String(pick(it, ['url', 'link'])), id: String(pick(it, ['id', 'cltrMngNo', 'no'])) };
      });
      AUC.all = AUC.items; AUC.asof = d.asof || ''; AUC.built = d.built || AUC.built;
      AUC.state = 'ok'; aucRefresh(false); return AUC;
    }, function () { AUC.state = 'missing'; return AUC; });
    return AUC.p;
  }
  // 입찰 마감('yyyy-mm-dd hh:mm', 한국 시각)이 지난 공매물건은 화면에서 바로 뺀다(수의계약 가능 물건은 남김). 매일 갱신 전에도 끝난 물건이 남지 않게
  function kstMs(t) { var m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(t || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], (+m[4] || 0) - 9, +m[5] || 0) : null; }
  function aucGov(a) { return /정부재산/.test(a.raw.kind || '') || /^G/.test(a.id) && !a.raw.kind; }
  function aucLive(a, now) {
    if (aucGov(a) ? !S.aucK.gov : !S.aucK.pub) return false;
    if (aucGov(a) || /수의계약/.test(a.status)) return true;
    var e = a.endMs; return e == null || e > now;
  }
  function aucRefresh(draw) {
    if (AUC.state !== 'ok') return;
    var now = Date.now(), prev = AUC.items.length;
    AUC.all.forEach(function (a) { if (a.endMs === undefined) a.endMs = kstMs(a.end); });
    AUC.items = AUC.all.filter(function (a) { return aucLive(a, now); });
    AUC.gone = AUC.all.filter(function (a) { return !aucGov(a) && !/수의계약/.test(a.status) && a.endMs != null && a.endMs <= now; }).length; AUL.k = '';
    // 지역·동별 물건 수(바뀔 때만 다시 셈): 시도·시군구·읍면동 개수 원에 씀
    AUC.bySgg = {}; AUC.byDong = {}; AUC.cnt = {};
    AUC.items.forEach(function (a) {
      if (!/^\d{5}$/.test(a.sgg)) return;
      AUC.bySgg[a.sgg] = (AUC.bySgg[a.sgg] || 0) + 1;
      if (!a.dong) return;
      var k = a.sgg + '|' + a.dong, x = AUC.byDong[k] || (AUC.byDong[k] = { sgg: a.sgg, dong: a.dong, bjd: '', n: 0, items: [] });
      x.n++; x.items.push(a);
    });
    if (draw || prev !== AUC.items.length) { render(); if (st.mode === 'detail') detailRefresh(); }
  }
  setInterval(function () { if (AUC.state === 'ok') aucRefresh(false); }, 5 * 60 * 1000); // 열어 둔 동안 5분마다
  // 마감 가까운 순(마감이 있는 공매물건 먼저, 그다음 수의계약·정부재산)
  function aucSort(arr) { var now = Date.now(); return arr.slice().sort(function (a, b) { var x = a.endMs > now ? a.endMs : null, y = b.endMs > now ? b.endMs : null; /* 마감이 지난 수의계약 물건은 마감 없는 물건과 함께 뒤로 */ if (x == null && y == null) return (b.min || 0) - (a.min || 0); if (x == null) return 1; if (y == null) return -1; return x - y; }); }
  function aucBuilt() { var b = String(AUC.built || AUC.asof || ''); var m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(b); return m ? m[1] + '.' + m[2] + '.' + m[3] + (m[4] ? ' ' + m[4] + ':' + m[5] : '') : b; }
  function aucSrcTxt() { return '자료: ' + AUC.src + ' · 매일 06시 갱신 · 기준 ' + aucBuilt() + ' · 입찰 마감이 지난 물건은 자동으로 빠집니다'; }
  function aucSw(gov) { var sw = el('span', 'sw au-sw' + (gov ? ' gov' : '')); sw.appendChild(svgUse('i-gavel')); return sw; }
  function aucKindTxt(a) { return aucGov(a) ? '정부재산' + (a.status ? '(' + a.status.replace(/\(입찰\)/, '') + ')' : '') : '공매물건' + (a.raw.dsps ? '(' + a.raw.dsps + ')' : ''); }
  function endTxt(a) { var e = a.endMs !== undefined ? a.endMs : kstMs(a.end); if (e == null || e < Date.now()) return ''; var d = Math.floor((e + 324e5) / 864e5) - Math.floor((Date.now() + 324e5) / 864e5); return '마감 ' + String(a.end).slice(0, 16).replace(/-/g, '.') + ' · ' + (d === 0 ? '오늘 마감' : d === 1 ? '내일 마감' : d + '일 남음'); } // 한국 시각 날짜로 셈
  // 물건 상자(지도 위): 하나면 자세히, 여럿이면 마감 가까운 순 목록(누르면 자세히)
  var apop = null;
  function aucPop(pos, arr, title) {
    if (ipop) { ipop.setMap(null); ipop = null; }
    if (apop) apop.setMap(null);
    var d = el('div', 'ipop apop'), x = btn('x', null, 'i-close', '닫기'); x.addEventListener('click', function () { apop.setMap(null); apop = null; }); d.appendChild(x);
    function list() {
      clear(d); d.appendChild(x);
      if (arr.length === 1) { d.appendChild(aucCard(arr[0], pos)); }
      else {
        d.appendChild(el('b', null, (title || '공매 물건') + ' ' + fmt(arr.length) + '건'));
        d.appendChild(el('span', 'ap-s', '마감 가까운 순 · 누르면 자세히'));
        var ul = el('div', 'ap-l');
        aucSort(arr).slice(0, 30).forEach(function (a) { var r = btn('ap-r', null); r.appendChild(aucTag(a)); r.appendChild(el('b', null, (a.use || a.raw.prpt || '') + ' ' + (a.dong + ' ' + a.jibun).trim())); r.appendChild(el('span', null, [a.min ? '최저 ' + wonL(a.min) : '', a.area ? fmt(a.area, a.area < 100 ? 1 : 0) + '㎡' : '', endTxt(a) || a.status].filter(Boolean).join(' · '))); r.addEventListener('click', function () { clear(d); d.appendChild(x); var bk = btn('lnk', '← 목록'); bk.addEventListener('click', list); d.appendChild(bk); d.appendChild(aucCard(a, pos)); }); ul.appendChild(r); });
        if (arr.length > 30) ul.appendChild(el('span', 'ap-s', '외 ' + fmt(arr.length - 30) + '건(지도를 확대하면 나뉨)'));
        d.appendChild(ul);
      }
      var s2 = el('span', 'ap-src', '자료: 한국자산관리공사 온비드(공공데이터포털) · 매일 06시 갱신 · 기준 ' + aucBuilt() + ' · 입찰 마감이 지난 물건은 자동으로 빠집니다'); d.appendChild(s2);
    }
    list();
    ['pointerdown', 'wheel', 'touchstart', 'dblclick'].forEach(function (ev) { d.addEventListener(ev, function (e) { e.stopPropagation(); }); });
    apop = new kakao.maps.CustomOverlay({ position: LL(pos), content: d, yAnchor: 1, zIndex: 4100, clickable: true }); apop.setMap(map);
  }
  // 목록 칸: 조회 지역의 공매 물건(마감 가까운 순). 누르면 지도에서 그 물건(위치는 카카오 주소 검색, 메모리에만)
  var AUL = { k: '', v: null };
  function aucScopeList() {
    var k = st.reg + '|' + AUC.items.length; if (AUL.k === k) return AUL.v;
    var arr = AUC.items.filter(function (a) { return inScope(a.sgg); });
    AUL = { k: k, v: { n: arr.length, top: st.reg ? aucSort(arr) : null, arr: arr } }; return AUL.v;
  }
  function aucGo(a) {
    var ad = aucAddr(a), go = function (p) { if (!p) { status('이 물건의 위치를 찾지 못했습니다'); setTimeout(function () { status(); }, 2400); return; } fitLock = Date.now() + 1500; map.setLevel(4); map.setCenter(LL(p)); aucPop(p, [a]); };
    if (GEO[ad]) { go(GEO[ad]); return; }
    gc.addressSearch(ad, function (r, s2) { var h = s2 === kakao.maps.services.Status.OK && r && r[0]; GEO[ad] = h ? { lat: +h.y, lng: +h.x } : false; go(GEO[ad]); });
  }
  function aucListBox(body) {
    var L = aucScopeList(), box = el('div', 'lauc'), h = el('div', 'lauc-h');
    h.appendChild(el('b', null, '공매 물건 · ' + (st.reg ? regName(st.reg) : '전국') + ' ' + fmt(L.n) + '건'));
    h.appendChild(el('span', null, st.reg ? '마감 가까운 순' : '지역을 조회하면 목록')); box.appendChild(h);
    if (L.top && L.top.length) {
      L.top.slice(0, 6).forEach(function (a) { var r = btn('ap-r', null); r.appendChild(aucTag(a)); r.appendChild(el('b', null, (a.use || a.raw.prpt || '') + ' ' + (sggName(a.sgg) || '') + ' ' + (a.dong + ' ' + a.jibun).trim())); r.appendChild(el('span', null, [a.min ? '최저 ' + wonL(a.min) : a.appr ? '감정 ' + wonL(a.appr) : '', a.area ? fmt(a.area, a.area < 100 ? 1 : 0) + '㎡' : '', endTxt(a) || a.status].filter(Boolean).join(' · '))); r.addEventListener('click', function () { aucGo(a); }); box.appendChild(r); });
      var ft = el('div', 'tblfoot'); ft.appendChild(csvBtn('공매 목록 CSV', function () { return regName(st.reg) + '_공매물건_' + aucBuilt().slice(0, 10); }, function () { return ['구분', '물건관리번호', '재산 유형', '처분 방식', '세부 용도', '물건명', '시도', '시군구', '읍면동', '지번', '도로명 주소', '면적(㎡)', '감정가(원)', '최저입찰가(원)', '입찰 시작', '입찰 마감', '공매 회차', '유찰 횟수', '진행 상태', '공고 기관']; }, function () { return L.top.map(function (a) { var w = a.raw; return [w.kind, w.id, w.prpt, w.dsps, w.use, w.name, w.sido, w.sgg, w.dong, w.jibun, w.road, w.area, w.appr, w.minbid, w.start, w.end, w.rnd, w.fails, w.status, w.org].map(function (v) { return v == null ? '' : v; }); }); }));
      ft.appendChild(el('p', 'note', '마감 가까운 순 6건 · CSV에는 ' + fmt(L.n) + '건 모두')); box.appendChild(ft);
    }
    box.appendChild(el('p', 'src', aucSrcTxt()));
    body.appendChild(box);
  }
  function aucTag(a) { var g = aucGov(a), t = el('em', 'aut' + (g ? ' gov' : ''), g ? '정부재산' : '공매'); return t; }
  function aucOn() { return !!S.lay.auc && AUC.state === 'ok'; }
  function aucCount(code) { // 조회 지역(앞자리) 안 공매 물건 수, 층이 꺼져 있으면 null
    if (!aucOn()) return null; code = String(code || '');
    if (AUC.cnt[code] != null) return AUC.cnt[code];
    if (!code) return (AUC.cnt[''] = AUC.items.length); // 전국은 시군구 코드를 찾지 못한 물건까지 모두
    var n = 0; Object.keys(AUC.bySgg).forEach(function (k) { if (k.indexOf(code) === 0) n += AUC.bySgg[k]; });
    return (AUC.cnt[code] = n);
  }
  function aucAddr(a) { return a.gaddr || (a.gaddr = [sggPrefix(a.sgg) || [a.raw.sido, a.raw.sgg].filter(Boolean).join(' '), a.dong, a.jibun].filter(Boolean).join(' ')); }
  function aucAt(P) {
    var ex = [], dong = [], dn = (P.dongNm || (P.site && P.site.dong) || '').replace(/\s+/g, '');
    AUC.items.forEach(function (a) {
      if (P.sgg && a.sgg && a.sgg !== P.sgg) return;
      var ad = a.dong.replace(/\s+/g, ''); if (!dn || !ad || (ad !== dn && dn.indexOf(ad) < 0 && ad.indexOf(dn) < 0)) return;
      if (P.jb && a.jb && jbTxt(a.jb) === jbTxt(P.jb)) ex.push(a); else dong.push(a);
    });
    return { exact: ex, dong: dong };
  }
  function aucCard(a, pos) {
    var c = el('div', 'card auc'), h = el('h4'), hs = el('span'); hs.appendChild(aucTag(a)); hs.appendChild(document.createTextNode(' ' + (a.use ? a.use + ' · ' : '') + (a.addr || a.dong + ' ' + a.jibun))); h.appendChild(hs);
    if (a.status) h.appendChild(el('span', 'tag o', a.status)); c.appendChild(h);
    if (a.raw.name && a.raw.name !== a.addr) c.appendChild(el('p', 'note', a.raw.name)).style.margin = '0 0 6px';
    var dl = el('dl', 'dl');
    dlRow(dl, '구분', aucKindTxt(a));
    if (a.appr) dlRow(dl, '감정가', wonL(a.appr)); if (a.min) dlRow(dl, '최저입찰가', wonL(a.min), a.appr ? fmt(a.min / a.appr * 100, 0) + '%' : '');
    if (a.area) dlRow(dl, '면적', fmt(a.area, 2) + '㎡', fmt(a.area / PY, 1) + '평');
    if (a.start || a.end) dlRow(dl, '입찰 기간', [a.start, a.end].filter(Boolean).join(' ~ '), endTxt(a).replace(/^마감 [^·]+· ?/, ''));
    if (a.fails !== '' && a.fails != null) dlRow(dl, '유찰', a.fails + '회');
    if (a.raw.rnd) dlRow(dl, '공매 회차', a.raw.rnd);
    if (a.raw.org) dlRow(dl, '공고 기관', a.raw.org);
    Object.keys(AUC.fields).forEach(function (k) { if (/^(sgg5|sido|sgg|dong|jibun|road|addr|use|appr|minbid|area|start|end|fails|status|url|id|kind|dsps|rnd|org|name|bjd)$/.test(k)) return; var v = a.raw[k]; if (v != null && v !== '') dlRow(dl, AUC.fields[k], typeof v === 'number' && v > 9999 ? fmt(v) : String(v)); });
    if (a.id) dlRow(dl, '물건관리번호', a.id);
    c.appendChild(dl);
    // 공매물건은 온비드 물건 상세 화면으로 바로, 정부재산(매각·대부 검토)은 온비드 「정부재산정보공개」로(물건별 화면이 없음)
    var deep = /^https:\/\/www\.onbid\.co\.kr\/op\/cltrpbancinf\/cltrdtl\//.test(a.url || ''), gov = (a.raw && a.raw.kind) === '정부재산';
    var link = el('a', 'btn', deep ? '온비드에서 이 물건 보기' : gov ? '온비드 정부재산정보공개에서 찾기' : '온비드에서 찾기');
    link.href = deep ? a.url : gov ? 'https://www.onbid.co.kr/op/cltrpbancinf/admnprptrls/gvwsgnrprptcltr/GvwsGnrPrptCltrInqController/mvmnGvwsGnrPrptClg.do' : 'https://www.onbid.co.kr/';
    if (!deep) link.title = '소재지(' + (a.addr || a.dong + ' ' + a.jibun) + ')나 물건관리번호(' + (a.id || '') + ')로 찾으십시오';
    link.target = '_blank'; link.rel = 'noopener'; link.appendChild(svgUse('i-ext'));
    var ac = el('div', 'acts'); ac.appendChild(link); c.appendChild(ac);
    if (pos) c.appendChild(placeActs(a.use ? a.use + ' ' + (a.dong + ' ' + a.jibun).trim() : aucAddr(a), pos, { id: 'u:' + a.id, k: 'auc', name: (a.use ? a.use + ' · ' : '') + '공매 ' + a.id, addr: aucAddr(a) }));
    return c;
  }
  function aucPrep() {
    var c = el('div', 'prep'), ic = el('div', 'ic'); ic.appendChild(svgUse('i-gavel')); c.appendChild(ic);
    c.appendChild(el('b', null, '공매(온비드) 자료를 준비하고 있습니다'));
    c.appendChild(el('p', null, '한국자산관리공사 온비드의 부동산 공매 물건(감정가·최저입찰가·입찰 기간·진행 상태)을 공공데이터포털에서 받아 정리하는 중입니다. 준비되면 이 필지와 같은 동의 공매 물건이 여기에, 지도에는 공매 표지로 나옵니다.'));
    c.appendChild(el('p', null, '법원 경매는 공개 자료(API)가 없어 싣지 않습니다.'));
    return c;
  }
  function aucTab(P, body) {
    var hold = el('div'); hold.appendChild(el('div', 'sk')); body.appendChild(hold);
    loadAuc().then(function () {
      clear(hold);
      if (AUC.state !== 'ok') { hold.appendChild(aucPrep()); return; }
      var m = aucAt(P);
      var sec = el('section', 'sec'), h = el('h3', null, '이 지번의 공매 물건'); h.appendChild(el('small', null, m.exact.length + '건')); sec.appendChild(h); hold.appendChild(sec);
      if (!m.exact.length) sec.appendChild(el('p', 'note', '지금 이 지번에 올라온 공매 물건이 없습니다.'));
      m.exact.forEach(function (a) { sec.appendChild(aucCard(a)); });
      var sec2 = el('section', 'sec'), h2 = el('h3', null, '같은 동의 공매 물건'); h2.appendChild(el('small', null, m.dong.length + '건')); sec2.appendChild(h2); hold.appendChild(sec2);
      if (!m.dong.length) sec2.appendChild(el('p', 'note', '같은 동에 올라온 공매 물건이 없습니다.'));
      m.dong.slice(0, 20).forEach(function (a) { sec2.appendChild(aucCard(a)); });
      hold.appendChild(el('p', 'src', aucSrcTxt() + ' · 입찰 전 온비드 공고문 확인 필요'));
    });
  }
  // 공매 물건: 시도·시군구·읍면동 단계는 개수 원(지역 표지), 5단계 이하는 물건 위치(같은 칸은 묶어 개수)
  function drawAuc() {
    if (!aucOn() || map.getLevel() > 5) return;
    var list = nearReg(4), b = map.getBounds(), c = center(), want = [], dw = {}, proj = map.getProjection(), cell = {}, W = 52;
    AUC.items.forEach(function (a) {
      if (list.indexOf(a.sgg) < 0) return;
      var ad = aucAddr(a), p = GEO[ad];
      if (p === undefined) {
        // 위치 찾기는 화면 가까운 동의 물건부터(동 위치를 먼저 찾고, 먼 동은 건너뜀): 카카오 주소 검색, 메모리에만
        var da = dongAddr2(a.sgg, a.dong), dp = GEO[da];
        if (dp === undefined) { if (!dw[da]) { dw[da] = 1; want.push({ a: da, d: -1 }); } return; }
        if (!dp || !inB(b, dp, 0.6)) return;
        want.push({ a: ad, d: haversine(c.lat, c.lng, dp.lat, dp.lng) }); return;
      }
      if (!p || !inB(b, p, 0.1)) return;
      var pt = proj.containerPointFromCoords(LL(p)), k = Math.floor(pt.x / W) + ',' + Math.floor(pt.y / W);
      (cell[k] = cell[k] || []).push(a);
    });
    Object.keys(cell).slice(0, 200).forEach(function (k) {
      var arr = cell[k], a = arr[0], p = GEO[aucAddr(a)], n = arr.length, gov = arr.every(aucGov);
      put('au|' + a.id + '|' + n, p, n + '|' + a.min + '|' + a.status + '|' + gov, function () {
        var d = el('div', 'au' + (n > 1 ? ' n' : '') + (gov ? ' gov' : '')); d.appendChild(svgUse('i-gavel'));
        d.appendChild(document.createTextNode(n > 1 ? (gov ? '정부재산 ' : '공매 ') + n + '건' : gov ? '정부재산 ' + (a.status || '').replace(/\(입찰\)\s*/, '') : '공매' + (a.min ? ' ' + manS(a.min / 10000) : '')));
        d.title = n > 1 ? '공매·정부재산 ' + n + '건 · 누르면 목록(마감 가까운 순)' : aucKindTxt(a) + ' · ' + (a.use || '') + ' ' + aucAddr(a) + (a.min ? ' · 최저입찰가 ' + wonL(a.min) : '') + (endTxt(a) ? ' · ' + endTxt(a) : '');
        d.addEventListener('click', function (e) { e.stopPropagation(); aucPop(p, arr, '이곳 공매'); });
        return d;
      }, 1500, 1);
    });
    want.sort(function (x, y) { return x.d - y.d; });
    if (want.length) geoWant(gWant.concat(want.slice(0, 160)).slice(0, 600));
  }

  /* ───────── 14-1. 분양·임대 공고(한국부동산원 청약홈·한국토지주택공사, 공공데이터포털 오픈API) ─────────
     data/rtms/bunyang.json(tools/bunyang/build.py): 접수 마감 전이거나 계약 기간이 끝나지 않은 공고. 지역 표지의 개수 원은 공고에 적힌 주소를
     법정동 코드표와 맞춘 시군구·읍면동으로 세고(좌표 없음), 크게 확대했을 때만 카카오 주소 검색으로 위치를 찾아 보여 준다(메모리에만). */
  var BUN = { state: 'idle', all: [], items: [], p: null, det: {}, detP: {}, bySgg: {}, bySd: {}, byDong: {}, cnt: {} };
  var BUN_KINDS = ['분양', '임대', '토지', '상가'];
  function bunOn() { return !!S.lay.bun && BUN.state === 'ok'; }
  function kstDay(ms) { var d = new Date((ms == null ? Date.now() : ms) + 324e5); return d.toISOString().slice(0, 10); }
  function dayN(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }
  function loadBun() {
    if (BUN.p) return BUN.p;
    BUN.state = 'loading';
    BUN.p = getJSON('../data/rtms/bunyang.json').then(function (d) {
      BUN.all = (d.items || []).map(function (it) { it.locs = it.locs || []; it.dt = it.dt || {}; return it; });
      BUN.src = d.src || {}; BUN.asof = d.asof || ''; BUN.built = d.built || ''; BUN.detList = d.det || [];
      BUN.state = 'ok'; bunRefresh(false); return BUN;
    }, function () { BUN.state = 'missing'; return BUN; });
    return BUN.p;
  }
  // 오늘(한국 날짜) 기준 단계: tools/bunyang/build.py 의 status() 와 같은 규칙. 끝났으면 ''
  function bunSt(it, t) {
    var d = it.dt, rs = d.rs || '', re = d.re || '', cs = d.cs || '', ce = d.ce || '', wn = d.wn || '';
    if (re === '9999-12-31') return '상시 모집';
    if (rs && t < rs) return '접수 예정';
    if (re && t <= re) return '접수 중';
    if (ce && t <= ce) { if (cs && t >= cs) return '계약 진행'; return wn && t < wn ? '당첨자 발표 대기' : '계약 예정'; }
    if (!re && !ce && /^(공고중|접수중|정정공고중)$/.test(it.ss || '')) return '공고 중';
    return '';
  }
  function bunEnd(it) { var t = BUN.today || kstDay(), s = it.st2, d = it.dt; return s === '접수 예정' || s === '접수 중' ? d.re : s === '상시 모집' || s === '공고 중' ? '9999-12-31' : d.ce || '9999-12-31'; }
  function bunRefresh(draw) {
    if (BUN.state !== 'ok') return;
    var t = kstDay(), prev = BUN.items.length + '|' + BUN.today;
    BUN.today = t;
    BUN.items = BUN.all.filter(function (it) { it.st2 = bunSt(it, t); return it.st2 && S.bunK[it.kind] !== false; });
    BUN.gone = BUN.all.filter(function (it) { return !it.st2; }).length; BUL.k = '';
    // 지역별 공고 수(한 공고가 여러 곳이면 곳마다 한 번씩, 같은 지역에서는 한 번): 시도·시군구·읍면동 개수 원
    BUN.bySd = {}; BUN.bySgg = {}; BUN.byDong = {}; BUN.cnt = {};
    BUN.items.forEach(function (it) {
      var sds = {}, sgs = {}, dgs = {};
      if (it.sd) sds[it.sd] = 1;
      it.locs.forEach(function (x) {
        if (!x.sgg) return; sds[x.sgg.slice(0, 2)] = 1; sgs[x.sgg] = 1;
        if (x.dong) dgs[x.sgg + '|' + x.dong] = x;
      });
      it.sgs = Object.keys(sgs); it.sds = Object.keys(sds);
      it.sds.forEach(function (k) { BUN.bySd[k] = (BUN.bySd[k] || 0) + 1; });
      it.sgs.forEach(function (k) { BUN.bySgg[k] = (BUN.bySgg[k] || 0) + 1; });
      Object.keys(dgs).forEach(function (k) { var x = dgs[k], o = BUN.byDong[k] || (BUN.byDong[k] = { sgg: x.sgg, dong: x.dong, bjd: x.bjd || '', n: 0, items: [] }); o.n++; o.items.push(it); });
    });
    if (draw || prev !== BUN.items.length + '|' + BUN.today) { render(); if (st.mode === 'list') listView(); }
  }
  setInterval(function () { if (BUN.state === 'ok') bunRefresh(false); }, 5 * 60 * 1000); // 열어 둔 동안 날짜가 바뀌면 끝난 공고를 뺌
  function bunCount(code) { // 조회 지역(앞자리) 안 공고 수, 층이 꺼져 있으면 null
    if (!bunOn()) return null; code = String(code || '');
    if (BUN.cnt[code] != null) return BUN.cnt[code];
    if (!code) return (BUN.cnt[''] = BUN.items.length);
    if (code.length === 2) return (BUN.cnt[code] = BUN.bySd[code] || 0);
    var n = 0; BUN.items.forEach(function (it) { if (it.sgs.some(function (k) { return k.indexOf(code) === 0; })) n++; });
    return (BUN.cnt[code] = n);
  }
  function bunInScope(it) { var r = st.reg || ''; if (!r) return true; if (r.length === 2) return it.sds.indexOf(r) >= 0; return it.sgs.some(function (k) { return k.indexOf(r) === 0; }); }
  function bunOpen(s) { return /^(접수|상시|공고)/.test(s || ''); }
  function bunSort(arr) { return arr.slice().sort(function (a, b) { var x = (bunOpen(a.st2) ? '0' : '1') + bunEnd(a), y = (bunOpen(b.st2) ? '0' : '1') + bunEnd(b); return x < y ? -1 : x > y ? 1 : a.name < b.name ? -1 : 1; }); } // 접수 중·예정(접수 마감 가까운 순) 먼저, 그다음 발표·계약 단계
  function bunBuilt() { var b = String(BUN.asof || BUN.built || ''); var m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(b); return m ? m[1] + '.' + m[2] + '.' + m[3] + (m[4] ? ' ' + m[4] + ':' + m[5] : '') : b; }
  function bunSrcTxt(srcs) { var s = srcs || ['ch', 'lh']; return '자료: ' + s.map(function (k) { return k === 'ch' ? '한국부동산원 청약홈' : '한국토지주택공사(LH)'; }).join('·') + ' 공고(공공데이터포털 오픈API) · 매일 06시 40분 갱신 · 기준 ' + bunBuilt() + ' · 접수 마감·계약 종료가 지난 공고는 자동으로 빠집니다'; }
  function dTxt(day) { var n = dayN(BUN.today || kstDay(), day); return n === 0 ? '오늘' : n > 0 ? 'D-' + n : ''; }
  function ymdDot(s) { return s ? s.slice(0, 4) + '.' + s.slice(5, 7) + '.' + s.slice(8, 10) : ''; }
  // 단계 + 남은 날(접수 예정·중은 접수 마감, 그 뒤는 계약 끝)
  function bunWhen(it) {
    var s = it.st2, d = it.dt;
    if (s === '접수 예정') return '접수 ' + ymdDot(d.rs).slice(5) + ' 시작 · ' + dTxt(d.rs);
    if (s === '접수 중') return '접수 마감 ' + ymdDot(d.re).slice(5) + ' · ' + (dTxt(d.re) === '오늘' ? '오늘 마감' : dTxt(d.re));
    if (s === '당첨자 발표 대기') return '당첨 발표 ' + ymdDot(d.wn).slice(5) + (d.ce ? ' · 계약 ' + ymdDot(d.ce).slice(5) + '까지' : '');
    if (s === '계약 예정') return '계약 ' + ymdDot(d.cs).slice(5) + '~' + ymdDot(d.ce).slice(5);
    if (s === '계약 진행') return '계약 ' + ymdDot(d.ce).slice(5) + '까지 · ' + (dTxt(d.ce) === '오늘' ? '오늘 끝' : dTxt(d.ce));
    return s;
  }
  function bunTag(it) { var t = el('em', 'bnt k-' + BUN_KINDS.indexOf(it.kind), it.kind); return t; }
  function bunSw() { var sw = el('span', 'sw bn-sw'); sw.appendChild(svgUse('i-home')); return sw; }
  function wonRange(r) { if (!r) return ''; return r[0] === r[1] ? wonL(r[0]) : wonL(r[0]) + ' ~ ' + wonL(r[1]); }
  function arRange(r) { if (!r) return ''; var f = function (v) { return fmt(v, v < 100 ? 2 : 0); }; return (r[0] === r[1] ? f(r[0]) : f(r[0]) + ' ~ ' + f(r[1])) + '㎡'; }
  function bunPrice(it, short) {
    if (it.pr) return (short ? '' : it.pk + ' ') + (short ? manS(it.pr[0] / 10000) + (it.pr[1] !== it.pr[0] ? '~' + manS(it.pr[1] / 10000) : '') : wonRange(it.pr));
    if (it.dep) return (short ? '보증 ' + manS(it.dep[0] / 10000) : '보증금 ' + wonRange(it.dep)) + (it.rent ? (short ? ' · 월 ' + manS(it.rent[0] / 10000) : ' · 월임대료 ' + wonRange(it.rent)) : '');
    return '';
  }
  function bunWhere(it) {
    var x = it.locs[0];
    if (x && x.addr) return x.addr;
    if (x && x.sgg) return [sggPrefix(x.sgg), x.dong].filter(Boolean).join(' ');
    return it.sdn || (it.sd ? regName(it.sd) : '');
  }
  // 상세 표(주택형·공급·경쟁률·일정)는 시도별 파일에서 카드를 열 때 받음
  function bunDet(it) {
    var sd = it.sd || '00';
    if (BUN.det[sd]) return Promise.resolve(BUN.det[sd][it.id] || null);
    if (!BUN.detP[sd]) BUN.detP[sd] = getJSON('../data/rtms/bunyang/d_' + sd + '.json').then(function (d) { BUN.det[sd] = d.items || {}; return BUN.det[sd]; }, function () { BUN.detP[sd] = null; return {}; });
    return BUN.detP[sd].then(function (m) { return (m || {})[it.id] || null; });
  }
  function miniTbl(head, rows, cls) {
    var w = el('div', 'tw bn-tw'), t = el('table', 'tbl' + (cls ? ' ' + cls : '')), th = el('thead'), tr = el('tr');
    head.forEach(function (h) { tr.appendChild(el('th', null, h)); }); th.appendChild(tr); t.appendChild(th);
    var tb = el('tbody'); rows.forEach(function (r) { var x = el('tr'); r.forEach(function (c, i) { var td = el('td', i ? 'num' : null, c == null || c === '' ? '–' : String(c)); x.appendChild(td); }); tb.appendChild(x); }); t.appendChild(tb);
    w.appendChild(t); return w;
  }
  function nv(v, d) { return v == null || v === '' ? '' : typeof v === 'number' ? fmt(v, d || 0) : String(v); }
  function wv(v) { return typeof v === 'number' ? wonL(v) : v || ''; }
  function bunCard(it, pos) {
    var c = el('div', 'card bun'), h = el('h4'), hs = el('span'); hs.appendChild(bunTag(it)); hs.appendChild(document.createTextNode(' ' + it.name)); h.appendChild(hs);
    h.appendChild(el('span', 'tag o', it.st2)); c.appendChild(h);
    var dl = el('dl', 'dl'), d = it.dt;
    dlRow(dl, '구분', (it.src === 'ch' ? '청약홈 · ' : 'LH · ') + it.type);
    dlRow(dl, '위치', bunWhere(it) + (it.locs.length > 1 ? ' 외 ' + (it.locs.length - 1) + '곳' : ''));
    if (it.hh) dlRow(dl, it.kind === '토지' || it.kind === '상가' ? '공급' : '공급 세대', fmt(it.hh) + (it.kind === '토지' || it.kind === '상가' ? '' : '세대'));
    if (it.lots) dlRow(dl, '공급 필지', fmt(it.lots) + '필지');
    if (it.ar) dlRow(dl, it.kind === '토지' ? '면적' : '전용면적', arRange(it.ar));
    if (it.pr) dlRow(dl, it.pk, wonRange(it.pr), it.src === 'ch' && it.kind === '분양' ? '주택형별 최고' : '');
    if (it.dep) dlRow(dl, '임대보증금', wonRange(it.dep));
    if (it.rent) dlRow(dl, '월임대료', wonRange(it.rent));
    if (it.lh && it.lh.pr) dlRow(dl, 'LH ' + (it.lh.pk || '평균분양가'), wonRange(it.lh.pr), 'LH 공급정보');
    if (d.pb) dlRow(dl, '모집공고일', ymdDot(d.pb));
    if (d.rs || d.re) dlRow(dl, '청약 접수', d.re === '9999-12-31' ? '상시' : [ymdDot(d.rs), ymdDot(d.re)].filter(Boolean).join(' ~ '), it.st2 === '접수 예정' ? dTxt(d.rs) + ' 시작' : it.st2 === '접수 중' ? (dTxt(d.re) === '오늘' ? '오늘 마감' : dTxt(d.re)) : '');
    if (d.wn) dlRow(dl, '당첨자 발표', ymdDot(d.wn), d.wn >= BUN.today ? dTxt(d.wn) : '');
    if (d.cs || d.ce) dlRow(dl, '계약', [ymdDot(d.cs), ymdDot(d.ce)].filter(Boolean).join(' ~ '), it.st2 === '계약 진행' ? dTxt(d.ce) + ' 끝' : '');
    if (it.cmp && it.cmp.hh) dlRow(dl, '경쟁률', '1순위 접수 ' + fmt(it.cmp.req) + '건 · 일반공급 ' + fmt(it.cmp.hh) + '세대', fmt(it.cmp.req / it.cmp.hh, 2) + '대 1');
    if (it.mvn) dlRow(dl, '입주 예정', /^\d{6}$/.test(it.mvn) ? it.mvn.slice(0, 4) + '년 ' + (+it.mvn.slice(4)) + '월' : it.mvn);
    if (it.org) dlRow(dl, '사업주체', it.org); if (it.cons) dlRow(dl, '시공', it.cons);
    if (it.tel) dlRow(dl, '문의', it.tel);
    if (it.flags) dlRow(dl, '지정', it.flags.join(' · '));
    c.appendChild(dl);
    var hold = el('div', 'bn-det'); hold.appendChild(el('div', 'sk')); c.appendChild(hold);
    bunDet(it).then(function (x) {
      clear(hold); if (!x) return;
      if (x.models && x.models.length) {
        var rent = it.kind === '임대';
        hold.appendChild(el('b', 'bn-h', '주택형별 공급'));
        hold.appendChild(miniTbl(['주택형', '전용㎡', '공급 세대', rent ? '공급금액' : '분양가(최고)'], x.models.map(function (m) { return [m[0], nv(m[1], 2), nv(m[7] != null ? m[7] : m[3]), m[5] ? wonL(m[5]) : '']; })));
      }
      if (x.lh && x.lh.length) { // LH 공급정보: 줄 종류(주택형·필지·모집 지역·매입 주택·상가)마다 표 하나
        var grp = {}; x.lh.forEach(function (r) { (grp[r[0]] = grp[r[0]] || []).push(r); });
        Object.keys(grp).forEach(function (g) {
          var R = grp[g].slice(0, 40);
          hold.appendChild(el('b', 'bn-h', { '필지': '공급 필지', '지역': '모집 지역', '호': '공급 주택(호)', '상가': '공급 상가(호)' }[g] || '공급 주택형'));
          if (g === '필지') hold.appendChild(miniTbl(['소재지·지번', '용도', '면적㎡', '가격'], R.map(function (r) { return [(r[1] + ' ' + r[2]).trim(), r[3], nv(r[4], 1), r[5] ? wonL(r[5]) : '']; })));
          else if (g === '지역') hold.appendChild(miniTbl(['지역·주택', '주택형', '공급 호수', '모집 인원'], R.map(function (r) { return [r[1], r[2], nv(r[3]), nv(r[4])]; })));
          else if (g === '호') hold.appendChild(miniTbl(['주소', '층·호', '전용㎡'], R.map(function (r) { return [r[4], r[2], nv(r[3], 2)]; })));
          else if (g === '상가') { var hasX = R.some(function (r) { return r[5]; }), hasD2 = R.some(function (r) { return r[6]; }); hold.appendChild(miniTbl(['단지', '층·호', '전용㎡'].concat(hasX ? ['예정가격'] : []).concat(hasD2 ? ['임대보증금', '월임대료'] : []), R.map(function (r) { var o = [r[1], r[2], nv(r[3], 2)]; if (hasX) o.push(r[5] ? wonL(r[5]) : ''); if (hasD2) { o.push(r[6] ? wonL(r[6]) : ''); o.push(r[7] ? wonL(r[7]) : ''); } return o; }))); }
          else {
            var hasA = R.some(function (r) { return r[7]; }), hasD = R.some(function (r) { return r[8] != null && r[8] !== ''; });
            var hd = ['단지·주택형', '전용㎡', '금회 공급'].concat(hasA ? ['평균분양가'] : []).concat(hasD ? ['임대보증금', '월임대료'] : []);
            hold.appendChild(miniTbl(hd, R.map(function (r) { var o = [[r[1], r[2]].filter(Boolean).join(' · '), nv(r[3], 2), nv(r[6])]; if (hasA) o.push(r[7] ? wonL(r[7]) : ''); if (hasD) { o.push(wv(r[8])); o.push(wv(r[9])); } return o; })));
          }
          if (grp[g].length > 40) hold.appendChild(el('p', 'note', '외 ' + fmt(grp[g].length - 40) + '줄은 원문 공고에서 확인'));
        });
      }
      if (x.cmp && x.cmp.length) {
        var top = x.cmp.filter(function (r) { return !/^2순위/.test(r[1]); }).slice(0, 30);
        hold.appendChild(el('b', 'bn-h', '청약 경쟁률'));
        hold.appendChild(miniTbl(['주택형', '구분', '공급', '접수', '경쟁률'], top.map(function (r) { return [r[0], r[1], nv(r[2]), nv(r[3]), r[4]]; })));
      }
      if (x.score && x.score.length) {
        hold.appendChild(el('b', 'bn-h', '당첨 가점'));
        hold.appendChild(miniTbl(['주택형', '거주', '최저', '최고', '평균'], x.score.slice(0, 20).map(function (r) { return [r[0], r[1], nv(r[2]), nv(r[3]), nv(r[4], 2)]; })));
      }
      if (x.cond) { var cd = x.cond; if (cd.LSC_CTS) dlRow(dl, '임대조건', cd.LSC_CTS.replace(/^[■\s]+/, '').slice(0, 120)); if (cd.LSTR_CTS) dlRow(dl, '임대기간', cd.LSTR_CTS.replace(/^[■\s]+/, '').slice(0, 120)); }
      if (x.place && x.place[0]) dlRow(dl, it.src === 'lh' && it.kind === '토지' ? '계약 장소' : '접수·전시', x.place[0][0]);
      if (x.files && x.files.length) {
        var fa = el('div', 'acts bn-files');
        x.files.slice(0, 2).forEach(function (f) { var a = el('a', 'lnk', f[0] + ' ↗'); a.href = f[1]; a.target = '_blank'; a.rel = 'noopener'; fa.appendChild(a); });
        hold.appendChild(fa);
      }
    });
    var link = el('a', 'btn', '원문 공고 보기'); link.href = it.url; link.target = '_blank'; link.rel = 'noopener'; link.appendChild(svgUse('i-ext'));
    link.title = (it.src === 'ch' ? '한국부동산원 청약홈' : 'LH청약플러스') + '의 이 공고 화면';
    var ac = el('div', 'acts'); ac.appendChild(link); c.appendChild(ac);
    if (it.lh && it.lh.url) { var l2 = el('a', 'btn', 'LH청약플러스 공고'); l2.href = it.lh.url; l2.target = '_blank'; l2.rel = 'noopener'; l2.appendChild(svgUse('i-ext')); l2.title = '같은 공고의 LH청약플러스 화면(청약 신청은 LH청약플러스)'; ac.appendChild(l2); }
    if (pos) c.appendChild(placeActs(it.name, pos, { id: 'b:' + it.id, k: 'bun', name: it.name, addr: bunWhere(it) }));
    c.appendChild(el('p', 'src', bunSrcTxt(it.lh ? ['ch', 'lh'] : [it.src]).replace(/ · 접수 마감.*$/, '') + ' · 신청 전 원문 공고 확인 필요'));
    return c;
  }
  var bpop = null;
  function bunPop(pos, arr, title) {
    if (ipop) { ipop.setMap(null); ipop = null; }
    if (apop) { apop.setMap(null); apop = null; }
    if (bpop) bpop.setMap(null);
    var d = el('div', 'ipop apop bpop'), x = btn('x', null, 'i-close', '닫기'); x.addEventListener('click', function () { bpop.setMap(null); bpop = null; }); d.appendChild(x);
    function list() {
      clear(d); d.appendChild(x);
      if (arr.length === 1) d.appendChild(bunCard(arr[0], pos));
      else {
        d.appendChild(el('b', null, (title || '분양·임대 공고') + ' ' + fmt(arr.length) + '건'));
        d.appendChild(el('span', 'ap-s', '마감 가까운 순 · 누르면 자세히'));
        var ul = el('div', 'ap-l');
        bunSort(arr).slice(0, 30).forEach(function (a) { var r = btn('ap-r', null); r.appendChild(bunTag(a)); r.appendChild(el('b', null, a.name)); r.appendChild(el('span', null, [a.type, bunPrice(a, true), bunWhen(a)].filter(Boolean).join(' · '))); r.addEventListener('click', function () { clear(d); d.appendChild(x); var bk = btn('lnk', '← 목록'); bk.addEventListener('click', list); d.appendChild(bk); d.appendChild(bunCard(a, pos)); bunFit(d); }); ul.appendChild(r); });
        if (arr.length > 30) ul.appendChild(el('span', 'ap-s', '외 ' + fmt(arr.length - 30) + '건(지도를 확대하면 나뉨)'));
        d.appendChild(ul);
        d.appendChild(el('span', 'ap-src', bunSrcTxt()));
      }
    }
    list();
    ['pointerdown', 'wheel', 'touchstart', 'dblclick'].forEach(function (ev) { d.addEventListener(ev, function (e) { e.stopPropagation(); }); });
    bpop = new kakao.maps.CustomOverlay({ position: LL(pos), content: d, yAnchor: 1, zIndex: 4100, clickable: true }); bpop.setMap(map);
    bunFit(d);
  }
  // 상자 위쪽이 지도 밖으로 나가면 지도를 내려 상자가 다 보이게(상세 표를 받은 뒤에도 한 번 더)
  function bunFit(d) {
    function fit() {
      if (!d.isConnected) return;
      var r = d.getBoundingClientRect(), m = $('#map').getBoundingClientRect(), cb = $('#crumb'), ct = $('#ctl');
      var top = Math.max(m.top + 10, cb && cb.offsetParent ? cb.getBoundingClientRect().bottom + 8 : 0), right = ct && ct.offsetParent ? ct.getBoundingClientRect().left - 8 : m.right - 8, left = m.left + 8;
      var dy = r.top < top ? r.top - top : 0, dx = r.left < left ? r.left - left : r.right > right ? Math.min(r.right - right, r.left - left) : 0;
      if (dx || dy) map.panBy(Math.round(dx), Math.round(dy));
    }
    requestAnimationFrame(fit); setTimeout(fit, 900);
  }
  // 위치 찾기 주소: 공고 주소에서 '번지·일원·일대·블록' 같은 꼬리를 떼고, 못 찾으면 읍면동(대략 위치)
  function bunAddr(x) {
    var a = String(x.addr || '').replace(/\(.*?\)/g, ' ').split(',')[0].replace(/(수원|고양|용인|창원|화성)특례시/, '$1시').replace(/(번지)?\s*(일원|일대|외\s*\d*\s*필지|외)(\s.*)?$/, '').replace(/번지/g, '').replace(/\s+[A-Za-z0-9-]*BL\b.*$/i, '').replace(/\s+/g, ' ').trim();
    return a;
  }
  function bunLocPos(x) { // {lat,lng,ap}: 주소 위치, 없으면 읍면동 위치(대략)
    var a = bunAddr(x), g = a ? GEO[a] : false;
    if (g) return { lat: g.lat, lng: g.lng, ap: false };
    if (g === undefined && a) return undefined;
    if (!x.dong) return null;
    var dg = GEO[dongAddr2(x.sgg, x.dong)];
    if (dg === undefined) return undefined;
    return dg ? { lat: dg.lat, lng: dg.lng, ap: true } : null;
  }
  function bunGo(it) {
    var x = it.locs.filter(function (y) { return y.sgg; })[0];
    if (!x) { status('이 공고는 ' + (it.sdn || '지역') + ' 단위로만 공고돼 지도 위치가 없습니다'); setTimeout(function () { status(); }, 2600); return; }
    var p = bunLocPos(x);
    var go = function (q) { if (!q) { status('이 공고의 위치를 찾지 못했습니다'); setTimeout(function () { status(); }, 2400); return; } fitLock = Date.now() + 1500; map.setLevel(4); map.setCenter(LL(q)); bunPop(q, [it]); };
    if (p) { go(p); return; }
    var a = bunAddr(x), da = x.dong ? dongAddr2(x.sgg, x.dong) : '';
    function tryDong() { if (!da) { go(null); return; } if (GEO[da] !== undefined) { go(GEO[da] || null); return; } gc.addressSearch(da, function (r, s2) { var h = s2 === kakao.maps.services.Status.OK && r && r[0]; GEO[da] = h ? { lat: +h.y, lng: +h.x } : false; go(GEO[da] || null); }); }
    if (a && GEO[a] === undefined) gc.addressSearch(a, function (r, s2) { var h = s2 === kakao.maps.services.Status.OK && r && r[0]; GEO[a] = h ? { lat: +h.y, lng: +h.x } : false; if (GEO[a]) go(GEO[a]); else tryDong(); });
    else tryDong();
  }
  // 목록 칸: 조회 지역의 공고(마감 가까운 순). 누르면 지도에서 그 공고
  var BUL = { k: '', v: null };
  function bunScopeList() {
    var k = st.reg + '|' + BUN.items.length + '|' + BUN.today; if (BUL.k === k) return BUL.v;
    var arr = BUN.items.filter(bunInScope);
    BUL = { k: k, v: { n: arr.length, top: bunSort(arr), arr: arr } }; return BUL.v;
  }
  function bunCsvRows(arr) {
    return arr.map(function (it) {
      var d = it.dt, x = it.locs[0] || {};
      return [it.kind, it.type, it.name, it.st2, it.sd ? regName(it.sd) : it.sdn || '', x.sgg ? (REG.sg[x.sgg] ? REG.sg[x.sgg].nm : x.sgg) : '', x.dong || '', x.addr || '', it.locs.length,
        it.hh || '', it.ar ? it.ar[0] : '', it.ar ? it.ar[1] : '', it.pr ? it.pk : '', it.pr ? it.pr[0] : '', it.pr ? it.pr[1] : '', it.dep ? it.dep[0] : '', it.dep ? it.dep[1] : '', it.rent ? it.rent[0] : '', it.rent ? it.rent[1] : '',
        d.pb || '', d.rs || '', d.re === '9999-12-31' ? '상시' : d.re || '', d.wn || '', d.cs || '', d.ce || '', it.cmp ? it.cmp.req : '', it.cmp ? it.cmp.hh : '', it.src === 'ch' ? '청약홈' : 'LH', it.no || '', it.url];
    });
  }
  var BUN_CSV_HEAD = ['구분', '세부 구분', '공고·단지명', '단계', '시도', '시군구', '읍면동', '공고 주소', '위치 수', '공급 세대(필지)', '전용·토지면적 최소(㎡)', '전용·토지면적 최대(㎡)', '가격 구분', '가격 최소(원)', '가격 최대(원)', '임대보증금 최소(원)', '임대보증금 최대(원)', '월임대료 최소(원)', '월임대료 최대(원)', '모집공고일', '접수 시작', '접수 마감', '당첨자 발표', '계약 시작', '계약 끝', '1순위 접수 건수', '일반공급 세대', '출처', '공고 번호', '원문 주소'];
  function bunListBox(body) {
    var L = bunScopeList(), box = el('div', 'lauc lbun'), h = el('div', 'lauc-h');
    h.appendChild(el('b', null, '분양·임대 공고 · ' + (st.reg ? regName(st.reg) : '전국') + ' ' + fmt(L.n) + '건'));
    h.appendChild(el('span', null, '마감 가까운 순')); box.appendChild(h);
    if (L.top.length) {
      L.top.slice(0, 6).forEach(function (a) { var r = btn('ap-r', null); r.appendChild(bunTag(a)); r.appendChild(el('b', null, a.name)); r.appendChild(el('span', null, [a.type, bunPrice(a, true), bunWhen(a)].filter(Boolean).join(' · '))); r.addEventListener('click', function () { bunGo(a); }); box.appendChild(r); });
      var ft = el('div', 'tblfoot'); ft.appendChild(csvBtn('공고 목록 CSV', function () { return (st.reg ? regName(st.reg) : '전국') + '_분양임대공고_' + bunBuilt().slice(0, 10); }, function () { return BUN_CSV_HEAD; }, function () { return bunCsvRows(L.top); }));
      var more = el('a', 'lnk', '공고 화면에서 모두 보기 →'); more.href = '../#realty/bunyang' + (st.reg ? '/r=' + st.reg.slice(0, 2) + (st.reg.length === 5 ? '/s=' + st.reg : '') : ''); ft.appendChild(more);
      ft.appendChild(el('p', 'note', '마감 가까운 순 ' + Math.min(6, L.n) + '건 · CSV에는 ' + fmt(L.n) + '건 모두')); box.appendChild(ft);
    } else box.appendChild(el('p', 'note', '지금 이 지역에 진행 중인 분양·임대 공고가 없습니다.'));
    box.appendChild(el('p', 'src', bunSrcTxt()));
    body.appendChild(box);
  }
  // 5단계 이하: 공고 위치 표지(같은 칸은 묶어 개수). 주소가 없는 공고(시도 단위 모집 등)는 개수 원에만
  function drawBun() {
    if (!bunOn() || map.getLevel() > 5) return;
    var list = nearReg(4), b = map.getBounds(), c = center(), want = [], dw = {}, proj = map.getProjection(), cell = {}, W = 56;
    BUN.items.forEach(function (it) {
      it.locs.forEach(function (x, i) {
        if (!x.sgg || list.indexOf(x.sgg) < 0) return;
        var p = bunLocPos(x);
        if (p === undefined) {
          var a = bunAddr(x), da = x.dong ? dongAddr2(x.sgg, x.dong) : '';
          if (da && GEO[da] === undefined) { if (!dw[da]) { dw[da] = 1; want.push({ a: da, b: x.bjd && x.bjd.length === 10 ? x.bjd : '', d: -1 }); } return; }
          var dp = da ? GEO[da] : null;
          if (a && GEO[a] === undefined) want.push({ a: a, d: dp ? haversine(c.lat, c.lng, dp.lat, dp.lng) : 0 });
          return;
        }
        if (!p || !inB(b, p, 0.1)) return;
        var pt = proj.containerPointFromCoords(LL(p)), k = Math.floor(pt.x / W) + ',' + Math.floor(pt.y / W);
        var cl = cell[k] || (cell[k] = { p: p, arr: [], ids: {} });
        if (!cl.ids[it.id]) { cl.ids[it.id] = 1; cl.arr.push(it); }
      });
    });
    Object.keys(cell).slice(0, 200).forEach(function (k) {
      var cl = cell[k], arr = cl.arr, a = arr[0], n = arr.length, p = cl.p;
      put('bn|' + a.id + '|' + n, p, n + '|' + a.st2 + '|' + (p.ap ? 1 : 0) + '|' + BUN.today, function () {
        var d = el('div', 'bnm' + (n > 1 ? ' n' : '') + (p.ap ? ' ap' : '')); d.appendChild(svgUse('i-home'));
        d.appendChild(document.createTextNode(n > 1 ? '공고 ' + n + '건' : a.kind + ' · ' + (a.st2 === '접수 중' ? (dTxt(a.dt.re) === '오늘' ? '오늘 마감' : dTxt(a.dt.re) + ' 마감') : a.st2 === '접수 예정' ? dTxt(a.dt.rs) + ' 접수' : a.st2)));
        d.title = n > 1 ? '분양·임대 공고 ' + n + '건 · 누르면 목록(마감 가까운 순)' : a.kind + ' · ' + a.name + ' · ' + bunWhen(a) + (p.ap ? ' · 위치는 읍면동 기준(대략)' : '');
        d.addEventListener('click', function (e) { e.stopPropagation(); bunPop(p, arr, '이곳 공고'); });
        return d;
      }, 1600, 1);
    });
    want.sort(function (x, y) { return x.d - y.d; });
    if (want.length) geoWant(want.slice(0, 120).concat(gWant).slice(0, 600)); // 공고는 수가 적어 먼저 찾음
  }

  /* ───────── 14-2. 산업단지(지역산업 겹쳐 보기): 국토교통부 「산업단지 경계도면」 ─────────
     확대하면 경계(면)와 이름, 줄이면 점. 누르면 이름·유형, 한국산업단지공단 통계에 같은 이름의 단지가 있으면 분양·입주·가동(입지·산업단지 화면과 같은 자료) */
  var IC = { st: 'idle', f: [], p: null, poly: {}, kx: null, kxp: null };
  var IC_T = { '1': ['국가', '#B93A0C'], '2': ['일반', '#1F6390'], '3': ['도시첨단', '#A0306E'], '4': ['농공', '#2B6E3A'] };
  function icOn() { return !!S.lay.ic; }
  function loadIc() {
    if (IC.p) return IC.p; IC.st = 'loading';
    IC.p = fetch('../data/raw/place/ic_boundary.geojson.gz', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      var u8 = new Uint8Array(buf);
      if (u8[0] === 0x1f && u8[1] === 0x8b) { // gzip 그대로 오면 브라우저에서 풂(서버가 풀어서 보내면 바로 읽음)
        if (typeof DecompressionStream === 'undefined') throw new Error('gzip');
        return new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      }
      return new TextDecoder('utf-8').decode(u8);
    }).then(function (txt) {
      var d = JSON.parse(txt);
      IC.f = (d.features || []).map(function (f, i) {
        var pr = f.properties || {}, rings = (f.geometry && f.geometry.coordinates) || [], ring = rings[0] || [], la = 0, ln = 0, b = [90, 180, -90, -180], ar = 0;
        ring.forEach(function (q, j) { la += q[1]; ln += q[0]; if (q[1] < b[0]) b[0] = q[1]; if (q[0] < b[1]) b[1] = q[0]; if (q[1] > b[2]) b[2] = q[1]; if (q[0] > b[3]) b[3] = q[0]; var n = ring[(j + 1) % ring.length]; ar += q[0] * n[1] - n[0] * q[1]; });
        return { i: i, nm: String(pr.DAN_NAME || '').trim(), t: String(pr.DANJI_TYPE || ''), rings: rings, c: ring.length ? { lat: la / ring.length, lng: ln / ring.length } : null, b: b, ar: Math.abs(ar) };
      }).filter(function (x) { return x.c && x.nm; });
      IC.st = 'ok'; render();
    }).catch(function () { IC.st = 'missing'; legend(); });
    return IC.p;
  }
  function icSgg(f) { if (f.sg === undefined) f.sg = ourSgg('', f.c.lat, f.c.lng) || ''; return f.sg; }
  function drawIc() {
    if (!icOn()) { Object.keys(IC.poly).forEach(function (k) { if (IC.poly[k].on) { IC.poly[k].o.setMap(null); IC.poly[k].on = false; } }); return; }
    if (IC.st === 'idle') loadIc();
    if (IC.st !== 'ok') return;
    var L = map.getLevel(), bb = map.getBounds(), sw = bb.getSouthWest(), ne = bb.getNorthEast(), dy = (ne.getLat() - sw.getLat()) * 0.2, dx = (ne.getLng() - sw.getLng()) * 0.2, used = {};
    var vis = IC.f.filter(function (f) { return f.b[2] >= sw.getLat() - dy && f.b[0] <= ne.getLat() + dy && f.b[3] >= sw.getLng() - dx && f.b[1] <= ne.getLng() + dx && (!st.reg || inScope(icSgg(f))); });
    if (L <= 9) vis.forEach(function (f) { // 경계(면)
      var x = IC.poly[f.i];
      if (!x) { var T = IC_T[f.t] || ['기타', '#5F6873']; x = IC.poly[f.i] = { o: new kakao.maps.Polygon({ path: f.rings.map(function (r) { return r.map(function (q) { return new kakao.maps.LatLng(q[1], q[0]); }); }), strokeWeight: 1.6, strokeColor: T[1], strokeOpacity: 0.9, fillColor: T[1], fillOpacity: 0.16, zIndex: 2 }), on: false }; kakao.maps.event.addListener(x.o, 'click', function () { icPop(f); }); }
      if (!x.on) { x.o.setMap(map); x.on = true; } used[f.i] = 1;
    });
    Object.keys(IC.poly).forEach(function (k) { if (!used[k] && IC.poly[k].on) { IC.poly[k].o.setMap(null); IC.poly[k].on = false; } });
    // 이름: 8단계 이하는 큰 단지부터(6 이하는 모두), 더 줄이면 국가·일반·도시첨단은 점(12 이상은 국가만)
    var lab = vis.filter(function (f) { return L <= 6 || (L <= 8 ? true : L <= 11 ? f.t !== '4' : f.t === '1'); }).sort(function (a, b) { return (a.t === '1' ? -1 : 0) - (b.t === '1' ? -1 : 0) || b.ar - a.ar; }).slice(0, L <= 8 ? 70 : 220);
    lab.forEach(function (f) {
      var T = IC_T[f.t] || ['기타', '#5F6873'], dot = L >= 9;
      put('ic|' + f.i + '|' + (dot ? 'd' : 'l'), f.c, T[0] + f.nm, function () {
        var d = el('div', 'icl' + (dot ? ' dot' : '')); d.style.setProperty('--ic', T[1]);
        if (!dot) { d.appendChild(el('em', null, T[0])); d.appendChild(document.createTextNode(f.nm)); }
        d.title = f.nm + ' (' + T[0] + '산업단지) · 누르면 분양·입주';
        d.addEventListener('click', function (e) { e.stopPropagation(); icPop(f); });
        return d;
      }, 30, 0.5);
    });
  }
  // 이름 맞추기: 괄호·번호를 빼고 끝의 '국가·일반 … 산업단지'를 떼어 비교하고, 유형(국가/일반)과 시도까지 같을 때만 같은 단지로 봄
  function icNorm(n) { return String(n || '').replace(/\(.*?\)|\[.*?\]|[①-⑳▷]|\s|·/g, '').replace(/(국가|일반|도시첨단|농공|외국인투자)?(산업단지|산단|단지|지역)?$/, ''); }
  var IC_KX = { '1': ['국가'], '2': ['일반'], '3': ['일반', '도시첨단'] };
  function icPop(f) {
    var T = IC_T[f.t] || ['기타', '#5F6873'], sg = icSgg(f), lines = [T[0] + '산업단지' + (sg && REG.sg[sg] ? ' · ' + regFull(sg) + ' 부근' : '')];
    function show(extra) { infoPop(f.c, f.nm + ' 산업단지', lines.concat(extra || []), '경계: 국토교통부 「산업단지 경계도면」(공공데이터포털)' + (extra && extra.length > 1 ? ' · 분양·입주: 한국산업단지공단 「전국산업단지현황통계」(' + kxQ() + ')' : '') + ' · 입지·산업단지 화면에서 자세히'); }
    show(['분양·입주 현황을 찾는 중']);
    if (!IC.kxp) IC.kxp = getJSON('../place/data.json').then(function (d) { IC.kx = d && d.kicox; return IC.kx; }, function () { IC.kx = null; return null; });
    IC.kxp.then(function (kx) {
      var rows = kx && kx.rows && IC_KX[f.t] ? kx.rows.filter(function (r) { return icNorm(r.name) === icNorm(f.nm) && IC_KX[f.t].indexOf(r.type) >= 0 && (!sg || !SHORT[sg.slice(0, 2)] || r.sido === SHORT[sg.slice(0, 2)]); }) : [];
      if (rows.length !== 1) { show([!kx ? '' : f.t === '4' ? '농공단지는 한국산업단지공단 「전국산업단지현황통계」 단지별 표에 없어 분양·입주는 싣지 않음' : '한국산업단지공단 통계에서 같은 이름의 단지를 하나로 찾지 못해 분양·입주는 싣지 않음']); return; }
      var r = rows[0], ex = [];
      if (r.area != null) ex.push('지정 면적 ' + fmt(r.area) + '천㎡');
      if (r.sale != null) ex.push('분양률 ' + fmt(r.sale, 1) + '%');
      if (r.tenant != null) ex.push('입주업체 ' + fmt(r.tenant) + '개' + (r.op != null ? ' · 가동 ' + fmt(r.op) + '개' : ''));
      if (r.state) ex.push('조성 ' + r.state);
      show(ex.length ? ex : ['분양·입주 값이 공표되지 않음']);
    });
  }
  function kxQ() { var q = String((IC.kx && IC.kx.q) || ''); return q.length === 8 ? q.slice(0, 4) + '.' + q.slice(4, 6) + '.' + q.slice(6) + ' 기준' : '최근'; }

  /* ───────── 15. 재기 도구(반경·거리·면적)·로드뷰·내 위치 ───────── */
  var TOOL = { k: null, pts: [], objs: [], c: null, r: 500, drag: false, lab: [] };
  function toolClear() { TOOL.objs.concat(TOOL.lab).forEach(function (o) { o.setMap(null); }); TOOL.objs = []; TOOL.lab = []; TOOL.pts = []; TOOL.c = null; }
  function toolEnd() { toolClear(); TOOL.k = null; $('#toolbar').hidden = true; try { map.setCursor(''); } catch (e) { /* 옛 SDK */ } ctlState(); }
  function toolStart(k) { var same = TOOL.k === k; toolEnd(); if (same) return; TOOL.k = k; try { map.setCursor('crosshair'); } catch (e) { /* 무시 */ } toolBar(); ctlState(); }
  function toolBar() {
    var tb = $('#toolbar'); clear(tb); tb.hidden = false;
    var k = TOOL.k;
    if (k === 'radius') {
      tb.appendChild(el('b', null, '반경'));
      var seg = el('div', 'seg');
      [[300, '300m'], [500, '500m'], [1000, '1km'], [2000, '2km'], [0, '끌어서']].forEach(function (o) { var b = btn('', o[1]); b.setAttribute('aria-pressed', (o[0] ? TOOL.r === o[0] && !TOOL.drag : TOOL.drag) ? 'true' : 'false'); b.addEventListener('click', function () { if (o[0]) { TOOL.r = o[0]; TOOL.drag = false; } else TOOL.drag = true; if (TOOL.c) { radiusDraw(); if (o[0]) radiusFit(); } toolBar(); }); seg.appendChild(b); });
      tb.appendChild(seg);
      if (!TOOL.c) tb.appendChild(el('span', null, '지도에서 가운데를 누르세요'));
      else { var sm = radiusSum(); tb.appendChild(el('span', 'v', sm.txt)); tb.appendChild(csvBtn('CSV', function () { return '반경' + distTxt(TOOL.r) + '_거래'; }, function () { return ['단지·필지', '유형', '주소(법정동·지번)', '계약일', '면적(㎡)', '층', '가격·보증금(만 원)', '월세(만 원)', '해제사유 발생일']; }, function () { return sm.rows; })); }
    } else if (k === 'dist') {
      tb.appendChild(el('b', null, '거리 재기'));
      tb.appendChild(el('span', TOOL.pts.length > 1 ? 'v' : null, TOOL.pts.length > 1 ? '모두 ' + distTxt(lineLen()) : '지도에서 점을 차례로 누르세요'));
    } else if (k === 'area') {
      tb.appendChild(el('b', null, '면적 재기'));
      var ar = TOOL.pts.length > 2 ? polyArea() : 0;
      tb.appendChild(el('span', ar ? 'v' : null, ar ? fmt(ar, 0) + '㎡ · ' + fmt(ar / PY, 1) + '평' : '지도에서 꼭짓점을 차례로 누르세요'));
    }
    if (k !== 'radius' && TOOL.pts.length) { var u = btn('btn', '되돌리기', 'i-undo'); u.addEventListener('click', function () { TOOL.pts.pop(); toolRedraw(); toolBar(); }); tb.appendChild(u); }
    var cl = btn('btn', '지우기', 'i-trash'); cl.addEventListener('click', function () { toolClear(); toolBar(); }); tb.appendChild(cl);
    var x = btn('btn', '닫기', 'i-close'); x.addEventListener('click', toolEnd); tb.appendChild(x);
  }
  function lineLen() { var t = 0; for (var i = 1; i < TOOL.pts.length; i++) t += haversine(TOOL.pts[i - 1].lat, TOOL.pts[i - 1].lng, TOOL.pts[i].lat, TOOL.pts[i].lng); return t; }
  function polyArea() { var pg = new kakao.maps.Polygon({ path: TOOL.pts.map(LL) }); return pg.getArea(); }
  function toolRedraw() {
    TOOL.objs.concat(TOOL.lab).forEach(function (o) { o.setMap(null); }); TOOL.objs = []; TOOL.lab = [];
    var col = '#B4531F';
    if (TOOL.k === 'dist' && TOOL.pts.length) {
      var pl = new kakao.maps.Polyline({ path: TOOL.pts.map(LL), strokeWeight: 3, strokeColor: col, strokeOpacity: 0.95, zIndex: 50 }); pl.setMap(map); TOOL.objs.push(pl);
      var acc = 0; TOOL.pts.forEach(function (p, i) { if (i) acc += haversine(TOOL.pts[i - 1].lat, TOOL.pts[i - 1].lng, p.lat, p.lng); var d = el('div', 'mlab', i ? distTxt(acc) : '시작'); if (i && i === TOOL.pts.length - 1) { d.textContent = ''; d.appendChild(document.createTextNode('모두 ' + distTxt(acc))); } var o = new kakao.maps.CustomOverlay({ position: LL(p), content: d, yAnchor: 1.4, zIndex: 60 }); o.setMap(map); TOOL.lab.push(o); });
    }
    if (TOOL.k === 'area' && TOOL.pts.length) {
      var pg = new kakao.maps.Polygon({ path: TOOL.pts.map(LL), strokeWeight: 3, strokeColor: col, strokeOpacity: 0.95, fillColor: col, fillOpacity: 0.12, zIndex: 50 }); pg.setMap(map); TOOL.objs.push(pg);
      if (TOOL.pts.length > 2) { var ar = pg.getArea(), cx = 0, cy = 0; TOOL.pts.forEach(function (p) { cx += p.lat; cy += p.lng; }); var d2 = el('div', 'mlab', fmt(ar, 0) + '㎡'); d2.appendChild(el('small', null, fmt(ar / PY, 1) + '평')); var o2 = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(cx / TOOL.pts.length, cy / TOOL.pts.length), content: d2, zIndex: 60 }); o2.setMap(map); TOOL.lab.push(o2); }
    }
  }
  function radiusDraw() {
    TOOL.objs.concat(TOOL.lab).forEach(function (o) { o.setMap(null); }); TOOL.objs = []; TOOL.lab = [];
    if (!TOOL.c) return;
    var ci = new kakao.maps.Circle({ center: LL(TOOL.c), radius: TOOL.r, strokeWeight: 2, strokeColor: '#1D5674', strokeOpacity: 0.9, strokeStyle: 'dash', fillColor: '#1D5674', fillOpacity: 0.07, zIndex: 40 }); ci.setMap(map); TOOL.objs.push(ci);
    var d = el('div', 'mlab', '반경 ' + distTxt(TOOL.r)), o = new kakao.maps.CustomOverlay({ position: LL(TOOL.c), content: d, yAnchor: 1.6, zIndex: 60 }); o.setMap(map); TOOL.lab.push(o);
  }
  function radiusFit() { var c = TOOL.objs[0]; if (c && c.getBounds) try { map.setBounds(c.getBounds(), 60, 90, 110, 60); } catch (e) { /* 옛 SDK */ } }
  function radiusSum() {
    var c = TOOL.c, R = TOOL.r, sites = 0, deals = 0, rows = [];
    loadedSites(nearSgg(4)).forEach(function (s) {
      var p = sitePos(s); if (!p || p.ap) return; var d = haversine(c.lat, c.lng, p.lat, p.lng); if (d > R) return;
      var k = 0; s.d.forEach(function (r) { if (!passRow(s, r)) return; if (!r[s.C.cancel]) k++; rows.push([siteTitle(s), tName(s.t), addrOf(s), r[s.C.ymd], areaOf(s, r), s.C.floor != null ? r[s.C.floor] : '', priceOf(s, r), isRent(s.t) ? r[s.C.rent] : '', r[s.C.cancel] || '']); });
      if (k) { sites++; deals += k; }
    });
    var au = 0; if (AUC.state === 'ok') AUC.items.forEach(function (a) { var g = sggInfo(a.sgg) || {}, ad = a.addr && /\S+\s\S+/.test(a.addr) ? a.addr : [g.sido, g.name, a.dong, a.jibun].filter(Boolean).join(' '), p = GEO[ad]; if (p && haversine(c.lat, c.lng, p.lat, p.lng) <= R) au++; });
    var pn = 0; if (PIXS === 'ok') Object.keys(PFR).forEach(function (k) { PFR[k].forEach(function (p) { if (haversine(c.lat, c.lng, p.lat, p.lng) <= R) pn++; }); });
    var txt = '단지·필지 ' + fmt(sites) + '곳 · 거래 ' + fmt(deals) + '건(' + perTxt() + ')' + (AUC.state === 'ok' ? ' · 공매 ' + au + '건' : '') + (pn ? ' · 생활시설 ' + fmt(pn) + '곳(불러온 종류)' : '');
    return { txt: txt, rows: rows };
  }
  function toolClick(ll) {
    var p = { lat: ll.getLat(), lng: ll.getLng() };
    if (TOOL.k === 'radius') { if (TOOL.drag && TOOL.c && !TOOL.fixed) { TOOL.fixed = true; toolBar(); return; } TOOL.c = p; TOOL.fixed = !TOOL.drag; radiusDraw(); if (!TOOL.drag) radiusFit(); toolBar(); return; }
    TOOL.pts.push(p); toolRedraw(); toolBar();
  }
  function toolMove(ll) { if (TOOL.k === 'radius' && TOOL.drag && TOOL.c && !TOOL.fixed) { TOOL.r = Math.max(50, Math.round(haversine(TOOL.c.lat, TOOL.c.lng, ll.getLat(), ll.getLng()) / 10) * 10); radiusDraw(); } }

  var RVMODE = false;
  function openRv(title, pos) {
    if (!pos) return;
    $('#rv').hidden = false; $('#rv-title').textContent = title + ' 로드뷰';
    if (!rv) { rv = new kakao.maps.Roadview($('#rvbox')); rvc = new kakao.maps.RoadviewClient(); }
    rvc.getNearestPanoId(LL(pos), 300, function (id) {
      if (id) { rv.setPanoId(id, LL(pos)); setTimeout(function () { rv.relayout(); }, 60); }
      else $('#rv-title').textContent = title + ' · 300m 안에 로드뷰 사진이 없습니다';
    });
  }
  var myMk = null;
  function locate() {
    if (myMk) { myMk.setMap(null); myMk = null; ctlState(); return; }
    if (!navigator.geolocation) { status('이 브라우저는 위치 확인을 지원하지 않습니다'); setTimeout(function () { status(); }, 2500); return; }
    navigator.geolocation.getCurrentPosition(function (p) {
      var ll = new kakao.maps.LatLng(p.coords.latitude, p.coords.longitude);
      myMk = new kakao.maps.CustomOverlay({ position: ll, content: el('div', 'my'), zIndex: 3500 }); myMk.setMap(map); map.setLevel(4); map.panTo(ll); ctlState();
    }, function () { status('내 위치를 확인하지 못했습니다(브라우저 위치 권한)'); setTimeout(function () { status(); }, 3000); }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
  }

  /* ───────── 15-2. 길찾기·생활권 원·관심 필지·화면 링크 ─────────
     - 길찾기: 지도에서는 두 점과 직선거리만 그리고, 실제 경로·시간은 카카오맵 공식 길찾기 링크(map.kakao.com/link/by/{car|traffic|walk}/이름,위도,경도/이름,위도,경도)로 새 창에서 연다.
       (카카오 지도 Web API 가이드 「지도 URL」 형식. 앱 전용 주소는 가이드에 없어 쓰지 않음.) 내 위치는 누를 때만 묻고 메모리에만 둔다.
     - 생활권 원: 고른 점에서 직선 500m·1km·2km 원과 그 안 생활정보 수(직선거리 기준).
     - 관심 필지: 이 브라우저에만 20곳까지(주소·고유번호 등 글자만 저장, 카카오 좌표는 저장하지 않고 열 때 다시 찾음). 2~3곳 나란히 비교. */
  var RT = { from: null, to: null, pick: '', objs: [] }, CTX = { ov: null, until: 0 };
  function rtName(s) { return String(s || '지점').replace(/[,/\\#?]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || '지점'; }
  function rtPt(p) { return encodeURIComponent(rtName(p.name)) + ',' + (+p.lat).toFixed(6) + ',' + (+p.lng).toFixed(6); }
  function rtUrl(by) { return RT.from && RT.to ? 'https://map.kakao.com/link/by/' + by + '/' + rtPt(RT.from) + '/' + rtPt(RT.to) : RT.to ? 'https://map.kakao.com/link/to/' + rtPt(RT.to) : ''; }
  function rtSet(which, pt) {
    var o = RT[which] = pt ? { name: pt.name, lat: pt.lat, lng: pt.lng, my: !!pt.my } : null; RT.pick = ''; ctxClose(); rtDraw(); rtBox(); ctlState();
    if (o && !o.my && o.name === '지도에서 고른 곳') { // 고른 점은 주소로 이름 붙임(카카오 좌표→주소, 메모리에만)
      gc.coord2Address(o.lng, o.lat, function (r, s2) {
        var a = s2 === kakao.maps.services.Status.OK && r && r[0]; if (!a || RT[which] !== o) return;
        o.name = (a.road_address && a.road_address.building_name) || (a.address && a.address.address_name) || (a.road_address && a.road_address.address_name) || o.name; rtDraw(); rtBox();
      });
    }
    if (RT.from && RT.to) { // 두 점이 다 보이게(길찾기 상자·도구 단추 자리를 비움)
      var bb = new kakao.maps.LatLngBounds(); bb.extend(LL(RT.from)); bb.extend(LL(RT.to)); fitLock = Date.now() + 1500;
      try { if (isPhone()) map.setBounds(bb, 220, 110, 280, 90); else map.setBounds(bb, 140, 120, 140, 420); } catch (e) { map.setBounds(bb); }
    }
  }
  function rtMine(which) {
    if (!navigator.geolocation) { status('이 브라우저는 위치 확인을 지원하지 않습니다'); setTimeout(function () { status(); }, 2500); return; }
    status('내 위치를 확인하는 중');
    navigator.geolocation.getCurrentPosition(function (p) { status(); rtSet(which, { name: '내 위치', lat: p.coords.latitude, lng: p.coords.longitude, my: true }); },
      function () { status('내 위치를 확인하지 못했습니다(브라우저 위치 권한)'); setTimeout(function () { status(); }, 3000); }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
  }
  function rtClear() { RT.objs.forEach(function (o) { o.setMap(null); }); RT.objs = []; }
  function rtDraw() {
    rtClear();
    [['from', '출발'], ['to', '도착']].forEach(function (x) {
      var p = RT[x[0]]; if (!p) return;
      var d = el('div', 'rtpin ' + x[0]); d.appendChild(el('b', null, x[1])); d.appendChild(el('span', null, rtName(p.name)));
      var o = new kakao.maps.CustomOverlay({ position: LL(p), content: d, yAnchor: 1.15, zIndex: 4200 }); o.setMap(map); RT.objs.push(o);
    });
    if (RT.from && RT.to) {
      var ln = new kakao.maps.Polyline({ path: [LL(RT.from), LL(RT.to)], strokeWeight: 3, strokeColor: css('--accent') || '#1D5674', strokeOpacity: 0.9, strokeStyle: 'shortdash', zIndex: 60 }); ln.setMap(map); RT.objs.push(ln);
      var m = el('div', 'rtdist', '직선거리 ' + distTxt(haversine(RT.from.lat, RT.from.lng, RT.to.lat, RT.to.lng)));
      var o2 = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng((RT.from.lat + RT.to.lat) / 2, (RT.from.lng + RT.to.lng) / 2), content: m, yAnchor: 0.5, zIndex: 4150 }); o2.setMap(map); RT.objs.push(o2);
    }
  }
  // 길찾기 상자(지도 위): 출발·도착, 직선거리, 카카오맵 길찾기 링크(자동차·대중교통·도보)
  function rtBox() {
    var box = $('#rtbox');
    if (!box) { box = el('section', 'rtbox'); box.id = 'rtbox'; box.setAttribute('aria-label', '길찾기'); $('#mapwrap').appendChild(box); }
    if (!RT.from && !RT.to && !RT.pick && !RT.open) { box.hidden = true; return; }
    clear(box); box.hidden = false;
    var compact = isPhone() && RT.from && RT.to && !RT.wide; box.classList.toggle('cmp', !!compact); // 휴대폰: 두 점을 정하면 한 줄로(지도가 가리지 않게)
    var hd = el('div', 'rt-h'); hd.appendChild(svgUse('i-route')); hd.appendChild(el('b', null, compact ? rtName(RT.from.name) + ' → ' + rtName(RT.to.name) : '길찾기'));
    var x = btn('ib', null, 'i-close', '길찾기 닫기'); x.addEventListener('click', rtClose); hd.appendChild(x); box.appendChild(hd);
    if (compact) {
      var cl = el('p', 'rt-d', '직선거리 ' + distTxt(haversine(RT.from.lat, RT.from.lng, RT.to.lat, RT.to.lng)) + ' · ');
      var more = btn('lnk', '출발·도착 고치기'); more.addEventListener('click', function () { RT.wide = true; rtBox(); }); cl.appendChild(more); box.appendChild(cl);
    }
    if (!compact) [['from', '출발'], ['to', '도착']].forEach(function (w) {
      var p = RT[w[0]], row = el('div', 'rt-row ' + w[0]); row.appendChild(el('em', null, w[1]));
      if (p) { row.appendChild(el('span', 'nm', rtName(p.name))); var c = btn('lnk', '지우기'); c.addEventListener('click', function () { rtSet(w[0], null); }); row.appendChild(c); }
      else if (RT.pick === w[0]) row.appendChild(el('span', 'nm pick', '지도에서 ' + w[1] + '점을 누르세요'));
      else {
        var me = btn('lnk', '내 위치'); me.title = '누를 때만 브라우저에 위치를 묻습니다'; me.addEventListener('click', function () { rtMine(w[0]); }); row.appendChild(me);
        var pk = btn('lnk', '지도에서 고르기'); pk.addEventListener('click', function () { RT.pick = w[0]; rtBox(); status('지도에서 ' + w[1] + '점을 누르세요 · Esc 취소'); }); row.appendChild(pk);
        var cc = btn('lnk', '지도 가운데'); cc.title = '지금 지도 화면 가운데를 ' + w[1] + '점으로'; cc.addEventListener('click', function () { var c0 = center(); rtSet(w[0], { name: '지도에서 고른 곳', lat: c0.lat, lng: c0.lng }); }); row.appendChild(cc);
      }
      box.appendChild(row);
    });
    if (RT.from && RT.to && !compact) {
      var sw = btn('lnk rt-sw', '출발·도착 바꾸기'); sw.addEventListener('click', function () { var t = RT.from; RT.from = RT.to; RT.to = t; rtDraw(); rtBox(); }); box.appendChild(sw);
      box.appendChild(el('p', 'rt-d', '두 점 직선거리 ' + distTxt(haversine(RT.from.lat, RT.from.lng, RT.to.lat, RT.to.lng)) + ' · 실제 길·시간은 카카오맵에서'));
    }
    var go = el('div', 'rt-go');
    if (RT.to) {
      [['car', '자동차'], ['traffic', '대중교통'], ['walk', '도보']].forEach(function (m) {
        var a = el('a', 'btn' + (RT.from ? '' : ' off'), m[1]); a.target = '_blank'; a.rel = 'noopener';
        if (RT.from) { a.href = rtUrl(m[0]); a.title = '카카오맵에서 ' + m[1] + ' 길찾기(새 창)'; a.appendChild(svgUse('i-ext')); }
        else { a.setAttribute('aria-disabled', 'true'); a.title = '출발점을 정하면 열립니다'; a.addEventListener('click', function (e) { e.preventDefault(); status('출발점을 먼저 정하세요(내 위치·지도에서 고르기)'); setTimeout(function () { status(); }, 2400); }); }
        go.appendChild(a);
      });
      if (!RT.from) { var k2 = el('a', 'lnk', '출발지는 카카오맵에서 정하기 ↗'); k2.href = rtUrl(); k2.target = '_blank'; k2.rel = 'noopener'; go.appendChild(k2); }
    } else go.appendChild(el('p', 'rt-d', '도착점을 정하면 카카오맵 길찾기(자동차·대중교통·도보)로 이어집니다.'));
    box.appendChild(go);
    box.appendChild(el('p', 'src', compact ? '경로·시간은 카카오맵에서(이 사이트는 계산하지 않음)' : '경로·소요 시간은 이 사이트가 계산하지 않습니다(카카오맵 공식 길찾기 화면으로 연결)'));
  }
  function rtClose() { RT.from = RT.to = null; RT.pick = ''; RT.open = false; RT.wide = false; rtClear(); rtBox(); ctlState(); status(); }
  // 카드·상자에 붙이는 작은 단추 줄: 여기까지 길찾기 · 여기서 출발 · 생활권 원 · (관심 저장)
  function placeActs(name, pos, fav) {
    var w = el('div', 'pacts');
    var t = btn('pa', '여기까지 길찾기', 'i-route'); t.addEventListener('click', function (e) { e.stopPropagation(); rtSet('to', { name: name, lat: pos.lat, lng: pos.lng }); }); w.appendChild(t);
    var f = btn('pa', '여기서 출발'); f.addEventListener('click', function (e) { e.stopPropagation(); rtSet('from', { name: name, lat: pos.lat, lng: pos.lng }); }); w.appendChild(f);
    var r = btn('pa', '생활권 원', 'i-rings'); r.title = '직선 500m·1km·2km 안 생활시설 수'; r.addEventListener('click', function (e) { e.stopPropagation(); rings({ name: name, lat: pos.lat, lng: pos.lng }); }); w.appendChild(r);
    if (fav) w.appendChild(favBtn(fav));
    return w;
  }
  // 지도 오른쪽 단추(PC)·길게 누르기(휴대폰) 메뉴
  function ctxOpen(ll) {
    ctxClose();
    var p = { lat: ll.getLat(), lng: ll.getLng() }, nm = '지도에서 고른 곳';
    var d = el('div', 'ctxm'); d.setAttribute('role', 'menu'); d.setAttribute('aria-label', '이 지점');
    [['여기서 출발', function () { rtSet('from', { name: nm, lat: p.lat, lng: p.lng }); }], ['여기까지 길찾기', function () { rtSet('to', { name: nm, lat: p.lat, lng: p.lng }); }],
      ['생활권 원(직선 500m·1km·2km)', function () { ctxClose(); rings({ name: nm, lat: p.lat, lng: p.lng }); }],
      ['이 필지 정보', function () { ctxClose(); identify(ll); }], ['이 위치 링크 복사', function () { ctxClose(); copyView(p); }]].forEach(function (it, i) {
      var b = btn('', it[0]); b.setAttribute('role', 'menuitem'); b.addEventListener('click', function (e) { e.stopPropagation(); it[1](); });
      b.addEventListener('keydown', function (e) { var bs = d.querySelectorAll('button'), k = Array.prototype.indexOf.call(bs, b); if (e.key === 'ArrowDown') { e.preventDefault(); bs[(k + 1) % bs.length].focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); bs[(k - 1 + bs.length) % bs.length].focus(); } });
      d.appendChild(b);
    });
    ['pointerdown', 'wheel', 'touchstart', 'dblclick', 'contextmenu'].forEach(function (ev) { d.addEventListener(ev, function (e) { e.stopPropagation(); }); });
    CTX.ov = new kakao.maps.CustomOverlay({ position: ll, content: d, xAnchor: 0, yAnchor: 0, zIndex: 4300, clickable: true }); CTX.ov.setMap(map);
    setTimeout(function () { var b0 = d.querySelector('button'); if (b0) try { b0.focus({ preventScroll: true }); } catch (e) { b0.focus(); } }, 30);
  }
  function ctxClose() { if (CTX.ov) { CTX.ov.setMap(null); CTX.ov = null; } }
  function ctxBind() {
    kakao.maps.event.addListener(map, 'rightclick', function (e) { CTX.until = Date.now() + 400; ctxOpen(e.latLng); });
    var m = $('#map'), t = null, s0 = null;
    m.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    m.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { clearTimeout(t); return; }
      var tc = e.touches[0]; s0 = { x: tc.clientX, y: tc.clientY };
      clearTimeout(t); t = setTimeout(function () {
        var r = m.getBoundingClientRect(), ll = map.getProjection().coordsFromContainerPoint(new kakao.maps.Point(s0.x - r.left, s0.y - r.top));
        CTX.until = Date.now() + 900; ctxOpen(ll); if (navigator.vibrate) try { navigator.vibrate(15); } catch (x) { /* 무시 */ }
      }, 600);
    }, { passive: true });
    m.addEventListener('touchmove', function (e) { if (!s0 || !e.touches[0]) return; if (Math.abs(e.touches[0].clientX - s0.x) > 10 || Math.abs(e.touches[0].clientY - s0.y) > 10) clearTimeout(t); }, { passive: true });
    ['touchend', 'touchcancel'].forEach(function (ev) { m.addEventListener(ev, function () { clearTimeout(t); }, { passive: true }); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var fm = $('#favm'); if (fm && !fm.hidden) { favClose(); return; }
      if (CTX.ov) { ctxClose(); return; }
      if (RT.pick) { RT.pick = ''; rtBox(); status(); return; }
      if (RG.objs.length) { ringsClear(); }
    });
  }
  // 지도 누르기 가로채기(길찾기 점 고르기·메뉴 직후 누름 무시): 처리했으면 true
  function ctxClick(ll) {
    if (Date.now() < CTX.until) return true;
    if (CTX.ov) { ctxClose(); return true; }
    if (RT.pick) { rtSet(RT.pick, { name: '지도에서 고른 곳', lat: ll.getLat(), lng: ll.getLng() }); return true; }
    return false;
  }

  /* 생활권 원: 직선 500m·1km·2km 원 + 그 안 생활정보 수 */
  var RG = { objs: [], seq: 0 };
  function ringsClear() { RG.objs.forEach(function (o) { o.setMap(null); }); RG.objs = []; RG.seq++; var b = $('#rgbox'); if (b) b.hidden = true; }
  function rings(pt) {
    ringsClear(); var my = RG.seq, ac = css('--accent') || '#1D5674';
    [[500, '500m', 'solid'], [1000, '1km', 'shortdash'], [2000, '2km', 'dash']].forEach(function (r) {
      var c = new kakao.maps.Circle({ center: LL(pt), radius: r[0], strokeWeight: 2, strokeColor: ac, strokeOpacity: 0.85, strokeStyle: r[2], fillColor: ac, fillOpacity: r[0] === 500 ? 0.06 : 0.025, zIndex: 30 }); c.setMap(map); RG.objs.push(c);
      var lb = el('div', 'rglab', r[1]), top = new kakao.maps.LatLng(pt.lat + r[0] / 111320, pt.lng);
      var o = new kakao.maps.CustomOverlay({ position: top, content: lb, yAnchor: 0.5, zIndex: 31 }); o.setMap(map); RG.objs.push(o);
    });
    var cm = new kakao.maps.CustomOverlay({ position: LL(pt), content: el('div', 'rgc'), yAnchor: 0.5, zIndex: 32 }); cm.setMap(map); RG.objs.push(cm);
    fitLock = Date.now() + 1500; map.setLevel(Math.max(map.getLevel(), 6)); map.panTo(LL(pt));
    var box = $('#rgbox');
    if (!box) { box = el('section', 'rgbox'); box.id = 'rgbox'; box.setAttribute('aria-label', '생활권 원'); $('#mapwrap').appendChild(box); }
    clear(box); box.hidden = false;
    var hd = el('div', 'rt-h'), hb = el('b', null, '생활권 원 · ' + rtName(pt.name)); hd.appendChild(svgUse('i-rings')); hd.appendChild(hb);
    if (pt.name === '지도에서 고른 곳') gc.coord2Address(pt.lng, pt.lat, function (r, s2) { var a0 = s2 === kakao.maps.services.Status.OK && r && r[0]; if (a0 && my === RG.seq) hb.textContent = '생활권 원 · ' + rtName((a0.road_address && a0.road_address.building_name) || (a0.address && a0.address.address_name) || pt.name); });
    var x = btn('ib', null, 'i-close', '생활권 원 닫기'); x.addEventListener('click', ringsClear); hd.appendChild(x); box.appendChild(hd);
    var hold = el('div'); hold.appendChild(el('div', 'sk')); box.appendChild(hold);
    box.appendChild(el('p', 'src', '직선거리 기준, 실제 이동거리와 다름 · 자료: 공공데이터포털 생활정보(종류별 출처는 필지 정보의 주변 탭)'));
    loadPoiIndex().then(function () {
      if (my !== RG.seq) return; clear(hold);
      if (PIXS !== 'ok') { hold.appendChild(el('p', 'note', '생활정보 위치 자료를 준비하고 있습니다.')); return; }
      var sggs = poiSggNear(pt.lat, pt.lng, 15, 8), cats = Object.keys(PIX.cats).sort(function (a, b) { return GROUPS.indexOf(catInfo(a).g) - GROUPS.indexOf(catInfo(b).g); });
      Promise.all(cats.map(function (cat) { return poiRows(cat, sggs).then(function (rows) {
        var n = [0, 0, 0]; rows.forEach(function (p) { var dd = haversine(pt.lat, pt.lng, p.lat, p.lng); if (dd <= 2000) { n[2]++; if (dd <= 1000) { n[1]++; if (dd <= 500) n[0]++; } } });
        return { cat: cat, n: n };
      }); })).then(function (res) {
        if (my !== RG.seq) return;
        var rows = res.filter(function (r) { return r.n[2]; }), t = el('table', 'rgt'), th = el('tr');
        ['종류', '500m', '1km', '2km'].forEach(function (h, i) { th.appendChild(el('th', i ? 'num' : null, h)); }); var thd = el('thead'); thd.appendChild(th); t.appendChild(thd);
        var tb = el('tbody'); rows.forEach(function (r) { var ci = catInfo(r.cat), tr = el('tr'), td = el('td'), ic = el('i', 'ic'); ic.style.background = ci.c; ic.appendChild(svgUse(ci.ic)); td.appendChild(ic); td.appendChild(document.createTextNode(ci.nm)); tr.appendChild(td); r.n.forEach(function (v) { tr.appendChild(el('td', 'num', fmt(v))); }); tb.appendChild(tr); }); t.appendChild(tb);
        if (!rows.length) hold.appendChild(el('p', 'note', '직선 2km 안에 받은 생활시설 자료가 없습니다.')); else { var w = el('div', 'rgw'); w.appendChild(t); hold.appendChild(w); }
        var ft = el('div', 'tblfoot'); ft.appendChild(csvBtn('CSV', function () { return rtName(pt.name) + '_생활권_원'; }, function () { return ['분류', '종류', '직선 500m 안(곳)', '직선 1km 안(곳)', '직선 2km 안(곳)']; }, function () { return res.map(function (r) { var ci = catInfo(r.cat); return [ci.g, ci.nm, r.n[0], r.n[1], r.n[2]]; }); })); hold.appendChild(ft);
      });
    });
  }

  /* 관심 필지(이 브라우저에만, 20곳): 글자만 저장(주소·고유번호·법정동·지번·공고 번호), 위치는 열 때 다시 찾음 */
  var FKEY = 'gbstat-land-fav-v1';
  function favs() { var v = store.get(FKEY); return Array.isArray(v) ? v.filter(function (x) { return x && x.id && x.addr; }).slice(0, 20) : []; }
  function favSave(a) { store.set(FKEY, a.slice(0, 20)); }
  function favHas(id) { return favs().some(function (x) { return x.id === id; }); }
  function favBtn(it) {
    var on = favHas(it.id), b = btn('pa fav' + (on ? ' on' : ''), on ? '관심 저장됨' : '관심 필지에 저장', 'i-star'); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.addEventListener('click', function (e) {
      e.stopPropagation(); var a = favs(), i = a.map(function (x) { return x.id; }).indexOf(it.id);
      if (i >= 0) { a.splice(i, 1); favSave(a); status('관심 필지에서 뺐습니다'); }
      else if (a.length >= 20) { status('관심 필지는 20곳까지입니다 · 관심 목록에서 지운 뒤 저장하세요'); }
      else { a.unshift(Object.assign({ t: new Date().toISOString().slice(0, 10) }, it)); favSave(a); status('관심 필지에 저장했습니다(이 브라우저에만) · 지도 단추 「관심」에서 보기·비교'); }
      setTimeout(function () { status(); }, 2600);
      var now = favHas(it.id); b.classList.toggle('on', now); b.setAttribute('aria-pressed', now ? 'true' : 'false'); b.lastChild.textContent = now ? '관심 저장됨' : '관심 필지에 저장'; ctlState();
    });
    return b;
  }
  function favOf(P) { // 필지·단지 상세 → 저장할 글자
    return P.pnu ? { id: 'p:' + P.pnu, k: 'parcel', name: P.name || '', addr: P.addr, pnu: P.pnu, bjd: P.bjd, sgg: P.sgg, jb: P.jb || null, dong: P.dongNm || '' }
      : { id: 'a:' + P.addr, k: P.site ? 'site' : 'parcel', name: P.name || '', addr: P.addr, sgg: P.sgg || '', bjd: P.bjd || '', jb: P.jb || null, dong: P.dongNm || '' };
  }
  function favPos(f) { // 주소로 위치 찾기(카카오 주소 검색, 메모리에만)
    if (GEO[f.addr]) return Promise.resolve(GEO[f.addr]);
    return new Promise(function (res) { gc.addressSearch(f.addr, function (r, s2) { var h = s2 === kakao.maps.services.Status.OK && r && r[0]; GEO[f.addr] = h ? { lat: +h.y, lng: +h.x } : false; res(GEO[f.addr] || null); }); });
  }
  function favGo(f) {
    favPos(f).then(function (p) {
      if (!p) { status('이 주소의 위치를 찾지 못했습니다'); setTimeout(function () { status(); }, 2400); return; }
      favClose(); fitLock = Date.now() + 1500; map.setLevel(3); map.setCenter(LL(p)); identify(LL(p));
    });
  }
  var FV_SEL = {};
  function favOpen() {
    var m = $('#favm'); if (!m) { m = el('div', 'ld-modal favm'); m.id = 'favm'; document.body.appendChild(m); m.addEventListener('click', function (e) { if (e.target === m) favClose(); }); }
    clear(m); m.hidden = false;
    var box = el('div', 'box'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', '관심 필지');
    var hd = el('div', 'hd'), ic = el('span', 'ic'); ic.appendChild(svgUse('i-star')); hd.appendChild(ic); hd.appendChild(el('b', null, '관심 필지'));
    var x = btn('ib', null, 'i-close', '닫기'); x.addEventListener('click', favClose); hd.appendChild(x); box.appendChild(hd);
    var bd = el('div', 'bd'); box.appendChild(bd);
    var a = favs();
    bd.appendChild(el('p', 'note', a.length ? '이 브라우저에만 저장(' + a.length + '/20곳) · 2~3곳을 고르고 「나란히 비교」' : '아직 저장한 곳이 없습니다. 필지·단지 정보나 공고 상자에서 「관심 필지에 저장」을 누르세요.'));
    var ul = el('div', 'fav-l');
    a.forEach(function (f) {
      var r = el('div', 'fav-r'), l = el('label'), ck = el('input'); ck.type = 'checkbox'; ck.checked = !!FV_SEL[f.id];
      ck.addEventListener('change', function () { if (ck.checked && Object.keys(FV_SEL).filter(function (k) { return FV_SEL[k]; }).length >= 3) { ck.checked = false; status('비교는 3곳까지입니다'); setTimeout(function () { status(); }, 2000); return; } FV_SEL[f.id] = ck.checked; cmpBtn.disabled = selN() < 2; });
      l.appendChild(ck); var tx = el('span'); tx.appendChild(el('b', null, f.name || f.addr)); tx.appendChild(el('small', null, (f.name ? f.addr + ' · ' : '') + ({ parcel: '필지', site: '단지·건물', bun: '분양·임대 공고', auc: '공매 물건' }[f.k] || '') + ' · ' + f.t + ' 저장')); l.appendChild(tx); r.appendChild(l);
      var g = btn('lnk', '지도에서'); g.addEventListener('click', function () { favGo(f); }); r.appendChild(g);
      var dx = btn('lnk', '지우기'); dx.addEventListener('click', function () { favSave(favs().filter(function (y) { return y.id !== f.id; })); delete FV_SEL[f.id]; favOpen(); ctlState(); }); r.appendChild(dx);
      ul.appendChild(r);
    });
    bd.appendChild(ul);
    function selN() { return a.filter(function (f) { return FV_SEL[f.id]; }).length; }
    var acts = el('div', 'acts'), cmpBtn = btn('btn primary', '나란히 비교'); cmpBtn.disabled = selN() < 2; cmpBtn.addEventListener('click', function () { favCompare(a.filter(function (f) { return FV_SEL[f.id]; }), cmpHold); }); acts.appendChild(cmpBtn); bd.appendChild(acts);
    var cmpHold = el('div', 'fav-cmp'); bd.appendChild(cmpHold);
    m.appendChild(box);
    setTimeout(function () { try { x.focus({ preventScroll: true }); } catch (e) { x.focus(); } }, 30);
  }
  function favClose() { var m = $('#favm'); if (m) m.hidden = true; }
  // 나란히 비교: 용도지역·공시지가·면적(브이월드), 같은 지번 최근 거래(받은 실거래), 가까운 역·학교 직선거리(생활정보)
  function favCompare(list, hold) {
    clear(hold); hold.appendChild(el('div', 'sk')); hold.appendChild(el('div', 'sk'));
    var ROWS = ['구분', '주소', '용도지역', '지목', '면적', '개별공시지가', '같은 지번 최근 거래', '가까운 역(직선)', '가까운 초·중·고(직선)'];
    Promise.all(list.map(function (f) {
      var o = { f: f, v: {} };
      o.v['구분'] = { parcel: '필지', site: '단지·건물', bun: '분양·임대 공고', auc: '공매 물건' }[f.k] || '';
      o.v['주소'] = f.addr;
      var pv = f.pnu && vwKey() ? vwData('getLandCharacteristics', f.pnu, { numOfRows: 30 }).then(function (d) {
        var rs = vwRows(d).sort(function (p, q) { return (+q.stdrYear || 0) - (+p.stdrYear || 0); }), r = rs[0]; if (!r) return;
        o.v['용도지역'] = [r.prposArea1Nm, r.prposArea2Nm].filter(function (v) { return v && v !== '지정되지않음'; }).join(' · ');
        o.v['지목'] = r.lndcgrCodeNm || ''; var ar = num(r.lndpclAr); if (ar != null) o.v['면적'] = fmt(ar, ar < 100 ? 1 : 0) + '㎡(' + fmt(ar / PY, 1) + '평)';
        var pc = num(r.pblntfPclnd); if (pc) o.v['개별공시지가'] = fmt(pc) + '원/㎡(' + (r.stdrYear || '') + '년)';
      }, function () { o.vwFail = true; }) : Promise.resolve();
      var dv = Promise.resolve();
      if (f.k === 'parcel' && f.bjd && f.jb && IDX && sggInfo(f.sgg)) {
        var P = { kind: 'parcel', bjd: f.bjd, sgg: f.sgg, jb: f.jb, pnu: f.pnu, addr: f.addr, dongNm: f.dong };
        dv = loadForParcel(P, false).then(function () {
          var mm = parcelMatches(P), last = null, ls = null;
          mm.ex.forEach(function (s) { s.d.forEach(function (r) { if (r[s.C.cancel]) return; if (!last || r[s.C.ymd] > last[s.C.ymd]) { last = r; ls = s; } }); });
          o.v['같은 지번 최근 거래'] = last ? manS(priceOf(ls, last)) + '(' + ymdL(last[ls.C.ymd]) + ' · ' + TSHORT[ls.t] + ')' : '받은 자료에 없음';
        }, function () { /* 빈칸 */ });
      }
      var nv2 = favPos(f).then(function (p) {
        if (!p) return; o.p = p;
        return loadPoiIndex().then(function () {
          if (PIXS !== 'ok') return;
          var sggs = poiSggNear(p.lat, p.lng, 15, 6), pick = function (ks) { return ks.filter(function (k) { return PIX.cats[k]; }); }; // 생활정보 분류 열쇠: 역=지하철·도시철도역·철도역, 학교=초·중·고등학교
          return Promise.all([['가까운 역(직선)', pick(['subway', 'rail'])], ['가까운 초·중·고(직선)', pick(['school'])]].map(function (g) {
            return Promise.all(g[1].map(function (cat) { return poiRows(cat, sggs); })).then(function (aa) {
              var best = null, bd = 1e12; [].concat.apply([], aa).forEach(function (q) { var dd = haversine(p.lat, p.lng, q.lat, q.lng); if (dd < bd) { bd = dd; best = q; } });
              o.v[g[0]] = best && bd <= 10000 ? best.n + ' ' + distTxt(bd) : '직선 10km 안에 없음';
            });
          }));
        });
      });
      return Promise.all([pv, dv, nv2]).then(function () { return o; });
    })).then(function (os) {
      clear(hold);
      var w = el('div', 'rgw'), t = el('table', 'rgt cmp'), thd = el('thead'), tr = el('tr'); tr.appendChild(el('th', null, '항목'));
      os.forEach(function (o) { tr.appendChild(el('th', null, o.f.name || o.f.addr)); }); thd.appendChild(tr); t.appendChild(thd);
      var tb = el('tbody'); ROWS.forEach(function (k) { var r = el('tr'); r.appendChild(el('th', null, k)); os.forEach(function (o) { r.appendChild(el('td', null, o.v[k] || (o.vwFail && /^(용도지역|지목|면적|개별공시지가)$/.test(k) ? '브이월드 응답 없음' : !o.f.pnu && /^(용도지역|지목|면적|개별공시지가)$/.test(k) ? '필지 번호 없음' : '–'))); }); tb.appendChild(r); });
      if (os.length >= 2 && os[0].p && os[1].p) { var r2 = el('tr'); r2.appendChild(el('th', null, '첫 곳에서 직선거리')); os.forEach(function (o, i) { r2.appendChild(el('td', null, i === 0 ? '–' : o.p ? distTxt(haversine(os[0].p.lat, os[0].p.lng, o.p.lat, o.p.lng)) : '–')); }); tb.appendChild(r2); }
      t.appendChild(tb); w.appendChild(t); hold.appendChild(w);
      var ft = el('div', 'tblfoot'); ft.appendChild(csvBtn('비교 CSV', function () { return '관심필지_비교'; }, function () { return ['항목'].concat(os.map(function (o) { return o.f.name || o.f.addr; })); }, function () { return ROWS.map(function (k) { return [k].concat(os.map(function (o) { return o.v[k] || ''; })); }); })); hold.appendChild(ft);
      hold.appendChild(el('p', 'src', '자료: 국토교통부 브이월드 「토지특성정보」(용도지역·지목·면적·개별공시지가, 화면에서 불러와 보여 주기만 함), 국토교통부 실거래가(같은 지번, 해제 제외), 공공데이터포털 생활정보 · 거리는 직선거리(실제 이동거리와 다름)' + (vwKey() ? '' : ' · 브이월드 연결 전에는 토지 칸이 비어 있음')));
    });
  }

  /* 지금 지도 화면 링크(조회 조건 + 가운데·확대 단계 /@위도,경도,단계) 복사 */
  function viewUrl(p) {
    var h = (location.hash || '#').replace(/\/@-?[\d.]+,-?[\d.]+,\d+$/, ''), c = p || center(), lv = p ? 3 : map.getLevel();
    if (h === '#' || h === '') h = '#' + kindTok();
    return location.origin + location.pathname + h + '/@' + (+c.lat).toFixed(5) + ',' + (+c.lng).toFixed(5) + ',' + lv;
  }
  function copyView(p) {
    var u = viewUrl(p), done = function () { status('지도 화면 링크를 복사했습니다'); setTimeout(function () { status(); }, 2200); };
    var fall = function () { var ta = el('textarea'); ta.value = u; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { status('복사하지 못했습니다: ' + u); } ta.remove(); };
    try { if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(u).then(done, fall); else fall(); } catch (e) { fall(); }
  }

  /* ───────── 16. 지도 도구 단추 ───────── */
  var CTL = {};
  function ctlBuild() {
    var box = $('#ctl'); clear(box);
    function grp(items) { var g = el('div', 'grp'); items.forEach(function (it) { var b = btn('', it[1], it[2], it[3]); b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', it[4]); CTL[it[0]] = b; g.appendChild(b); }); box.appendChild(g); }
    grp([['sat', '위성', 'i-sat', '위성 지도', function () { SAT = !SAT; map.setMapTypeId(SAT ? kakao.maps.MapTypeId.HYBRID : kakao.maps.MapTypeId.ROADMAP); ctlState(); }],
      ['cad', '지적편집도', 'i-cadastral', '지적편집도(카카오)', function () { S.lay.cad = !S.lay.cad; saveS(); layers(); }],
      ['zone', '용도지역', 'i-zone', '용도지역(브이월드)', function () { S.lay.zone = !S.lay.zone; saveS(); layers(); }],
      ['age', '건물 연령', 'i-bldg', '건물 연령(브이월드, 크게 확대)', function () { if (!vwKey()) { status('건물 연령 지도는 브이월드 연결 뒤 켜집니다'); setTimeout(function () { status(); }, 2600); return; } S.lay.age = !S.lay.age; saveS(); layers(); }],
      ['rv', '로드뷰', 'i-rv', '로드뷰(길을 누르면 열림)', function () { RVMODE = !RVMODE; layers(); }]]);
    grp([['th', '주제', 'i-theme', '주제 지도: 땅의 미래·동네의 체력·산업과 일자리·안전', function () { themes(); }]]);
    grp([['all', '전체', 'i-stack', '겹쳐 보기 전체: 분양·임대 공고·공매·생활정보 전 종류·평균지가·산업단지·지적편집도를 한 번에 켜고, 다시 누르면 앞 상태로', allLayers],
      ['lp', '평균지가', 'i-tag', '평균지가(토지 매매 실거래 ㎡당, 공시지가 아님)', function () { S.lay.lp = !S.lay.lp; saveS(); if (S.lay.lp) loadSumm(); render(); ctlState(); }],
      ['ic', '산업단지', 'i-factory', '산업단지 경계·이름(국토교통부 산업단지 경계도면)', function () { S.lay.ic = !S.lay.ic; saveS(); render(); ctlState(); legend(); }],
      ['poi', '생활정보', 'i-poi', '생활정보 고르기', function () { settings('poi'); }],
      ['bun', '분양·임대', 'i-home', '분양·임대 공고(청약홈·LH)', function () { S.lay.bun = !S.lay.bun; saveS(); loadBun().then(function () { if (S.lay.bun && BUN.state !== 'ok') { status('분양·임대 공고 자료를 준비하고 있습니다'); setTimeout(function () { status(); }, 2800); } render(); ctlState(); if (st.mode === 'list') listView(); }); }],
      ['auc', '공매', 'i-gavel', '공매(온비드)', function () { S.lay.auc = !S.lay.auc; S.aucChosen = true; saveS(); loadAuc().then(function () { if (S.lay.auc && AUC.state !== 'ok') { status('공매(온비드) 자료를 준비하고 있습니다'); setTimeout(function () { status(); }, 2800); } render(); ctlState(); }); }]]);
    grp([['radius', '반경', 'i-radius', '반경 안 거래 보기', function () { toolStart('radius'); }], ['dist', '거리', 'i-ruler', '거리 재기', function () { toolStart('dist'); }], ['area', '면적', 'i-area', '면적 재기', function () { toolStart('area'); }]]);
    grp([['route', '길찾기', 'i-route', '길찾기: 출발·도착을 정하면 카카오맵 길찾기로(지도에서는 직선거리만)', function () { if (RT.from || RT.to || RT.open) { rtClose(); return; } RT.open = true; rtBox(); ctlState(); var f = $('#rtbox button'); if (f) f.focus(); }],
      ['fav', '관심', 'i-star', '관심 필지(이 브라우저에 20곳까지 저장·비교)', favOpen],
      ['link', '링크', 'i-link', '지금 지도 화면 링크 복사', function () { copyView(); }]]);
    grp([['me', '내 위치', 'i-locate', '내 위치(누를 때만 확인)', locate]]);
    ctlState();
  }
  // 「전체」: 브이월드 키 없이 되는 겹쳐 보기(공매·생활정보 전 종류·평균지가·지적편집도, 키가 있으면 용도지역·건물 연령도)를 한 번에 켬.
  // 다시 누르면 켜기 전 상태로 되돌림(로드뷰는 지도를 누르는 방식이 바뀌므로 넣지 않음)
  function layAvail() { return { zone: !!vwKey(), age: !!vwKey(), poi: PIXS === 'ok' ? Object.keys(PIX.cats) : [] }; }
  function allOn() {
    var a = layAvail();
    return !!(S.lay.cad && S.lay.auc && S.lay.bun && S.lay.lp && S.lay.ic && (!a.zone || S.lay.zone) && (!a.age || S.lay.age) && (PIXS !== 'ok' || a.poi.every(function (k) { return S.poi[k]; })));
  }
  function allLayers() {
    function go() {
      var msg;
      if (allOn()) {
        var p = S.layPrev;
        if (p) { Object.keys(DEF.lay).forEach(function (k) { if (typeof p.lay[k] === 'boolean') S.lay[k] = p.lay[k]; }); S.poi = clone(p.poi); }
        else { S.lay.cad = S.lay.auc = S.lay.bun = S.lay.lp = S.lay.ic = false; if (vwKey()) S.lay.zone = S.lay.age = false; S.poi = {}; }
        S.layPrev = null; S.aucChosen = true; msg = '겹쳐 보기를 켜기 전 상태로 되돌렸습니다';
      } else {
        S.layPrev = { lay: clone(S.lay), poi: clone(S.poi) };
        S.lay.cad = S.lay.auc = S.lay.bun = S.lay.lp = S.lay.ic = true; if (vwKey()) S.lay.zone = S.lay.age = true;
        var a = layAvail(); a.poi.forEach(function (k) { S.poi[k] = true; });
        msg = '분양·임대 공고·공매·평균지가·산업단지·지적편집도' + (a.poi.length ? '·생활정보 ' + a.poi.length + '종' : '') + '을 켰습니다' + (vwKey() ? '' : '(용도지역·건물 연령은 브이월드 연결 뒤)');
      }
      saveS(); PGC.k = ''; layers();
      if (S.lay.lp) loadSumm();
      if (S.lay.auc) loadAuc().then(function () { render(); });
      if (S.lay.bun) loadBun().then(function () { render(); if (st.mode === 'list') listView(); });
      render(); ctlState(); settingsSync();
      status(msg); setTimeout(function () { status(); }, 2600);
    }
    if (PIXS !== 'ok' && PIXS !== 'missing') { PIXS = 'loading'; PIXP = null; loadPoiIndex().then(go); } else go();
  }
  var SAT = false;
  function ctlState() {
    var on = { th: thAny(), sat: SAT, cad: S.lay.cad, zone: S.lay.zone, age: S.lay.age && !!vwKey(), rv: RVMODE, poi: Object.keys(S.poi).some(function (k) { return S.poi[k]; }), auc: S.lay.auc, bun: S.lay.bun, lp: S.lay.lp, ic: S.lay.ic, all: allOn(), route: !!(RT.from || RT.to || RT.open), radius: TOOL.k === 'radius', dist: TOOL.k === 'dist', area: TOOL.k === 'area', me: !!myMk };
    Object.keys(CTL).forEach(function (k) { CTL[k].setAttribute('aria-pressed', on[k] ? 'true' : 'false'); });
    if (CTL.age) CTL.age.classList.toggle('soon', !vwKey());
  }
  function layers() {
    var M = kakao.maps.MapTypeId;
    var want = { USE_DISTRICT: S.lay.cad || (S.lay.zone && !vwKey()), ROADVIEW: RVMODE, GBZONE: S.lay.zone && !!vwKey() && tilesOk, GBAGE: S.lay.age && !!vwKey() && tilesOk };
    thWant(want);
    Object.keys(want).forEach(function (k) { if (M[k] == null) return; try { if (want[k]) map.addOverlayMapTypeId(M[k]); else map.removeOverlayMapTypeId(M[k]); } catch (e) { /* 이미 없음 */ } });
    if (!RVMODE) $('#rv').hidden = true;
    ctlState(); legend();
  }

  /* ───────── 16-2. 주제 지도: 땅의 미래 · 동네의 체력 · 산업과 일자리 · 안전 ─────────
     브이월드 공개 층(WMS 그림)과 이 사이트가 모은 시군구 값(data/region/theme_map.json, tools/map/build_theme.py)을 주제별로 켜고 끈다.
     줄마다 ⓘ를 누르면 뜻·출처·기준 시점·주의할 점. 켠 상태는 이 브라우저에 저장하고, 주소(#…/L=키,키)로 나눠 줄 수 있다.
     ly: 브이월드 WMS 층 이름 · f: 시군구 값(한 번에 하나) · lay: 이미 있는 겹쳐 보기 · soon: 자료 신청이 필요해 준비 중 */
  var VWS = '국토교통부 브이월드(공간정보 오픈플랫폼) 공개 지도(WMS)', VWT = '브이월드가 관계 기관 자료를 받아 늘 최신으로 고쳐 싣는 지정 현황(지도를 열 때의 값)';
  var POPS = '행정안전부 「주민등록인구현황」(국가통계포털)', NPSS = '국민연금공단 「국민연금 가입 사업장 내역」(공공데이터포털, 매달)';
  function binOf(B) { return function (v) { for (var i = 0; i < B.length; i++) if (v < B[i]) return i; return B.length; }; }
  function sgn(v, d) { return (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d || 0); }
  var THG = [
    { g: 'fut', nm: '땅의 미래', sub: '도시계획·정비·개발 제한', items: [
      { k: 'upis', nm: '도시계획시설', ly: 'lt_c_upisuq151,lt_c_upisuq152,lt_c_upisuq153,lt_c_upisuq154,lt_c_upisuq155,lt_c_upisuq156,lt_c_upisuq157,lt_c_upisuq158,lt_c_upisuq159', max: 10,
        m: '도로·주차장(교통), 공원·녹지(공간), 학교·도서관(공공문화체육), 시장·전기·가스(유통공급) 등 도시계획으로 정한 기반시설 부지입니다. 이미 만든 곳과 앞으로 만들 곳이 함께 보입니다.', n: '계획만 정하고 오래 만들지 않은 시설(장기미집행)도 같은 색으로 보입니다. 정확한 저촉 여부는 필지를 눌러 토지이용계획으로 확인하세요.' },
      { k: 'dpl', nm: '지구단위계획구역', ly: 'lt_c_upisuq161', max: 10, m: '건물 용도·높이·배치·건폐율 등을 따로 정해 개발을 관리하는 구역입니다. 새 개발이나 재정비가 계획된 곳이 많습니다.' },
      { k: 'dev', nm: '개발행위허가 제한지역', ly: 'lt_c_upisuq171', max: 11, m: '일정 기간 건축물 건축·토지 형질변경 같은 개발행위 허가를 제한한 지역입니다. 도시계획을 바꾸는 중인 곳에 흔히 지정합니다.' },
      { k: 'tlp', nm: '토지거래허가구역', ly: 'lt_c_upisuq175', max: 11, m: '땅을 사고팔 때 시장·군수·구청장의 허가를 받아야 하는 구역입니다. 투기가 우려되는 곳에 지정합니다.' },
      { k: 'reg', nm: '정비구역(주거환경개선·시장정비)', ly: 'lt_c_ud601,lt_c_ub901', max: 11, m: '낡은 주거지를 고치는 주거환경개선지구와 전통시장을 다시 짓는 시장정비구역입니다.', n: '재개발·재건축 정비구역 전체는 브이월드 공개 층에 없어, 시도·시군구 고시로 확인해야 합니다.' },
      { k: 'gb', nm: '개발제한구역', ly: 'lt_c_ud801', max: 12, m: '도시가 무질서하게 퍼지는 것을 막고 자연환경을 지키려고 개발을 제한한 구역(그린벨트)입니다.' },
      { k: 'lhz', nm: 'LH 사업지구 경계', ly: 'lt_c_lhzone', max: 12, m: '한국토지주택공사(LH)가 개발하는 택지·도시개발·산업단지 등 사업지구의 경계입니다.' },
      { k: 'bld', nm: '건축 인허가·착공', soon: '국토교통부 건축HUB 「건축인허가 정보」(공공데이터포털 오픈API) 활용 신청을 마친 뒤 연결합니다.' }] },
    { g: 'vit', nm: '동네의 체력', sub: '인구·빈집·노후 건물', items: [
      { k: 'sm', nm: '지방소멸위험지수', f: 'idx', pal: 'div', bin: function (v) { return v < 0.2 ? 0 : v < 0.5 ? 1 : v < 1 ? 2 : v < 1.5 ? 3 : 4; }, fmt: function (v) { return fmt(v, 2); },
        labs: ['0.2 미만 고위험', '0.2~0.5 위험', '0.5~1.0 주의', '1.0~1.5 보통', '1.5 이상 낮음'], m: '20~39세 여성 인구를 65세 이상 인구로 나눈 값입니다. 0.5보다 작으면 소멸위험지역, 0.2보다 작으면 고위험입니다(한국고용정보원 기준).', s: POPS + '으로 이 사이트가 계산', t: '2025년 12월 주민등록인구', go: '#analysis/pop' },
      { k: 'p5', nm: '인구 5년 증감률', f: 'g5', pal: 'div', bin: binOf([-5, -2, 2, 5]), fmt: function (v) { return sgn(v, 1) + '%'; },
        labs: ['−5% 미만', '−5~−2%', '−2~2%', '2~5%', '5% 이상'], m: '2020년 말보다 2025년 말 주민등록인구가 몇 % 늘거나 줄었는지입니다.', s: POPS, t: '2020년 말 → 2025년 말', go: '#analysis/pop' },
      { k: 'vac', nm: '빈집 비율', f: 'vac', pal: 'seq', bin: binOf([5, 10, 15, 20]), fmt: function (v) { return fmt(v, 1) + '%'; },
        labs: ['5% 미만', '5~10%', '10~15%', '15~20%', '20% 이상'], m: '전체 주택 가운데 사람이 살지 않는 주택(미거주주택)의 비율입니다.', s: '국가데이터처 「지역통계 지표」 빈집 비율(국가통계포털 DT_1YL202005_Y, 인구주택총조사 기반)', t: '2025년', go: '#analysis/pop' },
      { k: 'live', nm: '생활인구', f: 'live', pal: 'seq', bin: binOf([100000, 300000, 500000, 1000000]), fmt: function (v) { return v >= 10000 ? fmt(v / 10000, 0) + '만' : fmt(v); },
        labs: ['10만 미만', '10만~30만', '30만~50만', '50만~100만', '100만 이상'], m: '그 지역에 주민등록한 사람에 더해, 통근·통학·관광 등으로 하루 3시간 이상 머문 사람까지 센 인구입니다. 인구감소지역과 관심지역만 공표됩니다.', s: '국가데이터처·행정안전부 「인구감소지역 생활인구」(국가통계포털 DT_1YL12001E)', t: '2026년 2분기(가장 최근 분기의 달 평균)', n: '인구감소지역·관심지역이 아닌 시군구는 값이 없어 표시하지 않습니다.', go: '#analysis/pop' },
      { k: 'age', nm: '노후 건물(건물 연령)', lay: 'age', m: '건물이 지어진 지 얼마나 되었는지 색으로 보여 주는 브이월드 건축물연령 지도입니다. 크게 확대해야 보입니다.', s: VWS + ' 건축물연령', t: VWT },
    ] },
    { g: 'job', nm: '산업과 일자리', sub: '산업단지·공장·일자리·상권', items: [
      { k: 'ic', nm: '산업단지 경계·이름', lay: 'ic', m: '국가·일반·도시첨단·농공 산업단지의 경계와 이름입니다. 크게 보면 경계, 줄이면 점으로 보입니다.', s: '국토교통부 산업단지 경계도면(이 사이트가 받아 둔 자료)', t: '받은 날 기준' },
      { k: 'cxu', nm: '산업단지 용도', ly: 'lt_c_damyod', max: 10, m: '산업단지 안 땅을 산업시설·지원시설·주거·공공시설 용지 등으로 나눈 지도입니다. 분양 중이거나 빈 용지를 찾을 때 함께 봅니다.' },
      { k: 'fac', nm: '등록공장 수', f: 'fac', pal: 'seq', bin: binOf([100, 500, 1000, 3000]), fmt: function (v) { return fmt(v); },
        labs: ['100곳 미만', '100~500곳', '500~1,000곳', '1,000~3,000곳', '3,000곳 이상'], m: '공장 등록을 마친 제조 공장 수입니다. 공장건축면적 500㎡ 이상은 등록 의무, 그보다 작은 공장은 신청한 곳만 들어 있습니다.', s: '한국산업단지공단 「전국등록공장현황」(팩토리온)', t: '2024년 12월 31일', go: '#analysis/00' },
      { k: 'job', nm: '일자리 변화(국민연금 순증)', f: 'net', pal: 'div', bin: binOf([-200, -20, 20, 200]), fmt: function (v) { return sgn(v) + '명'; },
        labs: ['−200명 미만', '−200~−20명', '−20~20명', '20~200명', '200명 이상'], m: '그 달 국민연금 사업장 가입자의 새로 가입(신규 취득) − 자격 상실입니다. 플러스면 직장에 다니는 사람이 늘었다는 뜻입니다.', s: NPSS, t: '자료 생성 달(가장 최근 달)', n: '여러 곳의 직원을 본사 한 곳으로 신고한 회사는 본사 주소에 잡힙니다.', go: '#analysis/00' },
      { k: 'biz', nm: '주요 상권', ly: 'lt_c_dgmainbiz', max: 10, m: '점포가 많이 모인 주요 상권의 범위입니다.', n: '상권 안 개별 점포(업소)는 상가 업소 층(준비 중)에서 볼 수 있게 할 예정입니다.' },
      { k: 'shop', nm: '상가 업소', soon: '소상공인시장진흥공단 「상가(상권)정보」(공공데이터포털 오픈API) 활용 신청을 마친 뒤 연결합니다.' }] },
    { g: 'saf', nm: '안전', sub: '재해 위험·하천', items: [
      { k: 'dz', nm: '재해위험지구', ly: 'lt_c_up201', max: 11, m: '침수·붕괴·해일 등 재해 위험이 높아 자연재해대책법에 따라 지정한 지구입니다.' },
      { k: 'slope', nm: '급경사지 재해예방지역', ly: 'lt_c_up401', max: 11, m: '무너질 위험이 있는 급경사지와 그 주변을 재해 예방을 위해 지정·관리하는 지역입니다.' },
      { k: 'river', nm: '하천망', ly: 'lt_c_wkmstrm', max: 12, m: '하천의 흐름(본류·지류)입니다. 침수 위험을 볼 때 땅의 높이와 함께 참고합니다.' },
      { k: 'flood', nm: '침수 흔적', soon: '행정안전부 생활안전지도 「침수흔적도」(오픈API) 활용 신청을 마친 뒤 연결합니다.' },
      { k: 'slide', nm: '산사태 위험', soon: '산림청 산사태정보시스템 「산사태위험지도」 활용 신청을 마친 뒤 연결합니다.' }] }
  ];
  var THI = {};
  THG.forEach(function (g) { g.items.forEach(function (it) { it.g = g; THI[it.k] = it; if (it.ly && !it.s) it.s = VWS + ' 「' + it.nm + '」(층 ' + it.ly.split(',').length + '개)'; if (it.ly && !it.t) it.t = VWT; }); });
  function thOn(k) { var it = THI[k]; if (!it || it.soon) return false; if (it.lay) return !!S.lay[it.lay]; if (it.f) return S.thv === k; return !!(S.th && S.th[k]); }
  function thKeys() { return Object.keys(THI).filter(thOn); }
  function thAny() { return Object.keys(THI).some(function (k) { return !THI[k].lay && thOn(k); }); }
  var THD = { st: 'idle', d: null, p: null };
  function loadTh() {
    if (THD.p) return THD.p;
    THD.st = 'loading';
    THD.p = getJSON('../data/region/theme_map.json').then(function (d) { THD.d = d; THD.st = d && d.items ? 'ok' : 'missing'; return d; }, function () { THD.st = 'missing'; THD.p = null; return null; });
    return THD.p;
  }
  function thSet(k, v) {
    var it = THI[k]; if (!it || it.soon) return;
    if (it.lay) S.lay[it.lay] = v;
    else if (it.f) { if (v) S.thv = k; else if (S.thv === k) S.thv = ''; }
    else { if (!S.th || typeof S.th !== 'object') S.th = {}; if (v) S.th[k] = true; else delete S.th[k]; }
    saveS(); layers(); hashSync();
    if (it.f && v) loadTh().then(function () { render(); }); else render();
  }
  function thFromTok(tok) { // 주소의 L=키,키 → 켠 층(시군구 값은 하나)
    var ks = String(tok || '').split(',').filter(function (k) { return THI[k] && !THI[k].soon; });
    S.th = {}; S.thv = '';
    ks.forEach(function (k) { var it = THI[k]; if (it.lay) S.lay[it.lay] = true; else if (it.f) { if (!S.thv) S.thv = k; } else S.th[k] = true; });
    saveS();
  }
  function thTiles() { // 브이월드 층마다 바둑판 하나(addTilesets에서 부름)
    Object.keys(THI).forEach(function (k) {
      var it = THI[k]; if (!it.ly) return;
      kakao.maps.Tileset.add('GBTH_' + k, new kakao.maps.Tileset({ width: 256, height: 256, getTile: wmsTiles(function (bb, w, h) {
        return vwUrl('/req/wms', { service: 'WMS', request: 'GetMap', version: '1.3.0', layers: it.ly, styles: it.ly, crs: 'EPSG:900913', bbox: bb, width: w, height: h, format: 'image/png', transparent: 'true', exceptions: 'blank' });
      }, it.max || 11, 0.72) }));
    });
  }
  function thWant(want) { Object.keys(THI).forEach(function (k) { if (THI[k].ly) want['GBTH_' + k] = thOn(k) && !!vwKey() && tilesOk; }); }
  // 시군구 값: 시군구 대표점 아래에 값과 색을 단 꼬리표(시군구 단계 7~12에서)
  function drawTh() {
    var it = THI[S.thv]; if (!it || !it.f || !map) return;
    if (THD.st === 'idle') { loadTh().then(function () { render(); }); return; }
    if (THD.st !== 'ok') return;
    var L = map.getLevel(), sd = st.reg ? st.reg.slice(0, 2) : ''; if (L > (sd ? 12 : 11) || L < 7) return; // 시도를 조회했으면 그 시도만(12단계까지), 아니면 11단계까지
    var b = map.getBounds();
    THD.d.items.forEach(function (x) {
      var v = x[it.f]; if (v == null || !x.p || (sd && x.sd !== sd)) return;
      var p = { lat: x.p[0], lng: x.p[1] }; if (!inB(b, p, 0.08)) return;
      var c = it.bin(v);
      put('th:' + x.id, p, it.k + '|' + v + '|' + c, function () {
        var n = btn('thp ' + it.pal + ' c' + c, null); n.appendChild(el('b', null, it.fmt(v)));
        n.title = x.nm + ' · ' + it.nm + ' ' + it.fmt(v) + ' (' + it.labs[c] + ')';
        n.setAttribute('aria-label', n.title);
        n.addEventListener('click', function (e) { e.stopPropagation(); status(x.nm + ' · ' + it.nm + ' ' + it.fmt(v) + ' (' + it.labs[c] + ') · ' + it.t); setTimeout(function () { status(); }, 4200); });
        return n;
      }, 1700, -1.45, 0.5); // 사용자가 켠 주제 층이라 거래 원·공매·분양 표시 위에(설명 창 3000~ 아래)
    });
  }
  function thLegend(body, sub, swi) { // 범례: 켠 주제 층
    var it = THI[S.thv];
    if (it && it.f) {
      var z = sub(it.nm + ' · ' + it.t, 'opt');
      if (THD.st === 'missing') z.r.appendChild(el('span', null, '자료를 불러오지 못함'));
      else it.labs.forEach(function (t, i) { var i2 = swi(z.r, null, t, 'thsw ' + it.pal + ' c' + i); i2.setAttribute('aria-hidden', 'true'); });
      var L = map ? map.getLevel() : 13;
      if (L > (st.reg ? 12 : 11)) z.z.appendChild(el('div', 'note', '시군구 값은 지도를 조금 확대하면 보입니다'));
      else if (L < 7) z.z.appendChild(el('div', 'note', '시군구 값은 지도를 조금 줄이면 보입니다'));
    }
    var ws = Object.keys(THI).filter(function (k) { return THI[k].ly && thOn(k); });
    if (ws.length) {
      if (!vwKey()) { var zn = sub('주제 지도', 'opt'); zn.r.appendChild(el('span', null, '브이월드 연결 뒤 보입니다')); return; }
      ws.forEach(function (k) {
        var t = THI[k], z2 = el('div', 'lg-sub opt'); z2.appendChild(el('b', null, t.nm + (map && map.getLevel() > t.max ? ' (조금 더 확대하면 보임)' : '')));
        var im = el('img'); im.alt = t.nm + ' 범례'; im.loading = 'lazy'; im.src = vwLegendUrl(t.ly.split(',')[0]); im.onerror = function () { im.remove(); };
        z2.appendChild(im); body.appendChild(z2);
      });
    }
  }
  function themes(focusK) {
    var m = $('#settings'); clear(m); m.hidden = false;
    var bt = CTL.th; if (bt) bt.setAttribute('aria-expanded', 'true');
    var box = el('div', 'box'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', '주제 지도');
    var hd = el('div', 'hd'), ic = el('span', 'ic'); ic.appendChild(svgUse('i-theme')); hd.appendChild(ic); hd.appendChild(el('b', null, '주제 지도'));
    var x = btn('ib', null, 'i-close', '닫기'); x.addEventListener('click', close); hd.appendChild(x); box.appendChild(hd);
    var bd = el('div', 'bd th-bd'); box.appendChild(bd);
    bd.appendChild(el('p', 'th-lead', '공공데이터로 땅의 미래·동네의 체력·산업과 일자리·안전을 실거래 위에 겹쳐 봅니다. ⓘ를 누르면 뜻·출처·기준 시점이 나옵니다. 시군구 값 층은 한 번에 하나만 켜집니다.'));
    if (!vwKey()) bd.appendChild(el('p', 'note', '브이월드 연결이 없어 브이월드 층은 준비 중으로 보입니다.'));
    THG.forEach(function (g) {
      var s = el('div', 'st-sec th-sec'), h = el('h4', null, g.nm); h.appendChild(el('small', null, g.sub)); s.appendChild(h);
      g.items.forEach(function (it) {
        var row = el('div', 'th-row' + (it.soon ? ' soon' : '')), l = el('label', 'th-l'), i = el('input');
        i.type = 'checkbox'; i.checked = thOn(it.k); i.disabled = !!it.soon || (!!it.ly && !vwKey()) || (it.lay === 'age' && !vwKey());
        i.addEventListener('change', function () { thSet(it.k, i.checked); if (it.f) themes(it.k); });
        l.appendChild(i); var nm = el('span', 'th-n', it.nm); l.appendChild(nm);
        if (it.f) l.appendChild(el('small', 'th-k', '시군구 값'));
        if (it.soon) l.appendChild(el('em', null, '준비 중'));
        row.appendChild(l);
        var ib = btn('th-i', null, null, it.nm + ' 뜻·출처·기준 시점'); ib.textContent = 'ⓘ'; ib.setAttribute('aria-expanded', 'false'); row.appendChild(ib);
        var info = el('dl', 'th-info'); info.hidden = true;
        function dr(k, v) { if (!v) return; info.appendChild(el('dt', null, k)); info.appendChild(el('dd', null, v)); }
        if (it.soon) dr('준비 중', it.soon);
        dr('뜻', it.m); dr('출처', it.s); dr('기준 시점', it.t);
        if (it.ly) dr('보이는 범위', '지도 확대 단계 ' + (it.max || 11) + ' 이하(시군구가 보일 만큼 확대했을 때)부터');
        if (it.f) dr('보이는 범위', '시군구 단계(지도 확대 7~12단계)에서 시군구 대표점 아래 꼬리표');
        dr('주의할 점', it.n);
        if (it.go) { var dd = el('dd'), a = el('a', null, '이 자료로 분석한 화면'); a.href = '../' + it.go; dd.appendChild(a); info.appendChild(el('dt', null, '더 보기')); info.appendChild(dd); }
        ib.addEventListener('click', function () { info.hidden = !info.hidden; ib.setAttribute('aria-expanded', info.hidden ? 'false' : 'true'); });
        if (focusK === it.k) { info.hidden = false; ib.setAttribute('aria-expanded', 'true'); }
        s.appendChild(row); s.appendChild(info);
      });
      bd.appendChild(s);
    });
    var ft = el('div', 'ft'), off = btn('btn', '주제 층 모두 끄기');
    off.addEventListener('click', function () { S.th = {}; S.thv = ''; saveS(); layers(); hashSync(); render(); themes(); });
    var ok = btn('btn primary', '닫기'); ok.addEventListener('click', close);
    ft.appendChild(off); ft.appendChild(el('span', 'note', '켠 층은 이 브라우저에 저장되고, 「링크」 단추로 나눌 수 있습니다.')); ft.appendChild(ok); box.appendChild(ft);
    m.appendChild(box);
    m.onclick = function (e) { if (e.target === m) close(); };
    if (focusK) setTimeout(function () { var r = bd.querySelector('.th-info:not([hidden])'); if (r && r.previousElementSibling) r.previousElementSibling.scrollIntoView({ block: 'center' }); }, 30);
    else setTimeout(function () { try { x.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } }, 30);
    function close() { m.hidden = true; clear(m); if (CTL.th) CTL.th.setAttribute('aria-expanded', 'false'); legend(); ctlState(); }
  }

  /* ───────── 17. 거름 띠 ───────── */
  function kindsBuild() {
    var box = $('#kinds'); clear(box);
    KINDS.forEach(function (K) {
      var b = btn('', K.nm); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', st.kind === K.k ? 'true' : 'false');
      b.addEventListener('click', function () { if (st.kind === K.k) return; st.kind = K.k; if (!K.rent.length) st.deal = 'sale'; st.sub = {}; st.use = null; st.price = [null, null]; st.area = [null, null]; applyFilters(); kindsBuild(); });
      box.appendChild(b);
    });
  }
  function applyFilters() { prepAll(); FV++; DAGG.k = ''; filtersBuild(); render(); hashSync(); if (st.mode === 'detail') detailRefresh(); }
  var popOpen = null;
  function closePop() { var p = $('#pop'); p.hidden = true; clear(p); if (popOpen) popOpen.setAttribute('aria-expanded', 'false'); popOpen = null; }
  function openPop(anchor, build) {
    if (popOpen === anchor) { closePop(); return; }
    closePop(); var p = $('#pop'); build(p); p.hidden = false; popOpen = anchor; anchor.setAttribute('aria-expanded', 'true');
    var r = anchor.getBoundingClientRect(); p.style.top = Math.round(r.bottom + 6) + 'px'; p.style.left = Math.round(Math.min(r.left, innerWidth - p.offsetWidth - 12)) + 'px';
  }
  function chip(label, val, on, fn) { var b = btn('chip' + (on ? ' on' : ''), null); b.appendChild(el('span', null, label)); if (val) b.appendChild(el('b', null, val)); b.appendChild(svgUse('i-caret')); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-haspopup', 'dialog'); b.addEventListener('click', function () { fn(b); }); return b; }
  function rangeTxt(r, f) { return r[0] == null && r[1] == null ? '' : (r[0] != null ? f(r[0]) : '') + '~' + (r[1] != null ? f(r[1]) : ''); }
  function filtersBuild() {
    var box = $('#filters'); clear(box);
    var K = KBY[st.kind], seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '거래 종류');
    [['sale', st.kind === 'pre' ? '전매' : '매매'], ['jeonse', '전세'], ['wolse', '월세']].forEach(function (o) {
      var b = btn('', o[1]); b.setAttribute('aria-pressed', st.deal === o[0] ? 'true' : 'false'); if (o[0] !== 'sale' && !K.rent.length) { b.disabled = true; b.title = K.nm + '은 전월세 자료가 없습니다'; }
      b.addEventListener('click', function () { if (st.deal === o[0]) return; st.deal = o[0]; st.sub = {}; applyFilters(); }); seg.appendChild(b);
    });
    box.appendChild(seg);
    var ts = st.deal === 'sale' ? K.sale : K.rent;
    if (ts.length > 1) box.appendChild(chip('세부', ts.filter(function (t) { return st.sub[t] !== false; }).length === ts.length ? '' : ts.filter(function (t) { return st.sub[t] !== false; }).map(function (t) { return TSHORT[t]; }).join('·'), ts.some(function (t) { return st.sub[t] === false; }), function (a) {
      openPop(a, function (p) { p.appendChild(el('h5', null, '세부 종류')); var ck = el('div', 'cks'); ts.forEach(function (t) { var l = el('label', 'ck'), i = el('input'); i.type = 'checkbox'; i.checked = st.sub[t] !== false; i.addEventListener('change', function () { st.sub[t] = i.checked; if (!ts.some(function (x) { return st.sub[x] !== false; })) { st.sub[t] = true; i.checked = true; } applyFilters(); }); l.appendChild(i); l.appendChild(document.createTextNode(tName(t))); ck.appendChild(l); }); p.appendChild(ck); });
    }));
    box.appendChild(chip('기간', perChip(), st.per !== '1y', function (a) { openPop(a, perPop); }));
    var aU = st.kind === 'land' ? '토지' : st.kind === 'biz' ? '건물' : st.kind === 'house' ? '전용·연' : st.kind === 'all' ? '종류별 기준 ' : '전용';
    box.appendChild(chip('면적', rangeTxt(st.area, function (v) { return fmt(v) + '㎡'; }), st.area[0] != null || st.area[1] != null, function (a) {
      var pre = st.kind === 'land' ? [[null, 330], [330, 1000], [1000, 3300], [3300, null]] : st.kind === 'biz' ? [[null, 100], [100, 330], [330, 1000], [1000, null]] : st.kind === 'all' ? [[null, 60], [60, 135], [135, 330], [330, 1000], [1000, null]] : [[null, 40], [40, 60], [60, 85], [85, 135], [135, null]];
      rangePop(a, aU + '면적(㎡)', st.area, pre, function (v) { return v == null ? '' : fmt(v) + '㎡' + (S.a_py ? '(' + fmt(v / PY, 0) + '평)' : ''); }, function (r) { st.area = r; applyFilters(); });
    }));
    box.appendChild(chip(st.deal === 'sale' ? '가격' : '보증금', rangeTxt(st.price, manS), st.price[0] != null || st.price[1] != null, function (a) {
      var pre = st.kind === 'land' || st.kind === 'biz' ? [[null, 10000], [10000, 50000], [50000, 100000], [100000, null]] : st.deal !== 'sale' ? [[null, 5000], [5000, 10000], [10000, 30000], [30000, null]] : st.kind === 'all' ? [[null, 10000], [10000, 30000], [30000, 60000], [60000, 100000], [100000, null]] : [[null, 30000], [30000, 60000], [60000, 90000], [90000, 150000], [150000, null]];
      rangePop(a, (st.deal === 'sale' ? '거래금액' : '보증금') + '(만 원)', st.price, pre, function (v) { return v == null ? '' : manS(v); }, function (r) { st.price = r; applyFilters(); });
    }));
    if (st.kind === 'land' || st.kind === 'biz') box.appendChild(chip('용도지역', st.use ? Object.keys(st.use).length + '개' : '', !!st.use, function (a) {
      openPop(a, function (p) {
        p.appendChild(el('h5', null, '용도지역(거래 신고 자료의 값)'));
        var cnt = {}; loadedSites().forEach(function (s) { if (s.C.use == null) return; s.d.forEach(function (r) { var u = r[s.C.use] || '(없음)'; cnt[u] = (cnt[u] || 0) + 1; }); });
        var ks = Object.keys(cnt).sort(function (x, y) { return cnt[y] - cnt[x]; });
        if (!ks.length) { p.appendChild(el('p', 'hint', '이 지역 자료를 불러오면 용도지역을 고를 수 있습니다.')); return; }
        var ck = el('div', 'cks');
        ks.forEach(function (u) { var l = el('label', 'ck'), i = el('input'); i.type = 'checkbox'; i.checked = !st.use || !!st.use[u]; i.addEventListener('change', function () { var sel = {}; ck.querySelectorAll('input').forEach(function (x, j) { if (x.checked) sel[ks[j]] = 1; }); st.use = Object.keys(sel).length === ks.length ? null : sel; applyFilters(); }); l.appendChild(i); l.appendChild(document.createTextNode(u)); l.appendChild(el('em', null, fmt(cnt[u]))); ck.appendChild(l); });
        p.appendChild(ck); var all = btn('btn', '모두 고르기'); all.addEventListener('click', function () { st.use = null; closePop(); applyFilters(); }); var ac = el('div', 'acts'); ac.appendChild(all); p.appendChild(ac);
      });
    }));
    var cx = btn('tg', '해제 거래'); cx.insertBefore(el('i'), cx.firstChild); cx.setAttribute('aria-pressed', S.cx ? 'true' : 'false'); cx.title = '해제된 거래를 목록·그래프·표에 표시(가격 계산에서는 늘 뺌)';
    cx.addEventListener('click', function () { S.cx = !S.cx; saveS(); applyFilters(); }); box.appendChild(cx);
  }
  // 기간 고르기: 미리 정한 기간 + 직접 고르기(두 손잡이 막대와 시작·끝 달 상자)
  function perPop(p) {
    p.classList.add('perpop');
    p.appendChild(el('h5', null, '계약 기간'));
    var pr = el('div', 'presets'), r0 = perRange();
    var f0 = Math.min(firstYm(), r0[1]), cutM = mapCut();
    PER.forEach(function (x) { var b = btn('', x[0] === 'all' ? '전체(' + String(f0).slice(0, 4) + '년~)' : x[2].replace('최근 ', '')); b.setAttribute('aria-pressed', st.per === x[0] ? 'true' : 'false');
      if (cutM && x[1] && addMonths(r0[1], -x[1] + 1) < f0 && x[0] !== '1y') { b.disabled = true; b.title = '지도에는 ' + ymD(f0) + '부터 담겨 있습니다'; } // 지도 자료보다 긴 기간(1년은 담긴 만큼 보여 줌)
      b.addEventListener('click', function () { st.per = x[0]; closePop(); applyFilters(); }); pr.appendChild(b); });
    p.appendChild(pr);
    if (cutM) p.appendChild(el('p', 'hint', '저장 용량 한도로 지도에는 ' + ymD(f0) + '부터의 거래를 담았습니다. 그 앞 거래와 장기 추이는 ‘실거래 분석’ 화면과 원자료 내려받기(전체 기간)에서 볼 수 있습니다.'));
    if (!IDX) { p.appendChild(el('p', 'hint', '실거래 자료가 준비되면 시작 달·끝 달을 직접 고를 수 있습니다.')); return; }
    var first = Math.min(firstYm(), lastYm()), last = lastYm(), ms = [];
    for (var m = first; m <= last && ms.length < 600; m = addMonths(m, 1)) ms.push(m);
    var ia = Math.max(0, ms.indexOf(r0[0])), ib = ms.indexOf(r0[1]); if (ib < 0) ib = ms.length - 1;
    var cu = el('div', 'pcust'); cu.appendChild(el('h6', null, '직접 고르기'));
    var dual = el('div', 'dual'), trk = el('i', 'trk'), fill = el('i', 'fill'), lo = el('input'), hi = el('input');
    [lo, hi].forEach(function (x, k) { x.type = 'range'; x.min = 0; x.max = ms.length - 1; x.step = 1; x.value = k ? ib : ia; x.setAttribute('aria-label', k ? '끝 달' : '시작 달'); });
    dual.appendChild(trk); dual.appendChild(fill); dual.appendChild(lo); dual.appendChild(hi); cu.appendChild(dual);
    var sels = el('div', 'psel'), sa = el('select'), sb = el('select');
    ms.forEach(function (x, k) { var o1 = el('option', null, ymL(x)); o1.value = k; sa.appendChild(o1); var o2 = el('option', null, ymL(x)); o2.value = k; sb.appendChild(o2); });
    sa.setAttribute('aria-label', '시작 달'); sb.setAttribute('aria-label', '끝 달');
    sels.appendChild(sa); sels.appendChild(el('span', null, '~')); sels.appendChild(sb); cu.appendChild(sels);
    var msg = el('p', 'hint'), ac = el('div', 'acts'), ok = btn('btn primary', '이 기간 적용');
    function sync(from) {
      if (from === 'sel') { ia = +sa.value; ib = +sb.value; } else if (from === 'rng') { ia = +lo.value; ib = +hi.value; }
      lo.value = ia; hi.value = ib; sa.value = ia; sb.value = ib;
      var n = ms.length - 1 || 1, x0 = Math.min(ia, ib) / n * 100, x1 = Math.max(ia, ib) / n * 100;
      fill.style.left = x0 + '%'; fill.style.width = (x1 - x0) + '%';
      var bad = ia > ib; ok.disabled = bad;
      msg.textContent = bad ? '시작 달이 끝 달보다 늦습니다. 두 달을 바꿔 고르세요.' : ymD(ms[ia]) + '~' + ymD(ms[ib]) + ' · ' + (ib - ia + 1) + '개월';
      msg.classList.toggle('err', bad);
    }
    lo.addEventListener('input', function () { sync('rng'); }); hi.addEventListener('input', function () { sync('rng'); });
    sa.addEventListener('change', function () { sync('sel'); }); sb.addEventListener('change', function () { sync('sel'); });
    cu.appendChild(msg);
    ok.addEventListener('click', function () { if (ia > ib) return; st.per = 'custom'; st.pa = ms[ia]; st.pb = ms[ib]; closePop(); applyFilters(); });
    ac.appendChild(ok); cu.appendChild(ac); p.appendChild(cu);
    p.appendChild(el('p', 'hint', '받은 자료의 마지막 달(' + ymL(last) + ') 기준 · 목록·지도·요약·평균지가에 쓰이고, 상세의 거래 이력은 기간과 상관없이 모두 보입니다.'));
    sync();
  }
  function rangePop(a, title, cur, pre, f, set) {
    openPop(a, function (p) {
      p.appendChild(el('h5', null, title));
      var pr = el('div', 'presets');
      pre.forEach(function (o) { var b = btn('', (o[0] == null ? '' : f(o[0])) + '~' + (o[1] == null ? '' : f(o[1]))); b.setAttribute('aria-pressed', cur[0] === o[0] && cur[1] === o[1] ? 'true' : 'false'); b.addEventListener('click', function () { closePop(); set([o[0], o[1]]); }); pr.appendChild(b); });
      p.appendChild(pr);
      var rg = el('div', 'rg'), i0 = el('input'), i1 = el('input'); [i0, i1].forEach(function (i, k) { i.type = 'number'; i.min = '0'; i.inputMode = 'decimal'; i.placeholder = k ? '최대' : '최소'; if (cur[k] != null) i.value = cur[k]; });
      rg.appendChild(i0); rg.appendChild(el('span', null, '~')); rg.appendChild(i1); p.appendChild(rg);
      var ac = el('div', 'acts'), rs = btn('btn', '풀기'), ok = btn('btn primary', '적용');
      rs.addEventListener('click', function () { closePop(); set([null, null]); });
      ok.addEventListener('click', function () { var v0 = i0.value === '' ? null : +i0.value, v1 = i1.value === '' ? null : +i1.value; closePop(); set([v0, v1]); });
      ac.appendChild(rs); ac.appendChild(ok); p.appendChild(ac);
    });
  }

  /* ───────── 18. 설정 ───────── */
  function settings(focus) {
    if (PIXS === 'idle') { PIXS = 'loading'; PIXP = null; loadPoiIndex().then(function () { if (!$('#settings').hidden) settings(focus); }); }
    var m = $('#settings'); clear(m); m.hidden = false; $('#btn-set').setAttribute('aria-expanded', 'true');
    var box = el('div', 'box'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', '지도 설정');
    var hd = el('div', 'hd'), ic = el('span', 'ic'); ic.appendChild(svgUse('i-gear')); hd.appendChild(ic); hd.appendChild(el('b', null, '지도 설정'));
    var x = btn('ib', null, 'i-close', '닫기'); x.addEventListener('click', close); hd.appendChild(x); box.appendChild(hd);
    var bd = el('div', 'bd'); box.appendChild(bd);
    function sec(t, small) { var s = el('div', 'st-sec'), h = el('h4', null, t); if (small) h.appendChild(el('small', null, small)); s.appendChild(h); bd.appendChild(s); return s; }
    function ckRow(parent, label, on, fn, sw) { var l = el('label'), i = el('input'); i.type = 'checkbox'; i.checked = !!on; i.addEventListener('change', function () { fn(i.checked); }); l.appendChild(i); if (sw) l.appendChild(sw); l.appendChild(document.createTextNode(label)); parent.appendChild(l); return l; }
    function segRow(parent, label, opts, curv, fn) { var r = el('div', 'st-row'); r.appendChild(el('span', null, label)); var sg = el('div', 'seg'); opts.forEach(function (o) { var b = btn('', o[1]); b.setAttribute('aria-pressed', curv === o[0] ? 'true' : 'false'); b.addEventListener('click', function () { fn(o[0]); sg.querySelectorAll('button').forEach(function (z) { z.setAttribute('aria-pressed', z === b ? 'true' : 'false'); }); }); sg.appendChild(b); }); r.appendChild(sg); parent.appendChild(r); return r; }
    // 층
    // 보기: 화면 밝기·글자 크기(사이트 전체와 같은 설정, assets/theme.js) · 휴대폰 서랍 처음 높이
    var s0 = sec('보기', '이 기기에 맞추기');
    if (window.gbTheme) segRow(s0, '화면 밝기', [['auto', '기기 설정'], ['light', '밝게'], ['dark', '어둡게']], gbTheme.get(), function (v) { gbTheme.set(v); });
    if (window.gbFont) segRow(s0, '글자 크기', [['m', '보통'], ['l', '크게'], ['xl', '아주 크게']], gbFont.get(), function (v) { gbFont.set(v); if (map) setTimeout(function () { map.relayout(); }, 60); });
    segRow(s0, '휴대폰 서랍 처음 높이', [['last', '지난번 그대로'], ['bar', '얇게'], ['half', '절반']], S.sheet0 || 'last', function (v) { S.sheet0 = v; saveS(); });
    s0.appendChild(el('p', 'note', '화면 밝기와 글자 크기는 사이트 전체에 함께 적용됩니다. 「기기 설정」은 휴대폰·컴퓨터의 밝은·어두운 화면 설정을 따릅니다.'));
    var s1 = sec('지도 층', '켜고 끄기'), g1 = el('div', 'st-grid'); s1.appendChild(g1);
    ckRow(g1, '지적편집도(카카오)', S.lay.cad, function (v) { S.lay.cad = v; saveS(); layers(); });
    ckRow(g1, '용도지역(브이월드)', S.lay.zone, function (v) { S.lay.zone = v; saveS(); layers(); });
    var lab = ckRow(g1, '건물 연령(브이월드)', S.lay.age, function (v) { S.lay.age = v; saveS(); layers(); }); if (!vwKey()) { lab.querySelector('input').disabled = true; lab.appendChild(el('em', null, '준비 중')); }
    ckRow(g1, '분양·임대 공고(청약홈·LH)', S.lay.bun, function (v) { S.lay.bun = v; saveS(); loadBun().then(function () { render(); ctlState(); if (st.mode === 'list') listView(); }); });
    var gb = el('div', 'st-grid st-sub2'); s1.appendChild(gb);
    BUN_KINDS.forEach(function (k) { ckRow(gb, k + (k === '분양' ? '(아파트·오피스텔·공공분양 등)' : k === '임대' ? '(공공·민간임대, 매입·전세임대)' : k === '토지' ? '(LH 공급 용지)' : '(LH 분양·임대 상가)'), S.bunK[k] !== false, function (v) { S.bunK[k] = v; if (!BUN_KINDS.some(function (q) { return S.bunK[q] !== false; })) S.bunK[k] = true; saveS(); bunRefresh(true); settings(); }, bunSw()); });
    ckRow(g1, '공매(온비드)', S.lay.auc, function (v) { S.lay.auc = v; S.aucChosen = true; saveS(); loadAuc().then(function () { render(); ctlState(); }); });
    var ga = el('div', 'st-grid st-sub2'); s1.appendChild(ga);
    ckRow(ga, '공매물건(매각·임대, 입찰 기간·최저입찰가)', S.aucK.pub, function (v) { S.aucK.pub = v; if (!v && !S.aucK.gov) S.aucK.gov = true; saveS(); aucRefresh(true); settings(); }, aucSw(false));
    ckRow(ga, '정부재산(국유재산 매각·대부 검토)', S.aucK.gov, function (v) { S.aucK.gov = v; if (!v && !S.aucK.pub) S.aucK.pub = true; saveS(); aucRefresh(true); settings(); }, aucSw(true));
    ckRow(g1, '평균지가(토지 실거래 ㎡당)', S.lay.lp, function (v) { S.lay.lp = v; saveS(); if (v) loadSumm(); render(); ctlState(); });
    ckRow(g1, '산업단지(경계·이름)', S.lay.ic, function (v) { S.lay.ic = v; saveS(); render(); ctlState(); });
    ckRow(g1, '로드뷰 길 표시', RVMODE, function (v) { RVMODE = v; layers(); });
    var ab = btn('btn', allOn() ? '겹쳐 보기 앞 상태로 되돌리기' : '겹쳐 보기 전체 켜기', 'i-stack'); ab.addEventListener('click', function () { allLayers(); }); var aa = el('div', 'acts'); aa.appendChild(ab); s1.appendChild(aa);
    if (!vwKey()) s1.appendChild(el('p', 'note', '브이월드 연결 전에는 ‘용도지역’을 켜면 카카오 지적편집도가 대신 켜집니다(용도지역이 색으로 보임).'));
    // 생활정보
    var s2 = sec('생활정보', PIXS === 'ok' ? '공공데이터 위치 자료' : '');
    s2.id = 'st-poi';
    if (PIXS !== 'ok') s2.appendChild(el('p', 'note', PIXS === 'missing' ? '생활정보(역·학교·병원·마트 등) 위치 자료를 준비하고 있습니다. 준비되면 여기에서 종류별로 켤 수 있습니다.' : '불러오는 중입니다.'));
    else {
      var cats = Object.keys(PIX.cats); GROUPS.forEach(function (g) {
        var ks = cats.filter(function (k) { return catInfo(k).g === g; }); if (!ks.length) return;
        s2.appendChild(el('p', 'st-g', g)); var gg = el('div', 'st-grid'); s2.appendChild(gg);
        ks.forEach(function (k) { var ci = catInfo(k), sw = el('span', 'sw'); sw.style.setProperty('--c', ci.c); sw.appendChild(svgUse(ci.ic)); var l = ckRow(gg, ci.nm, S.poi[k], function (v) { S.poi[k] = v; saveS(); render(); ctlState(); }, sw); if (ci.dense) l.appendChild(el('em', null, '크게 확대')); });
      });
    }
    // 색 기준·구간
    var s3 = sec('표지 색 기준');
    if (isAll()) segRow(s3, '색 기준(전체)', [['type', '종류'], ['recent', '최근 거래'], ['age', '노후도'], ['price', '가격']], S.colorAll, function (v) { S.colorAll = v; saveS(); render(); });
    else segRow(s3, '색 기준', [['recent', '최근 거래'], ['age', '노후도'], ['price', '가격']], S.color, function (v) { S.color = v; saveS(); render(); });
    var r1 = el('div', 'st-row'); r1.appendChild(el('span', null, '노후도 구간(년)')); var bb = el('div', 'st-bands');
    S.ageB.forEach(function (v, i) { var sw = el('i'); sw.style.background = AGE_C[i][0]; bb.appendChild(sw); var inp = el('input'); inp.type = 'number'; inp.min = '1'; inp.max = '80'; inp.value = v; inp.setAttribute('aria-label', '노후도 구간 ' + (i + 1)); inp.addEventListener('change', function () { var n2 = +inp.value; if (!(n2 > 0)) return; S.ageB[i] = n2; S.ageB.sort(function (a, b) { return a - b; }); saveS(); render(); }); bb.appendChild(inp); });
    var sw5 = el('i'); sw5.style.background = AGE_C[4][0]; bb.appendChild(sw5);
    var rs1 = btn('btn', '처음 값'); rs1.addEventListener('click', function () { S.ageB = DEF.ageB.slice(); saveS(); render(); settings(); }); bb.appendChild(rs1);
    r1.appendChild(bb); s3.appendChild(r1);
    // 가격 구간: 종류마다 따로(전체 보기에서는 다섯 종류 모두, 토지 구간은 평균지가 색에도 씀)
    (isAll() ? KINDS.slice(1).map(function (K) { return K.k; }) : [st.kind]).forEach(function (kk) {
      var r2 = el('div', 'st-row'); r2.appendChild(el('span', null, KBY[kk].nm + ' 가격 구간(㎡당 만 원)' + (kk === 'land' ? ' · 평균지가 색' : ''))); var pb = el('div', 'st-bands');
      var PB = S.priceB[kk];
      PB.forEach(function (v, i) { var sw = el('i'); sw.style.background = PRI_C[i][0]; pb.appendChild(sw); var inp = el('input'); inp.type = 'number'; inp.min = '0'; inp.value = v; inp.setAttribute('aria-label', KBY[kk].nm + ' 가격 구간 ' + (i + 1)); inp.addEventListener('change', function () { var n2 = +inp.value; if (!(n2 >= 0)) return; PB[i] = n2; PB.sort(function (a, b) { return a - b; }); saveS(); render(); }); pb.appendChild(inp); });
      var sw6 = el('i'); sw6.style.background = PRI_C[4][0]; pb.appendChild(sw6);
      var rs2 = btn('btn', '처음 값'); rs2.addEventListener('click', function () { S.priceB[kk] = DEF.priceB[kk].slice(); saveS(); render(); settings(); }); pb.appendChild(rs2);
      r2.appendChild(pb); s3.appendChild(r2);
    });
    // 단위·기본값
    var s4 = sec('단위와 기본값');
    segRow(s4, '가격 표시', [['total', '억·만 원'], ['m2', '㎡당'], ['py', '3.3㎡(평)당']], S.unitP, function (v) { S.unitP = v; saveS(); render(); });
    var g4 = el('div', 'st-grid'); s4.appendChild(g4);
    ckRow(g4, '3.3㎡(평) 환산 함께 보기', S.p33, function (v) { S.p33 = v; saveS(); render(); detailRefresh(); });
    ckRow(g4, '면적에 평 함께 보기', S.a_py, function (v) { S.a_py = v; saveS(); render(); detailRefresh(); });
    ckRow(g4, '해제 거래 표시', S.cx, function (v) { S.cx = v; saveS(); applyFilters(); });
    segRow(s4, '처음 기간', PER.map(function (x) { return [x[0], x[0] === 'all' ? '전체' : x[2].replace('최근 ', '')]; }), perKey(S.per), function (v) { S.per = v; st.per = v; saveS(); applyFilters(); });
    segRow(s4, '표지 수', [['low', '적게'], ['mid', '보통'], ['high', '많이']], S.dens, function (v) { S.dens = v; saveS(); render(); });
    if (window.gbTheme) segRow(s4, '화면 밝기', [['auto', '자동'], ['light', '밝게'], ['dark', '어둡게']], gbTheme.get(), function (v) { gbTheme.set(v); });
    var ft = el('div', 'ft'), rs = btn('btn', '설정 모두 처음으로'); rs.addEventListener('click', function () { var keep = S.poi; Object.keys(DEF).forEach(function (k) { S[k] = clone(DEF[k]); }); S.poi = keep; saveS(); st.per = perKey(S.per); layers(); applyFilters(); settings(); });
    var ok = btn('btn primary', '닫기'); ok.addEventListener('click', close); ft.appendChild(rs); ft.appendChild(el('span', 'note', '설정은 이 브라우저에만 저장됩니다.')); ft.appendChild(ok); box.appendChild(ft);
    m.appendChild(box);
    m.onclick = function (e) { if (e.target === m) close(); };
    if (focus === 'poi') setTimeout(function () { var p = $('#st-poi'); if (p) p.scrollIntoView({ block: 'start' }); }, 30);
    function close() { m.hidden = true; clear(m); $('#btn-set').setAttribute('aria-expanded', 'false'); legend(); }
  }
  function settingsSync() { var m = $('#settings'); if (m && !m.hidden) settings(); }

  /* ───────── 19. 찾기(지역·단지명은 받은 자료에서, 지명은 카카오 장소 검색: 보여 주기만) ───────── */
  var sq = 0;
  function searchBuild() {
    var q = $('#q'), box = $('#sres'), wrap = $('#search');
    var run = debounce(function () {
      var v = q.value.trim(), my = ++sq; clear(box);
      if (v.length < 1) { box.hidden = true; q.setAttribute('aria-expanded', 'false'); return; }
      var res = [];
      // 지역: 시도(줄임말 '경북'도) → 구가 있는 시 → 시군구. 고르면 그 지역으로 조회
      var vv = v.replace(/\s/g, ''), rg = [];
      Object.keys(REG.sd).sort().forEach(function (c2) { var nm = REG.sd[c2].nm; if (nm.indexOf(vv) >= 0 || (SHORT[c2] && SHORT[c2] === vv) || (vv.length >= 2 && SHORT[c2] && SHORT[c2].indexOf(vv) === 0)) rg.push({ g: '지역', t: nm, s: '시도 · 누르면 조회', go: function () { setScope(c2); } }); });
      Object.keys(REG.city).sort().forEach(function (c4) { var x = REG.city[c4], full = (x.sido + ' ' + x.nm).replace(/\s/g, ''); if (full.indexOf(vv) >= 0 || (SHORT[c4.slice(0, 2)] + x.nm).indexOf(vv) >= 0) rg.push({ g: '지역', t: x.sido + ' ' + x.nm + ' 전체', s: '구 ' + x.kids.length + '곳 · 누르면 조회', go: function () { setScope(c4); } }); });
      Object.keys(REG.sg).sort().forEach(function (k) { var full = regFull(k), f2 = full.replace(/\s/g, ''); if (f2.indexOf(vv) >= 0 || (SHORT[k.slice(0, 2)] + REG.sg[k].nm).replace(/\s/g, '').indexOf(vv) >= 0) rg.push({ g: '지역', t: full, s: '시군구 · 누르면 조회', go: function () { setScope(k); } }); });
      res = res.concat(rg.slice(0, 14));
      if (IDX) {
        var seen = 0; Object.keys(SITES).forEach(function (k) { SITES[k].forEach(function (s) { if (seen > 30) return; if ((s.name && s.name.indexOf(v) >= 0) || s.dong.indexOf(v) >= 0 && s.name) { seen++; res.push({ g: '단지·건물(받은 자료)', t: s.name, s: s.dong + ' ' + s.jibun + ' · ' + tName(s.t), go: function () { if (KIND_OF[s.t] !== st.kind && !(isAll() && activeTypes().indexOf(s.t) >= 0)) { st.kind = KIND_OF[s.t]; st.deal = isRent(s.t) ? 'jeonse' : 'sale'; kindsBuild(); applyFilters(); } openSite(s, true); } }); } }); });
      }
      res = res.slice(0, 24);
      draw();
      if (ps) ps.keywordSearch(v, function (r, s2) {
        if (my !== sq) return;
        if (s2 === kakao.maps.services.Status.OK) r.slice(0, 6).forEach(function (d) { res.push({ g: '장소(카카오 지도)', t: d.place_name, s: d.road_address_name || d.address_name, go: function () { var ll = new kakao.maps.LatLng(+d.y, +d.x); map.setLevel(4); map.panTo(ll); infoPop({ lat: +d.y, lng: +d.x }, d.place_name, [d.category_name, d.road_address_name || d.address_name], '장소 검색: 카카오 지도(저장하지 않음)'); } }); });
        draw();
      }, { size: 6 });
      function draw() {
        clear(box); var g0 = '';
        if (!res.length) { box.appendChild(el('p', null, '찾는 중입니다')); }
        res.forEach(function (r, i) { if (r.g !== g0) { g0 = r.g; box.appendChild(el('h6', null, g0)); } var b = btn(i === 0 ? 'on' : ''); b.setAttribute('role', 'option'); b.appendChild(el('b', null, r.t)); b.appendChild(el('span', null, r.s)); b.addEventListener('click', function () { box.hidden = true; q.blur(); wrap.classList.remove('open'); r.go(); }); box.appendChild(b); });
        box.hidden = false; q.setAttribute('aria-expanded', 'true'); SR = res;
      }
    }, 220);
    var SR = [];
    q.addEventListener('input', run);
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter' && SR[0]) { box.hidden = true; wrap.classList.remove('open'); q.blur(); SR[0].go(); } if (e.key === 'Escape') { box.hidden = true; q.blur(); wrap.classList.remove('open'); } });
    q.addEventListener('focus', function () { wrap.classList.add('open'); });
    document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) { box.hidden = true; if (!q.value) wrap.classList.remove('open'); } });
  }

  /* ───────── 20. 휴대폰 아래 서랍: 얇은 막대(bar) · 반(half) · 전체(full) ───────── */
  // 지도를 손으로 움직이거나 확대·축소하면 서랍이 얇은 막대로 내려가 지도가 넓게 보이고, 땅·단지·물건을 누를 때만 반으로 올라온다.
  // 손으로 고른 높이는 기억해 다음에 열 때 쓴다(가장 높아도 반까지).
  var SHEET = { st: 'bar', hold: 0 };
  function sheetPx(state, H) { return state === 'bar' ? 92 : state === 'half' ? Math.round(H * 0.5) : state === 'full' ? H - 104 : +state; }
  function sheet(state, how) {
    if (!isPhone()) return;
    if (state === 'peek') state = 'bar';
    var H = window.innerHeight, pnl = $('#panel'), g = $('#grab');
    if (typeof state === 'string') { SHEET.st = state; if (state !== 'bar' && how !== 'user') SHEET.hold = Date.now(); }
    document.documentElement.style.setProperty('--sheet', Math.max(84, Math.min(H - 96, sheetPx(state, H))) + 'px');
    if (pnl) pnl.classList.toggle('bar', SHEET.st === 'bar');
    if (SHEET.st === 'bar') { var pb = $('#pbody'); if (pb) pb.scrollTop = 0; }
    if (g) g.setAttribute('aria-label', SHEET.st === 'bar' ? '목록 펼치기' : SHEET.st === 'half' ? '목록 크게 보기' : '목록 접고 지도 크게 보기');
    if (how === 'user') store.set('ld-sheet', SHEET.st);
  }
  // 지도를 손으로 움직이면 얇게(방금 무엇을 눌러 올라온 직후는 그대로)
  function sheetAuto() { if (isPhone() && SHEET.st !== 'bar' && Date.now() - SHEET.hold > 900) sheet('bar'); }
  function sheetBuild() {
    var g = $('#grab'), pnl = $('#panel'), y0 = 0, h0 = 0, moving = false;
    g.appendChild(el('b', 'gh', '목록·지도 읽기 ▲'));
    g.addEventListener('pointerdown', function (e) { moving = true; y0 = e.clientY; h0 = pnl.getBoundingClientRect().height; pnl.classList.add('drag'); g.setPointerCapture(e.pointerId); });
    g.addEventListener('pointermove', function (e) { if (!moving) return; document.documentElement.style.setProperty('--sheet', Math.max(84, Math.min(window.innerHeight - 96, h0 + (y0 - e.clientY))) + 'px'); });
    function up(e) {
      if (!moving) return; moving = false; pnl.classList.remove('drag');
      var h = pnl.getBoundingClientRect().height, H = window.innerHeight, moved = Math.abs(e.clientY - y0) > 6;
      if (!moved) { sheet(SHEET.st === 'bar' ? 'half' : SHEET.st === 'half' ? 'full' : 'bar', 'user'); return; }
      var opts = ['bar', 'half', 'full']; opts.sort(function (a, b) { return Math.abs(sheetPx(a, H) - h) - Math.abs(sheetPx(b, H) - h); }); sheet(opts[0], 'user');
    }
    g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sheet(SHEET.st === 'bar' ? 'half' : SHEET.st === 'half' ? 'full' : 'bar', 'user'); } });
    g.tabIndex = 0; g.setAttribute('role', 'button');
    // 얇은 막대일 때는 서랍 어디를 눌러도 반으로 펼친다(안의 단추가 눌리지 않게)
    pnl.addEventListener('click', function (e) { if (isPhone() && SHEET.st === 'bar' && !g.contains(e.target)) { e.preventDefault(); e.stopPropagation(); sheet('half', 'user'); } }, true);
    var saved = store.get('ld-sheet'), first = S.sheet0 === 'bar' || S.sheet0 === 'half' ? S.sheet0 : (saved === 'half' || saved === 'full' ? 'half' : 'bar'); // 설정의 「서랍 처음 높이」, 없으면 지난번 높이
    sheet(first);
    window.addEventListener('resize', debounce(function () { if (isPhone()) sheet(SHEET.st); if (map) map.relayout(); }, 200));
  }

  /* ───────── 21. 주소(#) ───────── */
  function primaryType() { var K = KBY[st.kind]; return st.deal === 'sale' ? K.sale[0] : K.rent[0]; }
  // 주소(#): 종류(#apt·#all·#all_rent·#apt_wolse …) / 조회 지역(2·4·5자리) — 예: #all/47(경상북도 전체 매매), #apt/47113
  function kindTok() {
    if (isAll()) return st.deal === 'sale' ? 'all' : st.deal === 'jeonse' ? 'all_rent' : 'all_wolse';
    var t = primaryType(); return st.deal === 'wolse' ? t.replace(/_rent$/, '_wolse') : t;
  }
  function parseTok(tok) {
    if (tok === 'all') return { kind: 'all', deal: 'sale' };
    if (tok === 'all_rent') return { kind: 'all', deal: 'jeonse' };
    if (tok === 'all_wolse') return { kind: 'all', deal: 'wolse' };
    var w = /_wolse$/.test(tok), t = w ? tok.replace(/_wolse$/, '_rent') : tok;
    if (!KIND_OF[t]) return null;
    return { kind: KIND_OF[t], deal: isRent(t) ? (w ? 'wolse' : 'jeonse') : 'sale' };
  }
  var hashSync = debounce(function () {
    var h, P = st.sel, me = CUR.our || CUR.sgg;
    if (P && P.kind === 'site') h = '#site/' + P.site.t + '/' + P.site.sgg + '/' + P.site.h + (isAll() ? '/all' : '');
    else if (P && P.kind === 'parcel') h = '#p/' + P.pos.lat.toFixed(6) + ',' + P.pos.lng.toFixed(6);
    else h = '#' + kindTok() + (st.reg ? '/' + st.reg : map && map.getLevel() <= 8 && me && REG.sg[me] ? '/' + me : '');
    if (st.per !== '1y' && !(P && P.kind === 'parcel')) h += '/p=' + perTok(); // 기간(최근 1년이 아니면): 예 /p=3m, /p=201901-202609
    var tk = thKeys(); if (tk.length) h += '/L=' + tk.join(','); // 켠 주제 층: 예 /L=upis,sm
    lastHash = h; if (location.hash !== h) try { history.replaceState(null, '', h); } catch (e) { /* 무시 */ }
  }, 300);
  var lastHash = '', pendScope = false;
  function setKindFromType(t) { var k = KIND_OF[t]; if (!k) return false; st.kind = k; st.deal = isRent(t) ? 'jeonse' : 'sale'; return true; }
  function fromHash() {
    var h = decodeURIComponent((location.hash || '').slice(1)), m, vm = /\/@(-?[\d.]+),(-?[\d.]+),(\d+)$/.exec(h);
    if (vm) { h = h.slice(0, vm.index); var vw0 = { lat: +vm[1], lng: +vm[2], lv: Math.min(14, Math.max(1, +vm[3])) }; [60, 900].forEach(function (ms) { setTimeout(function () { fitLock = Date.now() + 2500; map.setLevel(vw0.lv); map.setCenter(new kakao.maps.LatLng(vw0.lat, vw0.lng)); }, ms); }); } // 복사한 화면 링크: 조회 조건을 따른 뒤 그 가운데·단계로
    var lm = /\/L=([a-z0-9,]+)$/.exec(h);
    if (lm) { h = h.slice(0, lm.index); thFromTok(lm[1]); if (S.thv) loadTh().then(function () { render(); }); layers(); }
    var pm = /\/p=([0-9a-z-]+)$/.exec(h);
    if (pm) { h = h.slice(0, pm.index); if (!perFromTok(pm[1])) st.per = '1y'; } else if (h) st.per = '1y'; // 주소에 기간이 없으면 최근 1년(주소 없이 열면 설정의 처음 기간)
    if ((m = h.match(/^site\/([a-z_]+)\/(\d{5})\/([0-9a-z]+)(?:\/(all))?$/))) {
      if (m[4] && KIND_OF[m[1]]) { st.kind = 'all'; st.deal = isRent(m[1]) ? 'jeonse' : 'sale'; } else setKindFromType(m[1]);
      st.reg = regOk(m[2]) ? m[2] : ''; pickerSync(); fitLock = Date.now() + 4000;
      var p = sggPos(m[2]); map.setLevel(4); if (p) map.setCenter(LL(p));
      loadSgg(m[1], m[2]).then(function (D) { var s = D && D.sites.filter(function (x) { return x.h === m[3]; })[0]; if (s) { var tryOpen = function (n) { var q = sitePos(s); if (q || n > 20) { fitLock = Date.now() + 2500; openSite(s, true); } else { if (GEO[addrOf(s)] === undefined) geoWant([{ a: addrOf(s), b: s.bjd, ex: !s.masked }, { a: dongAddr(s), b: s.bjd }]); setTimeout(function () { tryOpen(n + 1); }, 250); } }; tryOpen(0); } }).catch(function () { /* 자료 없음 */ });
      return 'site';
    }
    if ((m = h.match(/^q\/(.+)$/))) { // 통합 검색(assets/finder.js)에서 넘어온 지번·주소: 찾기 상자에 넣고 결과를 펼침
      var qi = $('#q'); if (qi) { qi.value = m[1].trim(); qi.dispatchEvent(new Event('input', { bubbles: true })); try { qi.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } }
      return 'q';
    }
    if ((m = h.match(/^p\/(-?[\d.]+),(-?[\d.]+)$/))) { var ll = new kakao.maps.LatLng(+m[1], +m[2]); pendScope = true; map.setLevel(3); map.setCenter(ll); identify(ll); return 'p'; }
    if ((m = h.match(/^([a-z_]+)(?:\/(\d{2}|\d{4}|\d{5}))?$/))) {
      var k = parseTok(m[1]); if (!k) return null;
      if (st.kind !== k.kind || st.deal !== k.deal) { st.kind = k.kind; st.deal = k.deal; st.sub = {}; st.use = null; st.price = [null, null]; st.area = [null, null]; }
      setScope(m[2] && regOk(m[2]) ? m[2] : '');
      return 'scope';
    }
    return null;
  }

  /* ───────── 22. 지도 누르기: 필지 찾기 ───────── */
  function identify(ll) {
    var lat = ll.getLat(), lng = ll.getLng(), OK = kakao.maps.services.Status.OK;
    gc.coord2Address(lng, lat, function (r, s1) {
      gc.coord2RegionCode(lng, lat, function (r2, s2) {
        var a = s1 === OK && r && r[0] ? r[0] : null, b = (s2 === OK && r2 ? r2 : []).filter(function (x) { return x.region_type === 'B'; })[0];
        if (!a || !a.address) { status('이곳은 지번 주소가 없습니다(바다·하천 등)'); setTimeout(function () { status(); }, 2200); return; }
        var ad = a.address, j = { san: ad.mountain_yn === 'Y', bon: +ad.main_address_no || 0, bu: +(ad.sub_address_no || 0) };
        // 법정동 코드는 지번 주소를 다시 찾아 그 주소의 코드로(좌표의 행정구역 경계와 지번의 법정동이 다를 수 있음)
        gc.addressSearch(ad.address_name, function (r3, s3) {
          var hit = s3 === OK && r3 ? r3.filter(function (x) { return x.address && x.address.b_code; })[0] : null;
          var bjd = hit ? hit.address.b_code : b ? b.code : '';
          openParcel({ kind: 'parcel', pos: { lat: lat, lng: lng }, bjd: bjd, sgg: bjd.slice(0, 5), jb: j.bon ? j : null, pnu: j.bon ? pnuOf(bjd, j) : null, addr: ad.address_name,
            road: a.road_address ? a.road_address.address_name : '', name: a.road_address && a.road_address.building_name ? a.road_address.building_name : '',
            dongNm: hit ? [hit.address.region_3depth_name, hit.address.region_4depth_name].filter(Boolean).join(' ') : ad.region_3depth_name || (b ? b.region_3depth_name : '') });
        });
      });
    });
  }
  function onMapClick(e) {
    closePop();
    if (ctxClick(e.latLng)) return; // 길찾기 점 고르기·메뉴 닫기
    if (TOOL.k) { toolClick(e.latLng); return; }
    if (RVMODE) { openRv('이곳', { lat: e.latLng.getLat(), lng: e.latLng.getLng() }); return; }
    if (ipop) { ipop.setMap(null); ipop = null; }
    identify(e.latLng);
  }

  /* ───────── 23. 시작 ───────── */
  function showMapNote() {
    var n = $('#mapnote'); clear(n);
    if (IDX_STATE !== 'missing') { n.hidden = true; return; }
    n.appendChild(el('p', 'k', '부동산 지도'));
    n.appendChild(el('h2', null, '실거래 자료를 준비하고 있습니다'));
    n.appendChild(el('p', null, '국토교통부 실거래가 자료 12종을 전국 시군구별로 받아 정리하는 중입니다. 준비되면 이 지도에 단지·필지별 가격 꼬리표와 거래 이력이 나타납니다.'));
    var ul = el('ul'); ['지적편집도·위성·로드뷰, 거리·면적 재기는 지금도 쓸 수 있습니다.', '지도에서 필지를 누르면 주소와 주변 생활시설을 볼 수 있습니다.'].forEach(function (x) { ul.appendChild(el('li', null, x)); }); n.appendChild(ul);
    var ac = el('div', 'acts'), b = btn('btn primary', '지도 둘러보기'); b.addEventListener('click', function () { n.hidden = true; }); ac.appendChild(b);
    var a = el('a', 'btn', '부동산 실거래 분석'); a.href = '../#realty/apt'; ac.appendChild(a); n.appendChild(ac);
    n.hidden = false;
  }
  function boot() {
    var renderSoon = debounce(render, 120);
    map = new kakao.maps.Map($('#map'), { center: new kakao.maps.LatLng(36.0330, 129.3650), level: 7 });
    gc = new kakao.maps.services.Geocoder(); ps = new kakao.maps.services.Places();
    addTilesets();
    kakao.maps.event.addListener(map, 'idle', function () { regionAsk(); renderSoon(); hashSync(); crumb(); });
    kakao.maps.event.addListener(map, 'click', onMapClick);
    kakao.maps.event.addListener(map, 'dragstart', sheetAuto); kakao.maps.event.addListener(map, 'zoom_start', sheetAuto); // 휴대폰: 지도를 움직이면 서랍을 얇게
    ctxBind(); // 오른쪽 단추·길게 누르기 메뉴, Esc
    kakao.maps.event.addListener(map, 'mousemove', function (e) { if (TOOL.k) toolMove(e.latLng); });
    $('#zoom').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) map.setLevel(map.getLevel() + (+b.getAttribute('data-z')), { animate: true }); });
    $('#rv-close').addEventListener('click', function () { $('#rv').hidden = true; });
    $('#btn-set').addEventListener('click', function () { settings(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (!$('#settings').hidden) { $('#settings').hidden = true; return; } if (popOpen) { closePop(); return; } if (TOOL.k) { toolEnd(); return; } if (!$('#rv').hidden) { $('#rv').hidden = true; return; } if (st.mode === 'detail') closeDetail(); } });
    document.addEventListener('click', function (e) { var p = $('#pop'); if (popOpen && !p.contains(e.target) && !popOpen.contains(e.target)) closePop(); });
    window.addEventListener('gbthemechange', function () { legend(); });
    window.addEventListener('hashchange', function () { // 주소를 직접 바꾸거나 다른 화면의 '지도에서 보기' 링크로 들어온 경우
      if (!REG.n || location.hash === lastHash) return;
      if (st.mode === 'detail') { clearSel(); st.sel = null; st.mode = 'list'; }
      fromHash(); kindsBuild(); applyFilters();
    });
    window.addEventListener('resize', debounce(placeReg, 150));
    window.GBLand = { map: map, render: render, tiles: wmsTiles }; // 점검용(지도 옮기기·바둑판 맞춤 확인)
    // 화면 밖 표지에 초점이 가도 쪽 전체·지도 틀이 옆으로 밀리지 않게
    window.addEventListener('scroll', function () { if (window.scrollX || window.scrollY) window.scrollTo(0, 0); });
    $('#mapwrap').addEventListener('scroll', function () { this.scrollLeft = 0; this.scrollTop = 0; });
    placeReg(); ctlBuild(); kindsBuild(); filtersBuild(); searchBuild(); sheetBuild(); crumb(); listView(); layers();
    // 공매·평균지가 파일은 켜 두었을 때만 받는다(생활정보 목록은 지역 표에도 쓰므로 늘 받음)
    if (S.lay.lp) loadSumm();
    Promise.all([loadIndex(), loadPoiIndex()]).then(function () {
      var heavy = function () {
        if (S.lay.auc) idle(function () { loadAuc().then(function () { render(); }); }); // 공매 파일(전국)은 첫 화면을 그린 뒤 받음
        if (S.lay.bun) idle(function () { loadBun().then(function () { render(); if (st.mode === 'list') listView(); }); }); // 분양·임대 공고도 첫 화면 뒤
      };
      if (!SLOW) heavy();
      else if (S.lay.auc || S.lay.bun) { // 느린 인터넷: 지도 그림이 다 들어오고 조금 뒤에
        var once = false, go1 = function () { if (once) return; once = true; setTimeout(heavy, 2500); };
        kakao.maps.event.addListener(map, 'tilesloaded', go1); setTimeout(go1, 9000);
        status('인터넷이 느려 지도를 먼저 띄웠습니다. 공매·분양 표시는 잠시 뒤 불러옵니다'); setTimeout(function () { status(); }, 5000);
      }
      regBuild(); pickerBuild(); filtersBuild();
      var how = fromHash();
      if (!how) setScope(regOk('47113') ? '47113' : '', 'boot'); // 처음 화면: 경상북도 포항시 북구
      if (!IDX) showMapNote();
      kindsBuild(); filtersBuild(); render(); listView(); crumb(); curKey = ''; regionAsk();
      // 자료 갱신 자동 점검(data/check/freshness.json): 지도가 쓰는 자동 갱신이 늦어지면 잠깐 안내
      getJSON('../data/check/freshness.json').then(function (d) {
        var late = d && d.items ? d.items.filter(function (x) { return x.stale && (x.menus || []).indexOf('land') >= 0; }) : [];
        if (!late.length) return;
        var day = function (t) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t || ''); return m ? +m[2] + '월 ' + (+m[3]) + '일' : '?'; };
        status(late.map(function (x) { return x.name + ' 자동 갱신이 늦어짐(마지막 ' + day(x.ok_at || x.data_at) + ')'; }).join(' · ') + ' · 관리자에게 알림이 갔습니다');
        setTimeout(function () { status(); }, 9000);
      }, function () { /* 점검 파일이 없어도 지도는 그대로 */ });
    });
  }
  function noMap(msg) {
    try { placeReg(); window.addEventListener('resize', debounce(placeReg, 150)); } catch (e) { /* 지도가 없어도 휴대폰 머리줄이 옆으로 넘치지 않게 */ }
    var n = $('#mapnote'); clear(n); n.hidden = false;
    n.appendChild(el('p', 'k', '부동산 지도')); n.appendChild(el('h2', null, '지도를 불러오지 못했습니다'));
    n.appendChild(el('p', null, msg || '카카오 지도에 연결하지 못했습니다. 잠시 뒤 새로 고침해 주세요.'));
    var a = el('a', 'btn', '부동산 실거래 분석 화면'); a.href = '../#realty/apt'; var ac = el('div', 'acts'); ac.appendChild(a); n.appendChild(ac);
    pbody = $('#pbody'); clear(pbody);
  }
  (window.KAKAO_SDK || Promise.resolve(false)).then(function (ok) {
    if (!ok || !window.kakao || !kakao.maps) { noMap(); return; }
    kakao.maps.load(function () { try { boot(); } catch (e) { noMap(); if (window.console) console.error(e); } });
  });
})();
