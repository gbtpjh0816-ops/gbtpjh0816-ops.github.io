"""데이터 탐색기 검증: 무작위 조합(자료·지역·업종·기간·단위·값 변환·보기)을 화면에서 열고,
화면이 그린 값·그래프 읽기·CSV 를 tools/explorer/exlib.py(원 파일을 따로 읽어 다시 계산)와 글자·숫자 그대로 맞춰 본다.

실행: 저장소 맨 위에서 python3 -m http.server 8765 를 띄운 뒤
      BASE=http://127.0.0.1:8765/ N=10 SEED=1 python3 tools/explorer/verify.py   (PRESETS=1 이면 질문 카드도 함께)
"""
import json
import os
import random
import sys
from pathlib import Path
from urllib.parse import quote

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import exlib as X  # noqa: E402

BASE = os.environ.get("BASE", "http://127.0.0.1:8765/")
N = int(os.environ.get("N", "10"))
SEED = int(os.environ.get("SEED", "1"))
rnd = random.Random(SEED)


def enc(v):
    return quote(str(v), safe="-_.!~*'()")


def hash_of(cfg):
    s = "!".join("~".join([a[0], a[1], a[2] or ""]) for a in cfg["s"])
    h = "#explorer/s=" + enc(s)
    for k in ["p", "u"]:
        if cfg.get(k):
            h += "/" + k + "=" + enc(cfg[k])
    if cfg.get("x") and cfg["x"] != "raw":
        h += "/x=" + enc(cfg["x"])
    if cfg.get("v") and cfg["v"] != "line":
        h += "/v=" + enc(cfg["v"])
    if cfg.get("t") and cfg.get("v") == "map":
        h += "/t=" + enc(cfg["t"])
    if cfg.get("k") and cfg.get("x") == "idx":
        h += "/k=" + enc(cfg["k"])
    return h


def sub_for(ds, m):
    if not ds.get("sub"):
        return ""
    r = ds["read"]
    try:
        d = X.J(r["f"].replace("{r}", m))
    except FileNotFoundError:
        return "0"
    if r["t"] == "trade":
        return rnd.choice(["T"] + sorted(d["trade"]["hs"].keys()))
    blk = (d.get("long") or {}).get(r["s"][5:]) if r["s"].startswith("long.") else d.get(r["s"])
    return rnd.choice(sorted(blk.keys())) if blk else "0"


def has_map(ds):
    return not ds.get("dim") and sum(1 for m in ds["mem"] if X.C["geo"].get(m, [0, 0])[1] == 1 and m != "19") >= 10


def rand_cfg():
    ids = list(X.BY)
    for _ in range(200):
        n = rnd.choice([1, 1, 2, 2, 3, 4, 5])
        specs = []
        if rnd.random() < 0.45:  # 같은 자료로 지역·항목만 바꿔
            ds = X.BY[rnd.choice(ids)]
            mems = rnd.sample(ds["mem"], min(n, len(ds["mem"])))
            b = None
            for m in mems:
                b = b if b is not None and rnd.random() < 0.7 else sub_for(ds, m)
                specs.append([ds["id"], m, b])
        else:
            for _ in range(n):
                ds = X.BY[rnd.choice(ids)]
                m = rnd.choice(ds["mem"])
                specs.append([ds["id"], m, sub_for(ds, m)])
        sp = [{"d": a[0], "m": a[1], "b": a[2]} for a in specs]
        us = X.units_of(sp)
        u = rnd.choice(us)
        xs = [x for x in ["raw", "yoy", "idx", "cum", "share"] if X.x_ok(x, sp)]
        x = rnd.choice(xs)
        v = "map" if has_map(X.BY[specs[0][0]]) and rnd.random() < 0.25 else rnd.choice(["line", "bar", "table"])
        cfg = {"s": specs, "u": u if u != us[0] or rnd.random() < 0.3 else "", "x": x, "v": v}
        # 기간: 빠른 단추 또는 직접(자료에 있는 시점 둘)
        probe = X.run(dict(cfg, p="p0", v="line"))
        K = probe["r"]["K"]
        if len(K) < 1:
            continue
        r = rnd.random()
        if r < 0.35:
            cfg["p"] = rnd.choice(["p0", "p3", "p12", "p36", "p60", "p120", "p240", "p4", "p20", "p5", "p10"])
        elif r < 0.75 and len(K) >= 2:
            a, b = sorted(rnd.sample(range(len(K)), 2))
            cfg["p"] = K[a] + "-" + K[b]
        if x == "idx" and rnd.random() < 0.4:
            cfg["k"] = rnd.choice(K)
        if v == "map" and rnd.random() < 0.4:
            cfg["t"] = rnd.choice(K)
        if not any(s["pts"] for s in X.run(dict(cfg, v="line"))["r"]["ser"]):
            continue  # 그릴 값이 하나도 없는 조합은 건너뜀(화면은 안내 문구만 보임)
        return cfg
    raise SystemExit("조합을 만들지 못함")


def compare(cfg, got, want):
    bad = []
    if got is None:
        return ["화면 결과 없음"]
    if got["lines"] != want["lines"]:
        for i in range(max(len(got["lines"]), len(want["lines"]))):
            a = got["lines"][i] if i < len(got["lines"]) else None
            b = want["lines"][i] if i < len(want["lines"]) else None
            if a != b:
                bad.append("그래프 읽기 %d번째 다름\n   화면: %s\n   재계산: %s" % (i + 1, a, b))
    if got["csv"] != want["csv"]:
        ga, wa = got["csv"].split("\r\n"), want["csv"].split("\r\n")
        for i in range(max(len(ga), len(wa))):
            a = ga[i] if i < len(ga) else None
            b = wa[i] if i < len(wa) else None
            if a != b:
                bad.append("CSV %d번째 줄 다름\n   화면: %s\n   재계산: %s" % (i + 1, (a or "")[:300], (b or "")[:300]))
                break
    if cfg.get("v") != "map":
        for gs, ws in zip(got["ser"], want["ser"]):
            if gs["name"] != ws["name"] or gs["t"] != ws["t"] or len(gs["v"]) != len(ws["v"]) or any(abs(a - b) > 1e-9 * max(1, abs(b)) for a, b in zip(gs["v"], ws["v"])):
                bad.append("계열 값 다름: " + ws["name"])
        if len(got["ser"]) != len(want["ser"]):
            bad.append("계열 수 다름")
    return bad


def raw_econ():
    """한국은행 계열: 화면이 읽는 data/ecos/econ.json 값이 받은 그대로의 원자료(data/ecos/econ_long.csv.gz)와 같은지 전 기간·전 지역 대조"""
    import csv
    import gzip
    raw = {}
    with gzip.open(X.ROOT / "data/ecos/econ_long.csv.gz", "rt", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            raw[(row["지표"], row["지역"], row["시점"])] = float(row["값"]) if row["값"] not in ("", None) else None
    E = X.J("data/ecos/econ.json")
    n = bad = 0
    for ds in X.C["ds"]:
        r = ds["read"]
        if r["t"] not in ("econ_nat", "econ_reg") or ds["rule"] == "yoy":
            continue
        for m in ds["mem"]:
            if r["t"] == "econ_nat":
                nm, reg = E["nat"][r["k"]]["name"], "전국"
            else:
                nm, reg = E[r.get("g") or "reg"][r["k"]]["name"], r["m"][m]
            s = X.read(ds, m, "")
            if not s:
                continue
            for t, v in zip(s["t"], s["v"]):
                n += 1
                w = raw.get((nm, reg, t))
                if w is None or abs(w - v) > 1e-9 * max(1, abs(w)):
                    bad += 1
                    if bad <= 5:
                        print("원자료와 다름:", ds["id"], m, t, v, w)
    print("원자료 대조(한국은행 ECOS 받은 그대로): 값 %d개 · 다름 %d개" % (n, bad))
    return bad


def raw_cpi():
    """지역 소비자물가: 화면이 읽는 data/ecos/prices/agg.json 값이 국가통계포털 원자료(data/raw/place/kosis_cpi_*.csv.gz)와 같은지 전 기간·전 시도 대조"""
    import csv
    import gzip
    raw = {}
    for tbl, pre in [("DT_1J22003", "T"), ("DT_1J22002", "J"), ("DT_1J22005", "P"), ("DT_1J22004", "L")]:
        with gzip.open(X.ROOT / ("data/raw/place/kosis_cpi_%s.csv.gz" % tbl), "rt", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                if row["ITM_ID"] != "T" or row["DT"] in ("", "-"):
                    continue
                code = "0" if pre == "T" or row["C2"] == "00" else pre + ":" + row["C2"]
                if pre != "T" and code == "0":
                    continue
                raw[(code, row["C1"], row["PRD_DE"])] = float(row["DT"])
    n = bad = 0
    for ds in X.C["ds"]:
        r = ds["read"]
        if r["t"] != "cpi" or ds["rule"] == "yoy":
            continue
        for m in ds["mem"]:
            s = X.read(ds, m, "")
            if not s:
                continue
            for t, v in zip(s["t"], s["v"]):
                n += 1
                w = raw.get((r["k"], r["m"][m], t))
                if w is None or abs(w - v) > 1e-9 * max(1, abs(w)):
                    bad += 1
                    if bad <= 5:
                        print("원자료와 다름:", ds["id"], m, t, v, w)
    print("원자료 대조(국가통계포털 소비자물가지수 받은 그대로): 값 %d개 · 다름 %d개" % (n, bad))
    return bad


def main():
    rb = raw_econ() + raw_cpi()
    cfgs = [rand_cfg() for _ in range(N)]
    if os.environ.get("PRESETS"):
        for p in json.loads(os.environ.get("PRESET_JSON", "[]")):
            cfgs.append(p)
    res = {"n": 0, "diff": rb, "raw_econ_diff": rb, "cases": []}
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        pg = b.new_page(viewport={"width": 1280, "height": 900})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        if os.environ.get("PRESETS"):
            pg.goto(BASE + "#explorer", wait_until="networkidle")
            pg.wait_for_timeout(500)
            for h in pg.evaluate("() => GBEX.presets.filter(p => p.o).map(p => p.h)"):
                cfgs.append({"hash": h})
        for cfg in cfgs:
            if "hash" in cfg:  # 질문 카드: 주소를 풀어 같은 조합으로
                q = {}
                for part in cfg["hash"].split("/")[1:]:
                    k, v = part.split("=", 1)
                    from urllib.parse import unquote
                    q[k] = unquote(v)
                h = cfg["hash"]
                cfg = {"s": [x.split("~") for x in q["s"].split("!")], "p": q.get("p", ""), "u": q.get("u", ""), "x": q.get("x", "raw"), "v": q.get("v", "line"), "t": q.get("t", ""), "k": q.get("k", "")}
            else:
                h = hash_of(cfg)
            pg.goto("about:blank")
            pg.goto(BASE + h, wait_until="networkidle")
            got = None
            for _ in range(60):
                pg.wait_for_timeout(250)
                got = pg.evaluate("() => { const o = document.querySelector('.ex-out'); if (!o || o.classList.contains('busy') || !window.GBEX) return null; const d = GBEX.dump(); return d && (d.lines.length || d.csv) ? d : null; }")
                if got:
                    break
            want = X.run(cfg)
            bad = compare(cfg, got, want)
            res["n"] += 1
            res["diff"] += 1 if bad else 0
            res["cases"].append({"hash": h, "title": want["title"], "lines": len(want["lines"]), "bad": bad})
            print(("틀림 " if bad else "맞음 ") + want["title"][:70] + " | " + h[:160])
            for x in bad:
                print("  - " + x)
        b.close()
        for e in errs:
            print("화면 스크립트 오류:", e[:200])
            res["diff"] += 1
    print("조합 %d개 · 다른 조합 %d개" % (res["n"], res["diff"]))
    out = os.environ.get("OUT")
    if out:
        Path(out).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    sys.exit(1 if res["diff"] else 0)


if __name__ == "__main__":
    main()
