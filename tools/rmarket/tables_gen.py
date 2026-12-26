"""tools/rmarket/tables.json 의 받을 표 목록(kosis·ecos)을 다시 쓴다(sets 는 그대로 둔다). 실행: python3 tools/rmarket/tables_gen.py

표 ID와 분류 코드는 국가통계포털·한국은행 목록(MODE=probe 결과 data/raw/rmarket/probe.json)에서 확인한 것만 쓴다."""
import json
from pathlib import Path

P = Path(__file__).resolve().parent / "tables.json"
K = []


def k(org, tbl, prd, desc, only=None, key=None):
    d = {"org": org, "tbl": tbl, "prd": prd, "desc": desc}
    if only:
        d["only"] = only
    if key:
        d["key"] = key
    K.append(d)


# 가격(한국부동산원 전국주택가격동향조사): 지금 표본(2021년 6월~)과 이전 표본의 긴 계열
k("408", "DT_30404_C012", "M", "유형별 매매가격지수")
k("408", "DT_30404_C013", "M", "유형별 전세가격지수")
k("408", "DT_30404_C001", "M", "유형별 월세통합가격지수")
k("408", "DT_40803_N0001", "M", "유형별 매매가격지수(이전 표본, 2003년 11월~2025년 3월)")
k("408", "DT_40803_N0002", "M", "유형별 전세가격지수(이전 표본, 2003년 11월~2025년 3월)")
k("408", "DT_30404_N0001", "M", "유형별 월세통합가격지수(이전 표본, 2015년 6월~2025년 3월)")
# 지가(한국부동산원 지가변동률조사)
k("408", "DT_PLCAHTUSE", "M", "시군구별 지가변동률(평균)", {"13101890822USE": ["1310289082201"]}, "DT_PLCAHTUSE_M")
k("408", "DT_PLCAHTUSE", "M", "전국·시도 용도지역별·이용상황별 지가변동률", {"13101890822REGN": "@top"}, "DT_PLCAHTUSE_M_use")
k("408", "DT_PLCAHTUSE", "Q", "시군구별 지가변동률(평균, 1987~2004년 분기)", {"13101890822USE": ["1310289082201"]}, "DT_PLCAHTUSE_Q")
# 거래(한국부동산원 부동산거래현황)
k("408", "DT_408_2006_S0057", "M", "행정구역별 주택매매거래현황")
k("408", "DT_408_2006_S0064", "M", "행정구역별 아파트매매거래현황")
k("408", "DT_408_2006_S0061", "M", "주택유형별 주택매매거래현황(전국·시도)", {"13101114445A": "@top"})
k("408", "DT_408_2006_S0058", "M", "매입자거주지별 주택매매거래현황(전국·시도)", {"13101114442A": "@top"})
k("408", "DT_408_2006_S0065", "M", "매입자거주지별 아파트매매거래현황(전국·시도)", {"13101114449A": "@top"})
k("408", "DT_408_2006_S0003", "M", "행정구역별 토지거래현황")
k("408", "DT_408_2006_S0016", "M", "행정구역별 순수토지거래현황")
k("408", "DT_408_2006_S0028", "M", "행정구역별 건축물거래현황")
k("408", "DT_408_2006_S0005", "M", "지목별 토지거래현황(전국·시도)", {"13101114391A": "@top"})
k("408", "DT_408_2006_S0004", "M", "용도지역별 토지거래현황(전국·시도)", {"13101114390A": "@top"})
k("408", "DT_408_2006_S0035", "M", "건물용도별 건축물거래현황(전국·시도)", {"13101114421A": "@top"})
# 공급(국토교통부 미분양주택현황·주택건설실적)
k("116", "DT_MLTM_2082", "M", "시·군·구별 미분양현황")
k("116", "DT_MLTM_5328", "M", "공사완료후 미분양현황(시군구, 부문·규모 계)", {"13101871088C": ["13102871088C.0001"], "13101871088D": ["13102871088D.0001"]}, "DT_MLTM_5328_M")
k("116", "DT_MLTM_5328", "M", "공사완료후 미분양현황(시도, 부문·규모별)", {"13101871088B": ["13102871088B.0001", "13102871088B.0002"]}, "DT_MLTM_5328_M_size")
k("116", "DT_MLTM_2080", "M", "규모별 미분양현황")
k("116", "DT_MLTM_1946", "M", "부문별 주택건설 인허가실적(월별 누계)", {"13101871089A": ["13102871089A.0001"]})
k("116", "DT_MLTM_5386", "M", "주택건설 착공실적(월계)", {"13101766971A": ["13102766971A.0001"]})
k("116", "DT_MLTM_5372", "M", "주택건설 준공실적(월계)", {"13101766972A": ["13102766972A.0001"]})
k("116", "DT_MLTM_5557", "M", "주택건설 분양실적(공동주택)", {"13101133605C": ["13102133605C.0001"]})
# 상업용(한국부동산원 상업용부동산 임대동향조사, 분기): 표본 개편마다 표가 나뉘어 있어 모두 받아 잇는다(공실률·수익률)
V = ["", "_01", "_02", "_03", "_04", "_05", "_06"]
for code, nm in [("N120201", "오피스 공실률"), ("N220201", "중대형 상가 공실률"), ("N420201", "소규모 상가 공실률"),
                 ("N1301", "오피스 수익률(종합)"), ("N2301", "중대형 상가 수익률(종합)"), ("N4301", "소규모 상가 수익률(종합)"), ("N3301", "집합 상가 수익률(종합)")]:
    for v in V:
        k("408", "DT_40801_" + code + v, "Q", "상권별 " + nm)
for v in ["_05", "_06"]:
    k("408", "DT_40801_N320201" + v, "Q", "상권별 집합 상가 공실률")
for code, nm in [("N1201_06", "오피스 임대가격지수"), ("N2201_06", "중대형 상가 임대가격지수"), ("N4201_06", "소규모 상가 임대가격지수"), ("N3201_06", "집합 상가 임대가격지수")]:
    k("408", "DT_40801_" + code, "Q", "상권별 " + nm)
E = [
    {"key": "mrate", "name": "예금은행 주택담보대출 금리(신규취급액 기준)", "stat": "121Y006", "cyc": "M", "codes": ["BECBLA0302"]},
    {"key": "hloan_all", "name": "예금취급기관 주택관련대출 잔액", "stat": "151Y005", "cyc": "M", "codes": ["11100A0"]},
    {"key": "hloan", "name": "예금은행 지역별 주택관련대출 잔액", "stat": "151Y003", "cyc": "M", "codes": ["11110A0", "{R}"], "regions": "지역코드"},
    {"key": "hpcsi", "name": "주택가격전망CSI(전국)", "stat": "511Y002", "cyc": "M", "codes": ["FMFB", "99988"]},
    {"key": "hpcsi_r", "name": "주택가격전망CSI(지역)", "stat": "511Y004", "cyc": "M", "codes": ["FMFB", "{R}"], "regions": "지역"},
]
# ── 화면 계열(SETS): 표·분류 고정값 → 계열 하나. nm 은 화면·검증에 쓰는 이름(분야를 통틀어 겹치지 않게) ──
sets = []
KAB, MOLIT, BOK = "한국부동산원", "국토교통부", "한국은행"
HP = "전국주택가격동향조사"
for dk, dn, tb, tbl_old in [("sale", "매매", "DT_30404_C012", "DT_40803_N0001"), ("jeon", "전세", "DT_30404_C013", "DT_40803_N0002"), ("rent", "월세통합", "DT_30404_C001", "DT_30404_N0001")]:
    for tk, tn, code in [("all", "주택종합", "00"), ("apt", "아파트", "01"), ("rh", "연립다세대", "02"), ("dt", "단독주택", "03")]:
        sets.append({"cat": "price", "id": dk + "_" + tk, "tbl": tb, "prd": "M", "reg": "C2", "fix": {"C1": code}, "nm": tn + " " + dn + "가격지수", "short": tn,
                     "u": "2026년 6월=100", "k": "index", "d": 1, "org": KAB, "stat": HP})
        sets.append({"cat": "price", "id": dk + "_" + tk + "_old", "tbl": tbl_old, "prd": "M", "reg": "C2", "fix": {"C1": code}, "nm": tn + " " + dn + "가격지수(이전 표본)", "short": tn,
                     "u": "2021년 6월=100", "k": "index", "d": 1, "org": KAB, "stat": HP, "hide": True})
LP = "지가변동률조사"
sets.append({"cat": "land", "id": "chg", "key": "DT_PLCAHTUSE_M", "tbl": "DT_PLCAHTUSE", "prd": "M", "reg": "C1", "nm": "지가변동률", "short": "지가변동률(월)", "u": "%", "uu": "%", "k": "rate", "d": 3, "org": KAB, "stat": LP})
sets.append({"cat": "land", "id": "chg_q", "key": "DT_PLCAHTUSE_Q", "tbl": "DT_PLCAHTUSE", "prd": "Q", "reg": "C1", "nm": "지가변동률(1987~2004년 분기)", "short": "1987~2004년 분기", "u": "%", "uu": "%", "k": "rate", "d": 3, "org": KAB, "stat": LP, "hide": True})
for i, nm in enumerate(["주거지역", "상업지역", "공업지역", "녹지지역", "관리지역", "농림지역", "자연환경보전지역", "보전관리지역", "생산관리지역", "계획관리지역", "전", "답", "주거용", "상업용", "임야", "공업용", "기타"]):
    sets.append({"cat": "land", "id": "use%d" % i, "key": "DT_PLCAHTUSE_M_use", "tbl": "DT_PLCAHTUSE", "prd": "M", "reg": "C1", "fix": {"C2_NM": nm}, "nm": nm + " 지가변동률", "short": nm, "u": "%", "uu": "%", "k": "rate", "d": 3, "org": KAB, "stat": LP, "hide": True, "grp": "use"})
DP = "부동산거래현황"
def deal(i, tbl, nm, item, u, extra=None, hide=False, short=None):
    d = {"cat": "deal", "id": i, "tbl": tbl, "prd": "M", "reg": "C1", "fix": {"ITM_NM": item}, "nm": nm, "short": short or nm, "u": u, "uu": u, "k": "amount", "d": 0, "org": KAB, "stat": DP}
    if extra:
        d["fix"].update(extra)
    if hide:
        d["hide"] = True
    sets.append(d)
deal("h_all", "DT_408_2006_S0057", "주택 매매거래량", "동(호)수", "동(호)", short="주택 매매")
deal("h_apt", "DT_408_2006_S0064", "아파트 매매거래량", "호수", "호", short="아파트 매매")
for i, nm in enumerate(["단독주택", "다가구주택", "다세대주택", "연립주택"]):
    deal("h_t%d" % i, "DT_408_2006_S0061", nm + " 매매거래량", "동(호)수", "동(호)", {"C2_NM": nm}, True)
for i, (nm, sh) in enumerate([("관할 시군구내", "같은 시군구 거주자"), ("관할 시도내", "같은 시도 다른 시군구 거주자"), ("관할 시도외 서울", "서울 거주자(다른 시도)"), ("관할 시도외 기타", "그 밖의 다른 시도 거주자")]):
    deal("h_b%d" % i, "DT_408_2006_S0058", "주택 매매거래량(매입자 " + sh + ")", "동(호)수", "동(호)", {"C2_NM": nm}, True, sh)
deal("l_n", "DT_408_2006_S0003", "토지 거래량", "필지", "필지", short="토지(필지)")
deal("l_a", "DT_408_2006_S0003", "토지 거래 면적", "면적", "천㎡", short="토지(면적)")
deal("pl_n", "DT_408_2006_S0016", "순수토지 거래량", "필지", "필지", short="순수토지")
deal("b_n", "DT_408_2006_S0028", "건축물 거래량", "동(호)수", "동(호)", short="건축물")
SP, UP = "미분양주택현황", "주택건설실적통계"
sets.append({"cat": "supply", "id": "unsold", "stock": True, "nat_econ": "unsold", "tbl": "DT_MLTM_2082", "prd": "M", "reg": "C1", "sgg_obj": "C2", "nm": "미분양주택", "short": "미분양주택", "u": "호", "uu": "호", "k": "amount", "d": 0, "org": MOLIT, "stat": SP})
sets.append({"cat": "supply", "id": "unsold_done", "stock": True, "key": "DT_MLTM_5328_M", "tbl": "DT_MLTM_5328", "prd": "M", "reg": "C1", "sgg_obj": "C2", "nm": "준공 후 미분양주택", "short": "준공 후 미분양", "u": "호", "uu": "호", "k": "amount", "d": 0, "org": MOLIT, "stat": SP})
sets.append({"cat": "supply", "id": "permit", "tbl": "DT_MLTM_1946", "prd": "M", "reg": "C3", "fix": {"C2": "13102871089B.0001"}, "ytd": True, "nm": "주택 인허가 실적", "short": "인허가", "u": "호", "uu": "호", "k": "amount", "d": 0, "org": MOLIT, "stat": UP, "note": "월별 누계를 화면이 달마다 나눔"})
sets.append({"cat": "supply", "id": "start", "tbl": "DT_MLTM_5386", "prd": "M", "reg": "C3", "fix": {"C2": "13102766971B.0001"}, "nm": "주택 착공 실적", "short": "착공", "u": "호", "uu": "호", "k": "amount", "d": 0, "org": MOLIT, "stat": UP})
sets.append({"cat": "supply", "id": "presale", "tbl": "DT_MLTM_5557", "prd": "M", "reg": "C2", "fix": {"ITM_NM": "합계"}, "nm": "공동주택 분양 실적", "short": "분양", "u": "호", "uu": "호", "k": "amount", "d": 0, "org": MOLIT, "stat": UP})
sets.append({"cat": "supply", "id": "done", "tbl": "DT_MLTM_5372", "prd": "M", "reg": "C3", "fix": {"C2": "13102766972B.0001"}, "nm": "주택 준공 실적", "short": "준공", "u": "호", "uu": "호", "k": "amount", "d": 0, "org": MOLIT, "stat": UP})
CP = "상업용부동산 임대동향조사"
VV = ["", "_01", "_02", "_03", "_04", "_05", "_06"]
for bk, bn, vac, ret, ridx in [("off", "오피스", "N120201", "N1301", "N1201_06"), ("mid", "중대형 상가", "N220201", "N2301", "N2201_06"), ("small", "소규모 상가", "N420201", "N4301", "N4201_06"), ("agg", "집합 상가", "N320201", "N3301", "N3201_06")]:
    vt = ["DT_40801_%s%s_Q" % (vac, v) for v in (VV if bk != "agg" else ["_05", "_06"])]
    sets.append({"cat": "commercial", "id": "vac_" + bk, "tbl": "DT_40801_" + vac, "tbls": vt, "prd": "Q", "reg": "C1", "raw_names": True, "nm": bn + " 공실률", "short": bn, "u": "%", "uu": "%", "k": "rate", "d": 1, "org": KAB, "stat": CP})
    sets.append({"cat": "commercial", "id": "ret_" + bk, "tbl": "DT_40801_" + ret, "tbls": ["DT_40801_%s%s_Q" % (ret, v) for v in VV], "prd": "Q", "reg": "C1", "raw_names": True, "fix": {"ITM_NM": "투자수익률"}, "nm": bn + " 투자수익률", "short": bn, "u": "%", "uu": "%", "k": "rate", "d": 2, "org": KAB, "stat": CP})
    sets.append({"cat": "commercial", "id": "ridx_" + bk, "tbl": "DT_40801_" + ridx, "prd": "Q", "reg": "C1", "raw_names": True, "nm": bn + " 임대가격지수", "short": bn, "u": "", "k": "index", "d": 1, "org": KAB, "stat": CP})
sets.append({"cat": "finance", "id": "hloan", "stock": True, "ecos": "hloan", "prd": "M", "nm": "예금은행 주택관련대출 잔액", "short": "주택관련대출 잔액(예금은행)", "u": "십억 원", "uu": "십억 원", "k": "amount", "d": 0, "stat": "예금은행 지역별 가계대출"})
sets.append({"cat": "finance", "id": "mrate", "ecos": "mrate", "prd": "M", "nm": "주택담보대출 금리", "short": "주택담보대출 금리(신규취급액)", "u": "연 %", "uu": "%", "k": "rate", "d": 2, "stat": "예금은행 가중평균금리(신규취급액 기준)"})
sets.append({"cat": "finance", "id": "hloan_all", "stock": True, "ecos": "hloan_all", "prd": "M", "nm": "예금취급기관 주택관련대출 잔액", "short": "주택관련대출 잔액(예금취급기관)", "u": "십억 원", "uu": "십억 원", "k": "amount", "d": 0, "stat": "예금취급기관 가계대출(용도별)"})
sets.append({"cat": "finance", "id": "hpcsi", "ecos": "hpcsi", "prd": "M", "nm": "주택가격전망CSI", "short": "주택가격전망CSI", "u": "", "uu": "", "k": "rate", "d": 0, "stat": "소비자동향조사", "ref": 100, "refLab": "기준값(100)"})
sets.append({"cat": "finance", "id": "hpcsi_r", "ecos": "hpcsi_r", "raw_regions": True, "prd": "M", "nm": "지역 주택가격전망CSI", "short": "지역 주택가격전망CSI", "u": "", "uu": "", "k": "rate", "d": 0, "stat": "소비자동향조사(지역)", "ref": 100, "refLab": "기준값(100)", "hide": True})
P.write_text(json.dumps({"kosis": K, "ecos": E, "sets": sets}, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(K), "kosis tables")
