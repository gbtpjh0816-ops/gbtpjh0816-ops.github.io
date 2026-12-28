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
  uni_check     대학알리미 오픈API 점검(공시연도별 학교 수, 학교별 산학협력 응답·시간, 지역별 통계의 이전 연도)
  uni_probe     대학알리미 오픈API 5종(기본·교원연구·재정·교육여건·산학협력) 명세 찾기(목록·응답 견본만)
  uni           대학알리미 오픈API: 코드표·연도별 학교 목록·지역별 통계(교원·연구, 재정, 교육여건)·산학협력(학교별, 최근 연도부터)
  ge_notice     산업통상부 5극3특 권역별 성장엔진 산업 공고(제2026-690호) 첨부(산업 정의·KSIC 코드표)
  kosis_cpi_probe  국가통계포털 소비자물가조사 시도별 통계표 찾기(목록과 표 구성만)
  kosis_cpi        국가통계포털 시도별 소비자물가지수(총지수·품목성질별·생활물가·신선식품)와 시도/시 등락률, 월별 공표 첫 달부터
  kosis_cpi_items  국가통계포털 시도별 지출목적별 소비자물가지수(품목 포함 581개 분류), 월별 공표 첫 달부터
  gb_table_price_hist  경상북도 물가정보 누리집 밥상물가 월별 표(2009년 12월~2025년 1월, 누리집 공표분 전부)
  gb_table_price   경상북도_밥상물가 정보조회(오픈API) — 22개 시군·도 평균 품목 가격, 받은 달로 달마다 쌓음
  생활 인프라 위치(부동산 지도 주변 시설, data/raw/place/poi/ → tools/poi/build.py → data/poi):
  poi_lawd     국토교통부 전국 법정동(파일) — 시군구 코드·이름
  poi_std      표준데이터(도시철도역사·초중등학교·도서관·도시공원·주차장·전통시장·박물관미술관 등): 파일, 안 되면 표준 오픈API
  poi_subway   전국도시철도역사정보표준데이터(국가철도공단, 포털에서 받히지 않으면 레일포털 파일)
  poi_large    행정안전부 생활_대규모점포(지방행정 인허가 자료 누리집 파일, EPSG:5174 → WGS84)
  poi_busstop  국토교통부 전국 버스정류장 위치정보(파일)
  poi_hira     건강보험심사평가원 전국 병의원 및 약국 현황(파일)
  poi_stores   소상공인시장진흥공단 상가(상권)정보(파일) — 필요한 열만, 행은 모두
  poi_probe    후보 자료 찾기(검색 결과·자료 화면·표준 오픈API 응답, 목록만)
  bunyang_probe  청약홈·LH 분양·임대 공고 오픈API 5종 명세·응답 모양(scripts/fetch_bunyang.py, 목록만)
  bunyang        청약홈·LH 분양·임대 공고(scripts/fetch_bunyang.py) → data/raw/place/bunyang/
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
from datetime import date, datetime, timedelta, timezone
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
    # 가입 중인 사업장 전체(법인·개인)를 scripts/build_nps.py 입력 형식으로 따로 모은다(환경변수 NPS_ACTIVE 가 있을 때만, 저장소에는 올리지 않음).
    act_out = os.environ.get("NPS_ACTIVE", "").strip()
    act, yms = [], Counter()
    for row in r:
        n += 1
        st = g(row, "사업장가입상태코드 1 등록 2 탈퇴", "사업장가입상태코드")
        if act_out and st == "1":
            act.append(nps_active_rec(row, g))
            yms[g(row, "자료생성년월")] += 1
        if g(row, "사업장형태구분코드 1 법인 2 개인", "사업장형태구분코드") not in ("1",):
            continue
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
    if act_out:
        ym = re.sub(r"\D", "", yms.most_common(1)[0][0]) if yms else ""
        LOG["jobs"]["nps_closed"]["active_yms"] = dict(yms.most_common(5))
        m = re.search(r"(20\d{2})(\d{2})(\d{2})\D*$", nm or "")
        meta = {"ym": "%s-%s" % (ym[:4], ym[4:6]) if len(ym) >= 6 else "", "released": "-".join(m.groups()) if m else "", "file": nm, "active": len(act)}
        json.dump({"meta": meta, "recs": act}, open(act_out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        LOG["jobs"]["nps_closed"].update(active=len(act), active_meta=meta)


NPS_SIDO = {"강원도": "강원특별자치도", "전라북도": "전북특별자치도"}


def nps_active_rec(row, g):
    """build_nps.py 입력 한 줄: [시도, 시군구, 사업장명, 형태(1 법인·2 개인), 업종코드, 업종명, 가입자, 신규, 상실, 적용일자, 시도코드, 시군구코드].
    시도·시군구 이름은 사업장 지번 주소(없으면 도로명 주소)의 앞 두 낱말. 세종은 시군구가 따로 없어 '세종특별자치시'로 둔다."""
    addr = (g(row, "사업장지번상세주소") or g(row, "사업장도로명상세주소")).split()
    sido = addr[0] if addr else ""
    sgg = addr[1] if len(addr) > 1 else ""
    sido = NPS_SIDO.get(sido, sido)  # 주소에 남은 옛 시도 이름은 지금 이름으로
    if sido.startswith("세종"):
        sgg = sido
    if sido == "경상북도" and sgg == "군위군":  # 2023년 7월 대구광역시로 편입
        sido = "대구광역시"
    def num(k):
        try:
            return int(float(g(row, k) or 0))
        except ValueError:
            return 0
    return [sido, sgg, g(row, "사업장명"), g(row, "사업장형태구분코드 1 법인 2 개인", "사업장형태구분코드"), g(row, "사업장업종코드"),
            g(row, "사업장업종코드명"), num("가입자수"), num("신규취득자수"), num("상실가입자수"), g(row, "적용일자"),
            g(row, "법정동주소광역시도코드"), g(row, "법정동주소광역시시군구코드")]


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
    """시도별 HS 4단위(01~24장) 수출입. 한 번 호출이 수 초 걸려(17개 시도 × 연도 × 24장) 4시간을 넘기던 문제를 고침:
    - 시도 4곳을 동시에 받음(공공데이터포털 하루 호출 한도 안)
    - 이미 받은 파일이 있으면 확정된 지난해 이전 자료는 그대로 쓰고 최근 2년만 다시 받음"""
    from concurrent.futures import ThreadPoolExecutor
    y1 = datetime.now(timezone.utc).year - 1
    years = list(range(2020, y1 + 1))
    old4 = []
    p4 = OUT / "customs_food_hs4.csv.gz"
    if p4.exists():
        with gzip.open(p4, "rt", encoding="utf-8") as f:
            rd = csv.reader(f)
            next(rd, None)
            old4 = [r for r in rd if r and r[0].isdigit() and int(r[0]) < y1 - 1]
    have = {int(r[0]) for r in old4}
    fetch_years = [y for y in years if y not in have or y >= y1 - 1]
    errs, used = [], {}

    def one_sido(arg):
        sc, sn, cands = arg
        rows, er, code = [], [], None
        for y in fetch_years:
            for ch in range(1, 25):
                hs = "%02d" % ch
                got = None
                for c in ([code] if code else cands):
                    try:
                        it = cus_call("sidoitemtrade/getSidoitemtradeList", {"strtYymm": "%d01" % y, "endYymm": "%d12" % y, "sidoCd": c, "hsSgn": hs})
                    except Exception as e:  # noqa: BLE001
                        er.append("%s %d %s: %s" % (sn, y, hs, safe(e)))
                        continue
                    if it:
                        code = c
                        got = it
                        break
                for i in got or []:
                    h = i.get("hsSgn", "")
                    if len(h) == 4:
                        rows.append([y, sc, sn, h, i.get("korePrlstNm", ""), cus_num(i.get("expUsdAmt")), cus_num(i.get("impUsdAmt")), cus_num(i.get("expLnCnt"))])
        print("  hs4", sn, len(rows), flush=True)
        return sc, code, rows, er

    rows4 = [[int(r[0]), r[1], r[2], r[3], r[4], cus_num(r[5]), cus_num(r[6]), cus_num(r[7])] for r in old4]
    with ThreadPoolExecutor(max_workers=4) as ex:
        for sc, code, rows, er in ex.map(one_sido, CUS_SIDO):
            if code:
                used[sc] = code
            rows4 += rows
            errs += er
    rows4.sort(key=lambda r: (r[0], r[1], r[3]))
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


# ── 지역 물가: 국가통계포털 소비자물가조사 시도별 표 찾기(목록과 표 구성만 저장) ──
CPI_PROBE = ["시도별 소비자물가지수", "지역별 소비자물가지수", "소비자물가지수 시도별 품목", "시도별 지출목적별 소비자물가지수",
             "시도별 품목성질별 소비자물가지수", "소비자물가지수 외식", "도시별 소비자물가지수", "생활물가지수 시도", "소비자물가조사 시도"]
CPI_IDS = ["DT_1J22001", "DT_1J22003", "DT_1J22004", "DT_1J22005", "DT_1J22006", "DT_1J22007", "DT_1J22008", "DT_1J22009", "DT_1J22042", "DT_1J22112", "DT_1J22113"]


def kosis_meta(org, tbl, typ):
    u = "https://kosis.kr/openapi/statisticsData.do?method=getMeta&type=%s&apiKey=%s&orgId=%s&tblId=%s&format=json&jsonVD=Y" % (typ, urllib.parse.quote(KOSIS, safe=""), org, tbl)
    d = json.loads(http(u, tries=2, timeout=120))
    if isinstance(d, dict) and d.get("err"):
        raise RuntimeError("KOSIS err %s %s" % (d.get("err"), d.get("errMsg")))
    return d


def job_kosis_cpi_probe():
    out = {"search": {}, "tables": {}}
    cand = {}
    for q in CPI_PROBE:
        u = "https://kosis.kr/openapi/statisticsSearch.do?method=getList&apiKey=%s&searchNm=%s&format=json&jsonVD=Y&resultCount=60" % (urllib.parse.quote(KOSIS, safe=""), urllib.parse.quote(q))
        try:
            d = json.loads(http(u))
            rows = [{k: r.get(k) for k in ("ORG_ID", "ORG_NM", "TBL_ID", "TBL_NM", "STAT_NM", "STRT_PRD_DE", "END_PRD_DE", "PRD_SE", "MT_ATITLE") if k in r} for r in d] if isinstance(d, list) else d
            out["search"][q] = rows
            for r in rows if isinstance(rows, list) else []:
                if "물가" in (r.get("TBL_NM") or "") and r.get("ORG_ID") == "101":
                    cand.setdefault(r["TBL_ID"], r.get("TBL_NM"))
        except Exception as e:  # noqa: BLE001
            out["search"][q] = {"error": safe(e)}
        time.sleep(0.6)
    for t in CPI_IDS:
        cand.setdefault(t, None)
    for tbl in list(cand)[:40]:
        rec = {"name": cand[tbl]}
        try:
            mt = kosis_meta("101", tbl, "ITM")
            objs = {}
            for x in mt if isinstance(mt, list) else []:
                o = objs.setdefault(x.get("OBJ_ID"), {"OBJ_NM": x.get("OBJ_NM"), "items": []})
                o["items"].append([x.get("ITM_ID"), x.get("ITM_NM"), x.get("UP_ITM_ID"), x.get("UNIT_NM")])
            rec["objs"] = {k: {"OBJ_NM": v["OBJ_NM"], "n": len(v["items"]), "items": v["items"][:700]} for k, v in objs.items()}
        except Exception as e:  # noqa: BLE001
            rec["itm_error"] = safe(e)
        for typ in ("TBL", "PRD"):
            try:
                rec[typ] = kosis_meta("101", tbl, typ)
            except Exception as e:  # noqa: BLE001
                rec[typ + "_error"] = safe(e)
        out["tables"][tbl] = rec
        time.sleep(0.6)
    json.dump(out, open(OUT / "kosis_cpi_probe.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    LOG["jobs"]["kosis_cpi_probe"]["found"] = {k: (len(v) if isinstance(v, list) else v) for k, v in out["search"].items()}
    LOG["jobs"]["kosis_cpi_probe"]["tables"] = {k: {"name": v.get("name"), "objs": {o: (x["OBJ_NM"], x["n"]) for o, x in (v.get("objs") or {}).items()}, "err": v.get("itm_error")} for k, v in out["tables"].items()}


# ── 지역 물가: 국가통계포털 소비자물가조사 시도별 통계표(월별, 공표 첫 달부터 전부) ──
# (표, 받을 분류 코드(None이면 전부), 설명). 생활물가·신선식품 표는 묶음 지수만 받는다(품목 지수는 지출목적별 표의 같은 품목과 같은 값).
CPI_TABLES = [
    ("DT_1J22003", None, "소비자물가지수(2020=100), 시도별 총지수"),
    ("DT_1J22002", None, "품목성질별 소비자물가지수(2020=100), 시도별"),
    ("DT_1J22005", ["110", "111", "112", "120", "200", "999"], "생활물가지수(2020=100), 시도별 묶음 지수"),
    ("DT_1J22004", ["10", "11", "12", "13", "20"], "신선식품지수(2020=100), 시도별 묶음 지수"),
    ("DT_1YL20581", None, "소비자물가 등락률(시도/시), e-지방지표"),
]
CPI_BIG = ("DT_1J22001", "지출목적별 소비자물가지수(품목포함, 2020=100), 시도별")


def kosis_range(org, tbl, prd, a, b, order, itm="ALL"):
    """시점 범위(a~b)로 받기. 칸 수 한도(40,000)를 넘으면 OverflowError."""
    p = {"method": "getList", "apiKey": KOSIS, "format": "json", "jsonVD": "Y", "prdSe": prd, "startPrdDe": a, "endPrdDe": b, "orgId": org, "tblId": tbl, "itmId": itm}
    for i in range(1, 9):
        p["objL%d" % i] = order[i - 1] if i <= len(order) else ""
    q = "&".join("%s=%s" % (k, urllib.parse.quote(str(v), safe="+")) for k, v in p.items())
    d = json.loads(http("https://kosis.kr/openapi/Param/statisticsParameterData.do?" + q, timeout=300))
    time.sleep(0.8)
    if isinstance(d, dict) and d.get("err"):
        if str(d["err"]) == "30":
            return []
        if str(d["err"]) == "31":
            raise OverflowError("cell")
        raise RuntimeError("KOSIS err %s %s" % (d.get("err"), d.get("errMsg")))
    return d


def kosis_range_split(org, tbl, prd, a, b, order, codes):
    """칸 수 한도를 넘으면 시점 범위를 반으로 나누어 다시 받는다(월별 YYYYMM)."""
    try:
        return kosis_range(org, tbl, prd, a, b, order)
    except OverflowError:
        ma, mb = int(a[:4]) * 12 + int(a[4:]) - 1, int(b[:4]) * 12 + int(b[4:]) - 1
        if mb <= ma:
            raise
        h = (ma + mb) // 2
        f = lambda m: "%d%02d" % (m // 12, m % 12 + 1)
        return kosis_range_split(org, tbl, prd, a, f(h), order, codes) + kosis_range_split(org, tbl, prd, f(h + 1), b, order, codes)


CPI_COLS = ["PRD_DE", "ITM_ID", "ITM_NM", "UNIT_NM", "DT", "C1", "C1_NM", "C2", "C2_NM"]


def cpi_meta(tbl):
    mt = kosis_meta("101", tbl, "ITM")
    objs = []
    for x in mt:
        if x.get("OBJ_ID") != "ITEM" and x.get("OBJ_ID") not in objs:
            objs.append(x["OBJ_ID"])
    codes = [[x["ITM_ID"] for x in mt if x.get("OBJ_ID") == o] for o in objs]
    prd = kosis_meta("101", tbl, "PRD")
    m = [x for x in prd if x.get("PRD_SE") == "월"]
    a, b = (m[0]["STRT_PRD_DE"].replace(".", ""), m[0]["END_PRD_DE"].replace(".", "")) if m else ("196501", datetime.now(timezone.utc).strftime("%Y%m"))
    items = [[x.get("OBJ_ID"), x.get("ITM_ID"), x.get("ITM_NM"), x.get("UP_ITM_ID"), x.get("UNIT_NM")] for x in mt]
    return objs, codes, a, b, items


def cpi_slim(rows):  # 필요한 열만, 되풀이되는 글자는 한 벌만 두어 메모리를 아낀다
    return [[sys.intern(str(r.get(c, "") or "")) if c != "DT" else str(r.get(c, "") or "") for c in CPI_COLS] for r in rows]


def cpi_write(tbl, rows, items):
    rows.sort(key=lambda r: (r[5], r[7], r[1], r[0]))
    p = OUT / ("kosis_cpi_%s.csv.gz" % tbl)
    with gz_wt(p) as f:
        w = csv.writer(f)
        w.writerow(CPI_COLS)
        w.writerows(rows)
    json.dump({"tbl": tbl, "items": items}, open(OUT / ("kosis_cpi_%s_meta.json" % tbl), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    return len(rows), sorted({r[0] for r in rows})


def job_kosis_cpi():
    done = {}
    for tbl, only, desc in CPI_TABLES:
        try:
            objs, codes, a, b, items = cpi_meta(tbl)
            order = ["ALL"] * len(objs)
            if only:
                k = max(range(len(objs)), key=lambda i: len(codes[i]))
                order[k] = "+".join(only)
            # 10년씩 받고, 칸이 넘치면 기간을 반으로
            rows, y = [], int(a[:4])
            while y <= int(b[:4]):
                rows += cpi_slim(kosis_range_split("101", tbl, "M", max(a, "%d01" % y), min(b, "%d12" % (y + 9)), order, codes))
                y += 10
            n, prds = cpi_write(tbl, rows, items)
            done[tbl] = {"desc": desc, "rows": n, "first": prds[0] if prds else None, "last": prds[-1] if prds else None, "objs": [(o, len(c)) for o, c in zip(objs, codes)], "range": [a, b]}
        except Exception as e:  # noqa: BLE001
            done[tbl] = {"desc": desc, "error": safe(e)}
        print(" ", tbl, json.dumps(done[tbl], ensure_ascii=False)[:300], flush=True)
    LOG["jobs"]["kosis_cpi"]["tables"] = done


def cpi_items_recent(tbl, objs, codes, a, b, ci):
    """이미 받은 파일이 있으면 최근 3년만 다시 받아 그 기간을 덮는다(월간 갱신이 한 시간 넘게 걸리지 않게).
    다시 받은 앞 1년 값이 받아 둔 값과 2% 넘게 다르면(기준연도 개편 등) None → 처음부터 다시 받는다."""
    p = OUT / ("kosis_cpi_%s.csv.gz" % tbl)
    if not p.exists() or os.environ.get("CPI_FULL"):
        return None
    with gzip.open(p, "rt", encoding="utf-8") as f:
        r = csv.reader(f)
        if next(r, None) != CPI_COLS:
            return None
        old = [[sys.intern(x) if i != 4 else x for i, x in enumerate(row)] for row in r]
    if not old:
        return None
    a2 = "%d01" % (int(max(row[0] for row in old)[:4]) - 2)
    new, info = [], {}
    for rc in codes[ci]:
        order = ["ALL"] * len(objs)
        order[ci] = rc
        part = cpi_slim(kosis_range_split("101", tbl, "M", max(a, a2), b, order, codes))
        new += part
        info[rc] = len(part)
    y1 = "%d12" % (int(a2[:4]))
    was = {(row[0], row[5], row[7]): row[4] for row in old if a2 <= row[0] <= y1}
    comp = [(r[0], r[5], r[7]) for r in new if (r[0], r[5], r[7]) in was]
    same = sum(1 for r in new if was.get((r[0], r[5], r[7])) == r[4])
    if not comp or same < len(comp) * 0.98:
        LOG["jobs"]["kosis_cpi_items"]["recent_check"] = "앞 1년 값 %d개 가운데 같은 값 %d개 → 처음부터 다시 받음" % (len(comp), same)
        return None
    LOG["jobs"]["kosis_cpi_items"]["mode"] = "%s 이후만 다시 받아 덮음(겹친 앞 1년 값 %d개 모두 같음)" % (a2, len(comp)) if same == len(comp) else "%s 이후만 다시 받아 덮음" % a2
    return [row for row in old if row[0] < a2] + new, info


def job_kosis_cpi_items():
    """지출목적별 품목 지수: 시도 하나씩, 5년씩(581개 분류 × 60개월 = 34,860칸 < 40,000칸).
    받아 둔 파일이 있으면 최근 3년만 다시 받는다(환경 변수 CPI_FULL=1 이면 늘 처음부터)."""
    tbl, desc = CPI_BIG
    objs, codes, a, b, items = cpi_meta(tbl)
    ci = objs.index("C")
    got = cpi_items_recent(tbl, objs, codes, a, b, ci)
    if got:
        n, prds = cpi_write(tbl, got[0], items)
        LOG["jobs"]["kosis_cpi_items"].update(desc=desc, rows=n, first=prds[0] if prds else None, last=prds[-1] if prds else None, by_region=got[1], objs=[(o, len(c)) for o, c in zip(objs, codes)])
        return
    rows, info = [], {}
    for rc in codes[ci]:
        got, y = 0, int(a[:4])
        while y <= int(b[:4]):
            order = ["ALL"] * len(objs)
            order[ci] = rc
            part = cpi_slim(kosis_range_split("101", tbl, "M", max(a, "%d01" % y), min(b, "%d12" % (y + 4)), order, codes))
            rows += part
            got += len(part)
            y += 5
        info[rc] = got
        print("  ", tbl, rc, got, flush=True)
    n, prds = cpi_write(tbl, rows, items)
    LOG["jobs"]["kosis_cpi_items"].update(desc=desc, rows=n, first=prds[0] if prds else None, last=prds[-1] if prds else None, by_region=info, objs=[(o, len(c)) for o, c in zip(objs, codes)])


# ── 경상북도_밥상물가 정보조회(공공데이터포털 15143783): 22개 시군·도 평균 품목 가격. 공표 값에 날짜가 없어 받은 달로 적고 달마다 쌓는다 ──
GB_PRICE_SGG = [("Gb", "경상북도"), ("Ph", "포항시"), ("Gj", "경주시"), ("Kc", "김천시"), ("Ad", "안동시"), ("Gm", "구미시"), ("Yj", "영주시"),
                ("Yc", "영천시"), ("Sj", "상주시"), ("Mk", "문경시"), ("Gs", "경산시"), ("Us", "의성군"), ("Cs", "청송군"), ("Yy", "영양군"),
                ("Yd", "영덕군"), ("Cd", "청도군"), ("Gy", "고령군"), ("Su", "성주군"), ("Cg", "칠곡군"), ("Ye", "예천군"), ("Bh", "봉화군"),
                ("Uj", "울진군"), ("Ul", "울릉군")]


def gb_price_page(page, fmt_key):
    q = {"serviceKey": KEY, "pageNo": page, "numOfRows": 100}
    if fmt_key:
        q[fmt_key] = "json"
    t = http("https://apis.data.go.kr/6470000/PriceInfoTable/price?" + urllib.parse.urlencode(q), tries=3, timeout=90)
    if "SERVICE_KEY" in t or "SERVICE ERROR" in t.upper() and "<" in t[:5]:
        raise RuntimeError("인증 오류(활용신청 승인 반영 전일 수 있음): " + safe(re.sub(r"\s+", " ", t)[:200]))
    try:
        j = json.loads(t)
        resp = j.get("response", j)
        head, body = resp.get("header") or {}, resp.get("body") or {}
        code = str(head.get("resultCode", "00"))
        if code not in ("00", "0", "000"):
            raise RuntimeError("결과코드 %s %s" % (code, head.get("resultMsg")))
        items = body.get("items") or []
        if isinstance(items, dict):
            items = items.get("item") or []
        if isinstance(items, dict):
            items = [items]
        return items, int(body.get("totalCount") or len(items))
    except ValueError:  # XML로 올 때
        root = ET.fromstring(t.encode("utf-8"))
        code = (root.findtext(".//resultCode") or "00").strip()
        if code not in ("00", "0", "000"):
            raise RuntimeError("결과코드 %s %s" % (code, root.findtext(".//resultMsg")))
        items = [{c.tag: (c.text or "").strip() for c in it} for it in root.iter("item")]
        return items, int(root.findtext(".//totalCount") or len(items))


def job_gb_table_price():
    KST = timezone(timedelta(hours=9))
    now = datetime.now(KST)
    ym, day = now.strftime("%Y%m"), now.strftime("%Y-%m-%d")
    items, last_err = None, None
    for fk in ("type", "_type", None):
        try:
            got, page, total = [], 1, None
            while True:
                it, tot = gb_price_page(page, fk)
                got += it
                total = tot if total is None else total
                if not it or len(got) >= total:
                    break
                page += 1
            items = got
            LOG["jobs"]["gb_table_price"]["format_param"] = fk
            break
        except Exception as e:  # noqa: BLE001
            last_err = safe(e)
            if "인증 오류" in last_err:
                break
    if items is None:
        raise RuntimeError(last_err or "응답 없음")
    LOG["jobs"]["gb_table_price"]["sample"] = items[:3]
    known = {"average" + k for k, _ in GB_PRICE_SGG}
    LOG["jobs"]["gb_table_price"]["other_keys"] = sorted({k for it in items for k in it if k not in known})
    head = ["받은달", "받은날", "no", "품목", "지역코드", "지역", "값"]
    new = []
    for it in items:
        for k, nm in GB_PRICE_SGG:
            v = it.get("average" + k)
            new.append([ym, day, str(it.get("no", "")), str(it.get("itemName", "")).strip(), k, nm, "" if v is None else str(v).strip()])
    p = OUT / "gb_table_price.csv.gz"
    old = list(csv.reader(gzip.open(p, "rt", encoding="utf-8"))) if p.exists() else []
    keep = [r for r in old[1:] if r and r[0] != ym]  # 같은 달에 다시 받으면 그달 값만 새것으로
    rows = sorted(keep + new, key=lambda r: (r[0], int(r[2]) if r[2].isdigit() else 0, r[3], [k for k, _ in GB_PRICE_SGG].index(r[4]) if r[4] in dict(GB_PRICE_SGG) else 99))
    save_csv("gb_table_price", head, rows)
    LOG["jobs"]["gb_table_price"].update(month=ym, items=len(items), rows=len(rows), months=sorted({r[0] for r in rows}))


def job_gb_table_price_hist():
    """경상북도 물가정보 누리집 '밥상물가' 월별 표(2009년 12월~, 누리집이 공표한 달 전부): 22개 시군·도 평균, 품목 14개 안팎.
    값은 누리집 표 그대로(0은 그달 조사 값이 없는 칸). 규격은 표 아래 안내 문구를 따로 적는다."""
    base = "https://www.gb.go.kr/open_content/mulga/mulga_gb/pages/table_price/table_price.jsp"
    dec = lambda b: b.decode("cp949", "replace")
    t0 = dec(http(base, raw=True, timeout=90))
    opts = sorted(set(re.findall(r'<option value="(\d{4}-\d{2}-\d{2})"', t0)))
    body = re.sub(r"<!--.*?-->", "", t0, flags=re.S)
    units = [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", x)).strip() for x in re.findall(r'<p class="ex">(.*?)</p>', body, flags=re.S)]
    rows, by = [], {}
    for d in opts:
        try:
            t = dec(http(base, data=urllib.parse.urlencode({"symode": "1", "cpage": "1", "inquiry_date_string": d}).encode(), raw=True, timeout=90))
        except Exception as e:  # noqa: BLE001
            by[d] = "error " + safe(e)
            continue
        i = t.find('id="printArea"')
        seg = t[i:t.find("</table>", i)] if i >= 0 else ""
        head = [re.sub(r"\s+", "", re.sub(r"<[^>]+>", "", h)) for h in re.findall(r"<th[^>]*>(.*?)</th>", seg, flags=re.S)]
        n = 0
        for tr in re.findall(r"<tr>(.*?)</tr>", seg.split("<tbody>", 1)[-1], flags=re.S):
            cells = [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", c)).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, flags=re.S)]
            if len(cells) < 2 or len(cells) != len(head):
                continue
            for h, v in zip(head[1:], cells[1:]):
                rows.append([d[:4] + d[5:7], d, h, cells[0], v.replace(",", "")])
                n += 1
        by[d] = n
        time.sleep(0.4)
    save_csv("gb_table_price_hist", ["조사월", "조사일", "품목", "지역", "값"], rows)
    LOG["jobs"]["gb_table_price_hist"].update(months=len(opts), first=opts[0] if opts else None, last=opts[-1] if opts else None, rows=len(rows),
                                            units=units, items=sorted({r[2] for r in rows}), regions=sorted({r[3] for r in rows}), by_month=by)


def job_rtms_codes():
    """실거래가 조회 지역 코드표(data/rtms/sgg_codes.json)를 받은 법정동 파일로 만든다(scripts/rtms_codes.py)."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import rtms_codes  # noqa: E402
    p = OUT / "lawd.csv.gz"
    if not p.exists():
        LOG["jobs"].setdefault("lawd", {})
        job_lawd()
    out = rtms_codes.build(p, "공공데이터포털 15063424(국토교통부_전국 법정동)")
    rtms_codes.OUT.parent.mkdir(parents=True, exist_ok=True)
    rtms_codes.OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    leaves = [c for c, x in out["sgg"].items() if x["leaf"]]
    LOG["jobs"]["rtms_codes"].update(sido=len(out["sido"]), sgg=len(out["sgg"]), leaves=len(leaves), old=len(out["old"]),
                                     new2026=sorted(c for c, x in out["sgg"].items() if x["created"] >= "20260101")[:80])


def job_onbid(mode):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import fetch_onbid  # noqa: E402
    r = fetch_onbid.probe() if mode == "probe" else fetch_onbid.probe2() if mode == "probe2" else fetch_onbid.probe3() if mode == "probe3" else fetch_onbid.job_files() if mode == "files" else fetch_onbid.run()
    k = "onbid_" + mode if mode != "run" else "onbid"
    LOG["jobs"].setdefault(k, {}).update(result=r)


def job_bunyang(mode):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import fetch_bunyang  # noqa: E402
    r = fetch_bunyang.probe() if mode == "probe" else fetch_bunyang.probe2() if mode == "probe2" else fetch_bunyang.run()
    LOG["jobs"].setdefault("bunyang_" + mode if mode != "run" else "bunyang", {}).update(result=r)


# ── 한국부동산원 아파트 매매가격지수(국가통계포털): 표 찾기 ──
HPI_PROBE = ["아파트 매매가격지수", "아파트 매매 가격지수 시군구", "주택가격동향조사 아파트 매매가격지수", "매매가격지수 아파트 지역별", "주간 아파트 매매가격지수", "월간 아파트 매매가격지수"]


def job_hpi_probe():
    out = {"search": {}, "tables": {}}
    cand = {}
    for q in HPI_PROBE:
        u = "https://kosis.kr/openapi/statisticsSearch.do?method=getList&apiKey=%s&searchNm=%s&format=json&jsonVD=Y&resultCount=80" % (urllib.parse.quote(KOSIS, safe=""), urllib.parse.quote(q))
        try:
            d = json.loads(http(u))
            rows = [{k: r.get(k) for k in ("ORG_ID", "ORG_NM", "TBL_ID", "TBL_NM", "STAT_NM", "STRT_PRD_DE", "END_PRD_DE", "PRD_SE", "MT_ATITLE") if k in r} for r in d] if isinstance(d, list) else d
            out["search"][q] = rows
            for r in rows if isinstance(rows, list) else []:
                nm = r.get("TBL_NM") or ""
                if "매매" in nm and "지수" in nm and ("아파트" in nm or "주택" in nm):
                    cand.setdefault((r.get("ORG_ID"), r["TBL_ID"]), nm)
        except Exception as e:  # noqa: BLE001
            out["search"][q] = {"error": safe(e)}
        time.sleep(0.6)
    for (org, tbl), nm in list(cand.items())[:30]:
        rec = {"org": org, "name": nm}
        try:
            mt = json.loads(http("https://kosis.kr/openapi/statisticsData.do?method=getMeta&type=ITM&apiKey=%s&orgId=%s&tblId=%s&format=json&jsonVD=Y" % (urllib.parse.quote(KOSIS, safe=""), org, tbl), tries=2))
            objs = {}
            for x in mt if isinstance(mt, list) else []:
                o = objs.setdefault(x.get("OBJ_ID"), {"OBJ_NM": x.get("OBJ_NM"), "items": []})
                o["items"].append([x.get("ITM_ID"), x.get("ITM_NM"), x.get("UP_ITM_ID"), x.get("UNIT_NM")])
            rec["objs"] = {k: {"OBJ_NM": v["OBJ_NM"], "n": len(v["items"]), "items": v["items"][:400]} for k, v in objs.items()}
        except Exception as e:  # noqa: BLE001
            rec["itm_error"] = safe(e)
        for typ in ("PRD",):
            try:
                rec[typ] = json.loads(http("https://kosis.kr/openapi/statisticsData.do?method=getMeta&type=%s&apiKey=%s&orgId=%s&tblId=%s&format=json&jsonVD=Y" % (typ, urllib.parse.quote(KOSIS, safe=""), org, tbl), tries=2))
            except Exception as e:  # noqa: BLE001
                rec[typ + "_error"] = safe(e)
        out["tables"][tbl] = rec
        time.sleep(0.6)
    json.dump(out, open(OUT / "hpi_probe.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    LOG["jobs"]["hpi_probe"]["tables"] = {k: {"name": v.get("name"), "org": v.get("org"), "objs": {o: (x["OBJ_NM"], x["n"]) for o, x in (v.get("objs") or {}).items()}, "prd": v.get("PRD")} for k, v in out["tables"].items()}


# 한국부동산원 전국주택가격동향조사 매매가격지수(월간): 표마다 전체 기간·전체 지역·전체 항목을 받아 data/raw/place/kosis_hpi_<표>.csv.gz
HPI_TABLES = [("408", "DT_30404_A012", "유형별 매매가격지수(월간, 2021.6=100 — 표 A)"), ("408", "DT_30404_B012", "유형별 매매가격지수(표 B)"),
              ("408", "DT_30404_C012", "유형별 매매가격지수(표 C)"), ("408", "DT_40803_N0001", "유형별 매매가격지수(2003~2025 계열)"),
              ("101", "DT_1YL20163E", "아파트매매가격지수(시도/시/군/구, 지역통계)")]
HPI_COLS = ["PRD_DE", "PRD_SE", "ITM_ID", "ITM_NM", "UNIT_NM", "DT", "C1", "C1_NM", "C2", "C2_NM", "C3", "C3_NM"]


def job_hpi():
    done = {}
    for org, tbl, desc in HPI_TABLES:
        try:
            mt = kosis_meta(org, tbl, "ITM")
            objs = []
            for x in mt:
                if x.get("OBJ_ID") != "ITEM" and x.get("OBJ_ID") not in objs:
                    objs.append(x["OBJ_ID"])
            codes = [[x["ITM_ID"] for x in mt if x.get("OBJ_ID") == o] for o in objs]
            prd = kosis_meta(org, tbl, "PRD")
            m = [x for x in prd if x.get("PRD_SE") == "월"]
            if not m:
                done[tbl] = {"desc": desc, "skip": "월 자료 없음", "prd": prd}
                continue
            a, b = m[0]["STRT_PRD_DE"].replace(".", ""), m[0]["END_PRD_DE"].replace(".", "")
            order = ["ALL"] * len(objs)
            rows, y = [], int(a[:4])
            while y <= int(b[:4]):
                for r in kosis_range_split(org, tbl, "M", max(a, "%d01" % y), min(b, "%d12" % (y + 4)), order, codes):
                    rows.append([str(r.get(c, "") or "") for c in HPI_COLS])
                y += 5
            rows.sort(key=lambda r: (r[6], r[8], r[10], r[2], r[0]))
            with gz_wt(OUT / ("kosis_hpi_%s.csv.gz" % tbl)) as f:
                w = csv.writer(f)
                w.writerow(HPI_COLS)
                w.writerows(rows)
            items = [[x.get("OBJ_ID"), x.get("OBJ_NM"), x.get("ITM_ID"), x.get("ITM_NM"), x.get("UP_ITM_ID"), x.get("UNIT_NM")] for x in mt]
            json.dump({"org": org, "tbl": tbl, "desc": desc, "range": [a, b], "items": items}, open(OUT / ("kosis_hpi_%s_meta.json" % tbl), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
            prds = sorted({r[0] for r in rows})
            done[tbl] = {"desc": desc, "rows": len(rows), "first": prds[0] if prds else None, "last": prds[-1] if prds else None,
                         "objs": [(o, len(c)) for o, c in zip(objs, codes)], "range": [a, b]}
        except Exception as e:  # noqa: BLE001
            done[tbl] = {"desc": desc, "error": safe(e)}
        print(" ", tbl, json.dumps(done[tbl], ensure_ascii=False)[:300], flush=True)
    LOG["jobs"]["hpi"]["tables"] = done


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
    # 응답은 보통 1초 안팎인데 가끔 멈춘 채 오지 않는다(점검 작업에서 90초 넘게 기다린 호출이 있었음): 오래 기다리지 않고 다시 부른다
    t = http("https://apis.data.go.kr/B340014/%s/%s?%s" % (UNI_SVC[svc], op, urllib.parse.urlencode(q)), tries=4, timeout=25)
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
    # 아직 받지 않은 공시연도를 최근 연도부터 먼저 채우고, 시간·한도가 남으면 이미 받은 가장 최근 공시연도를 다시 받는다
    # (대학알리미 공시는 한 해에도 여러 차례 나뉘어 올라온다). 한 해 분량(학교 약 380곳 × 기능 7개)이 한 번 실행 시간을 거의 다 쓰므로
    # 최근 연도를 먼저 다시 받으면 이전 연도가 끝내 채워지지 않는다.
    # 지난 실행에서 호출이 실패한 연도(log_uni.json 'coop_fail')는 아직 받지 않은 연도처럼 다시 받는다
    try:
        redo = {y for y, n in json.load(open(OUT / "log_uni.json", encoding="utf-8")).get("coop_fail", {}).items() if n}
    except Exception:  # noqa: BLE001
        redo = set()
    # 예전 받기(한 쪽 1,000줄만)로 잘린 연도: 어느 기능이든 한 학교 줄 수가 꼭 1,000이면 그 연도를 다시 받는다
    import gzip as _g
    for op in per:
        p = OUT / "uni" / ("coop_" + op + ".csv.gz")
        if p.exists():
            with _g.open(p, "rt", encoding="utf-8") as f:
                cc = Counter((r.get("요청 공시연도"), r.get("요청 학교아이디")) for r in csv.DictReader(f))
            redo |= {y for (y, _), n in cc.items() if n == 1000}
    lg["coop_redo"] = sorted(redo)
    order = [y for y in latest if y not in have or y in redo] + ([latest[0]] if latest and latest[0] in have and latest[0] not in redo else [])
    lg["coop_order"] = order
    fails = {}
    for y in order:
        ids = sorted({it.get("schlId", "") for it in by_year[y] if it.get("schlId")})
        if UNI_CALLS[0] - start + len(ids) * len(per) > budget or time.time() - t0 > 120 * 60:
            break
        cut, run = False, 0
        for sid in ids:
            # 작업 제한 시간(240분)에 걸리면 받은 것이 모두 사라지므로 200분에서 멈춘다. 호출 한도 초과 등으로 30번 잇따라 실패해도 멈춘다.
            # 다 받지 못한 연도는 버리고(앞서 받아 둔 그 연도 파일은 그대로) 다음 실행에서 다시 받는다
            if time.time() - t0 > 200 * 60 or run >= 30:
                cut = True
                break
            for op in per:
                try:
                    # 학교 하나에 1,000줄이 넘는 기능이 있다(현장실습: 학과·학기·유형별 줄). 한 쪽만 받으면 잘리므로 모든 쪽을 받는다(결과코드도 uni_all이 확인)
                    its, tot = uni_all("coop", op, svyYr=y, schlId=sid)
                    if len(its) < tot:
                        raise RuntimeError("coop %s %s %s: %d/%d줄만 받음" % (op, y, sid, len(its), tot))
                    rows[op] += [([y, sid], it) for it in its]
                    run = 0
                except Exception as e:  # noqa: BLE001
                    fails[y] = fails.get(y, 0) + 1
                    run += 1
                    if len(errs) < 40:
                        errs.append(safe(e))
                time.sleep(0.03)
        if cut:
            for op in per:
                rows[op] = [r for r in rows[op] if r[0][0] != y]
            fails.pop(y, None)
            lg["coop_cut"] = y
            break
        for op in per:
            done.setdefault(op, []).append(y)
    lg["coop_years"] = done
    got_y = set(done.get(per[0], [])) if per else set()
    for y in redo - got_y:  # 다시 받아야 했는데 이번에 다 받지 못한 연도는 다음 실행으로 넘긴다
        fails.setdefault(y, 1)
    lg["coop_fail"] = dict(sorted(fails.items()))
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


def job_uni_check():
    """대학알리미 오픈API 점검(호출 몇십 번): 공시연도별 학교 목록 수(2005년부터), 학교별 산학협력 값이 학교 아이디·공시연도로
    받아지는지와 응답 시간, 지역별 통계에 공시연도를 주면 이전 연도가 나오는지. 결과는 uni_check.json(화면에는 쓰지 않음)."""
    out = {"univ": {}, "coop": {}, "regional": {}}
    ids = {}
    for y in range(2005, date.today().year + 1):
        t = time.time()
        try:
            code, msg, tot, its = uni_call("basic", "getUniversityCode", svyYr=y, numOfRows=1000)
            out["univ"][str(y)] = {"code": code, "tot": tot, "n": len(its), "sec": round(time.time() - t, 2), "keys": sorted(its[0]) if its else []}
            ids[y] = [it.get("schlId", "") for it in its if it.get("schlId")]
        except Exception as e:  # noqa: BLE001
            out["univ"][str(y)] = {"error": safe(e), "sec": round(time.time() - t, 2)}
    for y in (2025, 2024, 2020, 2015, 2010):
        for sid in (ids.get(y) or ids.get(max(ids) if ids else 0) or [])[:3]:
            for op in UNI_COOP:
                t = time.time()
                try:
                    code, msg, tot, its = uni_call("coop", op, svyYr=y, schlId=sid, numOfRows=100)
                    out["coop"]["%s/%s/%s" % (y, sid, op)] = {"code": code, "msg": msg, "tot": tot, "n": len(its), "sec": round(time.time() - t, 2),
                                                             "first": {k: v for k, v in (its[0] if its else {}).items() if k != "schlKrnNm"}}
                except Exception as e:  # noqa: BLE001
                    out["coop"]["%s/%s/%s" % (y, sid, op)] = {"error": safe(e), "sec": round(time.time() - t, 2)}
    for y in (2025, 2020, 2015):
        for prm in ({"svyYr": y}, {"svyYr": y, "schlDivCd": "02"}):
            t = time.time()
            try:
                code, msg, tot, its = uni_call("finance", "getRegionalTuitionCrntSt", numOfRows=100, **prm)
                out["regional"]["%s" % sorted(prm.items())] = {"code": code, "tot": tot, "n": len(its), "sec": round(time.time() - t, 2),
                                                               "years": sorted({it.get(k, "") for it in its for k in ("fieldType4", "fieldType5", "fieldType6", "indctFirstSvyYr", "indctSecondSvyYr", "indctThirdSvyYr")} - {""})}
            except Exception as e:  # noqa: BLE001
                out["regional"]["%s" % sorted(prm.items())] = {"error": safe(e)}
    json.dump(out, open(OUT / "uni_check.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    LOG["jobs"]["uni_check"]["calls"] = UNI_CALLS[0]


# ── 생활 인프라 위치 자료(부동산 지도의 주변 시설, tools/poi/build.py 가 data/poi 로 묶음) ──
# 원자료는 data/raw/place/poi/<이름>.csv.gz(받은 열 그대로, 대표자·전화·사업자번호 같은 열은 뺌)와 <이름>.meta.json(자료 번호·제목·파일·화면의 수정일)
POI = OUT / "poi"
POI_DROP = re.compile(r"대표|성명|총장|원장명|교장|전화|팩스|휴대|이메일|e-?mail|사업자.?번호|사업자등록|법인등록|홈페이지|암호화|우편번호|담당자", re.I)
UDDI = re.compile(r"uddi:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:_\d+)?")


def portal_meta(t):
    """자료 화면의 설명 표(th → td): 제공기관·수정일·업데이트 주기·전체 행 등."""
    m = {}
    for k, v in re.findall(r"<th[^>]*>(.*?)</th>\s*<td[^>]*>(.*?)</td>", t, re.S):
        k = re.sub(r"<[^>]+>|\s+", " ", k).strip()
        v = re.sub(r"<[^>]+>|\s+", " ", v).strip()
        if k and k not in m and len(k) < 30:
            m[k] = v[:300]
    ttl = re.search(r"<title>(.*?)</title>", t, re.S)
    m["_title"] = re.sub(r"\s+", " ", ttl.group(1)).strip()[:200] if ttl else ""
    return m


def portal_latest(pk, kinds=("fileData", "standard"), want=None):
    """자료 화면에서 지금 걸려 있는 파일 상세 번호(uddi)를 찾아 받는다(파일이 바뀌어도 번호를 고치지 않게)."""
    errs = []
    for kind in kinds:
        try:
            t = http("https://www.data.go.kr/data/%s/%s.do" % (pk, kind), tries=2, timeout=90)
        except Exception as e:  # noqa: BLE001
            errs.append("%s: %s" % (kind, safe(e)))
            continue
        ids = []
        for u in UDDI.findall(t):
            if u not in ids:
                ids.append(u)
        for u in ids[:6]:
            try:
                nm, b = portal_file(pk, u)
            except Exception as e:  # noqa: BLE001
                errs.append("%s %s: %s" % (kind, u, safe(e)))
                continue
            if len(b) < 200 or (want and not re.search(want, nm, re.I)):
                errs.append("%s %s: 맞지 않는 파일 %s" % (kind, u, nm))
                continue
            return nm, b, {"pk": pk, "kind": kind, "uddi": u, "file": nm, "bytes": len(b), "page": portal_meta(t)}
        if not ids:
            errs.append("%s: 파일 번호 없음" % kind)
    raise RuntimeError(" / ".join(errs)[:600])


def _decode_head(b):
    try:
        b[:200000].decode("utf-8-sig")
        return "utf-8-sig"
    except UnicodeDecodeError as e:
        if e.start > 199990:  # 끝에서 잘린 글자
            return "utf-8-sig"
    return "cp949"


def _zname(fn):
    try:
        return fn.encode("cp437").decode("cp949")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return fn


def _is_xlsx(nm, b):
    if nm.lower().endswith(".xlsx"):
        return True
    if b[:2] != b"PK":
        return False
    try:
        names = zipfile.ZipFile(io.BytesIO(b)).namelist()
    except zipfile.BadZipFile:
        return False
    return "[Content_Types].xml" in names and any(n.startswith("xl/") for n in names)


def table_members(nm, b, want=None):
    """받은 파일(csv·xlsx·zip) → [(파일 이름, 행 목록)]. zip 이면 안의 표마다(이름에 확장자가 없는 엑셀 파일도 엑셀로 읽음)."""
    if b[:2] == b"PK" and not _is_xlsx(nm, b):
        z = zipfile.ZipFile(io.BytesIO(b))
        out = []
        for fn in z.namelist():
            if fn.endswith("/") or (want and not re.search(want, _zname(fn))):
                continue
            out += table_members(_zname(fn), z.read(fn))
        return out
    if b[:2] == b"PK":
        import openpyxl  # noqa: PLC0415
        wb = openpyxl.load_workbook(io.BytesIO(b), read_only=True, data_only=True)
        out = []
        for ws in wb.worksheets:
            rows = [["" if c is None else str(c).strip() for c in r] for r in ws.iter_rows(values_only=True)]
            # 제목 줄이 몇 줄 있으면 열 이름이 가장 많이 찬 줄부터
            hi = max(range(min(10, len(rows))), key=lambda i: sum(1 for x in rows[i] if x)) if rows else 0
            out.append(("%s#%s" % (nm, ws.title), rows[hi:]))
        return out
    if nm.lower().endswith((".csv", ".txt")) or b"," in b[:2000]:
        return [(nm, list(csv.reader(io.StringIO(b.decode(_decode_head(b), "replace")))))]
    return []


def poi_save(name, head, rows, meta):
    """원자료 행을 그대로(개인정보·쓸모없는 열만 빼고) data/raw/place/poi/<name>.csv.gz 로."""
    POI.mkdir(parents=True, exist_ok=True)
    head = [str(h).replace("﻿", "").strip() for h in head]
    keep = [i for i, h in enumerate(head) if h and not POI_DROP.search(h)]
    body = []
    for r in rows:
        v = [("" if i >= len(r) or r[i] is None else str(r[i]).strip()) for i in keep]
        if any(v):
            body.append(v)
    with gz_wt(POI / (name + ".csv.gz")) as f:
        w = csv.writer(f)
        w.writerow([head[i] for i in keep])
        w.writerows(body)
    meta = dict(meta, name=name, rows=len(body), head=[head[i] for i in keep], dropped=[h for h in head if h and POI_DROP.search(h)],
                fetched=datetime.now(timezone.utc).isoformat()[:19])
    json.dump(meta, open(POI / (name + ".meta.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    LOG["jobs"].setdefault("poi_saved", {})[name] = {"rows": len(body), "file": meta.get("file"), "head": meta["head"][:40], "sample": body[:2]}
    print("SAVED", name, len(body), meta.get("file"), "|", ",".join(meta["head"][:40]), flush=True)
    return len(body)


def portal_std(pk):
    """표준데이터 전국 통합 자료: 자료 화면의 'CSV 다운로드' 단추와 같은 길(열 목록 columList.json → 1만 행씩 standard.json).
    화면 원문(std-download-manager.js)에서 읽은 방식이며 인증키·로그인이 필요 없다."""
    t = http("https://www.data.go.kr/data/%s/standard.do" % pk, tries=2, timeout=90)
    if "stdCsvDownloadBtn" not in t:
        raise RuntimeError("표준데이터 내려받기 단추 없음(기관 누리집에서 내려받는 자료)")
    h = json.loads(http("https://www.data.go.kr/download/columList.json?pk=%s&ext=CSV" % pk, tries=3, timeout=120))
    tv = h.get("tableVO") or {}
    cols = [c for c in (h.get("columList") or []) if c.get("columCode")]
    total = int(h.get("totalCount") or 0)
    if not cols or not total or not tv.get("svcTableNm"):
        raise RuntimeError("열 목록 없음: %s" % safe(json.dumps(h, ensure_ascii=False)[:300]))
    names = tv.get("colNmList")
    names = names if isinstance(names, list) else [names] if names else []
    rows, per = [], 10000
    for page in range(1, (total + per - 1) // per + 1):
        q = [("colNmList", x) for x in names] + [("totalCount", total), ("svcTableNm", tv["svcTableNm"]), ("perPage", per), ("page", page)]
        j = json.loads(http("https://www.data.go.kr/download/standard.json?publicDataPk=%s&%s" % (pk, urllib.parse.urlencode(q)), tries=4, timeout=300))
        if isinstance(j, dict):
            j = next((v for v in j.values() if isinstance(v, list)), [])
        rows += [["" if r.get(c["columCode"]) is None else str(r.get(c["columCode"])) for c in cols] for r in j]
        time.sleep(0.5)
    if len(rows) < total * 0.98:
        raise RuntimeError("행 수 모자람: %d / %d" % (len(rows), total))
    meta = {"pk": pk, "kind": "standard", "file": h.get("fileName") or "", "total": total, "svc": tv["svcTableNm"], "page": portal_meta(t)}
    return [c.get("columNm") or c["columCode"] for c in cols], rows, meta


def poi_std_api(svc):
    """표준데이터 오픈API(api.data.go.kr) 전부 → (열, 행). 활용신청한 인증키가 있어야 한다."""
    rows, page, total, head = [], 1, None, None
    while True:
        u = "https://api.data.go.kr/openapi/%s?serviceKey=%s&pageNo=%d&numOfRows=1000&type=json" % (svc, urllib.parse.quote(KEY, safe=""), page)
        t = http(u, tries=3, timeout=120)
        try:
            j = json.loads(t)
        except ValueError:
            raise RuntimeError("응답이 JSON 아님: %s" % safe(t[:200]))
        body = (j.get("response") or {}).get("body") or {}
        items = body.get("items") or []
        if isinstance(items, dict):
            items = items.get("item") or []
        if total is None:
            total = int(body.get("totalCount") or 0)
            if not total:
                raise RuntimeError("응답 없음: %s" % safe(json.dumps(j, ensure_ascii=False)[:300]))
        if head is None and items:
            head = sorted(items[0])
        rows += [[str(it.get(k, "") or "") for k in head] for it in items]
        if not items or len(rows) >= total:
            break
        page += 1
    return head or [], rows


# 표준데이터·파일데이터: (이름, 자료 번호, 화면 종류, 표준 오픈API 이름 후보, 파일 이름 조건)
# 받는 방법(kinds): "std" 표준데이터 전국 통합(portal_std) · "fileData"/"standard" 자료 화면의 파일(portal_latest) · 끝으로 표준 오픈API(apis, 활용신청한 키만)
# 표준데이터 화면의 파일 목록은 제공기관(시군구)별 파일이라 "standard" 로 받으면 한 기관 것만 받게 되므로 전국 통합은 "std" 로만 받는다.
POI_STD = [
    ("school", "15021148", ("std", "standard", "fileData"), ["tn_pubr_public_elesch_mskul_lc_api"], None),
    ("library", "15013109", ("std",), ["tn_pubr_public_lbrry_api"], None),
    ("park", "15012890", ("std",), ["tn_pubr_public_cty_park_info_api"], None),
    ("parking", "15012896", ("std",), ["tn_pubr_prkplce_info_api"], None),
    ("market", "15052837", ("fileData",), [], None),          # 소상공인시장진흥공단 전통시장 현황(시장 코드·유형)
    ("market_std", "15012894", ("std",), ["tn_pubr_public_trdit_mrkt_api"], None),   # 전국전통시장표준데이터(위도·경도)
    ("museum", "15017323", ("std",), ["tn_pubr_public_museum_artgr_info_api"], None),
    ("rail_kr", "15067652", ("fileData",), [], None),         # 국가철도공단 철도역 정보
    ("rail_korail", "15127532", ("fileData",), [], None),     # 한국철도공사 역 위치 정보
    ("airport", "15002851", ("fileData",), [], None),         # 한국공항공사 공항 위치정보
    ("univ", "15138981", ("fileData",), [], None),            # 교육부 대학교 주소기반 좌표정보
]
# 후보 찾기로 알게 된 자료를 코드 고치지 않고 시험할 때: POI_EXTRA='[["이름", "번호", ["fileData"], [], null], …]'
POI_EXTRA = json.loads(os.environ.get("POI_EXTRA", "") or "[]")


def job_poi_std():
    errs = {}
    only = set(os.environ.get("POI_ONLY", "").split())
    for name, pk, kinds, apis, want in POI_STD + [tuple(x) for x in POI_EXTRA]:
        if only and name not in only:
            continue
        if "std" in kinds:
            try:
                head, rows, meta = portal_std(pk)
                poi_save(name, head, rows, meta)
                time.sleep(1)
                continue
            except Exception as e:  # noqa: BLE001
                errs[name] = {"std": safe(e)}
        kinds = tuple(k for k in kinds if k != "std")
        try:
            if not kinds:
                raise RuntimeError("파일 받기 없음")
            nm, b, meta = portal_latest(pk, kinds, want)
            mem = [m for m in table_members(nm, b) if len(m[1]) > 1]
            if not mem:
                raise RuntimeError("표 없음: %s" % nm)
            fn, rows = max(mem, key=lambda m: len(m[1]))
            meta["member"] = fn
            poi_save(name, rows[0], rows[1:], meta)
            errs.pop(name, None)
            continue
        except Exception as e:  # noqa: BLE001
            errs.setdefault(name, {})["file"] = safe(e)
        for a in apis or []:
            try:
                head, rows = poi_std_api(a)
                poi_save(name, head, rows, {"pk": pk, "kind": "openapi", "api": a})
                errs.pop(name, None)
                break
            except Exception as e:  # noqa: BLE001
                errs.setdefault(name, {})[a] = safe(e)
        time.sleep(1)
    LOG["jobs"]["poi_std"]["errors"] = errs
    for k, v in errs.items():
        print("STDERR", k, json.dumps(v, ensure_ascii=False)[:500], flush=True)


def _poi_one(name, pk, want=None):
    nm, b, meta = portal_latest(pk, ("fileData",))
    mem = [m for m in table_members(nm, b, want) if len(m[1]) > 1]
    fn, rows = max(mem, key=lambda m: len(m[1]))
    poi_save(name, rows[0], rows[1:], dict(meta, member=fn))


KRIC_SUBWAY = "https://data.kric.go.kr/rips/dataset/download.file?type=filedata&id=32&operation=1"
KRIC_PAGE = "https://data.kric.go.kr/rips/M_01_01/detail.do?id=32"


def job_poi_subway():
    """전국도시철도역사정보표준데이터(15013205): 공공데이터포털 파일(국가철도공단_도시광역철도_역사정보, 15093755)이
    '기관자체에서 다운로드'라 포털에서 받히지 않으면, 연결된 레일포털(국가철도공단 철도산업정보센터) 자료 화면의 내려받기 단추 주소로 받는다."""
    errs = {}
    try:
        nm, b, meta = portal_latest("15093755", ("fileData",))
    except Exception as e:  # noqa: BLE001
        errs["portal"] = safe(e)
        try:
            page = http(KRIC_PAGE, tries=4, timeout=60)
        except Exception as e2:  # noqa: BLE001
            errs["kric_page"] = safe(e2)
            page = ""
        title = re.search(r'<h6 class="xlsx">([^<]+)</h6>', page)
        b = http(KRIC_SUBWAY, raw=True, tries=5, timeout=300)
        nm = (title.group(1).strip() if title else "전체_도시철도역사정보") + ".xlsx"
        pm = {}
        for k in ("수정일", "등록일", "업데이트주기", "차기등록예정일"):
            m = re.search(r"<th[^>]*>\s*%s\s*</th>\s*<td[^>]*>(.*?)</td>" % k, page, re.S)
            if m:
                pm[k] = re.sub(r"<[^>]+>|\s+", " ", m.group(1)).strip()
        pm["_title"] = "전국도시철도역사정보표준데이터 | 레일포털"
        meta = {"pk": "15013205", "kind": "standard", "file": nm, "bytes": len(b), "via": "레일포털(data.kric.go.kr) 자료 32", "page": pm, "errors": errs}
    mem = [m for m in table_members(nm, b) if len(m[1]) > 1]
    if not mem:
        raise RuntimeError("표 없음: %s %s" % (nm, safe(b[:200])))
    fn, rows = max(mem, key=lambda m: len(m[1]))
    poi_save("subway", rows[0], rows[1:], dict(meta, member=fn))


LOCALDATA = "https://file.localdata.go.kr/file/%s/info"


def _tm5174():
    """보정계수 안들어간 Bessel 중부원점TM(EPSG:5174, 지방행정 인허가 자료 좌표) → WGS84. pyproj 가 있을 때만."""
    try:
        from pyproj import Transformer  # noqa: PLC0415
    except ImportError:
        return None
    src = ("+proj=tmerc +lat_0=38 +lon_0=127.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +units=m +no_defs "
           "+towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43")
    return Transformer.from_crs(src, "EPSG:4326", always_xy=True)


def job_poi_large():
    """행정안전부 「생활_대규모점포」(15045013, 지방자치단체 인허가 자료를 전국으로 모은 것): 공공데이터포털 화면이 알려 주는
    지방행정 인허가 자료 누리집(file.localdata.go.kr)의 내려받기 주소를 찾아 받고, 좌표(EPSG:5174)를 WGS84 위도·경도로 바꿔 열을 더한다."""
    info = LOCALDATA % "large_scale_retail_stores"
    page = http(info, tries=2, timeout=60)
    pg = OUT / "poi_pages"
    pg.mkdir(parents=True, exist_ok=True)
    (pg / "localdata_large_scale_retail_stores.html").write_text(safe_all(page), encoding="utf-8")
    host = "https://file.localdata.go.kr"
    cands = []
    for h in re.findall(r"""(?:href|action|data-url|data-href)=["']([^"']+)["']""", page) + re.findall(r"""location\.href\s*=\s*["']([^"']+)["']""", page) + \
            re.findall(r"""["'](/[^"'\s]*(?:down|Down|file)[^"'\s]*)["']""", page):
        u = h if h.startswith("http") else host + (h if h.startswith("/") else "/" + h)
        if re.search(r"down|\.csv|\.zip|\.xlsx", u, re.I) and u not in cands:
            cands.append(u)
    errs, got = {}, None
    for u in cands[:12]:
        try:
            b = http(u, raw=True, tries=2, timeout=300)
        except Exception as e:  # noqa: BLE001
            errs[u] = safe(e)[:150]
            continue
        nm = u.rsplit("/", 1)[-1].split("?")[0] or "large.csv"
        mem = [m for m in table_members(nm if "." in nm else nm + ".csv", b) if len(m[1]) > 1]
        if mem and any("사업장명" in "".join(m[1][0]) for m in mem):
            got = (u, nm, b, mem)
            break
        errs[u] = "표 아님(%d바이트): %s" % (len(b), safe(b[:120]))
    LOG["jobs"]["poi_large"].update(cands=cands[:12], errors=errs)
    if not got:
        raise RuntimeError("내려받기 주소를 찾지 못함: %s" % json.dumps(errs, ensure_ascii=False)[:500])
    u, nm, b, mem = got
    fn, rows = max(mem, key=lambda m: len(m[1]))
    head = [str(h).replace("\ufeff", "").strip() for h in rows[0]]
    xi = next((i for i, h in enumerate(head) if re.search(r"좌표정보.?x", h, re.I)), None)
    yi = next((i for i, h in enumerate(head) if re.search(r"좌표정보.?y", h, re.I)), None)
    tr = _tm5174() if xi is not None and yi is not None else None
    body = []
    for r in rows[1:]:
        r = list(r) + [""] * (len(head) - len(r))
        la = lo = ""
        if tr:
            try:
                x, y = float(str(r[xi]).replace(",", "")), float(str(r[yi]).replace(",", ""))
                lo, la = tr.transform(x, y)
                la, lo = "%.6f" % la, "%.6f" % lo
            except (ValueError, TypeError):
                pass
        body.append(r + [la, lo])
    poi_save("large", head + ["위도", "경도"], body, {"pk": "15045013", "kind": "fileData", "file": nm, "member": fn, "via": u, "bytes": len(b),
                                                     "crs": "EPSG:5174 → WGS84(pyproj, towgs84 7변수)" if tr else "좌표 변환 못함",
                                                     "page": {"_title": "행정안전부_생활_대규모점포 | 공공데이터포털"}})


LARGE_API = "https://apis.data.go.kr/1741000/large_scale_retail_stores"


def _items_of(j):
    """공공데이터포털 오픈API JSON 응답 → (항목 목록, 전체 건수)."""
    def walk(o):
        if isinstance(o, dict):
            for k in ("item", "items", "row", "rows", "data", "list"):
                v = o.get(k)
                if isinstance(v, list) and (not v or isinstance(v[0], dict)):
                    return v
            for v in o.values():
                r = walk(v)
                if r is not None:
                    return r
        return None
    def total(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if re.sub(r"[_\s]", "", k).lower() in ("totalcount", "totcnt", "listtotalcount"):
                    try:
                        return int(v)
                    except (TypeError, ValueError):
                        pass
                t = total(v)
                if t is not None:
                    return t
        return None
    return walk(j) or [], total(j)


def job_poi_large_api():
    """행정안전부 「생활_대규모점포 조회서비스」(오픈API 15154948, 자동승인): 인증키에 활용신청이 되어 있을 때만 받힌다.
    좌표(EPSG:5174)는 WGS84 위도·경도 열로 더한다."""
    errs, items, used = {}, [], None
    for op in ("/info", "/getInfo", ""):
        u = LARGE_API + op
        try:
            t = http("%s?serviceKey=%s&pageNo=1&numOfRows=100&returnType=json&type=json" % (u, urllib.parse.quote(KEY, safe="")), tries=2, timeout=90)
            j = json.loads(t)
        except Exception as e:  # noqa: BLE001
            errs[u] = safe(e)[:200]
            continue
        its, tot = _items_of(j)
        if not its:
            errs[u] = "항목 없음: " + safe(json.dumps(j, ensure_ascii=False)[:300])
            continue
        used, items = u, list(its)
        page = 1
        while tot and len(items) < tot and page < 200:
            page += 1
            j = json.loads(http("%s?serviceKey=%s&pageNo=%d&numOfRows=100&returnType=json&type=json" % (u, urllib.parse.quote(KEY, safe=""), page), tries=3, timeout=90))
            its, _t = _items_of(j)
            if not its:
                break
            items += its
            time.sleep(0.2)
        break
    LOG["jobs"]["poi_large_api"].update(errors=errs, used=used, rows=len(items))
    if not items:
        raise RuntimeError("받지 못함: %s" % json.dumps(errs, ensure_ascii=False)[:600])
    head = sorted({k for it in items for k in it})
    nk = {re.sub(r"[_\s]", "", k).lower(): k for k in head}
    xk = next((nk[k] for k in ("x", "crdinfox", "xcrd", "좌표정보x", "좌표정보xepsg5174") if k in nk), None)
    yk = next((nk[k] for k in ("y", "crdinfoy", "ycrd", "좌표정보y", "좌표정보yepsg5174") if k in nk), None)
    tr = _tm5174() if xk and yk else None
    rows = []
    for it in items:
        r = ["" if it.get(k) is None else str(it.get(k)) for k in head]
        la = lo = ""
        if tr:
            try:
                lo, la = tr.transform(float(str(it[xk]).replace(",", "")), float(str(it[yk]).replace(",", "")))
                la, lo = "%.6f" % la, "%.6f" % lo
            except (KeyError, ValueError, TypeError):
                pass
        rows.append(r + [la, lo])
    poi_save("large", head + ["위도", "경도"], rows, {"pk": "15154948", "kind": "openapi", "file": "행정안전부_생활_대규모점포 조회서비스", "via": used,
                                                      "crs": "EPSG:5174 → WGS84(pyproj, towgs84 7변수)" if tr else "좌표 변환 못함",
                                                      "page": {"_title": "행정안전부_생활_대규모점포 | 공공데이터포털"}})


def _first(*fns):
    """앞의 방법이 실패하면 다음 방법(모두 실패하면 마지막 오류)."""
    errs = []
    for f in fns:
        LOG["jobs"].setdefault(f.__name__.replace("job_", ""), {})
        try:
            return f()
        except Exception as e:  # noqa: BLE001
            errs.append("%s: %s" % (f.__name__, safe(e)[:300]))
    raise RuntimeError(" / ".join(errs))


def job_poi_api_probe():
    """오픈API 자료 화면(POI_API_PAGES='번호 …')의 요청주소를 찾아 인증키로 한 쪽만 불러 본다(활용신청 여부 확인용, 목록만)."""
    out = {}
    for pid in os.environ.get("POI_API_PAGES", "").split():
        try:
            t = http("https://www.data.go.kr/data/%s/openapi.do" % pid, tries=2, timeout=60)
        except Exception as e:  # noqa: BLE001
            out[pid] = {"page": safe(e)}
            continue
        urls = []
        for u in re.findall(r"https?://apis?\.data\.go\.kr/[A-Za-z0-9_./-]+", t):
            if u not in urls:
                urls.append(u)
        rec = {"title": portal_meta(t).get("_title"), "urls": urls[:12], "calls": {}}
        for u in urls[:6]:
            q = "%s%sserviceKey=%s&pageNo=1&numOfRows=2&type=json&returnType=json&_type=json" % (u, "&" if "?" in u else "?", urllib.parse.quote(KEY, safe=""))
            try:
                rec["calls"][u] = safe(http(q, tries=1, timeout=60)[:700])
            except Exception as e:  # noqa: BLE001
                rec["calls"][u] = "오류: " + safe(e)[:200]
        out[pid] = rec
        print("API", pid, rec["title"], json.dumps(rec["calls"], ensure_ascii=False)[:1500], flush=True)
    json.dump(out, open(OUT / "poi_api_probe.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)


def job_poi_hira():
    """건강보험심사평가원 「전국 병의원 및 약국 현황」 파일(병원정보서비스·약국정보서비스 엑셀 묶음)."""
    nm, b, meta = portal_latest("15051059", ("fileData",))
    z = zipfile.ZipFile(io.BytesIO(b)) if b[:2] == b"PK" and not nm.lower().endswith(".xlsx") else None
    names = z.namelist() if z else [nm]
    meta["members"] = [_zname(x) for x in names]
    print("HIRA", nm, meta["members"], flush=True)
    for fn in names:
        fn2 = _zname(fn)
        if not re.search(r"병원정보|약국정보", fn2):
            continue
        for mn, rows in table_members(fn2, z.read(fn) if z else b):
            if len(rows) > 1:
                poi_save("hira_pharm" if "약국" in fn2 else "hira_hosp", rows[0], rows[1:], dict(meta, member=mn))
                break


STORE_KEEP = ["상가업소번호", "상호명", "지점명", "상권업종대분류코드", "상권업종대분류명", "상권업종중분류코드", "상권업종중분류명", "상권업종소분류코드", "상권업종소분류명",
              "표준산업분류코드", "표준산업분류명", "시도코드", "시도명", "시군구코드", "시군구명", "행정동코드", "행정동명", "법정동코드", "법정동명",
              "도로명주소", "지번주소", "건물명", "층정보", "경도", "위도"]


def job_poi_stores():
    """소상공인시장진흥공단 상가(상권)정보: 시도별 CSV 묶음(zip)을 받아 필요한 열만 한 파일로(행은 모두)."""
    nm, b, meta = portal_latest("15083033", ("fileData",))
    z = zipfile.ZipFile(io.BytesIO(b))
    del b
    POI.mkdir(parents=True, exist_ok=True)
    cats, n, members = Counter(), 0, []
    with gz_wt(POI / "stores.csv.gz") as f:
        w = csv.writer(f)
        w.writerow(STORE_KEEP)
        for fn in z.namelist():
            if not fn.lower().endswith(".csv"):
                continue
            with z.open(fn) as raw:
                enc = _decode_head(raw.read(200000))
            r = csv.reader(io.TextIOWrapper(z.open(fn), encoding=enc, errors="replace", newline=""))
            h = [x.replace("﻿", "").strip() for x in next(r)]
            ix = [h.index(k) if k in h else None for k in STORE_KEEP]
            m = 0
            for row in r:
                if len(row) < len(h) - 2:
                    continue
                out = [row[i].strip() if i is not None and i < len(row) else "" for i in ix]
                w.writerow(out)
                cats[(out[4], out[6], out[8])] += 1
                n += 1
                m += 1
            members.append([_zname(fn), m, enc, [k for k in STORE_KEEP if k not in h]])
    meta.update(name="stores", rows=n, head=STORE_KEEP, members=members, fetched=datetime.now(timezone.utc).isoformat()[:19],
                cats=[[a, b2, c, v] for (a, b2, c), v in sorted(cats.items())])
    json.dump(meta, open(POI / "stores.meta.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    LOG["jobs"]["poi_stores"].update(file=nm, rows=n, members=members[:20], cats=len(cats))
    print("SAVED stores", n, nm, members, flush=True)


POI_PROBE_Q = ["도시철도 역사 정보", "철도역 위치", "한국철도공사 역 정보", "국가철도공단 역사", "철도역사 정보", "전국 버스정류장 위치정보",
               "공항 정보", "한국공항공사 공항", "여객자동차터미널", "버스터미널 정보", "고속버스 터미널", "유치원 현황", "유치원 위치",
               "전국어린이집", "어린이집 정보", "대학교 위치", "대학 주소", "전국 대학 현황", "대규모점포", "전통시장", "전국 병의원 및 약국 현황",
               "관공서", "행정기관 위치", "주민센터", "행정복지센터", "공공체육시설", "체육시설 표준데이터", "문화시설", "공연장", "은행 점포", "은행 지점",
               "우체국 위치", "경찰서 위치", "소방서 위치", "공공시설개방", "평생학습관", "보건소"]


def job_poi_pages():
    """자료 화면에서 내려받기 단추 둘레 글(파일 번호가 화면에 없는 자료의 받는 길 찾기). POI_PAGES='번호 번호 …'"""
    out = {}
    for pid in os.environ.get("POI_PAGES", "").split():
        for kind in ("fileData", "standard"):
            try:
                t = http("https://www.data.go.kr/data/%s/%s.do" % (pid, kind), tries=1, timeout=60)
            except Exception as e:  # noqa: BLE001
                out["%s/%s" % (pid, kind)] = safe(e)[:200]
                continue
            body = re.sub(r"\s+", " ", t)
            snips = [body[max(0, m.start() - 300): m.start() + 500] for m in re.finditer(r"다운로드|download|Down\(|fileDown|localdata|atchFileId|href=\"https?://[^\"]+\.(?:zip|csv|xlsx)", body, re.I)][:25]
            out["%s/%s" % (pid, kind)] = {"title": portal_meta(t).get("_title"), "uddi": sorted(set(UDDI.findall(t))), "snips": [safe(s) for s in snips],
                                          "urls": sorted(set(u for u in re.findall(r"https?://[^\s\"'<>]+", t) if re.search(r"down|file|localdata|\.zip|\.csv", u, re.I)))[:40]}
            print("PAGE", pid, kind, out["%s/%s" % (pid, kind)]["title"], len(snips), flush=True)
            # 화면 원문과 화면이 부르는 스크립트(내려받기 함수가 든 것)를 점검 산출물로(받는 길을 정확히 읽으려고)
            pg = OUT / "poi_pages"
            pg.mkdir(parents=True, exist_ok=True)
            (pg / ("%s_%s.html" % (pid, kind))).write_text(safe_all(t), encoding="utf-8")
            for s in re.findall(r'<script[^>]+src="([^"]+)"', t):
                if not re.search(r"dss|std|data|down|file|tcs", s, re.I) or re.search(r"jquery|bootstrap|swiper|chart|polyfill", s, re.I):
                    continue
                u = s if s.startswith("http") else "https://www.data.go.kr" + (s if s.startswith("/") else "/" + s)
                fn = pg / re.sub(r"[^0-9A-Za-z._-]", "_", u.split("?")[0].split("/", 3)[-1])[-120:]
                if fn.exists():
                    continue
                try:
                    fn.write_text(safe_all(http(u, tries=1, timeout=60)), encoding="utf-8")
                except Exception as e:  # noqa: BLE001
                    out.setdefault("_js_err", {})[u] = safe(e)[:120]
    # 다른 누리집 화면(POI_URLS='주소 주소 …'): 원문과 같은 누리집의 스크립트
    for u in os.environ.get("POI_URLS", "").split():
        pg = OUT / "poi_pages"
        pg.mkdir(parents=True, exist_ok=True)
        try:
            t = http(u, tries=2, timeout=60)
        except Exception as e:  # noqa: BLE001
            out[u] = safe(e)[:200]
            continue
        host = "/".join(u.split("/")[:3])
        (pg / (re.sub(r"[^0-9A-Za-z._-]", "_", u.split("//", 1)[-1])[:120] + ".html")).write_text(safe_all(t), encoding="utf-8")
        out[u] = {"len": len(t), "links": sorted(set(re.findall(r"(?:href|src|action)=[\"']([^\"']+)", t)))[:200]}
        for s in re.findall(r'<script[^>]+src="([^"]+)"', t):
            if re.search(r"jquery|bootstrap|swiper|chart|polyfill", s, re.I):
                continue
            v = s if s.startswith("http") else host + (s if s.startswith("/") else "/" + s)
            fn = pg / ("x_" + re.sub(r"[^0-9A-Za-z._-]", "_", v.split("?")[0].split("//", 1)[-1])[-110:])
            if fn.exists() or not v.startswith(host):
                continue
            try:
                fn.write_text(safe_all(http(v, tries=1, timeout=60)), encoding="utf-8")
            except Exception as e:  # noqa: BLE001
                out.setdefault("_js_err", {})[v] = safe(e)[:120]
        print("URL", u, len(t), flush=True)
    json.dump(out, open(OUT / "poi_pages.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)


def safe_all(s):
    """긴 글 전체에서 인증키를 지운다(safe 는 400자로 자름)."""
    s = str(s)
    for k in (KEY, urllib.parse.quote(KEY, safe="") if KEY else None, KOSIS):
        if k:
            s = s.replace(k, "KEY")
    return s


def job_poi_probe():
    """후보 찾기: 공공데이터포털 검색 결과, 자료 화면의 파일 번호·설명 표, 표준데이터 오픈API 이용 가능 여부(목록만, 화면에는 쓰지 않음)."""
    t0 = time.time()
    out = {"search": {}, "pages": {}, "std_api": {}}
    ids = ["15013205", "15067528", "15021148", "15083033", "15051059", "15013109", "15012890", "15012896", "15052837", "15017323", "15063424"]
    for q in POI_PROBE_Q:
        if time.time() - t0 > 900:
            break
        try:
            t = http("https://www.data.go.kr/tcs/dss/selectDataSetList.do?keyword=%s&operator=AND&perPage=20" % urllib.parse.quote(q), tries=2, timeout=45)
            hits = []
            for m in re.finditer(r'href="/data/(\d+)/(fileData|standard|openapi|linkedData)\.do[^"]*"[^>]*>(.*?)</a>', t, re.S):
                nm = re.sub(r"<[^>]+>|\s+", " ", m.group(3)).strip()
                if nm and [m.group(1), m.group(2)] not in [h[:2] for h in hits]:
                    hits.append([m.group(1), m.group(2), nm[:120]])
            out["search"][q] = hits[:20]
            ids += [h[0] for h in hits[:5] if h[1] in ("fileData", "standard")]
            print("SEARCH", q, "|", " ; ".join("%s %s %s" % tuple(h) for h in hits[:8]), flush=True)
        except Exception as e:  # noqa: BLE001
            out["search"][q] = {"error": safe(e)}
        time.sleep(0.4)
    seen = []
    for pid in ids:
        if pid in seen or len(seen) >= 110 or time.time() - t0 > 2400:
            continue
        seen.append(pid)
        rec = {}
        for kind in ("fileData", "standard"):
            try:
                t = http("https://www.data.go.kr/data/%s/%s.do" % (pid, kind), tries=1, timeout=45)
            except Exception as e:  # noqa: BLE001
                rec[kind] = {"error": safe(e)[:120]}
                continue
            pm = portal_meta(t)
            rec[kind] = {"title": pm.pop("_title", ""), "meta": {k: v for k, v in pm.items() if re.search(r"명|기관|수정|등록|주기|행|확장자|제공형태|이용허락|키워드|설명", k)},
                         "uddi": sorted(set(UDDI.findall(t)))[:8], "std_api": sorted(set(re.findall(r"tn_pubr_[a-z0-9_]+", t)))[:6]}
            if rec[kind]["uddi"]:
                break
        out["pages"][pid] = rec
        time.sleep(0.3)
    apis = sorted({a for r in out["pages"].values() for k in ("fileData", "standard") for a in ((r.get(k) or {}).get("std_api") or []) if a.endswith("_api")})
    for a in apis[:40]:
        u = "https://api.data.go.kr/openapi/%s?serviceKey=%s&pageNo=1&numOfRows=1&type=json" % (a, urllib.parse.quote(KEY, safe=""))
        try:
            out["std_api"][a] = safe(http(u, tries=1, timeout=45)[:600])
        except Exception as e:  # noqa: BLE001
            out["std_api"][a] = {"error": safe(e)[:200]}
    POI.mkdir(parents=True, exist_ok=True)
    json.dump(out, open(OUT / "poi_probe.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    LOG["jobs"]["poi_probe"].update(pages=len(out["pages"]), apis=len(out["std_api"]), sec=round(time.time() - t0))
    # 작업 기록에서 바로 읽을 수 있게 짧은 요약을 찍는다
    for pid, r in out["pages"].items():
        k = "fileData" if (r.get("fileData") or {}).get("uddi") else "standard"
        x = r.get(k) or {}
        print("PROBE", pid, k, (x.get("title") or "")[:70], "|", (x.get("meta") or {}).get("수정일", ""), "|", (x.get("meta") or {}).get("제공기관", ""),
              "| uddi", len(x.get("uddi") or []), "|", " ".join(x.get("std_api") or []), flush=True)
    for a, v in out["std_api"].items():
        print("STDAPI", a, str(v)[:160].replace("\n", " "), flush=True)


RUN = {
    "hpi": job_hpi,
    "rtms_codes": job_rtms_codes,
    "onbid_probe": lambda: job_onbid("probe"),
    "onbid_files": lambda: job_onbid("files"),
    "onbid": lambda: job_onbid("run"),
    "onbid_probe2": lambda: job_onbid("probe2"),
    "onbid_new": lambda: (os.environ.__setitem__("ONBID_PARTS", "rank pbanc gov"), job_onbid("run")),  # 순위·공고·정부재산만
    "onbid_probe3": lambda: job_onbid("probe3"),
    "onbid_items": lambda: (os.environ.__setitem__("ONBID_PARTS", "items"), job_onbid("run")),  # 진행 중 물건 목록만(물건목록 서비스 60번 안팎)
    "hpi_probe": job_hpi_probe,
    "bunyang_probe": lambda: job_bunyang("probe"),
    "bunyang_probe2": lambda: job_bunyang("probe2"),
    "bunyang": lambda: job_bunyang("run"),
    "poi_probe": job_poi_probe,
    "poi_pages": job_poi_pages,
    "poi_lawd": lambda: _poi_one("lawd", "15063424"),
    "poi_std": job_poi_std,
    "poi_busstop": lambda: _poi_one("busstop", "15067528"),
    "poi_hira": job_poi_hira,
    "poi_stores": job_poi_stores,
    "poi_subway": job_poi_subway,
    "poi_large": lambda: _first(job_poi_large_api, job_poi_large),
    "poi_api_probe": job_poi_api_probe,
    "kosis_cpi_probe": job_kosis_cpi_probe,
    "gb_table_price_hist": job_gb_table_price_hist,
    "kosis_cpi": job_kosis_cpi,
    "kosis_cpi_items": job_kosis_cpi_items,
    "gb_table_price": job_gb_table_price,
    "uni": job_uni,
    "uni_probe": job_uni_probe,
    "uni_check": job_uni_check,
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
