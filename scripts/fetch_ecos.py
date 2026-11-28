"""한국은행 경제통계시스템(ECOS) Open API → 전국 산업연관표 유발계수 → data/region/io.json

- 2.2.1. 2020년 실측표 기준 투입산출표(생산자가격) 대분류(33부문)·중분류(83부문), 2020년~최신 연장표.
- 생산·부가가치·수입·취업·고용 유발계수의 열합(최종수요 한 단위가 전 산업에 일으키는 크기), 영향력계수·감응도계수,
  최신 연도 생산유발계수 행렬(어느 부문에 파급되는지)을 담는다.
- 한국은행 Open API에는 시도별 산업연관표가 없어 전국 계수다. 화면에도 '전국 산업연관표 기준'으로 적는다.
- 한국표준산업분류와 산업연관표 부문은 1:1로 맞지 않아, 가장 가까운 부문을 MAP으로 잇는다(예: 자동차 신품 부품 → 40 자동차).
인증키: 환경변수 ECOS_API_KEY(GitHub 저장소 비밀값). 키는 기록에 남기지 않는다.
실행: python scripts/fetch_ecos.py   (JOBS에 ecos가 없으면 건너뜀)
"""
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

KEY = os.environ.get("ECOS_API_KEY", "").strip()
JOBS = os.environ.get("JOBS", "").split()
OUT = Path(__file__).resolve().parent.parent / "data" / "region" / "io.json"
# (대분류 표, 중분류 표)
TABLES = {"out": ("271Y112", "271Y122"), "imp": ("271Y113", "271Y123"), "va": ("271Y114", "271Y124"),
          "job": ("271Y115", "271Y125"), "emp": ("271Y116", "271Y126")}
SPECIAL = {"9090", "9590", "9801", "9802"}
# 한국표준산업분류(앞부분이 맞는 가장 긴 코드) → 산업연관표 중분류 부문
MAP = {
    "A01": "01", "A02": "03", "A03": "04", "B05": "06", "B06": "07", "B07": "07", "B08": "07",
    "C10": "08", "C11": "09", "C12": "10", "C13": "11", "C14": "11", "C15": "12", "C16": "13", "C17": "14", "C18": "15", "C19": "16",
    "C201": "17", "C202": "18", "C203": "21", "C204": "22", "C205": "19", "C21": "20", "C221": "24", "C222": "23",
    "C231": "25", "C23": "26", "C241": "27", "C242": "28", "C243": "29", "C25": "30",
    "C261": "31", "C2621": "32", "C262": "33", "C263": "34", "C264": "35", "C265": "35", "C266": "33", "C27": "36", "C28": "37",
    "C291": "38", "C292": "39", "C30": "40", "C311": "41", "C31": "42", "C32": "43", "C33": "43", "C34": "44",
    "D351": "45", "D352": "46", "D353": "46", "E36": "47", "E37": "48", "E38": "49", "E39": "49",
    "F411": "50", "F412": "51", "F42": "50", "G": "52", "H49": "53", "H50": "54", "H51": "55", "H52": "56", "I": "58",
    "J581": "63", "J582": "62", "J59": "64", "J60": "60", "J611": "57", "J612": "59", "J62": "62", "J63": "61",
    "K64": "65", "K65": "66", "K66": "67", "L": "69", "M70": "70", "M71": "71", "M72": "72", "M73": "72",
    "N74": "74", "N75": "74", "N76": "73", "O": "75", "P": "76", "Q86": "77", "Q87": "78", "R90": "79", "R91": "80",
    "S94": "81", "S95": "82", "S96": "82",
}
# 중분류 부문 → 대분류 부문
MID2DAE = {}
for lo, hi, d in [(1, 5, "A"), (6, 7, "B"), (8, 10, "C01"), (11, 12, "C02"), (13, 15, "C03"), (16, 16, "C04"), (17, 24, "C05"), (25, 26, "C06"),
                  (27, 29, "C07"), (30, 30, "C08"), (31, 36, "C09"), (37, 37, "C10"), (38, 39, "C11"), (40, 42, "C12"), (43, 43, "C13"), (44, 44, "C14"),
                  (45, 46, "D"), (47, 49, "E"), (50, 51, "F"), (52, 52, "G"), (53, 57, "H"), (58, 58, "I"), (59, 64, "J"), (65, 67, "K"), (68, 69, "L"),
                  (70, 72, "M"), (73, 74, "N"), (75, 75, "O"), (76, 76, "P"), (77, 78, "Q"), (79, 80, "R"), (81, 82, "S"), (83, 83, "T")]:
    for i in range(lo, hi + 1):
        MID2DAE["%02d" % i] = d


def get(path, tries=4):
    url = "https://ecos.bok.or.kr/api/" + path.replace("{KEY}", KEY)
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "gbstatistics.kr data update"}), timeout=90) as r:
                d = json.loads(r.read().decode("utf-8"))
            if "RESULT" in d and d["RESULT"].get("CODE") not in (None, "INFO-000"):
                raise RuntimeError(d["RESULT"].get("CODE", "") + " " + d["RESULT"].get("MESSAGE", ""))
            return d
        except Exception as e:  # noqa: BLE001
            last = str(e).replace(KEY, "***")
            time.sleep(3 * (i + 1))
    raise RuntimeError(last)


def items(tbl):
    rows = get(f"StatisticItemList/{{KEY}}/json/kr/1/1000/{tbl}")["StatisticItemList"]["row"]
    secs, seen = [], set()
    for x in rows:
        c = x["ITEM_CODE"]
        if c not in SPECIAL and c not in seen:
            seen.add(c)
            secs.append([c, x["ITEM_NAME"].strip()])
    years = sorted({int(x["START_TIME"]) for x in rows} | {int(x["END_TIME"]) for x in rows})
    return secs, list(range(min(years), max(years) + 1))


def matrix(tbl, year, n):
    d = get(f"StatisticSearch/{{KEY}}/json/kr/1/{(n + 3) * (n + 3) + 50}/{tbl}/A/{year}/{year}")
    v = {}
    for x in d.get("StatisticSearch", {}).get("row", []):
        try:
            v[(x["ITEM_CODE1"], x["ITEM_CODE2"])] = float(x["DATA_VALUE"])
        except (TypeError, ValueError):
            pass
    return v


def main():
    if JOBS and "ecos" not in JOBS:
        print("ecos: 이번 작업 목록에 없어 건너뜀")
        return
    if not KEY:
        sys.exit("ECOS_API_KEY is empty")
    out = {"source": "한국은행 경제통계시스템(ECOS) 「투입산출표」(생산자가격) 2020년 실측표 기준", "scope": "전국",
           "built": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "map": MAP, "mid2dae": MID2DAE, "lv": {}}
    for li, lv in enumerate(("dae", "mid")):
        secs, years = items(TABLES["out"][li])
        codes = [c for c, _ in secs]
        blk = {"sec": secs, "years": [], "col": {k: {} for k in TABLES}, "bl": {}, "fl": {}, "mat": None}
        for y in years:
            got = False
            for k, tbls in TABLES.items():
                v = matrix(tbls[li], y, len(codes))
                if not v:
                    continue
                got = True
                # ITEM1 = 수요부문(열), ITEM2 = 투입부문(행). 열합(9590)이 그 부문 최종수요 한 단위가 일으키는 전 산업 합계
                col = [v.get((c, "9590"), sum(v.get((c, r), 0.0) for r in codes)) for c in codes]
                blk["col"][k][str(y)] = [round(x, 6) for x in col]
                if k == "out":
                    blk["bl"][str(y)] = [round(v.get((c, "9801"), 0.0), 6) for c in codes]
                    blk["fl"][str(y)] = [round(v.get(("9802", c), 0.0), 6) for c in codes]
                    blk["mat"] = {"year": y, "v": [[round(v.get((c, r), 0.0), 6) for r in codes] for c in codes]}  # [열][행]
                print(f"  {lv} {k} {y}: {len(v)}")
            if got:
                blk["years"].append(y)
        out["lv"][lv] = blk
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("io.json", OUT.stat().st_size, "bytes", {k: out["lv"][k]["years"] for k in out["lv"]})


if __name__ == "__main__":
    main()
