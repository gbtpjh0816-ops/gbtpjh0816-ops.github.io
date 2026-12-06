"""전국 등록공장 시군구 집계 → data/market/fac_all.json

원자료: 한국산업단지공단 「전국등록공장현황」 등록공장현황자료(공공데이터포털 15105482) CSV(순번·회사명·단지명·생산품·공장주소)
  python3 scripts/build_fac_all.py <등록공장현황 CSV 또는 ZIP> [기준일 YYYY-MM-DD]

시도·시군구는 공장주소 앞부분에서 읽는다(일반구가 있는 시는 시 단위로 묶음, 예: 포항시 남구 → 포항시).
시군구 중심 좌표는 data/market/fac_all_geo.json(카카오 지도 주소 검색 결과)을 쓴다.
"""
import collections
import csv
import io
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SIDO = {"서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천", "광주광역시": "광주", "대전광역시": "대전",
        "울산광역시": "울산", "세종특별자치시": "세종", "경기도": "경기", "강원특별자치도": "강원", "강원도": "강원", "충청북도": "충북",
        "충청남도": "충남", "전북특별자치도": "전북", "전라북도": "전북", "전라남도": "전남", "경상북도": "경북", "경상남도": "경남",
        "제주특별자치도": "제주"}
FULL = {"서울": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "인천": "인천광역시", "광주": "광주광역시", "대전": "대전광역시",
        "울산": "울산광역시", "세종": "세종특별자치시", "경기": "경기도", "강원": "강원특별자치도", "충북": "충청북도", "충남": "충청남도",
        "전북": "전북특별자치도", "전남": "전라남도", "경북": "경상북도", "경남": "경상남도", "제주": "제주특별자치도"}
# 옛 행정구역 이름(통합·승격·개칭) → 지금 이름
OLD = {("경기", "여주군"): ("경기", "여주시"), ("경남", "마산시"): ("경남", "창원시"), ("경남", "진해시"): ("경남", "창원시"),
       ("인천", "남구"): ("인천", "미추홀구"), ("충북", "청원군"): ("충북", "청주시"), ("충남", "아신시"): ("충남", "아산시"),
       ("충남", "연기군"): ("세종", "세종시"), ("경북", "군위군"): ("대구", "군위군")}
CORP = re.compile(r"\(주\)|\( 주\)|\(주 \)|주식회사|㈜|\(유\)|유한회사|유한책임|\(합\)|합자회사|합명회사|\(사\)|사단법인|재단법인|협동조합|조합법인|영농조합|농업회사법인|공사$|법인")


def rows(path):
    p = Path(path)
    if p.suffix.lower() == ".zip":
        z = zipfile.ZipFile(p)
        name = [n for n in z.namelist() if n.lower().endswith(".csv") and "20" in n.rsplit("/", 1)[-1]][0]
        b = z.read(name)
    else:
        b = p.read_bytes()
    for enc in ("utf-8-sig", "cp949"):
        try:
            t = b.decode(enc); break
        except UnicodeDecodeError:
            continue
    R = list(csv.reader(io.StringIO(t)))
    h = R[0]
    ix = {k: h.index(k) for k in ("회사명", "단지명", "생산품", "공장주소")}
    for r in R[1:]:
        yield r[ix["회사명"]].strip(), r[ix["단지명"]].strip(), r[ix["생산품"]].strip(), r[ix["공장주소"]].strip()


def region(addr):
    t = addr.split()
    if len(t) < 2 or t[0] not in SIDO:
        return None
    sd = SIDO[t[0]]
    if sd == "세종":
        return sd, "세종시"
    g = t[1]
    m = re.match(r"^(.+?[시])(.+[구])$", g)  # '천안시서북구'처럼 붙은 경우
    if m:
        g = m.group(1)
    elif g.endswith("시") and len(t) > 2 and t[2].endswith("구") and sd not in ("서울", "부산", "대구", "인천", "광주", "대전", "울산"):
        pass  # 포항시 남구 → 포항시
    if not re.search(r"[시군구]$", g):
        return None
    return OLD.get((sd, g), (sd, g))


def main():
    src = sys.argv[1]
    base = sys.argv[2] if len(sys.argv) > 2 else "2025-12-31"
    agg = collections.defaultdict(lambda: {"n": 0, "corp": 0, "cx": 0, "dj": collections.Counter(), "pr": collections.Counter()})
    tot = 0; bad = 0; djs = collections.defaultdict(lambda: collections.Counter())
    for nm, dj, pr, ad in rows(src):
        tot += 1
        rg = region(ad)
        if not rg:
            bad += 1; continue
        a = agg[rg]; a["n"] += 1
        if CORP.search(nm):
            a["corp"] += 1
        if dj:
            a["cx"] += 1; a["dj"][dj] += 1; djs[dj][rg] += 1
        p = re.sub(r"\s+", "", pr.split(",")[0].split("/")[0])[:20]
        if p and p not in ("해당없음", "-", "없음"):
            a["pr"][p] += 1
    geo = {}
    gp = ROOT / "data/market/fac_all_geo.json"
    if gp.exists():
        geo = json.loads(gp.read_text(encoding="utf-8")).get("g", {})
    out = []
    for (sd, g), a in sorted(agg.items(), key=lambda x: -x[1]["n"]):
        c = geo.get(FULL[sd] + " " + g) or [None, None]
        out.append([FULL[sd], g, a["n"], a["corp"], a["cx"], c[0], c[1],
                    [[k, v] for k, v in a["dj"].most_common(6)], [[k, v] for k, v in a["pr"].most_common(6)]])
    meta = {"base": base, "n": tot, "placed": tot - bad, "noaddr": bad, "sgg": len(out),
            "src": "한국산업단지공단 「전국등록공장현황」 등록공장현황자료(공공데이터포털 15105482, " + base.replace("-", ".") + " 기준)",
            "method": "공장주소의 시도·시군구로 집계(일반구는 시 단위로 묶음). 법인: 회사명에 (주)·주식회사·유한회사·조합·법인 등 법인 표시가 있는 공장. 산업단지 입주: 단지명이 있는 공장. 생산품: 첫 품목 기준 같은 이름끼리 셈",
            "cols": ["시도", "시군구", "공장", "법인", "산업단지 입주", "위도", "경도", "주요 산업단지", "주요 생산품"]}
    need = sorted({FULL[sd] + " " + g for (sd, g) in agg} - set(geo))
    (ROOT / "data/market/fac_all.json").write_text(json.dumps({"meta": meta, "r": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (ROOT / "data/market/fac_all_todo.json").write_text(json.dumps({"n": len(need), "a": need}, ensure_ascii=False), encoding="utf-8")
    print("전체", tot, "주소로 지역 확인", tot - bad, "시군구", len(out), "좌표 필요", len(need))


if __name__ == "__main__":
    main()
