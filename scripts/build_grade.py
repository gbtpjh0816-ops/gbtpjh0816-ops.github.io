"""급지·입지 판정(재테크 점검 관리자 화면) — data/rtms/grade.json, data/rtms/grade_cx/<시도 2자리>.json

1) 시군구 급지 S·A·B·C·D(상위 10·20·40·20·10%): 전국 기준과 권역(수도권·광역시·지방) 기준
   급지 점수 = 가격 수준 75(아파트 ㎡당 매매 2 : 전세 1) + 연식 보정 입지 25(3) — 사람들이 실제로 내는 값으로 본 선호
   하락 방어(따로) = 직전 고점 대비·변동성 백분위 평균
   — 묶음마다 시군구 백분위, 자료 없는 묶음은 빼고 비중을 다시 나눔
   수요 체력(급지와 따로) = 거래(인구 1천 명당 매매, 앞 12개월 대비 증감)·인구·일자리(종사자 5년 연평균, 사업장 순증) 백분위 평균
2) 단지(아파트·연립다세대) 평당가 = 최근 12개월 전용 ㎡당 중위 × 3.3058. 거래 3건 이상만 순위, 10건 미만 ※
   상위 % = 순위 ÷ 대상 수 × 100(1위가 가장 비쌈): 전국·시도·시군구·법정동, 같은 준공연도대(5년)의 시도·시군구·전국
3) 연식 보정 입지 점수: 단지마다 같은 준공연도대 시도 백분위(0~100, 높을수록 비쌈)의 평균 → 법정동·시군구. 법정동 급지는 시도 안에서
4) 단독·다가구: 지번이 가려져 법정동 × 준공연도대 묶음, 대지면적 ㎡당 중위 × 3.3058(대지 평당), 시도 안 같은 연식대 상위 %
5) 추이: 아파트 가격지수(한국부동산원, 없으면 실거래 ㎡당 중위) 1·2·3·5·10년 변화, 지가변동률(한국부동산원) 누적 1·2·3·5·10년, 단지·법정동은 해마다 ㎡당 중위
6) 하락 방어율·상승 참여율(지난 10년 월별): 전국 시군구 평균이 내린 달의 이 지역 변화 합 ÷ 평균 변화 합(1보다 작으면 덜 내림), 오른 달도 같은 식(1보다 크면 더 오름)
7) 성격 문장: 규칙과 근거 숫자를 함께(아래 traits)

원자료: 국토교통부 실거래가(data/rtms/sgg/<코드>/cx_*·dong_*, scripts/build_rtms.py), data/rtms/invest.json·invest/<코드>.json(scripts/build_invest.py),
       한국부동산원 지가변동률(data/rmarket/land_sgg.json)
"""
import gzip
import json
from collections import Counter
import statistics
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
D = ROOT / "data"
PY = 3.3058
CUT = [("S", 10), ("A", 30), ("B", 70), ("C", 90), ("D", 100)]
W = {"price": 75, "loc": 25}  # 급지(입지 선호) 점수: 사람들이 실제로 내는 값 중심. 하락 방어·수요 체력은 따로 점수
W2 = {"deal": 1, "pop": 1, "job": 1}  # 수요 체력(급지와 따로): 거래·인구·일자리
GRP = {"수도권": ("11", "28", "41"), "광역시": ("26", "27", "29", "30", "31", "36")}
YRS = (1, 2, 3, 5, 10)  # 지가는 10년까지, 아파트 가격지수는 계열이 120개월이라 5년까지
MINN, THIN = 3, 10


def J(p):
    p = D / p
    for q in (p, Path(str(p) + ".gz")) if not str(p).endswith(".gz") else (p,):
        if q.exists():
            return json.load(gzip.open(q, "rt", encoding="utf-8")) if str(q).endswith(".gz") else json.loads(q.read_text(encoding="utf-8"))
    return None


def r(x, d=1):
    if x is None:
        return None
    p = 10 ** d
    return (int(x * p + 0.5) if x >= 0 else -int(-x * p + 0.5)) / p


def region_of(code):
    for k, v in GRP.items():
        if code[:2] in v:
            return k
    return "지방"


def pct_score(vals):
    """{키: 값} → {키: 백분위 0~100(값이 클수록 높음)}. 같은 값은 같은 점수(평균 순위)"""
    xs = sorted((v, k) for k, v in vals.items() if v is not None)
    n = len(xs)
    out = {}
    i = 0
    while i < n:
        j = i
        while j + 1 < n and xs[j + 1][0] == xs[i][0]:
            j += 1
        sc = 100.0 * ((i + j) / 2) / (n - 1) if n > 1 else 50.0
        for k in range(i, j + 1):
            out[xs[k][1]] = sc
        i = j + 1
    return out


def top_pct(vals):
    """{키: 값} → {키: [순위, 대상 수, 상위 %]} (값이 클수록 1위, 같은 값은 같은 순위)"""
    # 상위 % = 백분위 순위 표준식(가운데 순위): (순위 − 1 + 같은 값 개수 ÷ 2) ÷ 대상 수 × 100.
    # 순위 ÷ 대상 수로 하면 대상이 적을 때(대구 구·군 8곳) 1위도 상위 12.5%가 되어 S(상위 10%)가 나올 수 없다.
    # 정수로 계산해 소수 첫째 자리에서 사사오입(부동소수 오차 없음).
    xs = sorted(((v, k) for k, v in vals.items() if v is not None), key=lambda t: (-t[0], t[1]))
    n = len(xs)
    cnt = Counter(v for v, _ in xs)
    out, rk, prev = {}, 0, None
    for i, (v, k) in enumerate(xs):
        if v != prev:
            rk, prev = i + 1, v
        num, den = (2 * rk - 2 + cnt[v]) * 1000, 2 * n  # ×10 한 값의 분자·분모
        out[k] = [rk, n, ((2 * num + den) // (2 * den)) / 10]
    return out


def tier(p):
    """상위 % → 급지"""
    for t, c in CUT:
        if p <= c:
            return t
    return "D"


def tiers(score):
    """{키: 점수} → {키: (급지, 상위 %)}"""
    tp = top_pct(score)
    return {k: (tier(v[2]), v[2]) for k, v in tp.items()}


def byband(by):
    try:
        y = int(by)
    except (TypeError, ValueError):
        return None
    if y < 1900:
        return None
    if y <= 1990:
        return "~1990"
    if y >= 2021:
        return "2021~"
    a = 1991 + (y - 1991) // 5 * 5
    return "%d~%d" % (a, a + 4)


def chg_n(arr, k):
    """월별 계열(끝이 최근) k개월 전 대비 변화(%)"""
    xs = [v for v in arr if v is not None]
    if not arr or arr[-1] is None:
        return None
    i = len(arr) - 1 - k
    return None if i < 0 or not arr[i] else (arr[-1] / arr[i] - 1) * 100


def land_cum(rows, t0, k):
    """지가변동률(월별 %) 최근 k개월 누적(%)"""
    xs = [v for v in rows if v is not None]
    if len(rows) < k or any(v is None for v in rows[-k:]):
        return None
    c = 1.0
    for v in rows[-k:]:
        c *= 1 + v / 100
    return (c - 1) * 100


def main():
    INV = J("rtms/invest.json")
    if not INV:
        print("재테크 점검 자료가 없어 급지 판정을 하지 않음")
        return
    S = INV["s"]
    win = INV["meta"]["win"]
    refy = int(str(win[1])[:4])
    LAND = J("rmarket/land_sgg.json") or {"sets": {}}
    lchg = (LAND["sets"].get("chg") or {})
    # ── 시군구 기본 지표 ──
    base, ser = {}, {}
    for code, o in S.items():
        b = (o.get("bands") or {}).get("전체") or {}
        s, sq, rr = b.get("s"), b.get("sq"), b.get("r")
        pop = (o.get("pop") or {}).get("pop")
        x = {"su": s[2] if s and s[0] >= THIN else None, "ju": rr[2] if rr and rr[0] >= THIN else None,
             "dd": (o.get("cyc") or {}).get("dd"), "vol": (o.get("cyc") or {}).get("vol"),
             "dpk": s[0] / pop * 1000 if s and pop else None, "dch": (s[0] / sq[0] - 1) * 100 if s and sq and sq[0] >= THIN else None,
             "rt1": (s[2] / sq[2] - 1) * 100 if s and sq and s[0] >= THIN and sq[0] >= THIN and s[2] and sq[2] else None,
             "g10": (o.get("pop") or {}).get("g10"), "c5": (o.get("job") or {}).get("c5"), "netp": (o.get("job") or {}).get("netp")}
        F = J("rtms/invest/%s.json" % code)
        if F:
            ser[code] = F
            x["kind"] = F.get("kind")
            for y in YRS[:4]:
                x["s%d" % y] = chg_n(F["sale"], 12 * y) if F.get("kind") == "idx" else None
                x["j%d" % y] = chg_n(F["jeon"], 12 * y) if F.get("kind") == "idx" else None
        key = (o.get("idx") or {}).get("key") or (o.get("sup") or {}).get("key")
        if key and key in (lchg.get("r") or {}):
            rows = lchg["r"][key]
            for y in YRS:
                x["l%d" % y] = land_cum(rows, lchg.get("t0"), 12 * y)
            x["lkey"] = key
        # 실거래 확장 집계(scripts/build_rtms.py ext_*): 층별·이사철·신고가·직거래·해제·매수자·등기 미완료·전세 만기
        ea, er = J("rtms/sgg/%s/ext_apt.json.gz" % code), J("rtms/sgg/%s/ext_apt_rent.json.gz" % code)
        if ea:
            x["ext"] = {"fl": ea.get("fl"), "mo": ea.get("mo"), "nh": ea["nh"][:2] + [ea["nh"][2][:15]], "dt": ea.get("dt"), "cx": ea.get("cx"), "by": ea.get("by"), "rg": ea.get("rg")}
        if er:
            x.setdefault("ext", {})["ex"] = er.get("ex")
            x["ext"]["cv"] = er.get("cv")  # 전월세 전환율(같은 단지·면적대 전세 중위와 월세 거래 짝)
        base[code] = x
    # 하락 방어율·상승 참여율: 가격지수 시군구, 같은 달 전국 시군구 평균 대비
    idx = {c: F for c, F in ser.items() if F.get("kind") == "idx"}
    if idx:
        n = max(len(F["sale"]) for F in idx.values())
        avg = []
        for i in range(1, n):
            ch = [F["sale"][i] / F["sale"][i - 1] - 1 for F in idx.values() if len(F["sale"]) == n and F["sale"][i] and F["sale"][i - 1]]
            avg.append(statistics.mean(ch) * 100 if ch else None)
        for c, F in idx.items():
            if len(F["sale"]) != n:
                continue
            up = dn = upn = dnn = 0.0
            for i in range(1, n):
                a, z, m = F["sale"][i - 1], F["sale"][i], avg[i - 1]
                if not a or not z or m is None:
                    continue
                rc = (z / a - 1) * 100
                if m < 0:
                    dn += rc
                    dnn += m
                elif m > 0:
                    up += rc
                    upn += m
            base[c]["capd"] = dn / dnn if dnn else None
            base[c]["capu"] = up / upn if upn else None
    # ── 시군구 점수·급지 ──
    P = {k: pct_score({c: v[k] for c, v in base.items()}) for k in ("su", "ju", "dd", "dpk", "dch", "g10", "c5", "netp")}
    P["vol"] = pct_score({c: (-v["vol"] if v["vol"] is not None else None) for c, v in base.items()})

    def grp(c, ks, wt=None):
        xs = [(P[k][c], (wt or {}).get(k, 1)) for k in ks if c in P[k]]
        return sum(v * w for v, w in xs) / sum(w for _, w in xs) if xs else None
    # ── 단지(아파트·연립다세대) ──
    CX = {"apt": {}, "rh": {}}
    for code in S:
        for t in CX:
            cx = J("rtms/sgg/%s/cx_%s.json.gz" % (code, t)) or {}
            for sid, x in cx.items():
                b = (x.get("b") or {}).get("전체")
                if not b:
                    continue
                l, q = b[0], b[1]
                py = l[2] * PY if l and l[0] >= MINN and l[2] else None
                by = x.get("by")
                CX[t][(code, sid)] = {"nm": x.get("nm"), "by": by, "age": refy - by if by else None, "band": byband(by), "n": l[0] if l else 0, "py": py,
                                      "chg": (l[2] / q[2] - 1) * 100 if l and q and l[0] >= MINN and q[0] >= MINN and l[2] and q[2] else None,
                                      "y": [[y[0], y[1], y[3]] for y in (x.get("y") or []) if y[1] >= MINN and y[3]], "fl": x.get("fl")}
    cxo = {}
    for t, M in CX.items():
        ok = {k: v["py"] for k, v in M.items() if v["py"]}

        def scope(fn):
            g = {}
            for k, v in ok.items():
                kk = fn(k)
                if kk is not None:
                    g.setdefault(kk, {})[k] = v
            out = {}
            for gv in g.values():
                out.update(top_pct(gv))
            return out
        p_nat = top_pct(ok)
        p_sd = scope(lambda k: k[0][:2])
        p_sg = scope(lambda k: k[0])
        p_dg = scope(lambda k: (k[0], k[1].split("|")[0]))
        p_asd = scope(lambda k: (k[0][:2], M[k]["band"]) if M[k]["band"] else None)
        p_asg = scope(lambda k: (k[0], M[k]["band"]) if M[k]["band"] else None)
        p_ana = scope(lambda k: M[k]["band"])
        sc_age = {}
        for g_ in {(k[0][:2], M[k]["band"]) for k in ok if M[k]["band"]}:
            sc_age.update(pct_score({k: v for k, v in ok.items() if (k[0][:2], M[k]["band"]) == g_}))
        for k, v in M.items():
            if not v["py"]:
                continue
            v.update({"pn": p_nat.get(k), "ps": p_sd.get(k), "pg": p_sg.get(k), "pd": p_dg.get(k), "pas": p_asd.get(k), "pag": p_asg.get(k), "pan": p_ana.get(k),
                      "loc": sc_age.get(k), "t": tier(p_sd[k][2]), "ta": tier(p_asd[k][2]) if k in p_asd else None})
        for (code, sid), v in M.items():
            cxo.setdefault(code[:2], {}).setdefault(code, {}).setdefault(t, {})[sid] = [
                v["nm"], v["by"], v["age"], v["band"], r(v["py"], 0), v["n"], r(v["chg"], 1),
                v.get("pn"), v.get("ps"), v.get("pg"), v.get("pd"), v.get("pas"), v.get("pag"), v.get("pan"), v.get("t"), v.get("ta"), r(v.get("loc"), 1),
                [[y[0], y[1], r(y[2] * PY, 0)] for y in v["y"]], v.get("fl")]
    # ── 법정동(아파트 기준) ──
    dong = {}
    for code in S:
        da = J("rtms/sgg/%s/dong_apt.json.gz" % code) or {}
        ds = J("rtms/sgg/%s/dong_sh.json.gz" % code) or {}
        dr = J("rtms/sgg/%s/dong_rh.json.gz" % code) or {}
        for dg in set(da) | set(ds) | set(dr):
            e = {}
            a = ((da.get(dg) or {}).get("a") or {}).get("전체")
            if a:
                l, q = a["l"], a["q"]
                e["n"] = l[0]
                e["py"] = l[2] * PY if l[0] >= MINN and l[2] else None
            # 추이는 같은 단지끼리 비교한 변화의 중앙값(새 단지가 들어오며 평균 값이 튀는 것을 막음): 앞 12개월 대비, 해마다 ㎡당 중위(3건 이상) 마지막 완결 연도 대비 k년
            mine = [v for (c, sid), v in CX["apt"].items() if c == code and sid.split("|")[0] == dg]
            cs = [v["chg"] for v in mine if v.get("chg") is not None]
            e["chg"] = statistics.median(cs) if cs else None
            e["nchg"] = len(cs)
            L = refy - 1
            e["yl"] = L
            for k in YRS:
                xs = []
                for v in mine:
                    yy = {y[0]: y[2] for y in v["y"]}
                    if L in yy and (L - k) in yy and yy[L - k]:
                        xs.append((yy[L] / yy[L - k] - 1) * 100)
                if xs:
                    e["y%d" % k] = statistics.median(xs)
                    e["n%d" % k] = len(xs)
            locs = [v["loc"] for (c, sid), v in CX["apt"].items() if c == code and sid.split("|")[0] == dg and v.get("loc") is not None]
            e["ncx"] = len(locs)
            e["loc"] = statistics.mean(locs) if len(locs) >= 2 else None
            old = [v for (c, sid), v in CX["apt"].items() if c == code and sid.split("|")[0] == dg and v.get("age") is not None and v["age"] >= 20 and v.get("pas")]
            e["old"] = [len(old), sum(1 for v in old if v["pas"][2] <= 20)]
            # 단독·다가구: 준공연도대별 대지 평당
            sh = {}
            for bk, g in ((ds.get(dg) or {}).get("a") or {}).items():
                l = g["l"]
                if l[0] >= MINN and l[3]:
                    sh[bk] = [l[0], l[3] * PY]
            e["sh"] = sh
            rh = ((dr.get(dg) or {}).get("a") or {}).get("전체")
            if rh and rh["l"][0] >= MINN and rh["l"][2]:
                e["rh"] = [rh["l"][0], rh["l"][2] * PY]
            dong[(code, dg)] = e
    # 법정동 급지(시도 안): 가격(아파트 평당) 순위와 연식 보정 입지 점수 순위
    for key_, fld in (("t", "py"), ("tl", "loc")):
        by_sd = {}
        for k, e in dong.items():
            if e.get(fld) is not None:
                by_sd.setdefault(k[0][:2], {})[k] = e[fld]
        for g in by_sd.values():
            for k, (t, p) in tiers(g).items():
                dong[k][key_] = t
                dong[k][key_ + "p"] = p
    # 단독·다가구: 시도 안 같은 준공연도대 상위 %
    shg = {}
    for k, e in dong.items():
        for bk, v in e["sh"].items():
            shg.setdefault((k[0][:2], bk), {})[(k, bk)] = v[1]
    shp = {}
    for g in shg.values():
        shp.update(top_pct(g))
    # 시군구 연식 보정 입지·성격
    for code in base:
        locs = [v["loc"] for (c, _), v in CX["apt"].items() if c == code and v.get("loc") is not None]
        base[code]["loc"] = statistics.mean(locs) if len(locs) >= 3 else None
        old = [v for (c, _), v in CX["apt"].items() if c == code and v.get("age") is not None and v["age"] >= 20 and v.get("pan")]
        new = [v for (c, _), v in CX["apt"].items() if c == code and v.get("age") is not None and v["age"] <= 10 and v.get("pn")]
        base[code]["old"] = [len(old), sum(1 for v in old if v["pan"][2] <= 20)]
        base[code]["newp"] = statistics.median([v["pn"][2] for v in new]) if len(new) >= 3 else None
        base[code]["oldp"] = statistics.median([v["pan"][2] for v in old]) if len(old) >= 3 else None
    loc_t = {}
    for g in {c[:2] for c in base}:
        loc_t.update(tiers({c: v["loc"] for c, v in base.items() if c[:2] == g and v["loc"] is not None}))
    P["loc"] = pct_score({c: v["loc"] for c, v in base.items()})
    score, parts, power = {}, {}, {}
    for c in base:
        pt = {"price": grp(c, ("su", "ju"), {"su": 2, "ju": 1}), "loc": grp(c, ("loc",)), "def": grp(c, ("dd", "vol")), "pop": grp(c, ("g10",)),
              "deal": grp(c, ("dpk", "dch")), "job": grp(c, ("c5", "netp"))}
        parts[c] = pt
        pw = [pt[k] for k in W2 if pt[k] is not None]
        power[c] = sum(pw) / len(pw) if pw else None
        if pt["price"] is None:
            continue
        w = sum(W[k] for k in W if pt[k] is not None)
        score[c] = sum(W[k] * pt[k] for k in W if pt[k] is not None) / w
    tn = tiers(score)
    tr = {}
    for g in ("수도권", "광역시", "지방"):
        tr.update(tiers({c: v for c, v in score.items() if region_of(c) == g}))
    # ── 쓰기 ──
    sg_out = {}
    for c, x in base.items():
        o = S[c]
        sg_out[c] = {"n": o.get("n"), "sd": o.get("sido"), "rg": region_of(c), "sc": r(score.get(c), 1), "pt": {k: r(v, 1) for k, v in parts[c].items()},
                     "pw": r(power.get(c), 1), "tn": list(tn[c]) if c in tn else None, "tr": list(tr[c]) if c in tr else None, "tl": list(loc_t[c]) if c in loc_t else None,
                     "x": {k: (r(v, 2) if isinstance(v, float) else v) for k, v in x.items() if k != "ext"}, "ext": x.get("ext"), "traits": traits(x)}
    dg_out = {}
    for (c, dg), e in dong.items():
        dg_out.setdefault(c, {})[dg] = {"n": e.get("n"), "py": r(e.get("py"), 0), "chg": r(e.get("chg"), 1), "nchg": e.get("nchg"), "yl": e.get("yl"),
                                        **{"y%d" % k: r(e.get("y%d" % k), 1) for k in YRS if e.get("y%d" % k) is not None}, **{"n%d" % k: e.get("n%d" % k) for k in YRS if e.get("n%d" % k)},
                                        "ncx": e["ncx"], "loc": r(e.get("loc"), 1), "t": e.get("t"), "tp": e.get("tp"), "tl": e.get("tl"), "tlp": e.get("tlp"), "old": e["old"],
                                        "sh": {bk: [v[0], r(v[1], 0)] + shp[((c, dg), bk)][:3] for bk, v in e["sh"].items()}, "rh": [e["rh"][0], r(e["rh"][1], 0)] if e.get("rh") else None,
                                        "traits": traits_dong(e)}
    meta = {"built": datetime.now().strftime("%Y-%m-%d %H:%M"), "win": win, "refy": refy, "cut": CUT, "w": W, "grp": GRP, "yrs": YRS, "minn": MINN, "thin": THIN,
            "land_t": (lchg.get("t0"), len(next(iter((lchg.get("r") or {"": []}).values())))),
            "src": "국토교통부 실거래가 공개시스템(아파트·연립다세대·단독다가구 매매·전월세) · 한국부동산원 전국주택가격동향조사·지가변동률 · 행정안전부 주민등록인구 · 국가데이터처 전국사업체조사 · 국민연금공단 가입 사업장"}
    (D / "rtms/grade.json").write_text(json.dumps({"meta": meta, "sgg": sg_out, "dong": dg_out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    od = D / "rtms/grade_cx"
    od.mkdir(parents=True, exist_ok=True)
    for f in od.glob("*.json"):
        f.unlink()
    for sd, v in cxo.items():
        (od / (sd + ".json")).write_text(json.dumps({"cols": ["단지명", "준공연도", "연차", "준공연도대", "평당가(만 원)", "최근 12개월 건수", "앞 12개월 대비(%)",
                                                              "전국", "시도", "시군구", "법정동", "같은 연식 시도", "같은 연식 시군구", "같은 연식 전국", "시도 급지", "연식 보정 급지", "연식 보정 점수", "해마다 평당가", "층 묶음별 가격 차이(%)"],
                                                     "s": v}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    from collections import Counter
    print("급지 판정: 시군구 %d곳(급지 %s) · 법정동 %d곳 · 아파트 단지 %d곳 · 연립다세대 %d곳" % (len(score), dict(Counter(v[0] for v in tn.values())), len(dong),
                                                                       sum(1 for v in CX["apt"].values() if v["py"]), sum(1 for v in CX["rh"].values() if v["py"])))


def traits(x):
    """시군구 성격 문장(규칙, 근거 숫자)"""
    out = []
    o = x.get("old") or [0, 0]
    if o[0] >= 5 and o[1] / o[0] >= 0.3:
        out.append(["연식 불문 선호", "20년 넘은 아파트 단지 %d곳 중 %d곳이 같은 연식 전국 상위 20%% 안" % (o[0], o[1])])
    cd, cu = x.get("capd"), x.get("capu")
    if cd is not None and cu is not None:
        if cd < 0.8 and cu >= 1.0:
            out.append(["안전마진", "지난 10년 전국 평균이 내린 달 하락 폭은 평균의 %.0f%%, 오른 달 상승 폭은 평균의 %.0f%%" % (cd * 100, cu * 100)])
        elif cd > 1.2 and cu > 1.2:
            out.append(["변동 큼", "내린 달 평균의 %.0f%%만큼 내리고 오른 달 %.0f%%만큼 오름" % (cd * 100, cu * 100)])
        elif cd > 1.2 and cu < 0.9:
            out.append(["하락 민감", "내린 달 평균의 %.0f%%만큼 내리고 오른 달 %.0f%%만 오름" % (cd * 100, cu * 100)])
    if x.get("newp") is not None and x.get("oldp") is not None and x["newp"] <= 30 and x["oldp"] >= 60:
        out.append(["신축 의존", "10년 이내 단지는 전국 상위 %.0f%%(중위), 20년 넘은 단지는 같은 연식 전국 상위 %.0f%%(중위)" % (x["newp"], x["oldp"])])
    if x.get("g10") is not None and x.get("s3") is not None and x["g10"] < -5 and x["s3"] < 0:
        out.append(["약세", "10년 인구 %+.1f%%, 3년 가격 %+.1f%%" % (x["g10"], x["s3"])])
    if x.get("kind") == "idx" and x.get("s1") is not None:
        s1 = x["s1"]
        out.append(["상승세" if s1 > 3 else "하락세" if s1 < -3 else "보합", "아파트 가격지수 1년 %+.1f%%" % s1])
    elif x.get("rt1") is not None:
        s1 = x["rt1"]
        out.append(["상승세" if s1 > 3 else "하락세" if s1 < -3 else "보합", "아파트 실거래 ㎡당 중위 앞 12개월 대비 %+.1f%%(가격지수 없음)" % s1])
    return out


def traits_dong(e):
    out = []
    o = e.get("old") or [0, 0]
    if o[0] >= 2 and o[1] / o[0] >= 0.5:
        out.append(["연식 불문 선호", "20년 넘은 단지 %d곳 중 %d곳이 같은 연식 시도 상위 20%% 안" % (o[0], o[1])])
    c = e.get("chg")
    if c is not None:
        out.append(["상승세" if c > 3 else "하락세" if c < -3 else "보합", "같은 단지 비교 앞 12개월 대비 %+.1f%%(단지 %d곳 중앙값)" % (c, e.get("nchg") or 0)])
    return out


if __name__ == "__main__":
    main()
