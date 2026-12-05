"""상장기업 등록공장 검증: DART 사업보고서 원문(오픈API)에서 공장 소재지 이름이 나오는지 확인한다.

금융감독원 Open DART 오픈API(인증키: 저장소 비밀값 DART_API_KEY)
  1) corpCode.xml  : 종목코드 → 고유번호
  2) list.json     : 최근 사업보고서 접수번호(정기공시 A001, 최종보고서)
  3) document.xml  : 사업보고서 원문(XML 묶음) → 'I. 회사의 개요', 'II. 사업의 내용' 본문만 사용
입력: data/market/fac_cand.json  {firms: [[종목코드, 회사명, [확인할 지명·도로명...]], ...]}
결과: data/dart/sites.json  {종목코드: {cc: 고유번호, rcp: 접수번호, nm: 보고서명, dt: 접수일, len: 본문 글자 수, hit: {지명: 나온 횟수}, ex: {지명: 본문 일부}}}
이미 받은 회사는 건너뛴다(이어받기). 표준 라이브러리만 쓴다.
실행: python3 scripts/fetch_dart_sites.py [probe 종목코드|full]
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
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "dart" / "sites.json"
CAND = ROOT / "data" / "market" / "fac_cand.json"
KEY = os.environ.get("DART_API_KEY", "").strip()
API = "https://opendart.fss.or.kr/api/"


def get(name, q, binary=False, tries=4):
    url = API + name + "?" + urllib.parse.urlencode(dict(q, crtfc_key=KEY))
    for i in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                b = r.read()
                return b if binary else json.loads(b.decode("utf-8", "replace"))
        except (urllib.error.URLError, TimeoutError, ValueError) as e:
            print("  실패", name, type(e).__name__, str(e)[:80].replace(KEY, "***"))
            time.sleep(3 + 6 * i)
    return None


def corp_codes():
    b = get("corpCode.xml", {}, binary=True)
    if not b or b[:2] != b"PK":
        print("고유번호 파일을 받지 못함:", (b or b"")[:200].decode("utf-8", "replace").replace(KEY, "***")); sys.exit(1)
    z = zipfile.ZipFile(io.BytesIO(b))
    x = z.read(z.namelist()[0]).decode("utf-8", "replace")
    m = {}
    for blk in re.findall(r"<list>(.*?)</list>", x, re.S):
        sc = re.search(r"<stock_code>\s*(\w*)\s*</stock_code>", blk)
        cc = re.search(r"<corp_code>(\d+)</corp_code>", blk)
        if sc and cc and sc.group(1).strip():
            m[sc.group(1).strip()] = cc.group(1)
    return m


def latest(cc):
    j = get("list.json", {"corp_code": cc, "bgn_de": "20240101", "end_de": time.strftime("%Y%m%d"), "pblntf_detail_ty": "A001",
                          "last_reprt_at": "Y", "page_count": 10})
    if not j or j.get("status") != "000":
        return None
    for r in j.get("list", []):
        if "사업보고서" in r.get("report_nm", ""):
            return r
    return None


def body(rcp):
    """사업보고서 원문에서 'I. 회사의 개요'와 'II. 사업의 내용' 본문을 글자로 돌려준다."""
    b = get("document.xml", {"rcept_no": rcp}, binary=True)
    if not b or b[:2] != b"PK":
        return ""
    z = zipfile.ZipFile(io.BytesIO(b))
    names = sorted(z.namelist(), key=lambda n: (len(n), n))
    x = z.read(names[0]).decode("utf-8", "replace")
    heads = [(m.start(), re.sub(r"<[^>]+>|\s+", " ", m.group(1)).strip()) for m in re.finditer(r"<TITLE[^>]*ATOC=\"Y\"[^>]*>(.*?)</TITLE>", x, re.S)]
    parts = []
    for k, (pos, t) in enumerate(heads):
        if re.match(r"^(I|II)\.\s*(회사의 개요|사업의 내용)", t):
            end = len(x)
            for p2, t2 in heads[k + 1:]:
                if re.match(r"^[IVX]+\.\s", t2):
                    end = p2; break
            parts.append(x[pos:end])
    if not parts:
        parts = [x[:400000]]
    t = re.sub(r"<[^>]+>", " ", " ".join(parts))
    t = re.sub(r"&nbsp;|&#160;", " ", t)
    return re.sub(r"\s+", " ", t)


def check(txt, kws):
    hit, ex = {}, {}
    for k in kws:
        n = txt.count(k)
        hit[k] = n
        if n:
            i = txt.find(k); ex[k] = txt[max(0, i - 40):i + 60]
    return hit, ex


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "full"
    if not KEY:
        print("DART_API_KEY 가 없습니다"); sys.exit(1)
    cc = corp_codes()
    print("고유번호", len(cc))
    cand = json.loads(CAND.read_text(encoding="utf-8"))["firms"]
    if mode == "probe":
        code = sys.argv[2] if len(sys.argv) > 2 else "005930"
        kws = next((f[2] for f in cand if f[0] == code), ["구미"]) + ["제주"]
        r = latest(cc.get(code, ""))
        print("보고서", r and (r["rcept_no"], r["report_nm"], r["rcept_dt"]))
        if r:
            t = body(r["rcept_no"]); print("본문 길이", len(t)); print(check(t, kws))
        return
    res = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    t0, n = time.time(), 0
    for code, name, kws in cand:
        old = res.get(code)
        if old and set(kws) <= set(old.get("hit", {})) and old.get("rcp"):
            continue
        if time.time() - t0 > float(os.environ.get("DART_MINUTES", "80")) * 60:
            print("시간 제한으로 멈춤 — 다음 실행에서 이어 받음"); break
        c = cc.get(code)
        rec = {"cc": c or "", "rcp": "", "hit": {}}
        if c:
            r = latest(c)
            if r:
                t = body(r["rcept_no"])
                rec.update({"rcp": r["rcept_no"], "nm": r["report_nm"], "dt": r["rcept_dt"], "len": len(t)})
                rec["hit"], rec["ex"] = check(t, kws)
        res[code] = rec; n += 1
        if n % 25 == 0:
            OUT.parent.mkdir(parents=True, exist_ok=True)
            OUT.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print("진행", n, len(res), "/", len(cand))
        time.sleep(0.3)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("저장", len(res), "/", len(cand), "보고서 있음", sum(1 for v in res.values() if v.get("rcp")))


if __name__ == "__main__":
    main()
