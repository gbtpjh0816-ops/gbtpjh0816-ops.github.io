/* 재테크 점검 계산기 3종 손계산 대조(assets/invest-calc.js).
   기대값은 아래 주석의 손계산(상환액은 40자리 십진 계산으로 따로 셈한 값)이고, 세금은 법령 기준표(data/tax/rules.json) 숫자로 따로 셈한 값이다.
   실행: node tools/check/invest_calc_test.js  → 틀리면 종료 코드 1 */
const C = require('../../assets/invest-calc.js');
const T = require('../../assets/taxcalc.js');
const R = require('../../data/tax/rules.json');
const E = T.makeEngine(R);
let n = 0, bad = 0;
function near(name, got, want, tol) {
  n++;
  const ok = want === null ? got === null || got === undefined : Math.abs(got - want) <= (tol == null ? 1e-6 : tol);
  if (!ok) { bad++; console.log('  ✗', name, '기대', want, '계산', got); }
}
function is(name, got, want) { n++; if (got !== want) { bad++; console.log('  ✗', name, '기대', want, '계산', got); } }

// ① 임대수익률(만 원)
let r = C.rent({ price: 30000, dep: 5000, rent: 100 });
near('1 총수익률 1200÷25000', r.gross, 4.8); near('2 순수익률(대출·비용 없음)', r.net, 4.8);
r = C.rent({ price: 30000, dep: 5000, rent: 100, vac: 10, fee: 10 });
near('3 공실 10%·관리비 10 → 순수입 960', r.netIncome, 960); near('4 순수익률 960÷25000', r.net, 3.84);
r = C.rent({ price: 30000, dep: 5000, rent: 100, loan: 10000, rate: 4 });
near('5 대출이자 10000×4%', r.interest, 400); near('6 순수익률 800÷15000', r.net, 800 / 15000 * 100, 1e-9);
r = C.rent({ price: 30000, dep: 5000, rent: 100, extra: 1500 });
near('7 부대비용 1500 → 실투자 26500', r.equity, 26500); near('8 순수익률 1200÷26500', r.net, 1200 / 26500 * 100, 1e-9);
r = C.rent({ price: 30000, dep: 30000, rent: 50 });
near('9 보증금 = 매입가 → 총수익률 없음', r.gross, null);
r = C.rent({ price: 30000, dep: 20000, rent: 50, loan: 12000 });
near('10 실투자 마이너스 → 순수익률 없음', r.net, null); is('11 안내 문구', !!r.warn, true);
is('12 매입가 없으면 오류', !!C.rent({ price: 0 }).err, true);
near('13 공실 100% → 연 수입 0', C.rent({ price: 30000, dep: 0, rent: 100, vac: 100 }).income, 0);

// ② 대출 상환(만 원 입력, 월 상환액은 원으로 비교)
let L = C.loan({ amount: 10000, rate: 4, years: 30, how: 'eq' });
near('14 1억·4%·30년 원리금균등 월 477,415원(십진 정밀 계산 477,415.2955)', L.base.first * 10000, 477415.2954654595, 1e-6);
near('15 총이자 71,869,506원', L.base.interest * 10000, 71869506.36756542, 1e-4);
near('16 금리 0% → 1억÷360', C.loan({ amount: 10000, rate: 0, years: 30 }).base.first * 10000, 1e8 / 360, 1e-6);
L = C.loan({ amount: 12000, rate: 5, years: 10, how: 'pr' });
near('17 원금균등 첫 달 = 100 + 50', L.base.first, 150, 1e-9); near('18 원금균등 마지막 달 = 100 + 100×5%/12', L.base.last, 100 + 100 * 0.05 / 12, 1e-9);
near('19 원금균등 총이자 = 50×121÷2', L.base.interest, 3025, 1e-9); near('20 원금균등 첫해 = 1200 + 137400×5%/12', L.base.y1, 1772.5, 1e-9);
L = C.loan({ amount: 5000, rate: 6, years: 2, how: 'bullet' });
near('21 만기일시 월 이자 25', L.base.first, 25, 1e-9); near('22 만기일시 마지막 달 5025', L.base.last, 5025, 1e-9); near('23 만기일시 총이자 600', L.base.interest, 600, 1e-9);
L = C.loan({ amount: 10000, rate: 4, years: 30 });
near('24 +1%p(5%) 월 536,821.62원', L.sc[2].first * 10000, 536821.623012139, 1e-6); near('25 −1%p(3%) 월 421,604.03원', L.sc[0].first * 10000, 421604.0337294504, 1e-6);
L = C.loan({ amount: 20000, rate: 4, years: 30, income: 6000, price: 50000, ltvCap: 40, dsrCap: 40 });
near('26 DSR = 첫해 원리금 11,457,967.09원 ÷ 6천만', L.dsr, 11457967.091171028 / 6e7 * 100, 1e-9); near('27 LTV 2억÷5억', L.ltv, 40, 1e-9);
is('28 LTV 한도 40% 안', L.ltvOk, true); is('29 LTV 한도 39%면 초과', C.loan({ amount: 20000, rate: 4, years: 30, price: 50000, ltvCap: 39 }).ltvOk, false);
is('30 기간 0이면 오류', !!C.loan({ amount: 100, rate: 4, years: 0 }).err, true);

// ③ 보유 시뮬레이션(세금 손계산: 법령 기준표 숫자)
// 3억 1주택(비조정·비수도권·84㎡) 2년, 가격 변화 0%, 공시가격 69% = 2억 700만 원
//  취득세 3억×1% = 300만 · 지방교육세 1%×50%×20% = 0.1% → 30만 · 농어촌특별세 85㎡ 이하 0 → 330만 원
//  재산세(1주택 특례): 과세표준 2.07억×43% = 89,010,000 → 30,000 + 29,010,000×0.1% = 59,010 · 도시지역분 89,010,000×0.14% = 124,614 · 지방교육세 59,010×20% = 11,802 → 195,426원/년
//  종부세: 공시 2.07억 < 1주택 공제 12억 → 0 · 중개보수 3억×0.4% = 120만 원(살 때·팔 때) · 양도차익 0 → 양도세 0
let H = C.hold({ price: 30000, years: 2, grow: 0, ratio: 69, area: 84, houses: 1, dep: 0, rent: 0, loan: 0, rate: 4, date: '2026-12-07' }, E);
near('31 취득세 합계 330만 원', H.acq, 3300000); near('32 재산세 해마다 195,426원', H.rows[0].prop, 195426); near('33 재산세 2년 합계', H.prop, 390852);
near('34 종부세 0', H.cre, 0); near('35 중개보수(살 때+팔 때) 240만 원', H.fees, 2400000); near('36 양도세 0', H.tr, 0);
near('37 순수익 = −(330만 + 390,852 + 240만)', H.net, -(3300000 + 390852 + 2400000)); near('38 공시가격 2.07억', H.rows[0].pub, 207000000);
H = C.hold({ price: 30000, years: 3, grow: 0, ratio: 69, area: 84, houses: 1, dep: 5000, rent: 50, fee: 0, vac: 0, loan: 10000, rate: 4, date: '2026-12-07' }, E);
near('39 임대 순수입 3년 = 50×12×3 만 원', H.rent, 18000000); near('40 대출이자 3년 = 1억×4%×3', H.interest, 12000000);
near('41 실투자 = 3억 + 330만 + 120만 − 5천만 − 1억', H.equity, 300000000 + 3300000 + 1200000 - 50000000 - 100000000);
is('42 보유 기간 0년은 오류', !!C.hold({ price: 30000, years: 0, ratio: 69 }, E).err, true);
near('43 팔 날 = 2026-12-07 + 3년', +C.addY('2026-12-07', 3).replace(/-/g, ''), 20291207);

console.log('재테크 계산기 손계산 대조: ' + n + '건 · 틀림 ' + bad);
process.exit(bad ? 1 : 0);
