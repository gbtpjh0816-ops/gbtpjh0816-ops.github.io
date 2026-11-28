"""입지 정보 원자료 받기 → data/raw/place/

GitHub 작업 환경에서 실행한다(.github/workflows/fetch-request.yml). 인증키는 환경변수 DATA_GO_KR_KEY·KOSIS_KEY 에서 읽고 기록에 남기지 않는다.
받을 자료는 JOBS 환경변수(띄어 적기):
  lawd      국토교통부 전국 법정동(파일) — 시군구 코드표(실거래가 조회용)
  school    전국초중등학교위치표준데이터(오픈API)
  library   전국도서관표준데이터(오픈API)
  hosp      건강보험심사평가원 병원정보서비스(오픈API) — 병원·의원·보건기관
  rtms      국토교통부 공장 및 창고 등 부동산 매매 실거래가(오픈API) — 최근 36개월, 시군구별
  stores    소상공인시장진흥공단 상가(상권)정보(파일) — 시군구·행정동별 업종 수로 묶어 저장(원자료가 커서)
  icbnd     국토교통부 산업단지 경계도면(파일, SHP) — 위경도로 바꿔 단순화한 GeoJSON
  busstop   국토교통부 전국 버스정류장 위치정보(파일)
  kosis_living  국가통계포털에서 '생활인구' 통계표 찾기(목록만)
  kosis_probe   국가통계포털에서 인구·이동·고용·인구감소지역 관련 통계표 찾기(목록만)
"""
import csv
import gzip
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
import xml.etree.ElementTree as ET

KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
KOSIS = os.environ.get("KOSIS_KEY", "").strip()
JOBS = os.environ.get("JOBS", "").split()
OUT = Path(__file__).resolve().parent.parent / "data" / "raw" / "place"
OUT.mkdir(parents=True, exist_ok=True)
LOG = {"started": datetime.now(timezone.utc).isoformat(), "jobs": {}}
UA = {"User-Agent": "Mozilla/5.0 (gbstatistics.kr public data fetch)"}


def http(url, data=None, tries=4, timeout=120, raw=False):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                b = r.read()
                return b if raw else b.decode("utf-8", "replace")
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(3 * (i + 1))
    raise RuntimeError(str(last).replace(KEY, "KEY") if KEY else str(last))


def safe(msg):
    s = str(msg)
    for k in (KEY, urllib.parse.quote(KEY, safe="") if KEY else None, KOSIS):
        if k:
            s = s.replace(k, "KEY")
    return s[:400]


def save_csv(name, head, rows):
    p = OUT / (name + ".csv.gz")
    with gzip.open(p, "wt", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(head)
        w.writerows(rows)
    return p.stat().st_size


def portal_file(pk, detail):
    """공공데이터포털 파일데이터 내려받기(화면의 '다운로드' 단추와 같은 두 단계)."""
    j = json.loads(http("https://www.data.go.kr/tcs/dss/selectFileDataDownload.do?recommendDataYn=Y&publicDataPk=%s&publicDataDetailPk=%s" % (pk, urllib.parse.quote(detail))))
    aid, sn = j.get("atchFileId"), j.get("fileDetailSn")
    nm = (j.get("dataSetFileDetailInfo") or {}).get("dataNm", "data")
    chk = http("https://www.data.go.kr/cmm/cmm/check-limit.json", data=urllib.parse.urlencode({"atchFileId": aid, "fileDetailSn": sn}).encode())
    if '"needCaptcha":true' in chk.replace(" ", ""):
        raise RuntimeError("보안문자 필요(내려받기 한도)")
    b = http("https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=%s&fileDetailSn=%s&dataNm=%s" % (aid, sn, urllib.parse.quote(nm)), raw=True, timeout=900)
    return nm, b


def text_of(b):
    for enc in ("utf-8-sig", "cp949", "euc-kr"):
        try:
            return b.decode(enc)
        except UnicodeDecodeError:
            continue
    return b.decode("utf-8", "replace")


def std_api(svc, name):
    """api.data.go.kr 표준데이터 오픈API를 모두 받아 CSV로(항목은 응답에 있는 그대로)."""
    rows, page, total, head = [], 1, None, None
    while True:
        u = "https://api.data.go.kr/openapi/%s?serviceKey=%s&pageNo=%d&numOfRows=1000&type=json" % (svc, urllib.parse.quote(KEY, safe=""), page)
        j = json.loads(http(u))
        body = (j.get("response") or {}).get("body") or {}
        items = body.get("items") or []
        if isinstance(items, dict):
            items = items.get("item") or []
        if total is None:
            total = int(body.get("totalCount") or 0)
            LOG["jobs"][name]["sample"] = items[:1]
        if head is None and items:
            head = sorted(items[0])
        rows += [[it.get(k, "") for k in head] for it in items]
        if not items or len(rows) >= total:
            break
        page += 1
    LOG["jobs"][name].update(total=total, rows=len(rows), bytes=save_csv(name, head or [], rows))


def job_lawd():
    nm, b = portal_file("15063424", "uddi:5176efd5-da6e-42a0-b2cf-8512f74503ea")
    t = text_of(b) if not b[:2] == b"PK" else text_of(zipfile.ZipFile(io.BytesIO(b)).read(zipfile.ZipFile(io.BytesIO(b)).namelist()[0]))
    rows = list(csv.reader(io.StringIO(t)))
    LOG["jobs"]["lawd"].update(file=nm, head=rows[0][:12], rows=len(rows) - 1)
    save_csv("lawd", rows[0], rows[1:])


def lawd_sgg():
    p = OUT / "lawd.csv.gz"
    rows = list(csv.reader(gzip.open(p, "rt", encoding="utf-8")))
    h = rows[0]
    ci = next(i for i, x in enumerate(h) if "코드" in x)
    di = next((i for i, x in enumerate(h) if "폐지" in x or "삭제" in x), None)
    codes = set()
    for r in rows[1:]:
        c = re.sub(r"\D", "", r[ci])
        if len(c) != 10 or c[5:] != "00000" or c[2:5] == "000":
            continue
        if di is not None and r[di] and r[di] not in ("존재", "", "N", "0"):
            continue
        codes.add(c[:5])
    return sorted(codes)


def job_rtms():
    codes = lawd_sgg()
    today = date.today()
    months = []
    y, m = today.year, today.month
    for _ in range(36):
        m -= 1
        if m == 0:
            y, m = y - 1, 12
        months.append("%d%02d" % (y, m))
    state_p = OUT / "rtms_state.json"
    state = json.load(open(state_p)) if state_p.exists() else {"done": []}
    done = set(state["done"])
    p = OUT / "rtms.csv.gz"
    old = list(csv.reader(gzip.open(p, "rt", encoding="utf-8"))) if p.exists() else []
    head = old[0] if old else None
    rows = old[1:] if old else []
    calls, stop = 0, None
    for c in codes:
        for ym in months:
            k = c + ym
            if k in done:
                continue
            u = "https://apis.data.go.kr/1613000/RTMSDataSvcInduTrade/getRTMSDataSvcInduTrade?serviceKey=%s&LAWD_CD=%s&DEAL_YMD=%s&pageNo=1&numOfRows=1000" % (urllib.parse.quote(KEY, safe=""), c, ym)
            try:
                x = http(u)
                calls += 1
                root = ET.fromstring(x)
                code = (root.findtext(".//resultCode") or "").strip()
                if code not in ("00", "000", ""):
                    stop = "결과코드 %s %s" % (code, root.findtext(".//resultMsg"))
                    break
                for it in root.iter("item"):
                    d = {ch.tag: (ch.text or "").strip() for ch in it}
                    if head is None:
                        head = ["LAWD_CD", "DEAL_YMD"] + sorted(d)
                    rows.append([c, ym] + [d.get(h, "") for h in head[2:]])
                done.add(k)
            except Exception as e:  # noqa: BLE001
                stop = safe(e)
                break
        if stop:
            break
    if head:
        save_csv("rtms", head, rows)
    json.dump({"done": sorted(done)}, open(state_p, "w"))
    LOG["jobs"]["rtms"].update(sgg=len(codes), months=len(months), calls=calls, rows=len(rows), remaining=len(codes) * len(months) - len(done), stop=stop)


def job_hosp():
    rows, page, total, head = [], 1, None, None
    while True:
        u = "https://apis.data.go.kr/B551182/hospInfoServicev2/getHospBasisList?serviceKey=%s&pageNo=%d&numOfRows=1000&_type=json" % (urllib.parse.quote(KEY, safe=""), page)
        t = http(u)
        try:
            j = json.loads(t)
            body = j["response"]["body"]
            items = (body.get("items") or {}).get("item") or []
            total = int(body.get("totalCount") or 0)
        except Exception:  # noqa: BLE001  XML로 올 때
            root = ET.fromstring(t)
            items = [{ch.tag: (ch.text or "") for ch in it} for it in root.iter("item")]
            total = int(root.findtext(".//totalCount") or 0)
        if isinstance(items, dict):
            items = [items]
        if head is None and items:
            head = sorted(items[0])
            LOG["jobs"]["hosp"]["sample"] = items[:1]
        rows += [[it.get(h, "") for h in head] for it in items]
        if not items or len(rows) >= total:
            break
        page += 1
    LOG["jobs"]["hosp"].update(total=total, rows=len(rows), bytes=save_csv("hosp", head or [], rows))


def job_stores():
    nm, b = portal_file("15083033", "uddi:86f46f63-829a-46c1-abdd-d8e66846b6da")
    z = zipfile.ZipFile(io.BytesIO(b))
    sgg, dong, n = Counter(), Counter(), 0
    names = {}
    for fn in z.namelist():
        if not fn.lower().endswith(".csv"):
            continue
        t = text_of(z.read(fn))
        r = csv.reader(io.StringIO(t))
        h = next(r)
        ix = {k: i for i, k in enumerate(h)}
        def col(*ks):
            for k in ks:
                if k in ix:
                    return ix[k]
            return None
        i_sg, i_sgn, i_dg, i_dgn = col("시군구코드"), col("시군구명"), col("행정동코드"), col("행정동명")
        i_l, i_m, i_mn = col("상권업종대분류명"), col("상권업종중분류코드"), col("상권업종중분류명")
        i_sd = col("시도명")
        for row in r:
            if len(row) < len(h):
                continue
            n += 1
            sg, dg = row[i_sg], row[i_dg]
            names[sg] = (row[i_sd], row[i_sgn])
            names[dg] = (row[i_sgn], row[i_dgn])
            sgg[(sg, row[i_m], row[i_mn])] += 1
            dong[(dg, row[i_l])] += 1
    save_csv("stores_sgg", ["시군구코드", "시도명", "시군구명", "상권업종중분류코드", "상권업종중분류명", "업소수"],
             [[k[0], names[k[0]][0], names[k[0]][1], k[1], k[2], v] for k, v in sorted(sgg.items())])
    save_csv("stores_dong", ["행정동코드", "시군구명", "행정동명", "상권업종대분류명", "업소수"],
             [[k[0], names[k[0]][0], names[k[0]][1], k[1], v] for k, v in sorted(dong.items())])
    LOG["jobs"]["stores"].update(file=nm, stores=n, sgg_rows=len(sgg), dong_rows=len(dong))


def simplify(pts, tol):
    if len(pts) < 4:
        return pts
    def d(p, a, b):
        (x, y), (x1, y1), (x2, y2) = p, a, b
        dx, dy = x2 - x1, y2 - y1
        if dx == dy == 0:
            return ((x - x1) ** 2 + (y - y1) ** 2) ** 0.5
        t = max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)))
        return ((x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2) ** 0.5
    keep, stack = [0, len(pts) - 1], [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        best, bi = 0, None
        for i in range(a + 1, b):
            dd = d(pts[i], pts[a], pts[b])
            if dd > best:
                best, bi = dd, i
        if bi is not None and best > tol:
            keep.append(bi)
            stack += [(a, bi), (bi, b)]
    return [pts[i] for i in sorted(set(keep))]


def job_icbnd():
    import shapefile  # pyshp
    from pyproj import CRS, Transformer
    nm, b = portal_file("15152766", "uddi:0dcae87b-22e3-4b3a-ac66-85f53cebeb83")
    z = zipfile.ZipFile(io.BytesIO(b))
    shp = [f for f in z.namelist() if f.lower().endswith(".shp")]
    LOG["jobs"]["icbnd"].update(file=nm, members=z.namelist()[:20])
    feats = []
    for s in shp:
        base = s[:-4]
        def part(ext):
            for f in z.namelist():
                if f.lower() == (base + ext).lower():
                    return io.BytesIO(z.read(f))
            return None
        prj = part(".prj")
        crs = CRS.from_wkt(prj.read().decode("utf-8", "replace")) if prj else CRS.from_epsg(5186)
        tr = Transformer.from_crs(crs, CRS.from_epsg(4326), always_xy=True)
        dbf = part(".dbf")
        enc = "cp949"
        rd = shapefile.Reader(shp=part(".shp"), shx=part(".shx"), dbf=dbf, encoding=enc)
        fields = [f[0] for f in rd.fields[1:]]
        for sr in rd.iterShapeRecords():
            g = sr.shape
            if not g.points:
                continue
            parts = list(g.parts) + [len(g.points)]
            rings = []
            for i in range(len(parts) - 1):
                ring = [tr.transform(x, y) for x, y in g.points[parts[i]:parts[i + 1]]]
                ring = simplify(ring, 0.0002)
                rings.append([[round(x, 5), round(y, 5)] for x, y in ring])
            props = {k: (v.strip() if isinstance(v, str) else v) for k, v in zip(fields, sr.record)}
            feats.append({"type": "Feature", "properties": props, "geometry": {"type": "Polygon", "coordinates": rings}})
    p = OUT / "ic_boundary.geojson.gz"
    with gzip.open(p, "wt", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": feats}, f, ensure_ascii=False, separators=(",", ":"))
    LOG["jobs"]["icbnd"].update(features=len(feats), bytes=p.stat().st_size, props=list(feats[0]["properties"]) if feats else [])


def job_busstop():
    nm, b = portal_file("15067528", "uddi:ed6af349-4869-4c9a-82e1-82ecc32c686e")
    if b[:2] == b"PK":
        z = zipfile.ZipFile(io.BytesIO(b))
        b = z.read([f for f in z.namelist() if f.lower().endswith(".csv")][0])
    rows = list(csv.reader(io.StringIO(text_of(b))))
    LOG["jobs"]["busstop"].update(file=nm, head=rows[0], rows=len(rows) - 1, bytes=save_csv("busstop", rows[0], rows[1:]))


def job_kosis_living():
    out = {}
    for q in ("생활인구", "체류인구", "인구감소지역 생활인구"):
        u = "https://kosis.kr/openapi/statisticsSearch.do?method=getList&apiKey=%s&searchNm=%s&format=json&jsonVD=Y&resultCount=100" % (urllib.parse.quote(KOSIS, safe=""), urllib.parse.quote(q))
        try:
            out[q] = json.loads(http(u))
        except Exception as e:  # noqa: BLE001
            out[q] = {"error": safe(e)}
    json.dump(out, open(OUT / "kosis_living_probe.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    LOG["jobs"]["kosis_living"]["found"] = {k: (len(v) if isinstance(v, list) else v) for k, v in out.items()}


PROBE = ["주민등록인구 시군구 연령", "행정구역(시군구)별 5세별 주민등록인구", "시군구별 이동자수", "연령별 시군구 인구이동", "지역별고용조사 시군 고용률",
         "시군별 경제활동인구", "생활인구", "체류인구", "인구감소지역", "외국인주민 시군구", "시군구 출생아수", "사업체노동력조사 시도 임금", "일자리행정통계 시군구",
         "고령인구비율 시군구", "소멸위험"]


def job_kosis_probe():
    out = {}
    for q in PROBE:
        u = "https://kosis.kr/openapi/statisticsSearch.do?method=getList&apiKey=%s&searchNm=%s&format=json&jsonVD=Y&resultCount=60" % (urllib.parse.quote(KOSIS, safe=""), urllib.parse.quote(q))
        try:
            d = json.loads(http(u))
            out[q] = [{k: r.get(k) for k in ("ORG_ID", "ORG_NM", "TBL_ID", "TBL_NM", "STAT_NM", "STRT_PRD_DE", "END_PRD_DE", "PRD_SE") if k in r} for r in d] if isinstance(d, list) else d
        except Exception as e:  # noqa: BLE001
            out[q] = {"error": safe(e)}
    json.dump(out, open(OUT / "kosis_probe.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    LOG["jobs"]["kosis_probe"]["found"] = {k: (len(v) if isinstance(v, list) else v) for k, v in out.items()}


RUN = {
    "lawd": job_lawd,
    "school": lambda: std_api("tn_pubr_public_elesch_mskul_lc_api", "school"),
    "library": lambda: std_api("tn_pubr_public_lbrry_api", "library"),
    "hosp": job_hosp,
    "rtms": job_rtms,
    "stores": job_stores,
    "icbnd": job_icbnd,
    "busstop": job_busstop,
    "kosis_living": job_kosis_living,
    "kosis_probe": job_kosis_probe,
}


def main():
    jobs = [j for j in (JOBS or list(RUN)) if j in RUN]
    if "rtms" in jobs and "lawd" not in jobs and not (OUT / "lawd.csv.gz").exists():
        jobs.insert(0, "lawd")
    for j in jobs:
        LOG["jobs"][j] = {"start": datetime.now(timezone.utc).isoformat()}
        try:
            RUN[j]()
            LOG["jobs"][j]["ok"] = True
        except Exception as e:  # noqa: BLE001
            LOG["jobs"][j]["error"] = safe(e)
        print(j, json.dumps({k: v for k, v in LOG["jobs"][j].items() if k != "sample"}, ensure_ascii=False)[:600], flush=True)
    LOG["finished"] = datetime.now(timezone.utc).isoformat()
    old = json.load(open(OUT / "log.json", encoding="utf-8")) if (OUT / "log.json").exists() else {}
    old.update({j: LOG["jobs"][j] for j in LOG["jobs"]})
    old["_last"] = LOG["finished"]
    json.dump(old, open(OUT / "log.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=str)


if __name__ == "__main__":
    main()
