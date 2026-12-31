"""공장 지도 자료 독립 검증: 등록공장 원자료(zip 안 CSV)를 이 파일의 규칙으로 따로 읽어
data/market/fac_all.json(시군구 요약)·fac_all_p.json.gz(공장 한 줄씩)·fac_all/{시도}.json.gz(목록)와 맞춰 본다.

실행: python3 -I tools/check/fac_check.py <등록공장현황 zip>
대조: 전체·주소 없는 공장 수, 시군구별 공장·법인·산업단지 입주 수, 공장 한 줄 자료의 시군구·단지·법인 합계, 목록 파일 줄 수
"""
import csv
import gzip
import io
import json
import re
import sys
import zipfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
M = ROOT / "data" / "market"

# 시도 첫 글자 두 개로 짧은 이름(옛 이름 강원도·전라북도 포함)
SHORT = {"서울": "서울", "부산": "부산", "대구": "대구", "인천": "인천", "광주": "광주", "대전": "대전", "울산": "울산", "세종": "세종",
         "경기": "경기", "강원": "강원", "충청북": "충북", "충청남": "충남", "전라북": "전북", "전북특": "전북", "전라남": "전남",
         "경상북": "경북", "경상남": "경남", "제주": "제주"}
METRO = {"서울", "부산", "대구", "인천", "광주", "대전", "울산"}
REN = {("경기", "여주군"): ("경기", "여주시"), ("경남", "마산시"): ("경남", "창원시"), ("경남", "진해시"): ("경남", "창원시"),
       ("인천", "남구"): ("인천", "미추홀구"), ("충북", "청원군"): ("충북", "청주시"), ("충남", "아신시"): ("충남", "아산시"),
       ("충남", "연기군"): ("세종", "세종시"), ("경북", "군위군"): ("대구", "군위군")}
FULL = {"서울": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "인천": "인천광역시", "광주": "광주광역시", "대전": "대전광역시",
        "울산": "울산광역시", "세종": "세종특별자치시", "경기": "경기도", "강원": "강원특별자치도", "충북": "충청북도", "충남": "충청남도",
        "전북": "전북특별자치도", "전남": "전라남도", "경북": "경상북도", "경남": "경상남도", "제주": "제주특별자치도"}
VALID_SIDO = {"서울특별시", "부산광역시", "대구광역시", "인천광역시", "광주광역시", "대전광역시", "울산광역시", "세종특별자치시", "경기도", "강원특별자치도",
              "강원도", "충청북도", "충청남도", "전북특별자치도", "전라북도", "전라남도", "경상북도", "경상남도", "제주특별자치도"}
CORPW = ["(주)", "( 주)", "(주 )", "주식회사", "㈜", "(유)", "유한회사", "유한책임", "(합)", "합자회사", "합명회사", "(사)", "사단법인", "재단법인",
         "협동조합", "조합법인", "영농조합", "농업회사법인", "법인"]


def sgg_of(addr):
    t = addr.split()
    if len(t) < 2 or t[0] not in VALID_SIDO:
        return None
    sd = next(v for k, v in SHORT.items() if t[0].startswith(k))
    if sd == "세종":
        return "세종", "세종시"
    g = t[1]
    i = g.find("시")
    if 0 < i < len(g) - 1 and g.endswith("구"):  # 붙여 쓴 일반구(천안시서북구)
        g = g[:i + 1]
    if not (g.endswith("시") or g.endswith("군") or g.endswith("구")):
        return None
    return REN.get((sd, g), (sd, g))


def main():
    z = zipfile.ZipFile(sys.argv[1])
    name = [n for n in z.namelist() if n.endswith("20251231.csv") or re.search(r"_\d{8}\.csv$", n)][0]
    b = z.read(name)
    try:
        txt = b.decode("utf-8-sig")
    except UnicodeDecodeError:
        txt = b.decode("cp949")
    rd = list(csv.DictReader(io.StringIO(txt)))
    n = len(rd)
    tot, corp, cx = Counter(), Counter(), Counter()
    noaddr = 0
    for r in rd:
        k = sgg_of((r.get("공장주소") or "").strip())
        if not k:
            noaddr += 1
            continue
        tot[k] += 1
        nm = (r.get("회사명") or "").strip()
        if any(w in nm for w in CORPW) or nm.endswith("공사"):
            corp[k] += 1
        if (r.get("단지명") or "").strip():
            cx[k] += 1
    S = json.loads((M / "fac_all.json").read_text(encoding="utf-8"))
    meta = S["meta"]
    res = {"원자료 공장": n, "원자료 시군구": len(tot), "다름": [], "맞음": 0}

    def chk(key, got, want):
        if got != want:
            res["다름"].append([key, got, want])
        else:
            res["맞음"] += 1

    chk("전체 공장", meta["n"], n)
    chk("주소로 시군구를 모르는 공장", meta["noaddr"], noaddr)
    chk("지도에 놓은 공장", meta["placed"], sum(tot.values()))
    chk("시군구 수", meta["sgg"], len(tot))
    site = {}
    for r in S["r"]:
        sd = next(k for k, v in FULL.items() if v == r[0])
        site[(sd, r[1])] = r
    for k in set(site) | set(tot):
        r = site.get(k)
        chk("%s %s 공장" % k, r[2] if r else None, tot.get(k))
        chk("%s %s 법인" % k, r[3] if r else None, corp.get(k, 0) if k in tot else None)
        chk("%s %s 산업단지 입주" % k, r[4] if r else None, cx.get(k, 0) if k in tot else None)
    # 공장 한 줄 자료(필터 지도·산업단지별 표가 씀)
    P = json.loads(gzip.decompress((M / "fac_all_p.json.gz").read_bytes()))
    g = P["g"]
    pt, pc, pj = Counter(), Counter(), Counter()
    for row in P["r"]:
        sd, gg = g[row[0]]
        k = (next(a for a, v in FULL.items() if v == sd), gg)
        pt[k] += 1
        pc[k] += 1 if row[2] else 0
        pj[k] += 1 if row[1] >= 0 else 0
    chk("공장 한 줄 자료 줄 수", len(P["r"]), sum(tot.values()))
    for k in tot:
        chk("한 줄 자료 %s %s 공장" % k, pt.get(k, 0), tot[k])
        chk("한 줄 자료 %s %s 법인" % k, pc.get(k, 0), corp.get(k, 0))
        chk("한 줄 자료 %s %s 산업단지" % k, pj.get(k, 0), cx.get(k, 0))
    dsum = Counter()
    for row in P["r"]:
        if row[1] >= 0:
            dsum[row[1]] += 1
    for i, d in enumerate(P["d"]):
        chk("단지 %s 공장 수" % d[0], d[3], dsum.get(i, 0))
    # 시도별 목록 파일
    lst = Counter()
    for f in sorted((M / "fac_all").glob("*.json.gz")):
        o = json.loads(gzip.decompress(f.read_bytes()))
        rows = o["r"] if isinstance(o, dict) and "r" in o else o
        lst[f.name] = len(rows)
    chk("목록 파일 줄 수 합계", sum(lst.values()), n - noaddr)
    out = Path(__file__).resolve().parent / "sim_out" / "fac_check.json"
    out.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print("맞음", res["맞음"], "다름", len(res["다름"]))
    for x in res["다름"][:20]:
        print("  ", x)


if __name__ == "__main__":
    main()
