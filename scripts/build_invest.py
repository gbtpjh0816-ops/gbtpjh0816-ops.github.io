"""부동산 재테크 점검(#realty/invest) — 시군구(법정동 5자리)별 7개 관점 지표와 긍정·중립·주의 신호.
사이트에 이미 있는 자료만 읽어 계산하고, 판정 기준(아래 RULE)은 이 사이트가 정한 참고 기준이다. 투자 권유가 아니다.

입력(모두 저장소 안)
  data/rtms/summary.json, data/rtms/sgg/<코드>/apt.json.gz(band: 면적대 최근 12개월 l·앞 12개월 q = [거래 건수, 거래금액 중위(만 원), ㎡당 중위])
  data/rtms/sgg/<코드>/apt_rent.json.gz(bandr: [전세 건수, 전세 보증금 중위, 전세 ㎡당, 월세 건수, 월세 보증금 중위, 월세 중위(만 원)], scripts/build_rtms.py)
  data/rmarket/price_sgg.json(한국부동산원 아파트 매매·전세가격지수), supply_sgg.json·supply.json(국토교통부 미분양·인허가·착공), finance.json(한국은행 주택담보대출 금리)
  data/rtms/auction_wins.json(한국자산관리공사 온비드 입찰결과), data/pop/pop.json(행정안전부 주민등록인구), data/region/r/<통계코드>.json(고용노동부 종사자·국민연금·등록공장)
  data/market/fac.json(상장사 공장), data/region/sggmap.json(통계 시군구 ↔ 법정동)
결과  data/rtms/invest.json  {meta, s: {법정동 5자리: {...지표, sig: {관점: [신호, 이유]}}}}
검증  tools/check/invest_check.js(원자료를 따로 다시 계산해 전 시군구 대조)
"""
import gzip
import json
import math
import statistics
from decimal import Decimal, ROUND_HALF_UP
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
D = ROOT / "data"
BANDS = ["~60", "60~85", "85~102", "102~135", "135~"]
THIN = 10  # 표본이 이보다 적으면 ※(믿기 어려움)
RULE = {
    "sup": "긍정: 미분양이 12개월 안에 쌓였다가(최근 12개월 최고치가 12개월 전보다 많음) 최근 3개월 줄고, 시도 인허가(최근 12개월 합)가 앞 12개월보다 적음 · 주의: 미분양이 3개월 전·12개월 전보다 모두 많음 · 그 밖 중립",
    "cash": "임대수익률 = 월세 중위 × 12 ÷ (매매 중위 − 월세 보증금 중위), 같은 면적대·같은 12개월. 스프레드 = 임대수익률 − 주택담보대출 금리. 긍정: +1%p 이상 · 주의: 0 미만 · 그 밖 중립",
    "cyc": "가격(아파트 매매가격지수)의 6·12개월 변화와 10년 추세 대비 위치로 구분. 회복: 12개월 하락·6개월 상승 · 확장: 6·12개월 상승, 추세 대비 +10% 이하 · 과열: 6·12개월 상승, 추세 대비 +10% 초과 · 수축: 6개월 하락. 신호: 회복 긍정·확장 중립·과열 주의·수축 중립(순환 주기는 가설이라 참고)",
    "mkt": "전세가율 = 전세 보증금 중위 ÷ 매매 중위(같은 면적대·12개월), 앞 12개월과 비교. 긍정: 전세가율 상승 + 미분양 12개월 감소(또는 없음) · 주의: 전세가율 하락 + 미분양 12개월 증가 · 그 밖 중립",
    "val": "고점 대비 하락률 = 지수 ÷ 지금까지 최고치 − 1. 긍정: 매매 −10% 이하이면서 전세 −5% 이내(전세 유지) · 그 밖 중립. 공매 낙찰가율(주거용 건물, 감정가 대비, 최근 12개월 중위)은 참고",
    "hold": "10년 인구 증감률, 가격 변동성 = 월간 변화율의 최근 10년 표준편차. 긍정: 인구 증가 + 변동성 하위 3분의 1 · 주의: 인구 −5% 이하 또는 변동성 상위 3분의 1 · 그 밖 중립",
    "job": "종사자 5년 연평균 증가율(고용노동부, 2019→2024), 국민연금 최근 한 달 순증률 = (신규 취득 − 상실) ÷ 가입자. 긍정: 종사자 증가율이 전국보다 높고 국민연금 순증 플러스 · 주의: 둘 다 마이너스 · 그 밖 중립",
}


def J(p):
    p = D / p
    if p.suffix == ".gz":
        return json.loads(gzip.open(p).read().decode("utf-8")) if p.exists() else None
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def nz(s):
    return str(s or "").replace(" ", "")


def mi(ym):
    return int(ym[:4]) * 12 + int(ym[4:6]) - 1


def ym(m):
    return "%04d%02d" % (m // 12, m % 12 + 1)


def r(v, d=2):
    """반올림(사사오입). 파이썬 round 는 짝수 쪽으로 반올림해 화면·검증 도구와 0.01씩 어긋날 수 있어 십진수로 올림"""
    if v is None or (isinstance(v, float) and not math.isfinite(v)):
        return None
    q = Decimal(repr(float(v))).quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP)
    return float(q) if d else int(q)


def rq(num, den, d=2, minus1=False):
    """num ÷ den × 100(minus1 이면 (num ÷ den − 1) × 100)을 십진수로 정확히 나눠 사사오입. 4350 ÷ 4000 × 100 처럼 딱 .x5 로 떨어지는 값이
    부동소수 계산(108.74999…)으로 내려 반올림되지 않게 — 중위 가격(정수·.5)끼리의 비율에 쓴다"""
    if num is None or not den:
        return None
    v = Decimal(repr(float(num))) / Decimal(repr(float(den)))
    v = (v - 1 if minus1 else v) * 100
    q = v.quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP)
    return float(q) if d else int(q)


def series(o, key):
    """rmarket 집합 하나의 한 지역 → {월: 값}"""
    if not o or key not in o["r"]:
        return None
    m0 = mi(o["t0"])
    return {m0 + i: v for i, v in enumerate(o["r"][key]) if v is not None}


def splice(new, old):
    """새 표본(2021.6~)에 이전 표본(2003.11~)을 겹치는 첫 달 비율로 이어 붙인다"""
    if not new:
        return old
    if not old:
        return new
    f = min(new)
    if f not in old or not old[f]:
        return new
    k = new[f] / old[f]
    out = {m: v * k for m, v in old.items() if m < f}
    out.update(new)
    return out


def rkey(sets, sd, name, kname):
    """rmarket 지역 키 찾기: 법정동 이름(구 포함) → 그대로 없으면 '구' 뺀 이름 → 통계 시군구 이름(시 단위, ※)"""
    if not sets:
        return None, None
    if sd == "29":
        name = kname = "세종시"
    keys = [k for k in sets if k.split("_", 1)[0] == sd]
    for k in keys:
        kn = nz(k.split("_", 1)[1])
        if kn == nz(name) or kn + "구" == nz(name):
            return k, ""
    for k in keys:
        if nz(k.split("_", 1)[1]) == nz(kname):
            return k, "구별 값이 없어 " + kname + " 전체 값"
    return None, None


def mean(v):
    return sum(v) / len(v) if v else None


def phase(s):
    """가격 순환 지표: 6·12개월 변화, 10년 로그 추세 대비 위치, 고점 대비, 변동성"""
    if not s or len(s) < 25:
        return None
    L = max(s)
    v = s[L]
    d6 = (v / s[L - 6] - 1) * 100 if (L - 6) in s else None
    d12 = (v / s[L - 12] - 1) * 100 if (L - 12) in s else None
    xs = [m for m in range(L - 119, L + 1) if m in s and s[m] > 0]
    gap = None
    if len(xs) >= 60:
        X = [m - L for m in xs]
        Y = [math.log(s[m]) for m in xs]
        mx, my = mean(X), mean(Y)
        b = sum((x - mx) * (y - my) for x, y in zip(X, Y)) / sum((x - mx) ** 2 for x in X)
        a = my - b * mx
        gap = (v / math.exp(a) - 1) * 100  # 추세선의 마지막 달 값(x=0) 대비
    pk = max(s.values())
    dd = (v / pk - 1) * 100
    ch = [(s[m] / s[m - 1] - 1) * 100 for m in range(L - 119, L + 1) if m in s and (m - 1) in s and s[m - 1]]
    vol = statistics.pstdev(ch) if len(ch) >= 60 else None
    if d6 is None or d12 is None:
        ph = None
    elif d6 > 0 and d12 < 0:
        ph = "회복"
    elif d6 > 0 and d12 >= 0:
        ph = "과열" if gap is not None and gap > 10 else "확장"
    else:
        ph = "수축"
    pkm = max(s, key=lambda m: s[m])
    return {"last": ym(L), "v": r(v, 3), "d6": r(d6), "d12": r(d12), "gap": r(gap), "dd": r(dd), "pk": ym(pkm), "vol": r(vol, 3), "ph": ph, "n": len(xs)}


def rt_series(o):
    """실거래 ㎡당 중위(월별)를 3개월 이동 중위로 다듬은 대체 가격 계열(지수 미공표 지역)"""
    if not o or "u" not in o:
        return None
    m0 = mi(o["t0"])
    u = o["u"]
    out = {}
    for i in range(2, len(u)):
        w = [x for x in u[i - 2:i + 1] if x]
        if len(w) == 3:
            out[m0 + i] = statistics.median(w)
    done = mi(o["done"])
    return {m: v for m, v in out.items() if m <= done}


def main():
    S = J("rtms/summary.json")
    MAP = J("region/sggmap.json")
    P = (J("rmarket/price_sgg.json") or {}).get("sets", {})
    SU = (J("rmarket/supply_sgg.json") or {}).get("sets", {})
    SUP = (J("rmarket/supply.json") or {}).get("sets", {})
    FI = (J("rmarket/finance.json") or {}).get("sets", {})
    POP = J("pop/pop.json")
    W = J("rtms/auction_wins.json")
    FAC = J("market/fac.json")
    IDX = J("region/index.json")
    R00 = J("region/r/00.json")
    win, prev = S["cmp"]["apt"]["win"], S["cmp"]["apt"]["prev"]
    # 주택담보대출 금리(전국, 최근 달)
    mr = series(FI.get("mrate"), "00") or {}
    mL = max(mr) if mr else None
    mrate = {"v": mr[mL], "t": ym(mL)} if mL is not None else None
    # 전국 종사자 5년 연평균(고용노동부)
    yrs = IDX["years"]["moel"]

    def cagr5(R):
        try:
            emp = R["moel"]["0"][1]
            a, b = emp[yrs.index(2019)], emp[yrs.index(2024)]
            return (math.pow(b / a, 1 / 5) - 1) * 100 if a and b else None
        except (KeyError, ValueError, TypeError, IndexError):
            return None
    nat5 = cagr5(R00)
    # 공매 입찰결과: 주거용 건물, 최근 12개월(개찰일 기준)
    wc = W["cols"] if W else []
    wrows = []
    if W:
        iD, iS, iG, iU, iR = (wc.index(k) for k in ("개찰일", "시도", "시군구", "용도 중분류", "감정가 대비 낙찰가율(%)"))
        last = max(x[iD] for x in W["rows"])
        lm = mi(last[:6])
        wrows = [(x[iS], nz(x[iG]), x[iR]) for x in W["rows"] if x[iU] == "주거용건물" and x[iR] is not None and mi(x[iD][:6]) > lm - 12]
        wwin = [ym(lm - 11), ym(lm)]
    rkosis = {c: v for c, v in MAP["l"].items()}
    global SU_LAST
    SU_LAST = max((ym(max(series(SU["unsold"], k) or {0: 0})) for k in (SU.get("unsold") or {}).get("r", {})), default=None) if SU.get("unsold") else None
    out = {}
    vols = []
    SER = {}
    CX = {}
    for g in S["sgg"]:
        code, name, sido, sd = g["code"], g["name"], g["sido"], g["sd"]
        A = J("rtms/sgg/%s/apt.json.gz" % code)
        R = J("rtms/sgg/%s/apt_rent.json.gz" % code)
        kcs = rkosis.get(code, [])
        kc = kcs[0] if kcs else None
        ksd = "29" if kc == "29" else (MAP["k"][kc]["sd"] if kc in MAP["k"] else None)
        kname = MAP["k"][kc]["n"].split(" ", 1)[1] if kc in MAP["k"] else name
        o = {"n": name, "sido": sido, "kc": kcs, "notes": []}
        if len(kcs) > 1 or (kc in MAP["k"] and MAP["k"][kc]["rel"] != "1"):
            o["notes"].append("통계 지역과 경계가 달라 인구·고용은 " + "·".join(MAP["k"][k]["n"] for k in kcs if k in MAP["k"]) + " 값")
        # ── ②④ 면적대 실거래(최근 12개월·앞 12개월)
        bands = {}
        cmpA = S["cmp"]["apt"]["rows"].get(code)
        cmpR = (S["cmp"].get("apt_rent") or {}).get("rows", {}).get(code)
        for b in ["전체"] + BANDS:
            sa = (A or {}).get("band", {}).get(b) if b != "전체" else cmpA
            ra = (R or {}).get("bandr", {}).get(b) if b != "전체" else cmpR
            if not sa:
                continue
            x = {"s": sa["l"], "sq": sa["q"], "r": ra["l"] if ra else None, "rq": ra["q"] if ra else None}
            sn, sp = sa["l"][0], sa["l"][1]
            if ra:
                nj, dj, _, nw, dw, rw = ra["l"]
                if sp and rw and dw is not None and sp > dw:
                    x["yld"] = rq(rw * 12, sp - dw)
                if sp and dj:
                    x["jr"] = rq(dj, sp, 1)
                q = ra["q"]
                if sa["q"][1] and q[1]:
                    x["jrq"] = rq(q[1], sa["q"][1], 1)
                x["thin"] = (sn or 0) < THIN or (nw or 0) < THIN or (nj or 0) < THIN
            else:
                x["thin"] = True
            bands[b] = x
        o["bands"] = bands
        mb = next((b for b in ["60~85", "~60", "85~102", "전체"] if b in bands and not bands[b]["thin"] and bands[b].get("yld") is not None), None)
        o["mb"] = mb
        # ── 가격·전세 지수(한국부동산원), 없으면 실거래 ㎡당 중위
        # 가격 계열 후보: 구·시군구 지수 → (지수가 10년이 안 되면) 시 전체 지수 → 실거래 ㎡당 중위. 10년 추세를 잴 수 있는 첫 후보를 씀
        cands = []
        if ksd:
            sr = P.get("sale_apt", {}).get("r") or {}
            key, kn = rkey(sr, ksd, name, kname)
            if key:
                cands.append((key, kn or "", "idx"))
            ck = ksd + "_" + kname
            if ck in sr and ck != key:
                part = kc in MAP["k"] and MAP["k"][kc]["rel"] == "part"
                cands.append((ck, ("행정구역 개편 전 옛 " + kname + " 지수") if part else ("구별 지수가 짧아 " + kname + " 전체 지수"), "idx"))
        cands.append((None, "한국부동산원 가격지수가 없거나 짧아 실거래 ㎡당 중위(3개월 이동 중위)로 계산(표본 구성 변화의 영향 있음)", "rt"))
        cyc = jph = None
        o["idx"] = None
        for ck, cn, kind in cands:
            sale = splice(series(P.get("sale_apt"), ck), series(P.get("sale_apt_old"), ck)) if kind == "idx" else rt_series(A)
            ph = phase(sale)
            if ph and (ph["gap"] is not None or (kind == "rt" and cyc is None)):
                cyc = ph
                if kind == "idx":
                    jeon = splice(series(P.get("jeon_apt"), ck), series(P.get("jeon_apt_old"), ck))
                    jph = phase(jeon) if jeon else None
                o["idx"] = {"key": ck, "kind": kind, "note": cn}
                if cn:
                    o["notes"].append(cn)
                break
            if ph and cyc is None:  # 짧아도 6·12개월 방향은 보여 줌(다음 후보가 없을 때)
                cyc = ph
                if kind == "idx":
                    jeon = splice(series(P.get("jeon_apt"), ck), series(P.get("jeon_apt_old"), ck))
                    jph = phase(jeon) if jeon else None
                o["idx"] = {"key": ck, "kind": kind, "note": (cn + " · " if cn else "") + "지수가 10년이 안 돼 추세·변동성은 계산하지 않음"}
        o["cyc"] = cyc
        o["jeon"] = jph
        chosen = o["idx"] or {}
        if chosen.get("kind") == "idx":
            ser_s = splice(series(P.get("sale_apt"), chosen["key"]), series(P.get("sale_apt_old"), chosen["key"]))
            ser_j = splice(series(P.get("jeon_apt"), chosen["key"]), series(P.get("jeon_apt_old"), chosen["key"]))
        else:
            ser_s, ser_j = rt_series(A), None
        if cyc and cyc["vol"] is not None and o["idx"] and o["idx"]["kind"] == "idx":
            vols.append(cyc["vol"])  # 변동성 구간은 같은 종류(가격지수) 지역끼리만 나눔
        # ── ① 공급: 미분양(시군구), 인허가·착공(시도, 월별 누계 → 달마다)
        ukey, un = rkey(SU.get("unsold", {}).get("r"), ksd, name, kname) if ksd else (None, None)
        us = series(SU.get("unsold"), ukey) if ukey else None
        sup = None
        if us:
            L = max(us)
            g12 = [us[m] for m in range(L - 11, L + 1) if m in us]
            sup = {"key": ukey, "note": un or "", "last": ym(L), "u": us[L], "u3": us.get(L - 3), "u12": us.get(L - 12), "mx12": max(g12) if g12 else None}
            if SU_LAST and ym(L) < SU_LAST:
                sup["note"] = (sup["note"] + " · " if sup["note"] else "") + "공표가 %s까지(행정구역 통합 전 지역)" % (ym(L)[:4] + "." + ym(L)[4:])

        def monthly(setk):
            o2 = SUP.get(setk)
            s2 = series(o2, ksd) if o2 and ksd else None
            if not s2:
                return None
            mm = s2  # tools/rmarket/build.py 가 월별 누계를 이미 그달 값으로 바꿔 둠
            L2 = max(mm)
            a = sum(mm.get(m, 0) for m in range(L2 - 11, L2 + 1))
            b = sum(mm.get(m, 0) for m in range(L2 - 23, L2 - 11))
            return {"last": ym(L2), "a": a, "b": b}
        if sup is not None or ksd:
            sup = sup or {}
            sup["permit"] = monthly("permit")
            sup["start"] = monthly("start")
        o["sup"] = sup
        # 화면 그래프용 최근 120개월(가격·전세 계열, 미분양): data/rtms/invest/<코드>.json
        ends = [max(x) for x in (ser_s, us) if x]
        if ends:
            E = max(ends)
            ms = list(range(E - 119, E + 1))
            SER[code] = {"t0": ym(ms[0]), "kind": chosen.get("kind") or "rt", "sale": [r(ser_s.get(m), 3) if ser_s else None for m in ms],
                         "jeon": [r(ser_j.get(m), 3) if ser_j else None for m in ms], "u": [us.get(m) if us else None for m in ms]}
            # 과거 신호(①③⑤를 달마다 같은 규칙으로) + 그 뒤 12개월 가격 변화
            pm = series(SUP.get("permit"), ksd) if SUP.get("permit") and ksd else None
            hs = hist_signals(ser_s, ser_j, us, pm, o["idx"], ms)
            hs["f12"] = [r((ser_s[m + 12] / ser_s[m] - 1) * 100, 2) if ser_s and m in ser_s and (m + 12) in ser_s and ser_s[m] else None for m in ms]
            SER[code]["hs"] = hs
        # ── ⑤ 공매 낙찰가율(주거용 건물, 감정가 대비)
        mine = [x[2] for x in wrows if x[0] == sido and (x[1] == nz(name) or x[1] == nz(kname))]
        sdall = [x[2] for x in wrows if x[0] == sido]
        auc = None
        if W:
            if len(mine) >= THIN:
                auc = {"v": r(statistics.median(mine), 1), "n": len(mine), "lv": "sgg", "win": wwin}
            elif len(sdall) >= THIN:
                auc = {"v": r(statistics.median(sdall), 1), "n": len(sdall), "lv": "sido", "nsgg": len(mine), "win": wwin}
            else:
                auc = {"v": None, "n": len(mine), "lv": None, "win": wwin}
        o["auc"] = auc
        # ── ⑥⑦ 인구·고용(통계 시군구)
        pp = POP["r"].get(kc) if kc else None
        o["pop"] = {"g10": pp.get("g10"), "pop": pp["pop"][-1], "y": POP["meta"]["years"][-1]} if pp else None
        RR = J("region/r/%s.json" % kc) if kc else None
        job = None
        if RR:
            nps = RR.get("nps") or []
            emp = sum(x.get("emp") or 0 for x in nps)
            net = sum((x.get("new") or 0) - (x.get("lost") or 0) for x in nps)
            fn = 0
            if FAC:
                for f in FAC["f"]:
                    if MAP["nm"].get(nz(f[3]) + "|" + nz(f[4])) == kc:
                        fn += 1
            job = {"c5": r(cagr5(RR)), "nat5": r(nat5), "emp": emp, "net": net, "netp": r(net / emp * 100, 3) if emp else None,
                   "fac": (RR.get("factory") or {}).get("n"), "fin": (RR.get("factory") or {}).get("in_complex"), "lfac": fn}
        o["job"] = job
        out[code] = o
        cx = complexes(code, o, win, prev)
        if cx:
            CX[code] = cx
            o["ncx"] = len(cx)
    # 변동성 3분위(전 시군구) → ⑥ 판정
    vs = sorted(vols)
    t1, t2 = (vs[len(vs) // 3], vs[2 * len(vs) // 3]) if len(vs) >= 3 else (None, None)
    for code, o in out.items():
        o["sig"] = signals(o, mrate, t1, t2)
    bt = None
    rows = [(c, v) for c, v in SER.items() if v.get("kind") == "idx" and v.get("hs")]
    if rows:
        allm = {}
        for c, v in rows:
            m0 = mi(v["t0"])
            for i, f in enumerate(v["hs"]["f12"]):
                if f is not None:
                    allm.setdefault(m0 + i, []).append(f)
        avgm = {m: sum(x) / len(x) for m, x in allm.items()}
        bt = {"n_sgg": len(rows), "from": ym(min(avgm)) if avgm else None, "to": ym(max(avgm)) if avgm else None, "g": {}}
        for k in HS_KEYS:
            for lv, cd in HS_CODE.items():
                xs = []
                for c, v in rows:
                    m0 = mi(v["t0"])
                    for i, (sgv, f) in enumerate(zip(v["hs"][k], v["hs"]["f12"])):
                        if sgv == cd and f is not None:
                            xs.append((f, f - avgm[m0 + i]))
                if xs:
                    bt["g"].setdefault(k, {})[lv] = {"n": len(xs), "f": r(sum(x[0] for x in xs) / len(xs), 2), "ex": r(sum(x[1] for x in xs) / len(xs), 2),
                                                     "up": r(sum(1 for x in xs if x[0] > 0) / len(xs) * 100, 1)}
    meta = {"built": datetime.now().strftime("%Y-%m-%d %H:%M"), "win": win, "prev": prev, "bt": bt, "mrate": mrate, "thin": THIN, "vol_t": [r(t1, 3), r(t2, 3)], "rule": RULE,
            "auc_win": wwin if W else None,
            "src": {"rtms": "국토교통부 「아파트 매매·전월세 실거래가」(공공데이터포털)", "idx": "한국부동산원 「전국주택가격동향조사」 아파트 매매·전세가격지수(국가통계포털 DT_30404_C012·C013, 이전 표본 DT_40803_N0001·N0002를 2021년 6월 비율로 이어 붙임)",
                    "sup": "국토교통부 「미분양주택현황」·「주택건설실적통계」(국가통계포털)", "rate": "한국은행 「예금은행 가중평균금리(신규취급액)」 주택담보대출(경제통계시스템 121Y006)",
                    "auc": "한국자산관리공사 「차세대 온비드 물건 입찰결과목록 조회서비스」(공공데이터포털 15157252)", "pop": "행정안전부 「주민등록인구현황」(국가통계포털)",
                    "job": "고용노동부 「사업체노동실태현황」 종사자, 국민연금공단 「가입 사업장 내역」, 한국산업단지공단 등록공장"},
            "note": "분석 도구이며 투자 권유가 아닙니다. 판정 기준은 이 사이트가 정한 참고 기준입니다."}
    od = D / "rtms/invest"
    od.mkdir(parents=True, exist_ok=True)
    for code, v in SER.items():
        (od / (code + ".json")).write_text(json.dumps(v, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for f in od.glob("*.json"):
        if f.stem not in SER:
            f.unlink()
    cd_ = D / "rtms/cx"
    cd_.mkdir(parents=True, exist_ok=True)
    for code, v in CX.items():
        (cd_ / (code + ".json")).write_text(json.dumps({"win": win, "prev": prev, "c": v}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for f in cd_.glob("*.json"):
        if f.stem not in CX:
            f.unlink()
    # 전국 단지 목록(관리자 전용 화면이 정렬해 보여 줌): 단지마다 매매 거래가 가장 많은 면적대, 그 면적대 매매 THIN 건 이상만
    rank = []
    for code, cx in CX.items():
        for sid, x in cx.items():
            bs = [(bk, e) for bk, e in x["b"].items() if bk != "전체" and e.get("s") and not e["ts"]]
            if not bs:
                continue
            bk, e = max(bs, key=lambda z: (z[1]["s"][0], z[0]))
            rank.append([code, sid, x["nm"], x["by"], bk, e["s"][0], e["s"][1], e.get("chg"), e.get("jr"), None if e["tj"] else 1, e.get("yld"), None if e["tw"] else 1, x.get("dd")])
    (D / "rtms/cx_rank.json").write_text(json.dumps({"win": win, "cols": ["시군구", "단지", "단지명", "건축연도", "면적대", "매매 건수", "매매 중위(만 원)", "앞 12개월 대비(%)", "전세가율(%)", "전세 표본 충분", "임대수익률(%)", "월세 표본 충분", "㎡당 고점 대비(%)"],
                                                     "rows": rank}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (D / "rtms/invest.json").write_text(json.dumps({"meta": meta, "s": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    cnt = {}
    for o in out.values():
        for k, v in o["sig"].items():
            cnt.setdefault(k, {}).setdefault(v[0], 0)
            cnt[k][v[0]] += 1
    print("재테크 점검: 시군구 %d곳 · 신호 %s" % (len(out), json.dumps(cnt, ensure_ascii=False)))


def complexes(code, o, win, prev):
    """단지별 점검(data/rtms/sgg/<코드>/cx_apt·cx_apt_rent — scripts/build_rtms.py complexes) → 면적대별 매매·전세·월세, 전세가율, 임대수익률, 앞 12개월 대비, ㎡당 고점 대비"""
    SA = J("rtms/sgg/%s/cx_apt.json.gz" % code) or {}
    RA = J("rtms/sgg/%s/cx_apt_rent.json.gz" % code) or {}
    out = {}
    for sid in sorted(set(SA) | set(RA)):
        sa, ra = SA.get(sid) or {}, RA.get(sid) or {}
        x = {"nm": sa.get("nm") or ra.get("nm"), "by": sa.get("by") or ra.get("by"), "b": {}}
        for bk in ["전체"] + BANDS:
            s2, r2 = (sa.get("b") or {}).get(bk), (ra.get("b") or {}).get(bk)
            if not s2 and not r2:
                continue
            e = {}
            if s2:
                e["s"], e["sq"] = s2[0], s2[1]
                if s2[0][1] and s2[1][1]:
                    e["chg"] = rq(s2[0][1], s2[1][1], 1, True)
            if r2:
                e["r"], e["rq"] = r2[0], r2[1]
            sp = s2[0][1] if s2 else None
            if r2 and sp:
                nj, dj, _, nw, dw, rw = r2[0]
                if dj:
                    e["jr"] = rq(dj, sp, 1)
                if rw and dw is not None and sp > dw:
                    e["yld"] = rq(rw * 12, sp - dw)
            e["ts"] = (s2[0][0] if s2 else 0) < THIN
            e["tj"] = (r2[0][0] if r2 else 0) < THIN
            e["tw"] = (r2[0][3] if r2 else 0) < THIN
            rb = (o["bands"] or {}).get(bk) or {}
            e["reg"] = [rb.get("yld"), rb.get("jr"), rb["s"][1] if rb.get("s") else None]
            x["b"][bk] = e
        yy = [y for y in (sa.get("y") or []) if y[1] >= 3 and y[3]]
        cur = ((sa.get("b") or {}).get("전체") or [[0, None, None]])[0]
        if yy and cur[2]:
            pk = max(yy, key=lambda y: y[3])
            x["pk"] = [pk[0], pk[3]]
            x["dd"] = rq(cur[2], pk[3], 1, True)
        out[sid] = x
    return out


SU_LAST = None
HS_KEYS = ("sup", "cyc", "val")  # 과거 달마다 다시 매길 수 있는 관점(월별 계열이 있는 것). ②④⑥⑦은 면적대 실거래·연간 통계라 과거 월별 판정을 하지 않음
HS_CODE = {"긍정": 1, "중립": 0, "주의": -1}


def hist_signals(ser_s, ser_j, us, pmon, idx, ms):
    """ms(달 번호 목록)마다 지금과 같은 규칙(signals)으로 ①③⑤를 다시 매김. 그달까지의 자료만 씀"""
    out = {k: [] for k in HS_KEYS}
    for m in ms:
        sup = None
        if us and m in us:
            g12 = [us[x] for x in range(m - 11, m + 1) if x in us]
            sup = {"u": us[m], "u3": us.get(m - 3), "u12": us.get(m - 12), "mx12": max(g12) if g12 else None}
            if pmon:
                if any(x in pmon for x in range(m - 11, m + 1)):
                    sup["permit"] = {"a": sum(pmon.get(x, 0) for x in range(m - 11, m + 1)), "b": sum(pmon.get(x, 0) for x in range(m - 23, m - 11))}
        cut_s = {k: v for k, v in (ser_s or {}).items() if k <= m}
        cut_j = {k: v for k, v in (ser_j or {}).items() if k <= m}
        cyc = phase(cut_s) if cut_s and m in cut_s else None
        jph = phase(cut_j) if cut_j and m in cut_j else None
        o = {"sup": sup, "bands": {}, "mb": None, "cyc": cyc, "jeon": jph, "pop": None, "job": None, "idx": idx}
        sg = signals(o, None, None, None)
        for k in HS_KEYS:
            out[k].append(HS_CODE.get(sg[k][0]))
    return out


def signals(o, mrate, t1, t2):
    sg = {}
    s = o["sup"]
    if not s or s.get("u") is None:
        sg["sup"] = ["자료 없음", "미분양 자료가 없습니다"]
    else:
        u, u3, u12, mx = s["u"], s.get("u3"), s.get("u12"), s.get("mx12")
        pm = s.get("permit") or {}
        pdown = pm.get("a") is not None and pm.get("b") and pm["a"] < pm["b"]
        if u3 is not None and u12 is not None and u > u3 and u > u12:
            sg["sup"] = ["주의", "미분양이 3개월 전·12개월 전보다 많음"]
        elif u3 is not None and u12 is not None and mx is not None and mx > u12 and u < u3 and pdown:
            sg["sup"] = ["긍정", "미분양이 쌓였다가 최근 3개월 줄고 시도 인허가 감소"]
        else:
            sg["sup"] = ["중립", "미분양 없음" if u == 0 else "뚜렷한 방향 없음"]
    b = o["bands"].get(o["mb"]) if o["mb"] else None
    if not b or b.get("yld") is None or not mrate:
        sg["cash"] = ["자료 없음", "같은 면적대 매매·월세 거래가 각 %d건 이상인 면적대가 없습니다" % THIN]
    else:
        sp = b["yld"] - mrate["v"]
        sg["cash"] = ["긍정" if sp >= 1 else "주의" if sp < 0 else "중립", "스프레드 %+.2f%%p(%s)" % (sp, o["mb"])]
    c = o["cyc"]
    if not c or not c.get("ph"):
        sg["cyc"] = ["자료 없음", "가격 자료가 짧습니다"]
    else:
        sg["cyc"] = [{"회복": "긍정", "확장": "중립", "과열": "주의", "수축": "중립"}[c["ph"]], c["ph"] + "(참고)"]
    mbk = o["mb"] or next((k for k in ["60~85", "~60", "전체"] if k in o["bands"]), None)
    bb = o["bands"].get(mbk) if mbk else None
    if not bb or bb.get("jr") is None or bb.get("jrq") is None or bb.get("thin"):
        sg["mkt"] = ["자료 없음", "같은 면적대 전세·매매 거래가 부족합니다"]
    else:
        dj = bb["jr"] - bb["jrq"]
        du = (s["u"] - s["u12"]) if s and s.get("u") is not None and s.get("u12") is not None else None
        if dj > 0 and (du is None or du <= 0):
            sg["mkt"] = ["긍정", "전세가율 %+.1f%%p, 미분양 %s" % (dj, "감소·없음" if du is not None else "자료 없음")]
        elif dj < 0 and du is not None and du > 0:
            sg["mkt"] = ["주의", "전세가율 %+.1f%%p, 미분양 증가" % dj]
        else:
            sg["mkt"] = ["중립", "전세가율 %+.1f%%p" % dj]
    j = o["jeon"]
    if not c:
        sg["val"] = ["자료 없음", "가격 자료가 없습니다"]
    elif c["dd"] <= -10 and j and j["dd"] >= -5:
        sg["val"] = ["긍정", "매매 고점 대비 %.1f%%, 전세 %.1f%%" % (c["dd"], j["dd"])]
    else:
        sg["val"] = ["중립", "매매 고점 대비 %.1f%%" % c["dd"] + (", 전세 %.1f%%" % j["dd"] if j else "")]
    p = o["pop"]
    vol = c["vol"] if c and o["idx"] and o["idx"].get("kind") == "idx" else None
    if not p or p.get("g10") is None:
        sg["hold"] = ["자료 없음", "인구 자료가 없습니다"]
    elif vol is None or t1 is None:  # 가격지수가 없거나 짧으면 인구만으로
        sg["hold"] = ["주의" if p["g10"] <= -5 else "중립", "10년 인구 %+.1f%%(가격 변동성은 지수 자료가 없어 빼고 판정)" % p["g10"]]
    elif p["g10"] <= -5 or vol >= t2:
        sg["hold"] = ["주의", "10년 인구 %+.1f%%, 변동성 %s" % (p["g10"], "상위 3분의 1" if vol >= t2 else "보통 이하")]
    elif p["g10"] > 0 and vol <= t1:
        sg["hold"] = ["긍정", "10년 인구 %+.1f%%, 변동성 하위 3분의 1" % p["g10"]]
    else:
        sg["hold"] = ["중립", "10년 인구 %+.1f%%" % p["g10"]]
    jb = o["job"]
    if not jb or jb.get("c5") is None or jb.get("netp") is None:
        sg["job"] = ["자료 없음", "종사자·국민연금 자료가 없습니다"]
    elif jb["c5"] > (jb["nat5"] or 0) and jb["netp"] > 0:
        sg["job"] = ["긍정", "종사자 연 %+.2f%%(전국 %+.2f%%), 국민연금 순증" % (jb["c5"], jb["nat5"])]
    elif jb["c5"] < 0 and jb["netp"] < 0:
        sg["job"] = ["주의", "종사자 연 %+.2f%%, 국민연금 순감" % jb["c5"]]
    else:
        sg["job"] = ["중립", "종사자 연 %+.2f%%(전국 %+.2f%%)" % (jb["c5"], jb["nat5"])]
    return sg


if __name__ == "__main__":
    main()
