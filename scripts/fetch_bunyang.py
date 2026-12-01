"""분양·임대 공고(청약홈·LH) 오픈API 받기 → data/raw/place/bunyang/

GitHub 작업 환경에서 실행한다(인증키는 환경변수 DATA_GO_KR_KEY, 기록에 남기지 않음). 표준 라이브러리만 쓴다.
공공데이터포털에서 활용 승인된 5개 서비스(개발 계정, 2026-12-01 승인):
  15098547 한국부동산원_청약홈 분양정보 조회 서비스                 api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/…
  15098905 한국부동산원_청약홈 청약접수 경쟁률 및 특별공급 신청현황 조회 서비스  api.odcloud.kr/api/ApplyhomeInfoCmpetRtSvc/v1/…
  15058530 한국토지주택공사_분양임대공고문 조회 서비스              apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1
  15057999 한국토지주택공사_분양임대공고별 상세정보 조회 서비스      apis.data.go.kr/B552555/lhLeaseNoticeDtlInfo1/getLeaseNoticeDtlInfo1
  15056765 한국토지주택공사 분양임대공고별 공급정보 조회 서비스      apis.data.go.kr/B552555/lhLeaseNoticeSplInfo1/getLeaseNoticeSplInfo1
BUNYANG=probe 는 명세·응답 모양만 남긴다(data/raw/place/bunyang/probe.json).
BUNYANG=run(기본 일): 받은 항목 이름 그대로 저장
  청약홈  ch_<기능>.csv.gz   분양정보 5종(모집공고일이 최근 400일 안), 주택형별 상세 5종·경쟁률 6종·당첨가점·특별공급 신청현황(그 공고의 것만)
  LH      lh_list.csv.gz     공고 목록(게시일 최근 400일 + 그 전 공고 가운데 마감 전·공고중·접수중·정정공고중)
          lh_dtl.csv.gz      공고별 상세(일정·단지·계약 장소·첨부 등, 지금 진행 중인 공고만; 데이터셋 이름을 첫 열에)
          lh_spl.csv.gz      공고별 공급정보(주택형·세대수·분양가·보증금·월임대료, 필지·예정가격 등, 진행 중인 공고만)
          lh_labels.json     LH 응답의 데이터셋별 항목 한글 이름(응답의 …Nm 블록 그대로)
  log.json                 부른 횟수·건수·받은 시각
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
import threading  # noqa: E402
LOCK = threading.Lock()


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
    with LOCK:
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


def lh_items(j):
    out = []
    if isinstance(j, list):
        for blk in j:
            if isinstance(blk, dict):
                for v in blk.values():
                    if isinstance(v, list) and v and isinstance(v[0], dict) and "PAN_ID" in v[0]:
                        out += v
    return out


def lh_sch(j):
    if isinstance(j, list):
        for blk in j:
            if isinstance(blk, dict) and blk.get("dsSch"):
                return blk["dsSch"][0]
    return None


def probe2():
    """두 번째 확인: LH 목록의 날짜 조건 이름·형식과 가장 이른 공고, 활용가이드(참고문서) 내용, 청약홈 기능별 전체 건수와 가장 이른 모집공고일."""
    DIR.mkdir(parents=True, exist_ok=True)
    out = {"run": NOW.isoformat(), "docs": {}, "lh": {}, "ch": {}}
    for pk, fid in (("15058530", "FILE_000000003670683"), ("15057999", "FILE_000000007772400"), ("15056765", "FILE_000000003594643")):
        o = out["docs"][pk] = {}
        for u in ("https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=%s&fileDetailSn=1" % fid,
                  "https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=%s&fileDetailSn=1&insertDataPrcus=N" % fid):
            try:
                st, b = http(u, tries=2, timeout=90)
                o.setdefault("tries", []).append([u.split("?")[1], st, len(b), b[:60].decode("latin-1")])
                if st == 200 and b[:2] == b"PK":
                    o["text"] = docx_text(b)[:80000]
                    break
            except Exception as e:  # noqa: BLE001
                o.setdefault("tries", []).append([u.split("?")[1], hide(e)[:200]])
        print("DOC", pk, o.get("tries"), len(o.get("text", "")), flush=True)
    t0 = NOW.strftime("%Y%m%d")
    tests = {
        "st_ed_ymd": {"PAN_ST_DT": "20251201", "PAN_ED_DT": t0},
        "st_ed_dot": {"PAN_ST_DT": "2025.12.01", "PAN_ED_DT": NOW.strftime("%Y.%m.%d")},
        "nt_clsg_ymd": {"PAN_NT_ST_DT": "20251201", "CLSG_DT": t0},
        "st_ed_2015": {"PAN_ST_DT": "20150101", "PAN_ED_DT": t0},
        "st_ed_2020": {"PAN_ST_DT": "20200101", "PAN_ED_DT": "20201231"},
        "st_ed_future": {"PAN_ST_DT": "20251201", "PAN_ED_DT": "20271231"},
        "ss_ing": {"PAN_ST_DT": "20150101", "PAN_ED_DT": t0, "PAN_SS": "접수중"},
        "ss_pub": {"PAN_ST_DT": "20150101", "PAN_ED_DT": t0, "PAN_SS": "공고중"},
    }
    for nm, prm in tests.items():
        p = {"PG_SZ": 1000, "PAGE": 1}
        p.update(prm)
        try:
            st, j = call(LH, "lhLeaseNoticeInfo1/lhLeaseNoticeInfo1", p)
            it = lh_items(j)
            dts = sorted(x.get("PAN_NT_ST_DT") or "" for x in it)
            cl = sorted(x.get("CLSG_DT") or "" for x in it)
            out["lh"][nm] = {"params": prm, "status": st, "sch": lh_sch(j), "n": len(it), "all": it[0].get("ALL_CNT") if it else None,
                             "nt_min": dts[0] if dts else None, "nt_max": dts[-1] if dts else None, "cl_min": cl[0] if cl else None, "cl_max": cl[-1] if cl else None,
                             "ss": sorted({x.get("PAN_SS") for x in it}), "types": sorted({(x.get("UPP_AIS_TP_CD"), x.get("UPP_AIS_TP_NM"), x.get("AIS_TP_CD"), x.get("AIS_TP_CD_NM")) for x in it}),
                             "cnp": sorted({x.get("CNP_CD_NM") for x in it})}
        except Exception as e:  # noqa: BLE001
            out["lh"][nm] = {"error": hide(e)}
        print("LHQ", nm, json.dumps({k: v for k, v in out["lh"][nm].items() if k not in ("types", "cnp")}, ensure_ascii=False)[:600], flush=True)
    # 둘째 쪽(1,000건 넘을 때 쪽 넘김이 되는지)
    try:
        st, j = call(LH, "lhLeaseNoticeInfo1/lhLeaseNoticeInfo1", {"PG_SZ": 1000, "PAGE": 2, "PAN_ST_DT": "20150101", "PAN_ED_DT": t0})
        it = lh_items(j)
        out["lh"]["page2"] = {"n": len(it), "first": it[0] if it else None, "sch": lh_sch(j)}
    except Exception as e:  # noqa: BLE001
        out["lh"]["page2"] = {"error": hide(e)}
    for op in ["getAPTLttotPblancDetail", "getUrbtyOfctlLttotPblancDetail", "getRemndrLttotPblancDetail", "getPblPvtRentLttotPblancDetail", "getOPTLttotPblancDetail",
               "getAPTLttotPblancMdl", "getUrbtyOfctlLttotPblancMdl", "getRemndrLttotPblancMdl", "getPblPvtRentLttotPblancMdl", "getOPTLttotPblancMdl"] + CH_CMPET:
        svc = "ApplyhomeInfoCmpetRtSvc/v1/" if op in CH_CMPET else "ApplyhomeInfoDetailSvc/v1/"
        r = out["ch"][op] = {}
        try:
            st, j = call(CH, svc + op, {"page": 1, "perPage": 1})
            tot = j.get("totalCount") if isinstance(j, dict) else None
            r["total"], r["first"] = tot, (j.get("data") or [None])[0] if isinstance(j, dict) else str(j)[:200]
            if tot:
                st, j2 = call(CH, svc + op, {"page": tot, "perPage": 1})
                r["last"] = (j2.get("data") or [None])[0] if isinstance(j2, dict) else str(j2)[:200]
            if "Detail" in op:
                for fmt in ("%Y-%m-%d", "%Y%m%d"):
                    st, j3 = call(CH, svc + op, {"page": 1, "perPage": 1, "cond[RCRIT_PBLANC_DE::GTE]": (NOW - timedelta(days=365)).strftime(fmt)})
                    r["gte_" + fmt.replace("%", "")] = j3.get("matchCount") if isinstance(j3, dict) else str(j3)[:200]
        except Exception as e:  # noqa: BLE001
            r["error"] = hide(e)
        print("CH", op, json.dumps(r, ensure_ascii=False)[:900], flush=True)
    out["calls"] = CALLS
    (DIR / "probe2.json").write_text(hide(json.dumps(out, ensure_ascii=False, indent=1)), encoding="utf-8")
    return {"calls": CALLS}


# ───────── 매일 받기 ─────────
# 청약홈 분양정보(상세) 기능 → (짧은 이름, 모집공고일 형식, 주택형별 상세 기능, 경쟁률 등 기능들)
CH_OPS = [
    ("getAPTLttotPblancDetail", "apt", "%Y-%m-%d", "getAPTLttotPblancMdl", ["getAPTLttotPblancCmpet", "getAptLttotPblancScore", "getAPTSpsplyReqstStus"]),
    ("getUrbtyOfctlLttotPblancDetail", "urbty", "%Y-%m-%d", "getUrbtyOfctlLttotPblancMdl", ["getUrbtyOfctlLttotPblancCmpet"]),
    ("getRemndrLttotPblancDetail", "remndr", "%Y-%m-%d", "getRemndrLttotPblancMdl", ["getRemndrLttotPblancCmpet", "getCancResplLttotPblancCmpet"]),
    ("getPblPvtRentLttotPblancDetail", "pvtrent", "%Y%m%d", "getPblPvtRentLttotPblancMdl", ["getPblPvtRentLttotPblancCmpet"]),
    ("getOPTLttotPblancDetail", "opt", "%Y%m%d", "getOPTLttotPblancMdl", ["getOPTLttotPblancCmpet"]),
]
CH_SHORT = {"getAPTLttotPblancMdl": "apt_mdl", "getUrbtyOfctlLttotPblancMdl": "urbty_mdl", "getRemndrLttotPblancMdl": "remndr_mdl",
            "getPblPvtRentLttotPblancMdl": "pvtrent_mdl", "getOPTLttotPblancMdl": "opt_mdl", "getAPTLttotPblancCmpet": "apt_cmpet",
            "getAptLttotPblancScore": "apt_score", "getAPTSpsplyReqstStus": "apt_spsply", "getUrbtyOfctlLttotPblancCmpet": "urbty_cmpet",
            "getRemndrLttotPblancCmpet": "remndr_cmpet", "getCancResplLttotPblancCmpet": "canc_cmpet", "getPblPvtRentLttotPblancCmpet": "pvtrent_cmpet",
            "getOPTLttotPblancCmpet": "opt_cmpet"}
DAYS = int(os.environ.get("BUNYANG_DAYS", "400"))
PER = 1000
RUNLOG = {}


def save_csv(name, rows, lead=()):
    """행(사전) 목록 → name.csv.gz(UTF-8 BOM, 항목 이름 그대로, 처음 나온 순서). 같은 내용이면 다시 쓰지 않는다."""
    head = list(lead)
    for r in rows:
        for k in r:
            if k not in head:
                head.append(k)
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(head)
    for r in rows:
        w.writerow(["" if r.get(k) is None else str(r.get(k)).replace("\r", "") for k in head])
    data = ("﻿" + buf.getvalue()).encode("utf-8")
    p = DIR / (name + ".csv.gz")
    try:
        if gzip.decompress(p.read_bytes()) == data:
            return len(rows)
    except OSError:
        pass
    with open(p, "wb") as f:
        with gzip.GzipFile(fileobj=f, mode="wb", mtime=0) as g:
            g.write(data)
    return len(rows)


def ch_get(op, params):
    svc = "ApplyhomeInfoCmpetRtSvc/v1/" if op in CH_CMPET else "ApplyhomeInfoDetailSvc/v1/"
    for i in range(3):
        st, j = call(CH, svc + op, params)
        if isinstance(j, dict) and "data" in j:
            return j
        time.sleep(3 + 4 * i)
    raise RuntimeError("%s %s %s" % (op, st, hide(str(j)[:300])))


def ch_detail(op, fmt):
    since = (NOW - timedelta(days=DAYS)).strftime(fmt)
    rows, page = [], 1
    while True:
        j = ch_get(op, {"page": page, "perPage": PER, "cond[RCRIT_PBLANC_DE::GTE]": since})
        d = j.get("data") or []
        rows += d
        if not d or len(rows) >= (j.get("matchCount") or 0) or page > 30:
            break
        page += 1
    RUNLOG.setdefault("ch", {})[op] = {"since": since, "rows": len(rows), "match": j.get("matchCount"), "total": j.get("totalCount"), "pages": page}
    return rows


def hno(x):
    try:
        return int(str(x.get("HOUSE_MANAGE_NO") or "0"))
    except ValueError:
        return 0


def ch_paged(op, want, fill_missing=False):
    """주택형별·경쟁률 기능은 날짜 조건이 없다: 주택관리번호가 큰 것(최근)부터 쪽을 넘기며 필요한 공고 것만 남기고,
    쪽의 가장 작은 번호가 필요한 번호보다 작아지면 멈춘다. 순서가 어긋나 빠진 공고는(주택형별만) 공고마다 따로 부른다."""
    want = {str(w) for w in want if w}
    if not want:
        return []
    lo = min(int(w) for w in want)
    rows, page, seen_tot = [], 1, None
    while True:
        j = ch_get(op, {"page": page, "perPage": PER})
        d = j.get("data") or []
        seen_tot = j.get("totalCount")
        rows += [r for r in d if str(r.get("HOUSE_MANAGE_NO")) in want]
        if not d or min(hno(r) for r in d) < lo or page * PER >= (seen_tot or 0) or page > 80:
            break
        page += 1
    got = {str(r.get("HOUSE_MANAGE_NO")) for r in rows}
    miss = sorted(want - got)
    extra = 0
    if fill_missing and miss:
        for w in miss[:400]:
            j = ch_get(op, {"page": 1, "perPage": 200, "cond[HOUSE_MANAGE_NO::EQ]": w})
            rows += j.get("data") or []
            extra += 1
    RUNLOG.setdefault("ch", {})[op] = {"rows": len(rows), "pages": page, "total": seen_tot, "want": len(want), "found_by_paging": len(got),
                                      "missing_after_paging": len(miss), "single_calls": extra}
    return rows


def lh_get(path, params):
    for i in range(3):
        st, j = call(LH, path, params)
        if isinstance(j, list):
            return j
        time.sleep(3 + 4 * i)
    raise RuntimeError("%s %s %s" % (path, st, hide(str(j)[:300])))


def lh_list_all():
    """공고 목록: 게시일 최근 DAYS일(쪽 넘김) + 그 전에 게시돼 아직 마감 전·진행 중인 공고."""
    t0 = NOW.strftime("%Y%m%d")
    out, keys, q = [], set(), []

    def take(items, tag):
        n = 0
        for it in items:
            k = (it.get("PAN_ID"), it.get("CCR_CNNT_SYS_DS_CD"), it.get("UPP_AIS_TP_CD"), it.get("AIS_TP_CD"))
            if k in keys:
                continue
            keys.add(k)
            out.append(it)
            n += 1
        q.append([tag, len(items), n])

    p = 1
    while True:
        j = lh_get("lhLeaseNoticeInfo1/lhLeaseNoticeInfo1", {"PG_SZ": PER, "PAGE": p, "PAN_ST_DT": (NOW - timedelta(days=DAYS)).strftime("%Y%m%d"), "PAN_ED_DT": t0})
        it = lh_items(j)
        take(it, "recent p%d" % p)
        allc = int((it[0].get("ALL_CNT") if it else 0) or 0)
        if not it or p * PER >= allc or p > 20:
            break
        p += 1
    old_ed = (NOW - timedelta(days=DAYS + 1)).strftime("%Y%m%d")
    j = lh_get("lhLeaseNoticeInfo1/lhLeaseNoticeInfo1", {"PG_SZ": PER, "PAGE": 1, "PAN_ST_DT": "20100101", "PAN_ED_DT": old_ed, "CLSG_ST_DT": t0, "CLSG_ED_DT": "99991231"})
    it = lh_items(j)
    # 마감일 조건이 먹지 않으면(전체가 나옴) 마감 전 것만 남긴다
    take([x for x in it if (x.get("CLSG_DT") or "").replace(".", "") >= t0], "old clsg>=today (got %s)" % (it[0].get("ALL_CNT") if it else 0))
    for ss in ("공고중", "접수중", "정정공고중"):
        j = lh_get("lhLeaseNoticeInfo1/lhLeaseNoticeInfo1", {"PG_SZ": PER, "PAGE": 1, "PAN_ST_DT": "20100101", "PAN_ED_DT": old_ed, "PAN_SS": ss})
        take(lh_items(j), "old " + ss)
    RUNLOG.setdefault("lh", {})["list"] = {"rows": len(out), "queries": q}
    return out


def ymd(s):
    """'2026.12.07', '20261207', '2026-12-07', '2026.12.07 10:00' → '20261207'(아니면 '')."""
    m = re.search(r"(\d{4})[.\-]?(\d{2})[.\-]?(\d{2})", str(s or ""))
    if not m or m.group(1) in ("9999",):
        return "99991231" if m else ""
    return m.group(1) + m.group(2) + m.group(3)


LH_LIVE_SS = {"공고중", "접수중", "정정공고중"}


def lh_dates(dtl):
    """상세 응답 → 일정 칸에서 찾은 날짜(접수 끝·계약 끝 후보)."""
    ends = []
    for blk in dtl if isinstance(dtl, list) else []:
        if not isinstance(blk, dict):
            continue
        for k, v in blk.items():
            if not (k.startswith("dsSplScdl") and not k.endswith("Nm")) or not isinstance(v, list):
                continue
            for r in v:
                for f in ("SBSC_ACP_CLSG_DT", "CTRT_ED_DT", "CLSG_DTTM", "PPR_ACP_CLSG_DT"):
                    d = ymd(r.get(f))
                    if d:
                        ends.append(d)
                for f in ("ACP_DTTM", "RQS_DTTM"):
                    t = str(r.get(f) or "")
                    if "~" in t:
                        d = ymd(t.split("~")[-1])
                        if d:
                            ends.append(d)
    return ends


def lh_flat(resp, key):
    """LH 응답(데이터셋 블록 목록) → 행 목록(데이터셋 이름·공고 열쇠를 앞에) + 한글 이름 블록."""
    rows, labels = [], {}
    for blk in resp if isinstance(resp, list) else []:
        if not isinstance(blk, dict):
            continue
        for ds, v in blk.items():
            if ds in ("dsSch", "resHeader") or not isinstance(v, list):
                continue
            if ds.endswith("Nm"):
                if v and isinstance(v[0], dict):
                    labels[ds[:-2]] = v[0]
                continue
            for i, r in enumerate(v):
                if isinstance(r, dict):
                    rows.append(dict({"PAN_ID": key[0], "CCR_CNNT_SYS_DS_CD": key[1], "UPP_AIS_TP_CD": key[2], "AIS_TP_CD": key[3], "SPL_INF_TP_CD": key[4], "DS": ds, "SEQ": i + 1}, **r))
    return rows, labels


def run():
    DIR.mkdir(parents=True, exist_ok=True)
    if not KEY:
        raise SystemExit("DATA_GO_KR_KEY 없음")
    t_start = datetime.now(KST)
    files = {}
    # 1) 청약홈
    for op, short, fmt, mop, cops in CH_OPS:
        det = ch_detail(op, fmt)
        files["ch_" + short] = save_csv("ch_" + short, det)
        want = {r.get("HOUSE_MANAGE_NO") for r in det}
        files["ch_" + CH_SHORT[mop]] = save_csv("ch_" + CH_SHORT[mop], ch_paged(mop, want, fill_missing=True))
        for cop in cops:
            files["ch_" + CH_SHORT[cop]] = save_csv("ch_" + CH_SHORT[cop], ch_paged(cop, want))
        print("CH", op, RUNLOG["ch"][op], flush=True)
    # 2) LH 공고 목록 → 마감 전이거나 최근 150일 안에 마감한 공고는 상세를 보고(계약 일정), 진행 중이면 공급정보까지
    lst = lh_list_all()
    files["lh_list"] = save_csv("lh_list", lst)
    t0 = NOW.strftime("%Y%m%d")
    cut = (NOW - timedelta(days=150)).strftime("%Y%m%d")
    cand = [x for x in lst if x.get("PAN_SS") in LH_LIVE_SS or not ymd(x.get("CLSG_DT")) or ymd(x.get("CLSG_DT")) >= cut]
    dtl_rows, spl_rows, labels, live_n, err = [], [], {}, 0, []

    def one(x):
        """공고 하나: 상세 → 진행 중이면 공급정보. (열쇠, 상세, 공급정보, 오류)"""
        key = (x.get("PAN_ID"), x.get("CCR_CNNT_SYS_DS_CD"), x.get("UPP_AIS_TP_CD"), x.get("AIS_TP_CD"), x.get("SPL_INF_TP_CD"))
        prm = {"SPL_INF_TP_CD": key[4], "CCR_CNNT_SYS_DS_CD": key[1], "PAN_ID": key[0], "UPP_AIS_TP_CD": key[2], "AIS_TP_CD": key[3]}
        prm = {k: v for k, v in prm.items() if v not in (None, "")}
        try:
            d = lh_get("lhLeaseNoticeDtlInfo1/getLeaseNoticeDtlInfo1", prm)
        except Exception as e:  # noqa: BLE001
            return key, None, None, [key[0], "dtl", hide(e)[:160]]
        ends = lh_dates(d) + [ymd(x.get("CLSG_DT"))]
        if not (x.get("PAN_SS") in LH_LIVE_SS or max([e for e in ends if e] or [""]) >= t0):
            return key, False, None, None
        try:
            return key, d, lh_get("lhLeaseNoticeSplInfo1/getLeaseNoticeSplInfo1", prm), None
        except Exception as e:  # noqa: BLE001
            return key, d, None, [key[0], "spl", hide(e)[:160]]

    # 기관 안내 초당 최대 30건 안에서 네 갈래로 나눠 부른다(결과는 목록 순서대로 모음)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=4) as ex:
        res = list(ex.map(one, cand))
    for key, d, sp, e in res:
        if e:
            err.append(e)
        if not d:
            continue
        live_n += 1
        r1, l1 = lh_flat(d, key)
        dtl_rows += r1
        for k, v in l1.items():
            labels.setdefault("dtl:%s-%s:%s" % (key[2], key[3], k), v)  # 공고 유형마다 항목이 달라 유형별로
        if sp is not None:
            r2, l2 = lh_flat(sp, key)
            spl_rows += r2
            for k, v in l2.items():
                labels.setdefault("spl:%s-%s:%s" % (key[2], key[3], k), v)
    if not lst or len(err) > max(30, len(cand) // 4):  # 기관 서버 오류로 크게 비면 지난 자료를 그대로 둔다(이 단계가 실패하면 저장하지 않음)
        raise RuntimeError("LH 목록 %d건, 상세 오류 %d건(후보 %d건) — 저장하지 않음" % (len(lst), len(err), len(cand)))
    lead = ["PAN_ID", "CCR_CNNT_SYS_DS_CD", "UPP_AIS_TP_CD", "AIS_TP_CD", "SPL_INF_TP_CD", "DS", "SEQ"]
    files["lh_dtl"] = save_csv("lh_dtl", dtl_rows, lead)
    files["lh_spl"] = save_csv("lh_spl", spl_rows, lead)
    lp = DIR / "lh_labels.json"
    old = None
    try:
        old = json.loads(lp.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    if labels and old != labels:
        lp.write_text(json.dumps(labels, ensure_ascii=False, indent=0, sort_keys=True), encoding="utf-8")
    RUNLOG.setdefault("lh", {}).update(candidates=len(cand), live=live_n, dtl_rows=len(dtl_rows), spl_rows=len(spl_rows), errors=err[:30], n_err=len(err))
    print("LH", json.dumps(RUNLOG["lh"], ensure_ascii=False)[:1500], flush=True)
    log = {"run": t_start.isoformat(timespec="seconds"), "finished": datetime.now(KST).isoformat(timespec="seconds"), "days": DAYS,
           "files": files, "calls": CALLS, "detail": RUNLOG}
    (DIR / "log.json").write_text(json.dumps(log, ensure_ascii=False, indent=1), encoding="utf-8")
    return {"files": files, "calls": CALLS, "lh_live": live_n, "lh_err": len(err)}


if __name__ == "__main__":
    mode = os.environ.get("BUNYANG", "probe")
    print(probe() if mode == "probe" else probe2() if mode == "probe2" else run() if mode == "run" else "unknown mode")
