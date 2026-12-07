"""부동산 실거래가 원자료(data/rtms/raw/<유형>/<연도>_<시도>.csv.gz, scripts/fetch_rtms.py) → 화면·지도용 집계(표준 라이브러리만 씀)

만드는 것
  data/rtms/summary.json          유형별 기간·행 수, 전국 시군구·시도 목록, 시군구 비교(기준 달까지 최근 12개월과 그 앞 12개월,
                                  거래를 모아 낸 중위값)와 시도·전국 기준값
  data/rtms/sgg/<코드>/<유형>.json  시군구 월별 거래 건수·중위 거래금액·㎡당 중위 가격(전월세는 전세·월세 따로), 법정동별(연도·최근 12개월),
                                  전용면적 구간별(아파트·분양권·오피스텔), 토지 지목·용도지역별, 최근 3개월 거래 목록(공개 항목만)
  data/rtms/geo/index.json, data/rtms/geo/<유형>/<코드>.json  지도 화면(land/)용: 장소(법정동·지번·단지)마다 거래 전부
                                  (해제된 거래도 표시해 둠) — 형식은 작업 약속(n_contract)대로
  data/rtms/fetch_log.json        유형별 받기 기록(log/<유형>.json) 모음
  data/rtms/manifest.json         원자료 목록(내려받기는 GitHub Release "rtms-raw" 자산, data/rtms/release.json)
집계 규칙
  - 계약일(계약 연월) 기준. 분석 화면은 해제된 거래(해제여부 O 또는 해제사유발생일 있음)와 지분 거래를 뺀다. 지도는 해제 거래도 표시만 해 둔다.
  - 시군구는 지금 법정동 코드(data/rtms/sgg_codes.json). 바뀌기 전 코드로 받은 거래는 지금 코드로 옮기고(여럿으로 나뉜 곳은 법정동 이름으로),
    예전·새 코드로 같은 달을 함께 받은 경우 겹친 거래는 하나만 쓴다.
  - 중위값은 그 달(또는 그 기간) 거래 하나하나의 값을 모아 가운데 값을 낸다(월 중위값의 평균이 아님).
  - ㎡당 가격 = 거래금액 ÷ 면적(만 원, 1원 단위까지 담음). 면적은 아파트·연립다세대·오피스텔·분양권은 전용면적, 단독/다가구는 연면적,
    토지는 거래면적, 상업업무용·공장창고는 건물면적.
  - '신고 기간이 끝난 달'(계약 달 마지막 날부터 30일이 지난 달)까지를 기준 달로 쓴다. 그 뒤 달은 신고가 더 들어올 수 있다.
  - 메모리를 아끼려고 시도 묶음(예전 코드로 이어진 시도는 한 묶음)마다 읽고 쓴다.
같은 원자료면 늘 같은 결과(정렬·반올림 고정). 원자료가 없으면 빈 집계를 만든다.
"""
import csv
import gzip
import json
import os
import re
import shutil
import statistics
import sys
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gzjson  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
D = Path(os.environ.get("RTMS_DIR") or ROOT / "data" / "rtms")  # 시험할 때만 바꿈
RAW = D / "raw"
GEO = D / "geo"
KST = timezone(timedelta(hours=9))
BUDGET = int(float(os.environ.get("RTMS_BUDGET_MB", "300")) * 1024 * 1024)  # data/rtms 전체(원자료·기록 제외) 크기 한도 — 사이트 전체가 GitHub Pages 1GB 안에 넉넉히 들도록
FILE_MAX = 18 * 1024 * 1024
RECENT_SPLIT = int(float(os.environ.get("RTMS_SPLIT_MB", "4")) * 1024 * 1024)  # 이보다 큰 지도 파일은 최근 2년과 그 앞 기간으로 나눈다(write_geo)
RECENT_FROM = int(os.environ.get("RTMS_RECENT_FROM") or datetime.now(timezone(timedelta(hours=9))).year - 1)
ONLY = [x for x in os.environ.get("TYPES", "").replace(",", " ").split() if x]

TYPES = {  # 코드: (이름, 종류, 면적 항목 후보, 면적 이름, 이름 항목 후보, 지도 묶음, 공공데이터포털 자료 이름, 번호)
    "apt": ("아파트 매매", "trade", ["excluUseAr", "전용면적"], "전용면적", ["aptNm", "아파트"], "apt", "아파트 매매 실거래가 상세 자료", "15126468"),
    "apt_silv": ("아파트 분양권전매", "trade", ["excluUseAr", "전용면적"], "전용면적", ["aptNm", "단지"], "presale", "아파트 분양권전매 실거래가 자료", "15126471"),
    "rh": ("연립다세대 매매", "trade", ["excluUseAr", "전용면적"], "전용면적", ["mhouseNm", "연립다세대"], "house", "연립다세대 매매 실거래가 자료", "15126467"),
    "sh": ("단독/다가구 매매", "trade", ["totalFloorAr", "연면적"], "연면적", [], "house", "단독/다가구 매매 실거래가 자료", "15126465"),
    "offi": ("오피스텔 매매", "trade", ["excluUseAr", "전용면적"], "전용면적", ["offiNm", "단지"], "biz", "오피스텔 매매 실거래가 자료", "15126464"),
    "land": ("토지 매매", "trade", ["dealArea", "거래면적"], "거래면적", [], "land", "토지 매매 실거래가 자료", "15126466"),
    "nrg": ("상업업무용 매매", "trade", ["buildingAr", "건물면적"], "건물면적", [], "biz", "상업업무용 부동산 매매 실거래가 자료", "15126463"),
    "indu": ("공장·창고 등 매매", "trade", ["buildingAr", "건물면적"], "건물면적", [], "biz", "공장 및 창고 등 부동산 매매 실거래가 자료", "15126470"),
    "apt_rent": ("아파트 전월세", "rent", ["excluUseAr", "전용면적"], "전용면적", ["aptNm", "아파트"], "apt", "아파트 전월세 실거래가 자료", "15126474"),
    "rh_rent": ("연립다세대 전월세", "rent", ["excluUseAr", "전용면적"], "전용면적", ["mhouseNm", "연립다세대"], "house", "연립다세대 전월세 실거래가 자료", "15126473"),
    "sh_rent": ("단독/다가구 전월세", "rent", ["totalFloorAr", "계약면적", "연면적"], "연면적", [], "house", "단독/다가구 전월세 실거래가 자료", "15126472"),
    "offi_rent": ("오피스텔 전월세", "rent", ["excluUseAr", "전용면적"], "전용면적", ["offiNm", "단지"], "biz", "오피스텔 전월세 실거래가 자료", "15126475"),
}
GEO_NAME = {"apt": "아파트 매매", "apt_silv": "아파트 분양권 전매", "rh": "연립다세대 매매", "sh": "단독/다가구 매매", "offi": "오피스텔 매매", "land": "토지 매매",
            "nrg": "상업업무용 매매", "indu": "공장·창고 등 매매", "apt_rent": "아파트 전월세", "rh_rent": "연립다세대 전월세", "sh_rent": "단독/다가구 전월세",
            "offi_rent": "오피스텔 전월세"}
FIRST = {"apt_silv": "200706", "apt_rent": "201101", "rh_rent": "201101", "sh_rent": "201101", "offi_rent": "201101"}  # 그 밖은 200601(fetch_rtms.py 와 같음)
SIDO_SHORT = {"11": "서울", "26": "부산", "27": "대구", "28": "인천", "29": "광주", "30": "대전", "31": "울산", "36": "세종", "41": "경기", "42": "강원", "43": "충북",
              "44": "충남", "45": "전북", "46": "전남", "47": "경북", "48": "경남", "50": "제주", "51": "강원", "52": "전북", "12": "전남광주"}
SIDO_ORDER = ["11", "26", "27", "28", "29", "30", "31", "36", "41", "51", "42", "43", "44", "52", "45", "12", "46", "47", "48", "50"]
BANDS = [("~60", 0, 60), ("60~85", 60, 85), ("85~102", 85, 102), ("102~135", 102, 135), ("135~", 135, 1e9)]  # 전용면적(㎡) 초과~이하
BAND_TYPES = ("apt", "apt_silv", "offi")
CX_TYPES = ("apt", "apt_rent", "rh", "rh_rent")  # 단지(건물)별 집계(재테크 점검 단지 점검·급지 판정)
DONG_TYPES = ("apt", "rh", "sh")
EXT_TYPES = ("apt", "rh", "apt_rent", "rh_rent")  # 층별 가격·이사철·신고가·직거래·해제·매수자·등기·전세 만기(급지 판정 관리자 화면)
CANCELS = {}  # (유형, 시군구) → 달별 해제 신고 건수  # 법정동 × 준공연도대 집계(급지 판정, scripts/build_grade.py)
RENT_BAND_TYPES = ("apt_rent",)  # 전월세 면적대(재테크 점검 임대수익률·전세가율, scripts/build_invest.py). 실거래 화면 면적대 칸(band)과 구조가 달라 bandr 로 따로 둠
UQ = 4  # ㎡당 중위값 소수 자리(만 원 넷째 자리 = 1원). 화면(0~1자리)이 다시 반올림하므로 넉넉히 담는다


# ───────── 도우미 ─────────
def mi(ym):
    return int(ym[:4]) * 12 + int(ym[4:6]) - 1


def ym_of(m):
    return "%d%02d" % (m // 12, m % 12 + 1)


def rnd(x, d=0):
    """0.5는 올림(화면 toLocaleString과 같은 쪽)."""
    if x is None:
        return None
    p = 10 ** d
    v = int(abs(x) * p + 0.5 + 1e-9) / p
    v = -v if x < 0 else v
    return int(v) if d == 0 else v


def med(a, d=0):
    return rnd(statistics.median(a), d) if a else None


def num(s):
    s = (s or "").replace(",", "").strip()
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def pick(head, cands):
    for c in cands:
        if c in head:
            return head.index(c)
    return None


def complete_month(asof):
    """신고 기한(계약 달 마지막 날부터 30일)이 지난 가장 늦은 달."""
    y, m = asof.year, asof.month
    for k in range(0, 4):
        t = ym_of(mi("%d%02d" % (y, m)) - k)
        nxt = date(int(t[:4]) + (1 if t[4:] == "12" else 0), 1 if t[4:] == "12" else int(t[4:]) + 1, 1)
        if nxt - timedelta(days=1) + timedelta(days=30) < asof:
            return t
    return ym_of(mi("%d%02d" % (y, m)) - 4)


def dump_gz(p, obj):
    """시군구 실거래 파일은 gzip으로(p 는 …/x.json, 실제 파일은 …/x.json.gz)"""
    return gzjson.write(p, json.dumps(obj, ensure_ascii=False, separators=(",", ":")))


def dump(p, obj):
    p.parent.mkdir(parents=True, exist_ok=True)
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    if p.exists() and p.read_text(encoding="utf-8") == s:
        return len(s.encode("utf-8"))
    p.write_text(s, encoding="utf-8")
    return len(s.encode("utf-8"))


def ymd8(s, y=None, m=None):
    """'24.05.10'·'2024-05-10'·'20240510' → 20240510(정수), 없으면 0."""
    s = (s or "").strip()
    if not s or s in ("-", "0"):
        return 0
    d = re.sub(r"\D", "", s)
    if len(d) == 6 and "." in s:  # yy.mm.dd
        d = ("20" if int(d[:2]) < 70 else "19") + d
    return int(d[:8]) if len(d) >= 8 else 0


# ───────── 지역 ─────────
def sgg_disp(nm):
    nm = (nm or "").strip()
    m = re.match(r"^(.+?시)(.+구)$", nm)
    return m.group(1) + " " + m.group(2) if m and " " not in nm else nm


def regions():
    """지금 시군구(조회 코드), 예전 코드 → 지금 코드(하나), 예전 코드 → {법정동 이름: 지금 코드}(여럿으로 나뉜 곳)."""
    c = json.loads((D / "sgg_codes.json").read_text(encoding="utf-8"))
    sido_full = c["sido"]
    sgg = []
    for code, x in c["sgg"].items():
        if not x.get("leaf"):
            continue
        nm = "세종특별자치시" if code == "36110" else sgg_disp(x["name"])
        sgg.append((code, nm, SIDO_SHORT.get(x["sido"], sido_full.get(x["sido"], x["sido"])), x["sido"], sido_full.get(x["sido"], "")))
    order = {s: i for i, s in enumerate(SIDO_ORDER)}
    sgg.sort(key=lambda r: (order.get(r[3], 99), r[0]))
    alias, multi = {}, {}
    for oc, o in (c.get("old") or {}).items():
        to = o.get("to") or []
        if len(to) == 1:
            alias[oc] = to[0]
        elif to:
            mp = {}
            for t in to:
                for dn in c["sgg"].get(t, {}).get("dongs") or []:
                    mp.setdefault(dn, t)
            multi[oc] = (mp, to[0])
    bjd = {code: x.get("bjd") or {} for code, x in c["sgg"].items()}
    return sgg, alias, multi, bjd, sido_full


SGG, ALIAS, MULTI, BJD, SIDO_FULL = regions() if (D / "sgg_codes.json").exists() else ([], {}, {}, {}, {})
SGG_CODES = {r[0] for r in SGG}


def target(code, dong):
    """조회 코드·법정동 이름 → 지금 시군구 코드."""
    if code in SGG_CODES:
        return code
    if code in ALIAS:
        return ALIAS[code]
    if code in MULTI:
        mp, dflt = MULTI[code]
        d0 = (dong or "").split(" ")[0]
        return mp.get(dong) or mp.get(d0) or dflt
    return None


def components():
    """원자료 조각의 시도(코드 앞 두 자리)를 예전 코드로 이어진 묶음으로. 돌려주는 것: [(조각 시도 집합, 지금 시군구 코드 집합)]."""
    par = {}

    def f(x):
        par.setdefault(x, x)
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x

    def u(a, b):
        par[f(a)] = f(b)
    for code in SGG_CODES:
        f(code[:2])
    for oc, t in ALIAS.items():
        u(oc[:2], t[:2])
    for oc, (mp, dflt) in MULTI.items():
        for t in set(mp.values()) | {dflt}:
            u(oc[:2], t[:2])
    groups = {}
    for x in list(par):
        groups.setdefault(f(x), set()).add(x)
    out = []
    for g in groups.values():
        out.append((g, {c for c in SGG_CODES if c[:2] in g}))
    out.sort(key=lambda x: min(SIDO_ORDER.index(s) if s in SIDO_ORDER else 99 for s in x[0]))
    return out


# ───────── 한 유형·한 묶음 읽기 ─────────
class Rec:
    """거래 한 건. 줄이 많아 dict 대신 칸을 정해 둔 객체로 메모리를 줄인다(x["m"] 꼴로도 읽음)."""
    __slots__ = ("c", "m", "dong", "area", "jibun", "floor", "day", "gbn", "name", "by", "jimok", "use", "buse", "btype", "htype",
                 "ctype", "cterm", "own", "plot", "v", "u", "dep", "rent", "x", "share", "g", "rgst", "buyer")

    def __init__(self, **kw):
        for k, v in kw.items():
            setattr(self, k, v)

    def __getitem__(self, k):
        return getattr(self, k)

    def __setitem__(self, k, v):
        setattr(self, k, v)

    def get(self, k, d=None):
        return getattr(self, k, d)


IX_NAMES = {"amt": ["dealAmount", "거래금액"], "dong": ["umdNm", "법정동"], "jibun": ["jibun", "지번"], "cdt": ["cdealType", "해제여부"], "cdd": ["cdealDay", "해제사유발생일"],
            "share": ["shareDealingType", "지분거래구분"], "dep": ["deposit", "보증금액"], "rent": ["monthlyRent", "월세금액"], "floor": ["floor", "층"], "day": ["dealDay", "일"],
            "gbn": ["dealingGbn", "거래유형"], "by": ["buildYear", "건축년도"], "jimok": ["jimok", "지목"], "use": ["landUse", "용도지역"], "buse": ["buildingUse", "건물주용도"],
            "btype": ["buildingType", "유형"], "htype": ["houseType", "주택유형"], "ctype": ["contractType", "계약구분"], "cterm": ["contractTerm", "계약기간"],
            "own": ["ownershipGbn", "분양/입주권"], "plot": ["plottageAr", "대지면적", "landAr", "대지권면적"], "rgst": ["rgstDate", "등기일자"], "buyer": ["buyerGbn", "매수자"],
            "seller": ["slerGbn", "매도자"], "pdep": ["preDeposit", "종전계약보증금"], "prent": ["preMonthlyRent", "종전계약월세"], "broker": ["estateAgentSggNm", "중개사소재지"],
            "dong2": ["aptDong", "동"], "road": ["roadNm", "도로명"], "rbon": ["roadNmBonbun"], "rbu": ["roadNmBubun"]}


def dup_cells(t):
    """같은 (지금 시군구, 달)을 둘 이상의 조회 코드로 받은 칸(겹친 거래를 하나만 쓰려고)."""
    p = RAW / t / "_index.csv"
    src = {}
    if p.exists():
        with open(p, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                c = r["LAWD_CD"]
                tg = {c} if c in SGG_CODES else {ALIAS[c]} if c in ALIAS else (set(MULTI[c][0].values()) | {MULTI[c][1]}) if c in MULTI else set()
                for x in tg:
                    src.setdefault((x, r["DEAL_YMD"]), set()).add(c)
    return {k for k, v in src.items() if len(v) > 1}


def read_group(t, sds, dups, geo_rows):
    """유형 t 의 시도 묶음 sds 조각을 모두 읽는다. 돌려주는 것: (거래 목록, 원자료 정보). geo_rows 에는 지도용 줄(해제 거래 포함)."""
    nm, kind, area_c, area_nm, name_c = TYPES[t][:5]
    d = RAW / t
    files = sorted(p for p in d.glob("[0-9][0-9][0-9][0-9]_[0-9][0-9].csv.gz") if p.name[5:7] in sds) if d.exists() else []
    deals, info = [], {"rows": 0, "cancel": 0, "share": 0, "bad": 0, "dup": 0, "fields": set(), "files": [], "lost": 0}
    pend = {}  # 겹칠 수 있는 칸: (시군구, 달) → {조회 코드: [(열쇠, 줄 정보)]}
    for f in files:
        with gzip.open(f, "rt", encoding="utf-8", newline="") as fh:
            r = csv.reader(fh)
            head = next(r, None)
            if not head:
                continue
            info["fields"].update(head[2:])
            ix = {k: pick(head, v) for k, v in IX_NAMES.items()}
            ix["area"] = pick(head, area_c)
            ix["name"] = pick(head, name_c or ["__none__"])
            skip = {i for i, h in enumerate(head) if h in ("LAWD_CD", "sggCd", "sggNm", "regionalCode")}
            n_rows = 0
            for row in r:
                n_rows += 1
                g = lambda k: (row[ix[k]].strip() if ix[k] is not None and ix[k] < len(row) else "")  # noqa: E731
                code = target(row[0], g("dong"))
                if code is None:
                    info["lost"] += 1
                    continue
                ym = row[1]
                if (code, ym) in dups:
                    key = tuple(x for i, x in enumerate(row) if i not in skip and i > 1)
                    pend.setdefault((code, ym), {}).setdefault(row[0], []).append((key, row, ix))
                    continue
                take(t, kind, code, ym, row, ix, g, deals, info, geo_rows)
            info["rows"] += n_rows
            info["files"].append({"path": str(f.relative_to(ROOT)) if str(f).startswith(str(ROOT)) else f.name, "rows": n_rows, "bytes": f.stat().st_size, "year": f.name[:4], "sd": f.name[5:7]})
    # 겹친 칸: 같은 거래(조회 코드를 뺀 모든 항목이 같음)는 조회 코드마다 센 수 가운데 큰 수만큼만 쓴다
    for (code, ym), bysrc in sorted(pend.items()):
        cnt, first = Counter(), {}
        for src, lst in sorted(bysrc.items()):
            c1 = Counter(k for k, _, _ in lst)
            for k, n in c1.items():
                if n > cnt[k]:
                    cnt[k] = n
            for k, row, ix in lst:
                first.setdefault(k, (row, ix))
        total = sum(len(v) for v in bysrc.values())
        used = 0
        for k in sorted(cnt):
            row, ix = first[k]
            g = lambda kk, row=row, ix=ix: (row[ix[kk]].strip() if ix[kk] is not None and ix[kk] < len(row) else "")  # noqa: E731
            for _ in range(cnt[k]):
                take(t, kind, code, ym, row, ix, g, deals, info, geo_rows)
                used += 1
        info["dup"] += total - used
    return deals, info


def take(t, kind, code, ym, row, ix, g, deals, info, geo_rows):
    cancel = g("cdt").upper() == "O" or bool(g("cdd"))
    share = "지분" in g("share")
    a = num(g("area"))
    gi = lambda k: sys.intern(g(k))  # noqa: E731
    rec = Rec(c=sys.intern(code), m=sys.intern(ym), dong=gi("dong"), area=a, jibun=g("jibun"), floor=gi("floor"), day=gi("day"),
              gbn=gi("gbn"), name=gi("name"), by=gi("by"), jimok=gi("jimok"), use=gi("use"), buse=gi("buse"),
              btype=gi("btype"), htype=gi("htype"), ctype=gi("ctype"), cterm=gi("cterm"), own=gi("own"), plot=num(g("plot")), x=cancel, share=share,
              rgst=gi("rgst"), buyer=gi("buyer"))
    if kind == "trade":
        v = num(g("amt"))
        rec["v"] = v
        rec["u"] = v / a if v and a and a > 0 else None
    else:
        dep, rent = num(g("dep")), num(g("rent"))
        rec["dep"] = dep
        rec["rent"] = rent
        rec["u"] = (dep or 0.0) / a if a and a > 0 else None
    geo_rows.append((rec, {k: g(k) for k in ("rgst", "buyer", "seller", "pdep", "prent", "broker", "dong2", "road", "rbon", "rbu", "cdd") if ix.get(k) is not None}))
    if cancel:
        info["cancel"] += 1
        CANCELS.setdefault((t, code), Counter())[ym] += 1
        return
    if share:
        info["share"] += 1
        return
    if kind == "trade":
        if not rec["v"] or rec["v"] <= 0:
            info["bad"] += 1
            return
    else:
        if rec["dep"] is None and rec["rent"] is None:
            info["bad"] += 1
            return
        rec["dep"] = rec["dep"] or 0.0
        rec["rent"] = rec["rent"] or 0.0
    deals.append(rec)


def asof_of(t):
    """이 유형 자료를 마지막으로 받은 날(받기 기록 _index.csv 의 가장 늦은 날)."""
    p = RAW / t / "_index.csv"
    best = None
    if p.exists():
        with open(p, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                if r.get("fetched") and (best is None or r["fetched"] > best):
                    best = r["fetched"]
    return date.fromisoformat(best) if best else None


def index_cov(t):
    """_index.csv: 받기를 마친 (지금 시군구, 달) 집합과 받은 달 범위."""
    p = RAW / t / "_index.csv"
    done, months = set(), set()
    if p.exists():
        with open(p, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                c = r["LAWD_CD"]
                tg = [c] if c in SGG_CODES else [ALIAS[c]] if c in ALIAS else sorted(set(MULTI[c][0].values()) | {MULTI[c][1]}) if c in MULTI else []
                for x in tg:
                    done.add((x, r["DEAL_YMD"]))
                months.add(r["DEAL_YMD"])
    return done, months


def progress(t, done, months):
    if not months:
        return None
    first = FIRST.get(t, "200601")
    try:
        pf = (json.loads((D / "probe.json").read_text(encoding="utf-8")).get("types") or {}).get(t, {}).get("first")
        if pf:
            first = min(first, pf)
    except (OSError, ValueError):
        pass
    last = max(months)
    n_all = len(SGG) * (mi(last) - mi(first) + 1)
    got = sum(1 for (c, m) in done if first <= m <= last)
    return {"first": first, "last": last, "done": got, "all": n_all, "from": min(months)}


# ───────── 집계 ─────────
def stats_trade(ds):
    vs = [x["v"] for x in ds]
    us = [x["u"] for x in ds if x["u"] is not None]
    return [len(ds), med(vs), med(us, UQ)]


def stats_rent(ds):
    j = [x for x in ds if x["rent"] == 0]
    w = [x for x in ds if x["rent"] > 0]
    return [len(j), med([x["dep"] for x in j]), med([x["u"] for x in j if x["u"] is not None], UQ),
            len(w), med([x["dep"] for x in w]), med([x["rent"] for x in w], 1)]


def build_group(t, deals, codes, frame):
    """한 시도 묶음의 시군구 파일. frame = (첫 달, 끝 달, 기준 달). 돌려주는 것: {코드: 분석 자료}, {코드: 비교 줄}, {시도: 비교 기준값}, 창 안 거래."""
    nm, kind = TYPES[t][:2]
    t0, t1, done = frame
    m0, m1 = mi(t0), mi(t1)
    n = m1 - m0 + 1
    st = stats_trade if kind == "trade" else stats_rent
    keys = ["n", "p", "u"] if kind == "trade" else ["nj", "dj", "uj", "nw", "dw", "rw"]
    dm = mi(done)
    win, prev = (dm - 11, dm), (dm - 23, dm - 12)
    by_sgg = {}
    for x in deals:
        by_sgg.setdefault(x["c"], []).append(x)

    def series(ds):
        cell = [[] for _ in range(n)]
        for x in ds:
            k = mi(x["m"]) - m0
            if 0 <= k < n:
                cell[k].append(x)
        out = {k: [] for k in keys}
        for c in cell:
            for k, v in zip(keys, st(c)):
                out[k].append(v if v is not None else (0 if k.startswith("n") else None))
        return out

    def pooled(ds, w):
        return st([x for x in ds if w[0] <= mi(x["m"]) <= w[1]])

    def yearly(xs):
        yy = {}
        for x in xs:
            yy.setdefault(x["m"][:4], []).append(x)
        return [[int(y)] + st(yy[y]) for y in sorted(yy)]
    per, cmp_rows = {}, {}
    for code, nm2, sido, sd2, sdf in SGG:
        if code not in codes:
            continue
        ds = by_sgg.get(code, [])
        if not ds:
            continue
        o = {"code": code, "name": nm2, "sido": sido, "sidoName": sdf, "type": t, "t0": t0, "t1": t1, "done": done}
        o.update(series(ds))
        dong = {}
        for x in ds:
            dong.setdefault(x["dong"] or "(동 표시 없음)", []).append(x)
        dd = {}
        for k in sorted(dong):
            xs = dong[k]
            mc = Counter(mi(x["m"]) - m0 for x in xs)
            dd[k] = {"y": yearly(xs), "l": pooled(xs, win), "q": pooled(xs, prev), "m": [[i, mc[i]] for i in sorted(mc)]}
        o["dong"] = dd
        o["year"] = yearly(ds)
        if t in BAND_TYPES:
            bb = {}
            for lab, lo, hi in BANDS:
                xs = [x for x in ds if x["area"] is not None and lo < x["area"] <= hi]
                bb[lab] = {"y": yearly(xs), "l": pooled(xs, win), "q": pooled(xs, prev)}
            o["band"] = bb
        if t in RENT_BAND_TYPES:  # [전세 건수, 전세 보증금 중위, 전세 ㎡당 중위, 월세 건수, 월세 보증금 중위, 월세 중위], 최근 12개월(l)·앞 12개월(q)
            o["bandr"] = {lab: {"l": pooled(xs, win), "q": pooled(xs, prev)} for lab, lo, hi in BANDS
                          for xs in [[x for x in ds if x["area"] is not None and lo < x["area"] <= hi]]}
        if t in EXT_TYPES:
            dump_gz(D / "sgg" / code / ("ext_%s.json" % t), ext_trade(ds, win, prev, t, code) if kind == "trade" else ext_rent(ds, win))
        if t in DONG_TYPES:
            dump_gz(D / "sgg" / code / ("dong_%s.json" % t), dongs(ds, win, prev))
        if t in CX_TYPES:  # 아파트 단지별(재테크 점검 단지 점검, scripts/build_invest.py): data/rtms/sgg/<코드>/cx_<유형>.json
            dump_gz(D / "sgg" / code / ("cx_%s.json" % t), complexes(ds, win, prev, pooled, yearly))
        cats = {"land": [("jimok", "지목"), ("use", "용도지역")], "nrg": [("buse", "건물 용도"), ("use", "용도지역")],
                "indu": [("buse", "건물 용도"), ("use", "용도지역")], "sh": [("htype", "주택 유형")], "rh": [("htype", "주택 유형")],
                "sh_rent": [("htype", "주택 유형")], "rh_rent": [("htype", "주택 유형")], "apt_silv": [("own", "분양권·입주권")]}.get(t, [])
        cc = {}
        for key, label in cats:
            gg = {}
            for x in ds:
                if x[key]:
                    gg.setdefault(x[key], []).append(x)
            if gg:
                cc[key] = {"label": label, "items": {k: {"y": yearly(gg[k]), "l": pooled(gg[k], win), "q": pooled(gg[k], prev)} for k in sorted(gg)}}
        if cc:
            o["cat"] = cc
        rec = [x for x in ds if mi(x["m"]) >= m1 - 2]
        rec.sort(key=lambda x: (x["m"], x["day"].zfill(2), x["dong"], x["jibun"], x["name"], x["floor"], x.get("v") or 0, x.get("dep") or 0, x.get("rent") or 0, x["area"] or 0), reverse=True)
        o["recent"] = recent_rows(t, kind, rec)
        per[code] = o
        cmp_rows[code] = {"l": pooled(ds, win), "q": pooled(ds, prev)}
    refs, wins = {}, []
    for sd2 in sorted({r[3] for r in SGG if r[0] in codes}):
        ds = [x for code, _, _, s2, _ in SGG if s2 == sd2 and code in codes for x in by_sgg.get(code, [])]
        if ds:
            refs[SIDO_SHORT.get(sd2, sd2)] = {"l": pooled(ds, win), "q": pooled(ds, prev)}
    wins = [x for x in deals if prev[0] <= mi(x["m"]) <= win[1]]
    return per, cmp_rows, refs, wins, (win, prev, keys)


def complexes(ds, win, prev, pooled, yearly):
    """단지(법정동|지번|단지명 — 지도 화면 장소 id 와 같음)마다 면적대별 최근 12개월(l)·앞 12개월(q) 집계와 해마다 ㎡당 중위(y).
    최근 24개월에 거래가 있는 단지만. 해제·지분 거래는 지역 집계와 같이 뺀 상태(deals)."""
    by = {}
    for x in ds:
        by.setdefault("%s|%s|%s" % (x["dong"], x["jibun"], x["name"]), []).append(x)
    out = {}
    for sid in sorted(by):
        xs = by[sid]
        rec = [x for x in xs if prev[0] <= mi(x["m"]) <= win[1]]
        if not rec:
            continue
        bc = Counter(x["by"] for x in xs if x["by"])
        o = {"nm": xs[0]["name"], "by": int(bc.most_common(1)[0][0]) if bc and bc.most_common(1)[0][0].isdigit() else None, "b": {}}
        for lab, lo, hi in [("전체", -1, 1e9)] + BANDS:
            bx = [x for x in rec if x["area"] is not None and lo < x["area"] <= hi] if lab != "전체" else rec
            if bx:
                o["b"][lab] = [pooled(bx, win), pooled(bx, prev)]
        if getattr(xs[0], "v", None) is not None:  # 매매만: 해마다 [연도, 건수, 중위 금액, ㎡당 중위](고점 대비 계산용), 층 묶음별 가격 차이(최근 24개월)
            o["y"] = yearly(xs)
            fl = floor_prem(rec)
            if fl:
                o["fl"] = fl
        out[sid] = o
    return out


def bandof(a):
    if a is None:
        return None
    for lab, lo, hi in BANDS:
        if lo < a <= hi:
            return lab
    return None


def flb(f):
    """층 묶음(지하·0층은 뺌)"""
    try:
        f = int(float(f))
    except (TypeError, ValueError):
        return None
    if f <= 0:
        return None
    return "1~3층" if f <= 3 else "4~10층" if f <= 10 else "11~20층" if f <= 20 else "21층 이상"


def floor_prem(xs):
    """같은 단지·같은 면적대(거래 5건 이상) ㎡당 중위 대비 층 묶음별 차이(%) — {층 묶음: [건수, 중위 차이 %]}"""
    grp = {}
    for x in xs:
        if x["u"]:
            grp.setdefault((x["dong"], x["jibun"], x["name"], bandof(x["area"])), []).append(x)
    fb = {}
    for xs2 in grp.values():
        if len(xs2) < 5:
            continue
        m = statistics.median([x["u"] for x in xs2])
        for x in xs2:
            b = flb(x["floor"])
            if b:
                fb.setdefault(b, []).append(x["u"] / m - 1)
    return {b: [len(v), rnd(statistics.median(v) * 100, 2)] for b, v in fb.items()}


def ext_trade(ds, win, prev, t, code):
    """시군구 매매: 층별 가격 차이(최근 24개월), 이사철(마지막 완결 5개 해 달별 거래 비중·㎡당 가격 차이), 신고가(최근 12개월),
    직거래·해제·매수자 구분·등기 미완료(최근 12개월, 등기는 계약 뒤 3개월 넘은 거래만)"""
    W = [x for x in ds if win[0] <= mi(x["m"]) <= win[1]]
    o = {"fl": floor_prem([x for x in ds if prev[0] <= mi(x["m"]) <= win[1]])}
    ly = int(ym_of(win[1])[:4]) - 1
    mo = {m: [] for m in range(1, 13)}
    for y in range(ly - 4, ly + 1):
        xs = [x for x in ds if int(x["m"][:4]) == y]
        if len(xs) < 24:
            continue
        mu = statistics.median([x["u"] for x in xs if x["u"]])
        for m in range(1, 13):
            xm = [x for x in xs if int(x["m"][4:6]) == m]
            us = [x["u"] for x in xm if x["u"]]
            mo[m].append((len(xm) / len(xs) * 100, (statistics.median(us) / mu - 1) * 100 if len(us) >= 3 else None))
    o["mo"] = [[m, rnd(statistics.mean(a for a, _ in v), 2) if v else None, rnd(statistics.mean(b for _, b in v if b is not None), 2) if any(b is not None for _, b in v) else None, len(v)] for m, v in mo.items()]
    # 신고가: 같은 단지·면적대에서 앞선 거래(3건 이상)의 최고가를 넘은 거래
    grp = {}
    for x in ds:
        grp.setdefault((x["dong"], x["jibun"], x["name"], bandof(x["area"])), []).append(x)
    nh, lst = 0, []
    for k, xs in grp.items():
        xs = sorted(xs, key=lambda x: (x["m"], x["day"] or ""))
        mx, n = None, 0
        for x in xs:
            if n >= 3 and x["v"] > mx and win[0] <= mi(x["m"]) <= win[1]:
                nh += 1
                lst.append(["%s|%s|%s" % k[:3], k[3], x["m"] + (x["day"] or "").zfill(2), x["v"], mx])
            mx = x["v"] if mx is None else max(mx, x["v"])
            n += 1
    lst.sort(key=lambda z: z[2], reverse=True)
    o["nh"] = [nh, len(W), lst[:30]]
    o["dt"] = [sum(1 for x in W if "직거래" in (x["gbn"] or "")), len(W)]
    cc = CANCELS.get((t, code)) or {}
    o["cx"] = [sum(v for m, v in cc.items() if win[0] <= mi(m) <= win[1]), len(W)]
    o["by"] = dict(Counter((x["buyer"] or "미상") for x in W))
    el = [x for x in W if mi(x["m"]) <= win[1] - 3]
    hasr = [x for x in el if x["rgst"] is not None]
    o["rg"] = [len(el), sum(1 for x in el if not (x["rgst"] or "").strip())]
    return o


def ext_rent(ds, win):
    """시군구 전월세: 전세(월세 0) 만기 도래 — 자료 기준달 다음 12개월에 끝나는 전세 계약 수와 보증금 중위.
    계약기간(예: 26.01~28.01)이 있으면 그 끝 달, 없으면 계약달 + 24개월."""
    end = {}
    for x in ds:
        if x["rent"]:
            continue
        e = None
        ct = (x["cterm"] or "").strip()
        if "~" in ct:
            try:
                yy, mm = ct.split("~")[1].strip().split(".")[:2]
                e = (2000 + int(yy)) * 12 + int(mm) - 1
            except ValueError:
                e = None
        if e is None:
            e = mi(x["m"]) + 24
        if win[1] < e <= win[1] + 12:
            end.setdefault(e, []).append(x["dep"])
    # 전월세 전환율: 최근 12개월, 같은 단지·같은 면적대의 전세 보증금 중위(전세 3건 이상)와 그 단지 월세 거래를 짝지어 월세 × 12 ÷ (전세 중위 − 월세 보증금) → 거래별 값의 중위
    W = [x for x in ds if win[0] <= mi(x["m"]) <= win[1]]
    grp = {}
    for x in W:
        grp.setdefault((x["dong"], x["jibun"], x["name"], bandof(x["area"])), []).append(x)
    cv = []
    for xs in grp.values():
        js = [x["dep"] for x in xs if not x["rent"] and x["dep"]]
        if len(js) < 3:
            continue
        jm = statistics.median(js)
        for x in xs:
            if x["rent"] and jm > (x["dep"] or 0):
                cv.append(x["rent"] * 12 / (jm - (x["dep"] or 0)) * 100)
    return {"ex": [[ym_of(m), len(end.get(m, [])), med(end.get(m, []))] for m in range(win[1] + 1, win[1] + 13)],
            "cv": [len(cv), rnd(statistics.median(cv), 2) if cv else None]}


def byband(by):
    """준공연도 5년 묶음(1990 이하·1991~1995 … 2021 이후)"""
    try:
        y = int(by)
    except (TypeError, ValueError):
        return None
    if y < 1900:
        return None
    if y <= 1990:
        return "~1990"
    if y >= 2021:
        return "2021~"
    a = 1991 + (y - 1991) // 5 * 5
    return "%d~%d" % (a, a + 4)


def dongs(ds, win, prev):
    """법정동마다 준공연도대별 최근 12개월(l)·앞 12개월(q) [건수, 거래금액 중위, 면적(㎡)당 중위, 대지 ㎡당 중위]와 해마다 [연도, 건수, ㎡당 중위, 대지 ㎡당 중위]
    면적: 아파트·연립다세대 전용면적, 단독·다가구 연면적. 대지 ㎡당은 대지면적이 있는 거래만(단독·다가구)."""
    def st4(xs):
        if not xs:
            return [0, None, None, None]
        pu = [x["v"] / x["plot"] for x in xs if x["v"] and x["plot"] and x["plot"] > 0]
        return [len(xs), med([x["v"] for x in xs if x["v"]]), med([x["u"] for x in xs if x["u"]], 4), med(pu, 4)]
    by = {}
    for x in ds:
        by.setdefault(x["dong"], []).append(x)
    out = {}
    for dg in sorted(by):
        xs = by[dg]
        o = {"a": {}, "y": []}
        groups = {"전체": xs}
        for x in xs:
            b = byband(x["by"])
            if b:
                groups.setdefault(b, []).append(x)
        for gk, gx in groups.items():
            l = [x for x in gx if win[0] <= mi(x["m"]) <= win[1]]
            q = [x for x in gx if prev[0] <= mi(x["m"]) <= prev[1]]
            if l or q:
                o["a"][gk] = {"l": st4(l), "q": st4(q)}
        yy = {}
        for x in xs:
            yy.setdefault(int(x["m"][:4]), []).append(x)
        o["y"] = [[y] + st4(v)[:1] + st4(v)[2:] for y, v in sorted(yy.items())]
        if o["a"]:
            out[dg] = o
    return out


def recent_rows(t, kind, rec):
    if kind == "trade":
        cols = {"land": ["계약일", "법정동", "지번", "지목", "용도지역", "거래면적(㎡)", "거래금액(만 원)", "거래유형"],
                "nrg": ["계약일", "법정동", "지번", "건물 용도", "용도지역", "건물면적(㎡)", "층", "거래금액(만 원)", "거래유형"],
                "indu": ["계약일", "법정동", "지번", "건물 용도", "용도지역", "건물면적(㎡)", "층", "거래금액(만 원)", "거래유형"],
                "sh": ["계약일", "법정동", "지번", "주택 유형", "연면적(㎡)", "대지면적(㎡)", "건축년도", "거래금액(만 원)", "거래유형"],
                }.get(t, ["계약일", "법정동", "단지명", "지번", "전용면적(㎡)", "층", "건축년도", "거래금액(만 원)", "거래유형"])
    else:
        cols = ["계약일", "법정동", "단지명", "지번", ("연면적(㎡)" if t == "sh_rent" else "전용면적(㎡)"), "층", "보증금(만 원)", "월세(만 원)", "계약 구분"]
        if t == "sh_rent":
            cols = ["계약일", "법정동", "주택 유형", "연면적(㎡)", "보증금(만 원)", "월세(만 원)", "계약 구분", "계약 기간"]
    out = []
    for x in rec:
        day = "%s-%s-%s" % (x["m"][:4], x["m"][4:], x["day"].zfill(2)) if x["day"] else "%s-%s" % (x["m"][:4], x["m"][4:])
        ar = "" if x["area"] is None else ("%.2f" % x["area"]).rstrip("0").rstrip(".")
        pl = "" if x["plot"] is None else ("%.2f" % x["plot"]).rstrip("0").rstrip(".")
        v = "" if kind != "trade" else str(rnd(x["v"]))
        row = {"계약일": day, "법정동": x["dong"], "단지명": x["name"], "지번": x["jibun"], "전용면적(㎡)": ar, "연면적(㎡)": ar, "거래면적(㎡)": ar,
               "건물면적(㎡)": ar, "대지면적(㎡)": pl, "층": x["floor"], "건축년도": x["by"], "거래금액(만 원)": v, "거래유형": x["gbn"],
               "지목": x["jimok"], "용도지역": x["use"], "건물 용도": x["buse"], "주택 유형": x["htype"],
               "보증금(만 원)": "" if kind == "trade" else str(rnd(x["dep"])), "월세(만 원)": "" if kind == "trade" else str(rnd(x["rent"])),
               "계약 구분": x["ctype"], "계약 기간": x["cterm"]}
        out.append([row[c] for c in cols])
    return {"cols": cols, "rows": out}


# ───────── 지도 파일(data/rtms/geo) ─────────
AGG_TYPES = ("sh", "land", "nrg", "indu", "sh_rent")  # 지번을 가리거나(예: 1**) 단지 이름이 없는 유형: 법정동(+공개된 지번)마다 한 곳


def geo_cols(t, fields):
    kind = TYPES[t][1]
    f = set(fields)
    has = lambda *ks: any(k in f for k in ks)  # noqa: E731
    cols = ["ymd"]
    if t != "land" and has(*TYPES[t][2]):
        cols.append("area")
    if has("plottageAr", "landAr", "대지면적", "대지권면적") or t == "land":
        cols.append("larea")
    if has("floor", "층"):
        cols.append("floor")
    if kind == "trade":
        cols += ["price", "cancel"]
        if has("dealingGbn"):
            cols.append("dtype")
        if has("rgstDate"):
            cols.append("rgst")
        if has("buyerGbn"):
            cols.append("buyer")
        if has("slerGbn"):
            cols.append("seller")
        if has("shareDealingType"):
            cols.append("share")
        if has("jimok"):
            cols.append("jimok")
        if has("landUse"):
            cols.append("use")
        if has("buildingUse"):
            cols.append("buse")
    else:
        cols += ["deposit", "rent"]
        if has("contractType"):
            cols.append("ctype")
        if has("contractTerm"):
            cols.append("term")
        if has("preDeposit"):
            cols.append("pdeposit")
        if has("preMonthlyRent"):
            cols.append("prent")
    if has("estateAgentSggNm"):
        cols.append("broker")
    if has("aptDong"):
        cols.append("dong2")
    return cols


def ival(s):
    v = num(s)
    return None if v is None else int(v) if v == int(v) else v


def geo_row(t, cols, rec, ex):
    out = []
    for c in cols:
        if c == "ymd":
            d = int(rec["day"]) if (rec["day"] or "").isdigit() else 0
            out.append(int(rec["m"]) * 100 + d)
        elif c == "area":
            out.append(None if rec["area"] is None else round(rec["area"], 2))
        elif c == "larea":
            v = rec["area"] if t == "land" else rec["plot"]
            out.append(None if v is None else round(v, 2))
        elif c == "floor":
            out.append(ival(rec["floor"]))
        elif c == "price":
            out.append(None if rec["v"] is None else int(round(rec["v"])))
        elif c == "deposit":
            out.append(None if rec["dep"] is None else int(round(rec["dep"])))
        elif c == "rent":
            out.append(None if rec["rent"] is None else int(round(rec["rent"])))
        elif c == "cancel":
            out.append(ymd8(ex.get("cdd")) or (1 if rec["x"] else 0))
        elif c == "dtype":
            out.append(rec["gbn"])
        elif c == "rgst":
            out.append(ymd8(ex.get("rgst")))
        elif c == "buyer":
            out.append(ex.get("buyer", ""))
        elif c == "seller":
            out.append(ex.get("seller", ""))
        elif c == "share":
            out.append(1 if rec["share"] else 0)
        elif c == "jimok":
            out.append(rec["jimok"])
        elif c == "use":
            out.append(rec["use"])
        elif c == "buse":
            out.append(rec["buse"])
        elif c == "ctype":
            out.append(rec["ctype"])
        elif c == "term":
            out.append(rec["cterm"])
        elif c == "pdeposit":
            out.append(ival(ex.get("pdep")))
        elif c == "prent":
            out.append(ival(ex.get("prent")))
        elif c == "broker":
            out.append(ex.get("broker", ""))
        elif c == "dong2":
            out.append(ex.get("dong2", ""))
    return out


def bjd_of(code, dong):
    b = BJD.get(code) or {}
    s = b.get(dong) or b.get((dong or "").replace("  ", " "))
    return code + s if s else None


def geo_sites(t, code, rows, cols):
    """(장소별 거래) 목록. rows: [(Rec, 덧붙은 항목)]."""
    agg = t in AGG_TYPES
    sites = {}
    for rec, ex in rows:
        name = "" if agg else rec["name"]
        sid = "%s|%s|%s" % (rec["dong"], rec["jibun"], name)
        s = sites.get(sid)
        if s is None:
            s = sites[sid] = {"id": sid, "dong": rec["dong"], "bjd": bjd_of(code, rec["dong"]), "jibun": rec["jibun"], "name": name, "_by": Counter(), "_road": Counter(), "d": []}
            if agg:
                s["agg"] = 1
        if rec["by"]:
            s["_by"][rec["by"]] += 1
        if ex.get("road"):
            rb = ex.get("road") + ((" " + str(int(ex["rbon"]))) if (ex.get("rbon") or "").strip("0").isdigit() else "") + (("-" + str(int(ex["rbu"]))) if (ex.get("rbu") or "").strip("0").isdigit() else "")
            s["_road"][rb] += 1
        s["d"].append(geo_row(t, cols, rec, ex))
    out = []
    for sid in sorted(sites):
        s = sites[sid]
        by = s.pop("_by")
        rd = s.pop("_road")
        if by:
            s["byear"] = int(by.most_common(1)[0][0]) if by.most_common(1)[0][0].isdigit() else None
        if rd:
            s["road"] = rd.most_common(1)[0][0]
        s["d"].sort(key=lambda r: [x if x is not None else -1 for x in r[:1]] + [json.dumps(r[1:], ensure_ascii=False)], reverse=True)
        out.append({k: s[k] for k in ("id", "dong", "bjd", "jibun", "name", "byear", "road", "agg", "d") if k in s})
    return out


def write_geo(t, code, sites, cols, cut=None):
    """한 시군구×유형 지도 파일. cut = 이 연도(yyyy)부터만 둔다. 18MB가 넘으면 기간으로 나눈다(새 기간이 앞). 돌려주는 것: (파일 이름들, 크기, 연도별 바이트)."""
    d = GEO / t
    d.mkdir(parents=True, exist_ok=True)
    for p in list(d.glob(code + ".json*")) + list(d.glob(code + ".*.json*")):
        p.unlink()
    if cut:
        sites = [dict(s, d=[r for r in s["d"] if r[0] // 10000 >= cut]) for s in sites]
        sites = [s for s in sites if s["d"]]
    if not sites:
        return [], 0, {}
    yb = Counter()
    for s in sites:
        for r in s["d"]:
            yb[r[0] // 10000] += len(json.dumps(r, ensure_ascii=False, separators=(",", ":")).encode("utf-8")) + 1
    obj = {"t": t, "sgg": code, "cols": cols, "sites": sites}
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    years = sorted(yb, reverse=True)
    recent = [y for y in years if y >= RECENT_FROM]
    if len(s.encode("utf-8")) <= FILE_MAX and (len(s.encode("utf-8")) <= RECENT_SPLIT or len(recent) in (0, len(years))):
        gzjson.write(d / (code + ".json"), s)
        return [code + ".json"], len(s.encode("utf-8")), dict(yb)
    # 나누기: 큰 파일은 최근 2년(RECENT_FROM~)과 그 앞을 따로 두어 주간 갱신 때 앞 기간 파일이 바뀌지 않게 하고(저장소 이력 크기),
    # 그 안에서도 새 연도부터 쌓아 18MB 안에서 끊는다
    parts = []
    for grp in (recent, [y for y in years if y < RECENT_FROM]):
        curp, size = [], 0
        for y in grp:
            if curp and size + yb[y] > FILE_MAX * 0.9:
                parts.append(curp)
                curp, size = [], 0
            curp.append(y)
            size += yb[y]
        if curp:
            parts.append(curp)
    names, tot = [], 0
    for ys in parts:
        lo, hi = min(ys), max(ys)
        ss = [dict(x, d=[r for r in x["d"] if lo <= r[0] // 10000 <= hi]) for x in sites]
        ss = [x for x in ss if x["d"]]
        nmf = "%s.%d.json" % (code, lo)
        txt = json.dumps({"t": t, "sgg": code, "cols": cols, "from": lo, "to": hi, "sites": ss}, ensure_ascii=False, separators=(",", ":"))
        gzjson.write(d / nmf, txt)
        names.append(nmf)
        tot += len(txt.encode("utf-8"))
    return names, tot, dict(yb)


def dir_bytes(p, skip=("raw", "log")):
    tot, n = 0, 0
    for f in p.rglob("*"):
        if f.is_file() and f.relative_to(p).parts[0] not in skip:
            tot += f.stat().st_size
            n += 1
    return tot, n


# ───────── 전체 ─────────
def main():
    D.mkdir(parents=True, exist_ok=True)
    built = datetime.now(KST).strftime("%Y-%m-%d")
    sido_list = []
    for sd2 in SIDO_ORDER:
        if any(r[3] == sd2 for r in SGG):
            sido_list.append({"code": sd2, "name": SIDO_SHORT.get(sd2, sd2), "full": SIDO_FULL.get(sd2, "")})
    summ = {"built": built, "types": {}, "sgg": [{"code": c, "name": n, "sido": s, "sd": sd2} for c, n, s, sd2, _ in SGG], "sido": sido_list, "cmp": {}}
    man = {"built": built, "types": {}}
    gidx = {"built": datetime.now(KST).isoformat(timespec="seconds"), "types": {}, "sgg": {}, "sido": {}, "note": ""}
    try:  # 중심 좌표: scripts/rtms_centroids.py(SGIS 행정동 대표점 평균, 카카오 좌표 아님)
        cen = json.loads((D / "sgg_centroids.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        cen = {}
    for r in sido_list:
        ll = (cen.get("sido") or {}).get(r["code"]) or [None, None]
        gidx["sido"][r["code"]] = {"name": r["full"] or r["name"], "lat": ll[0], "lng": ll[1]}
    for code, nm2, sido, sd2, sdf in SGG:
        ll = (cen.get("sgg") or {}).get(code) or [None, None]
        gidx["sgg"][code] = {"sido": sdf, "name": nm2, "lat": ll[0], "lng": ll[1], "n": {}, "files": {}}
    comps = components()
    geo_cache = {}  # (t, code) → (sites, cols) 은 메모리를 아끼려고 두지 않고, 크기 정리 때 파일을 다시 읽는다
    year_bytes = {}
    old = {}
    try:
        old = json.loads((D / "summary.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    try:
        oldg = json.loads((GEO / "index.json").read_text(encoding="utf-8")) if ONLY else {}
    except (OSError, ValueError):
        oldg = {}
    for t in TYPES:
        if ONLY and t not in ONLY:  # 이번에 묶지 않는 유형은 지난 집계를 그대로 둔다
            if old.get("types", {}).get(t):
                summ["types"][t] = old["types"][t]
                if t in (old.get("cmp") or {}):
                    summ["cmp"][t] = old["cmp"][t]
            if t in (oldg.get("types") or {}):
                gidx["types"][t] = oldg["types"][t]
                for code, g in (oldg.get("sgg") or {}).items():
                    if code in gidx["sgg"] and t in (g.get("files") or {}):
                        gidx["sgg"][code]["files"][t] = g["files"][t]
                        gidx["sgg"][code]["n"][t] = (g.get("n") or {}).get(t)
            continue
        nm, kind = TYPES[t][:2]
        done_set, months = index_cov(t)
        asof = asof_of(t)
        dups = dup_cells(t)
        info_all = {"rows": 0, "cancel": 0, "share": 0, "bad": 0, "dup": 0, "lost": 0, "fields": set(), "files": []}
        # 기간: 원자료에 있는 달(받기 기록이 없으면 원자료에서)
        t0 = t1 = None
        if months:
            t0, t1 = min(months), max(months)
        frame = None
        cmp_rows, refs, keys, winprev = {}, {}, None, None
        nat_win = []
        used = 0
        cols = None
        # 받은 줄이 없으면 비운다
        if (RAW / t).exists():
            for p in list((D / "sgg").glob("*/%s.json" % t)) + list((D / "sgg").glob("*/%s.json.gz" % t)):
                p.unlink()
            if GEO.exists() and (GEO / t).exists():
                shutil.rmtree(GEO / t)
        for sds, codes in comps:
            geo_rows = []
            deals, info = read_group(t, sds, dups, geo_rows)
            for k in ("rows", "cancel", "share", "bad", "dup", "lost"):
                info_all[k] += info[k]
            info_all["fields"].update(info["fields"])
            info_all["files"] += info["files"]
            if not deals and not geo_rows:
                continue
            if t0 is None:
                ms = sorted({x["m"] for x in deals})
                t0, t1 = ms[0], ms[-1]
            if frame is None:
                dn = complete_month(asof) if asof else t1
                if mi(dn) > mi(t1):
                    dn = t1
                frame = (t0, t1, dn)
            per, cr, rf, wn, wp = build_group(t, deals, codes, frame)
            winprev = wp
            cmp_rows.update(cr)
            refs.update(rf)
            nat_win.extend(wn)
            used += len(deals)
            for code, o in per.items():
                dump_gz(D / "sgg" / code / (t + ".json"), o)
            # 지도
            if cols is None:
                cols = geo_cols(t, sorted(info_all["fields"]))
            by = {}
            for rec, ex in geo_rows:
                by.setdefault(rec["c"], []).append((rec, ex))
            for code in sorted(by):
                sites = geo_sites(t, code, by[code], cols)
                names, size, yb = write_geo(t, code, sites, cols)
                g = gidx["sgg"].get(code)
                if g is not None and names:
                    g["files"][t] = names
                    g["n"][t] = sum(len(s["d"]) for s in sites)
                for y, b in yb.items():
                    year_bytes[(t, y)] = year_bytes.get((t, y), 0) + b
            del deals, geo_rows
        if frame and winprev:
            (win, prev, keys) = winprev
            st = stats_trade if kind == "trade" else stats_rent
            refs["전국"] = {"l": st([x for x in nat_win if win[0] <= mi(x["m"]) <= win[1]]), "q": st([x for x in nat_win if prev[0] <= mi(x["m"]) <= prev[1]])}
            summ["cmp"][t] = {"keys": keys, "done": frame[2], "win": [ym_of(win[0]), ym_of(win[1])], "prev": [ym_of(prev[0]), ym_of(prev[1])],
                              "rows": {k: cmp_rows[k] for k in sorted(cmp_rows)}, "ref": refs}
        meta = {"name": nm, "kind": kind, "area": TYPES[t][3], "rows": info_all["rows"], "used": used, "cancel": info_all["cancel"], "share": info_all["share"],
                "bad": info_all["bad"], "dup": info_all["dup"], "lost": info_all["lost"], "fields": sorted(info_all["fields"]),
                "asof": asof.isoformat() if asof else None, "got": progress(t, done_set, months)}
        if frame:
            meta.update(t0=frame[0], t1=frame[1], done=frame[2], keys=keys)
        summ["types"][t] = meta
        if info_all["files"]:
            man["types"][t] = {"name": nm, "rows": info_all["rows"], "bytes": sum(f["bytes"] for f in info_all["files"]),
                               "first": frame[0] if frame else None, "last": frame[1] if frame else None, "cols": len(info_all["fields"]) + 2,
                               "years": sorted({f["year"] for f in info_all["files"]})}
        if frame:
            gidx["types"][t] = {"name": GEO_NAME[t], "group": TYPES[t][5], "kind": "rent" if kind == "rent" else "sale", "first": frame[0], "last": frame[1],
                                "ds": "국토교통부 「%s」" % TYPES[t][6], "portal": "https://www.data.go.kr/data/%s/openapi.do" % TYPES[t][7], "cols": cols}
        print(t, nm, "원자료", info_all["rows"], "집계", used, "해제", info_all["cancel"], "지분", info_all["share"], "겹침", info_all["dup"], "지역 모름", info_all["lost"],
              "기간", meta.get("t0"), "~", meta.get("t1"), "기준 달", meta.get("done"), flush=True)
    # 크기 한도: 넘으면 지도 파일의 오래된 해를 덜어 낸다(분석 화면·내려받기 원자료는 그대로).
    # 순서: 전월세(최근 3년은 남김) → 매매(최근 3년) → 전월세(최근 1년) → 매매(최근 1년). 한 묶음 안에서는 가장 오래된 해부터
    # 모든 유형을 함께 덜어 낸다(같은 묶음의 지도 시작 해가 같게 — 한 유형만 짧아지지 않게).
    total, nfiles = dir_bytes(D)
    cut = {}
    # year_bytes 는 압축 전 크기라서, 유형별 실제 압축 비율(디스크 .gz 크기 ÷ 압축 전 크기)을 곱해 디스크 기준으로 맞춘다.
    # 어림이 빗나가 덜어 낸 뒤에도 한도를 넘으면 다음 해까지 더 덜어 낸다(최대 묶음 순서 끝까지).
    for _pass in range(30):
        if total <= BUDGET or not year_bytes:
            break
        ratio = {}
        for t in {tt for (tt, _) in year_bytes}:
            raw = sum(b for (tt, y), b in year_bytes.items() if tt == t and y >= cut.get(t, 0))
            disk = sum(f.stat().st_size for f in (GEO / t).glob("*") if f.is_file()) if (GEO / t).exists() else 0
            ratio[t] = disk / raw if raw else 0
        over = total - BUDGET
        rent_t = [t for t in TYPES if TYPES[t][1] == "rent"]
        sale_t = [t for t in TYPES if TYPES[t][1] == "trade"]
        last_y = max(y for (_, y) in year_bytes)
        newcut = dict(cut)
        for grp, keep in ((rent_t, 3), (sale_t, 3), (rent_t, 1), (sale_t, 1)):
            for y in sorted({y for (tt, y) in year_bytes if tt in grp}):
                if over <= 0 or y > last_y - keep:
                    break
                for t in grp:
                    if (t, y) in year_bytes and newcut.get(t, 0) <= y:
                        over -= year_bytes[(t, y)] * ratio.get(t, 0)
                        newcut[t] = y + 1
            if over <= 0:
                break
        todo = {t: y for t, y in newcut.items() if cut.get(t) != y}
        if not todo:
            break  # 더 덜어 낼 해가 없다(최근 1년만 남음)
        cut.update(todo)
        for t, y in todo.items():
                for code, g in gidx["sgg"].items():
                    if t not in g["files"]:
                        continue
                    sites, cols0, at = [], None, {}
                    for nmf in g["files"][t]:
                        o = json.loads(gzjson.read_text(GEO / t / nmf))  # 지도 파일은 .json.gz 로 저장된다(이름 목록은 .json)
                        cols0 = o["cols"]
                        for s in o["sites"]:
                            hit = at.get(s["id"])
                            if hit:
                                hit["d"].extend(s["d"])
                            else:
                                at[s["id"]] = s
                                sites.append(s)
                    sites.sort(key=lambda s: s["id"])
                    for s in sites:
                        s["d"].sort(key=lambda r: [x if x is not None else -1 for x in r[:1]] + [json.dumps(r[1:], ensure_ascii=False)], reverse=True)
                    names, size, yb = write_geo(t, code, sites, cols0, cut=y)
                    if names:
                        g["files"][t] = names
                        g["n"][t] = sum(1 for s in sites for r in s["d"] if r[0] // 10000 >= y)
                    else:
                        g["files"].pop(t, None)
                        g["n"].pop(t, None)
                gidx["types"][t]["geo_from"] = "%d01" % y
        total, nfiles = dir_bytes(D)
        print("지도 용량 정리", _pass + 1, "회:", {t: y for t, y in sorted(cut.items())}, "→ data/rtms %.0fMB" % (total / 1048576), flush=True)
    # 지도 화면 출처 줄에 그대로 나오는 문구(사람이 읽는 말로). 항목 설명(cancel·share 등)은 작업 약속 문서에 있다.
    cut_txt = []
    for kind, label in (("rent", "전월세"), ("trade", "매매")):
        ts = [t for t in TYPES if TYPES[t][1] == kind]
        ys = sorted({cut[t] for t in ts if t in cut})
        if not ys:
            continue
        if len(ys) == 1 and all(t in cut for t in ts if t in gidx["types"]):
            cut_txt.append("%s %d년" % (label, ys[0]))
        else:
            cut_txt += ["%s %d년" % (GEO_NAME[t], cut[t]) for t in ts if t in cut]
    gidx["note"] = ("계약일 기준 · 해제된 거래도 해제로 표시 · 금액 만 원, 면적 ㎡ · 시군구는 현재 법정동 기준(바뀌기 전 코드의 거래도 현재 시군구로)"
                    + (" · 저장 용량 한도로 지도에는 %s부터 담음(분석 화면과 원자료 내려받기는 전체 기간)" % ", ".join(cut_txt) if cut_txt else ""))
    gidx["size"] = {"bytes": total, "files": nfiles}
    for code in list(gidx["sgg"]):
        if not gidx["sgg"][code]["files"]:
            gidx["sgg"][code].pop("files")
            gidx["sgg"][code]["files"] = {}
    try:
        prevg = json.loads((GEO / "index.json").read_text(encoding="utf-8"))
        if {k: v for k, v in prevg.items() if k != "built"} == {k: v for k, v in gidx.items() if k != "built"}:
            gidx["built"] = prevg["built"]
    except (OSError, ValueError):
        pass
    dump(GEO / "index.json", gidx)
    # 받기 기록 모음
    logs = {}
    for p in sorted((D / "log").glob("*.json")) if (D / "log").exists() else []:
        try:
            logs[p.stem] = json.loads(p.read_text(encoding="utf-8"))
        except ValueError:
            pass
    fin = max([v.get("finished", "") for v in logs.values()] or [""]) or None
    fl = {"finished": fin, "types": logs}
    try:
        prevl = json.loads((D / "fetch_log.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        prevl = None
    if prevl != fl:
        (D / "fetch_log.json").write_text(json.dumps(fl, ensure_ascii=False, indent=1), encoding="utf-8")
    # 내려받기 원자료: GitHub Release 자산 목록(scripts/rtms_release.py list 가 만든 data/rtms/release.json)
    try:
        man["release"] = json.loads((D / "release.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    for p, obj in ((D / "summary.json", summ), (D / "manifest.json", man)):
        try:
            o2 = json.loads(p.read_text(encoding="utf-8"))
            if {k: v for k, v in o2.items() if k != "built"} == {k: v for k, v in obj.items() if k != "built"}:
                obj["built"] = o2.get("built", obj["built"])
        except (OSError, ValueError):
            pass
        dump(p, obj)
    total, nfiles = dir_bytes(D)
    print("data/rtms(원자료·기록 제외) %.1f MB, 파일 %d개%s" % (total / 1048576, nfiles, (" — 지도 파일 시작 연도: " + json.dumps(cut, ensure_ascii=False)) if cut else ""))


if __name__ == "__main__":
    main()
