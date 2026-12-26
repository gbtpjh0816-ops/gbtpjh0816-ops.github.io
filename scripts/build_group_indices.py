"""업종·본사 지역별 주가지수 → data/market/groups.json

data/market/hist(종목별 일별 종가)와 stocks.json(상장주식수·시장·업종·본사 소재지)으로
업종(한국표준산업분류 중분류)·시장·본사 시도별 시가총액 가중 지수를 만든다.
  - 날마다 '전날과 오늘 모두 종가가 있는 구성 종목'의 (현재 상장주식수 × 종가) 합계 비율로 지수를 이어 붙인다(연쇄 방식).
  - 상장주식수는 현재 값을 과거에도 쓴다(기간 중 증자·감자 미반영).
  - 종가는 수정주가(액면분할·병합·무상증자·감자 등 한국거래소 기준가 조정 반영, data/market/adj.json)로 바꿔 쓴다.
  - 그래도 하루 변동이 가격제한폭(±30%)을 넘는 종목은 조정 정보가 빠진 것으로 보고 그날 계산에서 뺀다.
  - 2020년 첫 거래일 = 100. 화면용으로 주 마지막 거래일 값만 저장하고, 연도별 수익률은 일별 지수로 계산한다.
검증: 같은 방식으로 만든 유가증권시장 전체 지수를 한국은행 ECOS 코스피와 견준 결과를 meta.check 에 남긴다.
표준 라이브러리만 쓴다.
"""
import json
import math
from datetime import date
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import adjlib  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
# 5극3특(지방시대위원회 「5극3특 국가균형성장 추진전략」, 2025.9.30)
KW = {"sd": ("수도권", {"11", "23", "31"}), "dn": ("동남권", {"21", "26", "38"}), "dg": ("대경권", {"22", "37"}),
      "jb": ("중부권", {"25", "29", "33", "34"}), "hn": ("호남권", {"24", "36"}),
      "gw": ("강원특별자치도", {"32"}), "jn": ("전북특별자치도", {"35"}), "jj": ("제주특별자치도", {"39"})}
SIDO_NM = {"11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주", "25": "대전", "26": "울산", "29": "세종", "31": "경기",
           "32": "강원", "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북", "38": "경남", "39": "제주"}
M = ROOT / "data" / "market"
NS = 50
JUMP = 0.305


def main():
    st = json.loads((M / "stocks.json").read_text(encoding="utf-8"))
    C = {c: i for i, c in enumerate(st["cols"])}
    info = {}
    for r in st["rows"]:
        info[r[C["종목코드"]]] = {
            "m": str(r[C["시장(0 유가증권·1 코스닥)"]]),
            "sh": r[C["상장주식수(주)"]] or 0,
            "ind2": str(r[C["업종 코드(한국표준산업분류)"]] or "")[:2],
            "sido": str(r[C["본사 시도 코드"]] or ""),
            "cap": r[C["시가총액(억 원)"]] or 0,
            "sgg": str(r[C["본사 시군구"]] or ""),
        }
    # 종목별 일별 종가
    px, dates = {}, set()
    for yd in sorted((M / "hist").iterdir()):
        for f in sorted(yd.glob("*.json")):
            j = json.loads(f.read_text(encoding="utf-8"))
            for code, arr in j["s"].items():
                if code not in info:
                    continue
                d = px.setdefault(code, {})
                for t, v in zip(j["d"], arr):
                    if v is not None and v > 0:
                        d[t] = v
                        dates.add(t)
    D = sorted(dates)
    ev = adjlib.load()  # 수정주가(액면분할·병합·무상증자·감자 등 기준가 조정 반영)
    px = {c: adjlib.adjust_map(ev.get(c), d) for c, d in px.items()}
    # 묶음 정의
    groups = {}

    def add(gid, name, kind, mkt, key):
        groups[gid] = {"name": name, "kind": kind, "mkt": mkt, "codes": [c for c, x in info.items() if key(x)]}

    add("mkt-0", "유가증권시장 전체", "market", "0", lambda x: x["m"] == "0")
    add("mkt-1", "코스닥시장 전체", "market", "1", lambda x: x["m"] == "1")
    add("mkt-all", "전체 시장", "market", "all", lambda x: True)
    inds = sorted({x["ind2"] for x in info.values() if x["ind2"]})
    for k in inds:
        for m, nm in (("all", ""), ("0", "코스피 "), ("1", "코스닥 ")):
            add("ind-%s-%s" % (m, k), nm + st["ind"].get(k, k), "ind", m, lambda x, k=k, m=m: x["ind2"] == k and (m == "all" or x["m"] == m))
    for s in sorted({x["sido"] for x in info.values() if x["sido"]}):
        add("sido-" + s, s, "sido", "all", lambda x, s=s: x["sido"] == s)
    for k, (nm, sids) in KW.items():
        add("kw-" + k, nm, "kw", "all", lambda x, sids=sids: x["sido"] in sids)
    groups = {g: v for g, v in groups.items() if len(v["codes"]) >= 3}

    # 종목별 날짜 i(1..)의 (주식수×오늘 종가, 주식수×어제 종가) — 둘 다 있고 ±30% 이내일 때만
    from array import array
    nD = len(D)
    AB = {}
    for c, p in px.items():
        sh = info[c]["sh"]
        if not sh:
            continue
        A = array("d", bytes(8 * nD)); B = array("d", bytes(8 * nD)); ok = False
        for i in range(1, nD):
            v0, v1 = p.get(D[i - 1]), p.get(D[i])
            if v0 is None or v1 is None or abs(v1 / v0 - 1) > JUMP:
                continue
            A[i] = sh * v1; B[i] = sh * v0; ok = True
        if ok:
            AB[c] = (A, B)

    def build_fast(codes):
        sa = [0.0] * nD; sb = [0.0] * nD
        for c in codes:
            ab = AB.get(c)
            if not ab:
                continue
            A, B = ab
            for i in range(1, nD):
                b = B[i]
                if b:
                    sa[i] += A[i]; sb[i] += b
        idx = [100.0]
        for i in range(1, nD):
            idx.append(idx[-1] * (sa[i] / sb[i]) if sb[i] > 0 else idx[-1])
        return idx

    # 날마다 종목별 비율(점프 제외)과 시가총액(검증용 원래 방식)
    def build(codes):
        idx = [100.0]
        n_used = []
        for i in range(1, len(D)):
            t0, t1 = D[i - 1], D[i]
            a = b = 0.0
            k = 0
            for c in codes:
                p = px.get(c)
                if not p:
                    continue
                v0, v1 = p.get(t0), p.get(t1)
                if v0 is None or v1 is None or abs(v1 / v0 - 1) > JUMP:
                    continue
                sh = info[c]["sh"]
                a += sh * v1
                b += sh * v0
                k += 1
            idx.append(idx[-1] * (a / b) if b > 0 else idx[-1])
            n_used.append(k)
        return idx

    # 주 마지막 거래일
    wk = []
    for i, t in enumerate(D):
        y, mo, dd = int(t[:4]), int(t[4:6]), int(t[6:])
        key = date(y, mo, dd).isocalendar()[:2]
        if wk and wk[-1][0] == key:
            wk[-1] = (key, i)
        else:
            wk.append((key, i))
    wi = [i for _, i in wk]
    years = sorted({t[:4] for t in D})
    out = {}
    def pack(v, idx):
        yr = {}
        for y in years:
            yr[y] = round((idx[YL[y]] / idx[YB[y]] - 1) * 100, 3)
        return {"name": v["name"], "kind": v["kind"], "mkt": v["mkt"], "n": len(v["codes"]),
                "cap": round(sum(info[c]["cap"] for c in v["codes"])),
                "w": [round(idx[i], 2) for i in wi], "yr": yr, "last": round(idx[-1], 4)}
    YL, YB = {}, {}
    for y in years:
        YL[y] = max(i for i, t in enumerate(D) if t[:4] == y)
        prev = [i for i, t in enumerate(D) if t[:4] < y]
        YB[y] = prev[-1] if prev else 0
    # 빠른 계산 = 원래 방식 확인(유가증권시장 전체)
    slow, fast = build(groups["mkt-0"]["codes"]), build_fast(groups["mkt-0"]["codes"])
    assert max(abs(a / b - 1) for a, b in zip(slow, fast)) < 1e-9, "빠른 계산 불일치"
    for g, v in groups.items():
        idx = build_fast(v["codes"])
        yr = {}
        for y in years:
            last = max(i for i, t in enumerate(D) if t[:4] == y)
            prev = [i for i, t in enumerate(D) if t[:4] < y]
            base = prev[-1] if prev else 0
            yr[y] = round((idx[last] / idx[base] - 1) * 100, 3)
        out[g] = {"name": v["name"], "kind": v["kind"], "mkt": v["mkt"], "n": len(v["codes"]),
                  "cap": round(sum(info[c]["cap"] for c in v["codes"])),
                  "w": [round(idx[i], 3) for i in wi], "yr": yr, "last": round(idx[-1], 4)}
        if g == "mkt-0":
            kospi_mine = idx

    # 검증: 코스피
    dl = json.loads((M / "daily_long.json").read_text(encoding="utf-8"))["s"]["kospi"]
    kp = {t: v for t, v in zip(dl["t"], dl["v"]) if v is not None}
    common = [i for i, t in enumerate(D) if t in kp]
    r1, r2 = [], []
    for a, b in zip(common, common[1:]):
        if b == a + 1:
            r1.append(kospi_mine[b] / kospi_mine[a] - 1)
            r2.append(kp[D[b]] / kp[D[a]] - 1)
    m1, m2 = sum(r1) / len(r1), sum(r2) / len(r2)
    cov = sum((x - m1) * (y - m2) for x, y in zip(r1, r2))
    corr = cov / math.sqrt(sum((x - m1) ** 2 for x in r1) * sum((y - m2) ** 2 for y in r2))
    te = math.sqrt(sum((x - y) ** 2 for x, y in zip(r1, r2)) / len(r1)) * math.sqrt(252) * 100
    i0, i1 = common[0], common[-1]
    cum_m = (kospi_mine[i1] / kospi_mine[i0] - 1) * 100
    cum_k = (kp[D[i1]] / kp[D[i0]] - 1) * 100
    check = {"from": D[i0], "to": D[i1], "days": len(r1), "corr": round(corr, 5), "te_annual_pct": round(te, 3),
             "cum_mine_pct": round(cum_m, 2), "cum_kospi_pct": round(cum_k, 2)}
    res = {"meta": {"date": D[-1], "from": D[0], "weeks": [D[i] for i in wi], "years": years, "check": check,
                    "method": "현재 상장주식수 × 수정주가(한국거래소 기준가 조정 반영)의 연쇄 가중 지수(2020년 첫 거래일 = 100), 수정주가로도 하루 ±30% 초과 변동 종목은 그날 제외",
                    "src": "금융위원회 「주식시세정보」(원자료 한국거래소), 업종·본사: 금융감독원 전자공시시스템 상장기업 개황"},
           "g": out}
    # ── 지역(5극3특 권역·시도·시군구)별 파일: 그 지역 본사 상장기업만으로 같은 방식 지수 ──
    gd = M / "grp"
    gd.mkdir(exist_ok=True)
    for f in gd.glob("*.json"):
        f.unlink()
    manifest = {}
    sgg_seq = {}

    def region_file(rid, fname, name, codes, kids):
        sub = {}
        def addg(gid, nm, kind, mkt, cs, minn=3):
            if len(cs) >= minn:
                sub[gid] = {"name": nm, "kind": kind, "mkt": mkt, "codes": cs}
        addg("mkt-all", name + " 전체", "market", "all", codes, 1)
        addg("mkt-0", name + " 코스피", "market", "0", [c for c in codes if info[c]["m"] == "0"])
        addg("mkt-1", name + " 코스닥", "market", "1", [c for c in codes if info[c]["m"] == "1"])
        for k in sorted({info[c]["ind2"] for c in codes if info[c]["ind2"]}):
            addg("ind-all-" + k, st["ind"].get(k, k), "ind", "all", [c for c in codes if info[c]["ind2"] == k])
        for gid, nm, kind, cs in kids:
            addg(gid, nm, kind, "all", cs)
        g = {k: pack(v, build_fast(v["codes"])) for k, v in sub.items()}
        (gd / fname).write_text(json.dumps({"id": rid, "name": name, "g": g}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        manifest[rid] = {"f": fname, "name": name, "n": len(codes), "cap": round(sum(info[c]["cap"] for c in codes))}

    def sgg_kids(sids, codes):
        out = []
        for sd in sids:
            names = sorted({info[c]["sgg"] for c in codes if info[c]["sido"] == sd and info[c]["sgg"]})
            for nm in names:
                cs = [c for c in codes if info[c]["sido"] == sd and info[c]["sgg"] == nm]
                out.append(("sgg-" + sd + "|" + nm, SIDO_NM[sd] + " " + nm, "sgg", cs))
        return out

    for k, (nm, sids) in KW.items():
        codes = [c for c, x in info.items() if x["sido"] in sids]
        kids = [("sido-" + sd, SIDO_NM[sd], "sido", [c for c in codes if info[c]["sido"] == sd]) for sd in sids] + sgg_kids(sids, codes)
        region_file("kw." + k, "kw-" + k + ".json", nm, codes, kids)
    for sd in sorted(SIDO_NM):
        codes = [c for c, x in info.items() if x["sido"] == sd]
        if not codes:
            continue
        region_file("sido." + sd, "sido-" + sd + ".json", SIDO_NM[sd], codes, sgg_kids([sd], codes))
        for i, nm in enumerate(sorted({info[c]["sgg"] for c in codes if info[c]["sgg"]})):
            cs = [c for c in codes if info[c]["sgg"] == nm]
            if len(cs) >= 3:
                region_file("sgg." + sd + "." + nm, "sgg-%s-%02d.json" % (sd, i), SIDO_NM[sd] + " " + nm, cs, [])
    (gd / "index.json").write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("지역 파일", len(manifest))

    (M / "groups.json").write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("묶음", len(out), "주", len(wi), "검증", check)


if __name__ == "__main__":
    main()
