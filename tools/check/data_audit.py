"""사이트 자료 전수 점검(변수 단위)
data/ 아래 저장소에 올라간 모든 자료 파일(JSON·JSON.gz·CSV·CSV.gz)을 하나도 빼지 않고 열어,
파일 구조를 따라 내려가며 '변수'(같은 자리에 오는 값들의 모임)마다 다음을 센다.
  - 값 개수, 빈 값(null·빈 글자), 숫자가 아닌 숫자(NaN·Infinity·'nan'·'undefined' 같은 글자), 숫자·글자 섞임
  - 숫자: 최솟값·최댓값·중앙값, 음수 개수, 중앙값에서 크게 벗어난 값(중앙절대편차 50배 초과) 개수와 예시
  - 날짜처럼 생긴 값(YYYYMMDD·YYYY-MM-DD·YYYYMM): 있을 수 없는 날짜, 오늘보다 뒤의 날짜
  - 글자: 깨진 글자(�), 앞뒤 공백
자료집(데이터셋)은 경로의 숫자·코드 부분을 # 으로 바꿔 묶는다(예: data/rtms/geo/apt/#.json.gz).
사전형(dict) 가운데 열쇠가 코드·날짜처럼 생긴 것은 {코드} 로, 목록은 [] 로 묶는다.
'cols'+'rows' 꼴(열 이름 + 행 목록)은 열 이름을 변수 이름으로 쓴다.
결과: tools/check/sim_out/data_audit.json (변수 목록 전체와 문제 목록)
실행: python3 tools/check/data_audit.py
"""
import csv
import datetime as dt
import gzip
import io
import json
import math
import os
import random
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tools/check/sim_out"
TODAY = dt.date.today()
CODEKEY = re.compile(r"^([0-9A-Z]{2,12}|[0-9]{2,}[0-9A-Za-z_.-]*|[A-Z]?[0-9][0-9A-Z]{3,})$")
NANLIKE = {"nan", "NaN", "NAN", "None", "none", "null", "NULL", "undefined", "Infinity", "-Infinity", "inf", "-inf", "#N/A", "N/A", "#VALUE!", "#DIV/0!"}
DATE8 = re.compile(r"^(19|20)\d{6}$")
DATE10 = re.compile(r"^(19|20)\d{2}-\d{2}-\d{2}")
YM6 = re.compile(r"^(19|20)\d{4}$")
RES = 4000  # 변수마다 남기는 숫자 표본 수(중앙값·편차 계산용)


def dskey(p):
    s = str(p.relative_to(ROOT))
    s = re.sub(r"(?<=/)[0-9A-Za-z_]*\d[0-9A-Za-z_]*(?=(\.json|\.csv|\.json\.gz|\.csv\.gz|/))", "#", s)
    return s


class Var:
    __slots__ = ("n", "null", "nanlike", "num", "str", "bool", "obj", "neg", "zero", "mn", "mx", "mnw", "mxw", "smp", "seen", "baddate", "future", "broken", "space", "ex", "files")

    def __init__(self):
        self.n = self.null = self.nanlike = self.num = self.str = self.bool = self.obj = self.neg = self.zero = 0
        self.mn = math.inf; self.mx = -math.inf; self.mnw = self.mxw = ""
        self.smp = []; self.seen = 0; self.baddate = 0; self.future = 0; self.broken = 0; self.space = 0
        self.ex = {}; self.files = 0

    def addnum(self, x, where):
        self.num += 1
        if x < 0: self.neg += 1
        if x == 0: self.zero += 1
        if x < self.mn: self.mn, self.mnw = x, where
        if x > self.mx: self.mx, self.mxw = x, where
        self.seen += 1
        if len(self.smp) < RES: self.smp.append(x)
        else:
            j = random.randrange(self.seen)
            if j < RES: self.smp[j] = x

    def note(self, kind, where, val):
        if kind not in self.ex: self.ex[kind] = (where, str(val)[:60])


V = defaultdict(Var)


def chkdate(v, s, where):
    try:
        if DATE8.match(s): d = dt.date(int(s[:4]), int(s[4:6]), int(s[6:8]))
        elif DATE10.match(s): d = dt.date(int(s[:4]), int(s[5:7]), int(s[8:10]))
        elif YM6.match(s):
            m = int(s[4:6])
            if not 1 <= m <= 12: raise ValueError
            d = dt.date(int(s[:4]), m, 1)
        else: return
    except ValueError:
        v.baddate += 1; v.note("있을 수 없는 날짜", where, s); return
    if d > TODAY + dt.timedelta(days=400):
        v.future += 1; v.note("먼 미래 날짜", where, s)


def leaf(path, x, where):
    v = V[path]; v.n += 1
    if x is None: v.null += 1; return
    if isinstance(x, bool): v.bool += 1; return
    if isinstance(x, (int, float)):
        if isinstance(x, float) and (math.isnan(x) or math.isinf(x)):
            v.nanlike += 1; v.note("NaN·무한대", where, x); return
        v.addnum(x, where); return
    if isinstance(x, str):
        v.str += 1
        if x == "": v.null += 1; return
        if x.strip() in NANLIKE: v.nanlike += 1; v.note("숫자 아닌 숫자 글자", where, x); return
        if "�" in x: v.broken += 1; v.note("깨진 글자", where, x)
        if x != x.strip() and len(x) < 200: v.space += 1; v.note("앞뒤 공백", where, x)
        if len(x) in (6, 8, 10) and x[:2] in ("19", "20"): chkdate(v, x, where)
        return
    v.obj += 1


def walk(o, path, where, depth=0):
    if isinstance(o, dict):
        if isinstance(o.get("cols"), list) and isinstance(o.get("rows"), list) and o["cols"] and all(isinstance(c, str) for c in o["cols"]):
            cols = o["cols"]
            for i, r in enumerate(o["rows"]):
                if isinstance(r, list):
                    for c, x in zip(cols, r):
                        if isinstance(x, (dict, list)): walk(x, path + ".rows[]." + c, where, depth + 1)
                        else: leaf(path + ".rows[]." + c, x, where + " 행" + str(i + 1))
                    if len(r) != len(cols): V[path + ".rows[]"].note("열 개수 불일치", where + " 행" + str(i + 1), "%d≠%d" % (len(r), len(cols))); V[path + ".rows[]"].n += 1; V[path + ".rows[]"].nanlike += 0
            for k, x in o.items():
                if k not in ("cols", "rows"): walk(x, path + "." + k, where, depth + 1)
            return
        keys = list(o.keys())
        codey = (len(keys) >= 8 and sum(1 for k in keys if CODEKEY.match(str(k)) or not str(k).isascii()) >= 0.7 * len(keys)) or len(keys) >= 40
        for k, x in o.items():
            p = path + (".{코드}" if codey else "." + str(k))
            w = where + " " + str(k) if codey and depth < 3 else where
            if isinstance(x, (dict, list)): walk(x, p, w, depth + 1)
            else: leaf(p, x, w + ("" if codey else ""))
    elif isinstance(o, list):
        tup = 0 < len(o) <= 12 and all(not isinstance(x, (dict, list)) for x in o) and any(isinstance(x, str) for x in o) and any(isinstance(x, (int, float)) and not isinstance(x, bool) for x in o)
        for i, x in enumerate(o):
            if isinstance(x, (dict, list)): walk(x, path + "[]", where, depth + 1)
            else: leaf(path + ("[%d]" % i if tup else "[]"), x, where)
    else:
        leaf(path, o, where)


def num(s):
    s = s.strip().replace(",", "")
    if not s: return None
    try: return float(s)
    except ValueError: return s


def do_csv(p, key, text):
    rd = csv.reader(io.StringIO(text))
    try: head = next(rd)
    except StopIteration: return
    for i, r in enumerate(rd):
        if len(r) != len(head):
            v = V[key + ":(행)"]; v.n += 1; v.nanlike += 1; v.note("열 개수 불일치", "%s 행%d" % (p.name, i + 2), "%d≠%d" % (len(r), len(head)))
        for c, s in zip(head, r):
            x = num(s) if s.strip() not in NANLIKE else s
            leaf(key + ":" + c, x if x is not None else None, "%s 행%d" % (p.name, i + 2))


def main():
    files = [ROOT / f for f in subprocess.run(["git", "ls-files", "data"], cwd=ROOT, capture_output=True, text=True).stdout.split()]
    files = [f for f in files if re.search(r"\.(json|csv)(\.gz)?$", f.name)]
    bad, nf = [], 0
    dsfiles = defaultdict(int)
    for f in files:
        key = dskey(f)
        dsfiles[key] += 1
        try:
            b = f.read_bytes()
            if f.name.endswith(".gz"): b = gzip.decompress(b)
            t = b.decode("utf-8-sig")
        except Exception as e:
            bad.append([str(f.relative_to(ROOT)), "열기 실패: " + str(e)[:80]]); continue
        nf += 1
        if ".csv" in f.name:
            do_csv(f, key, t)
        else:
            try: o = json.loads(t)
            except Exception as e:
                bad.append([str(f.relative_to(ROOT)), "JSON 형식 오류: " + str(e)[:80]]); continue
            walk(o, key + ":", f.name)
    # 결과
    rows, probs = [], []
    for p, v in sorted(V.items()):
        med = mad = None; outl = 0; oex = ""
        if v.smp:
            s = sorted(v.smp); med = s[len(s) // 2]
            mad = sorted(abs(x - med) for x in s)[len(s) // 2]
            if mad > 0:
                lim = 1000 * mad
                o = [x for x in s if abs(x - med) > lim]
                outl = round(len(o) / len(s) * v.num)
                if o: oex = "최댓값 %s(%s) · 최솟값 %s(%s)" % (fmtn(v.mx), v.mxw, fmtn(v.mn), v.mnw)
        ds, _, var = p.partition(":")
        mixed = v.num and v.str - v.nanlike - v.null > 0
        r = {"ds": ds, "var": var or "(전체)", "n": v.n, "null": v.null, "nanlike": v.nanlike, "num": v.num, "str": v.str, "mixed": bool(mixed),
             "min": None if v.mn == math.inf else v.mn, "max": None if v.mx == -math.inf else v.mx, "med": med, "neg": v.neg, "zero": v.zero, "outl": outl,
             "baddate": v.baddate, "future": v.future, "broken": v.broken, "space": v.space, "ex": v.ex, "oex": oex}
        rows.append(r)
        if v.nanlike: probs.append([ds, var, "숫자 아닌 값", v.nanlike, v.ex.get("숫자 아닌 숫자 글자") or v.ex.get("NaN·무한대") or v.ex.get("열 개수 불일치")])
        if v.baddate: probs.append([ds, var, "있을 수 없는 날짜", v.baddate, v.ex.get("있을 수 없는 날짜")])
        if v.future: probs.append([ds, var, "먼 미래 날짜", v.future, v.ex.get("먼 미래 날짜")])
        if v.broken: probs.append([ds, var, "깨진 글자", v.broken, v.ex.get("깨진 글자")])
        if v.space: probs.append([ds, var, "앞뒤 공백", v.space, v.ex.get("앞뒤 공백")])
        if mixed: probs.append([ds, var, "숫자·글자 섞임", v.str, ""])
        if v.num and v.neg and v.neg <= 0.002 * v.num: probs.append([ds, var, "드문 음수", v.neg, (v.mnw, fmtn(v.mn))])
        if outl: probs.append([ds, var, "극단값(중앙절대편차 1000배 초과·참고)", outl, oex])
    OUT.mkdir(parents=True, exist_ok=True)
    res = {"checked_at": dt.datetime.now().strftime("%Y-%m-%d %H:%M"), "files": len(files), "opened": nf, "datasets": len(dsfiles), "vars": len(rows),
           "values": sum(r["n"] for r in rows), "bad_files": bad, "problems": probs, "vars_list": rows, "ds_files": dsfiles}
    (OUT / "data_audit.json").write_text(json.dumps(res, ensure_ascii=False, default=str), encoding="utf-8")
    print("파일", len(files), "열림", nf, "자료집", len(dsfiles), "변수", len(rows), "값", res["values"], "열기 실패", len(bad), "문제 줄", len(probs))


def fmtn(x):
    if x is None or x in (math.inf, -math.inf): return "-"
    return ("%.6g" % x)


if __name__ == "__main__":
    random.seed(1)
    main()
