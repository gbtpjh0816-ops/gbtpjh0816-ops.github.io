"""대가 기준 우량주 선별(관리자 전용) — DART 상세 재무(scripts/fetch_dart_fin.py), 심층 재무 점수(scripts/build_deepfin.py),
최신 시가총액(stocks.json), 시장금리(latest.json: 한국은행 ECOS)로 계산한다.

1) 투자 대가 10명의 책에 적힌 종목 선정 기준을 재무·주가 숫자로 옮겨, 기준마다 충족 여부와 배점을 매긴 100점 점수
   버핏·린치·그레이엄·그린블라트·네프·피셔(켄)·템플턴·드레먼·오닐·피오트로스키
   원전에 수치가 있는 기준은 그 수치를, 개념만 있는 기준은 이 사이트가 정한 수치를 쓰고 항목마다 '원전'·'적용'으로 구분한다.
2) 재무 품질 7개 점검(흑자 지속·자기자본이익률·이익의 현금 뒷받침·부도 위험·회계 신호·이자 부담·재무 개선)으로 우수·양호·보통·취약
3) 적정가치 범위: 그레이엄 수, 잔여이익모형(S-RIM, 요구수익률 = 회사채 3년 BBB- 금리), 업종 PER — 현재 시가총액이 범위의 어디에 있는지
4) 최종 선별(연구용): 품질 '우수' + 대가 점수 평균·70점 이상 대가 수 + 현재 가격이 적정 구간 이하 + 시가총액 하한
5) 과거 시점 채점(사업연도 다음 해 4월 첫 거래일 공표 시가총액, data/market/guru/caps.json — scripts/fetch_guru_caps.py):
   종목별 점수 추이와, 시점마다 같은 규칙으로 고른 묶음의 그 뒤 1·3년 주가 수익률(과거 성과 점검)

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
    ("tem", "존 템플턴", "L. 템플턴·S. 필립스 『존 템플턴의 가치투자 전략(Investing the Templeton Way)』(2008) — ‘최대 비관의 시점’에 과거·시장·미래 이익 대비 싼 종목을 사는 원칙", [
        ("비관이 클 때인가", "주가(수정주가)가 최근 52주 최고가보다 30% 이상 낮음", 15, "적용"),
        ("자기 과거보다 싼가", "PER이 과거 4월 첫 거래일 기준 PER(최근 5개 시점) 평균의 70% 이하", 20, "적용"),
        ("시장보다 싼가", "PER이 비금융 흑자 기업 중앙값 이하", 15, "적용"),
        ("5년 뒤 이익 대비 싼가", "시가총액 ÷ (최근 순이익 × (1 + 이익 성장률)⁵) 8배 이하(성장률은 0~20%로 묶음)", 20, "적용"),
        ("이익률이 업종보다 높은가", "영업이익률 평균이 같은 업종 중앙값 이상", 15, "적용"),
        ("빚이 적은가", "차입금 ÷ 자본 50% 이하", 15, "적용"),
    ]),
    ("dre", "데이비드 드레먼", "D. 드레먼 『역발상 투자(Contrarian Investment Strategies: The Next Generation)』(1998) — 인기 없는 저PER 종목 중 재무가 튼튼한 중견 이상 기업", [
        ("인기 없는 싼 종목인가", "PER이 비금융 흑자 기업 중 하위 20%", 25, "원전"),
        ("중견 이상 회사인가", "시가총액이 비금융 상장사 상위 3분의 1", 10, "적용"),
        ("자기자본이익률이 높은가", "최근 ROE가 비금융 상장사 상위 3분의 1", 15, "원전"),
        ("세전 이익률이 넉넉한가", "법인세차감전순이익 ÷ 매출 8% 이상", 10, "적용"),
        ("배당이 시장보다 많은가", "배당수익률이 비금융 상장사 중앙값(배당 없음 0 포함) 이상이고 배당 있음", 15, "원전"),
        ("이익 성장이 시장보다 빠른가", "이익 성장률이 비금융 상장사 중앙값 이상", 10, "원전"),
        ("재무가 튼튼한가", "유동비율 150% 이상이고 차입금 ÷ 자본이 같은 업종 중앙값 이하", 15, "적용"),
    ]),
    ("one", "윌리엄 오닐", "W. 오닐 『최고의 주식 최적의 타이밍(How to Make Money in Stocks)』 4판(2009) — CAN SLIM 중 재무·주가로 잴 수 있는 C·A·N·S·L(기관 보유 I·시장 방향 M은 자료가 없어 뺌)", [
        ("C 최근 이익이 크게 늘었나", "최근 사업연도 순이익 25% 이상 증가(원전은 최근 분기 — 분기 자료가 없어 연간으로 대신)", 20, "적용"),
        ("A 3년 연속 이익이 늘었나", "최근 3년 연간 순이익이 해마다 늘고 연평균 25% 이상", 20, "원전"),
        ("A 자기자본이익률이 높은가", "최근 ROE 17% 이상", 15, "원전"),
        ("N 신고가 근처인가", "주가(수정주가)가 최근 52주 최고가의 85% 이상", 15, "적용"),
        ("S 주식 수가 늘지 않았나", "자본금이 3년 전보다 늘지 않음", 10, "적용"),
        ("L 주도주인가", "최근 1년 주가 상승률이 전체 상장사 상위 20%(원전: 상대강도 80 이상)", 20, "원전"),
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
    return hu(100 * sum(d[2] for d, it in zip(defs, items) if it[0]) / tot)  # 사사오입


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


def templeton(b, med, px):
    """존 템플턴: 비관 시점·자기 과거 대비·시장 대비·5년 뒤 이익 대비 싼가, 사업의 질과 빚"""
    it = []
    dd = px.get("dd")
    it.append([None if dd is None else dd <= -30, "52주 최고가 대비 %s" % fmt(dd, 1, "%")])
    per, ph = b["per"], b.get("per_hist") or []
    if b["ni"].get(b["L"]) is not None and len(ph) >= 3:
        a = sum(ph) / len(ph)
        it.append([per is not None and per <= 0.7 * a, "PER %s · 과거 %d년 평균 %s" % (fmt(per, 1, "배"), len(ph), fmt(a, 1, "배"))])
    else:
        it.append([None, "과거 PER 자료 부족(3년 이상 필요)"])
    it.append([None if b["ni"].get(b["L"]) is None or med["per"] is None else (per is not None and per <= med["per"]), "PER %s · 시장 중앙 %s" % (fmt(per, 1, "배"), fmt(med["per"], 1, "배"))])
    nL, ge = b["ni"].get(b["L"]), b["ge"]
    if b["cap"] and nL is not None and nL > 0 and ge is not None:
        gg = min(max(ge, 0.0), 20.0)
        f5 = nL * (1 + gg / 100) ** 5
        m5 = b["cap"] / f5
        it.append([m5 <= 8, "5년 뒤 예상 이익 %s(성장률 %s 적용) 대비 %s배" % (money(f5), fmt(gg, 1, "%"), fmt(m5, 1))])
    else:
        it.append([None if nL is None or nL > 0 else False, "흑자·성장률 자료가 있어야 계산" if nL is None or nL > 0 else "적자"])
    m = med["opm"].get(b["ind"][:2])
    it.append([None if b["opm"] is None or m is None else b["opm"] >= m, "평균 %s · 업종 중앙 %s" % (fmt(b["opm"], 1, "%"), fmt(m, 1, "%"))])
    it.append([None if b["de"] is None else b["de"] <= 50, "차입금 ÷ 자본 %s" % fmt(b["de"], 1, "%")])
    return it


def dreman(b, med):
    """데이비드 드레먼: 인기 없는 저PER 중견 이상 기업 중 재무가 튼튼하고 수익성·배당·성장이 시장 이상인 곳"""
    it = []
    L, per = b["L"], b["per"]
    cut = med.get("per20")
    it.append([None if b["ni"].get(L) is None or cut is None else (per is not None and per <= cut), "PER %s · 하위 20%% 경계 %s" % (fmt(per, 1, "배"), fmt(cut, 1, "배"))])
    it.append([None if not b["cap"] or med.get("cap33") is None else b["cap"] >= med["cap33"], "시가총액 %s · 상위 3분의 1 경계 %s" % (money(b["cap"]), money(med.get("cap33")))])
    rL = b["roe"].get(L)
    it.append([None if rL is None or med.get("roe33") is None else rL >= med["roe33"], "ROE %s · 상위 3분의 1 경계 %s" % (fmt(rL, 1, "%"), fmt(med.get("roe33"), 1, "%"))])
    pbt, rv = g(b["A"][L], "pbt"), b["rev"].get(L)
    it.append([None if pbt is None or not rv else pbt / rv * 100 >= 8, "세전 이익률 %s" % (fmt(pbt / rv * 100, 1, "%") if pbt is not None and rv else "-")])
    dy = b["dy"] if b["dy"] is not None else (0.0 if b["cap"] else None)
    it.append([None if dy is None or med.get("dy_all") is None else dy >= med["dy_all"] and dy > 0, "배당수익률 %s · 시장 중앙 %s" % (fmt(dy, 2, "%"), fmt(med.get("dy_all"), 2, "%"))])
    ge = b["ge"]
    it.append([None if med.get("ge") is None or (ge is None and b["gspan"] is None) else (ge is not None and ge >= med["ge"]), "이익 성장률 %s · 시장 중앙 %s" % (fmt(ge, 1, "%"), fmt(med.get("ge"), 1, "%"))])
    c = b["A"][L]
    ca, cl = g(c, "ca"), g(c, "cl")
    dm = med["de"].get(b["ind"][:2])
    ok1 = None if not ca or not cl else ca / cl >= 1.5
    ok2 = None if b["de"] is None or dm is None else b["de"] <= dm
    it.append([None if ok1 is None or ok2 is None else ok1 and ok2, "유동비율 %s · 차입금 ÷ 자본 %s(업종 중앙 %s)" % (fmt(ca / cl * 100, 0, "%") if ca and cl else "-", fmt(b["de"], 1, "%"), fmt(dm, 1, "%"))])
    return it


def oneil(b, px, rs_cut):
    """윌리엄 오닐(CAN SLIM 중 재무·가격으로 잴 수 있는 것): C·A(이익 증가, ROE)·N(신고가 근처)·S(주식 수)·L(주도주)"""
    it = []
    L, ni = b["L"], b["ni"]
    a, z = ni.get(L - 1), ni.get(L)
    it.append([None if a is None or z is None else (a > 0 and z >= a * 1.25), "%d년 %s → %d년 %s" % (L - 1, money(a), L, money(z))])
    s4 = [ni.get(L - i) for i in range(3, -1, -1)]
    if None not in s4:
        up = all(y > x for x, y in zip(s4, s4[1:])) and s4[0] > 0
        cg = ((s4[3] / s4[0]) ** (1 / 3) - 1) * 100 if s4[0] > 0 and s4[3] > 0 else None
        it.append([up and cg is not None and cg >= 25, "3년 연속 증가 %s · 연평균 %s" % ("예" if up else "아니오", fmt(cg, 1, "%"))])
    else:
        it.append([None, "자료 부족(4년 필요)"])
    rL = b["roe"].get(L)
    it.append([None if rL is None else rL >= 17, "ROE %s" % fmt(rL, 1, "%")])
    hi = px.get("hi")
    it.append([None if hi is None else hi >= 85, "52주 최고가의 %s" % fmt(hi, 1, "%")])
    k1, k0 = g(b["A"][L], "cap"), g(b["A"].get(L - 3), "cap")
    it.append([None if k1 is None or k0 is None else k1 <= k0 * 1.001, "자본금 %s → %s" % (money(k0), money(k1))])
    r12 = px.get("r12")
    it.append([None if r12 is None or rs_cut is None else r12 >= rs_cut, "1년 주가 %s · 상위 20%% 경계 %s" % (fmt(r12, 1, "%"), fmt(rs_cut, 1, "%"))])
    return it


def fair(b, med, bbb):
    """적정 시가총액 추정(원). [이름, 가정, 값] — 값이 0 이하이면 None(추정 불가)으로 남긴다.
    중심값은 이익이 흑자(최근 3년 평균 순이익 > 0)일 때만: 그레이엄 수·S-RIM(초과이익 매년 10% 감소, 금융업은 초과이익 지속 = 적정 PBR)·업종 PER 중 양수인 값의 중앙값"""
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
            lab = "잔여이익모형(S-RIM, %s%s)" % (nm, " = 적정 PBR ROE ÷ 요구수익률" if om == 1.0 else "")
            out.append([lab, "자본 + 자본 × (ROE %s − 요구수익률 %s) × %.1f ÷ (1 + 요구수익률 − %.1f)" % (fmt(rw * 100, 1, "%"), fmt(bbb, 2, "%"), om, om), v if v > 0 else None])
    mp = med["iper"].get(b["ind"][:2], med["per"])
    if ni3 and ni3 > 0 and mp:
        out.append(["업종 PER", "최근 3년 평균 순이익 × 업종 PER 중앙값 %s" % fmt(mp, 1, "배"), ni3 * mp])
    pos = [v for *_, v in out if v]
    if not out:
        return out, None, None, None, "이익이 적자이거나 자본이 마이너스라 추정할 방식이 없음"
    if not (ni3 and ni3 > 0):
        return out, None, None, None, "최근 3년 평균 순이익이 적자라 적정가치 중심을 정하지 않음(이익 기반 추정이 성립하지 않음)"
    key = "초과이익 지속" if b["fin"] else "10% 감소"
    core = [v for n, _, v in out if v and (n == "그레이엄 수" or key in n or n == "업종 PER")]
    if not core:
        return out, None, None, None, "양수로 나온 추정값이 없음"
    return out, statistics.median(core), min(pos), max(pos), None


def hu(x):
    """사사오입(0.5는 올림)"""
    return int(math.floor(x + 0.5)) if x >= 0 else -int(math.floor(-x + 0.5))


# ── 과거 시점 계산에 쓰는 자료 ──
def load_prices():
    """data/market/hist(공표 종가) + adj.json(기준가 조정) → {코드: (날짜 목록, 수정주가 목록)}"""
    import sys
    sys.path.insert(0, str(ROOT / "scripts"))
    import adjlib
    ev = adjlib.load(M / "adj.json")
    cl = {}
    if not (M / "hist").exists():
        return {}
    for yd in sorted((M / "hist").iterdir()):
        if not yd.name.isdigit():
            continue
        for f in sorted(yd.glob("*.json")):
            j = json.loads(f.read_text(encoding="utf-8"))
            for c, arr in j["s"].items():
                d = cl.setdefault(c, {})
                for t, v in zip(j["d"], arr):
                    if v:
                        d[t] = v
    out = {}
    for c, d in cl.items():
        ts = sorted(d)
        out[c] = (ts, adjlib.adjust(ev.get(c), ts, [d[t] for t in ts]))
    return out


def px_at(P, c, day):
    """그날(없으면 그 전 마지막 거래일) 수정주가"""
    if c not in P:
        return None, None
    ts, vs = P[c]
    import bisect
    i = bisect.bisect_right(ts, day) - 1
    return (ts[i], vs[i]) if i >= 0 else (None, None)


def px_feats(P, c, day):
    """52주 최고가 대비(%), 최고가의 몇 %, 1년 수익률(%) — 수정주가, 그날까지"""
    if c not in P:
        return {}
    ts, vs = P[c]
    import bisect
    j = bisect.bisect_right(ts, day)
    if j == 0:
        return {}
    d0 = (datetime.strptime(day, "%Y%m%d") - timedelta(days=365)).strftime("%Y%m%d")
    i0 = bisect.bisect_right(ts, d0)
    win = vs[i0:j]
    cur = vs[j - 1]
    o = {}
    if win and ts[j - 1] >= (datetime.strptime(day, "%Y%m%d") - timedelta(days=14)).strftime("%Y%m%d"):
        mx = max(win)
        o["hi"] = cur / mx * 100
        o["dd"] = (cur / mx - 1) * 100
        if i0 > 0:
            o["r12"] = (cur / vs[i0 - 1] - 1) * 100
    return o


def rate_at(day):
    """그날(없으면 그 전) 회사채 3년 BBB-·국고채 10년 금리 — data/market/daily_long.json(한국은행 ECOS)"""
    p = M / "daily_long.json"
    if not p.exists():
        return {}
    s = json.loads(p.read_text(encoding="utf-8"))["s"]
    out = {}
    import bisect
    for k in ("corpbbb", "ktb10"):
        if k in s:
            ts, vs = s[k]["t"], s[k]["v"]
            i = bisect.bisect_right(ts, day) - 1
            while i >= 0 and vs[i] is None:
                i -= 1
            if i >= 0:
                out[k] = (vs[i], ts[i])
    return out


def deep_pit(o, Y, cap, ind):
    """scripts/build_deepfin.py 와 같은 함수로 Y년 기준 F·Z·M 점수, 이익수익률·투하자본수익률·이자보상배율"""
    import sys
    sys.path.insert(0, str(ROOT / "scripts"))
    import build_deepfin as bdf
    fin = ind[:2] in ("64", "65", "66")
    manuf = "10" <= ind[:2] <= "33"
    y = o["y"]
    c, p, pp = y.get(str(Y)), y.get(str(Y - 1)), y.get(str(Y - 2))
    if not c:
        return {}
    ym = bdf.year_metrics(c, p or {}, cap, fin, True)
    d = {"v": {"int_cov": bdf.r(ym.get("int_cov"), 2), "ey": bdf.r(ym.get("ey"), 2)}, "_ey": ym.get("ey"), "_roc": ym.get("_roc")}
    if not fin:
        fs = bdf.piotroski(c, p, pp)
        z = bdf.altman(c, cap, manuf)
        mb = bdf.beneish(c, p or {})
        d.update({"f": fs["score"] if fs else None, "fn": fs["n"] if fs else None, "z": z["z"] if z else None, "zk": z["kind"] if z else None,
                  "zone": z["zone"] if z else None, "mb": mb["m"] if mb else None})
    return d


def run(raw, info, caps, Y, bbb, ktb10, P, day):
    """한 시점의 채점. Y: 마지막 사업연도(None 이면 자료가 있는 마지막 해), caps: {코드: 시가총액(원)}, day: 가격 기준일"""
    base, deep = {}, {}
    for cc, o in raw.items():
        codes = [c for c in o.get("codes", []) if c in info]
        if not codes:
            continue
        if Y is not None:
            o = dict(o, y={k: v for k, v in o["y"].items() if int(k) <= Y})
        if not any(v.get("ta") is not None for v in o["y"].values()):
            continue
        L = max(int(k) for k, v in o["y"].items() if v.get("ta") is not None)
        if Y is not None and L != Y:
            continue  # 그해 사업보고서가 없는 회사(그 뒤 상장 등)는 그 시점 계산에서 뺀다
        main_c = next((c for c in codes if c.endswith("0")), codes[0])
        cap = sum(caps.get(c) or 0 for c in codes) or None
        if Y is not None and not caps.get(main_c):
            continue  # 그날 시세가 없는 회사(그 뒤 상장)는 뺀다
        ind = info[main_c]["ind"]
        fin = ind[:2] in ("64", "65", "66")
        b = corp_base(o, cap, ind, fin)
        b["code"], b["codes"], b["corp"] = main_c, codes, cc
        b["per_hist"] = _PH.get(main_c, [])
        base[main_c] = b
        deep[main_c] = deep_pit(o, b["L"], cap, ind)
    # 마법공식 순위(scripts/build_deepfin.py 와 같은 규칙): 금융업 제외, 이익수익률 > 0
    pool = [c for c, d in deep.items() if not base[c]["fin"] and d.get("_ey") is not None and d.get("_roc") is not None and d["_ey"] > 0]
    r1 = {c: i for i, c in enumerate(sorted(pool, key=lambda c: -deep[c]["_ey"]))}
    r2 = {c: i for i, c in enumerate(sorted(pool, key=lambda c: -deep[c]["_roc"]))}
    for i, c in enumerate(sorted(pool, key=lambda c: (r1[c] + r2[c], r1[c]))):
        deep[c]["mf"] = i + 1
        deep[c]["roc"] = r(deep[c]["_roc"], 1)
    n_mf = len(pool)
    nf = [b for b in base.values() if not b["fin"]]

    def q(vals, p):
        vals = sorted(vals)
        return vals[min(len(vals) - 1, int(len(vals) * p))] if vals else None
    pers = [b["per"] for b in nf if b["per"]]
    med = {"per": statistics.median(pers) if pers else None,
           "dy": statistics.median([b["dy"] for b in nf if b["dy"]]) if any(b["dy"] for b in nf) else None,  # 배당하는 회사의 중앙값
           "dy_all": statistics.median([b["dy"] or 0 for b in nf if b["cap"]]) if nf else None,  # 배당 없음 0 포함
           "trr": statistics.median([b["trr"] for b in nf if b["trr"] is not None and b["trr"] > 0 and b["ge"] <= 50]) if any(b["trr"] for b in nf) else None,
           "per20": q(pers, 0.2), "cap33": q([b["cap"] for b in nf if b["cap"]], 2 / 3), "roe33": q([b["roe"][b["L"]] for b in nf if b["L"] in b["roe"]], 2 / 3),
           "ge": statistics.median([b["ge"] for b in nf if b["ge"] is not None]) if any(b["ge"] is not None for b in nf) else None,
           "opm": {}, "iper": {}, "de": {}}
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
        de = [b["de"] for b in v if b["de"] is not None]
        if len(de) >= 5:
            med["de"][k] = statistics.median(de)
    revs = sorted(b["rev"].get(b["L"]) for b in nf if b["rev"].get(b["L"]))
    rev_cut = revs[int(len(revs) * 2 / 3)] if revs else None
    PX = {c: px_feats(P, c, day) for c in base}
    rs_cut = q([PX[c]["r12"] for c in base if PX[c].get("r12") is not None], 0.8)

    mfp = [c for c, d in deep.items() if d.get("mf")]
    rk_ey = {c: i + 1 for i, c in enumerate(sorted(mfp, key=lambda c: -((deep[c].get("v") or {}).get("ey") or -1e9)))}
    rk_roc = {c: i + 1 for i, c in enumerate(sorted(mfp, key=lambda c: -(deep[c].get("roc") or -1e9)))}
    summ, det = {}, {}
    for code, b in base.items():
        d = deep.get(code) or {}
        px = PX.get(code) or {}
        sc, items = {}, {}
        if not b["fin"]:
            items["buf"] = buffett(b, med, ktb10)
            items["lyn"] = lynch(b)
            items["gra"] = graham(b, rev_cut)
            items["nef"] = neff(b, med)
            items["fis"] = fisher(b)
            items["tem"] = templeton(b, med, px)
            items["dre"] = dreman(b, med)
            items["one"] = oneil(b, px, rs_cut)
            for k, *_x, defs in GURUS:
                if k in items:
                    sc[k] = score(items[k], defs)
            if d.get("mf") and n_mf > 1:
                rk = d["mf"]
                sc["grb"] = hu(100 * (1 - (rk - 1) / (n_mf - 1)))
                ey, roc = (d.get("v") or {}).get("ey"), d.get("roc")
                n3 = max(1, round(n_mf * 0.3))
                items["grb"] = [[rk_ey.get(code, n_mf) <= n3, "%s · %s위" % (fmt(ey, 1, "%"), "{:,}".format(rk_ey.get(code, n_mf)))], [rk_roc.get(code, n_mf) <= n3, "%s · %s위" % (fmt(roc, 1, "%"), "{:,}".format(rk_roc.get(code, n_mf)))], [rk <= max(1, n_mf * 0.1), "%s위 / %s곳(상위 %s)" % ("{:,}".format(rk), "{:,}".format(n_mf), fmt(rk / n_mf * 100, 1, "%"))]]
            else:
                sc["grb"] = None
                items["grb"] = [[None, "적자이거나 자료 없음"], [None, "-"], [None, "순위 밖"]]
            if d.get("f") is not None and (d.get("fn") or 0) >= 7:
                sc["pio"] = hu(d["f"] / d["fn"] * 100)
                items["pio"] = [[d["f"] >= 7, "F점수 %d / %d" % (d["f"], d["fn"])]]
            else:
                sc["pio"] = None
                items["pio"] = [[None, "자료 부족"]]
        q_, grade, qp, qn = quality(b, d) if not b["fin"] else ([], None, 0, 0)
        fv, fc, flo, fhi, fvx = fair(b, med, bbb)
        gap = (b["cap"] / fc - 1) * 100 if fc and b["cap"] else None
        zone = None if gap is None else "저평가 구간" if gap <= -SEL["gap"] else "적정 구간" if gap <= SEL["gap"] else "고평가 구간"
        vals = [v for v in sc.values() if v is not None]
        avg_ = r(sum(vals) / len(vals), 1) if len(vals) >= 6 else None
        n70 = sum(1 for v in vals if v >= 70)
        summ[code] = {"name": info[code]["name"], "m": info[code]["m"], "ind": b["ind"][:2], "fy": b["L"], "fin": b["fin"], "sc": sc, "avg": avg_, "n70": n70,
                      "grade": grade, "qp": qp, "qn": qn, "type": lynch_type(b) if not b["fin"] else "금융업",
                      "cap": r(eok(b["cap"]), 0), "fc": None if fc is None else r(eok(fc), 1 if eok(fc) < 100 else 0), "flo": r(eok(flo), 0), "fhi": r(eok(fhi), 0),
                      "gap": r(gap, 1), "zone": zone, "fvx": fvx,
                      "per": r(b["per"], 1), "pbr": r(b["pbr"], 2), "roe": r(mean([b["roe"].get(b["L"] - i) for i in range(3) if (b["L"] - i) in b["roe"]]), 1),
                      "ge": r(b["ge"], 1), "dy": r(b["dy"], 2), "r12": r(px.get("r12"), 1), "hi": r(px.get("hi"), 1)}
        det[code] = {"items": items, "q": q_, "fv": [[n, a, None if v is None else r(eok(v), 1 if eok(v) < 100 else 0)] for n, a, v in fv], "fy": b["L"], "span": b["gspan"], "years": [b["Y"][0], b["L"]]}
    # 업종(산업분류 2자리) 안 순위: 대가 평균 높은 순, 같은 업종 비금융 채점 회사 중
    byi = {}
    for c, s in summ.items():
        if s["avg"] is not None:
            byi.setdefault(s["ind"], []).append(c)
    for k, cs in byi.items():
        for i, c in enumerate(sorted(cs, key=lambda c: (-summ[c]["avg"], -summ[c]["n70"], c))):
            summ[c]["ir"], summ[c]["in"] = i + 1, len(cs)
    # 최종 선별(연구용)
    sel = [c for c, s in summ.items() if not s["fin"] and s["grade"] == SEL["grade"] and s["avg"] is not None and s["avg"] >= SEL["avg"]
           and s["n70"] >= SEL["n70"] and s["zone"] in ("저평가 구간", "적정 구간") and (s["cap"] or 0) >= SEL["cap"]]
    for i, c in enumerate(sorted(sel, key=lambda c: (-summ[c]["avg"], -summ[c]["n70"], summ[c]["gap"], c))):
        summ[c]["sel"] = i + 1
    return {"summ": summ, "det": det, "base": base, "n_mf": n_mf, "med": med, "rev_cut": rev_cut, "n_sel": len(sel), "rs_cut": rs_cut}


def backtest(H, P, kospi, last_day):
    """과거 시점마다 같은 규칙으로 고른 묶음의 그 뒤 1년·3년 주가 수익률(수정주가, 배당 제외, 같은 비중)"""
    dates = sorted(H)
    groups = [("sel", "최종 선별")] + [(k, n + " 70점 이상") for k, n, *_ in GURUS] + [("q_a", "재무 품질 우수"), ("all", "비교 기준: 채점 대상 전체")]
    out = []
    for i, day in enumerate(dates):
        R = H[day]["summ"]
        ends = {"1y": dates[i + 1] if i + 1 < len(dates) else None, "3y": dates[i + 3] if i + 3 < len(dates) else None}
        row = {"day": day, "fy": H[day]["fy"], "n": sum(1 for s in R.values() if not s["fin"]), "g": {}}
        for hz, end in list(ends.items()) + [("now", last_day)]:
            if hz != "now" and end is None:
                continue
            rets = {}
            for c, s in R.items():
                if s["fin"]:
                    continue
                _, a = px_at(P, c, day)
                te, z = px_at(P, c, end)
                if a and z and te and te > day:
                    rets[c] = (z / a - 1) * 100
            for gk, _ in groups:
                if gk == "sel":
                    cs = [c for c, s in R.items() if s.get("sel")]
                elif gk == "q_a":
                    cs = [c for c, s in R.items() if s["grade"] == "우수"]
                elif gk == "all":
                    cs = [c for c, s in R.items() if not s["fin"]]
                else:
                    cs = [c for c, s in R.items() if (s["sc"].get(gk) or 0) >= 70]
                xs = [rets[c] for c in cs if c in rets]
                if not xs:
                    continue
                allm = statistics.median(rets.values()) if rets else None
                row["g"].setdefault(gk, {})[hz] = {"n": len(xs), "avg": r(sum(xs) / len(xs), 1), "med": r(statistics.median(xs), 1),
                                                    "win": r(sum(1 for x in xs if x > allm) / len(xs) * 100, 0) if allm is not None else None}
            row.setdefault("end", {})[hz] = end
            if kospi and end:
                k0, k1 = kospi_at(kospi, day), kospi_at(kospi, end)
                if k0 and k1:
                    row.setdefault("kospi", {})[hz] = r((k1 / k0 - 1) * 100, 1)
        row["sel"] = [[c, R[c]["name"], R[c]["avg"]] for c in sorted((c for c, s in R.items() if s.get("sel")), key=lambda c: R[c]["sel"])]
        out.append(row)
    return {"rows": out, "groups": groups}


def kospi_at(k, day):
    import bisect
    i = bisect.bisect_right(k["t"], day) - 1
    while i >= 0 and k["v"][i] is None:
        i -= 1
    return k["v"][i] if i >= 0 else None


def main():
    if not SRC.exists():
        print("DART 상세 재무 자료가 아직 없음")
        return
    st = json.loads((M / "stocks.json").read_text(encoding="utf-8"))
    C = {n: i for i, n in enumerate(st["cols"])}
    info = {row[C["종목코드"]]: {"name": row[C["종목명"]], "cap": (row[C["시가총액(억 원)"]] or 0) * 1e8, "ind": str(row[C["업종 코드(한국표준산업분류)"]] or ""),
                                "m": str(row[C["시장(0 유가증권·1 코스닥)"]]), "px": row[C["종가(원)"]]} for row in st["rows"]}
    raw = {}
    for f in sorted(SRC.glob("[0-9][0-9].json")):
        raw.update(json.loads(f.read_text(encoding="utf-8")))
    rt, rts = rate()
    bbb, ktb10 = rt.get("corpbbb"), rt.get("ktb10")
    P = load_prices()
    day = st["meta"]["date"]
    # ── 과거 시점(사업연도 다음 해 4월 첫 거래일 공표 시가총액) ──
    cp = OUTD / "caps.json"
    CAPS = json.loads(cp.read_text(encoding="utf-8"))["d"] if cp.exists() else {}
    days = [d0 for d0 in sorted(CAPS) if d0 < day]
    RT = {d0: {k: v[0] for k, v in rate_at(d0).items()} for d0 in days}
    capd = {d0: {c: v[0] for c, v in CAPS[d0].items() if v and v[0]} for d0 in days}
    # 1차: 시점마다 PER 만 모은다(템플턴 '자기 과거보다 싼가'에 씀)
    PH = {}
    for d0 in days:
        res = run_with_ph(raw, info, capd[d0], int(d0[:4]) - 1, RT[d0].get("corpbbb"), RT[d0].get("ktb10"), P, d0, {}, d0)
        for c, b in res["base"].items():
            if b["per"]:
                PH.setdefault(c, []).append((d0, b["per"]))
    # 2차: 과거 시점 채점(그 시점 전 PER 만 씀) — 점수 추이·과거 성과 점검용
    H = {}
    for d0 in days:
        res = run_with_ph(raw, info, capd[d0], int(d0[:4]) - 1, RT[d0].get("corpbbb"), RT[d0].get("ktb10"), P, d0, PH, d0)
        res["fy"], res["rate"] = int(d0[:4]) - 1, RT[d0]
        H[d0] = res
        print("과거 시점 %s(%d년 재무): %d곳 · 최종 선별 %d곳" % (d0, res["fy"], len(res["summ"]), res["n_sel"]))
    # ── 현재(최신 시가총액) ──
    cur = run_with_ph(raw, info, {c: v["cap"] for c, v in info.items()}, None, bbb, ktb10, P, day, PH, day)
    summ, det = cur["summ"], cur["det"]
    for code, s in summ.items():
        s["px"] = info[code]["px"]
        s["fpx"] = round(s["px"] * s["fc"] / s["cap"]) if s["fc"] and s["cap"] and s["px"] else None
    # 종목별 점수 추이(과거 시점 + 현재)
    for code in summ:
        h = []
        for d0 in sorted(H):
            x = H[d0]["summ"].get(code)
            if x:
                h.append([d0, x["fy"], x["avg"], x["grade"], {k: v for k, v in x["sc"].items() if v is not None}, x["zone"], x["gap"], x.get("sel"), x.get("ir"), x.get("in")])
        s = summ[code]
        h.append([day, s["fy"], s["avg"], s["grade"], {k: v for k, v in s["sc"].items() if v is not None}, s["zone"], s["gap"], s.get("sel"), s.get("ir"), s.get("in")])
        det[code]["hist"] = h
    dl = json.loads((M / "daily_long.json").read_text(encoding="utf-8"))["s"] if (M / "daily_long.json").exists() else {}
    bt = backtest(H, P, dl.get("kospi"), day) if H else None
    meta = {"built": datetime.now().strftime("%Y-%m-%d %H:%M"), "date": day, "n": len(summ), "n_sel": cur["n_sel"], "n_mf": cur["n_mf"],
            "gurus": [{"k": k, "name": n, "book": bk, "items": [list(x) for x in defs]} for k, n, bk, defs in GURUS], "qual": [list(x) for x in QUAL],
            "rate": {"bbb": bbb, "bbb_t": rts.get("corpbbb"), "ktb10": ktb10, "ktb10_t": rts.get("ktb10")}, "sel": SEL,
            "med": {"per": r(cur["med"]["per"], 1), "dy": r(cur["med"]["dy"], 2), "trr": r(cur["med"]["trr"], 2), "rev_cut": r(eok(cur["rev_cut"]), 0),
                    "per20": r(cur["med"]["per20"], 1), "roe33": r(cur["med"]["roe33"], 1), "rs20": r(cur["rs_cut"], 1)},
            "ind": {k: v for k, v in (st.get("ind") or {}).items() if len(k) == 2},
            "bt": bt, "hist_days": sorted(H),
            "src": "금융감독원 Open DART 「단일회사 전체 재무제표」(사업보고서, 연결 우선) · 시가총액·종가: 금융위원회 「주식시세정보」(원자료 한국거래소) · 금리: 한국은행 경제통계시스템(ECOS) 817Y002 「시장금리(일별)」"}
    (M / "guru.json").write_text(json.dumps({"meta": meta, "s": summ}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    OUTD.mkdir(parents=True, exist_ok=True)
    sh = {}
    for code, v in det.items():
        b = cur["base"][code]
        for c in b["codes"]:
            sh.setdefault(c[-2:], {})[c] = dict(v, main=code)
    for k, v in sh.items():
        (OUTD / (k + ".json")).write_text(json.dumps({"s": v}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    gs = {}
    for s in summ.values():
        if s["grade"]:
            gs[s["grade"]] = gs.get(s["grade"], 0) + 1
    print("대가 기준: %d곳 · 품질 등급 %s · 최종 선별 %d곳 · 적정가치 산정 불가 %d곳 · 금리 BBB- %s / 국고10 %s" % (len(summ), gs, cur["n_sel"], sum(1 for s in summ.values() if s["fc"] is None), bbb, ktb10))


def run_with_ph(raw, info, caps, Y, bbb, ktb10, P, day, PH, upto):
    """run 과 같되 템플턴 '과거 PER'을 그 시점 전 4월 첫 거래일들의 PER(최근 5개)로 채운다"""
    global _PH
    _PH = {c: [v for d, v in xs if d < upto][-5:] for c, xs in PH.items()}
    return run(raw, info, caps, Y, bbb, ktb10, P, day)


_PH = {}


if __name__ == "__main__":
    main()
