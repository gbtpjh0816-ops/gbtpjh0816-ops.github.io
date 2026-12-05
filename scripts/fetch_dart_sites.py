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


def reports(cc):
    """최근 사업보고서 후보(최신 순). 정정 보고서가 첨부만 고친 경우를 대비해 여러 건을 돌려준다."""
    j = get("list.json", {"corp_code": cc, "bgn_de": "20240101", "end_de": time.strftime("%Y%m%d"), "pblntf_detail_ty": "A001",
                          "last_reprt_at": "N", "page_count": 20})
    if not j or j.get("status") != "000":
        return []
    return [r for r in j.get("list", []) if "사업보고서" in r.get("report_nm", "")]


def latest(cc):
    r = reports(cc)
    return r[0] if r else None


def body(rcp):
    """사업보고서 원문에서 'I. 회사의 개요'와 'II. 사업의 내용' 본문을 글자로 돌려준다."""
    b = get("document.xml", {"rcept_no": rcp}, binary=True)
    if not b or b[:2] != b"PK":
        return ""
    z = zipfile.ZipFile(io.BytesIO(b))
    x = ""
    for n in sorted(z.namelist(), key=lambda n: (len(n), n)):
        y = z.read(n).decode("utf-8", "replace")
        if re.search(r"사업의\s*내용", y) and re.search(r"회사의\s*개요", y):
            x = y; break
    if not x:
        return ""
    heads = [(m.start(), re.sub(r"<[^>]+>|\s+", " ", m.group(1)).strip()) for m in re.finditer(r"<TITLE[^>]*ATOC=\"Y\"[^>]*>(.*?)</TITLE>", x, re.S)]
    parts = []
    for k, (pos, t) in enumerate(heads):
        if re.match(r"^(I|II)\.\s*(회사의\s*개요|사업의\s*내용)", t):
            end = len(x)
            for p2, t2 in heads[k + 1:]:
                if re.match(r"^[IVX]+\.\s", t2):
                    end = p2; break
            parts.append(x[pos:end])
    if not parts:
        i = x.find("사업의 내용"); parts = [x[max(0, i - 60000):i + 400000]] if i >= 0 else []
    t = re.sub(r"<[^>]+>", " ", " ".join(parts))
    t = re.sub(r"&nbsp;|&#160;", " ", t)
    return re.sub(r"\s+", " ", t)


FACW = re.compile(r"공장|사업장|생산|제조|설비|소재지|본점|본사|공단|산업단지|단지|연구소|물류|플랜트|라인|캠퍼스|부지|지점|센터")


def check(txt, kws):
    """지명이 나온 횟수(hit)와, 그 가운데 앞뒤 40자 안에 공장·사업장 같은 말이 함께 나온 횟수(ctx)."""
    hit, ctx, ex = {}, {}, {}
    for k in kws:
        n = c = 0
        # 지명 줄기(예: 양산)는 다른 낱말 속(원양산업)에서 잡히지 않게 앞뒤 글자를 본다
        if k.startswith("@"):
            pat = r"(?<![가-힣])" + re.escape(k[1:]) + r"(?:광역시|특별시)?\s?(?:[가-힣]{0,4}\s?)?(?:제?\d?\s?공장|사업장|생산공장)"
        elif re.search(r"(로|길)$", k) or re.search(r"(시|군|구)$", k):
            pat = r"(?<![가-힣])" + re.escape(k)
        else:
            pat = r"(?<![가-힣])" + re.escape(k) + r"(?=시|군|구|공장|사업장|산업|공단|일반|국가|지방|첨단|제\d|[^가-힣]|$)"
        for m in re.finditer(pat, txt):
            n += 1
            w = txt[max(0, m.start() - 40):m.end() + 40]
            if FACW.search(w):
                c += 1
                if k not in ex:
                    ex[k] = txt[max(0, m.start() - 40):m.end() + 60]
        hit[k] = n; ctx[k] = c
        if n and k not in ex:
            i = txt.find(k); ex[k] = txt[max(0, i - 40):i + 60]
    return hit, ctx, ex


SZK = [("sm", "중소기업"), ("mid", "중견기업"), ("ven", "벤처기업")]


def size_of(txt):
    """'회사의 개요'의 기업 구분 표(중소기업·중견기업·벤처기업 해당 여부)를 읽는다."""
    out = {}
    for k, w in SZK:
        m = re.search(w + r"\s*해당\s*여부\s*([^가-힣]{0,12})(미해당|해당|비해당|아니오|예|부|여)", txt)
        if m:
            v = m.group(2); out[k] = "Y" if v in ("해당", "예", "여") else "N"
    if re.search(r"(상호출자제한|공시대상)\s*기업\s*집단", txt):
        out["grp"] = 1
    return out


def size_run(cc, mode):
    """상장사 기업 규모(사업보고서 회사의 개요 기준). 공장 지도에 오른 회사부터 받는다."""
    so = ROOT / "data" / "dart" / "size.json"
    if mode == "size-probe":
        for code in (sys.argv[2] if len(sys.argv) > 2 else "005930").split(","):
            for r in reports(cc.get(code, ""))[:3]:
                t = body(r["rcept_no"])
                if t:
                    i = t.find("해당 여부"); print(code, r["report_nm"], size_of(t), t[max(0, i - 200):i + 300]); break
        return
    fac = json.loads((ROOT / "data" / "market" / "fac.json").read_text(encoding="utf-8"))["f"]
    st = json.loads((ROOT / "data" / "market" / "stocks.json").read_text(encoding="utf-8"))
    # 순서: 공장 지도에 오른 회사 중 중소기업이 아닌 회사(금융위 기업개요 기준) → 나머지 비중소 → 그 밖의 회사
    fin = json.loads((ROOT / "data" / "market" / "fin.json").read_text(encoding="utf-8"))
    smp = ROOT / "data" / "market" / "smenp.json"
    sm = json.loads(smp.read_text(encoding="utf-8")).get("c", {}) if smp.exists() else {}
    isS = lambda c: (sm.get(fin["code2crno"].get(c, "")) or [""])[0] == "Y"
    fc = list(dict.fromkeys(f[0] for f in fac)); ac = [r[0] for r in st["rows"]]
    codes = list(dict.fromkeys([c for c in fc if not isS(c)] + [c for c in ac if not isS(c)] + fc + ac))
    res = json.loads(so.read_text(encoding="utf-8")) if so.exists() else {}
    t0, n = time.time(), 0
    for code in codes:
        if code in res and (res[code].get("sm") or res[code].get("tries", 0) >= 2):
            continue
        if time.time() - t0 > float(os.environ.get("DART_MINUTES", "80")) * 60:
            print("시간 제한으로 멈춤 — 다음 실행에서 이어 받음"); break
        rec = {"tries": res.get(code, {}).get("tries", 0) + 1}
        c = cc.get(code)
        if c:
            for r in reports(c)[:3]:
                t = body(r["rcept_no"])
                if t:
                    rec.update(size_of(t)); rec.update({"rcp": r["rcept_no"], "dt": r["rcept_dt"]})
                    if rec.get("sm"):
                        break
        res[code] = rec; n += 1
        if n % 25 == 0:
            so.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print("진행", n, len(res), "/", len(codes))
        time.sleep(0.2)
    so.parent.mkdir(parents=True, exist_ok=True)
    so.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("저장", len(res), "/", len(codes), "규모 확인", sum(1 for v in res.values() if v.get("sm")))


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "full"
    if not KEY:
        print("DART_API_KEY 가 없습니다"); sys.exit(1)
    cc = corp_codes()
    print("고유번호", len(cc))
    if mode.startswith("size"):
        return size_run(cc, mode)
    cand = json.loads(CAND.read_text(encoding="utf-8"))["firms"]
    if mode == "probe":
        code = sys.argv[2] if len(sys.argv) > 2 else "005930"
        f = next((f for f in cand if f[0] == code), [code, "", ["구미"], []])
        kws = f[2] + (f[3] if len(f) > 3 else []) + ["제주"]
        for r in reports(cc.get(code, ""))[:3]:
            t = body(r["rcept_no"]); print("보고서", r["rcept_no"], r["report_nm"], "본문 길이", len(t))
            if t:
                print(check(t, kws)); break
        return
    res = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    t0, n = time.time(), 0
    for f in cand:
        code, name, kws = f[0], f[1], f[2] + (f[3] if len(f) > 3 else [])
        old = res.get(code)
        if old and set(kws) <= set(old.get("ctx", {})) and old.get("len") and old.get("v") == 2:
            continue
        if time.time() - t0 > float(os.environ.get("DART_MINUTES", "80")) * 60:
            print("시간 제한으로 멈춤 — 다음 실행에서 이어 받음"); break
        c = cc.get(code)
        rec = {"cc": c or "", "rcp": "", "hit": {}, "v": 2}
        if c:
            for r in reports(c)[:3]:
                t = body(r["rcept_no"])
                rec.update({"rcp": r["rcept_no"], "nm": r["report_nm"], "dt": r["rcept_dt"], "len": len(t)})
                if t:
                    rec["hit"], rec["ctx"], rec["ex"] = check(t, kws)
                    break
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
