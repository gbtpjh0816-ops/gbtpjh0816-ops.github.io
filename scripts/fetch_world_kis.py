"""해외 증시 일별 시세 — 한국투자증권 오픈API(KIS Developers), 관리자 전용.

  지수  : 해외주식 종목·지수·환율 기간별시세(FHKST03030100, 시장 구분 N=해외지수) — 2000년부터
  종목  : 해외주식 기간별시세(HHDFS76240000, 수정주가) — 2018년부터, 거래소별 시가총액 상위 종목
         (미국 나스닥·뉴욕·아멕스 합쳐 상위 1,000, 도쿄 150, 홍콩 150, 상해 100, 심천 100, 호치민 100)
  종목 고르기는 해외주식 시가총액순위(HHDFS76350100)로 한다.
증권사 고객용 자료라 data/market/world/ 에 쓰고 저장소에는 관리자 금고(scripts/vault.py) 암호문으로만 올린다.

  python scripts/fetch_world_kis.py probe        접속·필드 확인(값 몇 개만 출력)
  python scripts/fetch_world_kis.py backfill     지수·종목 지난 자료(시간 예산 안에서, 남으면 다음 실행이 이어 받음)
  python scripts/fetch_world_kis.py daily        최근분 덧붙이기
"""
import gzip
import re
import io
import json
import os
import sys
import time
import urllib.request
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_kis as fk  # noqa: E402  (접근 토큰·속도 조절·재시도)

OUT = ROOT / "data" / "market" / "world"
KST = timezone(timedelta(hours=9))
MINUTES = float(os.environ.get("WORLD_MINUTES", "80"))
STK_FROM = os.environ.get("WORLD_STK_FROM", "20180101")
IDX_FROM = os.environ.get("WORLD_IDX_FROM", "20000101")
TOP = [("US", ["NAS", "NYS", "AMS"], 1000), ("TSE", ["TSE"], 150), ("HKS", ["HKS"], 150), ("SHS", ["SHS"], 100), ("SZS", ["SZS"], 100), ("HSX", ["HSX"], 100)]
# 해외 대표 지수(한국투자증권 해외지수 코드). 마스터 파일(frgn_code.mst)에서 더 찾은 지수는 아래에 덧붙는다.
IDX = [(".DJI", "다우존스 산업평균"), ("COMP", "나스닥 종합"), ("SPX", "S&P 500"), ("NDX", "나스닥 100"), ("SOX", "필라델피아 반도체"), ("VIX", "변동성(VIX)")]
SCOL = ["시가", "고가", "저가", "종가", "거래량"]


def f(v):
    try:
        x = float(str(v).replace(",", ""))
    except (TypeError, ValueError):
        return None
    return int(x) if x.is_integer() else round(x, 4)


def master_indices():
    """한국투자증권 해외지수 마스터(frgn_code.mst): (구분, 심볼, 영문명, 한글명)."""
    try:
        with urllib.request.urlopen("https://new.real.download.dws.co.kr/common/master/frgn_code.mst.zip", timeout=60) as r:
            z = zipfile.ZipFile(io.BytesIO(r.read()))
        raw = z.read(z.namelist()[0]).decode("cp949", "replace")
    except Exception as e:  # noqa: BLE001
        print("  지수 마스터를 받지 못함:", type(e).__name__)
        return []
    out = []
    for row in raw.splitlines():
        if not row.strip():
            continue
        body = row[:len(row) - 14]
        if row[:1] == "X":
            out.append(("X", body[1:11].strip(), body[11:40].strip(), body[40:80].strip()))
        else:
            out.append((row[:1], body[1:11].strip(), body[11:50].strip(), row[50:75].strip()))
    return out


def index_rows(api, code, start, end):
    """지수 일별(한 번에 약 100행) — end 부터 거슬러 start 까지."""
    rows, e = {}, end
    for _ in range(400):
        b, _n = api.get("/uapi/overseas-price/v1/quotations/inquire-daily-chartprice", "FHKST03030100",
                        {"FID_COND_MRKT_DIV_CODE": "N", "FID_INPUT_ISCD": code, "FID_INPUT_DATE_1": start, "FID_INPUT_DATE_2": e, "FID_PERIOD_DIV_CODE": "D"})
        out = (b or {}).get("output2") or []
        got = 0
        for o in out:
            d = o.get("stck_bsop_date")
            if d and start <= d <= e and d not in rows:
                rows[d] = [f(o.get("ovrs_nmix_oprc")), f(o.get("ovrs_nmix_hgpr")), f(o.get("ovrs_nmix_lwpr")), f(o.get("ovrs_nmix_prpr")), f(o.get("acml_vol"))]
                got += 1
        if not out or not got:
            break
        first = min(o.get("stck_bsop_date") or "99999999" for o in out)
        if first <= start:
            break
        e = (datetime.strptime(first, "%Y%m%d") - timedelta(days=1)).strftime("%Y%m%d")
    return rows


def stock_rows(api, excd, symb, start, end):
    """종목 일별 수정주가(한 번에 100행) — end 기준으로 거슬러 start 까지."""
    rows, by = {}, end
    for _ in range(200):
        b, _n = api.get("/uapi/overseas-price/v1/quotations/dailyprice", "HHDFS76240000",
                        {"AUTH": "", "EXCD": excd, "SYMB": symb, "GUBN": "0", "BYMD": by, "MODP": "1"})
        out = (b or {}).get("output2") or []
        got = 0
        for o in out:
            d = o.get("xymd")
            if d and start <= d <= end and d not in rows:
                rows[d] = [f(o.get("open")), f(o.get("high")), f(o.get("low")), f(o.get("clos")), f(o.get("tvol"))]
                got += 1
        if not out or not got:
            break
        first = min(o.get("xymd") or "99999999" for o in out)
        if first <= start:
            break
        by = (datetime.strptime(first, "%Y%m%d") - timedelta(days=1)).strftime("%Y%m%d")
    return rows


def universe(api):
    uni = []
    for grp, exs, n in TOP:
        cand = []
        for ex in exs:
            keyb, cont = "", ""
            for _ in range(15):  # 쪽마다 수십 종목, 많아야 수백 종목이면 충분
                b, nxt = api.get("/uapi/overseas-stock/v1/ranking/market-cap", "HHDFS76350100", {"EXCD": ex, "CURR_GB": "0", "VOL_RANG": "0", "KEYB": keyb, "AUTH": ""}, cont)
                out = (b or {}).get("output2") or []
                for o in out:
                    cand.append({"ex": ex, "sym": o.get("symb"), "name": o.get("name"), "en": o.get("ename"), "cap": f(o.get("tomv")) or 0, "grp": grp})
                if not out or nxt not in ("M", "F") or len([c for c in cand if c["ex"] == ex]) >= n:
                    break
                keyb, cont = (b.get("output1") or {}).get("keyb", "") if isinstance(b.get("output1"), dict) else "", "N"
        cand = [c for c in cand if c["sym"]]
        cand.sort(key=lambda c: -c["cap"])
        seen = set()
        for c in cand:
            if (c["ex"], c["sym"]) in seen:
                continue
            seen.add((c["ex"], c["sym"]))
            uni.append(c)
            if sum(1 for u in uni if u["grp"] == grp) >= n:
                break
        print("  %s: 시가총액 상위 %d종목" % (grp, sum(1 for u in uni if u["grp"] == grp)))
    return uni


def safe(code):
    """파일 이름: 영문·숫자·_·- 만(‘#’ 은 주소에서 조각 표시로 읽혀 화면이 못 받는다)"""
    return re.sub(r"[^A-Za-z0-9_-]", "_", code)


def load(p):
    return json.loads(gzip.decompress(p.read_bytes())) if p.exists() else None


def save(p, o):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(gzip.compress(json.dumps(o, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), 9, mtime=0))


def merge(p, rows, meta):
    o = load(p) or {"cols": SCOL, "d": [], "v": [], **meta}
    cur = dict(zip(o["d"], o["v"]))
    cur.update(rows)
    ds = sorted(cur)
    o.update(meta)
    o["d"], o["v"] = ds, [cur[d] for d in ds]
    save(p, o)
    return len(ds)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "daily"
    key, sec = os.environ.get("KIS_APP_KEY", ""), os.environ.get("KIS_APP_SECRET", "")
    if not key or not sec:
        print("KIS_APP_KEY·KIS_APP_SECRET 이 아직 없음 — 받지 않고 끝냄")
        return
    api = fk.KIS(key, sec)
    today = datetime.now(KST).strftime("%Y%m%d")
    if mode == "probe":
        r = index_rows(api, ".DJI", (datetime.now(KST) - timedelta(days=40)).strftime("%Y%m%d"), today)
        ds = sorted(r)
        print("다우 지수:", len(ds), "일", ds[:1], ds[-1:], r[ds[-1]] if ds else "")
        r = stock_rows(api, "NAS", "AAPL", (datetime.now(KST) - timedelta(days=40)).strftime("%Y%m%d"), today)
        ds = sorted(r)
        print("애플:", len(ds), "일", ds[:1], ds[-1:], r[ds[-1]] if ds else "")
        b, _n = api.get("/uapi/overseas-stock/v1/ranking/market-cap", "HHDFS76350100", {"EXCD": "NAS", "CURR_GB": "0", "VOL_RANG": "0", "KEYB": "", "AUTH": ""})
        out = (b or {}).get("output2") or []
        print("나스닥 시가총액순위 한 쪽:", len(out), "종목", [(o.get("symb"), o.get("name"), o.get("tomv")) for o in out[:5]], "output1:", {k: v for k, v in ((b or {}).get("output1") or {}).items()} if isinstance((b or {}).get("output1"), dict) else (b or {}).get("output1"))
        for ix in [".DJI", "COMP", "SPX", "NDX", "SOX", "VIX"]:
            rr = index_rows(api, ix, (datetime.now(KST) - timedelta(days=10)).strftime("%Y%m%d"), today)
            print("  지수", ix, len(rr), "일")
        mi = master_indices()
        kinds = {}
        for k, *_ in mi:
            kinds[k] = kinds.get(k, 0) + 1
        print("지수 마스터:", len(mi), "줄, 구분별", kinds)
        print("  W:", [(x[1], x[3]) for x in mi if x[0] == "W"])
        print("  Q 예:", [(x[1], x[3]) for x in mi if x[0] == "Q"][:15])
        return

    OUT.mkdir(parents=True, exist_ok=True)
    meta_p = OUT / "meta.json"
    meta = json.loads(meta_p.read_text(encoding="utf-8")) if meta_p.exists() else {}
    t0 = time.time()
    for old in list((OUT / "idx").glob("*.json.gz")) + list((OUT / "stk").glob("*/*.json.gz")):  # 예전 이름(‘#’ 등) → 새 이름
        new = old.with_name(safe(old.name[:-8]) + ".json.gz")
        if new != old and not new.exists():
            old.rename(new)
    # 지수
    idx = [list(x) for x in IDX]
    known = {c for c, _ in idx}
    for k, sym, en, ko in master_indices():
        if k == "W" and sym and sym not in known:  # W = 세계 주요 지수(마스터 구분)
            idx.append([sym, ko or en])
            known.add(sym)
    done_i = set(meta.get("idx_done", []))
    for code, name in idx:
        if (time.time() - t0) / 60 > MINUTES:
            break
        p = OUT / "idx" / (safe(code) + ".json.gz")
        if mode == "daily":
            rows = index_rows(api, code, (datetime.now(KST) - timedelta(days=20)).strftime("%Y%m%d"), today)
        elif code in done_i:
            continue
        else:
            rows = index_rows(api, code, IDX_FROM, today)
            done_i.add(code)
        if rows:
            merge(p, rows, {"code": code, "name": name})
    meta["idx"] = [[c, n] for c, n in idx]
    meta["idx_done"] = sorted(done_i)
    # 종목
    if "uni" not in meta or mode == "universe" or meta.get("uni_built", "") < (datetime.now(KST) - timedelta(days=90)).strftime("%Y%m%d"):
        meta["uni"] = universe(api)
        meta["uni_built"] = today
    done_s = set(meta.get("stk_done", []))
    n = 0
    for u in meta["uni"]:
        if (time.time() - t0) / 60 > MINUTES:
            break
        key2 = u["ex"] + ":" + u["sym"]
        p = OUT / "stk" / u["ex"] / (safe(u["sym"]) + ".json.gz")
        if mode == "daily":
            rows = stock_rows(api, u["ex"], u["sym"], (datetime.now(KST) - timedelta(days=20)).strftime("%Y%m%d"), today)
        elif key2 in done_s:
            continue
        else:
            rows = stock_rows(api, u["ex"], u["sym"], STK_FROM, today)
            done_s.add(key2)
        if rows:
            merge(p, rows, {"ex": u["ex"], "sym": u["sym"], "name": u["name"], "en": u.get("en"), "grp": u["grp"]})
        n += 1
        if n % 100 == 0:
            print("  종목 %d" % n, flush=True)
            meta["stk_done"] = sorted(done_s)
            meta_p.write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    meta["stk_done"] = sorted(done_s)
    left = 0 if mode == "daily" else (len([1 for c, _ in idx if c not in done_i]) + len([1 for u in meta["uni"] if u["ex"] + ":" + u["sym"] not in done_s]))
    meta.update({"src": "한국투자증권 오픈API(KIS Developers) 해외주식 기간별시세(수정주가)·해외지수 기간별시세·해외주식 시가총액순위",
                 "note": "증권사 고객용 자료로 관리자 내부 분석에만 씀(제3자 제공·재배포 안 함). 종목은 거래소별 시가총액 상위만, 지수는 2000년부터·종목은 " + STK_FROM[:4] + "년부터.",
                 "cols": SCOL, "built": datetime.now(KST).strftime("%Y-%m-%d %H:%M"), "left": left})
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("끝: 종목 %d · 남은 항목 %d · %.1f분" % (n, left, (time.time() - t0) / 60))
    print("WORLD_LEFT=%d" % left)


if __name__ == "__main__":
    main()
