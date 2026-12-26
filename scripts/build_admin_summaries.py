"""관리자 화면용 요약(관리자 금고 대상):
  data/market/world/summary.json  해외 지수·종목별 최근 값과 기간 수익률(해외 증시 화면 표)
  data/market/kis/summary.json    종목별 최근 5·20·60거래일 투자자별 순매수와 공매도 비중(수급·공매도 화면 표)
원자료: scripts/fetch_world_kis.py, scripts/fetch_kis.py 가 받은 파일. 없는 묶음은 건너뛴다.
"""
import gzip
import re
import json
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
M = ROOT / "data" / "market"


def r(v, n=2):
    return None if v is None else round(v, n)


def back(ds, vs, day):
    """day 이전(같은 날 포함) 마지막 값"""
    for i in range(len(ds) - 1, -1, -1):
        if ds[i] <= day and vs[i] is not None:
            return vs[i]
    return None


def shift(day, years=0, months=0):
    y, m = int(day[:4]) - years, int(day[4:6]) - months
    y += (m - 1) // 12
    m = (m - 1) % 12 + 1
    last = (datetime(y + (m // 12), m % 12 + 1, 1) - timedelta(days=1)).day
    return "%04d%02d%02d" % (y, m, min(int(day[6:]), last))


def series_summary(o):
    ds = o["d"]
    cl = [v[3] if v else None for v in o["v"]]
    pairs = [(d, c) for d, c in zip(ds, cl) if c is not None]
    if len(pairs) < 2:
        return None
    ds, cl = [p[0] for p in pairs], [p[1] for p in pairs]
    last, day = cl[-1], ds[-1]

    def ret(b):
        return r((last / b - 1) * 100) if b and b > 0 and b is not None else None
    y1 = shift(day, 1)
    w = [c for d, c in zip(ds, cl) if d > y1]
    out = {"last": day, "close": last, "prev": cl[-2], "r1d": ret(cl[-2]),
           "r1m": ret(back(ds, cl, shift(day, 0, 1))) if ds[0] <= shift(day, 0, 1) else None,
           "r3m": ret(back(ds, cl, shift(day, 0, 3))) if ds[0] <= shift(day, 0, 3) else None,
           "ytd": ret(back(ds, cl, "%d1231" % (int(day[:4]) - 1))) if ds[0] <= "%d1231" % (int(day[:4]) - 1) else None,
           "r1y": ret(back(ds, cl, y1)) if ds[0] <= y1 else None,
           "r3y": ret(back(ds, cl, shift(day, 3))) if ds[0] <= shift(day, 3) else None,
           "r5y": ret(back(ds, cl, shift(day, 5))) if ds[0] <= shift(day, 5) else None,
           "hi52": max(w) if w else None, "lo52": min(w) if w else None, "from": ds[0], "n": len(ds)}
    vol = [v[4] if v else None for v in o["v"]][-20:]
    vol = [x for x in vol if x]
    out["vol20"] = r(sum(vol) / len(vol), 0) if vol else None
    return out


def world():
    W = M / "world"
    mp = W / "meta.json"
    if not mp.exists():
        return
    meta = json.loads(mp.read_text(encoding="utf-8"))
    idx, stk = [], []
    for code, name in meta.get("idx", []):
        p = W / "idx" / (re.sub(r"[^A-Za-z0-9_-]", "_", code) + ".json.gz")
        if not p.exists():
            p = W / "idx" / (code.replace(".", "_").replace("/", "_") + ".json.gz")
        if p.exists() and "#" not in p.name:
            s = series_summary(json.loads(gzip.decompress(p.read_bytes())))
            if s:
                idx.append({"code": code, "name": name, "f": p.relative_to(M).as_posix(), **s})
    for u in meta.get("uni", []):
        p = W / "stk" / u["ex"] / (re.sub(r"[^A-Za-z0-9_-]", "_", u["sym"]) + ".json.gz")
        if not p.exists():  # 아직 옛 이름으로 남은 파일
            p = W / "stk" / u["ex"] / (u["sym"].replace("/", "_").replace(".", "_") + ".json.gz")
        if p.exists():
            s = series_summary(json.loads(gzip.decompress(p.read_bytes())))
            if s:
                stk.append({"ex": u["ex"], "sym": u["sym"], "name": u.get("name"), "en": u.get("en"), "grp": u["grp"], "cap": u.get("cap"), "f": p.relative_to(M).as_posix(), **s})
    out = {"meta": {"built": datetime.now().strftime("%Y-%m-%d %H:%M"), "src": meta.get("src"), "note": meta.get("note"), "n_idx": len(idx), "n_stk": len(stk)}, "idx": idx, "stk": stk}
    (W / "summary.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("해외 요약: 지수 %d · 종목 %d" % (len(idx), len(stk)))


def kis():
    K = M / "kis"
    if not (K / "inv").exists():
        return
    names = {}
    cp = M / "companies.json"
    if cp.exists():
        c = json.loads(cp.read_text(encoding="utf-8"))
        ci, ni, mi = c["cols"].index("종목코드"), c["cols"].index("종목명"), c["cols"].index("시장(0 유가증권·1 코스닥)")
        names = {row[ci]: (row[ni], str(row[mi])) for row in c["rows"]}
    inv, ss = {}, {}
    cols_i = cols_s = None
    for p in sorted((K / "inv").glob("*.json")):
        o = json.loads(p.read_text(encoding="utf-8"))
        cols_i = o["cols"]
        inv.update(o["s"])
    for p in sorted((K / "ssts").glob("*.json")):
        o = json.loads(p.read_text(encoding="utf-8"))
        cols_s = o["cols"]
        ss.update(o["s"])
    if not cols_i:
        return
    ci = {n: i for i, n in enumerate(cols_i)}
    cs = {n: i for i, n in enumerate(cols_s or [])}
    keys = [("frgn", "외국인 순매수 대금(백만 원)"), ("orgn", "기관계 순매수 대금(백만 원)"), ("prsn", "개인 순매수 대금(백만 원)")]
    qkeys = [("pens", "연기금 등 순매수 수량"), ("fin", "금융투자 순매수 수량"), ("trust", "투자신탁 순매수 수량"), ("pe", "사모펀드 순매수 수량"), ("corp", "기타법인 순매수 수량")]
    rows, last_all = [], ""
    for code, d in inv.items():
        ds = sorted(d)
        if not ds:
            continue
        last_all = max(last_all, ds[-1])
        o = {"code": code, "name": (names.get(code) or ("", ""))[0], "m": (names.get(code) or ("", ""))[1], "last": ds[-1], "days": len(ds), "from": ds[0]}
        for n in (5, 20, 60):
            w = ds[-n:]
            for k, col in keys:
                if col in ci:
                    vals = [d[t][ci[col]] for t in w if d[t][ci[col]] is not None]
                    o["%s%d" % (k, n)] = sum(vals) if vals else None
            for k, col in qkeys:
                if col in ci and n == 20:
                    vals = [d[t][ci[col]] for t in w if d[t][ci[col]] is not None]
                    o["%sq20" % k] = sum(vals) if vals else None
            tv = [d[t][ci["거래대금(원)"]] for t in w if "거래대금(원)" in ci and d[t][ci["거래대금(원)"]]]
            o["tv%d" % n] = r(sum(tv) / 1e6, 0) if tv else None  # 백만 원
        s = ss.get(code) or {}
        sd = sorted(s)
        if sd and "공매도 거래대금 비중(%)" in cs:
            k = cs["공매도 거래대금 비중(%)"]
            o["ss_last"] = s[sd[-1]][k]
            v20 = [s[t][k] for t in sd[-20:] if s[t][k] is not None]
            o["ss20"] = r(sum(v20) / len(v20)) if v20 else None
            o["ss_date"] = sd[-1]
        rows.append(o)
    out = {"meta": {"built": datetime.now().strftime("%Y-%m-%d %H:%M"), "last": last_all, "n": len(rows),
                    "src": "한국투자증권 오픈API 종목별 투자자매매동향(일별)·국내주식 공매도 일별추이(원자료 한국거래소)",
                    "note": "순매수 대금 단위 백만 원, 기간 합계는 종목별 최근 거래일부터 거슬러 5·20·60거래일. 공매도 비중은 그날 공매도 거래대금 ÷ 거래대금(체결 기준, 잔고 아님)."},
           "rows": rows}
    (K / "summary.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("수급 요약: %d종목 · 최근 %s" % (len(rows), last_all))


if __name__ == "__main__":
    world()
    kis()
