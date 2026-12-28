"""생활 인프라 위치 자료(부동산 지도 주변 시설) 만들기 → data/poi/ , data/raw/poi/

실행: python3 tools/poi/build.py            (만들기)
      python3 tools/poi/build.py --check    (만든 파일 점검: 크기·개수·좌표 범위·색인과 파일 수 일치, 다시 만들어 같은지, 이름 있는 곳 좌표 확인)
입력(scripts/fetch_place.py 의 poi_* 작업이 GitHub 작업 환경에서 받음)
- data/raw/place/poi/<원자료>.csv.gz   공공데이터포털 파일·표준데이터를 받은 열 그대로(대표자·전화·사업자번호 같은 열은 받을 때 뺌)
- data/raw/place/poi/<원자료>.meta.json 자료 번호·화면 제목·파일 이름·화면의 수정일
- data/raw/place/poi/lawd.csv.gz       국토교통부 전국 법정동: 시군구 코드(5자리, 실거래가 LAWD_CD 와 같음)·이름
출력(형식은 data/poi/README.md)
- data/poi/index.json                  분류(이름·묶음·출처·기준일·파일 단위)와 시군구별 개수·중심점
- data/poi/<분류>/all.json | <시군구코드>.json
- data/raw/poi/<분류>.csv.gz           같은 점을 표로(자료 출처 화면의 원자료 내려받기)
같은 원자료면 같은 파일이 나온다(정렬 고정, 만든 날은 내용이 바뀔 때만 새로 적는다). 표준 라이브러리만 쓴다.
"""
import csv
import gzip
import hashlib
import io
import json
import math
import re
import shutil
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import gzjson  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data/raw/place/poi"
OUT = ROOT / "data/poi"
DL = ROOT / "data/raw/poi"
csv.field_size_limit(10 ** 8)

MAX_FILE = 12 * 1024 * 1024
MAX_TOTAL = 150 * 1024 * 1024
MAX_FILES = 5000
ALL_LIMIT = 1_600_000          # 전국 한 파일(all.json)로 둘 수 있는 크기. 넘으면 시군구별 파일
KR = (33.0, 38.62, 124.5, 132.0)  # 위도·경도 범위(독도·마라도·고성 명파리 포함)
PORTAL = "https://www.data.go.kr/data/%s/%s.do"


# ───────── 읽기 ─────────
def rows_of(name):
    p = RAW / (name + ".csv.gz")
    if not p.exists():
        return None, None
    with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
        r = csv.reader(f)
        head = next(r, [])
        return head, list(r)


def iter_rows(name):
    p = RAW / (name + ".csv.gz")
    with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
        r = csv.reader(f)
        head = next(r, [])
        yield head
        yield from r


def meta_of(name):
    p = RAW / (name + ".meta.json")
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def norm(h):
    return re.sub(r"[\s_()（）\[\]·.]", "", str(h)).lower()


def find(head, *pats):
    """열 이름 후보(정규식, 앞의 것이 먼저) → 열 번호. 없으면 None."""
    hn = [norm(h) for h in head]
    for p in pats:
        rx = re.compile(p, re.I)
        for i, h in enumerate(hn):
            if rx.search(h):
                return i
    return None


def num(x):
    try:
        v = float(str(x).replace(",", "").strip())
        return v if math.isfinite(v) else None
    except ValueError:
        return None


def in_kr(a, b):
    """위도 a·경도 b 가 우리나라 범위(KR)인지."""
    return KR[0] <= a <= KR[1] and KR[2] <= b <= KR[3]


def latlng(a, b):
    """두 값 → (위도, 경도). 뒤바뀐 경우도 바로잡고, 우리나라 밖이면 None."""
    a, b = num(a), num(b)
    if a is None or b is None:
        return None
    if in_kr(a, b):
        return round(a, 5), round(b, 5)
    if in_kr(b, a):
        return round(b, 5), round(a, 5)
    return None


def clean(s):
    return re.sub(r"\s+", " ", str(s or "")).strip()


# ───────── 시군구 코드(법정동) ─────────
SIDO_ALIAS = {
    "서울": "11", "서울시": "11", "서울특별시": "11", "부산": "26", "부산시": "26", "부산광역시": "26", "대구": "27", "대구시": "27", "대구광역시": "27",
    "인천": "28", "인천시": "28", "인천광역시": "28", "광주": "29", "광주시": "29", "광주광역시": "29", "대전": "30", "대전시": "30", "대전광역시": "30",
    "울산": "31", "울산시": "31", "울산광역시": "31", "세종": "36", "세종시": "36", "세종특별자치시": "36", "경기": "41", "경기도": "41",
    "충북": "43", "충청북도": "43", "충남": "44", "충청남도": "44", "전남": "46", "전라남도": "46", "경북": "47", "경상북도": "47",
    "경남": "48", "경상남도": "48", "제주": "50", "제주도": "50", "제주특별자치도": "50",
    "강원": "51", "강원도": "51", "강원특별자치도": "51", "전북": "52", "전라북도": "52", "전북특별자치도": "52",
}
OLD_SIDO = {"42": "51", "45": "52"}   # 강원특별자치도(2023.6.)·전북특별자치도(2024.1.) 출범 전 코드


class Lawd:
    def __init__(self):
        head, rows = rows_of("lawd")
        if not head:
            raise SystemExit("법정동 자료(data/raw/place/poi/lawd.csv.gz)가 없습니다")
        ci = find(head, r"^법정동코드$", r"코드")
        si, gi = find(head, r"^시도명$"), find(head, r"^시군구명$")
        ei = find(head, r"^읍면동명$")
        di = find(head, r"삭제일자|폐지")
        pi = find(head, r"과거법정동코드")
        ni = find(head, r"^법정동명$")
        self.name, self.alive, self.past = {}, set(), {}
        self.sido = {}
        for r in rows:
            c = re.sub(r"\D", "", r[ci])
            if len(c) != 10:
                continue
            dead = di is not None and clean(r[di]) not in ("", "존재", "N", "0")
            if pi is not None and clean(r[pi]) and not dead:
                old = re.sub(r"\D", "", r[pi])
                if len(old) == 10:
                    self.past[old] = c
            if dead:
                continue
            self.alive.add(c)
            if si is not None:
                sn, gn = clean(r[si]), clean(r[gi]) if gi is not None else ""
            else:
                parts = clean(r[ni]).split(" ")
                sn, gn = parts[0], " ".join(parts[1:3]) if len(parts) > 1 else ""
            if c[2:] == "00000000":
                self.sido[c[:2]] = sn
            elif c[5:] == "00000" and gn and (ei is None or not clean(r[ei])):
                self.name[c[:5]] = (sn, gn)
        # 전남광주통합특별시(2026.7. 출범, 시도 코드 12): 법정동 자료에 옛 광주(29)·전남(46) 코드가 없으면 옛 시도 이름으로 적힌 주소도 12 로 읽는다
        if any(c.startswith("12") for c in self.name) and not any(c[:2] in ("29", "46") for c in self.name):
            for k in ("광주", "광주광역시", "전남", "전라남도", "전남광주", "전남광주통합특별시"):
                SIDO_ALIAS[k] = "12"
        # 세종: 시군구 단계 없이 시도 하나(36110)
        for c in list(self.name):
            if c.startswith("36"):
                self.name[c] = (self.sido.get("36", "세종특별자치시"), "")
        # 일반구가 있는 시(코드 끝자리 0, 같은 앞 네 자리의 구 코드가 있음)는 '시' 코드를 쓰지 않는다(실거래가 LAWD_CD 도 구 단위).
        # 원자료 이름은 '포항시남구'처럼 붙어 있어 '포항시 남구'로 띄운다.
        self.parent = {}   # 구 코드 → 시 이름
        for c, (sn, gn) in list(self.name.items()):
            kids = [o for o in self.name if o != c and o[:4] == c[:4] and c[4] == "0"]
            if kids and gn.endswith("시"):
                for o in kids:
                    on = self.name[o][1].replace(" ", "")
                    if on.startswith(gn) and len(on) > len(gn):
                        self.name[o] = (self.name[o][0], gn + " " + on[len(gn):])
                        self.parent[o] = gn
                del self.name[c]
        self.by = defaultdict(list)   # (시도2, 시군구 이름(공백 없앰)) → 코드
        self.any = defaultdict(set)   # 시군구 이름 → 코드(시도가 바뀐 곳: 군위군)
        for c, (sn, gn) in self.name.items():
            k = gn.replace(" ", "")
            self.by[(c[:2], k)].append(c)
            self.any[k].add(c)
            if c in self.parent:   # '포항시'만 적힌 주소: 후보(남구·북구)가 여럿이라 주소로는 정하지 않음
                self.by[(c[:2], self.parent[c])].append(c)
                self.any[self.parent[c]].add(c)

    def full(self, c):
        sn, gn = self.name.get(c, ("", ""))
        return (sn + " " + gn).strip()

    def code(self, c10):
        """법정동코드(10자리) → 지금 쓰는 시군구 코드(5자리)."""
        c = re.sub(r"\D", "", str(c10 or ""))
        if len(c) < 5:
            return None
        if len(c) == 10:
            seen = 0
            while c not in self.alive and c in self.past and seen < 5:
                c, seen = self.past[c], seen + 1
        c5 = c[:5]
        if c5[:2] in OLD_SIDO and c5 not in self.name:
            c5 = OLD_SIDO[c5[:2]] + c5[2:]
        if c5 == "47720":
            c5 = "27720"   # 군위군(2023.7. 경북 → 대구)
        return c5 if c5 in self.name else None

    def addr(self, a):
        """주소 글 → 시군구 코드(모호하면 None)."""
        t = clean(a).replace("(", " ").split(" ")
        if len(t) < 2:
            return None
        s2 = SIDO_ALIAS.get(t[0])
        if not s2:
            return None
        if s2 == "36":
            return next((c for c in sorted(self.name) if c.startswith("36")), None)
        for k in ((t[1] + t[2]) if len(t) > 2 else None, t[1]):
            if not k:
                continue
            c = self.by.get((s2, k))
            if c and len(c) == 1:
                return c[0]
            if c and len(c) > 1:
                return None
        for k in ((t[1] + t[2]) if len(t) > 2 else None, t[1]):
            if k and len(self.any.get(k, ())) == 1:
                return next(iter(self.any[k]))
        return None


# ───────── 격자(주소가 없거나 모호한 점의 시군구) ─────────
class Grid:
    D = 0.002   # 약 200m

    def __init__(self):
        self.cell = defaultdict(Counter)

    def key(self, lat, lng):
        return int(lat / self.D), int(lng / self.D)

    def add(self, lat, lng, c):
        self.cell[self.key(lat, lng)][c] += 1

    def find(self, lat, lng, only=None, reach=40):
        y, x = self.key(lat, lng)
        for rr in range(reach + 1):
            best = Counter()
            for dy in range(-rr, rr + 1):
                for dx in range(-rr, rr + 1):
                    if max(abs(dy), abs(dx)) != rr:
                        continue
                    cc = self.cell.get((y + dy, x + dx))
                    if cc:
                        for k, v in cc.items():
                            if only is None or k in only:
                                best[k] += v
            if best:
                return max(sorted(best), key=lambda k: best[k])
        return None


# ───────── 분류 ─────────
# key: (이름, 묶음, 원자료 이름(들)). 원자료가 없으면 분류를 만들지 않는다.
CATS = [
    ("subway", "지하철·도시철도역", "교통"), ("rail", "철도역", "교통"), ("bus", "버스정류장", "교통"), ("airport", "공항", "교통"), ("terminal", "버스터미널", "교통"),
    ("school", "초·중·고등학교", "교육"), ("kinder", "유치원", "교육"), ("daycare", "어린이집", "교육"), ("univ", "대학교", "교육"), ("academy", "학원", "교육"),
    ("food", "음식점", "생활"), ("cafe", "카페", "생활"), ("bar", "주점", "생활"), ("conv", "편의점", "생활"), ("mart", "슈퍼마켓", "생활"), ("large", "대형마트·백화점", "생활"), ("market", "전통시장", "생활"),
    ("sport", "체육시설", "생활"), ("hosp", "병원·의원", "의료"), ("pharm", "약국", "의료"),
    ("pub", "관공서", "공공"), ("library", "도서관", "공공"), ("park", "공원", "공공"), ("parking", "주차장", "공공"), ("museum", "박물관·미술관", "공공"), ("culture", "문화시설", "공공"),
]
CATN = {k: (n, g) for k, n, g in CATS}


class P:
    __slots__ = ("cat", "name", "lat", "lng", "sub", "addr", "ext", "sgg", "how")

    def __init__(self, cat, name, ll, sub="", addr="", ext=None, sgg=None, how=""):
        self.cat, self.name, self.sub, self.addr, self.ext, self.sgg, self.how = cat, clean(name), clean(sub), clean(addr), ext or {}, sgg, how
        self.lat, self.lng = ll


SRC = {}    # 분류 → [원자료 이름]
NOTE = {}   # 분류 → 설명(README·index)
EXTCOLS = {}  # 분류 → 덧붙인 열


def src_info(names):
    """원자료들 → (기관, 「자료명」(공공데이터포털), 링크, 기준일). 화면 제목은 '기관_자료명_YYYYMMDD' 꼴."""
    orgs, titles, links, asof = [], [], [], []
    for n in names:
        m = meta_of(n)
        if not m:
            continue
        pg = m.get("page") or {}
        t = re.sub(r"\s*\|.*$", "", pg.get("_title", "")).strip() or m.get("title") or n
        d = ""
        md = re.search(r"_(20\d{2})(\d{2})(\d{2})$", t)
        if md:
            d = "%s-%s-%s" % md.groups()
            t = t[:md.start()]
        org = FIXED_ORG.get(n) or PROVIDERS.get(n) or (t.split("_", 1)[0] if "_" in t else "") or ((m.get("file") or "").split("_", 1)[0] if "_" in (m.get("file") or "") else "")
        stat = (t.split("_", 1)[1] if "_" in t else t).replace("_", " ")
        for o in org.split("·"):
            if o and o not in orgs:
                orgs.append(o)
        if stat not in titles:
            titles.append(stat)
        links.append(PORTAL % (m.get("pk", ""), "standard" if m.get("kind") == "standard" else "openapi" if m.get("kind") == "openapi" else "fileData"))
        if not d:
            fm = re.search(r"(20\d{2})[-.]?(\d{2})[-.]?(\d{2})", m.get("file") or "")
            d = "%s-%s-%s" % fm.groups() if fm else ""
        if d:
            asof.append(d)
    if not titles:
        return None
    src = "%s, %s(공공데이터포털)" % ("·".join(orgs), "·".join("「%s」" % t for t in titles)) if orgs else "%s(공공데이터포털)" % "·".join("「%s」" % t for t in titles)
    return src, links[0] if links else "", max(asof) if asof else ""


PROVIDERS = {}   # 표준데이터: 원자료의 제공기관명 열로 정한 기관 이름
FIXED_ORG = {"subway": "국가철도공단"}   # 전국도시철도역사정보표준데이터: 자료 화면의 제공기관(운영기관 자료를 국가철도공단이 모아 냄)


def providers(src, head, rows):
    """표준데이터의 제공기관명 열 → 출처에 적을 기관 이름(한두 곳이면 이름, 많으면 '지방자치단체 등 N개 기관')."""
    i = find(head, r"^제공기관명$", r"insttnm")
    if i is None:
        return
    c = Counter(clean(r[i]) for r in rows if i < len(r) and clean(r[i]))
    if not c or src in FIXED_ORG:
        return
    if len(c) <= 2:
        PROVIDERS[src] = "·".join(sorted(c))
    elif all(k.endswith("교육청") for k in c):
        PROVIDERS[src] = "%d개 시도교육청" % len(c)
    else:
        PROVIDERS[src] = "지방자치단체 등 %d개 기관" % len(c)


def data_date(head, rows):
    """표준데이터의 '데이터기준일자' 열 → 가장 늦은 날짜."""
    i = find(head, r"데이터기준일|referencedate")
    if i is None:
        return ""
    best = ""
    for r in rows:
        m = re.search(r"(20\d{2})-?(\d{2})-?(\d{2})", r[i] if i < len(r) else "")
        if m:
            best = max(best, "%s-%s-%s" % m.groups())
    return best


ASOF = {}   # 원자료 → 자료 안의 기준일


def std_rows(src, cat, name_p, sub_p=None, keep=None, ext=None, subf=None, namef=None):
    """표준데이터(열 이름 한글 또는 영문 API) → 점 목록."""
    head, rows = rows_of(src)
    if not head:
        return []
    ASOF[src] = data_date(head, rows)
    providers(src, head, rows)
    ni = find(head, *name_p)
    la = find(head, r"^위도$", r"latitude", r"^lat", r"위도")
    lo = find(head, r"^경도$", r"longitude", r"^lon|^lng", r"경도")
    ra = find(head, r"도로명주소", r"rdnmadr")
    ja = find(head, r"지번주소", r"lnmadr")
    si = find(head, *sub_p) if sub_p else None
    ei = {k: find(head, *v) for k, v in (ext or {}).items()}
    out = []
    for r in rows:
        r = r + [""] * (len(head) - len(r))
        if keep and not keep(head, r):
            continue
        ll = latlng(r[la], r[lo]) if la is not None and lo is not None else None
        if not ll:
            continue
        nm = r[ni] if ni is not None else ""
        if namef:
            nm = namef(nm, head, r)
        if not clean(nm):
            continue
        sub = r[si] if si is not None else ""
        if subf:
            sub = subf(sub, head, r)
        a = clean(r[ra]) if ra is not None else ""
        a2 = clean(r[ja]) if ja is not None else ""
        e = {k: clean(r[i]) for k, i in ei.items() if i is not None}
        p = P(cat, nm, ll, sub, a or a2, e)
        p.how = a2 if a else ""   # 시군구 찾을 때 쓸 두 번째 주소
        out.append(p)
    return out


def b_subway():
    head, rows = rows_of("subway")
    if not head:
        return []
    ASOF["subway"] = data_date(head, rows)
    providers("subway", head, rows)
    ni = find(head, r"^역사명$", r"역명", r"sttnnm|stinnm|역사명")
    li = find(head, r"^노선명$", r"routenm|linenm|노선명")
    la, lo = find(head, r"위도", r"latitude", r"lat"), find(head, r"경도", r"longitude", r"lot|lon")
    ra = find(head, r"도로명주소", r"rdnmadr", r"주소")
    oi = find(head, r"운영기관명", r"operinstt")
    st = defaultdict(list)
    for r in rows:
        r = r + [""] * (len(head) - len(r))
        ll = latlng(r[la], r[lo])
        nm = clean(r[ni])
        if not ll or not nm:
            continue
        a, b = num(r[la]), num(r[lo])
        ll = (a, b) if round(a, 5) == ll[0] else (b, a)   # 평균은 반올림 전 값으로
        nm = re.sub(r"\(.*?\)", "", nm).strip()
        if not nm.endswith("역"):
            nm += "역"
        st[nm].append((ll, clean(r[li]) if li is not None else "", clean(r[ra]) if ra is not None else "", clean(r[oi]) if oi is not None else ""))
    out = []
    for nm, xs in st.items():
        # 이름이 같아도 멀리 떨어진 역(예: 서울·부산의 같은 이름)은 따로 둔다: 1km 안끼리 묶음
        groups = []
        for x in sorted(xs, key=lambda x: (x[1], x[0])):
            for g in groups:
                if dist(g[0][0], x[0]) < 1000:
                    g.append(x)
                    break
            else:
                groups.append([x])
        for g in groups:
            lines = []
            for x in g:
                if x[1] and x[1] not in lines:
                    lines.append(x[1])
            lat = round(sum(x[0][0] for x in g) / len(g), 5)
            lng = round(sum(x[0][1] for x in g) / len(g), 5)
            addr = next((x[2] for x in g if x[2]), "")
            out.append(P("subway", nm, (lat, lng), "·".join(lines), addr))
    return out


def dist(a, b):
    (la1, lo1), (la2, lo2) = a, b
    p = math.pi / 180
    h = math.sin((la2 - la1) * p / 2) ** 2 + math.cos(la1 * p) * math.cos(la2 * p) * math.sin((lo2 - lo1) * p / 2) ** 2
    return 12742000 * math.asin(math.sqrt(h))


def b_school():
    lv = {"초등학교": "초", "중학교": "중", "고등학교": "고", "특수학교": "특수", "각종학교": "각종"}
    def keep(h, r):
        i = find(h, r"운영상태", r"opersttus")
        return i is None or r[i] in ("", "운영")
    def sub(s, h, r):
        return s
    ps = std_rows("school", "school", [r"^학교명$", r"schoolnm"], [r"학교급구분", r"schoolse"], keep, {"est": [r"설립형태", r"fondtype"]}, sub)
    for p in ps:
        p.ext = {"level": lv.get(p.sub, p.sub), "est": p.ext.get("est", "")}
    EXTCOLS["school"] = ["level", "est"]
    return ps


def b_simple(src, cat, name_p, sub_p=None, ext=None, keep=None):
    ps = std_rows(src, cat, name_p, sub_p, keep, ext)
    if ext:
        EXTCOLS[cat] = list(ext)
    return ps


def b_bus():
    head, rows = rows_of("busstop")
    if not head:
        return []
    ni = find(head, r"정류장명|정류소명", r"nodenm")
    la, lo = find(head, r"위도", r"lat"), find(head, r"경도", r"lon|lng")
    ci = find(head, r"^도시명$", r"도시명")
    di = find(head, r"정보수집일|수집일|기준일")
    out = []
    best = ""
    for r in rows:
        r = r + [""] * (len(head) - len(r))
        ll = latlng(r[la], r[lo])
        nm = clean(r[ni])
        if not ll or not nm:
            continue
        p = P("bus", nm, ll)
        p.how = "city:" + (clean(r[ci]) if ci is not None else "")
        out.append(p)
        if di is not None:
            m = re.search(r"(20\d{2})-?(\d{2})-?(\d{2})", r[di])
            if m:
                best = max(best, "%s-%s-%s" % m.groups())
    ASOF["busstop"] = best
    # 같은 이름·같은 자리(10m 안) 정류장은 하나로(양방향 정류장은 보통 떨어져 있어 둘 다 남음)
    seen, uniq = set(), []
    for p in sorted(out, key=lambda p: (p.name, p.lat, p.lng)):
        k = (p.name, round(p.lat, 4), round(p.lng, 4))
        if k in seen:
            continue
        seen.add(k)
        uniq.append(p)
    return uniq


def b_hira(src, cat):
    head, rows = rows_of(src)
    if not head:
        return []
    ni = find(head, r"^요양기관명$", r"기관명")
    ti = find(head, r"^종별코드명$", r"종별")
    la, lo = find(head, r"좌표y", r"위도"), find(head, r"좌표x", r"경도")
    ai = find(head, r"^주소$", r"주소")
    di = find(head, r"^총의사수$", r"총의사")
    out = []
    for r in rows:
        r = r + [""] * (len(head) - len(r))
        ll = latlng(r[la], r[lo]) if la is not None and lo is not None else None
        if not ll or not clean(r[ni]):
            continue
        sub = clean(r[ti]) if ti is not None else ""
        e = {}
        if cat == "hosp":
            e["docs"] = clean(r[di]) if di is not None else ""
        out.append(P(cat, r[ni], ll, "" if cat == "pharm" else sub, r[ai] if ai is not None else "", e))
    if cat == "hosp":
        EXTCOLS["hosp"] = ["docs"]
    return out


# 상가(상권)정보 업종 → 분류(2023년 개편 상권업종 분류의 대·중·소분류 이름). 약국은 건강보험심사평가원 자료를 쓰므로 여기서 뺀다.
ACADEMY = {"입시·교과학원", "외국어학원", "음악학원", "미술학원", "컴퓨터 학원", "태권도/무술학원", "전문자격/고시학원", "기타 기술/직업 훈련학원", "운전학원"}
SPORT = {"헬스장", "수영장", "골프 연습장", "테니스장", "탁구장", "볼링장", "종합 스포츠시설", "스쿼시/라켓볼장", "기타 스포츠시설 운영업", "요가/필라테스 학원"}


def store_cat(l, m, s):
    if l == "음식":
        if m == "비알코올" or s == "카페":
            return "cafe"
        if m == "주점":
            return "bar"
        return "food"
    if s == "편의점":
        return "conv"
    if s == "슈퍼마켓":
        return "mart"
    if s in ACADEMY:
        return "academy"
    if s in SPORT:
        return "sport"
    return None


def addr_key(a):
    """주소 맞추기용: 괄호·층·호 뒤를 떼고 띄어쓰기를 없앤 '시도 시군구 도로명 건물번호' 또는 지번."""
    t = re.sub(r"\(.*?\)", " ", clean(a))
    t = re.split(r",| 지하| \d+층| [A-Z]?\d+호", t)[0]
    t = t.split(" ")
    if t and t[0] in SIDO_ALIAS:
        t[0] = SIDO_ALIAS[t[0]]
    return "".join(t)


def b_stores(want=None):
    """상가 점(분류에 드는 것)·격자(시군구 찾기)·업종별 수. want: 좌표를 모을 주소 열쇠(전통시장 등 좌표 없는 자료)."""
    it = iter_rows("stores")
    head = next(it, None)
    if not head:
        return [], Grid(), {}, {}
    g = {k: head.index(k) if k in head else None for k in ("상호명", "지점명", "상권업종대분류명", "상권업종중분류명", "상권업종소분류명", "시군구코드", "법정동코드", "도로명주소", "지번주소", "경도", "위도", "시군구명", "시도명")}
    out, grid, n, cnt, got = [], Grid(), 0, Counter(), defaultdict(list)
    for r in it:
        n += 1
        ll = latlng(r[g["위도"]], r[g["경도"]])
        if not ll:
            cnt["좌표 없음"] += 1
            continue
        sgg = LAWD.code(r[g["법정동코드"]]) or LAWD.code(r[g["시군구코드"]])
        if sgg:
            grid.add(ll[0], ll[1], sgg)
        else:
            cnt["시군구 코드 못 읽음"] += 1
        if want:
            for k in (addr_key(r[g["도로명주소"]]), addr_key(r[g["지번주소"]])):
                if k in want:
                    got[k].append(ll)
        cat = store_cat(r[g["상권업종대분류명"]], r[g["상권업종중분류명"]], r[g["상권업종소분류명"]])
        if not cat:
            continue
        nm = clean(r[g["상호명"]])
        br = clean(r[g["지점명"]]) if g["지점명"] is not None else ""
        if br and br not in nm:
            nm = nm + " " + br
        if not nm:
            continue
        p = P(cat, nm, ll, r[g["상권업종소분류명"]], r[g["도로명주소"]] or r[g["지번주소"]], None, sgg, "code" if sgg else "")
        if not sgg:
            p.how = r[g["지번주소"]]
        out.append(p)
        cnt[cat] += 1
    cnt["전체"] = n
    return out, grid, cnt, got


def b_market(got):
    """전통시장(소상공인시장진흥공단 「전통시장 현황」): 원자료에 좌표가 없어, 같은 도로명주소(없으면 지번주소)를 쓰는
    상가(상권)정보 점들의 좌표 가운데값을 시장 자리로 쓴다. 맞는 주소가 없으면 싣지 않는다(README·index 에 수를 적음)."""
    head, rows = rows_of("market")
    if not head:
        return []
    ni, ti = find(head, r"^시장명$"), find(head, r"시장유형")
    ra, ja = find(head, r"^도로명주소$"), find(head, r"^지번주소$")
    out, miss = [], 0
    for r in rows:
        r = r + [""] * (len(head) - len(r))
        pts = []
        for i in (ra, ja):
            if i is not None and r[i]:
                pts = got.get(addr_key(r[i])) or []
                if pts:
                    break
        if not pts:
            miss += 1
            continue
        la = sorted(x[0] for x in pts)[len(pts) // 2]
        lo = sorted(x[1] for x in pts)[len(pts) // 2]
        out.append(P("market", r[ni], (la, lo), r[ti] if ti is not None else "", r[ra] or r[ja], {"n_ref": str(len(pts))}))
    NOTE["market"] = {"rows": len(rows), "placed": len(out), "missing": miss}
    return out


def b_market_std():
    """전통시장(전국전통시장표준데이터, 소상공인시장진흥공단): 위도·경도가 있는 표준데이터를 먼저 쓴다."""
    ps = std_rows("market_std", "market", [r"^시장명$", r"mrktnm"], [r"^시장유형$", r"mrkttype"], None,
                  {"shops": [r"^점포수$", r"storcnt"], "cycle": [r"개설주기", r"mrktestblcycle"]})
    if ps:
        EXTCOLS["market"] = ["shops", "cycle"]
        head, rows = rows_of("market_std")
        NOTE["market"] = {"rows": len(rows), "placed": len(ps), "missing": len(rows) - len(ps), "how": "std"}
    return ps


def _lines(s):
    """'경부선(고속),경전선(고속),경부선' → ('경부선·경전선', True): 노선 이름(괄호 뗌, 순서 유지)과 고속선 포함 여부."""
    out, hs = [], False
    for x in re.split(r"[,·/]", clean(s)):
        x = x.strip()
        if not x:
            continue
        if "고속" in x:
            hs = True
        b = re.sub(r"\(.*?\)", "", x).strip()
        if b and b not in out:
            out.append(b)
    return "·".join(out), hs


def _rkey(nm):
    """역 이름 맞추기: '김천(구미)역' → ('김천구미', '김천')(괄호 글자만 뺀 것, 괄호째 뺀 것)."""
    n = re.sub(r"\s+", "", nm)
    n = n[:-1] if n.endswith("역") else n
    return n.replace("(", "").replace(")", ""), re.sub(r"\(.*?\)", "", n)


def _decimals(x):
    m = re.search(r"\.(\d+)", str(x))
    return len(m.group(1)) if m else 0


def b_rail(bus, grid):
    """철도역: 국가철도공단 「철도역 정보」(주소·관련노선·역등급)와 한국철도공사 「역 위치 정보」를 역 이름으로 맞춘다.
    두 자료의 좌표가 다르면(한쪽이 0, 옛 역사 자리, 소수 둘째 자리까지만 적힌 좌표 등) 국토교통부 버스정류장 자료에서
    '역 이름+역'으로 시작하는 정류장(예: 포항역, 포항역(KTX))에 더 가까운 좌표를 쓴다."""
    st = []   # [이름, 노선, 주소, ext, [(출처, (위도, 경도), 소수 자릿수)]]
    head, rows = rows_of("rail_kr")
    if head:
        ni, la, lo = find(head, r"^역이름$", r"역명"), find(head, r"위도"), find(head, r"경도")
        ai, li = find(head, r"^주소$"), find(head, r"관련노선")
        for r in rows:
            r = r + [""] * (len(head) - len(r))
            nm = clean(r[ni])
            if not nm:
                continue
            if not nm.endswith("역"):
                nm += "역"
            ll = latlng(r[la], r[lo])
            ln, _hs = _lines(r[li]) if li is not None else ("", False)
            st.append([nm, ln, clean(r[ai]) if ai is not None else "", {}, [("kr", ll, min(_decimals(r[la]), _decimals(r[lo])))] if ll else []])
    head, rows = rows_of("rail_korail")
    if head:
        ni, la, lo = find(head, r"^역명$", r"역이름"), find(head, r"^위도$", r"위도"), find(head, r"^경도$", r"경도")
        for r in rows:
            r = r + [""] * (len(head) - len(r))
            ll = latlng(r[la], r[lo])
            nm = clean(r[ni])
            if not ll or not nm:
                continue
            if not nm.endswith("역"):
                nm += "역"
            k1, k2 = _rkey(nm)
            hit = next((x for x in st if _rkey(x[0])[0] == k1), None) or \
                next((x for x in st if _rkey(x[0])[1] == k2 and any(dist(c[1], ll) < 3000 for c in x[4])), None)
            cand = ("korail", ll, min(_decimals(r[la]), _decimals(r[lo])))
            if hit:
                hit[4].append(cand)
            else:
                st.append([nm, "", "", {}, [cand]])
    # 정류장 이름 찾기표: 이름 앞 두 글자 → [(이름(띄어쓰기 없앰), 위도, 경도)]
    stops = defaultdict(list)
    for q in bus:
        n = re.sub(r"\s+", "", q.name)
        if "역" in n:
            stops[n[:2]].append((n, q.lat, q.lng))
    out, how = [], Counter()
    for nm, ln, addr, e, cands in st:
        if not cands:
            how["좌표 없음"] += 1
            continue
        k1, k2 = _rkey(nm)
        def near_stop(ll):
            best = None
            for key in dict.fromkeys((k1, k2)):
                for n, la_, lo_ in stops.get(key[:2], ()):
                    if n.startswith(key + "역"):
                        d = dist(ll, (la_, lo_))
                        if d < 3000 and (best is None or d < best):
                            best = d
                if best is not None:
                    break
            return best
        sc = [(near_stop(c[1]), c) for c in cands]
        known = [x for x in sc if x[0] is not None]
        if len(cands) > 1 and known:
            pick = min(known, key=lambda x: x[0])[1]
            how["정류장 기준" if dist(cands[0][1], cands[1][1]) > 300 else "두 자료 같음"] += 1
        else:
            good = [c for c in cands if c[2] >= 4] or cands   # 소수 넷째 자리(약 10m)보다 거친 좌표는 뒤로
            want = LAWD.addr(addr) if addr else None
            same = [c for c in good if want and grid.find(c[1][0], c[1][1], reach=8) == want]   # 주소의 시군구 안에 있는 좌표 먼저
            pick = (same or good)[0]
            how["한 자료" if len(cands) == 1 else "주소 시군구 기준" if same else "자릿수 기준"] += 1
        out.append(P("rail", nm, pick[1], ln, addr))
    NOTE["rail"] = dict(how)
    return out


def b_airport():
    head, rows = rows_of("airport")
    if not head:
        return []
    ASOF["airport"] = data_date(head, rows) or ""
    ni, la, lo, ai = find(head, r"^공항명$", r"공항"), find(head, r"위도"), find(head, r"경도"), find(head, r"행정구역", r"주소")
    out = []
    for r in rows:
        r = r + [""] * (len(head) - len(r))
        ll = latlng(r[la], r[lo])
        nm = clean(r[ni])
        if not ll or not nm:
            continue
        out.append(P("airport", nm if nm.endswith("공항") else nm + "공항", ll, "", r[ai] if ai is not None else ""))
    return out


def b_univ():
    """대학교(교육부 「대학교 주소기반 좌표정보」): 학교명·학교구분(대학·전문대학 등)·주소·위도·경도. 열 이름은 자료에서 찾는다."""
    head, rows = rows_of("univ")
    if not head:
        return []
    ASOF["univ"] = data_date(head, rows) or ""
    ni = find(head, r"^학교명$", r"대학명", r"학교명")
    si = find(head, r"^학교구분$", r"학교종류", r"대학구분")
    ki = find(head, r"본분교", r"본교")
    ei = find(head, r"설립구분", r"설립")
    sti = find(head, r"학교상태", r"상태")
    la, lo = find(head, r"^위도$", r"위도", r"^y", r"lat"), find(head, r"^경도$", r"경도", r"^x", r"lon")
    ai = find(head, r"도로명주소", r"^주소$", r"주소")
    out = []
    gi = find(head, r"^학제$", r"학제")
    for r in rows:
        r = r + [""] * (len(head) - len(r))
        if sti is not None and re.search(r"폐교|폐지|통폐합", r[sti]):
            continue
        if si is not None and clean(r[si]) not in ("대학", "전문대학", "대학원대학"):
            continue   # 학교구분 '대학원'은 대학 안의 대학원(같은 자리에 겹침)
        if gi is not None and re.search(r"사이버|원격", r[gi]):
            continue
        ll = latlng(r[la], r[lo]) if la is not None and lo is not None else None
        nm = clean(r[ni]) if ni is not None else ""
        if not ll or not nm:
            continue
        sub = clean(r[gi]) if gi is not None else clean(r[si]) if si is not None else ""
        e = {"est": clean(r[ei]) if ei is not None else "", "campus": clean(r[ki]) if ki is not None else ""}
        out.append(P("univ", nm, ll, sub, r[ai] if ai is not None else "", e))
    EXTCOLS["univ"] = ["est", "campus"]
    return out


def b_large():
    """대형마트·백화점 등 대규모점포(행정안전부 「생활_대규모점포」, 지방자치단체 인허가 자료): 영업 중인 곳만.
    좌표는 받을 때 EPSG:5174 → WGS84 로 바꿔 둔 위도·경도 열(scripts/fetch_place.py job_poi_large)."""
    head, rows = rows_of("large")
    if not head:
        return []
    ni = find(head, r"^사업장명$", r"사업장명", r"^bplcnm$")
    si = find(head, r"^업태구분명$", r"업태구분", r"점포구분", r"^uptaenm$")
    st = find(head, r"^영업상태명$", r"영업상태명", r"^trdstatenm$")
    ra, ja = find(head, r"도로명전체주소", r"도로명주소", r"^rdnwhladdr$"), find(head, r"소재지전체주소", r"지번주소", r"^sitewhladdr$")
    la, lo = find(head, r"^위도$"), find(head, r"^경도$")
    ai = find(head, r"^매장면적$", r"매장면적", r"^(totarea|sitearea)$")
    di = find(head, r"데이터갱신일자", r"최종수정시점", r"^(updatedt|lastmodts)$")
    out, best = [], ""
    for r in rows:
        r = r + [""] * (len(head) - len(r))
        if st is not None and not clean(r[st]).startswith("영업"):
            continue
        ll = latlng(r[la], r[lo]) if la is not None and lo is not None else None
        nm = clean(r[ni]) if ni is not None else ""
        if not ll or not nm:
            continue
        a = clean(r[ra]) if ra is not None else ""
        p = P("large", nm, ll, clean(r[si]) if si is not None else "", a or (clean(r[ja]) if ja is not None else ""),
              {"area": clean(r[ai]) if ai is not None else ""})
        p.how = clean(r[ja]) if a and ja is not None else ""
        out.append(p)
        m = re.search(r"(20\d{2})-?(\d{2})-?(\d{2})", r[di] if di is not None else "")
        if m:
            best = max(best, "%s-%s-%s" % m.groups())
    ASOF["large"] = best
    EXTCOLS["large"] = ["area"]
    return out


def market_keys():
    if (RAW / "market_std.csv.gz").exists():
        return set()   # 표준데이터에 좌표가 있으면 상가 좌표를 빌리지 않는다
    head, rows = rows_of("market")
    if not head:
        return set()
    ks = set()
    for i in (find(head, r"^도로명주소$"), find(head, r"^지번주소$")):
        if i is not None:
            ks |= {addr_key(r[i]) for r in rows if i < len(r) and r[i]}
    return ks


# ───────── 묶기 ─────────
def short_addr(a, sgg):
    """주소에서 맨 앞의 시도·시군구 이름을 뗀 나머지(파일이 시군구별이라 겹치는 글자를 줄임). 이름이 다르게 적힌 주소는 그대로."""
    t = clean(a).split(" ")
    if not t or SIDO_ALIAS.get(t[0]) != sgg[:2] and not (t[0] in SIDO_ALIAS and sgg == "27720"):
        return clean(a)
    t = t[1:]
    for part in LAWD.name.get(sgg, ("", ""))[1].split(" "):
        if part and t and t[0] == part:
            t = t[1:]
    return " ".join(t) if t else clean(a)


def main(check=False):
    global LAWD
    LAWD = Lawd()
    want = market_keys()
    stores, grid, scnt, got = b_stores(want) if (RAW / "stores.csv.gz").exists() else ([], Grid(), Counter(), {})
    pts = []
    bus = b_bus()
    pts += b_subway()
    pts += b_rail(bus, grid)
    pts += b_airport()
    pts += b_school()
    pts += b_univ()
    pts += b_simple("library", "library", [r"^도서관명$", r"lbrrynm"], [r"도서관유형", r"lbrryse"])
    pts += b_simple("park", "park", [r"^공원명$", r"parknm"], [r"공원구분", r"parkse"], {"area": [r"^공원면적$", r"parkar"]})
    pts += b_simple("parking", "parking", [r"^주차장명$", r"prkplcenm"], [r"주차장구분", r"prkplcese"],
                    {"kind": [r"주차장유형", r"prkplcetype"], "lots": [r"주차구획수", r"prkcmprt"]})
    pts += b_market_std() or b_market(got)
    pts += b_large()
    pts += b_simple("museum", "museum", [r"^시설명$", r"fcltynm"], [r"박물관미술관구분", r"fcltytype"])
    for src, cat, np_, sp in EXTRA_STD:
        pts += b_simple(src, cat, np_, sp)
    pts += bus
    pts += b_hira("hira_hosp", "hosp")
    pts += b_hira("hira_pharm", "pharm")
    pts += stores
    # 시군구 정하기: 법정동코드 → 주소 → 격자(주변 상가가 속한 시군구)
    how = Counter()
    city = defaultdict(set)
    for c, (sn, gn) in LAWD.name.items():
        city[gn.split(" ")[0]].add(c)
        city[sn].add(c)
    for p in pts:
        if p.sgg:
            how["코드"] += 1
            continue
        if p.how.startswith("city:"):
            nm = p.how[5:]
            only = city.get(nm) or city.get(nm.replace("특별시", "").replace("광역시", "")) or None
            p.sgg = grid.find(p.lat, p.lng) or (grid.find(p.lat, p.lng, only, reach=60) if only else None)   # 도시명(자료 제공 도시)은 시 밖 정류장도 있어 멀 때만
            how["격자(도시명)"] += 1 if p.sgg else 0
        else:
            p.sgg = LAWD.addr(p.addr) or (LAWD.addr(p.how) if p.how else None)
            if p.sgg:
                how["주소"] += 1
            else:
                p.sgg = grid.find(p.lat, p.lng)
                how["격자"] += 1 if p.sgg else 0
        if not p.sgg:
            how["못 정함"] += 1
    # 주소의 시군구와 좌표가 크게 어긋나면(원자료 좌표 오류) 좌표 쪽 시군구로: 시군구별 상가 범위(1~99%) 밖 10km 이상
    box = sgg_boxes(stores)
    moved = 0
    for p in pts:
        b = box.get(p.sgg)
        if b and not (b[0] - 0.09 <= p.lat <= b[2] + 0.09 and b[1] - 0.11 <= p.lng <= b[3] + 0.11):
            g2 = grid.find(p.lat, p.lng, reach=8)
            if g2 and g2 != p.sgg:
                p.sgg = g2
                moved += 1
    how["좌표로 옮김"] = moved
    pts = [p for p in pts if p.sgg]
    return write(pts, stores, scnt, how, check)


def sgg_boxes(stores):
    by = defaultdict(lambda: ([], []))
    for p in stores:
        if p.sgg:
            by[p.sgg][0].append(p.lat)
            by[p.sgg][1].append(p.lng)
    out = {}
    for c, (la, lo) in by.items():
        if len(la) < 30:
            continue
        la.sort(); lo.sort()
        q = lambda a, f: a[min(len(a) - 1, int(len(a) * f))]
        out[c] = (q(la, 0.01), q(lo, 0.01), q(la, 0.99), q(lo, 0.99))
    return out


EXTRA_STD = []   # (원자료, 분류, 이름 열, 구분 열) — 후보 자료를 붙일 때


def rows_for(cat, ps, mode):
    cols = ["name", "lat", "lng", "sub", "addr"] + EXTCOLS.get(cat, [])
    if cat == "bus":
        cols = ["name", "lat", "lng"]
    out = []
    for p in ps:
        r = [p.name, p.lat, p.lng, p.sub, short_addr(p.addr, p.sgg) if (mode == "sgg" and cat in STRIP) else p.addr] + [p.ext.get(k, "") for k in EXTCOLS.get(cat, [])]
        r = r[:len(cols)]
        if mode == "all":
            r.append(p.sgg)
        out.append(r)
    out.sort(key=lambda r: (r[0], r[1], r[2], json.dumps(r[3:], ensure_ascii=False)))
    return cols + (["sgg"] if mode == "all" else []), out


def dedupe(ps):
    """이름·좌표·구분이 모두 같은 점(원자료 중복)은 하나만."""
    seen, out = set(), []
    for p in sorted(ps, key=lambda p: (p.name, p.lat, p.lng, p.sub, p.addr, p.sgg)):
        k = (p.name, p.lat, p.lng, p.sub)
        if k in seen:
            continue
        seen.add(k)
        out.append(p)
    return out


CATNOTE = {"airport": "한국공항공사 운영 14개 공항(인천국제공항은 인천국제공항공사 운영으로 이 자료에 없음)"}
STRIP = {"food", "cafe", "bar", "conv", "academy", "mart", "sport"}   # 시군구별 파일에서는 주소 앞의 시도·시군구 이름을 뺀다(README)


def dump(o):
    return json.dumps(o, ensure_ascii=False, separators=(",", ":"))


def write(pts, stores, scnt, how, check):
    bycat = defaultdict(list)
    for p in pts:
        bycat[p.cat].append(p)
    srcmap = {"subway": ["subway"], "rail": ["rail_kr", "rail_korail"], "large": ["large"], "airport": ["airport"], "univ": ["univ"], "school": ["school"], "library": ["library"], "park": ["park"], "parking": ["parking"], "market": ["market"],
              "museum": ["museum"], "bus": ["busstop"], "hosp": ["hira_hosp"], "pharm": ["hira_pharm"],
              "food": ["stores"], "cafe": ["stores"], "bar": ["stores"], "conv": ["stores"], "mart": ["stores"], "academy": ["stores"], "sport": ["stores"],
              "market": ["market_std"] if NOTE.get("market", {}).get("how") == "std" else ["market", "stores"]}
    for src, cat, _a, _b in EXTRA_STD:
        srcmap.setdefault(cat, []).append(src)
    files, cats, sggs = {}, {}, defaultdict(dict)
    for cat, name, grp in CATS:
        ps = dedupe(bycat.get(cat) or [])
        if not ps:
            continue
        bycat[cat] = ps
        si = src_info(srcmap.get(cat, [])) or ("", "", "")
        asof = max([ASOF.get(s, "") for s in srcmap.get(cat, [])] + [""]) or si[2]   # 자료 안의 기준일(표준데이터 데이터기준일자 등)이 먼저, 없으면 파일 이름·화면 수정일
        cols, allrows = rows_for(cat, ps, "all")
        mode = "all" if len(dump(allrows)) <= ALL_LIMIT else "sgg"
        if mode == "all":
            files["%s/all.json" % cat] = {"cat": cat, "cols": cols, "rows": allrows}
        by = defaultdict(list)
        for p in ps:
            by[p.sgg].append(p)
        for s, xs in sorted(by.items()):
            c2, rr = rows_for(cat, xs, mode)
            sggs[s][cat] = len(rr)
            if mode == "sgg":
                files["%s/%s.json" % (cat, s)] = {"cat": cat, "cols": c2, "rows": rr}
        cats[cat] = {"name": name, "group": grp, "src": si[0], "portal": si[1], "asof": asof, "files": mode,
                     "n": sum(sggs[s].get(cat, 0) for s in sggs)}
        if cat in CATNOTE:
            cats[cat]["note"] = CATNOTE[cat]
        if cat == "bus":   # 원자료에 정류장이 거의 없는 시군구(음식점 수의 5% 미만): 지도에서 '없음'으로 읽지 않게 적어 둔다
            food = Counter(p.sgg for p in bycat.get("food") or [])
            gaps = {g: sggs[g].get("bus", 0) for g in sorted(food) if food[g] >= 100 and sggs[g].get("bus", 0) < food[g] * 0.05}
            if gaps:
                cats[cat]["gaps"] = gaps
                cats[cat]["note"] = "원자료에 정류장이 거의 없는 시군구: " + "·".join(LAWD.full(g) for g in gaps)
        if mode == "sgg" and cat in STRIP:
            cats[cat]["addr"] = "short"   # 주소 앞의 시도·시군구 이름을 뺌(sgg.<코드>.n 을 앞에 붙이면 전체 주소)
    # 시군구 중심(상가 점의 가운데값, 없으면 모든 점)과 범위
    allp = defaultdict(lambda: ([], []))
    for p in (stores or pts):
        if p.sgg:
            allp[p.sgg][0].append(p.lat)
            allp[p.sgg][1].append(p.lng)
    rng = {}
    for p in pts:
        b = rng.get(p.sgg)
        rng[p.sgg] = [min(b[0], p.lat), min(b[1], p.lng), max(b[2], p.lat), max(b[3], p.lng)] if b else [p.lat, p.lng, p.lat, p.lng]
    sgg_out = {}
    for s in sorted(sggs):
        la, lo = allp.get(s, ([], []))
        if not la:
            la = [p.lat for p in pts if p.sgg == s]
            lo = [p.lng for p in pts if p.sgg == s]
        la, lo = sorted(la), sorted(lo)
        d = {"n": LAWD.full(s), "c": [round(la[len(la) // 2], 4), round(lo[len(lo) // 2], 4)], "b": [round(x, 4) for x in rng[s]]}
        d.update({k: v for k, v in sorted(sggs[s].items(), key=lambda kv: [c[0] for c in CATS].index(kv[0]))})
        sgg_out[s] = d
    index = {"built": "", "cats": cats, "sgg": sgg_out}
    # 쓰기(또는 점검: 디스크의 파일과 같은지)
    blobs = {k: dump(v) for k, v in files.items()}
    prev = {}
    try:
        prev = json.loads((OUT / "index.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    # 지난번보다 크게 줄어든 분류(받기 실패·형식 변경 의심)는 지난 파일을 그대로 둔다
    kept = []
    for cat, c in list(cats.items()):
        old = (prev.get("cats") or {}).get(cat)
        if old and old.get("n") and c["n"] < old["n"] * 0.7:
            kept.append([cat, old["n"], c["n"]])
    for cat in (prev.get("cats") or {}):   # 이번에 원자료를 받지 못한 분류도 지난 파일 그대로
        if cat not in cats and (OUT / cat).exists():
            kept.append([cat, prev["cats"][cat].get("n"), 0])
            sgg_out_missing = [s for s, v in (prev.get("sgg") or {}).items() if cat in v and s not in sgg_out]
            for s in sgg_out_missing:
                sgg_out[s] = {k: prev["sgg"][s][k] for k in ("n", "c", "b") if k in prev["sgg"][s]}
    for cat, _o, _n in kept:
        cats[cat] = prev["cats"][cat]
        blobs = {k: v for k, v in blobs.items() if not k.startswith(cat + "/")}
        for s, d in sgg_out.items():
            d.pop(cat, None)
            if cat in (prev.get("sgg") or {}).get(s, {}):
                d[cat] = prev["sgg"][s][cat]
    order = [c[0] for c in CATS]
    index["cats"] = {k: cats[k] for k in sorted(cats, key=lambda k: order.index(k) if k in order else 99)}
    index["sgg"] = {s: {k: v for k, v in sorted(d.items(), key=lambda kv: (kv[0] not in ("n", "c", "b"), order.index(kv[0]) if kv[0] in order else -1))} for s, d in sorted(sgg_out.items())}
    body = dump({"cats": index["cats"], "sgg": index["sgg"]})
    index["built"] = prev.get("built", "") if prev and dump({"cats": prev.get("cats"), "sgg": prev.get("sgg")}) == body else datetime.now(timezone.utc).isoformat()[:19] + "Z"
    blobs["index.json"] = json.dumps(index, ensure_ascii=False, separators=(",", ":"))
    tables = {cat: csv_of(cat, [p for p in bycat[cat]]) for cat in cats if cat not in [k[0] for k in kept]}
    stat = {"points": {c: cats[c].get("n") for c in cats}, "sgg": len(sgg_out), "files": len(blobs), "bytes": sum(len(v.encode()) for v in blobs.values()),
            "max_file": max(((len(v.encode()), k) for k, v in blobs.items()), default=(0, "")), "how": dict(how), "stores": dict(scnt), "kept_old": kept}
    if check:
        return blobs, tables, stat
    for cat in cats:
        if cat in [k[0] for k in kept]:
            continue
        d = OUT / cat
        if d.exists():
            shutil.rmtree(d)
    OUT.mkdir(parents=True, exist_ok=True)
    for k, v in blobs.items():
        p = OUT / k
        p.parent.mkdir(parents=True, exist_ok=True)
        if k == "index.json":
            p.write_text(v, encoding="utf-8")
        else:  # 분류별 파일은 gzip(…/x.json.gz) — 사이트 용량(1GB 한도) 절약, 화면에서 풀어 씀
            gzjson.write(p, v)
    DL.mkdir(parents=True, exist_ok=True)
    for cat, (head, rows) in tables.items():
        with io.TextIOWrapper(gzip.GzipFile(DL / (cat + ".csv.gz"), "wb", compresslevel=9, mtime=0), encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(head)
            w.writerows(rows)
    (OUT / "README.md").write_text(readme(cats, stat), encoding="utf-8")
    print(json.dumps(stat, ensure_ascii=False, indent=1))
    return blobs, tables, stat


def csv_of(cat, ps):
    ext = EXTCOLS.get(cat, [])
    lab = {"line": "노선", "level": "학교급", "est": "설립형태", "docs": "의사 수", "kind": "유형", "lots": "주차구획 수", "grade": "역등급", "stops": "열차 정차",
           "campus": "본분교", "shops": "점포 수", "cycle": "개설주기", "area": "면적(㎡)"}
    if cat == "large":
        lab = dict(lab, area="매장면적(㎡)")
    head = ["이름", "위도", "경도", "구분", "주소"] + [lab.get(k, k) for k in ext] + ["시군구코드", "시도", "시군구"]
    rows = []
    for p in ps:
        sn, gn = LAWD.name.get(p.sgg, ("", ""))
        rows.append([p.name, p.lat, p.lng, p.sub, p.addr] + [p.ext.get(k, "") for k in ext] + [p.sgg, sn, gn])
    rows.sort(key=lambda r: (r[-3], r[0], r[1], r[2]))
    return head, rows


def readme(cats, stat):
    L = ["# data/poi — 생활 인프라 위치 자료", "",
         "부동산 지도(land/)의 시설 겹쳐 보기와 '주변' 탭이 읽는 자료입니다. 공공데이터포털의 파일·표준데이터만 씁니다(카카오·네이버 검색 결과는 저장하지 않음).",
         "`tools/poi/build.py`가 `data/raw/place/poi/`(GitHub 작업에서 받은 원자료)로 만들고, `.github/workflows/poi.yml`이 매월 다시 받아 올립니다.", "",
         "## 파일", "",
         "- `index.json` — `{\"built\": 시각, \"cats\": {분류: {name, group, src, portal, asof, files, n, addr?, note?, gaps?}}, \"sgg\": {시군구코드: {n, c, b, 분류: 개수}}}`",
         "  - `group`: 교통·교육·생활·의료·공공 / `files`: `all`(전국 한 파일) 또는 `sgg`(시군구별 파일) / `n`: 전국 점 수 / `note`: 자료 범위에 대한 짧은 설명(있는 분류만) / `gaps`: 원자료에 점이 거의 없는 시군구와 그 점 수(버스정류장)",
         "  - `sgg` 의 열쇠는 법정동코드 앞 5자리(실거래가 LAWD_CD 와 같음, 일반구가 있는 시는 구 단위). `n` 시도·시군구 이름, `c` 중심점 [위도, 경도](상가 점의 가운데값), `b` 범위 [남, 서, 북, 동]",
         "- `<분류>/all.json` 또는 `<분류>/<시군구코드>.json` — `{\"cat\", \"cols\", \"rows\"}`. `rows` 는 `cols` 순서의 배열, 위도·경도는 WGS84 소수 다섯째 자리",
         "  - 기본 열 `name, lat, lng, sub(구분), addr(주소)`. 버스정류장은 `name, lat, lng` 만",
         "  - 상가(상권)정보에서 온 분류(음식점·카페·주점·편의점·슈퍼마켓·학원·체육시설)의 시군구별 파일은 주소 앞의 시도·시군구 이름을 뺐습니다(`index.json` 의 `cats.<분류>.addr` 가 `short`. `sgg.<코드>.n` 을 앞에 붙이면 전체 주소)",
         "  - `sub`: 지하철·도시철도역과 철도역은 노선(·로 이음), 학교는 학교급, 대학교는 학제, 병원·의원은 종별, 도서관·공원·박물관·전통시장은 유형, 상가는 업종 소분류. 전국 한 파일(`all.json`)에는 끝에 `sgg`(시군구코드) 열을 붙임",
         "  - 덧붙인 열: 학교 `level`(초·중·고·특수·각종)·`est`(설립형태), 대학교 `est`(설립)·`campus`(본분교), "
         "병원·의원 `docs`(의사 수), 공원 `area`(면적 ㎡), 주차장 `kind`(노상·노외·부설)·`lots`(주차구획 수), 전통시장 `shops`(점포 수)·`cycle`(개설주기). 원자료에 값이 없으면 빈 글",
         "- `../raw/poi/<분류>.csv.gz` — 같은 점을 표로(자료 출처 화면의 원자료 내려받기, 시군구 이름 포함)", "",
         "## 분류와 원자료", "", "| 분류 | 이름 | 묶음 | 점 수 | 파일 | 기준일 | 원자료 |", "|---|---|---|---:|---|---|---|"]
    for k, c in cats.items():
        L.append("| `%s` | %s | %s | %s | %s | %s | [%s](%s) |" % (k, c["name"], c["group"], format(c.get("n") or 0, ","), c["files"], c.get("asof") or "", c.get("src") or "", c.get("portal") or ""))
    L += ["", "## 만드는 규칙", "",
          "- 시군구: 원자료의 법정동코드(상가정보) → 주소 글(시도·시군구 이름) → 주소가 없거나 모호하면(버스정류장, 2024년 구가 다시 생긴 부천시처럼 옛 주소) 둘레 200m 칸에 있는 상가가 가장 많이 속한 시군구. 군위군은 대구(27720), 강원·전북은 특별자치도 코드(51·52), 광주·전남은 전남광주통합특별시 코드(12)로(국토교통부 전국 법정동 자료 기준).",
          "- 주소의 시군구와 좌표가 10km 넘게 어긋나면 좌표가 있는 쪽 시군구로 옮깁니다. 우리나라 밖 좌표는 뺍니다.",
          "- 지하철·도시철도역: 전국도시철도역사정보표준데이터(국가철도공단이 전국 도시철도 운영기관 자료를 모아 레일포털에 올리는 파일). 노선마다 따로 있는 같은 이름의 역을 1km 안끼리 하나로 묶고 노선을 ·로 잇습니다(좌표는 노선별 좌표의 평균).",
          "- 대형마트·백화점: 행정안전부 「생활_대규모점포」(지방자치단체 대규모점포 인허가 자료를 전국으로 모은 것)에서 영업 중인 곳만. 원자료 좌표(보정계수 없는 Bessel 중부원점TM, EPSG:5174)를 받을 때 WGS84 위도·경도로 바꿉니다(pyproj, 7변수 좌표 변환).",
          "- 초·중·고등학교: 운영상태가 '운영'인 학교만. 버스정류장: 이름·자리(약 10m)가 같은 중복은 하나만. 원자료에 정류장이 거의 없는 시군구(정류장 수가 음식점 수의 5% 미만)는 `index.json` 의 `cats.bus.gaps` 에 적습니다(지도에서 '주변에 없음'으로 읽지 않게).",
          "- 상가(상권)정보 업종(상권업종 대·중·소분류) → 분류: 음식 중 비알코올(카페) → 카페, 음식 중 주점 → 주점, 그 밖의 음식 → 음식점, 소분류 편의점 → 편의점, 슈퍼마켓 → 슈퍼마켓, "
          "입시·교과·외국어·음악·미술·컴퓨터·태권도/무술·전문자격/고시·기타 기술/직업 훈련·운전 학원 → 학원, 헬스장·수영장·골프 연습장·테니스장·탁구장·볼링장·종합 스포츠시설·스쿼시/라켓볼장·기타 스포츠시설·요가/필라테스 → 체육시설. "
          "약국·병원·의원은 건강보험심사평가원 자료를 씁니다.",
          "- 철도역: 국가철도공단 「철도역 정보」(주소·관련노선)와 한국철도공사 「역 위치 정보」를 역 이름으로 맞춥니다(한국철도공사 자료에만 있는 역은 더함). "
          "두 자료의 좌표가 다르면(한쪽 좌표가 0이거나 옛 역사 자리, 소수 둘째 자리까지만 적힌 좌표 등) 국토교통부 「전국 버스정류장 위치정보」에서 '역 이름+역'으로 시작하는 정류장에 더 가까운 쪽을 쓰고, "
          "그런 정류장이 없으면 소수 넷째 자리 이상으로 적혀 있고 주소의 시군구 안에 있는 좌표를 씁니다. 노선은 괄호(고속 등)를 뗀 이름을 ·로 잇습니다.",
          "- 공항: 한국공항공사가 운영하는 14개 공항입니다. 인천국제공항(인천국제공항공사 운영)은 이 자료에 없어 싣지 않았습니다.",
          "- 대학교: 교육부 「대학교 주소기반 좌표정보」에서 학교구분이 대학·전문대학·대학원대학이고 폐교가 아닌 곳(캠퍼스별 한 점). 대학 안의 대학원(학교구분 '대학원')은 같은 자리에 겹쳐 빼고, 사이버대학·원격대학도 뺍니다. 구분은 학제(대학교·전문대학·교육대학 등).",
          "- 표준데이터(초·중·고등학교, 도서관, 도시공원, 주차장, 박물관·미술관, 전통시장)는 자료 화면의 전국 통합 자료(제공기관별 파일을 합친 것)를 받습니다. 출처의 기관은 원자료의 제공기관명 열로 적습니다.",
          "- 전통시장: 전국전통시장표준데이터의 위도·경도를 씁니다. 이 자료를 받지 못한 달에는 소상공인시장진흥공단 「전통시장현황」(좌표 없음)의 도로명주소(없으면 지번주소)가 같은 상가(상권)정보 점들의 좌표 가운데값을 시장 자리로 씁니다.",
          "- 대표자·전화번호·사업자번호 같은 열은 받을 때 뺍니다. 상호는 공개된 상가 목록 그대로입니다.",
          "- 지난번보다 점 수가 30% 넘게 줄어든 분류는 받기 실패로 보고 지난 파일을 그대로 둡니다.", "",
          "## 지금 자료", "", "- 시군구 %d곳, 파일 %d개, 모두 %.1fMB(가장 큰 파일 %s, %.1fMB)" % (stat["sgg"], stat["files"], stat["bytes"] / 1048576, stat["max_file"][1], stat["max_file"][0] / 1048576), ""]
    if "large" not in cats:
        L += ["## 아직 싣지 못한 자료", "",
              "- 대형마트·백화점(대규모점포): 행정안전부 「생활_대규모점포 조회서비스」(공공데이터포털 오픈API 15154948, 자동승인)에 인증키 활용신청이 되면 다음 갱신부터 받습니다. "
              "같은 자료의 파일(15045013)은 지방행정 인허가 자료 누리집(file.localdata.go.kr)에서 내려받게 되어 있는데, GitHub 작업 환경에서는 접속이 막혀(403) 받지 못합니다.", ""]
    L = [x for x in L if not (x.startswith("- 대형마트·백화점: ") and "large" not in cats)]
    return "\n".join(L) + "\n"


def run_check():
    """만든 파일 점검(작업 기록에 찍고 data/poi/check.json 으로)."""
    errs, warn = [], []
    idx = json.loads((OUT / "index.json").read_text(encoding="utf-8"))
    files = [p for p in list(OUT.rglob("*.json")) + list(OUT.rglob("*.json.gz")) if p.name not in ("check.json", "verify.json")]
    total = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file() and p.name != "check.json")
    big = max(files, key=lambda p: p.stat().st_size)
    if total > MAX_TOTAL:
        errs.append("전체 %.1fMB > 150MB" % (total / 1048576))
    if len(files) > MAX_FILES:
        errs.append("파일 %d개 > 5000" % len(files))
    if big.stat().st_size > MAX_FILE:
        errs.append("%s %.1fMB > 12MB" % (big, big.stat().st_size / 1048576))
    seen = Counter()
    for p in files:
        if p.name == "index.json":
            continue
        d = json.loads(gzjson.read_text(p))
        cat = p.parent.name
        c = {k: i for i, k in enumerate(d["cols"])}
        for r in d["rows"]:
            if not (KR[0] <= r[c["lat"]] <= KR[1] and KR[2] <= r[c["lng"]] <= KR[3]):
                errs.append("좌표 범위 밖 %s %s" % (p, r[:3]))
            if not r[c["name"]]:
                errs.append("이름 없음 %s" % p)
        base = p.name[:-8] if p.name.endswith(".json.gz") else p.name[:-5]  # 압축 파일(48730.json.gz)도 시군구 코드로 읽음
        if base == "all":
            seen[cat] += len(d["rows"])
        else:
            n = idx["sgg"].get(base, {}).get(cat)
            if n != len(d["rows"]):
                errs.append("개수 다름 %s 색인 %s 파일 %d" % (p, n, len(d["rows"])))
            seen[cat] += len(d["rows"])
    for cat, ci in idx["cats"].items():
        s = sum(v.get(cat, 0) for v in idx["sgg"].values())
        if s != ci.get("n") or seen[cat] != s:
            errs.append("전국 합계 다름 %s 색인 %s 시군구 합 %s 파일 %s" % (cat, ci.get("n"), s, seen[cat]))
        if ci["files"] == "sgg":
            for g, v in idx["sgg"].items():
                if v.get(cat) and not ((OUT / cat / (g + ".json")).exists() or (OUT / cat / (g + ".json.gz")).exists()):
                    errs.append("파일 없음 %s/%s" % (cat, g))
    # 다시 만들어 같은지(같은 원자료면 같은 파일)
    blobs, _t, st = main(check=True)
    for k, v in blobs.items():
        p = OUT / k
        if k == "index.json":
            a, b = json.loads(v), json.loads(p.read_text(encoding="utf-8"))
            a.pop("built"); b.pop("built")
            if a != b:
                errs.append("다시 만든 index.json 이 다름")
        elif not (p.exists() or gzjson.gz_path(p).exists()) or gzjson.read_text(p) != v:  # 분류별 파일은 압축본(.json.gz)과 대조
            errs.append("다시 만든 파일이 다름 %s" % k)
    # 이름 있는 곳 좌표 확인(원자료 행과 지도 파일의 점이 같은 자리인지, 시군구가 맞는지)
    spots = [("subway", "강남역", "11680"), ("subway", "동대구역", "27140"), ("subway", "서울역", "11140"), ("subway", "부산역", "26170"),
             ("rail", "포항역", "47113"), ("rail", "동대구역", "27140"), ("rail", "구미역", "47190"), ("school", "구미초등학교", "47190"),
             ("school", "포항제철고등학교", "47111"), ("hosp", "경북대학교병원", "27110"), ("library", "국립중앙도서관", "11650"), ("park", "어린이대공원", None)]
    found = []
    for cat, nm, want in spots:
        ci = idx["cats"].get(cat)
        if not ci:
            continue
        hits = []
        paths = [OUT / cat / "all.json"] if ci["files"] == "all" else ([OUT / cat / (want + ".json")] if want else [])
        for p in paths:
            if not p.exists():
                continue
            d = json.loads(p.read_text(encoding="utf-8"))
            c = {k: i for i, k in enumerate(d["cols"])}
            hits += [r for r in d["rows"] if r[c["name"]] == nm or r[c["name"]].replace(" ", "") == nm]
        ok = bool(hits) and (want is None or ci["files"] == "sgg" or any(h[-1] == want for h in hits))
        found.append({"cat": cat, "name": nm, "want_sgg": want, "ok": ok, "hits": hits[:3]})
        if cat in idx["cats"] and not ok:
            warn.append("이름 있는 곳 확인 안 됨: %s %s" % (cat, nm))
    out = {"errors": errs[:200], "warn": warn, "total_mb": round(total / 1048576, 2), "files": len(files), "max": [str(big.relative_to(OUT)), round(big.stat().st_size / 1048576, 2)],
           "stat": st, "spots": found}
    (OUT / "check.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("CHECK", json.dumps({k: v for k, v in out.items() if k != "stat"}, ensure_ascii=False)[:6000])
    if errs:
        print("점검 오류 %d건" % len(errs))
        sys.exit(1)


if __name__ == "__main__":
    if "--check" in sys.argv:
        run_check()
    else:
        main()
