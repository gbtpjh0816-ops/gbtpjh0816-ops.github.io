"""읍면동(행정동) 지도 + 국민연금 사업장 집계 → data/region/dong/<시군구 지역코드>.json

- 경계: admdongkor ver20251231(통계 기준연도와 같은 옛 구 체계), mapshaper로 줄인 dong.json
- 사업장: 국민연금 가입 사업장 내역(2026-10)의 고객행정동주소코드. 새 행정코드(2026년 개편)는 이름으로 옛 동에 맞춘다.
- 업종: scripts/nps_fix.csv 보정표의 사업장만 보정 업종으로 집계하고 원자료 업종은 함께 남긴다(scripts/nps_fix.py).
실행: python scripts/build_dong.py <지도 폴더> <국민연금 CSV> <2026년 행정동 경계> data/region/dong
"""
import collections
import csv
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import nps_fix  # noqa: E402

FIX = nps_fix.load()
M = Path(sys.argv[1])
CSV = Path(sys.argv[2])
NEW = Path(sys.argv[3])
OUT = Path(sys.argv[4])
OUT.mkdir(parents=True, exist_ok=True)

geo = json.load(open(M / "dong.json", encoding="utf-8"))["features"]
pts = {f["properties"]["adm"]: f["geometry"]["coordinates"] for f in json.load(open(M / "dong_pts.json", encoding="utf-8"))["features"]}
by_code = {f["properties"]["adm"]: f for f in geo}
name_idx = collections.defaultdict(list)  # (시도, 동이름) -> [adm]
for f in geo:
    p = f["properties"]
    name_idx[(p["sido"], p["dong"])].append(p["adm"])
SIDO_ADM = {"11": "11", "26": "21", "27": "22", "28": "23", "29": "24", "30": "25", "31": "26", "36": "29", "41": "31",
            "42": "32", "51": "32", "43": "33", "44": "34", "45": "35", "52": "35", "46": "36", "47": "37", "48": "38", "50": "39"}
# 새 코드 → (시도, 동이름)
newmap = {}
for f in json.load(open(NEW, encoding="utf-8"))["features"]:
    p = f["properties"]
    newmap[p["adm_cd2"]] = (p["sidonm"], p["adm_nm"].split(" ")[-1], p["sggnm"])
SIDO_NAME = {"서울특별시": "11", "부산광역시": "21", "대구광역시": "22", "인천광역시": "23", "광주광역시": "24", "대전광역시": "25", "울산광역시": "26",
             "세종특별자치시": "29", "경기도": "31", "강원특별자치도": "32", "충청북도": "33", "충청남도": "34", "전북특별자치도": "35", "전라남도": "36",
             "경상북도": "37", "경상남도": "38", "제주특별자치도": "39"}
GJ = {"동구", "서구", "남구", "북구", "광산구"}


def resolve(code):
    if code in by_code:
        return code
    if code in newmap:
        sidonm, dong, sgg = newmap[code]
        if sidonm == "전남광주통합특별시":
            sidonm = "광주광역시" if sgg in GJ else "전라남도"
        sc = SIDO_NAME.get(sidonm)
        c = name_idx.get((sc, dong), [])
        if len(c) == 1:
            return c[0]
    return None


agg = {}
miss = collections.Counter()
with open(CSV, encoding="cp949", errors="replace", newline="") as fh:
    r = csv.reader(fh)
    head = next(r)
    ix = {h: i for i, h in enumerate(head)}
    i_st = [i for h, i in ix.items() if h.startswith("사업장가입상태코드")][0]
    i_kind = [i for h, i in ix.items() if h.startswith("사업장형태구분코드")][0]
    for row in r:
        if len(row) < len(head) or row[i_st] != "1":
            continue
        code = row[ix["고객행정동주소코드"]].strip()
        adm = resolve(code)
        if not adm:
            miss[code[:5]] += 1
            continue
        a = agg.setdefault(adm, {"n": 0, "emp": 0, "corp": 0, "new": 0, "lost": 0, "ind": collections.Counter(), "indn": collections.Counter(), "top": [], "fix": []})
        emp = int(row[ix["가입자수"]] or 0)
        a["n"] += 1
        a["emp"] += emp
        a["new"] += int(row[ix["신규취득자수"]] or 0)
        a["lost"] += int(row[ix["상실가입자수"]] or 0)
        corp = row[i_kind] == "1"
        a["corp"] += corp
        nm = row[ix["사업장명"]].strip()
        ind, raw = nps_fix.apply(FIX, nm, row[ix["사업장업종코드"]].strip(), row[ix["사업장업종코드명"]].strip() or "업종 미상")
        a["ind"][ind] += emp
        a["indn"][ind] += 1
        if raw:
            a["fix"].append([ind, nm, raw, emp])
        if corp and emp >= 10:
            a["top"].append([nm, ind, emp] + ([raw] if raw else []))
print("dongs with data", len(agg), "unmatched rows", sum(miss.values()), miss.most_common(8))

# 시군구별 파일
groups = collections.defaultdict(list)
for f in geo:
    groups[f["properties"]["rid"]].append(f)


def polys(g):
    return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]


def area(ring):
    return abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:]))) / 2


n_files = 0
for rid, feats in groups.items():
    xs, ys = [], []
    for f in feats:
        for poly in polys(f["geometry"]):
            for x, y in poly[0]:
                xs.append(x); ys.append(y)
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    W, pad = 1000, 24
    s = (W - 2 * pad) / max(x1 - x0, (y1 - y0) * 1.0)
    H = round((y1 - y0) * s + 2 * pad)

    def P(x, y):
        return round((x - x0) * s + pad, 1), round((y1 - y) * s + pad, 1)

    items, data = [], {}
    for f in feats:
        p = f["properties"]
        parts = []
        for poly in polys(f["geometry"]):
            for ring in poly:
                if area(ring) * s * s < 2:
                    continue
                pp, last = [], None
                for q in (P(x, y) for x, y in ring):
                    if q != last:
                        pp.append(q); last = q
                if len(pp) < 3:
                    continue
                d = "M%g,%g" % pp[0]
                px, py = pp[0]
                rel = []
                for x, y in pp[1:]:
                    rel.append("%g,%g" % (round(x - px, 1), round(y - py, 1)))
                    px, py = x, y
                parts.append(d + "l" + " ".join(rel) + "z")
        lp = pts.get(p["adm"])
        lx, ly = P(*lp) if lp else (None, None)
        items.append({"id": p["adm"], "name": p["dong"], "d": "".join(parts), "x": lx, "y": ly})
        a = agg.get(p["adm"])
        if a:
            top10 = a["ind"].most_common(10)
            shown = {k for k, _ in top10}
            fx = sorted([f for f in a["fix"] if f[0] in shown], key=lambda f: -f[3])[:8]
            data[p["adm"]] = [a["n"], a["emp"], a["corp"], a["new"], a["lost"],
                              [[k, v, a["indn"][k]] for k, v in top10],
                              sorted(a["top"], key=lambda t: -t[2])[:10]] + ([fx] if fx else [])
    json.dump({"w": W, "h": H, "ym": "2026-10", "items": items, "nps": data}, open(OUT / f"{rid}.json", "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    n_files += 1
print("files", n_files)
