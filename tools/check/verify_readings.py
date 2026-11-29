"""'그래프 읽기' 자동 검증(자체 모니터링)

사이트를 실제로 열어 그래프마다 붙은 해설 문장을 모두 모으고, 세 가지로 확인한다.
 1) 독립 재계산: 한국은행 자료(data/ecos/econ.json)로 문장 속 값·변화폭을 화면 코드와 따로 다시 계산해 맞춰 본다.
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

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
BASE = os.environ.get("BASE", "http://127.0.0.1:8765/")
OUT = ROOT / "data" / "check" / "readings.json"
PAGES = ["econ", "econ/region", "analysis/00", "analysis/37", "analysis/37050", "analysis/22", "analysis/11",
         "analysis/theme/jr", "analysis/theme/food", "analysis/theme/fchain", "analysis/theme/gex", "analysis/theme/jr65", "analysis/theme/pcmp",
         "analysis/5g3t", "analysis/vs-sido", "analysis/pop", "analysis/pop/37050"]
PAGES += ["indicators", "analysis/ksic", "analysis/vs-sgg", "analysis/daegyeong", "analysis/smart"]
PAGES += ["realty/apt", "realty/rent", "realty/house", "realty/land", "realty/etc"]  # 부동산 실거래(국토교통부)
if os.environ.get("PAGES"):
    PAGES = os.environ["PAGES"].split()
ECON_REGIONS = ["서울", "대구", "부산"]  # 지역 경기·금융 화면에서 기본(경북) 말고 더 볼 지역

COLLECT = """() => [...document.querySelectorAll('.chart-card, .ec-hero')].filter(c => c.offsetParent).map(c => {
  const h = c.querySelector('h4, h3'), g = c.querySelector('.gi-read');
  const rows = [...c.querySelectorAll('table tr')].map(r => [...r.children].map(x => x.textContent.trim()))
    .concat([...c.querySelectorAll('.cmp-bar')].map(b => [...b.children].map(x => x.textContent.trim())))
    .concat([...c.querySelectorAll('.fc-cr')].map(b => [...b.children].map(x => x.textContent.trim())));
  return { title: h ? h.textContent.trim() : '', lines: g ? [...g.querySelectorAll('li')].map(l => l.textContent.replace(/\\u00a0/g, ' ')) : null, // 줄바꿈 막는 빈칸(숫자·단위 붙이기)은 보통 빈칸으로
           chart: !!c.querySelector('.chart svg, .map-box svg'), rows };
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
            _RTF[k] = json.loads((RT / "sgg" / code / (t + ".json")).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            _RTF[k] = None
    return _RTF[k]


def rt_name(code):
    s = next((x for x in RTS["sgg"] if x["code"] == code), None)
    return None if not s else ("대구 " + s["name"] if s["sido"] == "대구" else s["name"])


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
    m = re.match(r"최근 12개월\(.+?\) 거래 ([\d,]+)건은 (\d+)개 시군구 가운데 (\d+)위(?:, ㎡당 중위 가격 ([\d,.]+)만 원은 (\d+)위)?", line)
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
    m = re.match(r"최근 12개월 전세 ㎡당 중위 보증금 ([\d,.]+)만 원은 (\d+)개 시군구 가운데 (\d+)위", line)
    if m and code in rows:
        hit = True
        me = rows[code]["l"]
        us = [r["l"][2] for r in rows.values() if r["l"][2]]
        if me[2] is None or q(me[2], ud) != num(m.group(1)) or len(us) != int(m.group(2)) or rank_of(us, me[2], ud) != int(m.group(3)):
            return bad("전세 ㎡당 순위: 문장 %s, 자료 %s %s곳" % (m.group(0), me[2], len(us)))
    # 32개 시군구 비교(기본 지표: 최근 12개월 ㎡당 중위 가격·전세 ㎡당 중위 보증금 = l[2])
    m = re.match(r"(.+?)[은는] (\d+)곳 가운데 (\d+)위\(([\d,.]+)만 원\)(?:로 대구·경북 전체\(([\d,.]+)만 원\))?", line)
    if m and m.group(1) == nm and code in rows:
        hit = True
        me = rows[code]["l"][2]
        us = [r["l"][2] for r in rows.values() if r["l"][2]]
        ref = ((cmp.get("ref") or {}).get("전체") or {}).get("l", [None] * 3)[2]
        if me is None or q(me, ud) != num(m.group(4)) or len(us) != int(m.group(2)) or rank_of(us, me, ud) != int(m.group(3)) or (m.group(5) and (ref is None or q(ref, ud) != num(m.group(5)))):
            return bad("32개 시군구 비교 순위: 문장 %s, 자료 %s %s곳 전체 %s" % (m.group(0), me, len(us), ref))
        g = re.search(r"보다 ([\d,.]+)만 원 (높음|낮음)", line)
        if g and m.group(5):
            gap = q(q(me, ud) - q(ref, ud), ud)
            if abs(gap) != num(g.group(1)) or (gap > 0) != (g.group(2) == "높음"):
                return bad("전체와의 차이: 문장 %s, 자료 %s" % (g.group(0), gap))
    m = re.match(r"시도 전체로는 대구 ([\d,.]+)만 원, 경북 ([\d,.]+)만 원", line)
    if m:
        hit = True
        R = cmp.get("ref") or {}
        if q(R["대구"]["l"][2], ud) != num(m.group(1)) or q(R["경북"]["l"][2], ud) != num(m.group(2)):
            return bad("시도 전체: 문장 %s, 자료 %s/%s" % (m.group(0), R["대구"]["l"][2], R["경북"]["l"][2]))
    m = re.match(r"최근 12개월 (?:㎡당 중위 가격|전세 ㎡당 중위 보증금) 상위는 (.+), 가장 낮은 곳은 (.+?)\(([\d,.]+)만 원\)$", line)
    if m:
        hit = True
        byname = {rt_name(c): r["l"][2] for c, r in rows.items()}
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
    return max(s["t"][-1] for s in E["nat"].values() if s["t"])


def main():
    res = {"pages": [], "sentences": 0, "verified": 0, "unchecked": 0, "fail": [], "warn": [], "no_reading": []}
    lm = latest_month()
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1280, "height": 900})
        errs_js = []
        pg.on("pageerror", lambda e: errs_js.append(str(e)))

        def visit(h, label=None):
            pg.goto(BASE + "?check=1#" + h, wait_until="networkidle")
            pg.wait_for_timeout(2500)
            return pg.evaluate(COLLECT)

        def rt_ctx():
            return pg.evaluate("() => { const r = document.getElementById('realty-root'); return r && r.getAttribute('data-type') ? [r.getAttribute('data-type'), r.getAttribute('data-sgg')] : null; }")

        jobs = [(h, None) for h in PAGES]
        for h, _ in jobs:
            cards = visit(h)
            res["pages"].append(h)
            scan(h, cards, res, rt_last() or lm if h.startswith("realty") else lm, rt_ctx() if h.startswith("realty") else None)
            if h == "realty/etc" and RTS:  # 기본 화면 말고 다른 유형·시군구(부동산 실거래)
                for rh, chip, sgg in RT_JOBS:
                    try:
                        pg.goto("about:blank")  # 화면 상태(고른 유형·지역)를 비우고 새로 연다
                        visit(rh)
                        if sgg:
                            pg.select_option(".rt-pick select.ec-sel", sgg)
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
            if h == "econ/region":
                for reg in ECON_REGIONS:
                    try:
                        pg.select_option(".ec-reg select", reg)
                        pg.wait_for_timeout(1500)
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
    print("문장 %d개 · 재계산·대조로 확인 %d · 규칙 없음 %d · 틀림 %d · 주의 %d · 해설 없는 그래프 %d" % (
        res["sentences"], res["verified"], res["unchecked"], len(res["fail"]), len(res["warn"]), len(res["no_reading"])))
    for f in res["fail"][:30]:
        print("틀림:", f["page"], "|", f["card"], "|", f["why"])
    for w in res["warn"][:30]:
        print("주의:", w["page"], "|", w["card"], "|", w["why"])
    for n in res["no_reading"][:30]:
        print("해설 없음:", n)
    sys.exit(1 if res["fail"] else 0)


def scan(page, cards, res, lm, rctx=None):
    for c in cards:
        if c["lines"] is None:
            if c["chart"]:
                res["no_reading"].append(page + " | " + c["title"])
            continue
        for line in c["lines"]:
            res["sentences"] += 1
            errs = []
            if BAD_TXT.search(line):
                res["fail"].append({"page": page, "card": c["title"], "line": line, "why": "빈 값이나 어색한 조사"}); continue
            for y, m in re.findall(r"(\d{4})년 (\d{1,2})월", line):
                if t_of(y, m) > lm and not page.startswith("analysis"):
                    res["fail"].append({"page": page, "card": c["title"], "line": line, "why": "자료보다 늦은 달 %s" % t_of(y, m)})
            r1 = check_econ(line, errs) if page.startswith("econ") else check_realty(line, rctx, errs) if page.startswith("realty") else None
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
