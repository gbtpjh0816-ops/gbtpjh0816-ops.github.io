"""시군구·시도 중심 좌표(지도 화면의 첫 위치용) → data/rtms/sgg_centroids.json

자료: 국가데이터처 통계지리정보서비스(SGIS) 행정동 경계를 vuski/admdongkor 가 가공한 자료(ver20251231, CC BY 4.0, 사이트 '입체 지도'와 같은 자료)의
행정동 대표점(UTM-K, EPSG:5179). 행정동 대표점을 위경도로 바꿔(표준 라이브러리로 횡메르카토르 역변환) 시군구마다 평균을 낸다.
행정동 코드 앞 5자리 = 시군구 코드. 그 뒤 바뀐 시군구(2026년 전남광주통합특별시·인천 행정체제 개편 등)는 data/rtms/sgg_codes.json 의
예전 코드 → 지금 코드(하나로 이어지는 곳만)로 옮기고, 여럿으로 나뉜 곳은 비워 둔다(지도는 이름으로 찾아 옮김).
카카오 등 지도 회사의 좌표는 쓰지 않는다. 실행: python3 scripts/rtms_centroids.py <dong_pts.json>
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "rtms" / "sgg_centroids.json"
A, F = 6378137.0, 1 / 298.257222101  # GRS80
K0, LAT0, LON0, FE, FN = 0.9996, 38.0, 127.5, 1000000.0, 2000000.0


def inv_tm(x, y):
    """UTM-K(EPSG:5179) → (위도, 경도). Snyder(1987) 횡메르카토르 역변환."""
    e2 = F * (2 - F)
    ep2 = e2 / (1 - e2)

    def mlen(phi):
        return A * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * math.sin(2 * phi)
                    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * math.sin(4 * phi) - (35 * e2 ** 3 / 3072) * math.sin(6 * phi))
    m = mlen(math.radians(LAT0)) + (y - FN) / K0
    mu = m / (A * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256))
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    phi1 = (mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu)
            + (151 * e1 ** 3 / 96) * math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * math.sin(8 * mu))
    c1 = ep2 * math.cos(phi1) ** 2
    t1 = math.tan(phi1) ** 2
    n1 = A / math.sqrt(1 - e2 * math.sin(phi1) ** 2)
    r1 = A * (1 - e2) / (1 - e2 * math.sin(phi1) ** 2) ** 1.5
    d = (x - FE) / (n1 * K0)
    lat = phi1 - (n1 * math.tan(phi1) / r1) * (d ** 2 / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * ep2) * d ** 4 / 24
                                               + (61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * ep2 - 3 * c1 ** 2) * d ** 6 / 720)
    lon = (d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * ep2 + 24 * t1 ** 2) * d ** 5 / 120) / math.cos(phi1)
    return math.degrees(lat), LON0 + math.degrees(lon)


def main():
    pts = json.load(open(sys.argv[1], encoding="utf-8"))["features"]
    codes = json.loads((ROOT / "data" / "rtms" / "sgg_codes.json").read_text(encoding="utf-8"))
    alias = {oc: o["to"][0] for oc, o in codes["old"].items() if len(o.get("to") or []) == 1}
    leaves = {c for c, x in codes["sgg"].items() if x.get("leaf")}
    acc, sido = {}, {}
    for f in pts:
        adm = f["properties"]["adm"]
        lat, lng = inv_tm(*f["geometry"]["coordinates"][:2])
        c = adm[:5]
        c = c if c in codes["sgg"] else alias.get(c, c)
        for k, d in ((c, acc), (c[:2], sido)):
            a = d.setdefault(k, [0.0, 0.0, 0])
            a[0] += lat
            a[1] += lng
            a[2] += 1
        # 구가 있는 시(시 코드)도: 앞 네 자리 + 0
        p = c[:4] + "0"
        if p != c and p in codes["sgg"] and not codes["sgg"][p].get("leaf"):
            a = acc.setdefault(p, [0.0, 0.0, 0])
            a[0] += lat
            a[1] += lng
            a[2] += 1
    out = {"src": "국가데이터처 SGIS 행정동 경계(vuski/admdongkor ver20251231, CC BY 4.0)의 행정동 대표점 평균",
           "sgg": {c: [round(v[0] / v[2], 5), round(v[1] / v[2], 5)] for c, v in sorted(acc.items()) if c in codes["sgg"]},
           "sido": {c: [round(v[0] / v[2], 5), round(v[1] / v[2], 5)] for c, v in sorted(sido.items()) if c in codes["sido"]}}
    miss = sorted(c for c in leaves if c not in out["sgg"])
    out["missing"] = miss
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("시군구 %d곳(빠짐 %d: %s), 시도 %d곳" % (len(out["sgg"]), len(miss), " ".join(miss), len(out["sido"])))


if __name__ == "__main__":
    main()
