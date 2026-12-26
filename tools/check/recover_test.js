// 매수가 회복 계산(assets/invest-grade.js recov) 손계산 대조 — node tools/check/recover_test.js
'use strict';
global.document = undefined;
const { recov } = require('../../assets/invest-grade.js');
let n = 0, bad = 0;
const near = (a, b, t, nm) => { n++; if (!(a === b || (a != null && b != null && Math.abs(a - b) <= t))) { bad++; console.log('✗', nm, '기대', b, '실제', a); } };
// 1) 산 가격 50,000 · 취득세 1.1% · 살 때 0.4% · 팔 때 0.4% · 지금 중위 48,000
//    본전 = 50000 × 1.015 ÷ 0.996 = 50953.8153…  손익 = 48000×0.996 − 50750 = 47808 − 50750 = −2942
//    필요 상승 = 50953.8153/48000 − 1 = 6.15378…%
let o = recov({ buy: 50000, acq: 1.1, fee: 0.4, sfee: 0.4, now: 48000, ser: [] });
near(o.be, 50953.815261, 1e-5, '본전'); near(o.pl, -2942, 1e-9, '손익'); near(o.need, 6.153782, 1e-5, '필요 상승');
// 계열이 없으면 기간 계산 불가
near(o.sc[0].yrs, null, 0, '계열 없음 빠름'); near(o.sc[2].g, null, 0, '계열 없음 느림');
// 2) 이미 본전 넘음: 산 40,000, 지금 50,000 → 필요 상승 음수, 기간 0
o = recov({ buy: 40000, acq: 1.1, fee: 0.4, sfee: 0.4, now: 50000, ser: [] });
near(o.need < 0, true, 0, '본전 넘음 부호'); near(o.sc[1].yrs, 0, 0, '본전 넘음 기간');
// 3) 매달 1%씩 오르는 지수 37개월: 12개월 상승률은 모두 1.01^12−1 = 12.682503% (25개)
//    빠름·보통 = 12.682503%, 느림(연평균) = (1.01^36)^(12/36) − 1 = 12.682503%
//    필요 상승 10% → 기간 = ln(1.1)/(12·ln(1.01)) = 0.0953102/0.1194040 = 0.798216년
const ser = Array.from({ length: 37 }, (_, i) => 100 * 1.01 ** i);
o = recov({ buy: 110, acq: 0, fee: 0, sfee: 0, now: 100, ser });
near(o.need, 10, 1e-9, '필요 상승 10%'); near(o.sc[0].g, 12.682503, 1e-5, '빠름 속도'); near(o.sc[1].g, 12.682503, 1e-5, '보통 속도'); near(o.sc[2].g, 12.682503, 1e-5, '느림 속도');
near(o.sc[1].yrs, 0.798216, 1e-5, '보통 기간'); near(o.nup, 25, 0, '오른 구간 수');
// 4) 오르내림 섞인 계열: 12개월 상승률 [10, −5, 20, 30] 중 오른 것 [10, 20, 30] → 빠름(75%) = 25, 보통(50%) = 20
//    지수 16개월: 0~3월 100, 12~15월 = 110, 95, 120, 130 (사이 달은 아무 값)
const s4 = [100, 100, 100, 100, 101, 102, 103, 104, 105, 106, 107, 108, 110, 95, 120, 130];
o = recov({ buy: 120, acq: 0, fee: 0, sfee: 0, now: 100, ser: s4 });
near(o.sc[0].g, 25, 1e-9, '빠름 분위'); near(o.sc[1].g, 20, 1e-9, '보통 분위'); near(o.sc[2].g, null, 0, '25개월 미만 느림 없음');
near(o.sc[1].yrs, Math.log(1.2) / Math.log(1.2), 1e-9, '보통 기간 1년');
// 5) 계속 내린 지역: 오른 구간 없음, 연평균 음수 → 기간 계산 불가
const s5 = Array.from({ length: 30 }, (_, i) => 100 * 0.99 ** i);
o = recov({ buy: 120, acq: 0, fee: 0, sfee: 0, now: 100, ser: s5 });
near(o.sc[0].yrs, null, 0, '내림 빠름'); near(o.sc[2].yrs, null, 0, '내림 느림'); near(o.sc[2].g < 0, true, 0, '내림 연평균 음수');
console.log('매수가 회복 계산 손계산 대조: ' + n + '건 · 틀림 ' + bad);
process.exit(bad ? 1 : 0);
