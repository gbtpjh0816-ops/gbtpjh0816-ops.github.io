"""업종·본사 지역별 주가지수 → data/market/groups.json

data/market/hist(종목별 일별 종가)와 stocks.json(상장주식수·시장·업종·본사 소재지)으로
업종(한국표준산업분류 중분류)·시장·본사 시도별 시가총액 가중 지수를 만든다.
  - 날마다 '전날과 오늘 모두 종가가 있는 구성 종목'의 (현재 상장주식수 × 종가) 합계 비율로 지수를 이어 붙인다(연쇄 방식).
  - 상장주식수는 현재 값을 과거에도 쓴다(기간 중 증자·감자 미반영).
  - 하루 변동이 가격제한폭(±30%)을 넘는 종목은 액면분할·병합 등 미조정으로 보고 그날 계산에서 뺀다.
  - 2020년 첫 거래일 = 100. 화면용으로 주 마지막 거래일 값만 저장하고, 연도별 수익률은 일별 지수로 계산한다.
검증: 같은 방식으로 만든 유가증권시장 전체 지수를 한국은행 ECOS 코스피와 견준 결과를 meta.check 에 남긴다.
표준 라이브러리만 쓴다.
"""
import json
import math
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
M = ROOT / "data" / "market"
NS = 50
JUMP = 0.305


def main():
    st = json.loads((M / "stocks.json").read_text(encoding="utf-8"))
    C = {c: i for i, c in enumerate(st["cols"])}
    info = {}
    for r in st["rows"]:
        info[r[C["종목코드"]]] = {
            "m": str(r[C["시장(0 유가증권·1 코스닥)"]]),
            "sh": r[C["상장주식수(주)"]] or 0,
            "ind2": str(r[C["업종 코드(한국표준산업분류)"]] or "")[:2],
            "sido": str(r[C["본사 시도 코드"]] or ""),
            "cap": r[C["시가총액(억 원)"]] or 0,
        }
    # 종목별 일별 종가
    px, dates = {}, set()
    for yd in sorted((M / "hist").iterdir()):
        for f in sorted(yd.glob("*.json")):
            j = json.loads(f.read_text(encoding="utf-8"))
            for code, arr in j["s"].items():
                if code not in info:
                    continue
                d = px.setdefault(code, {})
                for t, v in zip(j["d"], arr):
                    if v is not None and v > 0:
                        d[t] = v
                        dates.add(t)
    D = sorted(dates)
    # 묶음 정의
    groups = {}

    def add(gid, name, kind, mkt, key):
        groups[gid] = {"name": name, "kind": kind, "mkt": mkt, "codes": [c for c, x in info.items() if key(x)]}

    add("mkt-0", "유가증권시장 전체", "market", "0", lambda x: x["m"] == "0")
    add("mkt-1", "코스닥시장 전체", "market", "1", lambda x: x["m"] == "1")
    add("mkt-all", "전체 시장", "market", "all", lambda x: True)
    inds = sorted({x["ind2"] for x in info.values() if x["ind2"]})
    for k in inds:
        for m, nm in (("all", ""), ("0", "코스피 "), ("1", "코스닥 ")):
            add("ind-%s-%s" % (m, k), nm + st["ind"].get(k, k), "ind", m, lambda x, k=k, m=m: x["ind2"] == k and (m == "all" or x["m"] == m))
    for s in sorted({x["sido"] for x in info.values() if x["sido"]}):
        add("sido-" + s, s, "sido", "all", lambda x, s=s: x["sido"] == s)
    groups = {g: v for g, v in groups.items() if len(v["codes"]) >= 3}

    # 날마다 종목별 비율(점프 제외)과 시가총액
    def build(codes):
        idx = [100.0]
        n_used = []
        for i in range(1, len(D)):
            t0, t1 = D[i - 1], D[i]
            a = b = 0.0
            k = 0
            for c in codes:
                p = px.get(c)
                if not p:
                    continue
                v0, v1 = p.get(t0), p.get(t1)
                if v0 is None or v1 is None or abs(v1 / v0 - 1) > JUMP:
                    continue
                sh = info[c]["sh"]
                a += sh * v1
                b += sh * v0
                k += 1
            idx.append(idx[-1] * (a / b) if b > 0 else idx[-1])
            n_used.append(k)
        return idx

    # 주 마지막 거래일
    wk = []
    for i, t in enumerate(D):
        y, mo, dd = int(t[:4]), int(t[4:6]), int(t[6:])
        key = date(y, mo, dd).isocalendar()[:2]
        if wk and wk[-1][0] == key:
            wk[-1] = (key, i)
        else:
            wk.append((key, i))
    wi = [i for _, i in wk]
    years = sorted({t[:4] for t in D})
    out = {}
    for g, v in groups.items():
        idx = build(v["codes"])
        yr = {}
        for y in years:
            last = max(i for i, t in enumerate(D) if t[:4] == y)
            prev = [i for i, t in enumerate(D) if t[:4] < y]
            base = prev[-1] if prev else 0
            yr[y] = round((idx[last] / idx[base] - 1) * 100, 3)
        out[g] = {"name": v["name"], "kind": v["kind"], "mkt": v["mkt"], "n": len(v["codes"]),
                  "cap": round(sum(info[c]["cap"] for c in v["codes"])),
                  "w": [round(idx[i], 3) for i in wi], "yr": yr, "last": round(idx[-1], 4)}
        if g == "mkt-0":
            kospi_mine = idx

    # 검증: 코스피
    dl = json.loads((M / "daily_long.json").read_text(encoding="utf-8"))["s"]["kospi"]
    kp = {t: v for t, v in zip(dl["t"], dl["v"]) if v is not None}
    common = [i for i, t in enumerate(D) if t in kp]
    r1, r2 = [], []
    for a, b in zip(common, common[1:]):
        if b == a + 1:
            r1.append(kospi_mine[b] / kospi_mine[a] - 1)
            r2.append(kp[D[b]] / kp[D[a]] - 1)
    m1, m2 = sum(r1) / len(r1), sum(r2) / len(r2)
    cov = sum((x - m1) * (y - m2) for x, y in zip(r1, r2))
    corr = cov / math.sqrt(sum((x - m1) ** 2 for x in r1) * sum((y - m2) ** 2 for y in r2))
    te = math.sqrt(sum((x - y) ** 2 for x, y in zip(r1, r2)) / len(r1)) * math.sqrt(252) * 100
    i0, i1 = common[0], common[-1]
    cum_m = (kospi_mine[i1] / kospi_mine[i0] - 1) * 100
    cum_k = (kp[D[i1]] / kp[D[i0]] - 1) * 100
    check = {"from": D[i0], "to": D[i1], "days": len(r1), "corr": round(corr, 5), "te_annual_pct": round(te, 3),
             "cum_mine_pct": round(cum_m, 2), "cum_kospi_pct": round(cum_k, 2)}
    res = {"meta": {"date": D[-1], "from": D[0], "weeks": [D[i] for i in wi], "years": years, "check": check,
                    "method": "현재 상장주식수 × 종가의 연쇄 가중 지수(2020년 첫 거래일 = 100), 하루 ±30% 초과 변동 종목은 그날 제외",
                    "src": "금융위원회 「주식시세정보」(원자료 한국거래소), 업종·본사: 금융감독원 전자공시시스템 상장기업 개황"},
           "g": out}
    (M / "groups.json").write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("묶음", len(out), "주", len(wi), "검증", check)


if __name__ == "__main__":
    main()
