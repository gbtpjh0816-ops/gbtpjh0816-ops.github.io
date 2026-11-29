"""아파트 매매가격지수(한국부동산원 전국주택가격동향조사, 월간) → data/rtms/hpi.json (지도 화면의 '실거래 기준 참고가'용)

입력(scripts/fetch_place.py job_hpi, 국가통계포털)
  data/raw/place/kosis_hpi_DT_30404_C012.csv.gz  유형별 매매가격지수(2021년 6월~, 2026.6=100, 지금 지역 구분 248곳)
  data/raw/place/kosis_hpi_DT_40803_N0001.csv.gz 유형별 매매가격지수(2003년 11월~2025년 3월, 2021.6=100, 예전 계열)
두 표는 기준 시점만 다른 같은 계열이다(겹치는 46개월의 비율이 지역마다 일정, 차이 10억분의 1 수준). 그래서 예전 계열을
지역마다 '겹치는 달의 비율'로 지금 기준(2026.6=100)에 맞춰 2021년 5월 이전을 잇는다. 비율이 일정하지 않은 지역은 잇지 않는다.
지역 코드는 국가통계포털 코드 그대로 두고, 시군구로 맞는 곳에는 법정동 시군구 코드(sgg5, data/rtms/sgg_codes.json)를 붙인다.
표준 라이브러리만 쓴다.
"""
import csv
import gzip
import json
import re
import statistics
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "place"
OUT = ROOT / "data" / "rtms" / "hpi.json"
NEW, OLD = "DT_30404_C012", "DT_40803_N0001"
TYPE = "01"  # 아파트
SIDO = {"서울": "11", "부산": "26", "대구": "27", "인천": "28", "대전": "30", "울산": "31", "세종": "36", "경기": "41", "강원": "51", "충북": "43", "충남": "44",
        "전북": "52", "전남광주": "12", "경북": "47", "경남": "48", "제주": "50"}


def load(t):
    d = {}
    with gzip.open(RAW / ("kosis_hpi_%s.csv.gz" % t), "rt", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["C1"] != TYPE or r["DT"] in ("", "-"):
                continue
            d.setdefault(r["C2"], {})[r["PRD_DE"]] = float(r["DT"])
    meta = json.loads((RAW / ("kosis_hpi_%s_meta.json" % t)).read_text(encoding="utf-8"))
    return d, meta


def norm(s):
    return re.sub(r"[시군구\s]", "", s or "")


def main():
    new, mn = load(NEW)
    old, mo = load(OLD)
    unit = ""
    with gzip.open(RAW / ("kosis_hpi_%s.csv.gz" % NEW), "rt", encoding="utf-8") as f:
        unit = next(csv.DictReader(f))["UNIT_NM"]
    reg = [x for x in mn["items"] if x[0] == "region"]
    nm = {x[2]: x[3] for x in reg}
    par = {x[2]: x[4] for x in reg}
    kids = {}
    for x in reg:
        kids.setdefault(x[4], []).append(x[2])
    codes = json.loads((ROOT / "data" / "rtms" / "sgg_codes.json").read_text(encoding="utf-8"))
    byname = {}
    for c, s in codes["sgg"].items():
        byname.setdefault((s["sido"], norm(s["name"])), c)

    def chain(c):
        p = []
        while c in nm:
            p.append(c)
            c = par.get(c)
        return list(reversed(p))
    months = sorted({m for v in new.values() for m in v} | {m for v in old.values() for m in v})
    out = []
    for x in reg:
        c = x[2]
        if c not in new:
            continue
        ch = chain(c)
        path = ">".join(nm[k] for k in ch)
        sd = next((SIDO[nm[k]] for k in ch if nm[k] in SIDO and par.get(k) in (None, "")), None)
        if sd is None and ch and nm[ch[0]] == "전남광주":
            sd = "12"
        sgg5 = None
        if sd and len(ch) >= 2:
            # 시 아래 구: 부모(시) 이름 + 구 이름, 아니면 이름만
            cand = [nm[c]]
            if par.get(c) in nm and par[c] != ch[0] and not re.search(r"권$|권역$", nm[par[c]]):
                cand.insert(0, nm[par[c]] + nm[c])
            for nmx in cand:
                hit = byname.get((sd, norm(nmx)))
                if hit:
                    sgg5 = hit
                    break
        if sd == "36" and sgg5 is None:  # 세종특별자치시: 시도이자 시군구 하나
            sgg5 = "36110" if "36110" in codes["sgg"] else None
        v = new[c]
        link, f = None, None
        o = old.get(c)
        if o:
            com = [m for m in v if m in o and o[m]]
            rat = [v[m] / o[m] for m in com]
            if len(rat) >= 12 and (max(rat) - min(rat)) / statistics.mean(rat) < 1e-6:
                f = statistics.mean(rat)
                link = {"factor": round(f, 10), "overlap": [com[0], com[-1]], "months": len(com)}
        vals = []
        for m in months:
            if m in v:
                vals.append(v[m])
            elif f and o and m in o:
                vals.append(round(o[m] * f, 6))
            else:
                vals.append(None)
        first = next((months[i] for i, y in enumerate(vals) if y is not None), None)
        # 지도가 찾는 코드: 시군구는 법정동 시군구 코드(구가 있는 시는 시 코드), 시도는 두 자리, 전국은 00, 권역 묶음은 국가통계포털 코드
        is_sido = len(ch) == 1 and nm[c] in SIDO
        lv = 0 if nm[c] == "전국" else 1 if is_sido else (3 if sgg5 and sgg5 in codes["sgg"] and codes["sgg"][sgg5].get("leaf") else 2) if sgg5 else -1
        code = "00" if nm[c] == "전국" else SIDO[nm[c]] if is_sido else sgg5 if sgg5 else c
        out.append({"code": code, "kosis": c, "name": nm[c], "sggName": (codes["sgg"][sgg5]["name"] if sgg5 else None), "path": path, "level": lv,
                    "leaf": 0 if kids.get(c) else 1, "sido": sd, "sgg5": sgg5, "first": first, "link": link, "values": vals})
    # 앞뒤로 모든 지역이 빈 달은 잘라낸다
    a = min(i for i in range(len(months)) if any(r["values"][i] is not None for r in out))
    b = max(i for i in range(len(months)) if any(r["values"][i] is not None for r in out))
    for r in out:  # 지역마다 값이 있는 달만(지도 화면이 지역마다 months·values 를 읽음)
        vv = r["values"][a:b + 1]
        ms = months[a:b + 1]
        i0 = next((i for i, y in enumerate(vv) if y is not None), len(vv))
        i1 = max((i for i, y in enumerate(vv) if y is not None), default=-1)
        r["months"], r["values"] = ms[i0:i1 + 1], vv[i0:i1 + 1]
    res = {"built": datetime.now(timezone(timedelta(hours=9))).isoformat(timespec="seconds"), "type": "아파트", "base": unit.replace("＝", "=").replace(" ", ""),
           "months": months[a:b + 1], "regions": out,
           "source": "한국부동산원 「전국주택가격동향조사」 유형별 매매가격지수(아파트, 월간) — 국가통계포털 %s(2021년 6월~), 그 앞은 %s(2003년 11월~2025년 3월)를 겹치는 달의 비율로 같은 기준에 맞춰 이음" % (NEW, OLD),
           "fields": {"code": "지역 코드: 전국 00, 시도 법정동 두 자리, 시군구 법정동 다섯 자리(구가 있는 시는 시 코드), 권역 묶음은 국가통계포털 코드",
                      "kosis": "국가통계포털 지역 코드", "name": "지역 이름(공표 그대로)", "sggName": "법정동 시군구 이름(맞는 곳만)", "path": "상위 지역 > … > 지역",
                      "level": "0 전국, 1 시도, 2 시(구가 있는 시), 3 시군구, -1 권역 묶음", "leaf": "더 나뉘지 않는 지역(1)", "sido": "법정동 시도 코드",
                      "sgg5": "법정동 시군구 코드(이름이 맞는 곳만)", "first": "값이 있는 첫 달", "link": "예전 계열을 이은 비율(겹치는 기간·달 수), 잇지 않았으면 null",
                      "months": "이 지역 값이 있는 달(yyyymm)", "values": "months 와 같은 순서의 지수(기준 시점 = 100)"}}
    s = json.dumps(res, ensure_ascii=False, separators=(",", ":"))
    try:
        prev = json.loads(OUT.read_text(encoding="utf-8"))
        if {k: v for k, v in prev.items() if k != "built"} == {k: v for k, v in res.items() if k != "built"}:
            print("변경 없음")
            return
    except (OSError, ValueError):
        pass
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(s, encoding="utf-8")
    print("지역 %d곳(시군구 코드 %d곳, 예전 계열 이음 %d곳), %s~%s, %d바이트" % (len(out), sum(1 for r in out if r["sgg5"]), sum(1 for r in out if r["link"]),
                                                                    res["months"][0], res["months"][-1], len(s)))


if __name__ == "__main__":
    main()
