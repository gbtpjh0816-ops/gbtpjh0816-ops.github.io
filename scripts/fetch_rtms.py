"""국토교통부 부동산 실거래가(공공데이터포털 오픈API) → 전국 시군구 거래 자료 → data/rtms/raw/(작업 중) · GitHub Release "rtms-raw"(보관)

받는 자료(12종): 아파트 매매(상세)·전월세·분양권전매, 연립다세대 매매·전월세, 단독/다가구 매매·전월세,
               오피스텔 매매·전월세, 토지 매매, 상업업무용 매매, 공장·창고 등 매매
지역: 전국 시군구 조회 코드(LAWD_CD, 법정동코드 앞 5자리) 전부 — data/rtms/sgg_codes.json(scripts/rtms_codes.py, 국토교통부 전국 법정동 파일)의
      leaf 코드(구가 있는 시는 구 코드). 시도·시군구 코드가 바뀐 곳(강원·전북 특별자치도, 대구 군위군, 세종, 인천 미추홀구,
      2026년 7월 전남광주통합특별시·인천 행정체제 개편)은 바뀌기 전 달을 예전 코드로도 부른다(probe 결과에 따라 예전/새 코드/둘 다).
기간(MODE):
  probe  유형마다 항목 이름·첫 자료 달·한 번에 받을 수 있는 줄 수, 예전·새 지역 코드 시험, 연립다세대 매매 새 주소(RHTrade2) → data/rtms/probe.json
  full   가장 최근 달부터 거꾸로, 유형마다 공개 첫 달(아파트 매매 2006년 1월 …)까지. 이미 받은 시군구×달은 건너뛰고(이어 받기),
         최근 4개월은 받은 지 7일이 지났으면 다시 받는다. 하루 한도(결과코드 22)·시간 한도에 걸리면 받은 데까지 저장하고 멈춘다.
  update 최근 4개월(신고 기한 30일과 해제 신고 반영) + 아직 못 받은 예전 시군구×달 BACKFILL 개.
저장(작업 중): data/rtms/raw/<유형>/<연도>_<시도 2자리>.csv.gz — 거래 한 건이 한 줄, 받은 항목을 고치지 않고 모두 둔다(맨 앞에 조회 코드·계약 연월).
      data/rtms/raw/<유형>/_index.csv — 받기를 마친 조회 코드×달과 줄 수(이어 받기용). data/rtms/log/<유형>.json — 실행 기록.
      보관은 scripts/rtms_release.py 가 Release 자산(<유형>_<연도>.csv.gz, 20MB가 넘는 해는 <유형>_<연도>_<시도>.csv.gz)으로 올리고 내린다.
인증키: 환경변수 DATA_GO_KR_KEY(GitHub 저장소 비밀값). 키는 화면·기록에 남기지 않는다.
결과코드(공공데이터포털): 00·000 정상, 03 자료 없음(0건으로 처리), 04 HTTP 오류, 05 시간 초과, 20 접근 거부, 22 하루 한도 초과,
      23 초당 한도 초과(잠시 쉬고 다시), 30 등록되지 않은 키, 31 기한 만료, 32 등록되지 않은 IP.
"""
import csv
import gzip
import io
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
from pathlib import Path

KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
MODE = os.environ.get("MODE", "update").strip() or "update"
ONLY = [x for x in os.environ.get("TYPES", "").replace(",", " ").split() if x]
BUDGET_MIN = float(os.environ.get("BUDGET_MIN", "330"))      # 이 시간(분)이 지나면 저장하고 멈춘다
MAX_CALLS = int(os.environ.get("MAX_CALLS", "9700"))         # 유형마다 하루 호출 한도(개발 계정 10,000) 안에서
BACKFILL = int(os.environ.get("BACKFILL", "1500"))           # update 때 덤으로 채울 예전 시군구×달 수
ROOT = Path(__file__).resolve().parent.parent / "data" / "rtms"
RAW = ROOT / "raw"
LOG = ROOT / "log"
KST = timezone(timedelta(hours=9))
NOW = datetime.now(KST)
T0 = time.time()
UA = {"User-Agent": "Mozilla/5.0 (public data fetch)"}
BASE = "https://apis.data.go.kr/1613000/"
ROWS = 1000

# 유형 코드 → (이름, 서비스 경로, 첫 달 기본값). 공개 범위(국토교통부 실거래가 공개시스템 안내): 매매 2006년 1월~,
# 분양/입주권 2007년 6월 29일 이후 계약분, 전월세 2011년 1월~(확정일자 자료, 2021년 6월부터 임대차 신고 자료)
TYPES = {
    "apt": ("아파트 매매", "RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev", "200601"),
    "apt_rent": ("아파트 전월세", "RTMSDataSvcAptRent/getRTMSDataSvcAptRent", "201101"),
    "apt_silv": ("아파트 분양권전매", "RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade", "200706"),
    "rh": ("연립다세대 매매", "RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2", "200601"),
    "rh_rent": ("연립다세대 전월세", "RTMSDataSvcRHRent/getRTMSDataSvcRHRent", "201101"),
    "sh": ("단독/다가구 매매", "RTMSDataSvcSHTrade/getRTMSDataSvcSHTrade", "200601"),
    "sh_rent": ("단독/다가구 전월세", "RTMSDataSvcSHRent/getRTMSDataSvcSHRent", "201101"),
    "offi": ("오피스텔 매매", "RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade", "200601"),
    "offi_rent": ("오피스텔 전월세", "RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent", "201101"),
    "land": ("토지 매매", "RTMSDataSvcLandTrade/getRTMSDataSvcLandTrade", "200601"),
    "nrg": ("상업업무용 매매", "RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade", "200601"),
    "indu": ("공장·창고 등 매매", "RTMSDataSvcInduTrade/getRTMSDataSvcInduTrade", "200601"),
}
# 국토교통부 공지(2026년 10월 20일): 연립다세대 매매는 RTMSDataSvcRHTrade2 로 바뀜(예전 주소는 2027년 1월 18일 무렵까지 함께 운영).
# 새 주소가 응답하지 않으면 예전 주소로 받는다(probe.json 의 rh_path).
PATH_ALT = {"rh": "RTMSDataSvcRHTrade/getRTMSDataSvcRHTrade"}
CODES_P = Path(__file__).resolve().parent.parent / "data" / "rtms" / "sgg_codes.json"


def load_codes():
    """조회 코드표: {leaf 코드: (시도 이름, 시군구 이름)}, 예전 코드 {예전: {until, to}}."""
    try:
        d = json.loads(CODES_P.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}, {}
    sido = d.get("sido") or {}
    leaves = {c: (sido.get(x["sido"], ""), x["name"]) for c, x in (d.get("sgg") or {}).items() if x.get("leaf")}
    return leaves, d.get("old") or {}


SGG, OLD = load_codes()
# 예전 코드 묶음(시험은 묶음마다 한 곳씩): 이름, 예전 코드에 들어 있는 앞자리
OLD_GROUPS = [("강원", "42"), ("전북", "45"), ("군위", "47720"), ("세종", "44730"), ("미추홀", "28170"), ("광주", "29"), ("전남", "46"),
              ("인천 중구·동구", "2811"), ("인천 동구", "28140"), ("인천 서구", "28260"), ("부천", "4119"), ("화성", "41590"), ("창원", "48120"),
              ("마산", "48160"), ("진해", "48190"), ("여주", "41730"), ("당진", "44830"), ("청원", "43710"), ("제주", "507")]


def old_group(oc):
    best = None
    for nm, pre in OLD_GROUPS:
        if oc.startswith(pre) and (best is None or len(pre) > len(best[1])):
            best = (nm, pre)
    return best[0] if best else oc


def policy():
    """probe.json 의 예전·새 코드 시험 결과 → 묶음별 방침(old|new|both). 모르면 둘 다 부른다(같은 거래가 겹치면 집계에서 하나만 씀)."""
    try:
        cg = json.loads((ROOT / "probe.json").read_text(encoding="utf-8")).get("codes") or {}
    except (OSError, ValueError):
        cg = {}
    return {g: (v.get("policy") or "both") for g, v in cg.items()}


POL = {}


def calls_for(ym):
    """그 달에 부를 조회 코드(중복 없이, 정렬). 바뀐 달(until)은 예전·새 코드를 둘 다 부른다(겹친 거래는 집계 때 하나만 씀)."""
    out = set()
    for c in SGG:
        olds = [oc for oc, o in OLD.items() if c in o.get("to", []) and ym <= o.get("until", "")]
        if not olds:
            out.add(c)
            continue
        for oc in olds:
            p = "both" if ym == OLD[oc].get("until") else POL.get(old_group(oc), "both")
            if p in ("old", "both"):
                out.add(oc)
            if p in ("new", "both"):
                out.add(c)
    return sorted(out)


HEAD = ["LAWD_CD", "DEAL_YMD"]
FATAL_CODES = ("20", "22", "30", "31", "32", "33")


class ApiError(Exception):
    def __init__(self, code, msg):
        super().__init__("결과코드 %s %s" % (code, msg))
        self.code, self.msg = code, msg


def hide(s):
    s = str(s)
    for k in {KEY, urllib.parse.quote(KEY, safe=""), urllib.parse.quote(urllib.parse.unquote(KEY), safe="")}:
        if k:
            s = s.replace(k, "***")
    return s


def key_forms():
    """비밀값이 '인코딩' 키(%가 들어 있음)인지 '디코딩' 키인지 모르므로 두 형식을 차례로 쓴다."""
    out = []
    for f in ((KEY if "%" in KEY else urllib.parse.quote(KEY, safe="")), urllib.parse.quote(urllib.parse.unquote(KEY), safe=""), KEY):
        if f not in out:
            out.append(f)
    return out


KEYQ = None


LAST_BODY = [b""]


def http(url, tries=4, timeout=60, headers=None):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA if headers is None else headers), timeout=timeout) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            body = b""
            try:
                body = e.read()[:400]
            except Exception:  # noqa: BLE001
                pass
            last = "HTTP %s %s" % (e.code, body.decode("utf-8", "replace").replace("\n", " ")[:200])
            if e.code in (401, 403) and i >= 1:  # 키·권한 문제는 오래 기다려도 같다
                break
        except Exception as e:  # noqa: BLE001  잠시 뒤 다시
            last = str(e)[:200]
        time.sleep(2 + 3 * i)
    raise ApiError("HTTP", hide(last))


def call(path, lawd, ym, page=1, rows=ROWS, keyq=None, base=None, headers=None, tries=4):
    q = "serviceKey=%s&LAWD_CD=%s&DEAL_YMD=%s&pageNo=%d&numOfRows=%d" % (keyq or KEYQ, lawd, ym, page, rows)
    for attempt in range(tries):
        status, x = http((base or BASE) + path + "?" + q, headers=headers)
        LAST_BODY[0] = x
        try:
            root = ET.fromstring(x)
        except ET.ParseError:
            raise ApiError("XML", hide(x[:200].decode("utf-8", "replace")))
        code = (root.findtext(".//resultCode") or root.findtext(".//returnReasonCode") or "").strip()
        msg = (root.findtext(".//resultMsg") or root.findtext(".//returnAuthMsg") or root.findtext(".//errMsg") or "").strip()
        if code in ("00", "000", "") or code == "03":
            items = [{ch.tag: (ch.text or "").strip() for ch in it} for it in root.iter("item")]
            total = int((root.findtext(".//totalCount") or "0").strip() or 0) if code != "03" else 0
            return items, max(total, len(items) if page == 1 else 0)
        if code in ("23", "05", "01", "04") and attempt < tries - 1:  # 초당 한도·시간 초과·일시 오류는 쉬었다 다시
            time.sleep(3 + 4 * attempt)
            continue
        raise ApiError(code, hide(msg))
    raise ApiError("?", "반복 실패")


def fetch_pair(path, lawd, ym, budget, rows=ROWS):
    """한 시군구×달을 모두 받는다. 돌려주는 것: (항목 목록, totalCount, 호출 수)."""
    items, total = call(path, lawd, ym, 1, rows)
    calls = 1
    size = rows
    if total > len(items) and len(items) < rows:  # 서버가 한 번에 주는 줄 수를 줄였으면 그 크기로 나눠 받는다
        size = max(1, len(items))
    page = 1
    while len(items) < total:
        if calls >= budget:
            raise ApiError("BUDGET", "호출 한도")
        page += 1
        more, _ = call(path, lawd, ym, page, size)
        calls += 1
        if not more:
            break
        items.extend(more)
    return items, total, calls


def months_between(a, b):
    y, m = int(a[:4]), int(a[4:])
    out = []
    while (y, m) <= (int(b[:4]), int(b[4:])):
        out.append("%d%02d" % (y, m))
        m += 1
        if m == 13:
            y, m = y + 1, 1
    return out


def last_month():
    # 이번 달 자료는 계약이 이어지는 중이지만 받아 둔다(갱신 때 다시 받음)
    return NOW.strftime("%Y%m")


# ───────── 저장: 유형마다 연도×시도 조각 ─────────
def tdir(t):
    return RAW / t


def read_index(t):
    p = tdir(t) / "_index.csv"
    out = {}
    if p.exists():
        with open(p, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                out[(r["LAWD_CD"], r["DEAL_YMD"])] = r
    return out


def write_index(t, idx):
    p = tdir(t) / "_index.csv"
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["LAWD_CD", "DEAL_YMD", "rows", "total", "fetched"])
        for k in sorted(idx):
            r = idx[k]
            w.writerow([k[0], k[1], r["rows"], r["total"], r["fetched"]])
    tmp.replace(p)


def part_path(t, y, sd):
    return tdir(t) / ("%s_%s.csv.gz" % (y, sd))


def gz_writer(p):
    return io.TextIOWrapper(gzip.GzipFile(p, "wb", compresslevel=6, mtime=0), encoding="utf-8", newline="")


def rewrite_part(t, y, sd, pairs):
    """한 조각(연도×시도) 파일을 흘려 읽으며 다시 받은 시군구×달의 예전 줄을 빼고, 새 줄을 정렬해 붙인다(메모리는 새 줄만큼만)."""
    p = part_path(t, y, sd)
    p.parent.mkdir(parents=True, exist_ok=True)
    fields = set()
    for items, _ in pairs.values():
        for it in items:
            fields.update(it)
    old_head = []
    if p.exists():
        with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
            old_head = next(csv.reader(f), []) or []
    cols = sorted(set(old_head[2:]) | fields)
    new = sorted([c, ym] + [it.get(h, "") for h in cols] for (c, ym), (items, _) in pairs.items() for it in items)
    tmp = p.with_name(p.name + ".tmp")
    n = 0
    with gz_writer(tmp) as out:
        w = csv.writer(out, lineterminator="\n")
        w.writerow(HEAD + cols)
        if old_head:
            oi = {h: k for k, h in enumerate(old_head)}
            same = old_head[2:] == cols
            with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
                r = csv.reader(f)
                next(r, None)
                for row in r:
                    if (row[0], row[1]) in pairs:
                        continue
                    w.writerow(row if same else row[:2] + [row[oi[h]] if h in oi and oi[h] < len(row) else "" for h in cols])
                    n += 1
        w.writerows(new)
        n += len(new)
    if n == 0:
        tmp.unlink()
        if p.exists():
            p.unlink()
        return
    if p.exists() and p.read_bytes() == tmp.read_bytes():
        tmp.unlink()
        return
    tmp.replace(p)


def count_part(t, y, sd, keys):
    """조각 파일에 있는 시군구×달별 줄 수(갱신 안전장치용)."""
    p = part_path(t, y, sd)
    out = {}
    if p.exists():
        with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
            r = csv.reader(f)
            next(r, None)
            for row in r:
                k = (row[0], row[1])
                if k in keys:
                    out[k] = out.get(k, 0) + 1
    return out


def migrate_old(t):
    """예전 형식(대구·경북 시절 data/rtms/raw/<유형>.csv.gz 또는 <유형>/<연도>.csv.gz)을 연도×시도 조각으로 옮긴다."""
    srcs = [RAW / (t + ".csv.gz")]
    if tdir(t).exists():
        srcs += sorted(tdir(t).glob("[0-9][0-9][0-9][0-9].csv.gz"))
    for src in srcs:
        if not src.exists():
            continue
        with gzip.open(src, "rt", encoding="utf-8", newline="") as f:
            rows = list(csv.reader(f))
        if rows:
            head, body = rows[0], rows[1:]
            by = {}
            for r in body:
                by.setdefault((r[1][:4], r[0][:2]), {}).setdefault((r[0], r[1]), []).append(dict(zip(head[2:], r[2:])))
            for (y, sd), pairs in by.items():
                rewrite_part(t, y, sd, {k: (v, len(v)) for k, v in pairs.items()})
        src.unlink()


def flush(t, buf, idx, today, guard):
    """받은 시군구×달(buf: {(코드,달): (항목, total)})을 조각 파일에 반영한다. 같은 시군구×달의 예전 줄은 새 줄로 바꾼다."""
    if not buf:
        return []
    kept_old = []
    by_part = {}
    for (c, ym), v in buf.items():
        by_part.setdefault((ym[:4], c[:2]), {})[(c, ym)] = v
    for (y, sd), pairs in sorted(by_part.items()):
        if guard:  # 안전장치: 다시 받은 달이 예전보다 크게 줄었으면(서버 일시 오류) 예전 줄을 그대로 둔다
            old_n = count_part(t, y, sd, set(pairs))
            for k in list(pairs):
                n_old, n_new = old_n.get(k, 0), len(pairs[k][0])
                if n_old >= 10 and n_new < n_old * 0.5:
                    kept_old.append("%s %s 예전 %d건 → 새로 %d건(예전 것 유지)" % (k[0], k[1], n_old, n_new))
                    del pairs[k]
        if pairs:
            rewrite_part(t, y, sd, pairs)
        for (c, ym), (items, total) in pairs.items():
            idx[(c, ym)] = {"rows": len(items), "total": total, "fetched": today}
    write_index(t, idx)
    buf.clear()
    return kept_old


# ───────── 확인(probe) ─────────
def ym_add(ym, k):
    m = int(ym[:4]) * 12 + int(ym[4:]) - 1 + k
    return "%d%02d" % (m // 12, m % 12 + 1)


def probe():
    global KEYQ
    out = {"run": NOW.isoformat(), "key_form": None, "types": {}, "codes": {}, "sgg": len(SGG)}
    forms = key_forms()
    big = [c for c in ("11680", "41135", "26350") if c in SGG] or sorted(SGG)[:3]  # 서울 강남구·성남 분당구·부산 해운대구
    for t, (nm, path, first0) in TYPES.items():
        if ONLY and t not in ONLY:
            continue
        rec = {"name": nm, "ok": False, "path": path}
        tries = []
        paths = [path] + ([PATH_ALT[t]] if t in PATH_ALT else [])
        for pth in paths:
            for i, f in enumerate(forms if KEYQ is None else [KEYQ]):
                try:
                    items, total = call(pth, big[0], "202410", rows=5, keyq=f)
                    KEYQ = f
                    if out["key_form"] is None:
                        out["key_form"] = "비밀값을 그대로 씀(인코딩 키)" if f == KEY and "%" in KEY else "비밀값을 URL 인코딩해 씀(디코딩 키)" if f != KEY else "비밀값을 그대로 씀"
                    rec.update(ok=True, path=pth, total=total, fields=sorted(items[0]) if items else [], sample=items[0] if items else {})
                    break
                except ApiError as e:
                    tries.append("%s 형식%d: %s" % (pth.split("/")[0], i + 1, e))
            if rec["ok"]:
                break
        if t in PATH_ALT:  # 새·예전 주소가 같은 자료를 주는지
            rec["alt"] = {}
            for pth in paths:
                try:
                    it, tot = call(pth, big[0], "202410", rows=1, keyq=KEYQ or forms[0], tries=1)
                    rec["alt"][pth.split("/")[0]] = tot
                except ApiError as e:
                    rec["alt"][pth.split("/")[0]] = str(e)[:80]
        if not rec["ok"]:
            rec["error"] = " / ".join(tries)[:400]
            rec["body"] = hide(LAST_BODY[0][:300].decode("utf-8", "replace"))
            out["types"][t] = rec
            print(t, "실패", rec["error"])
            continue
        # 첫 자료 달: 큰 지역에서 해마다 1월을 보고, 처음 나온 해의 앞해를 달마다 본다
        firsts = []
        for lawd in big:
            fy = None
            for y in range(2005, NOW.year + 1):
                try:
                    it, tot = call(rec["path"], lawd, "%d01" % y, rows=1)
                except ApiError:
                    continue
                if tot > 0:
                    fy = y
                    break
            if fy is None:
                continue
            fm = "%d01" % fy
            for m in range(1, 13):
                ym = "%d%02d" % (fy - 1, m)
                try:
                    it, tot = call(rec["path"], lawd, ym, rows=1)
                except ApiError:
                    continue
                if tot > 0:
                    fm = ym
                    break
            firsts.append(fm)
        rec["first"] = min(firsts) if firsts else None
        try:  # 한 번에 받을 수 있는 줄 수: 많이 달라고 해서 실제로 몇 줄 오는지
            it, tot = call(rec["path"], big[0], "202104", rows=5000)
            rec["page_test"] = {"asked": 5000, "got": len(it), "total": tot}
        except ApiError as e:
            rec["page_test"] = {"error": str(e)[:120]}
        out["types"][t] = rec
        print(t, nm, "첫 달", rec["first"], "항목", len(rec["fields"]), "쪽 시험", rec["page_test"], flush=True)
    # 예전·새 지역 코드: 묶음마다 한 곳, 바뀌기 전 달과 뒤 달
    if KEYQ:
        lp = TYPES["apt"][1]
        for g, pre in OLD_GROUPS:
            cand = sorted(oc for oc in OLD if old_group(oc) == g)
            if not cand:
                continue
            oc = cand[0]
            o = OLD[oc]
            nc = (o.get("to") or [""])[0]
            u = o.get("until", "")
            if not nc or len(u) != 6:
                continue
            before, after = ym_add(u, -6), ym_add(u, 1)
            tests = {}
            for code in (oc, nc):
                for ym in (before, after):
                    if ym > NOW.strftime("%Y%m"):
                        continue
                    try:
                        it, tot = call(lp, code, ym, rows=1000)
                        tests["%s_%s" % (code, ym)] = tot
                    except ApiError as e:
                        tests["%s_%s" % (code, ym)] = str(e)[:80]
            ob, nb = tests.get("%s_%s" % (oc, before)), tests.get("%s_%s" % (nc, before))
            pol = "both"
            if isinstance(ob, int) and isinstance(nb, int):
                if nb == 0 and ob > 0:
                    pol = "old"
                elif ob == 0 and nb > 0:
                    pol = "new"
                elif ob > 0 and nb > 0 and len(o.get("to") or []) == 1 and ob == nb:
                    pol = "new"  # 새 코드로 예전 달도 같은 건수를 줌
            out["codes"][g] = {"old": oc, "new": nc, "until": u, "tests": tests, "policy": pol}
            print("코드", g, out["codes"][g], flush=True)
    json.dump(out, open(ROOT / "probe.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)


def pick_key(path):
    """이번 실행에 쓸 인증키 형식을 고른다(한두 번 호출)."""
    global KEYQ
    errs = []
    for f in key_forms():
        try:
            call(path, "11680" if "11680" in SGG else sorted(SGG)[0], "202410", rows=1, keyq=f)
            KEYQ = f
            return None
        except ApiError as e:
            errs.append(str(e))
            if e.code == "22":
                break
    return " / ".join(errs)[:300]


# ───────── 받기(full·update) ─────────
def run_type(t, probe_info):
    nm, path, first0 = TYPES[t]
    pi = probe_info.get(t) or {}
    if pi.get("ok") and pi.get("path"):
        path = pi["path"]  # 확인 때 응답한 주소(연립다세대 매매 새·예전 주소)
    today = NOW.strftime("%Y-%m-%d")
    lm = last_month()
    first = pi.get("first") or first0
    first = min(first, first0) if first0 else first
    pt = pi.get("page_test") or {}
    rows = 5000 if (pt.get("got") or 0) > ROWS else ROWS  # 서버가 1,000줄 넘게 한 번에 주면 호출 수를 줄인다
    log = {"type": t, "name": nm, "mode": MODE, "run": NOW.isoformat(), "first": first, "last": lm, "page_rows": rows, "sgg": len(SGG),
           "calls": 0, "pairs_done": 0, "rows_new": 0, "errors": [], "stopped": None}
    migrate_old(t)
    idx = read_index(t)
    every = [(c, ym) for ym in reversed(months_between(first, lm)) for c in calls_for(ym)]  # 최근 달부터
    recent = set(months_between((NOW.replace(day=1) - timedelta(days=95)).strftime("%Y%m"), lm))
    stale = (NOW - timedelta(days=6)).strftime("%Y-%m-%d")
    if MODE == "full":  # 최근 4개월은 받은 지 7일이 지났으면 다시, 그다음 못 받은 달(최근 달부터)
        todo = [p for p in every if p[1] in recent and (p not in idx or (idx[p].get("fetched") or "") < stale)]
        todo += [p for p in every if p[1] not in recent and p not in idx]
    else:  # update: 최근 4개월은 모두 다시, 그 밖에 빠진 예전 달은 BACKFILL 만큼
        todo = [p for p in every if p[1] in recent]
        miss = [p for p in every if p[1] not in recent and p not in idx]
        todo += miss[:BACKFILL]
    log["pairs_todo"] = len(todo)
    log["pairs_all"] = len(every)
    err = pick_key(path) if KEYQ is None else None
    log["calls"] += 1 if KEYQ else len(key_forms())
    if KEYQ is None:
        log["stopped"] = "인증키 확인 실패: " + (err or "")
        return log
    buf = {}
    fails_in_row = 0
    per_flush = max(96, len(SGG) * 2)
    for n, (c, ym) in enumerate(todo):
        if (time.time() - T0) / 60 > BUDGET_MIN:
            log["stopped"] = "시간 한도(%d분)" % BUDGET_MIN
            break
        if log["calls"] >= MAX_CALLS:
            log["stopped"] = "호출 한도(%d번)" % MAX_CALLS
            break
        try:
            items, total, k = fetch_pair(path, c, ym, MAX_CALLS - log["calls"], rows)
            log["calls"] += k
            buf[(c, ym)] = (items, total)
            log["rows_new"] += len(items)
            log["pairs_done"] += 1
            fails_in_row = 0
        except ApiError as e:
            log["calls"] += 1
            log["errors"].append("%s %s %s" % (c, ym, e))
            if e.code in FATAL_CODES or e.code == "BUDGET":
                log["stopped"] = "결과코드 %s(%s) — 다음 실행 때 이어 받음" % (e.code, e.msg)
                break
            fails_in_row += 1
            if fails_in_row >= 30:
                log["stopped"] = "연속 30번 실패 — 다음 실행 때 이어 받음"
                break
        if len(buf) >= per_flush:  # 두 달치(전국 시군구×2)마다 저장
            log.setdefault("kept_old", []).extend(flush(t, buf, idx, today, MODE != "full"))
        if n % 500 == 0:
            print(t, "진행", n, "/", len(todo), "호출", log["calls"], "새 줄", log["rows_new"], flush=True)
    log.setdefault("kept_old", []).extend(flush(t, buf, idx, today, MODE != "full"))
    done = sum(1 for p in every if p in idx)
    log["coverage"] = {"done": done, "all": len(every), "complete": done == len(every)}
    log["errors"] = log["errors"][:40]
    log["finished"] = datetime.now(KST).isoformat()
    return log


def main():
    global POL
    if not KEY:
        sys.exit("DATA_GO_KR_KEY is empty")
    if not SGG:
        sys.exit("data/rtms/sgg_codes.json 이 없음(scripts/rtms_codes.py 를 먼저 실행)")
    ROOT.mkdir(parents=True, exist_ok=True)
    if MODE == "probe":
        probe()
        return
    POL = policy()
    try:
        pinfo = json.load(open(ROOT / "probe.json", encoding="utf-8")).get("types", {})
    except (OSError, ValueError):
        pinfo = {}
    LOG.mkdir(parents=True, exist_ok=True)
    for t in TYPES:
        if ONLY and t not in ONLY:
            continue
        lg = run_type(t, pinfo)
        (LOG / (t + ".json")).write_text(json.dumps(lg, ensure_ascii=False, indent=1), encoding="utf-8")
        print(t, lg["name"], "호출", lg["calls"], "받은 시군구×달", lg["pairs_done"], "/", lg.get("pairs_todo"),
              "새 줄", lg["rows_new"], "멈춤:", lg["stopped"] or "없음", "오류", len(lg["errors"]), flush=True)
        for e in lg["errors"][:5]:
            print("  ", e)


if __name__ == "__main__":
    main()
