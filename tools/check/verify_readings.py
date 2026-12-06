"""'그래프 읽기' 자동 검증(자체 모니터링)

사이트를 실제로 열어 그래프마다 붙은 해설 문장을 모두 모으고, 세 가지로 확인한다.
 1) 독립 재계산: 한국은행 자료(data/ecos/econ.json, 국제 원자재 가격 포함)와 지역 물가 자료(data/ecos/prices_region.json·prices/:
    국가통계포털 시도별 소비자물가지수, 경상북도 밥상물가)로 문장 속 값·변화폭·순위를 화면 코드와 따로 다시 계산해 맞춰 본다.
 2) 같은 카드 표와 대조: '이름(값, …)' 꼴로 적은 값이 그 카드의 표·막대 목록의 같은 이름 줄에 실제로 있는지 본다.
 3) 기본 점검: 빈 값(NaN·undefined·–%), 그래프는 있는데 해설이 없는 카드, 자료보다 늦은 날짜.
결과는 data/check/readings.json 에 남기고, 틀린 문장이 있으면 종료 코드 1(자동 작업이 실패로 표시되어 알림이 간다).

실행: 저장소 맨 위에서 python3 -m http.server 8765 를 띄운 뒤 python3 tools/check/verify_readings.py
"""
import json
import os
import re
import sys
from datetime import datetime, timezone, timedelta
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import gzjson  # noqa: E402

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rmarket_check as RMK  # noqa: E402  부동산 경기지표 화면 재계산 규칙
import unit_check as UCK  # noqa: E402  단위(분기·반기·연)로 묶은 그래프 해설 재계산
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "explorer"))
import exlib as EXL  # noqa: E402  데이터 탐색기: 원 파일을 따로 읽어 그래프 읽기를 처음부터 다시 만듦

ROOT = Path(__file__).resolve().parents[2]
BASE = os.environ.get("BASE", "http://127.0.0.1:8765/")
OUT = ROOT / "data" / "check" / "readings.json"
PAGES = ["econ", "econ/region", "econ/prices", "analysis/00", "analysis/37", "analysis/37050", "analysis/22", "analysis/11",
         "analysis/theme/jr", "analysis/theme/food", "analysis/theme/fchain", "analysis/theme/gex", "analysis/theme/jr65", "analysis/theme/pcmp",
         "analysis/5g3t", "analysis/vs-sido", "analysis/pop", "analysis/pop/37050"]
PAGES += ["indicators", "analysis/ksic", "analysis/vs-sgg", "analysis/daegyeong", "analysis/smart"]
PAGES += ["realty/apt", "realty/rent", "realty/house", "realty/land", "realty/etc", "realty/auction"]  # 부동산 실거래(국토교통부, 전국), 공매(온비드)
PAGES += ["sanhak", "sanhak/lab", "sanhak/venture", "sanhak/innobiz", "sanhak/bi", "sanhak/rnd", "sanhak/uni"]
PAGES += ["rmarket", "rmarket/price", "rmarket/land", "rmarket/deal", "rmarket/supply", "rmarket/commercial", "rmarket/finance"]  # 부동산 경기지표(국가통계포털·한국은행)
PAGES += ["explorer"]  # 데이터 탐색기: 질문 카드(바로 해 보기)마다 열어 그래프 읽기를 exlib 로 다시 만들어 맞춤(아래 main)
if os.environ.get("PAGES"):
    PAGES = os.environ["PAGES"].split()
VIEWS = os.environ.get("VIEWS", "1") == "1"  # 보기 설정(지표·보기 방식·값 변환·비교·정렬)의 대표 조합을 카드마다 다시 그려 본다
UNITS = os.environ.get("UNITS", "Q H Y").split()  # 단위를 고를 수 있는 화면은 이 단위마다 다시 열어 본다(빈 값이면 건너뜀)
ECON_REGIONS = ["서울", "대구", "부산"]
RM_REGIONS = ["22", "11", ("sgg",)]  # 부동산 경기지표: 기본(경북) 말고 더 볼 지역(대구·서울, 경북 시군구 하나)  # 지역 경기·금융·지역 물가 화면에서 기본(경북) 말고 더 볼 지역

COLLECT = """() => [...document.querySelectorAll('.chart-card, .ec-hero')].filter(c => c.offsetParent).map(c => {
  const h = c.querySelector('h4, h3'), g = c.querySelector('.gi-read');
  const rows = [...c.querySelectorAll('table tr')].map(r => [...r.children].map(x => x.textContent.trim()))
    .concat([...c.querySelectorAll('.cmp-bar')].map(b => [...b.children].map(x => x.textContent.trim())))
    .concat([...c.querySelectorAll('.fc-cr')].map(b => [...b.children].map(x => x.textContent.trim())));
  return { title: h ? h.textContent.trim() : '', lines: g ? [...g.querySelectorAll('li')].map(l => l.textContent.replace(/\\u00a0/g, ' ')) : null, // 줄바꿈 막는 빈칸(숫자·단위 붙이기)은 보통 빈칸으로
           chart: !!c.querySelector('.chart svg, .map-box svg'), rows,
           gq: c.__gbqu || null, ex: c.__gbex ? c.__gbex.cfg : null, uo: !!c.querySelector('.qc-f select[aria-label^="시점 단위"]') || !!document.querySelector('.q-unit select') };
})"""


def q(x, d):
    """화면(toLocaleString)과 같은 반올림: 0.5는 0에서 멀어지는 쪽."""
    return float(Decimal(repr(float(x))).quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP)) if d else float(Decimal(repr(float(x))).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def num(s):
    return float(s.replace(",", "").replace("−", "-").replace("+", ""))


def dec(s):
    s = s.replace(",", "")
    return len(s.split(".")[1]) if "." in s else 0


# ───────── 1) 한국은행 자료로 다시 계산 ─────────
E = json.loads((ROOT / "data/ecos/econ.json").read_text(encoding="utf-8"))


def ser(s):
    return dict(zip(s["t"], s["v"])) if s else {}


def mo(t, k):
    y, m = int(t[:4]), int(t[4:])
    m += k
    while m < 1:
        m += 12; y -= 1
    while m > 12:
        m -= 12; y += 1
    return "%d%02d" % (y, m)


def yoy(s):
    return {t: (v / s[mo(t, -12)] - 1) * 100 for t, v in s.items() if s.get(mo(t, -12))}


N = {k: ser(v) for k, v in E["nat"].items()}
NAT = {  # 문장 속 이름 → (월별 값, 소수 자리, 종류)
    "소비자물가 상승률": (yoy(N["cpi"]), 1, "rate"),
    "수출": ({t: v / 1e5 for t, v in N["exp"].items()}, 0, "amount"),
    "수입": ({t: v / 1e5 for t, v in N["imp"].items()}, 0, "amount"),
    "경제심리지수": (N["esi"], 1, "index"),
    "소비자심리지수": (N["ccsi"], 1, "index"),
    "제조업 업황 BSI": (N["bsi_C0000"], 0, "index"),
    "비제조업 업황 BSI": (N["bsi_Y9900"], 0, "index"),
    "원/달러 환율(월평균)": (N["fx_0000001"], 1, "price"),
    "코스피": (N.get("kospi", {}), 2, "price"),
    "코스닥": (N.get("kosdaq", {}), 2, "price"),
}
# 국제 원자재 가격(902Y003): 화면 이름(원유는 '원유(WTI)'처럼 괄호로)
CMN = {"010101": "원유(WTI)", "010102": "원유(두바이)", "010103": "원유(브렌트)"}
for _k, _s in E["nat"].items():
    if _k.startswith("cm_") and _s.get("t"):
        NAT[CMN.get(_k[3:], _s["name"])] = (N[_k], 2, "price")
R = {k: {r: ser(s) for r, s in v["regions"].items()} for k, v in E["reg"].items()}
FULL = {"전남광주(통합)": "전남광주"}


def t_of(y, m):
    return "%s%02d" % (y, int(m))


def check_econ(line, errs):
    """맞으면 True, 규칙이 없으면 None, 틀리면 False(errs 에 이유)."""
    hit = False
    m = re.match(r"(\d{4})년 (\d{1,2})월(?: 말)? (.+?)[은는] ([−\-\d,.]+)", line)
    if m and m.group(3) in NAT:
        hit = True
        S, d, kind = NAT[m.group(3)]
        t = t_of(m.group(1), m.group(2))
        if t not in S:
            errs.append("%s %s 값이 자료에 없음" % (m.group(3), t)); return False
        v = num(m.group(4))
        if q(S[t], dec(m.group(4))) != v:
            errs.append("%s %s: 문장 %s, 자료 %s" % (m.group(3), t, m.group(4), q(S[t], dec(m.group(4))))); return False
        # 1년 전 대비 %(금액·가격)
        m2 = re.search(r"1년 전 대비 ([\d.,]+)% (증가|감소)", line) or re.search(r"1년 전보다 ([\d.,]+)% (하락|상승)", line)
        if m2 and kind in ("amount", "price"):
            p = S.get(mo(t, -12))
            g = (S[t] / p - 1) * 100 if p else None
            sign = 1 if m2.group(2) in ("증가", "상승") else -1
            if g is None or q(abs(g), 1) != num(m2.group(1)) or (q(g, 1) != 0 and (g > 0) != (sign > 0)):
                errs.append("%s 1년 전 대비 변화: 문장 %s%% %s, 자료 %s" % (m.group(3), m2.group(1), m2.group(2), None if g is None else round(g, 2))); return False
        m3 = re.search(r"전월보다 ([\d.,]+)(%p|p) (높아짐|낮아짐|상승|하락)", line)
        if m3:
            p = S.get(mo(t, -1))
            gg = q(q(S[t], d) - q(p, d), d) if p is not None else None
            sign = 1 if m3.group(3) in ("높아짐", "상승") else -1
            if gg is None or abs(gg) != num(m3.group(1)) or (gg > 0) != (sign > 0):
                errs.append("%s 전월 대비: 문장 %s%s %s, 자료 %s" % (m.group(3), m3.group(1), m3.group(2), m3.group(3), gg)); return False
        m4 = re.search(r"전월 대비 ([−+\-]?[\d.,]+)%", line)
        if m4 and kind == "price":
            p = S.get(mo(t, -1))
            if p is None or q((S[t] / p - 1) * 100, 1) != num(m4.group(1)):
                errs.append("%s 전월 대비: 문장 %s%%" % (m.group(3), m4.group(1))); return False
        m5 = re.search(r"1년 전 대비 ([−+\-][\d.,]+)%", line)  # 부호를 붙여 적은 1년 전 대비 증감률(원자재·주가)
        if m5 and kind == "price":
            p = S.get(mo(t, -12))
            if p is None or q((S[t] / p - 1) * 100, 1) != num(m5.group(1)):
                errs.append("%s 1년 전 대비: 문장 %s%%" % (m.group(3), m5.group(1))); return False
        for word, yy, mm, val in re.findall(r"(최고|최저) (\d{4})년 (\d{1,2})월 ([\d,.]+)", line):  # 고른 기간 최고·최저: 그달 값이 맞는지
            tt = t_of(yy, mm)
            if tt not in S or q(S[tt], dec(val)) != num(val):
                errs.append("%s %s %s: 문장 %s, 자료 %s" % (m.group(3), word, tt, val, S.get(tt))); return False
    # 지역 금융: 'YYYY년 M월 경북 가계대출 연체율은 0.25%로 전국(0.41%)보다'
    m = re.match(r"(\d{4})년 (\d{1,2})월 (\S+) (가계대출|중소기업대출|원화대출금) 연체율은 ([\d.]+)%로 전국\(([\d.]+)%\)", line)
    if m:
        hit = True
        key = {"가계대출": "dq_hh", "중소기업대출": "dq_sme", "원화대출금": "dq_all"}[m.group(4)]
        t, reg = t_of(m.group(1), m.group(2)), FULL.get(m.group(3), m.group(3))
        a, n = R[key].get(reg, {}).get(t), R[key].get("전국", {}).get(t)
        if a is None or n is None or q(a, 2) != num(m.group(5)) or q(n, 2) != num(m.group(6)):
            errs.append("%s %s 연체율 %s: 문장 %s/%s, 자료 %s/%s" % (reg, m.group(4), t, m.group(5), m.group(6), a, n)); return False
    m = re.match(r"(\d{4})년 (\d{1,2})월 (\S+) 가계대출 증가율은 ([−\-\d.]+)%로 전국\(([−\-\d.]+)%\)", line)
    if m:
        hit = True
        t, reg = t_of(m.group(1), m.group(2)), FULL.get(m.group(3), m.group(3))
        a, n = yoy(R["hh_loan"].get(reg, {})).get(t), yoy(R["hh_loan"]["전국"]).get(t)
        if a is None or n is None or q(a, 1) != num(m.group(4)) or q(n, 1) != num(m.group(5)):
            errs.append("%s 가계대출 증가율 %s: 문장 %s/%s, 자료 %s/%s" % (reg, t, m.group(4), m.group(5), a, n)); return False
    m = re.match(r"(\d{4})년 (\d{1,2})월 (\S+) 예금은행 가계대출 잔액은 ([\d,.]+)조 원", line)
    if m:
        hit = True
        t, reg = t_of(m.group(1), m.group(2)), FULL.get(m.group(3), m.group(3))
        a = R["hh_loan"].get(reg, {}).get(t)
        if a is None or q(a / 1000, 1) != num(m.group(4)):
            errs.append("%s 가계대출 잔액 %s: 문장 %s조, 자료 %s" % (reg, t, m.group(4), a)); return False
    m = re.match(r"(\d{4})년 (\d{1,2})월 가계대출 증가율 상위는 (.+), 가장 낮은 곳은 (\S+)\(([−\-\d.]+)%\)", line)
    if m:
        hit = True
        t = t_of(m.group(1), m.group(2))
        pairs = re.findall(r"(\S+?)\(([−\-\d.]+)%\)", m.group(3)) + [(m.group(4), m.group(5))]
        for nm, val in pairs:
            reg = FULL.get(nm, nm)
            a = yoy(R["hh_loan"].get(reg, {})).get(t)
            if a is None or q(a, 1) != num(val):
                errs.append("%s 가계대출 증가율 %s: 문장 %s, 자료 %s" % (reg, t, val, a)); return False
    m = re.match(r"기준금리는 연 ([\d.]+)%로, (\d{4})년 (\d{1,2})월에 ([\d.]+)%에서 ([\d.]+)%로 (올린|내린)", line)
    if m:
        hit = True
        S = N["rate"]; ts = sorted(S)
        last = None
        for a, b in zip(ts, ts[1:]):
            if round(S[a] * 100) != round(S[b] * 100):
                last = (b, S[a], S[b])
        ok = last and last[0] == t_of(m.group(2), m.group(3)) and q(last[1], 2) == num(m.group(4)) and q(last[2], 2) == num(m.group(5)) and q(S[ts[-1]], 2) == num(m.group(1))
        if not ok:
            errs.append("기준금리 마지막 변경: 문장 %s, 자료 %s" % (line[:60], last)); return False
    return True if hit else None


# ───────── 1-2) 부동산 실거래가: 집계 자료(data/rtms, scripts/build_rtms.py 결과)로 다시 계산 ─────────
RT = ROOT / "data" / "rtms"
try:
    RTS = json.loads((RT / "summary.json").read_text(encoding="utf-8"))
except (OSError, ValueError):
    RTS = None
RT_TN = {"apt": "아파트 매매", "apt_silv": "아파트 분양권 전매", "rh": "연립다세대 매매", "sh": "단독/다가구 매매", "offi": "오피스텔 매매",
         "land": "토지 매매", "nrg": "상업업무용 부동산 매매", "indu": "공장·창고 등 매매", "apt_rent": "아파트 전월세",
         "rh_rent": "연립다세대 전월세", "sh_rent": "단독/다가구 전월세", "offi_rent": "오피스텔 전월세"}
RT_UD = {"land": 1, "nrg": 1, "indu": 1}  # ㎡당 가격 소수 자리(화면과 같음)
RT_BAND = {"60㎡ 이하": "~60", "60~85㎡": "60~85", "85~102㎡": "85~102", "102~135㎡": "102~135", "135㎡ 초과": "135~"}
# (화면, 유형 칩, 시군구 코드): 기본 화면 말고 더 볼 유형·지역
RT_JOBS = [("realty/apt", "분양권 전매", None), ("realty/rent", "연립다세대", None), ("realty/rent", "단독/다가구", None),
           ("realty/rent", "오피스텔", None), ("realty/house", "단독/다가구", None), ("realty/etc", "상업업무용", None),
           ("realty/etc", "공장·창고 등", None), ("realty/apt", None, "27290"), ("realty/land", None, "47190"), ("realty/rent", None, "27260"),
           ("realty/apt", None, "47940"), ("realty/rent", None, "47940")]  # 울릉군: 거래가 드문 곳(거래 없는 달·같은 건수 달)
_RTF = {}


def rt_file(code, t):
    k = (code, t)
    if k not in _RTF:
        try:
            _RTF[k] = json.loads(gzjson.read_text(RT / "sgg" / code / (t + ".json")))
        except (OSError, ValueError):
            _RTF[k] = None
    return _RTF[k]


def rt_name(code):
    """화면과 같은 이름: 전국에 같은 이름(중구·고성군 등)이 있어 시도를 붙인다(세종은 그대로)."""
    s = next((x for x in RTS["sgg"] if x["code"] == code), None)
    return None if not s else (s["name"] if s["sido"] == "세종" else s["sido"] + " " + s["name"])


def rt_short(code):
    s = next((x for x in RTS["sgg"] if x["code"] == code), None)
    return (s["name"], s["sido"]) if s else (None, None)


def rt_sido_full(short):
    return next((x.get("full") or x["name"] for x in RTS.get("sido") or [] if x["name"] == short), short)


def rt_last():
    return max([v.get("t1") or "" for v in (RTS or {}).get("types", {}).values()] or [""])


def mi(t):
    return int(t[:4]) * 12 + int(t[4:6]) - 1


def ym_add(ym, k):
    m = mi(ym) + k
    return "%d%02d" % (m // 12, m % 12 + 1)


def man_txt(v):
    """만 원 → '3억 2,500만 원'(화면과 같은 꼴)."""
    e, m = divmod(int(q(v, 0)), 10000)
    return ("{:,}억".format(e) + (" {:,}만".format(m) if m else "") + " 원") if e else "{:,}만 원".format(m)


def pct_ok(txt_abs, word, a, b, up):
    """'1.3% 감소' 꼴: 크기(소수 한 자리)와 방향."""
    if a is None or not b:
        return False
    p = (a / b - 1) * 100
    return q(abs(p), 1) == num(txt_abs) and (q(p, 1) == 0 or (p > 0) == (word == up))


def rank_of(vals, mine, d):
    """화면과 같은 순위: 보이는 자릿수로 견주어 나보다 큰 값의 수 + 1."""
    return 1 + sum(1 for v in vals if q(v, d) > q(mine, d))


def check_realty(line, ctx, errs):
    """부동산 실거래 해설 문장을 집계 자료로 다시 계산. 맞으면 True, 규칙 없으면 None, 틀리면 False(errs 에 이유)."""
    if not RTS or not ctx:
        return None
    t, code = ctx
    F = rt_file(code, t)
    if not F or t not in RT_TN:
        return None
    nm, tn, ud, rent = rt_name(code), RT_TN[t], RT_UD.get(t, 0), t.endswith("_rent")
    m0 = mi(F["t0"])

    def at(key, ym):
        i = mi(ym) - m0
        return F[key][i] if 0 <= i < len(F[key]) else None

    def bad(why):
        errs.append(why)
        return False
    hit = False
    cmp = RTS["cmp"].get(t) or {}
    rows = cmp.get("rows") or {}
    for a in re.finditer(r"최근 12개월\((\d{4})년 (\d{1,2})월~(\d{4})년 (\d{1,2})월\)", line):  # 비교 기간 표기
        if cmp.get("win") and [t_of(a.group(1), a.group(2)), t_of(a.group(3), a.group(4))] != cmp["win"]:
            return bad("최근 12개월 기간: 문장 %s, 자료 %s" % (a.group(0), cmp["win"]))
    # 월별 거래(매매): 'YYYY년 M월 {시군구} {유형} 거래는 N건으로 전월(P건)보다 …, 1년 전(Q건) 대비 X% 감소'
    m = re.match(r"(\d{4})년 (\d{1,2})월 (.+?) 거래는 ([\d,]+)건", line)
    if m and not rent:
        hit = True
        ym = t_of(m.group(1), m.group(2))
        if m.group(3) != nm + " " + tn:
            return bad("지역·유형 이름: 문장 '%s', 화면 '%s %s'" % (m.group(3), nm, tn))
        if ym != F["done"] or at("n", ym) != num(m.group(4)):
            return bad("%s 거래 건수: 문장 %s, 자료 %s(기준 달 %s)" % (ym, m.group(4), at("n", ym), F["done"]))
        p = re.search(r"전월\(([\d,]+)건\)(?:보다 ([\d,]+)건 (증가|감소))?", line)
        if p:
            a, b = at("n", ym), at("n", ym_add(ym, -1))
            if b != num(p.group(1)) or (p.group(2) and (abs(a - b) != num(p.group(2)) or (a > b) != (p.group(3) == "증가"))):
                return bad("전월 대비 건수: 문장 %s, 자료 %s→%s" % (p.group(0), b, a))
        p = re.search(r"1년 전\(([\d,]+)건\)(?: 대비 ([\d.]+)% (증가|감소))?", line)
        if p:
            b = at("n", ym_add(ym, -12))
            if b != num(p.group(1)) or (p.group(2) and not pct_ok(p.group(2), p.group(3), at("n", ym), b, "증가")):
                return bad("1년 전 대비 건수: 문장 %s, 자료 %s" % (p.group(0), b))
    m = re.match(r"같은 달 ㎡당 중위 가격은 ([\d,.]+)만 원(?:으로 1년 전\(([\d,.]+)만 원\) 대비 ([\d.]+)% (상승|하락))?", line)
    if m:
        hit = True
        ym = F["done"]
        u, uy = at("u", ym), at("u", ym_add(ym, -12))
        if u is None or q(u, ud) != num(m.group(1)) or (m.group(2) and (uy is None or q(uy, ud) != num(m.group(2)) or not pct_ok(m.group(3), m.group(4), u, uy, "상승"))):
            return bad("%s ㎡당 중위 가격: 문장 %s, 자료 %s / 1년 전 %s" % (ym, m.group(0), u, uy))
    m = re.match(r"고른 기간\((\d{4})년 (\d{1,2})월~(\d{4})년 (\d{1,2})월\) 월 거래가 가장 많았던 달은 (\d{4})년 (\d{1,2})월(?: 등 (\d+)개월\(각 |\()([\d,]+)건\), "
                 r"(?:가장 적었던 달은 (\d{4})년 (\d{1,2})월(?: 등 (\d+)개월\(각 |\()([\d,]+)건\)|거래가 없었던 달은 (\d+)개월)", line)
    if m:
        hit = True
        a, b = t_of(m.group(1), m.group(2)), t_of(m.group(3), m.group(4))
        w = [(ym_add(a, k), at("n", ym_add(a, k))) for k in range(mi(b) - mi(a) + 1)]
        vals = [x[1] for x in w]
        mx = max(w, key=lambda x: x[1])  # 같은 값이면 앞 달(화면과 같음), 같은 건수인 달 수도 맞춰 봄
        mn = min(w, key=lambda x: x[1])
        if (mx[0], vals.count(mx[1]), mx[1]) != (t_of(m.group(5), m.group(6)), int(m.group(7) or 1), num(m.group(8))):
            return bad("기간 최다 달: 자료 %s(같은 건수 %d개월)" % (mx, vals.count(mx[1])))
        if m.group(13):
            if mn[1] != 0 or vals.count(0) != int(m.group(13)):
                return bad("거래 없던 달 수: 문장 %s개월, 자료 %d개월" % (m.group(13), vals.count(0)))
        elif mn[1] == 0 or (mn[0], vals.count(mn[1]), mn[1]) != (t_of(m.group(9), m.group(10)), int(m.group(11) or 1), num(m.group(12))):
            return bad("기간 최소 달: 자료 %s(같은 건수 %d개월)" % (mn, vals.count(mn[1])))
    m = re.match(r"고른 기간\((\d{4})년 (\d{1,2})월~(\d{4})년 (\d{1,2})월\) 월세 비중이 가장 높았던 달은 (\d{4})년 (\d{1,2})월(?: 등 (\d+)개월\(각 |\()([\d.]+)%\)", line)
    if m and rent:
        hit = True
        a, b = t_of(m.group(1), m.group(2)), t_of(m.group(3), m.group(4))
        w = []
        for k in range(mi(b) - mi(a) + 1):
            t2 = ym_add(a, k)
            nj, nw = at("nj", t2) or 0, at("nw", t2) or 0
            if nj + nw:
                w.append((t2, q(nw / (nj + nw) * 100, 1)))
        top = max(w, key=lambda x: x[1]) if w else None
        if not top or (top[0], sum(1 for x in w if x[1] == top[1]), top[1]) != (t_of(m.group(5), m.group(6)), int(m.group(7) or 1), num(m.group(8))):
            return bad("월세 비중 최고 달: 자료 %s" % (top,))
    m = re.match(r"연간 (?:㎡당 중위 가격|전세 ㎡당 중위 보증금)은 (\d{4})년 ([\d,.]+)만 원에서 (\d{4})년 ([\d,.]+)만 원으로 (?:([\d.]+)% (상승|하락)|같은 수준)"
                 r"(?:\(이 기간 최고 (\d{4})년 ([\d,.]+)만 원\))?", line)
    if m:
        hit = True
        Y = {y[0]: y for y in F.get("year") or []}
        y0, y1 = Y.get(int(m.group(1))), Y.get(int(m.group(3)))
        if not y0 or not y1 or q(y0[3], ud) != num(m.group(2)) or q(y1[3], ud) != num(m.group(4)) or (m.group(5) and not pct_ok(m.group(5), m.group(6), y1[3], y0[3], "상승")):
            return bad("연간 ㎡당 값: 문장 %s, 자료 %s / %s" % (m.group(0)[:80], y0, y1))
        if m.group(7):
            yb = Y.get(int(m.group(7)))
            top = max((Y[k][3] for k in range(int(m.group(1)), int(m.group(3)) + 1) if k in Y and Y[k][3] is not None and Y[k][1] >= 5), default=None)  # 화면: 5건 이상인 해만
            if not yb or q(yb[3], ud) != num(m.group(8)) or yb[3] != top:
                return bad("기간 최고 해: 문장 %s년 %s, 자료 %s(최고 %s)" % (m.group(7), m.group(8), yb, top))
    m = re.match(r"최근 12개월\(.+?\) 거래 ([\d,]+)건은 전국 (\d+)개 시군구 가운데 (\d+)위(?:, ㎡당 중위 가격 ([\d,.]+)만 원은 (\d+)위)?", line)
    if m and code in rows:
        hit = True
        me = rows[code]["l"]
        ns = [r["l"][0] for r in rows.values() if r["l"][0] is not None]
        if me[0] != num(m.group(1)) or len(ns) != int(m.group(2)) or rank_of(ns, me[0], 0) != int(m.group(3)):
            return bad("최근 12개월 건수 순위: 문장 %s, 자료 %s건 %s위" % (m.group(0)[-40:], me[0], rank_of(ns, me[0], 0)))
        if m.group(4):
            us = [r["l"][2] for r in rows.values() if r["l"][2]]
            if me[2] is None or q(me[2], ud) != num(m.group(4)) or rank_of(us, me[2], ud) != int(m.group(5)):
                return bad("최근 12개월 ㎡당 순위: 문장 %s %s위, 자료 %s" % (m.group(4), m.group(5), me[2]))
    # 전월세
    m = re.match(r"(\d{4})년 (\d{1,2})월 (.+?) 거래는 전세 ([\d,]+)건, 월세 ([\d,]+)건(?:, 월세 비중 ([\d.]+)%(?:\(1년 전 ([\d.]+)%보다 (?:([\d.]+)%p (?:높음|낮음)|변화 없음)\))?)?", line)
    if m and rent:
        hit = True
        ym = t_of(m.group(1), m.group(2))

        def ws(x):
            a = (at("nj", x) or 0) + (at("nw", x) or 0)
            return at("nw", x) / a * 100 if a else None
        if m.group(3) != nm + " " + tn or ym != F["done"] or at("nj", ym) != num(m.group(4)) or at("nw", ym) != num(m.group(5)):
            return bad("전월세 건수: 문장 %s, 자료 전세 %s 월세 %s" % (m.group(0)[:70], at("nj", ym), at("nw", ym)))
        if m.group(6) and q(ws(ym), 1) != num(m.group(6)):
            return bad("월세 비중: 문장 %s, 자료 %s" % (m.group(6), ws(ym)))
        if m.group(7):
            w1 = ws(ym_add(ym, -12))
            if w1 is None or q(w1, 1) != num(m.group(7)) or (m.group(8) and q(abs(q(ws(ym), 1) - q(w1, 1)), 1) != num(m.group(8))):
                return bad("1년 전 월세 비중: 문장 %s, 자료 %s" % (m.group(7), w1))
    m = re.match(r"(\d{4})년 (\d{1,2})월 (.+?) 전세 ㎡당 중위 보증금은 ([\d,.]+)만 원(?:으로 1년 전\(([\d,.]+)만 원\) 대비 ([\d.]+)% (상승|하락))?", line)
    if m and rent:
        hit = True
        ym = t_of(m.group(1), m.group(2))
        u, uy = at("uj", ym), at("uj", ym_add(ym, -12))
        if m.group(3) != nm + " " + tn.replace(" 전월세", "") or u is None or q(u, ud) != num(m.group(4)) or (
                m.group(5) and (uy is None or q(uy, ud) != num(m.group(5)) or not pct_ok(m.group(6), m.group(7), u, uy, "상승"))):
            return bad("전세 ㎡당 보증금: 문장 %s, 자료 %s / %s" % (m.group(0)[:80], u, uy))
    m = re.match(r"같은 달 월세 중위 월세는 ([\d,]+)만 원(?:\(중위 보증금 (.+?)\))?(?:, 1년 전 ([\d,]+)만 원)?", line)
    if m and rent:
        hit = True
        ym = F["done"]
        rw, dw, ry = at("rw", ym), at("dw", ym), at("rw", ym_add(ym, -12))
        if rw is None or q(rw, 0) != num(m.group(1)) or (m.group(2) and man_txt(dw) != m.group(2)) or (m.group(3) and (ry is None or q(ry, 0) != num(m.group(3)))):
            return bad("월세 중위 월세: 문장 %s, 자료 %s / %s / %s" % (m.group(0), rw, dw, ry))
    m = re.match(r"최근 12개월\(.+?\) 전월세 ([\d,]+)건 가운데 월세는 ([\d,]+)건\(([\d.]+)%\)", line)
    if m and code in rows:
        hit = True
        me = rows[code]["l"]
        tot = (me[0] or 0) + (me[3] or 0)
        if tot != num(m.group(1)) or me[3] != num(m.group(2)) or q(me[3] / tot * 100, 1) != num(m.group(3)):
            return bad("최근 12개월 전월세: 문장 %s, 자료 %s/%s" % (m.group(0)[-30:], tot, me[3]))
    m = re.match(r"최근 12개월 전세 ㎡당 중위 보증금 ([\d,.]+)만 원은 전국 (\d+)개 시군구 가운데 (\d+)위", line)
    if m and code in rows:
        hit = True
        me = rows[code]["l"]
        us = [r["l"][2] for r in rows.values() if r["l"][2]]
        if me[2] is None or q(me[2], ud) != num(m.group(1)) or len(us) != int(m.group(2)) or rank_of(us, me[2], ud) != int(m.group(3)):
            return bad("전세 ㎡당 순위: 문장 %s, 자료 %s %s곳" % (m.group(0), me[2], len(us)))
    # 시도 안 시군구 비교(기본 범위·기본 지표: 최근 12개월 ㎡당 중위 가격·전세 ㎡당 중위 보증금 = l[2])
    short, sd = rt_short(code)
    sdf = rt_sido_full(sd)
    m = re.match(r"(.+?)[은는] (\d+)곳 가운데 (\d+)위\(([\d,.]+)만 원\)(?:로 (.+?) 전체\(([\d,.]+)만 원\))?", line)
    if m and m.group(1) == short and code in rows and (not m.group(5) or m.group(5) == sdf):
        hit = True
        me = rows[code]["l"][2]
        mine = {c for c, n2, s2 in ((x["code"], x["name"], x["sido"]) for x in RTS["sgg"]) if s2 == sd}
        us = [r["l"][2] for c, r in rows.items() if r["l"][2] and c in mine]
        ref = ((cmp.get("ref") or {}).get(sd) or {}).get("l", [None] * 3)[2]
        m = re.match(r"(.+?)[은는] (\d+)곳 가운데 (\d+)위\(([\d,.]+)만 원\)(?:로 .+? 전체\(([\d,.]+)만 원\))?", line)
        if me is None or q(me, ud) != num(m.group(4)) or len(us) != int(m.group(2)) or rank_of(us, me, ud) != int(m.group(3)) or (m.group(5) and (ref is None or q(ref, ud) != num(m.group(5)))):
            return bad("시도 안 시군구 비교 순위: 문장 %s, 자료 %s %s곳 전체 %s" % (m.group(0), me, len(us), ref))
        g = re.search(r"보다 ([\d,.]+)만 원 (높음|낮음)", line)
        if g and m.group(5):
            gap = q(q(me, ud) - q(ref, ud), ud)
            if abs(gap) != num(g.group(1)) or (gap > 0) != (g.group(2) == "높음"):
                return bad("전체와의 차이: 문장 %s, 자료 %s" % (g.group(0), gap))
    m = re.match(r"(.+?) 전체 ([\d,.]+)만 원, 전국 ([\d,.]+)만 원$", line)
    if m and m.group(1) == sdf:
        hit = True
        R = cmp.get("ref") or {}
        a, b = (R.get(sd) or {}).get("l", [None] * 3)[2], (R.get("전국") or {}).get("l", [None] * 3)[2]
        if a is None or b is None or q(a, ud) != num(m.group(2)) or q(b, ud) != num(m.group(3)):
            return bad("시도·전국 값: 문장 %s, 자료 %s/%s" % (m.group(0), a, b))
    m = re.match(r"최근 12개월 (?:㎡당 중위 가격|전세 ㎡당 중위 보증금) 상위는 (.+), 가장 낮은 곳은 (.+?)\(([\d,.]+)만 원\)$", line)
    if m:
        hit = True
        byname = {rt_name(c): r["l"][2] for c, r in rows.items()}
        byname.update({rt_short(c)[0]: r["l"][2] for c, r in rows.items() if rt_short(c)[1] == sd})  # 시도 안 비교는 시도 이름을 뗀 이름
        for name, val in re.findall(r"([^,()]+?)\(([\d,.]+)만 원\)", m.group(1)) + [(m.group(2), m.group(3))]:
            v = byname.get(name.strip())
            if v is None or q(v, ud) != num(val):
                return bad("시군구 값: %s 문장 %s, 자료 %s" % (name.strip(), val, v))
    # 전용면적 구간(최근 12개월 비교 보기): '60㎡ 이하(1,204건, …)', '60~85㎡(417만 원)'
    if F.get("band") and not re.match(r"\d{4}년", line):
        for lab, key in RT_BAND.items():
            for mm in re.finditer(re.escape(lab) + r"\(([\d,.]+)(만 원|건)", line):
                hit = True
                b = F["band"][key]["l"]
                k = 2 if mm.group(2) == "만 원" else 0
                if b[k] is None or (q(b[k], ud) if k else b[k]) != num(mm.group(1)):
                    return bad("전용면적 %s: 문장 %s%s, 자료 %s" % (lab, mm.group(1), mm.group(2), b[k]))
                s2 = re.match(r", 전체 ([\d,]+)건의 ([\d.]+)%", line[mm.end():])
                if s2:
                    tot = sum(F["band"][x]["l"][0] or 0 for x in F["band"])
                    if tot != num(s2.group(1)) or q(b[0] / tot * 100, 1) != num(s2.group(2)):
                        return bad("전용면적 비중: 문장 %s, 자료 전체 %s" % (s2.group(0), tot))
    return True if hit else None


# ───────── 1-3) 공매(온비드): data/rtms/auction.json(파일데이터 공표값)으로 다시 계산 ─────────
try:
    AUC = json.loads((ROOT / "data" / "rtms" / "auction.json").read_text(encoding="utf-8"))
except (OSError, ValueError):
    AUC = None
AUC_SD = {"서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천", "광주광역시": "광주", "대전광역시": "대전", "울산광역시": "울산",
          "세종특별자치시": "세종", "경기도": "경기", "강원특별자치도": "강원", "충청북도": "충북", "충청남도": "충남", "전북특별자치도": "전북", "전라남도": "전남",
          "전남광주통합특별시": "전남광주", "경상북도": "경북", "경상남도": "경남", "제주특별자치도": "제주"}


def auc_last():
    return (AUC or {}).get("m", {}).get("months", [""])[-1] if AUC and AUC.get("m") else ""


def check_auction(line, errs, ctx):
    """공매 화면 해설: 시도·달 공표값, 연간 합계, 용도별 연간값. 맞으면 True, 규칙 없으면 None, 틀리면 False."""
    if not AUC or not AUC.get("m"):
        return None
    M = AUC["m"]
    mi_ = {t: i for i, t in enumerate(M["months"])}

    def row(sd, ym):
        v = M["v"].get(sd)
        return v[mi_[ym]] if v and ym in mi_ else None

    def bad(why):
        errs.append(why)
        return False
    sd = ctx.get("sd")
    # 월별 카드: 'YYYY년 M월 입찰 N건 가운데 낙찰 M건' — 같은 카드의 다른 문장에서 시도를 알 수 없으므로 화면이 고른 시도(ctx)로
    m = re.match(r"(\d{4})년 (\d{1,2})월 입찰 ([\d,]+)건 가운데 낙찰 ([\d,]+)건$", line)
    if m and sd:
        x = row(sd, t_of(m.group(1), m.group(2)))
        if not x or x[0] != num(m.group(3)) or x[1] != num(m.group(4)):
            return bad("입찰·낙찰 건수: 문장 %s, 자료 %s" % (m.group(0), x[:2] if x else None))
        return True
    m = re.match(r"(\d{4})년 (\d{1,2})월~(\d{4})년 (\d{1,2})월 감정가 대비 낙찰가율이 가장 높았던 달은 (\d{4})년 (\d{1,2})월\(([\d.]+)%\), 가장 낮았던 달은 (\d{4})년 (\d{1,2})월\(([\d.]+)%\)", line)
    if m and sd:
        xs = [(t, row(sd, t)) for t in M["months"]]
        xs = [(t, x[6]) for t, x in xs if x and x[1] and x[6] is not None and not (x[6] == 0 and x[1] > 0)]
        hi = sorted(xs, key=lambda z: (-z[1], z[0]))[0]
        lo = sorted(xs, key=lambda z: (z[1], z[0]))[0]
        if (hi[0], q(hi[1], 1)) != (t_of(m.group(5), m.group(6)), num(m.group(7))) or (lo[0], q(lo[1], 1)) != (t_of(m.group(8), m.group(9)), num(m.group(10))):
            return bad("낙찰가율 최고·최저 달: 자료 %s / %s" % (hi, lo))
        return True
    m = re.match(r"(\d{4})년 낙찰은 ([\d,]+)건으로 (\d{4})년\(([\d,]+)건\)보다 (?:([\d.]+)% (많음|적음)|변화 없음)", line)
    if m and sd:
        def ysum(y):
            return sum((row(sd, t) or [0, 0])[1] or 0 for t in M["months"] if t[:4] == y)
        a, b = ysum(m.group(1)), ysum(m.group(3))
        if a != num(m.group(2)) or b != num(m.group(4)) or (m.group(5) and (q(abs(a / b - 1) * 100, 1) != num(m.group(5)) or (a > b) != (m.group(6) == "많음"))):
            return bad("연간 낙찰 건수: 문장 %s, 자료 %s/%s" % (m.group(0), a, b))
        return True
    U = AUC.get("y_usage")
    m = re.match(r"(\d{4})년 전체 감정가 대비 낙찰가율은 ([\d.]+)%, 경쟁률은 ([\d.]+)배$", line)
    if m and U:
        hd = U["head"][2:]
        ia, ib = hd.index("낙찰가율(감정가 대비 낙찰가)"), hd.index("경쟁률(낙찰자수 대비 입찰 참가자수)")
        v = U["v"]["전체"][U["years"].index(m.group(1))] if m.group(1) in U["years"] else None
        if not v or q(v[ia], 2) != num(m.group(2)) or q(v[ib], 2) != num(m.group(3)):
            return bad("용도별 전체 값: 문장 %s, 자료 %s" % (m.group(0), v))
        return True
    m = re.match(r"전체 낙찰가율은 (\d{4})년 ([\d.]+)%에서 (\d{4})년 ([\d.]+)%로 (?:([\d.]+)%p (높아짐|낮아짐)|같은 수준)", line)
    if m and U:
        hd = U["head"][2:]
        ia = hd.index("낙찰가율(감정가 대비 낙찰가)")
        a, b = U["v"]["전체"][U["years"].index(m.group(1))][ia], U["v"]["전체"][U["years"].index(m.group(3))][ia]
        if q(a, 2) != num(m.group(2)) or q(b, 2) != num(m.group(4)) or (m.group(5) and (q(abs(q(b, 2) - q(a, 2)), 2) != num(m.group(5)) or (b > a) != (m.group(6) == "높아짐"))):
            return bad("용도별 전체 낙찰가율 변화: 문장 %s, 자료 %s→%s" % (m.group(0), a, b))
        return True
    return None


# ───────── 1-2) 지역 물가: 국가통계포털 시도별 소비자물가지수·경상북도 밥상물가로 다시 계산 ─────────
def _unpack(a):
    if not a:
        return {}
    y, m = int(a[0][:4]), int(a[0][4:])
    out = {}
    for i, v in enumerate(a[1:]):
        if v is not None:
            mm = m + i
            out["%d%02d" % (y + (mm - 1) // 12, (mm - 1) % 12 + 1)] = v
    return out


try:
    PRJ = json.loads((ROOT / "data/ecos/prices_region.json").read_text(encoding="utf-8"))
except (OSError, ValueError):
    PRJ = None
PRS = {}  # 시도 코드 → {분류 키 → {YYYYMM: 지수}}
if PRJ:
    for _c, _n, _sh in PRJ["regions"]:
        try:
            PRS[_c] = {k: _unpack(a) for k, a in json.loads((ROOT / "data/ecos/prices" / (_c + ".json")).read_text(encoding="utf-8"))["s"].items()}
        except (OSError, ValueError):
            PRS[_c] = {}
    P_REG = {sh: c for c, _n, sh in PRJ["regions"]}
    P_SH = {c: sh for c, _n, sh in PRJ["regions"]}
    P_REG["전남광주(통합)"] = P_REG.get("전남광주")
    P_KEYS = {}  # 화면 이름 → 분류 키(같은 이름이 여러 표에 있으면 모두)
    for it in PRJ["items"]:
        P_KEYS.setdefault("소비자물가" if it["c"] == "0" else it["n"], []).append(it["c"])
    P17 = [c for c, _n, _sh in PRJ["regions"] if c not in ("T10", "T19")]
    P_LT = PRJ["snap"]["t"][0]


def p_yoy(c, key):
    s = PRS.get(c, {}).get(key, {})
    return {t: (v / s[mo(t, -12)] - 1) * 100 for t, v in s.items() if s.get(mo(t, -12))}


def p_mom(c, key, t):
    s = PRS.get(c, {}).get(key, {})
    return (s[t] / s[mo(t, -1)] - 1) * 100 if s.get(t) is not None and s.get(mo(t, -1)) else None


def r1(x):
    return q(x, 1)


def p_groups(text):
    """'충북·경남(3.2%)' 묶음들 → [([이름…], 값)]"""
    return [([x for x in a.split("·")], num(b)) for a, b in re.findall(r"([가-힣·]+)\(([−+\-]?[\d.]+)%\)", text)]


def p_rank_ok(keys, t, groups, mode, errs, what, mom=False):
    """17개 시도 가운데 가장 높은(mode=1)·두 번째(2)·가장 낮은(-1) 값의 묶음이 맞는지(보이는 값이 같은 곳은 모두 들어 있어야 함)."""
    for key in keys:
        vals = {}
        for c in P17:
            v = p_mom(c, key, t) if mom else p_yoy(c, key).get(t)
            if v is not None:
                vals[P_SH[c]] = r1(v)
        if not vals:
            continue
        top = max(vals.values())
        tgt = {1: top, -1: min(vals.values()), 2: max([x for x in vals.values() if x < top] or [None])}.get(mode)
        if all(v == tgt and sorted(names) == sorted(n for n, x in vals.items() if x == v) for names, v in groups) and groups:
            return True
    errs.append("%s %s 순위 묶음이 자료와 다름: %s" % (what, t, groups))
    return False


def check_prices(line, errs, ctx):
    """지역 물가 화면 문장. 맞으면 True, 규칙이 없으면 None, 틀리면 False. ctx: 같은 카드 앞 문장에서 읽은 분류·시점."""
    if not PRJ:
        return None
    hit = False
    # 'YYYY년 M월 경북 외식 상승률은 3.8%로 전월보다 0.4%p 높아짐, 1년 전보다 0.8%p 높아짐' / '… 전국 소비자물가 상승률은 2.8%(1년 전 같은 달 대비)'
    m = re.match(r"(\d{4})년 (\d{1,2})월 (\S+) (.+?) 상승률은 ([−\-\d.]+)%", line)
    if m and m.group(3) in P_REG and m.group(4) in P_KEYS:
        hit = True
        t, c, keys = t_of(m.group(1), m.group(2)), P_REG[m.group(3)], P_KEYS[m.group(4)]
        good = None
        for key in keys:
            Y = p_yoy(c, key)
            if t not in Y or r1(Y[t]) != num(m.group(5)):
                continue
            ok = True
            for word, k in (("전월보다", -1), ("1년 전보다", -12)):
                m2 = re.search(word + r" ([\d.]+)%p (높아짐|낮아짐)", line)
                if m2:
                    p = Y.get(mo(t, k))
                    g = q(r1(Y[t]) - r1(p), 1) if p is not None else None
                    if g is None or abs(g) != num(m2.group(1)) or (g > 0) != (m2.group(2) == "높아짐"):
                        ok = False
                if re.search(word + r" 같음", line):
                    p = Y.get(mo(t, k))
                    if p is None or r1(Y[t]) != r1(p):
                        ok = False
            if ok:
                good = key
                break
        if good is None:
            errs.append("%s %s %s 상승률 %s: 문장과 자료가 다름" % (m.group(3), m.group(4), t, m.group(5))); return False
        ctx.update(keys=[good], t=t, reg=c, item=m.group(4))
    # 'YYYY년 M월 경북 외식은 3.8%로 전국(2.9%)보다 0.9%p 높음' (총지수 카드는 '경북은')
    m = re.match(r"(\d{4})년 (\d{1,2})월 (\S+?)(?: (.+?))?[은는] ([−\-\d.]+)%로 전국\(([−\-\d.]+)%\)(?:보다 ([\d.]+)%p (높음|낮음)|[과와] 같음)", line)
    if m and m.group(3) in P_REG:
        hit = True
        t, c = t_of(m.group(1), m.group(2)), P_REG[m.group(3)]
        keys = P_KEYS.get(m.group(4), []) if m.group(4) else ctx.get("keys", ["0"])
        ok = False
        for key in keys:
            a, n = p_yoy(c, key).get(t), p_yoy("T10", key).get(t)
            if a is None or n is None or r1(a) != num(m.group(5)) or r1(n) != num(m.group(6)):
                continue
            g = q(r1(a) - r1(n), 1)
            if m.group(7) is None and g == 0 or m.group(7) and abs(g) == num(m.group(7)) and (g > 0) == (m.group(8) == "높음"):
                ok = True
                break
        if not ok:
            errs.append("%s 전국 대비 %s: 문장과 자료가 다름" % (m.group(3), t)); return False
    # 'YYYY년 M월 경북 소비자물가지수는 121.72(2020=100)로 전월 대비 +0.3%'
    m = re.match(r"(\d{4})년 (\d{1,2})월 (\S+) 소비자물가지수는 ([\d.,]+)\(2020=100\)로 전월 대비 ([−+\-]?[\d.]+)%", line)
    if m and m.group(3) in P_REG:
        hit = True
        t, c = t_of(m.group(1), m.group(2)), P_REG[m.group(3)]
        v, mm = PRS[c].get("0", {}).get(t), p_mom(c, "0", t)
        if v is None or q(v, 2) != num(m.group(4)) or mm is None or r1(mm) != num(m.group(5)):
            errs.append("%s 소비자물가지수 %s: 문장 %s/%s, 자료 %s/%s" % (m.group(3), t, m.group(4), m.group(5), v, mm)); return False
    # 지도·순위: 'YYYY년 M월 전국 … 상승률은'에서 읽은 분류(ctx)로 17개 시도를 다시 줄 세운다
    m = re.match(r"(?:(\d{4})년 (\d{1,2})월 (.+?) 상승률이 )?가장 높은 곳은 (.+?), (?:다음은 (.+?), )?가장 낮은 곳은 ([^,]+?\))", line)
    if m:
        hit = True
        if m.group(1):
            t, keys = t_of(m.group(1), m.group(2)), P_KEYS.get(m.group(3), [])
            ctx.update(keys=keys, t=t)
        t, keys = ctx.get("t", P_LT), ctx.get("keys", ["0"])
        hi, lo = p_groups(m.group(4)), p_groups(m.group(6))
        if not p_rank_ok(keys, t, hi, 1, errs, "가장 높은 곳") or not p_rank_ok(keys, t, lo, -1, errs, "가장 낮은 곳"):
            return False
        if m.group(5) and not p_rank_ok(keys, t, p_groups(m.group(5)), 2, errs, "다음"):
            return False
        mg = re.search(r"로 ([\d.]+)%p 차이", line)
        if mg and q(hi[0][1] - lo[0][1], 1) != num(mg.group(1)):
            errs.append("최고·최저 차이 %s" % mg.group(1)); return False
    m = re.match(r"전월 대비 상승률은 (.+?)[이가] 가장 높고 (.+?)[이가] 가장 낮음", line)
    if m:
        hit = True
        t, keys = ctx.get("t", P_LT), ctx.get("keys", ["0"])
        if not p_rank_ok(keys, t, p_groups(m.group(1)), 1, errs, "전월 대비 가장 높은 곳", mom=True) or not p_rank_ok(keys, t, p_groups(m.group(2)), -1, errs, "전월 대비 가장 낮은 곳", mom=True):
            return False
    # '경북은 3.1%로 17개 시도 가운데 공동 3위(강원과 같음), 전국보다 0.3%p 높음' / '…, 경북은 17개 시도 가운데 공동 3위'
    m = re.search(r"(?:^|, )(\S+?)[은는] (?:([−\-\d.]+)%로 )?17개 시도 가운데 (공동 )?(\d+)위(?:\((.+?)[과와] 같음\))?(?:, 전국보다 (?:([\d.]+)%p (높음|낮음)|높지도 낮지도 않음))?", line)
    if m and m.group(1) in P_REG:
        hit = True
        t, keys, c = ctx.get("t", P_LT), ctx.get("keys", ["0"]), P_REG[m.group(1)]
        ok = False
        for key in keys:
            vals = {cc: r1(p_yoy(cc, key)[t]) for cc in P17 if t in p_yoy(cc, key)}
            if c not in vals:
                continue
            v = vals[c]
            pos = sum(1 for x in vals.values() if x > v) + 1
            same = sorted(sh for sh, cc in P_REG.items() if cc in vals and cc != c and vals[cc] == v and sh != "전남광주(통합)")
            if pos != int(m.group(4)) or bool(m.group(3)) != bool(same) or (m.group(2) and num(m.group(2)) != v):
                continue
            if m.group(5) and sorted(m.group(5).split("·")) != same:
                continue
            n = p_yoy("T10", key).get(t)
            if m.group(6) and (n is None or abs(q(v - r1(n), 1)) != num(m.group(6)) or (v > r1(n)) != (m.group(7) == "높음")):
                continue
            ok = True
            break
        if not ok:
            errs.append("%s 순위 %s: 문장과 자료가 다름" % (m.group(1), t)); return False
    # '17개 시도 가운데 전국보다 높은 곳 10곳, 낮은 곳 6곳, 같은 곳 1곳' / '전국(2.8%)보다 높은 곳은 17개 시도 가운데 10곳'
    m = re.match(r"17개 시도 가운데 전국보다 높은 곳 (\d+)곳, 낮은 곳 (\d+)곳(?:, 같은 곳 (\d+)곳)?", line) or re.match(r"전국\(([−\-\d.]+)%\)보다 높은 곳은 17개 시도 가운데 (\d+)곳", line)
    if m:
        hit = True
        t, keys = ctx.get("t", P_LT), ctx.get("keys", ["0"])
        ok = False
        for key in keys:
            n = p_yoy("T10", key).get(t)
            vals = [r1(p_yoy(cc, key)[t]) for cc in P17 if t in p_yoy(cc, key)]
            if n is None:
                continue
            n = r1(n)
            up, dn = sum(1 for x in vals if x > n), sum(1 for x in vals if x < n)
            if line.startswith("17개"):
                ok = up == int(m.group(1)) and dn == int(m.group(2)) and (len(vals) - up - dn) == int(m.group(3) or 0)
            else:
                ok = num(m.group(1)) == n and up == int(m.group(2))
            if ok:
                break
        if not ok:
            errs.append("전국보다 높은 곳 수 %s: 문장과 자료가 다름" % t); return False
    # 'YYYY년 M월 경북에서 가장 많이 오른 품목은 저장장치(27.8%), … 가장 많이 내린 품목은 …': 지출목적별 가장 아래 단계 품목 가운데 위·아래 세 개
    m = re.match(r"(\d{4})년 (\d{1,2})월 (\S+)에서 가장 많이 오른 품목은 (.+), 가장 많이 내린 품목은 (.+)$", line)
    if m and m.group(3) in P_REG:
        hit = True
        t, c = t_of(m.group(1), m.group(2)), P_REG[m.group(3)]
        par = {it.get("p") for it in PRJ["items"]}
        leaf = {}
        for it in PRJ["items"]:
            if it["k"] == "I" and it["c"] not in par and it["e"] == P_LT and t in p_yoy(c, it["c"]):
                leaf.setdefault(it["n"], []).append(r1(p_yoy(c, it["c"])[t]))
        vals = sorted(v for vs in leaf.values() for v in vs)
        for part, top in ((m.group(4), vals[-3:]), (m.group(5), vals[:3])):
            got = re.findall(r"(?:^|, )([^,()]+?)\(([−+\-]?[\d.,]+)%\)", part)
            if len(got) != 3 or sorted(num(v) for _n, v in got) != sorted(top) or any(num(v) not in leaf.get(n.strip(), []) for n, v in got):
                errs.append("%s 많이 오른·내린 품목 %s: 문장 %s, 자료 위·아래 %s" % (m.group(3), t, got, top)); return False
    # 경상북도 밥상물가(오픈API): 'YYYY년 M월 쌀 가격이 비싼 곳은 구미시(79,800원), … 순, 가장 싼 곳은 안동시(57,350원)'
    G = PRJ.get("gb")
    m = re.match(r"(\d{4})년 (\d{1,2})월 (.+?) 가격이 비싼 곳은 (.+) 순, 가장 싼 곳은 (.+)$", line)
    if m and G:
        hit = True
        M, it = t_of(m.group(1), m.group(2)), m.group(3)
        V = (G["v"].get(M) or {}).get(it)
        if not V:
            errs.append("밥상물가 %s %s 값이 자료에 없음" % (M, it)); return False
        vals = {r: v for r, v in zip(G["regions"], V) if v is not None and r != "경상북도"}
        ctx.update(gb=(M, it, vals, V[G["regions"].index("경상북도")]))
        srt = sorted(vals.values(), reverse=True)
        for nm, val in re.findall(r"([가-힣·]+)\(([\d,]+)원\)", m.group(4)):
            if vals.get(nm) != num(val) or num(val) < srt[min(2, len(srt) - 1)]:
                errs.append("밥상물가 %s %s(%s)" % (it, nm, val)); return False
        lo = re.findall(r"([가-힣·]+)\(([\d,]+)원\)", m.group(5))[0]
        if sorted(lo[0].split("·")) != sorted(r for r, v in vals.items() if v == min(vals.values())) or num(lo[1]) != min(vals.values()):
            errs.append("밥상물가 %s 가장 싼 곳 %s" % (it, lo)); return False
    if "gb" in ctx:
        M, it, vals, avg = ctx["gb"]
        m = re.match(r"경북 평균\(([\d,]+)원\)보다 비싼 곳은 (\d+)개 시군 가운데 (\d+)곳", line)
        if m:
            hit = True
            if num(m.group(1)) != q(avg, 0) or int(m.group(2)) != len(vals) or int(m.group(3)) != sum(1 for v in vals.values() if v > avg):
                errs.append("밥상물가 경북 평균보다 비싼 곳 수"); return False
        m = re.match(r"가장 비싼 (.+?)\(([\d,]+)원\)[은는] 경북 평균보다 ([\d,]+)원\(([\d.]+)%\) 비싸고, 가장 싼 (.+?)\(([\d,]+)원\)[은는] ([\d,]+)원\(([\d.]+)%\) 쌈", line)
        if m:
            hit = True
            hi, lo = max(vals.values()), min(vals.values())
            ok = (sorted(m.group(1).split("·")) == sorted(r for r, v in vals.items() if v == hi) and num(m.group(2)) == hi and num(m.group(3)) == q(hi - avg, 0) and num(m.group(4)) == q((hi / avg - 1) * 100, 1)
                  and sorted(m.group(5).split("·")) == sorted(r for r, v in vals.items() if v == lo) and num(m.group(6)) == lo and num(m.group(7)) == q(avg - lo, 0) and num(m.group(8)) == q((1 - lo / avg) * 100, 1))
            if not ok:
                errs.append("밥상물가 가장 비싼·싼 곳과 경북 평균 차이"); return False
        m = re.match(r"가장 비싼 곳과 가장 싼 곳의 차이는 ([\d,]+)원으로 가장 싼 곳 값의 ([\d.]+)배", line)
        if m:
            hit = True
            hi, lo = max(vals.values()), min(vals.values())
            if num(m.group(1)) != hi - lo or num(m.group(2)) != q(hi / lo, 2):
                errs.append("밥상물가 최고·최저 차이"); return False
    # 경상북도 물가정보 누리집 밥상물가(월별 표): 'YYYY년 M월 경북 평균 쌀 가격은 54,428원으로 전월 대비 6.3% 하락, 1년 전 대비 6.4% 하락'
    H = ctx.get("gbh")
    m = re.match(r"(\d{4})년 (\d{1,2})월 경북 평균 (.+?) 가격은 ([\d,]+)원", line)
    if m and GBH:
        hit = True
        t, it = t_of(m.group(1), m.group(2)), m.group(3)
        s = gbh_ser(it, "경상북도")
        if s.get(t) != num(m.group(4)):
            errs.append("누리집 밥상물가 %s %s: 문장 %s, 자료 %s" % (it, t, m.group(4), s.get(t))); return False
        for word, k in (("전월", -1), ("1년 전", -12)):
            m2 = re.search(word + r" 대비 ([\d.]+)% (상승|하락)", line)
            if m2:
                p = s.get(mo(t, k))
                g = (s[t] / p - 1) * 100 if p else None
                if g is None or q(abs(g), 1) != num(m2.group(1)) or (q(g, 1) != 0 and (g > 0) != (m2.group(2) == "상승")):
                    errs.append("누리집 밥상물가 %s %s 대비" % (it, word)); return False
        ctx["gbh"] = (it, t)
        H = ctx["gbh"]
    m = re.match(r"(\d{4})년 (\d{1,2})월 (\S+?)[은는] ([\d,]+)원으로 경북 평균\(([\d,]+)원\)보다 (?:\*\*)?([\d,]+)원 (높음|낮음)", line)
    if m and GBH and H:
        hit = True
        t, it = t_of(m.group(1), m.group(2)), H[0]
        a, g = gbh_ser(it, m.group(3)).get(t), gbh_ser(it, "경상북도").get(t)
        if a != num(m.group(4)) or g != num(m.group(5)) or abs(a - g) != num(m.group(6)) or (a > g) != (m.group(7) == "높음"):
            errs.append("누리집 밥상물가 %s %s %s" % (it, m.group(3), t)); return False
    # 고른 기간 최고·최저: 그달 값이 맞는지(앞 문장에서 읽은 시도·분류의 상승률, 또는 누리집 밥상물가 경북 평균)
    m = re.match(r"고른 기간\(.+?\) 최고는 (\d{4})년 (\d{1,2})월의 ([−\-\d.,]+)(%|원), 최저는 (\d{4})년 (\d{1,2})월의 ([−\-\d.,]+)", line)
    if m and (m.group(4) == "원" and GBH and H or m.group(4) == "%" and ctx.get("reg") and ctx.get("keys")):
        hit = True
        S = gbh_ser(H[0], "경상북도") if m.group(4) == "원" else {t: r1(v) for t, v in p_yoy(ctx["reg"], ctx["keys"][0]).items()}
        for y, mm, val in ((m.group(1), m.group(2), m.group(3)), (m.group(5), m.group(6), m.group(7))):
            if S.get(t_of(y, mm)) != num(val):
                errs.append("고른 기간 최고·최저 %s: 문장 %s, 자료 %s" % (t_of(y, mm), val, S.get(t_of(y, mm)))); return False
    m = re.match(r"(\d{4})년 (\d{1,2})월 경북 평균 가격은 값이 있는 첫 달인 (\d{4})년 (\d{1,2})월\(([\d,]+)원\)보다 ([\d.]+)% (높음|낮음)", line)
    if m and GBH and H:
        hit = True
        s = gbh_ser(H[0], "경상북도")
        t, t0 = t_of(m.group(1), m.group(2)), t_of(m.group(3), m.group(4))
        if min(s) != t0 or s.get(t0) != num(m.group(5)) or s.get(t) is None or q(abs((s[t] / s[t0] - 1) * 100), 1) != num(m.group(6)) or (s[t] >= s[t0]) != (m.group(7) == "높음"):
            errs.append("누리집 밥상물가 첫 달 대비"); return False
    return True if hit else None


try:
    GBH = json.loads((ROOT / "data/ecos/prices/gb_hist.json").read_text(encoding="utf-8"))
except (OSError, ValueError):
    GBH = None


def gbh_ser(it, reg):
    a = (GBH["v"].get(it) or {}).get(reg) or []
    return {t: v for t, v in zip(GBH["months"], a) if v is not None}


# ───────── 2) 같은 카드의 표·막대 목록과 대조 ─────────
IDX = json.loads((ROOT / "data/region/index.json").read_text(encoding="utf-8"))
SHORT = {}
for r in IDX.get("regions", []):
    if r.get("short"):
        SHORT.setdefault(r["short"], set()).add(r["name"])


def nums_in(text):
    return [num(x) for x in re.findall(r"[−+\-]?\d[\d,]*(?:\.\d+)?", text)]


UNIT_WORDS = re.compile(r"[\d,.\s%+−\-·]|명|개|곳|억|만|원|달러|호|위|배|조|천|백|년|월|p|㎡|t|kg")


def find_rows(rows, label):
    """같은 이름으로 시작하는 줄을 모두(카드 안에 같은 지역이 여러 지표 막대로 나올 수 있음)."""
    names = {label} | SHORT.get(label, set())
    out = []
    for r in rows:
        if not r:
            continue
        c0 = r[0].replace("★ ", "").strip()
        if any(c0 == nm or c0.startswith(nm + " (") or c0.startswith(nm + "(") for nm in names):
            out.append(r)
    return out


def check_rows(line, rows):
    """'이름(값, 값)' 묶음마다 같은 카드의 같은 이름 줄에 그 값이 있는지. (맞음 수, 틀림 목록)"""
    ok, bad = 0, []
    for label, inside in re.findall(r"([가-힣A-Za-z·\s]{2,30}?)\(([^()]*\d[^()]*)\)", line):
        label = label.strip().split(" ")[-1] if len(label.strip().split(" ")[-1]) >= 2 else label.strip()
        if UNIT_WORDS.sub("", inside).strip():  # 괄호 안이 값이 아니라 설명(예: 입지계수 1.25 이상)이면 건너뜀
            continue
        rs = find_rows(rows, label)
        if not rs:
            continue
        row = rs[0]
        have = set()
        for rr in rs:
            for c in rr[1:]:
                for x in nums_in(c):
                    have.add(x)
        want = nums_in(inside)
        if not want:
            continue
        hitn = sum(1 for w in want if any(abs(w - h) < 1e-9 for h in have) or any(abs(abs(w) - abs(h)) < 1e-9 for h in have))
        if hitn == 0:
            bad.append("%s(%s): 같은 카드 표의 '%s' 줄 값 %s와 다름" % (label, inside, row[0], " · ".join(row[1:6])))
        else:
            ok += 1
    return ok, bad


# ───────── 3) 기본 점검 ─────────
BAD_TXT = re.compile(r"NaN|undefined|null|Infinity|–%|\(\)|(은는|는은|을를|를을|과와|와과)(\s|$)")


def latest_month():
    lm = max(s["t"][-1] for s in E["nat"].values() if s["t"])
    if PRJ:  # 지역 물가: 소비자물가 최근 달, 밥상물가는 오픈API를 받은 달
        lm = max([lm, PRJ["snap"]["t"][0]] + list((PRJ.get("gb") or {}).get("months") or []))
    return lm


def main():
    res = {"pages": [], "sentences": 0, "verified": 0, "unchecked": 0, "fail": [], "warn": [], "no_reading": []}
    lm = latest_month()
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1280, "height": 900})
        pg.add_init_script("try{sessionStorage.setItem('gbs.siteNotice','1')}catch(e){}")  # 사이트 운영 안내 창이 클릭을 막지 않게
        errs_js = []
        pg.on("pageerror", lambda e: errs_js.append(str(e)))

        def visit(h, label=None, unit=None):
            pg.goto(BASE + "?check=1" + ("&u=" + unit if unit else "") + "#" + h, wait_until="networkidle")
            pg.wait_for_timeout(2500)
            return pg.evaluate(COLLECT)

        def auc_ctx():
            return pg.evaluate("() => { const s = document.querySelector('#realty-root .rt-bar-top select'); return s ? s.value : null; }")

        def rt_ctx():
            return pg.evaluate("() => { const r = document.getElementById('realty-root'); return r && r.getAttribute('data-type') ? [r.getAttribute('data-type'), r.getAttribute('data-sgg')] : null; }")

        if "explorer" in PAGES:  # 데이터 탐색기 질문 카드 주소(assets/explorer.js PRESETS)
            pg.goto(BASE + "#explorer", wait_until="networkidle")
            pg.wait_for_timeout(800)
            ex_pages = pg.evaluate("() => window.GBEX ? GBEX.presets.filter(p => p.o).map(p => p.h.slice(1)) : []")
            i0 = PAGES.index("explorer")
            PAGES[i0:i0 + 1] = ex_pages
        jobs = [(h, None) for h in PAGES]
        for h, _ in jobs:
            cards = visit(h)
            res["pages"].append(h)
            if any(c.get("uo") for c in cards):  # 단위(분기·반기·연)를 바꿔 다시 열고, 묶은 값 해설을 따로 다시 계산해 맞춰 본다
                for un in UNITS:
                    try:
                        pg.goto("about:blank")
                        uc = visit(h, unit=un)
                        res["pages"].append(h + "[" + un + "]")
                        if h.startswith("realty/auction"):
                            scan(h + "[" + un + "]", uc, res, auc_last() or lm, {"sd": auc_ctx(), "auction": 1})
                        else:
                            scan(h + "[" + un + "]", uc, res, rt_last() or lm if h.startswith("realty") else lm, rt_ctx() if h.startswith("realty") else None)
                        if VIEWS and un == "Y":  # 연 단위로 묶은 뒤의 값 변환도
                            vscan(pg, h + "[Y]", res)
                    except Exception as e:  # noqa: BLE001
                        res["warn"].append({"page": h, "card": "", "why": "단위 %s 열기 실패: %s" % (un, str(e)[:120])})
                pg.goto("about:blank")
                cards = visit(h)
            if VIEWS:
                vscan(pg, h, res)
            if h.startswith("realty/auction"):
                scan(h, cards, res, auc_last() or lm, {"sd": auc_ctx(), "auction": 1})
                continue
            scan(h, cards, res, rt_last() or lm if h.startswith("realty") else lm, rt_ctx() if h.startswith("realty") else None)
            if h == "realty/etc" and RTS:  # 기본 화면 말고 다른 유형·시군구(부동산 실거래)
                for rh, chip, sgg in RT_JOBS:
                    try:
                        pg.goto("about:blank")  # 화면 상태(고른 유형·지역)를 비우고 새로 연다
                        visit(rh)
                        if sgg:  # 시도를 먼저 고르고(시군구 목록이 바뀜) 시군구를 고른다
                            sd = next((x["sido"] for x in RTS["sgg"] if x["code"] == sgg), None)
                            if sd:
                                pg.select_option("select[aria-label='시도 고르기']", sd)
                                pg.wait_for_timeout(1500)
                            pg.select_option("select[aria-label='시군구 고르기']", sgg)
                            pg.wait_for_timeout(1500)
                        if chip:
                            pg.click(".rt-bar-top .ec-chip:has-text('%s')" % chip)
                            pg.wait_for_timeout(1500)
                        ctx = rt_ctx()
                        lab = rh + "(" + (ctx[0] if ctx else "?") + "·" + (rt_name(ctx[1]) if ctx else "?") + ")"
                        res["pages"].append(lab)
                        scan(lab, pg.evaluate(COLLECT), res, rt_last() or lm, ctx)
                    except Exception as e:  # noqa: BLE001
                        res["warn"].append({"page": rh, "card": "", "why": "유형·지역 선택 실패(%s, %s): %s" % (chip, sgg, e)})
            if h.startswith("rmarket"):  # 부동산 경기지표: 화면 조회 줄에서 다른 시도·경북 시군구를 고르고 '조회'
                for reg in RM_REGIONS:
                    try:
                        sel1, sel2 = ".rm-qbar select[aria-label='시도']", ".rm-qbar select[aria-label='시군구']"  # 화면 조회 줄(사이트 공통 GBQ.bar)
                        if reg[0] == "sgg":
                            pg.select_option(sel1, "37")
                            pg.wait_for_timeout(300)
                            if not pg.query_selector(sel2):
                                continue
                            opts = pg.eval_on_selector(sel2, "s => [...s.options].map(o => o.value).filter(Boolean)")
                            if not opts:
                                continue
                            pg.select_option(sel2, opts[min(len(opts) - 1, 3)])
                        else:
                            pg.select_option(sel1, reg)
                        pg.click(".rm-qbar .q-go")
                        pg.wait_for_timeout(1500)
                        scan(h + "(" + str(reg) + ")", pg.evaluate(COLLECT), res, lm)
                    except Exception as e:  # noqa: BLE001
                        res["warn"].append({"page": h, "card": "", "why": "지역 %s 선택 실패: %s" % (reg, str(e)[:120])})
            if h in ("econ/region", "econ/prices"):
                for reg in ECON_REGIONS:
                    try:
                        pg.select_option(".ec-reg select", reg)
                        pg.wait_for_timeout(2500)
                        scan(h + "(" + reg + ")", pg.evaluate(COLLECT), res, lm)
                    except Exception as e:  # noqa: BLE001
                        res["warn"].append({"page": h, "card": "", "why": "지역 %s 선택 실패: %s" % (reg, e)})
        b.close()
        for e in errs_js:
            res["fail"].append({"page": "-", "card": "-", "line": "", "why": "화면 스크립트 오류: " + e[:200]})
    KST = timezone(timedelta(hours=9))
    res["checked_at"] = datetime.now(KST).strftime("%Y-%m-%d %H:%M")
    res["ok"] = not res["fail"]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print("문장 %d개 · 재계산·대조로 확인 %d · 규칙 없음 %d · 틀림 %d · 주의 %d · 해설 없는 그래프 %d · 보기 설정 조합 %d" % (
        res["sentences"], res["verified"], res["unchecked"], len(res["fail"]), len(res["warn"]), len(res["no_reading"]), res.get("views", 0)))
    for f in res["fail"][:30]:
        print("틀림:", f["page"], "|", f["card"], "|", f["why"])
    for w in res["warn"][:30]:
        print("주의:", w["page"], "|", w["card"], "|", w["why"])
    for n in res["no_reading"][:30]:
        print("해설 없음:", n)
    sys.exit(1 if res["fail"] else 0)


VCOLLECT = """async (i) => {
  const cs = [...document.querySelectorAll('[data-gv]')].filter(c => c.offsetParent && c.__gv);
  if (i >= cs.length) return null;
  const c = cs[i], h = c.querySelector('h4, h3'), out = { title: h ? h.textContent.trim() : '', runs: [] };
  const combos = GBQ.vcombos(c);
  for (const st of combos) {
    const rec = await GBQ.vtest(c, st);
    const box = c.querySelector(':scope > .gv-out .gi-read');
    out.runs.push({ st, rec, lines: box ? [...box.querySelectorAll('li')].map(l => l.textContent.replace(/\u00a0/g, ' ')) : [],
      label: (c.querySelector('.qc-v') || {}).textContent || '', svg: !!c.querySelector(':scope > .gv-out svg, :scope > .gv-out table') });
  }
  await GBQ.vtest(c, null);
  return out;
}"""


def vscan(pg, page, res):
    """보기 설정 대표 조합: 화면 문장을 기록(원계열·인구·전국 값)만으로 따로 다시 만든 문장과 글자 그대로 맞춘다"""
    i = 0
    while True:
        try:
            r = pg.evaluate(VCOLLECT, i)
        except Exception as e:  # noqa: BLE001
            res["warn"].append({"page": page, "card": "#%d" % i, "why": "보기 설정 조합 실패: " + str(e)[:160]})
            break
        if r is None:
            break
        i += 1
        res.setdefault("views", 0)
        for run in r["runs"]:
            res["views"] += 1
            tag = page + " [보기 " + "·".join("%s=%s" % (k, v) for k, v in run["st"].items() if v not in ("", None, [], 0)) + "]"
            if not run["rec"]:
                res["fail"].append({"page": tag, "card": r["title"], "line": "", "why": "보기 설정으로 그리지 못함"})
                continue
            if not run["svg"]:
                res["fail"].append({"page": tag, "card": r["title"], "line": "", "why": "보기 설정 그래프·표 없음"})
            if not run["lines"]:
                res["no_reading"].append(tag + " | " + r["title"])
                continue
            okn, bad = UCK.vcheck(run["rec"], run["lines"])
            res["sentences"] += len(run["lines"])
            res["verified"] += okn
            for b in bad:
                res["fail"].append({"page": tag, "card": r["title"], "line": "", "why": b})
            for line in run["lines"]:
                if BAD_TXT.search(line):
                    res["fail"].append({"page": tag, "card": r["title"], "line": line, "why": "빈 값이나 어색한 조사"})


def scan(page, cards, res, lm, rctx=None):
    for c in cards:
        if c["lines"] is None:
            if c["chart"]:
                res["no_reading"].append(page + " | " + c["title"])
            continue
        ctx = {}  # 지역 물가: 같은 카드 앞 문장에서 읽은 분류·시점
        lines = c["lines"]
        if c.get("ex"):  # 데이터 탐색기: 카드에 남긴 조건대로 원 파일을 따로 읽어 문장을 처음부터 다시 만들고 글자 그대로 맞춘다
            want = EXL.run(c["ex"])["lines"]
            for i, line in enumerate(lines):
                res["sentences"] += 1
                if BAD_TXT.search(line):
                    res["fail"].append({"page": page, "card": c["title"], "line": line, "why": "빈 값이나 어색한 조사"})
                elif i < len(want) and want[i] == line:
                    res["verified"] += 1
                else:
                    res["fail"].append({"page": page, "card": c["title"], "line": line, "why": "다시 만든 문장과 다름: " + (want[i] if i < len(want) else "(없음)")})
            if len(want) > len(lines):
                res["fail"].append({"page": page, "card": c["title"], "line": "", "why": "다시 만든 문장이 %d개 더 있음" % (len(want) - len(lines))})
            continue
        if c.get("gq"):  # 단위로 묶은 그래프: 앞쪽 문장은 원계열을 따로 묶어 다시 만든 문장과 글자 그대로 맞아야 한다
            okn, bad = UCK.check(c["gq"], lines)
            res["sentences"] += okn + len(bad)
            res["verified"] += okn
            for b in bad:
                res["fail"].append({"page": page, "card": c["title"], "line": "", "why": b})
            lines = lines[okn + len(bad):]
        for line in lines:
            res["sentences"] += 1
            errs = []
            if BAD_TXT.search(line):
                res["fail"].append({"page": page, "card": c["title"], "line": line, "why": "빈 값이나 어색한 조사"}); continue
            for y, m in re.findall(r"(\d{4})년 (\d{1,2})월", line):
                # 산학연 화면은 확인서 유효기간 종료일처럼 앞으로의 날짜가 원자료 값이라 이 점검에서 뺀다
                if page.startswith("rmarket"):
                    continue  # 부동산 경기지표는 아래 분기 점검과 함께 따로 본다
                if t_of(y, m) > lm and not page.startswith(("analysis", "sanhak")):
                    res["fail"].append({"page": page, "card": c["title"], "line": line, "why": "자료보다 늦은 달 %s" % t_of(y, m)})
            if page.startswith("rmarket"):
                for y, m, u in re.findall(r"(\d{4})년 (\d{1,2})(월|분기)", line):
                    if RMK.tpos(y, m, u) > RMK.latest():
                        res["fail"].append({"page": page, "card": c["title"], "line": line, "why": "자료보다 늦은 시점 %s년 %s%s" % (y, m, u)})
            r1 = check_prices(line, errs, ctx) if page.startswith("econ/prices") else check_econ(line, errs) if page.startswith("econ") else \
                check_auction(line, errs, rctx) if page.startswith("realty/auction") else check_realty(line, rctx, errs) if page.startswith("realty") else \
                RMK.check(line, ctx, errs) if page.startswith("rmarket") else None
            if r1 is False:
                res["fail"].append({"page": page, "card": c["title"], "line": line, "why": "; ".join(errs)}); continue
            okn, bad = check_rows(line, c["rows"])
            if bad:
                (res["fail"] if not okn else res["warn"]).append({"page": page, "card": c["title"], "line": line, "why": "; ".join(bad)}); continue
            if r1 or okn:
                res["verified"] += 1
            else:
                res["unchecked"] += 1


if __name__ == "__main__":
    main()
