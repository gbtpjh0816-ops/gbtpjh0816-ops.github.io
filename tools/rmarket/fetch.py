"""부동산 경기지표 원자료 받기 → data/raw/rmarket/

GitHub 작업 환경에서 실행한다(.github/workflows/rmarket.yml). 인증키는 환경변수 KOSIS_KEY·ECOS_API_KEY 에서 읽고 기록에 남기지 않는다.
MODE 환경변수
  probe   국가통계포털 통계표 찾기(이름·기관·수록기간·분류 구성)와 한국은행 통계표·항목 찾기 → data/raw/rmarket/probe.json (목록만)
  (없음)   tools/rmarket/tables.json 에 적은 통계표를 공표 첫 시점부터 모두 받는다 → data/raw/rmarket/kosis_<표>.csv.gz, ecos.json
받는 자료(국가통계포털 KOSIS·한국은행 ECOS 공개 통계만)
  가격   한국부동산원 전국주택가격동향조사(매매·전세·월세 가격지수, 월간)
  지가   한국부동산원 지가변동률조사(지가변동률·지가지수, 월간)
  거래   한국부동산원 부동산거래현황(주택·토지·건축물 거래량, 월간)
  공급   국토교통부 미분양주택현황·주택건설실적(인허가·착공·분양·준공)
  상업용 한국부동산원 상업용부동산 임대동향조사(분기)
  금융·심리 한국은행 예금은행 주택담보대출 금리·잔액, 소비자동향조사 주택가격전망CSI, 국토연구원 부동산시장 소비심리지수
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
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "raw" / "rmarket"
OUT.mkdir(parents=True, exist_ok=True)
KOSIS = os.environ.get("KOSIS_KEY", "").strip()
ECOS = os.environ.get("ECOS_API_KEY", "").strip()
MODE = os.environ.get("MODE", "").strip()
KST = timezone(timedelta(hours=9))
NOW = datetime.now(KST)
UA = {"User-Agent": "Mozilla/5.0 (gbstatistics.kr public statistics fetch)"}
LOG = {"started": NOW.isoformat(), "tables": {}}


def safe(msg):
    s = str(msg)
    for k in (KOSIS, ECOS, urllib.parse.quote(KOSIS, safe="") if KOSIS else None):
        if k:
            s = s.replace(k, "KEY")
    return s[:400]


def http(url, tries=4, timeout=180):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(3 * (i + 1))
    raise RuntimeError(safe(last))


def gz_wt(path):
    """내용이 같으면 바이트도 같은 .gz(압축 시각 0) — 바뀐 것이 없으면 커밋이 생기지 않게."""
    return io.TextIOWrapper(gzip.GzipFile(path, "wb", mtime=0), encoding="utf-8", newline="")


# ── 국가통계포털 ──
def kosis_json(url):
    d = json.loads(http(url, tries=3, timeout=90))
    if isinstance(d, dict) and d.get("err"):
        raise RuntimeError("KOSIS err %s %s" % (d.get("err"), d.get("errMsg")))
    return d


def k_search(word, n=80):
    u = "https://kosis.kr/openapi/statisticsSearch.do?method=getList&apiKey=%s&searchNm=%s&format=json&jsonVD=Y&sort=RANK&startCount=1&resultCount=%d" % (
        urllib.parse.quote(KOSIS, safe=""), urllib.parse.quote(word), n)
    d = json.loads(http(u, tries=2, timeout=60))
    time.sleep(0.5)
    if not isinstance(d, list):
        return d
    return [{k: x.get(k) for k in ("ORG_ID", "ORG_NM", "TBL_ID", "TBL_NM", "STAT_NM", "STRT_PRD_DE", "END_PRD_DE", "PRD_SE", "MT_ATITLE") if x.get(k) is not None} for x in d]


def k_meta(org, tbl, typ):
    u = "https://kosis.kr/openapi/statisticsData.do?method=getMeta&type=%s&apiKey=%s&orgId=%s&tblId=%s&format=json&jsonVD=Y" % (typ, urllib.parse.quote(KOSIS, safe=""), org, tbl)
    d = kosis_json(u)
    time.sleep(0.4)
    return d


def k_range(org, tbl, prd, a, b, order, itm="ALL"):
    """시점 범위(a~b)로 받기. 칸 수 한도(40,000)를 넘으면 OverflowError."""
    p = {"method": "getList", "apiKey": KOSIS, "format": "json", "jsonVD": "Y", "prdSe": prd, "startPrdDe": a, "endPrdDe": b, "orgId": org, "tblId": tbl, "itmId": itm}
    for i in range(1, 9):
        p["objL%d" % i] = order[i - 1] if i <= len(order) else ""
    q = "&".join("%s=%s" % (k, urllib.parse.quote(str(v), safe="+")) for k, v in p.items())
    d = json.loads(http("https://kosis.kr/openapi/Param/statisticsParameterData.do?" + q, timeout=300))
    time.sleep(0.7)
    if isinstance(d, dict) and d.get("err"):
        if str(d["err"]) == "30":
            return []
        if str(d["err"]) == "31":
            raise OverflowError("cell")
        raise RuntimeError("KOSIS err %s %s" % (d.get("err"), d.get("errMsg")))
    return d


PSTEP = {"M": 12, "Q": 4, "H": 2, "Y": 1}


def pidx(p, prd):
    """시점 문자열 → 일련번호(나누기용)."""
    y = int(p[:4])
    if prd == "M":
        return y * 12 + int(p[4:6]) - 1
    if prd == "Q":
        return y * 4 + int(p[4:]) - 1
    if prd == "H":
        return y * 2 + int(p[4:]) - 1
    return y


def pstr(i, prd):
    if prd == "M":
        return "%d%02d" % (i // 12, i % 12 + 1)
    if prd == "Q":
        return "%d%02d" % (i // 4, i % 4 + 1)
    if prd == "H":
        return "%d%02d" % (i // 2, i % 2 + 1)
    return "%d" % i


def k_range_split(org, tbl, prd, a, b, order, codes, depth=0):
    """칸 수 한도를 넘으면 시점 범위를 반으로, 한 시점이면 가장 큰 분류를 반으로 나누어 다시 받는다."""
    try:
        return k_range(org, tbl, prd, a, b, order)
    except OverflowError:
        if depth > 16:
            raise
        ia, ib = pidx(a, prd), pidx(b, prd)
        if ib > ia:
            h = (ia + ib) // 2
            return k_range_split(org, tbl, prd, a, pstr(h, prd), order, codes, depth + 1) + k_range_split(org, tbl, prd, pstr(h + 1, prd), b, order, codes, depth + 1)
        k = max(range(len(order)), key=lambda i: len(codes[i]) if order[i] == "ALL" else len(order[i].split("+")))
        cur = codes[k] if order[k] == "ALL" else order[k].split("+")
        if len(cur) < 2:
            raise
        hh = len(cur) // 2
        out = []
        for part in (cur[:hh], cur[hh:]):
            o2 = list(order)
            o2[k] = "+".join(part)
            out += k_range_split(org, tbl, prd, a, b, o2, codes, depth + 1)
        return out


def k_objs(org, tbl):
    mt = k_meta(org, tbl, "ITM")
    objs, names = [], {}
    for x in mt:
        o = x.get("OBJ_ID")
        if o != "ITEM" and o not in objs:
            objs.append(o)
            names[o] = x.get("OBJ_NM")
    codes = [[x["ITM_ID"] for x in mt if x.get("OBJ_ID") == o] for o in objs]
    items = [[x.get("OBJ_ID"), x.get("ITM_ID"), x.get("ITM_NM"), x.get("UP_ITM_ID"), x.get("UNIT_NM")] for x in mt]
    return objs, names, codes, items


def k_periods(org, tbl):
    prd = k_meta(org, tbl, "PRD")
    out = {}
    for x in prd if isinstance(prd, list) else []:
        se = x.get("PRD_SE")
        code = {"월": "M", "분기": "Q", "반기": "H", "년": "Y", "연": "Y"}.get(se, se)
        out[code] = (pnorm(x.get("STRT_PRD_DE", "")), pnorm(x.get("END_PRD_DE", "")))
    return out


def pnorm(p):
    """'2013 1/4' → '201301', '2024.06' → '202406'."""
    p = str(p).strip()
    m = re.match(r"(\d{4})\s*(\d)/(\d)$", p)
    if m:
        return "%s%02d" % (m.group(1), int(m.group(2)))
    return re.sub(r"[^0-9]", "", p)


COLS = ["PRD_DE", "ITM_ID", "ITM_NM", "UNIT_NM", "DT"]


def k_table(org, tbl, prd, desc, only=None, key=None):
    """표 하나를 공표 첫 시점부터 모두 받아 CSV(.gz)와 분류표(_meta.json)로 저장한다."""
    objs, names, codes, items = k_objs(org, tbl)
    per = k_periods(org, tbl)
    a, b = per.get(prd) or ("", "")
    if not a:
        raise RuntimeError("수록 기간 없음(%s): %s" % (prd, per))
    order = ["ALL"] * len(objs)
    for o, sel in (only or {}).items():
        if o in objs:
            k = objs.index(o)
            if sel == "@top":
                sel = [i[1] for i in items if i[0] == o and not i[3]]
            order[k] = "+".join(sel)
            codes[k] = list(sel)
    step = {"M": 60, "Q": 40, "H": 20, "Y": 30}[prd]  # 처음 나눌 시점 수
    rows, i, ib = [], pidx(a, prd), pidx(b, prd)
    while i <= ib:
        j = min(ib, i + step - 1)
        rows += k_range_split(org, tbl, prd, pstr(i, prd), pstr(j, prd), order, codes)
        i = j + 1
    cols = COLS + [c for n in range(1, len(objs) + 1) for c in ("C%d" % n, "C%d_NM" % n)]
    seen, out = set(), []
    for r in rows:
        rec = [str(r.get(c, "") or "") for c in cols]
        key = tuple(rec[:2] + rec[5::2])
        if key in seen:
            continue
        seen.add(key)
        out.append(rec)
    out.sort(key=lambda r: (r[5::2], r[1], r[0]))
    key = key or "%s_%s" % (tbl, prd)
    p = OUT / ("kosis_%s.csv.gz" % key)
    with gz_wt(p) as f:
        w = csv.writer(f)
        w.writerow(cols)
        w.writerows(out)
    meta = {"org": org, "tbl": tbl, "prd": prd, "desc": desc, "objs": [[o, names.get(o), len(c)] for o, c in zip(objs, codes)], "items": items, "range": [a, b]}
    try:
        tb = k_meta(org, tbl, "TBL")
        meta["tbl_nm"] = (tb[0] if isinstance(tb, list) and tb else {}).get("TBL_NM")
    except Exception:  # noqa: BLE001
        pass
    try:
        so = k_meta(org, tbl, "SOURCE")
        meta["source"] = so[0] if isinstance(so, list) and so else so
    except Exception:  # noqa: BLE001
        pass
    (OUT / ("kosis_%s_meta.json" % key)).write_text(json.dumps(meta, ensure_ascii=False, indent=0), encoding="utf-8")
    prds = sorted({r[0] for r in out})
    return {"desc": desc, "rows": len(out), "first": prds[0] if prds else None, "last": prds[-1] if prds else None, "objs": meta["objs"], "range": [a, b], "bytes": p.stat().st_size}


# ── 한국은행 ──
def e_get(path, tries=4):
    url = "https://ecos.bok.or.kr/api/" + path.replace("{KEY}", ECOS)
    last = None
    for i in range(tries):
        try:
            d = json.loads(http(url, tries=1, timeout=90))
            if "RESULT" in d:
                code = d["RESULT"].get("CODE")
                if code == "INFO-200":
                    return {}
                raise RuntimeError(str(code) + " " + d["RESULT"].get("MESSAGE", ""))
            return d
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 + 3 * i)
    raise RuntimeError("ECOS 요청 실패: " + path.split("/")[0] + " " + safe(last)[:200])


def e_items(stat):
    out, s = [], 1
    while True:
        d = e_get(f"StatisticItemList/{{KEY}}/json/kr/{s}/{s + 999}/{stat}").get("StatisticItemList", {})
        out += d.get("row", [])
        s += 1000
        if s > d.get("list_total_count", 0):
            return out


def e_tables():
    rows, s = [], 1
    while True:
        d = e_get(f"StatisticTableList/{{KEY}}/json/kr/{s}/{s + 999}").get("StatisticTableList", {})
        rows += d.get("row", [])
        s += 1000
        if s > d.get("list_total_count", 0):
            return rows


def e_series(stat, cyc, *codes):
    t0, t1 = ("196001", NOW.strftime("%Y%m")) if cyc == "M" else (("1960Q1", NOW.strftime("%YQ4")) if cyc == "Q" else ("1960", NOW.strftime("%Y")))
    path = f"StatisticSearch/{{KEY}}/json/kr/1/100000/{stat}/{cyc}/{t0}/{t1}/" + "/".join(codes)
    rows = e_get(path).get("StatisticSearch", {}).get("row", [])
    t, v, name, unit, iname = [], [], None, None, None
    for r in rows:
        try:
            x = float(r["DATA_VALUE"])
        except (TypeError, ValueError):
            continue
        t.append(r["TIME"])
        v.append(x)
        name = name or r.get("STAT_NAME")
        unit = unit or r.get("UNIT_NAME")
        iname = iname or " / ".join(x for x in (r.get("ITEM_NAME1"), r.get("ITEM_NAME2"), r.get("ITEM_NAME3"), r.get("ITEM_NAME4")) if x)
    if len(set(t)) != len(t):
        raise RuntimeError("계열이 섞임(항목 코드를 더 지정해야 함): " + stat + " " + "/".join(codes))
    return {"t": t, "v": v, "table": name, "unit": unit, "item": iname}


# ── 찾기(목록만) ──
SEARCH = [
    # 가격
    "주택가격동향조사 매매가격지수", "주택가격동향조사 전세가격지수", "주택가격동향조사 월세가격지수", "아파트 매매가격지수 시군구", "아파트 전세가격지수",
    "연립다세대 매매가격지수", "단독주택 매매가격지수", "주택종합 매매가격지수", "규모별 아파트 매매가격지수", "매매가격 변동률 주택유형별",
    "평균 매매가격 주택", "중위 매매가격", "매매가격 대비 전세가격 비율", "아파트 실거래가격지수", "월세통합가격지수", "준전세 준월세 가격지수",
    # 지가
    "지가변동률 시군구", "지가지수", "용도지역별 지가변동률", "이용상황별 지가변동률", "지가변동률조사",
    # 거래
    "주택 매매거래현황", "아파트 매매거래현황", "주택거래 매입자거주지별", "매입자거주지별 아파트거래", "토지거래현황 필지", "지목별 토지거래",
    "용도지역별 토지거래", "건축물 거래현황", "건축물 용도별 거래", "순수토지 거래현황", "주택 전월세 거래현황", "부동산거래현황",
    # 공급
    "미분양주택현황", "공사완료후 미분양", "규모별 미분양현황", "시군구별 미분양현황", "주택건설 인허가실적", "주택 착공실적", "주택 준공실적",
    "공동주택 분양실적", "유형별 주택건설실적", "지역별 주택건설 인허가",
    # 상업용
    "오피스 공실률", "중대형 상가 공실률", "소규모 상가 공실률", "집합상가 공실률", "오피스 임대가격지수", "상가 임대가격지수", "오피스 투자수익률",
    "상가 투자수익률", "오피스 임대료", "상가 임대료", "상업용부동산 임대동향조사",
    # 심리·부담
    "부동산시장 소비심리지수", "주택시장 소비심리지수", "토지시장 소비심리지수", "주택구입부담지수", "주택구입능력지수", "PIR",
]
KEEP = re.compile(r"(가격지수|변동률|지가|거래|미분양|인허가|착공|준공|분양|공실률|임대|수익률|소비심리|구입부담|구입능력|전세가격|매매가격|월세)")


def probe():
    res = {"built": NOW.isoformat(), "kosis_search": {}, "kosis_tables": {}, "ecos_tables": [], "ecos_items": {}}
    cand = {}
    if KOSIS:
        for w in SEARCH:
            try:
                r = k_search(w)
            except Exception as e:  # noqa: BLE001
                r = {"error": safe(e)}
            res["kosis_search"][w] = r
            for x in r if isinstance(r, list) else []:
                if x.get("ORG_ID") in ("101",) and not KEEP.search(x.get("TBL_NM") or ""):
                    continue
                if KEEP.search(x.get("TBL_NM") or ""):
                    cand.setdefault((x["ORG_ID"], x["TBL_ID"]), x)
            print("search", w, len(r) if isinstance(r, list) else r, flush=True)
        # 부동산원(408)·국토교통부(116)·국토연구원·주택금융공사 표만 분류 구성까지
        sel = [k for k, x in cand.items() if any(s in (x.get("ORG_NM") or "") for s in ("부동산원", "국토교통부", "국토연구원", "주택금융", "감정원"))]
        print("candidates", len(cand), "detail", len(sel), flush=True)
        for org, tbl in sel[:260]:
            rec = dict(cand[(org, tbl)])
            try:
                mt = k_meta(org, tbl, "ITM")
                objs = {}
                for x in mt if isinstance(mt, list) else []:
                    o = objs.setdefault(x.get("OBJ_ID"), {"OBJ_NM": x.get("OBJ_NM"), "items": []})
                    o["items"].append([x.get("ITM_ID"), x.get("ITM_NM"), x.get("UP_ITM_ID"), x.get("UNIT_NM")])
                rec["objs"] = {k: {"OBJ_NM": v["OBJ_NM"], "n": len(v["items"]), "items": v["items"][:60]} for k, v in objs.items()}
            except Exception as e:  # noqa: BLE001
                rec["itm_error"] = safe(e)
            try:
                rec["PRD"] = k_periods(org, tbl)
            except Exception as e:  # noqa: BLE001
                rec["prd_error"] = safe(e)
            res["kosis_tables"]["%s/%s" % (org, tbl)] = rec
    if ECOS:
        try:
            tabs = e_tables()
            pat = re.compile(r"(주택|부동산|아파트|대출금리|가계대출|가계신용|소비자동향|지가|전세|가중평균금리|주택담보)")
            hits = [r for r in tabs if pat.search(r.get("STAT_NAME") or "")]
            res["ecos_tables"] = [{k: r.get(k) for k in ("STAT_CODE", "P_STAT_CODE", "STAT_NAME", "CYCLE", "SRCH_YN", "ORG_NAME")} for r in hits]
            for r in hits:
                if r.get("SRCH_YN") != "Y":
                    continue
                try:
                    its = e_items(r["STAT_CODE"])
                    res["ecos_items"][r["STAT_CODE"]] = [[i.get("GRP_NAME"), i.get("ITEM_CODE"), i.get("ITEM_NAME"), i.get("P_ITEM_CODE"), i.get("CYCLE"), i.get("START_TIME"), i.get("END_TIME"), i.get("UNIT_NAME")] for i in its][:400]
                except Exception as e:  # noqa: BLE001
                    res["ecos_items"][r["STAT_CODE"]] = {"error": safe(e)}
            print("ecos tables", len(hits), flush=True)
        except Exception as e:  # noqa: BLE001
            res["ecos_error"] = safe(e)
    (OUT / "probe.json").write_text(json.dumps(res, ensure_ascii=False, indent=0), encoding="utf-8")
    print("saved probe", (OUT / "probe.json").stat().st_size, flush=True)


# ── 받기 ──
def fetch():
    cfg = json.loads((ROOT / "tools" / "rmarket" / "tables.json").read_text(encoding="utf-8"))
    only = os.environ.get("ONLY", "").split()
    for t in cfg.get("kosis", []):
        key = t.get("key") or "%s_%s" % (t["tbl"], t["prd"])
        if only and t["tbl"] not in only and key not in only:
            continue
        try:
            LOG["tables"][key] = k_table(t["org"], t["tbl"], t["prd"], t["desc"], t.get("only"), key)
        except Exception as e:  # noqa: BLE001
            LOG["tables"][key] = {"desc": t["desc"], "error": safe(e)}
        print(" ", key, json.dumps(LOG["tables"][key], ensure_ascii=False)[:400], flush=True)
    if cfg.get("ecos") and ECOS and (not only or "ecos" in only):
        E = {"built": NOW.strftime("%Y-%m-%d"), "series": {}}
        for s in cfg["ecos"]:
            if s.get("regions"):  # 지역 계열: 항목 목록의 지역 분류 코드마다
                its = [i for i in e_items(s["stat"]) if i.get("GRP_NAME") == s["regions"] and i.get("CYCLE") == s["cyc"]]
                reg = {}
                for i in its:
                    try:
                        r = e_series(s["stat"], s["cyc"], *[c if c != "{R}" else i["ITEM_CODE"] for c in s["codes"]])
                        if r["t"]:
                            reg[i["ITEM_NAME"].strip()] = {"code": i["ITEM_CODE"], "t": r["t"], "v": r["v"]}
                            unit, table = r["unit"], r["table"]
                    except Exception as e:  # noqa: BLE001
                        LOG["tables"]["ecos_" + s["key"] + "_" + i["ITEM_CODE"]] = {"error": safe(e)}
                if reg:
                    E["series"][s["key"]] = {"name": s["name"], "stat": s["stat"], "codes": s["codes"], "cyc": s["cyc"], "unit": unit, "table": table, "regions": reg}
                LOG["tables"]["ecos_" + s["key"]] = {"regions": len(reg)}
                print(" ecos", s["key"], len(reg), flush=True)
                continue
            try:
                r = e_series(s["stat"], s["cyc"], *s["codes"])
                if r["t"]:
                    E["series"][s["key"]] = {"name": s["name"], "stat": s["stat"], "codes": s["codes"], "cyc": s["cyc"], "unit": r["unit"], "table": r["table"], "item": r["item"], "t": r["t"], "v": r["v"]}
                LOG["tables"]["ecos_" + s["key"]] = {"rows": len(r["t"]), "first": r["t"][0] if r["t"] else None, "last": r["t"][-1] if r["t"] else None}
            except Exception as e:  # noqa: BLE001
                LOG["tables"]["ecos_" + s["key"]] = {"error": safe(e)}
            print(" ecos", s["key"], LOG["tables"]["ecos_" + s["key"]], flush=True)
        if E["series"]:
            (OUT / "ecos.json").write_text(json.dumps(E, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    LOG["finished"] = datetime.now(KST).isoformat()
    name = "log.json" if not only else "log_partial.json"
    (OUT / name).write_text(json.dumps(LOG, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    if not KOSIS and not ECOS:
        sys.exit("KOSIS_KEY·ECOS_API_KEY 가 비어 있음")
    probe() if MODE == "probe" else fetch()
