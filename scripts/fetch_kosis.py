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
# 받을 마지막 해: 지난해까지 시도한다. 아직 공표되지 않은 해는 "조회 결과 없음"으로 빈 채 넘어가고,
# 공표되면 매월 자동 갱신 때 저절로 들어온다.
LAST = datetime.now(timezone.utc).year - 1


class CellLimit(RuntimeError):
    """한 번에 40,000셀을 넘게 요청한 경우(나눠서 다시 요청해야 함)."""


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
                if str(data.get("err")) == "31":  # 셀 수 초과: 다시 해도 같으므로 바로 알린다
                    raise CellLimit(f"KOSIS err 31: {data.get('errMsg')}")
                raise RuntimeError(f"KOSIS err {data.get('err')}: {data.get('errMsg')}")
            time.sleep(PAUSE)
            return data
        except CellLimit:
            raise
        except Exception as e:  # noqa: BLE001
            last = e
            print(f"  retry {i + 1}: {e}", file=sys.stderr)
            time.sleep(8 * (i + 1))
    raise RuntimeError(f"failed after {tries} tries: {last}")


def meta(org, tbl):
    return call(META_URL, {"method": "getMeta", "type": "ITM", "apiKey": KEY, "orgId": org, "tblId": tbl,
                           "format": "json", "jsonVD": "Y"})


def rows(org, tbl, itm, objs, start, end, tries=5):
    p = {"method": "getList", "apiKey": KEY, "format": "json", "jsonVD": "Y", "prdSe": "Y",
         "startPrdDe": start, "endPrdDe": end, "orgId": org, "tblId": tbl, "itmId": itm}
    for i in range(1, 9):
        p[f"objL{i}"] = objs[i - 1] if i <= len(objs) else ""
    return call(DATA_URL, p, tries)


VERIFIED = 2024  # 여기까지는 공표를 확인한 해


def ready(org, tbl, itm, objs, year):
    """새 해 자료가 공표됐는지 작은 조회 한 번으로 확인한다. 아직이면 그 해는 건너뛴다."""
    if year <= VERIFIED:
        return True
    try:
        ok = bool(rows(org, tbl, itm, objs, str(year), str(year), tries=2))
    except Exception as e:  # noqa: BLE001
        print(f"  {tbl} {year}: 확인 실패({e}) - 건너뜀", file=sys.stderr)
        ok = False
    print(f"  {tbl} {year}: {'공표됨' if ok else '아직 없음'}")
    return ok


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
    for year in range(2020, LAST + 1):
        if not ready(org, tbl, "T1", ["00", "0", "0"], year):
            continue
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
    for year in range(2020, LAST + 1):
        if not ready(org, tbl, "T01", ["00", "ALL"], year):
            continue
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
            ("DT_118N_SAUPM78", 2024, LAST, "9개도"), ("DT_118N_SAUPM75", 2024, LAST, "8개시")]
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
            if not ready(org, tbl, "16118ED_1", obj_l, year):
                continue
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
    for year in range(2020, LAST + 1):
        if not ready(org, tbl, items[0], ["ALL"] * len(objs), year):
            continue
        for itm in items:
            data = rows(org, tbl, itm, ["ALL"] * len(objs), str(year), str(year))
            for d in data:
                last_change = max(last_change, d.get("LST_CHN_DE", ""))
                recs.append([d["PRD_DE"], d["C1"], d["C1_NM"], d["C2"], d["C2_NM"], d["ITM_NM"], d["DT"]])
            print(f"  {tbl} {year} {itm}: {len(data)}")
    write("gyeongbuk_sigun_sobunryu.csv", ["연도", "지역코드", "지역", "산업코드", "산업", "항목", "값"], recs)
    log["tables"][tbl] = {"org": "경상북도", "rows": len(recs), "last_change": last_change}


# ── 20년 추이용 옛 자료 ─────────────────────────────────────────────────────────────
SIDO_CODES = ["11", "21", "22", "23", "24", "25", "26", "29", "31", "32", "33", "34", "35", "36", "37", "38", "39"]


def _objs(m):
    objs = []
    for x in m:
        if x["OBJ_ID"] != "ITEM" and x["OBJ_ID"] not in objs:
            objs.append(x["OBJ_ID"])
    return objs


def _total_code(m, obj):
    """분류 하나에서 '전체/계/합계' 항목 코드를 고른다(없으면 첫 항목)."""
    cand = [x for x in m if x["OBJ_ID"] == obj]
    for x in cand:
        if x["ITM_NM"].replace(" ", "") in ("전체", "계", "합계", "총계", "전규모", "전산업", "전체산업"):
            return x["ITM_ID"]
    return cand[0]["ITM_ID"]


def rows_split(org, tbl, itm, order, codes, start, end, depth=0):
    """셀 수 제한(40,000셀)에 걸리면 코드가 가장 많은 분류를 반으로 나눠 다시 받는다."""
    try:
        return rows(org, tbl, itm, order, start, end)
    except CellLimit:
        if depth > 12:
            raise
        k = max(range(len(order)), key=lambda i: len(codes[i]) if order[i] == "ALL" or "+" in order[i] else 0)
        cur = codes[k] if order[k] == "ALL" else order[k].split("+")
        if len(cur) < 2:
            raise
        half = len(cur) // 2
        out = []
        for part in (cur[:half], cur[half:]):
            o2 = list(order); o2[k] = "+".join(part)
            out += rows_split(org, tbl, itm, o2, codes, start, end, depth + 1)
        return out


def _generic(org, tbl, years, want_items, keep_obj_words, name, drop_words=("남자", "여자", "남)", "여)", "(남", "(여"), only=None):
    """지역·산업은 전부, 나머지 분류는 '전체'로 받아 긴 표로 저장한다.
    only={분류이름에 든 낱말: [항목 이름,...]}을 주면 그 분류는 그 항목만 받는다(예: 행정구역 중 경기·경북·경남만)."""
    try:
        m = meta(org, tbl)
    except RuntimeError as e:  # 분류 목록이 너무 커 끊기면 전부 받아서 거른다
        log["errors"].append(f"{tbl} meta: {e}")
        return _generic_all(org, tbl, years, want_items, keep_obj_words, drop_words)
    objs = _objs(m)
    items = [x for x in m if x["OBJ_ID"] == "ITEM"]
    items = [x for x in items if any(w in x["ITM_NM"] for w in want_items) and not any(w in x["ITM_NM"] for w in drop_words)]
    seen, picked = set(), []
    for x in items:
        if x["ITM_ID"] not in seen:
            seen.add(x["ITM_ID"]); picked.append(x)
    obj_names = {}
    for x in m:
        obj_names.setdefault(x["OBJ_ID"], x.get("OBJ_NM", ""))
    order, codes = [], []
    for o in objs:
        nm = obj_names.get(o, "")
        cs = []
        for x in m:
            if x["OBJ_ID"] == o and x["ITM_ID"] not in cs:
                cs.append(x["ITM_ID"])
        sel = None
        for w, names in (only or {}).items():
            if w in nm:
                sel = [x["ITM_ID"] for x in m if x["OBJ_ID"] == o and x["ITM_NM"].replace(" ", "") in names]
        if sel:
            order.append("+".join(dict.fromkeys(sel))); codes.append(list(dict.fromkeys(sel)))
        else:
            order.append("ALL" if any(w in nm for w in keep_obj_words) else _total_code(m, o)); codes.append(cs)
    recs, last_change = [], ""
    for y in years:
        for it in picked:
            try:
                data = rows_split(org, tbl, it["ITM_ID"], order, codes, str(y), str(y))
            except RuntimeError as e:
                log["errors"].append(f"{tbl} {y} {it['ITM_ID']}: {e}")
                continue
            for d in data:
                if d.get("DT") in ("", None):
                    continue
                last_change = max(last_change, d.get("LST_CHN_DE", ""))
                dims = []
                for k in ("C1", "C2", "C3", "C4"):
                    if d.get(k):
                        dims += [d.get(k + "_OBJ_NM", ""), d[k], d.get(k + "_NM", "")]
                recs.append([d["PRD_DE"], tbl, d["ITM_ID"], d["ITM_NM"], d.get("UNIT_NM", ""), d["DT"]] + dims)
        print(f"  {tbl} {y}: {len(recs)} rows so far")
    log["tables"][tbl] = {"org": org, "rows": len(recs), "last_change": last_change, "objs": [obj_names.get(o, "") for o in objs],
                          "items": [x["ITM_NM"] for x in picked]}
    return recs


def _generic_all(org, tbl, years, want_items, keep_obj_words, drop_words):
    """분류 목록 없이 모든 항목·분류를 받아, 지역·산업 밖의 분류는 '전체'만 남긴다."""
    totals = ("전체", "계", "합계", "총계", "전규모", "전산업", "전체산업")
    recs = []
    for y in years:
        for n_obj in (3, 4, 2):
            try:
                data = rows(org, tbl, "ALL", ["ALL"] * n_obj, str(y), str(y))
                break
            except RuntimeError as e:
                data = None
                err = e
        if data is None:
            log["errors"].append(f"{tbl} {y} all: {err}")
            continue
        for d in data:
            nm = d.get("ITM_NM", "")
            if not any(w in nm for w in want_items) or any(w in nm for w in drop_words) or d.get("DT") in ("", None):
                continue
            ok, dims = True, []
            for k in ("C1", "C2", "C3", "C4"):
                if not d.get(k):
                    continue
                on = d.get(k + "_OBJ_NM", "")
                if not any(w in on for w in keep_obj_words) and d.get(k + "_NM", "").replace(" ", "") not in totals:
                    ok = False
                    break
                dims += [on, d[k], d.get(k + "_NM", "")]
            if ok:
                recs.append([d["PRD_DE"], tbl, d["ITM_ID"], nm, d.get("UNIT_NM", ""), d["DT"]] + dims)
        print(f"  {tbl} {y} (all): {len(recs)} rows so far")
    log["tables"][tbl] = {"org": org, "rows": len(recs), "mode": "all"}
    return recs


def _write_long(name, recs):
    width = max((len(r) for r in recs), default=6)
    head = ["연도", "표", "항목코드", "항목", "단위", "값"] + [f"분류{i}_{k}" for i in range(1, (width - 6) // 3 + 1) for k in ("이름", "코드", "명칭")]
    write(name, head, [r + [""] * (width - len(r)) for r in recs])


def est_hist():
    """시도별 사업체조사(조사기반) 2006~2020: 시도·산업·사업체구분별 사업체수·종사자수."""
    recs = []
    for sc in SIDO_CODES:
        recs += _generic("101", f"INH_1K52C01_{sc}", range(2006, 2021), ["사업체수", "종사자수"], ["산업", "행정", "시도", "지역"], "est_hist")
    _write_long("est_hist_2006_2020.csv", recs)


def est_hist_fill():
    """시도별 표가 없는 경기·경북·경남과 전국 합계(2006~2020)를 전국 표(시도·산업·사업체구분별)에서 받는다."""
    recs = _generic("101", "DT_1K52C01", range(2006, 2021), ["사업체수", "종사자수"], ["산업", "행정", "시도", "지역"], "est_hist_fill",
                    only={"행정": ["전국", "경기도", "경상북도", "경상남도", "경기", "경북", "경남"], "시도": ["전국", "경기도", "경상북도", "경상남도", "경기", "경북", "경남"]})
    _write_long("est_hist_fill_2006_2020.csv", recs)


def mmc_hist():
    """광업·제조업조사 시도(시군구)/산업분류별 주요지표(10인 이상): 2007~2020년 표와 2016~2019년(제11차 기준) 표."""
    recs = _generic("101", "DT_1FS1101_R", range(2016, 2020), ["사업체수", "종사자수", "출하액", "부가가치"], ["행정", "시도", "지역", "산업"], "mmc_r")
    recs += _generic("101", "DT_1FS1001", range(2007, 2021), ["사업체수", "종사자수", "출하액", "부가가치"], ["행정", "시도", "지역", "산업"], "mmc_old")
    _write_long("mmc_hist_2007_2020.csv", recs)


def moel_hist():
    """고용노동부 사업체노동실태현황 시군구 2004~2016."""
    recs = []
    for tbl, y0, y1 in (("DT_118N_SAUP78", 2012, 2016), ("DT_118N_SAUP75", 2012, 2016), ("DT_118N_SAUP57", 2007, 2011),
                        ("DT_118N_SAUP54", 2007, 2011), ("DT_118N_SAUP37", 2004, 2006), ("DT_118N_SAUP34", 2004, 2006)):
        recs += _generic("118", tbl, range(y0, y1 + 1), ["사업체수", "종사자"], ["지역", "시군구", "산업"], "moel_hist")
    _write_long("moel_hist_2004_2016.csv", recs)


def main():
    if not KEY:
        sys.exit("KOSIS_KEY is empty")
    jobs = (ksic_names, establishments_sido, mining_manufacturing, moel_establishments, gyeongbuk_sigun, est_hist, est_hist_fill, mmc_hist, moel_hist)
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
