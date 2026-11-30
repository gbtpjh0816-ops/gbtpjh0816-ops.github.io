"""데이터 탐색기 자료 목록 만들기: data/explorer/catalog.json

사이트가 이미 공개하는 자료 파일(data/ 아래)만 읽어, 시계열·지역 표마다
이름·분류·제공기관·통계명·단위·주기·지역 단위·기간·묶는 방법(집계 규칙)·원 파일 경로와 읽는 방법을 적는다.
새로 내려받는 자료는 없다. 화면(assets/explorer.js)과 검증(tools/explorer/exlib.py)은 이 목록의 'read'대로 원 파일을 읽는다.

실행: 저장소 맨 위에서 python3 tools/explorer/catalog.py
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "explorer" / "catalog.json"


def J(p):
    return json.loads((ROOT / p).read_text(encoding="utf-8"))


# ───────── 지역 사전: id → [이름, 단계(0 전국·1 시도·2 시군구·3 권역/도시·4 상권), 위 단계 id] ─────────
GEO = {}
SIDO = [["00", "전국", "전국"], ["11", "서울", "서울특별시"], ["21", "부산", "부산광역시"], ["22", "대구", "대구광역시"], ["23", "인천", "인천광역시"],
        ["24", "광주", "광주광역시"], ["25", "대전", "대전광역시"], ["26", "울산", "울산광역시"], ["29", "세종", "세종특별자치시"], ["31", "경기", "경기도"],
        ["32", "강원", "강원특별자치도"], ["33", "충북", "충청북도"], ["34", "충남", "충청남도"], ["35", "전북", "전북특별자치도"], ["36", "전남", "전라남도"],
        ["37", "경북", "경상북도"], ["38", "경남", "경상남도"], ["39", "제주", "제주특별자치도"]]
SHORT = {s[1]: s[0] for s in SIDO}
SHORT["전남광주"] = "19"
SHORT["강원도"] = "32"
SHORT["전라북도"] = "35"
SHORT["세종특별자치시"] = "29"
for c, s, f in SIDO:
    GEO[c] = [f, 0 if c == "00" else 1, None if c == "00" else "00", s]
GEO["19"] = ["전남광주통합특별시", 1, "00", "전남광주"]  # 2026년 7월 출범: 광주+전남을 합친 값으로 공표하는 통계가 있음

IX = J("data/region/index.json")
BYID = {r["id"]: r for r in IX["regions"]}
for r in IX["regions"]:
    if r["level"] == 2:
        GEO[r["id"]] = [r["name"], 2, r["parent"], None]
    elif r.get("group") is True:
        GEO[r["id"]] = [r["name"], 3, "00", None]


def safe(i):
    """주소(#explorer/s=…)에서 '/'는 화면 구분이라 구성원 id 안의 '/'는 전각 '／'로 바꿔 적는다(읽을 때 되돌림)"""
    return i.replace("/", "／")


def geo(i, name, lvl, par=None, short=None):
    i = safe(i)
    if i not in GEO:
        GEO[i] = [name, lvl, par, short]
    return i


def sido_id(short):
    """시도 짧은 이름(서울·경북 …) → 사이트 시도 코드, 없으면 None"""
    return SHORT.get(short) or ("00" if short in ("전국", "전체") else None)


DS = []


def add(**kw):
    DS.append(kw)


def dec_of(vals, cap=3):
    """자료에 실제로 적힌 소수 자리(최근 값 기준, cap 이하)"""
    d = 0
    for x in [v for v in vals if v is not None][-36:]:
        s = repr(float(x))
        if "e" in s:
            continue
        if "." in s:
            frac = s.split(".")[1].rstrip("0")
            d = max(d, len(frac))
    return min(d, cap)


def ym_add(t, k):
    y, m = int(t[:4]), int(t[4:6]) + k
    while m > 12:
        m -= 12; y += 1
    while m < 1:
        m += 12; y -= 1
    return "%d%02d" % (y, m)


# ═════════ 1. 한국은행 경제통계시스템(data/ecos/econ.json) ═════════
E = J("data/ecos/econ.json")
ECON_FILE = "data/ecos/econ.json"
NAT_META = {  # key: (분류, 묶는 방법, 성격, 화면)
    "rate": ("경제", "end", "rate", "#econ"),
    "cpi": ("경제", "avg", "price", "#econ"), "cpi_A": ("경제", "avg", "price", "#econ"), "cpi_D": ("경제", "avg", "price", "#econ"),
    "cpi_G": ("경제", "avg", "price", "#econ"), "cpi_K": ("경제", "avg", "price", "#econ"),
    "ppi": ("경제", "avg", "price", "#econ"), "xpi": ("무역", "avg", "price", "#econ"), "mpi": ("무역", "avg", "price", "#econ"),
    "kospi": ("경제", "end", "price", "#econ"), "kosdaq": ("경제", "end", "price", "#econ"),
    "exp": ("무역", "sum", "amount", "#econ"), "imp": ("무역", "sum", "amount", "#econ"),
    "esi": ("경제", "avg", "di", "#econ"), "ccsi": ("경제", "avg", "di", "#econ"),
    "bsi_99988": ("경제", "avg", "di", "#econ"), "bsi_C0000": ("경제", "avg", "di", "#econ"), "bsi_Y9900": ("경제", "avg", "di", "#econ"),
}
TAGS_NAT = {"rate": "금리 기준금리 통화정책", "cpi": "물가 CPI 인플레이션", "ppi": "물가 생산자", "xpi": "수출 물가", "mpi": "수입 물가",
            "kospi": "주가 증시 주식", "kosdaq": "주가 증시 주식", "exp": "수출 무역 통관", "imp": "수입 무역 통관",
            "esi": "경기 심리", "ccsi": "소비자 심리", "bsi_99988": "기업 경기 BSI", "bsi_C0000": "기업 경기 BSI 제조업", "bsi_Y9900": "기업 경기 BSI 비제조업"}
for k, s in E["nat"].items():
    if k == "cpi_all":
        continue  # cpi 와 같은 계열(물가 계산기용)
    if k.startswith("fx_"):
        meta = ("경제", "avg", "price", "#econ")
        tags = "환율 달러 원화 외환"
    elif k.startswith("cm_"):
        meta = ("경제", "avg", "price", "#econ")
        tags = "국제 원자재 상품 가격 유가 곡물 금속"
    else:
        meta = NAT_META[k]
        tags = TAGS_NAT.get(k, "물가" if k.startswith("cpi") else "")
    unit = s.get("unit") or ""
    nm = s["name"]
    if k.startswith("cm_"):
        nm = "국제 원자재 가격: " + nm
    add(id="bok." + k, nm=nm, cat=meta[0], org="한국은행", stat="경제통계시스템(ECOS) " + s["table"] + "(" + s["stat"] + ")",
        u=unit if unit else ("지수" if meta[2] == "di" else ""), f="M", rule=meta[1], k=meta[2], d=dec_of(s["v"], 2), lv=["전국"],
        p=[s["t"][0], s["t"][-1]], read={"f": ECON_FILE, "t": "econ_nat", "k": k}, page=meta[3], tags=tags)
# 파생: 1년 전 대비(공표 원계열로 화면이 계산)
for k, nm, br, cat in [("cpi", "소비자물가 상승률(1년 전 대비)", "avg", "경제"), ("ppi", "생산자물가 상승률(1년 전 대비)", "avg", "경제"),
                       ("exp", "수출금액 증가율(1년 전 대비, 통관 기준)", "sum", "무역"), ("imp", "수입금액 증가율(1년 전 대비, 통관 기준)", "sum", "무역")]:
    s = E["nat"][k]
    add(id="bok." + k + "_yoy", nm=nm, cat=cat, org="한국은행", stat="경제통계시스템(ECOS) " + s["table"] + "(" + s["stat"] + ") 원계열로 계산",
        u="%", f="M", rule="yoy", br=br, k="rate", d=1, lv=["전국"], p=[ym_add(s["t"][0], 12), s["t"][-1]],
        read={"f": ECON_FILE, "t": "econ_nat", "k": k}, page="#econ", tags=TAGS_NAT.get(k, "") + " 상승률 증가율",
        note="공표 원계열을 1년 전 같은 기간과 견준 값(분기·연으로 묶으면 그 기간 " + ("평균" if br == "avg" else "합계") + "끼리 견줌)")

REG_META = {"bsi_m": ("경제", "avg", "di", "#econ/region", "기업 경기 BSI 제조업 지역"), "bsi_s": ("경제", "avg", "di", "#econ/region", "기업 경기 BSI 비제조업 지역"),
            "ccsi": ("경제", "avg", "di", "#econ/region", "소비자 심리 지역"),
            "hh_loan": ("경제", "end", "amount", "#econ/region", "가계대출 잔액 금융"), "loan": ("경제", "end", "amount", "#econ/region", "대출 잔액 금융"),
            "dq_all": ("경제", "end", "rate", "#econ/region", "연체율 대출 금융"), "dq_hh": ("경제", "end", "rate", "#econ/region", "연체율 가계대출 금융"),
            "dq_sme": ("경제", "end", "rate", "#econ/region", "연체율 중소기업 대출 금융")}
for k, meta in REG_META.items():
    s = E["reg"][k]
    m = {}
    t0, t1 = None, None
    for nm, rs in s["regions"].items():
        rid = sido_id(nm) or geo("e:" + nm, nm, 3, "00")
        m[rid] = nm
        if rs["t"]:
            t0 = min(t0 or rs["t"][0], rs["t"][0]); t1 = max(t1 or rs["t"][-1], rs["t"][-1])
    allv = [x for rs in s["regions"].values() for x in rs["v"][-24:]]
    lv = sorted({("전국" if r == "00" else "시도" if GEO[r][1] == 1 else "권역·도시") for r in m}, key=["전국", "시도", "권역·도시"].index)
    add(id="bokr." + k, nm=s["name"], cat=meta[0], org="한국은행", stat="경제통계시스템(ECOS) " + s["name"] + "(" + s["stat"] + (", 한국은행 지역본부 조사, 권역·도시 단위 포함)" if meta[2] == "di" else ")"),
        u=s.get("unit") or "지수", f="M", rule=meta[1], k=meta[2], d=dec_of(allv, 2), lv=lv, p=[t0, t1], mem=list(m.keys()),
        read={"f": ECON_FILE, "t": "econ_reg", "k": k, "m": m}, page=meta[3], tags=meta[4])
for k, s in E["ann"].items():
    m = {}
    t0, t1 = None, None
    for nm, rs in s["regions"].items():
        rid = sido_id(nm) or geo("e:" + nm, nm, 3, "00")
        m[rid] = nm
        if rs["t"]:
            t0 = min(t0 or rs["t"][0], rs["t"][0]); t1 = max(t1 or rs["t"][-1], rs["t"][-1])
    add(id="bok." + k, nm=re.sub(r"\(만원\)$", "", s["name"]), cat="경제", org="한국은행·국가데이터처·금융감독원", stat="가계금융복지조사(ECOS " + s["stat"] + ")",
        u="만 원", f="Y", rule="end", k="amount", d=0, lv=["전국", "시도", "권역·도시"], p=[t0, t1], mem=list(m.keys()),
        read={"f": ECON_FILE, "t": "econ_reg", "k": k, "g": "ann", "m": m}, page="#econ/region", tags="가계 자산 부채 소득 가계금융복지조사")

# ═════════ 2. 지역 소비자물가(국가데이터처, data/ecos/prices/agg.json) ═════════
PR = J("data/ecos/prices_region.json")
PA = J("data/ecos/prices/agg.json")
PBY = {it["c"]: it for it in PR["items"]}
TCODE = {r[0]: (sido_id(r[2]) or "19") for r in PR["regions"]}  # 'T81' → '37'
PTBL = {"T": "DT_1J22003 소비자물가지수(2020=100)", "J": "DT_1J22002 품목성질별 소비자물가지수(2020=100)", "P": "DT_1J22005 생활물가지수(2020=100)", "L": "DT_1J22004 신선식품지수(2020=100)"}
for c, byr in PA["s"].items():
    it = PBY[c]
    kind = "T" if c == "0" else c.split(":")[0]
    m = {TCODE[t]: t for t in byr if t in TCODE}
    t0 = min(a[0] for a in byr.values() if a)
    last = []
    t1 = None
    for a in byr.values():
        n = len(a) - 1
        e = ym_add(a[0], n - 1)
        t1 = max(t1 or e, e)
        last += a[-24:]
    nm = "소비자물가지수" + ("(총지수)" if c == "0" else ": " + it["n"])
    add(id="cpi." + c.replace(":", "_"), nm=nm, cat="경제", org="국가데이터처", stat="소비자물가조사 " + PTBL[kind] + "(국가통계포털)",
        u="2020=100", f="M", rule="avg", k="price", d=dec_of([x for x in last if isinstance(x, (int, float))], 3), lv=["전국", "시도"], p=[t0, t1], mem=list(m.keys()),
        read={"f": "data/ecos/prices/agg.json", "t": "cpi", "k": c, "m": m}, page="#econ/prices", tags="물가 지역 소비자물가 " + it["n"])
    if c == "0":
        add(id="cpi.0_yoy", nm="소비자물가 상승률(시도, 1년 전 대비)", cat="경제", org="국가데이터처", stat="소비자물가조사 " + PTBL["T"] + " 원계열로 계산(국가통계포털)",
            u="%", f="M", rule="yoy", br="avg", k="rate", d=1, lv=["전국", "시도"], p=[ym_add(t0, 12), t1], mem=list(m.keys()),
            read={"f": "data/ecos/prices/agg.json", "t": "cpi", "k": c, "m": m}, page="#econ/prices", tags="물가 상승률 지역 소비자물가",
            note="공표 지수를 1년 전 같은 기간과 견준 값. 국가통계포털 「소비자물가 등락률(시도/시)」 공표 값과 같게 계산됨")

# ═════════ 3. 부동산 경기지표(한국부동산원·국토교통부·한국은행, data/rmarket/*.json) ═════════
RULE = {
    "h_all": "sum", "h_apt": "sum", "h_t0": "sum", "h_t1": "sum", "h_t2": "sum", "h_t3": "sum", "h_b0": "sum", "h_b1": "sum", "h_b2": "sum", "h_b3": "sum",
    "l_n": "sum", "l_a": "sum", "pl_n": "sum", "b_n": "sum",
    "permit": "sum", "start": "sum", "presale": "sum", "done": "sum", "unsold": "end", "unsold_done": "end", "hloan": "end", "hloan_all": "end",
    "mrate": "avg", "hpcsi": "avg", "hpcsi_r": "avg", "chg": "cum", "chg_q": "cum",
    "vac_off": "avg", "vac_mid": "avg", "vac_small": "avg", "vac_agg": "avg", "ridx_off": "avg", "ridx_mid": "avg", "ridx_small": "avg", "ridx_agg": "avg",
    "ret_off": "cum", "ret_mid": "cum", "ret_small": "cum", "ret_agg": "cum"}
for i in range(17):
    RULE["use%d" % i] = "cum"
for d_ in ["sale", "jeon", "rent"]:
    for t_ in ["all", "apt", "rh", "dt"]:
        RULE[d_ + "_" + t_] = RULE[d_ + "_" + t_ + "_old"] = "avg"  # 같은 규칙(assets/rmarket.js RULE)
RM_PAGE = {"price": "#rmarket/price", "land": "#rmarket/land", "deal": "#rmarket/deal", "supply": "#rmarket/supply", "commercial": "#rmarket/commercial", "finance": "#rmarket/finance"}
RM_TAG = {"price": "주택 가격 지수 매매 전세 월세 아파트", "land": "지가 땅값 토지", "deal": "거래량 매매 주택 토지", "supply": "미분양 인허가 착공 분양 준공 주택 공급",
          "commercial": "상가 오피스 공실률 임대 수익률 상업용", "finance": "주택담보대출 금리 대출 심리 주택가격전망"}
for cat in ["price", "land", "deal", "supply", "commercial", "finance"]:
    F = J("data/rmarket/%s.json" % cat)
    FS = J("data/rmarket/%s_sgg.json" % cat) if F["meta"].get("sgg") else None
    for sid, s in F["sets"].items():
        step = 3 if s["p"] == "Q" else 1
        mem = []
        for code in s["r"]:
            if code in GEO:
                mem.append(code)
            else:
                mem.append(geo("e:" + code, code, 3, "00"))
        sg = FS["sets"].get(sid) if FS else None
        if sg:
            for key in sg["r"]:
                nm3 = FS["names"].get(key)
                sd = key.split("_")[0]
                if cat == "commercial":
                    gid = geo("c:" + key, (GEO.get(sd, [sd, 1, None, sd])[3] or sd) + " " + key.split("_", 1)[1], 4, sd)
                else:
                    gid = geo("g:" + key, (GEO.get(sd, [sd, 1, None, sd])[3] or sd) + " " + key.split("_", 1)[1], 2, sd)
                mem.append(gid)
        # 지역별 마지막 시점 중 가장 늦은 것
        n_max = max(len(a) for a in s["r"].values())
        t1 = ym_add(s["t0"], (n_max - 1) * step)
        kind = {"index": "price", "amount": "amount"}.get(s["k"], "rate")
        unit = s.get("u") or ""
        if kind == "rate" and unit not in ("%", "연 %"):
            kind = "di"  # 주택가격전망CSI 등 확산지수
        if not unit:
            unit = "지수"
        src = s.get("src") or {}
        lv = ["전국", "시도"] + (["시군구"] if sg and cat != "commercial" else []) + (["상권"] if sg and cat == "commercial" else [])
        if all(m_ == "00" for m_ in s["r"]):
            lv = ["전국"]
        lv = [x for x in lv if x != "시도" or any(GEO.get(m_, [0, 0])[1] == 1 for m_ in s["r"])]
        add(id="rm." + sid, nm=s["nm"], cat="부동산", org=src.get("org", ""), stat=(src.get("stat", "") + " " + (src.get("tblNm") or "") + "(" + (src.get("tbl") or "") + (", " + src["via"] if src.get("via") else "") + ")").strip(),
            u=unit, f=s["p"], rule=RULE.get(sid, "avg"), k=kind, d=s.get("d", 1), lv=lv, p=[s["t0"], t1], mem=mem,
            read={"f": "data/rmarket/%s.json" % cat, "fs": ("data/rmarket/%s_sgg.json" % cat) if sg else None, "t": "rm", "k": sid},
            page=RM_PAGE[cat], tags=RM_TAG[cat] + (" 이전 표본" if sid.endswith("_old") else ""),
            note=("한국부동산원이 표본을 바꾸기 전 계열(기준 시점 " + unit + "). 지금 계열과 이어 붙이지 않음" if sid.endswith("_old") else None))

# ═════════ 4. 부동산 실거래(국토교통부, 대구·경북 32개 시군구, data/rtms/) ═════════
RT = J("data/rtms/summary.json")
RT_TOT_ID = {"대구": "22", "경북": "37", "전체": "daegyeong"}
RT_NM = {"apt": "아파트 매매", "apt_silv": "아파트 분양권 전매", "sh": "단독·다가구 매매", "offi": "오피스텔 매매", "land": "토지 매매", "nrg": "상업업무용 부동산 매매",
         "indu": "공장·창고 등 매매", "apt_rent": "아파트 전월세", "rh_rent": "연립다세대 전월세", "sh_rent": "단독·다가구 전월세", "offi_rent": "오피스텔 전월세"}
RT_PAGE = {"apt": "#realty/apt", "apt_silv": "#realty/apt", "sh": "#realty/house", "offi": "#realty/etc", "land": "#realty/land", "nrg": "#realty/etc", "indu": "#realty/etc",
           "apt_rent": "#realty/rent", "rh_rent": "#realty/rent", "sh_rent": "#realty/rent", "offi_rent": "#realty/rent"}
for sg in RT["sgg"]:
    geo("a" + sg["code"], sg["sido"] + " " + sg["name"], 2, sido_id(sg["sido"]))
for ty, T in RT["types"].items():
    if not T.get("rows") or ty not in RT["tot"]:
        continue
    area = T.get("area") or "면적"
    keys = T.get("keys") or []
    if T["kind"] == "trade":
        spec = [("n", "거래 건수", "건", "sum", "amount", 0), ("u", "㎡당 중위 가격(" + area + " 기준)", "만 원", "none", "price", 0), ("p", "중위 거래금액", "만 원", "none", "price", 0)]
    else:
        spec = [("nj", "전세 거래 건수", "건", "sum", "amount", 0), ("uj", "전세 ㎡당 중위 보증금(" + area + " 기준)", "만 원", "none", "price", 0), ("dj", "전세 중위 보증금", "만 원", "none", "price", 0),
                ("nw", "월세 거래 건수", "건", "sum", "amount", 0), ("rw", "월세 중위 월세", "만 원", "none", "price", 0), ("dw", "월세 중위 보증금", "만 원", "none", "price", 0)]
    mem = [RT_TOT_ID[x] for x in RT["tot"][ty] if x in RT_TOT_ID] + ["a" + sg["code"] for sg in RT["sgg"]]
    for key, knm, unit, rule, kind, d in spec:
        if key not in keys:
            continue
        add(id="rt.%s.%s" % (ty, key), nm=RT_NM[ty] + " " + knm, cat="부동산", org="국토교통부", stat="부동산 실거래가 신고 자료 「" + RT_NM[ty] + "」(공공데이터포털, 계약한 달 기준)",
            u=unit, f="M", rule=rule, k=kind, d=d, lv=["시도", "시군구"], p=[T["t0"], T["done"]], mem=mem,
            read={"f": "data/rtms/summary.json", "fs": "data/rtms/sgg/{c}/%s.json" % ty, "t": "rt", "ty": ty, "k": key, "t0": T["t0"], "e": T["done"], "m": {v: k for k, v in RT_TOT_ID.items()}},
            page=RT_PAGE[ty], tags="실거래 부동산 대구 경북 " + RT_NM[ty] + (" 전세 월세" if T["kind"] == "rent" else ""),
            note=("중위값은 기간으로 묶을 수 없어 월 단위로만 봄. " if rule == "none" else "") + "대구·경북 32개 시군구만 받음. 신고 기간(계약 후 30일)이 끝난 " + T["done"][:4] + "년 " + str(int(T["done"][4:])) + "월 계약분까지")

# ═════════ 5. 지역산업 통계(data/region/r/{지역}.json) ═════════
KS = J("data/region/ksic.json")
YRS = IX["years"]
LYRS = IX.get("long_years", {})
REG_SRC = {
    "est": ("전국사업체조사(등록기반, 제11차 산업분류)", "국가데이터처", ["사업체수", "종사자수"], ["개", "명"], "산업", "1인 이상 모든 사업체 · 업종 세세분류까지"),
    "mmc": ("광업·제조업조사(종사자 10명 이상)", "국가데이터처", ["사업체수", "종사자수", "출하액", "부가가치"], ["개", "명", "백만 원", "백만 원"], "산업", "2016~2019년은 제11차 산업분류로 다시 분류해 공표한 표(DT_1FS1101_R)"),
    "moel": ("사업체노동실태현황", "고용노동부", ["사업체수", "종사자수"], ["개", "명"], "산업", "임금근로자 등이 1명 이상 있는 사업체 · 대분류와 제조업 중분류"),
    "gbs": ("경상북도 사업체조사", "경상북도", ["사업체수", "종사자수"], ["개", "명"], "산업", "경상북도 시군 · 업종 소분류까지"),
}
LONG_SRC = {
    "esh": ("전국사업체조사(조사기반, 제10차 산업분류)", "국가데이터처", ["사업체수", "종사자수"], ["개", "명"], "2020년부터는 등록기반(제11차)으로 바뀌어 이어 붙이지 않음"),
    "mmh": ("광업·제조업조사(제10차 산업분류, 종사자 10명 이상)", "국가데이터처", ["사업체수", "종사자수", "출하액", "부가가치"], ["개", "명", "백만 원", "백만 원"], "2016년은 두 산업분류로 함께 집계된 해"),
    "moh": ("사업체노동실태현황(제8·9차 산업분류)", "고용노동부", ["사업체수", "종사자수"], ["개", "명"], "2004~2006년 제8차, 2007~2016년 제9차 산업분류. 2017년부터는 다른 통계표"),
}
RFILES = {}
for r in IX["regions"]:
    RFILES[r["id"]] = J("data/region/r/%s.json" % r["id"])
SUBS = {}
COUNT_REG = {}
for src, (snm, org, ms, us, cat, scope) in REG_SRC.items():
    mem = [r["id"] for r in IX["regions"] if src in r.get("has", []) and RFILES[r["id"]].get(src)]
    codes = set()
    nser = 0
    for rid in mem:
        blk = RFILES[rid][src]
        codes |= set(blk.keys())
        nser += len(blk)
    SUBS["ksic." + src] = sorted(codes, key=lambda c: (c != "0", c))
    yrs = YRS[src]
    lv = sorted({["전국", "시도", "시군구", "권역"][GEO[m_][1] if GEO[m_][1] < 3 else 3] for m_ in mem}, key=["전국", "시도", "시군구", "권역"].index)
    for mi, (mnm, unit) in enumerate(zip(ms, us)):
        add(id="reg.%s.%d" % (src, mi), nm=snm.split("(")[0] + " " + mnm, cat=cat, org=org, stat=snm + " · " + scope, u=unit, f="Y", rule="end", k="amount", d=0, lv=lv,
            p=[str(yrs[0]), str(yrs[-1])], mem=mem, sub="ksic." + src, n=nser,
            read={"f": "data/region/r/{r}.json", "t": "reg", "s": src, "i": mi, "y": [str(y) for y in yrs]},
            page="#analysis/00", tags="업종 산업 " + mnm + " " + snm)
for src, (snm, org, ms, us, note) in LONG_SRC.items():
    mem = [r["id"] for r in IX["regions"] if (RFILES[r["id"]].get("long") or {}).get(src)]
    codes = set()
    nser = 0
    for rid in mem:
        blk = RFILES[rid]["long"][src]
        codes |= set(blk.keys())
        nser += len(blk)
    SUBS["ksic." + src] = sorted(codes, key=lambda c: (c != "0", c))
    yrs = LYRS[src]
    nmeas = max(len(v) for rid in mem for v in RFILES[rid]["long"][src].values())
    lv = sorted({["전국", "시도", "시군구", "권역"][GEO[m_][1] if GEO[m_][1] < 3 else 3] for m_ in mem}, key=["전국", "시도", "시군구", "권역"].index)
    for mi in range(nmeas):
        add(id="long.%s.%d" % (src, mi), nm=snm.split("(")[0] + " " + ms[mi] + "(옛 통계)", cat="산업", org=org, stat=snm, u=us[mi], f="Y", rule="end", k="amount", d=0, lv=lv,
            p=[str(yrs[0]), str(yrs[-1])], mem=mem, sub="ksic." + src, n=nser,
            read={"f": "data/region/r/{r}.json", "t": "reg", "s": "long." + src, "i": mi, "y": [str(y) for y in yrs]},
            page="#analysis/00", tags="업종 산업 옛 통계 20년 " + ms[mi],
            note=note + ". 업종 이름은 지금 산업분류(제11차) 이름으로 적었고, 분류 개정으로 업종 범위가 조금 다를 수 있음")
# 수출입(관세청, 시도 HS 2단위)
tr_mem = [r["id"] for r in IX["regions"] if "trade" in r.get("has", []) and RFILES[r["id"]].get("trade")]
HSN = RFILES["00"]["trade"]["names"]
SUBS["hs"] = ["T"] + sorted(RFILES["00"]["trade"]["hs"].keys())
for mi, (mnm, tg) in enumerate([("수출액", "수출"), ("수입액", "수입")]):
    yrs = YRS["trade"]
    add(id="trade.%d" % mi, nm="시도별 " + mnm, cat="무역", org="관세청", stat="시도별 품목별 수출입실적(HS 2단위)", u="천 달러", f="Y", rule="sum", k="amount", d=0,
        lv=["전국", "시도", "권역"], p=[str(yrs[0]), str(yrs[-1])], mem=tr_mem, sub="hs", n=len(tr_mem) * len(SUBS["hs"]),
        read={"f": "data/region/r/{r}.json", "t": "trade", "i": mi, "y": [str(y) for y in yrs]},
        page="#analysis/00", tags="무역 " + tg + " 품목 HS 시도",
        note="수출지는 제조 사업장 소재지 기준. ‘전체(HS 합계)’는 HS 2단위 품목 값을 더한 값")
# 국민연금 가입 사업장(지역 합계, 한 달 자료)
nps = IX["nps"]
nps_p = nps["ym"].replace("-", "")
nps_mem = [r["id"] for r in IX["regions"] if RFILES[r["id"]].get("nps")]
for key, mnm, unit in [("n", "국민연금 가입 사업장 수", "개"), ("emp", "국민연금 가입자 수(사업장 가입자)", "명"), ("new", "국민연금 이달 신규 가입자 수", "명"), ("lost", "국민연금 이달 자격 상실자 수", "명")]:
    add(id="nps." + key, nm=mnm, cat="산업", org="국민연금공단", stat="국민연금 가입 사업장 내역(공공데이터포털, " + nps_p[:4] + "년 " + str(int(nps_p[4:])) + "월 자료)", u=unit, f="M", rule="end", k="amount", d=0,
        lv=["전국", "시도", "시군구", "권역"], p=[nps_p, nps_p], mem=nps_mem, read={"f": "data/region/r/{r}.json", "t": "nps", "k": key, "p": nps_p},
        page="#analysis/00", tags="국민연금 사업장 가입자 고용", note="한 달(" + nps_p[:4] + "년 " + str(int(nps_p[4:])) + "월) 자료라 지도·막대·표로 봄. " + nps["scope"])
fac_mem = [r["id"] for r in IX["regions"] if (RFILES[r["id"]].get("factory") or {}).get("n") is not None]
add(id="fac.n", nm="등록 공장 수", cat="산업", org="한국산업단지공단", stat="전국등록공장현황(2024년 12월 31일 기준)", u="개", f="Y", rule="end", k="amount", d=0,
    lv=["전국", "시도", "시군구", "권역"], p=["2024", "2024"], mem=fac_mem, read={"f": "data/region/r/{r}.json", "t": "fac", "k": "n", "p": "2024"},
    page="place/", tags="공장 산업단지 제조", note="한 시점(2024년 12월 31일) 자료라 지도·막대·표로 봄")

# ═════════ 6. 인구(data/pop/pop.json) ═════════
POP = J("data/pop/pop.json")
PM = POP["meta"]
pop_mem = [k for k in POP["r"]]
for k in pop_mem:
    if k not in GEO:
        raise SystemExit("인구 자료 지역 코드가 지역 사전에 없음: " + k)
n_birth = max(len(v.get("birthS") or []) for v in POP["r"].values())
birth_years = [str(int(PM["periods"]["birth"]) - n_birth + 1 + i) for i in range(n_birth)]
for key, nm, unit, rule, kind, yrs, stat in [
        ("pop", "주민등록인구(연말)", "명", "end", "amount", PM["years"], PM["src"]["pop"]),
        ("netY", "순이동 인구(전입 − 전출)", "명", "sum", "signed", [str(y) for y in PM["netYears"]], PM["src"]["mig"]),
        ("birthS", "출생아 수", "명", "sum", "amount", birth_years, PM["src"]["birth"])]:
    add(id="pop." + key, nm=nm, cat="인구", org=stat.split(" ")[0], stat=stat.split(" ", 1)[1], u=unit, f="Y", rule=rule, k=kind, d=0, lv=["전국", "시도", "시군구"],
        p=[yrs[0], yrs[-1]], mem=pop_mem, read={"f": "data/pop/pop.json", "t": "pop", "k": key, "y": yrs}, page="#analysis/pop", tags="인구 지역소멸 " + nm)
P1 = [("tfr", "합계출산율", "명", "birth", 3, "birth"), ("old", "고령인구 비율(65세 이상)", "%", "old", 1, "kosis_idx"), ("agingIdx", "노령화지수", "", "aging", 1, "aging"),
      ("median", "중위연령", "세", "aging", 1, "aging"), ("vacant", "미거주 주택(빈집) 비율", "%", "vacant", 1, "kosis_idx"), ("fin", "재정자립도", "%", "fin", 2, "kosis_idx"),
      ("doctor", "인구 천 명당 의료기관 종사 의사 수", "명", "doctor", 1, "kosis_idx"), ("youth", "청년 순이동률", "%", "youth", 1, "kosis_idx"),
      ("idx", "지방소멸위험지수(20~39세 여성 ÷ 65세 이상)", "", "age", 2, "pop"), ("f2039", "20~39세 여성 인구", "명", "age", 0, "pop"), ("p65", "65세 이상 인구", "명", "age", 0, "pop"),
      ("empRate", "고용률(지역별고용조사)", "%", "emp", 1, "emp")]
for key, nm, unit, pk, d, sk in P1:
    per = PM["periods"][pk]
    if len(per) == 4:
        pkey, f = per, "Y"
    elif pk == "emp":
        pkey, f = per[:4] + ("H1" if per[4:] == "01" else "H2"), "H"
    else:
        pkey, f = per, "M"
    vals = [v.get(key) for v in POP["r"].values() if isinstance(v.get(key), (int, float))]
    add(id="pop1." + key, nm=nm, cat="인구", org=PM["src"][sk].split(" ")[0], stat=PM["src"][sk].split(" ", 1)[1] + ("의 연령별 인구로 계산" if key == "idx" else ""), u=unit or "지수", f=f, rule="end",
        k="rate" if unit == "%" else ("price" if key in ("f2039", "p65") else "di"), d=d, lv=["전국", "시도", "시군구"], p=[pkey, pkey], mem=pop_mem,
        read={"f": "data/pop/pop.json", "t": "pop1", "k": key, "p": pkey}, page="#analysis/pop", tags="인구 지역소멸 " + nm,
        note="한 시점 자료라 지도·막대·표로 봄" + (". 0.2 미만 소멸고위험, 0.2~0.5 소멸위험 진입(한국고용정보원 산식)" if key == "idx" else ""))

# ═════════ 7. 산학연(data/sanhak/sanhak.json) ═════════
SH = J("data/sanhak/sanhak.json")
SM = SH["meta"]["src"]
for g, key, nm, srck, pg in [("venture", "n", "벤처기업 수", "venture", "#sanhak/venture"), ("innobiz", "n", "이노비즈·메인비즈 기업 수", "innobiz", "#sanhak/innobiz"),
                             ("bi", "n", "창업보육센터 입주기업 수", "bi_tenant", "#sanhak/bi")]:
    src = SM[srck]
    pkey = src["date"][:4] + src["date"][5:7]
    m = {}
    for nm2 in SH[g]["by"]:
        rid = sido_id(nm2)
        if rid:
            m[rid] = nm2
    add(id="sh.%s" % g, nm=nm, cat="혁신", org=src["org"], stat=src["stat"] + "(공공데이터포털, " + src["date"].replace("-", ". ") + ". 기준)", u="개", f="M", rule="end", k="amount", d=0,
        lv=["시도"], p=[pkey, pkey], mem=list(m.keys()), read={"f": "data/sanhak/sanhak.json", "t": "sh_by", "g": g, "k": key, "p": pkey, "m": m},
        page=pg, tags="산학연 혁신 창업 기업 " + nm, note="한 시점(" + src["date"] + ") 명단을 시도별로 센 값이라 지도·막대·표로 봄" + (". 광주·전남은 원자료가 ‘전남광주’ 하나로 적혀 있어 합쳐 셈" if g == "bi" else ""))
# 연구소기업 등록(연도별)
lab = SH["labco"]
src = SM["labco"]
cut_y = src["date"][:4]
yp = sorted(y for y in lab["years"] if y < cut_y)
years = [str(y) for y in range(int(yp[0]), int(yp[-1]) + 1)]  # 명단에서 등록연도별로 센 값: 그해 등록이 없으면 0
items = {"all": "전체 특구", "광역": "광역 연구개발특구", "강소": "강소 연구개발특구"}
for z in lab["zones"]:
    items["z:" + z["z"]] = z["z"] + (" 강소특구" if z["kind"] == "강소" else " 특구")
add(id="sh.labco", nm="연구소기업 신규 등록 수(연도별)", cat="혁신", org=src["org"], stat=src["stat"] + "(공공데이터포털, " + src["date"].replace("-", ". ") + ". 기준 명단의 등록연도)", u="개", f="Y", rule="sum", k="amount", d=0,
    lv=["특구"], p=[years[0], years[-1]], mem=list(items.keys()), dim="특구", mi=items, read={"f": "data/sanhak/sanhak.json", "t": "labco", "y": years},
    page="#sanhak/lab", tags="연구소기업 특구 연구개발 혁신", note=cut_y + "년은 " + src["date"] + "까지만 있어 뺌. 명단의 등록연도별로 센 값(그해 등록이 없으면 0)이며, 지금 운영 중인 기업 명단 기준이라 등록 뒤 해산한 기업은 들어 있지 않음")
# 연구개발특구 통계 총괄(전국 특구 합계)
ip = SH["innopolis"]
src = SM["innopolis"]
IPU = {"입주 기관 수": ("개", "end"), "기업 수": ("개", "end"), "코스닥 등록기업": ("개", "end"), "기업부설연구소": ("개", "end"), "기업 매출액(억)": ("억 원", "sum"),
       "매출 100억 이상 기업 수": ("개", "end"), "총 연구개발비(억)": ("억 원", "sum"), "인력현황(명)": ("명", "end"), "기술이전 건수": ("건", "sum"), "기술이전료(백만원)": ("백만 원", "sum")}
IPN = {"입주 기관 수": "입주 기관 수", "기업 수": "입주 기업 수", "코스닥 등록기업": "코스닥 등록기업 수", "기업부설연구소": "기업부설연구소 수", "인력현황(명)": "인력(전체)",
       "인력_연구원(명)_박사": "연구원(박사)", "인력_연구원(명)_석사": "연구원(석사)", "인력_연구원(명)_학사 이하": "연구원(학사 이하)", "인력_연구원(명)_소계": "연구원(전체)",
       "인력_생산_관리직(명)": "생산·관리직 인력", "국내특허_출원(당해년도)": "국내특허 출원(그해)", "국내특허_등록(누적)": "국내특허 등록(누적)",
       "국제특허_출원(당해년도)": "국제특허 출원(그해)", "국제특허_등록(누적)": "국제특허 등록(누적)", "연구소기업_등록(누적)": "연구소기업 등록(누적)",
       "연구소기업_운영": "운영 중인 연구소기업 수", "첨단기술 기업_지정(누적)": "첨단기술기업 지정(누적)", "첨단기술 기업_운영": "운영 중인 첨단기술기업 수"}
for ci, col in enumerate(ip["cols"]):
    if ci == 0:
        continue
    unit, rule = IPU.get(col, ("명" if "(명)" in col else "건" if "특허" in col else "개", "end"))
    nm = IPN.get(col) or re.sub(r"\((억|명|백만원)\)", "", col).replace("_", " ").replace("(명)", "").strip()
    yrs = [str(r[0]) for r in ip["rows"] if r[ci] is not None]
    if len(yrs) < 2:
        continue
    add(id="sh.ip.%d" % ci, nm="연구개발특구 " + nm, cat="혁신", org=src["org"], stat=src["stat"] + "(공공데이터포털, 전국 특구 합계)", u=unit, f="Y", rule="end" if rule == "end" else "sum",
        k="amount", d=0, lv=["전국"], p=[yrs[0], yrs[-1]], read={"f": "data/sanhak/sanhak.json", "t": "tbl", "g": "innopolis", "c": ci}, page="#sanhak/rnd",
        tags="연구개발특구 특구 연구 혁신 " + nm, note=("누적 값" if "누적" in col else None))
# 대학 내 입주기업(한국연구재단)
un = SH["uni"]
src = SM["uni_tenant"]
gs = []
for r in un["rows"]:
    if r[1] not in gs:
        gs.append(r[1])
for ci, col in enumerate(un["cols"]):
    if ci < 2 or col == "기타":
        continue
    yrs = sorted({str(r[0]) for r in un["rows"]})
    add(id="sh.uni.%d" % ci, nm={"대학 내 기업부설 연구소 수": "대학 내 기업부설연구소 수", "창업보육센터 입주기업 수": "대학 창업보육센터 입주기업 수",
                                  "창업보육센터 제외 입주기업 수": "대학 내 입주기업 수(창업보육센터 제외)", "총계": "대학 내 연구소·입주기업 총계"}.get(col, "대학 " + col), cat="혁신", org=src["org"], stat=src["stat"] + "(공공데이터포털)", u="개", f="Y", rule="end", k="amount", d=0,
        lv=["대학 구분"], p=[yrs[0], yrs[-1]], mem=["g:" + g for g in gs], dim="대학 구분", mi={"g:" + g: g for g in gs},
        read={"f": "data/sanhak/sanhak.json", "t": "uni", "c": ci}, page="#sanhak/rnd", tags="대학 산학협력 입주기업 창업보육 연구소")

# ═════════ 8. 공매(한국자산관리공사 온비드, data/rtms/auction.json) ═════════
AU = J("data/rtms/auction.json")
am = AU["m"]
au_m = {"00": "total"}
for nm2 in am["regions"]:
    rid = sido_id(nm2)
    if rid:
        au_m[rid] = nm2
COLN = {"bid": ("입찰 건수", "건", "sum", "amount", 0, None), "win": ("낙찰 건수", "건", "sum", "amount", 0, None), "apsl": ("감정가 합계", "백만 원", "sum", "amount", 0, None),
        "lowst": ("최저입찰가 합계", "백만 원", "sum", "amount", 0, None), "scfb": ("낙찰가 합계", "백만 원", "sum", "amount", 0, None),
        "bidders": ("입찰 참가자 수", "명", "sum", "amount", 0, None), "wr": ("낙찰률", "%", "wavg", "rate", 1, "bid"), "ra": ("낙찰가율(감정가 대비)", "%", "wavg", "rate", 1, "win"),
        "rl": ("낙찰가율(최저입찰가 대비)", "%", "wavg", "rate", 1, "win"), "comp": ("경쟁률(낙찰 건 대비 입찰 참가자)", "배", "wavg", "di", 2, "win")}
for ci, col in enumerate(am["cols"]):
    nm, unit, rule, kind, d, w = COLN[col]
    add(id="auc.m.%s" % col, nm="압류재산 공매 " + nm, cat="부동산", org="한국자산관리공사", stat="온비드 지역별 압류재산 통계(공공데이터포털, 월별)", u=unit, f="M", rule=rule, k=kind, d=d,
        lv=["전국", "시도"], p=[am["months"][0], am["months"][-1]], mem=list(au_m.keys()),
        read={"f": "data/rtms/auction.json", "t": "auc_m", "c": ci, "w": am["cols"].index(w) if w else None, "m": au_m},
        page="#realty/auction", tags="공매 온비드 압류재산 낙찰 경매", note=("분기·반기·연으로 묶으면 " + ("입찰" if w == "bid" else "낙찰") + " 건수로 가중한 평균" if w else None))
ay = AU["y_region"]
ay_m = {}
for nm2 in ay["keys"]:
    rid = sido_id(nm2) or (None if nm2 != "세종특별자치시" else "29")
    if nm2 == "전체":
        rid = "00"
    if not rid:
        rid = geo("k:" + nm2, nm2.replace("/", "·"), 3, "00")  # geo()가 id 의 '/'를 '／'로
    ay_m[rid] = nm2
for ci, col in enumerate(ay["head"][2:]):
    unit = "백만 원" if "백만원" in col else "%" if "낙찰가율" in col else "명" if "(명)" in col else "배"
    nm = re.sub(r"\((백만원|명)\)", "", col).replace("(감정가 대비 낙찰가)", "(감정가 대비)").replace("(최저입찰가 대비 낙찰가)", "(최저입찰가 대비)").replace("(낙찰자수 대비 입찰 참가자수)", "(낙찰 건 대비 입찰 참가자)")
    add(id="auc.y.%d" % ci, nm="공매 " + nm + "(연간, 지역별)", cat="부동산", org="한국자산관리공사", stat="온비드 지역별 통계분석(공공데이터포털, 연간)", u=unit, f="Y", rule="end", k="rate" if unit == "%" else "di" if unit == "배" else "amount",
        d=2 if unit in ("%", "배") else 0, lv=["전국", "시도", "권역"], p=[ay["years"][0], ay["years"][-1]], mem=list(ay_m.keys()),
        read={"f": "data/rtms/auction.json", "t": "auc_y", "g": "y_region", "c": ci, "m": ay_m}, page="#realty/auction", tags="공매 온비드 낙찰가율 연간")
au_u = AU["y_usage"]
for ci, col in enumerate(au_u["head"][2:]):
    unit = "백만 원" if "백만원" in col else "%" if "낙찰가율" in col else "명" if "(명)" in col else "배"
    nm = re.sub(r"\((백만원|명)\)", "", col).replace("(감정가 대비 낙찰가)", "(감정가 대비)").replace("(최저입찰가 대비 낙찰가)", "(최저입찰가 대비)").replace("(낙찰자수 대비 입찰 참가자수)", "(낙찰 건 대비 입찰 참가자)")
    mi = {safe("u:" + k): k for k in au_u["keys"]}
    add(id="auc.u.%d" % ci, nm="공매 " + nm + "(연간, 용도별)", cat="부동산", org="한국자산관리공사", stat="온비드 용도별 통계분석(공공데이터포털, 연간)", u=unit, f="Y", rule="end", k="rate" if unit == "%" else "di" if unit == "배" else "amount",
        d=2 if unit in ("%", "배") else 0, lv=["용도"], p=[au_u["years"][0], au_u["years"][-1]], mem=list(mi.keys()), dim="용도", mi=mi,
        read={"f": "data/rtms/auction.json", "t": "auc_y", "g": "y_usage", "c": ci, "m": {k: v for k, v in mi.items()}}, page="#realty/auction", tags="공매 온비드 용도 연간")
bm = AU["bidder_m"]
mi = {"b:%d" % i: h.replace("수", "").strip() for i, h in enumerate(bm["head"][1:])}
add(id="auc.bidder", nm="온비드 입찰 참가자 수(월별)", cat="부동산", org="한국자산관리공사", stat="온비드 월별 입찰참가자 현황(공공데이터포털)", u="명", f="M", rule="sum", k="amount", d=0,
    lv=["구분"], p=[bm["months"][0], bm["months"][-1]], mem=list(mi.keys()), dim="구분", mi=mi, read={"f": "data/rtms/auction.json", "t": "auc_b"}, page="#realty/auction", tags="공매 온비드 입찰 참가자")

# ═════════ 정리·쓰기 ═════════
CAT_ORDER = ["경제", "산업", "인구", "부동산", "혁신", "무역"]
UNORM = {"천불": "천 달러", "십억원": "십억 원", "연%": "연 %", "만원": "만 원"}  # 단위 띄어쓰기를 사이트 표기로
for d in DS:
    d["u"] = UNORM.get(d.get("u"), d.get("u"))
    d.setdefault("mem", ["00"])
    for k in [k for k, v in d.items() if v is None]:
        del d[k]
    if "n" not in d:
        d["n"] = len(d["mem"])
    used = [m for m in d["mem"] if m in GEO]
    if not d.get("dim") and len(used) != len(d["mem"]):
        raise SystemExit("지역 사전에 없는 구성원: " + d["id"])
ids = [d["id"] for d in DS]
assert len(ids) == len(set(ids)), "id 중복"
used_geo = sorted({m for d in DS if not d.get("dim") for m in d["mem"]} | {"00"} | {GEO[m][2] for d in DS if not d.get("dim") for m in d["mem"] if GEO[m][2]})
hs_names = {c: HSN.get(c, c) for c in SUBS["hs"] if c != "T"}
hs_names["T"] = "전체(HS 합계)"
# 같은 구성원 목록은 한 번만 적고(mems) 자료에서는 '#번호'로 가리킨다
MEMS, mkey = {}, {}
for d in DS:
    if len(d["mem"]) > 6:
        sig = json.dumps(d["mem"], ensure_ascii=False)
        if sig not in mkey:
            mkey[sig] = "m%d" % len(mkey)
            MEMS[mkey[sig]] = d["mem"]
        d["mem"] = "#" + mkey[sig]
out = {
    "built": max(str(x)[:10] for x in [E["meta"]["built"], PR["meta"]["built"], RT["built"], POP["meta"]["built"], IX["built"], SH["meta"]["fetched"], AU["built"]]),  # 자료가 바뀔 때만 목록도 바뀌게(오늘 날짜를 쓰지 않음)
    "note": "사이트가 공개하는 자료 파일만 읽어 만든 목록(tools/explorer/catalog.py). read: 원 파일 경로와 읽는 방법, rule: 분기·반기·연으로 묶는 방법(sum 합계·end 기말·avg 평균·cum 누적 변동률·wavg 가중 평균·yoy 1년 전 대비·none 묶지 않음)",
    "cats": CAT_ORDER,
    "geo": {k: GEO[k] for k in used_geo},
    "subs": {k: v for k, v in SUBS.items()},
    "hs": hs_names,
    "ksic": "data/region/ksic.json",
    "mems": MEMS,
    "ds": sorted(DS, key=lambda d: (CAT_ORDER.index(d["cat"]), ids.index(d["id"]))),
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
nser = sum(d["n"] * (1 if d.get("sub") else 1) for d in DS)
print("자료 %d개 · 계열 %d개 · 지역 사전 %d곳 · %s %.0fKB" % (len(DS), nser, len(out["geo"]), OUT.relative_to(ROOT), OUT.stat().st_size / 1024))
for c in CAT_ORDER:
    print(" ", c, sum(1 for d in DS if d["cat"] == c))
