"""금융위원회 시세 오픈API 접근 확인(활용신청 여부·필드·자료 시작일). 결과는 작업 기록에만 남기고 인증키는 출력하지 않는다."""
import json
import os
import urllib.parse
import urllib.request

KEY = os.environ.get("DATA_GO_KR_KEY", "")
B = "https://apis.data.go.kr/1160100/"
EPS = [
    ("주식시세", "GetStockSecuritiesInfoService_V2/getStockPriceInfo_V2"),
    ("수익증권시세", "GetStockSecuritiesInfoService_V2/getSecuritiesPriceInfo_V2"),
    ("신주인수권증권시세", "GetStockSecuritiesInfoService_V2/getPreemptiveRightCertificatePriceInfo_V2"),
    ("주가지수시세", "service/GetMarketIndexInfoService/getStockMarketIndex"),
    ("채권지수시세", "service/GetMarketIndexInfoService/getBondMarketIndex"),
    ("파생상품지수시세", "service/GetMarketIndexInfoService/getDerivationProductMarketIndex"),
    ("ETF시세", "service/GetSecuritiesProductInfoService/getETFPriceInfo"),
    ("ETN시세", "service/GetSecuritiesProductInfoService/getETNPriceInfo"),
    ("ELW시세", "service/GetSecuritiesProductInfoService/getELWPriceInfo"),
    ("KRX상장종목정보", "service/GetKrxListedInfoService/getItemInfo"),
]


def call(path, **q):
    q.update({"serviceKey": KEY, "resultType": "json", "numOfRows": q.get("numOfRows", 1), "pageNo": 1})
    u = B + path + "?" + "&".join("%s=%s" % (k, v if k == "serviceKey" else urllib.parse.quote(str(v))) for k, v in q.items())
    try:
        with urllib.request.urlopen(u, timeout=40) as r:
            t = r.read().decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        return "연결 오류 " + type(e).__name__ + " " + str(getattr(e, "code", "")), None
    try:
        j = json.loads(t)
    except ValueError:
        return "JSON 아님: " + t[:160].replace(KEY, "*"), None
    h = j.get("response", {}).get("header", {})
    b = j.get("response", {}).get("body", {})
    items = (b.get("items") or {}).get("item") or []
    return "%s %s 전체 %s건" % (h.get("resultCode"), h.get("resultMsg"), b.get("totalCount")), (items[0] if items else None)


for name, path in EPS:
    msg, it = call(path, basDt="20261203")
    print("■", name, "—", msg)
    if it:
        print("   필드:", ", ".join("%s=%s" % (k, str(v)[:14]) for k, v in list(it.items())[:22]))
for d in ["20100104", "20150105", "20180102", "20191230"]:
    msg, it = call(EPS[0][1], basDt=d)
    print("주식시세 시작일 확인", d, msg)
for d in ["20100104", "20191230"]:
    msg, it = call(EPS[3][1], basDt=d)
    print("주가지수 시작일 확인", d, msg)
    msg, it = call(EPS[6][1], basDt=d)
    print("ETF 시작일 확인", d, msg)
