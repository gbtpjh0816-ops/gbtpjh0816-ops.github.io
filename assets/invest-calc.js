/* 재테크 점검 계산기 3종(#realty/invest 아래): 임대수익률 · 대출 상환 · 보유 시뮬레이션.
   계산식은 아래 calc 함수에만 두고(화면·Node 시험 공용: tools/check/invest_calc_test.js), 세금은 기존 부동산 세금 계산기의
   계산 엔진(assets/taxcalc.js GBTaxEngine, 법령 기준표 data/tax/rules.json)을 그대로 불러 쓴다(세금 계산 방식은 바꾸지 않음).
   LTV·DSR 같은 대출 규제 한도는 자주 바뀌어 넣어 두지 않고 입력 칸으로 둔다. 금액 단위는 입력·표시 모두 만 원. window.GBIC */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GBIC = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function num(x) { var v = +x; return isFinite(v) ? v : 0; }

  /* ① 임대수익률: 총수익률 = 월세×12 ÷ (매입가 − 보증금), 순수익률 = (월세×12×(1−공실률) − 관리비×12 − 대출이자) ÷ (매입가 + 부대비용 − 보증금 − 대출금) */
  function rent(o) {
    var price = num(o.price), dep = num(o.dep), mon = num(o.rent), loan = num(o.loan), rate = num(o.rate), fee = num(o.fee), vac = num(o.vac), extra = num(o.extra);
    if (!(price > 0)) return { err: '매입가를 넣어 주세요.' };
    if (vac < 0 || vac > 100) return { err: '공실률은 0~100% 사이로 넣어 주세요.' };
    var year = mon * 12, inc = year * (1 - vac / 100), cost = fee * 12, intr = loan * rate / 100, equity = price + extra - dep - loan;
    var out = { year: year, income: inc, cost: cost, interest: intr, netIncome: inc - cost - intr, equity: equity };
    out.gross = price > dep ? year / (price - dep) * 100 : null;
    out.net = equity > 0 ? out.netIncome / equity * 100 : null;
    if (!(equity > 0)) out.warn = '보증금과 대출금이 매입가와 부대비용보다 커서 내 돈이 들지 않는 구조라 순수익률을 계산하지 않습니다.';
    return out;
  }

  /* ② 대출 상환: 원리금균등(매달 같은 금액) · 원금균등(원금 같고 이자 줄어듦) · 만기일시(이자만 내다 끝에 원금). 금리 ±1%p 시나리오 */
  function loanOne(P, rate, years, how) {
    var n = Math.round(years * 12), r = rate / 1200;
    if (!(P > 0) || !(n > 0)) return null;
    var first, last, interest, y1 = 0, k;
    if (how === 'pr') {
      var pp = P / n;
      first = pp + P * r; last = pp + pp * r; interest = P * r * (n + 1) / 2;
      for (k = 1; k <= Math.min(12, n); k++) y1 += pp + (P - pp * (k - 1)) * r;
    } else if (how === 'bullet') {
      first = P * r; last = P + P * r; interest = P * r * n;
      for (k = 1; k <= Math.min(12, n); k++) y1 += k === n ? P + P * r : P * r;
    } else {
      first = last = r ? P * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1) : P / n;
      interest = first * n - P; y1 = first * Math.min(12, n);
    }
    return { n: n, first: first, last: last, interest: interest, total: P + interest, y1: y1 };
  }
  function loan(o) {
    var P = num(o.amount), rate = num(o.rate), years = num(o.years), how = o.how || 'eq';
    if (!(P > 0)) return { err: '대출금을 넣어 주세요.' };
    if (!(years > 0)) return { err: '대출 기간(년)을 넣어 주세요.' };
    if (rate < 0) return { err: '금리를 0 이상으로 넣어 주세요.' };
    var base = loanOne(P, rate, years, how), sc = [-1, 0, 1].map(function (d) { var rr = Math.max(0, rate + d), x = loanOne(P, rr, years, how); return { rate: rr, d: d, first: x.first, interest: x.interest, y1: x.y1 }; });
    var out = { base: base, sc: sc };
    var inc = num(o.income), other = num(o.other), price = num(o.price);
    if (inc > 0) out.dsr = (base.y1 + other) / inc * 100;
    if (price > 0) out.ltv = P / price * 100;
    if (num(o.dsrCap) > 0 && out.dsr != null) out.dsrOk = out.dsr <= num(o.dsrCap);
    if (num(o.ltvCap) > 0 && out.ltv != null) out.ltvOk = out.ltv <= num(o.ltvCap);
    return out;
  }

  /* ③ 보유 시뮬레이션: 취득세(취득) → 해마다 재산세·종합부동산세·임대 순수입·대출이자 → 양도소득세·중개보수(매도).
     세금은 GBTaxEngine(E)로 계산(원 단위). 가격은 '연 변화율' 가정으로만 움직이고, 공시가격은 '시세 × 공시가격 비율' 가정 */
  function addY(d, y) { var p = d.split('-'); var yy = +p[0] + y, mm = +p[1], dd = +p[2]; var last = new Date(Date.UTC(yy, mm, 0)).getUTCDate(); return yy + '-' + p[1] + '-' + String(Math.min(dd, last)).padStart(2, '0'); }
  function hold(o, E) {
    if (!E) return { err: '세금 계산 엔진을 불러오지 못했습니다.' };
    var price = num(o.price), N = Math.round(num(o.years)), g = num(o.grow) / 100, ratio = num(o.ratio) / 100, houses = Math.max(1, Math.round(num(o.houses) || 1));
    if (!(price > 0)) return { err: '매입가를 넣어 주세요.' };
    if (!(N >= 1 && N <= 30)) return { err: '보유 기간은 1~30년으로 넣어 주세요.' };
    if (!(ratio > 0 && ratio <= 1)) return { err: '공시가격 비율은 1~100%로 넣어 주세요.' };
    var W = 10000, buyW = Math.round(price * W), date = o.date || '2026-12-07', one = houses === 1, adj = !!o.adj;
    var acq = E.acq({ cause: 'buy', kind: 'house', owner: 'person', houses: houses, adj: adj, capital: !!o.capital, small: num(o.area) <= 85, area: num(o.area) || 84, price: buyW, date: date });
    if (acq.err) return { err: '취득세: ' + acq.err };
    var bb = E.brk({ kind: 'house', deal: 'sale', price: buyW }); if (bb.err) return { err: '중개보수: ' + bb.err };
    var rows = [], sumProp = 0, sumCre = 0, sumRent = 0, sumInt = 0;
    var mon = num(o.rent), dep = num(o.dep), fee = num(o.fee), vac = num(o.vac) / 100, loanW = num(o.loan) * W, rate = num(o.rate) / 100;
    for (var y = 1; y <= N; y++) {
      var mkt = buyW * Math.pow(1 + g, y - 1), pub = Math.round(mkt * ratio / 1000) * 1000; // 그해 6월 1일 공시가격(가정) — 천 원 단위
      var pr = E.prop({ kind: 'house', one: one, urban: true, value: pub }); if (pr.err) return { err: '재산세: ' + pr.err };
      var cr = E.cre({ owner: 'person', one: one, count: houses, houses: [pub], hold: y - 1, age: num(o.age) || 0 }); if (cr.err) return { err: '종합부동산세: ' + cr.err };
      var rn = (mon * 12 * (1 - vac) - fee * 12) * W, it = loanW * rate;
      rows.push({ y: y, mkt: Math.round(mkt), pub: pub, prop: pr.total, cre: cr.total, rent: Math.round(rn), int: Math.round(it) });
      sumProp += pr.total; sumCre += cr.total; sumRent += rn; sumInt += it;
    }
    var sellW = Math.round(buyW * Math.pow(1 + g, N)), sellDate = addY(date, N);
    var sb = E.brk({ kind: 'house', deal: 'sale', price: sellW }); if (sb.err) return { err: '중개보수: ' + sb.err };
    var tr = E.tr({ asset: 'house', buy: buyW, sell: sellW, cost: acq.total + bb.total + sb.total, acqDate: date, sellDate: sellDate, one: one, res: one && o.live ? N : 0, houses: houses, acqAdj: adj, adj: adj, unreg: false });
    if (tr.err) return { err: '양도소득세: ' + tr.err };
    var gain = sellW - buyW, taxes = acq.total + sumProp + sumCre + tr.total, fees = bb.total + sb.total;
    var net = gain - taxes - fees + sumRent - sumInt, equity = buyW + acq.total + bb.total - dep * W - loanW;
    var out = { rows: rows, buy: buyW, sell: sellW, sellDate: sellDate, acq: acq.total, brkBuy: bb.total, brkSell: sb.total, prop: sumProp, cre: sumCre, tr: tr.total,
      rent: Math.round(sumRent), interest: Math.round(sumInt), gain: gain, taxes: taxes, fees: fees, net: Math.round(net), equity: equity,
      steps: { acq: acq.steps, tr: tr.steps }, notes: [].concat(acq.notes || [], tr.notes || []) };
    out.cagr = equity > 0 && equity + net > 0 ? (Math.pow((equity + net) / equity, 1 / N) - 1) * 100 : null;
    return out;
  }
  return { rent: rent, loan: loan, loanOne: loanOne, hold: hold, addY: addY };
});

/* ── 화면(브라우저에서만) ── */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.GBIC || !window.GBV) return;
  var C = window.GBIC, el = window.GBV.el, ENG = null, engLoad = null;
  function f(v, d) { return v == null || !isFinite(v) ? '–' : Number(v).toLocaleString('ko-KR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function wonM(w) { return w == null ? '–' : f(w / 10000, 0) + '만 원'; }
  function engine() { // 세금 계산기 엔진: assets/taxcalc.js(GBTaxEngine) + data/tax/rules.json
    if (ENG) return Promise.resolve(ENG);
    if (engLoad) return engLoad;
    engLoad = new Promise(function (ok, no) {
      if (window.GBTaxEngine) { ok(); return; }
      var tag = document.querySelector('script[type="text/gb-lazy"][data-src*="taxcalc.js"]'), sc = document.createElement('script');
      sc.src = tag ? tag.getAttribute('data-src') : 'assets/taxcalc.js'; sc.onload = function () { ok(); }; sc.onerror = function () { no(new Error('taxcalc')); };
      document.head.appendChild(sc);
    }).then(function () { return (window.GB && GB.json ? GB.json('data/tax/rules.json') : fetch('data/tax/rules.json').then(function (r) { return r.json(); })); })
      .then(function (R) { ENG = { E: window.GBTaxEngine.makeEngine(R), R: R }; return ENG; }, function (e) { engLoad = null; throw e; });
    return engLoad;
  }
  function field(form, key, label, val, unit, step) {
    var w = el('label', 'ic-f'); w.appendChild(el('span', null, label));
    var i = el('input'); i.type = 'number'; i.inputMode = 'decimal'; i.name = key; i.value = val == null ? '' : val; i.step = step || 'any'; w.appendChild(i);
    if (unit) w.appendChild(el('small', null, unit));
    form.appendChild(w); return i;
  }
  function sel(form, key, label, opts, val) {
    var w = el('label', 'ic-f'); w.appendChild(el('span', null, label)); var s = el('select', 'ec-sel'); s.name = key;
    opts.forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; if (o[0] === val) op.selected = true; s.appendChild(op); }); w.appendChild(s); form.appendChild(w); return s;
  }
  function chk(form, key, label, val) { var w = el('label', 'ic-c'); var i = el('input'); i.type = 'checkbox'; i.name = key; i.checked = !!val; w.appendChild(i); w.appendChild(document.createTextNode(' ' + label)); form.appendChild(w); return i; }
  function vals(form) { var o = {}; Array.prototype.forEach.call(form.querySelectorAll('input,select'), function (i) { o[i.name] = i.type === 'checkbox' ? i.checked : i.value; }); return o; }
  function kv(box, k, v, strong) { var p = el('div', 'iv-kv' + (strong ? ' st' : '')); p.appendChild(el('span', 'k', k)); p.appendChild(el('b', null, v)); box.appendChild(p); }
  function err(out, t) { var p = el('p', 'ic-err', t); p.setAttribute('role', 'alert'); out.appendChild(p); }
  function card(parent, title, sub) { var c = el('section', 'iv-card ic-card'); var top = el('div', 'iv-top'); var t = el('div', 'tt'); t.appendChild(el('b', null, title)); t.appendChild(el('small', null, sub)); top.appendChild(t); c.appendChild(top); parent.appendChild(c); return c; }
  function render(box, ctx) {
    var sec = el('section', 'ic-wrap'); sec.appendChild(el('h3', 'ic-h', '계산기 3종'));
    sec.appendChild(el('p', 'iv-note', '기본값은 고른 지역의 최근 12개월 실거래 중위값(' + ctx.band + ')과 최근 주택담보대출 금리(' + ctx.rateT + ')입니다. 고쳐 넣으면 바로 다시 계산합니다. 금액은 만 원 단위.'));
    var g = el('div', 'ic-grid'); sec.appendChild(g); box.appendChild(sec);
    // ① 임대수익률
    var c1 = card(g, '① 임대수익률 계산기', '총수익률과 내 돈 기준 순수익률'), f1 = el('form', 'ic-form'); c1.appendChild(f1);
    field(f1, 'price', '매입가', ctx.price, '만 원'); field(f1, 'dep', '보증금', ctx.dep, '만 원'); field(f1, 'rent', '월세', ctx.rent, '만 원');
    field(f1, 'loan', '대출금', 0, '만 원'); field(f1, 'rate', '대출 금리', ctx.rate, '%', '0.01'); field(f1, 'fee', '관리비·보유비용(월)', 0, '만 원');
    field(f1, 'vac', '공실률', 0, '%'); field(f1, 'extra', '부대비용(취득세·중개보수 등)', 0, '만 원');
    var o1 = el('div', 'ic-out'); c1.appendChild(o1);
    function run1() { o1.textContent = ''; var r = C.rent(vals(f1)); if (r.err) { err(o1, r.err); return; }
      kv(o1, '총수익률(표면)', r.gross == null ? '–' : f(r.gross, 2) + '%', true); kv(o1, '순수익률(내 돈 기준)', r.net == null ? '–' : f(r.net, 2) + '%', true);
      kv(o1, '연 임대수입(공실 반영)', f(r.income, 0) + '만 원'); kv(o1, '연 관리비·보유비용', f(r.cost, 0) + '만 원'); kv(o1, '연 대출이자', f(r.interest, 0) + '만 원'); kv(o1, '연 순수입', f(r.netIncome, 0) + '만 원'); kv(o1, '내 돈(실투자금)', f(r.equity, 0) + '만 원');
      if (r.warn) o1.appendChild(el('p', 'iv-note', '※ ' + r.warn));
      o1.appendChild(el('p', 'iv-note', '총수익률 = 월세×12 ÷ (매입가 − 보증금) · 순수익률 = (월세×12×(1−공실률) − 관리비×12 − 대출금×금리) ÷ (매입가 + 부대비용 − 보증금 − 대출금)')); }
    f1.addEventListener('input', run1); run1();
    // ② 대출 상환
    var c2 = card(g, '② 대출 상환 계산기', '갚는 방식·금리 ±1%p·DSR·LTV'), f2 = el('form', 'ic-form'); c2.appendChild(f2);
    field(f2, 'amount', '대출금', Math.round((ctx.price || 0) * 0.5), '만 원'); field(f2, 'rate', '연 금리', ctx.rate, '%', '0.01'); field(f2, 'years', '기간', 30, '년');
    sel(f2, 'how', '갚는 방식', [['eq', '원리금균등'], ['pr', '원금균등'], ['bullet', '만기일시']], 'eq');
    field(f2, 'price', '주택 가격(LTV 계산용)', ctx.price, '만 원'); field(f2, 'income', '연소득(DSR 계산용)', '', '만 원'); field(f2, 'other', '다른 대출 연 원리금', 0, '만 원');
    field(f2, 'ltvCap', 'LTV 한도(직접 입력)', '', '%'); field(f2, 'dsrCap', 'DSR 한도(직접 입력)', '', '%');
    var o2 = el('div', 'ic-out'); c2.appendChild(o2);
    function run2() { o2.textContent = ''; var r = C.loan(vals(f2)); if (r.err) { err(o2, r.err); return; }
      var b = r.base; kv(o2, '첫 달 상환액', f(b.first * 10000, 0) + '원', true); if (Math.abs(b.last - b.first) > 1e-9) kv(o2, '마지막 달 상환액', f(b.last * 10000, 0) + '원'); kv(o2, '총이자', f(b.interest, 0) + '만 원'); kv(o2, '첫해 원리금 합계', f(b.y1, 0) + '만 원');
      var t = el('table', 'wt ic-t'), hr = el('tr'); ['금리', '첫 달 상환액', '첫해 원리금', '총이자'].forEach(function (h) { hr.appendChild(el('th', null, h)); }); t.appendChild(hr);
      r.sc.forEach(function (x) { var tr = el('tr'); if (!x.d) tr.className = 'on'; [f(x.rate, 2) + '%' + (x.d ? ' (' + (x.d > 0 ? '+1%p' : '−1%p') + ')' : ''), f(x.first * 10000, 0) + '원', f(x.y1, 0) + '만 원', f(x.interest, 0) + '만 원'].forEach(function (v) { tr.appendChild(el('td', null, v)); }); t.appendChild(tr); });
      var sc2 = el('div', 'iv-scroll'); sc2.appendChild(t); o2.appendChild(sc2);
      if (r.ltv != null) kv(o2, 'LTV(대출금 ÷ 주택 가격)', f(r.ltv, 1) + '%' + (r.ltvOk == null ? '' : r.ltvOk ? ' · 입력한 한도 안' : ' · 입력한 한도 초과'));
      if (r.dsr != null) kv(o2, 'DSR(첫해 원리금 + 다른 대출) ÷ 연소득', f(r.dsr, 1) + '%' + (r.dsrOk == null ? '' : r.dsrOk ? ' · 입력한 한도 안' : ' · 입력한 한도 초과'));
      o2.appendChild(el('p', 'iv-note', '※ LTV·DSR 규제 한도는 지역·주택 수·대출 종류에 따라 자주 바뀌어 이 계산기에 넣어 두지 않았습니다(' + ctx.today + ' 기준). 정확한 한도는 금융기관에서 확인하십시오. 기본 금리는 ' + ctx.rateSrc + '.')); }
    f2.addEventListener('input', run2); f2.addEventListener('change', run2); run2();
    // ③ 보유 시뮬레이션
    var c3 = card(g, '③ 보유 시뮬레이션', '취득세·보유세·양도세를 넣은 보유 기간별 실제 수익'), f3 = el('form', 'ic-form'); c3.appendChild(f3);
    field(f3, 'price', '매입가', ctx.price, '만 원'); field(f3, 'years', '보유 기간', 5, '년'); field(f3, 'grow', '연 가격 변화율(가정)', 0, '%', '0.1');
    field(f3, 'ratio', '공시가격 비율(가정)', 69, '% · 시세 대비'); field(f3, 'area', '전용면적', 84, '㎡'); field(f3, 'houses', '이 집 포함 보유 주택 수', 1, '채');
    field(f3, 'dep', '보증금', ctx.dep, '만 원'); field(f3, 'rent', '월세', ctx.rent, '만 원'); field(f3, 'fee', '관리비·보유비용(월)', 0, '만 원'); field(f3, 'vac', '공실률', 0, '%');
    field(f3, 'loan', '대출금', 0, '만 원'); field(f3, 'rate', '대출 금리(이자만 낸다고 가정)', ctx.rate, '%', '0.01');
    chk(f3, 'adj', '조정대상지역', false); chk(f3, 'capital', '수도권', /^(서울|인천|경기)/.test(ctx.sido)); chk(f3, 'live', '1주택이면 보유 기간 내내 거주', true);
    var o3 = el('div', 'ic-out'); c3.appendChild(o3);
    var tm = null;
    function run3() { clearTimeout(tm); tm = setTimeout(function () {
      engine().then(function (X) { o3.textContent = ''; var v = vals(f3); v.date = ctx.today; var r = C.hold(v, X.E); if (r.err) { err(o3, r.err); return; }
        kv(o3, '보유 ' + v.years + '년 뒤 순수익', wonM(r.net), true); kv(o3, '내 돈 기준 연환산 수익률', r.cagr == null ? '–' : f(r.cagr, 2) + '%', true);
        kv(o3, '매도가(가정) − 매입가', wonM(r.gain)); kv(o3, '취득세(지방교육세 등 포함)', wonM(r.acq)); kv(o3, '재산세 합계', wonM(r.prop)); kv(o3, '종합부동산세 합계', wonM(r.cre)); kv(o3, '양도소득세(지방소득세 포함)', wonM(r.tr)); kv(o3, '중개보수(살 때·팔 때)', wonM(r.fees));
        kv(o3, '임대 순수입 합계', wonM(r.rent)); kv(o3, '대출이자 합계', wonM(r.interest)); kv(o3, '내 돈(실투자금)', wonM(r.equity));
        var t = el('table', 'wt ic-t'), hr = el('tr'); ['연차', '시세(가정)', '공시가격(가정)', '재산세', '종부세', '임대 순수입', '대출이자'].forEach(function (h) { hr.appendChild(el('th', null, h)); }); t.appendChild(hr);
        r.rows.forEach(function (x) { var tr = el('tr'); [x.y + '년차', wonM(x.mkt), wonM(x.pub), f(x.prop) + '원', f(x.cre) + '원', wonM(x.rent), wonM(x.int)].forEach(function (s) { tr.appendChild(el('td', null, s)); }); t.appendChild(tr); });
        var sc = el('div', 'iv-scroll'); sc.appendChild(t); o3.appendChild(sc);
        o3.appendChild(el('p', 'iv-note', '※ 세금은 부동산 세금 계산기와 같은 계산 엔진·법령 기준표(' + (X.R.meta.basis || '') + ' 기준)로 계산했습니다. 가격·공시가격은 입력한 가정으로만 움직이며, 다른 주택의 공시가격은 넣지 않아 다주택 종부세는 이 집만으로 계산합니다. 감면·특례·개별 사실관계에 따라 실제 세액은 달라집니다.'));
        if (r.notes.length) o3.appendChild(el('p', 'iv-note', '※ ' + r.notes.slice(0, 3).join(' ')));
      }, function () { o3.textContent = ''; err(o3, '세금 계산기를 불러오지 못했습니다. 잠시 뒤 다시 열어 주십시오.'); });
    }, 120); }
    f3.addEventListener('input', run3); f3.addEventListener('change', run3); run3();
  }
  window.GBIC.render = render;
})();
