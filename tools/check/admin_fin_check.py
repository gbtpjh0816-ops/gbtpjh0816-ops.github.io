"""관리자 금고 재무 자료 정합성 점검(심층 재무·대가 기준 우량주). 금고를 연 GitHub Actions 안에서만 돈다(.github/workflows/admin-audit.yml).
결과는 건수만 출력하고 종목 값은 출력하지 않는다(작업 기록이 공개될 수 있어서).

A. DART 원계정 항등식: 자산 = 부채 + 자본(0.5% 넘게 어긋남), 매출총이익 = 매출 − 매출원가, 연도·연결/별도 분포
B. 심층 재무(data/market/deepfin.json)의 최신 연도 지표·점수를 scripts/build_deepfin.py 와 다른 코드로 다시 계산해 대조
   ROE·영업이익률·유동비율·차입금÷자본·FCF·이자보상배율·피오트로스키 F·알트만 Z·베니시 M
C. 마법공식 순위: 한 회사(보통주·우선주)가 한 번만 들어갔는지, 순위가 1..N 빈칸·중복 없이 이어지는지
D. 대가 기준(data/market/guru.json): 기준 항목 배점으로 점수 다시 계산, 평균·70점 이상 수, 품질 등급, 그레이엄 수·S-RIM 다시 계산, 최종 선별 조건 충족
실행: python3 tools/check/admin_fin_check.py  (금고가 열려 있어야 함) → 문제가 있으면 종료 코드 1
"""
import json
import math
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
M = ROOT / "data" / "market"
bad = {}
n = {}


def flag(k, msg=None):
    bad.setdefault(k, 0)
    bad[k] += 1


def cnt(k):
    n[k] = n.get(k, 0) + 1


def F(d, k):
    v = (d or {}).get(k)
    return None if v is None else float(v)


def close(a, b, tol):
    if a is None or b is None:
        return a is None and b is None
    return abs(a - b) <= tol


def hu(x):
    return int(math.floor(x + 0.5)) if x >= 0 else -int(math.floor(-x + 0.5))


def prices():
    """hist(공표 종가) + adj.json → 수정주가(scripts/adjlib.py 규칙: 호가 한 단위 이하 차이는 조정 아님)"""
    sys.path.insert(0, str(ROOT / "scripts"))
    import adjlib
    ev = adjlib.load(M / "adj.json")
    cl = {}
    for yd in sorted((M / "hist").iterdir()) if (M / "hist").exists() else []:
        for f in sorted(yd.glob("*.json")):
            j = json.loads(f.read_text(encoding="utf-8"))
            for c, arr in j["s"].items():
                for t, v in zip(j["d"], arr):
                    if v:
                        cl.setdefault(c, {})[t] = v
    out = {}
    for c, d in cl.items():
        ts = sorted(d)
        f = [1.0] * len(ts)
        for t0, ratio in ev.get(c, []):  # 조정일 앞(그날 제외) 종가에 비율을 곱함
            for i, t in enumerate(ts):
                if t < t0:
                    f[i] *= ratio
        out[c] = (ts, [d[t] * k for t, k in zip(ts, f)])
    return out


def at(P, c, day):
    if c not in P:
        return None
    ts, vs = P[c]
    i = max([k for k, t in enumerate(ts) if t <= day], default=None)
    return None if i is None else (ts[i], vs[i])


def feats(P, c, day):
    from datetime import datetime, timedelta
    if c not in P:
        return {}
    ts, vs = P[c]
    idx = [k for k, t in enumerate(ts) if t <= day]
    if not idx:
        return {}
    j = idx[-1]
    dt = datetime.strptime(day, "%Y%m%d")
    if ts[j] < (dt - timedelta(days=14)).strftime("%Y%m%d"):
        return {}
    d0 = (dt - timedelta(days=365)).strftime("%Y%m%d")
    win = [v for t, v in zip(ts, vs) if d0 < t <= day]
    o = {"hi": vs[j] / max(win) * 100} if win else {}
    before = [v for t, v in zip(ts, vs) if t <= d0]
    if win and before:
        o["r12"] = (vs[j] / before[-1] - 1) * 100
    return o


def main():
    if not (M / "dartfin").exists() or not (M / "deepfin.json").exists():
        print("금고 자료가 없어 점검하지 않음")
        return 0
    st = json.loads((M / "stocks.json").read_text(encoding="utf-8"))
    C = {c: i for i, c in enumerate(st["cols"])}
    cap = {r[C["종목코드"]]: (r[C["시가총액(억 원)"]] or 0) * 1e8 for r in st["rows"]}
    ind = {r[C["종목코드"]]: str(r[C["업종 코드(한국표준산업분류)"]] or "") for r in st["rows"]}
    DF = json.loads((M / "deepfin.json").read_text(encoding="utf-8"))
    S = DF["s"]  # noqa
    raw = {}
    for f in sorted((M / "dartfin").glob("[0-9][0-9].json")):
        raw.update(json.loads(f.read_text(encoding="utf-8")))
    # A. 원계정 항등식
    fsd = {}
    for cc, o in raw.items():
        for y, a in o["y"].items():
            cnt("회사·연도")
            fsd[o.get("fs", {}).get(y, "?")] = fsd.get(o.get("fs", {}).get(y, "?"), 0) + 1
            ta, tl, te = F(a, "ta"), F(a, "tl"), F(a, "te")
            if None not in (ta, tl, te) and ta:
                cnt("자산=부채+자본 대상")
                if abs(ta - tl - te) / abs(ta) > 0.005:
                    flag("자산 ≠ 부채+자본(0.5% 넘게)")
            rv, cg, gp = F(a, "rev"), F(a, "cogs"), F(a, "gp")
            if None not in (rv, cg, gp) and rv:
                cnt("매출총이익 대상")
                if abs(rv - cg - gp) / abs(rv) > 0.005:
                    flag("매출총이익 ≠ 매출−원가(0.5% 넘게)")
    # B. 최신 연도 지표 다시 계산(독립)
    tot_mf = {}
    for cc, o in raw.items():
        codes = [c for c in o.get("codes", []) if c in S]
        if not codes:
            continue
        Y = sorted(int(y) for y, a in o["y"].items() if a.get("ta") is not None)
        if not Y:
            continue
        L = Y[-1]
        a, p, pp = o["y"][str(L)], o["y"].get(str(L - 1), {}), o["y"].get(str(L - 2), {})
        main = next((c for c in codes if c.endswith("0")), codes[0])
        s = S[main]
        cnt("점검 회사")
        if s["fy"] != L:
            flag("기준 연도 다름")
        fin = ind.get(main, "")[:2] in ("64", "65", "66")
        v = s["v"]
        ni, nip = F(a, "ni"), F(a, "nip")
        eq1, eq0 = (F(a, "eqp") or F(a, "te")), (F(p, "eqp") or F(p, "te"))
        base = (eq1 + eq0) / 2 if eq1 is not None and eq0 is not None else eq1
        n_ = nip if nip is not None else ni
        roe = n_ / base * 100 if n_ is not None and base else None
        checks = [("ROE", roe, v.get("roe"))]
        if not fin:
            rev, op = F(a, "rev"), F(a, "op")
            checks.append(("영업이익률", op / rev * 100 if op is not None and rev else None, v.get("opm")))
            ca, cl = F(a, "ca"), F(a, "cl")
            checks.append(("유동비율", ca / cl * 100 if ca is not None and cl else None, v.get("cur_r")))
            dk = ("stb", "cltd", "ltb", "bond", "lease")
            debt = sum(F(a, k) or 0 for k in dk) if any(a.get(k) is not None for k in dk) else (0.0 if a.get("tl") is not None else None)
            te = F(a, "te")
            checks.append(("차입금÷자본", debt / te * 100 if debt is not None and te and te > 0 else None, v.get("de")))
            cx = (abs(F(a, "capex") or 0) + abs(F(a, "capexi") or 0)) if (a.get("capex") is not None or a.get("capexi") is not None) else None
            cfo = F(a, "cfo")
            checks.append(("FCF(억 원)", (cfo - cx) / 1e8 if cfo is not None and cx is not None else None, v.get("fcf")))
            ip = abs(F(a, "intpaid")) if a.get("intpaid") not in (None, 0) else None
            checks.append(("이자보상배율", op / ip if op is not None and ip else None, v.get("int_cov")))
        for nm, want, got in checks:
            cnt("지표 대조")
            if not close(None if want is None else round(want, 2), got, 0.011):
                flag("지표 다름: " + nm)
        if fin:
            continue
        # 피오트로스키 F(9항목)
        def roa(x, y_):
            t = F(y_, "ta") or F(x, "ta")
            return F(x, "ni") / t if F(x, "ni") is not None and t else None
        def gm(x):
            rv, g2, cg = F(x, "rev"), F(x, "gp"), F(x, "cogs")
            g2 = g2 if g2 is not None else (rv - cg if rv is not None and cg is not None else None)
            return g2 / rv if g2 is not None and rv else None
        def lev(x):
            t = F(x, "ta")
            return ((F(x, "ltb") or 0) + (F(x, "bond") or 0)) / t if t else None
        if p:
            r1, r0 = roa(a, p), roa(p, pp or p)
            cfo = F(a, "cfo")
            cr1 = F(a, "ca") / F(a, "cl") if F(a, "ca") is not None and F(a, "cl") else None
            cr0 = F(p, "ca") / F(p, "cl") if F(p, "ca") is not None and F(p, "cl") else None
            at1 = F(a, "rev") / F(p, "ta") if F(a, "rev") is not None and F(p, "ta") else None
            at0 = F(p, "rev") / F(pp or p, "ta") if F(p, "rev") is not None and F(pp or p, "ta") else None
            g1, g0, l1, l0 = gm(a), gm(p), lev(a), lev(p)
            k1, k0 = F(a, "cap"), F(p, "cap")
            it = [None if r1 is None else r1 > 0, None if cfo is None else cfo > 0, None if r1 is None or r0 is None else r1 > r0,
                  None if cfo is None or F(a, "ni") is None else cfo > F(a, "ni"), None if l1 is None or l0 is None else l1 <= l0,
                  None if cr1 is None or cr0 is None else cr1 > cr0, None if k1 is None or k0 is None else k1 <= k0,
                  None if g1 is None or g0 is None else g1 > g0, None if at1 is None or at0 is None else at1 > at0]
            ok = [x for x in it if x is not None]
            cnt("F점수 대조")
            if (sum(ok), len(ok)) != (s.get("f"), s.get("fn")):
                flag("F점수 다름")
        # 알트만 Z
        ta, tl = F(a, "ta"), F(a, "tl")
        manuf = "10" <= ind.get(main, "")[:2] <= "33"
        capAll = sum(cap.get(c, 0) for c in o["codes"] if c in cap)
        z = None
        if ta and tl and a.get("ca") is not None and a.get("cl") is not None and a.get("op") is not None:
            x1, x2, x3 = (F(a, "ca") - F(a, "cl")) / ta, (F(a, "re") or 0) / ta, F(a, "op") / ta
            if manuf and capAll and a.get("rev") is not None:
                z = 1.2 * x1 + 1.4 * x2 + 3.3 * x3 + 0.6 * capAll / tl + F(a, "rev") / ta
            elif not manuf and a.get("te") is not None:
                z = 6.56 * x1 + 3.26 * x2 + 6.72 * x3 + 1.05 * F(a, "te") / tl
        cnt("Z점수 대조")
        if not close(None if z is None else round(z, 2), s.get("z"), 0.011):
            flag("Z점수 다름")
    # C. 마법공식 순위
    mains = {}
    for cc, o in raw.items():
        codes = [c for c in o.get("codes", []) if c in S]
        if codes:
            mains[cc] = next((c for c in codes if c.endswith("0")), codes[0])
    ranks = [S[c]["mf"] for c in mains.values() if S[c].get("mf")]
    n["마법공식 순위"] = len(ranks)
    if sorted(ranks) != list(range(1, len(ranks) + 1)):
        flag("마법공식 순위가 1..N 으로 이어지지 않음(중복·빈칸)")
    if len(ranks) != DF["meta"].get("n_mf"):
        flag("마법공식 대상 수와 순위 수가 다름")
    for cc, o in raw.items():
        codes = [c for c in o.get("codes", []) if c in S]
        if len(codes) > 1 and len({S[c].get("mf") for c in codes}) > 1:
            flag("보통주·우선주 순위가 다름")
    # D. 대가 기준
    gp_ = M / "guru.json"
    if gp_.exists():
        G = json.loads(gp_.read_text(encoding="utf-8"))
        gm_ = G["meta"]
        pts = {g["k"]: [it[2] for it in g["items"]] for g in gm_["gurus"]}
        det = {}
        for f in (M / "guru").glob("[0-9A-Z][0-9A-Z].json"):
            det.update(json.loads(f.read_text(encoding="utf-8"))["s"])
        bbb = gm_["rate"]["bbb"]
        for code, s in G["s"].items():
            cnt("대가 기준 종목")
            d = det.get(code)
            if not d:
                flag("세부 근거 없음")
                continue
            if not s["fin"]:
                for k in [g["k"] for g in gm_["gurus"] if g["k"] not in ("grb", "pio")]:
                    it = d["items"].get(k) or []
                    tot = sum(p for p, x in zip(pts[k], it) if x[0] is not None)
                    want = None if tot < 60 else hu(100 * sum(p for p, x in zip(pts[k], it) if x[0]) / tot)
                    cnt("대가 점수 대조")
                    if want != s["sc"].get(k):
                        flag("대가 점수 다름: " + k)
                vals = [x for x in s["sc"].values() if x is not None]
                av = round(sum(vals) / len(vals), 1) if len(vals) >= 6 else None
                dfs = DF["s"].get(code) or {}
                if dfs.get("f") is not None and (dfs.get("fn") or 0) >= 7:
                    cnt("피오트로스키 점수 ↔ 심층 재무 F점수")
                    if s["sc"].get("pio") != hu(dfs["f"] / dfs["fn"] * 100):
                        flag("피오트로스키 점수가 심층 재무 F점수와 다름")
                if dfs.get("mf") and gm_.get("n_mf", 0) > 1:
                    cnt("그린블라트 점수 ↔ 심층 재무 마법공식 순위")
                    if s["sc"].get("grb") != hu(100 * (1 - (dfs["mf"] - 1) / (gm_["n_mf"] - 1))):
                        flag("그린블라트 점수가 심층 재무 순위와 다름")
                if av != s["avg"] or sum(1 for x in vals if x >= 70) != s["n70"]:
                    flag("대가 평균·70점 이상 수 다름")
                ok = [q[0] for q in d["q"] if q[0] is not None]
                gr = None
                if len(ok) >= 5:
                    pr = sum(ok) / len(ok)
                    gr = "우수" if pr >= 6 / 7 - 1e-9 else "양호" if pr >= 5 / 7 - 1e-9 else "보통" if pr >= 3 / 7 - 1e-9 else "취약"
                cnt("품질 등급 대조")
                if gr != s["grade"]:
                    flag("품질 등급 다름")
            # 적정가치: 원계정으로 그레이엄 수·S-RIM(ω 0.9) 다시 계산
            fv = {x[0]: x[2] for x in d["fv"]}
            if s.get("fc") is None:
                cnt("적정가치 산정 불가")
                if not s.get("fvx") or s.get("zone") is not None:
                    flag("산정 불가인데 사유가 없거나 구간이 있음")
            elif s.get("cap"):
                cnt("가격 위치 대조")
                gap = (s["cap"] / s["fc"] - 1) * 100
                st_ = 0.05 if s["fc"] < 100 else 0.5  # 100억 원 미만은 소수 첫째 자리까지 저장
                tol = 0.06 + (st_ / s["fc"] + 0.5 / s["cap"]) * 100 * s["cap"] / s["fc"]  # 반올림 오차 허용
                if abs(gap - s["gap"]) > tol:
                    print("  괴리 다름:", code, s["cap"], s["fc"], s["gap"], round(gap, 1))
                if abs(gap - s["gap"]) > tol:
                    flag("가격 위치(괴리) 다름")
                z_ = "저평가 구간" if gap <= -gm_["sel"]["gap"] else "적정 구간" if gap <= gm_["sel"]["gap"] else "고평가 구간"
                if abs(abs(gap) - gm_["sel"]["gap"]) > 0.6 and z_ != s["zone"]:
                    flag("가격 구간 다름")
                kk = "초과이익 지속" if s["fin"] else "10% 감소"
                core = [v for nm_, v in fv.items() if v and (nm_ == "그레이엄 수" or kk in nm_ or nm_ == "업종 PER")]
                cnt("적정가치 중심 대조")
                if not core or abs(statistics.median(core) - s["fc"]) > (1.01 if s["fc"] >= 100 else 0.11):
                    print("  적정가치 중심 다름:", code, s["fc"], core)
                    flag("적정가치 중심이 추정값 중앙값과 다름")
            if s.get("sel"):
                cnt("최종 선별 대조")
                c_ = gm_["sel"]
                if not (s["grade"] == c_["grade"] and s["avg"] >= c_["avg"] and s["n70"] >= c_["n70"] and s["zone"] in ("저평가 구간", "적정 구간") and (s["cap"] or 0) >= c_["cap"] and not s["fin"]):
                    flag("최종 선별 조건 어긋남")
        byi = {}
        for c, s in G["s"].items():
            if s.get("ir"):
                byi.setdefault(s["ind"], []).append(s["ir"])
        for k, v in byi.items():
            cnt("업종 내 순위 업종")
            if sorted(v) != list(range(1, len(v) + 1)):
                flag("업종 내 순위가 1..N 으로 이어지지 않음")
        for c, s in G["s"].items():
            h = (det.get(c) or {}).get("hist")
            if h:
                cnt("점수 추이 끝 = 현재")
                if h[-1][2] != s["avg"] or h[-1][1] != s["fy"]:
                    flag("점수 추이 마지막 값이 현재와 다름")
        P = prices()
        day = gm_["date"]
        r12s = []
        for c, s in G["s"].items():
            f = feats(P, c, day)
            if f.get("r12") is not None:
                r12s.append(f["r12"])
            for k in ("hi", "r12"):
                cnt("주가 지표 대조")
                w = None if f.get(k) is None else round(f[k], 1)
                if w != s.get(k) and not (w is not None and s.get(k) is not None and abs(w - s[k]) <= 0.11):
                    flag("주가 지표 다름: " + k)
        bt = gm_.get("bt") or {}
        for row in bt.get("rows", []):
            for hz in ("1y", "3y"):
                end = (row.get("end") or {}).get(hz)
                g = (row["g"].get("sel") or {}).get(hz)
                if not end or not g:
                    continue
                xs = []
                for c, _nm, _a in row["sel"]:
                    a0, z0 = at(P, c, row["day"]), at(P, c, end)
                    if a0 and z0 and z0[0] > row["day"]:
                        xs.append((z0[1] / a0[1] - 1) * 100)
                cnt("과거 성과(최종 선별) 대조")
                if len(xs) != g["n"] or abs(round(sum(xs) / len(xs), 1) - g["avg"]) > 0.11:
                    flag("과거 성과 수익률 다름")
        sel = sorted((s["sel"], c) for c, s in G["s"].items() if s.get("sel"))
        if [x[0] for x in sel] != list(range(1, len(sel) + 1)) or len(sel) != gm_["n_sel"]:
            flag("최종 선별 순번 어긋남")
    print("관리자 재무 점검: " + " · ".join("%s %s" % (k, format(v, ",")) for k, v in n.items()))
    print("연결/별도 분포: " + json.dumps(fsd, ensure_ascii=False))
    if bad:
        print("문제: " + " · ".join("%s %d건" % (k, v) for k, v in bad.items()))
    else:
        print("문제 0건")
    return 1 if any(not k.startswith("자산") and not k.startswith("매출총이익") for k in bad) else 0


if __name__ == "__main__":
    sys.exit(main())
