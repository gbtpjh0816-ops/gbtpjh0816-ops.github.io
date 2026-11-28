"""국가통계포털(KOSIS) 시군구 통계 내려받기.

GitHub Actions에서 실행하며, 인증키는 저장소 비밀값 KOSIS_KEY에서 읽는다(파일에 적지 않는다).
결과는 data/raw/ 아래 압축 CSV(.csv.gz)로 저장하고, 실행 기록은 data/raw/fetch_log.json에 남긴다.

1) 국가데이터처 「전국사업체조사」 시도·산업(세세분류까지)별 사업체수·종사자수, 2020~2024
2) 국가데이터처 「광업·제조업조사」 시도(시군구)/산업분류(세세분류까지)별 주요지표(10명 이상), 2020~2024
3) 고용노동부 「사업체노동실태현황」 시군구별(9개도·8개시) 산업별 사업체수·종사자수, 2017~2024
"""
import csv
import gzip
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

KEY = os.environ.get("KOSIS_KEY", "").strip()
OUT = Path(__file__).resolve().parent.parent / "data" / "raw"
DATA_URL = "https://kosis.kr/openapi/Param/statisticsParameterData.do"
META_URL = "https://kosis.kr/openapi/statisticsData.do"
PAUSE = 1.6
log = {"started": datetime.now(timezone.utc).isoformat(), "calls": 0, "tables": {}, "errors": []}


def call(url, params, tries=5):
    query = "&".join(f"{k}={urllib.parse.quote(str(v), safe='+')}" for k, v in params.items())
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url + "?" + query, headers={"User-Agent": "Mozilla/5.0 (gbstatistics.kr data update)"})
            with urllib.request.urlopen(req, timeout=180) as r:
                text = r.read().decode("utf-8")
            log["calls"] += 1
            data = json.loads(text)
            if isinstance(data, dict) and data.get("err"):
                if str(data.get("err")) == "30":  # 조회 결과 없음
                    return []
                raise RuntimeError(f"KOSIS err {data.get('err')}: {data.get('errMsg')}")
            time.sleep(PAUSE)
            return data
        except Exception as e:  # noqa: BLE001
            last = e
            print(f"  retry {i + 1}: {e}", file=sys.stderr)
            time.sleep(8 * (i + 1))
    raise RuntimeError(f"failed after {tries} tries: {last}")


def meta(org, tbl):
    return call(META_URL, {"method": "getMeta", "type": "ITM", "apiKey": KEY, "orgId": org, "tblId": tbl,
                           "format": "json", "jsonVD": "Y"})


def rows(org, tbl, itm, objs, start, end):
    p = {"method": "getList", "apiKey": KEY, "format": "json", "jsonVD": "Y", "prdSe": "Y",
         "startPrdDe": start, "endPrdDe": end, "orgId": org, "tblId": tbl, "itmId": itm}
    for i in range(1, 9):
        p[f"objL{i}"] = objs[i - 1] if i <= len(objs) else ""
    return call(DATA_URL, p)


def write(name, header, records):
    OUT.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUT / (name + ".gz"), "wt", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(records)
    print(f"wrote {name}.gz: {len(records)} rows")


def establishments_sido():
    """전국사업체조사: 전국·17개 시도 × 모든 산업분류(세세분류까지) × 사업체수·종사자수."""
    org, tbl = "101", "DT_1K52F01"
    recs, last_change = [], ""
    for year in range(2020, 2025):
        for itm in ("T1", "T2"):
            data = rows(org, tbl, itm, ["ALL", "ALL", "0"], str(year), str(year))
            for d in data:
                last_change = max(last_change, d.get("LST_CHN_DE", ""))
                recs.append([d["PRD_DE"], d["C1"], d["C1_NM"].replace(" ", ""), d["C2"], d["C2_NM"], d["ITM_ID"], d["ITM_NM"], d["DT"]])
            print(f"  {tbl} {year} {itm}: {len(data)}")
    write("establishments_sido_2020_2024.csv", ["연도", "시도코드", "시도", "산업코드", "산업", "항목코드", "항목", "값"], recs)
    log["tables"][tbl] = {"org": "국가데이터처", "rows": len(recs), "last_change": last_change}


def mining_manufacturing():
    """광업·제조업조사: 전국·시도·시군구 × 모든 산업분류(세세분류까지) × 사업체수·종사자수·출하액·부가가치."""
    org, tbl = "101", "DT_1FS1101"
    m = meta(org, tbl)
    regions = [x for x in m if x["OBJ_ID"] == "A"]
    n_ind = max(1, sum(1 for x in m if x["OBJ_ID"] == "B"))
    size = max(1, 38000 // n_ind)  # 한 번에 4만 셀을 넘지 않게 지역을 나눈다
    codes_all = [x["ITM_ID"] for x in regions]
    groups = {i: codes_all[i:i + size] for i in range(0, len(codes_all), size)}
    items = ["T01", "T02", "T04", "T06"]
    recs, last_change = [], ""
    for year in range(2020, 2025):
        for itm in items:
            for top, codes in groups.items():
                data = rows(org, tbl, itm, ["+".join(codes), "ALL"], str(year), str(year))
                for d in data:
                    if d["DT"] in ("", "-"):
                        continue
                    last_change = max(last_change, d.get("LST_CHN_DE", ""))
                    recs.append([d["PRD_DE"], d["C1"], d["C1_NM"], d["C2"], d["C2_NM"], d["ITM_ID"], d["ITM_NM"],
                                 d.get("UNIT_NM", ""), d["DT"]])
            print(f"  {tbl} {year} {itm}: {len(recs)} rows so far")
    write("mmc_sigungu_2020_2024.csv", ["연도", "지역코드", "지역", "산업코드", "산업", "항목코드", "항목", "단위", "값"], recs)
    parents = {x["ITM_ID"]: [x["ITM_NM"], x.get("UP_ITM_ID") or ""] for x in regions}
    (OUT / "mmc_regions.json").write_text(json.dumps(parents, ensure_ascii=False), encoding="utf-8")
    log["tables"][tbl] = {"org": "국가데이터처", "rows": len(recs), "regions": len(regions), "last_change": last_change}


def moel_establishments():
    org = "118"
    plan = [("DT_118N_SAUPN78", 2017, 2023, "9개도"), ("DT_118N_SAUPN75", 2017, 2023, "8개시"),
            ("DT_118N_SAUPM78", 2024, 2024, "9개도"), ("DT_118N_SAUPM75", 2024, 2024, "8개시")]
    recs = []
    for tbl, y0, y1, group in plan:
        m = meta(org, tbl)
        objs = []
        for x in m:
            if x["OBJ_ID"] != "ITEM" and x["OBJ_ID"] not in objs:
                objs.append(x["OBJ_ID"])
        zone = next(o for o in objs if "ZONE" in o.upper())
        ind = next(o for o in objs if "INDUSTRY" in o.upper())
        size = next(o for o in objs if "SIZE" in o.upper())
        size_all = next(x["ITM_ID"] for x in m if x["OBJ_ID"] == size and x["ITM_NM"] == "전규모")
        order = {zone: "ALL", ind: "ALL", size: size_all}
        obj_l = [order[o] for o in objs]
        parents = {x["ITM_ID"]: x.get("UP_ITM_ID") or "" for x in m if x["OBJ_ID"] == zone}
        n, last_change = 0, ""
        for year in range(y0, y1 + 1):
            for itm in ("16118ED_1", "16118ED_9A"):
                data = rows(org, tbl, itm, obj_l, str(year), str(year))
                for d in data:
                    cz = next(k for k in ("C1", "C2", "C3") if d.get(k + "_OBJ_NM", "").startswith("지역"))
                    ci = next(k for k in ("C1", "C2", "C3") if d.get(k + "_OBJ_NM", "").startswith("산업"))
                    last_change = max(last_change, d.get("LST_CHN_DE", ""))
                    recs.append([d["PRD_DE"], group, d[cz], d[cz + "_NM"], parents.get(d[cz], ""), d[ci], d[ci + "_NM"],
                                 d["ITM_ID"], d["ITM_NM"], d["DT"]])
                    n += 1
                print(f"  {tbl} {year} {itm}: {len(data)}")
        log["tables"][tbl] = {"org": "고용노동부", "name": m[0].get("TBL_NM", "") if m else "", "rows": n,
                              "last_change": last_change}
    write("moel_sigungu_2017_2024.csv", ["연도", "구분", "지역코드", "지역", "상위지역코드", "산업코드", "산업", "항목코드", "항목", "값"], recs)


def ksic_names():
    """한국표준산업분류(제11차) 코드와 이름 — 전국사업체조사 표의 산업 분류 목록에서 가져온다."""
    m = meta("101", "DT_1K52F01")
    recs = [[x["ITM_ID"], x["ITM_ID"][1:] if len(x["ITM_ID"]) > 1 else x["ITM_ID"], x["ITM_NM"], x.get("UP_ITM_ID") or ""]
            for x in m if x["OBJ_ID"] == "B"]
    write("ksic11_names.csv", ["코드", "숫자코드", "분류명", "상위코드"], recs)
    log["tables"]["DT_1K52F01(분류목록)"] = {"org": "국가데이터처", "rows": len(recs)}


def gyeongbuk_sigun():
    """경상북도 「사업체조사」 산업소분류별/시군별 사업체수·종사자수 — 경북 시군은 서비스업까지 소분류로 공표된다."""
    org, tbl = "216", "DT_H10005"
    m = meta(org, tbl)
    items = [x["ITM_ID"] for x in m if x["OBJ_ID"] == "ITEM"]
    items = list(dict.fromkeys(items))
    objs = []
    for x in m:
        if x["OBJ_ID"] != "ITEM" and x["OBJ_ID"] not in objs:
            objs.append(x["OBJ_ID"])
    recs, last_change = [], ""
    for year in range(2020, 2025):
        for itm in items:
            data = rows(org, tbl, itm, ["ALL"] * len(objs), str(year), str(year))
            for d in data:
                last_change = max(last_change, d.get("LST_CHN_DE", ""))
                recs.append([d["PRD_DE"], d["C1"], d["C1_NM"], d["C2"], d["C2_NM"], d["ITM_NM"], d["DT"]])
            print(f"  {tbl} {year} {itm}: {len(data)}")
    write("gyeongbuk_sigun_sobunryu.csv", ["연도", "지역코드", "지역", "산업코드", "산업", "항목", "값"], recs)
    log["tables"][tbl] = {"org": "경상북도", "rows": len(recs), "last_change": last_change}


def main():
    if not KEY:
        sys.exit("KOSIS_KEY is empty")
    jobs = (ksic_names, establishments_sido, mining_manufacturing, moel_establishments, gyeongbuk_sigun)
    wanted = os.environ.get("JOBS", "").replace(",", " ").split()
    if wanted:
        jobs = tuple(j for j in jobs if j.__name__ in wanted)
    print("jobs:", ", ".join(j.__name__ for j in jobs))
    for job in jobs:
        try:
            job()
        except Exception as e:  # noqa: BLE001
            log["errors"].append(f"{job.__name__}: {e}")
            print(f"ERROR {job.__name__}: {e}", file=sys.stderr)
    log["finished"] = datetime.now(timezone.utc).isoformat()
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / "fetch_log.json"
    if wanted and path.exists():  # 일부만 받은 경우 앞선 기록의 표 정보를 이어 붙인다
        try:
            old = json.loads(path.read_text(encoding="utf-8"))
            log["tables"] = {**old.get("tables", {}), **log["tables"]}
        except ValueError:
            pass
    path.write_text(json.dumps(log, ensure_ascii=False, indent=1), encoding="utf-8")
    if log["errors"]:
        print("finished with errors", file=sys.stderr)


if __name__ == "__main__":
    main()
