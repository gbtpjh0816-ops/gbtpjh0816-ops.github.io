/* 정책 해설: 「5극3특이란」(지역산업 분석 › 5극3특 분석, #analysis/5g3t)과 「5극3특 성장엔진이란」(산업테마 분석 › 성장엔진, #analysis/theme/gex)
   window.GBX5.mount(body, '5g3t' | 'gex', { sid, y }): explore.js 가 두 화면을 그릴 때 맨 위에 부른다.
   window.GBX5.link(p): 출처 줄 안의 ‘공고 제2026-690호’·‘붙임2 …’를 원문 주소로 잇는다(explore.js src()).
   문장은 모두 1차 자료(정책브리핑, 지방시대위원회·국무조정실·산업통상부 보도자료와 공고, 국가법령정보센터 법령)에서 옮겼고,
   자료마다 날짜를 붙였다. 문서 이름은 모두 원문(새 창)으로 이어진다. 성장엔진 정의·핵심품목은 data/theme/ge_def.json(공고 붙임1, tools/theme/ge_def.py)에서 읽는다. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var J = {}, P = {}; // 불러온 자료(같은 화면을 다시 그릴 때 바로 쓰려고), 불러오는 중인 요청
  var SEL = null, NOPEN = false; // 성장엔진 흐름도: 고른 엔진, 좁은 화면에서 펼쳤는지(시도를 바꿔 다시 그려도 유지)
  var RM = false; try { RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* 없음 */ }

  /* ───── 출처(짧은 표기 s, 전체 표기 f, 주소 u, 원문 단추 이름 c) ───── */
  var LAW = 'https://www.law.go.kr/법령/';
  var ATT = 'https://www.motir.go.kr/attach/down/c26df36c4f964b1523b31be51e734922/20d9b04e81d4d2492bb3fb48611e08e4/';
  var PDF = [ // 공고 게시글 첨부(data/raw/place/log_ge_notice.json, 크기는 게시글 표기)
    { k: 'att0', n: '공고문', t: '5극3특 권역별 성장엔진 산업 선정 결과 공고', z: '153.3 KB', u: ATT + '007d741c7b5aa2f9ec3e7211ce70c950' },
    { k: 'att1', n: '붙임1', t: '권역별 성장엔진 산업 정의 및 핵심 품목', z: '359.4 KB', u: ATT + 'debc2e19d8870bf491bf5e73464259e8' },
    { k: 'att2', n: '붙임2', t: '성장엔진 산업별 KSIC 코드', z: '980.5 KB', u: ATT + 'c26df36c4f964b1523b31be51e734922' }
  ];
  var SRC = {
    pres: { s: '정책브리핑 2025.7.4.', c: '정책브리핑', f: '대한민국 정책브리핑 「회복·정상화 위한 30일 국민이 주인인 나라 책임지고 완수할 것」(2025.7.4.)', u: 'https://www.korea.kr/news/policyNewsView.do?newsId=148945510' },
    opm: { s: '국무조정실 2025.9.16.', c: '국무조정실 보도자료', f: '국무조정실 보도자료 「이재명정부 123대 국정과제 확정」(2025.9.16.)', u: 'https://www.korea.kr/briefing/pressReleaseView.do?newsId=156720750' },
    vision: { s: '정책브리핑 국정과제', c: '국정과제', f: '대한민국 정책브리핑 「국정과제」(국정목표 3 「모두가 잘사는 균형성장」, 국정과제 49)', u: 'https://korea.kr/govVision/index.html' },
    lmc: { s: '지방시대위원회 2025.9.30.', c: '설계도 보도참고자료', f: '지방시대위원회 등 관계부처 보도참고자료 「수도권 일극에서 ‘5극3특’으로, 대한민국 성장지도 바뀐다」(2025.9.30.)와 붙임 「5극3특 국가균형성장 추진전략 설계도(요약)」', u: 'https://www.motir.go.kr/kor/article/ATCL3f49a5a8c/171042/view' },
    pb0508: { s: '정책브리핑 2026.5.8.', c: '정책브리핑', f: '대한민국 정책브리핑 「‘5극 3특’ 균형성장 본격화…초광역 협력 기반 담은 특별법 국회 통과」(2026.5.8., 행정안전부·지방시대위원회)', u: 'https://www.korea.kr/news/policyNewsView.do?newsId=148964072' },
    law: { s: '균형성장 특별법', c: '법령', f: '「지방자치분권 및 균형성장에 관한 특별법」(법률 제21738호, 2026.6.2. 일부개정), 국가법령정보센터', u: LAW + '지방자치분권및균형성장에관한특별법' },
    lawjg: { s: '전남광주통합특별시법', c: '법령', f: '「전남광주통합특별시 설치를 위한 특별법」(법률 제21446호, 2026.3.5. 공포, 2026.7.1. 시행), 국가법령정보센터', u: LAW + '전남광주통합특별시설치를위한특별법' },
    jachi: { s: '지방자치법', c: '법령', f: '「지방자치법」, 국가법령정보센터', u: LAW + '지방자치법' },
    m0826: { s: '산업통상부 2026.8.26.', c: '보도참고자료', f: '산업통상부·국무조정실 보도참고자료 「“지방 주도 성장으로 국토대전환” 본격 시동」(2026.8.26.)과 붙임 「3대 메가프로젝트 연계 권역별 성장엔진 육성방안(요약본)」', u: 'https://www.motir.go.kr/kor/article/ATCL3f49a5a8c/172132/view' },
    m0907: { s: '산업통상부 2026.9.7.', c: '보도자료', f: '산업통상부 보도자료 「5극3특 성장엔진 시동건다! 「지방주도 성장엔진 협의회」 출범」(2026.9.7.)', u: 'https://www.motir.go.kr/kor/article/ATCL3f49a5a8c/172162/view' },
    notice: { s: '산업통상부 공고 2026.11.6.', c: '공고', f: '산업통상부 공고 제2026-690호 「5극3특 권역별 성장엔진 산업 선정 결과 공고」(2026.11.6.)와 붙임1 「권역별 성장엔진 산업 정의 및 핵심 품목」·붙임2 「성장엔진 산업별 KSIC 코드」', u: 'https://www.motir.go.kr/kor/article/ATCLc01b2801b/71410/view' },
    sme: { s: '정책브리핑 2023.2.16.', c: '정책브리핑', f: '대한민국 정책브리핑 「지역 중소기업, 국가경제 성장 주역으로…‘지역주력산업’ 개편」(2023.2.16., 중소벤처기업부)', u: 'https://www.korea.kr/news/policyNewsView.do?newsId=148911774' },
    est: { s: '국가데이터처 전국사업체조사', f: '국가데이터처 「전국사업체조사」 시도·산업별 종사자 수(제11차 한국표준산업분류)', u: '' }
  };
  PDF.forEach(function (p) {
    SRC[p.k] = { s: '공고 ' + p.n, c: p.n + ' PDF', f: '산업통상부 공고 제2026-690호 ' + (p.k === 'att0' ? '공고문' : p.n + ' 「' + p.t + '」') + '(PDF, ' + p.z + ')', u: p.u };
  });

  /* ───── 5극3특 8개 권역(통계 기준 17개 시·도). 색 번호는 5극3특 분석 화면 지도와 같게 ───── */
  var G8 = [
    { id: 'sudo', n: '수도권', k: 0, m: ['서울', '인천', '경기'], s: ['11', '23', '31'], c: 1, ge: 0 },
    { id: 'dongnam', n: '동남권', k: 0, m: ['부산', '울산', '경남'], s: ['21', '26', '38'], c: 2, ge: 4 },
    { id: 'daegyeong', n: '대경권', k: 0, m: ['대구', '경북'], s: ['22', '37'], c: 3, ge: 4 },
    { id: 'jungbu', n: '중부권', k: 0, m: ['대전', '세종', '충북', '충남'], s: ['25', '29', '33', '34'], c: 4, ge: 4 },
    { id: 'honam', n: '호남권', k: 0, m: ['광주', '전남'], s: ['24', '36'], c: 5, ge: 4, gn: '서남권', note: '2026.7.1. 전남광주통합특별시로 통합' },
    { id: '32', n: '강원', full: '강원특별자치도', k: 1, m: ['강원'], s: ['32'], c: 6, ge: 3 },
    { id: '35', n: '전북', full: '전북특별자치도', k: 1, m: ['전북'], s: ['35'], c: 7, ge: 3 },
    { id: '39', n: '제주', full: '제주특별자치도', k: 1, m: ['제주'], s: ['39'], c: 8, ge: 3 }
  ];
  // 성장엔진 화면(지도·목록)의 권역 색과 같게: [화면 id, 색 번호]
  var GEC = { '중부권': ['jungbu', 7], '서남권': ['seonam', 2], '대경권': ['daegyeong', 6], '동남권': ['dongnam', 5], '강원': ['32', 3], '전북': ['35', 4], '제주': ['39', 8] };
  function geVar(name) { var x = GEC[name]; return x ? 'var(--g-' + x[1] + ')' : 'var(--muted)'; }
  // 흐름도의 권역 순서: 이웃한 권역 색이 색각이상에서도 구별되도록 고른 순서(초광역권 4 → 특별자치도 3, 색 검사 통과)
  var GORD = ['서남권', '중부권', '대경권', '동남권', '전북', '강원', '제주'];

  /* ───── 추진 경과(5극3특): 시대 띠 e ───── */
  var ERA = [
    { n: '전략 수립', p: '2025.7.~9.', c: 'var(--g-1)' },
    { n: '법·제도 정비', p: '2026.5.~7.', c: 'var(--g-4)' },
    { n: '성장엔진 확정', p: '2026.8.~11.', c: 'var(--g-3)' },
    { n: '시행 예정', p: '2027.1.', c: 'var(--muted)', fut: true }
  ];
  var TL = [
    { e: 0, d: '2025.7.3.', t: '전략', w: '대통령 취임 30일 기자회견', x: '5대 초광역권·3대 특별자치도 육성을 골자로 하는 ‘5극 3특’ 체제 설명', s: 'pres' },
    { e: 0, d: '2025.9.16.', t: '국정과제', w: '123대 국정과제 확정(국무회의)', x: '[[국정과제 49 「‘5극3특’과 중소도시 균형성장」|vision]]', s: ['opm', 'vision'] },
    { e: 0, d: '2025.9.30.', t: '전략', w: '[[「5극3특 국가균형성장 추진전략 설계도」|lmc]] 의결', x: '지방시대위원회 본회의 · 3대 분야, 11개 전략과제, 144개 세부과제', s: 'lmc' },
    { e: 1, d: '2026.5.7.', t: '법·제도', w: '특별법 개정안 국회 본회의 의결', x: '균형성장영향평가, 초광역특별계정, 초광역특별협약', s: 'pb0508' },
    { e: 1, d: '2026.6.2.', t: '법·제도', w: '[[「지방자치분권 및 균형성장에 관한 특별법」|law]] 공포', x: '법률 제21738호 · 법 이름의 ‘지역균형발전’을 ‘균형성장’으로 변경', s: 'law' },
    { e: 1, d: '2026.7.1.', t: '행정구역', w: '전남광주통합특별시 출범', x: '전라남도와 광주광역시를 폐지하고 통합특별시 설치', s: 'lawjg' },
    { e: 2, d: '2026.8.26.', t: '성장엔진', w: '권역별 성장엔진 25개 발표', x: '제10회 중앙지방협력회의(대통령 주재) · 7대 정책지원 패키지 제시', s: 'm0826' },
    { e: 2, d: '2026.9.1.', t: '성장엔진', w: '지방시대위원회 심의·의결', x: '중앙-지방정부 협의를 거친 권역별 성장엔진 확정', s: 'notice' },
    { e: 2, d: '2026.11.6.', t: '성장엔진', w: '[[산업통상부 공고 제2026-690호|notice]]', x: '성장엔진 25개의 명칭·범위(정의·핵심품목·업종코드) 공표', s: 'notice' },
    { e: 3, d: '2027.1.1.', t: '법·제도', w: '초광역특별계정 규정 시행일', x: '지역균형발전특별회계에 초광역특별계정 신설([[법 부칙 제1조|law]])', s: 'law', fut: true }
  ];

  /* ───── 성장엔진 그림 기호(24칸, 선 그림) ───── */
  function C(x, y, r) { return 'M' + (x - r) + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 ' + (2 * r) + ' 0a' + r + ' ' + r + ' 0 1 0 ' + (-2 * r) + ' 0'; }
  var GL = {
    chip: 'M7.5 7.5h9v9h-9z M10.3 10.3h3.4v3.4h-3.4z M10 3.5v4 M14 3.5v4 M10 16.5v4 M14 16.5v4 M3.5 10h4 M3.5 14h4 M16.5 10h4 M16.5 14h4',
    display: 'M3 4.5h18v11.5H3z M8.5 20h7 M12 16v4 M6.5 12.5l3.2-3.4 2.6 2.4 2.2-2 3 3',
    flask: 'M9.5 3.5h5 M10.5 3.5v5.2l-4.9 8.7a2 2 0 0 0 1.8 3.1h9.2a2 2 0 0 0 1.8-3.1l-4.9-8.7V3.5 M7.6 14h8.8',
    battery: 'M3 7.5h15.5v9H3z M20.5 10.5v3 M6.5 10.5v3 M10 10.5v3 M13.5 10.5v3',
    shield: 'M12 3.2 19 6v5.2c0 4.3-2.9 7.8-7 9.6-4.1-1.8-7-5.3-7-9.6V6z M9 12l2.2 2.2L15.2 10',
    bolt: 'M13 2.5 5 13.5h6l-1 8 8-11h-6z',
    car: 'M3.5 16v-4l2.2-4.6a1.5 1.5 0 0 1 1.3-.9h10a1.5 1.5 0 0 1 1.3.9l2.2 4.6v4z M3.5 12h17 ' + C(7.5, 16.5, 1.8) + ' ' + C(16.5, 16.5, 1.8),
    robot: 'M6 8.5h12a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V10A1.5 1.5 0 0 1 6 8.5z M12 8.5V5.6 M9.5 15.6h5 M2.5 12v3 M21.5 12v3 ' + C(12, 4.4, 1.2) + ' ' + C(9.3, 12.4, 1.1) + ' ' + C(14.7, 12.4, 1.1),
    ship: 'M3 14.5h18l-2.6 5H5.6z M6 14.5V9.5h12v5 M10 9.5V5.5h4v4',
    plane: 'M21 15.5v-1.8l-7.5-4.6V4.5a1.5 1.5 0 0 0-3 0v4.6L3 13.7v1.8l7.5-2.3v4.4l-2 1.5v1.4l3.5-.9 3.5.9v-1.4l-2-1.5v-4.4z',
    atom: C(12, 12, 1.6) + ' M3 12a9 3.6 0 1 0 18 0a9 3.6 0 1 0-18 0 M7.5 4.2a3.6 9 -30 1 0 9 15.6a3.6 9 -30 1 0-9-15.6',
    h2: 'M12 3c3.2 4.2 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 2.8-6.8 6-11z M9.8 12.5v5 M9.8 15h3.4 M13.2 12.5v5',
    sprout: 'M12 20.5v-8 M12 12.5C12 8.6 9.3 6.5 5 6.5c0 4 2.8 6 7 6z M12 15c0-3.9 2.7-6 7-6 0 4-2.8 6-7 6z M7.5 20.5h9',
    cross: 'M9.5 3.5h5v6h6v5h-6v6h-5v-6h-6v-5h6z',
    syringe: 'M15 3.5l5.5 5.5 M17.75 6.25 14.5 9.5 M13 5.5l5.5 5.5-8.5 8.5H5.5v-4.5z M8 13l2.5 2.5 M10.5 10.5l2.5 2.5 M5.5 18.5 3 21',
    mountain: 'M2.5 19.5 9 9.5l4 6 2.5-3.5 6 7.5z ' + C(16.5, 6, 1.8),
    sun: C(12, 12, 4) + ' M12 2.5V5 M12 19v2.5 M2.5 12H5 M19 12h2.5 M5.3 5.3l1.8 1.8 M16.9 16.9l1.8 1.8 M5.3 18.7l1.8-1.8 M16.9 7.1l1.8-1.8',
    satellite: 'M10.6 7.4l6 6-3.2 3.2-6-6z M7.6 10.4 3.5 6.3l2.8-2.8 4.1 4.1 M16.4 13.6l4.1 4.1-2.8 2.8-4.1-4.1 M5 19a4 4 0 0 0 4-4 M3.5 15.5a.9.9 0 1 0 0 .01',
    leaf: 'M5 19.5C5 11 10.5 5.2 19.5 4.5c-.6 9-6.4 15-14.5 15z M5 19.5l7.5-7.5',
    grid: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z'
  };
  var GLE = {
    'ge-jungbu-2': 'display', 'ge-jungbu-1': 'flask', 'ge-jungbu-3': 'battery', 'ge-jungbu-4': 'shield',
    'ge-honam-1': 'bolt', 'ge-honam-2': 'chip', 'ge-honam-3': 'car', 'ge-honam-4': 'syringe',
    'ge-daegyeong-1': 'chip', 'ge-daegyeong-2': 'battery', 'ge-daegyeong-3': 'car', 'ge-daegyeong-4': 'robot',
    'ge-dongnam-1': 'ship', 'ge-dongnam-2': 'plane', 'ge-dongnam-3': 'car', 'ge-dongnam-4': 'atom',
    'ge-35-1': 'h2', 'ge-35-2': 'robot', 'ge-35-3': 'sprout',
    'ge-32-1': 'cross', 'ge-32-2': 'chip', 'ge-32-3': 'mountain',
    'ge-39-1': 'sun', 'ge-39-2': 'satellite', 'ge-39-3': 'leaf'
  };
  function glyph(id, cls) {
    var i = el('i', 'x5-gl' + (cls ? ' ' + cls : '')); i.setAttribute('aria-hidden', 'true');
    var s = sv('svg', { viewBox: '0 0 24 24' }); s.appendChild(sv('path', { d: GL[GLE[id]] || GL.grid })); i.appendChild(s);
    return i;
  }

  /* ───── 도우미 ───── */
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function sv(t, a) { var e = document.createElementNS(NS, t); if (a) Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); return e; }
  function lu(k, a) { return SRC[k].u + (a ? '/' + a : ''); }
  function arrow() { var s = sv('svg', { 'class': 'x5-xa', viewBox: '0 0 12 12', 'aria-hidden': 'true' }); s.appendChild(sv('path', { d: 'M4.2 2.6h5.2v5.2 M9.2 2.8 2.8 9.2' })); return s; }
  function ext(content, url, title, cls) { // 원문(새 창) 연결: 밑줄은 올렸을 때, 작은 ↗ 표시
    var a = el('a', cls || 'x5-x'); a.href = url; a.target = '_blank'; a.rel = 'noopener';
    if (title) a.title = title + ' · 새 창';
    if (typeof content === 'string') a.appendChild(document.createTextNode(content)); else if (content) a.appendChild(content);
    a.appendChild(arrow()); a.appendChild(el('span', 'sr-only', ' (원문, 새 창)'));
    return a;
  }
  function rich(e, s) { // 문장 안 **굵게**, [[문서 이름|출처 키|조문]] → 원문 연결
    String(s).split(/(\*\*[^*]+\*\*|\[\[[^\]]+\]\])/).forEach(function (p) {
      if (!p) return;
      if (/^\*\*[^*]+\*\*$/.test(p)) e.appendChild(el('b', null, p.slice(2, -2)));
      else if (/^\[\[[^\]]+\]\]$/.test(p)) {
        var q = p.slice(2, -2).split('|'), k = q[1];
        e.appendChild(ext(q[0], lu(k, q[2]), (q[2] ? SRC[k].f.split(',')[0] + ' ' + q[2] : SRC[k].f)));
      } else e.appendChild(document.createTextNode(p));
    });
    return e;
  }
  function plain(s) { return String(s).replace(/\[\[([^|\]]+)\|[^\]]*\]\]/g, '$1').replace(/\*\*/g, ''); }
  function icon(id) { var s = sv('svg', { 'class': 'x5-ic', 'aria-hidden': 'true' }); s.appendChild(sv('use', { href: '#' + id })); return s; }
  function tag(keys) { // 문장 끝 출처 표시: 출처 이름마다 원문 연결
    var ks = [].concat(keys), t = el('span', 'x5-s');
    ks.forEach(function (k, i) { if (i) t.appendChild(document.createTextNode(' · ')); if (SRC[k].u) t.appendChild(ext(SRC[k].s, SRC[k].u, SRC[k].f, 'x5-x x5-xs')); else t.appendChild(document.createTextNode(SRC[k].s)); });
    return t;
  }
  function chips(keys) { // 「원문 보기 ↗」 단추 + 출처 이름
    var ks = [].concat(keys).filter(function (k) { return SRC[k].u; }), w = el('p', 'x5-cs');
    ks.forEach(function (k) { w.appendChild(ext(ks.length === 1 ? '원문 보기' : SRC[k].c, SRC[k].u, SRC[k].f, 'x5-chip')); });
    w.appendChild(el('span', 'x5-cs-s', [].concat(keys).map(function (k) { return SRC[k].s; }).join(' · ')));
    return w;
  }
  function getJ(url) {
    if (J[url]) return Promise.resolve(J[url]);
    if (!P[url]) {
      P[url] = fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); })
        .then(function (d) { J[url] = d; return d; });
      P[url].catch(function () { delete P[url]; });
    }
    return P[url];
  }
  function rd(k) { try { return window.localStorage.getItem('gbx5-' + k); } catch (e) { return null; } }
  function wr(k, v) { try { window.localStorage.setItem('gbx5-' + k, v); } catch (e) { /* 저장 못 해도 화면은 그대로 */ } }
  function csvBtn(box, name, head, rows) {
    var b = el('button', 'csv', 'CSV 내려받기'); b.type = 'button';
    b.addEventListener('click', function () {
      var lines = [head].concat(typeof rows === 'function' ? rows() : rows).map(function (r) {
        return r.map(function (c) { c = c == null ? '' : String(c); return /[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',');
      });
      var url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      var a = el('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
    });
    box.appendChild(b); return b;
  }
  function head(parent, ic, text, sub) {
    var h = el('h4', 'x5-h'); h.appendChild(icon(ic)); h.appendChild(document.createTextNode(text));
    if (sub) h.appendChild(el('small', null, sub));
    parent.appendChild(h); return h;
  }
  function more(parent, label, open) {
    var d = el('details', 'x5-more'); if (open) d.open = true;
    var s = el('summary'); s.appendChild(el('span', 'x5-more-k', '자세히')); s.appendChild(document.createTextNode(label)); d.appendChild(s);
    var b = el('div', 'x5-more-b'); d.appendChild(b); parent.appendChild(d); return b;
  }
  function mfold(parent, label) { // 휴대폰에서만 접어 두는 긴 부분(넓은 화면은 그대로 다 보임)
    var w = el('div', 'x5-mf'), b = el('div', 'x5-mf-b'), t = el('button', 'x5-mf-t'); t.type = 'button';
    w.appendChild(b); w.appendChild(t); parent.appendChild(w);
    function set(o) {
      w.classList.toggle('is-open', o); t.setAttribute('aria-expanded', o ? 'true' : 'false'); t.textContent = '';
      t.appendChild(el('span', 'x5-more-k', '자세히')); t.appendChild(document.createTextNode(o ? '접기' : label));
    }
    set(false);
    t.addEventListener('click', function () { var o = !w.classList.contains('is-open'); set(o); if (!o) w.scrollIntoView({ block: 'nearest' }); });
    b.addEventListener('focusin', function () { if (!w.classList.contains('is-open')) set(true); }); // 키보드로 들어오면 펼침
    return b;
  }
  function countUp(b, n) { // 숫자가 화면에 들어올 때 0에서 올라감(움직임 줄이기 설정이면 바로 최종값)
    b.textContent = String(n);
    if (RM || !('IntersectionObserver' in window) || !window.requestAnimationFrame) return;
    var done = false; b.textContent = '0';
    function fin() { if (!done) { done = true; b.textContent = String(n); } }
    var io = new IntersectionObserver(function (es) {
      if (!es.some(function (x) { return x.isIntersecting; })) return;
      io.disconnect(); var t0 = null;
      (function step(t) { if (done) return; if (t0 === null) t0 = t; var p = Math.min(1, (t - t0) / 900); b.textContent = String(Math.round(n * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(step); else fin(); })(performance.now());
    });
    io.observe(b);
    setTimeout(function () { if (!done) { io.disconnect(); fin(); } }, 3500);
  }
  function tiles(parent, list) { // [숫자, 이름, 설명]
    var kp = el('div', 'x5-kpis'); parent.appendChild(kp);
    list.forEach(function (x) {
      var k = el('div', 'x5-kpi'); var b = el('b'); b.setAttribute('aria-hidden', 'true'); k.appendChild(b);
      k.appendChild(el('span', 'sr-only', x[0] + ' '));
      k.appendChild(el('span', 'x5-kpi-l', x[1])); k.appendChild(el('small', null, x[2])); kp.appendChild(k);
      countUp(b, x[0]);
    });
    return kp;
  }
  function sources(parent, keys, lead) { // 출처 줄(짧게) + 전체 목록(원문 주소)
    var f = el('div', 'x5-foot'); parent.appendChild(f);
    var box = el('div', 'x5-srcs'); f.appendChild(box);
    var st = (lead ? lead + ' ' : '') + '자료: ' + keys.map(function (k) { return SRC[k].s; }).join(', ');
    box.appendChild(el('p', 'src', /\.$/.test(st) ? st : st + '.'));
    var d = el('details', 'x5-srcl'); d.appendChild(el('summary', null, '출처 전체 보기(' + keys.length + '건, 원문 연결)'));
    var ol = el('ol'); keys.forEach(function (k) {
      var li = el('li'); if (SRC[k].u) li.appendChild(ext(SRC[k].f, SRC[k].u, null, 'x5-x x5-xl')); else li.textContent = SRC[k].f;
      if (k === 'notice') { var pl = el('span', 'x5-srcl-p'); PDF.forEach(function (p, i) { if (i) pl.appendChild(document.createTextNode(' · ')); pl.appendChild(ext(p.n + ' PDF ' + p.z, p.u, SRC[p.k].f, 'x5-x x5-xl')); }); li.appendChild(el('br')); li.appendChild(pl); }
      ol.appendChild(li);
    });
    d.appendChild(ol); box.appendChild(d);
    return f;
  }
  function readBox(sec, into, lines) {
    if (window.GBR) window.GBR.box(sec, lines, { into: into });
    else { var u = el('ul', 'x5-pts'); lines.forEach(function (x) { u.appendChild(rich(el('li'), x)); }); into.appendChild(u); }
  }
  function docShelf(parent, list) { // 원문 바로가기: [제목, 출처 키, 설명]
    var w = el('div', 'x5-shelf'); parent.appendChild(w);
    w.appendChild(el('p', 'x5-shelf-h', '원문 바로가기'));
    var g = el('div', 'x5-shelf-g'); w.appendChild(g);
    list.forEach(function (x) {
      var inner = document.createDocumentFragment();
      var ic = el('i', 'x5-doc-ic'); ic.appendChild(icon('i-doc')); inner.appendChild(ic);
      var tx = el('span', 'x5-shelf-t'); tx.appendChild(el('b', null, x[0])); tx.appendChild(el('small', null, x[2])); inner.appendChild(tx);
      g.appendChild(ext(inner, SRC[x[1]].u, SRC[x[1]].f, 'x5-sd'));
    });
    return w;
  }

  /* ───── 공통 틀: 제목줄 + 접기 ───── */
  function frame(body, kind, eye, title, mini) {
    css();
    var old = document.getElementById('x5-' + kind); if (old) old.remove();
    var sec = el('section', 'x5 x5-' + kind); sec.id = 'x5-' + kind; sec.setAttribute('aria-labelledby', 'x5-t-' + kind);
    var top = el('div', 'x5-top'); sec.appendChild(top);
    var tt = el('div', 'x5-ttl'); top.appendChild(tt);
    var e = el('p', 'x5-eye'); e.appendChild(icon('i-info')); e.appendChild(document.createTextNode(eye)); tt.appendChild(e);
    var h = el('h3', null, title); h.id = 'x5-t-' + kind; tt.appendChild(h);
    var mn = el('p', 'x5-mini', mini); tt.appendChild(mn);
    var fb = el('button', 'x5-fold'); fb.type = 'button'; top.appendChild(fb);
    var bd = el('div', 'x5-body'); bd.id = 'x5-b-' + kind; sec.appendChild(bd);
    fb.setAttribute('aria-controls', bd.id);
    function set(f) { sec.classList.toggle('is-fold', f); fb.setAttribute('aria-expanded', f ? 'false' : 'true'); fb.textContent = f ? '설명 펼치기' : '설명 접기'; }
    set(rd('fold-' + kind) === '1');
    fb.addEventListener('click', function () { var f = !sec.classList.contains('is-fold'); set(f); wr('fold-' + kind, f ? '1' : '0'); if (!f) sec.dispatchEvent(new Event('x5open')); });
    body.appendChild(sec);
    return { sec: sec, body: bd };
  }

  /* ═════════ 1. 5극3특이란 ═════════ */
  function build5(body) {
    var F = frame(body, '5g3t', '정책 해설 · 5극3특', '5극3특이란', '5개 초광역권과 3개 특별자치도를 단위로 한 국가균형성장 전략 · 국정과제 49');
    var B = F.body, sec = F.sec;
    var hero = el('div', 'x5-hero x5-hero3'); B.appendChild(hero);
    var L = el('div', 'x5-def x5-ha'); hero.appendChild(L);
    var L2 = el('div', 'x5-def x5-hb'); // 휴대폰에서는 지도 아래로
    var lead = el('p', 'x5-lead');
    rich(lead, '수도권 일극 체제에서 벗어나 **5개 초광역권(5극)**과 **3개 특별자치도(3특)**를 단위로 경제권·생활권과 행정·재정 기반을 다시 설계하는 국가균형성장 전략입니다.');
    lead.appendChild(tag('lmc')); L.appendChild(lead);
    tiles(L, [[5, '초광역권', '수도권·동남권·대경권·중부권·호남권'], [3, '특별자치도', '강원·전북·제주'], [11, '전략과제', '경제권·생활권·추진기반 3대 분야'], [144, '세부과제', '설계도(2025.9.30.)']]);
    var ul = el('ul', 'x5-pts'); L2.appendChild(ul);
    [
      ['**국정과제 49** [[「‘5극3특’과 중소도시 균형성장」|vision]]: 국정목표 3 「모두가 잘사는 균형성장」의 과제(2025.9.16. 국무회의 확정)', ['vision', 'opm']],
      ['**목표**: 잠재성장률 3% 이상, 비수도권 지역내총생산(GRDP) 비중 50% 이상', 'lmc'],
      ['**추진체계**: 대통령 소속 지방시대위원회가 컨트롤타워 · 초광역특별협약, 초광역특별계정, 균형성장영향평가를 [[특별법|law]]에 규정', ['lmc', 'law']],
      ['**성장엔진**: 수도권을 뺀 7개 권역에 25개(초광역권 4개씩, 특별자치도 3개씩)를 확정·[[공고|notice]]', 'notice']
    ].forEach(function (x) { var li = rich(el('li'), x[0]); li.appendChild(tag(x[1])); ul.appendChild(li); });
    docShelf(L2, [
      ['국정과제 49', 'vision', '정책브리핑 「국정과제」'],
      ['5극3특 국가균형성장 추진전략 설계도', 'lmc', '지방시대위원회 등 2025.9.30.'],
      ['지방자치분권 및 균형성장에 관한 특별법', 'law', '국가법령정보센터 · 법률 제21738호'],
      ['성장엔진 선정 결과 공고 제2026-690호', 'notice', '산업통상부 2026.11.6.']
    ]);

    // 지도(권역 도식): 입체 판, 올리면 떠오름, 처음에 차례로 나타남
    var fig = el('figure', 'x5-map'); hero.appendChild(fig); hero.appendChild(L2);
    var mb = el('div', 'x5-mapbox'); fig.appendChild(mb);
    var cap = el('figcaption', 'x5-leg'); fig.appendChild(cap);
    var l1 = el('span'); var s1 = el('i', 'x5-sw'); s1.style.setProperty('--c', 'var(--viz-axis)'); l1.appendChild(s1); l1.appendChild(document.createTextNode('초광역권(5극)')); cap.appendChild(l1);
    var l2 = el('span'); var s2 = el('i', 'x5-sw sp'); s2.style.setProperty('--c', 'var(--viz-axis)'); l2.appendChild(s2); l2.appendChild(document.createTextNode('특별자치도(3특, 빗금)')); cap.appendChild(l2);
    cap.appendChild(el('span', 'x5-leg-n', '권역 이름 아래 숫자는 성장엔진 수 · 권역을 누르면 그 권역 분석으로 이동'));
    getJ('data/region/map/kr.json').then(function (geo) { drawMap5(mb, geo); }).catch(function () { mb.appendChild(el('p', 'note', '지도를 불러오지 못했습니다.')); });

    // 8개 권역 카드
    var gs = el('div', 'x5-sec'); B.appendChild(gs);
    head(gs, 'i-region', '권역과 소속 시·도', '이 사이트의 5극3특 통계 묶음');
    var grid = el('div', 'x5-grp'); gs.appendChild(grid);
    G8.forEach(function (g) {
      var a = el('a', 'x5-g' + (g.k ? ' sp' : '')); a.href = '#analysis/' + g.id; a.style.setProperty('--c', 'var(--g-' + g.c + ')');
      var h = el('div', 'x5-g-h'); h.appendChild(el('b', null, g.n)); h.appendChild(el('span', 'x5-tag', g.k ? '특별자치도' : '초광역권')); a.appendChild(h);
      a.appendChild(el('span', 'x5-g-m', g.full || g.m.join('·')));
      a.appendChild(el('span', 'x5-g-e', g.ge ? '성장엔진 ' + g.ge + '개' + (g.gn ? '(공고상 ‘' + g.gn + '’)' : '') : '성장엔진 지정 대상 아님'));
      if (g.note) a.appendChild(el('span', 'x5-g-n', g.note));
      a.setAttribute('aria-label', g.n + '(' + g.m.join('·') + ') 분석으로 이동');
      grid.appendChild(a);
    });
    var note = el('p', 'x5-note'); note.appendChild(icon('i-info'));
    rich(note, '5극·3특의 이름은 정부 발표를 따랐습니다(5개 초광역권: 수도권·동남권·대경권·중부권·호남권, 3개 특별자치도: 제주·강원·전북). 이 화면의 권역 값은 소속 시·도 통계를 더한 값이며, 통계가 통합 전 행정구역(17개 시·도) 기준이어서 광주와 전남을 따로 집계해 호남권으로 합칩니다. 성장엔진 [[공고|notice]]는 광주·전남 권역을 ‘서남권’으로 적습니다.');
    note.appendChild(tag(['pb0508', 'lawjg', 'notice'])); gs.appendChild(note);
    var rb = el('div', 'x5-read'); gs.appendChild(rb);
    readBox(sec, rb, [
      '5극3특 8개 권역에 통계 기준 **17개 시·도**가 빠짐없이 한 번씩 속함(초광역권 5곳에 14개, 특별자치도 3곳에 3개)',
      '소속 시·도가 가장 많은 권역은 **중부권(4곳: 대전·세종·충북·충남)**이고, 수도권·동남권은 3곳, 대경권·호남권은 2곳',
      '성장엔진은 수도권을 뺀 7개 권역에 **25개**(동남권·대경권·중부권·호남권 4개씩, 강원·전북·제주 3개씩)'
    ]);

    // 추진 경과: 시대 띠(전략 수립 → 법·제도 → 성장엔진 → 시행 예정)
    var ts = el('div', 'x5-sec'); B.appendChild(ts);
    head(ts, 'i-chart', '추진 경과', '전략 수립 → 법·제도 정비 → 성장엔진 확정');
    var tb = mfold(ts, '추진 경과 전체 보기(' + TL.length + '건)');
    var era = el('div', 'x5-era'); tb.appendChild(era);
    ERA.forEach(function (E, ei) {
      var its = TL.filter(function (x) { return x.e === ei; });
      var band = el('section', 'x5-band' + (E.fut ? ' fut' : '')); band.style.setProperty('--c', E.c);
      band.setAttribute('aria-label', E.n + ' ' + E.p + ' · ' + its.length + '건');
      var bh = el('header', 'x5-band-h'); var bn = el('b'); bn.appendChild(el('span', 'x5-band-i', String(ei + 1))); bn.appendChild(document.createTextNode(E.n)); bh.appendChild(bn); bh.appendChild(el('span', null, E.p)); band.appendChild(bh);
      var ol = el('ol', 'x5-band-b'); band.appendChild(ol);
      its.forEach(function (x) {
        var li = el('li', x.t === '성장엔진' ? 'ge' : '');
        var top = el('div', 'x5-tl-top'); top.appendChild(el('span', 'd', x.d)); top.appendChild(el('span', 't', x.t)); li.appendChild(top);
        li.appendChild(rich(el('p', 'w'), x.w)); li.appendChild(rich(el('p', 'x'), x.x)); li.appendChild(chips(x.s));
        ol.appendChild(li);
      });
      era.appendChild(band);
    });

    // 자세히: 법적 근거와 추진체계(조문마다 국가법령정보센터 원문)
    var mb2 = more(B, '법적 근거와 추진체계');
    var dl = el('dl', 'x5-dl'); mb2.appendChild(dl);
    [
      ['근거 법률', '[[「지방자치분권 및 균형성장에 관한 특별법」|law]]: 2026.5.7. 국회 의결, 2026.6.2. 공포(법률 제21738호). 종전 이름은 「지방자치분권 및 지역균형발전에 관한 특별법」', ['pb0508', 'law']],
      ['초광역권', '“지역의 경제 및 생활권역의 성장에 필요한 연계·협력사업 추진을 위하여 2개 이상의 지방자치단체가 상호 협의하여 설정하거나 [[「지방자치법」 제199조|jachi|제199조]]에 따른 특별지방자치단체가 설정한 권역으로서 시·도의 행정구역을 넘어서는 권역”([[제2조제7호|law|제2조]])', 'law'],
      ['지방시대위원회', '지방자치분권 및 균형성장을 추진하기 위하여 대통령 소속으로 두는 위원회([[제62조|law|제62조]]). 5극3특 국가균형성장 정책 실행의 컨트롤타워', ['law', 'lmc']],
      ['초광역특별협약', '초광역협력사업을 추진하기 위하여 국가와 지방자치단체 및 민간이 체결하는 협약([[제2조제8호의3|law|제2조]]). 지방시대위원회의 심의·의결을 거쳐 국가와 지방자치단체가 공동으로 체결([[제31조|law|제31조]], 공포 후 6개월이 지난 날부터 시행)', 'law'],
      ['추진 조직', '범부처 초광역추진협의체([[제31조의2|law|제31조의2]]), 권역별 초광역공동사업단([[제31조의3|law|제31조의3]]). 두 조항은 공포 후 6개월이 지난 날부터 시행(부칙 제1조)', 'law'],
      ['균형성장영향평가', '지방시대위원회가 균형성장에 미치는 영향이 크다고 판단해 선정한 중앙행정기관의 정책·사업에 대해 평가를 실시하고 결과를 지방시대위원회에 제출([[제11조의3|law|제11조의3]], 공포 후 6개월이 지난 날부터 시행)', 'law'],
      ['초광역특별계정', '지역균형발전특별회계에 신설하는 계정([[제76조|law|제76조]]). 2027.1.1.부터 시행(부칙 제1조)', 'law'],
      ['특별지방자치단체', '[[「지방자치법」 제199조|jachi|제199조]]에 따른 특별지방자치단체. [[설계도|lmc]]는 특별지방자치단체 권한 강화와 2~3개 지방정부 간 광역연합 출범 지원을 담음', ['law', 'lmc']],
      ['3특(특별자치도)', '[[설계도|lmc]]: 전북·강원·제주는 주변 지역과의 연계와 특화산업 육성을 위한 ‘특별자치도 종합계획’ 마련', 'lmc']
    ].forEach(function (r) { dl.appendChild(el('dt', null, r[0])); var dd = rich(el('dd'), r[1] + ' '); dd.appendChild(tag(r[2])); dl.appendChild(dd); });

    // 출처·CSV
    var f = sources(B, ['pres', 'opm', 'vision', 'lmc', 'pb0508', 'law', 'jachi', 'lawjg', 'm0826', 'notice']);
    var cb = el('div', 'x5-csv'); f.appendChild(cb);
    csvBtn(cb, '5극3특_권역과_소속시도', ['구분', '권역', '소속 시·도(통계 기준)', '성장엔진 수', '성장엔진 공고상 권역 이름', '비고'], function () {
      return G8.map(function (g) { return [g.k ? '3특(특별자치도)' : '5극(초광역권)', g.full || g.n, g.m.join('·'), g.ge, g.ge ? (g.gn || g.n) : '', g.note || '']; });
    }).textContent = 'CSV 권역 구성';
    csvBtn(cb, '5극3특_추진경과', ['날짜', '단계', '구분', '내용', '세부', '출처', '출처 주소'], function () {
      return TL.map(function (x) { var ks = [].concat(x.s); return [x.d, ERA[x.e].n, x.t, plain(x.w), plain(x.x), ks.map(function (k) { return SRC[k].f; }).join(' / '), ks.map(function (k) { return SRC[k].u; }).join(' ')]; });
    }).textContent = 'CSV 추진 경과';
    return sec;
  }
  function drawMap5(box, geo) {
    var svg = sv('svg', { viewBox: '0 0 ' + geo.w + ' ' + geo.h, role: 'group', 'aria-label': '5극3특 권역 지도: 초광역권 5곳과 특별자치도 3곳' });
    var defs = sv('defs'); svg.appendChild(defs);
    var pat = sv('pattern', { id: 'x5-hatch', patternUnits: 'userSpaceOnUse', width: 16, height: 16, patternTransform: 'rotate(45)' });
    pat.appendChild(sv('rect', { 'class': 'x5-hl', x: 0, y: 0, width: 6, height: 16 })); defs.appendChild(pat);
    var gs = sv('g', { 'class': 'x5-slab', 'aria-hidden': 'true' }), gg = sv('g', { 'class': 'x5-mg' }), gl = sv('g', { 'class': 'x5-ml', 'aria-hidden': 'true' });
    var byId = {}, sido = {}, lab = {}; G8.forEach(function (g) { byId[g.id] = g; });
    geo.sido.forEach(function (s) { sido[s.id] = s.d; });
    geo.grp.forEach(function (p, i) {
      var g = byId[p.id]; if (!g) return;
      var sl = sv('path', { d: p.d, transform: 'translate(0 11)' }); sl.style.fill = 'color-mix(in srgb, var(--g-' + g.c + ') 52%, #08131c)'; gs.appendChild(sl);
      var a = sv('a', { href: '#analysis/' + g.id, 'class': 'x5-rg', 'aria-label': g.n + '(' + g.m.join('·') + ', 성장엔진 ' + g.ge + '개) 분석으로 이동' });
      var t = sv('title'); t.textContent = (g.full || g.n) + ' · ' + g.m.join('·') + (g.ge ? ' · 성장엔진 ' + g.ge + '개' : ''); a.appendChild(t);
      var rv = sv('g', { 'class': 'x5-rv' }); rv.style.animationDelay = (120 + i * 70) + 'ms'; a.appendChild(rv);
      rv.addEventListener('animationend', function () { rv.classList.add('in'); }); // 맨 위로 옮길 때 다시 나타나지 않게
      var path = sv('path', { d: p.d, 'class': 'x5-top' }); path.style.fill = 'var(--g-' + g.c + ')'; rv.appendChild(path);
      if (g.k) rv.appendChild(sv('path', { d: p.d, 'class': 'x5-hp', fill: 'url(#x5-hatch)' }));
      if (g.s.length > 1) g.s.forEach(function (id) { if (sido[id]) rv.appendChild(sv('path', { d: sido[id], 'class': 'x5-sb' })); });
      function up(on) { a.classList.toggle('is-up', on); if (lab[g.id]) lab[g.id].classList.toggle('up', on); }
      a.addEventListener('mouseenter', function () { if (RM || rv.classList.contains('in')) gg.appendChild(a); up(true); }); // 떠오른 권역이 이웃에 가리지 않게 맨 위로
      a.addEventListener('mouseleave', function () { up(false); });
      a.addEventListener('focus', function () { up(true); }); a.addEventListener('blur', function () { up(false); });
      gg.appendChild(a);
    });
    geo.grp.forEach(function (p) {
      var g = byId[p.id]; if (!g) return;
      var x = p.x, y = p.y, an = 'middle';
      if (g.id === '39') { x += 70; an = 'start'; } // 제주: 섬 옆에
      if (g.id === 'sudo') { y -= 6; }
      var lg = sv('g', { 'class': 'x5-lb' }); lab[g.id] = lg;
      var t = sv('text', { x: x, y: y + (g.ge ? 2 : 10), 'text-anchor': an }); t.textContent = g.n; lg.appendChild(t);
      if (g.ge) { var t2 = sv('text', { x: x, y: y + 31, 'text-anchor': an, 'class': 'x5-lb-n' }); t2.textContent = '엔진 ' + g.ge; lg.appendChild(t2); }
      gl.appendChild(lg);
    });
    svg.appendChild(gs); svg.appendChild(gg); svg.appendChild(gl);
    box.textContent = ''; box.appendChild(svg);
    try { // 빈 바다를 잘라 지도를 크게
      var bb = gg.getBBox();
      if (bb.width > 100) {
        var pd = 16, vw = Math.ceil(bb.width + pd * 2 + 40), vh = Math.ceil(bb.height + pd * 2 + 12);
        svg.setAttribute('viewBox', [Math.floor(bb.x - pd), Math.floor(bb.y - pd), vw, vh].join(' '));
        box.style.aspectRatio = vw + ' / ' + vh;
      }
    } catch (e) { /* 그대로 */ }
  }

  /* ═════════ 2. 5극3특 성장엔진이란 ═════════ */
  function noticeCard(parent) { // 공고 원문: 게시글 + 첨부 PDF 3건(크기)
    var c = el('div', 'x5-doc'); parent.appendChild(c);
    var hd = el('div', 'x5-doc-hd'); c.appendChild(hd);
    var ic = el('i', 'x5-doc-ic'); ic.appendChild(icon('i-doc')); hd.appendChild(ic);
    var tx = el('div', 'x5-doc-tx'); hd.appendChild(tx);
    tx.appendChild(el('p', 'x5-doc-k', '원문 · 산업통상부 공고 제2026-690호 · 2026.11.6.'));
    var t = el('p', 'x5-doc-t'); t.appendChild(ext('5극3특 권역별 성장엔진 산업 선정 결과 공고', SRC.notice.u, SRC.notice.f)); tx.appendChild(t);
    var ps = el('div', 'x5-pdfs'); c.appendChild(ps);
    [['공고문', '선정 결과'], ['붙임1', '정의·핵심 품목'], ['붙임2', 'KSIC 코드']].forEach(function (x, i) {
      var p = PDF[i], f = document.createDocumentFragment();
      f.appendChild(el('span', 'x5-pdf-b', 'PDF'));
      var s = el('span', 'x5-pdf-t'); s.appendChild(el('b', null, x[0])); s.appendChild(el('small', null, x[1] + ' · ' + p.z)); f.appendChild(s);
      ps.appendChild(ext(f, p.u, SRC[p.k].f, 'x5-pdf'));
    });
    return c;
  }
  function buildGe(body, o) {
    var F = frame(body, 'gex', '정책 해설 · 5극3특 성장엔진', '5극3특 성장엔진이란', '권역별 성장엔진 25개 · 산업통상부 공고 제2026-690호(2026.11.6.)');
    var B = F.body, sec = F.sec, url = 'data/theme/ge_def.json';
    var hero = el('div', 'x5-hero'); B.appendChild(hero);
    var L = el('div', 'x5-def'); hero.appendChild(L);
    var lead = el('p', 'x5-lead');
    rich(lead, '5극3특 권역별로 **미래 성장동력이 될 산업**을 중앙정부와 지방정부가 협력해 고른 것입니다. 산업통상부가 [[공고|notice]]로 **명칭과 범위(정의·핵심품목·업종코드)**를 확정해, 관계 중앙행정기관·지방자치단체·공공기관이 성장엔진 정책을 세울 때 공통 기준으로 씁니다.');
    lead.appendChild(tag(['lmc', 'notice'])); L.appendChild(lead);
    var tw = el('div', 'x5-kpiw'); L.appendChild(tw);
    var ub = mfold(L, '핵심 내용 전체 보기(5건)'); ub.parentNode.style.setProperty('--mf', '240px');
    var ul = el('ul', 'x5-pts'); ub.appendChild(ul);
    [
      ['**선정 결과**: 초광역권(중부권·서남권·대경권·동남권) 4개씩, 특별자치도(전북·강원·제주) 3개씩 모두 **25개**', 'notice'],
      ['**선정 원칙**: 지방정부 수요에 최대한 부응하고 기업의 지방투자를 집중 조사, 권역 간 중복을 조정하고 산업 가치사슬을 연계', 'notice'],
      ['**AI산업**은 모든 산업의 기반 기술로서 모든 권역에 공통 적용', 'm0826'],
      ['**지원**: 재정·금융·세제·제도·기술·인재·인프라 7대 정책지원 패키지와 메가특구', 'm0826'],
      ['**변경**: 산업 여건 변화나 지방정부 요청이 있으면 중앙-지방정부 협의와 지방시대위원회 심의를 거쳐 다시 공고', 'notice']
    ].forEach(function (x) { var li = rich(el('li'), x[0]); li.appendChild(tag(x[1])); ul.appendChild(li); });
    var R = el('div', 'x5-side'); hero.appendChild(R);
    var cw = el('div', 'x5-crit-w'); R.appendChild(cw);
    var rh = el('p', 'x5-crit-h'); rh.appendChild(document.createTextNode('4대 선정 기준')); rh.appendChild(tag('notice')); cw.appendChild(rh);
    var cr = el('div', 'x5-crit'); cw.appendChild(cr);
    [['i-data', '기업의 투자계획'], ['i-region', '지방의 산업 여건'], ['i-chart', '미래 성장잠재력'], ['i-layers', '국가 산업정책과 정합성']].forEach(function (c, i) {
      var t = el('div', 'x5-c'); var ic = el('i'); ic.appendChild(icon(c[0])); t.appendChild(ic);
      var tx = el('div'); tx.appendChild(el('span', 'x5-c-n', '기준 ' + (i + 1))); tx.appendChild(el('b', null, c[1])); t.appendChild(tx); cr.appendChild(t);
    });
    noticeCard(R);

    // 선정에서 공고까지
    var ps = el('div', 'x5-sec'); B.appendChild(ps);
    head(ps, 'i-tree', '선정에서 공고까지', '중앙-지방정부 협의');
    var pb = mfold(ps, '선정 절차 전체 보기(6단계)');
    var st = el('ol', 'x5-steps'); pb.appendChild(st);
    [
      ['2025.9.', '지방정부 수요 제출', 'm0826'],
      ['2025.9.~2026.8.', '중앙-지방정부 100여 회 협의, 600여 개 기업·지역 전문가 의견 수렴', 'm0826'],
      ['2026.8.26.', '제10회 중앙지방협력회의(대통령 주재)에서 발표', 'm0826'],
      ['2026.9.1.', '지방시대위원회 심의·의결', 'notice'],
      ['2026.9.7.', '지방주도 성장엔진 협의회 출범, 육성계획 수립 가이드라인 발표', 'm0907'],
      ['2026.11.6.', '[[산업통상부 공고|notice]]: 명칭·범위 공식 확정·공표', 'notice']
    ].forEach(function (x, i, a) {
      var li = el('li', i === a.length - 1 ? 'on' : ''); li.appendChild(el('span', 'n', String(i + 1)));
      li.appendChild(el('span', 'd', x[0])); li.appendChild(rich(el('p', 'w'), x[1])); li.appendChild(chips(x[2])); st.appendChild(li);
    });
    var pn = el('p', 'x5-note'); pn.appendChild(icon('i-info'));
    pn.appendChild(document.createTextNode('정부는 발표 때 2026년 중 지방정부 주도로 권역별 성장엔진 육성계획을 마련한다고 밝혔고, 산업통상부는 협의회에서 육성계획에 앵커기업 투자계획, 7대 정책지원 패키지 활용 방안, 지방정부 자체 투자 지원방안, 산업거점 조성·정주여건 개선 과제가 담긴다고 밝혔습니다. '));
    pn.appendChild(tag(['m0826', 'm0907'])); pb.appendChild(pn);

    // 권역 → 성장엔진 → 핵심 품목(흐름도)
    var bs = el('div', 'x5-sec'); B.appendChild(bs);
    head(bs, 'i-grid', '권역 → 성장엔진 → 핵심 품목', '엔진을 누르면 공고 붙임1의 정의와 핵심 품목이 나옵니다. 권역은 색이 잘 구별되도록 서남권·중부권·대경권·동남권·전북·강원·제주 순으로 놓았습니다(공고 본문 순서와 다름)');
    var fb = mfold(bs, '성장엔진 25개 전체 보기');
    var board = el('div', 'x5-board'); fb.appendChild(board);
    var rb = el('div', 'x5-read'); bs.appendChild(rb);
    var nb = el('p', 'x5-bnote'); bs.appendChild(nb);
    var fill = function (D) {
      var items = 0, n = 0; D.regions.forEach(function (r) { r.engines.forEach(function (e) { n++; items += e.items.length; }); });
      var nk = D.regions.filter(function (r) { return r.kind !== '특별자치도'; }).length;
      tw.textContent = '';
      tiles(tw, [[n, '성장엔진', D.regions.length + '개 권역에 지정'], [D.regions.length, '권역', '초광역권 ' + nk + ' · 특별자치도 ' + (D.regions.length - nk)], [items, '핵심 품목 분야', '공고 붙임1'], [D.meta.ksic.unique, '고유 업종코드', '붙임2 · 엔진-업종 ' + D.meta.ksic.pairs + '쌍']]);
      drawFlow(board, D, o || {}, sec); boardRead(sec, rb, D);
      nb.textContent = ''; rich(nb, '엔진 이름은 [[공고 본문|att0]] 선정 결과 표 기준([[붙임1|att1]] 제목 표기가 다른 엔진: 고부가 바이오의약·소재 → 붙임1 ‘고부가 바이오·의약’). 업종 수는 [[붙임2|att2]] 업종코드(KSIC 세세분류) 개수입니다. 권역 구호는 [[2026.8.26. 발표 자료|m0826]]의 문구입니다.');
    };
    if (J[url]) fill(J[url]);
    else { board.appendChild(el('p', 'note', '성장엔진 정의를 불러오는 중…')); getJ(url).then(fill).catch(function () { board.textContent = ''; board.appendChild(el('p', 'note', '성장엔진 정의를 불러오지 못했습니다.')); }); }

    // 업종코드와 집적도
    var ks = el('div', 'x5-sec'); B.appendChild(ks);
    head(ks, 'i-formula', '업종코드로 권역의 집적도를 재는 방법', '이 화면 그래프의 계산 순서');
    var kb = mfold(ks, '계산 순서 전체 보기(4단계)');
    var fl = el('ol', 'x5-flow'); kb.appendChild(fl);
    var K = (J[url] && J[url].meta.ksic) || { raw_rows: 437, pairs: 436, unique: 200, mfg: 154, other: 46 };
    var y = o && o.y ? o.y + '년' : '최근 연도';
    [
      ['[[공고 붙임2|att2]]', '엔진별 업종코드', '한국표준산업분류(제11차) 세세분류 5자리 · 원문 ' + K.raw_rows + '행(같은 엔진 안 중복 1건을 빼면 ' + K.pairs + '개) · 고유 업종 ' + K.unique + '개(제조업 ' + K.mfg + '개, 그 밖의 업종 ' + K.other + '개)'],
      ['전국사업체조사', '시·도 × 업종 종사자', '국가데이터처, ' + y + ' · 같은 제11차 분류 세세분류'],
      ['권역 합계', '소속 시·도를 더함', '엔진 업종 코드의 종사자를 더함 · 비공개(X) 업종은 빼고 더함'],
      ['입지계수', '전국 평균과 견줌', '1보다 크면 그 권역 일자리 가운데 엔진 업종 비중이 전국 평균보다 높음']
    ].forEach(function (x, i) {
      var li = el('li', 'x5-f'); li.appendChild(rich(el('span', 'k'), (i + 1) + ' · ' + x[0])); li.appendChild(el('b', null, x[1])); li.appendChild(el('span', 'v', x[2])); fl.appendChild(li);
    });
    var fm = el('div', 'x5-formula'); kb.appendChild(fm);
    fm.appendChild(el('span', 'x5-fm-l', '입지계수 ='));
    var fr = el('span', 'x5-frac'); fr.appendChild(el('span', 'u', '권역의 엔진 업종 종사자 ÷ 권역 전체 종사자')); fr.appendChild(el('span', 'o', '전국의 엔진 업종 종사자 ÷ 전국 전체 종사자')); fm.appendChild(fr);
    var kn = el('p', 'x5-note'); kn.appendChild(icon('i-info'));
    rich(kn, '업종코드는 [[공고 붙임2|att2]]를 그대로 썼습니다. 엔진 업종에는 제조업 말고도 연구개발·소프트웨어·서비스 업종이 들어 있고, 한 업종이 여러 권역의 엔진에 함께 들어가기도 합니다. 성장엔진은 권역 단위로 지정되어 같은 권역의 시·도는 같은 업종코드 목록을 씁니다. ');
    kn.appendChild(tag(['notice', 'est'])); kb.appendChild(kn);

    // 자세히: 7대 정책지원 패키지와 메가특구
    var m1 = more(B, '7대 정책지원 패키지와 메가특구');
    var PK = [['재정', '특별보조금 신설, 투자보조금 우대 등'], ['금융', '국민성장펀드·지역성장펀드 투자우대'], ['세제', '기업·근로자 대상 지방 우대세제 지원'], ['제도', '인허가 신속처리, 기업투자 원스톱 지원'], ['인재', '성장엔진 브랜드단과대·융합연구원 신설'], ['기술', '지역자율형 R&D, AX사업 우선지원'], ['인프라', '신규 국가산단, M.AX클러스터, RE100산단']];
    var tb = el('table', 'x5-tb'); var cap = el('caption', null, '성장엔진 7대 정책지원 패키지 주요 지원내용'); tb.appendChild(cap);
    var th = el('thead'); var tr0 = el('tr'); tr0.appendChild(el('th', null, '분야')); tr0.appendChild(el('th', null, '주요 지원 내용')); th.appendChild(tr0); tb.appendChild(th);
    var tbd = el('tbody'); PK.forEach(function (r) { var tr = el('tr'); tr.appendChild(el('th', null, r[0])); tr.appendChild(el('td', null, r[1])); tbd.appendChild(tr); }); tb.appendChild(tbd);
    var tww = el('div', 'x5-tbw'); tww.appendChild(tb); m1.appendChild(tww);
    var mf = el('div', 'x5-foot'); m1.appendChild(mf);
    var ms = el('p', 'src', '자료: '); ms.appendChild(ext(SRC.m0907.f, SRC.m0907.u, null, 'x5-x x5-xl')); ms.appendChild(document.createTextNode('.')); mf.appendChild(ms);
    csvBtn(mf, '성장엔진_7대_정책지원_패키지', ['분야', '주요 지원 내용', '출처'], function () { return PK.map(function (r) { return [r[0], r[1], SRC.m0907.f]; }); });
    var mz = el('p', 'x5-p');
    mz.appendChild(document.createTextNode('메가특구: 성장엔진과 연계하여 기업과 지역의 참여 아래 광범위한 규제특례(메뉴판식 규제특례, 수요응답형 규제유예, 규제샌드박스 강화)를 부여하고 정책 패키지를 지원하는 제도로 발표되었습니다. 정부는 발표 때 국회와 협력하여 법안을 추진한다고 밝혔습니다. '));
    mz.appendChild(tag('m0826')); m1.appendChild(mz);

    // 자세히: 지역주력산업과의 관계
    var m2 = more(B, '지역주력산업과 무엇이 다른가');
    var dl = el('dl', 'x5-dl'); m2.appendChild(dl);
    [
      ['성장엔진', '산업통상부가 5극3특 권역 단위로 [[공고|notice]]한 산업(권역별 3~4개, 모두 25개). 정의·핵심품목·업종코드로 범위가 정해짐', 'notice'],
      ['지역주력산업', '중소벤처기업부가 지역 중소기업 육성을 위해 시·도별로 정해 운영하는 산업. [[2023년 개편|sme]] 때 기존 48개를 주축산업 41개와 미래 신산업 19개로 나눔', 'sme']
    ].forEach(function (r) { dl.appendChild(el('dt', null, r[0])); var dd = rich(el('dd'), r[1] + ' '); dd.appendChild(tag(r[2])); dl.appendChild(dd); });
    var jl = el('p', 'x5-p'); var ja = el('a', 'x5-lnk', '시·도별 지역주력산업 개편 결과 화면 보기 →'); ja.href = '#analysis/theme/jr65'; jl.appendChild(ja); m2.appendChild(jl);

    // 출처·CSV
    var f = sources(B, ['lmc', 'm0826', 'm0907', 'notice', 'sme', 'est']);
    var cb = el('div', 'x5-csv'); f.appendChild(cb);
    csvBtn(cb, '성장엔진_25개_정의_핵심품목', ['권역', '구분', '성장엔진(공고 본문)', '붙임1 표기', '정의', '핵심품목 분야', '예시 품목', '업종코드 수(붙임2)', '출처', '원문 주소'], function () {
      var D = J[url], rows = []; if (!D) return rows;
      D.regions.forEach(function (r) { r.engines.forEach(function (e) { e.items.forEach(function (it) { rows.push([r.name, r.kind, e.n, e.n1 || e.n, e.def, it[0], it[1], e.k, SRC.notice.f, SRC.notice.u]); }); }); });
      return rows;
    }).textContent = 'CSV 성장엔진 25개(정의·핵심품목)';
    return sec;
  }

  /* ───── 흐름도: 권역(왼쪽) ─ 띠 ─ 성장엔진(가운데) ─ 띠 ─ 고른 엔진의 정의·핵심 품목(오른쪽, 넓은 화면) ───── */
  function drawFlow(board, D, o, sec) {
    board.textContent = '';
    var regs = GORD.map(function (n) { return D.regions.filter(function (r) { return r.name === n; })[0]; }).filter(Boolean);
    D.regions.forEach(function (r) { if (regs.indexOf(r) < 0) regs.push(r); });
    var cur = null; regs.forEach(function (r) { if (o.sid && r.sido.indexOf(o.sid) >= 0) cur = r.name; });
    var all = []; regs.forEach(function (r) { r.engines.forEach(function (e) { all.push({ r: r, e: e }); }); });
    if (!SEL || !all.some(function (x) { return x.e.id === SEL; })) SEL = (all.filter(function (x) { return x.r.name === cur; })[0] || all[0]).e.id;
    function find(id) { return all.filter(function (x) { return x.e.id === id; })[0]; }

    var fw = el('div', 'x5-fw'); board.appendChild(fw);
    var hd = el('div', 'x5-fhd'); hd.setAttribute('aria-hidden', 'true'); fw.appendChild(hd);
    hd.appendChild(el('span', 'a', '권역 ' + regs.length)); hd.appendChild(el('span', 'b', '성장엔진 ' + all.length));
    var fl = el('div', 'x5-fl'); fw.appendChild(fl);
    var con = sv('svg', { 'class': 'x5-fc', 'aria-hidden': 'true' }); fw.appendChild(con);
    var side = el('div', 'x5-fs'); fw.appendChild(side);
    var det = el('div', 'x5-fd'); det.id = 'x5-fd'; det.setAttribute('role', 'region'); det.setAttribute('aria-label', '고른 성장엔진의 정의와 핵심 품목'); det.setAttribute('aria-live', 'polite');
    var rows = [], btns = [];

    regs.forEach(function (r) {
      var sp = r.kind === '특별자치도';
      var row = el('section', 'x5-fr' + (sp ? ' sp' : '') + (r.name === cur ? ' is-cur' : '')); row.style.setProperty('--c', geVar(r.name));
      row.setAttribute('aria-label', r.name + '(' + r.kind + ') 성장엔진 ' + r.engines.length + '개');
      var nd = el('div', 'x5-fn'); row.appendChild(nd);
      var nt = el('div', 'x5-fn-t'); nt.appendChild(el('b', null, r.name)); nt.appendChild(el('span', 'x5-tag', r.kind)); nd.appendChild(nt);
      if (r.name === cur) nd.appendChild(el('span', 'x5-tag cur', '고른 시·도의 권역'));
      nd.appendChild(el('p', 'x5-fn-s', '‘' + r.slogan + '’'));
      nd.appendChild(el('p', 'x5-fn-m', '엔진 ' + r.engines.length + '개 · 고유 업종 ' + r.uniq + '개'));
      var rb = sv('svg', { 'class': 'x5-rb', 'aria-hidden': 'true' }); row.appendChild(rb);
      var es = el('ul', 'x5-fe'); row.appendChild(es);
      r.engines.forEach(function (e) {
        var li = el('li'); var b = el('button', 'x5-eb'); b.type = 'button'; b.setAttribute('data-id', e.id); b.setAttribute('aria-controls', 'x5-fd');
        b.appendChild(glyph(e.id));
        var nm = el('span', 'x5-eb-n'); nm.appendChild(el('b', null, e.n)); nm.appendChild(el('small', null, '품목 ' + e.items.length + ' · 업종 ' + e.k)); b.appendChild(nm);
        b.appendChild(el('i', 'x5-eb-c'));
        b.addEventListener('click', function () {
          if (fw.classList.contains('is-wide')) { SEL = e.id; NOPEN = true; }
          else if (SEL === e.id && NOPEN) NOPEN = false; else { SEL = e.id; NOPEN = true; }
          place(true);
        });
        b.addEventListener('mouseenter', function () { hov(e.id, true); }); b.addEventListener('mouseleave', function () { hov(e.id, false); });
        b.addEventListener('focus', function () { hov(e.id, true); }); b.addEventListener('blur', function () { hov(e.id, false); });
        li.appendChild(b); es.appendChild(li); btns.push(b);
      });
      fl.appendChild(row); rows.push({ row: row, nd: nd, rb: rb, es: es, r: r });
    });

    function hov(id, on) { var p = fw.querySelector('.x5-rb path[data-id="' + id + '"]'); if (p) p.classList.toggle('hv', on); }
    function fillDet() {
      var x = find(SEL), r = x.r, e = x.e;
      det.textContent = ''; det.style.setProperty('--c', geVar(r.name)); fw.style.setProperty('--c', geVar(r.name));
      var h = el('div', 'x5-fd-h'); det.appendChild(h);
      h.appendChild(glyph(e.id, 'lg'));
      var ht = el('div', 'x5-fd-ht'); h.appendChild(ht);
      var rt = el('p', 'x5-fd-r'); var sw = el('i', 'x5-sw' + (r.kind === '특별자치도' ? ' sp' : '')); sw.style.setProperty('--c', geVar(r.name)); rt.appendChild(sw); rt.appendChild(document.createTextNode(r.name + ' · ' + r.kind)); ht.appendChild(rt);
      ht.appendChild(el('h5', null, e.n));
      if (e.n1) ht.appendChild(el('p', 'x5-fd-a', '붙임1 표기 ‘' + e.n1 + '’'));
      var dd = el('div', 'x5-fd-d'); det.appendChild(dd);
      dd.appendChild(el('span', 'x5-fd-k', '정의'));
      dd.appendChild(el('p', null, e.def.replace(/\s*▲/g, ' ').replace(/^\s+/, '')));
      det.appendChild(el('span', 'x5-fd-k', '핵심 품목 ' + e.items.length + '개 분야'));
      var il = el('ol', 'x5-fd-i'); det.appendChild(il);
      e.items.forEach(function (it, i) { var li = el('li'); li.appendChild(el('span', 'n', String(i + 1))); var t = el('div'); t.appendChild(el('b', null, it[0])); t.appendChild(el('span', null, it[1])); li.appendChild(t); il.appendChild(li); });
      var lk = el('div', 'x5-fd-l'); det.appendChild(lk);
      var a = el('a', 'x5-lnk x5-fd-go', '이 엔진의 업종 통계 보기 →'); a.href = '#analysis/theme/ge/' + e.id + '/' + r.sido[0]; lk.appendChild(a);
      var cs = el('p', 'x5-cs'); cs.appendChild(ext('붙임1 정의·품목', SRC.att1.u, SRC.att1.f, 'x5-chip')); cs.appendChild(ext('붙임2 업종코드 ' + e.k + '개', SRC.att2.u, SRC.att2.f, 'x5-chip')); lk.appendChild(cs);
    }
    function place(user) {
      var wide = fw.clientWidth >= 880, x = find(SEL);
      fw.classList.toggle('is-wide', wide);
      var show = wide || NOPEN;
      btns.forEach(function (b) { var on = b.getAttribute('data-id') === SEL; b.classList.toggle('on', on && show); b.setAttribute('aria-expanded', on && show ? 'true' : 'false'); });
      if (show) {
        fillDet();
        if (wide) { if (det.parentNode !== side) side.appendChild(det); }
        else { var b0 = btns.filter(function (b) { return b.getAttribute('data-id') === SEL; })[0]; if (det.parentNode !== b0.parentNode) b0.parentNode.appendChild(det); }
      } else if (det.parentNode) det.parentNode.removeChild(det);
      draw();
      if (user && !wide && show) { var bb = det.getBoundingClientRect(); if (bb.bottom > window.innerHeight) det.scrollIntoView({ block: 'nearest', behavior: RM ? 'auto' : 'smooth' }); }
      return x;
    }
    function rib(x0, y0, t0, x1, y1, t1) {
      var m = (x0 + x1) / 2;
      return 'M' + x0 + ' ' + (y0 - t0 / 2) + 'C' + m + ' ' + (y0 - t0 / 2) + ' ' + m + ' ' + (y1 - t1 / 2) + ' ' + x1 + ' ' + (y1 - t1 / 2) +
        'L' + x1 + ' ' + (y1 + t1 / 2) + 'C' + m + ' ' + (y1 + t1 / 2) + ' ' + m + ' ' + (y0 + t0 / 2) + ' ' + x0 + ' ' + (y0 + t0 / 2) + 'Z';
    }
    function draw() {
      rows.forEach(function (R) {
        var svg = R.rb, W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
        var top = svg.getBoundingClientRect().top, nb = R.nd.getBoundingClientRect(), nT = nb.top - top, nH = nb.height;
        var bs = R.es.querySelectorAll('.x5-eb'), n = bs.length;
        svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.textContent = '';
        Array.prototype.forEach.call(bs, function (b, i) {
          var r = b.getBoundingClientRect(), y1 = r.top - top + r.height / 2, y0 = nT + (i + 0.5) * nH / n;
          var t0 = Math.max(6, Math.min(nH / n - 8, 20)), t1 = Math.max(6, Math.min(r.height - 14, 14));
          var p = sv('path', { d: rib(0, y0, t0, W, y1, t1), 'data-id': b.getAttribute('data-id') });
          if (b.classList.contains('on')) p.setAttribute('class', 'on');
          svg.appendChild(p);
        });
      });
      // 고른 엔진 → 정의·핵심 품목 판(넓은 화면)
      con.textContent = '';
      if (!fw.classList.contains('is-wide')) { det.style.transform = ''; return; }
      var b = btns.filter(function (x) { return x.getAttribute('data-id') === SEL; })[0]; if (!b) return;
      var fwr = fw.getBoundingClientRect(), flr = fl.getBoundingClientRect(), br = b.getBoundingClientRect();
      var mid = br.top - flr.top + br.height / 2, dh = det.offsetHeight, fh = fl.offsetHeight;
      var off = Math.max(0, Math.min(mid - 56, fh - dh)); det.style.transform = 'translateY(' + Math.round(off) + 'px)';
      var cr = con.getBoundingClientRect(), W2 = cr.width, H2 = cr.height; if (!W2 || !H2) return;
      con.setAttribute('viewBox', '0 0 ' + W2 + ' ' + H2);
      var y0 = br.top - cr.top + br.height / 2, dt = flr.top - cr.top + off;
      var p2 = sv('path', { d: rib(0, y0, Math.min(br.height - 10, 16), W2, dt + Math.min(dh, 160) / 2 + 12, Math.min(dh, 160) - 24) }); con.appendChild(p2);
    }
    var raf = 0; function later() { if (raf) cancelAnimationFrame(raf); raf = requestAnimationFrame(function () { raf = 0; place(false); }); }
    if (window.ResizeObserver) { var ro = new ResizeObserver(later); ro.observe(fw); } else window.addEventListener('resize', later);
    sec.addEventListener('x5open', later);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
    place(false);
  }
  function boardRead(sec, into, D) {
    var all = [], n3 = [];
    var jo = window.GBR ? window.GBR.jo : function (w, a) { return w + a; };
    D.regions.forEach(function (r) { r.engines.forEach(function (e) { all.push({ r: r.name, n: e.n, k: e.k, i: e.items.length }); if (e.items.length !== 4) n3.push({ r: r.name, n: e.n }); }); });
    var n3t = '';
    if (n3.length) {
      var same = n3.every(function (x) { return x.r === n3[0].r; });
      var nm = n3.map(function (x) { return same ? x.n : x.r + ' ' + x.n; });
      n3t = (same ? n3[0].r + '의 ' : '') + (nm.length === 2 ? jo(nm[0], '과', '와') + ' ' + nm[1] : nm.join(', '));
      n3t = jo(n3t, '은', '는');
    }
    var items = all.reduce(function (t, x) { return t + x.i; }, 0);
    var mx = all.slice().sort(function (a, b) { return b.k - a.k; })[0], mn = all.slice().sort(function (a, b) { return a.k - b.k; })[0];
    var ru = D.regions.map(function (r) { return { n: r.name, v: r.uniq }; }).sort(function (a, b) { return b.v - a.v; });
    var lines = [
      '25개 엔진의 핵심 품목 분야는 모두 **' + items + '개**' + (n3.length ? '이며, ' + n3t + ' 3개씩, 나머지 ' + (all.length - n3.length) + '개 엔진은 4개씩' : ''),
      '업종코드가 가장 많은 엔진은 ' + mx.r + ' ' + mx.n + '(' + mx.k + '개), 가장 적은 엔진은 ' + mn.r + ' ' + mn.n + '(' + mn.k + '개)',
      '권역별 고유 업종코드는 ' + ru.slice(0, 3).map(function (x) { return x.n + '(' + x.v + '개)'; }).join(', ') + ' 순으로 많고, 가장 적은 곳은 ' + ru[ru.length - 1].n + '(' + ru[ru.length - 1].v + '개)'
    ];
    readBox(sec, into, lines);
  }

  /* ───── 다른 화면 출처 줄: 공고 이름을 원문으로(explore.js src()) ───── */
  var LINKS = [
    [/공고 제2026-690호/, 'notice'],
    [/붙임2 성장엔진 산업별 KSIC 코드/, 'att2']
  ];
  function link(p) {
    if (!p || !p.childNodes) return p;
    var hit = false;
    Array.prototype.slice.call(p.childNodes).forEach(function (nd) {
      if (nd.nodeType !== 3) return;
      var t = nd.nodeValue, frag = null;
      for (;;) {
        var best = null;
        LINKS.forEach(function (L) { var m = L[0].exec(t); if (m && (!best || m.index < best.m.index)) best = { m: m, k: L[1] }; });
        if (!best) break;
        frag = frag || document.createDocumentFragment();
        if (best.m.index) frag.appendChild(document.createTextNode(t.slice(0, best.m.index)));
        frag.appendChild(ext(best.m[0], SRC[best.k].u, SRC[best.k].f, 'x5-x'));
        t = t.slice(best.m.index + best.m[0].length);
      }
      if (frag) { if (t) frag.appendChild(document.createTextNode(t)); p.replaceChild(frag, nd); hit = true; }
    });
    if (hit) css();
    return p;
  }

  /* ───── 모양(사이트 색 변수만 사용: 밝게·어둡게 모두) ───── */
  var CSS_DONE = false;
  function css() {
    if (CSS_DONE) return; CSS_DONE = true;
    var s = document.createElement('style'); s.id = 'x5-css';
    s.textContent = [
      /* 원문 연결(이 모듈 밖 출처 줄에도 씀) */
      '.x5-x{color:inherit;text-decoration:underline;text-decoration-style:dotted;text-decoration-thickness:1px;text-decoration-color:color-mix(in srgb,currentColor 38%,transparent);text-underline-offset:3px;border-radius:3px;overflow-wrap:anywhere;transition:color .15s,text-decoration-color .15s}',
      '.x5-x:hover{color:var(--accent);text-decoration-style:solid;text-decoration-color:currentColor}',
      '.x5-x:focus-visible,.x5-chip:focus-visible,.x5-pdf:focus-visible,.x5-sd:focus-visible,.x5-eb:focus-visible,.x5-mf-t:focus-visible{outline:2px solid var(--accent);outline-offset:2px}',
      '.x5-xa{display:inline-block;width:.72em;height:.72em;margin:0 0 0 .14em;vertical-align:.02em;fill:none;stroke:var(--accent);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;flex:none}',
      '.x5-xs{text-decoration-color:transparent}.x5-xs:hover{text-decoration-color:currentColor}',
      '.x5-xl{color:inherit}',
      '.x5{--x5-sh:rgba(14,38,58,.20);position:relative;overflow:hidden;display:grid;gap:22px;margin:4px 0 20px;padding:24px 26px 18px;border-radius:20px;border:1px solid color-mix(in srgb,var(--accent) 22%,var(--line));background:radial-gradient(110% 80% at 0% 0%,color-mix(in srgb,var(--accent) 12%,transparent),transparent 58%),radial-gradient(70% 60% at 100% 0%,color-mix(in srgb,var(--g-3) 7%,transparent),transparent 60%),linear-gradient(var(--surface),var(--surface));box-shadow:0 1px 0 var(--nav-hl) inset,0 22px 48px -30px color-mix(in srgb,var(--accent) 65%,transparent);min-width:0}',
      '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .x5{--x5-sh:rgba(0,0,0,.6);--rb-o:.42}}:root[data-theme="dark"] .x5{--x5-sh:rgba(0,0,0,.6);--rb-o:.42}',
      '.x5::before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.45;background-image:linear-gradient(color-mix(in srgb,var(--line) 55%,transparent) 1px,transparent 1px),linear-gradient(90deg,color-mix(in srgb,var(--line) 55%,transparent) 1px,transparent 1px);background-size:28px 28px;-webkit-mask-image:linear-gradient(120deg,#000 0%,transparent 42%);mask-image:linear-gradient(120deg,#000 0%,transparent 42%)}',
      '.x5>*{position:relative;min-width:0}',
      '.x5 .x5-ic{width:16px;height:16px;flex:none}',
      '.x5-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}',
      '.x5-ttl{min-width:0}',
      '.x5-eye{margin:0 0 4px;display:flex;align-items:center;gap:6px;font-size:0.8125rem;font-weight:700;letter-spacing:.04em;color:var(--accent)}',
      '.x5-eye .x5-ic{width:14px;height:14px}',
      '.x5-top h3{margin:0;font-family:var(--f-display);font-size:clamp(1.35rem,2.5vw,1.7rem);line-height:1.3;letter-spacing:-.01em}',
      '.x5-mini{display:none;margin:4px 0 0;font-size:.85rem;color:var(--muted)}',
      '.x5.is-fold{gap:0;padding-bottom:16px}.x5.is-fold .x5-body{display:none}.x5.is-fold .x5-mini{display:block}',
      '.x5-fold{flex:none;font:inherit;font-size:0.8125rem;font-weight:600;color:var(--accent);background:var(--surface);border:1px solid var(--line);border-radius:999px;padding:6px 14px;cursor:pointer;white-space:nowrap;box-shadow:var(--shadow)}',
      '.x5-fold:hover{border-color:var(--accent)}.x5-fold:focus-visible,.x5 a:focus-visible,.x5 summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}',
      '.x5-body{display:grid;gap:26px;min-width:0}',
      '.x5-hero{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:28px;align-items:start}',
      '.x5-hero3{grid-template-columns:minmax(0,1fr) minmax(0,1.02fr);grid-template-areas:"a m" "b m";row-gap:18px}.x5-hero3 .x5-ha{grid-area:a}.x5-hero3 .x5-hb{grid-area:b;display:grid;gap:16px;align-content:start}.x5-hero3 .x5-map{grid-area:m;align-self:center}',
      '.x5-lead{margin:0 0 16px;font-size:1.02rem;line-height:1.75;text-wrap:pretty}',
      '.x5-s{display:inline;margin-left:6px;font-size:0.8125rem;font-weight:500;color:var(--muted);white-space:normal}',
      /* 숫자 타일(올라가는 숫자) */
      '.x5-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0 0 16px}',
      '.x5-kpi{position:relative;overflow:hidden;display:grid;gap:2px;align-content:start;padding:13px 14px 12px;border-radius:14px;background:linear-gradient(160deg,color-mix(in srgb,var(--accent) 9%,var(--surface)) 0%,var(--surface) 70%);border:1px solid color-mix(in srgb,var(--accent) 16%,var(--line));box-shadow:var(--shadow);min-width:0}',
      '.x5-kpi b{font-family:var(--f-display);font-size:2.05rem;font-weight:700;line-height:1.05;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--accent)}',
      '.x5-kpi-l{font-size:.84rem;font-weight:700;margin-top:2px}.x5-kpi small{font-size:0.8125rem;color:var(--muted);line-height:1.45}',
      '.x5-kpiw:empty{min-height:96px}.x5-kpiw .x5-kpis{margin-bottom:16px}',
      '.x5-pts{margin:0;padding:0;list-style:none;display:grid;gap:9px}',
      '.x5-pts li,.x5-note,.x5-band p,.x5-dl dd,.x5-fd-d p,.x5-p,.x5-steps .w,.x5-f .v,.x5-bnote,.x5-lead{text-wrap:pretty}',
      '.x5-pts li{position:relative;padding-left:16px;font-size:.9rem;line-height:1.65}',
      '.x5-pts li::before{content:"";position:absolute;left:0;top:.62em;width:7px;height:7px;border-radius:2px;background:var(--accent)}',
      /* 원문 바로가기 */
      '.x5-shelf{display:grid;gap:8px}.x5-shelf-h{margin:0;font-size:0.8125rem;font-weight:700;color:var(--muted);letter-spacing:.02em}',
      '.x5-shelf-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}',
      '.x5-sd{position:relative;display:grid;grid-template-columns:30px minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:var(--ink);text-decoration:none;box-shadow:var(--shadow);transition:transform .15s ease,box-shadow .15s ease,border-color .15s ease;min-width:0}',
      '.x5-sd:hover{transform:translateY(-2px);box-shadow:var(--shadow-lift);border-color:color-mix(in srgb,var(--accent) 45%,var(--line))}.x5-sd:hover b{text-decoration:underline;text-underline-offset:3px}',
      '.x5-doc-ic{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)}.x5 .x5-doc-ic .x5-ic{width:17px;height:17px}',
      '.x5-shelf-t{display:grid;gap:1px;min-width:0}.x5-shelf-t b{font-size:.84rem;line-height:1.4}.x5-shelf-t small{font-size:0.8125rem;color:var(--muted)}',
      '.x5-sd>.x5-xa{width:11px;height:11px;align-self:start;margin-top:3px}',
      /* 지도: 입체 판 + 떠오름 + 차례로 나타남 */
      '.x5-map{margin:0;display:grid;gap:10px;justify-items:center;min-width:0}',
      '.x5-mapbox{width:100%;max-width:470px;aspect-ratio:820/1000}.x5-mapbox svg{display:block;width:100%;height:100%;overflow:visible}',
      '.x5-slab{filter:drop-shadow(0 16px 18px var(--x5-sh))}.x5-slab path{stroke:color-mix(in srgb,var(--ink) 25%,transparent);stroke-width:1}',
      '.x5-rg{cursor:pointer;outline:none;transition:transform .24s cubic-bezier(.2,.8,.2,1),filter .24s}',
      '.x5-rg.is-up{transform:translateY(-14px);filter:drop-shadow(0 14px 10px var(--x5-sh))}',
      '.x5-rg:focus-visible .x5-top{stroke:var(--ink);stroke-width:4}',
      '.x5-top{stroke:var(--surface);stroke-width:2.5;stroke-linejoin:round}',
      '.x5-rg .x5-hp{pointer-events:none}.x5-hl{fill:var(--surface);opacity:.42}',
      '.x5-sb{fill:none;stroke:var(--surface);stroke-width:1.2;opacity:.65;pointer-events:none}',
      '.x5-ml text{font-family:var(--f-body);font-weight:700;font-size:33px;fill:var(--ink);paint-order:stroke;stroke:var(--surface);stroke-width:8px;stroke-linejoin:round;pointer-events:none}',
      '.x5-ml text.x5-lb-n{font-size:25px;font-weight:600;fill:var(--muted);stroke-width:7px}',
      '.x5-lb{transition:transform .24s cubic-bezier(.2,.8,.2,1)}.x5-lb.up{transform:translateY(-14px)}',
      '.x5-rv{animation:x5rise .7s cubic-bezier(.2,.8,.2,1) both}.x5-rv.in{animation:none}.x5-slab{animation:x5fade .9s .1s ease both}.x5-ml{animation:x5fade .5s .75s ease both}',
      '@keyframes x5rise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}@keyframes x5fade{from{opacity:0}to{opacity:1}}',
      '.x5-leg{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 14px;font-size:0.8125rem;color:var(--muted)}.x5-leg span{display:inline-flex;align-items:center}',
      '.x5-leg-n{flex-basis:100%;justify-content:center;font-size:0.8125rem;text-align:center}',
      '.x5-sw{display:inline-block;flex:none;width:14px;height:14px;border-radius:4px;margin-right:6px;background:var(--c)}',
      '.x5-sw.sp{background:repeating-linear-gradient(45deg,var(--c) 0 3px,color-mix(in srgb,var(--c) 45%,var(--surface)) 3px 6px)}',
      '.x5-sec{display:grid;gap:12px;min-width:0}',
      '.x5-h{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-size:1.02rem;font-weight:700}.x5-h .x5-ic{color:var(--accent)}',
      '.x5-h small{font-size:0.8125rem;font-weight:500;color:var(--muted)}',
      /* 권역 카드 */
      '.x5-grp{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}',
      '.x5-g{position:relative;overflow:hidden;display:grid;gap:3px;align-content:start;padding:12px 12px 12px 18px;border-radius:13px;border:1px solid var(--line);background:linear-gradient(135deg,color-mix(in srgb,var(--c) 7%,var(--surface)),var(--surface) 60%);color:var(--ink);text-decoration:none;box-shadow:var(--shadow);min-width:0;transition:transform .15s ease,box-shadow .15s ease,border-color .15s ease}',
      '.x5-g::before{content:"";position:absolute;left:0;top:0;bottom:0;width:6px;background:var(--c)}',
      '.x5-g.sp::before{background:repeating-linear-gradient(45deg,var(--c) 0 3px,color-mix(in srgb,var(--c) 45%,var(--surface)) 3px 6px)}',
      '.x5-g:hover{transform:translateY(-2px);box-shadow:var(--shadow-lift);border-color:color-mix(in srgb,var(--c) 55%,var(--line))}',
      '.x5-g-h{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}.x5-g-h b{font-size:1.02rem}',
      '.x5-tag{flex:none;font-size:0.8125rem;font-weight:700;line-height:1.5;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--c,var(--accent)) 18%,var(--surface));color:var(--ink);white-space:nowrap}',
      '.x5-tag.cur{background:var(--accent);color:var(--surface)}',
      '.x5-g-m{font-size:.88rem;font-weight:600}.x5-g-e{font-size:0.8125rem;color:var(--muted)}.x5-g-n{font-size:0.8125rem;font-weight:600;color:var(--ochre)}',
      '.x5-note{margin:0;display:block;padding:10px 14px 10px 36px;position:relative;border-radius:10px;background:color-mix(in srgb,var(--bg) 60%,var(--surface));border:1px dashed var(--line);font-size:.84rem;line-height:1.65;color:var(--muted)}',
      '.x5-note>.x5-ic{position:absolute;left:12px;top:12px;color:var(--accent)}',
      '.x5-note b{color:var(--ink)}',
      /* 원문 보기 단추 */
      '.x5-cs{margin:6px 0 0;display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px}',
      '.x5-chip{display:inline-flex;align-items:center;gap:2px;font-size:0.8125rem;font-weight:700;line-height:1;padding:4px 7px 4px 8px;border-radius:999px;border:1px solid color-mix(in srgb,var(--accent) 34%,var(--line));background:color-mix(in srgb,var(--accent) 7%,var(--surface));color:var(--accent);text-decoration:none;white-space:nowrap;transition:background .15s,border-color .15s}',
      '.x5-chip:hover{background:var(--accent-soft);border-color:var(--accent);text-decoration:underline;text-underline-offset:2px}.x5-chip .x5-xa{margin-left:2px}',
      '.x5-cs-s{font-size:0.8125rem;color:var(--muted)}',
      /* 추진 경과: 시대 띠 */
      '.x5-era{display:grid;grid-template-columns:3fr 3fr 3fr 2.1fr;gap:12px;align-items:stretch}',
      '.x5-band{display:grid;grid-template-rows:auto 1fr;gap:8px;min-width:0}',
      '.x5-band-h{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:38px;padding:6px 26px 6px 24px;background:linear-gradient(90deg,color-mix(in srgb,var(--c) 22%,var(--surface)),color-mix(in srgb,var(--c) 12%,var(--surface)));clip-path:polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%,14px 50%)}',
      '.x5-band:first-child .x5-band-h{padding-left:12px;clip-path:polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%)}',
      '.x5-band-h b{display:inline-flex;align-items:center;gap:7px;font-size:.86rem;min-width:0;white-space:nowrap}.x5-band.fut .x5-band-h>span{display:none}.x5-band-h>span{font-family:var(--f-mono);font-size:0.8125rem;color:var(--muted);white-space:nowrap}',
      '.x5-band-i{flex:none;width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:0.8125rem;font-weight:700;background:var(--surface);color:var(--ink);border:2px solid var(--c)}',
      '.x5-band.fut .x5-band-h{background:repeating-linear-gradient(45deg,color-mix(in srgb,var(--c) 12%,var(--surface)) 0 6px,var(--surface) 6px 12px)}',
      '.x5-band-b{list-style:none;margin:0;padding:14px 12px 2px;border-radius:14px;background:color-mix(in srgb,var(--c) 5%,var(--surface));border:1px solid color-mix(in srgb,var(--c) 20%,var(--line));display:grid;align-content:start;box-shadow:var(--shadow)}',
      '.x5-band.fut .x5-band-b{border-style:dashed;box-shadow:none}',
      '.x5-band li{position:relative;padding:0 0 14px 22px;min-width:0}',
      '.x5-band li::before{content:"";position:absolute;left:5px;top:15px;bottom:0;width:2px;background:color-mix(in srgb,var(--c) 32%,var(--line))}.x5-band li:last-child::before{display:none}',
      '.x5-band li::after{content:"";position:absolute;left:0;top:3px;width:12px;height:12px;border-radius:50%;box-sizing:border-box;background:var(--surface);border:3px solid var(--c)}',
      '.x5-band li.ge::after{background:var(--c)}.x5-band.fut li::after{border-style:dashed;border-width:2px}',
      '.x5-tl-top{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px}',
      '.x5-band .d{font-family:var(--f-mono);font-size:0.8125rem;font-weight:600;color:var(--ink);font-variant-numeric:tabular-nums}',
      '.x5-band .t{font-size:0.8125rem;font-weight:700;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:0 6px;line-height:1.55;background:var(--surface)}',
      '.x5-band p{margin:0}.x5-band .w{margin-top:4px;font-size:.88rem;font-weight:700;line-height:1.45}.x5-band .x{margin-top:3px;font-size:0.8125rem;line-height:1.55;color:var(--muted)}',
      /* 휴대폰 접기 */
      '.x5-mf{display:grid;gap:8px;min-width:0}.x5-mf-b{display:grid;gap:12px;min-width:0}',
      '.x5-mf-t{display:none;align-items:center;justify-content:center;gap:8px;width:100%;font:inherit;font-size:.84rem;font-weight:700;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 14px;cursor:pointer;box-shadow:var(--shadow)}',
      '.x5-mf-t::after{content:"";width:7px;height:7px;border-right:2px solid var(--accent);border-bottom:2px solid var(--accent);transform:translateY(-2px) rotate(45deg)}.x5-mf.is-open .x5-mf-t::after{transform:translateY(2px) rotate(-135deg)}',
      '.x5-more{border:1px solid var(--line);border-radius:12px;background:var(--surface);box-shadow:var(--shadow)}',
      '.x5-more>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:10px;padding:12px 16px;font-weight:700;font-size:.92rem}',
      '.x5-more>summary::-webkit-details-marker{display:none}',
      '.x5-more>summary::after{content:"+";margin-left:auto;color:var(--muted);font-family:var(--f-mono);font-weight:500}.x5-more[open]>summary::after{content:"−"}',
      '.x5-more-k{font-size:0.8125rem;font-weight:700;color:var(--accent);background:var(--accent-soft);border-radius:999px;padding:2px 8px}',
      '.x5-more-b{padding:0 16px 14px;display:grid;gap:12px;min-width:0}',
      '.x5-dl{margin:0;display:grid;grid-template-columns:minmax(118px,.26fr) minmax(0,1fr);border-top:1px solid var(--line)}',
      '.x5-dl dt,.x5-dl dd{margin:0;padding:9px 0;border-bottom:1px solid var(--line);font-size:.86rem;line-height:1.65}.x5-dl dt{font-weight:700;padding-right:12px}',
      '.x5-foot{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:flex-start;justify-content:space-between}',
      '.x5-srcs{flex:1 1 360px;min-width:0}.x5-srcs .src{margin:0}',
      '.x5-srcl{margin-top:6px;font-size:0.8125rem;color:var(--muted)}.x5-srcl summary{cursor:pointer;color:var(--accent);font-weight:600}',
      '.x5-srcl ol{margin:6px 0 0;padding-left:1.3em;display:grid;gap:5px;line-height:1.55}.x5-srcl-p{font-size:0.8125rem}',
      '.x5-csv{display:flex;flex-wrap:wrap;gap:6px}',
      '.x5-read .gi-read{margin:0}',
      /* 성장엔진: 선정 기준, 공고 원문 */
      '.x5-side{display:grid;gap:12px;align-content:start;min-width:0}',
      '.x5-crit-w{display:grid;gap:10px;align-content:start;padding:16px;border-radius:16px;background:color-mix(in srgb,var(--bg) 55%,var(--surface));border:1px solid var(--line);box-shadow:var(--shadow)}',
      '.x5-crit-h{margin:0;font-size:.92rem;font-weight:700}',
      '.x5-crit{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}',
      '.x5-c{display:grid;grid-template-columns:36px minmax(0,1fr);gap:10px;align-items:center;padding:12px;border-radius:12px;background:var(--surface);border:1px solid var(--line);min-width:0}',
      '.x5-c>i{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)}.x5-c>i .x5-ic{width:19px;height:19px}',
      '.x5-c>div{display:grid;gap:1px;min-width:0}.x5-c-n{font-size:0.8125rem;font-weight:700;color:var(--accent)}.x5-c b{font-size:.9rem;line-height:1.4}',
      '.x5-doc{display:grid;gap:12px;padding:16px;border-radius:16px;border:1px solid color-mix(in srgb,var(--accent) 28%,var(--line));background:linear-gradient(160deg,color-mix(in srgb,var(--accent) 10%,var(--surface)),var(--surface) 65%);box-shadow:var(--shadow)}',
      '.x5-doc-hd{display:grid;grid-template-columns:36px minmax(0,1fr);gap:12px;align-items:start}.x5-doc-hd .x5-doc-ic{width:36px;height:36px;border-radius:10px}',
      '.x5-doc-tx{display:grid;gap:3px;min-width:0}.x5-doc-k{margin:0;font-size:0.8125rem;font-weight:700;color:var(--muted)}',
      '.x5-doc-t{margin:0;font-size:.98rem;font-weight:700;line-height:1.45}',
      '.x5-pdfs{display:grid;grid-template-columns:minmax(0,1fr);gap:6px}',
      '.x5-pdf{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:7px;align-items:center;padding:8px 10px;border-radius:11px;border:1px solid var(--line);background:var(--surface);color:var(--ink);text-decoration:none;min-width:0;transition:transform .15s,box-shadow .15s,border-color .15s}',
      '.x5-pdf:hover{transform:translateY(-1px);box-shadow:var(--shadow-lift);border-color:color-mix(in srgb,var(--accent) 45%,var(--line))}.x5-pdf:hover b{text-decoration:underline;text-underline-offset:2px}',
      '.x5-pdf-b{font-family:var(--f-mono);font-size:0.8125rem;font-weight:700;letter-spacing:.04em;padding:3px 5px;border-radius:5px;background:color-mix(in srgb,var(--g-8) 14%,var(--surface));color:var(--ink);border:1px solid color-mix(in srgb,var(--g-8) 40%,var(--line))}',
      '.x5-pdf-t{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;min-width:0}.x5-pdf-t b{font-size:0.8125rem}.x5-pdf-t small{font-size:0.8125rem;color:var(--muted)}.x5-pdf>.x5-xa{align-self:center}',
      /* 선정 절차 */
      '.x5-steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}',
      '.x5-steps li{position:relative;display:grid;gap:3px;align-content:start;padding:12px;border-radius:13px;background:color-mix(in srgb,var(--accent) 6%,var(--surface));border:1px solid color-mix(in srgb,var(--accent) 18%,var(--line));box-shadow:var(--shadow);min-width:0}',
      '.x5-steps li:not(:last-child)::after{content:"";position:absolute;right:-9px;top:22px;width:8px;height:8px;border-top:2px solid var(--accent);border-right:2px solid var(--accent);transform:rotate(45deg);z-index:1}',
      '.x5-steps li.on{background:var(--nav-act);border-color:transparent;color:var(--nav-act-ink)}.x5-steps li.on .d,.x5-steps li.on .x5-cs-s{color:inherit;opacity:.85}.x5-steps li.on .x5-x,.x5-steps li.on .x5-xa{color:inherit;stroke:currentColor}',
      '.x5-steps li.on .x5-chip{background:transparent;color:inherit;border-color:color-mix(in srgb,var(--nav-act-ink) 55%,transparent)}',
      '.x5-steps .n{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:0.8125rem;font-weight:700;background:var(--accent);color:var(--surface)}.x5-steps li.on .n{background:var(--surface);color:var(--accent)}',
      '.x5-steps p{margin:0}.x5-steps .d{font-family:var(--f-mono);font-size:0.8125rem;font-weight:600;color:var(--accent)}.x5-steps .w{font-size:.84rem;font-weight:700;line-height:1.45}',
      /* 흐름도 */
      '.x5-board{min-width:0}',
      '.x5-fw{--c:var(--accent);position:relative;display:grid;grid-template-columns:minmax(0,1fr);gap:6px;min-width:0}',
      '.x5-fw.is-wide{grid-template-columns:minmax(0,1.3fr) 44px minmax(0,1fr);column-gap:0;align-items:start}',
      '.x5-fhd{display:grid;grid-template-columns:var(--fn-w,150px) var(--rb-w,64px) minmax(0,1fr);font-size:0.8125rem;font-weight:700;color:var(--muted);letter-spacing:.02em}.x5-fhd .b{grid-column:3}',
      '.x5-fw.is-wide .x5-fhd{grid-column:1;grid-row:1}.x5-fw.is-wide .x5-fl{grid-column:1;grid-row:2}',
      '.x5-fl{display:grid;gap:8px;min-width:0}',
      '.x5-fr{position:relative;display:grid;grid-template-columns:var(--fn-w,150px) var(--rb-w,64px) minmax(0,1fr);align-items:stretch;min-width:0}',
      '.x5-fn{position:relative;display:grid;align-content:center;gap:3px;padding:8px 16px 8px 12px;border-radius:12px 0 0 12px;background:linear-gradient(90deg,color-mix(in srgb,var(--c) 6%,var(--surface)),color-mix(in srgb,var(--c) 16%,var(--surface)));border:1px solid color-mix(in srgb,var(--c) 22%,var(--line));border-right:0;min-width:0}',
      '.x5-fn::after{content:"";position:absolute;right:0;top:-1px;bottom:-1px;width:7px;background:var(--c)}',
      '.x5-fr.sp .x5-fn::after{background:repeating-linear-gradient(45deg,var(--c) 0 3px,color-mix(in srgb,var(--c) 45%,var(--surface)) 3px 6px)}',
      '.x5-fr.is-cur .x5-fn{box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 45%,transparent)}',
      '.x5-fn-t{display:flex;flex-wrap:wrap;align-items:center;gap:3px 6px}.x5-fn-t b{font-size:1rem}.x5-fn .x5-tag{justify-self:start}',
      '.x5-fn p{margin:0}.x5-fn-s{font-size:0.8125rem;font-weight:600;line-height:1.4}.x5-fn-m{font-size:0.8125rem;color:var(--muted)}',
      '.x5-rb{display:block;width:100%;height:100%;overflow:visible}',
      '.x5-rb path{fill:var(--c);fill-opacity:var(--rb-o,.3);transition:fill-opacity .15s}.x5-rb path.hv{fill-opacity:.55}.x5-rb path.on{fill-opacity:.72}',
      '.x5-fe{list-style:none;margin:0;padding:0;display:grid;gap:3px;min-width:0}',
      '.x5-fe>li{min-width:0}',
      '.x5-eb{width:100%;display:grid;grid-template-columns:28px minmax(0,1fr) 12px;gap:10px;align-items:center;text-align:left;font:inherit;color:var(--ink);padding:4px 10px 4px 5px;border-radius:10px;border:1px solid var(--line);background:var(--surface);cursor:pointer;box-shadow:0 1px 0 color-mix(in srgb,var(--ink) 4%,transparent);transition:border-color .15s,background .15s,box-shadow .15s,transform .15s}',
      '.x5-eb:hover{border-color:color-mix(in srgb,var(--c) 60%,var(--line));box-shadow:var(--shadow);transform:translateX(2px)}',
      '.x5-eb.on{border-color:var(--c);background:color-mix(in srgb,var(--c) 10%,var(--surface));box-shadow:var(--shadow)}',
      '.x5-eb-n{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:0 8px;min-width:0}.x5-eb-n b{font-size:.88rem;line-height:1.35}.x5-eb-n small{font-size:0.8125rem;color:var(--muted);white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.x5-eb-c{width:7px;height:7px;border-right:2px solid var(--muted);border-bottom:2px solid var(--muted);transform:rotate(-45deg);transition:transform .15s}.x5-eb.on .x5-eb-c{border-color:var(--c)}',
      '.x5-fw:not(.is-wide) .x5-eb[aria-expanded="true"] .x5-eb-c{transform:rotate(45deg)}',
      '.x5-gl{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;background:color-mix(in srgb,var(--c) 15%,var(--surface));color:color-mix(in srgb,var(--c) 62%,var(--ink));flex:none}',
      '.x5-gl svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}',
      '.x5-gl.lg{width:46px;height:46px;border-radius:13px}.x5-gl.lg svg{width:26px;height:26px}',
      '.x5-fc{display:none}.x5-fw.is-wide .x5-fc{display:block;grid-column:2;grid-row:2;width:100%;height:100%;overflow:visible}',
      '.x5-fc path{fill:var(--c);fill-opacity:.2}',
      '.x5-fs{display:none}.x5-fw.is-wide .x5-fs{display:block;grid-column:3;grid-row:2;min-width:0}',
      '.x5-fd{display:grid;gap:10px;padding:16px 16px 14px;border-radius:16px;border:1px solid color-mix(in srgb,var(--c) 45%,var(--line));background:linear-gradient(170deg,color-mix(in srgb,var(--c) 11%,var(--surface)),var(--surface) 55%);box-shadow:var(--shadow-lift);min-width:0;transition:transform .3s cubic-bezier(.2,.8,.2,1)}',
      '.x5-fe .x5-fd{margin:6px 0 6px;padding:12px;box-shadow:var(--shadow)}',
      '.x5-fd-h{display:grid;grid-template-columns:auto minmax(0,1fr);gap:12px;align-items:center}',
      '.x5-fd-ht{display:grid;gap:2px;min-width:0}.x5-fd-ht h5{margin:0;font-size:1.12rem;line-height:1.35}.x5-fd-r{margin:0;display:flex;align-items:center;font-size:0.8125rem;font-weight:700;color:var(--muted)}.x5-fd-r .x5-sw{width:11px;height:11px;border-radius:3px}.x5-fd-a{margin:0;font-size:0.8125rem;color:var(--muted)}',
      '.x5-fd-k{display:block;font-size:0.8125rem;font-weight:700;letter-spacing:.03em;color:var(--muted)}',
      '.x5-fd-d{display:grid;gap:3px}.x5-fd-d p{margin:0;font-size:.84rem;line-height:1.65}',
      '.x5-fd-i{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}',
      '.x5-fd-i li{display:grid;grid-template-columns:20px minmax(0,1fr);gap:8px;align-items:start;padding:9px 10px;border-radius:11px;background:var(--surface);border:1px solid color-mix(in srgb,var(--c) 22%,var(--line));min-width:0}',
      '.x5-fd-i .n{width:20px;height:20px;border-radius:6px;display:grid;place-items:center;font-size:0.8125rem;font-weight:700;background:color-mix(in srgb,var(--c) 20%,var(--surface));color:var(--ink)}',
      '.x5-fd-i li>div{display:grid;gap:2px;min-width:0}.x5-fd-i b{font-size:0.8125rem;line-height:1.4}.x5-fd-i span{font-size:0.8125rem;line-height:1.5;color:var(--muted)}',
      '.x5-fd-l{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding-top:4px;border-top:1px solid var(--line)}.x5-fd-l .x5-cs{margin:0}',
      '.x5-lnk{font-size:0.8125rem;font-weight:700;color:var(--accent);text-decoration:none}.x5-lnk:hover{text-decoration:underline}',
      '.x5-bnote{margin:0;font-size:0.8125rem;color:var(--muted);line-height:1.6}',
      /* 업종코드 계산 순서 */
      '.x5-flow{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px}',
      '.x5-f{position:relative;display:grid;gap:3px;align-content:start;padding:12px 14px;border-radius:13px;border:1px solid var(--line);background:color-mix(in srgb,var(--bg) 55%,var(--surface));box-shadow:var(--shadow);min-width:0}',
      '.x5-f:not(:last-child)::after{content:"";position:absolute;right:-13px;top:50%;width:8px;height:8px;border-top:2px solid var(--accent);border-right:2px solid var(--accent);transform:translateY(-50%) rotate(45deg)}',
      '.x5-f .k{font-size:0.8125rem;font-weight:700;color:var(--accent)}.x5-f b{font-size:.92rem}.x5-f .v{font-size:0.8125rem;line-height:1.55;color:var(--muted)}',
      '.x5-formula{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px 14px;padding:14px;border-radius:12px;background:var(--accent-soft)}',
      '.x5-fm-l{font-weight:700;font-size:.95rem}',
      '.x5-frac{display:inline-grid;text-align:center;font-size:.86rem;line-height:1.5}.x5-frac .u{padding:0 6px 4px;border-bottom:1.5px solid var(--ink)}.x5-frac .o{padding:4px 6px 0}',
      '.x5-tbw{overflow-x:auto}.x5-tb{width:100%;min-width:0;border-collapse:collapse;font-size:.86rem}.x5-tb tbody th{background:none;letter-spacing:0;color:var(--ink);font-size:.86rem}.x5-tb tr:last-child th,.x5-tb tr:last-child td{border-bottom:0}.x5-tb caption{text-align:left;font-size:0.8125rem;font-weight:700;color:var(--muted);padding:0 0 6px}',
      '.x5-tb th,.x5-tb td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.x5-tb thead th{font-size:0.8125rem;color:var(--muted)}.x5-tb tbody th{white-space:nowrap;font-weight:700;width:5em}',
      '.x5-p{margin:0;font-size:.86rem;line-height:1.65}',
      
      '@media (max-width:1000px){.x5-steps{grid-template-columns:repeat(3,minmax(0,1fr))}.x5-steps li:nth-child(3n)::after{display:none}.x5-era{grid-template-columns:repeat(2,minmax(0,1fr))}.x5-band:nth-child(3) .x5-band-h{padding-left:12px;clip-path:polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%)}}',
      '@media (max-width:860px) and (min-width:561px){.x5-pdfs{grid-template-columns:repeat(3,minmax(0,1fr))}}',
      '@media (max-width:860px){.x5-hero{grid-template-columns:minmax(0,1fr)}.x5-hero3{grid-template-columns:minmax(0,1fr);grid-template-areas:"a" "m" "b";row-gap:18px}.x5-mapbox{max-width:380px}.x5-grp{grid-template-columns:repeat(2,minmax(0,1fr))}.x5-flow{grid-template-columns:repeat(2,minmax(0,1fr))}.x5-f:nth-child(2n)::after{display:none}}',
      '@media (max-width:560px){.x5{padding:18px 16px 14px;border-radius:16px;gap:16px}.x5-body{gap:22px}.x5-top{flex-wrap:wrap}.x5-lead{font-size:.96rem}',
      '.x5-kpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.x5-kpi{padding:11px 12px 10px}.x5-kpi b{font-size:1.75rem}',
      '.x5-shelf-g{grid-template-columns:minmax(0,1fr)}.x5-sd{padding:8px 10px}',
      '.x5-mapbox{max-width:340px}.x5-ml text{font-size:40px}.x5-ml text.x5-lb-n{font-size:31px}',
      '.x5-grp{gap:8px}.x5-g{padding:10px 10px 10px 15px;gap:2px}.x5-g-h{flex-wrap:wrap}.x5-g-h b{font-size:.95rem}.x5-g-m{font-size:0.8125rem}',
      '.x5-mf-t{display:flex}.x5-mf:not(.is-open)>.x5-mf-b{max-height:var(--mf,430px);overflow:hidden;-webkit-mask-image:linear-gradient(#000 calc(100% - 90px),transparent);mask-image:linear-gradient(#000 calc(100% - 90px),transparent)}',
      '.x5-era{grid-template-columns:minmax(0,1fr);gap:10px}.x5-band-h,.x5-band:first-child .x5-band-h,.x5-band:nth-child(3) .x5-band-h{clip-path:none;border-radius:10px;padding:6px 12px;min-height:34px}.x5-band-b{padding:12px 10px 0}',
      '.x5-steps{grid-template-columns:minmax(0,1fr);gap:8px}.x5-steps li{grid-template-columns:22px auto minmax(0,1fr);column-gap:10px;align-items:baseline;padding:9px 10px}.x5-steps li .n{grid-row:span 3;align-self:start}.x5-steps li .w,.x5-steps li .x5-cs{grid-column:2/-1}.x5-steps li::after,.x5-steps li:nth-child(n)::after{display:block;right:auto;left:22px;top:auto;bottom:-8px;transform:rotate(135deg)}.x5-steps li:last-child::after{display:none}',
      '.x5-flow{grid-template-columns:minmax(0,1fr);gap:14px}.x5-f::after,.x5-f:nth-child(n)::after{display:block;right:auto;left:50%;top:auto;bottom:-11px;transform:translateX(-50%) rotate(135deg)}.x5-f:last-child::after{display:none}',
      '.x5-crit{gap:6px}.x5-c{grid-template-columns:30px minmax(0,1fr);gap:8px;padding:9px}.x5-c>i{width:30px;height:30px}.x5-c b{font-size:.82rem}',
      '.x5-pdfs{grid-template-columns:minmax(0,1fr);gap:6px}.x5-doc{padding:13px}',
      '.x5-fw{--fn-w:76px;--rb-w:26px}.x5-fn{padding:8px 10px 8px 8px}.x5-fn-s,.x5-fn-m,.x5-fn .x5-tag.cur{display:none}.x5-fn-t{display:grid;gap:3px}.x5-fn-t b{font-size:.9rem}.x5-fn .x5-tag{font-size:0.8125rem;padding:1px 5px}',
      '.x5-eb{grid-template-columns:26px minmax(0,1fr) 10px;gap:8px;padding:5px 8px 5px 5px}.x5-gl{width:26px;height:26px;border-radius:8px}.x5-gl svg{width:17px;height:17px}.x5-eb-n{display:grid}.x5-eb-n b{font-size:.84rem}',
      '.x5-fd-i{grid-template-columns:minmax(0,1fr)}.x5-fd-h{gap:10px}.x5-gl.lg{width:38px;height:38px}.x5-fd-ht h5{font-size:1rem}',
      '.x5-dl{grid-template-columns:minmax(0,1fr)}.x5-dl dt{border-bottom:0;padding-bottom:0}}',
      '@media (prefers-reduced-motion:reduce){.x5-g,.x5-sd,.x5-pdf,.x5-eb,.x5-rg,.x5-lb,.x5-fd,.x5-rb path,.x5-eb-c{transition:none}.x5-rv,.x5-slab,.x5-ml{animation:none}.x5-rg.is-up,.x5-lb.up{transform:none}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  // 분석 화면으로 바로 들어오면 자료를 미리 받아 둔다(화면이 다 그려진 뒤 위치가 밀리지 않게)
  var h0 = location.hash;
  if (h0.indexOf('#analysis/5g3t') === 0) getJ('data/region/map/kr.json').catch(function () {});
  if (h0.indexOf('#analysis/theme') === 0) getJ('data/theme/ge_def.json').catch(function () {});

  window.GBX5 = {
    mount: function (body, kind, o) {
      if (!body) return null;
      try { return kind === 'gex' ? buildGe(body, o) : build5(body, o); } catch (e) { if (window.console) console.warn('정책 해설', e); return null; }
    },
    link: function (p) { try { return link(p); } catch (e) { return p; } }
  };
})();
