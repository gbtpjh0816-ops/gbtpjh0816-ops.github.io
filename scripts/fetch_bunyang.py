"""분양·임대 공고(청약홈·LH) 오픈API 받기 → data/raw/place/bunyang/

GitHub 작업 환경에서 실행한다(인증키는 환경변수 DATA_GO_KR_KEY, 기록에 남기지 않음). 표준 라이브러리만 쓴다.
공공데이터포털에서 활용 승인된 5개 서비스(개발 계정, 2026-12-01 승인):
  15098547 한국부동산원_청약홈 분양정보 조회 서비스                 api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/…
  15098905 한국부동산원_청약홈 청약접수 경쟁률 및 특별공급 신청현황 조회 서비스  api.odcloud.kr/api/ApplyhomeInfoCmpetRtSvc/v1/…
  15058530 한국토지주택공사_분양임대공고문 조회 서비스              apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1
  15057999 한국토지주택공사_분양임대공고별 상세정보 조회 서비스      apis.data.go.kr/B552555/lhLeaseNoticeDtlInfo1/getLeaseNoticeDtlInfo1
  15056765 한국토지주택공사 분양임대공고별 공급정보 조회 서비스      apis.data.go.kr/B552555/lhLeaseNoticeSplInfo1/getLeaseNoticeSplInfo1
BUNYANG=probe 는 명세·응답 모양만 남긴다(data/raw/place/bunyang/probe.json).
"""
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
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / "data" / "raw" / "place" / "bunyang"
UA = {"User-Agent": "Mozilla/5.0 (public data fetch)"}
KST = timezone(timedelta(hours=9))
NOW = datetime.now(KST)
CH = "https://api.odcloud.kr/api/"
LH = "https://apis.data.go.kr/B552555/"
PKS = {"15098547": "청약홈 분양정보", "15098905": "청약홈 경쟁률·특별공급 신청현황", "15058530": "LH 분양임대공고문",
       "15057999": "LH 공고별 상세정보", "15056765": "LH 공고별 공급정보"}
CALLS = {}


def hide(s):
    s = str(s)
    for k in {KEY, urllib.parse.quote(KEY, safe=""), urllib.parse.quote(urllib.parse.unquote(KEY), safe="")}:
        if k:
            s = s.replace(k, "***")
    return s


def keyq():
    return KEY if "%" in KEY else urllib.parse.quote(KEY, safe="")


def http(url, tries=3, timeout=60):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            body = b""
            try:
                body = e.read()[:800]
            except Exception:  # noqa: BLE001
                pass
            last = "HTTP %s %s" % (e.code, body.decode("utf-8", "replace")[:300])
            if e.code in (400, 401, 403, 404):
                return e.code, body
        except Exception as e:  # noqa: BLE001
            last = str(e)[:200]
        time.sleep(2 + 3 * i)
    raise RuntimeError(hide(last))


def q(params):
    return "&".join("%s=%s" % (urllib.parse.quote(k, safe=""), urllib.parse.quote(str(v), safe="")) for k, v in params.items())


def call(base, path, params, key_name="serviceKey"):
    """한 번 부르기 → (HTTP 상태, 응답 JSON 또는 글자)."""
    svc = path.split("/")[0]
    CALLS[svc] = CALLS.get(svc, 0) + 1
    url = base + path + "?" + key_name + "=" + keyq() + ("&" + q(params) if params else "")
    st, b = http(url)
    t = b.decode("utf-8", "replace")
    try:
        return st, json.loads(t)
    except ValueError:
        return st, hide(t[:1500])


def docx_text(b):
    try:
        z = zipfile.ZipFile(io.BytesIO(b))
        x = z.read("word/document.xml").decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        return "docx 아님: " + str(e)[:100]
    x = re.sub(r"</w:p>", "\n", x)
    x = re.sub(r"</w:tc>", " | ", x)
    x = re.sub(r"<[^>]+>", "", x)
    return re.sub(r"[ \t]+", " ", x)


def page_meta(pk):
    """자료 화면에서 명세 주소·참고문서를 찾는다."""
    o = {}
    try:
        st, b = http("https://www.data.go.kr/data/%s/openapi.do" % pk, tries=2)
        h = b.decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        return {"error": hide(e)}
    o["len"] = len(h)
    o["swagger_urls"] = sorted(set(re.findall(r"https?://[^\s\"'<>]*(?:swagger|api-docs|oas|infuser)[^\s\"'<>]*", h)))[:10]
    o["atch"] = sorted(set(re.findall(r"atchFileId[=:'\"\s,]+['\"]?(FILE_\d+)", h)))[:10]
    o["fn"] = sorted(set(re.findall(r"(fn_\w*[Dd]own\w*\([^)]{0,120}\))", h)))[:10]
    o["snip"] = [hide(h[max(0, m.start() - 300): m.start() + 600]) for m in list(re.finditer(r"참고문서|활용가이드|swaggerUrl|swaggerJson", h))[:6]]
    m = re.search(r"swaggerJson\s*=\s*(`|'|\")(.*?)\1\s*;", h, re.S)
    if m:
        for cand in (m.group(2), m.group(2).replace('\\"', '"').replace("\\'", "'")):
            try:
                o["spec"] = json.loads(cand)
                break
            except ValueError:
                pass
    for u in o["swagger_urls"]:
        if "spec" in o:
            break
        try:
            st, b = http(u.replace("&amp;", "&"), tries=2)
            o["spec"] = json.loads(b.decode("utf-8", "replace"))
            o["spec_url"] = u
        except Exception as e:  # noqa: BLE001
            o.setdefault("spec_err", []).append([u, hide(e)[:200]])
    for a in o["atch"][:3]:
        for sn in ("1", "0"):
            try:
                st, b = http("https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=%s&fileDetailSn=%s" % (a, sn), tries=1, timeout=60)
                if st == 200 and b[:2] == b"PK":
                    o.setdefault("docs", {})[a + "/" + sn] = docx_text(b)[:60000]
                    break
                o.setdefault("doc_err", {})[a + "/" + sn] = [st, len(b), b[:80].decode("latin-1")]
            except Exception as e:  # noqa: BLE001
                o.setdefault("doc_err", {})[a + "/" + sn] = hide(e)[:200]
    return o


def shape(j, n=3):
    """응답 모양: 위 단계 열쇠와 목록마다 앞 n건."""
    if isinstance(j, dict):
        return {k: (v[:n] if isinstance(v, list) else shape(v, n) if isinstance(v, dict) else v) for k, v in j.items()}
    if isinstance(j, list):
        return [shape(x, n) for x in j[:n + 2]]
    return j


CH_DETAIL = ["getAPTLttotPblancDetail", "getUrbtyOfctlLttotPblancDetail", "getRemndrLttotPblancDetail",
             "getPblPvtRentLttotPblancDetail", "getOPTLttotPblancDetail", "getCancResplLttotPblancDetail"]
CH_CMPET = ["getAPTLttotPblancCmpet", "getUrbtyOfctlLttotPblancCmpet", "getPblPvtRentLttotPblancCmpet", "getCancResplLttotPblancCmpet",
            "getRemndrLttotPblancCmpet", "getAptLttotPblancScore", "getOPTLttotPblancCmpet", "getAPTSpsplyReqstStus"]


def probe():
    DIR.mkdir(parents=True, exist_ok=True)
    out = {"run": NOW.isoformat(), "pages": {}, "ch": {}, "lh": {}}
    for pk in PKS:
        out["pages"][pk] = page_meta(pk)
        print("PAGE", pk, {k: (len(v) if isinstance(v, (list, dict, str)) else v) for k, v in out["pages"][pk].items()}, flush=True)
    since = (NOW - timedelta(days=60)).strftime("%Y-%m-%d")
    for op in CH_DETAIL:
        r = out["ch"][op] = {}
        try:
            st, j = call(CH, "ApplyhomeInfoDetailSvc/v1/" + op, {"page": 1, "perPage": 3, "cond[RCRIT_PBLANC_DE::GTE]": since})
            r["status"], r["resp"] = st, shape(j)
            st2, j2 = call(CH, "ApplyhomeInfoDetailSvc/v1/" + op, {"page": 1, "perPage": 1})
            r["all"] = {k: j2.get(k) for k in ("totalCount", "matchCount", "currentCount")} if isinstance(j2, dict) else hide(str(j2)[:300])
            it = (j.get("data") or [None])[0] if isinstance(j, dict) else None
            if it:
                mop = op.replace("Detail", "Mdl")
                st3, j3 = call(CH, "ApplyhomeInfoDetailSvc/v1/" + mop, {"page": 1, "perPage": 20, "cond[HOUSE_MANAGE_NO::EQ]": it.get("HOUSE_MANAGE_NO"), "cond[PBLANC_NO::EQ]": it.get("PBLANC_NO")})
                out["ch"][mop] = {"status": st3, "resp": shape(j3, 6)}
                for cop in CH_CMPET:
                    st4, j4 = call(CH, "ApplyhomeInfoCmpetRtSvc/v1/" + cop, {"page": 1, "perPage": 5, "cond[HOUSE_MANAGE_NO::EQ]": it.get("HOUSE_MANAGE_NO")})
                    out["ch"].setdefault(cop, {})["by_" + op] = {"status": st4, "resp": shape(j4, 5)}
        except Exception as e:  # noqa: BLE001
            r["error"] = hide(e)
        print("CH", op, json.dumps({k: (v if k != "resp" else str(v)[:300]) for k, v in r.items()}, ensure_ascii=False)[:700], flush=True)
    for cop in CH_CMPET:
        r = out["ch"].setdefault(cop, {})
        try:
            st, j = call(CH, "ApplyhomeInfoCmpetRtSvc/v1/" + cop, {"page": 1, "perPage": 3})
            r["status"], r["resp"] = st, shape(j)
        except Exception as e:  # noqa: BLE001
            r["error"] = hide(e)
        print("CMPET", cop, str(r.get("resp") or r.get("error"))[:600], flush=True)
    # LH: 공고 목록(유형마다) → 공고마다 상세·공급정보
    d0, d1 = (NOW - timedelta(days=90)).strftime("%Y.%m.%d"), (NOW + timedelta(days=120)).strftime("%Y.%m.%d")
    for tp in ["", "01", "05", "06", "13", "22", "39"]:
        r = out["lh"]["list_" + (tp or "all")] = {}
        prm = {"PG_SZ": 5, "PAGE": 1, "PAN_NT_ST_DT": d0, "CLSG_DT": d1}
        if tp:
            prm["UPP_AIS_TP_CD"] = tp
        try:
            st, j = call(LH, "lhLeaseNoticeInfo1/lhLeaseNoticeInfo1", prm)
            r["status"], r["resp"] = st, shape(j, 5)
            items = []
            if isinstance(j, list):
                for blk in j:
                    if isinstance(blk, dict):
                        for v in blk.values():
                            if isinstance(v, list) and v and isinstance(v[0], dict) and "PAN_ID" in v[0]:
                                items = v
            for it in items[:2]:
                p2 = {k: it.get(k) for k in ("SPL_INF_TP_CD", "CCR_CNNT_SYS_DS_CD", "PAN_ID", "UPP_AIS_TP_CD", "AIS_TP_CD") if it.get(k) not in (None, "")}
                for nm, path in (("dtl", "lhLeaseNoticeDtlInfo1/getLeaseNoticeDtlInfo1"), ("spl", "lhLeaseNoticeSplInfo1/getLeaseNoticeSplInfo1")):
                    try:
                        st5, j5 = call(LH, path, p2)
                        r.setdefault(nm, []).append({"params": p2, "status": st5, "resp": shape(j5, 8)})
                    except Exception as e:  # noqa: BLE001
                        r.setdefault(nm, []).append({"params": p2, "error": hide(e)})
                    time.sleep(0.2)
        except Exception as e:  # noqa: BLE001
            r["error"] = hide(e)
        print("LH", tp or "all", str(r.get("resp") or r.get("error"))[:700], flush=True)
    # 목록 날짜 조건의 뜻: 게시일 범위를 넓혀 전체 건수
    for nm, prm in (("y1", {"PAN_NT_ST_DT": (NOW - timedelta(days=365)).strftime("%Y.%m.%d"), "CLSG_DT": (NOW + timedelta(days=365)).strftime("%Y.%m.%d")}),
                    ("ss", {"PAN_NT_ST_DT": (NOW - timedelta(days=365)).strftime("%Y.%m.%d"), "CLSG_DT": (NOW + timedelta(days=365)).strftime("%Y.%m.%d"), "PAN_SS": "접수중"}),
                    ("dash", {"PAN_NT_ST_DT": (NOW - timedelta(days=30)).strftime("%Y-%m-%d"), "CLSG_DT": (NOW + timedelta(days=30)).strftime("%Y-%m-%d")}),
                    ("big", {"PAN_NT_ST_DT": (NOW - timedelta(days=30)).strftime("%Y.%m.%d"), "CLSG_DT": (NOW + timedelta(days=60)).strftime("%Y.%m.%d"), "PG_SZ": 1000})):
        try:
            p = {"PG_SZ": 3, "PAGE": 1}
            p.update(prm)
            st, j = call(LH, "lhLeaseNoticeInfo1/lhLeaseNoticeInfo1", p)
            out["lh"]["q_" + nm] = {"params": prm, "status": st, "resp": shape(j, 3) if nm != "big" else None,
                                    "n": sum(len(v) for b in (j if isinstance(j, list) else []) if isinstance(b, dict) for v in b.values() if isinstance(v, list) and v and isinstance(v[0], dict) and "PAN_ID" in v[0])}
        except Exception as e:  # noqa: BLE001
            out["lh"]["q_" + nm] = {"error": hide(e)}
        print("LHQ", nm, str(out["lh"]["q_" + nm])[:500], flush=True)
    out["calls"] = CALLS
    (DIR / "probe.json").write_text(hide(json.dumps(out, ensure_ascii=False, indent=1)), encoding="utf-8")
    return {"calls": CALLS}


if __name__ == "__main__":
    mode = os.environ.get("BUNYANG", "probe")
    print(probe() if mode == "probe" else "unknown mode")
