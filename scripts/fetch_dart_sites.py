"""DART 사업보고서 'II. 사업의 내용'에서 사업장 소재지(시·군·구 이름)를 모아 등록공장 대조에 쓴다.

금융감독원 전자공시시스템(dart.fss.or.kr) 공개 화면을 회사별로 차례로 읽는다(요청 사이 간격을 둔다).
결과: data/dart/sites.json  {종목코드: {"rcp": 접수번호, "nm": 보고서명, "sgg": [본문에 나오는 시군구 이름...]}}
실행: python3 scripts/fetch_dart_sites.py probe 삼성전자
      python3 scripts/fetch_dart_sites.py full   (data/market/fac_cand.json 의 후보 회사만)
"""
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "dart" / "sites.json"
CAND = ROOT / "data" / "market" / "fac_cand.json"
BASE = "https://dart.fss.or.kr"
UA = {"User-Agent": "Mozilla/5.0 (research; gbstatistics.kr non-commercial)", "Referer": BASE + "/dsab007/main.do"}


def req(url, data=None, tries=3):
    for i in range(tries):
        try:
            r = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode() if data else None, headers=UA)
            with urllib.request.urlopen(r, timeout=40) as f:
                return f.read().decode("utf-8", "replace")
        except Exception as e:  # noqa: BLE001
            print("  실패", type(e).__name__, str(e)[:100])
            time.sleep(3 + 5 * i)
    return ""


def latest_report(name):
    """회사명으로 최근 사업보고서 접수번호를 찾는다."""
    q = {"currentPage": 1, "maxResults": 15, "maxLinks": 10, "sort": "date", "series": "desc", "textCrpCik": "", "textCrpNm": name,
         "startDate": "20240101", "endDate": time.strftime("%Y%m%d"), "publicType": "A001", "finalReport": "recent"}
    h = req(BASE + "/dsab007/detailSearch.do", q)
    rows = re.findall(r'<tr[^>]*>(.*?)</tr>', h, re.S)
    for row in rows:
        m = re.search(r'rcpNo=(\d{14})[^>]*>\s*(?:<[^>]+>\s*)*([^<]*사업보고서[^<]*)', row)
        c = re.search(r'title="([^"]*)\s*기업개황', row) or re.search(r'openCorpInfoNew\([^)]*\)[^>]*>\s*([^<]+)<', row)
        if m:
            corp = html.unescape(c.group(1)).strip() if c else ""
            return m.group(1), re.sub(r"\s+", " ", m.group(2)).strip(), corp
    return None, None, None


def section_text(rcp):
    h = req(BASE + "/dsaf001/main.do?rcpNo=" + rcp)
    nodes = re.findall(r"node\d+\['text'\]\s*=\s*\"([^\"]*)\";.*?node\d+\['rcpNo'\]\s*=\s*\"(\d+)\";\s*node\d+\['dcmNo'\]\s*=\s*\"(\d+)\";\s*node\d+\['eleId'\]\s*=\s*\"(\d+)\";\s*node\d+\['offset'\]\s*=\s*\"(\d+)\";\s*node\d+\['length'\]\s*=\s*\"(\d+)\";\s*node\d+\['dtd'\]\s*=\s*\"([^\"]+)\";", h, re.S)
    out = []
    for t, r, d, e, o, l, dtd in nodes:
        if re.search(r"사업의 내용|생산 및 설비|생산설비|사업장|회사의 개요", t):
            v = req(BASE + "/report/viewer.do?" + urllib.parse.urlencode({"rcpNo": r, "dcmNo": d, "eleId": e, "offset": o, "length": l, "dtd": dtd}))
            out.append(re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", v))))
            time.sleep(0.6)
    return " ".join(out), [n[0] for n in nodes][:40]


SGG = re.compile(r"([가-힣]{1,4}(?:특별시|광역시|특별자치시|도)?\s?[가-힣]{1,5}(?:시|군|구))")


def places(txt):
    s = set()
    for m in re.finditer(r"([가-힣]{2,5}(?:시|군|구))(?=[\s,·)(/]|$)", txt):
        s.add(m.group(1))
    return sorted(s)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "probe"
    if mode == "probe":
        name = sys.argv[2] if len(sys.argv) > 2 else "삼성전자"
        q = {"currentPage": 1, "maxResults": 15, "maxLinks": 10, "sort": "date", "series": "desc", "textCrpCik": "", "textCrpNm": name,
             "startDate": "20240101", "endDate": time.strftime("%Y%m%d"), "publicType": "A001", "finalReport": "recent"}
        h = req(BASE + "/dsab007/detailSearch.do", q)
        print("검색 응답 길이", len(h)); i = h.find("rcpNo"); print("rcpNo 주변:", re.sub(r"\s+", " ", h[max(0, i - 400):i + 600]) if i >= 0 else re.sub(r"\s+", " ", h[:1500]))
        rcp, rn, corp = latest_report(name)
        print("보고서", rcp, rn, corp)
        if rcp:
            t, nodes = section_text(rcp)
            print("목차", nodes)
            print("본문 길이", len(t))
            print("지명", places(t)[:80])
            i = t.find("구미"); print("구미 주변:", t[max(0, i - 120):i + 200] if i >= 0 else "없음")
        return
    cand = json.loads(CAND.read_text(encoding="utf-8"))
    res = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    t0 = time.time()
    for code, name in cand["firms"]:
        if code in res:
            continue
        if time.time() - t0 > float(os.environ.get("DART_MINUTES", "80")) * 60:
            print("시간 제한으로 멈춤"); break
        rcp, rn, corp = latest_report(name)
        rec = {"rcp": rcp, "nm": rn, "corp": corp, "sgg": []}
        if rcp:
            t, _ = section_text(rcp)
            rec["sgg"] = places(t)
            rec["len"] = len(t)
        res[code] = rec
        print(code, name, rcp, len(rec["sgg"]))
        if len(res) % 20 == 0:
            OUT.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        time.sleep(1.0)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("완료", len(res))


if __name__ == "__main__":
    main()
