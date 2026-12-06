"""국내 전 종목(유가증권·코스닥·코넥스) 일별 시가·고가·저가·거래량·거래대금 — 관리자 전용.

금융위원회 「주식시세정보」(공공데이터포털 15094808, 원자료 한국거래소)를 거래일마다 한 번(전 종목) 받아 연도·묶음별로 쌓는다.
이 오픈API는 2020년 1월 2일부터 자료를 준다. 종가는 기존 data/market/hist(공표 종가)와 같은 값이라 여기서는 종가도 함께 둔다(캔들 그림용).
결과는 관리자 금고(scripts/vault.py)로 암호화해 data/mv/ohlcv/… 로만 올린다.

  python scripts/fetch_ohlcv.py backfill   2020년부터 빠진 거래일을 채움(시간 예산 안에서, 남으면 다음 실행이 이어 받음)
  python scripts/fetch_ohlcv.py daily      최근 거래일 몇 날만
파일
  data/market/ohlcv/<연도>/<묶음 두 자리>.json.gz  {"y","d":[거래일],"cols":[...],"s":{종목코드:[[시,고,저,종,거래량,거래대금]|null,…]}}
  data/market/ohlcv/meta.json                    종목 이름·시장, 받은 거래일, 출처
"""
import gzip
import json
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_market as fm  # noqa: E402  (인증키 처리·재시도·오류 메시지 가리기를 같이 쓴다)

M = ROOT / "data" / "market"
OUT = M / "ohlcv"
COLS = ["시가(원)", "고가(원)", "저가(원)", "종가(원)", "거래량(주)", "거래대금(원)"]
KST = timezone(timedelta(hours=9))
MINUTES = float(os.environ.get("OHLCV_MINUTES", "80"))
NSH = fm.NSHARD


def trading_days():
    """기존 일별 종가(hist)에 있는 거래일 = 기관이 자료를 준 날."""
    ds = set()
    for yd in sorted((M / "hist").iterdir()):
        for f in yd.glob("*.json"):
            ds.update(json.loads(f.read_text(encoding="utf-8"))["d"])
            break  # 한 해의 묶음 파일들은 거래일 목록이 같다
    return sorted(ds)


def path(y, sh):
    return OUT / str(y) / ("%02d.json.gz" % sh)


class Year:
    def __init__(self, y):
        self.y, self.sh = y, {}

    def get(self, sh):
        if sh not in self.sh:
            p = path(self.y, sh)
            self.sh[sh] = json.loads(gzip.decompress(p.read_bytes())) if p.exists() else {"y": self.y, "d": [], "cols": COLS, "s": {}}
        return self.sh[sh]

    def all(self):
        for sh in range(NSH):
            self.get(sh)
        return self.sh

    def days(self):
        return set(self.get(0)["d"])

    def add(self, day, rows):
        """day 하나를 모든 묶음에 끼워 넣는다(날짜 순 유지, 없는 종목은 null)."""
        by = {}
        for r in rows:
            by.setdefault(fm.shard(r["srtnCd"]), {})[r["srtnCd"]] = [fm.iv(r.get(k)) for k in ("mkp", "hipr", "lopr", "clpr", "trqu", "trPrc")]
        for sh, o in self.all().items():
            if day in o["d"]:
                i = o["d"].index(day)
                for c, arr in o["s"].items():
                    arr[i] = (by.get(sh) or {}).get(c)
                for c, v in (by.get(sh) or {}).items():
                    if c not in o["s"]:
                        o["s"][c] = [None] * len(o["d"])
                        o["s"][c][i] = v
                continue
            o["d"].append(day)
            o["d"].sort()
            i = o["d"].index(day)
            for c, arr in o["s"].items():
                arr.insert(i, (by.get(sh) or {}).get(c))
            for c, v in (by.get(sh) or {}).items():
                if c not in o["s"]:
                    arr = [None] * len(o["d"])
                    arr[i] = v
                    o["s"][c] = arr

    def save(self):
        for sh, o in self.sh.items():
            p = path(self.y, sh)
            p.parent.mkdir(parents=True, exist_ok=True)
            o["s"] = dict(sorted(o["s"].items()))
            raw = json.dumps(o, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            p.write_bytes(gzip.compress(raw, 9, mtime=0))  # mtime=0: 같은 내용이면 같은 파일(금고 암호문도 그대로)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "daily"
    if not fm.DG_KEY:
        print("DATA_GO_KR_KEY 없음 — 받지 않고 끝냄")
        return
    meta_p = OUT / "meta.json"
    meta = json.loads(meta_p.read_text(encoding="utf-8")) if meta_p.exists() else {"names": {}, "mkt": {}}
    want = trading_days()
    if mode == "daily":
        want = want[-10:]
    years, t0, n = {}, time.time(), 0
    for day in want:
        y = int(day[:4])
        Y = years.setdefault(y, Year(y))
        if mode != "daily" and day in Y.days():
            continue
        if (time.time() - t0) / 60 > MINUTES:
            print("시간 예산 끝 — 다음 실행이 이어 받음")
            break
        size = int(os.environ.get("FSC_ROWS") or 3000)
        items, page = [], 1
        while True:
            it, total = fm.fsc_get(day, size, page)
            items += it
            if len(items) >= total or not it or page > 20:
                break
            if page == 1 and len(it) < size:
                size = len(it)
            page += 1
        rows = [x for x in items if x.get("basDt") == day and x.get("srtnCd")]
        if not rows:
            print("  %s 자료 없음" % day)
            continue
        Y.add(day, rows)
        for r in rows:
            meta["names"][r["srtnCd"]] = r.get("itmsNm")
            meta["mkt"][r["srtnCd"]] = r.get("mrktCtg")
        n += 1
        if n % 40 == 0:
            print("  %s까지 %d일" % (day, n), flush=True)
            for Yy in years.values():
                if Yy.sh:
                    Yy.save()
    for Yy in years.values():
        if Yy.sh:
            Yy.save()
    have = set()
    for yd in sorted(OUT.glob("[0-9]*")):
        p = yd / "00.json.gz"
        if p.exists():
            have.update(json.loads(gzip.decompress(p.read_bytes()))["d"])
    left = [d for d in trading_days() if d not in have]
    meta.update({"src": "금융위원회 「주식시세정보」(공공데이터포털 오픈API 15094808, 원자료 한국거래소) 거래일별 전 종목 — 2020년 1월 2일부터 제공",
                 "note": "공표 값 그대로(수정주가 아님). 수정주가는 data/market/adj.json 의 기준가 조정 비율을 곱해 구한다. 관리자 내부 분석 전용.",
                 "cols": COLS, "days": len(have), "first": min(have) if have else None, "last": max(have) if have else None,
                 "left": len(left), "built": datetime.now(KST).strftime("%Y-%m-%d %H:%M"), "nshard": NSH})
    OUT.mkdir(parents=True, exist_ok=True)
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("끝: 이번에 %d일 · 모은 거래일 %d · 남은 거래일 %d · %.1f분" % (n, len(have), len(left), (time.time() - t0) / 60))
    print("OHLCV_LEFT=%d" % len(left))


if __name__ == "__main__":
    main()
