"""생활 인프라 위치 자료 대조(tools/poi/build.py 와 따로 짠 검산): 원자료 행 ↔ data/poi 파일.

실행: python3 tools/poi/verify.py   (원자료 data/raw/place/poi 가 있는 GitHub 작업 환경에서)
1) 이름 있는 곳: 원자료에서 이름으로 찾은 행의 좌표와, 지도 파일(data/poi)에서 같은 이름 점의 좌표·시군구를 나란히 찍는다.
2) 분류별 점 수: 원자료에서 좌표가 있는 행 수(중복 정리 전)와 색인(index.json)의 점 수.
3) 시군구별 합계가 분류 전국 합계와 같은지.
결과는 작업 기록과 data/poi/verify.json 에 남긴다(올리지 않음).
"""
import csv
import gzip
import json
import re
import sys
from collections import Counter
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import gzjson  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data/raw/place/poi"
OUT = ROOT / "data/poi"
csv.field_size_limit(10 ** 8)

SPOTS = [  # (원자료, 찾는 이름(정규식), 지도 분류, 지도 이름, 기대 시군구)
    ("subway", r"^강남(역)?$", "subway", "강남역", "11680"),
    ("subway", r"^동대구(역)?$", "subway", "동대구역", "27140"),
    ("subway", r"^서면(역)?$", "subway", "서면역", "26230"),
    ("subway", r"^반월당(역)?$", "subway", "반월당역", "27110"),
    ("rail_kr", r"^포항(역)?$", "rail", "포항역", "47113"),
    ("rail_kr", r"^동대구(역)?$", "rail", "동대구역", "27140"),
    ("rail_korail", r"^구미(역)?$", "rail", "구미역", "47190"),
    ("rail_korail", r"^경산(역)?$", "rail", "경산역", "47290"),
    ("airport", r"^대구", "airport", None, "27140"),
    ("market_std", r"^서문시장2지구", "market", None, "27110"),
    ("school", r"^구미초등학교$", "school", "구미초등학교", "47190"),
    ("school", r"^경북고등학교$", "school", "경북고등학교", "27260"),
    ("hira_hosp", r"^경북대학교병원$", "hosp", "경북대학교병원", "27110"),
    ("hira_hosp", r"^포항성모병원$", "hosp", "포항성모병원", "47111"),
    ("univ", r"^영남대학교$", "univ", "영남대학교", "47290"),
    ("busstop", r"^포항역", "bus", None, "47113"),
    ("busstop", r"^동대구역", "bus", None, "27140"),
]


def raw_rows(name):
    p = RAW / (name + ".csv.gz")
    if not p.exists():
        return None, []
    with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
        r = csv.reader(f)
        h = next(r, [])
        return h, list(r)


def col(h, *pats):
    for p in pats:
        for i, x in enumerate(h):
            if re.search(p, re.sub(r"\s", "", x), re.I):
                return i
    return None


def poi_rows(cat, sgg=None):
    idx = json.loads((OUT / "index.json").read_text(encoding="utf-8"))
    ci = idx["cats"].get(cat)
    if not ci:
        return []
    p = OUT / cat / ("all.json" if ci["files"] == "all" else "%s.json" % sgg)
    if not p.exists():
        return []
    d = json.loads(gzjson.read_text(p))
    c = {k: i for i, k in enumerate(d["cols"])}
    return [{"name": r[c["name"]], "lat": r[c["lat"]], "lng": r[c["lng"]], "sub": r[c["sub"]] if "sub" in c else "", "sgg": r[c["sgg"]] if "sgg" in c else sgg} for r in d["rows"]]


def _d(a, b, c, d):
    import math
    p = math.pi / 180
    h = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 12742000 * math.asin(math.sqrt(h))


def all_points(cat):
    """분류의 모든 점(name, lat, lng, sgg)."""
    idx = json.loads((OUT / "index.json").read_text(encoding="utf-8"))
    ci = idx["cats"].get(cat)
    if not ci:
        return []
    if ci["files"] == "all":
        return poi_rows(cat)
    out = []
    for g, v in idx["sgg"].items():
        if v.get(cat):
            out += poi_rows(cat, g)
    return out


def near(cat, ref):
    """좌표 검산: 분류의 점마다 가장 가까운 다른 자료(ref, 예: 버스정류장·음식점)의 점까지 거리. 좌표계를 잘못 바꾸면(수백 m 밀림) 크게 벌어진다."""
    pts = all_points(cat)
    if not pts:
        return None
    grid = {}
    for q in all_points(ref):
        grid.setdefault((int(q["lat"] * 100), int(q["lng"] * 100)), []).append(q)
    ds = []
    for x in pts:
        y0, x0 = int(x["lat"] * 100), int(x["lng"] * 100)
        best = None
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for q in grid.get((y0 + dy, x0 + dx), ()):
                    d = _d(x["lat"], x["lng"], q["lat"], q["lng"])
                    if best is None or d < best:
                        best = d
        ds.append((best if best is not None else 99999, x["name"], x["sgg"]))
    ds.sort()
    v = [d for d, _n, _g in ds]
    return {"ref": ref, "n": len(v), "median_m": round(v[len(v) // 2]), "le200": round(sum(1 for d in v if d <= 200) / len(v), 4),
            "le500": round(sum(1 for d in v if d <= 500) / len(v), 4), "worst": [[round(d), n, g] for d, n, g in ds[-5:]]}


def main():
    idx = json.loads((OUT / "index.json").read_text(encoding="utf-8"))
    out = {"spots": [], "counts": {}, "sgg_sum": {}}
    for src, rx, cat, nm, want in SPOTS:
        h, rows = raw_rows(src)
        if not h:
            out["spots"].append({"src": src, "name": nm, "raw": "원자료 없음"})
            continue
        ni = col(h, r"^역사명$", r"^역명$", r"^역이름$", r"정류장명|정류소명", r"^학교명$", r"^요양기관명$", r"^시장명$", r"^공항명$", r"학교명|대학명", r"명$")
        la, lo = col(h, r"위도", r"좌표\(?y", r"^lat"), col(h, r"경도", r"좌표\(?x", r"^lo?n")
        hits = [(r[ni], r[la], r[lo]) for r in rows if ni is not None and re.search(rx, r[ni].strip())][:4]
        mp = [x for x in poi_rows(cat, want) if (x["name"] == nm if nm else re.search(rx, x["name"]))][:4]
        ok = bool(hits) and bool(mp) and any(x["sgg"] == want for x in mp) and any(abs(float(a) - x["lat"]) < 0.01 and abs(float(b) - x["lng"]) < 0.01
                                                                                for _n, a, b in hits for x in mp if a and b)
        out["spots"].append({"src": src, "name": nm, "want_sgg": want, "raw": hits, "map": mp, "ok": ok})
        print("SPOT", "맞음" if ok else "확인 필요", src, nm, "원자료", hits[:2], "지도", mp[:2], flush=True)
    for cat, ci in idx["cats"].items():
        s = sum(v.get(cat, 0) for v in idx["sgg"].values())
        out["sgg_sum"][cat] = [ci.get("n"), s]
        if s != ci.get("n"):
            print("합계 다름", cat, ci.get("n"), s)
    for src in sorted(p.name[:-7] for p in RAW.glob("*.csv.gz")):
        if src == "stores":
            continue
        h, rows = raw_rows(src)
        la, lo = col(h, r"위도", r"좌표\(?y", r"latitude"), col(h, r"경도", r"좌표\(?x", r"longitude")
        n = sum(1 for r in rows if la is not None and lo is not None and r[la].strip() and r[lo].strip())
        out["counts"][src] = {"rows": len(rows), "with_xy": n}
    st = RAW / "stores.meta.json"
    if st.exists():
        m = json.loads(st.read_text(encoding="utf-8"))
        big = Counter()
        for a, b, c, v in m.get("cats", []):
            big[a] += v
        out["counts"]["stores"] = {"rows": m.get("rows"), "by_large": dict(big)}
    out["index_n"] = {k: v.get("n") for k, v in idx["cats"].items()}
    out["near"] = {}
    for cat, ref in (("large", "food"), ("market", "food"), ("subway", "bus"), ("rail", "bus"), ("univ", "bus"), ("school", "bus"), ("library", "bus"), ("hosp", "pharm")):
        r = near(cat, ref)
        if r:
            out["near"][cat] = r
            print("NEAR", cat, json.dumps(r, ensure_ascii=False), flush=True)
    (OUT / "verify.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("COUNTS", json.dumps(out["counts"], ensure_ascii=False))
    print("INDEX", json.dumps(out["index_n"], ensure_ascii=False))


if __name__ == "__main__":
    main()
