"""단위(월·분기·반기·연)를 바꾼 그래프의 '그래프 읽기' 재계산(verify_readings.py 가 씀)

화면(assets/site.js GBQ.agg·GBQ.uread)과 따로, 카드에 남긴 원계열(월·분기 자료)과 묶는 방법만 받아
여기서 다시 묶고(합계·기말·평균·누적 변동률·1년 전 대비) 해설 문장을 처음부터 다시 만들어 화면 문장과 글자 그대로 맞춰 본다.
 - 일부 달만 있는 기간: 이름에 달을 적고 1년 전 같은 달끼리만 견줌
 - 다 찬 기간: 전 기간(분기·반기)·1년 전 같은 기간(전년)과 견줌, 고른 기간 최고·최저는 다 찬 기간만
"""
import math
import re
from decimal import Decimal, ROUND_HALF_UP

UM = {"M": 1, "Q": 3, "H": 6, "Y": 12}
UN = {"M": "월", "Q": "분기", "H": "반기", "Y": "연"}


def kp(k, nat):
    k = str(k)
    m = re.match(r"^(\d{4})(\d{2})$", k)
    if m:
        mo = int(m.group(2))
        s = math.ceil(mo / 3) if nat == "Q" else ((1 if mo <= 6 else 2) if nat == "H" else mo)
        return int(m.group(1)), s
    m = re.match(r"^(\d{4})\.?[Qq](\d)$", k)
    if m:
        return int(m.group(1)), int(m.group(2))
    m = re.match(r"^(\d{4})\.?[Hh](\d)$", k)
    if m:
        return int(m.group(1)), int(m.group(2))
    m = re.match(r"^(\d{4})$", k)
    if m:
        return int(m.group(1)), 1
    return None


def p_of(slot, nat, u):
    e = slot * UM[nat]  # 그 자료 시점의 끝 달
    return e if u == "M" else math.ceil(e / 3) if u == "Q" else (1 if e <= 6 else 2) if u == "H" else 1


def slots(q, u, nat):
    a, b = UM[u] * (q - 1) + 1, UM[u] * q
    return [s for s in range(1, 12 // UM[nat] + 1) if a <= s * UM[nat] <= b]


def cl(v):
    return None if v is None else math.floor(v * 1e9 + 0.5) / 1e9  # 화면과 같이 소수 계산 찌꺼기를 지운다


def tot(a):
    s = 0.0
    for x in a:  # 화면(자바스크립트)과 같은 순서로 더한다(파이썬 sum은 보정 합산이라 끝자리가 다를 수 있음)
        s += x
    return s


def rv(rule, a):
    if rule == "sum":
        return tot(a)
    if rule == "end":
        return a[-1]
    if rule == "cum":
        f = 1.0
        for x in a:
            f *= 1 + x / 100
        return (f - 1) * 100
    return tot(a) / len(a)


def pkey(y, q, u):
    return "%d%02d" % (y, q) if u == "M" else "%dQ%d" % (y, q) if u == "Q" else "%dH%d" % (y, q) if u == "H" else str(y)


def plab(y, q, u):
    return "%d년 %d월" % (y, q) if u == "M" else "%d년 %d분기" % (y, q) if u == "Q" else "%d년 %s" % (y, "상반기" if q == 1 else "하반기") if u == "H" else "%d년" % y


def sl_txt(sl, nat, end):
    w = "분기" if nat == "Q" else "반기" if nat == "H" else "월"
    a, b = sl[0], sl[-1]
    if nat == "H":
        return ("상반기" if b == 1 else "하반기") + (" 말" if end else "")
    if end:
        return "%d%s 말" % (b, w)
    return "%d%s" % (a, w) if a == b else ("%d~%d%s" % (a, b, w) if len(sl) == b - a + 1 else "·".join(str(x) for x in sl) + w)


def agg(r):
    """r: 카드 기록 한 계열 {t, v, nat, u, rule, br, bt, bv, a, b}"""
    nat, u, rule, br = r["nat"], r["u"], r["rule"], r.get("br") or "avg"
    M, B = {}, {}
    for k, x in zip(r["t"], r["v"]):
        p = kp(k, nat)
        if p and x is not None and isinstance(x, (int, float)) and math.isfinite(x):
            M[p[0] * 100 + p[1]] = float(x)
    for k, x in zip(r.get("bt") or [], r.get("bv") or []):
        p = kp(k, nat)
        if p and x is not None and isinstance(x, (int, float)) and math.isfinite(x):
            B[p[0] * 100 + p[1]] = float(x)

    def pick(mp, y, sl):
        out = []
        for s in sl:
            if y * 100 + s not in mp:
                return None
            out.append(mp[y * 100 + s])
        return out

    def val(y, sl, q):
        if not sl:
            return None
        if rule in ("yoy", "yoyd"):
            c, p = pick(B, y, sl), pick(B, y - 1, sl)
            if not c or not p:
                return None
            pv = rv(br, p)
            if rule == "yoyd":
                return rv(br, c) - pv
            return (rv(br, c) / pv - 1) * 100 if pv else None
        if rule == "wavg":  # 가중 평균(가중치는 원계열, 값은 base)
            nu = de = 0.0
            for s in sl:
                k = y * 100 + s
                if k not in M:
                    return None
                if k in B and M[k] > 0:
                    nu += B[k] * M[k]
                    de += M[k]
            return nu / de if de else None
        if rule in ("pop", "popd"):  # 바로 전 기간 대비(다 찬 기간끼리): 증감률 또는 증감(popd)
            if len(sl) < len(slots(q, u, nat)):
                return None
            pq, py = q - 1, y
            if pq < 1:
                pq, py = 12 // UM[u], y - 1
            c, p = pick(B, y, sl), pick(B, py, slots(pq, u, nat))
            if not c or not p:
                return None
            pw = rv(br, p)
            if rule == "popd":
                return rv(br, c) - pw
            return (rv(br, c) / pw - 1) * 100 if pw else None
        a = pick(M, y, sl)
        return rv(rule, a) if a else None

    ia = (lambda p: p[0] * 100 + p[1])(kp(r["a"], nat)) if r.get("a") else -1
    iz = (lambda p: p[0] * 100 + p[1])(kp(r["b"], nat)) if r.get("b") else 10 ** 9
    G, order = {}, []
    for i in sorted(M):
        if i < ia or i > iz:
            continue
        y, s = divmod(i, 100)
        q = p_of(s, nat, u)
        gk = y * 100 + q
        if gk not in G:
            G[gk] = (y, q, [])
            order.append(gk)
        G[gk][2].append(s)
    end = rule == "end" or (rule in ("yoy", "yoyd", "pop", "popd") and br == "end")
    A = {"u": u, "t": [], "v": [], "lab": [], "full": [], "pv": [], "py": [], "pyl": []}
    for gk in order:
        y, q, sl = G[gk]
        full = len(sl) >= len(slots(q, u, nat))
        v = cl(val(y, sl, q))
        if v is None:
            continue
        A["t"].append(pkey(y, q, u))
        A["v"].append(v)
        A["full"].append(full)
        A["lab"].append(plab(y, q, u) + ("" if full else "(" + sl_txt(sl, nat, end) + ")"))
        pq, pyr = q - 1, y
        if pq < 1:
            pq, pyr = 12 // UM[u], y - 1
        A["pv"].append(cl(val(pyr, slots(pq, u, nat), pq)) if full and u != "Y" else None)
        A["py"].append(cl(val(y - 1, sl, q)))
        A["pyl"].append(plab(y - 1, q, u) if full else "%d년 %s" % (y - 1, sl_txt(sl, nat, end)))
    return A


# ── 화면과 같은 숫자 꼴·조사 ──
DIG = {"0": 1, "1": 8, "2": 0, "3": 1, "4": 0, "5": 0, "6": 1, "7": 8, "8": 8, "9": 0}


def bat(w):
    w = re.sub(r"\*\*", "", str(w)).rstrip()
    while re.search(r"\([^()]*\)$", w):
        w = re.sub(r"\s*\([^()]*\)$", "", w)
    w = re.sub(r"[\s)\]」』'\"”’.]+$", "", w)
    if not w:
        return 0
    ch = ord(w[-1])
    if 0xAC00 <= ch <= 0xD7A3:
        j = (ch - 0xAC00) % 28
        return 0 if j == 0 else 8 if j == 8 else 1
    c = w[-1]
    if c.isdigit():
        m = re.search(r"[0-9][0-9,]*$", w).group(0).replace(",", "")
        if re.search(r"[1-9]0{1,4}$", m):
            return 1
        return DIG[c]
    if c == "%":
        return 0
    if re.search(r"%p$", w):
        return 0
    if c in "lmnLMN":
        return 1
    if c in "rR":
        return 8
    return 0


def jo(w, a, b):
    return w + (a if bat(w) else b)


def ro(w):
    k = bat(w)
    return w + ("으로" if k and k != 8 else "로")


def fmt(n, d):
    x = Decimal(repr(float(n))).quantize(Decimal(1).scaleb(-d) if d else Decimal(1), rounding=ROUND_HALF_UP)
    s = "{:,.{}f}".format(abs(x), d)
    neg = x < 0
    return ("−" + s) if neg and float(x) != 0 else s


def urd(x, d):
    p = 10 ** d
    a = math.floor(abs(x) * p + 1e-9 + 0.5) / p
    return -a if x < 0 else a


def uchg(kind, a, b, d, word, u):
    if b is None:
        return ""
    bl = word + "(" + fmt(b, d) + u + ")"
    if kind in ("amount", "price") and (b <= 0 or a < 0):
        kind = "diff"
    if kind in ("amount", "price"):
        p = (a / b - 1) * 100
        if urd(p, 1) == 0:
            return jo(bl, "과", "와") + " 같은 수준"
        return bl + " 대비 " + fmt(abs(p), 1) + "% " + (("증가" if kind == "amount" else "상승") if p > 0 else ("감소" if kind == "amount" else "하락"))
    g = urd(urd(a, d) - urd(b, d), d)
    if kind == "diff":
        return jo(bl, "과", "와") + " 같음" if g == 0 else bl + "보다 " + fmt(abs(g), d) + u + " " + ("증가" if g > 0 else "감소")
    return jo(bl, "과", "와") + " 같음" if g == 0 else bl + "보다 " + fmt(abs(g), d) + ("%p" if kind == "rate" else "p") + " " + ("상승" if g > 0 else "하락")


def expect(reg):
    """카드 기록 → 화면이 적어야 할 문장들(굵게 표시 ** 는 뺌)"""
    out = []
    for si, r in enumerate(reg["s"][:int(reg.get("max") or 4)]):
        A = agg(r)
        n, d, u, kind, U, name = len(A["v"]), int(r["d"]), r["unit"], r["kind"], r["u"], r["name"]
        if not n:
            continue
        step_w = {"Q": "전 분기", "H": "전 반기", "M": "전월"}.get(U, "전년")
        y_w = "전년" if U == "Y" else "1년 전 같은 달" if U == "M" else "1년 전 같은 " + UN[U]
        lf = max([i for i in range(n) if A["full"][i]], default=-1)
        if not A["full"][n - 1]:
            p0 = A["py"][n - 1]
            s0 = A["lab"][n - 1] + " " + jo(name, "은", "는") + " **" + fmt(A["v"][n - 1], d) + u + "**"
            out.append(ro(s0) + " " + uchg(kind, A["v"][n - 1], p0, d, "1년 전 같은 기간 " + A["pyl"][n - 1], u) if p0 is not None else s0 + "임")
        if lf >= 0:
            s1 = A["lab"][lf] + " " + jo(name, "은", "는") + " **" + fmt(A["v"][lf], d) + u + "**"
            parts = []
            if U != "Y" and A["pv"][lf] is not None:
                parts.append(uchg(kind, A["v"][lf], A["pv"][lf], d, step_w, u))
            if A["py"][lf] is not None:
                parts.append(uchg(kind, A["v"][lf], A["py"][lf], d, y_w, u))
            parts = [x for x in parts if x]
            out.append(ro(s1) + " " + ", ".join(parts) if parts else s1 + "임")
        if si == 0:
            F = [j for j in range(n) if A["full"][j]]
            if len(F) >= 3:
                ix = im = F[0]
                for j in F:
                    if urd(A["v"][j], d) > urd(A["v"][ix], d):
                        ix = j
                    if urd(A["v"][j], d) < urd(A["v"][im], d):
                        im = j
                part = sum(1 for f in A["full"] if not f)
                out.append("고른 기간(" + (reg.get("span") or "") + ") " + ("자료가 다 있는 " + ("해" if U == "Y" else UN[U]) + " " + str(len(F)) + "개 가운데 " if part else "")
                           + name + " 최고는 " + A["lab"][ix] + " " + fmt(A["v"][ix], d) + u + ", 최저는 " + A["lab"][im] + " " + fmt(A["v"][im], d) + u)
    return [x.replace("**", "") for x in out]


def check(reg, lines):
    """(맞은 문장 수, 틀림 이유 목록). 화면 문장 앞쪽이 다시 만든 문장과 글자 그대로 같아야 한다."""
    exp = expect(reg)
    bad = []
    for i, e in enumerate(exp):
        got = lines[i] if i < len(lines) else None
        if got != e:
            bad.append("단위 %s 재계산과 다름: 화면 '%s' / 다시 만든 문장 '%s'" % (reg["s"][0]["u"] if reg["s"] else "?", got, e))
    return len(exp) - len(bad), bad


# ───────── 보기 설정(지표·보기 방식·값 변환·비교·정렬)으로 바꾼 카드: 화면(assets/site.js vtf·vread·vrread)과 따로 다시 계산 ─────────
def _roll(t, v, tf):
    """그 달까지 12개월 합계(r12)·그 합계의 1년 전 대비(r12y)·12개월 누적 변동률(r12c): 12개월이 모두 있는 달만"""
    def mi2(k):
        return int(str(k)[:4]) * 12 + int(str(k)[4:6]) - 1

    def key(mm):
        return "%d%02d" % (mm // 12, mm % 12 + 1)
    mp = {k: float(x) for k, x in zip(t, v) if x is not None and math.isfinite(x)}
    cm = tf == "r12c"
    ot, ov = [], []
    for k in t:
        tot, ok, m0 = (1.0 if cm else 0.0), True, mi2(k)
        for j in range(12):
            x = mp.get(key(m0 - j))
            if x is None:
                ok = False
                break
            tot = tot * (1 + x / 100) if cm else tot + x
        if ok:
            ot.append(k); ov.append((tot - 1) * 100 if cm else tot)
    if tf != "r12y":
        return ot, ov
    rm = dict(zip(ot, ov))
    yt, yv = [], []
    for k, x in zip(ot, ov):
        b = rm.get(key(mi2(k) - 12))
        if b:
            yt.append(k); yv.append((x / b - 1) * 100)
    return yt, yv


def _tf(rec, L):
    """한 계열을 고른 단위로 묶고 값 변환(1년 전·전기 대비는 원값 수준끼리, 지수는 기준 시점, 누적은 고른 기간 처음부터)"""
    tf, rule = rec["tf"], L.get("rule") or rec["rule"]
    if tf in ("r12", "r12y", "r12c"):
        rt, rv2 = _roll(L["t"], L["v"], tf)
        A = agg({"t": rt, "v": rv2, "nat": "M", "u": "M", "rule": "avg", "a": rec.get("a"), "b": rec.get("b")})
        return {"t": A["t"], "lab": A["lab"], "v": [cl(x) for x in A["v"]], "full": A["full"]}
    r = {"t": L["t"], "v": L["v"], "nat": rec["nat"], "u": rec["u"], "rule": rule, "a": rec.get("a"), "b": rec.get("b")}
    if L.get("bt"):
        r.update({"bt": L["bt"], "bv": L["bv"], "br": L.get("br") or "avg"})
    if tf in ("yoy", "pop", "yoyd", "popd"):
        r.update({"rule": tf, "bt": L["t"], "bv": L["v"], "br": rule})
    A = agg(r)
    out = {"t": [], "lab": [], "v": [], "full": []}

    def put(j, v):
        if v is None or not math.isfinite(v):
            return
        out["t"].append(A["t"][j]); out["lab"].append(A["lab"][j]); out["v"].append(cl(v)); out["full"].append(A["full"][j])
    n = len(A["v"])
    if tf == "idx":
        bi = A["t"].index(rec["bk"]) if rec.get("bk") in A["t"] else -1
        if bi < 0 or not A["full"][bi] or not A["v"][bi] > 0:
            return out
        for i in range(n):
            put(i, A["v"][i] / A["v"][bi] * 100)
    elif tf == "cum":
        chg = rec["type"] == "chg"
        acc = 1.0 if chg else 0.0
        for i in range(n):
            acc = acc * (1 + A["v"][i] / 100) if chg else acc + A["v"][i]
            put(i, (acc - 1) * 100 if chg else acc)
    elif tf == "pc":
        P = L.get("pop")
        if not P:
            return out
        for i in range(n):
            y = int(str(A["t"][i])[:4])
            pv = P["v"][P["y"].index(y)] if y in P["y"] else None
            put(i, A["v"][i] / pv * rec["pc"] if pv else None)
    elif tf == "nr":
        X = L.get("nr")
        if not X:
            return out
        NA = agg({"t": X["t"], "v": X["v"], "nat": rec["nat"], "u": rec["u"], "rule": rec["rule"], "a": rec.get("a"), "b": rec.get("b")})
        nm = dict(zip(NA["t"], NA["v"]))
        for i in range(n):
            put(i, A["v"][i] / nm[A["t"][i]] * 100 if nm.get(A["t"][i]) else None)
    else:
        for i in range(n):
            put(i, A["v"][i])
    return out


def _share(lines):
    ks = {}
    for L in lines:
        for k, v in zip(L["t"], L["v"]):
            ks.setdefault(k, []).append(v)
    out = []
    for L in lines:
        o = {"t": [], "lab": [], "v": [], "full": [], "name": L["name"]}
        for i, k in enumerate(L["t"]):
            a = ks[k]
            if len(a) != len(lines):
                continue
            tot = 0.0
            for x in a:
                tot += x
            if not tot > 0:
                continue
            o["t"].append(k); o["lab"].append(L["lab"][i]); o["v"].append(cl(L["v"][i] / tot * 100)); o["full"].append(L["full"][i])
        out.append(o)
    return out


def _rank_lines(items, o):
    it = [x for x in items if x["v"] is not None and math.isfinite(x["v"])]
    d, u = o["d"], o["unit"]
    if len(it) < 3:  # 두 곳 이하: 있는 곳을 그대로(사이트 vrread와 같은 규칙)
        w, nm = ("개", "항목") if o.get("item") else ("곳", "곳")
        if not it:
            return [o["lab"] + " 기준 " + o["what"] + " 값이 있는 " + nm + ("이" if nm == "항목" else "이") + " 없음(공표하지 않았거나 없음)"]
        s2 = sorted(it, key=lambda x: -urd(x["v"], d))
        return [o["lab"] + " 기준 " + o["what"] + " 값이 있는 " + nm + "은 " + ", ".join(x["name"] + "(" + fmt(x["v"], d) + u + ")" for x in s2)
                + " " + ("한 " if len(it) == 1 else "두 ") + w + "뿐"]
    srt = sorted(it, key=lambda x: -urd(x["v"], d))
    k = min(3, len(srt) - 1)
    out = [o["lab"] + " 기준 " + o["what"] + " 상위는 " + ", ".join(x["name"] + "(" + fmt(x["v"], d) + u + ")" for x in srt[:k])
           + (", 가장 낮은 것은 " if o.get("item") else ", 가장 낮은 곳은 ") + srt[-1]["name"] + "(" + fmt(srt[-1]["v"], d) + u + ")"]
    me = next((x for x in srt if str(x["k"]) == str(o["focus"])), None)
    if me:
        mv = urd(me["v"], d)
        pos = sum(1 for x in srt if urd(x["v"], d) > mv) + 1
        tie = any(x is not me and urd(x["v"], d) == mv for x in srt)
        out.append(jo(me["name"], "은", "는") + " " + str(len(srt)) + ("개" if o.get("item") else "곳") + " 가운데 " + ("공동 " if tie else "") + str(pos) + "위(" + fmt(me["v"], d) + u + ")")
    return out


_VNUM = re.compile(r"-?\d+(\.\d+)?")


def _vnum(x):
    m = _VNUM.search(str(x).replace(",", "").replace("\u2212", "-"))
    return float(m.group(0)) if m else None


def _list_lines(rec):
    """목록 카드(이름 목록·명단): 기록한 전체 줄에서 검색·필터·정렬을 따로 다시 하고 문장을 만든다(site.js vlrun·vlread와 같은 규칙)"""
    import functools
    head, nT, rows, unit = rec["head"], int(rec["nT"]), rec["rows"], rec["unit"]
    q = (rec.get("q") or "").strip()
    ql = q.lower()
    fm = re.match(r"^(\d+)=(.*)$", rec.get("f") or "")
    fi = int(fm.group(1)) if fm else -1
    fv = fm.group(2) if fm else ""
    if fi >= len(head):
        fi = -1
    R = [r for r in rows if (not ql or any(ql in x.lower() for x in r)) and (fi < 0 or r[fi] == fv)]
    sm = re.match(r"^(\d+):([ad])$", rec.get("s") or "")
    si = int(sm.group(1)) if sm else -1
    sd = sm.group(2) if sm else "d"
    num = False
    if 0 <= si < len(head):
        num = si >= nT and any(_vnum(r[si]) is not None for r in R)
        K = [{"r": r, "i": i, "v": _vnum(r[si]) if num else r[si]} for i, r in enumerate(R)]

        def cmp(a, b):
            ea, eb = a["v"] is None or a["v"] == "", b["v"] is None or b["v"] == ""
            if ea:
                return a["i"] - b["i"] if eb else 1
            if eb:
                return -1
            d = (a["v"] > b["v"]) - (a["v"] < b["v"])
            return (-d if sd == "d" else d) or a["i"] - b["i"]
        R = [x["r"] for x in sorted(K, key=functools.cmp_to_key(cmp))]
    else:
        si = -1
    cond = []
    if ql:
        cond.append("\u2018" + q + "\u2019 검색")
    if fi >= 0:
        cond.append(head[fi] + " " + fv)
    nm = rec.get("name") or "목록"
    out = ["조건(" + ", ".join(cond) + ")에 맞는 " + jo(nm, "은", "는") + " " + fmt(len(R), 0) + unit + "(전체 " + fmt(len(rows), 0) + unit + ")" if cond else jo(nm, "은", "는") + " 전체 " + fmt(len(rows), 0) + unit]
    if si >= 0 and num:
        tp = [r for r in R if _vnum(r[si]) is not None][:3]
        if tp:
            out.append(head[si] + (" 큰 순" if sd == "d" else " 작은 순") + " 앞쪽은 " + ", ".join(r[0] + "(" + r[si] + ")" for r in tp))
    return out


def vexpect(rec):
    """보기 설정 카드 기록 → 화면이 적어야 할 그래프 읽기 문장(굵게 ** 는 뺌)"""
    kind = rec["kind"]
    if kind == "list":
        return _list_lines(rec)
    if kind == "xs":
        tf, items = rec["tf"], rec["items"]
        tot = rec["total"] if rec.get("total") is not None else None
        if tot is None:
            tot = 0.0
            for x in items:
                tot += x["v"]
        vals = []
        for x in items:
            v = x["v"]
            if tf == "share":
                v = v / tot * 100 if tot > 0 else None
            elif tf == "nr":
                v = v / rec["natV"] * 100 if rec.get("natV") else None
            elif tf == "pc":
                v = v / x["pop"] * rec["pc"] if x.get("pop") else None
            elif tf == "yoy":
                v = (v / x["pv"] - 1) * 100 if x.get("pv") is not None and x["pv"] > 0 and v >= 0 else None
            elif tf == "yoyd":
                v = v - x["pv"] if x.get("pv") is not None else None
            vals.append({"k": x["k"], "name": x["name"], "v": None if v is None else cl(v)})
        return _rank_lines(vals, rec)
    if kind == "rank":
        vals = []
        for x in rec["items"]:
            L = _tf(rec, {"t": x["t"], "v": x["v"], "pop": x.get("pop"), "nr": x.get("nr")})
            if rec["K"] in L["t"]:
                vals.append({"k": x["k"], "name": x["name"], "v": L["v"][L["t"].index(rec["K"])]})
        return _rank_lines(vals, rec)
    raw = []
    for L in rec["lines"]:
        o = _tf(rec, L)
        o.update({"name": L["name"], "lu": L.get("lu"), "ld": L.get("ld")})
        raw.append(o)
    lines = _share(raw) if rec["tf"] == "share" else raw
    lines = [L for i, L in enumerate(lines) if L["v"] or i == 0]
    out = []
    for i, L in enumerate(lines[:5]):
        n = len(L["v"])
        u = L.get("lu") if L.get("lu") is not None else rec["unit"]
        d = int(L["ld"]) if L.get("ld") is not None else int(rec["d"])
        if not n:
            continue
        s = L["lab"][-1] + " " + jo(L["name"], "은", "는") + " **" + fmt(L["v"][-1], d) + u + "**"
        out.append(ro(s) + " " + uchg(rec["rk"], L["v"][-1], L["v"][0], d, "고른 기간 첫 시점 " + L["lab"][0], u) if i == 0 and n > 1 else s + "임")
    L0 = lines[0] if lines else None
    if L0 is not None:
        u = L0.get("lu") if L0.get("lu") is not None else rec["unit"]
        d = int(L0["ld"]) if L0.get("ld") is not None else int(rec["d"])
        if len(L0["v"]) >= 3:
            ix = im = 0
            for j, x in enumerate(L0["v"]):
                if urd(x, d) > urd(L0["v"][ix], d):
                    ix = j
                if urd(x, d) < urd(L0["v"][im], d):
                    im = j
            out.append("고른 기간(" + rec["span"] + ") " + L0["name"] + " 최고는 " + L0["lab"][ix] + " " + fmt(L0["v"][ix], d) + u + ", 최저는 " + L0["lab"][im] + " " + fmt(L0["v"][im], d) + u)
        if len(lines) >= 2 and L0["v"] and not rec.get("nocmp"):
            K, KL, it = L0["t"][-1], L0["lab"][-1], []
            for L in lines:
                if K in L["t"]:
                    it.append({"name": L["name"], "v": L["v"][L["t"].index(K)], "d": int(L["ld"]) if L.get("ld") is not None else int(rec["d"])})
            if len(it) >= 2:
                srt = sorted(it, key=lambda x: -urd(x["v"], x["d"]))
                A1, Z1, w = srt[0], srt[-1], "곳" if rec.get("cmp") else "것"
                if urd(A1["v"], A1["d"]) != urd(Z1["v"], Z1["d"]):
                    out.append(KL + " 기준 가장 높은 " + w + "은 " + A1["name"] + "(" + fmt(A1["v"], A1["d"]) + rec["unit"] + "), 가장 낮은 " + w + "은 " + Z1["name"] + "(" + fmt(Z1["v"], Z1["d"]) + rec["unit"] + ")")
    return [x.replace("**", "") for x in out]


def vcheck(rec, lines):
    """(맞은 문장 수, 틀림 이유 목록): 화면 문장은 다시 만든 문장과 글자 그대로, 같은 수만큼"""
    exp = vexpect(rec)
    bad = []
    for i, e in enumerate(exp):
        got = lines[i] if i < len(lines) else None
        if got != e:
            bad.append("보기 설정(%s·%s) 재계산과 다름: 화면 '%s' / 다시 만든 문장 '%s'" % (rec.get("kind"), rec.get("tf"), got, e))
    if len(lines) > len(exp):
        bad.append("보기 설정(%s·%s) 화면 문장이 더 많음: %s" % (rec.get("kind"), rec.get("tf"), " / ".join(lines[len(exp):])))
    return len(exp) - len([b for b in bad if "재계산과 다름" in b]), bad
