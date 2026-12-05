"""상장법인 중소기업 여부(금융위원회 「기업기본정보」 기업개요 smenpYn) → data/market/smenp.json

법인등록번호마다 기업개요를 한 번씩 받아 중소기업 여부(Y/N), 종업원 수, 기준일자를 남긴다.
인증키: 저장소 비밀값 DATA_GO_KR_KEY. 한 법인씩 차례로 받는다.
"""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_hq_geo as hq  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/market/smenp.json"


def main():
    if not hq.KEY:
        print("DATA_GO_KR_KEY 가 없습니다"); sys.exit(1)
    st = json.loads((ROOT / "data/market/stocks.json").read_text(encoding="utf-8"))
    fin = json.loads((ROOT / "data/market/fin.json").read_text(encoding="utf-8"))
    crs = sorted({fin["code2crno"][r[0]] for r in st["rows"] if fin["code2crno"].get(r[0])})
    old = json.loads(OUT.read_text(encoding="utf-8")).get("c", {}) if OUT.exists() else {}
    out, n, t0 = {}, 0, time.time()

    def one(cr):
        return cr, hq.outline(cr)

    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=4) as ex:  # 본사 주소 받기(fetch_hq_geo.py)와 같은 4개
        for cr, it in ex.map(one, crs):
            if it and it.get("smenpYn") in ("Y", "N"):
                out[cr] = [it["smenpYn"], it.get("enpEmpeCnt") or "", it.get("basDt") or ""]
            elif cr in old:
                out[cr] = old[cr]
            n += 1
            if n % 200 == 0:
                print("진행", n, "/", len(crs), round(time.time() - t0), "초")
    meta = {"built": time.strftime("%Y-%m-%d"), "n": len(out), "of": len(crs),
            "src": "금융위원회 「기업기본정보」 기업개요조회(공공데이터포털 15043184) 중소기업여부(smenpYn)",
            "cols": ["중소기업 여부(Y/N)", "종업원 수", "기준일자"]}
    OUT.write_text(json.dumps({"meta": meta, "c": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("저장", len(out), "/", len(crs), "중소기업", sum(1 for v in out.values() if v[0] == "Y"))


if __name__ == "__main__":
    main()
