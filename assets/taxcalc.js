/* 부동산 세금 계산기(#taxcalc): 취득세·양도소득세·재산세·종합부동산세·중개보수 모의계산.
   세율·구간·공제액·기한은 모두 data/tax/rules.json(법령 기준표)에서 읽는다. 이 파일에는 계산 순서만 두므로
   법령이 바뀌면 rules.json만 고치면 된다. 계산은 이 화면 안에서만 하고 어디에도 보내지 않는다.
   계산 엔진(makeEngine)은 Node에서도 불러 시험한다(tools/check/taxcalc_test.js). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GBTaxEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ───────── 날짜·금액 도우미 ───────── */
  function ymd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? { y: +m[1], m: +m[2], d: +m[3], s: m[0] } : null; }
  // 만 보유연수: 기간은 취득일 다음 날부터 기산하므로 양도일이 취득일의 n년 뒤 같은 날 이후면 n년
  function fullYears(a, b) {
    var A = ymd(a), B = ymd(b); if (!A || !B) return NaN;
    var y = B.y - A.y; if (B.m < A.m || (B.m === A.m && B.d < A.d)) y--; return y;
  }
  function addMonths(s, n) {
    var A = ymd(s); if (!A) return '';
    var t = A.m - 1 + n, y = A.y + Math.floor(t / 12), m = (t % 12 + 12) % 12 + 1;
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate(), d = Math.min(A.d, last);
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
  }
  function won(x) { return Math.floor(Math.round(x * 1e4) / 1e4); } // 원 미만 버림(부동소수 오차 보정)

  function makeEngine(R) {
    var P = {};
    R.params.forEach(function (p) { P[p.id] = p; });
    function v(id) { if (!P[id]) throw new Error('법령 기준표에 없는 항목: ' + id); return P[id].value; }
    function law(id) { var p = P[id], L = R.laws[p.law]; return L.name + ' ' + p.article; }
    function brk(tab, x) {
      if (!(x > 0)) return 0;
      for (var i = 0; i < tab.length; i++) { var t = tab[i]; if (t.upTo == null || x <= t.upTo) return t.base + (x - t.over) * t.rate; }
      return 0;
    }
    function brkRow(tab, x) { for (var i = 0; i < tab.length; i++) { var t = tab[i]; if (t.upTo == null || x <= t.upTo) return t; } return tab[tab.length - 1]; }
    function pct(r, d) { var s = (Math.round(r * 100 * Math.pow(10, d == null ? 2 : d)) / Math.pow(10, d == null ? 2 : d)).toString(); return s + '%'; }
    function n(x) { return Math.round(x).toLocaleString('ko-KR'); }
    function step(S, k, f, val, b) { S.push({ k: k, f: f, v: val, b: b || '' }); }

    /* ───────── 1. 취득세 ───────── */
    function acq(o) {
      var S = [], N = [], base = +o.price;
      if (!(base > 0)) return { err: '취득가액(과세표준)을 넣어 주세요.' };
      var std = +o.std > 0 ? +o.std : base;
      var hb = v('acq.heavy.base'), E = v('acq.edu'), rr = v('acq.rural'), T = v('acq.house.tiers');
      var isHouse = o.kind === 'house', corp = o.owner === 'corp';
      var cnt = Math.max(1, Math.round(+o.houses || 1));
      var rate = 0, mode = 'std', rid = '', heavyStd = v('acq.std.other');
      step(S, '과세표준', o.cause === 'inherit' ? '시가표준액' : o.cause === 'gift' ? '시가인정액(없으면 시가표준액)' : '취득당시가액', base, '지방세법 제10조의2~제10조의6');
      if (isHouse && o.cause === 'buy') {
        var cheapCap = o.capital ? v('acq.heavy.cheap').capital : v('acq.heavy.cheap').other;
        var cheap = std <= cheapCap && !o.redevelop;
        var eff = cnt; if (!corp && o.temp2 && cnt === 2) { eff = 1; N.push('일시적 2주택: 종전 주택을 기간 안에 처분하면 1주택 세율을 적용합니다(' + law('acq.temp2') + '). 처분하지 않으면 중과세율과의 차액이 추징됩니다.'); }
        var heavy = null;
        if (corp) heavy = 'acq.heavy.corp';
        else if (o.adj ? eff === 2 : eff === 3) heavy = 'acq.heavy.m8';
        else if (o.adj ? eff >= 3 : eff >= 4) heavy = 'acq.heavy.m12';
        if (heavy && cheap) { N.push('시가표준액 ' + n(std) + '원은 중과 제외 기준(' + (o.capital ? '수도권 ' : '수도권 밖 ') + n(cheapCap) + '원 이하) 이내여서 중과하지 않습니다(' + law('acq.heavy.cheap') + ').'); heavy = null; }
        if (heavy) { mode = 'heavy'; rid = heavy; rate = v(heavy); step(S, '세율(중과)', (corp ? '법인' : '1세대 ' + eff + '주택' + (o.adj ? '(조정대상지역)' : '(조정대상지역 외)')) + ': 4% + 중과기준세율 ' + pct(hb) + ' × ' + Math.round((rate - heavyStd) / hb) + ' = ' + pct(rate), rate, law(heavy)); }
        else {
          mode = 'house'; rid = 'acq.house.tiers';
          if (base <= T.low) rate = T.rLow;
          else if (base > T.high) rate = T.rHigh;
          else { var p = T.rLow * 100 + (base - T.low) * (T.rHigh - T.rLow) * 100 / (T.high - T.low), dg = Math.pow(10, T.midDigits); rate = Math.round(p * dg) / dg / 100; }
          step(S, '세율', base <= T.low ? n(T.low) + '원 이하: ' + pct(rate) : base > T.high ? n(T.high) + '원 초과: ' + pct(rate) : T.mid.split(',')[0] + ' = ' + pct(rate, T.midDigits), rate, law('acq.house.tiers'));
        }
      } else if (isHouse && o.cause === 'gift') {
        var gMin = v('acq.heavy.giftMin');
        if (o.adj && std >= gMin && !o.giftFrom1h) { mode = 'heavy'; rid = 'acq.heavy.gift'; rate = v(rid); step(S, '세율(중과)', '조정대상지역 주택 무상취득, 시가표준액 ' + n(gMin) + '원 이상: 4% + 중과기준세율 ' + pct(hb) + ' × 4 = ' + pct(rate), rate, law(rid) + ', ' + law('acq.heavy.giftMin')); }
        else { rid = 'acq.std.gift'; rate = v(rid); step(S, '세율', '무상취득 표준세율 ' + pct(rate), rate, law(rid)); if (o.adj && std >= gMin) N.push('1세대 1주택자의 주택을 배우자·직계존비속이 무상취득하는 경우는 중과하지 않습니다(' + law('acq.heavy.giftMin') + ').'); }
      } else if (o.cause === 'inherit') {
        if (isHouse && o.inherit1h) { mode = 'inherit1h'; rid = 'acq.inherit1h'; rate = v(rid); step(S, '세율(특례)', '상속 표준세율 ' + pct(v('acq.std.inherit')) + ' − 중과기준세율 ' + pct(hb) + ' = ' + pct(rate), rate, law(rid)); }
        else { rid = o.kind === 'farm' ? 'acq.std.inheritFarm' : 'acq.std.inherit'; rate = v(rid); step(S, '세율', '상속 표준세율 ' + pct(rate), rate, law(rid)); }
      } else if (o.cause === 'gift') { rid = 'acq.std.gift'; rate = v(rid); step(S, '세율', '무상취득 표준세율 ' + pct(rate), rate, law(rid)); }
      else if (o.cause === 'original') { rid = 'acq.std.original'; rate = v(rid); step(S, '세율', '원시취득 표준세율 ' + pct(rate), rate, law(rid)); }
      else { rid = o.kind === 'farm' ? 'acq.std.otherFarm' : 'acq.std.other'; rate = v(rid); step(S, '세율', (o.kind === 'farm' ? '농지' : '토지·건물') + ' 유상취득 표준세율 ' + pct(rate), rate, law(rid)); }

      var tax = won(base * rate);
      step(S, '취득세 산출세액', '과세표준 × ' + pct(rate, mode === 'house' ? 4 : 2), tax, law(rid));

      // 지방교육세
      var edu, eduF;
      if (mode === 'heavy') { edu = won(base * (heavyStd - hb) * E.rate); eduF = '과세표준 × (4% − 2%) × 20%'; }
      else if (mode === 'house') { edu = won(base * rate * E.houseHalf * E.rate); eduF = '과세표준 × 세율 ' + pct(rate, 4) + ' × 50% × 20%'; }
      else if (mode === 'inherit1h') { var r0 = v('acq.std.inherit'); edu = won(base * (r0 - hb) * E.rate); eduF = '과세표준 × (' + pct(r0) + ' − 2%) × 20%'; }
      else { edu = won(base * Math.max(0, rate - hb) * E.rate); eduF = '과세표준 × (' + pct(rate) + ' − 2%) × 20%'; }

      // 농어촌특별세
      var rural = 0, ruralF;
      if (isHouse && o.small) { ruralF = '국민주택 규모 이하 주택: 비과세'; }
      else if (mode === 'inherit1h') { ruralF = '표준세율을 2%로 적용하면 특례세율이 0%이므로 없음'; }
      else if (mode === 'heavy') { var add = rate - heavyStd; rural = won(base * (hb + add) * rr); ruralF = '과세표준 × (2% + 중과분 ' + pct(add) + ') × 10%'; }
      else { rural = won(base * hb * rr); ruralF = '과세표준 × 2% × 10%'; }

      // 생애최초 주택 구입 감면
      var cut = 0, cutRural = 0, F = v('acq.first');
      if (o.first && isHouse && o.cause === 'buy' && !corp) {
        var why = [];
        if (cnt !== 1) why.push('취득 후 주택 수가 1채가 아님');
        if (base > F.maxValue) why.push('취득당시가액 ' + n(F.maxValue) + '원 초과');
        if (o.date && o.date > F.until) why.push('취득일이 감면 기한(' + F.until.replace(/-/g, '. ') + '.) 이후');
        if (why.length) N.push('생애최초 감면 대상 아님: ' + why.join(', ') + '(' + law('acq.first') + ').');
        else {
          var lim = (function () {
            if (o.depop) return F.small;
            if (o.young && F.youngAge && o.date && o.date >= F.youngFrom) return F.small;
            var vcap = o.capital ? F.smallValueCapital : F.smallValue;
            if ((o.htype === 'multi' || o.htype === 'urban') && +o.area > 0 && +o.area <= F.smallArea && base <= vcap) return F.small;
            if (o.htype === 'dagagu' && base <= vcap) return F.small;
            return F.other;
          })();
          cut = Math.min(tax, lim);
          step(S, '생애최초 감면', '산출세액 ' + n(tax) + '원 ' + (tax <= lim ? '≤ ' : '> ') + '한도 ' + n(lim) + '원 → ' + (tax <= lim ? '면제' : n(lim) + '원 공제') + (lim === F.small ? '(소형주택·인구감소지역·40세 미만 한도)' : ''), -cut, law('acq.first'));
          if (!o.small) { cutRural = won(cut * v('acq.ruralCut')); }
          N.push('생애최초 감면은 취득일부터 3년 안에 매각·증여하거나 다른 용도(임대 포함)로 쓰면 추징됩니다(' + law('acq.first') + ' 제4항).');
          N.push('감면받은 경우의 지방교육세는 지방세법 제151조제1항제1호다목에 따라 달라질 수 있어 이 계산에서는 감면 전 금액으로 표시합니다.');
        }
      }
      if (o.first && isHouse && o.cause === 'buy' && o.young && !(o.date && o.date >= F.youngFrom)) N.push('40세 미만 취득자의 300만원 한도는 ' + F.youngFrom.replace(/-/g, '. ') + '. 이후 취득분부터 적용됩니다(' + law('acq.first') + ').');
      if (o.kind === 'bldg' && o.cause === 'buy') N.push('오피스텔도 2027. 1. 1. 이후 취득분부터 생애최초 감면 대상이 되었으나(' + law('acq.first') + ') 이 계산에는 넣지 않았습니다.');
      var taxPay = tax - cut;
      if (cut) step(S, '납부할 취득세', '산출세액 − 감면', taxPay, law('acq.first'));
      step(S, '지방교육세', eduF, edu, law('acq.edu'));
      step(S, '농어촌특별세', ruralF, rural, isHouse && o.small ? law('acq.ruralExempt') : law('acq.rural'));
      if (cutRural) step(S, '농어촌특별세(감면분)', '감면세액 ' + n(cut) + '원 × 20%', cutRural, law('acq.ruralCut'));
      else if (cut && o.small) N.push('국민주택 규모 이하 주택의 감면분 농어촌특별세는 비과세입니다(' + law('acq.ruralCut') + ').');
      var total = taxPay + edu + rural + cutRural;
      step(S, '합계', '취득세 + 지방교육세 + 농어촌특별세', total, '');
      return { total: total, rate: rate, items: [['취득세', taxPay], ['지방교육세', edu], ['농어촌특별세', rural + cutRural]], steps: S, notes: N, effRate: total / base };
    }

    /* ───────── 2. 양도소득세 ───────── */
    function tr(o) {
      var S = [], N = [];
      var sell = +o.sell, buy = +o.buy, cost = +o.cost || 0;
      if (!(sell > 0) || !(buy >= 0)) return { err: '양도가액과 취득가액을 넣어 주세요.' };
      if (!ymd(o.acqDate) || !ymd(o.sellDate)) return { err: '취득일과 양도일을 넣어 주세요.' };
      if (o.sellDate < o.acqDate) return { err: '양도일이 취득일보다 앞섭니다.' };
      var hold = fullYears(o.acqDate, o.sellDate), res = Math.max(0, Math.floor(+o.res || 0));
      var gain = sell - buy - cost;
      step(S, '양도차익', '양도가액 ' + n(sell) + ' − 취득가액 ' + n(buy) + ' − 필요경비 ' + n(cost), gain, '소득세법 제96조·제97조');
      step(S, '보유기간', o.acqDate + ' ~ ' + o.sellDate + ' (만 ' + hold + '년)', hold, '소득세법 제95조제4항, 제104조제2항');
      if (gain <= 0) { step(S, '합계', '양도차익이 없어 낼 세금 없음', 0, ''); return { total: 0, items: [['양도소득세', 0], ['지방소득세', 0]], steps: S, notes: N }; }
      var isHouse = o.asset === 'house', taxable = gain, oneOk = false, high = v('tr.high'), ex = v('tr.exempt');
      if (isHouse && o.one && !o.unreg) {
        if (hold < ex.hold) N.push('보유기간이 ' + ex.hold + '년 미만이어서 1세대 1주택 비과세를 적용하지 않았습니다(' + law('tr.exempt') + ').');
        else if (o.acqAdj && res < ex.resAdj) N.push('취득 당시 조정대상지역 주택은 보유기간 중 ' + ex.resAdj + '년 이상 거주해야 비과세됩니다(' + law('tr.exempt') + ').');
        else oneOk = true;
      }
      if (oneOk) {
        if (sell <= high) {
          step(S, '1세대 1주택 비과세', '양도가액 ' + n(sell) + '원 ≤ ' + n(high) + '원 → 전액 비과세', 0, '소득세법 제89조제1항제3호, ' + law('tr.high'));
          step(S, '합계', '비과세', 0, '');
          return { total: 0, items: [['양도소득세', 0], ['지방소득세', 0]], steps: S, notes: N, exempt: true };
        }
        taxable = gain * (sell - high) / sell;
        step(S, '과세 양도차익(고가주택)', '양도차익 × (양도가액 − ' + n(high) + ') ÷ 양도가액', won(taxable), law('tr.high'));
        taxable = won(taxable);
      }
      // 다주택 중과
      var heavy = false, add = 0, G = v('tr.grace'), H = v('tr.heavy');
      if (isHouse && !oneOk && !o.unreg && (+o.houses || 1) >= 2 && o.adj && !o.heavyEx) {
        var inGrace = o.sellDate >= G.from && o.sellDate <= G.to && hold >= G.minHold;
        var transit = !!o.transit && o.sellDate > G.to;
        if (inGrace) N.push('양도일이 다주택 중과 한시 배제 기간(' + G.from + ' ~ ' + G.to + ')이고 보유 ' + G.minHold + '년 이상이어서 중과하지 않습니다(' + law('tr.grace') + ').');
        else if (transit) N.push('경과규정 대상(2026. 5. 9.까지 계약·계약금 수령, 계약일부터 ' + G.transitMonths + '개월(별표 지역 ' + G.transitMonthsTable + '개월) 안에 양도)으로 보아 중과하지 않았습니다(' + law('tr.grace') + ').');
        else {
          heavy = true; add = (+o.houses >= 3) ? H.add3 : H.add2;
          var HE = v('tr.heavyEase'), ey = o.sellDate >= '2028-01-01' && o.sellDate <= '2028-12-31' ? HE.y2028 : o.sellDate >= '2027-01-01' && o.sellDate <= '2027-12-31' ? HE.y2027 : null;
          if (ey) N.push('양도일이 ' + o.sellDate.slice(0, 4) + '년이면 보유기간 등을 고려해 시행령으로 정하는 주택은 중과가 +' + pct((+o.houses >= 3) ? ey.add3 : ey.add2, 0) + 'p로 낮아집니다. 대상 주택을 정하는 시행령이 아직 개정되지 않아 이 계산은 +' + pct(add, 0) + 'p로 표시했습니다(' + law('tr.heavyEase') + ').');
          else if (o.sellDate >= '2026-05-10' && o.sellDate <= '2026-12-31') N.push('2026. 5. 10.~12. 31. 양도분을 2027. 1. 1. 이후 신고하면 시행령으로 정하는 주택은 +5%p(3주택 이상 +10%p)가 적용됩니다(소득세법 부칙(법률 제22151호) 제14조제2항). 대상 주택을 정하는 시행령이 아직 개정되지 않아 이 계산은 +' + pct(add, 0) + 'p로 표시했습니다.');
        }
      }
      // 장기보유특별공제
      var lr = 0, lf = '', T1 = v('tr.ltd1'), T2 = v('tr.ltd2');
      if (o.unreg) lf = '미등기양도자산: 적용 안 함';
      else if (heavy) lf = '조정대상지역 다주택 중과 대상: 적용 안 함';
      else if (o.asset === 'presale') lf = '분양권: 적용 대상(토지·건물) 아님';
      else if (hold < T1.minYears) lf = '보유 ' + T1.minYears + '년 미만: 적용 안 함';
      else if (oneOk && res >= T2.minRes) {
        var hr = Math.min(T2.holdMax, T2.holdStep * hold), rr2 = res >= T1.minYears ? Math.min(T2.resMax, T2.resStep * res) : T2.res2;
        lr = hr + rr2; lf = '표2: 보유 ' + hold + '년 ' + pct(hr) + ' + 거주 ' + res + '년 ' + pct(rr2) + ' = ' + pct(lr);
      } else { lr = Math.min(T1.max, T1.start + T1.step * (hold - T1.minYears)); lf = '표1: 보유 ' + hold + '년 ' + pct(lr); }
      var ltd = won(taxable * lr);
      step(S, '장기보유특별공제', lf + (lr ? ' → ' + n(taxable) + ' × ' + pct(lr) : ''), -ltd, lr ? law(oneOk && res >= T2.minRes ? 'tr.ltd2' : 'tr.ltd1') : law('tr.ltd1'));
      var income = taxable - ltd;
      step(S, '양도소득금액', '과세 양도차익 − 장기보유특별공제', income, '소득세법 제95조제1항');
      var DL = v('tr.deductLong'), longOk = oneOk && !o.unreg && o.sellDate >= DL.from && res >= DL.minRes && sell <= DL.maxSell;
      var ded, dedF, dedB = law('tr.deduct');
      if (o.unreg) { ded = 0; dedF = '미등기양도자산: 적용 안 함'; }
      else if (longOk) {
        var dlim = o.dedUsed ? DL.amount - v('tr.deduct') : DL.amount;
        ded = Math.min(dlim, income); dedB = law('tr.deductLong');
        dedF = '장기거주주택(거주 ' + res + '년, 양도가액 ' + n(DL.maxSell) + '원 이하): 연 ' + n(DL.amount) + '원' + (o.dedUsed ? '(다른 양도에서 받은 ' + n(v('tr.deduct')) + '원 제외)' : '');
        N.push('장기거주주택 기본공제는 특수관계인에게 양도하는 경우에는 적용되지 않습니다. 보유·거주기간 계산의 세부 기준은 소득세법 시행령 개정으로 정해집니다(' + law('tr.deductLong') + ').');
      }
      else if (o.dedUsed) { ded = 0; dedF = '같은 해 다른 양도에서 이미 공제'; }
      else { ded = Math.min(v('tr.deduct'), income); dedF = '연 ' + n(v('tr.deduct')) + '원'; }
      step(S, '양도소득 기본공제', dedF, -ded, dedB);
      var tb = income - ded;
      step(S, '과세표준', '양도소득금액 − 기본공제', tb, '소득세법 제92조');
      // 세율
      var B = v('tr.basic'), Sh = v('tr.short'), basic = brk(B, tb), raw, rf, rb;
      var row = brkRow(B, tb), basicF = '기본세율 ' + (row.base ? n(row.base) + ' + (' + n(tb) + ' − ' + n(row.over) + ') × ' + pct(row.rate) : n(tb) + ' × ' + pct(row.rate));
      if (o.unreg) { raw = tb * v('tr.unreg'); rf = '미등기 ' + pct(v('tr.unreg')); rb = law('tr.unreg'); }
      else if (isHouse) {
        var sr = hold < 1 ? Sh.houseLt1 : hold < 2 ? Sh.houseLt2 : null;
        if (heavy) {
          var hv = basic + tb * add;
          raw = hv; rf = basicF + ' + 중과 ' + pct(add); rb = law('tr.heavy');
          if (sr != null && tb * sr > hv) { raw = tb * sr; rf = '단기 보유 ' + pct(sr) + '(중과세액보다 커서 적용)'; rb = law('tr.short'); }
        } else if (sr != null) { raw = tb * sr; rf = '주택 보유 ' + (hold < 1 ? '1년 미만 ' : '2년 미만 ') + pct(sr); rb = law('tr.short'); }
        else { raw = basic; rf = basicF; rb = law('tr.basic'); }
      } else if (o.asset === 'presale') { var ps = hold < 1 ? Sh.presaleLt1 : Sh.presale; raw = tb * ps; rf = '분양권 ' + (hold < 1 ? '1년 미만 ' : '1년 이상 ') + pct(ps); rb = law('tr.short'); }
      else {
        var os = hold < 1 ? Sh.otherLt1 : hold < 2 ? Sh.otherLt2 : null;
        if (o.asset === 'nonbiz') {
          var nb = basic + tb * v('tr.nonbiz');
          raw = nb; rf = basicF + ' + 10%p(비사업용 토지)'; rb = law('tr.nonbiz');
          if (os != null && tb * os > nb) { raw = tb * os; rf = '단기 보유 ' + pct(os) + '(비사업용 토지 세액보다 커서 적용)'; rb = law('tr.short'); }
        } else if (os != null) { raw = tb * os; rf = '토지·건물 보유 ' + (hold < 1 ? '1년 미만 ' : '2년 미만 ') + pct(os); rb = law('tr.short'); }
        else { raw = basic; rf = basicF; rb = law('tr.basic'); }
      }
      var tax = won(raw);
      step(S, '양도소득세 산출세액', rf, tax, rb);
      var local = won(raw * v('tr.local'));
      step(S, '지방소득세(양도소득분)', '산출세액 × 10%(세율이 소득세의 10분의 1)', local, law('tr.local'));
      var total = tax + local;
      step(S, '합계', '양도소득세 + 지방소득세', total, '');
      if (isHouse && !oneOk && (+o.houses || 1) >= 2 && o.adj && o.heavyEx) N.push('중과 제외 주택(소득세법 시행령 제167조의3·제167조의10 각 호)으로 보아 기본세율을 적용했습니다.');
      return { total: total, items: [['양도소득세', tax], ['지방소득세', local]], steps: S, notes: N, heavy: heavy, ltdRate: lr, taxBase: tb };
    }

    /* ───────── 3. 재산세 ───────── */
    function prop(o) {
      var S = [], N = [], val = +o.value;
      if (!(val > 0)) return { err: '공시가격(시가표준액)을 넣어 주세요.' };
      var kind = o.kind, F = v('prop.fmv'), ratio, rid, tax, base;
      if (kind === 'house') {
        if (o.one) { var t = v('prop.fmv1'); for (var i = 0; i < t.length; i++) if (t[i].upTo == null || val <= t[i].upTo) { ratio = t[i].rate; break; } }
        else ratio = F.house;
        base = val * ratio;
        step(S, '과세표준', '공시가격 ' + n(val) + ' × 공정시장가액비율 ' + pct(ratio), won(base), o.one ? law('prop.fmv1') : law('prop.fmv'));
        if (+o.prev > 0) {
          var cap = +o.prev * ratio + base * v('prop.cap');
          if (cap < base) { step(S, '과세표준상한 적용', '직전 연도 공시가격 ' + n(+o.prev) + ' × ' + pct(ratio) + ' + 올해 과세표준 × ' + pct(v('prop.cap')) + ' = ' + n(won(cap)), won(cap), law('prop.cap')); base = cap; }
          else N.push('과세표준상한액(' + n(won(cap)) + '원)이 올해 과세표준보다 커서 상한이 적용되지 않습니다(' + law('prop.cap') + ').');
        }
        base = won(base);
        var H1 = v('prop.house1');
        if (o.one && val <= H1.maxValue) { rid = 'prop.house1'; tax = brk(H1.brackets, base); var r1 = brkRow(H1.brackets, base); step(S, '재산세(1세대 1주택 특례세율)', r1.base ? n(r1.base) + ' + (' + n(base) + ' − ' + n(r1.over) + ') × ' + pct(r1.rate, 3) : n(base) + ' × ' + pct(r1.rate, 3), won(tax), law(rid)); }
        else { rid = 'prop.house'; tax = brk(v(rid), base); var r2 = brkRow(v(rid), base); step(S, '재산세', r2.base ? n(r2.base) + ' + (' + n(base) + ' − ' + n(r2.over) + ') × ' + pct(r2.rate, 3) : n(base) + ' × ' + pct(r2.rate, 3), won(tax), law(rid)); if (o.one) N.push('공시가격이 ' + n(H1.maxValue) + '원을 넘어 1세대 1주택 특례세율 대신 표준세율을 적용합니다(' + law('prop.house1') + ').'); }
      } else {
        ratio = F.landBldg; base = won(val * ratio);
        step(S, '과세표준', '시가표준액 ' + n(val) + ' × 공정시장가액비율 ' + pct(ratio), base, law('prop.fmv'));
        if (kind === 'bldg') { var Bd = v('prop.bldg'), br = Bd[o.btype || 'general']; rid = 'prop.bldg'; tax = base * br; step(S, '재산세', '과세표준 × ' + pct(br, 2), won(tax), law(rid)); }
        else if (kind === 'landComp' || kind === 'landSep') { rid = kind === 'landComp' ? 'prop.landComp' : 'prop.landSep'; tax = brk(v(rid), base); var r3 = brkRow(v(rid), base); step(S, '재산세', (r3.base ? n(r3.base) + ' + (' + n(base) + ' − ' + n(r3.over) + ') × ' : n(base) + ' × ') + pct(r3.rate, 2), won(tax), law(rid)); N.push('종합합산·별도합산 토지는 같은 시·군·구 안에 있는 해당 토지의 공시가격을 모두 더해 계산합니다(지방세법 제113조).'); }
        else { var Sp = v('prop.landSplit'), sr = Sp[o.stype || 'other']; rid = 'prop.landSplit'; tax = base * sr; step(S, '재산세', '과세표준 × ' + pct(sr, 2), won(tax), law(rid)); }
      }
      tax = won(tax);
      var urban = o.urban ? won(base * v('prop.urban')) : 0;
      step(S, '재산세 도시지역분', o.urban ? '과세표준 × ' + pct(v('prop.urban'), 2) : '도시지역분 과세 지역 아님', urban, law('prop.urban'));
      if (kind !== 'house' && +o.prevTax > 0) {
        var lim = won(+o.prevTax * v('prop.burden'));
        if (tax > lim) { step(S, '세부담 상한', '직전 연도 재산세 상당액 ' + n(+o.prevTax) + ' × 150% = ' + n(lim) + '원까지 징수', lim, law('prop.burden')); tax = lim; }
        N.push('세부담 상한은 재산세(도시지역분 제외)에만 적용했습니다. 도시지역분의 상한은 직전 연도 도시지역분 상당액으로 따로 따집니다(' + law('prop.burden') + ').');
      }
      var edu = won(tax * v('prop.edu'));
      step(S, '지방교육세', '재산세 ' + n(tax) + ' × 20%(도시지역분 제외)', edu, law('prop.edu'));
      var fire = 0, fv = kind === 'bldg' ? (+o.bval > 0 ? +o.bval : val) : +o.bval;
      if (kind === 'house' || kind === 'bldg') {
        if (fv > 0) { var fb = won(fv * ratio); fire = won(brk(v('prop.fire'), fb)); var r4 = brkRow(v('prop.fire'), fb); step(S, '지역자원시설세(소방분)', '건축물 과세표준 ' + n(fb) + (r4.base ? ' → ' + n(r4.base) + ' + 초과분 × ' : ' × ') + pct(r4.rate, 2), fire, law('prop.fire')); }
        else N.push('지역자원시설세(소방분)는 건축물 부분에만 매겨집니다. 주택의 건축물 부분 시가표준액을 넣으면 함께 계산합니다(' + law('prop.fire') + ').');
      }
      var total = tax + urban + edu + fire;
      step(S, '합계', '재산세 + 도시지역분 + 지방교육세' + (fire ? ' + 지역자원시설세' : ''), total, '');
      if (kind === 'house') N.push('주택은 세부담 상한(전년 대비 150%) 대신 과세표준상한제를 적용합니다(' + law('prop.burden') + ' 단서, ' + law('prop.cap') + ').');
      return { total: total, items: [['재산세', tax], ['도시지역분', urban], ['지방교육세', edu], ['지역자원시설세', fire]], steps: S, notes: N, base: base, ratio: ratio };
    }

    /* ───────── 4. 종합부동산세(주택분) ───────── */
    function cre(o) {
      var S = [], N = [], H = (o.houses || []).map(Number).filter(function (x) { return x > 0; });
      if (!H.length) return { err: '주택 공시가격을 넣어 주세요.' };
      if (R.meta.taxYear < 2027) N.push(R.meta.taxYear + '년도 납세의무분 기준입니다. 2027년도분부터는 개정 종합부동산세법(법률 제22153호)에 따라 공제금액·세율·세액공제가 바뀌며, 공정시장가액비율을 정하는 시행령이 개정되면 반영합니다.');
      var corp = o.owner === 'corp', cnt = Math.max(H.length, Math.round(+o.count || 0)), one = !corp && !!o.one && H.length === 1;
      if (o.one && H.length !== 1) N.push('1세대 1주택자 공제는 주택이 1채일 때만 적용했습니다.');
      var sum = H.reduce(function (s, x) { return s + x; }, 0), D = v('cre.deduct'), ded = corp ? D.corp : one ? D.one : D.general, fmv = v('cre.fmv');
      step(S, '공시가격 합계', H.map(n).join(' + '), sum, '종합부동산세법 제8조제1항');
      var tb = won(Math.max(0, (sum - ded) * fmv));
      step(S, '과세표준', '(공시가격 합계 − 공제 ' + n(ded) + ') × 공정시장가액비율 ' + pct(fmv), tb, law('cre.deduct') + ', ' + law('cre.fmv'));
      if (!(tb > 0)) { step(S, '합계', '과세표준이 0원이어서 종합부동산세 없음', 0, ''); return { total: 0, items: [['종합부동산세', 0], ['농어촌특별세', 0]], steps: S, notes: N }; }
      var calc, rid;
      if (corp) { var C = v('cre.corp'), cr = cnt >= 3 ? C.ge3 : C.le2; rid = 'cre.corp'; calc = tb * cr; step(S, '종합부동산세 산출세액', '법인 ' + (cnt >= 3 ? '3주택 이상 ' : '2주택 이하 ') + '과세표준 × ' + pct(cr, 1), won(calc), law(rid)); }
      else { rid = cnt >= 3 ? 'cre.rate3' : 'cre.rate2'; calc = brk(v(rid), tb); var r = brkRow(v(rid), tb); step(S, '종합부동산세 산출세액', (cnt >= 3 ? '3주택 이상 ' : '2주택 이하 ') + (r.base ? n(r.base) + ' + (' + n(tb) + ' − ' + n(r.over) + ') × ' : n(tb) + ' × ') + pct(r.rate, 1), won(calc), law(rid)); }
      calc = won(calc);
      // 공제할 재산세액
      var PF = v('prop.fmv'), PT = v('prop.house'), P1 = v('prop.house1'), FM = v('cre.propDeduct');
      var ratioOf = function (x) { if (!one) return PF.house; var t = v('prop.fmv1'); for (var i = 0; i < t.length; i++) if (t[i].upTo == null || x <= t[i].upTo) return t[i].rate; return PF.house; };
      var levied = 0, stdEq = 0;
      H.forEach(function (x) { var b = won(x * ratioOf(x)); stdEq += brk(PT, b); levied += (one && x <= P1.maxValue) ? brk(P1.brackets, b) : brk(PT, b); });
      levied = +o.propTax > 0 ? +o.propTax : won(levied); stdEq = won(stdEq);
      var rp = ratioOf(H[0]), numer = tb * rp * FM.topRate, pd = stdEq > 0 ? Math.min(levied, won(levied * numer / stdEq)) : 0;
      step(S, '공제할 재산세액', '재산세 ' + n(levied) + ' × (과세표준 ' + n(tb) + ' × ' + pct(rp) + ' × ' + pct(FM.topRate, 1) + ') ÷ 표준세율 재산세 상당액 ' + n(stdEq), -pd, law('cre.propDeduct'));
      var t1 = Math.max(0, calc - pd), credit = 0;
      if (one) {
        var ar = 0, hr = 0; v('cre.age').forEach(function (s) { if (+o.age >= s.min) ar = s.rate; }); v('cre.hold').forEach(function (s) { if (+o.hold >= s.min) hr = s.rate; });
        var cr2 = Math.min(v('cre.creditCap'), ar + hr);
        credit = won(t1 * cr2);
        step(S, '1세대 1주택자 세액공제', '연령 ' + pct(ar, 0) + ' + 보유 ' + pct(hr, 0) + (ar + hr > cr2 ? ' → 한도 ' + pct(cr2, 0) : ' = ' + pct(cr2, 0)) + ' × ' + n(t1), -credit, law('cre.age') + '·제8항, ' + law('cre.creditCap').replace(/^종합부동산세법 /, ''));
      }
      var t2 = t1 - credit;
      if (!corp && +o.prevTotal > 0) {
        var limit = +o.prevTotal * v('cre.burden') - levied;
        if (t2 > limit) { var t3 = Math.max(0, won(limit)); step(S, '세부담 상한', '(직전 연도 총세액 ' + n(+o.prevTotal) + ' × 150%) − 올해 재산세 ' + n(levied) + ' = ' + n(t3) + '원까지', t3 - t2, law('cre.burden')); t2 = t3; }
      }
      step(S, '납부할 종합부동산세', '산출세액 − 재산세 공제' + (credit ? ' − 세액공제' : ''), t2, '종합부동산세법 제9조');
      var rural = won(t2 * v('cre.rural'));
      step(S, '농어촌특별세', '종합부동산세 × 20%', rural, law('cre.rural'));
      var total = t2 + rural;
      step(S, '합계', '종합부동산세 + 농어촌특별세', total, '');
      if (!(+o.propTax > 0)) N.push('공제할 재산세액은 공시가격으로 다시 계산한 재산세를 썼습니다. 고지서의 주택분 재산세(도시지역분 제외)를 넣으면 그 금액으로 계산합니다.');
      return { total: total, items: [['종합부동산세', t2], ['농어촌특별세', rural]], steps: S, notes: N, base: tb, propDeduct: pd };
    }

    /* ───────── 5. 중개보수 ───────── */
    function brkFee(o) {
      var S = [], N = [], price = +o.price || 0, mon = +o.monthly || 0;
      if (!(price > 0) && !(mon > 0)) return { err: '거래금액(보증금)을 넣어 주세요.' };
      var amt = price, C = v('brk.conv');
      if (o.deal === 'lease') {
        amt = price + mon * C.mult; var f = '보증금 ' + n(price) + ' + 월 차임 ' + n(mon) + ' × ' + C.mult;
        if (mon > 0 && amt < C.low) { amt = price + mon * C.multLow; f = '보증금 + 월 차임 × ' + C.mult + '이 ' + n(C.low) + '원 미만 → 보증금 ' + n(price) + ' + 월 차임 ' + n(mon) + ' × ' + C.multLow; }
        step(S, '거래금액', mon > 0 ? f : '보증금', amt, law('brk.conv'));
      } else step(S, '거래금액', o.deal === 'swap' ? '교환: 가액이 큰 중개대상물의 가액' : '매매가액', amt, law('brk.conv'));
      var fee, rate, cap = null, rid;
      if (o.kind === 'house') {
        rid = o.deal === 'lease' ? 'brk.lease' : 'brk.sale';
        var T = v(rid), row = T[T.length - 1];
        for (var i = 0; i < T.length; i++) if (T[i].lt == null || amt < T[i].lt) { row = T[i]; break; }
        rate = row.rate; cap = row.cap; fee = amt * rate; if (cap != null && fee > cap) fee = cap;
        step(S, '상한요율', pct(rate, 1) + (cap != null ? '(한도액 ' + n(cap) + '원)' : '(한도액 없음)'), rate, law(rid));
      } else if (o.kind === 'officetel') { var O = v('brk.officetel'); rid = 'brk.officetel'; rate = o.deal === 'lease' ? O.lease : O.sale; fee = amt * rate; step(S, '상한요율', '요건을 갖춘 오피스텔 ' + pct(rate, 1), rate, law(rid)); }
      else { rid = 'brk.other'; rate = v(rid); if (+o.agreed > 0 && +o.agreed / 100 < rate) rate = +o.agreed / 100; fee = amt * rate; step(S, '상한요율', '거래금액의 ' + pct(v(rid), 1) + ' 이내에서 협의' + (rate < v(rid) ? ' → 협의 요율 ' + pct(rate, 2) : ''), rate, law(rid)); }
      fee = won(fee);
      step(S, '중개보수 상한', '거래금액 × ' + pct(rate, 2) + (cap != null && amt * rate > cap ? ' → 한도액 적용' : ''), fee, law(rid));
      N.push('중개보수는 중개의뢰인 쌍방이 각각 냅니다. 위 금액은 한쪽이 내는 상한이며, 실제 금액은 이 범위에서 협의해 정합니다(' + law('brk.sale').replace(/, 별표 1$/, '') + ').');
      N.push('부가가치세는 중개보수와 별도입니다.');
      if (o.kind === 'house') N.push('주택 중개보수의 한도는 별표 1의 범위에서 중개사무소가 있는 시·도의 조례로 정합니다(' + law('brk.sale').replace(/제1항, 별표 1$/, '제1항·제3항') + '). 위 요율은 별표 1의 상한입니다.');
      return { total: fee, items: [['중개보수 상한(한쪽)', fee]], steps: S, notes: N, amount: amt, rate: rate };
    }

    return { acq: acq, tr: tr, prop: prop, cre: cre, brk: brkFee, law: law, v: v, P: P, fullYears: fullYears, addMonths: addMonths };
  }
  return { makeEngine: makeEngine, fullYears: fullYears, won: won };
});

/* ───────── 화면 ───────── */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var VER = (function () { var s = document.querySelector('script[src*="taxcalc.js"]'); var m = s && /[?&]v=([^&]+)/.exec(s.getAttribute('src')); return m ? m[1] : '1'; })();
  var R = null, E = null, loading = null, built = false, cur = 'acq';
  var TABS = [['acq', '취득세'], ['tr', '양도소득세'], ['prop', '재산세'], ['cre', '종합부동산세'], ['brk', '중개보수'], ['law', '법령 기준']];
  var DESC = {
    acq: '주택·토지·건물을 사거나 증여·상속받거나 새로 지을 때 내는 세금',
    tr: '부동산을 팔아 남긴 차익에 매기는 국세와 지방소득세',
    prop: '토지·건축물·주택을 가진 사람에게 매년 매기는 지방세',
    cre: '주택 공시가격 합계가 공제금액을 넘을 때 내는 국세',
    brk: '공인중개사에게 내는 중개보수의 법정 상한',
    law: '계산에 쓴 세율·구간·공제액과 근거 조문·시행일·확인일'
  };

  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fmt(x) { return Math.round(x).toLocaleString('ko-KR'); }
  function wonTxt(x) { var s = x < 0 ? '−' : ''; return s + fmt(Math.abs(x)) + '원'; }
  function eok(x) { // 억·만 단위 읽기
    var a = Math.abs(Math.round(x)); if (a < 1e4) return '';
    var e = Math.floor(a / 1e8), m = Math.floor((a % 1e8) / 1e4);
    return (e ? fmt(e) + '억' : '') + (m ? (e ? ' ' : '') + fmt(m) + '만' : '') + '원';
  }
  function money(s) { // '5억', '3억 5천만', '1,200,000' 모두 받는다
    var t = String(s == null ? '' : s).replace(/[,\s원]/g, '');
    if (!t) return NaN;
    if (!/[억만천백]/.test(t)) { var v0 = parseFloat(t); return isFinite(v0) ? v0 : NaN; }
    var tot = 0, m;
    if ((m = /([\d.]+)억/.exec(t))) { tot += parseFloat(m[1]) * 1e8; t = t.replace(m[0], ''); }
    if ((m = /([\d.]+)천만/.exec(t))) { tot += parseFloat(m[1]) * 1e7; t = t.replace(m[0], ''); }
    if ((m = /([\d.]+)백만/.exec(t))) { tot += parseFloat(m[1]) * 1e6; t = t.replace(m[0], ''); }
    if ((m = /([\d.]+)만/.exec(t))) { tot += parseFloat(m[1]) * 1e4; t = t.replace(m[0], ''); }
    if ((m = /([\d.]+)천/.exec(t))) { tot += parseFloat(m[1]) * 1e3; t = t.replace(m[0], ''); }
    if (t && /^[\d.]+$/.test(t)) tot += parseFloat(t);
    return tot;
  }
  function today() { var d = new Date(Date.now() + 9 * 3600e3); return d.toISOString().slice(0, 10); }
  function dot(s) { return s ? s.replace(/^(\d{4})-(\d{2})-(\d{2})$/, function (_, y, m, d) { return y + '. ' + (+m) + '. ' + (+d) + '.'; }) : ''; }
  function lawUrl(u) { try { return encodeURI(decodeURI(u)); } catch (e) { return u; } }

  /* 스타일: 사이트 색 토큰만 쓴다(밝게·어둡게 자동) */
  function style() {
    if ($('#tx-style')) return;
    var s = el('style'); s.id = 'tx-style';
    s.textContent = [
      '.taxcalc{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;min-width:0}',
      '.tx-body,.tx-pane,.tx-tail{min-width:0}',
      '.tx-tabs{display:flex;gap:6px;overflow-x:auto;padding:4px;margin:0;border:1px solid var(--line);border-radius:14px;background:var(--surface);box-shadow:var(--shadow);scrollbar-width:none}',
      '.tx-tabs::-webkit-scrollbar{display:none}',
      '.tx-tabs a{flex:1 0 auto;text-align:center;padding:9px 14px;border-radius:10px;text-decoration:none;color:var(--muted);font-weight:600;font-size:.92rem;white-space:nowrap}',
      '.tx-tabs a:hover{background:var(--accent-soft);color:var(--ink)}',
      '.tx-tabs a[aria-current="page"]{background:var(--nav-act,var(--accent));color:var(--nav-act-ink,var(--bg));box-shadow:var(--nav-act-sh,none)}',
      '.tx-lead{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 16px;margin:2px 2px 0}',
      '.tx-lead h3{margin:0;font-family:var(--f-display);font-size:1.32rem;letter-spacing:.01em}',
      '.tx-lead p{margin:0;color:var(--muted);font-size:.9rem}',
      '.tx-basis{font-size:0.8125rem;color:var(--muted);white-space:nowrap}',
      '.tx-basis b{color:var(--accent);font-weight:600}',
      '.tx-grid{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:18px;align-items:start}',
      '.tx-card{background:var(--surface);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);padding:20px;min-width:0}',
      '.tx-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 12px}',
      '.tx-form .wide{grid-column:1/-1}',
      '.tx-f{display:grid;gap:5px;align-content:start;font-size:.84rem;color:var(--muted);min-width:0}',
      '.tx-f>span{font-weight:600;color:var(--ink)}',
      '.tx-f small{font-size:0.8125rem;color:var(--muted);line-height:1.45}',
      '.tx-f input,.tx-f select,.tx-f textarea{font:inherit;font-size:.95rem;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:9px 11px;width:100%;box-sizing:border-box;font-variant-numeric:tabular-nums;min-width:0}',
      '.tx-f input:focus,.tx-f select:focus,.tx-f textarea:focus{outline:2px solid var(--accent);outline-offset:1px}',
      '.tx-f .tx-eok{font-size:0.8125rem;color:var(--accent);min-height:1em}',
      '.tx-f.bad input{border-color:#c0392b}',
      '.tx-chk{display:flex;gap:9px;align-items:flex-start;font-size:.86rem;color:var(--ink);line-height:1.45;padding:9px 11px;border:1px solid var(--line);border-radius:10px;background:var(--bg);cursor:pointer}',
      '.tx-chk input{margin:2px 0 0;width:17px;height:17px;flex:0 0 auto;accent-color:var(--accent)}',
      '.tx-chk small{display:block;color:var(--muted);font-size:0.8125rem}',
      '.tx-sep{grid-column:1/-1;margin:6px 0 0;padding-top:12px;border-top:1px dashed var(--line);font-size:0.8125rem;font-weight:700;letter-spacing:.03em;color:var(--accent)}',
      '.tx-out{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;min-width:0}','.tx-out>*{min-width:0}',
      '.tx-total{display:grid;gap:4px;padding:18px 20px;border-radius:14px;background:linear-gradient(135deg,color-mix(in srgb,var(--accent-soft) 85%,var(--surface)),var(--surface));border:1px solid color-mix(in srgb,var(--accent) 22%,var(--line))}',
      '.tx-total span{font-size:.84rem;color:var(--muted);font-weight:600}',
      '.tx-total b{font-family:var(--f-display);font-size:2.1rem;line-height:1.15;color:var(--ink);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
      '.tx-total em{font-style:normal;font-size:.86rem;color:var(--accent)}',
      '.tx-items{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}',
      '.tx-items div{padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--bg);min-width:0}',
      '.tx-items span{display:block;font-size:0.8125rem;color:var(--muted)}',
      '.tx-items b{font-size:1.02rem;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
      '.tx-steps{width:100%;border-collapse:collapse;font-size:.86rem}',
      '.tx-steps th{text-align:left;font-size:0.8125rem;color:var(--muted);font-weight:600;padding:6px 8px;border-bottom:1px solid var(--line)}',
      '.tx-steps td{padding:9px 8px;border-bottom:1px solid var(--line);vertical-align:top;line-height:1.5}',
      '.tx-steps td.k{font-weight:600;white-space:nowrap}',
      '.tx-steps td.v{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600}',
      '.tx-steps td.b{color:var(--muted);font-size:0.8125rem}',
      '.tx-steps td.f{color:var(--ink);overflow-wrap:anywhere}',
      '.tx-steps tr.sum td{border-bottom:0;border-top:2px solid var(--ink);font-size:.95rem}',
      '.tx-notes{margin:0;padding:0;list-style:none;display:grid;gap:6px}',
      '.tx-notes li{position:relative;padding-left:14px;font-size:.84rem;line-height:1.55;color:var(--ink);text-wrap:pretty}',
      '.tx-notes li::before{content:"";position:absolute;left:2px;top:.62em;width:5px;height:5px;border-radius:50%;background:var(--accent)}',
      '.tx-err{padding:14px;border-radius:12px;background:var(--bg);border:1px dashed var(--line);color:var(--muted);font-size:.9rem}',
      '.tx-acts{display:flex;flex-wrap:wrap;gap:8px}',
      '.tx-acts .btn{font-size:.86rem}',
      '.tx-disc{margin:0;font-size:.82rem;color:var(--muted);line-height:1.55;padding:10px 14px;border-left:3px solid var(--accent);background:var(--bg);border-radius:0 10px 10px 0;text-wrap:pretty}',
      '.tx-law h4{margin:0 0 6px;font-size:1rem}',
      '.tx-lawt{width:100%;border-collapse:collapse;font-size:.82rem;table-layout:fixed}','.tx-lawt td{overflow-wrap:anywhere}','.tx-lawt td:first-child{white-space:normal;font-weight:500}',
      '.tx-lawt th{text-align:left;font-size:0.8125rem;color:var(--muted);font-weight:600;padding:6px 8px;border-bottom:1px solid var(--line);white-space:nowrap}',
      '.tx-lawt td{padding:8px;border-bottom:1px solid var(--line);vertical-align:top;line-height:1.5}',
      '.tx-lawt td.val{font-variant-numeric:tabular-nums}',
      '.tx-lawt td.ok{color:var(--muted);font-size:0.8125rem}',
      '.tx-lawt .grp td{background:var(--accent-soft);font-weight:700;color:var(--ink)}',
      '.tx-laws{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:8px;margin:0 0 14px}',
      '.tx-laws a{display:grid;gap:2px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;text-decoration:none;background:var(--bg);color:var(--ink)}',
      '.tx-laws a b{font-size:.88rem}',
      '.tx-laws a span{font-size:0.8125rem;color:var(--muted)}',
      '.tx-card-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 10px;flex-wrap:wrap}',
      '.tx-card-top h4{margin:0;font-size:1rem}',
      '.tx-pend{margin:12px 0 0;padding:0 0 0 18px;font-size:.82rem;color:var(--muted);line-height:1.6}',
      '.tx-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}',
      '.tx-mini{display:none}',
      '@media (max-width:860px){.tx-grid{grid-template-columns:minmax(0,1fr)}.tx-mini{display:block;margin-top:14px;padding:12px 14px;border-radius:12px;background:var(--accent);color:var(--bg);font-weight:600;font-size:.92rem;text-decoration:none;text-align:center}}',
      '@media (max-width:560px){.tx-card{padding:15px}.tx-form{grid-template-columns:minmax(0,1fr)}.tx-total b{font-size:1.75rem}',
      '.tx-steps thead{display:none}.tx-steps,.tx-steps tbody,.tx-steps tr,.tx-steps td{display:block;width:100%;box-sizing:border-box}',
      '.tx-steps tr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;padding:9px 0;border-bottom:1px solid var(--line)}',
      '.tx-steps td.k{white-space:normal}.tx-steps td{border:0;padding:0}.tx-steps td.k{grid-column:1}.tx-steps td.v{grid-column:2;grid-row:1}.tx-steps td.f,.tx-steps td.b{grid-column:1/-1}',
      '.tx-steps tr.sum{border-top:2px solid var(--ink);border-bottom:0}.tx-steps tr.sum td{border:0}',
      '.tx-lawt thead{display:none}.tx-lawt,.tx-lawt tbody,.tx-lawt tr,.tx-lawt td{display:block;width:100%;box-sizing:border-box}.tx-lawt tr{padding:8px 0;border-bottom:1px solid var(--line)}.tx-lawt td{border:0;padding:2px 0}.tx-lawt .grp td{padding:6px 8px;border-radius:8px}.tx-lawt td[data-h]::before{content:attr(data-h) " · ";color:var(--muted);font-size:0.8125rem}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  /* 입력 칸 만들기 */
  function field(form, o) {
    var w = el('label', 'tx-f' + (o.wide ? ' wide' : '')); w.appendChild(el('span', null, o.label));
    var i;
    if (o.type === 'select') { i = el('select'); o.opts.forEach(function (x) { if (x.group) { var g = el('optgroup'); g.label = x.group; x.items.forEach(function (y) { var op = el('option', null, y[1]); op.value = y[0]; g.appendChild(op); }); i.appendChild(g); } else { var op = el('option', null, x[1]); op.value = x[0]; i.appendChild(op); } }); i.value = o.value; }
    else if (o.type === 'date') { i = el('input'); i.type = 'date'; i.value = o.value || ''; }
    else if (o.type === 'area') { i = el('textarea'); i.rows = 2; i.value = o.value || ''; }
    else { i = el('input'); i.type = 'text'; i.inputMode = o.type === 'money' ? 'numeric' : 'decimal'; i.autocomplete = 'off'; i.value = o.value != null ? o.value : ''; if (o.ph) i.placeholder = o.ph; }
    i.name = o.key; w.appendChild(i);
    var hint = null;
    if (o.type === 'money') { hint = el('span', 'tx-eok'); w.appendChild(hint); }
    if (o.help) w.appendChild(el('small', null, o.help));
    form.appendChild(w);
    var get = function () {
      if (o.type === 'money') return money(i.value);
      if (o.type === 'num') { var x = parseFloat(String(i.value).replace(/,/g, '')); return isFinite(x) ? x : NaN; }
      return i.value;
    };
    var upd = function () { if (hint) { var x = money(i.value); hint.textContent = isFinite(x) && x >= 1e4 ? eok(x) : ''; } };
    if (o.type === 'money') i.addEventListener('blur', function () { var x = money(i.value); if (isFinite(x) && x > 0) i.value = fmt(x); upd(); });
    upd();
    return { el: i, wrap: w, get: get, upd: upd };
  }
  function check(form, o) {
    var w = el('label', 'tx-chk' + (o.wide === false ? '' : ' wide')), i = el('input'); i.type = 'checkbox'; i.checked = !!o.value; i.name = o.key;
    var t = el('span', null, o.label); if (o.help) t.appendChild(el('small', null, o.help));
    w.appendChild(i); w.appendChild(t); form.appendChild(w);
    return { el: i, wrap: w, get: function () { return i.checked; } };
  }
  function sep(form, t) { form.appendChild(el('p', 'tx-sep', t)); }

  function regionOpts() {
    var A = R.adjusted, out = [];
    A.areas.forEach(function (g) {
      var items = g.list.map(function (n) { return ['adj|' + (g.capital ? 1 : 0) + '|' + g.sido + ' ' + n, g.sido.replace(/특별시|광역시/, '').replace('경기도', '경기') + ' ' + n]; });
      var name = '조정대상지역 · ' + g.sido.replace('특별시', '') + ' (' + (/^\d/.test(g.since) ? dot(g.since) + ' 지정' : g.since.replace(/^2025-10-16/, '2025. 10. 16.')) + ')';
      out.push({ group: name, items: items });
    });
    out.push({ group: '그 밖의 지역(조정대상지역 아님)', items: A.others.map(function (x) { return ['non|' + (x.capital ? 1 : 0) + '|' + x.name, x.name]; }) });
    return out;
  }
  function region(val) { var p = String(val || '').split('|'); return { adj: p[0] === 'adj', capital: p[1] === '1', name: p[2] || '' }; }

  /* 결과 그리기 */
  function result(box, r, tab, title) {
    box.textContent = '';
    if (!r || r.err) { box.appendChild(el('p', 'tx-err', r ? r.err : '입력값을 확인해 주세요.')); return; }
    var tot = el('div', 'tx-total');
    tot.appendChild(el('span', null, title));
    tot.appendChild(el('b', null, wonTxt(r.total)));
    var sub = eok(r.total); if (r.effRate) sub += (sub ? ' · ' : '') + '과세표준 대비 ' + (r.effRate * 100).toFixed(2) + '%';
    if (sub) tot.appendChild(el('em', null, sub));
    box.appendChild(tot);
    if (r.items && r.items.length > 1) {
      var it = el('div', 'tx-items');
      r.items.forEach(function (x) { var d = el('div'); d.appendChild(el('span', null, x[0])); d.appendChild(el('b', null, wonTxt(x[1]))); it.appendChild(d); });
      box.appendChild(it);
    }
    var t = el('table', 'tx-steps'), th = el('thead'), hr = el('tr');
    ['단계', '계산식', '금액·값', '근거'].forEach(function (h) { hr.appendChild(el('th', null, h)); }); th.appendChild(hr); t.appendChild(th);
    var tb = el('tbody');
    r.steps.forEach(function (s) {
      var tr = el('tr', s.k === '합계' ? 'sum' : null);
      tr.appendChild(el('td', 'k', s.k)); tr.appendChild(el('td', 'f', s.f));
      tr.appendChild(el('td', 'v', stepVal(s)));
      tr.appendChild(el('td', 'b', s.b));
      tb.appendChild(tr);
    });
    t.appendChild(tb); box.appendChild(t);
    if (r.notes && r.notes.length) { var ul = el('ul', 'tx-notes'); r.notes.forEach(function (x) { ul.appendChild(el('li', null, x)); }); box.appendChild(ul); }
  }
  function stepVal(s) {
    if (s.k === '보유기간') return '만 ' + s.v + '년';
    if (/세율|상한요율/.test(s.k) && s.v < 1) return (Math.round(s.v * 1e6) / 1e4) + '%';
    return wonTxt(s.v);
  }
  function plain(title, r, inputs) {
    var L = ['[' + title + '] 법령 기준일 ' + dot(R.meta.basis)];
    if (inputs) inputs.forEach(function (x) { L.push('· ' + x[0] + ': ' + x[1]); });
    L.push('');
    r.steps.forEach(function (s) { L.push(s.k + ': ' + stepVal(s) + ': ' + s.f + (s.b ? ' [' + s.b + ']' : '')); });
    (r.notes || []).forEach(function (x) { L.push('※ ' + x); });
    L.push(''); L.push(R.meta.notice);
    L.push('박종혁의 지역산업·공간정보 스마트 분석 · ' + location.origin + location.pathname + '#taxcalc/' + cur);
    return L.join('\n');
  }
  function csvSave(name, head, rows) {
    var q = function (x) { var s = String(x == null ? '' : x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var lines = [head.map(q).join(',')].concat(rows.map(function (r) { return r.map(q).join(','); }));
    var url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    var a = el('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }
  function flash(b, t) { var t0 = b.textContent; b.textContent = t; setTimeout(function () { b.textContent = t0; }, 2200); }

  /* 탭 하나: 입력 → 결과 → 단추 */
  function panel(root, tab, title, buildForm, run, inputsText) {
    var grid = el('div', 'tx-grid'), fc = el('div', 'tx-card'), oc = el('div', 'tx-card'), form = el('div', 'tx-form');
    var F = buildForm(form);
    fc.appendChild(form); grid.appendChild(fc);
    var out = el('div', 'tx-out'); oc.appendChild(out); grid.appendChild(oc);
    root.appendChild(grid);
    var mini = el('a', 'tx-mini'); mini.href = '#taxcalc/' + tab; fc.appendChild(mini);
    mini.addEventListener('click', function (e) { e.preventDefault(); oc.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    var last = null, timer = null;
    function go() { timer = null; try { last = run(F); } catch (e) { last = { err: '계산하지 못했습니다: ' + e.message }; } result(out, last, tab, title); mini.textContent = last && !last.err ? title.replace(/ 계산 결과.*$/, '') + ' 합계 ' + wonTxt(last.total) + ' · 계산 단계 보기' : '입력값을 확인해 주세요'; fit(); }
    form.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(go, 120); });
    form.addEventListener('change', function () { clearTimeout(timer); timer = setTimeout(go, 30); });
    if (window.GBQ) { // 다른 메뉴에서 고른 시도(조정대상지역이 아닌 시도 전체)를 소재지 처음 값으로, 입력 칸 끝에 「조회」
      var Q = window.GBQ, gf = Q.full(Q.reg.get());
      var rs = F.region && F.region.el;
      if (rs && rs.tagName === 'SELECT' && gf && /^non\|/.test(rs.value)) {
        var op = Array.prototype.filter.call(rs.options, function (o) { return /^non\|/.test(o.value) && o.value.split('|')[2] === gf; })[0];
        if (op && op.value !== rs.value) { rs.value = op.value; rs.dispatchEvent(new Event('change', { bubbles: true })); }
      }
      var tn = title.replace(/ 계산 결과$/, ''), tc = tn.charCodeAt(tn.length - 1), jo = tc >= 0xAC00 && tc <= 0xD7A3 && (tc - 0xAC00) % 28 ? '을' : '를';
      Q.bar(form, { key: 'tax-' + tab, apply: function () { clearTimeout(timer); go(); }, target: function () { return oc; }, describe: function () { return Array.prototype.map.call(form.querySelectorAll('input, select, textarea'), function (x) { return x.type === 'checkbox' ? (x.checked ? 1 : 0) : x.value; }).join('|'); }, msg: function () { return tn + jo + ' 입력한 조건으로 조회했습니다'; } });
    }
    go();
    var acts = el('div', 'tx-acts');
    var bc = el('button', 'btn ghost', '결과 복사'); bc.type = 'button';
    bc.addEventListener('click', function () { if (!last || last.err) return; var t = plain(title, last, inputsText(F)); try { navigator.clipboard.writeText(t).then(function () { flash(bc, '복사했습니다'); }, function () { flash(bc, '복사하지 못했습니다'); }); } catch (e) { flash(bc, '복사하지 못했습니다'); } });
    var bv = el('button', 'csv', 'CSV 내려받기'); bv.type = 'button';
    bv.addEventListener('click', function () { if (!last || last.err) return; csvSave(title + '_계산단계_' + R.meta.basis, ['단계', '계산식', '금액·값', '근거'], last.steps.map(function (s) { return [s.k, s.f, s.k === '보유기간' ? s.v : (/세율|상한요율/.test(s.k) && s.v < 1 ? s.v : Math.round(s.v)), s.b]; })); });
    acts.appendChild(bc); acts.appendChild(bv);
    oc.appendChild(acts);
    oc.appendChild(el('p', 'src', '근거: ' + lawsOf(tab) + ' · 법령 기준일 ' + dot(R.meta.basis) + '(국가법령정보센터 현행 법령 확인)'));
    return { form: F, get last() { return last; }, title: title, inputsText: function () { return inputsText(F); }, go: go };
  }
  function lawsOf(tab) {
    var seen = {}, out = [];
    R.params.forEach(function (p) { if (p.tab === tab && !seen[p.law]) { seen[p.law] = 1; out.push(R.laws[p.law].name); } });
    return out.join('·');
  }
  function fit() { if (window.gbFit) window.gbFit(); }

  /* ── 탭별 입력 ── */
  function buildAcq(root) {
    return panel(root, 'acq', '취득세 계산 결과', function (f) {
      var F = {};
      F.cause = field(f, { key: 'cause', label: '취득 원인', type: 'select', value: 'buy', opts: [['buy', '매매(유상취득)'], ['gift', '증여(무상취득)'], ['inherit', '상속'], ['original', '신축 등 원시취득']] });
      F.kind = field(f, { key: 'kind', label: '물건 종류', type: 'select', value: 'house', opts: [['house', '주택'], ['bldg', '주택 외 건물·토지(상가·오피스텔 등)'], ['farm', '농지(전·답·과수원·목장용지)']] });
      F.price = field(f, { key: 'price', label: '과세표준(취득가액)', type: 'money', value: '500,000,000', wide: true, help: '매매는 실제 거래가액, 증여는 시가인정액, 상속은 시가표준액(공시가격). 예: 5억, 3억 5천만' });
      F.region = field(f, { key: 'region', label: '주택 소재지', type: 'select', value: 'non|0|경상북도', opts: regionOpts(), wide: true, help: '조정대상지역 목록은 ' + dot(R.adjusted.checked) + ' 현재 국토교통부 지정 기준' });
      F.adj = check(f, { key: 'adj', label: '취득일 현재 조정대상지역', help: '소재지를 고르면 자동으로 표시됩니다. 과거 취득이면 그 당시 지정 여부로 바꾸십시오.' });
      sep(f, '주택 수·중과 판정');
      F.owner = field(f, { key: 'owner', label: '취득자', type: 'select', value: 'person', opts: [['person', '개인'], ['corp', '법인']] });
      F.houses = field(f, { key: 'houses', label: '취득 후 1세대 주택 수(이번 주택 포함)', type: 'select', value: '1', opts: [['1', '1주택'], ['2', '2주택'], ['3', '3주택'], ['4', '4주택 이상']] });
      F.std = field(f, { key: 'std', label: '시가표준액(공시가격)', type: 'money', value: '', wide: true, help: '중과 제외(수도권 1억원·수도권 밖 2억원 이하) 판정과 증여 중과(3억원 이상) 판정에 씁니다. 비우면 과세표준으로 봅니다.' });
      F.area = field(f, { key: 'area', label: '전용면적(㎡)', type: 'num', value: '84' });
      F.small = check(f, { key: 'small', label: '국민주택 규모 이하 주택', value: true, help: '「주택법」 제2조제6호 국민주택 규모 이하이면 농어촌특별세 비과세' });
      F.temp2 = check(f, { key: 'temp2', label: '일시적 2주택(종전 주택을 기간 안에 처분)', help: '처분 기간 3년(종전·신규 주택 모두 조정대상지역이면 2년)' });
      F.redevelop = check(f, { key: 'redevelop', label: '정비구역·사업시행구역 안 주택', help: '이 경우 시가표준액이 낮아도 중과 제외가 적용되지 않습니다.' });
      F.giftFrom1h = check(f, { key: 'giftFrom1h', label: '1세대 1주택자의 주택을 배우자·직계존비속이 증여받음' });
      F.inherit1h = check(f, { key: 'inherit1h', label: '상속으로 1가구 1주택이 됨(무주택 상속인)' });
      sep(f, '생애최초 주택 구입 감면');
      F.first = check(f, { key: 'first', label: '생애최초 주택 구입(본인·배우자 무주택, 본인 거주 목적)' });
      F.date = field(f, { key: 'date', label: '취득일', type: 'date', value: today() });
      F.htype = field(f, { key: 'htype', label: '주택 유형', type: 'select', value: 'apt', opts: [['apt', '아파트'], ['multi', '연립·다세대(아파트 외 공동주택)'], ['urban', '도시형 생활주택'], ['dagagu', '다가구주택(구분등기)'], ['detached', '단독주택 등']] });
      F.depop = check(f, { key: 'depop', label: '인구감소지역 소재 주택', wide: true, help: '인구감소지역 주택은 소형주택과 같은 300만원 한도(지방세특례제한법 제36조의3제1항제1호마목)' });
      F.young = check(f, { key: 'young', label: '취득자(본인)가 40세 미만', wide: true, help: '2027. 1. 1. 이후 취득분부터 300만원 한도(지방세특례제한법 제36조의3제1항제1호바목)' });
      F.region.el.addEventListener('change', function () { F.adj.el.checked = region(F.region.el.value).adj; });
      F.adj.el.checked = region(F.region.el.value).adj;
      var sync = function () {
        var c = F.cause.el.value, k = F.kind.el.value, h = k === 'house';
        [F.owner, F.houses, F.temp2, F.redevelop].forEach(function (x) { x.wrap.hidden = !(h && c === 'buy'); });
        F.giftFrom1h.wrap.hidden = !(h && c === 'gift'); F.inherit1h.wrap.hidden = !(h && c === 'inherit');
        [F.first, F.date, F.htype, F.depop, F.young].forEach(function (x) { x.wrap.hidden = !(h && c === 'buy'); });
        F.small.wrap.hidden = !h; F.area.wrap.hidden = !h; F.region.wrap.hidden = !h; F.adj.wrap.hidden = !h; F.std.wrap.hidden = !h;
        var sp = f.querySelectorAll('.tx-sep'); sp[0].hidden = !h; sp[1].hidden = !(h && c === 'buy');
      };
      f.addEventListener('change', sync); sync();
      return F;
    }, function (F) {
      var rg = region(F.region.el.value);
      return E.acq({ cause: F.cause.get(), kind: F.kind.get(), price: F.price.get(), std: F.std.get(), owner: F.owner.get(), houses: +F.houses.get(), adj: F.adj.get(), capital: rg.capital, redevelop: F.redevelop.get(), temp2: F.temp2.get(), small: F.small.get(), giftFrom1h: F.giftFrom1h.get(), inherit1h: F.inherit1h.get(), first: F.first.get(), date: F.date.get(), htype: F.htype.get(), area: F.area.get(), depop: F.depop.get(), young: F.young.get() });
    }, function (F) { return [['취득 원인', F.cause.el.selectedOptions[0].text], ['물건', F.kind.el.selectedOptions[0].text], ['과세표준', wonTxt(F.price.get())], ['소재지', F.region.el.selectedOptions[0].text + (F.adj.get() ? '(조정대상지역)' : '')]]; });
  }
  function buildTr(root) {
    return panel(root, 'tr', '양도소득세 계산 결과', function (f) {
      var F = {};
      F.asset = field(f, { key: 'asset', label: '양도 자산', type: 'select', value: 'house', wide: true, opts: [['house', '주택(부수 토지 포함)'], ['presale', '주택 분양권'], ['land', '토지(사업용)'], ['nonbiz', '비사업용 토지'], ['bldg', '주택 외 건물(상가 등)']] });
      F.sell = field(f, { key: 'sell', label: '양도가액', type: 'money', value: '1,500,000,000' });
      F.buy = field(f, { key: 'buy', label: '취득가액', type: 'money', value: '800,000,000' });
      F.cost = field(f, { key: 'cost', label: '필요경비', type: 'money', value: '20,000,000', wide: true, help: '취득세·중개보수·자본적 지출 등 증빙이 있는 비용' });
      F.acqDate = field(f, { key: 'acqDate', label: '취득일', type: 'date', value: '2018-03-15' });
      F.sellDate = field(f, { key: 'sellDate', label: '양도일', type: 'date', value: today() });
      sep(f, '주택 요건');
      F.one = check(f, { key: 'one', label: '1세대 1주택 비과세 대상(일시적 2주택 등 특례 포함)', value: true, help: '보유 2년 이상(취득 당시 조정대상지역이면 거주 2년 이상)을 함께 따집니다.' });
      F.res = field(f, { key: 'res', label: '거주기간(년)', type: 'num', value: '5' });
      F.houses = field(f, { key: 'houses', label: '양도일 현재 1세대 주택 수', type: 'select', value: '1', opts: [['1', '1주택'], ['2', '2주택'], ['3', '3주택 이상']] });
      F.acqAdj = check(f, { key: 'acqAdj', label: '취득 당시 조정대상지역 주택' });
      F.region = field(f, { key: 'region', label: '양도 주택 소재지', type: 'select', value: 'non|0|경상북도', opts: regionOpts(), wide: true, help: '다주택 중과는 양도일 현재 조정대상지역 여부로 정합니다. 목록은 ' + dot(R.adjusted.checked) + ' 현재 기준' });
      F.adj = check(f, { key: 'adj', label: '양도일 현재 조정대상지역' });
      F.heavyEx = check(f, { key: 'heavyEx', label: '중과 제외 주택(지방 기준시가 3억원 이하 등 시행령 각 호 해당)' });
      F.transit = check(f, { key: 'transit', label: '2026. 5. 9.까지 계약하고 계약금을 받은 경과규정 대상', help: '계약일부터 4개월(시행령 별표 지역 6개월) 안에 양도한 경우' });
      sep(f, '그 밖');
      F.unreg = check(f, { key: 'unreg', label: '미등기 양도' });
      F.dedUsed = check(f, { key: 'dedUsed', label: '같은 해 다른 양도에서 기본공제를 이미 받음' });
      F.region.el.addEventListener('change', function () { F.adj.el.checked = region(F.region.el.value).adj; });
      var sync = function () { var h = F.asset.el.value === 'house'; [F.one, F.res, F.houses, F.acqAdj, F.region, F.adj, F.heavyEx, F.transit].forEach(function (x) { x.wrap.hidden = !h; }); f.querySelectorAll('.tx-sep')[0].hidden = !h; };
      f.addEventListener('change', sync); sync();
      return F;
    }, function (F) {
      return E.tr({ asset: F.asset.get(), sell: F.sell.get(), buy: F.buy.get(), cost: F.cost.get(), acqDate: F.acqDate.get(), sellDate: F.sellDate.get(), one: F.one.get(), res: F.res.get(), houses: +F.houses.get(), acqAdj: F.acqAdj.get(), adj: F.adj.get(), heavyEx: F.heavyEx.get(), transit: F.transit.get(), unreg: F.unreg.get(), dedUsed: F.dedUsed.get() });
    }, function (F) { return [['자산', F.asset.el.selectedOptions[0].text], ['양도가액', wonTxt(F.sell.get())], ['취득가액', wonTxt(F.buy.get())], ['필요경비', wonTxt(F.cost.get() || 0)], ['취득일~양도일', F.acqDate.get() + ' ~ ' + F.sellDate.get()]]; });
  }
  function buildProp(root) {
    return panel(root, 'prop', '재산세 계산 결과(' + R.meta.taxYear + '년도)', function (f) {
      var F = {};
      F.kind = field(f, { key: 'kind', label: '과세 대상', type: 'select', value: 'house', wide: true, opts: [['house', '주택'], ['bldg', '건축물(상가·사무실 등)'], ['landSep', '토지: 별도합산(상가·공장 부속토지 등)'], ['landComp', '토지: 종합합산(나대지 등)'], ['landSplit', '토지: 분리과세(농지·임야 등)']] });
      F.value = field(f, { key: 'value', label: '공시가격(시가표준액)', type: 'money', value: '400,000,000', wide: true, help: '주택은 공동주택·개별주택 공시가격, 토지는 개별공시지가 × 면적' });
      F.one = check(f, { key: 'one', label: '1세대 1주택', value: true, help: R.meta.taxYear + '년도 공정시장가액비율 43~45%, 공시가격 9억원 이하면 특례세율' });
      F.prev = field(f, { key: 'prev', label: '직전 연도 공시가격(주택, 선택)', type: 'money', value: '', help: '넣으면 과세표준상한(직전 연도 + 5%)을 따집니다.' });
      F.bval = field(f, { key: 'bval', label: '건축물 시가표준액(소방분, 선택)', type: 'money', value: '', help: '주택은 건축물 부분 시가표준액. 건축물은 비우면 공시가격으로 봅니다.' });
      F.btype = field(f, { key: 'btype', label: '건축물 구분', type: 'select', value: 'general', opts: [['general', '일반 건축물 0.25%'], ['factory', '지정 지역 공장 0.5%'], ['luxury', '골프장·고급오락장 4%']] });
      F.stype = field(f, { key: 'stype', label: '분리과세 구분', type: 'select', value: 'farm', opts: [['farm', '전·답·과수원·목장용지·임야 0.07%'], ['other', '그 밖의 분리과세 토지 0.2%'], ['luxury', '골프장·고급오락장용 4%']] });
      F.prevTax = field(f, { key: 'prevTax', label: '직전 연도 재산세 상당액(선택)', type: 'money', value: '', help: '건축물·토지의 세부담 상한(150%) 확인용, 도시지역분 제외' });
      F.urban = check(f, { key: 'urban', label: '도시지역분 과세 지역(도시지역 안)', value: true });
      var sync = function () { var k = F.kind.el.value, h = k === 'house'; F.one.wrap.hidden = !h; F.prev.wrap.hidden = !h; F.btype.wrap.hidden = k !== 'bldg'; F.stype.wrap.hidden = k !== 'landSplit'; F.bval.wrap.hidden = !(h || k === 'bldg'); F.prevTax.wrap.hidden = h; };
      f.addEventListener('change', sync); sync();
      return F;
    }, function (F) {
      return E.prop({ kind: F.kind.get(), value: F.value.get(), one: F.one.get(), prev: F.prev.get(), bval: F.bval.get(), btype: F.btype.get(), stype: F.stype.get(), prevTax: F.prevTax.get(), urban: F.urban.get() });
    }, function (F) { return [['과세 대상', F.kind.el.selectedOptions[0].text], ['공시가격', wonTxt(F.value.get())], ['1세대 1주택', F.one.get() ? '예' : '아니오']]; });
  }
  function buildCre(root) {
    return panel(root, 'cre', '종합부동산세 계산 결과(' + R.meta.taxYear + '년도)', function (f) {
      var F = {};
      F.houses = field(f, { key: 'houses', label: '주택별 공시가격', type: 'area', value: '1,500,000,000', wide: true, help: '주택이 여러 채면 줄을 바꾸거나 쉼표 뒤에 띄어 써서 나누어 넣으십시오. 예: 8억, 6억 5천만' });
      F.owner = field(f, { key: 'owner', label: '납세의무자', type: 'select', value: 'person', opts: [['person', '개인'], ['corp', '법인(공익법인 등 제외)']] });
      F.count = field(f, { key: 'count', label: '세율 적용 주택 수', type: 'select', value: '0', opts: [['0', '입력한 주택 수대로'], ['3', '3주택 이상(지분·부속토지 포함)']] });
      F.one = check(f, { key: 'one', label: '1세대 1주택자', value: true, help: '공제 12억원, 연령·보유기간 세액공제(합계 80% 한도)' });
      F.age = field(f, { key: 'age', label: '나이(만, 과세기준일 현재)', type: 'num', value: '62' });
      F.hold = field(f, { key: 'hold', label: '보유기간(년, 과세기준일 현재)', type: 'num', value: '11' });
      F.propTax = field(f, { key: 'propTax', label: '주택분 재산세 고지액(선택)', type: 'money', value: '', help: '도시지역분 제외. 비우면 공시가격으로 다시 계산합니다.' });
      F.prevTotal = field(f, { key: 'prevTotal', label: '직전 연도 재산세+종부세 상당액(선택)', type: 'money', value: '', help: '세부담 상한(150%) 확인용' });
      var sync = function () { var o = F.one.el.checked && F.owner.el.value === 'person'; F.age.wrap.hidden = !o; F.hold.wrap.hidden = !o; F.one.wrap.hidden = F.owner.el.value === 'corp'; F.prevTotal.wrap.hidden = F.owner.el.value === 'corp'; };
      f.addEventListener('change', sync); sync();
      return F;
    }, function (F) {
      var t = String(F.houses.el.value || '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
      var list = t.split(/[\n,，;]+/).map(function (s) { return money(s); }).filter(function (x) { return isFinite(x) && x > 0; });
      return E.cre({ houses: list, owner: F.owner.get(), count: +F.count.get(), one: F.one.get(), age: F.age.get(), hold: F.hold.get(), propTax: F.propTax.get(), prevTotal: F.prevTotal.get() });
    }, function (F) { return [['주택 공시가격', String(F.houses.el.value).replace(/\s*\n\s*/g, ', ')], ['납세의무자', F.owner.el.selectedOptions[0].text], ['1세대 1주택자', F.one.get() ? '예(만 ' + F.age.get() + '세, 보유 ' + F.hold.get() + '년)' : '아니오']]; });
  }
  function buildBrk(root) {
    return panel(root, 'brk', '중개보수 상한 계산 결과', function (f) {
      var F = {};
      F.kind = field(f, { key: 'kind', label: '중개대상물', type: 'select', value: 'house', wide: true, opts: [['house', '주택(주택 면적이 2분의 1 이상인 건축물 포함)'], ['officetel', '오피스텔(전용 85㎡ 이하, 부엌·화장실·목욕시설)'], ['other', '그 밖(토지·상가·사무실·요건 밖 오피스텔)']] });
      F.deal = field(f, { key: 'deal', label: '거래 종류', type: 'select', value: 'sale', opts: [['sale', '매매'], ['swap', '교환'], ['lease', '임대차(전세·월세)']] });
      F.price = field(f, { key: 'price', label: '거래금액(임대차는 보증금)', type: 'money', value: '500,000,000' });
      F.monthly = field(f, { key: 'monthly', label: '월 차임(월세)', type: 'money', value: '', help: '임대차에서 월세가 있을 때만' });
      F.agreed = field(f, { key: 'agreed', label: '협의 요율(%, 선택)', type: 'num', value: '', help: '주택·오피스텔 외 물건: 0.9% 이내에서 정한 요율' });
      var sync = function () { F.monthly.wrap.hidden = F.deal.el.value !== 'lease'; F.agreed.wrap.hidden = F.kind.el.value !== 'other'; };
      f.addEventListener('change', sync); sync();
      return F;
    }, function (F) {
      return E.brk({ kind: F.kind.get(), deal: F.deal.get(), price: F.price.get(), monthly: F.monthly.get(), agreed: F.agreed.get() });
    }, function (F) { return [['중개대상물', F.kind.el.selectedOptions[0].text], ['거래', F.deal.el.selectedOptions[0].text], ['거래금액', wonTxt(F.price.get())]]; });
  }

  /* 법령 기준표(rules.json에서 그대로 만든다) */
  function valText(p) {
    var x = p.value, pc = function (r, d) { return (Math.round(r * 100 * Math.pow(10, d || 2)) / Math.pow(10, d || 2)) + '%'; };
    if (p.unit === 'rate') return pc(x, 3);
    if (p.unit === 'ratep') return '+' + pc(x) + 'p';
    if (p.unit === 'won') return fmt(x) + '원';
    if (p.unit === 'times') return pc(x, 0);
    if (p.unit === 'ratio') return '2분의 1';
    if (p.unit === 'flag') return '적용';
    if (p.unit === 'brackets') return x.map(function (t) { return (t.upTo == null ? fmt(t.over) + '원 초과' : fmt(t.upTo) + '원 이하') + ' ' + (t.base ? fmt(t.base) + '원 + ' : '') + pc(t.rate, 3); }).join(' / ');
    if (p.unit === 'fmvTiers') return x.map(function (t) { return (t.upTo == null ? '그 초과' : fmt(t.upTo) + '원 이하') + ' ' + pc(t.rate, 0); }).join(' / ');
    if (p.unit === 'brk') return x.map(function (t) { return (t.lt == null ? '그 이상' : fmt(t.lt) + '원 미만') + ' ' + pc(t.rate, 1) + (t.cap ? '(한도 ' + fmt(t.cap) + '원)' : ''); }).join(' / ');
    if (p.unit === 'tier') return fmt(x.low) + '원 이하 ' + pc(x.rLow, 0) + ' / ' + fmt(x.high) + '원 이하 ' + x.mid + ' / 초과 ' + pc(x.rHigh, 0);
    if (p.unit === 'house1') return '시가표준액 ' + fmt(x.maxValue) + '원 이하, ' + dot(x.until) + '까지 성립 납세의무: ' + x.brackets.map(function (t) { return (t.upTo == null ? fmt(t.over) + '원 초과' : fmt(t.upTo) + '원 이하') + ' ' + (t.base ? fmt(t.base) + '원 + ' : '') + pc(t.rate, 3); }).join(' / ');
    if (p.unit === 'first') return '기한 ' + dot(x.until) + ', 가액 ' + fmt(x.maxValue) + '원 이하, 한도 ' + fmt(x.other) + '원(소형주택·인구감소지역' + (x.youngAge ? '·' + x.youngAge + '세 미만(' + dot(x.youngFrom) + ' 이후 취득)' : '') + ' ' + fmt(x.small) + '원; 소형: 전용 ' + x.smallArea + '㎡ 이하·' + fmt(x.smallValue) + '원(수도권 ' + fmt(x.smallValueCapital) + '원) 이하)';
    if (p.unit === 'grace') return dot(x.from) + ' ~ ' + dot(x.to) + ' 양도, 보유 ' + x.minHold + '년 이상';
    if (p.unit === 'temp2') return x.years + '년(조정대상지역 → 조정대상지역 ' + x.adjAdjYears + '년)';
    if (p.unit === 'dedLong') return '연 ' + fmt(x.amount) + '원(거주 ' + x.minRes + '년 이상, 양도가액 ' + fmt(x.maxSell) + '원 이하, ' + dot(x.from) + ' 이후 양도)';
    if (p.unit === 'ease') return '2027년 양도 2주택 +' + pc(x.y2027.add2, 0) + 'p·3주택 이상 +' + pc(x.y2027.add3, 0) + 'p / 2028년 양도 +' + pc(x.y2028.add2, 0) + 'p·+' + pc(x.y2028.add3, 0) + 'p(시행령 개정 전, 계산 미적용)';
    if (p.unit === 'heavy') return '2주택 +' + pc(x.add2, 0) + 'p, 3주택 이상 +' + pc(x.add3, 0) + 'p';
    if (p.unit === 'short') return '주택 1년 미만 ' + pc(x.houseLt1, 0) + '·2년 미만 ' + pc(x.houseLt2, 0) + ' / 분양권 1년 미만 ' + pc(x.presaleLt1, 0) + '·그 이상 ' + pc(x.presale, 0) + ' / 그 밖 1년 미만 ' + pc(x.otherLt1, 0) + '·2년 미만 ' + pc(x.otherLt2, 0);
    if (p.unit === 'ltd1') return x.minYears + '년 ' + pc(x.start, 0) + ', 1년마다 +' + pc(x.step, 0) + 'p, 최대 ' + pc(x.max, 0);
    if (p.unit === 'ltd2') return '보유 연 ' + pc(x.holdStep, 0) + '(최대 ' + pc(x.holdMax, 0) + ') + 거주 2~3년 ' + pc(x.res2, 0) + '·3년 이상 연 ' + pc(x.resStep, 0) + '(최대 ' + pc(x.resMax, 0) + ')';
    if (p.unit === 'exempt') return '보유 ' + x.hold + '년(조정대상지역 취득분 거주 ' + x.resAdj + '년)';
    if (p.unit === 'fmv') return '토지·건축물 ' + pc(x.landBldg, 0) + ', 주택 ' + pc(x.house, 0);
    if (p.unit === 'bldg') return '일반 ' + pc(x.general) + ', 공장 ' + pc(x.factory) + ', 골프장·고급오락장 ' + pc(x.luxury, 0);
    if (p.unit === 'split') return '농지·임야 ' + pc(x.farm, 2) + ', 그 밖 ' + pc(x.other) + ', 골프장·고급오락장 ' + pc(x.luxury, 0);
    if (p.unit === 'deduct') return '1세대 1주택자 ' + fmt(x.one) + '원, 그 밖 ' + fmt(x.general) + '원, 법인 ' + fmt(x.corp) + '원';
    if (p.unit === 'steps') return x.map(function (s) { return s.min + '(세·년) 이상 ' + pc(s.rate, 0); }).join(' / ');
    if (p.unit === 'corp') return '2주택 이하 ' + pc(x.le2, 1) + ', 3주택 이상 ' + pc(x.ge3, 1);
    if (p.unit === 'formula') return '분자의 재산세 표준세율 ' + pc(x.topRate, 1);
    if (p.unit === 'otl') return '매매·교환 ' + pc(x.sale, 1) + ', 임대차 ' + pc(x.lease, 1);
    if (p.unit === 'conv') return '× ' + x.mult + '(합계 ' + fmt(x.low) + '원 미만이면 × ' + x.multLow + ')';
    if (p.unit === 'won2') return '수도권 ' + fmt(x.capital) + '원, 수도권 밖 ' + fmt(x.other) + '원';
    if (p.unit === 'edu') return pc(x.rate, 0) + '(주택 유상거래는 세율의 ' + pc(x.houseHalf, 0) + ')';
    return typeof x === 'object' ? JSON.stringify(x) : String(x);
  }
  function lawTable(root) {
    var c = el('div', 'tx-card tx-law');
    var top = el('div', 'tx-card-top'); top.appendChild(el('h4', null, '법령 기준표(' + dot(R.meta.basis) + ' 기준)'));
    var bv = el('button', 'csv', 'CSV 내려받기'); bv.type = 'button'; top.appendChild(bv); c.appendChild(top);
    c.appendChild(el('p', 'tx-disc', R.meta.scope + ' 계산기는 아래 표의 값만 씁니다.'));
    var lw = el('div', 'tx-laws');
    Object.keys(R.laws).forEach(function (k) { var L = R.laws[k], a = el('a'); a.href = lawUrl(L.url); a.target = '_blank'; a.rel = 'noopener'; a.appendChild(el('b', null, L.name)); a.appendChild(el('span', null, L.version + (L.effective ? ' · 시행 ' + dot(L.effective) : ''))); lw.appendChild(a); });
    c.appendChild(lw);
    var wrap = el('div', 'tx-scroll'), t = el('table', 'tx-lawt'), th = el('thead'), hr = el('tr'), cg = el('colgroup');
    [23, 28, 16, 9, 8, 16].forEach(function (w) { var c = el('col'); c.style.width = w + '%'; cg.appendChild(c); }); t.appendChild(cg);
    ['항목', '값', '근거 조문', '현행본 시행일', '확인일', '확인 방법'].forEach(function (h) { hr.appendChild(el('th', null, h)); }); th.appendChild(hr); t.appendChild(th);
    var tb = el('tbody'), G = { acq: '취득세', tr: '양도소득세', prop: '재산세', cre: '종합부동산세', brk: '중개보수' }, last = '';
    var rows = [];
    R.params.forEach(function (p) {
      if (p.tab !== last) { last = p.tab; var g = el('tr', 'grp'), gd = el('td', null, G[p.tab]); gd.colSpan = 6; g.appendChild(gd); tb.appendChild(g); }
      var L = R.laws[p.law], tr = el('tr');
      tr.appendChild(el('td', null, p.label));
      tr.appendChild(el('td', 'val', valText(p)));
      var td = el('td'), a = el('a', null, L.name + ' ' + p.article); a.href = lawUrl(L.url); a.target = '_blank'; a.rel = 'noopener'; td.appendChild(a); tr.appendChild(td);
      var te = el('td', null, (p.since ? dot(p.since) + ' 개정 시행 · ' : '') + (L.effective ? dot(L.effective) : '현행본')); te.setAttribute('data-h', '현행본 시행'); tr.appendChild(te);
      var tc = el('td', null, dot(p.checked)); tc.setAttribute('data-h', '확인일'); tr.appendChild(tc);
      var ok = el('td', 'ok', p.verified || ''); ok.setAttribute('data-h', '확인 방법'); if (p.xref) { ok.appendChild(document.createTextNode(' ')); var xa = el('a', null, '대조 자료'); xa.href = p.xref; xa.target = '_blank'; xa.rel = 'noopener'; ok.appendChild(xa); } tr.appendChild(ok);
      tb.appendChild(tr);
      rows.push([G[p.tab], p.label, valText(p), L.name + ' ' + p.article, L.version, L.effective || '', p.since || '', p.checked, p.verified || '', lawUrl(L.url)]);
    });
    // 조정대상지역
    var g2 = el('tr', 'grp'), gd2 = el('td', null, R.adjusted.label); gd2.colSpan = 6; g2.appendChild(gd2); tb.appendChild(g2);
    R.adjusted.areas.forEach(function (a) {
      var tr = el('tr'); tr.appendChild(el('td', null, a.sido + ' ' + a.list.length + '곳')); tr.appendChild(el('td', 'val', a.list.join(', ')));
      var td = el('td'), src = /^2026/.test(a.since) ? R.adjusted.sources[1] : R.adjusted.sources[0], an = el('a', null, '국토교통부 발표'); an.href = src.url; an.target = '_blank'; an.rel = 'noopener'; td.appendChild(an); tr.appendChild(td);
      tr.appendChild(el('td', null, /^\d{4}-\d{2}-\d{2}$/.test(a.since) ? dot(a.since) + ' 효력' : a.since.replace('2025-10-16', '2025. 10. 16.')));
      tr.appendChild(el('td', null, dot(R.adjusted.checked))); tr.appendChild(el('td', 'ok', '정책브리핑 보도자료'));
      tb.appendChild(tr);
      rows.push(['조정대상지역', a.sido, a.list.join(' '), '주택법 제63조의2', '', a.since, '', R.adjusted.checked, '정책브리핑 보도자료', src.url]);
    });
    t.appendChild(tb); wrap.appendChild(t); c.appendChild(wrap);
    if (R.pending && R.pending.length) {
      c.appendChild(el('h4', null, '반영하지 않은 개정 동향'));
      var ul = el('ul', 'tx-pend'); R.pending.forEach(function (x) { var li = el('li', null, x.t + ' '); if (x.url) { var a = el('a', null, '원문'); a.href = x.url; a.target = '_blank'; a.rel = 'noopener'; li.appendChild(a); } ul.appendChild(li); }); c.appendChild(ul);
    }
    c.appendChild(el('p', 'src', '출처: 국가법령정보센터(law.go.kr) 현행 법령·시행령·시행규칙·자치법규, 재정경제부·국토교통부 발표 · 확인일 ' + dot(R.meta.checked)));
    bv.addEventListener('click', function () { csvSave('부동산세금계산기_법령기준표_' + R.meta.basis, ['세목', '항목', '값', '근거 조문', '현행본', '현행본 시행일', '개정 시행일', '확인일', '확인 방법', '주소'], rows); });
    root.appendChild(c);
    return { lawRows: rows };
  }

  /* 화면 전체 */
  var P = {}, host = null, bodyBox = null;
  function build() {
    host = $('#taxcalc-root'); if (!host) return;
    style(); host.textContent = '';
    var nav = el('nav', 'tx-tabs'); nav.setAttribute('aria-label', '세목 고르기');
    TABS.forEach(function (t) { var a = el('a', null, t[1]); a.href = '#taxcalc/' + t[0]; a.setAttribute('data-tab', t[0]); nav.appendChild(a); });
    host.appendChild(nav);
    var lead = el('div', 'tx-lead'), lh = el('div');
    lh.appendChild(el('h3', 'tx-h')); lh.appendChild(el('p', 'tx-d')); lead.appendChild(lh);
    var bs = el('span', 'tx-basis'); bs.appendChild(document.createTextNode('법령 기준일 ')); bs.appendChild(el('b', null, dot(R.meta.basis))); lead.appendChild(bs);
    host.appendChild(lead);
    host.appendChild(el('p', 'tx-disc', R.meta.notice));
    bodyBox = el('div', 'tx-body'); host.appendChild(bodyBox);
    TABS.forEach(function (t) { var d = el('div', 'tx-pane'); d.setAttribute('data-pane', t[0]); d.hidden = true; bodyBox.appendChild(d); });
    var pane = function (k) { return bodyBox.querySelector('[data-pane="' + k + '"]'); };
    P.acq = buildAcq(pane('acq')); P.tr = buildTr(pane('tr')); P.prop = buildProp(pane('prop')); P.cre = buildCre(pane('cre')); P.brk = buildBrk(pane('brk'));
    P.law = lawTable(pane('law'));
    var tail = el('div', 'tx-tail'); host.appendChild(tail);
    if (window.GBX && GBX.reportButton) {
      var bar = GBX.reportButton(tail, '이 계산을 보고서로 저장(한글)', report);
      var p = bar && bar.querySelector('p'); if (p) p.textContent = '지금 보고 있는 계산의 입력값·단계별 계산식·근거 조문과 법령 기준을 한글 보고서(.hwpx) 한 파일로 저장합니다.';
    } else {
      var bp = el('button', 'btn primary', '인쇄용 요약 보기'); bp.type = 'button'; bp.addEventListener('click', function () { window.print(); }); tail.appendChild(bp);
      if (window.GBShare) tail.appendChild(GBShare.button());
    }
    built = true;
  }
  function report() {
    var tab = cur === 'law' ? 'acq' : cur, p = P[tab], r = p.last, name = TABS.filter(function (t) { return t[0] === tab; })[0][1];
    if (!r || r.err) throw new Error('먼저 계산할 값을 넣어 주세요.');
    var lines = [p.title.replace(/ 계산 결과.*$/, '') + ' 합계 ' + wonTxt(r.total) + (eok(r.total) ? '(' + eok(r.total) + ')' : '') + '으로 계산됨'];
    (r.items || []).forEach(function (x) { lines.push(x[0] + ' ' + wonTxt(x[1])); });
    var tables = [
      { h: '입력값', head: ['항목', '값'], widths: [2, 5], rows: p.inputsText() },
      { h: '단계별 계산', head: ['단계', '계산식', '금액·값', '근거'], widths: [2, 5, 2, 3], rows: r.steps.map(function (s) { return [s.k, s.f, stepVal(s), s.b]; }), src: '국가법령정보센터 현행 법령(' + dot(R.meta.basis) + ' 기준)' }
    ];
    var used = R.params.filter(function (x) { return x.tab === tab; });
    tables.push({ h: '적용 법령 기준', head: ['항목', '값', '근거 조문', '현행본'], widths: [4, 4, 3, 3], rows: used.map(function (x) { var L = R.laws[x.law]; return [x.label, valText(x), L.name + ' ' + x.article, L.version]; }) });
    return GBX.pageReport({ title: name + ' 모의계산', sub: '법령 기준일 ' + dot(R.meta.basis), root: bodyBox, lead: [{ h: '계산 결과', lines: lines.concat((r.notes || []).slice(0, 4)) }], tables: tables, notes: [R.meta.notice], file: name + '_모의계산_' + R.meta.basis });
  }
  function select(tab) {
    if (!TABS.some(function (t) { return t[0] === tab; })) tab = 'acq';
    cur = tab;
    host.querySelectorAll('.tx-tabs a').forEach(function (a) { if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    bodyBox.querySelectorAll('.tx-pane').forEach(function (d) { d.hidden = d.getAttribute('data-pane') !== tab; });
    var name = TABS.filter(function (t) { return t[0] === tab; })[0][1];
    host.querySelector('.tx-h').textContent = name; host.querySelector('.tx-d').textContent = DESC[tab];
    var st = $('#taxcalc-title'); if (st) st.textContent = name;
    var ac = host.querySelector('.tx-tabs a[aria-current]'); if (ac && ac.scrollIntoView) { var nv = ac.parentNode; nv.scrollLeft = ac.offsetLeft - (nv.clientWidth - ac.offsetWidth) / 2; }
    fit();
  }
  function load() {
    var get = function (u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); };
    // 법령 기준표는 매달 고칠 수 있어 하루 단위로 새로 받고, 연결이 끊기면 저장본을 쓴다
    if (!loading) loading = get('data/tax/rules.json?v=' + VER + '&d=' + today().replace(/-/g, '')).catch(function () { return get('data/tax/rules.json?v=' + VER); }).then(function (d) { R = d; E = GBTaxEngine.makeEngine(d); return d; }, function (e) { loading = null; throw e; });
    return loading;
  }
  window.GBTX = {
    show: function (param) {
      var root = $('#taxcalc-root'); if (!root) return;
      load().then(function () { if (!built) build(); select(String(param || '').split('/')[0] || 'acq'); }).catch(function () { root.textContent = ''; root.appendChild(el('p', 'note', '법령 기준표를 불러오지 못했습니다. 잠시 뒤 다시 열어 주십시오.')); });
    }
  };
  // site.js가 먼저 화면을 띄운 경우
  var h0 = ''; try { h0 = decodeURIComponent(location.hash.slice(1)); } catch (e) { h0 = ''; }
  if (h0 === 'taxcalc' || h0.indexOf('taxcalc/') === 0) window.GBTX.show(h0.split('/')[1] || '');
})();
