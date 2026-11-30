/* 정책 해설: 「5극3특이란」(지역산업 분석 › 5극3특 분석, #analysis/5g3t)과 「5극3특 성장엔진이란」(산업테마 분석 › 성장엔진, #analysis/theme/gex)
   window.GBX5.mount(body, '5g3t' | 'gex', { sid, y }) — explore.js 가 두 화면을 그릴 때 맨 위에 부른다.
   문장은 모두 1차 자료(정책브리핑, 지방시대위원회·국무조정실·산업통상부 보도자료와 공고, 국가법령정보센터 법령)에서 옮겼고,
   자료마다 날짜를 붙였다. 성장엔진 정의·핵심품목은 data/theme/ge_def.json(공고 붙임1, tools/theme/ge_def.py)에서 읽는다. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var J = {}, P = {}; // 불러온 자료(같은 화면을 다시 그릴 때 바로 쓰려고), 불러오는 중인 요청
  var OPEN = {}; // 펼쳐 둔 성장엔진(시도를 바꿔 화면을 다시 그려도 유지)

  /* ───── 출처(짧은 표기 s, 전체 표기 f, 주소 u) ───── */
  var SRC = {
    pres: { s: '정책브리핑 2025.7.4.', f: '대한민국 정책브리핑 「회복·정상화 위한 30일 국민이 주인인 나라 책임지고 완수할 것」(2025.7.4.)', u: 'https://www.korea.kr/news/policyNewsView.do?newsId=148945510' },
    opm: { s: '국무조정실 2025.9.16.', f: '국무조정실 보도자료 「이재명정부 123대 국정과제 확정」(2025.9.16.)', u: 'https://www.korea.kr/briefing/pressReleaseView.do?newsId=156720750' },
    vision: { s: '정책브리핑 국정과제', f: '대한민국 정책브리핑 「국정과제」(국정목표 3 「모두가 잘사는 균형성장」, 국정과제 49)', u: 'https://korea.kr/govVision/index.html' },
    lmc: { s: '지방시대위원회 2025.9.30.', f: '지방시대위원회 등 관계부처 보도참고자료 「수도권 일극에서 ‘5극3특’으로, 대한민국 성장지도 바뀐다」(2025.9.30.)와 붙임 「5극3특 국가균형성장 추진전략 설계도(요약)」', u: 'https://www.motir.go.kr/kor/article/ATCL3f49a5a8c/171042/view' },
    pb0508: { s: '정책브리핑 2026.5.8.', f: '대한민국 정책브리핑 「‘5극 3특’ 균형성장 본격화…초광역 협력 기반 담은 특별법 국회 통과」(2026.5.8., 행정안전부·지방시대위원회)', u: 'https://www.korea.kr/news/policyNewsView.do?newsId=148964072' },
    law: { s: '균형성장 특별법', f: '「지방자치분권 및 균형성장에 관한 특별법」(법률 제21738호, 2026.6.2. 일부개정), 국가법령정보센터', u: 'https://www.law.go.kr/법령/지방자치분권및균형성장에관한특별법' },
    lawjg: { s: '전남광주통합특별시법', f: '「전남광주통합특별시 설치를 위한 특별법」(법률 제21446호, 2026.3.5. 공포, 2026.7.1. 시행), 국가법령정보센터', u: 'https://www.law.go.kr/법령/전남광주통합특별시설치를위한특별법' },
    m0826: { s: '산업통상부 2026.8.26.', f: '산업통상부·국무조정실 보도참고자료 「“지방 주도 성장으로 국토대전환” 본격 시동」(2026.8.26.)과 붙임 「3대 메가프로젝트 연계 권역별 성장엔진 육성방안(요약본)」', u: 'https://www.motir.go.kr/kor/article/ATCL3f49a5a8c/172132/view' },
    m0907: { s: '산업통상부 2026.9.7.', f: '산업통상부 보도자료 「5극3특 성장엔진 시동건다! 「지방주도 성장엔진 협의회」 출범」(2026.9.7.)', u: 'https://www.motir.go.kr/kor/article/ATCL3f49a5a8c/172162/view' },
    notice: { s: '산업통상부 공고 2026.11.6.', f: '산업통상부 공고 제2026-690호 「5극3특 권역별 성장엔진 산업 선정 결과 공고」(2026.11.6.)와 붙임1 「권역별 성장엔진 산업 정의 및 핵심 품목」·붙임2 「성장엔진 산업별 KSIC 코드」', u: 'https://www.motir.go.kr/kor/article/ATCLc01b2801b/71410/view' },
    sme: { s: '정책브리핑 2023.2.16.', f: '대한민국 정책브리핑 「지역 중소기업, 국가경제 성장 주역으로…‘지역주력산업’ 개편」(2023.2.16., 중소벤처기업부)', u: 'https://www.korea.kr/news/policyNewsView.do?newsId=148911774' },
    est: { s: '국가데이터처 전국사업체조사', f: '국가데이터처 「전국사업체조사」 시도·산업별 종사자 수(제11차 한국표준산업분류)', u: '' }
  };

  /* ───── 5극3특 8개 권역(통계 기준 17개 시·도). 색 번호는 5극3특 분석 화면 지도와 같게 ───── */
  var G8 = [
    { id: 'sudo', n: '수도권', k: 0, m: ['서울', '인천', '경기'], c: 1, ge: 0 },
    { id: 'dongnam', n: '동남권', k: 0, m: ['부산', '울산', '경남'], c: 2, ge: 4 },
    { id: 'daegyeong', n: '대경권', k: 0, m: ['대구', '경북'], c: 3, ge: 4 },
    { id: 'jungbu', n: '중부권', k: 0, m: ['대전', '세종', '충북', '충남'], c: 4, ge: 4 },
    { id: 'honam', n: '호남권', k: 0, m: ['광주', '전남'], c: 5, ge: 4, gn: '서남권', note: '2026.7.1. 전남광주통합특별시로 통합' },
    { id: '32', n: '강원', full: '강원특별자치도', k: 1, m: ['강원'], c: 6, ge: 3 },
    { id: '35', n: '전북', full: '전북특별자치도', k: 1, m: ['전북'], c: 7, ge: 3 },
    { id: '39', n: '제주', full: '제주특별자치도', k: 1, m: ['제주'], c: 8, ge: 3 }
  ];
  // 성장엔진 화면(지도·목록)의 권역 색과 같게
  var GEC = { '중부권': ['jungbu', 7, 58], '서남권': ['seonam', 2, 58], '대경권': ['daegyeong', 6, 55], '동남권': ['dongnam', 5, 55], '강원': ['32', 3, 58], '전북': ['35', 4, 62], '제주': ['39', 8, 50] };
  function geColor(name) { var x = GEC[name]; return x ? 'color-mix(in srgb, var(--g-' + x[1] + ') ' + x[2] + '%, var(--surface))' : 'var(--line)'; }

  /* ───── 추진 경과(5극3특) ───── */
  var TL = [
    { d: '2025.7.3.', t: '전략', w: '대통령 취임 30일 기자회견', x: '5대 초광역권·3대 특별자치도 육성을 골자로 하는 ‘5극 3특’ 체제 설명', s: 'pres' },
    { d: '2025.9.16.', t: '국정과제', w: '123대 국정과제 확정(국무회의)', x: '국정과제 49 「‘5극3특’과 중소도시 균형성장」', s: ['opm', 'vision'] },
    { d: '2025.9.30.', t: '전략', w: '「5극3특 국가균형성장 추진전략 설계도」 의결', x: '지방시대위원회 본회의 · 3대 분야, 11개 전략과제, 144개 세부과제', s: 'lmc' },
    { d: '2026.5.7.', t: '법·제도', w: '특별법 개정안 국회 본회의 의결', x: '균형성장영향평가, 초광역특별계정, 초광역특별협약', s: 'pb0508' },
    { d: '2026.6.2.', t: '법·제도', w: '「지방자치분권 및 균형성장에 관한 특별법」 공포', x: '법률 제21738호 · 법 이름의 ‘지역균형발전’을 ‘균형성장’으로 변경', s: 'law' },
    { d: '2026.7.1.', t: '행정구역', w: '전남광주통합특별시 출범', x: '전라남도와 광주광역시를 폐지하고 통합특별시 설치', s: 'lawjg' },
    { d: '2026.8.26.', t: '성장엔진', w: '권역별 성장엔진 25개 발표', x: '제10회 중앙지방협력회의(대통령 주재) · 7대 정책지원 패키지 제시', s: 'm0826' },
    { d: '2026.9.1.', t: '성장엔진', w: '지방시대위원회 심의·의결', x: '중앙-지방정부 협의를 거친 권역별 성장엔진 확정', s: 'notice' },
    { d: '2026.11.6.', t: '성장엔진', w: '산업통상부 공고 제2026-690호', x: '성장엔진 25개의 명칭·범위(정의·핵심품목·업종코드) 공표', s: 'notice' },
    { d: '2027.1.1.', t: '법·제도', w: '초광역특별계정 규정 시행일', x: '지역균형발전특별회계에 초광역특별계정 신설(법 부칙 제1조)', s: 'law', fut: true }
  ];

  /* ───── 도우미 ───── */
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function sv(t, a) { var e = document.createElementNS(NS, t); if (a) Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); return e; }
  function rich(e, s) { // 문장 안 **굵게**
    String(s).split(/(\*\*[^*]+\*\*)/).forEach(function (p) { if (!p) return; if (/^\*\*[^*]+\*\*$/.test(p)) e.appendChild(el('b', null, p.slice(2, -2))); else e.appendChild(document.createTextNode(p)); });
    return e;
  }
  function icon(id) { var s = sv('svg', { 'class': 'x5-ic', 'aria-hidden': 'true' }); s.appendChild(sv('use', { href: '#' + id })); return s; }
  function tag(keys) { // 문장 끝 출처 표시
    var ks = [].concat(keys), t = el('span', 'x5-s');
    t.textContent = ks.map(function (k) { return SRC[k].s; }).join(' · ');
    return t;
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
  function sources(parent, keys, lead) { // 출처 줄(짧게) + 전체 목록(주소)
    var f = el('div', 'x5-foot'); parent.appendChild(f);
    var box = el('div', 'x5-srcs'); f.appendChild(box);
    var st = (lead ? lead + ' ' : '') + '자료: ' + keys.map(function (k) { return SRC[k].s; }).join(', ');
    box.appendChild(el('p', 'src', /\.$/.test(st) ? st : st + '.'));
    var d = el('details', 'x5-srcl'); d.appendChild(el('summary', null, '출처 전체 보기(' + keys.length + '건)'));
    var ol = el('ol'); keys.forEach(function (k) {
      var li = el('li'); if (SRC[k].u) { var a = el('a', null, SRC[k].f); a.href = SRC[k].u; a.target = '_blank'; a.rel = 'noopener'; li.appendChild(a); } else li.textContent = SRC[k].f;
      ol.appendChild(li);
    });
    d.appendChild(ol); box.appendChild(d);
    return f;
  }
  function readBox(sec, into, lines) {
    if (window.GBR) window.GBR.box(sec, lines, { into: into });
    else { var u = el('ul', 'x5-pts'); lines.forEach(function (x) { u.appendChild(rich(el('li'), x)); }); into.appendChild(u); }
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
    fb.addEventListener('click', function () { var f = !sec.classList.contains('is-fold'); set(f); wr('fold-' + kind, f ? '1' : '0'); });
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
    var kp = el('div', 'x5-kpis'); L.appendChild(kp);
    [['5', '초광역권', '수도권·동남권·대경권·중부권·호남권'], ['3', '특별자치도', '강원·전북·제주'], ['11', '전략과제', '경제권·생활권·추진기반 3대 분야'], ['144', '세부과제', '설계도(2025.9.30.)']].forEach(function (x) {
      var k = el('div', 'x5-kpi'); k.appendChild(el('b', null, x[0])); k.appendChild(el('span', null, x[1])); k.appendChild(el('small', null, x[2])); kp.appendChild(k);
    });
    var ul = el('ul', 'x5-pts'); L2.appendChild(ul);
    [
      ['**국정과제 49** 「‘5극3특’과 중소도시 균형성장」: 국정목표 3 「모두가 잘사는 균형성장」의 과제(2025.9.16. 국무회의 확정)', ['vision', 'opm']],
      ['**목표**: 잠재성장률 3% 이상, 비수도권 지역내총생산(GRDP) 비중 50% 이상', 'lmc'],
      ['**추진체계**: 대통령 소속 지방시대위원회가 컨트롤타워 · 초광역특별협약, 초광역특별계정, 균형성장영향평가를 특별법에 규정', ['lmc', 'law']],
      ['**성장엔진**: 수도권을 뺀 7개 권역에 25개(초광역권 4개씩, 특별자치도 3개씩)를 확정·공고', 'notice']
    ].forEach(function (x) { var li = rich(el('li'), x[0]); li.appendChild(tag(x[1])); ul.appendChild(li); });

    // 지도(권역 도식)
    var fig = el('figure', 'x5-map'); hero.appendChild(fig); hero.appendChild(L2);
    var mb = el('div', 'x5-mapbox'); fig.appendChild(mb);
    var cap = el('figcaption', 'x5-leg'); fig.appendChild(cap);
    var l1 = el('span'); var s1 = el('i', 'x5-sw'); s1.style.setProperty('--c', 'var(--viz-axis)'); l1.appendChild(s1); l1.appendChild(document.createTextNode('초광역권(5극)')); cap.appendChild(l1);
    var l2 = el('span'); var s2 = el('i', 'x5-sw sp'); s2.style.setProperty('--c', 'var(--viz-axis)'); l2.appendChild(s2); l2.appendChild(document.createTextNode('특별자치도(3특, 빗금)')); cap.appendChild(l2);
    cap.appendChild(el('span', 'x5-leg-n', '권역을 누르면 그 권역 분석으로 이동'));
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
    rich(note, '5극·3특의 이름은 정부 발표를 따랐습니다(5개 초광역권: 수도권·동남권·대경권·중부권·호남권, 3개 특별자치도: 제주·강원·전북). 이 화면의 권역 값은 소속 시·도 통계를 더한 값이며, 통계가 통합 전 행정구역(17개 시·도) 기준이어서 광주와 전남을 따로 집계해 호남권으로 합칩니다. 성장엔진 공고는 광주·전남 권역을 ‘서남권’으로 적습니다.');
    note.appendChild(tag(['pb0508', 'lawjg', 'notice'])); gs.appendChild(note);
    var rb = el('div', 'x5-read'); gs.appendChild(rb);
    readBox(sec, rb, [
      '5극3특 8개 권역에 통계 기준 **17개 시·도**가 빠짐없이 한 번씩 속함(초광역권 5곳에 14개, 특별자치도 3곳에 3개)',
      '소속 시·도가 가장 많은 권역은 **중부권(4곳: 대전·세종·충북·충남)**이고, 수도권·동남권은 3곳, 대경권·호남권은 2곳',
      '성장엔진은 수도권을 뺀 7개 권역에 **25개**(동남권·대경권·중부권·호남권 4개씩, 강원·전북·제주 3개씩)'
    ]);

    // 추진 경과
    var ts = el('div', 'x5-sec'); B.appendChild(ts);
    head(ts, 'i-chart', '추진 경과', '발표 → 국정과제 → 설계도 → 법 개정 → 성장엔진 공고');
    var ol = el('ol', 'x5-tl'); ts.appendChild(ol);
    TL.forEach(function (x) {
      var li = el('li', (x.t === '성장엔진' ? 'ge' : x.t === '법·제도' ? 'law' : '') + (x.fut ? ' fut' : ''));
      var top = el('div', 'x5-tl-top'); top.appendChild(el('span', 'd', x.d)); top.appendChild(el('span', 't', x.t)); li.appendChild(top);
      li.appendChild(el('p', 'w', x.w)); li.appendChild(el('p', 'x', x.x)); li.appendChild(el('p', 's', [].concat(x.s).map(function (k) { return SRC[k].s; }).join(' · ')));
      ol.appendChild(li);
    });

    // 자세히: 법적 근거와 추진체계
    var mb2 = more(B, '법적 근거와 추진체계');
    var dl = el('dl', 'x5-dl'); mb2.appendChild(dl);
    [
      ['근거 법률', '「지방자치분권 및 균형성장에 관한 특별법」: 2026.5.7. 국회 의결, 2026.6.2. 공포(법률 제21738호). 종전 이름은 「지방자치분권 및 지역균형발전에 관한 특별법」', ['pb0508', 'law']],
      ['초광역권', '“지역의 경제 및 생활권역의 성장에 필요한 연계·협력사업 추진을 위하여 2개 이상의 지방자치단체가 상호 협의하여 설정하거나 「지방자치법」 제199조에 따른 특별지방자치단체가 설정한 권역으로서 시·도의 행정구역을 넘어서는 권역”(제2조제7호)', 'law'],
      ['지방시대위원회', '지방자치분권 및 균형성장을 추진하기 위하여 대통령 소속으로 두는 위원회(제62조). 5극3특 국가균형성장 정책 실행의 컨트롤타워', ['law', 'lmc']],
      ['초광역특별협약', '초광역협력사업을 추진하기 위하여 국가와 지방자치단체 및 민간이 체결하는 협약(제2조제8호의3). 지방시대위원회의 심의·의결을 거쳐 국가와 지방자치단체가 공동으로 체결(제31조, 공포 후 6개월이 지난 날부터 시행)', 'law'],
      ['추진 조직', '범부처 초광역추진협의체(제31조의2), 권역별 초광역공동사업단(제31조의3). 두 조항은 공포 후 6개월이 지난 날부터 시행(부칙 제1조)', 'law'],
      ['균형성장영향평가', '지방시대위원회가 균형성장에 미치는 영향이 크다고 판단해 선정한 중앙행정기관의 정책·사업에 대해 평가를 실시하고 결과를 지방시대위원회에 제출(제11조의3, 공포 후 6개월이 지난 날부터 시행)', 'law'],
      ['초광역특별계정', '지역균형발전특별회계에 신설하는 계정(제76조). 2027.1.1.부터 시행(부칙 제1조)', 'law'],
      ['특별지방자치단체', '「지방자치법」 제199조에 따른 특별지방자치단체. 설계도는 특별지방자치단체 권한 강화와 2~3개 지방정부 간 광역연합 출범 지원을 담음', ['law', 'lmc']],
      ['3특(특별자치도)', '설계도: 전북·강원·제주는 주변 지역과의 연계와 특화산업 육성을 위한 ‘특별자치도 종합계획’ 마련', 'lmc']
    ].forEach(function (r) { dl.appendChild(el('dt', null, r[0])); var dd = el('dd', null, r[1] + ' '); dd.appendChild(tag(r[2])); dl.appendChild(dd); });

    // 출처·CSV
    var f = sources(B, ['pres', 'opm', 'vision', 'lmc', 'pb0508', 'law', 'lawjg', 'm0826', 'notice']);
    var cb = el('div', 'x5-csv'); f.appendChild(cb);
    csvBtn(cb, '5극3특_권역과_소속시도', ['구분', '권역', '소속 시·도(통계 기준)', '성장엔진 수', '성장엔진 공고상 권역 이름', '비고'], function () {
      return G8.map(function (g) { return [g.k ? '3특(특별자치도)' : '5극(초광역권)', g.full || g.n, g.m.join('·'), g.ge, g.ge ? (g.gn || g.n) : '', g.note || '']; });
    }).textContent = 'CSV 권역 구성';
    csvBtn(cb, '5극3특_추진경과', ['날짜', '구분', '내용', '세부', '출처', '출처 주소'], function () {
      return TL.map(function (x) { var ks = [].concat(x.s); return [x.d, x.t, x.w, x.x, ks.map(function (k) { return SRC[k].f; }).join(' / '), ks.map(function (k) { return SRC[k].u; }).join(' ')]; });
    }).textContent = 'CSV 추진 경과';
    return sec;
  }
  function drawMap5(box, geo) {
    var svg = sv('svg', { viewBox: '0 0 ' + geo.w + ' ' + geo.h, role: 'img', 'aria-label': '5극3특 권역 지도: 초광역권 5곳과 특별자치도 3곳' });
    var defs = sv('defs'); svg.appendChild(defs);
    var pat = sv('pattern', { id: 'x5-hatch', patternUnits: 'userSpaceOnUse', width: 16, height: 16, patternTransform: 'rotate(45)' });
    pat.appendChild(sv('rect', { 'class': 'x5-hl', x: 0, y: 0, width: 6, height: 16 })); defs.appendChild(pat);
    var gg = sv('g', { 'class': 'x5-mg' }), gb = sv('g', { 'class': 'x5-mb' }), gl = sv('g', { 'class': 'x5-ml' });
    var byId = {}; G8.forEach(function (g) { byId[g.id] = g; });
    geo.grp.forEach(function (p) {
      var g = byId[p.id]; if (!g) return;
      var a = sv('a', { href: '#analysis/' + g.id, 'aria-label': g.n + '(' + g.m.join('·') + ') 분석으로 이동' });
      var t = sv('title'); t.textContent = (g.full || g.n) + ' · ' + g.m.join('·'); a.appendChild(t);
      var path = sv('path', { d: p.d }); path.style.fill = 'var(--g-' + g.c + ')'; a.appendChild(path);
      if (g.k) a.appendChild(sv('path', { d: p.d, 'class': 'x5-hp', fill: 'url(#x5-hatch)' }));
      gg.appendChild(a);
    });
    geo.sido.forEach(function (s) { gb.appendChild(sv('path', { d: s.d })); });
    geo.grp.forEach(function (p) {
      var g = byId[p.id]; if (!g) return;
      var x = p.x, y = p.y, an = 'middle';
      if (g.id === '39') { x += 70; an = 'start'; } // 제주: 섬 옆에
      if (g.id === 'sudo') { y -= 6; }
      var t = sv('text', { x: x, y: y + 10, 'text-anchor': an }); t.textContent = g.n; gl.appendChild(t);
    });
    svg.appendChild(gg); svg.appendChild(gb); svg.appendChild(gl);
    box.textContent = ''; box.appendChild(svg);
    try { // 빈 바다를 잘라 지도를 크게
      var bb = gg.getBBox();
      if (bb.width > 100) {
        var pd = 14, vw = Math.ceil(bb.width + pd * 2 + 40), vh = Math.ceil(bb.height + pd * 2);
        svg.setAttribute('viewBox', [Math.floor(bb.x - pd), Math.floor(bb.y - pd), vw, vh].join(' '));
        box.style.aspectRatio = vw + ' / ' + vh;
      }
    } catch (e) { /* 그대로 */ }
  }

  /* ═════════ 2. 5극3특 성장엔진이란 ═════════ */
  function buildGe(body, o) {
    var F = frame(body, 'gex', '정책 해설 · 5극3특 성장엔진', '5극3특 성장엔진이란', '권역별 성장엔진 25개 · 산업통상부 공고 제2026-690호(2026.11.6.)');
    var B = F.body, sec = F.sec;
    var hero = el('div', 'x5-hero'); B.appendChild(hero);
    var L = el('div', 'x5-def'); hero.appendChild(L);
    var lead = el('p', 'x5-lead');
    rich(lead, '5극3특 권역별로 **미래 성장동력이 될 산업**을 중앙정부와 지방정부가 협력해 고른 것입니다. 산업통상부가 공고로 **명칭과 범위(정의·핵심품목·업종코드)**를 확정해, 관계 중앙행정기관·지방자치단체·공공기관이 성장엔진 정책을 세울 때 공통 기준으로 씁니다.');
    lead.appendChild(tag(['lmc', 'notice'])); L.appendChild(lead);
    var ul = el('ul', 'x5-pts'); L.appendChild(ul);
    [
      ['**선정 결과**: 초광역권(중부권·서남권·대경권·동남권) 4개씩, 특별자치도(전북·강원·제주) 3개씩 모두 **25개**', 'notice'],
      ['**선정 원칙**: 지방정부 수요에 최대한 부응하고 기업의 지방투자를 집중 조사, 권역 간 중복을 조정하고 산업 가치사슬을 연계', 'notice'],
      ['**AI산업**은 모든 산업의 기반 기술로서 모든 권역에 공통 적용', 'm0826'],
      ['**지원**: 재정·금융·세제·제도·기술·인재·인프라 7대 정책지원 패키지와 메가특구', 'm0826'],
      ['**변경**: 산업 여건 변화나 지방정부 요청이 있으면 중앙-지방정부 협의와 지방시대위원회 심의를 거쳐 다시 공고', 'notice']
    ].forEach(function (x) { var li = rich(el('li'), x[0]); li.appendChild(tag(x[1])); ul.appendChild(li); });
    var R = el('div', 'x5-crit-w'); hero.appendChild(R);
    var rh = el('p', 'x5-crit-h'); rh.appendChild(document.createTextNode('4대 선정 기준')); rh.appendChild(tag('notice')); R.appendChild(rh);
    var cr = el('div', 'x5-crit'); R.appendChild(cr);
    [['i-data', '기업의 투자계획', '메가프로젝트 등 기업투자'], ['i-region', '지방의 산업 여건', '지역의 강점'], ['i-chart', '미래 성장잠재력', '잠재력'], ['i-layers', '국가 산업정책과 정합성', '국가 전략']].forEach(function (c, i) {
      var t = el('div', 'x5-c'); var ic = el('i'); ic.appendChild(icon(c[0])); t.appendChild(ic);
      var tx = el('div'); tx.appendChild(el('span', 'x5-c-n', '기준 ' + (i + 1))); tx.appendChild(el('b', null, c[1])); t.appendChild(tx); cr.appendChild(t);
    });

    // 선정에서 공고까지
    var ps = el('div', 'x5-sec'); B.appendChild(ps);
    head(ps, 'i-tree', '선정에서 공고까지', '중앙-지방정부 협의');
    var st = el('ol', 'x5-steps'); ps.appendChild(st);
    [
      ['2025.9.', '지방정부 수요 제출', 'm0826'],
      ['2025.9.~2026.8.', '중앙-지방정부 100여 회 협의, 600여 개 기업·지역 전문가 의견 수렴', 'm0826'],
      ['2026.8.26.', '제10회 중앙지방협력회의(대통령 주재)에서 발표', 'm0826'],
      ['2026.9.1.', '지방시대위원회 심의·의결', 'notice'],
      ['2026.9.7.', '지방주도 성장엔진 협의회 출범, 육성계획 수립 가이드라인 발표', 'm0907'],
      ['2026.11.6.', '산업통상부 공고: 명칭·범위 공식 확정·공표', 'notice']
    ].forEach(function (x, i, a) {
      var li = el('li', i === a.length - 1 ? 'on' : ''); li.appendChild(el('span', 'n', String(i + 1)));
      li.appendChild(el('span', 'd', x[0])); li.appendChild(el('p', 'w', x[1])); li.appendChild(el('p', 's', SRC[x[2]].s)); st.appendChild(li);
    });
    var pn = el('p', 'x5-note'); pn.appendChild(icon('i-info'));
    pn.appendChild(document.createTextNode('정부는 발표 때 2026년 중 지방정부 주도로 권역별 성장엔진 육성계획을 마련한다고 밝혔고, 산업통상부는 협의회에서 육성계획에 앵커기업 투자계획, 7대 정책지원 패키지 활용 방안, 지방정부 자체 투자 지원방안, 산업거점 조성·정주여건 개선 과제가 담긴다고 밝혔습니다. '));
    pn.appendChild(tag(['m0826', 'm0907'])); ps.appendChild(pn);

    // 권역 → 성장엔진 → 핵심 품목
    var bs = el('div', 'x5-sec'); B.appendChild(bs);
    head(bs, 'i-grid', '권역 → 성장엔진 → 핵심 품목', '엔진을 누르면 공고 붙임1의 정의와 핵심 품목이 펼쳐집니다');
    var board = el('div', 'x5-board'); bs.appendChild(board);
    var rb = el('div', 'x5-read'); bs.appendChild(rb);
    var nb = el('p', 'x5-bnote'); bs.appendChild(nb);
    var fill = function (D) { drawBoard(board, D, o || {}); boardRead(sec, rb, D); nb.textContent = '엔진 이름은 공고 본문 선정 결과 표 기준(붙임1 제목 표기가 다른 엔진: 고부가 바이오의약·소재 → 붙임1 ‘고부가 바이오·의약’). 업종 수는 붙임2 업종코드(KSIC 세세분류) 개수입니다. 권역 구호는 2026.8.26. 발표 자료의 문구입니다.'; };
    var url = 'data/theme/ge_def.json';
    if (J[url]) fill(J[url]);
    else { board.appendChild(el('p', 'note', '성장엔진 정의를 불러오는 중…')); getJ(url).then(fill).catch(function () { board.textContent = ''; board.appendChild(el('p', 'note', '성장엔진 정의를 불러오지 못했습니다.')); }); }

    // 업종코드와 집적도
    var ks = el('div', 'x5-sec'); B.appendChild(ks);
    head(ks, 'i-formula', '업종코드로 권역의 집적도를 재는 방법', '이 화면 그래프의 계산 순서');
    var fl = el('ol', 'x5-flow'); ks.appendChild(fl);
    var K = (J[url] && J[url].meta.ksic) || { raw_rows: 437, pairs: 436, unique: 200, mfg: 154, other: 46 };
    var y = o && o.y ? o.y + '년' : '최근 연도';
    [
      ['공고 붙임2', '엔진별 업종코드', '한국표준산업분류(제11차) 세세분류 5자리 · 원문 ' + K.raw_rows + '행(같은 엔진 안 중복 1건을 빼면 ' + K.pairs + '개) · 고유 업종 ' + K.unique + '개(제조업 ' + K.mfg + '개, 그 밖의 업종 ' + K.other + '개)'],
      ['전국사업체조사', '시·도 × 업종 종사자', '국가데이터처, ' + y + ' · 같은 제11차 분류 세세분류'],
      ['권역 합계', '소속 시·도를 더함', '엔진 업종 코드의 종사자를 더함 · 비공개(X) 업종은 빼고 더함'],
      ['입지계수', '전국 평균과 견줌', '1보다 크면 그 권역 일자리 가운데 엔진 업종 비중이 전국 평균보다 높음']
    ].forEach(function (x, i) {
      var li = el('li', 'x5-f'); li.appendChild(el('span', 'k', (i + 1) + ' · ' + x[0])); li.appendChild(el('b', null, x[1])); li.appendChild(el('span', 'v', x[2])); fl.appendChild(li);
    });
    var fm = el('div', 'x5-formula'); ks.appendChild(fm);
    fm.appendChild(el('span', 'x5-fm-l', '입지계수 ='));
    var fr = el('span', 'x5-frac'); fr.appendChild(el('span', 'u', '권역의 엔진 업종 종사자 ÷ 권역 전체 종사자')); fr.appendChild(el('span', 'o', '전국의 엔진 업종 종사자 ÷ 전국 전체 종사자')); fm.appendChild(fr);
    var kn = el('p', 'x5-note'); kn.appendChild(icon('i-info'));
    kn.appendChild(document.createTextNode('업종코드는 공고 붙임2를 그대로 썼습니다. 엔진 업종에는 제조업 말고도 연구개발·소프트웨어·서비스 업종이 들어 있고, 한 업종이 여러 권역의 엔진에 함께 들어가기도 합니다. 성장엔진은 권역 단위로 지정되어 같은 권역의 시·도는 같은 업종코드 목록을 씁니다. '));
    kn.appendChild(tag(['notice', 'est'])); ks.appendChild(kn);

    // 자세히: 7대 정책지원 패키지와 메가특구
    var m1 = more(B, '7대 정책지원 패키지와 메가특구');
    var PK = [['재정', '특별보조금 신설, 투자보조금 우대 등'], ['금융', '국민성장펀드·지역성장펀드 투자우대'], ['세제', '기업·근로자 대상 지방 우대세제 지원'], ['제도', '인허가 신속처리, 기업투자 원스톱 지원'], ['인재', '성장엔진 브랜드단과대·융합연구원 신설'], ['기술', '지역자율형 R&D, AX사업 우선지원'], ['인프라', '신규 국가산단, M.AX클러스터, RE100산단']];
    var tb = el('table', 'x5-tb'); var cap = el('caption', null, '성장엔진 7대 정책지원 패키지 주요 지원내용'); tb.appendChild(cap);
    var th = el('thead'); var tr0 = el('tr'); tr0.appendChild(el('th', null, '분야')); tr0.appendChild(el('th', null, '주요 지원 내용')); th.appendChild(tr0); tb.appendChild(th);
    var tbd = el('tbody'); PK.forEach(function (r) { var tr = el('tr'); tr.appendChild(el('th', null, r[0])); tr.appendChild(el('td', null, r[1])); tbd.appendChild(tr); }); tb.appendChild(tbd);
    var tw = el('div', 'x5-tbw'); tw.appendChild(tb); m1.appendChild(tw);
    var mf = el('div', 'x5-foot'); m1.appendChild(mf);
    mf.appendChild(el('p', 'src', '자료: ' + SRC.m0907.f + '.'));
    csvBtn(mf, '성장엔진_7대_정책지원_패키지', ['분야', '주요 지원 내용', '출처'], function () { return PK.map(function (r) { return [r[0], r[1], SRC.m0907.f]; }); });
    var mz = el('p', 'x5-p');
    mz.appendChild(document.createTextNode('메가특구: 성장엔진과 연계하여 기업과 지역의 참여 아래 광범위한 규제특례(메뉴판식 규제특례, 수요응답형 규제유예, 규제샌드박스 강화)를 부여하고 정책 패키지를 지원하는 제도로 발표되었습니다. 정부는 발표 때 국회와 협력하여 법안을 추진한다고 밝혔습니다. '));
    mz.appendChild(tag('m0826')); m1.appendChild(mz);

    // 자세히: 지역주력산업과의 관계
    var m2 = more(B, '지역주력산업과 무엇이 다른가');
    var dl = el('dl', 'x5-dl'); m2.appendChild(dl);
    [
      ['성장엔진', '산업통상부가 5극3특 권역 단위로 공고한 산업(권역별 3~4개, 모두 25개). 정의·핵심품목·업종코드로 범위가 정해짐', 'notice'],
      ['지역주력산업', '중소벤처기업부가 지역 중소기업 육성을 위해 시·도별로 정해 운영하는 산업. 2023년 개편 때 기존 48개를 주축산업 41개와 미래 신산업 19개로 나눔', 'sme']
    ].forEach(function (r) { dl.appendChild(el('dt', null, r[0])); var dd = el('dd', null, r[1] + ' '); dd.appendChild(tag(r[2])); dl.appendChild(dd); });
    var jl = el('p', 'x5-p'); var ja = el('a', 'x5-lnk', '시·도별 지역주력산업 개편 결과 화면 보기 →'); ja.href = '#analysis/theme/jr65'; jl.appendChild(ja); m2.appendChild(jl);

    // 출처·CSV
    var f = sources(B, ['lmc', 'm0826', 'm0907', 'notice', 'sme', 'est']);
    var cb = el('div', 'x5-csv'); f.appendChild(cb);
    csvBtn(cb, '성장엔진_25개_정의_핵심품목', ['권역', '구분', '성장엔진(공고 본문)', '붙임1 표기', '정의', '핵심품목 분야', '예시 품목', '업종코드 수(붙임2)', '출처'], function () {
      var D = J[url], rows = []; if (!D) return rows;
      D.regions.forEach(function (r) { r.engines.forEach(function (e) { e.items.forEach(function (it) { rows.push([r.name, r.kind, e.n, e.n1 || e.n, e.def, it[0], it[1], e.k, SRC.notice.f]); }); }); });
      return rows;
    }).textContent = 'CSV 성장엔진 25개(정의·핵심품목)';
    return sec;
  }
  function drawBoard(board, D, o) {
    board.textContent = '';
    var cur = null; D.regions.forEach(function (r) { if (o.sid && r.sido.indexOf(o.sid) >= 0) cur = r.name; });
    D.regions.forEach(function (r) {
      var c = el('section', 'x5-r' + (r.kind === '특별자치도' ? ' sp' : '') + (r.name === cur ? ' is-cur' : '')); c.style.setProperty('--c', geColor(r.name));
      c.setAttribute('aria-label', r.name + ' 성장엔진 ' + r.engines.length + '개');
      var h = el('header', 'x5-r-h'); c.appendChild(h);
      var t = el('div', 'x5-r-t'); var sw = el('i', 'x5-sw' + (r.kind === '특별자치도' ? ' sp' : '')); t.appendChild(sw); t.appendChild(el('b', null, r.name)); t.appendChild(el('span', 'x5-tag', r.kind)); if (r.name === cur) t.appendChild(el('span', 'x5-tag cur', '고른 시·도의 권역')); h.appendChild(t);
      h.appendChild(el('p', 'x5-r-s', '‘' + r.slogan + '’'));
      h.appendChild(el('p', 'x5-r-m', '엔진 ' + r.engines.length + '개 · 고유 업종 ' + r.uniq + '개'));
      r.engines.forEach(function (e) {
        var d = el('details', 'x5-e'); if (OPEN[e.id]) d.open = true;
        d.addEventListener('toggle', function () { if (d.open) OPEN[e.id] = 1; else delete OPEN[e.id]; });
        var s = el('summary'); s.appendChild(el('b', null, e.n)); s.appendChild(el('small', null, '업종 ' + e.k + '개')); d.appendChild(s);
        var b = el('div', 'x5-e-b'); d.appendChild(b);
        b.appendChild(el('p', 'x5-e-d', e.def.replace(/\s*▲/g, ' ').replace(/^\s+/, '')));
        var il = el('ul', 'x5-e-i'); e.items.forEach(function (it) { var li = el('li'); li.appendChild(el('b', null, it[0])); li.appendChild(el('span', null, it[1])); il.appendChild(li); }); b.appendChild(il);
        var a = el('a', 'x5-lnk', '이 엔진의 업종 통계 보기 →'); a.href = '#analysis/theme/ge/' + e.id + '/' + r.sido[0]; b.appendChild(a);
        c.appendChild(d);
      });
      board.appendChild(c);
    });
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

  /* ───── 모양(사이트 색 변수만 사용: 밝게·어둡게 모두) ───── */
  var CSS_DONE = false;
  function css() {
    if (CSS_DONE) return; CSS_DONE = true;
    var s = document.createElement('style'); s.id = 'x5-css';
    s.textContent = [
      '.x5{position:relative;overflow:hidden;display:grid;gap:20px;margin:4px 0 20px;padding:22px 24px 18px;border-radius:18px;border:1px solid color-mix(in srgb,var(--accent) 22%,var(--line));background:radial-gradient(120% 90% at 0% 0%,color-mix(in srgb,var(--accent) 11%,transparent),transparent 60%),linear-gradient(var(--surface),var(--surface));box-shadow:0 1px 0 var(--nav-hl) inset,0 18px 40px -28px color-mix(in srgb,var(--accent) 60%,transparent);min-width:0}',
      '.x5::before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.5;background-image:linear-gradient(color-mix(in srgb,var(--line) 55%,transparent) 1px,transparent 1px),linear-gradient(90deg,color-mix(in srgb,var(--line) 55%,transparent) 1px,transparent 1px);background-size:28px 28px;-webkit-mask-image:linear-gradient(120deg,#000 0%,transparent 45%);mask-image:linear-gradient(120deg,#000 0%,transparent 45%)}',
      '.x5>*{position:relative;min-width:0}',
      '.x5 .x5-ic{width:16px;height:16px;flex:none}',
      '.x5-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}',
      '.x5-ttl{min-width:0}',
      '.x5-eye{margin:0 0 4px;display:flex;align-items:center;gap:6px;font-size:.78rem;font-weight:700;letter-spacing:.04em;color:var(--accent)}',
      '.x5-eye .x5-ic{width:14px;height:14px}',
      '.x5-top h3{margin:0;font-family:var(--f-display);font-size:clamp(1.3rem,2.4vw,1.6rem);line-height:1.3}',
      '.x5-mini{display:none;margin:4px 0 0;font-size:.85rem;color:var(--muted)}',
      '.x5.is-fold{gap:0;padding-bottom:16px}.x5.is-fold .x5-body{display:none}.x5.is-fold .x5-mini{display:block}',
      '.x5-fold{flex:none;font:inherit;font-size:.8rem;font-weight:600;color:var(--accent);background:var(--surface);border:1px solid var(--line);border-radius:999px;padding:6px 14px;cursor:pointer;white-space:nowrap}',
      '.x5-fold:hover{border-color:var(--accent)}.x5-fold:focus-visible,.x5 a:focus-visible,.x5 summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}',
      '.x5-body{display:grid;gap:22px;min-width:0}',
      '.x5-hero{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:26px;align-items:start}',
      '.x5-hero3{grid-template-areas:"a m" "b m";row-gap:0}.x5-hero3 .x5-ha{grid-area:a}.x5-hero3 .x5-hb{grid-area:b}.x5-hero3 .x5-map{grid-area:m;align-self:center}',
      '.x5-lead{margin:0 0 14px;font-size:1rem;line-height:1.75;text-wrap:pretty}',
      '.x5-s{display:inline;margin-left:6px;font-size:.72rem;font-weight:500;color:var(--muted);white-space:normal}',
      '.x5-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0 0 14px}',
      '.x5-kpi{display:grid;gap:1px;align-content:start;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--bg) 70%,var(--surface));border:1px solid var(--line);min-width:0}',
      '.x5-kpi b{font-family:var(--f-display);font-size:1.6rem;line-height:1.1;font-variant-numeric:tabular-nums;color:var(--accent)}',
      '.x5-kpi span{font-size:.8rem;font-weight:700}.x5-kpi small{font-size:.7rem;color:var(--muted);line-height:1.4}',
      '.x5-pts{margin:0;padding:0;list-style:none;display:grid;gap:8px}',
      '.x5-pts li,.x5-note,.x5-tl p,.x5-dl dd,.x5-e-d,.x5-p,.x5-steps .w,.x5-f .v,.x5-bnote{text-wrap:pretty}',
      '.x5-pts li{position:relative;padding-left:16px;font-size:.9rem;line-height:1.65}',
      '.x5-pts li::before{content:"";position:absolute;left:0;top:.62em;width:7px;height:7px;border-radius:2px;background:var(--accent)}',
      '.x5-map{margin:0;display:grid;gap:10px;justify-items:center;min-width:0}',
      '.x5-mapbox{width:100%;max-width:400px;aspect-ratio:820/1000}.x5-mapbox svg{display:block;width:100%;height:100%}',
      '.x5-mg path{stroke:var(--surface);stroke-width:2.5;stroke-linejoin:round;transition:filter .15s}',
      '.x5-mg a:hover path,.x5-mg a:focus path{filter:brightness(1.1) saturate(1.1)}.x5-mg a{cursor:pointer;outline:none}',
      '.x5-mg .x5-hp{pointer-events:none}.x5-hl{fill:var(--surface);opacity:.42}',
      '.x5-mb path{fill:none;stroke:var(--surface);stroke-width:1.2;opacity:.6;pointer-events:none}',
      '.x5-ml text{font-family:var(--f-body);font-weight:700;font-size:31px;fill:var(--ink);paint-order:stroke;stroke:var(--surface);stroke-width:8px;stroke-linejoin:round;pointer-events:none}',
      '.x5-leg{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 14px;font-size:.8rem;color:var(--muted)}.x5-leg span{display:inline-flex;align-items:center}',
      '.x5-leg-n{flex-basis:100%;justify-content:center;font-size:.74rem}',
      '.x5-sw{display:inline-block;flex:none;width:14px;height:14px;border-radius:4px;margin-right:6px;background:var(--c)}',
      '.x5-sw.sp{background:repeating-linear-gradient(45deg,var(--c) 0 3px,color-mix(in srgb,var(--c) 45%,var(--surface)) 3px 6px)}',
      '.x5-sec{display:grid;gap:12px;min-width:0}',
      '.x5-h{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-size:1rem;font-weight:700}.x5-h .x5-ic{color:var(--accent)}',
      '.x5-h small{font-size:.8rem;font-weight:500;color:var(--muted)}',
      '.x5-grp{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}',
      '.x5-g{position:relative;overflow:hidden;display:grid;gap:3px;align-content:start;padding:12px 12px 12px 18px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:var(--ink);text-decoration:none;min-width:0;transition:transform .15s ease,box-shadow .15s ease,border-color .15s ease}',
      '.x5-g::before{content:"";position:absolute;left:0;top:0;bottom:0;width:6px;background:var(--c)}',
      '.x5-g.sp::before{background:repeating-linear-gradient(45deg,var(--c) 0 3px,color-mix(in srgb,var(--c) 45%,var(--surface)) 3px 6px)}',
      '.x5-g:hover{transform:translateY(-2px);box-shadow:var(--shadow);border-color:color-mix(in srgb,var(--c) 55%,var(--line))}',
      '.x5-g-h{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}.x5-g-h b{font-size:1.02rem}',
      '.x5-tag{flex:none;font-size:.68rem;font-weight:700;line-height:1.5;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--c,var(--accent)) 18%,var(--surface));color:var(--ink);white-space:nowrap}',
      '.x5-tag.cur{background:var(--accent);color:var(--surface)}',
      '.x5-g-m{font-size:.88rem;font-weight:600}.x5-g-e{font-size:.76rem;color:var(--muted)}.x5-g-n{font-size:.74rem;font-weight:600;color:var(--ochre)}',
      '.x5-note{margin:0;display:block;padding:10px 14px 10px 36px;position:relative;border-radius:10px;background:color-mix(in srgb,var(--bg) 60%,var(--surface));border:1px dashed var(--line);font-size:.84rem;line-height:1.65;color:var(--muted)}',
      '.x5-note>.x5-ic{position:absolute;left:12px;top:12px;color:var(--accent)}',
      '.x5-note b{color:var(--ink)}',
      '.x5-tl{list-style:none;margin:4px 0 0;padding:0;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:18px 12px}',
      '.x5-tl li{position:relative;padding:20px 6px 0 0;min-width:0}',
      '.x5-tl li::before{content:"";position:absolute;left:0;right:-12px;top:5px;height:2px;background:color-mix(in srgb,var(--accent) 30%,var(--line))}',
      '.x5-tl li:nth-child(5n)::before,.x5-tl li:last-child::before{right:0}',
      '.x5-tl li::after{content:"";position:absolute;left:0;top:0;width:12px;height:12px;border-radius:50%;box-sizing:border-box;background:var(--surface);border:3px solid var(--accent)}',
      '.x5-tl li.ge::after{background:var(--accent)}.x5-tl li.fut::after{border-style:dashed;border-width:2px}',
      '.x5-tl-top{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px}',
      '.x5-tl .d{font-family:var(--f-mono);font-size:.82rem;font-weight:600;color:var(--accent);font-variant-numeric:tabular-nums}',
      '.x5-tl .t{font-size:.68rem;font-weight:700;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:0 6px;line-height:1.55}',
      '.x5-tl li.ge .t{color:var(--accent);border-color:color-mix(in srgb,var(--accent) 45%,var(--line))}',
      '.x5-tl p{margin:0}.x5-tl .w{margin-top:4px;font-size:.88rem;font-weight:700;line-height:1.45}.x5-tl .x{margin-top:3px;font-size:.8rem;line-height:1.55;color:var(--muted)}.x5-tl .s{margin-top:4px;font-size:.7rem;color:var(--muted)}',
      '.x5-more{border:1px solid var(--line);border-radius:12px;background:var(--surface)}',
      '.x5-more>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:10px;padding:12px 16px;font-weight:700;font-size:.92rem}',
      '.x5-more>summary::-webkit-details-marker{display:none}',
      '.x5-more>summary::after{content:"+";margin-left:auto;color:var(--muted);font-family:var(--f-mono);font-weight:500}.x5-more[open]>summary::after{content:"−"}',
      '.x5-more-k{font-size:.7rem;font-weight:700;color:var(--accent);background:var(--accent-soft);border-radius:999px;padding:2px 8px}',
      '.x5-more-b{padding:0 16px 14px;display:grid;gap:12px;min-width:0}',
      '.x5-dl{margin:0;display:grid;grid-template-columns:minmax(118px,.26fr) minmax(0,1fr);border-top:1px solid var(--line)}',
      '.x5-dl dt,.x5-dl dd{margin:0;padding:9px 0;border-bottom:1px solid var(--line);font-size:.86rem;line-height:1.65}.x5-dl dt{font-weight:700;padding-right:12px}',
      '.x5-foot{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:flex-start;justify-content:space-between}',
      '.x5-srcs{flex:1 1 360px;min-width:0}.x5-srcs .src{margin:0}',
      '.x5-srcl{margin-top:6px;font-size:.76rem;color:var(--muted)}.x5-srcl summary{cursor:pointer;color:var(--accent);font-weight:600}',
      '.x5-srcl ol{margin:6px 0 0;padding-left:1.3em;display:grid;gap:4px;line-height:1.55}.x5-srcl a{color:inherit;text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--muted) 45%,transparent);text-underline-offset:2px;overflow-wrap:anywhere}',
      '.x5-csv{display:flex;flex-wrap:wrap;gap:6px}',
      '.x5-read .gi-read{margin:0}',
      '.x5-crit-w{display:grid;gap:10px;align-content:start;padding:16px;border-radius:14px;background:color-mix(in srgb,var(--bg) 55%,var(--surface));border:1px solid var(--line)}',
      '.x5-crit-h{margin:0;font-size:.92rem;font-weight:700}',
      '.x5-crit{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}',
      '.x5-c{display:grid;grid-template-columns:36px minmax(0,1fr);gap:10px;align-items:start;padding:12px;border-radius:12px;background:var(--surface);border:1px solid var(--line);min-width:0}',
      '.x5-c>i{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)}.x5-c>i .x5-ic{width:19px;height:19px}',
      '.x5-c>div{display:grid;gap:1px;min-width:0}.x5-c-n{font-size:.68rem;font-weight:700;color:var(--accent)}.x5-c b{font-size:.9rem;line-height:1.4}.x5-c small{font-size:.72rem;color:var(--muted);line-height:1.45}',
      '.x5-crit-f{margin:0;font-size:.72rem;color:var(--muted)}',
      '.x5-steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}',
      '.x5-steps li{position:relative;display:grid;gap:3px;align-content:start;padding:12px;border-radius:12px;background:color-mix(in srgb,var(--accent) 6%,var(--surface));border:1px solid color-mix(in srgb,var(--accent) 18%,var(--line));min-width:0}',
      '.x5-steps li:not(:last-child)::after{content:"";position:absolute;right:-9px;top:22px;width:8px;height:8px;border-top:2px solid var(--accent);border-right:2px solid var(--accent);transform:rotate(45deg);z-index:1}',
      '.x5-steps li.on{background:var(--nav-act);border-color:transparent;color:var(--nav-act-ink)}.x5-steps li.on .d,.x5-steps li.on .s{color:inherit;opacity:.85}',
      '.x5-steps .n{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:.74rem;font-weight:700;background:var(--accent);color:var(--surface)}.x5-steps li.on .n{background:var(--surface);color:var(--accent)}',
      '.x5-steps p{margin:0}.x5-steps .d{font-family:var(--f-mono);font-size:.78rem;font-weight:600;color:var(--accent)}.x5-steps .w{font-size:.84rem;font-weight:700;line-height:1.45}.x5-steps .s{font-size:.7rem;color:var(--muted)}',
      '.x5-board{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;align-items:start}',
      '.x5-r{display:grid;border-radius:14px;border:1px solid var(--line);background:var(--surface);overflow:hidden;min-width:0}',
      '.x5-r.is-cur{border-color:var(--accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 30%,transparent)}',
      '.x5-r-h{padding:12px 14px 10px;display:grid;gap:3px;background:linear-gradient(180deg,color-mix(in srgb,var(--c) 34%,var(--surface)),color-mix(in srgb,var(--c) 12%,var(--surface)));border-bottom:1px solid color-mix(in srgb,var(--c) 45%,var(--line))}',
      '.x5-r.sp .x5-r-h{background:repeating-linear-gradient(45deg,color-mix(in srgb,var(--c) 26%,var(--surface)) 0 6px,color-mix(in srgb,var(--c) 14%,var(--surface)) 6px 12px)}',
      '.x5-r-t{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px}.x5-r-t b{font-size:1.05rem;margin-right:2px}',
      '.x5-r-h p{margin:0}.x5-r-s{font-size:.8rem;font-weight:600;line-height:1.45}.x5-r-m{font-size:.72rem;color:var(--muted)}',
      '.x5-e{border-top:1px solid var(--line)}.x5-e:first-of-type{border-top:0}',
      '.x5-e>summary{cursor:pointer;list-style:none;display:grid;grid-template-columns:12px minmax(0,1fr) auto;gap:8px;align-items:baseline;padding:9px 12px}',
      '.x5-e>summary::-webkit-details-marker{display:none}',
      '.x5-e>summary::before{content:"";width:6px;height:6px;border-right:2px solid var(--accent);border-bottom:2px solid var(--accent);transform:translateY(-2px) rotate(-45deg);transition:transform .15s}',
      '.x5-e[open]>summary::before{transform:translateY(-3px) rotate(45deg)}',
      '.x5-e>summary:hover{background:color-mix(in srgb,var(--c) 10%,var(--surface))}',
      '.x5-e>summary b{font-size:.9rem;line-height:1.4}.x5-e>summary small{font-size:.72rem;color:var(--muted);white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.x5-e-b{display:grid;gap:8px;padding:2px 12px 12px 32px}',
      '.x5-e-d{margin:0;font-size:.8rem;line-height:1.6;color:var(--muted)}',
      '.x5-e-i{list-style:none;margin:0;padding:0;display:grid;gap:7px}.x5-e-i li{display:grid;gap:1px;font-size:.78rem;line-height:1.5}.x5-e-i li b{font-size:.8rem}.x5-e-i li span{color:var(--muted)}',
      '.x5-lnk{font-size:.8rem;font-weight:600;color:var(--accent);text-decoration:none}.x5-lnk:hover{text-decoration:underline}',
      '.x5-bnote{margin:0;font-size:.74rem;color:var(--muted);line-height:1.6}',
      '.x5-flow{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px}',
      '.x5-f{position:relative;display:grid;gap:3px;align-content:start;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:color-mix(in srgb,var(--bg) 55%,var(--surface));min-width:0}',
      '.x5-f:not(:last-child)::after{content:"";position:absolute;right:-13px;top:50%;width:8px;height:8px;border-top:2px solid var(--accent);border-right:2px solid var(--accent);transform:translateY(-50%) rotate(45deg)}',
      '.x5-f .k{font-size:.72rem;font-weight:700;color:var(--accent)}.x5-f b{font-size:.92rem}.x5-f .v{font-size:.78rem;line-height:1.55;color:var(--muted)}',
      '.x5-formula{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px 14px;padding:14px;border-radius:12px;background:var(--accent-soft)}',
      '.x5-fm-l{font-weight:700;font-size:.95rem}',
      '.x5-frac{display:inline-grid;text-align:center;font-size:.86rem;line-height:1.5}.x5-frac .u{padding:0 6px 4px;border-bottom:1.5px solid var(--ink)}.x5-frac .o{padding:4px 6px 0}',
      '.x5-tbw{overflow-x:auto}.x5-tb{width:100%;min-width:0;border-collapse:collapse;font-size:.86rem}.x5-tb tbody th{background:none;letter-spacing:0;color:var(--ink);font-size:.86rem}.x5-tb tr:last-child th,.x5-tb tr:last-child td{border-bottom:0}.x5-tb caption{text-align:left;font-size:.8rem;font-weight:700;color:var(--muted);padding:0 0 6px}',
      '.x5-tb th,.x5-tb td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.x5-tb thead th{font-size:.78rem;color:var(--muted)}.x5-tb tbody th{white-space:nowrap;font-weight:700;width:5em}',
      '.x5-p{margin:0;font-size:.86rem;line-height:1.65}',
      '@media (max-width:1000px){.x5-board{grid-template-columns:repeat(2,minmax(0,1fr))}.x5-steps{grid-template-columns:repeat(3,minmax(0,1fr))}.x5-steps li:nth-child(3n)::after{display:none}}',
      '@media (max-width:860px){.x5-hero{grid-template-columns:minmax(0,1fr)}.x5-hero3{grid-template-areas:"a" "m" "b";row-gap:18px}.x5-mapbox{max-width:360px}.x5-grp{grid-template-columns:repeat(2,minmax(0,1fr))}.x5-tl{grid-template-columns:repeat(2,minmax(0,1fr))}.x5-tl li::before,.x5-tl li:nth-child(5n)::before{right:-12px}.x5-tl li:nth-child(2n)::before,.x5-tl li:last-child::before{right:0}.x5-flow{grid-template-columns:repeat(2,minmax(0,1fr))}.x5-f:nth-child(2n)::after{display:none}}',
      '@media (max-width:560px){.x5{padding:18px 16px 14px;border-radius:16px;gap:16px}.x5-top{flex-wrap:wrap}.x5-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.x5-board{grid-template-columns:minmax(0,1fr)}',
      '.x5-tl{grid-template-columns:minmax(0,1fr);gap:0}.x5-tl li{padding:0 0 16px 24px}.x5-tl li::before,.x5-tl li:nth-child(n)::before{left:5px;right:auto;top:14px;bottom:0;width:2px;height:auto}.x5-tl li:last-child::before{display:none}.x5-tl li::after{top:3px}',
      '.x5-steps{grid-template-columns:minmax(0,1fr)}.x5-steps li{grid-template-columns:22px auto minmax(0,1fr);column-gap:10px;align-items:baseline}.x5-steps li .n{grid-row:span 3;align-self:start}.x5-steps li .w,.x5-steps li .s{grid-column:2/-1}.x5-steps li::after,.x5-steps li:nth-child(n)::after{display:block;right:auto;left:22px;top:auto;bottom:-8px;transform:rotate(135deg)}.x5-steps li:last-child::after{display:none}',
      '.x5-flow{grid-template-columns:minmax(0,1fr);gap:14px}.x5-f::after,.x5-f:nth-child(n)::after{display:block;right:auto;left:50%;top:auto;bottom:-11px;transform:translateX(-50%) rotate(135deg)}.x5-f:last-child::after{display:none}',
      '.x5-crit{gap:6px}.x5-c{grid-template-columns:minmax(0,1fr);gap:6px;padding:10px}.x5-c>i{width:30px;height:30px}.x5-c b{font-size:.84rem}',
      '.x5-steps{gap:8px}.x5-steps li{padding:9px 10px}.x5-dl{grid-template-columns:minmax(0,1fr)}.x5-dl dt{border-bottom:0;padding-bottom:0}}',
      '@media (prefers-reduced-motion:reduce){.x5-g,.x5-mg path,.x5-e>summary::before{transition:none}}'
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
    }
  };
})();
