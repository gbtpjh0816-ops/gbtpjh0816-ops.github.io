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
PAGES += ["sanhak", "sanhak/lab", "sanhak/venture", "sanhak/innobiz", "sanhak/bi", "sanhak/rnd"]
if os.environ.get("PAGES"):
    PAGES = os.environ["PAGES"].split()
ECON_REGIONS = ["서울", "대구", "부산"]  # 지역 경기·금융 화면에서 기본(경북) 말고 더 볼 지역

COLLECT = """() => [...document.querySelectorAll('.chart-card, .ec-hero')].filter(c => c.offsetParent).map(c => {
  const h = c.querySelector('h4, h3'), g = c.querySelector('.gi-read');
  const rows = [...c.querySelectorAll('table tr')].map(r => [...r.children].map(x => x.textContent.trim()))
    .concat([...c.querySelectorAll('.cmp-bar')].map(b => [...b.children].map(x => x.textContent.trim())))
    .concat([...c.querySelectorAll('.fc-cr')].map(b => [...b.children].map(x => x.textContent.trim())));
  return { title: h ? h.textContent.trim() : '', lines: g ? [...g.querySelectorAll('li')].map(l => l.textContent) : null,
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

        jobs = [(h, None) for h in PAGES]
        for h, _ in jobs:
            cards = visit(h)
            res["pages"].append(h)
            scan(h, cards, res, lm)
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


def scan(page, cards, res, lm):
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
                # 산학연 화면은 확인서 유효기간 종료일처럼 앞으로의 날짜가 원자료 값이라 이 점검에서 뺀다
                if t_of(y, m) > lm and not page.startswith(("analysis", "sanhak")):
                    res["fail"].append({"page": page, "card": c["title"], "line": line, "why": "자료보다 늦은 달 %s" % t_of(y, m)})
            r1 = check_econ(line, errs) if page.startswith("econ") else None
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
