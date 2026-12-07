"""대가 기준 과거 시점 계산용 시가총액(관리자 금고) — 해마다 4월 첫 거래일의 전 종목 시가총액·상장주식수·종가.

사업보고서(12월 결산)는 3월 말까지 공시되므로, Y년 재무로 채점한 결과는 Y+1년 4월 첫 거래일 가격으로 본다.
과거 시가총액을 '현재 주식 수 × 수정주가'로 어림하면 유상증자·자사주 소각만큼 틀리므로, 그날 공표된 시가총액을 그대로 받는다.

원자료: 금융위원회 「주식시세정보」(공공데이터포털 오픈API 15094808, 원자료 한국거래소) — scripts/fetch_market.py 의 fsc_day
결과: data/market/guru/caps.json  {"d": {"YYYYMMDD": {종목코드: [시가총액(원), 상장주식수, 종가]}}, "meta": {...}}
이미 받은 날은 다시 받지 않는다(해마다 한 날짜씩 늘어남).
"""
import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_market as fm  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
M = ROOT / "data" / "market"
OUT = M / "guru" / "caps.json"


def decision_dates():
    """해마다 4월 1일 이후 첫 거래일(종가 원자료 data/market/hist 의 거래일 목록 기준)"""
    out = []
    for yd in sorted((M / "hist").iterdir()):
        if not yd.name.isdigit():
            continue
        ds = set()
        for f in yd.glob("*.json"):
            ds.update(json.loads(f.read_text(encoding="utf-8"))["d"])
            break  # 같은 해 파일은 거래일 목록이 같다
        c = sorted(d for d in ds if d >= yd.name + "0401")
        if c:
            out.append(c[0])
    return out


def main():
    o = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"d": {}}
    want = [d for d in decision_dates() if d not in o["d"]]
    if not want:
        print("과거 시점 시가총액: 새로 받을 날 없음(%s)" % ", ".join(sorted(o["d"])))
        return
    for d in want:
        rows = fm.fsc_day(d)
        if len(rows) < 1500:
            print("%s: 받은 종목 %d — 너무 적어 저장하지 않음" % (d, len(rows)))
            continue
        o["d"][d] = {r["srtnCd"]: [fm.iv(r.get("mrktTotAmt")), fm.iv(r.get("lstgStCnt")), fm.iv(r.get("clpr"))] for r in rows if r.get("srtnCd")}
        print("%s: %d종목" % (d, len(o["d"][d])))
    o["meta"] = {"built": datetime.now().strftime("%Y-%m-%d %H:%M"), "src": fm.SRC_FSC, "rule": "사업연도 다음 해 4월 첫 거래일(사업보고서 공시 마감 3월 말 다음)"}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(o, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
