"""공매(한국자산관리공사 온비드) 화면 자료: data/raw/place 의 원자료 → data/rtms/auction*.json

입력(scripts/fetch_onbid.py 가 받음)
  kamco_region_m.csv.gz   공공데이터포털 15140290 「한국자산관리공사_온비드 지역별 압류재산 통계」(월, 2024년 1월~)
  kamco_region_y.csv.gz   15054749 「온비드 지역별 통계분석」(연, 2013년~)
  kamco_usage_y.csv.gz    15054750 「온비드 용도별 통계분석」(연, 2013년~)
  kamco_bidder_m.csv.gz   15120358 「온비드 월별 입찰참가자 현황」(월, 2013년 1월~)
  onbid/stats_st_rg.csv.gz, onbid/stats_st_us.csv.gz   오픈API 15157756·15157757 지역별·용도별 입찰 통계(연·월)
  onbid/items.csv.gz, onbid/dtl.csv.gz                 오픈API 15157207 부동산 물건목록, 15157247 물건상세(주소만)
  onbid/rslt_agg.csv.gz, onbid/win_<연도>.csv.gz       오픈API 15157252 물건 입찰결과목록(달마다 집계, 낙찰 줄)
출력
  data/rtms/auction.json        파일데이터 통계(시도·월, 지역·연, 용도·연, 입찰참가자·월) + 진행 중 물건 요약 + 입찰 결과 시도·시군구 월별 집계
  data/rtms/auction_api.json    오픈API 지역별·용도별 입찰 통계(캠코 물건 재산유형별·이용기관 물건, 연·월)
  data/rtms/auction_items.json  진행 중인 부동산 공매 물건(물건 하나가 한 줄) — 지도 화면(land/)과 공매 화면이 읽음
  data/rtms/auction_wins.json   최근 12개월 낙찰 물건(물건 하나의 낙찰 회차가 한 줄)
개인 정보: 공고기관·의뢰기관 이름은 기관으로 보이는 것만 남기고, 상세의 임대차·권리·점유 내역은 받지도 쓰지도 않는다.
표준 라이브러리만 쓴다. 같은 입력이면 같은 출력(정렬, 'built' 만 다름).
"""
import csv
import gzip
import json
import os
import re
import statistics
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = Path(os.environ.get("AUCTION_RAW") or ROOT / "data" / "raw" / "place")  # 시험할 때만 바꿈
OB = RAW / "onbid"
OUT = Path(os.environ.get("AUCTION_OUT") or ROOT / "data" / "rtms")
KST = timezone(timedelta(hours=9))
CODES = ROOT / "data" / "rtms" / "sgg_codes.json"  # 시군구 코드표(scripts/rtms_codes.py)

# 시도 짧은 이름(통계 파일에 쓰인 이름) ← 주소의 시도 이름
SIDO_SHORT = {"서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천", "광주광역시": "광주", "대전광역시": "대전", "울산광역시": "울산",
              "세종특별자치시": "세종", "경기도": "경기", "강원도": "강원", "강원특별자치도": "강원", "충청북도": "충북", "충청남도": "충남", "전라북도": "전북",
              "전북특별자치도": "전북", "전라남도": "전남", "경상북도": "경북", "경상남도": "경남", "제주특별자치도": "제주", "제주도": "제주",
              "전남광주통합특별시": "전남광주", "세종특별자치시 ": "세종"}
SIDO_ORDER = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "전남광주", "경북", "경남", "제주"]
SIDO_CODE = {"서울": "11", "부산": "26", "대구": "27", "인천": "28", "광주": "29", "대전": "30", "울산": "31", "세종": "36", "경기": "41", "강원": "51", "충북": "43",
             "충남": "44", "전북": "52", "전남": "46", "전남광주": "12", "경북": "47", "경남": "48", "제주": "50"}
PRPT = {"0002": "공유재산", "0003": "금융권담보재산", "0004": "불용품", "0005": "기타일반재산", "0006": "유입재산", "0007": "압류재산", "0008": "수탁재산",
        "0010": "국유재산", "0011": "공공개발재산", "0013": "파산자산"}
STAT = {"0001": "입찰준비중", "0002": "입찰진행중", "0003": "입찰마감", "0004": "개찰중", "0006": "개찰중", "0009": "수의계약가능", "0010": "낙찰", "0011": "유찰", "0012": "취소"}
ORG_OK = re.compile(r"(공사|공단|공기업|청|처|부|원|시|군|구|도|국|소|서|회|은행|금고|신탁|주식회사|\(주\)|㈜|조합|재단|법인|대학교|학교|센터|사무소|본부|지사|공제|보험|캐피탈|저축|증권|자산|개발|산업|기업|그룹|코리아|한국|국가|정부|지방|특별|광역|교육|법원|세무|경찰|군청|시청|구청|도청)")
PERSON_HINT = re.compile(r"(파산관재인|관재인|소유자|채무자|명의|대표자|변호사)")


def rd(p):
    if not p.exists():
        return []
    with gzip.open(p, "rt", encoding="utf-8-sig", newline="") as f:
        return list(csv.reader(f))


def rdict(p):
    if not p.exists():
        return []
    with gzip.open(p, "rt", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def pos(v):
    """0보다 큰 수만(면적·금액·비율이 0이거나 음수면 원자료 입력 누락·오류라 비움 → 화면에 '-')."""
    v = num(v)
    return v if v is not None and v > 0 else None

def num(v):
    s = str(v if v is not None else "").replace(",", "").strip()
    if s in ("", "-", "null", "None"):
        return None
    try:
        x = float(s)
    except ValueError:
        m = re.match(r"^([\d.]+)\s*:\s*1$", s)  # 경쟁률 '1.75:1'
        return float(m.group(1)) if m else None
    return int(x) if x == int(x) and abs(x) < 1e15 else x


def short(sd):
    sd = (sd or "").strip()
    return SIDO_SHORT.get(sd, sd)


def sgg_disp(nm):
    """'포항시북구' → '포항시 북구'(구가 있는 시)."""
    nm = (nm or "").strip()
    m = re.match(r"^(.+?시)(.+구)$", nm)
    return m.group(1) + " " + m.group(2) if m and " " not in nm else nm


def org_ok(s):
    """기관으로 보이는 이름만(scripts/fetch_onbid.py 와 같은 규칙)."""
    import sys
    sp = str(Path(__file__).resolve().parent)
    if sp not in sys.path:
        sys.path.insert(0, sp)
    from fetch_onbid import org_ok as f  # noqa: E402
    return f(s)


# ───────── 파일데이터 ─────────
def file_region_m(meta):
    rows = rd(RAW / "kamco_region_m.csv.gz")
    if len(rows) < 2:
        return None
    h = [x.strip() for x in rows[0]]
    cols = ["bid", "win", "wr", "apsl", "lowst", "scfb", "ra", "rl", "bidders", "comp"]
    months, v = set(), {}
    for r in rows[1:]:
        if len(r) < 12:
            continue
        reg = short(r[0].strip().replace("세종특별자치시", "세종"))
        m = re.match(r"(\d{4})-(\d{2})", r[1].strip())
        if not m:
            continue
        ym = m.group(1) + m.group(2)
        months.add(ym)
        v.setdefault(reg, {})[ym] = [num(x) for x in r[2:12]]
    months = sorted(months)
    regs = [s for s in SIDO_ORDER if s in v] + sorted(s for s in v if s not in SIDO_ORDER)
    out = {"pk": "15140290", "name": "한국자산관리공사_온비드 지역별 압류재산 통계", "file": meta.get("kamco_region_m", ""), "head": h, "cols": cols,
           "units": {"apsl": "백만 원", "lowst": "백만 원", "scfb": "백만 원", "wr": "%", "ra": "%", "rl": "%", "bidders": "명", "comp": "배"},
           "months": months, "regions": regs, "v": {g: [v[g].get(ym) for ym in months] for g in regs}}
    # 전국: 건수·금액·참가자 수는 더하고, 비율은 공표값이 없어 건수·금액으로 다시 내지 않는다(낙찰가율은 낙찰 물건 기준이라 합계로 낼 수 없음)
    tot = []
    for i, ym in enumerate(months):
        rs = [out["v"][g][i] for g in regs if out["v"][g][i]]
        tot.append([sum(x[0] or 0 for x in rs), sum(x[1] or 0 for x in rs), None, sum(x[3] or 0 for x in rs), sum(x[4] or 0 for x in rs), sum(x[5] or 0 for x in rs), None, None,
                    sum(x[8] or 0 for x in rs), None] if rs else None)
    out["total"] = tot
    return out


def file_year(name, pk, title, key_col):
    rows = rd(RAW / (name + ".csv.gz"))
    if len(rows) < 2:
        return None
    h = [x.strip() for x in rows[0]]
    v, years, keys = {}, set(), []
    for r in rows[1:]:
        if len(r) < len(h):
            continue
        y = re.sub(r"\D", "", r[0])[:4]
        k = r[key_col].strip()
        if not y:
            continue
        years.add(y)
        if k not in keys:
            keys.append(k)
        v.setdefault(k, {})[y] = [num(x) for x in r[key_col + 1:]]
    years = sorted(years)
    return {"pk": pk, "name": title, "head": h, "years": years, "keys": keys, "v": {k: [v[k].get(y) for y in years] for k in keys}}


def file_bidder():
    rows = rd(RAW / "kamco_bidder_m.csv.gz")
    if len(rows) < 2:
        return None
    h = [x.strip() for x in rows[0]]
    out = {"pk": "15120358", "name": "한국자산관리공사_온비드 월별 입찰참가자 현황", "head": h, "months": [], "v": []}
    for r in rows[1:]:
        d = re.sub(r"\D", "", r[0])
        if len(d) < 6:
            continue
        out["months"].append(d[:6])
        out["v"].append([num(x) for x in r[1:]])
    z = sorted(zip(out["months"], out["v"]))
    out["months"], out["v"] = [a for a, _ in z], [b for _, b in z]
    return out


# ───────── 오픈API 통계 ─────────
ST_COLS = ["pbctCltrCnt", "mtSumCnt", "scbrt", "bidQnty", "compRate", "apslEvlAmt", "minBidPrc", "scfbAmt", "scfbAmtRto1", "scfbAmtRto2"]
ST_TYPES = {"st_rg": {"0021": "압류재산", "0024": "국유재산", "0025": "수탁/유입자산", "0026": "공유재산", "": "이용기관 물건"},
            "st_us": {"0041": "압류재산", "0044": "국유재산", "0045": "수탁/유입자산", "0046": "공유재산", "": "이용기관 물건"}}


def api_stats():
    out = {"cols": ST_COLS, "names": ["입찰건수", "낙찰건수", "낙찰률(%)", "입찰참가자수(명)", "경쟁률(배)", "감정가(원)", "최저입찰가(원)", "낙찰가(원)",
                                       "감정가 대비 낙찰가율(%)", "최저입찰가 대비 낙찰가율(%)"]}
    for svc in ("st_rg", "st_us"):
        rows = rdict(OB / ("stats_%s.csv.gz" % svc))
        if not rows:
            continue
        d = {}
        for r in rows:
            t = r.get("statsTypeCd_q", "")
            per = (r.get("inqPerd_q") or "").strip()
            kind = "y" if len(per) == 4 else "m" if len(per) == 6 else "q"
            if kind == "q":
                continue
            g = d.setdefault(t or "org", {"name": ST_TYPES[svc].get(t, t), "y": {}, "m": {}, "keys": []})
            k = (r.get("clsCdNm") or "").strip()
            if k not in g["keys"]:
                g["keys"].append(k)
            g[kind].setdefault(per, {})[k] = [num(r.get(c)) for c in ST_COLS]
        for g in d.values():
            for kind in ("y", "m"):
                pers = sorted(p for p, x in g[kind].items() if any((v[0] or 0) > 0 for v in x.values()))
                g[kind] = {"p": pers, "v": {k: [g[kind][p].get(k) for p in pers] for k in g["keys"]}}
        out[svc] = d
    return out


# ───────── 진행 중 물건 ─────────
def pnu_parts(pnu):
    p = re.sub(r"\D", "", pnu or "")
    if len(p) != 19:
        return "", "", ""
    bon, bu = int(p[11:15]), int(p[15:19])
    jb = ("산 " if p[10] == "2" else "") + (str(bon) + ("-" + str(bu) if bu else "") if bon else "")
    return p[:5], p[:10], jb


def dt(s):
    s = re.sub(r"\D", "", s or "")
    if len(s) < 8 or s[:4] >= "2900":
        return ""
    return s[:12]


def dt_txt(s):
    """yyyymmddhhmm → '2026-12-01 10:00'(시각이 없으면 날짜만). 화면·지도에 그대로 보이는 꼴."""
    s = dt(s)
    if not s:
        return ""
    d = "%s-%s-%s" % (s[:4], s[4:6], s[6:8])
    return d + (" %s:%s" % (s[8:10], s[10:12]) if len(s) >= 12 else "")


def yes(v):
    return (v or "").strip().upper() == "Y"


def code_map():
    """지번 고유번호(PNU)의 시군구 코드 → 지금 실거래가·지도 시군구 코드(data/rtms/sgg_codes.json). 바뀌기 전 코드(군위·전남광주·인천 등)는
    지금 코드로 옮기고(여럿으로 나뉜 곳은 읍면동 이름으로), 시도·시군구 이름도 지금 이름으로 맞춘다. 돌려주는 것: f(sgg5, 읍면동) → (코드, 시도 짧은 이름, 시군구 이름)."""
    try:
        c = json.loads(CODES.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return lambda s, d: (s, "", "")
    sg, old, sido = c.get("sgg") or {}, c.get("old") or {}, c.get("sido") or {}

    def name(k):
        x = sg.get(k) or {}
        if not x.get("leaf"):
            return "", ""
        return short(sido.get(x.get("sido"), "")), ("세종특별자치시" if k == "36110" else sgg_disp(x.get("name")))

    def f(s, dong):
        seen = 0
        while s and s in old and not (sg.get(s) or {}).get("leaf") and seen < 4:
            to = old[s].get("to") or []
            d0 = (dong or "").split(" ")[0]
            hit = [t for t in to if d0 and d0 in ((sg.get(t) or {}).get("dongs") or [])]
            s = (hit or to or [s])[0]
            seen += 1
        a, b = name(s)
        return s, a, b

    # 이름 → 코드(지번 고유번호가 없는 물건): '시도 전체 이름 + 시군구 이름'(띄어쓰기 없이), 예전 이름(광주광역시 북구 등)도
    full = {}
    for k, x in sg.items():
        if x.get("leaf"):
            sd = sido.get(x.get("sido"), "")
            full[(sd + ("세종특별자치시" if k == "36110" else x.get("name", ""))).replace(" ", "")] = k
            full.setdefault((sd + x.get("name", "")).replace(" ", ""), k)
    for k, o in old.items():
        nm = re.sub(r"\(.*?\)", "", o.get("name") or "").replace(" ", "")
        full.setdefault(nm, k)
    alias = {"강원도": "강원특별자치도", "전라북도": "전북특별자치도", "제주도": "제주특별자치도"}

    def by_name(sd_full, sgg_name, dong):
        sd_full = (sd_full or "").strip()
        k = full.get((sd_full + (sgg_name or "")).replace(" ", "")) or full.get((alias.get(sd_full, sd_full) + (sgg_name or "")).replace(" ", ""))
        if not k and sd_full == "세종특별자치시":
            k = "36110"
        return f(k, dong) if k else ("", "", "")

    def bjd_of(code, dong):
        b = ((sg.get(code) or {}).get("bjd") or {})
        x = b.get(dong) or b.get((dong or "").split(" ")[0]) if dong else None
        return code + x if x else ""
    f.by_name, f.bjd = by_name, bjd_of
    return f


JB = re.compile(r"^(\d+)(?:-(\d+))?(?:번지)?(?:외.*)?$")


def parse_name(name, emd):
    """물건명(공고 그대로) '경상북도 경주시 감포읍 감포리 86외 1필지 …' → (리 이름, 지번). 읍면동 바로 뒤(리가 있으면 그 뒤) 낱말이
    지번 꼴(산 1-2, 787-7번지, 86외)일 때만 읽는다(층·호 같은 다른 숫자는 읽지 않음)."""
    toks = (name or "").replace(",", " ").split()
    if not emd or emd not in toks:
        return "", ""
    j = toks.index(emd) + 1
    ri = ""
    if j < len(toks) and re.match(r"^[가-힣0-9]+리$", toks[j]):
        ri, j = toks[j], j + 1
    if j >= len(toks):
        return ri, ""
    t, san = toks[j], ""
    if t == "산" and j + 1 < len(toks):
        san, t = "산 ", toks[j + 1]
    elif re.match(r"^산\d", t):
        san, t = "산 ", t[1:]
    m = JB.match(t)
    if not m:
        return ri, ""
    return ri, san + str(int(m.group(1))) + ("-" + str(int(m.group(2))) if m.group(2) and int(m.group(2)) else "")


ROUNDS = {}
LEAN = ["id", "kind", "prpt", "dsps", "use", "name", "sido", "sgg", "sgg5", "dong", "jibun", "road", "area", "appr", "minbid", "start", "end", "rnd", "fails", "status", "org", "url"]  # 지도 파일(18MB 안)


ONBID_DTL = "https://www.onbid.co.kr/op/cltrpbancinf/cltrdtl/CltrDtlController/mvmnCltrDtl.do"


def onbid_url(r):
    """온비드 물건 상세 화면 주소(온비드 화면이 물건을 열 때 쓰는 값 그대로: 부동산 화면 묶음 0001, 재산 구분, 물건·공고·공매·공매조건 번호).
    번호가 하나라도 없으면 빈 값(화면은 온비드 첫 화면으로 보냄)."""
    q = [("cltrScrnGrpCd", "0001"), ("cltrPrptDivCd", (r.get("prptDivCd") or "").strip()), ("onbidCltrno", (r.get("onbidCltrno") or "").strip()),
         ("onbidPbancNo", (r.get("onbidPbancNo") or "").strip()), ("pbctNo", (r.get("pbctNo") or "").strip()), ("pbctCdtnNo", (r.get("pbctCdtnNo") or "").strip())]
    if not all(v and re.fullmatch(r"\d+", v) for _, v in q):
        return ""
    return ONBID_DTL + "?" + "&".join("%s=%s" % kv for kv in q)


def items_build(asof):
    rows = rdict(OB / "items.csv.gz")
    if not rows:
        return None, None
    dtl = {r["cltrMngNo"]: r for r in rdict(OB / "dtl.csv.gz")}
    wins = {}
    for p in sorted(OB.glob("win_*.csv.gz")):
        for r in rdict(p):
            k = r.get("cltrMngNo")
            if k and (k not in wins or r.get("cltrOpbdDt", "") > wins[k].get("cltrOpbdDt", "")):
                wins[k] = r
    now = asof.replace("-", "") + "0000"
    cmap = code_map()
    by = {}
    for r in rows:
        by.setdefault(r.get("cltrMngNo", ""), []).append(r)
    # 항목 이름은 지도 화면(land/land.js)이 읽는 이름에 맞춤: id 물건관리번호, appr 감정가, minbid 최저입찰가, start·end 입찰 기간, status 진행 상태,
    # fails 유찰 횟수, use 용도, area 면적. 지도는 fields 의 설명을 이름표로 그대로 보여 주므로 설명은 읽는 말로, 값도 읽을 수 있는 꼴로 둔다.
    cols = ["id", "cltr", "pbanc", "prpt", "dsps", "usgM", "use", "name", "sido", "sgg", "sgg5", "dong", "bjd", "jibun", "addr", "road",
            "landA", "bldA", "area", "appr", "minbid", "lrate", "start", "end", "rnd", "fails", "status", "bidm", "evc", "flags", "org", "rqst",
            "win", "wrate", "wdt", "wbid", "url"]
    out = []
    for no, rs in by.items():
        if not no:
            continue

        def score(r):
            s, b = r.get("pbctStatCd", ""), dt(r.get("cltrBidBgngDt"))
            e = dt(r.get("cltrBidEndDt"))
            if s == "0002":
                return (0, b)
            if s in ("0001",) and b and b >= now[:12]:
                return (1, b)
            if s == "0009":
                return (2, "")
            return (3, "" if not e else str(10 ** 12 - int(e)))
        rs.sort(key=score)
        r = rs[0]
        rnds = {}
        for q in rs:  # 회차별 일정(목록의 공매 조건 줄마다): [회차, 입찰 시작, 입찰 마감, 최저입찰가, 상태]
            n_ = (q.get("pbctNsq") or "").strip()
            mb = num(q.get("lowstBidPrcIndctCont"))
            rnds[(int(n_) if n_.isdigit() else 0, dt(q.get("cltrBidBgngDt")))] = [int(n_) if n_.isdigit() else None, dt_txt(q.get("cltrBidBgngDt")), dt_txt(q.get("cltrBidEndDt")),
                                                                                    mb if isinstance(mb, (int, float)) and mb > 0 else None, STAT.get(q.get("pbctStatCd", ""), q.get("pbctStatNm", ""))]
        ROUNDS[no] = [rnds[k] for k in sorted(rnds)]
        sgg5, bjd, jb = pnu_parts(r.get("ltnoPnu"))
        sdn, sgn, emd = short(r.get("lctnSdnm")), sgg_disp(r.get("lctnSggnm")), (r.get("lctnEmdNm") or "").strip()
        ri, jb2 = parse_name(r.get("onbidCltrNm"), emd)
        dong = (emd + " " + ri) if ri else emd
        if sgg5:
            s2, a2, b2 = cmap(sgg5, emd)
            if a2 and b2:
                bjd = s2 + bjd[5:] if bjd else bjd
                sgg5, sdn, sgn = s2, a2, b2
        else:  # 지번 고유번호가 없는 물건(신탁 등): 소재지 이름으로 코드, 물건명에서 지번(지번 꼴일 때만)
            sdf, sgf = (r.get("lctnSdnm") or "").strip(), (r.get("lctnSggnm") or "").strip()
            if not sdf:
                sdf, sgf = addr_full(r.get("onbidCltrNm"))
            s2, a2, b2 = cmap.by_name(sdf, sgf, emd)
            if a2 and b2:
                sgg5, sdn, sgn = s2, a2, b2
                bjd = cmap.bjd(s2, dong) if emd else ""
                jb = jb2
        d = dtl.get(no, {})
        w = wins.get(no)
        lowst = num(r.get("lowstBidPrcIndctCont"))
        apsl = pos(r.get("apslEvlAmt"))
        name = r.get("onbidCltrNm", "").strip()
        if PERSON_HINT.search(name):
            name = ""
        la, ba = num(r.get("landSqms")), num(r.get("bldSqms"))
        la, ba = (la if la and la > 0 else None), (ba if ba and ba > 0 else None)  # 0·음수 면적은 원자료 입력 오류라 '-'로
        bidm = " · ".join(x for x in (r.get("bidDivNm", "").strip(), r.get("cptnMthodNm", "").strip(), r.get("bidMthodNm", "").strip()) if x and x not in ("-", "None"))
        evc = r.get("evcRsbyTrgtCont", "").strip()
        flags = " · ".join(x for x, on in (("지분 물건", yes(r.get("alcYn"))), ("일괄 입찰", yes(r.get("batcBidYn"))), ("수의계약 가능", yes(r.get("pvctTrgtYn")))) if on)
        nsq = (r.get("pbctNsq") or "").strip()
        out.append([no, num(r.get("onbidCltrno")), num(r.get("onbidPbancNo")), PRPT.get(r.get("prptDivCd", ""), r.get("prptDivNm", "")), r.get("dspsMthodNm", ""),
                    r.get("cltrUsgMclsCtgrNm", ""), r.get("cltrUsgSclsCtgrNm") or r.get("cltrUsgMclsCtgrNm", ""), name,
                    sdn, sgn, sgg5, dong, bjd, jb, d.get("zadrNm", ""), d.get("cltrRadr", ""),
                    la, ba, ba or la, apsl, lowst if isinstance(lowst, (int, float)) and lowst > 0 else None,
                    round(lowst / apsl * 100, 2) if isinstance(lowst, (int, float)) and lowst > 0 and apsl else None,
                    dt_txt(r.get("cltrBidBgngDt")), dt_txt(r.get("cltrBidEndDt")), ("%d회차" % int(nsq)) if nsq.isdigit() else nsq, num(r.get("usbdNft")),
                    STAT.get(r.get("pbctStatCd", ""), r.get("pbctStatNm", "")), bidm, "" if evc in ("-", "None") else evc, flags,
                    org_ok(r.get("orgNm")), org_ok(r.get("rqstOrgNm")),
                    num(w.get("scfbAmt")) if w else None, num(w.get("apslPrcCtrsScfbPrcRto")) if w else None, dt_txt(w.get("cltrOpbdDt"))[:10] if w else "",
                    num(w.get("vldBddrNope")) if w else None, onbid_url(r)])
    ci = {k: i for i, k in enumerate(cols)}
    out.sort(key=lambda x: (SIDO_ORDER.index(x[ci["sido"]]) if x[ci["sido"]] in SIDO_ORDER else 99, x[ci["sgg5"]] or "", x[0]))
    fields = {"id": "물건관리번호", "cltr": "온비드 물건번호", "pbanc": "온비드 공고번호", "prpt": "재산 유형", "dsps": "처분 방식",
              "usgM": "용도 분류", "use": "세부 용도", "name": "물건명", "sido": "시도", "sgg": "시군구",
              "sgg5": "시군구 코드", "dong": "읍면동", "bjd": "법정동 코드", "jibun": "지번",
              "addr": "지번 주소", "road": "도로명 주소", "landA": "토지 면적(㎡)", "bldA": "건물 면적(㎡)",
              "area": "면적(㎡)", "appr": "감정가(원)", "minbid": "최저입찰가(원)", "lrate": "감정가 대비 최저입찰가(%)",
              "start": "입찰 시작", "end": "입찰 마감", "rnd": "공매 회차", "fails": "유찰 횟수", "status": "진행 상태", "bidm": "입찰 방식", "evc": "명도 책임",
              "flags": "특이 사항", "org": "공고 기관", "rqst": "의뢰 기관",
              "win": "낙찰가(원)", "wrate": "감정가 대비 낙찰가율(%)", "wdt": "개찰일", "wbid": "유효 입찰자 수(명)", "url": "온비드 물건 상세 주소"}
    notes = {"name": "공고 그대로(소유자 등 개인을 가리키는 말이 있으면 비움)", "sido": "짧은 이름(경북 등)", "sgg5": "지번 고유번호(PNU) 앞 5자리(없으면 소재지 이름으로 찾음), 지금 시군구 코드로 맞춤",
             "bjd": "지번 고유번호(PNU) 앞 10자리(없으면 읍면동 이름으로 찾음)", "jibun": "지번 고유번호(PNU)에서 읽음(없으면 물건명에서 지번 꼴일 때만), 산은 '산 '", "dong": "읍면동(리가 있으면 '읍면 리')",
             "bjd_src": "", "addr": "물건상세 조회서비스, 받은 물건만",
             "road": "물건상세 조회서비스, 받은 물건만", "area": "건물 면적, 없으면 토지 면적", "minbid": "비공개면 없음", "start": "yyyy-mm-dd hh:mm",
             "end": "yyyy-mm-dd hh:mm", "flags": "지분 물건·일괄 입찰·수의계약 가능 가운데 해당하는 것", "org": "기관으로 보이는 이름만",
             "rqst": "압류재산의 의뢰 기관, 기관으로 보이는 이름만", "win": "받은 입찰 결과에 이 물건의 낙찰이 있을 때(가장 최근 회차)", "wdt": "yyyy-mm-dd"}
    # 요약: 시도 × 용도 중분류
    summ = {"asof": asof, "n": len(out), "by": {}, "usg": {}, "prpt": {}, "stat": {}}
    for x in out:
        sdn, dsp, um = x[ci["sido"]] or "미상", x[ci["dsps"]], x[ci["usgM"]] or "미상"
        if dsp and dsp != "매각":
            summ["by"].setdefault(sdn, {}).setdefault("_rent", 0)
            summ["by"][sdn]["_rent"] += 1
            continue
        b = summ["by"].setdefault(sdn, {})
        b[um] = b.get(um, 0) + 1
        summ["usg"][um] = summ["usg"].get(um, 0) + 1
        summ["prpt"][x[ci["prpt"]] or "미상"] = summ["prpt"].get(x[ci["prpt"]] or "미상", 0) + 1
        summ["stat"][x[ci["status"]] or "미상"] = summ["stat"].get(x[ci["status"]] or "미상", 0) + 1
    # 시도별 감정가 대비 최저입찰가 중위값(매각, 값이 있는 것)
    med = {}
    for x in out:
        if x[ci["dsps"]] == "매각" and x[ci["lrate"]] is not None:
            med.setdefault(x[ci["sido"]], []).append(x[ci["lrate"]])
    summ["lrate_med"] = {k: round(statistics.median(v), 2) for k, v in med.items() if len(v) >= 1}
    summ["lrate_n"] = {k: len(v) for k, v in med.items()}
    # 지도 화면(land/)과 맞춘 꼴: {items: [물건마다 {항목: 값}], fields: {항목: 설명}, src} — 빈 값은 싣지 않는다
    items = [{k: v for k, v in zip(cols, x) if v is not None and v != ""} for x in out]
    return {"built": "", "asof": asof, "fields": {k: fields[k] for k in cols}, "notes": notes, "items": items,
            "src": "한국자산관리공사 「차세대 온비드 부동산 물건목록 조회서비스」(공공데이터포털 15157207)·「부동산 물건상세 조회서비스」(15157247, 주소만)·「물건 입찰결과목록 조회서비스」(15157252)"}, summ


# ───────── 입찰 결과 집계 ─────────
def results_build():
    rows = rdict(OB / "rslt_agg.csv.gz")
    if not rows:
        return None, None
    idx = {}
    p = OB / "rslt_index.csv"
    if p.exists():
        with open(p, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                idx[r["ym"]] = r
    months = sorted(idx) if idx else sorted({r["ym"] for r in rows})
    # 시도·시군구 × 달: [개찰 회차(낙찰+유찰), 낙찰, 낙찰 감정가 합, 낙찰가 합, 낙찰 최저입찰가 합, 낙찰 유효입찰자 합, 취소] — 매각만
    sd, sg = {}, {}
    mi = {m: i for i, m in enumerate(months)}
    for r in rows:
        if r.get("dsps") not in ("0001", ""):
            continue
        i = mi.get(r["ym"])
        if i is None:
            continue
        st, n = r["stat"], int(r["n"] or 0)
        k1 = short(r["sido"]) or "미상"
        k2 = k1 + "|" + sgg_disp(r["sgg"]) if r["sgg"] else None
        for d, k in ((sd, k1), (sg, k2)):
            if not k:
                continue
            a = d.setdefault(k, [[0, 0, 0, 0, 0, 0, 0, 0.0, 0] for _ in months])[i]
            if st in ("0010", "0011"):
                a[0] += n
            if st == "0010":
                a[1] += n
                a[2] += int(float(r["apsl"] or 0))
                a[3] += int(float(r["scfb"] or 0))
                a[4] += int(float(r["lowst"] or 0))
                a[5] += int(r["bidders"] or 0)
            if st == "0012":
                a[6] += n
    # 낙찰가율 평균(물건별 낙찰가율의 평균, 공표 통계와 같은 방식): 낙찰된 회차 줄(win_<연도>)에서 다시 센다
    for d in (sd, sg):
        for v in d.values():
            for a in v:
                a[7], a[8] = 0.0, 0
    for p in sorted(OB.glob("win_*.csv.gz")):
        for r in rdict(p):
            i = mi.get((r.get("cltrOpbdDt") or "")[:6])
            ra = num(r.get("apslPrcCtrsScfbPrcRto"))
            if i is None or r.get("dspsMthodCd") != "0001" or not ra or ra <= 0:
                continue
            k1, k2 = addr2(r.get("onbidCltrNm", ""))
            k1 = k1 or "미상"
            for d, k in ((sd, k1), (sg, k1 + "|" + k2 if k2 else None)):
                if k and k in d:
                    d[k][i][7] = round(d[k][i][7] + ra, 2)
                    d[k][i][8] += 1
    cols = ["개찰 회차(낙찰+유찰)", "낙찰", "낙찰 물건 감정가 합계(원)", "낙찰가 합계(원)", "낙찰 물건 최저입찰가 합계(원)", "낙찰 회차 유효 입찰자 수 합계", "취소",
            "물건별 감정가 대비 낙찰가율(%)의 합", "낙찰가율이 있는 낙찰 수"]
    res = {"months": months, "cols": cols, "sido": {k: sd[k] for k in sorted(sd, key=lambda s: (SIDO_ORDER.index(s) if s in SIDO_ORDER else 99, s))},
           "sgg": {k: sg[k] for k in sorted(sg)}, "first": months[0] if months else None, "last": months[-1] if months else None,
           "fetched": {m: idx[m].get("fetched") for m in months if m in idx}}
    # 최근 12개월 낙찰 줄
    wins = []
    if months:
        lim = months[-12] if len(months) >= 12 else months[0]
        for p in sorted(OB.glob("win_*.csv.gz")):
            for r in rdict(p):
                if (r.get("cltrOpbdDt") or "")[:6] >= lim and r.get("dspsMthodCd") == "0001":
                    from_name = r.get("onbidCltrNm", "")
                    sdn, sgn = addr2(from_name)
                    wins.append([(r.get("cltrOpbdDt") or "")[:8], sdn, sgn, "" if PERSON_HINT.search(from_name) else from_name, PRPT.get(r.get("prptDivCd", ""), r.get("prptDivNm", "")),
                                 r.get("cltrUsgMclsCtgrNm", ""), r.get("cltrUsgSclsCtgrNm", ""), pos(r.get("landSqms")), pos(r.get("bldSqms")), pos(r.get("apslEvlAmt")),
                                 pos(r.get("lowstBidPrcIndctCont")), pos(r.get("scfbAmt")), pos(r.get("apslPrcCtrsScfbPrcRto")), pos(r.get("lowstBidCtrsScfbPrcRto")),
                                 num(r.get("vldBddrNope")), r.get("pbctNsq", ""), r.get("cltrMngNo", "")])
        wins.sort(key=lambda x: (x[0], x[16]), reverse=True)
    wj = {"cols": ["개찰일", "시도", "시군구", "물건명", "재산 유형", "용도 중분류", "용도 소분류", "토지 면적(㎡)", "건물 면적(㎡)", "감정가(원)", "최저입찰가(원)", "낙찰가(원)",
                   "감정가 대비 낙찰가율(%)", "최저입찰가 대비 낙찰가율(%)", "유효 입찰자 수", "회차", "물건관리번호"], "rows": wins,
          "src": "한국자산관리공사 「차세대 온비드 물건 입찰결과목록 조회서비스」(공공데이터포털 15157252), 매각 물건의 낙찰 회차"}
    return res, wj


def addr_full(name):
    """물건명 앞머리 → (시도 전체 이름, 시군구 이름)(소재지 칸이 빈 물건)."""
    import sys
    sp = str(Path(__file__).resolve().parent)
    if sp not in sys.path:
        sys.path.insert(0, sp)
    from fetch_onbid import addr_sido_sgg  # noqa: E402
    return addr_sido_sgg(name)


def addr2(name):
    sys_path = str(Path(__file__).resolve().parent)
    import sys
    if sys_path not in sys.path:
        sys.path.insert(0, sys_path)
    from fetch_onbid import addr_sido_sgg  # noqa: E402
    a, b = addr_sido_sgg(name)
    return short(a), sgg_disp(b)


# ───────── 정부재산(국유일반재산 매각·대부 검토 대상, 친일귀속재산) ─────────
GOV_ST = {"0001": "사용중", "0002": "매각 제한", "0003": "매각(입찰) 검토", "0004": "대부(입찰) 검토", "0007": "사용 중(대부·수의)", "0008": "사용 중(대부·입찰)"}
ADDR_JB = re.compile(r"^(산\s?)?(\d+)(?:-(\d+))?(?:번지)?$")


def parse_addr(a):
    """'경상북도 경산시 남산면 상대리 73-2' → (시도 전체 이름, 시군구 이름, 읍면동, 리, 지번). 지번 꼴이 아니면 지번은 빈칸."""
    t = (a or "").replace(",", " ").split()
    if len(t) < 3:
        return "", "", "", "", ""
    sd = t[0]
    sd = {"경북": "경상북도", "경남": "경상남도", "충북": "충청북도", "충남": "충청남도", "전북": "전북특별자치도", "전남": "전라남도", "경기": "경기도", "강원": "강원특별자치도",
          "제주": "제주특별자치도", "서울": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "인천": "인천광역시", "광주": "광주광역시", "대전": "대전광역시", "울산": "울산광역시",
          "세종": "세종특별자치시"}.get(sd, sd)
    i = 1
    sg = ""
    if sd != "세종특별자치시" or (len(t) > 1 and re.search(r"(시|군|구)$", t[1]) and not re.search(r"(읍|면|동|리|가)$", t[1])):
        if i < len(t) and re.search(r"(시|군|구)$", t[i]):
            sg = t[i]
            i += 1
            if i < len(t) and sg.endswith("시") and re.search(r"구$", t[i]) and not re.search(r"(읍|면|동|리|가)$", t[i]):
                sg += " " + t[i]
                i += 1
    emd = t[i] if i < len(t) and re.search(r"(읍|면|동|가|로)$", t[i]) else ""
    if emd:
        i += 1
    ri = t[i] if i < len(t) and re.match(r"^[가-힣0-9]+리$", t[i]) else ""
    if ri:
        i += 1
    jb = ""
    if i < len(t):
        x = t[i] + ((" " + t[i + 1]) if t[i] == "산" and i + 1 < len(t) else "")
        m = ADDR_JB.match(x.replace("산 ", "산"))
        if m:
            jb = ("산 " if m.group(1) else "") + str(int(m.group(2))) + ("-" + str(int(m.group(3))) if m.group(3) and int(m.group(3)) else "")
    return sd, sg, emd, ri, jb


def gov_build():
    rows = rdict(OB / "gov_k.csv.gz")
    rj = rdict(OB / "gov_j.csv.gz")
    cnt = rdict(OB / "gov_counts.csv.gz")
    if not rows and not rj and not cnt:
        return None, []
    cmap = code_map()
    items = []
    for kind, src in (("국유일반재산", rows), ("친일귀속재산", rj)):
        for r in src:
            addr = (r.get("zadrNm") or r.get("gvwsPrptCltrNm") or "").strip()
            sdf, sgf, emd, ri, jb = parse_addr(addr)
            sgg5, bjd, jb0 = pnu_parts(r.get("ltnoPnu"))
            dong = (emd + " " + ri) if ri else emd
            s2, a2, b2 = cmap(sgg5, emd) if sgg5 else cmap.by_name(sdf or (r.get("_sdnm") or ""), sgf, emd)
            if a2 and b2:
                sgg5 = s2
                bjd = (s2 + bjd[5:]) if bjd else (cmap.bjd(s2, dong) if emd else "")
            la, ba = num(r.get("landSqms")), num(r.get("bldSqms"))
            la, ba = (la if la and la > 0 else None), (ba if ba and ba > 0 else None)  # 0·음수 면적은 원자료 입력 오류라 '-'로
            use = (r.get("cltrUsgSclsCtgrNm") or r.get("clandCont") or r.get("cltrUsgMclsCtgrNm") or "").strip()
            stc = (r.get("_stat") or r.get("mngStatCd") or "").strip()
            items.append({"kind": "정부재산", "prpt": kind, "use": use, "usgM": (r.get("cltrUsgMclsCtgrNm") or "").strip(), "jimok": (r.get("clandCont") or "").strip(),
                          "name": addr, "sido": a2 or short(r.get("_sdnm")), "sgg": b2 or sgf, "sgg5": sgg5 if a2 else "", "dong": dong, "bjd": bjd if a2 else "",
                          "jibun": jb0 or jb, "road": (r.get("cltrRadr") or "").strip(), "landA": la, "bldA": ba, "area": ba or la,
                          "status": GOV_ST.get(stc, (r.get("mngStatNm") or "").strip()), "org": org_ok(r.get("dlgtOrgNm")),
                          "loc": (r.get("locVntyPscdCont") or "").strip()[:200]})
    items = [{k: v for k, v in x.items() if v not in (None, "")} for x in items]
    items.sort(key=lambda x: (SIDO_ORDER.index(x.get("sido")) if x.get("sido") in SIDO_ORDER else 99, x.get("sgg5", ""), x.get("dong", ""), x.get("jibun", ""), x.get("name", "")))
    seen = Counter()
    for x in items:  # 구별 이름: 국유 G·귀속 J + 법정동 코드(없으면 시군구 코드) + 지번(같은 곳이 여럿이면 #2 …)
        base = ("G" if x["prpt"] == "국유일반재산" else "J") + (x.get("bjd") or x.get("sgg5") or "00000") + "-" + (x.get("jibun") or "").replace(" ", "")
        seen[base] += 1
        x["id"] = base + ("" if seen[base] == 1 else "#%d" % seen[base])
    # 시도 × 관리상태 건수(전체 재산), 시도·시군구 × 상태 × 지목 건수·면적(매각·대부 검토 대상)
    cs = {}
    for r in cnt:
        sdn = short(r.get("sdnm"))
        cs.setdefault(sdn, {})[r.get("mngStatCd")] = int(num(r.get("total")) or 0)
    by = {}
    for x in items:
        if x["prpt"] != "국유일반재산":
            continue
        k = (x.get("sido", "미상"), x.get("sgg", "미상"), x.get("status", ""), x.get("jimok") or x.get("use", ""))
        a = by.setdefault(k, [0, 0.0])
        a[0] += 1
        a[1] += x.get("landA") or 0
    G = {"counts": {k: cs[k] for k in sorted(cs, key=lambda s: (SIDO_ORDER.index(s) if s in SIDO_ORDER else 99, s))}, "stat_names": GOV_ST,
         "by": [[k[0], k[1], k[2], k[3], v[0], round(v[1], 2)] for k, v in sorted(by.items())],
         "by_cols": ["시도", "시군구", "관리 상태", "지목", "필지 수", "토지 면적 합계(㎡)"],
         "n": {"국유일반재산": sum(1 for x in items if x["prpt"] == "국유일반재산"), "친일귀속재산": sum(1 for x in items if x["prpt"] == "친일귀속재산")},
         "src": "한국자산관리공사 「차세대 온비드 정부재산목록 국유일반재산 조회서비스」(공공데이터포털 15157719)·「친일귀속재산 조회서비스」(15157733)"}
    try:
        lg = json.loads((OB / "log.json").read_text(encoding="utf-8")).get("gov") or {}
        G["asof"] = lg.get("fetched", "")
        G["gov_p"] = lg.get("gov_p")
    except (OSError, ValueError):
        pass
    return G, items


RANK_NM = {"rank_v": "조회수 상위", "rank_i": "관심 물건 상위", "rank_d": "저감률 상위"}


def rank_build(idx):
    rows = rdict(OB / "rank.csv.gz")
    if not rows:
        return None
    out = {"asof": rows[0].get("_fetched", ""), "names": RANK_NM, "lists": {},
           "cols": ["순위", "물건명", "시도", "시군구", "용도", "재산 유형", "처분 방식", "감정가(원)", "최저입찰가(원)", "감정가 대비 최저입찰가(%)", "최초 최저입찰가 대비(%)",
                    "입찰 시작", "입찰 마감", "진행 상태", "물건관리번호"],
           "src": "한국자산관리공사 「차세대 온비드 순위물건목록 조회수 순위·관심물건순위·저감률순위 조회서비스」(공공데이터포털 15157704·15157699·15157709), 부동산"}
    for r in rows:
        k = r.get("_rank")
        it = idx.get(r.get("cltrMngNo")) or {}
        name = r.get("onbidCltrNm", "")
        if PERSON_HINT.search(name):
            name = ""
        out["lists"].setdefault(k, []).append([int(num(r.get("sn")) or 0), name, it.get("sido", ""), it.get("sgg", ""), r.get("cltrUsgSclsCtgrNm") or r.get("cltrUsgMclsCtgrNm", ""),
                                               PRPT.get(r.get("prptDivCd", ""), r.get("prptDivNm", "")), r.get("dspsMthodNm", ""), num(r.get("apslEvlAmt")),
                                               (lambda v: v if isinstance(v, (int, float)) and v > 0 else None)(num(r.get("lowstBidPrcIndctCont"))),
                                               num(r.get("apslPrcCtrsLowstBidRto")), num(r.get("frstCtrsLowstBidPrcRto")), dt_txt(r.get("cltrBidBgngDt")), dt_txt(r.get("cltrBidEndDt")),
                                               STAT.get(r.get("pbctStatCd", ""), r.get("pbctStatNm", "")), r.get("cltrMngNo", "")])
    for k in out["lists"]:
        out["lists"][k].sort(key=lambda x: x[0])
    return out


def pbanc_build():
    rows = rdict(OB / "pbanc.csv.gz")
    if not rows:
        return None
    cols = ["공고일", "공고명", "공고 기관", "공고 종류", "재산 유형", "처분 방식", "입찰 방식", "입찰 시작", "입찰 마감", "개찰 일시", "온비드 공고번호"]
    out = []
    for r in rows:
        out.append([dt_txt(r.get("pbancYmd"))[:10], r.get("onbidPbancNm", ""), org_ok(r.get("orgNm")), r.get("pbancKindNm", ""), PRPT.get(r.get("prptDivCd", ""), r.get("prptDivNm", "")),
                    r.get("dspsMthodNm", ""), r.get("bidDivNm", ""), dt_txt(r.get("cltrBidBgngDt")), dt_txt(r.get("cltrBidEndDt")), dt_txt(r.get("cltrOpbdDt")), r.get("onbidPbancNo", "")])
    out.sort(key=lambda x: (x[7] or "9", x[10]))
    try:
        st = json.loads((OB / "log.json").read_text(encoding="utf-8")).get("pbanc") or {}
    except (OSError, ValueError):
        st = {}
    return {"asof": st.get("fetched", ""), "from": st.get("from", ""), "to": st.get("to", ""), "cols": cols, "rows": out,
            "src": "한국자산관리공사 「차세대 온비드 공고목록 조회서비스」(공공데이터포털 15157216), 부동산"}


def dump(p, obj):
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    p.parent.mkdir(parents=True, exist_ok=True)
    try:
        old = json.loads(p.read_text(encoding="utf-8"))
        if {k: v for k, v in old.items() if k != "built"} == {k: v for k, v in obj.items() if k != "built"}:
            return False
    except (OSError, ValueError):
        pass
    p.write_text(s, encoding="utf-8")
    return True


def main():
    built = datetime.now(KST).isoformat(timespec="seconds")
    meta = {}
    try:
        lg = json.loads((OB / "log.json").read_text(encoding="utf-8"))
        for k, v in (lg.get("files") or {}).items():
            if isinstance(v, dict) and v.get("file"):
                meta[k] = v["file"]
        asof = (lg.get("run") or "")[:10]
    except (OSError, ValueError):
        asof = ""
    for k in ("kamco_region_m", "kamco_region_y", "kamco_usage_y", "kamco_bidder_m"):
        lp = RAW / ("log_onbid_files.json")
        if k not in meta and lp.exists():
            try:
                meta[k] = (json.loads(lp.read_text(encoding="utf-8")).get("result") or {}).get(k, {}).get("file", "")
            except ValueError:
                pass
    A = {"built": built, "src": {}}
    rm = file_region_m(meta)
    if rm:
        A["m"] = rm
    ry = file_year("kamco_region_y", "15054749", "한국자산관리공사_온비드 지역별 통계분석", 1)
    if ry:
        ry["file"] = meta.get("kamco_region_y", "")
        A["y_region"] = ry
    uy = file_year("kamco_usage_y", "15054750", "한국자산관리공사_온비드 용도별 통계분석", 1)
    if uy:
        uy["file"] = meta.get("kamco_usage_y", "")
        A["y_usage"] = uy
    bm = file_bidder()
    if bm:
        bm["file"] = meta.get("kamco_bidder_m", "")
        A["bidder_m"] = bm
    items, summ = items_build(asof or datetime.now(KST).strftime("%Y-%m-%d"))
    if summ:
        A["items"] = summ
    res, wins = results_build()
    if res:
        A["res"] = res
    api = api_stats()
    out = {}
    if len(api) > 2:
        api["built"] = built
        out["auction_api"] = dump(OUT / "auction_api.json", api)
    G, gitems = gov_build()
    if G:
        A["gov"] = G
    DET = OUT / "auction"
    lean_items, lean_f = [], {}
    if items:
        # 공매 화면용 시도별 자세한 파일(물건마다 모든 항목 + 회차별 일정)
        by = {}
        for it in items["items"]:
            by.setdefault(SIDO_CODE.get(it.get("sido"), "00"), []).append(it)
        for code, lst in by.items():
            dump(DET / ("items_%s.json" % code), {"built": built, "asof": items["asof"], "fields": items["fields"], "notes": items["notes"], "src": items["src"],
                                                 "items": lst, "rounds": {it["id"]: ROUNDS.get(it["id"], []) for it in lst},
                                                 "rounds_cols": ["회차", "입찰 시작", "입찰 마감", "최저입찰가(원)", "진행 상태"]})
        A["items_files"] = sorted(by)
        # 지도 파일에는 지금 응찰·계약할 수 있는 물건만 둔다: 입찰 마감이 지난 물건(수의계약 가능 물건은 남김)과
        # 입찰마감·개찰중·낙찰 등 끝난 상태는 뺀다. 매일 갱신 때 새 물건으로 바뀌고, 화면도 열 때 마감 시각을 다시 본다.
        now_txt = datetime.now(KST).strftime("%Y-%m-%d %H:%M")
        DONE = {"입찰마감", "개찰중", "낙찰", "유찰", "취소", "중지", "매각완료", "계약완료"}
        def live(it):
            st = it.get("status") or ""
            if st in DONE:
                return False
            if st == "수의계약가능":
                return True
            e = (it.get("end") or "").strip()
            return not e or e >= now_txt
        live_items = [it for it in items["items"] if live(it)]
        out["items_ended_dropped"] = len(items["items"]) - len(live_items)
        lean_items += [dict({k: it[k] for k in LEAN if k in it}, kind="공매물건") for it in live_items]
        lean_f.update({k: items["fields"][k] for k in LEAN if k in items["fields"]})
        out["items"] = len(items["items"])
    if gitems:
        by = {}
        for it in gitems:
            by.setdefault(SIDO_CODE.get(it.get("sido"), "00"), []).append(it)
        for code, lst in by.items():
            dump(DET / ("gov_%s.json" % code), {"built": built, "asof": (G or {}).get("asof", ""), "src": (G or {}).get("src", ""), "items": lst})
        A["gov_files"] = sorted(by)
        # 지도 파일의 정부재산은 매각·대부를 검토하는 물건만(매각 제한·사용 중인 재산은 살 수도 빌릴 수도 없어 뺌; 공매 화면 목록에는 그대로)
        g_live = [it for it in gitems if "검토" in (it.get("status") or "")]
        out["gov_items_map"] = len(g_live)
        lean_items += [{k: it[k] for k in LEAN if k in it and k != "name"} for it in g_live]  # 정부재산 물건명은 주소와 같아 지도 파일에서는 뺌
        out["gov_items"] = len(gitems)
    if lean_items:
        lean_f.update({"kind": "구분", "status": "진행 상태(정부재산은 관리 상태)"})
        fo = ["id", "kind"] + [k for k in LEAN if k not in ("id", "kind")]
        notes = {"kind": "공매물건: 온비드에 올라온 부동산 공매 물건 · 정부재산: 한국자산관리공사가 관리하는 국유일반재산 가운데 매각·대부(입찰) 검토 대상과 친일귀속재산",
                 "status": "공매물건은 입찰 진행 상태, 정부재산은 관리 상태"}
        if items:
            notes.update({k: v for k, v in items["notes"].items() if k in LEAN})
            notes["end"] = (notes.get("end", "") + " · 입찰 마감이 지난 공매물건(수의계약 가능 물건은 남김)과 입찰마감·낙찰 등 끝난 물건은 지도 파일에서 뺌(매일 갱신)").strip(" ·")
        out["auction_items"] = dump(OUT / "auction_items.json", {"built": built, "asof": (items or {}).get("asof", ""), "gov_asof": (G or {}).get("asof", ""),
                                                                  "fields": {k: lean_f.get(k, k) for k in fo if k in lean_f or k == "kind"}, "notes": notes, "cols": fo,
                                                                  "items": [[it.get(k) for k in fo] for it in lean_items],
                                                                  "src": ((items or {}).get("src", "") + (" · " + G["src"] if G else "")).strip(" ·")})
    idx = {it["id"]: it for it in (items or {}).get("items", [])}
    rk = rank_build(idx)
    if rk:
        rk["built"] = built
        out["auction_rank"] = dump(OUT / "auction_rank.json", rk)
    pb = pbanc_build()
    if pb:
        pb["built"] = built
        out["auction_pbanc"] = dump(OUT / "auction_pbanc.json", pb)
    if wins:
        wins["built"] = built
        out["auction_wins"] = dump(OUT / "auction_wins.json", wins)
        out["wins"] = len(wins["rows"])
    # 화면이 있는 파일만 부르게(없는 파일을 불러 404 가 나지 않게)
    A["has"] = sorted(p.stem for p in OUT.glob("auction_*.json"))
    out["auction"] = dump(OUT / "auction.json", A)
    for p in OUT.glob("auction*.json"):
        out[p.name + "_bytes"] = p.stat().st_size
    print(json.dumps(out, ensure_ascii=False))
    return out


if __name__ == "__main__":
    main()
