"""국토교통부 부동산 실거래가(공공데이터포털 오픈API) → 경북·대구 시군구 거래 자료 → data/rtms/

받는 자료(12종): 아파트 매매(상세)·전월세·분양권, 연립다세대 매매·전월세, 단독/다가구 매매·전월세,
               오피스텔 매매·전월세, 토지 매매, 상업업무용 매매, 공장·창고 등 매매
지역: 대구광역시 9개 구·군, 경상북도 22개 시군(포항은 남구·북구로 나뉘어 23개 코드)
기간: MODE=full 이면 2024년 1월부터, MODE=update 이면 최근 4개월(신고 기한 30일과 해제 신고를 반영해 다시 받음)
      MODE=probe 이면 유형마다 1번만 불러 항목 이름을 data/rtms/probe.json 에 남긴다.
저장: data/rtms/raw/<유형>.csv.gz — 거래 한 건이 한 줄. 사람을 알아볼 수 있는 항목은 원자료에 없고, 받은 값을 고치지 않는다.
인증키: 환경변수 DATA_GO_KR_KEY(GitHub 저장소 비밀값). 키는 기록에 남기지 않는다.
"""
import csv
import gzip
import io
import json
import os
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
from pathlib import Path

KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
MODE = os.environ.get("MODE", "update").strip() or "update"
ONLY = [x for x in os.environ.get("TYPES", "").split() if x]
ROOT = Path(__file__).resolve().parent.parent / "data" / "rtms"
RAW = ROOT / "raw"
KST = timezone(timedelta(hours=9))
NOW = datetime.now(KST)
UA = {"User-Agent": "Mozilla/5.0 (gbstatistics.kr public data fetch)"}
BASE = "https://apis.data.go.kr/1613000/"
FATAL = ("결과코드 20", "결과코드 22", "결과코드 30", "결과코드 31", "결과코드 32", "SERVICE_KEY", "LIMITED", "ACCESS_DENIED")

# 유형 코드 → (이름, 서비스 경로)
TYPES = {
    "apt": ("아파트 매매", "RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev"),
    "apt_rent": ("아파트 전월세", "RTMSDataSvcAptRent/getRTMSDataSvcAptRent"),
    "apt_silv": ("아파트 분양권전매", "RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade"),
    "rh": ("연립다세대 매매", "RTMSDataSvcRHTrade/getRTMSDataSvcRHTrade"),
    "rh_rent": ("연립다세대 전월세", "RTMSDataSvcRHRent/getRTMSDataSvcRHRent"),
    "sh": ("단독/다가구 매매", "RTMSDataSvcSHTrade/getRTMSDataSvcSHTrade"),
    "sh_rent": ("단독/다가구 전월세", "RTMSDataSvcSHRent/getRTMSDataSvcSHRent"),
    "offi": ("오피스텔 매매", "RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade"),
    "offi_rent": ("오피스텔 전월세", "RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent"),
    "land": ("토지 매매", "RTMSDataSvcLandTrade/getRTMSDataSvcLandTrade"),
    "nrg": ("상업업무용 매매", "RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade"),
    "indu": ("공장·창고 등 매매", "RTMSDataSvcInduTrade/getRTMSDataSvcInduTrade"),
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


def http(url, tries=4, timeout=60):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception as e:  # 잠시 뒤 다시
            last = e
            time.sleep(2 + 3 * i)
    raise RuntimeError(str(last)[:200].replace(KEY, "***") if KEY else str(last)[:200])


def call(path, lawd, ym, page=1, rows=1000):
    q = "serviceKey=%s&LAWD_CD=%s&DEAL_YMD=%s&pageNo=%d&numOfRows=%d" % (urllib.parse.quote(KEY, safe=""), lawd, ym, page, rows)
    x = http(BASE + path + "?" + q)
    try:
        root = ET.fromstring(x)
    except ET.ParseError:
        raise RuntimeError("응답 해석 실패: " + x[:160].decode("utf-8", "replace"))
    code = (root.findtext(".//resultCode") or root.findtext(".//returnReasonCode") or "").strip()
    msg = (root.findtext(".//resultMsg") or root.findtext(".//returnAuthMsg") or "").strip()
    if code not in ("00", "000", ""):
        raise RuntimeError("결과코드 %s %s" % (code, msg))
    items = [{ch.tag: (ch.text or "").strip() for ch in it} for it in root.iter("item")]
    total = int(root.findtext(".//totalCount") or len(items) or 0)
    return items, total


def fatal(err):
    """인증키·호출 한도 문제면 더 불러도 소용없으니 그 유형을 멈춘다."""
    return bool(err) and any(k in err for k in ("SERVICE_KEY", "LIMITED", "결과코드 30", "결과코드 22", "결과코드 20", "Forbidden", "401", "403"))


def months_between(a, b):
    y, m = int(a[:4]), int(a[4:])
    out = []
    while (y, m) <= (int(b[:4]), int(b[4:])):
        out.append("%d%02d" % (y, m))
        m += 1
        if m == 13:
            y, m = y + 1, 1
    return out


def load(t):
    p = RAW / (t + ".csv.gz")
    if not p.exists():
        return None, []
    rows = list(csv.reader(gzip.open(p, "rt", encoding="utf-8")))
    return (rows[0], rows[1:]) if rows else (None, [])


def save(t, head, rows):
    RAW.mkdir(parents=True, exist_ok=True)
    rows.sort(key=lambda r: (r[0], r[1]))
    buf = io.StringIO(); w = csv.writer(buf); w.writerow(head); w.writerows(rows)
    with gzip.open(RAW / (t + ".csv.gz"), "wt", encoding="utf-8", compresslevel=9) as f:
        f.write(buf.getvalue())


def main():
    if not KEY:
        sys.exit("DATA_GO_KR_KEY is empty")
    ROOT.mkdir(parents=True, exist_ok=True)
    last_m = (NOW.replace(day=1) - timedelta(days=1)).strftime("%Y%m") if NOW.day < 3 else NOW.strftime("%Y%m")
    if MODE == "probe":
        out = {"run": NOW.isoformat(), "types": {}}
        for t, (nm, path) in TYPES.items():
            try:
                items, total = call(path, "47290", "202410", rows=5)
                out["types"][t] = {"name": nm, "ok": True, "total": total, "fields": sorted(items[0]) if items else [], "sample": items[0] if items else {}}
            except Exception as e:  # noqa: BLE001
                out["types"][t] = {"name": nm, "ok": False, "error": str(e)[:200]}
            print(t, out["types"][t].get("ok"), out["types"][t].get("total"), out["types"][t].get("error", ""))
        json.dump(out, open(ROOT / "probe.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        return
    start = "202401" if MODE == "full" else (NOW.replace(day=1) - timedelta(days=95)).strftime("%Y%m")
    months = months_between(start, last_m)
    log = {"run": NOW.isoformat(), "mode": MODE, "months": [months[0], months[-1]], "types": {}}
    for t, (nm, path) in TYPES.items():
        if ONLY and t not in ONLY:
            continue
        head, rows = load(t)
        keep = [r for r in rows if r[1] not in months]  # 다시 받는 달은 지우고 새로 넣는다
        new, calls, err = [], 0, None
        fields = set(head[2:]) if head else set()
        got = []
        fatal = False
        for c in SGG:
            for ym in months:
                page = 1
                while True:
                    try:
                        items, total = call(path, c, ym, page)
                    except Exception as e:  # noqa: BLE001
                        err = "%s %s %s" % (c, ym, str(e)[:160]); items, total = None, 0
                        # 인증키 미등록·사용 거부·호출 한도 초과는 더 불러도 소용없으니 이 유형을 멈춘다
                        if any(k in str(e) for k in FATAL):
                            fatal = True
                    calls += 1
                    if items is None:
                        break
                    for it in items:
                        fields.update(it)
                        got.append((c, ym, it))
                    if page * 1000 >= total or not items:
                        break
                    page += 1
                if fatal:
                    break
            if fatal:
                break
        if not got and not keep:
            log["types"][t] = {"name": nm, "calls": calls, "rows": 0, "error": err}
            print(t, "자료 없음", err)
            continue
        cols = sorted(fields)
        if head and head[2:] != cols:  # 항목이 늘면 예전 줄도 새 순서로 맞춘다
            old_idx = {h: i for i, h in enumerate(head)}
            keep = [r[:2] + [r[old_idx[h]] if h in old_idx else "" for h in cols] for r in keep]
        new = [[c, ym] + [it.get(h, "") for h in cols] for c, ym, it in got]
        save(t, ["LAWD_CD", "DEAL_YMD"] + cols, keep + new)
        log["types"][t] = {"name": nm, "calls": calls, "rows": len(keep) + len(new), "new": len(new), "error": err}
        print(t, nm, "호출", calls, "새로", len(new), "전체", len(keep) + len(new), err or "")
    json.dump(log, open(ROOT / "fetch_log.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
