"""상장기업 등록공장 목록 만들기(전국) → data/market/fac.json

1) 한국산업단지공단 「전국등록공장현황」(data/factory/factory_addr_2025.csv.gz, 법인만)에서
   상장사 법인명(전자공시 상장기업 개황·금융위원회 기업기본정보)과 회사명이 같은 공장을 찾는다.
2) 같은 이름의 다른 회사를 걸러내기 위해 공장마다 아래 둘 중 하나를 만족할 때만 남긴다.
   - 공시 확인: 그 회사 최근 사업보고서(I. 회사의 개요·II. 사업의 내용)에 공장 소재 시군구 이름이 나온다(data/dart/sites.json)
   - 본사 소재: 공장이 회사 본사(전자공시 기업개황)와 같은 시군구에 있다
3) 좌표는 data/market/fac_geo.json(카카오 지도 주소 검색, 주소 → [위도, 경도])에서 가져온다.
   좌표가 없는 주소는 data/market/fac_todo.json 에 모아 둔다(지도 화면에서 주소 검색으로 채움).
실행: python3 scripts/build_fac.py [cand|build]
  cand  : 검증 후보(data/market/fac_cand.json)만 다시 만든다
  build : 판정·좌표를 합쳐 fac.json, fac_todo.json, 검수 기록(data/factory/listed_factory_review.csv)을 만든다
"""
import collections
import csv
import gzip
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
M = ROOT / "data" / "market"
FORM = re.compile(r"주식회사|\(주\)|㈜|\(유\)|유한회사|\(株\)|\(주 \)|\( 주\)|\s|·|\.|,")
CITY = {"서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천", "광주광역시": "광주", "대전광역시": "대전", "울산광역시": "울산"}
METRO = {"서울특별시", "부산광역시", "대구광역시", "인천광역시", "광주광역시", "대전광역시", "울산광역시", "세종특별자치시"}
AMB = {"중구", "동구", "서구", "남구", "북구", "강서구"}
SIDO_NM = {"서울특별시": "11", "부산광역시": "21", "대구광역시": "22", "인천광역시": "23", "광주광역시": "24", "대전광역시": "25", "울산광역시": "26",
           "세종특별자치시": "29", "경기도": "31", "강원특별자치도": "32", "충청북도": "33", "충청남도": "34", "전북특별자치도": "35", "전라남도": "36",
           "경상북도": "37", "경상남도": "38", "제주특별자치도": "39"}


def norm(s):
    return FORM.sub("", s).upper()


CORP = r"(?:\(주\)|주식회사|㈜|\(주 \)|\( 주\))"
SFX = r"(?:제?\s*\d+\s*)?[가-힣A-Za-z0-9]{0,10}(?:공장|사업장|사업소|캠퍼스|지점|사업부|연구소|센터|본부|플랜트|단지)(?:\s*\d+)?"


def bases(nm):
    """등록공장 회사명에서 법인명을 꺼낸다. '삼성전자(주)제1공장', '(주)바이오시네틱스 제1공장', '삼성전자(주) 온양사업장'처럼
    법인 표시 뒤(또는 띄어쓴 뒤)에 붙은 공장·사업장 이름은 떼어 본다."""
    out = [norm(nm)]
    m = re.match(r"^\s*(.+?)\s*" + CORP + r"\s*(" + SFX + r")\s*$", nm)
    if m:
        out.append(norm(m.group(1)))
    m = re.match(r"^\s*" + CORP + r"\s*(\S+)\s+(" + SFX + r")\s*$", nm)
    if m:
        out.append(norm(m.group(1)))
    return [x for i, x in enumerate(out) if x and x not in out[:i]]


def road(ad):
    for t in ad.split()[2:5]:
        m = re.match(r"^([가-힣0-9]+?(?:로|길))(\d.*)?$", t)
        if m and not re.match(r"^\d", m.group(1)):
            return re.sub(r"\d+번?길$", "", m.group(1)) or m.group(1)
    return ""


def kw(sd, sg, ad):
    if sd == "세종특별자치시":
        return "세종"
    if sd in METRO:
        return (road(ad) or sg) if sg in AMB else sg
    s = re.sub(r"(시|군)$", "", sg)
    return s if len(s) >= 2 else sg


def clean_addr(a):
    a = re.sub(r"\(총\s*\d+\s*필지\)", "", a); a = re.sub(r"외\s*\d*\s*필지", "", a)
    return re.sub(r"\s+", " ", re.sub(r"\s+외\s*$", "", a.strip())).strip(" ,")


def geo_key(a):
    """좌표 검색용 주소: 괄호·건물명·층수 앞까지."""
    a = clean_addr(a)
    b = re.split(r"[,(]", a)[0].strip()
    return re.sub(r"번지$", "", re.sub(r"\s+외$", "", b)).strip()


def prod(p):
    xs = []
    for x in re.split(r",\s*", p):
        x = x.strip(" .-")
        if x and x not in xs:
            xs.append(x)
    return ", ".join(xs)[:70].rstrip(" ,")


def load():
    st = json.loads((M / "stocks.json").read_text(encoding="utf-8")); C = {c: i for i, c in enumerate(st["cols"])}
    rows = {r[C["종목코드"]]: r for r in st["rows"]}
    raw = json.loads((M / "hq_raw.json").read_text(encoding="utf-8")); fin = json.loads((M / "fin.json").read_text(encoding="utf-8"))
    listed = {x["종목코드"]: x for x in csv.DictReader(open(ROOT / "data/dart/listed.csv", encoding="utf-8"))}
    names = collections.defaultdict(set)
    for c, x in listed.items():
        if c in rows:
            names[norm(x["회사명"])].add(c)
    for c in rows:
        nm = (raw.get(fin["code2crno"].get(c)) or {}).get("nm")
        if nm:
            names[norm(nm)].add(c)
    by = collections.defaultdict(list)
    for c in rows:
        by[fin["code2crno"].get(c, c)].append(c)
    common = lambda c: sorted(by[fin["code2crno"].get(c, c)], key=lambda x: (x[-1] != "0", x))[0]
    F = list(csv.reader(gzip.open(ROOT / "data/factory/factory_addr_2025.csv.gz", "rt", encoding="utf-8")))[1:]
    M_ = []
    for nm, dj, pr, ad in F:
        t = ad.split()
        cs = []
        for b in bases(nm):
            cs += [c for c in names.get(b, ()) if c not in cs]
        for c in cs:
            M_.append({"code": c, "cm": common(c), "sd": t[0] if t else "", "sg": t[1] if len(t) > 1 else "", "dj": dj, "pr": pr, "ad": ad})
    for m in M_:
        m["kw"] = kw(m["sd"], m["sg"], m["ad"]) if m["sd"] in SIDO_NM else ""
        r = road(m["ad"]); m["rd"] = r if len(r) >= 3 else ""
    return st, C, rows, listed, M_


def cand():
    st, C, rows, listed, M_ = load()
    firm, rds = collections.OrderedDict(), collections.defaultdict(set)
    for m in M_:
        if m["kw"]:
            firm.setdefault(m["cm"], set()).add(m["kw"])
        if m["rd"]:
            firm.setdefault(m["cm"], set()); rds[m["cm"]].add(m["rd"])
        if m["sd"] in CITY:
            firm.setdefault(m["cm"], set()); rds[m["cm"]].add("@" + CITY[m["sd"]])
    out = [[c, re.sub(r"\(주\)|주식회사|㈜", "", (listed.get(c) or {}).get("회사명") or rows[c][C["종목명"]]).strip(), sorted(v), sorted(rds[c] - v)] for c, v in firm.items()]
    (M / "fac_cand.json").write_text(json.dumps({"built": "2026-12-05", "firms": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("후보 회사", len(out), "확인할 지명", sum(len(x[2]) for x in out))


def build():
    st, C, rows, listed, M_ = load()
    sites = json.loads((ROOT / "data/dart/sites.json").read_text(encoding="utf-8"))
    mp = ROOT / "data/factory/manual_accept_dg.json"
    man = set(json.loads(mp.read_text(encoding="utf-8"))["k"]) if mp.exists() else set()
    gp = M / "fac_geo.json"
    geo = json.loads(gp.read_text(encoding="utf-8")).get("g", {}) if gp.exists() else {}
    keep, rev, todo = [], [], {}
    seen = set()
    for m in M_:
        c, cm = m["code"], m["cm"]
        hq_sd = str((listed.get(cm) or {}).get("시도") or rows[cm][C["본사 시도 코드"]] or "")
        hq_sg = (listed.get(cm) or {}).get("시군구") or rows[cm][C["본사 시군구"]] or ""
        s = sites.get(cm, {})
        cx, ht = s.get("ctx", {}), s.get("hit", {})
        dart = (bool(m["kw"]) and cx.get(m["kw"], 0) > 0) or (bool(m["rd"]) and ht.get(m["rd"], 0) > 0) or (m["sd"] in CITY and cx.get("@" + CITY[m["sd"]], 0) > 0)
        home = SIDO_NM.get(m["sd"]) == str(rows[cm][C["본사 시도 코드"]] or "") and bool(m["sg"]) and (m["sg"].startswith(rows[cm][C["본사 시군구"]] or "#") or (rows[cm][C["본사 시군구"]] or "#").startswith(m["sg"]))
        ad = clean_addr(m["ad"])
        lease = bool(re.fullmatch(r"\s*(임대|임대업)\s*", m["pr"] or ""))
        why = "" if lease else "공시 확인" if dart else "직접 검수" if (c + "|" + ad) in man or (cm + "|" + ad) in man else "본사 소재" if home else ""
        rev.append([c, rows[c][C["종목명"]], m["sd"], m["sg"], m["dj"], prod(m["pr"]), ad, why or "제외",
                    ("사업보고서 없음" if not s.get("rcp") else "") if not why else ""])
        if not why or c != cm:
            continue
        k = (c, ad)
        if k in seen:
            continue
        seen.add(k)
        g = geo.get(geo_key(m["ad"]))
        if not g:
            todo[geo_key(m["ad"])] = m["sg"]
            continue
        keep.append([c, g[0], g[1], m["sd"], m["sg"], m["dj"], prod(m["pr"]), ad, {"공시 확인": 1, "본사 소재": 2, "직접 검수": 3}[why]])
    meta = {"built": "2026-12-05", "base": "2025-12-31", "scope": "전국", "n": len(keep), "firms": len({k[0] for k in keep}),
            "src": "한국산업단지공단 「전국등록공장현황」(공공데이터포털 15105482, 2025.12.31 기준) 공장주소 · 좌표: 카카오 지도 주소 검색 · 검증: 금융감독원 전자공시 사업보고서(Open DART)",
            "method": "상장사 법인명과 등록공장 회사명이 같은 공장 중, 사업보고서(회사의 개요·사업의 내용)에 공장 소재 시군구가 공장·사업장 등과 함께 나오거나 공장 도로명이 나오는 공장(공시 확인), 본사와 같은 시군구에 있는 공장(본사 소재), 대구·경북에서 생산품과 회사 사업을 하나씩 대조해 채택한 공장(직접 검수)만 남김. 생산품이 '임대'뿐인 공장은 제외",
            "cols": ["종목코드", "위도", "경도", "시도", "시군구", "산업단지", "생산품", "공장주소", "근거(1 공시 확인, 2 본사 소재, 3 직접 검수)"]}
    (M / "fac.json").write_text(json.dumps({"meta": meta, "f": keep}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (M / "fac_todo.json").write_text(json.dumps({"n": len(todo), "a": sorted(todo)}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    with open(ROOT / "data/factory/listed_factory_review.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f); w.writerow(["종목코드", "종목명", "시도", "시군구", "산업단지", "생산품", "공장주소", "판정", "비고"]); w.writerows(rev)
    cnt = collections.Counter(r[7] for r in rev)
    print("후보", len(rev), dict(cnt), "지도", len(keep), "좌표 필요", len(todo))


if __name__ == "__main__":
    {"cand": cand, "build": build}[sys.argv[1] if len(sys.argv) > 1 else "build"]()
