"""상장기업 본사 주소 → 좌표 → data/market/hq.json

1) 금융위원회 「기업기본정보」 기업개요조회(공공데이터포털 오픈API 15043184, getCorpOutline_V2)로
   법인등록번호별 본사 주소를 받는다(인증키: 저장소 비밀값 DATA_GO_KR_KEY).
2) 좌표는 data/market/hq_geo.json(법인등록번호 → 위도·경도)에서 가져온다. 이 파일은 사이트 주소에 등록된
   카카오 지도 주소 검색으로 만든 것이다(국외 서버에서는 국내 주소 검색 API가 막혀 있어 브라우저에서 만든다).
   주소가 바뀐 법인은 좌표를 버리고, 지도 화면이 그 법인만 다시 주소 검색한다.
3) 좌표가 가리키는 시도가 전자공시 기업개황의 본사 시도와 다르면 쓰지 않는다(엉뚱한 동명 주소 방지).
이미 받은 법인은 다시 받지 않는다(이어받기). 표준 라이브러리만 쓴다.
실행: python3 scripts/fetch_hq_geo.py [probe|full]
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
M = ROOT / "data" / "market"
RAW = M / "hq_raw.json"
OUT = M / "hq.json"
KEY = os.environ.get("DATA_GO_KR_KEY", "").strip()
URL = "https://apis.data.go.kr/1160100/service/GetCorpBasicInfoService_V2/getCorpOutline_V2"
VW = "https://api.vworld.kr/req/address"
SIDO = {"11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주", "25": "대전", "26": "울산", "29": "세종", "31": "경기",
        "32": "강원", "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북", "38": "경남", "39": "제주"}
FULL = {"서울": "서울특별시", "부산": "부산광역시", "대구": "대구광역시", "인천": "인천광역시", "광주": "광주광역시", "대전": "대전광역시", "울산": "울산광역시",
        "세종": "세종특별자치시", "경기": "경기도", "강원": "강원", "충북": "충청북도", "충남": "충청남도", "전북": "전", "전남": "전라남도",
        "경북": "경상북도", "경남": "경상남도", "제주": "제주특별자치도"}


def vworld_key():
    t = (ROOT / "land" / "vworld-key.js").read_text(encoding="utf-8")
    m = re.search(r"'gbstatistics\.kr'\s*:\s*'([0-9A-Fa-f-]{20,})'", t)
    return m.group(1) if m else ""


def get(url, q, tries=3):
    full = url + "?" + urllib.parse.urlencode(q)
    for i in range(tries):
        try:
            with urllib.request.urlopen(full, timeout=40) as r:
                return json.loads(r.read().decode("utf-8", "replace"))
        except (urllib.error.URLError, TimeoutError, ValueError) as e:
            if i == tries - 1:
                print("  실패", type(e).__name__, str(e)[:80].replace(KEY, "***"))
                return None
            time.sleep(2 + i * 3)


def outline(crno):
    j = get(URL, {"serviceKey": KEY, "pageNo": 1, "numOfRows": 10, "resultType": "json", "crno": crno})
    try:
        it = j["response"]["body"]["items"]["item"]
    except (TypeError, KeyError):
        return None
    if isinstance(it, dict):
        it = [it]
    if not it:
        return None
    it.sort(key=lambda x: str(x.get("basDt", "")), reverse=True)
    return it[0]


def clean(a):
    a = re.sub(r"\(.*?\)", " ", a or "")
    a = re.split(r",", a)[0]
    return re.sub(r"\s+", " ", a).strip()


def geocode(addr, vkey):
    for typ in ("road", "parcel"):
        j = get(VW, {"service": "address", "request": "getCoord", "version": "2.0", "crs": "epsg:4326", "refine": "true", "simple": "false",
                     "format": "json", "type": typ, "address": addr, "key": vkey, "domain": "https://gbstatistics.kr"})
        try:
            r = j["response"]
            if r.get("status") == "OK":
                p = r["result"]["point"]
                lv1 = (r.get("refined") or {}).get("structure", {}).get("level1", "")
                return float(p["y"]), float(p["x"]), typ, lv1
        except (TypeError, KeyError, ValueError):
            pass
    return None


def main():
    mode = (sys.argv[1] if len(sys.argv) > 1 else "full").strip()
    if not KEY:
        sys.exit("DATA_GO_KR_KEY 가 없습니다")
    vkey = vworld_key()
    fin = json.loads((M / "fin.json").read_text(encoding="utf-8"))
    st = json.loads((M / "stocks.json").read_text(encoding="utf-8"))
    C = {c: i for i, c in enumerate(st["cols"])}
    if mode == "probe":
        it = outline("1301110006246")
        print("PROBE 기업개요 필드:", sorted((it or {}).keys()))
        for k, v in (it or {}).items():
            if any(s in k.lower() for s in ("adr", "addr", "ozp", "zip", "nm", "dt")):
                print("  ", k, "=", str(v)[:80])
        for cr in sorted(set(fin["code2crno"].values()))[:: 400]:
            x = outline(cr) or {}
            print("  PROBE 규모", cr[:6], x.get("corpNm"), repr(x.get("smenpYn")), repr(x.get("enpEmpeCnt")), x.get("basDt"))
        print("PROBE 브이월드 키", "있음" if vkey else "없음")
        g = geocode("경기도 수원시 영통구 삼성로 129", vkey) if vkey else None
        print("PROBE 좌표", g)
        return
    raw = json.loads(RAW.read_text(encoding="utf-8")) if RAW.exists() else {}
    crnos = sorted(set(fin["code2crno"].values()))
    t0 = time.time(); n = 0
    todo = [c for c in crnos if not (c in raw and raw[c].get("ok"))]
    lim = float(os.environ.get("HQ_MINUTES", "80")) * 60

    def one(c):
        if time.time() - t0 > lim:
            return c, None
        it = outline(c)
        if not it:
            return c, {"ok": False, "at": datetime.now(timezone.utc).isoformat()[:10]}
        a = " ".join(x for x in (it.get("enpBsadr") or "", it.get("enpDtadr") or "") if x).strip()
        return c, {"ok": True, "addr": a, "zip": it.get("enpOzpno") or "", "nm": it.get("corpNm") or "", "bas": it.get("basDt") or ""}

    # 한 건에 1~2초가 걸려 네 건씩 나눠 받는다(같은 결과, 시간만 줄어듦)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=4) as ex:
        for c, rec in ex.map(one, todo):
            if rec is None:
                continue
            raw[c] = rec; n += 1
            if n % 200 == 0:
                RAW.write_text(json.dumps(raw, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"); print("진행", n, "/", len(todo))
    if n < len(todo):
        print("시간 제한으로 멈춤 — 다음 실행에서 이어 받음", n, "/", len(todo))
    RAW.write_text(json.dumps(raw, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # 브라우저에서 만든 좌표(주소가 같을 때만 사용)
    G = M / "hq_geo.json"
    geo = json.loads(G.read_text(encoding="utf-8")).get("g", {}) if G.exists() else {}
    for c, rec in raw.items():
        g = geo.get(c)
        if g and rec.get("ok") and g[3] == clean(rec.get("addr", "")):
            rec.update({"lat": g[0], "lng": g[1], "typ": "road" if g[2] == 1 else "parcel", "lv1": g[4] if len(g) > 4 else ""})
    # 종목별 결과: 좌표 시도 = 전자공시 본사 시도일 때만 사용
    out, bad, miss, addr = {}, 0, 0, {}
    for r in st["rows"]:
        code, sd = r[C["종목코드"]], str(r[C["본사 시도 코드"]] or "")
        cr = fin["code2crno"].get(code, "")
        rec = raw.get(cr, {})
        if rec.get("ok") and rec.get("addr"):
            addr[code] = [cr, clean(rec["addr"])]
        if not rec.get("lat"):
            miss += 1; continue
        lv1 = rec.get("lv1", ""); short = SIDO.get(sd, ""); want = FULL.get(short, "")
        if sd and lv1 and not (lv1.startswith(short) or (want and lv1.startswith(want))) and not (sd in ("24", "36") and ("광주" in lv1 or "전남" in lv1 or "전라남도" in lv1)):
            bad += 1; continue
        out[code] = [rec["lat"], rec["lng"], 1 if rec.get("typ") == "road" else 2]
    # 공공데이터 주소로 찾지 못한 종목: 카카오 장소·주소 검색으로 확인한 보완 좌표(data/market/hq_fix.json)
    FX = M / "hq_fix.json"
    fix = json.loads(FX.read_text(encoding="utf-8")).get("p", {}) if FX.exists() else {}
    nfix = 0
    for code, v in fix.items():
        if code in out:
            continue
        out[code] = [v[0], v[1], v[2]]; nfix += 1
        cr = addr.get(code, [fin["code2crno"].get(code, ""), ""])[0]
        addr[code] = [cr, v[3]]
    miss = sum(1 for r in st["rows"] if r[C["종목코드"]] not in out)
    res = {"addr": addr, "meta": {"built": datetime.now(timezone.utc).isoformat()[:16].replace("T", " "), "n": len(out), "fix": nfix, "miss": miss, "mismatch": bad,
                    "src": "주소: 금융위원회 「기업기본정보」 기업개요(공공데이터포털 오픈API 15043184) · 좌표: 카카오 지도 주소 검색",
                    "cols": ["위도", "경도", "좌표 기준(1 도로명, 2 지번, 3 장소 검색, 4 주소 정리 후 검색)"]}, "p": out}
    OUT.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("본사 좌표", len(out), "보완", nfix, "좌표 없음", miss, "시도 불일치 제외", bad, "법인", len(raw))


if __name__ == "__main__":
    main()
