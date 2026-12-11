"""증시·환율·금리(일별)와 상장 종목 시세 → data/market/

1) 한국은행 경제통계시스템(ECOS) 일별 통계(인증키: 저장소 비밀값 ECOS_API_KEY)
   - 802Y001 「주식시장(일)」: 코스피·코스닥 지수, 시장별 거래대금·외국인 순매수, 유가증권시장 시가총액
   - 731Y001 「주요국 통화의 대원화 환율」(일): 원/달러·원/100엔·원/유로·원/위안·원/홍콩달러·원/베트남동(매매기준율)
   - 817Y002 「시장금리(일별)」: 국고채 3년·10년, 회사채 3년(AA-·BBB-), CD 91일, 콜금리(1일)
   - 722Y001 「한국은행 기준금리 및 여수신금리」(일): 한국은행 기준금리
2) 금융위원회 「주식시세정보」(공공데이터포털 오픈API 15094808, 원자료 한국거래소; 인증키: 저장소 비밀값 DATA_GO_KR_KEY)
   - 유가증권시장·코스닥시장 전 종목의 일별 종가·대비·등락률·시가·고가·저가·거래량·거래대금·상장주식수·시가총액
   - 본사 소재지(시도·시군구)와 업종은 금융감독원 전자공시시스템 상장기업 개황(data/dart/listed.csv)에서 종목코드로 붙인다
출력
  data/market/daily.json        일별 지표 최근 3년(화면 첫 표시용)
  data/market/daily_long.json   일별 지표 1995년부터(긴 기간을 고를 때만 화면이 읽음)
  data/market/latest.json       지표마다 최신 값·전일 값·1년 전 값(홈 화면 띠·통합 검색이 읽는 작은 파일, 종목 시세 유무 표시)
  data/market/world.json        주요국 주가지수(월별, 2015=100): 한국은행 「국제 주요국 주가지수」(902Y002, 원자료 OECD) 주요국
  data/market/stocks.json       가장 최근 거래일 전 종목 시세 + 최근 1년 종가 최고·최저, 기간 수익률, 본사 소재지, 업종
  data/market/hist/YYYY/NN.json 종목별 일별 종가(해마다, 종목코드로 50묶음: 화면이 종목 하나를 열 때 그 묶음만 읽음)
모드(환경변수 MODE)
  daily(기본)  일별 지표 전체 다시 받기 + 아직 없는 거래일의 종목 시세 추가(최근 10일 안). 과거 종가가 덜 찼으면 실행마다 45분씩(처음엔 290분) 이어 채움
  backfill     HIST_FROM(기본 auto: 기관이 주는 가장 이른 날)부터 빠진 종가 채우기(최근 해부터, 남은 시간 안에서, 다음 실행이 이어서)
  probe        접속·항목 확인만(저장하지 않음)
인증키는 기록에 남기지 않는다. 표준 라이브러리만 쓴다.
"""
import csv
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import adjlib  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("MARKET_OUT") or ROOT / "data" / "market")
KST = timezone(timedelta(hours=9))
NOW = datetime.now(KST)
TODAY = NOW.strftime("%Y%m%d")
ECOS_KEY = os.environ.get("ECOS_API_KEY", "").strip()
DG_KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
MODE = (os.environ.get("MODE") or "daily").strip() or "daily"
HIST_FROM = (os.environ.get("HIST_FROM") or "auto").strip()  # auto: 기관이 주는 가장 이른 날부터
LONG_FROM = "19950103"
SHORT_DAYS = 365 * 3 + 10
NSHARD = 50
FSC = "https://apis.data.go.kr/1160100/GetStockSecuritiesInfoService_V2/getStockPriceInfo_V2"
MKT = {"KOSPI": 0, "KOSDAQ": 1}

SRC_BOK = "한국은행 경제통계시스템(ECOS)"
SRC_FSC = "금융위원회 「주식시세정보」(공공데이터포털 오픈API 15094808, 원자료 한국거래소)"
SRC_DART = "금융감독원 전자공시시스템(DART) 상장기업 개황"

# 키 · 통계표 · 항목 코드 · 이름 · 단위 · 화면 소수 자리 · 계단식(바뀐 날만 저장)
ECOS = [
    ("kospi", "802Y001", "0001000", "코스피 지수", "1980.1.4=100", 2, False),
    ("kosdaq", "802Y001", "0089000", "코스닥 지수", "1996.7.1=1,000", 2, False),
    ("kospi_val", "802Y001", "0088000", "유가증권시장 거래대금", "억 원", 0, False),
    ("kosdaq_val", "802Y001", "0091000", "코스닥시장 거래대금", "억 원", 0, False),
    ("kospi_frn", "802Y001", "0030000", "외국인 순매수(유가증권시장)", "억 원", 0, False),
    ("kosdaq_frn", "802Y001", "0113000", "외국인 순매수(코스닥시장)", "억 원", 0, False),
    ("kospi_cap", "802Y001", "0183000", "유가증권시장 시가총액", "억 원", 0, False),
    ("usd", "731Y001", "0000001", "원/달러 환율(매매기준율)", "원", 1, False),
    ("jpy", "731Y001", "0000002", "원/100엔 환율(매매기준율)", "원", 2, False),
    ("eur", "731Y001", "0000003", "원/유로 환율(매매기준율)", "원", 2, False),
    ("cny", "731Y001", "0000053", "원/위안 환율(매매기준율)", "원", 2, False),
    ("ktb3", "817Y002", "010200000", "국고채 3년 금리", "연%", 3, False),
    ("ktb10", "817Y002", "010210000", "국고채 10년 금리", "연%", 3, False),
    ("corp3", "817Y002", "010300000", "회사채 3년(AA-) 금리", "연%", 3, False),
    ("corpbbb", "817Y002", "010320000", "회사채 3년(BBB-) 금리", "연%", 3, False),
    ("cd91", "817Y002", "010502000", "CD 91일 금리", "연%", 2, False),
    ("call", "817Y002", "010101000", "콜금리(1일, 전체거래)", "연%", 3, False),
    ("base", "722Y001", "0101000", "한국은행 기준금리", "연%", 2, True),
]
TABLE = {"802Y001": "주식시장(일)", "731Y001": "주요국 통화의 대원화 환율", "817Y002": "시장금리(일별)", "722Y001": "한국은행 기준금리 및 여수신금리"}

log = {"mode": MODE, "started": NOW.isoformat(timespec="seconds"), "calls": 0, "errors": [], "notes": []}


def hide(s):
    s = str(s)
    for k in (ECOS_KEY, DG_KEY, urllib.parse.quote(urllib.parse.unquote(DG_KEY), safe="") if DG_KEY else ""):
        if k:
            s = s.replace(k, "***")
    return s


def http(url, tries=4, wait=3):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "gbstatistics.kr data update", "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=90) as r:
                log["calls"] += 1
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            last = "HTTP %s %s" % (e.code, e.read().decode("utf-8", "replace")[:300])
            if e.code in (401, 403):
                break
        except Exception as e:  # noqa: BLE001 — 잠시 뒤 다시
            last = str(e)
        time.sleep(wait * (i + 1))
    raise RuntimeError(hide(last))


# ── 한국은행 ──────────────────────────────────────────
def ecos(stat, cyc, t0, t1, code):
    url = "https://ecos.bok.or.kr/api/StatisticSearch/%s/json/kr/1/%s/%s/%s/%s/%s/%s" % (ECOS_KEY or "sample", os.environ.get("ECOS_ROWS") or "100000", stat, cyc, t0, t1, code)
    d = json.loads(http(url))
    if "RESULT" in d:
        if d["RESULT"].get("CODE") == "INFO-200":
            return []
        raise RuntimeError("ECOS %s %s: %s" % (stat, code, d["RESULT"]))
    out = []
    for r in d.get("StatisticSearch", {}).get("row", []):
        try:
            out.append((r["TIME"], float(r["DATA_VALUE"])))
        except (TypeError, ValueError, KeyError):
            continue
    out.sort()
    if len({t for t, _ in out}) != len(out):
        raise RuntimeError("ECOS %s %s: 같은 날이 두 번(항목이 섞임)" % (stat, code))
    return out


def num(v):
    return int(v) if float(v).is_integer() else round(v, 4)


def step_only(rows):
    """계단식 계열(기준금리): 처음, 값이 바뀐 날, 마지막 날만 남긴다."""
    out = []
    for i, (t, v) in enumerate(rows):
        if i == 0 or v != rows[i - 1][1] or i == len(rows) - 1:
            out.append((t, v))
    return out


# 항목 코드를 미리 알 수 없는 환율(홍콩달러·베트남동): ECOS 항목 목록에서 이름으로 찾는다(모의투자 해외 종목 원화 환산용)
FX_BY_NAME = [("hkd", "홍콩달러"), ("vnd", "베트남동")]  # 이름 일부가 겹치는 다른 항목(예: 원/홍콩위안)이 잡히지 않게 통화 이름까지


def ecos_items(stat):
    url = "https://ecos.bok.or.kr/api/StatisticItemList/%s/json/kr/1/1000/%s" % (ECOS_KEY or "sample", stat)
    d = json.loads(http(url))
    return d.get("StatisticItemList", {}).get("row", [])


def fx_extra():
    """[(키, 표, 항목 코드, 이름, 단위, 소수, 계단식, 단위 통화 수)] — 일별(D) 항목만. 못 찾으면 빈 목록."""
    out = []
    try:
        rows = ecos_items("731Y001")
    except Exception as e:  # noqa: BLE001
        log["errors"].append("ECOS 환율 항목 목록: %s" % hide(e))
        return out
    for key, kw in FX_BY_NAME:
        hit = [r for r in rows if kw in (r.get("ITEM_NAME") or "").replace(" ", "") and (r.get("CYCLE") or "D") == "D"]
        if not hit:
            log["errors"].append("ECOS 환율 항목 %s(%s)을 찾지 못함" % (key, kw))
            continue
        r = hit[0]
        nm = (r.get("ITEM_NAME") or "").strip()
        per = 100 if "100" in nm else 1
        cur = "홍콩달러" if key == "hkd" else "동"
        out.append((key, "731Y001", r["ITEM_CODE"], "원/%s%s 환율(매매기준율)" % ("100" if per == 100 else "", cur), "원", 2, False, per, nm))
        log["notes"].append("ECOS 환율 항목 %s = %s %s" % (key, r["ITEM_CODE"], nm))
    return out


def fetch_ecos():
    if not ECOS_KEY:
        raise RuntimeError("ECOS_API_KEY 없음")
    old = {}
    p = OUT / "daily_long.json"
    if p.exists():
        old = json.loads(p.read_text(encoding="utf-8")).get("s", {})
    series = {}
    extra = fx_extra()
    per = {"jpy": 100}
    for x in extra:
        per[x[0]] = x[7]
    found = {x[0] for x in extra}
    for key, _kw in FX_BY_NAME:
        if key not in found:
            old.pop(key, None)
    for key, stat, code, name, unit, d, step in ECOS + [x[:7] for x in extra]:
        try:
            rows = ecos(stat, "D", LONG_FROM, TODAY, code)
        except Exception as e:  # noqa: BLE001 — 이 계열만 지난 자료로
            log["errors"].append("ECOS %s: %s" % (key, hide(e)))
            rows = []
        if step:
            rows = step_only(rows)
        o = old.get(key)
        if o and len(rows) < len(o["t"]) * 0.9:  # 기관 서버가 일부만 준 경우: 지난 자료를 쓴다
            log["errors"].append("ECOS %s: 받은 자료가 지난번보다 크게 적어(%d < %d) 지난 자료 유지" % (key, len(rows), len(o["t"])))
            series[key] = o
            continue
        series[key] = {"name": name, "unit": unit, "d": d, "step": step, "src": "%s 「%s」(%s)" % (SRC_BOK, TABLE[stat], stat),
                       "t": [t for t, _ in rows], "v": [num(v) for _, v in rows]}
        if key in per:
            series[key]["per"] = per[key]  # 원화 값이 외화 몇 단위 기준인지(엔·동은 100)
        log["notes"].append("ECOS %s %d일, 마지막 %s" % (key, len(rows), rows[-1][0] if rows else "-"))
    return series


WORLD = [("KOR", "한국"), ("USA", "미국"), ("CHN", "중국"), ("JPN", "일본"), ("DEU", "독일"), ("GBR", "영국"), ("FRA", "프랑스"), ("ITA", "이탈리아"),
         ("CAN", "캐나다"), ("AUS", "오스트레일리아"), ("IND", "인도"), ("IDN", "인도네시아"), ("BRA", "브라질"), ("MEX", "멕시코"), ("RUS", "러시아"),
         ("TUR", "튀르키예"), ("ZAF", "남아프리카공화국"), ("CHE", "스위스"), ("SWE", "스웨덴"), ("NOR", "노르웨이"), ("DNK", "덴마크"), ("NZL", "뉴질랜드")]


def fetch_world():
    """한국은행 「국제 주요국 주가지수」(902Y002, 월, 2015=100, 원자료 OECD) 주요국. 지난 파일보다 크게 줄면 지난 값 유지."""
    p = OUT / "world.json"
    old = json.loads(p.read_text(encoding="utf-8")).get("s", {}) if p.exists() else {}
    out = {}
    for code, name in WORLD:
        try:
            rows = ecos("902Y002", "M", "199501", NOW.strftime("%Y%m"), code)
        except Exception as e:  # noqa: BLE001
            log["errors"].append("주요국 주가지수 %s: %s" % (code, hide(e)))
            rows = []
        o = old.get(code)
        if o and len(rows) < len(o["t"]) * 0.9:
            out[code] = o
            continue
        if rows:
            out[code] = {"name": name, "t": [t for t, _ in rows], "v": [num(v) for _, v in rows]}
    if not out:
        return
    out, dropped = clean_world(out)
    last = max(s["t"][-1] for s in out.values())
    dump(p, {"meta": {"built": NOW.strftime("%Y-%m-%d %H:%M"), "last": last, "unit": "2015=100",
                      "src": SRC_BOK + " 「국제 주요국 주가지수」(902Y002), 원자료 OECD 주가지수(Share prices, 월평균)",
                      "note": "나라마다 대표 주가지수를 OECD가 2015년 평균 = 100으로 맞춘 월평균 지수다(미국은 OECD 기준 미국 주가지수로, 나스닥·S&P 500 자체와는 다름).",
                      "dropped": dropped},
              "s": out})
    log["notes"].append("주요국 주가지수 %d개국, 마지막 %s%s" % (len(out), last, (", 뺀 나라 " + ", ".join("%s(%s까지)" % (d["name"], d["last"]) for d in dropped)) if dropped else ""))


def clean_world(out):
    """끝에 같은 값이 석 달 넘게 이어지면(원자료 갱신이 멈추고 앞 값을 그대로 둔 것) 처음 그 값까지만 남기고,
    그렇게 남은 마지막 달이 전체 마지막 달보다 1년 넘게 앞서면 그 나라는 뺀다."""
    for s in out.values():
        i = len(s["v"]) - 1
        while i > 0 and s["v"][i - 1] == s["v"][-1]:
            i -= 1
        if len(s["v"]) - i >= 3:
            s["t"], s["v"] = s["t"][:i + 1], s["v"][:i + 1]
    last = max(s["t"][-1] for s in out.values())
    cut = "%04d%02d" % ((int(last[:4]) * 12 + int(last[4:]) - 13) // 12, (int(last[:4]) * 12 + int(last[4:]) - 13) % 12 + 1)
    dropped = [{"code": k, "name": s["name"], "last": s["t"][-1]} for k, s in out.items() if s["t"][-1] < cut]
    return {k: s for k, s in out.items() if s["t"][-1] >= cut}, dropped


def write_daily(series):
    meta = {"built": NOW.strftime("%Y-%m-%d %H:%M"), "org": SRC_BOK,
            "note": "한국은행 경제통계시스템 일별 통계. 주가지수·거래대금·외국인 순매수는 한국거래소, 환율은 서울외국환중개, 금리는 금융투자협회·한국은행 집계를 한국은행이 공표한 값이다."}
    cut = (NOW - timedelta(days=SHORT_DAYS)).strftime("%Y%m%d")
    short = {}
    for k, s in series.items():
        i = next((j for j, t in enumerate(s["t"]) if t >= cut), len(s["t"]))
        if s.get("step") and i > 0:
            i -= 1  # 계단식: 기간 시작 전 값을 하나 남겨 첫날 값이 보이게
        x = dict(s)
        x["t"], x["v"] = s["t"][i:], s["v"][i:]
        short[k] = x
    dump(OUT / "daily.json", {"meta": dict(meta, span="최근 3년"), "s": short})
    dump(OUT / "daily_long.json", {"meta": dict(meta, span="1995년부터(계열마다 공표 첫날이 다름)"), "s": series})


def dump(p, obj, lines=False):
    p.parent.mkdir(parents=True, exist_ok=True)
    if lines:  # 종목마다 한 줄(날마다 끝에 값 하나씩 붙어 저장소 증가분이 작게)
        s = obj["s"]
        body = ",\n".join(json.dumps(k) + ":" + json.dumps(v, separators=(",", ":")) for k, v in s.items())
        txt = '{"y":%s,"d":%s,\n"s":{\n%s\n}}\n' % (json.dumps(obj["y"]), json.dumps(obj["d"], separators=(",", ":")), body)
    else:
        txt = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"
    p.write_text(txt, encoding="utf-8")


# ── 금융위원회 주식시세정보 ─────────────────────────────
def fsc_get(day, size, page):
    key = urllib.parse.quote(urllib.parse.unquote(DG_KEY), safe="")
    url = FSC + "?serviceKey=%s&resultType=json&numOfRows=%d&pageNo=%d&basDt=%s" % (key, size, page, day)
    t = time.time()
    txt = http(url, tries=3)
    sec = time.time() - t
    try:
        d = json.loads(txt)
    except ValueError:
        raise RuntimeError("주식시세정보 응답이 JSON이 아님: " + hide(txt[:300]))
    hd = d.get("response", {}).get("header", {})
    if hd.get("resultCode") not in ("00", None):
        raise RuntimeError("주식시세정보 %s %s" % (hd.get("resultCode"), hd.get("resultMsg")))
    body = d.get("response", {}).get("body", {})
    it = (body.get("items") or {})
    it = it.get("item", []) if isinstance(it, dict) else []
    if isinstance(it, dict):
        it = [it]
    total = int(body.get("totalCount") or 0)
    if MODE == "probe" or sec > 30:
        print("  주식시세 %s %d쪽(%d줄씩): %d/%d줄, %.1f초" % (day, page, size, len(it), total, sec), flush=True)
    return it, total


def fsc_count(day):
    """그날 기관이 주는 줄 수(코넥스 포함) — 한 줄만 받아 확인."""
    if not DG_KEY:
        raise RuntimeError("DATA_GO_KR_KEY 없음")
    return fsc_get(day, 1, 1)[1]


def fsc_day(day):
    """그날 유가증권·코스닥 전 종목(없으면 빈 목록). 응답 항목 이름 그대로."""
    if not DG_KEY:
        raise RuntimeError("DATA_GO_KR_KEY 없음")
    size = int(os.environ.get("FSC_ROWS") or 1000)
    items, page = [], 1
    while True:
        it, total = fsc_get(day, size, page)
        items += it
        if len(items) >= total or not it or page > 20:
            break
        if page == 1 and len(it) < size:  # 기관이 한 번에 주는 줄 수가 더 적으면 그 크기로 넘긴다
            size = len(it)
        page += 1
    return [x for x in items if x.get("mrktCtg") in MKT and x.get("basDt") == day]


def iv(x):
    try:
        return int(float(str(x).replace(",", "")))
    except (TypeError, ValueError):
        return None


def fv(x):
    try:
        return float(str(x).replace(",", ""))
    except (TypeError, ValueError):
        return None


def shard(code):
    return sum((i + 1) * ord(c) for i, c in enumerate(code)) % NSHARD


def hist_path(year, sh):
    return OUT / "hist" / str(year) / ("%02d.json" % sh)


def load_year(year):
    """그해 종가: (날짜 목록, {종목코드: [종가…]})"""
    dates, s = None, {}
    for sh in range(NSHARD):
        p = hist_path(year, sh)
        if not p.exists():
            continue
        d = json.loads(p.read_text(encoding="utf-8"))
        dates = d["d"] if dates is None or len(d["d"]) > len(dates) else dates
        s.update(d["s"])
    return dates or [], s


def save_year(year, dates, s):
    groups = {}
    for code, arr in s.items():
        groups.setdefault(shard(code), {})[code] = arr
    for sh in range(NSHARD):
        g = dict(sorted(groups.get(sh, {}).items()))
        dump(hist_path(year, sh), {"y": year, "d": dates, "s": g}, lines=True)


def add_day(dates, s, day, rows):
    """그해 자료에 하루 추가(이미 있으면 그날 값을 바꿈). 새 종목은 앞날을 비워 둔다."""
    if day in dates:
        i = dates.index(day)
    else:
        dates.append(day)
        dates.sort()
        i = dates.index(day)
        for arr in s.values():
            arr.insert(i, None)
    n = len(dates)
    for r in rows:
        c = r["srtnCd"]
        if c not in s:
            s[c] = [None] * n
        s[c][i] = iv(r.get("clpr"))


def trading_days(t0, t1):
    """한국은행 코스피 일별 자료의 날짜 = 거래일(없으면 평일)."""
    p = OUT / "daily_long.json"
    if p.exists():
        k = json.loads(p.read_text(encoding="utf-8"))["s"].get("kospi")
        if k and k["t"]:
            days = [t for t in k["t"] if t0 <= t <= t1]
            last = k["t"][-1]
            d = datetime.strptime(last, "%Y%m%d") + timedelta(days=1)
            while d.strftime("%Y%m%d") <= t1:  # 한국은행 자료가 아직 없는 최근 평일
                if d.weekday() < 5:
                    days.append(d.strftime("%Y%m%d"))
                d += timedelta(days=1)
            return days
    out, d = [], datetime.strptime(t0, "%Y%m%d")
    while d.strftime("%Y%m%d") <= t1:
        if d.weekday() < 5:
            out.append(d.strftime("%Y%m%d"))
        d += timedelta(days=1)
    return out


def enough(rows, prev_n):
    n = len(rows)
    return n >= 1500 and (not prev_n or n >= prev_n * 0.9)


# ── 본사 소재지·업종(전자공시 상장기업 개황) ────────────────
SIDO = {"서울특별시": "11", "부산광역시": "21", "대구광역시": "22", "인천광역시": "23", "광주광역시": "24", "대전광역시": "25", "울산광역시": "26",
        "세종특별자치시": "29", "경기도": "31", "강원특별자치도": "32", "강원도": "32", "충청북도": "33", "충청남도": "34", "전북특별자치도": "35",
        "전라북도": "35", "전라남도": "36", "경상북도": "37", "경상남도": "38", "제주특별자치도": "39"}


# 전자공시 개황 주소의 옛 행정구역 이름을 현재 이름으로, 옛 광주광역시 5개 구는 광주(24)로 맞춤
# (2026년 7월 출범한 전남광주통합특별시는 통계와 맞추려고 옛 광주·전남으로 나눔 — 사이트 공통 기준)
OLD_SGG = {("33", "청원군"): "청주시", ("31", "여주군"): "여주시", ("23", "남구"): "미추홀구"}
GJ_GU = {"동구", "서구", "남구", "북구", "광산구"}


def norm_region(sd, sgg):
    if sd == "36" and sgg in GJ_GU:
        sd = "24"
    return sd, OLD_SGG.get((sd, sgg), sgg)


def company_info():
    info = {}
    p = ROOT / "data" / "dart" / "listed.csv"
    if p.exists():
        with open(p, encoding="utf-8") as f:
            for r in csv.DictReader(f):
                c = (r.get("종목코드") or "").strip()
                if c:
                    sd, sgg = norm_region(SIDO.get(r.get("시도", "").strip(), ""), r.get("시군구", "").strip())
                    info[c] = (sd, sgg, (r.get("업종코드") or "").strip())
    names = {}
    k = ROOT / "data" / "region" / "ksic.json"
    if k.exists():
        for key, nm in json.loads(k.read_text(encoding="utf-8")).items():
            if len(key) >= 3 and key[0].isalpha() and key[1:].isdigit():
                names[key[1:]] = nm
    return info, names


def info_of(info, code):
    if code in info:
        return info[code]
    base = code[:5] + "0"  # 우선주(끝자리 5·7·9·K·L 등) → 보통주의 개황
    return info.get(base, ("", "", ""))


# ── 종목 시세 요약(stocks.json) ─────────────────────────
def back_close(dates, arr, day):
    """day 이전(같은 날 포함) 마지막 종가."""
    for i in range(len(dates) - 1, -1, -1):
        if dates[i] <= day and arr[i] is not None:
            return arr[i]
    return None


def pr(v):
    """수정주가 표시값: 100원 이상은 원 단위, 그 아래는 소수 둘째 자리."""
    return int(round(v)) if v >= 100 else round(v, 2)


def build_stocks(day, rows, target=None):
    y = int(day[:4])
    d0, s0 = load_year(y - 1)
    d1, s1 = load_year(y)
    dates = d0 + d1

    ev = adjlib.load()  # 수정주가: 기준가 조정(액면분할·병합·무상증자·감자 등) 반영

    def series(c):
        return adjlib.adjust(ev.get(c), dates, (s0.get(c) or [None] * len(d0)) + (s1.get(c) or [None] * len(d1)))

    def ago(days=0, months=0):
        dt = datetime.strptime(day, "%Y%m%d")
        if months:
            m = dt.month - months
            yy = dt.year + (m - 1) // 12
            m = (m - 1) % 12 + 1
            dd = min(dt.day, [31, 29 if yy % 4 == 0 and (yy % 100 or yy % 400 == 0) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1])
            dt = dt.replace(year=yy, month=m, day=dd)
        return (dt - timedelta(days=days)).strftime("%Y%m%d")

    marks = {"w1": ago(days=7), "m1": ago(months=1), "m3": ago(months=3), "m6": ago(months=6), "y1": ago(months=12), "ytd": "%d1231" % (y - 1)}
    y1 = marks["y1"]
    info, names = company_info()
    used = {}
    out = []
    for r in sorted(rows, key=lambda r: -(iv(r.get("mrktTotAmt")) or 0)):
        c = r["srtnCd"]
        arr = series(c)
        cl = iv(r.get("clpr"))
        win = [v for t, v in zip(dates, arr) if v is not None and y1 < t <= day]
        hi = pr(max(win)) if win else None
        lo = pr(min(win)) if win else None
        ret = {}
        for k, t in marks.items():
            p = back_close(dates, arr, t)
            first = next((dates[i] for i, v in enumerate(arr) if v is not None), None)
            ret[k] = round((cl / p - 1) * 100, 2) if p and cl and first and first <= t else None
        sd, sgg, ind = info_of(info, c)
        if ind:
            used[ind] = names.get(ind, "")
            if len(ind) >= 2:
                used[ind[:2]] = names.get(ind[:2], "")
        cap = iv(r.get("mrktTotAmt"))
        val = iv(r.get("trPrc"))
        out.append([c, r.get("itmsNm", "").strip(), MKT[r["mrktCtg"]], cl, iv(r.get("vs")), fv(r.get("fltRt")), iv(r.get("mkp")), iv(r.get("hipr")), iv(r.get("lopr")),
                    iv(r.get("trqu")), round(val / 1e6) if val is not None else None, round(cap / 1e8) if cap is not None else None, iv(r.get("lstgStCnt")),
                    hi, lo, ret["w1"], ret["m1"], ret["m3"], ret["m6"], ret["y1"], ret["ytd"], sd, sgg, ind])
    cols = ["종목코드", "종목명", "시장(0 유가증권·1 코스닥)", "종가(원)", "전일 대비(원)", "등락률(%)", "시가(원)", "고가(원)", "저가(원)", "거래량(주)", "거래대금(백만 원)",
            "시가총액(억 원)", "상장주식수(주)", "최근 1년 종가 최고(원)", "최근 1년 종가 최저(원)", "1주 수익률(%)", "1개월 수익률(%)", "3개월 수익률(%)",
            "6개월 수익률(%)", "1년 수익률(%)", "올해 수익률(%, 지난해 마지막 거래일 종가 대비)", "본사 시도 코드", "본사 시군구", "업종 코드(한국표준산업분류)"]
    hist_from = next((t for t in dates if t), None)
    have_from = None
    p = OUT / "hist"
    if p.exists():
        ys = sorted(int(x.name) for x in p.iterdir() if x.is_dir() and x.name.isdigit())
        if ys:
            dd, _ = load_year(ys[0])
            have_from = dd[0] if dd else None
    old = json.loads((OUT / "stocks.json").read_text(encoding="utf-8"))["meta"] if (OUT / "stocks.json").exists() else {}
    meta = {"date": day, "built": NOW.strftime("%Y-%m-%d %H:%M"), "n": len(out), "src": SRC_FSC, "src_loc": SRC_DART,
            "hist_from": have_from or hist_from, "hist_target": target or old.get("hist_target"),
            "hist_done": HIST_DONE if HIST_DONE is not None else bool(old.get("hist_done")), "nshard": NSHARD,
            "note": "수익률과 최근 1년 최고·최저는 수정주가(한국거래소가 액면분할·병합, 무상증자, 감자 등으로 기준가를 조정한 날의 비율을 과거 종가에 곱한 값)로 계산한다. 수익률은 기준일 이전 마지막 거래일 종가와 비교한다. 본사 소재지·업종은 전자공시 상장기업 개황(우선주는 보통주의 개황)을 따른다."}
    dump(OUT / "stocks.json", {"meta": meta, "cols": cols, "ind": dict(sorted(used.items())), "rows": out})
    write_companies(meta, cols, used, out)
    return len(out)


def write_companies(meta, cols, used, rows):
    """공개용 상장기업 목록(시세 없이 종목코드·이름·시장·본사·업종만) → data/market/companies.json.
    시세(가격·거래량·시가총액·수익률)는 한국거래소 원자료(공공누리 제4유형, 제3자 재배포 금지)라 관리자 금고(scripts/vault.py)에만 둔다."""
    keep = ["종목코드", "종목명", "시장(0 유가증권·1 코스닥)", "본사 시도 코드", "본사 시군구", "업종 코드(한국표준산업분류)"]
    ix = [cols.index(k) for k in keep]
    body = {"meta": {"date": meta["date"], "n": len(rows), "src": "상장 종목 목록: " + SRC_FSC + " 종목 식별 정보(시세 제외) · 본사 소재지·업종: " + SRC_DART,
                     "note": "시세·시가총액·수익률은 관리자 전용(공개하지 않음)"},
            "cols": keep, "ind": dict(sorted(used.items())), "rows": [[r[i] for i in ix] for r in sorted(rows, key=lambda r: r[0])]}
    dump(OUT / "companies.json", body)


def note_adjust(day, rows):
    """그날 기준가 조정(권리락·액면분할·병합·무상증자·감자 등)을 data/market/adj.json 에 더한다.
    조정 비율 = (종가 − 전일 대비) ÷ 전 거래일 종가. 한국거래소가 기준가를 조정한 날에만 1과 다르다(scripts/fetch_adjust.py 와 같은 규칙)."""
    p = OUT / "adj.json"
    if not p.exists():
        return
    o = json.loads(p.read_text(encoding="utf-8"))
    E = o.setdefault("e", {})
    y = int(day[:4])
    d0, s0 = load_year(y - 1)
    d1, s1 = load_year(y)
    dates = d0 + d1
    n = 0
    for r in rows:
        c = r["srtnCd"]
        arr = (s0.get(c) or [None] * len(d0)) + (s1.get(c) or [None] * len(d1))
        prev = None
        for t, v in zip(reversed(dates), reversed(arr)):
            if t < day and v is not None:
                prev = v
                break
        cl, vs = iv(r.get("clpr")), iv(r.get("vs"))
        if not prev or not cl or vs is None or cl - vs <= 0:
            continue
        f = (cl - vs) / prev
        if abs(f - 1) > 0.0005 and adjlib.real(prev, cl - vs):
            ev = [x for x in E.get(c, []) if x[0] != day] + [[day, round(f, 8), prev, cl - vs]]
            E[c] = sorted(ev)
            n += 1
    p.write_text(json.dumps(o, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if n:
        log["notes"].append("기준가 조정 %s: %d종목" % (day, n))


def stocks_daily():
    p = OUT / "stocks.json"
    last = json.loads(p.read_text(encoding="utf-8"))["meta"]["date"] if p.exists() else None
    prev_n = json.loads(p.read_text(encoding="utf-8"))["meta"]["n"] if p.exists() else 0
    t0 = (NOW - timedelta(days=10)).strftime("%Y%m%d")
    if last and last > t0:
        t0 = (datetime.strptime(last, "%Y%m%d") + timedelta(days=1)).strftime("%Y%m%d")
    days = [d for d in trading_days(t0, TODAY)]
    got = []
    for day in days:
        rows = fsc_day(day)
        if not rows:
            log["notes"].append("주식시세 %s: 아직 없음(공휴일이거나 공표 전)" % day)
            continue
        if not enough(rows, prev_n):
            log["errors"].append("주식시세 %s: %d종목뿐이라 반영하지 않음" % (day, len(rows)))
            continue
        y = int(day[:4])
        note_adjust(day, rows)
        dates, s = load_year(y)
        add_day(dates, s, day, rows)
        save_year(y, dates, s)
        got.append((day, rows))
        prev_n = len(rows)
        log["notes"].append("주식시세 %s: %d종목" % (day, len(rows)))
    if got:
        day, rows = got[-1]
        build_stocks(day, rows)
    elif last and (OUT / "stocks.json").exists():
        log["notes"].append("새 거래일 시세 없음(마지막 %s)" % last)
    return got


T_START = time.time()
HIST_DONE = None  # 종가 채우기를 이번에 끝냈는지(stocks.json meta.hist_done)
BUDGET = float(os.environ.get("BUDGET_MIN") or 0) * 60  # 0이면 모드별 기본값


def left():
    return (BUDGET or 9e9) - (time.time() - T_START)


def has_day(day):
    """그 주 안(나흘)에서 시세가 있는 첫 거래일, 없으면 None."""
    for k in range(5):
        d = datetime.strptime(day, "%Y%m%d") + timedelta(days=k)
        if d.weekday() >= 5:
            continue
        if fsc_count(d.strftime("%Y%m%d")) >= 300:
            return d.strftime("%Y%m%d")
    return None


def earliest():
    """기관이 주는 가장 이른 거래일(해마다 첫 주 → 그 앞해는 달마다). stocks.json meta 에 적어 두고 다시 찾지 않는다."""
    sp = OUT / "stocks.json"
    if sp.exists():
        t = json.loads(sp.read_text(encoding="utf-8"))["meta"].get("hist_target")
        if t:
            return t
    found = None
    for y in range(1995, NOW.year + 1):
        d = has_day("%d0102" % y)
        if d:
            found = (y, d)
            break
    if not found:
        return None
    y, d = found
    if y > 1995:  # 그 앞해를 달마다 → 처음 나온 달의 앞달부터 주마다
        for m in range(1, 13):
            dd = has_day("%d%02d01" % (y - 1, m))
            if dd:
                d = dd
                break
    w = datetime.strptime(d, "%Y%m%d").replace(day=1) - timedelta(days=28)
    w -= timedelta(days=w.weekday())
    while w.strftime("%Y%m%d") < d:
        dd = has_day(w.strftime("%Y%m%d"))
        if dd and dd < d:
            return dd
        w += timedelta(days=7)
    return d


def backfill(target=None):
    """target(또는 HIST_FROM, 'auto'면 기관 제공 첫날)부터 오늘까지 빠진 거래일 종가를 채운다.
    최근 해부터 거꾸로, 남은 시간(BUDGET) 안에서만. 이어서 다시 돌리면 남은 날부터 계속한다."""
    if not target:
        target = HIST_FROM if HIST_FROM not in ("", "auto") else earliest()
    if not target:
        log["errors"].append("주식시세: 제공 첫날을 찾지 못함")
        return
    log["notes"].append("종가 채우기 대상: %s부터" % target)
    days = trading_days(target, TODAY)
    by_year = {}
    for d in days:
        by_year.setdefault(int(d[:4]), []).append(d)
    prev_n, done = 0, True
    for y in sorted(by_year, reverse=True):
        dates, s = load_year(y)
        todo = [d for d in sorted(by_year[y], reverse=True) if d not in dates]
        log["notes"].append("%d년: 있는 날 %d, 받을 날 %d" % (y, len(dates), len(todo)))
        n = 0
        for d in todo:
            if left() < 120:
                done = False
                break
            try:
                rows = fsc_day(d)
            except Exception as e:  # noqa: BLE001
                log["errors"].append("주식시세 %s: %s" % (d, hide(e)[:160]))
                if "LIMITED" in str(e) or "429" in str(e):  # 하루 호출 한도
                    done = False
                    break
                continue
            if not rows:
                continue
            if len(rows) < 300 or (prev_n and len(rows) < prev_n * 0.85):
                log["errors"].append("주식시세 %s: %d종목뿐이라 건너뜀" % (d, len(rows)))
                continue
            prev_n = len(rows)
            add_day(dates, s, d, rows)
            n += 1
            if n % 40 == 0:
                save_year(y, dates, s)
                print("  %d년 %d일째 저장(%s)" % (y, n, d), flush=True)
            time.sleep(0.15)
        save_year(y, dates, s)
        print("%d년: 거래일 %d" % (y, len(dates)), flush=True)
        if not done:
            break
    log["notes"].append("종가 채우기 %s" % ("끝" if done else "중간까지(다음 실행에서 이어서)"))
    global HIST_DONE
    HIST_DONE = done
    # 요약 다시 만들기(가장 최근 거래일 기준, 채운 과거로 52주·수익률 계산)
    ys = sorted(int(x.name) for x in (OUT / "hist").iterdir() if x.is_dir() and x.name.isdigit()) if (OUT / "hist").exists() else []
    if ys:
        dd, _ = load_year(ys[-1])
        if dd:
            rows = fsc_day(dd[-1])
            if rows:
                build_stocks(dd[-1], rows, target)


def probe():
    if ECOS_KEY:
        for key, stat, code, *_ in ECOS:
            try:
                rows = ecos(stat, "D", (NOW - timedelta(days=20)).strftime("%Y%m%d"), TODAY, code)
                log["notes"].append("ECOS %s: %s" % (key, rows[-3:]))
            except Exception as e:  # noqa: BLE001
                log["errors"].append("ECOS %s: %s" % (key, hide(e)))
    for back in range(0, 8):
        day = (NOW - timedelta(days=back)).strftime("%Y%m%d")
        try:
            n = fsc_count(day)
        except Exception as e:  # noqa: BLE001
            log["errors"].append("주식시세 %s: %s" % (day, hide(e)))
            return
        log["notes"].append("주식시세 %s: %d줄" % (day, n))
        if n:
            t = time.time()
            rows = fsc_day(day)
            log["notes"].append("주식시세 %s 전체: 유가증권·코스닥 %d종목, %.1f초" % (day, len(rows), time.time() - t))
            if rows:
                log["notes"].append("항목: " + ", ".join(sorted(rows[0].keys())))
                ss = [r for r in rows if r["srtnCd"] in ("005930", "000660", "013310")]
                log["notes"].append(json.dumps(ss, ensure_ascii=False)[:900])
            break
    # 기관이 주는 가장 이른 날 찾기(해마다 첫 거래일 무렵, 한 줄씩만)
    for day in ("19950103", "20000104", "20050103", "20080102", "20100104", "20120102", "20140102", "20150102", "20160104", "20180102", "20190102", "20200102", "20200302"):
        try:
            n = fsc_count(day) or fsc_count(day[:6] + "%02d" % (int(day[6:]) + 1))
            log["notes"].append("이른 날 %s: %d줄" % (day, n))
        except Exception as e:  # noqa: BLE001
            log["notes"].append("이른 날 %s: %s" % (day, hide(e)[:120]))
            break


def months_back(t, n):
    y, m, d = int(t[:4]), int(t[4:6]) - n, int(t[6:8])
    while m < 1:
        m += 12
        y -= 1
    last = (datetime(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1)).day
    return "%04d%02d%02d" % (y, m, min(d, last))


def write_latest():
    """홈 화면 띠용 작은 파일: 지표마다 마지막 날 값, 바로 전 값, 1년 전(그날 이전 마지막) 값, 계단식은 마지막으로 바뀐 날.
    화면(assets/market.js tile())과 같은 규칙. 종목 시세 파일이 있으면 그 기준일도 적는다."""
    p = OUT / "daily.json"
    if not p.exists():
        return
    d = json.loads(p.read_text(encoding="utf-8"))
    sp = OUT / "stocks.json"
    sm = json.loads(sp.read_text(encoding="utf-8"))["meta"] if sp.exists() else None
    out = {}
    for k, s in d["s"].items():
        t, v = s["t"], s["v"]
        if not t:
            continue
        o = {"t": t[-1], "v": v[-1], "pt": t[-2] if len(t) > 1 else None, "pv": v[-2] if len(v) > 1 else None}
        mk = months_back(t[-1], 12)
        prev = [x for x, tt in zip(v, t) if tt <= mk]
        o["y1"] = prev[-1] if prev else None
        if s.get("step"):
            for i in range(len(v) - 1, 0, -1):
                if v[i] != v[i - 1]:
                    o["ch"] = {"t": t[i], "v": v[i], "pv": v[i - 1]}
                    break
        o.update({"name": s["name"], "unit": s["unit"], "d": s["d"]})
        out[k] = o
    meta = {"built": d["meta"]["built"], "org": d["meta"]["org"], "stocks": bool(sm), "stocks_date": sm["date"] if sm else None}
    dump(OUT / "latest.json", {"meta": meta, "s": out})
    if d["meta"].get("stocks") != bool(sm):  # 화면이 종목 시세 파일을 찾을지 정하는 표시
        d["meta"]["stocks"] = bool(sm)
        dump(p, d)


def main():
    global BUDGET
    try:
        if MODE == "probe":
            probe()
        elif MODE == "restock":  # 수정주가 정보가 바뀐 뒤 마지막 거래일 기준으로 stocks.json 다시 만들기
            m = json.loads((OUT / "stocks.json").read_text(encoding="utf-8"))["meta"]
            rows = fsc_day(m["date"])
            if rows and enough(rows, m["n"]):
                build_stocks(m["date"], rows)
                log["notes"].append("stocks.json 다시 만듦(%s)" % m["date"])
            else:
                log["errors"].append("다시 만들 시세를 받지 못함")
        elif MODE == "backfill":
            BUDGET = BUDGET or 290 * 60
            if ECOS_KEY:
                write_daily(fetch_ecos())
            backfill()
        else:
            try:
                write_daily(fetch_ecos())
            except Exception as e:  # noqa: BLE001
                log["errors"].append("한국은행: %s" % hide(e))
            try:
                fetch_world()
            except Exception as e:  # noqa: BLE001
                log["errors"].append("주요국 주가지수: %s" % hide(e))
            try:
                first = not (OUT / "stocks.json").exists()
                stocks_daily()
                sp = OUT / "stocks.json"
                if sp.exists():
                    m = json.loads(sp.read_text(encoding="utf-8"))["meta"]
                    if first or not m.get("hist_done"):
                        # 과거 종가가 덜 찼으면 이번 실행에 남는 시간만큼 이어서 채운다(처음이면 넉넉히)
                        BUDGET = float(os.environ.get("BUDGET_MIN") or (290 if first else 45)) * 60
                        backfill()
            except Exception as e:  # noqa: BLE001
                log["errors"].append("주식시세: %s" % hide(e))
        if MODE not in ("probe", "restock"):
            write_latest()
    finally:
        log["finished"] = datetime.now(KST).isoformat(timespec="seconds")
        print(json.dumps(log, ensure_ascii=False, indent=1))
    if log["errors"] and MODE != "probe":
        print("오류가 있었음(받은 자료는 저장)", file=sys.stderr)


if __name__ == "__main__":
    main()
