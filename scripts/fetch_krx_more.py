"""한국거래소 지수·증권상품 일별 시세(2020년~) — 관리자 전용.

금융위원회 「지수시세정보」(공공데이터포털 15094807)·「증권상품시세정보」(15094806), 원자료 한국거래소.
  지수: 주가지수(코스피·코스닥·KRX·테마 등 전부), 채권지수, 파생상품지수
  증권상품: ETF, ETN, ELW
거래일마다 묶음별로 한 번에 받아 data/market/krx/<묶음>/<연도>.json.gz 에 쌓는다. 관리자 금고로만 올린다(scripts/vault.py).

  python scripts/fetch_krx_more.py backfill [묶음…]   2020년부터 빠진 거래일(시간 예산 안에서, 남으면 다음 실행이 이어 받음)
  python scripts/fetch_krx_more.py daily [묶음…]      최근 10거래일
"""
import gzip
import json
import os
import sys
import time
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_market as fm  # noqa: E402

M = ROOT / "data" / "market"
OUT = M / "krx"
B = "https://apis.data.go.kr/1160100/"
KST = timezone(timedelta(hours=9))
MINUTES = float(os.environ.get("KRX_MINUTES", "80"))


def f(v):
    if v in (None, ""):
        return None
    try:
        x = float(str(v).replace(",", ""))
    except ValueError:
        return None
    return int(x) if x.is_integer() else x


# 묶음: (오픈API 경로, 이름, 열쇠 만들기, [(응답 항목, 열 이름)], [이름으로 둘 항목])
SETS = {
    "idx": ("GetMarketIndexInfoService_V2/getStockMarketIndex_V2", "주가지수(코스피·코스닥·KRX·테마 등)",
            lambda r: (r.get("idxCsf") or "") + "|" + (r.get("idxNm") or ""),
            [("clpr", "종가"), ("vs", "전일 대비"), ("fltRt", "등락률(%)"), ("mkp", "시가"), ("hipr", "고가"), ("lopr", "저가"),
             ("trqu", "거래량"), ("trPrc", "거래대금(원)"), ("lstgMrktTotAmt", "상장 시가총액(원)"), ("epyItmsCnt", "채용 종목 수")], ["idxCsf", "idxNm", "basIdx", "basPntm"]),
    "bond": ("GetMarketIndexInfoService_V2/getBondMarketIndex_V2", "채권지수",
             lambda r: r.get("idxNm") or "",
             [("totBnfIdxClpr", "총수익지수"), ("zrRinvIdxClpr", "제로재투자지수"), ("clRinvIdxClpr", "콜재투자지수"), ("mrktPrcIdxClpr", "시장가격지수"),
              ("nPrcIdxClpr", "순가격지수"), ("durt", "듀레이션"), ("cnvt", "컨벡시티"), ("ytm", "만기수익률(%)")], ["idxNm"]),
    "drv": ("GetMarketIndexInfoService_V2/getDerivationProductMarketIndex_V2", "파생상품지수",
            lambda r: r.get("idxNm") or "",
            [("clpr", "종가"), ("vs", "전일 대비"), ("fltRt", "등락률(%)"), ("mkp", "시가"), ("hipr", "고가"), ("lopr", "저가"), ("trqu", "거래량"), ("trPrc", "거래대금(원)")], ["idxNm"]),
    "etf": ("GetSecuritiesProductInfoService_V2/getETFPriceInfo_V2", "ETF",
            lambda r: r.get("srtnCd") or "",
            [("clpr", "종가"), ("vs", "전일 대비"), ("fltRt", "등락률(%)"), ("nav", "순자산가치(NAV)"), ("mkp", "시가"), ("hipr", "고가"), ("lopr", "저가"),
             ("trqu", "거래량"), ("trPrc", "거래대금(원)"), ("mrktTotAmt", "시가총액(원)"), ("stLstgCnt", "상장 좌수"), ("bssIdxClpr", "기초지수 종가"), ("nPptTotAmt", "순자산 총액(원)")],
            ["itmsNm", "isinCd", "bssIdxIdxNm"]),
    "etn": ("GetSecuritiesProductInfoService_V2/getETNPriceInfo_V2", "ETN",
            lambda r: r.get("srtnCd") or "",
            [("clpr", "종가"), ("vs", "전일 대비"), ("fltRt", "등락률(%)"), ("indcVal", "지표가치(IV)"), ("mkp", "시가"), ("hipr", "고가"), ("lopr", "저가"),
             ("trqu", "거래량"), ("trPrc", "거래대금(원)"), ("mrktTotAmt", "시가총액(원)"), ("indcValTotAmt", "지표가치 총액(원)"), ("lstgScrtCnt", "상장 증권 수"), ("bssIdxClpr", "기초지수 종가")],
            ["itmsNm", "isinCd", "bssIdxIdxNm"]),
    "elw": ("GetSecuritiesProductInfoService_V2/getELWPriceInfo_V2", "ELW",
            lambda r: r.get("srtnCd") or "",
            [("clpr", "종가"), ("vs", "전일 대비"), ("mkp", "시가"), ("hipr", "고가"), ("lopr", "저가"), ("trqu", "거래량"), ("trPrc", "거래대금(원)"),
             ("mrktTotAmt", "시가총액(원)"), ("lstgScrtCnt", "상장 증권 수"), ("udasAstClpr", "기초자산 종가")], ["itmsNm", "isinCd", "udasAstNm"]),
}


def get(path, day, size, page):
    key = urllib.parse.quote(urllib.parse.unquote(fm.DG_KEY), safe="")
    url = B + path + "?serviceKey=%s&resultType=json&numOfRows=%d&pageNo=%d&basDt=%s" % (key, size, page, day)
    txt = fm.http(url, tries=3)
    try:
        d = json.loads(txt)
    except ValueError:
        raise RuntimeError("응답이 JSON이 아님: " + fm.hide(txt[:200]))
    hd = d.get("response", {}).get("header", {})
    if hd.get("resultCode") not in ("00", None):
        raise RuntimeError("%s %s %s" % (path, hd.get("resultCode"), hd.get("resultMsg")))
    body = d.get("response", {}).get("body", {})
    it = (body.get("items") or {})
    it = it.get("item", []) if isinstance(it, dict) else []
    return ([it] if isinstance(it, dict) else it), int(body.get("totalCount") or 0)


def day_rows(path, day):
    size, page, items = 3000, 1, []
    while True:
        it, total = get(path, day, size, page)
        items += it
        if len(items) >= total or not it or page > 20:
            break
        if page == 1 and len(it) < size:
            size = len(it)
        page += 1
    return [x for x in items if x.get("basDt") == day]


def trading_days():
    ds = set()
    for yd in sorted((M / "hist").iterdir()):
        for p in yd.glob("*.json"):
            ds.update(json.loads(p.read_text(encoding="utf-8"))["d"])
            break
    return sorted(ds)


class Store:
    def __init__(self, k):
        self.k, self.y = k, {}

    def path(self, y):
        return OUT / self.k / ("%d.json.gz" % y)

    def get(self, y):
        if y not in self.y:
            p = self.path(y)
            self.y[y] = json.loads(gzip.decompress(p.read_bytes())) if p.exists() else {"y": y, "d": [], "cols": [n for _, n in SETS[self.k][3]], "s": {}}
        return self.y[y]

    def has(self, day):
        return day in self.get(int(day[:4]))["d"]

    def add(self, day, by):
        o = self.get(int(day[:4]))
        if day in o["d"]:
            i = o["d"].index(day)
            for c, arr in o["s"].items():
                arr[i] = by.get(c)
        else:
            o["d"].append(day)
            o["d"].sort()
            i = o["d"].index(day)
            for c, arr in o["s"].items():
                arr.insert(i, by.get(c))
        for c, v in by.items():
            if c not in o["s"]:
                o["s"][c] = [None] * len(o["d"])
                o["s"][c][i] = v

    def save(self):
        for y, o in self.y.items():
            p = self.path(y)
            p.parent.mkdir(parents=True, exist_ok=True)
            o["s"] = dict(sorted(o["s"].items()))
            p.write_bytes(gzip.compress(json.dumps(o, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), 9, mtime=0))


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "daily"
    keys = [k for k in (sys.argv[2:] or SETS) if k in SETS]
    if not fm.DG_KEY:
        print("DATA_GO_KR_KEY 없음 — 받지 않고 끝냄")
        return
    meta_p = OUT / "meta.json"
    meta = json.loads(meta_p.read_text(encoding="utf-8")) if meta_p.exists() else {}
    days = trading_days()
    if mode == "daily":
        days = days[-10:]
    t0, left = time.time(), 0
    for k in keys:
        path, title, keyf, cols, namek = SETS[k]
        st, n = Store(k), 0
        names = meta.setdefault(k, {}).setdefault("names", {})
        for day in days:
            if mode != "daily" and st.has(day):
                continue
            if (time.time() - t0) / 60 > MINUTES:
                left += 1
                continue
            try:
                rows = day_rows(path, day)
            except RuntimeError as e:
                print("  %s %s 실패: %s" % (k, day, e))
                left += 1
                continue
            by = {}
            for r in rows:
                kk = keyf(r)
                if kk:
                    by[kk] = [f(r.get(a)) for a, _ in cols]
                    names[kk] = [r.get(a) for a in namek]
            st.add(day, by)
            n += 1
            if n % 60 == 0:
                st.save()
                print("  %s %s까지 %d일" % (k, day, n), flush=True)
        st.save()
        have = set()
        for p in (OUT / k).glob("*.json.gz"):
            have.update(json.loads(gzip.decompress(p.read_bytes()))["d"])
        meta[k].update({"title": title, "cols": [c for _, c in cols], "name_cols": namek, "days": len(have),
                        "first": min(have) if have else None, "last": max(have) if have else None})
        print("%s(%s): 이번에 %d일 · 모은 거래일 %d" % (k, title, n, len(have)))
    meta["_"] = {"src": "금융위원회 「지수시세정보」(공공데이터포털 15094807)·「증권상품시세정보」(15094806), 원자료 한국거래소 — 2020년 1월 2일부터 제공",
                 "note": "관리자 내부 분석 전용(공공누리 제4유형 원자료, 재배포 안 함).", "built": datetime.now(KST).strftime("%Y-%m-%d %H:%M")}
    OUT.mkdir(parents=True, exist_ok=True)
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("KRX_LEFT=%d" % left)


if __name__ == "__main__":
    main()
