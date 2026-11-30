/* 직접 계산해 보기 모음(주요 경제지표 소개 화면 아래): 숫자를 넣으면 계산식·결과·읽는 문장이 바로 나온다.
   계산은 모두 이 화면 안에서 하고 어디에도 보내지 않는다. 입지계수·연평균 증가율·생산유발 단계 카드는 index.html에 있고(site.js),
   여기서는 분야 고르기·찾기 막대와 나머지 계산기를 그 아래에 더한다. */
(function () {
  'use strict';
  var root = document.querySelector('#indicators .calcs');
  if (!root) return;

  // ── 숫자 도우미 ──
  function num(s) { var v = parseFloat(String(s == null ? '' : s).replace(/[^0-9.\-]/g, '')); return isFinite(v) ? v : NaN; }
  // 목록: 쉼표·공백·줄바꿈으로 나누되, '1,050'처럼 쉼표 뒤가 세 자리면 천 단위 쉼표로 본다
  function list(s) {
    var t = String(s || '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
    return t.split(/[\s,，、;\/]+/).map(num).filter(function (v) { return isFinite(v); });
  }
  function fmt(x, d) {
    if (!isFinite(x)) return '–';
    var v = Number(x).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
    return v.charAt(0) === '-' ? '−' + v.slice(1) : v;
  }
  function sg(x, d) { return (x > 0 ? '+' : '') + fmt(x, d); }
  function won(x) { // 큰 금액은 억·만 단위로
    var a = Math.abs(x), s = x < 0 ? '−' : '';
    if (a >= 1e8) { var e = Math.floor(a / 1e8), m = Math.round((a - e * 1e8) / 1e4); return s + fmt(e) + '억' + (m ? ' ' + fmt(m) + '만' : '') + ' 원'; }
    return s + fmt(Math.round(a)) + '원';
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // ── 계산기 정의 ──
  // f: [키, 이름, 기본값, 종류(n 숫자·t 목록·s 고르기), 고르기 항목]
  var CATS = [['money', '돈·물가'], ['grow', '성장·변화'], ['region', '지역산업'], ['pop', '인구'], ['house', '부동산'], ['trade', '무역'], ['stat', '통계 기초']];
  var C = [
    // 돈·물가
    { id: 'real', cat: 'money', name: '실질 증가율', q: '물가를 빼면 실제로 얼마나 늘었나',
      f: [['g', '명목 증가율(%)', '5.0'], ['p', '물가 상승률(%)', '3.0']],
      run: function (v) {
        var r = ((1 + v.g / 100) / (1 + v.p / 100) - 1) * 100;
        return { out: sg(r, 2), u: '%', eq: '(1 + 명목 ' + fmt(v.g, 1) + '%) ÷ (1 + 물가 ' + fmt(v.p, 1) + '%) − 1',
          why: ['단순히 빼면 ' + sg(v.g - v.p, 1) + '%p이지만 정확한 실질 증가율은 ' + sg(r, 2) + '%입니다.', r < 0 ? '물가보다 덜 늘어 실제 구매력은 줄었습니다.' : '물가보다 더 늘어 실제 구매력도 늘었습니다.'] };
      } },
    { id: 'loan', cat: 'money', name: '대출 상환액', q: '매달 얼마씩 갚게 되나',
      f: [['P', '대출금(원)', '100,000,000'], ['i', '연이율(%)', '4.5'], ['n', '기간(개월)', '360'], ['m', '갚는 방식', '원리금균등', 's', ['원리금균등', '원금균등', '만기일시']]],
      run: function (v) {
        var P = v.P, r = v.i / 1200, n = Math.round(v.n);
        if (!(P > 0 && n > 0 && v.i >= 0)) return { err: '대출금과 기간은 0보다 커야 합니다.' };
        var first, last, intr;
        if (v.m === '원리금균등') { first = last = r ? P * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1) : P / n; intr = first * n - P; }
        else if (v.m === '원금균등') { first = P / n + P * r; last = P / n + P / n * r; intr = r * P * (n + 1) / 2; }
        else { first = P * r; last = P + P * r; intr = P * r * n; }
        return { out: won(Math.round(first)), u: v.m === '만기일시' ? '매달 이자' : '첫 달', eq: v.m === '원리금균등' ? '대출금 × 월이율 × (1+월이율)^개월 ÷ ((1+월이율)^개월 − 1)' : v.m === '원금균등' ? '대출금 ÷ 개월 + 남은 원금 × 월이율' : '대출금 × 월이율(마지막 달에 원금 일시 상환)',
          why: ['총 이자 ' + won(Math.round(intr)) + ', 총 상환액 ' + won(Math.round(P + intr)) + '(원금의 ' + fmt((P + intr) / P * 100, 1) + '%)입니다.',
            v.m === '원리금균등' ? '매달 같은 금액을 갚습니다.' : v.m === '원금균등' ? '마지막 달에는 ' + won(Math.round(last)) + '으로 줄어듭니다.' : '마지막 달에 원금 ' + won(P) + '과 이자를 함께 갚습니다.',
            '실제 대출은 금리 변동·중도상환·수수료에 따라 달라지는 참고용 계산입니다.'],
          bars: [['원금', P], ['이자', intr]] };
      } },
    { id: 'save', cat: 'money', name: '예금·적금 이자', q: '만기에 얼마를 받나',
      f: [['m', '상품', '정기예금(단리)', 's', ['정기예금(단리)', '정기예금(월복리)', '정기적금(단리)']], ['A', '금액(원, 적금은 매달)', '10,000,000'], ['i', '연이율(%)', '3.0'], ['n', '기간(개월)', '12']],
      run: function (v) {
        var A = v.A, r = v.i / 100, n = Math.round(v.n), base, intr;
        if (!(A > 0 && n > 0 && r >= 0)) return { err: '금액과 기간은 0보다 커야 합니다.' };
        if (v.m === '정기예금(단리)') { base = A; intr = A * r * n / 12; }
        else if (v.m === '정기예금(월복리)') { base = A; intr = A * (Math.pow(1 + r / 12, n) - 1); }
        else { base = A * n; intr = A * r / 12 * n * (n + 1) / 2; }
        var tax = intr * 0.154;
        return { out: won(Math.round(intr)), u: '이자(세전)', eq: v.m === '정기적금(단리)' ? '매달 금액 × 연이율 ÷ 12 × 개월(개월+1) ÷ 2' : v.m === '정기예금(월복리)' ? '원금 × ((1 + 연이율÷12)^개월 − 1)' : '원금 × 연이율 × 개월 ÷ 12',
          why: ['넣은 돈 ' + won(base) + ', 만기 금액(세전) ' + won(Math.round(base + intr)) + '입니다.', '일반과세(이자소득세 14% + 지방소득세 1.4%)를 떼면 이자는 ' + won(Math.round(intr - tax)) + '입니다.', v.m === '정기적금(단리)' ? '적금은 마지막에 넣은 돈일수록 이자가 붙는 기간이 짧아, 표시 금리보다 실제 이자가 적습니다.' : ''] };
      } },
    { id: 'fx', cat: 'money', name: '환율 환산', q: '외화로 얼마, 원화로 얼마',
      f: [['a', '외화 금액', '1,000'], ['r', '환율(외화 1단위당 원)', '1,400'], ['k', '원화 금액(원)', '1,000,000']],
      run: function (v) {
        if (!(v.r > 0)) return { err: '환율은 0보다 커야 합니다.' };
        return { out: won(Math.round(v.a * v.r)), u: '', eq: '외화 × 환율 = 원화, 원화 ÷ 환율 = 외화',
          why: ['외화 ' + fmt(v.a, 2) + '는 ' + won(Math.round(v.a * v.r)) + '입니다.', '원화 ' + won(v.k) + '은 외화 ' + fmt(v.k / v.r, 2) + '입니다.', '환율이 10% 오르면(원화 약세) 같은 외화를 사는 데 원화가 10% 더 듭니다.'] };
      } },
    { id: 'double', cat: 'money', name: '두 배가 되는 기간', q: '이 속도면 몇 년 만에 두 배가 되나',
      f: [['g', '연 증가율(이자율, %)', '6']],
      run: function (v) {
        if (!(v.g > 0)) return { err: '0보다 큰 증가율을 넣어 주세요.' };
        var y = Math.log(2) / Math.log(1 + v.g / 100);
        return { out: fmt(y, 1), u: '년', eq: 'ln 2 ÷ ln(1 + 증가율)', why: ['어림셈인 72의 법칙(72 ÷ ' + fmt(v.g, 1) + ')으로는 ' + fmt(72 / v.g, 1) + '년입니다.', '같은 속도라면 ' + fmt(y * 2, 1) + '년 뒤에는 네 배가 됩니다.'] };
      } },
    // 성장·변화
    { id: 'need', cat: 'grow', name: '목표까지 필요한 증가율', q: '목표에 닿으려면 해마다 몇 %씩 커야 하나',
      f: [['a', '지금 값', '1,000'], ['b', '목표 값', '1,500'], ['n', '남은 기간(년)', '5']],
      run: function (v) {
        if (!(v.a > 0 && v.b > 0 && v.n > 0)) return { err: '값과 기간은 0보다 커야 합니다.' };
        var r = (Math.pow(v.b / v.a, 1 / v.n) - 1) * 100;
        return { out: sg(r, 2), u: '% / 년', eq: '(목표 ÷ 지금)^(1 ÷ 기간) − 1', why: ['기간 전체로는 ' + sg((v.b / v.a - 1) * 100, 1) + '%를 늘려야 합니다.', '해마다 ' + sg(r, 2) + '%씩 늘면 ' + fmt(v.n) + '년 뒤 ' + fmt(v.b) + '에 닿습니다.'] };
      } },
    { id: 'future', cat: 'grow', name: '이대로 가면 몇 년 뒤', q: '지금 속도가 이어지면 얼마가 되나',
      f: [['a', '지금 값', '1,000'], ['g', '연 증가율(%)', '3'], ['n', '기간(년)', '10']],
      run: function (v) {
        var b = v.a * Math.pow(1 + v.g / 100, v.n);
        return { out: fmt(b, b < 100 ? 1 : 0), u: '', eq: '지금 × (1 + 증가율)^기간', why: [fmt(v.n) + '년 동안 ' + sg((b / v.a - 1) * 100, 1) + '% 바뀝니다.', '해마다 같은 비율로 바뀐다고 본 단순 추세이며 전망치가 아닙니다.'] };
      } },
    { id: 'chg', cat: 'grow', name: '증감률과 배수', q: '얼마나 늘었고 몇 배인가',
      f: [['a', '이전 값', '820'], ['b', '이후 값', '1,050']],
      run: function (v) {
        if (!(v.a !== 0)) return { err: '이전 값이 0이면 증감률을 계산할 수 없습니다.' };
        var r = (v.b - v.a) / Math.abs(v.a) * 100;
        return { out: sg(r, 1), u: '%', eq: '(이후 − 이전) ÷ 이전 × 100', why: ['차이는 ' + sg(v.b - v.a, 0) + ', 이후 값은 이전의 ' + fmt(v.b / v.a, 2) + '배입니다.'] };
      } },
    { id: 'pctp', cat: 'grow', name: '%와 %p 구분', q: '비율의 변화는 몇 %p인가',
      f: [['a', '이전 비율(%)', '3.5'], ['b', '이후 비율(%)', '4.2']],
      run: function (v) {
        var d = v.b - v.a, rel = v.a ? d / v.a * 100 : NaN;
        return { out: sg(d, 2), u: '%p', eq: '이후 비율 − 이전 비율', why: ['비율끼리의 차이는 %p(퍼센트포인트)로 씁니다.', '같은 변화를 상대 변화로 말하면 ' + sg(rel, 1) + '%입니다(“' + fmt(v.a, 1) + '%에서 ' + fmt(v.b, 1) + '%로 ' + sg(rel, 1) + '% 늘었다”).'] };
      } },
    { id: 'contrib', cat: 'grow', name: '기여도와 기여율', q: '전체 증가에 이 부분이 얼마나 보탰나',
      f: [['T0', '전체 이전', '1,000'], ['T1', '전체 이후', '1,100'], ['P0', '부분 이전', '300'], ['P1', '부분 이후', '360']],
      run: function (v) {
        if (!(v.T0 > 0)) return { err: '전체 이전 값은 0보다 커야 합니다.' };
        var dT = v.T1 - v.T0, dP = v.P1 - v.P0, c = dP / v.T0 * 100, sh = dT ? dP / dT * 100 : NaN;
        return { out: sg(c, 2), u: '%p(기여도)', eq: '기여도 = 부분 증가분 ÷ 전체 이전 × 100, 기여율 = 부분 증가분 ÷ 전체 증가분 × 100',
          why: ['전체 증가율 ' + sg(dT / v.T0 * 100, 2) + '% 가운데 ' + sg(c, 2) + '%p가 이 부분 몫입니다.', '기여율은 ' + fmt(sh, 1) + '%로, 전체 증가분 ' + fmt(dT) + ' 가운데 ' + fmt(dP) + '을 이 부분이 만들었습니다.'] };
      } },
    { id: 'gap', cat: 'grow', name: '성장격차', q: '같은 기간 전국보다 빨리 컸나',
      f: [['a', '지역 증가율(%)', '4.2'], ['b', '전국 증가율(%)', '2.8']],
      run: function (v) {
        var d = v.a - v.b;
        return { out: sg(d, 1), u: '%p', eq: '지역 증가율 − 전국 증가율', why: [d > 0 ? '전국보다 빠르게 커서 전국 안 비중이 커지는 중입니다.' : d < 0 ? '전국보다 느리게 커서 전국 안 비중이 작아지는 중입니다.' : '전국과 같은 속도입니다.'] };
      } },
    { id: 'index', cat: 'grow', name: '지수로 바꾸기(기준=100)', q: '단위가 달라도 같은 출발선에서 비교',
      f: [['v', '값 목록(쉼표로 구분)', '820, 865, 910, 978, 1,050', 't'], ['b', '기준 순번(1부터)', '1']],
      run: function (v) {
        var L = list(v.v), k = Math.round(v.b) - 1;
        if (L.length < 2 || !(k >= 0 && k < L.length) || !L[k]) return { err: '값을 두 개 이상 넣고, 기준 순번은 그 안에서 골라 주세요.' };
        var ix = L.map(function (x) { return x / L[k] * 100; });
        return { out: fmt(ix[ix.length - 1], 1), u: '(마지막 값)', eq: '각 값 ÷ 기준 값 × 100', why: ['지수: ' + ix.map(function (x) { return fmt(x, 1); }).join(', '), '마지막 값은 기준보다 ' + sg(ix[ix.length - 1] - 100, 1) + '% 바뀌었습니다.'], bars: ix.map(function (x, i) { return [String(i + 1), x]; }) };
      } },
    // 지역산업
    { id: 'share', cat: 'region', name: '전국 대비 점유율', q: '전국 무대에서 얼마나 큰 몫인가',
      f: [['a', '지역 값(예: 종사자)', '42,000'], ['b', '전국 값', '610,000'], ['c', '지역 인구', '2,540,000'], ['d', '전국 인구', '51,200,000']],
      run: function (v) {
        if (!(v.b > 0)) return { err: '전국 값은 0보다 커야 합니다.' };
        var s = v.a / v.b * 100, p = v.d > 0 ? v.c / v.d * 100 : NaN;
        return { out: fmt(s, 2), u: '%', eq: '지역 값 ÷ 전국 값 × 100', why: isFinite(p) ? ['지역 인구 비중은 ' + fmt(p, 2) + '%이므로, 인구 몫의 ' + fmt(s / p, 2) + '배입니다.', s > p ? '인구에 견줘 이 산업이 더 큰 지역입니다.' : '인구에 견줘 이 산업이 작은 지역입니다.'] : [] };
      } },
    { id: 'base', cat: 'region', name: '기반 일자리(입지계수법)', q: '지역 밖을 상대로 버는 일자리는 몇 개인가',
      f: [['a', '지역 해당 산업 종사자', '18,000'], ['b', '지역 전체 종사자', '420,000'], ['c', '전국 해당 산업 종사자', '420,000'], ['d', '전국 전체 종사자', '25,600,000']],
      run: function (v) {
        if (!(v.b > 0 && v.c > 0 && v.d > 0)) return { err: '전체 종사자와 전국 값은 0보다 커야 합니다.' };
        var need = v.b * v.c / v.d, lq = (v.a / v.b) / (v.c / v.d), bs = v.a - need;
        return { out: fmt(Math.max(0, bs)), u: '명', eq: '지역 종사자 − 지역 전체 × (전국 해당 ÷ 전국 전체)',
          why: ['지역 규모로 보아 이 산업에 필요한 일자리는 약 ' + fmt(need) + '명이고, 입지계수는 ' + fmt(lq, 2) + '입니다.', bs > 0 ? '그보다 많은 ' + fmt(bs) + '명이 지역 밖 수요(수출·타지역 판매)를 맡는 기반 일자리로 봅니다.' : '지역 안 수요를 채우기에도 모자라 밖에서 사 오는 산업입니다.'] };
      } },
    { id: 'shift', cat: 'region', name: '변이할당분석', q: '늘어난 일자리는 지역의 실력 때문인가',
      f: [['e0', '지역 산업 시작', '10,000'], ['e1', '지역 산업 끝', '12,500'], ['n0', '전국 산업 시작', '400,000'], ['n1', '전국 산업 끝', '440,000'], ['t0', '전국 전체 시작', '24,000,000'], ['t1', '전국 전체 끝', '25,200,000']],
      run: function (v) {
        if (!(v.e0 > 0 && v.n0 > 0 && v.t0 > 0)) return { err: '시작 값은 모두 0보다 커야 합니다.' };
        var G = v.t1 / v.t0 - 1, gi = v.n1 / v.n0 - 1, ri = v.e1 / v.e0 - 1;
        var NS = v.e0 * G, IM = v.e0 * (gi - G), RS = v.e0 * (ri - gi);
        return { out: sg(Math.round(RS), 0), u: '명(지역할당효과)', eq: '국가성장 = 시작×전국 증가율, 산업구조 = 시작×(산업 − 전국), 지역할당 = 시작×(지역 산업 − 전국 산업)',
          why: ['실제 증감 ' + sg(v.e1 - v.e0, 0) + '명 = 국가성장 ' + sg(Math.round(NS), 0) + ' + 산업구조 ' + sg(Math.round(IM), 0) + ' + 지역할당 ' + sg(Math.round(RS), 0) + '명입니다.', RS > 0 ? '같은 업종의 전국보다 더 빨리 늘어 지역 고유의 경쟁력이 보탠 몫이 있습니다.' : '같은 업종의 전국보다 덜 늘어 지역 고유 요인이 깎아 먹었습니다.'],
          bars: [['국가성장', NS], ['산업구조', IM], ['지역할당', RS]] };
      } },
    { id: 'hhi', cat: 'region', name: '집중도(HHI)', q: '몇 곳에 얼마나 몰려 있나',
      f: [['v', '지역(또는 기업)별 값', '520, 310, 180, 120, 90, 60, 40', 't']],
      run: function (v) {
        var L = list(v.v).filter(function (x) { return x > 0; }), T = L.reduce(function (a, b) { return a + b; }, 0);
        if (L.length < 2 || !T) return { err: '0보다 큰 값을 두 개 이상 넣어 주세요.' };
        var h = L.reduce(function (a, x) { return a + Math.pow(x / T * 100, 2); }, 0), top = Math.max.apply(null, L) / T * 100;
        return { out: fmt(h), u: '(0~10,000)', eq: 'Σ(각 몫 %)²', why: ['값이 같은 곳이 ' + fmt(10000 / h, 1) + '개 있는 것과 같은 집중도입니다(' + fmt(L.length) + '곳 가운데).', '가장 큰 곳의 몫은 ' + fmt(top, 1) + '%입니다. 모두 같으면 ' + fmt(10000 / L.length) + ', 한 곳뿐이면 10,000입니다.'] };
      } },
    { id: 'entropy', cat: 'region', name: '산업다양성 지수', q: '일자리가 여러 업종에 고르게 나뉘어 있나',
      f: [['v', '업종별 종사자', '42, 18, 15, 9, 7, 5, 4', 't']],
      run: function (v) {
        var L = list(v.v).filter(function (x) { return x > 0; }), T = L.reduce(function (a, b) { return a + b; }, 0);
        if (L.length < 2 || !T) return { err: '0보다 큰 값을 두 개 이상 넣어 주세요.' };
        var H = -L.reduce(function (a, x) { var s = x / T; return a + s * Math.log(s); }, 0), m = H / Math.log(L.length);
        return { out: fmt(H, 3), u: '', eq: '−Σ 몫 × ln(몫)', why: ['업종 수로 나눠 0~1로 맞춘 값은 ' + fmt(m, 3) + '입니다(1이면 완전히 고름).', m < 0.6 ? '몇 업종에 쏠려 있어 그 업종의 경기 변화에 크게 흔들릴 수 있습니다.' : '여러 업종에 비교적 고르게 나뉘어 있습니다.'] };
      } },
    { id: 'krugman', cat: 'region', name: '크루그만 특화지수', q: '산업 구성이 비교 지역과 얼마나 다른가',
      f: [['a', '우리 지역 업종별 값', '45, 20, 15, 12, 8', 't'], ['b', '비교 지역(전국) 업종별 값', '25, 22, 20, 18, 15', 't']],
      run: function (v) {
        var A = list(v.a), B = list(v.b);
        if (A.length < 2 || A.length !== B.length) return { err: '두 목록의 업종 수가 같아야 합니다(2개 이상).' };
        var sa = A.reduce(function (x, y) { return x + y; }, 0), sb = B.reduce(function (x, y) { return x + y; }, 0);
        if (!sa || !sb) return { err: '합계가 0보다 커야 합니다.' };
        var k = A.reduce(function (t, x, i) { return t + Math.abs(x / sa - B[i] / sb); }, 0);
        return { out: fmt(k, 3), u: '(0~2)', eq: 'Σ |우리 몫 − 비교 몫|', why: ['0이면 구성이 똑같고 2이면 전혀 겹치지 않습니다.', '업종 몫의 절반(' + fmt(k / 2 * 100, 1) + '%)을 옮겨야 비교 지역과 같은 구성이 됩니다.'] };
      } },
    { id: 'prod', cat: 'region', name: '노동생산성', q: '한 사람이 얼마나 많은 가치를 만드나',
      f: [['va', '부가가치(백만 원)', '1,250,000'], ['e', '종사자(명)', '6,400']],
      run: function (v) {
        if (!(v.e > 0)) return { err: '종사자는 0보다 커야 합니다.' };
        var p = v.va / v.e;
        return { out: fmt(p, 1), u: '백만 원/명', eq: '부가가치 ÷ 종사자', why: ['1인당 연 ' + won(p * 1e6) + '의 부가가치를 만듭니다.', '같은 업종의 전국 값과 견줘야 높고 낮음을 판단할 수 있습니다.'] };
      } },
    { id: 'varatio', cat: 'region', name: '부가가치율', q: '만든 물건값 가운데 새로 더한 가치는 얼마인가',
      f: [['va', '부가가치', '1,250,000'], ['o', '출하액(생산액)', '4,800,000']],
      run: function (v) {
        if (!(v.o > 0)) return { err: '출하액은 0보다 커야 합니다.' };
        var r = v.va / v.o * 100;
        return { out: fmt(r, 1), u: '%', eq: '부가가치 ÷ 출하액 × 100', why: ['나머지 ' + fmt(100 - r, 1) + '%는 재료·부품 등 중간투입입니다.', r < 25 ? '조립·가공 단계 비중이 큰 산업에서 흔한 수준입니다.' : '원천 기술·고부가 공정 비중이 큰 편입니다.'] };
      } },
    { id: 'size', cat: 'region', name: '사업체당 종사자', q: '사업체 하나에 평균 몇 명이 일하나',
      f: [['e', '종사자', '62,400'], ['n', '사업체', '4,350']],
      run: function (v) {
        if (!(v.n > 0)) return { err: '사업체 수는 0보다 커야 합니다.' };
        var s = v.e / v.n;
        return { out: fmt(s, 1), u: '명/곳', eq: '종사자 ÷ 사업체', why: [s >= 50 ? '대규모 사업장 중심의 산업 구조입니다.' : s >= 10 ? '중소 사업장이 중심입니다.' : '소규모 사업장이 대부분입니다.', '평균은 큰 사업장 몇 곳에 크게 끌리므로 중앙값·규모별 분포를 함께 보는 것이 좋습니다.'] };
      } },
    // 인구
    { id: 'extinct', cat: 'pop', name: '지방소멸위험지수', q: '젊은 여성 인구가 고령 인구를 대신할 만큼 있나',
      f: [['w', '20~39세 여성 인구', '1,850'], ['o', '65세 이상 인구', '6,200']],
      run: function (v) {
        if (!(v.o > 0)) return { err: '65세 이상 인구는 0보다 커야 합니다.' };
        var x = v.w / v.o, g = x < 0.2 ? '소멸고위험' : x < 0.5 ? '소멸위험 진입' : x < 1 ? '주의' : x < 1.5 ? '보통' : '소멸위험 매우 낮음';
        return { out: fmt(x, 3), u: '', eq: '20~39세 여성 인구 ÷ 65세 이상 인구', why: ['등급: ' + g + '(0.2 미만 소멸고위험, 0.2~0.5 소멸위험 진입, 0.5~1.0 주의, 1.0~1.5 보통, 1.5 이상 소멸위험 매우 낮음).', '한국고용정보원이 쓰는 기준이며, 인구 이동은 반영하지 않는 단순 지표입니다.'] };
      } },
    { id: 'aging', cat: 'pop', name: '고령화율', q: '65세 이상이 인구의 몇 %인가',
      f: [['o', '65세 이상 인구', '642,000'], ['t', '전체 인구', '2,540,000']],
      run: function (v) {
        if (!(v.t > 0)) return { err: '전체 인구는 0보다 커야 합니다.' };
        var r = v.o / v.t * 100, st = r >= 20 ? '초고령사회' : r >= 14 ? '고령사회' : r >= 7 ? '고령화사회' : '고령화 이전';
        return { out: fmt(r, 1), u: '%', eq: '65세 이상 ÷ 전체 인구 × 100', why: ['국제연합 기준으로 ' + st + '입니다(7% 고령화사회, 14% 고령사회, 20% 초고령사회).'] };
      } },
    { id: 'agidx', cat: 'pop', name: '노령화지수', q: '어린이 100명당 노인은 몇 명인가',
      f: [['o', '65세 이상 인구', '642,000'], ['c', '0~14세 인구', '245,000']],
      run: function (v) {
        if (!(v.c > 0)) return { err: '0~14세 인구는 0보다 커야 합니다.' };
        var x = v.o / v.c * 100;
        return { out: fmt(x, 1), u: '', eq: '65세 이상 ÷ 0~14세 × 100', why: [x > 100 ? '노인이 어린이보다 ' + fmt(x / 100, 2) + '배 많습니다.' : '어린이가 노인보다 많습니다.'] };
      } },
    { id: 'dep', cat: 'pop', name: '부양비', q: '일하는 나이 100명이 몇 명을 부양하나',
      f: [['c', '0~14세', '245,000'], ['w', '15~64세', '1,653,000'], ['o', '65세 이상', '642,000']],
      run: function (v) {
        if (!(v.w > 0)) return { err: '15~64세 인구는 0보다 커야 합니다.' };
        var y = v.c / v.w * 100, ol = v.o / v.w * 100;
        return { out: fmt(y + ol, 1), u: '(총부양비)', eq: '(0~14세 + 65세 이상) ÷ 15~64세 × 100', why: ['유소년부양비 ' + fmt(y, 1) + ', 노년부양비 ' + fmt(ol, 1) + '입니다.', '일하는 나이 ' + fmt(v.w / v.o, 1) + '명이 노인 1명을 부양하는 셈입니다.'], bars: [['유소년', y], ['노년', ol]] };
      } },
    { id: 'popchg', cat: 'pop', name: '인구 증감 나누기', q: '태어나고 떠나서 얼마나 바뀌었나',
      f: [['b', '출생', '9,800'], ['d', '사망', '21,400'], ['i', '전입', '310,500'], ['o', '전출', '318,200'], ['p', '연초 인구', '2,550,000']],
      run: function (v) {
        var nat = v.b - v.d, soc = v.i - v.o, t = nat + soc;
        return { out: sg(t, 0), u: '명', eq: '자연증가(출생 − 사망) + 사회증가(전입 − 전출)', why: ['자연증가 ' + sg(nat, 0) + '명, 사회증가 ' + sg(soc, 0) + '명입니다.', v.p > 0 ? '연초 인구 대비 ' + sg(t / v.p * 100, 2) + '%(자연 ' + sg(nat / v.p * 100, 2) + '%, 사회 ' + sg(soc / v.p * 100, 2) + '%)입니다.' : ''], bars: [['자연증가', nat], ['사회증가', soc]] };
      } },
    { id: 'density', cat: 'pop', name: '인구밀도', q: '1㎢에 몇 명이 사나',
      f: [['p', '인구', '2,540,000'], ['a', '면적(㎢)', '18,428']],
      run: function (v) {
        if (!(v.a > 0)) return { err: '면적은 0보다 커야 합니다.' };
        return { out: fmt(v.p / v.a, 1), u: '명/㎢', eq: '인구 ÷ 면적', why: ['산지·농지가 넓은 지역은 시가지 밀도와 차이가 크므로 읍면동 단위로 함께 보는 것이 좋습니다.'] };
      } },
    // 부동산
    { id: 'pyeong', cat: 'house', name: '㎡ ↔ 평', q: '전용 84㎡는 몇 평인가',
      f: [['m', '면적(㎡)', '84'], ['p', '면적(평)', '34']],
      run: function (v) {
        var k = 400 / 121; // 1평 = 400/121 ㎡ ≈ 3.3058㎡
        return { out: fmt(v.m / k, 2), u: '평', eq: '1평 = 400 ÷ 121 ㎡ ≈ 3.3058㎡', why: [fmt(v.m, 1) + '㎡ = ' + fmt(v.m / k, 2) + '평, ' + fmt(v.p, 1) + '평 = ' + fmt(v.p * k, 2) + '㎡입니다.', '아파트 광고의 ‘34평’은 대개 공급면적(전용+공용) 기준이라 전용면적 평수와 다릅니다.'] };
      } },
    { id: 'ppm', cat: 'house', name: '㎡당·평당 가격', q: '면적이 달라도 값을 같은 잣대로',
      f: [['p', '가격(만 원)', '45,000'], ['m', '전용면적(㎡)', '84.9']],
      run: function (v) {
        if (!(v.m > 0)) return { err: '면적은 0보다 커야 합니다.' };
        var per = v.p / v.m;
        return { out: fmt(per, 1), u: '만 원/㎡', eq: '가격 ÷ 전용면적', why: ['평당(3.3058㎡)으로는 ' + fmt(per * 400 / 121, 0) + '만 원입니다.', '실거래가 비교는 같은 전용면적 기준으로 해야 정확합니다.'] };
      } },
    { id: 'jeonse', cat: 'house', name: '전세가율', q: '집값에서 전세금이 차지하는 비율',
      f: [['j', '전세금(만 원)', '28,000'], ['p', '매매가(만 원)', '40,000']],
      run: function (v) {
        if (!(v.p > 0)) return { err: '매매가는 0보다 커야 합니다.' };
        var r = v.j / v.p * 100;
        return { out: fmt(r, 1), u: '%', eq: '전세금 ÷ 매매가 × 100', why: ['매매가와의 차이는 ' + fmt(v.p - v.j) + '만 원입니다.', r >= 80 ? '전세금이 집값에 가까워, 집값이 내리면 보증금을 돌려받기 어려워질 위험이 큽니다.' : '전세금과 집값 사이에 여유가 있는 편입니다.'] };
      } },
    { id: 'conv', cat: 'house', name: '전세 → 월세 전환', q: '보증금 일부를 월세로 바꾸면 매달 얼마',
      f: [['j', '전세금(만 원)', '30,000'], ['d', '바꾼 뒤 보증금(만 원)', '10,000'], ['r', '전환율(연 %)', '5.0']],
      run: function (v) {
        if (!(v.j >= v.d)) return { err: '바꾼 뒤 보증금은 전세금보다 클 수 없습니다.' };
        var m = (v.j - v.d) * v.r / 100 / 12;
        return { out: fmt(m, 1), u: '만 원/월', eq: '(전세금 − 보증금) × 전환율 ÷ 12', why: ['월세로 바꾼 보증금 ' + fmt(v.j - v.d) + '만 원에 연 ' + fmt(v.r, 1) + '%를 적용한 값입니다.', '주택임대차보호법(제7조의2)은 계약 기간 중 전환할 때 전환율 상한을 연 10%와 ‘한국은행 기준금리 + 연 2%’ 가운데 낮은 쪽으로 정합니다.'] };
      } },
    // 무역
    { id: 'tb', cat: 'trade', name: '무역수지', q: '판 것과 산 것의 차이',
      f: [['x', '수출(백만 달러)', '38,473'], ['m', '수입(백만 달러)', '15,392']],
      run: function (v) {
        var b = v.x - v.m;
        return { out: sg(b, 0), u: '백만 달러', eq: '수출 − 수입', why: [b >= 0 ? '흑자입니다.' : '적자입니다.', v.m > 0 ? '수출은 수입의 ' + fmt(v.x / v.m, 2) + '배입니다.' : ''] };
      } },
    { id: 'tsi', cat: 'trade', name: '무역특화지수(TSI)', q: '이 품목은 파는 쪽인가 사는 쪽인가',
      f: [['x', '품목 수출', '5,512'], ['m', '품목 수입', '1,932']],
      run: function (v) {
        if (!(v.x + v.m > 0)) return { err: '수출과 수입의 합이 0보다 커야 합니다.' };
        var t = (v.x - v.m) / (v.x + v.m);
        return { out: fmt(t, 3), u: '(−1~+1)', eq: '(수출 − 수입) ÷ (수출 + 수입)', why: [t > 0.5 ? '수출 쪽으로 뚜렷이 특화된 품목입니다.' : t > 0 ? '수출이 조금 많은 품목입니다.' : t > -0.5 ? '수입이 조금 많은 품목입니다.' : '주로 사 오는 품목입니다.', '+1은 수출만, −1은 수입만 하는 경우입니다.'] };
      } },
    { id: 'rca', cat: 'trade', name: '현시비교우위(RCA)', q: '이 지역 수출에서 이 품목이 전국보다 큰가',
      f: [['a', '지역 품목 수출', '5,512'], ['b', '지역 전체 수출', '38,473'], ['c', '전국 품목 수출', '35,800'], ['d', '전국 전체 수출', '709,000']],
      run: function (v) {
        if (!(v.b > 0 && v.c > 0 && v.d > 0)) return { err: '전체 수출과 전국 값은 0보다 커야 합니다.' };
        var r = (v.a / v.b) / (v.c / v.d);
        return { out: fmt(r, 2), u: '', eq: '(지역 품목 ÷ 지역 전체) ÷ (전국 품목 ÷ 전국 전체)', why: ['지역 수출 안 비중 ' + fmt(v.a / v.b * 100, 1) + '%, 전국 수출 안 비중 ' + fmt(v.c / v.d * 100, 1) + '%입니다.', r >= 1 ? '1보다 커서 전국에 견줘 이 품목 수출에 강한 지역입니다.' : '1보다 작아 전국에 견줘 이 품목 수출 비중이 낮습니다.'] };
      } },
    // 통계 기초
    { id: 'desc', cat: 'stat', name: '평균·중앙값·표준편차', q: '숫자 묶음을 한마디로 요약하면',
      f: [['v', '값 목록', '12, 15, 9, 22, 30, 11, 14, 95', 't']],
      run: function (v) {
        var L = list(v.v); if (L.length < 2) return { err: '값을 두 개 이상 넣어 주세요.' };
        var n = L.length, m = L.reduce(function (a, b) { return a + b; }, 0) / n, s = L.slice().sort(function (a, b) { return a - b; });
        var med = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2, sd = Math.sqrt(L.reduce(function (a, x) { return a + (x - m) * (x - m); }, 0) / (n - 1));
        return { out: fmt(m, 2), u: '(평균)', eq: '평균 = 합 ÷ 개수, 표준편차 = √(Σ(값 − 평균)² ÷ (개수 − 1))', why: ['중앙값 ' + fmt(med, 2) + ', 표준편차 ' + fmt(sd, 2) + ', 최소 ' + fmt(s[0], 2) + ', 최대 ' + fmt(s[n - 1], 2) + '(' + fmt(n) + '개).', Math.abs(m - med) > sd / 2 ? '평균과 중앙값 차이가 커서, 튀는 값에 평균이 끌려간 묶음입니다. 이럴 때는 중앙값이 대표값으로 낫습니다.' : '평균과 중앙값이 가까워 고르게 퍼진 묶음입니다.'] };
      } },
    { id: 'z', cat: 'stat', name: 'Z점수', q: '평균에서 표준편차 몇 개만큼 떨어졌나',
      f: [['x', '값', '1.82'], ['m', '평균', '1.00'], ['s', '표준편차', '0.45']],
      run: function (v) {
        if (!(v.s > 0)) return { err: '표준편차는 0보다 커야 합니다.' };
        var z = (v.x - v.m) / v.s;
        return { out: sg(z, 2), u: '', eq: '(값 − 평균) ÷ 표준편차', why: [Math.abs(z) >= 2 ? '평균에서 꽤 멀리 떨어진 값입니다(정규분포라면 바깥쪽 약 5%).' : Math.abs(z) >= 1 ? '평균에서 조금 떨어진 값입니다.' : '평균 가까운 값입니다.', '단위가 다른 지표를 하나로 합칠 때 Z점수로 맞춘 뒤 더합니다.'] };
      } },
    { id: 'pct', cat: 'stat', name: '몇 %인가', q: 'A는 B의 몇 %인가',
      f: [['a', 'A', '83,435'], ['b', 'B', '487,407']],
      run: function (v) {
        if (!(v.b !== 0)) return { err: 'B는 0이 아니어야 합니다.' };
        return { out: fmt(v.a / v.b * 100, 2), u: '%', eq: 'A ÷ B × 100', why: ['B 100 가운데 A가 ' + fmt(v.a / v.b * 100, 1) + '를 차지합니다. B의 1%는 ' + fmt(v.b / 100, 1) + '입니다.'] };
      } }
  ];

  // ── 화면 ──
  // 기존 카드(입지계수·연평균 증가율·생산유발 단계)에 분야를 붙인다
  [['calc-lq', 'region'], ['calc-cagr', 'grow'], ['calc-io', 'region']].forEach(function (x) { var c = document.getElementById(x[0]); if (c) c.setAttribute('data-cat', x[1]); });
  var bar = el('div', 'calc-bar');
  var chips = el('div', 'calc-chips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', '계산기 분야');
  var qi = el('input', 'calc-find'); qi.type = 'search'; qi.placeholder = '계산기 찾기(예: 대출, 평, 증가율, 소멸)'; qi.setAttribute('aria-label', '계산기 찾기');
  bar.appendChild(chips); bar.appendChild(qi);
  root.parentNode.insertBefore(bar, root);
  var curCat = '';

  function card(d) {
    var c = el('div', 'calc'); c.id = 'calc-' + d.id; c.setAttribute('data-cat', d.cat);
    c.appendChild(el('span', 'q', d.q)); c.appendChild(el('h4', null, d.name));
    var fs = el('div', 'fields'), inp = {};
    d.f.forEach(function (f) {
      var l = el('label', f[3] === 't' ? 'wide' : null), t = el('span', null, f[1]); l.appendChild(t);
      var i;
      if (f[3] === 's') { i = el('select'); f[4].forEach(function (o) { var op = el('option', null, o); op.value = o; i.appendChild(op); }); i.value = f[2]; }
      else if (f[3] === 't') { i = el('textarea'); i.rows = 2; i.value = f[2]; }
      else { i = el('input'); i.inputMode = 'decimal'; i.value = f[2]; }
      l.appendChild(i); fs.appendChild(l); inp[f[0]] = { el: i, kind: f[3] };
    });
    c.appendChild(fs);
    var out = el('div', 'out'), eq = el('p', 'calc-eq'), viz = el('div', 'calc-bars'), why = el('div', 'why');
    c.appendChild(out); c.appendChild(eq); c.appendChild(viz); c.appendChild(why);
    function upd() {
      var v = {}, bad = false;
      Object.keys(inp).forEach(function (k) { var x = inp[k]; v[k] = x.kind === 's' || x.kind === 't' ? x.el.value : num(x.el.value); if (x.kind !== 's' && x.kind !== 't' && !isFinite(v[k])) bad = true; });
      var r = bad ? { err: '숫자를 넣어 주세요.' } : d.run(v);
      out.textContent = ''; why.textContent = ''; viz.textContent = ''; eq.textContent = '';
      if (r.err) { out.textContent = '–'; why.appendChild(el('p', null, r.err)); return; }
      out.textContent = r.out; if (r.u) out.appendChild(el('small', null, r.u));
      eq.textContent = '계산식: ' + r.eq;
      (r.why || []).filter(Boolean).forEach(function (w) { why.appendChild(el('p', null, w)); });
      if (r.bars && r.bars.length) {
        var mx = Math.max.apply(null, r.bars.map(function (b) { return Math.abs(b[1]); })) || 1;
        r.bars.forEach(function (b) {
          var row = el('div', 'cb-row'); row.appendChild(el('span', 'cb-l', b[0]));
          var tr = el('div', 'cb-track'), fl = el('i', b[1] < 0 ? 'neg' : null); fl.style.width = (Math.abs(b[1]) / mx * 100).toFixed(1) + '%'; tr.appendChild(fl); row.appendChild(tr);
          row.appendChild(el('span', 'cb-v', fmt(b[1], Math.abs(b[1]) < 100 ? 1 : 0))); viz.appendChild(row);
        });
      }
    }
    Object.keys(inp).forEach(function (k) {
      var x = inp[k];
      x.el.addEventListener(x.kind === 's' ? 'change' : 'input', upd);
      if (!x.kind) x.el.addEventListener('blur', function () { var n = num(x.el.value); if (isFinite(n)) x.el.value = fmt(n, n % 1 ? Math.min(4, String(n).split('.')[1].length) : 0); });
    });
    upd();
    return c;
  }
  C.forEach(function (d) { root.appendChild(card(d)); });

  function cards() { return [].slice.call(root.querySelectorAll('.calc')); }
  function apply() {
    var q = qi.value.trim().replace(/\s+/g, '');
    var n = 0;
    cards().forEach(function (c) {
      var okCat = !curCat || c.getAttribute('data-cat') === curCat;
      var okQ = !q || c.textContent.replace(/\s+/g, '').indexOf(q) >= 0;
      c.hidden = !(okCat && okQ); if (!c.hidden) n++;
    });
    cnt.textContent = fmt(n) + '개';
  }
  var counts = {}; cards().forEach(function (c) { var k = c.getAttribute('data-cat'); counts[k] = (counts[k] || 0) + 1; });
  [['', '전체']].concat(CATS).forEach(function (x) {
    var b = el('button', 'calc-chip', x[1] + ' ' + (x[0] ? counts[x[0]] || 0 : cards().length)); b.type = 'button'; b.setAttribute('aria-pressed', x[0] === curCat ? 'true' : 'false');
    b.addEventListener('click', function () { curCat = x[0]; [].forEach.call(chips.children, function (y) { if (y.tagName === 'BUTTON') y.setAttribute('aria-pressed', y === b ? 'true' : 'false'); }); apply(); });
    chips.appendChild(b);
  });
  var cnt = el('span', 'calc-n'); chips.appendChild(cnt);
  qi.addEventListener('input', apply);
  apply();
  if (window.GBQ) window.GBQ.calcs(root); // 계산기마다 「조회」(assets/site.js)
  var head = document.querySelector('#calcs p'); if (head) head.textContent = '숫자를 바꾸면 결과가 바로 바뀝니다. 계산은 이 화면 안에서만 하고 어디에도 보내지 않습니다. 모두 ' + cards().length + '가지입니다.';
})();
