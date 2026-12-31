"""상장기업 상세 재무제표 — 금융감독원 Open DART 「단일회사 전체 재무제표」(fnlttSinglAcntAll), 관리자 심층 재무용.

사업보고서(11011)의 재무상태표·손익계산서·현금흐름표에서 심층 지표에 쓰는 계정 약 45개를 골라 연도별로 쌓는다.
한 번 부를 때 당기·전기 두 해가 함께 오므로 2025·2023·2021·2019·2017 사업연도만 불러 2016~2025년을 채운다.
연결재무제표(CFS)를 먼저 받고, 없으면 별도(OFS)를 받는다. 회사 하나씩 차례로 부른다(동시 호출 금지, 하루 호출 상한 지킴).
결과: data/market/dartfin/<고유번호 끝 두 자리>.json — 관리자 금고(scripts/vault.py) 대상.

  python scripts/fetch_dart_fin.py probe [종목코드…]   계정이 잘 잡히는지 확인(값 출력)
  python scripts/fetch_dart_fin.py backfill            안 받은 회사·연도 이어 받기(시간·호출 예산 안에서)
"""
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "market" / "dartfin"
KEY = os.environ.get("DART_API_KEY", "").strip()
API = "https://opendart.fss.or.kr/api/"
KST = timezone(timedelta(hours=9))
MINUTES = float(os.environ.get("DARTFIN_MINUTES", "80"))
DAY_CAP = int(os.environ.get("DARTFIN_DAY_CAP", "15000"))  # 오픈DART 하루 한도(2만 건) 안에서 다른 작업 몫을 남김
YEARS = [2025, 2023, 2021, 2019, 2017]

# (키, 표 구분, [XBRL 계정 ID], 계정 이름 정규식) — ID가 먼저, 없으면 이름으로 찾는다
ACC = [
    ("cash", "BS", ["ifrs-full_CashAndCashEquivalents"], r"^현금및현금성자산$"),
    ("stfin", "BS", ["dart_ShortTermDepositsNotClassifiedAsCashEquivalents", "ifrs-full_CurrentFinancialAssets"], r"^단기금융상품$|^단기금융자산$"),
    ("recv", "BS", ["ifrs-full_TradeAndOtherCurrentReceivables", "dart_ShortTermTradeReceivable", "ifrs-full_CurrentTradeReceivables"], r"^매출채권(및기타채권|및기타유동채권)?$"),
    ("inv", "BS", ["ifrs-full_Inventories"], r"^재고자산$"),
    ("ca", "BS", ["ifrs-full_CurrentAssets"], r"^유동자산$"),
    ("ppe", "BS", ["ifrs-full_PropertyPlantAndEquipment"], r"^유형자산$"),
    ("intang", "BS", ["ifrs-full_IntangibleAssetsOtherThanGoodwill", "ifrs-full_IntangibleAssetsAndGoodwill"], r"^무형자산$"),
    ("gw", "BS", ["ifrs-full_Goodwill"], r"^영업권$"),
    ("ta", "BS", ["ifrs-full_Assets"], r"^자산총계$"),
    ("pay", "BS", ["ifrs-full_TradeAndOtherCurrentPayables", "dart_ShortTermTradePayables", "ifrs-full_CurrentTradePayables"], r"^매입채무(및기타채무|및기타유동채무)?$"),
    ("cl", "BS", ["ifrs-full_CurrentLiabilities"], r"^유동부채$"),
    ("stb", "BS", ["ifrs-full_ShorttermBorrowings"], r"^단기차입금$"),
    ("cltd", "BS", ["ifrs-full_CurrentPortionOfLongtermBorrowings"], r"^유동성장기(부채|차입금)$"),
    ("ltb", "BS", ["ifrs-full_LongtermBorrowings", "dart_LongTermBorrowingsGross"], r"^장기차입금$"),
    ("bond", "BS", ["dart_BondsIssued", "ifrs-full_NoncurrentPortionOfNoncurrentBondsIssued", "ifrs-full_BondsIssued"], r"^사채$"),
    ("lease", "BS", ["ifrs-full_LeaseLiabilities", "ifrs-full_NoncurrentLeaseLiabilities"], r"^(비유동)?리스부채$"),
    ("tl", "BS", ["ifrs-full_Liabilities"], r"^부채총계$"),
    ("re", "BS", ["ifrs-full_RetainedEarnings"], r"^이익잉여금"),
    ("cap", "BS", ["ifrs-full_IssuedCapital"], r"^자본금$"),
    ("eqp", "BS", ["ifrs-full_EquityAttributableToOwnersOfParent"], r"^지배기업.*(소유주|주주).*지분$"),
    ("te", "BS", ["ifrs-full_Equity"], r"^자본총계$"),
    ("rev", "IS", ["ifrs-full_Revenue"], r"^(매출액|수익\(매출액\)|영업수익|매출)$"),
    ("cogs", "IS", ["ifrs-full_CostOfSales"], r"^매출원가$"),
    ("gp", "IS", ["ifrs-full_GrossProfit"], r"^매출총이익"),
    ("sga", "IS", ["dart_TotalSellingGeneralAdministrativeExpenses", "ifrs-full_SellingGeneralAndAdministrativeExpense"], r"^판매비와\s*관리비$"),
    ("op", "IS", ["dart_OperatingIncomeLoss", "ifrs-full_ProfitLossFromOperatingActivities"], r"^영업이익(\(손실\))?$|^영업손실$"),
    ("finc", "IS", ["ifrs-full_FinanceCosts"], r"^금융(비용|원가)$"),
    ("pbt", "IS", ["ifrs-full_ProfitLossBeforeTax"], r"^법인세비용차감전"),
    ("tax", "IS", ["ifrs-full_IncomeTaxExpenseContinuingOperations"], r"^법인세(비용|수익)"),
    ("ni", "IS", ["ifrs-full_ProfitLoss"], r"^(당기순이익|당기순손익|당기순이익\(손실\)|당기순손실)$"),
    ("nip", "IS", ["ifrs-full_ProfitLossAttributableToOwnersOfParent"], r"^지배기업.*(소유주|주주)"),
    ("cfo", "CF", ["ifrs-full_CashFlowsFromUsedInOperatingActivities"], r"^영업활동.*현금흐름$"),
    ("cfi", "CF", ["ifrs-full_CashFlowsFromUsedInInvestingActivities"], r"^투자활동.*현금흐름$"),
    ("cff", "CF", ["ifrs-full_CashFlowsFromUsedInFinancingActivities"], r"^재무활동.*현금흐름$"),
    ("capex", "CF", ["ifrs-full_PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities", "ifrs-full_PurchaseOfPropertyPlantAndEquipment"], r"^유형자산의\s*취득$"),
    ("capexi", "CF", ["ifrs-full_PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities", "ifrs-full_PurchaseOfIntangibleAssets"], r"^무형자산의\s*취득$"),
    ("dep", "CF", ["ifrs-full_AdjustmentsForDepreciationExpense", "ifrs-full_DepreciationExpense", "ifrs-full_AdjustmentsForDepreciationAndAmortisationExpense", "ifrs-full_DepreciationAndAmortisationExpense"], r"^(유형자산)?감가상각비|^감가상각비와|^사용권자산(감가)?상각비"),
    ("amort", "CF", ["ifrs-full_AdjustmentsForAmortisationExpense", "ifrs-full_AmortisationExpense"], r"^무형자산(상각비|상각)$"),
    ("intpaid", "CF", ["ifrs-full_InterestPaidClassifiedAsOperatingActivities", "ifrs-full_InterestPaidClassifiedAsFinancingActivities"], r"^이자(의)?\s*지급"),
    ("divpaid", "CF", ["ifrs-full_DividendsPaidClassifiedAsFinancingActivities", "ifrs-full_DividendsPaid"], r"^배당금(의)?\s*지급"),
]
KEYS = [a[0] for a in ACC]


def amt(s):
    if s in (None, "", "-"):
        return None
    t = str(s).replace(",", "").strip()
    neg = t.startswith("(") and t.endswith(")")
    t = t.strip("()")
    try:
        v = int(float(t))
    except ValueError:
        return None
    return -v if neg else v


class Dart:
    def __init__(self):
        self.calls = 0

    def get(self, name, q, binary=False, tries=4):
        url = API + name + "?" + urllib.parse.urlencode(dict(q, crtfc_key=KEY))
        for i in range(tries):
            try:
                time.sleep(0.12)  # 차례로, 짧은 간격(동시 호출 없음)
                self.calls += 1
                with urllib.request.urlopen(url, timeout=60) as r:
                    b = r.read()
                    return b if binary else json.loads(b.decode("utf-8", "replace"))
            except (urllib.error.URLError, TimeoutError, ValueError) as e:
                print("  실패", name, type(e).__name__, str(e)[:80].replace(KEY, "***"))
                time.sleep(3 + 6 * i)
        return None


def corp_codes(api):
    b = api.get("corpCode.xml", {}, binary=True)
    if not b or b[:2] != b"PK":
        sys.exit("고유번호 파일을 받지 못함")
    z = zipfile.ZipFile(io.BytesIO(b))
    x = z.read(z.namelist()[0]).decode("utf-8", "replace")
    m = {}
    for blk in re.findall(r"<list>(.*?)</list>", x, re.S):
        sc = re.search(r"<stock_code>\s*(\w*)\s*</stock_code>", blk)
        cc = re.search(r"<corp_code>(\d+)</corp_code>", blk)
        if sc and cc and sc.group(1).strip():
            m[sc.group(1).strip()] = cc.group(1)
    return m


def pick(items):
    """응답 항목 → {키: (당기, 전기)}"""
    out = {}
    by_id, by_nm = {}, []
    for it in items:
        sj = it.get("sj_div")
        sj = "IS" if sj == "CIS" else sj  # 포괄손익계산서 하나로만 낸 회사
        by_id.setdefault((sj, it.get("account_id")), it)
        by_nm.append((sj, re.sub(r"\s+", "", it.get("account_nm") or ""), it))
    for k, sj, ids, rx in ACC:
        it = None
        for i in ids:
            it = by_id.get((sj, i))
            if it:
                break
        if not it:
            r = re.compile(rx)
            for s2, nm, x in by_nm:
                if s2 == sj and r.search(nm):
                    it = x
                    break
        if it:
            out[k] = (amt(it.get("thstrm_amount")), amt(it.get("frmtrm_amount")))
    return out


def fetch_year(api, cc, year):
    for fs in ("CFS", "OFS"):
        j = api.get("fnlttSinglAcntAll.json", {"corp_code": cc, "bsns_year": str(year), "reprt_code": "11011", "fs_div": fs})
        if not j:
            return None, None
        st = j.get("status")
        if st == "000" and j.get("list"):
            return fs, pick(j["list"])
        if st == "020":  # 사용 한도 초과
            raise RuntimeError("오픈DART 사용 한도 초과")
        if st not in ("013",):
            print("  ", cc, year, fs, st, (j.get("message") or "")[:60])
    return "", {}


def shard(cc):
    return cc[-2:]


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "backfill"
    if not KEY:
        print("DART_API_KEY 없음")
        return
    api = Dart()
    m = corp_codes(api)
    comp = json.loads((ROOT / "data" / "market" / "companies.json").read_text(encoding="utf-8"))
    ci = comp["cols"].index("종목코드")
    codes = [r[ci] for r in comp["rows"]]
    if mode == "probe":
        for code in (sys.argv[2:] or ["005930", "013310"]):
            cc = m.get(code)
            fs, got = fetch_year(api, cc, 2025) if cc else (None, None)
            print("■", code, cc, fs, "잡힌 계정 %d/%d" % (len(got or {}), len(KEYS)))
            for k in KEYS:
                print("   %-8s %s" % (k, (got or {}).get(k)))
        print("호출", api.calls)
        return
    OUT.mkdir(parents=True, exist_ok=True)
    meta_p = OUT / "meta.json"
    meta = json.loads(meta_p.read_text(encoding="utf-8")) if meta_p.exists() else {}
    today = datetime.now(KST).strftime("%Y%m%d")
    used = meta.get("calls", {}).get(today, 0)
    done = meta.setdefault("done", {})  # 고유번호 → [받은 사업연도]
    corp = {}
    for c in codes:
        if c in m:
            corp.setdefault(m[c], []).append(c)
    cache, dirty, t0, n = {}, set(), time.time(), 0

    def load(sh):
        if sh not in cache:
            p = OUT / (sh + ".json")
            cache[sh] = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
        return cache[sh]

    def save():
        for sh in dirty:
            (OUT / (sh + ".json")).write_text(json.dumps(cache[sh], ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        dirty.clear()
        meta.setdefault("calls", {})[today] = used + api.calls
        meta_p.write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    stop = ""
    for y in YEARS:  # 최근 연도부터 모든 회사를 채우고 다음 연도로
        for cc, cs in sorted(corp.items()):
            if y in done.get(cc, []):
                continue
            if (time.time() - t0) / 60 > MINUTES:
                stop = "시간 예산"
                break
            if used + api.calls >= DAY_CAP:
                stop = "오늘 호출 상한"
                break
            try:
                fs, got = fetch_year(api, cc, y)
            except RuntimeError as e:
                stop = str(e)
                break
            if fs is None:
                continue
            o = load(shard(cc)).setdefault(cc, {"codes": cs, "fs": {}, "y": {}})
            o["codes"] = cs
            if fs:
                o["fs"][str(y)] = fs
                cur, prev = o["y"].setdefault(str(y), {}), o["y"].setdefault(str(y - 1), {})
                for k, (a, b) in got.items():
                    if a is not None:
                        cur[k] = a
                    if b is not None and k not in prev:  # 전기 값은 그해 보고서 값이 없을 때만
                        prev[k] = b
                o["fs"].setdefault(str(y - 1), fs)
            done.setdefault(cc, []).append(y)
            dirty.add(shard(cc))
            n += 1
            if n % 200 == 0:
                save()
                print("  %d년 %d곳 · 호출 %d" % (y, n, used + api.calls), flush=True)
        if stop:
            break
    left = sum(1 for cc in corp for y in YEARS if y not in done.get(cc, []))
    meta.update({"src": "금융감독원 Open DART 오픈API 「단일회사 전체 재무제표」(사업보고서, 연결 우선·없으면 별도)", "keys": KEYS,
                 "note": "금액 단위 원. 당기 값을 쓰고, 그해 보고서가 없는 연도는 다음 해 보고서의 전기 값으로 채움.",
                 "built": datetime.now(KST).strftime("%Y-%m-%d %H:%M"), "left": left, "corps": len(corp)})
    save()
    print("끝: 이번 %d건 · 호출 %d · 남은 회사·연도 %d%s" % (n, api.calls, left, (" · 멈춘 이유: " + stop) if stop else ""))
    print("DARTFIN_LEFT=%d" % left)
    print("DARTFIN_STOP=%s" % ("cap" if stop == "오늘 호출 상한" else "limit" if "한도" in stop else "time" if stop else "none"))


if __name__ == "__main__":
    main()
