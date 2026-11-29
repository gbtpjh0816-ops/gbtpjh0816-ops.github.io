"""국토교통부 부동산 실거래가(공공데이터포털 오픈API) → 대구·경북 32개 시군구 거래 자료 → data/rtms/

받는 자료(12종): 아파트 매매(상세)·전월세·분양권전매, 연립다세대 매매·전월세, 단독/다가구 매매·전월세,
               오피스텔 매매·전월세, 토지 매매, 상업업무용 매매, 공장·창고 등 매매
지역: 대구광역시 9개 구·군, 경상북도 22개 시군(포항은 남구·북구로 나뉘어 23개 코드) = 32개 조회 코드.
      군위군은 2023년 7월 대구로 편입되어 2023년 6월까지는 경북 코드(47720), 그 뒤는 대구 코드(27720)로 부른다.
기간(MODE):
  probe  유형마다 항목 이름·첫 자료 달·한 번에 받을 수 있는 줄 수·인증키 형식을 확인해 data/rtms/probe.json 에 남긴다.
  full   API가 내주는 가장 이른 달(probe.json 의 첫 달, 없으면 FIRST)부터 지난달까지. 이미 받은 시군구×달은 건너뛰므로
         한도·시간에 걸려 멈춰도 다시 돌리면 이어 받는다. 최근 달부터 거꾸로 받아, 중간에 멈춰도 32개 시군구가 같은 기간을 갖는다.
  update 최근 4개월(신고 기한 30일과 해제 신고를 반영해 다시 받음) + 아직 못 받은 예전 시군구×달을 BACKFILL 번까지.
저장: data/rtms/raw/<유형>/<연도>.csv.gz — 거래 한 건이 한 줄, 받은 항목을 고치지 않고 모두 둔다(사람을 알아볼 수 있는 항목은 원자료에 없음).
      data/rtms/raw/<유형>/_index.csv — 받기를 마친 시군구×달과 줄 수(이어 받기용).
      data/rtms/log/<유형>.json — 이번 실행 기록(호출 수, 오류, 멈춘 까닭).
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
    "rh": ("연립다세대 매매", "RTMSDataSvcRHTrade/getRTMSDataSvcRHTrade", "200601"),
    "rh_rent": ("연립다세대 전월세", "RTMSDataSvcRHRent/getRTMSDataSvcRHRent", "201101"),
    "sh": ("단독/다가구 매매", "RTMSDataSvcSHTrade/getRTMSDataSvcSHTrade", "200601"),
    "sh_rent": ("단독/다가구 전월세", "RTMSDataSvcSHRent/getRTMSDataSvcSHRent", "201101"),
    "offi": ("오피스텔 매매", "RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade", "200601"),
    "offi_rent": ("오피스텔 전월세", "RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent", "201101"),
    "land": ("토지 매매", "RTMSDataSvcLandTrade/getRTMSDataSvcLandTrade", "200601"),
    "nrg": ("상업업무용 매매", "RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade", "200601"),
    "indu": ("공장·창고 등 매매", "RTMSDataSvcInduTrade/getRTMSDataSvcInduTrade", "200601"),
}
# 법정동코드 앞 5자리(실거래가 조회 지역 코드)
SGG = {
    "27110": "대구 중구", "27140": "대구 동구", "27170": "대구 서구", "27200": "대구 남구", "27230": "대구 북구",
    "27260": "대구 수성구", "27290": "대구 달서구", "27710": "대구 달성군", "27720": "대구 군위군",
    "47111": "포항시 남구", "47113": "포항시 북구", "47130": "경주시", "47150": "김천시", "47170": "안동시", "47190": "구미시",
    "47210": "영주시", "47230": "영천시", "47250": "상주시", "47280": "문경시", "47290": "경산시", "47730": "의성군",
    "47750": "청송군", "47760": "영양군", "47770": "영덕군", "47820": "청도군", "47830": "고령군", "47840": "성주군",
    "47850": "칠곡군", "47900": "예천군", "47920": "봉화군", "47930": "울진군", "47940": "울릉군",
}
GUNWI_OLD, GUNWI_NEW, GUNWI_MOVE = "47720", "27720", "202307"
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


def code_for(sgg, ym):
    if sgg == GUNWI_NEW and ym < GUNWI_MOVE:
        return GUNWI_OLD
    return sgg


def last_month():
    # 이번 달 자료는 계약이 이어지는 중이라 지난달까지를 기본으로 하되, 이번 달도 받아 둔다(갱신 때 다시 받음)
    return NOW.strftime("%Y%m")


# ───────── 저장 ─────────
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
    with open(p, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["LAWD_CD", "DEAL_YMD", "rows", "total", "fetched"])
        for k in sorted(idx):
            r = idx[k]
            w.writerow([k[0], k[1], r["rows"], r["total"], r["fetched"]])


def read_year(t, y):
    p = tdir(t) / ("%s.csv.gz" % y)
    if not p.exists():
        return [], []
    with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
        rows = list(csv.reader(f))
    return (rows[0], rows[1:]) if rows else ([], [])


def write_year(t, y, head, rows):
    p = tdir(t) / ("%s.csv.gz" % y)
    p.parent.mkdir(parents=True, exist_ok=True)
    rows.sort()
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(head)
    w.writerows(rows)
    data = gzip.compress(buf.getvalue().encode("utf-8"), compresslevel=9, mtime=0)  # 내용이 같으면 같은 파일
    if p.exists() and p.read_bytes() == data:
        return
    tmp = p.with_suffix(".tmp")
    tmp.write_bytes(data)
    tmp.replace(p)


def migrate_old(t):
    """예전 형식(data/rtms/raw/<유형>.csv.gz 한 파일)이 있으면 연도별 파일로 나눈다."""
    old = RAW / (t + ".csv.gz")
    if not old.exists():
        return
    with gzip.open(old, "rt", encoding="utf-8", newline="") as f:
        rows = list(csv.reader(f))
    if rows:
        head, body = rows[0], rows[1:]
        by = {}
        for r in body:
            by.setdefault(r[1][:4], []).append(r)
        idx = read_index(t)
        for y, rs in by.items():
            write_year(t, y, head, rs)
            for r in rs:
                k = (r[0], r[1])
                e = idx.setdefault(k, {"rows": 0, "total": 0, "fetched": ""})
                e["rows"] = int(e["rows"]) + 1
                e["total"] = e["rows"]
        write_index(t, idx)
    old.unlink()


def flush(t, buf, idx, today, guard):
    """받은 시군구×달(buf: {(코드,달): (항목, total)})을 연도 파일에 반영한다. 같은 시군구×달의 예전 줄은 새 줄로 바꾼다."""
    if not buf:
        return []
    kept_old = []
    by_year = {}
    for (c, ym), v in buf.items():
        by_year.setdefault(ym[:4], {})[(c, ym)] = v
    for y, pairs in sorted(by_year.items()):
        head, rows = read_year(t, y)
        old_cols = head[2:] if head else []
        old_n = {}
        for r in rows:
            k = (r[0], r[1])
            if k in pairs:
                old_n[k] = old_n.get(k, 0) + 1
        # 안전장치: 갱신 때 다시 받은 달이 예전보다 크게 줄었으면(서버 일시 오류) 예전 줄을 그대로 둔다
        for k in list(pairs):
            n_old, n_new = old_n.get(k, 0), len(pairs[k][0])
            if guard and n_old >= 10 and n_new < n_old * 0.5:
                kept_old.append("%s %s 예전 %d건 → 새로 %d건(예전 것 유지)" % (k[0], k[1], n_old, n_new))
                del pairs[k]
        fields = set(old_cols)
        for items, _ in pairs.values():
            for it in items:
                fields.update(it)
        cols = sorted(fields)
        oi = {h: i for i, h in enumerate(head)}
        keep = [r for r in rows if (r[0], r[1]) not in pairs]
        if cols != old_cols:
            keep = [r[:2] + [r[oi[h]] if h in oi and oi[h] < len(r) else "" for h in cols] for r in keep]
        new = [[c, ym] + [it.get(h, "") for h in cols] for (c, ym), (items, _) in pairs.items() for it in items]
        if keep or new:
            write_year(t, y, HEAD + cols, keep + new)
        for (c, ym), (items, total) in pairs.items():
            idx[(c, ym)] = {"rows": len(items), "total": total, "fetched": today}
    write_index(t, idx)
    buf.clear()
    return kept_old


# ───────── 확인(probe) ─────────
def probe():
    global KEYQ
    out = {"run": NOW.isoformat(), "key_form": None, "types": {}, "gunwi": {}}
    forms = key_forms()
    for t, (nm, path, first0) in TYPES.items():
        if ONLY and t not in ONLY:
            continue
        rec = {"name": nm, "ok": False}
        tries = []
        for i, f in enumerate(forms if KEYQ is None else [KEYQ]):
            try:
                items, total = call(path, "47290", "202410", rows=5, keyq=f)
                KEYQ = f
                if out["key_form"] is None:
                    out["key_form"] = "비밀값을 그대로 씀(인코딩 키)" if f == KEY and "%" in KEY else "비밀값을 URL 인코딩해 씀(디코딩 키)" if f != KEY else "비밀값을 그대로 씀"
                rec.update(ok=True, total=total, fields=sorted(items[0]) if items else [], sample=items[0] if items else {})
                break
            except ApiError as e:
                tries.append("형식%d: %s" % (i + 1, e))
        if not rec["ok"]:
            rec["error"] = " / ".join(tries)[:400]
            rec["body"] = hide(LAST_BODY[0][:300].decode("utf-8", "replace"))
            if not out.get("diag"):  # 처음 실패한 유형에서 원인을 좁히는 시험 몇 가지(각 한 번)
                dg = {}
                for lab, kw in (("http 주소", {"base": BASE.replace("https://", "http://")}), ("기본 머리글", {"headers": {}}),
                                ("안내서 예시(11110·201512)", {"lawd": "11110", "ym": "201512"}), ("10줄", {"rows": 10})):
                    try:
                        it, tot = call(path, kw.get("lawd", "47290"), kw.get("ym", "202410"), rows=kw.get("rows", 5), keyq=forms[0],
                                       base=kw.get("base"), headers=kw.get("headers"), tries=1)
                        dg[lab] = "정상 %d건" % tot
                    except ApiError as e:
                        dg[lab] = str(e)[:160]
                # 원인 가르기: 키 문제면 가짜 키와 같은 답, 서비스 문제면 다른 서비스는 정상, 같은 키로 관세청은 되는지
                for lab, pth, kq in (("가짜 키", path, "INVALIDKEYTEST0000"), ("아파트 매매(상세 아님)", "RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade", forms[0]),
                                     ("공장·창고 매매", "RTMSDataSvcInduTrade/getRTMSDataSvcInduTrade", forms[0])):
                    try:
                        it, tot = call(pth, "47290", "202410", rows=5, keyq=kq, tries=1)
                        dg[lab] = "정상 %d건" % tot
                    except ApiError as e:
                        dg[lab] = str(e)[:160] + " | " + hide(LAST_BODY[0][:160].decode("utf-8", "replace")).replace("\n", " ")
                try:
                    st_, x = http("https://apis.data.go.kr/1220000/sidoitemtrade/getSidoitemtradeList?serviceKey=%s&strtYymm=202401&endYymm=202401&sidoCd=47&numOfRows=1&pageNo=1" % forms[0], tries=1)
                    dg["같은 키로 관세청"] = "HTTP %s %s" % (st_, hide(x[:160].decode("utf-8", "replace")).replace("\n", " "))
                except ApiError as e:
                    dg["같은 키로 관세청"] = str(e)[:160]
                out["diag"] = dg
                print("진단", dg)
            out["types"][t] = rec
            print(t, "실패", rec["error"])
            continue
        # 첫 자료 달: 큰 지역 세 곳에서 해마다 1월을 보고, 처음 나온 해의 앞해를 달마다 본다
        firsts = []
        for lawd in ("27290", "47190", "47290"):
            fy = None
            for y in range(2005, NOW.year + 1):
                try:
                    it, tot = call(path, lawd, "%d01" % y, rows=1)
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
                    it, tot = call(path, lawd, ym, rows=1)
                except ApiError:
                    continue
                if tot > 0:
                    fm = ym
                    break
            firsts.append(fm)
        rec["first"] = min(firsts) if firsts else None
        # 한 번에 받을 수 있는 줄 수: 많이 달라고 해서 실제로 몇 줄 오는지
        try:
            it, tot = call(path, "27290", "202104", rows=5000)
            rec["page_test"] = {"asked": 5000, "got": len(it), "total": tot}
        except ApiError as e:
            rec["page_test"] = {"error": str(e)[:120]}
        out["types"][t] = rec
        print(t, nm, "첫 달", rec["first"], "항목", len(rec["fields"]), "쪽 시험", rec["page_test"])
    # 군위군: 편입 전 달을 옛 코드·새 코드 중 어디서 주는지
    if KEYQ:
        for code in (GUNWI_OLD, GUNWI_NEW):
            for ym in ("202001", "202305", "202401"):
                try:
                    it, tot = call(TYPES["land"][1], code, ym, rows=1)
                    out["gunwi"]["%s_%s" % (code, ym)] = tot
                except ApiError as e:
                    out["gunwi"]["%s_%s" % (code, ym)] = str(e)[:80]
    json.dump(out, open(ROOT / "probe.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)


def pick_key(path):
    """이번 실행에 쓸 인증키 형식을 고른다(한두 번 호출)."""
    global KEYQ
    errs = []
    for f in key_forms():
        try:
            call(path, "47290", "202410", rows=1, keyq=f)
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
    today = NOW.strftime("%Y-%m-%d")
    lm = last_month()
    first = (probe_info.get(t) or {}).get("first") or first0
    first = min(first, first0) if first0 else first
    pt = (probe_info.get(t) or {}).get("page_test") or {}
    rows = 5000 if (pt.get("got") or 0) > ROWS else ROWS  # 서버가 1,000줄 넘게 한 번에 주면 호출 수를 줄인다
    log = {"type": t, "name": nm, "mode": MODE, "run": NOW.isoformat(), "first": first, "last": lm, "page_rows": rows,
           "calls": 0, "pairs_done": 0, "rows_new": 0, "errors": [], "stopped": None}
    migrate_old(t)
    idx = read_index(t)
    every = [(code_for(s, ym), ym) for ym in reversed(months_between(first, lm)) for s in SGG]
    recent = set(months_between((NOW.replace(day=1) - timedelta(days=95)).strftime("%Y%m"), lm))
    if MODE == "full":
        todo = [p for p in every if p not in idx]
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
        if len(buf) >= 96:  # 세 달치(32×3)마다 저장
            log.setdefault("kept_old", []).extend(flush(t, buf, idx, today, MODE != "full"))
        if n % 320 == 0:
            print(t, "진행", n, "/", len(todo), "호출", log["calls"], "새 줄", log["rows_new"], flush=True)
    log.setdefault("kept_old", []).extend(flush(t, buf, idx, today, MODE != "full"))
    done = sum(1 for p in every if p in idx)
    log["coverage"] = {"done": done, "all": len(every), "complete": done == len(every)}
    log["errors"] = log["errors"][:40]
    log["finished"] = datetime.now(KST).isoformat()
    return log


def main():
    if not KEY:
        sys.exit("DATA_GO_KR_KEY is empty")
    ROOT.mkdir(parents=True, exist_ok=True)
    if MODE == "probe":
        probe()
        return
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
