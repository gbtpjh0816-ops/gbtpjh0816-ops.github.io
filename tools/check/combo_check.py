"""여러 업종·지역·기간·통계 조합 자동 검증(자체 모니터링)

화면(산업분류별 분석의 「여러 업종 골라 보기」·견줄 지역)이 쓰는 계산 엔진(assets/explore.js의 kAgg·getCmp)을
사이트에서 그대로 돌린 값과, 이 파일이 지역 자료(data/region/r·c, 원자료와는 raw_vs_site.py가 매일 전수 대조)를
따로 읽어 같은 규칙으로 처음부터 다시 계산한 값을 하나하나 맞춰 본다.

  · 유형 전부: 통계(전국사업체조사·광업·제조업조사·경상북도 사업체조사·사업체노동실태현황) × 지역 단위(전국·시도·권역·시군구)
    × 분류 단계(대·중·소·세·세세분류, 섞기) × 기간(자동·전체·한 해 차이) × 보완 추정(켬·끔)
  · 무작위 조합: 지역 250곳·업종 코드 1~8개(상위·하위 함께, 산업테마 정의 포함)·기간·추정을 섞어 수천~수만 개
  · 견줄 지역: 17개 시도·5극3특 권역·시도 안 시군구(비교 파일), 직접 고른 지역(지역 자료)
  값: 연도별 합계(종사자·사업체), 비공개 제외·추정 업종, 지역 안 비중, 기준 지역 대비, 입지계수, 연평균 증가율, 지역할당효과, 업종별 값

결과는 data/check/combo.json, 틀린 값이 하나라도 있으면 종료 코드 1(자동 작업 실패 → 예비 사이트로 넘기지 않음).
실행: 저장소 맨 위에서 python3 -m http.server 8765 를 띄운 뒤
      python3 tools/check/combo_check.py [--n 20000] [--cmp 1500] [--seed 7]
"""
import argparse
import json
import math
import os
import random
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DR = ROOT / "data" / "region"
BASE = os.environ.get("BASE", "http://127.0.0.1:8765/")
OUT = ROOT / "data" / "check" / "combo.json"
KST = timezone(timedelta(hours=9))

IDX = json.loads((DR / "index.json").read_text(encoding="utf-8"))
KSIC = json.loads((DR / "ksic.json").read_text(encoding="utf-8"))
BY = {r["id"]: r for r in IDX["regions"]}
YEARS = IDX["years"]
_F, _C = {}, {}


def is_group(r):
    return bool(r) and r.get("group") is True


def F(rid):
    if rid not in _F:
        p = DR / "r" / (rid + ".json")
        _F[rid] = json.loads(p.read_text(encoding="utf-8")) if p.exists() else None
    return _F[rid]


def cmpfile(name):
    if name not in _C:
        p = DR / "c" / name
        _C[name] = json.loads(p.read_text(encoding="utf-8")) if p.exists() else None
    return _C[name]


def jround(x):  # 자바스크립트 Math.round(0.5는 올림)
    return math.floor(x + 0.5)


def parent_of(c):
    if c == "0":
        return None
    n = len(c)
    return "0" if n == 1 else c[0] if n == 3 else c[:-1]


def is_anc(p, c):
    x = parent_of(c)
    while x is not None and x != "0":
        if x == p:
            return True
        x = parent_of(x)
    return False


def kcode(c):
    return "" if c == "0" else c if len(c) == 1 else c[1:]


KFULL = {kcode(k): k for k in KSIC if k[:1].isalpha() and (len(k) == 1 or k[1:].isdigit())}


def kfull(x):
    t = str(x).strip().upper()
    return KFULL.get(t)


def grp_clean(codes):
    u = []
    for c in codes:
        if c and c not in ("0", "@") and c in KSIC and c not in u:
            u.append(c)
    return sorted(c for c in u if not any(p != c and is_anc(p, c) for p in u))


class Block:
    """화면의 block()과 같은 모양: 업종 코드 → [계열][해]. keys는 화면에서 셀 수 있는(열거되는) 코드"""

    def __init__(self, rid, ds):
        f = F(rid)
        raw = f.get(ds) if f else None
        self.ok = raw is not None
        if not self.ok:
            return
        self.d = dict(raw)
        self.keys = [k for k in raw.keys() if not k.startswith("_")]
        if "0" not in self.d and "T" in self.d and "전체" in (KSIC.get("T") or "전체"):
            self.d["0"] = self.d.pop("T")  # 경상북도 사업체조사 총계(대분류 T와 다름)
            self.keys = [k for k in self.keys if k != "T"]
        if "0" not in self.d:  # 경상북도 사업체조사: 대분류를 더해 전체
            top = [k for k in self.keys if parent_of(k) == "0"]
            n = len(self.d[top[0]]) if top else 0
            yl = len(self.d[top[0]][0]) if n else 0
            s = []
            for si in range(n):
                row = []
                for y in range(yl):
                    t, ok = 0, True
                    for c in top:
                        x = self.d[c][si][y]
                        if x is None:
                            ok = False
                        else:
                            t += x
                    row.append(t if ok else None)
                s.append(row)
            self.d["0"] = s

    def v(self, c, si, yi):
        r = self.d.get(c)
        return r[si][yi] if r and si < len(r) and r[si] else None


def grp_inject(rid, ds, codes, est):
    """화면 grpInject와 같은 규칙으로 묶음 값을 만든다 → (합계[계열][해], 비공개 코드[해], 추정 수[해]) 또는 None"""
    b = Block(rid, ds)
    if not b.ok:
        return b, None
    cs = codes
    ys = YEARS.get(ds, [])
    strict = ds == "mmc"
    first = next((k for k in b.keys if b.d.get(k) and b.d[k][0] is not None), None)
    if not cs or not b.keys or first is None:
        return b, None
    ns, yl = len(b.d[first]), len(b.d[first][0])
    pub = {}

    def lv_pub(ln, yi):
        k = (ln, yi)
        if k not in pub:
            pub[k] = any(len(c) == ln and b.d[c] and len(b.d[c]) > 1 and b.d[c][1] and b.d[c][1][yi] is not None for c in b.keys)
        return pub[k]

    R = BY.get(rid)
    src = R["parent"] if R and R.get("level") == 2 and not is_group(R) else rid
    fs = F(src)
    sb = fs.get("est") if fs else None
    sys_ = YEARS.get("est", [])

    def share(c, a, si, y):
        if not sb or not sb.get(c) or not sb.get(a) or si >= len(sb[c]) or not sb[c][si]:
            return None
        best = None
        for k, yy in enumerate(sys_):
            x = sb[c][si][k]
            t = sb[a][si][k] if si < len(sb[a]) and sb[a][si] else None
            if x is not None and t:
                d = abs(yy - y)
                if best is None or d < best[2] or (d == best[2] and yy > best[1]):
                    best = (x / t, yy, d)
        return best

    def val(c, si, yi):
        if lv_pub(len(c), yi):
            r = b.d.get(c)
            if r and si < len(r) and r[si]:
                return r[si][yi], False, False
            return 0, False, False
        if strict or not est:
            return None, True, False
        a = parent_of(c)
        while a and a != "0":
            if lv_pub(len(a), yi):
                ra = b.d.get(a)
                if not ra or si >= len(ra) or not ra[si]:
                    return 0, False, False
                if ra[si][yi] is None:
                    a = parent_of(a)
                    continue
                sh = share(c, a, si, ys[yi])
                if not sh:
                    return None, False, False
                return ra[si][yi] * sh[0], False, True
            a = parent_of(a)
        return None, True, False

    s, miss, gest, ok = [], [], [], False
    for si in range(ns):
        row = []
        for y in range(yl):
            t, nul, none, ne = 0, [], 0, 0
            for c in cs:
                x, isnone, ise = val(c, si, y)
                if x is None:
                    nul.append(c)
                    if isnone:
                        none += 1
                else:
                    t += x
                    if ise:
                        ne += 1
            bad = len(nul) == len(cs) or (strict and nul) or none > 0
            row.append(None if bad else jround(t))
            if not bad:
                ok = True
            if si == 1:
                miss.append(nul)
                gest.append(ne)
        s.append(row)
    if not ok:
        return b, None
    return b, (s, miss, gest)


def growth(a, b, n):
    if a is None or b is None or not (n > 0) or not (a > 0) or b < 0:
        return None
    return -100.0 if b == 0 else ((b / a) ** (1 / n) - 1) * 100


def kspan(ys, y0, y1):
    n = len(ys)
    i1 = n - 1
    if y1:
        i1 = 0
        for i in range(n - 1, -1, -1):
            if ys[i] <= y1:
                i1 = i
                break
    i0 = max(0, i1 - 5)
    if y0:
        i0 = i1
        for i in range(0, i1 + 1):
            if ys[i] >= y0:
                i0 = i
                break
    if i0 >= i1 and i1 > 0:
        i0 = i1 - 1
    return i0, i1


def ref_of(ds):
    return "37" if ds == "gbs" else "00"


def lq1(b, rb, c, si, yi):
    a, at, n, nt = b.v(c, si, yi), b.v("0", si, yi), rb.v(c, si, yi), rb.v("0", si, yi)
    if a is None or not at or not n or not nt:
        return None
    return (a / at) / (n / nt)


def agg(q):
    """화면 kAgg와 같은 값을 지역 자료에서 처음부터 다시 계산"""
    sel = [kfull(c) for c in q["codes"]]
    sel = [c for c in sel if c]
    codes = grp_clean(sel)
    ds, rid = q["ds"], q["rid"]
    ys = YEARS.get(ds, [])
    i0, i1 = kspan(ys, q.get("y0"), q.get("y1"))
    est = q.get("est", True) is not False
    b, g = grp_inject(rid, ds, codes, est)
    ref = ref_of(ds)
    rb, ng = grp_inject(ref, ds, codes, est)
    o = {"ok": g is not None and len(g[0]) > 1, "i0": i0, "i1": i1, "codes": codes}
    if not o["ok"]:
        return o
    gs = g[0][1]
    ngs = ng[0][1] if ng else None
    e1 = gs[i1]
    j0 = i0
    while j0 < i1 and gs[j0] is None:
        j0 += 1
    e0 = gs[j0]
    yrs = ys[i1] - ys[j0]
    t1, nt1 = b.v("0", 1, i1), rb.v("0", 1, i1)
    ne1 = ngs[i1] if ngs else None
    ne0 = ngs[j0] if ngs else None
    n1 = g[0][0][i1] if g[0][0] else None
    is_ref = rid == ref
    o.update(j0=j0, e1=e1, e0=e0, n1=n1, t1=t1, nt1=nt1, ne1=ne1, ne0=ne0)
    o["cg"] = growth(e0, e1, yrs) if yrs > 0 else None
    o["ncg"] = growth(ne0, ne1, yrs) if yrs > 0 and ngs else None
    o["sh"] = e1 / t1 * 100 if e1 is not None and t1 else None
    o["nsh"] = e1 / ne1 * 100 if (not is_ref and e1 is not None and ne1) else None
    o["lq"] = (e1 / t1) / (ne1 / nt1) if (not is_ref and e1 is not None and t1 and ne1 and nt1) else None
    o["rs"] = e0 * ((e1 / e0 - 1) - (ne1 / ne0 - 1)) if (not is_ref and yrs > 0 and e0 and e0 > 0 and e1 is not None and ne0 and ne0 > 0 and ne1 is not None) else None
    o["gs"], o["gn"], o["ngs"] = gs, g[0][0], ngs
    o["miss1"] = g[1][i1]
    o["est1"], o["est0"] = g[2][i1], g[2][j0]
    pubk = {}

    def pub(ln, yi):
        k = (ln, yi)
        if k not in pubk:
            pubk[k] = any(len(x) == ln and x[:1].isalpha() and b.v(x, 1, yi) is not None for x in b.keys if (len(x) == 1 or x[1:].isdigit()))
        return pubk[k]

    parts = []
    for c in sel:
        has = c in b.d and c in b.keys
        pb = pub(len(c), i1)
        se = b.d[c][1] if has else None
        x1 = se[i1] if se else (0 if pb else None)
        k0 = i0
        while se and k0 < i1 and se[k0] is None:
            k0 += 1
        nr = rb.d[c][1] if rb.d.get(c) else None
        up = next((p for p in sel if p != c and is_anc(p, c)), None)
        parts.append({
            "c": c, "e1": x1, "n1": (b.d[c][0][i1] if has and b.d[c][0] else (0 if pb else None)),
            "st": "미공표" if not pb else ("비공개" if has and x1 is None else None), "up": up,
            "gsh": x1 / e1 * 100 if (x1 is not None and e1 and not up) else None,
            "sh": x1 / t1 * 100 if (x1 is not None and t1) else None,
            "lq": lq1(b, rb, c, 1, i1) if (not is_ref and has and x1 is not None) else None,
            "cg": growth(se[k0], x1, ys[i1] - ys[k0]) if (se and k0 < i1) else None, "y0": ys[k0],
            "ncg": growth(nr[k0], nr[i1], ys[i1] - ys[k0]) if (nr and se and k0 < i1) else None,
        })
    o["parts"] = parts
    return o


def cmp_rows(q):
    """화면 kCmpRows('@', …)와 같은 값: 비교 파일(17개 시도·권역·시군구) 또는 지역 자료(직접 고른 지역)"""
    sel = [c for c in (kfull(x) for x in q["codes"]) if c]
    codes = grp_clean(sel)
    ds, rid = q["ds"], q["rid"]
    ys = YEARS.get(ds, [])
    i0, i1 = kspan(ys, q.get("y0"), q.get("y1"))
    est = q.get("est", True) is not False
    rb, ng = grp_inject(ref_of(ds), ds, codes, est)
    ne = ng[0][1][i1] if ng else None
    nt = rb.v("0", 1, i1)

    def lq_of(e, t):
        return (e / t) / (ne / nt) if (e is not None and t and ne and nt) else None

    def gro(se):
        if not se:
            return None
        j = i0
        while j < i1 and se[j] is None:
            j += 1
        return growth(se[j], se[i1], ys[i1] - ys[j]) if j < i1 else None

    R1 = BY[rid]
    st = q.get("set", "auto")
    if st == "auto":
        st = "kw" if is_group(R1) else "sgg" if R1["level"] == 2 else "sido"
    if st == "own":
        rows = []
        for id_ in q.get("ids", []):
            if id_ not in BY:
                continue
            b, g = grp_inject(id_, ds, codes, est)
            if not b.ok:
                rows.append({"id": id_, "e": None})
                continue
            se = g[0][1] if g else None
            e = se[i1] if se else None
            t = b.v("0", 1, i1)
            rows.append({"id": id_, "e": e, "t": t, "sh": e / t * 100 if (e is not None and t) else None, "lq": lq_of(e, t), "cg": gro(se), "miss": len(g[1][i1]) if g else 0})
        return {"rows": rows}
    par = "00" if st == "sido" else "kw" if st == "kw" else (R1["parent"] if R1["level"] == 2 else R1["id"] if R1["level"] == 1 and not is_group(R1) else None)
    if not par:
        return {"err": True}
    base = cmpfile(f"{ds}-{par}.json")
    if base is None:
        return {"err": True}
    deep = any(len(c) >= 4 for c in codes)
    xf = cmpfile(f"{ds}-{par}-x.json") if deep else None
    strict = ds == "mmc"
    fp = F(par) if (len(par) == 2 and par.isdigit() and par != "00") else None
    sb = fp.get("est") if fp else None
    sys_ = YEARS.get("est", [])
    li = len(ys) - 1
    rows = []
    for id_ in base:
        d = dict(base[id_])
        if xf and id_ in xf:
            d.update(xf[id_])
        if "0" not in d and d.get("T") and "전체" in (KSIC.get("T") or ""):
            d["0"] = d.pop("T")
        anyk = next((k for k in d if d[k]), None)
        if anyk is None or id_ not in BY:
            if id_ in BY:
                rows.append({"id": id_, "e": None})
            continue
        n = len(d[anyk])

        def lv_ser(ln, y):
            return any(len(k) == ln and k != "0" and d[k] and d[k][n - 1] and d[k][n - 1][y] is not None for k in d)

        def lv_last(ln, si):
            return any(len(k) == ln and k != "0" and d[k] and d[k][si] is not None for k in d)

        def share(c, a, si, y):
            best = None
            if sb is not None:
                if not sb.get(c) or not sb.get(a):
                    return None
                for k, yy in enumerate(sys_):
                    x, t = sb[c][si][k], sb[a][si][k]
                    if x is not None and t:
                        dd = abs(yy - y)
                        if best is None or dd < best[2] or (dd == best[2] and yy > best[1]):
                            best = (x / t, yy, dd)
            elif d.get(c) and d.get(a) and d[c][n - 1] and d[a][n - 1]:
                for k, yy in enumerate(ys):
                    x, t = d[c][n - 1][k], d[a][n - 1][k]
                    if x is not None and t:
                        dd = abs(yy - y)
                        if best is None or dd < best[2] or (dd == best[2] and yy > best[1]):
                            best = (x / t, yy, dd)
            return best[0] if best else None

        def one(c, getv, publv, si, y):
            if publv(len(c)):
                return getv(c) if d.get(c) else 0
            if strict or not est:
                return None
            a = parent_of(c)
            while a and a != "0":
                if publv(len(a)):
                    if not d.get(a):
                        return 0
                    av = getv(a)
                    if av is None:
                        a = parent_of(a)
                        continue
                    sh = share(c, a, si, y)
                    return None if sh is None else av * sh
                a = parent_of(a)
            return None

        ssum, mis = [], []
        for y in range(len(ys)):
            t2, ok2, inc2, m2 = 0, True, 0, 0
            for c in codes:
                x = one(c, lambda qq: d[qq][n - 1][y] if d[qq][n - 1] else None, lambda L: lv_ser(L, y), 1, ys[y])
                if x is None:
                    if lv_ser(len(c), y) and d.get(c) and d[c][n - 1] and d[c][n - 1][y] is None:
                        m2 += 1
                    else:
                        ok2 = False
                else:
                    t2 += x
                    inc2 += 1
            ssum.append(jround(t2) if (ok2 and inc2) else None)
            mis.append(m2)
        e = ssum[i1]
        row0 = d.get("0") or (d.get("T") if ("T" in d and "전체" in (KSIC.get("T") or "")) else None)
        if row0:
            t = row0[-1][i1]
        else:
            t = sum((d[k][-1][i1] or 0) for k in d if len(k) == 1 and k not in ("T", "@") and d[k] and d[k][-1])
        rows.append({"id": id_, "e": e, "t": t, "sh": e / t * 100 if (e is not None and t) else None, "lq": lq_of(e, t), "cg": gro(ssum), "miss": mis[i1]})
    return {"rows": rows}


# ───── 조합 만들기 ─────
LV_W = [(6, 0.42), (5, 0.2), (4, 0.15), (3, 0.15), (1, 0.08)]
ALL_CODES = [k for k in KSIC if k[:1].isalpha() and (len(k) == 1 or k[1:].isdigit()) and len(k) in (1, 3, 4, 5, 6)]
BY_LEN = {L: [k for k in ALL_CODES if len(k) == L] for L in (1, 3, 4, 5, 6)}


def themes():
    p = ROOT / "data" / "theme" / "themes.json"
    if not p.exists():
        return []
    t = json.loads(p.read_text(encoding="utf-8"))
    out = []
    for f in t.get("frames", []):
        for g in f.get("groups", []):
            if g.get("codes"):
                out.append(g["codes"])
    return out


def rnd_codes(rng, th):
    if th and rng.random() < 0.12:
        return list(rng.choice(th))
    k = rng.choice([1, 1, 2, 2, 3, 4, 5, 6, 8])
    out = []
    for _ in range(k):
        r, acc = rng.random(), 0
        for L, w in LV_W:
            acc += w
            if r <= acc:
                break
        c = rng.choice(BY_LEN[L])
        out.append(c)
        if L < 6 and rng.random() < 0.2:  # 상위·하위 함께 고르기
            kids = [x for x in ALL_CODES if x != c and x.startswith(c) and len(x) > len(c)]
            if kids:
                out.append(rng.choice(kids))
    seen = []
    for c in out:
        if c not in seen:
            seen.append(c)
    return [kcode(c) for c in seen]


def rnd_period(rng, ys):
    r = rng.random()
    if r < 0.3 or len(ys) < 2:
        return None, None
    if r < 0.4:
        return ys[0], ys[-1]
    a, b = sorted(rng.sample(ys, 2))
    return a, b


def dsets(rid):
    f = F(rid)
    return [d for d in ("est", "mmc", "gbs", "moel") if f and f.get(d)]


def make_combos(n, seed):
    rng = random.Random(seed)
    th = themes()
    regs = [r["id"] for r in IDX["regions"] if F(r["id"])]
    qs = []
    # 유형 전부: 통계 × 지역 단위 × 분류 단계 × 기간 × 보완 추정
    samples = {"0": ["00"], "1": ["37", "11", "26"], "g": ["daegyeong", "sudo"], "2": ["37050", "38110", "31070", "11010"]}
    for lvkey, ids in samples.items():
        for rid in ids:
            for ds in dsets(rid):
                ys = YEARS[ds]
                for L in (1, 3, 4, 5, 6):
                    for est in (True, False):
                        for per in ((None, None), (ys[0], ys[-1]), (ys[-2], ys[-1])):
                            codes = [kcode(c) for c in rng.sample(BY_LEN[L], min(3, len(BY_LEN[L])))]
                            qs.append({"rid": rid, "ds": ds, "codes": codes, "y0": per[0], "y1": per[1], "est": est, "kind": "type"})
    # 무작위
    while len(qs) < n:
        rid = rng.choice(regs)
        dl = dsets(rid)
        if not dl:
            continue
        ds = rng.choice(dl)
        y0, y1 = rnd_period(rng, YEARS[ds])
        qs.append({"rid": rid, "ds": ds, "codes": rnd_codes(rng, th), "y0": y0, "y1": y1, "est": rng.random() < 0.8, "kind": "rnd"})
    return qs


def make_cmp(n, seed):
    rng = random.Random(seed + 1)
    th = themes()
    regs = [r["id"] for r in IDX["regions"] if F(r["id"])]
    qs = []
    while len(qs) < n:
        rid = rng.choice(regs)
        dl = dsets(rid)
        if not dl:
            continue
        ds = rng.choice(dl)
        st = rng.choice(["auto", "sido", "kw", "sgg", "own"])
        ids = rng.sample(regs, rng.randint(2, 6)) if st == "own" else []
        y0, y1 = rnd_period(rng, YEARS[ds])
        qs.append({"rid": rid, "ds": ds, "codes": rnd_codes(rng, th), "y0": y0, "y1": y1, "est": rng.random() < 0.8, "set": st, "ids": ids})
    return qs


# ───── 비교 ─────
def same(a, b):
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) <= 1e-7 * max(1.0, abs(a), abs(b))
    return a == b


SCAL = ["j0", "e1", "e0", "n1", "t1", "nt1", "ne1", "ne0", "cg", "ncg", "sh", "nsh", "lq", "rs", "est1", "est0"]
PART = ["e1", "n1", "st", "up", "gsh", "sh", "lq", "cg", "y0", "ncg"]


def diff_agg(site, mine):
    out = []
    if bool(site.get("ok")) != bool(mine.get("ok")):
        return ["ok: 화면 %s, 다시 계산 %s" % (site.get("ok"), mine.get("ok"))]
    if site.get("codes") != mine.get("codes"):
        out.append("합산 코드: 화면 %s, 다시 계산 %s" % (site.get("codes"), mine.get("codes")))
    if not mine.get("ok"):
        return out
    for k in SCAL:
        if not same(site.get(k), mine.get(k)):
            out.append("%s: 화면 %s, 다시 계산 %s" % (k, site.get(k), mine.get(k)))
    for k in ("gs", "gn", "ngs"):
        a, b = site.get(k) or [], mine.get(k) or []
        if len(a) != len(b) or any(not same(x, y) for x, y in zip(a, b)):
            out.append("%s: 화면 %s, 다시 계산 %s" % (k, a, b))
    if sorted(site.get("miss1") or []) != sorted(mine.get("miss1") or []):
        out.append("비공개 제외: 화면 %s, 다시 계산 %s" % (site.get("miss1"), mine.get("miss1")))
    sp, mp = site.get("parts") or [], mine.get("parts") or []
    if len(sp) != len(mp):
        out.append("업종 수: 화면 %d, 다시 계산 %d" % (len(sp), len(mp)))
    for a, b in zip(sp, mp):
        for k in PART:
            if not same(a.get(k), b.get(k)):
                out.append("%s %s: 화면 %s, 다시 계산 %s" % (b["c"], k, a.get(k), b.get(k)))
    return out


def diff_cmp(site, mine):
    if site.get("err") or mine.get("err"):
        return [] if (bool(site.get("err")) == bool(mine.get("err"))) else ["비교 자료 유무: 화면 %s, 다시 계산 %s" % (site.get("err"), mine.get("err"))]
    a = {r["id"]: r for r in site.get("rows", [])}
    b = {r["id"]: r for r in mine.get("rows", [])}
    out = []
    if set(a) != set(b):
        out.append("지역 목록: 화면 %s, 다시 계산 %s" % (sorted(set(a) - set(b)), sorted(set(b) - set(a))))
    for k in sorted(set(a) & set(b)):
        for f in ("e", "t", "sh", "lq", "cg", "miss"):
            if f == "t" and a[k].get("e") is None:
                continue
            x, y = a[k].get(f), b[k].get(f)
            if f == "miss":
                x, y = x or 0, y or 0
            if not same(x, y):
                out.append("%s %s: 화면 %s, 다시 계산 %s" % (k, f, x, y))
    return out


def run_site(qs, fn, batch=150):
    from playwright.sync_api import sync_playwright
    res = []
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(service_workers="block", bypass_csp=True)  # 시험 도구의 대기 함수(문자열 실행)가 화면 보안 정책에 막히지 않게
        ctx.route("**/*goatcounter*", lambda r: r.abort())
        pg = ctx.new_page()
        pg.goto(BASE + "?combo=1#home", wait_until="load")
        pg.wait_for_function("!!(window.GBX && window.GBX." + fn + ")", timeout=60000)
        for i in range(0, len(qs), batch):
            part = qs[i:i + batch]
            r = pg.evaluate("async (qs) => { const out = []; for (const q of qs) { try { out.push(await window.GBX.%s(q)); } catch (e) { out.push({ err: String(e && e.message || e) }); } } return out; }" % fn, part)
            res.extend(r)
            print(f"  {fn}: {min(i + batch, len(qs))}/{len(qs)}", flush=True)
        br.close()
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=int(os.environ.get("COMBO_N", "12000")))
    ap.add_argument("--cmp", type=int, default=int(os.environ.get("COMBO_CMP", "1200")))
    ap.add_argument("--seed", type=int, default=int(os.environ.get("COMBO_SEED", datetime.now(KST).strftime("%Y%m%d"))))
    a = ap.parse_args()
    qs = make_combos(a.n, a.seed)
    cq = make_cmp(a.cmp, a.seed)
    print(f"조합 {len(qs):,}개(유형 {sum(1 for q in qs if q['kind'] == 'type'):,}개), 견줄 지역 {len(cq):,}개, 씨앗 {a.seed}", flush=True)
    site = run_site(qs, "calc")
    sitec = run_site(cq, "calcCmp", batch=60)
    fails, okn, nok = [], 0, 0
    for q, s in zip(qs, site):
        m = agg(q)
        d = ["실행 오류: " + s["err"]] if s.get("err") else diff_agg(s, m)
        if d:
            fails.append({"q": q, "diff": d[:6]})
        elif m.get("ok"):
            okn += 1
        else:
            nok += 1
    cf, cok = [], 0
    for q, s in zip(cq, sitec):
        m = cmp_rows(q)
        d = ["실행 오류: " + s["err"]] if (s.get("err") and not isinstance(s.get("err"), bool) and "비교 자료" not in s["err"] and "지역을 더하세요" not in s["err"] and "먼저 고르세요" not in s["err"]) else diff_cmp({"err": True} if s.get("err") else s, m)
        if d:
            cf.append({"q": q, "diff": d[:6]})
        else:
            cok += 1
    rep = {"checked_at": datetime.now(KST).strftime("%Y-%m-%d %H:%M"), "seed": a.seed, "combos": len(qs), "computed": okn, "not_computable": nok,
           "fail": len(fails), "cmp": len(cq), "cmp_ok": cok, "cmp_fail": len(cf), "ok": not fails and not cf, "examples": (fails + cf)[:30]}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(rep, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"조합 {len(qs):,}개: 일치 {okn:,}개 · 둘 다 계산 불가(미공표 등) {nok:,}개 · 틀림 {len(fails):,}개 / 견줄 지역 {len(cq):,}개: 일치 {cok:,}개 · 틀림 {len(cf):,}개")
    for f in (fails + cf)[:12]:
        print(" ✗", json.dumps(f["q"], ensure_ascii=False), "\n   ", "\n    ".join(f["diff"]))
    sys.exit(0 if rep["ok"] else 1)


if __name__ == "__main__":
    main()
