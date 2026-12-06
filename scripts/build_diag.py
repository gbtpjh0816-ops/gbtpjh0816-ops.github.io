"""종목 정밀 진단 자료(관리자 전용): data/market/diag.json

전 종목의 재무·가치·주가 흐름·위험 지표를 계산하고, 각 지표가 전체 시장과 같은 업종 안에서 몇 번째 위치(백분위, 0~100)인지 붙인다.
화면(diagnosis.html)은 이 파일 하나로 종목 진단서를 그린다. 판정·추천 문구는 만들지 않고 위치(백분위)만 보여 준다.

입력
  data/market/stocks.json   최신 거래일 종가·시가총액·업종·본사(금융위원회 주식시세정보)
  data/market/hist/         2020년~ 일별 종가 → scripts/adjlib.py 로 수정주가
  data/market/fin.json      2015~ 요약재무제표·배당(금융위원회 기업 재무정보·주식배당정보)
  data/market/daily_long.json 코스피·코스닥 지수(한국은행 ECOS) — 시장 민감도(베타)
지표 정의는 화면의 '지표 정의' 표와 같다(아래 METRICS).
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
M = ROOT / "data" / "market"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import adjlib  # noqa: E402

I_SALE, I_OP, I_PRE, I_NI, I_AST, I_DBT, I_EQ = 0, 1, 2, 3, 4, 5, 6
N1Y = 250  # 1년 거래일

# (키, 이름, 묶음, 클수록 좋은가) — 백분위는 '좋은 쪽이 100'이 되게 뒤집어 계산
METRICS = [
    ("roe", "자기자본이익률 ROE(%)", "수익성", True),
    ("opm", "영업이익률(%)", "수익성", True),
    ("roe3", "ROE 3년 평균(%)", "수익성", True),
    ("sale3", "매출 3년 연평균 증가율(%)", "성장성", True),
    ("op3", "영업이익 3년 연평균 증가율(%)", "성장성", True),
    ("saleG", "매출 증가율(최근 연도, %)", "성장성", True),
    ("debt", "부채비율(%)", "재무 안정성", False),
    ("eqr", "자기자본비율(%)", "재무 안정성", True),
    ("loss5", "최근 5년 순손실 연도 수", "재무 안정성", False),
    ("opv", "영업이익률 5년 표준편차(%p)", "재무 안정성", False),
    ("ey", "이익수익률 1/PER(%)", "가치", True),
    ("by", "순자산수익률 1/PBR(%)", "가치", True),
    ("sy", "매출수익률 1/PSR(%)", "가치", True),
    ("dy", "배당수익률(%)", "가치", True),
    ("r3m", "3개월 수익률(%)", "주가 흐름", True),
    ("r6m", "6개월 수익률(%)", "주가 흐름", True),
    ("r1y", "1년 수익률(%)", "주가 흐름", True),
    ("ma120", "120일 평균 대비(%)", "주가 흐름", True),
    ("vol", "1년 변동성(연율, %)", "주가 위험", False),
    ("mdd", "1년 최대 낙폭(%)", "주가 위험", True),  # 음수라 클수록(0에 가까울수록) 좋음
    ("beta", "시장 민감도 베타(1년)", "주가 위험", None),  # 위치만, 점수에는 넣지 않음
]
AXES = ["수익성", "성장성", "재무 안정성", "가치", "주가 흐름", "주가 위험"]
# 금융업(64~66)은 매출·영업이익·부채비율의 뜻이 달라 이 지표들은 빼고 비교한다
NOT_FIN = {"opm", "sale3", "op3", "saleG", "debt", "eqr", "opv", "sy"}


def r(v, n=2):
    return None if v is None or (isinstance(v, float) and not math.isfinite(v)) else round(v, n)


def cagr(a, b, n):
    return (math.pow(b / a, 1 / n) - 1) * 100 if a and b and a > 0 and b > 0 else None


def mean(a):
    a = [x for x in a if x is not None]
    return sum(a) / len(a) if a else None


def std(a):
    a = [x for x in a if x is not None]
    if len(a) < 2:
        return None
    m = sum(a) / len(a)
    return math.sqrt(sum((x - m) ** 2 for x in a) / (len(a) - 1))


def fin_metrics(y, finance):
    ys = sorted(int(k) for k in y)
    if not ys:
        return {}, None
    L = ys[-1]
    g = lambda yy, i: (y.get(str(yy)) or [None] * 9)[i]  # noqa: E731
    out = {"fy": L}
    sale, op, ni, ast, dbt, eq = g(L, I_SALE), g(L, I_OP), g(L, I_NI), g(L, I_AST), g(L, I_DBT), g(L, I_EQ)

    def roe_of(yy):
        e, p, n = g(yy, I_EQ), g(yy - 1, I_EQ), g(yy, I_NI)
        avg = (e + p) / 2 if e is not None and p is not None else e
        return n / avg * 100 if avg and avg > 0 and n is not None else None
    out["roe"] = roe_of(L)
    out["roe3"] = mean([roe_of(L - k) for k in range(3)]) if all(str(L - k) in y for k in range(3)) else None
    if not finance:
        out["opm"] = op / sale * 100 if sale and sale > 0 and op is not None else None
        out["sale3"] = cagr(g(L - 3, I_SALE), sale, 3) if str(L - 3) in y else None
        out["op3"] = cagr(g(L - 3, I_OP), op, 3) if str(L - 3) in y else None
        ps = g(L - 1, I_SALE)
        out["saleG"] = (sale / ps - 1) * 100 if ps and ps > 0 and sale is not None else None
        out["debt"] = dbt / eq * 100 if eq and eq > 0 and dbt is not None else None
        out["eqr"] = eq / ast * 100 if ast and ast > 0 and eq is not None else None
        opms = [g(L - k, I_OP) / g(L - k, I_SALE) * 100 for k in range(5) if str(L - k) in y and g(L - k, I_SALE) and g(L - k, I_SALE) > 0 and g(L - k, I_OP) is not None]
        out["opv"] = std(opms) if len(opms) == 5 else None
    yrs5 = [L - k for k in range(5) if str(L - k) in y]
    out["loss5"] = sum(1 for yy in yrs5 if (g(yy, I_NI) or 0) <= 0) if len(yrs5) == 5 else None
    return out, {"sale": sale, "op": op, "ni": ni, "eq": eq, "ast": ast, "dbt": dbt}


def ttm_dps(div, base):
    frm = str(int(base[:4]) - 1) + base[4:]
    return sum(d[1] for d in (div or []) if frm < d[0] <= base and "현금" in (d[2] or "") and d[1] > 0)


def months_ago(day, months):
    """시세표(stocks.json)와 같은 달력 기준: 같은 날짜의 k개월 전(그달에 없는 날은 말일)."""
    y, m, d = int(day[:4]), int(day[4:6]) - months, int(day[6:])
    y += (m - 1) // 12
    m = (m - 1) % 12 + 1
    last = [31, 29 if y % 4 == 0 and (y % 100 or y % 400 == 0) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
    return "%04d%02d%02d" % (y, m, min(d, last))


def price_metrics(ts, px, idx, day):
    """ts: 날짜(오름차순), px: 수정주가, idx: {날짜: 지수}, day: 기준일. 기간 수익률은 시세표와 같은 달력 기준(그날 이전 마지막 종가 대비)."""
    out = {}
    n = len(px)
    if n < 20 or ts[-1] != day:
        return out
    last = px[-1]

    def back(t):
        for i in range(n - 1, -1, -1):
            if ts[i] <= t:
                return px[i]
        return None

    def ret(months):
        b = back(months_ago(day, months))
        return (last / b - 1) * 100 if b and ts[0] <= months_ago(day, months) else None
    out["r1m"], out["r3m"], out["r6m"], out["r1y"] = ret(1), ret(3), ret(6), ret(12)
    y1 = months_ago(day, 12)
    w = [v for t, v in zip(ts, px) if y1 < t <= day]
    lr = [math.log(b / a) for a, b in zip(w[:-1], w[1:]) if a > 0 and b > 0]
    if len(lr) >= 120 and ts[0] <= y1:
        out["vol"] = std(lr) * math.sqrt(N1Y) * 100
    peak, mdd = 0, 0.0
    for v in w:
        peak = max(peak, v)
        mdd = min(mdd, (v / peak - 1) * 100)
    out["mdd"] = mdd
    peak, mdd_all = 0, 0.0
    for v in px:
        peak = max(peak, v)
        mdd_all = min(mdd_all, (v / peak - 1) * 100)
    out["mddAll"] = mdd_all
    hi, lo = max(w), min(w)
    out["pos52"] = (last - lo) / (hi - lo) * 100 if hi > lo else None
    for k in (20, 60, 120):
        if n >= k:
            out["ma%d" % k] = (last / (sum(px[-k:]) / k) - 1) * 100
    if n >= 15:  # RSI 14(윌더 방식)
        gains = [max(px[i] - px[i - 1], 0) for i in range(1, n)]
        loss = [max(px[i - 1] - px[i], 0) for i in range(1, n)]
        ag, al = sum(gains[:14]) / 14, sum(loss[:14]) / 14
        for gg, ll in zip(gains[14:], loss[14:]):
            ag, al = (ag * 13 + gg) / 14, (al * 13 + ll) / 14
        out["rsi"] = 100 if al == 0 else 100 - 100 / (1 + ag / al)
    # 베타: 같은 날 수익률끼리(1년)
    k0 = next(i for i, t in enumerate(ts) if t > y1)
    tw, pw = ts[max(k0 - 1, 0):], px[max(k0 - 1, 0):]
    a, b = [], []
    for i in range(1, len(tw)):
        t0, t1 = tw[i - 1], tw[i]
        if t0 in idx and t1 in idx and pw[i - 1] > 0 and idx[t0] > 0:
            a.append(pw[i] / pw[i - 1] - 1)
            b.append(idx[t1] / idx[t0] - 1)
    if len(a) >= 120:
        ma, mb = sum(a) / len(a), sum(b) / len(b)
        cov = sum((x - ma) * (y - mb) for x, y in zip(a, b)) / (len(a) - 1)
        var = sum((y - mb) ** 2 for y in b) / (len(b) - 1)
        out["beta"] = cov / var if var > 0 else None
        out["corr"] = cov / math.sqrt(var * (sum((x - ma) ** 2 for x in a) / (len(a) - 1))) if var > 0 and len(set(a)) > 1 else None
    return out


def pct_rank(vals):
    """{코드: 값} → {코드: 백분위 0~100}(같은 값은 평균 순위)"""
    items = sorted((v, c) for c, v in vals.items() if v is not None)
    n = len(items)
    out, i = {}, 0
    while i < n:
        j = i
        while j + 1 < n and items[j + 1][0] == items[i][0]:
            j += 1
        p = ((i + j) / 2) / (n - 1) * 100 if n > 1 else 50
        for k in range(i, j + 1):
            out[items[k][1]] = p
        i = j + 1
    return out


def main():
    st = json.loads((M / "stocks.json").read_text(encoding="utf-8"))
    C = {n: i for i, n in enumerate(st["cols"])}
    base = st["meta"]["date"]
    info = {}
    for row in st["rows"]:
        c = row[C["종목코드"]]
        info[c] = {"name": row[C["종목명"]], "m": str(row[C["시장(0 유가증권·1 코스닥)"]]), "close": row[C["종가(원)"]],
                   "cap": row[C["시가총액(억 원)"]] or 0, "ind": str(row[C["업종 코드(한국표준산업분류)"]] or ""),
                   "tv": row[C["거래대금(백만 원)"]], "sido": str(row[C["본사 시도 코드"]] or ""), "sgg": row[C["본사 시군구"]] or ""}
    fin = json.loads((M / "fin.json").read_text(encoding="utf-8"))
    c2n = fin.get("code2crno", {})
    capByCrno = {}
    for c, x in info.items():
        k = c2n.get(c)
        if k:
            capByCrno.setdefault(k, []).append(c)

    # 일별 종가 → 수정주가
    raw = {}
    for yd in sorted((M / "hist").iterdir()):
        for f in sorted(yd.glob("*.json")):
            j = json.loads(f.read_text(encoding="utf-8"))
            for code, arr in j["s"].items():
                if code in info:
                    d = raw.setdefault(code, {})
                    for t, v in zip(j["d"], arr):
                        if v is not None and v > 0:
                            d[t] = v
    ev = adjlib.load()
    dl = json.loads((M / "daily_long.json").read_text(encoding="utf-8"))["s"]
    IDX = {m: dict(zip(dl[k]["t"], dl[k]["v"])) for m, k in (("0", "kospi"), ("1", "kosdaq"))}

    rows = {}
    for c, x in info.items():
        finance = x["ind"][:2] in ("64", "65", "66")
        o = {"fin": finance}
        crno = c2n.get(c)
        f = (fin["firms"].get(crno) or {}).get("y") if crno else None
        if f:
            fm, last = fin_metrics(f, finance)
            o.update(fm)
            capAll = sum(info[k]["cap"] for k in capByCrno.get(crno, [c])) * 1e8
            o["capAll"] = capAll
            o["nCls"] = len(capByCrno.get(crno, [c]))
            if capAll > 0 and last:
                if last["ni"] is not None:
                    o["ey"] = last["ni"] / capAll * 100
                    o["per"] = capAll / last["ni"] if last["ni"] > 0 else None
                if last["eq"] is not None and last["eq"] > 0:
                    o["by"] = last["eq"] / capAll * 100
                    o["pbr"] = capAll / last["eq"]
                if not finance and last["sale"] and last["sale"] > 0:
                    o["sy"] = last["sale"] / capAll * 100
                    o["psr"] = capAll / last["sale"]
        dps = ttm_dps(fin.get("div", {}).get(c), base)
        o["dps"] = dps
        o["dy"] = dps / x["close"] * 100 if x["close"] else None
        d = raw.get(c)
        if d:
            d = adjlib.adjust_map(ev.get(c), d)
            ts = sorted(d)
            o.update(price_metrics(ts, [d[t] for t in ts], IDX.get(x["m"], {}), base))
            o["days"] = len(ts)
            o["from"] = ts[0]
        rows[c] = o

    # 백분위: 전체 시장, 같은 업종(중분류 두 자리, 5종목 이상일 때)
    keys = [k for k, *_ in METRICS]
    good = {k: g for k, _, _, g in METRICS}
    pm, pi = {}, {}
    for k in keys:
        vals = {c: o.get(k) for c, o in rows.items() if not (o["fin"] and k in NOT_FIN)}
        if good[k] is False:
            vals = {c: (-v if v is not None else None) for c, v in vals.items()}
        pm[k] = pct_rank(vals)
        by = {}
        for c in vals:
            by.setdefault(info[c]["ind"][:2], {})[c] = vals[c]
        pi[k] = {}
        for g_, vv in by.items():
            if sum(1 for v in vv.values() if v is not None) >= 5:
                pi[k].update(pct_rank(vv))
    axes_m, axes_i = {}, {}
    for c in rows:
        for nm in AXES:
            ks = [k for k, _, a, g in METRICS if a == nm and g is not None]
            vm = [pm[k][c] for k in ks if c in pm[k]]
            vi = [pi[k][c] for k in ks if c in pi[k]]
            # 묶음 점수는 그 묶음 지표의 절반 이상이 있을 때만
            axes_m.setdefault(c, []).append(r(sum(vm) / len(vm), 1) if len(vm) * 2 >= len(ks) else None)
            axes_i.setdefault(c, []).append(r(sum(vi) / len(vi), 1) if len(vi) * 2 >= len(ks) else None)

    # 업종 중앙값(비교용)
    med = {}
    for k in keys + ["per", "pbr", "psr"]:
        by = {}
        for c, o in rows.items():
            v = o.get(k)
            if v is not None and not (o["fin"] and k in NOT_FIN) and not (k in ("per", "pbr", "psr") and v <= 0):
                by.setdefault(info[c]["ind"][:2], []).append(v)
        for g_, a in by.items():
            if len(a) >= 5:
                a.sort()
                m_ = len(a) // 2
                med.setdefault(g_, {})[k] = r(a[m_] if len(a) % 2 else (a[m_ - 1] + a[m_]) / 2, 2)

    OUTK = ["fy", "roe", "roe3", "opm", "sale3", "op3", "saleG", "debt", "eqr", "loss5", "opv", "per", "pbr", "psr", "ey", "by", "sy", "dps", "dy",
            "r1m", "r3m", "r6m", "r1y", "ma20", "ma60", "ma120", "rsi", "pos52", "vol", "mdd", "mddAll", "beta", "corr", "days", "from", "nCls"]
    out = {"meta": {"date": base, "built": __import__("datetime").datetime.now().strftime("%Y-%m-%d %H:%M"), "n": len(rows),
                    "metrics": [[k, n, a, g] for k, n, a, g in METRICS], "axes": AXES, "keys": OUTK,
                    "src": "주가: 금융위원회 「주식시세정보」(원자료 한국거래소) 2020.1.2.~ 거래일 종가를 기준가 조정 비율로 수정주가화 · 재무: 금융위원회 「기업 재무정보」 요약재무제표 · 배당: 「주식배당정보」 · 지수: 한국은행 ECOS",
                    "note": "백분위는 0~100이며 그 지표가 '좋은 쪽'일수록 100(부채비율·변동성처럼 낮을수록 좋은 지표는 뒤집어 계산). 업종 백분위는 같은 업종(산업분류 중분류)이 5종목 이상일 때만. 금융업(64~66)은 매출·부채비율 계열 지표를 비교에서 뺌. 판정이 아니라 위치를 보여 주는 값임."},
           "med": med, "s": {}}
    for c, o in rows.items():
        out["s"][c] = {"v": [r(o.get(k), 2) if isinstance(o.get(k), float) else o.get(k) for k in OUTK],
                       "pm": [r(pm[k].get(c), 1) for k in keys], "pi": [r(pi[k].get(c), 1) for k in keys],
                       "am": axes_m[c], "ai": axes_i[c]}
    (M / "diag.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("종목 진단: %d종목 · 기준일 %s" % (len(rows), base))


if __name__ == "__main__":
    main()
