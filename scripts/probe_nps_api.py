"""공공데이터포털 오픈API 응답 형식 확인용(국민연금 가입 사업장, 관세청 수출입실적).

인증키는 저장소 비밀값 DATA_GO_KR_KEY에서 읽고, 응답 본문만 data/raw/api_probe.json에 저장한다(요청 주소와 인증키는 남기지 않는다).
"""
import json
import os
import time
import urllib.parse
import urllib.request
from pathlib import Path

KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
NPS = "https://apis.data.go.kr/B552015/NpsBplcInfoInqireServiceV2/"
CUS = "https://apis.data.go.kr/1220000/"
OUT = Path(__file__).resolve().parent.parent / "data" / "raw" / "api_probe.json"


def get(url, params, keep=6000):
    q = urllib.parse.urlencode({"serviceKey": KEY, **params})
    try:
        req = urllib.request.Request(url + "?" + q, headers={"User-Agent": "Mozilla/5.0 (gbstatistics.kr)"})
        with urllib.request.urlopen(req, timeout=90) as r:
            body = r.read().decode("utf-8", "replace")
            return {"status": r.status, "length": len(body), "body": body[:keep]}
    except Exception as e:  # noqa: BLE001
        msg = str(e).replace(KEY, "***") if KEY else str(e)
        return {"error": msg[:500]}


def label(op, p):
    return op + " " + ",".join(f"{k}={v}" for k, v in p.items() if k != "serviceKey")


def main():
    if not KEY:
        raise SystemExit("DATA_GO_KR_KEY is empty")
    res = {}

    # 국민연금: 기본정보 검색
    for p in [
        {"wkplNm": "포스코", "pageNo": 1, "numOfRows": 3, "dataType": "json"},
        {"wkplNm": "포스코", "ldongAddrMgplDgCd": "47", "ldongAddrMgplSgguCd": "111", "pageNo": 1, "numOfRows": 3, "dataType": "json"},
        {"ldongAddrMgplDgCd": "47", "ldongAddrMgplSgguCd": "190", "pageNo": 1, "numOfRows": 3, "dataType": "json"},
        {"wkplNm": "", "ldongAddrMgplDgCd": "47", "pageNo": 1, "numOfRows": 3, "dataType": "json"},
        {"wkplNm": "주식회사", "ldongAddrMgplDgCd": "47", "ldongAddrMgplSgguCd": "190", "pageNo": 1, "numOfRows": 3, "dataType": "json"},
    ]:
        res[label("nps/getBassInfoSearchV2", p)] = get(NPS + "getBassInfoSearchV2", p)
        time.sleep(1)

    seq = None
    for v in res.values():
        b = v.get("body", "")
        for token in ("\"seq\":", "<seq>", "\"seq\" :"):
            if token in b:
                part = b.split(token, 1)[1]
                seq = "".join(ch for ch in part[:30] if ch.isdigit())
                break
        if seq:
            break
    if seq:
        for op, p in [
            ("getDetailInfoSearchV2", {"seq": seq, "dataType": "json"}),
            ("getPdAcctoSttusInfoSearchV2", {"seq": seq, "dataType": "json"}),
            ("getPdAcctoSttusInfoSearchV2", {"seq": seq, "dataCrtYm": "202510", "dataType": "json"}),
            ("getPdAcctoSttusInfoSearchV2", {"seq": seq, "dataCrtYm": "202110", "dataType": "json"}),
        ]:
            res[label("nps/" + op, p)] = get(NPS + op, p)
            time.sleep(1)

    # 관세청: 시도별 품목별, 품목별 국가별, 경제권별, 품목별
    for path, p in [
        ("sidoitemtrade/getSidoitemtradeList", {"strtYymm": "202401", "endYymm": "202412", "sidoCd": "47"}),
        ("sidoitemtrade/getSidoitemtradeList", {"strtYymm": "202412", "endYymm": "202412", "sidoCd": "47"}),
        ("nitemtrade/getNitemtradeList", {"strtYymm": "202401", "endYymm": "202412", "cntyCd": "US", "hsSgn": "85"}),
        ("continenttradet/getContinenttradeList", {"strtYymm": "202401", "endYymm": "202412"}),
        ("continenttrade/getContinenttradeList", {"strtYymm": "202401", "endYymm": "202412"}),
        ("Itemtrade/getItemtradeList", {"strtYymm": "202412", "endYymm": "202412", "hsSgn": "85"}),
    ]:
        res[label("customs/" + path, p)] = get(CUS + path, p)
        time.sleep(1)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"seq": seq, "responses": res}, ensure_ascii=False, indent=1), encoding="utf-8")
    for k, v in res.items():
        print(k, "->", v.get("status"), v.get("length"), v.get("error", "")[:120])


if __name__ == "__main__":
    main()
