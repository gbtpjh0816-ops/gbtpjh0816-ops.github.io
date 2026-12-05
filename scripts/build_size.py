"""상장사 기업 규모(대기업·중견기업·중소기업) — data/dart/size.json(사업보고서 「회사의 개요」 기업 구분 표) → data/market/firm_size.json

분류
- 중소기업: 「중소기업 해당 여부」 해당
- 중견기업: 「중견기업 해당 여부」 해당
- 대기업  : 두 항목 모두 미해당
- 규모 미확인: 사업보고서가 없거나(신규 상장·합병 등) 표를 찾지 못한 회사
같은 법인의 우선주는 보통주와 같은 규모로 본다.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    sz = json.loads((ROOT / "data/dart/size.json").read_text(encoding="utf-8"))
    st = json.loads((ROOT / "data/market/stocks.json").read_text(encoding="utf-8"))
    fin = json.loads((ROOT / "data/market/fin.json").read_text(encoding="utf-8"))
    c2c = fin.get("code2crno", {})
    codes = [r[0] for r in st["rows"]]
    by = {}
    for c in codes:
        by.setdefault(c2c.get(c, c), []).append(c)
    smp = ROOT / "data/market/smenp.json"
    sm = json.loads(smp.read_text(encoding="utf-8")).get("c", {}) if smp.exists() else {}
    out, dates, src = {}, [], {"dart": 0, "fsc": 0}
    for c in codes:
        v = None
        for x in sorted(by[c2c.get(c, c)], key=lambda x: (x[-1] != "0", x)):
            r = sz.get(x) or {}
            if r.get("sm") == "Y":
                v = "S"
            elif r.get("mid") == "Y":
                v = "M"
            elif r.get("sm") == "N" and r.get("mid") == "N":
                v = "L"
            if v:
                if r.get("dt"):
                    dates.append(r["dt"])
                break
        if v:
            src["dart"] += 1
        elif (sm.get(c2c.get(c, "")) or [""])[0] == "Y":
            v = "S"; src["fsc"] += 1
        if v:
            out[c] = v
    if "--left" in sys.argv:
        fy = lambda c: (sm.get(c2c.get(c, "")) or [""])[0] == "Y"
        print(sum(1 for c in codes if not (sz.get(c) or {}).get("sm") and (sz.get(c) or {}).get("tries", 0) < 2 and not fy(c)))
        return
    cnt = {k: sum(1 for v in out.values() if v == k) for k in "LMS"}
    meta = {"built": max(dates) if dates else "", "n": len(out), "of": len(codes), "cnt": cnt, "by": src,
            "src": "금융감독원 전자공시시스템(Open DART) 사업보고서 「회사의 개요」 중소기업 등 해당 여부, 금융위원회 「기업기본정보」 기업개요 중소기업여부",
            "method": "회사가 최근 사업보고서 「회사의 개요」에 공시한 중소기업·중견기업 해당 여부 기준(중소기업 해당 → 중소기업, 중견기업 해당 → 중견기업, 둘 다 미해당 → 대기업). 사업보고서에서 확인하지 못한 회사는 금융위원회 기업기본정보의 중소기업여부가 Y이면 중소기업으로 봄. 우선주는 보통주와 같은 규모"}
    (ROOT / "data/market/firm_size.json").write_text(json.dumps({"meta": meta, "s": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(meta["n"], "/", meta["of"], cnt, src)


if __name__ == "__main__":
    main()
