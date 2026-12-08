"""부동산 정밀분석(관리자 전용) — 아파트 단지 하나를 고르면 보여 줄 단지 단위 지표·전국/시도 순위·유형 점수
data/rtms/dossier/<시도 2자리>.json.gz, data/rtms/dossier/ix.json.gz(전국 검색 색인), data/rtms/dossier/meta.json

원자료(모두 이미 만들어진 집계를 다시 씀 — 새로 내려받는 자료 없음)
  · data/rtms/sgg/<코드>/cx_apt.json.gz  단지별 해마다 ㎡당 매매 중위(scripts/build_rtms.py complexes) — 국토교통부 아파트 매매 실거래가
  · data/rtms/cx/<코드>.json             단지별 최근 12개월·앞 12개월 매매·전세·월세 중위, 전세가율, 임대수익률, 고점(scripts/build_invest.py)
  · data/rtms/grade_cx/<시도>.json        단지 평당가·전국/시도/시군구/법정동 상위 %·연식 보정 입지 점수(scripts/build_grade.py)
  · data/rtms/grade.json                  시군구·법정동 지표(하락 방어율, 인구, 일자리 등 — 화면에서 바로 읽음)

계산(모두 단지 '전체' 면적 기준, 거래 3건 이상인 해·기간만)
  · k년 변화 = 마지막 완결 연도(L, 올해 − 1) ㎡당 중위 ÷ (L − k)년 ㎡당 중위 − 1
  · 연평균 상승률 = (L년 ÷ 첫 해)^(1 ÷ 햇수) − 1, 첫 해와 L 사이 5년 이상
  · 해마다 변동성 = 이어진 두 해 ㎡당 중위 변화율의 표본 표준편차(변화율 4개 이상)
  · 거래 증감 = 최근 12개월 매매 건수 ÷ 앞 12개월 건수 − 1(앞 12개월 3건 이상)
  · 전세 변화 = 최근 12개월 전세 ㎡당 중위 ÷ 앞 12개월 − 1(양쪽 3건 이상)
  · 상위 % = 값이 큰 순서의 백분위 순위(가운데 순위, build_grade.top_pct) — 전국·시도. 순위·점수는 화면에 보이는 자릿수로 반올림한 값으로 매김
  · 유형 점수(0~100, 연구용 조건 점수 — 추천이 아님): 구성 지표마다 전국 백분위(build_grade.pct_score)의 평균, 구성 지표 2개 이상일 때만
      가치형   = 같은 연식 시군구 안에서 싼 정도(같은 연식 시군구 상위 %) · 법정동 연식 보정 입지 점수 · 고점 대비 낙폭(클수록) · 전세가율
      성장형   = 1년 변화 · 3년 변화 · 법정동 3년 변화(같은 단지끼리 중앙값) · 시군구 10년 인구 변화 · 시군구 종사자 5년 연평균 증감
      임대수익형 = 임대수익률 · 전세가율 · 최근 12개월 전월세 거래 건수
      방어형   = 고점 대비 낙폭(작을수록) · 해마다 변동성(작을수록) · 시군구 하락 방어율(작을수록 덜 내림) · 연식 보정 입지 점수
      투자형   = 가치형 · 성장형 · 임대수익형 평균 / 실거주형 = 연식 보정 입지 점수 · 방어형 · 신축 정도(준공연도) · 최근 12개월 매매 건수
      주 유형  = 가치형·성장형·임대수익형·방어형 가운데 점수가 가장 높은 것(같으면 앞 순서)
"""
import gzip
import json
import statistics
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_grade import D, J, MINN, PY, pct_score, r, top_pct  # noqa: E402

TYPES = ["가치형", "성장형", "임대수익형", "방어형"]
VCOLS = ["y1", "y3", "y5", "y10", "cagr", "cagr0", "vol", "pkpy", "pky", "dd", "nq", "dn", "jpy", "jn", "jchg", "jr", "wn", "wdep", "wrent", "yld"]
RK = ["py", "chg", "y1", "y3", "y5", "y10", "cagr", "vol", "dd", "n", "dn", "jpy", "jchg", "jr", "yld", "by"]
SC = ["val", "gro", "inc", "def", "inv", "liv"]
GCOLS = ["단지명", "준공연도", "연차", "준공연도대", "평당가(만 원)", "최근 12개월 건수", "앞 12개월 대비(%)", "전국", "시도", "시군구", "법정동",
         "같은 연식 시도", "같은 연식 시군구", "같은 연식 전국", "시도 급지", "연식 보정 급지", "연식 보정 점수"]


def ychg(yy, L, k):
    a, b = yy.get(L), yy.get(L - k)
    return (a / b - 1) * 100 if a and b else None


def comp(*xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if len(xs) >= 2 else None


def main():
    G = J("rtms/grade.json")
    if not G:
        print("급지 자료(grade.json)가 없어 정밀분석 자료를 만들지 않음")
        return
    refy = G["meta"]["refy"]
    L = refy - 1
    SG, DG = G["sgg"], G["dong"]
    rows = {}  # (code, sid) -> dict
    for f in sorted((D / "rtms/grade_cx").glob("*.json")):
        gc = json.loads(f.read_text(encoding="utf-8"))
        for code, tv in gc["s"].items():
            cx = J("rtms/cx/%s.json" % code) or {"c": {}}
            raw = J("rtms/sgg/%s/cx_apt.json.gz" % code) or {}
            for sid, a in (tv.get("apt") or {}).items():
                e = {"code": code, "sid": sid, "g": a[:17], "by": a[1], "age": a[2], "py": a[4], "n": a[5], "chg": a[6],
                     "pag": a[12][2] if a[12] else None, "loc": a[16]}
                yy = {y[0]: y[3] for y in (raw.get(sid) or {}).get("y") or [] if y[1] >= MINN and y[3]}
                for k in (1, 3, 5, 10):
                    e["y%d" % k] = ychg(yy, L, k)
                ys = sorted(y for y in yy if y <= L)
                e["cagr"] = e["cagr0"] = None
                if ys and L in yy and L - ys[0] >= 5:
                    e["cagr"] = ((yy[L] / yy[ys[0]]) ** (1 / (L - ys[0])) - 1) * 100
                    e["cagr0"] = ys[0]
                ch = [(yy[y] / yy[y - 1] - 1) * 100 for y in ys if y - 1 in yy]
                e["vol"] = statistics.stdev(ch) if len(ch) >= 4 else None
                c = cx["c"].get(sid) or {}
                b = (c.get("b") or {}).get("전체") or {}
                s, sq, rr, rq = b.get("s"), b.get("sq"), b.get("r"), b.get("rq")
                pk = c.get("pk")
                e["pkpy"] = pk[1] * PY if pk else None
                e["pky"] = pk[0] if pk else None
                e["dd"] = c.get("dd")
                e["nq"] = sq[0] if sq else None
                e["dn"] = (s[0] / sq[0] - 1) * 100 if s and sq and sq[0] >= MINN else None
                e["jn"] = rr[0] if rr else None
                e["jpy"] = rr[2] * PY if rr and rr[0] >= MINN and rr[2] else None
                e["jchg"] = (rr[2] / rq[2] - 1) * 100 if rr and rq and rr[0] >= MINN and rq[0] >= MINN and rr[2] and rq[2] else None
                e["wn"] = rr[3] if rr else None
                e["wdep"] = rr[4] if rr and rr[3] >= MINN else None
                e["wrent"] = rr[5] if rr and rr[3] >= MINN else None
                e["jr"], e["yld"] = b.get("jr"), b.get("yld")
                e["rn"] = (rr[0] + rr[3]) if rr else None
                dg = DG.get(code, {}).get(sid.split("|")[0]) or {}
                sg = SG.get(code) or {}
                e["dloc"], e["dy3"] = dg.get("loc"), dg.get("y3")
                sx = sg.get("x") or {}
                e["g10"], e["c5"], e["capd"] = sx.get("g10"), sx.get("c5"), sx.get("capd")
                # 화면에 보이는 자릿수로 먼저 반올림하고, 순위·점수도 그 값으로 매긴다(같은 값은 같은 순위)
                for c_ in ("y1", "y3", "y5", "y10", "cagr", "vol", "dn", "jchg"):
                    e[c_] = r(e[c_], 1)
                e["pkpy"], e["jpy"] = r(e["pkpy"], 0), r(e["jpy"], 0)
                rows[(code, sid)] = e
    K = list(rows)
    # 순위(값이 큰 순서) — 전국·시도
    rn, rs = {}, {}
    for f in RK:
        vals = {k: rows[k][f] for k in K}
        rn[f] = top_pct(vals)
        rs[f] = {}
        for sd in {k[0][:2] for k in K}:
            rs[f].update(top_pct({k: v for k, v in vals.items() if k[0][:2] == sd}))
    # 유형 점수 구성 백분위(방향을 맞춤: 클수록 그 유형에 가까움)
    def P(f, sign=1):
        return pct_score({k: (rows[k][f] * sign if rows[k][f] is not None else None) for k in K})
    p = {"pag": P("pag"), "dloc": P("dloc"), "ddeep": P("dd", -1), "jr": P("jr"), "y1": P("y1"), "y3": P("y3"), "dy3": P("dy3"), "g10": P("g10"), "c5": P("c5"),
         "yld": P("yld"), "rn": P("rn"), "dshal": P("dd"), "vlow": P("vol", -1), "capd": P("capd", -1), "loc": P("loc"), "by": P("by"), "n": P("n")}
    for k in K:
        g = lambda f: p[f].get(k)  # noqa: E731
        e = rows[k]
        e["val"] = comp(g("pag"), g("dloc"), g("ddeep"), g("jr"))
        e["gro"] = comp(g("y1"), g("y3"), g("dy3"), g("g10"), g("c5"))
        e["inc"] = comp(g("yld"), g("jr"), g("rn"))
        e["def"] = comp(g("dshal"), g("vlow"), g("capd"), g("loc"))
        e["inv"] = comp(e["val"], e["gro"], e["inc"])
        e["liv"] = comp(g("loc"), e["def"], g("by"), g("n"))
        four = [(e[f], i) for i, f in enumerate(("val", "gro", "inc", "def")) if e[f] is not None]
        e["type"] = max(four, key=lambda t: (r(t[0], 1), -t[1]))[1] if four else None
    sn = {f: top_pct({k: (r(rows[k][f], 1) if rows[k][f] is not None else None) for k in K}) for f in SC}
    tin = {}
    for ti, f in enumerate(("val", "gro", "inc", "def")):
        tin.update(top_pct({k: r(rows[k][f], 1) for k in K if rows[k]["type"] == ti}))
    # 쓰기
    out, ix = {}, []
    for k in K:
        e = rows[k]
        vals = [e[c] for c in VCOLS]
        row = [vals, [rn[f][k][2] if k in rn[f] else None for f in RK], [rs[f][k][2] if k in rs[f] else None for f in RK],
               [r(e[f], 1) for f in SC], [sn[f][k][2] if k in sn[f] else None for f in SC], e["type"], tin[k][2] if k in tin else None,
               e["g"]]  # 급지 자료(grade_cx) 앞 17칸: 단지명~연식 보정 점수 — 화면이 시도 전체 grade_cx를 받지 않아도 되게
        out.setdefault(k[0][:2], {}).setdefault(k[0], {})[k[1]] = row
        ix.append([k[0], k[1], e["by"], e["py"], e["type"]])
    od = D / "rtms/dossier"
    od.mkdir(parents=True, exist_ok=True)
    for q in od.glob("*.json.gz"):
        q.unlink()

    def wgz(path, obj):
        raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        with open(path, "wb") as fh:
            with gzip.GzipFile(fileobj=fh, mode="wb", compresslevel=9, mtime=0) as z:
                z.write(raw)
    for sd, v in out.items():
        wgz(od / ("%s.json.gz" % sd), {"vcols": VCOLS, "rk": RK, "sc": SC, "gcols": GCOLS, "s": v})
    wgz(od / "ix.json.gz", {"cols": ["시군구 코드", "단지 키(법정동|지번|단지명)", "준공연도", "평당가(만 원)", "주 유형"], "r": ix})
    cnt = Counter(rows[k]["type"] for k in K if rows[k]["type"] is not None)
    tot = sum(cnt.values())
    meta = {"built": datetime.now().strftime("%Y-%m-%d %H:%M"), "refy": refy, "L": L, "n": len(K), "minn": MINN, "types": TYPES,
            "share": [[TYPES[i], cnt.get(i, 0), r(cnt.get(i, 0) / tot * 100, 1) if tot else None] for i in range(4)],
            "src": "국토교통부 실거래가 공개시스템(아파트 매매·전월세) · 한국부동산원 전국주택가격동향조사·지가변동률 · 행정안전부 주민등록인구 · 국가데이터처 전국사업체조사"}
    (od / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("정밀분석: 아파트 단지 %d곳(유형 %s)" % (len(K), {TYPES[i]: cnt.get(i, 0) for i in range(4)}))


if __name__ == "__main__":
    main()
