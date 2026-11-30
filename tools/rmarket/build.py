"""부동산 경기지표 화면 자료 만들기 → data/rmarket/

실행: python3 tools/rmarket/build.py (표준 라이브러리만)
입력
- data/raw/rmarket/kosis_<표>_<주기>.csv.gz   국가통계포털 원자료(tools/rmarket/fetch.py, 한 줄에 값 하나)
- data/raw/rmarket/kosis_<표>_<주기>_meta.json 분류표(지역·유형 코드와 이름, 위 분류 코드), 수록 기간, 표 이름
- data/raw/rmarket/ecos.json                  한국은행 경제통계시스템 계열(주택담보대출 금리·잔액, 주택가격전망CSI)
- tools/rmarket/tables.json                   어떤 표의 어떤 항목을 화면 계열로 쓰는지(SETS)
출력
- data/rmarket/<분야>.json       전국·17개 시도 계열(가격·지가·거래·공급·상업용·금융)
- data/rmarket/<분야>_sgg.json   시군구(공표하는 표만) 계열과 이름
- data/raw/rmarket/ecos_long.csv.gz  한국은행 계열을 한 줄에 값 하나로 푼 내려받기용 표
같은 원자료면 같은 파일이 나온다(정렬 고정, 만든 날 대신 원자료의 마지막 시점을 적는다).
"""
import csv
import gzip
import io
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw" / "rmarket"
OUT = ROOT / "data" / "rmarket"
CFG = json.loads((ROOT / "tools" / "rmarket" / "tables.json").read_text(encoding="utf-8"))

# 시도: 사이트 지역 번호 ← 국가통계포털 분류 이름(줄임·옛 이름 포함)
SIDO = [("11", "서울", ["서울", "서울특별시", "서울시"]), ("21", "부산", ["부산", "부산광역시", "부산시"]), ("22", "대구", ["대구", "대구광역시", "대구시"]),
        ("23", "인천", ["인천", "인천광역시", "인천시"]), ("24", "광주", ["광주", "광주광역시", "광주시"]), ("25", "대전", ["대전", "대전광역시", "대전시"]),
        ("26", "울산", ["울산", "울산광역시", "울산시"]), ("29", "세종", ["세종", "세종특별자치시", "세종시"]), ("31", "경기", ["경기", "경기도"]),
        ("32", "강원", ["강원", "강원도", "강원특별자치도"]), ("33", "충북", ["충북", "충청북도"]), ("34", "충남", ["충남", "충청남도"]),
        ("35", "전북", ["전북", "전라북도", "전북특별자치도"]), ("36", "전남", ["전남", "전라남도"]), ("37", "경북", ["경북", "경상북도"]),
        ("38", "경남", ["경남", "경상남도"]), ("39", "제주", ["제주", "제주도", "제주특별자치도"])]
SIDO_OF = {n: c for c, _s, ns in SIDO for n in ns}
NAT = {"전국", "전국계", "전국합계", "계", "합계", "총계"}
JG = {"전남광주통합특별시", "전남광주"}  # 2026년 7월 출범(통합 뒤 값은 '19'로 둔다)


# 사이트 지역 목록(시군구 이름): 표마다 줄여 쓴 이름('포항 남', '종로')을 같은 이름('포항시 남구', '종로구')으로 맞춘다
try:
    _IDX = json.loads((ROOT / "data" / "region" / "index.json").read_text(encoding="utf-8"))["regions"]
except (OSError, ValueError, KeyError):
    _IDX = []
SGG_NAMES = defaultdict(set)
for _r in _IDX:
    if _r.get("level") == 2:
        SGG_NAMES[_r.get("parent")].add(_r["name"])


def norm_name(sido, name):
    parts = name.split()
    if not parts:
        return name
    have = SGG_NAMES.get(sido, set())
    a = parts[0]
    if a not in have:
        for suf in ("시", "군", "구"):
            if a + suf in have:
                a += suf
                break
    rest = parts[1:]
    if rest and a.endswith("시") and not rest[-1].endswith(("구", "군", "시", "동", "읍", "면")) and len(rest[-1]) <= 3:
        rest[-1] += "구"
    return " ".join([a] + rest)


def clean(s):
    return re.sub(r"\s+", " ", (s or "").replace("　", " ")).strip()


def read_kosis(key):
    """(행 목록, 분류표) — 행: dict(PRD_DE, ITM_ID, ITM_NM, UNIT_NM, DT, C1.., C1_NM..)."""
    p = RAW / ("kosis_%s.csv.gz" % key)
    mp = RAW / ("kosis_%s_meta.json" % key)
    if not p.exists() or not mp.exists():
        return None, None
    meta = json.loads(mp.read_text(encoding="utf-8"))
    with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    return rows, meta


def tidx(prd, p):
    """국가통계포털 시점 → 화면 시점(월 'YYYYMM', 분기는 분기 끝 달)."""
    p = str(p)
    if prd == "M":
        return p[:6]
    if prd == "Q":
        return "%s%02d" % (p[:4], int(p[4:6]) * 3)
    if prd == "H":
        return "%s%02d" % (p[:4], int(p[4:6]) * 6)
    return p[:4] + "12"


def mi(t):
    return int(t[:4]) * 12 + int(t[4:6]) - 1


def tof(m):
    return "%d%02d" % (m // 12, m % 12 + 1)


def num(x):
    x = (x or "").replace(",", "").strip()
    if x in ("", "-", "…", "x", "X", "*"):
        return None
    try:
        return float(x)
    except ValueError:
        return None


def region_tree(meta, obj):
    """분류(obj)의 항목 → {코드: (사이트 지역 번호 또는 None, 화면 이름, 시도 번호, 수준)}.
    수준 0 전국, 1 시도, 2 시군구(시도 아래 모든 단계), 9 권역 등(화면 선택에는 쓰지 않음)."""
    its = [(i[1], clean(i[2]), i[3]) for i in meta["items"] if i[0] == obj]
    up = {c: u for c, _n, u in its}
    nm = {c: n for c, n, _u in its}
    out = {}

    def under_sido(c):  # 다른 시도 아래에 있는 항목(예: 경기 › 동부1권 › 광주)은 시도가 아니다
        x, g = up.get(c), 0
        while x and x in nm and g < 8:
            if nm[x] in SIDO_OF or nm[x] in JG:
                return True
            x, g = up.get(x), g + 1
        return False
    for c, n, u in its:
        if n in NAT and (not u or u not in nm):
            out[c] = ("00", "전국", None, 0)
        elif (n in SIDO_OF or n in JG) and under_sido(c):
            continue
        elif n in SIDO_OF:
            out[c] = (SIDO_OF[n], dict((x[0], x[1]) for x in SIDO)[SIDO_OF[n]], SIDO_OF[n], 1)
        elif n in JG:
            out[c] = ("19", "전남광주(통합)", "19", 1)
    for c, n, u in its:
        if c in out:
            continue
        chain, x, g = [], u, 0
        while x and x in nm and g < 8:
            chain.append(x)
            x = up.get(x)
            g += 1
        sd = next((out[a][2] for a in chain if a in out and out[a][3] == 1), None)
        if sd:
            # 시 아래 구는 '포항시 남구'처럼 시 이름을 붙인다
            par = nm.get(u, "")
            # 시 아래 구만 '포항시 남구'처럼 시 이름을 붙인다(권역 아래 구·시는 이름 그대로)
            parn = norm_name(sd, par) if par and par not in SIDO_OF and not (u in out and out[u][3] in (0, 1)) else ""
            show = par + " " + n if parn.endswith("시") and not n.startswith(par.split()[0]) else n
            sib = c[:-1] + "0" if c.isdigit() and len(c) == 5 and c[-1] != "0" else None  # 행정구역 코드(5자리)
            if sib and sib in nm and nm[sib].endswith("시") and not show.startswith(nm[sib]):
                show = nm[sib] + " " + n
            out[c] = (None, show, sd, 2)
        else:
            out[c] = (None, n, None, 9)
    return out


TOTAL_NM = ("계", "합계", "소계", "총계")


def build_set(sd, cache):
    """SETS 한 줄 → (전국·시도 계열, 시군구 계열, 시군구 이름). 계열: {시점: 값}.
    tbls 가 있으면 여러 표(조사 개편마다 나뉜 표)를 차례로 이어 붙인다(뒤 표가 같은 시점을 덮음)."""
    keys = sd.get("tbls") or [sd.get("key") or "%s_%s" % (sd["tbl"], sd["prd"])]
    main, sgg, names = {}, {}, {}
    for key in keys:
        got = build_one(dict(sd, key=key), cache)
        if not got:
            continue
        for dst, src in ((main, got[0]), (sgg, got[1])):
            for k, ser in src.items():
                dst.setdefault(k, {}).update(ser)
        names.update(got[2])
    if not main:
        return None
    if sd.get("ytd"):  # 월별 누계 → 그달 값(1월은 그대로, 나머지는 전달 누계와의 차이)
        for dst in (main, sgg):
            for k, ser in dst.items():
                out = {}
                for t, v in ser.items():
                    if t[4:6] == "01":
                        out[t] = v
                    elif tof(mi(t) - 1) in ser:
                        out[t] = v - ser[tof(mi(t) - 1)]
                dst[k] = out
    return main, sgg, names


def build_one(sd, cache):
    key = sd["key"]
    if key not in cache:
        cache[key] = read_kosis(key)
    rows, meta = cache[key]
    if rows is None:
        return None
    if sd.get("sgg_obj"):  # 시도 분류와 시군구 분류가 따로 있는 표(국토교통부 미분양)
        return build_two(sd, rows, meta)
    robj = sd.get("reg", "C1")  # 지역 분류 열(C1, C2…)
    objs = [o[0] for o in meta["objs"]]
    tree = region_tree(meta, objs[int(robj[1:]) - 1])
    want = sd.get("fix", {})  # 고정할 분류 값 {"ITM_ID": "T001", "C2": "a"}
    by = defaultdict(dict)
    for r in rows:
        if any(r.get(k) != v for k, v in want.items()):
            continue
        v = num(r["DT"])
        if v is None or r[robj] not in tree:
            continue
        by[r[robj]][tidx(sd["prd"], r["PRD_DE"])] = v * sd.get("mul", 1)
    if not by:
        return None
    main, sgg, names = {}, {}, {}
    for rc, ser in by.items():
        code, show, sido, lev = tree[rc]
        if lev in (0, 1):
            main[code] = ser
        elif lev == 2 and sd.get("sgg", True):
            show = show if sd.get("raw_names") else norm_name(sido, show)  # 상권 이름은 그대로
            k = "%s_%s" % (sido, show)  # 표가 달라도 같은 시군구는 같은 열쇠
            sgg.setdefault(k, {}).update(ser)
            names[k] = [sido, show]
    return main, sgg, names


def build_two(sd, rows, meta):
    objs = [o[0] for o in meta["objs"]]
    a, b = sd.get("reg", "C1"), sd["sgg_obj"]
    tree = region_tree(meta, objs[int(a[1:]) - 1])
    want = sd.get("fix", {})
    main, sgg, names, pri = {}, {}, {}, {}
    for r in rows:
        if any(r.get(k) != v for k, v in want.items()):
            continue
        v = num(r["DT"])
        if v is None or r[a] not in tree:
            continue
        code, _show, sido, lev = tree[r[a]]
        if lev not in (0, 1):
            continue
        t = tidx(sd["prd"], r["PRD_DE"])
        bn = clean(r[b + "_NM"])
        if bn in TOTAL_NM:  # 시도 합계: 표에 '합계'와 '계'가 함께 있으면 '계'
            rank = TOTAL_NM.index(bn)
            if pri.get((code, t), 9) >= rank:
                pri[(code, t)] = rank
                main.setdefault(code, {})[t] = v
        elif lev == 1 and sd.get("sgg", True):
            bn = norm_name(sido, bn)
            k = "%s_%s" % (sido, bn)
            sgg.setdefault(k, {})[t] = v
            names[k] = [sido, bn]
    return main, sgg, names


def pack(sermap, prd):
    """{지역: {시점: 값}} → (첫 시점, {지역: [값…]}) — 빈 시점은 null, 끝의 빈 시점은 뺀다."""
    ts = sorted({t for s in sermap.values() for t in s})
    if not ts:
        return None, {}
    step = 3 if prd == "Q" else 6 if prd == "H" else 12 if prd == "Y" else 1
    m0, m1 = mi(ts[0]), mi(ts[-1])
    out = {}
    for k in sorted(sermap):
        s = sermap[k]
        arr = [s.get(tof(m)) for m in range(m0, m1 + 1, step)]
        while arr and arr[-1] is None:
            arr.pop()
        out[k] = [None if x is None else round(x, 6) for x in arr]
    return ts[0], out


def ecos_time(prd, t):
    if prd == "Q":  # '2024Q3'
        return "%s%02d" % (t[:4], int(t[5:]) * 3)
    return t[:6]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    cache = {}
    cats = defaultdict(lambda: {"sets": {}, "sgg": {"sets": {}, "names": {}}})
    try:
        E = json.loads((RAW / "ecos.json").read_text(encoding="utf-8")).get("series", {})
    except (OSError, ValueError):
        E = {}
    report = []
    for sd in CFG["sets"]:
        if sd.get("ecos"):
            e = E.get(sd["ecos"])
            if not e:
                report.append((sd["id"], "없음(한국은행)"))
                continue
            if e.get("regions"):  # 시도 이름 → 사이트 번호(권역 이름은 그대로)
                main_ = {}
                for nm, x in e["regions"].items():
                    nm = clean(nm)
                    code = "00" if nm in NAT else SIDO_OF.get(nm) or ("19" if nm in JG else None)
                    if code is None and not sd.get("raw_regions"):
                        continue
                    main_[code or nm] = {ecos_time(sd["prd"], t): v for t, v in zip(x["t"], x["v"])}
            else:
                main_ = {"00": {ecos_time(sd["prd"], t): v for t, v in zip(e["t"], e["v"])}}
            sgg, names = {}, {}
            src = {"org": "한국은행", "stat": sd["stat"], "via": "경제통계시스템", "tbl": e["stat"], "item": e.get("item")}
        else:
            got = build_set(sd, cache)
            if not got:
                report.append((sd["id"], "없음(%s)" % sd["tbl"]))
                continue
            main_, sgg, names = got
            if sd.get("nat_econ"):  # 표에 전국 줄이 없는 달은 한국은행 경제통계시스템의 같은 통계(국토교통부 자료) 전국 값
                try:
                    ee = json.loads((ROOT / "data" / "ecos" / "econ.json").read_text(encoding="utf-8"))["reg"][sd["nat_econ"]]
                    x = ee["regions"]["전국"]
                    nat = main_.setdefault("00", {})
                    for t, v in zip(x["t"], x["v"]):
                        nat.setdefault(t, v)
                    sd = dict(sd, note=(sd.get("note", "") + " " if sd.get("note") else "") + "전국 값은 한국은행 경제통계시스템 「%s」(%s)" % (ee["name"], ee["stat"]))
                except (OSError, ValueError, KeyError):
                    pass
            ks = [k for k in (sd.get("tbls") or [sd.get("key") or "%s_%s" % (sd["tbl"], sd["prd"])]) if cache.get(k) and cache[k][1]]
            meta = cache[ks[-1]][1]
            tbls = []
            for k in ks:
                tb = cache[k][1]["tbl"]
                if tb not in tbls:
                    tbls.append(tb)
            src = {"org": sd["org"], "stat": sd["stat"], "via": "국가통계포털", "tbl": tbls[-1] if len(tbls) == 1 else tbls[0] + " 등 " + str(len(tbls)) + "개 표", "tbls": tbls, "tblNm": meta.get("tbl_nm") or sd.get("desc")}
        t0, packed = pack(main_, sd["prd"])
        if not packed:
            report.append((sd["id"], "빈 계열"))
            continue
        last = max(t for s in main_.values() for t in s)
        rec = {"nm": sd["nm"], "u": sd.get("u", ""), "uu": sd.get("uu", ""), "p": sd["prd"], "k": sd["k"], "d": sd["d"], "t0": t0, "last": last, "src": src, "r": packed}
        for k in ("ref", "refLab", "note", "hide", "short", "stock"):
            if k in sd:
                rec[k] = sd[k]
        C = cats[sd["cat"]]
        C["sets"][sd["id"]] = rec
        if sgg:
            st0, sp = pack(sgg, sd["prd"])
            C["sgg"]["sets"][sd["id"]] = {"t0": st0, "p": sd["prd"], "r": sp}
            for k, v in names.items():
                C["sgg"]["names"].setdefault(k, v)
        report.append((sd["id"], "%s~%s, 지역 %d, 시군구 %d" % (t0, last, len(packed), len(sgg))))
    for cat, C in cats.items():
        names = C["sgg"]["names"]
        for i, k in enumerate(sorted(names, key=lambda k: (names[k][0], k))):
            names[k] = names[k][:2] + [i]
        out = {"meta": {"cat": cat, "last": max(s["last"] for s in C["sets"].values()), "sgg": bool(C["sgg"]["sets"])}, "sets": C["sets"]}
        (OUT / (cat + ".json")).write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        p2 = OUT / (cat + "_sgg.json")
        if C["sgg"]["sets"]:
            p2.write_text(json.dumps({"meta": {"cat": cat}, "sets": C["sgg"]["sets"], "names": names}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        elif p2.exists():
            p2.unlink()
    ecos_long(E)
    for k, v in report:
        print(" ", k, v)
    print("built", ", ".join("%s %d" % (c, len(C["sets"])) for c, C in cats.items()))


def ecos_long(E):
    """한국은행 계열을 한 줄에 값 하나인 내려받기용 표로(값은 받은 그대로)."""
    if not E:
        return
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["시점", "지표", "단위", "통계표", "항목 코드", "지역", "값"])
    for k in sorted(E):
        s = E[k]
        regs = s.get("regions") or {"전국": {"code": "", "t": s.get("t", []), "v": s.get("v", [])}}
        for rn in sorted(regs):
            x = regs[rn]
            for t, v in zip(x["t"], x["v"]):
                w.writerow([t, s["name"], s.get("unit") or "", s.get("stat", ""), "/".join(c if c != "{R}" else x.get("code", "") for c in s.get("codes", [])), rn, v])
    with io.TextIOWrapper(gzip.GzipFile(RAW / "ecos_long.csv.gz", "wb", compresslevel=9, mtime=0), encoding="utf-8", newline="") as f:
        f.write(buf.getvalue())


if __name__ == "__main__":
    main()
