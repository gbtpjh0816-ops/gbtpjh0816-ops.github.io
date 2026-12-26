"""증시 한눈에(overview.html) 화면 숫자 독립 대조: 화면에 그려진 '기간 성과' 표와 5극3특 권역 칸을
화면 코드와 따로 원자료(data/market/day·adj.json·jumps.json·stocks.json·daily_long.json)로 다시 계산해 글자 그대로 맞춰 본다.

실행: 저장소 맨 위에서 python3 -m http.server 8765 를 띄운 뒤 python3 tools/check/page_stock_check.py
"""
import calendar
import sys
import json
from datetime import date, timedelta
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
M = ROOT / "data" / "market"
BASE = "http://127.0.0.1:8765/"
KW = [("sd", ["11", "23", "31"]), ("dn", ["21", "26", "38"]), ("dg", ["22", "37"]), ("jb", ["25", "29", "33", "34"]),
      ("hn", ["24", "36"]), ("gw", ["32"]), ("jn", ["35"]), ("jj", ["39"])]


def f1(v, d):
    """화면 표기(+1,234.5)와 같은 글자."""
    if v is None:
        return "-"
    s = "{:,.{}f}".format(abs(v), d)
    neg = v < 0 and float("{:.{}f}".format(abs(v), d)) != 0
    return ("+" if v > 0 else "-" if neg else "") + s


def main():
    S = json.loads((M / "stocks.json").read_text(encoding="utf-8"))
    C = {k: i for i, k in enumerate(S["cols"])}
    R = [{"code": r[C["종목코드"]], "m": str(r[C["시장(0 유가증권·1 코스닥)"]]), "cap": r[C["시가총액(억 원)"]] or 0, "sido": str(r[C["본사 시도 코드"]] or ""),
          "rate": r[C["등락률(%)"]], "r1y": r[C["1년 수익률(%)"]]} for r in S["rows"]]
    dates = json.loads((M / "day" / "dates.json").read_text())
    codes = json.loads((M / "day" / "codes.json").read_text())
    ix = {c: i for i, c in enumerate(codes)}
    jumps = json.loads((M / "day" / "jumps.json").read_text())
    adj = json.loads((M / "day" / "adj.json").read_text()) if (M / "day" / "adj.json").exists() else {}
    DL = json.loads((M / "daily_long.json").read_text())["s"]

    def snap(t):
        return json.loads((M / "day" / t[:4] / (t + ".json")).read_text())

    def wret(L, k):
        a = b = 0.0
        n = 0
        for o in L:
            r = o[k]
            if r is None:
                continue
            a += o["cap"]
            b += o["cap"] / (1 + r / 100)
            n += 1
        return (a / b - 1) * 100 if n and b else None

    last = S["meta"]["date"]
    y, mo, d = int(last[:4]), int(last[4:6]), int(last[6:])

    def back_m(n):
        yy, mm = y, mo - n
        while mm < 1:
            mm += 12
            yy -= 1
        t = date(yy, mm, min(d, calendar.monthrange(yy, mm)[1])) + timedelta(days=1)
        return t.strftime("%Y%m%d")

    P = [("1주", (date(y, mo, d) - timedelta(days=6)).strftime("%Y%m%d")), ("1개월", back_m(1)), ("3개월", back_m(3)), ("6개월", back_m(6)),
         ("올해", "%d0101" % y), ("1년", back_m(12)), ("3년", back_m(36)), ("2020년 이후", "20200101")]
    want = {}
    for lab, d0 in P:
        d0 = max(d0, "20200102")
        s = next(i for i, t in enumerate(dates) if t >= d0)
        e = max(i for i, t in enumerate(dates) if t <= last)
        b = max(0, s - 1)
        tb, te = dates[b], dates[e]
        A, B = snap(tb), snap(te)
        L = []
        for o in R:
            i = ix.get(o["code"])
            if i is None or A[i] is None or B[i] is None:
                continue
            if any(tb < t <= te for t in jumps.get(o["code"], [])):
                continue
            f = 1.0
            for t, x in adj.get(o["code"], []):
                if tb < t <= te:
                    f *= x
            p0 = A[i] if f == 1 else round(A[i] * f, 4)
            L.append({"cap": o["cap"], "m": o["m"], "r": (B[i] / p0 - 1) * 100})

        def ixr(k):
            s_ = DL[k]
            i0 = i1 = None
            for t, v in zip(s_["t"], s_["v"]):
                if v is None:
                    continue
                if t <= tb:
                    i0 = v
                if t <= te:
                    i1 = v
            return (i1 / i0 - 1) * 100 if i0 and i1 else None
        want[lab] = {"코스피": ixr("kospi"), "코스닥": ixr("kosdaq"), "유가증권 전 종목": wret([x for x in L if x["m"] == "0"], "r"),
                     "코스닥 전 종목": wret([x for x in L if x["m"] == "1"], "r"), "전체 상장 종목": wret(L, "r"), "_span": (tb, te)}
    kw = {}
    for k, sids in KW:
        L = [o for o in R if o["sido"] in sids]
        kw[k] = (len(L), f1(wret(L, "rate"), 2), f1(wret(L, "r1y"), 1))

    with sync_playwright() as p:
        br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        pg = br.new_context(bypass_csp=True, viewport={"width": 1300, "height": 900}).new_page()  # 시험 도구의 대기 함수가 보안 정책에 막히지 않게
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(BASE + "overview.html")
        pg.wait_for_function("document.querySelector('#per table')", timeout=60000)
        tab = pg.evaluate("Array.from(document.querySelectorAll('#per table tr')).map(function(tr){return Array.from(tr.children).map(function(c){return c.innerText.trim()})})")
        cards = pg.evaluate("Array.from(document.querySelectorAll('#kw a')).map(function(a){return [a.getAttribute('href'), a.innerText]})")
        br.close()
    head = tab[0][1:]
    bad, good = [], 0
    for row in tab[1:]:
        for lab, cell in zip(head, row[1:]):
            w = f1(want[lab][row[0]], 1) + "%"
            if cell != w:
                bad.append(["기간 성과 " + row[0] + " " + lab, cell, w])
            else:
                good += 1
    for href, txt in cards:
        k = href.split("kw.")[1].split("#")[0]
        n, d1, y1 = kw[k]
        for frag in ("상장기업 {:,}개".format(n), "오늘 " + d1 + "%", "1년 " + y1 + "%"):
            if frag not in txt.replace("\n", " "):
                bad.append(["권역 " + k, txt.replace("\n", " ")[:80], frag])
            else:
                good += 1
    res = {"맞음": good, "다름": bad, "화면 오류": errs}
    (Path(__file__).resolve().parent / "sim_out" / "page_stock_check.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print("맞음", good, "다름", len(bad), "화면 오류", errs)
    for b in bad[:20]:
        print("  ", b)


if __name__ == "__main__" and "--market" not in sys.argv:
    main()


def market_sectors():
    """증시 현황(market.html) 「업종별 등락」 표: 종목 수·시가총액·비중·시가총액 가중 등락률·상승 비율을 stocks.json 으로 다시 계산해 대조."""
    S = json.loads((M / "stocks.json").read_text(encoding="utf-8"))
    C = {k: i for i, k in enumerate(S["cols"])}
    g = {}
    for r in S["rows"]:
        k = str(r[C["업종 코드(한국표준산업분류)"]] or "")[:2] or "--"
        g.setdefault(k, []).append(r)
    tot = sum(r[C["시가총액(억 원)"]] for r in S["rows"])

    def fmtn(v, d=0):
        s = "{:,.{}f}".format(abs(v), d)
        return ("-" if v < 0 and float("{:.{}f}".format(abs(v), d)) != 0 else "") + s

    def eok(v):
        return fmtn(v / 10000, 1) + "조" if abs(v) >= 10000 else fmtn(v) + "억"
    want = []
    for k, a in g.items():
        if k == "--":
            continue
        cap = sum(r[C["시가총액(억 원)"]] for r in a)
        prev = sum(r[C["시가총액(억 원)"]] / (1 + r[C["등락률(%)"]] / 100) for r in a)
        chg = (cap / prev - 1) * 100 if prev else 0
        up = sum(1 for r in a if r[C["등락률(%)"]] > 0) / len(a) * 100
        want.append((cap, [str(len(a)), eok(cap), fmtn(cap / tot * 100, 1) + "%", ("+" if chg > 0 else "") + fmtn(chg, 2) + "%", fmtn(up, 0) + "%"]))
    want.sort(key=lambda x: -x[0])
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        pg = br.new_context(bypass_csp=True, viewport={"width": 1300, "height": 900}).new_page()  # 시험 도구의 대기 함수가 보안 정책에 막히지 않게
        pg.goto(BASE + "market.html")
        pg.wait_for_function("document.querySelector('#sect table tr td')", timeout=60000)
        rows = pg.evaluate("Array.from(document.querySelectorAll('#sect table tr')).slice(1).map(function(tr){return Array.from(tr.children).map(function(c){return c.innerText.trim()})})")
        br.close()
    bad, good = [], 0
    if len(rows) != len(want):
        bad.append(["업종 수", len(rows), len(want)])
    for got, (_, w) in zip(rows, want):
        g2 = [got[1], got[2], got[3], got[4].split("%")[0] + "%", got[5]]
        if g2 != w:
            bad.append([got[0], g2, w])
        else:
            good += 1
    print("업종별 등락 표: 맞음", good, "다름", len(bad))
    for b in bad[:10]:
        print("  ", b)
    return good, bad


if __name__ == "__main__" and "--market" in sys.argv:
    market_sectors()
