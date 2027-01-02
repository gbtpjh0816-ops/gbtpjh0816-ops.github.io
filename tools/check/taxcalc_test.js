/* 부동산 세금 계산기 시험: node tools/check/taxcalc_test.js
   기대값은 계산기 코드와 따로, 법령 조문의 세율·구간을 손으로 적용해 구한 값이다(각 줄 주석에 산식).
   법령 근거: 지방세법 제11조·제13조의2·제15조·제110조~제112조·제122조·제146조·제151조, 지방세법 시행령 제28조의2·제28조의6·제109조·제109조의2,
   지방세특례제한법 제36조의3(2027. 1. 1. 시행본), 농어촌특별세법 제4조·제5조, 소득세법 제55조·제95조·제103조·제104조, 같은 법 시행령 제154조·제156조·제159조의4·제160조·제167조의3·제167조의10,
   종합부동산세법 제8조~제10조, 같은 법 시행령 제2조의4·제4조의3, 공인중개사법 시행규칙 제20조·별표 1·별표 2.
   공식 대조: 여수시 「2026 알아두면 유익한 지방세 안내」(주택 6~9억원 세율 예시 7억원 1.6667%, 8억원 2.3333%),
   재정경제부 「2026 세법개정안」 설명(고가주택 10억원 취득·30억원 양도·10년 보유 거주 → 장기보유특별공제 약 9.6억원 = 과세 양도차익 12억원 × 80%). */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const R = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/tax/rules.json'), 'utf8'));
const { makeEngine } = require(path.join(ROOT, 'assets/taxcalc.js'));
const E = makeEngine(R);

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (got === want) { pass++; return; }
  fail++; console.log('틀림:', name, '계산', got, '기대', want);
}
function total(name, r, want, parts) {
  if (r.err) { fail++; console.log('오류:', name, r.err); return; }
  eq(name + ' 합계', r.total, want);
  if (parts) parts.forEach((p, i) => eq(name + ' ' + r.items[i][0], r.items[i][1], p));
}

/* ── 0. 법령 기준표 자체 점검: 누진 구간의 '기본 금액'이 앞 구간을 쌓은 값과 같은지 ── */
R.params.filter(p => p.unit === 'brackets' || p.unit === 'house1').forEach(p => {
  const t = p.unit === 'house1' ? p.value.brackets : p.value;
  for (let i = 1; i < t.length; i++) {
    const want = Math.round(t[i - 1].base + (t[i - 1].upTo - t[i - 1].over) * t[i - 1].rate);
    eq('구간 누적 ' + p.id + ' #' + i, t[i].base, want);
    eq('구간 경계 ' + p.id + ' #' + i, t[i].over, t[i - 1].upTo);
  }
});
R.params.forEach(p => ['value', 'law', 'article', 'checked'].forEach(k => { if (p[k] == null || p[k] === '') { fail++; console.log('기준표 누락:', p.id, k); } }));
R.params.forEach(p => { if (!R.laws[p.law]) { fail++; console.log('법령 없음:', p.id, p.law); } else if (!/^https:\/\/www\.law\.go\.kr\//.test(R.laws[p.law].url)) { fail++; console.log('주소 확인:', p.id); } });
// 비사업용 토지 누진표(소득세법 제104조제1항제8호) = 기본세율 + 10%p: 10억원 초과 구간 4억8,406만원과 같아야 함
eq('비사업용 토지 10억 기본금액', Math.round(R.params.find(p => p.id === 'tr.basic').value[7].base + 1e9 * 0.10), 484060000);

/* ── 1. 취득세 ── */
const A = o => E.acq(Object.assign({ cause: 'buy', kind: 'house', owner: 'person', houses: 1, adj: false, capital: false, small: true }, o));
total('A1 주택 5억 1주택 85㎡ 이하', A({ price: 5e8 }), 5500000, [5000000, 500000, 0]);            // 5억×1%=500만, 교육 5억×1%×50%×20%=50만
total('A2 주택 5억 85㎡ 초과', A({ price: 5e8, small: false }), 6500000, [5000000, 500000, 1000000]); // 농특 5억×2%×10%=100만
total('A3 주택 7억 산식', A({ price: 7e8 }), 12833590, [11666900, 1166690, 0]);                    // 7×2/3−3=1.6667% → 7억×1.6667%
total('A4 주택 9억', A({ price: 9e8, small: false }), 31500000, [27000000, 2700000, 1800000]);      // 3.0000%
total('A5 주택 12억', A({ price: 12e8, small: false }), 42000000, [36000000, 3600000, 2400000]);    // 3%
total('A6 주택 6억 경계', A({ price: 6e8 }), 6600000, [6000000, 600000, 0]);                       // 6억 이하 1%
total('A7 주택 8억 산식', A({ price: 8e8 }), 20533040, [18666400, 1866640, 0]);                    // 8×2/3−3=2.3333%
total('A8 조정 2주택 85㎡ 초과', A({ price: 5e8, houses: 2, adj: true, small: false }), 45000000, [40000000, 2000000, 3000000]); // 8%, 교육 (4−2)%×20%=0.4%, 농특 (2+4)%×10%=0.6%
total('A9 조정 2주택 85㎡ 이하', A({ price: 5e8, houses: 2, adj: true }), 42000000, [40000000, 2000000, 0]);
total('A10 조정 3주택', A({ price: 5e8, houses: 3, adj: true, small: false }), 67000000, [60000000, 2000000, 5000000]); // 12%, 농특 (2+8)%×10%=1.0%
total('A11 비조정 2주택', A({ price: 5e8, houses: 2 }), 5500000, [5000000, 500000, 0]);
total('A12 비조정 3주택', A({ price: 5e8, houses: 3, small: false }), 45000000, [40000000, 2000000, 3000000]);
total('A13 비조정 4주택', A({ price: 5e8, houses: 4 }), 62000000, [60000000, 2000000, 0]);
total('A14 법인 3억', A({ price: 3e8, owner: 'corp' }), 37200000, [36000000, 1200000, 0]);         // 12% + 0.4%
total('A15 조정 일시적 2주택', A({ price: 5e8, houses: 2, adj: true, temp2: true }), 5500000, [5000000, 500000, 0]);
total('A16 조정 2주택 시가표준 9천만(수도권 1억 이하)', A({ price: 1.2e8, std: 9e7, houses: 2, adj: true, capital: true }), 1320000, [1200000, 120000, 0]);
total('A17 비조정 3주택 시가표준 1.8억(수도권 밖 2억 이하)', A({ price: 2e8, std: 1.8e8, houses: 3 }), 2200000, [2000000, 200000, 0]);
total('A18 위와 같고 정비구역', A({ price: 2e8, std: 1.8e8, houses: 3, redevelop: true }), 16800000, [16000000, 800000, 0]);
total('A19 조정 증여 시가표준 4억', A({ cause: 'gift', price: 5e8, std: 4e8, adj: true, small: false }), 67000000, [60000000, 2000000, 5000000]);
total('A20 조정 증여 1세대1주택자→배우자', A({ cause: 'gift', price: 5e8, std: 4e8, adj: true, small: false, giftFrom1h: true }), 20000000, [17500000, 1500000, 1000000]); // 3.5%, 교육 1.5%×20%
total('A21 비조정 증여 3억', A({ cause: 'gift', price: 3e8 }), 11400000, [10500000, 900000, 0]);
total('A22 상속 주택 3억', A({ cause: 'inherit', price: 3e8, small: false }), 9480000, [8400000, 480000, 600000]); // 2.8%, 교육 0.8%×20%
total('A23 무주택 상속 1가구1주택', A({ cause: 'inherit', price: 3e8, small: false, inherit1h: true }), 2880000, [2400000, 480000, 0]); // 0.8% + 0.16% = 0.96%
total('A24 상속 농지 1억', A({ cause: 'inherit', kind: 'farm', price: 1e8 }), 2560000, [2300000, 60000, 200000]);
total('A25 상가 매매 10억', A({ kind: 'bldg', price: 10e8 }), 46000000, [40000000, 4000000, 2000000]); // 4% + 0.4% + 0.2%
total('A26 농지 매매 1억', A({ kind: 'farm', price: 1e8 }), 3400000, [3000000, 200000, 200000]);
total('A27 주택 신축 4억', A({ cause: 'original', price: 4e8, small: false }), 12640000, [11200000, 640000, 800000]);
total('A28 건물 증여 2억', A({ cause: 'gift', kind: 'bldg', price: 2e8 }), 8000000, [7000000, 600000, 400000]);
total('A29 생애최초 아파트 3억', A({ price: 3e8, first: true, htype: 'apt', area: 84, date: '2026-11-30' }), 1300000, [1000000, 300000, 0]); // 300만 − 200만
total('A30 생애최초 연립 59㎡ 2억', A({ price: 2e8, first: true, htype: 'multi', area: 59, date: '2026-11-30' }), 200000, [0, 200000, 0]); // 300만 한도 → 면제
total('A31 생애최초 아파트 5억 85㎡ 초과', A({ price: 5e8, small: false, first: true, htype: 'apt', area: 100, date: '2026-11-30' }), 4900000, [3000000, 500000, 1400000]); // 감면분 농특 200만×20%
total('A32 생애최초 인구감소지역 4억', A({ price: 4e8, first: true, htype: 'apt', area: 84, depop: true, date: '2026-11-30' }), 1400000, [1000000, 400000, 0]);
total('A33 생애최초 13억(대상 아님)', A({ price: 13e8, first: true, htype: 'apt', area: 84, date: '2026-11-30' }), 42900000, [39000000, 3900000, 0]);
total('A34 생애최초 기한 뒤 취득', A({ price: 3e8, first: true, htype: 'apt', area: 84, date: '2029-01-01' }), 3300000, [3000000, 300000, 0]);
// 지방세특례제한법 제36조의3제1항제1호바목(2027. 1. 1. 이후 취득): 40세 미만 취득자 300만원 한도
total('A35 생애최초 40세 미만 아파트 3억(2027년 취득)', A({ price: 3e8, first: true, htype: 'apt', area: 84, young: true, date: '2027-03-01' }), 300000, [0, 300000, 0]); // 산출 300만 ≤ 300만 → 면제, 교육 3억×1%×50%×20%=30만
total('A36 생애최초 40세 미만 아파트 3억(2026년 취득)', A({ price: 3e8, first: true, htype: 'apt', area: 84, young: true, date: '2026-11-30' }), 1300000, [1000000, 300000, 0]); // 시행 전 → 200만 한도

/* ── 2. 양도소득세 ── */
const T = o => E.tr(Object.assign({ asset: 'house', cost: 0, one: false, res: 0, houses: 1, acqAdj: false, adj: false }, o));
total('T1 1세대1주택 9억 비과세', T({ sell: 9e8, buy: 5e8, acqDate: '2018-03-15', sellDate: '2026-11-30', one: true, res: 5 }), 0);
total('T2 고가주택 15억 10년 보유·거주', T({ sell: 15e8, buy: 5e8, acqDate: '2016-01-10', sellDate: '2026-06-30', one: true, res: 10 }), 4801500, [4365000, 436500]); // 10억×3/15=2억, 장특 80%, 과표 3,750만
total('T3 고가주택 거주 1년(표1)', T({ sell: 15e8, buy: 5e8, acqDate: '2016-01-10', sellDate: '2026-06-30', one: true, res: 1 }), 43901000, [39910000, 3991000]); // 표1 20%, 과표 1억5,750만
total('T4 비조정 2주택 6년', T({ sell: 6e8, buy: 4e8, cost: 1e7, acqDate: '2020-05-01', sellDate: '2026-11-30', houses: 2 }), 46910600, [42646000, 4264600]); // 차익 1.9억, 장특 12%
total('T5 조정 2주택 중과', T({ sell: 6e8, buy: 4e8, cost: 1e7, acqDate: '2020-05-01', sellDate: '2026-11-30', houses: 2, adj: true }), 97691000, [88810000, 8881000]); // 과표 1억8,750만 기본 5,131만 + 20%
total('T6 조정 3주택 중과', T({ sell: 6e8, buy: 4e8, cost: 1e7, acqDate: '2020-05-01', sellDate: '2026-11-30', houses: 3, adj: true }), 118316000, [107560000, 10756000]);
total('T7 조정 2주택 유예기간 양도', T({ sell: 6e8, buy: 4e8, cost: 1e7, acqDate: '2020-05-01', sellDate: '2025-12-01', houses: 2, adj: true }), 48499000, [44090000, 4409000]); // 5년 10%
total('T8 조정 2주택 경과규정', T({ sell: 6e8, buy: 4e8, cost: 1e7, acqDate: '2020-05-01', sellDate: '2026-06-15', houses: 2, adj: true, transit: true }), 46910600);
total('T9 조정 2주택 중과 제외 주택', T({ sell: 6e8, buy: 4e8, cost: 1e7, acqDate: '2020-05-01', sellDate: '2026-11-30', houses: 2, adj: true, heavyEx: true }), 46910600);
total('T10 주택 1년 미만', T({ sell: 5e8, buy: 4e8, acqDate: '2026-03-01', sellDate: '2026-11-30' }), 75075000, [68250000, 6825000]); // 9,750만×70%
total('T11 주택 1년 이상 2년 미만', T({ sell: 5e8, buy: 4e8, acqDate: '2025-03-01', sellDate: '2026-11-30' }), 64350000, [58500000, 5850000]);
total('T12 조정 2주택 중과·1년 보유(큰 세액)', T({ sell: 5e8, buy: 4e8, acqDate: '2025-03-01', sellDate: '2026-11-30', houses: 2, adj: true }), 64350000, [58500000, 5850000]); // 중과 3,818.5만 < 60% 5,850만
total('T13 조정 3주택 중과 고액', T({ sell: 20e8, buy: 10e8, acqDate: '2023-01-01', sellDate: '2026-11-30', houses: 3, adj: true }), 750486000, [682260000, 68226000]);
total('T14 분양권 1년 미만', T({ asset: 'presale', sell: 3.5e8, buy: 3e8, acqDate: '2026-01-10', sellDate: '2026-11-30' }), 36575000, [33250000, 3325000]);
total('T15 분양권 1년 이상', T({ asset: 'presale', sell: 3.5e8, buy: 3e8, acqDate: '2024-01-10', sellDate: '2026-11-30' }), 31350000, [28500000, 2850000]);
total('T16 토지 1년 미만', T({ asset: 'land', sell: 3e8, buy: 2e8, acqDate: '2026-01-10', sellDate: '2026-11-30' }), 53625000, [48750000, 4875000]);
total('T17 토지 1년 이상 2년 미만', T({ asset: 'land', sell: 3e8, buy: 2e8, acqDate: '2025-01-10', sellDate: '2026-11-30' }), 42900000, [39000000, 3900000]);
total('T18 토지 10년', T({ asset: 'land', sell: 3e8, buy: 2e8, acqDate: '2016-01-10', sellDate: '2026-11-30' }), 14124000, [12840000, 1284000]); // 장특 20%, 과표 7,750만
total('T19 비사업용 토지 10년', T({ asset: 'nonbiz', sell: 3e8, buy: 2e8, acqDate: '2016-01-10', sellDate: '2026-11-30' }), 22649000, [20590000, 2059000]); // 기본 + 10%p
total('T20 비사업용 토지 1년(큰 세액)', T({ asset: 'nonbiz', sell: 3e8, buy: 2e8, acqDate: '2025-01-10', sellDate: '2026-11-30' }), 42900000, [39000000, 3900000]);
total('T21 미등기 토지', T({ asset: 'land', sell: 3e8, buy: 2e8, acqDate: '2016-01-10', sellDate: '2026-11-30', unreg: true }), 77000000, [70000000, 7000000]); // 1억×70%, 공제 없음
total('T22 상가 18년', T({ asset: 'bldg', sell: 5e8, buy: 3e8, acqDate: '2008-05-01', sellDate: '2026-11-30' }), 35953500, [32685000, 3268500]); // 장특 30%
total('T23 조정 취득·거주 1년(비과세 아님)', T({ sell: 9e8, buy: 5e8, acqDate: '2018-03-15', sellDate: '2026-11-30', one: true, res: 1, acqAdj: true }), 118206000, [107460000, 10746000]); // 표1 16%
total('T24 고가 13억 거주 2년(표2 8%)', T({ sell: 13e8, buy: 7e8, acqDate: '2021-01-05', sellDate: '2026-11-30', one: true, res: 2 }), 3684576, [3349615, 334961]);
total('T25 양도차손', T({ sell: 3e8, buy: 4e8, acqDate: '2020-01-01', sellDate: '2026-11-30' }), 0);
total('T26 보유 만 1년 되는 날 양도', T({ sell: 5e8, buy: 4e8, acqDate: '2024-11-30', sellDate: '2025-11-30' }), 64350000);
total('T27 보유 1년 하루 전 양도', T({ sell: 5e8, buy: 4e8, acqDate: '2024-12-01', sellDate: '2025-11-30' }), 75075000);
// 소득세법 제103조제1항 단서(2027. 1. 1. 이후 양도): 장기거주주택(거주 10년 이상, 양도가액 30억원 이하) 기본공제 연 2,500만원
// 과세 양도차익 10억×(20억−12억)/20억=4억, 표2 보유 40%+거주 40%=80% → 3.2억, 양도소득금액 8천만
total('T28 장기거주주택 20억 2027년 양도', T({ sell: 20e8, buy: 10e8, acqDate: '2015-03-01', sellDate: '2027-03-02', one: true, res: 12 }), 8184000, [7440000, 744000]); // 과표 5,500만: 624만+500만×24%=744만
total('T29 같은 주택 2026년 양도(종전 250만원)', T({ sell: 20e8, buy: 10e8, acqDate: '2015-03-01', sellDate: '2026-12-31', one: true, res: 11 }), 14124000, [12840000, 1284000]); // 과표 7,750만: 624만+2,750만×24%=1,284만
total('T30 장기거주주택, 다른 양도에서 250만원 공제받음', T({ sell: 20e8, buy: 10e8, acqDate: '2015-03-01', sellDate: '2027-03-02', one: true, res: 12, dedUsed: true }), 8844000, [8040000, 804000]); // 공제 2,250만 → 과표 5,750만: 624만+750만×24%=804만
// 양도가액 31억(30억 초과) → 장기거주주택 공제 없음: 과세 양도차익 21억×19/31=1,287,096,774, ×80%=1,029,677,419, 소득금액 257,419,355 − 250만 = 254,919,355
total('T31 양도가액 31억(장기거주 공제 대상 아님)', T({ sell: 31e8, buy: 10e8, acqDate: '2015-03-01', sellDate: '2027-03-02', one: true, res: 12 }), 84622289, [76929354, 7692935]); // 3,706만+104,919,355×38%=76,929,354.9
// 재정경제부 설명 예시와 같은 구조: 10억 취득, 30억 양도, 10년 보유·거주 → 과세 양도차익 12억, 장특 80% 9.6억
(function () { const r = T({ sell: 30e8, buy: 10e8, acqDate: '2016-01-04', sellDate: '2026-01-05', one: true, res: 10 }); const s = r.steps.find(x => x.k === '장기보유특별공제'); eq('T28 고가주택 장특 9.6억(재정경제부 예시)', -s.v, 960000000); })();

/* ── 3. 재산세 ── */
const PR = o => E.prop(Object.assign({ kind: 'house', one: false, urban: true }, o));
total('P1 1주택 4억', PR({ value: 4e8, one: true }), 452800, [172000, 246400, 34400, 0]);   // 44% → 1.76억, 특례 12만 + 2,600만×0.2%
total('P2 1주택 3억', PR({ value: 3e8, one: true }), 299400, [99000, 180600, 19800, 0]);    // 43% → 1.29억, 3만 + 6,900만×0.1%
total('P3 1주택 10억(특례세율 밖)', PR({ value: 10e8, one: true }), 2034000, [1170000, 630000, 234000, 0]); // 45% → 4.5억, 57만 + 1.5억×0.4%
total('P4 다주택 4억', PR({ value: 4e8 }), 840000, [420000, 336000, 84000, 0]);             // 60% → 2.4억, 19.5만 + 9천만×0.25%
total('P5 1주택 6억', PR({ value: 6e8, one: true }), 787200, [348000, 369600, 69600, 0]);
total('P6 1주택 9억', PR({ value: 9e8, one: true }), 1512000, [787500, 567000, 157500, 0]);  // 45% → 4.05억, 42만 + 1.05억×0.35%
total('P7 과세표준상한', PR({ value: 5e8, prev: 4e8 }), 906000, [457500, 357000, 91500, 0]); // 상한 4억×60% + 3억×5% = 2.55억
total('P8 상가 건축물 2억', PR({ kind: 'bldg', value: 2e8 }), 756300, [350000, 196000, 70000, 140300]); // 1.4억×0.25%, 소방분 4만9,100 + 7,600만×0.12%
total('P9 별도합산 토지 5억', PR({ kind: 'landSep', value: 5e8 }), 1510000, [850000, 490000, 170000, 0]);
total('P10 종합합산 토지 1억', PR({ kind: 'landComp', value: 1e8 }), 290000, [160000, 98000, 32000, 0]);
total('P11 분리과세 농지 1억', PR({ kind: 'landSplit', stype: 'farm', value: 1e8, urban: false }), 58800, [49000, 0, 9800, 0]);
total('P12 1주택 4억 + 건축물분 1억', PR({ value: 4e8, one: true, bval: 1e8 }), 481900, [172000, 246400, 34400, 29100]); // 소방분 1억×44%=4,400만
total('P13 상가 세부담 상한', PR({ kind: 'bldg', value: 2e8, prevTax: 2e5 }), 696300, [300000, 196000, 60000, 140300]);

/* ── 4. 종합부동산세 ── */
const C = o => E.cre(Object.assign({ owner: 'person', one: false, count: 0 }, o));
total('C1 1주택 15억 62세 11년', C({ houses: [15e8], one: true, age: 62, hold: 11 }), 276480, [230400, 46080]); // 과표 1.8억, 90만 − 32.4만, 세액공제 60%
total('C2 2주택 8억+7억', C({ houses: [8e8, 7e8] }), 1267200, [1056000, 211200]);                       // 과표 3.6억 → 192만 − 86.4만
total('C3 3주택 10억×3', C({ houses: [10e8, 10e8, 10e8] }), 9331200, [7776000, 1555200]);              // 과표 12.6억 → 1,080만 − 302.4만
total('C4 법인 2주택 5억×2', C({ owner: 'corp', houses: [5e8, 5e8] }), 18072000, [15060000, 3012000]); // 6억×2.7%, 공제 재산세 = 부과액 114만
total('C5 1주택 20억 72세 16년(80% 한도)', C({ houses: [20e8], one: true, age: 72, hold: 16 }), 455040, [379200, 75840]);
total('C6 1주택 12억', C({ houses: [12e8], one: true, age: 50, hold: 3 }), 0);
total('C7 2주택 세부담 상한', C({ houses: [8e8, 7e8], prevTotal: 2e6 }), 792000, [660000, 132000]);    // 300만 − 재산세 234만
total('C8 법인 3주택 5억×3', C({ owner: 'corp', houses: [5e8, 5e8, 5e8] }), 51948000, [43290000, 8658000]);

/* ── 5. 중개보수 ── */
const B = o => E.brk(Object.assign({ kind: 'house', deal: 'sale' }, o));
total('B1 매매 5억', B({ price: 5e8 }), 2000000);
total('B2 매매 1억', B({ price: 1e8 }), 500000);
total('B3 매매 1.9억(한도 80만)', B({ price: 1.9e8 }), 800000);
total('B4 매매 3천만', B({ price: 3e7 }), 180000);
total('B5 매매 4,500만(한도 25만)', B({ price: 4.5e7 }), 250000);
total('B6 매매 10억', B({ price: 10e8 }), 5000000);
total('B7 매매 13억', B({ price: 13e8 }), 7800000);
total('B8 매매 20억', B({ price: 20e8 }), 14000000);
total('B9 매매 9억 경계', B({ price: 9e8 }), 4500000);
total('B10 전세 3억', B({ deal: 'lease', price: 3e8 }), 900000);
total('B11 월세 1천만/50만', B({ deal: 'lease', price: 1e7, monthly: 5e5 }), 240000);   // 1천만 + 50만×100 = 6천만 × 0.4%
total('B12 월세 500만/30만(×70)', B({ deal: 'lease', price: 5e6, monthly: 3e5 }), 130000); // 3,500만 < 5천만 → 500만 + 30만×70 = 2,600만 × 0.5%
total('B13 전세 7억', B({ deal: 'lease', price: 7e8 }), 2800000);
total('B14 오피스텔 매매 2억', B({ kind: 'officetel', price: 2e8 }), 1000000);
total('B15 오피스텔 전세 1억', B({ kind: 'officetel', deal: 'lease', price: 1e8 }), 400000);
total('B16 상가 매매 5억(0.9%)', B({ kind: 'other', price: 5e8 }), 4500000);
total('B17 상가 매매 5억(협의 0.5%)', B({ kind: 'other', price: 5e8, agreed: 0.5 }), 2500000);

const cases = 36 + 32 + 13 + 8 + 17;
console.log('계산 사례 ' + cases + '개 · 확인 ' + pass + '건 · 틀림 ' + fail + '건');
process.exit(fail ? 1 : 0);
