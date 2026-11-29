"""한국자산관리공사 차세대 온비드(공매) 오픈API·파일데이터 받기 → data/raw/place/onbid*/, data/raw/place/kamco_*.csv.gz

공공데이터포털에서 활용 승인된 14개 서비스(인증키는 환경변수 DATA_GO_KR_KEY, 기록에 남기지 않음):
  15157207 부동산 물건목록       OnbidRlstListSrvc2/getRlstCltrList2
  15157247 부동산 물건상세       OnbidRlstDtlSrvc2/getRlstDtlInf2
  15157252 물건 입찰결과목록     OnbidCltrBidRsltListSrvc2/getCltrBidRsltList2
  15157254 물건 입찰결과상세     OnbidCltrBidRsltDtlSrvc2/getCltrBidRsltDtl2
  15157251 물건상세 입찰정보     OnbidCltrBidDtlSrvc2/getCltrBidInf2
  15157216 공고목록             OnbidPbancListSrvc2/getPbancList2
  15157220 공고상세 물건정보     OnbidPbancCltrDtlSrvc2/getPbancCltrInf2
  15157218 공고상세             OnbidPbancDtlnfSrvc2/getPbancDtlInf2
  15157222 공고 입찰결과목록     OnbidPbancBidRsltListSrvc2/getPbancBidRsltList2
  15157258 공고 입찰결과상세     OnbidPbancBidRsltDtlSrvc2/getPbancBidRsltDtl2
  15157256 공고상세 입찰정보     OnbidPbancBidDtlSrvc2/getPbancBidInf2
  15157756 지역별 입찰 통계      OnbidClarBidStatsSrvc/getKamcoCltrClarStats
  15157757 용도별 입찰 통계      OnbidUsgBidStatsSrvc/getKamcoCltrUsgStats
  15157768 코드 및 주소 조회     (서비스 화면에서 기능 이름을 읽음)
개발 계정 한도는 서비스마다 하루 약 1,000번이라, 받기는 목록 위주로 하고 상세는 한도 안에서 새 물건만 부른다.
파일데이터(내려받기 신청 없이 공개): 15140290 지역별 압류재산 통계(월), 15054750 용도별 통계분석(연), 15121030 용도별 코드정보.
표준 라이브러리만 쓴다.
"""
import csv
import gzip
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "raw" / "place"
UA = {"User-Agent": "Mozilla/5.0 (public data fetch)"}
KST = timezone(timedelta(hours=9))
NOW = datetime.now(KST)
BASE = "https://apis.data.go.kr/B010003/"
# 재산 구분(prptDivCd): 0007 압류재산, 0010 국유재산, 0005 기타일반재산, 0004 불용품, 0002 공유재산, 0003 금융기관 담보재산 … (서비스 안내 화면)
PRPT_ALL = "0001,0002,0003,0004,0005,0006,0007,0008,0009,0010,0011,0012"
SVC = {
    "list": ("15157207", "OnbidRlstListSrvc2/getRlstCltrList2", "부동산 물건목록"),
    "dtl": ("15157247", "OnbidRlstDtlSrvc2/getRlstDtlInf2", "부동산 물건상세"),
    "rslt": ("15157252", "OnbidCltrBidRsltListSrvc2/getCltrBidRsltList2", "물건 입찰결과목록"),
    "rsltd": ("15157254", "OnbidCltrBidRsltDtlSrvc2/getCltrBidRsltDtl2", "물건 입찰결과상세"),
    "bid": ("15157251", "OnbidCltrBidDtlSrvc2/getCltrBidInf2", "물건상세 입찰정보"),
    "pb": ("15157216", "OnbidPbancListSrvc2/getPbancList2", "공고목록"),
    "pbc": ("15157220", "OnbidPbancCltrDtlSrvc2/getPbancCltrInf2", "공고상세 물건정보"),
    "pbd": ("15157218", "OnbidPbancDtlnfSrvc2/getPbancDtlInf2", "공고상세"),
    "pbr": ("15157222", "OnbidPbancBidRsltListSrvc2/getPbancBidRsltList2", "공고 입찰결과목록"),
    "pbrd": ("15157258", "OnbidPbancBidRsltDtlSrvc2/getPbancBidRsltDtl2", "공고 입찰결과상세"),
    "pbb": ("15157256", "OnbidPbancBidDtlSrvc2/getPbancBidInf2", "공고상세 입찰정보"),
    "st_rg": ("15157756", "OnbidClarBidStatsSrvc/getKamcoCltrClarStats", "지역별 입찰 통계"),
    "st_us": ("15157757", "OnbidUsgBidStatsSrvc/getKamcoCltrUsgStats", "용도별 입찰 통계"),
    "code": ("15157768", "", "코드 및 주소 조회"),
}
FILES = {"kamco_region_m": ("15140290", "온비드 지역별 압류재산 통계(월)"), "kamco_usage_y": ("15054750", "온비드 용도별 통계분석(연)"),
         "kamco_region_y": ("15054749", "온비드 지역별 통계분석(연)"), "kamco_bidder_m": ("15120358", "온비드 월별 입찰참가자 현황"),
         "kamco_usage_code": ("15121030", "온비드 용도별 코드정보")}
CALLS = {}
PRPT_ALL = PRPT_ALL + ",0013"  # 0013 파산자산(서비스 안내의 재산유형 코드 목록)
DIR = OUT / "onbid"
LIMIT = int(os.environ.get("ONBID_MAX_CALLS", "950"))      # 서비스마다 하루 한도(개발 계정 약 1,000번) 안에서
BUDGET_MIN = float(os.environ.get("ONBID_BUDGET_MIN", "200"))
T0 = time.time()
STOP = {}                                                     # 한도에 걸린 서비스


def hide(s):
    s = str(s)
    for k in {KEY, urllib.parse.quote(KEY, safe=""), urllib.parse.quote(urllib.parse.unquote(KEY), safe="")}:
        if k:
            s = s.replace(k, "***")
    return s


def keyq():
    return KEY if "%" in KEY else urllib.parse.quote(KEY, safe="")


def http(url, tries=3, timeout=60, data=None):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=UA), timeout=timeout) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            body = b""
            try:
                body = e.read()[:600]
            except Exception:  # noqa: BLE001
                pass
            last = "HTTP %s %s" % (e.code, body.decode("utf-8", "replace")[:300])
            if e.code in (401, 403, 404):
                return e.code, body
        except Exception as e:  # noqa: BLE001
            last = str(e)[:200]
        time.sleep(2 + 3 * i)
    raise RuntimeError(hide(last))


def find(o, key):
    """중첩된 응답에서 key 를 가진 첫 값."""
    if isinstance(o, dict):
        if key in o:
            return o[key]
        for v in o.values():
            r = find(v, key)
            if r is not None:
                return r
    elif isinstance(o, list):
        for v in o:
            r = find(v, key)
            if r is not None:
                return r
    return None


def items_of(j):
    it = find(j, "items")
    if isinstance(it, dict):
        it = it.get("item", it)
    if it is None:
        it = find(j, "item")
    if isinstance(it, dict):
        it = [it]
    return [x for x in (it or []) if isinstance(x, dict)]


class ApiErr(Exception):
    def __init__(self, code, msg):
        super().__init__("결과코드 %s %s" % (code, msg))
        self.code = code


def api(svc, params, rows=100, page=1):
    """JSON으로 부른다. 돌려주는 것: (항목 목록, totalCount, 응답 전체)."""
    pk, path, nm = SVC[svc]
    q = {"serviceKey": "__K__", "pageNo": page, "numOfRows": rows, "resultType": "json"}
    q.update(params)
    qs = "&".join("%s=%s" % (k, keyq() if v == "__K__" else urllib.parse.quote(str(v), safe=",")) for k, v in q.items())
    q0 = svc.replace("_org", "")  # 이용기관 기능은 같은 서비스(같은 한도)
    CALLS[q0] = CALLS.get(q0, 0) + 1
    st, b = http(BASE + path + "?" + qs)
    t = b.decode("utf-8", "replace").strip()
    try:
        j = json.loads(t)
    except ValueError:
        code = re.search(r"<(?:resultCode|returnReasonCode)>([^<]*)<", t)
        msg = re.search(r"<(?:resultMsg|returnAuthMsg|errMsg)>([^<]*)<", t)
        raise ApiErr(code.group(1) if code else "HTTP%s" % st, hide((msg.group(1) if msg else t[:200])))
    code = str(find(j, "resultCode") or "").strip()
    if code not in ("00", "000", "0", "", "03"):
        raise ApiErr(code, hide(str(find(j, "resultMsg") or "")[:200]))
    tot = find(j, "totalCount")
    try:
        tot = int(tot)
    except (TypeError, ValueError):
        tot = None
    return items_of(j), tot, j


def ymd(d):
    return d.strftime("%Y%m%d")


# ───────── 확인(probe): 항목 이름·쪽 크기·첫 기간을 data/raw/place/onbid_probe.json 에 ─────────
def svc_page(pk):
    """서비스 안내 화면에서 호출 주소와 기능 이름."""
    out = {}
    for u in ("https://www.data.go.kr/data/%s/openapi.do" % pk, "https://www.data.go.kr/en/data/%s/openapi.do" % pk):
        try:
            st, b = http(u, tries=2)
            t = b.decode("utf-8", "replace")
            out["base"] = sorted(set(re.findall(r"https?://apis\.data\.go\.kr/B010003/[A-Za-z0-9]+", t)))
            out["ops"] = sorted(set(re.findall(r"/(get[A-Za-z0-9]+)", t)))
            out["title"] = (re.search(r"<title>([^<]*)</title>", t) or [None, ""])[1].strip()[:120]
            sw = re.search(r"swaggerJson\s*=\s*'(.*?)';", t, re.S) or re.search(r"swaggerJson\s*=\s*`(.*?)`", t, re.S)
            if sw:
                out["swagger"] = sw.group(1)[:60000]
            if out["ops"]:
                return out
        except Exception as e:  # noqa: BLE001
            out["error"] = hide(e)
    return out


def sample(items, n=3):
    return items[:n]


def fields(items):
    f = set()
    for x in items:
        f.update(x)
    return sorted(f)


def probe():
    out = {"run": NOW.isoformat(), "svc": {}, "pages": {}, "files": {}, "search": {}}
    for k, (pk, path, nm) in SVC.items():
        out["pages"][k] = svc_page(pk)
    if not SVC["code"][1]:
        pg = out["pages"]["code"]
        if pg.get("base") and pg.get("ops"):
            SVC["code"] = (SVC["code"][0], pg["base"][0].split("B010003/")[1] + "/" + pg["ops"][0], SVC["code"][2])
    d1, d0 = NOW, NOW - timedelta(days=30)

    def rec(k, params, rows=20, **kw):
        r = {"params": params}
        try:
            it, tot, j = api(k, params, rows=rows)
            r.update(ok=True, total=tot, n=len(it), fields=fields(it), sample=sample(it), top=list(j) if isinstance(j, dict) else None,
                     header=find(j, "header"))
        except Exception as e:  # noqa: BLE001
            r.update(ok=False, error=hide(e)[:300])
        out["svc"].setdefault(k, []).append(r)
        print(k, SVC[k][2], json.dumps({x: r.get(x) for x in ("ok", "total", "n", "error")}, ensure_ascii=False), flush=True)
        return r

    a = rec("list", {"prptDivCd": PRPT_ALL, "pvctTrgtYn": "N"})
    rec("list", {"prptDivCd": "0007", "pvctTrgtYn": "N"})
    rec("list", {"prptDivCd": "0007,0010,0005,0002,0003,0004", "pvctTrgtYn": "Y"})
    big = rec("list", {"prptDivCd": PRPT_ALL, "pvctTrgtYn": "N"}, rows=1000)
    out["svc"]["list"][-1]["sample"] = []
    s0 = (a.get("sample") or [{}])[0]
    cm, pc = s0.get("cltrMngNo"), s0.get("pbctCdtnNo")
    if cm:
        rec("dtl", {"cltrMngNo": cm, "pbctCdtnNo": pc} if pc else {"cltrMngNo": cm})
        rec("dtl", {"cltrMngNo": cm})
        if pc:
            rec("bid", {"cltrMngNo": cm, "pbctCdtnNo": pc})
    rr = rec("rslt", {"cltrTypeCd": "0001", "prptDivCd": PRPT_ALL, "opbdDtStart": ymd(d0), "opbdDtEnd": ymd(d1)})
    rec("rslt", {"cltrTypeCd": "0001", "prptDivCd": "0007", "opbdDtStart": "20160101", "opbdDtEnd": "20160131"})
    rec("rslt", {"cltrTypeCd": "0001", "prptDivCd": "0007", "opbdDtStart": "20250101", "opbdDtEnd": "20250131"})
    rec("rslt", {"cltrTypeCd": "0001", "prptDivCd": PRPT_ALL, "opbdDtStart": ymd(d0), "opbdDtEnd": ymd(d1)}, rows=1000)
    out["svc"]["rslt"][-1]["sample"] = []
    s1 = (rr.get("sample") or [{}])[0]
    if s1.get("cltrMngNo"):
        rec("rsltd", {"cltrMngNo": s1["cltrMngNo"], "pbctCdtnNo": s1.get("pbctCdtnNo", "")} if s1.get("pbctCdtnNo") else {"cltrMngNo": s1["cltrMngNo"]})
    pb = rec("pb", {"cltrTypeCd": "0001", "prptDivCd": PRPT_ALL, "opbdDtStart": ymd(d0), "opbdDtEnd": ymd(d1)})
    s2 = (pb.get("sample") or [{}])[0]
    pm = s2.get("pbancMngNo") or s0.get("pbancMngNo")
    if pm:
        for k in ("pbc", "pbd", "pbb"):
            rec(k, {"pbancMngNo": pm})
    pr = rec("pbr", {"cltrTypeCd": "0001", "prptDivCd": PRPT_ALL, "opbdDtStart": ymd(d0), "opbdDtEnd": ymd(d1)})
    s3 = (pr.get("sample") or [{}])[0]
    if s3.get("pbancMngNo"):
        rec("pbrd", {"pbancMngNo": s3["pbancMngNo"]})
    for k, codes in (("st_rg", ("0021", "0024", "0025", "0026")), ("st_us", ("0041", "0044", "0045", "0046"))):
        rec(k, {"statsTypeCd": codes[0], "inqPerd": "2024"}, rows=100)
        rec(k, {"statsTypeCd": codes[0], "inqPerd": "202410"}, rows=100)
        rec(k, {"statsTypeCd": codes[0], "inqPerd": "2024-3"}, rows=100)
        for c in codes[1:]:
            rec(k, {"statsTypeCd": c, "inqPerd": "2024"}, rows=100)
        for y in ("2002", "2005", "2008", "2010", "2013", "2016", "2020"):
            rec(k, {"statsTypeCd": codes[0], "inqPerd": y}, rows=5)
            out["svc"][k][-1]["sample"] = out["svc"][k][-1].get("sample", [])[:1]
    if SVC["code"][1]:
        rec("code", {}, rows=20)
        for p in ({"cdGrpId": "PRPT_DIV_CD"}, {"sdNm": "경상북도"}, {"lctnSdnm": "경상북도"}):
            rec("code", p, rows=20)
    # 파일데이터
    for name, (pk, nm) in FILES.items():
        out["files"][name] = probe_file(name, pk)
    # 공공데이터포털에서 온비드·한국자산관리공사 파일데이터 찾기
    for kw in ("온비드", "한국자산관리공사 공매", "압류재산 공매", "공매 낙찰"):
        out["search"][kw] = portal_search(kw)
    out["calls"] = CALLS
    p = OUT / "onbid_probe.json"
    p.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return {"calls": CALLS, "ok": {k: sum(1 for r in v if r.get("ok")) for k, v in out["svc"].items()}}


# 2026-11-30 추가 승인(같은 인증키): 정부재산목록 3종·순위물건목록 3종 — 주소·기능 이름은 서비스 안내 화면에서 읽는다(probe2)
SVC2 = {"gov_k": ("15157719", "정부재산목록 국유일반재산"), "gov_p": ("15157725", "정부재산목록 공유일반재산"), "gov_j": ("15157733", "정부재산목록 친일귀속재산"),
        "rank_v": ("15157704", "순위물건목록 조회수 순위"), "rank_i": ("15157699", "순위물건목록 관심물건순위"), "rank_d": ("15157709", "순위물건목록 저감률순위")}


def probe2():
    """새로 승인된 6개 서비스: 안내 화면(기능 이름·swagger) → 몇 가지 조건으로 불러 항목 이름·건수·예시를 data/raw/place/onbid_probe2.json 에."""
    out = {"run": NOW.isoformat(), "svc": {}, "pages": {}}
    for k, (pk, nm) in SVC2.items():
        pg = svc_page(pk)
        out["pages"][k] = pg
        bases = pg.get("base") or []
        ops = [o for o in (pg.get("ops") or []) if o.lower() not in ("getlist",)]
        tried = []
        for b in bases[:2]:
            for op in ops[:4]:
                path = b.split("B010003/")[1] + "/" + op
                SVC[k] = (pk, path, nm)
                for params in ({}, {"sdnm": "경상북도"}, {"sdnm": "서울특별시"}, {"lctnSdnm": "경상북도"}):
                    r = {"path": path, "params": params}
                    try:
                        it, tot, j = api(k, params, rows=20)
                        r.update(ok=True, total=tot, n=len(it), fields=fields(it), sample=it[:3], header=find(j, "header"))
                    except Exception as e:  # noqa: BLE001
                        r.update(ok=False, error=hide(e)[:300])
                    tried.append(r)
                    print(k, nm, path, json.dumps(params, ensure_ascii=False), {x: r.get(x) for x in ("ok", "total", "n", "error")}, flush=True)
        out["svc"][k] = tried
    out["calls"] = CALLS
    (OUT / "onbid_probe2.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return {"calls": CALLS, "ok": {k: sum(1 for r in v if r.get("ok")) for k, v in out["svc"].items()}}


SVC.update({"gov_k": ("15157719", "OnbidGvwsGnrPrptInfSrvc/getGvwsGnrPrptInf", "정부재산목록 국유일반재산"),
            "gov_p": ("15157725", "OnbidPbownGnrPrptInfSrvc/getPbownGnrPrptInf", "정부재산목록 공유일반재산"),
            "gov_j": ("15157733", "OnbidPjpnBlnPrptInfSrvc/getPjpnBlnPrptInf", "정부재산목록 친일귀속재산"),
            "rank_v": ("15157704", "OnbidInqRnkClgSrvc/getInqRnkClg", "순위물건목록 조회수 순위"),
            "rank_i": ("15157699", "OnbidItrsCltrRnkClgSrvc/getItrsCltrRnkClg", "순위물건목록 관심물건순위"),
            "rank_d": ("15157709", "Onbid50PctDecrCltrSrvc/get50PctDecrCltr", "순위물건목록 저감률순위")})
SIDO_FULL = ["서울특별시", "부산광역시", "대구광역시", "인천광역시", "광주광역시", "대전광역시", "울산광역시", "세종특별자치시", "경기도", "강원특별자치도",
             "충청북도", "충청남도", "전북특별자치도", "전라남도", "경상북도", "경상남도", "제주특별자치도", "전남광주통합특별시"]


def probe3():
    """정부재산·순위 서비스의 필수 조건 찾기와 건수(시도마다 1줄씩 불러 전체 건수만)."""
    out = {"run": NOW.isoformat(), "svc": {}}

    def rec(k, params, rows=5):
        r = {"params": params, "rows": rows}
        try:
            it, tot, j = api(k, params, rows=rows)
            r.update(ok=True, total=tot, n=len(it), fields=fields(it), sample=it[:2], header=find(j, "header"))
        except Exception as e:  # noqa: BLE001
            r.update(ok=False, error=hide(e)[:200])
        out["svc"].setdefault(k, []).append(r)
        print(k, json.dumps(params, ensure_ascii=False), rows, {x: r.get(x) for x in ("ok", "total", "n", "error")}, flush=True)
        return r
    d0 = NOW.strftime("%Y%m%d")
    d1 = (NOW - timedelta(days=1)).strftime("%Y%m%d")
    for k in ("rank_v", "rank_i", "rank_d"):
        for params in ({"cltrDivNm": "부동산"}, {"cltrDivNm": "부동산", "totDt": d1}, {"totDt": d1}, {"cltrDivNm": "부동산", "totDt": d0},
                       {"cltrDivCd": "0001"}, {"prptDivCd": "0007", "cltrDivNm": "부동산"}):
            r = rec(k, params, rows=50)
            if r.get("ok") and r.get("n"):
                rec(k, params, rows=1000)
                break
    for params in ({"sdnm": "경기도"}, {"sdnm": "경북"}, {"sdnm": "경상북도", "sggnm": "경산시"}, {"sdnm": "부산광역시"}, {"sdnm": "전남광주통합특별시"}, {"sdnm": "서울"}):
        rec("gov_p", params)
    rec("gov_k", {"sdnm": "경상북도", "mngStatCd": "0003"})
    rec("gov_k", {"sdnm": "경상북도"}, rows=1000)
    for sd in SIDO_FULL:
        rec("gov_k", {"sdnm": sd}, rows=1)
        rec("gov_j", {"sdnm": sd}, rows=1)
    out["calls"] = CALLS
    (OUT / "onbid_probe3.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return {"calls": CALLS}


def portal_search(kw):
    res = []
    for typ in ("FILE", "API"):
        u = "https://www.data.go.kr/tcs/dss/selectDataSetList.do?dType=%s&keyword=%s&perPage=40&currentPage=1" % (typ, urllib.parse.quote(kw))
        try:
            st, b = http(u, tries=2)
            t = b.decode("utf-8", "replace")
            for m in re.finditer(r"/data/(\d{8})/(fileData|openapi)\.do[^>]*>\s*(?:<[^>]+>\s*)*([^<]{3,160})", t):
                res.append([m.group(1), m.group(2), re.sub(r"\s+", " ", m.group(3)).strip()])
        except Exception as e:  # noqa: BLE001
            res.append(["error", typ, hide(e)[:120]])
    seen, out = set(), []
    for r in res:
        if (r[0], r[1]) in seen:
            continue
        seen.add((r[0], r[1]))
        out.append(r)
    return out[:80]


def uddis(pk):
    st, b = http("https://www.data.go.kr/data/%s/fileData.do" % pk, tries=2)
    t = b.decode("utf-8", "replace")
    found = []
    for m in re.findall(r"uddi:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:_\d+)?", t):
        if m not in found:
            found.append(m)
    return found


def portal_file(pk, detail):
    st, b = http("https://www.data.go.kr/tcs/dss/selectFileDataDownload.do?recommendDataYn=Y&publicDataPk=%s&publicDataDetailPk=%s" % (pk, urllib.parse.quote(detail)))
    j = json.loads(b)
    aid, sn = j.get("atchFileId"), j.get("fileDetailSn")
    nm = (j.get("dataSetFileDetailInfo") or {}).get("dataNm", "data")
    st, chk = http("https://www.data.go.kr/cmm/cmm/check-limit.json", data=urllib.parse.urlencode({"atchFileId": aid, "fileDetailSn": sn}).encode())
    if b'"needCaptcha":true' in chk.replace(b" ", b""):
        raise RuntimeError("보안문자 필요(내려받기 한도)")
    st, data = http("https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=%s&fileDetailSn=%s&dataNm=%s" % (aid, sn, urllib.parse.quote(nm)), timeout=600)
    return nm, data


def text_of(b):
    if b[:2] == b"PK":
        import zipfile
        z = zipfile.ZipFile(io.BytesIO(b))
        b = z.read([n for n in z.namelist() if not n.endswith("/")][0])
    for enc in ("utf-8-sig", "cp949", "euc-kr"):
        try:
            return b.decode(enc)
        except UnicodeDecodeError:
            continue
    return b.decode("utf-8", "replace")


def get_file(name, pk):
    """파일데이터를 받아 data/raw/place/<name>.csv.gz 로(받은 그대로, UTF-8). 돌려주는 것: 기록."""
    errs = []
    for d in uddis(pk):
        try:
            nm, b = portal_file(pk, d)
            t = text_of(b).lstrip("﻿")
            rows = list(csv.reader(io.StringIO(t)))
            rows = [r for r in rows if any(c.strip() for c in r)]
            if len(rows) < 2:
                errs.append("%s: 줄 없음" % d)
                continue
            p = OUT / (name + ".csv.gz")
            with io.TextIOWrapper(gzip.GzipFile(p, "wb", mtime=0), encoding="utf-8", newline="") as f:
                w = csv.writer(f, lineterminator="\n")
                w.writerows(rows)
            return {"file": nm, "uddi": d, "head": rows[0], "rows": len(rows) - 1, "first": rows[1:4], "last": rows[-3:]}
        except Exception as e:  # noqa: BLE001
            errs.append("%s: %s" % (d, hide(e)[:160]))
    raise RuntimeError(" / ".join(errs) or "파일 상세 번호(uddi)를 찾지 못함")


def probe_file(name, pk):
    try:
        return get_file(name, pk)
    except Exception as e:  # noqa: BLE001
        return {"error": hide(e)[:400]}


def job_files():
    out = {}
    for name, (pk, nm) in FILES.items():
        try:
            out[name] = {k: v for k, v in get_file(name, pk).items() if k in ("file", "uddi", "head", "rows")}
        except Exception as e:  # noqa: BLE001
            out[name] = {"error": hide(e)[:300]}
        print(name, json.dumps(out[name], ensure_ascii=False)[:300], flush=True)
    return out


# ───────── 받기(run): 진행 중 물건 전체, 입찰 통계, 입찰 결과(달마다), 물건 상세 주소 ─────────
class Budget(Exception):
    pass


def capi(svc, params, rows=1000, page=1):
    """한도를 지키며 부른다. 하루 한도(22)·시간 한도면 Budget."""
    q0 = svc.replace("_org", "")
    if q0 in STOP:
        raise Budget(STOP[q0])
    if CALLS.get(q0, 0) >= LIMIT:
        STOP[q0] = "호출 한도(%d번)" % LIMIT
        raise Budget(STOP[q0])
    if (time.time() - T0) / 60 > BUDGET_MIN:
        STOP[q0] = "시간 한도(%d분)" % BUDGET_MIN
        raise Budget(STOP[q0])
    for i in range(4):
        try:
            return api(svc, params, rows=rows, page=page)
        except ApiErr as e:
            if e.code in ("22", "20", "30", "31", "32", "33"):
                STOP[q0] = str(e)[:160]
                raise Budget(STOP[q0])
            if i == 3:
                raise
            time.sleep(3 + 4 * i)
        except RuntimeError:
            if i == 3:
                raise
            time.sleep(5 + 5 * i)
    return [], 0, {}


def all_pages(svc, params, rows=1000):
    """모든 쪽. 돌려주는 것: (항목, totalCount, 끝까지 받았는지)."""
    out, tot, page = [], None, 1
    while True:
        it, t, _ = capi(svc, params, rows=rows, page=page)
        tot = t if t is not None else tot
        out.extend(it)
        if not it or tot is None or len(out) >= tot or len(it) < rows:
            break
        page += 1
    return out, tot, (tot is None or len(out) >= tot)


def cell(v):
    if v is None:
        return ""
    if isinstance(v, (list, dict)):
        return json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    return str(v).strip()


def write_rows(p, rows, cols=None, first=()):
    """받은 항목(사전) 목록 → csv.gz(항목 이름 그대로, 정렬, 압축 시각 0)."""
    cols = cols or sorted({k for r in rows for k in r if k not in first})
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(p.name + ".tmp")
    with io.TextIOWrapper(gzip.GzipFile(tmp, "wb", mtime=0), encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(list(first) + cols)
        for r in rows:
            w.writerow([cell(r.get(k)) for k in list(first) + cols])
    if p.exists() and p.read_bytes() == tmp.read_bytes():
        tmp.unlink()
    else:
        tmp.replace(p)
    return cols


def read_rows(p):
    if not p.exists():
        return []
    with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


# 개인 이름이 섞일 수 있는 칸: 공고·의뢰 기관은 기관으로 보이는 이름만 두고, 물건명에 소유자 등 사람을 가리키는 말이 있으면 비운다(받은 원자료에도 남기지 않음)
ORG_WORD = re.compile(r"(공사|공단|은행|금고|신탁|주식회사|\(주\)|㈜|조합|재단|법인|대학교|학교|센터|사무소|본부|지사|공제|보험|캐피탈|저축|증권|자산|개발|산업|기업|그룹|코리아|한국|대한민국|국가|정부|지방|특별|광역|교육|법원|세무서|경찰|시청|군청|구청|도청|위원회|협회|공무원)")
ORG_END = re.compile(r"(청|처|부|원|시|군|구|도|회|국|소|서)$")
PERSON_HINT = re.compile(r"(파산관재인|관재인|소유자|채무자|명의|대표자|변호사)")


AGENCY3 = {"국세청", "관세청", "조달청", "산림청", "경찰청", "병무청", "특허청", "기상청", "통계청", "검찰청", "법무부", "국방부", "외교부", "교육부", "환경부",
           "통일부", "법제처", "보훈부", "인사처"}
_SGG_NAMES = []


def _sgg_names():
    """법정동 시군구 이름(성남시·중구 등): 세 글자 기관 이름이 시군구인지 볼 때만 쓴다."""
    if not _SGG_NAMES:
        try:
            d = json.loads((ROOT / "data" / "rtms" / "sgg_codes.json").read_text(encoding="utf-8"))
            for x in d["sgg"].values():
                nm = x["name"]
                m = re.match(r"^(.+?시)(.+구)$", nm)
                _SGG_NAMES.extend([nm] + ([m.group(1), m.group(2)] if m else []))
            _SGG_NAMES.extend(d["sido"].values())
        except (OSError, ValueError, KeyError):
            _SGG_NAMES.append("")
    return _SGG_NAMES


def org_ok(v):
    """기관으로 보이는 이름만(사람 이름일 수 있는 짧은 이름은 버림)."""
    v = (v or "").strip()
    if not v or PERSON_HINT.search(v):
        return ""
    w = v.replace(" ", "")
    if ORG_WORD.search(v) or (len(w) >= 4 and ORG_END.search(v)) or w in AGENCY3:
        return v
    if len(w) == 3 and w[-1] in "시군" and w in _sgg_names():  # 성남시·의성군(이름이 '구'로 끝나는 세 글자는 사람 이름과 헷갈려 쓰지 않음)
        return v
    return ""


def scrub(x):
    for k in ("orgNm", "rqstOrgNm"):
        if cell(x.get(k)):
            x[k] = org_ok(cell(x.get(k)))
    if PERSON_HINT.search(cell(x.get("onbidCltrNm"))):
        x["onbidCltrNm"] = ""
    return x


def run_items(log):
    """부동산 물건목록: 재산유형 전부 × 수의계약 가능(Y)·불가(N). 한 줄 = 물건 × 공매조건(회차)."""
    rows, info = [], {}
    for pv in ("N", "Y"):
        it, tot, full = all_pages("list", {"prptDivCd": PRPT_ALL, "pvctTrgtYn": pv})
        for x in it:
            x["_pvct"] = pv
            scrub(x)
        rows.extend(it)
        info[pv] = {"total": tot, "got": len(it), "full": full}
    seen, uniq = set(), []
    for r in rows:
        k = (cell(r.get("cltrMngNo")), cell(r.get("pbctCdtnNo")))
        if k in seen:
            continue
        seen.add(k)
        uniq.append(r)
    uniq.sort(key=lambda r: (cell(r.get("cltrMngNo")), cell(r.get("pbctCdtnNo")).zfill(12)))
    if all(v["full"] for v in info.values()) and uniq:
        write_rows(DIR / "items.csv.gz", uniq, first=("_pvct",))
    log["items"] = {"q": info, "rows": len(uniq), "items": len({r.get("cltrMngNo") for r in uniq}), "saved": all(v["full"] for v in info.values())}
    return uniq


def ym_list(a, b):
    y, m = int(a[:4]), int(a[4:])
    out = []
    while (y, m) <= (int(b[:4]), int(b[4:])):
        out.append("%d%02d" % (y, m))
        m += 1
        if m == 13:
            y, m = y + 1, 1
    return out


def run_stats(log):
    """지역별·용도별 입찰 통계(캠코 물건 4개 재산유형, 이용기관 물건): 해마다·달마다, 가장 이른 해부터. 지난 달은 다시 부르지 않는다."""
    lm = NOW.strftime("%Y%m")
    recent = set(ym_list((NOW.replace(day=1) - timedelta(days=62)).strftime("%Y%m"), lm))
    years = [str(y) for y in range(2002, NOW.year + 1)]
    for svc, codes, org_op in (("st_rg", ("0021", "0024", "0025", "0026"), "OnbidClarBidStatsSrvc/getOrgCltrClarStats"),
                               ("st_us", ("0041", "0044", "0045", "0046"), "OnbidUsgBidStatsSrvc/getOrgCltrUsgStats")):
        p = DIR / ("stats_%s.csv.gz" % svc)
        have = read_rows(p)
        done = {(r["_op"], r["statsTypeCd_q"], r["inqPerd_q"]) for r in have}
        keep = [r for r in have if r["inqPerd_q"] not in recent and r["inqPerd_q"] != str(NOW.year)]
        done = {k for k in done if k[2] not in recent and k[2] != str(NOW.year)}
        new, st = [], {"calls0": CALLS.get(svc, 0)}
        kamco = SVC[svc]
        tasks = [("kamco", c, y) for c in codes for y in years]
        try:
            # 1) 해마다(모든 유형) → 2) 달마다(자료가 있는 해부터) → 3) 이용기관 물건(해마다 → 달마다)
            yearly = {}
            for op, c, y in tasks:
                if (op, c, y) in done:
                    yearly[(c, y)] = any(r for r in have if r["_op"] == op and r["statsTypeCd_q"] == c and r["inqPerd_q"] == y and (r.get("pbctCltrCnt") or "0") not in ("0", ""))
                    continue
                it, tot, full = all_pages(svc, {"statsTypeCd": c, "inqPerd": y}, rows=100)
                for x in it:
                    x.update(_op=op, statsTypeCd_q=c, inqPerd_q=y)
                new.extend(it)
                yearly[(c, y)] = any((x.get("pbctCltrCnt") or 0) for x in it)
            for c in codes:
                ys = [y for y in years if yearly.get((c, y))]
                if not ys:
                    continue
                for ym in reversed(ym_list(ys[0] + "01", lm)):
                    if ("kamco", c, ym) in done:
                        continue
                    it, tot, full = all_pages(svc, {"statsTypeCd": c, "inqPerd": ym}, rows=100)
                    for x in it:
                        x.update(_op="kamco", statsTypeCd_q=c, inqPerd_q=ym)
                    new.extend(it)
            SVC[svc + "_org"] = (kamco[0], org_op, kamco[2] + "(이용기관)")
            for y in years:
                if ("org", "", y) in done:
                    continue
                it, tot, full = all_pages(svc + "_org", {"inqPerd": y}, rows=100)
                for x in it:
                    x.update(_op="org", statsTypeCd_q="", inqPerd_q=y)
                new.extend(it)
            oy = sorted({r["inqPerd_q"] for r in have + new if r.get("_op") == "org" and len(r["inqPerd_q"]) == 4 and (cell(r.get("pbctCltrCnt")) or "0") != "0"})
            if oy:
                for ym in reversed(ym_list(oy[0] + "01", lm)):
                    if ("org", "", ym) in done:
                        continue
                    it, tot, full = all_pages(svc + "_org", {"inqPerd": ym}, rows=100)
                    for x in it:
                        x.update(_op="org", statsTypeCd_q="", inqPerd_q=ym)
                    new.extend(it)
        except Budget as e:
            st["stopped"] = str(e)
        except Exception as e:  # noqa: BLE001
            st["error"] = hide(e)[:200]
        allr = keep + [{k: cell(v) for k, v in x.items()} for x in new]
        allr.sort(key=lambda r: (r["_op"], r["statsTypeCd_q"], r["inqPerd_q"], cell(r.get("clsCdNm"))))
        if allr:
            write_rows(p, allr, first=("_op", "statsTypeCd_q", "inqPerd_q"))
        st.update(rows=len(allr), new=len(new), calls=CALLS.get(svc, 0) - st["calls0"])
        log[svc] = st


# 입찰 결과: 달마다 전체를 받아 (1) 묶음 집계(시도·시군구·용도·재산유형·결과별 건수·금액 합계)와 (2) 낙찰된 줄(항목 그대로)을 남긴다.
WIN_COLS = ["cltrMngNo", "pbctCdtnNo", "onbidCltrno", "onbidPbancNo", "pbctNo", "pbctNsq", "pbctsn", "prptDivCd", "prptDivNm", "dspsMthodCd", "dspsMthodNm",
            "cltrUsgLclsCtgrId", "cltrUsgMclsCtgrId", "cltrUsgSclsCtgrId", "cltrUsgMclsCtgrNm", "cltrUsgSclsCtgrNm", "onbidCltrNm", "landSqms", "bldSqms",
            "apslEvlAmt", "lowstBidPrcIndctCont", "apslPrcCtrsLowstBidRto", "frstCtrsLowstBidPrcRto", "feeRate", "scfbAmt", "apslPrcCtrsScfbPrcRto",
            "lowstBidCtrsScfbPrcRto", "cltrOpbdDt", "pbctStatCd", "pbctStatNm", "vldBddrNope", "nfctBddrNope"]
SIDO_ABBR = {"서울": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "인천": "인천광역시", "광주": "광주광역시", "대전": "대전광역시", "울산": "울산광역시",
             "세종": "세종특별자치시", "경기": "경기도", "강원": "강원특별자치도", "충북": "충청북도", "충남": "충청남도", "전북": "전북특별자치도", "전남": "전라남도",
             "경북": "경상북도", "경남": "경상남도", "제주": "제주특별자치도", "강원도": "강원특별자치도", "전라북도": "전북특별자치도", "제주도": "제주특별자치도"}


def addr_sido_sgg(name):
    """물건명 앞머리('경북 영천시 …', '인천광역시 영종구 …') → (시도 이름, 시군구 이름). 모르면 빈칸."""
    parts = (name or "").replace("*", " ").split()
    if not parts:
        return "", ""
    sd = SIDO_ABBR.get(parts[0], parts[0] if re.search(r"(특별시|광역시|특별자치시|특별자치도|도|통합특별시)$", parts[0]) else "")
    if not sd:
        return "", ""
    sg = ""
    if len(parts) > 1 and re.search(r"(시|군|구)$", parts[1]):
        sg = parts[1]
        if len(parts) > 2 and parts[1].endswith("시") and re.search(r"구$", parts[2]):
            sg = parts[1] + " " + parts[2]
    return sd, sg


def num(v):
    try:
        return float(str(v).replace(",", "").strip())
    except (TypeError, ValueError):
        return 0.0


def run_results(log):
    lm = NOW.strftime("%Y%m")
    idx_p = DIR / "rslt_index.csv"
    idx = {}
    if idx_p.exists():
        with open(idx_p, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                idx[r["ym"]] = r
    stale = (NOW - timedelta(days=6)).strftime("%Y-%m-%d")
    recent = set(ym_list((NOW.replace(day=1) - timedelta(days=62)).strftime("%Y%m"), lm))
    first = os.environ.get("ONBID_FIRST", "200201")
    months = list(reversed(ym_list(first, lm)))
    # 가장 이른 달: 결과가 0건인 달이 연달아 6번이면 그 앞은 없는 것으로(기록에 남김)
    zero_run = 0
    agg_p, st = DIR / "rslt_agg.csv.gz", {"calls0": CALLS.get("rslt", 0), "months": []}
    agg = {}
    for r in read_rows(agg_p):
        agg.setdefault(r["ym"], []).append(r)
    wins = {}
    try:
        for ym in months:
            if ym in idx and ym not in recent:
                zero_run = zero_run + 1 if idx[ym].get("total") == "0" else 0
                if zero_run >= 6:
                    break
                continue
            if ym in idx and ym in recent and (idx[ym].get("fetched") or "") >= stale and ym != lm:
                continue
            y, m = int(ym[:4]), int(ym[4:])
            end = (datetime(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1)).strftime("%Y%m%d")
            it, tot, full = all_pages("rslt", {"cltrTypeCd": "0001", "prptDivCd": PRPT_ALL, "opbdDtStart": ym + "01", "opbdDtEnd": end})
            if not full:
                st["months"].append([ym, "덜 받음", len(it), tot])
                break
            groups = {}
            win = []
            for x in it:
                scrub(x)
                sd, sg = addr_sido_sgg(x.get("onbidCltrNm"))
                k = (sd, sg, cell(x.get("cltrUsgMclsCtgrNm")), cell(x.get("cltrUsgSclsCtgrNm")), cell(x.get("prptDivCd")), cell(x.get("dspsMthodCd")), cell(x.get("pbctStatCd")))
                g = groups.setdefault(k, [0, 0.0, 0.0, 0.0, 0, 0.0, 0.0, 0])
                g[0] += 1
                g[1] += num(x.get("apslEvlAmt"))
                g[2] += num(x.get("lowstBidPrcIndctCont"))
                g[3] += num(x.get("scfbAmt"))
                g[4] += int(num(x.get("vldBddrNope")))
                ra, rl = num(x.get("apslPrcCtrsScfbPrcRto")), num(x.get("lowstBidCtrsScfbPrcRto"))
                if ra > 0:  # 낙찰가율(물건마다): 평균을 내려고 합과 개수
                    g[5] += ra
                    g[6] += rl
                    g[7] += 1
                if cell(x.get("pbctStatCd")) == "0010":
                    win.append(x)
            agg[ym] = [{"ym": ym, "sido": k[0], "sgg": k[1], "usg_m": k[2], "usg_s": k[3], "prpt": k[4], "dsps": k[5], "stat": k[6], "n": v[0],
                        "apsl": "%d" % v[1], "lowst": "%d" % v[2], "scfb": "%d" % v[3], "bidders": v[4],
                        "ra_sum": "%.2f" % v[5], "rl_sum": "%.2f" % v[6], "ra_n": v[7]} for k, v in sorted(groups.items())]
            wins.setdefault(ym[:4], {})[ym] = win
            idx[ym] = {"ym": ym, "total": tot or 0, "rows": len(it), "wins": len(win), "fetched": NOW.strftime("%Y-%m-%d")}
            st["months"].append([ym, len(it), len(win)])
            zero_run = zero_run + 1 if not it else 0
            if zero_run >= 6:
                break
    except Budget as e:
        st["stopped"] = str(e)
    except Exception as e:  # noqa: BLE001
        st["error"] = hide(e)[:200]
    # 저장: 묶음 집계(전체 한 파일), 낙찰 줄(해마다 한 파일), 받은 달 목록
    allg = [r for ym in sorted(agg) for r in agg[ym]]
    if allg:
        write_rows(agg_p, allg, cols=["ym", "sido", "sgg", "usg_m", "usg_s", "prpt", "dsps", "stat", "n", "apsl", "lowst", "scfb", "bidders", "ra_sum", "rl_sum", "ra_n"])
    for y, bym in wins.items():
        p = DIR / ("win_%s.csv.gz" % y)
        old = [r for r in read_rows(p) if r.get("cltrOpbdDt", "")[:6] not in bym]
        rows = old + [x for ym in sorted(bym) for x in bym[ym]]
        rows.sort(key=lambda r: (cell(r.get("cltrOpbdDt")), cell(r.get("cltrMngNo")), cell(r.get("pbctCdtnNo")).zfill(12)))
        write_rows(p, rows, cols=WIN_COLS)
    with open(idx_p, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["ym", "total", "rows", "wins", "fetched"])
        for ym in sorted(idx):
            r = idx[ym]
            w.writerow([ym, r["total"], r["rows"], r["wins"], r["fetched"]])
    st.update(calls=CALLS.get("rslt", 0) - st["calls0"], months_done=len(idx), first_done=min(idx) if idx else None)
    st["months"] = st["months"][:60]
    log["rslt"] = st


DTL_COLS = ["cltrMngNo", "pbctCdtnNo", "zadrNm", "cltrRadr", "utlzPscdCont", "locVntyPscdCont", "sqms", "frstPbancYmd", "fetched"]


def run_detail(log, items):
    """물건상세: 지번·도로명 주소, 이용현황, 위치 및 부근현황, 면적 내역만(임대차·권리·점유 내역은 받지 않음). 새 물건부터 한도 안에서."""
    p = DIR / "dtl.csv.gz"
    have = {r["cltrMngNo"]: r for r in read_rows(p)}
    live = {}
    for r in items:
        cm = cell(r.get("cltrMngNo"))
        if cm and cm not in have and cm not in live and cell(r.get("pbctStatCd")) in ("0001", "0002", "0003", "0006", "0009"):
            live[cm] = cell(r.get("pbctCdtnNo"))
    st = {"todo": len(live), "got": 0}
    try:
        for cm, pc in sorted(live.items(), key=lambda kv: kv[0], reverse=True):
            it, tot, _ = capi("dtl", {"cltrMngNo": cm, "pbctCdtnNo": pc} if pc else {"cltrMngNo": cm}, rows=10)
            if not it:
                continue
            x = it[0]
            sq = "; ".join("%s %s" % (cell(s.get("clandCont")), cell(s.get("sqmsCont"))) for s in (x.get("sqmsList") or []) if isinstance(s, dict))
            have[cm] = {"cltrMngNo": cm, "pbctCdtnNo": pc, "zadrNm": cell(x.get("zadrNm")), "cltrRadr": cell(x.get("cltrRadr")),
                        "utlzPscdCont": cell(x.get("utlzPscdCont"))[:300], "locVntyPscdCont": cell(x.get("locVntyPscdCont"))[:300], "sqms": sq[:300],
                        "frstPbancYmd": cell(x.get("frstPbancYmd")), "fetched": NOW.strftime("%Y-%m-%d")}
            st["got"] += 1
    except Budget as e:
        st["stopped"] = str(e)
    except Exception as e:  # noqa: BLE001
        st["error"] = hide(e)[:200]
    cur = {cell(r.get("cltrMngNo")) for r in items}
    rows = [have[k] for k in sorted(have) if k in cur or not items]
    if rows:
        write_rows(p, rows, cols=DTL_COLS)
    st["rows"] = len(rows)
    log["dtl"] = st


# ───────── 정부재산(국유일반재산·친일귀속재산), 순위 물건, 공고 목록 ─────────
GOV_STAT = {"0001": "사용중인재산", "0002": "매각제한재산", "0003": "매각(입찰)검토재산", "0004": "대부(입찰)검토재산",
            "0007": "사용중인재산(대부/수의)", "0008": "사용중인재산(대부/입찰)"}
GOV_LIST = ("0003", "0004")  # 목록은 매각·대부(입찰) 검토 대상만(나머지는 시도·관리상태별 건수만)


def run_gov(log):
    """국유일반재산: 시도 × 관리상태 건수(한 줄씩 불러 전체 건수), 매각·대부 검토 대상은 목록 전부. 친일귀속재산: 시도마다 목록 전부.
    공유일반재산(15157725)은 시도 이름으로 불러도 0건이라(2026-11-30 확인) 건수만 기록한다."""
    st = {"counts": 0, "rows": 0}
    counts, rows, rows_j, pcount = [], [], [], []
    try:
        for sd in SIDO_FULL:
            for c in GOV_STAT:
                it, tot, _ = capi("gov_k", {"sdnm": sd, "mngStatCd": c}, rows=1)
                counts.append({"sdnm": sd, "mngStatCd": c, "mngStatNm": GOV_STAT[c], "total": tot or 0})
            for c in GOV_LIST:
                it, tot, full = all_pages("gov_k", {"sdnm": sd, "mngStatCd": c}, rows=1000)
                for x in it:
                    x.update(_sdnm=sd, _stat=c)
                rows.extend(it)
            it, tot, full = all_pages("gov_j", {"sdnm": sd}, rows=1000)
            for x in it:
                x.update(_sdnm=sd)
            rows_j.extend(it)
            it, tot, _ = capi("gov_p", {"sdnm": sd}, rows=1)
            pcount.append({"sdnm": sd, "total": tot or 0, "n": len(it)})
        done = True
    except Budget as e:
        st["stopped"] = str(e)
        done = False
    except Exception as e:  # noqa: BLE001
        st["error"] = hide(e)[:200]
        done = False
    if done:  # 시도 전부를 받았을 때만 바꾼다(반쯤 받은 목록으로 지난 목록을 덮지 않게)
        write_rows(DIR / "gov_counts.csv.gz", counts, cols=["sdnm", "mngStatCd", "mngStatNm", "total"])
        write_rows(DIR / "gov_k.csv.gz", rows, first=("_sdnm", "_stat"))
        write_rows(DIR / "gov_j.csv.gz", rows_j, first=("_sdnm",))
        st.update(counts=len(counts), rows=len(rows), rows_j=len(rows_j), gov_p=pcount, fetched=NOW.strftime("%Y-%m-%d"))
    log["gov"] = st


RANKS = {"rank_v": "조회수", "rank_i": "관심 물건", "rank_d": "저감률"}


def run_rank(log):
    """순위 물건(부동산): 조회수·관심 물건·저감률 상위(서비스가 주는 만큼, 지금 20개씩). 날마다 그날 목록으로 바꾼다."""
    rows, st = [], {}
    for k, nm in RANKS.items():
        try:
            it, tot, _ = capi(k, {"cltrDivNm": "부동산"}, rows=100)
            for x in it:
                scrub(x)
                x.update(_rank=k, _fetched=NOW.strftime("%Y-%m-%d"))
            rows.extend(it)
            st[k] = len(it)
        except (Budget, ApiErr, RuntimeError) as e:
            st[k] = "실패: " + hide(e)[:120]
    if rows and all(isinstance(v, int) for v in st.values()):
        write_rows(DIR / "rank.csv.gz", rows, first=("_rank", "_fetched"))
    log["rank"] = st


PBANC_DROP = ("rspbSbrNm",)  # 담당자 이름이 들어갈 수 있는 칸은 받지 않는다


def run_pbanc(log):
    """공고 목록(부동산): 개찰일이 지난 30일부터 앞으로 90일까지. 공고명에 소유자 등 사람을 가리키는 말이 있으면 비우고, 기관 이름은 기관으로 보이는 것만."""
    a, b = (NOW - timedelta(days=30)).strftime("%Y%m%d"), (NOW + timedelta(days=90)).strftime("%Y%m%d")
    st = {"from": a, "to": b}
    try:
        it, tot, full = all_pages("pb", {"cltrTypeCd": "0001", "prptDivCd": PRPT_ALL, "opbdDtStart": a, "opbdDtEnd": b}, rows=1000)
        out = []
        for x in it:
            for k in PBANC_DROP:
                x.pop(k, None)
            if PERSON_HINT.search(cell(x.get("onbidPbancNm"))):
                x["onbidPbancNm"] = ""
            if cell(x.get("orgNm")):
                x["orgNm"] = org_ok(cell(x.get("orgNm")))
            out.append(x)
        out.sort(key=lambda r: (cell(r.get("cltrBidBgngDt")), cell(r.get("pbancMngNo"))))
        st.update(total=tot, rows=len(out), full=full)
        if full and out:
            write_rows(DIR / "pbanc.csv.gz", out)
            st["fetched"] = NOW.strftime("%Y-%m-%d")
    except Budget as e:
        st["stopped"] = str(e)
    except Exception as e:  # noqa: BLE001
        st["error"] = hide(e)[:200]
    log["pbanc"] = st


def run():
    """ONBID_PARTS(띄어 적기, 기본 전부): items stats rslt dtl files gov rank pbanc"""
    DIR.mkdir(parents=True, exist_ok=True)
    parts = os.environ.get("ONBID_PARTS", "items stats rslt dtl files gov rank pbanc").split()
    try:  # 지난 기록에 이번에 받은 부분만 덮어쓴다(요일마다 받는 부분이 달라서)
        log = json.loads((DIR / "log.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        log = {}
    log.update(run=NOW.isoformat(), parts=parts)
    items = []
    if "items" in parts:
        try:
            items = run_items(log)
            log["items"]["run"] = NOW.isoformat()
        except Budget as e:
            log["items"] = {"stopped": str(e)}
        except Exception as e:  # noqa: BLE001
            log["items"] = {"error": hide(e)[:300]}
    for part, fn in (("rank", run_rank), ("pbanc", run_pbanc), ("gov", run_gov)):
        if part in parts:
            fn(log)
    if "files" in parts:
        log["files"] = job_files()
    if "stats" in parts:
        run_stats(log)
    if "rslt" in parts:
        run_results(log)
    if "dtl" in parts:
        if not items:
            items = read_rows(DIR / "items.csv.gz")
        run_detail(log, items)
    log["calls"] = dict(CALLS)
    log["stopped"] = dict(STOP)
    log["finished"] = datetime.now(KST).isoformat()
    (DIR / "log.json").write_text(json.dumps(log, ensure_ascii=False, indent=1), encoding="utf-8")
    # 화면 자료 묶기(scripts/build_auction.py)
    try:
        import importlib
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        ba = importlib.import_module("build_auction")
        log["build"] = ba.main()
    except Exception as e:  # noqa: BLE001
        log["build"] = {"error": hide(e)[:300]}
    return {k: (v if k not in ("files",) else {n: {kk: vv for kk, vv in x.items() if kk != "head"} for n, x in v.items()}) for k, v in log.items()}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    m = os.environ.get("ONBID", "probe")
    print(json.dumps(probe() if m == "probe" else job_files() if m == "files" else run(), ensure_ascii=False)[:4000])
