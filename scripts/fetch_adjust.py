"""수정주가용 기준가 조정(권리락·액면분할·병합·무상증자·감자 등) 찾기 → data/market/adj.json

한국거래소는 기준가를 조정한 날(권리락·분할·병합·감자 재상장 등)에 '전일 대비'를 조정된 기준가와 견줘 공표한다.
그래서 그날의 기준가 = 종가 − 전일 대비 이고, 조정 비율 = 기준가 ÷ 전 거래일 종가 이다(현금배당락은 기준가를 조정하지 않는다).
이 비율이 1이 아닌 날을 종목마다 모두 찾아 적는다. 화면의 과거 종가는 이 비율을 곱한 수정주가로 바꾼다(scripts/adjust_hist.py).

  python3 scripts/fetch_adjust.py probe [종목코드,…]   시험(몇 종목만, 결과 출력)
  python3 scripts/fetch_adjust.py full                 data/market/hist 에 있는 모든 종목(이어 받기)

원자료: 금융위원회 「주식시세정보」(공공데이터포털 15094808, 원자료 한국거래소) — 종목별·기간별 조회(likeSrtnCd, beginBasDt, endBasDt).
인증키: 저장소 비밀값 DATA_GO_KR_KEY. 한 번에 한 종목씩 차례로 받는다.
"""
import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_market as fm  # noqa: E402
import adjlib  # noqa: E402

OUT = fm.OUT / "adj.json"
T0 = "20200101"
TOL = 0.0005  # 조정 비율이 1에서 0.05% 넘게 벗어날 때만(호가 단위 반올림은 기준가 조정이 아님)


def rows_of(code, t1):
    key = fm.urllib.parse.quote(fm.urllib.parse.unquote(fm.DG_KEY), safe="")
    out, page, size = [], 1, 2000
    while True:
        url = fm.FSC + "?serviceKey=%s&resultType=json&numOfRows=%d&pageNo=%d&likeSrtnCd=%s&beginBasDt=%s&endBasDt=%s" % (key, size, page, code, T0, t1)
        d = json.loads(fm.http(url, tries=4))
        hd = d.get("response", {}).get("header", {})
        if hd.get("resultCode") not in ("00", None):
            raise RuntimeError("%s %s" % (hd.get("resultCode"), hd.get("resultMsg")))
        body = d.get("response", {}).get("body", {})
        it = (body.get("items") or {})
        it = it.get("item", []) if isinstance(it, dict) else []
        if isinstance(it, dict):
            it = [it]
        out += it
        total = int(body.get("totalCount") or 0)
        if len(out) >= total or not it or page > 20:
            break
        page += 1
    return [r for r in out if r.get("srtnCd") == code]


def events(code, t1):
    rs = sorted(rows_of(code, t1), key=lambda r: r["basDt"])
    ev, prev = [], None
    for r in rs:
        cl, vs = fm.iv(r.get("clpr")), fm.iv(r.get("vs"))
        if prev and cl and vs is not None:
            base = cl - vs
            if base > 0:
                f = base / prev
                if abs(f - 1) > TOL and adjlib.real(prev, base):
                    ev.append([r["basDt"], round(f, 8), prev, base])
        if cl:
            prev = cl
    return ev, len(rs), (rs[0]["basDt"] if rs else None), (rs[-1]["basDt"] if rs else None)


def codes_in_hist():
    cs = set()
    for p in (fm.OUT / "hist").glob("*/*.json"):
        cs.update(json.loads(p.read_text(encoding="utf-8"))["s"].keys())
    return sorted(cs)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "probe"
    t1 = fm.NOW.strftime("%Y%m%d")
    if mode == "probe":
        for c in ((sys.argv[2] if len(sys.argv) > 2 else "") or "011810,038880,005930,080720,035720").split(","):
            ev, n, a, b = events(c, t1)
            print(c, "거래일", n, a, "~", b, "조정", len(ev), ev[:8])
        return
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"e": {}, "done": {}, "applied": {}}
    E, done = old.get("e", {}), old.get("done", {})
    todo = [c for c in codes_in_hist() if c not in done]
    print("받을 종목", len(todo), "/ 이미", len(done), flush=True)
    lim = float(os.environ.get("ADJ_MINUTES", "80")) * 60
    st = time.time()

    def one(c):
        try:
            return c, events(c, t1), None
        except Exception as e:  # noqa: BLE001
            return c, None, fm.hide(str(e))[:120]

    n = 0
    if True:
        for i in range(0, len(todo), 40):
            if time.time() - st > lim:
                print("시간 제한으로 멈춤 — 다음 실행에서 이어 받음"); break
            for c, r, err in map(one, todo[i:i + 40]):
                if r is None:
                    print("  실패", c, err); continue
                ev, cnt, a, b = r
                done[c] = [cnt, a, b]
                if ev:
                    E[c] = ev
                n += 1
            old.update({"e": E, "done": done})
            save(old)
            print("진행", n, "/", len(todo), round((time.time() - st) / 60, 1), "분", flush=True)
    save(old)
    print("저장: 조정 있는 종목", len(E), "조정", sum(len(v) for v in E.values()), "받은 종목", len(done))


def save(o):
    o["meta"] = {"built": fm.NOW.strftime("%Y-%m-%d %H:%M"), "src": fm.SRC_FSC + " — 종목별 기간 조회",
                 "rule": "조정 비율 = (종가 − 전일 대비) ÷ 전 거래일 종가. 한국거래소가 권리락·액면분할·병합·무상증자·감자·재상장 등으로 기준가를 조정한 날에만 1과 다르다(현금배당은 조정 안 함).",
                 "cols": {"e": ["기준일", "조정 비율", "전 거래일 종가(원)", "조정 기준가(원)"], "done": ["거래일 수", "첫 거래일", "마지막 거래일"]}}
    OUT.write_text(json.dumps(o, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
