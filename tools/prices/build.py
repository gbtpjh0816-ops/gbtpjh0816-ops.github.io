"""지역 물가 화면 자료 만들기 → data/ecos/prices_region.json, data/ecos/prices/<시도 코드>.json, data/ecos/prices/gb_hist.json

실행: python3 tools/prices/build.py   (표준 라이브러리만 씀)
입력(GitHub 작업으로 받아 둔 원자료, data/raw/place/)
- kosis_cpi_DT_1J22003  국가데이터처 소비자물가조사 「소비자물가지수(2020=100)」 시도별 총지수, 1965년 1월~
- kosis_cpi_DT_1J22001  「지출목적별 소비자물가지수(품목포함, 2020=100)」 시도별 581개 분류(12대 지출목적~품목)
- kosis_cpi_DT_1J22002  「품목성질별 소비자물가지수(2020=100)」 시도별 26개 분류(농축수산물·공업제품·석유류·서비스·외식 등)
- kosis_cpi_DT_1J22005  「생활물가지수(2020=100)」 시도별 묶음 지수(생활물가지수·식품·식품 이외·전월세 등)
- kosis_cpi_DT_1J22004  「신선식품지수(2020=100)」 시도별 묶음 지수(신선식품·신선어개·신선채소·신선과실 등)
- kosis_cpi_DT_1YL20581 「소비자물가 등락률(시도/시)」 — 화면에서 계산하는 1년 전 대비 상승률과 맞춰 보는 데만 씀
- gb_table_price        경상북도_밥상물가 정보조회(공공데이터포털 15143783) — 값에 날짜가 없어 받은 달로 적고 달마다 쌓은 것
- gb_table_price_hist   경상북도 물가정보 누리집 '밥상물가' 월별 표(누리집이 공표한 2009년 12월~2025년 1월)
값은 받은 그대로 담고(지수는 소수 셋째 자리까지 공표값), 상승률·순위·격차는 화면이 계산한다.
품목 지수는 시도마다 있는 품목이 달라(지역에서 조사하지 않는 품목은 공표 없음) 있는 것만 담는다.
"""
import csv
import gzip
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data/raw/place"
OUT = ROOT / "data/ecos/prices_region.json"
DIR = ROOT / "data/ecos/prices"
KST = timezone(timedelta(hours=9))

SHORT = {"전국": "전국", "서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천", "광주광역시": "광주", "대전광역시": "대전",
         "울산광역시": "울산", "세종특별자치시": "세종", "경기도": "경기", "강원특별자치도": "강원", "강원도": "강원", "충청북도": "충북", "충청남도": "충남",
         "전북특별자치도": "전북", "전라북도": "전북", "전라남도": "전남", "경상북도": "경북", "경상남도": "경남", "제주특별자치도": "제주", "전남광주통합특별시": "전남광주"}
ORDER = ["T10", "T11", "T12", "T13", "T14", "T15", "T16", "T17", "T18", "T21", "T31", "T41", "T51", "T61", "T71", "T81", "T90", "T96", "T19"]
# (분류 글자, 통계표, 분류 이름, 총지수 코드 — 총지수는 DT_1J22003 하나로 담는다)
TABLES = [("I", "DT_1J22001", "지출목적별(품목 포함)", "0"), ("J", "DT_1J22002", "품목성질별", "00"),
          ("P", "DT_1J22005", "생활물가지수", "000"), ("L", "DT_1J22004", "신선식품지수", "00")]
TNAME = {"DT_1J22003": "소비자물가지수(2020=100)", "DT_1J22001": "지출목적별 소비자물가지수(품목포함, 2020=100)",
         "DT_1J22002": "품목성질별 소비자물가지수(2020=100)", "DT_1J22005": "생활물가지수(2020=100)", "DT_1J22004": "신선식품지수(2020=100)",
         "DT_1YL20581": "소비자물가 등락률(시도/시)"}


def kurl(tbl):
    return "https://kosis.kr/statHtml/statHtml.do?orgId=101&tblId=" + tbl


def rows(name):
    p = RAW / (name + ".csv.gz")
    if not p.exists():
        return None
    with gzip.open(p, "rt", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def stream(name):
    """큰 원자료(지출목적별 품목 지수는 450만 줄 남짓)는 한 줄씩 읽는다(한꺼번에 올리면 메모리가 모자람)."""
    p = RAW / (name + ".csv.gz")
    with gzip.open(p, "rt", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            yield r


def meta(tbl):
    p = RAW / ("kosis_cpi_%s_meta.json" % tbl)
    return json.loads(p.read_text(encoding="utf-8"))["items"] if p.exists() else []


def mi(t):
    return int(t[:4]) * 12 + int(t[4:6]) - 1


def tof(m):
    return "%d%02d" % (m // 12, m % 12 + 1)


def num(x):
    try:
        v = float(str(x).replace(",", ""))
    except (TypeError, ValueError):
        return None
    return int(v) if v.is_integer() else v


def pack(d):
    """{YYYYMM: 값} → [첫 달, 값, 값, …](빠진 달은 null)"""
    if not d:
        return None
    ks = sorted(d)
    a, b = mi(ks[0]), mi(ks[-1])
    return [ks[0]] + [d.get(tof(m)) for m in range(a, b + 1)]


def disp(n):
    """공표 이름 앞의 지출목적 번호(예: '01.1 ', '12.4~7 ')를 뗀 화면용 이름"""
    return re.sub(r"^\d+(\.\d+)?(~\d+)?\s+", "", n).replace(" · ", "·").strip()


def main():
    tot_rows = rows("kosis_cpi_DT_1J22003")
    if not tot_rows:
        raise SystemExit("소비자물가지수(DT_1J22003) 원자료가 없습니다.")
    regs = {}
    ser = {}  # 시도 코드 → {분류 키 → {YYYYMM: 값}}
    for r in tot_rows:
        v = num(r["DT"])
        if v is None:
            continue
        regs[r["C1"]] = r["C1_NM"]
        ser.setdefault(r["C1"], {}).setdefault("0", {})[r["PRD_DE"]] = v
    latest = max(max(s["0"]) for s in ser.values())
    items = [{"c": "0", "n": "총지수", "k": "T"}]
    check = {}
    have = {}
    for k, tbl, cname, root in TABLES:
        if not (RAW / ("kosis_cpi_%s.csv.gz" % tbl)).exists():
            have[k] = False
            continue
        have[k] = True
        mt = [x for x in meta(tbl) if x[0] not in ("ITEM", "C")]
        names = {x[1]: x[2] for x in mt}
        for x in mt:
            c = x[1]
            if c == root:
                continue
            p = x[3] if x[3] and x[3] != root else None
            it = {"c": k + ":" + c, "n": disp(x[2]), "k": k}
            if disp(x[2]) != x[2]:
                it["o"] = x[2]
            if p:
                it["p"] = k + ":" + p
            items.append(it)
        diff = n = 0
        for r in stream("kosis_cpi_" + tbl):
            n += 1
            v = num(r["DT"])
            if v is None:
                continue
            c = r["C2"]
            if c not in names:
                names[c] = r["C2_NM"]
                items.append({"c": k + ":" + c, "n": disp(r["C2_NM"]), "k": k})
            if c == root:  # 총지수는 DT_1J22003 값과 같은지 맞춰 본다
                t0 = ser.get(r["C1"], {}).get("0", {}).get(r["PRD_DE"])
                if t0 is not None and abs(t0 - v) > 1e-9:
                    diff += 1
                continue
            ser.setdefault(r["C1"], {}).setdefault(k + ":" + c, {})[r["PRD_DE"]] = v
        check[tbl] = {"rows": n, "총지수_다름": diff}
    # 화면 계산(1년 전 대비)과 공표 등락률 맞춰 보기
    rate = rows("kosis_cpi_DT_1YL20581") or []
    nm2c = {v: k for k, v in regs.items()}
    ok = bad = 0
    bad_ex = []
    for r in rate:
        c = nm2c.get(r["C1_NM"])
        s = ser.get(c, {}).get("0", {})
        t, v = r["PRD_DE"], num(r["DT"])
        p = s.get(tof(mi(t) - 12))
        if c is None or v is None or p is None or s.get(t) is None:
            continue
        g = round((s[t] / p - 1) * 100 + 1e-9, 1)
        if abs(g - v) < 0.051:
            ok += 1
        else:
            bad += 1
            if len(bad_ex) < 5:
                bad_ex.append([r["C1_NM"], t, v, g])
    check["DT_1YL20581"] = {"맞음": ok, "다름": bad, "예": bad_ex}
    # 시도 순서
    codes = [c for c in ORDER if c in regs] + sorted(c for c in regs if c not in ORDER)
    R = [[c, regs[c], SHORT.get(regs[c], regs[c])] for c in codes]
    # 쓰이는 분류만(어느 시도에도 값이 없는 분류는 뺀다), 첫·끝 달
    used = {}
    for c in codes:
        for key, d in ser[c].items():
            if d:
                a, b = min(d), max(d)
                u = used.setdefault(key, [a, b])
                u[0], u[1] = min(u[0], a), max(u[1], b)
    items = [it for it in items if it["c"] in used]
    for it in items:
        it["s"], it["e"] = used[it["c"]]
    seen, uniq = set(), []
    for it in items:
        if it["c"] not in seen:
            seen.add(it["c"])
            uniq.append(it)
    items = uniq
    # 최근 달·전월·1년 전 값(시도 순서대로) — 지도·순위·품목 비교용
    m1, m12 = tof(mi(latest) - 1), tof(mi(latest) - 12)
    snap = {}
    for it in items:
        arr = []
        for c in codes:
            d = ser[c].get(it["c"], {})
            arr += [d.get(latest), d.get(m1), d.get(m12)]
        if any(x is not None for x in arr):
            snap[it["c"]] = arr
    DIR.mkdir(parents=True, exist_ok=True)
    # 묶음 지수(총지수·품목성질별·생활물가·신선식품)는 모든 시도를 한 파일에(시도 비교 CSV용)
    agg = {}
    for it in items:
        if it["k"] in ("T", "J", "P", "L"):
            agg[it["c"]] = {c: pack(ser[c].get(it["c"])) for c in codes if ser[c].get(it["c"])}
    (DIR / "agg.json").write_text(json.dumps({"regions": codes, "s": agg}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for c in codes:
        out = {"c": c, "n": regs[c], "s": {key: pack(d) for key, d in sorted(ser[c].items()) if d}}
        (DIR / (c + ".json")).write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # 경상북도 밥상물가(오픈API, 받은 달)
    gb = None
    g = rows("gb_table_price")
    if g:
        months = sorted({r["받은달"] for r in g})
        its, rg = [], []
        for r in sorted(g, key=lambda r: (int(r["no"]) if r["no"].isdigit() else 99)):
            if r["품목"] not in its:
                its.append(r["품목"])
        for r in g:
            if r["지역"] not in rg:
                rg.append(r["지역"])
        val = {}
        got = {}
        for r in g:
            v = num(r["값"])
            val.setdefault(r["받은달"], {}).setdefault(r["품목"], {})[r["지역"]] = v if v else None
            got[r["받은달"]] = r["받은날"]
        gb = {"months": months, "got": got, "items": its, "regions": rg,
              "v": {m: {i: [val[m].get(i, {}).get(x) for x in rg] for i in its} for m in months},
              "src": "경상북도 「경상북도_밥상물가 정보조회」(공공데이터포털 15143783, 오픈API)", "url": "https://www.data.go.kr/data/15143783/openapi.do"}
    # 경상북도 물가정보 누리집 밥상물가(2009년 12월~)
    gbh = None
    h = rows("gb_table_price_hist")
    if h:
        lg = {}
        try:
            lg = json.loads((RAW / "log_gb_table_price_hist.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass
        months = sorted({r["조사월"] for r in h})
        days = {r["조사월"]: r["조사일"] for r in h}
        its, rg = [], []
        for r in h:
            if r["품목"] not in its:
                its.append(r["품목"])
            if r["지역"] not in rg:
                rg.append(r["지역"])
        rg = [x for x in rg if x == "경상북도"] + [x for x in rg if x != "경상북도"]
        val = {}
        for r in h:
            v = num(r["값"])
            val.setdefault(r["품목"], {}).setdefault(r["지역"], {})[r["조사월"]] = v if v else None  # 0은 그달 조사 값이 없는 칸
        units = {}
        for u in lg.get("units") or []:
            if " : " in u:
                a, b = u.split(" : ", 1)
                for i in its:
                    if re.sub(r"\s+", "", a).startswith(re.sub(r"\s+", "", i)):
                        units.setdefault(i, (a.strip(), b.strip()))
        gbh = {"months": months, "days": [days[m] for m in months], "items": its, "regions": rg,
               "units": {i: list(u) for i, u in units.items()},
               "v": {i: {x: [val.get(i, {}).get(x, {}).get(m) for m in months] for x in rg} for i in its},
               "src": "경상북도 물가정보 누리집 「밥상물가」(민생경제과)", "url": "https://www.gb.go.kr/open_content/mulga/mulga_gb/pages/table_price/table_price.jsp"}
        (DIR / "gb_hist.json").write_text(json.dumps(gbh, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    src = [{"tbl": t, "name": TNAME[t], "url": kurl(t)} for t in ["DT_1J22003", "DT_1J22001", "DT_1J22002", "DT_1J22005", "DT_1J22004"] if t == "DT_1J22003" or have.get({"DT_1J22001": "I", "DT_1J22002": "J", "DT_1J22005": "P", "DT_1J22004": "L"}[t])]
    D = {"meta": {"built": datetime.now(KST).strftime("%Y-%m-%d"), "latest": latest, "base": "2020=100", "org": "국가데이터처 「소비자물가조사」(국가통계포털)",
                  "src": src, "check": check, "have": have,
                  "gbh": {"first": gbh["months"][0], "last": gbh["months"][-1], "n": len(gbh["months"])} if gbh else None},
         "regions": R, "cats": [{"k": k, "tbl": t, "n": n} for k, t, n, _ in TABLES if have.get(k)], "items": items,
         "snap": {"t": [latest, m1, m12], "v": snap}, "gb": gb}
    OUT.write_text(json.dumps(D, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("prices_region.json", OUT.stat().st_size, "bytes · 시도", len(codes), "· 분류", len(items), "· 최근", latest)
    print("check", json.dumps(check, ensure_ascii=False))
    for c in codes:
        print(" ", c, (DIR / (c + ".json")).stat().st_size)


if __name__ == "__main__":
    main()
