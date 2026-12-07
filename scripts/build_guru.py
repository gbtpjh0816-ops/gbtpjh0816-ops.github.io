"""대가 기준 우량주 선별(관리자 전용) — DART 상세 재무(scripts/fetch_dart_fin.py), 심층 재무 점수(scripts/build_deepfin.py),
최신 시가총액(stocks.json), 시장금리(latest.json: 한국은행 ECOS)로 계산한다.

1) 투자 대가 7명의 책에 적힌 종목 선정 기준을 재무 숫자로 옮겨, 기준마다 충족 여부와 배점을 매긴 100점 점수
   버핏·린치·그레이엄·그린블라트·네프·피셔(켄)·피오트로스키
   원전에 수치가 있는 기준은 그 수치를, 개념만 있는 기준은 이 사이트가 정한 수치를 쓰고 항목마다 '원전'·'적용'으로 구분한다.
2) 재무 품질 7개 점검(흑자 지속·자기자본이익률·이익의 현금 뒷받침·부도 위험·회계 신호·이자 부담·재무 개선)으로 우수·양호·보통·취약
3) 적정가치 범위: 그레이엄 수, 잔여이익모형(S-RIM, 요구수익률 = 회사채 3년 BBB- 금리), 업종 PER — 현재 시가총액이 범위의 어디에 있는지
4) 최종 선별(연구용): 품질 '우수' + 대가 점수 평균·70점 이상 대가 수 + 현재 가격이 적정 구간 이하 + 시가총액 하한

결과(관리자 금고)
  data/market/guru.json             종목별 점수·등급·적정가치 요약(순위·선별표)
  data/market/guru/<코드 끝 두 자리>.json  종목별 기준 항목 세부(근거 값)
매수·매도 권유가 아니라 공개 기준을 재무제표에 대입한 연구용 분류다.
"""
import json
import math
import os
import statistics
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
M = ROOT / "data" / "market"
SRC = M / "dartfin"
OUTD = M / "guru"

CYCL = {"05", "06", "07", "08", "19", "20", "24", "30", "31", "41", "42", "50", "51"}  # 경기순환 업종(광업·석유정제·화학·1차금속·자동차·조선·건설·해운·항공)
SEL = {"grade": "우수", "avg": 60, "n70": 3, "cap": 300, "gap": 20}  # 최종 선별 조건(시가총액 억 원, 적정가치 중심 대비 괴리 %)

# 대가: (키, 이름, 원전, 기준 목록[(항목, 기준 설명, 배점, 원전/적용)])
GURUS = [
    ("buf", "워런 버핏", "R. 해그스트롬 『워런 버핏의 완벽투자기법(The Warren Buffett Way)』(1994), M. 버핏·D. 클라크 『버핏학(Buffettology)』(1997), 버크셔 해서웨이 주주서한", [
        ("이익이 꾸준한가", "자료가 있는 모든 해(최대 10년) 순이익 흑자", 15, "적용"),
        ("자기자본이익률이 높은가", "자기자본이익률(ROE) 평균 15% 이상", 20, "원전"),
        ("높은 수익성이 해마다 이어지는가", "ROE 15% 이상인 해가 전체의 70% 이상", 10, "적용"),
        ("빚이 적은가", "장기 차입금(장기차입금·사채·리스부채)이 최근 순이익의 5년치 이하", 10, "원전"),
        ("이익률이 업종보다 높은가(경쟁 우위)", "영업이익률 평균이 같은 업종(산업분류 2자리) 중앙값 이상", 10, "적용"),
        ("주주 몫 현금이 남는가(주주 이익)", "최근 3년 잉여현금흐름(영업현금 − 설비·무형 투자) 합계 플러스", 10, "적용"),
        ("남긴 이익을 잘 굴렸는가", "첫해 이후 쌓은 유보이익(순이익 − 배당) 대비 순이익 증가분 12% 이상", 10, "적용"),
        ("가격이 채권보다 매력 있는가", "이익수익률(순이익 ÷ 시가총액)이 국고채 10년 금리 이상", 15, "원전"),
    ]),
    ("lyn", "피터 린치", "P. 린치 『전설로 떠나는 월가의 영웅(One Up on Wall Street)』(1989)", [
        ("흑자 회사인가", "최근 사업연도 지배주주 순이익 흑자", 10, "적용"),
        ("성장에 비해 싼가(PEG)", "PER ÷ 이익 성장률(연평균 %) 1.0 이하(0.5 이하면 매우 좋음)", 25, "원전"),
        ("배당까지 더한 성장 대비 가격", "(이익 성장률 + 배당수익률) ÷ PER 1.5 이상(2 이상이면 매우 좋음)", 15, "원전"),
        ("빚이 적은가", "차입금 ÷ 자본 33% 이하(자본 75 : 차입 25 구조 이내)", 15, "원전"),
        ("재고가 쌓이지 않는가", "재고 증가율이 매출 증가율 이하(재고가 없는 업종은 평가 제외)", 10, "원전"),
        ("현금이 빚보다 많은가", "현금성 자산이 이자 붙는 차입금보다 많음(순현금)", 10, "원전"),
        ("성장이 무리 없이 이어지는가", "이익 성장률 0~50%이고 최근 5년 중 이익이 줄어든 해 1번 이하", 15, "적용"),
    ]),
    ("gra", "벤저민 그레이엄", "B. 그레이엄 『현명한 투자자(The Intelligent Investor)』 개정 4판(1973) 14장 ‘방어적 투자자의 종목 선정’", [
        ("충분히 큰 회사인가", "매출이 비금융 상장사 상위 3분의 1(원전: 매출 1억 달러 이상)", 10, "적용"),
        ("단기 재무가 튼튼한가", "유동비율 200% 이상", 15, "원전"),
        ("장기 빚을 운전자본으로 갚을 수 있나", "장기 차입금이 순유동자산(유동자산 − 유동부채) 이하", 15, "원전"),
        ("이익이 안정적인가", "자료가 있는 모든 해(최대 10년, 원전 10년) 흑자", 15, "원전"),
        ("배당을 끊지 않았나", "자료가 있는 모든 해 현금배당 지급(원전 20년)", 10, "원전"),
        ("이익이 자랐나", "마지막 3년 평균 순이익이 처음 3년 평균의 1.33배 이상", 10, "원전"),
        ("이익 대비 적당한 가격인가", "PER(최근 3년 평균 순이익 기준) 15배 이하", 15, "원전"),
        ("자산 대비 적당한 가격인가", "PER × PBR 22.5 이하", 10, "원전"),
    ]),
    ("grb", "조엘 그린블라트", "J. 그린블라트 『주식시장을 이기는 작은 책(The Little Book That Beats the Market)』(2005)", [
        ("싼가(이익수익률)", "영업이익 ÷ (시가총액 + 순차입금) 순위 상위 30%", 0, "원전"),
        ("좋은 사업인가(투하자본수익률)", "영업이익 ÷ (순운전자본 + 유형자산) 순위 상위 30%", 0, "원전"),
        ("두 순위의 합", "두 순위를 더해 다시 줄 세운 마법공식 순위 상위 10%(점수 = 이 순위의 백분위)", 0, "원전"),
    ]),
    ("nef", "존 네프", "J. 네프 『존 네프의 가치투자(John Neff on Investing)』(1999)", [
        ("시장보다 크게 싼가", "PER이 시장(비금융 흑자 기업) 중앙값의 60% 이하", 20, "원전"),
        ("성장이 적당한가", "이익 성장률 연 7~20%", 20, "원전"),
        ("총수익 대비 가격", "(이익 성장률 + 배당수익률) ÷ PER이 시장 중앙값의 2배 이상", 20, "적용"),
        ("배당이 넉넉한가", "배당수익률이 배당하는 회사들의 중앙값 이상", 15, "원전"),
        ("매출이 이익 성장을 받치는가", "매출 성장률 연 7% 이상 또는 이익 성장률의 70% 이상", 10, "적용"),
        ("현금이 남는가", "최근 사업연도 잉여현금흐름 플러스", 15, "적용"),
    ]),
    ("fis", "켄 피셔", "K. 피셔 『슈퍼 스톡스(Super Stocks)』(1984)", [
        ("매출 대비 싼가(PSR)", "시가총액 ÷ 매출(PSR) 0.75배 이하", 30, "원전"),
        ("매출이 빠르게 자라는가", "매출 성장률 연 15% 이상", 20, "원전"),
        ("이익률이 받쳐 주는가", "최근 5년 평균 순이익률 5% 이상", 20, "원전"),
        ("빚이 적은가", "차입금 ÷ 자본 40% 이하", 15, "원전"),
        ("현금이 남는가", "최근 3년 잉여현금흐름 합계 플러스", 15, "적용"),
    ]),
    ("pio", "조셉 피오트로스키", "J. 피오트로스키 「Value Investing: The Use of Historical Financial Statement Information」(2000)", [
        ("재무 체력 점검 9개 항목", "흑자·영업현금·ROA 개선·이익의 질·장기 차입 감소·유동비율 개선·신주 미발행·매출총이익률 개선·자산회전율 개선(점수 = F ÷ 9)", 0, "원전"),
    ]),
]
QUAL = [
    ("흑자가 이어지는가", "최근 5년(자료가 있는 해) 모두 순이익 흑자"),
    ("자기자본으로 잘 버는가", "최근 3년 평균 ROE 10% 이상"),
    ("이익이 현금으로 들어오는가", "최근 3년 영업현금흐름 합계가 순이익 합계의 80% 이상"),
    ("부도 위험이 낮은가", "알트만 Z점수 안전 구간"),
    ("회계 주의 신호가 없는가", "베니시 M점수 −1.78 이하"),
    ("이자 부담이 가벼운가", "이자보상배율 5배 이상 또는 이자 지급 없음"),
    ("재무가 좋아지는 중인가", "피오트로스키 F점수 6점 이상"),
]


def g(d, k):
    v = (d or {}).get(k)
    return None if v is None else float(v)


def first(d, *ks):
    for k in ks:
        if (d or {}).get(k) is not None:
            return float(d[k])
    return None


def ssum(d, ks):
    return sum(g(d, k) or 0 for k in ks) if any((d or {}).get(k) is not None for k in ks) else None


def mean(v):
    v = [x for x in v if x is not None]
    return sum(v) / len(v) if v else None


def r(v, n=2):
    return None if v is None or not math.isfinite(v) else round(v, n)


def rate():
    """회사채 3년(BBB-)·국고채 10년 금리(연%). latest.json → 없으면 ECOS(인증키 있을 때) → 없으면 None"""
    out, src = {}, {}
    p = M / "latest.json"
    if p.exists():
        s = json.loads(p.read_text(encoding="utf-8")).get("s", {})
        for k in ("corpbbb", "ktb10"):
            if s.get(k):
                out[k], src[k] = s[k]["v"], s[k]["t"]
    key = os.environ.get("ECOS_API_KEY", "").strip()
    codes = {"corpbbb": "010320000", "ktb10": "010210000"}
    for k in codes:
        if k in out or not key:
            continue
        t1 = datetime.utcnow() + timedelta(hours=9)
        url = "https://ecos.bok.or.kr/api/StatisticSearch/%s/json/kr/1/40/817Y002/D/%s/%s/%s" % (key, (t1 - timedelta(days=30)).strftime("%Y%m%d"), t1.strftime("%Y%m%d"), codes[k])
        try:
            rows = json.loads(urllib.request.urlopen(url, timeout=30).read().decode("utf-8"))["StatisticSearch"]["row"]
            rows = sorted((x["TIME"], float(x["DATA_VALUE"])) for x in rows)
            out[k], src[k] = rows[-1][1], rows[-1][0]
        except Exception as e:  # noqa: BLE001 — 금리가 없으면 해당 추정만 뺀다
            print("ECOS %s 실패: %s" % (k, type(e).__name__))
    return out, src


def cagr(series, L):
    """3년(자료가 짧으면 2년) 평균끼리 비교한 연평균 증가율(%) — 한 해 튀는 값의 영향을 줄인다"""
    for span, w in ((5, 3), (4, 2), (3, 2)):
        a = [series.get(L - i) for i in range(w)]
        b = [series.get(L - span - i) for i in range(w)]
        if None in a or None in b:
            continue
        a, b = sum(a) / w, sum(b) / w
        if a > 0 and b > 0:
            return (math.pow(a / b, 1 / span) - 1) * 100, span
        return None, span
    return None, None


def score(items, defs):
    tot = sum(d[2] for d, it in zip(defs, items) if it[0] is not None)
    if tot < 60:
        return None
    return round(100 * sum(d[2] for d, it in zip(defs, items) if it[0]) / tot)


def eok(v):
    return None if v is None else v / 1e8


def fmt(v, d=1, u=""):
    return "-" if v is None or not math.isfinite(v) else ("{:,.%df}" % d).format(v) + u


def money(v):
    if v is None:
        return "-"
    e = v / 1e8
    return ("{:,.1f}조 원".format(e / 1e4)) if abs(e) >= 1e4 else "{:,.0f}억 원".format(e)


def corp_base(o, cap, ind, finance):
    """한 회사의 연도별 기본 값과 파생 값"""
    A = {int(y): v for y, v in o["y"].items() if v.get("ta") is not None}
    Y = sorted(A)
    L = Y[-1]
    ni = {y: first(A[y], "nip", "ni") for y in Y}
    ni = {y: v for y, v in ni.items() if v is not None}
    eq = {y: first(A[y], "eqp", "te") for y in Y}
    rev = {y: g(A[y], "rev") for y in Y if A[y].get("rev") is not None}
    op = {y: g(A[y], "op") for y in Y if A[y].get("op") is not None}
    cfo = {y: g(A[y], "cfo") for y in Y if A[y].get("cfo") is not None}
    fcf = {}
    for y in Y:
        cx = ssum(A[y], ("capex", "capexi"))
        if y in cfo and cx is not None:
            fcf[y] = cfo[y] - abs(g(A[y], "capex") or 0) - abs(g(A[y], "capexi") or 0)
    div = {y: (abs(g(A[y], "divpaid")) if A[y].get("divpaid") is not None else 0.0) for y in Y if y in cfo}
    roe = {}
    for y in Y:
        e0, e1 = eq.get(y - 1), eq.get(y)
        base = (e0 + e1) / 2 if e0 is not None and e1 is not None and e0 > 0 else e1
        if y in ni and base and base > 0:
            roe[y] = ni[y] / base * 100
    c = A[L]
    debt = ssum(c, ("stb", "cltd", "ltb", "bond", "lease"))
    if debt is None and c.get("tl") is not None:
        debt = 0.0
    ltd = ssum(c, ("ltb", "bond", "lease"))
    if ltd is None and c.get("tl") is not None:
        ltd = 0.0
    cash = (g(c, "cash") or 0) + (g(c, "stfin") or 0) if c.get("cash") is not None else None
    te = g(c, "te")
    ge, gspan = cagr(ni, L)
    gr, _ = cagr(rev, L)
    ni3 = mean([ni.get(L - i) for i in range(3)]) if sum(1 for i in range(3) if (L - i) in ni) >= 2 else None
    b = {"A": A, "Y": Y, "L": L, "ni": ni, "eq": eq, "rev": rev, "op": op, "cfo": cfo, "fcf": fcf, "div": div, "roe": roe,
         "debt": debt, "ltd": ltd, "cash": cash, "te": te, "ge": ge, "gspan": gspan, "gr": gr, "ni3": ni3, "cap": cap, "ind": ind, "fin": finance}
    niL, eqL = ni.get(L), eq.get(L)
    b["per"] = cap / niL if cap and niL and niL > 0 else None
    b["pbr"] = cap / eqL if cap and eqL and eqL > 0 else None
    b["per3"] = cap / ni3 if cap and ni3 and ni3 > 0 else None
    b["dy"] = div[L] / cap * 100 if cap and L in div else None
    b["psr"] = cap / rev[L] if cap and rev.get(L) else None
    b["de"] = debt / te * 100 if debt is not None and te and te > 0 else None
    b["opm"] = mean([op[y] / rev[y] * 100 for y in Y if y in op and rev.get(y)])
    b["npm5"] = mean([ni[y] / rev[y] * 100 for y in Y[-5:] if y in ni and rev.get(y)])
    b["trr"] = (ge + (b["dy"] or 0)) / b["per"] if ge is not None and b["per"] else None
    return b


def buffett(b, med, ktb10):
    Y, L, ni, roe = b["Y"], b["L"], b["ni"], b["roe"]
    yrs = [y for y in Y if y in ni]
    it = []
    it.append([None if len(yrs) < 5 else all(ni[y] > 0 for y in yrs), "%d년 중 흑자 %d년" % (len(yrs), sum(1 for y in yrs if ni[y] > 0))])
    rv = [roe[y] for y in Y if y in roe]
    if len(rv) >= 3:
        it.append([sum(rv) / len(rv) >= 15, "평균 %s (%d년)" % (fmt(sum(rv) / len(rv), 1, "%"), len(rv))])
        k = sum(1 for v in rv if v >= 15)
        it.append([k / len(rv) >= 0.7, "%d년 중 %d년" % (len(rv), k)])
    else:
        it += [[None, "자료 부족"], [None, "자료 부족"]]
    nL = ni.get(L)
    if b["ltd"] is not None and nL is not None:
        it.append([b["ltd"] <= 5 * nL if nL > 0 else b["ltd"] == 0, "장기 차입금 %s · 순이익의 %s년치" % (money(b["ltd"]), fmt(b["ltd"] / nL, 1) if nL > 0 else "-")])
    else:
        it.append([None, "자료 없음"])
    m = med["opm"].get(b["ind"][:2])
    it.append([None if b["opm"] is None or m is None else b["opm"] >= m, "평균 %s · 업종 중앙 %s" % (fmt(b["opm"], 1, "%"), fmt(m, 1, "%"))])
    f3 = [b["fcf"].get(L - i) for i in range(3)]
    it.append([None if None in f3 else sum(f3) > 0, "3년 합계 %s" % money(sum(f3)) if None not in f3 else "자료 없음"])
    y0 = yrs[0] if yrs else None
    ret = sum(ni[y] - b["div"].get(y, 0) for y in yrs[1:]) if len(yrs) >= 5 else None
    if ret is not None and ret > 0 and nL is not None:
        rr = (nL - ni[y0]) / ret * 100
        it.append([rr >= 12, "%d→%d년 유보이익 %s · 이익 증가 %s · 수익률 %s" % (y0, L, money(ret), money(nL - ni[y0]), fmt(rr, 1, "%"))])
    else:
        it.append([None if ret is None else False, "유보이익이 없거나 자료 부족" if ret is None or ret <= 0 else "자료 없음"])
    if b["cap"] and nL is not None and ktb10 is not None:
        ey = nL / b["cap"] * 100
        it.append([ey >= ktb10, "이익수익률 %s · 국고채 10년 %s" % (fmt(ey, 2, "%"), fmt(ktb10, 2, "%"))])
    else:
        it.append([None, "자료 없음"])
    return it


def lynch(b):
    L, ni = b["L"], b["ni"]
    nL, ge, per = ni.get(L), b["ge"], b["per"]
    it = [[None if nL is None else nL > 0, "순이익 %s" % money(nL)]]
    if per and ge is not None and ge > 50:
        it += [[None, "이익 성장률 %s — 50%%를 넘어 일시적 반등일 수 있어 판단에서 뺌" % fmt(ge, 1, "%")]] * 2
    elif per and ge is not None:
        peg = per / ge if ge > 0 else None
        it.append([peg is not None and peg <= 1.0, "PER %s ÷ 성장률 %s = PEG %s" % (fmt(per, 1, "배"), fmt(ge, 1, "%"), fmt(peg, 2) if peg else "계산 불가(성장 없음)")])
        t = (ge + (b["dy"] or 0)) / per
        it.append([t >= 1.5, "(%s + 배당 %s) ÷ %s = %s" % (fmt(ge, 1, "%"), fmt(b["dy"] or 0, 2, "%"), fmt(per, 1), fmt(t, 2))])
    else:
        it += [[None if nL is None or nL > 0 else False, "흑자·성장률 자료가 있어야 계산"], [None if nL is None or nL > 0 else False, "흑자·성장률 자료가 있어야 계산"]]
    it.append([None if b["de"] is None else b["de"] <= 33.3, "차입금 ÷ 자본 %s" % fmt(b["de"], 1, "%")])
    A, L0 = b["A"], L - 1
    i1, i0, r1, r0 = g(A[L], "inv"), g(A.get(L0), "inv"), b["rev"].get(L), b["rev"].get(L0)
    if i1 and i0 and r1 and r0:
        it.append([i1 / i0 <= r1 / r0, "재고 %s · 매출 %s" % (fmt((i1 / i0 - 1) * 100, 1, "%"), fmt((r1 / r0 - 1) * 100, 1, "%"))])
    else:
        it.append([None, "재고 자료 없음"])
    it.append([None if b["cash"] is None or b["debt"] is None else b["cash"] > b["debt"], "현금성 %s · 차입금 %s" % (money(b["cash"]), money(b["debt"]))])
    seq = [ni.get(L - i) for i in range(6)][::-1]
    if ge is not None and None not in seq:
        dn = sum(1 for a, c in zip(seq, seq[1:]) if c < a)
        it.append([0 <= ge <= 50 and dn <= 1, "성장률 %s · 5년 중 감익 %d번" % (fmt(ge, 1, "%"), dn)])
    else:
        it.append([None if ge is None and nL is not None and nL > 0 else (False if ge is None and None not in seq else None), "자료 부족" if None in seq else "이익 감소로 성장률 계산 불가"])
    return it


def lynch_type(b):
    L, ni = b["L"], b["ni"]
    if ni.get(L) is not None and ni[L] > 0 and any(ni.get(L - i) is not None and ni[L - i] <= 0 for i in (1, 2)):
        return "회생주"
    if b["ind"][:2] in CYCL:
        return "경기순환주"
    if b["cap"] and b["cash"] is not None and b["debt"] is not None and b["cash"] - b["debt"] >= 0.5 * b["cap"]:
        return "자산주"
    ge = b["ge"]
    if ge is None:
        return "분류 어려움"
    return "고성장주" if ge >= 20 else "대형우량주" if ge >= 10 else "저성장주"


def graham(b, rev_cut):
    A, L, ni, Y = b["A"], b["L"], b["ni"], b["Y"]
    c = A[L]
    it = []
    rv = b["rev"].get(L)
    it.append([None if rv is None or rev_cut is None else rv >= rev_cut, "매출 %s · 기준 %s" % (money(rv), money(rev_cut))])
    ca, cl = g(c, "ca"), g(c, "cl")
    it.append([None if not ca or not cl else ca / cl >= 2, "유동비율 %s" % (fmt(ca / cl * 100, 0, "%") if ca and cl else "-")])
    it.append([None if b["ltd"] is None or ca is None or cl is None else b["ltd"] <= ca - cl, "장기 차입금 %s · 순유동자산 %s" % (money(b["ltd"]), money(ca - cl if ca is not None and cl is not None else None))])
    yrs = [y for y in Y if y in ni]
    it.append([None if len(yrs) < 5 else all(ni[y] > 0 for y in yrs), "%d년 중 흑자 %d년" % (len(yrs), sum(1 for y in yrs if ni[y] > 0))])
    dv = [b["div"][y] for y in Y if y in b["div"]]
    it.append([None if len(dv) < 5 else all(v > 0 for v in dv), "%d년 중 배당 %d년" % (len(dv), sum(1 for v in dv if v > 0))])
    if len(yrs) >= 6:
        a, z = mean([ni[y] for y in yrs[:3]]), mean([ni[y] for y in yrs[-3:]])
        it.append([a > 0 and z >= a * 1.33, "처음 3년 평균 %s → 마지막 3년 %s" % (money(a), money(z))])
    else:
        it.append([None, "자료 부족(6년 이상 필요)"])
    p3 = b["per3"]
    it.append([None if b["cap"] is None or b["ni3"] is None else (p3 is not None and p3 <= 15), "PER(3년 평균) %s" % fmt(p3, 1, "배")])
    pp = p3 * b["pbr"] if p3 and b["pbr"] else None
    it.append([None if b["cap"] is None or b["ni3"] is None else (pp is not None and pp <= 22.5), "PER %s × PBR %s = %s" % (fmt(p3, 1), fmt(b["pbr"], 2), fmt(pp, 1))])
    return it


def neff(b, med):
    it = []
    per, ge, mp = b["per"], b["ge"], med["per"]
    it.append([None if b["ni"].get(b["L"]) is None or mp is None else (per is not None and per <= 0.6 * mp), "PER %s · 시장 중앙 %s" % (fmt(per, 1, "배"), fmt(mp, 1, "배"))])
    it.append([None if ge is None and b["gspan"] is None else (ge is not None and 7 <= ge <= 20), "이익 성장률 %s" % fmt(ge, 1, "%")])
    t, mt = b["trr"], med["trr"]
    if ge is not None and ge > 50:
        it.append([None, "이익 성장률 %s — 50%%를 넘어 일시적 반등일 수 있어 판단에서 뺌" % fmt(ge, 1, "%")])
    else:
        it.append([None if mt is None or (t is None and ge is None and b["gspan"] is None) else (t is not None and t >= 2 * mt), "%s · 시장 중앙 %s" % (fmt(t, 2), fmt(mt, 2))])
    it.append([None if b["dy"] is None or med["dy"] is None else b["dy"] >= med["dy"] and b["dy"] > 0, "배당수익률 %s · 배당 회사 중앙 %s" % (fmt(b["dy"], 2, "%"), fmt(med["dy"], 2, "%"))])
    gr = b["gr"]
    it.append([None if gr is None and ge is None else (gr is not None and (gr >= 7 or (ge is not None and ge > 0 and gr >= 0.7 * ge))), "매출 성장률 %s · 이익 성장률 %s" % (fmt(gr, 1, "%"), fmt(ge, 1, "%"))])
    f = b["fcf"].get(b["L"])
    it.append([None if f is None else f > 0, "잉여현금흐름 %s" % money(f)])
    return it


def fisher(b):
    it = []
    it.append([None if b["psr"] is None else b["psr"] <= 0.75, "PSR %s" % fmt(b["psr"], 2, "배")])
    it.append([None if b["gr"] is None and len(b["rev"]) < 4 else (b["gr"] is not None and b["gr"] >= 15), "매출 성장률 %s" % fmt(b["gr"], 1, "%")])
    it.append([None if b["npm5"] is None else b["npm5"] >= 5, "5년 평균 순이익률 %s" % fmt(b["npm5"], 1, "%")])
    it.append([None if b["de"] is None else b["de"] <= 40, "차입금 ÷ 자본 %s" % fmt(b["de"], 1, "%")])
    f3 = [b["fcf"].get(b["L"] - i) for i in range(3)]
    it.append([None if None in f3 else sum(f3) > 0, "3년 합계 %s" % (money(sum(f3)) if None not in f3 else "-")])
    return it


def quality(b, d):
    L, ni, roe = b["L"], b["ni"], b["roe"]
    q = []
    y5 = [ni[y] for y in range(L - 4, L + 1) if y in ni]
    q.append([None if len(y5) < 3 else all(v > 0 for v in y5), "%d년 중 흑자 %d년" % (len(y5), sum(1 for v in y5 if v > 0))])
    r3 = [roe.get(L - i) for i in range(3) if (L - i) in roe]
    q.append([None if len(r3) < 2 else mean(r3) >= 10, "평균 %s" % fmt(mean(r3), 1, "%")])
    c3 = [b["cfo"].get(L - i) for i in range(3)]
    n3 = [ni.get(L - i) for i in range(3)]
    if None not in c3 and None not in n3:
        sc, sn = sum(c3), sum(n3)
        q.append([sn > 0 and sc >= 0.8 * sn, "영업현금 %s · 순이익 %s" % (money(sc), money(sn))])
    else:
        q.append([None, "자료 없음"])
    q.append([None if not d.get("zone") else d["zone"] == "안전", "%s %s · %s 구간" % (d.get("zk") or "Z", fmt(d.get("z"), 2), d.get("zone") or "-") if d.get("zone") else "자료 없음"])
    q.append([None if d.get("mb") is None else d["mb"] <= -1.78, "M점수 %s" % fmt(d.get("mb"), 2)])
    ic = (d.get("v") or {}).get("int_cov")
    paid = b["A"][L].get("intpaid")
    q.append([True if not paid else (None if ic is None else ic >= 5), "이자 지급 없음" if not paid else "이자보상배율 %s" % fmt(ic, 1, "배")])
    q.append([None if d.get("f") is None else d["f"] >= 6, "F점수 %s / %s" % (d.get("f") if d.get("f") is not None else "-", d.get("fn") or 9)])
    ok = [x[0] for x in q if x[0] is not None]
    if len(ok) < 5:
        return q, None, sum(ok), len(ok)
    p = sum(ok) / len(ok)
    gr = "우수" if p >= 6 / 7 - 1e-9 else "양호" if p >= 5 / 7 - 1e-9 else "보통" if p >= 3 / 7 - 1e-9 else "취약"
    return q, gr, sum(ok), len(ok)


def fair(b, med, bbb):
    """적정 시가총액 추정(원). [이름, 가정, 값]"""
    L, eq, roe, ni3 = b["L"], b["eq"], b["roe"], b["ni3"]
    eqL = eq.get(L)
    out = []
    if ni3 and ni3 > 0 and eqL and eqL > 0:
        out.append(["그레이엄 수", "√(22.5 × 최근 3년 평균 순이익 × 자본)", math.sqrt(22.5 * ni3 * eqL)])
    ws = [(roe.get(L - i), 3 - i) for i in range(3) if (L - i) in roe]
    if bbb is not None and eqL and eqL > 0 and len(ws) >= 2:
        rw = sum(v * w for v, w in ws) / sum(w for _, w in ws) / 100
        k = bbb / 100
        for om, nm in ((1.0, "초과이익 지속"), (0.9, "초과이익 매년 10% 감소"), (0.8, "초과이익 매년 20% 감소")):
            v = eqL + eqL * (rw - k) * om / (1 + k - om)
            out.append(["잔여이익모형(S-RIM, %s)" % nm, "자본 + 자본 × (ROE %s − 요구수익률 %s) × %.1f ÷ (1 + 요구수익률 − %.1f)" % (fmt(rw * 100, 1, "%"), fmt(bbb, 2, "%"), om, om), max(v, 0.0)])
    mp = med["iper"].get(b["ind"][:2], med["per"])
    if ni3 and ni3 > 0 and mp:
        out.append(["업종 PER", "최근 3년 평균 순이익 × 업종 PER 중앙값 %s" % fmt(mp, 1, "배"), ni3 * mp])
    if not out:
        return out, None, None, None
    core = [v for n, _, v in out if n == "그레이엄 수" or "10% 감소" in n or n == "업종 PER"]
    c = statistics.median(core) if core else statistics.median([v for *_, v in out])
    return out, c, min(v for *_, v in out), max(v for *_, v in out)


def main():
    if not SRC.exists() or not (M / "deepfin.json").exists():
        print("DART 상세 재무·심층 재무 자료가 아직 없음")
        return
    st = json.loads((M / "stocks.json").read_text(encoding="utf-8"))
    C = {n: i for i, n in enumerate(st["cols"])}
    info = {row[C["종목코드"]]: {"name": row[C["종목명"]], "cap": (row[C["시가총액(억 원)"]] or 0) * 1e8, "ind": str(row[C["업종 코드(한국표준산업분류)"]] or ""),
                                "m": str(row[C["시장(0 유가증권·1 코스닥)"]]), "px": row[C["종가(원)"]]} for row in st["rows"]}
    DF = json.loads((M / "deepfin.json").read_text(encoding="utf-8"))
    dfs, n_mf = DF["s"], DF["meta"].get("n_mf") or 0
    rt, rts = rate()
    bbb, ktb10 = rt.get("corpbbb"), rt.get("ktb10")

    base = {}
    for f in sorted(SRC.glob("[0-9][0-9].json")):
        for cc, o in json.loads(f.read_text(encoding="utf-8")).items():
            codes = [c for c in o.get("codes", []) if c in info]
            if not codes or not any(v.get("ta") is not None for v in o["y"].values()):
                continue
            main_c = next((c for c in codes if c.endswith("0")), codes[0])
            ind = info[main_c]["ind"]
            fin = ind[:2] in ("64", "65", "66")
            b = corp_base(o, sum(info[c]["cap"] for c in codes) or None, ind, fin)
            b["code"], b["codes"], b["corp"] = main_c, codes, cc
            base[main_c] = b

    nf = [b for b in base.values() if not b["fin"]]
    med = {"per": statistics.median([b["per"] for b in nf if b["per"]]) if any(b["per"] for b in nf) else None,
           "dy": statistics.median([b["dy"] for b in nf if b["dy"]]) if any(b["dy"] for b in nf) else None,  # 배당하는 회사의 중앙값
           "trr": statistics.median([b["trr"] for b in nf if b["trr"] is not None and b["trr"] > 0 and b["ge"] <= 50]) if any(b["trr"] for b in nf) else None,
           "opm": {}, "iper": {}}
    byi = {}
    for b in base.values():
        byi.setdefault(b["ind"][:2], []).append(b)
    for k, v in byi.items():
        om = [b["opm"] for b in v if b["opm"] is not None]
        if len(om) >= 5:
            med["opm"][k] = statistics.median(om)
        pe = [b["per"] for b in v if b["per"]]
        if len(pe) >= 5:
            med["iper"][k] = statistics.median(pe)
    revs = sorted(b["rev"].get(b["L"]) for b in nf if b["rev"].get(b["L"]))
    rev_cut = revs[int(len(revs) * 2 / 3)] if revs else None

    mfp = [c for c, d in dfs.items() if d.get("mf") and c in base]  # 우선주 중복 제외
    rk_ey = {c: i + 1 for i, c in enumerate(sorted(mfp, key=lambda c: -((dfs[c].get("v") or {}).get("ey") or -1e9)))}
    rk_roc = {c: i + 1 for i, c in enumerate(sorted(mfp, key=lambda c: -(dfs[c].get("roc") or -1e9)))}
    summ, det = {}, {}
    for code, b in base.items():
        d = dfs.get(code) or {}
        sc, items = {}, {}
        if not b["fin"]:
            items["buf"] = buffett(b, med, ktb10)
            items["lyn"] = lynch(b)
            items["gra"] = graham(b, rev_cut)
            items["nef"] = neff(b, med)
            items["fis"] = fisher(b)
            for k, *_x, defs in GURUS:
                if k in items:
                    sc[k] = score(items[k], defs)
            if d.get("mf") and n_mf > 1:
                rk = d["mf"]
                sc["grb"] = round(100 * (1 - (rk - 1) / (n_mf - 1)))
                ey, roc = (d.get("v") or {}).get("ey"), d.get("roc")
                n3 = max(1, round(n_mf * 0.3))
                items["grb"] = [[rk_ey.get(code, n_mf) <= n3, "%s · %s위" % (fmt(ey, 1, "%"), "{:,}".format(rk_ey.get(code, n_mf)))], [rk_roc.get(code, n_mf) <= n3, "%s · %s위" % (fmt(roc, 1, "%"), "{:,}".format(rk_roc.get(code, n_mf)))], [rk <= max(1, n_mf * 0.1), "%s위 / %s곳(상위 %s)" % ("{:,}".format(rk), "{:,}".format(n_mf), fmt(rk / n_mf * 100, 1, "%"))]]
            else:
                sc["grb"] = None
                items["grb"] = [[None, "적자이거나 자료 없음"], [None, "-"], [None, "순위 밖"]]
            if d.get("f") is not None and (d.get("fn") or 0) >= 7:
                sc["pio"] = round(d["f"] / d["fn"] * 100)
                items["pio"] = [[d["f"] >= 7, "F점수 %d / %d" % (d["f"], d["fn"])]]
            else:
                sc["pio"] = None
                items["pio"] = [[None, "자료 부족"]]
        q, grade, qp, qn = quality(b, d) if not b["fin"] else ([], None, 0, 0)
        fv, fc, flo, fhi = fair(b, med, bbb)
        gap = (b["cap"] / fc - 1) * 100 if fc and b["cap"] else None
        zone = None if gap is None else "저평가 구간" if gap <= -SEL["gap"] else "적정 구간" if gap <= SEL["gap"] else "고평가 구간"
        vals = [v for v in sc.values() if v is not None]
        avg_ = round(sum(vals) / len(vals), 1) if len(vals) >= 5 else None
        n70 = sum(1 for v in vals if v >= 70)
        px = info[code]["px"]
        summ[code] = {"name": info[code]["name"], "m": info[code]["m"], "ind": b["ind"][:2], "fy": b["L"], "fin": b["fin"], "sc": sc, "avg": avg_, "n70": n70,
                      "grade": grade, "qp": qp, "qn": qn, "type": lynch_type(b) if not b["fin"] else "금융업",
                      "cap": r(eok(b["cap"]), 0), "fc": r(eok(fc), 0), "flo": r(eok(flo), 0), "fhi": r(eok(fhi), 0), "gap": r(gap, 1), "zone": zone,
                      "px": px, "fpx": round(px * fc / b["cap"]) if fc and b["cap"] and px else None,
                      "per": r(b["per"], 1), "pbr": r(b["pbr"], 2), "roe": r(mean([b["roe"].get(b["L"] - i) for i in range(3) if (b["L"] - i) in b["roe"]]), 1),
                      "ge": r(b["ge"], 1), "dy": r(b["dy"], 2)}
        for c in b["codes"]:
            det.setdefault(c[-2:], {})[c] = {"main": code, "items": items, "q": q, "fv": [[n, a, r(eok(v), 0)] for n, a, v in fv], "fy": b["L"],
                                             "span": b["gspan"], "years": [b["Y"][0], b["L"]]}
    # 최종 선별(연구용)
    pool = [c for c, s in summ.items() if not s["fin"] and s["grade"] == SEL["grade"] and s["avg"] is not None and s["avg"] >= SEL["avg"]
            and s["n70"] >= SEL["n70"] and s["zone"] in ("저평가 구간", "적정 구간") and (s["cap"] or 0) >= SEL["cap"]]
    for i, c in enumerate(sorted(pool, key=lambda c: (-summ[c]["avg"], -summ[c]["n70"], summ[c]["gap"]))):
        summ[c]["sel"] = i + 1
    meta = {"built": datetime.now().strftime("%Y-%m-%d %H:%M"), "date": st["meta"]["date"], "n": len(summ), "n_sel": len(pool), "n_mf": n_mf,
            "gurus": [{"k": k, "name": n, "book": bk, "items": [list(x) for x in defs]} for k, n, bk, defs in GURUS], "qual": [list(x) for x in QUAL],
            "rate": {"bbb": bbb, "bbb_t": rts.get("corpbbb"), "ktb10": ktb10, "ktb10_t": rts.get("ktb10")}, "sel": SEL,
            "med": {"per": r(med["per"], 1), "dy": r(med["dy"], 2), "trr": r(med["trr"], 2), "rev_cut": r(eok(rev_cut), 0)},
            "src": "금융감독원 Open DART 「단일회사 전체 재무제표」(사업보고서, 연결 우선) · 시가총액·종가: 금융위원회 「주식시세정보」(원자료 한국거래소) · 금리: 한국은행 경제통계시스템(ECOS) 817Y002 「시장금리(일별)」"}
    (M / "guru.json").write_text(json.dumps({"meta": meta, "s": summ}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    OUTD.mkdir(parents=True, exist_ok=True)
    for k, v in det.items():
        (OUTD / (k + ".json")).write_text(json.dumps({"s": v}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    gs = {}
    for s in summ.values():
        if s["grade"]:
            gs[s["grade"]] = gs.get(s["grade"], 0) + 1
    print("대가 기준: %d곳 · 품질 등급 %s · 최종 선별 %d곳 · 금리 BBB- %s / 국고10 %s" % (len(summ), gs, len(pool), bbb, ktb10))


if __name__ == "__main__":
    main()
