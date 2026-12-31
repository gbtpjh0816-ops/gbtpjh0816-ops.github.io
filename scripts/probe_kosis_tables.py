"""국가통계포털에서 오래된(2006년 무렵~) 사업체·광업제조업 통계표 목록을 찾는다(20년 추이용).

결과(통계표 ID·이름·수록기간)만 data/raw/kosis_table_probe.json에 저장한다. 인증키는 KOSIS_KEY 비밀값에서 읽는다.
"""
import json
import os
import time
import urllib.parse
import urllib.request
from pathlib import Path

KEY = os.environ.get("KOSIS_KEY", "").strip()
OUT = Path(__file__).resolve().parent.parent / "data" / "raw" / "kosis_table_probe.json"


def call(url, params):
    q = urllib.parse.urlencode({"apiKey": KEY, "format": "json", "jsonVD": "Y", **params})
    try:
        with urllib.request.urlopen(urllib.request.Request(url + "?" + q, headers={"User-Agent": "Mozilla/5.0"}), timeout=90) as r:
            data = json.loads(r.read().decode("utf-8"))
        time.sleep(0.8)
        return data
    except Exception as e:  # noqa: BLE001
        return {"error": str(e).replace(KEY, "***")[:200]}


def search(word):
    d = call("https://kosis.kr/openapi/statisticsSearch.do", {"method": "getList", "searchNm": word, "sort": "RANK", "startCount": 1, "resultCount": 60})
    if not isinstance(d, list):
        return d
    return [{k: x.get(k) for k in ("ORG_ID", "TBL_ID", "TBL_NM", "STAT_NM", "STRT_PRD_DE", "END_PRD_DE", "MT_ATITLE")} for x in d]


def walk(parent, depth=0, out=None):
    out = out if out is not None else []
    d = call("https://kosis.kr/openapi/statisticsList.do", {"method": "getList", "vwCd": "MT_ZTITLE", "parentListId": parent})
    if not isinstance(d, list):
        out.append({"parent": parent, "error": d})
        return out
    for x in d:
        if x.get("TBL_ID"):
            out.append({"path": parent, "ORG_ID": x.get("ORG_ID"), "TBL_ID": x["TBL_ID"], "TBL_NM": x.get("TBL_NM")})
        elif x.get("LIST_ID") and depth < 4:
            out.append({"list": x["LIST_ID"], "name": x.get("LIST_NM"), "depth": depth})
            walk(x["LIST_ID"], depth + 1, out)
    return out


def main():
    res = {"search": {}, "tree": {}}
    for w in ["산업단지 현황 분양 입주업체 가동업체", "산업단지별 생산 수출 고용", "전국산업단지현황", "국가산업단지 단지별 입주업체 생산액",
              "농공단지 현황 입주업체", "산업단지 분양률 미분양",
              "시도 산업 사업체구분별 사업체수 종사자수", "시도별 산업별 사업체수 종사자수 2006", "산업세세분류별 사업체수 종사자수 시도",
              "시군구 산업대분류별 사업체수 종사자수", "시군구별 산업별 사업체수 종사자수", "광업제조업조사 시군구 산업별 주요지표",
              "광업 제조업 시군구 산업중분류 주요지표", "광업제조업조사 시도 산업세세분류", "전국사업체조사 9차", "전국사업체조사 10차 시군구"]:
        res["search"][w] = search(w)
    for parent in ():
        res["tree"][parent] = walk(parent)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print("saved", sum(len(v) if isinstance(v, list) else 0 for v in res["search"].values()))


if __name__ == "__main__":
    main()
