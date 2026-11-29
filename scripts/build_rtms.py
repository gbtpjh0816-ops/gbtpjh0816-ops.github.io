"""부동산 실거래가 원자료(data/rtms/raw/<유형>/<연도>.csv.gz) → 화면용 집계(표준 라이브러리만 씀)

만드는 것
  data/rtms/summary.json          유형별 기간·행 수, 32개 시군구 목록, 대구·경북 월별 합계,
                                  32개 시군구 비교(기준 달까지 최근 12개월과 그 앞 12개월, 거래를 모아 낸 중위값)
  data/rtms/sgg/<코드>/<유형>.json  시군구 월별 거래 건수·중위 거래금액·㎡당 중위 가격(전월세는 전세·월세 따로),
                                  법정동별(연도·최근 12개월), 전용면적 구간별(아파트·분양권·오피스텔), 토지 지목·용도지역별,
                                  최근 3개월 거래 목록(공개 항목만)
  data/rtms/fetch_log.json        유형별 받기 기록(log/<유형>.json) 모음
  data/rtms/manifest.json         원자료 파일 목록(내려받기용)
집계 규칙
  - 계약일(계약 연월) 기준. 해제된 거래(해제여부 O 또는 해제사유발생일 있음)와 지분 거래는 뺀다.
  - 중위값은 그 달(또는 그 기간) 거래 하나하나의 값을 모아 가운데 값을 낸다(월 중위값의 평균이 아님).
  - ㎡당 가격 = 거래금액 ÷ 면적(만 원, 1원 단위까지 담음). 면적은 아파트·연립다세대·오피스텔·분양권은 전용면적, 단독/다가구는 연면적,
    토지는 거래면적, 상업업무용·공장창고는 건물면적.
  - '신고 기간이 끝난 달'(계약 달 마지막 날부터 30일이 지난 달)까지를 기준 달로 쓴다. 그 뒤 달은 신고가 더 들어올 수 있다.
같은 원자료면 늘 같은 결과(정렬·반올림 고정). 원자료가 없으면 빈 집계를 만든다.
"""
import csv
import gzip
import io
import json
import os
import statistics
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "data" / "rtms"
RAW = D / "raw"
KST = timezone(timedelta(hours=9))

TYPES = {  # 코드: (이름, 종류, 면적 항목 후보, 면적 이름, 이름 항목 후보)
    "apt": ("아파트 매매", "trade", ["excluUseAr", "전용면적"], "전용면적", ["aptNm", "아파트"]),
    "apt_silv": ("아파트 분양권전매", "trade", ["excluUseAr", "전용면적"], "전용면적", ["aptNm", "단지"]),
    "rh": ("연립다세대 매매", "trade", ["excluUseAr", "전용면적"], "전용면적", ["mhouseNm", "연립다세대"]),
    "sh": ("단독/다가구 매매", "trade", ["totalFloorAr", "연면적"], "연면적", []),
    "offi": ("오피스텔 매매", "trade", ["excluUseAr", "전용면적"], "전용면적", ["offiNm", "단지"]),
    "land": ("토지 매매", "trade", ["dealArea", "거래면적"], "거래면적", []),
    "nrg": ("상업업무용 매매", "trade", ["buildingAr", "건물면적"], "건물면적", []),
    "indu": ("공장·창고 등 매매", "trade", ["buildingAr", "건물면적"], "건물면적", []),
    "apt_rent": ("아파트 전월세", "rent", ["excluUseAr", "전용면적"], "전용면적", ["aptNm", "아파트"]),
    "rh_rent": ("연립다세대 전월세", "rent", ["excluUseAr", "전용면적"], "전용면적", ["mhouseNm", "연립다세대"]),
    "sh_rent": ("단독/다가구 전월세", "rent", ["totalFloorAr", "계약면적", "연면적"], "연면적", []),
    "offi_rent": ("오피스텔 전월세", "rent", ["excluUseAr", "전용면적"], "전용면적", ["offiNm", "단지"]),
}
SGG = [  # (코드, 이름, 시도)
    ("27110", "중구", "대구"), ("27140", "동구", "대구"), ("27170", "서구", "대구"), ("27200", "남구", "대구"), ("27230", "북구", "대구"),
    ("27260", "수성구", "대구"), ("27290", "달서구", "대구"), ("27710", "달성군", "대구"), ("27720", "군위군", "대구"),
    ("47111", "포항시 남구", "경북"), ("47113", "포항시 북구", "경북"), ("47130", "경주시", "경북"), ("47150", "김천시", "경북"),
    ("47170", "안동시", "경북"), ("47190", "구미시", "경북"), ("47210", "영주시", "경북"), ("47230", "영천시", "경북"),
    ("47250", "상주시", "경북"), ("47280", "문경시", "경북"), ("47290", "경산시", "경북"), ("47730", "의성군", "경북"),
    ("47750", "청송군", "경북"), ("47760", "영양군", "경북"), ("47770", "영덕군", "경북"), ("47820", "청도군", "경북"),
    ("47830", "고령군", "경북"), ("47840", "성주군", "경북"), ("47850", "칠곡군", "경북"), ("47900", "예천군", "경북"),
    ("47920", "봉화군", "경북"), ("47930", "울진군", "경북"), ("47940", "울릉군", "경북"),
]
ALIAS = {"47720": "27720"}  # 군위군: 2023년 6월까지 경북 코드
BANDS = [("~60", 0, 60), ("60~85", 60, 85), ("85~102", 85, 102), ("102~135", 102, 135), ("135~", 135, 1e9)]  # 전용면적(㎡) 초과~이하
BAND_TYPES = ("apt", "apt_silv", "offi")
UQ = 4  # ㎡당 중위값 소수 자리(만 원 넷째 자리 = 1원). 화면(0~1자리)이 이 값을 다시 반올림하므로, 2자리로 담으면 85.948→85.95→86.0처럼 어긋날 수 있어 넉넉히 담는다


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
        mm = mi("%d%02d" % (y, m)) - k
        t = ym_of(mm)
        nxt = date(int(t[:4]) + (1 if t[4:] == "12" else 0), 1 if t[4:] == "12" else int(t[4:]) + 1, 1)
        end = nxt - timedelta(days=1)
        if end + timedelta(days=30) < asof:
            return t
    return ym_of(mi("%d%02d" % (y, m)) - 4)


def dump(p, obj):
    p.parent.mkdir(parents=True, exist_ok=True)
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    if p.exists() and p.read_text(encoding="utf-8") == s:
        return
    p.write_text(s, encoding="utf-8")


# ───────── 한 유형 읽기 ─────────
class Rec:
    """거래 한 건. 줄이 수백만 개라 dict 대신 칸을 정해 둔 객체로 메모리를 줄인다(x["m"] 꼴로도 읽음)."""
    __slots__ = ("c", "m", "dong", "area", "jibun", "floor", "day", "gbn", "name", "by", "jimok", "use", "buse", "btype", "htype",
                 "ctype", "cterm", "own", "plot", "v", "u", "dep", "rent")

    def __init__(self, **kw):
        for k, v in kw.items():
            setattr(self, k, v)

    def __getitem__(self, k):
        return getattr(self, k)

    def __setitem__(self, k, v):
        setattr(self, k, v)

    def get(self, k, d=None):
        return getattr(self, k, d)


def read_type(t):
    """돌려주는 것: 거래 목록(dict), 원자료 정보."""
    nm, kind, area_c, area_nm, name_c = TYPES[t]
    d = RAW / t
    files = sorted(d.glob("*.csv.gz")) if d.exists() else []
    deals, info = [], {"rows": 0, "cancel": 0, "share": 0, "bad": 0, "fields": set(), "files": []}
    for f in files:
        with gzip.open(f, "rt", encoding="utf-8", newline="") as fh:
            r = csv.reader(fh)
            head = next(r, None)
            if not head:
                continue
            info["fields"].update(head[2:])
            ix = {k: pick(head, v) for k, v in {
                "amt": ["dealAmount", "거래금액"], "area": area_c, "dong": ["umdNm", "법정동"], "jibun": ["jibun", "지번"],
                "cdt": ["cdealType", "해제여부"], "cdd": ["cdealDay", "해제사유발생일"], "share": ["shareDealingType", "지분거래구분"],
                "dep": ["deposit", "보증금액"], "rent": ["monthlyRent", "월세금액"], "floor": ["floor", "층"], "day": ["dealDay", "일"],
                "gbn": ["dealingGbn", "거래유형"], "name": name_c or ["__none__"], "by": ["buildYear", "건축년도"],
                "jimok": ["jimok", "지목"], "use": ["landUse", "용도지역"], "buse": ["buildingUse", "건물주용도"], "btype": ["buildingType", "유형"],
                "htype": ["houseType", "주택유형"], "ctype": ["contractType", "계약구분"], "cterm": ["contractTerm", "계약기간"],
                "own": ["ownershipGbn", "분양/입주권"], "plot": ["plottageAr", "대지면적"],
            }.items()}
            n_rows = 0
            for row in r:
                n_rows += 1
                g = lambda k: (row[ix[k]].strip() if ix[k] is not None and ix[k] < len(row) else "")  # noqa: E731
                if g("cdt").upper() == "O" or g("cdd"):
                    info["cancel"] += 1
                    continue
                if "지분" in g("share"):
                    info["share"] += 1
                    continue
                code = sys.intern(ALIAS.get(row[0], row[0]))
                ym = sys.intern(row[1])
                a = num(g("area"))
                gi = lambda k: sys.intern(g(k))  # noqa: E731  같은 글자(동 이름·지목 등)는 한 번만 담는다
                rec = Rec(c=code, m=ym, dong=gi("dong"), area=a, jibun=g("jibun"), floor=gi("floor"), day=gi("day"),
                          gbn=gi("gbn"), name=gi("name"), by=gi("by"), jimok=gi("jimok"), use=gi("use"), buse=gi("buse"),
                          btype=gi("btype"), htype=gi("htype"), ctype=gi("ctype"), cterm=gi("cterm"), own=gi("own"), plot=num(g("plot")))
                if kind == "trade":
                    v = num(g("amt"))
                    if not v or v <= 0:
                        info["bad"] += 1
                        continue
                    rec["v"] = v
                    rec["u"] = v / a if a and a > 0 else None
                else:
                    dep, rent = num(g("dep")), num(g("rent"))
                    if dep is None and rent is None:
                        info["bad"] += 1
                        continue
                    rec["dep"] = dep or 0.0
                    rec["rent"] = rent or 0.0
                    rec["u"] = (dep or 0.0) / a if a and a > 0 else None
                deals.append(rec)
            info["rows"] += n_rows
            info["files"].append({"path": str(f.relative_to(ROOT)), "rows": n_rows, "bytes": f.stat().st_size, "year": f.name[:4]})
    info["fields"] = sorted(info["fields"])
    return deals, info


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


FIRST = {"apt_silv": "200706", "apt_rent": "201101", "rh_rent": "201101", "sh_rent": "201101", "offi_rent": "201101"}  # 그 밖은 200601(fetch_rtms.py 와 같음)


def progress(t, cov):
    """받기 진행: 받기 시작 달(API가 내주는 가장 이른 달)부터 마지막으로 받은 달까지 32개 시군구×달 가운데 마친 수."""
    if not cov:
        return None
    first = FIRST.get(t, "200601")
    try:
        pf = (json.loads((D / "probe.json").read_text(encoding="utf-8")).get("types") or {}).get(t, {}).get("first")
        if pf:
            first = min(first, pf)
    except (OSError, ValueError):
        pass
    last = max(v[1] for v in cov.values())
    n_all = len(SGG) * (mi(last) - mi(first) + 1)
    p = RAW / t / "_index.csv"
    done = set()
    with open(p, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if first <= r["DEAL_YMD"] <= last:
                done.add((ALIAS.get(r["LAWD_CD"], r["LAWD_CD"]), r["DEAL_YMD"]))
    return {"first": first, "last": last, "done": len(done), "all": n_all, "from": min(v[0] for v in cov.values())}


def coverage(t):
    """받기를 마친 시군구×달: 시군구별 (첫 달, 마지막 달, 마친 달 수)."""
    p = RAW / t / "_index.csv"
    out = {}
    if p.exists():
        with open(p, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                c = ALIAS.get(r["LAWD_CD"], r["LAWD_CD"])
                o = out.setdefault(c, [r["DEAL_YMD"], r["DEAL_YMD"], 0])
                o[0] = min(o[0], r["DEAL_YMD"]); o[1] = max(o[1], r["DEAL_YMD"]); o[2] += 1
    return out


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


def build_type(t, deals, info, asof):
    nm, kind, area_c, area_nm, name_c = TYPES[t]
    if not deals:
        return None, None
    months = sorted({x["m"] for x in deals})
    m0, m1 = mi(months[0]), mi(months[-1])
    n = m1 - m0 + 1
    done = complete_month(asof) if asof else months[-1]
    if mi(done) > m1:
        done = months[-1]
    by_sgg = {}
    for x in deals:
        by_sgg.setdefault(x["c"], []).append(x)
    st = stats_trade if kind == "trade" else stats_rent
    keys = ["n", "p", "u"] if kind == "trade" else ["nj", "dj", "uj", "nw", "dw", "rw"]
    dm = mi(done)
    win = (dm - 11, dm)
    prev = (dm - 23, dm - 12)

    def series(ds):
        cell = [[] for _ in range(n)]
        for x in ds:
            cell[mi(x["m"]) - m0].append(x)
        out = {k: [] for k in keys}
        for c in cell:
            s = st(c)
            for k, v in zip(keys, s):
                out[k].append(v if v is not None else (0 if k.startswith("n") else None))
        return out

    def pooled(ds, w):
        return st([x for x in ds if w[0] <= mi(x["m"]) <= w[1]])

    per = {}
    cmp_rows = {}
    for code, nm2, sido in SGG:
        ds = by_sgg.get(code, [])
        o = {"code": code, "name": nm2, "sido": sido, "type": t, "t0": months[0], "t1": months[-1], "done": done}
        o.update(series(ds))
        if kind == "trade":
            o["x"] = None  # 해제 건수는 원자료 전체로만 센다(summary)
            del o["x"]
        # 법정동(발표된 그대로): 연도별·최근 12개월·그 앞 12개월, 월별 건수
        dong = {}
        for x in ds:
            dong.setdefault(x["dong"] or "(동 표시 없음)", []).append(x)
        dd = {}
        for k in sorted(dong):
            xs = dong[k]
            yrs = {}
            for x in xs:
                yrs.setdefault(x["m"][:4], []).append(x)
            mc = {}
            for x in xs:
                i = mi(x["m"]) - m0
                mc[i] = mc.get(i, 0) + 1
            dd[k] = {"y": [[int(y)] + st(yrs[y]) for y in sorted(yrs)], "l": pooled(xs, win), "q": pooled(xs, prev),
                     "m": [[i, mc[i]] for i in sorted(mc)]}
        o["dong"] = dd
        # 연도별(시군구 전체): 해마다 모은 중위값
        yrs = {}
        for x in ds:
            yrs.setdefault(x["m"][:4], []).append(x)
        o["year"] = [[int(y)] + st(yrs[y]) for y in sorted(yrs)]
        # 전용면적 구간
        if t in BAND_TYPES:
            bb = {}
            for lab, lo, hi in BANDS:
                xs = [x for x in ds if x["area"] is not None and lo < x["area"] <= hi]
                yy = {}
                for x in xs:
                    yy.setdefault(x["m"][:4], []).append(x)
                bb[lab] = {"y": [[int(y)] + st(yy[y]) for y in sorted(yy)], "l": pooled(xs, win), "q": pooled(xs, prev)}
            o["band"] = bb
        # 토지: 지목·용도지역 / 상업업무용·공장: 건물 용도·용도지역
        cats = {"land": [("jimok", "지목"), ("use", "용도지역")], "nrg": [("buse", "건물 용도"), ("use", "용도지역")],
                "indu": [("buse", "건물 용도"), ("use", "용도지역")], "sh": [("htype", "주택 유형")], "rh": [("htype", "주택 유형")],
                "sh_rent": [("htype", "주택 유형")], "rh_rent": [("htype", "주택 유형")], "apt_silv": [("own", "분양권·입주권")]}.get(t, [])
        if cats:
            cc = {}
            for key, label in cats:
                g = {}
                for x in ds:
                    if x[key]:
                        g.setdefault(x[key], []).append(x)
                if not g:
                    continue
                cc[key] = {"label": label, "items": {}}
                for k in sorted(g):
                    yy = {}
                    for x in g[k]:
                        yy.setdefault(x["m"][:4], []).append(x)
                    cc[key]["items"][k] = {"y": [[int(y)] + st(yy[y]) for y in sorted(yy)], "l": pooled(g[k], win), "q": pooled(g[k], prev)}
            if cc:
                o["cat"] = cc
        # 최근 3개월 거래 목록(공개 항목만, 계약일 늦은 순)
        r0 = m1 - 2
        rec = [x for x in ds if mi(x["m"]) >= r0]
        rec.sort(key=lambda x: (x["m"], x["day"].zfill(2), x["dong"], x["jibun"], x["name"], x["floor"], x.get("v", 0), x.get("dep", 0), x.get("rent", 0), x["area"] or 0), reverse=True)
        o["recent"] = recent_rows(t, kind, rec)
        per[code] = o
        cmp_rows[code] = {"l": pooled(ds, win), "q": pooled(ds, prev)}
    # 대구·경북·전체 월별 합계와 비교 기준값
    tot, ref = {}, {}
    for grp in ("대구", "경북", "전체"):
        ds = [x for code, _, sido in SGG if grp in (sido, "전체") for x in by_sgg.get(code, [])]
        s = series(ds)
        tot[grp] = s
        ref[grp] = {"l": pooled(ds, win), "q": pooled(ds, prev)}
    cmpo = {"keys": keys, "done": done, "win": [ym_of(win[0]), ym_of(win[1])], "prev": [ym_of(prev[0]), ym_of(prev[1])], "rows": cmp_rows, "ref": ref}
    return per, {"t0": months[0], "t1": months[-1], "done": done, "keys": keys, "tot": tot, "cmp": cmpo}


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


def main():
    D.mkdir(parents=True, exist_ok=True)
    built = datetime.now(KST).strftime("%Y-%m-%d")
    summ = {"built": built, "types": {}, "sgg": [{"code": c, "name": n, "sido": s} for c, n, s in SGG], "cmp": {}, "tot": {}}
    man = {"built": built, "types": {}}
    for t in TYPES:
        deals, info = read_type(t)
        asof = asof_of(t)
        per, agg = build_type(t, deals, info, asof)
        cov = coverage(t)
        meta = {"name": TYPES[t][0], "kind": TYPES[t][1], "area": TYPES[t][3], "rows": info["rows"], "used": len(deals),
                "cancel": info["cancel"], "share": info["share"], "bad": info["bad"], "fields": info["fields"],
                "asof": asof.isoformat() if asof else None, "cov": {c: v for c, v in sorted(cov.items())}, "got": progress(t, cov)}
        if agg:
            meta.update(t0=agg["t0"], t1=agg["t1"], done=agg["done"], keys=agg["keys"])
            summ["tot"][t] = agg["tot"]
            summ["cmp"][t] = agg["cmp"]
            for code, o in per.items():
                dump(D / "sgg" / code / (t + ".json"), o)
        summ["types"][t] = meta
        if info["files"]:
            yrs = [f["year"] for f in info["files"]]
            man["types"][t] = {"name": TYPES[t][0], "parts": info["files"], "rows": info["rows"], "bytes": sum(f["bytes"] for f in info["files"]),
                               "first": agg["t0"] if agg else yrs[0], "last": agg["t1"] if agg else yrs[-1], "cols": len(info["fields"]) + 2}
        print(t, TYPES[t][0], "원자료", info["rows"], "집계", len(deals), "해제", info["cancel"], "지분", info["share"], "기간", meta.get("t0"), "~", meta.get("t1"), "기준 달", meta.get("done"))
    (D / "sgg").mkdir(parents=True, exist_ok=True)
    # 받기 기록 모음
    logs = {}
    for p in sorted((D / "log").glob("*.json")) if (D / "log").exists() else []:
        try:
            logs[p.stem] = json.loads(p.read_text(encoding="utf-8"))
        except ValueError:
            pass
    fin = max([v.get("finished", "") for v in logs.values()] or [""]) or None
    fl = {"finished": fin, "types": logs}
    prev = None
    try:
        prev = json.loads((D / "fetch_log.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    if prev != fl:
        (D / "fetch_log.json").write_text(json.dumps(fl, ensure_ascii=False, indent=1), encoding="utf-8")
    # 집계 날짜만 바뀐 경우에는 다시 쓰지 않는다
    for p, obj in ((D / "summary.json", summ), (D / "manifest.json", man)):
        try:
            old = json.loads(p.read_text(encoding="utf-8"))
            if {k: v for k, v in old.items() if k != "built"} == {k: v for k, v in obj.items() if k != "built"}:
                obj["built"] = old.get("built", obj["built"])
        except (OSError, ValueError):
            pass
        dump(p, obj)


if __name__ == "__main__":
    main()
