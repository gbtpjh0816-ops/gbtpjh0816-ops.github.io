"""한국은행 경제통계시스템(ECOS) Open API → 거시·물가·금융·지역 경기 자료 → data/ecos/econ.json

담는 자료(자료마다 한국은행이 공개한 가장 이른 달부터 최신까지):
- 전국: 기준금리, 소비자물가지수(총지수·식료품·주거·교통), 생산자물가지수, 수출·수입물가지수, 환율(원/달러·위안·엔·유로),
  국제상품가격(902Y003, 국제통화기금 자료: 원유 3종·천연가스·유연탄·농산물·금·비철금속 등 표의 품목 전부),
  수출입 총괄(통관 기준 수출·수입 금액), 경제심리지수, 소비자심리지수, 기업경기실사지수(전산업·제조업·비제조업 업황 실적)
- 지역(한국은행 지역본부·시도): 제조업·비제조업 업황 BSI(실적), 소비자심리지수(지역), 예금은행 가계대출·원화대출금 잔액,
  은행 연체율(원화대출·가계·중소기업), 지가변동률, 미분양주택
- 시도 연간: 가구당 경상소득·자산·부채·순자산(가계금융복지조사, 한국은행·통계청·금융감독원 공동)
항목 코드는 ECOS 항목 목록(StatisticItemList)으로 이름을 확인해 고른다.
인증키: 환경변수 ECOS_API_KEY(GitHub 저장소 비밀값). 키는 기록에 남기지 않는다.
실행: python scripts/fetch_ecos_econ.py
"""
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone, timedelta
from pathlib import Path

KEY = os.environ.get("ECOS_API_KEY", "").strip()
OUT = Path(__file__).resolve().parent.parent / "data" / "ecos" / "econ.json"
KST = timezone(timedelta(hours=9))
NOW = datetime.now(KST)
M0, M1 = "196001", NOW.strftime("%Y%m")  # 자료마다 공표 첫 달부터(없는 앞쪽은 비어 온다)
A0, A1 = "1960", NOW.strftime("%Y")
# ECOS 지역 이름 → 사이트 지역 번호(시도). 합친 권역·지역본부 도시는 이름 그대로 둔다
SIDO = {"서울": "11", "부산": "21", "대구": "22", "인천": "23", "광주": "24", "대전": "25", "울산": "26", "세종": "29", "경기": "31",
        "강원": "32", "충북": "33", "충남": "34", "전북": "35", "전남": "36", "경북": "37", "경남": "38", "제주": "39", "전국": "00"}


def get(path, tries=4):
    url = "https://ecos.bok.or.kr/api/" + path.replace("{KEY}", KEY)
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "gbstatistics.kr data update"}), timeout=90) as r:
                d = json.loads(r.read().decode("utf-8"))
            if "RESULT" in d:
                code = d["RESULT"].get("CODE")
                if code == "INFO-200":  # 자료 없음
                    return {}
                raise RuntimeError(str(code) + " " + d["RESULT"].get("MESSAGE", ""))
            return d
        except Exception as e:  # 잠시 뒤 다시
            last = e
            time.sleep(2 + 3 * i)
    raise RuntimeError("ECOS 요청 실패: " + path.split("/")[0] + " " + str(last)[:200])


def items(stat):
    out, s = [], 1
    while True:
        d = get(f"StatisticItemList/{{KEY}}/json/kr/{s}/{s + 999}/{stat}").get("StatisticItemList", {})
        out += d.get("row", [])
        s += 1000
        if s > d.get("list_total_count", 0):
            return out


def search(stat, cyc, t0, t1, *codes):
    path = f"StatisticSearch/{{KEY}}/json/kr/1/100000/{stat}/{cyc}/{t0}/{t1}/" + "/".join(codes)
    rows = get(path).get("StatisticSearch", {}).get("row", [])
    t, v, name, unit = [], [], None, None
    for r in rows:
        try:
            x = float(r["DATA_VALUE"])
        except (TypeError, ValueError):
            continue
        t.append(r["TIME"]); v.append(x)
        name = name or r.get("STAT_NAME"); unit = unit or r.get("UNIT_NAME")
    # 같은 시점이 두 번 나오면 항목(평균·말일, 원화·달러 기준 등)을 덜 골라 계열이 섞인 것이다 → 저장하지 않고 멈춘다
    if len(set(t)) != len(t):
        raise RuntimeError("계열이 섞임(항목 코드를 더 지정해야 함): " + stat + " " + "/".join(codes))
    return {"t": t, "v": v, "table": name, "unit": unit}


def codes_of(lst, grp=None, cycle=None):
    seen, out = set(), []
    for r in lst:
        if grp and r["GRP_NAME"] != grp:
            continue
        if cycle and r.get("CYCLE") != cycle:
            continue
        if r["ITEM_CODE"] in seen:
            continue
        seen.add(r["ITEM_CODE"]); out.append((r["ITEM_CODE"], r["ITEM_NAME"].strip()))
    return out


def mnext(t):
    y, m = int(t[:4]), int(t[4:])
    return "%d%02d" % (y + (m == 12), 1 if m == 12 else m + 1)


def cpi_items():
    """소비자물가지수 품목 전체(월별): 대분류·중분류·품목을 부모 코드로 잇고, 공표 첫 달부터 받는다 → data/ecos/cpi_items.json"""
    lst = [r for r in items("901Y009") if r.get("CYCLE") == "M"]
    seen, out = set(), []
    for r in lst:
        c = r["ITEM_CODE"]
        if c in seen:
            continue
        seen.add(c)
        s = search("901Y009", "M", M0, M1, c)
        if not s["t"]:
            continue
        rec = {"c": c, "n": r["ITEM_NAME"].strip(), "p": r.get("P_ITEM_CODE") or "", "w": r.get("WEIGHT") or "", "s": s["t"][0], "e": s["t"][-1]}
        ok = all(mnext(a) == b for a, b in zip(s["t"], s["t"][1:]))  # 달이 빠짐없이 이어지면 값만 담는다
        rec["v"] = [round(x, 3) for x in s["v"]]
        if not ok:
            rec["t"] = s["t"]
        out.append(rec)
    p = OUT.parent / "cpi_items.json"
    p.write_text(json.dumps({"meta": {"built": NOW.strftime("%Y-%m-%d"), "stat": "901Y009", "name": "소비자물가지수(품목별, 2020=100)", "org": "한국은행 경제통계시스템(ECOS)·국가데이터처"}, "items": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("cpi_items", len(out), "items", p.stat().st_size, "bytes")


def probe():
    """PROBE=1: 통계표 목록에서 금·원유·유가·원자재·국제상품 관련 표와 그 항목을 찾아 화면에만 적는다(저장하지 않음)."""
    rows, s = [], 1
    while True:
        d = get(f"StatisticTableList/{{KEY}}/json/kr/{s}/{s + 999}").get("StatisticTableList", {})
        rows += d.get("row", [])
        s += 1000
        if s > d.get("list_total_count", 0):
            break
    print("tables", len(rows))
    pat = re.compile(r"(원유|유가|원자재|국제상품|국제 상품|상품가격|귀금속|금시세|금 가격|금가격|^금$|\(금\)|국제금|금\s*\(|비철|곡물)")
    hits = [r for r in rows if pat.search(r.get("STAT_NAME") or "")]
    for r in hits:
        print("TABLE", r.get("STAT_CODE"), r.get("P_STAT_CODE"), r.get("CYCLE"), r.get("SRCH_YN"), r.get("STAT_NAME"), r.get("ORG_NAME"), flush=True)
    for r in hits:
        if r.get("SRCH_YN") != "Y":
            continue
        try:
            for it in items(r["STAT_CODE"]):
                print("ITEM", r["STAT_CODE"], it.get("GRP_NAME"), it.get("ITEM_CODE"), it.get("ITEM_NAME"), it.get("P_ITEM_CODE"), it.get("CYCLE"), it.get("START_TIME"), it.get("END_TIME"), it.get("UNIT_NAME"), it.get("DATA_CNT"), flush=True)
        except Exception as e:  # noqa: BLE001
            print("ITEM-ERR", r["STAT_CODE"], str(e)[:200])


def main():
    if not KEY:
        sys.exit("ECOS_API_KEY is empty")
    if os.environ.get("PROBE", "").strip():
        probe()
        return
    D = {"meta": {"built": NOW.strftime("%Y-%m-%d"), "org": "한국은행 경제통계시스템(ECOS)",
                  "note": "자료마다 한국은행 경제통계시스템이 공개한 가장 이른 시점부터 받는다. 지역 경기·소비자 심리는 한국은행 지역본부 조사(권역·도시 단위 포함)."},
         "nat": {}, "reg": {}, "ann": {}}

    def nat(key, label, stat, cyc, *codes, unit=None, start=None):
        s = search(stat, cyc, start or (M0 if cyc == "M" else A0), M1 if cyc == "M" else A1, *codes)
        if s["t"]:
            D["nat"][key] = {"name": label, "unit": unit or s["unit"], "stat": stat, "table": s["table"], "t": s["t"], "v": s["v"]}
            print("nat", key, len(s["t"]), s["t"][-1])

    nat("rate", "한국은행 기준금리", "722Y001", "M", "0101000", unit="연%")
    nat("cpi", "소비자물가지수(총지수)", "901Y009", "M", "0", unit="2020=100")
    # 물가 계산기용: 소비자물가 총지수를 공표 첫해(1965년)부터
    nat("cpi_all", "소비자물가지수(총지수, 1965년부터)", "901Y009", "M", "0", unit="2020=100", start="196501")
    for code, nm in codes_of(items("901Y009"), "계정항목", "M"):
        if nm in ("식료품 및 비주류음료", "주택, 수도, 전기 및 연료", "교통", "음식 및 숙박"):
            nat("cpi_" + code, "소비자물가지수(" + nm + ")", "901Y009", "M", code, unit="2020=100")
    nat("ppi", "생산자물가지수(총지수)", "404Y014", "M", "*AA", unit="2020=100")
    nat("xpi", "수출물가지수(총지수, 원화기준)", "402Y014", "M", "*AA", "W", unit="2020=100")
    nat("mpi", "수입물가지수(총지수, 원화기준)", "401Y015", "M", "*AA", "W", unit="2020=100")
    for code, nm in [("0000001", "원/미국달러"), ("0000053", "원/위안"), ("0000002", "원/일본엔(100엔)"), ("0000003", "원/유로")]:
        nat("fx_" + code, nm + " 환율(매매기준율, 월평균)", "731Y004", "M", code, "0000100", unit="원")
    nat("kospi", "코스피 지수(월말 종가)", "901Y014", "M", "1070000", unit="1980.1.4=100")
    nat("kosdaq", "코스닥 지수(월말 종가)", "901Y014", "M", "2090000", unit="1996.7.1=1000")
    # 국제상품가격(국제통화기금 자료): 원유(WTI·Dubai·Brent)·천연가스·유연탄·농산물·금·비철금속 등 표에 있는 품목 전부
    for code, nm in codes_of(items("902Y003"), "계정항목", "M"):
        nat("cm_" + code, re.sub(r"\s*-\s*", " ", nm).strip(), "902Y003", "M", code)
    nat("exp", "수출금액(통관 기준)", "901Y118", "M", "T002")
    nat("imp", "수입금액(통관 기준)", "901Y118", "M", "T004")
    nat("esi", "경제심리지수(순환변동치)", "513Y001", "M", "E2000")
    nat("ccsi", "소비자심리지수", "511Y002", "M", "FME")
    for code, nm in [("99988", "전산업"), ("C0000", "제조업"), ("Y9900", "비제조업")]:
        nat("bsi_" + code, "업황 실적 BSI(" + nm + ")", "512Y013", "M", code, "AA")

    def reg(key, label, stat, cyc, before, region_grp, after=(), unit=None):
        lst = items(stat)
        out = {}
        for rc, rn in codes_of(lst, region_grp, cyc):
            s = search(stat, cyc, M0 if cyc == "M" else A0, M1 if cyc == "M" else A1, *before, rc, *after)
            if s["t"]:
                out[rn] = {"id": SIDO.get(rn), "t": s["t"], "v": s["v"]}
                unit = unit or s["unit"]
        if out:
            D["reg"][key] = {"name": label, "unit": unit, "stat": stat, "regions": out}
            print("reg", key, len(out), "regions")

    reg("bsi_m", "제조업 업황 BSI(실적)", "512Y019", "M", ["AA"], "지역")
    reg("bsi_s", "비제조업 업황 BSI(실적)", "512Y019", "M", ["BA"], "지역")
    reg("ccsi", "소비자심리지수(지역)", "511Y004", "M", ["FME"], "지역")
    reg("hh_loan", "예금은행 가계대출 잔액", "151Y003", "M", ["1111000"], "지역코드", unit="십억원")
    reg("loan", "예금은행 원화대출금 잔액", "141Y003", "M", ["200000"], "지역코드", ["0950"], unit="십억원")
    reg("dq_all", "은행 원화대출금 연체율", "141Y005", "M", ["R8AB00"], "지역코드", ["0960"], unit="%")
    reg("dq_hh", "은행 가계대출 연체율", "141Y005", "M", ["R5AB00"], "지역코드", ["0960"], unit="%")
    reg("dq_sme", "은행 중소기업대출 연체율", "141Y005", "M", ["R4AB12"], "지역코드", ["0960"], unit="%")
    # 지가변동률·미분양: 지역이 항목 이름
    for key, label, stat, unit in [("land", "지가변동률(전월 대비)", "901Y064", "%"), ("unsold", "미분양주택", "901Y074", "호")]:
        out = {}
        for rc, rn in codes_of(items(stat), None, "M"):
            s = search(stat, "M", M0, M1, rc)
            if s["t"]:
                out[rn] = {"id": SIDO.get(rn), "t": s["t"], "v": s["v"]}
        if out:
            D["reg"][key] = {"name": label, "unit": unit, "stat": stat, "regions": out}
            print("reg", key, len(out))
    # 시도 가계 자산·부채·소득(연간)
    lst = items("903Y201")
    for code, nm in codes_of(lst, "자산, 부채, 소득 분류별", "A"):
        if nm.split("(")[0] not in ("경상소득", "자산", "부채", "순자산액", "금융부채"):
            continue
        out = {}
        for rc, rn in codes_of(lst, "시도별", "A"):
            s = search("903Y201", "A", A0, A1, "T01", "A0100", rc, code)
            if s["t"]:
                out[rn] = {"id": SIDO.get(rn), "t": s["t"], "v": s["v"]}
        if out:
            D["ann"]["hh_" + code] = {"name": "가구당 " + nm, "unit": "만원", "stat": "903Y201", "regions": out}
            print("ann", code, nm, len(out))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(D, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    cpi_items()
    print("wrote", OUT, OUT.stat().st_size, "bytes", "nat", len(D["nat"]), "reg", len(D["reg"]), "ann", len(D["ann"]))


if __name__ == "__main__":
    main()
