"""관세청 「시도별 품목별 수출입실적」(공공데이터포털 오픈API) 내려받기.

GitHub Actions에서 실행하며, 인증키는 저장소 비밀값 DATA_GO_KR_KEY에서 읽는다.
17개 시도 × HS 2단위 품목 × 연도(오픈API가 주는 가장 이른 해~지난해) 수출·수입 금액(천 달러)과 건수를
data/raw/customs_sido_hs2.csv.gz 로 저장한다.
"""
import csv
import gzip
import json
import os
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
URL = "https://apis.data.go.kr/1220000/sidoitemtrade/getSidoitemtradeList"
OUT = Path(__file__).resolve().parent.parent / "data" / "raw"

# (통계청 시도코드, 시도, 관세청 시도코드 후보) — 강원·전북은 특별자치도 출범 뒤 코드가 바뀌어 두 가지를 차례로 시도한다
SIDO = [
    ("11", "서울특별시", ["11"]), ("21", "부산광역시", ["26"]), ("22", "대구광역시", ["27"]),
    ("23", "인천광역시", ["28"]), ("24", "광주광역시", ["29"]), ("25", "대전광역시", ["30"]),
    ("26", "울산광역시", ["31"]), ("29", "세종특별자치시", ["36"]), ("31", "경기도", ["41"]),
    ("32", "강원특별자치도", ["51", "42"]), ("33", "충청북도", ["43"]), ("34", "충청남도", ["44"]),
    ("35", "전북특별자치도", ["52", "45"]), ("36", "전라남도", ["46"]), ("37", "경상북도", ["47"]),
    ("38", "경상남도", ["48"]), ("39", "제주특별자치도", ["50"]),
]



def gz_wt(path, newline=""):
    """내용이 같으면 바이트도 같은 .gz(압축 시각을 0으로) — 자동 갱신 때 바뀐 것이 없으면 커밋이 생기지 않게."""
    import gzip as _g, io as _io
    return _io.TextIOWrapper(_g.GzipFile(path, "wb", mtime=0), encoding="utf-8", newline=newline)

def num(s):
    s = (s or "").replace(",", "").strip()
    try:
        return int(float(s))
    except ValueError:
        return None


def call(params, tries=4):
    q = urllib.parse.urlencode({"serviceKey": KEY, **params})
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(URL + "?" + q, headers={"User-Agent": "Mozilla/5.0 (gbstatistics.kr data update)"})
            with urllib.request.urlopen(req, timeout=120) as r:
                root = ET.fromstring(r.read())
            code = root.findtext(".//resultCode")
            if code not in ("00", None):
                raise RuntimeError(f"resultCode {code}: {root.findtext('.//resultMsg')}")
            time.sleep(0.8)
            return [{c.tag: (c.text or "") for c in item} for item in root.iter("item")]
        except Exception as e:  # noqa: BLE001
            last = str(e).replace(KEY, "***")
            print(f"  retry {i + 1}: {last}", file=sys.stderr)
            time.sleep(6 * (i + 1))
    raise RuntimeError(f"failed: {last}")


def main():
    if not KEY:
        sys.exit("DATA_GO_KR_KEY is empty")
    wanted = os.environ.get("JOBS", "").replace(",", " ").split()
    if wanted and "customs" not in wanted:
        print("customs: skipped")
        return
    last_year = datetime.now(timezone.utc).year - 1
    # 가장 이른 해 찾기: 서울로 한 해씩 거슬러 올라가 자료가 없거나 오류가 나는 해 바로 다음 해부터 받는다(최장 기간 원칙)
    first = 2020
    for y in range(2019, 1994, -1):
        try:
            got = call({"strtYymm": f"{y}01", "endYymm": f"{y}12", "sidoCd": SIDO[0][2][0]}, tries=2)
        except RuntimeError:
            got = []
        if not any(i.get("hsSgn") for i in got):
            break
        first = y
    print(f"customs: {first}~{last_year}")
    recs, errors, used = [], [], {}
    for code, name, cands in SIDO:
        for year in range(first, last_year + 1):
            items = []
            for c in ([used[code]] if code in used else cands):
                try:
                    items = call({"strtYymm": f"{year}01", "endYymm": f"{year}12", "sidoCd": c})
                except RuntimeError as e:
                    errors.append(f"{name} {year} ({c}): {e}")
                    items = []
                total = next((num(i.get("expUsdAmt")) for i in items if i.get("priodTitle") == "총계"), None)
                if items and total:
                    used[code] = c
                    break
            for i in items:
                if not i.get("hsSgn"):
                    continue
                recs.append([year, code, name, i["hsSgn"].strip(), i.get("korePrlstNm", "").strip(),
                             num(i.get("expUsdAmt")), num(i.get("impUsdAmt")), num(i.get("expLnCnt")), num(i.get("impLnCnt"))])
            print(f"  {name} {year}: {len(items)} items")
    OUT.mkdir(parents=True, exist_ok=True)
    with gz_wt(OUT / "customs_sido_hs2.csv.gz") as f:
        w = csv.writer(f)
        w.writerow(["연도", "시도코드", "시도", "HS2", "품목", "수출(천달러)", "수입(천달러)", "수출건수", "수입건수"])
        w.writerows(recs)
    log = {"finished": datetime.now(timezone.utc).isoformat(), "rows": len(recs), "years": [first, last_year],
           "sido_codes": used, "errors": errors}
    (OUT / "customs_log.json").write_text(json.dumps(log, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"wrote customs_sido_hs2.csv.gz: {len(recs)} rows; errors {len(errors)}")


if __name__ == "__main__":
    main()
