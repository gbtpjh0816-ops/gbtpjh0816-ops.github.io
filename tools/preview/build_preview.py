"""입지·산업단지 정보(place/, 카카오 지도)가 읽는 자료 만들기 → place/data.json

- 산업단지: data/region/cx/index.json(등록공장 기준 단지별 공장 수·주요 생산품) + 산업단지공단 분기 통계(data/raw/kicox_complex.csv.gz) 최근 분기
- 공장 분포: data/factory/factories.csv.gz 를 시군별로 센 값(회사명은 쓰지 않음)
- 산업연관: 한국은행 「2020년 지역산업연관표」 생산·부가가치유발계수(17개 시도 × 33개 부문)를 지역별로 더한 값
  (스크래치 폴더의 io2020.json, 시도별 합계가 한국은행 책자 값과 같음을 확인함)
좌표는 넣지 않는다. 지도 위치는 화면에서 카카오 지도 검색으로 그때그때 찾는다(카카오 운영정책: 받은 좌표를 따로 저장하지 않음).
"""
import csv
import gzip
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
IO = Path(sys.argv[1]) if len(sys.argv) > 1 else None
OUT = ROOT / "place" / "data.json"

SGG = {r["id"]: r for r in json.load(open(ROOT / "data/region/index.json", encoding="utf-8"))["regions"]}
SIDO_ID = {r["id"]: r["name"] for r in SGG.values() if r["level"] == 1 and r["id"].isdigit()}
FULL2ID = {v: k for k, v in SIDO_ID.items()}
GB = sorted([r for r in SGG.values() if r.get("level") == 2 and (r.get("parent") or "") in SIDO_ID], key=lambda r: r["id"])
SHORT = {"서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천", "광주광역시": "광주", "대전광역시": "대전", "울산광역시": "울산", "세종특별자치시": "세종",
         "경기도": "경기", "강원특별자치도": "강원", "충청북도": "충북", "충청남도": "충남", "전북특별자치도": "전북", "전라남도": "전남", "경상북도": "경북", "경상남도": "경남", "제주특별자치도": "제주"}
OLD = {"연기군": "세종특별자치시", "청원군": "청주시", "여주군": "여주시", "남구@23": "미추홀구"}

# 생산품 이름으로 묶는 대표 품목군(공장 수를 셀 때만 씀)
KW = [("자동차", r"자동차|차량|모빌리티|미션|브레이크|샤시|섀시|와이어링|시트"),
      ("전자·반도체", r"반도체|전자|PCB|인쇄회로|디스플레이|LED|센서|웨이퍼"),
      ("이차전지", r"이차전지|2차전지|배터리|축전지|양극재|음극재|전해액"),
      ("기계·장비", r"기계|설비|장비|공작|펌프|밸브|금형|로봇"),
      ("금속·철강", r"철강|강관|주물|단조|금속|알루미늄|도금|열처리|판금|철구조"),
      ("화학·플라스틱", r"화학|수지|플라스틱|고무|도료|접착|필름"),
      ("식품", r"식품|음료|김치|떡|두부|제과|제빵|육가공|한과|장류|주류"),
      ("섬유", r"섬유|원단|직물|원사|편직|봉제|염색")]


def kind(name):
    for k, w in [("국가", "국가산업단지"), ("농공", "농공단지"), ("도시첨단", "도시첨단"), ("외국인", "외국인투자"), ("일반", "일반산업단지"), ("일반", "지방산업단지")]:
        if w in name:
            return k
    return "기타"


def main():
    out = {"built": "2026-11-29"}
    # 1) 경북 산업단지(등록공장 기준)
    ix = json.load(open(ROOT / "data/region/cx/index.json", encoding="utf-8"))
    cx = []
    for i, x in enumerate(ix):
        name, rid, n, corp, prod = x[0], x[1], x[2], x[3], x[4]
        if not rid or rid[:2] not in SIDO_ID:
            continue
        cx.append({"i": i, "name": name, "rid": rid, "sido": rid[:2], "sgg": SGG[rid]["name"] if rid in SGG else SIDO_ID.get(rid[:2], ""), "n": n, "corp": corp, "prod": prod[:5], "kind": kind(name)})
    out["cx"] = cx
    # 2) 산업단지공단 분기 통계: 경북 단지. 면적·분양·입주·가동은 최근 분기, 고용·생산·수출은 공표된 마지막 연말(4분기 누계 = 연간)
    kp = ROOT / "data/raw/kicox_complex.csv.gz"
    if kp.exists():
        rows = list(csv.DictReader(gzip.open(kp, "rt", encoding="utf-8")))
        q = max(r["분기"] for r in rows)
        qy = max(r["분기"] for r in rows if r["분기"].endswith("1231") and r["누계생산"] not in ("", None))
        def num(v):
            try:
                return float(v) if v not in ("", None) else None
            except ValueError:
                return None
        yr = {(r["시도"], r["시군"], r["단지명"]): r for r in rows if r["분기"] == qy}
        krows = []
        for r in rows:
            if r["분기"] != q:
                continue
            y = yr.get((r["시도"], r["시군"], r["단지명"]), {})
            krows.append({"name": r["단지명"], "type": r["유형"], "sido": r["시도"], "sgg": r["시군"], "state": r["조성상태"], "area": num(r["관리면적"]),
                          "sale": num(r["분양률"]), "tenant": num(r["입주업체"]), "op": num(r["가동업체"]),
                          "emp": num(y.get("고용")), "prod": num(y.get("누계생산")), "exp": num(y.get("누계수출"))})
        out["kicox"] = {"q": q, "qy": qy, "rows": krows}
        # 등록공장 단지 이름과 산업단지공단 단지 이름 잇기(같은 시군 안에서 시군 이름·단지 유형·'제'를 뺀 이름이 같으면)
        def norm(s, sgg):
            s = re.sub(r"\(.*?\)|\[.*?\]|[①-⑳▷\s·]", "", s)
            short = re.sub(r"(시|군)$", "", sgg)
            s = s.replace(short, "", 1)
            s = re.sub(r"(일반산업단지|지방산업단지|국가산업단지|도시첨단산업단지|농공단지|산업단지|외국인투자지역|일반|단지)$", "", s)
            s = re.sub(r"국가산업$|산업$", "", s)
            return s.replace("제", "")
        for c in cx:
            sg = SGG[c["rid"]]["name"] if c["rid"] in SGG else ""
            sd = SHORT.get(SIDO_ID.get(c["rid"][:2], ""), "")
            key = norm(c["name"], sg) or "국가" if "국가" in c["name"] else norm(c["name"], sg)
            cand = [k for k in krows if k["sido"].startswith(sd) and k["sgg"] == sg and not k["name"].startswith("▷") and (norm(k["name"], sg) == key or (key == "국가" and k["type"] == "국가"))]
            if cand:
                c["k"] = krows.index(max(cand, key=lambda k: (k["tenant"] or 0)))
    # 3) 공장 분포: 전국 시군구별 등록공장 수(전체·법인)와 대표 품목군별 수
    cnt, corp, kwc = Counter(), Counter(), defaultdict(Counter)
    byname = {(r["parent"], r["name"]): r["id"] for r in GB}
    unk = 0
    def sgg_id(sido, sgg):
        sid = FULL2ID.get(sido)
        if not sid:
            return None
        if sid == "29":
            return "29"
        n = OLD.get(sgg + "@" + sid) or OLD.get(sgg) or sgg
        n = re.sub(r"^(.+시)(.+구)$", r"\1", n) if (sid, n) not in byname else n
        return byname.get((sid, n))
    with gzip.open(ROOT / "data/factory/factories.csv.gz", "rt", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            sid = sgg_id(r["시도"], r["시군구"])
            if not sid:
                unk += 1
                continue
            cnt[sid] += 1
            corp[sid] += r["법인"] == "1"
            for k, pat in KW:
                if re.search(pat, r["생산품"] or ""):
                    kwc[k][sid] += 1
    units = GB + [{"id": "29", "name": "세종특별자치시", "parent": "29"}]
    out["fac"] = {"kw": [k for k, _ in KW], "unknown": unk, "sido": [[k, v] for k, v in sorted(SIDO_ID.items())],
                  "sgg": [{"id": r["id"], "sido": r["parent"], "name": r["name"], "n": cnt[r["id"]], "corp": corp[r["id"]], "kw": [kwc[k][r["id"]] for k, _ in KW]} for r in units if cnt[r["id"]]]}
    # 4) 산업연관(한국은행 2020년 지역산업연관표)
    if IO and IO.exists():
        out["io"] = json.load(open(IO, encoding="utf-8"))
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(OUT, OUT.stat().st_size, "cx", len(cx), "matched", sum(1 for c in cx if "k" in c), "kicox", len(out.get("kicox", {}).get("rows", [])), "fac", sum(cnt.values()), "unknown", unk)


if __name__ == "__main__":
    main()
