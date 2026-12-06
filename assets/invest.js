/* 부동산 재테크 점검(#realty/invest) — 시군구를 고르면 7개 관점(공급·현금흐름·경기 순환·시장 구조·가치 회복·장기 보유·일자리)의
   긍정·중립·주의 신호와 근거 숫자를 한 화면에. 자료는 data/rtms/invest.json·data/rtms/invest/<코드>.json(scripts/build_invest.py).
   판정 기준은 이 사이트가 정한 참고 기준이며 투자 권유가 아니다. 전국 종합 순위는 관리자 로그인 때만 보인다.
   그래프 도구는 assets/realty.js(window.GBT.kit). 검증: tools/check/invest_check.js. window.GBIV(GBI 는 주요 경제지표 화면이 씀) */
(function () {
  'use strict';
  var V = window.GBV;
  if (!V) return;
  var el = V.el;
  var D = null, loading = null, SER = {}, K = null, BOX = null;
  var st = { code: '' };
  var VIEW = {
    sup: { no: '①', t: '공급', who: '역발상 · 샘 젤', ez: '집이 남아돌 때(미분양이 쌓일 때) 새 공급이 줄기 시작하면 몇 해 뒤 공급이 모자라질 수 있다고 보는 관점입니다. 남들이 꺼릴 때를 살핍니다.' },
    cash: { no: '②', t: '현금흐름', who: '임대수익 · 로버트 기요사키', ez: '집값이 오르기를 기다리기보다, 세를 놓아 매달 들어오는 돈이 대출 이자보다 많은지를 봅니다. 월세 수익률이 대출 금리보다 높아야 들고 있기 편합니다.' },
    cyc: { no: '③', t: '경기 순환', who: '호이트 순환 이론', ez: '부동산 값은 회복 → 확장 → 과열 → 수축을 되풀이한다는 가설입니다. 지금 가격이 오르는지 내리는지, 오랜 추세보다 높은지 낮은지로 어느 국면인지 가늠합니다(참고).' },
    mkt: { no: '④', t: '시장 구조', who: '디파스쿠알레·위튼 4사분면', ez: '전세(빌려 사는 시장)와 매매(사고파는 시장), 새 공급을 함께 봅니다. 전세가가 매매가를 받쳐 주고(전세가율 상승) 공급이 줄면 가격이 버티기 쉽다고 봅니다.' },
    val: { no: '⑤', t: '가치 회복', who: '기관 투자 방식', ez: '매매가는 고점보다 많이 내렸는데 전세가는 크게 안 내린 곳은, 실제 살려는 수요가 남아 있어 가격이 되돌아올 여지가 있다고 봅니다. 공매 낙찰가율은 시장이 매기는 값의 참고입니다.' },
    hold: { no: '⑥', t: '장기 보유', who: '도널드 브렌', ez: '오래 들고 갈 곳은 사람이 꾸준히 늘고 값이 크게 출렁이지 않는 곳이라는 관점입니다. 10년 인구 변화와 가격 변동성을 봅니다.' },
    job: { no: '⑦', t: '일자리', who: '이 사이트 고유', ez: '일자리가 느는 곳에 사람이 모이고 집이 필요해진다는 관점입니다. 종사자·국민연금 가입자 흐름과 공장·산업단지를 이 사이트의 산업 자료와 이어 봅니다.' }
  };
  var ORDER = ['sup', 'cash', 'cyc', 'mkt', 'val', 'hold', 'job'];
  var BANDS = ['전체', '~60', '60~85', '85~102', '102~135', '135~'];
  function fmt(v, d) { return K ? K.fmt(v, d) : (v == null ? '–' : Number(v).toLocaleString('ko-KR', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 })); }
  function sg(v, d) { return v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d == null ? 1 : d); }
  function ymL(t) { return t ? t.slice(0, 4) + '.' + t.slice(4, 6) : '–'; }
  function man(v) { return K && K.man ? K.man(v) : (v == null ? '–' : fmt(v) + '만 원'); }
  function bandLab(b) { return b === '전체' ? '전체 면적' : b === '~60' ? '60㎡ 이하' : b === '135~' ? '135㎡ 초과' : b.replace('~', '~') + '㎡'; }
  function J(u) { return window.GB && GB.json ? GB.json(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function load() {
    if (D) return Promise.resolve(D);
    if (!loading) loading = J('data/rtms/invest.json').then(function (d) { D = d; return d; }, function (e) { loading = null; throw e; });
    return loading;
  }
  function badge(s) { var b = el('span', 'iv-sig iv-' + ({ '긍정': 'pos', '중립': 'mid', '주의': 'neg' }[s] || 'na')); b.textContent = s; return b; }
  function line(parent, label, val, note) { var p = el('div', 'iv-kv'); p.appendChild(el('span', 'k', label)); var v = el('b', null, val); p.appendChild(v); if (note) p.appendChild(el('small', null, note)); parent.appendChild(p); return p; }
  function sidoList() { var s = {}, out = []; Object.keys(D.s).forEach(function (c) { var o = D.s[c]; if (!s[o.sido]) { s[o.sido] = 1; out.push(o.sido); } }); return out; }
  function codesOf(sido) { return Object.keys(D.s).filter(function (c) { return D.s[c].sido === sido; }).sort(); }
  function title(o) { return (o.sido === '세종' ? '' : o.sido + ' ') + o.n; }
  function pick(raw) {
    var m = /(?:^|\/)s=(\d{5})/.exec(raw || '');
    if (m && D.s[m[1]]) return m[1];
    if (st.code && D.s[st.code]) return st.code;
    return D.s['47190'] ? '47190' : Object.keys(D.s)[0];
  }
  function show(box, kit) {
    BOX = box; K = kit || (window.GBT && GBT.kit) || null;
    box.textContent = '';
    box.appendChild(el('p', 'note', '재테크 점검 자료를 불러오는 중입니다.'));
    load().then(function () { st.code = pick(K && K.raw ? K.raw.split('/').slice(1).join('/') : ''); render(); }, function () { box.textContent = ''; box.appendChild(el('p', 'note', '재테크 점검 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주십시오.')); });
  }
  function render() {
    var box = BOX, o = D.s[st.code], M = D.meta; box.textContent = '';
    box.setAttribute('data-sgg', st.code);
    var warn = el('div', 'iv-warn');
    warn.appendChild(el('b', null, '분석 도구이며 투자 권유가 아닙니다.'));
    warn.appendChild(document.createTextNode(' 공개 통계로 7개 관점의 신호를 긍정·중립·주의 3단계로 보여 줍니다. 판정 기준은 이 사이트가 정한 참고 기준이고, 실제 거래 판단은 개별 물건·자금 사정·세금을 따로 확인해야 합니다.'));
    box.appendChild(warn);
    // 지역 고르기
    var bar = el('div', 'iv-pick');
    var s1 = el('select', 'ec-sel'), s2 = el('select', 'ec-sel'); s1.setAttribute('aria-label', '시도'); s2.setAttribute('aria-label', '시군구');
    sidoList().forEach(function (s) { var op = el('option', null, s); op.value = s; if (s === o.sido) op.selected = true; s1.appendChild(op); });
    codesOf(o.sido).forEach(function (c) { var op = el('option', null, D.s[c].n); op.value = c; if (c === st.code) op.selected = true; s2.appendChild(op); });
    s1.onchange = function () { go(codesOf(s1.value)[0]); };
    s2.onchange = function () { go(s2.value); };
    var lb1 = el('label'), lb2 = el('label'); lb1.appendChild(el('span', null, '시도')); lb1.appendChild(s1); lb2.appendChild(el('span', null, '시군구')); lb2.appendChild(s2);
    bar.appendChild(lb1); bar.appendChild(lb2);
    var lk = el('div', 'iv-links'); lk.appendChild(el('span', 'k', '같은 지역 보기'));
    var kc = (o.kc || [])[0];
    [['아파트 실거래', '#realty/apt/s=' + st.code], ['전월세', '#realty/rent/s=' + st.code], ['부동산 지도', 'land/#apt/' + st.code], kc ? ['지역 분석(산업·고용)', '#analysis/' + kc] : null, kc && kc.length === 5 ? ['인구·지역소멸', '#analysis/pop/' + kc] : null].filter(Boolean).forEach(function (x) {
      var a = el('a', null, x[0]); a.href = x[1]; lk.appendChild(a);
      a.addEventListener('click', function () { if (window.GB && GB.oneBack) GB.oneBack.set({ back: 'index.html#realty/invest/s=' + st.code, label: title(o) + ' 재테크 점검', to: x[1], what: x[0] }); });
    });
    bar.appendChild(lk);
    box.appendChild(bar);
    var hd = el('div', 'iv-head');
    hd.appendChild(el('h3', null, title(o) + ' 재테크 점검'));
    var cnt = { '긍정': 0, '중립': 0, '주의': 0 }; ORDER.forEach(function (k) { var s = o.sig[k][0]; if (cnt[s] != null) cnt[s]++; });
    hd.appendChild(el('p', 'sub', '7개 관점 중 긍정 ' + cnt['긍정'] + ' · 중립 ' + cnt['중립'] + ' · 주의 ' + cnt['주의'] + (7 - cnt['긍정'] - cnt['중립'] - cnt['주의'] ? ' · 자료 없음 ' + (7 - cnt['긍정'] - cnt['중립'] - cnt['주의']) : '') +
      ' · 실거래는 최근 12개월(' + ymL(M.win[0]) + '~' + ymL(M.win[1]) + ') · 계산 ' + M.built));
    (o.notes || []).forEach(function (n) { hd.appendChild(el('p', 'iv-note', '※ ' + n)); });
    box.appendChild(hd);
    var g = el('div', 'iv-grid'); box.appendChild(g);
    ORDER.forEach(function (k) { g.appendChild(cardOf(k, o)); });
    flowCard(box, o);
    bandCard(box, o);
    calcs(box, o);
    adminRank(box);
    var src = el('p', 'iv-src');
    src.textContent = '자료: ' + Object.keys(M.src).map(function (k) { return M.src[k]; }).join(' · ') + '. 거래가 ' + M.thin + '건 미만인 면적대·지역은 ※(믿기 어려움)로 표시하고 신호 판정에서 뺍니다.';
    box.appendChild(src);
    if (window.GB && GB.setPageMeta) GB.setPageMeta({ title: title(o) + ' 재테크 점검' });
  }
  function go(code) {
    if (!code || !D.s[code]) return;
    st.code = code;
    var h = '#realty/invest/s=' + code;
    if (location.hash !== h) history.replaceState(null, '', h);
    render();
  }
  function cardOf(k, o) {
    var V0 = VIEW[k], sgn = o.sig[k], c = el('section', 'iv-card'); c.setAttribute('data-k', k); c.setAttribute('data-sig', sgn[0]);
    var top = el('div', 'iv-top'); top.appendChild(el('span', 'no', V0.no)); var t = el('div', 'tt'); t.appendChild(el('b', null, V0.t)); t.appendChild(el('small', null, V0.who)); top.appendChild(t); top.appendChild(badge(sgn[0])); c.appendChild(top);
    c.appendChild(el('p', 'why', sgn[1]));
    var body = el('div', 'iv-body'); c.appendChild(body);
    var src = '', notes = [];
    if (k === 'sup') {
      var s = o.sup || {};
      if (s.u != null) { line(body, '미분양(' + ymL(s.last) + ')', fmt(s.u) + '호'); line(body, '3개월 전 · 12개월 전', fmt(s.u3) + ' · ' + fmt(s.u12) + '호'); line(body, '최근 12개월 최고', fmt(s.mx12) + '호'); }
      if (s.permit) line(body, '시도 인허가 12개월', fmt(s.permit.a) + '호', '앞 12개월 ' + fmt(s.permit.b) + '호');
      if (s.start) line(body, '시도 착공 12개월', fmt(s.start.a) + '호', '앞 12개월 ' + fmt(s.start.b) + '호');
      if (s.note) notes.push(s.note);
      notes.push('인허가·착공은 시군구 공표가 없어 시도 값');
      src = D.meta.src.sup;
    } else if (k === 'cash') {
      var b = o.bands[o.mb] || o.bands['전체'];
      if (b) {
        line(body, '임대수익률(' + bandLab(o.mb || '전체') + ')', b.yld == null ? '–' : fmt(b.yld, 2) + '%');
        line(body, '주택담보대출 금리(' + ymL(D.meta.mrate.t) + ')', fmt(D.meta.mrate.v, 2) + '%');
        if (b.yld != null) line(body, '스프레드', sg(b.yld - D.meta.mrate.v, 2) + '%p');
        if (b.r) line(body, '표본', '매매 ' + fmt(b.s[0]) + '건 · 월세 ' + fmt(b.r[3]) + '건');
      }
      notes.push('같은 면적대·같은 12개월의 매매 중위, 월세 보증금·월세 중위로 계산. 대출 금리는 전국 값(시군구 공표 없음)');
      src = D.meta.src.rtms + ' · ' + D.meta.src.rate;
    } else if (k === 'cyc') {
      var y = o.cyc;
      if (y) { line(body, '국면', (y.ph || '–') + '(참고)'); line(body, '6개월 · 12개월 변화', sg(y.d6, 2) + '% · ' + sg(y.d12, 2) + '%'); line(body, '10년 추세 대비', y.gap == null ? '–' : sg(y.gap, 1) + '%'); line(body, '기준 달', ymL(y.last)); }
      if (o.idx && o.idx.note) notes.push(o.idx.note);
      notes.push('순환 주기는 학설(가설)이라 신호는 참고로만 보십시오');
      src = o.idx && o.idx.kind === 'idx' ? D.meta.src.idx : D.meta.src.rtms;
    } else if (k === 'mkt') {
      var mb = o.mb || '전체', bb = o.bands[mb];
      if (bb) { line(body, '전세가율(' + bandLab(mb) + ')', bb.jr == null ? '–' : fmt(bb.jr, 1) + '%', '앞 12개월 ' + (bb.jrq == null ? '–' : fmt(bb.jrq, 1) + '%')); }
      if (o.cyc && o.cyc.d12 != null) line(body, '매매 12개월', sg(o.cyc.d12, 2) + '%');
      if (o.jeon && o.jeon.d12 != null) line(body, '전세 12개월', sg(o.jeon.d12, 2) + '%');
      if (o.sup && o.sup.u != null && o.sup.u12 != null) line(body, '미분양 12개월 증감', sg(o.sup.u - o.sup.u12, 0) + '호');
      notes.push('아래 ‘가격·전세·미분양 흐름’ 그래프에 세 시장을 함께 그렸습니다');
      src = D.meta.src.rtms + ' · ' + D.meta.src.idx;
    } else if (k === 'val') {
      if (o.cyc) line(body, '매매 고점 대비', sg(o.cyc.dd, 1) + '%', '고점 ' + ymL(o.cyc.pk));
      if (o.jeon) line(body, '전세 고점 대비', sg(o.jeon.dd, 1) + '%', '고점 ' + ymL(o.jeon.pk));
      var a = o.auc;
      if (a) {
        if (a.v != null) line(body, '공매 낙찰가율(주거용)', fmt(a.v, 1) + '%', (a.lv === 'sgg' ? '이 시군구 ' : o.sido + ' 전체 ') + fmt(a.n) + '건 · ' + ymL(a.win[0]) + '~' + ymL(a.win[1]));
        else line(body, '공매 낙찰가율(주거용)', '※', '낙찰 ' + fmt(a.n) + '건');
        if (a.lv === 'sido') notes.push('이 시군구 낙찰이 ' + a.nsgg + '건뿐이라 ' + o.sido + ' 전체 값');
      }
      src = D.meta.src.idx + ' · ' + D.meta.src.auc;
    } else if (k === 'hold') {
      if (o.pop) line(body, '10년 인구 증감', sg(o.pop.g10, 1) + '%', o.pop.y + '년 말 ' + fmt(o.pop.pop) + '명');
      if (o.cyc && o.cyc.vol != null && o.idx && o.idx.kind === 'idx') line(body, '가격 변동성(월, 10년)', fmt(o.cyc.vol, 2) + '%p', '하위 3분의 1 ≤ ' + fmt(D.meta.vol_t[0], 2) + ' · 상위 ≥ ' + fmt(D.meta.vol_t[1], 2));
      src = D.meta.src.pop + ' · ' + D.meta.src.idx;
    } else if (k === 'job') {
      var jb = o.job;
      if (jb) {
        line(body, '종사자 연평균(2019→2024)', sg(jb.c5, 2) + '%', '전국 ' + sg(jb.nat5, 2) + '%');
        line(body, '국민연금 한 달 순증', sg(jb.net, 0) + '명', '가입자 ' + fmt(jb.emp) + '명의 ' + sg(jb.netp, 2) + '%');
        line(body, '등록공장 · 산업단지 안', fmt(jb.fac) + ' · ' + fmt(jb.fin) + '곳');
        line(body, '상장사 공장', fmt(jb.lfac) + '곳');
      }
      src = D.meta.src.job;
    }
    notes.forEach(function (n) { c.appendChild(el('p', 'iv-note', '※ ' + n)); });
    var det = el('details', 'iv-more'); det.appendChild(el('summary', null, '이 관점은 · 판정 기준'));
    det.appendChild(el('p', null, V0.ez));
    det.appendChild(el('p', 'rule', D.meta.rule[k]));
    c.appendChild(det);
    c.appendChild(el('p', 'iv-src', src));
    return c;
  }
  function flowCard(box, o) {
    var c = el('section', 'chart-card ec-card iv-flow');
    var top = el('div', 'card-top'); top.appendChild(el('h4', null, '가격·전세·미분양 흐름(최근 10년)')); c.appendChild(top);
    c.appendChild(el('p', 'sub', '선: 아파트 매매·전세 가격(첫 달 = 100) · 막대: 미분양(호). 시장 구조 관점의 세 시장을 한 그래프에 겹쳤습니다.'));
    var b = el('div', 'chart'); c.appendChild(b); box.appendChild(c);
    var code = st.code;
    if (!SER[code]) SER[code] = J('data/rtms/invest/' + code + '.json').catch(function () { return null; });
    SER[code].then(function (d) {
      if (st.code !== code) return;
      if (!d || !K) { b.appendChild(el('p', 'note', '그래프 자료가 없습니다.')); return; }
      var base = function (a) { var f = null; a.forEach(function (x) { if (f == null && x != null) f = x; }); return a.map(function (x) { return x == null || !f ? null : Math.round(x / f * 10000) / 100; }); };
      var m0 = K.mi(d.t0), ts = d.sale.map(function (_, i) { return K.tOf(m0 + i); });
      var lines = [{ name: d.kind === 'idx' ? '매매가격지수' : '매매 ㎡당 중위(실거래)', v: base(d.sale), cls: 'a', d: 1 }];
      if (d.jeon && d.jeon.some(function (x) { return x != null; })) lines.push({ name: '전세가격지수', v: base(d.jeon), cls: 'k', d: 1 });
      var bars = d.u && d.u.some(function (x) { return x != null; }) ? [{ name: '미분양', v: d.u, cls: 'b' }] : [];
      K.chart(b, { t: ts, lab: K.ym, tick: K.mTick, bars: bars, lines: lines, bu: '호', aria: '가격·전세·미분양 흐름' });
      if (K.legend) K.legend(c, lines.map(function (l) { return [l.name, l.cls]; }).concat(bars.length ? [['미분양(호)', 'b', 'bar']] : []));
    });
  }
  function bandCard(box, o) {
    var c = el('section', 'chart-card ec-card iv-band');
    var top = el('div', 'card-top'); top.appendChild(el('h4', null, '면적대별 임대수익률·전세가율(최근 12개월)')); c.appendChild(top);
    c.appendChild(el('p', 'sub', '같은 면적대·같은 기간(' + ymL(D.meta.win[0]) + '~' + ymL(D.meta.win[1]) + ') 실거래 중위값. 표본이 ' + D.meta.thin + '건 미만이면 ※.'));
    var wrap = el('div', 'iv-scroll'), t = el('table', 'wt'), hr = el('tr');
    ['전용면적', '매매 건수', '매매 중위', '월세 건수', '월세 보증금 중위', '월세 중위', '임대수익률', '전세 건수', '전세 중위', '전세가율', '앞 12개월 전세가율'].forEach(function (h) { hr.appendChild(el('th', null, h)); });
    t.appendChild(hr);
    BANDS.forEach(function (bk) {
      var b = o.bands[bk]; if (!b) return;
      var r = b.r || [], tr = el('tr'); if (bk === o.mb) tr.className = 'on';
      [bandLab(bk) + (bk === o.mb ? ' (판정)' : ''), fmt(b.s[0]), man(b.s[1]), r.length ? fmt(r[3]) : '–', r.length ? man(r[4]) : '–', r.length && r[5] != null ? fmt(r[5]) + '만 원' : '–',
        b.yld == null ? '–' : fmt(b.yld, 2) + '%' + (b.thin ? ' ※' : ''), r.length ? fmt(r[0]) : '–', r.length ? man(r[1]) : '–', b.jr == null ? '–' : fmt(b.jr, 1) + '%' + (b.thin ? ' ※' : ''), b.jrq == null ? '–' : fmt(b.jrq, 1) + '%'].forEach(function (v, i) { tr.appendChild(el('td', i ? null : 'l', v)); });
      t.appendChild(tr);
    });
    wrap.appendChild(t); c.appendChild(wrap);
    if (!Object.keys(o.bands).some(function (k) { return k !== '전체' && o.bands[k].r; })) c.appendChild(el('p', 'iv-note', '※ 면적대별 전월세 집계는 실거래 자료를 다시 모으는 중이라 지금은 전체 면적 값만 있습니다.'));
    box.appendChild(c);
  }
  function calcs(box, o) { // 계산기 3종(assets/invest-calc.js): 기본값 = 고른 지역의 판정 면적대 실거래 중위값
    var hold = el('div', 'ic-hold'); box.appendChild(hold);
    var mb = o.mb || '전체', b = o.bands[mb] || {}, r = b.r || [], M = D.meta, d = new Date(), today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var ctx = { band: title(o) + ' ' + bandLab(mb), price: b.s ? b.s[1] : '', dep: r[4] != null ? r[4] : '', rent: r[5] != null ? r[5] : '', rate: M.mrate ? M.mrate.v : '', rateT: M.mrate ? ymL(M.mrate.t) : '–',
      rateSrc: '한국은행 예금은행 주택담보대출 가중평균금리(신규취급액) ' + (M.mrate ? ymL(M.mrate.t) : ''), today: today, sido: o.sido };
    var go2 = function () { if (window.GBIC && GBIC.render) GBIC.render(hold, ctx); else hold.appendChild(el('p', 'note', '계산기를 불러오는 중입니다.')); };
    if (window.GBIC && GBIC.render) go2();
    else { var t0 = Date.now(), iv = setInterval(function () { if ((window.GBIC && GBIC.render) || Date.now() - t0 > 15000) { clearInterval(iv); if (document.body.contains(hold)) go2(); } }, 200); }
  }
  function adminRank(box) { // 관리자 전용: 전국 종합 점수 순위(긍정 수 − 주의 수). 추천 목록으로 읽힐 수 있어 공개 화면에는 그리지 않는다
    if (!(window.GB && GB.vault && GB.vault.unlocked())) return;
    var c = el('section', 'chart-card ec-card iv-rank'); c.setAttribute('data-admin', '');
    var top = el('div', 'card-top'); top.appendChild(el('h4', null, '전국 종합 점수 순위(관리자 전용)')); c.appendChild(top);
    c.appendChild(el('p', 'sub', '점수 = 긍정 관점 수 − 주의 관점 수(자료 없음은 빼고, 경기 순환은 참고라 빼고 계산). 연구용 정렬이며 추천 목록이 아닙니다.'));
    var rows = Object.keys(D.s).map(function (cd) { var o = D.s[cd], p = 0, n = 0, na = 0; ORDER.forEach(function (k) { if (k === 'cyc') return; var s = o.sig[k][0]; if (s === '긍정') p++; else if (s === '주의') n++; else if (s === '자료 없음') na++; }); return { c: cd, o: o, sc: p - n, p: p, n: n, na: na }; })
      .sort(function (a, b) { return b.sc - a.sc || b.p - a.p || a.na - b.na; });
    var wrap = el('div', 'iv-scroll'), t = el('table', 'wt'), hr = el('tr');
    ['순위', '시군구', '점수', '긍정', '주의', '자료 없음'].concat(ORDER.map(function (k) { return VIEW[k].t; })).forEach(function (h) { hr.appendChild(el('th', null, h)); }); t.appendChild(hr);
    rows.forEach(function (x, i) { var tr = el('tr'); [String(i + 1), title(x.o), sg(x.sc, 0), String(x.p), String(x.n), String(x.na)].concat(ORDER.map(function (k) { return x.o.sig[k][0]; })).forEach(function (v, j) { tr.appendChild(el('td', j === 1 ? 'l' : null, v)); }); tr.style.cursor = 'pointer'; tr.onclick = function () { go(x.c); window.scrollTo(0, 0); }; t.appendChild(tr); });
    wrap.appendChild(t); c.appendChild(wrap); box.appendChild(c);
  }
  window.GBIV = { show: show };
  // realty.js 가 먼저 '재테크 점검' 탭을 그려 두었으면 다시 그림
  var pend = document.querySelector('#realty-root .iv-pend');
  if (pend && window.GBT) { var bx = pend.parentNode; show(bx, GBT.kit); }
})();
