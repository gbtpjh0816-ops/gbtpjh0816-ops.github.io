"""원자료 내려받기 목록(data/region/raw-files.json) 만들기.

data/raw 등에 받아 둔 원자료 파일마다 기관·통계·기간·행 수·크기를 적어, 사이트 '자료 출처'의
'원자료 내려받기' 표가 읽는다. 행이 없는(받기에 실패한) 파일은 목록에서 뺀다.
"""
import csv
import gzip
import io
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "region" / "raw-files.json"

# 파일 이름 → (기관, 통계, 범위 설명, 내려받을 때 붙일 이름)
INFO = {
    "data/raw/establishments_sido_2020_2024.csv.gz": ("국가데이터처", "전국사업체조사(등록기반, 제11차 산업분류)", "전국·17개 시도 · 산업 세세분류까지 · 사업체수·종사자수", "전국사업체조사_시도_등록기반"),
    "data/raw/est_hist_2006_2020.csv.gz": ("국가데이터처", "전국사업체조사(조사기반, 제10차 산업분류)", "14개 시도(시도별 표) · 산업 중분류~세세분류(해마다 다름) · 사업체수·종사자수", "전국사업체조사_시도_조사기반"),
    "data/raw/est_hist_fill_2006_2020.csv.gz": ("국가데이터처", "전국사업체조사(조사기반, 제10차 산업분류)", "전국·경기·경북·경남(전국 표) · 사업체수·종사자수", "전국사업체조사_전국경기경북경남_조사기반"),
    "data/raw/mmc_sigungu_2020_2024.csv.gz": ("국가데이터처", "광업·제조업조사(종사자 10명 이상)", "시도(시군구) · 산업분류 · 사업체수·종사자수·출하액·부가가치", "광업제조업조사_시군구"),
    "data/raw/mmc_hist_2007_2020.csv.gz": ("국가데이터처", "광업·제조업조사(종사자 10명 이상)", "제10차 산업분류 2007~2020년(DT_1FS1001)과 제11차로 다시 분류한 2016~2019년(DT_1FS1101_R) · 시도(시군구) · 사업체수·종사자수·출하액·부가가치", "광업제조업조사_시군구_2007_2020"),
    "data/raw/moel_sigungu_2017_2024.csv.gz": ("고용노동부", "사업체노동실태현황", "전국 시군구 · 대분류와 제조업 중분류 · 사업체수·종사자수", "사업체노동실태현황_시군구"),
    "data/raw/moel_hist_2004_2016.csv.gz": ("고용노동부", "사업체노동실태현황(제8·9차 산업분류)", "전국 시군구 · 산업 · 사업체수·종사자수", "사업체노동실태현황_시군구_2004_2016"),
    "data/raw/gyeongbuk_sigun_sobunryu.csv.gz": ("경상북도", "경상북도 사업체조사", "경북 22개 시군 · 산업 소분류까지 · 사업체수·종사자수", "경상북도사업체조사_시군"),
    "data/raw/customs_sido_hs2.csv.gz": ("관세청", "시도별 품목별 수출입실적", "17개 시도 · HS 2단위 · 수출액·수입액", "관세청_시도별_수출입"),
    "data/raw/ksic11_names.csv.gz": ("국가데이터처", "한국표준산업분류(제11차) 업종 이름", "대분류~세세분류 코드와 이름", "한국표준산업분류_11차_코드"),
    "data/factory/factories.csv.gz": ("한국산업단지공단", "전국등록공장현황", "시도·시군구·단지·생산품 · 회사명은 법인만(개인사업자는 비움)", "전국등록공장현황"),
    "data/factory/factory_addr_2025.csv.gz": ("한국산업단지공단", "전국등록공장현황(공장주소)", "회사명·단지명·생산품·공장주소 · 법인만", "전국등록공장현황"),
    "data/dart/listed.csv": ("금융감독원", "전자공시시스템(DART) 상장기업 개황", "상장기업 · 종목코드·업종·소재지·설립일", "상장기업_개황"),
}


# 연도 열이 없는 파일의 기준 시점
FIXED = {"data/raw/ksic11_names.csv.gz": "제11차(2024년 시행)", "data/factory/factories.csv.gz": "2024년 12월 31일 기준", "data/factory/factory_addr_2025.csv.gz": "2025년 12월 31일 기준",
         "data/dart/listed.csv": "2026년 11월 조회"}


# 분야(표에서 묶어 보이는 단위)와 이용 조건
LIC_KOSIS = "출처 표시 후 자유 이용(국가통계포털 통계정보 활용약관)"
LIC_PORTAL = "공공데이터포털 이용허락범위 제한 없음"
LIC_BOK = "출처 표시 후 자유 이용(한국은행 저작권보호방침, 가공 시 그 사실 표시)"
GROUP = {
    "data/raw/establishments_sido_2020_2024.csv.gz": ("산업·사업체", LIC_KOSIS), "data/raw/est_hist_2006_2020.csv.gz": ("산업·사업체", LIC_KOSIS),
    "data/raw/est_hist_fill_2006_2020.csv.gz": ("산업·사업체", LIC_KOSIS), "data/raw/mmc_sigungu_2020_2024.csv.gz": ("산업·사업체", LIC_KOSIS),
    "data/raw/mmc_hist_2007_2020.csv.gz": ("산업·사업체", LIC_KOSIS), "data/raw/moel_sigungu_2017_2024.csv.gz": ("산업·사업체", LIC_KOSIS),
    "data/raw/moel_hist_2004_2016.csv.gz": ("산업·사업체", LIC_KOSIS), "data/raw/gyeongbuk_sigun_sobunryu.csv.gz": ("산업·사업체", LIC_KOSIS),
    "data/raw/ksic11_names.csv.gz": ("산업·사업체", LIC_KOSIS), "data/raw/customs_sido_hs2.csv.gz": ("무역", LIC_PORTAL),
    "data/factory/factories.csv.gz": ("입지·산업단지", LIC_PORTAL), "data/factory/factory_addr_2025.csv.gz": ("증시·상장기업(본사 위치 지도)", LIC_PORTAL), "data/dart/listed.csv": ("산업·사업체", "출처 표시(금융감독원 전자공시시스템)"),
    "data/raw/kicox_complex.csv.gz": ("입지·산업단지", LIC_PORTAL), "data/ecos/econ_long.csv.gz": ("물가·금융·경기", LIC_BOK),
}
INFO.update({
    "data/raw/kicox_complex.csv.gz": ("한국산업단지공단", "전국산업단지현황통계(국가·일반·도시첨단·농공)", "단지별 · 분기 · 지정·분양·입주·가동업체·생산·수출·고용", "산업단지현황통계"),
    "data/ecos/econ_long.csv.gz": ("한국은행", "경제통계시스템(ECOS) 물가·금리·환율·수출입·경기심리·지역 금융", "전국 월별·시도 월별·시도 연간 · 받은 값 그대로(한 줄에 값 하나)", "한국은행_경제통계"),
})
FIXED.update({"data/raw/kicox_complex.csv.gz": "분기별", "data/ecos/econ_long.csv.gz": "2015년~(지표마다 다름)"})
# 국민연금 가입 사업장(사이트에 반영한 달 기준): 지역 합계, 지역별 업종(가입자 상위 40개), 가입자 10명 이상 법인 전국 목록
NPS_FILES = {
    "data/raw/nps/nps_region.csv.gz": ("국민연금공단", "국민연금 가입 사업장 내역(지역 합계)", "전국·17개 시도·시군구 · 사업장수·법인 사업장수·가입자수·이달 신규·이달 상실", "국민연금_가입사업장_지역합계"),
    "data/raw/nps/nps_region_industry.csv.gz": ("국민연금공단", "국민연금 가입 사업장 내역(지역별 업종)", "전국·17개 시도·시군구 · 원자료 업종명(업종 보정 반영) · 가입자 많은 40개 업종의 사업장수·가입자수", "국민연금_가입사업장_지역별업종"),
    "data/raw/nps/nps_corp_list.csv.gz": ("국민연금공단", "국민연금 가입 사업장 내역(법인 목록)", "전국 · 가입자 10명 이상 법인 · 회사명·업종·가입자·신규·상실·가입 연도(개인사업장은 싣지 않음)", "국민연금_가입법인_목록"),
}
INFO.update(NPS_FILES)
try:
    _ym = json.loads((ROOT / "data" / "nps" / "summary.json").read_text(encoding="utf-8"))["meta"]["ym"]
    FIXED.update({k: "%s년 %d월 자료" % (_ym[:4], int(_ym[5:7])) for k in NPS_FILES})
except (OSError, ValueError, KeyError):
    pass
for _k in NPS_FILES:
    GROUP[_k] = ("산업·사업체", LIC_PORTAL)
# 지역 물가(국가통계포털 시도별 소비자물가지수, 경상북도 밥상물가): 화면은 경제지표·동향 › 지역 물가
LIC_GBWEB = "출처 표시(경상북도 물가정보 누리집)"
CPI_RAW = [("DT_1J22003", "소비자물가지수(2020=100) 시도별 총지수", "전국·17개 시도(2026년 출범 전남광주통합특별시 포함) · 월별 · 지수"),
           ("DT_1J22001", "지출목적별 소비자물가지수(품목포함, 2020=100)", "전국·시도 · 12대 지출목적~품목 분류 전부 · 월별 · 지수"),
           ("DT_1J22002", "품목성질별 소비자물가지수(2020=100)", "전국·시도 · 상품·서비스와 농축수산물·공업제품·석유류·집세·외식 등 분류 전부 · 월별 · 지수"),
           ("DT_1J22005", "생활물가지수(2020=100)", "전국·시도 · 생활물가지수·식품·식품 이외·전월세 등 묶음 지수 · 월별"),
           ("DT_1J22004", "신선식품지수(2020=100)", "전국·시도 · 신선식품·신선어개·신선채소·신선과실 등 묶음 지수 · 월별"),
           ("DT_1YL20581", "소비자물가 등락률(시도/시, e-지방지표)", "전국·시도·주요 도시 · 1년 전 대비 등락률(%) · 월별")]
for _tb, _st, _sc in CPI_RAW:
    _rel = "data/raw/place/kosis_cpi_%s.csv.gz" % _tb
    INFO[_rel] = ("국가데이터처", "소비자물가조사 「%s」" % _st, _sc + " · 국가통계포털 원자료(한 줄에 값 하나)", "국가통계포털_시도별_" + _tb)
    GROUP[_rel] = ("물가·금융·경기", LIC_KOSIS)
INFO.update({
    "data/raw/place/gb_table_price.csv.gz": ("경상북도", "경상북도_밥상물가 정보조회(오픈API)", "도 평균·22개 시군 · 주요 식료품 가격(원) · 오픈API 값에 조사일이 없어 받은 달로 적고 달마다 쌓음", "경상북도_밥상물가_오픈API"),
    "data/raw/place/gb_table_price_hist.csv.gz": ("경상북도", "물가정보 누리집 밥상물가(월별 표)", "도 평균·시군 · 주요 식료품 14개 가격(원) · 누리집이 공표한 달 전부(0은 그달 조사 값 없음)", "경상북도_밥상물가_누리집_월별"),
})
GROUP.update({"data/raw/place/gb_table_price.csv.gz": ("물가·금융·경기", LIC_PORTAL), "data/raw/place/gb_table_price_hist.csv.gz": ("물가·금융·경기", LIC_GBWEB)})
PAGE_OF = {rel: "#econ/prices" for rel in INFO if "/kosis_cpi_" in rel or "/gb_table_price" in rel}
# 산학연 정보(공공데이터포털 파일데이터, scripts/fetch_place.py 'sanhak'): 대표자·사업자번호는 지우고 개인사업자 이름·주소는 비운 파일
LIC_KOGL1 = "공공누리 제1유형(출처표시)"
SANHAK_INFO = {
    "labco": ("연구개발특구진흥재단", "연구소기업 운영현황", "전국 연구개발특구·강소특구 · 기업명(법인만)·등록연도·특구", "연구소기업_운영현황", "2026년 7월 31일 기준"),
    "venture": ("중소벤처기업부", "벤처기업명단", "전국 · 시도·시군구 · 확인 유형·업종(제11차)·주생산품·유효기간 · 업체명·주소는 법인만", "벤처기업명단", "2026년 5월 21일 기준"),
    "innobiz": ("중소벤처기업부", "혁신형중소기업 현황(이노비즈·메인비즈)", "전국 · 시도 · 관련업종·확인서 유효기간 · 업체명은 법인만", "혁신형중소기업_현황", "2026년 7월 31일 기준"),
    "bi_tenant": ("중소벤처기업부", "창업보육센터 입주기업현황", "전국 · 소재지(시도)·센터·기업형태·업종·창업일·입주일 · 기업명은 법인만", "창업보육센터_입주기업현황", "2026년 9월 3일 기준"),
    "innopolis": ("과학기술정보통신부", "연구개발특구 통계조사 총괄표", "전국 연구개발특구 합계 · 입주 기관·기업·매출·연구개발비·인력·기술이전·특허 등 23개 항목", "연구개발특구_통계조사_총괄표", "2005~2024년"),
    "nst_staff": ("국가과학기술연구회", "소관 25개 출연(연) 인력 정보", "출연(연) 25곳 · 정규직·무기계약직 정원·현원", "출연연_인력정보", "2021년 12월 31일 기준"),
    "uni_tenant": ("한국연구재단", "대학산학협력활동실태조사 대학 내 입주기업 현황", "전국 대학·전문대학 · 대학 안 기업부설연구소·보육센터 입주기업·그 밖의 입주기업 수", "대학내_입주기업_현황", "2019~2023년"),
}
for _k, (_org, _stat, _scope, _name, _per) in SANHAK_INFO.items():
    _rel = "data/raw/place/sanhak/%s.csv.gz" % _k
    INFO[_rel] = (_org, _stat, _scope, "산학연_" + _name)
    GROUP[_rel] = ("산학연", LIC_KOGL1 if _k == "venture" else LIC_PORTAL)
    FIXED[_rel] = _per
# 대학알리미 오픈API(한국대학교육협의회, scripts/fetch_place.py 'uni'): 코드표·공시연도별 학교 목록·지역별 공시 통계·산학협력(학교별)
UNI_INFO = {
    "codes": ("15158963", "대학알리미 대학 기본 정보(코드표)", "지역·학교종류·학교유형·설립유형·주요지표(이름·단위) 코드", "코드표"),
    "schools": ("15158963", "대학알리미 대학 기본 정보(대학 코드조회)", "공시연도별 전국 학교 목록 · 학교명·본분교·학교종류·설립·지역", "학교목록"),
    "regional_faculty": ("15158678", "대학알리미 교원·연구 현황(지역별 통계)", "전국·수도권·시도 × 학교구분 · 전임교원 확보·1인당 학생 수·강의담당비율·연구비·연구실적 등", "교원연구_지역별"),
    "regional_finance": ("15158680", "대학알리미 재정 현황(지역별 통계)", "전국·수도권·시도 × 학교구분 · 등록금·장학금·교육비 환원·학자금 대출", "재정_지역별"),
    "regional_edu": ("15158679", "대학알리미 교육여건(지역별 통계)", "전국·수도권·시도 × 학교구분 · 교지·교사 확보율·기숙사·도서관·수익용 기본재산·자료 구입비", "교육여건_지역별"),
}
UNI_COOP_INFO = {"getStdnStupSuptCstt": "학생의 창업 및 창업지원 현황", "getTcherStupSuptCstt": "교원의 창업 및 창업지원 현황", "getStupEdcSuptCstt": "창업교육 지원 현황",
                 "getGrndsPrcOperCstt": "현장실습 운영 현황", "getCsptDsgnOperCstt": "캡스톤디자인 운영 현황", "getCntrctmjrInstOperCstt": "계약학과 설치·운영 현황",
                 "getOrdmthEdcCrseInstOper": "주문식 교육과정 설치·운영 현황"}
for _k, _nm in UNI_COOP_INFO.items():
    UNI_INFO["coop_" + _k] = ("15158626", "대학알리미 산학협력 현황(%s)" % _nm, "공시연도·학교별 원자료 전 항목(학교 아이디로 학교 목록과 이음)", "산학협력_" + _nm.replace(" ", "").replace("·", ""))
URLS_UNI = {}  # 오픈API 소개 화면(전역 URLS 표는 아래에서 만들어지므로 따로 둔다)
for _k, (_pk, _stat, _scope, _name) in UNI_INFO.items():
    _rel = "data/raw/place/uni/%s.csv.gz" % _k
    INFO[_rel] = ("한국대학교육협의회", _stat, _scope, "대학알리미_" + _name)
    GROUP[_rel] = ("산학연", LIC_PORTAL)
    URLS_UNI[_rel] = "https://www.data.go.kr/data/%s/openapi.do" % _pk
    PAGE_OF[_rel] = "#sanhak/uni"
    if _k.startswith("regional_"):
        FIXED[_rel] = "최근 공시연도(학교구분·지표마다 2~3개 연도)"
# 국가통계포털에서 받은 표(data/raw/place/kosis_*.csv.gz)는 받기 기록(log_*.json)의 설명으로 자동 등록
KOSIS_GROUP = [("인구", "인구·지역"), ("이동", "인구·지역"), ("출생", "인구·지역"), ("고령", "인구·지역"), ("청년", "인구·지역"), ("노인", "인구·지역"),
               ("주택", "인구·지역"), ("빈집", "인구·지역"), ("재정", "인구·지역"), ("의사", "인구·지역"), ("의료", "인구·지역"), ("생활인구", "인구·지역"),
               ("경제활동", "고용"), ("고용", "고용"), ("종사자", "산업·사업체"), ("광업제조업", "산업·사업체"), ("지역내총생산", "산업·사업체"),
               ("농가", "농림수산·식품"), ("작물", "농림수산·식품"), ("생산량", "농림수산·식품"), ("마릿수", "농림수산·식품"), ("어업", "농림수산·식품"),
               ("수산", "농림수산·식품"), ("식품", "농림수산·식품"), ("벼", "농림수산·식품"), ("과실", "농림수산·식품"), ("채소", "농림수산·식품")]


# ── 원 사이트 연결과 이 사이트에서 쓰인 화면 ──
from urllib.parse import quote


def _kosis_orgs():
    """scripts/fetch_place.py 의 (기관, 통계표) 짝에서 국가통계포털 기관 번호를 찾는다."""
    import re
    try:
        t = (ROOT / "scripts" / "fetch_place.py").read_text(encoding="utf-8")
    except OSError:
        return {}
    return {tb: org for org, tb in re.findall(r'\(\s*"(\d{3})",\s*"((?:DT|TX)_[A-Za-z0-9_]+)"', t)}


KORG = _kosis_orgs()


def kosis_url(tbl, org=None):
    return "https://kosis.kr/statHtml/statHtml.do?orgId=%s&tblId=%s" % (org or KORG.get(tbl, "101"), tbl)


def kosis_search(q):
    return "https://kosis.kr/search/search.do?query=" + quote(q)


def portal(pid, kind="fileData"):
    return "https://www.data.go.kr/data/%s/%s.do" % (pid, kind)


URLS = {
    "data/raw/establishments_sido_2020_2024.csv.gz": kosis_url("DT_1K52F01", "101"),
    "data/raw/est_hist_2006_2020.csv.gz": kosis_search("전국사업체조사 시도 산업 사업체구분별 사업체수 종사자수"),
    "data/raw/est_hist_fill_2006_2020.csv.gz": kosis_search("전국사업체조사 시도 산업 사업체구분별 사업체수 종사자수"),
    "data/raw/mmc_sigungu_2020_2024.csv.gz": kosis_url("DT_1FS1101", "101"),
    "data/raw/mmc_hist_2007_2020.csv.gz": kosis_url("DT_1FS1001", "101"),
    "data/raw/moel_sigungu_2017_2024.csv.gz": kosis_url("DT_118N_SAUPN78", "118"),
    "data/raw/moel_hist_2004_2016.csv.gz": kosis_search("사업체노동실태현황 시군구 산업별"),
    "data/raw/gyeongbuk_sigun_sobunryu.csv.gz": kosis_search("경상북도 사업체조사 산업소분류별 시군별"),
    "data/raw/customs_sido_hs2.csv.gz": portal("15101641", "openapi"),
    "data/raw/ksic11_names.csv.gz": kosis_search("한국표준산업분류 제11차"),
    "data/factory/factories.csv.gz": portal("15105482"),
    "data/factory/factory_addr_2025.csv.gz": portal("15105482"),
    "data/dart/listed.csv": "https://opendart.fss.or.kr/",
    "data/raw/kicox_complex.csv.gz": portal("15085874"),
    "data/ecos/econ_long.csv.gz": "https://ecos.bok.or.kr/",
    "data/raw/place/nps_closed.csv.gz": portal("15083277"),
    "data/raw/nps/nps_region.csv.gz": portal("15083277"), "data/raw/nps/nps_region_industry.csv.gz": portal("15083277"),
    "data/raw/nps/nps_corp_list.csv.gz": portal("15083277"),
    "data/raw/place/nps_decline.csv.gz": portal("15083277"),
    "data/raw/place/gb_table_price.csv.gz": portal("15143783", "openapi"),
    "data/raw/place/gb_table_price_hist.csv.gz": "https://www.gb.go.kr/open_content/mulga/mulga_gb/pages/table_price/table_price.jsp",
}
URLS.update({"data/raw/place/kosis_cpi_%s.csv.gz" % tb: kosis_url(tb, "101") for tb, _st, _sc in CPI_RAW})
PAGE = {"산업·사업체": "#analysis/00", "고용": "#analysis/pop", "인구·지역": "#analysis/pop", "입지·산업단지": "place/",
        "무역": "#analysis/00", "물가·금융·경기": "#econ", "농림수산·식품": "#analysis/theme/fchain", "산학연": "#sanhak"}
PAGE_NAME = {"#analysis/00": "지역통계 분석", "#analysis/pop": "인구·지역소멸", "place/": "입지·산업단지", "#econ": "경제지표·동향", "#econ/prices": "지역 물가",
             "#analysis/theme/fchain": "식품 가치사슬", "#sanhak": "산학연 정보", "#sanhak/uni": "대학·산학협력"}


SUB_RULES = [  # (큰 분류, 세부 분류, 이름·범위에 들어 있는 말) — 위에서부터 먼저 맞는 것
    ("산업·사업체", "국민연금 가입 사업장", ["국민연금"]),
    ("산업·사업체", "지역 경제", ["지역내총생산"]),
    ("고용", "고용·실업", ["경제활동인구", "고용률", "실업률"]),
    ("농림수산·식품", "농가", ["농가"]),
    ("산업·사업체", "사업체·종사자", ["전국사업체조사", "경상북도 사업체조사", "사업체노동실태"]),
    ("산업·사업체", "제조업 생산", ["광업·제조업", "광업제조업", "출하액"]),
    ("산업·사업체", "산업분류", ["산업분류", "업종 이름"]),
    ("산업·사업체", "기업", ["상장", "DART"]),
    ("산업·사업체", "지역 경제", ["지역내총생산"]),
    ("산업·사업체", "종사자(등록기반)", ["종사자수(등록기반)", "제조업 종사자수"]),
    ("인구·지역", "주민등록인구", ["주민등록인구"]),
    ("인구·지역", "추계·구조", ["추계인구", "주요 인구지표", "청년인구비율"]),
    ("인구·지역", "출생·고령", ["출생", "출산", "고령", "독거노인"]),
    ("인구·지역", "인구 이동", ["이동자", "순이동", "생활인구"]),
    ("인구·지역", "주택", ["빈집", "미거주", "노후주택"]),
    ("인구·지역", "지역 여건", ["재정자립도", "의사수"]),
    ("고용", "고용·실업", ["경제활동인구", "고용률", "실업률"]),
    ("농림수산·식품", "농작물", ["과실", "채소", "논벼", "식량작물", "특용작물", "재배면적", "뽕밭"]),
    ("농림수산·식품", "축산", ["축종", "돼지", "닭", "한육우", "젖소", "마릿수"]),
    ("농림수산·식품", "수산", ["어업", "수산"]),
    ("농림수산·식품", "농가", ["농가"]),
    ("농림수산·식품", "식품 제조", ["식품", "식료품"]),
    ("입지·산업단지", "산업단지", ["산업단지"]),
    ("입지·산업단지", "등록공장", ["등록공장", "공장"]),
    ("무역", "수출입", ["수출입"]),
    ("물가·금융·경기", "소비자물가(시도)", ["소비자물가지수", "생활물가지수", "신선식품지수", "소비자물가 등락률"]),
    ("물가·금융·경기", "밥상물가(경북 시군)", ["밥상물가"]),
    ("물가·금융·경기", "경제통계", ["경제통계", "물가", "금리"]),
    ("산학연", "연구소기업", ["연구소기업"]),
    ("산학연", "벤처기업", ["벤처"]),
    ("산학연", "이노비즈", ["혁신형", "이노비즈"]),
    ("산학연", "창업보육", ["창업보육"]),
    ("산학연", "연구개발특구", ["연구개발특구"]),
    ("산학연", "대학알리미", ["대학알리미"]),
    ("산학연", "출연연·대학", ["출연", "대학", "국가과학기술연구회"]),
]


def sub_of(grp, stat, scope):
    t = stat + " " + scope
    for g, sb, words in SUB_RULES:
        if g == grp and any(w in t for w in words):
            return sb
    return "기타"


def url_of(rel):
    if rel in URLS:
        return URLS[rel]
    if rel in URLS_UNI:
        return URLS_UNI[rel]
    name = Path(rel).name
    if name.startswith("kosis_"):
        key = name[len("kosis_"):-len(".csv.gz")]
        parts = key.split("_")
        # 표 이름은 주기(Y·M·Q·H)와 특정 시점 꼬리를 뗀 앞부분
        while parts and (parts[-1] in ("Y", "M", "Q", "H") or parts[-1].isdigit()):
            parts.pop()
        return kosis_url("_".join(parts))
    if "/sanhak/" in rel:
        try:
            import re
            t = (ROOT / "scripts" / "fetch_place.py").read_text(encoding="utf-8")
            m = re.search(r'\("%s",\s*"(\d+)"' % Path(rel).name.split(".")[0], t)
            if m:
                return portal(m.group(1))
        except OSError:
            pass
    return ""


def kosis_auto():
    desc = {}
    for lg in sorted((ROOT / "data" / "raw" / "place").glob("log_*.json")):
        try:
            d = json.loads(lg.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            continue
        for k, v in (d.get("tables") or {}).items():
            if isinstance(v, dict) and v.get("desc"):
                desc[k] = v["desc"]
    for p in sorted((ROOT / "data" / "raw" / "place").glob("kosis_*.csv.gz")):
        key = p.name[len("kosis_"):-len(".csv.gz")]
        d = desc.get(key)
        if not d:
            continue
        rel = str(p.relative_to(ROOT))
        tbl = key.rsplit("_", 1)[0] if key.count("_") >= 2 else key
        grp = next((g for g, _sb, ws in SUB_RULES if any(w in d for w in ws)), None) or next((g for w, g in KOSIS_GROUP if w in d), "기타")
        INFO[rel] = ("국가통계포털(작성기관별)", d, "통계표 " + tbl + " · 국가통계포털 원자료(한 줄에 값 하나)", "국가통계포털_" + key)
        GROUP[rel] = (grp, LIC_KOSIS)


# 한국자산관리공사 온비드(공매) 파일데이터·오픈API 원자료(scripts/fetch_onbid.py)와 한국부동산원 아파트 매매가격지수(국가통계포털)
_KAMCO = {
    "data/raw/place/kamco_region_m.csv.gz": ("한국자산관리공사", "온비드 지역별 압류재산 통계(월)", "시도 · 압류재산(부동산) · 입찰·낙찰 건수, 감정가·최저입찰가·낙찰가(백만 원), 낙찰가율, 참가자 수, 경쟁률", "온비드_지역별_압류재산_통계_월", "15140290"),
    "data/raw/place/kamco_region_y.csv.gz": ("한국자산관리공사", "온비드 지역별 통계분석(연)", "지역 · 감정가·최저입찰가·낙찰가, 낙찰가율, 참가자 수, 경쟁률", "온비드_지역별_통계분석_연", "15054749"),
    "data/raw/place/kamco_usage_y.csv.gz": ("한국자산관리공사", "온비드 용도별 통계분석(연)", "전국 · 용도(대분류·세부) · 감정가·최저입찰가·낙찰가(백만 원), 낙찰가율, 참가자 수, 경쟁률", "온비드_용도별_통계분석_연", "15054750"),
    "data/raw/place/kamco_bidder_m.csv.gz": ("한국자산관리공사", "온비드 월별 입찰참가자 현황", "전국 · 캠코 공매 물건·이용기관 공매 물건 입찰 참가자 수", "온비드_월별_입찰참가자", "15120358"),
    "data/raw/place/kamco_usage_code.csv.gz": ("한국자산관리공사", "온비드 용도별 코드정보", "용도 코드·이름·상위 코드", "온비드_용도_코드", "15121030"),
    "data/raw/place/onbid/items.csv.gz": ("한국자산관리공사", "차세대 온비드 부동산 물건목록(오픈API)", "전국 · 진행 중인 부동산 공매 물건 × 공매 조건(회차) · 항목 이름 그대로", "온비드_부동산_물건목록", "15157207"),
    "data/raw/place/onbid/stats_st_rg.csv.gz": ("한국자산관리공사", "차세대 온비드 지역별 입찰 통계(오픈API)", "지역 · 캠코 물건 재산 유형별·이용기관 물건 · 연·월 · 항목 이름 그대로", "온비드_지역별_입찰통계", "15157756"),
    "data/raw/place/onbid/stats_st_us.csv.gz": ("한국자산관리공사", "차세대 온비드 용도별 입찰 통계(오픈API)", "용도 · 캠코 물건 재산 유형별·이용기관 물건 · 연·월 · 항목 이름 그대로", "온비드_용도별_입찰통계", "15157757"),
    "data/raw/place/onbid/rslt_agg.csv.gz": ("한국자산관리공사", "차세대 온비드 물건 입찰결과(오픈API, 달마다 묶음 집계)", "시도·시군구(물건명 주소)·용도·재산 유형·처분 방식·결과 · 건수와 금액 합계", "온비드_입찰결과_집계", "15157252"),
}
for _rel, (_o, _s, _sc, _n, _pk) in _KAMCO.items():
    INFO[_rel] = (_o, _s, _sc, _n)
    GROUP[_rel] = ("부동산", LIC_PORTAL)
    PAGE_OF[_rel] = "#realty/auction"
_HPI = {"DT_30404_C012": "유형별 매매가격지수(월간, 2026.6=100, 지금 지역 구분)", "DT_40803_N0001": "유형별 매매가격지수(월간, 2003년 11월~2025년 3월 계열, 2021.6=100)",
        "DT_30404_B012": "유형별 매매가격지수(월간, 2026.1=100 계열)", "DT_30404_A012": "유형별 매매가격지수(월간, 2021.6=100, 2026년 1월까지 계열)",
        "DT_1YL20163E": "아파트 매매가격지수(시도/시/군/구, 지역통계 재수록)"}
for _tb, _d in _HPI.items():
    _rel = "data/raw/place/kosis_hpi_%s.csv.gz" % _tb
    INFO[_rel] = ("한국부동산원", "전국주택가격동향조사 " + _d, "전국·시도·시군구 · 종합·아파트·연립다세대·단독주택 · 국가통계포털 원자료(한 줄에 값 하나)", "한국부동산원_매매가격지수_" + _tb)
    GROUP[_rel] = ("부동산", LIC_KOSIS)
    URLS[_rel] = kosis_url(_tb, "101" if _tb.startswith("DT_1YL") else "408")
    PAGE_OF[_rel] = "land/"
for _rel, _v in _KAMCO.items():
    URLS[_rel] = portal(_v[4], "openapi" if "/onbid/" in _rel else "fileData")
PAGE_NAME.update({"#realty/auction": "공매(온비드)", "land/": "부동산 지도"})


def _kamco_period(rel):
    """온비드 파일의 기간(첫 열이 연도가 아닌 표): 연월·연도 칸에서 찾는다."""
    import re as _re
    try:
        with gzip.open(ROOT / rel, "rt", encoding="utf-8-sig", newline="") as f:
            r = csv.reader(f)
            head = next(r, [])
            ix = next((i for i, h in enumerate(head) if h in ("년월", "연월", "연도", "inqPerd_q", "cltrBidBgngDt")), None)
            vals = sorted({_re.sub(r"\D", "", row[ix])[:6] for row in r if ix is not None and ix < len(row) and _re.sub(r"\D", "", row[ix])[:4].isdigit()})
    except OSError:
        return ""
    vals = [v for v in vals if v[:4] < "2900"]
    if not vals:
        return ""
    f = lambda v: v[:4] + "년" + (" %d월" % int(v[4:6]) if len(v) >= 6 else "")  # noqa: E731
    return f(vals[0]) + ("~" + f(vals[-1]) if vals[-1] != vals[0] else "")


for _rel in _KAMCO:
    if (ROOT / _rel).exists():
        FIXED[_rel] = "입찰 일정 " + _kamco_period(_rel) if _rel.endswith("items.csv.gz") else _kamco_period(_rel)


def onbid_win_files():
    """입찰 결과 가운데 낙찰된 회차(해마다 한 파일): 한 줄로 묶어 연도별로 받게 한다."""
    parts = sorted(str(p.relative_to(ROOT)) for p in (ROOT / "data" / "raw" / "place" / "onbid").glob("win_[0-9][0-9][0-9][0-9].csv.gz"))
    if not parts:
        return []
    rows, cols = 0, 0
    for rel in parts:
        n, head, _ = period(ROOT / rel)
        rows += n
        cols = max(cols, len(head))
    ys = [rel[-11:-7] for rel in parts]
    return [{"path": parts[-1], "parts": parts, "org": "한국자산관리공사", "stat": "차세대 온비드 물건 입찰결과(오픈API, 낙찰된 회차)",
             "scope": "전국 · 부동산 공매에서 낙찰된 회차 한 줄씩 · 항목 이름 그대로(물건명 주소는 공고 그대로)", "period": "%s~%s년" % (ys[0], ys[-1]) if ys[0] != ys[-1] else ys[0] + "년",
             "rows": rows, "cols": cols, "bytes": sum((ROOT / r).stat().st_size for r in parts), "name": "온비드_낙찰_회차", "grp": "부동산", "lic": LIC_PORTAL,
             "url": portal("15157252", "openapi"), "page": "#realty/auction", "page_name": "공매(온비드)", "sub": "공매"}]


# 분양·임대 공고(scripts/fetch_bunyang.py): 청약홈·LH 오픈API 원자료를 기능 묶음마다 한 줄(여러 파일은 한 CSV로 이어 받음)
BUN_SETS = [
    ("청약홈 분양정보(APT·오피스텔/도시형/민간임대·무순위/잔여세대·공공지원 민간임대·임의공급)", ["ch_apt", "ch_urbty", "ch_remndr", "ch_pvtrent", "ch_opt"], "15098547",
     "전국 · 모집공고일 최근 400일 공고 · 공고 한 건이 한 줄 · 항목 이름 그대로(기능마다 항목이 다른 칸은 비움)", "청약홈_분양정보"),
    ("청약홈 분양정보 주택형별 상세", ["ch_apt_mdl", "ch_urbty_mdl", "ch_remndr_mdl", "ch_pvtrent_mdl", "ch_opt_mdl"], "15098547",
     "위 공고의 주택형 한 줄씩 · 공급면적·세대수·공급금액(분양최고금액, 만 원) · 항목 이름 그대로", "청약홈_주택형별_상세"),
    ("청약홈 청약접수 경쟁률·당첨가점·특별공급 신청현황", ["ch_apt_cmpet", "ch_urbty_cmpet", "ch_remndr_cmpet", "ch_canc_cmpet", "ch_pvtrent_cmpet", "ch_opt_cmpet", "ch_apt_score", "ch_apt_spsply"], "15098905",
     "위 공고 가운데 공개된 것 · 주택형·순위·거주지역별 접수건수·경쟁률, 당첨가점, 특별공급 유형별 접수건수 · 항목 이름 그대로", "청약홈_경쟁률_가점_특별공급"),
    ("LH 분양임대공고문", ["lh_list"], "15058530", "전국 · 게시일 최근 400일 공고와 그 전 공고 가운데 마감 전·진행 중인 것 · 토지·분양주택·임대주택·주거복지·상가·신혼희망타운 · 항목 이름 그대로", "LH_분양임대공고"),
    ("LH 분양임대공고별 상세정보", ["lh_dtl"], "15057999", "진행 중인 공고 · 공급 일정·단지·접수처·첨부파일 등 데이터셋마다 줄(첫 열에 공고 열쇠·데이터셋 이름) · 항목 이름 그대로", "LH_공고별_상세정보"),
    ("LH 분양임대공고별 공급정보", ["lh_spl"], "15056765", "진행 중인 공고 · 주택형·세대수·분양가·임대보증금·월임대료, 필지·면적·공급(예정)가격 · 항목 이름 그대로", "LH_공고별_공급정보"),
]


def bunyang_files():
    d = ROOT / "data" / "raw" / "place" / "bunyang"
    out = []
    for stat, names, pk, scope, nm in BUN_SETS:
        parts = [str((d / (x + ".csv.gz")).relative_to(ROOT)) for x in names if (d / (x + ".csv.gz")).exists()]
        rows, cols = 0, set()
        for rel in parts:
            n, head, _ = period(ROOT / rel)
            rows += n
            cols.update(head)
        if not parts or not rows:
            continue
        try:
            got = (json.loads((d / "log.json").read_text(encoding="utf-8")).get("run") or "")[:10]
        except (OSError, ValueError):
            got = ""
        org = "한국부동산원" if pk in ("15098547", "15098905") else "한국토지주택공사"
        out.append({"path": parts[0], "parts": parts if len(parts) > 1 else None, "org": org, "stat": stat, "scope": scope, "period": (got + " 받음") if got else "",
                    "rows": rows, "cols": len(cols), "bytes": sum((ROOT / r).stat().st_size for r in parts), "name": nm, "grp": "부동산", "lic": LIC_PORTAL,
                    "url": portal(pk, "openapi"), "page": "#realty/bunyang", "page_name": "분양·임대 공고", "sub": "분양·임대"})
        if not out[-1]["parts"]:
            del out[-1]["parts"]
    return out


# 국토교통부 부동산 실거래가: 원자료는 GitHub Release "rtms-raw" 자산(유형_연도.csv.gz, 큰 해는 시도별) — 목록은 data/rtms/release.json
RTMS = {  # 유형: (공공데이터포털 자료 이름, 자료 번호, 내려받을 때 붙일 이름)
    "apt": ("아파트 매매 실거래가 상세 자료", "15126468", "국토교통부_아파트매매_실거래가_전국"),
    "apt_silv": ("아파트 분양권전매 실거래가 자료", "15126471", "국토교통부_아파트분양권전매_실거래가_전국"),
    "apt_rent": ("아파트 전월세 실거래가 자료", "15126474", "국토교통부_아파트전월세_실거래가_전국"),
    "rh": ("연립다세대 매매 실거래가 자료", "15126467", "국토교통부_연립다세대매매_실거래가_전국"),
    "rh_rent": ("연립다세대 전월세 실거래가 자료", "15126473", "국토교통부_연립다세대전월세_실거래가_전국"),
    "sh": ("단독/다가구 매매 실거래가 자료", "15126465", "국토교통부_단독다가구매매_실거래가_전국"),
    "sh_rent": ("단독/다가구 전월세 실거래가 자료", "15126472", "국토교통부_단독다가구전월세_실거래가_전국"),
    "offi": ("오피스텔 매매 실거래가 자료", "15126464", "국토교통부_오피스텔매매_실거래가_전국"),
    "offi_rent": ("오피스텔 전월세 실거래가 자료", "15126475", "국토교통부_오피스텔전월세_실거래가_전국"),
    "land": ("토지 매매 실거래가 자료", "15126466", "국토교통부_토지매매_실거래가_전국"),
    "nrg": ("상업업무용 부동산 매매 실거래가 자료", "15126463", "국토교통부_상업업무용매매_실거래가_전국"),
    "indu": ("공장 및 창고 등 부동산 매매 실거래가 자료", "15126470", "국토교통부_공장창고매매_실거래가_전국"),
}
RTMS_URLS = {t: "https://www.data.go.kr/data/%s/openapi.do" % v[1] for t, v in RTMS.items()}
RT_TAB = {"apt": "apt", "apt_silv": "apt", "apt_rent": "rent", "rh_rent": "rent", "sh_rent": "rent", "offi_rent": "rent",
          "rh": "house", "sh": "house", "land": "land", "offi": "etc", "nrg": "etc", "indu": "etc"}  # 부동산 실거래 화면 탭


def rtms_files():
    """data/rtms/manifest.json(집계 때 만든 원자료 정보)과 data/rtms/release.json(Release 자산 목록) → 내려받기 표의 줄. 자산은 GitHub 에서 바로 받는다."""
    try:
        m = json.loads((ROOT / "data" / "rtms" / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    try:
        rel = json.loads((ROOT / "data" / "rtms" / "release.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        rel = m.get("release") or {}
    assets = rel.get("assets") or []
    page = "https://github.com/%s/releases/tag/%s" % (rel.get("repo") or "gbtpjh0816-ops/gbtpjh0816-ops.github.io", rel.get("tag") or "rtms-raw")
    out = []
    for t, (stat, _, name) in RTMS.items():
        e = (m.get("types") or {}).get(t)
        mine = [a for a in assets if a["name"].startswith(t + "_") and a["name"][len(t) + 1:len(t) + 5].isdigit()]
        if not e or not e.get("rows") or not mine:
            continue
        a, b = e.get("first") or "", e.get("last") or ""
        per = ("%s년 %d월~%s년 %d월" % (a[:4], int(a[4:6]), b[:4], int(b[4:6]))) if len(a) == 6 and len(b) == 6 else ""
        links = []
        for x in mine:
            lab = x["name"][len(t) + 1:-len(".csv.gz")].replace("_", " · 시도 ")
            links.append([lab, x["url"], x.get("bytes") or 0])
        out.append({"path": "", "release": page, "links": links, "org": "국토교통부", "stat": stat,
                    "scope": "전국 시군구 · 거래 한 건이 한 줄 · 공공데이터포털 API 항목을 받은 그대로(영문 항목 이름, 맨 앞에 조회 지역 코드·계약 연월을 붙임"
                             + (")" if t.endswith("_rent") else ", 해제 거래 포함)"),
                    "period": per + " 계약분" if per else "", "rows": e["rows"], "cols": e.get("cols", 0),
                    "bytes": sum(x[2] for x in links), "name": name.replace("_대구경북", "_전국"), "grp": "부동산", "lic": LIC_PORTAL,
                    "url": RTMS_URLS[t], "big": True, "sub": "전월세" if t.endswith("_rent") else "매매",
                    "page": "#realty/" + RT_TAB[t], "page_name": "부동산 실거래"})
    return out


def poi_files():
    """생활 인프라 위치 자료(data/poi/index.json, tools/poi/build.py) → 분류마다 한 줄(data/raw/poi/<분류>.csv.gz)."""
    try:
        idx = json.loads((ROOT / "data" / "poi" / "index.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    out = []
    for cat, c in (idx.get("cats") or {}).items():
        rel = "data/raw/poi/%s.csv.gz" % cat
        p = ROOT / rel
        if not p.exists() or not c.get("n"):
            continue
        src = c.get("src") or ""
        org = src.split(", ", 1)[0] if ", " in src else ""
        stat = src.split(", ", 1)[1] if ", " in src else src
        stat = stat.replace("(공공데이터포털)", "").strip()
        with open_text(p) as f:
            head = next(csv.reader(f), [])
        n_sgg = sum(1 for v in (idx.get("sgg") or {}).values() if v.get(cat))
        ext = [h for h in head if h not in ("이름", "위도", "경도", "구분", "주소", "시군구코드", "시도", "시군구")]
        out.append({"path": rel, "org": org or "공공데이터포털", "stat": "%s 위치(%s)" % (c["name"], stat), "grp": "생활 인프라", "lic": LIC_PORTAL,
                    "scope": "전국 %d개 시군구 · %s %s곳 · 이름·위도·경도(WGS84)·구분·주소%s·시군구코드" % (n_sgg, c["name"], format(c["n"], ","), ("·" + "·".join(ext)) if ext else ""),
                    "period": ("%s 기준" % c["asof"]) if c.get("asof") else "", "rows": c["n"], "cols": len(head), "bytes": p.stat().st_size,
                    "name": "생활인프라_" + c["name"].replace("·", "_").replace(" ", ""), "url": c.get("portal") or "", "sub": c.get("group") or "기타",
                    "page": "land/", "page_name": "부동산 지도"})
    return out


def ecos_export():
    """한국은행 자료(econ.json)를 한 줄에 값 하나인 표로 풀어 내려받기용으로 만든다(값은 받은 그대로)."""
    src = ROOT / "data" / "ecos" / "econ.json"
    if not src.exists():
        return
    d = json.loads(src.read_text(encoding="utf-8"))
    buf = io.StringIO(); w = csv.writer(buf)
    w.writerow(["시점", "구분", "지표", "단위", "통계표", "지역", "값"])
    rows = []
    for k, s in (d.get("nat") or {}).items():
        for t, v in zip(s["t"], s["v"]):
            rows.append([t, "전국(월)", s["name"], s.get("unit") or "", s.get("stat", ""), "전국", v])
    for grp, label in (("reg", "지역(월)"), ("ann", "지역(연)")):
        for k, s in (d.get(grp) or {}).items():
            for r, ser in (s.get("regions") or {}).items():
                for t, v in zip(ser["t"], ser["v"]):
                    rows.append([t, label, s["name"], s.get("unit") or "", s.get("stat", ""), r, v])
    rows.sort(key=lambda r: (r[1], r[2], r[5], r[0]))
    w.writerows(rows)
    with io.TextIOWrapper(gzip.GzipFile(ROOT / "data" / "ecos" / "econ_long.csv.gz", "wb", compresslevel=9, mtime=0), encoding="utf-8", newline="") as f:  # mtime=0: 내용이 같으면 같은 파일
        f.write(buf.getvalue())


def nps_export():
    """국민연금 가입 사업장 요약(data/nps)을 내려받기용 표로 푼다. 법인만 싣고 개인사업장 이름은 원래부터 없다."""
    src = ROOT / "data" / "nps" / "summary.json"
    if not src.exists():
        return
    d = json.loads(src.read_text(encoding="utf-8"))
    ym = (d.get("meta") or {}).get("ym", "")
    out = ROOT / "data" / "raw" / "nps"; out.mkdir(parents=True, exist_ok=True)
    def split(k):
        return ("전국", "") if k == "전국" else tuple((k.split("|") + [""])[:2])
    def write(name, head, rows):
        buf = io.StringIO(); w = csv.writer(buf); w.writerow(head); w.writerows(rows)
        with io.TextIOWrapper(gzip.GzipFile(out / name, "wb", compresslevel=9, mtime=0), encoding="utf-8", newline="") as f:
            f.write(buf.getvalue())
    R = d.get("regions") or {}
    keys = sorted(R, key=lambda k: (k != "전국", split(k)[0], split(k)[1]))
    write("nps_region.csv.gz", ["기준월", "시도", "시군구", "사업장수", "법인 사업장수", "가입자수", "이달 신규 가입자", "이달 자격 상실자"],
          [[ym, *split(k), R[k]["n"], R[k]["corp"], R[k]["emp"], R[k]["new"], R[k]["lost"]] for k in keys])
    rows = []
    for k in keys:
        for i, (iname, emp, n) in enumerate(R[k].get("ind") or []):
            rows.append([ym, *split(k), i + 1, " ".join(iname.split()), n, emp])
    write("nps_region_industry.csv.gz", ["기준월", "시도", "시군구", "가입자 순위", "업종(원자료 업종명, 보정 반영)", "사업장수", "가입자수"], rows)
    idx = json.loads((ROOT / "data" / "nps" / "companies-index.json").read_text(encoding="utf-8"))
    rows = []
    for key, fn in sorted(idx.items()):
        sido, sgg = (key.split("|") + [""])[:2]
        p = ROOT / "data" / "nps" / "companies" / fn
        if not p.exists():
            continue
        for x in json.loads(p.read_text(encoding="utf-8")):
            rows.append([ym, sido, sgg, x[0], x[1], x[2], x[3], x[4], x[5], x[6] if len(x) > 6 else ""])
    write("nps_corp_list.csv.gz", ["기준월", "시도", "시군구", "회사명", "업종(보정 반영)", "가입자수", "이달 신규", "이달 상실", "가입 연도", "원자료 업종(보정한 경우)"], rows)


def open_text(p):
    if p.suffix == ".gz":
        return io.TextIOWrapper(gzip.open(p), encoding="utf-8", newline="")
    return open(p, encoding="utf-8-sig", newline="")


def period(p):
    """첫 열이 연도인 긴 표면 연도 범위를, 아니면 빈 값을 돌려준다."""
    with open_text(p) as f:
        r = csv.reader(f)
        head = next(r, [])
        n, lo, hi = 0, None, None
        yi = 0 if head and head[0] in ("연도", "year", "PRD_DE", "시점", "받은달", "조사월", "요청 공시연도") else None
        for row in r:
            n += 1
            if yi is not None and row and row[yi][:4].isdigit():
                y = int(row[yi][:4]); lo = y if lo is None else min(lo, y); hi = y if hi is None else max(hi, y)
    return n, head, (f"{lo}~{hi}년" if lo is not None and lo != hi else f"{lo}년" if lo is not None else "")


def _date(rel, *keys):
    """자료 파일 안에 적힌 '묶은 날'(없으면 None)."""
    p = ROOT / rel
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    for k in keys:
        d = d.get(k) if isinstance(d, dict) else None
    return str(d)[:10] if d else None


def poi_names():
    """생활 인프라 분류 이름(data/poi/index.json 순서). 자료가 아직 없으면 받을 분류의 대표 이름."""
    try:
        cats = json.loads((ROOT / "data" / "poi" / "index.json").read_text(encoding="utf-8")).get("cats") or {}
        names = [c["name"] for c in cats.values() if c.get("n")]
    except (OSError, ValueError, KeyError):
        names = []
    return ", ".join(names) if names else "역, 버스정류장, 학교, 병의원, 약국, 음식점, 카페, 편의점, 공원 등"


def updates():
    """자료 출처 화면의 '갱신 주기' 표: 무엇을, 언제 다시 받는지와 마지막으로 반영한 날."""
    sanhak = _date("data/raw/place/log_sanhak.json", "finished") if _date("data/raw/place/log_sanhak.json", "ok") else None
    nps = _date("data/region/index.json", "nps", "ym")
    rt = _date("data/rtms/fetch_log.json", "finished")
    A, M = "자동", "수동"
    return [
        {"what": "산업·사업체·고용 통계(국가통계포털), 시도별 수출입(관세청), 산업단지 현황(한국산업단지공단)", "how": A, "cycle": "매월 2일·16일", "last": _date("data/region/index.json", "built")},
        {"what": "증시·환율·금리 일별 지표(한국은행 경제통계시스템: 코스피·코스닥 지수, 거래대금, 외국인 순매수, 환율, 시장금리, 기준금리)", "how": A, "cycle": "평일 하루 네 번(08시 35분·13시 41분·15시 41분·19시 37분) 확인해 한국은행이 공표한 새 자료를 반영(주가지수는 다음 날 아침)", "last": _date("data/market/daily.json", "meta", "built")},
        {"what": "물가·금리·환율·주가·국제 원자재·경기·지역 금융(한국은행 경제통계시스템)", "how": A, "cycle": "평일 매일 아침(새 달 자료가 공표된 다음 날)", "last": _date("data/ecos/econ.json", "meta", "built")},
        {"what": "지역 물가: 시도별 소비자물가지수(국가통계포털)·경상북도 밥상물가(공공데이터포털·물가정보 누리집)", "how": A, "cycle": "매월 3일·10일", "last": _date("data/ecos/prices_region.json", "meta", "built")},
        {"what": "인구·이동·출생·고용·지역소멸 지표(국가통계포털)", "how": A, "cycle": "매월 3일·10일", "last": _date("data/pop/pop.json", "meta", "built")},
        {"what": "산업테마·식품 가치사슬(국가통계포털·관세청)", "how": A, "cycle": "매월 3일·10일", "last": _date("data/theme/themes.json", "meta", "built")},
        {"what": "폐업·고용 감소 법인(국민연금공단)", "how": A, "cycle": "매월 26일·6일", "last": _date("data/raw/place/log_nps_closed.json", "finished")},
        {"what": "산학연: 연구소기업·벤처·이노비즈·창업보육·연구개발특구·출연연(공공데이터포털)", "how": A, "cycle": "매월 3일·10일", "last": sanhak},
        {"what": "대학·산학협력: 대학알리미 학교 목록·지역별 공시 통계·산학협력 학교별 공시(한국대학교육협의회, 공공데이터포털 오픈API)", "how": A, "cycle": "매월 4일(학교별 값은 아직 받지 않은 이전 공시연도부터 하루 호출 한도 안에서 채우고, 남는 한도로 가장 최근 공시연도를 다시 받음)", "last": _date("data/raw/place/log_uni.json", "finished") if _date("data/raw/place/log_uni.json", "ok") else None},
        {"what": "부동산 경기지표: 주택가격동향·지가·부동산거래·상업용 임대동향(한국부동산원), 미분양·주택건설실적(국토교통부), 주택 금융·전망(한국은행)", "how": A, "cycle": "매주 월·목요일", "last": _date("data/raw/rmarket/log.json", "finished")},
        {"what": "부동산 실거래가 12종(국토교통부, 전국 시군구)", "how": A, "cycle": ("가장 최근 달부터 거꾸로 받아 전체 기간을 다 받을 때까지 매일, 그 뒤 매주 월요일(최근 4개월 다시 받기)" if rt else "첫 자료는 국토교통부 서버에 인증키가 반영되는 대로(매시 확인) 가장 최근 달부터 받기 시작, 전체 기간을 다 받을 때까지 매일, 그 뒤 매주 월요일"), "last": rt},
        {"what": "공매(한국자산관리공사 온비드): 진행 중인 부동산 물건·입찰 결과·입찰 통계(오픈API), 지역별·용도별 통계(파일)", "how": A, "cycle": "매일(입찰 결과·통계), 매주 월요일(물건 목록 전체·통계 파일)", "last": _date("data/rtms/auction.json", "built")},
        {"what": "분양·임대 공고: 청약홈 분양정보·경쟁률(한국부동산원), 분양·임대 공고문·상세·공급정보(한국토지주택공사), 공공데이터포털 오픈API", "how": A, "cycle": "매일 06시 40분", "last": _date("data/rtms/bunyang.json", "built")},
        {"what": "아파트 매매가격지수(한국부동산원 전국주택가격동향조사, 국가통계포털)", "how": A, "cycle": "매월 3일·10일", "last": _date("data/rtms/hpi.json", "built")},
        {"what": "생활 인프라 위치: %s(공공데이터포털 파일·표준데이터)" % poi_names(), "how": A,
         "cycle": "매월 7일(원자료는 기관마다 분기·반기·수시로 바뀜)", "last": _date("data/poi/index.json", "built")},
        {"what": "국민연금 가입 사업장 업종·지역·법인 목록(국민연금공단)", "how": A, "cycle": "매월 26일·6일(공단이 달마다 20일 무렵 앞달 자료 공개)", "last": (nps.replace("-", "년 ") + "월 자료") if nps else None},
        {"what": "상장 종목 시세와 업종·5극3특 권역·시군구 지수, 기간 조회용 일별 종가(금융위원회 주식시세정보, 원자료 한국거래소)", "how": A, "cycle": "평일 13시 41분·15시 41분(전 영업일 종가, 금융위원회 공표 뒤)", "last": _date("data/market/stocks.json", "meta", "built")},
        {"what": "상장기업 재무·배당(금융위원회 기업 재무정보 요약재무제표·주식배당정보·주식발행정보)", "how": A, "cycle": "매주 일요일 06시 17분", "last": _date("data/market/fin.json", "meta", "built")},
        {"what": "상장기업 업종·본사 소재지(금융감독원 전자공시 기업개황)", "how": M, "cycle": "수시 반영", "last": "2026년 11월 자료"},
        {"what": "전국 등록공장 현황(한국산업단지공단)", "how": M, "cycle": "공단이 해마다 내는 파일을 확인해 반영", "last": "2024년 12월 31일 기준"},
    ]


RM_TAB = [("price", ("DT_30404_", "DT_40803_")), ("land", ("DT_PLCAHTUSE",)), ("deal", ("DT_408_2006_",)), ("supply", ("DT_MLTM_",)), ("commercial", ("DT_40801_",))]


def rmarket_files():
    """부동산 경기지표(tools/rmarket): 국가통계포털 원자료 표마다 한 줄, 한국은행 계열은 한 파일."""
    out, d = [], ROOT / "data" / "raw" / "rmarket"
    if not d.exists():
        return out
    for p in sorted(d.glob("kosis_*_meta.json")):
        try:
            m = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        g = p.with_name(p.name.replace("_meta.json", ".csv.gz"))
        if not g.exists():
            continue
        n, head, per = period(g)
        if n < 1:
            continue
        org = {"408": "한국부동산원", "116": "국토교통부"}.get(m.get("org"), "국가통계포털")
        tab = next((t for t, pre in RM_TAB if m["tbl"].startswith(pre)), "")
        rng = m.get("range") or ["", ""]
        if m.get("prd") == "M" and len(rng[0]) == 6:
            per = "%s년 %d월~%s년 %d월" % (rng[0][:4], int(rng[0][4:]), rng[1][:4], int(rng[1][4:]))
        elif m.get("prd") == "Q" and len(rng[0]) == 6:
            per = "%s년 %d분기~%s년 %d분기" % (rng[0][:4], int(rng[0][4:]), rng[1][:4], int(rng[1][4:]))
        objs = " · ".join("%s %d개" % (o[1], o[2]) for o in m.get("objs") or [])
        out.append({"path": str(g.relative_to(ROOT)), "org": org, "stat": m.get("tbl_nm") or m.get("desc"), "scope": "통계표 " + m["tbl"] + " · " + objs + " · 국가통계포털 원자료(한 줄에 값 하나)",
                    "period": per, "rows": n, "cols": len(head), "bytes": g.stat().st_size, "name": "국가통계포털_" + g.name[len("kosis_"):-len(".csv.gz")], "grp": "부동산", "lic": LIC_KOSIS,
                    "url": kosis_url(m["tbl"], m.get("org")), "page": "#rmarket/" + tab if tab else "#rmarket", "page_name": "부동산 경기지표", "sub": "부동산 경기지표"})
    e = d / "ecos_long.csv.gz"
    if e.exists():
        n, head, per = period(e)
        out.append({"path": str(e.relative_to(ROOT)), "org": "한국은행", "stat": "경제통계시스템(ECOS) 주택담보대출 금리·주택관련대출 잔액·주택가격전망CSI", "scope": "전국·시도(권역) 월별 · 받은 값 그대로(한 줄에 값 하나)",
                    "period": per, "rows": n, "cols": len(head), "bytes": e.stat().st_size, "name": "한국은행_부동산금융", "grp": "부동산", "lic": LIC_BOK, "url": "https://ecos.bok.or.kr/",
                    "page": "#rmarket/finance", "page_name": "부동산 경기지표", "sub": "부동산 경기지표"})
    return out


def main():
    ecos_export()
    nps_export()
    kosis_auto()
    files = []
    for rel, (org, stat, scope, name) in INFO.items():
        p = ROOT / rel
        if not p.exists():
            continue
        n, head, per = period(p)
        if n < 1:
            continue
        grp, lic = GROUP.get(rel, ("기타", "각 기관의 이용 조건"))
        pg = PAGE_OF.get(rel) or PAGE.get(grp, "")
        files.append({"path": rel, "org": org, "stat": stat, "scope": scope, "period": per or FIXED.get(rel, ""), "rows": n,
                      "cols": len(head), "bytes": p.stat().st_size, "name": name, "grp": grp, "lic": lic,
                      "url": url_of(rel), "page": pg, "page_name": PAGE_NAME.get(pg, ""), "sub": sub_of(grp, stat, scope)})
    files.extend(rtms_files())
    files.extend(rmarket_files())
    files.extend(onbid_win_files())
    files.extend(bunyang_files())
    files.extend(poi_files())
    ORDER = ["산업·사업체", "고용", "인구·지역", "입지·산업단지", "부동산", "생활 인프라", "무역", "물가·금융·경기", "농림수산·식품", "산학연", "기타"]
    files.sort(key=lambda f: (ORDER.index(f["grp"]) if f["grp"] in ORDER else 99, f["org"], f["stat"]))
    out = {"built": datetime.now(timezone.utc).isoformat()[:10], "files": files, "updates": updates()}
    try:  # 내용이 같으면 날짜만 바뀐 파일을 다시 쓰지 않는다(자동 갱신 때 쓸데없는 커밋이 생기지 않게)
        prev = json.loads(OUT.read_text(encoding="utf-8"))
        if prev.get("files") == out["files"] and prev.get("updates") == out["updates"]:
            out["built"] = prev.get("built", out["built"])
    except (OSError, ValueError):
        pass
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"raw-files.json: {len(files)} files")


if __name__ == "__main__":
    main()
