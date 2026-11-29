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
         "kamco_usage_code": ("15121030", "온비드 용도별 코드정보")}
CALLS = {}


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
    CALLS[svc] = CALLS.get(svc, 0) + 1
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


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    m = os.environ.get("ONBID", "probe")
    print(json.dumps(probe() if m == "probe" else job_files(), ensure_ascii=False)[:2000])
