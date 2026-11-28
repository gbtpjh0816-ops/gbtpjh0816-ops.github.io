"""지역별(전국·17개 시도·시군구) 자료 묶음 만들기.

data/raw 의 통계(국가데이터처·고용노동부·경상북도·관세청)와 data/nps, data/dart, data/factory 의 기업 자료를
지역 하나당 파일 하나(data/region/r/<지역코드>.json)로 묶는다. 화면(지역산업 탐색)은 이 파일만 읽는다.
"""
import sys as _sys
_sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
from hs_names import short_name, full_name  # noqa: E402
import collections
import csv
import gzip
import json
import re
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "region"

SIDO = [("11", "서울특별시", "서울"), ("21", "부산광역시", "부산"), ("22", "대구광역시", "대구"), ("23", "인천광역시", "인천"),
        ("24", "광주광역시", "광주"), ("25", "대전광역시", "대전"), ("26", "울산광역시", "울산"), ("29", "세종특별자치시", "세종"),
        ("31", "경기도", "경기"), ("32", "강원특별자치도", "강원"), ("33", "충청북도", "충북"), ("34", "충청남도", "충남"),
        ("35", "전북특별자치도", "전북"), ("36", "전라남도", "전남"), ("37", "경상북도", "경북"), ("38", "경상남도", "경남"),
        ("39", "제주특별자치도", "제주")]
SIDO_CODE = {}
for c, n, s in SIDO:
    SIDO_CODE[n] = SIDO_CODE[s] = c
SIDO_CODE.update({"강원도": "32", "전라북도": "35", "제주도": "39", "전국": "00"})
METRO = {"11", "21", "22", "23", "24", "25", "26"}
SGG_ALIAS = {("23", "남구"): "미추홀구", ("33", "청원군"): "청주시", ("31", "여주군"): "여주시", ("38", "마산시"): "창원시",
             ("38", "진해시"): "창원시", ("23", "제물포구"): "중구", ("23", "영종구"): "중구", ("23", "서해구"): "서구",
             ("23", "검단구"): "서구", ("34", "당진군"): "당진시", ("39", "북제주군"): "제주시", ("39", "남제주군"): "서귀포시"}  # 옛 이름, 2026년 7월 인천 행정체제 개편 뒤 새 구(통계 기준연도에는 옛 구)
GUNWI = "22520"  # 군위군: 2023년 7월 경상북도에서 대구광역시로 편입

regions = {"00": {"id": "00", "name": "전국", "level": 0}}
for c, n, s in SIDO:
    regions[c] = {"id": c, "name": n, "short": s, "level": 1, "parent": "00"}
names = collections.defaultdict(dict)  # 시도코드 -> {시군구이름: 지역코드}
R = collections.defaultdict(dict)
ksic = {}
unmatched = collections.Counter()


def rd(path):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        r = csv.reader(f)
        next(r)
        yield from r


def num(v):
    v = (v or "").strip().replace(",", "")
    if v in ("", "-", "X", "x"):
        return None
    try:
        f = float(v)
        return int(f) if f.is_integer() else round(f, 1)
    except ValueError:
        return None


def resolve(sido, name):
    """시도코드와 시군구 이름으로 지역코드를 찾는다(일반구는 시로 묶는다)."""
    name = re.sub(r"\s+", "", name or "")
    if not name or sido not in names or sido == "29":  # 세종은 시군구가 없다
        return None
    if name == "군위군":
        return GUNWI
    if sido not in METRO:
        m = re.match(r"^(.+?시)(.+구)$", name)
        if m:
            name = m.group(1)
    name = SGG_ALIAS.get((sido, name), name)
    rid = names[sido].get(name)
    if not rid:
        unmatched[(sido, name)] += 1
    return rid


def put(block, rid, code, series_idx, year_idx, value, n_series, n_years):
    d = R[rid].setdefault(block, {})
    row = d.get(code)
    if row is None:
        row = d[code] = [[None] * n_years for _ in range(n_series)]
    if value is not None and row[series_idx][year_idx] is None:
        row[series_idx][year_idx] = value


# ── 0. 지역 목록(광업·제조업조사의 지역 분류: 시군구까지) ──────────────────────────────
mmc_regions = json.loads((RAW / "mmc_regions.json").read_text(encoding="utf-8"))
for code, (nm, parent) in mmc_regions.items():
    if len(code) != 5 or code[-1] != "0" or code in ("37510", "29010"):  # 일반구는 시로 묶고, 옛 군위군(경북)은 대구로, 세종은 시도로만
        continue
    sido = code[:2]
    regions[code] = {"id": code, "name": nm, "level": 2, "parent": sido}
    names[sido][nm] = code
for c, _, _ in SIDO:
    names.setdefault(c, {})

# ── 1. KSIC 분류 이름 ─────────────────────────────────────────────────────────────
for code, _num, nm, _up in rd(RAW / "ksic11_names.csv.gz"):
    ksic[code] = nm
num2code = {}
for code in ksic:
    if code != "0" and len(code) > 1:
        num2code[code[1:]] = code

# ── 2. 전국사업체조사: 전국·시도 × 모든 산업분류 × 2020~(받은 마지막 해) ──────────────────
# 연도는 받은 자료에서 읽는다(새 해 자료가 공표되면 매월 자동 갱신 때 저절로 늘어난다).
est_rows = list(rd(RAW / "establishments_sido_2020_2024.csv.gz"))
EST_Y = sorted({int(r[0]) for r in est_rows})
for y, sc, _sn, code, nm, itm, _in, v in est_rows:
    rid = "00" if sc == "00" else sc
    if rid not in regions:
        continue
    ksic.setdefault(code, nm)
    put("est", rid, code, 0 if itm == "T1" else 1, EST_Y.index(int(y)), num(v), 2, len(EST_Y))

# ── 3. 광업·제조업조사: 전국·시도·시군구 × 광업·제조업 세세분류 × 2020~(받은 마지막 해) ─────────
mmc_rows = list(rd(RAW / "mmc_sigungu_2020_2024.csv.gz"))
# 2016~2019년: 국가데이터처가 같은 조사를 제11차 산업분류로 다시 분류해 공표한 표(DT_1FS1101_R). 코드·이름·지역 체계가 2020년 이후 표와 같다.
mmc_hist_path = RAW / "mmc_hist_2007_2020.csv.gz"
if mmc_hist_path.exists():
    cur_y = {int(r[0]) for r in mmc_rows}
    for y, tbl, itm, _iname, unit, v, _o1, rc, rn, _o2, code, nm in rd(mmc_hist_path):
        if tbl == "DT_1FS1101_R" and int(y) not in cur_y:
            if len(rc) == 5 and rc[-1] == "0" and rc not in regions and rc != "37510":
                rc = resolve(rc[:2], rn) or rc  # 2016~2019년 표는 군 지역 코드 체계가 달라(예: 달성군 22310) 이름으로 지금 코드를 찾는다
            mmc_rows.append([y, rc, rn, code, nm, itm, _iname, unit, v])
MMC_Y = sorted({int(r[0]) for r in mmc_rows})
MMC_I = {"T01": 0, "T02": 1, "T04": 2, "T06": 3}
for y, rc, _rn, code, nm, itm, _in, _unit, v in mmc_rows:
    if rc == "37510":
        rid = GUNWI
    elif len(rc) == 5:
        if rc[-1] != "0":
            continue
        rid = rc
    else:
        rid = rc
    if rid not in regions or itm not in MMC_I:
        continue
    ksic.setdefault(code, nm)
    put("mmc", rid, code, MMC_I[itm], MMC_Y.index(int(y)), num(v), 4, len(MMC_Y))

# ── 4. 고용노동부 사업체노동실태현황: 시도·시군구 × 대분류·제조업 중분류 × 2017~(받은 마지막 해) ─
zone_names = {}
moel_rows = list(rd(RAW / "moel_sigungu_2017_2024.csv.gz"))
MOEL_Y = sorted({int(r[0]) for r in moel_rows})
NMY = len(MOEL_Y)
for y, grp, zc, zn, _up, *_ in moel_rows:
    zone_names[(y, grp, zc)] = zn
for y, grp, zc, zn, up, ic, inm, itm, _iname, v in moel_rows:
    m = re.search(r"S([0A-Z]\d*)$", ic)
    if not m:
        continue
    code = m.group(1)
    if up:
        sido = SIDO_CODE.get(zone_names.get((y, grp, up), ""))
        rid = resolve(sido, zn) if sido else None
    else:
        rid = SIDO_CODE.get(zn)
    if not rid or rid not in regions:
        continue
    si = 0 if itm.endswith("ED_1") else 1
    put("moel", rid, code, si, MOEL_Y.index(int(y)), num(v), 2, NMY)
# 전국 = 17개 시도 합계
nat = {}
for c, _, _ in SIDO:
    for code, series in R[c].get("moel", {}).items():
        acc = nat.setdefault(code, [[None] * NMY for _ in range(2)])
        for si in range(2):
            for yi in range(NMY):
                v = series[si][yi]
                if v is not None:
                    acc[si][yi] = (acc[si][yi] or 0) + v
R["00"]["moel"] = nat

# ── 5. 경상북도 사업체조사: 경북 시군 × 산업 소분류 × 2020~ ─────────────────────────────
gbs_path = RAW / "gyeongbuk_sigun_sobunryu.csv.gz"
GBS_Y = []
if gbs_path.exists():
    gbs_rows = list(rd(gbs_path))
    GBS_Y = sorted({int(r[0]) for r in gbs_rows})
    for y, rc, rn, code, nm, item, v in gbs_rows:
        rid = "37" if rn == "경상북도" else resolve("37", rn)
        if not rid:
            continue
        if len(code) == 6 and code[1:3].isdigit():
            code = code[0] + code[3:]
        ksic.setdefault(code, nm)
        put("gbs", rid, code, 0 if item == "사업체수" else 1, GBS_Y.index(int(y)), num(v), 2, len(GBS_Y))

# ── 6. 관세청 시도별 품목별 수출입 ────────────────────────────────────────────────────
cus_path = RAW / "customs_sido_hs2.csv.gz"
TRADE_Y = []
if cus_path.exists():
    crow = list(rd(cus_path))
    TRADE_Y = sorted({int(r[0]) for r in crow})
    hs_names = {}
    for y, sc, _sn, hs, nm, exp, imp, _ec, _ic in crow:
        yi = TRADE_Y.index(int(y))
        hs_names.setdefault(hs, nm)
        for rid in (sc, "00"):
            t = R[rid].setdefault("trade", {"hs": {}})
            row = t["hs"].setdefault(hs, [[0] * len(TRADE_Y), [0] * len(TRADE_Y)])
            row[0][yi] += num(exp) or 0
            row[1][yi] += num(imp) or 0
    for rid in list(R):
        t = R[rid].get("trade")
        if t:
            t["names"] = {hs: short_name(hs, hs_names[hs]) for hs in t["hs"]}
            t["full"] = {hs: full_name(hs, hs_names[hs]) for hs in t["hs"]}

# ── 7. 국민연금 가입 사업장(최근 월) ──────────────────────────────────────────────────
nps = json.loads((ROOT / "data/nps/summary.json").read_text(encoding="utf-8"))
nps_idx = json.loads((ROOT / "data/nps/companies-index.json").read_text(encoding="utf-8"))
# 2026년 7월 인천 행정체제 개편: 국민연금 자료는 새 구 기준이라 통계 기준연도(옛 구)에 겹쳐 붙인다
NPS_NEW = {("23", "제물포구"): ["중구", "동구"], ("23", "영종구"): ["중구"], ("23", "서해구"): ["서구"], ("23", "검단구"): ["서구"]}
for key, v in nps["regions"].items():
    label = None
    if key == "전국":
        rids = ["00"]
    elif "|" in key:
        s, g = key.split("|", 1)
        sc = SIDO_CODE.get(s)
        if (sc, g) in NPS_NEW:
            rids, label = [names[sc].get(n) for n in NPS_NEW[(sc, g)]], g
        else:
            rids = [resolve(sc, g)]
    else:
        rids = [SIDO_CODE.get(key)]
    blk = dict(v)
    if label:
        blk["label"] = label
    if key in nps_idx:
        blk["file"] = "data/nps/companies/" + nps_idx[key]
    for rid in rids:
        if rid and rid in regions:
            R[rid].setdefault("nps", []).append(blk)

# ── 8. 상장기업(전자공시 DART) ───────────────────────────────────────────────────────
with open(ROOT / "data/dart/listed.csv", encoding="utf-8") as f:
    lr = csv.reader(f)
    next(lr)
    for name, stock, market, ind, sido, sgg, est, url in lr:
        sc = SIDO_CODE.get(sido)
        if not sc:
            continue
        code = num2code.get(ind, "")
        item = [name, stock, market, code or ind, (est or "")[:4], url]
        R[sc].setdefault("listed", []).append(item)
        rid = resolve(sc, sgg)
        if rid:
            R[rid].setdefault("listed", []).append(item)
        cnt = R["00"].setdefault("listed_by_sido", {})
        cnt[sc] = cnt.get(sc, 0) + 1

# ── 9. 팩토리온 등록공장 ─────────────────────────────────────────────────────────────
fac_lists = collections.defaultdict(list)
fac = collections.defaultdict(lambda: {"n": 0, "corp": 0, "cx": collections.Counter(), "sub": collections.Counter()})
for sido, sgg, name, cx, prod, corp in rd(ROOT / "data/factory/factories.csv.gz"):
    sc = SIDO_CODE.get(sido)
    if not sc:
        continue
    rid = resolve(sc, sgg)
    for r_ in filter(None, ("00", sc, rid)):
        b = fac[r_]
        b["n"] += 1
        b["corp"] += int(corp)
        if cx:
            b["cx"][cx] += 1
    if rid:
        fac[sc]["sub"][rid] += 1
    fac["00"]["sub"][sc] += 1
    if rid and corp == "1":
        fac_lists[rid].append([name, cx, prod])
# 산업단지별 묶음
NOT_PROD = re.compile(r"임대|(창고|창고업|보관|보관업|운수|운송업|물류|물류서비스|연구|연구개발|연구개발업|연구소|개발|개발업|개발및공급|"
                      r"설계|용역|컨설팅|서비스|판매|도매|소매|유통|시공|공사|공사업|감리|측량|검사|분석|정비|수리|수리업)$")
GENERIC = {"기타", "제품", "부품", "제조", "제조업", "기타제품", "기타부품", "산업용", "외", "등", "일체", "기타제조"}


def prod_name(pn):
    """등록공장 생산품 이름 하나를 정리한다. 생산품이 아니면 빈 문자열."""
    pn = re.sub(r"\s+", "", pn).strip(".-()[]")
    pn = re.sub(r"(외(\d+종)?|등\d+종)$", "", pn)     # 제오라이트외 → 제오라이트, 볼트외3종 → 볼트(가로등은 그대로)
    pn = re.sub(r"(제조업|제조|생산)$", "", pn)          # 무선통신장비제조 → 무선통신장비
    if len(pn) < 2 or pn.isdigit() or re.fullmatch(r"\d+종", pn) or pn in GENERIC:
        return ""
    if NOT_PROD.search(pn) and not re.search(r"(건조|제작|제조)및?(수리|정비)$", pn):
        return ""
    return pn[:24]


cx_all = collections.defaultdict(lambda: {"n": 0, "corp": 0, "rid": collections.Counter(), "prod": collections.Counter(), "list": []})
for sido, sgg, name, cx, prod, corp in rd(ROOT / "data/factory/factories.csv.gz"):
    if not cx:
        continue
    c = cx_all[cx]
    c["n"] += 1
    c["corp"] += int(corp)
    sc = SIDO_CODE.get(sido)
    rid = resolve(sc, sgg) if sc else None
    c["rid"][rid or sc or ""] += 1
    if corp == "1":
        c["list"].append([name, prod])
    # 생산품은 단어로 쪼개지 않고 신고된 이름 그대로 센다(쪼개면 '수산물로', '8종' 같은 조각이 생긴다).
    # 생산품이 아닌 값(건물임대·연구개발·소프트웨어개발·수리·창고업 등)은 빼고, 끝의 '외'·'등'은 떼어 낸다(prod_name).
    for pn in re.split(r"[,/;·]+", prod or ""):
        pn = prod_name(pn)
        if pn:
            c["prod"][pn] += 1
for rid, b in fac.items():
    R[rid]["factory"] = {"n": b["n"], "corp": b["corp"], "complex": b["cx"].most_common(20),
                         "in_complex": sum(b["cx"].values()), "sub": dict(b["sub"]),
                         "file": f"data/region/f/{rid}.json" if rid in fac_lists else None}

# ── 9-1. 20년 추이용 옛 통계: 기준(조사 방식·산업분류)이 달라 지금 통계에 이어 붙이지 않고 'long'에 따로 둔다 ─────
#   esh: 전국사업체조사(조사기반, 제10차 산업분류로 소급) 2006~2020 · 전국·17개 시도 · 대분류·중분류
#   mmh: 광업·제조업조사(제10차 산업분류, DT_1FS1001) 2007~2016 · 전국·시도·시군구 · 대분류·중분류(2010년은 조사 없음)
#   moh: 고용노동부 사업체노동실태현황(제8·9차 산업분류) 2004~2016 · 시도·시군구 · 전체 산업과 제조업
LONG_Y = {}
POISON = set()  # 옛 시군을 더할 때 한 곳이라도 비공개면 합계도 비공개


def _nm(s):
    return re.sub(r"[\s·ㆍ,()（）;]", "", s or "")


def put_long(rid, ds, code, si, yi, v, ns, ny, add=False):
    d = R[rid].setdefault("long", {}).setdefault(ds, {})
    row = d.get(code)
    if row is None:
        row = d[code] = [[None] * ny for _ in range(ns)]
    if v is None:
        if add:
            POISON.add((rid, ds, code, si, yi))
        return
    if add and row[si][yi] is not None:
        row[si][yi] += v
    elif row[si][yi] is None:
        row[si][yi] = v


esh_rows = [r for p in (RAW / "est_hist_2006_2020.csv.gz", RAW / "est_hist_fill_2006_2020.csv.gz") if p.exists() for r in rd(p)]
if esh_rows:
    ESH_Y = sorted({int(r[0]) for r in esh_rows})
    LONG_Y["esh"] = ESH_Y
    for y, _t, _ic, iname, _u, v, _o1, rc, _rn, _o2, code, nm, _o3, _bc, bn in esh_rows:
        if len(code) > 3 or bn != "계":
            continue
        if code != "0" and _nm(nm) != _nm(ksic.get(code)):  # 제10차와 제11차에서 이름(범위)이 다른 업종은 잇지 않는다(J60·K65)
            continue
        rid = "00" if rc == "00" else rc
        if rid not in regions or rid in ("29",) and int(y) < 2012:
            continue
        put_long(rid, "esh", code, 0 if iname == "사업체수" else 1, ESH_Y.index(int(y)), num(v), 2, len(ESH_Y))

mmh_rows = [r for r in rd(RAW / "mmc_hist_2007_2020.csv.gz") if r[1] == "DT_1FS1001" and int(r[0]) <= 2016] if (RAW / "mmc_hist_2007_2020.csv.gz").exists() else []
if mmh_rows:
    # 어떤 해에는 시 합계 줄 없이 일반구 줄만 있다(예: 2007년 청주시 = 상당구 + 흥덕구). 그때는 일반구를 더해 시 합계 줄을 만든다.
    code_name = {r[7]: r[8] for r in mmh_rows if len(r[7]) == 5 and r[7][-1] == "0"}
    have = {(r[0], r[2], r[10], r[7]) for r in mmh_rows}
    gu = collections.defaultdict(list)
    for r in mmh_rows:
        if len(r[7]) == 5 and r[7][-1] != "0" and r[7][:4] + "0" in code_name and (r[0], r[2], r[10], r[7][:4] + "0") not in have:
            gu[(r[0], r[2], r[10], r[7][:4] + "0")].append(num(r[5]))
    for (y, itm, code, pc), vals in gu.items():
        v = None if any(x is None for x in vals) else sum(vals)
        mmh_rows.append([y, "DT_1FS1001", itm, "", "", "" if v is None else str(v), "", pc, code_name[pc], "", code, ksic.get(code, "")])
    MMH_Y = list(range(min(int(r[0]) for r in mmh_rows), max(int(r[0]) for r in mmh_rows) + 1))  # 빠진 해(2010)도 자리를 둔다
    LONG_Y["mmh"] = MMH_Y
    for y, _t, itm, _iname, _u, v, _o1, rc, _rn, _o2, code, nm, *_ in mmh_rows:
        if len(code) > 3 or itm not in MMC_I:
            continue
        if code != "0" and _nm(nm) != _nm(ksic.get(code)):
            continue
        if rc == "37510":
            rid = GUNWI
        elif len(rc) == 5 and rc[-1] != "0":
            continue
        elif len(rc) == 5 and rc not in regions:
            rid = resolve(rc[:2], _rn)  # 옛 시군(마산·진해→창원 등)은 이름으로 지금 시에 더한다
        else:
            rid = rc
        if not rid or rid not in regions:
            continue
        put_long(rid, "mmh", code, MMC_I[itm], MMH_Y.index(int(y)), num(v), 4, len(MMH_Y), add=len(rc) == 5)

moh_path = RAW / "moel_hist_2004_2016.csv.gz"
if moh_path.exists():
    moh_rows = list(rd(moh_path))
    MOH_Y = sorted({int(r[0]) for r in moh_rows})
    # 통합된 뒤에도 빈 줄로 남은 옛 시군(예: 2010~2013년 마산시·진해시)은 건너뛴다(전체 산업 값이 비어 있는 줄)
    dead = {(r[0], r[7]) for r in moh_rows if (r[10].endswith(".0") or r[10].endswith("_9S0")) and num(r[5]) is None}
    LONG_Y["moh"] = MOH_Y
    for y, _t, itm, _iname, _u, v, _o1, zc, zn, _o2, ic, _inm, *_ in moh_rows:
        ind = ic.split(".")[-1] if "." in ic else re.sub(r"^.*_9S", "", ic)
        if int(y) <= 2006:  # 제8차 분류: C는 광업, D가 제조업(제9차 이후 C)
            if ind == "C":
                continue
            if ind == "D":
                ind = "C"
        if ind not in ("0", "C"):
            continue
        if (y, zc) in dead:
            continue
        tail = zc.split("_")[-1]
        if "ZONE_" in zc and tail.startswith("07"):
            tail = tail[2:]
        sido = tail[:2]
        rid = sido if len(tail) == 2 else resolve(sido, zn)
        if not rid or rid not in regions:
            continue
        # 옛 시군(마산·진해→창원, 청원→청주)은 지금 시에 더한다
        put_long(rid, "moh", ind, 0 if itm.endswith("ED_1") else 1, MOH_Y.index(int(y)), num(v), 2, len(MOH_Y), add=len(tail) > 2)
    for rid_, ds_, code_, si_, yi_ in POISON:
        R[rid_]["long"][ds_][code_][si_][yi_] = None
    nat = {}
    for c, _, _ in SIDO:
        for code_, series in R[c].get("long", {}).get("moh", {}).items():
            acc = nat.setdefault(code_, [[None] * len(MOH_Y) for _ in range(2)])
            for si in range(2):
                for yi in range(len(MOH_Y)):
                    v = series[si][yi]
                    if v is not None:
                        acc[si][yi] = (acc[si][yi] or 0) + v
    R["00"].setdefault("long", {})["moh"] = nat


# ── 10. 5극3특 권역(초광역권): 소속 시도를 더한다 ───────────────────────────────────────
GROUPS = [("sudo", "수도권", ["11", "23", "31"]), ("dongnam", "동남권", ["21", "26", "38"]),
          ("daegyeong", "대경권", ["22", "37"]), ("jungbu", "중부권", ["25", "29", "33", "34"]),
          ("honam", "호남권", ["24", "36"])]
SPECIAL = ["32", "35", "39"]  # 3특: 강원·전북·제주 특별자치도


def add_blocks(blocks):
    """같은 모양의 시계열 묶음을 더한다. 한 시도라도 비공개면 합계도 비공개, 행이 없으면 0으로 본다."""
    codes = set()
    for b in blocks:
        codes.update(b)
    out = {}
    for code in codes:
        rows = [b.get(code) for b in blocks]
        shape = next(r for r in rows if r)
        acc = [[0] * len(s) for s in shape]
        for r in rows:
            if r is None:
                continue
            for si, s in enumerate(r):
                for yi, x in enumerate(s):
                    if acc[si][yi] is None:
                        continue
                    acc[si][yi] = None if x is None else acc[si][yi] + x
        out[code] = acc
    return out


for gid, gname, members in GROUPS:
    regions[gid] = {"id": gid, "name": gname, "level": 1, "parent": "00", "group": True, "members": members}
    for m in members:
        regions[m]["group"] = gid
    G = R[gid]
    for ds in ("est", "mmc", "moel"):
        bl = [R[m][ds] for m in members if ds in R[m]]
        if bl:
            G[ds] = add_blocks(bl)
    for ds in LONG_Y:
        bl = [R[m]["long"][ds] for m in members if ds in R[m].get("long", {})]
        if len(bl) == len(members):
            G.setdefault("long", {})[ds] = add_blocks(bl)
    tr = [R[m]["trade"] for m in members if "trade" in R[m]]
    if tr:
        G["trade"] = {"hs": add_blocks([t["hs"] for t in tr]), "names": {k: v for t in tr for k, v in t["names"].items()},
                      "full": {k: v for t in tr for k, v in t.get("full", {}).items()}}
    nb = [b for m in members for b in R[m].get("nps", [])]
    if nb:
        ind = collections.defaultdict(lambda: [0, 0])
        for b in nb:
            for name, emp, cnt in b.get("ind", []):
                ind[name][0] += emp
                ind[name][1] += cnt
        G["nps"] = [{"n": sum(b["n"] for b in nb), "emp": sum(b["emp"] for b in nb), "corp": sum(b.get("corp", 0) for b in nb),
                     "new": sum(b["new"] for b in nb), "lost": sum(b["lost"] for b in nb),
                     "ind": sorted([[k, v[0], v[1]] for k, v in ind.items()], key=lambda x: -x[1])[:40],
                     "partial_ind": True}]
        shown = {x[0] for x in G["nps"][0]["ind"]}
        gfx = sorted([f for b in nb for f in b.get("fix", []) if f[0] in shown], key=lambda f: -f[3])
        if gfx:
            G["nps"][0]["fix"] = gfx
    G["listed"] = [x for m in members for x in R[m].get("listed", [])]
    fb = [R[m]["factory"] for m in members if "factory" in R[m]]
    if fb:
        cx = collections.Counter()
        for m in members:
            cx.update(dict(fac[m]["cx"]))
        G["factory"] = {"n": sum(f["n"] for f in fb), "corp": sum(f["corp"] for f in fb), "complex": cx.most_common(20),
                        "in_complex": sum(f["in_complex"] for f in fb), "sub": {m: R[m]["factory"]["n"] for m in members if "factory" in R[m]},
                        "file": None}
for s in SPECIAL:
    regions[s]["group"] = s

# ── 쓰기 ────────────────────────────────────────────────────────────────────────
(OUT / "r").mkdir(parents=True, exist_ok=True)
(OUT / "f").mkdir(parents=True, exist_ok=True)
for p in list((OUT / "r").glob("*.json")) + list((OUT / "f").glob("*.json")):
    p.unlink()


def dump(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


years = {"est": EST_Y, "mmc": MMC_Y, "moel": MOEL_Y, "gbs": GBS_Y, "trade": TRADE_Y}
index = []
for rid, meta in regions.items():
    data = R.get(rid, {})
    if meta["level"] == 2 and not data:
        continue
    blk = {**meta, "years": {k: years[k] for k in years if k in data}}
    for k in ("est", "mmc", "moel", "gbs", "trade", "nps", "listed", "factory", "listed_by_sido", "long"):
        if k in data:
            blk[k] = data[k]
    dump(OUT / "r" / f"{rid}.json", blk)
    index.append({**meta, "has": sorted(k for k in data)})
for rid, rows in fac_lists.items():
    rows.sort()
    dump(OUT / "f" / f"{rid}.json", rows)

# 비교용: 같은 상위지역 안의 하위지역들(전국→시도, 시도→시군구)의 마지막 연도 값
(OUT / "c").mkdir(parents=True, exist_ok=True)
for p in (OUT / "c").glob("*.json"):
    p.unlink()
for ds in ("est", "moel", "mmc", "gbs"):
    kids = collections.defaultdict(dict)
    last = len(years[ds]) - 1

    first = max(0, last - 4)  # 5개년 창의 첫해

    def latest(block):
        """[마지막 해 계열값들..., 종사자수 전체 연도]"""
        return {code: [s[last] for s in series] + [series[1]] for code, series in block.items()
                if any(s[last] is not None for s in series)}

    for rid, meta in regions.items():
        par = meta.get("parent")
        block = R.get(rid, {}).get(ds)
        if not block:
            continue
        if meta.get("group") is True or rid in SPECIAL:
            kids["kw"][rid] = latest(block)  # 5극3특 비교
        if not par or meta.get("group") is True:
            continue
        kids[par][rid] = latest(block)
    for gid, _, members in GROUPS:  # 권역 안 시군구 비교
        merged = {k: v for m in members for k, v in kids.get(m, {}).items()}
        if merged:
            kids[gid] = merged
    for par, obj in kids.items():
        # 소분류 이하가 있으면 따로 둬서 처음 여는 파일을 가볍게 한다(전체 합계 '0'은 양쪽에 둔다)
        base = {rid: {k: x for k, x in d.items() if len(k) <= 3} for rid, d in obj.items()}
        deep = {rid: {k: x for k, x in d.items() if len(k) >= 4 or k == "0"} for rid, d in obj.items()}
        dump(OUT / "c" / f"{ds}-{par}.json", base)
        if any(len(d) > 1 for d in deep.values()):
            dump(OUT / "c" / f"{ds}-{par}-x.json", deep)

# 산업단지 목록과 단지별 법인 공장
(OUT / "cx").mkdir(parents=True, exist_ok=True)
for p in (OUT / "cx").glob("*.json"):
    p.unlink()
cx_index = []
for i, (nm, c) in enumerate(sorted(cx_all.items(), key=lambda kv: -kv[1]["n"])):
    rid = c["rid"].most_common(1)[0][0]
    cx_index.append([nm, rid, c["n"], c["corp"], [w for w, _ in c["prod"].most_common(5)], dict(c["rid"])])
    dump(OUT / "cx" / f"{i}.json", {"name": nm, "rid": rid, "n": c["n"], "corp": c["corp"], "regions": dict(c["rid"]),
                                    "prod": c["prod"].most_common(30), "list": sorted(c["list"])})
dump(OUT / "cx" / "index.json", cx_index)

fetch_log = json.loads((RAW / "fetch_log.json").read_text(encoding="utf-8")) if (RAW / "fetch_log.json").exists() else {}
dump(OUT / "index.json", {
    "built": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    "years": years,
    "long_years": LONG_Y,
    "kosis_tables": fetch_log.get("tables", {}),
    "nps": nps.get("meta", {}),
    "regions": sorted(index, key=lambda r: r["id"]),
})
dump(OUT / "ksic.json", ksic)
print("regions", len(index), "unmatched", unmatched.most_common(30))
