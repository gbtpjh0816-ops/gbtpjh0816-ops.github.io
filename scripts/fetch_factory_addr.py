"""한국산업단지공단 「전국등록공장현황」(공공데이터포털 15105482) 공장 주소 → data/factory/factory_addr.csv.gz

공공데이터포털 파일데이터 자동변환 API(api.odcloud.kr)로 받는다(인증키: 저장소 비밀값 DATA_GO_KR_KEY).
항목: 회사명, 단지명, 생산품, 공장주소. 개인사업자 이름이 섞이지 않도록 법인(주식회사·(주) 등)만 남긴다.
실행: python3 scripts/fetch_factory_addr.py [probe|full]
"""
import csv
import gzip
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "factory" / "factory_addr.csv.gz"
KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
NS = "15105482/v1"
DOC = "https://infuser.odcloud.kr/oas/docs?namespace=" + NS
API = "https://api.odcloud.kr/api"
CORP = re.compile(r"주식회사|\(주\)|㈜|\(유\)|유한회사|\(합\)|합자회사|\(재\)|재단법인|\(사\)|사단법인|협동조합|\(株\)|농업회사법인|영농조합법인")


def get(url, tries=4, hdr=None):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=hdr or {}), timeout=60) as r:
                return json.loads(r.read().decode("utf-8", "replace"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")[:200]
            print("  HTTP", e.code, body.replace(KEY, "***"))
            if e.code in (401, 403):
                return None
        except (urllib.error.URLError, TimeoutError, ValueError) as e:
            print("  실패", type(e).__name__, str(e)[:80].replace(KEY, "***"))
        time.sleep(3 + i * 5)
    return None


def latest_path():
    """문서에서 가장 최근 기준일의 uddi 경로를 고른다."""
    j = get(DOC)
    paths = []
    for p, v in (j or {}).get("paths", {}).items():
        s = json.dumps(v, ensure_ascii=False)
        m = re.search(r"(20\d{6})", s)
        paths.append((m.group(1) if m else "", p))
    paths.sort()
    print("API 목록:", paths)
    return paths[-1] if paths else (None, None)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "full"
    if not KEY:
        print("DATA_GO_KR_KEY 가 없습니다"); sys.exit(1)
    base, path = latest_path()
    if not path:
        print("API 경로를 찾지 못함"); sys.exit(1)
    # 인증키 형태(인코딩·디코딩)에 따라 받는 방식이 달라 차례로 시험한다
    dk = urllib.parse.unquote(KEY)
    forms = [("디코딩키 인코딩", lambda q: urllib.parse.urlencode(dict(q, serviceKey=dk))),
             ("원래 키 그대로", lambda q: urllib.parse.urlencode(q) + "&serviceKey=" + KEY),
             ("원래 키 인코딩", lambda q: urllib.parse.urlencode(dict(q, serviceKey=KEY)))]
    form = None
    for nm, f in forms:
        if get(API + path + "?" + f({"page": 1, "perPage": 1, "returnType": "JSON"}), tries=1):
            form = f; print("인증 방식:", nm); break
        print("인증 실패:", nm)
    if not form:
        j = get(API + path + "?" + urllib.parse.urlencode({"page": 1, "perPage": 1, "returnType": "JSON"}), tries=1, hdr={"Authorization": "Infuser " + dk})
        print("머리글(디코딩키)", "성공" if j else "실패")
        sys.exit(1)
    url = lambda page, per: API + path + "?" + form({"page": page, "perPage": per, "returnType": "JSON"})
    first = get(url(1, 5))
    total = first.get("totalCount", 0)
    print("기준일", base, "전체", total, "건, 항목", sorted((first.get("data") or [{}])[0].keys()))
    if mode == "probe":
        for r in first.get("data", [])[:5]:
            print("  ", {k: str(v)[:40] for k, v in r.items()})
        return
    rows, per, page = [], 5000, 1
    while (page - 1) * per < total:
        j = get(url(page, per))
        if not j:
            print("중단", page); sys.exit(1)
        rows += j.get("data", [])
        print("받음", len(rows), "/", total)
        page += 1
    assert len(rows) == total, (len(rows), total)
    buf = io.StringIO(); w = csv.writer(buf)
    w.writerow(["회사명", "단지명", "생산품", "공장주소"])
    n = 0
    for r in rows:
        nm = (r.get("회사명") or "").strip()
        if not CORP.search(nm):
            continue
        w.writerow([nm, (r.get("단지명") or "").strip(), (r.get("생산품") or "").strip(), (r.get("공장주소") or "").strip()]); n += 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUT, "wt", encoding="utf-8", compresslevel=9) as f:
        f.write(buf.getvalue())
    (OUT.parent / "factory_addr.meta.json").write_text(json.dumps({"기준일": base, "전체": total, "법인": n, "출처": "한국산업단지공단 「전국등록공장현황」(공공데이터포털 15105482)"}, ensure_ascii=False), encoding="utf-8")
    print("저장", n, "건(법인)")


if __name__ == "__main__":
    main()
