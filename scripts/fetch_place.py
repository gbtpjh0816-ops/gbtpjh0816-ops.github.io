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
  kosis_probe2  국가통계포털 지역 지표(고용률·재정자립도·지역내총생산 등) 통계표 찾기(목록만)
  kosis_pop     국가통계포털 인구·지역소멸 핵심 통계표 받기(KOSIS_TABLES 목록)
  kosis_pop2    국가통계포털 고용률·제조업 종사자·재정자립도 등 지역 지표 받기(KOSIS_TABLES2 목록)
  nps_closed    국민연금 가입 사업장 내역(파일)에서 최근 2년 탈퇴(폐업 등)·가입자 감소 법인 사업장 뽑기
  food_probe    식품 원물(농축수산물 생산)·수출(관세청 시군구·품목) 통계표와 오픈API 찾기(목록·응답 견본만)
  customs_food  관세청 시도별 농림축수산·식품(HS 01~24장) 4단위 수출입(2020년~), 경북·대구 6단위, 경북 시군구(가능하면)
  kosis_food3   국가통계포털 돼지·닭 사육 마릿수(시도)와 어업생산동향(시도)
  kosis_food2   국가통계포털 식품 원물 보충(식량작물·채소·특용작물·계란)과 돼지·닭·어업 통계표 찾기
  kosis_food    국가통계포털 식품 원물(과실·채소·논벼·가축·농가)과 가공(식료품 제조업 생산액) 통계표 받기
  sanhak        산학연 정보(전국): 연구소기업·벤처·이노비즈/메인비즈·창업보육 입주기업·연구개발특구·출연연 인력·대학 내 입주기업
  uni_probe     대학알리미 오픈API 5종(기본·교원연구·재정·교육여건·산학협력) 명세 찾기(목록·응답 견본만)
  uni           대학알리미 오픈API: 코드표·연도별 학교 목록·지역별 통계(교원·연구, 재정, 교육여건)·산학협력(학교별, 최근 연도부터)
  ge_notice     산업통상부 5극3특 권역별 성장엔진 산업 공고(제2026-690호) 첨부(산업 정의·KSIC 코드표)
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



def gz_wt(path, newline=""):
    """내용이 같으면 바이트도 같은 .gz(압축 시각을 0으로) — 자동 갱신 때 바뀐 것이 없으면 커밋이 생기지 않게."""
    import gzip as _g, io as _io
    return _io.TextIOWrapper(_g.GzipFile(path, "wb", mtime=0), encoding="utf-8", newline=newline)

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
    with gz_wt(p) as f:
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
    with gz_wt(p, newline=None) as f:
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


PROBE2 = ["고용률(시도/시/군/구)", "실업률 시군구", "지역별고용조사 시군 취업자", "재정자립도(시도/시/군/구)", "지역내총생산 시군구", "1인당 지역내총생산",
          "사업체수(시도/시/군/구)", "종사자수(시도/시/군/구)", "의료기관 시군구", "인구 천명당 의료기관", "문화기반시설 시군구", "유치원 시군구", "고령인구비율(시도/시/군/구)",
          "인구증감률(시도/시/군/구)", "순이동률(시도/시/군/구)", "지방소멸", "주민등록 외국인", "1인가구비율(시도/시/군/구)", "노령화지수(시도/시/군/구)"]


def job_kosis_probe2():
    global PROBE
    PROBE, keep = PROBE2, PROBE
    try:
        out = {}
        for q in PROBE2:
            u = "https://kosis.kr/openapi/statisticsSearch.do?method=getList&apiKey=%s&searchNm=%s&format=json&jsonVD=Y&resultCount=60" % (urllib.parse.quote(KOSIS, safe=""), urllib.parse.quote(q))
            try:
                d = json.loads(http(u))
                out[q] = [{k: r.get(k) for k in ("ORG_ID", "ORG_NM", "TBL_ID", "TBL_NM", "STRT_PRD_DE", "END_PRD_DE") if k in r} for r in d] if isinstance(d, list) else d
            except Exception as e:  # noqa: BLE001
                out[q] = {"error": safe(e)}
        json.dump(out, open(OUT / "kosis_probe2.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        LOG["jobs"]["kosis_probe2"]["found"] = {k: (len(v) if isinstance(v, list) else v) for k, v in out.items()}
    finally:
        PROBE = keep


# 인구·지역소멸 핵심 통계표: (기관, 표, 주기, 받을 시점 수(99 = 공표된 전체 기간, 최장 기간 원칙), 설명)
KOSIS_TABLES = [
    ("101", "DT_1B040A3", "M", 1, "행정구역(시군구)별·성별 주민등록인구(최근 달)"),
    ("101", "DT_1B040A3", "Y", 99, "행정구역(시군구)별·성별 주민등록인구(연말)"),
    ("101", "DT_1B04006", "M", 1, "행정구역(시군구)별·1세별 주민등록인구(최근 달)"),
    ("101", "DT_1B26001_A01", "Y", 99, "시군구별 이동자수(전입·전출·순이동)"),
    ("101", "DT_1YL20642", "Y", 99, "청년순이동률(시도/시/군/구)"),
    ("101", "DT_1YL20643", "Y", 99, "인구총조사 청년인구비율(시도/시/군/구)"),
    ("101", "DT_1B81A23", "Y", 99, "시군구 출생아수·합계출산율"),
    ("101", "DT_1IN2030", "Y", 99, "주요 인구지표(부양비·노령화지수·중위연령)-시군구"),
    ("101", "DT_1YL202005", "Y", 99, "미거주주택(빈집)비율(시도/시/군/구)"),
    ("101", "DT_1YL202004", "Y", 99, "노후주택비율(시도/시/군/구)"),
    ("101", "DT_1YL12001E", "Q", 99, "인구감소지역 생활인구: 성별(시/군/구)"),
    ("101", "DT_1BPB002E", "Y", 99, "추계인구(시/군/구)"),
]


KOSIS_TABLES2 = [  # 인구·지역소멸 화면의 고용·산업·생활 지표
    ("101", "DT_1ES3A01S", "H", 99, "시군구 경제활동인구 총괄(지역별고용조사, 고용률·실업률)"),
    ("101", "DT_1YL5802", "Y", 99, "제조업 종사자수(등록기반)(시도/시/군/구)"),
    ("101", "DT_1YL15014", "Y", 99, "종사자수(등록기반)(시도/시/군/구)"),
    ("101", "DT_1YL20921", "Y", 99, "재정자립도(시도/시/군/구)"),
    ("101", "DT_1YL20631", "Y", 99, "고령인구비율(시도/시/군/구)"),
    ("101", "DT_1YL20981", "Y", 99, "인구 천명당 의료기관 종사 의사수(시도/시/군/구)"),
    ("101", "DT_1YL12701", "Y", 99, "독거노인가구비율(시도/시/군/구)"),
]


def kosis_rows(org, tbl, prd, recent, order):
    p = {"method": "getList", "apiKey": KOSIS, "format": "json", "jsonVD": "Y", "prdSe": prd, "newEstPrdCnt": recent, "orgId": org, "tblId": tbl, "itmId": "ALL"}
    if isinstance(recent, str):  # 특정 시점(예: '202512')
        del p["newEstPrdCnt"]
        p["startPrdDe"] = p["endPrdDe"] = recent
    for i in range(1, 9):
        p["objL%d" % i] = order[i - 1] if i <= len(order) else ""
    q = "&".join("%s=%s" % (k, urllib.parse.quote(str(v), safe="+")) for k, v in p.items())
    t = http("https://kosis.kr/openapi/Param/statisticsParameterData.do?" + q, timeout=300)
    d = json.loads(t)
    if isinstance(d, dict) and d.get("err"):
        if str(d["err"]) == "30":
            return []
        if str(d["err"]) == "31":
            raise OverflowError("cell")
        raise RuntimeError("KOSIS err %s %s" % (d.get("err"), d.get("errMsg")))
    time.sleep(1.2)
    return d


def kosis_split(org, tbl, prd, recent, order, codes, depth=0):
    try:
        return kosis_rows(org, tbl, prd, recent, order)
    except OverflowError:
        if depth > 12:
            raise
        k = max(range(len(order)), key=lambda i: len(codes[i]) if order[i] == "ALL" or "+" in order[i] else 0)
        cur = codes[k] if order[k] == "ALL" else order[k].split("+")
        if len(cur) < 2:
            raise
        h = len(cur) // 2
        out = []
        for part in (cur[:h], cur[h:]):
            o2 = list(order)
            o2[k] = "+".join(part)
            out += kosis_split(org, tbl, prd, recent, o2, codes, depth + 1)
        return out


def job_kosis_pop(tables=None, name="kosis_pop"):
    done = {}
    for org, tbl, prd, recent, desc in (tables or KOSIS_TABLES):
        key = "%s_%s" % (tbl, prd)
        try:
            mt = json.loads(http("https://kosis.kr/openapi/statisticsData.do?method=getMeta&type=ITM&apiKey=%s&orgId=%s&tblId=%s&format=json&jsonVD=Y" % (urllib.parse.quote(KOSIS, safe=""), org, tbl)))
            objs = []
            for x in mt:
                if x.get("OBJ_ID") != "ITEM" and x.get("OBJ_ID") not in objs:
                    objs.append(x["OBJ_ID"])
            codes = [[x["ITM_ID"] for x in mt if x.get("OBJ_ID") == o] for o in objs]
            rows = kosis_split(org, tbl, prd, recent, ["ALL"] * len(objs), codes)
            cols = ["PRD_DE", "ITM_ID", "ITM_NM", "UNIT_NM", "DT"] + [c for i in range(1, len(objs) + 1) for c in ("C%d" % i, "C%d_NM" % i)]
            if isinstance(recent, str):
                key = "%s_%s" % (key, recent)
            p = OUT / ("kosis_%s.csv.gz" % key)
            with gz_wt(p) as f:
                w = csv.writer(f)
                w.writerow(cols)
                for r in rows:
                    w.writerow([r.get(c, "") for c in cols])
            done[key] = {"desc": desc, "rows": len(rows), "objs": [(o, len(c)) for o, c in zip(objs, codes)], "periods": sorted({r.get("PRD_DE") for r in rows})[-3:]}
        except Exception as e:  # noqa: BLE001
            done[key] = {"desc": desc, "error": safe(e)}
        print(" ", key, json.dumps(done[key], ensure_ascii=False)[:300], flush=True)
    LOG["jobs"][name]["tables"] = done


def job_nps_closed():
    """법인 사업장만. 최근 24개월 안에 탈퇴(폐업·합병·이전 등)한 곳과, 이번 달 상실 가입자가 신규보다 많은 가입자 10명 이상 사업장."""
    nm, b = portal_file("15083277", "uddi:95cfb15f-c82b-43ad-acb2-93379d9ba82a")
    t = text_of(b)
    r = csv.reader(io.StringIO(t))
    h = next(r)
    ix = {k.strip(): i for i, k in enumerate(h)}
    def g(row, *ks):
        for k in ks:
            if k in ix:
                return row[ix[k]].strip()
        return ""
    today = date.today()
    lim = "%d%02d" % (today.year - 2, today.month)
    keep_c, keep_d, n = [], [], 0
    for row in r:
        n += 1
        if g(row, "사업장형태구분코드 1 법인 2 개인", "사업장형태구분코드") not in ("1",):
            continue
        st = g(row, "사업장가입상태코드 1 등록 2 탈퇴", "사업장가입상태코드")
        rec = [g(row, "사업장명"), g(row, "사업장업종코드명"), g(row, "사업장지번상세주소"), g(row, "사업장도로명상세주소"),
               g(row, "법정동주소광역시도코드"), g(row, "법정동주소광역시시군구코드"), g(row, "적용일자"), g(row, "탈퇴일자"),
               g(row, "가입자수"), g(row, "신규취득자수"), g(row, "상실가입자수"), g(row, "자료생성년월")]
        if st == "2":
            if rec[7].replace("-", "")[:6] >= lim:
                keep_c.append(rec)
        else:
            try:
                emp, new, lost = int(rec[8] or 0), int(rec[9] or 0), int(rec[10] or 0)
            except ValueError:
                continue
            if emp >= 10 and lost > new:
                keep_d.append(rec)
    head = ["사업장명", "업종", "지번주소", "도로명주소", "시도코드", "시군구코드", "적용일자", "탈퇴일자", "가입자수", "신규취득자수", "상실가입자수", "자료생성년월"]
    save_csv("nps_closed", head, keep_c)
    save_csv("nps_decline", head, keep_d)
    LOG["jobs"]["nps_closed"].update(file=nm, head=h[:30], rows=n, closed=len(keep_c), decline=len(keep_d))


GE_PAGE = "https://www.motir.go.kr/kor/article/ATCLc01b2801b/71410/view"


def hwpx_text(b):
    """한글(hwpx) 본문을 문단은 줄바꿈, 표 칸은 ' | '로 이어 글자만 뽑는다."""
    z = zipfile.ZipFile(io.BytesIO(b))
    out = []
    for n in sorted(z.namelist()):
        if re.search(r"section\d+\.xml$", n):
            x = z.read(n).decode("utf-8", "replace")
            x = re.sub(r"<hp:p[ >]", "\n<hp:p ", x)
            x = re.sub(r"<hp:tc[ >]", " | <hp:tc ", x)
            x = re.sub(r"<[^>]+>", "", x)
            out.append("\n".join(s.strip() for s in re.sub(r"[ \t]+", " ", x).split("\n") if s.strip()))
    return "\n".join(out)


def job_ge_notice():
    """산업통상부 공고 제2026-690호(5극3특 권역별 성장엔진 산업 공고) 첨부: 붙임1 산업 정의·핵심 품목, 붙임2 산업별 KSIC 코드."""
    html = http(GE_PAGE)
    links = []
    for m in re.finditer(r'href="(/attach/down/[^"]+)"[^>]*>(.*?)</a>', html, re.S):
        nm = re.sub(r"<[^>]+>|\s+", " ", m.group(2)).strip()
        if m.group(1) not in [l[0] for l in links]:
            links.append((m.group(1), nm))
    d = OUT / "ge_notice"
    d.mkdir(exist_ok=True)
    got = []
    for i, (u, nm) in enumerate(links):
        b = http("https://www.motir.go.kr" + u, raw=True, timeout=300)
        kind = "hwpx" if b[:2] == b"PK" else "pdf" if b[:4] == b"%PDF" else "hwp" if b[:4] == b"\xd0\xcf\x11\xe0" else "bin"
        (d / ("file%d.%s" % (i + 1, kind))).write_bytes(b)
        rec = {"n": i + 1, "name": nm, "kind": kind, "bytes": len(b), "url": "https://www.motir.go.kr" + u}
        if kind == "hwpx":
            t = hwpx_text(b)
            (d / ("file%d.txt" % (i + 1))).write_text(t, encoding="utf-8")
            rec["chars"] = len(t)
        got.append(rec)
    LOG["jobs"]["ge_notice"].update(page=GE_PAGE, files=got)


FOOD_PROBE = ["농작물생산조사 시도별 생산량", "과실 생산량 시도", "채소 생산량 시도별", "식량작물 생산량 시군", "미곡 생산량 시군구", "논벼 생산량 시군",
              "가축동향 시도별 사육가구 마릿수", "가축동향 시군구", "한육우 사육 마릿수 시군구", "어업생산동향 시도별 어업별 품종별", "어업생산 시군구",
              "농림어업총조사 시군구 농가", "경지면적 시군구", "농가인구 시군구", "어가인구 시군구", "농업총생산액", "농축산물 생산액 시도",
              "지역내총생산 경제활동별 시도", "농림어업 총부가가치 시도", "식품산업 원료 사용", "식품 생산실적", "농식품 수출", "수산물 가공", "인삼 생산"]


def job_food_probe():
    out = {"kosis": {}, "customs": {}}
    for q in FOOD_PROBE:
        u = "https://kosis.kr/openapi/statisticsSearch.do?method=getList&apiKey=%s&searchNm=%s&format=json&jsonVD=Y&resultCount=60" % (urllib.parse.quote(KOSIS, safe=""), urllib.parse.quote(q))
        try:
            d = json.loads(http(u))
            out["kosis"][q] = [{k: r.get(k) for k in ("ORG_ID", "ORG_NM", "TBL_ID", "TBL_NM", "STAT_NM", "STRT_PRD_DE", "END_PRD_DE", "PRD_SE") if k in r} for r in d] if isinstance(d, list) else d
        except Exception as e:  # noqa: BLE001
            out["kosis"][q] = {"error": safe(e)}
        time.sleep(0.6)
    base = "https://apis.data.go.kr/1220000/"
    tries = [
        ("sidoitemtrade/getSidoitemtradeList", {"strtYymm": "202501", "endYymm": "202512", "sidoCd": "47", "hsSgn": "20"}),
        ("sidoitemtrade/getSidoitemtradeList", {"strtYymm": "202501", "endYymm": "202512", "sidoCd": "47", "hsSgn": "2008"}),
        ("sidoitemtrade/getSidoitemtradeList", {"strtYymm": "202501", "endYymm": "202512", "sidoCd": "47", "hsSgn": "1902300000"}),
        ("sigunguperprlstperacrs/getSigunguperprlstperacrsList", {"strtYymm": "202501", "endYymm": "202512"}),
        ("sigunguperprlstperacrs/getSigunguperprlstperacrsList", {"strtYymm": "202501", "endYymm": "202512", "sggCd": "47190"}),
        ("sigunguperprlstperacrs/getSigunguperprlstperacrsList", {"strtYymm": "202501", "endYymm": "202512", "sigunguCd": "47190"}),
        ("sigunguperprlstperacrs/getSigunguperprlstperacrsList", {"strtYymm": "202501", "endYymm": "202512", "sidoCd": "47", "sigunguCd": "190"}),
        ("sigunguperprlstperacrs/getSigunguperprlstperacrs", {"strtYymm": "202501", "endYymm": "202512"}),
        ("sigunguperprlstperacrs/getSigunguPerPrlstPerAcrsList", {"strtYymm": "202501", "endYymm": "202512"}),
    ]
    for path, prm in tries:
        lab = path + "?" + "&".join("%s=%s" % kv for kv in prm.items())
        q = urllib.parse.urlencode({"serviceKey": KEY, **prm})
        try:
            t = http(base + path + "?" + q, tries=2, timeout=90)
            n = t.count("<item>")
            out["customs"][lab] = {"items": n, "head": safe(t[:1500]) if n == 0 else None, "sample": [safe(x[:600]) for x in re.findall(r"<item>.*?</item>", t, re.S)[:4]]}
        except Exception as e:  # noqa: BLE001
            out["customs"][lab] = {"error": safe(e)}
        time.sleep(1)
    json.dump(out, open(OUT / "food_probe.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    LOG["jobs"]["food_probe"]["found"] = {"kosis": {k: (len(v) if isinstance(v, list) else v) for k, v in out["kosis"].items()}, "customs": {k: v.get("items", v.get("error")) for k, v in out["customs"].items()}}


CUS_SIDO = [("11", "서울특별시", ["11"]), ("21", "부산광역시", ["26"]), ("22", "대구광역시", ["27"]), ("23", "인천광역시", ["28"]), ("24", "광주광역시", ["29"]),
            ("25", "대전광역시", ["30"]), ("26", "울산광역시", ["31"]), ("29", "세종특별자치시", ["36"]), ("31", "경기도", ["41"]), ("32", "강원특별자치도", ["51", "42"]),
            ("33", "충청북도", ["43"]), ("34", "충청남도", ["44"]), ("35", "전북특별자치도", ["52", "45"]), ("36", "전라남도", ["46"]), ("37", "경상북도", ["47"]),
            ("38", "경상남도", ["48"]), ("39", "제주특별자치도", ["50"])]


def cus_num(x):
    x = (x or "").replace(",", "").strip()
    try:
        return int(float(x))
    except ValueError:
        return None


def cus_call(path, prm):
    q = urllib.parse.urlencode({"serviceKey": KEY, **prm})
    t = http("https://apis.data.go.kr/1220000/" + path + "?" + q, tries=4, timeout=120)
    root = ET.fromstring(t.encode("utf-8"))
    code = root.findtext(".//resultCode")
    if code not in ("00", None):
        raise RuntimeError("resultCode %s %s" % (code, root.findtext(".//resultMsg")))
    time.sleep(0.5)
    return [{c.tag: (c.text or "").strip() for c in it} for it in root.iter("item")]


def job_customs_food():
    y1 = datetime.now(timezone.utc).year - 1
    years = list(range(2020, y1 + 1))
    rows4, errs, used = [], [], {}
    for sc, sn, cands in CUS_SIDO:
        for y in years:
            for ch in range(1, 25):
                hs = "%02d" % ch
                got = None
                for c in ([used[sc]] if sc in used else cands):
                    try:
                        it = cus_call("sidoitemtrade/getSidoitemtradeList", {"strtYymm": "%d01" % y, "endYymm": "%d12" % y, "sidoCd": c, "hsSgn": hs})
                    except Exception as e:  # noqa: BLE001
                        errs.append("%s %d %s: %s" % (sn, y, hs, safe(e)))
                        continue
                    if it:
                        used[sc] = c
                        got = it
                        break
                for i in got or []:
                    h = i.get("hsSgn", "")
                    if len(h) == 4:
                        rows4.append([y, sc, sn, h, i.get("korePrlstNm", ""), cus_num(i.get("expUsdAmt")), cus_num(i.get("impUsdAmt")), cus_num(i.get("expLnCnt"))])
        print("  hs4", sn, len(rows4), flush=True)
    save_csv("customs_food_hs4", ["연도", "시도코드", "시도", "HS4", "품목", "수출(천달러)", "수입(천달러)", "수출건수"], rows4)
    # 경북·대구 6단위(첫해·최근 2년)
    rows6 = []
    for sc, sn, c in [("37", "경상북도", "47"), ("22", "대구광역시", "27")]:
        for y in sorted({years[0], years[-2], years[-1]}):
            h4s = sorted({r[3] for r in rows4 if r[1] == sc and r[0] == y and ((r[5] or 0) > 0 or (r[6] or 0) > 0)})
            for h4 in h4s:
                try:
                    it = cus_call("sidoitemtrade/getSidoitemtradeList", {"strtYymm": "%d01" % y, "endYymm": "%d12" % y, "sidoCd": c, "hsSgn": h4})
                except Exception as e:  # noqa: BLE001
                    errs.append("%s %d %s: %s" % (sn, y, h4, safe(e)))
                    continue
                for i in it:
                    h = i.get("hsSgn", "")
                    if len(h) == 6:
                        rows6.append([y, sc, sn, h, i.get("korePrlstNm", ""), cus_num(i.get("expUsdAmt")), cus_num(i.get("impUsdAmt")), cus_num(i.get("expLnCnt"))])
            print("  hs6", sn, y, len(rows6), flush=True)
    save_csv("customs_food_hs6", ["연도", "시도코드", "시도", "HS6", "품목", "수출(천달러)", "수입(천달러)", "수출건수"], rows6)
    # 경북 시군구(관세청_시군구별 품목별 수출입실적, 활용신청이 되어 있어야 함)
    rowsg, sg_err = [], None
    for y in sorted({years[0], years[-1]}):
        top = sorted([r for r in rows6 if r[1] == "37" and r[0] == years[-1] and (r[5] or 0) > 0], key=lambda r: -(r[5] or 0))[:80]
        for r in top:
            try:
                it = cus_call("sigunguperprlstperacrs/getSigunguPerPrlstPerAcrs", {"strtYymm": "%d01" % y, "endYymm": "%d12" % y, "HsSgn": r[3], "sidoCd": "47"})
            except Exception as e:  # noqa: BLE001
                sg_err = safe(e)
                break
            for i in it:
                rowsg.append([y, r[3], json.dumps(i, ensure_ascii=False)])
        if sg_err:
            break
    save_csv("customs_food_sgg", ["연도", "HS6", "item"], rowsg)
    LOG["jobs"]["customs_food"].update({"hs4": len(rows4), "hs6": len(rows6), "sgg": len(rowsg), "sgg_error": sg_err, "used": used, "errors": errs[:40], "n_err": len(errs)})


KOSIS_FOOD = [  # (기관, 표, 주기 후보, 받을 시점 수(99 = 공표된 전체 기간), 설명)
    ("101", "DT_1ET0292", "Y", 99, "과실생산량(성과수+미과수), 시도"),
    ("101", "DT_1ET0291", "Y", 99, "채소생산량(조미채소), 시도"),
    ("101", "DT_1ET0034", "Y", 99, "시군별 논벼 생산량(정곡)"),
    ("101", "DT_1EO251", "Q", 1, "축종별 시군구별 농장수 및 마릿수(최근 분기)"),
    ("101", "DT_1EO251", "Y", 99, "축종별 시군구별 농장수 및 마릿수(연)"),
    ("101", "DT_1EA1011", "Y", 99, "행정구역(시군구)별 농가, 농가인구"),
    ("101", "DT_1AG25413", "Y", 99, "시군구 작물의 재배면적 규모별 농가 및 면적(2025 농림어업총조사)"),
    ("101", "DT_1FS1104", "Y", 99, "시도/산업분류별 출하액·생산액·부가가치(광업제조업조사, 10명 이상)"),
    ("101", "DT_1FS1101", "Y", 99, "시도(시군구)/산업분류별 주요지표(광업제조업조사, 10명 이상)"),
    ("146", "DT_MLTM_5002733", "Y", 99, "수산가공품 제품별 시도(시군구)별 생산량·생산액"),
    ("145", "TX_14503_A017", "Y", 99, "식품 및 식품첨가물 생산실적(신고기관별)"),
    ("101", "DT_1C91", "Y", 99, "시도별 경제활동별 지역내총생산"),
]
FOOD_PROBE2 = ["어업생산동향조사 시도별", "시도별 어업별 생산량", "해면어업 시도별 생산량", "양식어업 시도 생산량", "채소생산량 엽채류", "채소생산량 과채류",
               "채소생산량 근채류", "식량작물 생산량 시도별", "맥류 생산량 시도", "두류 생산량 시도", "서류 생산량 시도", "특용작물 생산량 시도", "인삼 재배면적 시도",
               "버섯 생산량", "가축동향 시도별 축종별", "계란 생산", "우유 생산량 시도", "농림어업 지역내총부가가치", "식료품 제조업 생산액 시군구"]


def job_kosis_food():
    tabs = []
    for org, tbl, prd, recent, desc in KOSIS_FOOD:
        tabs.append((org, tbl, prd, recent, desc))
    job_kosis_pop(tabs, "kosis_food")
    out = {}
    for q in FOOD_PROBE2:
        u = "https://kosis.kr/openapi/statisticsSearch.do?method=getList&apiKey=%s&searchNm=%s&format=json&jsonVD=Y&resultCount=40" % (urllib.parse.quote(KOSIS, safe=""), urllib.parse.quote(q))
        try:
            d = json.loads(http(u))
            out[q] = [{k: r.get(k) for k in ("ORG_ID", "TBL_ID", "TBL_NM", "STRT_PRD_DE", "END_PRD_DE") if k in r} for r in d] if isinstance(d, list) else d
        except Exception as e:  # noqa: BLE001
            out[q] = {"error": safe(e)}
        time.sleep(0.6)
    json.dump(out, open(OUT / "food_probe2.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)


KOSIS_FOOD2 = [
    ("101", "DT_1ET0021", "Y", 99, "식량작물 생산량(정곡), 시도"),
    ("101", "DT_1ET0027", "Y", 99, "채소생산량(과채류), 시도"),
    ("101", "DT_1ET0028", "Y", 99, "채소생산량(엽채류), 시도"),
    ("101", "DT_1ET0029", "Y", 99, "채소생산량(근채류), 시도"),
    ("101", "DT_1ET0293", "Y", 99, "특용작물생산량, 시도"),
    ("101", "DT_1ET0016", "Y", 99, "뽕밭, 기타수원지, 기타작물 재배면적"),
]
FOOD_PROBE3 = ["돼지 사육 마릿수 시도", "시도별 돼지 사육가구", "닭 사육 마릿수 시도", "육용계 시도별", "산란계 시도별 마릿수", "가축동향조사", "어업생산량 시도별",
               "시도별 어업생산", "해면어업 생산량", "천해양식어업", "내수면어업 생산량", "인삼 재배면적", "인삼 생산량", "축산물 생산액", "농림업생산액 시도"]


def job_kosis_food2():
    job_kosis_pop(KOSIS_FOOD2, "kosis_food2")
    out = {}
    for q in FOOD_PROBE3:
        u = "https://kosis.kr/openapi/statisticsSearch.do?method=getList&apiKey=%s&searchNm=%s&format=json&jsonVD=Y&resultCount=30" % (urllib.parse.quote(KOSIS, safe=""), urllib.parse.quote(q))
        try:
            d = json.loads(http(u))
            out[q] = [{k: r.get(k) for k in ("ORG_ID", "TBL_ID", "TBL_NM", "STRT_PRD_DE", "END_PRD_DE") if k in r} for r in d] if isinstance(d, list) else d
        except Exception as e:  # noqa: BLE001
            out[q] = {"error": safe(e)}
        time.sleep(0.6)
    json.dump(out, open(OUT / "food_probe3.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)


# ── 산학연 정보(전국): 공공데이터포털 파일데이터. 대표자 이름은 지우고, 기업 이름·주소는 법인만 남긴다 ──
SANHAK = [  # (저장 이름, 자료 번호, 파일 상세 번호 후보들)
    ("labco", "15089826", ["uddi:71900fbe-c4f7-4f91-a3a5-c52a530ad7b2", "uddi:ec034377-6eb7-436a-9e2c-f8f398f92c16", "uddi:cf32343a-96af-4423-8bfa-bc159a3d2f91"]),
    ("venture", "15084581", ["uddi:47b202c9-f0bb-43b4-949c-ebe9ef56ef02", "uddi:92093868-76a1-47c6-8cc9-9d86bc1a70f9", "uddi:7534ede5-d89a-4849-8896-bf50d483b859"]),
    ("innobiz", "3033893", ["uddi:ef0be50f-61d1-4883-a617-a889f4592d94", "uddi:2f194c17-8a9b-414f-8340-977e087b9691", "uddi:19014ef4-ef96-487d-b3cd-d2a0ca6c8cf2"]),
    ("bi_tenant", "15122804", ["uddi:b600784f-b42e-45bc-bb10-e0b5054b1b44", "uddi:84e63d5f-e7c7-43eb-b1d0-9498b5730d91"]),
    ("innopolis", "15120924", ["uddi:549871b8-93fb-4f48-a4a6-a45b5fe5ce96", "uddi:9645b8b4-6ca0-4ff4-a10a-9458802181d7"]),
    ("nst_staff", "15045195", ["uddi:06c9d9b8-3e95-402c-99e3-f9eb766960e1", "uddi:136a5351-c38f-4702-9e51-92a7a990c6a8_202004061447"]),
    ("uni_tenant", "15153409", ["uddi:aba8c60b-24e1-4ebf-8ca5-857abc93c41e"]),
]
CORP = re.compile(r"주식회사|\(주\)|㈜|\(유\)|유한회사|유한책임회사|합자회사|합명회사|사단법인|재단법인|\(사\)|\(재\)|협동조합|농업회사법인|영농조합법인|어업회사법인|\(학\)|학교법인|\(의\)|의료법인|Co\.|Corp|Inc\.|Ltd", re.I)


def _rows_of(nm, b):
    if b[:2] == b"PK" and not nm.lower().endswith(".xlsx"):
        z = zipfile.ZipFile(io.BytesIO(b)); inner = [n for n in z.namelist() if not n.endswith("/")][0]
        nm, b = inner, z.read(inner)
    if b[:2] == b"PK":  # 엑셀
        import openpyxl  # noqa: PLC0415
        wb = openpyxl.load_workbook(io.BytesIO(b), read_only=True, data_only=True)
        ws = wb[wb.sheetnames[0]]
        return [["" if c is None else str(c).strip() for c in r] for r in ws.iter_rows(values_only=True)]
    return list(csv.reader(io.StringIO(text_of(b))))


def job_sanhak():
    out = OUT / "sanhak"; out.mkdir(parents=True, exist_ok=True)
    info = {}
    for name, pk, dets in SANHAK:
        rows, nm, err = None, None, None
        for d in dets:
            try:
                nm, b = portal_file(pk, d)
                rows = _rows_of(nm, b)
                if rows and len(rows) > 1:
                    break
            except Exception as e:  # noqa: BLE001
                err = safe(e)
        if not rows:
            info[name] = {"error": err}
            continue
        head = [h.strip().replace("\ufeff", "") for h in rows[0]]
        body = [r + [""] * (len(head) - len(r)) for r in rows[1:] if any(x.strip() for x in r)]
        # 개인정보: 대표자·성명·전화 등은 열째로 지운다
        drop = [i for i, h in enumerate(head) if re.search(r"대표|성명|전화|연락처|휴대|이메일|e-?mail|사업자.?번호|사업자등록|법인등록", h, re.I)]
        name_i = next((i for i, h in enumerate(head) if re.search(r"업체명|기업명|회사명|상호|사업장명", h)), None)
        form_i = next((i for i, h in enumerate(head) if re.search(r"기업형태|법인구분|사업자구분|기업구분", h)), None)
        addr_i = [i for i, h in enumerate(head) if re.search(r"주소|소재지\s*상세|도로명|지번", h) and not re.search(r"시도|시군구|지역", h)]
        personal = 0
        for r in body:
            if name_i is None:
                continue
            nmv = r[name_i]
            is_corp = bool(CORP.search(nmv)) or (form_i is not None and "법인" in r[form_i] and "개인" not in r[form_i])
            if form_i is not None and "개인" in r[form_i]:
                is_corp = False
            if not is_corp:
                personal += 1
                r[name_i] = ""  # 개인사업자 이름은 남기지 않는다(숫자로만 센다)
                for i in addr_i:
                    r[i] = ""
        keep = [i for i in range(len(head)) if i not in drop]
        head2 = [head[i] for i in keep] + (["법인여부"] if name_i is not None else [])
        body2 = [[r[i] for i in keep] + ([("Y" if r[name_i] else "N")] if name_i is not None else []) for r in body]
        buf = io.StringIO(); w = csv.writer(buf); w.writerow(head2); w.writerows(body2)
        with gzip.open(out / (name + ".csv.gz"), "wt", encoding="utf-8", compresslevel=9) as f:
            f.write(buf.getvalue())
        info[name] = {"file": nm, "rows": len(body2), "head": head2, "dropped": [head[i] for i in drop], "personal_blanked": personal, "sample": body2[:3]}
    LOG["jobs"]["sanhak"].update(info=info)


UNI_API = [  # 대학알리미 오픈API(한국대학교육협의회, 공공데이터포털 게이트웨이 '_GW'): (저장 이름, 자료 번호)
    ("uni_basic", "15158963"), ("uni_faculty", "15158678"), ("uni_finance", "15158680"), ("uni_edu", "15158679"), ("uni_coop", "15158626"),
]


def _scrub(t):
    t = str(t)
    for k in (KEY, urllib.parse.quote(KEY, safe="") if KEY else None):
        if k:
            t = t.replace(k, "KEY")
    return t


def job_uni_probe():
    """대학알리미 오픈API 명세 찾기: 자료 소개 화면(openapi.do)에서 명세(swagger) 주소·내용과 상세기능 목록을 찾아 저장하고,
    찾은 기능마다 한 쪽(5건)만 불러 응답 모양을 남긴다(목록만, 화면에는 쓰지 않음)."""
    out = {}
    for name, pk in UNI_API:
        o = out[name] = {"pk": pk}
        try:
            h = http("https://www.data.go.kr/data/%s/openapi.do" % pk)
        except Exception as e:  # noqa: BLE001
            o["error"] = safe(e); continue
        o["len"] = len(h)
        o["urls"] = sorted({u for u in re.findall(r"https?://[^\s\"'<>\\)]+", h) if re.search(r"apis?\.data\.go\.kr|swagger|odcloud|api-docs|openapi|\.json", u, re.I)})[:60]
        o["snip"] = [_scrub(h[max(0, m.start() - 200): m.start() + 1200]) for m in list(re.finditer(r"swagger|oprtinSeqNo|publicDataDetailPk|End ?Point|서비스\s*URL|요청주소", h, re.I))[:12]]
        o["ids"] = {k: sorted(set(re.findall(k + r"[\"']?\s*[:=]\s*[\"']?([\w\-:./]+)", h)))[:20] for k in ("publicDataDetailPk", "oprtinSeqNo", "swaggerUrl")}
        spec = None
        m = re.search(r"swaggerJson\s*=\s*(`|'|\")(.*?)\1\s*;", h, re.S)
        if m:
            for cand in (m.group(2), m.group(2).replace('\\"', '"').replace("\\'", "'")):
                try:
                    spec = json.loads(cand); break
                except Exception as e:  # noqa: BLE001
                    o["spec_parse"] = safe(e)
        for u in o["urls"]:
            if spec is None and re.search(r"swagger|api-docs|oas", u, re.I):
                try:
                    spec = json.loads(http(u.replace("&amp;", "&"), tries=2, timeout=60)); o["spec_url"] = u
                except Exception as e:  # noqa: BLE001
                    o.setdefault("spec_try", []).append([u, safe(e)])
        for dp in o["ids"].get("publicDataDetailPk", [])[:2]:
            for sn in (o["ids"].get("oprtinSeqNo") or ["1"])[:20]:
                try:
                    t = http("https://www.data.go.kr/tcs/dss/selectApiDetailFunction.do?publicDataDetailPk=%s&oprtinSeqNo=%s" % (dp, sn), tries=2, timeout=60)
                    o.setdefault("func", {})[dp + "/" + sn] = _scrub(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t)))[:6000]
                except Exception as e:  # noqa: BLE001
                    o.setdefault("func", {})[dp + "/" + sn] = safe(e)
        if spec:
            o["spec"] = spec
            base = "https://" + spec.get("host", "apis.data.go.kr") + spec.get("basePath", "")
            if spec.get("servers"):
                base = spec["servers"][0].get("url", base)
            for path, ops in list((spec.get("paths") or {}).items())[:30]:
                prm = {"serviceKey": KEY, "pageNo": "1", "numOfRows": "5"}
                for p in (ops.get("get") or {}).get("parameters", []):
                    nm = p.get("name", "")
                    if p.get("required") and nm not in prm:
                        prm[nm] = str(p.get("example") or p.get("default") or ("2025" if re.search(r"yr|year|연도", nm + p.get("description", ""), re.I) else "1"))
                try:
                    t = http(base + path + "?" + urllib.parse.urlencode(prm), tries=2, timeout=90)
                    o.setdefault("calls", {})[path] = _scrub(t[:3000])
                except Exception as e:  # noqa: BLE001
                    o.setdefault("calls", {})[path] = safe(e)
                time.sleep(0.5)
        time.sleep(1)
    json.dump(out, open(OUT / "uni_probe.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    LOG["jobs"]["uni_probe"]["found"] = {k: {"spec": bool(v.get("spec")), "urls": len(v.get("urls", [])), "func": len(v.get("func", {})), "calls": len(v.get("calls", {}))} for k, v in out.items()}


# 대학알리미 오픈API(한국대학교육협의회 B340014). 기능 이름은 uni_probe로 받은 명세(swagger)에서 옮겼다.
UNI_SVC = {"basic": "BasicInformationService_2", "faculty": "EducationResearchService", "finance": "FinancesService",
           "edu": "EducationConditionService", "coop": "IndustryAcademicCooperationService"}
UNI_REGIONAL = {  # 지역별 통계(학교구분마다 최근 공시연도 3개 값)
    "faculty": ["getRegionalGypsyScholarFacultyLectureChargeRatio", "getRegionalForeignFullTimeFacultyCrntSt", "getRegionalFullTimeFacultyForPersonBookTranslatedBook",
                "getRegionalFullTimeFacultyForPersonStudentNumberEnrolledStudent", "getRegionalFullTimeFacultyForPersonStudentNumberFixedNumber", "getRegionalLectureChargeRatio",
                "getRegionalFullTimeFacultyInsideOfSchoolForPersonResearchGrant", "getRegionalFullTimeFacultyOutsideOfSchoolForPersonResearchGrant",
                "getRegionalFullTimeFacultyResearchCrntSt", "getRegionalFullTimeFacultyEnsureCrntSt"],
    "finance": ["getRegionalEducationalExpensesReductionCrntSt", "getRegionalTuitionCrntSt", "getRegionalScholarshipBenefitCrntSt",
                "getRegionalEducationExpensesLoanCrntSt", "getRegionalEducationExpensesLoanUseStudentRatioTuition"],
    "edu": ["getRegionalSchoolGroundsAndBdsEnsureRate", "getRegionalDormitoryAcceptanceCrntSt", "getRegionalLibraryBudgetCrntSt",
            "getRegionalBasicPropertiesForProfitBurdenRate", "getRegionalBasicPropertiesForprofitCrntSt", "getRegionalStudentForPersonDataPurchasePrice"],
}
UNI_COOP = ["getTcherStupSuptCstt", "getStdnStupSuptCstt", "getStupEdcSuptCstt", "getCntrctmjrInstOperCstt", "getOrdmthEdcCrseInstOper",
            "getGrndsPrcOperCstt", "getCsptDsgnOperCstt"]  # 산학협력(학교별): 창업 3종을 먼저
UNI_CALLS = [0]


def uni_call(svc, op, **prm):
    """한 쪽 부르기 → (결과코드, 메시지, 전체 수, [항목 dict(응답 순서 그대로)])."""
    q = {"serviceKey": KEY, "pageNo": "1", "numOfRows": "1000"}
    q.update({k: str(v) for k, v in prm.items()})
    UNI_CALLS[0] += 1
    t = http("https://apis.data.go.kr/B340014/%s/%s?%s" % (UNI_SVC[svc], op, urllib.parse.urlencode(q)), tries=3, timeout=90)
    try:
        root = ET.fromstring(t.encode("utf-8"))
    except ET.ParseError:
        raise RuntimeError("응답을 읽지 못함: " + safe(re.sub(r"\s+", " ", t)[:300]))
    code = (root.findtext(".//resultCode") or root.findtext(".//returnReasonCode") or "").strip()
    msg = (root.findtext(".//resultMsg") or root.findtext(".//returnAuthMsg") or "").strip()
    items = [{c.tag: (c.text or "").strip() for c in it} for it in root.iter("item")]
    return code, msg, int((root.findtext(".//totalCount") or "0").strip() or 0), items


def uni_all(svc, op, **prm):
    """모든 쪽을 이어 받는다(1,000건씩)."""
    out, page = [], 1
    while True:
        code, msg, tot, items = uni_call(svc, op, pageNo=page, **prm)
        if code not in ("00", "0", "INFO-000", ""):
            raise RuntimeError("%s %s: %s %s" % (svc, op, code, msg))
        out += items
        if not items or len(out) >= tot or page > 200:
            return out, tot
        page += 1
        time.sleep(0.05)


def uni_save(rel, lead, rows):
    """rows [(앞 칸 값 목록, 항목 dict)] → 앞 칸 + 항목 이름(처음 나온 순서) 넓은 표."""
    keys = []
    for _, it in rows:
        for k in it:
            if k not in keys:
                keys.append(k)
    return save_csv(rel, lead + keys, [list(a) + [it.get(k, "") for k in keys] for a, it in rows])


def job_uni():
    """대학알리미 오픈API: 코드표·공시연도, 연도별 학교 목록, 지역별 통계(교원·연구, 재정, 교육여건) 전부,
    산학협력(창업·계약학과·주문식교육·현장실습·캡스톤디자인) 학교별 값. 학교별 값은 학교 아이디가 꼭 있어야 하면
    최근 공시연도부터 하루 호출 한도 안(UNI_BUDGET)에서 받고, 받은 연도를 기록에 남긴다."""
    lg = LOG["jobs"]["uni"]
    (OUT / "uni").mkdir(exist_ok=True)
    errs = lg.setdefault("errors", [])
    codes = []
    for op, nm in (("getCodeByRegion", "지역"), ("getCodeByKind", "학교종류"), ("getCodeByType", "학교유형"), ("getCodeByFound", "설립유형"), ("getKeyIndicatorCode", "주요지표")):
        try:
            its, _ = uni_all("basic", op)
            codes += [([nm], it) for it in its]
        except Exception as e:  # noqa: BLE001
            errs.append(safe(e))
    lg["codes"] = uni_save("uni/codes", ["코드 구분"], codes)
    years = {}
    for op in ("getComparisonPubYear", "getNoticeSvyYear"):
        try:
            its, _ = uni_all("basic", op)
            years[op] = sorted({it.get("yearVal", "") for it in its if it.get("yearVal")})
        except Exception as e:  # noqa: BLE001
            errs.append(safe(e)); years[op] = []
    lg["years"] = years
    yrs = sorted(set(years.get("getComparisonPubYear", [])) | set(years.get("getNoticeSvyYear", []))) or [str(y) for y in range(2008, date.today().year + 1)]
    schools, by_year = [], {}
    for y in yrs:
        try:
            its, tot = uni_all("basic", "getUniversityCode", svyYr=y)
        except Exception as e:  # noqa: BLE001
            errs.append(safe(e)); continue
        by_year[y] = its
        schools += [([y], it) for it in its]
    lg["schools"] = {y: len(v) for y, v in by_year.items()}
    uni_save("uni/schools", ["요청 공시연도"], schools)
    # 지역별 통계: 학교 목록에 나온 학교구분 코드마다
    divs = sorted({it.get("schlDivCd", "") for _, it in schools if it.get("schlDivCd")}) or ["01", "02", "03", "04", "05", "06", "07"]
    lg["divs"] = divs
    for svc, ops in UNI_REGIONAL.items():
        rows = []
        for op in ops:
            for dv in divs:
                try:
                    its, _ = uni_all(svc, op, schlDivCd=dv)
                    rows += [([op, dv], it) for it in its]
                except Exception as e:  # noqa: BLE001
                    errs.append(safe(e))
                time.sleep(0.05)
        lg["regional_" + svc] = len(rows)
        uni_save("uni/regional_" + svc, ["기능", "요청 학교구분 코드"], rows)
    # 산학협력(학교별)
    budget = int(os.environ.get("UNI_BUDGET", "9600"))
    t0, done, mode = time.time(), {}, {}
    latest = [y for y in sorted(by_year, reverse=True) if by_year[y]]
    for op in UNI_COOP:
        try:
            code, msg, tot, _ = uni_call("coop", op, svyYr=latest[0] if latest else yrs[-1], numOfRows=10)
            mode[op] = "all" if tot > 0 else "school"
        except Exception as e:  # noqa: BLE001
            errs.append(safe(e)); mode[op] = "school"
    lg["coop_mode"] = mode
    rows = {op: [] for op in UNI_COOP}
    for op in [o for o in UNI_COOP if mode[o] == "all"]:
        for y in yrs:
            try:
                its, _ = uni_all("coop", op, svyYr=y)
                rows[op] += [([y, ""], it) for it in its]
                done.setdefault(op, []).append(y)
            except Exception as e:  # noqa: BLE001
                errs.append(safe(e))
    per = [o for o in UNI_COOP if mode[o] == "school"]
    have = set()  # 이미 받아 둔 연도(맨 앞 기능 파일 기준)는 건너뛰고 그 이전 연도로 이어 받는다
    if per and (OUT / "uni" / ("coop_" + per[0] + ".csv.gz")).exists():
        import gzip as _g
        with _g.open(OUT / "uni" / ("coop_" + per[0] + ".csv.gz"), "rt", encoding="utf-8") as f:
            have = {r.get("요청 공시연도") for r in csv.DictReader(f)}
    lg["coop_have"] = sorted(y for y in have if y)
    start = UNI_CALLS[0]
    for y in [y for y in latest if y not in have]:
        ids = sorted({it.get("schlId", "") for it in by_year[y] if it.get("schlId")})
        if UNI_CALLS[0] - start + len(ids) * len(per) > budget or time.time() - t0 > 150 * 60:
            break
        for sid in ids:
            for op in per:
                try:
                    code, msg, tot, its = uni_call("coop", op, svyYr=y, schlId=sid)
                    rows[op] += [([y, sid], it) for it in its]
                except Exception as e:  # noqa: BLE001
                    if len(errs) < 40:
                        errs.append(safe(e))
                time.sleep(0.03)
        for op in per:
            done.setdefault(op, []).append(y)
    lg["coop_years"] = done
    for op, v in rows.items():  # 앞서 받아 둔 다른 연도 값은 그대로 두고 이번에 받은 연도만 바꾼다(하루 한도 때문에 여러 날 나눠 받음)
        p = OUT / "uni" / ("coop_" + op + ".csv.gz")
        got = set(done.get(op, []))
        if p.exists() and got:
            import gzip as _g
            with _g.open(p, "rt", encoding="utf-8") as f:
                for r in csv.DictReader(f):
                    if r.get("요청 공시연도") not in got:
                        a = [r.pop("요청 공시연도", ""), r.pop("요청 학교아이디", "")]
                        v.append((a, r))
        v.sort(key=lambda x: (x[0][0], x[0][1]))
        lg.setdefault("coop_rows", {})[op] = len(v)
        if got or not p.exists():
            uni_save("uni/coop_" + op, ["요청 공시연도", "요청 학교아이디"], v)
    lg["calls"] = UNI_CALLS[0]


RUN = {
    "uni": job_uni,
    "uni_probe": job_uni_probe,
    "ge_notice": job_ge_notice,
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
    "kosis_probe2": job_kosis_probe2,
    "kosis_pop": job_kosis_pop,
    "kosis_pop2": lambda: job_kosis_pop(KOSIS_TABLES2, "kosis_pop2"),
    "kosis_pop3": lambda: job_kosis_pop([("101", "DT_1B04006", "M", "202512", "행정구역(시군구)별·1세별 주민등록인구(2025년 12월, 옛 행정구역 기준 지도와 맞춤)")], "kosis_pop3"),
    "nps_closed": job_nps_closed,
    "food_probe": job_food_probe,
    "customs_food": job_customs_food,
    "kosis_food": job_kosis_food,
    "kosis_food2": job_kosis_food2,
    "sanhak": job_sanhak,
    "kosis_food3": lambda: job_kosis_pop([("101", "DT_1EO311", "Q", 99, "돼지 시도/사육규모별 농장수 및 마릿수"), ("101", "DT_1EO071", "Q", 99, "닭 시도 용도별(산란계·육용계) 마릿수"),
                                          ("101", "DT_1EW0001", "Y", 99, "어업생산동향 총괄표"), ("101", "DT_1EW0002", "Y", 99, "어업생산동향 부류별 총괄표")], "kosis_food3"),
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
    # 작업마다 따로 기록(여러 작업이 동시에 돌아도 같은 파일을 고치지 않게)
    for j, v in LOG["jobs"].items():
        v["finished"] = datetime.now(timezone.utc).isoformat()
        json.dump(v, open(OUT / ("log_" + j + ".json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=str)


if __name__ == "__main__":
    main()
