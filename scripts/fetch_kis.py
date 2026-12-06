"""한국투자증권 오픈API(KIS Developers)로 종목별 투자자 매매(외국인·기관·개인 등)와 공매도 일별 자료를 받는다 — 관리자 전용.

자료는 증권사 고객용 API 라 제3자에게 제공하지 않는다: data/market/kis/ 에 쓰고, 저장소에는 관리자 금고(scripts/vault.py)의 암호문으로만 올린다.
저장소 비밀값 KIS_APP_KEY·KIS_APP_SECRET 이 없으면 아무것도 하지 않고 끝난다.

  python scripts/fetch_kis.py daily            최근 거래일 몇 날만 덧붙임(매일 장 마감 뒤)
  python scripts/fetch_kis.py backfill         지난 자료를 거슬러 받기(시간 예산 안에서 이어 받기)
  python scripts/fetch_kis.py probe 005930     한 종목만 시험(받은 행 수와 날짜 범위만 출력)

파일
  data/market/kis/inv/<코드 끝 두 자리>.json  {"cols": [...], "s": {종목코드: {날짜: [값...]}}}
  data/market/kis/ssts/<코드 끝 두 자리>.json {"cols": [...], "s": {종목코드: {날짜: [값...]}}}
  data/market/kis/meta.json                  받은 날·단위·진행 상황
"""
import json
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "market" / "kis"
BASE = "https://openapi.koreainvestment.com:9443"
KST = timezone(timedelta(hours=9))
GAP = 1 / 15  # 실전 계좌 초당 20건 한도보다 낮게
MINUTES = float(os.environ.get("KIS_MINUTES", "80"))
# 공매도는 2023.11.6~2025.3.30 전면 금지 기간이라 그 뒤부터 받는다
SSTS_FROM = os.environ.get("KIS_SSTS_FROM", "20250331")
INV_FROM = os.environ.get("KIS_INV_FROM", "20200102")

# 종목별 투자자매매동향(일별) FHPTJ04160001 — 순매수 수량(주)·순매수 대금(백만 원, 2026.12.4 삼성전자로 수량×평균가와 대조해 확인). 한 쪽에 30거래일
INV = [("frgn_ntby_qty", "외국인 순매수 수량"), ("orgn_ntby_qty", "기관계 순매수 수량"), ("prsn_ntby_qty", "개인 순매수 수량"),
       ("scrt_ntby_qty", "금융투자 순매수 수량"), ("ivtr_ntby_qty", "투자신탁 순매수 수량"), ("pe_fund_ntby_vol", "사모펀드 순매수 수량"),
       ("bank_ntby_qty", "은행 순매수 수량"), ("insu_ntby_qty", "보험 순매수 수량"), ("fund_ntby_qty", "연기금 등 순매수 수량"),
       ("etc_corp_ntby_vol", "기타법인 순매수 수량"),
       ("frgn_ntby_tr_pbmn", "외국인 순매수 대금(백만 원)"), ("orgn_ntby_tr_pbmn", "기관계 순매수 대금(백만 원)"), ("prsn_ntby_tr_pbmn", "개인 순매수 대금(백만 원)"),
       ("acml_vol", "거래량"), ("acml_tr_pbmn", "거래대금(원)")]
# 국내주식 공매도 일별추이 FHPST04830000 — 그날 체결된 공매도(잔고 아님)
SSTS = [("ssts_cntg_qty", "공매도 체결 수량"), ("ssts_vol_rlim", "공매도 거래량 비중(%)"), ("ssts_tr_pbmn", "공매도 거래대금"),
        ("ssts_tr_pbmn_rlim", "공매도 거래대금 비중(%)"), ("acml_vol", "거래량"), ("acml_tr_pbmn", "거래대금"), ("avrg_prc", "공매도 평균가격")]


def num(v):
    if v in (None, ""):
        return None
    try:
        f = float(v)
    except ValueError:
        return None
    return int(f) if f.is_integer() else round(f, 4)


class KIS:
    def __init__(self, key, secret):
        self.key, self.secret, self.last = key, secret, 0.0
        r = requests.post(BASE + "/oauth2/tokenP", json={"grant_type": "client_credentials", "appkey": key, "appsecret": secret}, timeout=30)
        if r.status_code != 200:
            sys.exit("접근 토큰을 받지 못함: HTTP %s %s" % (r.status_code, r.text[:200].replace(key, "*").replace(secret, "*")))
        self.token = r.json()["access_token"]

    def get(self, path, tr_id, params, tr_cont=""):
        for i in range(5):
            wait = GAP - (time.time() - self.last)
            if wait > 0:
                time.sleep(wait)
            self.last = time.time()
            h = {"content-type": "application/json; charset=utf-8", "authorization": "Bearer " + self.token, "appkey": self.key,
                 "appsecret": self.secret, "tr_id": tr_id, "custtype": "P", "tr_cont": tr_cont}
            try:
                r = requests.get(BASE + path, headers=h, params=params, timeout=30)
            except requests.RequestException as e:
                print("  연결 오류(%s) — 다시" % type(e).__name__)
                time.sleep(2 + i * 3)
                continue
            if r.status_code == 200:
                b = r.json()
                if b.get("rt_cd") == "0":
                    return b, r.headers.get("tr_cont", "")
                if "초당" in b.get("msg1", "") or b.get("msg_cd") == "EGW00201":
                    time.sleep(1 + i)
                    continue
                print("  응답 오류:", b.get("msg_cd"), b.get("msg1"))
                return None, ""
            if r.status_code in (429, 500, 502, 503, 504):
                time.sleep(1 + i * 2)
                continue
            print("  HTTP", r.status_code, r.text[:150])
            return None, ""
        return None, ""

    def investor(self, code, end, stop, pages):
        """end 날짜부터 거슬러 stop 날짜까지(또는 pages 쪽까지) 일별 투자자 매매."""
        rows, cont = {}, ""
        for _ in range(pages):
            b, nxt = self.get("/uapi/domestic-stock/v1/quotations/investor-trade-by-stock-daily", "FHPTJ04160001",
                              {"FID_COND_MRKT_DIV_CODE": "J", "FID_INPUT_ISCD": code, "FID_INPUT_DATE_1": end, "FID_ORG_ADJ_PRC": "", "FID_ETC_CLS_CODE": ""}, cont)
            if not b:
                break
            out = b.get("output2") or []
            for o in out:
                d = o.get("stck_bsop_date")
                if d and d >= stop:
                    rows[d] = [num(o.get(k)) for k, _ in INV]
            if not out or min(o.get("stck_bsop_date") or "9" for o in out) < stop or nxt not in ("M", "F"):
                break
            cont = "N"
        return rows

    def short(self, code, start, end):
        rows = {}
        b, _ = self.get("/uapi/domestic-stock/v1/quotations/daily-short-sale", "FHPST04830000",
                        {"FID_COND_MRKT_DIV_CODE": "J", "FID_INPUT_ISCD": code, "FID_INPUT_DATE_1": start, "FID_INPUT_DATE_2": end})
        for o in (b or {}).get("output2") or []:
            d = o.get("stck_bsop_date")
            if d and start <= d <= end:
                rows[d] = [num(o.get(k)) for k, _ in SSTS]
        return rows


def codes():
    c = json.loads((ROOT / "data" / "market" / "companies.json").read_text(encoding="utf-8"))
    i = c["cols"].index("종목코드")
    return [r[i] for r in c["rows"]]


def shard(code):
    return code[-2:]


class Store:
    def __init__(self, kind, cols):
        self.dir, self.cols, self.cache, self.dirty = OUT / kind, [n for _, n in cols], {}, set()

    def get(self, code):
        k = shard(code)
        if k not in self.cache:
            p = self.dir / (k + ".json")
            self.cache[k] = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"cols": self.cols, "s": {}}
            self.cache[k]["cols"] = self.cols
        return self.cache[k]["s"].setdefault(code, {})

    def put(self, code, rows):
        if rows:
            self.get(code).update(rows)
            self.dirty.add(shard(code))

    def save(self):
        self.dir.mkdir(parents=True, exist_ok=True)
        for k in self.dirty:
            o = self.cache[k]
            o["s"] = {c: dict(sorted(v.items())) for c, v in sorted(o["s"].items())}
            (self.dir / (k + ".json")).write_text(json.dumps(o, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        self.dirty.clear()


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "daily"
    key, sec = os.environ.get("KIS_APP_KEY", ""), os.environ.get("KIS_APP_SECRET", "")
    if not key or not sec:
        print("KIS_APP_KEY·KIS_APP_SECRET 이 아직 없음 — 받지 않고 끝냄")
        return
    api = KIS(key, sec)
    today = datetime.now(KST).strftime("%Y%m%d")
    if mode == "probe":
        code = sys.argv[2] if len(sys.argv) > 2 else "005930"
        inv = api.investor(code, today, (datetime.now(KST) - timedelta(days=60)).strftime("%Y%m%d"), 3)
        ss = api.short(code, (datetime.now(KST) - timedelta(days=60)).strftime("%Y%m%d"), today)
        for name, rows in (("투자자 매매", inv), ("공매도", ss)):
            ds = sorted(rows)
            print("%s %s: %d일 %s~%s" % (code, name, len(ds), ds[0] if ds else "-", ds[-1] if ds else "-"))
            if ds:
                cols = INV if name == "투자자 매매" else SSTS
                print("  최근:", dict(zip([n for _, n in cols], rows[ds[-1]])))
        return

    meta_p = OUT / "meta.json"
    meta = json.loads(meta_p.read_text(encoding="utf-8")) if meta_p.exists() else {}
    meta.setdefault("backfill", {"inv_done": [], "ssts_done": []})
    inv, ss = Store("inv", INV), Store("ssts", SSTS)
    t0, n, L = time.time(), 0, codes()
    if mode == "daily":
        start = (datetime.now(KST) - timedelta(days=14)).strftime("%Y%m%d")
        for c in L:
            if (time.time() - t0) / 60 > MINUTES:
                print("시간 예산 끝 — 여기까지 저장")
                break
            inv.put(c, api.investor(c, today, start, 1))
            ss.put(c, api.short(c, start, today))
            n += 1
            if n % 200 == 0:
                print("  %d/%d" % (n, len(L)))
                inv.save(); ss.save()
        meta["daily"] = {"run": datetime.now(KST).isoformat(timespec="seconds"), "codes": n}
    elif mode == "backfill":
        done_i, done_s = set(meta["backfill"]["inv_done"]), set(meta["backfill"]["ssts_done"])
        for c in L:
            if (time.time() - t0) / 60 > MINUTES:
                print("시간 예산 끝 — 다음 실행에서 이어 받음")
                break
            if c not in done_i:
                inv.put(c, api.investor(c, today, INV_FROM, 70))
                done_i.add(c)
            if c not in done_s:
                cur = datetime.strptime(SSTS_FROM, "%Y%m%d")
                end = datetime.now(KST).replace(tzinfo=None)
                while cur <= end:  # 한 번에 받는 행 수가 정해져 있어 석 달씩 끊어 받는다
                    e = min(cur + timedelta(days=90), end)
                    ss.put(c, api.short(c, cur.strftime("%Y%m%d"), e.strftime("%Y%m%d")))
                    cur = e + timedelta(days=1)
                done_s.add(c)
            n += 1
            if n % 100 == 0:
                print("  %d종목" % n)
                inv.save(); ss.save()
                meta["backfill"] = {"inv_done": sorted(done_i), "ssts_done": sorted(done_s)}
                meta_p.parent.mkdir(parents=True, exist_ok=True)
                meta_p.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
        meta["backfill"] = {"inv_done": sorted(done_i), "ssts_done": sorted(done_s)}
        meta["backfill_left"] = len([c for c in L if c not in done_i or c not in done_s])
    inv.save(); ss.save()
    meta.update({"src": "한국투자증권 오픈API(KIS Developers) 종목별 투자자매매동향(일별)·국내주식 공매도 일별추이 — 원자료 한국거래소",
                 "note": "증권사 고객용 자료로 관리자 내부 분석에만 씀(제3자 제공·재배포 안 함). 공매도는 그날 체결 수량이며 잔고가 아님.",
                 "inv_cols": [n for _, n in INV], "ssts_cols": [n for _, n in SSTS], "built": today})
    OUT.mkdir(parents=True, exist_ok=True)
    meta_p.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    print("끝: %d종목 · %.1f분" % (n, (time.time() - t0) / 60))
    if mode == "backfill":
        print("BACKFILL_LEFT=%d" % meta["backfill_left"])


if __name__ == "__main__":
    main()
