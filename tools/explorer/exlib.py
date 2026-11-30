"""데이터 탐색기 독립 재계산(검증용): 화면(assets/explorer.js)과 따로 같은 규칙을 파이썬으로 다시 짠 것

data/explorer/catalog.json 의 read(원 파일 경로와 읽는 방법)대로 원 파일을 직접 읽고,
assets/site.js GBQ.agg 와 같은 방법으로 분기·반기·연으로 묶은 뒤, 기간을 자르고 값 변환(1년 전 대비·지수·누적·구성비)을 해서
그래프 읽기 문장과 CSV 를 처음부터 다시 만든다. tools/explorer/verify.py 와 tools/check/verify_readings.py 가 쓴다.
"""
import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
C = json.loads((ROOT / "data/explorer/catalog.json").read_text(encoding="utf-8"))
BY = {}
for _d in C["ds"]:
    if isinstance(_d["mem"], str):
        _d["mem"] = C["mems"][_d["mem"][1:]]
    BY[_d["id"]] = _d
KSN = json.loads((ROOT / C["ksic"]).read_text(encoding="utf-8"))
_FILES = {}
UO = "MQHY"
PER = {"M": 12, "Q": 4, "H": 2, "Y": 1}
UM = {"M": 1, "Q": 3, "H": 6, "Y": 12}
UN = {"M": "월", "Q": "분기", "H": "반기", "Y": "연"}
XN = {"raw": "원값", "yoy": "1년 전 대비", "idx": "지수(기준=100)", "cum": "누적", "share": "구성비"}
RULEN = {"sum": "합계", "end": "기말 값", "avg": "평균", "cum": "누적 변동률", "wavg": "가중 평균", "yoy": "1년 전 대비", "none": "묶지 않음(월만)"}
SIDO17 = ["11", "21", "22", "23", "24", "25", "26", "29", "31", "32", "33", "34", "35", "36", "37", "38", "39"]


def J(p):
    if p not in _FILES:
        _FILES[p] = json.loads((ROOT / p).read_text(encoding="utf-8"))
    return _FILES[p]


# ───── 숫자(화면과 같은 반올림·꼴) ─────
def isnum(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def cl(v):
    return None if v is None else math.floor(v * 1e9 + 0.5) / 1e9


def rd(x, d=0):
    p = 10.0 ** d
    a = math.floor(abs(x) * p + 1e-9 + 0.5) / p
    return -a if x < 0 else a


def fmt(x, d=0):
    if x is None or not isnum(x):
        return "–"
    r = rd(x, d)
    s = ("{:,.%df}" % d).format(r)
    if s.startswith("-"):
        s = "−" + s[1:]
    if re.match(r"^−0(\.0+)?$", s):
        s = s[1:]
    return s


def sfx(u):
    u = str(u or "")
    if not u or re.search(r"=|^지수$", u):
        return ""
    if u in ("연%", "연 %"):
        return "%"
    if u == "천불":
        return "천 달러"
    if u == "십억원":
        return "십억 원"
    return u


def ukey(u):
    return sfx(u) or str(u or "")


def vt(v, s):
    return fmt(v, s["d"]) + s["sfx"]


def js_num(x):
    """자바스크립트 String(number) 꼴(정수는 소수점 없이, 지수 표기 없이)"""
    if x == 0:
        return "0"
    if float(x).is_integer() and abs(x) < 1e21:
        return str(int(x))
    s = repr(float(x))
    if "e" in s or "E" in s:
        from decimal import Decimal
        s = format(Decimal(s), "f")
    return s


# ───── 시점 키 ─────
def m_add(t, k):
    y, m = int(t[:4]), int(t[4:6]) - 1 + k
    y += m // 12
    m = m % 12 + 1
    return "%d%02d" % (y, m)


def k_parse(k):
    k = str(k)
    m = re.match(r"^(\d{4})(\d{2})$", k)
    if m:
        return int(m.group(1)), int(m.group(2)), "M"
    m = re.match(r"^(\d{4})Q(\d)$", k)
    if m:
        return int(m.group(1)), int(m.group(2)), "Q"
    m = re.match(r"^(\d{4})H(\d)$", k)
    if m:
        return int(m.group(1)), int(m.group(2)), "H"
    m = re.match(r"^(\d{4})$", k)
    if m:
        return int(m.group(1)), 1, "Y"
    return None


def k_ord(k):
    p = k_parse(k)
    return p[0] * PER[p[2]] + p[1] - 1 if p else 0


def k_lab(k):
    p = k_parse(k)
    if not p:
        return str(k)
    y, q, f = p
    return "%d년 %d월" % (y, q) if f == "M" else "%d년 %d분기" % (y, q) if f == "Q" else "%d년 %s" % (y, "상반기" if q == 1 else "하반기") if f == "H" else "%d년" % y


# ───── 원 파일 읽기(목록의 read 대로) ─────
def unpack(t0, arr, step, cut=None):
    t, v = [], []
    for i, x in enumerate(arr):
        k = m_add(t0, i * step)
        if cut and k > cut:
            break
        if x is not None and isnum(x):
            t.append(k)
            v.append(float(x))
    return {"t": t, "v": v}


def tv(ts, vs):
    t, v = [], []
    for k, x in zip(ts, vs):
        if x is not None and isnum(x):
            t.append(str(k))
            v.append(float(x))
    return {"t": t, "v": v}


def read(ds, m, b):
    r = ds["read"]
    t = r["t"]
    try:
        if t == "econ_nat":
            s = J(r["f"])["nat"].get(r["k"])
            return tv(s["t"], s["v"]) if s else None
        if t == "econ_reg":
            g = J(r["f"])[r.get("g") or "reg"][r["k"]]
            s = g["regions"].get(r["m"][m])
            return tv(s["t"], s["v"]) if s else None
        if t == "cpi":
            a = J(r["f"])["s"].get(r["k"], {}).get(r["m"][m])
            return unpack(a[0], a[1:], 1) if a else None
        if t == "rm":
            sg = bool(re.match(r"^[gc]:", m))
            d = J(r["fs"] if sg else r["f"])
            s = d["sets"].get(r["k"])
            a = s and s["r"].get((m[2:] if sg else m).replace("／", "/"))
            return unpack(s["t0"], a, 3 if s["p"] == "Q" else 1) if a else None
        if t == "rt":
            if m in r["m"]:
                a = J(r["f"])["tot"].get(r["ty"], {}).get(r["m"][m])
                return unpack(r["t0"], a[r["k"]], 1, r["e"]) if a and a.get(r["k"]) else None
            d = J(r["fs"].replace("{c}", m[1:]))
            return unpack(d["t0"], d[r["k"]], 1, r["e"]) if d.get(r["k"]) else None
        if t == "reg":
            d = J(r["f"].replace("{r}", m))
            blk = (d.get("long") or {}).get(r["s"][5:]) if r["s"].startswith("long.") else d.get(r["s"])
            row = blk and blk.get(b) and blk[b][r["i"]]
            return tv(r["y"], row) if row else None
        if t == "trade":
            d = J(r["f"].replace("{r}", m))
            hs = (d.get("trade") or {}).get("hs")
            if not hs:
                return None
            if b != "T":
                return tv(r["y"], hs[b][r["i"]]) if b in hs else None
            out = []
            for j in range(len(r["y"])):
                vals = [hs[h][r["i"]][j] for h in hs]
                out.append(None if any(x is None for x in vals) else sum(vals))
            return tv(r["y"], out)
        if t == "nps":
            o = (J(r["f"].replace("{r}", m)).get("nps") or [None])[0]
            return tv([r["p"]], [o[r["k"]]]) if o and o.get(r["k"]) is not None else None
        if t == "fac":
            o = J(r["f"].replace("{r}", m)).get("factory")
            return tv([r["p"]], [o[r["k"]]]) if o and o.get(r["k"]) is not None else None
        if t == "pop":
            o = J(r["f"])["r"].get(m)
            return tv(r["y"], o[r["k"]]) if o and o.get(r["k"]) else None
        if t == "pop1":
            o = J(r["f"])["r"].get(m)
            return tv([r["p"]], [o[r["k"]]]) if o and o.get(r["k"]) is not None else None
        if t == "sh_by":
            o = J(r["f"])[r["g"]]["by"].get(r["m"][m])
            return tv([r["p"]], [o[r["k"]]]) if o and o.get(r["k"]) is not None else None
        if t == "labco":
            L = J(r["f"])["labco"]
            z = None
            if m.startswith("z:"):
                z = next((x for x in L["zones"] if x["z"] == m[2:]), None)
                if not z:
                    return None
            vals = []
            for y in r["y"]:
                o = L["years"].get(y) or {}
                vals.append((z["y"].get(y) or 0) if z else (o.get("광역") or 0) + (o.get("강소") or 0) if m == "all" else (o.get(m) or 0))
            return tv(r["y"], vals)
        if t == "tbl":
            rows = J(r["f"])[r["g"]]["rows"]
            return tv([x[0] for x in rows], [x[r["c"]] for x in rows])
        if t == "uni":
            rows = [x for x in J(r["f"])["uni"]["rows"] if x[1] == ds["mi"][m]]
            return tv([x[0] for x in rows], [x[r["c"]] for x in rows]) if rows else None
        if t == "auc_m":
            A = J(r["f"])["m"]
            rows = A["total"] if m == "00" else A["v"].get(r["m"][m])
            if not rows:
                return None
            o = tv(A["months"], [x[r["c"]] if x else None for x in rows])
            if r.get("w") is not None:
                w = tv(A["months"], [x[r["w"]] if x else None for x in rows])
                o["wt"], o["wv"] = w["t"], w["v"]
            return o
        if t == "auc_y":
            g = J(r["f"])[r["g"]]
            rows = g["v"].get(r["m"][m])
            return tv(g["years"], [x[r["c"]] if x else None for x in rows]) if rows else None
        if t == "auc_b":
            g = J(r["f"])["bidder_m"]
            i = int(m[2:])
            return tv(g["months"], [x[i] if x else None for x in g["v"]])
    except FileNotFoundError:
        return None
    return None


# ───── GBQ.agg(assets/site.js) 와 같은 묶기 ─────
def _kp(k, nat):
    k = str(k)
    m = re.match(r"^(\d{4})(\d{2})$", k)
    if m:
        mo = int(m.group(2))
        return int(m.group(1)), (math.ceil(mo / 3) if nat == "Q" else ((1 if mo <= 6 else 2) if nat == "H" else mo))
    m = re.match(r"^(\d{4})\.?[Qq](\d)$", k) or re.match(r"^(\d{4})\.?[Hh](\d)$", k)
    if m:
        return int(m.group(1)), int(m.group(2))
    m = re.match(r"^(\d{4})$", k)
    if m:
        return int(m.group(1)), 1
    return None


def _p_of(e, u):
    return e if u == "M" else math.ceil(e / 3) if u == "Q" else (1 if e <= 6 else 2) if u == "H" else 1


def _slots(q, u, nat):
    a, b = UM[u] * (q - 1) + 1, UM[u] * q
    return [s for s in range(1, 12 // UM[nat] + 1) if a <= s * UM[nat] <= b]


def _pkey(y, q, u):
    return "%d%02d" % (y, q) if u == "M" else "%dQ%d" % (y, q) if u == "Q" else "%dH%d" % (y, q) if u == "H" else str(y)


def _tot(a):
    s = 0
    for x in a:
        s = s + x
    return s


def _rv(rule, a):
    if not a:
        return None
    if rule == "sum":
        return _tot(a)
    if rule == "end":
        return a[-1]
    if rule == "cum":
        f = 1
        for x in a:
            f = f * (1 + x / 100)
        return (f - 1) * 100
    return _tot(a) / len(a)


def agg(s, nat, u, rule, base=None, br="avg"):
    M, B = {}, {}
    for k, x in zip(s["t"], s["v"]):
        p = _kp(k, nat)
        if p and x is not None and isnum(x):
            M[p[0] * 100 + p[1]] = float(x)
    if base:
        for k, x in zip(base["t"], base["v"]):
            p = _kp(k, nat)
            if p and x is not None and isnum(x):
                B[p[0] * 100 + p[1]] = float(x)

    def pick(mp, y, sl):
        out = []
        for x in sl:
            if y * 100 + x not in mp:
                return None
            out.append(mp[y * 100 + x])
        return out

    def val(y, sl, q):
        if not sl:
            return None
        if rule == "yoy":
            c, p = pick(B, y, sl), pick(B, y - 1, sl)
            if not c or not p:
                return None
            pv = _rv(br, p)
            return (_rv(br, c) / pv - 1) * 100 if pv else None
        if rule == "wavg":
            nu = de = 0
            for x in sl:
                k = y * 100 + x
                if k not in M:
                    return None
                if k in B and M[k] > 0:
                    nu = nu + B[k] * M[k]
                    de = de + M[k]
            return nu / de if de else None
        a = pick(M, y, sl)
        return _rv(rule, a) if a else None

    G, order = {}, []
    for i in sorted(M):
        y, sl = divmod(i, 100)
        q = _p_of(sl * UM[nat], u)
        gk = y * 100 + q
        if gk not in G:
            G[gk] = (y, q, [])
            order.append(gk)
        G[gk][2].append(sl)
    out = {"t": [], "v": [], "full": [], "py": [], "lab": []}
    for gk in order:
        y, q, sl = G[gk]
        full = len(sl) >= len(_slots(q, u, nat))
        v = cl(val(y, sl, q))
        if v is None:
            continue
        out["t"].append(_pkey(y, q, u))
        out["v"].append(v)
        out["full"].append(full)
        out["py"].append(cl(val(y - 1, sl, q)))
        out["lab"].append(_plab(y, q, u) + ("" if full else "(" + _sl_txt(sl, nat, rule == "end" or (rule in ("yoy",) and br == "end")) + ")"))
    return out


def _plab(y, q, u):
    return "%d년 %d월" % (y, q) if u == "M" else "%d년 %d분기" % (y, q) if u == "Q" else "%d년 %s" % (y, "상반기" if q == 1 else "하반기") if u == "H" else "%d년" % y


def _sl_txt(sl, nat, end):
    w = "분기" if nat == "Q" else "반기" if nat == "H" else "월"
    a, b = sl[0], sl[-1]
    if nat == "H":
        return ("상반기" if b == 1 else "하반기") + (" 말" if end else "")
    if end:
        return "%d%s 말" % (b, w)
    return "%d%s" % (a, w) if a == b else ("%d~%d%s" % (a, b, w) if len(sl) == b - a + 1 else "·".join(str(x) for x in sl) + w)


# ───── 이름 ─────
def mem_lab(ds, m):
    if ds.get("dim"):
        return ds["mi"].get(m, m)
    g = C["geo"].get(m)
    return g[0] if g else m


def mem_short(ds, m):
    if ds.get("dim"):
        return ds["mi"].get(m, m)
    g = C["geo"].get(m)
    if not g:
        return m
    if g[1] <= 1:
        return g[3] or g[0]
    if g[1] == 2 and re.match(r"^\d{5}$", m):
        p = C["geo"].get(g[2])
        return ((p[3] or p[0]) + " " if p else "") + g[0]
    return g[0]


def nat_only(ds):
    return not ds.get("dim") and len(ds["mem"]) == 1 and ds["mem"][0] == "00"


def sub_lab(ds, b):
    if not ds.get("sub") or b is None or b == "":
        return ""
    if ds["sub"] == "hs":
        return "전체 품목(HS 합계)" if b == "T" else "HS " + b + " " + (C["hs"].get(b) or "")
    if b == "0":
        return "전체 산업"
    n = KSN.get(b)
    return n if re.match(r"^[A-Z]$", b) and n else (n or "업종") + "(" + b + ")"


def s_name(sp):
    ds = BY[sp["d"]]
    parts = []
    if not nat_only(ds):
        parts.append(mem_short(ds, sp["m"]))
    sl = sub_lab(ds, sp["b"])
    if sl:
        parts.append(sl)
    parts.append(ds["nm"])
    return " · ".join(parts)


def s_short(sp, specs):
    ds = BY[sp["d"]]

    def same(f):
        return all(f(o) == f(sp) for o in specs)
    parts = []
    if not nat_only(ds) and not same(lambda o: o["m"]):
        parts.append(mem_short(ds, sp["m"]))
    if ds.get("sub") and not same(lambda o: o["b"]):
        parts.append(re.sub(r"\([^)]*\)$", "", sub_lab(ds, sp["b"]), count=1))
    if not same(lambda o: o["d"]) or not parts:
        parts.append(re.sub(r"\(.*\)$", "", ds["nm"], count=1))
    return " ".join(parts)


def src_line(specs):
    seen, out = set(), []
    for sp in specs:
        ds = BY[sp["d"]]
        k = ds["org"] + "|" + ds["stat"]
        if k not in seen:
            seen.add(k)
            out.append(ds["org"] + " " + ds["stat"])
    return "자료: " + ", ".join(out)


def title_of(specs):
    if len(specs) == 1:
        return s_name(specs[0])
    ds0 = BY[specs[0]["d"]]
    sameD = all(sp["d"] == specs[0]["d"] for sp in specs)
    sameB = all((sp["b"] or "") == (specs[0]["b"] or "") for sp in specs)
    sameM = all(sp["m"] == specs[0]["m"] for sp in specs)

    def few(L, j):
        return j.join(L) if len(L) <= 3 else j.join(L[:2]) + " 등 " + str(len(L)) + "개"
    strip = lambda x: re.sub(r"\([^)]*\)$", "", x, count=1)  # noqa: E731
    if sameD and sameB:
        return (sub_lab(ds0, specs[0]["b"]) + " " if ds0.get("sub") else "") + ds0["nm"] + ": " + few([mem_short(ds0, sp["m"]) for sp in specs], "·")
    if sameD and sameM:
        return ("" if nat_only(ds0) else mem_short(ds0, specs[0]["m"]) + " ") + ds0["nm"] + ": " + few([strip(sub_lab(ds0, sp["b"])) for sp in specs], "·")
    if sameM and not nat_only(ds0):
        return mem_short(ds0, specs[0]["m"]) + ": " + few([(strip(sub_lab(BY[sp["d"]], sp["b"])) + " " if BY[sp["d"]].get("sub") else "") + BY[sp["d"]]["nm"] for sp in specs], ", ")
    names = [s_name(sp) for sp in specs]
    return ", ".join(names) if len(names) <= 2 else names[0] + " 외 " + str(len(names) - 1) + "개 계열"


# ───── 계산 ─────
def can_idx(ds):
    return ds["k"] in ("amount", "price")


def can_cum(ds):
    return ds["rule"] in ("sum", "cum")


def can_share(specs):
    u = BY[specs[0]["d"]]["u"] if specs else ""
    return all(BY[sp["d"]]["k"] == "amount" and BY[sp["d"]]["u"] == u and BY[sp["d"]]["rule"] in ("sum", "end") for sp in specs)


def share_mode(specs):
    return "tot" if all(BY[sp["d"]].get("sub") for sp in specs) else "sel"


def x_ok(x, specs):
    if not specs:
        return False
    if x in ("yoy", "idx", "cum") and all(BY[sp["d"]]["p"][0] == BY[sp["d"]]["p"][1] for sp in specs):
        return False
    if x == "idx":
        return all(can_idx(BY[sp["d"]]) for sp in specs)
    if x == "cum":
        return all(can_cum(BY[sp["d"]]) for sp in specs)
    if x == "share":
        return can_share(specs) and (share_mode(specs) == "tot" or len(specs) >= 2)
    return True


def units_of(specs):
    mx = max(UO.index(BY[sp["d"]]["f"]) for sp in specs)
    if any(BY[sp["d"]]["rule"] == "none" for sp in specs) or all(BY[sp["d"]]["p"][0] == BY[sp["d"]]["p"][1] for sp in specs):
        return [UO[mx]]
    return list(UO[mx:])


def unit_of(specs, u):
    L = units_of(specs)
    return u if u in L else L[0]


def agg_one(ds, raw, U):
    rule = "end" if ds["rule"] == "none" else ds["rule"]
    if rule == "yoy":
        A = agg(raw, ds["f"], U, rule, base=raw, br=ds.get("br") or "avg")
    elif rule == "wavg":
        A = agg({"t": raw.get("wt") or [], "v": raw.get("wv") or []}, ds["f"], U, rule, base={"t": raw["t"], "v": raw["v"]})
    else:
        A = agg(raw, ds["f"], U, rule)
    out = {"k": [], "v": [], "py": [], "drop": []}
    for i in range(len(A["t"])):
        if U != ds["f"] and not A["full"][i]:
            out["drop"].append(A["lab"][i])
            continue
        out["k"].append(A["t"][i])
        out["v"].append(A["v"][i])
        out["py"].append(A["py"][i])
    return out


def range_of(K, p):
    n = len(K)
    if not n:
        return [0, -1]
    p = p or ""
    m = re.match(r"^p(\d+)$", p)
    ab = str(p).split("-")
    if m:
        v = int(m.group(1))
        return [max(0, n - v), n - 1] if v else [0, n - 1]
    if len(ab) == 2 and ab[0] in K and ab[1] in K:
        a, b = K.index(ab[0]), K.index(ab[1])
        return [a, b] if a <= b else [b, a]
    if len(ab) == 2 and ab[0] and ab[1]:
        i0 = i1 = -1
        for i, k in enumerate(K):
            if k >= ab[0] and i0 < 0:
                i0 = i
            if k <= ab[1]:
                i1 = i
        if i0 >= 0 and i1 >= i0:
            return [i0, i1]
    return [0, n - 1]


def def_per(U):
    return "p120" if U == "M" else "p40" if U == "Q" else "p20" if U == "H" else "p0"


def xform(x, ser, ds, ks, base, den):
    mp = {k: i for i, k in enumerate(ser["k"])}
    inr = set(ks)
    out = {}
    if x == "raw":
        for i, k in enumerate(ser["k"]):
            if k in inr:
                out[k] = ser["v"][i]
    elif x == "yoy":
        for i, k in enumerate(ser["k"]):
            if k not in inr:
                continue
            a, p = ser["v"][i], ser["py"][i]
            if p is None:
                continue
            if ds["k"] in ("amount", "price"):
                if p > 0 and a >= 0:
                    out[k] = cl((a / p - 1) * 100)
            else:
                out[k] = cl(a - p)
    elif x == "idx":
        bi = mp.get(base)
        bv = None if bi is None else ser["v"][bi]
        if bv is not None and bv > 0:
            for i, k in enumerate(ser["k"]):
                if k in inr:
                    out[k] = cl(ser["v"][i] / bv * 100)
    elif x == "cum":
        acc, prev, dead = None, None, False
        for k in ks:
            if dead:
                break
            i = mp.get(k)
            if i is None:
                if acc is not None:
                    dead = True
                continue
            if prev is not None and k_ord(k) != k_ord(prev) + 1:
                dead = True
                continue
            v = ser["v"][i]
            if ds["rule"] == "cum":
                acc = (1 if acc is None else acc) * (1 + v / 100)
                out[k] = cl((acc - 1) * 100)
            else:
                acc = (0 if acc is None else acc) + v
                out[k] = cl(acc)
            prev = k
    elif x == "share":
        for i, k in enumerate(ser["k"]):
            if k not in inr:
                continue
            dv = den.get(k) if den else None
            if dv is not None and dv > 0:
                out[k] = cl(ser["v"][i] / dv * 100)
    return out


def disp_meta(x, ds):
    u = "%" if ds["rule"] == "yoy" else ds["u"]
    s0 = sfx(u)
    if x == "yoy":
        if ds["k"] in ("amount", "price"):
            return {"u": "%", "sfx": "%", "d": 1, "kind": "rate", "what": "1년 전 대비 증감률"}
        uu = "%p" if s0 == "%" else (s0 or "p")
        return {"u": uu, "sfx": uu, "d": ds["d"], "kind": "signed" if ds["k"] == "signed" else "rate", "what": "1년 전 대비 증감"}
    if x == "idx":
        return {"u": "지수", "sfx": "", "d": 1, "kind": "index", "what": "지수"}
    if x == "share":
        return {"u": "%", "sfx": "%", "d": 1, "kind": "rate", "what": "구성비"}
    if x == "cum":
        return {"u": "%", "sfx": "%", "d": ds["d"], "kind": "rate", "what": "누적 변동률"} if ds["rule"] == "cum" else {"u": u, "sfx": s0, "d": ds["d"], "kind": "amount", "what": "누적 합계"}
    kind = "amount" if ds["k"] == "amount" else "price" if ds["k"] == "price" else "signed" if ds["k"] == "signed" else "rate"
    return {"u": u, "sfx": s0, "d": ds["d"], "kind": kind, "what": ""}


def compute(specs, raws, U, p, x, k="", strict=False, tots=None):
    notes, rows = [], []
    for sp, raw in zip(specs, raws):
        ds = BY[sp["d"]]
        if not raw or not raw["t"]:
            rows.append({"sp": sp, "ds": ds, "A": None})
            continue
        A = agg_one(ds, raw, U)
        if A["drop"]:
            notes.append(s_name(sp) + ": 일부 달만 있는 " + ", ".join(A["drop"]) + "은 " + UN[U] + " 단위 값에서 뺌")
        rows.append({"sp": sp, "ds": ds, "A": A})
    K = sorted({kk for r in rows if r["A"] for kk in r["A"]["k"]})
    R = range_of(K, p or def_per(U))
    KR = K[R[0]:R[1] + 1]
    if not x_ok(x, specs):
        x = "raw"
    metas = [disp_meta(x, r["ds"]) for r in rows]
    forced = multi = False
    uk = {ukey(m["u"]) for m, r in zip(metas, rows) if r["A"]}
    if len(uk) > 1:
        if x == "raw" and x_ok("idx", specs):
            x = "idx"
            forced = True
            metas = [disp_meta(x, r["ds"]) for r in rows]
        else:
            multi = True
    base = None
    if x == "idx":
        def ok_all(kk):
            return all((not r["A"]) or kk in r["A"]["k"] for r in rows)
        base = k
        if strict:
            pass
        elif not base or base not in KR or not ok_all(base):
            base = next((kk for kk in KR if ok_all(kk)), None)
        if not base and not strict:
            notes.append("고른 기간에 모든 계열 값이 함께 있는 시점이 없어 지수로 바꾸지 못함")
    den = None
    smode = share_mode(specs) if x == "share" else None
    if x == "share" and smode == "sel":
        den = {}
        for kk in KR:
            s, ok = 0, True
            for r in rows:
                if not r["A"] or kk not in r["A"]["k"]:
                    ok = False
                else:
                    s = s + r["A"]["v"][r["A"]["k"].index(kk)]
            if ok:
                den[kk] = s
    out = []
    for i, r in enumerate(rows):
        m = metas[i]
        dn = (tots[i] if tots else None) if x == "share" and smode == "tot" else den
        vals = xform(x, r["A"], r["ds"], KR, base, dn) if r["A"] else {}
        pts = [{"k": kk, "v": vals[kk], "lab": k_lab(kk)} for kk in KR if vals.get(kk) is not None]
        out.append(dict(m, sp=r["sp"], ds=r["ds"], name=s_name(r["sp"]), x=x, pts=pts, none=not r["A"]))
    for s in out:
        if s["none"]:
            notes.append(s["name"] + ": 이 지역·업종에는 공표된 값이 없음")
        elif not s["pts"]:
            notes.append(s["name"] + ": 고른 기간·변환으로는 값이 없음")
    for s in out:
        s["short"] = s_short(s["sp"], specs)
        s["lab"] = s["short"] if len(specs) > 1 else s["name"]
    return {"U": U, "K": K, "KR": KR, "x": x, "forced": forced, "multi": multi, "base": base, "smode": smode, "ser": out, "notes": notes}


def tot_den(specs, traws, U):
    out = []
    for sp, tr in zip(specs, traws):
        if not tr:
            out.append(None)
            continue
        A = agg_one(BY[sp["d"]], tr, U)
        out.append(dict(zip(A["k"], A["v"])))
    return out


# ───── 그래프 읽기 ─────
def up_dn(s, pos):
    if s["x"] == "raw" and s["kind"] in ("amount", "signed"):
        return "증가" if pos else "감소"
    if s["x"] == "cum" and s["kind"] == "amount":
        return "증가" if pos else "감소"
    return "상승" if pos else "하락"


def chg(a, b, s):
    if s["x"] == "raw" and s["kind"] in ("amount", "price") and a > 0 and b >= 0:
        p = (b / a - 1) * 100
        return "변화 없음" if rd(p, 1) == 0 else fmt(abs(p), 1) + "% " + up_dn(s, p > 0)
    g = rd(rd(b, s["d"]) - rd(a, s["d"]), s["d"])
    du = "%p" if s["sfx"] == "%" else "p" if s["sfx"] == "" else s["sfx"]
    return "변화 없음" if g == 0 else fmt(abs(g), s["d"]) + du + " " + up_dn(s, g > 0)


def readings(out):
    L = []
    for s in out["ser"]:
        P = s["pts"]
        if not P:
            continue
        Lp, F = P[-1], P[0]
        line = s["lab"] + ("(" + s["what"] + ")" if s["what"] else "") + ": " + Lp["lab"] + " " + vt(Lp["v"], s)
        if len(P) > 1:
            line += ", " + F["lab"] + " " + vt(F["v"], s) + " 대비 " + chg(F["v"], Lp["v"], s)
        if len(P) >= 3:
            ix = im = 0
            for i, p in enumerate(P):
                if rd(p["v"], s["d"]) > rd(P[ix]["v"], s["d"]):
                    ix = i
                if rd(p["v"], s["d"]) < rd(P[im]["v"], s["d"]):
                    im = i
            line += " · 고른 기간 최고 " + P[ix]["lab"] + " " + vt(P[ix]["v"], s) + ", 최저 " + P[im]["lab"] + " " + vt(P[im]["v"], s)
        L.append(line)
    S2 = [s for s in out["ser"] if s["pts"]]
    if len(S2) >= 2 and not out["multi"]:
        common = None
        for kk in reversed(out["KR"]):
            if all(any(p["k"] == kk for p in s["pts"]) for s in S2):
                common = kk
                break
        if common:
            at = lambda s: next(p["v"] for p in s["pts"] if p["k"] == common)  # noqa: E731
            srt = sorted(S2, key=lambda s: -rd(at(s), s["d"]))
            L.append(k_lab(common) + " 기준 높은 순서: " + ", ".join(s["short"] + " " + vt(at(s), s) for s in srt))
    return L


def sub_of(r):
    KR = r["KR"]
    a = (k_lab(KR[0]) if len(KR) == 1 else k_lab(KR[0]) + "~" + k_lab(KR[-1])) if KR else ""
    rl, how = [], []
    for s in r["ser"]:
        if r["U"] != s["ds"]["f"] and s["ds"]["rule"] != "none":
            rl.append(s["ds"]["rule"])
            how.append((s.get("short") or s["name"]) + " " + RULEN[s["ds"]["rule"]])
    rtx = "" if not rl else "(" + RULEN[rl[0]] + ")" if all(x == rl[0] for x in rl) else "(" + ", ".join(how) + ")"
    xt = ("지수(" + (k_lab(r["base"]) if r["base"] else "기준 시점") + " = 100)") if r["x"] == "idx" else ("구성비(" + ("그 지역 전체 = 100" if r["smode"] == "tot" else "고른 계열 합계 = 100") + ")") if r["x"] == "share" else XN[r["x"]]
    return " · ".join(x for x in [a, UN[r["U"]] + " 단위" + rtx, xt] if x)


def csv_rows(specs, r, title):
    head = [["데이터 탐색기 · " + title], [src_line(specs)], ["보기: " + sub_of(r) + (" · 단위가 서로 달라 지수로 바꿈" if r["forced"] else "")]]

    def colname(s):
        return s["name"] + (" " + s["what"] if s["what"] else "") + ("(기준=100)" if s["x"] == "idx" else "(" + s["sfx"] + ")" if s["sfx"] else "(" + s["u"] + ")" if s["u"] and s["u"] != "지수" else "")
    cols = ["기간", "기간 이름"] + [colname(s) for s in r["ser"]]
    maps = [{p["k"]: p["v"] for p in s["pts"]} for s in r["ser"]]
    body = [[kk, k_lab(kk)] + ["" if m.get(kk) is None else math.floor(m[kk] * 1e6 + 0.5) / 1e6 for m in maps] for kk in r["KR"]]
    return head + [cols] + body


def csv_text(rows):
    def cell(x):
        if x is None:
            return ""
        x = js_num(x) if isinstance(x, (int, float)) and not isinstance(x, bool) else str(x)
        return '"' + x.replace('"', '""') + '"' if re.search(r'[",\r\n]', x) else x
    return "﻿" + "\r\n".join(",".join(cell(x) for x in r) for r in rows)


# ───── 17개 시도 지도 ─────
def map_members(ds):
    return [m for m in ds["mem"] if m in SIDO17 or m in ("19", "00")]


def map_items(vals, t):
    out = []
    for m in SIDO17:
        if m in vals and vals[m].get(t) is not None:
            out.append({"ids": [m], "v": vals[m][t], "name": C["geo"][m][0], "short": C["geo"][m][3]})
    if "19" in vals and vals["19"].get(t) is not None and not any(it["ids"][0] in ("24", "36") for it in out):
        out.append({"ids": ["24", "36"], "v": vals["19"][t], "name": "전남광주통합특별시(광주·전남)", "short": "전남광주"})
    return out


def map_period(vals, KR):
    best, bn = None, -1
    for kk in KR:
        n = len(map_items(vals, kk))
        if n >= bn and n > 0:
            bn, best = n, kk
    cands = [kk for kk in KR if len(map_items(vals, kk)) >= max(1, bn - 1)]
    return cands[-1] if cands else best


def js_keys(d):
    """자바스크립트 Object.keys 순서: 정수 모양 키(앞자리 0 없음)를 먼저 숫자 순서로, 나머지는 넣은 순서로"""
    ints = sorted((k for k in d if re.match(r"^(0|[1-9]\d*)$", k) and int(k) < 4294967295), key=int)
    return ints + [k for k in d if k not in ints]


def mem_name(ds, b):
    sl = sub_lab(ds, b)
    return (sl + " · " if sl else "") + ds["nm"]


def map_readings(items, t, meta, nat, specs, sp0, title):
    L = []
    srt = sorted(items, key=lambda it: -rd(it["v"], meta["d"]))
    if len(srt) >= 4:
        L.append(k_lab(t) + " " + title + " 상위: " + ", ".join(it["short"] + "(" + vt(it["v"], meta) + ")" for it in srt[:3]) + " · 가장 낮은 곳: " + srt[-1]["short"] + "(" + vt(srt[-1]["v"], meta) + ")")
    if nat is not None and srt and meta["kind"] == "amount" and nat > 0:
        L.append("전국 " + vt(nat, meta) + " · 1위 " + srt[0]["short"] + " 비중 " + fmt(srt[0]["v"] / nat * 100, 1) + "%")
    elif nat is not None:
        hi = sum(1 for it in srt if rd(it["v"], meta["d"]) > rd(nat, meta["d"]))
        L.append("전국 " + vt(nat, meta) + " · 전국보다 높은 곳 " + str(hi) + "곳(값이 있는 " + str(len(srt)) + "곳 가운데)")
    for sp in specs:
        if sp["d"] != sp0["d"] or sp["b"] != sp0["b"]:
            continue
        it = next((z for z in srt if sp["m"] in z["ids"]), None)
        if not it:
            continue
        rk = 1 + sum(1 for z in srt if rd(z["v"], meta["d"]) > rd(it["v"], meta["d"]))
        if not any(x.startswith(it["short"] + ":") for x in L):
            L.append(it["short"] + ": " + str(len(srt)) + "곳 가운데 " + str(rk) + "위(" + vt(it["v"], meta) + ")")
    return L


def run(cfg):
    """cfg {s: [[d, m, b]], p, u, x, k, v, t} → 화면이 그릴 것과 같은 {title, lines, csv, ser}"""
    specs = [{"d": a[0], "m": a[1], "b": a[2] or ""} for a in cfg["s"]]
    U = unit_of(specs, cfg.get("u") or "")
    p = cfg.get("p") or def_per(U)
    x = cfg.get("x") or "raw"
    raws = [read(BY[sp["d"]], sp["m"], sp["b"]) for sp in specs]
    tots = None
    if x == "share" and share_mode(specs) == "tot" and can_share(specs):
        tsp = [{"d": sp["d"], "m": sp["m"], "b": "T" if BY[sp["d"]]["sub"] == "hs" else "0"} for sp in specs]
        tots = tot_den(tsp, [read(BY[t["d"]], t["m"], t["b"]) for t in tsp], U)
    r = compute(specs, raws, U, p, x, cfg.get("k") or "", tots=tots)
    if cfg.get("v") != "map":
        title = title_of(specs)
        return {"title": title, "r": r, "lines": readings(r), "csv": csv_text(csv_rows(specs, r, title)),
                "ser": [{"name": s["name"], "u": s["u"], "d": s["d"], "t": [q["k"] for q in s["pts"]], "v": [q["v"] for q in s["pts"]]} for s in r["ser"]]}
    sp0 = specs[0]
    ds = BY[sp0["d"]]
    mm = map_members(ds)
    msp = [{"d": sp0["d"], "m": m, "b": sp0["b"]} for m in mm]
    mraw = [read(ds, m["m"], m["b"]) for m in msp]
    mt = None
    if r["x"] == "share" and ds.get("sub"):
        tsp = [{"d": m["d"], "m": m["m"], "b": "T" if ds["sub"] == "hs" else "0"} for m in msp]
        mt = tot_den(msp, [read(ds, t["m"], t["b"]) for t in tsp], U)
    KR = r["KR"]
    rng = KR[0] + "-" + KR[-1] if KR else ""
    xs = "raw" if r["x"] == "share" and not ds.get("sub") else r["x"]
    vals = {}
    for i, m in enumerate(mm):
        q = compute([msp[i]], [mraw[i]], U, rng, xs, r["base"], strict=True, tots=[mt[i]] if mt else None)
        vals[m] = {pp["k"]: pp["v"] for pp in q["ser"][0]["pts"]}
    meta = dict(disp_meta(xs, ds), x=xs)
    if r["x"] == "share" and not ds.get("sub"):
        vals.pop("00", None)
        den = {}
        for kk in KR:
            it = map_items(vals, kk)
            if it and sum(len(z["ids"]) for z in it) == 17:
                s = 0
                for z in it:
                    s = s + z["v"]
                den[kk] = s
        for m in list(vals):
            vals[m] = {kk: cl(v / den[kk] * 100) for kk, v in vals[m].items() if den.get(kk, 0) > 0}
        meta = dict(disp_meta("share", ds), x="share")
    t = cfg["t"] if cfg.get("t") in KR else map_period(vals, KR)
    title = mem_name(ds, sp0["b"]) + (" " + meta["what"] if meta["what"] else "")
    mem = [m for m in js_keys(vals) if vals[m]]
    head = [["데이터 탐색기 · " + title + " 지도"], [src_line([sp0])], ["보기: " + sub_of(r)]]
    cols = ["기간", "기간 이름"] + [C["geo"][m][0] + ("(" + meta["sfx"] + ")" if meta["sfx"] else "") for m in mem]
    rows = head + [cols] + [[kk, k_lab(kk)] + ["" if vals[m].get(kk) is None else math.floor(vals[m][kk] * 1e6 + 0.5) / 1e6 for m in mem] for kk in KR]
    if not t:
        return {"title": title, "r": r, "lines": [], "csv": csv_text(rows), "map": None}
    items = map_items(vals, t)
    nat = vals.get("00", {}).get(t)
    lines = map_readings(items, t, meta, nat, specs, sp0, title)
    return {"title": title, "r": r, "lines": lines, "csv": csv_text(rows), "map": {"t": t, "vals": vals}}
