"""전국 시군구를 한 장에 그린 지도(data/region/map/kr-sgg.json) 만들기.

입력: 국가데이터처 SGIS 시군구 경계(투영 좌표 GeoJSON, sgg.json)와 대표점(sgg_pts.json). 실행: python3 tools/map/kr_sgg.py 경계폴더 data/region/map
사이트의 다른 지도(svgmaps.py)와 같은 방식으로 SVG 경로를 만든다. 울릉군·옹진군도 실제 위치 그대로 둔다.
"""
import json
import sys
from pathlib import Path

M, OUT = Path(sys.argv[1]), Path(sys.argv[2])


def polys(g):
    return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]


def area(r):
    return abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(r, r[1:]))) / 2


feats = json.load(open(M / "sgg.json", encoding="utf-8"))["features"]
pts = {f["properties"]["rid"]: f["geometry"]["coordinates"] for f in json.load(open(M / "sgg_pts.json", encoding="utf-8"))["features"]}
xs, ys = [], []
for f in feats:
    for p in polys(f["geometry"]):
        for x, y in p[0]:
            xs.append(x); ys.append(y)
x0, y0, x1, y1 = min(xs), min(ys), max(xs), max(ys)
W, PAD = 1000, 20
s = (W - 2 * PAD) / (x1 - x0)
H = round((y1 - y0) * s + 2 * PAD)


def P(x, y):
    return round((x - x0) * s + PAD, 1), round((y1 - y) * s + PAD, 1)


items = []
for f in feats:
    rid, parts = f["properties"]["rid"], []
    for poly in polys(f["geometry"]):
        for ring in poly:
            if area(ring) * s * s < 0.8:
                continue
            out, last = [], None
            for p in (P(x, y) for x, y in ring):
                if p != last:
                    out.append(p); last = p
            if len(out) < 3:
                continue
            px, py = out[0]
            rel = []
            for x, y in out[1:]:
                rel.append("%g,%g" % (round(x - px, 1), round(y - py, 1))); px, py = x, y
            parts.append("M%g,%g" % out[0] + "l" + " ".join(rel) + "z")
    lp = pts.get(rid)
    lx, ly = P(*lp) if lp else (None, None)
    items.append({"id": rid, "sido": f["properties"]["sido"], "d": "".join(parts), "x": lx, "y": ly})
json.dump({"w": W, "h": H, "items": items}, open(OUT / "kr-sgg.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("kr-sgg.json", W, H, len(items), (OUT / "kr-sgg.json").stat().st_size)
