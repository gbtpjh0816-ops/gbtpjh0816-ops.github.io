/* 숫자 상세(모든 메뉴 공통): 핵심 지표 칸의 숫자를 누르면 그 항목의 뜻·계산식·출처·기준 시점을 펼친다.
   칸은 각 메뉴가 그린 .ec-kpi(제목 .ec-kpi-l · 시점 .ec-kpi-t · 값 .ec-kpi-v · 설명 .ec-kpi-d/.ec-kpi-s)와
   .stats > .stat(제목 .l · 값 .v · 설명 .d)이다. 설명은 아래 DEF에 '화면/탭|제목'으로 적는다
   (제목 앞의 시도 이름은 {지역}, 앞의 연도는 {연도}, 산업분류 단계 이름은 {단계}). 설명이 없는 칸은 누를 수 없게 둔다.
   계산식은 그 칸을 그리는 코드(assets/*.js)와 자료를 만드는 스크립트(scripts/·tools/)의 실제 계산과 맞춰 적었다. */
(function () {
  'use strict';
  var ECOS = '한국은행 경제통계시스템(ECOS)', KOSIS = '국가통계포털';
  var DEF = {};
  function D(keys, o) { keys.split(';').forEach(function (k) { DEF[k.trim()] = o; }); }

  /* ── 1. 지역산업 분석: 지역 화면(전국·권역·시도·시군구) ── */
  var SRC_EST = '국가데이터처 「전국사업체조사」(' + KOSIS + ' DT_1K52F01) 또는 고용노동부 「사업체노동실태현황」(' + KOSIS + ' DT_118N_SAUPM78) — 어느 자료인지 칸 아래에 적었습니다';
  var DIFF = '전국사업체조사는 1인 이상 모든 사업체(자영업자·무급가족종사자 포함), 사업체노동실태현황은 임금근로자 등이 1명 이상 있는 사업체(공공행정 제외)를 셉니다. 범위가 달라 같은 지역이라도 값이 다릅니다.';
  D('analysis/region|종사자수', {
    m: '그 지역 사업체에서 일하는 사람 수입니다. 전국·권역·시도 화면은 전국사업체조사, 시군구 화면은 사업체노동실태현황 값입니다.',
    c: '산업 전체 종사자 수: 기관이 공표한 값 그대로\n연평균 증가율 = (마지막 해 값 ÷ 첫 해 값)^(1 ÷ 두 해 사이 햇수) − 1',
    s: SRC_EST, t: '연 단위. 칸 아래 연도의 값이고, 연평균 증가율은 칸 아래에 적은 첫 해~마지막 해 기준입니다.', n: DIFF,
    go: [['#rx-trend', '이 화면의 추이 그래프'], ['#indicators/diff', '통계마다 숫자가 다른 이유'], ['#indicators/cagr', '연평균 증가율 자세히']] });
  D('analysis/region|사업체수', {
    m: '그 지역에 있는 사업체 수입니다. 사업체는 한 장소에서 한 가지 주된 사업을 하는 단위여서, 한 회사가 여러 곳에 공장·지점을 두면 곳마다 따로 셉니다.',
    c: '산업 전체 사업체 수: 기관이 공표한 값 그대로', s: SRC_EST, t: '연 단위, 칸 아래 연도', n: DIFF,
    go: [['#rx-trend', '이 화면의 추이 그래프'], ['#indicators/diff', '통계마다 숫자가 다른 이유']] });
  D('analysis/region|제조업 비중', {
    m: '전체 종사자 가운데 제조업(한국표준산업분류 대분류 C) 종사자가 차지하는 비율입니다. 칸 아래 입지계수가 1보다 크면 전국보다 제조업이 많이 모인 지역입니다.',
    c: '제조업 비중(%) = 제조업 종사자 ÷ 전체 종사자 × 100\n입지계수 = 이 지역의 제조업 비중 ÷ 전국의 제조업 비중',
    s: SRC_EST, t: '종사자수 칸과 같은 연도',
    go: [['#rx-ind', '이 화면의 산업 구조'], ['#indicators/lq', '입지계수 자세히']] });
  D('analysis/region|제조업 출하액', {
    m: '종사자 10명 이상인 제조업 사업체가 한 해 동안 출하한 금액입니다.',
    c: '제조업(C) 출하액: 기관 공표값(백만 원)을 조·억 원으로 바꿔 적음\n전국 대비 비중(%) = 이 지역 출하액 ÷ 전국 출하액 × 100',
    s: '국가데이터처 「광업·제조업조사」(' + KOSIS + ' DT_1FS1101, 2016~2019년은 제11차 산업분류로 다시 분류한 DT_1FS1101_R)',
    t: '연 단위, 칸 아래 연도', n: '종사자 9명 이하 사업체는 조사 대상이 아니어서 들어가지 않습니다. 금액은 그해 가격(물가 변동을 빼지 않은 값)입니다.',
    go: [['#rx-ind', '이 화면의 산업 구조']] });
  D('analysis/region|수출액', {
    m: '그 시도에서 해외로 수출한 금액(통관 기준)입니다.',
    c: '관세청 HS 품목별 수출액을 모두 더한 값(천 달러를 억 달러로 바꿈)\n전국 대비 비중(%) = 이 지역 수출액 ÷ 전국 수출액 × 100',
    s: '관세청 「시도별 품목별 수출입실적」', t: '연 단위, 칸 아래 연도', n: '시도까지만 공표되어 시군구 화면에는 나오지 않습니다.',
    go: [['#rx-trade', '이 화면의 수출 품목']] });
  var NPS_S = '국민연금공단 「국민연금 가입 사업장 내역」(공공데이터포털, 매달 갱신)';
  var NPS_N = '사업장 주소가 이 지역인 곳을 셉니다. 여러 곳의 직원을 본사 한 곳으로 묶어 신고한 회사는 본사 주소에 잡힙니다. 지역가입자·임의가입자는 들어가지 않습니다.';
  D('analysis/region|국민연금 가입자;analysis/region|가입자', {
    m: '국민연금에 가입한 사업장(직장)의 가입자 수입니다. 그 지역 일자리의 크기를 매달 볼 수 있습니다.',
    c: '사업장마다 공개된 가입자 수를 모두 더함(새로 생긴 구가 있으면 그 구들을 더함)', s: NPS_S, t: '자료 생성 달 기준(칸 아래 달)', n: NPS_N,
    go: [['#rx-firms', '이 화면의 국민연금 가입 사업장'], ['#rx-dong', '읍면동 지도']] });
  D('analysis/region|사업장', {
    m: '국민연금에 가입한 사업장 수입니다.', c: '공개 명단에서 사업장 수를 셈', s: NPS_S, t: '자료 생성 달 기준', n: NPS_N,
    go: [['#rx-firms', '이 화면의 국민연금 가입 사업장']] });
  D('analysis/region|이달 새로 가입', {
    m: '그 달 이 지역 사업장에서 국민연금 가입 자격을 새로 얻은 사람 수(입사 등)입니다.',
    c: '사업장마다 공개된 「신규취득자수」를 모두 더함', s: NPS_S, t: '자료 생성 달 기준',
    n: '새로 가입에서 자격 상실을 뺀 값이 그 달의 순증입니다. 이직은 한 사업장에서 상실, 다른 사업장에서 취득으로 잡힙니다.',
    go: [['#rx-firms', '이 화면의 국민연금 가입 사업장']] });
  D('analysis/region|이달 자격 상실', {
    m: '그 달 이 지역 사업장에서 국민연금 가입 자격을 잃은 사람 수(퇴사 등)입니다.',
    c: '사업장마다 공개된 「상실가입자수」를 모두 더함', s: NPS_S, t: '자료 생성 달 기준',
    n: '새로 가입에서 자격 상실을 뺀 값이 그 달의 순증입니다.', go: [['#rx-firms', '이 화면의 국민연금 가입 사업장']] });
  var FAC_S = '한국산업단지공단 「전국등록공장현황」(팩토리온)', FAC_N = '공장건축면적 500㎡ 이상 공장은 등록해야 하고, 그보다 작은 공장은 등록을 신청한 곳만 들어 있습니다.';
  D('analysis/region|등록공장', {
    m: '공장 등록을 마친 제조 공장 수입니다.',
    c: '등록공장 명단의 공장 수를 셈\n산업단지 안 비율(%) = 산업단지 이름이 적힌 공장 ÷ 전체 등록공장 × 100',
    s: FAC_S, t: '2024년 12월 31일 기준', n: FAC_N, go: [['#rx-factory', '이 화면의 등록공장'], ['#rx-cx', '산업단지']] });
  D('analysis/region|법인 공장', {
    m: '등록공장 가운데 법인(회사)이 운영하는 공장 수입니다. 개인 사업자 공장은 이름을 싣지 않아, 목록에는 법인 공장만 나옵니다.',
    c: '등록공장 명단에서 법인으로 확인되는 공장을 셈', s: FAC_S, t: '2024년 12월 31일 기준', n: FAC_N, go: [['#rx-cxl', '법인 공장 목록']] });
  D('analysis/region|산업단지 안', {
    m: '등록공장 가운데 산업단지 안에 있는 공장의 비율입니다.',
    c: '산업단지 안 비율(%) = 공장 명단에 산업단지 이름이 적힌 공장 ÷ 전체 등록공장 × 100', s: FAC_S, t: '2024년 12월 31일 기준', go: [['#rx-cx', '산업단지']] });
  var KPI_S = '화면에서 고른 자료(분석지표 카드 제목 아래에 적은 통계와 지표)';
  D('analysis/region|특화 업종', {
    m: '이 지역에 기준 지역(보통 전국)보다 많이 모여 있으면서 규모도 작지 않은 업종의 수입니다.',
    c: '분석지표 카드의 아래 단계 업종 가운데\n입지계수 ≥ 1.25 이고 지역 안 비중 ≥ 1%인 업종 수\n입지계수 = 지역 안 그 업종 비중 ÷ 기준 지역 그 업종 비중',
    s: KPI_S, t: '분석지표 카드의 마지막 연도', go: [['#rx-kpi', '분석지표 카드'], ['#indicators/lq', '입지계수 자세히']] });
  D('analysis/region|특화지수', {
    m: '이 지역의 산업 구성이 기준 지역(보통 전국)과 얼마나 다른지 나타내는 크루그만 특화지수입니다. 0이면 구성이 같고, 클수록 몇몇 업종에 치우쳐 있습니다(최대 2).',
    c: '특화지수 = Σ |이 지역 업종 비중 − 기준 지역 업종 비중|\n(비중은 분석지표 카드 아래 단계 업종의 합을 1로 둔 값)',
    s: KPI_S, t: '분석지표 카드의 마지막 연도', go: [['#rx-kpi', '분석지표 카드'], ['#indicators/krugman', '크루그만 특화지수 자세히']] });
  D('analysis/region|다양성', {
    m: '산업이 여러 업종에 고르게 퍼진 정도(정규화한 엔트로피)입니다. 1에 가까울수록 고르게, 0에 가까울수록 몇 업종에 몰려 있습니다.',
    c: '다양성 = −Σ(업종 비중 × ln 업종 비중) ÷ ln(값이 있는 업종 수)',
    s: KPI_S, t: '분석지표 카드의 마지막 연도', go: [['#rx-kpi', '분석지표 카드'], ['#indicators/entropy', '산업다양성 지수 자세히']] });
  D('analysis/region|집중도(HHI)', {
    m: '산업이 몇 업종에 몰린 정도를 보는 허핀달-허쉬만 지수입니다. 클수록 소수 업종에 집중되어 있습니다(최대 10,000).',
    c: 'HHI = Σ(업종 비중)² × 10,000\n칸 아래 숫자는 같은 방법으로 계산한 기준 지역 값입니다.',
    s: KPI_S, t: '분석지표 카드의 마지막 연도', go: [['#rx-kpi', '분석지표 카드'], ['#indicators/hhi', '집중도 자세히']] });
  D('analysis/region|산업구조효과', {
    m: '변이할당분석에서, 이 지역이 기준 지역 전체보다 빨리 크는(또는 줄어드는) 업종을 얼마나 가졌는지 때문에 생긴 증감입니다.',
    c: '업종마다 첫 해 이 지역 값 × (기준 지역 그 업종 증가율 − 기준 지역 전체 증가율)을 더함\n(국가성장효과·산업구조효과·지역할당효과의 합이 실제 증감과 맞도록 정수로 맞춤)',
    s: KPI_S, t: '분석지표 카드의 분석 기간(첫 해~마지막 해)', go: [['#rx-kpi', '분석지표 카드'], ['#indicators/shift', '변이할당분석 자세히']] });
  D('analysis/region|지역할당효과', {
    m: '같은 업종이라도 이 지역이 기준 지역보다 더 빨리(또는 느리게) 커서 생긴 증감입니다. 지역의 경쟁력을 보는 값입니다.',
    c: '업종마다 첫 해 이 지역 값 × (이 지역 그 업종 증가율 − 기준 지역 그 업종 증가율)을 더함',
    s: KPI_S, t: '분석지표 카드의 분석 기간(첫 해~마지막 해)', go: [['#rx-kpi', '분석지표 카드'], ['#indicators/shift', '변이할당분석 자세히']] });

  /* 산업단지 화면 */
  D('analysis/cx|등록공장', { m: '이 산업단지 안에 있는 등록공장 수입니다.', c: '등록공장 명단에서 산업단지 이름이 이 단지인 공장을 셈', s: FAC_S, t: '2024년 12월 31일 기준', n: FAC_N });
  D('analysis/cx|법인 공장', { m: '이 단지 등록공장 가운데 법인(회사)이 운영하는 공장 수입니다. 아래 목록에 이름이 나오는 공장입니다.', c: '등록공장 명단에서 법인으로 확인되는 공장을 셈', s: FAC_S, t: '2024년 12월 31일 기준' });

  /* 산업분류별 분석 */
  var KS_S = '화면에서 고른 자료(전국사업체조사·광업·제조업조사·경상북도 사업체조사·사업체노동실태현황 가운데 하나, 「분석 조건」의 통계)';
  D('analysis/ksic|{단계} 업종', { m: '고른 산업분류 단계(대·중·소·세·세세분류)에서 이 지역에 있는 업종 수입니다. 값이 비공개인 업종도 셉니다.', c: '고른 업종 범위(대분류~세분류로 좁혔다면 그 안)의 업종 수\n비공개: 사업체가 적어 개별 사업체가 드러날 수 있어 기관이 공표하지 않은 값', s: KS_S, t: '화면 「분석 조건」에서 고른 기간의 끝 해', go: [['#indicators/xcell', '비공개 값 자세히']] });
  D('analysis/ksic|종사자 합', { m: '공표된 업종의 종사자 수를 더한 값입니다.', c: '공표된 업종 종사자의 합(비공개 업종은 빠짐)\n비공개 업종이 있으면 기관이 공표한 그 범위의 합계를 칸 아래에 함께 적음', s: KS_S, t: '칸 아래 연도', n: '비공개 업종이 있으면 업종 합이 공표 합계보다 작습니다. 0으로 바꾸어 더하지 않았습니다.' });
  D('analysis/ksic|특화 업종', { m: '고른 단계에서 이 지역에 기준 지역보다 많이 모인 업종 수입니다.', c: '입지계수 ≥ 1.25 이고 지역 안 비중 ≥ 0.1%인 업종 수\n입지계수 = 지역 안 그 업종 비중 ÷ 기준 지역 그 업종 비중', s: KS_S, t: '화면 「분석 조건」에서 고른 기간의 끝 해', go: [['#indicators/lq', '입지계수 자세히']] });
  D('analysis/ksic|가장 큰 업종', { m: '고른 단계에서 종사자가 가장 많은 업종입니다(칸 아래: 종사자 수 · 업종코드).', c: '공표된 업종 가운데 종사자 수 1위', s: KS_S, t: '화면 「분석 조건」에서 고른 기간의 끝 해' });

  /* 인구·지역소멸 */
  D('analysis/pop|소멸위험 시군구', {
    m: '지방소멸위험지수가 0.5 미만인 시군구 수입니다. 20~39세 여성 인구가 65세 이상 인구의 절반이 안 되는 곳으로, 한국고용정보원 기준의 「소멸위험지역」입니다.',
    c: '지방소멸위험지수 = 20~39세 여성 인구 ÷ 65세 이상 인구\n소멸위험: 0.5 미만 · 고위험(칸 아래): 0.2 미만',
    s: '행정안전부 「주민등록인구현황」(' + KOSIS + ' DT_1B040A3·DT_1B04006)으로 계산', t: '2025년 12월 주민등록인구 기준', n: '일반구를 시로 묶은 228개 시군구 기준입니다.' });
  D('analysis/pop|인구감소지역', {
    m: '행정안전부가 「국가균형발전 특별법」과 「인구감소지역 지원 특별법」에 따라 5년 단위로 지정한 인구감소지역 수입니다. 칸 아래 관심지역은 감소가 우려되어 함께 지정한 곳입니다.',
    c: '지정 명단의 시군구 수(인구감소지역과 관심지역을 따로 셈)', s: '행정안전부 누리집 「인구감소지역 지정」', t: '2026년 10월 재지정(2026년 10월 20일 시행)' });
  D('analysis/pop|인구·산업 복합위기', {
    m: '인구가 5년 동안 줄었고 제조업 종사자도 줄어든 시군구 수입니다. 이 사이트가 인구와 일자리가 함께 줄어드는 곳을 짚으려고 정한 기준입니다.',
    c: '인구 5년 증감률(2020→2025년) < 0 이고 제조업 종사자 증감률(2020→2024년) < 0인 시군구 수',
    s: '행정안전부 「주민등록인구현황」 · 국가데이터처 「지역통계 지표」 제조업 종사자(' + KOSIS + ' DT_1YL5802_Y, 전국사업체조사 등록기반)', t: '인구 2025년, 제조업 종사자 2024년' });
  D('analysis/pop|전국 합계출산율', {
    m: '여성 한 명이 평생 낳을 것으로 예상되는 평균 출생아 수입니다.', c: '15~49세 연령별 출산율을 모두 더한 값(기관 공표값 그대로)',
    s: '국가데이터처 「인구동향조사」(' + KOSIS + ' DT_1B81A23)', t: '2025년(칸 아래 인구 5년 증감은 2020→2025년 주민등록인구)' });

  /* 산업테마: 지역주력산업·성장엔진 */
  var JR_S = '중소벤처기업부 지역주력산업 개편 결과(2026년 하반기, 비수도권 13개 시도 65개)';
  D('analysis/theme|지역주력산업', { m: '중소벤처기업부가 2026년 하반기에 개편한 비수도권 13개 시도의 지역주력산업 수입니다(수도권은 대상 아님).', c: '개편 결과 명단의 산업 수를 셈', s: JR_S, t: '2026년 하반기 개편 결과' });
  D('analysis/theme|성장엔진 연계 ▲', { m: '지역주력산업 가운데 5극3특 권역 성장엔진과 이어진 산업 수입니다. 2027년부터 지역혁신선도기업육성(R&D) 지원 대상입니다.', c: '명단에서 「성장엔진 연계」로 표시된 산업 수', s: JR_S, t: '2026년 하반기 개편 결과' });
  D('analysis/theme|지역자율 ●', { m: '시도가 스스로 고른 지역자율 산업 수입니다. 지역 자율형 권역단위 핵심기업 육성(R&D) 지원 대상입니다.', c: '명단에서 「지역자율」로 표시된 산업 수', s: JR_S, t: '2026년 하반기 개편 결과' });
  D('analysis/theme|가장 많은 분야', { m: '지역주력산업을 비슷한 분야로 묶었을 때 산업이 가장 많은 분야입니다. 분야는 시도 사이 겹침과 협력 가능성을 보려고 관리자가 나눈 묶음입니다(정부 분류 아님).', c: '분야마다 산업 수를 세어 가장 많은 분야(칸 아래: 산업 수 · 시도 수)', s: JR_S, t: '2026년 하반기 개편 결과' });
  var GE_S = '산업통상부 공고 제2026-690호 「5극3특 권역별 성장엔진 산업 선정 결과 공고」(2026.11.6.)';
  D('analysis/theme|성장엔진', { m: '산업통상부가 5극3특 7개 권역(4극 초광역권·3특 특별자치도)에 지정한 성장엔진 산업 수입니다.', c: '공고 본문 선정 결과 표의 엔진 수', s: GE_S, t: '2026년 11월 6일 공고' });
  D('analysis/theme|업종코드', { m: '성장엔진마다 지정된 한국표준산업분류(제11차) 세세분류 업종코드 수입니다.', c: '공고 붙임2 「성장엔진 산업별 KSIC 코드」 437행에서 같은 엔진 안 중복 1건을 뺀 436개(겹치지 않는 업종은 200개)', s: GE_S, t: '2026년 11월 6일 공고' });
  D('analysis/theme|지정 권역이 1위', { m: '엔진 업종의 종사자 수가 비수도권 7개 권역 가운데 그 엔진을 지정받은 권역에서 가장 많은 엔진 수입니다.', c: '엔진마다 업종코드 종사자를 권역별로 더해 순위를 매기고(수도권은 순위에서 뺌), 지정 권역이 1위인 엔진 수', s: GE_S + ' · 종사자는 국가데이터처 「전국사업체조사」', t: '전국사업체조사 마지막 연도' });
  D('analysis/theme|특화 강점(입지계수 1.2 이상)', { m: '지정 권역의 엔진 업종 입지계수가 1.2 이상인 엔진 수입니다. 전국보다 그 업종이 1.2배 이상 모여 있다는 뜻입니다.', c: '입지계수 = (권역 엔진 업종 종사자 ÷ 권역 전체 종사자) ÷ (전국 엔진 업종 종사자 ÷ 전국 전체 종사자)', s: GE_S + ' · 종사자는 국가데이터처 「전국사업체조사」', t: '전국사업체조사 마지막 연도', go: [['#indicators/lq', '입지계수 자세히']] });

  /* ── 2. 경제지표·동향 ── */
  function ecos(code, tbl, by) { return ECOS + ' ' + code + ' 「' + tbl + '」' + (by ? '(' + by + ')' : ''); }
  var YOY = '1년 전 같은 달 대비 변화율(%) = (이번 달 ÷ 1년 전 같은 달 − 1) × 100';
  D('econ|소비자물가 상승률', { m: '소비자가 사는 상품·서비스 가격이 1년 전 같은 달보다 얼마나 올랐는지입니다.', c: '상승률(%) = (이번 달 소비자물가지수 ÷ 1년 전 같은 달 지수 − 1) × 100\n칸 아래는 전월 상승률과의 차이(%p)', s: ecos('901Y009', '4.2.1. 소비자물가지수', '국가데이터처 작성, 2020 = 100'), t: '월 단위(칸 오른쪽 위 달)' });
  D('econ|생산자물가 상승률', { m: '생산자가 국내 시장에 내놓는 상품·서비스 가격이 1년 전 같은 달보다 얼마나 올랐는지입니다.', c: '상승률(%) = (이번 달 생산자물가지수 ÷ 1년 전 같은 달 지수 − 1) × 100\n칸 아래는 전월 상승률과의 차이(%p)', s: ecos('404Y014', '4.1.1.1. 생산자물가지수(기본분류)', '2020 = 100'), t: '월 단위' });
  D('econ|한국은행 기준금리', { m: '한국은행 금융통화위원회가 정하는 정책금리(연 이자율)입니다.', c: '공표값 그대로(월 자료). 칸 아래는 1년 전 같은 달과의 차이(%p)', s: ecos('722Y001', '1.3.1. 한국은행 기준금리 및 여수신금리'), t: '월 단위' });
  D('econ|원/달러 환율', { m: '미국 달러 1달러를 사는 데 드는 원화 금액(매매기준율)의 그 달 평균입니다. 오르면 원화 값이 떨어진 것입니다.', c: '공표된 월평균 매매기준율 그대로\n' + YOY, s: ecos('731Y004', '3.1.2.1. 주요국 통화의 대원화환율'), t: '그 달 평균' });
  D('econ|코스피 지수;econ|코스닥 지수', { m: '한국거래소 주가지수(코스피: 유가증권시장, 코스닥: 코스닥시장)의 그 달 마지막 거래일 종가입니다.', c: '월말 종가 그대로\n변화율(%) = (이번 달 ÷ 비교 달 − 1) × 100', s: ecos('901Y014', '1.5.1.2. 주식시장(월,년)', '한국거래소'), t: '그 달 말', n: '기준값: 코스피 1980년 1월 4일 = 100, 코스닥 1996년 7월 1일 = 1,000' });
  D('econ|수출', { m: '그 달 우리나라 전체 수출 금액(통관 기준)입니다.', c: '공표값(천 달러)을 억 달러로 바꿈\n' + YOY, s: ecos('901Y118', '3.2.1. 수출입 총괄'), t: '월 단위' });
  D('econ|경제심리지수', { m: '기업경기실사지수(BSI)와 소비자동향지수(CSI)를 합쳐 기업과 가계의 경제 심리를 하나로 보여 주는 지수입니다. 과거 장기 평균이 100이 되게 만들어, 100보다 크면 평소보다 심리가 좋다는 뜻입니다.', c: '한국은행 공표값(순환변동치) 그대로', s: ecos('513Y001', '6.3. 경제심리지수'), t: '월 단위' });
  D('econ|소비자심리지수', { m: '소비자동향조사의 주요 6개 지수(현재생활형편·생활형편전망·가계수입전망·소비지출전망·현재경기판단·향후경기전망)를 합친 지수입니다. 100보다 크면 과거 평균보다 낙관적입니다.', c: '한국은행 공표값 그대로', s: ecos('511Y002', '6.2.1. 소비자동향조사'), t: '월 단위' });
  D('econ/region|가계대출 잔액', { m: '이 시도 예금은행의 가계대출 잔액입니다.', c: '공표값(십억 원)을 조 원으로 바꿈\n' + YOY, s: ecos('151Y003', '예금은행 지역별 가계대출'), t: '월말 잔액', n: '은행 점포가 있는 지역 기준으로 모은 통계입니다.' });
  D('econ/region|가계대출 연체율', { m: '은행 가계대출 가운데 원리금이 밀린(연체된) 대출의 비율입니다.', c: '공표값 그대로(%). 칸 아래는 1년 전 같은 달과의 차이(%p)', s: ecos('141Y005', '은행 원화대출금 연체율'), t: '월 단위' });
  D('econ/region|중소기업대출 연체율', { m: '은행 중소기업대출 가운데 원리금이 밀린(연체된) 대출의 비율입니다.', c: '공표값 그대로(%). 칸 아래는 1년 전 같은 달과의 차이(%p)', s: ecos('141Y005', '은행 원화대출금 연체율'), t: '월 단위' });
  D('econ/region|땅값(지가) 변동', { m: '최근 12개월 동안 이 시도의 땅값이 얼마나 변했는지입니다.', c: '최근 12개월 누적(%) = {(1 + 월 변동률₁ ÷ 100) × … × (1 + 월 변동률₁₂ ÷ 100) − 1} × 100 (복리로 합침)\n칸 아래는 가장 최근 한 달 변동률', s: ecos('901Y064', '지가변동률(전월 대비)', '한국부동산원 지가변동률조사'), t: '칸 위에 적은 달까지 12개월' });
  D('econ/region|미분양 주택', { m: '분양 공고를 낸 뒤에도 팔리지 않은 새 주택 수입니다.', c: '공표값(호) 그대로. 칸 아래는 1년 전 같은 달과의 차이(호)', s: ecos('901Y074', '미분양주택', '국토교통부 미분양주택현황'), t: '월말 기준', n: '사업 주체가 지방자치단체에 알린 물량을 모은 통계입니다.' });

  /* ── 3. 부동산 경기지표(한눈에) ── */
  var RMC = '공표 지수 그대로\n변동률(%) = (이번 달 ÷ 비교 달 − 1) × 100';
  D('rmarket|아파트 매매가격지수', { m: '같은 표본 아파트의 매매 가격 변화를 지수로 나타낸 값입니다. 기준 달(2026년 6월)을 100으로 둡니다.', c: RMC, s: '한국부동산원 「전국주택가격동향조사」 유형별 매매가격지수(' + KOSIS + ' DT_30404_C012)', t: '월 단위', n: '2026년 6월 표본 개편으로 새 지수가 시작되었습니다. 그 전 흐름은 이전 표본 지수(2021년 6월 = 100)로 봅니다.', go: [['#rmarket/price', '주택 가격 화면']] });
  D('rmarket|아파트 전세가격지수', { m: '같은 표본 아파트의 전세 가격 변화를 지수로 나타낸 값입니다. 기준 달(2026년 6월)을 100으로 둡니다.', c: RMC, s: '한국부동산원 「전국주택가격동향조사」 유형별 전세가격지수(' + KOSIS + ' DT_30404_C013)', t: '월 단위', n: '2026년 6월 표본 개편으로 새 지수가 시작되었습니다.', go: [['#rmarket/price', '주택 가격 화면']] });
  D('rmarket|지가변동률(전월 대비)', { m: '땅값이 전월보다 얼마나 변했는지(%)입니다.', c: '공표값 그대로\n최근 12개월 누적 = 월 변동률을 복리로 합친 값', s: '한국부동산원 「지가변동률조사」(' + KOSIS + ' DT_PLCAHTUSE)', t: '월 단위', go: [['#rmarket/land', '지가 화면']] });
  D('rmarket|주택 매매거래량', { m: '그 달 신고된 주택 매매 거래량(동·호)입니다.', c: '공표값 그대로\n1년 전 대비 = 1년 전 같은 달 대비 증감률\n최근 12개월 합계 1년 전 대비 = 최근 12개월 합 ÷ 그 앞 12개월 합 − 1', s: '한국부동산원 「부동산거래현황」 행정구역별 주택매매거래현황(' + KOSIS + ' DT_408_2006_S0057)', t: '월 단위', n: '신고일 기준 통계여서, 계약한 달로 세는 실거래 분석 화면의 건수와 다릅니다.', go: [['#rmarket/deal', '거래량 화면'], ['#realty/apt', '부동산 실거래 분석']] });
  D('rmarket|토지 거래량', { m: '그 달 신고된 토지 거래 필지 수입니다(건축물에 딸린 토지 포함).', c: '공표값 그대로\n1년 전 대비 = 1년 전 같은 달 대비 증감률\n최근 12개월 합계 1년 전 대비 = 최근 12개월 합 ÷ 그 앞 12개월 합 − 1', s: '한국부동산원 「부동산거래현황」 행정구역별 토지거래현황(' + KOSIS + ' DT_408_2006_S0003)', t: '월 단위', n: '신고일 기준 통계입니다.', go: [['#rmarket/deal', '거래량 화면']] });
  D('rmarket|미분양주택', { m: '분양 공고를 낸 뒤에도 팔리지 않은 새 주택 수입니다.', c: '공표값(호) 그대로. 칸 아래는 1년 전 같은 달과의 차이(호)', s: '국토교통부 「미분양주택현황」(' + KOSIS + ' DT_MLTM_2082)', t: '월말 기준', n: '사업 주체가 지방자치단체에 알린 물량을 모은 통계입니다.', go: [['#rmarket/supply', '미분양·주택공급 화면']] });
  D('rmarket|준공 후 미분양', { m: '공사를 마친 뒤에도 팔리지 않은 주택 수입니다. 분양 시장의 부담을 보여 주는 값입니다.', c: '공표값(호) 그대로. 칸 아래는 1년 전 같은 달과의 차이(호)', s: '국토교통부 「미분양주택현황」 공사완료후 미분양현황(' + KOSIS + ' DT_MLTM_5328)', t: '월말 기준', go: [['#rmarket/supply', '미분양·주택공급 화면']] });
  D('rmarket|오피스 공실률', { m: '조사 대상 오피스(업무용 건물)의 면적 가운데 비어 있는 면적의 비율입니다.', c: '공표값 그대로(%). 칸 아래는 1년 전 같은 분기와의 차이(%p)', s: '한국부동산원 「상업용부동산 임대동향조사」(' + KOSIS + ' DT_40801_N120201 등)', t: '분기 단위', go: [['#rmarket/commercial', '상업용 부동산 화면']] });
  D('rmarket|중대형 상가 공실률', { m: '조사 대상 중대형 상가의 면적 가운데 비어 있는 면적의 비율입니다.', c: '공표값 그대로(%). 칸 아래는 1년 전 같은 분기와의 차이(%p)', s: '한국부동산원 「상업용부동산 임대동향조사」(' + KOSIS + ' DT_40801_N220201 등)', t: '분기 단위', go: [['#rmarket/commercial', '상업용 부동산 화면']] });
  D('rmarket|예금은행 주택관련대출 잔액', { m: '이 시도 예금은행의 주택 관련 대출 잔액입니다.', c: '공표값(십억 원) 그대로\n1년 전 대비 = 1년 전 같은 달 대비 증감률', s: ecos('151Y003', '예금은행 지역별 가계대출'), t: '월말 잔액', go: [['#rmarket/finance', '금융·심리 화면']] });
  D('rmarket|주택담보대출 금리(신규취급액)', { m: '그 달 예금은행이 새로 내준 주택담보대출의 가중평균 금리(연 %)입니다.', c: '공표값 그대로. 칸 아래는 1년 전 같은 달과의 차이(%p)', s: ecos('121Y006', '예금은행 가중평균금리(신규취급액 기준)'), t: '월 단위', n: '전국 단위로만 공표되어, 어느 지역을 골라도 전국 값입니다.', go: [['#rmarket/finance', '금융·심리 화면']] });
  D('rmarket|주택가격전망CSI', { m: '1년 뒤 집값이 오를 것으로 보는 소비자가 많을수록 높아지는 지수입니다. 100보다 크면 오른다고 보는 사람이 내린다고 보는 사람보다 많습니다.', c: '한국은행 공표값 그대로. 칸 아래는 1년 전 같은 달과의 차이', s: ecos('511Y002', '소비자동향조사', '주택가격전망CSI'), t: '월 단위', n: '이 칸은 전국 값입니다.', go: [['#rmarket/finance', '금융·심리 화면']] });

  /* ── 4. 부동산 실거래 분석 ── */
  var RT = { apt: '아파트 매매 실거래가 상세 자료', apt_silv: '아파트 분양권전매 실거래가 자료', rh: '연립다세대 매매 실거래가 자료', sh: '단독/다가구 매매 실거래가 자료',
    offi: '오피스텔 매매 실거래가 자료', land: '토지 매매 실거래가 자료', nrg: '상업업무용 부동산 매매 실거래가 자료', indu: '공장 및 창고 등 부동산 매매 실거래가 자료',
    apt_rent: '아파트 전월세 실거래가 자료', rh_rent: '연립다세대 전월세 실거래가 자료', sh_rent: '단독/다가구 전월세 실거래가 자료', offi_rent: '오피스텔 전월세 실거래가 자료' };
  var RA = { apt: '전용면적', apt_silv: '전용면적', rh: '전용면적', offi: '전용면적', sh: '연면적', land: '거래면적', nrg: '건물면적', indu: '건물면적',
    apt_rent: '전용면적', rh_rent: '전용면적', offi_rent: '전용면적', sh_rent: '연면적' };
  function rtS(x) { var t = x.type || ''; return '국토교통부 「' + (RT[t] || '실거래가 자료') + '」(공공데이터포털 오픈API)'; }
  var RT_T = '계약한 달 기준. 신고 기한(계약일부터 30일)이 지난 마지막 달까지 보여 줍니다(칸 오른쪽 위 달).';
  var RT_N = '최근 달은 신고가 다 모이지 않아 일부러 보여 주지 않습니다. 해제된 거래는 뺐습니다.';
  D('realty|월 거래', { m: '그 달에 계약해 신고된 거래 건수입니다.', c: '이 시군구·이 유형의 그 달 계약 건수\n변화율(%) = (이번 달 ÷ 1년 전 같은 달 − 1) × 100', s: rtS, t: RT_T, n: RT_N });
  D('realty|㎡당 중위 가격', { m: '그 달 거래 하나하나의 ㎡당 가격을 줄 세웠을 때 가운데 값입니다. 평균과 달리 아주 비싸거나 싼 거래에 덜 흔들립니다.',
    c: function (x) { return '㎡당 가격 = 거래금액 ÷ ' + (RA[x.type] || '면적') + '\n중위값 = 그 달 거래들의 ㎡당 가격 가운데 값(달마다 다시 계산, 평균의 평균이 아님)'; }, s: rtS, t: RT_T, n: RT_N });
  D('realty|중위 거래금액', { m: '그 달 거래금액을 줄 세웠을 때 가운데 값입니다.', c: '그 달 거래들의 거래금액(만 원) 가운데 값', s: rtS, t: RT_T, n: '면적이 다른 거래가 섞여 있어, 값의 변화가 꼭 가격 변화만은 아닙니다. 가격 흐름은 ㎡당 중위 가격으로 보세요.' });
  D('realty|최근 12개월 거래', { m: '신고 기간이 끝난 마지막 달까지 12개월 동안의 거래 건수입니다.', c: '12개월 계약 건수의 합\n변화율(%) = (최근 12개월 ÷ 그 앞 12개월 − 1) × 100', s: rtS, t: '칸 오른쪽 위에 적은 12개월', n: RT_N });
  D('realty/rent|전세 거래', { m: '그 달 계약해 신고된 전세(월세 없는 임대차) 거래 건수입니다.', c: '전월세 신고 가운데 월세가 0원인 계약 수\n변화율(%) = (이번 달 ÷ 1년 전 같은 달 − 1) × 100', s: rtS, t: RT_T });
  D('realty/rent|월세 거래', { m: '그 달 계약해 신고된 월세(보증부 월세·반전세 포함) 거래 건수입니다.', c: '전월세 신고 가운데 월세가 0원보다 큰 계약 수', s: rtS, t: RT_T });
  D('realty/rent|월세 비중', { m: '그 달 전월세 거래 가운데 월세 거래의 비율입니다. 높아지면 전세가 월세로 바뀌고 있다는 뜻입니다.', c: '월세 비중(%) = 월세 거래 ÷ (전세 거래 + 월세 거래) × 100\n칸 아래는 1년 전 같은 달과의 차이(%p)', s: rtS, t: RT_T });
  D('realty/rent|전세 ㎡당 중위 보증금', { m: '그 달 전세 거래의 ㎡당 보증금을 줄 세웠을 때 가운데 값입니다.', c: function (x) { return '㎡당 보증금 = 보증금 ÷ ' + (RA[x.type] || '면적') + '\n중위값 = 그 달 전세 거래들의 ㎡당 보증금 가운데 값'; }, s: rtS, t: RT_T });
  var AU_S = '한국자산관리공사 「온비드 지역별 압류재산 통계」(공공데이터포털 파일데이터, 매달)';
  D('realty/auction|입찰 건수', { m: '그 달 이 시도에서 공매 입찰에 부친 압류재산 건수입니다.', c: '공표값 그대로. 칸 아래는 1년 전 같은 달 값', s: AU_S, t: '월 단위' });
  D('realty/auction|낙찰 건수', { m: '그 달 이 시도에서 낙찰된 압류재산 건수입니다.', c: '공표값 그대로. 낙찰률 = 낙찰 건수 ÷ 입찰 건수 × 100(공표값)', s: AU_S, t: '월 단위' });
  D('realty/auction|낙찰가율(감정가 대비)', { m: '낙찰된 물건이 감정가의 몇 %에 팔렸는지입니다.', c: '공표값 「낙찰가율(감정가기준)」 그대로', s: AU_S, t: '월 단위', n: '낙찰이 적은 달은 몇 건에 크게 흔들립니다.' });
  D('realty/auction|경쟁률', { m: '낙찰된 물건 하나에 평균 몇 명이 입찰했는지입니다.', c: '경쟁률(배) = 입찰참가자 수 ÷ 낙찰자 수(공표값 「경쟁률(낙찰자수 대비 입찰참가자수)」)', s: AU_S, t: '월 단위' });

  /* ── 5. 산학연 정보 ── */
  function shS(org, stat) { return org + ' 「' + stat + '」(공공데이터포털)'; }
  var VEN_S = shS('중소벤처기업부', '벤처기업명단'), INN_S = shS('중소벤처기업부', '혁신형중소기업 현황'), BI_S = shS('중소벤처기업부', '창업보육센터 입주기업현황'), LAB_S = shS('연구개발특구진흥재단', '연구소기업 운영현황');
  var SH_T = '명단 기준일(칸 오른쪽 위 날짜)', SH_REG = '시도는 명단에 적힌 주소로 나눴습니다.';
  var PER1K = '1천 개 사업체당 = 지역 기업 수 ÷ 지역 사업체 수(국가데이터처 전국사업체조사 2024년) × 1,000';
  D('sanhak|벤처기업', { m: '중소벤처기업부의 벤처기업 확인을 받아 확인서가 유효한 기업 수입니다. 칸 아래는 고른 시도의 수와 전국 대비 비중입니다.', c: '명단의 기업 수를 셈\n시도 비중(%) = 시도 기업 수 ÷ 전국 기업 수 × 100', s: VEN_S, t: SH_T, n: SH_REG, go: [['#sanhak/venture', '벤처기업 화면']] });
  D('sanhak|혁신형 중소기업', { m: '기술혁신형(이노비즈)·경영혁신형(메인비즈) 중소기업 확인서가 유효한 기업 수입니다.', c: '명단의 기업 수를 셈\n시도 비중(%) = 시도 기업 수 ÷ 전국 기업 수 × 100', s: INN_S, t: SH_T, n: SH_REG, go: [['#sanhak/innobiz', '혁신형 중소기업 화면']] });
  D('sanhak|창업보육센터 입주기업', { m: '전국 창업보육센터에 입주해 있는 기업 수입니다.', c: '명단의 입주기업 수를 셈\n시도 비중(%) = 시도 입주기업 ÷ 전국 입주기업 × 100', s: BI_S, t: SH_T, n: '광주·전남은 원자료에서 한 지역(전남광주)으로 모여 있습니다.', go: [['#sanhak/bi', '창업보육 입주기업 화면']] });
  D('sanhak|연구소기업(운영)', { m: '공공연구기관·대학 등의 기술을 바탕으로 연구개발특구 안에 세운 연구소기업 가운데 운영 중인 기업 수입니다.', c: '운영현황 명단의 기업 수(칸 아래: 강소특구 기업 수)', s: LAB_S, t: SH_T, go: [['#sanhak/lab', '연구소기업 화면']] });
  D('sanhak|연구개발특구 입주 기관', { m: '연구개발특구 안에 있는 기업·연구소·대학 등 기관 수입니다.', c: '통계조사 총괄표의 마지막 해 값(칸 아래: 기업 수 · 기업 매출액, 억 원을 조 원으로)', s: shS('과학기술정보통신부', '연구개발특구 통계조사 총괄표'), t: '조사 연도(칸 오른쪽 위)', go: [['#sanhak/rnd', '연구개발특구·출연연 화면']] });
  D('sanhak|출연연 정규직 현원', { m: '국가과학기술연구회 소관 25개 정부출연연구기관의 정규직 현재 인원입니다.', c: '기관별 정규직 현원을 더함(칸 아래: 정원 합)', s: shS('국가과학기술연구회', '소관 25개 출연(연) 인력 정보'), t: '2021년 12월 31일 기준(공개된 가장 최근 자료)', go: [['#sanhak/rnd', '연구개발특구·출연연 화면']] });
  D('sanhak/venture|전국 벤처기업', { m: '벤처기업 확인서가 유효한 전국 기업 수입니다.', c: '명단의 기업 수를 셈. 법인: 명단의 「법인여부」가 Y인 기업, 법인 표기 없음: 그 밖의 기업', s: VEN_S, t: SH_T });
  D('sanhak/venture|{지역} 벤처기업', { m: '고른 시도의 벤처기업 수입니다. 칸 위는 17개 시도 가운데 순위입니다.', c: '명단에서 주소가 이 시도인 기업 수\n전국 대비 비중(%) = 시도 ÷ 전국 × 100', s: VEN_S, t: SH_T, n: SH_REG });
  D('sanhak/venture|1천 개 사업체당', { m: '지역 사업체 1천 곳에 벤처기업이 몇 곳인지입니다. 지역 크기를 맞춰 견줄 수 있습니다.', c: PER1K, s: VEN_S + ' · 국가데이터처 「전국사업체조사」', t: '벤처기업 명단 기준일, 사업체 수 2024년' });
  D('sanhak/venture|{지역} 주된 확인 유형', { m: '고른 시도 벤처기업이 가장 많이 받은 확인 유형입니다(벤처투자·연구개발·혁신성장·예비벤처 등).', c: '명단의 「벤처확인유형」별 기업 수 1위(칸 아래: 기업 수 · 시도 안 비중, 전국 1위 유형 비중)', s: VEN_S, t: SH_T });
  D('sanhak/venture|{지역} 신규 확인', { m: '고른 시도 벤처기업 가운데 처음 벤처 확인을 받은 기업 수입니다(나머지는 다시 확인받은 기업).', c: '명단의 「신규_재확인」이 신규인 기업 수\n비중(%) = 신규 ÷ 시도 벤처기업 × 100', s: VEN_S, t: SH_T });
  D('sanhak/venture|업종(제11차 세세분류)', { m: '전국 벤처기업이 걸친 업종(한국표준산업분류 제11차 세세분류) 수입니다.', c: '명단의 「업종명(11차)」 종류 수(칸 아래: 고른 시도에 있는 업종 수)', s: VEN_S, t: SH_T });
  D('sanhak/innobiz|전국 혁신형 중소기업', { m: '기술혁신형(이노비즈)·경영혁신형(메인비즈) 확인서가 유효한 전국 기업 수입니다.', c: '명단의 기업 수를 셈. 법인: 「법인여부」가 Y인 기업', s: INN_S, t: SH_T });
  D('sanhak/innobiz|{지역}', { m: '고른 시도의 혁신형 중소기업 수입니다. 칸 위는 17개 시도 가운데 순위입니다.', c: '명단에서 주소가 이 시도인 기업 수\n전국 대비 비중(%) = 시도 ÷ 전국 × 100', s: INN_S, t: SH_T, n: SH_REG });
  D('sanhak/innobiz|1천 개 사업체당', { m: '지역 사업체 1천 곳에 혁신형 중소기업이 몇 곳인지입니다.', c: PER1K, s: INN_S + ' · 국가데이터처 「전국사업체조사」', t: '명단 기준일, 사업체 수 2024년' });
  D('sanhak/innobiz|{지역} 관련업종 1위;sanhak/innobiz|전국 관련업종 1위', { m: '명단의 「관련업종」(기계금속·전기전자 등 12가지)으로 나눴을 때 기업이 가장 많은 분야입니다.', c: '관련업종별 기업 수 1위(칸 아래: 기업 수 · 비중)', s: INN_S, t: SH_T });
  D('sanhak/innobiz|{연도}년 안에 유효기간 끝', { m: '확인서 유효기간이 올해 안에 끝나는 고른 시도의 혁신형 중소기업 수입니다. 다시 확인받지 않으면 명단에서 빠집니다.', c: '「확인서유효기간종료일」이 그해인 기업 수', s: INN_S, t: SH_T });
  D('sanhak/bi|전국 입주기업', { m: '전국 창업보육센터에 입주해 있는 기업 수입니다.', c: '명단의 입주기업 수(칸 아래: 센터 수, 「법인여부」가 Y인 기업 수)', s: BI_S, t: SH_T });
  D('sanhak/bi|{지역} 입주기업', { m: '고른 지역 창업보육센터의 입주기업 수입니다.', c: '명단에서 이 지역 센터에 입주한 기업 수\n전국 대비 비중(%) = 지역 ÷ 전국 × 100', s: BI_S, t: SH_T, n: '광주·전남은 원자료에서 한 지역(전남광주)으로 모여 있어 16개 지역으로 셉니다.' });
  D('sanhak/bi|1천 개 사업체당', { m: '지역 사업체 1천 곳에 창업보육센터 입주기업이 몇 곳인지입니다.', c: PER1K, s: BI_S + ' · 국가데이터처 「전국사업체조사」', t: '명단 기준일, 사업체 수 2024년' });
  D('sanhak/bi|센터당 입주기업', { m: '창업보육센터 한 곳에 평균 몇 기업이 입주해 있는지입니다.', c: '센터당 입주기업 = 지역 입주기업 ÷ 지역 센터 수', s: BI_S, t: SH_T });
  D('sanhak/bi|{지역} 업종 1위', { m: '고른 지역 입주기업이 가장 많은 업종입니다(원자료 업종 이름 기준).', c: '업종별 입주기업 수 1위(칸 아래: 기업 수 · 비중)', s: BI_S, t: SH_T });
  D('sanhak/bi|{지역} 법인기업', { m: '고른 지역 입주기업 가운데 법인 기업 수입니다.', c: '명단의 「기업형태」가 법인기업인 기업 수\n비중(%) = 법인기업 ÷ 지역 입주기업 × 100', s: BI_S, t: SH_T });
  D('sanhak/lab|운영 중인 연구소기업', { m: '연구개발특구 안에 세운 연구소기업 가운데 운영 중인 기업 수입니다.', c: '운영현황 명단의 기업 수(칸 아래: 광역특구·강소특구별 수)', s: LAB_S, t: SH_T });
  D('sanhak/lab|가장 많은 특구', { m: '연구소기업이 가장 많은 연구개발특구입니다.', c: '특구별 연구소기업 수 1위(칸 아래: 기업 수 · 비중)', s: LAB_S, t: SH_T });
  D('sanhak/lab|가장 많이 등록한 해', { m: '지금 운영 중인 연구소기업이 가장 많이 등록한 해입니다.', c: '등록연도별 운영 중 기업 수 1위', s: LAB_S, t: SH_T, n: '문을 닫은 기업은 명단에 없어, 옛날 등록 수가 실제보다 적게 보입니다.' });
  D('sanhak/lab|{지역}에 구역이 있는 특구;sanhak/lab|{지역} 소재 특구', { m: '고른 시도에 구역이 걸친 연구개발특구와 그 연구소기업 수입니다.', c: '시도에 구역이 있는 특구들의 연구소기업 수를 더함(칸 아래: 특구 이름)', s: LAB_S, t: SH_T, n: '연구소기업 자료에는 시도가 없어 특구 위치로 나눕니다. 여러 시도에 걸친 특구는 칸 아래에 적었습니다.' });
  D('sanhak/lab|가장 많은 강소특구', { m: '연구소기업이 가장 많은 강소연구개발특구입니다.', c: '강소특구 13곳 가운데 연구소기업 수 1위', s: LAB_S, t: SH_T });
  D('sanhak/lab|{연도}년 이후 등록', { m: '운영 중인 연구소기업 가운데 2020년 이후 등록한 기업 수입니다.', c: '등록연도 2020년 이후 기업 수\n비중(%) = 2020년 이후 ÷ 전체 × 100', s: LAB_S, t: SH_T });
  var RND_S = shS('과학기술정보통신부', '연구개발특구 통계조사 총괄표');
  D('sanhak/rnd|특구 입주 기관', { m: '연구개발특구 안에 있는 기업·연구소·대학 등 기관 수입니다.', c: '총괄표의 마지막 해 값(칸 아래: 첫 해 값)', s: RND_S, t: '조사 연도(칸 오른쪽 위)', n: '전국으로만 공표되어 시도로 나눌 수 없습니다.' });
  D('sanhak/rnd|특구 기업 매출액', { m: '연구개발특구 입주 기업의 매출액 합입니다.', c: '총괄표의 마지막 해 값(억 원을 조 원으로)', s: RND_S, t: '조사 연도', n: '전국으로만 공표됩니다.' });
  D('sanhak/rnd|특구 총 연구개발비', { m: '연구개발특구 입주 기관이 쓴 연구개발비 합입니다.', c: '총괄표의 마지막 해 값(억 원을 조 원으로)', s: RND_S, t: '조사 연도', n: '전국으로만 공표됩니다.' });
  D('sanhak/rnd|특구 인력', { m: '연구개발특구 입주 기관에서 일하는 사람 수입니다(칸 아래: 연구원·박사 수).', c: '총괄표의 마지막 해 값', s: RND_S, t: '조사 연도', n: '전국으로만 공표됩니다.' });
  D('sanhak/rnd|출연(연) 정규직 현원', DEF['sanhak|출연연 정규직 현원']);
  D('sanhak/rnd|대학 내 입주기업', { m: '대학 안에 입주한 기업 수입니다(칸 아래: 기업부설연구소 수).', c: '조사 마지막 해 값', s: shS('한국연구재단', '대학산학협력활동실태조사 대학 내 입주기업 현황'), t: '조사 연도', n: '전국으로만 공표됩니다.' });
  var UNI_S = '한국대학교육협의회 「대학알리미 대학공시」(공공데이터포털 오픈API)', UNI_T = '공시 연도(칸 오른쪽 위)', UNI_N = '학교 소재지 기준이며, 대학알리미 표기대로 광주·전남을 전남광주 하나로 셉니다(16개 지역).';
  function uni(nm, raw) { D('sanhak/uni|' + nm, { m: '대학알리미 산학협력 공시의 「' + nm + '」 전국 합계입니다. 칸 아래는 고른 지역 값과 비중·순위입니다.', c: '학교별 공시값을 더함: ' + raw + '\n비중(%) = 지역 ÷ 전국 × 100', s: UNI_S, t: UNI_T, n: UNI_N }); }
  uni('학생 창업기업', '교내창업기업수 + 교외창업기업수'); uni('학생 창업자', '창업자수'); uni('교원 창업기업', '교내창업기업수 + 교외창업기업수');
  uni('창업강좌 이수자', '교양·전공 이론형·실습형 과목 이수자수 합계'); uni('현장실습 이수학생', '이수학생수(학과·학기별 합계)');
  uni('캡스톤디자인 이수학생', '해당학과이수학생수(교과목별 합계)'); uni('계약학과 재학생', '재학생수(계약학과별 합계)');
  D('sanhak/uni|산학협력 공시 학교', { m: '산학협력 공시 7개 항목 가운데 하나라도 값이 있는 학교 수입니다.', c: '공시 7개 항목(학생·교원 창업, 창업교육, 현장실습, 캡스톤디자인, 계약학과, 주문식 교육과정) 가운데 하나라도 값이 있는 학교를 셈', s: UNI_S, t: UNI_T, n: UNI_N });

  /* ── 제목 바꾸기와 찾기 ── */
  var REGN = null;
  function regNames() {
    if (REGN) return REGN;
    var a = ['전남광주통합특별시', '전남광주(통합)', '전남광주'];
    if (window.GBQ && GBQ.SIDO) GBQ.SIDO.forEach(function (s) { if (s[0] !== '00') { a.push(s[2]); a.push(s[1]); } });
    a.sort(function (x, y) { return y.length - x.length; });
    REGN = new RegExp('^(' + a.map(function (x) { return x.replace(/[()]/g, '\\$&'); }).join('|') + ')(?=$|\\s|에|의)');
    return REGN;
  }
  function norm(lab) {
    return String(lab || '').replace(/\s+/g, ' ').trim().replace(/\(전국\)$/, '').replace(regNames(), '{지역}').replace(/^\d{4}년/, '{연도}년')
      .replace(/^(대분류|중분류|소분류|세분류|세세분류) 업종$/, '{단계} 업종');
  }
  function ctx() {
    var h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = location.hash.slice(1); }
    var p = h.split('/').filter(function (x) { return x && !/^[a-z]{1,3}=/.test(x); }), v = p[0] || 'home', t = p[1] || '';
    if (v === 'analysis') t = !t || /^\d+$/.test(t) || /^(sudo|dongnam|daegyeong|jungbu|honam)$/.test(t) ? 'region' : t;
    var rt = document.getElementById('realty-root');
    return { view: v, tab: t, type: rt ? rt.getAttribute('data-type') || '' : '' };
  }
  function find(lab, x) { var k = norm(lab); return DEF[x.view + '/' + x.tab + '|' + k] || DEF[x.view + '|' + k] || null; }
  function txt(e) { return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function parts(tile) {
    var k = tile.classList.contains('ec-kpi'), lab = tile.querySelector(k ? '.ec-kpi-l' : '.l'), val = tile.querySelector(k ? '.ec-kpi-v' : '.v');
    var unit = val && val.querySelector('small'), v = val ? txt(val) : '', u = txt(unit);
    if (u && v.slice(-u.length) === u) v = v.slice(0, -u.length).trim();
    var more = Array.prototype.slice.call(tile.querySelectorAll(k ? '.ec-kpi-d, .ec-kpi-s' : '.d')).map(txt).filter(Boolean);
    return { lab: txt(lab), v: v, u: u, when: k ? txt(tile.querySelector('.ec-kpi-t')) : '', more: more, links: Array.prototype.slice.call(tile.querySelectorAll('a[href]')) };
  }
  function where() { // 지역 경로 줄(GBQ.path)의 지금 지역: 전국을 뺀 단계를 이어 적는다
    var g = document.querySelector('.view:not([hidden]) .gpath'); if (!g) return '';
    var it = Array.prototype.slice.call(g.querySelectorAll('.rgp-i')).map(txt).filter(function (x) { return x && x !== '전국' && !/권$|^3특/.test(x); });
    return it.length ? it.join(' ') : txt(g.querySelector('.rgp-cur'));
  }

  /* ── 칸 표시: 설명이 있는 칸만 누를 수 있게 ── */
  var SEL = '.view:not([hidden]) .ec-kpi:not([data-ni]), .view:not([hidden]) .stats > .stat:not([data-ni])';
  function scan() {
    var x = ctx();
    Array.prototype.slice.call(document.querySelectorAll(SEL)).forEach(function (t) {
      var p = parts(t), d = p.lab ? find(p.lab, x) : null;
      if (!d || !p.v || p.v === '–') { t.setAttribute('data-ni', '0'); return; }
      t.setAttribute('data-ni', '1'); t.classList.add('ni-on'); t.tabIndex = 0; t.setAttribute('role', 'button'); t.setAttribute('aria-haspopup', 'dialog');
      t.setAttribute('aria-label', p.lab + ' ' + p.v + (p.u ? ' ' + p.u : '') + ': 누르면 뜻·계산식·출처·기준 시점');
    });
  }
  /* ── ※ 표시: 공표되지 않았거나(미공표)·가려졌거나(비공개 X)·추정했거나·늦게 공표된 값 옆에 ※, 누르면 까닭·이 사이트의 처리·원자료에서 확인하는 법 ──
     표 칸(td)과 핵심 숫자 칸 설명(.stat .d)의 글자를 보고 붙인다. ※ 글자는 CSS로 그려 복사·CSV·보고서 글자에는 섞이지 않는다 */
  var TBL = { DT_1K52F01: ['국가데이터처', '전국사업체조사', '101'], DT_1FS1101: ['국가데이터처', '광업·제조업조사', '101'], DT_118N_SAUPM78: ['고용노동부', '사업체노동실태현황', '118'], DT_H10005: ['경상북도', '경상북도 사업체조사', ''] };
  var XN = {
    x: { t: '비공개(X)', m: '사업체 수가 적어 개별 사업체의 정보가 드러날 수 있어, 작성기관이 값을 공표하지 않은 칸입니다. 통계표에는 X로 나옵니다.',
      h: '0으로 바꾸지 않고 비워 둡니다. 여러 업종을 더할 때는 그 업종을 빼고 더한 뒤 몇 개를 뺐는지 함께 적습니다. 그래서 합계는 실제보다 작을 수 있습니다.' },
    np: { t: '미공표', m: '작성기관이 이 지역 단위나 이 분류 단계로는 값을 공표하지 않습니다. 예를 들어 시군구의 세세분류나, 전국·시도의 2022년 이전 소분류 이하가 그렇습니다.',
      h: '칸을 비워 둡니다. ‘여러 업종 골라 보기’에서 보완 추정을 켜면, 그 업종은 공표된 상위 업종 값 × 같은 업종 구성비로 합계에만 추정해 넣고 ‘추정 포함’이라고 적습니다.' },
    est: { t: '추정 포함', m: '공표되지 않은 단계·해의 값을 계산해 넣은 값이 들어 있습니다(공표값이 아님).',
      h: '그 해에 공표된 가장 가까운 상위 업종 값에 같은 업종 구성비(전국사업체조사 종사자 기준)를 곱했습니다. 구성비는 시군구면 소속 시도, 그 밖에는 그 지역 자신의 값이며, 그 해 값이 없으면 가장 가까운 해의 값을 씁니다. 「분석 조건」에서 보완 추정을 끄면 공표값만 씁니다.',
      f: '추정값 = 상위 업종의 공표값 × (그 업종 종사자 ÷ 상위 업종 종사자)  ※ 구성비는 가장 가까운 해' },
    late: { t: '공표 시작 해', m: '소분류 이하 업종은 국가통계포털에 2023년부터 공표된 경우가 많습니다.',
      h: '고른 시작 해에 값이 없으면, 값이 있는 첫해부터 증가율을 계산하고 그 해를 함께 적습니다. 대분류·중분류는 고른 시작 해부터 계산합니다.' }
  };
  function xcontext(e) { // 가까운 카드·화면의 출처 줄에서 통계표 번호
    var c = e.closest('.chart-card') || e.closest('.view'), t = '', m;
    if (c) Array.prototype.forEach.call(c.querySelectorAll('.src, .rmeta, .sub'), function (q) { if (!m) { t = q.textContent || ''; m = /DT_[0-9A-Z_]+?(?=[)\s,·」]|$)/.exec(t); } });
    if (!m && c) { t = c.textContent || ''; m = /(DT_1K52F01|DT_1FS1101|DT_118N_SAUPM78|DT_H10005)/.exec(t); }
    if (!m) { var v = e.closest('.view'); t = v ? v.textContent : ''; m = /(DT_1K52F01|DT_1FS1101|DT_118N_SAUPM78|DT_H10005)/.exec(t); }
    var id = m ? m[0].replace(/_R$/, '') : ''; return { id: id, tb: TBL[id] || null };
  }
  function xopen(btn) {
    var k = btn.getAttribute('data-xm'), N = XN[k]; if (!N) return;
    if (!box) build();
    last = btn; box.textContent = '';
    var hd = el('header', 'ni-h'); hd.appendChild(el('p', 'ni-k', '※ 표시 설명'));
    var h = el('h3', null, N.t); h.id = 'ni-t'; hd.appendChild(h);
    var x0 = el('button', 'ni-x'); x0.type = 'button'; x0.setAttribute('aria-label', '닫기'); x0.textContent = '×'; x0.addEventListener('click', close); hd.appendChild(x0);
    box.appendChild(hd);
    var cx = xcontext(btn), dl = el('dl', 'ni-dl');
    row(dl, '뜻', N.m); row(dl, '이 사이트에서', N.h); if (N.f) row(dl, '계산식', N.f, 'ni-f');
    if (cx.tb) row(dl, '원자료에서 확인', cx.tb[0] + ' 「' + cx.tb[1] + '」, 국가통계포털(kosis.kr) 통계표 ' + cx.id + '\n국가통계포털에서 통계표 번호 ' + cx.id + '를 찾아 행정구역·산업 항목에서 같은 지역·업종·연도를 고르면 ' + (k === 'x' ? 'X로 표시된 칸을' : k === 'np' ? '그 단계·지역이 항목에 없는 것을' : k === 'late' ? '첫 공표 해를' : '추정에 쓴 상위 업종과 구성비의 공표값을') + ' 확인할 수 있습니다.');
    else row(dl, '원자료에서 확인', '그래프·표 아래 ‘자료’ 줄에 적힌 기관·통계표에서 같은 지역·업종·연도를 확인할 수 있습니다.');
    box.appendChild(dl);
    box.appendChild(el('p', 'ni-foot', '※가 붙은 값은 위 방법으로 처리했습니다. 같은 카드의 ‘자료’ 줄에 기관·통계표 번호·기준 해가 적혀 있습니다.'));
    back.hidden = false; box.hidden = false; document.documentElement.classList.add('ni-open');
    box.scrollTop = 0; x0.focus({ preventScroll: true });
  }
  function xbtn(k) {
    var b = el('button', 'xm'); b.type = 'button'; b.setAttribute('data-xm', k); b.setAttribute('aria-label', XN[k].t + ' 설명 보기'); b.title = XN[k].t + ': 누르면 설명';
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); xopen(b); });
    return b;
  }
  function xscan() {
    var root = document.getElementById('analysis') || document.body;
    Array.prototype.forEach.call(root.querySelectorAll('td:not([data-xs]), .stat > .d:not([data-xs])'), function (c) {
      c.setAttribute('data-xs', '1');
      var t = (c.textContent || '').trim(), ks = [];
      if (/^(비공개|비공개\(X\))$/.test(t)) ks.push('x');
      else if (t === '미공표') ks.push('np');
      else {
        if (/비공개 [0-9,]+개( 업종)? (제외|포함)/.test(t)) ks.push('x');
        if (/추정 [0-9,]+개 포함|값에 추정/.test(t)) ks.push('est');
        if (/\(\d{4}~\)$/.test(t)) ks.push('late');
      }
      ks.forEach(function (k) { c.appendChild(xbtn(k)); });
    });
  }
  var due = 0;
  function soon() { if (due) return; due = requestAnimationFrame(function () { due = 0; scan(); xscan(); }); }

  /* ── 상세 창 ── */
  var box = null, back = null, last = null;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function build() {
    back = el('div', 'ni-back'); back.hidden = true; back.addEventListener('click', close);
    box = el('section', 'ni'); box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'ni-t');
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      var f = Array.prototype.slice.call(box.querySelectorAll('a[href], button')).filter(function (a) { return a.offsetParent !== null; });
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
    document.body.appendChild(back); document.body.appendChild(box);
  }
  function close() {
    if (!box || box.hidden) return;
    box.hidden = true; back.hidden = true; document.documentElement.classList.remove('ni-open');
    if (last && last.isConnected) try { last.focus({ preventScroll: true }); } catch (e) { /* 무시 */ }
  }
  function val(f, x) { return typeof f === 'function' ? f(x) : f; }
  function row(dl, k, v, cls) {
    if (!v) return;
    dl.appendChild(el('dt', null, k));
    var dd = el('dd', cls || null);
    String(v).split('\n').forEach(function (line, i) { if (i) dd.appendChild(el('br')); dd.appendChild(document.createTextNode(line)); });
    dl.appendChild(dd);
  }
  function open(tile) {
    var x = ctx(), p = parts(tile), d = find(p.lab, x); if (!d) return;
    if (!box) build();
    last = tile; box.textContent = '';
    var hd = el('header', 'ni-h');
    var vh = tile.closest('.view'), vt = vh ? vh.querySelector('h2') : null; // 메뉴 이름(화면 제목)
    hd.appendChild(el('p', 'ni-k', '숫자 상세' + (vt && txt(vt) ? ' · ' + txt(vt) : '')));
    var h = el('h3', null, p.lab); h.id = 'ni-t'; hd.appendChild(h);
    var x0 = el('button', 'ni-x'); x0.type = 'button'; x0.setAttribute('aria-label', '닫기'); x0.textContent = '×'; x0.addEventListener('click', close); hd.appendChild(x0);
    box.appendChild(hd);
    var vb = el('p', 'ni-v'); vb.appendChild(el('b', null, p.v)); if (p.u) vb.appendChild(el('small', null, p.u));
    var w = /^전국|\(전국\)$/.test(p.lab) || (x.view === 'econ' && !x.tab) ? '전국' : where(), meta = [w, p.when].filter(Boolean).join(' · ');
    if (meta) vb.appendChild(el('span', 'ni-w', meta));
    box.appendChild(vb);
    if (p.more.length) { var mo = el('p', 'ni-more'); mo.textContent = p.more.join(' · '); box.appendChild(mo); }
    var dl = el('dl', 'ni-dl');
    row(dl, '뜻', val(d.m, x)); row(dl, '계산식', val(d.c, x), 'ni-f'); row(dl, '출처', val(d.s, x)); row(dl, '기준 시점', val(d.t, x)); row(dl, '주의할 점', val(d.n, x));
    box.appendChild(dl);
    var go = el('div', 'ni-go'), any = false, view = tile.closest('.view');
    (d.go || []).forEach(function (g) {
      var href = g[0], inPage = /^#[a-z][\w-]*$/i.test(href) && !/^#[a-z]+\//.test(href), tgt = inPage ? document.getElementById(href.slice(1)) : null;
      if (inPage && (!tgt || !view || !view.contains(tgt))) return; // 이 화면에 없는 카드는 빼고
      var a = el('a', 'ni-a', g[1]); a.href = href; any = true;
      a.addEventListener('click', function (e) {
        close();
        if (tgt) { e.preventDefault(); tgt.scrollIntoView({ behavior: 'smooth', block: 'start' }); } // 화면 안 카드: 주소(지역·조건)를 바꾸지 않고 그 자리로
      });
      go.appendChild(a);
    });
    p.links.forEach(function (l) { var a = el('a', 'ni-a', txt(l)); a.href = l.getAttribute('href'); a.addEventListener('click', close); go.appendChild(a); any = true; });
    if (any) box.appendChild(go);
    box.appendChild(el('p', 'ni-foot', '숫자는 화면에 보이는 값 그대로이며, 계산식은 이 사이트가 실제로 쓰는 방법입니다.'));
    back.hidden = false; box.hidden = false; document.documentElement.classList.add('ni-open');
    box.scrollTop = 0; x0.focus({ preventScroll: true });
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-ni="1"]'); if (!t) return;
    if (e.target.closest('a, button, select, input, label, summary, svg [data-tip]')) return; // 칸 안의 링크·단추는 그대로
    var s = window.getSelection && window.getSelection(); if (s && String(s).length > 1) return; // 글자를 고르는 중이면 열지 않음
    open(t);
  });
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute && e.target.getAttribute('data-ni') === '1') { e.preventDefault(); open(e.target); }
  });
  window.addEventListener('hashchange', close);
  function start() {
    scan(); xscan();
    if (window.MutationObserver) new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  function info(tile) { // 보고서의 '숫자 근거' 표에 쓰는 글자(assets/explore.js evidence)
    var x = ctx(), p = parts(tile), d = p.lab ? find(p.lab, x) : null; if (!d) return null;
    return { lab: p.lab, v: p.v + (p.u ? ' ' + p.u : ''), when: p.when, more: p.more.join(' · '), m: val(d.m, x) || '', c: val(d.c, x) || '', s: val(d.s, x) || '', t: val(d.t, x) || '' };
  }
  window.GBN = { open: open, scan: scan, info: info, def: function (k) { return DEF[k] || null; }, keyOf: function (lab) { return norm(lab); }, ctx: ctx, has: function (lab) { return !!find(lab, ctx()); } };
})();
