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
        if rule == "pop":  # 바로 전 기간 대비(다 찬 기간끼리)
            if len(sl) < len(slots(q, u, nat)):
                return None
            pq, py = q - 1, y
            if pq < 1:
                pq, py = 12 // UM[u], y - 1
            c, p = pick(B, y, sl), pick(B, py, slots(pq, u, nat))
            if not c or not p:
                return None
            pw = rv(br, p)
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
    end = rule == "end" or (rule in ("yoy", "yoyd", "pop") and br == "end")
    A = {"u": u, "v": [], "lab": [], "full": [], "pv": [], "py": [], "pyl": []}
    for gk in order:
        y, q, sl = G[gk]
        full = len(sl) >= len(slots(q, u, nat))
        v = cl(val(y, sl, q))
        if v is None:
            continue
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
