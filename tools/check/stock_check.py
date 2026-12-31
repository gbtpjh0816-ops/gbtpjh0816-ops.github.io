"""증시 화면 자료 독립 검증(수정주가 포함) — 사이트 빌드 코드(scripts/*.py)를 불러오지 않고 원자료에서 다시 계산해 맞춰 본다.

원자료: data/market/hist(종목별 일별 공표 종가), data/market/adj.json(기준가 조정일·비율), data/market/stocks.json(당일 공표 시세·상장주식수·업종·본사)
대조 대상
  1) data/market/day/YYYY/*.json   거래일별 전 종목 종가 = hist 의 같은 날 값(전 종목·전 거래일)
  2) data/market/day/adj.json       화면용 조정 목록 = adj.json 의 조정일·비율
  3) data/market/day/jumps.json     수정주가로 다시 센 ±30.5% 초과 변동일
  4) data/market/stocks.json        1주·1·3·6개월·1년·올해 수익률, 최근 1년 수정주가 최고·최저(전 종목)
  5) data/market/groups.json, grp/*.json  업종·시장·5극3특·시도·시군구 지수(주별 값·연도 수익률·마지막 값·종목 수·시가총액)
결과: tools/check/sim_out/stock_check.json, 화면에 요약
"""
import calendar
import json
import os
from datetime import date, timedelta
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
M = ROOT / "data" / "market"
OUT = Path(__file__).resolve().parent / "sim_out" / "stock_check.json"
LIM = 0.305
KW = {"sd": {"11", "23", "31"}, "dn": {"21", "26", "38"}, "dg": {"22", "37"}, "jb": {"25", "29", "33", "34"},
      "hn": {"24", "36"}, "gw": {"32"}, "jn": {"35"}, "jj": {"39"}}

bad = {}


def miss(kind, key, got, want):
    b = bad.setdefault(kind, [])
    if len(b) < 30:
        b.append([key, got, want])
    cnt[kind] = cnt.get(kind, 0) + 1


cnt = {}
ok = {}


def good(kind, n=1):
    ok[kind] = ok.get(kind, 0) + n


# ── 원자료 ──
closes = {}   # code -> {date: close}
for yd in sorted((M / "hist").iterdir()):
    for f in sorted(yd.glob("*.json")):
        j = json.loads(f.read_text(encoding="utf-8"))
        for c, arr in j["s"].items():
            d = closes.setdefault(c, {})
            for t, v in zip(j["d"], arr):
                if v is not None:
                    d[t] = v
A = json.loads((M / "adj.json").read_text(encoding="utf-8")) if (M / "adj.json").exists() else {"e": {}}
def _tick(p):  # 한국거래소 호가 단위(2023년 개편)
    for lim, t in ((2000, 1), (5000, 5), (20000, 10), (50000, 50), (200000, 100), (500000, 500)):
        if p < lim:
            return t
    return 1000


# 기준가가 전 거래일 종가와 호가 한 단위 넘게 다를 때만 실제 조정(그 이하는 공표 값 반올림 차이)
EV = {}
for c, v in A.get("e", {}).items():
    ev = sorted((x[0], float(x[1])) for x in v if len(x) < 4 or abs(x[3] - x[2]) > _tick(x[2]))
    if ev:
        EV[c] = ev


def adjusted(c):
    """수정주가: 앞 날짜로 갈수록 그 뒤에 있었던 조정 비율을 곱한다(뒤에서부터 누적)."""
    d = closes.get(c, {})
    ts = sorted(d)
    ev = EV.get(c, [])
    out = {}
    for t in ts:
        m = 1.0
        for et, f in ev:
            if et > t:
                m *= f
        out[t] = d[t] * m
    return out


ADJ = {c: adjusted(c) for c in closes}

# 1) 날짜별 파일
codes = json.loads((M / "day" / "codes.json").read_text())
dates = json.loads((M / "day" / "dates.json").read_text())
alld = sorted({t for d in closes.values() for t, v in d.items() if v and v > 0})
if dates != alld:
    miss("day_dates", "dates.json", len(dates), len(alld))
for t in dates:
    arr = json.loads((M / "day" / t[:4] / (t + ".json")).read_text())
    for c, v in zip(codes, arr):
        w = closes.get(c, {}).get(t)
        w = w if w and w > 0 else None
        if v != w:
            miss("day_values", c + " " + t, v, w)
        else:
            good("day_values")

# 2) 화면용 조정 목록
dadj = json.loads((M / "day" / "adj.json").read_text()) if (M / "day" / "adj.json").exists() else None
if dadj is None:
    miss("day_adj", "day/adj.json", "없음", "있어야 함")
else:
    for c in set(dadj) | set(EV):
        a = [(x[0], round(float(x[1]), 8)) for x in dadj.get(c, [])]
        b = [(x[0], round(x[1], 8)) for x in EV.get(c, [])]
        if a != b:
            miss("day_adj", c, a[:3], b[:3])
        else:
            good("day_adj")

# 3) 급변일
jumps = json.loads((M / "day" / "jumps.json").read_text())
for c, d in ADJ.items():
    ts = [t for t in sorted(d) if closes[c][t] > 0]
    want = [b for a, b in zip(ts, ts[1:]) if abs(d[b] / d[a] - 1) > LIM]
    if want != jumps.get(c, []):
        miss("jumps", c, jumps.get(c, [])[:3], want[:3])
    else:
        good("jumps")

# 4) stocks.json 수익률·1년 최고최저
S = json.loads((M / "stocks.json").read_text(encoding="utf-8"))
ci = {k: i for i, k in enumerate(S["cols"])}
day = S["meta"]["date"]
Y, Mo, Dd = int(day[:4]), int(day[4:6]), int(day[6:])


def months_back(n):
    y, m = Y, Mo - n
    while m < 1:
        m += 12
        y -= 1
    return date(y, m, min(Dd, calendar.monthrange(y, m)[1])).strftime("%Y%m%d")


marks = {"1주 수익률(%)": (date(Y, Mo, Dd) - timedelta(days=7)).strftime("%Y%m%d"), "1개월 수익률(%)": months_back(1),
         "3개월 수익률(%)": months_back(3), "6개월 수익률(%)": months_back(6), "1년 수익률(%)": months_back(12),
         "올해 수익률(%, 지난해 마지막 거래일 종가 대비)": "%d1231" % (Y - 1)}
y_from = str(Y - 1)  # build_stocks 는 지난해·올해 두 해 자료로 계산
for r in S["rows"]:
    c = r[ci["종목코드"]]
    cl = r[ci["종가(원)"]]
    d = {t: v for t, v in ADJ.get(c, {}).items() if t[:4] >= y_from}
    ts = sorted(d)
    first = ts[0] if ts else None
    for col, mk in marks.items():
        base = [d[t] for t in ts if t <= mk]
        want = round((cl / base[-1] - 1) * 100, 2) if base and cl and first and first <= mk else None
        got = r[ci[col]]
        if (got is None) != (want is None) or (got is not None and abs(got - want) > 0.0051):
            miss("stocks_ret", c + " " + col, got, want)
        else:
            good("stocks_ret")
    win = [d[t] for t in ts if marks["1년 수익률(%)"] < t <= day]
    for col, fn in (("최근 1년 종가 최고(원)", max), ("최근 1년 종가 최저(원)", min)):
        want = fn(win) if win else None
        got = r[ci[col]]
        if want is not None:
            want = int(round(want)) if want >= 100 else round(want, 2)
        if (got is None) != (want is None) or (got is not None and abs(got - want) > (0.6 if want >= 100 else 0.006)):
            miss("stocks_hilo", c + " " + col, got, want)
        else:
            good("stocks_hilo")

# 5) 지수
info = {}
for r in S["rows"]:
    info[r[ci["종목코드"]]] = {"m": str(r[ci["시장(0 유가증권·1 코스닥)"]]), "sh": r[ci["상장주식수(주)"]] or 0,
                             "ind2": str(r[ci["업종 코드(한국표준산업분류)"]] or "")[:2], "sido": str(r[ci["본사 시도 코드"]] or ""),
                             "sgg": str(r[ci["본사 시군구"]] or ""), "cap": r[ci["시가총액(억 원)"]] or 0}
D = sorted({t for c in info for t, v in closes.get(c, {}).items() if v and v > 0})
pos = {t: i for i, t in enumerate(D)}
nD = len(D)
NUM, DEN = {}, {}
for c, x in info.items():
    if not x["sh"] or c not in ADJ:
        continue
    p = np.full(nD, np.nan)
    for t, v in ADJ[c].items():
        if closes[c][t] > 0:
            p[pos[t]] = v
    v0, v1 = p[:-1], p[1:]
    okm = ~np.isnan(v0) & ~np.isnan(v1)
    rr = np.where(okm, v1 / np.where(okm, v0, 1), 1)
    okm &= np.abs(rr - 1) <= LIM
    NUM[c] = np.concatenate([[0], np.where(okm, x["sh"] * v1, 0)])
    DEN[c] = np.concatenate([[0], np.where(okm, x["sh"] * v0, 0)])


def index(cs):
    a = np.zeros(nD)
    b = np.zeros(nD)
    for c in cs:
        if c in NUM:
            a += NUM[c]
            b += DEN[c]
    step = np.where(b > 0, a / np.where(b > 0, b, 1), 1.0)
    step[0] = 1.0
    return 100 * np.cumprod(step)


weeks = []
for i, t in enumerate(D):
    k = date(int(t[:4]), int(t[4:6]), int(t[6:])).isocalendar()[:2]
    if weeks and weeks[-1][0] == k:
        weeks[-1] = (k, i)
    else:
        weeks.append((k, i))
WI = [i for _, i in weeks]
years = sorted({t[:4] for t in D})
YL = {y: max(i for i, t in enumerate(D) if t[:4] == y) for y in years}
YB = {y: max([i for i, t in enumerate(D) if t[:4] < y] or [0]) for y in years}


def cmp_group(key, g, cs, nd):
    idx = index(cs)
    if g["n"] != len(cs):
        miss("idx_n", key, g["n"], len(cs))
    capw = round(sum(info[c]["cap"] for c in cs))
    if g["cap"] != capw:
        miss("idx_cap", key, g["cap"], capw)
    w = [round(float(idx[i]), nd) for i in WI]
    dif = [k for k, (a, b) in enumerate(zip(g["w"], w)) if abs(a - b) > 1.5 * 10 ** -nd]
    if len(g["w"]) != len(w) or dif:
        miss("idx_week", key, (g["w"][dif[0]] if dif else len(g["w"])), (w[dif[0]] if dif else len(w)))
    else:
        good("idx_week", len(w))
    for y in years:
        want = round(float(idx[YL[y]] / idx[YB[y]] - 1) * 100, 3)
        if abs(g["yr"][y] - want) > 0.0015:
            miss("idx_year", key + " " + y, g["yr"][y], want)
        else:
            good("idx_year")
    if abs(g["last"] - round(float(idx[-1]), 4)) > 0.00015:
        miss("idx_last", key, g["last"], round(float(idx[-1]), 4))


G = json.loads((M / "groups.json").read_text(encoding="utf-8"))
if G["meta"]["weeks"] != [D[i] for i in WI]:
    miss("idx_weeks", "groups.json weeks", len(G["meta"]["weeks"]), len(WI))


def members(gid, pool):
    if gid == "mkt-all":
        return pool
    if gid in ("mkt-0", "mkt-1"):
        return [c for c in pool if info[c]["m"] == gid[-1]]
    if gid.startswith("ind-"):
        _, m, k = gid.split("-")
        return [c for c in pool if info[c]["ind2"] == k and (m == "all" or info[c]["m"] == m)]
    if gid.startswith("sido-"):
        return [c for c in pool if info[c]["sido"] == gid[5:]]
    if gid.startswith("kw-"):
        return [c for c in pool if info[c]["sido"] in KW[gid[3:]]]
    if gid.startswith("sgg-"):
        sd, nm = gid[4:].split("|", 1)
        return [c for c in pool if info[c]["sido"] == sd and info[c]["sgg"] == nm]
    raise ValueError(gid)


allc = list(info)
for gid, g in G["g"].items():
    cmp_group("groups.json " + gid, g, members(gid, allc), 3)
for f in sorted((M / "grp").glob("*.json")):
    if f.name == "index.json":
        continue
    o = json.loads(f.read_text(encoding="utf-8"))
    kind, rest = o["id"].split(".", 1)
    if kind == "kw":
        pool = [c for c in allc if info[c]["sido"] in KW[rest]]
    elif kind == "sido":
        pool = [c for c in allc if info[c]["sido"] == rest]
    else:
        sd, nm = rest.split(".", 1)
        pool = [c for c in allc if info[c]["sido"] == sd and info[c]["sgg"] == nm]
    for gid, g in o["g"].items():
        cmp_group(f.name + " " + gid, g, members(gid, pool), 2)

res = {"checked": {k: ok.get(k, 0) for k in sorted(set(ok) | set(cnt))}, "wrong": cnt, "examples": bad,
       "adj_codes": len(EV), "adj_events": sum(len(v) for v in EV.values())}
OUT.parent.mkdir(exist_ok=True)
OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps({"맞음": res["checked"], "다름": cnt, "조정 종목": res["adj_codes"], "조정 건수": res["adj_events"]}, ensure_ascii=False))
for k, v in bad.items():
    print(k, v[:5])
