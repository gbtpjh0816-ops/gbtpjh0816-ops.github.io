"""심층 재무 지표(관리자 전용) — DART 상세 재무제표(scripts/fetch_dart_fin.py) + 최신 시가총액(stocks.json).

결과
  data/market/deepfin.json            종목별 최신 사업연도 지표·점수·전체 시장 백분위(순위표·선별용)
  data/market/deepfin/<코드 끝 두 자리>.json  종목별 10년 지표 시계열과 점수 세부(종목 화면용)
지표 정의는 METRICS 와 화면(deep-fin.html)의 '지표 정의'가 같다. 판정·추천 없이 값과 이론상 기준만 붙인다.

점수
  피오트로스키 F점수(Piotroski 2000) 9개 항목
  알트만 Z점수(Altman 1968: 제조업 Z, 그 밖의 업종 Z''(1995)) — 금융업 제외
  베니시 M점수(Beneish 1999, 8변수) — 금융업 제외
  그린블라트 마법공식(Greenblatt 2005): 이익수익률(EBIT/EV)·투하자본수익률(EBIT/(순운전자본+유형자산)) 순위 합
"""
import json
import math
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
M = ROOT / "data" / "market"
SRC = M / "dartfin"
OUTD = M / "deepfin"

# (키, 이름, 묶음, 단위, 클수록 좋은가)
METRICS = [
    ("rev", "매출액", "규모", "억 원", None), ("op", "영업이익", "규모", "억 원", None), ("nip", "지배주주 순이익", "규모", "억 원", None),
    ("ebitda", "EBITDA(영업이익+감가상각)", "규모", "억 원", None), ("fcf", "잉여현금흐름(FCF)", "현금흐름", "억 원", True),
    ("gpm", "매출총이익률", "수익성", "%", True), ("opm", "영업이익률", "수익성", "%", True), ("npm", "순이익률", "수익성", "%", True),
    ("ebitda_m", "EBITDA 마진", "수익성", "%", True), ("roe", "ROE(지배주주)", "수익성", "%", True), ("roa", "ROA", "수익성", "%", True),
    ("roic", "투하자본이익률(ROIC)", "수익성", "%", True), ("sga_r", "판관비율", "수익성", "%", False),
    ("cfo", "영업활동 현금흐름", "현금흐름", "억 원", True), ("fcf_m", "FCF 마진", "현금흐름", "%", True), ("cash_conv", "현금 전환율(영업현금÷순이익)", "현금흐름", "배", True),
    ("accrual", "발생액 비율((순이익-영업현금)÷평균자산)", "현금흐름", "%", False), ("capex_r", "설비투자 비율(CAPEX÷매출)", "현금흐름", "%", None),
    ("capex_dep", "설비투자÷감가상각", "현금흐름", "배", None), ("div_pay", "배당성향(현금흐름표 기준)", "현금흐름", "%", None),
    ("cur_r", "유동비율", "안정성", "%", True), ("quick", "당좌비율", "안정성", "%", True), ("cash_r", "현금비율", "안정성", "%", True),
    ("debt_ib", "차입금(이자 붙는 부채)", "안정성", "억 원", None), ("netdebt", "순차입금(차입금-현금성자산)", "안정성", "억 원", False),
    ("nd_ebitda", "순차입금÷EBITDA", "안정성", "배", False), ("int_cov", "이자보상배율(영업이익÷이자지급)", "안정성", "배", True),
    ("de", "차입금÷자본", "안정성", "%", False), ("re_ta", "이익잉여금÷총자산", "안정성", "%", True),
    ("at", "총자산회전율", "효율성", "회", True), ("dso", "매출채권 회수기간", "효율성", "일", False), ("dio", "재고 보유기간", "효율성", "일", False),
    ("dpo", "매입채무 지급기간", "효율성", "일", None), ("ccc", "현금전환주기(회수+재고-지급)", "효율성", "일", False),
    ("ev_ebitda", "EV÷EBITDA", "가치평가", "배", False), ("ev_s", "EV÷매출", "가치평가", "배", False), ("p_fcf", "시가총액÷FCF", "가치평가", "배", False),
    ("per_p", "PER(지배주주 순이익)", "가치평가", "배", False), ("pbr_p", "PBR(지배주주 자본)", "가치평가", "배", False),
    ("ey", "이익수익률(EBIT÷EV)", "가치평가", "%", True), ("fcf_y", "FCF 수익률(FCF÷시가총액)", "가치평가", "%", True),
]
VAL = {"ev_ebitda", "ev_s", "p_fcf", "per_p", "pbr_p", "ey", "fcf_y"}  # 최신 시가총액이 필요해 최신 연도만
FIN_SKIP = {"gpm", "opm", "npm", "ebitda", "ebitda_m", "sga_r", "cur_r", "quick", "cash_r", "netdebt", "nd_ebitda", "int_cov", "de", "at", "dso", "dio", "dpo", "ccc", "ev_ebitda", "ev_s", "roic", "ey", "capex_r", "fcf_m", "debt_ib"}


def g(d, k):
    v = d.get(k)
    return None if v is None else float(v)


def dv(a, b):
    return a / b if a is not None and b not in (None, 0) else None


def avg(a, b):
    return (a + b) / 2 if a is not None and b is not None else a


def r(v, n=2):
    return None if v is None or not math.isfinite(v) else round(v, n)


def year_metrics(c, p, cap, finance, latest):
    """c: 그해 계정, p: 전년 계정(없으면 {}), cap: 최신 시가총액(원, 최신 연도만)"""
    o = {}
    rev, cogs, gp, op, ni, nip = g(c, "rev"), g(c, "cogs"), g(c, "gp"), g(c, "op"), g(c, "ni"), g(c, "nip")
    if gp is None and rev is not None and cogs is not None:
        gp = rev - cogs
    dep = (g(c, "dep") or 0) + (g(c, "amort") or 0) if (c.get("dep") is not None or c.get("amort") is not None) else None
    ebitda = op + dep if op is not None and dep is not None else None
    capex = abs(g(c, "capex") or 0) + abs(g(c, "capexi") or 0) if (c.get("capex") is not None or c.get("capexi") is not None) else None
    cfo = g(c, "cfo")
    fcf = cfo - capex if cfo is not None and capex is not None else None
    cash = (g(c, "cash") or 0) + (g(c, "stfin") or 0) if c.get("cash") is not None else None
    debt = sum(g(c, k) or 0 for k in ("stb", "cltd", "ltb", "bond", "lease")) if any(c.get(k) is not None for k in ("stb", "cltd", "ltb", "bond", "lease")) else (0.0 if c.get("tl") is not None else None)
    netdebt = debt - cash if debt is not None and cash is not None else None
    ta, ta0 = g(c, "ta"), g(p, "ta")
    eqp, eqp0, te = g(c, "eqp") or g(c, "te"), g(p, "eqp") or g(p, "te"), g(c, "te")
    intp = abs(g(c, "intpaid")) if c.get("intpaid") not in (None, 0) else None
    pct = lambda v: None if v is None else v * 100  # noqa: E731
    eok = lambda v: None if v is None else v / 1e8  # noqa: E731
    o.update({"rev": eok(rev), "op": eok(op), "nip": eok(nip if nip is not None else ni), "ebitda": eok(ebitda), "fcf": eok(fcf), "cfo": eok(cfo),
              "debt_ib": eok(debt), "netdebt": eok(netdebt)})
    o["gpm"] = pct(dv(gp, rev))
    o["opm"] = pct(dv(op, rev))
    o["npm"] = pct(dv(ni, rev))
    o["ebitda_m"] = pct(dv(ebitda, rev))
    o["roe"] = pct(dv(nip if nip is not None else ni, avg(eqp, eqp0)))
    o["roa"] = pct(dv(ni, avg(ta, ta0)))
    pbt, tax = g(c, "pbt"), g(c, "tax")
    tr = dv(tax, pbt)
    tr = 0.22 if tr is None or not (0 <= tr <= 0.5) else tr
    ic = (te + netdebt) if te is not None and netdebt is not None else None
    o["roic"] = pct(dv(op * (1 - tr), ic)) if op is not None and ic and ic > 0 else None
    o["sga_r"] = pct(dv(g(c, "sga"), rev))
    o["fcf_m"] = pct(dv(fcf, rev))
    o["cash_conv"] = dv(cfo, ni) if ni and ni > 0 else None
    o["accrual"] = pct(dv(ni - cfo, avg(ta, ta0))) if ni is not None and cfo is not None else None
    o["capex_r"] = pct(dv(capex, rev))
    o["capex_dep"] = dv(capex, dep) if dep else None
    dp = g(c, "divpaid")
    o["div_pay"] = pct(dv(abs(dp), nip if nip is not None else ni)) if dp and (nip or ni) and (nip or ni) > 0 else None
    ca, cl, inv = g(c, "ca"), g(c, "cl"), g(c, "inv")
    o["cur_r"] = pct(dv(ca, cl))
    o["quick"] = pct(dv(ca - (inv or 0), cl)) if ca is not None else None
    o["cash_r"] = pct(dv(cash, cl))
    o["nd_ebitda"] = dv(netdebt, ebitda) if ebitda and ebitda > 0 else None
    o["int_cov"] = dv(op, intp) if intp else None
    o["de"] = pct(dv(debt, te)) if te and te > 0 else None
    o["re_ta"] = pct(dv(g(c, "re"), ta))
    o["at"] = dv(rev, avg(ta, ta0))
    o["dso"] = dv(avg(g(c, "recv"), g(p, "recv")), rev) * 365 if dv(avg(g(c, "recv"), g(p, "recv")), rev) is not None else None
    cg = cogs if cogs else (rev - gp if rev is not None and gp is not None else None)
    o["dio"] = dv(avg(inv, g(p, "inv")), cg) * 365 if dv(avg(inv, g(p, "inv")), cg) is not None else None
    o["dpo"] = dv(avg(g(c, "pay"), g(p, "pay")), cg) * 365 if dv(avg(g(c, "pay"), g(p, "pay")), cg) is not None else None
    o["ccc"] = o["dso"] + o["dio"] - o["dpo"] if None not in (o["dso"], o["dio"], o["dpo"]) else None
    if latest and cap:
        ev = cap + (netdebt or 0)
        o["ev_ebitda"] = dv(ev, ebitda) if ebitda and ebitda > 0 else None
        o["ev_s"] = dv(ev, rev)
        o["p_fcf"] = dv(cap, fcf) if fcf and fcf > 0 else None
        n2 = nip if nip is not None else ni
        o["per_p"] = dv(cap, n2) if n2 and n2 > 0 else None
        o["pbr_p"] = dv(cap, eqp) if eqp and eqp > 0 else None
        o["ey"] = pct(dv(op, ev)) if ev > 0 and op is not None else None
        o["fcf_y"] = pct(dv(fcf, cap))
        nwc = ((ca or 0) - (cash or 0)) - ((cl or 0) - (g(c, "stb") or 0) - (g(c, "cltd") or 0)) if ca is not None and cl is not None else None
        base = (nwc + (g(c, "ppe") or 0)) if nwc is not None else None
        o["_roc"] = pct(dv(op, base)) if base and base > 0 else None
        o["_ev"] = ev
    if finance:
        for k in FIN_SKIP:
            o.pop(k, None)
    return o


def piotroski(c, p, pp):
    """c 그해, p 전년, pp 전전년(평균 자산용). 항목: (이름, 충족 여부, 근거)"""
    if not c or not p:
        return None
    def roa(a, b):
        return dv(g(a, "ni"), g(b, "ta") or g(a, "ta"))
    items = []
    r1 = roa(c, p)
    items.append(("순이익이 흑자(ROA>0)", None if r1 is None else r1 > 0))
    cfo = g(c, "cfo")
    items.append(("영업현금흐름이 플러스", None if cfo is None else cfo > 0))
    r0 = roa(p, pp or p)
    items.append(("ROA가 전년보다 높아짐", None if r1 is None or r0 is None else r1 > r0))
    ni = g(c, "ni")
    items.append(("영업현금흐름이 순이익보다 큼(이익의 질)", None if cfo is None or ni is None else cfo > ni))
    def lev(a):
        t = g(a, "ta")
        return dv((g(a, "ltb") or 0) + (g(a, "bond") or 0), t) if t else None
    l1, l0 = lev(c), lev(p)
    items.append(("장기 차입 비중이 줄어듦", None if l1 is None or l0 is None else l1 <= l0))
    cr1, cr0 = dv(g(c, "ca"), g(c, "cl")), dv(g(p, "ca"), g(p, "cl"))
    items.append(("유동비율이 높아짐", None if cr1 is None or cr0 is None else cr1 > cr0))
    k1, k0 = g(c, "cap"), g(p, "cap")
    items.append(("새 주식을 찍지 않음(자본금 그대로)", None if k1 is None or k0 is None else k1 <= k0))
    def gm(a):
        rv, gp, cg = g(a, "rev"), g(a, "gp"), g(a, "cogs")
        if gp is None and rv is not None and cg is not None:
            gp = rv - cg
        return dv(gp, rv)
    g1, g0 = gm(c), gm(p)
    items.append(("매출총이익률이 높아짐", None if g1 is None or g0 is None else g1 > g0))
    a1, a0 = dv(g(c, "rev"), g(p, "ta")), dv(g(p, "rev"), g(pp or p, "ta"))
    items.append(("총자산회전율이 높아짐", None if a1 is None or a0 is None else a1 > a0))
    ok = [x for x in items if x[1] is not None]
    return {"score": sum(1 for x in ok if x[1]), "n": len(ok), "items": [[a, b] for a, b in items]}


def altman(c, cap, manuf):
    ta, tl = g(c, "ta"), g(c, "tl")
    if not ta or not tl or c.get("ca") is None or c.get("cl") is None or c.get("op") is None:
        return None
    x1 = (g(c, "ca") - g(c, "cl")) / ta
    x2 = (g(c, "re") or 0) / ta
    x3 = g(c, "op") / ta
    if manuf:
        if not cap or c.get("rev") is None:
            return None
        x4, x5 = cap / tl, g(c, "rev") / ta
        z = 1.2 * x1 + 1.4 * x2 + 3.3 * x3 + 0.6 * x4 + 1.0 * x5
        return {"kind": "Z(제조업)", "z": r(z), "zone": "안전" if z > 2.99 else "회색" if z >= 1.81 else "위험", "cut": [1.81, 2.99],
                "x": [r(x1, 3), r(x2, 3), r(x3, 3), r(x4, 3), r(x5, 3)]}
    te = g(c, "te")
    if te is None:
        return None
    x4 = te / tl
    z = 6.56 * x1 + 3.26 * x2 + 6.72 * x3 + 1.05 * x4
    return {"kind": "Z''(비제조업)", "z": r(z), "zone": "안전" if z > 2.6 else "회색" if z >= 1.1 else "위험", "cut": [1.1, 2.6], "x": [r(x1, 3), r(x2, 3), r(x3, 3), r(x4, 3)]}


def beneish(c, p):
    need = ["rev", "recv", "ca", "ppe", "ta", "ni", "cfo"]
    if not c or not p or any(c.get(k) is None for k in need) or any(p.get(k) is None for k in ["rev", "recv", "ca", "ppe", "ta"]):
        return None
    def gm(a):
        rv, gp, cg = g(a, "rev"), g(a, "gp"), g(a, "cogs")
        if gp is None and cg is not None:
            gp = rv - cg
        return dv(gp, rv)
    try:
        dsri = (g(c, "recv") / g(c, "rev")) / (g(p, "recv") / g(p, "rev"))
        g1, g0 = gm(c), gm(p)
        gmi = g0 / g1 if g1 and g0 else 1.0
        aqi = (1 - (g(c, "ca") + g(c, "ppe")) / g(c, "ta")) / (1 - (g(p, "ca") + g(p, "ppe")) / g(p, "ta"))
        sgi = g(c, "rev") / g(p, "rev")
        d1, d0 = g(c, "dep"), g(p, "dep")
        depi = ((d0 / (d0 + g(p, "ppe"))) / (d1 / (d1 + g(c, "ppe")))) if d1 and d0 else 1.0
        s1, s0 = dv(g(c, "sga"), g(c, "rev")), dv(g(p, "sga"), g(p, "rev"))
        sgai = s1 / s0 if s1 and s0 else 1.0
        tata = (g(c, "ni") - g(c, "cfo")) / g(c, "ta")
        lv1, lv0 = dv(g(c, "tl"), g(c, "ta")), dv(g(p, "tl"), g(p, "ta"))
        lvgi = lv1 / lv0 if lv1 and lv0 else 1.0
    except ZeroDivisionError:
        return None
    m = -4.84 + 0.92 * dsri + 0.528 * gmi + 0.404 * aqi + 0.892 * sgi + 0.115 * depi - 0.172 * sgai + 4.679 * tata - 0.327 * lvgi
    if not math.isfinite(m):
        return None
    return {"m": r(m), "flag": m > -1.78, "v": {"DSRI": r(dsri, 3), "GMI": r(gmi, 3), "AQI": r(aqi, 3), "SGI": r(sgi, 3), "DEPI": r(depi, 3), "SGAI": r(sgai, 3), "TATA": r(tata, 4), "LVGI": r(lvgi, 3)},
            "fill": [k for k, ok in (("DEPI", d1 and d0), ("SGAI", s1 and s0)) if not ok]}


def pct_rank(vals, good):
    items = sorted((v if good else -v, c) for c, v in vals.items() if v is not None and math.isfinite(v))
    n, out, i = len(items), {}, 0
    while i < n:
        j = i
        while j + 1 < n and items[j + 1][0] == items[i][0]:
            j += 1
        for k in range(i, j + 1):
            out[items[k][1]] = round(((i + j) / 2) / (n - 1) * 100, 1) if n > 1 else 50
        i = j + 1
    return out


def main():
    if not SRC.exists():
        print("DART 상세 재무 자료가 아직 없음")
        return
    st = json.loads((M / "stocks.json").read_text(encoding="utf-8"))
    C = {n: i for i, n in enumerate(st["cols"])}
    info = {row[C["종목코드"]]: {"name": row[C["종목명"]], "cap": (row[C["시가총액(억 원)"]] or 0) * 1e8, "ind": str(row[C["업종 코드(한국표준산업분류)"]] or ""), "m": str(row[C["시장(0 유가증권·1 코스닥)"]])} for row in st["rows"]}
    summ, series = {}, {}
    for f in sorted(SRC.glob("[0-9][0-9].json")):
        for cc, o in json.loads(f.read_text(encoding="utf-8")).items():
            codes = [c for c in o.get("codes", []) if c in info]
            if not codes:
                continue
            main_c = next((c for c in codes if c.endswith("0")), codes[0])  # 보통주(우선주는 같은 회사라 순위·백분위에서 한 번만 셈)
            capAll = sum(info[c]["cap"] for c in codes)
            ind = info[main_c]["ind"]
            finance = ind[:2] in ("64", "65", "66")
            manuf = "10" <= ind[:2] <= "33"
            Y = sorted(int(y) for y, v in o["y"].items() if v.get("ta") is not None)
            if not Y:
                continue
            L = Y[-1]
            yv = {y: year_metrics(o["y"][str(y)], o["y"].get(str(y - 1), {}), capAll if y == L else None, finance, y == L) for y in Y}
            fs = piotroski(o["y"][str(L)], o["y"].get(str(L - 1)), o["y"].get(str(L - 2))) if not finance else None
            z = altman(o["y"][str(L)], capAll, manuf) if not finance else None
            mb = beneish(o["y"][str(L)], o["y"].get(str(L - 1), {})) if not finance else None
            fsh = {str(y): piotroski(o["y"][str(y)], o["y"].get(str(y - 1)), o["y"].get(str(y - 2))) for y in Y} if not finance else {}
            zh = {str(y): (altman(o["y"][str(y)], None, False) if not manuf else None) for y in Y} if not finance else {}
            for c in codes:
                series[c] = {"name": info[c]["name"], "corp": cc, "fs": o.get("fs", {}), "years": Y, "fin": finance, "manuf": manuf,
                             "v": {k: [r(yv[y].get(k), 2) for y in Y] for k, *_ in METRICS},
                             "f": fs, "fh": {y: (v["score"] if v else None) for y, v in fsh.items()}, "z": z, "zh": {y: (v["z"] if v else None) for y, v in zh.items()}, "mb": mb}
                last = yv[L]
                summ[c] = {"name": info[c]["name"], "m": info[c]["m"], "ind": ind[:2], "fy": L, "fin": finance,
                           "v": {k: r(last.get(k), 2) for k, *_ in METRICS}, "f": fs["score"] if fs else None, "fn": fs["n"] if fs else None,
                           "z": z["z"] if z else None, "zk": z["kind"] if z else None, "zone": z["zone"] if z else None, "mb": mb["m"] if mb else None,
                           "_ey": last.get("ey"), "_roc": last.get("_roc"), "_main": main_c}
    # 마법공식: 금융업 제외, 이익수익률·투하자본수익률 순위 합(작을수록 위)
    pool = [c for c, s in summ.items() if s["_main"] == c and not s["fin"] and s["_ey"] is not None and s["_roc"] is not None and s["_ey"] > 0]
    r1 = {c: i for i, c in enumerate(sorted(pool, key=lambda c: -summ[c]["_ey"]))}
    r2 = {c: i for i, c in enumerate(sorted(pool, key=lambda c: -summ[c]["_roc"]))}
    order = sorted(pool, key=lambda c: (r1[c] + r2[c], r1[c]))
    for i, c in enumerate(order):
        summ[c]["mf"] = i + 1
        summ[c]["roc"] = r(summ[c]["_roc"], 1)
    for c, s in summ.items():  # 우선주는 보통주 순위를 그대로
        m = summ.get(s["_main"])
        if s["_main"] != c and m and m.get("mf"):
            s["mf"], s["roc"] = m["mf"], m["roc"]
    for s in summ.values():
        s.pop("_ey", None)
        s.pop("_roc", None)
    # 전체 시장 백분위(좋은 쪽 100, 방향 없는 지표는 계산 안 함)
    for k, _n, _gr, _u, good in METRICS:
        if good is None:
            continue
        pr = pct_rank({c: s["v"].get(k) for c, s in summ.items() if s["_main"] == c}, good)
        for c, s in summ.items():
            if s["_main"] in pr:
                s.setdefault("p", {})[k] = pr[s["_main"]]
    for s in summ.values():
        s.pop("_main", None)
    meta = {"built": datetime.now().strftime("%Y-%m-%d %H:%M"), "n": len(summ), "n_mf": len(order), "metrics": [list(x) for x in METRICS], "date": st["meta"]["date"],
            "src": "금융감독원 Open DART 「단일회사 전체 재무제표」(사업보고서, 연결 우선) · 시가총액: 금융위원회 「주식시세정보」(원자료 한국거래소)",
            "note": "가치평가 지표는 최신 시가총액과 최근 사업연도 재무로 계산해 시점이 다름. 금융업(산업분류 64~66)은 매출·유동성·차입 계열 지표와 Z·M 점수를 계산하지 않음."}
    (M / "deepfin.json").write_text(json.dumps({"meta": meta, "s": summ}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    OUTD.mkdir(parents=True, exist_ok=True)
    sh = {}
    for c, v in series.items():
        sh.setdefault(c[-2:], {})[c] = v
    for k, v in sh.items():
        (OUTD / (k + ".json")).write_text(json.dumps({"metrics": [x[0] for x in METRICS], "s": v}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("심층 재무: %d종목 · 마법공식 대상 %d" % (len(summ), len(order)))


if __name__ == "__main__":
    main()
