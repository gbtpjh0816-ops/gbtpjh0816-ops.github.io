"""부동산 경기지표 화면(#rmarket)의 '그래프 읽기'·'지도 읽기'·'경기 신호' 문장을 data/rmarket 자료로 화면 코드와 따로 다시 계산해 맞춰 본다.

tools/check/verify_readings.py 가 불러 쓴다(check_rmarket). 화면(assets/rmarket.js)과 같은 계산 규칙:
  m1 전월(전분기) 대비 변동률 · y1 1년 전 대비 변동률(증감률) · cum12 최근 12개월 누적(복리) · sum12 최근 12개월 합계
  s12y 최근 12개월 합계의 1년 전 대비 증감률 · y1d 1년 전 대비 증감
"""
import json
import re
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RMD = ROOT / "data" / "rmarket"
CATS = ["price", "land", "deal", "supply", "commercial", "finance"]
FULLN = {"00": "전국", "11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주", "25": "대전", "26": "울산", "29": "세종", "31": "경기", "32": "강원",
         "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북", "38": "경남", "39": "제주", "19": "전남광주(통합)"}


def q(x, d):
    return float(Decimal(repr(float(x))).quantize(Decimal(1).scaleb(-d) if d else Decimal(1), rounding=ROUND_HALF_UP))


def num(s):
    return float(s.replace(",", "").replace("−", "-").replace("+", ""))


def dec(s):
    s = s.replace(",", "")
    return len(s.split(".")[1]) if "." in s else 0


def mi(t):
    return int(t[:4]) * 12 + int(t[4:6]) - 1


def tof(m):
    return "%d%02d" % (m // 12, m % 12 + 1)


SETS, REG_NAMES = {}, {}  # 계열 이름 → (분야, 계열 id, set), 지역 이름 → 코드
for c in CATS:
    try:
        d = json.loads((RMD / (c + ".json")).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        continue
    sg = None
    try:
        sg = json.loads((RMD / (c + "_sgg.json")).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    for k, s in d["sets"].items():
        s = dict(s)
        s["cat"], s["id"] = c, k
        s["sgg"] = (sg or {}).get("sets", {}).get(k)
        SETS[s["nm"]] = s
    for code, nm in (sg or {}).get("names", {}).items():
        REG_NAMES.setdefault(nm[1], set()).add(code)
for code, nm in FULLN.items():
    REG_NAMES.setdefault(nm, set()).add(code)


def series(s, reg):
    src = s["r"].get(reg)
    t0, step = s["t0"], 3 if s["p"] == "Q" else 1
    if src is None and s.get("sgg"):
        src, t0 = s["sgg"]["r"].get(reg), s["sgg"]["t0"]
    if src is None:
        return None
    m0 = mi(t0)
    return {tof(m0 + i * step): v for i, v in enumerate(src) if v is not None}


def back(t, s, k):
    return tof(mi(t) - k * (3 if s["p"] == "Q" else 1))


def yk(s):
    return 4 if s["p"] == "Q" else 12


def meas(s, reg, m):
    S = series(s, reg)
    if S is None:
        return None
    if m == "raw":
        return S
    k = yk(s)
    if m in ("m1", "y1"):
        kk = 1 if m == "m1" else k
        return {t: (v / S[back(t, s, kk)] - 1) * 100 for t, v in S.items() if S.get(back(t, s, kk))}
    if m == "y1d":
        return {t: v - S[back(t, s, k)] for t, v in S.items() if back(t, s, k) in S}
    if m in ("sum12", "s12y"):
        sm = {}
        for t in S:
            ts = [back(t, s, j) for j in range(12)]
            if all(x in S for x in ts):
                sm[t] = sum(S[x] for x in ts)
        if m == "sum12":
            return sm
        return {t: (v / sm[back(t, s, 12)] - 1) * 100 for t, v in sm.items() if sm.get(back(t, s, 12))}
    if m == "cum12":
        out = {}
        for t in S:
            ts = [back(t, s, j) for j in range(12)]
            if all(x in S for x in ts):
                f = 1.0
                for x in ts:
                    f *= 1 + S[x] / 100
                out[t] = (f - 1) * 100
        return out
    return None


SUF = [(" 최근 12개월 합계 1년 전 대비 증감률", "s12y"), (" 전월 대비 변동률", "m1"), (" 전분기 대비 변동률", "m1"), (" 전월 대비 증감률", "m1"), (" 전분기 대비 증감률", "m1"),
       (" 1년 전 대비 변동률", "y1"), (" 1년 전 대비 증감률", "y1"), (" 최근 12개월 누적", "cum12"), (" 최근 12개월 합계", "sum12"), (" 1년 전 대비 증감", "y1d")]


def what_of(text):
    """'아파트 매매가격지수 1년 전 대비 변동률' → (set, m). 맞는 이름이 없으면 None."""
    text = text.strip()
    for suf, m in SUF:
        if text.endswith(suf) and text[: -len(suf)] in SETS:
            return SETS[text[: -len(suf)]], m
    if text in SETS:
        return SETS[text], "raw"
    return None


def subj_of(text):
    """'경북 아파트 매매가격지수 전월 대비 변동률' → (지역 코드들, set, m)."""
    for nm in sorted(REG_NAMES, key=len, reverse=True):
        if text.startswith(nm + " "):
            w = what_of(text[len(nm) + 1:])
            if w:
                return REG_NAMES[nm], w[0], w[1]
    return None


def tpos(y, m, unit):
    return "%s%02d" % (y, int(m) * 3 if unit == "분기" else int(m))


def dfor(s, m):
    return s["d"] if m in ("raw", "sum12", "y1d") else 1 if m == "s12y" or (m == "y1" and s["k"] == "amount") else 2


def pick(regs, s, m, t):
    for r in regs:
        S = meas(s, r, m)
        if S and t in S:
            return r, S
    return None, None


T_RE = r"(\d{4})년 (\d{1,2})(월|분기)"


def check(line, ctx, errs):
    """맞으면 True, 규칙이 없으면 None, 틀리면 False."""
    hit = False

    def bad(w):
        errs.append(w)
        return False
    # 1) 'YYYY년 M월 <지역> <지표>은/는 V…' (그래프 읽기 첫 줄)
    m = re.match(T_RE + r" (.+?)[은는] ([−+\-]?[\d,]+(?:\.\d+)?)", line)
    if m:
        sj = subj_of(m.group(4))
        if sj:
            hit = True
            regs, s, mm = sj
            t = tpos(m.group(1), m.group(2), m.group(3))
            r, S = pick(regs, s, mm, t)
            if S is None:
                return bad("%s %s 값이 자료에 없음" % (m.group(4), t))
            v = num(m.group(5))
            if q(S[t], dec(m.group(5))) != v:
                return bad("%s %s: 문장 %s, 자료 %s" % (m.group(4), t, m.group(5), S[t]))
            ctx.update(set=s, m=mm, reg=r, t=t, S=S)
            kind = "rate" if mm != "raw" else s["k"]
            d = dec(m.group(5))
            for word, k in (("전월", 1), ("전분기", 1), ("1년 전", yk(s))):
                pt = back(t, s, k)
                a = re.search(re.escape(word) + r" 대비 ([\d.,]+)% (상승|하락|증가|감소)", line)
                if a and kind in ("index", "amount", "price"):
                    if pt not in S or not S[pt]:
                        return bad("%s 비교 값 없음(%s)" % (word, pt))
                    g = (S[t] / S[pt] - 1) * 100
                    if q(abs(g), 1) != num(a.group(1)) or (q(g, 1) != 0 and (g > 0) != (a.group(2) in ("상승", "증가"))):
                        return bad("%s 대비: 문장 %s%% %s, 자료 %.4f" % (word, a.group(1), a.group(2), g))
                a = re.search(re.escape(word) + r"보다 ([\d.,]+)(%p|p|[^\s]*) (높아짐|낮아짐|상승|하락|증가|감소)", line)
                if a and kind == "rate":
                    if pt not in S:
                        return bad("%s 비교 값 없음(%s)" % (word, pt))
                    g = q(q(S[t], d) - q(S[pt], d), d)
                    if abs(g) != num(a.group(1)) or (g > 0) != (a.group(3) in ("높아짐", "상승", "증가")):
                        return bad("%s보다: 문장 %s, 자료 %s" % (word, a.group(0), g))
                if re.search(re.escape(word) + r"(?:과|와) 같(?:음| 수준)", line) and pt in S:
                    g = q(S[t], d) - q(S[pt], d) if kind == "rate" else q((S[t] / S[pt] - 1) * 100, 1)
                    if g != 0:
                        return bad("%s과 같다고 했으나 차이 %s" % (word, g))
    # 2) 두 지역 견주기: 'YYYY년 M월 경북은 V로 전국(W)보다 X 높음'
    m = re.match(T_RE + r" (\S+?)[은는] ([−+\-]?[\d,]+(?:\.\d+)?)\S*?(?:으로|로) (\S+?)\(([−+\-]?[\d,]+(?:\.\d+)?)[^)]*\)", line)
    if m and ctx.get("set") and m.group(4) in REG_NAMES and m.group(6) in REG_NAMES:
        hit = True
        s, mm = ctx["set"], ctx["m"]
        t = tpos(m.group(1), m.group(2), m.group(3))
        for nmx, val in ((m.group(4), m.group(5)), (m.group(6), m.group(7))):
            r, S = pick(REG_NAMES[nmx], s, mm, t)
            if S is None or q(S[t], dec(val)) != num(val):
                return bad("%s %s %s: 문장 %s, 자료 %s" % (nmx, s["nm"], t, val, None if S is None else S.get(t)))
    # 3) 고른 기간 최고·최저(그달 값이 맞는지)
    for word, yy, mo, unit, val in re.findall(r"(최고|최저)는 (\d{4})년 (\d{1,2})(월|분기)의 ([−+\-]?[\d,]+(?:\.\d+)?)", line):
        if ctx.get("S") is None:
            continue
        hit = True
        tt = tpos(yy, mo, unit)
        if tt not in ctx["S"] or q(ctx["S"][tt], dec(val)) != num(val):
            return bad("%s %s: 문장 %s, 자료 %s" % (word, tt, val, ctx["S"].get(tt)))
    # 4) 순위: '<때> <지표> 상위는 A(v), B(v), C(v), 가장 낮은 곳은 Z(v)' / 지도: '가장 높은 곳은 A·B(v), 가장 낮은 곳은 C(v)'
    m = re.match(T_RE + r" (.+?) 상위는 (.+), 가장 낮은 곳은 (\S+)\(([^)]+)\)", line)
    if m:
        w = what_of(m.group(4))
        if w:
            hit = True
            s, mm = w
            t = tpos(m.group(1), m.group(2), m.group(3))
            ctx.update(rank=(s, mm, t))
            pairs = re.findall(r"([^\s,(]+)\(([−+\-]?[\d,]+(?:\.\d+)?)[^)]*\)", m.group(5)) + [(m.group(6), re.match(r"[−+\-]?[\d,]+(?:\.\d+)?", m.group(7)).group(0))]
            for nmx, val in pairs:
                if nmx not in REG_NAMES:
                    continue
                r, S = pick(REG_NAMES[nmx], s, mm, t)
                if S is None or q(S[t], dec(val)) != num(val):
                    return bad("%s %s: 문장 %s, 자료 %s" % (nmx, t, val, None if S is None else S.get(t)))
    m = re.match(T_RE + r" 전국 (.+?)[은는] ([−+\-]?[\d,]+(?:\.\d+)?)", line)
    if m:
        w = what_of(m.group(4))
        if w:
            hit = True
            s, mm = w
            t = tpos(m.group(1), m.group(2), m.group(3))
            S = meas(s, "00", mm)
            ctx.update(map=(s, mm, t))
            if not S or t not in S or q(S[t], dec(m.group(5))) != num(m.group(5)):
                return bad("전국 %s %s: 문장 %s, 자료 %s" % (m.group(4), t, m.group(5), None if not S else S.get(t)))
    for key in ("map", "rank"):
        if ctx.get(key) and re.search(r"가장 높은 곳은|가장 낮은 곳은|\d+위", line) and not re.match(T_RE + r" .+ 상위는", line):
            s, mm, t = ctx[key]
            d = dfor(s, mm)
            for names, val in re.findall(r"([가-힣·()]+?)\(([−+\-]?[\d,]+(?:\.\d+)?)[^)]*\)", line):
                for nmx in names.replace("가장 높은 곳은 ", "").replace("가장 낮은 곳은 ", "").split("·"):
                    nmx = nmx.strip()
                    if nmx not in REG_NAMES:
                        continue
                    hit = True
                    r, S = pick(REG_NAMES[nmx], s, mm, t)
                    if S is None or q(S[t], dec(val)) != num(val):
                        return bad("%s %s %s: 문장 %s, 자료 %s" % (nmx, s["nm"], t, val, None if S is None else S.get(t)))
            mm2 = re.search(r"(\S+?)[은는] (\d+)(?:개 시도|곳) 가운데 (\d+)위", line)
            if mm2 and mm2.group(1) in REG_NAMES:
                hit = True
                vals = {}
                for c, nmx in FULLN.items():
                    if c in ("00", "19"):
                        continue
                    S = meas(s, c, mm)
                    if S and t in S:
                        vals[c] = S[t]  # 화면(GBR.rank)처럼 반올림 전 값으로 순위
                me = next(iter(REG_NAMES[mm2.group(1)]))
                if me in vals:
                    rank = 1 + sum(1 for v in vals.values() if v > vals[me])
                    if rank != int(mm2.group(3)) or len(vals) != int(mm2.group(2)):
                        return bad("%s 순위: 문장 %s위/%s곳, 자료 %s위/%s곳" % (mm2.group(1), mm2.group(3), mm2.group(2), rank, len(vals)))
            break
    # 5) 연속: '<지역> <지표>(은|는) 최근 N개월 연속 전월보다 상승|하락' / 경기 신호 'N개월 연속 상승'
    m = re.match(r"(.+?)[은는] 최근 (\d+)(개월|개 분기) 연속 (?:전월|전분기)보다 (상승|하락)", line)
    if m:
        sj = subj_of(m.group(1) + " 전월 대비 변동률") or subj_of(m.group(1) + " 전분기 대비 변동률")
        if sj:
            hit = True
            regs, s, _ = sj
            r, S = pick(regs, s, "m1", s["last"])
            if S is None:
                return bad("연속: 자료 없음")
            n = run(S, 2)
            if n[0] != int(m.group(2)) or (n[1] > 0) != (m.group(4) == "상승"):
                return bad("연속: 문장 %s%s %s, 자료 %s" % (m.group(2), m.group(3), m.group(4), n))
    return True if hit else None


def run(S, d):
    ts = sorted(S)
    n, s0 = 0, 0
    for t in reversed(ts):
        x = q(S[t], d)
        sg = 1 if x > 0 else -1 if x < 0 else 0
        if not sg:
            break
        if not s0:
            s0 = sg
        if sg != s0:
            break
        n += 1
    return n, s0


def latest():
    return max((s["last"] for s in SETS.values()), default="000000")
