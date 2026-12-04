"""상장기업 재무·배당 → data/market/fin.json

금융위원회 공공데이터포털 오픈API(인증키: 저장소 비밀값 DATA_GO_KR_KEY, 원자료 금융감독원 전자공시·한국예탁결제원)
  1) 「주식발행정보」 종목기본정보(15043423, getItemBasiInfo_V3): 종목코드 ↔ 법인등록번호
  2) 「기업 재무정보」 요약재무제표(15043459, getSummFinaStat_V2): 사업연도별 매출·영업이익·법인세차감전이익·당기순이익·
     자산·부채·자본총계·자본금(연결 110, 별도 120)
  3) 「주식배당정보」(15043284, getDiviInfo_V2): 배당기준일·배당 구분·주당 배당금(보통주)
대상: data/market/stocks.json 의 상장 종목(우선주는 보통주의 법인으로 연결되지만 배당은 종목마다 따로)
출력 data/market/fin.json
  meta, firms{법인등록번호: {y:{연도:[매출,영업이익,세전이익,순이익,자산,부채,자본,자본금,구분]}}}, code2crno{종목코드:법인등록번호},
  div{종목코드: [[배당기준일, 주당 배당금(원), 구분]] 최근 10년}
금액은 원 단위 그대로. 원화(KRW)가 아닌 재무제표는 뺀다. 연결이 있으면 연결, 없으면 별도를 쓴다(구분 'C'·'S').
연도별로 받다가 실패하면 그 연도는 지난 파일 값을 그대로 둔다. 인증키는 기록에 남기지 않는다. 표준 라이브러리만 쓴다.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "market"
KST = timezone(timedelta(hours=9))
NOW = datetime.now(KST)
KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
B = "https://apis.data.go.kr/1160100/"
EP_ITEM = B + "GetStocIssuInfoService_V3/getItemBasiInfo_V3"
EP_FIN = B + "service/GetFinaStatInfoService_V2/getSummFinaStat_V2"
EP_DIV = B + "GetStocDiviInfoService_V2/getDiviInfo_V2"
ROWS = int(os.environ.get("FIN_ROWS") or 1000)
DEADLINE = time.time() + 60 * float(os.environ.get("FIN_MINUTES") or 300)
YEAR_FROM = int(os.environ.get("FIN_FROM") or 2015)
YEAR_TO = NOW.year - 1  # 사업보고서가 나온 가장 최근 연도까지
DIV_FROM = str(NOW.year - 10)

SRC = {
    "item": "금융위원회 「주식발행정보」(공공데이터포털 오픈API 15043423)",
    "fin": "금융위원회 「기업 재무정보」 요약재무제표(공공데이터포털 오픈API 15043459, 원자료 금융감독원 전자공시시스템)",
    "div": "금융위원회 「주식배당정보」(공공데이터포털 오픈API 15043284, 원자료 한국예탁결제원)",
}


def log(*a):
    print(*a, flush=True)


def call(url, params, tries=5):
    q = {"serviceKey": KEY, "resultType": "json"}
    q.update(params)
    full = url + "?" + urllib.parse.urlencode(q)
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(full, timeout=120) as r:
                body = r.read().decode("utf-8", "replace")
            j = json.loads(body)
            resp = j.get("response") or {}
            hd = resp.get("header") or {}
            if hd.get("resultCode") not in (None, "00"):
                raise RuntimeError("결과 코드 %s %s" % (hd.get("resultCode"), hd.get("resultMsg")))
            bd = resp.get("body") or {}
            items = (bd.get("items") or {}).get("item") or []
            if isinstance(items, dict):
                items = [items]
            return int(bd.get("totalCount") or 0), items
        except Exception as e:  # 네트워크·일시 오류는 다시 시도
            last = str(e).replace(KEY, "***") if KEY else str(e)
            time.sleep(3 * (i + 1))
    raise RuntimeError("호출 실패: %s" % last)


def page_all(url, params, label, cap_pages=400):
    out, page, total = [], 1, None
    while True:
        p = dict(params, pageNo=page, numOfRows=ROWS)
        total, items = call(url, p)
        out += items
        if page % 20 == 0:
            log("  %s %d/%d" % (label, len(out), total))
        if not items or len(out) >= total or page >= cap_pages:
            break
        page += 1
        time.sleep(0.1)
    log("%s: %d건(전체 %s)" % (label, len(out), total))
    if total and len(out) < total * 0.98:
        raise RuntimeError("%s 덜 받음 %d/%d" % (label, len(out), total))
    return out


def num(v):
    try:
        if v is None or str(v).strip() in ("", "-"):
            return None
        return int(round(float(v)))
    except ValueError:
        return None


def main():
    if not KEY:
        sys.exit("DATA_GO_KR_KEY 가 없습니다")
    st = json.loads((OUT / "stocks.json").read_text(encoding="utf-8"))
    ci = st["cols"].index("종목코드")
    codes = {r[ci] for r in st["rows"]}
    old = {}
    fp = OUT / "fin.json"
    if fp.exists():
        old = json.loads(fp.read_text(encoding="utf-8"))

    # 1) 종목코드 ↔ 법인등록번호(같은 종목코드가 여러 기준일로 있으면 가장 최근 기준일)
    rows = page_all(EP_ITEM, {}, "종목기본정보")
    best = {}
    for r in rows:
        c = (r.get("itmsShrtnCd") or "").strip()
        n = (r.get("crno") or "").strip()
        if c in codes and n and n != "0000000000000" and not (r.get("lstgAbolDt") or "").strip():
            if c not in best or (r.get("basDt") or "") > best[c][0]:
                best[c] = (r.get("basDt") or "", n)
    code2crno = {c: v[1] for c, v in best.items()}
    log("법인등록번호 연결: %d / %d 종목" % (len(code2crno), len(codes)))
    if len(code2crno) < len(codes) * 0.8:
        raise RuntimeError("법인등록번호 연결이 너무 적음")
    crnos = set(code2crno.values())

    # 2) 요약재무제표: 연도마다 전체를 받아 상장 법인만 남김
    firms = {k: {"y": dict(v.get("y", {}))} for k, v in (old.get("firms") or {}).items()}
    fail_years = []
    have = set((old.get("meta") or {}).get("done") or [])
    todo = [y for y in range(YEAR_TO, YEAR_FROM - 1, -1) if y >= YEAR_TO - 1 or y not in have]
    done_years = sorted(have)
    for y in todo:
        if time.time() > DEADLINE:
            log("  시간 한도: %d년 이전은 다음 실행에서" % y)
            break
        try:
            items = page_all(EP_FIN, {"bizYear": str(y)}, "요약재무제표 %d" % y)
        except Exception as e:
            log("  %d년 실패, 지난 값 유지: %s" % (y, e))
            fail_years.append(y)
            continue
        pick = {}
        for r in items:
            n = (r.get("crno") or "").strip()
            if n not in crnos or (r.get("curCd") or "KRW") != "KRW":
                continue
            d = (r.get("fnclDcd") or "").strip()
            kind = "C" if d == "110" else "S" if d == "120" else None
            if not kind:
                continue
            v = [num(r.get(f)) for f in ("enpSaleAmt", "enpBzopPft", "iclsPalClcAmt", "enpCrtmNpf",
                                         "enpTastAmt", "enpTdbtAmt", "enpTcptAmt", "enpCptlAmt")]
            if all(x in (None, 0) for x in v):
                continue
            prev = pick.get(n)
            if prev is None or (prev[8] == "S" and kind == "C"):
                pick[n] = v + [kind]
        for n, v in pick.items():
            firms.setdefault(n, {"y": {}})["y"][str(y)] = v
        if y not in done_years:
            done_years.append(y)
        log("  %d년 상장 법인 %d곳" % (y, len(pick)))
        save(fp, code2crno, firms, old.get("div") or {}, sorted(done_years), fail_years, False)

    # 3) 배당(보통주·우선주 종목별, 최근 10년, 현금·주식배당)
    div = dict(old.get("div") or {})
    div_ok = False
    try:
        items = page_all(EP_DIV, {}, "주식배당정보")
        isin2code = {}
        for r in rows:
            if (r.get("itmsShrtnCd") or "") in codes:
                isin2code[(r.get("isinCd") or "").strip()] = r["itmsShrtnCd"]
        nd = {}
        seen = set()
        for r in items:
            c = isin2code.get((r.get("isinCd") or "").strip())
            bd = (r.get("dvdnBasDt") or "").strip()
            if not c or bd < DIV_FROM:
                continue
            amt = num(r.get("stckGenrDvdnAmt"))
            kind = (r.get("stckDvdnRcdNm") or "").strip()
            key = (c, bd, kind)
            if key in seen:
                continue
            seen.add(key)
            nd.setdefault(c, []).append([bd, amt, kind])
        for c in nd:
            nd[c].sort()
        if len(nd) > 300:
            div, div_ok = nd, True
        log("배당 종목 %d곳" % len(nd))
    except Exception as e:
        log("배당 실패, 지난 값 유지: %s" % e)

    save(fp, code2crno, firms, div, sorted(done_years), fail_years, div_ok, final=True)


def save(fp, code2crno, firms, div, done_years, fail_years, div_ok, final=False):
    n_recent = sum(1 for f in firms.values() if str(YEAR_TO) in f["y"] or str(YEAR_TO - 1) in f["y"])
    if final and n_recent < 1500:
        raise RuntimeError("최근 재무가 있는 법인이 너무 적음: %d" % n_recent)
    out = {
        "meta": {
            "built": NOW.strftime("%Y-%m-%d %H:%M"),
            "years": [YEAR_FROM, YEAR_TO],
            "done": done_years, "failed": fail_years, "div_updated": div_ok,
            "n_firms": len(firms), "n_codes": len(code2crno),
            "src": SRC,
            "cols": ["매출액", "영업이익", "법인세비용차감전순이익", "당기순이익", "자산총계", "부채총계", "자본총계", "자본금", "구분(C 연결·S 별도)"],
            "unit": "원",
            "note": "요약재무제표의 당기순이익·자본총계는 비지배지분을 포함한 값이다. 연결재무제표가 있으면 연결, 없으면 별도를 쓴다.",
        },
        "code2crno": code2crno,
        "firms": firms,
        "div": div,
    }
    tmp = fp.with_suffix(".tmp")
    tmp.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(fp)
    log("저장: %s (%.1f MB, 법인 %d곳)" % (fp, fp.stat().st_size / 1e6, len(firms)))


if __name__ == "__main__":
    main()
