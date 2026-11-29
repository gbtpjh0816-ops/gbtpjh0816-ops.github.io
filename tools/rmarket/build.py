"""부동산 경기지표 화면 자료 만들기 → data/rmarket/

실행: python3 tools/rmarket/build.py (표준 라이브러리만)
입력
- data/raw/rmarket/kosis_<표>_<주기>.csv.gz   국가통계포털 원자료(tools/rmarket/fetch.py, 한 줄에 값 하나)
- data/raw/rmarket/kosis_<표>_<주기>_meta.json 분류표(지역·유형 코드와 이름, 위 분류 코드), 수록 기간, 표 이름
- data/raw/rmarket/ecos.json                  한국은행 경제통계시스템 계열(주택담보대출 금리·잔액, 주택가격전망CSI)
- tools/rmarket/tables.json                   어떤 표의 어떤 항목을 화면 계열로 쓰는지(SETS)
출력
- data/rmarket/<분야>.json       전국·17개 시도 계열(가격·지가·거래·공급·상업용·금융)
- data/rmarket/<분야>_sgg.json   시군구(공표하는 표만) 계열과 이름
- data/raw/rmarket/ecos_long.csv.gz  한국은행 계열을 한 줄에 값 하나로 푼 내려받기용 표
같은 원자료면 같은 파일이 나온다(정렬 고정, 만든 날 대신 원자료의 마지막 시점을 적는다).
"""
import csv
import gzip
import io
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw" / "rmarket"
OUT = ROOT / "data" / "rmarket"
CFG = json.loads((ROOT / "tools" / "rmarket" / "tables.json").read_text(encoding="utf-8"))

# 시도: 사이트 지역 번호 ← 국가통계포털 분류 이름(줄임·옛 이름 포함)
SIDO = [("11", "서울", ["서울", "서울특별시", "서울시"]), ("21", "부산", ["부산", "부산광역시", "부산시"]), ("22", "대구", ["대구", "대구광역시", "대구시"]),
        ("23", "인천", ["인천", "인천광역시", "인천시"]), ("24", "광주", ["광주", "광주광역시", "광주시"]), ("25", "대전", ["대전", "대전광역시", "대전시"]),
        ("26", "울산", ["울산", "울산광역시", "울산시"]), ("29", "세종", ["세종", "세종특별자치시", "세종시"]), ("31", "경기", ["경기", "경기도"]),
        ("32", "강원", ["강원", "강원도", "강원특별자치도"]), ("33", "충북", ["충북", "충청북도"]), ("34", "충남", ["충남", "충청남도"]),
        ("35", "전북", ["전북", "전라북도", "전북특별자치도"]), ("36", "전남", ["전남", "전라남도"]), ("37", "경북", ["경북", "경상북도"]),
        ("38", "경남", ["경남", "경상남도"]), ("39", "제주", ["제주", "제주도", "제주특별자치도"])]
SIDO_OF = {n: c for c, _s, ns in SIDO for n in ns}
NAT = {"전국", "전국계", "전국합계", "계", "합계", "총계"}
JG = {"전남광주통합특별시", "전남광주"}  # 2026년 7월 출범(통합 뒤 값은 '19'로 둔다)


def clean(s):
    return re.sub(r"\s+", " ", (s or "").replace("　", " ")).strip()


def read_kosis(key):
    """(행 목록, 분류표) — 행: dict(PRD_DE, ITM_ID, ITM_NM, UNIT_NM, DT, C1.., C1_NM..)."""
    p = RAW / ("kosis_%s.csv.gz" % key)
    mp = RAW / ("kosis_%s_meta.json" % key)
    if not p.exists() or not mp.exists():
        return None, None
    meta = json.loads(mp.read_text(encoding="utf-8"))
    with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    return rows, meta


def tidx(prd, p):
    """국가통계포털 시점 → 화면 시점(월 'YYYYMM', 분기는 분기 끝 달)."""
    p = str(p)
    if prd == "M":
        return p[:6]
    if prd == "Q":
        return "%s%02d" % (p[:4], int(p[4:6]) * 3)
    if prd == "H":
        return "%s%02d" % (p[:4], int(p[4:6]) * 6)
    return p[:4] + "12"


def mi(t):
    return int(t[:4]) * 12 + int(t[4:6]) - 1


def tof(m):
    return "%d%02d" % (m // 12, m % 12 + 1)


def num(x):
    x = (x or "").replace(",", "").strip()
    if x in ("", "-", "…", "x", "X", "*"):
        return None
    try:
        return float(x)
    except ValueError:
        return None


def region_tree(meta, obj):
    """분류(obj)의 항목 → {코드: (사이트 지역 번호 또는 None, 화면 이름, 시도 번호, 수준)}.
    수준 0 전국, 1 시도, 2 시군구(시도 아래 모든 단계), 9 권역 등(화면 선택에는 쓰지 않음)."""
    its = [(i[1], clean(i[2]), i[3]) for i in meta["items"] if i[0] == obj]
    up = {c: u for c, _n, u in its}
    nm = {c: n for c, n, _u in its}
    out = {}
    for c, n, u in its:
        if n in NAT and (not u or u not in nm):
            out[c] = ("00", "전국", None, 0)
        elif n in SIDO_OF:
            out[c] = (SIDO_OF[n], dict((x[0], x[1]) for x in SIDO)[SIDO_OF[n]], SIDO_OF[n], 1)
        elif n in JG:
            out[c] = ("19", "전남광주(통합)", "19", 1)
    for c, n, u in its:
        if c in out:
            continue
        chain, x, g = [], u, 0
        while x and x in nm and g < 8:
            chain.append(x)
            x = up.get(x)
            g += 1
        sd = next((out[a][2] for a in chain if a in out and out[a][3] == 1), None)
        if sd:
            # 시 아래 구는 '포항시 남구'처럼 시 이름을 붙인다
            par = nm.get(u, "")
            show = n if (not par or par in SIDO_OF or u in out and out[u][3] == 1 or n.startswith(par.split()[0])) else par + " " + n
            out[c] = (None, show, sd, 2)
        else:
            out[c] = (None, n, None, 9)
    return out
